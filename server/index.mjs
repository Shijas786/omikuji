import http from "node:http";
import fs from "node:fs";
import { createPublicClient, createWalletClient, http as rpc, fallback, decodeAbiParameters, parseAbiParameters, encodePacked, keccak256, getAddress, isAddress, isHex, parseEventLogs, stringToBytes } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { potAbi, directoryAbi, coreAbi, coinAbi, portalAbi, factoryAbi, eventsAbi } from "./abi.mjs";

const cfg = JSON.parse(fs.readFileSync(new URL("./bsc-testnet.json", import.meta.url)));
const RPCS = (process.env.RPC_URLS || "https://bsc-testnet-rpc.publicnode.com,https://data-seed-prebsc-1-s1.bnbchain.org:8545").split(",");
const client = createPublicClient({ chain: bscTestnet, transport: fallback(RPCS.map((u) => rpc(u, { timeout: 12_000 }))) });
const keeper = privateKeyToAccount(process.env.KEEPER_KEY);
const signer = privateKeyToAccount(process.env.CREATE_SIGNER_KEY);
const wallet = createWalletClient({ account: keeper, chain: bscTestnet, transport: rpc(RPCS[0]) });
const GAS = { gasPrice: 100_000_000n };
const BATCH = 6n; // stays under the per-transaction encrypted compute limit
const RANGE = 5_000n;
const MIN_PRIZE = 10n ** 14n; // the keeper skips draws worth less than their gas
const MAX_TRADES = 500;
const FORWARD_VAULT = keccak256(stringToBytes("SafuSkill.ForwardVault.v1"));
const BEACON_SLOT = "0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50";
const CLONE_OF_TEMPLATE = `0x363d3d373d3d3d363d73${cfg.omikuji.openFourTemplate.slice(2).toLowerCase()}5af43d82803e903d91602b57fd5bf3`;
const lower = (a) => a.toLowerCase();

const coins = new Map(); // coin -> record
let seen = 0;
let scanned = null;
let healthy = 0;

const read = (address, abi, functionName, args = []) => client.readContract({ address, abi, functionName, args });
const maybe = (p) => p.catch(() => null);

/** A listing counts only when the coin really pays its tax into this pot and the pot runs our code. */
async function verify({ pot, coin }) {
  const [vault, factory] = await read(cfg.flapPortal, portalAbi, "getLaunchVault", [coin]);
  if (lower(factory) === lower(cfg.omikuji.flapFactory) && lower(vault) === lower(pot)) return "flap";
  const runtime = await read(cfg.openFour.core, coreAbi, "tokens", [coin]);
  if (!runtime[17] || runtime[2] !== BigInt(cfg.openFourPreset)) return null;
  if ((await client.getCode({ address: pot })) !== CLONE_OF_TEMPLATE) return null;
  const forward = await read(coin, coinAbi, "founder");
  const [code, beacon] = await Promise.all([client.getCode({ address: forward }), client.getStorageAt({ address: forward, slot: BEACON_SLOT })]);
  if (!code || keccak256(code) !== cfg.openFour.forwardVault.codeHash || BigInt(beacon) !== BigInt(cfg.openFour.forwardVault.beacon)) return null;
  return lower(await read(forward, coinAbi, "clonedVault")) === lower(pot) ? "openfour" : null;
}

async function discover() {
  const total = Number(await read(cfg.omikuji.directory, directoryAbi, "count"));
  while (seen < total) {
    const page = await read(cfg.omikuji.directory, directoryAbi, "page", [BigInt(seen), 50n]);
    for (const e of page) {
      const platform = await verify(e);
      if (platform) {
        const [name, symbol, supply] = await Promise.all(["name", "symbol", "totalSupply"].map((f) => read(e.coin, coinAbi, f)));
        let pair = null, coinIsToken0 = false;
        if (platform === "flap") {
          const dex = await read(cfg.pancakeV2Router, factoryAbi, "factory");
          pair = await read(dex, factoryAbi, "getPair", [e.coin, cfg.openFour.wbnb]);
          coinIsToken0 = BigInt(e.coin) < BigInt(cfg.openFour.wbnb);
        }
        coins.set(lower(e.coin), { coin: e.coin, pot: e.pot, platform, name, symbol, supply, createdAt: Number(e.createdAt), pair, coinIsToken0, trades: [], fills: [], rounds: {} });
      }
      seen++;
    }
  }
}

async function refresh(c) {
  const names = ["pot", "round", "roundLength", "roundStartedAt", "roundEndsAt", "drawing", "cursor", "playerCount", "totalTickets", "totalWeight", "maxTickets", "ticketSize", "minLock", "carriedUnits"];
  const values = await Promise.all(names.map((n) => read(c.pot, potAbi, n)));
  c.state = Object.fromEntries(names.map((n, i) => [n, values[i]]));
  for (let r = 1; r <= Number(c.state.round); r++) {
    if (c.rounds[r]?.finished || c.rounds[r]?.closed) continue;
    const [prizeUnits, weight, players, startedAt, finished] = await read(c.pot, potAbi, "draws", [BigInt(r)]);
    if (startedAt) c.rounds[r] = { ...c.rounds[r], round: r, prizeUnits, weight, players, startedAt, finished, closed: r < Number(c.state.round) };
  }
}

async function ingest(logs) {
  const byPot = new Map([...coins.values()].map((c) => [lower(c.pot), c]));
  const byPair = new Map([...coins.values()].filter((c) => c.pair).map((c) => [lower(c.pair), c]));
  const events = parseEventLogs({ abi: eventsAbi, logs, strict: true });
  // On a pool sale the pair pays the router, so the seller is whoever sent the transaction. Looked up before anything
  // is stored, so a failed lookup can be retried without storing the range twice.
  const swaps = [...new Set(events.filter((e) => e.eventName === "Swap" && byPair.has(lower(e.address))).map((e) => e.transactionHash))];
  const senders = new Map(await Promise.all(swaps.map(async (hash) => [hash, (await client.getTransaction({ hash })).from])));
  for (const log of events) {
    const base = { tx: log.transactionHash, block: Number(log.blockNumber), index: log.logIndex };
    const a = log.args, at = lower(log.address);
    if (log.eventName === "TradeExecuted" && at === lower(cfg.openFour.core)) {
      const c = coins.get(lower(a.token));
      if (c) c.trades.push({ ...base, side: a.isBuy ? "buy" : "sell", trader: a.trader, coins: a.tokenAmount, bnb: a.traderQuoteAmount, price: a.lastPrice, tax: a.taxFee });
    } else if (log.eventName === "Swap" && byPair.has(at)) {
      const c = byPair.get(at);
      const [ci, qi, co, qo] = c.coinIsToken0 ? [a.amount0In, a.amount1In, a.amount0Out, a.amount1Out] : [a.amount1In, a.amount0In, a.amount1Out, a.amount0Out];
      const buy = qi > 0n && co > 0n, amount = buy ? co : ci, bnb = buy ? qi : qo;
      if (amount === 0n) continue;
      const trader = buy ? a.to : senders.get(base.tx);
      c.trades.push({ ...base, side: buy ? "buy" : "sell", trader, coins: amount, bnb, price: (bnb * 10n ** 18n) / amount, tax: 0n });
    } else if (byPot.has(at)) {
      const c = byPot.get(at);
      if (log.eventName === "PotFilled") c.fills.push({ ...base, bnb: a.amount });
      const r = a.round && (c.rounds[Number(a.round)] ??= { round: Number(a.round) });
      if (log.eventName === "DrawStarted") r.startTx = base.tx;
      if (log.eventName === "TicketSealed") r.payTxs = [...new Set([...(r.payTxs ?? []), base.tx])];
      if (log.eventName === "DrawFinished") r.finishTx = base.tx;
    }
  }
  for (const c of coins.values()) for (const k of ["trades", "fills"]) if (c[k].length > MAX_TRADES) c[k] = c[k].slice(-MAX_TRADES);
}

async function scan(head) {
  scanned ??= BigInt(process.env.START_BLOCK ?? cfg.startBlock) - 1n;
  while (scanned < head) {
    const to = scanned + RANGE < head ? scanned + RANGE : head;
    const address = [cfg.openFour.core, ...[...coins.values()].flatMap((c) => (c.pair ? [c.pot, c.pair] : [c.pot]))];
    await ingest(await client.getLogs({ address, fromBlock: scanned + 1n, toBlock: to }));
    scanned = to;
  }
}

let queue = Promise.resolve();
/** The keeper wallet sends one transaction at a time so nonces never clash. */
const exclusive = (job) => {
  const run = queue.then(job);
  queue = run.catch(() => {});
  return run;
};
const confirmed = async (hash) => {
  await client.waitForTransactionReceipt({ hash, timeout: 60_000 });
  return hash;
};

const send = (address, abi, functionName, args = []) =>
  exclusive(async () => {
    const { request } = await client.simulateContract({ account: keeper, address, abi, functionName, args });
    console.log(functionName, address, await confirmed(await wallet.writeContract({ ...request, ...GAS })));
  });

async function keep(c) {
  const s = c.state;
  if (s.drawing) return send(c.pot, potAbi, "payNext", [BATCH]);
  if (c.platform === "openfour") {
    if (await maybe(read(c.coin, coinAbi, "canDispatchTax"))) await send(c.coin, coinAbi, "dispatchTax");
  } else {
    const processor = await maybe(read(c.coin, coinAbi, "taxProcessor"));
    const held = processor && (await client.getBalance({ address: processor }));
    if (held && held > 10n ** 14n) await send(processor, coinAbi, "dispatch").catch(() => {});
  }
  const due = Date.now() / 1000 > Number(s.roundEndsAt) + 2;
  if (due && s.playerCount >= 3n && s.pot + s.carriedUnits * 10n ** 12n >= MIN_PRIZE) await send(c.pot, potAbi, "startDraw");
}

async function loop() {
  try {
    // Fixed before discovery, so every coin with events up to this block is already known when they are read.
    const head = (await client.getBlockNumber()) - 3n;
    await discover();
    await Promise.all([...coins.values()].map(refresh));
    await scan(head);
    healthy = Date.now();
    for (const c of coins.values()) await keep(c).catch((e) => console.error("keeper", c.symbol, e.shortMessage ?? e.message));
  } catch (e) {
    console.error("loop", e.shortMessage ?? e.message);
  }
  setTimeout(loop, 4_000);
}

const CREATE_ARGS = parseAbiParameters([
  "Create args",
  "struct Create { uint256 requestId; uint256 presetId; uint256 validTimestamp; uint256 createFee; uint256 presaleQuote; bool antiSniperEnabled; address partner; Init init; }",
  "struct Init { string name; string symbol; string tokenUri; uint256 maxSupply; uint256 saleAmount; uint256 raiseAmount; address quoteAsset; bytes32 tokenSalt; bytes tokenParams; bytes vaultParams; bytes curveParams; bytes tradeParams; bytes migrateParams; bytes customDataParams; }",
]);

/** founder, buy fee, sell fee, founder share, holder share, burn share, liquidity share, minimum share, vault type, vault params */
const TAX_ARGS = parseAbiParameters("(address, uint256, uint256, uint256, uint256, uint256, uint256, uint256, bytes32, bytes)");

/** The OpenFour testnet core only accepts creations signed by its operator, so the server signs launches that use our jackpot. */
async function signLaunch({ caller, createArgs }) {
  if (!isAddress(caller ?? "") || !isHex(createArgs ?? "") || createArgs.length > 20_000) throw new Error("Bad request");
  const [a] = decodeAbiParameters(CREATE_ARGS, createArgs);
  if (a.presetId !== BigInt(cfg.openFourPreset)) throw new Error("Unsupported preset");
  let tax, terms;
  try {
    [tax] = decodeAbiParameters(TAX_ARGS, a.init.tokenParams);
    const [[template, data]] = decodeAbiParameters(parseAbiParameters("(address, bytes)"), tax[9]);
    if (lower(template) !== lower(cfg.omikuji.openFourTemplate)) throw 0;
    terms = decodeAbiParameters(parseAbiParameters("uint32, uint64, uint256"), data);
  } catch {
    throw new Error("This coin has no Omikuji jackpot");
  }
  if (tax[8] !== FORWARD_VAULT || tax[3] !== 100n || lower(a.init.quoteAsset) !== lower(cfg.openFour.wbnb)) throw new Error("All trading tax must go to the jackpot in BNB");
  if (terms[2] > a.init.maxSupply / 100n) throw new Error("One ticket can cost at most 1% of the supply");
  const digest = keccak256(encodePacked(["string", "uint256", "address", "bytes32"], ["createOpenFourToken", 97n, getAddress(caller), keccak256(createArgs)]));
  return { signature: await signer.signMessage({ message: { raw: digest } }) };
}

const GUEST_GIFT = 3n * 10n ** 15n;
const GUEST_LIMIT = Number(process.env.GUEST_DAILY_LIMIT ?? 25);
const guests = { day: 0, count: 0, seen: new Set() };
/** One small gift per new wallet and per visitor, with a daily total, so the keeper can't be drained. */
async function fundGuest(address, ip) {
  if (!isAddress(address ?? "")) throw new Error("Bad address");
  const day = Math.floor(Date.now() / 86_400_000);
  if (guests.day !== day) Object.assign(guests, { day, count: 0, seen: new Set() });
  if (guests.count >= GUEST_LIMIT) throw new Error("Guest wallets are used up for today. Connect your own wallet instead.");
  if (guests.seen.has(ip) || guests.seen.has(lower(address))) throw new Error("This visitor already got test BNB today.");
  guests.count++;
  guests.seen.add(ip).add(lower(address));
  try {
    const [balance, nonce] = await Promise.all([client.getBalance({ address }), client.getTransactionCount({ address })]);
    if (balance > 0n || nonce > 0) throw new Error("Only new wallets can get test BNB");
    return { hash: await exclusive(() => wallet.sendTransaction({ to: address, value: GUEST_GIFT, ...GAS }).then(confirmed)) };
  } catch (e) {
    guests.count--;
    guests.seen.delete(ip);
    guests.seen.delete(lower(address));
    throw e;
  }
}

const view = ({ trades, fills, rounds, coinIsToken0, ...c }, full) => ({
  ...c,
  lastPrice: trades.at(-1)?.price ?? null,
  tradeCount: trades.length,
  ...(full && { trades: trades.toReversed(), fills: fills.toReversed(), rounds: Object.values(rounds).filter((r) => r.startedAt).toReversed() }),
});

http
  .createServer(async (req, res) => {
    const reply = (code, body) => {
      res.writeHead(code, { "content-type": "application/json", "access-control-allow-origin": "*", "access-control-allow-headers": "content-type" });
      res.end(JSON.stringify(body, (_, v) => (typeof v === "bigint" ? v.toString() : v)));
    };
    const path = new URL(req.url, "http://x").pathname;
    try {
      if (req.method === "OPTIONS") return reply(204, {});
      if (path === "/health") return reply(Date.now() - healthy < 60_000 ? 200 : 503, { ok: Date.now() - healthy < 60_000, coins: coins.size, block: scanned });
      if (path === "/coins") return reply(200, [...coins.values()].filter((c) => c.state).map((c) => view(c)));
      const m = path.match(/^\/coins\/(0x[0-9a-fA-F]{40})$/);
      if (m) return coins.get(lower(m[1]))?.state ? reply(200, view(coins.get(lower(m[1])), true)) : reply(404, { error: "Unknown coin" });
      if (path === "/activity") {
        const all = [...coins.values()].flatMap((c) => [...c.trades.map((t) => ({ ...t, coin: c.coin, symbol: c.symbol })), ...c.fills.map((f) => ({ ...f, side: "fill", coin: c.coin, symbol: c.symbol }))]);
        return reply(200, all.sort((a, b) => b.block - a.block || b.index - a.index).slice(0, 60));
      }
      if (req.method === "POST") {
        let body = "";
        for await (const chunk of req) if ((body += chunk).length > 30_000) throw new Error("Too large");
        const input = JSON.parse(body);
        if (path === "/sign-launch") return reply(200, await signLaunch(input));
        // Behind a proxy that overwrites it, x-real-ip is the visitor. Anywhere else the header can be forged.
        const ip = (process.env.TRUST_PROXY === "1" && req.headers["x-real-ip"]) || req.socket.remoteAddress;
        if (path === "/fund-guest") return reply(200, await fundGuest(input.address, ip));
      }
      reply(404, { error: "Not found" });
    } catch (e) {
      reply(400, { error: e.shortMessage ?? e.message });
    }
  })
  .listen(process.env.PORT || 8788, () => console.log("listening"));
loop();

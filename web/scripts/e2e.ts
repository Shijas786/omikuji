/** Launch a coin on BSC testnet, fill its jackpot, play one round with five wallets and cash out. Needs PRIVATE_KEY and a running server. */
import { concat, createWalletClient, formatEther, http, keccak256, parseEther, toHex, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { SepoliaConfig, createInstance } from "@zama-fhe/relayer-sdk/node";
import { buy, cashOut, lock, readFortunes, readPosition, sell, unlock, type Wallet } from "../src/chain/actions";
import { getCoin, getCoins, type CoinDetail } from "../src/chain/api";
import { RPC, publicClient, txUrl } from "../src/chain/config";
import { launchOnOpenFour } from "../src/chain/launch";
import { Zama, zamaConfig } from "../src/chain/zama";

const key = process.env.PRIVATE_KEY as Hex;
const walletOf = (k: Hex) => createWalletClient({ account: privateKeyToAccount(k), chain: bscTestnet, transport: http(RPC) }) as Wallet;
const main = walletOf(key);
const players = [1, 2, 3, 4, 5].map((i) => walletOf(keccak256(concat([key, toHex(100 + i)]))));
const sleep = (s: number) => new Promise((r) => setTimeout(r, s * 1000));
const until = async <T>(what: string, fn: () => Promise<T | undefined | false>, seconds = 600): Promise<T> => {
  for (let t = 0; t < seconds; t += 4, await sleep(4)) { const v = await fn().catch(() => undefined); if (v) return v; }
  throw new Error(`Timed out waiting for ${what}`);
};

let coin = process.env.COIN as Address | undefined;
if (!coin) {
  const made = await launchOnOpenFour(main, { name: process.env.NAME ?? "Lucky Daruma", symbol: process.env.SYMBOL ?? "DARUMA", taxPercent: 3, terms: { roundLength: Number(process.env.ROUND ?? 180), maxTickets: 1000n, ticketSize: parseEther("100000") } });
  coin = made.coin;
  console.log("launched", coin, txUrl(made.hash));
}
const info = await until("the server to list the coin", async () => (await getCoins()).find((c) => c.coin.toLowerCase() === coin!.toLowerCase()));
console.log("jackpot", info.pot);

for (const [i, p] of players.entries()) {
  const spot = await readPosition(coin, info.pot, p.account.address);
  if (spot.locked > 0n) continue;
  if (spot.bnb < parseEther("0.003")) await publicClient.waitForTransactionReceipt({ hash: await main.sendTransaction({ to: p.account.address, value: parseEther("0.005"), gasPrice: 100_000_000n, account: main.account, chain: bscTestnet }) });
  const b = await buy(p, "openfour", coin, parseEther("0.002") + BigInt(i) * parseEther("0.0002"));
  const held = (await readPosition(coin, info.pot, p.account.address)).coins;
  const l = await lock(p, coin, info.pot, held);
  console.log(`player ${i + 1} bought and locked`, formatEther(held), txUrl(b.hash), txUrl(l.hash));
}
const replay = Number(process.env.REPLAY_ROUND ?? 0); // open an already finished round instead of waiting for a new one
if (!replay) {
const b = await buy(main, "openfour", coin, parseEther("0.03"));
const s = await sell(main, "openfour", coin, (await readPosition(coin, info.pot, main.account.address)).coins);
console.log("trades", txUrl(b.hash), txUrl(s.hash));
}
for (const p of players) console.log("odds", (await readPosition(coin, info.pot, p.account.address)).odds);

const seen = replay || Number(info.state.round);
const done = await until("a finished draw", async () => {
  const d: CoinDetail = await getCoin(coin!);
  return d.rounds.findLast((r) => r.round >= seen && r.finished && r.finishTx);
}, 900);
console.log("round", done.round, "prize units", done.prizeUnits, "start", txUrl(done.startTx!), "pay", done.payTxs!.map(txUrl));

const zama = new Zama(await createInstance({ ...SepoliaConfig, ...zamaConfig }) as any);
let winner = -1, total = 0n, prize = 0n;
for (const [i, p] of players.entries()) {
  const [f] = await readFortunes(info.pot, p.account.address, [done.round]);
  const value = Object.values(await zama.open(p, [f.handle]))[0];
  console.log(`player ${i + 1} opened`, value);
  total += value;
  if (value > 0n) (winner = i), (prize = value);
}
if (total < done.prizeUnits || winner < 0 || total !== prize) throw new Error("Payouts do not add up");
const stranger = players[(winner + 1) % 5];
const [secret] = await readFortunes(info.pot, players[winner].account.address, [done.round]);
if (await zama.open(stranger, [secret.handle]).then(() => true, () => false)) throw new Error("Another player opened the winner's fortune");
console.log("another player could not open it");
const out = await cashOut(players[winner], zama, prize / 2n, (step) => console.log("cash out:", step));
console.log("cashed out", formatEther(out.bnb), txUrl(out.hash));
if (process.env.UNLOCK) console.log("unlocked", txUrl((await unlock(players[winner], info.pot)).hash));
process.exit(0);

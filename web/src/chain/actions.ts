import { type Account, type Address, type Hex, type WalletClient, type TransactionReceipt, isAddressEqual, maxUint256, parseEventLogs } from "viem";
import { bscTestnet } from "viem/chains";
import { coreAbi, cbnbAbi, erc20Abi, potAbi, routerAbi, toolsAbi } from "./abi";
import { CBNB_UNIT, config, FLAP_TAX_SECONDS, publicClient } from "./config";
import { getCoin } from "./api";

export type Platform = "openfour" | "flap";
export type Wallet = WalletClient & { account: Account };
const GAS = { gasPrice: 100_000_000n } as const;
const deadline = () => BigInt(Math.floor(Date.now() / 1000) + 600);
const withSlippage = (amount: bigint, bps: number) => (amount * BigInt(10_000 - bps)) / 10_000n;

// Consecutive RPC requests can land on nodes at different heights.
const lastNonce = new Map<string, number>();
const sending = new Map<string, Promise<Hex>>();

async function broadcast(wallet: Wallet, write: (nonce?: number) => Promise<Hex>) {
  if (wallet.account.type !== "local") return write();
  const address = wallet.account.address;
  const key = address.toLowerCase();
  const previous = sending.get(key);
  const next = (async () => {
    await previous?.catch(() => undefined);
    const pending = await publicClient.getTransactionCount({ address, blockTag: "pending" });
    const nonce = Math.max(pending, (lastNonce.get(key) ?? -1) + 1);
    const hash = await write(nonce);
    lastNonce.set(key, nonce);
    return hash;
  })();
  sending.set(key, next);
  try {
    return await next;
  } finally {
    if (sending.get(key) === next) sending.delete(key);
  }
}

/** Simulate first so a failure explains itself before the wallet opens, then send and wait. */
export async function send(wallet: Wallet, call: { address: Address; abi: any; functionName: string; args?: readonly unknown[]; value?: bigint }) {
  await publicClient.simulateContract({ account: wallet.account, ...call } as any);
  const hash = await broadcast(wallet, (nonce) => wallet.writeContract({
    ...call, ...GAS, account: wallet.account, chain: bscTestnet, ...(nonce === undefined ? {} : { nonce }),
  } as any));
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error("The transaction failed on chain");
  return { hash, receipt };
}

async function ensureAllowance(wallet: Wallet, token: Address, spender: Address, amount: bigint) {
  const allowance = () => publicClient.readContract({ address: token, abi: erc20Abi, functionName: "allowance", args: [wallet.account.address, spender] });
  if (await allowance() >= amount) return;
  await send(wallet, { address: token, abi: erc20Abi, functionName: "approve", args: [spender, maxUint256] });
  for (let i = 0; i < 20; i++) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    if (await allowance() >= amount) return;
  }
  throw new Error("Approval confirmed but not visible yet. Please try again in a moment.");
}

async function afterFlapTax(coin: Address, amount: bigint, createdAt?: number) {
  const start = createdAt ?? (await getCoin(coin)).createdAt;
  const { timestamp } = await publicClient.getBlock();
  return timestamp >= BigInt(start + FLAP_TAX_SECONDS) ? amount : (amount * 97n) / 100n;
}

/** Coins received for `bnb`, after tax. */
export async function quoteBuy(platform: Platform, coin: Address, trader: Address, bnb: bigint, createdAt?: number): Promise<bigint> {
  if (platform === "openfour") {
    const { result } = await publicClient.simulateContract({ address: config.openFour.tools, abi: toolsAbi, functionName: "estimateBuyByBudget", args: [coin, trader, bnb, 0n, "0x"] });
    return result.tokenAmount;
  }
  const out = await publicClient.readContract({ address: config.pancakeV2Router, abi: routerAbi, functionName: "getAmountsOut", args: [bnb, [config.openFour.wbnb, coin]] });
  return afterFlapTax(coin, out[1], createdAt);
}

/** BNB received for `amount` coins, after tax. */
export async function quoteSell(platform: Platform, coin: Address, trader: Address, amount: bigint, createdAt?: number): Promise<bigint> {
  if (platform === "openfour") {
    const { result } = await publicClient.simulateContract({ address: config.openFour.tools, abi: toolsAbi, functionName: "estimateSell", args: [coin, trader, amount, 0n, "0x"] });
    return result.userReceives;
  }
  const net = await afterFlapTax(coin, amount, createdAt);
  const out = await publicClient.readContract({ address: config.pancakeV2Router, abi: routerAbi, functionName: "getAmountsOut", args: [net, [coin, config.openFour.wbnb]] });
  return out[1];
}

export async function buy(wallet: Wallet, platform: Platform, coin: Address, bnb: bigint, slippageBps = 300, displayedQuote?: bigint) {
  const min = withSlippage(displayedQuote ?? await quoteBuy(platform, coin, wallet.account.address, bnb), slippageBps);
  if (min === 0n) throw new Error("That amount is too small to buy any coins");
  return platform === "openfour"
    ? send(wallet, { address: config.openFour.core, abi: coreAbi, functionName: "buyByBudget", args: [coin, bnb, min, 0n, "0x"], value: bnb })
    : send(wallet, { address: config.pancakeV2Router, abi: routerAbi, functionName: "swapExactETHForTokensSupportingFeeOnTransferTokens", args: [min, [config.openFour.wbnb, coin], wallet.account.address, deadline()], value: bnb });
}

export async function sell(wallet: Wallet, platform: Platform, coin: Address, amount: bigint, slippageBps = 300, displayedQuote?: bigint) {
  const spender = platform === "openfour" ? config.openFour.core : config.pancakeV2Router;
  const min = withSlippage(displayedQuote ?? await quoteSell(platform, coin, wallet.account.address, amount), slippageBps);
  if (min === 0n) throw new Error("That amount is too small to sell");
  await ensureAllowance(wallet, coin, spender, amount);
  return platform === "openfour"
    ? send(wallet, { address: spender, abi: coreAbi, functionName: "sell", args: [coin, amount, min, 0n, "0x"] })
    : send(wallet, { address: spender, abi: routerAbi, functionName: "swapExactTokensForETHSupportingFeeOnTransferTokens", args: [amount, min, [coin, config.openFour.wbnb], wallet.account.address, deadline()] });
}

export async function lock(wallet: Wallet, coin: Address, pot: Address, amount: bigint) {
  await ensureAllowance(wallet, coin, pot, amount);
  return send(wallet, { address: pot, abi: potAbi, functionName: "lock", args: [amount] });
}
export const unlock = (wallet: Wallet, pot: Address) => send(wallet, { address: pot, abi: potAbi, functionName: "unlock" });
export const startDraw = (wallet: Wallet, pot: Address) => send(wallet, { address: pot, abi: potAbi, functionName: "startDraw" });
export const payNext = (wallet: Wallet, pot: Address) => send(wallet, { address: pot, abi: potAbi, functionName: "payNext", args: [6n] });
export const cancelDraw = (wallet: Wallet, pot: Address) => send(wallet, { address: pot, abi: potAbi, functionName: "cancelDraw" });

export interface Position {
  bnb: bigint;
  coins: bigint;
  locked: bigint;
  tickets: bigint;
  weight: bigint;
  totalWeight: bigint;
  /** Chance of winning if the draw started now, from 0 to 1. */
  odds: number;
}

export async function readPosition(coin: Address, pot: Address, player: Address): Promise<Position> {
  const read = (functionName: "locked" | "ticketsOf" | "weightOf") => publicClient.readContract({ address: pot, abi: potAbi, functionName, args: [player] });
  const [bnb, coins, locked, tickets, weight, totalWeight] = await Promise.all([
    publicClient.getBalance({ address: player }),
    publicClient.readContract({ address: coin, abi: erc20Abi, functionName: "balanceOf", args: [player] }),
    read("locked"),
    read("ticketsOf"),
    read("weightOf"),
    publicClient.readContract({ address: pot, abi: potAbi, functionName: "totalWeight" }),
  ]);
  return { bnb, coins, locked, tickets, weight, totalWeight, odds: totalWeight ? Number((weight * 1_000_000n) / totalWeight) / 1e6 : 0 };
}

const NO_HANDLE = `0x${"0".repeat(64)}`;
/** Encrypted payout handles this player received, newest round first. The amount stays unknown until they open it. */
export async function readFortunes(pot: Address, player: Address, rounds: number[]): Promise<{ round: number; handle: Hex }[]> {
  const handles = await Promise.all(rounds.map((r) => publicClient.readContract({ address: pot, abi: potAbi, functionName: "payout", args: [BigInt(r), player] })));
  return rounds.map((round, i) => ({ round, handle: handles[i] })).filter((f) => f.handle !== NO_HANDLE).sort((a, b) => b.round - a.round);
}

export const readSealedBalance = (player: Address) =>
  publicClient.readContract({ address: config.omikuji.cbnb, abi: cbnbAbi, functionName: "confidentialBalanceOf", args: [player] });

export interface Decryptor {
  encryptAmount(units: bigint, user: Address): Promise<{ handle: Hex; proof: Hex }>;
  revealPublic(handle: Hex): Promise<{ value: bigint; proof: Hex }>;
}

/** Turn sealed BNB into WBNB. This step publishes the amount, so the UI must warn first. */
export async function cashOut(wallet: Wallet, zama: Decryptor, units: bigint, onStep?: (step: "encrypt" | "request" | "reveal" | "finish") => void) {
  const me = wallet.account.address, cbnb = config.omikuji.cbnb;
  onStep?.("encrypt");
  const input = await zama.encryptAmount(units, me);
  onStep?.("request");
  const { receipt } = await send(wallet, { address: cbnb, abi: cbnbAbi, functionName: "unwrap", args: [me, me, input.handle, input.proof] });
  return finishCashOut(wallet, zama, receipt, onStep);
}

/** A confirmed request can be finished from its receipt without debiting the balance again. */
export async function finishCashOut(wallet: Wallet, zama: Decryptor, receipt: TransactionReceipt, onStep?: (step: "reveal" | "finish") => void) {
  const cbnb = config.omikuji.cbnb;
  const request = parseEventLogs({ abi: cbnbAbi, logs: receipt.logs, eventName: "UnwrapRequested" })
    .find((event) => isAddressEqual(event.address, cbnb) && isAddressEqual(event.args.receiver, wallet.account.address));
  if (!request) throw new Error("No cash-out request for this wallet in that transaction.");
  onStep?.("reveal");
  const { value, proof } = await zama.revealPublic(request.args.unwrapRequestId);
  onStep?.("finish");
  const done = await send(wallet, { address: cbnb, abi: cbnbAbi, functionName: "finalizeUnwrap", args: [request.args.unwrapRequestId, value, proof] });
  return { hash: done.hash, bnb: value * CBNB_UNIT };
}

export const unwrapWbnb = (wallet: Wallet, amount: bigint) =>
  send(wallet, { address: config.openFour.wbnb, abi: erc20Abi, functionName: "withdraw", args: [amount] });

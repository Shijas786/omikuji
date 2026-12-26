import type { Address, Hex } from "viem";
import type { Platform } from "./actions";

const BASE = (typeof process !== "undefined" && process.env?.OMIKUJI_API) || (import.meta as any).env?.VITE_API_URL || "http://localhost:8788";

export interface Trade { tx: Hex; block: number; index: number; side: "buy" | "sell"; trader: Address; coins: bigint; bnb: bigint; price: bigint; tax: bigint }
export interface Fill { tx: Hex; block: number; index: number; bnb: bigint }
export interface Round { round: number; prizeUnits: bigint; weight: bigint; players: bigint; startedAt: bigint; finished: boolean; closed: boolean; startTx?: Hex; payTxs?: Hex[]; finishTx?: Hex }
export interface PotState {
  pot: bigint; round: bigint; roundLength: number; roundStartedAt: bigint; roundEndsAt: bigint; drawing: boolean; cursor: bigint;
  playerCount: bigint; totalTickets: bigint; totalWeight: bigint; maxTickets: bigint; ticketSize: bigint; minLock: bigint;
  /** Jackpot moved on from a cancelled draw, in cBNB units. */
  carriedUnits: bigint;
}
export interface Coin { coin: Address; pot: Address; platform: Platform; name: string; symbol: string; supply: bigint; createdAt: number; pair: Address | null; lastPrice: bigint | null; tradeCount: number; state: PotState }
export interface CoinDetail extends Coin { trades: Trade[]; fills: Fill[]; rounds: Round[] }
export type Activity = (Omit<Trade, "side"> | Fill) & { side: "buy" | "sell" | "fill"; coin: Address; symbol: string };

const BIG = new Set(["coins", "bnb", "price", "tax", "prizeUnits", "weight", "players", "startedAt", "pot", "round", "roundStartedAt", "roundEndsAt", "cursor", "playerCount", "totalTickets", "totalWeight", "maxTickets", "ticketSize", "minLock", "carriedUnits", "supply", "lastPrice"]);
async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(BASE + path, init);
  const body = JSON.parse(await res.text(), (k, v) => (BIG.has(k) && typeof v === "string" && /^\d+$/.test(v) ? BigInt(v) : v));
  if (!res.ok) throw new Error(body.error ?? "The server did not answer");
  return body;
}
const post = (body: unknown): RequestInit => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

export const getCoins = () => call<Coin[]>("/coins");
export const getCoin = (coin: Address) => call<CoinDetail>(`/coins/${coin}`);
export const getActivity = () => call<Activity[]>("/activity");
export const signLaunch = async (caller: Address, createArgs: Hex) => (await call<{ signature: Hex }>("/sign-launch", post({ caller, createArgs }))).signature;
/** Sends a new guest wallet a little test BNB. */
export const fundGuest = (address: Address) => call<{ hash: Hex }>("/fund-guest", post({ address }));

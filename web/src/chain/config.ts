import { createPublicClient, fallback, http, type Address, type Hex } from "viem";
import { bscTestnet } from "viem/chains";
import json from "./bsc-testnet.json";

export const config = json as {
  chainId: number;
  omikuji: { cbnb: Address; directory: Address; openFourTemplate: Address; flapFactory: Address };
  openFour: { core: Address; tools: Address; taxVaultRegistry: Address; wbnb: Address };
  openFourPreset: string;
  flapPortal: Address;
  pancakeV2Router: Address;
  zama: { acl: Address; coprocessor: Address; kms: Address; inputVerifier: Address };
};

export const RPC = "https://bsc-testnet-rpc.publicnode.com";
export const EXPLORER = "https://testnet.bscscan.com";
export const CBNB_UNIT = 10n ** 12n; // one encrypted unit in wei
export const FLAP_TAX_SECONDS = 30 * 86_400;
export const publicClient = createPublicClient({
  chain: bscTestnet,
  transport: fallback([http(RPC), http("https://data-seed-prebsc-1-s1.bnbchain.org:8545")]),
});
export const txUrl = (hash: Hex) => `${EXPLORER}/tx/${hash}`;
export const addressUrl = (address: Address) => `${EXPLORER}/address/${address}`;

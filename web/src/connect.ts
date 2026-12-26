import { Buffer } from "buffer";
import { createAppKit } from "@reown/appkit";
import { EthersAdapter } from "@reown/appkit-adapter-ethers";
import { bscTestnet } from "@reown/appkit/networks";
import { bscTestnet as chain } from "viem/chains";
import {
  createWalletClient,
  custom,
  type Address,
  type EIP1193Provider,
} from "viem";
import type { Wallet } from "./chain/actions";

globalThis.Buffer ??= Buffer;
const projectId = import.meta.env.VITE_REOWN_PROJECT_ID;
if (!projectId)
  throw new Error("WalletConnect is unavailable. Use a guest wallet.");
const kit = createAppKit({
  adapters: [new EthersAdapter()],
  networks: [bscTestnet],
  defaultNetwork: bscTestnet,
  projectId,
  metadata: {
    name: "Omikuji",
    description: "Private jackpots for meme coins",
    url: location.origin,
    icons: [location.origin + "/crane.svg"],
  },
  themeMode: "dark",
  themeVariables: {
    "--w3m-accent": "#FFCA59",
    "--w3m-font-family": "Manrope, sans-serif",
  },
  features: {
    email: false,
    socials: false,
    analytics: false,
    swaps: false,
    onramp: false,
  },
});

export function observe(set: (wallet?: Wallet) => void) {
  function sync() {
    const account = kit.getAddress() as Address | undefined;
    const provider = kit.getWalletProvider() as EIP1193Provider | undefined;
    if (account && provider)
      set(
        createWalletClient({
          account,
          chain,
          transport: custom(provider),
        }) as Wallet,
      );
    else set(undefined);
  }
  kit.subscribeAccount(sync);
  kit.subscribeProviders(sync);
  kit.subscribeNetwork(sync);
  sync();
}
export async function connect() {
  await kit.ready();
  if (!kit.getAddress()) await kit.open({ view: "Connect" });
}
export async function ensureNetwork() {
  if (Number(kit.getChainId()) !== 97)
    await kit.switchNetwork(bscTestnet, { throwOnFailure: true });
  if (Number(kit.getChainId()) !== 97)
    throw new Error("Switch to BSC testnet (chain 97) in your wallet.");
}
export const disconnect = () => kit.disconnect();

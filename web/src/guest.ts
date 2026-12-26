import { get, update } from "idb-keyval";
import { createWalletClient, hexToBytes, http, toHex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { RPC } from "./chain/config";
import type { Wallet } from "./chain/actions";

interface Stored {
  key: CryptoKey;
  iv: Uint8Array;
  data: ArrayBuffer;
}
const id = "omikuji-guest";
export async function guestWallet(): Promise<Wallet> {
  let saved = await get<Stored>(id);
  if (!saved) {
    const key = await crypto.subtle.generateKey(
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      key,
      hexToBytes(generatePrivateKey()),
    );
    await update<Stored>(id, (existing) => existing ?? { key, iv, data });
    saved = await get<Stored>(id);
  }
  if (!saved)
    throw new Error("Allow storage in this browser to play as a guest.");
  const bytes = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: saved.iv },
    saved.key,
    saved.data,
  );
  return createWalletClient({
    account: privateKeyToAccount(toHex(new Uint8Array(bytes))),
    chain: bscTestnet,
    transport: http(RPC),
  }) as Wallet;
}

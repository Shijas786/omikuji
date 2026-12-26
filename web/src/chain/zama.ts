import { toHex, type Address, type Hex } from "viem";
import type { FhevmInstance } from "@zama-fhe/relayer-sdk/web";
import type { Decryptor, Wallet } from "./actions";
import { RPC, config } from "./config";

export const zamaConfig = {
  aclContractAddress: config.zama.acl,
  kmsContractAddress: config.zama.kms,
  inputVerifierContractAddress: config.zama.inputVerifier,
  chainId: config.chainId,
  network: RPC,
};

/** A signed permission to open this wallet's own results. Kept in memory only and valid for one day. */
interface Pass { publicKey: string; privateKey: string; signature: string; start: number }

export class Zama implements Decryptor {
  private passes = new Map<string, Pass>();
  constructor(private readonly fhe: FhevmInstance) {}

  private async pass(wallet: Wallet): Promise<Pass> {
    const key = wallet.account.address.toLowerCase();
    const existing = this.passes.get(key);
    if (existing && Date.now() / 1000 < existing.start + 80_000) return existing;
    const { publicKey, privateKey } = this.fhe.generateKeypair();
    const start = Math.floor(Date.now() / 1000) - 60;
    const eip712 = this.fhe.createEIP712(publicKey, [config.omikuji.cbnb], start, 1) as any;
    const { EIP712Domain: _, ...types } = eip712.types;
    const signature = await wallet.signTypedData({ account: wallet.account, domain: { ...eip712.domain, chainId: config.chainId }, types, primaryType: eip712.primaryType, message: eip712.message });
    const pass = { publicKey, privateKey, signature: signature.slice(2), start };
    this.passes.set(key, pass);
    return pass;
  }

  /** Open sealed amounts that belong to this wallet, in cBNB units. One signature covers all of them. */
  async open(wallet: Wallet, handles: Hex[]): Promise<Record<Hex, bigint>> {
    const p = await this.pass(wallet);
    const out: Record<Hex, bigint> = {};
    for (let i = 0; i < handles.length; i += 10) {
      const pairs = handles.slice(i, i + 10).map((handle) => ({ handle, contractAddress: config.omikuji.cbnb }));
      const values = await this.fhe.userDecrypt(pairs, p.privateKey, p.publicKey, p.signature, [config.omikuji.cbnb], wallet.account.address, p.start, 1);
      for (const [h, v] of Object.entries(values)) out[h as Hex] = BigInt(v as bigint);
    }
    return out;
  }

  async encryptAmount(units: bigint, user: Address) {
    const sealed = await this.fhe.createEncryptedInput(config.omikuji.cbnb, user).add64(units).encrypt();
    return { handle: toHex(sealed.handles[0]), proof: toHex(sealed.inputProof) };
  }

  async revealPublic(handle: Hex) {
    const r = await this.fhe.publicDecrypt([handle]);
    return { value: BigInt(Object.values(r.clearValues)[0] as bigint), proof: r.decryptionProof as Hex };
  }
}

let instance: Promise<Zama> | undefined;
/** Loads Zama's WASM on first use. */
export const getZama = () =>
  (instance ??= (async () => {
    const sdk = await import("@zama-fhe/relayer-sdk/web");
    // WalletConnect verification needs a non-isolated page.
    await sdk.initSDK({ thread: 0 });
    return new Zama(await sdk.createInstance({ ...sdk.SepoliaConfig, ...zamaConfig }));
  })().catch((e) => { instance = undefined; throw e; }));

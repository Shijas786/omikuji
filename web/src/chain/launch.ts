import { encodeAbiParameters, getContractAddress, keccak256, parseAbiParameters, parseEther, parseEventLogs, stringToBytes, toHex, zeroAddress, zeroHash, type Address, type Hex } from "viem";
import { coreAbi, createArgsAbi, flapPortalAbi } from "./abi";
import { signLaunch } from "./api";
import { send, type Wallet } from "./actions";
import { config, FLAP_TAX_SECONDS, publicClient } from "./config";

export interface JackpotTerms {
  /** Seconds, 60 to 30 days. */
  roundLength: number;
  /** Most tickets one wallet can hold, up to 1,000,000. */
  maxTickets: bigint;
  /** Coins per ticket, in wei. */
  ticketSize: bigint;
}
export interface LaunchForm {
  name: string;
  symbol: string;
  /** Percent of each trade that goes to the jackpot. */
  taxPercent: number;
  terms: JackpotTerms;
}

const encodeTerms = (t: JackpotTerms) => encodeAbiParameters(parseAbiParameters("uint32, uint64, uint256"), [t.roundLength, t.maxTickets, t.ticketSize]);
const FORWARD_VAULT = keccak256(stringToBytes("SafuSkill.ForwardVault.v1"));

export async function launchOnOpenFour(wallet: Wallet, form: LaunchForm) {
  const forward = encodeAbiParameters(parseAbiParameters("(address, bytes)"), [[config.omikuji.openFourTemplate, encodeTerms(form.terms)]]);
  const rate = BigInt(Math.round(form.taxPercent * 100));
  const tokenParams = encodeAbiParameters(parseAbiParameters("(address, uint256, uint256, uint256, uint256, uint256, uint256, uint256, bytes32, bytes)"), [
    [wallet.account.address, rate, rate, 100n, 0n, 0n, 0n, parseEther("10000"), FORWARD_VAULT, forward],
  ]);
  const createArgs = encodeAbiParameters(parseAbiParameters(createArgsAbi), [
    {
      requestId: BigInt(Date.now()) * 1_000_000n + BigInt(Math.floor(Math.random() * 1e6)),
      presetId: BigInt(config.openFourPreset),
      validTimestamp: BigInt(Math.floor(Date.now() / 1000) + 3600),
      createFee: 0n,
      presaleQuote: 0n,
      antiSniperEnabled: false,
      partner: zeroAddress,
      init: {
        name: form.name, symbol: form.symbol, tokenUri: "",
        maxSupply: parseEther("10000000000"), saleAmount: parseEther("8000000000"), raiseAmount: parseEther("3"),
        quoteAsset: config.openFour.wbnb, tokenSalt: zeroHash, tokenParams,
        vaultParams: "0x", curveParams: "0x", tradeParams: "0x", migrateParams: "0x", customDataParams: "0x",
      },
    },
  ]);
  const signature = await signLaunch(wallet.account.address, createArgs);
  const { hash, receipt } = await send(wallet, { address: config.openFour.core, abi: coreAbi, functionName: "createToken", args: [createArgs, signature] });
  const [created] = parseEventLogs({ abi: coreAbi, logs: receipt.logs, eventName: "TokenCreated" });
  return { hash, coin: created.args.token };
}

/** Flap's testnet pool needs about this much BNB, and the pool keeps it. */
export const FLAP_MIN_POOL = parseEther("1.27");
const FLAP_TAX_TOKEN: Address = "0x7777c57ff7dc441c1715b2e36fa581c48B782222";

/** Flap tax coins must have an address ending in 7777. */
async function mineSalt(): Promise<Hex> {
  const bytecodeHash = keccak256(`0x3d602d80600a3d3981f3363d3d373d3d3d363d73${FLAP_TAX_TOKEN.slice(2)}5af43d82803e903d91602b57fd5bf3`);
  const seed = crypto.getRandomValues(new Uint8Array(32));
  for (let i = 0; ; i++) {
    new DataView(seed.buffer).setUint32(0, i);
    const salt = toHex(seed);
    if (getContractAddress({ opcode: "CREATE2", from: config.flapPortal, salt, bytecodeHash }).toLowerCase().endsWith("7777")) return salt;
    if (i % 500 === 0) await new Promise((r) => setTimeout(r));
  }
}

export async function launchOnFlap(wallet: Wallet, form: LaunchForm, poolBnb = FLAP_MIN_POOL) {
  const vaultData = encodeTerms(form.terms);
  const rate = Math.round(form.taxPercent * 100), supply = parseEther("1000000000");
  const params = {
    name: form.name, symbol: form.symbol, meta: "bafkreig4y5nwb4izyilbbmiydumvkld446d4k7j4ohg3x3q2lfel3fo4yq",
    totalSupply: supply, salt: await mineSalt(), quoteToken: zeroAddress, dexId: 0, poolQuote: poolBnb, poolToken: supply,
    buyTaxRate: rate, sellTaxRate: rate, taxDuration: FLAP_TAX_SECONDS, antiFarmerDuration: 86_400,
    feeConfigs: [{ feeType: 4, bps: 10_000, configData: encodeAbiParameters(parseAbiParameters("(address, bytes)"), [[config.omikuji.flapFactory, vaultData]]) }],
    antiSniperMode: 0, exemptWindow: 0, exemptAddrs: [], creatorBuyQuote: 0n, extensionID: zeroHash, extensionData: "0x" as Hex, commissionReceiver: zeroAddress,
  };
  const call = { address: config.flapPortal, abi: flapPortalAbi, functionName: "launchTaxTokenV2", args: [params, { target: 0, strategy: zeroAddress, amount: 0n, configData: "0x" }, { minOutputAmount: 0n, permitData: "0x" }], value: poolBnb } as const;
  const { result } = await publicClient.simulateContract({ account: wallet.account, ...call });
  const { hash } = await send(wallet, call);
  return { hash, coin: result[0] };
}

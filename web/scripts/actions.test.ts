import assert from "node:assert/strict";
import test from "node:test";
import { zeroAddress, zeroHash } from "viem";
import {
  lock,
  send,
  quoteBuy,
  quoteSell,
  type Wallet,
} from "../src/chain/actions";
import { FLAP_TAX_SECONDS, publicClient } from "../src/chain/config";

test("Flap stops taxing quotes at the end of the launch window", async (t) => {
  const launch = 1_790_000_000;
  let timestamp = BigInt(launch + FLAP_TAX_SECONDS - 1);
  t.mock.method(publicClient, "getBlock", async () => ({ timestamp }));
  t.mock.method(publicClient, "readContract", async ({ args }) => [
    args[0],
    args[0],
  ]);
  for (const expected of [97n, 100n]) {
    for (const quote of [quoteBuy, quoteSell]) {
      assert.equal(
        await quote("flap", zeroAddress, zeroAddress, 100n, launch),
        expected,
      );
    }
    timestamp++;
  }
});

test("local writes tolerate a lagging node without managing browser wallet nonces", async (t) => {
  const writes: Array<{ functionName: string; nonce?: number }> = [];
  const reads = [0n, 0n, 10n];
  let pending = 174;
  t.mock.method(publicClient, "getTransactionCount", async () => pending);
  t.mock.method(publicClient, "simulateContract", async ({ functionName }) => {
    if (functionName === "lock") assert.equal(reads.length, 0);
  });
  t.mock.method(publicClient, "readContract", async () => reads.shift());
  t.mock.method(publicClient, "waitForTransactionReceipt", async () => ({
    status: "success",
  }));
  const wallet = {
    account: { address: zeroAddress, type: "local" },
    writeContract: async (call: (typeof writes)[number]) => {
      writes.push(call);
      return zeroHash;
    },
  } as unknown as Wallet;
  await lock(wallet, zeroAddress, zeroAddress, 10n);
  assert.deepEqual(
    writes.map((w) => [w.functionName, w.nonce]),
    [
      ["approve", 174],
      ["lock", 175],
    ],
  );

  const call = { address: zeroAddress, abi: [], functionName: "startDraw" };
  pending = 180;
  await Promise.all([send(wallet, call), send(wallet, call)]);
  assert.deepEqual(
    writes.slice(2).map((w) => w.nonce),
    [180, 181],
  );
  const external = {
    ...wallet,
    account: { address: zeroAddress, type: "json-rpc" },
  } as Wallet;
  await send(external, call);
  assert.ok(!("nonce" in writes.at(-1)!));
});

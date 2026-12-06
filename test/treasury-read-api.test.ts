import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import express from "express";
import { saucerswapPath, saucerswapRouter } from "../src/saucerswap.ts";
import { hbarCloses, mountTreasuryReadApi, saucerswapQuote, saucerswapWiring, treasuryBalances, treasuryGuards } from "../src/treasury-read-api.ts";

const env = {
  CLADE_TREASURY_HEDERA_ACCOUNT: "0.0.11757517", CLADE_TREASURY_MAX_NOTIONAL_TINYBAR: "1000000000", CLADE_TREASURY_RESERVE_TINYBAR: "500000000",
  CLADE_TREASURY_MAX_FEE_TINYBAR: "300000000", CLADE_TREASURY_AUTO_AMOUNT_TINYBAR: "100000000", CLADE_TREASURY_DRY_RUN: "false",
  CLADE_TREASURY_AUDIT_TOPIC: "0.0.11757519",
} as NodeJS.ProcessEnv;

const mirror = (body: unknown, ok = true) => (async () => new Response(JSON.stringify(body), { status: ok ? 200 : 500 })) as typeof fetch;

test("guards are read from env exactly; missing or invalid values are null, never guessed", () => {
  assert.deepEqual(treasuryGuards(env), {
    maxNotionalTinybar: "1000000000", reserveTinybar: "500000000", maxFeeTinybar: "300000000", autoAmountTinybar: "100000000",
    slippageBps: 100, dailySwapLimit: 3, tokenAllowlist: ["0.0.15058", "0.0.1183558"], dryRun: false, signalThreshold: "0.5",
  });
  const missing = treasuryGuards({ CLADE_TREASURY_DRY_RUN: "maybe", CLADE_TREASURY_RESERVE_TINYBAR: "-5" } as NodeJS.ProcessEnv);
  assert.equal(missing.maxNotionalTinybar, null);
  assert.equal(missing.reserveTinybar, null);
  assert.equal(missing.dryRun, null);
  assert.equal(treasuryGuards({} as NodeJS.ProcessEnv).dryRun, true, "dry run is the default, as in the treasury itself");
});

test("SaucerSwap wiring names the allowlisted V1 router, pool and tokens, and no SELL path", () => {
  const wiring = saucerswapWiring(env);
  assert.equal(wiring.router.id, "0.0.19264");
  assert.equal(wiring.router.evm, saucerswapRouter);
  assert.equal(wiring.tokens.whbar.evm, saucerswapPath[0]);
  assert.equal(wiring.tokens.sauce.id, "0.0.1183558");
  assert.equal(wiring.quoter.contract, null);
  assert.equal(wiring.functions.sell, null);
  assert.equal(wiring.auditTopic, "0.0.11757519");
  assert.equal(saucerswapWiring({ CLADE_TREASURY_AUDIT_TOPIC: "bad" } as NodeJS.ProcessEnv).auditTopic, null);
});

test("treasury balances come from Mirror Node, with SAUCE found by token id", async () => {
  const balances = await treasuryBalances("0.0.11757517", mirror({ balance: { balance: 2_500_000_000, timestamp: "1.2", tokens: [{ token_id: "0.0.1183558", balance: 55_018_954 }] } }));
  assert.deepEqual(balances, { hbarTinybar: "2500000000", sauceAtomic: "55018954", sauceAssociated: true, timestamp: "1.2" });
  const none = await treasuryBalances("0.0.11757517", mirror({ balance: { balance: 1, tokens: [] } }));
  assert.equal(none.sauceAtomic, "0");
  assert.equal(none.sauceAssociated, false);
  await assert.rejects(treasuryBalances("0.0.11757517", mirror({}, false)), /Mirror Node is unavailable/);
  await assert.rejects(treasuryBalances("0.0.11757517", mirror({ balance: { balance: -1 } })), /Invalid Mirror Node balance/);
  await assert.rejects(treasuryBalances("not-an-account", mirror({})), /Invalid treasury account/);
});

test("the quote is two read-only getAmountsOut calls on the allowlisted router", async () => {
  const calls: { address: string; functionName: string; args: readonly unknown[] }[] = [];
  const client = {
    readContract: async (call: { address: string; functionName: string; args: readonly [bigint, readonly string[]] }) => {
      calls.push(call);
      return call.args[1][0] === saucerswapPath[0] ? [call.args[0], 55_000_000n] : [call.args[0], 1_800_000n];
    },
  };
  const quote = await saucerswapQuote(client as never);
  assert.equal(calls.length, 2);
  assert.ok(calls.every((call) => call.address === saucerswapRouter && call.functionName === "getAmountsOut"));
  assert.deepEqual(quote.hbarToSauce, { inputTinybar: "100000000", outputSauceAtomic: "55000000", saucePerHbar: 55 });
  assert.equal(quote.sauceToHbar.outputTinybar, "1800000");
  await assert.rejects(saucerswapQuote({ readContract: async () => [1n] } as never), /Invalid SaucerSwap quote/);
});

test("HBAR/USD closes come from Kraken closed minute candles only, oldest first", async () => {
  const now = 1_800_000_000;
  const minute = Math.floor(now / 60) * 60;
  const kraken = mirror({ error: [], result: { HBARUSD: [[minute - 120, "0", "0", "0", "0.0490"], [minute - 60, "0", "0", "0", "0.0492"], [minute, "0", "0", "0", "0.0499"]] } });
  assert.deepEqual(await hbarCloses(now, 60, kraken), [{ at: minute - 60, usd: 0.049 }, { at: minute, usd: 0.0492 }]);
});

test("the endpoints are GET-only, read-only, and report failures without numbers", async () => {
  const app = express();
  mountTreasuryReadApi(app, {
    env, control: { status: () => ({ ready: true, paused: false, sequence: 2 }) },
    client: () => ({ readContract: async () => { throw new Error("rpc down"); } }) as never,
    get: mirror({ balance: { balance: 700_000_000, tokens: [] } }),
  });
  const server = app.listen(0);
  try {
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const state = await (await fetch(`${base}/api/treasury/state`)).json();
    assert.equal(state.account, "0.0.11757517");
    assert.equal(state.balances.hbarTinybar, "700000000");
    assert.deepEqual(state.killSwitch, { ready: true, paused: false, sequence: 2 });
    const quote = await fetch(`${base}/api/treasury/quote`);
    assert.equal(quote.status, 502);
    assert.deepEqual(await quote.json(), { error: "The SaucerSwap router quote failed", router: "0.0.19264" });
    assert.equal((await fetch(`${base}/api/treasury/quote`, { method: "POST" })).status, 404);
    const unset = express();
    mountTreasuryReadApi(unset, { env: {} as NodeJS.ProcessEnv, control: undefined, client: () => ({}) as never });
    const other = unset.listen(0);
    try {
      const body = await (await fetch(`http://127.0.0.1:${(other.address() as AddressInfo).port}/api/treasury/state`)).json();
      assert.equal(body.account, null);
      assert.equal(body.balances, null);
      assert.match(body.error, /not set/);
    } finally { other.close(); }
  } finally { server.close(); }
});

test("audit messages are decoded from Mirror Node; non-audit or non-JSON messages are skipped", async () => {
  const encode = (value: unknown) => Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64");
  const get = mirror({ messages: [
    { sequence_number: 3, consensus_timestamp: "3.0", message: encode({ event: "DECISION", epoch: 1, opinions: [{ account: "0.0.1", probabilityUp: 0.52 }] }) },
    { sequence_number: 2, consensus_timestamp: "2.0", message: encode({ event: "TREASURY_SWAP", inputTinybar: "100000000" }) },
    { sequence_number: 1, consensus_timestamp: "1.0", message: encode("not json") },
    { sequence_number: 0, consensus_timestamp: "0.0", message: encode({ event: "OTHER" }) },
  ] });
  const { treasuryAuditMessages } = await import("../src/treasury-read-api.ts");
  const messages = await treasuryAuditMessages("0.0.11757519", get);
  assert.deepEqual(messages.map((item) => [item.sequence, item.body.event]), [[3, "DECISION"], [2, "TREASURY_SWAP"]]);
  await assert.rejects(treasuryAuditMessages("bad", get), /Invalid audit topic/);
});

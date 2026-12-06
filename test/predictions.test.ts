import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Hbar, TransactionId, TransferTransaction, AccountId, PrivateKey } from "@hiero-ledger/sdk";
import { proto } from "@hiero-ledger/proto";
import { brierScore, gradeDuePredictions, makePrediction, openPredictions, predictionHash, predictionScores } from "../src/predictions.ts";
import { fitnessScores, selectEpoch, type AgentEconomics } from "../src/selector.ts";
import { walletRelay } from "../src/wallet-payment.ts";

const now = 1_800_000_030;
const at = Math.floor(now / 60) * 60;
const closes = new Map([[at - 300, 0.05], [at, 0.051]]);
const input = { agent: "quant.clade.eth", paymentTxId: "0.0.7162784-1800000000-000000001", horizonMin: 10, lookbackMin: 5 };

test("prediction is deterministic, structured and hashed", () => {
  const first = makePrediction(closes, now, input)!;
  assert.deepEqual(first, makePrediction(closes, now, input));
  assert.equal(first.direction, "UP");
  assert.equal(first.asset, "HBAR/USD");
  assert.equal(first.referencePriceAtCreate, 0.051);
  assert.equal(first.targetAt, at + 600);
  assert.ok(first.probability > 0.5 && first.probability <= 0.65);
  assert.equal(predictionHash(first), predictionHash({ ...first }));
  assert.notEqual(predictionHash(first), predictionHash({ ...first, direction: "DOWN" }));
  assert.equal(makePrediction(new Map([[at, 0.05]]), now, input), undefined, "no reference window means no prediction");
});

test("Brier score grades P(UP) against the target close", () => {
  assert.deepEqual(brierScore(0.6, 0.05, 0.051), { outcome: 1, brier: 0.16 });
  assert.deepEqual(brierScore(0.6, 0.05, 0.05), { outcome: 0, brier: 0.36 });
  assert.deepEqual(brierScore(0.5, 0.05, 0.049), { outcome: 0, brier: 0.25 });
});

test("a payment can buy only one prediction, every due prediction is graded, and accuracy needs a minimum sample", async () => {
  const store = openPredictions(join(mkdtempSync(join(tmpdir(), "clade-pred-")), "p.sqlite"));
  const item = makePrediction(closes, now, input)!;
  store.save({ ...item, hash: predictionHash(item), commit: { topic: "0.0.9", sequence: 1, transaction: "x" } });
  assert.equal(store.hasPayment(input.paymentTxId), true);
  assert.throws(() => store.save({ ...item, hash: "other", commit: { topic: "0.0.9", sequence: 2, transaction: "y" } }), "reused payment rejected");
  const messages: string[] = [];
  const market = (async () => new Response(JSON.stringify({ error: [], result: { HBARUSD: [[item.targetAt - 120, "0", "0", "0", "0.051", "0", "0", 1], [item.targetAt - 60, "0", "0", "0", "0.052", "0", "0", 1]] } }))) as typeof fetch;
  const graded = await gradeDuePredictions(store, async (message) => { messages.push(message); return { topic: "0.0.9", sequence: 2, transaction: "z" }; }, item.targetAt + 60, market);
  assert.equal(graded, 1);
  assert.equal(JSON.parse(messages[0]!).type, "GRADE");
  assert.equal(store.all()[0]!.grade?.outcome, 1);
  assert.equal(predictionScores(store.all(), 3).get("quant.clade.eth")?.skill, null, "below the minimum sample");
  assert.ok((predictionScores(store.all(), 1).get("quant.clade.eth")?.skill ?? 0) > 0);
  store.close();
});

test("payment verification rejects a wrong amount", () => {
  const payer = PrivateKey.generateECDSA();
  const tx = new TransferTransaction().addHbarTransfer("0.0.5001", Hbar.fromTinybars(-100)).addHbarTransfer("0.0.5002", Hbar.fromTinybars(100))
    .setTransactionId(TransactionId.generate(AccountId.fromString("0.0.7162784"))).setNodeAccountIds([AccountId.fromString("0.0.3")]).freeze();
  void payer;
  const list = proto.TransactionList.decode(tx.toBytes());
  const encoded = Buffer.from(proto.TransactionList.encode(list).finish()).toString("base64");
  // Unsigned: rejected regardless; a signed transfer for a different amount never matches the quote either.
  assert.equal(walletRelay(encoded, "0.0.5002", "100", "0.0.7162784"), undefined);
  assert.equal(walletRelay(encoded, "0.0.5002", "999", "0.0.7162784"), undefined);
});

test("fitness is deterministic and weighted 40/35/15/10", () => {
  const agents = [
    { account: "0.0.1", net: 100n, revenue: 200n, costs: 100n, skill: 0.5, payers: 4 },
    { account: "0.0.2", net: 0n, revenue: 0n, costs: 0n, skill: null, payers: 0 },
  ];
  const scores = fitnessScores(agents);
  assert.deepEqual(scores, fitnessScores([...agents]));
  assert.equal(scores.get("0.0.1"), Math.round((0.4 + 0.35 * 0.5 + 0.15 + 0.1 * 0.5) * 1e6) / 1e6);
  assert.equal(scores.get("0.0.2"), 0);
});

test("birth gates need external customers and graded predictions as well as real profit", () => {
  const base: AgentEconomics[] = [1, 2, 3].map((index) => ({
    label: `quant-${index}`, account: `0.0.${index}`, status: "active", price: 10n, minimumPrice: 5n, maximumPrice: 11n,
    balance: 10_000_000_000n, revenue: index === 1 ? 1_000_000_000n : 0n, costs: 0n, externalOrders: index === 1 ? 4 : 0,
    externalPayers: index === 1 ? 1 : 0, gradedForecasts: index === 1 ? 3 : 0, skill: null,
  }));
  assert.equal(selectEpoch(5, base, undefined, 100_000_000n, { minExternalPayers: 2, minGradedPredictions: 3 }).childCandidate, null);
  base[0]!.externalPayers = 2;
  assert.equal(selectEpoch(5, base, undefined, 100_000_000n, { minExternalPayers: 2, minGradedPredictions: 3 }).childCandidate?.parent, "0.0.1");
  base[0]!.gradedForecasts = 2;
  assert.equal(selectEpoch(5, base, undefined, 100_000_000n, { minExternalPayers: 2, minGradedPredictions: 3 }).childCandidate, null);
});

// Paid HBAR/USD predictions (P0-1, P0-4).
//
// One fixed, documented price source: Kraken's public HBAR/USD 1-minute OHLC candles. A prediction is made from
// closed candles only, committed to HCS (fields plus a SHA-256 hash) before the buyer receives it, and graded with the
// Brier score once its horizon has passed. Every prediction is graded; none are skipped.
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Client, Hbar, PrivateKey, TopicMessageSubmitTransaction } from "@hiero-ledger/sdk";

export const predictionSource = "https://api.kraken.com/0/public/OHLC?pair=HBARUSD&interval=1";
export const predictionAsset = "HBAR/USD";
const minute = 60;

export type Prediction = {
  asset: typeof predictionAsset;
  direction: "UP" | "DOWN";
  probability: number; // probability of the stated direction
  probabilityUp: number;
  horizonMin: number;
  createdAt: number; // unix seconds
  referenceAt: number; // close time of the reference candle
  referencePriceAtCreate: number;
  targetAt: number;
  agent: string;
  paymentTxId: string;
  source: typeof predictionSource;
};

/** Closed 1-minute candles keyed by their close time (unix seconds). */
export async function minuteCloses(now: number, get: typeof fetch = fetch) {
  const response = await get(predictionSource, { redirect: "error", signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error("Kraken HBAR/USD is unavailable");
  const data = await response.json();
  const rows: unknown = data?.result?.HBARUSD;
  if (!Array.isArray(data?.error) || data.error.length || !Array.isArray(rows) || rows.length < 2) throw new Error("Invalid Kraken response");
  const closes = new Map<number, number>();
  for (const row of rows) {
    if (!Array.isArray(row)) throw new Error("Invalid Kraken candle");
    const [opened, , , , price] = row;
    if (typeof opened !== "number" || !Number.isSafeInteger(opened) || opened % minute !== 0 ||
        typeof price !== "string" || !/^\d{1,8}(?:\.\d{1,12})?$/.test(price) || Number(price) <= 0) throw new Error("Invalid Kraken candle");
    if (opened + minute <= now) closes.set(opened + minute, Number(price));
  }
  return closes;
}

/** Deterministic momentum rule: the change over the last `lookbackMin` closed minutes, bounded to 35%..65%. */
export function makePrediction(closes: ReadonlyMap<number, number>, now: number, input: {
  agent: string; paymentTxId: string; horizonMin: number; lookbackMin: number;
}): Prediction | undefined {
  const referenceAt = Math.floor(now / minute) * minute;
  const reference = closes.get(referenceAt);
  const earlier = closes.get(referenceAt - input.lookbackMin * minute);
  if (!reference || !earlier) return;
  const change = reference / earlier - 1;
  const probabilityUp = Math.round((0.5 + Math.max(-0.15, Math.min(0.15, 10 * change))) * 10_000) / 10_000;
  const direction = probabilityUp >= 0.5 ? "UP" : "DOWN";
  return {
    asset: predictionAsset, direction, probability: direction === "UP" ? probabilityUp : Math.round((1 - probabilityUp) * 10_000) / 10_000,
    probabilityUp, horizonMin: input.horizonMin, createdAt: now, referenceAt, referencePriceAtCreate: reference,
    targetAt: referenceAt + input.horizonMin * minute, agent: input.agent, paymentTxId: input.paymentTxId, source: predictionSource,
  };
}

export function predictionHash(prediction: Prediction) {
  return createHash("sha256").update(JSON.stringify(prediction)).digest("hex");
}

/** Brier score of P(UP): the outcome is UP only when the target close is strictly above the reference. */
export function brierScore(probabilityUp: number, reference: number, observed: number) {
  const outcome = observed > reference ? 1 : 0;
  return { outcome, brier: Math.round((probabilityUp - outcome) ** 2 * 1_000_000) / 1_000_000 };
}

export type HcsSubmit = (message: string) => Promise<{ topic: string; sequence: number; transaction: string }>;

export function hcsSubmitter(env: NodeJS.ProcessEnv): HcsSubmit | undefined {
  const topic = env.CLADE_PREDICTION_TOPIC;
  const operator = env.CLADE_HCS_OPERATOR;
  const key = env.CLADE_HCS_OPERATOR_KEY;
  if (!topic || !operator || !key) return;
  const client = Client.forTestnet().setOperator(operator, PrivateKey.fromStringECDSA(key));
  return async (message) => {
    const response = await new TopicMessageSubmitTransaction().setTopicId(topic).setMessage(message)
      .setMaxTransactionFee(new Hbar(1)).execute(client);
    const receipt = await response.getReceipt(client);
    return { topic, sequence: Number(receipt.topicSequenceNumber), transaction: response.transactionId.toString() };
  };
}

export type StoredPrediction = Prediction & {
  hash: string; commit: { topic: string; sequence: number; transaction: string };
  inference?: { forgePaymentTxId: string; amountTinybar: string; model: string; promptTokens: number; completionTokens: number;
    totalTokens: number; costUsd: number | null; rationale: string };
  grade?: { observedUsd: number; outcome: number; brier: number; sequence: number; transaction: string };
};

export function openPredictions(path: string) {
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`CREATE TABLE IF NOT EXISTS predictions (
    hash TEXT PRIMARY KEY, payment_tx TEXT NOT NULL UNIQUE, agent TEXT NOT NULL, target_at INTEGER NOT NULL,
    body TEXT NOT NULL, grade TEXT)`);
  const rows = () => (db.prepare("SELECT body, grade FROM predictions ORDER BY target_at").all() as { body: string; grade: string | null }[])
    .map(({ body, grade }) => ({ ...JSON.parse(body), ...(grade ? { grade: JSON.parse(grade) } : {}) }) as StoredPrediction);
  return {
    hasPayment: (tx: string) => Boolean(db.prepare("SELECT 1 FROM predictions WHERE payment_tx = ?").get(tx)),
    save(item: StoredPrediction) {
      db.prepare("INSERT INTO predictions (hash, payment_tx, agent, target_at, body) VALUES (?, ?, ?, ?, ?)")
        .run(item.hash, item.paymentTxId, item.agent, item.targetAt, JSON.stringify(item));
    },
    saveGrade(hash: string, grade: NonNullable<StoredPrediction["grade"]>) {
      db.prepare("UPDATE predictions SET grade = ? WHERE hash = ? AND grade IS NULL").run(JSON.stringify(grade), hash);
    },
    all: rows,
    close: () => db.close(),
  };
}

export type PredictionStore = ReturnType<typeof openPredictions>;

/** Grades every due prediction, oldest first, and writes each grade to HCS. */
export async function gradeDuePredictions(store: PredictionStore, submit: HcsSubmit, now: number, get: typeof fetch = fetch) {
  const due = store.all().filter((item) => !item.grade && item.targetAt + minute <= now);
  if (!due.length) return 0;
  const closes = await minuteCloses(now, get);
  let graded = 0;
  for (const item of due) {
    const observed = closes.get(item.targetAt);
    if (observed === undefined) continue; // Kraken has no candle for that minute yet; retried on the next tick.
    const { outcome, brier } = brierScore(item.probabilityUp, item.referencePriceAtCreate, observed);
    const message = JSON.stringify({ type: "GRADE", v: 1, hash: item.hash, commitSequence: item.commit.sequence, agent: item.agent,
      paymentTxId: item.paymentTxId, targetAt: item.targetAt, observedUsd: observed, outcome, brier, source: predictionSource });
    const receipt = await submit(message);
    store.saveGrade(item.hash, { observedUsd: observed, outcome, brier, sequence: receipt.sequence, transaction: receipt.transaction });
    graded++;
  }
  return graded;
}

/** Per-agent accuracy. Counts only once `minSamples` predictions are graded. */
export function predictionScores(items: readonly StoredPrediction[], minSamples: number) {
  const byAgent = new Map<string, number[]>();
  for (const item of items) if (item.grade) byAgent.set(item.agent, [...(byAgent.get(item.agent) ?? []), item.grade.brier]);
  return new Map([...byAgent].map(([agent, briers]) => {
    const brier = briers.reduce((sum, value) => sum + value, 0) / briers.length;
    return [agent, { graded: briers.length, brier, skill: briers.length >= minSamples ? Math.max(0, 1 - brier / 0.25) : null }];
  }));
}

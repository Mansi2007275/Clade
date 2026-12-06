// pnpm demo
//
// Walks the live Clade flow on Hedera testnet and prints every proof link. Real transactions only:
// - The external purchase is made by a real outside buyer in the browser. This script never pays with its own key;
//   it prints the pay link and waits until Mirror Node shows a new prediction paid by an account outside
//   CLADE_TEAM_ACCOUNTS.
// - The kill-switch test (PAUSE, then RESUME) is ADMIN-TRIGGERED: it posts to the control topic with the operator key.
// - `pnpm demo --team-rehearsal` also accepts a purchase from a team wallet (made by a person in the browser), for
//   rehearsals and recordings. It is labelled TEAM REHEARSAL everywhere and never counts as external revenue.
import { spawnSync } from "node:child_process";
import { parseAccountList } from "./ledger.ts";

const origin = (process.env.CLADE_PUBLIC_ORIGIN ?? "").replace(/\/$/, "");
const headers = { "ngrok-skip-browser-warning": "1", Accept: "application/json" };
const mirror = "https://testnet.mirrornode.hedera.com/api/v1";
const tx = (id: string) => `https://hashscan.io/testnet/transaction/${id}`;
const topicMessage = (topic: string, sequence: number | string) => `https://hashscan.io/testnet/topic/${topic}/message/${sequence}`;
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function api<T>(path: string): Promise<T> {
  const response = await fetch(`${origin}${path}`, { headers, signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`${path} returned HTTP ${response.status}`);
  return response.json() as Promise<T>;
}

type Prediction = { hash: string; inference?: { forgePaymentTxId: string; model: string; promptTokens: number; completionTokens: number; costUsd: number | null; rationale: string }; paymentTxId: string; direction: string; probability: number; referencePriceAtCreate: number; targetAt: number;
  commit: { topic: string; sequence: number }; grade?: { brier: number; outcome: number; observedUsd: number; sequence: number } };
type LedgerEntry = { transaction: string; from: string; to: string; kind: string; amountTinybar: string; classification: string;
  consensusTimestamp?: string | null; hcsSequence?: string | null };

const status = (entry: LedgerEntry) => entry.consensusTimestamp ? "tx_verified" : entry.hcsSequence ? "hcs_confirmed" : "pending";

function step(title: string) {
  console.log(`\n=== ${title} ===`);
}

async function payer(transaction: string) {
  const response = await fetch(`${mirror}/transactions/${transaction}`, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) return;
  const body = await response.json();
  const row = body.transactions?.[0];
  if (row?.result !== "SUCCESS") return;
  return (row.transfers as { account: string; amount: number }[]).find((entry) => entry.amount < 0 && entry.account !== row.transaction_id.split("-")[0])?.account;
}

async function demo() {
  if (!origin) throw new Error("Set CLADE_PUBLIC_ORIGIN");
  const rehearsal = process.argv.includes("--team-rehearsal");
  if (rehearsal) console.log("*** TEAM REHEARSAL: a team wallet purchase is accepted for this run. It is internal, not external revenue. ***");
  const team = parseAccountList(process.env.CLADE_TEAM_ACCOUNTS);
  for (const id of [process.env.CLADE_HCS_OPERATOR, process.env.CLADE_QUANT_ACCOUNT, process.env.CLADE_FORGE_ACCOUNT, process.env.CLADE_TREASURY_ACCOUNT]) if (id) team.add(id);

  step("1. Fleet");
  const fleet = await api<{ decision?: { epoch: number; accounts: Record<string, unknown>[] }; epochPublication?: { topic: string; sequence: string } }>("/api/fleet");
  for (const agent of fleet.decision?.accounts ?? []) {
    console.log(`${String(agent.label).padEnd(12)} ${agent.account}  action=${agent.action}  balance=${agent.balanceTinybar} tinybar  skill=${agent.skill ?? "n/a"}`);
  }
  const quote = await fetch(`${origin}/a/quant/predict`, { headers, signal: AbortSignal.timeout(20_000) });
  console.log(`Prediction quote: HTTP ${quote.status} (price from ENS record eth.clade.prediction-price on quant.${process.env.CLADE_ENS_ROOT})`);

  step("2. External buyer pays for one prediction (browser, real wallet)");
  const before = new Set((await api<Prediction[]>("/api/predictions")).map(({ hash }) => hash));
  console.log(`Open ${origin}/dashboard/#prediction, press "Buy prediction" and pay from a wallet outside the team.`);
  console.log("Waiting for Mirror Node to show a new prediction paid by an external account (up to 30 minutes)...");
  let bought: Prediction | undefined;
  for (const deadline = Date.now() + 30 * 60_000; !bought && Date.now() < deadline;) {
    await sleep(10_000);
    const items = await api<Prediction[]>("/api/predictions").catch(() => [] as Prediction[]); // agents may be restarting
    for (const item of items) {
      if (before.has(item.hash)) continue;
      const from = await payer(item.paymentTxId);
      if (!from) continue;
      before.add(item.hash);
      if (team.has(from) && rehearsal) {
        bought = item;
        console.log(`TEAM REHEARSAL purchase by ${from} (internal, builder money, not external revenue)`);
        continue;
      }
      if (team.has(from)) {
        console.log(`New prediction paid by team account ${from}: internal, not counted. Still waiting for an external buyer.`);
        continue;
      }
      bought = item;
      console.log(`External payer ${from}`);
    }
  }
  if (!bought) throw new Error("No external prediction purchase within 30 minutes");
  console.log(`Payment:    ${tx(bought.paymentTxId)}`);
  console.log(`HCS commit: ${topicMessage(bought.commit.topic, bought.commit.sequence)} (before delivery)`);
  console.log(`Prediction: HBAR/USD ${bought.direction} p=${bought.probability} ref=$${bought.referencePriceAtCreate}`);

  step("3. Quant pays Forge for this prediction (x402, agent to agent)");
  const ledger = await api<{ externalPayerCount: number; externalRevenueTinybar: string; entries: LedgerEntry[];
    books?: { fleet: Record<string, string | number> } }>("/api/ledger");
  if (bought.inference) {
    const forgeEntry = ledger.entries.find((entry) => entry.transaction === bought!.inference!.forgePaymentTxId);
    console.log(`Forge payment: ${tx(bought.inference.forgePaymentTxId)} [${forgeEntry ? status(forgeEntry) : "pending"}]`);
    console.log(`Model ${bought.inference.model}, ${bought.inference.promptTokens} + ${bought.inference.completionTokens} tokens, LLM cost ${bought.inference.costUsd ?? "price not configured"} USD`);
    console.log(`Rationale: ${bought.inference.rationale}`);
  } else console.log("This prediction has no Forge payment recorded.");

  step("4. Ledger status");
  for (const entry of ledger.entries.slice(-6)) {
    console.log(`${entry.kind.padEnd(7)} ${entry.from} -> ${entry.to} ${entry.amountTinybar} tinybar  ${entry.classification.padEnd(11)} [${status(entry)}]  ${tx(entry.transaction)}`);
  }
  if (ledger.books) console.log(`Fleet P&L: ${JSON.stringify(ledger.books.fleet)}`);

  step("5. Grade (Kraken HBAR/USD 1-minute close at the horizon, Brier score, on HCS)");
  while (!bought.grade) {
    await sleep(15_000);
    bought = (await api<Prediction[]>("/api/predictions").catch(() => [] as Prediction[])).find(({ hash }) => hash === bought!.hash) ?? bought;
  }
  console.log(`Observed $${bought.grade.observedUsd}, outcome ${bought.grade.outcome ? "UP" : "DOWN"}, Brier ${bought.grade.brier}`);
  console.log(`GRADE on HCS: ${topicMessage(bought.commit.topic, bought.grade.sequence)}`);

  step("6. Selector epoch (deterministic fitness 40/35/15/10)");
  const latest = await api<{ decision?: { epoch: number; accounts: Record<string, unknown>[]; childCandidate: unknown };
    epochPublication?: { topic: string; sequence: string }; births: Record<string, unknown>[]; retirements: Record<string, unknown>[] }>("/api/fleet");
  console.log(`Epoch ${latest.decision?.epoch}: ${latest.epochPublication ? topicMessage(latest.epochPublication.topic, latest.epochPublication.sequence) : "not yet on HCS"}`);
  for (const agent of latest.decision?.accounts ?? []) console.log(`  ${agent.label}: ${agent.action} (${agent.reason}) fitness=${agent.fitnessScore ?? "old formula"}`);
  console.log(`Child candidate: ${latest.decision?.childCandidate ? JSON.stringify(latest.decision.childCandidate) : "none (birth gates not met)"}`);

  step("7. Births and retirements");
  for (const birth of latest.births) console.log(`BIRTH ${JSON.stringify(birth)}`);
  if (!latest.births.length) console.log("No birth yet: needs real external profit >= seed + fee, 2 external payers and 3 graded predictions.");
  for (const retired of latest.retirements) {
    const publication = retired.publication as { topic: string; sequence: string } | undefined;
    console.log(`RETIRED ${retired.label} ${retired.account}: sweep ${tx(String(retired.transaction))}${publication ? `, HCS ${topicMessage(publication.topic, publication.sequence)}` : ""}`);
  }

  step("8. Treasurer decision");
  const audit = await api<Record<string, unknown>[]>("/api/treasury/audit");
  console.log(audit.length ? JSON.stringify(audit.at(-1), null, 2) : "No treasurer decision recorded in this ledger yet.");

  const pnl = await api<{ trades: Record<string, unknown>[]; adviserTradeScores: Record<string, number> }>("/api/treasury/pnl").catch(() => undefined);
  if (pnl) {
    for (const trade of pnl.trades) console.log(`Trade epoch ${trade.epoch}: P&L ${trade.pnlTinybar} tinybar (marked to market on SaucerSwap)`);
    console.log(`Adviser trade scores (feed the next epoch's adviser ranking): ${JSON.stringify(pnl.adviserTradeScores)}`);
  }

  step("9. Kill switch (ADMIN-TRIGGERED: operator posts PAUSE, then RESUME)");
  for (const action of ["pause", "resume"] as const) {
    const run = spawnSync(process.execPath, ["--env-file=.env", "--experimental-strip-types", "--no-warnings", "src/control.ts", action], { encoding: "utf8" });
    if (run.status !== 0) throw new Error(`control ${action} failed: ${run.stderr.trim().split("\n").at(-1)}`);
    console.log(run.stdout.trim());
    await sleep(6000); // agents poll the control topic every 3 seconds
    const check = await fetch(`${origin}/a/quant/predict`, { headers, signal: AbortSignal.timeout(20_000) });
    console.log(`After ${action.toUpperCase()}: /a/quant/predict -> HTTP ${check.status} (${action === "pause" ? "expect 503" : "expect 402"})`);
  }
  console.log("\nDemo finished.");
}

try { await demo(); } catch (error) {
  console.error(error instanceof Error ? error.message : "Demo failed");
  process.exitCode = 1;
}

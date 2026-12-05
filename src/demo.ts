// `pnpm demo`: serves the dashboard with SAMPLE data for a UI preview.
// Nothing here is a Hedera transaction. All account IDs are obviously fake.
import { rmSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { createCladeService } from "./app.ts";
import { openLedger } from "./ledger.ts";

if (process.env.CLADE_PAY_TO) {
  console.error("pnpm demo refuses to run while CLADE_PAY_TO is set. Demo data must never mix with a paid service.");
  process.exit(1);
}

const directory = fileURLToPath(new URL("../data/demo/", import.meta.url));
const ledgerPath = join(directory, "ledger.sqlite");
const selectorPath = join(directory, "selector.sqlite");
for (const path of [ledgerPath, selectorPath]) {
  for (const suffix of ["", "-wal", "-shm"]) rmSync(`${path}${suffix}`, { force: true });
}

const quant = "0.0.1001";
const forge = "0.0.1002";
const sibling = "0.0.1003";
const buyer = "0.0.2001";
const team = new Set([quant, forge, sibling]);
const independent = new Set([buyer]);
const now = Math.floor(Date.now() / 1000);

const settlements = [
  { from: buyer, to: quant, amountTinybar: "5000000", kind: "revenue", age: 5400 },
  { from: quant, to: forge, amountTinybar: "1000000", kind: "cost", age: 5390 },
  { from: buyer, to: quant, amountTinybar: "5000000", kind: "revenue", age: 3600 },
  { from: sibling, to: quant, amountTinybar: "5000000", kind: "revenue", age: 2400 },
  { from: quant, to: forge, amountTinybar: "1000000", kind: "cost", age: 1200 },
  { from: buyer, to: quant, amountTinybar: "4500000", kind: "revenue", age: null },
] as const;

const ledger = openLedger(ledgerPath, team, independent);
const ids: Array<[string, number | null]> = [];
settlements.forEach(({ from, to, amountTinybar, kind, age }, index) => {
  const transaction = `${from}-${now - (age ?? 30)}-${String(index + 1).padStart(9, "0")}`;
  ledger.record({ transaction, from, to, amountTinybar, kind });
  ids.push([transaction, age]);
});
ledger.close();

const db = new DatabaseSync(ledgerPath);
const mark = db.prepare("UPDATE settlements SET consensus_timestamp = ? WHERE tx = ?");
for (const [transaction, age] of ids) {
  if (age !== null) mark.run(`${now - age + 2}.000000001`, transaction);
}
db.close();

const selector = openLedger(selectorPath, team, independent);
const agent = { census: "active", externalOrders: 0 } as const;
selector.recordEpoch({
  epoch: 1,
  accounts: [
    { ...agent, account: quant, label: "quant-a", action: "keep", nextPriceTinybar: "5000000", revenueTinybar: "10000000",
      costTinybar: "2000000", balanceTinybar: "112000000", externalOrders: 2, reason: "Sample: profitable with outside buyers" },
    { ...agent, account: forge, label: "forge", action: "keep", nextPriceTinybar: "1000000", revenueTinybar: "0",
      costTinybar: "0", balanceTinybar: "102000000", reason: "Sample: supplier to the quants" },
    { ...agent, account: sibling, label: "quant-b", action: "pause", nextPriceTinybar: "5000000", revenueTinybar: "0",
      costTinybar: "0", balanceTinybar: "95000000", reason: "Sample: no outside customer for two epochs" },
  ],
  childCandidate: null,
});
selector.close();

const service = await createCladeService({
  CLADE_DEMO: "1",
  CLADE_LEDGER_PATH: ledgerPath,
  CLADE_SELECTOR_PATH: selectorPath,
  CLADE_TEAM_ACCOUNTS: [...team].join(","),
  CLADE_INDEPENDENT_ACCOUNTS: buyer,
});
const port = 4021;
service.app.listen(port, "127.0.0.1", () => {
  console.log("DEMO DATA – not on-chain evidence");
  console.log(`Clade demo dashboard on http://127.0.0.1:${port}`);
});

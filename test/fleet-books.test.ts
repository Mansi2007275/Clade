import assert from "node:assert/strict";
import { test } from "node:test";
import { entryStatus, entryType, fleetBooks } from "../src/fleet-books.ts";
import type { LedgerEntry } from "../src/contracts.ts";

const agents = new Set(["0.0.10", "0.0.11"]);
const team = new Set(["0.0.10", "0.0.11", "0.0.99"]);
const row = (from: string, to: string, amount: string, verified = true): LedgerEntry => ({
  transaction: `${from}-${to}-${amount}`, from, to, amountTinybar: amount, kind: "revenue", classification: "unclassified",
  ...(verified ? { consensusTimestamp: "1.000000001" } : {}),
});

test("external vs internal vs builder top-up classification", () => {
  assert.equal(entryType(row("0.0.500", "0.0.10", "1"), agents, team), "external");
  assert.equal(entryType(row("0.0.10", "0.0.11", "1"), agents, team), "internal");
  assert.equal(entryType(row("0.0.99", "0.0.10", "1"), agents, team), "builder_topup");
  assert.equal(entryType(row("0.0.10", "0.0.700", "1"), agents, team), "cost_external");
});

test("status never reports pending entries as verified", () => {
  assert.equal(entryStatus({}), "pending");
  assert.equal(entryStatus({ hcsSequence: "3" }), "hcs_confirmed");
  assert.equal(entryStatus({ consensusTimestamp: "1.1", hcsSequence: "3" }), "tx_verified");
});

test("fleet P&L removes internal transfers and keeps builder top-ups separate", () => {
  const books = fleetBooks([
    row("0.0.500", "0.0.10", "500"), row("0.0.501", "0.0.10", "500"), row("0.0.10", "0.0.11", "90"),
    row("0.0.99", "0.0.10", "1000"), row("0.0.502", "0.0.10", "500", false),
  ], agents, team);
  assert.deepEqual(books.fleet, { externalRevenueTinybar: "1000", externalCostTinybar: "0", netTinybar: "1000",
    internalTransfersRemovedTinybar: "90", builderTopupTinybar: "1000", uniqueExternalPayers: 2, unverifiedEntries: 1 });
  const quant = books.agents.find(({ account }) => account === "0.0.10")!;
  assert.equal(quant.netTinybar, "910");
  assert.equal(books.agents.find(({ account }) => account === "0.0.11")!.netTinybar, "90");
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { renderEvidence } from "../src/evidence.ts";

test("evidence report links every settlement, HCS message and epoch commitment", () => {
  const tx = "0.0.2001-1796458561-908000387";
  const markdown = renderEvidence({
    generatedAt: "2026-12-06T10:00:00.000Z",
    service: "http://127.0.0.1:4021",
    setup: { payer: "0.0.10", quant: "0.0.11", forge: "0.0.12", topic: "0.0.13" },
    health: { payments: "x402" },
    books: [{
      label: "quant", account: "0.0.11",
      snapshot: {
        externalRevenueTinybar: "5000000", externalCostTinybar: "0", unclassifiedCostTinybar: "0",
        entries: [{
          transaction: tx, from: "0.0.2001", to: "0.0.11", amountTinybar: "5000000", kind: "revenue",
          classification: "independent", consensusTimestamp: "1796458572.065428595", publication: { topic: "0.0.13", sequence: "4" },
        }],
      },
    }],
    transfers: { [tx]: { result: "SUCCESS", deltas: { "0.0.2001": "-5000000", "0.0.11": "5000000" } } },
    messages: { "0.0.13/4": { sequence: "4", text: "{}" } },
    fleet: null,
    epoch: null,
  });
  assert.match(markdown, /External revenue \(verified, independent buyers\): \*\*0\.05 HBAR\*\*/);
  assert.match(markdown, /https:\/\/hashscan\.io\/testnet\/transaction\/1796458572\.065428595/);
  assert.match(markdown, /\[SUCCESS\]\(https:\/\/testnet\.mirrornode\.hedera\.com\/api\/v1\/transactions\/0\.0\.2001-1796458561-908000387\)/);
  assert.match(markdown, /0\.0\.2001 -0\.05 HBAR, 0\.0\.11 0\.05 HBAR/);
  assert.match(markdown, /\[#4\]\(https:\/\/testnet\.mirrornode\.hedera\.com\/api\/v1\/topics\/0\.0\.13\/messages\/4\) ✓ decoded/);
  assert.match(markdown, /The selector has not recorded an epoch yet/);
});

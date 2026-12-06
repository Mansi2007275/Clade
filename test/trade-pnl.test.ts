import assert from "node:assert/strict";
import { test } from "node:test";
import { markTrades, tradeScores } from "../src/trade-pnl.ts";
import type { TreasuryAuditDecision } from "../src/contracts.ts";

const decision = (epoch: number, received: string): TreasuryAuditDecision => ({
  epoch, guard: "passed", action: "swap", swapHash: "0x1", publication: null,
  swap: { hash: "0x1", transaction: "t", consensusTimestamp: "1.1", treasury: "0.0.9", inputTinybar: "1000", receivedSauceAtomic: received, chargedFeeTinybar: "10" },
  payments: [{ transaction: "a", recipient: "0.0.1", amountTinybar: "5" }, { transaction: "b", recipient: "0.0.2", amountTinybar: "5" }],
} as TreasuryAuditDecision);

test("swaps are marked to market net of fees and advice", async () => {
  const client = { readContract: async ({ args }: { args: readonly [bigint, readonly string[]] }) => [args[0], args[0] * 2n] } as never;
  const [win, loss] = await markTrades(client, [decision(1, "600"), decision(2, "400")]);
  assert.equal(win!.pnlTinybar, String(1200 - 1000 - 20));
  assert.equal(loss!.pnlTinybar, String(800 - 1000 - 20));
});

test("trade scores are (wins - losses) / trades", () => {
  const scores = tradeScores([{ advisers: ["0.0.1", "0.0.2"], pnlTinybar: "5" }, { advisers: ["0.0.1"], pnlTinybar: "-1" }]);
  assert.equal(scores.get("0.0.1"), 0);
  assert.equal(scores.get("0.0.2"), 1);
});

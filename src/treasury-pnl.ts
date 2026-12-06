// pnpm treasury:pnl
//
// Prints the live mark-to-market P&L of every published treasury swap and the advisers' trade scores, the same
// numbers the treasurer uses to rank advisers at the next epoch. Read-only.
import type { TreasuryAuditDecision } from "./contracts.ts";
import { identityClient } from "./identity.ts";
import { markTrades, tradeScores } from "./trade-pnl.ts";

async function run() {
  const origin = process.env.CLADE_PUBLIC_ORIGIN?.replace(/\/$/, "");
  if (!origin) throw new Error("Set CLADE_PUBLIC_ORIGIN");
  const response = await fetch(`${origin}/api/treasury/audit`, { headers: { "ngrok-skip-browser-warning": "1" }, signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`Treasury audit returned HTTP ${response.status}`);
  const decisions = (await response.json() ?? []) as TreasuryAuditDecision[];
  const trades = await markTrades(identityClient(), decisions);
  console.log(JSON.stringify({ source: "SaucerSwap V1 getAmountsOut SAUCE -> WHBAR (Hedera testnet)", trades,
    adviserTradeScores: Object.fromEntries(tradeScores(trades)) }, null, 2));
}

try { await run(); } catch (error) {
  console.error(error instanceof Error ? error.message.split("\n")[0] : "P&L check failed");
  process.exitCode = 1;
}

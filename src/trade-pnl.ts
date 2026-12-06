// P1-6 feedback: mark each past treasury swap to market and score the advisers who recommended it.
//
// P&L (tinybar) = what the received SAUCE is worth now (SaucerSwap getAmountsOut SAUCE -> WHBAR, the same router and
// pool the swap used) - HBAR put in - network fee - advice paid. An adviser's trade score is (profitable - losing)
// / trades, in -1..1. The treasurer ranks advisers by skill x (1 + 0.25 x trade score), so advice that lost money
// counts for less next epoch.
import { parseAbi, type PublicClient } from "viem";
import type { TreasuryAuditDecision } from "./contracts.ts";
import { saucerswapPath, saucerswapRouter } from "./saucerswap.ts";

const routerAbi = parseAbi(["function getAmountsOut(uint256 amountIn, address[] path) view returns (uint256[])"]);
export const tradeWeight = 0.25;

export type TradeResult = { epoch: number; advisers: string[]; inputTinybar: string; valueNowTinybar: string; costsTinybar: string; pnlTinybar: string };

export async function markTrades(client: Pick<PublicClient, "readContract">, decisions: readonly TreasuryAuditDecision[]): Promise<TradeResult[]> {
  const results: TradeResult[] = [];
  for (const decision of decisions) {
    const swap = decision.swap;
    if (decision.action !== "swap" || !swap || !swap.receivedSauceAtomic || BigInt(swap.receivedSauceAtomic) <= 0n) continue;
    const amounts = await client.readContract({ address: saucerswapRouter, abi: routerAbi, functionName: "getAmountsOut",
      args: [BigInt(swap.receivedSauceAtomic), [saucerswapPath[1], saucerswapPath[0]]] });
    const valueNow = amounts.at(-1) ?? 0n; // WHBAR has 8 decimals, so this is tinybar
    const advice = decision.payments.reduce((sum, payment) => sum + BigInt(payment.amountTinybar), 0n);
    const costs = BigInt(swap.chargedFeeTinybar ?? "0") + advice;
    results.push({ epoch: decision.epoch, advisers: decision.payments.map(({ recipient }) => recipient),
      inputTinybar: swap.inputTinybar, valueNowTinybar: String(valueNow), costsTinybar: String(costs),
      pnlTinybar: String(valueNow - BigInt(swap.inputTinybar) - costs) });
  }
  return results;
}

export function tradeScores(results: readonly Pick<TradeResult, "advisers" | "pnlTinybar">[]) {
  const tally = new Map<string, { wins: number; trades: number }>();
  for (const result of results) {
    const win = BigInt(result.pnlTinybar) > 0n;
    for (const adviser of new Set(result.advisers)) {
      const row = tally.get(adviser) ?? { wins: 0, trades: 0 };
      row.trades++;
      if (win) row.wins++;
      tally.set(adviser, row);
    }
  }
  return new Map([...tally].map(([account, { wins, trades }]) => [account, (2 * wins - trades) / trades]));
}

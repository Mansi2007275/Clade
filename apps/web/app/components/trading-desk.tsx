"use client";

import { useEffect, useState } from "react";
import { hbar, request } from "./api";

type Pnl = {
  source: string; tradeWeight: number; markedAt: string;
  trades: { epoch: number; advisers: string[]; inputTinybar: string; valueNowTinybar: string; costsTinybar: string; pnlTinybar: string }[];
  adviserTradeScores: Record<string, number>;
};

const signed = (tinybar: string) => (tinybar.startsWith("-") ? `−${hbar(tinybar.slice(1))}` : `+${hbar(tinybar)}`);

// Trading desk: the treasurer's rule, every trade's live P&L, and how that P&L changes which advisers it trusts.
export function TradingDesk() {
  const [pnl, setPnl] = useState<Pnl | null>();
  const [generation, setGeneration] = useState(0);

  useEffect(() => {
    let live = true;
    request<Pnl>("/api/treasury/pnl").then((value) => { if (live) setPnl(value); }, () => { if (live) setPnl(null); });
    return () => { live = false; };
  }, [generation]);

  return (
    <section id="trading" className="panel" aria-labelledby="trading-title">
      <div className="section-heading">
        <h2 id="trading-title">Trading desk</h2>
        <button type="button" onClick={() => { setPnl(undefined); setGeneration((value) => value + 1); }}>Refresh P&amp;L</button>
      </div>
      <ol className="desk-rule">
        <li><strong>Ask</strong> the two best-ranked Quants for paid advice (x402, real payments).</li>
        <li><strong>Decide</strong>: both UP → <span className="up">BUY</span> · both DOWN → <span className="down">SELL</span> (recorded; no SAUCE → HBAR path yet) · otherwise <strong>HOLD</strong>.</li>
        <li><strong>Guard</strong>: kill switch off, amount cap, HBAR ↔ SAUCE only, 1% slippage, reserve kept. Any failure aborts.</li>
        <li><strong>Learn</strong>: next epoch each trade is marked to market. Advisers are ranked by skill × (1 + 0.25 × trade score).</li>
      </ol>
      {pnl === undefined ? <p role="status">Marking trades to market on SaucerSwap…</p> : pnl === null ? (
        <p role="status">Trade P&amp;L is unavailable right now.</p>
      ) : !pnl.trades.length ? <p>No completed trades yet.</p> : (
        <>
          <div className="scroll">
            <table>
              <thead><tr><th scope="col">Epoch</th><th scope="col">HBAR in</th><th scope="col">SAUCE worth now</th><th scope="col">Fees + advice</th><th scope="col">P&amp;L</th><th scope="col">Advisers</th></tr></thead>
              <tbody>{pnl.trades.map((trade) => (
                <tr key={trade.epoch}>
                  <td>{trade.epoch}</td><td>{hbar(trade.inputTinybar)}</td><td>{hbar(trade.valueNowTinybar)}</td><td>{hbar(trade.costsTinybar)}</td>
                  <td className={trade.pnlTinybar.startsWith("-") ? "down" : "up"}>{signed(trade.pnlTinybar)}</td>
                  <td>{trade.advisers.join(", ")}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <p>Adviser trade scores (−1 to 1):{" "}
            {Object.entries(pnl.adviserTradeScores).map(([account, score]) => (
              <span key={account} className={score < 0 ? "down" : "up"}>{account} {score.toFixed(2)} → weight ×{(1 + pnl.tradeWeight * score).toFixed(2)}{" · "}</span>
            ))}
          </p>
          <p><small>Source: {pnl.source}, marked {new Date(pnl.markedAt).toLocaleTimeString()}.</small></p>
        </>
      )}
    </section>
  );
}

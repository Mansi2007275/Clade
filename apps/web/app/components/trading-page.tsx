"use client";

import type { FleetSnapshot } from "../../../../src/contracts";
import { type Audit, fmtHbar, fmtSigned, hederaTime, nameOf, toHbar, tone } from "./fleet-model";
import { DataTable, Empty, hashscan, KpiCard, KpiGrid, PageHead, Panel, Skeleton, StatusPill, TxLink, useLive } from "./ui";

type AuditMessage = { sequence: number; consensusTimestamp: string; body: Record<string, unknown> & { event?: string } };
type Opinion = { account: string; skill?: number; probabilityUp: number; transaction: string; amountTinybar: string; signal?: string };
type State = {
  account: string | null; error?: string;
  balances: { hbarTinybar: string; sauceAtomic: string; sauceAssociated: boolean } | null;
  guards: { maxNotionalTinybar: string | null; reserveTinybar: string | null; maxFeeTinybar: string | null; autoAmountTinybar: string | null;
    slippageBps: number; dailySwapLimit: number; tokenAllowlist: string[]; dryRun: boolean | null; signalThreshold: string };
  saucerswap: {
    version: string; router: { id: string; evm: string }; factory: { evm: string }; pool: { evm: string; pair: string };
    tokens: { whbar: { id: string; evm: string }; sauce: { id: string; evm: string; decimals: number } };
    quoter: { contract: null; note: string }; functions: { quote: string; buy: string; sell: null; sellNote: string }; auditTopic: string | null;
  };
  killSwitch: { ready: boolean; paused: boolean; sequence: number | null } | null;
  audit: AuditMessage[] | null;
};
type Quote = { source: string; router: string; quotedAt: string;
  hbarToSauce: { outputSauceAtomic: string; saucePerHbar: number }; sauceToHbar: { outputTinybar: string; hbarPerSauce: number } };
type Market = { source: string; closes: { at: number; usd: number }[] };
type Pnl = { trades: { epoch: number; inputTinybar: string; valueNowTinybar: string; costsTinybar: string; pnlTinybar: string }[];
  adviserTradeScores: Record<string, number>; tradeWeight: number; markedAt: string };

const notLive = (error: string | null) => Boolean(error && /HTTP 404/.test(error));
const sauce = (atomic: string | number) => `${(Number(atomic) / 1e6).toLocaleString("en-US", { maximumFractionDigits: 4 })} SAUCE`;

function PriceChart({ closes }: { closes: Market["closes"] }) {
  const values = closes.map((item) => item.usd);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1e-6;
  const x = (index: number) => 40 + (index / Math.max(1, closes.length - 1)) * 550;
  const y = (usd: number) => 150 - ((usd - min) / span) * 130;
  const line = closes.map((item, index) => `${x(index)},${y(item.usd)}`).join(" ");
  const last = closes[closes.length - 1]!;
  const first = closes[0]!;
  return (
    <svg className="price-chart" viewBox="0 0 600 175" role="img" aria-label={`HBAR/USD last ${closes.length} minutes, from ${first.usd} to ${last.usd}`}>
      <line x1="40" x2="590" y1="20" y2="20" className="grid-line" /><line x1="40" x2="590" y1="150" y2="150" className="grid-line" />
      <text x="34" y="24" textAnchor="end" className="axis">{max.toFixed(5)}</text>
      <text x="34" y="154" textAnchor="end" className="axis">{min.toFixed(5)}</text>
      <text x="40" y="170" className="axis">{new Date(first.at * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</text>
      <text x="590" y="170" textAnchor="end" className="axis">{new Date(last.at * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</text>
      <polyline points={line} className={last.usd >= first.usd ? "price-line up" : "price-line down"} />
      <circle cx={x(closes.length - 1)} cy={y(last.usd)} r="3.5" className={last.usd >= first.usd ? "price-dot up" : "price-dot down"} />
    </svg>
  );
}

function Guard({ name, ok, detail }: { name: string; ok: boolean | null; detail: string }) {
  return (
    <li className="guard">
      <StatusPill value={ok === null ? "unknown" : ok ? "pass" : "fail"} />
      <span><strong>{name}</strong><span className="note">{detail}</span></span>
    </li>
  );
}

export function TradingPage() {
  const state = useLive<State>("/api/treasury/state");
  const quote = useLive<Quote>("/api/treasury/quote");
  const market = useLive<Market>("/api/market/hbar");
  const audit = useLive<Audit>("/api/treasury/audit");
  const pnl = useLive<Pnl>("/api/treasury/pnl", 60_000);
  const fleet = useLive<FleetSnapshot>("/api/fleet");

  const stateMissing = notLive(state.error);
  const s = state.data;
  const messages = s?.audit ?? [];
  const decisions = messages.filter((item) => item.body.event === "DECISION");
  const swaps = messages.filter((item) => item.body.event === "TREASURY_SWAP");
  const latest = decisions[0];
  const opinions = (latest?.body.opinions as Opinion[] | undefined) ?? [];
  const threshold = Number(s?.guards.signalThreshold ?? "0.5");
  const ups = opinions.filter((item) => item.probabilityUp > threshold).length;
  const downs = opinions.filter((item) => item.probabilityUp < 1 - threshold).length;
  const rule = opinions.length < 2 ? null : ups === opinions.length ? "BUY" : downs === opinions.length ? "SELL" : "HOLD";
  const totalPnl = pnl.data?.trades.reduce((sum, trade) => sum + Number(trade.pnlTinybar), 0);
  const auditTrades = (audit.data ?? []).filter((item) => item.action === "swap");
  const tradeCount = s?.audit ? swaps.length : auditTrades.length;
  const g = s?.guards;
  const balance = s?.balances ? BigInt(s.balances.hbarTinybar) : null;
  const spend = g?.autoAmountTinybar && g.maxFeeTinybar ? BigInt(g.autoAmountTinybar) + BigInt(g.maxFeeTinybar) : null;
  const epochBySwap = new Map(decisions.map((item) => [String(item.body.swap), item.body.epoch as number]));
  const decisionByEpoch = new Map(decisions.map((item) => [item.body.epoch as number, item]));

  return (
    <main id="main-content" className="page">
      <PageHead eyebrow="Treasury desk · SaucerSwap V1 testnet" title="The treasurer trades with guards"
        intro={<>Each epoch the treasurer pays the two best Quants for advice over x402. Both UP → <span className="up">BUY</span> SAUCE on SaucerSwap,
          both DOWN → <span className="down">SELL</span> (recorded only), otherwise <span className="amber">HOLD</span>. Every guard must pass, and the reasoning goes to HCS. This page is read-only: it never swaps.</>}
        updatedAt={state.updatedAt ?? audit.updatedAt} error={stateMissing ? null : state.error} />

      {stateMissing && (
        <div className="notice" role="status">
          <strong>Live treasury endpoints are not deployed on the agents yet</strong> (they need one API restart, scheduled when no payment is in progress).
          Balances, the router quote, guards and the HBAR/USD chart appear then. Trades and P&amp;L below come from the existing endpoints.
        </div>
      )}

      <KpiGrid>
        <KpiCard label="Treasury HBAR" loading={!s && !stateMissing} value={s?.balances ? fmtHbar(s.balances.hbarTinybar, 2) : "—"} tone={s?.balances ? undefined : "muted"}
          note={s?.account ? <TxLink href={hashscan.account(s.account)} text={s.account} /> : stateMissing ? "needs API restart" : s?.error} />
        <KpiCard label="SAUCE held" loading={!s && !stateMissing} value={s?.balances ? sauce(s.balances.sauceAtomic) : "—"} tone="amber"
          note={quote.data && s?.balances ? `≈ ${fmtHbar(Math.round(Number(s.balances.sauceAtomic) / 1e6 * Number(quote.data.sauceToHbar.outputTinybar)), 3)} at router price` : "token 0.0.1183558"} />
        <KpiCard label="Trades" loading={!s && !audit.data} value={tradeCount} note="verified SaucerSwap swaps" />
        <KpiCard label="Trade P&L (marked to market)" loading={!pnl.data && !pnl.error} value={totalPnl === undefined ? "—" : fmtSigned(totalPnl)} tone={totalPnl === undefined ? "muted" : tone(totalPnl)}
          note="SAUCE value now − HBAR in − fees − advice" spark={pnl.data?.trades.map((trade) => toHbar(trade.pnlTinybar))} />
        <KpiCard label="Last decision" loading={!s && !audit.data}
          value={latest ? <StatusPill value={latest.body.swap ? "BUY" : rule ?? "HOLD"}>{latest.body.swap ? "BUY (swapped)" : rule ?? "no trade"}</StatusPill> : audit.data?.[0] ? audit.data[0].action : "—"}
          note={latest ? `epoch ${String(latest.body.epoch)} · guard ${String(latest.body.guard)}` : audit.data?.[0] ? `epoch ${audit.data[0].epoch}` : "no decision yet"} />
      </KpiGrid>

      <div className="grid-2">
        <Panel title="HBAR/USD · Kraken 1-minute" aside={<span className="note">same source that grades predictions</span>}>
          {notLive(market.error) ? <Empty>Live price chart appears after the API restart (endpoint /api/market/hbar).</Empty>
            : !market.data ? <Skeleton rows={4} /> : market.data.closes.length < 2 ? <Empty>Kraken returned no closed candles.</Empty> : (
              <>
                <PriceChart closes={market.data.closes} />
                <p className="mono">Last close ${market.data.closes[market.data.closes.length - 1]!.usd} · {market.data.closes.length} minutes</p>
              </>
            )}
        </Panel>
        <Panel title="SaucerSwap pool · live router quote" aside={<span className="note">read-only eth_call</span>}>
          {notLive(quote.error) ? <Empty>The live quote appears after the API restart (endpoint /api/treasury/quote).</Empty>
            : quote.error && !quote.data ? <Empty>The SaucerSwap router quote failed: {quote.error}. No number is shown instead of a guess.</Empty>
            : !quote.data ? <Skeleton rows={3} /> : (
              <dl className="facts-list">
                <dt>1 HBAR →</dt><dd className="mono up">{sauce(quote.data.hbarToSauce.outputSauceAtomic)}</dd>
                <dt>1 SAUCE →</dt><dd className="mono">{fmtHbar(quote.data.sauceToHbar.outputTinybar, 6)}</dd>
                <dt>Pair</dt><dd>WHBAR / SAUCE (V1 pool)</dd>
                <dt>Router</dt><dd><TxLink href={hashscan.contract(quote.data.router)} text={quote.data.router} /></dd>
                <dt>Quoted</dt><dd className="mono">{new Date(quote.data.quotedAt).toLocaleTimeString()}</dd>
              </dl>
            )}
        </Panel>
      </div>

      <div className="grid-2">
        <Panel title="Current epoch decision" aside={latest && s?.saucerswap.auditTopic ? <TxLink href={hashscan.message(s.saucerswap.auditTopic, latest.sequence)} text={`#${latest.sequence}`} label={`HCS #${latest.sequence}`} copy={false} /> : undefined}>
          {stateMissing ? (
            audit.data?.[0] ? (
              <div className="stack">
                <p>Epoch {audit.data[0].epoch}: <strong>{audit.data[0].action}</strong>, guard {audit.data[0].guard}.</p>
                <ul className="inline-list">{audit.data[0].payments.map((payment) => (
                  <li key={payment.transaction}><span title={payment.recipient}>{nameOf(fleet.data, payment.recipient)}</span> paid {fmtHbar(payment.amountTinybar)} <TxLink href={hashscan.tx(payment.transaction)} text={payment.transaction} label="x402 tx" /></li>
                ))}</ul>
                <TxLink href={hashscan.message(audit.data[0].publication.topic, audit.data[0].publication.sequence)} text={`#${audit.data[0].publication.sequence}`} label="Full reasoning on HCS" copy={false} />
              </div>
            ) : <Skeleton rows={3} />
          ) : !s ? <Skeleton rows={3} /> : !latest ? <Empty>No treasury decision on HCS yet. The first one is written at the next epoch close.</Empty> : (
            <div className="stack">
              <div className="table-wrap short">
                <table className="data">
                  <thead><tr><th>Adviser</th><th className="num">P(UP)</th><th>Signal</th><th className="num">Skill</th><th>x402 payment</th></tr></thead>
                  <tbody>{opinions.map((item) => (
                    <tr key={item.transaction}>
                      <td title={item.account}>{nameOf(fleet.data, item.account)}</td>
                      <td className="num">{(item.probabilityUp * 100).toFixed(2)}%</td>
                      <td><StatusPill value={item.probabilityUp > threshold ? "UP" : item.probabilityUp < 1 - threshold ? "DOWN" : "HOLD"} /></td>
                      <td className="num">{item.skill === undefined ? "—" : item.skill.toFixed(3)}</td>
                      <td><TxLink href={hashscan.tx(item.transaction)} text={item.transaction} /> <span className="note">{fmtHbar(item.amountTinybar)}</span></td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
              <p>Rule result: {rule ? <StatusPill value={rule} /> : "—"}{" "}
                <span className="note">{rule === "BUY" ? `both advisers above ${threshold}` : rule === "SELL" ? `both below ${1 - threshold}; SELL is recorded, no trade` : rule === "HOLD" ? "advisers disagree or are neutral" : "fewer than two opinions"}</span></p>
              <p>Outcome: guard <strong>{String(latest.body.guard)}</strong>{latest.body.swap ? <> · swap <TxLink href={hashscan.tx(String(latest.body.swap))} text={String(latest.body.swap)} /></> : " · no swap"}
                <span className="note"> (epoch {String(latest.body.epoch)}, {hederaTime(latest.consensusTimestamp)?.toLocaleString()})</span></p>
            </div>
          )}
        </Panel>

        <Panel title="Guards (live)">
          {stateMissing ? <Empty>Live guard values appear after the API restart (endpoint /api/treasury/state).</Empty> : !s || !g ? <Skeleton rows={6} /> : (
            <ul className="guards">
              <Guard name="Kill switch off" ok={s.killSwitch ? s.killSwitch.ready && !s.killSwitch.paused : null}
                detail={s.killSwitch ? (s.killSwitch.paused ? "PAUSED by operator: no trades" : s.killSwitch.ready ? "HCS control topic read, not paused" : "control topic not read yet") : "kill switch not configured"} />
              <Guard name="Max notional" ok={g.maxNotionalTinybar && g.autoAmountTinybar ? BigInt(g.autoAmountTinybar) <= BigInt(g.maxNotionalTinybar) : null}
                detail={`auto trade ${g.autoAmountTinybar ? fmtHbar(g.autoAmountTinybar) : "unset"} ≤ cap ${g.maxNotionalTinybar ? fmtHbar(g.maxNotionalTinybar) : "unset"}`} />
              <Guard name="Token allowlist" ok detail={`only ${g.tokenAllowlist.join(" → ")} on router ${s.saucerswap.router.id}`} />
              <Guard name="Slippage cap" ok={g.slippageBps <= 100} detail={`${g.slippageBps / 100}% minimum-out from the live quote`} />
              <Guard name="Reserve kept" ok={balance !== null && spend !== null && g.reserveTinybar ? balance - spend >= BigInt(g.reserveTinybar) : null}
                detail={`balance ${balance === null ? "?" : fmtHbar(balance, 2)} − trade − fee cap ${g.maxFeeTinybar ? fmtHbar(g.maxFeeTinybar) : "?"} ≥ reserve ${g.reserveTinybar ? fmtHbar(g.reserveTinybar) : "unset"}`} />
              <Guard name="Dry-run flag" ok={g.dryRun === null ? null : true} detail={g.dryRun === null ? "invalid CLADE_TREASURY_DRY_RUN" : g.dryRun ? "dry run ON: simulates only" : "dry run OFF: guarded live swaps allowed"} />
              <Guard name="Daily limit" ok detail={`at most ${g.dailySwapLimit} swaps per day`} />
            </ul>
          )}
        </Panel>
      </div>

      <Panel title="Trades">
        {s?.audit ? (
          <DataTable rows={swaps} rowKey={(item) => String(item.sequence)} empty="No swaps yet."
            columns={[
              { key: "time", label: "Time", render: (item) => hederaTime(String(item.body.consensusTimestamp))?.toLocaleString() ?? "—", sort: (item) => Number(item.body.consensusTimestamp) },
              { key: "epoch", label: "Epoch", render: (item) => epochBySwap.get(String(item.body.hash)) ?? <span className="note">operator (manual, #9)</span> },
              { key: "side", label: "Side", render: () => <StatusPill value="BUY" /> },
              { key: "in", label: "HBAR in", numeric: true, render: (item) => fmtHbar(String(item.body.inputTinybar)) },
              { key: "out", label: "SAUCE out", numeric: true, render: (item) => sauce(String(item.body.receivedSauceAtomic)) },
              { key: "price", label: "SAUCE / HBAR", numeric: true, render: (item) => (Number(item.body.receivedSauceAtomic) / 1e6 / toHbar(String(item.body.inputTinybar))).toFixed(4) },
              { key: "slip", label: "vs 1% floor", numeric: true, render: (item) => {
                const decision = decisionByEpoch.get(epochBySwap.get(String(item.body.hash)) ?? -1);
                const minimum = decision ? Number(decision.body.minimumSauceAtomic) : null;
                return minimum ? `+${(((Number(item.body.receivedSauceAtomic) / minimum) - 1) * 100).toFixed(2)}%` : "—";
              } },
              { key: "fee", label: "Network fee", numeric: true, render: (item) => fmtHbar(String(item.body.chargedFeeTinybar)) },
              { key: "pnl", label: "Trade P&L", numeric: true, render: (item) => {
                const trade = pnl.data?.trades.find((row) => row.epoch === epochBySwap.get(String(item.body.hash)));
                return trade ? <span className={tone(trade.pnlTinybar)}>{fmtSigned(trade.pnlTinybar)}</span> : <span className="note">not advised</span>;
              } },
              { key: "tx", label: "HashScan", render: (item) => <TxLink href={hashscan.tx(String(item.body.transaction))} text={String(item.body.transaction)} /> },
              { key: "hcs", label: "HCS", render: (item) => s.saucerswap.auditTopic ? <TxLink href={hashscan.message(s.saucerswap.auditTopic, item.sequence)} text={`#${item.sequence}`} label={`#${item.sequence}`} copy={false} /> : "—" },
            ]} />
        ) : !audit.data ? <Skeleton rows={3} /> : (
          <DataTable rows={auditTrades} rowKey={(item) => String(item.epoch)} empty="No advised swaps yet."
            columns={[
              { key: "epoch", label: "Epoch", render: (item) => item.epoch },
              { key: "side", label: "Side", render: () => <StatusPill value="BUY" /> },
              { key: "in", label: "HBAR in", numeric: true, render: (item) => item.swap ? fmtHbar(item.swap.inputTinybar) : "—" },
              { key: "out", label: "SAUCE out", numeric: true, render: (item) => item.swap ? sauce(item.swap.receivedSauceAtomic) : "—" },
              { key: "fee", label: "Network fee", numeric: true, render: (item) => item.swap ? fmtHbar(item.swap.chargedFeeTinybar) : "—" },
              { key: "pnl", label: "Trade P&L", numeric: true, render: (item) => { const trade = pnl.data?.trades.find((row) => row.epoch === item.epoch); return trade ? <span className={tone(trade.pnlTinybar)}>{fmtSigned(trade.pnlTinybar)}</span> : "—"; } },
              { key: "tx", label: "HashScan", render: (item) => item.swap ? <TxLink href={hashscan.tx(item.swap.transaction)} text={item.swap.transaction} /> : "—" },
              { key: "hcs", label: "HCS", render: (item) => <TxLink href={hashscan.message(item.publication.topic, item.publication.sequence)} text={`#${item.publication.sequence}`} label={`#${item.publication.sequence}`} copy={false} /> },
            ]} />
        )}
        {pnl.data && Object.keys(pnl.data.adviserTradeScores).length > 0 && (
          <p className="note">Adviser feedback: {Object.entries(pnl.data.adviserTradeScores).map(([account, score]) =>
            `${nameOf(fleet.data, account)} score ${score.toFixed(2)} → weight ×${(1 + pnl.data!.tradeWeight * score).toFixed(2)}`).join(" · ")}. Marked {new Date(pnl.data.markedAt).toLocaleTimeString()}.</p>
        )}
      </Panel>

      <Panel title="How SaucerSwap is used">
        <div className="grid-2">
          <ol className="desk-rule">
            <li><strong>Quote</strong>: the router&apos;s read-only <code>getAmountsOut</code> prices 1 HBAR → SAUCE on the WHBAR/SAUCE V1 pool. SaucerSwap V1 has no Quoter contract.</li>
            <li><strong>Check route</strong>: before a swap the treasurer re-reads the router&apos;s factory and <code>getPair</code>, and aborts if either changed.</li>
            <li><strong>BUY</strong>: <code>swapExactETHForTokens(amountOutMin, [WHBAR, SAUCE], treasury, deadline)</code> with amountOutMin = live quote − 1%.</li>
            <li><strong>SELL</strong>: no SAUCE → HBAR path is wired; a SELL signal is recorded on HCS and no trade is made.</li>
            <li><strong>Audit</strong>: the decision (opinions, guard, swap hash) and the verified swap are written to the HCS audit topic.</li>
          </ol>
          {s ? (
            <dl className="facts-list">
              <dt>Router</dt><dd><TxLink href={hashscan.contract(s.saucerswap.router.id)} text={s.saucerswap.router.id} label={`${s.saucerswap.router.id} · ${s.saucerswap.router.evm.slice(0, 10)}…`} /></dd>
              <dt>Factory</dt><dd><TxLink href={hashscan.contract(s.saucerswap.factory.evm)} text={s.saucerswap.factory.evm} /></dd>
              <dt>Pool</dt><dd><TxLink href={hashscan.contract(s.saucerswap.pool.evm)} text={s.saucerswap.pool.evm} /> <span className="note">{s.saucerswap.pool.pair}</span></dd>
              <dt>Quoter</dt><dd className="note">{s.saucerswap.quoter.note}</dd>
              <dt>WHBAR</dt><dd><TxLink href={hashscan.token(s.saucerswap.tokens.whbar.id)} text={s.saucerswap.tokens.whbar.id} label={s.saucerswap.tokens.whbar.id} /></dd>
              <dt>SAUCE</dt><dd><TxLink href={hashscan.token(s.saucerswap.tokens.sauce.id)} text={s.saucerswap.tokens.sauce.id} label={s.saucerswap.tokens.sauce.id} /></dd>
              <dt>BUY call</dt><dd className="mono">{s.saucerswap.functions.buy}</dd>
              <dt>Audit topic</dt><dd>{s.saucerswap.auditTopic ? <TxLink href={hashscan.topic(s.saucerswap.auditTopic)} text={s.saucerswap.auditTopic} label={s.saucerswap.auditTopic} /> : <span className="down">not configured</span>}</dd>
            </dl>
          ) : stateMissing ? <Empty>Live addresses from the agents&apos; config appear after the API restart.</Empty> : <Skeleton rows={6} />}
        </div>
      </Panel>
    </main>
  );
}

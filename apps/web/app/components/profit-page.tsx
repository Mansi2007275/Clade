"use client";

import { useMemo, useState } from "react";
import type { FleetSnapshot, LedgerSnapshot } from "../../../../src/contracts";
import { apiUrl } from "./api";
import {
  agentStatus, cumulative, FEE_CAP_TINYBAR, fleetAgents, fmtHbar, fmtSigned, hederaTime, MIN_EXTERNAL_PAYERS, MIN_GRADED, nameOf,
  type Prediction, SEED_TINYBAR, toHbar, tone,
} from "./fleet-model";
import { DataTable, Empty, hashscan, KpiCard, KpiGrid, PageHead, Panel, Skeleton, StatusPill, TxLink, useLive } from "./ui";

type Entry = LedgerSnapshot["entries"][number];
type Books = NonNullable<LedgerSnapshot["books"]>;

function Waterfall({ revenue, costs }: { revenue: number; costs: number }) {
  const net = revenue - costs;
  const top = Math.max(revenue, costs, Math.abs(net), 0.0001);
  const scale = (value: number) => (value / top) * 150;
  const bars = [
    { label: "External revenue", value: revenue, y: 170 - scale(revenue), h: scale(revenue), cls: "wf-up" },
    { label: "External costs", value: -costs, y: 170 - scale(revenue), h: scale(costs), cls: "wf-down" },
    { label: "Net", value: net, y: 170 - scale(Math.max(net, 0)), h: scale(Math.abs(net)), cls: net >= 0 ? "wf-net" : "wf-down" },
  ];
  return (
    <svg className="waterfall" viewBox="0 0 360 210" role="img" aria-label={`External revenue ${revenue} HBAR, costs ${costs} HBAR, net ${net} HBAR`}>
      <line x1="20" x2="345" y1="170" y2="170" className="wf-axis" />
      {bars.map((bar, index) => (
        <g key={bar.label} transform={`translate(${30 + index * 110} 0)`}>
          <rect x="0" width="80" y={bar.y} height={Math.max(bar.h, 1)} rx="3" className={bar.cls} />
          <text x="40" y={Math.min(bar.y, 170) - 6} textAnchor="middle" className="wf-value">{bar.value > 0 ? "+" : ""}{bar.value.toFixed(4)}</text>
          <text x="40" y="190" textAnchor="middle" className="wf-label">{bar.label}</text>
        </g>
      ))}
    </svg>
  );
}

function Donut({ parts }: { parts: { label: string; value: number; cls: string }[] }) {
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  return (
    <div className="donut-wrap">
      <svg className="donut" viewBox="0 0 140 140" role="img" aria-label={parts.map((part) => `${part.label} ${part.value.toFixed(4)} HBAR`).join(", ")}>
        <circle cx="70" cy="70" r={radius} className="donut-track" />
        {total > 0 && parts.filter((part) => part.value > 0).map((part) => {
          const length = (part.value / total) * circumference;
          const circle = <circle key={part.label} cx="70" cy="70" r={radius} className={part.cls} strokeDasharray={`${length} ${circumference - length}`} strokeDashoffset={-offset} transform="rotate(-90 70 70)" />;
          offset += length;
          return circle;
        })}
        <text x="70" y="66" textAnchor="middle" className="donut-total">{total.toFixed(3)}</text>
        <text x="70" y="84" textAnchor="middle" className="donut-unit">HBAR in</text>
      </svg>
      <ul className="legend">
        {parts.map((part) => (
          <li key={part.label}><i className={part.cls} aria-hidden="true" />{part.label}<span className="mono">{part.value.toFixed(4)} ℏ</span>
            <span className="note">{total ? `${Math.round((part.value / total) * 100)}%` : "—"}</span></li>
        ))}
      </ul>
    </div>
  );
}

const agentOf = (entry: Entry) => (entry.kind === "revenue" ? entry.to : entry.from);

export function ProfitPage() {
  const ledger = useLive<LedgerSnapshot>("/api/ledger");
  const fleet = useLive<FleetSnapshot>("/api/fleet");
  const predictions = useLive<Prediction[]>("/api/predictions");
  const [filters, setFilters] = useState({ type: "", classification: "", status: "", agent: "" });

  const books: Books | undefined = ledger.data?.books;
  const entries = useMemo(() => ledger.data?.entries ?? [], [ledger.data]);
  const loading = !ledger.data;
  const f = books?.fleet;

  const filtered = entries.filter((entry) =>
    (!filters.type || entry.type === filters.type) && (!filters.classification || entry.classification === filters.classification) &&
    (!filters.status || entry.status === filters.status) && (!filters.agent || agentOf(entry) === filters.agent));
  const options = (pick: (entry: Entry) => string | undefined) => [...new Set(entries.map(pick).filter((value): value is string => Boolean(value)))].sort();

  const quants = fleetAgents(fleet.data).filter((agent) => agent.role === "quant");
  const target = SEED_TINYBAR + FEE_CAP_TINYBAR;

  return (
    <main id="main-content" className="page">
      <PageHead eyebrow="Financial observatory" title="Where the money comes from"
        intro={<>Only <strong>tx_verified</strong> money from <strong>outside</strong> the fleet counts as revenue. Agent-to-agent payments cancel out,
          and builder top-ups are shown separately because they are <strong>not profit</strong>.</>}
        updatedAt={ledger.updatedAt} error={ledger.error}>
        <a className="button btn-small btn-ghost" href={apiUrl("/api/ledger.csv")} download>Download CSV</a>
      </PageHead>

      <KpiGrid>
        <KpiCard label="External revenue" value={f ? fmtHbar(f.externalRevenueTinybar) : "—"} tone="up" loading={loading}
          note={f ? `${f.uniqueExternalPayers} unique external payer${f.uniqueExternalPayers === 1 ? "" : "s"}` : undefined}
          spark={cumulative(entries, (entry) => entry.type === "external")} />
        <KpiCard label="External costs" value={f ? fmtHbar(f.externalCostTinybar) : "—"} tone="down" loading={loading} note="paid to outside the fleet"
          spark={cumulative(entries, (entry) => entry.type === "cost_external")} />
        <KpiCard label="Fleet net" value={f ? fmtSigned(f.netTinybar) : "—"} tone={f ? tone(f.netTinybar) : undefined} loading={loading} note="tx_verified only" />
        <KpiCard label="Internal removed" value={f ? fmtHbar(f.internalTransfersRemovedTinybar) : "—"} tone="muted" loading={loading} note="agent ↔ agent, cancels out"
          spark={cumulative(entries, (entry) => entry.type === "internal")} />
        <KpiCard label="Builder top-ups" value={f ? fmtHbar(f.builderTopupTinybar) : "—"} tone="amber" loading={loading} note="not profit"
          spark={cumulative(entries, (entry) => entry.type === "builder_topup")} />
      </KpiGrid>
      {f && f.unverifiedEntries > 0 && <p className="note">{f.unverifiedEntries} entr{f.unverifiedEntries === 1 ? "y is" : "ies are"} not yet tx_verified and excluded from every total.</p>}

      <div className="grid-2">
        <Panel title="External revenue → costs → net">
          {!f ? <Skeleton rows={4} /> : (
            <>
              <Waterfall revenue={toHbar(f.externalRevenueTinybar)} costs={toHbar(f.externalCostTinybar)} />
              {f.externalRevenueTinybar === "0" && <Empty>No external buyers yet: share the buy link on <a href="/predict/">/predict</a>. Team and builder payments never count as revenue.</Empty>}
            </>
          )}
        </Panel>
        <Panel title="Money in, by type">
          {!f ? <Skeleton rows={4} /> : (
            <Donut parts={[
              { label: "external", value: toHbar(f.externalRevenueTinybar), cls: "seg-external" },
              { label: "internal (removed)", value: toHbar(f.internalTransfersRemovedTinybar), cls: "seg-internal" },
              { label: "builder_topup", value: toHbar(f.builderTopupTinybar), cls: "seg-topup" },
            ]} />
          )}
        </Panel>
      </div>

      <Panel title="Birth readiness" aside={<span className="note">gates from README “Testnet parameters” · the selector decides at each epoch close</span>}>
        {!ledger.data || !fleet.data || !predictions.data ? <Skeleton rows={3} /> : !quants.length ? <Empty>No Quants found.</Empty> : (
          <div className="readiness">
            {quants.map((agent) => {
              const status = agentStatus(fleet.data, agent.account);
              const external = entries.filter((entry) => entry.status === "tx_verified" && entry.type === "external" && entry.to === agent.account);
              const revenue = external.reduce((sum, entry) => sum + Number(entry.amountTinybar), 0);
              const costs = Number(books?.agents.find((row) => row.account === agent.account)?.costTinybar ?? 0);
              const net = revenue - costs;
              const payers = new Set(external.map((entry) => entry.from)).size;
              const graded = predictions.data!.filter((item) => item.agent === agent.account && item.grade).length;
              const missing = [
                net < target && `${fmtHbar(target - net)} more external net profit`,
                payers < MIN_EXTERNAL_PAYERS && `${MIN_EXTERNAL_PAYERS - payers} more unique external payer${MIN_EXTERNAL_PAYERS - payers === 1 ? "" : "s"}`,
                graded < MIN_GRADED && `${MIN_GRADED - graded} more graded prediction${MIN_GRADED - graded === 1 ? "" : "s"}`,
                status.state !== "active" && status.text,
              ].filter(Boolean);
              return (
                <article key={agent.account} className="ready-card">
                  <div className="ready-head"><strong title={agent.account}>{agent.ens ?? agent.label}</strong><StatusPill value={status.state}>{status.text}</StatusPill></div>
                  <label>External net profit <span className="mono">{fmtSigned(net)} / {fmtHbar(target)}</span>
                    <meter min={0} max={target} low={target * 0.5} high={target * 0.99} optimum={target} value={Math.max(0, Math.min(net, target))} /></label>
                  <label>Unique external payers <span className="mono">{payers} / {MIN_EXTERNAL_PAYERS}</span>
                    <meter min={0} max={MIN_EXTERNAL_PAYERS} value={Math.min(payers, MIN_EXTERNAL_PAYERS)} /></label>
                  <label>Graded predictions <span className="mono">{graded} / {MIN_GRADED}</span>
                    <meter min={0} max={MIN_GRADED} value={Math.min(graded, MIN_GRADED)} /></label>
                  <p className={missing.length ? "amber" : "up"}>{missing.length ? `Missing: ${missing.join(" · ")}` : "All gates met: eligible to fund a child at the next epoch close."}</p>
                </article>
              );
            })}
          </div>
        )}
        <p className="note">Target = child seed {fmtHbar(SEED_TINYBAR)} + creation fee cap {fmtHbar(FEE_CAP_TINYBAR)}. External net = verified external revenue − all of the agent&apos;s costs.</p>
      </Panel>

      <Panel title="Per-agent P&L">
        {!books ? <Skeleton rows={4} /> : (
          <DataTable rows={books.agents} rowKey={(row) => row.account} empty="No verified entries yet." defaultSort={{ key: "net", desc: true }}
            columns={[
              { key: "agent", label: "Agent", render: (row) => <span title={row.account}>{nameOf(fleet.data, row.account)} <StatusPill value={agentStatus(fleet.data, row.account).state} /></span> },
              { key: "revenue", label: "Revenue", numeric: true, render: (row) => fmtHbar(row.revenueTinybar), sort: (row) => Number(row.revenueTinybar) },
              { key: "costs", label: "Costs", numeric: true, render: (row) => fmtHbar(row.costTinybar), sort: (row) => Number(row.costTinybar) },
              { key: "net", label: "Net", numeric: true, render: (row) => <span className={tone(row.netTinybar)}>{fmtSigned(row.netTinybar)}</span>, sort: (row) => Number(row.netTinybar) },
              { key: "in", label: "Internal in", numeric: true, render: (row) => fmtHbar(row.internalInTinybar) },
              { key: "out", label: "Internal out", numeric: true, render: (row) => fmtHbar(row.internalOutTinybar) },
              { key: "topup", label: "Top-ups (not profit)", numeric: true, render: (row) => <span className="amber">{fmtHbar(row.builderTopupTinybar)}</span> },
            ]} />
        )}
        <p className="note">Per-agent revenue includes internal payments from other agents; the fleet totals above remove them.</p>
      </Panel>

      <Panel title="Settlements" aside={<span className="note">{filtered.length} of {entries.length}</span>}>
        <div className="filters" role="group" aria-label="Filter settlements">
          {([["type", "Type", options((entry) => entry.type)], ["classification", "Classification", options((entry) => entry.classification)],
            ["status", "Status", options((entry) => entry.status)], ["agent", "Agent", options(agentOf)]] as const).map(([key, label, values]) => (
            <select key={key} aria-label={label} value={filters[key]} onChange={(event) => setFilters({ ...filters, [key]: event.target.value })}>
              <option value="">{label}: all</option>
              {values.map((value) => <option key={value} value={value}>{key === "agent" ? nameOf(fleet.data, value) : value}</option>)}
            </select>
          ))}
        </div>
        {loading ? <Skeleton rows={5} /> : (
          <DataTable rows={filtered} rowKey={(entry, index) => `${entry.transaction}-${entry.kind}-${index}`} empty="No settlements match these filters."
            defaultSort={{ key: "time", desc: true }}
            columns={[
              { key: "time", label: "Time", render: (entry) => hederaTime(entry.consensusTimestamp)?.toLocaleString() ?? "—", sort: (entry) => Number(entry.consensusTimestamp ?? 0) },
              { key: "agent", label: "Agent", render: (entry) => <span title={agentOf(entry)}>{nameOf(fleet.data, agentOf(entry))}</span> },
              { key: "kind", label: "Kind", render: (entry) => entry.kind },
              { key: "counterparty", label: "Counterparty", render: (entry) => { const other = entry.kind === "revenue" ? entry.from : entry.to; return <span title={other}>{nameOf(fleet.data, other)}</span>; } },
              { key: "amount", label: "Amount", numeric: true, render: (entry) => fmtHbar(entry.amountTinybar), sort: (entry) => Number(entry.amountTinybar) },
              { key: "type", label: "Type", render: (entry) => entry.type ? <StatusPill value={entry.type} /> : "—" },
              { key: "class", label: "Class", render: (entry) => <span className="muted">{entry.classification}</span> },
              { key: "status", label: "Status", render: (entry) => entry.status ? <StatusPill value={entry.status} /> : "—" },
              { key: "tx", label: "Transaction", render: (entry) => <TxLink href={hashscan.tx(entry.transaction)} text={entry.transaction} /> },
              { key: "hcs", label: "HCS", render: (entry) => entry.hcsSequence ? <TxLink href={hashscan.message("0.0.11755879", entry.hcsSequence)} text={`#${entry.hcsSequence}`} label={`#${entry.hcsSequence}`} copy={false} /> : "—" },
            ]} />
        )}
      </Panel>
    </main>
  );
}

"use client";

import type { ReactNode } from "react";
import type { FleetSnapshot, LedgerSnapshot } from "../../../../src/contracts";
import {
  type Audit, agentStatus, balanceSeries, cumulative, fleetAgents, fmtHbar, fmtSigned, hederaTime, nameOf, type Prediction, tone,
} from "./fleet-model";
import { Empty, hashscan, KpiCard, KpiGrid, LiveDot, Panel, Skeleton, Sparkline, StatusPill, TxLink, useLive } from "./ui";

const epochSeconds = 3 * 60 * 60;
type Item = { at: number; kind: string; tone: string; text: ReactNode; link?: { href: string; label: string } };

export function Overview() {
  const fleet = useLive<FleetSnapshot>("/api/fleet");
  const ledger = useLive<LedgerSnapshot>("/api/ledger");
  const predictions = useLive<Prediction[]>("/api/predictions");
  const audit = useLive<Audit>("/api/treasury/audit");
  const f = ledger.data?.books?.fleet;
  const data = fleet.data;
  const agents = fleetAgents(data);
  const alive = agents.filter((agent) => agentStatus(data, agent.account).state !== "retired");
  const entries = ledger.data?.entries ?? [];

  const feed: Item[] = [];
  for (const entry of entries) {
    if (entry.kind !== "revenue" || !entry.consensusTimestamp) continue;
    feed.push({ at: Number(entry.consensusTimestamp.split(".")[0]), kind: entry.type ?? "payment", tone: entry.type ?? "internal",
      text: <>{nameOf(data, entry.from)} paid {nameOf(data, entry.to)} {fmtHbar(entry.amountTinybar)}</>, link: { href: hashscan.tx(entry.transaction), label: "tx" } });
  }
  for (const item of predictions.data ?? []) {
    feed.push({ at: item.createdAt, kind: "prediction", tone: "hcs_confirmed", text: <>{nameOf(data, item.agent)} predicted HBAR/USD {item.direction} {Math.round(item.probability * 100)}%</>,
      link: { href: hashscan.message(item.commit.topic, item.commit.sequence), label: `HCS #${item.commit.sequence}` } });
    if (item.grade) feed.push({ at: item.targetAt + 60, kind: "grade", tone: item.grade.outcome === (item.direction === "UP" ? 1 : 0) ? "pass" : "fail",
      text: <>Graded {item.grade.outcome === (item.direction === "UP" ? 1 : 0) ? "✅" : "❌"} · Kraken ${item.grade.observedUsd} · Brier {item.grade.brier.toFixed(3)}</>,
      link: { href: hashscan.message(item.commit.topic, item.grade.sequence), label: `HCS #${item.grade.sequence}` } });
  }
  for (const item of data?.epochs ?? []) {
    feed.push({ at: (item.decision.epoch + 1) * epochSeconds, kind: "epoch", tone: "hold", text: <>Epoch {item.decision.epoch} closed: {item.decision.accounts.filter((a) => a.action === "pause").length} paused, {item.decision.childCandidate ? "1 child candidate" : "no child"}</>,
      link: item.publication ? { href: hashscan.message(item.publication.topic, item.publication.sequence), label: `HCS #${item.publication.sequence}` } : undefined });
  }
  for (const item of data?.births ?? []) {
    if (item.consensusTimestamp) feed.push({ at: Number(item.consensusTimestamp.split(".")[0]), kind: "birth", tone: "active", text: <>{nameOf(data, item.parent)} paid for child {item.label}</>, link: { href: hashscan.tx(item.transaction), label: "tx" } });
  }
  for (const item of data?.retirements ?? []) {
    feed.push({ at: Number(item.consensusTimestamp.split(".")[0]), kind: "retirement", tone: "retired", text: <>{item.label} retired, {fmtHbar(item.sweptTinybar)} swept to the treasury</>, link: { href: hashscan.tx(item.transaction), label: "tx" } });
  }
  for (const item of audit.data ?? []) {
    if (item.swap) feed.push({ at: Number(item.swap.consensusTimestamp.split(".")[0]), kind: "swap", tone: "buy", text: <>Treasurer bought {(Number(item.swap.receivedSauceAtomic) / 1e6).toFixed(2)} SAUCE for {fmtHbar(item.swap.inputTinybar)}</>, link: { href: hashscan.tx(item.swap.transaction), label: "tx" } });
  }
  feed.sort((a, b) => b.at - a.at);
  const loading = !fleet.data || !ledger.data;

  return (
    <>
      <div className="overview-head">
        <LiveDot updatedAt={ledger.updatedAt} error={ledger.error} />
      </div>
      <KpiGrid>
        <KpiCard label="Agents alive" value={alive.length} loading={!data} note={`${agents.length - alive.length} retired`} />
        <KpiCard label="Current epoch" value={data?.decision?.epoch ?? "—"} loading={!data} note="3-hour selection cycle" />
        <KpiCard label="External revenue" value={f ? fmtHbar(f.externalRevenueTinybar) : "—"} tone="up" loading={!ledger.data} spark={cumulative(entries, (e) => e.type === "external")} note="tx_verified only" />
        <KpiCard label="External costs" value={f ? fmtHbar(f.externalCostTinybar) : "—"} tone="down" loading={!ledger.data} />
        <KpiCard label="Fleet net" value={f ? fmtSigned(f.netTinybar) : "—"} tone={f ? tone(f.netTinybar) : undefined} loading={!ledger.data} note="builder top-ups excluded" />
        <KpiCard label="Births" value={data?.births.length ?? 0} loading={!data} tone={data?.births.length ? "up" : "muted"} />
        <KpiCard label="Retirements" value={data?.retirements.length ?? 0} loading={!data} tone="amber" />
        <KpiCard label="External payers" value={f?.uniqueExternalPayers ?? "—"} loading={!ledger.data} tone={f?.uniqueExternalPayers ? "up" : "muted"} note={f?.uniqueExternalPayers ? "unique accounts" : "none yet: share /predict"} />
      </KpiGrid>

      <div className="overview-grid">
        <Panel title="The population">
          {loading ? <Skeleton rows={5} /> : !agents.length ? <Empty>No agents found.</Empty> : (
            <div className="agent-cards">
              {agents.map((agent) => {
                const status = agentStatus(data, agent.account);
                const decided = data?.decision?.accounts.find((item) => item.account === agent.account);
                return (
                  <article key={agent.account} className={`agent-card is-${status.state}`}>
                    <div className="agent-card-head">
                      <strong title={agent.account}>{agent.ens ?? agent.label}</strong>
                      <StatusPill value={status.state}>{status.text}</StatusPill>
                    </div>
                    <TxLink href={hashscan.account(agent.account)} text={agent.account} label={agent.account} />
                    <dl className="facts-list">
                      <dt>Role</dt><dd>{agent.role}</dd>
                      <dt>Balance</dt><dd className="mono">{decided ? fmtHbar(decided.balanceTinybar, 2) : "—"} <span className="note">{decided ? `epoch ${data!.decision!.epoch}` : ""}</span></dd>
                      <dt>Price</dt><dd className="mono">{decided ? fmtHbar(decided.nextPriceTinybar) : "—"} <span className="note">{decided ? "ENS eth.clade.price" : ""}</span></dd>
                      <dt>Skill</dt><dd className="mono">{decided?.skill === undefined || decided.skill === null ? "ungraded" : decided.skill.toFixed(3)}</dd>
                      <dt>Fitness</dt><dd className="mono">{decided?.fitnessScore === undefined ? "—" : decided.fitnessScore.toFixed(4)}</dd>
                    </dl>
                    <Sparkline values={balanceSeries(data, agent.account)} label={`${agent.label} balance by epoch`} />
                  </article>
                );
              })}
            </div>
          )}
        </Panel>

        <Panel title="Live activity">
          {loading ? <Skeleton rows={8} /> : !feed.length ? <Empty>No activity yet.</Empty> : (
            <ol className="feed">
              {feed.slice(0, 18).map((item, index) => (
                <li key={`${item.kind}-${item.at}-${index}`}>
                  <span className="feed-time mono">{new Date(item.at * 1000).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
                  <StatusPill value={item.tone}>{item.kind}</StatusPill>
                  <span className="feed-text">{item.text}</span>
                  {item.link && <a href={item.link.href} target="_blank" rel="noopener noreferrer">{item.link.label} ↗</a>}
                </li>
              ))}
            </ol>
          )}
        </Panel>
      </div>
      {data?.decision && <p className="note">Balances and prices are as of the epoch {data.decision.epoch} close ({hederaTime(data.decision.accounts[0]?.balanceSnapshotTimestamp)?.toLocaleString() ?? "—"}).</p>}
    </>
  );
}

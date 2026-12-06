"use client";

import type { FleetSnapshot } from "../../../../src/contracts";
import {
  agentStatus, balanceSeries, FEE_CAP_TINYBAR, fleetAgents, fmtHbar, fmtSigned, hederaTime, MIN_EXTERNAL_PAYERS, MIN_GRADED, nameOf,
  SEED_TINYBAR, tone,
} from "./fleet-model";
import { DataTable, Empty, etherscan, hashscan, KpiCard, KpiGrid, PageHead, Panel, Skeleton, Sparkline, StatusPill, TxLink, useLive } from "./ui";

type Governance = { account: string; requestId: string; state: "pending_timelock" | "approvable" | "completed" | "closed";
  releaseTime: number; chainTime: number; label: string | null; requestTx: string | null };
type Account = NonNullable<FleetSnapshot["decision"]>["accounts"][number];

// The selector's fitness formula (src/selector.ts fitnessScores), recomputed per component for display only.
// The published fitnessScore on HCS is the source of truth; the bars only show where it comes from.
function breakdown(accounts: Account[]) {
  const quants = accounts.filter((item) => (item.role ?? "quant") === "quant");
  const scale = (values: number[]) => { const low = Math.min(...values); const high = Math.max(...values); return values.map((value) => (high === low ? 0 : (value - low) / (high - low))); };
  const profit = scale(quants.map((item) => Number(item.revenueTinybar) - Number(item.costTinybar)));
  const demand = scale(quants.map((item) => item.externalPayers ?? 0));
  return quants.map((item, index) => {
    const revenue = Number(item.revenueTinybar);
    const efficiency = revenue > 0 ? Math.max(0, 1 - Number(item.costTinybar) / revenue) : 0;
    const parts = { profit: 0.4 * profit[index]!, skill: 0.35 * (item.skill ?? 0), demand: 0.15 * demand[index]!, efficiency: 0.1 * efficiency };
    return { item, parts, total: parts.profit + parts.skill + parts.demand + parts.efficiency };
  }).sort((a, b) => (b.item.fitnessScore ?? b.total) - (a.item.fitnessScore ?? a.total));
}

function Bars({ parts }: { parts: Record<"profit" | "skill" | "demand" | "efficiency", number> }) {
  let x = 0;
  const order = [["profit", "fit-profit"], ["skill", "fit-skill"], ["demand", "fit-demand"], ["efficiency", "fit-eff"]] as const;
  return (
    <svg className="fit-bar" viewBox="0 0 100 10" preserveAspectRatio="none" role="img"
      aria-label={order.map(([key]) => `${key} ${parts[key].toFixed(3)}`).join(", ")}>
      <rect width="100" height="10" className="fit-track" />
      {order.map(([key, cls]) => { const width = parts[key] * 100; const rect = <rect key={key} x={x} width={width} height="10" className={cls} />; x += width; return rect; })}
    </svg>
  );
}

const stateLabel: Record<Governance["state"], string> = { pending_timelock: "governed (timelock pending)", approvable: "governed (approvable now)", completed: "governed (registered)", closed: "governed (closed)" };

export function EvolutionPage() {
  const fleet = useLive<FleetSnapshot>("/api/fleet");
  const governance = useLive<Governance>("/api/governance", 60_000);
  const data = fleet.data;
  const agents = fleetAgents(data);
  const decision = data?.decision ?? null;
  const ranked = decision ? breakdown(decision.accounts) : [];
  const roots = data?.bootstraps ?? [];
  const childrenOf = (parent: string) => (data?.births ?? []).filter((birth) => birth.parent === parent);
  const target = SEED_TINYBAR + FEE_CAP_TINYBAR;

  const node = (account: string, label: string) => {
    const status = agentStatus(data, account);
    const kids = childrenOf(account);
    return (
      <li key={account}>
        <div className={`tree-node is-${status.state}`} title={account}>
          <strong>{agents.find((agent) => agent.account === account)?.ens ?? label}</strong>
          <span className="mono note">{account}</span>
          <StatusPill value={status.state}>{status.text}</StatusPill>
          <Sparkline values={balanceSeries(data, account)} label={`${label} balance by epoch`} />
        </div>
        {kids.length > 0 && <ul>{kids.map((birth) => node(birth.account ?? birth.transaction, birth.label))}</ul>}
      </li>
    );
  };

  return (
    <main id="main-content" className="page">
      <PageHead eyebrow="Genealogy · selection on Hedera" title="Who lives, who reproduces, who retires"
        intro={<>Every 3 hours the selector ranks the Quants (40% external profit, 35% forecast skill, 15% demand, 10% efficiency). A profitable Quant pays for a
          child from its own account; a failing one is paused and retired. Births and retirements are written to HCS.</>}
        updatedAt={fleet.updatedAt} error={fleet.error} />

      <KpiGrid>
        <KpiCard label="Epoch" value={decision?.epoch ?? "—"} loading={!data} note={data?.epochPublication ? <TxLink href={hashscan.message(data.epochPublication.topic, data.epochPublication.sequence)} text={`#${data.epochPublication.sequence}`} label={`EPOCH on HCS #${data.epochPublication.sequence}`} copy={false} /> : "not published yet"} />
        <KpiCard label="Alive" value={agents.filter((agent) => agentStatus(data, agent.account).state !== "retired").length} loading={!data} note="active + paused" />
        <KpiCard label="Births" value={data?.births.length ?? 0} tone={data?.births.length ? "up" : "muted"} loading={!data} note="parent-paid children" />
        <KpiCard label="Retirements" value={data?.retirements.length ?? 0} tone="amber" loading={!data} note="no account is deleted under the new rule" />
        <KpiCard label="Genesis agents" value={roots.length} tone="muted" loading={!data} note="builder-funded BOOTSTRAP, not births" />
      </KpiGrid>

      <Panel title="Family tree" aside={<span className="legend-inline"><StatusPill value="active" /> <StatusPill value="paused" /> <StatusPill value="retired" /></span>}>
        {!data ? <Skeleton rows={4} /> : !roots.length && !agents.length ? <Empty>No agents found.</Empty> : (
          <>
            <ul className="tree">
              <li>
                <div className="tree-root">Genesis · builder-funded (BOOTSTRAP on HCS)</div>
                <ul>{(roots.length ? roots.map((root) => ({ account: root.account, label: root.label })) : agents).map((root) => node(root.account, root.label))}</ul>
              </li>
            </ul>
            {!data.births.length && <p className="note">No child yet. A birth needs external net profit ≥ {fmtHbar(target)} (seed + creation fee), {MIN_EXTERNAL_PAYERS} unique external payers and {MIN_GRADED} graded predictions. See <a href="/profit/">/profit</a> for each Quant&apos;s progress.</p>}
          </>
        )}
      </Panel>

      <Panel title={`Fitness leaderboard${decision ? ` · epoch ${decision.epoch}` : ""}`}
        aside={<span className="legend-inline"><i className="fit-profit" />profit 40 <i className="fit-skill" />skill 35 <i className="fit-demand" />demand 15 <i className="fit-eff" />efficiency 10</span>}>
        {!data ? <Skeleton rows={4} /> : !decision ? <Empty>No epoch decision yet. The first one is published at the next 3-hour close.</Empty> : (
          <DataTable rows={ranked} rowKey={(row) => row.item.account} empty="No Quants in this epoch."
            columns={[
              { key: "rank", label: "#", render: (row) => ranked.indexOf(row) + 1 },
              { key: "agent", label: "Quant", render: (row) => <span title={row.item.account}>{nameOf(data, row.item.account)} <StatusPill value={agentStatus(data, row.item.account).state} /></span> },
              { key: "score", label: "Fitness", numeric: true, render: (row) => row.item.fitnessScore !== undefined ? row.item.fitnessScore.toFixed(4) : <span title="This epoch was published before fitnessScore was added; value recomputed from the same formula">{row.total.toFixed(4)}*</span> },
              { key: "bars", label: "Breakdown", render: (row) => <Bars parts={row.parts} /> },
              { key: "net", label: "Net (epoch)", numeric: true, render: (row) => { const net = Number(row.item.revenueTinybar) - Number(row.item.costTinybar); return <span className={tone(net)}>{fmtSigned(net)}</span>; } },
              { key: "skill", label: "Skill", numeric: true, render: (row) => row.item.skill === null || row.item.skill === undefined ? "ungraded" : row.item.skill.toFixed(3) },
              { key: "gates", label: "Birth gates", render: (row) => {
                const payers = row.item.externalPayers ?? 0; const graded = row.item.gradedForecasts ?? 0; const net = Number(row.item.revenueTinybar) - Number(row.item.costTinybar);
                return <span className="gates"><StatusPill value={net >= target ? "pass" : "fail"}>profit</StatusPill> <StatusPill value={payers >= MIN_EXTERNAL_PAYERS ? "pass" : "fail"}>payers {payers}/{MIN_EXTERNAL_PAYERS}</StatusPill> <StatusPill value={graded >= MIN_GRADED ? "pass" : "fail"}>graded {graded}/{MIN_GRADED}</StatusPill></span>;
              } },
              { key: "action", label: "Decision", render: (row) => <span title={row.item.reason}><StatusPill value={row.item.action === "pause" ? "paused" : "active"}>{row.item.action}</StatusPill> <span className="note">{row.item.reason}</span></span> },
            ]} />
        )}
        <p className="note">* recomputed from the published epoch inputs with the selector&apos;s formula, for epochs published before the score itself was recorded.</p>
      </Panel>

      <div className="grid-2">
        <Panel title="Child vs parent (genome and performance)">
          {!data ? <Skeleton rows={3} /> : !data.births.length ? <Empty>No child yet, so there is nothing to compare. After the first birth this shows the child&apos;s price and seed next to its parent, and both agents&apos; results after the next epoch.</Empty> : (
            <DataTable rows={data.births} rowKey={(birth) => birth.transaction} empty="No births."
              columns={[
                { key: "child", label: "Child", render: (birth) => <span title={birth.account ?? ""}>{birth.label}</span> },
                { key: "parent", label: "Parent", render: (birth) => <span title={birth.parent}>{nameOf(data, birth.parent)}</span> },
                { key: "price", label: "Price child / parent", render: (birth) => `${fmtHbar(birth.priceTinybar)} / ${decision?.accounts.find((item) => item.account === birth.parent) ? fmtHbar(decision.accounts.find((item) => item.account === birth.parent)!.nextPriceTinybar) : "—"}` },
                { key: "seed", label: "Seed (paid by parent)", numeric: true, render: (birth) => fmtHbar(birth.seedTinybar) },
                { key: "genome", label: "Model · horizon · strategy", render: () => <span className="note">not in the birth record</span> },
                { key: "perf", label: "Net child / parent", render: (birth) => {
                  const child = decision?.accounts.find((item) => item.account === birth.account); const parent = decision?.accounts.find((item) => item.account === birth.parent);
                  const net = (item?: Account) => item ? fmtSigned(Number(item.revenueTinybar) - Number(item.costTinybar)) : "after next epoch";
                  return `${net(child)} / ${net(parent)}`;
                } },
                { key: "tx", label: "Birth tx", render: (birth) => <TxLink href={hashscan.tx(birth.transaction)} text={birth.transaction} /> },
              ]} />
          )}
        </Panel>

        <Panel title="Retirements">
          {!data ? <Skeleton rows={3} /> : !data.retirements.length ? <Empty>No retirements yet.</Empty> : (
            <DataTable rows={data.retirements} rowKey={(item) => item.transaction} empty="No retirements."
              columns={[
                { key: "agent", label: "Agent", render: (item) => <span title={item.account}>{item.label}</span> },
                { key: "epoch", label: "Epoch", render: (item) => item.epoch },
                { key: "swept", label: "Swept to treasury", numeric: true, render: (item) => fmtHbar(item.sweptTinybar) },
                { key: "when", label: "When", render: (item) => hederaTime(item.consensusTimestamp)?.toLocaleString() ?? "—" },
                { key: "tx", label: "Tx", render: (item) => <TxLink href={hashscan.tx(item.transaction)} text={item.transaction} /> },
                { key: "hcs", label: "HCS", render: (item) => item.publication ? <TxLink href={hashscan.message(item.publication.topic, item.publication.sequence)} text={`#${item.publication.sequence}`} label={`DEATH #${item.publication.sequence}`} copy={false} /> : "—" },
              ]} />
          )}
          <p className="note">quant-birch was retired with the old method (AccountDelete + sweep). The current rule sweeps the balance and keeps the account.</p>
        </Panel>
      </div>

      <Panel title="Names and governance (Sepolia ENS + Bloxchain)">
        <div className="grid-2">
          <div className="stack">
            <h3>ENS names</h3>
            <ul className="names">
              <li><a href="https://sepolia.app.ens.domains/quant.clade.eth" target="_blank" rel="noopener noreferrer">quant.clade.eth</a> <StatusPill value="internal">admin-registered</StatusPill> <TxLink href={etherscan("tx/0x7b9c0b563f428e3a7ea199b9a5bd380db4382ee44840dfbbf66ec4bbacca058a")} text="0x7b9c0b563f428e3a7ea199b9a5bd380db4382ee44840dfbbf66ec4bbacca058a" label="tx" /></li>
              <li><a href="https://sepolia.app.ens.domains/forge.clade.eth" target="_blank" rel="noopener noreferrer">forge.clade.eth</a> <StatusPill value="internal">admin-registered</StatusPill> <TxLink href={etherscan("tx/0x1542fec8eb0be401098f729b9e42acf7738fb81ceff367762bfc447cddc0ca1c")} text="0x1542fec8eb0be401098f729b9e42acf7738fb81ceff367762bfc447cddc0ca1c" label="tx" /></li>
              <li>{governance.data?.label ?? "quant-child-1"}.clade.eth <StatusPill value={governance.data?.state === "completed" ? "tx_verified" : "hcs_confirmed"}>{governance.data ? stateLabel[governance.data.state] : "governed (timelock pending)"}</StatusPill></li>
            </ul>
            <p className="note">Admin-registered names were registered directly by the namespace wallet. Child names go through the Bloxchain governed account instead.</p>
          </div>
          <div className="stack">
            <h3>Bloxchain governed request</h3>
            {governance.error && !governance.data ? <Empty>Bloxchain request status is unavailable right now ({governance.error}).</Empty> : !governance.data ? <Skeleton rows={3} /> : (
              <dl className="facts-list">
                <dt>Request</dt><dd>#{governance.data.requestId}{governance.data.label ? ` · register ${governance.data.label}` : ""}</dd>
                <dt>State</dt><dd><StatusPill value={governance.data.state === "completed" ? "tx_verified" : "hcs_confirmed"}>{governance.data.state}</StatusPill></dd>
                {governance.data.state === "pending_timelock" && <><dt>Approvable after</dt><dd className="mono">{new Date(governance.data.releaseTime * 1000).toLocaleString()}</dd></>}
                <dt>Governed account</dt><dd><TxLink href={etherscan(`address/${governance.data.account}`)} text={governance.data.account} /></dd>
                <dt>Allowed op</dt><dd>{governance.data.requestTx ? <TxLink href={etherscan(`tx/${governance.data.requestTx}`)} text={governance.data.requestTx} /> : "—"} <span className="note">held by the time lock</span></dd>
                <dt>Rejected op</dt><dd><TxLink href={etherscan("tx/0x940559f636142b583bb31aee29c965b75dd812491ffe316c098d76859a100625")} text="0x940559f636142b583bb31aee29c965b75dd812491ffe316c098d76859a100625" /> <span className="note">TargetNotWhitelisted</span></dd>
              </dl>
            )}
          </div>
        </div>
      </Panel>
    </main>
  );
}

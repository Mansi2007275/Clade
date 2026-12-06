"use client";

import { useEffect, useState } from "react";
import type { FleetSnapshot } from "../../../../src/contracts";
import { hbar, request } from "./api";

type Governance = { account: string; requestId: string; state: "pending_timelock" | "approvable" | "completed" | "closed";
  releaseTime: number; chainTime: number; label: string | null; requestTx: string | null };

const stateText: Record<Governance["state"], string> = {
  pending_timelock: "pending (timelock)", approvable: "approvable now", completed: "completed", closed: "closed",
};

// Live Bloxchain request state for the governed child name, and how each child performs next to its parent.
export function LineageStatus() {
  const [governance, setGovernance] = useState<Governance | null>();
  const [fleet, setFleet] = useState<FleetSnapshot | null>();

  useEffect(() => {
    request<Governance>("/api/governance").then(setGovernance, () => setGovernance(null));
    request<FleetSnapshot>("/api/fleet").then(setFleet, () => setFleet(null));
  }, []);

  const accounts = fleet?.decision?.accounts ?? [];
  const find = (account: string | null) => accounts.find((agent) => agent.account === account);
  const births = fleet?.births ?? [];

  return (
    <section id="lineage" className="panel" aria-labelledby="lineage-title">
      <h2 id="lineage-title">Child names and parent vs child</h2>
      <h3>Governed ENS child name (Bloxchain, Sepolia)</h3>
      {governance === undefined ? <p role="status">Reading Sepolia…</p> : governance === null ? <p role="status">Bloxchain request status is unavailable.</p> : (
        <p>
          Request #{governance.requestId}{governance.label ? ` for ${governance.label}` : ""}: <strong>{stateText[governance.state]}</strong>
          {governance.state === "pending_timelock" && <>, approvable after {new Date(governance.releaseTime * 1000).toLocaleString()}</>}.
          {" "}<a href={`https://sepolia.etherscan.io/address/${governance.account}`} target="_blank" rel="noopener noreferrer">Governed account</a>
          {governance.requestTx && <> · <a href={`https://sepolia.etherscan.io/tx/${governance.requestTx}`} target="_blank" rel="noopener noreferrer">Request transaction</a></>}
        </p>
      )}
      <h3>Parent vs child (latest epoch)</h3>
      {births.length === 0 ? (
        <p>No child yet. A birth needs real external net profit of at least the seed plus the creation fee, two unique external payers and three graded predictions.</p>
      ) : (
        <div className="scroll">
          <table>
            <thead><tr><th scope="col">Child</th><th scope="col">Parent</th><th scope="col">Child revenue / costs</th><th scope="col">Parent revenue / costs</th><th scope="col">Child fitness</th><th scope="col">Parent fitness</th></tr></thead>
            <tbody>{births.map((birth) => {
              const child = find(birth.account);
              const parent = find(birth.parent);
              const money = (agent: typeof child) => agent ? `${hbar(agent.revenueTinybar)} / ${hbar(agent.costTinybar)}` : "after next epoch";
              return (
                <tr key={birth.transaction}>
                  <td>{birth.label} {birth.account ?? "(pending)"}</td><td>{birth.parent}</td>
                  <td>{money(child)}</td><td>{money(parent)}</td>
                  <td>{child?.fitnessScore ?? "—"}</td><td>{parent?.fitnessScore ?? "—"}</td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}

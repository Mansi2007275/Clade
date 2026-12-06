import type { Metadata } from "next";
import { claims, verifiedAt } from "./proof-data";

export const metadata: Metadata = { title: "On-chain proof · Clade", description: "Every Clade claim with its Hedera testnet and Sepolia proof link." };

const statusText = { proven: "proven", "team-only": "team only", pending: "pending", blocked: "blocked" } as const;
const pillFor = { proven: "pill-tx_verified", "team-only": "pill-internal", pending: "pill-hcs_confirmed", blocked: "pill-fail" } as const;

export default function Proof() {
  const proven = claims.filter((claim) => claim.status === "proven").length;
  const open = claims.filter((claim) => claim.status === "blocked" || claim.status === "pending");
  return (
    <main id="main-content" className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">For judges · {verifiedAt}</p>
          <h1>Claim → proof</h1>
          <p className="page-intro">Every row links to the real record on Hedera testnet (HashScan) or Sepolia (Etherscan). Claims without proof are marked
            <strong> blocked</strong> or <strong>pending</strong>, never hidden. Team payments are labelled <strong>team only</strong> because they are not external revenue.</p>
        </div>
      </header>
      <div className="kpi-grid">
        <div className="kpi kpi-up"><p className="kpi-label">Proven on chain</p><p className="kpi-value">{proven} / {claims.length}</p></div>
        <div className="kpi kpi-amber"><p className="kpi-label">Open</p><p className="kpi-value">{open.length}</p><p className="kpi-note">{open.map((claim) => claim.claim).join(" · ")}</p></div>
      </div>
      <section className="card" aria-label="Claims and proofs">
        <div className="table-wrap">
          <table className="data proof-table">
            <thead><tr><th scope="col">Area</th><th scope="col">Claim</th><th scope="col">Status</th><th scope="col">Proof</th><th scope="col">Detail</th></tr></thead>
            <tbody>{claims.map((claim) => (
              <tr key={claim.claim}>
                <td className="muted">{claim.area}</td>
                <td><strong>{claim.claim}</strong></td>
                <td><span className={`pill ${pillFor[claim.status]}`}>{statusText[claim.status]}</span></td>
                <td>{claim.proofs.length ? <span className="proof-links">{claim.proofs.map((proof) => (
                  <a key={proof.href} href={proof.href} target="_blank" rel="noopener noreferrer">{proof.label} ↗</a>
                ))}</span> : <span className="note">no proof yet</span>}</td>
                <td className="proof-note">{claim.note}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </section>
      <p className="note">Full log with commands and checks: VERIFICATION.md in the repository. Live numbers: <a href="/profit/">/profit</a>, <a href="/trading/">/trading</a>, <a href="/evolution/">/evolution</a>.</p>
    </main>
  );
}

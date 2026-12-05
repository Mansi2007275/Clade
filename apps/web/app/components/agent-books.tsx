"use client";

import { useEffect, useRef, useState } from "react";
import type { FleetSnapshot, LedgerEntry, LedgerSnapshot } from "../../../../src/contracts";
import { hbar, request } from "./api";
import { ago, useCountUp } from "./motion";

type Health = { payments?: string };
type Book = { label: string; account: string | null; snapshot: LedgerSnapshot };

type Highlights = { fresh: Set<string>; verified: Set<string> };

type Result = {
  ledger: LedgerSnapshot | null;
  fleet: FleetSnapshot | null;
  health: Health | null;
  books: Book[] | null;
  highlights: Map<string, Highlights>;
};

const REFRESH_MS = 15_000;
const OWN = "__own__";

function Total({ label, value }: { label: string; value: string | undefined }) {
  const shown = useCountUp(value);
  return <article><h2>{label}</h2><strong>{shown === undefined ? "—" : hbar(shown)}</strong></article>;
}

function teamActivity(entries: LedgerEntry[]) {
  let received = 0n;
  let paid = 0n;
  for (const entry of entries) {
    if (entry.classification !== "team" || !entry.consensusTimestamp) continue;
    if (entry.kind === "revenue") received += BigInt(entry.amountTinybar);
    else paid += BigInt(entry.amountTinybar);
  }
  return { received: String(received), paid: String(paid) };
}

// Marks rows that are new since the last load, or that just turned verified.
function diffEntries(seen: Map<string, Map<string, boolean>>, label: string, entries: LedgerEntry[]): Highlights {
  const previous = seen.get(label);
  seen.set(label, new Map(entries.map((entry) => [entry.transaction, Boolean(entry.consensusTimestamp)])));
  const highlights: Highlights = { fresh: new Set(), verified: new Set() };
  if (!previous) return highlights;
  for (const entry of entries) {
    const before = previous.get(entry.transaction);
    if (before === undefined) highlights.fresh.add(entry.transaction);
    else if (!before && entry.consensusTimestamp) highlights.verified.add(entry.transaction);
  }
  return highlights;
}

export function AgentBooks() {
  const [result, setResult] = useState<Result | null>(null);
  const [generation, setGeneration] = useState(0);
  const [busy, setBusy] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  const [updated, setUpdated] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const seen = useRef(new Map<string, Map<string, boolean>>());

  // biome-ignore lint/correctness/useExhaustiveDependencies: generation is the manual and auto refresh trigger
  useEffect(() => {
    let cancelled = false;
    setBusy(true);
    void Promise.allSettled([
      request<LedgerSnapshot>("/api/ledger"),
      request<FleetSnapshot>("/api/fleet"),
      request<Health>("/health"),
      request<{ books: Book[] }>("/api/books"),
    ]).then(([ledger, fleet, health, books]) => {
      if (cancelled) return;
      const next = {
        ledger: ledger.status === "fulfilled" ? ledger.value : null,
        fleet: fleet.status === "fulfilled" ? fleet.value : null,
        health: health.status === "fulfilled" ? health.value : null,
        books: books.status === "fulfilled" ? books.value.books : null,
      };
      const highlights = new Map<string, Highlights>();
      if (next.ledger) highlights.set(OWN, diffEntries(seen.current, OWN, next.ledger.entries));
      for (const book of next.books ?? []) highlights.set(book.label, diffEntries(seen.current, book.label, book.snapshot.entries));
      setResult({ ...next, highlights });
      setUpdated(Date.now());
      setBusy(false);
    });
    return () => { cancelled = true; };
  }, [generation]);

  useEffect(() => {
    const refresh = setInterval(() => {
      if (document.visibilityState === "visible") setGeneration((current) => current + 1);
    }, REFRESH_MS);
    const clock = setInterval(() => setNow(Date.now()), 1000);
    return () => { clearInterval(refresh); clearInterval(clock); };
  }, []);

  const loading = result === null;
  const paymentsOff = result?.health?.payments === "disabled";

  const books = result?.books && result.books.length > 1 ? result.books : null;
  const book = books ? books.find(({ label }) => label === selected) ?? books[0] : undefined;
  const ledger = book ? book.snapshot : result?.ledger;
  const highlight = result?.highlights.get(book ? book.label : OWN);
  const fleet = result?.fleet;
  const decision = fleet?.decision;
  const publication = fleet?.epochPublication;
  const entries = ledger?.entries ?? [];
  const births = fleet?.births ?? [];
  const retirements = fleet?.retirements ?? [];
  const team = teamActivity(entries);
  const totals = [
    ["External revenue", ledger?.externalRevenueTinybar],
    ["External input cost", ledger?.externalCostTinybar],
    ["Unclassified input cost", ledger?.unclassifiedCostTinybar],
  ] as const;

  return (
    <>
      <section className="totals" aria-label="Verified operating metrics">
        {totals.map(([label, value]) => <Total key={label} label={label} value={value} />)}
      </section>

      {paymentsOff && (
        <p className="team-activity">Payments are off on this server (CLADE_PAY_TO not set), so no new settlements can arrive.</p>
      )}
      {ledger && (
        <p className="team-activity">
          Team activity, not counted as revenue: {hbar(team.received)} received, {hbar(team.paid)} paid.
        </p>
      )}
      <section id="settlements" className="panel" aria-labelledby="settlements-title" aria-busy={loading}>

        <div className="section-heading">
          <h2 id="settlements-title">Settlements</h2>
          <div className="refresh">
            {updated !== null && <span className="updated">{ago(updated, now)}</span>}
            <button type="button" disabled={busy} onClick={() => setGeneration((current) => current + 1)}>
              {busy && <span className="spinner" aria-hidden="true" />}Refresh
            </button>
          </div>
        </div>
        {books && book && (
          // biome-ignore lint/a11y/useSemanticElements: styled toggle group; a fieldset would add form semantics and default borders
          <div className="book-switch" role="group" aria-label="Agent books">
            {books.map(({ label }) => (
              <button key={label} type="button" aria-pressed={label === book.label}
                onClick={() => setSelected(label)}>{label}</button>
            ))}
          </div>
        )}
        <p role="status">
          {loading ? "Loading settlements…" : !ledger ? "Could not load the ledger. Refresh to retry." :
            entries.length ? "" : "There are no payment receipts yet."}
        </p>
        {loading && (
          <div className="skeleton-rows" aria-hidden="true">
            <div className="skeleton" /><div className="skeleton" /><div className="skeleton" />
          </div>
        )}
        {entries.length > 0 && (
          <div className="scroll">
            <table>
              <thead><tr><th scope="col">Transaction</th><th scope="col">Type</th><th scope="col">Amount</th><th scope="col">Counterparty</th><th scope="col">Status</th></tr></thead>
              <tbody>{entries.map((entry) => (
                <tr key={entry.transaction} className={highlight?.fresh.has(entry.transaction) ? "row-new" : undefined}>
                  <td>{entry.consensusTimestamp ? (
                    <a href={`https://hashscan.io/testnet/transaction/${encodeURIComponent(entry.consensusTimestamp)}`} target="_blank" rel="noopener noreferrer">
                      {entry.transaction}
                    </a>
                  ) : entry.transaction}</td>
                  <td>{entry.kind === "cost" ? "Input cost" : "Revenue"}</td>
                  <td>{hbar(entry.amountTinybar)}</td>
                  <td>{entry.classification}</td>
                  <td className={highlight?.verified.has(entry.transaction) ? "just-verified" : undefined}>
                    {highlight?.verified.has(entry.transaction) && <span className="tick" aria-hidden="true">✓ </span>}
                    {entry.consensusTimestamp ? "Verified" : "Pending Mirror Node"}
                    {entry.publication && (<>
                      {" · "}
                      <a href={`https://testnet.mirrornode.hedera.com/api/v1/topics/${encodeURIComponent(entry.publication.topic)}/messages/${encodeURIComponent(entry.publication.sequence)}`}
                        target="_blank" rel="noopener noreferrer">HCS #{entry.publication.sequence}</a>
                    </>)}
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>

      <section id="fleet" className="panel" aria-labelledby="fleet-title" aria-busy={loading}>

        <div className="section-heading">
          <h2 id="fleet-title">Fleet decisions</h2>
          {decision && <span className="network">Epoch {decision.epoch}</span>}
        </div>
        {decision ? (
          <>
            <ul className="evidence" aria-label="Epoch evidence">
              <li><a href={`/api/fleet/epochs/${decision.epoch}`} target="_blank" rel="noopener noreferrer">Decision JSON</a></li>
              <li>{publication ? (
                <a href={`https://testnet.mirrornode.hedera.com/api/v1/topics/${encodeURIComponent(publication.topic)}/messages/${encodeURIComponent(publication.sequence)}`}
                  target="_blank" rel="noopener noreferrer">HCS message #{publication.sequence}</a>
              ) : "No HCS message recorded"}</li>
            </ul>
            <div className="scroll">
              <table>
                <thead><tr><th scope="col">Agent</th><th scope="col">Decision</th><th scope="col">Next quote</th><th scope="col">External revenue</th><th scope="col">Input costs</th><th scope="col">Balance</th><th scope="col">Reason</th></tr></thead>
                <tbody>{decision.accounts.map((agent) => (
                  <tr key={agent.account}>
                    <td>{agent.label}</td>
                    <td>{agent.action === "pause" ? "Pause" : "Continue"}</td>
                    <td>{hbar(agent.nextPriceTinybar)}</td>
                    <td>{hbar(agent.revenueTinybar)}</td>
                    <td>{hbar(agent.costTinybar)}</td>
                    <td>{hbar(agent.balanceTinybar)}</td>
                    <td>{agent.reason}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </>
        ) : <p role="status">{loading ? "Loading fleet decisions…" : !fleet ? "Could not load fleet decisions. Refresh to retry." : "The selector has not recorded an epoch yet."}</p>}
        {decision?.childCandidate && !births.some((birth) => birth.epoch === decision.epoch) && (
          <p>Child proposed for parent {decision.childCandidate.parent} with a seed of {hbar(decision.childCandidate.seedTinybar)}.</p>
        )}
        {births.length > 0 && (
          <div className="scroll">
            <table>
              <caption>Parent-funded births</caption>
              <thead><tr><th scope="col">Child</th><th scope="col">Parent</th><th scope="col">Seed</th><th scope="col">Status</th></tr></thead>
              <tbody>{births.map((birth) => (
                <tr key={birth.epoch}>
                  <td>{birth.label}</td>
                  <td>{birth.parent}</td>
                  <td>{hbar(birth.seedTinybar)}</td>
                  <td>{birth.consensusTimestamp && birth.account ? (
                    <a href={`https://hashscan.io/testnet/transaction/${encodeURIComponent(birth.consensusTimestamp)}`}
                      target="_blank" rel="noopener noreferrer">{birth.account}</a>
                  ) : "Pending Mirror Node"}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
        {retirements.length > 0 && (
          <div className="scroll">
            <table>
              <caption>Verified retirements</caption>
              <thead><tr><th scope="col">Agent</th><th scope="col">Epoch</th><th scope="col">Treasury</th><th scope="col">Balance transferred</th><th scope="col">Transaction</th></tr></thead>
              <tbody>{retirements.map((retirement) => (
                <tr key={retirement.account}>
                  <td>{retirement.label}</td>
                  <td>{retirement.epoch}</td>
                  <td>{retirement.treasury}</td>
                  <td>{hbar(retirement.sweptTinybar)}</td>
                  <td><a href={`https://hashscan.io/testnet/transaction/${encodeURIComponent(retirement.consensusTimestamp)}`}
                    target="_blank" rel="noopener noreferrer">{retirement.transaction}</a></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

"use client";

import type { PaymentRequired } from "@x402/core/types";
import { useEffect, useMemo, useState } from "react";
import type { FleetSnapshot } from "../../../../src/contracts";
import { apiHeaders, apiUrl, crossOriginApi } from "./api";
import { agentStatus, fleetAgents, fmtHbar, nameOf, type Prediction } from "./fleet-model";
import { Countdown, DataTable, Empty, hashscan, KpiCard, KpiGrid, PageHead, Panel, Skeleton, StatusPill, TxLink, useLive } from "./ui";
import { WalletCheckout, walletConfig } from "./wallet-checkout";

const mineKey = "clade.myPredictions";
const txPattern = /^\d+\.\d+\.\d+[-@]\d{1,12}[-.]\d{9}$/;

type Quote = { state: "loading" } | { state: "ok"; challenge: PaymentRequired; amount: string } | { state: "off"; reason: string };

function readMine(): string[] {
  try { return (JSON.parse(localStorage.getItem(mineKey) ?? "[]") as unknown[]).filter((id): id is string => typeof id === "string" && txPattern.test(id)); }
  catch { return []; }
}

const routeFor = (label: string) => `/a/${label}/predict`;

async function fetchQuote(label: string): Promise<Quote> {
  try {
    const response = await fetch(apiUrl(routeFor(label)), { headers: { Accept: "application/json", ...apiHeaders }, signal: AbortSignal.timeout(15_000) });
    const header = response.headers.get("payment-required");
    if (response.status !== 402 || !header) {
      const data = await response.json().catch(() => ({})) as { error?: string };
      return { state: "off", reason: data.error ?? `Not selling predictions (HTTP ${response.status})` };
    }
    const { decodePaymentRequiredHeader } = await import("@x402/core/http");
    const challenge = decodePaymentRequiredHeader(header);
    return { state: "ok", challenge, amount: String(challenge.accepts[0]?.amount ?? "0") };
  } catch {
    return { state: "off", reason: "Could not reach this agent." };
  }
}

function PredictionCard({ item, fleet }: { item: Prediction; fleet: FleetSnapshot | undefined }) {
  const graded = item.grade;
  return (
    <article className={`prediction-card ${item.direction === "UP" ? "is-up" : "is-down"}`} aria-live="polite">
      <div className="prediction-top">
        <span className="prediction-dir">{item.direction === "UP" ? "▲" : "▼"} {item.direction}</span>
        <span className="mono">{Math.round(item.probability * 100)}% · {item.asset}</span>
      </div>
      <dl className="facts-list">
        <dt>Reference price</dt><dd className="mono">${item.referencePriceAtCreate} <span className="note">Kraken close {new Date(item.referenceAt * 1000).toLocaleTimeString()}</span></dd>
        <dt>Horizon</dt><dd className="mono">{item.horizonMin} min → {new Date(item.targetAt * 1000).toLocaleTimeString()}</dd>
        <dt>Agent</dt><dd title={item.agent}>{nameOf(fleet, item.agent)}</dd>
        <dt>HCS commit</dt><dd><TxLink href={hashscan.message(item.commit.topic, item.commit.sequence)} text={`${item.commit.topic} #${item.commit.sequence}`} label={`topic ${item.commit.topic} #${item.commit.sequence}`} /> <StatusPill value="hcs_confirmed" /></dd>
        <dt>Payment</dt><dd><TxLink href={hashscan.tx(item.paymentTxId)} text={item.paymentTxId} /></dd>
        {item.inference && <><dt>Forge explanation</dt><dd>{item.inference.model}, {item.inference.totalTokens} tokens, paid {fmtHbar(item.inference.amountTinybar)} <TxLink href={hashscan.tx(item.inference.forgePaymentTxId)} text={item.inference.forgePaymentTxId} label="tx" /></dd></>}
      </dl>
      {item.inference?.rationale && <p className="rationale">“{item.inference.rationale}”</p>}
      <div className="grade-line">
        {graded ? (
          <>
            <span className={graded.outcome === (item.direction === "UP" ? 1 : 0) ? "up" : "down"}>
              {graded.outcome === (item.direction === "UP" ? 1 : 0) ? "✅ Correct" : "❌ Wrong"}
            </span>
            <span className="mono">Kraken close ${graded.observedUsd} · Brier {graded.brier.toFixed(4)}</span>
            <TxLink href={hashscan.message(item.commit.topic, graded.sequence)} text={`${item.commit.topic} #${graded.sequence}`} label={`GRADE #${graded.sequence}`} />
          </>
        ) : <span className="amber">Graded in <Countdown to={item.targetAt + 60} /> (needs the Kraken candle that closes at the target minute)</span>}
      </div>
    </article>
  );
}

function ShareLink() {
  const [link, setLink] = useState<string>();
  const [image, setImage] = useState<string>();
  useEffect(() => {
    let live = true;
    // Payment only works on the agents' own origin (WalletConnect + same-origin receipt cookie).
    const origin = crossOriginApi ? apiUrl("") : window.location.origin;
    (async () => {
      const page = `${origin}/predict/`;
      const exists = crossOriginApi ? await fetch(page, { method: "GET", headers: apiHeaders, signal: AbortSignal.timeout(8000) }).then((r) => r.ok, () => false) : true;
      const url = exists ? page : `${origin}/dashboard/#prediction`;
      const { toDataURL } = await import("qrcode");
      const qr = await toDataURL(url, { width: 180, margin: 1, color: { dark: "#efe7e1", light: "#15110f" } });
      if (live) { setLink(url); setImage(qr); }
    })().catch(() => undefined);
    return () => { live = false; };
  }, []);
  if (!link) return <Skeleton rows={2} />;
  return (
    <div className="share">
      {image && <img src={image} width="180" height="180" alt={`QR code for ${link}`} />}
      <div>
        <p>Send this to anyone with a Hedera testnet wallet. They pay from <strong>their own</strong> wallet, so it counts as an external buyer.</p>
        <p className="mono share-url">{link}</p>
        <button type="button" className="btn-small" onClick={() => void navigator.clipboard?.writeText(link)}>Copy buy link</button>
      </div>
    </div>
  );
}

export function PredictPage() {
  const fleet = useLive<FleetSnapshot>("/api/fleet");
  const predictions = useLive<Prediction[]>("/api/predictions");
  const [selected, setSelected] = useState<string>();
  const [quotes, setQuotes] = useState<Record<string, Quote>>({});
  const [checkout, setCheckout] = useState<{ config: NonNullable<Awaited<ReturnType<typeof walletConfig>>> } | null>();
  const [bought, setBought] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [mine, setMine] = useState<string[]>([]);

  useEffect(() => { setMine(readMine()); void walletConfig().then((config) => setCheckout(config ? { config } : null)); }, []);

  const quants = useMemo(() => fleetAgents(fleet.data).filter((agent) => agent.role === "quant" && agentStatus(fleet.data, agent.account).state === "active"), [fleet.data]);
  const quantKey = quants.map((agent) => agent.label).join(",");

  useEffect(() => {
    if (!quantKey) return;
    for (const label of quantKey.split(",")) {
      setQuotes((current) => ({ ...current, [label]: { state: "loading" } }));
      void fetchQuote(label).then((quote) => setQuotes((current) => ({ ...current, [label]: quote })));
    }
  }, [quantKey]);

  useEffect(() => {
    if (selected || !quants.length) return;
    const first = quants.find((agent) => quotes[agent.label]?.state === "ok");
    if (first) setSelected(first.label);
  }, [quants, quotes, selected]);

  const all = predictions.data ?? [];
  const mineItems = all.filter((item) => mine.includes(item.paymentTxId)).reverse();
  const current = bought ? all.find((item) => item.paymentTxId === bought) : undefined;
  const graded = all.filter((item) => item.grade);
  const correct = graded.filter((item) => item.grade!.outcome === (item.direction === "UP" ? 1 : 0)).length;
  const meanBrier = graded.length ? graded.reduce((sum, item) => sum + item.grade!.brier, 0) / graded.length : null;
  const quote = selected ? quotes[selected] : undefined;

  function remember(prediction: Prediction) {
    const next = [...new Set([...readMine(), prediction.paymentTxId])];
    try { localStorage.setItem(mineKey, JSON.stringify(next)); } catch { /* storage may be blocked; the card still shows */ }
    setMine(next);
    setBought(prediction.paymentTxId);
    predictions.reload();
  }

  return (
    <main id="main-content" className="page">
      <PageHead eyebrow="Buy prediction · x402 on Hedera testnet" title="Buy an HBAR/USD prediction"
        intro={<>Pick a Quant, pay its live price from your own wallet, and get a 10-minute direction call. The call is written to Hedera Consensus Service
          <strong> before</strong> you see it, then graded against Kraken&apos;s HBAR/USD 1-minute close with a Brier score.</>}
        updatedAt={predictions.updatedAt} error={predictions.error} />

      <KpiGrid>
        <KpiCard label="Predictions sold" value={all.length} loading={!predictions.data} note="all buyers, from /api/predictions" />
        <KpiCard label="Graded" value={`${graded.length} / ${all.length}`} loading={!predictions.data} note="every prediction is graded" />
        <KpiCard label="Hit rate" value={graded.length ? `${Math.round((correct / graded.length) * 100)}%` : "—"} tone={graded.length ? "amber" : "muted"} loading={!predictions.data} note={graded.length ? `${correct} of ${graded.length} correct` : "no graded predictions yet"} />
        <KpiCard label="Mean Brier" value={meanBrier === null ? "—" : meanBrier.toFixed(4)} loading={!predictions.data} note="lower is better · 0.25 = coin flip" spark={graded.map((item) => item.grade!.brier)} />
      </KpiGrid>

      <div className="grid-2">
        <Panel title="1. Choose an agent">
          {!fleet.data ? <Skeleton rows={3} /> : !quants.length ? <Empty>No active Quant right now. Retired and paused agents are not offered.</Empty> : (
            <div className="picker" role="radiogroup" aria-label="Quant">
              {quants.map((agent) => {
                const item = quotes[agent.label];
                return (
                  <label key={agent.account} className={selected === agent.label ? "pick is-selected" : "pick"}>
                    <input type="radio" name="quant" value={agent.label} checked={selected === agent.label} disabled={item?.state !== "ok"}
                      onChange={() => { setSelected(agent.label); setBought(undefined); }} />
                    <span className="pick-name" title={agent.account}>{agent.ens ?? agent.label}</span>
                    <span className="mono pick-price">{!item || item.state === "loading" ? "quoting…" : item.state === "ok" ? fmtHbar(item.amount) : "—"}</span>
                    <span className="note">{item?.state === "off" ? item.reason : agent.ens ? "price = live x402 quote from ENS eth.clade.prediction-price" : "price = live x402 quote"}</span>
                  </label>
                );
              })}
            </div>
          )}
        </Panel>

        <Panel title="2. Pay from your wallet">
          {!selected || quote?.state !== "ok" ? <Empty>Choose an agent with a live quote first.</Empty> : checkout === undefined ? <Skeleton rows={2} /> : checkout === null ? (
            <div className="stack">
              <p>Wallet checkout runs on the agents&apos; own site, because the payment receipt is a same-origin cookie. Open it there:</p>
              <p><a className="button btn-small" href={apiUrl("/predict/")}>Open checkout on the agents&apos; site ↗</a>{" "}
                <a className="btn-small" href={apiUrl("/dashboard/#prediction")}>or the dashboard checkout ↗</a></p>
              <p className="note">Price {fmtHbar(quote.amount)} to {quote.challenge.accepts[0]?.payTo}. The network fee is paid by the x402 facilitator.</p>
            </div>
          ) : (
            <WalletCheckout key={selected} challenge={quote.challenge} tokenId="" config={checkout.config} onBusy={setBusy} onAttempt={() => undefined}
              onPaid={() => undefined} prediction={{ resource: routeFor(selected), onPaid: (body) => remember(body as Prediction) }} />
          )}
          {busy && <p className="note">Waiting for your wallet…</p>}
        </Panel>
      </div>

      {bought && (
        <Panel title="3. Your prediction">
          {current ? <PredictionCard item={current} fleet={fleet.data} /> : <Skeleton rows={4} />}
        </Panel>
      )}

      <div className="grid-2">
        <Panel title="My predictions (this browser)">
          {!predictions.data ? <Skeleton rows={3} /> : !mineItems.length ? (
            <Empty>No predictions bought from this browser yet. Purchases are remembered here by their payment transaction.</Empty>
          ) : <div className="stack">{mineItems.map((item) => <PredictionCard key={item.hash} item={item} fleet={fleet.data} />)}</div>}
        </Panel>
        <Panel title="Share the buy link">
          <ShareLink />
        </Panel>
      </div>

      <Panel title="Every prediction sold" aside={<span className="note">Committed on HCS topic {all[0]?.commit.topic ?? "—"}</span>}>
        {!predictions.data ? <Skeleton rows={4} /> : (
          <DataTable rows={[...all].reverse()} rowKey={(item) => item.hash} empty="No predictions sold yet. Share the buy link above."
            columns={[
              { key: "time", label: "Created", render: (item) => new Date(item.createdAt * 1000).toLocaleString(), sort: (item) => item.createdAt },
              { key: "agent", label: "Agent", render: (item) => <span title={item.agent}>{nameOf(fleet.data, item.agent)}</span> },
              { key: "call", label: "Call", render: (item) => <StatusPill value={item.direction}>{item.direction} {Math.round(item.probability * 100)}%</StatusPill> },
              { key: "ref", label: "Ref $", numeric: true, render: (item) => item.referencePriceAtCreate },
              { key: "close", label: "Close $", numeric: true, render: (item) => item.grade?.observedUsd ?? "—" },
              { key: "result", label: "Result", render: (item) => item.grade ? (item.grade.outcome === (item.direction === "UP" ? 1 : 0) ? "✅" : "❌") : <span className="amber">pending</span> },
              { key: "brier", label: "Brier", numeric: true, render: (item) => item.grade?.brier.toFixed(4) ?? "—", sort: (item) => item.grade?.brier ?? 9 },
              { key: "commit", label: "Commit", render: (item) => <TxLink href={hashscan.message(item.commit.topic, item.commit.sequence)} text={`#${item.commit.sequence}`} label={`#${item.commit.sequence}`} copy={false} /> },
              { key: "grade", label: "Grade", render: (item) => item.grade ? <TxLink href={hashscan.message(item.commit.topic, item.grade.sequence)} text={`#${item.grade.sequence}`} label={`#${item.grade.sequence}`} copy={false} /> : "—" },
              { key: "pay", label: "Payment", render: (item) => <TxLink href={hashscan.tx(item.paymentTxId)} text={item.paymentTxId} /> },
            ]} />
        )}
      </Panel>
    </main>
  );
}

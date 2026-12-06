"use client";

import { useState } from "react";
import type { PaymentRequired } from "@x402/core/types";
import { apiHeaders, apiUrl, crossOriginApi, hbar } from "./api";
import { WalletCheckout, walletConfig } from "./wallet-checkout";

const resource = "/a/quant/predict";

type Bought = {
  asset: string; direction: "UP" | "DOWN"; probability: number; horizonMin: number; createdAt: number;
  referencePriceAtCreate: number; targetAt: number; agent: string; paymentTxId: string; hash: string;
  commit: { topic: string; sequence: number; hashscan: string };
};

type State =
  | { status: "idle" | "pending" }
  | { status: "notice"; message: string; checkoutUrl?: string }
  | { status: "quote"; challenge: PaymentRequired; config: NonNullable<Awaited<ReturnType<typeof walletConfig>>> }
  | { status: "bought"; prediction: Bought };

const mirrorTx = (id: string) => `https://hashscan.io/testnet/transaction/${id}`;

export function PredictionBuy({ onPaymentAttempt }: { onPaymentAttempt: (transaction: string) => void }) {
  const [state, setState] = useState<State>({ status: "idle" });
  const [busy, setBusy] = useState(false);

  async function quote() {
    setState({ status: "pending" });
    try {
      const response = await fetch(apiUrl(resource), { headers: { Accept: "application/json", ...apiHeaders }, signal: AbortSignal.timeout(15_000) });
      const header = response.headers.get("payment-required");
      if (response.status !== 402 || !header) {
        const data = await response.json().catch(() => ({}));
        setState({ status: "notice", message: data.error ?? "Predictions are not on sale right now." });
        return;
      }
      const config = await walletConfig();
      if (!config) {
        setState({ status: "notice", message: "Wallet checkout runs on the agents' own site.",
          ...(crossOriginApi ? { checkoutUrl: apiUrl("/dashboard/#prediction") } : {}) });
        return;
      }
      const { decodePaymentRequiredHeader } = await import("@x402/core/http");
      setState({ status: "quote", challenge: decodePaymentRequiredHeader(header), config });
    } catch {
      setState({ status: "notice", message: "Could not reach the Quant. Try again." });
    }
  }

  return (
    <section id="prediction" className="panel report-panel" aria-labelledby="prediction-title" aria-busy={state.status === "pending"}>
      <h2 id="prediction-title">Buy an HBAR/USD prediction</h2>
      <p>quant.clade.eth sells a 10-minute HBAR/USD direction call. The price comes from its ENS record
        eth.clade.prediction-price. Each prediction is written to Hedera Consensus Service before you see it, and graded
        against Kraken HBAR/USD 1-minute candles when its horizon ends.</p>
      {state.status !== "quote" && state.status !== "bought" && (
        <button type="button" disabled={state.status === "pending" || busy} onClick={() => void quote()}>Buy prediction</button>
      )}
      {state.status === "notice" && <p role="status">{state.message}</p>}
      {state.status === "notice" && state.checkoutUrl && <p><a href={state.checkoutUrl}>Open checkout on the agents&apos; site</a></p>}
      {state.status === "quote" && (
        <WalletCheckout challenge={state.challenge} tokenId="" config={state.config} onBusy={setBusy} onAttempt={onPaymentAttempt}
          onPaid={() => undefined}
          prediction={{ resource, onPaid: (body) => setState({ status: "bought", prediction: body as Bought }) }} />
      )}
      {state.status === "bought" && (
        <div aria-live="polite">
          <h3>{state.prediction.asset}: {state.prediction.direction} ({Math.round(state.prediction.probability * 100)}%)</h3>
          <dl>
            <dt>Reference price</dt><dd>${state.prediction.referencePriceAtCreate} at {new Date(state.prediction.createdAt * 1000).toLocaleTimeString()}</dd>
            <dt>Graded at</dt><dd>{new Date(state.prediction.targetAt * 1000).toLocaleTimeString()} ({state.prediction.horizonMin} min)</dd>
            <dt>Agent</dt><dd>{state.prediction.agent}</dd>
            <dt>HCS commit</dt><dd><a href={state.prediction.commit.hashscan} target="_blank" rel="noreferrer">
              topic {state.prediction.commit.topic} #{state.prediction.commit.sequence}</a> (hcs_confirmed)</dd>
            <dt>Payment</dt><dd><a href={mirrorTx(state.prediction.paymentTxId)} target="_blank" rel="noreferrer">{state.prediction.paymentTxId}</a>
              {" "}(settled; Mirror Node verification shows in <a href="#settlements">settlements</a>)</dd>
            <dt>Hash</dt><dd><code>{state.prediction.hash}</code></dd>
          </dl>
        </div>
      )}
      {state.status === "quote" && <p>Price: {hbar(String(state.challenge.accepts[0]?.amount ?? "0"))}</p>}
    </section>
  );
}

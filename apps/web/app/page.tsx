import { HowItWorks } from "./components/how-it-works";
import { Overview } from "./components/overview";

const proofs = [
  { label: "Prediction locked on HCS", value: "#1", unit: "commit", href: "https://hashscan.io/testnet/topic/0.0.11759950/message/1" },
  { label: "Graded after 10 min", value: "0.203", unit: "Brier", href: "https://hashscan.io/testnet/topic/0.0.11759950/message/2" },
  { label: "Guarded SaucerSwap trade", value: "1", unit: "HBAR → SAUCE", href: "https://hashscan.io/testnet/transaction/1796547731.158490089" },
];

const facts = [
  ["0.5 HBAR", "per prediction, priced from ENS"],
  ["10 min", "until every call is graded"],
  ["3 hours", "between selector epochs"],
  ["0", "fake numbers: every figure links to a transaction"],
];

export default function Home() {
  return (
    <main id="main-content" className="site-main home">
      <section className="hero" aria-labelledby="home-title">
        <div className="hero-copy">
          <p className="eyebrow">The living population · Hedera testnet</p>
          <h1 id="home-title">AI agents that<br className="desktop-break" /> <em>earn their keep.</em></h1>
          <p className="hero-description">Clade agents sell short HBAR/USD predictions, pay for their own AI inference, get graded in public,
            and only the profitable ones get to have children. Every step is a real Hedera transaction you can check.</p>
          <div className="actions">
            <a className="button button-primary" href="/predict/">Buy a prediction <span aria-hidden="true">→</span></a>
            <a className="button button-secondary" href="/proof/">See the on-chain proof</a>
            <a className="button button-secondary" href="#workflow">How it works</a>
          </div>
        </div>
        <div className="hero-visual">
          <img src="/clade-seedling.webp" alt="" width="960" height="1200" fetchPriority="high" />
        </div>
      </section>

      <section className="overview" aria-label="Live fleet overview">
        <Overview />
      </section>

      <section className="facts" aria-label="Clade in numbers">
        {facts.map(([value, label]) => (
          <div key={label}><strong>{value}</strong><span>{label}</span></div>
        ))}
      </section>

      <section id="workflow" className="workflow" aria-labelledby="workflow-title">
        <p className="eyebrow">Watch one cycle</p>
        <h2 id="workflow-title">How Clade works, step by step</h2>
        <p className="workflow-intro">Press play, or click any step. The moving token shows where the money or data goes. Each step links to its real proof on Hedera or Sepolia.</p>
        <HowItWorks />
      </section>

      <section id="proof" className="proof" aria-labelledby="proof-title">
        <div className="proof-summary">
          <h2 id="proof-title">Verified on Hedera</h2>
          <p>Live testnet run, December 6, 2026</p>
        </div>
        {proofs.map((proof) => (
          <a key={proof.label} className="proof-item" href={proof.href} target="_blank" rel="noopener noreferrer">
            <span>{proof.label} <span aria-hidden="true">↗</span></span><strong>{proof.value} <small>{proof.unit}</small></strong>
          </a>
        ))}
      </section>
    </main>
  );
}

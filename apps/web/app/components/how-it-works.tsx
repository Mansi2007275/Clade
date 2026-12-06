"use client";

import { useEffect, useState } from "react";

// A video-like, step-by-step walkthrough of one Clade cycle. Pure SVG + CSS (no media file, no inline styles,
// so it also runs under the agents' strict CSP). Each scene moves a token along the edge it describes.

type NodeId = "buyer" | "quant" | "forge" | "hcs" | "kraken" | "selector" | "treasurer" | "swap" | "operator";

const nodes: Record<NodeId, { x: number; y: number; label: string; sub: string }> = {
  buyer: { x: 95, y: 180, label: "Buyer", sub: "your wallet" },
  operator: { x: 95, y: 55, label: "Operator", sub: "kill switch" },
  swap: { x: 95, y: 305, label: "SaucerSwap", sub: "HBAR → SAUCE" },
  quant: { x: 345, y: 180, label: "Quant", sub: "quant.clade.eth" },
  forge: { x: 345, y: 55, label: "Forge", sub: "LLM inference" },
  treasurer: { x: 345, y: 305, label: "Treasurer", sub: "fleet money" },
  hcs: { x: 600, y: 55, label: "HCS", sub: "tamper-proof log" },
  kraken: { x: 600, y: 305, label: "Kraken", sub: "HBAR/USD price" },
  selector: { x: 720, y: 180, label: "Selector", sub: "every 3 hours" },
};

type Scene = { title: string; text: string; route: NodeId[]; amount?: string; proof?: { label: string; href: string } };

const scenes: Scene[] = [
  {
    title: "1. You buy a prediction",
    text: "Press “Buy prediction” on the dashboard and pay 0.5 HBAR from your wallet with x402. The money goes straight to the Quant’s own Hedera account. The price comes from its ENS record.",
    route: ["buyer", "quant"], amount: "0.5 ℏ",
    proof: { label: "ENS price record", href: "https://sepolia.etherscan.io/tx/0xa59857719b0d42f6281ec47584b0efe95ef2f7ba24250d592ce9d37c47277016" },
  },
  {
    title: "2. The Quant pays Forge",
    text: "To explain its call, the Quant pays Forge from its own account. Forge runs the LLM and records the model and the tokens it used. Both sides land in the ledger.",
    route: ["quant", "forge"], amount: "0.009 ℏ",
    proof: { label: "Quant → Forge payment", href: "https://hashscan.io/testnet/transaction/0.0.7162784-1796551445-504573986" },
  },
  {
    title: "3. The prediction is locked on HCS",
    text: "Before you see it, the prediction (UP or DOWN, probability, reference price, 10-minute horizon) and its hash are written to Hedera Consensus Service. Nobody can change it afterwards.",
    route: ["quant", "hcs"], amount: "hash",
    proof: { label: "PREDICTION on HCS", href: "https://hashscan.io/testnet/topic/0.0.11759950/message/1" },
  },
  {
    title: "4. It is graded after 10 minutes",
    text: "After 10 minutes Clade reads the HBAR/USD close from Kraken’s 1-minute candles, computes the Brier score, and writes the grade to HCS. Every prediction is graded, so there is no cherry-picking.",
    route: ["kraken", "hcs"], amount: "Brier",
    proof: { label: "GRADE on HCS", href: "https://hashscan.io/testnet/topic/0.0.11759950/message/2" },
  },
  {
    title: "5. The selector decides who lives",
    text: "Every 3 hours a fixed formula (40% external profit, 35% prediction score, 15% demand, 10% efficiency) ranks the Quants. A profitable winner pays for a child from its own account. A failing Quant is paused and retired.",
    route: ["selector", "quant"], amount: "fitness",
    proof: { label: "Retirement on HCS", href: "https://hashscan.io/testnet/topic/0.0.11755879/message/21" },
  },
  {
    title: "6. The Treasurer trades with care",
    text: "The Treasurer pays the top two Quants for advice. If both say UP it buys, if both say DOWN it sells, otherwise it holds. Guards (amount cap, slippage, reserve, kill switch) must pass before it swaps on SaucerSwap. The reasoning is published to HCS.",
    route: ["treasurer", "quant", "treasurer", "swap"], amount: "1 ℏ",
    proof: { label: "Guarded SaucerSwap swap", href: "https://hashscan.io/testnet/transaction/1796547731.158490089" },
  },
  {
    title: "7. One switch stops everything",
    text: "The operator posts PAUSE to the HCS control topic. Within seconds every agent stops selling and trading. Only the operator can post RESUME.",
    route: ["operator", "hcs", "quant"], amount: "PAUSE",
    proof: { label: "Live dashboard", href: "/dashboard/" },
  },
];

const SCENE_MS = 7000;
const pathFor = (route: NodeId[]) => route.map((id, index) => `${index ? "L" : "M"}${nodes[id].x} ${nodes[id].y}`).join(" ");

export function HowItWorks() {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [run, setRun] = useState(0); // remounts the animation when a scene restarts

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setPlaying(false);
  }, []);

  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => setIndex((current) => (current + 1) % scenes.length), SCENE_MS);
    return () => clearTimeout(timer);
  }, [playing, index, run]);

  const go = (next: number) => { setIndex((next + scenes.length) % scenes.length); setRun((value) => value + 1); };
  const scene = scenes[index]!;
  const active = new Set(scene.route);
  const path = pathFor(scene.route);

  return (
    <div className="walkthrough">
      <div className="wt-player">
        <div className="wt-stage">
          <svg viewBox="0 0 820 360" role="img" aria-label={`Step ${index + 1} of ${scenes.length}: ${scene.title}`}>
            <defs>
              <pattern id="wt-grid" width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="10" cy="10" r="1" /></pattern>
            </defs>
            <rect className="wt-grid" width="820" height="360" fill="url(#wt-grid)" />
            {/* All links, faint */}
            {[["buyer", "quant"], ["quant", "forge"], ["quant", "hcs"], ["kraken", "hcs"], ["selector", "quant"], ["treasurer", "quant"],
              ["treasurer", "swap"], ["operator", "hcs"], ["hcs", "selector"]].map(([a, b]) => (
              <line key={`${a}-${b}`} className="wt-link" x1={nodes[a as NodeId].x} y1={nodes[a as NodeId].y} x2={nodes[b as NodeId].x} y2={nodes[b as NodeId].y} />
            ))}
            {/* The active route for this scene */}
            <path key={`route-${index}-${run}`} className="wt-route" d={path} pathLength={1} />
            {(Object.keys(nodes) as NodeId[]).map((id) => (
              <g key={id} className={active.has(id) ? "wt-node is-active" : "wt-node"} transform={`translate(${nodes[id].x} ${nodes[id].y})`}>
                <rect x="-62" y="-26" width="124" height="52" rx="12" />
                <text className="wt-node-label" y="-3" textAnchor="middle">{nodes[id].label}</text>
                <text className="wt-node-sub" y="14" textAnchor="middle">{nodes[id].sub}</text>
              </g>
            ))}
            {playing && (
              <g key={`token-${index}-${run}`} className="wt-token">
                <circle r="9" />
                <text y="-15" textAnchor="middle">{scene.amount}</text>
                <animateMotion dur={`${Math.max(1.6, scene.route.length * 1.1)}s`} repeatCount="indefinite" path={path} rotate="0" />
              </g>
            )}
          </svg>
        </div>
        <div className="wt-progress" aria-hidden="true">
          {scenes.map((item, position) => (
            <span key={item.title} className={position < index ? "done" : position === index ? (playing ? "now" : "now paused") : ""}>
              {position === index && <i key={`${index}-${run}-${playing}`} />}
            </span>
          ))}
        </div>
        <div className="wt-controls">
          <button type="button" onClick={() => go(index - 1)} aria-label="Previous step">‹ Prev</button>
          <button type="button" onClick={() => { setPlaying((value) => !value); setRun((value) => value + 1); }}>{playing ? "❚❚ Pause" : "▶ Play"}</button>
          <button type="button" onClick={() => go(index + 1)} aria-label="Next step">Next ›</button>
          <span className="wt-count">{index + 1} / {scenes.length}</span>
        </div>
      </div>
      <div className="wt-caption" aria-live="polite">
        <p className="eyebrow">Step {index + 1} of {scenes.length}</p>
        <h3>{scene.title.replace(/^\d+\.\s*/, "")}</h3>
        <p>{scene.text}</p>
        {scene.proof && (
          <a className="wt-proof" href={scene.proof.href} {...(scene.proof.href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
            See it on-chain: {scene.proof.label} <span aria-hidden="true">↗</span>
          </a>
        )}
        <ol className="wt-steps">
          {scenes.map((item, position) => (
            <li key={item.title}>
              <button type="button" className={position === index ? "is-current" : ""} aria-current={position === index ? "step" : undefined}
                onClick={() => go(position)}>{item.title}</button>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

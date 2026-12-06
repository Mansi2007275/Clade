"use client";

import { usePathname } from "next/navigation";
import { useLive } from "./ui";

const pages = [
  { href: "/", label: "Overview" },
  { href: "/predict/", label: "Predict" },
  { href: "/profit/", label: "Profit" },
  { href: "/trading/", label: "Trading" },
  { href: "/evolution/", label: "Evolution" },
  { href: "/proof/", label: "Proof" },
];

const normalize = (path: string) => (path.endsWith("/") ? path : `${path}/`);

export function SiteNav() {
  const path = normalize(usePathname() ?? "/");
  return (
    <nav className="top-nav" aria-label="Main navigation">
      {pages.map((page) => {
        const active = page.href === "/" ? path === "/" : path.startsWith(page.href);
        return <a key={page.href} href={page.href} className={active ? "is-active" : undefined} aria-current={active ? "page" : undefined}>{page.label}</a>;
      })}
      <a className="nav-cta" href="/predict/">Buy a prediction</a>
    </nav>
  );
}

type Control = { ready: boolean; paused: boolean; sequence: number | null } | null;

/** Global kill-switch banner, read from the HCS control topic through /api/control. */
export function KillSwitchBanner() {
  const { data } = useLive<Control>("/api/control");
  if (!data) return null;
  if (data.paused) return (
    <div className="kill-banner is-paused" role="alert">
      <strong>Fleet paused by the operator (HCS kill switch).</strong> No agent sells, buys advice or trades until an operator RESUME.
      {data.sequence !== null && <> <a href={`https://hashscan.io/testnet/topic/0.0.11757197/message/${data.sequence}`} target="_blank" rel="noopener noreferrer">Control message #{data.sequence}</a></>}
    </div>
  );
  if (!data.ready) return <div className="kill-banner" role="status">Kill switch: reading the HCS control topic… agents refuse sales until it is read.</div>;
  return null;
}

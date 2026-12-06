"use client";

import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { request } from "./api";

// Shared building blocks for every page. No inline styles anywhere: the agents serve this build under a strict CSP
// (style-src falls back to 'self'), so sizes are SVG attributes or <meter>/<progress>, never style={{}}.

export const REFRESH_MS = 15_000;

export type Loaded<T> = { data: T | undefined; error: string | null; updatedAt: number | null; reload: () => void };

/** Polls an API path every 15 s. Keeps the last good value on a failed refresh (no layout jump). */
export function useLive<T>(path: string | null, every = REFRESH_MS): Loaded<T> {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((value) => value + 1), []);
  useEffect(() => {
    if (!path) return;
    let live = true;
    const load = () => request<T>(path).then(
      (value) => { if (live) { setData(value); setError(null); setUpdatedAt(Date.now()); } },
      (failure: unknown) => { if (live) setError(failure instanceof Error ? failure.message : "Request failed"); },
    );
    void load();
    const timer = setInterval(() => { if (document.visibilityState === "visible") void load(); }, every);
    return () => { live = false; clearInterval(timer); };
  }, [path, every, tick]);
  return { data, error, updatedAt, reload };
}

function useNow(every = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), every); return () => clearInterval(timer); }, [every]);
  return now;
}

export function LiveDot({ updatedAt, error }: { updatedAt: number | null; error?: string | null }) {
  const now = useNow();
  const age = updatedAt ? Math.max(0, Math.round((now - updatedAt) / 1000)) : null;
  const stale = error || age === null || age > 45;
  return (
    <span className={stale ? "live-dot is-stale" : "live-dot"} role="status">
      <i aria-hidden="true" />{age === null ? (error ? "offline" : "connecting…") : `live · updated ${age}s ago`}{error && age !== null ? " (last refresh failed)" : ""}
    </span>
  );
}

export function PageHead({ eyebrow, title, intro, updatedAt, error, children }: {
  eyebrow: string; title: string; intro: ReactNode; updatedAt: number | null; error?: string | null; children?: ReactNode;
}) {
  return (
    <header className="page-head">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p className="page-intro">{intro}</p>
      </div>
      <div className="page-head-side"><LiveDot updatedAt={updatedAt} error={error} />{children}</div>
    </header>
  );
}

export function Sparkline({ values, label }: { values: number[]; label: string }) {
  if (values.length < 2) return <span className="spark-empty" aria-hidden="true" />;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const points = values.map((value, index) => `${(index / (values.length - 1)) * 100},${28 - ((value - min) / span) * 24}`).join(" ");
  const trend = values[values.length - 1]! >= values[0]! ? "spark up" : "spark down";
  return (
    <svg className={trend} viewBox="0 0 100 30" preserveAspectRatio="none" role="img" aria-label={label}>
      <polyline points={points} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function KpiCard({ label, value, note, tone, spark, loading }: {
  label: string; value: ReactNode; note?: ReactNode; tone?: "up" | "down" | "amber" | "muted"; spark?: number[]; loading?: boolean;
}) {
  return (
    <div className={`kpi${tone ? ` kpi-${tone}` : ""}`}>
      <p className="kpi-label">{label}</p>
      {loading ? <span className="skeleton skeleton-value" aria-label="Loading" /> : <p className="kpi-value">{value}</p>}
      {note && <p className="kpi-note">{note}</p>}
      {spark && <Sparkline values={spark} label={`${label} trend`} />}
    </div>
  );
}

export function KpiGrid({ children }: { children: ReactNode }) {
  return <div className="kpi-grid">{children}</div>;
}

const pillText: Record<string, string> = {
  tx_verified: "tx_verified", hcs_confirmed: "hcs_confirmed", pending: "pending", builder_topup: "builder_topup",
  internal: "internal", external: "external", cost_external: "cost (external)", active: "active", paused: "paused", retired: "retired",
  BUY: "BUY", SELL: "SELL", HOLD: "HOLD", pass: "pass", fail: "fail", unknown: "not live yet", UP: "UP", DOWN: "DOWN",
};

export function StatusPill({ value, children }: { value: string; children?: ReactNode }) {
  return <span className={`pill pill-${value.toLowerCase().replace(/[^a-z_]/g, "")}`}>{children ?? pillText[value] ?? value}</span>;
}

export function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="copy" aria-label={`Copy ${text}`} title="Copy"
      onClick={() => { void navigator.clipboard?.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1200); }); }}>
      {done ? "✓" : "⧉"}
    </button>
  );
}

export const hashscan = {
  tx: (id: string) => `https://hashscan.io/testnet/transaction/${id}`,
  account: (id: string) => `https://hashscan.io/testnet/account/${id}`,
  topic: (id: string) => `https://hashscan.io/testnet/topic/${id}`,
  message: (topic: string, sequence: string | number) => `https://hashscan.io/testnet/topic/${topic}/message/${sequence}`,
  contract: (id: string) => `https://hashscan.io/testnet/contract/${id}`,
  token: (id: string) => `https://hashscan.io/testnet/token/${id}`,
};
export const ensApp = (name: string) => `https://sepolia.app.ens.domains/${name}`;
export const etherscan = (path: string) => `https://sepolia.etherscan.io/${path}`;

const shorten = (text: string) => (text.length > 26 ? `${text.slice(0, 12)}…${text.slice(-8)}` : text);

/** A clickable id with a copy button. `title` holds the full id. */
export function TxLink({ href, text, label, copy = true }: { href: string; text: string; label?: string; copy?: boolean }) {
  return (
    <span className="txlink">
      <a href={href} target="_blank" rel="noopener noreferrer" title={text}>{label ?? shorten(text)}</a>
      {copy && <CopyButton text={text} />}
    </span>
  );
}

export function Skeleton({ rows = 3 }: { rows?: number }) {
  return <div className="skeleton-block" aria-label="Loading" role="status">{Array.from({ length: rows }, (_, index) => <span key={index} className="skeleton" />)}</div>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty"><span aria-hidden="true">∅</span><p>{children}</p></div>;
}

export function Panel({ id, title, aside, children }: { id?: string; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="card" aria-label={title}>
      <div className="card-head"><h2>{title}</h2>{aside}</div>
      {children}
    </section>
  );
}

export type Column<T> = { key: string; label: string; render: (row: T) => ReactNode; sort?: (row: T) => number | string; numeric?: boolean };

/** Sticky header, zebra rows, optional sorting on columns with a `sort` getter. */
export function DataTable<T>({ rows, columns, rowKey, empty, defaultSort }: {
  rows: T[]; columns: Column<T>[]; rowKey: (row: T, index: number) => string; empty: ReactNode;
  defaultSort?: { key: string; desc: boolean };
}) {
  const [sort, setSort] = useState(defaultSort);
  const sorted = useMemo(() => {
    const column = sort && columns.find((item) => item.key === sort.key);
    if (!column?.sort) return rows;
    const get = column.sort;
    return [...rows].sort((a, b) => {
      const x = get(a); const y = get(b);
      const order = x < y ? -1 : x > y ? 1 : 0;
      return sort!.desc ? -order : order;
    });
  }, [rows, columns, sort]);
  if (!rows.length) return <Empty>{empty}</Empty>;
  return (
    <div className="table-wrap">
      <table className="data">
        <thead><tr>{columns.map((column) => (
          <th key={column.key} scope="col" className={column.numeric ? "num" : undefined}
            aria-sort={sort?.key === column.key ? (sort.desc ? "descending" : "ascending") : undefined}>
            {column.sort ? (
              <button type="button" className="sort" onClick={() => setSort({ key: column.key, desc: sort?.key === column.key ? !sort.desc : true })}>
                {column.label}{sort?.key === column.key ? (sort.desc ? " ↓" : " ↑") : " ↕"}
              </button>
            ) : column.label}
          </th>
        ))}</tr></thead>
        <tbody>{sorted.map((row, index) => (
          <tr key={rowKey(row, index)}>{columns.map((column) => <td key={column.key} className={column.numeric ? "num" : undefined}>{column.render(row)}</td>)}</tr>
        ))}</tbody>
      </table>
    </div>
  );
}

/** Ticks once a second; used for countdowns. */
export function Countdown({ to }: { to: number }) {
  const now = useNow();
  const left = Math.max(0, Math.round(to - now / 1000));
  return <span className="mono">{left ? `${Math.floor(left / 60)}m ${String(left % 60).padStart(2, "0")}s` : "grading…"}</span>;
}

/** Runs `effect` once after mount, for browser-only values. */
export function useMounted() {
  const mounted = useRef(false);
  const [, force] = useState(0);
  useEffect(() => { mounted.current = true; force(1); }, []);
  return mounted.current;
}

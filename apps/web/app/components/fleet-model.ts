import type { FleetSnapshot, LedgerSnapshot, TreasuryAuditDecision } from "../../../../src/contracts";

// One source of truth for an agent's status and display name, shared by every page.
// Status order: retired > paused > active. A retired agent is never listed as active or offered for sale.

export type AgentStatus = { state: "active" | "paused" | "retired"; text: string; epoch?: number };

export function agentStatus(fleet: FleetSnapshot | undefined, account: string): AgentStatus {
  const retired = fleet?.retirements.find((item) => item.account === account);
  if (retired) return { state: "retired", text: `Retired (epoch ${retired.epoch})`, epoch: retired.epoch };
  const decided = fleet?.decision?.accounts.find((item) => item.account === account);
  if (decided && (decided.action === "pause" || decided.census === "paused")) {
    return { state: "paused", text: `Paused (epoch ${fleet!.decision!.epoch})`, epoch: fleet!.decision!.epoch };
  }
  return { state: "active", text: "Active" };
}

// ENS names that are registered on Sepolia ENSv2 (VERIFICATION.md #7). Other agents show their label only:
// a name is never shown unless it exists.
const ensNames: Record<string, string> = { quant: "quant.clade.eth", forge: "forge.clade.eth" };

// Known non-agent accounts, as recorded in VERIFICATION.md.
const knownAccounts: Record<string, string> = {
  "0.0.7162784": "Blocky402 facilitator",
  "0.0.11729829": "operator (team)",
  "0.0.11759719": "builder wallet (team)",
  "0.0.11757517": "treasurer",
};

export type AgentInfo = { account: string; label: string; ens: string | null; role: string };

export function fleetAgents(fleet: FleetSnapshot | undefined): AgentInfo[] {
  const seen = new Map<string, AgentInfo>();
  const add = (account: string | null | undefined, label: string, role: string) => {
    if (account && !seen.has(account)) seen.set(account, { account, label, ens: ensNames[label] ?? null, role });
  };
  for (const item of fleet?.decision?.accounts ?? []) add(item.account, item.label, item.role ?? "quant");
  for (const item of fleet?.bootstraps ?? []) add(item.account, item.label, item.label === "forge" ? "forge" : "quant");
  for (const item of fleet?.births ?? []) add(item.account, item.label, "quant");
  for (const item of fleet?.retirements ?? []) add(item.account, item.label, "quant");
  return [...seen.values()];
}

/** Display name: ENS name, else the agent label, else a known role, else the raw id. */
export function nameOf(fleet: FleetSnapshot | undefined, account: string) {
  const agent = fleetAgents(fleet).find((item) => item.account === account);
  return agent?.ens ?? agent?.label ?? knownAccounts[account] ?? account;
}

const TINY = 100_000_000;
export const toHbar = (tinybar: string | bigint | number) => Number(tinybar) / TINY;
export function fmtHbar(tinybar: string | bigint | number, digits = 4) {
  const value = toHbar(tinybar);
  return `${value.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: digits })} ℏ`;
}
export function fmtSigned(tinybar: string | bigint | number, digits = 4) {
  const value = toHbar(tinybar);
  return `${value > 0 ? "+" : value < 0 ? "−" : ""}${fmtHbar(Math.abs(Number(tinybar)), digits)}`;
}
export const tone = (tinybar: string | bigint | number) => (Number(tinybar) > 0 ? "up" : Number(tinybar) < 0 ? "down" : "muted") as "up" | "down" | "muted";

export const hederaTime = (timestamp: string | null | undefined) => (timestamp ? new Date(Number(timestamp.split(".")[0]) * 1000) : null);

type Entry = LedgerSnapshot["entries"][number];

/** Cumulative series of verified amounts of one type, oldest first, for sparklines. */
export function cumulative(entries: Entry[], keep: (entry: Entry) => boolean) {
  let total = 0;
  return entries.filter((entry) => entry.status === "tx_verified" && keep(entry))
    .sort((a, b) => Number(a.consensusTimestamp) - Number(b.consensusTimestamp))
    .map((entry) => (total += toHbar(entry.amountTinybar)));
}

/** Agent balances across published epochs, oldest first. */
export function balanceSeries(fleet: FleetSnapshot | undefined, account: string) {
  return [...(fleet?.epochs ?? [])].sort((a, b) => a.decision.epoch - b.decision.epoch)
    .map((item) => item.decision.accounts.find((agent) => agent.account === account)?.balanceTinybar)
    .filter((value): value is string => value !== undefined).map(toHbar);
}

export type Prediction = {
  asset: string; direction: "UP" | "DOWN"; probability: number; probabilityUp: number; horizonMin: number; createdAt: number;
  referenceAt: number; referencePriceAtCreate: number; targetAt: number; agent: string; paymentTxId: string; source: string; hash: string;
  commit: { topic: string; sequence: number; transaction: string };
  inference?: { forgePaymentTxId: string; amountTinybar: string; model: string; totalTokens: number; costUsd: number | null; rationale: string };
  grade?: { observedUsd: number; outcome: number; brier: number; sequence: number; transaction: string };
};

export type Audit = TreasuryAuditDecision[] | null;

export const SEED_TINYBAR = 100_000_000; // CLADE_BIRTH_SEED_TINYBAR (README "Testnet parameters")
export const FEE_CAP_TINYBAR = 110_000_000; // CLADE_BIRTH_FEE_CAP_TINYBAR
export const MIN_EXTERNAL_PAYERS = 2; // CLADE_BIRTH_MIN_EXTERNAL_PAYERS
export const MIN_GRADED = 3; // CLADE_BIRTH_MIN_GRADED_PREDICTIONS

// P0-3: entry status, revenue type, per-agent and consolidated fleet P&L.
//
// status: pending (not yet verified) -> hcs_confirmed (published to HCS, Mirror Node not yet confirmed)
//         -> tx_verified (Mirror Node confirmed the exact transfer). Only tx_verified entries count in any total.
// type:   external      payer is neither a fleet agent nor a team (builder) account
//         internal      agent <-> agent
//         builder_topup money from a team (builder) account that is not an agent
//         cost_external an agent paying someone outside the fleet
import type { LedgerEntry } from "./contracts.ts";

export type EntryStatus = "pending" | "hcs_confirmed" | "tx_verified";
export type EntryType = "external" | "internal" | "builder_topup" | "cost_external";

export function entryStatus(entry: Pick<LedgerEntry, "consensusTimestamp" | "hcsSequence">): EntryStatus {
  return entry.consensusTimestamp ? "tx_verified" : entry.hcsSequence ? "hcs_confirmed" : "pending";
}

export function entryType(entry: Pick<LedgerEntry, "from" | "to">, agents: ReadonlySet<string>, team: ReadonlySet<string>): EntryType {
  const fromAgent = agents.has(entry.from);
  const toAgent = agents.has(entry.to);
  if (fromAgent && toAgent) return "internal";
  if (fromAgent) return "cost_external";
  return team.has(entry.from) ? "builder_topup" : "external";
}

export function fleetBooks(entries: Iterable<LedgerEntry>, agents: ReadonlySet<string>, team: ReadonlySet<string>) {
  const perAgent = new Map<string, { revenue: bigint; costs: bigint; internalIn: bigint; internalOut: bigint; builderTopups: bigint }>();
  const book = (account: string) => {
    let row = perAgent.get(account);
    if (!row) perAgent.set(account, row = { revenue: 0n, costs: 0n, internalIn: 0n, internalOut: 0n, builderTopups: 0n });
    return row;
  };
  const payers = new Set<string>();
  let externalRevenue = 0n;
  let externalCost = 0n;
  let internal = 0n;
  let builderTopups = 0n;
  let pending = 0;
  for (const entry of entries) {
    if (entryStatus(entry) !== "tx_verified") { pending++; continue; }
    const amount = BigInt(entry.amountTinybar);
    const type = entryType(entry, agents, team);
    if (type === "internal") {
      internal += amount;
      book(entry.to).revenue += amount; book(entry.to).internalIn += amount;
      book(entry.from).costs += amount; book(entry.from).internalOut += amount;
    } else if (type === "cost_external") {
      externalCost += amount;
      book(entry.from).costs += amount;
    } else if (type === "builder_topup") {
      if (agents.has(entry.to)) { builderTopups += amount; book(entry.to).builderTopups += amount; }
    } else if (agents.has(entry.to)) {
      externalRevenue += amount;
      payers.add(entry.from);
      book(entry.to).revenue += amount;
    }
  }
  const text = (value: bigint) => String(value);
  return {
    agents: [...perAgent].map(([account, row]) => ({
      account, revenueTinybar: text(row.revenue), costTinybar: text(row.costs), netTinybar: text(row.revenue - row.costs),
      internalInTinybar: text(row.internalIn), internalOutTinybar: text(row.internalOut), builderTopupTinybar: text(row.builderTopups),
    })),
    // Consolidated: internal transfers cancel out; builder top-ups are shown separately and are not profit.
    fleet: {
      externalRevenueTinybar: text(externalRevenue), externalCostTinybar: text(externalCost), netTinybar: text(externalRevenue - externalCost),
      internalTransfersRemovedTinybar: text(internal), builderTopupTinybar: text(builderTopups), uniqueExternalPayers: payers.size,
      unverifiedEntries: pending,
    },
  };
}

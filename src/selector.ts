import { birthFeeCap } from "./birth-policy.ts";
import type { GradedForecast } from "./forecast.ts";
import type { EpochDecision } from "./contracts.ts";

export const epochSeconds = 3 * 60 * 60;

export function inferencePriceFloor(cost: bigint) {
  return (3n * cost + 1n) / 2n;
}

export type AgentEconomics = {
  label: string;
  account: string;
  role?: "quant" | "forge";
  price: bigint;
  minimumPrice: bigint;
  maximumPrice: bigint;
  balance: bigint;
  balanceSnapshotTimestamp?: string;
  revenue: bigint;
  costs: bigint;
  externalOrders: number;
  externalPayers?: number;
  skill?: number | null;
  gradedForecasts?: number;
  forecastEvidence?: GradedForecast;
  status: "active" | "paused";
};

export function fleetRole(agent: { role?: "quant" | "forge"; label: string }) {
  return agent.role ?? (agent.label === "forge" ? "forge" : "quant");
}

type FitnessInput = { account: string; net: bigint; revenue: bigint; costs: bigint; skill?: number | null; payers: number };

/**
 * Deterministic fitness (no LLM): 40% external net profit + 35% prediction score + 15% demand (unique external payers)
 * + 10% efficiency (1 - cost/revenue). Profit and demand are min-max normalised across the agents compared;
 * the prediction score (skill, 0..1, null until the minimum sample) and efficiency are already 0..1.
 */
export function fitnessScores(agents: readonly FitnessInput[]) {
  const scale = (values: number[]) => {
    const low = Math.min(...values);
    const high = Math.max(...values);
    return values.map((value) => (high === low ? 0 : (value - low) / (high - low)));
  };
  const profit = scale(agents.map(({ net }) => Number(net)));
  const demand = scale(agents.map(({ payers }) => payers));
  return new Map(agents.map((agent, index) => {
    const efficiency = agent.revenue > 0n ? Math.max(0, 1 - Number(agent.costs) / Number(agent.revenue)) : 0;
    const score = 0.4 * profit[index]! + 0.35 * (agent.skill ?? 0) + 0.15 * demand[index]! + 0.1 * efficiency;
    return [agent.account, Math.round(score * 1_000_000) / 1_000_000];
  }));
}

export type BirthGates = { minExternalPayers: number; minGradedPredictions: number };

export function birthGatesFromEnv(env: NodeJS.ProcessEnv = process.env): BirthGates {
  const count = (name: string) => {
    const value = env[name] ?? "0";
    if (!/^\d{1,6}$/.test(value)) throw new Error(`${name} must be a whole number`);
    return Number(value);
  };
  return { minExternalPayers: count("CLADE_BIRTH_MIN_EXTERNAL_PAYERS"), minGradedPredictions: count("CLADE_BIRTH_MIN_GRADED_PREDICTIONS") };
}

export function selectEpoch(
  epoch: number, agents: AgentEconomics[], previous?: EpochDecision, seed = 400_000_000n,
  gates: BirthGates = { minExternalPayers: 0, minGradedPredictions: 0 },
): EpochDecision {
  const profit = (agent: AgentEconomics) => agent.revenue - agent.costs;
  const payers = (agent: AgentEconomics) => agent.externalPayers ?? agent.externalOrders;
  const scores = fitnessScores(agents.filter((agent) => fleetRole(agent) === "quant").map((agent) => ({
    account: agent.account, net: profit(agent), revenue: agent.revenue, costs: agent.costs, skill: agent.skill, payers: payers(agent),
  })));
  const score = (account: string) => scores.get(account) ?? 0;
  const rank = agents.filter((agent) => agent.status === "active" && fleetRole(agent) === "quant").sort((a, b) =>
    score(b.account) - score(a.account) || a.account.localeCompare(b.account));
  const previousAccounts = previous?.epoch === epoch - 1 ? previous.accounts : [];
  const previousActive = (previousAccounts ?? []).filter((agent) => agent.census === "active" && fleetRole(agent) === "quant");
  const previousScores = fitnessScores(previousActive.map((agent) => ({
    account: agent.account, net: BigInt(agent.revenueTinybar) - BigInt(agent.costTinybar), revenue: BigInt(agent.revenueTinybar),
    costs: BigInt(agent.costTinybar), skill: agent.skill, payers: agent.externalPayers ?? agent.externalOrders,
  })));
  const previousWeakest = previousActive.sort((a, b) =>
    (previousScores.get(a.account) ?? 0) - (previousScores.get(b.account) ?? 0) || b.account.localeCompare(a.account))[0];
  const atRisk = new Map<string, string>();
  for (const agent of rank) {
    const earlier = previousAccounts?.find(({ account }) => account === agent.account);
    if (agent.costs > 0n && agent.balance < agent.costs * 2n) {
      atRisk.set(agent.account, "Runway is below two epochs of observed costs");
    } else if (agent.externalOrders === 0 && earlier?.externalOrders === 0) {
      atRisk.set(agent.account, "No verified outside orders for two consecutive epochs");
    } else if (rank.at(-1)?.account === agent.account && previousWeakest?.account === agent.account) {
      atRisk.set(agent.account, "Lowest operating fitness for two consecutive epochs");
    }
  }
  const paused = new Set(rank.slice().reverse().filter(({ account }) => atRisk.has(account))
    .slice(0, Math.max(0, rank.length - 2)).map(({ account }) => account));
  const birthCost = seed + birthFeeCap;
  // Birth gates: real external net profit covers seed + creation fee, solvency keeps two epochs of runway,
  // enough unique external customers, and enough graded predictions.
  const eligible = rank.find((agent) =>
    !paused.has(agent.account) && profit(agent) >= birthCost && agent.balance >= birthCost + agent.costs * 2n &&
    payers(agent) >= gates.minExternalPayers && (agent.gradedForecasts ?? 0) >= gates.minGradedPredictions
  );

  return {
    epoch,
    accounts: agents.map((agent) => {
      const pause = agent.status === "paused" || paused.has(agent.account);
      let next = agent.price;
      const candidate = agent.externalOrders >= 3 ? (agent.price * 11n + 9n) / 10n : agent.price * 9n / 10n;
      if (!pause && (agent.externalOrders === 0 || agent.externalOrders >= 3)) {
        next = candidate;
      }
      next = keepPriceInBounds(next, agent);
      return {
        skill: agent.skill ?? null,
        gradedForecasts: agent.gradedForecasts ?? 0,
        ...(agent.forecastEvidence ? { forecastEvidence: agent.forecastEvidence } : {}),
        fitnessScore: score(agent.account),
        externalPayers: payers(agent),
        label: agent.label,
        role: fleetRole(agent),
        account: agent.account,
        action: pause ? "pause" : "keep",
        census: agent.status,
        reason: agent.status === "paused" ? "Already paused" : paused.has(agent.account)
          ? atRisk.get(agent.account) ?? "Paused by epoch policy" : "Eligible to continue",
        nextPriceTinybar: String(next),
        revenueTinybar: String(agent.revenue),
        costTinybar: String(agent.costs),
        balanceTinybar: String(agent.balance),
        ...(agent.balanceSnapshotTimestamp ? { balanceSnapshotTimestamp: agent.balanceSnapshotTimestamp } : {}),
        externalOrders: agent.externalOrders,
      };
    }),
    childCandidate: eligible ? {
      parent: eligible.account,
      priceTinybar: String(keepPriceInBounds(eligible.price - 1n, eligible)),
      seedTinybar: String(seed),
    } : null,
  };
}

function keepPriceInBounds(price: bigint, agent: AgentEconomics) {
  return price > agent.maximumPrice ? agent.maximumPrice : price < agent.minimumPrice ? agent.minimumPrice : price;
}

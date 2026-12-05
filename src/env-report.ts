// Reports which features the current settings turn on. Only variable NAMES are
// ever returned or printed, never their values, because several are secrets.

export type FeatureRow = { feature: string; on: boolean; missing: string[] };

const features: ReadonlyArray<readonly [string, readonly string[]]> = [
  ["x402 payments", ["CLADE_PAY_TO"]],
  ["Forge inference", ["CLADE_PAY_TO", "CLADE_LLM_ENDPOINT", "CLADE_LLM_MODEL", "CLADE_LLM_DAILY_CALL_LIMIT"]],
  ["Paid decisions", ["CLADE_PAY_TO", "CLADE_FORGE_URL", "CLADE_FORGE_ACCOUNT", "CLADE_FORGE_MAX_TINYBAR",
    "CLADE_FORGE_DAILY_TINYBAR", "CLADE_QUANT_PRIVATE_KEY"]],
  ["HCS links", ["CLADE_HCS_TOPIC"]],
  ["Genealogy links", ["CLADE_GENEALOGY_TOPIC"]],
  ["Revenue classification", ["CLADE_TEAM_ACCOUNTS", "CLADE_INDEPENDENT_ACCOUNTS"]],
];

export function featureReport(env: Readonly<Record<string, string | undefined>>): FeatureRow[] {
  return features.map(([feature, names]) => {
    const missing = names.filter((name) => !env[name]);
    return { feature, on: missing.length === 0, missing };
  });
}

export function formatFeatureReport(rows: FeatureRow[]): string[] {
  const width = Math.max(...rows.map(({ feature }) => feature.length)) + 4;
  return rows.map(({ feature, on, missing }) =>
    `${`${feature} `.padEnd(width, ".")} ${on ? "ON" : `OFF (missing ${missing.join(", ")})`}`);
}

// `CLADE_PAY_TO=` in a .env file sets an empty string. Treat that as "not set"
// so an unfilled line in a copied .env.example never breaks validation.
export function withoutEmpty(env: Readonly<Record<string, string | undefined>>): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(env).filter(([, value]) => value !== undefined && value.trim() !== ""));
}

export function dropEmptyEnv(env: NodeJS.ProcessEnv = process.env) {
  for (const [name, value] of Object.entries(env)) if (value !== undefined && value.trim() === "") delete env[name];
}

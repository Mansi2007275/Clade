// `pnpm doctor`: checks the local setup and the public Hedera services Clade depends on.
// Prints variable names only, never their values.
import { existsSync } from "node:fs";
import { featureReport, formatFeatureReport, dropEmptyEnv } from "./env-report.ts";
import { isEntityId } from "./token-report.ts";

dropEmptyEnv();

const mirror = "https://testnet.mirrornode.hedera.com/api/v1";
let failed = false;

function line(ok: boolean | "warn", text: string) {
  console.log(`${ok === "warn" ? "!" : ok ? "✓" : "✗"} ${text}`);
  if (ok === false) failed = true;
}

async function get(url: string) {
  return fetch(url, { signal: AbortSignal.timeout(6000) });
}

const major = Number(process.versions.node.split(".")[0]);
line(major >= 22, `Node ${process.versions.node} (need 22 or newer)`);

line(existsSync(new URL("../.env", import.meta.url)) ? true : "warn",
  existsSync(new URL("../.env", import.meta.url)) ? ".env found" : "No .env file (copy .env.example to .env)");

console.log("\nFeatures:");
for (const text of formatFeatureReport(featureReport(process.env))) console.log(`  ${text}`);
console.log("");

try {
  const response = await get(`${mirror}/network/nodes?limit=1`);
  line(response.ok, `Hedera testnet Mirror Node reachable (HTTP ${response.status})`);
} catch {
  line(false, "Hedera testnet Mirror Node unreachable");
}

const payTo = process.env.CLADE_PAY_TO;
if (!payTo) {
  line("warn", "CLADE_PAY_TO not set: skipping the recipient account check");
} else if (!isEntityId(payTo) || payTo === "0.0.0") {
  line(false, "CLADE_PAY_TO is not a Hedera account ID such as 0.0.1234");
} else {
  try {
    const response = await get(`${mirror}/accounts/${payTo}`);
    if (!response.ok) {
      line(false, `CLADE_PAY_TO ${payTo} not found on Hedera testnet (HTTP ${response.status})`);
    } else {
      const body = await response.json() as { balance?: { balance?: number } };
      const tinybar = BigInt(body.balance?.balance ?? 0);
      const whole = tinybar / 100_000_000n;
      const fraction = String(tinybar % 100_000_000n).padStart(8, "0");
      line(true, `CLADE_PAY_TO ${payTo} exists, balance ${whole}.${fraction} HBAR`);
    }
  } catch {
    line(false, "Could not look up CLADE_PAY_TO on Mirror Node");
  }
}

try {
  const response = await get("https://api.testnet.blocky402.com/supported");
  line(true, `Blocky402 facilitator reachable (HTTP ${response.status})`);
} catch {
  line(false, "Blocky402 facilitator unreachable");
}

const endpoint = process.env.CLADE_LLM_ENDPOINT;
if (endpoint) {
  try {
    const url = new URL(endpoint);
    if (["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) {
      try {
        const response = await get(url.origin);
        line(true, `Local LLM server answers on ${url.host} (HTTP ${response.status})`);
      } catch {
        line(false, `Local LLM server on ${url.host} does not answer. Start llama-server first.`);
      }
    } else {
      line("warn", `CLADE_LLM_ENDPOINT is remote (${url.host}): not probed`);
    }
  } catch {
    line(false, "CLADE_LLM_ENDPOINT is not a valid URL");
  }
}

console.log(failed ? "\nSome required checks failed." : "\nAll required checks passed.");
if (failed) process.exitCode = 1;

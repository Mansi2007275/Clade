// `pnpm doctor`: checks the local setup and the public Hedera services Clade depends on.
// Prints variable names only, never their values.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { readJsonFile } from "./json-file.ts";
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

// Optional: `pnpm run doctor C:\clade-setup` also checks the bootstrapped setup.
// Key files are only checked for existence; they are never opened or printed.
const setup = process.argv[2];
if (setup) {
  console.log(`\nSetup folder ${setup}:`);
  const result = join(setup, "bootstrap-result.json");
  if (!existsSync(setup)) {
    line(false, "Setup folder does not exist");
  } else {
    line(existsSync(join(setup, "testnet-payer.key")), "testnet-payer.key present");
    for (const role of ["quant", "forge"]) line(existsSync(join(setup, `testnet-${role}.key`)), `testnet-${role}.key present`);
    if (!existsSync(result)) {
      line(false, "bootstrap-result.json missing (run pnpm bootstrap <dir> --send --out <dir>\\bootstrap-result.json)");
    } else {
      try {
        const body = await readJsonFile(result) as { network?: string; payer?: string; quant?: { id?: string }; forge?: { id?: string }; ledgerTopic?: string };
        const ids = { payer: body.payer, quant: body.quant?.id, forge: body.forge?.id };
        const valid = body.network === "testnet" && Object.values(ids).every((id) => typeof id === "string" && isEntityId(id) && id !== "0.0.0");
        line(valid, "bootstrap-result.json names payer, quant and forge on testnet");
        if (valid) {
          for (const [role, id] of Object.entries(ids)) {
            try {
              const response = await get(`${mirror}/accounts/${id}`);
              if (!response.ok) {
                line(false, `${role} ${id} not found on Mirror Node (HTTP ${response.status})`);
                continue;
              }
              const tinybar = BigInt((await response.json() as { balance?: { balance?: number } }).balance?.balance ?? 0);
              const text = `${role} ${id}: ${tinybar / 100_000_000n}.${String(tinybar % 100_000_000n).padStart(8, "0")} HBAR`;
              line(role === "payer" && tinybar < 500_000_000n ? "warn" : true, role === "payer" && tinybar < 500_000_000n ? `${text} (below 5 HBAR, top up at the faucet)` : text);
            } catch {
              line(false, `Could not look up ${role} ${id} on Mirror Node`);
            }
          }
        }
        const topic = body.ledgerTopic;
        if (typeof topic !== "string" || !isEntityId(topic)) {
          line(false, "bootstrap-result.json has no ledgerTopic");
        } else {
          try {
            const response = await get(`${mirror}/topics/${topic}`);
            line(response.ok, `Ledger topic ${topic} ${response.ok ? "exists" : `not found (HTTP ${response.status})`}`);
          } catch {
            line(false, `Could not look up topic ${topic}`);
          }
        }
      } catch {
        line(false, "bootstrap-result.json is not valid JSON");
      }
    }
  }
}

console.log(failed ? "\nSome required checks failed." : "\nAll required checks passed.");
if (failed) process.exitCode = 1;

// Read-only endpoints for the /trading page. Nothing here signs, sends or swaps: swaps only happen in the backend
// epoch flow, behind the treasury guards.
//
//   GET /api/treasury/state  treasury balances (Mirror Node), guard values (env), SaucerSwap wiring, kill switch
//   GET /api/treasury/quote  live read-only SaucerSwap V1 router quote, HBAR -> SAUCE and SAUCE -> HBAR
//   GET /api/market/hbar     Kraken HBAR/USD 1-minute closes (the same source that grades predictions)
import type { Express } from "express";
import { parseAbi, type PublicClient } from "viem";
import { minuteCloses, predictionSource } from "./predictions.ts";
import { saucerswapFactory, saucerswapPath, saucerswapPool, saucerswapRouter, saucerswapRouterId } from "./saucerswap.ts";
import { treasuryDryRun } from "./treasury-policy.ts";

export const mirrorNode = "https://testnet.mirrornode.hedera.com";
export const whbarTokenId = "0.0.15058";
export const sauceTokenId = "0.0.1183558";
const sauceDecimals = 6;
const routerAbi = parseAbi(["function getAmountsOut(uint256 amountIn, address[] path) view returns (uint256[] amounts)"]);
const entityId = /^0\.0\.\d{1,12}$/;
const tinybar = /^\d{1,19}$/;

export function saucerswapWiring(env: NodeJS.ProcessEnv) {
  return {
    version: "SaucerSwap V1 (Hedera testnet)",
    router: { id: saucerswapRouterId, evm: saucerswapRouter },
    factory: { evm: saucerswapFactory },
    pool: { evm: saucerswapPool, pair: "WHBAR / SAUCE" },
    tokens: { whbar: { id: whbarTokenId, evm: saucerswapPath[0] }, sauce: { id: sauceTokenId, evm: saucerswapPath[1], decimals: sauceDecimals } },
    quoter: { contract: null, note: "SaucerSwap V1 has no Quoter contract; quotes use the router's read-only getAmountsOut." },
    functions: {
      quote: "getAmountsOut(uint256,address[])",
      buy: "swapExactETHForTokens(uint256 amountOutMin, address[] path [WHBAR, SAUCE], address to, uint256 deadline)",
      sell: null, sellNote: "No SAUCE -> HBAR path is wired: a SELL signal is recorded on HCS and no trade is made.",
    },
    auditTopic: env.CLADE_TREASURY_AUDIT_TOPIC && entityId.test(env.CLADE_TREASURY_AUDIT_TOPIC) ? env.CLADE_TREASURY_AUDIT_TOPIC : null,
  };
}

function envTinybar(env: NodeJS.ProcessEnv, name: string) {
  const value = env[name];
  return value && tinybar.test(value) ? value : null;
}

/** Guard values exactly as the treasury reads them. A missing value is reported as null, never guessed. */
export function treasuryGuards(env: NodeJS.ProcessEnv) {
  let dryRun: boolean | null;
  try { dryRun = treasuryDryRun(env.CLADE_TREASURY_DRY_RUN); } catch { dryRun = null; }
  return {
    maxNotionalTinybar: envTinybar(env, "CLADE_TREASURY_MAX_NOTIONAL_TINYBAR"),
    reserveTinybar: envTinybar(env, "CLADE_TREASURY_RESERVE_TINYBAR"),
    maxFeeTinybar: envTinybar(env, "CLADE_TREASURY_MAX_FEE_TINYBAR"),
    autoAmountTinybar: envTinybar(env, "CLADE_TREASURY_AUTO_AMOUNT_TINYBAR"),
    slippageBps: 100,
    dailySwapLimit: 3,
    tokenAllowlist: [whbarTokenId, sauceTokenId],
    dryRun,
    signalThreshold: env.CLADE_TREASURY_SIGNAL_THRESHOLD ?? "0.5",
  };
}

/** HBAR and SAUCE balances of the treasury account from Mirror Node. */
export async function treasuryBalances(account: string, get: typeof fetch = fetch) {
  if (!entityId.test(account)) throw new Error("Invalid treasury account");
  const response = await get(`${mirrorNode}/api/v1/accounts/${account}`, { redirect: "error", signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error("Mirror Node is unavailable");
  const data = await response.json() as { balance?: { balance?: number; timestamp?: string; tokens?: { token_id: string; balance: number }[] } };
  const hbar = data.balance?.balance;
  if (typeof hbar !== "number" || !Number.isSafeInteger(hbar) || hbar < 0) throw new Error("Invalid Mirror Node balance");
  const sauce = data.balance?.tokens?.find((token) => token.token_id === sauceTokenId)?.balance;
  return { hbarTinybar: String(hbar), sauceAtomic: typeof sauce === "number" && Number.isSafeInteger(sauce) ? String(sauce) : "0",
    sauceAssociated: sauce !== undefined, timestamp: data.balance?.timestamp ?? null };
}

/** Read-only router quotes for 1 HBAR -> SAUCE and 1 SAUCE -> HBAR. */
export async function saucerswapQuote(client: Pick<PublicClient, "readContract">) {
  const oneHbar = 100_000_000n; // WHBAR has 8 decimals: 1 HBAR in tinybar
  const oneSauce = 10n ** BigInt(sauceDecimals);
  const [buy, sell] = await Promise.all([
    client.readContract({ address: saucerswapRouter, abi: routerAbi, functionName: "getAmountsOut", args: [oneHbar, [...saucerswapPath]] }),
    client.readContract({ address: saucerswapRouter, abi: routerAbi, functionName: "getAmountsOut", args: [oneSauce, [saucerswapPath[1], saucerswapPath[0]]] }),
  ]);
  if (buy.length !== 2 || sell.length !== 2 || buy[0] !== oneHbar || sell[0] !== oneSauce || !buy[1] || !sell[1]) throw new Error("Invalid SaucerSwap quote");
  return {
    hbarToSauce: { inputTinybar: String(oneHbar), outputSauceAtomic: String(buy[1]), saucePerHbar: Number(buy[1]) / Number(oneSauce) },
    sauceToHbar: { inputSauceAtomic: String(oneSauce), outputTinybar: String(sell[1]), hbarPerSauce: Number(sell[1]) / 1e8 },
  };
}

/** The last `count` closed Kraken HBAR/USD minute candles, oldest first. */
export async function hbarCloses(now: number, count = 60, get: typeof fetch = fetch) {
  const closes = await minuteCloses(now, get);
  return [...closes].sort(([a], [b]) => a - b).slice(-count).map(([at, usd]) => ({ at, usd }));
}

export type AuditMessage = { sequence: number; consensusTimestamp: string; body: Record<string, unknown> & { event?: string } };

/** DECISION and TREASURY_SWAP events from the treasury audit topic (Mirror Node), newest first. */
export async function treasuryAuditMessages(topic: string, get: typeof fetch = fetch) {
  if (!entityId.test(topic)) throw new Error("Invalid audit topic");
  const response = await get(`${mirrorNode}/api/v1/topics/${topic}/messages?order=desc&limit=100`, { redirect: "error", signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error("Mirror Node is unavailable");
  const data = await response.json() as { messages?: { sequence_number: number; consensus_timestamp: string; message: string }[] };
  const messages: AuditMessage[] = [];
  for (const item of data.messages ?? []) {
    try {
      const body = JSON.parse(Buffer.from(item.message, "base64").toString("utf8")) as AuditMessage["body"];
      if (body && typeof body === "object" && (body.event === "DECISION" || body.event === "TREASURY_SWAP" || body.event === "ABSTAIN")) {
        messages.push({ sequence: item.sequence_number, consensusTimestamp: item.consensus_timestamp, body });
      }
    } catch { /* not a JSON audit message: skipped, never guessed */ }
  }
  return messages;
}

type Control = { status(): { ready: boolean; paused: boolean; sequence: number | null } } | undefined;

export function mountTreasuryReadApi(app: Express, options: {
  env: NodeJS.ProcessEnv; control: Control; client: () => Pick<PublicClient, "readContract">; get?: typeof fetch;
}) {
  const { env, control, get = fetch } = options;
  const cache = new Map<string, { at: number; value: unknown }>();
  async function cached(key: string, ttl: number, load: () => Promise<unknown>) {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < ttl) return hit.value;
    const value = await load();
    cache.set(key, { at: Date.now(), value });
    return value;
  }

  app.get("/api/treasury/state", async (_request, response) => {
    response.set("Cache-Control", "no-store");
    const account = env.CLADE_TREASURY_HEDERA_ACCOUNT ?? env.CLADE_TREASURY_ACCOUNT;
    const base = { account: account && entityId.test(account) ? account : null, guards: treasuryGuards(env), saucerswap: saucerswapWiring(env),
      killSwitch: control?.status() ?? null };
    const topic = base.saucerswap.auditTopic;
    const audit = topic ? await cached("audit", 15_000, () => treasuryAuditMessages(topic, get)).catch(() => null) : null;
    if (!base.account) return response.json({ ...base, audit, balances: null, error: "CLADE_TREASURY_HEDERA_ACCOUNT is not set" });
    try {
      response.json({ ...base, audit, balances: await cached("balances", 15_000, () => treasuryBalances(base.account!, get)) });
    } catch {
      response.json({ ...base, audit, balances: null, error: "Could not read treasury balances from Mirror Node" });
    }
  });

  app.get("/api/treasury/quote", async (_request, response) => {
    response.set("Cache-Control", "no-store");
    try {
      const quote = await cached("quote", 15_000, async () => ({ ...await saucerswapQuote(options.client()), quotedAt: new Date().toISOString() }));
      response.json({ source: "SaucerSwap V1 router getAmountsOut (read-only eth_call)", router: saucerswapRouterId, ...quote as object });
    } catch {
      response.status(502).json({ error: "The SaucerSwap router quote failed", router: saucerswapRouterId });
    }
  });

  app.get("/api/market/hbar", async (_request, response) => {
    response.set("Cache-Control", "no-store");
    try {
      const closes = await cached("kraken", 20_000, () => hbarCloses(Math.floor(Date.now() / 1000), 60, get));
      response.json({ source: predictionSource, interval: "1m", closes });
    } catch {
      response.status(502).json({ error: "Kraken HBAR/USD is unavailable" });
    }
  });
}

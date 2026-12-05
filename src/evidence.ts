// `pnpm evidence [setup-dir] [--url http://127.0.0.1:4021]`
// Builds docs/EVIDENCE.md from the RUNNING service and Hedera testnet Mirror Node.
// Read-only: it never signs, never reads key files, and prints public IDs only.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { FleetSnapshot, LedgerEntry, LedgerSnapshot } from "./contracts.ts";
import { dropEmptyEnv } from "./env-report.ts";
import { readJsonFile } from "./json-file.ts";
import { isEntityId } from "./token-report.ts";

dropEmptyEnv();

const mirror = "https://testnet.mirrornode.hedera.com/api/v1";

export type Book = { label: string; account: string | null; snapshot: LedgerSnapshot };
export type TransferCheck = { result: string; deltas: Record<string, string> } | null;
export type MessageCheck = { sequence: string; text: string } | null;
export type EpochCheck = { epoch: number; sha256: string; published: string | null; matches: boolean | null } | null;

export type EvidenceData = {
  generatedAt: string;
  service: string;
  setup: { payer?: string; quant?: string; forge?: string; topic?: string } | null;
  health: unknown;
  books: Book[];
  transfers: Record<string, TransferCheck>;
  messages: Record<string, MessageCheck>;
  fleet: FleetSnapshot | null;
  epoch: EpochCheck;
};

function tinybar(value: string | bigint) {
  const amount = BigInt(value);
  const sign = amount < 0n ? "-" : "";
  const abs = amount < 0n ? -amount : amount;
  const fraction = String(abs % 100_000_000n).padStart(8, "0").replace(/0+$/, "");
  return `${sign}${abs / 100_000_000n}${fraction ? `.${fraction}` : ""} HBAR`;
}

const hashscanTx = (timestamp: string) => `https://hashscan.io/testnet/transaction/${timestamp}`;
const mirrorTx = (tx: string) => `${mirror}/transactions/${tx}`;
const mirrorMessage = (topic: string, sequence: string) => `${mirror}/topics/${topic}/messages/${sequence}`;
const hashscanAccount = (id: string) => `https://hashscan.io/testnet/account/${id}`;
const hashscanTopic = (id: string) => `https://hashscan.io/testnet/topic/${id}`;

export function renderEvidence(data: EvidenceData): string {
  const out: string[] = [];
  out.push("# Clade evidence", "");
  out.push(`Generated ${data.generatedAt} by \`pnpm evidence\` from ${data.service} and Hedera testnet Mirror Node.`);
  out.push("Public account, topic and transaction IDs only. No keys. Every row links to an independently checkable record.", "");

  if (data.setup) {
    out.push("## Testnet setup", "", "| Role | ID |", "| --- | --- |");
    for (const [role, id] of Object.entries(data.setup)) {
      if (!id) continue;
      out.push(`| ${role} | [${id}](${role === "topic" ? hashscanTopic(id) : hashscanAccount(id)}) |`);
    }
    out.push("");
  }

  out.push("## Service health", "", "```json", JSON.stringify(data.health, null, 2), "```", "");

  for (const book of data.books) {
    const { snapshot } = book;
    out.push(`## Book: ${book.label}${book.account ? ` (${book.account})` : ""}`, "");
    out.push(`- External revenue (verified, independent buyers): **${tinybar(snapshot.externalRevenueTinybar)}**`);
    out.push(`- External input cost: ${tinybar(snapshot.externalCostTinybar)}`);
    out.push(`- Unclassified input cost: ${tinybar(snapshot.unclassifiedCostTinybar)}`, "");
    if (!snapshot.entries.length) {
      out.push("No settlements recorded.", "");
      continue;
    }
    out.push("| Transaction | Kind | Amount | Class | Mirror Node | Transfer check | HCS |", "| --- | --- | --- | --- | --- | --- | --- |");
    for (const entry of snapshot.entries) out.push(row(entry, data));
    out.push("");
  }

  out.push("## Fleet", "");
  const decision = data.fleet?.decision;
  if (!decision) {
    out.push("The selector has not recorded an epoch yet.", "");
  } else {
    out.push(`Epoch ${decision.epoch}: [decision JSON](${data.service}/api/fleet/epochs/${decision.epoch})`, "");
    out.push("| Agent | Account | Action | Next quote | External revenue | Costs | Balance | Reason |", "| --- | --- | --- | --- | --- | --- | --- | --- |");
    for (const agent of decision.accounts) {
      out.push(`| ${agent.label} | ${agent.account} | ${agent.action} | ${tinybar(agent.nextPriceTinybar)} | ${tinybar(agent.revenueTinybar)} | ${tinybar(agent.costTinybar)} | ${tinybar(agent.balanceTinybar)} | ${agent.reason} |`);
    }
    out.push("");
    if (data.epoch) {
      out.push(`- SHA-256 of the saved decision bytes: \`${data.epoch.sha256}\``);
      out.push(data.epoch.published === null
        ? "- Epoch commitment not yet published to HCS."
        : `- HCS \`decisionSha256\`: \`${data.epoch.published}\` → ${data.epoch.matches ? "**matches**" : "**DOES NOT MATCH**"}`);
      const publication = data.fleet?.epochPublication;
      if (publication) out.push(`- [HCS message #${publication.sequence}](${mirrorMessage(publication.topic, publication.sequence)})`);
      out.push("");
    }
  }
  for (const birth of data.fleet?.births ?? []) {
    out.push(`- Birth: ${birth.label} from ${birth.parent}, seed ${tinybar(birth.seedTinybar)}, ${birth.consensusTimestamp ? `[${birth.account}](${hashscanTx(birth.consensusTimestamp)})` : "pending"}`);
  }
  for (const retirement of data.fleet?.retirements ?? []) {
    out.push(`- Retirement: ${retirement.label} (${retirement.account}), swept ${tinybar(retirement.sweptTinybar)} to ${retirement.treasury}, [${retirement.transaction}](${hashscanTx(retirement.consensusTimestamp)})`);
  }
  return `${out.join("\n").trimEnd()}\n`;
}

function row(entry: LedgerEntry, data: EvidenceData) {
  const transfer = data.transfers[entry.transaction];
  const link = entry.consensusTimestamp ? `[${entry.transaction}](${hashscanTx(entry.consensusTimestamp)})` : `${entry.transaction} (pending)`;
  const mirrorCell = transfer ? `[${transfer.result}](${mirrorTx(entry.transaction)})` : `[not found](${mirrorTx(entry.transaction)})`;
  const check = transfer
    ? `${entry.from} ${tinybar(transfer.deltas[entry.from] ?? "0")}, ${entry.to} ${tinybar(transfer.deltas[entry.to] ?? "0")}`
    : "—";
  const publication = entry.publication;
  const message = publication ? data.messages[`${publication.topic}/${publication.sequence}`] : null;
  const hcs = publication ? `[#${publication.sequence}](${mirrorMessage(publication.topic, publication.sequence)})${message ? " ✓ decoded" : ""}` : "—";
  return `| ${link} | ${entry.kind} | ${tinybar(entry.amountTinybar)} | ${entry.classification} | ${mirrorCell} | ${check} | ${hcs} |`;
}

async function getJson(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) return undefined;
  return response.json();
}

async function collect(): Promise<EvidenceData> {
  const args = process.argv.slice(2);
  const urlIndex = args.indexOf("--url");
  const service = (urlIndex >= 0 ? args[urlIndex + 1] : undefined) ?? `http://127.0.0.1:${process.env.CLADE_REHEARSAL_PORT ?? process.env.PORT ?? "4021"}`;
  const setupDir = args.find((item, index) => !item.startsWith("--") && (urlIndex < 0 || index !== urlIndex + 1));

  let setup: EvidenceData["setup"] = null;
  if (setupDir) {
    const result = join(setupDir, "bootstrap-result.json");
    if (!existsSync(result)) throw new Error(`${result} not found`);
    const body = await readJsonFile(result) as { payer?: string; quant?: { id?: string }; forge?: { id?: string }; ledgerTopic?: string };
    setup = { payer: body.payer, quant: body.quant?.id, forge: body.forge?.id, topic: body.ledgerTopic };
    for (const id of Object.values(setup)) if (id !== undefined && !isEntityId(id)) throw new Error("bootstrap-result.json has an invalid ID");
  }

  const health = await getJson(`${service}/health`).catch(() => undefined);
  if (!health) throw new Error(`The service at ${service} is not answering. Start pnpm rehearsal (or pnpm start) first.`);
  const books = (await getJson(`${service}/api/books`).catch(() => undefined))?.books as Book[] | undefined
    ?? [{ label: "ledger", account: null, snapshot: await getJson(`${service}/api/ledger`) as LedgerSnapshot }];
  const fleet = await getJson(`${service}/api/fleet`).catch(() => undefined) as FleetSnapshot | undefined ?? null;

  const transfers: EvidenceData["transfers"] = {};
  const messages: EvidenceData["messages"] = {};
  for (const entry of books.flatMap(({ snapshot }) => snapshot?.entries ?? [])) {
    if (!(entry.transaction in transfers)) {
      const body = await getJson(mirrorTx(entry.transaction)).catch(() => undefined);
      const item = body?.transactions?.find((row: { transaction_id: string; nonce: number }) => row.transaction_id === entry.transaction && row.nonce === 0);
      const deltas: Record<string, string> = {};
      for (const transfer of item?.transfers ?? []) deltas[transfer.account] = String(BigInt(deltas[transfer.account] ?? "0") + BigInt(transfer.amount));
      transfers[entry.transaction] = item ? { result: item.result, deltas } : null;
    }
    if (entry.publication) {
      const key = `${entry.publication.topic}/${entry.publication.sequence}`;
      const body = await getJson(mirrorMessage(entry.publication.topic, entry.publication.sequence)).catch(() => undefined);
      messages[key] = body?.message ? { sequence: entry.publication.sequence, text: Buffer.from(body.message, "base64").toString("utf8") } : null;
    }
  }

  let epoch: EpochCheck = null;
  const decision = fleet?.decision;
  if (decision) {
    const response = await fetch(`${service}/api/fleet/epochs/${decision.epoch}`, { signal: AbortSignal.timeout(8000) });
    const sha256 = createHash("sha256").update(Buffer.from(await response.arrayBuffer())).digest("hex");
    let published: string | null = null;
    const publication = fleet.epochPublication;
    if (publication) {
      const body = await getJson(mirrorMessage(publication.topic, publication.sequence)).catch(() => undefined);
      try {
        published = JSON.parse(Buffer.from(body?.message ?? "", "base64").toString("utf8")).decisionSha256 ?? null;
      } catch {
        published = null;
      }
    }
    epoch = { epoch: decision.epoch, sha256, published, matches: published === null ? null : published.toLowerCase() === sha256 };
  }

  return { generatedAt: new Date().toISOString(), service, setup, health, books, transfers, messages, fleet, epoch };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    const data = await collect();
    const docs = fileURLToPath(new URL("../docs/", import.meta.url));
    mkdirSync(docs, { recursive: true });
    const path = join(docs, "EVIDENCE.md");
    writeFileSync(path, renderEvidence(data));
    const entries = data.books.reduce((sum, { snapshot }) => sum + (snapshot?.entries.length ?? 0), 0);
    console.log(`Wrote ${path}: ${data.books.length} book(s), ${entries} settlement(s), epoch ${data.fleet?.decision?.epoch ?? "none"}`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Could not build the evidence report");
    process.exitCode = 1;
  }
}

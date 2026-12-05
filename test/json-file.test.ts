import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { parseJsonText, readJsonFile } from "../src/json-file.ts";

test("setup JSON files load with or without a UTF-8 byte-order mark", async () => {
  const directory = mkdtempSync(join(tmpdir(), "clade-json-"));
  try {
    const body = { network: "testnet", payer: "0.0.10", quant: { id: "0.0.11" } };
    const withBom = join(directory, "bom.json");
    writeFileSync(withBom, `\uFEFF${JSON.stringify(body)}\r\n`, "utf8");
    assert.deepEqual(await readJsonFile(withBom), body);
    assert.deepEqual(parseJsonText(JSON.stringify(body)), body);
    assert.throws(() => JSON.parse(`\uFEFF${JSON.stringify(body)}`));
    assert.throws(() => parseJsonText("not json"));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { featureReport, formatFeatureReport } from "../src/env-report.ts";

test("feature report lists missing settings by name", () => {
  const rows = featureReport({ CLADE_PAY_TO: "0.0.1234", CLADE_FORGE_URL: "http://127.0.0.1:4022/a/forge/assess" });
  const byName = new Map(rows.map((row) => [row.feature, row]));
  assert.equal(byName.get("x402 payments")?.on, true);
  assert.deepEqual(byName.get("x402 payments")?.missing, []);
  const paid = byName.get("Paid decisions");
  assert.equal(paid?.on, false);
  assert.ok(paid?.missing.includes("CLADE_QUANT_PRIVATE_KEY"));
  assert.ok(!paid?.missing.includes("CLADE_FORGE_URL"));
  assert.deepEqual(byName.get("HCS links")?.missing, ["CLADE_HCS_TOPIC"]);
  assert.equal(featureReport({}).every(({ on }) => !on), true);
});

test("feature report never prints a secret value", () => {
  const secrets = {
    CLADE_QUANT_PRIVATE_KEY: "302e020100300506032b657004220420deadbeefsecret",
    CLADE_LLM_API_KEY: "gsk_supersecretvalue",
    CLADE_HCS_OPERATOR_KEY: "0xabcdefsecretkey",
  };
  const output = [
    ...formatFeatureReport(featureReport({ ...secrets, CLADE_PAY_TO: "0.0.1234" })),
    JSON.stringify(featureReport({ ...secrets, CLADE_PAY_TO: "0.0.1234" })),
  ].join("\n");
  for (const value of Object.values(secrets)) assert.ok(!output.includes(value));
  assert.match(output, /Paid decisions \.+ OFF \(missing CLADE_FORGE_URL/);
});

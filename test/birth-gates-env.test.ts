import assert from "node:assert/strict";
import { test } from "node:test";
import { birthGatesFromEnv } from "../src/selector.ts";

test("birth gates parse whole numbers from env (regression: the epoch selector must not throw on the testnet values)", () => {
  assert.deepEqual(birthGatesFromEnv({ CLADE_BIRTH_MIN_EXTERNAL_PAYERS: "2", CLADE_BIRTH_MIN_GRADED_PREDICTIONS: "3" } as NodeJS.ProcessEnv),
    { minExternalPayers: 2, minGradedPredictions: 3 });
  assert.deepEqual(birthGatesFromEnv({} as NodeJS.ProcessEnv), { minExternalPayers: 0, minGradedPredictions: 0 });
  assert.throws(() => birthGatesFromEnv({ CLADE_BIRTH_MIN_EXTERNAL_PAYERS: "two" } as NodeJS.ProcessEnv), /whole number/);
  assert.throws(() => birthGatesFromEnv({ CLADE_BIRTH_MIN_GRADED_PREDICTIONS: "-1" } as NodeJS.ProcessEnv), /whole number/);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { repeatUntilDone } from "../src/repeat.ts";

test("--all publishes until nothing is waiting, with a cap, and stops on the first error", async () => {
  let waiting = 3;
  assert.equal(await repeatUntilDone(async () => waiting-- > 0), 3);
  assert.equal(await repeatUntilDone(async () => true, 5), 5);
  let calls = 0;
  await assert.rejects(repeatUntilDone(async () => {
    calls += 1;
    if (calls === 2) throw new Error("fee too high");
    return true;
  }), /fee too high/);
  assert.equal(calls, 2);
});

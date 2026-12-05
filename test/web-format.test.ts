import assert from "node:assert/strict";
import { test } from "node:test";
import { hbar } from "../apps/web/app/components/api.ts";

test("hbar formats tinybar strings without floating point", () => {
  assert.equal(hbar("0"), "0 HBAR");
  assert.equal(hbar("5000000"), "0.05 HBAR");
  assert.equal(hbar("100000000"), "1 HBAR");
  assert.equal(hbar("123456789"), "1.23456789 HBAR");
});

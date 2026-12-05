import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

const page = new URL("../apps/web/out/index.html", import.meta.url);

test("built dashboard loads nothing cross-origin and has no inline style attributes", { skip: !existsSync(page) && "run pnpm build first" }, () => {
  const html = readFileSync(page, "utf8");
  assert.doesNotMatch(html, /<script[^>]+src=["']https?:\/\//i, "no external scripts (CSP: script-src 'self')");
  assert.doesNotMatch(html, /<link[^>]+href=["']https?:\/\/[^"']*["'][^>]*rel=["']stylesheet|<link[^>]+rel=["']stylesheet["'][^>]+href=["']https?:\/\//i,
    "no external stylesheets (CSP: default-src 'self')");
  assert.doesNotMatch(html, /\sstyle="/i, "no inline style attributes (blocked by CSP)");
});

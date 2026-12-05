import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import { createCladeService } from "../src/app.ts";

test("paid routes allow 20 requests per minute, then answer 429 with Retry-After", async () => {
  const service = await createCladeService({ CLADE_LEDGER_PATH: ":memory:" });
  const server = service.app.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const { port } = server.address() as { port: number };
    const url = `http://127.0.0.1:${port}/a/quant/tokens/not-a-token`;
    for (let call = 1; call <= 20; call += 1) assert.equal((await fetch(url)).status, 400);
    const limited = await fetch(url);
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers.get("retry-after")) >= 1);
    assert.match((await limited.json()).error, /Too many requests/);
    const health = await fetch(`http://127.0.0.1:${port}/health`);
    assert.equal(health.status, 200);
    assert.deepEqual((({ payments, hcsLinks, genealogyLinks }) => ({ payments, hcsLinks, genealogyLinks }))(await health.clone().json()), { payments: "disabled", hcsLinks: false, genealogyLinks: false });
    assert.equal(health.headers.get("referrer-policy"), "no-referrer");
    assert.equal(health.headers.get("cross-origin-opener-policy"), "same-origin");
    assert.equal(health.headers.get("strict-transport-security"), null);
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/ledger`)).status, 200);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    service.close();
  }
});

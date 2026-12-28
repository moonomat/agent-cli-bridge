import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type RequestListener } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createBridgeApp } from "../src/app.js";
import { isBridge, tokenBanner } from "../src/startup.js";

const bridge = (token: string | null) => createBridgeApp({
  token, origins: [], heartbeatMs: 15_000, maxBodyBytes: 1024,
  scratchDir: join(tmpdir(), "agent-cli-bridge-test-scratch"),
});
const other = (handler: RequestListener) => createServer(handler);

async function probe(server: ReturnType<typeof createServer>): Promise<boolean> {
  await new Promise<void>((res) => server.listen(0, "127.0.0.1", res));
  try {
    return await isBridge(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  } finally {
    server.close();
  }
}

test("isBridge recognizes a running bridge without knowing its token", async () => {
  assert.equal(await probe(bridge("some-token")), true);
  assert.equal(await probe(bridge(null)), true);
});

test("isBridge rejects other servers and a dead port", async () => {
  assert.equal(await probe(other((_req, res) => { res.end("hello"); })), false);
  assert.equal(await probe(other((_req, res) => { res.writeHead(401); res.end("nope"); })), false);
  assert.equal(await isBridge("http://127.0.0.1:1"), false);
});

test("tokenBanner puts the token on a line of its own, plain without color", () => {
  const lines = tokenBanner("abcd-efgh", false).split("\n");
  assert.ok(lines.some((l) => l.trim() === "abcd-efgh"));
  assert.ok(!lines.join("").includes("\x1b"));
});

/**
 * agent-cli-bridge entry point: resolve options, probe the agent CLIs (claude,
 * codex), start the loopback HTTP/SSE server and print the pairing token.
 *
 * The bridge deliberately binds 127.0.0.1 only — there is no flag to bind a
 * non-loopback interface. Remote access goes through a tunnel (see README.md).
 */
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { resolveOptions } from "./config.js";
import { createBridgeApp } from "./app.js";
import { isBridge, tokenBanner } from "./startup.js";
import { probeEngines, probeEnginesCached, killAllProcesses } from "./bridge/process-manager.js";

const HOST = "127.0.0.1";
const opts = resolveOptions();
const SCRATCH_DIR = join(tmpdir(), "agent-cli-bridge-scratch");
mkdirSync(SCRATCH_DIR, { recursive: true });

// Which agent CLIs can this bridge drive? One is enough to run; each engine's
// status is reported in /health so clients enable only the usable model
// families. Auth warnings are best-effort — the definitive error surfaces (as
// a readable chat turn) on first use.
const engines = probeEngines();
if (engines.claude === "missing" && engines.codex === "missing") {
  console.error(
    "[agent-cli-bridge] No agent CLI found. Install at least one, sign in, then start the bridge again:\n" +
      "  Claude Code: https://code.claude.com/docs/en/setup  (then run `claude` once to sign in)\n" +
      "  Codex:       https://github.com/openai/codex        (then run `codex login`)",
  );
  process.exit(1);
}
if (engines.claude === "unauthenticated") console.warn("[agent-cli-bridge] Claude CLI found but not authenticated — run `claude` once in a terminal.");
if (engines.codex === "unauthenticated") console.warn("[agent-cli-bridge] codex CLI found but not authenticated — run `codex login` in a terminal.");
if (engines.claude === "missing") console.warn("[agent-cli-bridge] Claude CLI not found — Claude models disabled.");
if (engines.codex === "missing") console.warn("[agent-cli-bridge] codex CLI not found — Codex models disabled.");

const server = createBridgeApp({
  token: opts.token,
  origins: opts.origins,
  heartbeatMs: opts.heartbeatMs,
  maxBodyBytes: opts.maxBodyBytes,
  scratchDir: SCRATCH_DIR,
  // Live (cached) probe: a CLI signed in after startup shows up in /health
  // on the client's next connection check, without a bridge restart.
  engines: () => probeEnginesCached(),
});

process.on("exit", killAllProcesses);
process.on("SIGINT", () => { killAllProcesses(); process.exit(0); });
process.on("SIGTERM", () => { killAllProcesses(); process.exit(0); });

server.on("error", (err: NodeJS.ErrnoException) => { void onServerError(err); });

async function onServerError(err: NodeJS.ErrnoException): Promise<void> {
  if (err.code !== "EADDRINUSE") throw err;
  if (await isBridge(`http://${HOST}:${opts.port}`)) {
    console.error(`[agent-cli-bridge] Already running on http://${HOST}:${opts.port} — its pairing token is in the terminal that started it.`);
    console.error("[agent-cli-bridge] To restart or update it, stop that one first (Ctrl+C there), then run this again.");
  } else {
    console.error(`[agent-cli-bridge] Port ${opts.port} is used by another program. Pick a different one, e.g. --port ${opts.port === 8788 ? 8789 : 8788}, and set the same port in your app's bridge settings.`);
  }
  process.exit(1);
}

server.listen(opts.port, HOST, () => {
  console.log(`[agent-cli-bridge] listening on http://${HOST}:${opts.port}`);
  console.log(`[agent-cli-bridge] engines: claude=${engines.claude} codex=${engines.codex}`);
  if (opts.token === null) {
    console.warn("[agent-cli-bridge] WARNING: --no-token — no auth; ANY web page you visit can drive your subscriptions while this runs.");
  } else if (!opts.tokenGenerated) {
    console.log("[agent-cli-bridge] Using the configured pairing token.");
  }
  if (opts.origins.length > 0) console.log(`[agent-cli-bridge] Allowed origins: ${opts.origins.join(", ")}`);
  // Last, so that nothing buries it.
  if (opts.token !== null && opts.tokenGenerated) {
    console.log(tokenBanner(opts.token, process.stdout.isTTY === true && !process.env.NO_COLOR));
  }
});

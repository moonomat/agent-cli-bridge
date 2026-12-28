/** What the entry point prints and checks around listen(). */

/**
 * The pairing token on a line of its own, without a box around it, so that
 * selecting the whole line (triple click) copies just the token.
 */
export function tokenBanner(token: string, color: boolean): string {
  const bold = (s: string) => (color ? `\x1b[1m${s}\x1b[0m` : s);
  const highlight = (s: string) => (color ? `\x1b[1;32m${s}\x1b[0m` : s);
  return [
    "",
    bold("  Copy this pairing token into your app's bridge settings:"),
    "",
    highlight(`      ${token}`),
    "",
    "  Keep this window open. Press Ctrl+C to stop the bridge.",
    "",
  ].join("\n");
}

/** Is the server at this base URL an agent-cli-bridge? We don't know its token,
 *  so its 401 text identifies it (/health answers only with --no-token). */
export async function isBridge(baseUrl: string): Promise<boolean> {
  try {
    const res = await fetch(`${baseUrl}/health`, { signal: AbortSignal.timeout(2000) });
    const body = await res.text();
    return res.status === 401
      ? body.includes("the token the bridge printed at startup")
      : body.includes('"service":"agent-cli-bridge"');
  } catch {
    return false;
  }
}

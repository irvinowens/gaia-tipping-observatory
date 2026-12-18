#!/usr/bin/env node
/**
 * gaia-tipping-mcp — Zero-dependency stdio-to-Streamable-HTTP MCP bridge.
 *
 * Lets any stdio MCP client (Claude Desktop, Cursor, Windsurf, Antigravity, Gemini CLI)
 * connect directly to the hosted GAIA Tipping Observatory MCP endpoint.
 *
 * Usage:
 *   GAIA_MCP_URL="https://<your-cloud-run-url>/mcp" npx gaia-tipping-mcp
 */

import readline from 'node:readline';

const MCP_URL = process.env.GAIA_MCP_URL || 'http://localhost:8080/mcp';

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });

rl.on('line', async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let req;
  try {
    req = JSON.parse(trimmed);
  } catch {
    return;
  }

  try {
    const res = await fetch(MCP_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(req),
    });
    if (res.status === 202 || res.status === 204) return;
    const text = await res.text();
    if (text.trim()) process.stdout.write(`${text.trim()}\n`);
  } catch (err) {
    if (req.id !== undefined && req.id !== null) {
      process.stdout.write(
        `${JSON.stringify({
          jsonrpc: '2.0',
          id: req.id,
          error: { code: -32000, message: `Upstream GAIA MCP error: ${err instanceof Error ? err.message : String(err)}` },
        })}\n`
      );
    }
  }
});

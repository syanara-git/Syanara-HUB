# MCP Configurations

Store MCP server templates and manifests here.
**Never commit real API keys, tokens, database passwords, or `.env` files.**

## Included Template
- [mcp-servers.template.json](./mcp-servers.template.json) — local runtime MCP template covering:
  1. **PostgreSQL** (`@modelcontextprotocol/server-postgres`) — DB schema & query inspector
  2. **Chrome DevTools** (`chrome-devtools-mcp`) — Browser debugging, console, network, screenshots
  3. **Context7** (`@upstash/context7-mcp`) — Up-to-date library/framework docs lookup
  4. **Google Stitch** (`@google/stitch-mcp`) — Design tooling (optional; requires API key)

## How to Use
1. Copy `mcp-servers.template.json` to your local runtime config (or import into Multica / AI coding CLI).
2. Replace `CHANGE_ME` values with your local `.env` / read-only DB credentials.
3. Verify each server connects cleanly before assigning issues to agents.

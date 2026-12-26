# agency-agent-ops

Agent-as-Code backup & zero-cost self-host fallback repository for the Multica AI workspace.

## Structure

- `agents/` — Agent definitions, prompts, and role specs
- `skills/` — Reusable agent skills & workflows
- `mcp/` — MCP server configurations (no secrets committed!)
- `library/` — Role/job-based repository (`frontend/`, `backend/`, `devops/`, `cybersecurity/`, `qa/`, `report/`, `mcp/`, plus custom roles)
- `hub/` — Local web UI + zero-dependency Node API to upload, create, edit, rename, delete, preview, copy, download, and export `.md`/`.json` files directly inside this repo
- `self-host-fallback/` — Docker Compose fallback stack with Tailscale-only port binding

## Agent Ops Hub (Skills & MCP Repo UI)
```powershell
cd hub
npm install
npm start
```
Open `http://localhost:4177` (or `http://<tailscale-ip>:4177` from your co-founder's laptop).

## Quick Start Checklist (P1)

### 1. Multica Cloud Free Tier
- Create workspace on [multica.ai](https://multica.ai) (Free tier: up to 2 members, unlimited agents/runtimes/skills)
- Invite Co-Founder
- Install Multica Desktop (or CLI) on both laptops and register runtimes:
  - Laptop A: `runtime-laptop-a`
  - Laptop B: `runtime-laptop-b`

### 2. Tailscale Networking (2 Separate Accounts)
1. Install Tailscale on both laptops and sign in with each account.
2. Check your Tailscale IP:
   ```powershell
   tailscale ip -4
   ```
3. In the Tailscale Admin Console → **Machines** → share Laptop A with Co-Founder's account (and vice versa).
4. Verify connectivity:
   ```powershell
   tailscale ping <peer-hostname-or-ip>
   ```

### 3. Dev Server Binding & Cross-Laptop Preview
Bind local dev servers to `0.0.0.0` (or the Tailscale IP) so your peer laptop can reach them over Tailscale:
- Vite: `npm run dev -- --host 0.0.0.0`
- Next.js: `npm run dev -- -H 0.0.0.0`
- FastAPI / Uvicorn: `uvicorn main:app --host 0.0.0.0 --port 8000`
- Configure backend CORS `allow_origins` to include the peer laptop's `http://<tailscale-ip>:<fe-port>`.

### 4. Self-Host Fallback (When Needed)
See `self-host-fallback/README.md` for starting the Tailscale-bound Docker Compose stack.

### 5. Temporary Client Demos (VS Code Dev Tunnels / Cloudflare Quick Tunnel)
- **VS Code Dev Tunnels** (already installed with VS Code):
  ```powershell
  code tunnel
  ```
- **Cloudflare Quick Tunnel** (if `cloudflared` is installed later via `winget install Cloudflare.cloudflared`):
  ```powershell
  cloudflared tunnel --url http://localhost:3000
  ```

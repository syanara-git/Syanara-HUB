# Self-Host Fallback (Tailscale-Only Binding)

This Docker Compose configuration runs Multica (PostgreSQL + Backend + Frontend) **bound exclusively to your Tailscale IPv4 address** so the services are never exposed to the public internet or local LAN.

## Setup

1. Copy `.env.example` to `.env`:
   ```powershell
   Copy-Item .env.example .env
   ```
2. Find your Tailscale IPv4 address:
   ```powershell
   tailscale ip -4
   ```
3. Edit `.env` and fill in:
   - `TAILSCALE_IP` (e.g. `100.x.y.z`)
   - `POSTGRES_PASSWORD` (strong random string)
   - `JWT_SECRET` (strong random string)
   - `FRONTEND_URL` & `NEXT_PUBLIC_API_URL` matching `http://<TAILSCALE_IP>:3000` and `http://<TAILSCALE_IP>:8080`
4. Start the stack (requires Docker Desktop):
   ```powershell
   docker compose up -d
   ```
5. Connect your local daemon (`multica setup self-host`) to `http://<TAILSCALE_IP>:8080`.

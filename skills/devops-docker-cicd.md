# Skill: DevOps, Docker, CI/CD & Deployment

## Environments
- **Local Dev**: Zero-cost laptop runtimes connected via **Tailscale** (`100.x.y.z`).
- **Temporary Client Demo**: VS Code Dev Tunnels (`code tunnel`) or Cloudflare Quick Tunnel.
- **Staging / Production**: Vercel / Cloudflare Pages (FE) + Railway / Render / Self-hosted VPS (BE/DB).

## Docker Conventions
- Use multi-stage builds and slim/alpine base images.
- Pin major/minor image tags (avoid unpinned `:latest` in production).
- Run containers as non-root user whenever supported.
- Always include `.dockerignore` (exclude `.git`, `node_modules`, `.env`, `dist`).
- Include `healthcheck` for every stateful service and API container.
- In self-host fallback mode, bind host ports **only** to `${TAILSCALE_IP}`, never `0.0.0.0`.
- Configure Docker log rotation (`max-size: "10m"`, `max-file: "3"`).

## CI/CD Pipeline Baseline (GitHub Actions)
Every PR to `main` runs:
1. Install dependencies (locked via lockfile: `pnpm-lock.yaml` / `package-lock.json` / `go.sum`).
2. Lint & typecheck.
3. Unit tests.
4. Production build verification.

Deploy only after human PR review approval and green CI checks.

## Secrets & Operations
- Store secrets exclusively in platform secret managers / GitHub Secrets / untracked `.env`.
- Maintain `.env.example` with every required key and placeholder value.
- VPS hardening checklist (Stage 3): SSH key-only login, UFW firewall (80/443 + Tailscale), Caddy Auto-SSL, 4 GB swap, automated off-site `pg_dump`.

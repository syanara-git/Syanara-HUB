# Skill: Backend & API Standards

## Stack Default
- **Runtimes**: Go (`chi` / `echo` / `fiber`) or Node.js/TypeScript (`Hono` / `Fastify` / Next.js Route Handlers)
- **API Style**: RESTful JSON (consistent envelope), OpenAPI documented where applicable
- **Validation**: Zod (TS) or `go-playground/validator` (Go) at the request boundary
- **Auth**: Stateless JWT / HTTP-only secure cookies / Supabase Auth — never trust client-sent `user_id` or `role`

## Route & Response Conventions
- Resource plural nouns: `/api/v1/clients`, `/api/v1/projects/:id`.
- Standard JSON success envelope:
  ```json
  { "data": {}, "meta": { "page": 1, "limit": 20, "total": 100 } }
  ```
- Standard JSON error envelope:
  ```json
  { "error": { "code": "VALIDATION_ERROR", "message": "Human-readable message", "details": [] } }
  ```
- Use accurate HTTP status codes (`200`, `201`, `204`, `400`, `401`, `403`, `404`, `409`, `422`, `429`, `500`).

## Security & Reliability
- Explicit CORS allowlist driven by `CORS_ORIGINS` env var (never `*` with credentials).
- Always include Tailscale peer origin in local `.env` for cross-laptop FE ↔ BE preview.
- Never log passwords, tokens, API keys, or PII.
- Enforce rate limiting on auth, contact, and public mutation endpoints.
- Parameterized queries only — never string-interpolate SQL.
- Return structured JSON logs with `request_id`, `method`, `path`, `status`, `latency_ms`.

## Layering Pattern
- `handler` (HTTP parse/validate/respond) → `service` (business logic) → `repository` (DB queries).
- Expose `GET /healthz` (liveness) and `GET /readyz` (DB connectivity) endpoints.
- Bind server to `0.0.0.0:<PORT>` in dev/container mode.

## Definition of Done (BE)
- All input validation and error paths handled cleanly.
- Unit/integration tests cover core business logic and auth boundaries.
- Zero hardcoded secrets; `.env.example` updated when adding env vars.

# Skill: Cybersecurity Baseline Checklist

## Scope
Use this checklist during architecture review, pre-release audits, and PR reviews for client projects.

## Mandatory Checks
- **Secrets & Env**: No hardcoded API keys, tokens, DB URLs, or private keys in Git or client bundles.
- **Auth & RBAC**: Verify authentication middleware and authorization checks on every protected route (prevent IDOR / broken access control).
- **Input Validation**: Validate and sanitize all request bodies, query params, and file uploads (extension + size + MIME type).
- **Injection Protection**: Use parameterized queries / ORM bindings; avoid raw string concatenation in SQL or shell commands.
- **Headers & CORS**: Configure strict `CORS allow_origins` in production, HTTPS-only cookies (`HttpOnly`, `Secure`, `SameSite`), and CSP/security headers.
- **Dependencies**: Run `npm audit` / vulnerability checks before production deployment.

## Client Handover Rules
- Rotate temporary staging credentials before final handover.
- Store client production `.env` secrets outside shared repos and chat logs.

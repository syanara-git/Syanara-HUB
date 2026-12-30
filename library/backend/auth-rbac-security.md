---
name: auth-rbac-security
description: Authentication, RBAC middleware, session security, and anti-IDOR rules for Node.js, Go, and Supabase backends.
---

# Skill: Auth, RBAC & Session Security

## When to Use
Use whenever implementing login/signup, JWT or cookie sessions, protected API routes, role-based access control (RBAC), or multi-user ownership checks.

## Related Skills
- [[backend-api-standards]]
- [[supabase-rls-patterns]]
- [[security-baseline-checklist]]

## Stack Default
- **Auth Provider**: Supabase Auth (default) or stateless JWT + HTTP-only cookies
- **Password Hashing**: `bcrypt` (cost >= 10) or `argon2id`
- **Validation**: Zod (TS) or `go-playground/validator` (Go)

## Mandatory Rules (Do)
- Always verify authentication token/session on the server before running business logic.
- Always derive `user_id`, `role`, and `tenant_id` from verified server-side session/JWT claims or database lookup — never from request body or query params.
- Enforce **ownership / tenant checks (anti-IDOR)** on every read, update, and delete by ID (`WHERE id = $1 AND workspace_id = $2`).
- Use `HttpOnly`, `Secure`, and `SameSite=Lax` (or `Strict`) flags for session cookies.
- Apply **rate limiting** on login, signup, forgot-password, and OTP endpoints.
- Return generic auth errors (`"Invalid email or password"`) to prevent email/user enumeration.
- Validate redirect URLs against an explicit allowlist.

## Anti-Patterns (Don't)
- Never trust `role`, `is_admin`, `price`, or `user_id` sent by the client.
- Never store sensitive JWTs or secrets in URL query parameters.
- Never use editable `user_metadata` for authorization decisions — use `app_metadata` or a dedicated DB table/role.
- Never log access tokens, refresh tokens, passwords, or OTP codes.

## Definition of Done
- [ ] Every protected route checks both authentication (401) and authorization (403).
- [ ] Cross-user / cross-tenant access tests return 403 or 404.
- [ ] Rate limiting is active on auth endpoints.
- [ ] No secrets or tokens appear in logs or client bundles.

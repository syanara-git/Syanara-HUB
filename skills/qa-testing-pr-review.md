# Skill: QA, Linting, Testing & PR Review Rules

## Testing Pyramid
1. **Static Checks (Required on every PR)**: TypeScript/Go compiler, ESLint/golangci-lint, formatting.
2. **Unit Tests**: Pure business logic, validation schemas, pricing/tax calculations, parsers.
3. **Integration / API Tests**: Critical endpoints, auth/authorization boundaries, DB constraints.
4. **E2E Smoke Tests**: Core user flows (login, create/edit item, checkout/inquiry form, logout).

## Bug Reporting Format
Every bug issue must include:
- **Title**: `[Area] Concise symptom`
- **Severity**: `Blocker` | `High` | `Medium` | `Low`
- **Steps to Reproduce**
- **Expected vs Actual Result**
- **Evidence**: Console/server logs or screenshot
- **Suggested Fix** (optional)

## Human PR Review Gate (Mandatory)
AI agents open PRs — humans merge PRs. Before approving any PR, verify:
- Scope matches the linked Multica Issue (no drive-by refactors).
- No hardcoded secrets, API keys, or debug logs left behind.
- Error, loading, and empty states are handled properly.
- DB migrations are backward-safe and indexed.
- All CI checks pass (`lint`, `typecheck`, `test`, `build`).
- Client-facing copy is accurate and free of placeholder text (`Lorem ipsum`, dummy phones/emails).

## Definition of Done (Release)
- UAT Mini (1-page checklist for UMKM clients) or UAT Full signed off.
- Staging preview verified on mobile + desktop.
- Rollback plan noted before production deploy.

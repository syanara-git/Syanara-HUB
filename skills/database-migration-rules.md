# Skill: Database & Migration Rules

## Engine & Schema Standards
- **Default DB**: PostgreSQL 16+ (with `pgvector` when AI/embeddings are needed).
- **Naming**: `snake_case` for tables (plural: `users`, `client_projects`), columns, indexes, and constraints.
- **Primary Keys**: UUID (`gen_random_uuid()`) for public/external IDs; avoid exposing sequential IDs for sensitive resources.
- **Timestamps**: Always include `created_at timestamptz NOT NULL DEFAULT now()` and `updated_at timestamptz NOT NULL DEFAULT now()`.
- **Soft Delete**: Use `deleted_at timestamptz NULL` only when audit/recovery is required.

## Migrations (Zero-Surprise Policy)
- Every schema change MUST be a versioned, forward-only migration file (`YYYYMMDDHHMMSS_description.sql`).
- Never edit an already-applied migration in shared/prod environments.
- Prefer **expand → migrate → contract** for breaking column changes (add nullable → backfill → enforce `NOT NULL` → drop old column later).
- Always test migrations against a local fresh DB and seed data before opening a PR.

## Indexing & Performance
- Always index foreign keys used in joins or filters (`CREATE INDEX idx_<table>_<col> ON <table>(<col>)`).
- Add composite indexes matching `WHERE` + `ORDER BY` query patterns.
- Avoid `SELECT *` in production queries; select explicit columns.
- Use transactions (`BEGIN ... COMMIT`) for multi-write business operations.
- Run `EXPLAIN ANALYZE` for slow queries or large table scans.

## Security & Multi-Tenancy
- Scope every tenant query by `workspace_id` / `org_id` (or enforce PostgreSQL RLS policies).
- Never grant superuser credentials to application runtime connections.
- Never commit database dumps containing real client data to Git.
- Back up production DB regularly via automated `pg_dump` to off-site storage.

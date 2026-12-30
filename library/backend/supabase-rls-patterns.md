---
name: supabase-rls-patterns
description: Secure PostgreSQL Row-Level Security (RLS) patterns, explicit GRANTs, indexing, and safe views for Supabase projects.
---

# Skill: Supabase & Postgres RLS Patterns

## When to Use
Use whenever creating or altering tables in Supabase (`public` or exposed schemas), writing RLS policies, creating views, or debugging permission-denied errors.

## Related Skills
- [[database-migration-rules]]
- [[auth-rbac-security]]
- [[security-baseline-checklist]]

## Mandatory Rules (Do)
- Enable RLS on **every table** in any exposed schema (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY;`).
- Explicitly `REVOKE ALL` from `anon` on private tables and `GRANT` only required verbs to `authenticated`.
- Use the `TO authenticated` / `TO anon` clause on every policy — never deprecated `auth.role()`.
- Wrap auth helpers in subqueries for query plan caching: `(SELECT auth.uid()) = user_id`.
- On `UPDATE` policies, **always** specify both `USING` (who can target the row) and `WITH CHECK` (prevent reassigning `user_id` / `tenant_id`).
- Remember: `UPDATE` requires a matching `SELECT` policy, or updates silently affect 0 rows.
- Create views with `WITH (security_invoker = true)` on Postgres 15+ so views respect RLS.
- Index columns referenced in RLS predicates (`user_id`, `workspace_id`, `org_id`).

## Reference Pattern
```sql
alter table public.projects enable row level security;
revoke all on public.projects from anon;
grant select, insert, update, delete on public.projects to authenticated;

create policy "projects_select_own"
  on public.projects for select to authenticated
  using ((select auth.uid()) = owner_id);

create policy "projects_update_own"
  on public.projects for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);
```

## Anti-Patterns (Don't)
- Never use `TO authenticated` alone without an ownership or membership predicate (`USING (true)` is BOLA/IDOR).
- Never use `raw_user_meta_data` / `user_metadata` inside RLS policies.
- Never add `SECURITY DEFINER` just to bypass a permission error — fix the policy instead.
- Never expose `service_role` keys to browsers or mobile apps.

## Definition of Done
- [ ] RLS enabled on every new table in exposed schemas.
- [ ] `UPDATE` policies include both `USING` and `WITH CHECK`.
- [ ] `get_advisors(type='security')` returns zero critical/warning lints.
- [ ] Verified with both an authorized and unauthorized test case.

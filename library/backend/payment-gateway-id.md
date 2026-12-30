---
name: payment-gateway-id
description: Safe, idempotent payment gateway integration patterns for Indonesian providers (Midtrans Snap/Core API and Xendit Invoices).
---

# Skill: Payment Gateway Integration (Midtrans / Xendit)

## When to Use
Use whenever integrating online payments, invoices, VA, QRIS, e-wallets, or subscription billing using **Midtrans** or **Xendit**.

## Related Skills
- [[backend-api-standards]]
- [[database-migration-rules]]
- [[auth-rbac-security]]

## Mandatory Rules (Do)
- **Calculate amounts strictly on the server** from database product/package prices — never trust client-submitted totals.
- Generate a unique `order_id` / `external_id` per transaction attempt and persist it before calling the gateway.
- Always verify webhook authenticity:
  - **Midtrans**: verify `SHA512(order_id + status_code + gross_amount + SERVER_KEY)` matches `signature_key` (constant-time compare).
  - **Xendit**: verify `x-callback-token` header matches `XENDIT_WEBHOOK_TOKEN` (constant-time compare).
- **Enforce idempotency**: gateways retry webhooks. Check current status inside a DB transaction (`SELECT ... FOR UPDATE`) and return HTTP `200` safely if the event was already processed.
- Use an explicit **state machine** (`pending → paid | expired | failed | refunded`). Never downgrade a `paid` order back to `pending`.
- Store raw webhook payloads (without secrets) in a `payment_events` audit table for reconciliation.
- Always return `200 OK` quickly from webhook handlers after persisting/updating; run slow side effects (PDF invoice, WA notification) asynchronously or after commit.

## Anti-Patterns (Don't)
- Never mark an order as `paid` solely from a frontend redirect/callback URL.
- Never hardcode Sandbox/Production Server Keys in client bundles or Git.
- Never assume a webhook fires only once or arrives in order.

## Environment Variables (`.env.example`)
- `PAYMENT_PROVIDER=midtrans|xendit`
- `MIDTRANS_SERVER_KEY=` / `MIDTRANS_IS_PRODUCTION=false`
- `XENDIT_SECRET_KEY=` / `XENDIT_WEBHOOK_TOKEN=`

## Definition of Done
- [ ] Server-side price calculation verified.
- [ ] Invalid webhook signature returns `401`/`403`.
- [ ] Duplicate webhook delivery is handled idempotently (no double fulfillment/notification).
- [ ] `pending`, `paid`, `expired`, and `failed` transitions tested in sandbox.

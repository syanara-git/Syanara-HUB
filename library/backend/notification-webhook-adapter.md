---
name: notification-webhook-adapter
description: Reusable adapter pattern for WhatsApp (Fonnte/Wablas/Cloud API) and transactional email (Resend/SMTP) notifications with retry and audit logging.
---

# Skill: Notification Adapter (WhatsApp & Email)

## When to Use
Use whenever sending transactional notifications (booking confirmations, DP/invoice reminders, OTP, admin alerts) via WhatsApp or Email.

## Related Skills
- [[backend-api-standards]]
- [[payment-gateway-id]]
- [[security-baseline-checklist]]

## Architecture Pattern
Keep business logic decoupled from vendors using a thin adapter interface:
```text
service -> NotificationService.send(channel, template, payload)
             ├── WhatsAppAdapter (Fonnte / Wablas / WA Cloud API)
             └── EmailAdapter (Resend / SMTP)
```

## Mandatory Rules (Do)
- Wrap every outbound HTTP call with an explicit **timeout** (5–10 seconds) so slow providers never hang API workers.
- Log delivery status (`queued`, `sent`, `failed`), provider response code, and `correlation_id` in a `notification_logs` table — **never log API keys or full OTP/message secrets**.
- Handle transient failures (`429`, `5xx`, network timeout) with **retry + exponential backoff** (e.g., max 3 attempts).
- Normalize Indonesian phone numbers consistently (`08xx` / `+628xx` → `628xxxxxxxxxx`) before calling WA APIs.
- Keep notification failures **non-blocking** for critical core transactions (e.g., an order already marked `paid` stays `paid` even if WhatsApp API times out).
- Store message templates in one centralized place with escaped user values.

## Anti-Patterns (Don't)
- Never hardcode provider tokens/API keys in code or commit them to Git.
- Never scatter raw `fetch("https://api.fonnte.com/...")` calls across feature handlers.
- Never send unbounded bulk blasts without rate limits or opt-in checks.

## Environment Variables (`.env.example`)
- `WA_PROVIDER=fonnte|wablas|cloud`
- `WA_API_TOKEN=`
- `EMAIL_PROVIDER=resend|smtp`
- `RESEND_API_KEY=` / `MAIL_FROM=`

## Definition of Done
- [ ] Phone normalization tested (`0812...`, `+62812...`, `62812...`).
- [ ] Timeout & retry behavior verified when provider returns `500`/timeout.
- [ ] Core transaction still succeeds when notification provider is down.
- [ ] All credentials driven by env vars and documented in `.env.example`.

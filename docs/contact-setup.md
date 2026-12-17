# Swing Arm Studios contact form

The homepage and all `#contact` / Launch links open a native accessible dialog.

## Current status

The route `POST /api/contact` is deployed with validation, honeypot and origin checks, but no real delivery or persistence occurs until **at least one** of the integrations below is set up. Vercel currently has **no environment variables configured** for the project. The dialog displays a truthful delivery-unavailable message with an optional `mailto:` draft, rather than fake success. An email draft does **not** count as a sent message.

## Email delivery (when domain/email is ready)

1. Verify `swingarmstudios.com` as an outbound sender domain with [Resend](https://resend.com/domains) and finish the required DNS entries.
2. Confirm `brian@swingarmstudios.com` can receive mail (Workspace mailbox/DNS).
3. Set these **server-side** Vercel environment variables for Production and Preview, never client-side:
   - `RESEND_API_KEY`: private Resend API key.
   - `CONTACT_FROM_EMAIL`: verified Resend sender, e.g. `Swing Arm Studios <hello@swingarmstudios.com>`.
   - `CONTACT_TO_EMAIL`: `brian@swingarmstudios.com` (the route defaults to this).
4. Redeploy after configuring variables and send a real test submission. Confirm it arrived in Brian's mailbox. HTTP 200 with mode `emailed` means Resend accepted it, not guaranteed inbox delivery.

## Durable storage (optional but recommended before email activation)

Use a **dedicated Swing Arm Supabase project**, *not* Project 3|26 or Dawn's database. Run `docs/contact-submissions.sql` in that project. Then set:

- `CONTACT_SUPABASE_URL`: the project's REST base URL, e.g. `https://<project-ref>.supabase.co`.
- `CONTACT_SUPABASE_SERVICE_ROLE_KEY`: a server-only secret/service-role key.

The table has RLS enabled and no public access. Only the Vercel function uses the service key to insert; no browser can read the submissions. Store successes return mode `saved`, and dual success returns `emailed_and_saved`. If neither provider accepts the submission, the API returns an error and the modal offers a mailto draft. Do not count draft opens as delivered.

The server never logs inquiry contents. Public inquiries use a hidden honeypot, a ~3-second minimum fill time (missing/invalid/future timestamps are allowed), conservative linked-ad filtering, and a best-effort in-memory limit of 8 attempts per IP per 15 minutes. Filtered submissions receive the same HTTP 200 success shape without any email or storage. The limiter is per warm serverless instance only, is not shared across instances, and resets on cold start; it is not a hard global quota.

## Smoke checks

- `GET /api/contact` -> 405.
- Invalid JSON or legitimate invalid contact details -> 4xx; no delivery.
- Filled honeypot, confirmed under-3-second submit, linked spam or excess repeated attempts -> silent 200, no delivery or persistence.
- Valid submission without configured providers -> 503 and a manual email-draft fallback.
- Only after credentials exist: test actual delivery/storage and receive 200.

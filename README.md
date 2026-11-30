# Glowleaf Creator Desk

Upload a campaign's creator list once. The desk invites every creator, negotiates inside the approved fee band, escalates anything outside the brief, chases silence once, and emails the manager a single summary when every invitation is accounted for.

![Dashboard](docs/dashboard.png)

![Reports](docs/reports.png)

![Find creators](docs/find-creators.png)

## How it decides

| Creator says | Desk does |
|---|---|
| Yes to the fee on the table | `CONFIRMED`, confirmation email |
| "I'll do it for X", X ≤ approved max | `CONFIRMED` at X |
| "Could you do X?", X ≤ max | Agrees to X, waits for an explicit yes |
| Asks above max (first time) | One counter at the max, marked final |
| Still above max after the counter | Polite no, `DECLINED` |
| Exclusivity, ad usage, or any term not in the brief | `ESCALATED`: separate `[INV-xxx] ESCALATION [INV-xxx]` email to the manager, neutral holding note to the creator, nothing agreed or refused |
| Unclear (first time) | One clarification request |
| Unclear again | `DECLINED` |
| "Stop emailing me" | `DECLINED`, address added to the do-not-email list for all future campaigns |
| Silence | One reminder, then `NO_RESPONSE` |

Claude only extracts facts from replies (intent, fee named, exclusivity/usage asks). The fee rules are plain code in `supabase/functions/_shared/engine.ts`, and Postgres itself rejects any offer or deal above a creator's `max_fee`.

When every invitation is closed, the manager gets one email, subject `Creator outreach summary`:

    INV-001 | CONFIRMED | 12000
    INV-002 | DECLINED | -

A file with a missing sheet or column, an unknown creator, a creator without email, an invitation without manager email, duplicate IDs, `max_fee < standard_fee` or a past deadline is rejected whole. The manager gets the list of fixes, and no creator is emailed.

## Layout

    supabase/migrations/        schema, fee-ceiling trigger, once-only email indexes, pg_cron tick
    supabase/functions/desk/    one function: /upload, /inbound (Resend webhook + simulator), /tick
    supabase/functions/_shared/ engine, validation, reply reader, templates, orchestration
    web/                        Next.js dashboard (Vercel)
    tests/                      rule tests + in-memory end-to-end run

## Setup

Live: https://glowleaf-creator-desk-two.vercel.app

1. **Supabase** (project `yzawdjdltyfqfmochsks`, already provisioned). Edge Function secrets:
   `ANTHROPIC_API_KEY` (optional; keyword rules are used without it), `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`, `APP_URL` (your Vercel URL).
   The dashboard is open access (no login): anyone with the link can view, upload and reply as a creator.
2. **Vercel**: import this repo, root directory `web`, env vars `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
3. **Resend test mode**: in the dashboard, Timing and email → mode "Send through Resend", from `onboarding@resend.dev`, and "Deliver every email to" your own address.
4. **Real replies** (later): verify a domain in Resend, enable inbound on a subdomain, point the `email.received` webhook at `https://yzawdjdltyfqfmochsks.supabase.co/functions/v1/desk/inbound`, and set the inbound domain in settings. Until then, use "Reply as creator" in any invitation's thread.

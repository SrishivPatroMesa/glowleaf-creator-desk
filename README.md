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

## API (for automated testing)

Base URL: `https://glowleaf-creator-desk-two.vercel.app`

| Call | What it does |
|---|---|
| `POST /api/upload` | Upload the roster: `multipart/form-data` with the .xlsx in a field named `file`. Returns `{ok, status, batch_id, issues, warnings, invites, results_url}`. Invalid files return `ok:false`, `status:"rejected"`, every problem in `issues`, and no creator is emailed. |
| `GET /api/campaigns/{batch_id}` | Current result: status per invitation, the `Creator outreach summary` email (subject, body, lines) once everyone is accounted for, escalation emails, and every email sent. |
| `POST /api/reply` | Simulate a creator's reply: `{"batch_id": "...", "invite_id": "INV-001", "text": "Yes, happy to do it"}`. Returns the decision and the invitation's new status. |
| `GET /api/health` | Liveness check. |

```bash
curl -F "file=@Glowleaf_Input_Template.xlsx" https://glowleaf-creator-desk-two.vercel.app/api/upload
curl https://glowleaf-creator-desk-two.vercel.app/api/campaigns/<batch_id>
```

Timing: reminders and "no response" follow the minutes set under Timing and email (Demo preset: 2 + 2 minutes), so a campaign with silent creators finishes and sends its summary within about 5 minutes.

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

## Real email (Gmail)

Email mode `gmail` sends and receives through a Gmail inbox:

- Outbound mail is queued in `messages` (delivery `queued`). `/api/mail/run` on Vercel claims it via the `desk/outbox` function, sends it over Gmail SMTP and acknowledges it.
- Every minute (pg_cron `glowleaf-mail`) the same route reads **only Glowleaf mail** from the inbox over IMAP: subjects with `[INV-xxx]`, the private `you+token@` reply address, or replies to our Message-IDs. Other mail is left untouched.
- Replies are matched by token, then thread headers, then `[INV-xxx]` plus the creator's mailbox (`name+tag@` = `name@`). Duplicates are ignored by Message-ID.
- Vercel env: `GMAIL_USER`, `GMAIL_APP_PASSWORD` (a Google App password), `DESK_SECRET` (= `app_private.config.cron_secret`).

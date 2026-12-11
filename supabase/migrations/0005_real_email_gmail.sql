-- Real email: a Gmail mailbox sends invitations and receives replies.
-- Outbound rows are queued here; the Vercel mail worker claims, sends and acknowledges them.
alter table public.settings drop constraint settings_email_mode_check;
alter table public.settings add constraint settings_email_mode_check check (email_mode in ('log','resend','gmail'));

alter table public.messages add column if not exists attempts int not null default 0;
alter table public.messages add column if not exists sending_at timestamptz;
alter table public.messages add column if not exists rfc_message_id text;   -- Message-ID header we sent / received
alter table public.messages add column if not exists in_reply_to text;

create unique index if not exists messages_inbound_once on public.messages (rfc_message_id)
  where direction = 'in' and rfc_message_id is not null;
create index if not exists messages_outbox on public.messages (created_at) where direction = 'out' and delivery in ('queued','sending');

-- Claim up to n queued outbound messages (stale 'sending' rows are retried after 3 minutes).
create or replace function public.claim_outbox(n int default 20)
returns setof public.messages language sql security definer set search_path = public as $$
  update public.messages m set delivery = 'sending', attempts = m.attempts + 1, sending_at = now()
  where m.id in (
    select id from public.messages
    where direction = 'out' and attempts < 6
      and (delivery = 'queued' or (delivery = 'sending' and sending_at < now() - interval '3 minutes'))
    order by created_at limit n for update skip locked)
  returning m.*;
$$;
revoke all on function public.claim_outbox(int) from public, anon, authenticated;
grant execute on function public.claim_outbox(int) to service_role;

-- Every minute: the Vercel mail worker sends queued mail and reads the inbox.
select cron.schedule('glowleaf-mail', '* * * * *', $$
  select net.http_post(
    url := 'https://glowleaf-creator-desk-two.vercel.app/api/mail/run',
    headers := jsonb_build_object('content-type','application/json',
      'x-desk-secret', (select value from app_private.config where key = 'cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
$$);

-- Lets the edge function wake the mail worker immediately after queueing mail.
create or replace function public.get_cron_secret()
returns text language sql security definer set search_path = public, app_private as $$
  select value from app_private.config where key = 'cron_secret';
$$;
revoke all on function public.get_cron_secret() from public, anon, authenticated;
grant execute on function public.get_cron_secret() to service_role;

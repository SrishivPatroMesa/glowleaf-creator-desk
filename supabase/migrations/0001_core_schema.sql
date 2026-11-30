create extension if not exists pg_cron;
create extension if not exists pg_net;
create extension if not exists pgcrypto with schema extensions;

create schema if not exists app_private;
revoke all on schema app_private from public, anon, authenticated;

-- Settings (single row). Timings in minutes: realistic by default, shrink for demos.
create table public.settings (
  id int primary key default 1 check (id = 1),
  reminder_after_min int not null default 1440 check (reminder_after_min > 0),
  no_response_after_min int not null default 1440 check (no_response_after_min > 0),
  email_mode text not null default 'log' check (email_mode in ('log','resend')),
  from_address text not null default 'Glowleaf Partnerships <onboarding@resend.dev>',
  demo_redirect_to text,
  inbound_domain text,
  updated_at timestamptz not null default now()
);
insert into public.settings default values;

create table app_private.config (key text primary key, value text not null);
insert into app_private.config values ('cron_secret', encode(extensions.gen_random_bytes(24),'hex'));

create type public.batch_status as enum ('rejected','running','complete');
create type public.inv_state as enum (
  'queued','awaiting_reply','reminded','clarifying','countered','awaiting_confirm',
  'confirmed','declined','no_response','escalated');
create type public.inv_outcome as enum ('CONFIRMED','DECLINED','NO_RESPONSE','ESCALATED');

create table public.batches (
  id uuid primary key default gen_random_uuid(),
  filename text not null,
  status public.batch_status not null,
  errors jsonb not null default '[]',
  manager_emails text[] not null default '{}',
  created_by uuid,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  summary_sent_at timestamptz
);

create table public.batch_creators (
  batch_id uuid not null references public.batches(id) on delete cascade,
  creator_id text not null,
  name text not null,
  email text not null,
  niche text,
  standard_fee int not null check (standard_fee > 0),
  max_fee int not null,
  primary key (batch_id, creator_id),
  check (max_fee >= standard_fee)
);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.batches(id) on delete cascade,
  invite_id text not null,
  creator_id text not null,
  campaign text not null,
  deliverables text not null,
  post_deadline date,
  manager_email text not null,
  state public.inv_state not null default 'queued',
  outcome public.inv_outcome,
  outcome_reason text,
  offered_fee int,
  agreed_fee int,
  last_asked_fee int,
  counter_used boolean not null default false,
  clarify_used boolean not null default false,
  reminder_sent boolean not null default false,
  ever_replied boolean not null default false,
  escalation_reason text,
  reply_token text not null unique default encode(extensions.gen_random_bytes(9),'hex'),
  waiting_since timestamptz,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (batch_id, invite_id),
  foreign key (batch_id, creator_id) references public.batch_creators(batch_id, creator_id),
  check ((outcome = 'CONFIRMED') = (agreed_fee is not null))
);

-- Hard ceiling: the database refuses any offer or deal above the approved max.
create function app_private.enforce_fee_ceiling() returns trigger
language plpgsql set search_path = '' as $$
declare mx int;
begin
  select max_fee into mx from public.batch_creators where batch_id = new.batch_id and creator_id = new.creator_id;
  if new.offered_fee is not null and new.offered_fee > mx then
    raise exception 'offered_fee % exceeds approved max % for %', new.offered_fee, mx, new.invite_id;
  end if;
  if new.agreed_fee is not null and new.agreed_fee > mx then
    raise exception 'agreed_fee % exceeds approved max % for %', new.agreed_fee, mx, new.invite_id;
  end if;
  return new;
end $$;
create trigger trg_fee_ceiling before insert or update on public.invitations
  for each row execute function app_private.enforce_fee_ceiling();

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid references public.batches(id) on delete cascade,
  invitation_id uuid references public.invitations(id) on delete cascade,
  direction text not null check (direction in ('out','in')),
  kind text not null,
  to_email text,
  from_email text,
  subject text,
  body text,
  extraction jsonb,
  decision jsonb,
  delivery text not null default 'pending',
  provider_id text,
  error text,
  created_at timestamptz not null default now()
);
-- One-shot emails can exist at most once per invitation (no double reminders, counters, etc.)
create unique index messages_once_per_invite on public.messages (invitation_id, kind)
  where direction = 'out' and kind in ('invite','reminder','clarify','counter','escalation','holding','confirm','decline');
create unique index messages_once_summary on public.messages (batch_id, to_email)
  where direction = 'out' and kind = 'summary';
create index on public.messages (invitation_id, created_at);
create index on public.messages (batch_id, created_at);

create table public.suppressions (
  email text primary key,
  reason text not null,
  created_at timestamptz not null default now()
);

create table public.events (
  id bigint generated always as identity primary key,
  batch_id uuid references public.batches(id) on delete cascade,
  invitation_id uuid references public.invitations(id) on delete cascade,
  type text not null,
  detail jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index on public.events (batch_id, created_at);

alter table public.settings enable row level security;
alter table public.batches enable row level security;
alter table public.batch_creators enable row level security;
alter table public.invitations enable row level security;
alter table public.messages enable row level security;
alter table public.suppressions enable row level security;
alter table public.events enable row level security;
create policy read_settings on public.settings for select to authenticated using (true);
create policy update_settings on public.settings for update to authenticated using (true) with check (true);
create policy read_batches on public.batches for select to authenticated using (true);
create policy read_creators on public.batch_creators for select to authenticated using (true);
create policy read_invitations on public.invitations for select to authenticated using (true);
create policy read_messages on public.messages for select to authenticated using (true);
create policy read_suppressions on public.suppressions for select to authenticated using (true);
create policy read_events on public.events for select to authenticated using (true);

alter publication supabase_realtime add table public.invitations, public.messages, public.batches, public.events;

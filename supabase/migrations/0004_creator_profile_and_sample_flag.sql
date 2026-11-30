alter table public.batch_creators
  add column if not exists instagram_handle text,
  add column if not exists followers integer check (followers is null or followers >= 0),
  add column if not exists engagement_rate numeric(5,2) check (engagement_rate is null or (engagement_rate >= 0 and engagement_rate <= 100)),
  add column if not exists avg_views integer check (avg_views is null or avg_views >= 0),
  add column if not exists city text;
alter table public.batches add column if not exists is_sample boolean not null default false;

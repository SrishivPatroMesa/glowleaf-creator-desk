create or replace function public.check_cron_secret(s text) returns boolean
language sql security definer set search_path = '' stable as $$
  select exists (select 1 from app_private.config where key = 'cron_secret' and value = s);
$$;
revoke all on function public.check_cron_secret(text) from public, anon, authenticated;
grant execute on function public.check_cron_secret(text) to service_role;

-- Replace <PROJECT_REF> when deploying to another project
select cron.schedule('glowleaf-tick', '* * * * *', $$
  select net.http_post(
    url := 'https://<PROJECT_REF>.supabase.co/functions/v1/desk/tick',
    headers := jsonb_build_object('content-type','application/json',
      'x-cron-secret', (select value from app_private.config where key = 'cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
$$);

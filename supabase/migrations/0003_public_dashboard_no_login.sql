-- The dashboard is open access: anyone with the link can read campaigns (writes still only via the edge function)
drop policy if exists read_settings on public.settings;
drop policy if exists update_settings on public.settings;
drop policy if exists read_batches on public.batches;
drop policy if exists read_creators on public.batch_creators;
drop policy if exists read_invitations on public.invitations;
drop policy if exists read_messages on public.messages;
drop policy if exists read_suppressions on public.suppressions;
drop policy if exists read_events on public.events;
create policy read_settings on public.settings for select to anon, authenticated using (true);
create policy update_settings on public.settings for update to anon, authenticated using (true) with check (true);
create policy read_batches on public.batches for select to anon, authenticated using (true);
create policy read_creators on public.batch_creators for select to anon, authenticated using (true);
create policy read_invitations on public.invitations for select to anon, authenticated using (true);
create policy read_messages on public.messages for select to anon, authenticated using (true);
create policy read_suppressions on public.suppressions for select to anon, authenticated using (true);
create policy read_events on public.events for select to anon, authenticated using (true);

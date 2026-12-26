-- Opt-in, per-device reminders. Existing reflections and account records are untouched.
create table if not exists public.check_in_reminders (
  endpoint text primary key check (length(endpoint) <= 2048),
  user_id uuid not null references auth.users(id) on delete cascade,
  subscription jsonb not null,
  timezone text not null,
  updated_at timestamptz not null default now(),
  last_sent_on date,
  claim_token uuid,
  claim_until timestamptz
);

create index if not exists check_in_reminders_user_idx on public.check_in_reminders(user_id);
alter table public.check_in_reminders enable row level security;
revoke all on public.check_in_reminders from anon, authenticated;
grant select, delete on public.check_in_reminders to authenticated;
grant all on public.check_in_reminders to service_role;

drop policy if exists "Read own reminders" on public.check_in_reminders;
create policy "Read own reminders" on public.check_in_reminders for select to authenticated
  using (user_id = auth.uid());
drop policy if exists "Remove own reminders" on public.check_in_reminders;
create policy "Remove own reminders" on public.check_in_reminders for delete to authenticated
  using (user_id = auth.uid());

create or replace function public.enable_check_in_reminder(p_subscription jsonb, p_timezone text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_endpoint text := p_subscription->>'endpoint';
begin
  if v_user is null then raise exception 'Sign in required'; end if;
  if v_endpoint is null or length(v_endpoint) > 2048
    or v_endpoint !~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-zA-Z0-9.-]+\.notify\.windows\.com)/[^#[:space:]]+$'
    or coalesce(p_subscription->'keys'->>'p256dh', '') !~ '^[A-Za-z0-9_-]{87}$'
    or coalesce(p_subscription->'keys'->>'auth', '') !~ '^[A-Za-z0-9_-]{22}$'
    or not exists (select 1 from pg_catalog.pg_timezone_names where name = p_timezone)
  then raise exception 'Invalid reminder'; end if;

  insert into public.check_in_reminders(endpoint, user_id, subscription, timezone)
  values (v_endpoint, v_user, p_subscription, p_timezone)
  on conflict (endpoint) do update set
    subscription = excluded.subscription, timezone = excluded.timezone, updated_at = now()
  where public.check_in_reminders.user_id = v_user;
  if not found then raise exception 'Device belongs to another account'; end if;
end;
$$;
revoke all on function public.enable_check_in_reminder(jsonb, text) from public, anon;
grant execute on function public.enable_check_in_reminder(jsonb, text) to authenticated;

-- Claim only during the local 6 PM hour. A short outage can recover without
-- sending last night's reminder the next morning. The existing day starts at 4 AM.
create or replace function public.claim_check_in_reminders()
returns table (
  endpoint text, user_id uuid, subscription jsonb, local_date date,
  day_start timestamptz, day_end timestamptz, claim_token uuid
)
language sql security definer set search_path = '' as $$
  with due as (
    select r.endpoint,
      (statement_timestamp() at time zone r.timezone)::date as local_date,
      r.timezone
    from public.check_in_reminders r
    where (statement_timestamp() at time zone r.timezone)::time >= time '18:00'
      and (statement_timestamp() at time zone r.timezone)::time < time '19:00'
      and r.last_sent_on is distinct from (statement_timestamp() at time zone r.timezone)::date
      and (r.claim_until is null or r.claim_until < statement_timestamp())
      and not exists (
        select 1 from public.check_ins c where c.user_id = r.user_id
          and c.created_at >= (((statement_timestamp() at time zone r.timezone)::date + time '04:00') at time zone r.timezone)
          and c.created_at < ((((statement_timestamp() at time zone r.timezone)::date + 1) + time '04:00') at time zone r.timezone)
      )
    order by r.updated_at, r.endpoint
    limit 100
    for update of r skip locked
  ), claimed as (
    update public.check_in_reminders r set
      claim_token = gen_random_uuid(), claim_until = statement_timestamp() + interval '2 minutes'
    from due where r.endpoint = due.endpoint
    returning r.endpoint, r.user_id, r.subscription, due.local_date,
      (due.local_date + time '04:00') at time zone due.timezone as day_start,
      ((due.local_date + 1) + time '04:00') at time zone due.timezone as day_end,
      r.claim_token
  ) select * from claimed;
$$;
revoke all on function public.claim_check_in_reminders() from public, anon, authenticated;
grant execute on function public.claim_check_in_reminders() to service_role;

-- Anonymous visitor counts. One row per device per day per funnel step
-- (visit, start, finish, share, challenge, answers), so counting rows gives
-- unique devices. No IPs, no personal data. Service role only.

create table if not exists public.device_events (
  date       date        not null,
  device_id  text        not null,
  event      text        not null check (event in ('visit', 'start', 'finish', 'share', 'challenge', 'answers')),
  created_at timestamptz not null default now(),
  primary key (date, device_id, event)
);

alter table public.device_events enable row level security;
revoke all on public.device_events from anon, authenticated;

-- One row per day: open this in the Supabase table editor to read the numbers.
create or replace view public.daily_funnel
with (security_invoker = true)
as
  select date,
         count(*) filter (where event = 'visit')     as visitors,
         count(*) filter (where event = 'start')     as started,
         count(*) filter (where event = 'finish')    as finished,
         count(*) filter (where event = 'share')     as shared,
         count(*) filter (where event = 'challenge') as arrived_by_challenge_link,
         count(*) filter (where event = 'answers')   as opened_what_others_said
    from public.device_events
   group by date
   order by date desc;

revoke all on public.daily_funnel from anon, authenticated;

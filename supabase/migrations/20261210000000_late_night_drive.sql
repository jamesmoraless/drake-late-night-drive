-- Drake: Late Night Drive
-- Answer counts, per-prompt totals, validity cache, per-device submissions and runs,
-- and per-IP rate limiting.
--
-- Security model: RLS is enabled on every table and there are NO policies, so the
-- anon and authenticated roles can read and write nothing. Only the serverless
-- function (api/submit.ts) touches this data, using the service role key, which
-- bypasses RLS. The RPC functions are likewise executable by service_role only.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

-- How many drivers gave each canonical answer, per prompt per Toronto day.
create table if not exists public.answer_counts (
  date             date    not null,
  prompt_id        text    not null,
  canonical_answer text    not null,
  count            integer not null default 0 check (count >= 0),
  primary key (date, prompt_id, canonical_answer)
);

-- Total drivers who answered each prompt each day (valid or not).
create table if not exists public.prompt_totals (
  date      date    not null,
  prompt_id text    not null,
  total     integer not null default 0 check (total >= 0),
  primary key (date, prompt_id)
);

-- Cached model verdicts so repeat answers skip the Claude call.
-- answer_key is the normalized text the player typed (and the normalized canonical name).
create table if not exists public.validity_cache (
  prompt_id            text        not null,
  answer_key           text        not null,
  valid                boolean     not null,
  canonical_answer     text        not null,
  baseline_obviousness smallint    not null check (baseline_obviousness between 0 and 100),
  created_at           timestamptz not null default now(),
  primary key (prompt_id, answer_key)
);

-- One counted answer per anonymous device per prompt per day.
create table if not exists public.submissions (
  date             date        not null,
  prompt_id        text        not null,
  device_id        text        not null,
  valid            boolean     not null,
  canonical_answer text        not null,
  popularity       real        not null default 0,
  distance_km      real        not null default 0,
  scored           boolean     not null default false,
  created_at       timestamptz not null default now(),
  primary key (date, prompt_id, device_id)
);

-- Running total per device per day, used for the percentile on the results card.
create table if not exists public.player_runs (
  date       date        not null,
  device_id  text        not null,
  total_km   real        not null default 0,
  answered   smallint    not null default 0,
  updated_at timestamptz not null default now(),
  primary key (date, device_id)
);

create index if not exists player_runs_finished_idx
  on public.player_runs (date, total_km)
  where answered >= 5;

-- Fixed-window request counter per hashed IP.
create table if not exists public.rate_limits (
  key          text        not null,
  window_start timestamptz not null,
  count        integer     not null default 0,
  primary key (key, window_start)
);

-- ---------------------------------------------------------------------------
-- Row level security: on everywhere, no policies. Service role only.
-- ---------------------------------------------------------------------------

alter table public.answer_counts  enable row level security;
alter table public.prompt_totals  enable row level security;
alter table public.validity_cache enable row level security;
alter table public.submissions    enable row level security;
alter table public.player_runs    enable row level security;
alter table public.rate_limits    enable row level security;

revoke all on public.answer_counts, public.prompt_totals, public.validity_cache,
              public.submissions, public.player_runs, public.rate_limits
  from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Functions (service role only)
-- ---------------------------------------------------------------------------

-- Counts one answer. Idempotent per (date, prompt, device): a repeat call returns
-- the current counts without incrementing anything.
create or replace function public.record_answer(
  p_date             date,
  p_prompt_id        text,
  p_device_id        text,
  p_valid            boolean,
  p_canonical_answer text
)
returns table (answer_count integer, prompt_total integer)
language plpgsql
set search_path = ''
as $$
declare
  v_new   boolean := false;
  v_count integer := 0;
  v_total integer := 0;
begin
  insert into public.submissions (date, prompt_id, device_id, valid, canonical_answer)
  values (p_date, p_prompt_id, p_device_id, p_valid, p_canonical_answer)
  on conflict (date, prompt_id, device_id) do nothing;
  v_new := found;

  if v_new then
    insert into public.prompt_totals as t (date, prompt_id, total)
    values (p_date, p_prompt_id, 1)
    on conflict (date, prompt_id) do update set total = t.total + 1
    returning t.total into v_total;

    if p_valid then
      insert into public.answer_counts as a (date, prompt_id, canonical_answer, count)
      values (p_date, p_prompt_id, p_canonical_answer, 1)
      on conflict (date, prompt_id, canonical_answer) do update set count = a.count + 1
      returning a.count into v_count;
    end if;
  else
    select t.total into v_total
      from public.prompt_totals t
     where t.date = p_date and t.prompt_id = p_prompt_id;
    select a.count into v_count
      from public.answer_counts a
     where a.date = p_date and a.prompt_id = p_prompt_id and a.canonical_answer = p_canonical_answer;
  end if;

  return query select coalesce(v_count, 0), coalesce(v_total, 0);
end;
$$;

-- A device's running total, plus how it ranks against today's finished drivers.
create or replace function public.get_run(p_date date, p_device_id text)
returns table (total_km real, answered smallint, finished_players integer, players_beaten integer)
language sql
stable
set search_path = ''
as $$
  select r.total_km,
         r.answered,
         (select count(*)::integer
            from public.player_runs o
           where o.date = p_date and o.answered >= 5),
         (select count(*)::integer
            from public.player_runs o
           where o.date = p_date and o.answered >= 5
             and o.device_id <> p_device_id
             and least(o.total_km, 8) < least(r.total_km, 8))
    from public.player_runs r
   where r.date = p_date and r.device_id = p_device_id;
$$;

-- Stores the scored result for a submission (once) and adds it to the device's run.
create or replace function public.record_result(
  p_date        date,
  p_prompt_id   text,
  p_device_id   text,
  p_popularity  real,
  p_distance_km real
)
returns table (total_km real, answered smallint, finished_players integer, players_beaten integer)
language plpgsql
set search_path = ''
as $$
begin
  update public.submissions s
     set popularity = p_popularity,
         distance_km = least(greatest(p_distance_km, 0), 2.5),
         scored = true
   where s.date = p_date and s.prompt_id = p_prompt_id and s.device_id = p_device_id
     and s.scored = false;

  if found then
    insert into public.player_runs as r (date, device_id, total_km, answered)
    values (p_date, p_device_id, least(greatest(p_distance_km, 0), 2.5), 1)
    on conflict (date, device_id) do update
      set total_km = r.total_km + excluded.total_km,
          answered = r.answered + 1,
          updated_at = now();
  end if;

  return query select * from public.get_run(p_date, p_device_id);
end;
$$;

-- Fixed-window rate limit. Returns true while the caller is under p_max requests
-- in the current window.
create or replace function public.check_rate_limit(
  p_key            text,
  p_window_seconds integer,
  p_max            integer
)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_window timestamptz :=
    to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_count  integer;
begin
  insert into public.rate_limits as rl (key, window_start, count)
  values (p_key, v_window, 1)
  on conflict (key, window_start) do update set count = rl.count + 1
  returning rl.count into v_count;

  -- Opportunistic cleanup of old windows.
  if random() < 0.02 then
    delete from public.rate_limits where window_start < now() - interval '1 hour';
  end if;

  return v_count <= p_max;
end;
$$;

revoke all on function public.record_answer(date, text, text, boolean, text)   from public, anon, authenticated;
revoke all on function public.record_result(date, text, text, real, real)      from public, anon, authenticated;
revoke all on function public.get_run(date, text)                              from public, anon, authenticated;
revoke all on function public.check_rate_limit(text, integer, integer)         from public, anon, authenticated;

grant execute on function public.record_answer(date, text, text, boolean, text) to service_role;
grant execute on function public.record_result(date, text, text, real, real)    to service_role;
grant execute on function public.get_run(date, text)                            to service_role;
grant execute on function public.check_rate_limit(text, integer, integer)       to service_role;

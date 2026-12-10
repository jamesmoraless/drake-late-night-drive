-- All-time stats for the results card: today's drive compared with every
-- finished drive since launch, on any day and by any driver.
-- Read-only, service role only. get_day_stats stays as the fallback.

create or replace function public.get_all_time_stats(p_date date, p_device_id text, p_tower_km real)
returns table (
  finished      integer,
  player_rank   integer,
  beaten        integer,
  average_km    real,
  sd_km         real,
  best_km       real,
  reached_tower integer,
  histogram     integer[]
)
language sql
stable
set search_path = ''
as $$
  with runs as (
    select least(total_km, 8)::real as km
      from public.player_runs
     where answered >= 5
  ),
  me as (
    select least(total_km, 8)::real as km
      from public.player_runs
     where date = p_date and device_id = p_device_id and answered >= 5
  ),
  buckets as (
    -- Sixteen 0.5 km buckets from 0 to 8 km. Exactly 8 km goes in the last one.
    select b.bucket,
           (select count(*) from runs r where least(width_bucket(r.km, 0, 8, 16), 16) = b.bucket)::integer as n
      from generate_series(1, 16) as b(bucket)
  )
  select (select count(*) from runs)::integer,
         (select 1 + count(*) from runs r, me where r.km > me.km)::integer,
         (select count(*) from runs r, me where r.km < me.km)::integer,
         coalesce((select avg(km) from runs), 0)::real,
         coalesce((select stddev_pop(km) from runs), 0)::real,
         coalesce((select max(km) from runs), 0)::real,
         (select count(*) from runs where km >= p_tower_km)::integer,
         (select array_agg(n order by bucket) from buckets);
$$;

revoke all on function public.get_all_time_stats(date, text, real) from public, anon, authenticated;
grant execute on function public.get_all_time_stats(date, text, real) to service_role;

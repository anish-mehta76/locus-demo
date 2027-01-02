-- Concerts and shows from Ticketmaster. Its terms allow keeping them only for a reasonable time, so an answer lasts three hours.
-- Nothing here says who asked: only the city, the date and a daily count.
create table event_days (city_id text not null references cities on delete cascade, day date not null, shows jsonb not null, fetched_at timestamptz not null default now(), primary key (city_id, day));
create table event_usage (day date primary key, used int not null);
alter table event_days enable row level security;
alter table event_usage enable row level security;
revoke all on event_days, event_usage from anon, authenticated;

-- A recent answer, or where to ask about, or why not to. Counts the request first, in one step, so a burst can't slip past the limit.
create function events_start(city text, on_day date, max_per_day int) returns jsonb language plpgsql security definer set search_path = public as $$
declare c cities; kept jsonb; far float8; n int;
begin
  delete from event_days where fetched_at < now() - interval '3 hours';
  select * into c from cities where id = city;
  -- A day's leeway, since it may still be yesterday there. Nobody sells tickets more than a year or so ahead.
  if c.id is null or length(c.state) <> 2 or on_day < (now() at time zone 'utc')::date - 1 or on_day > (now() at time zone 'utc')::date + 400 then return jsonb_build_object('skip', 'missing'); end if;
  select e.shows into kept from event_days e where e.city_id = c.id and e.day = on_day;
  if kept is not null then return jsonb_build_object('shows', kept); end if;
  if max_per_day < 1 then return jsonb_build_object('skip', 'limit'); end if;
  insert into event_usage values ((now() at time zone 'utc')::date, 1)
    on conflict (day) do update set used = event_usage.used + 1 where event_usage.used < max_per_day returning used into n;
  if n is null then return jsonb_build_object('skip', 'limit'); end if;
  select max(111.2 * sqrt((h.lat - c.lat) ^ 2 + ((h.lng - c.lng) * cos(radians(c.lat))) ^ 2)) into far from neighborhoods h where h.city_id = c.id;
  return jsonb_build_object('lat', c.lat, 'lng', c.lng, 'km', coalesce(far, 0));
end $$;
create function events_remember(city text, on_day date, found jsonb) returns void language sql security definer set search_path = public as $$
  insert into event_days values (city, on_day, found, now()) on conflict (city_id, day) do update set shows = excluded.shows, fetched_at = excluded.fetched_at $$;
-- Only the server function may call these, never the app.
revoke execute on function events_start(text, date, int), events_remember(text, date, jsonb) from public, anon, authenticated;
grant execute on function events_start(text, date, int), events_remember(text, date, jsonb) to service_role;

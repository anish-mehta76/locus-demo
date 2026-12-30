-- Live details from Google. Its terms let us keep only its place ids, so that and a daily count are all that's stored.
create table google_ids (place_id text primary key references places on delete cascade, google_id text, checked_at timestamptz not null default now()); -- no google_id: we looked and it wasn't there
create table google_usage (day date primary key, used int not null);
alter table google_ids enable row level security;
alter table google_usage enable row level security;
revoke all on google_ids, google_usage from anon, authenticated;

-- Everything needed to ask Google about one place, or why not to. Counts the request first, in one step, so a burst can't slip past the limit.
create function google_start(place text, max_per_day int) returns jsonb language plpgsql security definer set search_path = public as $$
declare p record; g google_ids; n int;
begin
  select x.name, x.address, x.lat, x.lng, x.is_demo, c.name as city, c.state into p from places x join neighborhoods h on h.id = x.neighborhood_id join cities c on c.id = h.city_id where x.id = place;
  if not found or p.is_demo then return jsonb_build_object('skip', 'missing'); end if;
  select * into g from google_ids where place_id = place;
  if g.place_id is not null and g.google_id is null and g.checked_at > now() - interval '30 days' then return jsonb_build_object('skip', 'missing'); end if;
  if max_per_day < 1 then return jsonb_build_object('skip', 'limit'); end if;
  insert into google_usage values ((now() at time zone 'America/Los_Angeles')::date, 1) -- Google's day starts at midnight Pacific
    on conflict (day) do update set used = google_usage.used + 1 where google_usage.used < max_per_day returning used into n;
  if n is null then return jsonb_build_object('skip', 'limit'); end if;
  return jsonb_build_object('name', p.name, 'address', p.address, 'city', p.city, 'state', p.state, 'lat', p.lat, 'lng', p.lng, 'googleId', g.google_id);
end $$;
create function google_remember(place text, found text) returns void language sql security definer set search_path = public as $$
  insert into google_ids values (place, found, now()) on conflict (place_id) do update set google_id = excluded.google_id, checked_at = excluded.checked_at $$;
-- Only the server function may call these, never the app.
revoke execute on function google_start(text, int), google_remember(text, text) from public, anon, authenticated;
grant execute on function google_start(text, int), google_remember(text, text) to service_role;

-- Plan with friends: someone sends a saved day, and each friend they picked says yes or no to its stops.
-- What's sent is a copy. Voting never touches the sender's plan, which only changes on their own device when they say so.
-- It goes to friends of the sender and nobody else, and only for as long as they're friends: a day says where somebody will be, and when.
create table day_votes (
  id uuid primary key default gen_random_uuid(), starter uuid not null references users on delete cascade, trip_id text not null check (length(trip_id) between 1 and 200), -- their own name for the plan, told to nobody else
  title text not null check (length(title) between 1 and 80), city_id text not null references cities, options jsonb not null check (pg_column_size(options) <= 1000), stops jsonb not null check (pg_column_size(stops) <= 16000),
  stage text not null default 'open' check (stage in ('open', 'closed', 'settled')), final jsonb check (pg_column_size(final) <= 16000), -- the day as it turned out
  created_at timestamptz not null default now(), stage_at timestamptz not null default now());
create index on day_votes (starter);
create index on day_votes (created_at);
create table day_vote_members (
  vote_id uuid references day_votes on delete cascade, user_id uuid references users on delete cascade, state text not null default 'in' check (state in ('in', 'out', 'removed')),
  joined_at timestamptz not null default clock_timestamp(), primary key (vote_id, user_id));
create index on day_vote_members (user_id);
create table day_vote_picks (
  vote_id uuid, user_id uuid, place_id text, yes boolean not null, instead text, primary key (vote_id, user_id, place_id), check (instead is null or not yes),
  foreign key (vote_id, user_id) references day_vote_members on delete cascade);
alter table day_votes enable row level security; -- no policies: only the functions here read or change them
alter table day_vote_members enable row level security;
alter table day_vote_picks enable row level security;
revoke all on day_votes, day_vote_members, day_vote_picks from anon, authenticated;

-- Used by the functions below, never by the app.
create function day_vote_live(v day_votes) returns boolean language sql stable set search_path = public as $$ select v.id is not null and v.created_at > now() - interval '30 days' $$;
-- Everyone with a say. Unfriending or blocking, either way round, takes someone out from the moment it happens.
create function day_voters(which uuid) returns setof day_vote_members language sql stable security definer set search_path = public as $$
  select m.* from day_vote_members m join day_votes v on v.id = m.vote_id where v.id = which and m.state = 'in' and are_friends(v.starter, m.user_id) and not is_blocked(v.starter, m.user_id) $$;
-- The vote, locked so two changes can't cross. Nothing at all unless the caller sent it or has a say.
create function enter_day_vote(which uuid) returns day_votes language plpgsql security definer set search_path = public as $$
declare v day_votes;
begin
  select * into v from day_votes where id = which for update;
  if day_vote_live(v) and (v.starter = auth.uid() or exists (select 1 from day_voters(which) m where m.user_id = auth.uid())) then return v; end if;
  return null;
end $$;
-- The same for whoever sent it.
create function own_day_vote(which uuid) returns day_votes language plpgsql security definer set search_path = public as $$
declare v day_votes := enter_day_vote(which);
begin if v.starter = auth.uid() then return v; end if; return null; end $$;
-- Only the parts of a stop or a day's settings a friend needs. Anything else that's sent, like where the day starts from, is left behind.
create function clean_day_stops(stops jsonb) returns jsonb language plpgsql immutable set search_path = public as $$
declare s jsonb; k text; out jsonb := '[]';
begin
  if jsonb_typeof(stops) is distinct from 'array' or length(stops::text) > 20000 then raise exception 'not valid'; end if;
  if jsonb_array_length(stops) not between 1 and 20 then raise exception 'not valid'; end if;
  for s in select x from jsonb_array_elements(stops) x loop
    if jsonb_typeof(s->'placeId') is distinct from 'string' or length(s->>'placeId') > 200 or coalesce(jsonb_typeof(s->'event'), 'string') <> 'string' then raise exception 'not valid'; end if;
    foreach k in array array['arrive', 'leave', 'travel'] loop if coalesce(s->>k, '') !~ '^\d{1,4}$' then raise exception 'not valid'; end if; end loop;
    if out @> jsonb_build_array(jsonb_build_object('placeId', s->'placeId')) then raise exception 'not valid'; end if;
    out := out || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('placeId', s->'placeId', 'arrive', (s->>'arrive')::int, 'leave', (s->>'leave')::int, 'travel', (s->>'travel')::int,
      'event', nullif(left(regexp_replace(s->>'event', '[[:cntrl:]]', '', 'g'), 120), ''))));
  end loop;
  return out;
end $$;
create function clean_day_options(o jsonb) returns jsonb language plpgsql immutable set search_path = public as $$
begin
  if jsonb_typeof(o) is distinct from 'object' or coalesce(o->>'start', '') !~ '^\d{1,4}$' or coalesce(o->>'end', '') !~ '^\d{1,4}$' or coalesce(o->>'weekday', '') !~ '^[0-6]$' or coalesce(o->>'budget', '') not in ('low', 'medium', 'high')
    or coalesce(o->>'travel', '') not in ('walk', 'transit', 'car') or coalesce(o->>'scope', 'near') not in ('one', 'near', 'city') or coalesce(o->>'date', '2000-01-01') !~ '^\d{4}-\d\d-\d\d$' then raise exception 'not valid'; end if;
  return jsonb_strip_nulls(jsonb_build_object('start', (o->>'start')::int, 'end', (o->>'end')::int, 'weekday', (o->>'weekday')::int, 'budget', o->>'budget', 'travel', o->>'travel', 'scope', o->>'scope', 'date', o->>'date'));
end $$;
-- Whether every place is on the map, in this city.
create function day_places_known(stops jsonb, in_city text) returns boolean language sql stable security definer set search_path = public as $$
  select not exists (select 1 from jsonb_array_elements(stops) s where not exists (select 1 from places p join neighborhoods h on h.id = p.neighborhood_id where p.id = s->>'placeId' and h.city_id = in_city)) $$;
-- Starting over empties the plans, so the days sent from them go too, along with any votes on other people's. Deleting the account does it by itself.
create function clear_day_votes() returns trigger language plpgsql security definer set search_path = public as $$
begin delete from day_votes where starter = new.id; delete from day_vote_members where user_id = new.id; return null; end $$;
create trigger clear_day_votes after update of resets on users for each row when (new.resets > old.resets) execute function clear_day_votes();

-- From here on, what the app can call. Each checks who is asking.
-- Gives back the vote's id, or why not: 'many', 'places' (one isn't on the map here) or 'nobody' (none of them are friends).
create function start_day_vote(trip text, called text, in_city text, with_options jsonb, with_stops jsonb, with_friends uuid[]) returns text language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); made uuid; clean jsonb; settings jsonb;
begin
  perform 1 from users where id = me for update; -- one at a time, so the limits hold
  if not found then raise exception 'no profile'; end if;
  if coalesce(length(trip), 0) not between 1 and 200 or coalesce(length(trim(called)), 0) not between 1 and 200 or not exists (select 1 from cities where id = in_city) or coalesce(cardinality(with_friends), 0) not between 1 and 9 then raise exception 'not valid'; end if;
  clean := clean_day_stops(with_stops); settings := clean_day_options(with_options);
  if not day_places_known(clean, in_city) then return 'places'; end if;
  delete from day_votes where created_at <= now() - interval '30 days';
  if (select count(*) from day_votes where starter = me and stage <> 'settled') >= 20 or (select count(*) from day_votes where starter = me) >= 60 then return 'many'; end if;
  if not exists (select 1 from unnest(with_friends) f where are_friends(me, f) and not is_blocked(me, f)) then return 'nobody'; end if;
  insert into day_votes (starter, trip_id, title, city_id, options, stops) values (me, trip, left(trim(called), 80), in_city, settings, clean) returning id into made;
  insert into day_vote_members (vote_id, user_id) select distinct made, f from unnest(with_friends) f where are_friends(me, f) and not is_blocked(me, f);
  return made::text;
end $$;
-- More friends, later on. Someone who left isn't asked again.
create function invite_to_day_vote(which uuid, who uuid[]) returns int language plpgsql security definer set search_path = public as $$
declare v day_votes := own_day_vote(which); n int;
begin
  if v.id is null or v.stage <> 'open' or coalesce(cardinality(who), 0) not between 1 and 9 then return 0; end if;
  insert into day_vote_members (vote_id, user_id) select which, f from (select distinct f from unnest(who) f where are_friends(v.starter, f) and not is_blocked(v.starter, f)
      and not exists (select 1 from day_vote_members m where m.vote_id = which and m.user_id = f) limit greatest(0, 9 - (select count(*) from day_vote_members m where m.vote_id = which and m.state = 'in'))) x on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
-- Your own yes or no to one stop, or null to take it back. With a no, somewhere to go instead if you like.
create function vote_on_day(which uuid, stop text, yes boolean, instead text default null) returns text language plpgsql security definer set search_path = public as $$
declare v day_votes := enter_day_vote(which); me uuid := auth.uid();
begin
  if v.id is null then return 'gone'; end if;
  if v.stage <> 'open' then return 'closed'; end if;
  if v.starter = me or stop is null or not v.stops @> jsonb_build_array(jsonb_build_object('placeId', stop)) then return 'no'; end if;
  if yes is null then delete from day_vote_picks p where p.vote_id = which and p.user_id = me and p.place_id = stop; return 'ok'; end if;
  if instead is not null and (yes or v.stops @> jsonb_build_array(jsonb_build_object('placeId', instead)) or not day_places_known(jsonb_build_array(jsonb_build_object('placeId', instead)), v.city_id)) then return 'no'; end if;
  insert into day_vote_picks values (which, me, stop, yes, instead) on conflict (vote_id, user_id, place_id) do update set yes = excluded.yes, instead = excluded.instead;
  return 'ok';
end $$;
-- Takes your votes with you.
create function leave_day_vote(which uuid) returns boolean language plpgsql security definer set search_path = public as $$
begin
  perform 1 from day_votes where id = which for update;
  update day_vote_members set state = 'out' where vote_id = which and user_id = auth.uid() and state = 'in';
  if not found then return false; end if;
  delete from day_vote_picks where vote_id = which and user_id = auth.uid();
  return true;
end $$;
create function remove_from_day_vote(which uuid, who uuid) returns boolean language plpgsql security definer set search_path = public as $$
declare v day_votes := own_day_vote(which);
begin
  if v.id is null then return false; end if;
  delete from day_vote_picks where vote_id = which and user_id = who;
  update day_vote_members set state = 'removed' where vote_id = which and user_id = who;
  return found;
end $$;
-- Stops the voting, or starts it again.
create function close_day_vote(which uuid, shut boolean) returns boolean language plpgsql security definer set search_path = public as $$
declare v day_votes := own_day_vote(which);
begin
  if v.id is null or v.stage = 'settled' or shut is null then return false; end if;
  update day_votes set stage = case when shut then 'closed' else 'open' end, stage_at = now() where id = which and stage <> case when shut then 'closed' else 'open' end;
  return true;
end $$;
-- Shows everyone the day as it turned out, and ends the voting. Sending it twice is harmless.
create function settle_day_vote(which uuid, with_stops jsonb) returns text language plpgsql security definer set search_path = public as $$
declare v day_votes := own_day_vote(which); clean jsonb;
begin
  if v.id is null then return 'gone'; end if;
  clean := clean_day_stops(with_stops);
  if not day_places_known(clean, v.city_id) then return 'places'; end if;
  update day_votes set stage = 'settled', stage_at = now(), final = clean where id = which;
  return 'ok';
end $$;
create function end_day_vote(which uuid) returns boolean language sql security definer set search_path = public as $$
  with x as (delete from day_votes where id = which and starter = auth.uid() returning 1) select exists (select 1 from x) $$;

-- One vote as the caller may see it: the day, and who said what. Two friends of the sender who have blocked each other don't see one another here at all.
create function read_day_vote(which uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid(); v day_votes;
begin
  select * into v from day_votes where id = which;
  if me is null or not day_vote_live(v) or not (v.starter = me or exists (select 1 from day_voters(which) m where m.user_id = me)) then return null; end if;
  return jsonb_build_object('id', v.id, 'cityId', v.city_id, 'title', v.title, 'options', v.options, 'stops', v.stops, 'final', v.final, 'stage', v.stage, 'starting', v.starter = me, 'tripId', case when v.starter = me then v.trip_id end, 'endsAt', v.created_at + interval '30 days',
    'by', (select jsonb_build_object('id', u.id, 'name', coalesce(nullif(u.name, ''), u.username), 'username', u.username) from users u where u.id = v.starter),
    'people', (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'name', coalesce(nullif(u.name, ''), u.username), 'username', u.username, 'me', u.id = me, 'out', m.state = 'out',
        'picks', (select coalesce(jsonb_object_agg(p.place_id, jsonb_strip_nulls(jsonb_build_object('yes', p.yes, 'instead', p.instead))), '{}') from day_vote_picks p where p.vote_id = which and p.user_id = u.id)) order by m.joined_at, u.id), '[]')
      from day_vote_members m join users u on u.id = m.user_id where m.vote_id = which and are_friends(v.starter, m.user_id) and not is_blocked(v.starter, m.user_id) and not is_blocked(me, m.user_id)
        and (m.state = 'in' or (m.state = 'out' and v.starter = me))));
end $$;
create function my_day_votes() returns jsonb language sql stable security definer set search_path = public as $$
  with mine as (select v.* from day_votes v where v.starter = auth.uid() union select v.* from day_vote_members m join day_votes v on v.id = m.vote_id where m.user_id = auth.uid() and m.state = 'in' and are_friends(v.starter, m.user_id) and not is_blocked(v.starter, m.user_id)),
    shown as (select v.* from mine v where day_vote_live(v) order by v.stage_at desc limit 100),
    who as (select v.id, m.user_id, (select count(*) from day_vote_picks p where p.vote_id = v.id and p.user_id = m.user_id) as n from shown v cross join lateral day_voters(v.id) m where not is_blocked(auth.uid(), m.user_id))
  select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'cityId', v.city_id, 'title', v.title, 'day', v.options->'date', 'stage', v.stage, 'starting', v.starter = auth.uid(), 'tripId', case when v.starter = auth.uid() then v.trip_id end, 'at', v.stage_at,
      'by', (select coalesce(nullif(u.name, ''), u.username) from users u where u.id = v.starter), 'stops', jsonb_array_length(v.stops),
      'mine', (select n from who w where w.id = v.id and w.user_id = auth.uid()), 'people', (select count(*) from who w where w.id = v.id), 'done', (select count(*) from who w where w.id = v.id and w.n >= jsonb_array_length(v.stops))) order by v.stage_at desc), '[]') from shown v $$;

do $$ declare f text; begin
  foreach f in array array['day_vote_live(day_votes)', 'day_voters(uuid)', 'enter_day_vote(uuid)', 'own_day_vote(uuid)', 'clean_day_stops(jsonb)', 'clean_day_options(jsonb)', 'day_places_known(jsonb, text)', 'clear_day_votes()'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f); end loop;
  foreach f in array array['start_day_vote(text, text, text, jsonb, jsonb, uuid[])', 'invite_to_day_vote(uuid, uuid[])', 'vote_on_day(uuid, text, boolean, text)', 'leave_day_vote(uuid)', 'remove_from_day_vote(uuid, uuid)', 'close_day_vote(uuid, boolean)', 'settle_day_vote(uuid, jsonb)',
    'end_day_vote(uuid)', 'read_day_vote(uuid)', 'my_day_votes()'] loop
    execute format('revoke execute on function %s from public, anon', f); execute format('grant execute on function %s to authenticated', f); end loop;
end $$;

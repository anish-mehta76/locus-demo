-- Deciding together: friends each say what they're after, swipe the same dozen places, and see where they agree.
-- Nobody can read these tables. Everything goes through the functions below, which never hand over anyone else's answers or swipes:
-- what people asked for comes out added together, and a round's results are worked out once, here, after which its swipes are deleted.
create table decisions (
  id uuid primary key default gen_random_uuid(), code text unique not null default replace(gen_random_uuid()::text, '-', ''),
  starter uuid not null references users on delete cascade, city_id text not null references cities,
  outing text not null, title text check (length(title) <= 60), day date,
  stage text not null default 'asking' check (stage in ('asking', 'swiping', 'picking', 'settled')),
  round int not null default 0, deck text[] not null default '{}', dealt text[] not null default '{}', -- this round's places, and every round's
  relaxed text[] not null default '{}', limits jsonb not null default '{}', -- what had to give to find enough places
  matches text[] not null default '{}', almost text[] not null default '{}', near_misses text[] not null default '{}', place_id text,
  created_at timestamptz not null default now(), stage_at timestamptz not null default now());
create index on decisions (starter);
create index on decisions (created_at);
create table decision_members (
  decision_id uuid references decisions on delete cascade, user_id uuid references users on delete cascade,
  state text not null check (state in ('invited', 'in', 'out', 'removed')), joined_at timestamptz not null default now(),
  answer jsonb, favorite text, primary key (decision_id, user_id));
create index on decision_members (user_id);
create table decision_votes (
  decision_id uuid, user_id uuid, place_id text, value swipe not null, primary key (decision_id, user_id, place_id),
  foreign key (decision_id, user_id) references decision_members on delete cascade);
alter table decisions enable row level security;
alter table decision_members enable row level security;
alter table decision_votes enable row level security;
revoke all on decisions, decision_members, decision_votes from anon, authenticated;

-- Used by the functions below, never by the app.
create function decision_live(d decisions) returns boolean language sql stable set search_path = public as $$ select d.id is not null and d.created_at > now() - interval '14 days' $$;
-- Whoever started it moves it along. If it has sat still for a day, anyone in it can.
create function decision_mover(d decisions) returns boolean language sql stable set search_path = public as $$ select auth.uid() = d.starter or d.stage_at < now() - interval '24 hours' $$;
-- Everyone taking part. A block with whoever started it takes someone out, from the moment it happens.
create function deciding(which uuid) returns setof decision_members language sql stable security definer set search_path = public as $$
  select m.* from decision_members m join decisions d on d.id = m.decision_id where d.id = which and m.state = 'in' and not is_blocked(d.starter, m.user_id) $$;
-- The decision, locked so two people can't change it at once. Nothing at all unless the caller is in it.
create function enter_decision(which uuid) returns decisions language plpgsql security definer set search_path = public as $$
declare d decisions;
begin
  select * into d from decisions where id = which for update;
  if decision_live(d) and exists (select 1 from deciding(which) m where m.user_id = auth.uid()) then return d; end if;
  return null;
end $$;
-- Invited or in. Both take up a seat.
create function decision_seats(which uuid) returns int language sql stable security definer set search_path = public as $$ select count(*)::int from decision_members where decision_id = which and state in ('invited', 'in') $$;

-- Works out what everyone liked, once, when the last person finishes or whoever is running it stops waiting. The swipes go straight after,
-- so someone leaving later can't change the results and give away what they said.
create function finish_decision_round(which uuid, early boolean) returns boolean language plpgsql security definer set search_path = public as $$
declare d decisions; done uuid[]; n int; everyone int; asked int;
begin
  select * into d from decisions where id = which for update;
  if d.stage is distinct from 'swiping' then return false; end if;
  select array_agg(m.user_id) filter (where (select count(*) from decision_votes v where v.decision_id = which and v.user_id = m.user_id) >= cardinality(d.deck)), count(*) into done, everyone from deciding(which) m;
  select count(*) into asked from decision_members m where m.decision_id = which and m.state = 'invited' and not is_blocked(d.starter, m.user_id);
  n := coalesce(cardinality(done), 0);
  -- One person's likes are theirs alone. In a bigger group, two people's would say too much about each of them.
  if n < 2 or (early and n < least(3, everyone)) or (not early and (n < everyone or asked > 0)) then return false; end if;
  with t as (select p.id, p.at, (select count(*) from decision_votes v where v.decision_id = which and v.place_id = p.id and v.value = 'like' and v.user_id = any (done)) as likes from unnest(d.deck) with ordinality p(id, at))
  update decisions set stage = 'picking', stage_at = now(),
    matches = array(select id from t where likes = n order by at),
    almost = case when n > 2 then array(select id from t where likes = n - 1 order by at) else '{}' end,
    near_misses = array(select id from (select id, at from t where likes < n and likes * 2 >= n order by likes desc, at limit 4) x order by at)
    where id = which;
  delete from decision_votes where decision_id = which;
  return true;
end $$;
-- When whoever started it goes, the next person takes over, or it ends if nobody is left.
create function leave_decision_as(which uuid, who uuid) returns void language plpgsql security definer set search_path = public as $$
declare d decisions; heir uuid;
begin
  select * into d from decisions where id = which for update;
  update decision_members set state = case when state = 'removed' then state else 'out' end, answer = null, favorite = null where decision_id = which and user_id = who;
  delete from decision_votes where decision_id = which and user_id = who;
  if d.starter = who then
    select m.user_id into heir from decision_members m where m.decision_id = which and m.state = 'in' and m.user_id <> who
      order by exists (select 1 from decision_members o where o.decision_id = which and o.state = 'in' and o.user_id <> who and is_blocked(o.user_id, m.user_id)), m.joined_at, m.user_id limit 1;
    if heir is null then delete from decisions where id = which; else update decisions set starter = heir where id = which; end if;
  end if;
end $$;
create function leave_every_decision() returns trigger language plpgsql security definer set search_path = public as $$
declare d uuid;
begin
  for d in select decision_id from decision_members where user_id = old.id loop perform leave_decision_as(d, old.id); end loop;
  if tg_op = 'DELETE' then return old; end if;
  delete from decision_members where user_id = old.id;
  return null;
end $$;
create trigger leave_decisions before delete on users for each row execute function leave_every_decision();
create trigger clear_decisions after update of resets on users for each row when (new.resets > old.resets) execute function leave_every_decision();

-- Everyone with a seat, as the caller may see them. Two people who have blocked each other can both be here: refusing one would tell
-- them why. So each only learns that there is somebody, without a name.
create function decision_people(which uuid) returns table (user_id uuid, name text, username text, state text, answered boolean, finished boolean, picked boolean, starter boolean, hidden boolean, joined_at timestamptz)
language sql stable security definer set search_path = public as $$
  select case when x.h then null else u.id end, case when x.h then null else coalesce(nullif(u.name, ''), u.username) end, case when x.h then null else u.username end, m.state,
    m.answer is not null, d.stage in ('picking', 'settled') or (d.stage = 'swiping' and (select count(*) from decision_votes v where v.decision_id = which and v.user_id = m.user_id) >= cardinality(d.deck)), m.favorite is not null, m.user_id = d.starter, x.h, m.joined_at
  from decisions d join decision_members m on m.decision_id = d.id join users u on u.id = m.user_id cross join lateral (select is_blocked(auth.uid(), m.user_id) as h) x
  where d.id = which and m.state in ('in', 'invited', 'out') and not is_blocked(d.starter, m.user_id) $$;

-- From here on, what the app can call. Each checks who is asking.
create function start_decision(in_city text, kind text, called text, on_day date, with_friends uuid[]) returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); made uuid;
begin
  perform 1 from users where id = me for update; -- one at a time, so the limits hold
  if not found then raise exception 'no profile'; end if;
  if kind is null or kind not in ('any', 'food', 'coffee', 'drinks', 'culture', 'outdoors', 'shows', 'shopping') or length(trim(called)) > 60 or not exists (select 1 from cities where id = in_city)
    or on_day not between current_date - 1 and current_date + 366 or coalesce(cardinality(with_friends), 0) > 9 then raise exception 'not valid'; end if;
  delete from decisions where created_at <= now() - interval '14 days';
  if (select count(*) from decisions where starter = me and stage <> 'settled') >= 20 or (select count(*) from decisions where starter = me) >= 60 then return null; end if;
  insert into decisions (starter, city_id, outing, title, day) values (me, in_city, kind, nullif(trim(called), ''), on_day) returning id into made;
  insert into decision_members (decision_id, user_id, state) values (made, me, 'in');
  insert into decision_members (decision_id, user_id, state) select distinct made, f, 'invited' from unnest(with_friends) f where are_friends(me, f) and not is_blocked(me, f);
  return made;
end $$;
-- More friends, later on. Someone who said no isn't asked again; they can still use the link.
create function invite_to_decision(which uuid, who uuid[]) returns int language plpgsql security definer set search_path = public as $$
declare d decisions := enter_decision(which); n int;
begin
  if d.id is null or d.starter <> auth.uid() or d.stage = 'settled' or coalesce(cardinality(who), 0) > 9 then return 0; end if;
  insert into decision_members (decision_id, user_id, state) select which, f, 'invited' from (select distinct f from unnest(who) f where are_friends(d.starter, f) and not is_blocked(d.starter, f)
      and not exists (select 1 from decision_members m where m.decision_id = which and m.user_id = f) limit greatest(0, 10 - decision_seats(which))) x on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
-- Through the link. Every reason it might not work looks the same.
create function join_decision(with_code text) returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); d decisions; mine text;
begin
  if not exists (select 1 from users where id = me) then return null; end if;
  select * into d from decisions where code = with_code for update;
  if not decision_live(d) or is_blocked(d.starter, me) then return null; end if;
  select state into mine from decision_members where decision_id = d.id and user_id = me;
  if mine = 'in' then return d.id; end if;
  if mine = 'removed' or (mine is distinct from 'invited' and decision_seats(d.id) >= 10) then return null; end if;
  insert into decision_members (decision_id, user_id, state) values (d.id, me, 'in') on conflict (decision_id, user_id) do update set state = 'in';
  return d.id;
end $$;
-- Says yes to an invitation from a friend.
create function accept_decision(which uuid) returns boolean language plpgsql security definer set search_path = public as $$
declare d decisions;
begin
  select * into d from decisions where id = which for update;
  if not decision_live(d) or is_blocked(d.starter, auth.uid()) then return false; end if;
  update decision_members set state = 'in' where decision_id = which and user_id = auth.uid() and state = 'invited';
  return found;
end $$;
-- Says no to an invitation, or leaves.
create function leave_decision(which uuid) returns boolean language plpgsql security definer set search_path = public as $$
begin
  perform 1 from decisions where id = which for update;
  if not exists (select 1 from decision_members where decision_id = which and user_id = auth.uid() and state in ('invited', 'in')) then return false; end if;
  perform leave_decision_as(which, auth.uid());
  return true;
end $$;
create function remove_from_decision(which uuid, who uuid) returns boolean language plpgsql security definer set search_path = public as $$
declare d decisions := enter_decision(which);
begin
  if d.id is null or d.starter <> auth.uid() or who = d.starter then return false; end if;
  perform leave_decision_as(which, who);
  update decision_members set state = 'removed' where decision_id = which and user_id = who;
  return found;
end $$;
create function end_decision(which uuid) returns boolean language sql security definer set search_path = public as $$
  with x as (delete from decisions where id = which and starter = auth.uid() returning 1) select exists (select 1 from x) $$;

-- Budget is the most they'd pay, 0 (free) to 3, or null for any. Areas are neighborhoods, none meaning anywhere.
create function answer_decision(which uuid, a jsonb) returns boolean language plpgsql security definer set search_path = public as $$
declare d decisions := enter_decision(which); k text; most int; clean jsonb := '{}';
begin
  if d.id is null or d.stage not in ('asking', 'picking') then return false; end if;
  if jsonb_typeof(a) is distinct from 'object' or length(a::text) > 2000 then raise exception 'not valid'; end if;
  if jsonb_typeof(a->'budget') = 'number' then
    if a->>'budget' !~ '^[0-3]$' then raise exception 'not valid'; end if;
    clean := jsonb_build_object('budget', a->'budget');
  elsif coalesce(jsonb_typeof(a->'budget'), 'null') <> 'null' then raise exception 'not valid'; end if;
  foreach k in array array['areas', 'wants', 'nos'] loop
    most := case k when 'areas' then 5 when 'wants' then 3 else 6 end;
    if jsonb_typeof(a->k) is distinct from 'array' then raise exception 'not valid'; end if;
    if jsonb_array_length(a->k) > most or exists (select 1 from jsonb_array_elements(a->k) x where jsonb_typeof(x) <> 'string')
      or (k <> 'areas' and exists (select 1 from jsonb_array_elements_text(a->k) x where x !~ '^[a-z-]{1,24}$'))
      or (k = 'areas' and exists (select 1 from jsonb_array_elements_text(a->k) x where not exists (select 1 from neighborhoods h where h.id = x and h.city_id = d.city_id))) then raise exception 'not valid'; end if;
    clean := clean || jsonb_build_object(k, (select coalesce(jsonb_agg(distinct x), '[]') from jsonb_array_elements_text(a->k) x));
  end loop;
  update decision_members set answer = clean where decision_id = which and user_id = auth.uid();
  return true;
end $$;
-- What everyone asked for, added together with no names, for whoever is about to deal the places: the lowest budget, how many picked each
-- area, how much each want counts (someone with three wants gives each a third), and every hard no.
create function decision_mix(which uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare d decisions := enter_decision(which);
begin
  if d.id is null or d.stage not in ('asking', 'picking') or not decision_mover(d) then return null; end if;
  return (with a as (select m.user_id, m.answer from deciding(which) m where m.answer is not null)
    select jsonb_build_object('people', (select count(*) from a), 'budget', (select min((answer->>'budget')::int) from a),
      'areas', (select coalesce(jsonb_object_agg(x, n), '{}') from (select x, count(*) as n from a, jsonb_array_elements_text(answer->'areas') x group by x) s),
      'wants', (select coalesce(jsonb_object_agg(x, n), '{}') from (select x, round(sum(1.0 / jsonb_array_length(answer->'wants')), 3) as n from a, jsonb_array_elements_text(answer->'wants') x group by x) s),
      'nos', (select coalesce(jsonb_agg(distinct x order by x), '[]') from a, jsonb_array_elements_text(answer->'nos') x)));
end $$;
-- Everyone swipes the same places, so they're set once per round and the first to arrive stands.
create function deal_decision(which uuid, for_round int, ids text[], gave text[]) returns text language plpgsql security definer set search_path = public as $$
declare d decisions := enter_decision(which);
begin
  if d.id is null then return 'gone'; end if;
  if for_round <= d.round then return 'already'; end if;
  if for_round is distinct from d.round + 1 or d.stage not in ('asking', 'picking') or not decision_mover(d) or for_round > 5
    or not exists (select 1 from deciding(which) m where m.answer is not null) then return 'no'; end if;
  if coalesce(cardinality(ids), 0) not between 2 and 15 or cardinality(ids) <> (select count(distinct x) from unnest(ids) x) or not coalesce(gave, '{}') <@ array['none', 'few', 'some', 'near', 'city', 'price', 'any', 'kind', 'dear'] or cardinality(gave) > 8 then return 'no'; end if;
  if cardinality(ids) <> (select count(*) from places p join neighborhoods h on h.id = p.neighborhood_id where p.id = any (ids) and h.city_id = d.city_id) then return 'unknown'; end if;
  update decisions set stage = 'swiping', stage_at = now(), round = for_round, deck = ids, dealt = array(select distinct x from unnest(d.dealt || ids) x order by x), matches = '{}', almost = '{}', near_misses = '{}', relaxed = coalesce(gave, '{}'),
    -- Said only when it's needed to explain what gave.
    limits = case when cardinality(gave) > 0 then jsonb_build_object('budget', (select min((m.answer->>'budget')::int) from deciding(which) m), 'areas', (select coalesce(jsonb_agg(distinct x order by x), '[]') from deciding(which) m, jsonb_array_elements_text(m.answer->'areas') x)) else '{}' end
    where id = which;
  update decision_members set favorite = null where decision_id = which;
  return 'dealt';
end $$;
-- Your own swipes, a few at a time: {"place": "like"}, or null to take one back. Sending the same ones twice is harmless.
create function vote_decision(which uuid, for_round int, picks jsonb) returns boolean language plpgsql security definer set search_path = public as $$
declare d decisions := enter_decision(which); me uuid := auth.uid();
begin
  if d.id is null or d.stage <> 'swiping' or d.round is distinct from for_round then return false; end if;
  if jsonb_typeof(picks) is distinct from 'object' or (select count(*) from jsonb_object_keys(picks)) > 15
    or exists (select 1 from jsonb_each_text(picks) x where not x.key = any (d.deck) or x.value not in ('like', 'dislike', 'unseen')) then raise exception 'not valid'; end if;
  delete from decision_votes v using jsonb_each_text(picks) x where v.decision_id = which and v.user_id = me and v.place_id = x.key and x.value is null;
  insert into decision_votes select which, me, x.key, x.value::swipe from jsonb_each_text(picks) x where x.value is not null on conflict (decision_id, user_id, place_id) do update set value = excluded.value;
  perform finish_decision_round(which, false);
  return true;
end $$;
-- Stops waiting for whoever hasn't finished.
create function close_decision(which uuid, for_round int) returns boolean language plpgsql security definer set search_path = public as $$
declare d decisions := enter_decision(which);
begin
  if d.id is null or d.round is distinct from for_round then return false; end if;
  if d.stage in ('picking', 'settled') then return true; end if; -- someone got there first
  return decision_mover(d) and finish_decision_round(which, true);
end $$;
create function favor_decision(which uuid, for_round int, place text) returns boolean language plpgsql security definer set search_path = public as $$
declare d decisions := enter_decision(which);
begin
  if d.id is null or d.stage <> 'picking' or d.round is distinct from for_round or not coalesce(place = any (d.matches || d.almost), true) then return false; end if;
  update decision_members set favorite = place where decision_id = which and user_id = auth.uid();
  return true;
end $$;
-- The last word. With no place named, draws one of the group's favorites. What people asked for has done its job by then, and goes.
create function settle_decision(which uuid, for_round int, place text) returns text language plpgsql security definer set search_path = public as $$
declare d decisions := enter_decision(which); final text := place;
begin
  if d.id is null then return null; end if;
  if d.stage = 'settled' then return d.place_id; end if;
  if d.stage <> 'picking' or d.round is distinct from for_round or not decision_mover(d) then return null; end if;
  if final is null then
    select x into final from unnest(case when cardinality(d.matches) > 0 then d.matches else d.almost end) x order by (select count(*) from deciding(which) m where m.favorite = x) desc, random() limit 1;
  end if;
  if final is null or not final = any (d.matches || d.almost) then return null; end if;
  update decisions set stage = 'settled', stage_at = now(), place_id = final where id = which;
  update decision_members set answer = null, favorite = null where decision_id = which;
  return final;
end $$;

-- One decision as the caller may see it. Someone invited sees what it's about and who asked, until they say yes.
create function read_decision(which uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); d decisions; m decision_members;
begin
  select * into d from decisions where id = which;
  if not decision_live(d) or is_blocked(d.starter, me) then return null; end if;
  select * into m from decision_members where decision_id = which and user_id = me and state in ('in', 'invited');
  if m.user_id is null then return null; end if;
  if m.state = 'in' and d.stage = 'swiping' and finish_decision_round(which, false) then select * into d from decisions where id = which; end if; -- someone who was holding it up has gone
  return jsonb_build_object('id', d.id, 'cityId', d.city_id, 'outing', d.outing, 'title', d.title, 'day', d.day, 'stage', d.stage, 'round', d.round, 'myState', m.state, 'starting', d.starter = me, 'endsAt', d.created_at + interval '14 days',
      'people', (select jsonb_agg(jsonb_build_object('id', p.user_id, 'name', p.name, 'username', p.username, 'me', coalesce(p.user_id = me, false), 'starter', p.starter, 'state', p.state, 'answered', p.answered, 'finished', p.finished, 'picked', p.picked) order by p.starter desc, p.joined_at, p.user_id) from decision_people(which) p where m.state = 'in' or p.starter))
    || case when m.state <> 'in' then '{}' else jsonb_build_object('code', d.code, 'canMove', decision_mover(d), 'deck', d.deck, 'dealt', d.dealt, 'relaxed', d.relaxed, 'limits', d.limits, 'matches', d.matches, 'almost', d.almost, 'place', d.place_id,
      'close', case when decision_mover(d) then d.near_misses else '{}' end,
      'mine', jsonb_build_object('answer', m.answer, 'favorite', m.favorite, 'votes', (select coalesce(jsonb_object_agg(v.place_id, v.value), '{}') from decision_votes v where v.decision_id = which and v.user_id = me)),
      -- How many like each best, once you've said which you do. No names.
      'tallies', case when m.favorite is null then '{}' else (select coalesce(jsonb_object_agg(favorite, n), '{}') from (select x.favorite, count(*) as n from deciding(which) x where x.favorite is not null group by x.favorite) f) end) end;
end $$;
create function my_decisions() returns jsonb language plpgsql security definer set search_path = public as $$
begin
  delete from decisions where created_at <= now() - interval '14 days';
  return (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'cityId', d.city_id, 'outing', d.outing, 'title', d.title, 'day', d.day, 'stage', d.stage, 'myState', m.state, 'starting', d.starter = auth.uid(), 'place', case when m.state = 'in' then d.place_id end, 'at', d.stage_at,
      'by', (select p.name from decision_people(d.id) p where p.starter),
      'people', (select coalesce(jsonb_agg(jsonb_build_object('name', p.name, 'me', coalesce(p.user_id = auth.uid(), false), 'state', p.state, 'answered', p.answered, 'finished', p.finished, 'picked', p.picked) order by p.joined_at, p.user_id), '[]') from decision_people(d.id) p where m.state = 'in')) order by d.stage_at desc), '[]')
    from decision_members m join decisions d on d.id = m.decision_id where m.user_id = auth.uid() and m.state in ('in', 'invited') and not is_blocked(d.starter, m.user_id));
end $$;

do $$ declare f text; begin
  foreach f in array array['decision_live(decisions)', 'decision_mover(decisions)', 'deciding(uuid)', 'enter_decision(uuid)', 'decision_seats(uuid)', 'finish_decision_round(uuid, boolean)', 'leave_decision_as(uuid, uuid)', 'leave_every_decision()', 'decision_people(uuid)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f); end loop;
  foreach f in array array['start_decision(text, text, text, date, uuid[])', 'invite_to_decision(uuid, uuid[])', 'join_decision(text)', 'accept_decision(uuid)', 'leave_decision(uuid)', 'remove_from_decision(uuid, uuid)', 'end_decision(uuid)', 'answer_decision(uuid, jsonb)',
    'decision_mix(uuid)', 'deal_decision(uuid, int, text[], text[])', 'vote_decision(uuid, int, jsonb)', 'close_decision(uuid, int)', 'favor_decision(uuid, int, text)', 'settle_decision(uuid, int, text)', 'read_decision(uuid)', 'my_decisions()'] loop
    execute format('revoke execute on function %s from public, anon', f); execute format('grant execute on function %s to authenticated', f); end loop;
end $$;

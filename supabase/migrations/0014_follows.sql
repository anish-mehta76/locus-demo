-- Following. One person follows another, and it only opens the page of the one who is followed. Two people who follow each other are friends.
-- Someone set to "everyone" can be followed at once. Anyone else is asked first. `can_see` still decides what a follower gets to look at.
create table follows (
  follower uuid references users on delete cascade, followee uuid references users on delete cascade, accepted boolean not null default false, at timestamptz not null default now(),
  primary key (follower, followee), check (follower <> followee));
create index follows_back on follows (followee, follower);
alter table follows enable row level security; -- no policies: only the functions here read or change it
revoke all on follows from anon, authenticated;
-- Friends said yes to each other, so each follows the other. A request stays a request.
insert into follows (follower, followee, accepted) select requester, addressee, accepted from friendships union all select addressee, requester, true from friendships where accepted;

create function is_following(a uuid, b uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from follows where accepted and follower = a and followee = b) $$;
create or replace function are_friends(a uuid, b uuid) returns boolean language sql stable security definer set search_path = public as $$ select is_following(a, b) and is_following(b, a) $$;
create or replace function can_see(target uuid) returns boolean language sql stable security definer set search_path = public as
$$ select coalesce(target = auth.uid() or (not coalesce(is_blocked(auth.uid(), target), false)
     and exists (select 1 from users u where u.id = target and (u.privacy = 'everyone' or (u.privacy = 'friends' and is_following(auth.uid(), target))))), false) $$;
drop table friendships;

-- "Everyone" now means anyone can follow without asking. Whoever turned activity on for friends they had picked gets to decide again.
with open_ones as (update extras e set details = jsonb_set(e.details, '{activity}', 'false') from users u where u.id = e.user_id and u.privacy = 'everyone' and e.details->'activity' = 'true' returning e.user_id)
  update users set rev = rev + 1 where id in (select user_id from open_ones);

-- ---- Following ----
create function follow_person(who uuid) returns text language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); them users; had follows;
begin
  if me is null or not exists (select 1 from users where id = me) then return 'nobody'; end if;
  if who = me then return 'self'; end if;
  select * into them from users where id = who;
  if not found or is_blocked(me, who) then return 'nobody'; end if; -- blocked looks the same as nobody
  select * into had from follows where follower = me and followee = who;
  if had.accepted then return 'friends'; end if;
  if had.follower is not null and them.privacy <> 'everyone' then return 'waiting'; end if;
  perform 1 from users where id = me for update; -- one at a time, or two at once could slip past the limits
  if (select count(*) from follows where follower = me and not accepted and followee <> who) >= 50 or (select count(*) from follows where follower = me) >= 2000 then return 'many'; end if;
  insert into follows (follower, followee, accepted) values (me, who, them.privacy = 'everyone') on conflict (follower, followee) do update set accepted = follows.accepted or excluded.accepted;
  return case when them.privacy = 'everyone' then 'following' else 'asked' end;
end $$;
create function follow_name(wanted text) returns text language sql security definer set search_path = public as $$
  select coalesce((select follow_person(id) from users where username = lower(trim(leading '@' from trim(wanted)))), 'nobody') $$;
create function unfollow(who uuid) returns boolean language plpgsql security definer set search_path = public as $$
begin
  delete from trust_settings where user_id = auth.uid() and friend_id = who;
  delete from follows where follower = auth.uid() and followee = who;
  return found;
end $$;
create function remove_follower(who uuid) returns boolean language plpgsql security definer set search_path = public as $$
begin
  delete from trust_settings where user_id = who and friend_id = auth.uid();
  delete from follows where follower = who and followee = auth.uid();
  return found;
end $$;
-- The names the app used before, for pages that were already open when this changed.
create or replace function ask_friend(wanted text) returns text language sql security definer set search_path = public as $$ select case r when 'following' then 'friends' else r end from follow_name(wanted) r $$;
create or replace function answer_friend(who uuid, yes boolean) returns boolean language plpgsql security definer set search_path = public as $$
begin
  if yes then update follows set accepted = true where follower = who and followee = auth.uid() and not is_blocked(auth.uid(), who);
  else delete from follows where follower = who and followee = auth.uid() and not accepted; end if;
  return found;
end $$;
-- Both ways at once. Blocking uses it.
create or replace function drop_friend(who uuid) returns boolean language plpgsql security definer set search_path = public as $$
declare mine boolean := unfollow(who); theirs boolean := remove_follower(who); begin return mine or theirs; end $$;
create or replace function set_trust(who uuid, on_category text, how trust_level) returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not is_following(auth.uid(), who) then return false; end if;
  delete from trust_settings where user_id = auth.uid() and friend_id = who and category = on_category;
  if how is not null then insert into trust_settings values (auth.uid(), who, on_category, how); end if;
  return true;
end $$;

-- ---- Profiles ----
create table profiles (
  user_id uuid primary key references users on delete cascade, bio text not null default '' check (length(bio) <= 150),
  photo text not null default '' check (length(photo) <= 300000), ring text not null default '' check (length(ring) <= 20), banner text not null default '' check (length(banner) <= 20),
  most int not null default 0 check (most between 0 and 100000));
alter table profiles enable row level security;
create policy own on profiles for all using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on profiles from anon, authenticated;
grant select, insert, update, delete on profiles to authenticated;

-- A small JPEG without the hidden details a camera adds, or nothing. The app takes those out; this makes sure.
create function clean_face(photo text) returns text language plpgsql immutable set search_path = public as $$
declare raw bytea;
begin
  if photo is null or length(photo) not between 100 and 300000 then return ''; end if;
  raw := decode(photo, 'base64');
  if substring(raw from 1 for 3) <> '\xffd8ff'::bytea or position('\x457869660000'::bytea in raw) > 0 or position(convert_to('http://ns.adobe.com/xap', 'UTF8') in raw) > 0 then return ''; end if;
  return translate(encode(raw, 'base64'), E'\n', '');
exception when others then return '';
end $$;
-- Rows can be written straight to the table, not only through save_my_data, so the check sits here.
create function check_profile() returns trigger language plpgsql security definer set search_path = public as $$ begin new.photo := clean_face(new.photo); return new; end $$;
create trigger check_profile before insert or update on profiles for each row execute function check_profile();
create function clear_profile() returns trigger language plpgsql security definer set search_path = public as $$
begin delete from profiles where user_id = new.id; return null; end $$;
create trigger clear_profile after update of resets on users for each row when (new.resets > old.resets) execute function clear_profile();

alter function load_my_data() rename to load_extras;
alter function save_my_data(jsonb, jsonb, int) rename to save_extras;
create function load_my_data() returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_set(r, '{data}', (r->'data') || coalesce((select jsonb_build_object('bio', bio, 'photo', photo, 'ring', ring, 'banner', banner, 'mostFriends', most) from profiles where user_id = auth.uid()),
    '{"bio": "", "photo": "", "ring": "", "banner": "", "mostFriends": 0}')) from load_extras() r $$;
create function save_my_data(d jsonb, scores jsonb, base int) returns int language plpgsql security invoker set search_path = public as $$
declare now_at int := save_extras(d, scores, base);
begin
  -- Older versions of the app don't send this. Leave what's there alone.
  if d ? 'bio' then
    insert into profiles values (auth.uid(), left(coalesce(d->>'bio', ''), 150), left(coalesce(d->>'photo', ''), 300000), left(coalesce(d->>'ring', ''), 20), left(coalesce(d->>'banner', ''), 20),
        case when jsonb_typeof(d->'mostFriends') = 'number' then least(greatest((d->>'mostFriends')::numeric, 0), 100000)::int else 0 end)
      on conflict (user_id) do update set bio = excluded.bio, photo = case when d ? 'photo' then excluded.photo else profiles.photo end, -- only sent when it changed
         ring = excluded.ring, banner = excluded.banner, most = excluded.most;
  end if;
  return now_at;
end $$;

-- ---- Reading other people ----
-- Following, being followed, or either one having asked. Enough for a name and a face, not for anything else.
create function is_connected(who uuid) returns boolean language sql stable security definer set search_path = public as $$
  select not is_blocked(auth.uid(), who) and exists (select 1 from follows where (follower = auth.uid() and followee = who) or (follower = who and followee = auth.uid())) $$;
-- A picture goes to whoever may see the rest, and to someone they've asked to follow, who should know who's asking. Asking to see somebody doesn't show theirs.
create function shows_face(who uuid) returns boolean language sql stable security definer set search_path = public as $$
  select can_see(who) or (not is_blocked(auth.uid(), who) and exists (select 1 from users where id = who and privacy <> 'me') and exists (select 1 from follows where follower = who and followee = auth.uid())) $$;
-- A name and which picture they have now, so the app only fetches pictures that changed. Checks nothing itself.
create function name_tag(who uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_strip_nulls(jsonb_build_object('id', u.id, 'username', u.username, 'name', u.name, 'homeHood', case when can_see(u.id) then u.home_neighborhood_id end,
    'face', (select left(md5(p.photo), 12) from profiles p where p.user_id = u.id and p.photo <> '' and shows_face(u.id)))) from users u where u.id = who $$;
-- Everything the person asking may see about someone. If that's nothing, their name.
create function person_card(who uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select name_tag(who) || case when not can_see(who) then '{"seen": false}' else (select jsonb_build_object(
      'seen', true, 'homeHood', u.home_neighborhood_id, 'privacy', u.privacy, 'bio', coalesce(p.bio, ''), 'ring', coalesce(p.ring, ''), 'banner', coalesce(p.banner, ''),
      'followers', (select count(*) from follows f where f.followee = who and f.accepted), 'following', (select count(*) from follows f where f.follower = who and f.accepted),
      'taste', coalesce((select scores from taste_profiles t where t.user_id = who), '{}'),
      'ratings', (select coalesce(jsonb_agg(jsonb_build_array(r.place_id, r.score)), '[]') from ratings r where r.user_id = who),
      'wants', (select coalesce(jsonb_agg(w.place_id order by w.position), '[]') from wants w where w.user_id = who),
      'guides', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'title', i.title, 'cityId', i.city_id, 'hoodIds', i.options->'hoodIds', 'options', i.options->'options',
          'plan', (i.options->'plan') || jsonb_build_object('stops', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('placeId', s.place_id, 'arrive', s.arrive, 'leave', s.leave, 'travelFromPrev', s.travel_from_prev, 'meal', s.meal)) order by s.position), '[]') from itinerary_stops s where s.itinerary_id = i.id))) order by i.created_at desc), '[]')
        from itineraries i where i.user_id = who and i.is_guide and i.is_public))
    from users u left join profiles p on p.user_id = u.id where u.id = who) end $$;
-- `friends` is everyone you follow. The name is from before following existed, and older pages still read it.
create or replace function my_people() returns jsonb language sql stable security definer set search_path = public as $$
  with f as (select case when follower = auth.uid() then followee else follower end as id, follower = auth.uid() as mine, accepted from follows
             where auth.uid() in (follower, followee) and not is_blocked(follower, followee))
  select jsonb_build_object(
    'friends', (select coalesce(jsonb_agg(c.v order by c.v->>'name'), '[]') from (select person_card(id) as v from f where mine and accepted) c),
    'followers', (select coalesce(jsonb_agg(c.v order by c.v->>'name'), '[]') from (select name_tag(id) as v from f where not mine and accepted) c),
    'incoming', (select coalesce(jsonb_agg(name_tag(id)), '[]') from f where not mine and not accepted),
    'outgoing', (select coalesce(jsonb_agg(name_tag(id)), '[]') from f where mine and not accepted),
    'trust', (select coalesce(jsonb_agg(jsonb_build_array(friend_id, category, level)), '[]') from trust_settings t where t.user_id = auth.uid() and is_following(auth.uid(), t.friend_id)),
    'blocked', (select coalesce(jsonb_agg(blocked_id), '[]') from blocks b where b.user_id = auth.uid()),
    'reported', (select coalesce(jsonb_agg(distinct r.user_id || '|' || r.place_id), '[]') from reports r where r.reporter = auth.uid())) $$;
-- One person's page. Null for anyone you can't see and have nothing to do with, the same as someone who doesn't exist.
create function person_page(who uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select case when auth.uid() is not null and who <> auth.uid() and (can_see(who) or is_connected(who)) then person_card(who) end $$;
-- Who follows them, or who they follow. Only people you could open yourself are named; the rest are only counted.
create function people_of(who uuid, side text) returns jsonb language sql stable security definer set search_path = public as $$
  with x as (select case when side = 'followers' then follower else followee end as id from follows
             where auth.uid() is not null and side in ('followers', 'following') and can_see(who) and accepted and who = case when side = 'followers' then followee else follower end),
       open_ones as (select id from x where id = auth.uid() or can_see(id) or is_connected(id) limit 200)
  select jsonb_build_object('people', (select coalesce(jsonb_agg(name_tag(id)), '[]') from open_ones), 'others', (select count(*) from x) - (select count(*) from open_ones)) $$;
-- Pictures, thirty people at a time.
create function get_faces(ids uuid[]) returns table (id uuid, face text, photo text) language sql stable security definer set search_path = public as $$
  select p.user_id, left(md5(p.photo), 12), p.photo from profiles p where p.user_id = any (ids[1:30]) and p.photo <> '' and auth.uid() is not null and shows_face(p.user_id) $$;

-- ---- What used to ask "are they friends?" and now asks "do you follow them?" ----
create or replace function sees_activity(who uuid) returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and who <> auth.uid() and is_following(auth.uid(), who) and not is_blocked(auth.uid(), who) and can_see(who)
    and coalesce((select pg_column_size(e.details) < 1000000 and e.details->'activity' = 'true' from extras e where e.user_id = who), false)
    and coalesce((select pg_column_size(h.details) < 1000000 from history h where h.user_id = who), true) $$;
create or replace function get_photos(ids text[], whose uuid default null) returns table (id text, data text) language sql stable security definer set search_path = public as $$
  select p.id, translate(encode(p.data, 'base64'), E'\n', '') from photos p
    where p.user_id = coalesce(whose, auth.uid()) and p.id = any (ids[1:12])
      and (p.user_id = auth.uid() or (is_following(auth.uid(), p.user_id) and can_see(p.user_id) and not is_blocked(auth.uid(), p.user_id)
        and exists (select 1 from extras x where x.user_id = p.user_id and x.details->'activity' = 'true' and p.id in (select journal_photos(x.details, true))))) $$;
-- One page, newest day first, from everyone you follow or from one of them. Otherwise as it was in 0010_feed.sql.
create function feed_of(only_one uuid, before text, how_many int, kind text) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare n int := least(greatest(coalesce(how_many, 20), 1), 30); f record; got jsonb; rows jsonb := '[]'; out jsonb; last jsonb;
begin
  if auth.uid() is null or kind is null or kind not in ('all', 'visits', 'saved', 'recommended') or (before is not null and before !~ '^\d{4}-\d\d-\d\d\|[0-9a-f-]{36}\|.{1,200}$') then
    return jsonb_build_object('items', '[]'::jsonb, 'next', null);
  end if;
  for f in select x.followee as id from follows x where x.follower = auth.uid() and x.accepted and (only_one is null or x.followee = only_one) and sees_activity(x.followee) order by x.followee limit 300 loop
    begin -- whatever one account has saved, it can only spoil its own part
      select jsonb_agg(y.item) into got from (
        select a.item from activity_of(f.id) a
          where (before is null or a.day collate "C" < left(before, 10) or (a.day = left(before, 10) and (f.id::text || '|' || a.place_id) collate "C" > substr(before, 12)))
            and case kind when 'visits' then a.item ? 'visit' or a.item ? 'entries' when 'saved' then a.item ? 'saved'
                  when 'recommended' then coalesce((a.item->>'score')::numeric >= 7, false) or a.item ? 'tip' or coalesce(a.item->'entries' @> '[{"again": true}]', false) else true end
          order by a.day collate "C" desc, a.place_id collate "C" limit n + 1) y;
      rows := rows || coalesce(got, '[]');
    exception when others then null;
    end;
  end loop;
  select jsonb_agg(z.item order by z.i) into out from (
    select r.value as item, row_number() over (order by (r.value->>'day') collate "C" desc, (r.value->>'userId' || '|' || (r.value->>'placeId')) collate "C") as i from jsonb_array_elements(rows) r) z where z.i <= n;
  last := out->-1;
  return jsonb_build_object('items', coalesce(out, '[]'), 'next', case when jsonb_array_length(rows) > n then (last->>'day') || '|' || (last->>'userId') || '|' || (last->>'placeId') end);
end $$;
create or replace function friend_feed(before text default null, how_many int default 20, kind text default 'all') returns jsonb language sql stable security definer set search_path = public as $$ select feed_of(null, before, how_many, kind) $$;
create function person_feed(who uuid, before text default null, how_many int default 20) returns jsonb language sql stable security definer set search_path = public as $$ select case when who is null then '{"items": [], "next": null}' else feed_of(who, before, how_many, 'all') end $$;

revoke execute on function is_following(uuid, uuid), clean_face(text), check_profile(), clear_profile(), is_connected(uuid), shows_face(uuid), name_tag(uuid), person_card(uuid), feed_of(uuid, text, int, text) from public, anon, authenticated;
do $$ declare f text; begin
  foreach f in array array['follow_person(uuid)', 'follow_name(text)', 'unfollow(uuid)', 'remove_follower(uuid)', 'load_my_data()', 'save_my_data(jsonb, jsonb, int)', 'person_page(uuid)', 'people_of(uuid, text)', 'get_faces(uuid[])', 'person_feed(uuid, text, int)'] loop
    execute format('revoke execute on function %s from public, anon', f); execute format('grant execute on function %s to authenticated', f); end loop;
end $$;

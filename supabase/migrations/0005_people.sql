-- Real friends and real ratings. Everything here goes through functions, so the app never reads other people's rows itself.
drop function place_score(text, boolean); drop function find_user(text); drop function accept_friend(uuid); drop function friend_requests();
revoke insert, delete on friendships from authenticated; -- ask_friend and the rest check blocks first

-- Asking someone who already asked you means yes. Someone who blocked you looks the same as nobody.
create function ask_friend(wanted text) returns text language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); them uuid; f friendships;
begin
  select id into them from users where username = lower(trim(leading '@' from trim(wanted)));
  if them = me then return 'self'; end if;
  if them is null or not exists (select 1 from users where id = me) or is_blocked(me, them) then return 'nobody'; end if;
  select * into f from friendships where (requester = me and addressee = them) or (requester = them and addressee = me);
  if f.accepted then return 'friends'; end if;
  if f.requester = me then return 'waiting'; end if;
  if f.requester = them then update friendships set accepted = true where requester = them and addressee = me; return 'accepted'; end if;
  if (select count(*) from friendships where requester = me and not accepted) >= 50 then return 'many'; end if;
  insert into friendships values (me, them, false) on conflict do nothing;
  return 'asked';
end $$;
create function answer_friend(who uuid, yes boolean) returns boolean language plpgsql security definer set search_path = public as $$
begin
  if yes then update friendships set accepted = true where requester = who and addressee = auth.uid() and not is_blocked(auth.uid(), who);
  else delete from friendships where requester = who and addressee = auth.uid() and not accepted; end if;
  return found;
end $$;
-- Also takes back a request you sent.
create function drop_friend(who uuid) returns boolean language plpgsql security definer set search_path = public as $$
begin
  delete from trust_settings where (user_id = auth.uid() and friend_id = who) or (user_id = who and friend_id = auth.uid());
  delete from friendships where (requester = auth.uid() and addressee = who) or (requester = who and addressee = auth.uid());
  return found;
end $$;
create function block_person(who uuid) returns boolean language plpgsql security definer set search_path = public as $$
begin
  if who = auth.uid() then return false; end if;
  insert into blocks select auth.uid(), id from users where id = who on conflict do nothing;
  perform drop_friend(who);
  return true;
end $$;
create function unblock_everyone() returns boolean language sql security definer set search_path = public as $$ delete from blocks where user_id = auth.uid(); select true $$;
create function set_trust(who uuid, on_category text, how trust_level) returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not are_friends(auth.uid(), who) then return false; end if;
  delete from trust_settings where user_id = auth.uid() and friend_id = who and category = on_category;
  if how is not null then insert into trust_settings values (auth.uid(), who, on_category, how); end if;
  return true;
end $$;
create function report_tip(who uuid, place text) returns boolean language sql security definer set search_path = public as $$
  insert into reports (reporter, user_id, place_id, reason) select auth.uid(), r.user_id, r.place_id, r.tip from ratings r
    where r.user_id = who and r.place_id = place and r.tip is not null and who <> auth.uid() and can_see(who)
      and not exists (select 1 from reports x where x.reporter = auth.uid() and x.user_id = who and x.place_id = place);
  select true $$;

-- Everyone you're connected to. A friend who keeps things private gives their name and nothing more.
create function my_people() returns jsonb language sql stable security definer set search_path = public as $$
  with f as (select u.*, x.accepted, x.addressee = auth.uid() as incoming, can_see(u.id) as seen
             from friendships x join users u on u.id = case when x.requester = auth.uid() then x.addressee else x.requester end
             where auth.uid() in (x.requester, x.addressee) and not is_blocked(x.requester, x.addressee))
  select jsonb_build_object(
    'friends', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'username', username, 'name', name, 'seen', seen) || case when not seen then '{}' else jsonb_build_object(
        'homeHood', home_neighborhood_id, 'privacy', privacy,
        'taste', coalesce((select scores from taste_profiles t where t.user_id = f.id), '{}'),
        'ratings', (select coalesce(jsonb_agg(jsonb_build_array(r.place_id, r.score)), '[]') from ratings r where r.user_id = f.id),
        'wants', (select coalesce(jsonb_agg(w.place_id order by w.position), '[]') from wants w where w.user_id = f.id),
        'guides', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'title', i.title, 'cityId', i.city_id, 'hoodIds', i.options->'hoodIds', 'options', i.options->'options',
            'plan', (i.options->'plan') || jsonb_build_object('stops', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('placeId', s.place_id, 'arrive', s.arrive, 'leave', s.leave, 'travelFromPrev', s.travel_from_prev, 'meal', s.meal)) order by s.position), '[]') from itinerary_stops s where s.itinerary_id = i.id))) order by i.created_at desc), '[]')
          from itineraries i where i.user_id = f.id and i.is_guide and i.is_public)) end order by name), '[]') from f where accepted),
    'incoming', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'username', username, 'name', name)), '[]') from f where not accepted and incoming),
    'outgoing', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'username', username, 'name', name)), '[]') from f where not accepted and not incoming),
    'trust', (select coalesce(jsonb_agg(jsonb_build_array(friend_id, category, level)), '[]') from trust_settings t where t.user_id = auth.uid() and are_friends(auth.uid(), t.friend_id)),
    'blocked', (select coalesce(jsonb_agg(blocked_id), '[]') from blocks b where b.user_id = auth.uid()),
    'reported', (select coalesce(jsonb_agg(distinct r.user_id || '|' || r.place_id), '[]') from reports r where r.reporter = auth.uid())) $$;

-- Averages for every rated place in a city, leaving out your own rating, which the app adds itself.
-- Ratings you can't see count only in groups of three or more. Locals and visitors are separate groups, or comparing the two averages
-- would give one person away. People you've blocked stay in as "can't see", or blocking someone and looking again would do the same.
create function city_ratings(in_city text) returns jsonb language sql stable security definer set search_path = public as $$
  with r as (select x.user_id, x.place_id, x.score, x.tip, x.created_at, p.neighborhood_id as hood, can_see(x.user_id) as seen
             from ratings x join places p on p.id = x.place_id join neighborhoods h on h.id = p.neighborhood_id
             where h.city_id = in_city and x.user_id <> auth.uid()),
       l as (select user_id, hood, is_local(user_id, hood) as local from (select distinct user_id, hood from r) d),
       g as (select r.*, l.local, count(*) filter (where not seen) over (partition by place_id, l.local) as hidden from r join l using (user_id, hood)),
       k as (select * from g where seen or hidden >= 3),
       t as (select g.*, row_number() over (partition by place_id order by local desc, created_at desc) as n from g where seen and tip is not null)
  select jsonb_build_object(
    'scores', (select coalesce(jsonb_object_agg(place_id, v), '{}') from (select place_id, jsonb_build_array(round(avg(score) filter (where local), 1), count(*) filter (where local), round(avg(score), 1), count(*)) as v from k group by place_id) s),
    'tips', (select coalesce(jsonb_agg(jsonb_build_object('userId', t.user_id, 'name', u.name, 'username', u.username, 'placeId', t.place_id, 'score', t.score, 'tip', t.tip, 'local', t.local)), '[]') from t join users u on u.id = t.user_id where t.n <= 5)) $$;

revoke execute on function ask_friend(text), answer_friend(uuid, boolean), drop_friend(uuid), block_person(uuid), unblock_everyone(), set_trust(uuid, text, trust_level), report_tip(uuid, text), my_people(), city_ratings(text) from public, anon;
grant execute on function ask_friend(text), answer_friend(uuid, boolean), drop_friend(uuid), block_person(uuid), unblock_everyone(), set_trust(uuid, text, trust_level), report_tip(uuid, text), my_people(), city_ratings(text) to authenticated;

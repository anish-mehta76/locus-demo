-- Accounts and saving. The app talks to the database only through the functions at the bottom.
alter table users add constraint username_shape check (username ~ '^[a-z0-9_]{3,20}$'); -- find_user searches in lowercase
alter table users add column rev int not null default 0; -- goes up with every save, so two devices can't overwrite each other
create table home_picks ( -- three favorites and three least favorites from onboarding
  user_id uuid references users on delete cascade, place_id text references places on delete cascade, loved boolean not null, position int not null, primary key (user_id, place_id));
alter table itineraries add column client_id text not null default gen_random_uuid()::text, add column position int not null default 0, add unique (user_id, client_id);
alter table itinerary_stops add column meal text check (meal in ('lunch', 'dinner'));
-- Where someone starts and ends (often a hotel or home) and what they swiped stay private, even when the plan is public.
create table itinerary_private (itinerary_id uuid primary key references itineraries on delete cascade, details jsonb not null);

alter table home_picks enable row level security;
alter table itinerary_private enable row level security;
create policy own on home_picks for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own on itinerary_private for all using (exists (select 1 from itineraries i where i.id = itinerary_id and i.user_id = auth.uid())) with check (exists (select 1 from itineraries i where i.id = itinerary_id and i.user_id = auth.uid()));

-- Say exactly who can touch what. Row rules above still decide which rows.
revoke all on all tables in schema public from anon, authenticated;
grant select on cities, neighborhoods, places, itineraries, itinerary_stops, guides to anon, authenticated;
grant select on users to authenticated;
grant insert (id, username, name), update (username, name, home_neighborhood_id, privacy, rev) on users to authenticated;
grant select, insert, update, delete on taste_profiles, swipes, checkins, ratings, trust_settings, blocks, itineraries, itinerary_stops, home_picks, itinerary_private to authenticated;
grant select, insert, delete on friendships to authenticated;
grant insert on reports to authenticated;

create function claim_username(wanted text) returns text language sql security invoker set search_path = public as $$
  insert into users (id, username, name) values (auth.uid(), lower(trim(wanted)), '') on conflict (id) do update set username = excluded.username returning username $$;

-- Who is asking, and who you've asked. Names only: their profile stays closed until both say yes.
create function friend_requests() returns table (id uuid, username text, name text, incoming boolean) language sql stable security definer set search_path = public as $$
  select u.id, u.username, u.name, f.addressee = auth.uid() from friendships f join users u on u.id = case when f.addressee = auth.uid() then f.requester else f.addressee end
  where not f.accepted and auth.uid() in (f.requester, f.addressee) and not is_blocked(f.requester, f.addressee) $$;

create function load_my_data() returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object('rev', u.rev, 'username', u.username, 'onboarded', u.home_neighborhood_id is not null, 'data', jsonb_build_object(
    'name', u.name, 'homeHood', u.home_neighborhood_id, 'privacy', u.privacy,
    'favorites', (select coalesce(jsonb_agg(place_id order by position), '[]') from home_picks where user_id = u.id and loved),
    'least', (select coalesce(jsonb_agg(place_id order by position), '[]') from home_picks where user_id = u.id and not loved),
    'swipes', (select coalesce(jsonb_object_agg(place_id, value), '{}') from swipes where user_id = u.id),
    'overrides', coalesce((select overrides from taste_profiles where user_id = u.id), '{}'),
    'checkins', (select coalesce(jsonb_agg(place_id order by created_at), '[]') from checkins where user_id = u.id),
    'ranking', (select jsonb_object_agg(b, (select coalesce(jsonb_agg(place_id order by position), '[]') from ratings where user_id = u.id and bucket = b)) from unnest(enum_range(null::bucket)) b),
    'tips', (select coalesce(jsonb_object_agg(place_id, tip), '{}') from ratings where user_id = u.id and tip is not null),
    'trips', (select coalesce(jsonb_agg(jsonb_strip_nulls(i.options || coalesce(p.details, '{}') || jsonb_build_object(
        'id', i.client_id, 'title', i.title, 'cityId', i.city_id, 'guide', case when i.is_guide then case when i.is_public then 'public' else 'private' end end,
        'options', (i.options->'options') || coalesce(p.details->'options', '{}'),
        'plan', (i.options->'plan') || jsonb_build_object('stops', (select coalesce(jsonb_agg(jsonb_build_object('placeId', s.place_id, 'arrive', s.arrive, 'leave', s.leave, 'travelFromPrev', s.travel_from_prev, 'meal', s.meal) order by s.position), '[]') from itinerary_stops s where s.itinerary_id = i.id))
      )) order by i.position), '[]') from itineraries i left join itinerary_private p on p.itinerary_id = i.id where i.user_id = u.id)))
  from users u where u.id = auth.uid() $$;

-- Saves everything or nothing. `base` is the rev this device last saw; if another device saved since, it must load first.
create function save_my_data(d jsonb, scores jsonb, base int) returns int language plpgsql security invoker set search_path = public as $$
declare me uuid := auth.uid(); seen int; b bucket; t record; tid uuid;
begin
  select rev into seen from users where id = me for update;
  if seen is null then raise exception 'no profile'; end if;
  if seen <> base then raise exception 'stale' using errcode = 'PT409'; end if;
  update users set name = d->>'name', home_neighborhood_id = d->>'homeHood', privacy = (d->>'privacy')::privacy, rev = seen + 1 where id = me;
  insert into taste_profiles values (me, scores, d->'overrides') on conflict (user_id) do update set scores = excluded.scores, overrides = excluded.overrides;

  delete from home_picks where user_id = me;
  insert into home_picks select me, x.id, true, x.i from jsonb_array_elements_text(d->'favorites') with ordinality x(id, i);
  insert into home_picks select me, x.id, false, x.i from jsonb_array_elements_text(d->'least') with ordinality x(id, i);
  delete from swipes where user_id = me;
  insert into swipes select me, key, value::swipe from jsonb_each_text(d->'swipes');

  delete from checkins where user_id = me and not (d->'checkins' ? place_id);
  insert into checkins select me, x.id, now() + x.i * interval '1 microsecond' from jsonb_array_elements_text(d->'checkins') with ordinality x(id, i) on conflict do nothing;
  foreach b in array enum_range(null::bucket) loop
    perform save_pile(b, array(select jsonb_array_elements_text(d->'ranking'->b::text)));
  end loop;
  update ratings set tip = d->'tips'->>place_id where user_id = me and tip is distinct from d->'tips'->>place_id;

  delete from itineraries where user_id = me and client_id not in (select x->>'id' from jsonb_array_elements(d->'trips') x);
  for t in select x.v, x.i from jsonb_array_elements(d->'trips') with ordinality x(v, i) loop
    insert into itineraries (user_id, client_id, position, city_id, title, is_guide, is_public, options)
      values (me, t.v->>'id', t.i, t.v->>'cityId', t.v->>'title', t.v ? 'guide', coalesce(t.v->>'guide' = 'public', false),
        jsonb_build_object('mode', t.v->'mode', 'hoodIds', t.v->'hoodIds', 'options', (t.v->'options') - 'startPoint' - 'endPoint', 'plan', (t.v->'plan') - 'stops'))
      on conflict (user_id, client_id) do update set position = excluded.position, city_id = excluded.city_id, title = excluded.title, is_guide = excluded.is_guide, is_public = excluded.is_public, options = excluded.options
      returning id into tid;
    insert into itinerary_private values (tid, jsonb_build_object('swipes', t.v->'swipes', 'must', t.v->'must', 'later', t.v->'later', 'view', t.v->'view', 'startName', t.v->'startName', 'endName', t.v->'endName',
        'options', jsonb_strip_nulls(jsonb_build_object('startPoint', t.v->'options'->'startPoint', 'endPoint', t.v->'options'->'endPoint'))))
      on conflict (itinerary_id) do update set details = excluded.details;
    delete from itinerary_stops where itinerary_id = tid;
    insert into itinerary_stops (itinerary_id, position, place_id, arrive, leave, travel_from_prev, meal)
      select tid, x.i, x.v->>'placeId', (x.v->>'arrive')::int, (x.v->>'leave')::int, (x.v->>'travelFromPrev')::int, x.v->>'meal' from jsonb_array_elements(t.v->'plan'->'stops') with ordinality x(v, i);
  end loop;
  return seen + 1;
end $$;
revoke execute on function claim_username(text), friend_requests(), load_my_data(), save_my_data(jsonb, jsonb, int) from public, anon;
grant execute on function claim_username(text), friend_requests(), load_my_data(), save_my_data(jsonb, jsonb, int) to authenticated;

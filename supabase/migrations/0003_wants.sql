-- The "want to go" list, and plans people arrange themselves.
create table wants (user_id uuid references users on delete cascade, place_id text references places on delete cascade, position int not null, primary key (user_id, place_id));
alter table wants enable row level security;
create policy see on wants for select using (can_see(user_id));
create policy own on wants for all using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on wants from anon, authenticated;
grant select, insert, update, delete on wants to authenticated;

create or replace function load_my_data() returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object('rev', u.rev, 'username', u.username, 'onboarded', u.home_neighborhood_id is not null, 'data', jsonb_build_object(
    'name', u.name, 'homeHood', u.home_neighborhood_id, 'privacy', u.privacy,
    'favorites', (select coalesce(jsonb_agg(place_id order by position), '[]') from home_picks where user_id = u.id and loved),
    'least', (select coalesce(jsonb_agg(place_id order by position), '[]') from home_picks where user_id = u.id and not loved),
    'swipes', (select coalesce(jsonb_object_agg(place_id, value), '{}') from swipes where user_id = u.id),
    'overrides', coalesce((select overrides from taste_profiles where user_id = u.id), '{}'),
    'checkins', (select coalesce(jsonb_agg(place_id order by created_at), '[]') from checkins where user_id = u.id),
    'wants', (select coalesce(jsonb_agg(place_id order by position), '[]') from wants where user_id = u.id),
    'ranking', (select jsonb_object_agg(b, (select coalesce(jsonb_agg(place_id order by position), '[]') from ratings where user_id = u.id and bucket = b)) from unnest(enum_range(null::bucket)) b),
    'tips', (select coalesce(jsonb_object_agg(place_id, tip), '{}') from ratings where user_id = u.id and tip is not null),
    'trips', (select coalesce(jsonb_agg(jsonb_strip_nulls(i.options || coalesce(p.details, '{}') || jsonb_build_object(
        'id', i.client_id, 'title', i.title, 'cityId', i.city_id, 'guide', case when i.is_guide then case when i.is_public then 'public' else 'private' end end,
        'options', (i.options->'options') || coalesce(p.details->'options', '{}'),
        'plan', (i.options->'plan') || jsonb_build_object('stops', (select coalesce(jsonb_agg(jsonb_build_object('placeId', s.place_id, 'arrive', s.arrive, 'leave', s.leave, 'travelFromPrev', s.travel_from_prev, 'meal', s.meal) order by s.position), '[]') from itinerary_stops s where s.itinerary_id = i.id))
      )) order by i.position), '[]') from itineraries i left join itinerary_private p on p.itinerary_id = i.id where i.user_id = u.id)))
  from users u where u.id = auth.uid() $$;

create or replace function save_my_data(d jsonb, scores jsonb, base int) returns int language plpgsql security invoker set search_path = public as $$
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
  delete from wants where user_id = me;
  insert into wants select me, x.id, x.i from jsonb_array_elements_text(coalesce(d->'wants', '[]')) with ordinality x(id, i);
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
    -- Anything about a plan that isn't in the public row above is kept here, so a new kind of detail is private and never dropped.
    insert into itinerary_private values (tid, (t.v - array['id', 'title', 'cityId', 'guide', 'mode', 'hoodIds', 'plan', 'options'])
        || jsonb_build_object('options', jsonb_strip_nulls(jsonb_build_object('startPoint', t.v->'options'->'startPoint', 'endPoint', t.v->'options'->'endPoint'))))
      on conflict (itinerary_id) do update set details = excluded.details;
    delete from itinerary_stops where itinerary_id = tid;
    insert into itinerary_stops (itinerary_id, position, place_id, arrive, leave, travel_from_prev, meal)
      select tid, x.i, x.v->>'placeId', (x.v->>'arrive')::int, (x.v->>'leave')::int, (x.v->>'travelFromPrev')::int, x.v->>'meal' from jsonb_array_elements(t.v->'plan'->'stops') with ordinality x(v, i);
  end loop;
  return seen + 1;
end $$;

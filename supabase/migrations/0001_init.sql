-- Localist schema. Privacy is enforced here, not just in the app.
create type privacy as enum ('everyone', 'friends', 'me');
create type trust_level as enum ('low', 'medium', 'high');
create type bucket as enum ('great', 'fine', 'no');
create type swipe as enum ('like', 'dislike', 'unseen');

create table cities (id text primary key, name text not null, state text not null, population int, lat float8 not null, lng float8 not null);
create table neighborhoods (id text primary key, city_id text not null references cities, name text not null, borough text, lat float8 not null, lng float8 not null);
create table places (
  id text primary key, neighborhood_id text not null references neighborhoods, name text not null, category text not null, kind text not null,
  price int not null check (price between 0 and 4), opens int not null, closes int not null, closed_days int[] not null default '{}',
  minutes int not null, blurb text, address text, lat float8 not null, lng float8 not null, is_demo boolean not null default false);
create table users (
  id uuid primary key references auth.users on delete cascade, username text unique not null, name text not null,
  home_neighborhood_id text references neighborhoods, privacy privacy not null default 'friends', is_demo boolean not null default false);
create table taste_profiles (user_id uuid primary key references users on delete cascade, scores jsonb not null default '{}', overrides jsonb not null default '{}');
create table swipes (user_id uuid references users on delete cascade, place_id text references places on delete cascade, value swipe not null, primary key (user_id, place_id));
create table checkins (user_id uuid references users on delete cascade, place_id text references places on delete cascade, created_at timestamptz not null default now(), primary key (user_id, place_id));
create table ratings (
  user_id uuid, place_id text, bucket bucket not null, position int not null check (position > 0),
  score numeric(3,1) not null, tip text check (length(tip) <= 140), created_at timestamptz not null default now(),
  primary key (user_id, place_id), foreign key (user_id, place_id) references checkins on delete cascade, -- you can only rank where you've been
  check (case bucket when 'great' then score between 7 and 10 when 'fine' then score between 4 and 6.9 else score between 1 and 3.9 end));
create table friendships (
  requester uuid references users on delete cascade, addressee uuid references users on delete cascade, accepted boolean not null default false,
  primary key (requester, addressee), check (requester <> addressee));
create unique index one_friendship_per_pair on friendships (least(requester, addressee), greatest(requester, addressee));
create table trust_settings (user_id uuid references users on delete cascade, friend_id uuid references users on delete cascade, category text, level trust_level not null, primary key (user_id, friend_id, category));
create table blocks (user_id uuid references users on delete cascade, blocked_id uuid references users on delete cascade, primary key (user_id, blocked_id));
create table reports (id bigint generated always as identity primary key, reporter uuid not null references users on delete cascade, user_id uuid not null, place_id text, reason text, created_at timestamptz not null default now());
create table itineraries (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references users on delete cascade, city_id text not null references cities,
  title text not null, options jsonb not null, is_guide boolean not null default false, is_public boolean not null default false, created_at timestamptz not null default now());
create table itinerary_stops (itinerary_id uuid references itineraries on delete cascade, position int, place_id text not null references places, arrive int not null, leave int not null, travel_from_prev int not null, primary key (itinerary_id, position));
create view guides with (security_invoker = true) as select * from itineraries where is_guide;

create function are_friends(a uuid, b uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from friendships where accepted and ((requester = a and addressee = b) or (requester = b and addressee = a))) $$;
create function is_blocked(a uuid, b uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from blocks where (user_id = a and blocked_id = b) or (user_id = b and blocked_id = a)) $$;
create function can_see(target uuid) returns boolean language sql stable security definer set search_path = public as
$$ select coalesce(target = auth.uid() or (not coalesce(is_blocked(auth.uid(), target), false)
     and exists (select 1 from users u where u.id = target and (u.privacy = 'everyone' or (u.privacy = 'friends' and are_friends(auth.uid(), target))))), false) $$;
create function is_local(target uuid, hood text) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from users where id = target and home_neighborhood_id = hood)
     or (select floor(100.0 * count(c.place_id) / greatest(count(*), 1)) >= 55 from places p left join checkins c on c.place_id = p.id and c.user_id = target where p.neighborhood_id = hood) $$;

-- The only way to get averages. Hidden ratings count only in groups of three or more, so nobody can work one out.
create function place_score(place text, locals_only boolean default true) returns table (score numeric, count bigint)
language sql stable security definer set search_path = public as $$
  with r as (select x.score, can_see(x.user_id) as seen from ratings x join places p on p.id = x.place_id
             where x.place_id = place and (not locals_only or is_local(x.user_id, p.neighborhood_id)) and not coalesce(is_blocked(auth.uid(), x.user_id), false)),
       k as (select * from r where seen or (select count(*) from r where not seen) >= 3)
  select case when count(*) >= 3 then round(avg(k.score), 1) end, count(*) from k $$;
-- Friend search returns a username and nothing else.
create function find_user(q text) returns table (id uuid, username text) language sql stable security definer set search_path = public as
$$ select id, username from users where username = lower(q) and not coalesce(is_blocked(auth.uid(), id), false) and auth.uid() is not null $$;
create function accept_friend(who uuid) returns void language sql security definer set search_path = public as
$$ update friendships set accepted = true where requester = who and addressee = auth.uid() $$;
-- People rank by comparing, so the app sends one pile in order and the scores follow from position. Same math as src/logic/ranking.ts.
create function save_pile(pile bucket, ids text[]) returns void language plpgsql security invoker set search_path = public as $$
declare low numeric := case pile when 'great' then 7 when 'fine' then 4 else 1 end; high numeric := case pile when 'great' then 10 when 'fine' then 6.9 else 3.9 end; n int := coalesce(array_length(ids, 1), 0);
begin
  delete from ratings where user_id = auth.uid() and bucket = pile and not (place_id = any (ids));
  insert into ratings (user_id, place_id, bucket, position, score)
    select auth.uid(), x.id, pile, x.i, round(high - (high - low) * (x.i - 0.5) / n, 1) from unnest(ids) with ordinality as x(id, i)
  on conflict (user_id, place_id) do update set bucket = excluded.bucket, position = excluded.position, score = excluded.score;
end $$;
create function delete_my_account() returns void language sql security definer set search_path = public as $$ delete from auth.users where id = auth.uid() $$;
revoke execute on function is_local(uuid, text), are_friends(uuid, uuid), is_blocked(uuid, uuid), delete_my_account(), accept_friend(uuid), save_pile(bucket, text[]) from public, anon, authenticated;
grant execute on function delete_my_account(), accept_friend(uuid), save_pile(bucket, text[]) to authenticated;

do $$ declare t text; begin
  foreach t in array array['cities','neighborhoods','places','users','taste_profiles','swipes','checkins','ratings','friendships','trust_settings','blocks','reports','itineraries','itinerary_stops'] loop
    execute format('alter table %I enable row level security', t); end loop;
  foreach t in array array['cities','neighborhoods','places'] loop execute format('create policy read_all on %I for select using (true)', t); end loop;
  foreach t in array array['taste_profiles','checkins','ratings'] loop
    execute format('create policy see on %I for select using (can_see(user_id))', t); end loop;
  foreach t in array array['taste_profiles','swipes','checkins','ratings','trust_settings','blocks','itineraries'] loop
    execute format('create policy own on %I for all using (user_id = auth.uid()) with check (user_id = auth.uid())', t); end loop;
end $$;
create policy see on users for select using (can_see(id));
create policy join_self on users for insert with check (id = auth.uid());
create policy edit_self on users for update using (id = auth.uid()) with check (id = auth.uid());
create policy mine on friendships for select using (auth.uid() in (requester, addressee));
create policy ask on friendships for insert with check (requester = auth.uid() and not accepted);
create policy leave on friendships for delete using (auth.uid() in (requester, addressee));
create policy file on reports for insert with check (reporter = auth.uid());
create policy shared on itineraries for select using (is_public);
create policy see on itinerary_stops for select using (exists (select 1 from itineraries i where i.id = itinerary_id));
create policy own on itinerary_stops for all using (exists (select 1 from itineraries i where i.id = itinerary_id and i.user_id = auth.uid())) with check (exists (select 1 from itineraries i where i.id = itinerary_id and i.user_id = auth.uid()));

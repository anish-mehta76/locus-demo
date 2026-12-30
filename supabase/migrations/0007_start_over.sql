-- "Start over": empties an account and keeps the account itself, with its username, friends, blocks and privacy choice.
-- `resets` counts how often, so another device can tell that its copy is from before and must be thrown away, not saved again.
alter table users add column resets int not null default 0;

create function reset_my_data() returns int language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); n int;
begin
  update users set home_neighborhood_id = null, rev = rev + 1, resets = resets + 1 where id = me returning resets into n;
  if n is null then raise exception 'no profile'; end if;
  delete from itineraries where user_id = me; -- their stops and private details go with them
  delete from checkins where user_id = me; -- ratings and tips go with them
  delete from home_picks where user_id = me;
  delete from swipes where user_id = me;
  delete from wants where user_id = me;
  delete from taste_profiles where user_id = me;
  delete from history where user_id = me;
  return n;
end $$;

create or replace function load_my_data() returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_set(r, '{data}', (r->'data') || coalesce((select details from history where user_id = auth.uid()), '{}')) || jsonb_build_object('resets', (select resets from users where id = auth.uid())) from load_profile() r $$;
create or replace function save_my_data(d jsonb, scores jsonb, base int) returns int language plpgsql security invoker set search_path = public as $$
declare now_at int;
begin
  -- A device that hasn't heard about the last reset has to load first. Versions of the app too old to know about resets stay locked out until they update.
  if (select resets from users where id = auth.uid()) <> coalesce((d->>'resets')::int, 0) then raise exception 'stale' using errcode = 'PT409'; end if;
  now_at := save_profile(d, scores, base);
  -- Older versions of the app don't send this. Leave what's there alone.
  if d ? 'visits' then
    insert into history values (auth.uid(), jsonb_build_object('when', d->'when', 'visits', d->'visits', 'duels', d->'duels', 'overrideAt', d->'overrideAt'))
      on conflict (user_id) do update set details = excluded.details;
  end if;
  return now_at;
end $$;
revoke execute on function reset_my_data() from public, anon;
grant execute on function reset_my_data() to authenticated;

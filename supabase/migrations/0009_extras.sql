-- The journal, people's own lists, challenges, and whether friends may see activity.
-- Private like `history`: nobody else can read a row. 0010_feed.sql picks out what someone has chosen to share.
create table extras (user_id uuid primary key references users on delete cascade, details jsonb not null);
alter table extras enable row level security;
create policy own on extras for all using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on extras from anon, authenticated;
grant select, insert, update, delete on extras to authenticated;

alter function load_my_data() rename to load_history;
alter function save_my_data(jsonb, jsonb, int) rename to save_history;
create function load_my_data() returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_set(r, '{data}', (r->'data') || coalesce((select details from extras where user_id = auth.uid()), '{}')) from load_history() r $$;
create function save_my_data(d jsonb, scores jsonb, base int) returns int language plpgsql security invoker set search_path = public as $$
declare now_at int := save_history(d, scores, base);
begin
  -- Older versions of the app don't send this. Leave what's there alone.
  if d ? 'journal' then
    insert into extras values (auth.uid(), jsonb_build_object('journal', d->'journal', 'lists', d->'lists', 'challenges', d->'challenges', 'activity', d->'activity'))
      on conflict (user_id) do update set details = excluded.details;
  end if;
  return now_at;
end $$;
revoke execute on function load_my_data(), save_my_data(jsonb, jsonb, int) from public, anon;
grant execute on function load_my_data(), save_my_data(jsonb, jsonb, int) to authenticated;

-- Starting over raises `resets`. Whatever hangs off an account clears itself when that happens.
create function clear_extras() returns trigger language plpgsql security definer set search_path = public as $$
begin delete from extras where user_id = new.id; return null; end $$;
revoke execute on function clear_extras() from public, anon, authenticated;
create trigger clear_extras after update of resets on users for each row when (new.resets > old.resets) execute function clear_extras();

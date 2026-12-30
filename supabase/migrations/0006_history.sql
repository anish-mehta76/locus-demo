-- When someone went to places, and their answers to "which would you go back to?". Private: friends never see any of it.
create table history (user_id uuid primary key references users on delete cascade, details jsonb not null);
alter table history enable row level security;
create policy own on history for all using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on history from anon, authenticated;
grant select, insert, update, delete on history to authenticated;

-- Loading and saving work as before, with this added on top.
alter function load_my_data() rename to load_profile;
alter function save_my_data(jsonb, jsonb, int) rename to save_profile;
create function load_my_data() returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_set(r, '{data}', (r->'data') || coalesce((select details from history where user_id = auth.uid()), '{}')) from load_profile() r $$;
create function save_my_data(d jsonb, scores jsonb, base int) returns int language plpgsql security invoker set search_path = public as $$
declare now_at int := save_profile(d, scores, base);
begin
  -- Older versions of the app don't send this. Leave what's there alone.
  if d ? 'visits' then
    insert into history values (auth.uid(), jsonb_build_object('when', d->'when', 'visits', d->'visits', 'duels', d->'duels', 'overrideAt', d->'overrideAt'))
      on conflict (user_id) do update set details = excluded.details;
  end if;
  return now_at;
end $$;
revoke execute on function load_my_data(), save_my_data(jsonb, jsonb, int) from public, anon;
grant execute on function load_my_data(), save_my_data(jsonb, jsonb, int) to authenticated;

-- Lists several people build together: places, the day each is for, votes and short notes. Only the people on a list can see it.
-- Every change is its own small function that locks the list first, so two people changing things at once both get what they asked for.
create table shared_lists (
  id uuid primary key default gen_random_uuid(), owner uuid not null references users on delete cascade, title text not null check (length(title) between 1 and 60),
  city_id text references cities, starts date check (starts between '2000-01-01' and '2100-01-01'), days int not null default 1 check (days between 1 and 14),
  code text not null unique default replace(gen_random_uuid()::text, '-', ''), created_at timestamptz not null default now());
create table shared_list_members (list_id uuid references shared_lists on delete cascade, user_id uuid references users on delete cascade, joined_at timestamptz not null default clock_timestamp(), primary key (list_id, user_id));
create table shared_list_items ( -- `removed_at` is set for a short while so a removal can be undone with its votes and notes
  list_id uuid references shared_lists on delete cascade, place_id text references places on delete cascade, added_by uuid references users on delete set null, added_at timestamptz not null default clock_timestamp(),
  day int check (day between 1 and 14), position int not null default 0, removed_at timestamptz, removed_by uuid references users on delete set null, primary key (list_id, place_id));
create table shared_list_votes (list_id uuid, place_id text, user_id uuid references users on delete cascade, primary key (list_id, place_id, user_id), foreign key (list_id, place_id) references shared_list_items on delete cascade);
create table shared_list_notes (
  id uuid primary key default gen_random_uuid(), list_id uuid not null, place_id text not null, user_id uuid not null references users on delete cascade, body text not null check (length(body) between 1 and 280),
  created_at timestamptz not null default clock_timestamp(), foreign key (list_id, place_id) references shared_list_items on delete cascade);
create index on shared_lists (owner);
create index on shared_list_members (user_id);
create index on shared_list_notes (list_id, place_id);
create index on shared_list_votes (user_id);
create index on shared_list_notes (user_id);
do $$ declare t text; begin
  foreach t in array array['shared_lists', 'shared_list_members', 'shared_list_items', 'shared_list_votes', 'shared_list_notes'] loop
    execute format('alter table %I enable row level security', t); execute format('revoke all on %I from anon, authenticated', t); end loop;
end $$;

-- The helpers below are for the functions here, never for the app.
create function on_shared_list(in_list uuid, who uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from shared_list_members where list_id = in_list and user_id = who) $$;
-- Holds the list until the change is done, then says whether the caller is on it. A list that isn't there and one that isn't yours look the same.
create function hold_shared_list(in_list uuid) returns boolean language plpgsql security definer set search_path = public as $$
begin
  perform 1 from shared_lists where id = in_list for update;
  if auth.uid() is null or not on_shared_list(in_list, auth.uid()) then return false; end if;
  delete from shared_list_items where list_id = in_list and removed_at < now() - interval '1 hour'; -- too late to undo
  return true;
end $$;
-- Takes someone off a list along with their votes and notes. Places they added stay. The longest-standing member takes over from an owner, and a list with nobody left goes.
create function take_off_shared_list(in_list uuid, who uuid) returns void language plpgsql security definer set search_path = public as $$
declare next uuid; m uuid;
begin
  delete from shared_list_votes where list_id = in_list and user_id = who;
  delete from shared_list_notes where list_id = in_list and user_id = who;
  update shared_list_items set added_by = null where list_id = in_list and added_by = who;
  delete from shared_list_members where list_id = in_list and user_id = who;
  if exists (select 1 from shared_lists where id = in_list and owner = who) then
    select user_id into next from shared_list_members where list_id = in_list order by joined_at, user_id limit 1;
    if next is null then delete from shared_lists where id = in_list; return; end if;
    update shared_lists set owner = next where id = in_list;
    -- The new owner's blocks count from here on, as the old owner's did.
    for m in select user_id from shared_list_members where list_id = in_list and is_blocked(next, user_id) loop perform take_off_shared_list(in_list, m); end loop;
  end if;
end $$;
create function leave_shared_lists() returns trigger language plpgsql security definer set search_path = public as $$
declare l uuid;
begin
  for l in select s.id from shared_lists s where on_shared_list(s.id, old.id) order by s.id for update loop perform take_off_shared_list(l, old.id); end loop;
  return old;
end $$;
create trigger leave_shared_lists before delete on users for each row execute function leave_shared_lists();
-- Someone can't stay on a list whose owner blocked them, or whose owner they blocked. If the owner did it, the old link stops working too.
create function part_shared_lists() returns trigger language plpgsql security definer set search_path = public as $$
declare l shared_lists; other uuid;
begin
  -- Holds every list of theirs, not only the ones they share, so someone joining at this very moment waits and is then turned away.
  for l in select * from shared_lists s where s.owner in (new.user_id, new.blocked_id) order by s.id for update loop
    other := case when l.owner = new.user_id then new.blocked_id else new.user_id end;
    if on_shared_list(l.id, other) then
      perform take_off_shared_list(l.id, other);
      if l.owner = new.user_id then update shared_lists set code = default where id = l.id; end if;
    end if;
  end loop;
  return null;
end $$;
create trigger part_shared_lists after insert on blocks for each row execute function part_shared_lists();

create function start_shared_list(called text, in_city text, from_day date, for_days int, people uuid[]) returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); made uuid; p uuid;
begin
  perform 1 from users where id = me for update; -- one at a time, so the limit holds
  if not found or length(trim(called)) not between 1 and 60 or trim(called) is null or coalesce(for_days, 1) not between 1 and 14
    or (in_city is not null and not exists (select 1 from cities where id = in_city)) or from_day not between '2000-01-01' and '2100-01-01' or (select count(*) from shared_lists where owner = me) >= 20 then return null; end if;
  insert into shared_lists (owner, title, city_id, starts, days) values (me, trim(called), in_city, from_day, coalesce(for_days, 1)) returning id into made;
  insert into shared_list_members values (made, me);
  foreach p in array coalesce(people[1:19], '{}') loop perform add_to_shared_list(made, p); end loop;
  return made;
end $$;
-- Only your own friends, and nobody the owner has blocked or been blocked by.
create function add_to_shared_list(in_list uuid, who uuid) returns text language plpgsql security definer set search_path = public as $$
begin
  if not hold_shared_list(in_list) then return 'gone'; end if;
  if not are_friends(auth.uid(), who) or is_blocked(auth.uid(), who) or is_blocked((select owner from shared_lists where id = in_list), who) then return 'no'; end if;
  if on_shared_list(in_list, who) then return 'ok'; end if;
  if (select count(*) from shared_list_members where list_id = in_list) >= 20 then return 'full'; end if;
  if (select count(*) from shared_list_members where user_id = who) >= 100 then return 'no'; end if;
  insert into shared_list_members values (in_list, who);
  return 'ok';
end $$;
-- Null for a code that never worked, one that was replaced, a full list, and a list whose owner you can't be on: they all look the same.
create function join_shared_list(with_code text) returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); l shared_lists;
begin
  select * into l from shared_lists where code = with_code for update;
  if l.id is null or not exists (select 1 from users where id = me) then return null; end if;
  if on_shared_list(l.id, me) then return l.id; end if;
  if is_blocked(l.owner, me) or (select count(*) from shared_list_members where list_id = l.id) >= 20 or (select count(*) from shared_list_members where user_id = me) >= 100 then return null; end if;
  insert into shared_list_members values (l.id, me);
  return l.id;
end $$;

-- Anything by someone you've blocked, or who blocked you, comes without their name, votes or notes.
create function shared_list_people(in_list uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'name', coalesce(nullif(u.name, ''), u.username)) order by m.joined_at, u.id), '[]')
    from shared_list_members m join users u on u.id = m.user_id where m.list_id = in_list and not is_blocked(auth.uid(), u.id) $$;
create function my_shared_lists() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'title', l.title, 'cityId', l.city_id, 'people', shared_list_people(l.id), 'owner', l.owner = auth.uid(),
      'places', (select coalesce(jsonb_agg(i.place_id), '[]') from shared_list_items i where i.list_id = l.id and i.removed_at is null),
      'mine', (select coalesce(jsonb_agg(i.place_id), '[]') from shared_list_items i where i.list_id = l.id and i.removed_at is null and i.added_by = auth.uid())) order by m.joined_at desc), '[]')
    from shared_list_members m join shared_lists l on l.id = m.list_id where m.user_id = auth.uid() $$;
create function load_shared_list(in_list uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', l.id, 'title', l.title, 'cityId', l.city_id, 'starts', l.starts, 'days', l.days, 'code', l.code,
      'owner', case when not is_blocked(auth.uid(), l.owner) then l.owner end, 'people', shared_list_people(l.id),
      'items', (select coalesce(jsonb_agg(jsonb_build_object('placeId', i.place_id, 'by', case when not is_blocked(auth.uid(), i.added_by) then i.added_by end, 'day', i.day, 'added', floor(extract(epoch from i.added_at) * 1000),
          'votes', (select coalesce(jsonb_agg(v.user_id), '[]') from shared_list_votes v where v.list_id = l.id and v.place_id = i.place_id and not is_blocked(auth.uid(), v.user_id)),
          'notes', (select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'by', n.user_id, 'text', n.body, 'at', floor(extract(epoch from n.created_at) * 1000)) order by n.created_at, n.id), '[]')
            from shared_list_notes n where n.list_id = l.id and n.place_id = i.place_id and not is_blocked(auth.uid(), n.user_id))) order by i.day nulls last, i.position, i.added_at), '[]')
        from shared_list_items i where i.list_id = l.id and i.removed_at is null))
    from shared_lists l where l.id = in_list and on_shared_list(l.id, auth.uid()) $$;

create function add_shared_place(in_list uuid, of_place text) returns text language plpgsql security definer set search_path = public as $$
begin
  if not hold_shared_list(in_list) then return 'gone'; end if;
  if not exists (select 1 from places where id = of_place) then return 'no'; end if;
  if exists (select 1 from shared_list_items where list_id = in_list and place_id = of_place and removed_at is null) then return 'ok'; end if;
  if (select count(*) from shared_list_items where list_id = in_list and removed_at is null) >= 200 then return 'full'; end if;
  delete from shared_list_items where list_id = in_list and place_id = of_place; -- adding again starts fresh
  -- Taking places off and on again can't pile up more rows than this.
  delete from shared_list_items where list_id = in_list and removed_at is not null and (select count(*) from shared_list_items where list_id = in_list) >= 400;
  insert into shared_list_items (list_id, place_id, added_by) values (in_list, of_place, auth.uid());
  return 'ok';
end $$;
-- Whoever added it, or the list's owner. Undoing works for the person who removed it, for an hour.
create function remove_shared_place(in_list uuid, of_place text) returns text language plpgsql security definer set search_path = public as $$
begin
  if not hold_shared_list(in_list) then return 'gone'; end if;
  update shared_list_items set removed_at = now(), removed_by = auth.uid() where list_id = in_list and place_id = of_place and removed_at is null
    and (added_by = auth.uid() or exists (select 1 from shared_lists where id = in_list and owner = auth.uid()));
  return case when found or not exists (select 1 from shared_list_items where list_id = in_list and place_id = of_place and removed_at is null) then 'ok' else 'no' end;
end $$;
create function restore_shared_place(in_list uuid, of_place text) returns text language plpgsql security definer set search_path = public as $$
begin
  if not hold_shared_list(in_list) then return 'gone'; end if;
  if exists (select 1 from shared_list_items where list_id = in_list and place_id = of_place and removed_at is null) then return 'ok'; end if;
  if (select count(*) from shared_list_items where list_id = in_list and removed_at is null) >= 200 then return 'full'; end if;
  update shared_list_items set removed_at = null, removed_by = null, day = case when day <= (select days from shared_lists where id = in_list) then day end
    where list_id = in_list and place_id = of_place and removed_by = auth.uid();
  return case when found then 'ok' else 'no' end;
end $$;
-- Puts a place on a day, just before another one there. With no other place, or one that has since moved, it goes last. No day means "not planned yet".
create function move_shared_place(in_list uuid, of_place text, to_day int, before_place text) returns text language plpgsql security definer set search_path = public as $$
declare spot int;
begin
  if not hold_shared_list(in_list) then return 'gone'; end if;
  if to_day is not null and to_day not between 1 and (select days from shared_lists where id = in_list) then return 'no'; end if;
  if not exists (select 1 from shared_list_items where list_id = in_list and place_id = of_place and removed_at is null) then return 'no'; end if;
  select position into spot from shared_list_items where list_id = in_list and place_id = before_place and place_id <> of_place and day = to_day and removed_at is null;
  if spot is null then select coalesce(max(position), 0) + 1 into spot from shared_list_items where list_id = in_list and day = to_day and place_id <> of_place;
  else update shared_list_items set position = position + 1 where list_id = in_list and day = to_day and position >= spot; end if;
  update shared_list_items set day = to_day, position = case when to_day is null then 0 else spot end where list_id = in_list and place_id = of_place;
  return 'ok';
end $$;
create function vote_shared_place(in_list uuid, of_place text, yes boolean) returns text language plpgsql security definer set search_path = public as $$
begin
  if not hold_shared_list(in_list) then return 'gone'; end if;
  if yes then
    insert into shared_list_votes select list_id, place_id, auth.uid() from shared_list_items where list_id = in_list and place_id = of_place and removed_at is null on conflict do nothing;
  else delete from shared_list_votes where list_id = in_list and place_id = of_place and user_id = auth.uid(); end if;
  return case when exists (select 1 from shared_list_items where list_id = in_list and place_id = of_place and removed_at is null) then 'ok' else 'no' end;
end $$;
-- Gives back the note's id, or why not.
create function add_shared_note(in_list uuid, of_place text, words text) returns text language plpgsql security definer set search_path = public as $$
declare made uuid;
begin
  if not hold_shared_list(in_list) then return 'gone'; end if;
  if coalesce(length(trim(words)), 0) not between 1 and 280 or not exists (select 1 from shared_list_items where list_id = in_list and place_id = of_place and removed_at is null) then return 'no'; end if;
  if (select count(*) from shared_list_notes where list_id = in_list and place_id = of_place) >= 20 then return 'full'; end if;
  insert into shared_list_notes (list_id, place_id, user_id, body) values (in_list, of_place, auth.uid(), trim(words)) returning id into made;
  return made::text;
end $$;
create function delete_shared_note(note uuid) returns text language sql security definer set search_path = public as $$ delete from shared_list_notes where id = note and user_id = auth.uid(); select 'ok' $$;
-- Kept next to reported tips. `place_id` says which note, so reporting a note never counts as reporting that person's tip.
create function report_shared_note(note uuid) returns text language sql security definer set search_path = public as $$
  insert into reports (reporter, user_id, place_id, reason) select auth.uid(), n.user_id, 'note:' || n.id, 'Shared list note on ' || n.place_id || ': ' || n.body from shared_list_notes n join shared_list_items i using (list_id, place_id)
    where n.id = note and i.removed_at is null and n.user_id <> auth.uid() and on_shared_list(n.list_id, auth.uid()) and not is_blocked(auth.uid(), n.user_id)
      and not exists (select 1 from reports x where x.reporter = auth.uid() and x.place_id = 'note:' || note);
  select 'ok' $$;

-- For the owner.
create function own_shared_list(in_list uuid) returns boolean language plpgsql security definer set search_path = public as $$
begin return hold_shared_list(in_list) and exists (select 1 from shared_lists where id = in_list and owner = auth.uid()); end $$;
create function rename_shared_list(in_list uuid, called text) returns text language plpgsql security definer set search_path = public as $$
begin
  if not own_shared_list(in_list) then return 'gone'; end if;
  if coalesce(length(trim(called)), 0) not between 1 and 60 then return 'no'; end if;
  update shared_lists set title = trim(called) where id = in_list; return 'ok';
end $$;
-- Places on days that no longer exist go back to "not planned yet".
create function date_shared_list(in_list uuid, from_day date, for_days int) returns text language plpgsql security definer set search_path = public as $$
begin
  if not own_shared_list(in_list) then return 'gone'; end if;
  if for_days is null or for_days not between 1 and 14 or from_day not between '2000-01-01' and '2100-01-01' then return 'no'; end if;
  update shared_lists set starts = from_day, days = for_days where id = in_list;
  update shared_list_items set day = null, position = 0 where list_id = in_list and day > for_days; return 'ok';
end $$;
-- The person removed may still have the link, so it changes too.
create function remove_from_shared_list(in_list uuid, who uuid) returns text language plpgsql security definer set search_path = public as $$
begin
  if not own_shared_list(in_list) then return 'gone'; end if;
  if who is null or who = auth.uid() then return 'no'; end if;
  perform take_off_shared_list(in_list, who);
  update shared_lists set code = default where id = in_list; return 'ok';
end $$;
create function new_shared_list_code(in_list uuid) returns text language plpgsql security definer set search_path = public as $$
declare made text;
begin
  if not own_shared_list(in_list) then return null; end if;
  update shared_lists set code = default where id = in_list returning code into made; return made;
end $$;
create function delete_shared_list(in_list uuid) returns text language plpgsql security definer set search_path = public as $$
begin
  if not own_shared_list(in_list) then return 'gone'; end if;
  delete from shared_lists where id = in_list; return 'ok';
end $$;
create function leave_shared_list(in_list uuid) returns text language plpgsql security definer set search_path = public as $$
begin if hold_shared_list(in_list) then perform take_off_shared_list(in_list, auth.uid()); end if; return 'ok'; end $$;

revoke execute on function on_shared_list(uuid, uuid), hold_shared_list(uuid), take_off_shared_list(uuid, uuid), leave_shared_lists(), part_shared_lists(), shared_list_people(uuid), own_shared_list(uuid) from public, anon, authenticated;
revoke execute on function start_shared_list(text, text, date, int, uuid[]), add_to_shared_list(uuid, uuid), join_shared_list(text), my_shared_lists(), load_shared_list(uuid), add_shared_place(uuid, text), remove_shared_place(uuid, text),
  restore_shared_place(uuid, text), move_shared_place(uuid, text, int, text), vote_shared_place(uuid, text, boolean), add_shared_note(uuid, text, text), delete_shared_note(uuid), report_shared_note(uuid), rename_shared_list(uuid, text),
  date_shared_list(uuid, date, int), remove_from_shared_list(uuid, uuid), new_shared_list_code(uuid), delete_shared_list(uuid), leave_shared_list(uuid) from public, anon;
grant execute on function start_shared_list(text, text, date, int, uuid[]), add_to_shared_list(uuid, uuid), join_shared_list(text), my_shared_lists(), load_shared_list(uuid), add_shared_place(uuid, text), remove_shared_place(uuid, text),
  restore_shared_place(uuid, text), move_shared_place(uuid, text, int, text), vote_shared_place(uuid, text, boolean), add_shared_note(uuid, text, text), delete_shared_note(uuid), report_shared_note(uuid), rename_shared_list(uuid, text),
  date_shared_list(uuid, date, int), remove_from_shared_list(uuid, uuid), new_shared_list_code(uuid), delete_shared_list(uuid), leave_shared_list(uuid) to authenticated;

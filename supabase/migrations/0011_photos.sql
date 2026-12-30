-- Photos from the journal. A photo belongs to the person who saved it, and its id only means something next to theirs:
-- the key is both, so naming someone else's photo in your own journal finds nothing.
-- The picture stays private unless its owner shares a visit that has it, which get_photos checks each time.
create table photos (
  user_id uuid not null references users on delete cascade, id text not null check (id ~ '^[a-z0-9]{16,40}$'),
  data bytea not null check (octet_length(data) between 100 and 409600), at timestamptz not null default now(), primary key (user_id, id)
);
alter table photos alter column data set storage external; -- a JPEG doesn't get any smaller
alter table photos enable row level security;
revoke all on photos from anon, authenticated;

-- The photos a journal mentions. People write their own journal, so its shape can't be trusted.
create function journal_photos(d jsonb, only_shared boolean) returns setof text language sql immutable set search_path = public as $$
  select x.id from jsonb_each(case when jsonb_typeof(d->'journal') = 'object' then d->'journal' else '{}' end) e
    cross join lateral jsonb_array_elements_text(case when jsonb_typeof(e.value->'photos') = 'array' then e.value->'photos' else '[]' end) x(id)
    where x.id is not null and (not only_shared or e.value->'shared' = 'true') $$;

-- Whatever left the journal with this save goes at once. A photo that was never in it may be waiting: the journal saves a
-- moment after the picture does, or much later on a bad connection. Those get a week.
create function clear_photos() returns trigger language plpgsql security definer set search_path = public as $$
declare who uuid := coalesce(new.user_id, old.user_id); was text[] := array(select journal_photos(old.details, false)); now_in text[] := array(select journal_photos(new.details, false));
begin
  delete from photos p where p.user_id = who and p.id <> all (now_in) and (p.id = any (was) or p.at < now() - interval '7 days');
  return null;
end $$;
create trigger clear_photos after insert or update or delete on extras for each row execute function clear_photos();

-- Starting over.
create function clear_all_photos() returns trigger language plpgsql security definer set search_path = public as $$
begin delete from photos where user_id = new.id; return null; end $$;
create trigger clear_all_photos after update of resets on users for each row when (new.resets > old.resets) execute function clear_all_photos();

-- Answers 'saved', 'full', 'refused' or 'stale'. Saving the same id again changes nothing, so a lost reply is safe to retry.
-- `resets` is the count this device last saw. A device that hasn't heard about starting over must not bring old photos back.
create function save_photo(id text, data text, resets int default 0) returns text language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); raw bytea; now_at int;
begin
  select u.resets into now_at from users u where u.id = me for update; -- one at a time for each person, or two at once could slip past the limit
  if not found then raise exception 'no profile'; end if;
  if now_at <> coalesce(save_photo.resets, 0) then return 'stale'; end if;
  if save_photo.id is null or save_photo.id !~ '^[a-z0-9]{16,40}$' or data is null or length(data) > 560000 then return 'refused'; end if;
  begin raw := decode(data, 'base64'); exception when others then return 'refused'; end;
  if octet_length(raw) not between 100 and 409600 or substring(raw from 1 for 3) <> '\xffd8ff'::bytea then return 'refused'; end if;
  -- The app takes out where and on what a picture was taken. If an app ever forgets to, the picture isn't kept.
  if position('\x457869660000'::bytea in raw) > 0 or position(convert_to('http://ns.adobe.com/xap', 'UTF8') in raw) > 0 then return 'refused'; end if;
  if exists (select 1 from photos p where p.user_id = me and p.id = save_photo.id) then return 'saved'; end if;
  if (select count(*) from photos p where p.user_id = me) >= 300 then
    delete from photos p where p.user_id = me and p.at < now() - interval '7 days' and not exists (select 1 from extras x, journal_photos(x.details, false) j where x.user_id = me and j = p.id);
    if (select count(*) from photos p where p.user_id = me) >= 300 then return 'full'; end if;
  end if;
  insert into photos values (me, save_photo.id, raw);
  return 'saved';
end $$;

-- Your own, always. A friend's only while they share their activity and the photo is in a visit they chose to show.
-- Anything else is left out, the same as a photo that never existed. Twelve at a time.
create function get_photos(ids text[], whose uuid default null) returns table (id text, data text) language sql stable security definer set search_path = public as $$
  select p.id, translate(encode(p.data, 'base64'), E'\n', '') from photos p
    where p.user_id = coalesce(whose, auth.uid()) and p.id = any (ids[1:12])
      and (p.user_id = auth.uid() or (are_friends(auth.uid(), p.user_id) and can_see(p.user_id) and not is_blocked(auth.uid(), p.user_id)
        and exists (select 1 from extras x where x.user_id = p.user_id and x.details->'activity' = 'true' and p.id in (select journal_photos(x.details, true))))) $$;
-- Which of yours have arrived, so a device knows what it still has to send.
create function my_photo_ids() returns text[] language sql stable security definer set search_path = public as $$ select coalesce(array_agg(id), '{}') from photos where user_id = auth.uid() $$;

revoke execute on function journal_photos(jsonb, boolean), clear_photos(), clear_all_photos(), save_photo(text, text, int), get_photos(text[], uuid), my_photo_ids() from public, anon, authenticated;
grant execute on function save_photo(text, text, int), get_photos(text[], uuid), my_photo_ids() to authenticated;

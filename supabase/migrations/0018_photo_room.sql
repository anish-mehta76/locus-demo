-- Room for photos. The database is free up to 500 MB, and 300 photos at their biggest came to about 120 MB for one person.
-- The app makes them 300 KB at most, usually well under, so 15 MB is somewhere from 50 to 150. The count of 300 stays as well.
-- Nothing already saved is touched: someone over the limit keeps every photo and hears 'full' until there's room again.

-- Everyone's photos together stop at 300 MB, which leaves room for the places and what people write. Measuring the table is instant, but its
-- size doesn't shrink when photos go, so once it's that big the photos themselves are added up. Only their lengths are read, never the pictures.
create function photos_full(adding int) returns boolean language plpgsql stable security definer set search_path = public as $$
begin
  if pg_total_relation_size('photos') + adding <= 300000000 then return false; end if;
  return (select coalesce(sum(octet_length(data)), 0) + adding from photos) > 300000000;
end $$;
-- Whether one person has room for one more this big.
create function photo_room(who uuid, adding int) returns boolean language sql stable security definer set search_path = public as $$
  select count(*) < 300 and coalesce(sum(octet_length(data)), 0) + adding <= 15000000 from photos where user_id = who $$;
revoke execute on function photos_full(int), photo_room(uuid, int) from public, anon, authenticated;

-- As in 0011_photos.sql, apart from how it works out whether there's room.
create or replace function save_photo(id text, data text, resets int default 0) returns text language plpgsql security definer set search_path = public as $$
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
  if not photo_room(me, octet_length(raw)) then
    delete from photos p where p.user_id = me and p.at < now() - interval '7 days' and not exists (select 1 from extras x, journal_photos(x.details, false) j where x.user_id = me and j = p.id);
    if not photo_room(me, octet_length(raw)) then return 'full'; end if;
  end if;
  if photos_full(octet_length(raw)) then return 'full'; end if;
  insert into photos values (me, save_photo.id, raw);
  return 'saved';
end $$;

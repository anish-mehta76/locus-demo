-- Who counts as a local. The app compares someone's visits with a neighborhood's core places (src/data/index.ts, coreCount), but this compared
-- them with every restaurant we've ever listed, so nobody could be an expert where there are a thousand. The count comes from the app's own
-- data with the places (scripts/make-seed.mjs). Until it has been loaded, all the places count, as before.
alter table neighborhoods add column core int check (core >= 0);
create or replace function is_local(target uuid, hood text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from users where id = target and home_neighborhood_id = hood)
    or coalesce((select floor(100.0 * least(been, total) / total) >= 55 from (select
      (select count(*) from checkins c join places p on p.id = c.place_id where c.user_id = target and p.neighborhood_id = hood) as been,
      coalesce(nullif((select core from neighborhoods where id = hood), 0), nullif((select count(*) from places where neighborhood_id = hood), 0)) as total) n), false) $$;

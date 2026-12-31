-- How much one account can hold, so nobody can fill the database, through the app or around it.
-- Every limit is far above what the app can make by hand. A save over one is refused whole, and the app would keep retrying it,
-- so if the app ever lets people keep more, raise the limit here first.

-- `not valid` checks everything saved from now on and leaves rows that are already here alone.
-- Names are cut short instead: starting over and changing privacy write to the same row, and must keep working.
update users set name = left(name, 100) where length(name) > 100;
alter table users add constraint name_size check (length(name) <= 100) not valid;

-- Sizes are in bytes, as sent. pg_column_size is quick because it never has to read the whole thing.
alter table taste_profiles add constraint taste_size check (pg_column_size(scores) <= 8000 and pg_column_size(overrides) <= 8000) not valid;
alter table history add constraint history_size check (pg_column_size(details) <= 4000000) not valid;
alter table extras add constraint extras_size check (pg_column_size(details) <= 6000000) not valid;
alter table itineraries add constraint plan_size check (length(title) <= 200 and length(client_id) <= 200 and pg_column_size(options) <= 48000) not valid;
alter table itinerary_private add constraint plan_details_size check (pg_column_size(details) <= 32000) not valid;
alter table trust_settings add constraint trust_size check (length(category) <= 40) not valid;
-- No two stops share a position, so this is also the most stops a plan can have.
alter table itinerary_stops add constraint stop_count check (position between 0 and 50) not valid;

-- The most rows one person can have in a table, counted once after each statement, however many rows it adds.
-- Rows that are only changed by an upsert aren't counted as new, so saving the same things again is always fine.
create function cap_rows() returns trigger language plpgsql security definer set search_path = public as $$
declare who uuid; n int;
begin
  for who in select distinct user_id from added order by user_id loop
    perform 1 from users where id = who for no key update; -- one at a time for each person, or two at once could slip past the limit
    execute format('select count(*) from %I where user_id = $1', tg_table_name) into n using who;
    if n > tg_argv[0]::int then raise exception 'too many rows in %', tg_table_name using errcode = '54000'; end if;
  end loop;
  return null;
end $$;
revoke execute on function cap_rows() from public, anon, authenticated;

-- Ratings need a check-in, so they're covered by its limit. Blocks have none: there are only as many as there are people, and blocking must never fail.
create trigger cap_rows after insert on itineraries referencing new table as added for each statement execute function cap_rows(500);
create trigger cap_rows after insert on checkins referencing new table as added for each statement execute function cap_rows(10000);
create trigger cap_rows after insert on wants referencing new table as added for each statement execute function cap_rows(10000);
create trigger cap_rows after insert on swipes referencing new table as added for each statement execute function cap_rows(10000);
create trigger cap_rows after insert on home_picks referencing new table as added for each statement execute function cap_rows(100);
create trigger cap_rows after insert on trust_settings referencing new table as added for each statement execute function cap_rows(20000); -- 2,000 people followed, in nine categories

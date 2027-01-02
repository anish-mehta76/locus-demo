-- Run against a scratch database: `npm run test:db`. Any broken privacy rule stops the script.
\set ON_ERROR_STOP on
\set QUIET on
create schema auth; create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
do $$ begin create role service_role; exception when duplicate_object then null; end $$;
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
\i supabase/migrations/0001_init.sql
\i supabase/migrations/0002_accounts.sql
\i supabase/migrations/0003_wants.sql
\i supabase/migrations/0004_google.sql
\i supabase/migrations/0005_people.sql
\i supabase/migrations/0006_history.sql
\i supabase/migrations/0007_start_over.sql
\i supabase/migrations/0008_categories.sql
\i supabase/migrations/0009_extras.sql
\i supabase/migrations/0010_feed.sql
\i supabase/migrations/0011_photos.sql
\i supabase/migrations/0012_decisions.sql
\i supabase/migrations/0013_shared_lists.sql
\i supabase/migrations/0014_follows.sql
\i supabase/migrations/0015_private_rows.sql
\i supabase/migrations/0016_limits.sql
\i supabase/migrations/0017_reports.sql
\i supabase/migrations/0018_photo_room.sql
\i supabase/migrations/0019_expert.sql
\i supabase/migrations/0020_votes.sql
\i supabase/migrations/0021_events.sql
grant usage on schema public, auth to authenticated, anon;
create function u(n int) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-00000000000' || n)::uuid $$;
insert into auth.users select u(n) from generate_series(1, 7) n;
insert into cities values ('q', 'New York', 'NY', 8000000, 0, 0); insert into neighborhoods values ('fh', 'q', 'Forest Hills', 'Queens', 0, 0);
insert into places select 'p' || n, 'fh', 'Demo ' || n, 'food', 'pizza', 1, 0, 1440, '{}', 30, '', '', 0, 0, true from generate_series(1, 4) n;
-- 1 me, 2 friend, 3 public stranger, 4 friends-only stranger, 5-6 private, 7 private friend
insert into users select u(n), 'user' || n, 'User ' || n, 'fh', (array['friends','friends','everyone','friends','me','me','me'])[n]::privacy from generate_series(1, 7) n;
insert into follows select a, b, true from (values (u(1), u(2)), (u(2), u(1)), (u(7), u(1)), (u(1), u(7))) x(a, b);
insert into checkins select u(n), 'p1' from generate_series(1, 7) n; insert into ratings select u(n), 'p1', (case when n <= 3 then 'great' else 'no' end)::bucket, 1, case when n <= 3 then 8 else 2 end from generate_series(1, 7) n;
insert into checkins select u(n), 'p2' from generate_series(1, 5) n; insert into ratings select u(n), 'p2', (case when n <= 3 then 'great' else 'no' end)::bucket, 2, case when n <= 3 then 8 else 2 end from generate_series(1, 5) n;
insert into itineraries (user_id, city_id, title, options, is_public) values (u(4), 'q', 'open', '{}', true), (u(4), 'q', 'secret', '{}', false);
set role authenticated; set test.uid = '00000000-0000-0000-0000-000000000001';
do $$ declare n int; s numeric; c bigint; l text; begin
  select count(*) into n from ratings where place_id = 'p1'; assert n = 1, 'reads only their own ratings, got ' || n;
  assert not (person_page(u(7))->>'seen')::boolean, 'a private friend stays private';
  select x->'p1'->>2, x->'p1'->>3 into s, c from (select city_ratings('q')->'scores' x) z; assert c = 6 and s = 4.0, 'a big hidden group is blended in, got ' || s || '/' || c;
  select x->'p2'->>2, x->'p2'->>3 into s, c from (select city_ratings('q')->'scores' x) z; assert c = 2 and s = 8.0, 'a small hidden group is left out, got ' || s || '/' || c;
  select count(*) into n from itineraries; assert n = 0, 'nobody else''s plans, public or not';
  update ratings set score = 9 where user_id = u(2); get diagnostics n = row_count; assert n = 0, 'cannot edit others';
  begin insert into ratings values (u(1), 'p3', 'great', 1, 9); assert false, 'must check in first'; exception when foreign_key_violation then null; end;
  begin update ratings set score = 10, bucket = 'no' where user_id = u(1); assert false, 'a score must fit its pile'; exception when check_violation then null; end;
  insert into checkins values (u(1), 'p4');
  perform save_pile('great', array['p2', 'p4', 'p1']); select string_agg(place_id || score, ' ' order by position) into l from ratings where user_id = u(1); assert l = 'p29.5 p48.5 p17.5', 'scores follow position, got ' || l;
  perform save_pile('no', array['p4']); select count(*) into n from ratings where user_id = u(1) and bucket = 'great'; assert n = 2, 'a place sits in one pile';
  begin insert into follows values (u(1), u(5), true); assert false, 'cannot let yourself in'; exception when insufficient_privilege then null; end;
  begin insert into follows values (u(1), u(4), false); assert false, 'asking goes through follow_name'; exception when insufficient_privilege then null; end;
  begin select count(*) into n from follows; assert false, 'who follows whom is not a public list'; exception when insufficient_privilege then null; end;
  assert ask_friend('User4') = 'asked', 'asked'; assert not answer_friend(u(4), true), 'cannot answer your own request'; assert not (person_page(u(4))->>'seen')::boolean, 'asking is not being let in';
end $$;
set test.uid = '00000000-0000-0000-0000-000000000004'; select answer_friend(u(1), true) \g /dev/null
set test.uid = '00000000-0000-0000-0000-000000000001';
do $$ declare n int; begin assert (person_page(u(4))->>'seen')::boolean, 'they said yes'; perform delete_my_account(); end $$;
reset role;
do $$ declare n int; begin select count(*) into n from ratings where user_id = u(1); assert n = 0, 'deleting the account deletes its data'; end $$;
\echo Privacy rules hold.

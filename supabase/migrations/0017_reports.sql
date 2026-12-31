-- Reports only come in through report_tip, report_activity and report_shared_note, which check that the person reporting can see
-- what they report. Before this, anyone signed in could write any number of made-up ones straight into the table.
drop policy file on reports;
revoke all on reports from anon, authenticated;

-- One report per person about the same thing. Copies already here are marked and kept, since they may be evidence.
alter table reports add column again boolean not null default false;
update reports r set again = true from (select id, row_number() over (partition by reporter, user_id, place_id order by created_at, id) as n from reports) x where x.id = r.id and x.n > 1;
create unique index one_report_each on reports (reporter, user_id, md5(place_id)) where not again; -- md5, as an old made-up place could be too long to index

-- Files one report for the person asking. Checks nothing about what they can see: the functions below do that first.
-- The first 50 in 24 hours keep a copy of the words. After that only the fact is kept (no `reason`), so the words still stay hidden from
-- whoever reported them. After 500 nothing is. The person is never told which.
create function file_report(who uuid, place text, words text) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); today int;
begin
  perform 1 from users where id = me for update; -- one at a time, or several at once could slip past the limit
  if not found then return; end if;
  if exists (select 1 from reports where reporter = me and user_id = who and place_id = place) then return; end if;
  select count(*) into today from reports where reporter = me and created_at > now() - interval '24 hours' and created_at <= clock_timestamp(); -- made-up ones could carry any date
  if today >= 500 then return; end if;
  insert into reports (reporter, user_id, place_id, reason) values (me, who, place, case when today < 50 then words end) on conflict do nothing;
end $$;
revoke execute on function file_report(uuid, text, text) from public, anon, authenticated;

-- The same checks and the same answers as before: always yes, whatever happened.
create or replace function report_tip(who uuid, place text) returns boolean language plpgsql security definer set search_path = public as $$
begin
  perform file_report(r.user_id, r.place_id, r.tip) from ratings r where r.user_id = who and r.place_id = place and r.tip is not null and who <> auth.uid() and can_see(who);
  return true;
end $$;
create or replace function report_activity(who uuid, place text) returns boolean language plpgsql security definer set search_path = public as $$
declare words text;
begin
  if sees_activity(who) then
    select left(string_agg(concat_ws(' ', a.item->>'tip', a.item->>'entries'), ' ' order by a.day desc), 4000) into words from activity_of(who) a where a.place_id = place and (a.item ? 'tip' or a.item ? 'entries');
    if words is not null then perform file_report(who, place, words); end if;
  end if;
  return true;
end $$;
create or replace function report_shared_note(note uuid) returns text language plpgsql security definer set search_path = public as $$
begin
  perform file_report(n.user_id, 'note:' || n.id, 'Shared list note on ' || n.place_id || ': ' || n.body) from shared_list_notes n join shared_list_items i using (list_id, place_id)
    where n.id = note and i.removed_at is null and n.user_id <> auth.uid() and on_shared_list(n.list_id, auth.uid()) and not is_blocked(auth.uid(), n.user_id);
  return 'ok';
end $$;
revoke execute on function report_tip(uuid, text), report_activity(uuid, text), report_shared_note(uuid) from public, anon;
grant execute on function report_tip(uuid, text), report_activity(uuid, text), report_shared_note(uuid) to authenticated;

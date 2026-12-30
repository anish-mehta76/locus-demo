-- What friends have been up to. Only from friends who turned on `activity`, only the last 60 days, and only the day, never the time.
-- Everything in history.details and extras.details is written by its owner's device, so nothing about its shape is taken on trust.

-- A moment the app saved (milliseconds) as a day. One time zone for everyone: letting the caller choose would let them work out the hour.
-- Pacific is the last to change day in the mainland US, so "today" here is never tomorrow for them.
create function feed_day(ms numeric) returns text language sql stable set search_path = public as $$
  select case when ms between 0 and 4102444800000 then to_char(to_timestamp((ms / 1000)::float8) at time zone 'America/Los_Angeles', 'YYYY-MM-DD') end $$;
create function feed_ms(v jsonb) returns numeric language sql immutable set search_path = public as $$
  select case when jsonb_typeof(v) = 'number' then case when v::numeric between 0 and 4102444800000 then v::numeric end end $$;
create function feed_object(v jsonb) returns jsonb language sql immutable set search_path = public as $$ select case when jsonb_typeof(v) = 'object' then v else '{}' end $$;
create function feed_list(v jsonb) returns jsonb language sql immutable set search_path = public as $$ select case when jsonb_typeof(v) = 'array' then v else '[]' end $$;

-- May the person asking see this one's activity? Every check in one place.
create function sees_activity(who uuid) returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and who <> auth.uid() and are_friends(auth.uid(), who) and not is_blocked(auth.uid(), who) and can_see(who)
    and coalesce((select pg_column_size(e.details) < 1000000 and e.details->'activity' = 'true' from extras e where e.user_id = who), false)
    and coalesce((select pg_column_size(h.details) < 1000000 from history h where h.user_id = who), true) $$;

-- One person's last 60 days, one row for each place and day. Checks nothing itself: call sees_activity first.
create function activity_of(who uuid) returns table (day text, place_id text, item jsonb) language sql stable security definer set search_path = public as $$
  with span as (select to_char((now() at time zone 'America/Los_Angeles')::date - 59, 'YYYY-MM-DD') as since, to_char(now() at time zone 'America/Los_Angeles', 'YYYY-MM-DD') as today),
       h as materialized (select feed_object(details->'when') as dates, feed_object(details->'visits') as visits from history where user_id = who),
       w as materialized (select x.key as place_id, feed_ms(x.value) as ms from h, jsonb_each(h.dates) x),
       v as materialized (select x.key as place_id, feed_day(feed_ms(m.value)) as day from h, jsonb_each(h.visits) x, jsonb_array_elements(feed_list(x.value)) m where feed_ms(m.value) is not null),
       -- `when` also moves when someone swipes, and that stays private. The earlier of it and the row's own date can't give a later swipe away.
       acts as (
         select c.place_id, v.day, case when v.day = min(v.day) over (partition by v.place_id) then 1 else 2 end as visit, null::numeric as score, null::text as tip, false as saved, null::jsonb as entry
           from v join checkins c on c.user_id = who and c.place_id = v.place_id
         union all -- been before visits were kept
         select c.place_id, feed_day(least(w.ms, extract(epoch from c.created_at) * 1000)), 1, null, null, false, null
           from checkins c join w on w.place_id = c.place_id and w.ms is not null where c.user_id = who and not exists (select 1 from v where v.place_id = c.place_id)
         union all -- a tip has no date of its own, so it goes with the ranking it belongs to
         select r.place_id, feed_day(least(w.ms, extract(epoch from r.created_at) * 1000)), null, r.score, r.tip, false, null
           from ratings r join w on w.place_id = r.place_id and w.ms is not null where r.user_id = who
         union all
         select s.place_id, feed_day(w.ms), null, null, null, true, null
           from wants s join w on w.place_id = s.place_id and w.ms is not null where s.user_id = who and not exists (select 1 from checkins c where c.user_id = who and c.place_id = s.place_id)
         union all -- never who they were with, and nothing at all about an entry that isn't shared
         select e.place_id, e.day, null, null, null, false, e.entry from (
           select x.value->>'placeId' as place_id, feed_day(feed_ms(x.value->'at')) as day,
               row_number() over (partition by x.value->>'placeId', feed_day(feed_ms(x.value->'at')) order by x.key) as n,
               jsonb_strip_nulls(jsonb_build_object('id', left(x.key, 80),
                 'note', case when jsonb_typeof(x.value->'note') = 'string' then nullif(trim(left(x.value->>'note', 1000)), '') end,
                 'again', case when x.value->'again' = 'true' then true end,
                 'best', (select jsonb_agg(left(b.value#>>'{}', 80) order by b.n) from jsonb_array_elements(feed_list(x.value->'best')) with ordinality b(value, n) where b.n <= 8 and jsonb_typeof(b.value) = 'string'),
                 'photos', (select jsonb_agg(p.value order by p.n) from jsonb_array_elements(feed_list(x.value->'photos')) with ordinality p(value, n) where p.n <= 8 and jsonb_typeof(p.value) = 'string' and p.value#>>'{}' ~ '^[A-Za-z0-9_-]{1,80}$'))) as entry
             from extras j, jsonb_each(feed_object(j.details->'journal')) x
             where j.user_id = who and jsonb_typeof(x.value) = 'object' and x.value->'shared' = 'true' and jsonb_typeof(x.value->'placeId') = 'string') e
           where e.n <= 3)
  select a.day, a.place_id, jsonb_strip_nulls(jsonb_build_object('userId', who, 'placeId', a.place_id, 'day', a.day,
      'visit', case max(a.visit) when 1 then 'first' when 2 then 'again' end, 'score', max(a.score), 'tip', case when not told.yes then max(a.tip) end,
      'saved', case when bool_or(a.saved) then true end, 'entries', case when not told.yes then jsonb_agg(a.entry order by a.entry->>'id') filter (where a.entry is not null) end))
    from acts a join places p on p.id = a.place_id cross join span
      cross join lateral (select exists (select 1 from reports r where r.reporter = auth.uid() and r.user_id = who and r.place_id = a.place_id) as yes) told -- reported: their words stay hidden
    where a.day between span.since and span.today group by a.day, a.place_id, told.yes $$;

-- One page, newest day first. `before` is the `next` of the page before it. Within a day the order says nothing about the time.
create function friend_feed(before text default null, how_many int default 20, kind text default 'all') returns jsonb language plpgsql stable security definer set search_path = public as $$
declare n int := least(greatest(coalesce(how_many, 20), 1), 30); f record; got jsonb; rows jsonb := '[]'; out jsonb; last jsonb;
begin
  if auth.uid() is null or kind is null or kind not in ('all', 'visits', 'saved', 'recommended') or (before is not null and before !~ '^\d{4}-\d\d-\d\d\|[0-9a-f-]{36}\|.{1,200}$') then
    return jsonb_build_object('items', '[]'::jsonb, 'next', null);
  end if;
  for f in select x.id from (select case when requester = auth.uid() then addressee else requester end as id from friendships where accepted and auth.uid() in (requester, addressee)) x
           where sees_activity(x.id) order by x.id limit 300 loop
    begin -- whatever one account has saved, it can only spoil its own part
      select jsonb_agg(y.item) into got from (
        select a.item from activity_of(f.id) a
          where (before is null or a.day collate "C" < left(before, 10) or (a.day = left(before, 10) and (f.id::text || '|' || a.place_id) collate "C" > substr(before, 12)))
            and case kind when 'visits' then a.item ? 'visit' or a.item ? 'entries' when 'saved' then a.item ? 'saved'
                  when 'recommended' then coalesce((a.item->>'score')::numeric >= 7, false) or a.item ? 'tip' or coalesce(a.item->'entries' @> '[{"again": true}]', false) else true end
          order by a.day collate "C" desc, a.place_id collate "C" limit n + 1) y;
      rows := rows || coalesce(got, '[]');
    exception when others then null;
    end;
  end loop;
  select jsonb_agg(z.item order by z.i) into out from (
    select r.value as item, row_number() over (order by (r.value->>'day') collate "C" desc, (r.value->>'userId' || '|' || (r.value->>'placeId')) collate "C") as i from jsonb_array_elements(rows) r) z where z.i <= n;
  last := out->-1;
  return jsonb_build_object('items', coalesce(out, '[]'), 'next', case when jsonb_array_length(rows) > n then (last->>'day') || '|' || (last->>'userId') || '|' || (last->>'placeId') end);
end $$;

-- Reports what a friend wrote about a place, keeping a copy, and hides it from the person reporting. Like report_tip, it always says yes.
create function report_activity(who uuid, place text) returns boolean language plpgsql security definer set search_path = public as $$
begin
  if sees_activity(who) then
    insert into reports (reporter, user_id, place_id, reason)
      select auth.uid(), who, place, left(string_agg(concat_ws(' ', a.item->>'tip', a.item->>'entries'), ' ' order by a.day desc), 4000) from activity_of(who) a
        where a.place_id = place and (a.item ? 'tip' or a.item ? 'entries') and not exists (select 1 from reports x where x.reporter = auth.uid() and x.user_id = who and x.place_id = place) having count(*) > 0;
  end if;
  return true;
end $$;

revoke execute on function feed_day(numeric), feed_ms(jsonb), feed_object(jsonb), feed_list(jsonb), sees_activity(uuid), activity_of(uuid) from public, anon, authenticated;
revoke execute on function friend_feed(text, int, text), report_activity(uuid, text) from public, anon;
grant execute on function friend_feed(text, int, text), report_activity(uuid, text) to authenticated;

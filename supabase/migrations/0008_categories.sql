-- Places are only ranked against others in their category, so a walk's score never depends on a restaurant.
-- Food halls count as sights in plans but are ranked as food.
-- A pile is still sent and kept as one list. Same math as src/logic/ranking.ts.
create or replace function save_pile(pile bucket, ids text[]) returns void language plpgsql security invoker set search_path = public as $$
declare low numeric := case pile when 'great' then 7 when 'fine' then 4 else 1 end; high numeric := case pile when 'great' then 10 when 'fine' then 6.9 else 3.9 end;
begin
  delete from ratings where user_id = auth.uid() and bucket = pile and not (place_id = any (ids));
  insert into ratings (user_id, place_id, bucket, position, score)
    select auth.uid(), x.id, pile, x.i, round(high - (high - low) * (row_number() over (partition by case when p.kind = 'market hall' then 'food' else p.category end order by x.i) - 0.5) / count(*) over (partition by case when p.kind = 'market hall' then 'food' else p.category end), 1)
      from unnest(ids) with ordinality as x(id, i) left join places p on p.id = x.id
  on conflict (user_id, place_id) do update set bucket = excluded.bucket, position = excluded.position, score = excluded.score;
end $$;

-- Bring everyone's saved scores in line now, rather than whenever they next change something.
update ratings r set score = s.score from (
  select r.user_id, r.place_id, round(b.high - (b.high - b.low) * (row_number() over w - 0.5) / count(*) over (partition by r.user_id, r.bucket, case when p.kind = 'market hall' then 'food' else p.category end), 1) as score
    from ratings r join places p on p.id = r.place_id
    join (values ('great'::bucket, 7.0, 10.0), ('fine', 4.0, 6.9), ('no', 1.0, 3.9)) b(bucket, low, high) on b.bucket = r.bucket
    window w as (partition by r.user_id, r.bucket, case when p.kind = 'market hall' then 'food' else p.category end order by r.position)) s
  where s.user_id = r.user_id and s.place_id = r.place_id and r.score <> s.score;

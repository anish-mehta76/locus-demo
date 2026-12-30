import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { database, uid } from './db';

type Tag = { id: string; name: string; face?: string };
type Card = Tag & { seen: boolean; bio?: string; followers?: number; following?: number; ratings?: [string, number][] };
type People = Record<'friends' | 'followers' | 'incoming' | 'outgoing', Card[]> & { trust: string[][] };
/** The smallest thing that starts like a JPEG and is long enough to be one. */
const jpeg = (...more: number[]) => Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...more, ...Array(120).fill(7), 0xff, 0xd9]).toString('base64');
const NEWER = ['0010_feed', '0011_photos', '0012_decisions', '0013_shared_lists', '0014_follows'];

describe('following', () => {
  let t: Awaited<ReturnType<typeof database>>;
  const one = async <T>(who: number | null, sql: string, args: unknown[] = []) => (await t.as<{ x: T }>(who, `select ${sql} x`, args))[0].x;
  const people = (n: number) => one<People>(n, 'my_people()'), page = (n: number, who: number) => one<Card | null>(n, 'person_page($1)', [uid(who)]);
  const follow = (a: number, b: number) => one<string>(a, 'follow_person($1)', [uid(b)]), ids = (x: { id: string }[]) => x.map((p) => p.id).sort();
  const faces = async (n: number, ...who: number[]) => (await t.as<{ id: string }>(n, 'select * from get_faces($1)', [who.map(uid)])).map((r) => r.id).sort();
  const listed = (n: number, who: number, side: string) => one<{ people: Tag[]; others: number }>(n, 'people_of($1, $2)', [uid(who), side]);
  beforeAll(async () => { t = await database(NEWER); }, 60000);
  beforeEach(async () => {
    await t.db.exec(`truncate follows, blocks, trust_settings, profiles, extras, history, checkins, wants cascade; update users set privacy = 'friends'; update users set privacy = 'everyone' where id = '${uid(5)}'; update users set privacy = 'me' where id = '${uid(6)}';
      insert into profiles (user_id, bio, photo) select ('00000000-0000-0000-0000-00000000000' || n)::uuid, 'bio ' || n, '${jpeg()}' from generate_series(1, 6) n;`);
  });
  it('is immediate for “Everyone”, and a request for anybody else', async () => {
    expect(await follow(1, 5)).toBe('following'); expect(await follow(1, 5)).toBe('friends');
    expect(await follow(1, 2)).toBe('asked'); expect(await follow(1, 2)).toBe('waiting'); expect(await follow(1, 6)).toBe('asked'); expect(await follow(1, 1)).toBe('self');
    expect(await one(1, `follow_name('@User9')`)).toBe('nobody');
    const p = await people(1); expect(ids(p.friends)).toEqual([uid(5)]); expect(ids(p.outgoing)).toEqual([uid(2), uid(6)]); expect((await people(5)).followers.map((x) => x.name)).toEqual(['User 1']);
  });
  it('opens only the page of the one who said yes', async () => {
    await follow(1, 2); expect(await page(1, 2)).toMatchObject({ seen: false }); expect(Object.keys((await page(1, 2))!)).not.toContain('bio');
    expect(await one(1, 'answer_friend($1, true)', [uid(1)])).toBe(false); // no letting yourself in
    expect(await one(1, 'answer_friend($1, true)', [uid(2)])).toBe(false);
    expect(await one(2, 'answer_friend($1, true)', [uid(1)])).toBe(true);
    expect(await page(1, 2)).toMatchObject({ seen: true, bio: 'bio 2', followers: 1, following: 0 });
    expect(await page(2, 1)).toMatchObject({ seen: false }); expect(await t.as(2, 'select * from users where id = $1', [uid(1)])).toEqual([]);
  });
  it('ends either way, one side at a time, and takes trust with it', async () => {
    for (const [a, b] of [[1, 2], [2, 1]]) { await follow(a, b); await one(b, 'answer_friend($1, true)', [uid(a)]); await one(a, `set_trust($1, 'food', 'high')`, [uid(b)]); }
    expect(await one(1, 'unfollow($1)', [uid(2)])).toBe(true); expect((await people(1)).trust).toEqual([]); expect(ids((await people(2)).friends)).toEqual([uid(1)]);
    expect(await one(1, 'remove_follower($1)', [uid(2)])).toBe(true); expect(await people(2)).toMatchObject({ friends: [], trust: [] });
    expect(await page(2, 1)).toBeNull();
  });
  it('doesn’t say whether somebody private exists', async () => { expect(await page(1, 2)).toBeNull(); expect(await page(1, 6)).toBeNull(); expect(await page(1, 9)).toBeNull(); expect(await page(1, 5)).toMatchObject({ seen: true, bio: 'bio 5' }); });
  it('shows a picture to who may see the rest, and to whoever they ask to follow, not the other way', async () => {
    expect(await faces(1, 1, 2, 5, 6)).toEqual([uid(1), uid(5)]);
    await follow(1, 2); expect(await faces(1, 2)).toEqual([]); expect(await faces(2, 1)).toEqual([uid(1)]);
    expect((await people(1)).outgoing[0]).not.toHaveProperty('face'); expect((await people(2)).incoming[0].face).toHaveLength(12);
    await follow(6, 2); expect(await faces(2, 6)).toEqual([]); // “Only me” means it
    await one(2, 'answer_friend($1, true)', [uid(1)]); expect(await faces(1, 2)).toEqual([uid(2)]);
  });
  it('stops everything at a block, both ways', async () => {
    await follow(1, 5); await follow(5, 1); await one(1, 'answer_friend($1, true)', [uid(5)]);
    await one(5, 'block_person($1)', [uid(1)]);
    expect((await t.db.query('select * from follows')).rows).toEqual([]); expect(await follow(1, 5)).toBe('nobody'); expect(await page(1, 5)).toBeNull(); expect(await faces(1, 5)).toEqual([]); expect(await faces(5, 1)).toEqual([]);
    expect(await listed(1, 5, 'followers')).toEqual({ people: [], others: 0 });
  });
  it('names only followers you could open yourself, and counts the rest', async () => {
    for (const n of [1, 2, 3, 6]) await follow(n, 5);
    expect(await listed(1, 5, 'followers')).toMatchObject({ people: [{ id: uid(1) }], others: 3 }); expect(ids((await listed(5, 5, 'followers')).people)).toEqual([1, 2, 3, 6].map(uid));
    expect(await listed(1, 2, 'following')).toEqual({ people: [], others: 0 }); expect(await listed(1, 5, 'anything')).toEqual({ people: [], others: 0 });
  });
  it('shows activity to followers only, one person at a time or all together', async () => {
    await t.db.query(`insert into checkins values ($1, 'c~p1', now())`, [uid(5)]); await t.db.query(`insert into history values ($1, $2)`, [uid(5), JSON.stringify({ when: { 'c~p1': Date.now() - 864e5 }, visits: { 'c~p1': [Date.now() - 864e5] } })]); await t.db.query(`insert into extras values ($1, '{"activity": true}')`, [uid(5)]);
    const feed = async (n: number, sql: string, args: unknown[] = []) => (await one<{ items: object[] }>(n, sql, args)).items.length;
    expect(await feed(1, 'person_feed($1)', [uid(5)])).toBe(0);
    await follow(1, 5); expect(await feed(1, 'person_feed($1)', [uid(5)])).toBe(1); expect(await feed(1, 'friend_feed()')).toBe(1); expect(await feed(1, 'person_feed($1)', [uid(2)])).toBe(0); expect(await feed(1, 'person_feed(null)')).toBe(0);
    expect(await feed(5, 'person_feed($1)', [uid(1)])).toBe(0); // being followed shows you nothing of theirs
  });
  it('needs both to follow before starting something together', async () => {
    const start = () => one<string>(1, `start_shared_list('Trip', 'c', null, null, $1)`, [[uid(5)]]).catch((e: Error) => e.message);
    await follow(1, 5); const id = await start();
    expect(await one(1, 'add_to_shared_list($1, $2)', [id, uid(5)])).toBe('no');
    await follow(5, 1); await one(1, 'answer_friend($1, true)', [uid(5)]); expect(await one(1, 'add_to_shared_list($1, $2)', [id, uid(5)])).not.toBe('no');
  });
  it('drops anything that isn’t a plain picture, however it’s sent', async () => {
    const photo = async () => (await t.db.query<{ photo: string }>(`select photo from profiles where user_id = '${uid(1)}'`)).rows[0].photo;
    for (const bad of ['x'.repeat(200), Buffer.from('<svg onload=1>'.repeat(20)).toString('base64'), jpeg(...Buffer.from('Exif\0\0'))]) { await t.as(1, 'update profiles set photo = $1 where user_id = $2', [bad, uid(1)]); expect(await photo()).toBe(''); }
    await t.as(1, 'update profiles set photo = $1 where user_id = $2', [jpeg(), uid(1)]); expect(await photo()).toBe(jpeg());
    expect(await t.as(1, `update profiles set bio = 'hacked' where user_id = $1 returning 1`, [uid(2)])).toEqual([]); expect(await t.as(1, 'select user_id from profiles')).toEqual([{ user_id: uid(1) }]);
  });
  it('is closed to anyone signed out, and keeps its helpers to itself', async () => {
    for (const f of ['my_people()', `follow_name('user1')`, `person_page('${uid(5)}')`, `people_of('${uid(5)}', 'followers')`, `person_feed('${uid(5)}')`, `get_faces(array['${uid(5)}'::uuid])`]) await expect(t.as(null, `select ${f}`), f).rejects.toThrow(/permission denied/);
    for (const f of [`person_card('${uid(2)}')`, `name_tag('${uid(2)}')`, `is_following('${uid(2)}', '${uid(3)}')`, `is_connected('${uid(2)}')`, `shows_face('${uid(2)}')`, `feed_of('${uid(2)}', null, 9, 'all')`]) await expect(t.as(1, `select ${f}`), f).rejects.toThrow(/permission denied/);
  });
});

it('turns friends into followers of each other, keeps requests, and turns activity off for “Everyone”', async () => {
  const t = await database(NEWER.slice(0, -1));
  await t.db.exec(`insert into friendships values ('${uid(4)}', '${uid(1)}', false); update users set privacy = 'everyone' where id = '${uid(3)}'; insert into extras values ('${uid(2)}', '{"activity": true}'), ('${uid(3)}', '{"activity": true}'); insert into trust_settings values ('${uid(1)}', '${uid(2)}', 'food', 'high');`);
  const { readFileSync } = await import('node:fs');
  await t.db.exec(readFileSync(new URL('../supabase/migrations/0014_follows.sql', import.meta.url), 'utf8'));
  const [{ x }] = await t.as<{ x: People }>(1, 'select my_people() x');
  for (const k of ['friends', 'followers'] as const) expect(x[k].map((p) => p.id)).toEqual([uid(2), uid(3)]);
  expect(x.incoming.map((p) => p.id)).toEqual([uid(4)]); expect(x.trust).toEqual([[uid(2), 'food', 'high']]);
  expect((await t.db.query(`select user_id, details->'activity' a from extras order by user_id`)).rows).toEqual([{ user_id: uid(2), a: true }, { user_id: uid(3), a: false }]);
}, 60000);

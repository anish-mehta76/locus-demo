/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { sameData, type Synced } from '@/logic/merge';
import { scoreOf } from '@/logic/ranking';

const file = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
/** Runs the psql script in a throwaway Postgres: pulls in \i files, drops the other backslash commands. */
const script = file('supabase/privacy_test.sql').replace(/^\\i (.*)$/gm, (_: string, f: string) => file(f)).replace(/\\g \/dev\/null/g, ';').replace(/^\\.*$/gm, '');

it('keeps every privacy rule', async () => { await (await PGlite.create()).exec(script); });

describe('saving an account', () => {
  let db: PGlite;
  const A = '00000000-0000-0000-0000-00000000000a', B = '00000000-0000-0000-0000-00000000000b';
  const as = async <T>(who: string | null, sql: string, args: unknown[] = []) => db.transaction(async (tx) => {
    await tx.query(`select set_config('test.uid', $1, true)`, [who ?? '']);
    await tx.exec(`set local role ${who ? 'authenticated' : 'anon'}`);
    return (await tx.query<T>(sql, args)).rows;
  });
  const save = (who: string, d: Synced, base: number) => as<{ rev: number }>(who, 'select save_my_data($1, $2, $3) rev', [d, { food: 90 }, base]).then((r) => r[0].rev);
  const load = (who: string) => as<{ r: { rev: number; username: string; onboarded: boolean; data: Synced } | null }>(who, 'select load_my_data() r').then((r) => r[0]?.r);
  const data: Synced = {
    name: 'Ana', homeHood: 'c:h', favorites: ['p3', 'p1', 'p2'], least: ['p4'], swipes: { p1: 'like', p5: 'unseen' }, overrides: { food: 80 }, checkins: ['p3', 'p1', 'p2'], wants: ['p6', 'p4'],
    ranking: { great: ['p2', 'p1'], fine: [], no: ['p3'] }, tips: { p1: 'Go early' }, privacy: 'friends',
    when: { p1: 1798000000000 }, visits: { p1: [1797000000000, 1798000000000] }, duels: [{ win: 'p2', lose: 'p1', at: 1798000000001 }], overrideAt: { food: 1798000000002 },
    journal: { e1: { id: 'e1', placeId: 'p1', at: 1798000000000, note: 'Corner table', best: ['The slice'], people: ['Bea'], again: true, shared: true } }, lists: [{ id: 'l1', title: 'Take my parents', placeIds: ['p2', 'p1'], ranked: true, notes: { p1: 'Quiet' }, at: 1798000000003 }], challenges: { kinds: 1798000000004 }, activity: true, bio: 'Good benches', photo: '', ring: 'lime', banner: 'hills', mostFriends: 6,
    trips: [{ id: 't1', title: 'Saturday', cityId: 'c', hoodIds: ['c:h'], mode: 'mix', options: { start: 600, end: 1320, weekday: 6, budget: 'medium', travel: 'walk', scope: 'city', startPoint: { lat: 1.5, lng: 2.5 } }, startName: 'My hotel', swipes: { p1: 'like' }, must: ['p1'], later: [], guide: 'public', own: true, stays: { p1: 45 }, from: 'u-bob',
      plan: { stops: [{ placeId: 'p1', arrive: 600, leave: 660, travelFromPrev: 0 }, { placeId: 'p2', arrive: 720, leave: 780, travelFromPrev: 10, meal: 'lunch' }], areas: ['c:h'], travelTotal: 10, travelToEnd: 0, spend: 40 } }],
  };
  beforeAll(async () => {
    db = await PGlite.create();
    await db.exec(script.slice(0, script.indexOf('create function u(')));
    await db.exec(`insert into auth.users values ('${A}'), ('${B}'); insert into cities values ('c', 'C', 'NY', 1, 0, 0); insert into neighborhoods values ('c:h', 'c', 'H', null, 0, 0);
      insert into places select 'p' || n, 'c:h', 'P' || n, 'food', 'pizza', 1, 0, 1440, '{}', 30, '', '', 0, 0, true from generate_series(1, 6) n;`);
    await as(A, `select claim_username(' Ana_1 ')`); await as(B, `select claim_username('bea')`);
  });
  it('gives back exactly what was saved', async () => {
    expect(await load(A)).toMatchObject({ rev: 0, username: 'ana_1', onboarded: false });
    expect(await save(A, data, 0)).toBe(1);
    const back = (await load(A))!;
    expect(back.data).toEqual(data);
    expect(sameData(back.data, data)).toBe(true);
    const next: Synced = { ...data, checkins: ['p1', 'p6'], wants: ['p2'], ranking: { great: ['p6'], fine: ['p1'], no: [] }, swipes: {}, trips: [] };
    expect(await save(A, next, 1)).toBe(2);
    expect((await load(A))!.data).toEqual(next);
    expect(await save(A, data, 2)).toBe(3);
  });
  it('scores each category on its own, the way the app does', async () => {
    const D = '00000000-0000-0000-0000-00000000000d', cat = (id: string) => (id.startsWith('w') ? 'walks' : 'food');
    await db.exec(`insert into auth.users values ('${D}'); insert into places select 'w' || n, 'c:h', 'W' || n, 'walks', 'walk', 0, 0, 1440, '{}', 30, '', '', 0, 0, true from generate_series(1, 3) n;
      insert into places values ('hall', 'c:h', 'Hall', 'landmarks', 'market hall', 1, 0, 1440, '{}', 30, '', '', 0, 0, true);`);
    await as(D, `select claim_username('dee')`);
    const ranking = { great: ['w1', 'p1', 'p2', 'w2', 'hall', 'p3'], fine: ['w3', 'p4'], no: ['p5'] };
    await save(D, { ...data, checkins: Object.values(ranking).flat(), wants: [], tips: {}, trips: [], ranking }, 0);
    const scores = async () => Object.fromEntries((await db.query<{ place_id: string; score: string }>(`select place_id, score from ratings where user_id = '${D}'`)).rows.map((r) => [r.place_id, Number(r.score)]));
    const app = Object.fromEntries(Object.values(ranking).flat().map((id) => [id, scoreOf(ranking, id, cat)]));
    expect(await scores()).toEqual(app);
    expect((await load(D))!.data.ranking).toEqual(ranking);
    // Scores saved before this rule are put right by the update itself.
    await db.exec(`update ratings set score = case bucket when 'great' then 7 when 'fine' then 4 else 1 end where user_id = '${D}'`);
    await db.exec(file('supabase/migrations/0008_categories.sql'));
    expect(await scores()).toEqual(app);
    await as(D, 'select delete_my_account()');
  });
  it('keeps visit history when an older version of the app saves without it', async () => {
    const { when, visits, duels, overrideAt, ...older } = data, rev = (await load(A))!.rev;
    await save(A, older as Synced, rev);
    expect((await load(A))!.data).toMatchObject({ when, visits, duels, overrideAt });
  });
  it('leaves the photo and bio alone when an older app saves, and the photo when a newer one doesn’t send it', async () => {
    const photo = Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...Array(120).fill(7), 0xff, 0xd9]).toString('base64'), rev = async () => (await load(A))!.rev;
    await save(A, { ...data, photo }, await rev()); const { bio, ring, banner, mostFriends, ...older } = data, { photo: _, ...newer } = { ...data, bio: 'New' };
    await save(A, { ...older, photo: undefined } as unknown as Synced, await rev()); expect((await load(A))!.data).toMatchObject({ bio, ring, banner, mostFriends, photo });
    await save(A, newer as Synced, await rev()); expect((await load(A))!.data).toMatchObject({ bio: 'New', photo });
    await save(A, data, await rev()); expect((await load(A))!.data.photo).toBe('');
  });
  it('refuses a save from a device that is behind, and changes nothing if any part is wrong', async () => {
    await expect(save(A, data, 1)).rejects.toMatchObject({ code: 'PT409' });
    await expect(save(A, { ...data, name: 'Changed', visits: {}, checkins: ['p1', 'nowhere'] }, (await load(A))!.rev)).rejects.toMatchObject({ code: '23503' });
    expect(sameData((await load(A))!.data, data)).toBe(true); // the order of check-ins carries no meaning
  });
  it('starts over: empties one account, keeps the account, and won’t let an old copy back in', async () => {
    const C = '00000000-0000-0000-0000-00000000000c';
    await db.exec(`insert into auth.users values ('${C}')`); await as(C, `select claim_username('cleo')`);
    await as(C, `select ask_friend('bea')`); await as(B, `select answer_friend('${C}', true)`);
    await save(C, data, 0);
    const other = (await load(A))!;
    expect((await as<{ n: number }>(C, 'select reset_my_data() n'))[0].n).toBe(1);
    const now = (await load(C))! as { rev: number; username: string; onboarded: boolean; resets: number; data: Synced };
    expect(now).toMatchObject({ rev: 2, resets: 1, username: 'cleo', onboarded: false });
    expect(now.data).toMatchObject({ name: 'Ana', privacy: 'friends', checkins: [], wants: [], favorites: [], swipes: {}, tips: {}, trips: [], ranking: { great: [], fine: [], no: [] } });
    for (const t of ['home_picks', 'swipes', 'checkins', 'wants', 'ratings', 'taste_profiles', 'itineraries', 'history']) expect((await db.query(`select 1 from ${t} where user_id = '${C}'`)).rows, t).toEqual([]);
    expect((await db.query(`select 1 from follows where accepted and '${C}' in (follower::text, followee::text)`)).rows).toHaveLength(1);
    await expect(save(C, data, 2)).rejects.toMatchObject({ code: 'PT409' }); // an old app that never heard of the reset
    expect(await save(C, { ...data, resets: 1 } as Synced, 2)).toBe(3);
    expect(await load(A)).toEqual(other);
    await expect(as(null, 'select reset_my_data()')).rejects.toMatchObject({ code: '42501' });
    await as(C, 'select delete_my_account()');
  });
  it('keeps people out of each other’s accounts', async () => {
    expect((await load(B))!.data.checkins).toEqual([]);
    for (const t of ['home_picks', 'swipes', 'checkins', 'wants', 'ratings', 'taste_profiles', 'itinerary_private', 'history']) expect(await as(B, `select * from ${t}`), t).toEqual([]);
    expect(await as(B, 'select options from itineraries')).toEqual([]); // not even a public guide, which arrives through person_page
    await db.exec(`update users set privacy = 'everyone' where id = '${A}'`);
    const [{ p: page }] = await as<{ p: { guides: object[] } }>(B, 'select person_page($1) p', [A]), seen = page.guides;
    await db.exec(`update users set privacy = 'friends' where id = '${A}'`);
    expect(seen).toHaveLength(1);
    expect(JSON.stringify(seen)).not.toMatch(/startPoint|hotel|swipes|u-bob|stays/);
    for (const t of ['users', 'ratings', 'checkins', 'wants', 'itinerary_private', 'history']) await expect(as(null, `select * from ${t}`), t).rejects.toMatchObject({ code: '42501' });
    await expect(as(null, 'select load_my_data()')).rejects.toMatchObject({ code: '42501' });
  });
  it('checks usernames, and asking someone doesn’t open their profile', async () => {
    await expect(as(B, `select claim_username('ANA_1')`)).rejects.toMatchObject({ code: '23505' });
    await expect(as(B, `select claim_username('no spaces')`)).rejects.toMatchObject({ code: '23514' });
    expect(await as(A, `select ask_friend('@Bea') x`)).toEqual([{ x: 'asked' }]);
    const [{ x }] = await as<{ x: { incoming: object[]; friends: object[] } }>(B, 'select my_people() x');
    expect(x).toMatchObject({ friends: [], incoming: [{ id: A, username: 'ana_1', name: 'Ana' }] });
    expect(Object.keys(x.incoming[0]).sort()).toEqual(['id', 'name', 'username']);
    expect(await as(B, 'select * from users where id = $1', [A])).toEqual([]);
  });
  it('deletes everything with the account', async () => {
    await as(A, 'select delete_my_account()');
    for (const t of ['users', 'home_picks', 'swipes', 'checkins', 'wants', 'ratings', 'itineraries', 'itinerary_private', 'follows', 'profiles', 'history']) expect((await db.query(`select * from ${t} where ${t}::text like '%000a%'`)).rows, t).toEqual([]);
  });
});

describe('people', () => {
  let db: PGlite;
  const id = (n: number) => `00000000-0000-0000-0000-0000000000${String(n).padStart(2, '0')}`;
  const as = async <T>(n: number, sql: string) => db.transaction(async (tx) => { await tx.query(`select set_config('test.uid', $1, true)`, [id(n)]); await tx.exec('set local role authenticated'); return (await tx.query<{ x: T }>(`select ${sql} x`)).rows[0].x; });
  type City = { scores: Record<string, [number | null, number, number, number]>; tips: { userId: string; tip: string; local: boolean }[] };
  type People = { friends: { id: string; seen: boolean; ratings?: [string, number][]; guides?: { title: string }[] }[]; incoming: object[]; outgoing: object[]; trust: string[][]; blocked: string[] };
  const city = (n: number) => as<City>(n, `city_ratings('c')`), people = (n: number) => as<People>(n, 'my_people()');
  const rate = (n: number, place: string, score: number, tip?: string) => db.query(`with c as (insert into checkins values ($1, $2)) insert into ratings values ($1, $2, $3, 1, $4, $5)`, [id(n), place, score >= 7 ? 'great' : score >= 4 ? 'fine' : 'no', score, tip ?? null]);
  beforeAll(async () => {
    db = await PGlite.create();
    await db.exec(script.slice(0, script.indexOf('create function u(')));
    await db.exec(`insert into cities values ('c', 'C', 'NY', 1, 0, 0), ('d', 'D', 'NY', 1, 0, 0); insert into neighborhoods values ('c:h', 'c', 'H', null, 0, 0), ('c:x', 'c', 'X', null, 0, 0), ('d:h', 'd', 'H', null, 0, 0);
      insert into places select 'p' || n, 'c:h', 'P', 'food', 'pizza', 1, 0, 1440, '{}', 30, '', '', 0, 0, false from generate_series(1, 9) n; insert into places values ('q1', 'd:h', 'Q', 'food', 'pizza', 1, 0, 1440, '{}', 30, '', '', 0, 0, false);`);
    // 1 me, 2 friend, 3 public visitor, 4 private friend, 5-8 private locals, 9 private visitor
    for (let n = 1; n <= 9; n++) await db.query(`with a as (insert into auth.users values ($1)) select 1`, [id(n)]).then(() => db.query('insert into users (id, username, name, home_neighborhood_id, privacy) values ($1, $2, $3, $4, $5)', [id(n), `user${n}`, `User ${n}`, n === 3 || n === 9 ? 'c:x' : 'c:h', n === 3 ? 'everyone' : n <= 2 ? 'friends' : 'me']));
    for (const [a, b] of [[1, 2], [2, 1], [1, 4], [4, 1]]) { await as(a, `ask_friend('user${b}')`); await as(b, `answer_friend('${id(a)}', true)`); }
    await rate(1, 'p1', 9.9); await rate(2, 'p1', 8, 'Sit outside'); await rate(3, 'p1', 7, 'Cash only'); await rate(4, 'p1', 1.5, 'secret'); for (const n of [5, 6, 7]) await rate(n, 'p1', 5); await rate(9, 'p1', 2.5);
  });
  it('lets someone follow only once they’re let in', async () => {
    expect((await people(1)).friends.map((f) => f.id)).toEqual([id(2), id(4)]);
    expect(await as(1, `ask_friend('user2')`)).toBe('friends'); expect(await as(1, `ask_friend('USER1')`)).toBe('self'); expect(await as(1, `ask_friend('ghost')`)).toBe('nobody');
    expect(await as(1, `ask_friend('user5')`)).toBe('asked'); expect(await as(1, `ask_friend('user5')`)).toBe('waiting');
    expect((await people(5)).friends).toEqual([]);
    expect(await as(5, `answer_friend('${id(1)}', false)`)).toBe(true); expect((await people(1)).outgoing).toEqual([]);
  });
  it('gives a private friend’s name and nothing else', async () => {
    const [bob, quiet] = (await people(1)).friends;
    expect(bob).toMatchObject({ seen: true, ratings: [['p1', 8]] });
    expect(Object.keys(quiet).sort()).toEqual(['id', 'name', 'seen', 'username']);
  });
  it('averages everyone else, and never gives one hidden rating away', async () => {
    const { scores, tips } = await city(1);
    // Locals: 8, 1.5, 5, 5, 5. Everyone adds the public 7, but not the lone private visitor's 2.5.
    expect(scores.p1).toEqual([4.9, 5, 5.3, 6]);
    expect(tips.map((t) => [t.tip, t.local])).toEqual(expect.arrayContaining([['Sit outside', true], ['Cash only', false]])); expect(tips).toHaveLength(2);
    expect(await as(1, `city_ratings('d')`)).toEqual({ scores: {}, tips: [] });
    await as(1, `block_person('${id(4)}')`); // blocking a private friend must not change the average
    expect((await city(1)).scores.p1).toEqual([4.9, 5, 5.3, 6]);
    expect((await people(1)).friends.map((f) => f.id)).toEqual([id(2)]);
    expect(await as(4, `ask_friend('user1')`)).toBe('nobody');
    await as(1, 'unblock_everyone()'); expect((await people(1)).blocked).toEqual([]);
  });
  it('trusts friends only, and forgets it when they part', async () => {
    expect(await as(1, `set_trust('${id(3)}', 'food', 'high')`)).toBe(false);
    expect(await as(1, `set_trust('${id(2)}', 'food', 'high')`)).toBe(true);
    expect((await people(1)).trust).toEqual([[id(2), 'food', 'high']]); expect((await people(2)).trust).toEqual([]);
    await as(1, `set_trust('${id(2)}', 'food', null)`); expect((await people(1)).trust).toEqual([]);
    await as(1, `set_trust('${id(2)}', 'food', 'low')`); await as(2, `drop_friend('${id(1)}')`);
    expect(await people(1)).toMatchObject({ friends: [], trust: [] });
    expect((await city(1)).tips.map((t) => t.tip)).toEqual(['Cash only']); // no longer a friend, so no longer visible
  });
  it('files one report, and only for a tip you could see', async () => {
    for (const w of [3, 3, 4]) await as(1, `report_tip('${id(w)}', 'p1')`);
    expect((await db.query('select user_id, reason from reports')).rows).toEqual([{ user_id: id(3), reason: 'Cash only' }]);
  });
  it('shares public guides with friends, without private details', async () => {
    await as(1, `ask_friend('user2')`); await as(2, `answer_friend('${id(1)}', true)`);
    await db.query(`insert into itineraries (user_id, city_id, title, options, is_guide, is_public) values ($1, 'c', 'Out', '{"plan":{"areas":[]}}', true, true), ($1, 'c', 'Mine', '{"plan":{}}', true, false), ($1, 'c', 'Trip', '{"plan":{}}', false, false)`, [id(2)]);
    expect((await people(1)).friends[0].guides).toMatchObject([{ title: 'Out', plan: { stops: [] } }]);
  });
  it('is closed to anyone signed out', async () => {
    for (const f of ['my_people()', `city_ratings('c')`, `ask_friend('user2')`]) await expect(db.transaction(async (tx) => { await tx.exec('set local role anon'); await tx.query(`select ${f}`); })).rejects.toMatchObject({ code: '42501' });
  });
});

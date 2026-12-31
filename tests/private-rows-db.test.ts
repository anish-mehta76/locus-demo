import { beforeAll, describe, expect, it } from 'vitest';
import { database, uid } from './db';

const NEWER = ['0010_feed', '0011_photos', '0012_decisions', '0013_shared_lists', '0014_follows', '0015_private_rows'];
const PHOTO = 'a'.repeat(24), JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...Array(120).fill(7), 0xff, 0xd9]).toString('base64');
const trip = { id: 't1', title: 'Near home', cityId: 'c', hoodIds: ['c:h'], mode: 'mix', options: { start: 600, end: 1320, startPoint: { lat: 1.5, lng: 2.5 } }, guide: 'public', plan: { stops: [{ placeId: 'c~p1', arrive: 600, leave: 660, travelFromPrev: 0 }], areas: ['c:h'] } };
const mine = (n: number, privacy: string) => {
  const at = Date.now() - 864e5;
  return { name: `User ${n}`, homeHood: 'c:h', privacy, favorites: ['c~p1'], least: [], swipes: { 'c~p2': 'like' }, overrides: { food: 80 }, checkins: ['c~p1'], wants: ['c~p4'], ranking: { great: ['c~p1'], fine: [], no: [] }, tips: { 'c~p1': 'Go early' }, trips: [trip],
    when: { 'c~p1': at, 'c~p4': at }, visits: { 'c~p1': [at] }, duels: [], overrideAt: {}, journal: { e1: { id: 'e1', placeId: 'c~p1', at, note: 'Corner table', shared: true, photos: [PHOTO] } }, lists: [], challenges: {}, activity: true, bio: `bio ${n}`, photo: JPEG, ring: '', banner: '', mostFriends: 0 };
};
/** Every table with somebody's things in it that the app's key can ask for, and the column that says whose. Stops go by their plan. */
const OWNED = { users: 'id', taste_profiles: 'user_id', checkins: 'user_id', ratings: 'user_id', wants: 'user_id', itineraries: 'user_id', guides: 'user_id', swipes: 'user_id', home_picks: 'user_id', history: 'user_id', extras: 'user_id', profiles: 'user_id' };

// 1 follows 2 ("Followers"). 4 follows nobody. 5 is "Everyone", 6 is "Only me", and 5 has blocked 3.
describe('reading rows directly', () => {
  let t: Awaited<ReturnType<typeof database>>;
  const one = async <T>(who: number | null, sql: string, args: unknown[] = []) => (await t.as<{ x: T }>(who, `select ${sql} x`, args))[0].x;
  const save = (n: number, d: object, base: number) => one<number>(n, `save_my_data($1, '{"food": 90}', $2)`, [d, base]);
  beforeAll(async () => {
    t = await database(NEWER);
    await t.db.exec('truncate follows'); await t.db.query('insert into follows values ($1, $2, true)', [uid(1), uid(2)]);
    for (const [n, privacy] of [[1, 'friends'], [2, 'friends'], [5, 'everyone'], [6, 'me']] as const) { expect(await one(n, 'save_photo($1, $2)', [PHOTO, JPEG])).toBe('saved'); await save(n, mine(n, privacy), 0); }
    await one(5, 'block_person($1)', [uid(3)]);
  }, 60000);

  it.each([['a follower', 1, 2], ['a stranger', 4, 2], ['anyone, of “Everyone”', 4, 5], ['anyone, of “Only me”', 4, 6], ['someone blocked', 3, 5], ['whoever did the blocking', 5, 3]])('gives nothing to %s', async (_, who, whose) => {
    for (const [table, column] of Object.entries(OWNED)) expect(await t.as(who, `select * from ${table} where ${column} = $1`, [uid(whose)]), table).toEqual([]);
  });
  it('gives only your own when nobody is named', async () => {
    for (const [table, column] of Object.entries(OWNED)) {
      const rows = await t.as<{ who: string }>(1, `select ${column} who from ${table}`);
      expect(rows.length, table).toBeGreaterThan(0); expect(rows.every((r) => r.who === uid(1)), table).toBe(true);
    }
    expect(await t.as(1, 'select * from itinerary_stops')).toHaveLength(1); expect(await t.as(1, 'select * from itinerary_private')).toHaveLength(1);
    expect(await t.as(4, 'select * from itinerary_stops')).toEqual([]);
  });
  it('gives a signed-out visitor the places and nothing of anyone’s', async () => {
    for (const table of [...Object.keys(OWNED), 'itinerary_stops', 'itinerary_private']) await expect(t.as(null, `select * from ${table}`), table).rejects.toThrow(/permission denied/);
    for (const table of ['cities', 'neighborhoods', 'places']) expect((await t.as(null, `select * from ${table}`)).length, table).toBeGreaterThan(0);
  });
  it('doesn’t answer “could I see them?” either', async () => { for (const n of [null, 4]) await expect(t.as(n, 'select can_see($1)', [uid(5)])).rejects.toThrow(/permission denied/); });
  it('still lets nobody change what isn’t theirs', async () => {
    expect(await t.as(1, 'update ratings set score = 7 where user_id = $1 returning 1', [uid(2)])).toEqual([]); expect(await t.as(1, 'delete from checkins where user_id = $1 returning 1', [uid(2)])).toEqual([]);
    expect(await t.as(1, `update users set name = 'x' where id = $1 returning 1`, [uid(2)])).toEqual([]);
  });

  it('still shows people what they may see, through the functions', async () => {
    const card = { seen: true, bio: 'bio 2', ratings: [['c~p1', 8.5]], wants: ['c~p4'], taste: { food: 90 }, guides: [{ title: 'Near home', plan: { stops: [{ placeId: 'c~p1' }] } }] };
    expect(await one(1, 'person_page($1)', [uid(2)])).toMatchObject(card); expect(await one(1, 'my_people()')).toMatchObject({ friends: [{ id: uid(2), ...card }] });
    expect(await one(4, 'person_page($1)', [uid(5)])).toMatchObject({ seen: true, bio: 'bio 5' });
    for (const [who, whose] of [[4, 2], [4, 6], [3, 5]]) expect(await one(who, 'person_page($1)', [uid(whose)])).toBeNull();
    const feed = await one<{ items: object[] }>(1, 'friend_feed()');
    expect(feed.items).toContainEqual(expect.objectContaining({ userId: uid(2), placeId: 'c~p1', visit: 'first', tip: 'Go early' })); expect(JSON.stringify(feed)).not.toMatch(/created_at|\d\d:\d\d/);
    expect(await one(4, 'friend_feed()')).toMatchObject({ items: [] });
    expect(await t.as(1, 'select * from get_photos($1, $2)', [[PHOTO], uid(2)])).toEqual([{ id: PHOTO, data: JPEG }]); expect(await t.as(4, 'select * from get_photos($1, $2)', [[PHOTO], uid(2)])).toEqual([]);
    expect(await t.as(1, 'select id from get_faces($1)', [[uid(2)]])).toEqual([{ id: uid(2) }]);
    const city = await one<{ scores: object; tips: { userId: string }[] }>(1, `city_ratings('c')`);
    expect(city.scores).toHaveProperty(['c~p1']); expect(city.tips.map((x) => x.userId).sort()).toEqual([uid(2), uid(5)]);
  });
  it('leaves shared lists and decisions working', async () => {
    const list = await one<string>(1, `start_shared_list('Trip', 'c', null, 1, '{}')`); expect(await one(1, `add_shared_place($1, 'c~p1')`, [list])).toBe('ok');
    const { code } = await one<{ code: string }>(1, 'load_shared_list($1)', [list]);
    expect(await one(4, 'load_shared_list($1)', [list])).toBeNull(); expect(await one(4, 'join_shared_list($1)', [code])).toBe(list); expect(await one(4, 'load_shared_list($1)', [list])).toMatchObject({ people: [{ name: 'User 1' }, { name: 'User 4' }], items: [{ placeId: 'c~p1' }] });
    const which = await one<string>(1, `start_decision('c', 'food', 'Dinner', null, '{}')`), d = await one<{ code: string }>(1, 'read_decision($1)', [which]);
    expect(await one(4, 'read_decision($1)', [which])).toBeNull(); expect(await one(4, 'join_decision($1)', [d.code])).toBe(which); expect(await one(4, 'read_decision($1)', [which])).toMatchObject({ people: [{ name: 'User 1' }, { name: 'User 4' }] });
  });
  it('leaves your own account working: load, save, a new username, starting over', async () => {
    const read = () => one<{ rev: number; username: string; onboarded: boolean; data: { checkins: string[]; trips: object[]; bio: string } }>(2, 'load_my_data()');
    expect(await read()).toMatchObject({ rev: 1, username: 'user2', data: { checkins: ['c~p1'], wants: ['c~p4'], tips: { 'c~p1': 'Go early' }, bio: 'bio 2', trips: [{ title: 'Near home', guide: 'public', options: { startPoint: { lat: 1.5 } }, plan: { stops: [{ placeId: 'c~p1' }] } }] } });
    expect(await save(2, { ...mine(2, 'friends'), checkins: ['c~p1', 'c~p2'], bio: 'new' }, 1)).toBe(2); await expect(save(2, mine(2, 'friends'), 1)).rejects.toThrow('stale');
    expect((await read()).data).toMatchObject({ checkins: ['c~p1', 'c~p2'], bio: 'new' });
    expect(await one(2, `claim_username('Second')`)).toBe('second'); await expect(one(2, `claim_username('user1')`)).rejects.toThrow(/duplicate key/);
    await t.db.query(`insert into auth.users values ('00000000-0000-0000-0000-000000000007')`); expect(await one(7, `claim_username('seven')`)).toBe('seven'); expect(await one(7, 'load_my_data()')).toMatchObject({ onboarded: false });
    expect(await one(2, 'reset_my_data()')).toBe(1); expect(await read()).toMatchObject({ username: 'second', onboarded: false, data: { checkins: [], trips: [], bio: '' } });
  });
});

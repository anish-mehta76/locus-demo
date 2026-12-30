import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cityData, loadCity, place } from '@/data';
import { FRIENDS, sampleUser } from '@/data/people';
import { dayLine, FEED_DAYS, firstOf, fits, markerOf, mergeItems, recommends, sampleActivity, says, type FeedItem } from '@/logic/feed';
import { database, uid } from './db';

const item = (day: string, x: Partial<FeedItem> = {}): FeedItem => ({ userId: 'bob', placeId: 'c~1', day, ...x });

describe('putting the feed together', () => {
  it('makes one item of what a friend did at one place on one day', () => {
    const got = mergeItems([
      item('2026-12-30', { saved: true }), item('2026-12-30', { visit: 'first' }), item('2026-12-30', { score: 8.2 }), item('2026-12-30', { entries: [{ id: 'a' }] }), item('2026-12-30', { entries: [{ id: 'a' }, { id: 'b' }] }),
      item('2026-12-29', { visit: 'first' }), item('2026-12-30', { placeId: 'c~2', visit: 'again' }), item('2026-12-30', { userId: 'ann', visit: 'first' }),
    ]);
    expect(got).toEqual([item('2026-12-30', { userId: 'ann', visit: 'first' }), item('2026-12-30', { visit: 'first', score: 8.2, entries: [{ id: 'a' }, { id: 'b' }] }), item('2026-12-30', { placeId: 'c~2', visit: 'again' }), item('2026-12-29', { visit: 'first' })]);
    expect(mergeItems([...got, ...got])).toEqual(got); // the same page twice changes nothing
  });
  it('dates each one, and reads a day ahead as today', () => {
    expect(['2027-01-02', '2027-01-01', '2026-12-31', '2026-12-26', '2026-12-25', '2026-11-20', '2025-12-01'].map((d) => dayLine(d, '2027-01-01'))).toEqual(['Today', 'Today', 'Yesterday', 'Saturday', 'Dec 25', 'Nov 20', 'Dec 1, 2025']);
  });
  it('marks only what a card doesn’t already show', () => {
    expect([item('d', { saved: true }), item('d', { visit: 'again', score: 8 }), item('d', { visit: 'first' }), item('d', { score: 8 }), item('d', { tip: 'x' })].map(markerOf)).toEqual(['Wants to go', 'Went back', null, null, null]);
  });
  it('filters, and stops at the end', () => {
    const visit = item('2026-12-30', { visit: 'first', score: 6.9 }), top = item('2026-12-29', { score: 7 }), save = item('2026-12-28', { saved: true }), tip = item('2026-12-27', { tip: 'Go early' }), again = item('2026-12-26', { entries: [{ id: 'a', again: true }] }), wrote = item('2026-12-25', { entries: [{ id: 'b', note: 'Loud' }] });
    const all = [visit, top, save, tip, again, wrote], of = (f: Parameters<typeof fits>[1]) => firstOf(all, f, 20).items;
    expect(of('visits')).toEqual([visit, again, wrote]); expect(of('saved')).toEqual([save]); expect(of('recommended')).toEqual([top, tip, again]); expect(recommends(wrote)).toBe(false);
    expect(firstOf(all, 'all', 4)).toEqual({ items: all.slice(0, 4), more: true }); expect(firstOf(all, 'all', 6).more).toBe(false);
  });
  it('says what happened', () => {
    expect(says(item('d', { visit: 'first', score: 8, tip: 'x' }))).toBe('went here, ranked it and left a tip');
    expect(says(item('d', { visit: 'again', entries: [{ id: 'a' }] }))).toBe('went back here and shared the visit');
    expect([says(item('d', { score: 8 })), says(item('d', { saved: true })), says(item('d'))]).toEqual(['ranked this', 'wants to go here', '']);
  });
});

describe('sample friends', () => {
  const NY = 'new-york-ny', today = '2026-12-30';
  beforeAll(async () => { await loadCity(NY); });
  const feed = (day = today) => ['u-bob', 'u-mei', 'u-dante'].flatMap((id) => sampleActivity(sampleUser(id)!, [cityData(NY)!.places], [], day));
  it('did believable things at real places of many kinds, and wrote nothing', () => {
    if (!FRIENDS.length) return;
    const got = feed();
    expect(got).toEqual(feed());
    expect(got.length).toBeGreaterThan(15);
    const kinds = new Set(got.map((i) => place(i.placeId)!.category));
    expect(kinds.has('food')).toBe(true); expect(kinds.size).toBeGreaterThan(2);
    expect(got.some((i) => i.saved) && got.some((i) => i.visit) && got.some((i) => i.score)).toBe(true);
    for (const i of got) { expect(i.tip ?? i.entries).toBeUndefined(); expect(i.day <= today && Date.parse(today) - Date.parse(i.day) < FEED_DAYS * 864e5).toBe(true); }
  });
  it('get a day older each day', () => {
    if (!FRIENDS.length) return;
    const key = (i: FeedItem) => `${i.userId}${i.placeId}${i.day}`, tomorrow = new Set(feed('2026-12-31').map(key));
    expect(feed().filter((i) => i.day > '2026-11-05').every((i) => tomorrow.has(key(i)))).toBe(true);
  });
});

describe('the database', () => {
  type Reply = { items: FeedItem[]; next: string | null };
  const DAY = 864e5, NOON = Date.now() - 2 * DAY, ms = (ago: number) => Date.now() - ago * DAY;
  const pacific = (at: number) => new Date(at).toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' });
  let t: Awaited<ReturnType<typeof database>>;
  const feed = async (who: number | null, args: [string | null, number, string] = [null, 20, 'all']) => (await t.as<{ r: Reply }>(who, 'select friend_feed($1, $2, $3) r', args))[0].r;
  /** Whatever a person's device might have saved, well-formed or not. */
  const saves = async (n: number, history: object, extras: object) => {
    await t.db.query('insert into history values ($1, $2) on conflict (user_id) do update set details = excluded.details', [uid(n), JSON.stringify(history)]);
    await t.db.query('insert into extras values ($1, $2) on conflict (user_id) do update set details = excluded.details', [uid(n), JSON.stringify(extras)]);
  };
  const been = (n: number, p: string, score?: number, tip?: string) => t.db.exec(`insert into checkins values ('${uid(n)}', '${p}', now()); ${score ? `insert into ratings values ('${uid(n)}', '${p}', 'great', 1, ${score}, ${tip ? `'${tip}'` : 'null'}, now());` : ''}`);
  const usual = { when: { 'c~p1': NOON, 'c~p5': ms(3) }, visits: { 'c~p1': [NOON] } };
  beforeAll(async () => { t = await database(['0010_feed']); }, 60000);
  beforeEach(async () => {
    await t.db.exec(`truncate history, extras, checkins, wants, blocks, reports cascade; update users set privacy = 'friends'; delete from friendships;
      insert into friendships values ('${uid(1)}', '${uid(2)}', true), ('${uid(3)}', '${uid(1)}', true), ('${uid(2)}', '${uid(3)}', true)`);
    await been(2, 'c~p1', 8.5, 'Go early'); await t.db.exec(`insert into wants values ('${uid(2)}', 'c~p5', 1)`);
    await saves(2, usual, { activity: true });
  });

  it('shows friends the day, never the time', async () => {
    const r = await feed(1);
    expect(r).toEqual({ next: null, items: [{ userId: uid(2), placeId: 'c~p1', day: pacific(NOON), visit: 'first', score: 8.5, tip: 'Go early' }, { userId: uid(2), placeId: 'c~p5', day: pacific(ms(3)), saved: true }] });
  });
  it('shows nothing from anyone who hasn’t turned it on', async () => {
    for (const activity of [false, undefined, null, 'true', 1, [true]]) { await saves(2, usual, { activity }); expect((await feed(1)).items).toEqual([]); }
    await t.db.exec('delete from extras'); expect((await feed(1)).items).toEqual([]);
  });
  it('shows nothing to strangers, to people still waiting, or to nobody', async () => {
    expect((await feed(4)).items).toEqual([]);
    await t.db.exec(`update users set privacy = 'everyone'; insert into friendships values ('${uid(4)}', '${uid(2)}', false)`);
    expect((await feed(4)).items).toEqual([]);
    expect((await feed(2)).items).toEqual([]); // nor your own
    await expect(feed(null)).rejects.toThrow(/permission denied/);
    for (const f of [`activity_of('${uid(2)}')`, `sees_activity('${uid(2)}')`]) await expect(t.as(1, `select ${f}`)).rejects.toThrow(/permission denied/);
    for (const x of ['history', 'extras']) expect(await t.as(1, `select * from ${x}`)).toEqual([]);
  });
  it('stops for “Only me”, and for a block either way', async () => {
    await t.db.exec(`update users set privacy = 'me' where id = '${uid(2)}'`); expect((await feed(1)).items).toEqual([]);
    await t.db.exec(`update users set privacy = 'friends'`);
    for (const [a, b] of [[1, 2], [2, 1]]) {
      await t.db.exec(`delete from blocks; insert into blocks values ('${uid(a)}', '${uid(b)}')`); // still friends, to test the block alone
      expect((await feed(1)).items).toEqual([]);
    }
    await t.db.exec('delete from blocks'); expect((await feed(1)).items).toHaveLength(2);
  });
  it('shows a shared visit without who came, and gives no sign of a private one', async () => {
    const entry = { placeId: 'c~p1', at: NOON, note: 'SECRET', best: ['SECRET'], people: ['SECRET'], friends: [uid(3)], photos: ['SECRET'], again: false };
    const plain = await feed(1);
    for (const shared of [false, undefined, 'true', 1]) { await saves(2, usual, { activity: true, journal: { e: { ...entry, id: 'e', shared } } }); expect(await feed(1)).toEqual(plain); }
    await saves(2, usual, { activity: true, journal: { e: { ...entry, id: 'e', note: 'The view', best: ['The roof'], photos: ['ph1'], again: true, shared: true }, x: entry } });
    const r = await feed(1);
    expect(r.items[0]).toEqual({ ...plain.items[0], entries: [{ id: 'e', note: 'The view', best: ['The roof'], again: true, photos: ['ph1'] }] });
    expect(JSON.stringify(r)).not.toMatch(/SECRET|people|friends/); expect(JSON.stringify(r)).not.toContain(uid(3));
    await saves(2, usual, { activity: false, journal: { e: { ...entry, shared: true } } }); expect((await feed(1)).items).toEqual([]);
  });
  it('goes back 60 days, tells a return from a first visit, and leaves out what it can’t date', async () => {
    await been(2, 'c~p2'); await been(2, 'c~p3'); await been(2, 'c~p4', 9);
    await saves(2, { when: { 'c~p1': ms(70), 'c~p3': ms(1) }, visits: { 'c~p1': [ms(70), ms(10)], 'c~p2': [ms(61), Date.now() + 3 * DAY] } }, { activity: true });
    expect((await feed(1)).items.map((i) => [i.placeId, i.day, i.visit])).toEqual([['c~p3', pacific(ms(1)), 'first'], ['c~p1', pacific(ms(10)), 'again']]);
  });
  it('doesn’t give away a swipe made after ranking', async () => {
    await t.db.exec(`update ratings set created_at = now() - interval '9 days'`);
    await saves(2, { when: { 'c~p1': ms(1) }, visits: { 'c~p1': [ms(9)] } }, { activity: true });
    expect((await feed(1)).items.map((i) => i.day)).toEqual([pacific(ms(9))]);
  });
  it('isn’t broken by one account’s bad data', async () => {
    await been(3, 'c~p2', 7.5); await been(3, 'c~p3');
    const bad = [
      [null, null], [[], []], ['x', 3], [{ when: 'x', visits: 7 }, { activity: true, journal: 'x' }], [{ when: [1], visits: { 'c~p2': 'x', 'c~p3': [null, 'x', {}, -5, 1e300, true] } }, { activity: true, journal: [1] }],
      [{ when: { 'c~p2': '5', 'c~p3': 1e200 }, visits: {} }, { activity: true, journal: { a: null, b: 1, c: { shared: true }, d: { shared: true, placeId: 'nowhere', at: NOON }, e: { shared: true, placeId: 'c~p2', at: 'x' } } }],
    ];
    for (const [h, e] of bad) { await saves(3, h as object, e as object); expect((await feed(1)).items.map((i) => i.userId)).toEqual([uid(2), uid(2)]); }
    await saves(3, {}, { activity: true, journal: { e: { shared: true, placeId: 'c~p2', at: NOON, note: { a: 1 }, best: 'x', again: 'yes', photos: ['../x', 5, 'ok'] }, f: { shared: true, placeId: 'c~p3', at: NOON, note: 'n'.repeat(9000), best: Array(500).fill('b'.repeat(900)) } } });
    const mine = (await feed(1)).items.filter((i) => i.userId === uid(3));
    expect(mine[0].entries).toEqual([{ id: 'e', photos: ['ok'] }]);
    expect(mine[1].entries![0].note).toHaveLength(1000); expect(mine[1].entries![0].best).toHaveLength(8); expect(mine[1].entries![0].best![0]).toHaveLength(80);
    // Too big to read for everyone else's sake: skipped, and the rest still arrives.
    const noise = Array.from({ length: 60000 }, () => Math.random().toString(36)); await saves(3, usual, { activity: true, journal: {}, lists: [noise, noise.map((x) => `${x}${Math.random()}`)] });
    expect((await feed(1)).items).toHaveLength(2);
  });
  it('pages to an end without gaps or repeats, and caps the size of a page', async () => {
    const visits: Record<string, number[]> = {};
    for (const n of [2, 3]) { await t.db.exec(`insert into checkins select '${uid(n)}', id, now() from places on conflict do nothing`); }
    for (let p = 1; p <= 9; p++) visits[`c~p${p}`] = [1, 2, 3].map((x) => ms(x * 2 + (p % 3)));
    for (const n of [2, 3]) await saves(n, { when: {}, visits }, { activity: true });
    const seen: string[] = []; let next: string | null = null, pages = 0;
    do { const r: Reply = await feed(1, [next, 7, 'all']); expect(r.items.length).toBeLessThanOrEqual(7); seen.push(...r.items.map((i) => `${i.day}|${i.userId}|${i.placeId}`)); next = r.next; pages++; } while (next && pages < 30);
    expect(seen).toHaveLength(54); expect(new Set(seen).size).toBe(54); expect(pages).toBe(8);
    expect(seen.map((s) => s.slice(0, 10))).toEqual(seen.map((s) => s.slice(0, 10)).sort().reverse());
    const big = await feed(1, [null, 100000, 'all']); expect(big.items).toHaveLength(30); expect(mergeItems(big.items)).toEqual(big.items); // same order as the app's
    for (const bad of ['', 'x', "2026-01-01|' or 1=1", '9999-99-99|x|y']) expect((await feed(1, [bad, 5, 'all'])).items).toEqual([]);
  });
  it('filters the same way the app does', async () => {
    await been(2, 'c~p2', 7); await t.db.exec(`update ratings set bucket = 'fine', score = 5 where place_id = 'c~p2'`); await been(2, 'c~p3');
    await saves(2, { when: { ...usual.when, 'c~p2': NOON }, visits: { ...usual.visits, 'c~p2': [NOON] } }, { activity: true, journal: { e: { shared: true, placeId: 'c~p3', at: NOON, again: true } } });
    const all = (await feed(1)).items; expect(all).toHaveLength(4);
    for (const f of ['visits', 'saved', 'recommended'] as const) expect((await feed(1, [null, 20, f])).items).toEqual(all.filter((i) => fits(i, f)));
    expect((await feed(1, [null, 20, 'recommended'])).items.map((i) => i.placeId)).toEqual(['c~p1', 'c~p3']);
    expect((await feed(1, [null, 20, 'nonsense'])).items).toEqual([]);
  });
  it('reports what a friend wrote once, hides it, and tells an outsider nothing', async () => {
    await saves(2, usual, { activity: true, journal: { e: { shared: true, placeId: 'c~p1', at: NOON, note: 'Rude words' } } });
    const report = (who: number, place = 'c~p1') => t.as<{ r: boolean }>(who, 'select report_activity($1, $2) r', [uid(2), place]);
    for (const [who, p] of [[1, 'c~p1'], [1, 'c~p1'], [1, 'c~p5'], [4, 'c~p1']] as const) expect((await report(who, p))[0].r).toBe(true);
    const rows = (await t.db.query<{ reporter: string; reason: string }>('select reporter, reason from reports')).rows;
    expect(rows).toHaveLength(1); expect(rows[0].reporter).toBe(uid(1)); expect(rows[0].reason).toMatch(/Go early.*Rude words/);
    expect((await feed(1)).items[0]).toEqual({ userId: uid(2), placeId: 'c~p1', day: pacific(NOON), visit: 'first', score: 8.5 });
    expect((await feed(3)).items[0].entries).toHaveLength(1);
  });
  it('clears with “Start over” and goes with a deleted account', async () => {
    await t.as(2, 'select reset_my_data()'); expect((await feed(1)).items).toEqual([]);
    await been(2, 'c~p1'); await saves(2, usual, { activity: true }); expect((await feed(1)).items).toHaveLength(1);
    await t.as(2, 'select delete_my_account()'); expect((await feed(1)).items).toEqual([]);
  });
});

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { database, uid } from './db';

type Pick = { yes: boolean; instead?: string };
type V = { title: string; stage: string; starting: boolean; tripId: string | null; options: Record<string, unknown>; stops: { placeId: string; event?: string }[]; final: { placeId: string }[] | null; by: { name: string }; people: { id: string; name: string; me: boolean; out: boolean; picks: Record<string, Pick> }[] };
let t: Awaited<ReturnType<typeof database>>;
beforeAll(async () => { t = await database(['0010_feed', '0011_photos', '0012_decisions', '0013_shared_lists', '0014_follows', '0020_votes']); });
afterAll(() => t.db.close());
const PAIRS = [[1, 2], [1, 3], [2, 3]];
beforeEach(async () => {
  await t.db.exec(`delete from day_votes; delete from blocks; delete from follows; insert into auth.users select ('00000000-0000-0000-0000-00000000000' || n)::uuid from generate_series(1, 6) n on conflict do nothing;
    insert into users (id, username, name) select id, 'user' || right(id::text, 1), 'User ' || right(id::text, 1) from auth.users on conflict do nothing;`);
  for (const [a, b] of PAIRS) await t.db.query('insert into follows values ($1, $2, true), ($2, $1, true)', [uid(a), uid(b)]);
});
const go = async <T = string>(who: number | null, fn: string, ...args: unknown[]) => (await t.as<{ r: T }>(who, `select ${fn}(${args.map((_, i) => `$${i + 1}`).join()}) as r`, args))[0].r;
const STOPS = ['c~p1', 'c~p4', 'c~p7'].map((placeId, i) => ({ placeId, arrive: 600 + i * 90, leave: 660 + i * 90, travel: 10 })), OPTIONS = { start: 600, end: 1320, weekday: 5, budget: 'medium', travel: 'walk', scope: 'near', date: '2027-01-08' };
const start = (who = 1, friends = [2, 3], more: { stops?: unknown; options?: unknown; title?: string } = {}) => go(who, 'start_day_vote', 'trip-1', more.title ?? ' Friday ', 'c', JSON.stringify(more.options ?? OPTIONS), JSON.stringify(more.stops ?? STOPS), friends.map(uid));
const read = (who: number, id: string) => go<V | null>(who, 'read_day_vote', id), vote = (who: number | null, id: string, stop: string, yes: boolean | null, instead: string | null = null) => go(who, 'vote_on_day', id, stop, yes, instead);
const person = (v: V | null, n: number) => v!.people.find((p) => p.id === uid(n));

describe('sending a day', () => {
  it('goes to friends, in order, with nothing private on it', async () => {
    const id = await start(1, [2, 3, 4], { options: { ...OPTIONS, startPoint: { lat: 1.5, lng: 2.5 }, company: 'date' }, stops: STOPS.map((s, i) => ({ ...s, secret: 'x', ...(i === 2 && { event: 'Owls at Bears' }) })) }); // 4 isn't a friend
    const v = (await read(2, id))!;
    expect(v).toMatchObject({ title: 'Friday', stage: 'open', starting: false, tripId: null, by: { name: 'User 1' }, options: OPTIONS }); expect(v.stops.map((s) => s.placeId)).toEqual(['c~p1', 'c~p4', 'c~p7']); expect(v.stops[2].event).toBe('Owls at Bears');
    expect(JSON.stringify(v)).not.toMatch(/startPoint|secret|trip-1|date"?: ?"date/); expect(v.people.map((p) => p.name)).toEqual(['User 2', 'User 3']);
    expect((await read(1, id))!).toMatchObject({ starting: true, tripId: 'trip-1' });
    expect(await go(2, 'my_day_votes')).toMatchObject([{ id, by: 'User 1', starting: false, tripId: null, stops: 3, mine: 0, people: 2, done: 0, day: '2027-01-08' }]);
  });
  it('doesn’t go to strangers, or to someone who only follows one way', async () => {
    expect(await start(1, [4])).toBe('nobody'); await t.db.query('insert into follows values ($1, $2, true)', [uid(5), uid(1)]); expect(await start(1, [5])).toBe('nobody');
    await t.db.query('insert into follows values ($1, $2, false)', [uid(1), uid(5)]); expect(await start(1, [5])).toBe('nobody');
    const id = await start(1, [2]); expect(await go(1, 'invite_to_day_vote', id, [uid(5), uid(3)])).toBe(1); expect(await read(5, id)).toBeNull(); expect(await read(3, id)).not.toBeNull();
    expect(await go(2, 'invite_to_day_vote', id, [uid(3)])).toBe(0);
  });
  it('turns away days that are made up or too big', async () => {
    expect(await start(1, [2], { stops: [{ ...STOPS[0], placeId: 'c~nope' }] })).toBe('places');
    const many = Array.from({ length: 21 }, (_, i) => ({ ...STOPS[0], placeId: `x${i}` }));
    for (const stops of [[], many, {}, 'x', null, [STOPS[0], STOPS[0]], [{ ...STOPS[0], arrive: 'soon' }], [{ ...STOPS[0], event: { a: 1 } }], [{ ...STOPS[0], event: 'x'.repeat(20000) }], [7]]) await expect(start(1, [2], { stops: stops ?? 'null' }), JSON.stringify(stops)?.slice(0, 60)).rejects.toThrow(/not valid/);
    for (const options of [[], { ...OPTIONS, budget: 'lots' }, { ...OPTIONS, start: 'x' }, { ...OPTIONS, date: 'Friday' }, { ...OPTIONS, weekday: 7 }]) await expect(start(1, [2], { options })).rejects.toThrow(/not valid/);
    await expect(start(1, [])).rejects.toThrow(/not valid/); await expect(start(1, Array(10).fill(2))).rejects.toThrow(/not valid/); await expect(start(1, [2], { title: ' ' })).rejects.toThrow(/not valid/);
    expect((await read(1, await start(1, [2], { title: 'T'.repeat(200) })))!.title).toHaveLength(80);
  });
  it('stops at twenty going at once, and sixty in all', async () => {
    for (let i = 0; i < 20; i++) expect(await start(1, [2])).toHaveLength(36);
    expect(await start(1, [2])).toBe('many'); await t.db.exec(`update day_votes set stage = 'settled'`); expect(await start(1, [2])).toHaveLength(36);
    await t.db.exec(`insert into day_votes (starter, trip_id, title, city_id, options, stops, stage) select '${uid(1)}', 't', 'T', 'c', '{}', '[]', 'settled' from generate_series(1, 39)`); expect(await start(1, [2])).toBe('many');
    await t.db.exec(`update day_votes set created_at = now() - interval '31 days'`); expect(await go(2, 'my_day_votes')).toEqual([]); expect(await start(1, [2])).toHaveLength(36); // old ones are cleared away
  });
  it('takes nine friends at most, however they’re added', async () => {
    await t.db.exec(`insert into auth.users select ('00000000-0000-0000-0001-0000000000' || n)::uuid from generate_series(10, 20) n on conflict do nothing; insert into users (id, username, name) select ('00000000-0000-0000-0001-0000000000' || n)::uuid, 'extra' || n, '' from generate_series(10, 20) n on conflict do nothing;
      insert into follows select '${uid(1)}', id, true from users where username like 'extra%'; insert into follows select id, '${uid(1)}', true from users where username like 'extra%';`);
    const extra = Array.from({ length: 9 }, (_, i) => `00000000-0000-0000-0001-0000000000${10 + i}`), id = await start();
    expect(await go(1, 'invite_to_day_vote', id, extra)).toBe(7); expect(await go(1, 'invite_to_day_vote', id, extra)).toBe(0); expect((await read(1, id))!.people).toHaveLength(9);
    await t.db.exec(`delete from auth.users where id::text like '00000000-0000-0000-0001-%'`); expect((await read(1, id))!.people).toHaveLength(2);
  });
});
describe('voting', () => {
  it('is seen by everyone invited, and can be changed or taken back', async () => {
    const id = await start(); expect(await vote(2, id, 'c~p1', true)).toBe('ok'); expect(await vote(2, id, 'c~p4', false, 'c~p5')).toBe('ok'); expect(await vote(3, id, 'c~p4', false)).toBe('ok');
    for (const n of [1, 2, 3]) { const v = await read(n, id); expect(person(v, 2)!.picks).toEqual({ 'c~p1': { yes: true }, 'c~p4': { yes: false, instead: 'c~p5' } }); expect(person(v, 3)!.picks).toEqual({ 'c~p4': { yes: false } }); }
    await vote(2, id, 'c~p4', true); await vote(2, id, 'c~p1', null); expect(person(await read(3, id), 2)!.picks).toEqual({ 'c~p4': { yes: true } });
    await vote(2, id, 'c~p1', true); await vote(2, id, 'c~p7', true); expect(await go(1, 'my_day_votes')).toMatchObject([{ people: 2, done: 1, mine: null }]);
  });
  it('takes only stops in the day, and real places instead of them', async () => {
    const id = await start();
    expect(await vote(2, id, 'c~p2', true)).toBe('no'); expect(await vote(2, id, 'c~p1', true, 'c~p2')).toBe('no'); expect(await vote(2, id, 'c~p1', false, 'c~nope')).toBe('no'); expect(await vote(2, id, 'c~p1', false, 'c~p4')).toBe('no');
    expect(await vote(1, id, 'c~p1', true)).toBe('no'); expect(person(await read(1, id), 2)!.picks).toEqual({});
  });
  it('can’t be used to change the day, run the vote or speak for someone else', async () => {
    const id = await start(); await vote(3, id, 'c~p1', true); const before = await read(1, id);
    for (const [fn, ...a] of [['close_day_vote', true], ['end_day_vote'], ['remove_from_day_vote', uid(3)], ['invite_to_day_vote', [uid(3)]], ['settle_day_vote', JSON.stringify(STOPS.slice(0, 1))]] as [string, ...unknown[]][]) expect([false, 0, 'gone'], fn).toContain(await go(2, fn, id, ...a));
    for (const sql of [`update day_votes set stops = '[]'`, `update day_vote_picks set yes = false`, `insert into day_vote_picks values ('${id}', '${uid(3)}', 'c~p4', false)`, `delete from day_vote_picks`, `insert into day_vote_members values ('${id}', '${uid(5)}')`, 'select * from day_votes', 'select * from day_vote_members', 'select * from day_vote_picks'])
      for (const n of [1, 2, null]) await expect(t.as(n, sql), sql).rejects.toMatchObject({ code: '42501' });
    expect(await read(1, id)).toEqual(before);
  });
  it('stops while it’s closed and once it’s settled', async () => {
    const id = await start(); await vote(2, id, 'c~p1', false); expect(await go(1, 'close_day_vote', id, true)).toBe(true); expect(await vote(2, id, 'c~p1', true)).toBe('closed'); expect(await go(1, 'invite_to_day_vote', id, [uid(3)])).toBe(0);
    expect(await go(1, 'close_day_vote', id, false)).toBe(true); expect(await vote(2, id, 'c~p1', true)).toBe('ok');
    const next = JSON.stringify([STOPS[0], { ...STOPS[1], placeId: 'c~p5' }]); expect(await go(1, 'settle_day_vote', id, next)).toBe('ok'); expect(await go(1, 'settle_day_vote', id, next)).toBe('ok');
    const v = (await read(2, id))!; expect(v).toMatchObject({ stage: 'settled', final: [{ placeId: 'c~p1' }, { placeId: 'c~p5' }] }); expect(v.stops).toHaveLength(3);
    expect(await vote(2, id, 'c~p1', false)).toBe('closed'); expect(await go(1, 'close_day_vote', id, false)).toBe(false);
    await expect(go(1, 'settle_day_vote', id, '[]')).rejects.toThrow(/not valid/); expect(await go(1, 'settle_day_vote', id, JSON.stringify([{ ...STOPS[0], placeId: 'nope' }]))).toBe('places');
  });
});
describe('who is kept out', () => {
  it('everyone who wasn’t invited, and everyone signed out', async () => {
    const id = await start(1, [2]);
    for (const n of [3, 4]) { // 3 is the sender's friend, but wasn't asked
      expect(await read(n, id)).toBeNull(); expect(await go(n, 'my_day_votes')).toEqual([]); expect(await vote(n, id, 'c~p1', true)).toBe('gone');
      for (const [fn, ...a] of [['close_day_vote', true], ['end_day_vote'], ['leave_day_vote'], ['remove_from_day_vote', uid(2)], ['invite_to_day_vote', [uid(n)]], ['settle_day_vote', JSON.stringify(STOPS)]] as [string, ...unknown[]][]) expect([false, 0, 'gone'], fn).toContain(await go(n, fn, id, ...a));
    }
    expect(await read(4, uid(9))).toBeNull(); expect(await vote(4, uid(9), 'c~p1', true)).toBe('gone'); // one that never existed answers the same
    for (const [fn, ...a] of [['read_day_vote', id], ['my_day_votes'], ['end_day_vote', id], ['leave_day_vote', id], ['close_day_vote', id, true], ['vote_on_day', id, 'c~p1', true, null]] as [string, ...unknown[]][]) await expect(go(null, fn, ...a), fn).rejects.toMatchObject({ code: '42501' });
    await expect(start(null as unknown as number, [2])).rejects.toMatchObject({ code: '42501' });
    for (const [fn, ...a] of [['day_voters', id], ['enter_day_vote', id], ['own_day_vote', id], ['clean_day_stops', '[]'], ['clean_day_options', '{}'], ['day_places_known', '[]', 'c']] as [string, ...unknown[]][]) await expect(go(1, fn, ...a), fn).rejects.toMatchObject({ code: '42501' });
  });
  it('someone unfriended, from that moment and in both directions, until they’re friends again', async () => {
    const id = await start(); await vote(2, id, 'c~p1', false); await vote(3, id, 'c~p1', true);
    await go(1, 'unfollow', uid(2)); expect(await read(2, id)).toBeNull(); expect(await vote(2, id, 'c~p4', true)).toBe('gone'); expect(await go(2, 'my_day_votes')).toEqual([]);
    for (const n of [1, 3]) expect((await read(n, id))!.people.map((p) => p.id)).toEqual([uid(3)]); expect(await go(1, 'my_day_votes')).toMatchObject([{ people: 1 }]);
    await t.db.query('insert into follows values ($1, $2, true)', [uid(1), uid(2)]); expect(person(await read(1, id), 2)!.picks).toEqual({ 'c~p1': { yes: false } });
    await go(3, 'unfollow', uid(1)); expect(await read(3, id)).toBeNull();
  });
  it('someone blocked by the sender, or who blocked them', async () => {
    const id = await start(); await vote(2, id, 'c~p1', false); await vote(3, id, 'c~p1', false);
    await go(1, 'block_person', uid(2)); await go(3, 'block_person', uid(1));
    for (const n of [2, 3]) { expect(await read(n, id)).toBeNull(); expect(await vote(n, id, 'c~p1', true)).toBe('gone'); } expect((await read(1, id))!.people).toEqual([]);
    expect(await go(1, 'invite_to_day_vote', id, [uid(2)])).toBe(0); expect(await start(1, [2])).toBe('nobody');
  });
  it('hides two friends who blocked each other from one another only', async () => {
    const id = await start(); await vote(2, id, 'c~p1', false); await vote(3, id, 'c~p1', true); await go(3, 'block_person', uid(2));
    expect(JSON.stringify(await read(2, id))).not.toContain(uid(3)); expect(JSON.stringify(await read(3, id))).not.toContain(uid(2)); expect((await read(1, id))!.people).toHaveLength(2);
    expect(await go(2, 'my_day_votes')).toMatchObject([{ people: 1 }]); expect(await go(1, 'my_day_votes')).toMatchObject([{ people: 2 }]);
  });
});
describe('leaving', () => {
  it('takes your votes, tells only the sender, and isn’t undone by asking again', async () => {
    const id = await start(); await vote(2, id, 'c~p1', false); expect(await go(2, 'leave_day_vote', id)).toBe(true); expect(await go(2, 'leave_day_vote', id)).toBe(false);
    expect(await read(2, id)).toBeNull(); expect(person(await read(1, id), 2)).toMatchObject({ out: true, picks: {} }); expect(person(await read(3, id), 2)).toBeUndefined(); expect(await go(1, 'invite_to_day_vote', id, [uid(2)])).toBe(0); expect(await vote(2, id, 'c~p1', true)).toBe('gone');
    await vote(3, id, 'c~p1', false); expect(await go(1, 'remove_from_day_vote', id, uid(3))).toBe(true); expect(await read(3, id)).toBeNull(); expect(person(await read(1, id), 3)).toBeUndefined();
    expect((await t.db.query('select 1 from day_vote_picks')).rows).toHaveLength(0); expect(await go(1, 'end_day_vote', id)).toBe(true); expect(await read(1, id)).toBeNull();
  });
  it('happens when an account is deleted or starts over', async () => {
    const rows = async () => Promise.all(['day_votes', 'day_vote_members', 'day_vote_picks'].map(async (x) => (await t.db.query(`select 1 from ${x}`)).rows.length));
    const id = await start(), theirs = await start(2, [1]); await vote(2, id, 'c~p1', false); await vote(1, theirs, 'c~p1', true);
    await go(2, 'reset_my_data'); expect(await rows()).toEqual([1, 1, 0]); expect(await read(1, theirs)).toBeNull(); expect(await read(2, id)).toBeNull();
    await vote(3, id, 'c~p1', true); await go(3, 'delete_my_account'); expect(await rows()).toEqual([1, 0, 0]);
    await start(1, [2]); await go(1, 'delete_my_account'); expect(await rows()).toEqual([0, 0, 0]);
  });
});

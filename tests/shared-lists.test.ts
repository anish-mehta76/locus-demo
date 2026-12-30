import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('@react-native-async-storage/async-storage', () => ({ default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} } }));
const db = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock('@/data/account', () => ({ call: db.call, ACCOUNTS: true, supabase: null }));
import { cityData, loadCity } from '@/data';
import { FRIENDS } from '@/data/people';
import { addDays, apply, byVotes, dayName, dayToPlan, hide, inDays, isDate, monthGrid, numbered, samplePicks, step, undoOf, weekdayOf, whenLine, type Op, type SharedItem, type SharedList } from '@/logic/shared-lists';
import type { DayOptions } from '@/logic/itinerary';
import { blank, useStore } from '@/store';
import { change, joinSharedList, newNote, refreshList, startList, useSamples } from '@/store/shared-lists';
import type { Place } from '@/types';

const item = (placeId: string, day: number | null = null, votes: string[] = [], added = 0): SharedItem => ({ placeId, by: 'me', day, added, votes, notes: [] });
const list = (items: SharedItem[], more: Partial<SharedList> = {}): SharedList => ({ id: 'l', title: 'Trip', cityId: 'c', starts: null, days: 3, owner: 'me', people: [{ id: 'me', name: 'Me' }, { id: 'bob', name: 'Bob' }], items, ...more });
const day = (l: SharedList, d: number | null) => l.items.filter((x) => x.day === d).map((x) => x.placeId);
const run = (l: SharedList, ...ops: (Op | null)[]) => ops.reduce((x, op) => (op ? apply(x, op, 'me', 5) : x), l);

describe('days', () => {
  const l = list([item('a', 1), item('b', 1), item('c', 1), item('x'), item('d', 2)]);
  it('moves a place ahead of another, to the end, and off again', () => {
    expect(day(run(l, { do: 'move', place: 'x', day: 1, before: 'b' }), 1)).toEqual(['a', 'x', 'b', 'c']);
    expect(day(run(l, { do: 'move', place: 'a', day: 1, before: null }), 1)).toEqual(['b', 'c', 'a']);
    expect(day(run(l, { do: 'move', place: 'a', day: null, before: null }), 1)).toEqual(['b', 'c']);
    // The other place has gone to another day meanwhile, so this goes last.
    expect(day(run(l, { do: 'move', place: 'x', day: 1, before: 'd' }), 1)).toEqual(['a', 'b', 'c', 'x']);
    expect(run(l, { do: 'move', place: 'x', day: 4, before: null })).toBe(l);
  });
  it('steps earlier and later, stopping at the ends, and past what a filter hides', () => {
    const on = l.items.filter((x) => x.day === 1);
    expect(day(run(l, step(on, 'c', -1)), 1)).toEqual(['a', 'c', 'b']);
    expect(day(run(l, step(on, 'a', 1)), 1)).toEqual(['b', 'a', 'c']);
    expect(day(run(l, step(on, 'b', 1)), 1)).toEqual(['a', 'c', 'b']);
    expect(step(on, 'a', -1)).toBeNull(); expect(step(on, 'c', 1)).toBeNull();
    expect(day(run(l, step([on[0], on[2]], 'c', -1)), 1)).toEqual(['c', 'a', 'b']);
  });
  it('lets go of days that are dropped, and undoes a removal in the same spot', () => {
    expect(day(run(l, { do: 'dates', starts: null, days: 1 }), null).sort()).toEqual(['d', 'x']);
    expect(day(run(l, { do: 'remove', place: 'b' }, undoOf(l, 'b')), 1)).toEqual(['a', 'b', 'c']);
    expect(day(run(l, { do: 'remove', place: 'd' }, { do: 'dates', starts: null, days: 1 }, undoOf(l, 'd')), null)).toContain('d');
  });
  it('numbers pins across days, and from 1 on a single day', () => {
    expect(numbered(l).map((x) => [x.item.placeId, x.n])).toEqual([['a', 1], ['b', 2], ['c', 3], ['d', 4], ['x', null]]);
    expect(numbered(l, 2).map((x) => x.n)).toEqual([1]); expect(numbered(l, null).map((x) => x.item.placeId)).toEqual(['x']);
  });
});
describe('votes, notes and people', () => {
  it('sorts by votes, then by age', () => {
    const items = [item('new', null, [], 9), item('two', null, ['a', 'b'], 5), item('old', null, [], 1)];
    expect(byVotes(items).map((x) => x.placeId)).toEqual(['two', 'old', 'new']); expect(inDays(list(items))[0].items[0].placeId).toBe('two');
  });
  it('counts a vote once and takes it back', () => {
    const l = run(list([item('a')]), { do: 'vote', place: 'a', yes: true }, { do: 'vote', place: 'a', yes: true });
    expect(l.items[0].votes).toEqual(['me']); expect(run(l, { do: 'vote', place: 'a', yes: false }).items[0].votes).toEqual([]);
  });
  it('deletes only your own notes and stops at 20', () => {
    let l = apply(list([item('a')]), { do: 'note', place: 'a', text: ' hi ', id: 'n' }, 'bob');
    expect(l.items[0].notes[0]).toMatchObject({ by: 'bob', text: 'hi' }); expect(run(l, { do: 'unnote', place: 'a', id: 'n' }).items[0].notes).toHaveLength(1);
    for (let i = 0; i < 30; i++) l = run(l, newNote('a', 'x'));
    expect(l.items[0].notes).toHaveLength(20);
  });
  it('keeps the places of someone who left, without their name, votes or notes, and hands over', () => {
    const l = apply(list([{ ...item('a', null, ['me', 'bob']), by: 'bob' }], { owner: 'bob' }), { do: 'note', place: 'a', text: 'x', id: 'n' }, 'bob'), gone = run(l, { do: 'part', who: 'bob' });
    expect(gone).toMatchObject({ owner: 'me', people: [{ id: 'me' }], items: [{ placeId: 'a', by: null, votes: ['me'], notes: [] }] });
    expect(hide(l, new Set(), () => false).items[0].notes).toEqual([]);
  });
});
describe('dates', () => {
  it('stay put whatever the time zone', () => {
    expect(addDays('2027-02-27', 3)).toBe('2027-03-02'); expect(weekdayOf('2027-01-08')).toBe(5); expect(dayName({ starts: '2027-01-08' }, 2)).toBe('Day 2, Sat, Jan 9');
    expect(whenLine({ starts: '2027-01-08', days: 3 })).toBe('Fri, Jan 8 to Sun, Jan 10'); expect(whenLine({ starts: null, days: 1 })).toBe('');
    expect(isDate('2027-02-30')).toBe(false); expect(isDate('2027-02-28')).toBe(true);
    const feb = monthGrid(2028, 1).flat(); expect(feb.filter(Boolean)).toHaveLength(29); expect(feb.indexOf('2028-02-01')).toBe(2); expect(feb.length % 7).toBe(0);
  });
});
describe('a day into a plan', () => {
  const spot = (id: string, more: Partial<Place> = {}) => ({ id, name: id, category: 'museums', kind: 'museum', hoodId: 'c:h', cityId: 'c', address: '', fame: 0, price: 1, open: 0, close: 1440, closedDays: [], minutes: 60, blurb: '', demo: false, lat: 0, lng: 0, ...more }) as Place;
  const o: DayOptions = { start: 600, end: 1320, weekday: 5, budget: 'low', travel: 'transit' }, name = (id: string) => id.toUpperCase(), n = (k: number, more: Partial<Place> = {}) => Array.from({ length: k }, (_, i) => spot(`p${i}`, more));
  it('keeps the order and settles on settings that fit', () => {
    const got = dayToPlan([spot('b', { price: 3 }), spot('a')], o, name);
    if ('problem' in got) throw new Error(got.problem);
    expect(got.plan.stops.map((s) => s.placeId)).toEqual(['b', 'a']); expect(got.options).toMatchObject({ start: 600, end: 1320, weekday: 5, budget: 'medium', scope: 'one' });
  });
  it('starts earlier when that makes it fit, and says plainly when nothing does', () => {
    const early = dayToPlan(n(6, { minutes: 125 }), o, name); if ('problem' in early) throw new Error(early.problem);
    expect(early.options.start).toBeLessThan(600); expect(early.plan.stops[5].leave).toBeLessThanOrEqual(early.options.end);
    expect(dayToPlan(n(7, { minutes: 240 }), o, name)).toMatchObject({ problem: expect.stringMatching(/hours with travel/) });
    expect(dayToPlan(n(9), o, name)).toEqual({ problem: 'A plan holds up to 7 places and this day has 9. Move 2 to another day.' });
    expect(dayToPlan([spot('a'), spot('b', { cityId: 'd' })], o, name)).toMatchObject({ problem: expect.stringContaining('C and D') });
    expect(dayToPlan([], o, name)).toHaveProperty('problem'); expect(dayToPlan([spot('a'), undefined], o, name)).toMatchObject({ problem: expect.stringContaining('isn’t on our map') });
  });
});
describe('without an account', () => {
  const friends = FRIENDS.filter((f) => ['u-mei', 'u-dante'].includes(f.id));
  beforeEach(() => { useStore.getState().set({ ...blank, onboarded: true, name: 'Al' }); useSamples.setState({ lists: [] }); db.call.mockReset(); });
  it('sample friends pick the same fitting places every time, and write nothing', async () => {
    const { places } = await loadCity('chicago-il'), picks = samplePicks(friends, places, 2, 0);
    expect(picks).toHaveLength(4); expect(samplePicks(friends, places, 2, 0)).toEqual(picks); expect(picks.every((x) => x.votes.includes(x.by!) && !x.notes.length)).toBe(true);
    for (const x of picks) expect(friends.find((f) => f.id === x.by)!.taste[places.find((p) => p.id === x.placeId)!.category]).toBeGreaterThanOrEqual(60);
  });
  it('keeps a list on the device, and lets go of it when someone signs in', async () => {
    const id = (await startList({ title: ' Weekend ', cityId: 'chicago-il', starts: null, days: 2, friends: friends.map((f) => ({ id: f.id, name: f.name })) }))!, now = () => useSamples.getState().lists[0];
    expect(now()).toMatchObject({ id, title: 'Weekend', owner: 'me' }); expect(now().items).toHaveLength(4);
    const p = cityData('chicago-il')!.places.find((x) => !now().items.some((i) => i.placeId === x.id))!;
    expect(await change(id, { do: 'add', place: p.id })).toBe(''); expect(now().items).toHaveLength(5);
    expect(await joinSharedList('abcdefghijklmnop')).toBeNull(); expect(db.call).not.toHaveBeenCalled();
    useStore.getState().set({ account: { owner: 'u1', base: null, rev: 0 } }); expect(useSamples.getState().lists).toEqual([]);
  });
});
describe('with an account', () => {
  beforeEach(() => { useStore.getState().set({ ...blank, onboarded: true, account: { owner: 'u1', base: null, rev: 0 } }); db.call.mockReset(); });
  it('sends each change on its own and explains a failure', async () => {
    db.call.mockResolvedValueOnce('ok'); expect(await change('l1', { do: 'move', place: 'a', day: 2, before: 'b' })).toBe('');
    expect(db.call).toHaveBeenCalledWith('move_shared_place', { in_list: 'l1', of_place: 'a', to_day: 2, before_place: 'b' });
    db.call.mockReset(); db.call.mockResolvedValueOnce('full'); expect(await change('l1', newNote('a', 'x'))).toMatch(/20 notes/);
    db.call.mockReset(); db.call.mockRejectedValueOnce(new Error('net')); expect(await change('l1', { do: 'vote', place: 'a', yes: true })).toMatch(/connection/);
  });
  it('sends quick taps in order', async () => {
    const sent: unknown[] = []; let go = () => {};
    db.call.mockImplementation((fn: string, args: { yes?: boolean }) => { if (fn !== 'vote_shared_place') return Promise.resolve(null); sent.push(args.yes); return sent.length === 1 ? new Promise((r) => { go = () => r('ok'); }) : Promise.resolve('ok'); });
    const one = change('l2', { do: 'vote', place: 'a', yes: true }), two = change('l2', { do: 'vote', place: 'a', yes: false });
    await Promise.resolve(); await Promise.resolve(); expect(sent).toEqual([true]); go(); await one; await two; expect(sent).toEqual([true, false]);
  });
  it('never asks about an address that can’t be a list', async () => { await refreshList('nonsense'); expect(db.call).not.toHaveBeenCalled(); });
});

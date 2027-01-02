import { beforeAll, describe, expect, it } from 'vitest';
import { hoodsOf, loadCity, place, placesIn } from '@/data';
import { sampleUser } from '@/data/people';
import { layOut, planDay, type DayOptions, type Plan } from '@/logic/itinerary';
import { applyVote, choicesFor, finished, nearby, packOptions, packStops, sampleBallot, tally, voteLine, waitingLine, type Day, type Pick, type Summary, type Voter } from '@/logic/vote';
import type { Place } from '@/types';

const HOOD = 'new-york-ny:astoria', options: DayOptions = { start: 600, end: 1320, weekday: 6, budget: 'high', travel: 'walk', scope: 'one', startPoint: { lat: 40.77, lng: -73.92 } };
let plan: Plan, places: Place[], ids: string[], day: Day;
const input = () => ({ places, hoods: hoodsOf('new-york-ny').filter((h) => h.id === HOOD), scoreOf: () => 50, options });
beforeAll(async () => {
  await loadCity('new-york-ny'); places = placesIn([HOOD]);
  plan = planDay(input())!; ids = plan.stops.map((s) => s.placeId); day = { plan, options, must: [] };
});
const voter = (id: string, picks: Record<string, Pick> = {}, more: Partial<Voter> = {}): Voter => ({ id, name: id, username: id, me: false, out: false, picks, ...more });
const sent = (people: Voter[]) => ({ stops: packStops(plan), people });
const no = (i: number, instead?: string) => ({ [ids[i]]: { yes: false, instead } }), yes = (i: number) => ({ [ids[i]]: { yes: true } });

describe('what gets sent', () => {
  it('leaves out where the day starts', () => {
    expect(JSON.stringify([packOptions({ ...options, company: 'date' }), packStops(plan)])).not.toMatch(/startPoint|40\.77|company/); expect(packStops(plan)[0].travel).toBe(0);
    expect(packStops(plan).map((s) => s.placeId)).toEqual(ids);
  });
});
describe('the tally', () => {
  it('counts who said what, and ranks ideas by how many had them', () => {
    const t = tally(sent([voter('ana', { ...no(0, 'x'), ...yes(1) }), voter('ben', no(0, 'y')), voter('cy', { ...no(0, 'y'), ...no(1) }), voter('di', no(1), { out: true })]));
    expect(t[0].no.map((p) => p.id)).toEqual(['ana', 'ben', 'cy']); expect(t[0].ideas.map((x) => [x.placeId, x.by.length])).toEqual([['y', 2], ['x', 1]]);
    expect(t.map((x) => x.unkeen)).toEqual([true, ...ids.slice(1).map(() => false)]); // a tie isn't a no, and someone who left doesn't count
    expect(tally(sent([]))[0]).toMatchObject({ yes: [], no: [], unkeen: false });
  });
  it('says who still has stops left', () => {
    const all = Object.assign({}, ...ids.map((_, i) => yes(i))), v = sent([voter('ana', all), voter('ben', yes(0)), voter('me', {}, { me: true }), voter('di', {}, { out: true })]);
    expect(finished(v, v.people[0])).toBe(true); expect(waitingLine(v)).toBe('You and ben still have stops to vote on.'); expect(waitingLine(sent([voter('ben')]))).toBe('ben still has stops to vote on.'); expect(waitingLine(sent([voter('me', {}, { me: true })]))).toBe('You still have stops to vote on.'); expect(waitingLine(sent([voter('ana', all)]))).toBe('');
  });
  it('knows whose turn it is', () => {
    const s: Summary = { id: 'a', cityId: 'c', title: 'T', day: null, stage: 'open', starting: false, tripId: null, at: 0, by: 'Ana', stops: 4, mine: 0, people: 2, done: 0 };
    expect(voteLine(s)).toEqual({ mine: true, line: 'Ana wants your vote' }); expect(voteLine({ ...s, mine: 3 })).toEqual({ mine: true, line: '1 stop left to vote on' }); expect(voteLine({ ...s, mine: 4 }).mine).toBe(false);
    expect(voteLine({ ...s, starting: true, mine: null, done: 1 })).toEqual({ mine: false, line: '1 of 2 friends have voted' }); expect(voteLine({ ...s, starting: true, mine: null, done: 2 })).toEqual({ mine: true, line: 'Everyone has voted' }); expect(voteLine({ ...s, stage: 'closed' }).mine).toBe(false);
  });
});
describe('applying it', () => {
  const choose = (people: Voter[], d = day) => choicesFor(sent(people), d, input());
  it('only touches stops the group isn’t keen on, and puts a friend’s idea first', () => {
    const idea = nearby(plan, 1, input())[1], [c, ...rest] = choose([voter('ana', { ...no(1, idea.id), ...yes(0) })]);
    expect(rest).toEqual([]); expect(c.placeId).toBe(ids[1]); expect(c.swaps.map((p) => p.id)).toContain(idea.id); expect(c.go).toBe(c.swaps[0].id); expect(ids).not.toContain(c.go);
    expect(choose([voter('ana', yes(1))])).toEqual([]);
  });
  it('swaps in place, works the times out again, and leaves the plan it was given alone', () => {
    const before = JSON.stringify(day), c = choose([voter('ana', no(1))]), next = applyVote(day, c, place)!;
    expect(next.plan.stops.map((s) => s.placeId)).toEqual(ids.map((id, i) => (i === 1 ? c[0].go : id))); expect(next.own).toBe(true);
    expect(next.plan).toEqual(layOut(next.plan.stops.map((s) => place(s.placeId)!), options)); next.plan.stops.slice(1).forEach((s, i) => expect(s.arrive).toBeGreaterThanOrEqual(next.plan.stops[i].leave));
    expect(JSON.stringify(day)).toBe(before);
  });
  it('can take stops out instead, but never all of them', () => {
    const c = choose([voter('ana', { ...no(0), ...no(1) })]); expect(c).toHaveLength(2); expect(c[0].go).not.toBe(c[1].go);
    expect(applyVote(day, c.map((x) => ({ ...x, go: 'drop' as const })), place)!.plan.stops.map((s) => s.placeId)).toEqual(ids.slice(2));
    expect(applyVote(day, ids.map((placeId) => ({ placeId, swaps: [], go: 'drop' as const })), place)).toBeNull();
    expect(applyVote(day, c.map((x) => ({ ...x, go: 'keep' as const })), place)).toBe(day);
  });
  it('keeps a must-see and a game unless told otherwise, and lets go of both properly', () => {
    const game = { name: 'Owls at Bears', venue: ids[0], date: '2027-01-09', start: 700, minutes: 120, instant: Date.now() + 864e5 }, d: Day = { ...day, must: [ids[1]], options: { ...options, games: { [ids[0]]: game } }, plan: { ...plan, stops: plan.stops.map((s, i) => (i ? s : { ...s, game })) } };
    const c = choose([voter('ana', { ...no(0), ...no(1) })], d); expect(c.map((x) => [x.fixed, x.go, x.swaps.length])).toEqual([['event', 'keep', 0], ['must', 'keep', 0]]); expect(applyVote(d, c, place)).toBe(d);
    const next = applyVote(d, c.map((x) => ({ ...x, go: 'drop' as const })), place)!; expect(next.must).toEqual([]); expect(next.options.games).toEqual({}); expect(next.plan.stops.some((s) => s.game)).toBe(false);
  });
  it('works on the plan as it is now', () => {
    const fewer: Day = { ...day, plan: layOut(ids.filter((_, i) => i !== 1).map((id) => place(id)!), options) }, v = [voter('ana', { ...no(1), ...no(2) })], c = choose(v, fewer);
    expect(c.map((x) => x.placeId)).toEqual([ids[2]]); expect(c[0].swaps.map((p) => p.id)).not.toContain(ids[1]); // it was voted out, so it isn't offered back
  });
  it('still finds something quickly for a very long day', () => {
    const long = layOut(places.slice(0, 16), options), at = Date.now(); expect(nearby(long, 3, input()).length).toBeGreaterThan(0); expect(Date.now() - at).toBeLessThan(process.env.CI ? 2500 : 500);
  });
});
it('sample friends vote on every stop, with one idea at most', () => {
  const stops = ids.map((id) => place(id)!), b = sampleBallot(stops, (p) => (p.id === ids[0] || p.id === ids[2] ? 'dislike' : 'unseen'), (i) => nearby(plan, i, input(), 1)[0]);
  expect(Object.keys(b)).toEqual(ids); expect(b[ids[1]].yes).toBe(true); expect(Object.values(b).filter((x) => x.instead)).toHaveLength(1); expect(sampleUser('u-bob')).toBeDefined();
});

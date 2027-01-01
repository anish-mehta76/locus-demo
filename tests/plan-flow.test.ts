import { beforeAll, describe, expect, it } from 'vitest';
import { cityData, loadCity } from '@/data';
import { cityCuisines, cuisineKey, searchCuisines, suggestCuisines } from '@/logic/cuisine';
import { learnKinds } from '@/logic/learn';
import { defaultDay, hoursOn, lastTime, quickDays, restOfToday, widen } from '@/logic/plan-start';
import { dayWord, gameWord, sentence, spoken, type Said } from '@/logic/plan-words';
import type { Game } from '@/logic/games';
import type { Trip } from '@/store';

const BOS = 'boston-ma', at = (iso: string) => Date.parse(iso);
beforeAll(async () => { await loadCity(BOS); });
const bruins: Game = { league: 'hockey/nhl', name: 'Toronto Maple Leafs at Boston Bruins', venue: 'x', date: '2027-01-30', start: 1140, minutes: 180, instant: at('2027-01-31T00:00Z') };
const base: Said = { where: 'in Boston', cityName: 'Boston', today: '2027-01-05', all: false, friends: [], cuisines: [], games: [], hours: { start: 600, end: 1320 }, must: 0, areas: [], budget: 'medium', travel: 'transit', usualTravel: 'transit', scope: 'near', mode: 'mix' };
const say = (x: Partial<Said>) => spoken(sentence({ ...base, ...x }));

describe('the sentence', () => {
  it('starts with only the city and grows', () => {
    expect(say({})).toBe('A day in Boston.');
    expect(say({ date: '2027-01-30', day: 'set' })).toBe('Sat, Jan 30 in Boston.');
    expect(say({ date: '2027-01-30', day: 'set', friends: ['Mei', 'Dante'], company: 'group', cuisines: ['Taco', 'Thai'], games: [bruins], all: true })).toBe('Sat, Jan 30 in Boston, with Mei and Dante, in the mood for tacos and Thai, plus the Bruins at 7 pm, 10 am to 10 pm.');
    expect(say({ date: '2027-01-06', day: 'guess', company: 'easy', cuisines: ['Thai', 'Pizza', 'Sushi'], must: 1 })).toBe('Tomorrow in Boston, taking it easy, in the mood for 3 kinds of food, with 1 must-see.');
  });
  it('says what was chosen, kept and guessed', () => {
    const bits = sentence({ ...base, date: '2027-01-06', day: 'set', company: 'date', who: 'kept', budget: 'low', budgetTone: 'kept', all: true });
    expect(bits.filter((b) => b.key).map((b) => [b.key, b.tone])).toEqual([['day', 'set'], ['who', 'kept'], ['hours', 'guess'], ['budget', 'kept']]);
  });
  it('names where it starts and ends', () => {
    const p = (id: string, name: string) => ({ id, name, lat: 0, lng: 0 });
    expect(say({ start: p('h:x', 'Back Bay'), end: p('drop', 'near Fenway Park') })).toBe('A day in Boston, starting in Back Bay, ending near Fenway Park.');
    expect(say({ start: p('s1', 'South Station'), friends: ['Mei'], company: 'date' })).toBe('A day in Boston, for a date with Mei, starting at South Station.');
  });
  it('knows its days and teams', () => {
    expect(['2027-01-05', '2027-01-06', '2027-01-09', '2027-01-12'].map((d) => dayWord(d, '2027-01-05'))).toEqual(['Today', 'Tomorrow', 'Saturday', 'Tue, Jan 12']);
    expect(gameWord({ ...bruins, name: 'Duke Blue Devils at Boston College Eagles', league: 'basketball/mens-college-basketball' }, 'Boston')).toBe('the Boston College Eagles at 7 pm');
  });
});
describe('the day it starts on', () => {
  const morning = at('2027-01-05T13:00Z'), three = at('2027-01-05T20:05Z'), evening = at('2027-01-06T00:30Z'); // 8 am, 3:05 pm and 7:30 pm in Boston
  it('is today while there’s enough of it, and tomorrow after', () => {
    expect(defaultDay(BOS, morning)).toEqual({ date: '2027-01-05', weekday: 2, start: 600, end: 1320 });
    expect(defaultDay(BOS, three)).toMatchObject({ date: '2027-01-05', start: 960, end: 1320 });
    expect(defaultDay(BOS, evening)).toEqual({ date: '2027-01-06', weekday: 3, start: 600, end: 1320 });
    expect([restOfToday(BOS, morning), restOfToday(BOS, evening)]).toEqual([true, false]);
  });
  it('goes by the city’s own clock, and never runs past the last hour', () => {
    expect(defaultDay('shanghai', evening).date).toBe('2027-01-06');
    const late = hoursOn(BOS, '2027-01-05', at('2027-01-06T04:40Z'));
    expect(late.end - late.start).toBeGreaterThanOrEqual(180);
    expect(late.end).toBeLessThanOrEqual(1410);
  });
  it('offers a weekend day without repeating one', () => {
    expect(quickDays(BOS, morning)).toEqual(['2027-01-05', '2027-01-06', '2027-01-09']);
    expect(quickDays(BOS, at('2027-01-08T15:00Z'))).toEqual(['2027-01-08', '2027-01-09', '2027-01-10']);
    expect(quickDays(BOS, at('2027-01-09T15:00Z'))).toEqual(['2027-01-09', '2027-01-10', '2027-01-16']);
  });
});
describe('last time', () => {
  const trip = (x: Partial<Trip>, options = {}) => ({ id: 't', options: { budget: 'low', ...options }, ...x }) as Trip;
  it('takes the last day they made themselves', () => {
    expect(lastTime([], () => true)).toBeNull();
    expect(lastTime([trip({ guide: 'public' }), trip({ from: 'u-mei' }), trip({ sharedBy: 'Sam' })], () => true)).toBeNull();
    expect(lastTime([trip({ from: 'u-mei' }), trip({ party: ['a', 'b'] }, { company: 'group', cuisines: ['Thai'] })], (f) => f === 'a')).toEqual({ party: ['a'], company: 'group', cuisines: ['Thai'], budget: 'low' });
  });
  it('lets go of a group nobody is left in', () => { expect(lastTime([trip({ party: ['a'] }, { company: 'group' })], () => false)).toMatchObject({ party: [], company: undefined }); });
});
describe('a game outside the areas they picked', () => {
  it('widens them, and leaves everything else alone', () => {
    expect(widen(['a'], 'one', ['b'], 20)).toEqual({ areas: ['a', 'b'], scope: 'city' });
    expect(widen(['a', 'b'], 'near', ['b'], 20)).toEqual({ areas: ['a', 'b'], scope: 'near' });
    expect(widen(null, 'one', ['b'], 20)).toEqual({ areas: null, scope: 'one' });
  });
});
describe('cuisines', () => {
  it('puts theirs first, and claims nothing without a reason', () => {
    const all = cityCuisines(cityData(BOS)!.places);
    expect(all.length).toBeGreaterThan(20);
    expect(suggestCuisines(all)).toEqual({ mine: [], popular: all.slice(0, 8) });
    const rare = all[all.length - 1], kinds = learnKinds([{ cuisines: [rare], pull: 2 }, { cuisines: [all[3]], pull: 1 }, { cuisines: [all[0]], pull: -2 }, { cuisines: ['Martian'], pull: 2 }, { cuisines: [all[5]], pull: 0.3 }]);
    const { mine, popular } = suggestCuisines(all, kinds);
    expect(mine).toEqual([rare, all[3]]);
    expect(popular).not.toContain(all[0]);
    expect(popular).toContain(all[5]);
    expect(kinds[cuisineKey('Martian')]).toBeGreaterThan(0.4); // liked, but Boston has none
  });
  it('finds any of them by what people type', () => {
    const all = ['Italian', 'Barbecue', 'Vietnamese', 'Taco', 'New American', 'Mexican', 'Breakfast and Brunch'];
    expect(searchCuisines(all, 'viet')).toEqual(['Vietnamese']);
    expect(searchCuisines(all, 'TACOS')).toEqual(['Taco']);
    expect(searchCuisines(all, 'bbq')).toEqual(['Barbecue']);
    expect(searchCuisines(all, 'brunch')).toEqual(['Breakfast and Brunch']);
    expect(searchCuisines(all, 'mexican')[0]).toBe('Mexican');
    expect([searchCuisines(all, ' '), searchCuisines(all, 'klingon')]).toEqual([[], []]);
  });
});

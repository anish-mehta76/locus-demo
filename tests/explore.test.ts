import { beforeAll, describe, expect, it } from 'vitest';
import { TAGS, tagOf } from '@/config/tags';
import { cityData, loadCity } from '@/data';
import { areasFor, dropped, heartOf, intoHood, mapStep, move, opening, sheetStops, tally, WANTS, wantTitle, type Step, type Trail } from '@/logic/explore';

const NY = 'new-york-ny', SMALL = 'bozeman-mt', SOHO = `${NY}:soho`;
beforeAll(async () => { await Promise.all([NY, SMALL].map(loadCity)); });
const at = (...steps: Step[]): Trail => ({ steps, i: steps.length - 1 });
const open = opening(NY), drinks: Step = { at: 'areas', cityId: NY, want: ['drinks'] };

describe('the way through Explore', () => {
  it('adds a step with each tap, takes one off going back, and drops what was ahead', () => {
    let t = at(open);
    t = move(t, { do: 'go', step: intoHood(open, SOHO) });
    t = move(t, { do: 'go', step: { at: 'places', cityId: NY, want: [], hoodId: SOHO } });
    expect(t.i).toBe(2);
    t = move(t, { do: 'to', i: 1 });
    expect(t.steps[t.i].at).toBe('hood');
    t = move(t, { do: 'go', step: { at: 'search', cityId: NY, want: [] } });
    expect(t.steps.map((s) => s.at)).toEqual(['open', 'hood', 'search']);
  });
  it('never goes back past the start', () => { const t = at(open); expect(move(t, { do: 'to', i: -3 })).toBe(t); });
  it('opens a neighborhood on its one line, or straight on the picks once they’ve said what they want', () => {
    expect(intoHood(open, SOHO)).toMatchObject({ at: 'hood', hoodId: SOHO, want: [] });
    expect(intoHood(drinks, SOHO)).toMatchObject({ at: 'places', hoodId: SOHO, want: ['drinks'] });
  });
  it('leaves the map where it was under search, lists and settings', () => {
    const hood = intoHood(open, SOHO), rest = { cityId: NY, want: [] };
    expect(mapStep(at(open, hood, { at: 'about', hoodId: SOHO, ...rest }))).toBe(hood);
    expect(mapStep(at(open, { at: 'where', ...rest }, { at: 'country', ...rest }))).toBe(open);
  });
});
describe('what they’re up for', () => {
  it('covers all 13 kinds, with shopping under Something else', () => {
    const five = WANTS.flatMap((w) => w.tags);
    expect(new Set(five).size).toBe(five.length);
    expect(TAGS.filter((k) => !five.includes(k))).toEqual(['shopping']);
  });
  it('names a choice the way its button does', () => { expect(WANTS.map((w) => wantTitle(w.tags))).toEqual(['Eat', 'Coffee', 'Drinks', 'See', 'Outside']); expect(wantTitle(['shopping'])).toBe('Shopping'); expect(wantTitle(['eat', 'zoo'])).toBe('2 kinds'); });
  it('counts every place once', () => { const d = cityData(NY)!, n = [...tally(d.places).values()].reduce((a, x) => a + Object.values(x).reduce((b, y) => b + y, 0), 0); expect(n).toBe(d.places.length); });
  it('puts the areas with most of it first, and lights up some in a small town too', () => {
    for (const id of [NY, SMALL]) {
      const d = cityData(id)!, list = areasFor(d.hoods, d.places, ['drinks']);
      expect(list).toHaveLength(d.hoods.length);
      expect(list[0].n).toBe(d.places.filter((p) => p.hoodId === list[0].h.id && tagOf(p) === 'drinks').length);
      expect(list.every((x, i) => !i || (x.n <= list[i - 1].n && x.heat <= list[i - 1].heat))).toBe(true);
      expect(list[0].heat).toBe(3);
      expect(list.every((x, i) => !i || x.n !== list[i - 1].n || x.heat === list[i - 1].heat)).toBe(true);
      expect(list.filter((x) => !x.n).every((x) => x.heat === 0)).toBe(true);
    }
  });
});
describe('a first look', () => {
  it('starts New York in Manhattan and any city inside itself', () => { const d = cityData(NY)!, b = cityData(SMALL)!; expect(heartOf(d.hoods, d.places).borough).toBe('Manhattan'); expect(b.hoods).toContain(heartOf(b.hoods, b.places)); });
});
describe('the sheet', () => {
  it('is only as tall as what it holds, and leaves the map most of a small phone', () => {
    expect(sheetStops({ content: 240, screen: 812, top: 100 })).toEqual({ low: 240, high: 240, lifts: false });
    const s = sheetStops({ content: 1400, screen: 667, top: 60 });
    expect(s).toEqual({ low: 414, high: 607, lifts: true });
  });
  it('goes straight up for search', () => { expect(sheetStops({ content: 100, screen: 667, top: 8, tall: true })).toEqual({ low: 659, high: 659, lifts: false }); });
  it('reads a long pull or a quick flick, and ignores a twitch', () => { expect([dropped(80, 0), dropped(30, 900), dropped(-80, 0), dropped(-30, -900), dropped(30, 50), dropped(5, 2000)]).toEqual(['down', 'down', 'up', 'up', 'stay', 'stay']); });
});

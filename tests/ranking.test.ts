import { describe, expect, it } from 'vitest';
import { answer, emptyRanking, favorites, isSettled, ordered, questionsLeft, rankedAs, rankedWith, rival, scoreOf, settle, startDuel, type Ranking } from '@/logic/ranking';

/** 'walk:a' is a walk. Anything without a colon shares one category. */
const cat = (id: string) => (id.includes(':') ? id.split(':')[0] : 'food');
/** Someone whose true preference is alphabetical order. */
function add(r: Ranking, id: string, bucket: 'great' | 'fine' | 'no' = 'great') {
  let d = startDuel(r, id, bucket, cat), asked = 0;
  while (!isSettled(d)) { d = answer(d, id < rival(d) ? 'new' : 'old'); asked++; }
  return { r: settle(r, d), asked };
}
describe('ranking by comparison', () => {
  it('asks nothing for the first place in a pile', () => {
    const first = add(emptyRanking(), 'a');
    expect(first.asked).toBe(0);
    expect(scoreOf(first.r, 'a', cat)).toBe(8.5);
    expect(add(first.r, 'z', 'no').asked).toBe(0);
  });
  it('finds the true order, whatever order places are added in', () => {
    let r = emptyRanking(), most = 0;
    const ids = Array.from({ length: 100 }, (_, i) => String((i * 37) % 100).padStart(3, '0'));
    ids.forEach((id) => { const x = add(r, id); r = x.r; most = Math.max(most, x.asked); });
    expect(r.great).toEqual([...ids].sort());
    expect(most).toBeLessThanOrEqual(7);
  });
  it('never lets a lower pile outscore a higher one', () => {
    let r = emptyRanking();
    for (const [b, p] of [['great', 'g'], ['fine', 'f'], ['no', 'n']] as const) for (let i = 0; i < 40; i++) r = add(r, p + String(i).padStart(2, '0'), b).r;
    const s = ordered(r).map((id) => scoreOf(r, id, cat)!);
    expect(s).toEqual([...s].sort((a, b) => b - a));
    expect(Math.max(...s)).toBeLessThanOrEqual(10);
    expect(Math.min(...s)).toBeGreaterThanOrEqual(1);
  });
  it('can move a place to another pile, and handles a tie', () => {
    let r = add(add(emptyRanking(), 'a').r, 'b').r;
    r = add(r, 'a', 'no').r;
    expect(r).toEqual({ great: ['b'], fine: [], no: ['a'] });
    const d = answer(startDuel(r, 'c', 'great', cat), 'same');
    expect(isSettled(d)).toBe(true);
    expect(settle(r, d).great).toEqual(['b', 'c']);
    expect(questionsLeft(startDuel(r, 'c', 'great', cat))).toBe(1);
  });
  it('only ever compares places in the same category', () => {
    let r = emptyRanking();
    const ids = Array.from({ length: 60 }, (_, i) => `${['walk', 'food', 'park'][i % 3]}:${String((i * 37) % 60).padStart(2, '0')}`);
    for (const id of ids) {
      let d = startDuel(r, id, 'great', cat);
      while (!isSettled(d)) { expect(cat(rival(d))).toBe(cat(id)); d = answer(d, id < rival(d) ? 'new' : 'old'); }
      r = settle(r, d);
    }
    expect([...r.great].sort()).toEqual([...ids].sort());
    for (const c of ['walk', 'food', 'park']) {
      const mine = ids.filter((id) => cat(id) === c).sort();
      expect(rankedWith(r, mine[0], cat)).toEqual(mine);
    }
  });
  it('ranks a food hall with places to eat', () => {
    expect(rankedAs({ category: 'landmarks', kind: 'market hall' })).toBe('food');
    expect(rankedAs({ category: 'landmarks', kind: 'bridge' })).toBe('landmarks');
  });
  it('scores each category on its own', () => {
    let r = add(emptyRanking(), 'food:a').r;
    r = add(r, 'food:b').r;
    const before = [scoreOf(r, 'food:a', cat), scoreOf(r, 'food:b', cat)], walk = add(r, 'walk:a');
    expect(walk.asked).toBe(0);
    expect(scoreOf(walk.r, 'walk:a', cat)).toBe(8.5);
    expect([scoreOf(walk.r, 'food:a', cat), scoreOf(walk.r, 'food:b', cat)]).toEqual(before);
  });
  it('picks one favorite from each category, never one they wouldn’t go back to', () => {
    const r: Ranking = { great: ['walk:a', 'food:a', 'food:b'], fine: ['park:a'], no: ['movie:a'] };
    expect(favorites(r, cat)).toEqual(['food:a', 'walk:a', 'park:a']);
  });
});

import { describe, expect, it } from 'vitest';
import { answer, emptyRanking, isSettled, ordered, questionsLeft, rival, scoreOf, settle, startDuel, type Ranking } from '@/logic/ranking';

/** Someone whose true preference is alphabetical order. */
function add(r: Ranking, id: string, bucket: 'great' | 'fine' | 'no' = 'great') {
  let d = startDuel(r, id, bucket), asked = 0;
  while (!isSettled(d)) { d = answer(d, id < rival(d) ? 'new' : 'old'); asked++; }
  return { r: settle(r, d), asked };
}
describe('ranking by comparison', () => {
  it('asks nothing for the first place in a pile', () => {
    const first = add(emptyRanking(), 'a');
    expect(first.asked).toBe(0);
    expect(scoreOf(first.r, 'a')).toBe(8.5);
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
    const s = ordered(r).map((id) => scoreOf(r, id)!);
    expect(s).toEqual([...s].sort((a, b) => b - a));
    expect(Math.max(...s)).toBeLessThanOrEqual(10);
    expect(Math.min(...s)).toBeGreaterThanOrEqual(1);
  });
  it('can move a place to another pile, and handles a tie', () => {
    let r = add(add(emptyRanking(), 'a').r, 'b').r;
    r = add(r, 'a', 'no').r;
    expect(r).toEqual({ great: ['b'], fine: [], no: ['a'] });
    const d = answer(startDuel(r, 'c', 'great'), 'same');
    expect(isSettled(d)).toBe(true);
    expect(settle(r, d).great).toEqual(['b', 'c']);
    expect(questionsLeft(startDuel(r, 'c', 'great'))).toBe(1);
  });
});

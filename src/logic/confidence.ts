import { CONFIDENCE } from '@/config/rules';
import { CATEGORY_LABEL, type Category, type Place } from '@/types';
import type { Evidence } from './learn';
import type { ScoreInput } from './score';

/**
 * How well we know this person's taste in a place like this. It only counts what they've told us themselves.
 * Other people's ratings are samples for now, so they never make us look surer than we are.
 */
export type Level = 'strong' | 'fair' | 'guess';
export type Confidence = { level: Level; why: string };
export const LEVEL_LABEL: Record<Level, string> = { strong: 'We’re confident', fair: 'A good bet', guess: 'A guess' };
const word = (c: Category) => CATEGORY_LABEL[c].toLowerCase();
const list = (x: string[]) => (x.length < 3 ? x.join(' and ') : `${x.slice(0, -1).join(', ')} and ${x[x.length - 1]}`);

/** Null when the day ignores taste, since there's nothing to be sure or unsure of. */
export function confidenceOf(i: Pick<ScoreInput, 'mode' | 'swipes'>, p: Place, e: Evidence): Confidence | null {
  if (i.mode === 'local') return null;
  if (i.swipes[p.id] === 'like') return { level: 'strong', why: 'You said this one looks good' };
  const c = e.categories[p.category] ?? 0, k = e.kinds[p.kind] ?? 0;
  if (c >= CONFIDENCE.category && k >= CONFIDENCE.kind) return { level: 'strong', why: 'You’ve told us plenty about places like this' };
  if (c + k >= CONFIDENCE.some) return { level: 'fair', why: k >= CONFIDENCE.kind ? 'You’ve told us a little about places like this' : `We know a bit about your taste in ${word(p.category)}, less about this kind of place` };
  return { level: 'guess', why: `You haven’t told us much about ${word(p.category)} yet` };
}
export type DayConfidence = Confidence & { /** What a few more swipes or ratings would help with. */ unknown: Category[] };
export function dayConfidence(i: Pick<ScoreInput, 'mode' | 'swipes'>, places: Place[], e: Evidence): DayConfidence | null {
  const each = places.flatMap((p) => { const x = confidenceOf(i, p, e); return x ? [{ c: p.category, level: x.level }] : []; });
  if (!each.length) return null;
  const all = [...new Set(each.map((x) => x.c))], unknown = all.filter((c) => each.every((x) => x.c !== c || x.level === 'guess')), known = all.filter((c) => !unknown.includes(c));
  const share = each.reduce((n, x) => n + (x.level === 'strong' ? 1 : x.level === 'fair' ? 0.5 : 0), 0) / each.length;
  const level: Level = share >= 0.7 ? 'strong' : share >= 0.35 ? 'fair' : 'guess';
  const why = !unknown.length ? (level === 'strong' ? 'You’ve told us enough to pick these for you.' : 'You’ve told us something about everything here. A few more ratings would sharpen it.')
    : !known.length ? 'We’re still guessing at your taste. Swipe or rate a few places and this gets better.'
      : `Based on what you’ve told us about ${list(known.map(word))}. Still guessing on ${list(unknown.map(word))}.`;
  return { level, why, unknown };
}

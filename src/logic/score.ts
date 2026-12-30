import { FAME, RATINGS, TRUST, WEIGHTS } from '@/config/rules';
import { CATEGORY_LABEL, type Mode, type Place, type Swipe, type Taste, type TrustMap } from '@/types';
import { canSee, steady, viewScore, type ViewChoice, type World } from './ratings';

export type ScoreInput = {
  world: World; taste: Taste; trust: TrustMap; swipes: Record<string, Swipe>; mode: Mode;
  /** Set when the user picks "Plan using this view". */
  view?: ViewChoice;
};
/** 5.0 maps to 0 and 9.5 to 100, so ratings spread out as much as taste does. */
const spread = (r: number) => Math.max(0, Math.min(100, ((r - 5) / 4.5) * 100));

function community(i: ScoreInput, p: Place): number | null {
  const get = (c: ViewChoice) => { const s = viewScore(i.world, p, c); return s.score === null ? null : spread(steady(s.score, s.count)); };
  if (i.view) return get(i.view);
  const l = get({ view: 'locals' }), e = get({ view: 'everyone' });
  if (l === null || e === null) return l ?? e;
  return l * RATINGS.localsShare + e * (1 - RATINGS.localsShare);
}
export function trustedRatings(i: Pick<ScoreInput, 'world' | 'trust'>, p: Place) {
  return i.world.ratings(p.id).flatMap((r) => {
    const level = i.trust[r.userId]?.[p.category];
    if (!level || !i.world.friendIds.has(r.userId) || !canSee(i.world, r.userId)) return [];
    return [{ ...r, name: i.world.user(r.userId)!.name, weight: TRUST[level] }];
  });
}
/** 0-100. Travel is subtracted later by the planner, once the route is known. */
export function placeScore(i: ScoreInput, p: Place) {
  const w = WEIGHTS[i.mode];
  const trusted = trustedRatings(i, p);
  const swipe = i.swipes[p.id];
  const tw = trusted.reduce((s, t) => s + t.weight, 0);
  const parts: [number | null, number][] = [
    [i.taste[p.category], w.taste],
    [community(i, p), w.community],
    [tw ? trusted.reduce((s, t) => s + spread(t.score) * t.weight, 0) / tw : null, w.friends * Math.max(0, ...trusted.map((t) => t.weight))],
    [swipe === 'like' ? 100 : swipe === 'dislike' ? 0 : 50, w.swipes],
  ];
  // Anything missing hands its weight to the rest.
  const live = parts.filter(([v]) => v !== null) as [number, number][];
  return Math.min(100, live.reduce((s, [v, k]) => s + v * k, 0) / live.reduce((s, [, k]) => s + k, 0) + FAME[i.mode][p.fame]);
}
export function reasonFor(i: ScoreInput, p: Place) {
  if (i.mode !== 'local') {
    const best = trustedRatings(i, p).sort((a, b) => b.score * b.weight - a.score * a.weight)[0];
    if (best && best.score >= 7.5) return `${best.name} gave this a ${best.score.toFixed(1)}`;
  }
  if (i.swipes[p.id] === 'like') return 'You swiped right on this one';
  if (i.mode !== 'local' && i.taste[p.category] >= (i.mode === 'taste' ? 60 : 78)) return `Matches your taste for ${CATEGORY_LABEL[p.category].toLowerCase()}`;
  if (p.path) return p.blurb;
  if (i.mode !== 'local' && p.fame === 3) return 'One of the ones everybody comes for';
  const l = viewScore(i.world, p, { view: 'locals' });
  return l.score !== null ? `${l.score.toFixed(1)} from ${l.count} ${i.world.crowd ? '' : 'sample '}locals` : p.blurb;
}

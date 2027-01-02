import { cuisinesOf, cuisineWeight, likedFood } from './cuisine';
import { COMPANY, companyLift } from '@/config/company';
import { FAME, LEARN, PARTY_MEAN, RATINGS, TRUST, WEIGHTS } from '@/config/rules';
import { CATEGORY_LABEL, type Company, type Mode, type Place, type Swipe, type Taste, type TrustMap } from '@/types';
import { hood } from '@/data';
import { plainFact } from './describe';
import { canSee, steady, viewScore, type ViewChoice, type World } from './ratings';

export type ScoreInput = {
  world: World; taste: Taste; trust: TrustMap; swipes: Record<string, Swipe>; mode: Mode;
  /** Set when the user picks "Plan using this view". */
  view?: ViewChoice;
  /** How much someone leans toward each kind of place ("ramen", "books"), from -1 to 1. */ kinds?: Record<string, number>;
  company?: Company; cuisines?: string[];
  /** Friends coming along. Their tastes are balanced with yours. */ party?: { name: string; taste: Taste }[];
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
/** Your own taste, sharpened by the kinds you lean toward. With friends along, a blend that no one person can be miserable in. */
function tastePart(i: ScoreInput, p: Place) {
  // The kind counts the same whether or not we know the cuisine. What we've learned about the cuisine is added in placeScore.
  const mine = Math.max(0, Math.min(100, i.taste[p.category] + (i.kinds?.[p.kind] ?? 0) * LEARN.kindPoints));
  if (!i.party?.length) return mine;
  const all = [mine, ...i.party.map((x) => x.taste[p.category])];
  return (all.reduce((a, b) => a + b, 0) / all.length) * PARTY_MEAN + Math.min(...all) * (1 - PARTY_MEAN);
}
/** 0-100. Travel is subtracted later by the planner, once the route is known. */
export function placeScore(i: ScoreInput, p: Place) {
  const w = WEIGHTS[i.mode];
  const trusted = trustedRatings(i, p);
  const swipe = i.swipes[p.id];
  const tw = trusted.reduce((s, t) => s + t.weight, 0);
  const parts: [number | null, number][] = [
    [tastePart(i, p), w.taste],
    [community(i, p), w.community],
    [tw ? trusted.reduce((s, t) => s + spread(t.score) * t.weight, 0) / tw : null, w.friends * Math.max(0, ...trusted.map((t) => t.weight))],
    [swipe === 'like' ? 100 : swipe === 'dislike' ? 0 : 50, w.swipes],
  ];
  // Anything missing hands its weight to the rest.
  const live = parts.filter(([v]) => v !== null) as [number, number][];
  const preference = i.mode === 'local' ? { cuisines: i.cuisines } : i;
  // Asking for a cuisine today says more than anything learned, so it has to beat a friend's favorite down the street.
  const asked = cuisinesOf(p).some((c) => i.cuisines?.includes(c));
  const boost = cuisineWeight(p, preference) * (asked ? 35 : i.party?.length ? 12 : 22);
  return Math.max(0, Math.min(100, boost + live.reduce((s, [v, k]) => s + v * k, 0) / live.reduce((s, [, k]) => s + k, 0) + FAME[i.mode][p.fame] + companyLift(p, i.company)));
}
/** "Bob and Mei both like museums too", when that's why a place made the cut. */
function partyReason(i: ScoreInput, p: Place) {
  if (!i.party?.length || i.mode === 'local') return null;
  const c = p.category, what = CATEGORY_LABEL[c].toLowerCase(), mine = i.taste[c], fans = i.party.filter((x) => x.taste[c] >= 65);
  if (mine >= 60 && fans.length === i.party.length) return i.party.length === 1 ? `You and ${fans[0].name} both like ${what}` : `All ${i.party.length + 1} of you like ${what}`;
  if (mine < 55 && fans.length) { const top = [...fans].sort((a, b) => b.taste[c] - a.taste[c])[0]; return `One for ${top.name}, who likes ${what}`; }
  return null;
}
export function reasonFor(i: ScoreInput, p: Place) {
  if (i.mode !== 'local') {
    const best = trustedRatings(i, p).sort((a, b) => b.score * b.weight - a.score * a.weight)[0];
    if (best && best.score >= 7.5) return `${best.name} gave this a ${best.score.toFixed(1)}`;
  }
  if (i.swipes[p.id] === 'like') return 'You swiped right on this one';
  const match = cuisinesOf(p).find(c => i.cuisines?.includes(c));
  if (match) return 'You picked ' + match + ' for this day';
  const food = i.mode === 'local' ? null : likedFood(p, i);
  if (food) return 'Fits your taste for ' + food;
  const shared = partyReason(i, p);
  if (shared) return shared;
  if (i.mode !== 'local' && cuisineWeight(p, i) >= 0 && (i.kinds?.[p.kind] ?? 0) >= 0.45) return 'A lot like other places you’ve picked';
  if (i.mode !== 'local' && i.taste[p.category] >= (i.mode === 'taste' ? 60 : 78)) return `Matches your taste for ${CATEGORY_LABEL[p.category].toLowerCase()}`;
  if (p.path) return p.blurb;
  if (i.mode !== 'local' && p.fame === 3) return 'One of the ones everybody comes for';
  if (i.company && companyLift(p, i.company) >= 7) return COMPANY[i.company].good;
  const l = viewScore(i.world, p, { view: 'locals' });
  return l.score !== null ? `${l.score.toFixed(1)} from ${l.count} ${i.world.crowd ? '' : 'sample '}locals` : p.demo && p.blurb ? p.blurb : plainFact(p, hood(p.hoodId).name);
}

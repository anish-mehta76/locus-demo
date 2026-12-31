import { cuisinesOf, cuisineKey } from './cuisine';
import { LEARN } from '@/config/rules';
import { CATEGORIES, type Category, type Place, type Preference, type Swipe, type Taste } from '@/types';
import { rankedAs, type Ranking } from './ranking';

/** One thing someone did that says what they like. `pull` is how strongly, below zero for a no. Undated ones never fade. */
export type Signal = { category?: Category; kind?: string; cuisines?: string[]; pull: number; at?: number };
export type Overrides = Partial<Record<Category, number>>;
/** The saved data that taste is worked out from. Nothing is stored twice, so undoing any of it undoes what we learned. */
export type History = {
  favorites: string[]; least: string[]; swipes: Record<string, Swipe>; wants: string[]; checkins: string[]; ranking: Ranking;
  when: Record<string, number>; visits: Record<string, number[]>; duels: Preference[];
};
const DAY = 864e5;
const fade = (at: number | undefined, now: number) => (at === undefined ? 1 : 0.5 ** (Math.max(0, now - at) / DAY / LEARN.halfLifeDays));

export function signalsFrom(d: History, place: (id: string) => Place | undefined): Signal[] {
  const out: Signal[] = [], P = LEARN.pull;
  const add = (id: string, pull: number, at = d.when[id]) => { const p = place(id); if (p && pull) out.push({ category: p.category, kind: p.kind, cuisines: cuisinesOf(p), pull, at }); };
  d.favorites.forEach((id) => add(id, P.favorite));
  d.least.forEach((id) => add(id, -P.favorite));
  const { great, fine, no } = d.ranking, ranked = new Set([...great, ...fine, ...no]);
  // Where you put a place after going beats what you guessed from a card.
  great.forEach((id) => add(id, P.ranked));
  no.forEach((id) => add(id, -P.ranked));
  Object.entries(d.swipes).forEach(([id, s]) => { if (!ranked.has(id) && s !== 'unseen') add(id, s === 'like' ? P.swipe : -P.swipe); });
  d.checkins.forEach((id) => { if (!ranked.has(id)) add(id, P.visit); });
  d.wants.forEach((id) => add(id, P.save));
  Object.entries(d.visits).forEach(([id, times]) => times.slice(1).slice(-LEARN.mostRevisits).forEach((at) => add(id, P.revisit, at)));
  for (const { win, lose, at } of d.duels) {
    const a = place(win), b = place(lose);
    if (!a || !b) continue;
    // Choosing one ramen shop over another says nothing about ramen.
    const category = a.category !== b.category, kind = a.kind !== b.kind;
    out.push({ category: category ? a.category : undefined, kind: kind ? a.kind : undefined, cuisines: cuisinesOf(a).filter(c => !cuisinesOf(b).includes(c)), pull: P.win, at });
    out.push({ category: category ? b.category : undefined, kind: kind ? b.kind : undefined, cuisines: cuisinesOf(b).filter(c => !cuisinesOf(a).includes(c)), pull: -P.lose, at });
  }
  return out;
}

/**
 * 0-100 per category, 50 being neutral. Old signals fade, so with nothing new a score drifts back to the middle.
 * A score set by hand is a strong starting point that later signals can move. Undated, it simply stands.
 */
export function learnTaste(signals: Signal[], overrides: Overrides = {}, overrideAt: Overrides = {}, now = Date.now()): Taste {
  return Object.fromEntries(CATEGORIES.map((c) => {
    const set = overrides[c], since = overrideAt[c];
    if (set !== undefined && since === undefined) return [c, set];
    const base = set ?? 50;
    let sum = 0, n = set === undefined ? 1 : LEARN.overrideWeight;
    for (const s of signals) {
      if (s.category !== c || (since !== undefined && set !== undefined && !(s.at !== undefined && s.at > since))) continue;
      const w = Math.abs(s.pull) * fade(s.at, now);
      sum += w * ((s.pull > 0 ? 100 : 0) - base);
      n += w;
    }
    return [c, Math.round(base + sum / n)];
  })) as Taste;
}
/** How much someone leans toward each kind of place, -1 to 1. Kinds they've said nothing about are left out. */
export function learnKinds(signals: Signal[], now = Date.now()): Record<string, number> {
  const by = new Map<string, [number, number]>();
  for (const s of signals) {
    const keys = (s.cuisines ?? []).map(cuisineKey);
    if (s.kind) keys.push(s.kind);
    for (const key of keys) {
      const [sum, n] = by.get(key) ?? [0, 0], w = s.pull * fade(s.at, now);
      by.set(key, [sum + w, n + Math.abs(w)]);
    }
  }
  return Object.fromEntries([...by].map(([k, [sum, n]]) => [k, sum / (n + 1)]));
}
/** How much we have to go on, whichever way it points. */
export type Evidence = { categories: Partial<Record<Category, number>>; kinds: Record<string, number> };
export function evidenceFrom(signals: Signal[], overrides: Overrides = {}, now = Date.now()): Evidence {
  const e: Evidence = { categories: {}, kinds: {} };
  for (const s of signals) {
    const w = Math.abs(s.pull) * fade(s.at, now);
    if (s.category) e.categories[s.category] = (e.categories[s.category] ?? 0) + w;
    if (s.kind) e.kinds[s.kind] = (e.kinds[s.kind] ?? 0) + w;
  }
  for (const c of CATEGORIES) if (overrides[c] !== undefined) e.categories[c] = (e.categories[c] ?? 0) + LEARN.overrideEvidence;
  return e;
}

const MORE: Record<Category, [more: string, less: string]> = {
  food: ['more food', 'less food'], drinks: ['more bars', 'fewer bars'], museums: ['more museums', 'fewer museums'], landmarks: ['more big sights', 'fewer big sights'],
  parks: ['more time outside', 'less time outside'], walks: ['more long walks', 'fewer long walks'], movies: ['more movies', 'fewer movies'], stage: ['more live shows', 'fewer live shows'], shopping: ['more shopping', 'less shopping'],
};
/** What the last couple of months changed: "Lately: more live shows, less shopping." Null when nothing did, or there's no before to compare with. */
export function tasteTrend(signals: Signal[], overrides: Overrides = {}, overrideAt: Overrides = {}, now = Date.now()): string | null {
  const from = now - LEARN.trendDays * DAY, before = signals.filter((s) => s.at === undefined || s.at <= from);
  if (before.reduce((n, s) => n + Math.abs(s.pull), 0) < LEARN.trendNeeds) return null;
  // Both sides are faded to today, so only new signals can count as a change.
  const was = learnTaste(before, overrides, overrideAt, now), is = learnTaste(signals, overrides, overrideAt, now);
  const moved = CATEGORIES.map((c) => ({ c, by: is[c] - was[c] })).filter((x) => Math.abs(x.by) >= LEARN.trendStep).sort((a, b) => Math.abs(b.by) - Math.abs(a.by)).slice(0, 3).sort((a, b) => b.by - a.by);
  return moved.length ? `Lately: ${moved.map(({ c, by }) => MORE[c][by > 0 ? 0 : 1]).join(', ')}.` : null;
}

export const pairKey = (a: string, b: string) => [a, b].sort().join('|');
/** Two places worth comparing: the same category but different kinds, not asked before, and about the kinds we've compared least. */
export function nextPair(d: Pick<History, 'ranking' | 'checkins' | 'duels'>, place: (id: string) => Place | undefined, skipped: Iterable<string> = []): [Place, Place] | null {
  const no = new Set(d.ranking.no), pile = (id: string) => (d.ranking.great.includes(id) ? 2 : d.ranking.fine.includes(id) ? 1 : 0);
  const been = [...new Set([...d.ranking.great, ...d.ranking.fine, ...d.checkins])].filter((id) => !no.has(id)).flatMap((id) => place(id) ?? []).slice(0, 40);
  const asked = new Set([...skipped, ...d.duels.map((x) => pairKey(x.win, x.lose))]), seen = new Map<string, number>();
  for (const x of d.duels) for (const id of [x.win, x.lose]) { const k = place(id)?.kind; if (k) seen.set(k, (seen.get(k) ?? 0) + 1); }
  let best: [Place, Place] | null = null, low = Infinity;
  for (let i = 0; i < been.length; i++) for (let j = i + 1; j < been.length; j++) {
    const a = been[i], b = been[j];
    if (rankedAs(a) !== rankedAs(b) || a.kind === b.kind || asked.has(pairKey(a.id, b.id))) continue;
    const cost = (seen.get(a.kind) ?? 0) + (seen.get(b.kind) ?? 0) + Math.abs(pile(a.id) - pile(b.id)) * 2 + (a.cityId === b.cityId ? 0 : 0.5) + (i + j) * 0.01;
    if (cost < low) { low = cost; best = [a, b]; }
  }
  return best;
}

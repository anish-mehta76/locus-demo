import { hash01 } from '@/data/hash';
import type { Hood, Place, User } from '@/types';
import { planDay, type DayOptions, type Plan } from './itinerary';
import { canSee, type World } from './ratings';

export type Shared = { id: string; title: string; cityId: string; hoodIds: string[]; options: DayOptions; plan: Plan };

/** A day a friend put together, from places they rated well themselves. */
export type FriendGuide = { id: string; friend: User; title: string; line: string; plan: Plan; options: DayOptions; hoodIds: string[] };
/**
 * Sample friends "have" a guide to their own city and to a few others. Real friends' guides are the ones they made public: see sharedGuides.
 * Private friends never have one here.
 */
export function guideMakers(w: World, cityName: string, places: Place[], hoods: Hood[], travel: DayOptions['travel'], picked: string[] = []): (() => FriendGuide | null)[] {
  const cityId = hoods[0]?.cityId ?? '', options: DayOptions = { start: 600, end: 1320, weekday: 6, budget: 'high', travel };
  return [...w.friendIds].flatMap((id) => { const u = w.user(id); return u && canSee(w, id) && (u.cityId === cityId || picked.length || hash01(`${id}${cityId}guide`) < 0.55) ? [u] : []; }).sort((a, b) => Number(b.cityId === cityId) - Number(a.cityId === cityId)).map((u) => () => {
    const scores = new Map<string, number>();
    const area = picked.length ? hoods.filter((h) => picked.includes(h.id)) : hoods, ids = new Set(area.map((h) => h.id));
    for (const p of places) if (ids.has(p.hoodId)) { const r = w.ratings(p.id).find((x) => x.userId === u.id); if (r && r.score >= 6.5) scores.set(p.id, r.score); }
    if (scores.size < 4) return null;
    const plan = planDay({ places: places.filter((p) => scores.has(p.id)), hoods: area, scoreOf: (p) => (scores.get(p.id)! - 6) * 25, options });
    if (!plan || plan.stops.length < 3) return null;
    return { id: `${u.id}-${cityId}`, friend: u, title: `${u.name}’s day in ${picked.length === 1 ? area[0].name : cityName}`, line: `${u.cityId === cityId ? 'Lives here' : 'Has been here'}. ${u.bio ?? ''}`, plan, options, hoodIds: plan.areas };
  });
}
/** Guides real friends made public in this city, leaving out any that use a place we no longer list. */
export function sharedGuides(w: World, of: Record<string, { guides: Shared[] }>, cityId: string, known: (id: string) => boolean, picked: string[] = []): (() => FriendGuide)[] {
  return [...w.friendIds].flatMap((id) => { const u = w.user(id); return !u || u.demo || !canSee(w, id) ? [] : (of[id]?.guides ?? []).filter((g) => g.cityId === cityId && g.plan.stops.length > 0 && g.plan.stops.every((s) => known(s.placeId)) && (!picked.length || g.plan.areas.some((a) => picked.includes(a))))
    .map((g) => () => ({ id: g.id, friend: u, title: g.title, line: `By ${u.name}${u.cityId === cityId ? ', who lives here' : ''}`, plan: g.plan, options: g.options, hoodIds: g.hoodIds ?? g.plan.areas })); });
}

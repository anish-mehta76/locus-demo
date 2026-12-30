import { useMemo } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { cityOfPlace, hood, loadCity, place, placesIn } from '@/data';
import { FRIENDS, sampleRatings, sampleUser } from '@/data/people';
import { firstWants } from '@/logic/visits';
import type { DayOptions, Plan } from '@/logic/itinerary';
import { emptyRanking, ordered, scoreOf, type Ranking } from '@/logic/ranking';
import type { Synced } from '@/logic/merge';
import type { ViewChoice, World } from '@/logic/ratings';
import type { ScoreInput } from '@/logic/score';
import { isExpert, statusFor } from '@/logic/status';
import { tasteFrom } from '@/logic/taste';
import type { Category, Mode, Place, Privacy, Rating, Swipe, Taste, TrustLevel, TrustMap, User } from '@/types';
import { usePeople } from './people';
import { storage } from './storage';

export type Trip = {
  id: string; title: string; cityId: string; hoodIds: string[]; mode: Mode; options: DayOptions; startName?: string; endName?: string;
  swipes: Record<string, Swipe>; view?: ViewChoice; must: string[]; pickedBy?: Record<string, string>; later: string[]; plan: Plan; guide?: 'public' | 'private';
  /** Set once someone arranges the day themselves: from then on their order stands, and these are the visits they've made longer or shorter. */ own?: boolean; stays?: Record<string, number>;
  /** The friend whose guide this started from. */ from?: string;
};
export type Data = {
  onboarded: boolean; name: string; homeHood: string; favorites: string[]; least: string[]; swipes: Record<string, Swipe>;
  overrides: Partial<Taste>; checkins: string[]; /** Want to go, newest first. */ wants: string[]; ranking: Ranking; tips: Record<string, string>;
  friends: string[]; incoming: string[]; outgoing: string[]; blocked: string[]; reported: string[]; trust: TrustMap; privacy: Privacy;
  trips: Trip[]; view: ViewChoice; flown: string[]; /** Swipe sounds. */ sound: boolean;
  /** Looking around as Sam. None of it belongs to a real person, so it never goes to an account. */
  sample: boolean;
  /** What this device and the account last agreed on. Kept with the data it describes, so two open tabs can't mix them up. */
  account: { owner: string; base: Synced | null; rev: number } | null;
};
type Actions = {
  set(p: Partial<Data>): void;
  swipe(id: string, s?: Swipe): void;
  checkIn(id: string): void;
  toggleWant(id: string): void;
  setTip(id: string, tip: string): void;
  setTrust(friend: string, c: Category, level?: TrustLevel): void;
  saveTrip(t: Trip): void;
  removeTrip(id: string): void;
  loadDemoAccount(): Promise<void>;
};
export const FIRST_HOME = 'new-york-ny:forest-hills';
export const blank: Data = {
  onboarded: false, name: '', homeHood: FIRST_HOME, favorites: [], least: [], swipes: {}, overrides: {}, checkins: [], wants: [], ranking: emptyRanking(), tips: {},
  friends: [], incoming: [], outgoing: [], blocked: [], reported: [], trust: {}, privacy: 'friends', trips: [], view: { view: 'locals' }, flown: [], sound: true, sample: false, account: null,
};
const has = (id: string) => FRIENDS.some((f) => f.id === id);
const DEMO_FRIENDS = { friends: ['u-bob', 'u-mei', 'u-priya', 'u-dante', 'u-ruth'].filter(has), incoming: ['u-theo'].filter(has) };
export const useStore = create<Data & Actions>()(persist((set) => ({
  ...blank,
  set: (p) => set(p),
  swipe: (id, s) => set((d) => { const swipes = { ...d.swipes }; if (s) swipes[id] = s; else delete swipes[id]; return { swipes }; }),
  checkIn: (id) => set((d) => (d.checkins.includes(id) ? d : { checkins: [...d.checkins, id], wants: d.wants.filter((x) => x !== id) })),
  toggleWant: (id) => set((d) => ({ wants: d.wants.includes(id) ? d.wants.filter((x) => x !== id) : [id, ...d.wants] })),
  setTip: (id, tip) => set((d) => { const tips = { ...d.tips }; if (tip) tips[id] = tip; else delete tips[id]; return { tips }; }),
  setTrust: (f, c, level) => set((d) => { const mine = { ...d.trust[f] }; if (level) mine[c] = level; else delete mine[c]; return { trust: { ...d.trust, [f]: mine } }; }),
  saveTrip: (t) => set((d) => ({ trips: [t, ...d.trips.filter((x) => x.id !== t.id)] })),
  removeTrip: (id) => set((d) => ({ trips: d.trips.filter((t) => t.id !== id) })),
  loadDemoAccount: async () => {
    await Promise.all([loadCity('new-york-ny'), loadCity('chicago-il')]);
    // Sam has mostly been to places friends have been too, so there's something to compare.
    const known = (h: string, n: number) => placesIn([h]).map((p) => ({ id: p.id, n: sampleRatings(p).filter((r) => DEMO_FRIENDS.friends.includes(r.userId)).length })).sort((a, b) => b.n - a.n).slice(0, n).map((x) => x.id);
    const local = known(FIRST_HOME, 6), rest = [...known('new-york-ny:astoria', 3), ...known('chicago-il:pilsen', 3)];
    const been = [...local, ...rest], parks = placesIn([FIRST_HOME]).filter((p) => p.category === 'parks' && !been.includes(p.id)).map((p) => p.id).slice(0, 2);
    set({
      ...blank, ...DEMO_FRIENDS, onboarded: true, sample: true, name: 'Sam', checkins: [...been, ...parks], wants: firstWants([FIRST_HOME, 'new-york-ny:astoria', 'chicago-il:pilsen'].flatMap((h) => placesIn([h])), [...been, ...parks]),
      favorites: local.slice(0, 3), ranking: { great: been, fine: parks, no: [] },
      swipes: Object.fromEntries(placesIn([FIRST_HOME]).filter((p) => p.category === 'food' && !been.includes(p.id)).slice(0, 4).map((p) => [p.id, 'like' as const])),
      overrides: { museums: 30 }, trust: { 'u-bob': { food: 'medium' } },
    });
  },
}), { name: 'localist-v2' /* the old app name; changing it would drop saved data */, storage: createJSONStorage(() => storage) }));
export { DEMO_FRIENDS };

/** Every city the saved data mentions. They load before the app opens, so screens can read places directly. */
export const citiesInUse = (d: Data) => [...new Set([d.homeHood.split(':')[0], ...[...d.checkins, ...d.wants, ...ordered(d.ranking), ...d.favorites, ...d.least, ...Object.keys(d.swipes)].map(cityOfPlace), ...d.trips.map((t) => t.cityId)])];

export function visitedIn(checkins: string[], hoodId: string) {
  const all = new Set(placesIn([hoodId]).map((p) => p.id));
  return statusFor(checkins.filter((c) => all.has(c)).length, all.size || hood(hoodId).count);
}
export const useStatus = (hoodId: string) => { const c = useStore((s) => s.checkins); return useMemo(() => visitedIn(c, hoodId), [c, hoodId]); };
/** Neighborhoods with at least one check-in, most complete first. */
export function useBeenHoods() {
  const c = useStore((s) => s.checkins);
  return useMemo(() => [...new Set(c.flatMap((id) => place(id)?.hoodId ?? []))].map((id) => ({ id, s: visitedIn(c, id) })).sort((a, b) => b.s.share - a.s.share), [c]);
}
export function tasteOf({ favorites, least, swipes, overrides, ranking }: Pick<Data, 'favorites' | 'least' | 'swipes' | 'overrides' | 'ranking'>): Taste {
  const get = (ids: string[]) => ids.map(place).filter((p): p is Place => !!p);
  // Where you put a place after going beats what you guessed from a card.
  const felt: Record<string, Swipe> = { ...swipes, ...Object.fromEntries([...ranking.great.map((i) => [i, 'like']), ...ranking.fine.map((i) => [i, 'unseen']), ...ranking.no.map((i) => [i, 'dislike'])]) };
  return tasteFrom({ favorites: get(favorites), least: get(least), swipes: Object.entries(felt).flatMap(([id, swipe]) => { const p = place(id); return p ? [{ place: p, swipe }] : []; }) }, overrides);
}
export function useTaste(): Taste {
  const favorites = useStore((s) => s.favorites), least = useStore((s) => s.least), swipes = useStore((s) => s.swipes), overrides = useStore((s) => s.overrides), ranking = useStore((s) => s.ranking);
  return useMemo(() => tasteOf({ favorites, least, swipes, overrides, ranking }), [favorites, least, swipes, overrides, ranking]);
}
export function useWorld(): World {
  const name = useStore((s) => s.name), homeHood = useStore((s) => s.homeHood), ranking = useStore((s) => s.ranking), tips = useStore((s) => s.tips), checkins = useStore((s) => s.checkins);
  const friends = useStore((s) => s.friends), blocked = useStore((s) => s.blocked), privacy = useStore((s) => s.privacy);
  // A real account sees real people only. Everyone else is looking around with the sample ones.
  const real = useStore((s) => !!s.account), users = usePeople((s) => s.users), byPlace = usePeople((s) => s.byPlace), crowd = usePeople((s) => s.crowd);
  return useMemo(() => {
    const me: User = { id: 'me', name: name || 'You', username: 'you', homeHood, cityId: hood(homeHood).cityId, privacy, taste: {} as Taste, demo: false };
    const mine = new Map(ordered(ranking).map((placeId): [string, Rating] => [placeId, { userId: 'me', placeId, score: scoreOf(ranking, placeId)!, tip: tips[placeId] }]));
    const expert = new Set([...new Set(checkins.flatMap((c) => place(c)?.hoodId ?? []))].filter((h) => { const s = visitedIn(checkins, h); return isExpert(s.visited, s.total); }));
    return {
      viewerId: 'me', user: (id) => (id === 'me' ? me : real ? users[id] : sampleUser(id)), mine: [...mine.keys()],
      ratings: (id) => { const p = place(id), rows = real ? byPlace.get(id) ?? [] : p ? sampleRatings(p) : [], r = mine.get(id); return r ? [...rows, r] : rows; },
      friendIds: new Set(friends.filter((f) => (real ? !!users[f] : has(f)) && !blocked.includes(f))), blockedIds: new Set(blocked),
      ...(real && { crowd: (id: string) => crowd[id] }),
      isLocal: (u, h) => u.homeHood === h || (u.id === 'me' && expert.has(h)),
    };
  }, [name, homeHood, ranking, tips, checkins, friends, blocked, privacy, real, users, byPlace, crowd]);
}
export function useScoreInput(mode: Mode, swipes: Record<string, Swipe>, view?: ViewChoice): ScoreInput {
  const world = useWorld(), taste = useTaste(), trust = useStore((s) => s.trust);
  return useMemo(() => ({ world, taste, trust, swipes, mode, view }), [world, taste, trust, swipes, mode, view]);
}
/** What the rating views fall back to on screen: "Bob", "Friends", and so on. */
export function useViewLabel() {
  const v = useStore((s) => s.view), world = useWorld();
  return v.view === 'everyone' ? 'Everyone' : v.view === 'locals' ? 'Locals' : v.view === 'friends' ? 'Friends' : world.user(v.personId ?? '')?.name ?? 'One person';
}

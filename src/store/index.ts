import AsyncStorage from '@react-native-async-storage/async-storage';
import { useMemo } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { DEMO_RATINGS, DEMO_USERS, hood, hoodsOf, placeSource } from '@/data';
import type { DayOptions, Plan } from '@/logic/itinerary';
import type { ViewChoice, World } from '@/logic/ratings';
import type { ScoreInput } from '@/logic/score';
import { isExpert, statusFor } from '@/logic/status';
import { tasteFrom } from '@/logic/taste';
import type { Category, Mode, Place, Privacy, Rating, Swipe, Taste, TrustLevel, TrustMap, User } from '@/types';

export type Direction = 'sign' | 'postcard';
export type Trip = {
  id: string; title: string; cityId: string; hoodIds: string[]; mode: Mode; options: DayOptions; startName?: string; endName?: string;
  swipes: Record<string, Swipe>; view?: ViewChoice; must: string[]; later: string[]; plan: Plan; guide?: 'public' | 'private';
};
type Data = {
  onboarded: boolean; name: string; homeHood: string; favorites: string[]; least: string[]; swipes: Record<string, Swipe>;
  overrides: Partial<Taste>; checkins: string[]; ratings: Record<string, { score: number; tip?: string }>;
  friends: string[]; incoming: string[]; outgoing: string[]; blocked: string[]; reported: string[]; trust: TrustMap; privacy: Privacy;
  trips: Trip[]; view: ViewChoice; direction: Direction; flown: string[];
};
type Actions = {
  set(p: Partial<Data>): void;
  swipe(id: string, s?: Swipe): void;
  checkIn(id: string): void;
  rate(id: string, score: number, tip?: string): void;
  setTrust(friend: string, c: Category, level?: TrustLevel): void;
  saveTrip(t: Trip): void;
  removeTrip(id: string): void;
  loadDemoAccount(): void;
  deleteAccount(): void;
};
const blank: Data = {
  onboarded: false, name: '', homeHood: 'forest-hills', favorites: [], least: [], swipes: {}, overrides: {}, checkins: [], ratings: {},
  friends: [], incoming: [], outgoing: [], blocked: [], reported: [], trust: {}, privacy: 'friends', trips: [], view: { view: 'locals' }, direction: 'sign', flown: [],
};
const DEMO_FRIENDS = { friends: ['u-bob', 'u-mei', 'u-priya', 'u-dante', 'u-ruth'], incoming: ['u-theo'] };
const fh = (s: string) => `forest-hills--${s}`;
const demoVisits: [string, number][] = [
  [fh('station-square-slices'), 9.1], [fh('tamar-s-khachapuri'), 9.4], [fh('austin-street-noodle-bar'), 8.2], [fh('burns-street-bakery'), 8.8],
  [fh('ridge-trail'), 8.6], [fh('continental-records'), 8.9], [fh('old-tennis-museum'), 3.9], [fh('the-midway-screen'), 7.4],
  ['corona--lupita-s-taco-window', 9.5], ['corona--meadow-fields', 8.1],
  ['pilsen--carnitas-el-portal', 9.2], ['pilsen--museo-del-barrio-sur', 6.1], ['pilsen--dvorak-green', 7.7],
];
/** Local storage can be missing (private tabs, embedded previews). The app still runs, it just forgets. */
const memory = new Map<string, string>();
const storage = {
  getItem: async (k: string) => { try { return await AsyncStorage.getItem(k); } catch { return memory.get(k) ?? null; } },
  setItem: async (k: string, v: string) => { memory.set(k, v); try { await AsyncStorage.setItem(k, v); } catch { /* kept in memory */ } },
  removeItem: async (k: string) => { memory.delete(k); try { await AsyncStorage.removeItem(k); } catch { /* nothing stored */ } },
};

export const useStore = create<Data & Actions>()(persist((set) => ({
  ...blank,
  set: (p) => set(p),
  swipe: (id, s) => set((d) => { const swipes = { ...d.swipes }; if (s) swipes[id] = s; else delete swipes[id]; return { swipes }; }),
  checkIn: (id) => set((d) => (d.checkins.includes(id) ? d : { checkins: [...d.checkins, id] })),
  rate: (id, score, tip) => set((d) => ({ ratings: { ...d.ratings, [id]: { score, tip: tip || undefined } } })),
  setTrust: (f, c, level) => set((d) => { const mine = { ...d.trust[f] }; if (level) mine[c] = level; else delete mine[c]; return { trust: { ...d.trust, [f]: mine } }; }),
  saveTrip: (t) => set((d) => ({ trips: [t, ...d.trips.filter((x) => x.id !== t.id)] })),
  removeTrip: (id) => set((d) => ({ trips: d.trips.filter((t) => t.id !== id) })),
  loadDemoAccount: () => set((d) => ({
    ...blank, direction: d.direction, ...DEMO_FRIENDS, onboarded: true, name: 'Sam',
    favorites: [fh('tamar-s-khachapuri'), fh('station-square-slices'), fh('ridge-trail')],
    least: [fh('old-tennis-museum'), fh('gardens-walk')],
    swipes: { [fh('continental-records')]: 'like', [fh('burns-street-bakery')]: 'like', [fh('the-midway-screen')]: 'like', [fh('little-vermouth')]: 'dislike', 'corona--lupita-s-taco-window': 'like', 'corona--panel-room-museum': 'dislike' },
    checkins: demoVisits.map(([id]) => id), ratings: Object.fromEntries(demoVisits.map(([id, score]) => [id, { score }])),
    trust: { 'u-bob': { food: 'medium' } },
  })),
  deleteAccount: () => set((d) => ({ ...blank, direction: d.direction })),
}), { name: 'localist-v1', storage: createJSONStorage(() => storage) }));

export { DEMO_FRIENDS };
const demoByPlace = new Map<string, Rating[]>();
DEMO_RATINGS.forEach((r) => demoByPlace.set(r.placeId, [...(demoByPlace.get(r.placeId) ?? []), r]));

export function visitedIn(checkins: string[], hoodId: string) {
  const all = placeSource.inHoods([hoodId]);
  return statusFor(all.filter((p) => checkins.includes(p.id)).length, all.length);
}
export const useStatus = (hoodId: string) => { const c = useStore((s) => s.checkins); return useMemo(() => visitedIn(c, hoodId), [c, hoodId]); };

export function useTaste(): Taste {
  const favorites = useStore((s) => s.favorites), least = useStore((s) => s.least), swipes = useStore((s) => s.swipes), overrides = useStore((s) => s.overrides);
  return useMemo(() => {
    const get = (ids: string[]) => ids.map((i) => placeSource.place(i)).filter((p): p is Place => !!p);
    return tasteFrom({ favorites: get(favorites), least: get(least), swipes: Object.entries(swipes).flatMap(([id, swipe]) => { const place = placeSource.place(id); return place ? [{ place, swipe }] : []; }) }, overrides);
  }, [favorites, least, swipes, overrides]);
}
export function useWorld(): World {
  const name = useStore((s) => s.name), homeHood = useStore((s) => s.homeHood), ratings = useStore((s) => s.ratings), checkins = useStore((s) => s.checkins);
  const friends = useStore((s) => s.friends), blocked = useStore((s) => s.blocked), privacy = useStore((s) => s.privacy);
  return useMemo(() => {
    const me: User = { id: 'me', name: name || 'You', username: 'you', homeHood, cityId: hood(homeHood).cityId, privacy, taste: {} as Taste, demo: false };
    const byPlace = new Map(demoByPlace);
    Object.entries(ratings).forEach(([placeId, r]) => byPlace.set(placeId, [...(byPlace.get(placeId) ?? []), { userId: 'me', placeId, ...r }]));
    const expert = new Set(placeSource.hoods.filter((h) => { const s = visitedIn(checkins, h.id); return isExpert(s.visited, s.total); }).map((h) => h.id));
    return {
      viewerId: 'me', users: new Map([me, ...DEMO_USERS].map((u) => [u.id, u])), byPlace, friendIds: new Set(friends.filter((f) => !blocked.includes(f))), blockedIds: new Set(blocked),
      isLocal: (u, h) => u.homeHood === h || (u.id === 'me' && expert.has(h)),
    };
  }, [name, homeHood, ratings, checkins, friends, blocked, privacy]);
}
export function useScoreInput(mode: Mode, swipes: Record<string, Swipe>, view?: ViewChoice): ScoreInput {
  const world = useWorld(), taste = useTaste(), trust = useStore((s) => s.trust);
  return useMemo(() => ({ world, taste, trust, swipes, mode, view }), [world, taste, trust, swipes, mode, view]);
}
/** What the rating views fall back to on screen: "Bob", "your friends", and so on. */
export function useViewLabel() {
  const v = useStore((s) => s.view), world = useWorld();
  return v.view === 'everyone' ? 'Everyone' : v.view === 'locals' ? 'Locals' : v.view === 'friends' ? 'Friends' : world.users.get(v.personId ?? '')?.name ?? 'One person';
}
export const cityHoodIds = (cityId: string) => hoodsOf(cityId).map((h) => h.id);

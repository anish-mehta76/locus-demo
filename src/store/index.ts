import { useMemo } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { categoryOf, cityOfPlace, coreCount, hood, loadCity, place, placesIn } from '@/data';
import { FRIENDS, sampleRatings, sampleUser } from '@/data/people';
import { firstWants } from '@/logic/visits';
import type { DayOptions, Plan } from '@/logic/itinerary';
import { evidenceFrom, learnKinds, learnTaste, signalsFrom, tasteTrend, type Evidence, type History } from '@/logic/learn';
import type { Synced } from '@/logic/merge';
import { bucketOf, emptyRanking, ordered, remove, scoreOf, type Ranking } from '@/logic/ranking';
import type { ViewChoice, World } from '@/logic/ratings';
import type { ScoreInput } from '@/logic/score';
import { isExpert, statusFor } from '@/logic/status';
import { savedPlaces } from './carry-over';
import type { Category, Collection, Company, Entry, Mode, Place, Preference, Privacy, Rating, Swipe, Taste, TrustLevel, TrustMap, User } from '@/types';
import { usePeople } from './people';
import { storage } from './storage';

export type Trip = {
  id: string; title: string; cityId: string; hoodIds: string[]; mode: Mode; options: DayOptions; startName?: string; endName?: string;
  swipes: Record<string, Swipe>; view?: ViewChoice; must: string[]; pickedBy?: Record<string, string>; later: string[]; plan: Plan; guide?: 'public' | 'private';
  /** Set once someone arranges the day themselves: from then on their order stands, and these are the visits they've made longer or shorter. */ own?: boolean; stays?: Record<string, number>;
  /** The friend whose guide this started from. */ from?: string;
  /** Friends coming along, whose tastes count too. */ party?: string[];
  /** The name on the link this was copied from. */ sharedBy?: string;
  /** What they said about each stop once the day was over, by place, and whether they've had enough of being asked. */ after?: Record<string, 'went' | 'missed'>; reviewed?: boolean;
  /** They asked to be reminded about this one. */ remind?: boolean;
};
export type Data = {
  onboarded: boolean; name: string; homeHood: string; favorites: string[]; least: string[]; swipes: Record<string, Swipe>;
  overrides: Partial<Taste>; checkins: string[]; /** Want to go, newest first. */ wants: string[]; ranking: Ranking; tips: Record<string, string>;
  friends: string[]; incoming: string[]; outgoing: string[]; blocked: string[]; reported: string[]; trust: TrustMap; privacy: Privacy;
  /** When each place last told us something about you, so older signals can fade. */ when: Record<string, number>;
  /** Every time you've been, for places you go back to. */ visits: Record<string, number[]>;
  duels: Preference[]; /** When each taste score was last set by hand. */ overrideAt: Partial<Record<Category, number>>;
  /** Visits they wrote about, by id. */ journal: Record<string, Entry>; lists: Collection[]; /** Challenges they've taken on, and when. */ challenges: Record<string, number>;
  /** Friends may see when they went places, ranked and saved things. Off until they choose. */ activity: boolean;
  /** A line or two about them. */ bio: string; /** Their profile picture: a small JPEG, as base64. */ photo: string; /** People who follow them. `friends` are the people they follow. */ followers: string[];
  /** Their photo and bio are from when the app promised only they could see them. They stay on this device until they say what to do. */ hold: boolean;
  /** Chosen extras, by id: a ring around their picture and a banner on their profile. */ ring: string; banner: string; /** The most friends their account has had, so an extra that opened stays open. */ mostFriends: number;
  trips: Trip[]; /** A day they're looking at but haven't saved. It stays on this device, and out of `trips` until they say so. */ draft: Trip | null; view: ViewChoice; flown: string[]; /** Swipe sounds. */ sound: boolean;
  /** Looking around as Sam. None of it belongs to a real person, so it never goes to an account. */
  sample: boolean;
  /** What this device and the account last agreed on. Kept with the data it describes, so two open tabs can't mix them up. */
  account: { owner: string; base: Synced | null; rev: number; /** The account's count of resets when this device last looked. */ resets?: number } | null;
};
type Actions = {
  set(p: Partial<Data>): void;
  swipe(id: string, s?: Swipe): void;
  checkIn(id: string): void;
  /** Takes back having been somewhere, with its visits and rank. Journal entries and tips are things they wrote, so those stay. */ uncheck(id: string): void;
  /** Went back to somewhere they'd been. */ revisit(id: string): void;
  /** Answered "which would you go back to?" */ prefer(win: string, lose: string): void;
  toggleWant(id: string): void;
  setTip(id: string, tip: string): void;
  setTrust(friend: string, c: Category, level?: TrustLevel): void;
  /** Adds or replaces a journal entry. Writing about a visit also counts it. */ saveEntry(e: Entry): void;
  removeEntry(id: string): void;
  /** Adds or replaces a list. */ saveList(l: Collection): void;
  removeList(id: string): void;
  /** Adds or replaces a saved plan. A draft with the same id stops being one. */ saveTrip(t: Trip): void;
  /** Changes a plan where it is: a draft stays a draft. */ editTrip(t: Trip): void;
  removeTrip(id: string): void;
  loadDemoAccount(): Promise<void>;
};
export const FIRST_HOME = 'new-york-ny:forest-hills';
export const blank: Data = {
  onboarded: false, name: '', homeHood: FIRST_HOME, favorites: [], least: [], swipes: {}, overrides: {}, checkins: [], wants: [], ranking: emptyRanking(), tips: {},
  friends: [], incoming: [], outgoing: [], blocked: [], reported: [], trust: {}, privacy: 'friends', when: {}, visits: {}, duels: [], overrideAt: {}, journal: {}, lists: [], challenges: {}, activity: false, bio: '', photo: '', followers: [], hold: false, ring: '', banner: '', mostFriends: 0, trips: [], draft: null, view: { view: 'locals' }, flown: [], sound: true, sample: false, account: null,
};
const has = (id: string) => FRIENDS.some((f) => f.id === id);
const DEMO_FRIENDS = { friends: ['u-bob', 'u-mei', 'u-priya', 'u-dante', 'u-ruth'].filter(has), incoming: ['u-theo'].filter(has), followers: ['u-bob', 'u-mei', 'u-dante', 'u-walt', 'u-ines'].filter(has) };

type Dated = Pick<Data, 'when' | 'overrideAt'>;
/** Dates whatever this change added or moved, so what we learn from it can fade with time. */
function stamp(d: Data, p: Partial<Data>, now = Date.now()): Partial<Dated> {
  if (p.when) return {}; // brings its own dates
  const n = { ...d, ...p }, ids = new Set<string>(), out: Partial<Dated> = {};
  for (const k of ['favorites', 'least', 'wants', 'checkins'] as const) if (p[k]) { const had = new Set(d[k]); n[k].forEach((id) => { if (!had.has(id)) ids.add(id); }); }
  if (p.ranking) ordered(p.ranking).forEach((id) => { if (bucketOf(p.ranking!, id) !== bucketOf(d.ranking, id)) ids.add(id); });
  if (p.swipes) Object.keys(p.swipes).forEach((id) => { if (p.swipes![id] !== d.swipes[id]) ids.add(id); });
  if (ids.size) out.when = { ...d.when, ...Object.fromEntries([...ids].map((id) => [id, now])) };
  if (p.overrides && !p.overrideAt) out.overrideAt = Object.fromEntries((Object.keys(p.overrides) as Category[]).map((c) => [c, p.overrides![c] === d.overrides[c] ? d.overrideAt[c] ?? now : now]));
  return out;
}

export const useStore = create<Data & Actions>()(persist((set) => ({
  ...blank,
  set: (p) => set((d) => ({ ...p, ...stamp(d, p) })),
  swipe: (id, s) => set((d) => { const swipes = { ...d.swipes }; if (s) swipes[id] = s; else delete swipes[id]; return { swipes, ...stamp(d, { swipes }) }; }),
  checkIn: (id) => set((d) => (d.checkins.includes(id) ? d : { checkins: [...d.checkins, id], wants: d.wants.filter((x) => x !== id), when: { ...d.when, [id]: Date.now() }, visits: { ...d.visits, [id]: [Date.now()] } })),
  uncheck: (id) => set((d) => {
    const { [id]: _, ...visits } = d.visits, { [id]: __, ...when } = d.when;
    return { checkins: d.checkins.filter((x) => x !== id), visits, when, ranking: remove(d.ranking, id), duels: d.duels.filter((x) => x.win !== id && x.lose !== id) };
  }),
  // Someone may have first been before visits were kept, so that one still counts as the first.
  revisit: (id) => set((d) => ({ visits: { ...d.visits, [id]: [...(d.visits[id] ?? [d.when[id] ?? Date.now()]), Date.now()] } })),
  prefer: (win, lose) => set((d) => {
    const duels = [...d.duels, { win, lose, at: Date.now() }], b = bucketOf(d.ranking, win), list = b ? d.ranking[b] : [];
    // Two of a category in the same pile, the wrong way round: the winner moves up to just above the other.
    if (!b || !list.includes(lose) || categoryOf(win) !== categoryOf(lose) || list.indexOf(win) < list.indexOf(lose)) return { duels };
    return { duels, ranking: { ...d.ranking, [b]: list.flatMap((x) => (x === win ? [] : x === lose ? [win, lose] : [x])) } };
  }),
  toggleWant: (id) => set((d) => ({ wants: d.wants.includes(id) ? d.wants.filter((x) => x !== id) : [id, ...d.wants], ...(!d.wants.includes(id) && { when: { ...d.when, [id]: Date.now() } }) })),
  setTip: (id, tip) => set((d) => { const tips = { ...d.tips }; if (tip) tips[id] = tip; else delete tips[id]; return { tips }; }),
  setTrust: (f, c, level) => set((d) => { const mine = { ...d.trust[f] }; if (level) mine[c] = level; else delete mine[c]; return { trust: { ...d.trust, [f]: mine } }; }),
  saveEntry: (e) => set((d) => {
    const journal = { ...d.journal, [e.id]: e }, been = d.checkins.includes(e.placeId), had = d.visits[e.placeId] ?? [] /* `when` may be the day they ranked it, so it isn't used as a visit */, day = (n: number) => new Date(n).toDateString();
    if (been && had.some((x) => day(x) === day(e.at))) return { journal };
    return { journal, visits: { ...d.visits, [e.placeId]: [...had, e.at].sort((a, b) => a - b) }, ...(!been && { checkins: [...d.checkins, e.placeId], wants: d.wants.filter((x) => x !== e.placeId), when: { ...d.when, [e.placeId]: e.at } }) };
  }),
  removeEntry: (id) => set((d) => { const journal = { ...d.journal }; delete journal[id]; return { journal }; }),
  saveList: (l) => set((d) => ({ lists: d.lists.some((x) => x.id === l.id) ? d.lists.map((x) => (x.id === l.id ? l : x)) : [l, ...d.lists] })),
  removeList: (id) => set((d) => ({ lists: d.lists.filter((x) => x.id !== id) })),
  saveTrip: (t) => set((d) => ({ trips: [t, ...d.trips.filter((x) => x.id !== t.id)], ...(d.draft?.id === t.id && { draft: null }) })),
  editTrip: (t) => set((d) => (d.draft?.id === t.id ? { draft: t } : { trips: [t, ...d.trips.filter((x) => x.id !== t.id)] })),
  removeTrip: (id) => set((d) => ({ trips: d.trips.filter((t) => t.id !== id) })),
  loadDemoAccount: async () => {
    await Promise.all([loadCity('new-york-ny'), loadCity('chicago-il')]);
    // Sam has mostly been to places friends have been too, so there's something to compare.
    const known = (h: string, n: number) => placesIn([h]).map((p) => ({ id: p.id, n: sampleRatings(p).filter((r) => DEMO_FRIENDS.friends.includes(r.userId)).length })).sort((a, b) => b.n - a.n).slice(0, n).map((x) => x.id);
    const local = known(FIRST_HOME, 6), rest = [...known('new-york-ny:astoria', 3), ...known('chicago-il:pilsen', 3)];
    const been = [...local, ...rest], parks = placesIn([FIRST_HOME]).filter((p) => p.category === 'parks' && !been.includes(p.id)).map((p) => p.id).slice(0, 2);
    // Dates a couple of weeks apart, so Sam reads like someone who has used this a while.
    const day = 864e5, when = Object.fromEntries([...been, ...parks].map((id, i) => [id, Date.now() - (i + 1) * 16 * day]));
    set({
      ...blank, ...DEMO_FRIENDS, when, visits: Object.fromEntries(Object.entries(when).map(([id, at]) => [id, [at]])), overrideAt: { museums: Date.now() - 200 * day }, onboarded: true, sample: true, name: 'Sam', bio: 'Forest Hills most days. Will cross town for a good bench.', checkins: [...been, ...parks], wants: firstWants([FIRST_HOME, 'new-york-ny:astoria', 'chicago-il:pilsen'].flatMap((h) => placesIn([h])), [...been, ...parks]),
      favorites: local.slice(0, 3), ranking: { great: been, fine: parks, no: [] },
      swipes: Object.fromEntries(placesIn([FIRST_HOME]).filter((p) => p.category === 'food' && !been.includes(p.id)).slice(0, 4).map((p) => [p.id, 'like' as const])),
      overrides: { museums: 30 }, trust: { 'u-bob': { food: 'medium' } },
    });
  },
}), { name: 'localist-v2' /* the old app name; changing it would drop saved data */, storage: createJSONStorage(() => storage),
  merge: (saved, now) => { const d = saved as Partial<Data> | undefined; return { ...now, ...d, ...(d && d.hold === undefined && !d.sample && (d.bio || d.photo) && { hold: true }) }; } }));
export { DEMO_FRIENDS };
/** Saves from before dates were kept start fading from now. Run once the saved data is in; it does nothing after the first time. */
export function stampUndated() {
  const d = useStore.getState(), now = Date.now();
  const ids = [...d.favorites, ...d.least, ...d.wants, ...d.checkins, ...ordered(d.ranking), ...Object.keys(d.swipes)].filter((id) => d.when[id] === undefined), set = (Object.keys(d.overrides) as Category[]).filter((c) => d.overrideAt[c] === undefined);
  if (ids.length || set.length) useStore.setState({ when: { ...d.when, ...Object.fromEntries(ids.map((id) => [id, now])) }, overrideAt: { ...d.overrideAt, ...Object.fromEntries(set.map((c) => [c, now])) } });
}

/**
 * Every city the saved data mentions. They load before the app opens, so screens can read places directly.
 * It covers everything `carryOver` looks at, since that lets go of places it can't find.
 * Until someone sets up, their home is only a placeholder. Counting it would ask for a city they never opened, which fails offline.
 */
export const citiesInUse = (d: Data) => [...new Set([...(d.onboarded ? [d.homeHood.split(':')[0]] : []), ...savedPlaces(d).map(cityOfPlace), ...d.trips.map((t) => t.cityId), ...(d.draft ? [d.draft.cityId] : [])])];

export function visitedIn(checkins: string[], hoodId: string) {
  const been = checkins.filter((c) => place(c)?.hoodId === hoodId).length, total = coreCount(hoodId) || hood(hoodId).count;
  return statusFor(Math.min(been, total), total);
}
/** A plan by id, saved or still a draft. */
export const useTrip = (id: string) => useStore((s) => (s.draft?.id === id ? s.draft : s.trips.find((t) => t.id === id)));
export const useStatus = (hoodId: string) => { const c = useStore((s) => s.checkins); return useMemo(() => visitedIn(c, hoodId), [c, hoodId]); };
/** Neighborhoods with at least one check-in, most complete first. */
export function useBeenHoods() {
  const c = useStore((s) => s.checkins);
  return useMemo(() => [...new Set(c.flatMap((id) => place(id)?.hoodId ?? []))].map((id) => ({ id, s: visitedIn(c, id) })).sort((a, b) => b.s.share - a.s.share), [c]);
}
/** Everything they've done that says something about their taste. */
function useSignals() {
  const favorites = useStore((s) => s.favorites), least = useStore((s) => s.least), swipes = useStore((s) => s.swipes), wants = useStore((s) => s.wants), checkins = useStore((s) => s.checkins);
  const ranking = useStore((s) => s.ranking), when = useStore((s) => s.when), visits = useStore((s) => s.visits), duels = useStore((s) => s.duels);
  return useMemo(() => signalsFrom({ favorites, least, swipes, wants, checkins, ranking, when, visits, duels }, place), [favorites, least, swipes, wants, checkins, ranking, when, visits, duels]);
}
/** The same answer outside a screen, for saving to the account. */
export const tasteOf = (d: History & Pick<Data, 'overrides' | 'overrideAt'>): Taste => learnTaste(signalsFrom(d, place), d.overrides, d.overrideAt);
export function useTaste(): Taste {
  const signals = useSignals(), overrides = useStore((s) => s.overrides), at = useStore((s) => s.overrideAt);
  return useMemo(() => learnTaste(signals, overrides, at), [signals, overrides, at]);
}
/** Which kinds of place they lean toward, -1 to 1. */
export function useKinds(): Record<string, number> { const signals = useSignals(); return useMemo(() => learnKinds(signals), [signals]); }
/** How much we have to go on, for saying how sure we are. */
export function useEvidence(): Evidence { const signals = useSignals(), overrides = useStore((s) => s.overrides); return useMemo(() => evidenceFrom(signals, overrides), [signals, overrides]); }
/** "Lately: more live shows, less shopping." Null when nothing has moved. */
export function useTasteTrend(): string | null {
  const signals = useSignals(), overrides = useStore((s) => s.overrides), at = useStore((s) => s.overrideAt);
  return useMemo(() => tasteTrend(signals, overrides, at), [signals, overrides, at]);
}
export function useWorld(): World {
  const name = useStore((s) => s.name), homeHood = useStore((s) => s.homeHood), ranking = useStore((s) => s.ranking), tips = useStore((s) => s.tips), checkins = useStore((s) => s.checkins);
  const friends = useStore((s) => s.friends), blocked = useStore((s) => s.blocked), privacy = useStore((s) => s.privacy);
  // A real account sees real people only. Everyone else is looking around with the sample ones.
  const real = useStore((s) => !!s.account), users = usePeople((s) => s.users), byPlace = usePeople((s) => s.byPlace), crowd = usePeople((s) => s.crowd);
  return useMemo(() => {
    const me: User = { id: 'me', name: name || 'You', username: 'you', homeHood, cityId: hood(homeHood).cityId, privacy, taste: {} as Taste, demo: false };
    const mine = new Map(ordered(ranking).map((placeId): [string, Rating] => [placeId, { userId: 'me', placeId, score: scoreOf(ranking, placeId, categoryOf)!, tip: tips[placeId] }]));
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
/** People who follow each other. Starting something together takes both, and so does counting as a friend. */
export function useMutuals(): string[] {
  const w = useWorld(), real = useStore((s) => !!s.account), followers = useStore((s) => s.followers);
  return useMemo(() => [...w.friendIds].filter((id) => !real || followers.includes(id)), [w, real, followers]);
}
export function useScoreInput(mode: Mode, swipes: Record<string, Swipe>, view?: ViewChoice, { company, party, cuisines }: { cuisines?: string[]; company?: Company; party?: ScoreInput['party'] } = {}): ScoreInput {
  const world = useWorld(), taste = useTaste(), kinds = useKinds(), trust = useStore((s) => s.trust), key = JSON.stringify(party ?? []);
  // By content, so a list written inline doesn't rescore the whole city on every render.
  const along = useMemo(() => { const x = JSON.parse(key) as NonNullable<ScoreInput['party']>; return x.length ? x : undefined; }, [key]);
  return useMemo(() => ({ world, taste, kinds, trust, swipes, mode, view, company, cuisines, party: along }), [world, taste, kinds, trust, swipes, mode, view, company, cuisines, along]);
}
/** What the rating views fall back to on screen: "Bob", "Friends", and so on. */
export function useViewLabel() {
  const v = useStore((s) => s.view), world = useWorld();
  return v.view === 'everyone' ? 'Everyone' : v.view === 'locals' ? 'Locals' : v.view === 'friends' ? 'Friends' : world.user(v.personId ?? '')?.name ?? 'One person';
}

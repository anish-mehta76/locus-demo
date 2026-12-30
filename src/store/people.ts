import { create } from 'zustand';
import { sampleUser } from '@/data/people';
import type { Shared as SharedGuide } from '@/logic/friend-guides';
import type { Crowd } from '@/logic/ratings';
import { CATEGORIES, type Rating, type Taste, type User } from '@/types';

/**
 * The real people behind a signed-in account. Kept in memory only and never saved to the device: it belongs to them,
 * and they may change who can see it. Sample people live in data/people.ts and never mix with these.
 */
type Theirs = { wants: string[]; guides: SharedGuide[]; ratings: Rating[] };
export type People = {
  /** Friends have answered at least once since the app opened. */ ready: boolean; failed: boolean;
  users: Record<string, User>; of: Record<string, Theirs>;
  /** Every rating we may see with a name on it, by place. */ byPlace: Map<string, Rating[]>;
  crowd: Record<string, Crowd>; tips: Record<string, Tip[]>;
};
type Tip = { userId: string; name: string; username: string; placeId: string; score: number; tip: string; local: boolean };
type Row = { id: string; username: string; name: string; seen?: boolean; homeHood?: string; privacy?: User['privacy']; taste?: Partial<Taste>; ratings?: [string, number][]; wants?: string[]; guides?: SharedGuide[] };
export type PeopleReply = { friends: Row[]; incoming: Row[]; outgoing: Row[]; trust: [string, string, string][]; blocked: string[]; reported: string[] };
export type CityReply = { scores: Record<string, [number | null, number, number, number]>; tips: Tip[] };

const none: People = { ready: false, failed: false, users: {}, of: {}, byPlace: new Map(), crowd: {}, tips: {} };
export const usePeople = create<People>()(() => none);
export const clearPeople = () => usePeople.setState(none, true);

const user = (r: Row): User => ({
  id: r.id, name: r.name || r.username, username: r.username, homeHood: r.homeHood ?? '', cityId: (r.homeHood ?? '').split(':')[0], demo: false,
  // "Can't see them" is all we're told, so treat it as private.
  privacy: r.seen ? r.privacy ?? 'friends' : 'me', taste: { ...(Object.fromEntries(CATEGORIES.map((c) => [c, 50])) as Taste), ...r.taste },
});
/** A friend's tip arrives with the city and their score with their profile, so join them up. */
function index(of: People['of'], tips: People['tips']) {
  const out = new Map<string, Rating[]>(), put = (r: Rating) => { const rows = out.get(r.placeId) ?? [], i = rows.findIndex((x) => x.userId === r.userId); out.set(r.placeId, i < 0 ? [...rows, r] : rows.map((x, k) => (k === i ? { ...x, ...r } : x))); };
  Object.values(of).forEach((x) => x.ratings.forEach(put));
  Object.values(tips).flat().forEach((t) => put({ userId: t.userId, placeId: t.placeId, score: t.score, tip: t.tip, local: t.local }));
  return out;
}
const strangers = (tips: People['tips']) => Object.fromEntries(Object.values(tips).flat().map((t) => [t.userId, user({ id: t.userId, name: t.name, username: t.username, seen: true, privacy: 'everyone' })]));
export function takePeople(r: PeopleReply) {
  const { tips } = usePeople.getState(), of = Object.fromEntries(r.friends.map((f): [string, Theirs] => [f.id, { wants: f.wants ?? [], guides: f.guides ?? [], ratings: (f.ratings ?? []).map(([placeId, score]) => ({ userId: f.id, placeId, score })) }]));
  usePeople.setState({ ready: true, failed: false, of, users: { ...strangers(tips), ...Object.fromEntries([...r.incoming, ...r.outgoing, ...r.friends].map((x) => [x.id, user(x)])) }, byPlace: index(of, tips) });
}
export function takeCity(cityId: string, r: CityReply) {
  usePeople.setState((s) => {
    const tips = { ...s.tips, [cityId]: r.tips }, here = (id: string) => id.split('~')[0] === cityId;
    return {
      tips, users: { ...strangers(tips), ...s.users }, byPlace: index(s.of, tips),
      crowd: { ...Object.fromEntries(Object.entries(s.crowd).filter(([id]) => !here(id))), ...Object.fromEntries(Object.entries(r.scores).map(([id, [l, ln, e, en]]) => [id, { locals: { avg: l ?? 0, count: ln }, everyone: { avg: e, count: en } }])) },
    };
  });
}
/** Anyone with a name and a face here: a real person if we know them, otherwise a sample one. */
export const usePerson = (id: string): User | undefined => usePeople((s) => s.users[id]) ?? sampleUser(id);

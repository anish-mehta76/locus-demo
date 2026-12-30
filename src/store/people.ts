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
  /** People you follow or who follow you, in full where we may. */ known: Row[]; follows: string[]; /** Anyone else whose page or name came up since the app opened. */ met: Record<string, Row>;
  /** Profile pictures, and which version each one is. */ faces: Record<string, { face: string; photo: string }>;
};
type Tip = { userId: string; name: string; username: string; placeId: string; score: number; tip: string; local: boolean };
/** As much as the database gave us about someone. Without `seen`, that's a name and maybe a picture. */
export type Row = { id: string; username: string; name: string; seen?: boolean; face?: string; homeHood?: string; privacy?: User['privacy']; bio?: string; ring?: string; banner?: string; followers?: number; following?: number; taste?: Partial<Taste>; ratings?: [string, number][]; wants?: string[]; guides?: SharedGuide[] };
/** `friends` are the people you follow. The name is from before following existed. */
export type PeopleReply = { friends: Row[]; followers?: Row[]; incoming: Row[]; outgoing: Row[]; trust: [string, string, string][]; blocked: string[]; reported: string[] };
export type CityReply = { scores: Record<string, [number | null, number, number, number]>; tips: Tip[] };

const none: People = { ready: false, failed: false, users: {}, of: {}, byPlace: new Map(), crowd: {}, tips: {}, known: [], follows: [], met: {}, faces: {} };
export const usePeople = create<People>()(() => none);
export const clearPeople = () => usePeople.setState(none, true);

const user = (r: Row): User => ({
  id: r.id, name: r.name || r.username, username: r.username, homeHood: r.homeHood ?? '', cityId: (r.homeHood ?? '').split(':')[0], demo: false,
  bio: r.bio || undefined, ring: r.ring, banner: r.banner, followers: r.followers, following: r.following, face: r.face,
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
const theirs = (f: Row): Theirs => ({ wants: f.wants ?? [], guides: f.guides ?? [], ratings: (f.ratings ?? []).map(([placeId, score]) => ({ userId: f.id, placeId, score })) });
/** Puts everything we've been told together. Only people you follow count toward the scores on a place. */
function gather(s: Pick<People, 'known' | 'follows' | 'met' | 'tips'>): Partial<People> {
  const full = Object.fromEntries(s.known.filter((r) => s.follows.includes(r.id)).map((r): [string, Theirs] => [r.id, theirs(r)]));
  return {
    known: s.known, follows: s.follows, met: s.met, byPlace: index(full, s.tips), of: { ...Object.fromEntries(Object.values(s.met).filter((r) => r.seen).map((r) => [r.id, theirs(r)])), ...full },
    users: { ...strangers(s.tips), ...Object.fromEntries([...Object.values(s.met), ...s.known].map((r) => [r.id, user(r.seen === undefined ? { ...r, ...s.met[r.id] } /* only a name here, so a page we've read says more */ : r)])) },
  };
}
export function takePeople(r: PeopleReply) {
  usePeople.setState((s) => {
    const followers = r.followers ?? [], known = [...new Map([...followers, ...r.incoming, ...r.outgoing, ...r.friends].map((x) => [x.id, x])).values()];
    return { ready: true, failed: false, ...gather({ tips: s.tips, met: s.met, known, follows: r.friends.map((f) => f.id) }) };
  });
}
/** One person's page, or null when it isn't open to you any more. */
export function takePerson(id: string, r: Row | null) {
  usePeople.setState((s) => {
    const met = { ...s.met }, following = s.follows.includes(id);
    if (r) met[id] = r; else delete met[id];
    // Someone who is only a name on your own lists gets the fuller answer too.
    return gather({ ...s, met, known: s.known.flatMap((k) => (k.id !== id ? [k] : r ? [r] : following ? [] : [k])) });
  });
}
/** Names off someone's list, so their pages can be opened. */
export const takeNames = (rows: Row[]) => usePeople.setState((s) => gather({ ...s, met: { ...Object.fromEntries(rows.map((r) => [r.id, r])), ...s.met } }));
export function takeCity(cityId: string, r: CityReply) {
  usePeople.setState((s) => {
    const tips = { ...s.tips, [cityId]: r.tips }, here = (id: string) => id.split('~')[0] === cityId;
    return {
      tips, ...gather({ ...s, tips }),
      crowd: { ...Object.fromEntries(Object.entries(s.crowd).filter(([id]) => !here(id))), ...Object.fromEntries(Object.entries(r.scores).map(([id, [l, ln, e, en]]) => [id, { locals: { avg: l ?? 0, count: ln }, everyone: { avg: e, count: en } }])) },
    };
  });
}
/** Their profile picture, once it's here and as long as it's still the one they have. */
export const useFace = (id: string): string => usePeople((s) => { const f = s.faces[id]; return f && f.face === s.users[id]?.face ? f.photo : ''; });
/** Anyone with a name and a face here: a real person if we know them, otherwise a sample one. */
export const usePerson = (id: string): User | undefined => usePeople((s) => s.users[id]) ?? sampleUser(id);

import { loadedCities, onCityLoaded } from '@/data';
import { call } from '@/data/account';
import { FRIENDS } from '@/data/people';
import type { Category, TrustLevel, TrustMap, User } from '@/types';
import { useStore } from '.';
import { takeCity, takeNames, takePeople, takePerson, usePeople, type CityReply, type PeopleReply, type Row } from './people';

/** Everything you can do with other people. With an account it happens in the database; in the demo, to the sample friends on this device. */
const real = () => !!useStore.getState().account, owner = () => useStore.getState().account?.owner;

async function loadCrowd(cityId: string) {
  const who = owner();
  if (!who || cityId === 'shanghai') return; // made-up places are never in the database
  const r = await call<CityReply>('city_ratings', { in_city: cityId });
  if (owner() === who) takeCity(cityId, r); // they may have signed out while we waited
}
/** Fetches the pictures that are new or have changed. A letter stands in until then, so a failure is nothing to report. */
async function loadFaces() {
  const who = owner(), { users, faces } = usePeople.getState(), need = Object.values(users).filter((u) => u.face && faces[u.id]?.face !== u.face).map((u) => u.id);
  for (let i = 0; i < need.length && owner() === who; i += 30) {
    const got = await call<{ id: string; face: string; photo: string }[]>('get_faces', { ids: need.slice(i, i + 30) });
    if (owner() === who) usePeople.setState((s) => ({ faces: { ...s.faces, ...Object.fromEntries(got.map(({ id, face, photo }) => [id, { face, photo }])) } }));
  }
}
const facesSoon = () => void loadFaces().catch(() => undefined);
/** Reads one real person's page again. False when it isn't open to you. */
export async function openPerson(id: string) {
  const who = owner(), r = await call<Row | null>('person_page', { who: id });
  if (owner() !== who) return false;
  takePerson(id, r); facesSoon();
  return !!r;
}
export type TheirPeople = { /** The ones you could open yourself. */ ids: string[]; others: number };
export async function peopleOf(id: string, side: 'followers' | 'following'): Promise<TheirPeople> {
  const who = owner(), r = await call<{ people: Row[]; others: number }>('people_of', { who: id, side });
  if (owner() === who) { takeNames(r.people.filter((p) => p.id !== who)); facesSoon(); }
  return { ids: r.people.map((p) => p.id), others: r.others };
}
export async function refreshPeople() {
  const who = owner();
  if (!who) return;
  try {
    const r = await call<PeopleReply>('my_people');
    if (owner() !== who) return;
    takePeople(r); facesSoon();
    const trust: TrustMap = {};
    for (const [id, c, level] of r.trust) trust[id] = { ...trust[id], [c]: level as TrustLevel };
    const ids = (x: { id: string }[]) => x.map((p) => p.id);
    useStore.getState().set({ friends: ids(r.friends), followers: ids(r.followers ?? []), incoming: ids(r.incoming), outgoing: ids(r.outgoing), blocked: r.blocked, reported: r.reported, trust });
    await Promise.all(loadedCities().map((d) => loadCrowd(d.city.id)));
  } catch (e) { usePeople.setState({ failed: true }); throw e; }
}
onCityLoaded((id) => { if (usePeople.getState().ready) void loadCrowd(id).catch(() => undefined); });

const store = () => useStore.getState(), without = (list: string[], id: string) => list.filter((x) => x !== id);
/** Do it in the database, then read back what's true now. */
async function act(fn: string, args?: object) { const done = await call<boolean | null>(fn, args); await refreshPeople(); return done; }

/** `following` is new, `friends` means you already did. */
export type Asked = 'following' | 'asked' | 'friends' | 'waiting' | 'self' | 'nobody' | 'many';
const news = async (r: Asked) => { if (r === 'asked' || r === 'following') await refreshPeople(); return r; };
export async function askFriend(username: string): Promise<Asked> {
  const wanted = username.trim().toLowerCase().replace(/^@/, '');
  if (real()) return news(await call<Asked>('follow_name', { wanted }));
  const u = FRIENDS.find((x) => x.username === wanted);
  return u ? follow(u) : 'nobody';
}
/** At once if everyone may see them, otherwise once they say yes. */
export async function follow(u: User): Promise<Asked> {
  if (real()) return news(await call<Asked>('follow_person', { who: u.id }));
  const s = store();
  if (s.friends.includes(u.id)) return 'friends';
  if (s.outgoing.includes(u.id)) return 'waiting';
  s.set(u.privacy === 'everyone' ? { friends: [...s.friends, u.id] } : { outgoing: [...s.outgoing, u.id] });
  return u.privacy === 'everyone' ? 'following' : 'asked';
}
/** Lets someone follow you, or doesn't. It doesn't make you follow them. */
export async function answerFriend(id: string, yes: boolean) {
  if (real()) return act('answer_friend', { who: id, yes });
  store().set({ incoming: without(store().incoming, id), ...(yes && { followers: [...new Set([...store().followers, id])] }) });
}
/** Also takes back a request. */
export async function unfollow(id: string) {
  if (real()) return act('unfollow', { who: id });
  store().set({ friends: without(store().friends, id), outgoing: without(store().outgoing, id), trust: { ...store().trust, [id]: {} } });
}
export async function removeFollower(id: string) {
  if (real()) return act('remove_follower', { who: id });
  store().set({ followers: without(store().followers, id) });
}
export async function blockPerson(id: string) {
  if (real()) return act('block_person', { who: id });
  store().set({ blocked: [...store().blocked, id], followers: without(store().followers, id) });
}
export async function unblockEveryone() {
  if (real()) return act('unblock_everyone');
  store().set({ blocked: [] });
}
export async function trustFriend(id: string, c: Category, level?: TrustLevel) {
  store().setTrust(id, c, level); // shows at once
  if (!real()) return;
  try { if (!(await call<boolean>('set_trust', { who: id, on_category: c, how: level ?? null }))) throw new Error('not friends'); } catch (e) { void refreshPeople().catch(() => undefined); throw e; }
}
export async function reportTip(id: string, placeId: string) {
  if (real()) await call('report_tip', { who: id, place: placeId });
  store().set({ reported: [...store().reported, `${id}|${placeId}`] });
}

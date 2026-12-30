import { loadedCities, onCityLoaded } from '@/data';
import { call } from '@/data/account';
import { FRIENDS } from '@/data/people';
import type { Category, TrustLevel, TrustMap, User } from '@/types';
import { useStore } from '.';
import { takeCity, takePeople, usePeople, type CityReply, type PeopleReply } from './people';

/** Everything you can do with other people. With an account it happens in the database; in the demo, to the sample friends on this device. */
const real = () => !!useStore.getState().account, owner = () => useStore.getState().account?.owner;

async function loadCrowd(cityId: string) {
  const who = owner();
  if (!who || cityId === 'shanghai') return; // made-up places are never in the database
  const r = await call<CityReply>('city_ratings', { in_city: cityId });
  if (owner() === who) takeCity(cityId, r); // they may have signed out while we waited
}
export async function refreshPeople() {
  const who = owner();
  if (!who) return;
  try {
    const r = await call<PeopleReply>('my_people');
    if (owner() !== who) return;
    takePeople(r);
    const trust: TrustMap = {};
    for (const [id, c, level] of r.trust) trust[id] = { ...trust[id], [c]: level as TrustLevel };
    const ids = (x: { id: string }[]) => x.map((p) => p.id);
    useStore.getState().set({ friends: ids(r.friends), incoming: ids(r.incoming), outgoing: ids(r.outgoing), blocked: r.blocked, reported: r.reported, trust });
    await Promise.all(loadedCities().map((d) => loadCrowd(d.city.id)));
  } catch (e) { usePeople.setState({ failed: true }); throw e; }
}
onCityLoaded((id) => { if (usePeople.getState().ready) void loadCrowd(id).catch(() => undefined); });

const store = () => useStore.getState(), without = (list: string[], id: string) => list.filter((x) => x !== id);
/** Do it in the database, then read back what's true now. */
async function act(fn: string, args?: object) { const done = await call<boolean | null>(fn, args); await refreshPeople(); return done; }

export type Asked = 'asked' | 'accepted' | 'friends' | 'waiting' | 'incoming' | 'self' | 'nobody' | 'many';
export async function askFriend(username: string): Promise<Asked> {
  const wanted = username.trim().toLowerCase().replace(/^@/, ''), s = store();
  if (real()) { const r = await call<Asked>('ask_friend', { wanted }); if (r === 'asked' || r === 'accepted') await refreshPeople(); return r; }
  const u = FRIENDS.find((x) => x.username === wanted);
  if (!u) return 'nobody';
  if (s.friends.includes(u.id)) return 'friends';
  if (s.incoming.includes(u.id)) return 'incoming';
  if (s.outgoing.includes(u.id)) return 'waiting';
  s.set({ outgoing: [...s.outgoing, u.id] });
  return 'asked';
}
export async function answerFriend(id: string, yes: boolean) {
  if (real()) return act('answer_friend', { who: id, yes });
  store().set({ incoming: without(store().incoming, id), ...(yes && { friends: [...new Set([...store().friends, id])], followers: [...new Set([...store().followers, id])] }) });
}
/** Follow a sample person: at once if everyone may see them, otherwise once they say yes. Real people are asked by username. */
export async function follow(u: User) {
  if (real()) return void (await askFriend(u.username));
  const s = store();
  if (s.friends.includes(u.id) || s.outgoing.includes(u.id)) return;
  s.set(u.privacy === 'everyone' ? { friends: [...s.friends, u.id] } : { outgoing: [...s.outgoing, u.id] });
}
export async function dropFriend(id: string) {
  if (real()) return act('drop_friend', { who: id });
  store().set({ friends: without(store().friends, id), outgoing: without(store().outgoing, id), trust: { ...store().trust, [id]: {} } });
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

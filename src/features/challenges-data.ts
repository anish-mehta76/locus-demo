import { useIsFocused } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { CITIES, hood, hoodsOf, place, placesIn, useCity } from '@/data';
import { sampleBeen, sampleWants } from '@/data/people';
import { choiceName, factsFrom, friendsWith, isNews, marked, nearestFirst, picksOf, progressOf, readChallenges, spotFor, suggest, visibleFriends, wouldCount, type Around, type Challenge, type Friend, type Progress } from '@/logic/challenges';
import { km } from '@/logic/geo';
import { placeScore } from '@/logic/score';
import { useScoreInput, useStore } from '@/store';
import { usePeople } from '@/store/people';
import type { Place, User } from '@/types';
import { cheer } from '@/ui/motion';

const NONE = {}, NOBODY: Friend[] = [], known = new Set(CITIES.map((c) => c.id)), knownCity = (id: string) => known.has(id);
const boroughOf = (id: string) => hood(id).borough, inHood = (id: string) => placesIn([id]);
/** Picking a sample friend's places means sorting the whole city, and the answer never changes. */
const samples = new WeakMap<Place[], Map<string, Pick<Friend, 'been' | 'wants'>>>();
function sample(u: User, places: Place[]) {
  const all = samples.get(places) ?? new Map<string, Pick<Friend, 'been' | 'wants'>>(), have = all.get(u.id) ?? { been: sampleBeen(u, places).map((r) => ({ id: r.placeId, score: r.score })), wants: sampleWants(u, places) };
  samples.set(places, all.set(u.id, have));
  return have;
}
export type Mine = { c: Challenge; pr: Progress; name: string };
/** Someone's challenges and how far along they are. `social` also reads friends' places, which only the full page needs unless a challenge is about them. */
export function useChallenges(social = false) {
  const saved = useStore((s) => s.challenges), visits = useStore((s) => s.visits), checkins = useStore((s) => s.checkins), ranking = useStore((s) => s.ranking), favorites = useStore((s) => s.favorites);
  const homeHood = useStore((s) => s.homeHood), real = useStore((s) => !!s.account), of = usePeople((s) => s.of), peopleReady = usePeople((s) => s.ready), peopleFailed = usePeople((s) => s.failed);
  const { data, failed, retry } = useCity(homeHood.split(':')[0]), input = useScoreInput('mix', NONE), w = input.world;
  const taken = useMemo(() => readChallenges(saved, knownCity), [saved]);
  const withFriends = social || taken.some((c) => c.def.picks && c.mark.n < c.def.goal);
  const friends = useMemo(() => (!data || !withFriends ? NOBODY : visibleFriends(w, (u) => (u.demo ? sample(u, data.places) : { been: (of[u.id]?.ratings ?? []).map((r) => ({ id: r.placeId, score: r.score })), wants: of[u.id]?.wants ?? [] }))), [w, of, data, withFriends]);
  // Read again once the city is in, since that's when places can be looked up.
  const facts = useMemo(() => factsFrom({ visits, checkins, ranking, favorites }, picksOf(friends), (id) => (data ? place(id) : undefined), boroughOf, homeHood), [visits, checkins, ranking, favorites, friends, data, homeHood]);
  const around = useMemo((): Around => { const home = hood(homeHood); return { home, hoods: nearestFirst(home, data?.hoods ?? []), placesIn: inHood, place }; }, [homeHood, data]);
  const rows = useMemo(() => taken.map((c): Mine => ({ c, pr: progressOf(c, facts), name: choiceName(c, hood, hoodsOf(c.key.split(':')[0])) })), [taken, facts]);
  return { rows, taken, friends, facts, around, input, real, ready: !!data, failed, retry, people: !real || peopleReady ? 'ready' as const : peopleFailed ? 'failed' as const : 'wait' as const };
}
export type Board = ReturnType<typeof useChallenges>;

/** What to do next for one challenge: a few places near home, anywhere still to be ranked, and friends who could help. */
export function useNext(b: Board, m: Mine | undefined, most = 3) {
  const { facts, around, input, friends } = b, { data, failed, retry } = useCity(m?.c.def.choice === 'area' || m?.c.def.choice === 'borough' ? m.c.key.split(':')[0] : around.home.cityId);
  // An area they took on before moving is suggested from around there, not from around their new home.
  const at = useMemo((): Around => (data && data.city.id !== around.home.cityId ? { ...around, home: data.hoods.find((h) => h.id === m?.c.key) ?? data.hoods[0], hoods: data.hoods } : around), [data, around, m]);
  const next = useMemo(() => {
    if (!m || m.pr.done || !data) return { places: [] as Place[], friends: [], spot: undefined };
    const spot = spotFor(m.c, m.pr, facts, at), count = wouldCount(m.c, m.pr, facts, spot), near = (p: Place) => (km(at.home, p) <= 60 ? count(p) : null);
    return { places: suggest(m.c, m.pr, facts, at, (p) => placeScore(input, p), most), friends: friendsWith(friends, near, place), spot };
  }, [m, data, facts, at, input, friends, most]);
  return { ...next, ready: !!data, failed, retry };
}

/** Seen unfinished since the app opened, so finishing it now is news. */
const going = new Set<string>();
/** Keeps how far they got, and gives back what they've just finished, once. Only the screen in front says so. */
export function useFinishes(b: Board) {
  const front = useIsFocused(), { rows, ready } = b, [won, setWon] = useState<Mine[]>([]);
  useEffect(() => {
    if (!ready) return;
    const news: Mine[] = [], before = useStore.getState().challenges;
    let next = before;
    for (const m of rows) {
      const { c, pr } = m, tag = `${c.id}@${c.start}`;
      if (!pr.done) going.add(tag);
      if (pr.n <= c.mark.n || (pr.done && !front)) continue;
      const now = marked(next, c, pr.n, pr.at);
      if (now === next) continue;
      next = now;
      if (pr.done && isNews(pr.at, going.has(tag), Date.now())) news.push(m);
    }
    if (next !== before) useStore.getState().set({ challenges: next });
    if (news.length) { cheer(); setWon((x) => [...x, ...news]); }
  }, [rows, ready, front]);
  return { won: won[0], close: () => setWon((x) => x.slice(1)) };
}

import type { Data, Trip } from '@/store';
import { answer, bucketOf, isSettled, settle, startDuel, type Bucket, type CategoryOf, type Ranking } from './ranking';

/** One tap instead of a run of questions: it lands in the middle of its pile, and comparing it properly later can still move it. */
export function quickRank(r: Ranking, id: string, bucket: Bucket, categoryOf: CategoryOf): Ranking {
  if (bucketOf(r, id) === bucket) return r;
  const duel = startDuel(r, id, bucket, categoryOf);
  return settle(r, isSettled(duel) ? duel : answer(duel, 'same'));
}
type Saved = Pick<Data, 'ranking' | 'checkins' | 'visits' | 'wants' | 'when' | 'trips'>;
/** What changes when someone says how a stop was, or that they never got there. The visit is dated the day they went, not the day they said so. */
export function sayHow(d: Saved, trip: Trip, id: string, how: Bucket | 'missed', at: number, categoryOf: CategoryOf): Partial<Saved> {
  const trips = d.trips.map((t) => (t.id === trip.id ? { ...t, after: { ...t.after, [id]: how === 'missed' ? 'missed' as const : 'went' as const } } : t));
  if (how === 'missed') return { trips };
  const had = d.visits[id] ?? [], day = (n: number) => new Date(n).toDateString(), been = d.checkins.includes(id);
  return {
    trips, ranking: quickRank(d.ranking, id, how, categoryOf), wants: d.wants.filter((x) => x !== id), checkins: been ? d.checkins : [...d.checkins, id],
    visits: had.some((x) => day(x) === day(at)) ? d.visits : { ...d.visits, [id]: [...had, at].sort((a, b) => a - b) }, when: { ...d.when, [id]: at },
  };
}

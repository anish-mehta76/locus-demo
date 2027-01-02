import type { Listed, Show } from '../../supabase/functions/events/events';
import type { Live } from '../../supabase/functions/google-details/details';
import { EVENTS, supabase } from './account';

/** `sample` marks the made-up answers the local demo gives when it has no Google key. */
export type Answer = Live & { sample?: boolean };
/** Google's terms don't allow keeping what comes back, so ask each time and never save it. */
export async function liveDetails(placeId: string): Promise<Answer> {
  const { data, error } = await supabase!.functions.invoke('google-details', { body: { placeId } });
  if (error) throw error;
  return data as Answer;
}

/** Recent answers, by city and date, for as long as the app is open. Nothing is written to the device. */
const shown = new Map<string, { at: number; got: Promise<Evening> }>();
export type Evening = { shows: Show[]; /** It didn't answer, so a missing show isn't mistaken for no show. */ failed: boolean };
const FRESH = 15 * 60000, RETRY = 60000, PATIENCE = 7000, QUIET: Evening = { shows: [], failed: false };
/** Concerts and shows near a city on a date. Never throws. Nothing is asked when it's switched off or nobody is signed in, and only the city and date are sent. */
export function eventsOn(city: string, day: string): Promise<Evening> {
  if (!EVENTS) return Promise.resolve(QUIET);
  const key = `${city}|${day}`, have = shown.get(key);
  if (have && Date.now() - have.at < FRESH) return have.got;
  const ask = async (): Promise<Evening> => {
    if (!(await supabase!.auth.getSession()).data.session) { shown.delete(key); return QUIET; }
    const { data, error } = await supabase!.functions.invoke('events', { body: { city, day } }), a = data as Listed | null;
    if (error || !a) throw Error('No answer');
    if (a.status === 'limit') throw Error('Used up for today');
    return a.status === 'ok' ? { shows: a.shows, failed: false } : QUIET;
  };
  let late: ReturnType<typeof setTimeout>;
  const got = Promise.race([ask(), new Promise<never>((_, no) => { late = setTimeout(() => no(Error('Too slow')), PATIENCE); })]).catch((): Evening => {
    const mine = shown.get(key);
    if (mine) mine.at = Date.now() - FRESH + RETRY; // worth another go soon
    return { shows: [], failed: true };
  }).finally(() => clearTimeout(late));
  shown.delete(key); shown.set(key, { at: Date.now(), got });
  if (shown.size > 40) shown.delete(shown.keys().next().value!);
  return got;
}

import { ARC } from '@/config/arc';
import type { Company, Place } from '@/types';
import { clock, isComfortable, isMeal, isMemorable, isUnexpected, type DayOptions, type Plan, type Stop } from './itinerary';
import { reasonFor, type ScoreInput } from './score';

/** What a stop does for the day. Worked out from where it sits now, so moving stops around never leaves a false claim behind. Used to introduce the day, not shown on stops. */
export type Role = 'open' | 'explore' | 'finish' | 'meal' | 'icon' | 'along';
export type Why = { role: Role; why: string };

const end = (s: string) => (/[.!?]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`);
const list = (s: string[]) => (s.length < 2 ? s.join('') : `${s.slice(0, -1).join(', ')} and ${s[s.length - 1]}`);

function roles(places: Place[], stops: Stop[], surprise = false): Role[] {
  const last = places.length - 1, shaped = places.length >= ARC.minStops;
  return places.map((p, i) => {
    const s = stops[i];
    if (!i && isComfortable(p, s.arrive)) return 'open';
    if (shaped && i === last && isMemorable(p, s)) return 'finish';
    if (s.meal) return 'meal';
    if (surprise && i && i < last && isUnexpected(p)) return 'explore';
    return p.fame === 3 ? 'icon' : 'along';
  });
}
/** Reasons to go that are about the place or the person, best first. */
function tastes(p: Place, score?: ScoreInput) {
  const out = [score && reasonFor(score, p), p.more?.highlights?.[0] && `Don’t miss: ${p.more.highlights[0]}`, p.blurb, p.fame === 2 ? 'Well known around here' : p.more?.tip];
  return [...new Set(out.filter((x): x is string => !!x).map(end))];
}
/** True things about where this stop falls in the day, most telling first. */
function facts(places: Place[], stops: Stop[], i: number, o: DayOptions) {
  const s = stops[i], before = places[i - 1], next = places[i + 1], out: string[] = [], go = s.travelFromPrev;
  const how = o.travel === 'walk' ? ' on foot' : o.travel === 'car' ? ' by car' : '';
  if (s.resume) return [go ? `It’s about ${go} min off the route of ${before.name}.` : `It’s right on the route of ${before.name}.`];
  if (s.meal) out.push(`That puts ${s.meal} at around ${clock(s.arrive)}.`);
  if (before) out.push(go <= 10 ? `It’s about ${go} min${how} from ${before.name}.` : `It’s the longer way over from ${before.name}, about ${go} min${how}.`);
  if (next && !stops[i + 1].resume && stops[i + 1].travelFromPrev <= 10) out.push(`${next.name} is only ${stops[i + 1].travelFromPrev} min on from here.`);
  if (!i) out.push(next ? `You’d be here from ${clock(s.arrive)}, before ${next.name}.` : `You’d be here from ${clock(s.arrive)}.`);
  if (!next && i) out.push(`Nothing is planned after ${clock(s.leave)}, so there’s no rush.`);
  if (isMeal(places[i - 1] ?? places[i]) && before && !s.meal) out.push(`A change of pace after eating at ${before.name}.`);
  out.push(`You’d get here around ${clock(s.arrive)}.`);
  return out;
}
/** One reason for every stop, in order. Reasons never repeat the one just before when there's anything else to say. */
export function whyStops(plan: Pick<Plan, 'stops'>, placeOf: (id: string) => Place | undefined, o: DayOptions, score?: ScoreInput): Why[] {
  const kept = plan.stops.flatMap((s) => { const p = placeOf(s.placeId); return p ? [{ s, p }] : []; }), places = kept.map((k) => k.p), stops = kept.map((k) => k.s);
  const used = new Map<string, number>();
  let lastShape = -1;
  // "It's 5 min from X" on every line reads like a timetable, so the kind of fact changes from stop to stop.
  const shapeOf = (f: string) => (/^It’s (about|the longer)/.test(f) ? 0 : / min on from here/.test(f) ? 1 : /^That puts/.test(f) ? 2 : /^Nothing/.test(f) ? 3 : 4);
  return roles(places, stops, o.surprise).map((role, i) => {
    const t = tastes(places[i], score), reason = t.find((x) => !used.has(x)) ?? [...t].sort((a, b) => used.get(a)! - used.get(b)!)[0];
    if (reason) used.set(reason, i);
    const f = facts(places, stops, i, o), fact = f.find((x) => shapeOf(x) !== lastShape) ?? f[0];
    lastShape = shapeOf(fact);
    return { role, why: [reason, fact].filter(Boolean).join(' ') };
  });
}
const FOR: Record<Company, string> = { solo: 'for a day on your own', date: 'for two', group: 'with a group in mind', easy: 'with room to slow down' };
/** The day in a sentence or two: how it starts, what's in the middle, how it ends, and how far apart things are. */
export function dayIntro(plan: Pick<Plan, 'stops'>, placeOf: (id: string) => Place | undefined, o: DayOptions): string {
  const why = whyStops(plan, placeOf, o), places = plan.stops.flatMap((s) => placeOf(s.placeId) ?? []);
  if (!places.length) return '';
  const at = (r: Role) => { const i = why.findIndex((w) => w.role === r); return i < 0 ? '' : places[i].name; };
  const open = at('open'), middle = at('explore'), finish = at('finish'), icon = at('icon');
  const parts = [open && `an easy start at ${open}`, middle ? `a detour to ${middle}` : icon && `time for ${icon}`, finish && `${finish} to finish`].filter((x): x is string => !!x);
  const first = parts.length ? list(parts) : places.length === 1 ? `one stop, ${places[0].name}` : `${places.length} stops, from ${places[0].name} to ${places[places.length - 1].name}`;
  const longest = Math.max(0, ...plan.stops.slice(1).map((s) => s.travelFromPrev));
  const hops = places.length < 2 ? '' : longest <= 10 ? ` No hop is longer than ${longest} min.` : ` The longest hop is about ${longest} min.`;
  return `${first[0].toUpperCase()}${first.slice(1)}${o.company ? `, planned ${FOR[o.company]}` : ''}.${hops}`;
}

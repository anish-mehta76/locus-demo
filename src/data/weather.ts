import { useEffect, useState } from 'react';
import { RAIN } from '@/config/rules';
import type { Chances } from '@/logic/rain';
import { addDays } from '@/logic/plan-start';
import { city, isUS } from '.';

/** The National Weather Service: free, no key, the US only, and about six days of hours. It's asked about the middle of the city, never about where someone is. */
const API = 'https://api.weather.gov', HOUR = 36e5;
type Hour = { startTime: string; probabilityOfPrecipitation?: { value: number | null } };
/** Chances by hour from midnight on `date`, into the next morning. Null when the forecast doesn't cover the day. The times come with the city's own clock in them. */
export function readHours(hours: unknown, date: string): Chances | null {
  if (!Array.isArray(hours)) return null;
  const next = addDays(date, 1), out: Chances = [];
  let here = 0;
  for (const h of hours as Hour[]) {
    const m = /^(\d{4}-\d\d-\d\d)T(\d\d)/.exec(h?.startTime ?? ''), pct = h?.probabilityOfPrecipitation?.value;
    if (!m || (m[1] !== date && m[1] !== next)) continue;
    if (m[1] === date) here++;
    out[Number(m[2]) + (m[1] === next ? 24 : 0)] = typeof pct === 'number' ? pct : 0;
  }
  return here ? Array.from({ length: 30 }, (_, i) => out[i] ?? 0) : null;
}
const kept = new Map<string, { at: number; hours: Promise<unknown> }>();
async function ask(url: string) {
  const r = await fetch(url, { headers: { Accept: 'application/geo+json' } });
  if (!r.ok) throw new Error(`The forecast said ${r.status}`);
  return (await r.json()).properties;
}
function hoursFor(cityId: string): Promise<unknown> {
  const have = kept.get(cityId);
  if (have && Date.now() - have.at < HOUR) return have.hours;
  const c = city(cityId), hours = (async () => {
    const at = await ask(`${API}/points/${+c.lat.toFixed(3)},${+c.lng.toFixed(3)}`), url = String(at.forecastHourly);
    if (!url.startsWith(`${API}/`)) throw new Error('No forecast here');
    return (await ask(url)).periods;
  })();
  kept.set(cityId, { at: Date.now(), hours });
  hours.catch(() => kept.delete(cityId)); // ask again next time
  return hours;
}
/** The forecast for a day close enough to have one. Nothing while it loads or if it can't be had: a day without it is still a day. */
export function useRain(cityId: string, date: string | undefined, today: string): Chances | null {
  const [got, setGot] = useState<{ key: string; chances: Chances | null } | null>(null), key = `${cityId} ${date}`;
  const want = !!date && date >= today && date < addDays(today, RAIN.daysAhead) && isUS(city(cityId));
  useEffect(() => {
    if (!want) return;
    let on = true;
    hoursFor(cityId).then((h) => { if (on) setGot({ key, chances: readHours(h, date!) }); }, () => {});
    return () => { on = false; };
  }, [want, key, cityId, date]);
  return want && got?.key === key ? got.chances : null;
}

import { dropArrival, readArrival, takeArrival, useArrival } from './arrivals';
import { dropInvite, readInvite, takeInvite, useInvite } from './invite';

/**
 * Takes the invite someone signed up from across to wherever they confirm their email, which is often a new tab or another browser.
 * An invite is written the way it is after the # of its link, like "#friend=ana_t", and is checked like any other link each time it's read.
 * Bringing one back only opens its page again. Nobody is followed and nothing is joined until they tap.
 */
const whole = (x: unknown): x is string => typeof x === 'string' && !!(readInvite(x) ?? readArrival(x));
export const readLinks = (x: unknown): string[] => (Array.isArray(x) ? x.filter(whole).slice(0, 2) : []);
/** What's open in this tab. */
export function openLinks(): string[] {
  const { from } = useInvite.getState(), { at } = useArrival.getState();
  return [...(from ? [`#friend=${from}`] : []), ...(at ? [`#${at.to}=${at.code}`] : [])];
}
/** The page a confirmation email opens, with the invites after a ?. The # is taken: that's where Supabase puts the way in. */
export const pageWith = (page: string, links: string[]) => (links.length ? `${page}?${links.map((x) => x.slice(1)).join('&')}` : page);
export const linksIn = (search: string): string[] => readLinks([...new URLSearchParams(search)].map(([k, v]) => `#${k}=${v}`));

// Which of this tab's invites came back this way, so signing out can clear them. One opened from its own link stays, as it always has.
const KEY = 'locus-carried', tab = () => (globalThis as { sessionStorage?: Storage }).sessionStorage;
let memory: string[] = [];
const carried = () => { try { return readLinks(JSON.parse(tab()?.getItem(KEY) ?? 'null') ?? memory); } catch { return memory; } };
const mark = (links: string[]) => { memory = links; try { if (links.length) tab()?.setItem(KEY, JSON.stringify(links)); else tab()?.removeItem(KEY); } catch { /* storage is off: memory will do */ } };
/** Opens them again, unless this tab has since been given a newer one. */
export function bringBack(links: string[]) {
  for (const x of readLinks(links)) {
    const from = readInvite(x), at = readArrival(x);
    if (from && !useInvite.getState().from) { takeInvite(from); mark([...carried(), x]); }
    if (at && !useArrival.getState().at) { takeArrival(at); mark([...carried(), x]); }
  }
}
/** Closes these if they're open here, or the ones that were brought back. */
export function letGo(links = carried()) {
  const open = openLinks().filter((x) => links.includes(x));
  if (open.some((x) => readInvite(x))) dropInvite();
  if (open.some((x) => readArrival(x))) dropArrival();
  mark(carried().filter((x) => !links.includes(x)));
}

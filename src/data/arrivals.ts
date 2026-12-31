import { create } from 'zustand';
import { BRAND } from '@/config/brand';
import { openedWith, sitePage } from './opened';

/** A link into something people do together: deciding where to go, or a shared list. It carries a code and nothing else. */
export type Arrival = { to: 'decide' | 'list'; code: string };
const SHAPE = /^#(decide|list)=([a-z0-9]{10,32})$/;
export function readArrival(hash: string): Arrival | null {
  const m = SHAPE.exec(hash);
  return m ? { to: m[1] as Arrival['to'], code: m[2] } : null;
}
/** Goes through the same small page as friend invites, so a chat app's preview says "Join me on Locus". */
export const arrivalUrl = ({ to, code }: Arrival) => { const site = sitePage(); return `${site}${site === BRAND.site ? 'join/' : ''}#${to}=${code}`; };
// Kept for this tab, so making an account on the way in doesn't lose it.
const KEY = 'locus-arrival', tab = () => (globalThis as { sessionStorage?: Storage }).sessionStorage;
const kept = () => { try { return readArrival(tab()?.getItem(KEY) ?? ''); } catch { return null; } };
const keep = (a: Arrival | null) => { try { if (a) tab()?.setItem(KEY, `#${a.to}=${a.code}`); else tab()?.removeItem(KEY); } catch { /* storage is off: it lasts until a reload */ } };
const opened = openedWith(readArrival);
if (opened) keep(opened);
export const useArrival = create<{ at: Arrival | null }>()(() => ({ at: opened ?? kept() }));
export const takeArrival = (at: Arrival) => { keep(at); useArrival.setState({ at }); };
export const dropArrival = () => { keep(null); useArrival.setState({ at: null }); };

import { BRAND } from '@/config/brand';

type Web = { location?: { hash: string; origin: string; pathname: string; hostname: string; reload(): void }; addEventListener?: (type: string, run: () => void) => void; history?: { replaceState(a: unknown, b: string, c?: string): void } };
const web = globalThis as unknown as Web;
/** What the link that opened the website carried after its #, if `read` knows it. Works once, when the app starts. */
export function openedWith<T>(read: (hash: string) => T | null): T | null {
  if (!web.location) return null;
  const found = web.location.hash ? read(web.location.hash) : null;
  // Take it out of the address bar, so it isn't left in the history, copied by accident or read again.
  // The published page keeps its own idea of the address and drops the # itself (scripts/make-preview.mjs).
  if (found) try { web.history?.replaceState(null, '', '__appUrl' in web ? undefined : web.location.pathname); } catch { /* an embedded page doesn't own its address */ }
  // The link opened in a tab that already has Locus in it: start again, so it's read like any other.
  web.addEventListener?.('hashchange', () => { if (read(web.location!.hash)) web.location!.reload(); });
  return found;
}
/** Where links lead: always the website, from the iPhone app too. Only a copy running on your own computer gets its own links. */
export const sitePage = () => (web.location?.hostname === 'localhost' ? `${web.location.origin}/` : BRAND.site);

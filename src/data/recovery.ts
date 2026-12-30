import { create } from 'zustand';
import { BRAND } from '@/config/brand';

/** What a "reset your password" email puts after the # when it opens the website. Held in memory only, and used once a new password is chosen. */
export type RecoveryLink = { access: string; refresh: string } | 'expired';
export function readRecovery(hash: string): RecoveryLink | null {
  const q = new URLSearchParams(hash.replace(/^#/, ''));
  if (q.get('error_code') === 'otp_expired') return 'expired';
  const access = q.get('access_token'), refresh = q.get('refresh_token');
  return q.get('type') === 'recovery' && access && refresh ? { access, refresh } : null;
}
type Web = { location?: { hash: string; origin: string; pathname: string; hostname: string; reload(): void }; addEventListener?: (type: string, run: () => void) => void; history?: { replaceState(a: unknown, b: string, c?: string): void } };
const web = globalThis as unknown as Web, link = web.location?.hash ? readRecovery(web.location.hash) : null;
// Take the keys out of the address bar, so they aren't left in the history or copied by accident.
// The published page keeps its own idea of the address and drops the # itself (scripts/make-preview.mjs).
if (link) try { web.history?.replaceState(null, '', '__appUrl' in web ? undefined : web.location!.pathname); } catch { /* an embedded page doesn't own its address */ }
// The link opened in a tab that already has Locus in it: start again, so it's read like any other.
if (web.location) web.addEventListener?.('hashchange', () => { if (readRecovery(web.location!.hash)) web.location!.reload(); });
export const useRecovery = create<{ link: RecoveryLink | null }>()(() => ({ link }));
/** Emails always open the website, from the iPhone app too. Only a copy running on your own computer gets its own links. */
export const resetPage = () => (web.location?.hostname === 'localhost' ? `${web.location.origin}/` : BRAND.site);

import { create } from 'zustand';
import { openedWith } from './opened';

/** What a "reset your password" email puts after the # when it opens the website. Held in memory only, and used once a new password is chosen. */
export type RecoveryLink = { access: string; refresh: string } | 'expired';
export function readRecovery(hash: string): RecoveryLink | null {
  const q = new URLSearchParams(hash.replace(/^#/, ''));
  if (q.get('error_code') === 'otp_expired') return 'expired';
  const access = q.get('access_token'), refresh = q.get('refresh_token');
  return q.get('type') === 'recovery' && access && refresh ? { access, refresh } : null;
}
export const useRecovery = create<{ link: RecoveryLink | null }>()(() => ({ link: openedWith(readRecovery) }));

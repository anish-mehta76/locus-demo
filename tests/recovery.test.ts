import { expect, it } from 'vitest';
import { readRecovery } from '@/data/recovery';

it('takes only a password reset link, and knows an expired one', () => {
  expect(readRecovery('#access_token=a.b.c&expires_in=3600&refresh_token=r&token_type=bearer&type=recovery')).toEqual({ access: 'a.b.c', refresh: 'r' });
  expect(readRecovery('#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid')).toBe('expired');
  for (const x of ['', '#plan=abc', '#access_token=a&refresh_token=r&type=signup', '#type=recovery', '#access_token=a&type=recovery']) expect(readRecovery(x), x).toBeNull();
});

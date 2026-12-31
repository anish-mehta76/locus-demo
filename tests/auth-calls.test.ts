import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { authCalls } from '@/data/auth-calls';

describe('signing in and up', () => {
  const fake = () => { const a = { signUp: vi.fn(), signInWithPassword: vi.fn(), resetPasswordForEmail: vi.fn(), resend: vi.fn() }; return { a, c: authCalls(a as never, () => 'https://site/') }; };
  it('sends only what’s needed, and emails lead back to the website', async () => {
    const { a, c } = fake();
    await c.signIn('a@b.co', 'pw'); await c.signUp('a@b.co', 'pw'); await c.reset('a@b.co'); await c.resend('a@b.co');
    expect(a.signInWithPassword).toHaveBeenCalledWith({ email: 'a@b.co', password: 'pw' }); expect(a.signUp).toHaveBeenCalledWith({ email: 'a@b.co', password: 'pw', options: { emailRedirectTo: 'https://site/' } });
    expect(a.resetPasswordForEmail).toHaveBeenCalledWith('a@b.co', { redirectTo: 'https://site/' }); expect(a.resend).toHaveBeenCalledWith({ type: 'signup', email: 'a@b.co', options: { emailRedirectTo: 'https://site/' } });
  });
  it('is the only way the app makes those calls', () => {
    const files = readdirSync('src', { recursive: true }).map(String).filter((f) => /\.tsx?$/.test(f) && !f.endsWith('auth-calls.ts'));
    expect(files.filter((f) => /signInWithPassword|resetPasswordForEmail|auth\.signUp|\.signInWithOtp|auth\.resend/.test(readFileSync(`src/${f}`, 'utf8')))).toEqual([]);
  });
});

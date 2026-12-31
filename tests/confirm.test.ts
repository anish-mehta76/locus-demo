import { beforeEach, describe, expect, it, vi } from 'vitest';

const kept = new Map<string, string>();
vi.mock('@/store/storage', () => ({ storage: { getItem: async (k: string) => kept.get(k) ?? null, setItem: async (k: string, v: string) => { kept.set(k, v); }, removeItem: async (k: string) => { kept.delete(k); } } }));
const { dropPending, enterWith, keepPending, pendingSignUp, readConfirm, readPending } = await import('@/data/confirm');
const { readRecovery } = await import('@/data/recovery');

const HASH = '#access_token=a.b.c&expires_in=3600&refresh_token=r&token_type=bearer&type=signup', me = { id: 'me', email: 'ana@x.co', name: 'Ana', username: 'ana_t' }, link = { access: 'a.b.c', refresh: 'r' };
it('takes only a confirmation link, and the reset page leaves it alone', () => {
  expect(readConfirm(HASH)).toEqual(link); expect(readRecovery(HASH)).toBeNull();
  for (const x of ['', '#plan=abc', '#friend=ana_t', HASH.replace('signup', 'recovery'), HASH.replace('signup', 'magiclink'), '#type=signup', '#access_token=a&type=signup', '#error_code=otp_expired']) expect(readConfirm(x), x).toBeNull();
});
describe('what’s kept while waiting', () => {
  it('comes back for a week, without a password in it', async () => {
    await keepPending(me); expect(await pendingSignUp()).toMatchObject(me);
    const text = [...kept.values()][0]; expect(Object.keys(JSON.parse(text)).sort()).toEqual(['at', 'email', 'id', 'name', 'username']);
    expect(readPending(text)).toMatchObject(me); expect(readPending(text, Date.now() + 8 * 864e5)).toBeNull();
    await dropPending(); expect(await pendingSignUp()).toBeNull(); expect(kept.size).toBe(0);
  });
  it('shrugs off anything odd', () => { for (const x of [null, '', 'null', '{', '{}', '[]', JSON.stringify({ ...me, id: '', at: Date.now() }), JSON.stringify({ ...me, name: 3, at: Date.now() })]) expect(readPending(x), String(x)).toBeNull(); });
});
describe('opening the link', () => {
  let whose: string | null, here: string | null;
  const setSession = vi.fn(async () => ({ error: null as unknown }));
  const auth = { getUser: async () => ({ data: { user: whose ? { id: whose } : null } }), getSession: async () => ({ data: { session: here ? { user: { id: here } } : null } }), setSession };
  const pending = { ...me, at: Date.now() };
  beforeEach(() => { whose = 'me'; here = null; setSession.mockClear(); });
  it('signs in the browser that made the account', async () => { expect(await enterWith(link, pending, auth)).toBe(true); expect(setSession).toHaveBeenCalledWith({ access_token: 'a.b.c', refresh_token: 'r' }); });
  it('never signs anyone into an account that isn’t the one they just made', async () => {
    expect(await enterWith(link, null, auth)).toBe(false);
    whose = 'somebody else'; expect(await enterWith(link, pending, auth)).toBe(false);
    whose = null; expect(await enterWith(link, pending, auth)).toBe(false); // expired or made up
    whose = 'me'; here = 'someone already signed in'; expect(await enterWith(link, pending, auth)).toBe(false);
    expect(setSession).not.toHaveBeenCalled();
  });
  it('says no when the server does', async () => { setSession.mockResolvedValueOnce({ error: new Error('no') }); expect(await enterWith(link, pending, auth)).toBe(false); });
});

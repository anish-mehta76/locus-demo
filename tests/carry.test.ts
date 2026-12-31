import { beforeEach, expect, it, vi } from 'vitest';

/** Accounts on a pretend Supabase that asks people to confirm. Each browser has storage of its own, and each tab in it a little more. */
type User = { id: string; email: string; password: string; confirmed: boolean; username?: string };
const users: User[] = [], sent: { email: string; page: string }[] = [];
let confirmFirst = true;
type Browser = { local: Map<string, string>; session: { user: User } | null };
let browser: Browser, tab: Map<string, string>;
const newBrowser = (): Browser => ({ local: new Map(), session: null });
const find = (email: string) => users.find((u) => u.email === email);
const auth = {
  signUp: async ({ email, password, options }: { email: string; password: string; options: { emailRedirectTo: string } }) => {
    if (find(email)) return { data: { user: { id: 'made-up', email }, session: null }, error: null }; // Supabase doesn't let on
    const user: User = { id: `id-${email}`, email, password, confirmed: !confirmFirst };
    users.push(user); if (confirmFirst) sent.push({ email, page: options.emailRedirectTo }); else browser.session = { user };
    return { data: { user, session: browser.session }, error: null };
  },
  signInWithPassword: async ({ email, password }: { email: string; password: string }) => {
    const user = find(email);
    if (user?.password !== password) return { error: { code: 'invalid_credentials' } };
    if (!user.confirmed) return { error: { code: 'email_not_confirmed' } };
    browser.session = { user }; return { error: null };
  },
  resend: async ({ email, options }: { email: string; options: { emailRedirectTo: string } }) => { sent.push({ email, page: options.emailRedirectTo }); return { error: null }; },
  getSession: async () => ({ data: { session: browser.session } }), getUser: async (access?: string) => ({ data: { user: access ? find(access.slice(3)) ?? null : browser.session?.user ?? null } }),
  setSession: async (s: { access_token: string }) => { browser.session = { user: find(s.access_token.slice(3))! }; return { error: null }; },
  signOut: async () => { browser.session = null; return { error: null }; },
};
const call = async (fn: string, args?: { wanted: string }) => {
  const u = browser.session!.user;
  if (fn === 'claim_username') { if (users.some((x) => x !== u && x.username === args!.wanted)) throw Object.assign(new Error('taken'), { code: '23505' }); u.username = args!.wanted; }
  return fn === 'load_my_data' && u.username ? { rev: 0, username: u.username, onboarded: false, data: {} } : null;
};
vi.mock('react-native', () => ({ AppState: { addEventListener: () => undefined } }));
vi.mock('@/data/account', () => ({ supabase: { auth }, call, Stale: class extends Error {} }));
vi.mock('@/data/my-photos', () => ({ settlePhotos: async () => 0 }));
vi.mock('@/store/carry-over', () => ({ getReady: async () => ({}) }));
vi.mock('@/store/friends', () => ({ refreshPeople: async () => undefined }));
vi.mock('@/store/people', () => ({ clearPeople: () => undefined }));
vi.mock('@/store/storage', () => ({ storage: { getItem: async (k: string) => browser.local.get(k) ?? null, setItem: async (k: string, v: string) => { browser.local.set(k, v); }, removeItem: async (k: string) => { browser.local.delete(k); } } }));
vi.mock('@/store', () => {
  let s: Record<string, unknown> = {};
  const useStore = { getState: () => ({ ...s, set: (x: object) => { s = { ...s, ...x }; } }), subscribe: () => undefined };
  return { useStore, blank: { onboarded: false, account: null }, stampUndated: () => undefined, tasteOf: () => ({}) };
});

const SITE = 'https://anish-mehta76.github.io/locus-demo/';
/** Opens the app at an address, as a new tab or as this one again. */
async function open(address = SITE, kept: Map<string, string> = new Map(), published = false) {
  tab = kept; vi.resetModules();
  const location = new URL(address), go = (_: unknown, __: string, to?: string) => { if (to) location.href = new URL(to, location).href; };
  class History { state = null; replaceState(a: unknown, b: string, to?: string) { go(a, b, to); } }
  vi.stubGlobal('location', { get hash() { return location.hash; }, get search() { return location.search; }, get pathname() { return location.pathname; }, hostname: location.hostname, origin: location.origin, reload: () => undefined });
  vi.stubGlobal('History', History); const history = new History(); vi.stubGlobal('history', history);
  // The published page drops the # but keeps whatever comes after a ? (scripts/make-preview.mjs).
  if (published) { Object.assign(history, { replaceState: (a: unknown, b: string) => go(a, b, location.pathname + location.search) }); vi.stubGlobal('__appUrl', () => ''); }
  vi.stubGlobal('addEventListener', () => undefined);
  vi.stubGlobal('sessionStorage', { getItem: (k: string) => tab.get(k) ?? null, setItem: (k: string, v: string) => { tab.set(k, v); }, removeItem: (k: string) => { tab.delete(k); } });
  const { openLinks } = await import('@/data/carry'), sync = await import('@/store/sync'), { useConfirm } = await import('@/data/confirm');
  return { ...sync, invites: openLinks, address: () => location.href, arrived: () => !!useConfirm.getState().link };
}
const ana = { name: 'Ana', username: 'ana_t', email: 'ana@x.co', password: 'long enough' }, LIST = '#list=abcdefabcdef1234', DECIDE = '#decide=abcdefabcdef1234', FRIEND = '#friend=bob_1';
/** Clicking the newest email: Supabase confirms the address and goes to the page with a way in after the #. */
const click = () => { const { email, page } = sent.at(-1)!; find(email)!.confirmed = true; return `${page}#access_token=at-${email}&refresh_token=r&type=signup`; };
const signUpFrom = async (hash: string, who = ana) => { const app = await open(SITE + hash); await expect(app.signUp(who)).rejects.toMatchObject({ code: 'confirm_email' }); return app; };
beforeEach(() => { users.length = 0; sent.length = 0; confirmFirst = true; browser = newBrowser(); });

for (const link of [FRIEND, LIST, DECIDE]) {
  it(`${link}: is there again when the email opens a new tab`, async () => {
    await signUpFrom(link);
    const app = await open(click()); expect(app.invites()).toEqual([]);
    expect(await app.finishConfirm()).toBe(true); expect(app.invites()).toEqual([link]); expect(app.useSync.getState().username).toBe('ana_t');
    expect((await open(SITE, tab)).invites()).toEqual([link]); // and after a reload
    expect(browser.local.has('locus-signup')).toBe(false); expect((await open()).invites()).toEqual([]); // once
  });
  it(`${link}: is there in another browser, once its owner signs in`, async () => {
    await signUpFrom(link); browser = newBrowser();
    const app = await open(click()); expect(app.address()).toBe(SITE); expect(await app.finishConfirm()).toBe(false); expect(app.invites()).toEqual([]);
    const later = await open(SITE, tab); await later.signIn(ana.email, ana.password); expect(later.invites()).toEqual([link]); expect(later.useSync.getState().nameless).toBe(true);
  });
}
it('leaves the address bar on the published page too', async () => {
  await signUpFrom(LIST); const app = await open(click(), new Map(), true); vi.unstubAllGlobals();
  expect(app.address()).toBe(SITE); expect(app.arrived()).toBe(true);
});
it('is there for someone who signs in by hand, here or in a new tab', async () => {
  const first = await signUpFrom(LIST), same = tab; click();
  const app = await open(); await app.signIn(ana.email, ana.password); expect(app.invites()).toEqual([LIST]);
  expect(first.invites()).toEqual([LIST]); expect((await open(SITE, same)).invites()).toEqual([LIST]);
});
it('goes along when the email is sent again, and when their username was taken meanwhile', async () => {
  const app = await signUpFrom(FRIEND); await app.resendConfirm(ana.email); expect(sent[1]).toEqual(sent[0]); expect(sent[1].page).toMatch(/\?friend=bob_1$/);
  users.push({ id: 'z', email: 'z@x.co', password: 'z', confirmed: true, username: 'ana_t' });
  const next = await open(click()); await expect(next.finishConfirm()).rejects.toMatchObject({ code: '23505' }); expect(next.invites()).toEqual([FRIEND]);
});
it('never reaches somebody else on a shared computer', async () => {
  const bea = { id: 'bea', email: 'bea@x.co', password: 'pw', confirmed: true, username: 'bea' }; users.push(bea);
  await signUpFrom(LIST); const address = click(), hers = tab;
  const same = await open(SITE, hers); await same.signIn(bea.email, 'pw'); expect(same.invites()).toEqual([]); // the very same tab
  const other = await open(address); expect(await other.finishConfirm()).toBe(false); expect(other.invites()).toEqual([]); // Ana's email, while Bea is signed in
  browser = newBrowser(); browser.session = { user: bea };
  const elsewhere = await open(address); expect(await elsewhere.finishConfirm()).toBe(false); expect(elsewhere.invites()).toEqual([]); expect(browser.local.size).toBe(0);
  browser = newBrowser(); // nobody signed in when the email opens, and then Bea does
  const third = await open(address); await third.finishConfirm(); await third.signIn(bea.email, 'pw'); expect(third.invites()).toEqual([]);
});
it('goes when they sign out', async () => {
  await signUpFrom(FRIEND); const app = await open(click()); await app.finishConfirm(); await app.signOut();
  expect(app.invites()).toEqual([]); expect([...browser.local.keys(), ...tab.keys()]).toEqual([]);
});
it('runs out after a week', async () => {
  await signUpFrom(LIST); click();
  const p = JSON.parse(browser.local.get('locus-signup')!); browser.local.set('locus-signup', JSON.stringify({ ...p, at: p.at - 8 * 864e5 }));
  const app = await open(); await app.signIn(ana.email, ana.password); expect(app.invites()).toEqual([]);
});
it('gives way to a newer invite', async () => {
  await signUpFrom(FRIEND); click(); const app = await open(`${SITE}#friend=cat_2`); await app.signIn(ana.email, ana.password); expect(app.invites()).toEqual(['#friend=cat_2']);
});
it('trusts nothing in the address, and reads it only beside a confirmation', async () => {
  await signUpFrom(''); expect(sent[0].page).toBe(SITE); browser = newBrowser();
  const [, hash] = click().split('#');
  for (const q of ['?friend=<b>x</b>', '?list=../x', '?plan=abc', '?access_token=x']) { const app = await open(`${SITE}${q}#${hash}`); await app.finishConfirm(); expect(browser.local.size, q).toBe(0); }
  const app = await open(`${SITE}?friend=bob_1`); expect(app.arrived()).toBe(false); expect(app.invites()).toEqual([]);
});
it('changes nothing while confirming is off', async () => {
  confirmFirst = false;
  const app = await open(SITE + FRIEND); await app.signUp(ana); expect(app.invites()).toEqual([FRIEND]); expect(browser.local.size).toBe(0);
  await app.signOut(); expect(app.invites()).toEqual([FRIEND]); // one opened from its own link stays with the tab, as before
});

import { afterEach, expect, it, vi } from 'vitest';
import { hasPopup, send } from '@/data/send';

// The tests can't load React Native itself. These are about the website.
vi.mock('react-native', () => ({ Platform: { OS: 'web' }, Share: {} }));

const message = { text: 'Join me', url: 'https://x.test/#friend=ana_t' };
const oops = (name: string) => Object.assign(new Error(name), { name });
function browser({ phone = true, share, copy = vi.fn(async () => {}) }: { phone?: boolean; share?: () => Promise<void>; copy?: () => Promise<void> }) {
  vi.stubGlobal('navigator', { share, clipboard: { writeText: copy } });
  vi.stubGlobal('matchMedia', () => ({ matches: phone }));
  return copy;
}
afterEach(() => vi.unstubAllGlobals());

it('opens the popup on a phone, with the link on its own', async () => {
  const share = vi.fn(async () => {}), copy = browser({ share });
  expect(hasPopup()).toBe(true);
  expect(await send(message)).toBe('popup');
  expect(share).toHaveBeenCalledWith(message); expect(copy).not.toHaveBeenCalled();
});
it('copies the whole message on a computer, or where there is no popup', async () => {
  const share = vi.fn(async () => {});
  for (const b of [{ phone: false, share }, { phone: true }]) {
    const copy = browser(b);
    expect(hasPopup()).toBe(false);
    expect(await send(message)).toBe('copied');
    expect(copy).toHaveBeenCalledWith('Join me\nhttps://x.test/#friend=ana_t');
  }
  expect(share).not.toHaveBeenCalled();
});
it('does nothing more when the popup is closed or already open', async () => {
  for (const name of ['AbortError', 'InvalidStateError']) {
    const copy = browser({ share: async () => { throw oops(name); } });
    expect(await send(message)).toBe('popup'); expect(copy).not.toHaveBeenCalled();
  }
});
it('copies if the popup is refused, and says so if copying fails too', async () => {
  const share = async () => { throw oops('NotAllowedError'); };
  browser({ share }); expect(await send(message)).toBe('copied');
  browser({ share, copy: async () => { throw oops('NotAllowedError'); } }); expect(await send(message)).toBe('failed');
});

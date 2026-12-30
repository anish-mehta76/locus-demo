import { expect, it } from 'vitest';
import { inviteMessage, inviteUrl, readInvite } from '@/data/invite';

it('invites with a line of its own, not a bare link', () => {
  expect(inviteMessage('ana_t').text).toMatch(/^Join me on Locus! .+/);
  expect(inviteMessage('ana_t').url).toBe(inviteUrl('ana_t'));
  expect(inviteUrl('ana_t')).toMatch(/\/join\/#friend=ana_t$/);
});
it('reads back its own link and nothing else', () => {
  expect(readInvite(new URL(inviteUrl('ana_t')).hash)).toBe('ana_t');
  expect(readInvite('#friend=Ana_T')).toBe('ana_t');
  for (const x of ['', '#friend=', '#friend=ab', '#friend=a b c', '#friend=<b>hey</b>', '#friend=ana_t&x=1', `#friend=${'a'.repeat(21)}`, '#plan=abc', '#type=recovery']) expect(readInvite(x), x).toBeNull();
});

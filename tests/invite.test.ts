import { expect, it } from 'vitest';
import { inviteUrl, readInvite } from '@/data/invite';

it('reads back its own link and nothing else', () => {
  expect(readInvite(new URL(inviteUrl('ana_t')).hash)).toBe('ana_t');
  expect(readInvite('#friend=Ana_T')).toBe('ana_t');
  for (const x of ['', '#friend=', '#friend=ab', '#friend=a b c', '#friend=<b>hey</b>', '#friend=ana_t&x=1', `#friend=${'a'.repeat(21)}`, '#plan=abc', '#type=recovery']) expect(readInvite(x), x).toBeNull();
});

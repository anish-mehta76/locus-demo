import { useState } from 'react';
import { Platform, Share } from 'react-native';
import { inviteUrl } from '@/data/invite';
import type { Asked } from '@/store/friends';
import { Button, Col, Muted, Section, T } from '@/ui/kit';

/** What happened after asking someone to be friends. */
export const askedSays = (r: Asked, who: string, real: boolean) => ({
  asked: `Asked ${who}. You’ll be friends once they accept.`, accepted: `${who} had already asked you, so you’re friends now.`, friends: `You and ${who} are already friends.`, waiting: `You’ve asked ${who}. They haven’t answered yet.`,
  incoming: `${who} already asked you. Say yes below.`, self: 'That’s you.', many: 'You have a lot of requests waiting. Let a few be answered first.', nobody: `Nobody goes by “${who}”.${real ? ' Check the spelling with them.' : ' In this demo, try “lena”.'}`,
})[r];

export function InviteFriends({ me }: { me: string }) {
  const url = inviteUrl(me), web = Platform.OS === 'web', [said, setSaid] = useState(''), [show, setShow] = useState(false);
  const send = async () => {
    try {
      if (!web) { await Share.share({ message: `Add me on Locus: ${url}` }); return; }
      await navigator.clipboard.writeText(url); setSaid('Link copied. Paste it to a friend.'); setShow(false);
    } catch { setSaid('Copy it from here:'); setShow(true); }
  };
  return (
    <Section title="Invite friends">
      <Muted>Send your link. They make an account or sign in, then ask to be friends, and you accept here.</Muted>
      <Col gap={8} style={{ alignItems: 'flex-start' }}><Button kind="quiet" title={web ? 'Copy invite link' : 'Share invite link'} onPress={send} />
        {!!said && <T bold>{said}</T>}{show && <T style={{ userSelect: 'text' }}>{url}</T>}</Col>
    </Section>
  );
}

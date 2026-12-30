import { useState } from 'react';
import { inviteMessage } from '@/data/invite';
import { hasPopup, send, whole } from '@/data/send';
import type { Asked } from '@/store/friends';
import { Button, Col, Muted, Section, T } from '@/ui/kit';

/** What happened after asking someone to be friends. */
export const askedSays = (r: Asked, who: string, real: boolean) => ({
  asked: `Asked ${who}. You’ll be friends once they accept.`, accepted: `${who} had already asked you, so you’re friends now.`, friends: `You and ${who} are already friends.`, waiting: `You’ve asked ${who}. They haven’t answered yet.`,
  incoming: `${who} already asked you. Say yes below.`, self: 'That’s you.', many: 'You have a lot of requests waiting. Let a few be answered first.', nobody: `Nobody goes by “${who}”.${real ? ' Check the spelling with them.' : ' In this demo, try “lena”.'}`,
})[r];

export function InviteFriends({ me }: { me: string }) {
  const message = inviteMessage(me), [said, setSaid] = useState(''), [show, setShow] = useState(false);
  const invite = async () => {
    const how = await send(message);
    setSaid({ popup: '', copied: 'Invite copied. Paste it to a friend.', failed: 'Copy it from here:' }[how]); setShow(how === 'failed');
  };
  return (
    <Section title="Invite friends">
      <Muted>Send an invite with your link. They make an account or sign in, then ask to be friends, and you accept here.</Muted>
      <Col gap={8} style={{ alignItems: 'flex-start' }}><Button kind="quiet" title={hasPopup() ? 'Share invite' : 'Copy invite'} onPress={invite} />
        {!!said && <T bold>{said}</T>}{show && <T style={{ userSelect: 'text' }}>{whole(message)}</T>}</Col>
    </Section>
  );
}

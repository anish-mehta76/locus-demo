import { router, useLocalSearchParams } from 'expo-router';
import { ACCOUNTS } from '@/data/account';
import { Loading } from '@/features/shared';
import { VoteRoom } from '@/features/vote-room';
import { useStore } from '@/store';
import { onDevice, useDayVote } from '@/store/votes';
import { Button, Page, T } from '@/ui/kit';

export default function VotePage() {
  const { id } = useLocalSearchParams<{ id: string }>(), signedIn = useStore((s) => !!s.account), { v, failed, retry } = useDayVote(id);
  if (!onDevice(id) && !signedIn) return <Page back><T v="title">Sign in to vote</T><T>A friend sent you a day to vote on. Votes are saved to an account, so everyone sees the same thing.</T>{ACCOUNTS && <Button title="Sign in" onPress={() => router.push('/account')} />}</Page>;
  if (v === undefined) return <Page back><Loading name="this day" failed={failed} retry={retry} /></Page>;
  if (!v) return <Page back><T v="title">You can’t see this vote</T><T>It may have ended, or it was sent to somebody else. Only friends the sender picked can open it.</T><Button title="Go to Friends" onPress={() => router.replace('/friends')} /></Page>;
  return <VoteRoom key={v.id} v={v} failed={failed} />;
}

import { router } from 'expo-router';
import { View } from 'react-native';
import { voteLine } from '@/logic/vote';
import { useStore, type Trip } from '@/store';
import { useOpenVotes } from '@/store/votes';
import { ChevronRight, Vote } from '@/ui/icons';
import { Muted, Press, Row, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';

const open = (id: string) => router.push({ pathname: '/vote/[id]', params: { id } });
/**
 * On a saved plan: send it to friends, or see how the voting is going. Shows nothing for a draft.
 * `onOpen` runs just before it moves to another page, for closing a sheet it sits in.
 */
export function VoteEntry({ trip, onOpen }: { trip: Trip; onOpen?: () => void }) {
  const t = useTheme(), saved = useStore((s) => s.trips.some((x) => x.id === trip.id)), { votes } = useOpenVotes(), mine = votes.find((v) => v.starting && v.tripId === trip.id);
  if (!saved) return null;
  const turn = mine && voteLine(mine), title = mine ? 'You asked friends to vote' : 'Ask friends to vote', line = turn?.line ?? 'They say yes or no to each stop. You decide what changes.';
  const go = () => { onOpen?.(); setTimeout(() => (mine ? open(mine.id) : router.push({ pathname: '/vote/new', params: { trip: trip.id } })), 0); };
  return (
    <Press label={`${mine?.stage === 'settled' ? 'Friends voted on this day' : title}. ${line}`} onPress={go} style={{ backgroundColor: t.c.accentSoft, borderRadius: t.radius, paddingHorizontal: 14, paddingVertical: 12 }}>
      <Row gap={12}><Vote size={20} color={t.c.ink} strokeWidth={2.3} /><View style={{ flex: 1 }}><T bold>{mine?.stage === 'settled' ? 'Friends voted on this day' : title}</T><Muted>{line}</Muted></View><ChevronRight size={17} color={t.c.muted} strokeWidth={2.4} /></Row>
    </Press>
  );
}

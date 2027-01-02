import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { SendVote } from '@/features/vote-send';
import { dayFacts } from '@/features/vote-bits';
import { phaseOf } from '@/logic/live-day';
import { useStore } from '@/store';
import { ChevronRight } from '@/ui/icons';
import { Button, Col, Muted, Page, Press, Row, T } from '@/ui/kit';

/** Which day to send. From a plan it's already known; from the Friends page they choose one of theirs here. */
export default function NewVote() {
  const { trip: id, with: who } = useLocalSearchParams<{ trip?: string; with?: string }>(), trips = useStore((s) => s.trips), trip = trips.find((x) => x.id === id);
  if (trip) return <SendVote key={trip.id} trip={trip} with={who} />;
  const days = trips.filter((x) => x.plan.stops.length && phaseOf(x) !== 'over');
  return (
    <Page back>
      <Col gap={6}><T v="title">Vote on a day</T><T>{days.length ? 'Which day should friends vote on?' : 'First plan a day and save it. Then friends can say yes or no to each stop.'}</T></Col>
      {!!days.length && <View>{days.map((x) => <Press key={x.id} label={`${x.title}. ${dayFacts(x)}`} onPress={() => router.setParams({ trip: x.id })}><Row gap={12} style={{ paddingVertical: 10 }}><View style={{ flex: 1 }}><T v="item" lines={1}>{x.title}</T><Muted lines={2}>{dayFacts(x)}</Muted></View><ChevronRight size={18} /></Row></Press>)}</View>}
      <Button kind={days.length ? 'quiet' : 'main'} title={days.length ? 'Plan a new day' : 'Plan a day'} onPress={() => router.replace('/plan')} />
    </Page>
  );
}

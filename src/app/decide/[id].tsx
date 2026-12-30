import { router, useLocalSearchParams } from 'expo-router';
import { city, useCity } from '@/data';
import { ACCOUNTS } from '@/data/account';
import { PassRoom } from '@/features/decide-pass';
import { Room } from '@/features/decide-room';
import { Loading } from '@/features/shared';
import { useStore } from '@/store';
import { onDevice, useDecision, useLocal } from '@/store/decisions';
import type { Decision } from '@/logic/decide';
import { Button, Page, T } from '@/ui/kit';

export default function DecisionPage() {
  const { id } = useLocalSearchParams<{ id: string }>(), signedIn = useStore((s) => !!s.account), { d, failed, retry } = useDecision(id);
  if (!onDevice(id) && !signedIn) return <Page back><T v="title">Sign in to join in</T><T>Group decisions are saved to an account, so everyone sees the same thing.</T>{ACCOUNTS && <Button title="Sign in" onPress={() => router.push('/account')} />}</Page>;
  if (d === undefined) return <Page back><Loading name="your group" failed={failed} retry={retry} /></Page>;
  if (!d) return <Page back><T v="title">This one’s closed</T><T>It ended, it was open for two weeks, or you’re no longer part of it.</T><Button title="Start a new one" onPress={() => router.replace('/decide/new')} /></Page>;
  return <InCity key={d.id} d={d} failed={failed} />;
}
/** The places may be in a city this phone hasn't opened yet. */
function InCity({ d, failed }: { d: Decision; failed: boolean }) {
  const c = city(d.cityId), { data, failed: noCity, retry } = useCity(c.id), l = useLocal(d.id);
  if (!data) return <Page back><Loading name={c.name} failed={noCity} retry={retry} /></Page>;
  return l?.mode === 'pass' ? <PassRoom l={l} data={data} /> : <Room d={d} data={data} failed={failed} />;
}

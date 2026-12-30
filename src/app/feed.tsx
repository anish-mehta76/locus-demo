import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { FeedList, ShareCard } from '@/features/feed';
import { InviteCard } from '@/features/feed-invite';
import { ChallengeShelf, FeaturedShelf } from '@/features/feed-lists';
import { RecapShelf } from '@/features/feed-recap';
import { FeedSearch } from '@/features/feed-search';
import { FeedTop } from '@/features/feed-top';
import { Avatar } from '@/features/shared';
import { Shelf } from '@/features/shelf';
import { TryNext } from '@/features/try-next';
import { FILTERS, type Filter } from '@/logic/feed';
import { useStore, useWorld } from '@/store';
import { Plus } from '@/ui/icons';
import { Chip, Col, Muted, Page, Press } from '@/ui/kit';
import { useTheme } from '@/ui/theme';

const BETWEEN = [<RecapShelf key="recap" />, <FeaturedShelf key="lists" />, <ChallengeShelf key="challenges" />];
/** The first tab: ways in at the top, then what friends have been up to. Only what each of them chose to share. */
export default function Feed() {
  const [filter, setFilter] = useState<Filter>('all'), [q, setQ] = useState(''), onboarded = useStore((s) => s.onboarded), account = useStore((s) => s.account), friends = useWorld().friendIds.size;
  if (!onboarded) return <Redirect href={account ? '/onboarding' : '/'} />; // signed in, the only thing missing is setup
  return (
    <Page max={680}>
      <Col gap={14}><FeedTop q={q} onSearch={setQ} />{!q.trim() && !!friends && <Faces />}</Col>
      {q.trim() ? <FeedSearch q={q} /> : <>
        <InviteCard />
        <Col gap={16}>
          {!!friends && <Shelf label="Filters" gap={6}>{FILTERS.map((f) => <Chip key={f.id} title={f.title} on={filter === f.id} onPress={() => setFilter(f.id)} />)}</Shelf>}
          <FeedList filter={filter} between={BETWEEN} />
        </Col>
        {!friends && <TryNext />}
        <ShareCard compact />
      </>}
    </Page>
  );
}
/** Everyone you follow, a tap from their own page. */
function Faces() {
  const t = useTheme(), w = useWorld(), people = [...w.friendIds].flatMap((id) => w.user(id) ?? []);
  const face = (key: string, name: string, label: string, onPress: () => void, inside: React.ReactNode, ring: string) => <Press key={key} role="link" label={label} onPress={onPress} style={{ width: 72 }}><Col gap={4} style={{ alignItems: 'center' }}><View style={{ padding: 3, borderRadius: 40, borderWidth: 2.5, borderColor: ring }}>{inside}</View><Muted lines={1} center>{name}</Muted></Col></Press>;
  return (
    <Shelf label="Friends" gap={6}>
      {people.map((u) => face(u.id, u.name, `Open ${u.name}’s page`, () => router.push({ pathname: '/friend/[id]', params: { id: u.id } }), <Avatar id={u.id} size={54} />, t.c.accent))}
      {face('add', 'Add', 'Find friends', () => router.replace('/friends'), <View style={{ width: 54, height: 54, borderRadius: 27, backgroundColor: t.c.surface, alignItems: 'center', justifyContent: 'center' }}><Plus size={22} color={t.c.ink} strokeWidth={2.4} /></View>, 'transparent')}
    </Shelf>
  );
}

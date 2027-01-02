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
import { TodayCard } from '@/features/day-now';
import { TryNext } from '@/features/try-next';
import { FILTERS, type Filter } from '@/logic/feed';
import { useStore, useWorld } from '@/store';
import { Check, Plus, SlidersHorizontal } from '@/ui/icons';
import { Col, IconButton, Muted, Page, Press, Row, Sheet, T } from '@/ui/kit';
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
        <TodayCard />
        <InviteCard />
        <Col gap={16}>
          {!!friends && <Showing filter={filter} onPick={setFilter} />}
          <FeedList filter={filter} between={BETWEEN} />
        </Col>
        {!friends && <TryNext />}
        <ShareCard compact />
      </>}
    </Page>
  );
}
/** What the feed is showing, and one small button to narrow it. */
function Showing({ filter, onPick }: { filter: Filter; onPick: (f: Filter) => void }) {
  const t = useTheme(), [open, setOpen] = useState(false), title = FILTERS.find((f) => f.id === filter)!.title, on = filter !== 'all';
  return (
    <Row style={{ justifyContent: 'space-between' }}>
      <T v="heading">{on ? title : 'Latest'}</T>
      <IconButton icon={SlidersHorizontal} size={44} label={`Filter the feed. Showing ${title.toLowerCase()}`} fill={on ? t.c.accent : 'transparent'} color={on ? t.c.onAccent : t.c.muted} onPress={() => setOpen(true)} />
      <Sheet open={open} onClose={() => setOpen(false)} title="Show">
        <View accessibilityRole="radiogroup">{FILTERS.map((f) => <Press key={f.id} role="radio" selected={filter === f.id} label={f.title} onPress={() => { onPick(f.id); setOpen(false); }} style={{ minHeight: 56 }}><Row><T v="item" style={{ flex: 1 }}>{f.title}</T>{filter === f.id && <Check size={20} color={t.c.ink} strokeWidth={2.6} />}</Row></Press>)}</View>
      </Sheet>
    </Row>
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

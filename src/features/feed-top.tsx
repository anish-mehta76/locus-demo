import { router } from 'expo-router';
import { View } from 'react-native';
import { BRAND } from '@/config/brand';
import { useStore } from '@/store';
import { BookOpen, Flag, ListOrdered, MapPin, Route, UserPlus, Vote, X, type LucideIcon } from '@/ui/icons';
import { Col, IconButton, Press, Row, T } from '@/ui/kit';
import { useLayout, useTheme } from '@/ui/theme';
import { SearchBox } from './shared';
import { Shelf } from './shelf';

const QUICK: { title: string; icon: LucideIcon; go: () => void }[] = [
  { title: 'Plan a day', icon: Route, go: () => router.push('/plan') }, { title: 'Near me', icon: MapPin, go: () => router.push('/nearby') }, { title: 'Decide together', icon: Vote, go: () => router.push('/decide/new') },
  { title: 'Challenges', icon: Flag, go: () => router.push('/challenges') }, { title: 'Your lists', icon: ListOrdered, go: () => router.push('/lists') },
];
/** Name, search and shortcuts. */
export function FeedTop({ q, onSearch }: { q: string; onSearch: (q: string) => void }) {
  const t = useTheme(), { wide } = useLayout(), asked = useStore((s) => s.incoming.filter((x) => !s.blocked.includes(x)).length);
  return (
    <Col gap={12}>
      <Row style={{ justifyContent: 'space-between' }}>
        {/* The side menu already says the name on a wide screen. */}
        <T v="title">{wide ? 'Feed' : BRAND.name}</T>
        <Row gap={8}>
          <View><IconButton icon={UserPlus} size={44} label={asked ? `Friend requests, ${asked} waiting` : 'Friends and requests'} onPress={() => router.replace('/friends')} />{!!asked && <View style={{ position: 'absolute', top: 1, right: 1, width: 13, height: 13, borderRadius: 7, backgroundColor: t.c.route, borderWidth: 2, borderColor: t.c.bg, pointerEvents: 'none' }} />}</View>
          <IconButton icon={BookOpen} size={44} label="Your journal" onPress={() => router.push('/journal')} />
        </Row>
      </Row>
      <View style={{ justifyContent: 'center' }}>
        <SearchBox label="Search places and people" placeholder="Search a place, a city or a friend" value={q} onChange={onSearch} />
        {!!q && <View style={{ position: 'absolute', right: 5 }}><IconButton icon={X} size={44} label="Clear search" fill="transparent" onPress={() => onSearch('')} /></View>}
      </View>
      {!q.trim() && <Shelf label="Shortcuts" gap={8}>{QUICK.map(({ title, icon: Icon, go }) => <Press key={title} role="link" label={title} onPress={go} style={{ paddingHorizontal: 15, borderRadius: t.pill, backgroundColor: t.c.action }}><Row gap={7}><Icon size={16} color={t.c.onAction} strokeWidth={2.4} /><T v="small" bold color={t.c.onAction}>{title}</T></Row></Press>)}</Shelf>}
    </Col>
  );
}

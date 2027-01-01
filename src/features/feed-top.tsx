import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { BRAND } from '@/config/brand';
import { useStore } from '@/store';
import { BookOpen, ChevronRight, Flag, ListOrdered, MapPin, MoreHorizontal, UserPlus, Vote, X, type LucideIcon } from '@/ui/icons';
import { Col, IconButton, Press, Row, Sheet, T } from '@/ui/kit';
import { useLayout, useTheme } from '@/ui/theme';
import { SearchBox } from './shared';

/** Plan and Explore have their own tabs, so only what has no other quick way in is here. */
const MORE: { title: string; icon: LucideIcon; to: Href }[] = [
  { title: 'Near me', icon: MapPin, to: '/nearby' }, { title: 'Decide together', icon: Vote, to: '/decide/new' }, { title: 'Challenges', icon: Flag, to: '/challenges' },
  { title: 'Your lists', icon: ListOrdered, to: '/lists' }, { title: 'Your journal', icon: BookOpen, to: '/journal' },
];
/** Name and search, with everything else behind one button. */
export function FeedTop({ q, onSearch }: { q: string; onSearch: (q: string) => void }) {
  const t = useTheme(), [more, setMore] = useState(false), { wide } = useLayout(), asked = useStore((s) => s.incoming.filter((x) => !s.blocked.includes(x)).length);
  return (
    <Col gap={12}>
      <Row style={{ justifyContent: 'space-between' }}>
        {/* The side menu already says the name on a wide screen. */}
        <T v="title">{wide ? 'Feed' : BRAND.name}</T>
        <Row gap={8}>
          <View><IconButton icon={UserPlus} size={44} label={asked ? `Friend requests, ${asked} waiting` : 'Friends and requests'} onPress={() => router.replace('/friends')} />{!!asked && <View style={{ position: 'absolute', top: 1, right: 1, width: 13, height: 13, borderRadius: 7, backgroundColor: t.c.route, borderWidth: 2, borderColor: t.c.bg, pointerEvents: 'none' }} />}</View>
          <IconButton icon={MoreHorizontal} size={44} label="More" onPress={() => setMore(true)} />
        </Row>
      </Row>
      <View style={{ justifyContent: 'center' }}>
        <SearchBox label="Search places and people" placeholder="Search a place, a city or a friend" value={q} onChange={onSearch} />
        {!!q && <View style={{ position: 'absolute', right: 5 }}><IconButton icon={X} size={44} label="Clear search" fill="transparent" onPress={() => onSearch('')} /></View>}
      </View>
      <Sheet open={more} onClose={() => setMore(false)} title="More">
        <View>{MORE.map(({ title, icon: Icon, to }) => <Press key={title} role="link" label={title} onPress={() => { setMore(false); router.push(to); }} style={{ minHeight: 56 }}><Row gap={14}><Icon size={20} color={t.c.ink} strokeWidth={2.2} /><T v="item" style={{ flex: 1 }}>{title}</T><ChevronRight size={18} color={t.c.muted} /></Row></Press>)}</View>
      </Sheet>
    </Col>
  );
}

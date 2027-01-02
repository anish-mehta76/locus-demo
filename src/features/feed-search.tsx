import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { city, loadCity } from '@/data';
import { FRIENDS } from '@/data/people';
import { USERNAME } from '@/logic/age';
import { useStore, useWorld } from '@/store';
import { askFriend } from '@/store/friends';
import type { User } from '@/types';
import { ChevronRight, UserPlus } from '@/ui/icons';
import { Button, Col, Muted, Press, Row, Section, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
import { askedSays } from './invite';
import { SearchFound } from './search-found';
import { Avatar } from './shared';

const AROUND = ['new-york-ny', 'westchester-ny', 'long-island-ny'];
/** What the search box on the feed finds: people, then cities, neighborhoods and places, the ones around home first. */
export function FeedSearch({ q }: { q: string }) {
  const home = useStore((s) => city(s.homeHood.split(':')[0]).id), [load, bump] = useState(0), [failed, setFailed] = useState(false);
  useEffect(() => { let on = true; Promise.all((AROUND.includes(home) ? AROUND : [home]).map(loadCity)).then(() => { if (on) bump((n) => n + 1); }, () => { if (on) setFailed(true); }); return () => { on = false; }; }, [home]);
  return (
    <Col gap={24}>
      <People q={q} />
      <SearchFound q={q} from={home} load={load} failed={failed} action={<Button kind="plain" title="Open Explore" onPress={() => router.push('/explore')} />}
        onCity={(id, borough) => router.push({ pathname: '/city/[id]', params: { id, ...(borough && { borough }) } })} onHood={(id) => router.push({ pathname: '/hood/[id]', params: { id } })} />
    </Col>
  );
}
function People({ q }: { q: string }) {
  const t = useTheme(), w = useWorld(), real = useStore((s) => !!s.account), friends = useStore((s) => s.friends), followers = useStore((s) => s.followers), incoming = useStore((s) => s.incoming), outgoing = useStore((s) => s.outgoing), blocked = useStore((s) => s.blocked), [said, setSaid] = useState<{ q: string; text: string } | null>(null), [busy, setBusy] = useState(false);
  const k = q.trim().toLowerCase().replace(/^@/, ''), all = [...new Set([...friends, ...followers, ...incoming, ...outgoing, ...(real ? [] : FRIENDS.map((u) => u.id))])].flatMap((id): User[] => { const u = w.user(id); return u && !blocked.includes(id) ? [u] : []; });
  const hits = all.filter((u) => u.name.toLowerCase().split(/\s+/).some((x) => x.startsWith(k)) || u.username.toLowerCase().startsWith(k)).slice(0, 5);
  // On an account, a full username can belong to someone they don't know here yet.
  const ask = real && USERNAME.test(k) && !hits.some((u) => u.username.toLowerCase() === k);
  const send = () => { setBusy(true); askFriend(k).then((r) => setSaid({ q: k, text: askedSays(r, k, real) }), () => setSaid({ q: k, text: 'That didn’t go through. Check your connection and try again.' })).finally(() => setBusy(false)); };
  if (!hits.length && !ask) return null;
  return (
    <Section title="People">
      <View>
        {hits.map((u) => <Press key={u.id} role="link" label={`Open ${u.name}`} onPress={() => router.push({ pathname: '/friend/[id]', params: { id: u.id } })}><Row gap={12} style={{ minHeight: 58 }}><Avatar id={u.id} /><View style={{ flex: 1 }}><T v="item" lines={1}>{u.name}</T><Muted lines={1}>{friends.includes(u.id) ? 'You follow them' : incoming.includes(u.id) ? 'Wants to follow you' : outgoing.includes(u.id) ? 'Asked' : u.demo ? 'Made-up person' : `@${u.username}`}</Muted></View><ChevronRight size={18} color={t.c.muted} /></Row></Press>)}
        {ask && <Press label={`Follow @${k}`} disabled={busy} onPress={send}><Row gap={12} style={{ minHeight: 58 }}><View style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: t.c.surface }}><UserPlus size={19} color={t.c.ink} strokeWidth={2.2} /></View><T v="item" style={{ flex: 1 }}>Follow @{k}</T></Row></Press>}
        {said?.q === k && <T>{said.text}</T>}
      </View>
    </Section>
  );
}

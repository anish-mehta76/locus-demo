import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { cityData, loadCity, loadedCities, searchCities } from '@/data';
import { FRIENDS } from '@/data/people';
import { USERNAME } from '@/logic/age';
import { useStore, useWorld } from '@/store';
import { askFriend } from '@/store/friends';
import type { Place, User } from '@/types';
import { ChevronRight, UserPlus } from '@/ui/icons';
import { Button, Col, Muted, Press, Row, Section, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
import { FinderResults, useFinder } from './finder';
import { askedSays } from './invite';
import { Avatar, CityResults } from './shared';

const NONE: Place[] = [], AROUND = ['new-york-ny', 'westchester-ny', 'long-island-ny'];
/** Only found in the middle of a word, as “ramen” is in Sacramento. Not worth putting above the places they meant. */
const buried = (q: string) => { const k = q.trim().toLowerCase(); return searchCities(q).every((c) => { const n = c.name.toLowerCase(); return n.includes(k) && !n.startsWith(k) && !n.includes(` ${k}`); }); };
/** What the search box on the feed finds: people, cities, and places in every city that's open. */
export function FeedSearch({ q }: { q: string }) {
  const home = useStore((s) => s.homeHood.split(':')[0]), [, bump] = useState(0), [failed, setFailed] = useState(false);
  useEffect(() => { let on = true; Promise.all((AROUND.includes(home) ? AROUND : [home]).map(loadCity)).then(() => { if (on) bump((n) => n + 1); }, () => { if (on) setFailed(true); }); return () => { on = false; }; }, [home]);
  const key = loadedCities().map((c) => c.city.id).join(), pool = useMemo(() => key.split(',').flatMap((id) => cityData(id)?.places ?? []), [key]), asked = q.trim().length > 1 /* one letter matches nearly everything, and scoring it all would freeze a phone */, finder = useFinder(asked ? pool : NONE, q), found = finder.found.list.length;
  return (
    <Col gap={24}>
      <People q={q} />
      {!(found && buried(q)) && <CityResults q={q} quiet onPick={(c) => router.push({ pathname: '/city/[id]', params: { id: c.id } })} />}
      {asked && <Section title="Places" action={<Button kind="plain" title="Open Explore" onPress={() => router.push('/explore')} />}>
        {found ? <FinderResults finder={finder} withCity group={false} /> : <T>{failed ? 'We couldn’t load places. Check your connection.' : `No places here match “${q.trim()}”. Try a kind of place, like ramen or jazz.`}</T>}
      </Section>}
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

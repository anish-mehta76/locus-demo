import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { city, useCity } from '@/data';
import { ACCOUNTS } from '@/data/account';
import { dayLabel, isoDay, LIMITS, OUTING, OUTINGS, sampleAnswer, type Outing } from '@/logic/decide';
import { useStore, useWorld, useMutuals } from '@/store';
import { startDecision, startOnDevice } from '@/store/decisions';
import { usePeople } from '@/store/people';
import { Plus, X } from '@/ui/icons';
import { Button, Chip, Col, IconButton, Input, Muted, Page, Row, Section, Segments, T } from '@/ui/kit';
import { OFFLINE } from './decide-bits';
import { CityResults, Loading, SearchBox } from './shared';

/** Starting one: where, what sort of thing, when, and who with. Only the last needs any thought. */
export function StartDecision({ with: picked }: { /** Someone already chosen, from their card on the Friends page. */ with?: string }) {
  const s = useStore(), w = useWorld(), real = !!s.account, peopleReady = usePeople((x) => x.ready);
  const [cityId, setCity] = useState(s.homeHood.split(':')[0]), [moving, setMoving] = useState(false), [q, setQ] = useState('');
  const [outing, setOuting] = useState<Outing>('any'), [day, setDay] = useState<string | null>(null), [title, setTitle] = useState('');
  const [how, setHow] = useState<'friends' | 'pass'>('friends'), [who, setWho] = useState<string[]>(picked ? [picked] : []), [names, setNames] = useState<string[]>([s.name && s.name !== 'You' ? s.name : '', '']);
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState('');
  const c = city(cityId), { data, failed, retry } = useCity(c.id), friends = useMutuals().flatMap((id) => w.user(id) ?? []);
  const days = useMemo(() => Array.from({ length: 8 }, (_, i) => { const now = new Date(); return isoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + i)); }), []);
  const said = names.map((n) => n.trim()).filter(Boolean), twice = new Set(said.map((n) => n.toLowerCase())).size < said.length;
  const madeUp = real && how === 'friends' && c.id === 'shanghai';
  const missing = how === 'pass' ? (said.length < 2 ? 'Add at least two names.' : twice ? 'Two people have the same name. Add an initial, so you know whose turn it is.' : '') : madeUp ? `The places in ${c.name} are made up, so a group can’t vote on them online. Pass the phone still works.` : !real && !who.length ? 'Pick at least one sample friend.' : '';
  const go = async () => {
    setBusy(true); setProblem('');
    const base = { cityId: c.id, outing, title: title.trim() || null, day };
    try {
      let id: string | null;
      if (how === 'pass') id = startOnDevice({ ...base, mode: 'pass', people: said.map((name, i) => ({ id: `p${i}`, name })) });
      else if (real) id = await startDecision({ ...base, friends: who.filter((x) => w.friendIds.has(x)) });
      else {
        const seed = `${c.id}${outing}${day ?? ''}${Date.now()}`;
        id = startOnDevice({ ...base, mode: 'sample', people: [{ id: 'me', name: s.name || 'You' }, ...friends.filter((u) => who.includes(u.id)).map((u) => ({ id: u.id, name: u.name, answer: sampleAnswer(u, outing, data!.places, seed) }))] });
      }
      if (id) router.replace({ pathname: '/decide/[id]', params: { id } });
      else setProblem('You have a lot of these open already. Finish or end one first.');
    } catch { setProblem(OFFLINE); }
    setBusy(false);
  };
  const toggle = (id: string) => setWho((x) => (x.includes(id) ? x.filter((y) => y !== id) : x.length < LIMITS.people - 1 ? [...x, id] : x));
  return (
    <Page back footer={<Col gap={8}>{!!(problem || missing) && <Muted center>{problem || missing}</Muted>}<Button title={busy ? 'One moment…' : 'Start'} disabled={busy || !data || !!missing || moving} onPress={() => void go()} /></Col>}>
      <Col gap={6}><T v="title">Pick one place</T><T>Everyone swipes the same dozen places. You go where you all said yes.</T></Col>
      <Section title="Who’s deciding?">
        <Segments label="How to decide" value={how} onChange={setHow} options={[{ id: 'friends', title: real ? 'On our own phones' : 'With sample friends' }, { id: 'pass', title: 'Pass the phone' }]} />
        {how === 'pass' ? <Col gap={10}>
          <Muted>For when you’re all in one place. Take turns on this phone, with everyone’s answers hidden in between. Nothing leaves it.</Muted>
          {names.map((n, i) => <Row key={i}><Input label={`Name ${i + 1}`} placeholder={i ? 'First name' : 'Your first name'} value={n} maxLength={24} onChangeText={(x) => setNames(names.map((y, k) => (k === i ? x : y)))} style={{ flex: 1, minWidth: 0 }} />{names.length > 2 && <IconButton icon={X} size={44} label={`Remove ${n || `name ${i + 1}`}`} onPress={() => setNames(names.filter((_, k) => k !== i))} />}</Row>)}
          {names.length < LIMITS.people && <View style={{ alignItems: 'flex-start' }}><Button kind="plain" icon={Plus} title="Add someone" onPress={() => setNames([...names, ''])} /></View>}
        </Col> : <Col gap={10}>
          <Muted>{real ? 'Pick friends here, send a link to anyone else once it’s started, or both.' : `These people are made up, so you can see how it works.${ACCOUNTS ? ' Sign in to decide with real friends.' : ''}`}</Muted>
          {friends.length ? <Row wrap>{friends.map((u) => <Chip key={u.id} role="checkbox" title={u.name} on={who.includes(u.id)} onPress={() => toggle(u.id)} />)}</Row>
            : <Muted>{real ? (peopleReady ? 'Friends show up here once you follow each other. Start it, then send anyone else the link.' : 'Finding your friends…') : 'You have no sample friends left. Pass the phone instead.'}</Muted>}
          {!real && ACCOUNTS && <View style={{ alignItems: 'flex-start' }}><Button kind="plain" title="Sign in" onPress={() => router.push('/account')} /></View>}
        </Col>}
      </Section>
      <Section title="What sort of thing?"><Row wrap>{OUTINGS.map((o) => <Chip key={o} title={OUTING[o].title} on={o === outing} onPress={() => setOuting(o)} />)}</Row></Section>
      <Section title="Where?">
        {moving ? <Col><SearchBox label="Find a city" placeholder="Find a city" value={q} onChange={setQ} /><CityResults q={q} onPick={(x) => { setCity(x.id); setMoving(false); setQ(''); }} />{!q && <View style={{ alignItems: 'flex-start' }}><Button kind="plain" title={`Stay in ${c.name}`} onPress={() => setMoving(false)} /></View>}</Col>
          : <Row style={{ justifyContent: 'space-between' }}><T v="item" style={{ flexShrink: 1 }}>{c.name}{c.id === 'shanghai' ? '' : `, ${c.state}`}</T><Button kind="plain" title="Change city" onPress={() => setMoving(true)} /></Row>}
        {!data && failed && <Loading name={c.name} failed retry={retry} />}
      </Section>
      <Section title="When?"><Row wrap><Chip title="Not sure yet" on={!day} onPress={() => setDay(null)} />{days.map((x) => <Chip key={x} title={dayLabel(x)} on={x === day} onPress={() => setDay(x)} />)}</Row></Section>
      <Section title="Give it a name"><Input label="Name, if you like" placeholder="Optional, like “Mom’s birthday”" value={title} maxLength={LIMITS.title} onChangeText={setTitle} /></Section>
    </Page>
  );
}

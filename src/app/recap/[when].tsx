import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { Easing, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useStill } from '@/ui/look';
import { BRAND } from '@/config/brand';
import { city, hood } from '@/data';
import { sitePage } from '@/data/opened';
import { hasPopup, send, whole } from '@/data/send';
import { InviteButton, useExtras } from '@/features/extras';
import { facts } from '@/features/feed';
import { INK, PAINT, SceneArt, sceneFor, SOFT } from '@/features/feed-art';
import { useRecap } from '@/features/feed-recap';
import { factLine, openPlace, PlaceRow } from '@/features/shared';
import { tagOf } from '@/config/tags';
import { toGo } from '@/logic/extras';
import { rankedAs } from '@/logic/ranking';
import { isNow, many, readWhen, recapText, whenName, type Recap, type When } from '@/logic/recap';
import { CATEGORY_LABEL } from '@/types';
import { Art } from '@/ui/art';
import { Share2 } from '@/ui/icons';
import { Button, Col, Muted, Page, Press, Row, Score, Section, T } from '@/ui/kit';
import { useLayout, useTheme } from '@/ui/theme';

const FEW = 6;
/** A month or a year, looked back on. Everything here comes from visits with a date. */
export default function RecapPage() {
  const { when: key } = useLocalSearchParams<{ when: string }>(), when = useMemo(() => readWhen(key), [key]), r = useRecap(when), x = useExtras();
  if (!when || !r) return <Page back><T v="title">There’s no recap here</T><View style={{ alignItems: 'flex-start' }}><Button kind="quiet" title="Back to your feed" onPress={() => router.replace('/feed')} /></View></Page>;
  if (when.month === undefined && !x.open('year')) return <Page back><Hero when={when} line="A year of places on one page" /><Col gap={10}><T v="heading">This one is an extra</T><T>{toGo('year', x.n)} Your months are always here, and so is your whole journal.</T></Col><Col gap={10}><InviteButton /><Button kind="quiet" title="Open your journal" onPress={() => router.push('/journal')} /></Col></Page>;
  if (!r.places.length) return <Page back><Hero when={when} line="Nothing with a date yet" /><T>{isNow(when) ? 'Go somewhere, tap “Been here”, and it shows up in this recap.' : 'If you did go somewhere, write about the visit in your journal with its date and it will show up here.'}</T><Button title={isNow(when) ? 'Find a place' : 'Open your journal'} onPress={() => router.push(isNow(when) ? '/explore' : '/journal')} /></Page>;
  return <Full r={r} />;
}
function Hero({ when, line }: { when: When; line: string }) {
  const { tablet } = useLayout(), t = useTheme(), still = useStill(), k = useSharedValue(still ? 1 : 0), s = sceneFor(when.month), fg = s.fg ?? INK, size = tablet ? 270 : 214;
  useEffect(() => { if (still) k.value = 1; else k.value = withDelay(200, withTiming(1, { duration: 1300, easing: Easing.out(Easing.cubic) })); }, [still, k]);
  return (
    <View style={{ borderRadius: t.radius + 4, overflow: 'hidden', backgroundColor: s.bg, minHeight: tablet ? 270 : 330, padding: tablet ? 28 : 20 }}>
      <View style={{ position: 'absolute', right: 0, bottom: 0 }}><SceneArt scene={s} k={k} size={size} /></View>
      <T bold color={fg}>Your</T><T v="hero" color={fg} style={{ fontSize: tablet ? 60 : 50, lineHeight: tablet ? 64 : 54, maxWidth: tablet ? 400 : undefined }}>{whenName(when)}</T>
      <T bold color={fg} style={{ marginTop: 6, maxWidth: tablet ? 300 : undefined }}>{line}</T>
    </View>
  );
}
function Big({ n, what, bg }: { n: number; what: string; bg: string }) {
  return <View accessible accessibilityLabel={`${n} ${what}`} style={{ flex: 1, borderRadius: 20, backgroundColor: bg, padding: 14, paddingVertical: 12 }}><T v="hero" color={INK} style={{ fontSize: 38, lineHeight: 44 }}>{n}</T><T v="small" bold color={SOFT} lines={1}>{what}</T></View>;
}
function Full({ r }: { r: Recap }) {
  const t = useTheme(), [all, setAll] = useState(false), n = r.places.length, days = r.visits > n ? `${many(r.visits, 'visit')} to ${many(n, 'place')}` : `${many(n, 'place')}${isNow(r.when) ? ' so far' : ''}`, shown = all ? r.places : r.places.slice(0, FEW);
  const word = (k: number, one: string, more: string) => (k === 1 ? one : more), top = r.top, art = top && r.places.find((p) => rankedAs(p) === top.c);
  return (
    <Page back>
      <Hero when={r.when} line={days} />
      <Row gap={10}><Big n={n} what={word(n, 'place', 'places')} bg="#FFC9A8" /><Big n={r.fresh.length} what="new to you" bg="#CDF24E" /><Big n={r.hoods.length} what={word(r.hoods.length, 'area', 'areas')} bg="#A9DDEB" /></Row>
      {r.best && <Section title={r.best.score >= 7 ? 'Your favorite' : 'Your highest score'}><View style={{ borderRadius: t.radius, overflow: 'hidden', backgroundColor: t.c.surface }}><Art category={r.best.place.category} kind={r.best.place.kind} seed={r.best.place.id} height={132} /><View style={{ paddingHorizontal: 14, paddingVertical: 6 }}><PlaceRow place={r.best.place} note={facts(r.best.place)} right={<Score score={r.best.score} size={52} />} /></View></View></Section>}
      {n > 1 && <Section title={top ? 'Mostly' : 'A bit of everything'}>
        {top && art && <Row gap={14} style={{ borderRadius: 20, backgroundColor: PAINT[tagOf(art)], padding: 14 }}><View style={{ width: 84, height: 64, borderRadius: 14, overflow: 'hidden' }}><Art category={art.category} kind={art.kind} seed={art.id} height={64} /></View><View style={{ flex: 1 }}><T v="heading" color={INK}>{CATEGORY_LABEL[top.c]}</T><T v="small" bold color={SOFT}>{top.n} of your {many(n, 'place')}</T></View></Row>}
        <Kinds r={r} />
      </Section>}
      {r.most && <Section title="You kept going back"><PlaceRow place={r.most.place} note={`${many(r.most.n, 'visit')}`} right={<View />} /></Section>}
      <Section title={r.cities.length > 1 ? 'Where you were' : `Around ${city(r.cities[0].id).name}`}>
        {r.cities.length > 1 && <Row wrap gap={8}>{r.cities.map((c) => <Pill key={c.id} title={city(c.id).name} n={c.n} onPress={() => router.push({ pathname: '/city/[id]', params: { id: c.id } })} strong />)}</Row>}
        <Row wrap gap={8}>{r.hoods.slice(0, 8).map((h) => <Pill key={h.id} title={hood(h.id).name} n={h.n} onPress={() => router.push({ pathname: '/hood/[id]', params: { id: h.id } })} />)}</Row>
        {r.hoods.length > 8 && <Muted>And {many(r.hoods.length - 8, 'more area', 'more areas')}.</Muted>}
      </Section>
      {(n > 1 || !r.best) && <Section title="Everywhere you went"><View>{shown.map((p) => <PlaceRow key={p.id} place={p} note={factLine(p, r.cities.length > 1)} onPress={() => openPlace(p.id)} right={r.fresh.includes(p) ? <View style={{ borderRadius: t.pill, backgroundColor: t.c.accent, paddingHorizontal: 10, paddingVertical: 3 }}><T v="small" bold color={t.c.onAccent}>New</T></View> : <View />} />)}</View>{n > shown.length && <Button kind="quiet" title={`Show all ${n}`} onPress={() => setAll(true)} />}</Section>}
      <ShareRecap r={r} />
    </Page>
  );
}
/** One bar, split by kind of outing. */
function Kinds({ r }: { r: Recap }) {
  const t = useTheme(), n = r.places.length, paint = (c: string) => PAINT[tagOf(r.places.find((p) => rankedAs(p) === c) ?? r.places[0])];
  return <Col gap={10}>{r.kinds.length > 1 && <View style={{ flexDirection: 'row', height: 14, gap: 3 }}>{r.kinds.map((x) => <View key={x.c} style={{ flex: x.n / n, borderRadius: 7, backgroundColor: paint(x.c) }} />)}</View>}<Row wrap gap={14}>{r.kinds.map((x) => <Row key={x.c} gap={6}><View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: paint(x.c) }} /><T v="small" bold>{CATEGORY_LABEL[x.c]}</T><T v="small" color={t.c.muted}>{x.n}</T></Row>)}</Row></Col>;
}
function Pill({ title, n, onPress, strong }: { title: string; n: number; onPress: () => void; strong?: boolean }) {
  const t = useTheme();
  return <Press role="link" label={`${title}, ${many(n, 'place')}`} onPress={onPress} style={{ borderRadius: t.pill, paddingHorizontal: 14, backgroundColor: strong ? t.c.accent : t.c.surface }}><T v="small" bold color={strong ? t.c.onAccent : t.c.ink}>{title}  {n}</T></Press>;
}
/** Shows the words before they go anywhere. */
function ShareRecap({ r }: { r: Recap }) {
  const t = useTheme(), message = { text: recapText(r, BRAND.name, (id) => hood(id).name), url: sitePage() }, [how, setHow] = useState<'popup' | 'copied' | 'failed'>('popup');
  return (
    <Section title="Send it to someone">
      <View style={{ alignSelf: 'flex-start', maxWidth: 420, borderRadius: 20, borderBottomLeftRadius: 6, backgroundColor: t.c.surface, padding: 14 }}><T style={{ userSelect: how === 'failed' ? 'text' : undefined }}>{how === 'failed' ? whole(message) : message.text}</T></View>
      <Button icon={Share2} title={hasPopup() ? 'Share as a text' : 'Copy as a text'} onPress={() => { void send(message).then(setHow); }} />
      {how !== 'popup' && <T bold center>{how === 'copied' ? 'Copied. Paste it to a friend.' : 'Copy it from the bubble above.'}</T>}
    </Section>
  );
}

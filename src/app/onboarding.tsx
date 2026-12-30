import { router } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useArrival } from '@/data/arrivals';
import { city, useCity } from '@/data';
import { Deck } from '@/features/deck';
import { makeHomeGuide } from '@/features/guide';
import { CityResults, HoodPicker, KindDot, Loading, SearchBox, TasteBars } from '@/features/shared';
import { km } from '@/logic/geo';
import { buildDeck } from '@/logic/itinerary';
import { tasteSummary } from '@/logic/taste';
import { DEMO_FRIENDS, useStore, useTaste } from '@/store';
import { CityMap } from '@/ui/city-map';
import { Check, Plus } from '@/ui/icons';
import { Bar, Button, Col, Input, Muted, Page, Press, Row, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';

/** Only a home and one loved place are needed. Each step past that sharpens the picks, and says how. */
const STEPS = ['you', 'loves', 'nopes', 'swipe', 'taste'] as const;
const FRESH = { favorites: [], least: [], swipes: {} };
export default function Onboarding() {
  const s = useStore(), t = useTheme(), taste = useTaste();
  const [step, setStep] = useState<(typeof STEPS)[number]>('you'), [q, setQ] = useState(''), [moving, setMoving] = useState(false);
  const cityId = s.homeHood.split(':')[0], { data, failed, retry } = useCity(cityId), c = city(cityId);
  // Until a neighborhood is picked in a new city, the one with the most going on stands in.
  const home = data?.hoods.find((h) => h.id === s.homeHood) ?? data?.hoods.reduce((a, b) => (b.count > a.count ? b : a));
  const n = STEPS.indexOf(step);
  const go = (d: number) => { setQ(''); if (n + d < 0) return router.canGoBack() ? router.back() : router.replace({ pathname: '/', params: { stay: '1' } }); if (step === 'you' && home && home.id !== s.homeHood) s.set({ homeHood: home.id });
    // A home and one loved place are all an account needs. Saving from here on means leaving early, or signing in somewhere else, never starts setup again.
    if (step === 'loves' && d > 0 && s.account && !s.onboarded) s.set({ onboarded: true, name: s.name.trim() || 'You' });
    setStep(STEPS[n + d]); };
  // Closest first, so the places you'd actually know come up top.
  const near = useMemo(() => (home && data ? data.places.map((p) => ({ p, d: p.hoodId === home.id ? 0 : km(home, p) })).sort((a, b) => a.d - b.d).map((x) => x.p) : []), [home, data]);
  const deck = useMemo(() => {
    const picked = [...s.favorites, ...s.least];
    const available = near.filter(p => !picked.includes(p.id));
    return buildDeck(available.slice(0, 60), () => 1, 15, available.filter(p => p.category === 'walks').slice(0, 4));
    // The deck is dealt once, when this step opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);
  const onDone = useCallback(() => setStep('taste'), []);
  const finish = () => {
    s.set({ onboarded: true, name: s.name.trim() || 'You', ...(s.account ? {} : DEMO_FRIENDS) });
    const guide = makeHomeGuide(useStore.getState());
    if (guide) s.saveTrip(guide);
    router.replace(useArrival.getState().at ? '/together' : '/feed');
  };
  const top = <Row gap={14}><Button kind="plain" title="Back" onPress={() => go(-1)} /><View style={{ flex: 1 }}><Bar value={(n + 1) / STEPS.length} /></View></Row>;

  if (step === 'you') return (
    <Page footer={<Button title={home ? `I live in ${home.name}` : 'One moment…'} disabled={!home || moving} onPress={() => go(1)} />}>{top}
      <T v="title">Where’s home?</T>
      <Input label="First name" placeholder="First name" value={s.name} onChangeText={(name) => s.set({ name })} autoComplete="given-name" />
      {moving ? <Col><SearchBox label="Find your city" placeholder="Find your city" value={q} onChange={setQ} /><CityResults q={q} onPick={(x) => { s.set({ homeHood: `${x.id}:`, ...FRESH }); setMoving(false); setQ(''); }} />{!q && <View style={{ alignItems: 'flex-start' }}><Button kind="plain" title={`Stay in ${c.name}`} onPress={() => setMoving(false)} /></View>}</Col>
        : <Row style={{ justifyContent: 'space-between' }}><T v="heading">{c.name}{c.id === 'shanghai' ? '' : `, ${c.state}`}</T><Button kind="plain" title="Change city" onPress={() => setMoving(true)} /></Row>}
      {!moving && (data && home ? <>
        <CityMap key={cityId} cityId={cityId} height={300} fill={(h) => (h.id === home.id ? t.c.accent : t.c.land)} onHood={(id) => s.set({ homeHood: id, ...FRESH })} />
        <HoodPicker key={`p${cityId}`} hoods={data.hoods} picked={[home.id]} limit={14} onPick={(id) => s.set({ homeHood: id, ...FRESH })} />
      </> : <Loading name={c.name} failed={failed} retry={retry} />)}
    </Page>
  );
  if (step === 'loves' || step === 'nopes') {
    const key = step === 'loves' ? 'favorites' : 'least', mine = s[key], other = step === 'loves' ? s.least : s.favorites, k = q.trim().toLowerCase();
    const found = near.filter((p) => !other.includes(p.id) && (!k || `${p.name} ${p.kind} ${p.category}`.toLowerCase().includes(k))).slice(0, 24);
    const toggle = (id: string) => s.set({ [key]: mine.includes(id) ? mine.filter((x) => x !== id) : mine.length < 3 ? [...mine, id] : mine });
    return (
      <Page footer={<Button kind={step === 'nopes' && !mine.length ? 'quiet' : 'main'} title={mine.length ? 'Next' : step === 'loves' ? 'Pick at least one' : 'Skip this'} disabled={step === 'loves' && !mine.length} onPress={() => go(1)} />}>{top}
        <Col gap={6}><T v="title">{step === 'loves' ? 'Where would you take a friend?' : 'Anywhere you’d walk right past?'}</T><Muted>{step === 'loves' ? 'One is enough, three is better. These set what we look for first.' : 'Up to three, or none. These keep the wrong kind of place out of your days.'}</Muted></Col>
        <SearchBox label="Search places" placeholder={`Search ${c.name} by name or type`} value={q} onChange={setQ} />
        <View>
          {!found.length && <T color={t.c.muted}>Nothing called “{q}” on our list. Try “noodles” or “park”.</T>}
          {found.map((p) => { const on = mine.includes(p.id); return (
            <Press key={p.id} role="checkbox" selected={on} label={`${p.name}, ${p.kind}`} onPress={() => toggle(p.id)}><Row gap={12} style={{ paddingVertical: 8 }}><KindDot category={p.category} /><View style={{ flex: 1 }}><T v="item" lines={2}>{p.name}</T><Muted lines={1}>{p.kind[0].toUpperCase() + p.kind.slice(1)}{p.address ? `, ${p.address}` : ''}</Muted></View><View style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? t.c.accent : t.c.surface }}>{on ? <Check size={18} color={t.c.onAccent} strokeWidth={3} /> : <Plus size={18} color={t.c.ink} strokeWidth={2.4} />}</View></Row></Press>); })}
        </View>
      </Page>
    );
  }
  if (step === 'swipe') return <Page>{top}<Row style={{ justifyContent: 'space-between' }}><Muted style={{ flex: 1 }}>Each card sharpens your picks a little. Stop whenever you like.</Muted><Button kind="plain" title={Object.keys(s.swipes).length ? 'That’s enough' : 'Skip'} onPress={onDone} /></Row><Deck ask="been" places={deck} onSwipe={(p, x) => s.swipe(p.id, x)} onUndo={(p) => s.swipe(p.id)} onDone={onDone} /></Page>;
  return (
    <Page footer={<Button title="Looks right" onPress={finish} />}>{top}
      <T v="title">{tasteSummary(taste)}</T>
      <TasteBars taste={taste} onChange={(x, v) => s.set({ overrides: { ...s.overrides, [x]: v } })} />
      <Muted>{Object.keys(s.swipes).length ? 'Wrong about something? Nudge it.' : 'This is a first guess from very little. Nudge anything that’s off.'} It keeps learning as you save, skip and visit places, and you can change it any time under You.</Muted>
    </Page>
  );
}

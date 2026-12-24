import { router } from 'expo-router';
import { Check, Plus } from '@/ui/icons';
import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';
import { hood, hoodsOf, placeSource } from '@/data';
import { Deck } from '@/features/deck';
import { PlaceRow, TasteBars } from '@/features/shared';
import { makeHomeGuide } from '@/features/guide';
import { buildDeck } from '@/logic/itinerary';
import { tasteSummary } from '@/logic/taste';
import { DEMO_FRIENDS, useStore, useTaste } from '@/store';
import { CityMap } from '@/ui/city-map';
import { Bar, Button, Chip, Col, Input, Muted, Page, Row, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';

const STEPS = ['you', 'loves', 'nopes', 'swipe', 'taste'] as const;
export default function Onboarding() {
  const s = useStore(), t = useTheme(), taste = useTaste();
  const [step, setStep] = useState<(typeof STEPS)[number]>('you');
  const [q, setQ] = useState('');
  const hoods = hoodsOf('queens');
  const n = STEPS.indexOf(step);
  const go = (d: number) => { setQ(''); if (n + d < 0) router.back(); else setStep(STEPS[n + d]); };
  const home = useMemo(() => placeSource.inHoods([s.homeHood]), [s.homeHood]);
  const everywhere = useMemo(() => placeSource.inHoods(hoods.map((h) => h.id)), [hoods]);
  const deck = useMemo(() => {
    const picked = [...s.favorites, ...s.least];
    const rest = everywhere.filter((p) => !picked.includes(p.id));
    return [...buildDeck(rest.filter((p) => p.hoodId === s.homeHood), () => 1, 10), ...buildDeck(rest.filter((p) => p.hoodId !== s.homeHood), () => 1, 5)];
    // The deck is dealt once, when this step opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);
  const onDone = useCallback(() => setStep('taste'), []);
  const finish = () => {
    s.set({ onboarded: true, name: s.name.trim() || 'You', ...DEMO_FRIENDS });
    s.saveTrip(makeHomeGuide(useStore.getState()));
    router.replace('/home');
  };
  const top = <Row gap={14}><Button kind="plain" title="Back" onPress={() => go(-1)} /><View style={{ flex: 1 }}><Bar value={(n + 1) / STEPS.length} /></View></Row>;

  if (step === 'you') return (
    <Page footer={<Button title="That’s me" onPress={() => go(1)} />}>{top}
      <T v="title">Where’s home?</T>
      <Input label="First name" placeholder="First name" value={s.name} onChangeText={(name) => s.set({ name })} autoComplete="given-name" />
      <Col><Muted>Home city: Queens, New York. More home cities later.</Muted><Row wrap>{hoods.map((h) => <Chip key={h.id} title={h.name} on={s.homeHood === h.id} onPress={() => s.set({ homeHood: h.id, favorites: [], least: [], swipes: {} })} />)}</Row></Col>
      <CityMap hoods={hoods} height={270} fill={(h) => (h.id === s.homeHood ? t.c.levels[2] : t.c.accentSoft)} onHood={(id) => s.set({ homeHood: id, favorites: [], least: [], swipes: {} })} />
      <T>{hood(s.homeHood).name}. {hood(s.homeHood).line}</T>
    </Page>
  );
  if (step === 'loves' || step === 'nopes') {
    const key = step === 'loves' ? 'favorites' : 'least', mine = s[key], other = step === 'loves' ? s.least : s.favorites;
    const found = (q ? everywhere : home).filter((p) => !other.includes(p.id) && `${p.name} ${p.kind} ${p.category}`.toLowerCase().includes(q.trim().toLowerCase()));
    const toggle = (id: string) => s.set({ [key]: mine.includes(id) ? mine.filter((x) => x !== id) : mine.length < 3 ? [...mine, id] : mine });
    return (
      <Page footer={<Button title={mine.length === 3 ? 'Next' : `Pick ${3 - mine.length} more`} disabled={mine.length < 3} onPress={() => go(1)} />}>{top}
        <Col gap={6}><T v="title">{step === 'loves' ? 'Three places you’d take a friend' : 'Three you’d walk right past'}</T><Muted>{step === 'loves' ? 'The ones you’re a little smug about.' : 'No hard feelings. We won’t tell them.'}</Muted></Col>
        <Input label="Search places" placeholder="Search by name or type" value={q} onChangeText={setQ} autoCorrect={false} />
        <View>
          {!found.length && <T color={t.c.muted}>Nothing called “{q}” in the demo list. Try “noodles” or “park”.</T>}
          {found.map((p) => { const on = mine.includes(p.id); return <PlaceRow key={p.id} place={p} note={p.blurb} onPress={() => toggle(p.id)} right={<View style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? t.c.accent : t.c.surface }}>{on ? <Check size={18} color={t.c.onAccent} strokeWidth={3} /> : <Plus size={18} color={t.c.ink} strokeWidth={2.6} />}</View>} />; })}
        </View>
      </Page>
    );
  }
  if (step === 'swipe') return <Page>{top}<Deck places={deck} onSwipe={(p, x) => s.swipe(p.id, x)} onUndo={(p) => s.swipe(p.id)} onDone={onDone} /></Page>;
  return (
    <Page footer={<Button title="Looks right" onPress={finish} />}>{top}
      <T v="title">{tasteSummary(taste)}</T>
      <TasteBars taste={taste} onChange={(c, v) => s.set({ overrides: { ...s.overrides, [c]: v } })} />
      <Muted>Wrong about something? Nudge it. You can change this any time in Profile.</Muted>
    </Page>
  );
}

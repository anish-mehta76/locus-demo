import { router } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';
import { categoryOf, city, hood, place, useCity } from '@/data';
import { ACCOUNTS } from '@/data/account';
import { ChallengesFold } from '@/features/challenges';
import { ListsFold } from '@/features/collections';
import { JournalFold } from '@/features/journal';
import { makeHomeGuide } from '@/features/guide';
import { Fold, PlacesPanel } from '@/features/places-panel';
import { RankSheet } from '@/features/rank';
import { StatusLine, TasteBars } from '@/features/shared';
import { MarkFacts, TasteMark } from '@/features/taste-mark';
import { scoreOf } from '@/logic/ranking';
import { tasteSummary } from '@/logic/taste';
import type { Visit } from '@/logic/visits';
import { useBeenHoods, useStore, useTaste, useTasteTrend, visitedIn } from '@/store';
import { unblockEveryone } from '@/store/friends';
import { deleteEverything, signOut, startOver, useSync } from '@/store/sync';
import type { Hood, Privacy } from '@/types';
import { Button, Col, Muted, Page, Press, Row, Segments, Sheet, T } from '@/ui/kit';
import { useLayout, useTheme } from '@/ui/theme';

const SEEN_BY: Record<Privacy, string> = { everyone: 'Everyone', friends: 'Friends', me: 'Only me' };
export default function Profile() {
  const s = useStore(), sync = useSync(), t = useTheme(), taste = useTaste(), { wide, width, gutter } = useLayout();
  const home = hood(s.homeHood), hoods = useBeenHoods(), [edit, setEdit] = useState(false), [gone, setGone] = useState(false), [over, setOver] = useState(false), [busy, setBusy] = useState(false), [thin, setThin] = useState(false), [doing, setDoing] = useState<string | null>(null), [problem, setProblem] = useState('');
  useCity(home.cityId); // brings in the counts below for someone who hasn't set up yet
  const been = useMemo(() => s.checkins.flatMap((id): Visit[] => { const p = place(id); return p ? [{ place: p, score: scoreOf(s.ranking, id, categoryOf) }] : []; }), [s.checkins, s.ranking]);
  const wants = useMemo(() => s.wants.flatMap((id) => place(id) ?? []), [s.wants]);
  const visited = useMemo(() => been.map((v) => v.place), [been]), loved = useMemo(() => [...new Set([...s.ranking.great, ...s.favorites])].flatMap((id) => place(id) ?? []), [s.ranking.great, s.favorites]), trend = useTasteTrend();
  const level = useMemo(() => new Map(hoods.map((h) => [h.id, h.s.level])), [hoods]);
  const fill = useCallback((h: Hood) => { const n = level.get(h.id); return n === undefined ? t.c.land : t.c.levels[Math.max(1, n)]; }, [level, t]);
  const guide = s.trips.find((x) => x.guide), plans = s.trips.filter((x) => !x.guide);
  return (
    <Page max={wide ? 1000 : 720}>
      <View style={{ flexDirection: wide ? 'row' : 'column', gap: wide ? 48 : 20, alignItems: wide ? 'center' : undefined }}>
        <TasteMark taste={taste} been={visited} loved={loved} size={Math.min(wide ? 380 : 320, width - gutter * 2)} />
        <Col gap={16} style={{ flex: wide ? 1 : undefined }}>
          <Col gap={4}><T v="title">{s.name || 'You'}</T><T>{tasteSummary(taste)}</T>{!!trend && <T bold>{trend}</T>}<Muted>Local in {home.name}</Muted></Col>
          <MarkFacts been={visited} loved={loved} />
          <Muted>This hill is your taste. It reaches furthest toward what you like most, and changes as you go. Tap a symbol to see what’s behind it.</Muted>
        </Col>
      </View>
      <PlacesPanel been={been} wants={wants} homeCityId={home.cityId} fill={fill} onRank={setDoing} />
      <View>
        <JournalFold />
        <ListsFold />
        <ChallengesFold />
        <Fold title="Neighborhoods" value={hoods.length ? `${hoods.length} explored` : undefined}>
          <View>{hoods.length ? hoods.slice(0, 8).map((h) => <StatusLine key={h.id} hoodId={h.id} s={h.s} />) : <StatusLine hoodId={home.id} s={visitedIn(s.checkins, home.id)} />}</View>
        </Fold>
        <Fold title="Your taste">
          <TasteBars taste={taste} onChange={edit ? (c, n) => s.set({ overrides: { ...s.overrides, [c]: n } }) : undefined} />
          <Row gap={20} wrap><Button kind="plain" title={edit ? 'Done' : 'Adjust'} onPress={() => setEdit(!edit)} />{!!Object.keys(s.overrides).length && <Button kind="plain" title="Go back to what your swipes say" onPress={() => s.set({ overrides: {} })} />}</Row>
        </Fold>
        <Fold title="Plans" value={plans.length ? `${plans.length} saved` : undefined}>
          {plans.map((x) => <Press key={x.id} label={`Open ${x.title}`} onPress={() => router.push({ pathname: '/trip/[id]', params: { id: x.id } })}><T v="item">{x.title}</T><Muted>{x.plan.stops.length} stops in {city(x.cityId).name}</Muted></Press>)}
          {!plans.length && <T>None yet. Plan a day and it lands here.</T>}
        </Fold>
        <Fold title="Your home guide" value={guide ? `${guide.plan.stops.length} stops` : undefined}>
          {guide ? <Press label={`Open ${guide.title}`} onPress={() => router.push({ pathname: '/trip/[id]', params: { id: guide.id } })}><T v="item">{guide.title}</T><Muted>{guide.plan.stops.length} stops, {guide.guide}</Muted></Press>
            : <><T>Turn your favorite {home.name} places into a day you can send to visitors.</T><Button title="Make the guide" onPress={() => { const g = makeHomeGuide(s); if (g) { s.saveTrip(g); router.push({ pathname: '/trip/[id]', params: { id: g.id } }); } else setThin(true); }} />{thin && <Muted>There aren’t enough places on the {home.name} list for a full day yet.</Muted>}</>}
        </Fold>
        <Fold title="Who sees your map and lists" value={SEEN_BY[s.privacy]}>
          <Segments label="Who sees your map and lists" value={s.privacy} onChange={(privacy) => s.set({ privacy })} options={[{ id: 'everyone', title: 'Everyone' }, { id: 'friends', title: 'Friends' }, { id: 'me', title: 'Only me' }]} />
          <Muted>Your scores can still count in big anonymous averages. Your name never shows to anyone you haven’t picked here.</Muted>
        </Fold>
        <Fold title="Account" value={sync.username ? `@${sync.username}` : undefined}>
          {ACCOUNTS && <Row style={{ justifyContent: 'space-between' }}><View style={{ flex: 1 }}><T v="item">{sync.username ? `@${sync.username}` : 'Only on this device'}</T><Muted>{sync.username ? sync.line : 'Make an account to keep your places if you switch phones.'}</Muted></View><Button kind="quiet" title={sync.username ? 'Manage' : 'Sign in'} onPress={() => router.push('/account')} /></Row>}
          {!!s.blocked.length && <Button kind="quiet" title={`Unblock everyone (${s.blocked.length})`} onPress={() => unblockEveryone().catch(() => setProblem('That didn’t go through. Try again in a moment.'))} />}
          <Row gap={20} wrap><Button kind="plain" title="Privacy" onPress={() => router.push('/privacy')} /><Button kind="plain" title="Terms" onPress={() => router.push('/terms')} /><Button kind="plain" title="Start over" onPress={() => { setProblem(''); setOver(true); }} /><Button kind="plain" title="Delete account" onPress={() => { setProblem(''); setGone(true); }} /></Row>
        </Fold>
      </View>
      {doing && <RankSheet placeId={doing} open onClose={() => setDoing(null)} />}
      <Sheet open={over} onClose={() => !busy && setOver(false)} title="Are you sure you want to start over?">
        <T>This erases your taste, check-ins, ratings, tips, saved places, lists, journal and photos, challenges, plans and guides{sync.username ? ' on every device you use' : ' on this device'}. It can’t be undone.</T>
        {!!sync.username && <T>You keep your account: your username, email, password, friends, shared lists and who you’ve blocked. You’ll have to set up again before anything shows on any device.</T>}
        {!!sync.username && <T bold>Only leaving this device? Sign out instead. Everything comes back when you sign in again.</T>}
        <Button title="Keep everything" disabled={busy} onPress={() => setOver(false)} />
        {!!sync.username && <Button kind="quiet" title="Sign out instead" disabled={busy} onPress={() => { setBusy(true); setProblem(''); signOut().then(() => { setOver(false); router.replace('/'); }, (e) => setProblem(e?.code === 'photos_waiting' ? 'Some journal photos aren’t in your account yet, and signing out would lose them. Tap it again to leave without them.' : 'We couldn’t save your latest changes, so you’re still signed in. Check your connection and try again.')).finally(() => setBusy(false)); }} />}
        <Button kind="quiet" title={busy ? 'One moment…' : 'Yes, erase and start over'} disabled={busy} onPress={() => { setBusy(true); setProblem(''); startOver().then(() => { setOver(false); router.replace(sync.username ? '/onboarding' : '/'); }, () => setProblem('That didn’t go through, so nothing was erased. Check your connection and try again.')).finally(() => setBusy(false)); }} />
        {!!problem && <T>{problem}</T>}
      </Sheet>
      <Sheet open={gone} onClose={() => setGone(false)} title="Delete your account?"><T>This erases your taste, check-ins, lists, journal, photos, friends and plans. It can’t be undone.</T><Button title="Delete everything" onPress={() => deleteEverything().then(() => { setGone(false); router.replace('/'); }, () => setProblem('That didn’t go through, so nothing was deleted. Check your connection and try again.'))} />{!!problem && <T>{problem}</T>}<Button kind="quiet" title="Keep it" onPress={() => setGone(false)} /></Sheet>
    </Page>
  );
}

import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { categoryOf, cityData, cityOfPlace, loadCity, place } from '@/data';
import { ACCOUNTS } from '@/data/account';
import { MyPhotos } from '@/features/my-photos';
import { Avatar, factLine, homeCity, KindDot, openPlace } from '@/features/shared';
import { dayLine, dayOf, firstOf, markerOf, mergeItems, myActivity, sampleActivity, says, type FeedItem, type Filter } from '@/logic/feed';
import { canSee } from '@/logic/ratings';
import { scoreOf } from '@/logic/ranking';
import { useStore, useWorld } from '@/store';
import { moreFeed, openFeed, reportActivity, retryFeed, shareActivity, useFeed, type FeedKey } from '@/store/feed';
import { blockPerson, refreshPeople } from '@/store/friends';
import { usePeople } from '@/store/people';
import type { Place } from '@/types';
import { Bookmark, Heart, Lock, MoreHorizontal, Repeat, Users } from '@/ui/icons';
import { Button, Col, IconButton, Muted, Press, Row, Score, Section, Sheet, T, useNearEnd } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
import { useTrickle } from '@/ui/trickle';

/** The price stays with the word before it, so it never wraps onto a line of its own. */
export const facts = (p: Place) => factLine(p, true).replace(/, ([^,]+)$/, ',\u00a0$1');
const OFFLINE = 'That didn’t go through. Check your connection and try again.';
/** Reads each city in a list. Whatever has loaded can be shown while the rest is on its way. */
function useCities(ids: string[]) {
  const key = [...new Set(ids)].sort().join(), [done, setDone] = useState<{ key: string; failed: boolean }>({ key: '', failed: false }), [tries, setTries] = useState(0);
  useEffect(() => {
    let here = true;
    void Promise.allSettled(key ? key.split(',').map(loadCity) : []).then((r) => { if (here) setDone({ key, failed: r.some((x) => x.status === 'rejected') }); });
    return () => { here = false; };
  }, [key, tries]);
  return { ready: done.key === key, failed: done.key === key && done.failed, retry: useCallback(() => { setDone({ key: '?', failed: false }); setTries((n) => n + 1); }, []) };
}

const START = 20;
/** The feed from the database, or made up on the device for the sample friends. */
function useFriendFeed(filter: Filter, /** One person's part of it. */ only?: string) {
  const real = useStore((s) => !!s.account), w = useWorld(), checkins = useStore((s) => s.checkins), homeHood = useStore((s) => s.homeHood), reported = useStore((s) => s.reported);
  const owner = useStore((s) => s.account?.owner), key: FeedKey = only ? `@${only}` : filter, page = useFeed((s) => (s.owner === owner ? s.by[key] : undefined)), people = usePeople((s) => s.ready), noPeople = usePeople((s) => s.failed);
  const today = dayOf(new Date()), [shown, setShown] = useState<Partial<Record<Filter, number>>>({}), limit = shown[filter] ?? START;
  useEffect(() => { if (real && people) void openFeed(key); }, [real, people, key]);

  const samples = useMemo(() => (real ? [] : (only ? [only] : [...w.friendIds]).flatMap((id) => (canSee(w, id) ? w.user(id) ?? [] : []))), [real, w, only]);
  const theirs = useCities(real ? [] : [homeCity(homeHood).id, ...samples.map((u) => u.cityId)]);
  const jobs = useMemo(() => (real || !theirs.ready ? null : samples.map((u) => () => {
    const near = [...new Set([homeCity(homeHood).id, u.cityId])].flatMap((c) => { const d = cityData(c); return d ? [d.places] : []; });
    return sampleActivity(u, near, checkins, today);
  })), [real, theirs.ready, samples, homeHood, checkins, today]);
  const { out, done } = useTrickle<FeedItem[]>(jobs), made = useMemo(() => (done ? mergeItems(out.flat()) : []), [out, done]);

  const mock = useMemo(() => firstOf(made, filter, limit), [made, filter, limit]);
  // Someone may have been blocked or unfriended, or something reported, since this was read.
  const items = useMemo(() => (real ? page?.items ?? [] : mock.items).flatMap((i): FeedItem[] => {
    if ((only ? i.userId !== only : !w.friendIds.has(i.userId)) || !canSee(w, i.userId)) return [];
    if (!reported.includes(`${i.userId}|${i.placeId}`)) return [i];
    const quiet = { ...i }; delete quiet.tip; delete quiet.entries;
    return says(quiet) ? [quiet] : [];
  }), [real, page, mock, w, reported, only]);
  const nameOf = (id: string) => w.user(id)?.name ?? 'A friend';
  if (!real) return { real, nameOf, items, today, friends: w.friendIds.size, waiting: !!samples.length && !done && !theirs.failed, failed: theirs.failed, more: mock.more, at: `${limit}`, retry: theirs.retry, next: () => setShown({ ...shown, [filter]: limit + START }) };
  return {
    real, nameOf, items, today, friends: w.friendIds.size, waiting: people ? !page || page.state === 'loading' : !noPeople, failed: people ? page?.state === 'failed' : noPeople, more: !!page?.next, /** Where the next part starts. */ at: page?.next ?? '',
    retry: () => { if (people) void retryFeed(key); else void refreshPeople().catch(() => undefined); }, next: () => void moreFeed(key),
  };
}

/** Your own switch. It says what friends will see before it can be turned on, and it starts off. */
export function ShareCard({ compact }: { compact?: boolean }) {
  const t = useTheme(), on = useStore((s) => s.activity), hidden = useStore((s) => s.privacy === 'me'), anyone = useStore((s) => s.privacy === 'everyone'), real = useStore((s) => !!s.account), [failed, setFailed] = useState(false);
  // What the account last agreed to. Until it matches, friends still get the old answer.
  const late = useStore((s) => !!s.account?.base && !!s.account.base.activity !== s.activity);
  const flip = () => { setFailed(false); shareActivity(!on).catch(() => setFailed(true)); };
  if (compact && on && !failed) return null;
  const line = failed && late && <T>{on ? 'We couldn’t reach your account, so nobody can see this yet. We’ll keep trying.' : 'We couldn’t reach your account, so your followers may still see your activity for now. We’ll keep trying.'}</T>;
  const box = { backgroundColor: t.c.surface, borderRadius: t.radius, padding: 18 };
  if (compact) return (
    <Col gap={8} style={box}>
      <T v="item">{on ? 'Your activity is on' : 'Your activity is off'}</T>
      {!on && <Muted>Turn it on and your followers see the places you went, ranked and saved over the last 60 days, with the day. They also see your tips and any visits you share from your journal.</Muted>}
      {line}
      <Row wrap gap={18}><Button kind="plain" title={on ? 'Turn off' : 'Turn on'} onPress={flip} /><Button kind="plain" title="What they see" onPress={() => router.push('/settings')} /></Row>
    </Col>
  );
  return (
    <Col gap={12} style={box}>
      <Row gap={10}>{on ? <Users size={20} color={t.c.ink} strokeWidth={2.2} /> : <Lock size={20} color={t.c.ink} strokeWidth={2.2} />}<T v="heading" style={{ flexShrink: 1 }}>{on ? 'Your followers can see your activity' : 'Your activity is off'}</T></Row>
      <T>{on ? 'This is what they see from the last 60 days:' : 'Nobody sees when you do things. If you turn this on, your followers will see this from the last 60 days, including what you’ve already done:'}</T>
      <Col gap={4}>
        <T>• Places you went or went back to, and which day</T>
        <T>• Places you ranked or saved to go, which day, your scores and your tips</T>
        <T>• For visits you share from your journal: your note, what stood out, your photos and if you’d go back</T>
      </Col>
      <Muted>They never see the time of day or who you were with. What you write about a visit stays private unless you share it, but the visit itself still shows as a place you went.</Muted>
      {hidden && <T>Your profile is set to “Only me”, so your followers won’t see any of this until you change that above.</T>}
      {anyone && <T>Your profile is set to “Everyone”, so anyone can follow you and see this.</T>}
      {!real && <Muted>You’re not signed in, so nobody sees anything yet. Your choice comes with you when you sign in.</Muted>}
      {line}
      <View style={{ alignItems: 'flex-start' }}><Button kind={on ? 'quiet' : 'main'} title={on ? 'Turn off' : 'Turn on'} onPress={flip} /></View>
    </Col>
  );
}

/** One thing someone did, whole in itself: who and when, then the place. `solo` is for a page that's all one person's, where their name is already at the top. */
function Item({ i, p, name, today, onReport, solo }: { i: FeedItem; p: Place; name: string; today: string; onReport?: () => void; solo?: boolean }) {
  const t = useTheme(), been = useStore((s) => s.checkins.includes(p.id)), saved = useStore((s) => s.wants.includes(p.id)), toggle = useStore((s) => s.toggleWant);
  const mine = i.userId === 'me', day = dayLine(i.day, today), mark = markerOf(i), words = !!i.tip || !!i.entries?.some((e) => e.note || e.best?.length || e.again || e.photos?.length || e.private);
  const marker = mark && <Row gap={4}>{mark === 'Went back' ? <Repeat size={13} color={t.c.muted} strokeWidth={2.4} /> : <Bookmark size={13} color={t.c.muted} strokeWidth={2.4} />}<Muted lines={1}>{mine && mark === 'Wants to go' ? 'Want to go' : mark}</Muted></Row>;
  return (
    <View style={{ backgroundColor: t.c.surface, borderRadius: t.radius, paddingHorizontal: 14, paddingTop: solo ? 8 : 6, paddingBottom: words ? 14 : 8 }}>
      {!solo && <Row gap={10} style={{ justifyContent: 'space-between' }}>
        <Press role="link" label={`${name}, ${day}. Open ${name}’s page`} onPress={() => router.push({ pathname: '/friend/[id]', params: { id: i.userId } })} style={{ flexShrink: 1 }}><Row gap={9}><Avatar id={i.userId} size={30} /><T v="small" lines={1} style={{ flexShrink: 1 }}><T v="small" bold>{name}</T><T v="small" color={t.c.muted}>{`  ·  ${day}`}</T></T></Row></Press>
        {marker}
      </Row>}
      <Row gap={6}>
        <Press role="link" label={`${p.name}, ${factLine(p, true)}. ${name} ${says(i, mine)}, ${day}${i.score === undefined ? '' : `. Score ${i.score.toFixed(1)}`}`} onPress={() => openPlace(p.id)} style={{ flex: 1, minWidth: 0 }}>
          <Row gap={12} style={{ paddingVertical: 6 }}>
            <KindDot kind={p.kind} size={42} />
            <View style={{ flex: 1, minWidth: 0 }}>{solo && <Row gap={10}><T v="small" bold color={t.c.muted}>{day}</T>{marker}</Row>}<T v="item" lines={2} style={{ lineHeight: 22 }}>{p.name}</T><Muted lines={2}>{facts(p)}</Muted></View>
            {i.score !== undefined && <Score score={i.score} size={42} />}
          </Row>
        </Press>
        {!been && !mine && <Press role="checkbox" selected={saved} label={saved ? `Take ${p.name} off your want to go list` : `Want to go to ${p.name}`} onPress={() => toggle(p.id)} style={{ width: 44, height: 44, alignItems: 'center', marginRight: -10 }}><Heart size={21} color={saved ? t.c.route : t.c.ink} fill={saved ? t.c.route : 'none'} strokeWidth={2.2} /></Press>}
      </Row>
      {words && <Row gap={4} style={{ alignItems: 'flex-start', marginTop: 4 }}>
        <Col gap={8} style={{ flex: 1, minWidth: 0 }}>
          {!!i.tip && <T>“{i.tip}”</T>}
          {i.entries?.map((e) => (
            <Col key={e.id} gap={6}>
              {!!e.note && <T>{e.note}</T>}
              {!!e.best?.length && <Muted>What stood out: {e.best.join(', ')}</Muted>}
              {e.again && <Muted>Would go back</Muted>}
              {!!e.photos?.length && <MyPhotos ids={e.photos} owner={mine ? undefined : i.userId} />}
              {e.private && <Row gap={6}><Lock size={13} color={t.c.muted} /><Muted>Only you see this note</Muted></Row>}
            </Col>
          ))}
        </Col>
        {!!onReport && <View style={{ marginRight: -10, marginTop: -10 }}><IconButton icon={MoreHorizontal} label={`Report or block ${name}`} size={44} fill="transparent" onPress={onReport} /></View>}
      </Row>}
    </View>
  );
}
/** Report or block, for anything a friend wrote. */
function ReportSheet({ i, onClose }: { i: FeedItem | null; onClose: () => void }) {
  const w = useWorld(), [failed, setFailed] = useState(false), close = () => { setFailed(false); onClose(); }, run = (job: Promise<unknown>) => { setFailed(false); job.then(close, () => setFailed(true)); };
  return (
    <Sheet open={!!i} onClose={close} title="Something wrong?">
      <T>Reporting hides what they wrote about this place for you. We keep a copy to look into.</T>
      <Button title="Report this" onPress={() => i && run(reportActivity(i.userId, i.placeId))} />
      <Button kind="quiet" title={`Block ${i ? w.user(i.userId)?.name ?? 'them' : ''}`} onPress={() => i && run(blockPerson(i.userId))} />
      {failed && <T>{OFFLINE}</T>}
    </Sheet>
  );
}
const Failed = ({ text, retry }: { text: string; retry: () => void }) => <Col gap={8} style={{ alignItems: 'flex-start' }}><T>{text}</T><Button kind="quiet" title="Try again" onPress={retry} /></Col>;
const SAMPLE = 'Made-up people, real places.', END = 'That’s everything from the last 60 days.';
const EMPTY: Record<Filter, string> = {
  all: 'Nothing from the last 60 days. What people you follow do shows up here once they turn on sharing.', visits: 'No visits from people you follow who share their activity.',
  saved: 'No saved places from people you follow who share their activity.', recommended: 'No recommendations from people you follow who share their activity.',
};

/** Reads on by itself as the bottom comes near, once for each part. After a failure it waits to be asked. */
function useMore(f: ReturnType<typeof useFriendFeed>, c: ReturnType<typeof useCities>, filter: Filter) {
  useNearEnd(f.more && !f.waiting && !f.failed && c.ready && !c.failed ? `${filter}|${f.at}` : null, f.next);
  return f.next;
}
/** One friend's part of the feed, for their page. */
export function PersonFeed({ id, name }: { id: string; name: string }) {
  const f = useFriendFeed('all', id), c = useCities(f.items.map((i) => cityOfPlace(i.placeId))), [open, setOpen] = useState<FeedItem | null>(null), rows = f.items.flatMap((i) => { const p = place(i.placeId); return p ? [{ i, p }] : []; });
  const more = useMore(f, c, 'all');
  return (
    <Col gap={12}>
      {rows.map(({ i, p }) => <Item key={`${i.day}${i.placeId}`} i={i} p={p} name={name} today={f.today} solo onReport={() => setOpen(i)} />)}
      {f.failed || c.failed ? <Failed text={`We couldn’t load what ${name} has been up to.`} retry={f.failed ? f.retry : c.retry} />
        : f.waiting || !c.ready ? <Muted>{rows.length ? 'Loading…' : `Seeing what ${name} has been up to…`}</Muted>
          : f.more ? <Button kind="quiet" title={rows.length ? 'Show more' : 'Look further back'} onPress={more} />
            : rows.length ? <Muted center>{END}</Muted> : <T>{name} hasn’t shared anything from the last 60 days.</T>}
      <ReportSheet i={open} onClose={() => setOpen(null)} />
    </Col>
  );
}
/** Your own, on the You page. */
export function MyFeed() {
  const t = useTheme();
  const checkins = useStore((s) => s.checkins), visits = useStore((s) => s.visits), when = useStore((s) => s.when), wants = useStore((s) => s.wants), tips = useStore((s) => s.tips), journal = useStore((s) => s.journal), ranking = useStore((s) => s.ranking), sharing = useStore((s) => s.activity && s.privacy !== 'me');
  const [limit, setLimit] = useState(8), today = dayOf(new Date()), all = useMemo(() => myActivity({ checkins, visits, when, wants, tips, journal }, (id) => scoreOf(ranking, id, categoryOf)).filter((i) => place(i.placeId)), [checkins, visits, when, wants, tips, journal, ranking]);
  const more = () => setLimit(limit + 12);
  useNearEnd(all.length > limit ? `${limit}` : null, more);
  return (
    <Section title="Your activity" action={<Press label={sharing ? 'Your followers can see this. Change who sees it' : 'Only you can see this. Change who sees it'} onPress={() => router.push('/settings')}><Row gap={6}>{sharing ? <Users size={15} color={t.c.muted} /> : <Lock size={15} color={t.c.muted} />}<Muted>{sharing ? 'Followers see the last 60 days' : 'Only you'}</Muted></Row></Press>}>
      {all.length ? <Col gap={12}>{all.slice(0, limit).map((i) => <Item key={`${i.day}${i.placeId}`} i={i} p={place(i.placeId)!} name="You" today={today} solo />)}</Col> : <Col gap={10} style={{ alignItems: 'flex-start' }}><T>Nothing yet. Open a place you’ve been to and tap “Been here”.</T><Button kind="quiet" title="Find a place" onPress={() => router.replace('/explore')} /></Col>}
      {all.length > limit && <Button kind="quiet" title="Show more" onPress={more} />}
    </Section>
  );
}
/** After how many items each of the other cards comes. */
const PAUSES = [2, 5, 9];
/** Everyone's activity as one stream, newest first, read on as they scroll until it ends. `between` are other things to look at along the way. */
export function FeedList({ filter, between = [] }: { filter: Filter; between?: ReactNode[] }) {
  const f = useFriendFeed(filter), c = useCities(f.items.map((i) => cityOfPlace(i.placeId))), [open, setOpen] = useState<FeedItem | null>(null), more = useMore(f, c, filter);
  const rows = f.items.flatMap((i) => { const p = place(i.placeId); return p ? [{ i, p }] : []; }), stream: ReactNode[] = [], settled = !!rows.length || (!f.waiting && c.ready);
  const pause = (k: number) => stream.push(<View key={`between${k}`} style={{ paddingVertical: 10 }}>{between[k]}</View>);
  rows.forEach(({ i, p }, n) => { stream.push(<Item key={`${i.day}${i.userId}${i.placeId}`} i={i} p={p} name={f.nameOf(i.userId)} today={f.today} onReport={() => setOpen(i)} />); between.forEach((_, k) => { if (PAUSES[k] === n + 1) pause(k); }); });
  // A short feed still gets the rest of them.
  if (settled) between.forEach((_, k) => { if (PAUSES[k] > rows.length) pause(k); });
  const none = !f.failed && !f.waiting && c.ready && !f.more && !rows.length;
  return (
    <Col gap={12}>
      {none && (!f.friends ? <Col gap={10} style={{ alignItems: 'flex-start' }}><T>Follow a friend, and what they choose to share will show up here.</T><Button kind="quiet" title="Find friends" onPress={() => router.replace('/friends')} /></Col> : !c.failed && <T>{EMPTY[filter]}</T>)}
      {!f.real && !!rows.length && <Muted>{SAMPLE}</Muted>}
      {stream}
      {c.failed && <Failed text="We couldn’t load some of these places." retry={c.retry} />}
      {f.failed ? <Failed text="We couldn’t load your feed." retry={f.retry} />
        : f.waiting || !c.ready ? <Muted center={!!rows.length}>{rows.length ? 'Loading…' : 'Seeing what your friends have been up to…'}</Muted>
          : f.more ? <Button kind="quiet" title="Show more" onPress={more} /> : !!rows.length && <Muted center>{END}</Muted>}
      {ACCOUNTS && !f.real && <Row style={{ justifyContent: 'space-between' }}><Muted style={{ flex: 1 }}>Sign in to see what real friends share.</Muted><Button kind="plain" title="Sign in" onPress={() => router.push('/account')} /></Row>}
      <ReportSheet i={open} onClose={() => setOpen(null)} />
    </Col>
  );
}

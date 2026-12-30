import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { cityData, cityOfPlace, loadCity, place } from '@/data';
import { ACCOUNTS } from '@/data/account';
import { MyPhotos } from '@/features/my-photos';
import { Avatar, homeCity, openPlace, PlaceRow } from '@/features/shared';
import { dayLine, dayOf, firstOf, groupDays, mergeItems, sampleActivity, says, type FeedItem, type Filter } from '@/logic/feed';
import { canSee } from '@/logic/ratings';
import { useStore, useWorld } from '@/store';
import { moreFeed, openFeed, reportActivity, retryFeed, shareActivity, useFeed } from '@/store/feed';
import { blockPerson, refreshPeople } from '@/store/friends';
import { usePeople } from '@/store/people';
import type { Place } from '@/types';
import { Heart, Lock, MoreHorizontal, Users } from '@/ui/icons';
import { Button, Col, IconButton, Muted, Press, Row, Score, Section, Sheet, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';
import { useTrickle } from '@/ui/trickle';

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
function useFriendFeed(filter: Filter) {
  const real = useStore((s) => !!s.account), w = useWorld(), checkins = useStore((s) => s.checkins), homeHood = useStore((s) => s.homeHood), reported = useStore((s) => s.reported);
  const owner = useStore((s) => s.account?.owner), page = useFeed((s) => (s.owner === owner ? s.by[filter] : undefined)), people = usePeople((s) => s.ready), noPeople = usePeople((s) => s.failed);
  const today = dayOf(new Date()), [shown, setShown] = useState<Partial<Record<Filter, number>>>({}), limit = shown[filter] ?? START;
  useEffect(() => { if (real && people) void openFeed(filter); }, [real, people, filter]);

  const samples = useMemo(() => (real ? [] : [...w.friendIds].flatMap((id) => (canSee(w, id) ? w.user(id) ?? [] : []))), [real, w]);
  const theirs = useCities(real ? [] : [homeCity(homeHood).id, ...samples.map((u) => u.cityId)]);
  const jobs = useMemo(() => (real || !theirs.ready ? null : samples.map((u) => () => {
    const near = [...new Set([homeCity(homeHood).id, u.cityId])].flatMap((c) => { const d = cityData(c); return d ? [d.places] : []; });
    return sampleActivity(u, near, checkins, today);
  })), [real, theirs.ready, samples, homeHood, checkins, today]);
  const { out, done } = useTrickle<FeedItem[]>(jobs), made = useMemo(() => (done ? mergeItems(out.flat()) : []), [out, done]);

  const mock = useMemo(() => firstOf(made, filter, limit), [made, filter, limit]);
  // Someone may have been blocked or unfriended, or something reported, since this was read.
  const items = useMemo(() => (real ? page?.items ?? [] : mock.items).flatMap((i): FeedItem[] => {
    if (!w.friendIds.has(i.userId) || !canSee(w, i.userId)) return [];
    if (!reported.includes(`${i.userId}|${i.placeId}`)) return [i];
    const quiet = { ...i }; delete quiet.tip; delete quiet.entries;
    return says(quiet) ? [quiet] : [];
  }), [real, page, mock, w, reported]);
  const nameOf = (id: string) => w.user(id)?.name ?? 'A friend';
  if (!real) return { real, nameOf, items, today, friends: w.friendIds.size, waiting: !!samples.length && !done && !theirs.failed, failed: theirs.failed, more: mock.more, retry: theirs.retry, next: () => setShown({ ...shown, [filter]: limit + START }) };
  return {
    real, nameOf, items, today, friends: w.friendIds.size, waiting: people ? !page || page.state === 'loading' : !noPeople, failed: people ? page?.state === 'failed' : noPeople, more: !!page?.next,
    retry: () => { if (people) void retryFeed(filter); else void refreshPeople().catch(() => undefined); }, next: () => void moreFeed(filter),
  };
}

/** Your own switch. It says what friends will see before it can be turned on, and it starts off. */
export function ShareCard({ compact }: { compact?: boolean }) {
  const t = useTheme(), on = useStore((s) => s.activity), hidden = useStore((s) => s.privacy === 'me'), real = useStore((s) => !!s.account), [failed, setFailed] = useState(false);
  // What the account last agreed to. Until it matches, friends still get the old answer.
  const late = useStore((s) => !!s.account?.base && !!s.account.base.activity !== s.activity);
  const flip = () => { setFailed(false); shareActivity(!on).catch(() => setFailed(true)); };
  if (compact && on && !failed) return null;
  const line = failed && late && <T>{on ? 'We couldn’t reach your account, so friends can’t see this yet. We’ll keep trying.' : 'We couldn’t reach your account, so friends may still see your activity for now. We’ll keep trying.'}</T>;
  const box = { backgroundColor: t.c.surface, borderRadius: t.radius, padding: 18 };
  if (compact) return (
    <Col gap={8} style={box}>
      <T v="item">{on ? 'Your activity is on' : 'Your activity is off'}</T>
      {!on && <Muted>Turn it on and friends see the places you went, ranked and saved over the last 60 days, with the day. They also see your tips and any visits you share from your journal.</Muted>}
      {line}
      <Row wrap gap={18}><Button kind="plain" title={on ? 'Turn off' : 'Turn on'} onPress={flip} /><Button kind="plain" title="What friends see" onPress={() => router.push('/feed')} /></Row>
    </Col>
  );
  return (
    <Col gap={12} style={box}>
      <Row gap={10}>{on ? <Users size={20} color={t.c.ink} strokeWidth={2.2} /> : <Lock size={20} color={t.c.ink} strokeWidth={2.2} />}<T v="heading" style={{ flexShrink: 1 }}>{on ? 'Friends can see your activity' : 'Your activity is off'}</T></Row>
      <T>{on ? 'This is what they see from the last 60 days:' : 'Friends don’t see when you do things. If you turn this on, they’ll see this from the last 60 days, including what you’ve already done:'}</T>
      <Col gap={4}>
        <T>• Places you went or went back to, and which day</T>
        <T>• Places you ranked or saved to go, which day, your scores and your tips</T>
        <T>• For visits you share from your journal: your note, what stood out, your photos and if you’d go back</T>
      </Col>
      <Muted>They never see the time of day or who you were with. What you write about a visit stays private unless you share it, but the visit itself still shows as a place you went.</Muted>
      {hidden && <T>Your profile is set to “Only me”, so friends won’t see any of this until you change that on the You page.</T>}
      {!real && <Muted>You’re not signed in, so nobody sees anything yet. Your choice comes with you when you sign in.</Muted>}
      {line}
      <View style={{ alignItems: 'flex-start' }}><Button kind={on ? 'quiet' : 'main'} title={on ? 'Turn off' : 'Turn on'} onPress={flip} /></View>
    </Col>
  );
}

function Item({ i, p, name, today, onReport }: { i: FeedItem; p: Place; name: string; today: string; onReport: () => void }) {
  const t = useTheme(), been = useStore((s) => s.checkins.includes(p.id)), saved = useStore((s) => s.wants.includes(p.id)), toggle = useStore((s) => s.toggleWant);
  return (
    <Col gap={6}>
      <Row gap={4}>
        <Press role="link" label={`${name} ${says(i)}. Open ${name}`} onPress={() => router.push({ pathname: '/friend/[id]', params: { id: i.userId } })} style={{ flex: 1, minWidth: 0 }}>
          <Row gap={12}><Avatar id={i.userId} size={40} /><View style={{ flex: 1, minWidth: 0 }}><T><T bold>{name}</T> {says(i)}</T><Muted>{dayLine(i.day, today)}</Muted></View></Row>
        </Press>
        {!!(i.tip || i.entries?.length) && <IconButton icon={MoreHorizontal} label={`Report or block ${name}`} size={44} onPress={onReport} />}
      </Row>
      <Col gap={8} style={{ marginLeft: 14, paddingLeft: 14, borderLeftWidth: 2, borderLeftColor: t.c.line }}>
        <PlaceRow place={p} withCity onPress={() => openPlace(p.id)} right={i.score !== undefined ? <Score score={i.score} /> : undefined} />
        {!!i.tip && <T>“{i.tip}”</T>}
        {i.entries?.map((e) => (
          <Col key={e.id} gap={6}>
            {!!e.note && <T>{e.note}</T>}
            {!!e.best?.length && <Muted>What stood out: {e.best.join(', ')}</Muted>}
            {e.again && <Muted>Would go back</Muted>}
            {!!e.photos?.length && <MyPhotos ids={e.photos} owner={i.userId} />}
          </Col>
        ))}
        {!been && (saved ? <Muted>On your want to go list</Muted> : <View style={{ alignItems: 'flex-start' }}><Button kind="plain" icon={Heart} title="Want to go" onPress={() => toggle(p.id)} /></View>)}
      </Col>
    </Col>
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
const SAMPLE = 'These friends and what they did are made up. The places are real.';
const EMPTY: Record<Filter, string> = {
  all: 'Nothing from the last 60 days. A friend’s activity shows up here once they turn on sharing.', visits: 'No visits from friends who share their activity.',
  saved: 'No saved places from friends who share their activity.', recommended: 'No recommendations from friends who share their activity.',
};

/** The latest few things friends did, on the Friends page. */
export function FeedPreview(): React.ReactNode {
  const f = useFriendFeed('all'), top = f.items.slice(0, 3), c = useCities(top.map((i) => cityOfPlace(i.placeId))), [open, setOpen] = useState<FeedItem | null>(null);
  const rows = top.flatMap((i) => { const p = place(i.placeId); return p ? [{ i, p }] : []; });
  if (!f.friends && !f.waiting) return null; // the page already asks them to add someone
  return (
    <Section title="Friends’ activity" action={<Button kind="plain" title="See all" onPress={() => router.push('/feed')} />}>
      {!f.real && !!rows.length && <Muted>{SAMPLE}</Muted>}
      {rows.map(({ i, p }) => <Item key={`${i.day}${i.userId}${i.placeId}`} i={i} p={p} name={f.nameOf(i.userId)} today={f.today} onReport={() => setOpen(i)} />)}
      {!rows.length && (f.failed ? <Failed text="We couldn’t load your friends’ activity." retry={f.retry} /> : c.failed ? <Failed text="We couldn’t load these places." retry={c.retry} />
        : f.waiting || !c.ready ? <Muted>Seeing what your friends have been up to…</Muted> : <T>{EMPTY.all}</T>)}
      <ShareCard compact />
      <ReportSheet i={open} onClose={() => setOpen(null)} />
    </Section>
  );
}
/** The whole feed by day, a page at a time, with an end. */
export function FeedList({ filter }: { filter: Filter }) {
  const f = useFriendFeed(filter), c = useCities(f.items.map((i) => cityOfPlace(i.placeId))), [open, setOpen] = useState<FeedItem | null>(null);
  const groups = groupDays(f.items.filter((i) => place(i.placeId)), f.today);
  return (
    <Col gap={28}>
      {!f.real && !!groups.length && <Muted>{SAMPLE}</Muted>}
      {groups.map((g) => <Section key={g.title} title={g.title}><Col gap={24}>{g.items.map((i) => <Item key={`${i.day}${i.userId}${i.placeId}`} i={i} p={place(i.placeId)!} name={f.nameOf(i.userId)} today={f.today} onReport={() => setOpen(i)} />)}</Col></Section>)}
      {c.failed && <Failed text="We couldn’t load some of these places." retry={c.retry} />}
      {f.failed ? <Failed text="We couldn’t load your friends’ activity." retry={f.retry} />
        : f.waiting || !c.ready ? <Muted>{f.items.length ? 'Loading…' : 'Seeing what your friends have been up to…'}</Muted>
          : f.more ? <Button kind="quiet" title="Show more" onPress={f.next} />
            : groups.length ? <Muted center>That’s everything from the last 60 days.</Muted>
              : !f.friends ? <Col gap={10} style={{ alignItems: 'flex-start' }}><T>Add a friend, and what they choose to share will show up here.</T><Button kind="quiet" title="Find friends" onPress={() => router.replace('/friends')} /></Col>
                : !c.failed && <T>{EMPTY[filter]}</T>}
      {ACCOUNTS && !f.real && <Row style={{ justifyContent: 'space-between' }}><Muted style={{ flex: 1 }}>Sign in to see what real friends share.</Muted><Button kind="plain" title="Sign in" onPress={() => router.push('/account')} /></Row>}
      <ReportSheet i={open} onClose={() => setOpen(null)} />
    </Col>
  );
}

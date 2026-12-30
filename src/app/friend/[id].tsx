import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { city, cityOfPlace, hood, loadCity, place, useCity } from '@/data';
import { sampleBeen, sampleFollowers, sampleFollowing, sampleWants } from '@/data/people';
import { PersonFeed } from '@/features/feed';
import { PlacesPanel } from '@/features/places-panel';
import { FollowButton, PeopleSheet, ProfileHeader } from '@/features/profile-header';
import { TasteOverlap } from '@/features/overlap';
import { homeCity, Loading } from '@/features/shared';
import { canSee, tasteMatch } from '@/logic/ratings';
import type { Visit } from '@/logic/visits';
import { overlap } from '@/logic/overlap';
import { useStore, useTaste, useWorld } from '@/store';
import { blockPerson, openPerson, peopleOf, removeFollower, trustFriend, unfollow, type TheirPeople } from '@/store/friends';
import { usePeople } from '@/store/people';
import { CATEGORIES, CATEGORY_LABEL, type Hood, type User } from '@/types';
import { Lock, MoreHorizontal } from '@/ui/icons';
import { Button, Col, IconButton, Muted, Page, Press, Row, Section, Segments, Sheet, T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';

/** Their map and lists. Only drawn once we know the viewer is allowed to see them. */
function FriendPlaces({ u }: { u: User }) {
  const t = useTheme(), mine = useStore((s) => s.checkins), homeHood = useStore((s) => s.homeHood);
  const theirs = useCity(u.cityId), ours = useCity(homeCity(homeHood).id);
  const a = theirs.data, b = ours.data?.city.id === u.cityId ? undefined : ours.data;
  const { been, wants } = useMemo(() => {
    const cities = [a, b].flatMap((d) => (d ? [d.places] : []));
    return {
      been: cities.flatMap((ps) => sampleBeen(u, ps, mine)).flatMap((r): Visit[] => { const p = place(r.placeId); return p ? [{ place: p, score: r.score }] : []; }),
      wants: cities.flatMap((ps) => sampleWants(u, ps)).flatMap((id) => place(id) ?? []),
    };
  }, [a, b, u, mine]);
  const hoods = useMemo(() => new Set(been.map((v) => v.place.hoodId)), [been]), fill = useCallback((h: Hood) => (hoods.has(h.id) ? t.c.levels[1] : t.c.land), [hoods, t]);
  if (!a) return <Loading name={city(u.cityId).name} failed={theirs.failed} retry={theirs.retry} />;
  return <PlacesPanel been={been} wants={wants} who={u.name} homeCityId={u.cityId} fill={fill} />;
}
/** A real friend's places can be anywhere, so read each of those cities first. */
function RealPlaces({ u }: { u: User }) {
  const t = useTheme(), theirs = usePeople((s) => s.of[u.id]), [state, setState] = useState<'wait' | 'done' | 'failed'>('wait');
  const ids = useMemo(() => [...new Set([...(theirs?.ratings.map((r) => r.placeId) ?? []), ...(theirs?.wants ?? [])].map(cityOfPlace))], [theirs]);
  const read = useCallback(() => Promise.all([u.cityId, ...ids].filter(Boolean).map(loadCity)).then(() => setState('done'), () => setState('failed')), [ids, u.cityId]);
  useEffect(() => { void read(); }, [read]);
  const been = useMemo(() => (state !== 'done' ? [] : theirs?.ratings ?? []).flatMap((r): Visit[] => { const p = place(r.placeId); return p ? [{ place: p, score: r.score }] : []; }), [theirs, state]);
  const wants = useMemo(() => (state !== 'done' ? [] : theirs?.wants ?? []).flatMap((x) => place(x) ?? []), [theirs, state]);
  const hoods = useMemo(() => new Set(been.map((v) => v.place.hoodId)), [been]), fill = useCallback((h: Hood) => (hoods.has(h.id) ? t.c.levels[1] : t.c.land), [hoods, t]);
  if (state !== 'done') return <Loading name={`${u.name}’s places`} failed={state === 'failed'} retry={() => { setState('wait'); void read(); }} />;
  return <PlacesPanel been={been} wants={wants} who={u.name} homeCityId={u.cityId || 'new-york-ny'} fill={fill} />;
}
type Tab = 'activity' | 'places' | 'taste';
export default function FriendPage() {
  const { id } = useLocalSearchParams<{ id: string }>(), s = useStore(), w = useWorld(), t = useTheme(), u = w.user(id), [failed, setFailed] = useState(false), [tab, setTab] = useState<Tab>('activity'), [more, setMore] = useState(false), [list, setList] = useState<'Followers' | 'Following' | null>(null);
  const run = (job: Promise<unknown>, leave = true) => { setFailed(false); job.then(() => { setMore(false); if (leave) { if (router.canGoBack()) router.back(); else router.replace('/friends'); } }, () => setFailed(true)); };
  const real = !!s.account && !id.startsWith('u-'), [read, setRead] = useState<'wait' | 'ready' | 'failed'>('wait'), [theirs, setTheirs] = useState<TheirPeople | 'wait' | 'failed'>('wait');
  const friend = w.friendIds.has(id), mine = s.followers.includes(id), open = !!u && !s.blocked.includes(id) && !id.startsWith('demo|') && (real || friend || mine || u.privacy === 'everyone' || s.outgoing.includes(id) || s.incoming.includes(id));
  // You're on their lists too, when that's true.
  const followers = useMemo(() => (u?.demo ? sampleFollowers(u).filter((x) => !s.blocked.includes(x.id)) : []), [u, s.blocked]), following = useMemo(() => (u?.demo ? sampleFollowing(u).filter((x) => !s.blocked.includes(x.id)) : []), [u, s.blocked]);
  const taste = useTaste(), alike = useMemo(() => (u ? overlap(taste, u.taste) : null), [taste, u]); // the same number as on their Taste tab
  const readPage = useCallback(() => openPerson(id).then(() => setRead('ready'), () => setRead('failed')), [id]);
  useEffect(() => { if (real) void readPage(); }, [real, readPage, friend]); // following them opens more of it
  const readList = useCallback((title: 'Followers' | 'Following') => { setTheirs('wait'); peopleOf(id, title === 'Followers' ? 'followers' : 'following').then(setTheirs, () => setTheirs('failed')); }, [id]);
  const show = (title: 'Followers' | 'Following') => { setList(title); if (real) readList(title); };
  if (real && !u && read !== 'ready') return <Page back>{read === 'wait' ? <Muted>Loading…</Muted> : <><T>We couldn’t load this page. Check your connection.</T><Button kind="quiet" title="Try again" onPress={() => { setRead('wait'); void readPage(); }} /></>}</Page>;
  if (!u || !open) return <Page back><T v="title">This page isn’t open to you</T><T>You can open the pages of people you follow, and of people who let everyone see them.</T></Page>;
  // A real person who hasn't let you in looks the same either way, so only someone you follow is known to keep it private.
  const shut = u.privacy === 'me' && (u.demo || friend), seen = canSee(w, id), match = seen ? alike?.percent ?? null : null, of = (n: number) => (n === 1 ? 'follower' : 'followers');
  return (
    <Page back max={760}>
      <ProfileHeader id={id} name={u.name} bio={u.bio} ring={u.ring} banner={u.banner} line={[u.homeHood && `Local in ${hood(u.homeHood).name}`, u.demo ? 'Made-up person' : `@${u.username}`, mine && 'Follows you'].filter(Boolean).join('. ')}
        stats={u.demo ? [{ n: followers.length + Number(friend), title: of(followers.length + Number(friend)), onPress: () => setList('Followers') }, { n: following.length + Number(mine), title: 'following', onPress: () => setList('Following') }]
          : seen && u.followers !== undefined ? [{ n: u.followers, title: of(u.followers), onPress: () => show('Followers') }, { n: u.following ?? 0, title: 'following', onPress: () => show('Following') }] : []}>
        <View style={{ flex: 1 }}><FollowButton u={u} back={mine} onFollowing={() => setMore(true)} /></View>
        {match !== null && <Press label={`${match}% alike. See where your tastes meet`} onPress={() => setTab('taste')} style={{ flex: 1, minHeight: 54, borderRadius: 99, alignItems: 'center', backgroundColor: t.c.accentSoft }}><T bold>{match}% alike</T></Press>}
        <IconButton icon={MoreHorizontal} label={`More about ${u.name}`} size={54} onPress={() => setMore(true)} />
      </ProfileHeader>
      {!seen ? <Col gap={6} style={{ alignItems: 'center', paddingVertical: 30 }}><Lock size={26} color={t.c.muted} /><T v="heading" center>{shut ? `${u.name} keeps this private` : `Follow ${u.name} to see more`}</T><Muted center>{shut ? 'Their places, lists and ratings aren’t shown anywhere in the app.' : 'Their places and activity open up once they accept.'}</Muted></Col> : <>
        <Segments label={`What to see from ${u.name}`} value={tab} onChange={setTab} options={[{ id: 'activity', title: 'Activity' }, { id: 'places', title: 'Places' }, { id: 'taste', title: 'Taste' }]} />
        {tab === 'activity' ? (u.demo || friend ? <PersonFeed key={id} id={id} name={u.name} /> : <T>Follow {u.name} to see what they’ve been up to.</T>) : tab === 'places' ? (u.demo ? <FriendPlaces key={id} u={u} /> : <RealPlaces key={id} u={u} />) : <>
          <TasteOverlap u={u} />
          {friend && <Section title={`Trust ${u.name}’s picks`}>
            <Muted>Their ratings get extra weight in your plans, only for what you pick here.</Muted>
            {CATEGORIES.map((c) => { const m = tasteMatch(w, id, place, c); return (
              <Col key={c} gap={6}><Row style={{ justifyContent: 'space-between' }}><T v="item">{CATEGORY_LABEL[c]}</T>{m !== null && <Muted>{m}% match</Muted>}</Row>
                <Segments label={`Trust on ${CATEGORY_LABEL[c]}`} value={s.trust[id]?.[c] ?? 'off'} onChange={(x) => run(trustFriend(id, c, x === 'off' ? undefined : x), false)} options={[{ id: 'off', title: 'Off' }, { id: 'low', title: 'Low' }, { id: 'medium', title: 'Medium' }, { id: 'high', title: 'High' }]} /></Col>); })}
          </Section>}
        </>}
      </>}
      <PeopleSheet title={list} people={!real ? (list === 'Followers' ? followers : following) : typeof theirs === 'string' ? [] : theirs.ids.flatMap((x) => (x === s.account?.owner ? w.user('me') ?? [] : w.user(x) ?? []))} others={typeof theirs === 'string' ? 0 : theirs.others} state={!real || typeof theirs !== 'string' ? 'ready' : theirs} onRetry={() => list && readList(list)} empty="Nobody yet." onClose={() => setList(null)} />
      <Sheet open={more} onClose={() => setMore(false)} title={u.name}>
        {friend && <Button kind="quiet" title="Unfollow" onPress={() => run(unfollow(id), false)} />}{mine && <Button kind="quiet" title="Stop them following you" onPress={() => run(removeFollower(id), false)} />}<Button kind="quiet" title="Block" onPress={() => run(blockPerson(id))} />
        {failed && <T>That didn’t go through. Check your connection and try again.</T>}
      </Sheet>
    </Page>
  );
}

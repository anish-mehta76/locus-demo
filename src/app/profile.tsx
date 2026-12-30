import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { hood, place, useCity } from '@/data';
import { sampleUser } from '@/data/people';
import { ChallengeNudge } from '@/features/challenges';
import { useChallenges } from '@/features/challenges-data';
import { MyFeed } from '@/features/feed';
import { useTimeline } from '@/features/journal';
import { EditProfile, PeopleSheet, ProfileHeader } from '@/features/profile-header';
import { ProfileTiles, type TileId } from '@/features/profile-tiles';
import { narrow } from '@/logic/journal';
import { useStore, useTaste, useWorld } from '@/store';
import { useSync } from '@/store/sync';
import { CATEGORIES, CATEGORY_LABEL } from '@/types';
import { Settings } from '@/ui/icons';
import { Button, IconButton, Page, Row, T } from '@/ui/kit';

const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const TO = { places: '/you/places', journal: '/journal', lists: '/lists', challenges: '/challenges', plans: '/you/plans', taste: '/you/taste' } as const satisfies Record<TileId, string>;
export default function Profile() {
  const s = useStore(), w = useWorld(), me = useSync((x) => x.username), home = hood(s.homeHood), taste = useTaste(), board = useChallenges(), timeline = useTimeline();
  const from = useLocalSearchParams<{ edit?: string }>(), [edit, setEdit] = useState(!!from.edit), [list, setList] = useState<'Followers' | 'Following' | null>(null);
  useCity(home.cityId); // brings in the counts for someone who hasn't set up yet
  const visits = useMemo(() => narrow(timeline, place).length, [timeline]), plans = s.trips.filter((x) => !x.guide).length, going = board.rows.filter((r) => !r.pr.done).length, top = [...CATEGORIES].sort((a, b) => taste[b] - taste[a])[0];
  const following = [...w.friendIds].flatMap((id) => w.user(id) ?? []);
  // Friends on an account have both said yes, so each follows the other.
  const followers = s.account ? following : s.followers.flatMap((id) => (s.blocked.includes(id) ? [] : sampleUser(id) ?? []));
  const notes: Record<TileId, string> = {
    places: `${s.checkins.length} been, ${s.wants.length} to go`, journal: visits ? many(visits, 'visit') : 'Write your first', lists: s.lists.length ? many(s.lists.length, 'list') : 'Make your first',
    challenges: going ? `${going} going` : 'Pick one', plans: plans ? `${plans} saved` : 'Plan a day', taste: Object.values(taste).every((n) => n === 50) ? 'Still learning' : `Mostly ${CATEGORY_LABEL[top].toLowerCase()}`,
  };
  return (
    <Page max={760}>
      <Row style={{ justifyContent: 'space-between' }}><T v="title" lines={1} style={{ flexShrink: 1 }}>{me ? `@${me}` : 'You'}</T><IconButton icon={Settings} label="Settings" size={44} onPress={() => router.push('/settings')} /></Row>
      <ProfileHeader id="me" name={s.name || 'You'} bio={s.bio} line={`Local in ${home.name}`} ring={s.ring} banner={s.banner} onPhoto={() => setEdit(true)}
        stats={[{ n: s.checkins.length, title: s.checkins.length === 1 ? 'place' : 'places', onPress: () => router.push('/you/places') }, { n: followers.length, title: followers.length === 1 ? 'follower' : 'followers', onPress: () => setList('Followers') }, { n: following.length, title: 'following', onPress: () => setList('Following') }]}>
        <Button kind="quiet" title={s.bio || s.photo ? 'Edit profile' : 'Add photo and bio'} onPress={() => setEdit(true)} style={{ flex: 1, minHeight: 46, paddingHorizontal: 12 }} /><Button kind="quiet" title="Find friends" onPress={() => router.replace('/friends')} style={{ flex: 1, minHeight: 46, paddingHorizontal: 12 }} />
      </ProfileHeader>
      <ProfileTiles notes={notes} onOpen={(id) => router.push(TO[id])} />
      <ChallengeNudge />
      <MyFeed />
      <View><EditProfile open={edit} onClose={() => { setEdit(false); if (from.edit) router.setParams({ edit: undefined }); }} /><PeopleSheet title={list} people={list === 'Followers' ? followers : following} empty={list === 'Followers' ? 'Nobody follows you yet.' : 'You’re not following anyone yet.'} onClose={() => setList(null)} /></View>
    </Page>
  );
}

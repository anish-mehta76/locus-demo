import { beforeEach, describe, expect, it } from 'vitest';
import { firstBase, merge, pick, type Synced } from '@/logic/merge';
import { blank, useStore } from '@/store';
import { answerFriend, askFriend, follow, removeFollower, unfollow } from '@/store/friends';
import { sampleUser } from '@/data/people';
import { clearPeople, takeNames, takePeople, takePerson, usePeople, type Row } from '@/store/people';

const s = () => useStore.getState(), row = (id: string, more: Partial<Row> = {}): Row => ({ id, username: id, name: id, ...more });
const reply = { friends: [row('bob', { seen: true, privacy: 'friends', ratings: [['c~1', 8]], face: 'f1' })], followers: [row('cat')], incoming: [], outgoing: [], trust: [], blocked: [], reported: [] };

describe('following sample people', () => {
  beforeEach(() => useStore.setState({ ...blank }));
  it('goes one way, and answering a request only lets them in', async () => {
    useStore.setState({ incoming: ['u-theo'] }); await answerFriend('u-theo', true);
    expect(s()).toMatchObject({ friends: [], followers: ['u-theo'], incoming: [] });
    await removeFollower('u-theo'); expect(s().followers).toEqual([]);
    expect(await askFriend('nobody-here')).toBe('nobody');
  });
  it('asks first unless everyone may see them, and a request can be taken back', async () => {
    const u = sampleUser('u-bob')!; expect(await follow({ ...u, privacy: 'friends' })).toBe('asked'); expect(await follow({ ...u, privacy: 'friends' })).toBe('waiting');
    await unfollow(u.id); expect(s().outgoing).toEqual([]); expect(await follow({ ...u, privacy: 'everyone' })).toBe('following'); expect(await follow(u)).toBe('friends');
  });
});
describe('real people', () => {
  beforeEach(clearPeople);
  it('keeps a stranger’s scores out of what people you follow think', () => {
    takePeople(reply); takePerson('eve', row('eve', { seen: true, privacy: 'everyone', ratings: [['c~1', 2]] }));
    const p = usePeople.getState(); expect(p.of.eve.ratings).toHaveLength(1); expect(p.byPlace.get('c~1')).toEqual([{ userId: 'bob', placeId: 'c~1', score: 8 }]);
  });
  it('fills in a follower’s page, forgets one that closed, and a list of names never overwrites more', () => {
    takePeople(reply); takePerson('cat', row('cat', { seen: true, privacy: 'everyone', bio: 'Hi' })); expect(usePeople.getState().users.cat.bio).toBe('Hi');
    takePeople(reply); expect(usePeople.getState().users.cat).toMatchObject({ bio: 'Hi', privacy: 'everyone' }); // hearing just their name again takes nothing away
    takePerson('eve', row('eve', { seen: true, bio: 'Hey' })); takeNames([row('eve'), row('dan')]); expect(usePeople.getState().users).toMatchObject({ eve: { bio: 'Hey' }, dan: { name: 'dan', privacy: 'me' } });
    takePerson('eve', null); expect(usePeople.getState().users.eve).toBeUndefined();
  });
});
describe('a photo and bio across devices', () => {
  const d = (p: Partial<Synced> = {}): Synced => ({ ...pick(blank), ...p });
  it('comes along to an account that has none, and never replaces one it has', () => {
    const mine = d({ bio: 'Here', photo: 'x' });
    expect(merge(firstBase(d(), mine, d()), mine, d())).toMatchObject({ bio: 'Here', photo: 'x' });
    expect(merge(firstBase(d(), mine, d({ bio: 'Account' })), mine, d({ bio: 'Account' }))).toMatchObject({ bio: 'Account', photo: 'x' });
  });
  it('keeps the newest change, removals too, and the most friends either has seen', () => {
    const base = d({ bio: 'Old', photo: 'x', mostFriends: 3 });
    expect(merge(base, d({ ...base, photo: '' }), d({ ...base, bio: 'New', mostFriends: 6 }))).toMatchObject({ bio: 'New', photo: '', mostFriends: 6 });
  });
  it('waits for an answer about a photo from when only they could see it', () => {
    const { merge: read } = useStore.persist.getOptions(), now = s(), old = { ...blank, hold: undefined, bio: 'Mine' };
    expect(read!(old, now)).toMatchObject({ hold: true, bio: 'Mine' }); expect(read!({ ...old, bio: '' }, now).hold).toBeFalsy(); expect(read!({ ...old, sample: true }, now).hold).toBeFalsy(); expect(read!({ ...old, hold: false }, now).hold).toBe(false); expect(read!(undefined, now).hold).toBe(false);
  });
});

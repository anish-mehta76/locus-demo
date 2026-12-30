import { beforeEach, describe, expect, it } from 'vitest';
import { database, uid } from './db';

type D = { stage: string; round: number; deck: string[]; dealt: string[]; matches: string[]; almost: string[]; close: string[]; place: string | null; code: string; canMove: boolean; tallies: Record<string, number>; limits: object; relaxed: string[]; myState: string; starting: boolean;
  people: { id: string | null; name: string | null; username: string | null; me: boolean; state: string; answered: boolean; finished: boolean; picked: boolean; starter: boolean }[]; mine: { answer: object | null; favorite: string | null; votes: Record<string, string> } };
let h: Awaited<ReturnType<typeof database>>;
beforeEach(async () => { h = await database(['0012_decisions']); });
const DECK = ['c~p1', 'c~p4', 'c~p7'], ANY = { budget: null, areas: [], wants: [], nos: [] };
const f = async <T>(who: number | null, fn: string, ...args: unknown[]) => (await h.as<{ r: T }>(who, `select ${fn}(${args.map((_, i) => `$${i + 1}`).join(', ')}) r`, args))[0].r;
const start = (who = 1, friends: number[] = [2, 3]) => f<string>(who, 'start_decision', 'c', 'any', '  Friday ', null, friends.map(uid));
const read = (who: number, id: string) => f<D | null>(who, 'read_decision', id);
const answer = (who: number, id: string, a: object = ANY) => f<boolean>(who, 'answer_decision', id, JSON.stringify(a));
const deal = (who: number, id: string, round = 1, ids = DECK, gave: string[] = []) => f<string>(who, 'deal_decision', id, round, ids, gave);
const vote = (who: number, id: string, s: string, round = 1, ids = DECK) => f<boolean>(who, 'vote_decision', id, round, JSON.stringify(Object.fromEntries(ids.map((x, i) => [x, { y: 'like', n: 'dislike', '?': 'unseen' }[s[i]] ?? null]))));
const later = (id: string, hours: number) => h.db.query(`update decisions set stage_at = now() - make_interval(hours => $2) where id = $1`, [id, hours]);
/** People 1, 2 and 3, all in and swiping. */
const swiping = async () => { const id = await start(); await f(2, 'accept_decision', id); await f(3, 'accept_decision', id); await answer(1, id); expect(await deal(1, id)).toBe('dealt'); return id; };

describe('getting in', () => {
  it('takes friends by invitation and others by the code, and nobody else', async () => {
    const id = await start(1, [2, 3, 4]); // 4 isn't a friend
    expect((await read(1, id))!.people.map((p) => [p.username, p.state])).toEqual([['user1', 'in'], ['user2', 'invited'], ['user3', 'invited']]);
    const early = (await read(2, id))!;
    expect(early.people.map((p) => p.username)).toEqual(['user1']);
    expect(early.code).toBeUndefined();
    expect(await answer(2, id)).toBe(false); // not until they say yes
    expect(await read(4, id)).toBeNull();
    expect(await f(4, 'accept_decision', id)).toBe(false);
    const { code } = (await read(1, id))!;
    expect(code).toMatch(/^[a-z0-9]{32}$/);
    expect(await f(4, 'join_decision', code)).toBe(id);
    expect(await f(4, 'join_decision', code)).toBe(id);
    expect((await read(4, id))!.people.map((p) => p.name)).toContain('User 1');
    expect(await f(4, 'join_decision', `${code.slice(0, 31)}!`)).toBeNull();
  });
  it('is closed to outsiders and to nobody at all', async () => {
    const id = await swiping();
    for (const [fn, ...a] of [['answer_decision', id, '{}'], ['decision_mix', id], ['deal_decision', id, 2, DECK, []], ['vote_decision', id, 1, '{}'], ['close_decision', id, 1], ['favor_decision', id, 1, DECK[0]], ['settle_decision', id, 1, DECK[0]], ['remove_from_decision', id, uid(2)], ['end_decision', id], ['leave_decision', id], ['invite_to_decision', id, [uid(6)]], ['read_decision', id]] as [string, ...unknown[]][]) {
      expect([null, false, 'gone', 0], fn).toContain(await f(5, fn, ...a));
      await expect(f(null, fn, ...a), fn).rejects.toThrow(/permission denied/);
    }
    expect(await f(5, 'my_decisions')).toEqual([]);
    for (const t of ['decisions', 'decision_members', 'decision_votes']) await expect(h.as(1, `select * from ${t}`), t).rejects.toThrow(/permission denied/);
    for (const fn of ['deciding', 'enter_decision', 'decision_people']) await expect(f(1, fn, id), fn).rejects.toThrow(/permission denied/);
    expect((await read(1, id))!.stage).toBe('swiping');
  });
  it('can be turned down, left, and closed to someone removed', async () => {
    const id = await start(), { code } = (await read(1, id))!;
    expect(await f(2, 'leave_decision', id)).toBe(true);
    expect(await read(2, id)).toBeNull();
    expect(await f(1, 'invite_to_decision', id, [uid(2)])).toBe(0); // no means no
    expect(await f(2, 'join_decision', code)).toBe(id); // unless they change their own mind
    expect(await f(2, 'remove_from_decision', id, uid(3))).toBe(false);
    expect(await f(1, 'remove_from_decision', id, uid(2))).toBe(true);
    expect(await f(2, 'join_decision', code)).toBeNull();
    expect((await read(1, id))!.people.map((p) => p.username)).toEqual(['user1', 'user3']);
    expect(await f(3, 'end_decision', id)).toBe(false);
    expect(await f(1, 'end_decision', id)).toBe(true);
    expect(await read(1, id)).toBeNull();
  });
  it('has room for ten, and for twenty at a time', async () => {
    await h.db.exec(`insert into auth.users select ('00000000-0000-0000-0000-0000000000' || n)::uuid from generate_series(10, 20) n; insert into users (id, username, name) select id, 'extra' || right(id::text, 2), '' from auth.users where id::text > '00000000-0000-0000-0000-000000000009'`);
    const id = await start(1, []), { code } = (await read(1, id))!, big = async (n: number) => h.db.transaction(async (tx) => { await tx.query(`select set_config('test.uid', $1, true)`, [`00000000-0000-0000-0000-0000000000${n}`]); return (await tx.query<{ r: string | null }>('select join_decision($1) r', [code])).rows[0].r; });
    const got = []; for (let n = 10; n <= 20; n++) got.push(await big(n));
    expect(got.filter(Boolean)).toHaveLength(9);
    for (let i = 0; i < 19; i++) expect(await start(1, [])).toBeTruthy();
    expect(await start(1, [])).toBeNull();
    expect(await start(2, [])).toBeTruthy();
  });
  it('refuses nonsense', async () => {
    await expect(f(1, 'start_decision', 'nowhere', 'any', null, null, [])).rejects.toThrow('not valid');
    await expect(f(1, 'start_decision', 'c', 'crime', null, null, [])).rejects.toThrow('not valid');
    await expect(f(1, 'start_decision', 'c', 'any', 'x'.repeat(61), null, [])).rejects.toThrow('not valid');
    const id = await start();
    for (const a of [[], { ...ANY, budget: 9 }, { ...ANY, budget: '1' }, { ...ANY, wants: ['a', 'b', 'c', 'd'] }, { ...ANY, wants: ['<b>'] }, { ...ANY, areas: ['x:y'] }, { ...ANY, nos: [1] }, { budget: null }]) await expect(answer(1, id, a), JSON.stringify(a)).rejects.toThrow('not valid');
  });
});

describe('blocks', () => {
  it('keep someone and whoever started it apart, both ways, at any point', async () => {
    const id = await start(1, []), { code } = (await read(1, id))!;
    await f(4, 'block_person', uid(1));
    expect(await f(4, 'join_decision', code)).toBeNull();
    await f(1, 'block_person', uid(5));
    expect(await f(5, 'join_decision', code)).toBeNull();
    expect(await f(6, 'join_decision', code)).toBe(id);
    await f(6, 'block_person', uid(1));
    expect(await read(6, id)).toBeNull();
    expect(await vote(6, id, 'yyy')).toBe(false);
    expect((await read(1, id))!.people).toHaveLength(1);
  });
  it('don’t hold a round up', async () => {
    const id = await swiping();
    await vote(1, id, 'yyy'); await vote(2, id, 'yyn');
    await f(3, 'block_person', uid(1));
    expect(await read(1, id)).toMatchObject({ stage: 'picking', matches: ['c~p1', 'c~p4'], almost: [] });
  });
  it('between two others hide each from the other, and tell nobody', async () => {
    const id = await swiping();
    await f(2, 'block_person', uid(3));
    for (const [me, them] of [[2, 3], [3, 2]]) {
      const text = JSON.stringify(await read(me, id)) + JSON.stringify(await f(me, 'my_decisions'));
      expect(text).not.toContain(`user${them}`); expect(text).not.toContain(`User ${them}`); expect(text).not.toContain(uid(them));
      expect((await read(me, id))!.people).toHaveLength(3);
    }
    expect((await read(1, id))!.people.map((p) => p.name)).toEqual(['User 1', 'User 2', 'User 3']);
  });
});

describe('asking', () => {
  it('shows who has answered, never what', async () => {
    const id = await start(); await f(2, 'accept_decision', id);
    await answer(2, id, { budget: 1, areas: ['c:h'], wants: ['secretwish'], nos: ['secretno'] });
    const seen = (await read(1, id))!;
    expect(seen.people.map((p) => p.answered)).toEqual([false, true, false]);
    expect(JSON.stringify(seen)).not.toContain('secret');
    expect((await read(2, id))!.mine.answer).toEqual({ budget: 1, areas: ['c:h'], wants: ['secretwish'], nos: ['secretno'] });
  });
  it('adds answers together for whoever deals, with no names on them', async () => {
    const id = await start(); await f(2, 'accept_decision', id); await f(3, 'accept_decision', id);
    await answer(1, id, { budget: 3, areas: ['c:h'], wants: ['eat', 'walks'], nos: [] }); await answer(2, id, { budget: 1, areas: ['c:h'], wants: ['eat'], nos: ['drinks'] }); await answer(3, id);
    expect(await f(1, 'decision_mix', id)).toEqual({ people: 3, budget: 1, areas: { 'c:h': 2 }, wants: { eat: 1.5, walks: 0.5 }, nos: ['drinks'] });
    expect(await f(2, 'decision_mix', id)).toBeNull();
  });
});

describe('dealing', () => {
  it('happens once a round, by whoever started it, with real places from that city', async () => {
    const id = await start(); await f(2, 'accept_decision', id);
    expect(await deal(1, id)).toBe('no'); // nobody has answered
    await answer(1, id);
    expect(await deal(2, id)).toBe('no');
    await h.db.exec(`insert into cities values ('d', 'D', 'NY', 1, 0, 0); insert into neighborhoods values ('d:h', 'd', 'H', null, 0, 0); insert into places select 'd~p1', 'd:h', name, category, kind, price, opens, closes, closed_days, minutes, blurb, address, lat, lng, is_demo from places where id = 'c~p1'`);
    expect(await deal(1, id, 1, ['c~p1', 'd~p1'])).toBe('unknown');
    expect(await deal(1, id, 1, ['c~p1', 'c~zz'])).toBe('unknown');
    expect(await deal(1, id, 1, ['c~p1', 'c~p1'])).toBe('no');
    expect(await deal(1, id, 1, ['c~p1'])).toBe('no');
    expect(await deal(1, id, 1, DECK, ['hello'])).toBe('no');
    expect(await deal(1, id, 2)).toBe('no');
    // Two phones at once: one deck.
    expect((await Promise.all([deal(1, id), deal(1, id, 1, ['c~p2', 'c~p3'])])).sort()).toEqual(['already', 'dealt']);
    expect(await deal(1, id, 1, ['c~p2', 'c~p3'])).toBe('already');
    expect((await read(2, id))!.deck).toEqual(DECK);
    expect(await answer(2, id)).toBe(false); // too late to ask for things
  });
  it('can be done by anyone in it once it has sat for a day', async () => {
    const id = await start(); await f(2, 'accept_decision', id); await answer(2, id);
    expect((await read(2, id))!.canMove).toBe(false);
    await later(id, 25);
    expect((await read(2, id))!.canMove).toBe(true);
    expect(await f(3, 'decision_mix', id)).toBeNull(); // only invited
    expect(await deal(2, id)).toBe('dealt');
  });
});

describe('swiping', () => {
  it('keeps everyone’s swipes and any running results from everyone else', async () => {
    const id = await swiping();
    await vote(1, id, 'yny'); await vote(2, id, 'yy');
    const one = (await read(1, id))!, two = (await read(2, id))!;
    expect(one).toMatchObject({ stage: 'swiping', matches: [], almost: [], close: [], tallies: {}, mine: { votes: { 'c~p1': 'like', 'c~p4': 'dislike', 'c~p7': 'like' } } });
    expect(two.mine.votes).toEqual({ 'c~p1': 'like', 'c~p4': 'like' });
    expect(JSON.stringify(two)).not.toContain('dislike');
    expect(one.people.map((p) => p.finished)).toEqual([true, false, false]);
  });
  it('can be left, picked up again and undone', async () => {
    const id = await swiping();
    await vote(2, id, 'y'); await vote(2, id, '-n');
    expect((await read(2, id))!.mine.votes).toEqual({ 'c~p4': 'dislike' });
    await expect(vote(2, id, 'y', 1, ['c~p9'])).rejects.toThrow('not valid');
    expect(await vote(2, id, 'y', 2)).toBe(false);
  });
  it('ends when the last person does, names nobody, and forgets the swipes', async () => {
    const id = await swiping();
    await vote(1, id, 'yyn'); await vote(2, id, 'yyn');
    expect((await read(1, id))!.stage).toBe('swiping');
    await vote(3, id, 'yny');
    for (const who of [1, 2, 3]) { const d = (await read(who, id))!; expect(d).toMatchObject({ stage: 'picking', matches: ['c~p1'], almost: ['c~p4'], mine: { votes: {} } }); expect(JSON.stringify(d)).not.toContain('dislike'); expect(d.close).toEqual(who === 1 ? ['c~p4'] : []); }
    expect((await h.db.query('select * from decision_votes')).rows).toEqual([]);
    // Leaving now changes nothing, so it can't show who held a place back.
    await f(3, 'leave_decision', id);
    expect(await read(1, id)).toMatchObject({ matches: ['c~p1'], almost: ['c~p4'] });
  });
  it('gives the last two finishing together one set of results', async () => {
    const id = await swiping();
    await vote(1, id, 'yyy');
    await Promise.all([vote(2, id, 'yyn'), vote(3, id, 'yyn')]);
    expect(await read(1, id)).toMatchObject({ stage: 'picking', matches: ['c~p1', 'c~p4'] });
  });
  it('waits for the group before results, and never opens one person’s swipes', async () => {
    const id = await swiping();
    await vote(1, id, 'yyy'); await vote(2, id, 'yny');
    expect(await f(1, 'close_decision', id, 1)).toBe(false); // two of three would say too much about the other
    const { code } = (await read(1, id))!;
    await f(4, 'join_decision', code); // late, and goes straight to swiping
    expect(await read(4, id)).toMatchObject({ stage: 'swiping', deck: DECK, mine: { votes: {} } });
    await vote(3, id, 'yyy');
    expect((await read(1, id))!.stage).toBe('swiping');
    expect(await f(2, 'close_decision', id, 1)).toBe(false);
    expect(await f(1, 'close_decision', id, 1)).toBe(true);
    expect(await read(4, id)).toMatchObject({ stage: 'picking', matches: ['c~p1', 'c~p7'], almost: ['c~p4'] });
    const alone = await start(1, []); await answer(1, alone); await deal(1, alone); await vote(1, alone, 'yyy');
    expect(await f(1, 'close_decision', alone, 1)).toBe(false);
    expect((await read(1, alone))!.matches).toEqual([]);
  });
});

describe('choosing', () => {
  const picking = async (votes = ['yyn', 'yyn', 'yyy']) => { const id = await swiping(); for (const [i, v] of votes.entries()) await vote(i + 1, id, v); return id; };
  it('counts favorites without names, only for those who have picked', async () => {
    const id = await picking();
    expect(await f(1, 'favor_decision', id, 1, 'c~p7')).toBe(false); // not one of the results... yet nobody is told why
    expect(await f(1, 'favor_decision', id, 1, 'c~p1')).toBe(true); await f(2, 'favor_decision', id, 1, 'c~p1');
    expect((await read(1, id))!.tallies).toEqual({ 'c~p1': 2 });
    expect((await read(3, id))!.tallies).toEqual({});
  });
  it('ends on one place, settled once, by whoever started it', async () => {
    const id = await picking();
    expect(await f(2, 'settle_decision', id, 1, 'c~p1')).toBeNull();
    expect(await f(1, 'settle_decision', id, 1, 'c~p9')).toBeNull();
    await f(2, 'favor_decision', id, 1, 'c~p4');
    expect(await f(1, 'settle_decision', id, 1, null)).toBe('c~p4'); // picked for them, from the favorites
    expect(await f(1, 'settle_decision', id, 1, 'c~p1')).toBe('c~p4');
    expect(await read(3, id)).toMatchObject({ stage: 'settled', place: 'c~p4', tallies: {} });
    expect((await h.db.query('select * from decision_members where answer is not null or favorite is not null')).rows).toEqual([]);
  });
  it('goes another round when nothing matched', async () => {
    const id = await picking(['ynn', 'nyn', 'nny']);
    expect(await read(1, id)).toMatchObject({ matches: [], almost: [] });
    expect(await f(1, 'settle_decision', id, 1, null)).toBeNull();
    expect(await deal(1, id, 2, ['c~p1', 'c~p2', 'c~p5'], ['few', 'near'])).toBe('dealt');
    expect(await read(2, id)).toMatchObject({ stage: 'swiping', round: 2, deck: ['c~p1', 'c~p2', 'c~p5'], dealt: ['c~p1', 'c~p2', 'c~p4', 'c~p5', 'c~p7'], relaxed: ['few', 'near'], limits: { budget: null, areas: [] } });
    expect(await vote(2, id, 'yyy', 1)).toBe(false); // a phone still on the last round
  });
});

describe('moving on', () => {
  it('passes to someone else when the starter’s account goes, and clears up after them', async () => {
    const id = await swiping(); await vote(1, id, 'nnn');
    await f(1, 'delete_my_account');
    const d = (await read(2, id))!;
    expect(d.starting).toBe(true);
    expect(d.people.map((p) => p.username)).toEqual(['user2', 'user3']);
    await vote(2, id, 'yyn'); await vote(3, id, 'yyn');
    expect(await read(2, id)).toMatchObject({ stage: 'picking', matches: ['c~p1', 'c~p4'] });
    await f(2, 'leave_decision', id); await f(3, 'delete_my_account');
    expect((await h.db.query('select 1 from decisions')).rows).toEqual([]);
  });
  it('starting over leaves every decision', async () => {
    const id = await swiping(), own = await start(2, []);
    await f(2, 'reset_my_data');
    expect(await f(2, 'my_decisions')).toEqual([]);
    expect((await read(1, id))!.people.map((p) => p.username)).toEqual(['user1', 'user3']);
    expect((await h.db.query('select 1 from decisions where id = $1', [own])).rows).toEqual([]);
  });
  it('lists what’s open, and lets go of it after two weeks', async () => {
    const id = await swiping();
    expect(await f(2, 'my_decisions')).toMatchObject([{ id, title: 'Friday', stage: 'swiping', by: 'User 1', starting: false, myState: 'in' }]);
    const { code } = (await read(1, id))!;
    await h.db.query(`update decisions set created_at = now() - interval '15 days'`);
    expect(await read(1, id)).toBeNull();
    expect(await f(4, 'join_decision', code)).toBeNull();
    expect(await vote(1, id, 'yyy')).toBe(false);
    expect(await f(1, 'my_decisions')).toEqual([]);
    expect((await h.db.query('select 1 from decisions')).rows).toEqual([]);
  });
});

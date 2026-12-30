import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { database, uid } from './db';

type Loaded = { title: string; owner: string | null; code: string; days: number; starts: string | null; people: { id: string; name: string }[]; items: { placeId: string; by: string | null; day: number | null; votes: string[]; notes: { id: string; by: string; text: string }[] }[] };
let t: Awaited<ReturnType<typeof database>>;
beforeAll(async () => { t = await database(['0013_shared_lists']); });
afterAll(() => t.db.close());
const go = async <T = string>(who: number | null, fn: string, ...args: unknown[]) => (await t.as<{ r: T }>(who, `select ${fn}(${args.map((_, i) => `$${i + 1}`).join()}) as r`, args))[0].r;
const load = (who: number | null, id: string) => go<Loaded | null>(who, 'load_shared_list', id);
const start = async (who = 1, people: number[] = [2, 3], days = 3) => (await go(who, 'start_shared_list', 'Long weekend', 'c', '2027-01-08', days, people.map(uid)))!;
const order = (l: Loaded | null, d: number | null) => l!.items.filter((x) => x.day === d).map((x) => x.placeId);
beforeEach(async () => {
  await t.db.exec(`delete from shared_lists; delete from blocks; delete from reports; delete from friendships; insert into users (id, username, name) select id, 'user' || right(id::text, 1), 'User ' || right(id::text, 1) from auth.users on conflict do nothing;
    insert into friendships values ('${uid(1)}', '${uid(2)}', true), ('${uid(1)}', '${uid(3)}', true), ('${uid(2)}', '${uid(3)}', true);`);
});

describe('who can see and change a list', () => {
  it('starts with the friends you pick and nobody else', async () => {
    const id = await start(1, [2, 4]), l = (await load(2, id))!;
    expect(l).toMatchObject({ title: 'Long weekend', starts: '2027-01-08', days: 3, owner: uid(1) }); expect(l.people.map((p) => p.name)).toEqual(['User 1', 'User 2']); expect(l.code).toMatch(/^[a-z0-9]{32}$/);
    expect(await go<unknown[]>(2, 'my_shared_lists')).toMatchObject([{ id, title: 'Long weekend', owner: false, places: [] }]);
    expect(await go(1, 'start_shared_list', '  ', null, null, 1, [])).toBeNull(); expect(await go(1, 'start_shared_list', 'x', 'nowhere', null, 1, [])).toBeNull(); expect(await go(1, 'start_shared_list', 'x', null, null, 15, [])).toBeNull();
  });
  it('tells an outsider nothing and lets them change nothing', async () => {
    const id = await start(); await go(1, 'add_shared_place', id, 'c~p1'); const note = await go(1, 'add_shared_note', id, 'c~p1', 'Go early');
    expect(await load(4, id)).toBeNull(); expect(await go(4, 'my_shared_lists')).toEqual([]);
    for (const [fn, ...args] of [['add_shared_place', 'c~p2'], ['remove_shared_place', 'c~p1'], ['restore_shared_place', 'c~p1'], ['move_shared_place', 'c~p1', 1, null], ['vote_shared_place', 'c~p1', true], ['add_shared_note', 'c~p1', 'x'], ['add_to_shared_list', uid(5)], ['rename_shared_list', 'x'], ['date_shared_list', null, 1], ['remove_from_shared_list', uid(2)], ['delete_shared_list']])
      expect(await go(4, fn as string, id, ...args), fn as string).toBe('gone');
    expect(await go(4, 'new_shared_list_code', id)).toBeNull(); await go(4, 'delete_shared_note', note); await go(4, 'report_shared_note', note);
    // A list that never existed answers the same way.
    expect(await go(4, 'add_shared_place', uid(9), 'c~p1')).toBe('gone');
    expect((await load(1, id))!.items).toMatchObject([{ placeId: 'c~p1', day: null, votes: [], notes: [{ text: 'Go early' }] }]);
    expect((await t.db.query('select 1 from reports')).rows).toHaveLength(0);
  });
  it('is closed to anyone not signed in, and the tables and helpers to everyone', async () => {
    const id = await start();
    for (const [fn, ...args] of [['load_shared_list', id], ['my_shared_lists'], ['join_shared_list', 'x'], ['add_shared_place', id, 'c~p1'], ['start_shared_list', 'x', null, null, 1, []]]) await expect(go(null, fn as string, ...args)).rejects.toMatchObject({ code: '42501' });
    for (const table of ['shared_lists', 'shared_list_members', 'shared_list_items', 'shared_list_votes', 'shared_list_notes']) await expect(t.as(1, `select * from ${table}`)).rejects.toMatchObject({ code: '42501' });
    for (const [fn, ...args] of [['take_off_shared_list', id, uid(2)], ['shared_list_people', id], ['on_shared_list', id, uid(1)], ['hold_shared_list', id], ['own_shared_list', id]]) await expect(go(1, fn as string, ...args)).rejects.toMatchObject({ code: '42501' });
  });
  it('leaves the owner’s jobs to the owner', async () => {
    const id = await start();
    for (const [fn, ...args] of [['rename_shared_list', 'x'], ['date_shared_list', null, 1], ['remove_from_shared_list', uid(3)], ['delete_shared_list']]) expect(await go(2, fn as string, id, ...args)).toBe('gone');
    expect(await go(1, 'rename_shared_list', id, ' Lakes ')).toBe('ok'); expect(await go(1, 'rename_shared_list', id, '')).toBe('no'); expect(await go(1, 'remove_from_shared_list', id, uid(1))).toBe('no');
    expect((await load(3, id))!.title).toBe('Lakes'); expect(await go(1, 'delete_shared_list', id)).toBe('ok'); expect(await load(1, id)).toBeNull();
  });
});
describe('joining and leaving', () => {
  it('works with the code until there’s a new one', async () => {
    const id = await start(1, []), { code } = (await load(1, id))!;
    expect(await go(4, 'join_shared_list', code)).toBe(id); expect(await go(4, 'join_shared_list', code)).toBe(id); expect((await load(1, id))!.people).toHaveLength(2);
    const next = await go(1, 'new_shared_list_code', id); expect(next).not.toBe(code);
    expect(await go(5, 'join_shared_list', code)).toBeNull(); expect(await go(5, 'join_shared_list', next)).toBe(id); expect(await load(4, id)).not.toBeNull();
  });
  it('shuts out someone who was removed, along with the link they had', async () => {
    const id = await start(), { code } = (await load(2, id))!;
    await go(2, 'add_shared_place', id, 'c~p1'); await go(2, 'vote_shared_place', id, 'c~p1', true); await go(2, 'add_shared_note', id, 'c~p1', 'Mine');
    expect(await go(1, 'remove_from_shared_list', id, uid(2))).toBe('ok');
    expect(await load(2, id)).toBeNull(); expect(await go(2, 'join_shared_list', code)).toBeNull(); expect(await go(2, 'vote_shared_place', id, 'c~p1', true)).toBe('gone');
    expect((await load(1, id))!.items).toMatchObject([{ placeId: 'c~p1', by: null, votes: [], notes: [] }]);
  });
  it('lets members add only their own friends', async () => {
    const id = await start(1, [2]);
    expect(await go(2, 'add_to_shared_list', id, uid(3))).toBe('ok'); expect(await go(2, 'add_to_shared_list', id, uid(5))).toBe('no');
  });
  it('hands over to whoever has been there longest, and ends when nobody is left', async () => {
    const id = await start(); await go(1, 'add_shared_place', id, 'c~p1');
    expect(await go(1, 'leave_shared_list', id)).toBe('ok'); expect((await load(3, id))!.owner).toBe(uid(2)); expect((await load(3, id))!.items[0].by).toBeNull();
    await t.db.query('delete from auth.users where id = $1', [uid(2)]); await t.db.query('insert into auth.users values ($1)', [uid(2)]);
    expect((await load(3, id))!).toMatchObject({ owner: uid(3), people: [{ id: uid(3) }] });
    await t.db.query('delete from auth.users where id = $1', [uid(3)]); await t.db.query('insert into auth.users values ($1)', [uid(3)]);
    expect((await t.db.query('select 1 from shared_lists')).rows).toHaveLength(0);
  });
});
describe('blocks', () => {
  it('nobody blocked by the owner can stay, join or be added', async () => {
    const id = await start(), { code } = (await load(2, id))!;
    await go(1, 'block_person', uid(2));
    expect(await load(2, id)).toBeNull(); const now = (await load(1, id))!.code; expect(now).not.toBe(code);
    expect(await go(2, 'join_shared_list', now)).toBeNull(); expect(await go(3, 'add_to_shared_list', id, uid(2))).toBe('no');
    await go(4, 'block_person', uid(1)); expect(await go(4, 'join_shared_list', now)).toBeNull();
  });
  it('hides names, votes and notes between two members, both ways, and only for them', async () => {
    const id = await start(); await go(2, 'add_shared_place', id, 'c~p1'); await go(2, 'vote_shared_place', id, 'c~p1', true); const note = await go(2, 'add_shared_note', id, 'c~p1', 'From 2'); await go(3, 'add_shared_note', id, 'c~p1', 'From 3');
    await go(3, 'block_person', uid(2));
    const three = (await load(3, id))!, two = (await load(2, id))!, one = (await load(1, id))!;
    expect(three.people.map((p) => p.id)).toEqual([uid(1), uid(3)]); expect(three.items[0]).toMatchObject({ by: null, votes: [], notes: [{ text: 'From 3' }] }); expect(JSON.stringify(three)).not.toContain(uid(2));
    expect(two.items[0].notes.map((n) => n.text)).toEqual(['From 2']); expect(JSON.stringify(two)).not.toContain(uid(3)); expect(JSON.stringify(await go(2, 'my_shared_lists'))).not.toContain(uid(3));
    expect(one.items[0].notes).toHaveLength(2); expect(one.people).toHaveLength(3);
    await go(3, 'report_shared_note', note); expect((await t.db.query('select 1 from reports')).rows).toHaveLength(0);
    // Handing over to someone brings their blocks along.
    await go(1, 'leave_shared_list', id); expect((await load(2, id))!.people.map((p) => p.id)).toEqual([uid(2)]); expect(await load(3, id)).toBeNull();
  });
  it('keeps one copy of a reported note, apart from reported tips', async () => {
    const id = await start(); await go(1, 'add_shared_place', id, 'c~p1'); const note = await go(2, 'add_shared_note', id, 'c~p1', 'Rude');
    await go(3, 'report_shared_note', note); await go(3, 'report_shared_note', note); await go(2, 'report_shared_note', note);
    expect((await t.db.query('select reporter, user_id, place_id, reason from reports')).rows).toEqual([{ reporter: uid(3), user_id: uid(2), place_id: `note:${note}`, reason: 'Shared list note on c~p1: Rude' }]);
  });
});
describe('places', () => {
  it('must exist, and go on once', async () => {
    const id = await start(); expect(await go(1, 'add_shared_place', id, 'c~nope')).toBe('no'); expect(await go(1, 'add_shared_place', id, 'c~p1')).toBe('ok'); expect(await go(2, 'add_shared_place', id, 'c~p1')).toBe('ok');
    expect((await load(1, id))!.items).toMatchObject([{ placeId: 'c~p1', by: uid(1) }]);
  });
  it('come off by whoever added them or the owner, and back with everything on them', async () => {
    const id = await start(); await go(2, 'add_shared_place', id, 'c~p1'); await go(3, 'vote_shared_place', id, 'c~p1', true); await go(3, 'add_shared_note', id, 'c~p1', 'Yes'); await go(3, 'move_shared_place', id, 'c~p1', 2, null);
    expect(await go(3, 'remove_shared_place', id, 'c~p1')).toBe('no'); expect(await go(1, 'remove_shared_place', id, 'c~p1')).toBe('ok'); expect((await load(2, id))!.items).toEqual([]);
    expect(await go(3, 'vote_shared_place', id, 'c~p1', true)).toBe('no'); expect(await go(2, 'restore_shared_place', id, 'c~p1')).toBe('no');
    expect(await go(1, 'restore_shared_place', id, 'c~p1')).toBe('ok'); expect((await load(2, id))!.items).toMatchObject([{ by: uid(2), day: 2, votes: [uid(3)], notes: [{ text: 'Yes' }] }]);
    await go(2, 'remove_shared_place', id, 'c~p1'); await t.db.exec(`update shared_list_items set removed_at = now() - interval '2 hours'`);
    expect(await go(2, 'restore_shared_place', id, 'c~p1')).toBe('no'); await go(3, 'add_shared_place', id, 'c~p1'); expect((await load(2, id))!.items).toMatchObject([{ by: uid(3), votes: [], notes: [] }]);
  });
  it('keep their order inside a day', async () => {
    const id = await start(); for (const n of [1, 2, 3, 4]) { await go(1, 'add_shared_place', id, `c~p${n}`); await go(1, 'move_shared_place', id, `c~p${n}`, 1, null); }
    await go(1, 'move_shared_place', id, 'c~p4', 1, 'c~p2'); expect(order(await load(1, id), 1)).toEqual(['c~p1', 'c~p4', 'c~p2', 'c~p3']);
    await go(1, 'move_shared_place', id, 'c~p1', 1, null); expect(order(await load(1, id), 1)).toEqual(['c~p4', 'c~p2', 'c~p3', 'c~p1']);
    expect(await go(1, 'move_shared_place', id, 'c~p1', 4, null)).toBe('no'); expect(await go(1, 'date_shared_list', id, null, 15)).toBe('no');
    await go(1, 'move_shared_place', id, 'c~p2', 3, null); expect(await go(1, 'date_shared_list', id, null, 1)).toBe('ok'); expect(order(await load(1, id), null)).toEqual(['c~p2']); expect((await load(1, id))!).toMatchObject({ days: 1, starts: null });
  });
  it('take changes from two people without losing either', async () => {
    const id = await start(); await Promise.all([1, 2, 3, 4, 5].map((n) => go((n % 3) + 1, 'add_shared_place', id, `c~p${n}`)));
    await Promise.all([go(1, 'move_shared_place', id, 'c~p1', 1, null), go(2, 'move_shared_place', id, 'c~p2', 1, null), go(3, 'vote_shared_place', id, 'c~p1', true), go(2, 'vote_shared_place', id, 'c~p1', true), go(1, 'rename_shared_list', id, 'New name'), go(3, 'add_shared_note', id, 'c~p2', 'Hi')]);
    const l = (await load(1, id))!, p = (x: string) => l.items.find((i) => i.placeId === x)!;
    expect(l.title).toBe('New name'); expect(l.items).toHaveLength(5); expect(order(l, 1).sort()).toEqual(['c~p1', 'c~p2']); expect(p('c~p1').votes.sort()).toEqual([uid(2), uid(3)]); expect(p('c~p2').notes).toHaveLength(1);
    // Moving ahead of a place someone else has just moved away puts it last, not nowhere.
    await go(2, 'move_shared_place', id, 'c~p2', 2, null); expect(await go(1, 'move_shared_place', id, 'c~p3', 1, 'c~p2')).toBe('ok'); expect(order(await load(1, id), 1)).toEqual(['c~p1', 'c~p3']);
  });
});
describe('limits', () => {
  it('hold for lists, people, places and notes', async () => {
    for (let i = 0; i < 20; i++) expect(await start(5, [])).toBeTruthy();
    expect(await start(5, [])).toBeNull();
    const id = await start(1, [2]), { code } = (await load(1, id))!; await go(1, 'add_shared_place', id, 'c~p1');
    for (let i = 0; i < 20; i++) expect(await go(2, 'add_shared_note', id, 'c~p1', `n${i}`)).toHaveLength(36);
    expect(await go(1, 'add_shared_note', id, 'c~p1', 'one more')).toBe('full'); expect(await go(1, 'add_shared_note', id, 'c~p1', 'x'.repeat(281))).toBe('no'); expect(await go(1, 'add_shared_note', id, 'c~p1', '  ')).toBe('no');
    await t.db.exec(`insert into places select 'c~x' || n, 'c:h', 'X', 'food', 'pizza', 1, 0, 1440, '{}', 30, '', '', 0, 0, true from generate_series(1, 199) n; insert into shared_list_items (list_id, place_id) select '${id}', 'c~x' || n from generate_series(1, 199) n;`);
    expect(await go(1, 'add_shared_place', id, 'c~p2')).toBe('full');
    await t.db.exec(`insert into auth.users select ('00000000-0000-0000-0001-0000000000' || n)::uuid from generate_series(10, 27) n; insert into users (id, username, name) select ('00000000-0000-0000-0001-0000000000' || n)::uuid, 'extra' || n, '' from generate_series(10, 27) n;
      insert into shared_list_members select '${id}', id from users where username like 'extra%';`);
    expect(await go(1, 'add_to_shared_list', id, uid(3))).toBe('full'); expect(await go(4, 'join_shared_list', code)).toBeNull(); expect((await load(1, id))!.people).toHaveLength(20);
  });
});

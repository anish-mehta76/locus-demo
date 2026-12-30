import { beforeEach, describe, expect, it } from 'vitest';
import { database, uid } from './db';

const jpeg = (size = 200, first = [0xff, 0xd8, 0xff, 0xe0]) => { const b = Buffer.alloc(size, 7); Buffer.from(first).copy(b); return b.toString('base64'); };
const id = (n: number | string) => `photo${String(n).padStart(15, '0')}`;
let db: Awaited<ReturnType<typeof database>>['db'], as: Awaited<ReturnType<typeof database>>['as'];
beforeEach(async () => { ({ db, as } = await database(['0011_photos'])); });

const save = (who: number | null, photo: string, data = jpeg()) => as<{ r: string }>(who, 'select save_photo($1, $2) r', [photo, data]).then((r) => r[0].r);
const get = (who: number | null, ids: string[], whose: number | null = null) => as<{ id: string; data: string }>(who, 'select * from get_photos($1, $2)', [ids, whose && uid(whose)]).then((r) => r.map((x) => x.id).sort());
const kept = (who: number) => as<{ r: string[] }>(who, 'select my_photo_ids() r').then((r) => r[0].r.sort());
type E = { photos?: unknown; shared?: unknown };
/** Writes the journal the way the app's save does: as that person, straight into their own row. */
const write = (who: number, journal: Record<string, E> | unknown, activity: unknown = true) =>
  as(who, 'insert into extras values ($1, $2) on conflict (user_id) do update set details = excluded.details', [uid(who), { journal, lists: [], challenges: {}, activity }]);
const age = (photo: string, days: number) => db.query(`update photos set at = now() - $2 * interval '1 day' where id = $1`, [photo, days]);

describe('saving a photo', () => {
  it('gives your own back exactly, and again after a repeated save', async () => {
    const data = jpeg(5000);
    expect(await save(1, id(1), data)).toBe('saved'); expect(await save(1, id(1), jpeg(300))).toBe('saved');
    expect(await as(1, 'select * from get_photos($1)', [[id(1), id(2)]])).toEqual([{ id: id(1), data }]);
  });
  it('takes JPEGs only, up to 400 KB, with a proper id', async () => {
    expect(await save(1, id(1), jpeg(200, [0x89, 0x50, 0x4e, 0x47]))).toBe('refused');
    expect(await save(1, id(1), 'not base64 at all!!')).toBe('refused'); expect(await save(1, id(1), '')).toBe('refused');
    expect(await save(1, id(1), jpeg(409601))).toBe('refused'); expect(await save(1, id(1), jpeg(900000))).toBe('refused');
    expect(await save(1, 'short', jpeg())).toBe('refused'); expect(await save(1, `${id(1)}'--`, jpeg())).toBe('refused');
    expect(await as(1, 'select save_photo(null, null) r')).toEqual([{ r: 'refused' }]);
    expect(await save(1, id(1), jpeg(409600))).toBe('saved');
  });
  it('refuses a picture that still says where it was taken', async () => {
    const withExif = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, 40]), Buffer.from('Exif\0\0'), Buffer.alloc(200, 7)]);
    expect(await save(1, id(1), withExif.toString('base64'))).toBe('refused');
    expect(await save(1, id(1), Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, 40]), Buffer.from('http://ns.adobe.com/xap/1.0/\0'), Buffer.alloc(200, 7)]).toString('base64'))).toBe('refused');
  });
  it('stops at 300, after letting go of old leftovers', async () => {
    await db.query(`insert into photos select $1, 'filler' || lpad(n::text, 14, '0'), decode($2, 'base64') from generate_series(1, 300) n`, [uid(1), jpeg()]);
    expect(await save(1, id(1))).toBe('full'); expect(await save(2, id(1))).toBe('saved');
    await age('filler00000000000007', 8);
    expect(await save(1, id(1))).toBe('saved'); expect(await save(1, id(2))).toBe('full');
  });
  it('is only for people with a profile, through the functions', async () => {
    await expect(save(null, id(1))).rejects.toThrow(/permission denied/); await expect(get(null, [id(1)], 1)).rejects.toThrow(/permission denied/);
    await expect(as(null, 'select my_photo_ids()')).rejects.toThrow(/permission denied/);
    await db.exec(`insert into auth.users values ('${uid(7)}')`); await expect(save(7, id(1))).rejects.toThrow(/no profile/);
    for (const sql of ['select * from photos', `delete from photos`, `select journal_photos('{}', false)`]) await expect(as(1, sql)).rejects.toThrow(/permission denied/);
  });
});

describe('who can see a photo', () => {
  beforeEach(async () => { await save(1, id(1)); await save(1, id(2)); await write(1, { a: { photos: [id(1)], shared: true }, b: { photos: [id(2)] } }); });
  it('shows a friend the ones in a shared visit, and nothing else', async () => {
    expect(await get(2, [id(1), id(2), id(3)], 1)).toEqual([id(1)]);
    expect(await get(1, [id(1), id(2)])).toEqual([id(1), id(2)]); expect(await get(1, [id(1), id(2)], 1)).toEqual([id(1), id(2)]);
    expect(await get(2, [id(1)])).toEqual([]); // without a name it means your own
  });
  it('shows nothing to an outsider, even when the profile is open to everyone', async () => {
    expect(await get(4, [id(1)], 1)).toEqual([]);
    await db.query(`update users set privacy = 'everyone' where id = $1`, [uid(1)]); expect(await get(4, [id(1)], 1)).toEqual([]);
  });
  it('stops when the owner blocks them, is blocked, unfriends them, or goes private', async () => {
    await db.query('insert into blocks values ($1, $2)', [uid(1), uid(2)]); expect(await get(2, [id(1)], 1)).toEqual([]);
    await db.query('delete from blocks'); await db.query('insert into blocks values ($2, $1)', [uid(1), uid(2)]); expect(await get(2, [id(1)], 1)).toEqual([]);
    await db.query('delete from blocks'); expect(await get(2, [id(1)], 1)).toEqual([id(1)]);
    await db.query(`update users set privacy = 'me' where id = $1`, [uid(1)]); expect(await get(2, [id(1)], 1)).toEqual([]);
    await db.query(`update users set privacy = 'friends' where id = $1`, [uid(1)]); await as(2, 'select drop_friend($1)', [uid(1)]); expect(await get(2, [id(1)], 1)).toEqual([]);
  });
  it('stops when activity is off, or the visit is no longer shared', async () => {
    const journal = { a: { photos: [id(1)], shared: true }, b: { photos: [id(2)] } };
    for (const off of [false, null, 'true', 1]) { await write(1, journal, off); expect(await get(2, [id(1)], 1)).toEqual([]); }
    for (const not of [false, 'true', null]) { await write(1, { ...journal, a: { photos: [id(1)], shared: not } }); expect(await get(2, [id(1)], 1)).toEqual([]); }
    await write(1, journal); expect(await get(2, [id(1)], 1)).toEqual([id(1)]);
  });
  it('gives nothing to someone who names another person’s photo in their own journal', async () => {
    await write(2, { x: { photos: [id(1), id(2)], shared: true } });
    for (const who of [2, 3]) expect(await get(who, [id(1), id(2)], 2)).toEqual([]);
    expect(await get(2, [id(2)], 1)).toEqual([]);
    // Saving under the same id makes a photo of their own, and leaves the first one alone.
    expect(await save(2, id(1), jpeg(500))).toBe('saved');
    expect((await as<{ data: string }>(1, 'select * from get_photos($1)', [[id(1)]]))[0].data).toBe(jpeg());
  });
  it('copes with a journal of any shape', async () => {
    for (const odd of [null, [], 'x', { a: null }, { a: { photos: 'x', shared: true } }, { a: { photos: [null, 3, {}], shared: true } }]) { await write(3, odd); expect(await get(2, [id(1)], 3)).toEqual([]); }
  });
});

describe('clearing up', () => {
  it('drops a photo with the save that takes it out, and keeps one the journal hasn’t caught up with', async () => {
    await save(1, id(1)); await save(1, id(2)); await save(2, id(1));
    await write(1, { a: { photos: [id(1)] } }); expect(await kept(1)).toEqual([id(1), id(2)]);
    await write(1, {}); expect(await kept(1)).toEqual([id(2)]);
    await age(id(2), 8); await write(1, { b: { photos: [id(2)] } }); expect(await kept(1)).toEqual([id(2)]); // late, but it made it
    await save(1, id(3)); await age(id(3), 8); await write(1, { b: { photos: [id(2)] } }); expect(await kept(1)).toEqual([id(2)]);
    expect(await kept(2)).toEqual([id(1)]);
  });
  it('works through the app’s own save', async () => {
    const d = { name: 'A', homeHood: 'c:h', favorites: [], least: [], swipes: {}, overrides: {}, checkins: [], wants: [], ranking: { great: [], fine: [], no: [] }, tips: {}, privacy: 'friends', trips: [], when: {}, visits: {}, duels: [], overrideAt: {}, lists: [], challenges: {}, activity: true, resets: 0 };
    const store = (journal: object, base: number) => as<{ r: number }>(1, 'select save_my_data($1, $2, $3) r', [{ ...d, journal }, {}, base]).then((r) => r[0].r);
    await save(1, id(1)); const rev = await store({ a: { id: 'a', placeId: 'c~p1', at: 1, photos: [id(1)], shared: true } }, 0);
    expect(await get(2, [id(1)], 1)).toEqual([id(1)]);
    await store({}, rev); expect(await kept(1)).toEqual([]);
  });
  it('clears them all on starting over or deleting the account', async () => {
    for (const who of [1, 2]) { await save(who, id(1)); await save(who, id(2)); await write(who, { a: { photos: [id(1)] } }); }
    await as(1, 'select reset_my_data()'); expect(await kept(1)).toEqual([]); expect(await kept(2)).toHaveLength(2);
    expect(await save(1, id(1))).toBe('stale'); // a device that hasn't heard yet
    expect(await as(1, 'select save_photo($1, $2, 1) r', [id(3), jpeg()])).toEqual([{ r: 'saved' }]);
    await as(2, 'select delete_my_account()'); expect((await db.query('select 1 from photos where user_id = $1', [uid(2)])).rows).toEqual([]);
  });
});

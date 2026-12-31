import { beforeEach, describe, expect, it } from 'vitest';
import { MOST, TARGET } from '@/data/my-photos-jpeg';
import { database, uid } from './db';

const NEWER = ['0010_feed', '0011_photos', '0012_decisions', '0013_shared_lists', '0014_follows', '0018_photo_room'], ROOM = 15_000_000;
const jpeg = (size = 200) => { const b = Buffer.alloc(size, 7); Buffer.from([0xff, 0xd8, 0xff, 0xe0]).copy(b); return b.toString('base64'); };
const id = (n: number) => `photo${String(n).padStart(15, '0')}`;

describe('room for photos', () => {
  let t: Awaited<ReturnType<typeof database>>;
  beforeEach(async () => { t = await database(NEWER); }, 60000);
  const save = (who: number | null, n: number, size?: number) => t.as<{ r: string }>(who, 'select save_photo($1, $2) r', [id(n), jpeg(size)]).then((r) => r[0].r);
  /** Puts photos straight in, as if they'd been there from before. */
  const have = (who: number, count: number, size: number, days = 0) => t.db.query(`insert into photos select $1, 'old' || lpad(n::text, 17, '0'), decode($2, 'base64'), now() - $4 * interval '1 day' from generate_series(1, $3::int) n`, [uid(who), jpeg(size), count, days]);
  const held = async (who: number) => (await t.db.query<{ n: number; size: number }>(`select count(*)::int n, coalesce(sum(octet_length(data)), 0)::int size from photos where user_id = $1`, [uid(who)])).rows[0];

  it('holds 15 MB for each person, and at least 48 of the biggest the app makes', async () => {
    expect(Math.floor(ROOM / TARGET)).toBe(48); expect(Math.floor(ROOM / MOST)).toBe(36);
    await have(1, 48, TARGET);
    const left = ROOM - 48 * TARGET;
    expect(await save(1, 1, left + 1)).toBe('full'); expect(await save(1, 1, left)).toBe('saved'); expect(await save(1, 2)).toBe('full');
    expect(await held(1)).toEqual({ n: 49, size: ROOM });
    expect(await save(2, 1, TARGET)).toBe('saved'); // one person being full is nobody else's problem
  });
  it('still stops at 300 small ones', async () => { await have(1, 299, 200); expect(await save(1, 1)).toBe('saved'); expect(await save(1, 2)).toBe('full'); });
  it('leaves everything with someone who already had more', async () => {
    await have(1, 60, MOST);
    expect(await save(1, 1)).toBe('full'); expect((await held(1)).n).toBe(60);
    const old = `old${'1'.padStart(17, '0')}`;
    expect((await t.as(1, 'select save_photo($1, $2) r', [old, jpeg()]))).toEqual([{ r: 'saved' }]); // sent again after a lost reply
    expect(await t.as(1, 'select id from get_photos($1)', [[old]])).toEqual([{ id: old }]);
  });
  it('lets go of old leftovers to make room, but never a photo in the journal', async () => {
    await have(1, 48, TARGET, 8);
    await t.as(1, 'insert into extras values ($1, $2)', [uid(1), { journal: { a: { photos: Array.from({ length: 40 }, (_, i) => `old${String(i + 1).padStart(17, '0')}`) } } }]);
    await t.db.query(`update photos set at = now() - interval '8 days'`); await have(2, 1, 200, 8);
    expect(await save(1, 1, TARGET)).toBe('saved'); expect((await held(1)).n).toBe(41); expect((await held(2)).n).toBe(1);
  });
  it('stops for everyone at 300 MB of photos, and starts again once some have gone', async () => {
    await t.db.exec(`alter table photos drop constraint photos_data_check`); // four big rows are quicker than a thousand
    await t.db.exec(`insert into photos select u.id, 'huge' || lpad(n::text, 16, '0'), decode(repeat('ab', 38000000), 'hex') from users u, generate_series(1, 4) n where username in ('user5', 'user6')`);
    expect(await save(1, 1)).toBe('full');
    await t.db.exec(`delete from photos where id = 'huge${'1'.padStart(16, '0')}'`); expect(await save(1, 1)).toBe('saved'); // the file is as big as ever
  }, 60000);
  it('keeps its helpers to itself, and is still only for people signed in', async () => {
    for (const who of [1, null]) for (const sql of [`photo_room('${uid(2)}', 1)`, 'photos_full(1)']) await expect(t.as(who, `select ${sql}`)).rejects.toThrow(/permission denied/);
    await expect(save(null, 1)).rejects.toThrow(/permission denied/);
  });
});

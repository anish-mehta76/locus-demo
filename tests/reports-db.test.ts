/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { database, uid } from './db';

const BEFORE = ['0010_feed', '0011_photos', '0012_decisions', '0013_shared_lists', '0014_follows'];
type Report = { reporter: string; user_id: string; place_id: string; reason: string | null };

describe('reports', () => {
  let t: Awaited<ReturnType<typeof database>>;
  const one = async <T>(who: number | null, sql: string, args: unknown[] = []) => (await t.as<{ x: T }>(who, `select ${sql} x`, args))[0].x;
  const filed = async () => (await t.db.query<Report>('select reporter, user_id, place_id, reason from reports order by id')).rows;
  const tip = (n: number, who: number, place = 'c~p1') => one<boolean>(n, 'report_tip($1, $2)', [uid(who), place]);
  /** As if this person had already filed so many today. */
  const already = (n: number, many: number, age = '1 hour') => t.db.query(`insert into reports (reporter, user_id, place_id, reason, created_at) select $1, $2, 'old' || g, 'x', now() - $3::interval from generate_series(1, $4::int) g`, [uid(n), uid(6), age, many]);
  beforeAll(async () => { t = await database([...BEFORE, '0017_reports']); }, 60000);
  beforeEach(async () => {
    // 1, 2 and 3 follow each other. 2 has two tips and shares a visit. 4 follows nobody.
    await t.db.exec(`truncate reports, checkins, extras, history, shared_lists, blocks cascade;
      insert into checkins select '${uid(2)}', 'c~p' || n from generate_series(1, 2) n;
      insert into ratings (user_id, place_id, bucket, position, score, tip) select '${uid(2)}', 'c~p' || n, 'great', n, 9, 'Rude tip ' || n from generate_series(1, 2) n;`);
    const now = Date.now();
    await t.db.query('insert into history values ($1, $2)', [uid(2), { when: { 'c~p1': now }, visits: { 'c~p1': [now] } }]);
    await t.db.query('insert into extras values ($1, $2)', [uid(2), { activity: true, journal: { j1: { placeId: 'c~p1', at: now, shared: true, note: 'Rude note' } } }]);
  });
  const note = async () => {
    const list = await one<string>(1, `start_shared_list('Trip', 'c', null, 1, $1)`, [[uid(2)]]);
    await one(1, `add_shared_place($1, 'c~p1')`, [list]);
    return one<string>(2, `add_shared_note($1, 'c~p1', 'Rude words')`, [list]);
  };

  it('can’t be written straight into the table, or through the helper', async () => {
    for (const n of [1, 4, null]) {
      await expect(t.as(n, 'insert into reports (reporter, user_id, place_id, reason) values ($1, $2, $3, $4)', [uid(n ?? 1), uid(2), 'c~p1', 'spam'])).rejects.toThrow(/permission denied/);
      await expect(t.as(n, `select file_report($1, 'c~p1', 'spam')`, [uid(2)])).rejects.toThrow(/permission denied/);
    }
    await expect(t.as(null, `select report_tip($1, 'c~p1')`, [uid(2)])).rejects.toThrow(/permission denied/);
    expect(await filed()).toEqual([]);
  });
  it('keep the words when they’re honest, and hide them from whoever reported', async () => {
    expect(await tip(1, 2)).toBe(true);
    expect(await one(3, `report_activity($1, 'c~p1')`, [uid(2)])).toBe(true);
    const id = await note(); expect(await one(1, 'report_shared_note($1)', [id])).toBe('ok');
    const rows = await filed(); expect(rows).toHaveLength(3);
    expect(rows[0]).toEqual({ reporter: uid(1), user_id: uid(2), place_id: 'c~p1', reason: 'Rude tip 1' });
    expect(rows[1]).toMatchObject({ reporter: uid(3), user_id: uid(2), place_id: 'c~p1', reason: expect.stringMatching(/Rude tip 1.*Rude note/) });
    expect(rows[2]).toEqual({ reporter: uid(1), user_id: uid(2), place_id: `note:${id}`, reason: 'Shared list note on c~p1: Rude words' });
    expect(JSON.stringify(await one(3, 'friend_feed()'))).not.toContain('Rude');
    expect((await one<{ reported: string[] }>(1, 'my_people()')).reported).toContain(`${uid(2)}|c~p1`);
  });
  it('answer the same and file nothing for what the person can’t see, isn’t there, or is their own', async () => {
    const id = await note();
    for (const [n, who, place] of [[4, 2, 'c~p1'], [1, 2, 'c~p9'], [1, 3, 'c~p1'], [2, 2, 'c~p1']] as const) {
      expect(await tip(n, who, place)).toBe(true); expect(await one(n, 'report_activity($1, $2)', [uid(who), place])).toBe(true);
    }
    for (const [n, x] of [[4, id], [3, id], [2, id], [1, uid(9)]] as const) expect(await one(n, 'report_shared_note($1)', [x])).toBe('ok');
    expect(await filed()).toEqual([]);
  });
  it('count once, whichever way the same thing is reported', async () => {
    const id = await note();
    for (let i = 0; i < 2; i++) { await tip(1, 2); await one(1, `report_activity($1, 'c~p1')`, [uid(2)]); await one(1, 'report_shared_note($1)', [id]); }
    expect((await filed()).map((r) => r.place_id)).toEqual(['c~p1', `note:${id}`]);
    // Two at the same moment would both miss the check above, so the table refuses the second.
    await expect(t.db.query('insert into reports (reporter, user_id, place_id) values ($1, $2, $3)', [uid(1), uid(2), 'c~p1'])).rejects.toThrow(/one_report_each/);
    await tip(3, 2); expect(await filed()).toHaveLength(3); // somebody else still can
  });
  it('stop keeping the words after 50 in a day, but still hide them', async () => {
    await already(1, 49);
    expect(await tip(1, 2)).toBe(true); expect(await tip(1, 2, 'c~p2')).toBe(true);
    const id = await note(); expect(await one(1, 'report_shared_note($1)', [id])).toBe('ok');
    expect((await filed()).slice(49).map((r) => [r.place_id, r.reason])).toEqual([['c~p1', 'Rude tip 1'], ['c~p2', null], [`note:${id}`, null]]);
    expect((await one<{ reported: string[] }>(1, 'my_people()')).reported).toContain(`${uid(2)}|c~p2`);
    await tip(3, 2); expect((await filed()).at(-1)!.reason).toBe('Rude tip 1'); // each person has their own limit
  });
  it('keep nothing more after 500 in a day, and start again the next', async () => {
    await already(1, 500);
    expect(await tip(1, 2)).toBe(true); expect(await filed()).toHaveLength(500);
    await t.db.exec(`update reports set created_at = now() - interval '25 hours'`);
    await tip(1, 2); expect((await filed()).at(-1)!.reason).toBe('Rude tip 1');
  });
  it('leave out made-up reports dated in the future', async () => {
    await already(1, 500, '-1 year');
    await tip(1, 2); expect((await filed()).at(-1)!.reason).toBe('Rude tip 1');
  });
  it('keep every copy that was there before', async () => {
    const old = await database(BEFORE);
    await old.db.query(`insert into reports (reporter, user_id, place_id, reason) select $1::uuid, $2::uuid, p, 'copy' from generate_series(1, 3), unnest(array['c~p1', null, (select string_agg(md5(g::text), '') from generate_series(1, 1000) g)]) p`, [uid(1), uid(2)]);
    await old.db.exec(readFileSync(new URL('../supabase/migrations/0017_reports.sql', import.meta.url), 'utf8'));
    expect((await old.db.query('select 1 from reports')).rows).toHaveLength(9);
    expect((await old.db.query(`select 1 from reports where place_id = 'c~p1' and not again`)).rows).toHaveLength(1);
  }, 60000);
});

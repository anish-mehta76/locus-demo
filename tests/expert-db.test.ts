import { expect, it } from 'vitest';
import { isExpert } from '@/logic/status';
import { database, uid } from './db';

it('calls someone a local by the same rule as the app', async () => {
  const { db } = await database(['0019_expert']);
  await db.exec(`insert into neighborhoods values ('c:x', 'c', 'X', null, 0, 0), ('c:none', 'c', 'None', null, 0, 0);
    insert into places select 'c~x' || n, 'c:x', 'X' || n, 'food', 'pizza', 1, 0, 1440, '{}', 30, '', '', 0, 0, true from generate_series(1, 200) n`);
  const local = async (hood = 'c:x') => (await db.query<{ l: boolean }>(`select is_local('${uid(4)}', '${hood}') l`)).rows[0].l;
  const visit = (from: number, to: number) => db.exec(`insert into checkins (user_id, place_id) select '${uid(4)}', 'c~x' || n from generate_series(${from}, ${to}) n`);
  expect(await local('c:h')).toBe(true); // home
  expect(await local('c:none')).toBe(false); // nowhere to have been
  await visit(1, 10);
  expect(await local()).toBe(false); // 10 of 200, before the counts are loaded
  await db.exec(`update neighborhoods set core = 20 where id = 'c:x'`);
  for (let n = 10; n < 30; n++) { expect(await local(), `${n} of 20`).toBe(isExpert(Math.min(n, 20), 20)); await visit(n + 1, n + 1); }
});

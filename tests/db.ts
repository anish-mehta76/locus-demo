/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const at = (f: string) => new URL(`../supabase/migrations/${f}`, import.meta.url);
export const uid = (n: number) => `00000000-0000-0000-0000-00000000000${n}`;
const f0014 = (extra: string[]) => extra.includes('0014_follows'); // friendships became follows
/**
 * A throwaway database with the base migrations (up to 0009) and any others named, for testing one feature on its own.
 * It holds people 1 to 6 (`user1`…, privacy "friends"), a city `c`, an area `c:h`, and places `c~p1` to `c~p9`: food, then walks, then museums, three of each.
 * People 1, 2 and 3 are all friends with each other. 4, 5 and 6 are friends with nobody.
 */
export async function database(extra: string[] = []) {
  const db = await PGlite.create();
  await db.exec(`create schema auth; create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create role service_role; create role anon; create role authenticated; grant usage on schema public, auth to authenticated, anon;`);
  for (const f of readdirSync(at('.')).sort()) if (f < '0010' || extra.some((x) => f === `${x}.sql`)) await db.exec(readFileSync(at(f), 'utf8'));
  await db.exec(`insert into auth.users select ('00000000-0000-0000-0000-00000000000' || n)::uuid from generate_series(1, 6) n;
    insert into cities values ('c', 'C', 'NY', 1, 0, 0); insert into neighborhoods values ('c:h', 'c', 'H', null, 0, 0);
    insert into places select 'c~p' || n, 'c:h', 'P' || n, (array['food', 'walks', 'museums'])[(n + 2) / 3], (array['pizza', 'walk', 'museum'])[(n + 2) / 3], 1, 0, 1440, '{}', 30, '', '', 0, 0, true from generate_series(1, 9) n;
    insert into users (id, username, name, home_neighborhood_id) select ('00000000-0000-0000-0000-00000000000' || n)::uuid, 'user' || n, 'User ' || n, 'c:h' from generate_series(1, 6) n;
  `);
  const pairs = [[1, 2], [1, 3], [2, 3]], follows = f0014(extra);
  for (const [a, b] of pairs) await db.exec(follows ? `insert into follows values ('${uid(a)}', '${uid(b)}', true), ('${uid(b)}', '${uid(a)}', true)` : `insert into friendships values ('${uid(a)}', '${uid(b)}', true)`);
  /** Runs one statement as a signed-in person, or as nobody with null. */
  const as = async <T>(who: number | null, sql: string, args: unknown[] = []) => db.transaction(async (tx) => {
    await tx.query(`select set_config('test.uid', $1, true)`, [who ? uid(who) : '']);
    await tx.exec(`set local role ${who ? 'authenticated' : 'anon'}`);
    return (await tx.query<T>(sql, args)).rows;
  });
  return { db, as };
}

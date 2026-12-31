// Loads supabase/seed.sql (npm run seed) into the linked Supabase project, then compares every id to make sure it all arrived.
// `supabase db push --include-seed` only does this the first time: after that it notes that the file changed and loads nothing.
// Places are added and updated, never removed, and accounts aren't touched. If the app shows a place the database doesn't
// have, an account that picks it can't save, so run this before publishing new places. `--check` only compares.
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile), root = new URL('..', import.meta.url).pathname, TABLES = ['cities', 'neighborhoods', 'places'], MAX = 1_000_000;
const supabase = (...args) => run('npx', ['supabase', 'db', 'query', '--remote', '--output-format', 'json', ...args], { cwd: root, maxBuffer: 1 << 26 });
const statements = readFileSync(`${root}supabase/seed.sql`, 'utf8').split(/(?<=^on conflict .*;)\n/m).filter((x) => x.trim());
const want = Object.fromEntries(TABLES.map((t) => [t, []]));
for (const s of statements) {
  const table = /^insert into (\w+) /.exec(s)?.[1];
  if (!TABLES.includes(table)) throw new Error(`seed.sql has something other than places in it: ${s.slice(0, 80)}`);
  for (const m of s.matchAll(/^\('([^']+)'/gm)) want[table].push(m[1]);
}
if (!process.argv.includes('--check')) {
  const dir = mkdtempSync(path.join(tmpdir(), 'locus-places-'));
  try {
    const files = { cities: [], neighborhoods: [], places: [] };
    for (const s of statements) {
      const list = files[/^insert into (\w+) /.exec(s)[1]];
      if (!list.length || list.at(-1).length + s.length > MAX) list.push('');
      list[list.length - 1] += `${s}\n`;
    }
    for (const t of TABLES) { // a neighborhood needs its city first, and a place its neighborhood
      const todo = files[t].map((sql, i) => { const f = path.join(dir, `${t}-${i}.sql`); writeFileSync(f, sql); return f; });
      await Promise.all([1, 2, 3].map(async () => { for (let f; (f = todo.shift());) await supabase('--yes', '--file', f); }));
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
let missing = 0;
await Promise.all(TABLES.map(async (t) => {
  const { stdout } = await supabase('--read-only', `select string_agg(id, ',') as ids from ${t}`);
  const have = new Set(/"ids":\s*"([^"]*)"/.exec(stdout)?.[1].split(',')), gone = want[t].filter((id) => !have.has(id));
  missing += gone.length;
  console.log(`${t}: ${want[t].length} in the app, ${gone.length} missing from the database${gone.length ? `, like ${gone.slice(0, 3).join(', ')}` : ''}`);
}));
if (missing) { console.error('Accounts that pick a missing one can’t save. Run npm run seed:push.'); process.exitCode = 1; }

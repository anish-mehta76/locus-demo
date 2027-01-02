// Writes every city, neighborhood and place to supabase/seed.sql, using the app's own loader so the ids match.
// Safe to run again after a map update: rows are updated, never removed, so nobody loses a check-in.
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const root = new URL('..', import.meta.url).pathname;
globalThis.require = createRequire(`${root}src/data/state-files.ts`); // the app's loader reads state files with require
const vite = await createServer({ root, configFile: `${root}vitest.config.mts`, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
const { CITIES, coreCount, loadCity } = await vite.ssrLoadModule('/src/data/index.ts');
const all = [];
for (const c of CITIES) all.push(await loadCity(c.id));
await vite.close();

const q = (v) => v == null ? 'null' : typeof v === 'number' || typeof v === 'boolean' ? String(v) : Array.isArray(v) ? `'{${v.join(',')}}'` : `'${String(v).replaceAll("'", "''")}'`;
const out = [];
function table(name, cols, rows) {
  const seen = new Map();
  rows = rows.filter((r) => {
    const now = JSON.stringify(r), before = seen.get(r[0]);
    if (before && before !== now) throw new Error(`Two different rows in ${name} share the id ${r[0]}`);
    seen.set(r[0], now);
    return !before; // the source lists a few places twice
  });
  const update = cols.slice(1).map((c) => `${c} = excluded.${c}`).join(', ');
  for (let i = 0; i < rows.length; i += 500) out.push(`insert into ${name} (${cols.join(', ')}) values\n${rows.slice(i, i + 500).map((r) => `(${r.map(q).join(', ')})`).join(',\n')}\non conflict (id) do update set ${update};`);
  console.log(`${name}: ${rows.length}`);
}
table('cities', ['id', 'name', 'state', 'population', 'lat', 'lng'], all.map(({ city: c }) => [c.id, c.name, c.state, c.population, c.lat, c.lng]));
table('neighborhoods', ['id', 'city_id', 'name', 'borough', 'lat', 'lng', 'core'], all.flatMap((d) => d.hoods.map((h) => [h.id, h.cityId, h.name, h.borough, h.lat, h.lng, coreCount(h.id)])));
table('places', ['id', 'neighborhood_id', 'name', 'category', 'kind', 'price', 'opens', 'closes', 'closed_days', 'minutes', 'blurb', 'address', 'lat', 'lng', 'is_demo'],
  all.flatMap((d) => d.places.map((p) => [p.id, p.hoodId, p.name, p.category, p.kind, p.price, p.open, p.close, p.closedDays, p.minutes, p.blurb, p.address, p.lat, p.lng, p.demo])));
writeFileSync(`${root}supabase/seed.sql`, out.join('\n') + '\n');

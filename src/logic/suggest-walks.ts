import { details } from '@/config/kinds';
import type { Hood, Place } from '@/types';
import { km } from './geo';

// A suggested stroll connects nearby points of interest. It isn't a surveyed footpath.
export function suggestWalks(hoods: Hood[], places: Place[]): Place[] {
  const groups = new Map<string, Place[]>();
  for (const p of places) {
    if (p.path || ['stadium', 'aquarium', 'zoo', 'amusement park'].includes(p.kind)) continue;
    if (!groups.has(p.hoodId)) groups.set(p.hoodId, []);
    groups.get(p.hoodId)!.push(p);
  }
  const weight = (p: Place) => p.fame + (p.category === 'parks' ? 6 : p.category === 'landmarks' ? 5 :
    p.category === 'shopping' || p.category === 'museums' ? 4 : ['coffee', 'bakery'].includes(p.kind) ? 3 : 0);
  const result: Place[] = [];
  for (const h of hoods) {
    const pool = groups.get(h.id) ?? [];
    let best = -Infinity, pair: Place[] = [];
    for (const a of pool) for (const b of pool) {
      if (a.name === b.name || a.id >= b.id) continue;
      const d = km(a, b);
      if (d < .18 || d > 1.45) continue;
      const score = weight(a) + weight(b) + Number(a.category !== b.category) - 4 * Math.abs(d - .85);
      if (score > best) { best = score; pair = [a, b]; }
    }
    if (!pair.length) continue;
    const [a, b] = pair, direct = km(a, b);
    const via = pool.filter(p => p.name !== a.name && p.name !== b.name && weight(p) >= 3 &&
      Math.min(km(a, p), km(b, p)) > .12 && km(a, p) + km(b, p) <= direct * 1.28)
      .sort((p, q) => weight(q) - weight(p))[0];
    const points = via ? [a, via, b] : pair;
    const path = points.map(({ lat, lng }) => ({ lat, lng }));
    const length = via ? km(a, via) + km(via, b) : direct;
    const shopping = points.filter(p => p.category === 'shopping').length >= 2;
    const kind = shopping ? 'shopping street' : 'walk';
    const theme = shopping ? 'Window shopping' : points.some(p => p.category === 'parks') ? 'Park walk' :
      points.some(p => p.category === 'museums') ? 'Art walk' : 'Neighborhood walk';
    result.push({
      ...details(kind), ...path[0], category: 'walks', kind, cityId: h.cityId, hoodId: h.id,
      name: theme + ' in ' + h.name, id: h.cityId + '~walk-' + points.map(p => p.id.split('~')[1]).join('-'),
      path, end: path[path.length - 1], km: +length.toFixed(2), minutes: Math.ceil((length * 18 + 10) / 5) * 5,
      waypoints: points.map(p => p.id), address: '', demo: false, fame: 0,
      blurb: 'Suggested stroll from ' + a.name + (via ? ' past ' + via.name : '') + ' to ' + b.name.replace(/[.]+$/, '') + '.',
    });
  }
  return result;
}

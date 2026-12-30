import { useEffect, useState } from 'react';
import { km } from '@/logic/geo';
import type { Place } from '@/types';
import { city, hood, stateName } from '.';

/**
 * Real photos, looked up on Wikipedia when a place comes on screen. Only freely licensed ones, only when the article is
 * clearly about this place, and always with the photographer's name. Anything less sure keeps its illustration.
 */
export type Photo = { url: string; width: number; height: number; /** The article it came from. */ title: string; author: string; license: string; licenseUrl?: string; /** The file's own page, with its full terms. */ page: string };
type Page = { title: string; index?: number; pageimage?: string; coordinates?: { lat: number; lon: number }[]; redirects?: { title: string }[] };
type Meta = Record<string, { value: string } | undefined>;
type Info = { thumburl?: string; url: string; thumbwidth?: number; thumbheight?: number; width?: number; height?: number; descriptionurl: string; mime?: string; extmetadata?: Meta };

/** Articles come from one and files from the other, which also splits the load between them. */
const WIKIPEDIA = 'https://en.wikipedia.org', COMMONS = 'https://commons.wikimedia.org', WIDTH = 960;
/** Places Wikipedia tends to know. An ordinary restaurant or shop isn't asked about. */
export const worthAsking = (p: Place) => !p.demo && !p.path && (['museums', 'landmarks', 'parks', 'stage'].includes(p.category) || (p.fame >= 2 && !['food', 'drinks'].includes(p.category)));

/** Words that say where or how official, never which place. */
const FILLER = ['the', 'of', 'at', 'and', 'in', 'a', 'national', 'historic', 'historical', 'site', 'nyc'];
const SAME: Record<string, string> = { theatre: 'theater', theatres: 'theater', theaters: 'theater', centre: 'center', st: 'saint', ft: 'fort', mt: 'mount', gardens: 'garden' };
/** An article on one of these borrows the place's name without being the place. */
const NOT_A_PLACE = /\b(film|movie|album|song|novel|series|episode|station|band|company|riot|disaster|disambiguation|department)\b/i;
const words = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[’'.]/g, '').split(/[^a-z0-9]+/).filter(Boolean).map((w) => SAME[w] ?? w);
/** The words that set a name apart: brackets, filler, and the names of the area around it all dropped. */
export function nameKey(name: string, area: string[] = []) {
  const all = words(name.replace(/\([^)]*\)/g, ' ')), strip = (list: string[]) => all.filter((w) => !list.includes(w));
  const bare = strip(FILLER), local = strip([...FILLER, ...area.flatMap(words)]);
  // "Museum of the City of New York" is nothing without its city, so that only goes when two real words are left.
  return { bare: bare.join(' '), local: local.length > 1 ? local.join(' ') : bare.join(' ') };
}
/** How sure we are that an article is about this place: 2 by its own name, 1 by another name it's known by, 0 not sure. */
export function sameName(place: string, page: Pick<Page, 'title' | 'redirects'>, area: string[] = []): 0 | 1 | 2 {
  if (NOT_A_PLACE.test(page.title) && !NOT_A_PLACE.test(place)) return 0;
  const mine = nameKey(place, area), same = (title: string) => { const k = nameKey(title, area); return !!mine.bare && (k.bare === mine.bare || k.local === mine.local); };
  if (same(page.title)) return 2;
  return page.redirects?.some((r) => !NOT_A_PLACE.test(r.title) && same(r.title)) ? 1 : 0;
}
/** Logos, seals, maps and archive prints aren't what a place looks like today. */
export const looksLikePhoto = (file: string) => /\.(jpe?g|webp)$/i.test(file) && !/logo|shield|seal|\bmap\b|_map|diagram|floor.?plan|poster|postcard|engraving|LCCN|HABS|(^|\D)1[6-8]\d\d(\D|$)/i.test(file);
/** A park's pin and its article can be a long way apart; a building's can't. */
const reach = (p: Place) => (p.category === 'parks' ? 3 : p.fame >= 2 ? 1.2 : 0.6);
export function pickPage(p: Place, pages: Page[], area: string[] = []) {
  return pages.flatMap((page) => {
    const at = page.coordinates?.[0], sure = sameName(p.name, page, area);
    if (!at || km(p, { lat: at.lat, lng: at.lon }) > reach(p)) return [];
    // Another name can belong to one room of a bigger building, so only well-known places get matched that way.
    return sure === 2 || (sure === 1 && p.fame >= 1) ? [{ page, sure }] : [];
  }).sort((a, b) => b.sure - a.sure || (a.page.index ?? 0) - (b.page.index ?? 0))[0]?.page;
}
/** Many museums lead with their logo. Then the best picture is one further down whose own name says it shows this place. */
export function pickFile(title: string, files: string[]) {
  const need = nameKey(title).bare.split(' ');
  return files.find((f) => { const has = new Set(words(f)); return looksLikePhoto(f) && need.every((w) => has.has(w)); });
}
const plain = (html = '') => html.replace(/<(style|script)[^>]*>[\s\S]*?<\/\1>/gi, '').replace(/<[^>]+>/g, ' ').replace(/&(amp|quot|lt|gt|nbsp|#0?39);/g, (_, c: string) => ({ amp: '&', quot: '"', lt: '<', gt: '>', nbsp: ' ' })[c] ?? '’').replace(/\s+/g, ' ').trim();
const https = (u?: string) => { const x = u?.replace(/^(http:)?\/\//, 'https://'); return x?.startsWith('https://') ? x : undefined; };
/** Null unless there's a license and somebody to credit. */
export function photoFrom(title: string, info?: Info): Photo | null {
  const m = info?.extmetadata, license = plain(m?.LicenseShortName?.value), author = plain(m?.Attribution?.value) || plain(m?.Artist?.value), url = https(info?.thumburl ?? info?.url), page = https(info?.descriptionurl);
  const free = /^(cc0|cc[ -]by|public domain|pd\b|fal|attribution|no restrictions|gfdl)/i.test(license), open = /^(cc0|public domain|pd\b|no restrictions)/i.test(license);
  if (!info || !url || !page || !free || /\b(nc|nd)\b/i.test(license) || (!author && !open)) return null;
  const width = info.thumbwidth ?? info.width ?? 0, height = info.thumbheight ?? info.height ?? 0;
  if (width < 600 || height < 340 || width / height > 2.6) return null;
  return { url, width, height, title, author: author.length > 60 ? `${author.slice(0, 57).trim()}…` : author || 'Unknown', license, licenseUrl: https(m?.LicenseUrl?.value), page };
}

/** Thrown when the lookup itself failed, which says nothing about whether a photo exists. */
class Unanswered extends Error {}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Wikipedia allows a visitor a handful of quick requests, so ours leave with a gap, and all of them hold off when it says to. */
export const PACE = { gap: 600, hold: 4000, tries: 3 };
let nextSlot = 0;
async function ask<X>(host: string, query: Record<string, string>, get: typeof fetch): Promise<X[]> {
  const url = `${host}/w/api.php?${Object.entries({ action: 'query', format: 'json', formatversion: '2', origin: '*', ...query }).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`;
  for (let i = 0; i < PACE.tries; i++) {
    for (let now = Date.now(); now < nextSlot; now = Date.now()) await wait(nextSlot - now);
    nextSlot = Date.now() + PACE.gap;
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 9000);
    try {
      const r = await get(url, { signal: stop.signal }).catch(() => null);
      if (!r) continue; // a dropped connection is worth another go
      if (r.status === 429) { nextSlot = Date.now() + Math.max(PACE.hold, Number(r.headers.get('retry-after') ?? 0) * 1000) * (i + 1); continue; }
      if (!r.ok) throw new Unanswered();
      const body = await r.json() as { query?: { pages?: X[] }; error?: unknown };
      if (body.error) { nextSlot = Date.now() + PACE.hold; continue; } // usually their search being busy
      return body.query?.pages ?? [];
    } catch { throw new Unanswered(); } finally { clearTimeout(timer); }
  }
  throw new Unanswered();
}
export async function lookUp(p: Place, area: string[], get: typeof fetch = fetch): Promise<Photo | null> {
  const near = `nearcoord:${Math.round(reach(p) * 1000)}m,${p.lat.toFixed(4)},${p.lng.toFixed(4)}`;
  const pages = await ask<Page>(WIKIPEDIA, { generator: 'search', gsrsearch: `${near} ${p.name.replace(/[^\p{L}\p{N}’' .-]+/gu, ' ').replace(/’/g, "'")}`, gsrlimit: '6', gsrnamespace: '0', prop: 'pageimages|coordinates|redirects', piprop: 'name', pilicense: 'free', rdlimit: 'max', rdnamespace: '0', colimit: 'max' }, get);
  const page = pickPage(p, pages, area);
  if (!page) return null;
  let name = page.pageimage && looksLikePhoto(page.pageimage) ? page.pageimage : undefined;
  if (!name) {
    const [all] = await ask<{ images?: { title: string }[] }>(WIKIPEDIA, { titles: page.title, prop: 'images', imlimit: 'max' }, get);
    name = pickFile(page.title, (all?.images ?? []).map((x) => x.title.replace(/^File:/, '')));
  }
  if (!name) return null;
  const [file] = await ask<{ imageinfo?: Info[] }>(COMMONS, { titles: `File:${name}`, prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiurlwidth: String(WIDTH), iiextmetadatafilter: 'Artist|Attribution|LicenseShortName|LicenseUrl' }, get);
  return photoFrom(page.title, file?.imageinfo?.[0]);
}

const known = new Map<string, Photo | null>(), asking = new Map<string, Promise<Photo | null>>(), line: { go: () => void; skip: () => void }[] = [];
let busy = 0;
/** Two at a time: a page of places shouldn't arrive at Wikipedia all at once. */
const AT_ONCE = 2, MOST_WAITING = 12;
const next = () => { while (busy < AT_ONCE && line.length) { busy++; line.pop()!.go(); } }; // newest first, since that's what's on screen
export function photoOf(p: Place, get: typeof fetch = fetch): Promise<Photo | null> {
  if (!worthAsking(p)) return Promise.resolve(null);
  if (known.has(p.id)) return Promise.resolve(known.get(p.id)!);
  const have = asking.get(p.id);
  if (have) return have;
  const c = city(p.cityId), h = hood(p.hoodId), area = [c.name, stateName(c.state), h.name, h.borough ?? '', 'New York City'].filter((x) => x !== 'New York City' || c.id === 'new-york-ny');
  const job = new Promise<Photo | null>((done) => {
    line.push({ skip: () => { asking.delete(p.id); done(null); }, go: () => {
      // A failed lookup isn't remembered, so the place gets another chance next time it's opened.
      lookUp(p, area, get).then((x) => { known.set(p.id, x); return x; }, () => null).then((x) => { asking.delete(p.id); busy--; done(x); next(); });
    } });
    // Someone scrolling fast has moved on from the oldest ones.
    if (line.length > MOST_WAITING) line.shift()!.skip();
  });
  asking.set(p.id, job); next();
  return job;
}
export function usePhoto(p: Place): Photo | null {
  const [got, set] = useState<{ id: string; photo: Photo | null }>({ id: p.id, photo: known.get(p.id) ?? null });
  useEffect(() => { let on = true; photoOf(p).then((photo) => { if (on) set({ id: p.id, photo }); }); return () => { on = false; }; }, [p]);
  return got.id === p.id ? got.photo : known.get(p.id) ?? null;
}

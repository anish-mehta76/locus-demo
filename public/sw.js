// Keeps the website working without a connection: the app itself, cities already opened and some map tiles.
//
// Only files with a fingerprint in their name are served from here first. Everything else (the page, the preview
// build's app.js, place data) asks the network first and falls back to the copy, so a new release always shows up
// on the next visit. Nothing else is touched: photos and live hours go straight to the network.
const SCOPE = new URL(self.registration.scope), VERSION = 1;
// Other apps can share this address's storage, so every name starts with where this one lives.
const MINE = `locus:${SCOPE.pathname}:`, APP = `${MINE}app-${VERSION}`, DATA = `${MINE}data-${VERSION}`, TILES = `${MINE}tiles-${VERSION}`;
const LIMIT = { [APP]: 60, [DATA]: 30, [TILES]: 400 };
const HOME = SCOPE.href;

/** Which cache a request belongs to, and whether the copy can be used without asking. */
function rule(href) {
  const u = new URL(href);
  if (u.origin === 'https://tiles.openfreemap.org') return { name: TILES, first: u.pathname.endsWith('.pbf') };
  if (u.origin !== SCOPE.origin || !u.pathname.startsWith(SCOPE.pathname)) return null;
  const path = u.pathname.slice(SCOPE.pathname.length);
  if (path === 'sw.js') return null;
  if (path.startsWith('data/')) return { name: DATA, first: false };
  if (/^(_expo\/static|assets|files)\//.test(path)) return { name: APP, first: /[.-][0-9a-f]{32}\./.test(path) };
  return /\.(png|ico)$/.test(path) ? { name: APP, first: false } : null;
}
async function keep(name, key, response) {
  if (!response.ok) return;
  const cache = await caches.open(name);
  await cache.put(key, response);
  const keys = await cache.keys(), over = keys.length - LIMIT[name];
  if (over > 0) await Promise.all(keys.slice(0, over).map((k) => cache.delete(k))); // oldest first
}
const ignore = () => {}; // no room, or storage is off: the app still works online

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith(MINE) && !(k in LIMIT)) await caches.delete(k);
  await self.clients.claim();
})()));
// The first visit loads everything before this is running, so the page sends over what it already has.
self.addEventListener('message', (e) => {
  if (e.data?.type !== 'have' || !Array.isArray(e.data.urls)) return;
  e.waitUntil(Promise.all([[HOME, APP], ...e.data.urls.slice(0, 200).flatMap((u) => { try { const r = rule(u); return r ? [[u, r.name]] : []; } catch { return []; } })].map(async ([u, name]) => {
    if (!(await (await caches.open(name)).match(u))) await keep(name, u, await fetch(u));
  }).map((p) => p.catch(ignore))));
});
self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  // The invite page only passes people on, so it must never be kept as the app's own page.
  if (request.mode === 'navigate' && new URL(request.url).pathname.startsWith(`${SCOPE.pathname}join/`)) return;
  // Every address in the app is the same page, so one copy of it answers for all of them.
  const page = request.mode === 'navigate', r = page ? { name: APP, first: false } : rule(request.url);
  if (!r) return;
  const key = page ? HOME : request.url;
  e.respondWith((async () => {
    const copy = () => caches.open(r.name).then((c) => c.match(key)).catch(() => undefined);
    if (r.first) { const have = await copy(); if (have) return have; }
    try {
      const got = await fetch(request);
      if (got.ok && !got.redirected) e.waitUntil(keep(r.name, key, got.clone()).catch(ignore));
      return got;
    } catch (error) {
      const have = await copy(), at = new URL(request.url);
      // The page finds its files next to itself, so a deeper address goes to the front door with where it was headed. In a folder only: at the top level the files have full paths.
      if (have && page && SCOPE.pathname !== '/' && at.pathname !== SCOPE.pathname) return Response.redirect(`${HOME}#/${at.pathname.slice(SCOPE.pathname.length)}${at.search}`);
      if (have) return have;
      throw error;
    }
  })());
});

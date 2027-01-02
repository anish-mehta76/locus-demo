// Turns `dist` (npm run export:web) into `dist-preview`: the same app with relative file paths and its
// own in-memory address, so it can run from any folder or inside an embedded frame.
import { cpSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const out = 'dist-preview', js = 'dist/_expo/static/js/web';
mkdirSync(`${out}/files`, { recursive: true });
const entry = readdirSync(js).find((f) => /^entry-.*\.js$/.test(f));
let code = readFileSync(path.join(js, entry), 'utf8');
const fonts = new Set();
code = code.replace(/"\/assets\/[^"]*?\/([\w.-]+\.(?:ttf|png))"/g, (m, name) => {
  if (!name.endsWith('.ttf')) return '"data:,"';
  cpSync(`dist${m.slice(1, -1)}`, `${out}/files/${name}`);
  fonts.add(name);
  return `"files/${name}"`;
});
// The router reads the address in these two ways. If an Expo update changes them, stop rather than ship a broken preview.
for (const [find, put] of [[/window\.location\.href/g, 'window.__appUrl()'], [/(\{pathname:\w+,search:\w+,hash:\w+\})=window\.location(?!\.)/g, '$1=new URL(window.__appUrl())']]) {
  if (!find.test(code)) throw new Error(`Preview patch no longer matches: ${find}`);
  code = code.replace(find, put);
}
writeFileSync(`${out}/files/app.js`, code);
mkdirSync(`${out}/data`, { recursive: true });
for (const f of readdirSync('dist/data')) if (f !== 'index.json') cpSync(`dist/data/${f}`, `${out}/data/${f}`);
cpSync('dist/sw.js', `${out}/sw.js`); // offline use; it works out its own folder
for (const f of ['favicon.png', 'icon.png']) cpSync(`assets/images/${f}`, `${out}/${f}`);
// The logo while the app loads: the same picture, size and place as src/ui/splash.tsx, which takes over from it.
const logo = JSON.parse(readFileSync('src/ui/logo.json', 'utf8')), [dx, dy, dr] = logo.dot;
const mark = `<svg width="168" viewBox="${logo.box}" role="img" aria-label="Locus"><path d="${logo.mark}" fill="none" stroke="#0f1720" stroke-width="${logo.width}" stroke-linecap="round"/><circle cx="${dx}" cy="${dy}" r="${dr}" fill="#ff5a36"/><path d="${logo.word}" fill="#0f1720"/></svg>`;
writeFileSync(`${out}/index.html`, `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Locus</title>
<meta name="application-name" content="Locus">
<meta property="og:site_name" content="Locus">
<meta property="og:title" content="Locus">
<link rel="icon" type="image/png" sizes="96x96" href="favicon.png">
<link rel="apple-touch-icon" href="icon.png">
<meta name="claude:search" content="Working demo of a phone-first city guide app that plans one day in a new place from your taste at home and what locals rate highest. Browse 887 US cities and areas and thousands of neighborhoods with real places, rank where you have been by comparing two at a time, fly between cities over state borders, get a timed itinerary on a map. Make an account to add friends and rate places together, or look around with sample people.">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
html,body{height:100%}body{margin:0;overflow:hidden;background:#fff;color:#0f1720}#root{display:flex;height:100%;flex:1}
#boot{position:fixed;inset:0;display:grid;place-content:center;background:#cdf24e}#boot svg{display:block}
@media(prefers-color-scheme:dark){body{background:#0e1318;color:#f2f6f6}}:root[data-theme=light] body{background:#fff;color:#0f1720}:root[data-theme=dark] body{background:#0e1318;color:#f2f6f6}
</style>
</head>
<body>
<div id="boot">${mark}</div>
<div id="root"></div>
<script>
{
  window.__dataBase = 'data/';
  // A shared plan arrives after the # of this page's real address (src/features/share-sheet.tsx).
  const plan = () => { try { return /^#plan=[\\w-]+$/.test(location.hash) ? 'http://localhost/shared#' + location.hash.slice(6) : ''; } catch { return ''; } };
  // A link straight to a page comes here as #/plan, from 404.html or sw.js. The double slash check keeps it on this site.
  const page = () => { try { return /^#\\/(?!\\/)/.test(location.hash) ? new URL(location.hash.slice(1), 'http://localhost/').href : ''; } catch { return ''; } };
  let url = plan() || page() || 'http://localhost/';
  const first = url;
  const saved = (s) => (s && s.__url) || first;
  window.__appUrl = () => url;
  // Each page shows in the address bar as #/place/..., so it can be bookmarked, sent to someone and reloaded. A shared plan keeps its own address until they move on from it.
  const bar = () => { const at = new URL(url), page = at.pathname + at.search; return location.pathname + location.search + (page === '/' ? '' : '#' + page); };
  for (const k of ['pushState', 'replaceState']) {
    const real = history[k].bind(history);
    history[k] = (state, title, next) => { if (next) url = new URL(next, url).href; const own = { ...state, __url: url };
      try { if (url.startsWith('http://localhost/shared')) real(own, ''); else real(own, '', bar()); } catch { /* the frame owns the address bar */ } };
  }
  // Going back or forward lands on an entry of our own. Anything else is another link pasted into this same tab, so start again from it, before the router sees it and puts its own address back.
  addEventListener('popstate', (e) => { const next = !(e.state && e.state.__url) && (plan() || page()); if (next && next !== url) { e.stopImmediatePropagation(); location.reload(); } else url = saved(e.state); }, true);
  new MutationObserver((_, o) => { document.getElementById('boot').remove(); o.disconnect(); }).observe(document.getElementById('root'), { childList: true });
}
</script>
<script src="files/app.js"></script>
</body>
</html>
`);
// Where invite links lead (src/data/invite.ts). Chat apps read the title from here, since they never see what's after the #. Then it opens the app.
const site = /site: '([^']+)'/.exec(readFileSync('src/config/brand.ts', 'utf8'))[1], folder = new URL(site).pathname;
// GitHub Pages shows this for any address without a file, like /locus-demo/plan. It passes the page on to the app, which has them all. A plan's link keeps its plan.
writeFileSync(`${out}/404.html`, `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Locus</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<style>body{margin:0;background:#cdf24e}</style>
<script>{ const at = location.pathname.startsWith('${folder}') ? location.pathname.slice(${folder.length}) : '', was = location.hash;
location.replace('${folder}' + (was.length > 1 ? (at === 'shared' ? '#plan=' + was.slice(1).replace(/^plan=/, '') : was) : '#/' + at + location.search)); }</script>
</head>
<body><a href="${folder}">Open Locus</a></body>
</html>
`);
mkdirSync(`${out}/join`, { recursive: true });
writeFileSync(`${out}/join/index.html`, `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Join me on Locus</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="Share your favorite places and plan days out together.">
<meta name="robots" content="noindex">
<meta property="og:site_name" content="Locus">
<meta property="og:type" content="website">
<meta property="og:title" content="Join me on Locus">
<meta property="og:description" content="Share your favorite places and plan days out together.">
<meta property="og:url" content="${site}join/">
<meta property="og:image" content="${site}icon.png">
<meta name="twitter:card" content="summary">
<link rel="icon" type="image/png" href="../favicon.png">
<script>location.replace('../' + location.hash);</script>
</head>
<body><a href="../">Open Locus</a></body>
</html>
`);
console.log(`${out}: ${fonts.size} fonts, ${(code.length / 1e6).toFixed(1)} MB of script`);

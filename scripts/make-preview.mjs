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
writeFileSync(`${out}/index.html`, `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Localist demo</title>
<meta name="claude:search" content="Working demo of a phone-first city guide app that plans one day in a new place from your taste at home and what locals rate highest. Swipe places, fly to Chicago or Shanghai on an animated globe, get a timed itinerary on a map, rate places and level up neighborhoods. Bold flat illustrations. A travel day planner and trip itinerary prototype with made-up places.">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
html,body{height:100%}body{margin:0;overflow:hidden;background:#fff;color:#17181a}#root{display:flex;height:100%;flex:1}
#boot{position:fixed;inset:0;display:grid;place-content:center;text-align:center;font:600 18px/1.4 system-ui,sans-serif}
@media(prefers-color-scheme:dark){body{background:#141516;color:#f4f2ec}}:root[data-theme=light] body{background:#fff;color:#17181a}:root[data-theme=dark] body{background:#141516;color:#f4f2ec}
</style>
</head>
<body>
<div id="boot">Localist<br>Unfolding the map…</div>
<div id="root"></div>
<script>
{
  let url = 'http://localhost/';
  const saved = (s) => (s && s.__url) || 'http://localhost/';
  window.__appUrl = () => url;
  for (const k of ['pushState', 'replaceState']) {
    const real = history[k].bind(history);
    history[k] = (state, title, next) => { if (next) url = new URL(next, url).href; try { real({ ...state, __url: url }, ''); } catch { /* the frame owns the address bar */ } };
  }
  addEventListener('popstate', (e) => { url = saved(e.state); }, true);
  new MutationObserver((_, o) => { document.getElementById('boot').remove(); o.disconnect(); }).observe(document.getElementById('root'), { childList: true });
}
</script>
<script src="files/app.js"></script>
</body>
</html>
`);
console.log(`${out}: ${fonts.size} fonts, ${(code.length / 1e6).toFixed(1)} MB of script`);

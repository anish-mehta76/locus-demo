import { useEffect, useRef } from 'react';
import { useTheme } from '@/ui/theme';
import type { SceneProps } from './flight-scene';

const ICONS = {
  home: 'M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8',
  train: 'M8 3.1V7a4 4 0 0 0 8 0V3.1M9 15l-1-1M15 15l1-1M9 19c-2.8 0-5-2.2-5-5v-4a8 8 0 0 1 16 0v4c0 2.8-2.2 5-5 5ZM8 19l-2 3M16 19l2 3',
  bus: 'M4 6L2 7M10 6h4M22 7l-2-1M6 3h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2M4 11h16M8 15h.01M16 15h.01M6 19v2M18 21v-2',
  walk: 'M4 16v-2.38C4 11.5 2.97 10.5 3 8c.03-2.72 1.49-6 4.5-6C9.37 2 10 3.8 10 5.5c0 3.11-2 5.66-2 8.68V16a2 2 0 1 1-4 0M20 20v-2.38c0-2.12 1.03-3.12 1-5.62-.03-2.72-1.49-6-4.5-6C14.63 6 14 7.8 14 9.5c0 3.11 2 5.66 2 8.68V20a2 2 0 1 0 4 0M16 17h4M4 13h4',
};
/** Airliner seen from above, nose to the right, about 60 units long. */
const PLANE = 'M31 0C31 -2.6 27 -3.6 22 -3.6H9L-7 -25H-13L-5 -3.6H-19L-25 -10.5H-29.5L-26 0L-29.5 10.5H-25L-19 3.6H-5L-13 25H-7L9 3.6H22C27 3.6 31 2.6 31 0Z';
const clamp = (n: number) => Math.max(0, Math.min(1, n));

/** Web: drawn on a canvas so borders stay sharp at every zoom and each frame costs a millisecond or two. */
export function FlightScene({ geo, by, from, to, W, H, duration, still, onOver, onLanded }: SceneProps) {
  const ref = useRef<HTMLCanvasElement>(null), t = useTheme();
  useEffect(() => {
    const cv = ref.current!, g = cv.getContext('2d')!, dpr = Math.min(3, window.devicePixelRatio || 1), c = t.c;
    cv.width = W * dpr; cv.height = H * dpr;
    const P = (d: string) => new Path2D(d);
    const sphere = P(geo.sphere), land = P(geo.land), states = P(geo.states), route = P(geo.route), plane = P(PLANE), icon = by === 'plane' ? null : P(ICONS[by]);
    const crossed = geo.crossed.map((s) => ({ ...s, path: P(s.d) }));
    const near = geo.local && { ...geo.local, land: geo.local.land.map(P), hoods: P(geo.local.hoods), parks: P(geo.local.parks), home: P(geo.local.home) };
    // Name the spots that have room once the camera settles.
    const named = new Set<string>(), taken: number[][] = [], last = geo.at(1);
    for (const s of geo.local?.spots ?? []) {
      const x = (s.x - last.cx) * last.k + W / 2, y = (s.y - last.cy) * last.k + H / 2 + 18, half = s.name.length * 3.6 + 6, b = [x - half, y - 10, x + half, y + 10];
      const pins = [[geo.a, 34], [geo.b, 34]] as const;
      if (s.name.length > 26 || b[0] < 8 || b[2] > W - 8 || b[1] < 8 || b[3] > H - 130 || taken.some((q) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1])) continue;
      if (pins.some(([q, r]) => { const px = (q[0] - last.cx) * last.k + W / 2, py = (q[1] - last.cy) * last.k + H / 2; return b[0] < px + r && b[2] > px - r && b[1] < py + r && b[3] > py - r; })) continue;
      taken.push(b); named.add(s.name);
    }
    const globe = !!geo.sphere, tint = t.dark ? '#3A4A1D' : '#E9F7BE', strong = t.dark ? '#5C7A22' : '#D3F06A', abroad = t.dark ? '#1C262D' : '#E9EFEF', border = t.dark ? '#43525B' : '#C3D0D0';
    let id = 0, start = 0, over = '', done = false;
    const text = (s: string, x: number, y: number, size: number, alpha: number, color: string) => {
      if (alpha <= 0.01) return;
      g.globalAlpha = alpha; g.font = `600 ${size}px ${t.font.head}, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = 4; g.lineJoin = 'round'; g.strokeStyle = c.bg; g.fillStyle = color;
      g.strokeText(s, x, y); g.fillText(s, x, y); g.globalAlpha = 1;
    };
    const draw = (time: number) => {
      const v = geo.at(time), k = v.k;
      const X = (x: number) => (x - v.cx) * k + W / 2, Y = (y: number) => (y - v.cy) * k + H / 2;
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = globe ? c.bg : c.water; g.fillRect(0, 0, W, H);
      g.setTransform(dpr * k, 0, 0, dpr * k, dpr * (W / 2 - v.cx * k), dpr * (H / 2 - v.cy * k));
      if (globe) { g.fillStyle = c.water; g.fill(sphere); }
      { g.fillStyle = globe ? c.land : abroad; g.fill(land); g.strokeStyle = border; g.lineWidth = 0.7 / k; g.stroke(land); }
      if (geo.states && !near?.land.length) { g.fillStyle = c.land; g.fill(states); }
      if (near) {
        g.lineJoin = 'round';
        for (const d of near.land) { g.fillStyle = abroad; g.fill(d, 'evenodd'); g.strokeStyle = border; g.lineWidth = 1.2 / k; g.stroke(d); }
        g.strokeStyle = t.dark ? '#5D717B' : '#93A8AB'; g.lineWidth = 3 / k; g.stroke(near.hoods);
        g.fillStyle = c.land; g.fill(near.hoods, 'evenodd');
        g.fillStyle = t.dark ? '#1F3A2C' : '#D3E9C6'; g.fill(near.parks, 'evenodd');
        g.strokeStyle = border; g.lineWidth = 0.9 / k; g.stroke(near.hoods);
        g.fillStyle = strong; g.fill(near.home, 'evenodd'); g.strokeStyle = c.ink; g.lineWidth = 1.8 / k; g.stroke(near.home);
        // A ripple out from home, which each spot waits for.
        if (near.reach && time < 0.9) for (const lag of [0, 0.12]) {
          const u = clamp((time - 0.08 - lag) / 0.72);
          if (u > 0 && u < 1) { g.globalAlpha = (lag ? 0.35 : 0.7) * (1 - u * u); g.strokeStyle = c.route; g.lineWidth = 2.5 / k; g.beginPath(); g.arc(v.x, v.y, near.reach * u, 0, 7); g.stroke(); g.globalAlpha = 1; }
        }
      }
      for (const s of crossed) {
        if (s.role === 'home') continue;
        const a = s.role === 'start' ? 1 : s.role === 'end' ? 0.35 + 0.65 * clamp((v.p - s.from) / 0.06 + 0.5) : clamp((v.p - s.from) / 0.06 + 0.5);
        g.globalAlpha = a; g.fillStyle = s.role === 'over' ? tint : strong; g.fill(s.path); g.globalAlpha = 1;
      }
      if (geo.states && !near?.land.length) { g.strokeStyle = border; g.lineWidth = 1.1 / k; g.lineJoin = 'round'; g.stroke(states); }
      for (const s of crossed) if (s.role !== 'over') { g.strokeStyle = c.ink; g.lineWidth = 1.8 / k; g.globalAlpha = s.role === 'start' || s.role === 'home' ? 1 : 0.4 + 0.6 * clamp((v.p - s.from) / 0.06 + 0.5); g.stroke(s.path); g.globalAlpha = 1; }
      // Dashes ahead, solid behind.
      g.lineCap = 'round'; g.strokeStyle = c.muted; g.globalAlpha = 0.55; g.lineWidth = 2 / k; g.setLineDash([1 / k, 8 / k]); g.stroke(route);
      g.globalAlpha = 1; g.strokeStyle = c.route; g.lineWidth = 4 / k; g.setLineDash([geo.length * v.p, geo.length * 2]); if (v.p > 0.002) g.stroke(route); g.setLineDash([]);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const wide = W < 500 ? 14 : 17;
      for (const s of crossed) {
        const px = s.size * k, fits = px > s.name.length * wide * 0.55 ? 1 : 0, lx = X(s.label[0]), ly = Y(s.label[1]);
        const clear = clamp((Math.hypot(lx - X(v.x), ly - Y(v.y)) - 34) / 26);
        const shown = s.role === 'over' ? clamp((v.p - s.from) / 0.06 + 0.5) * fits : 1;
        text(s.name, lx, ly, wide, shown * clear * clamp((px - 26) / 24), c.ink);
      }
      for (const s of near?.spots ?? []) {
        const u = clamp((time - s.from) / 0.09);
        if (!u) continue;
        // Overshoot a little, then settle.
        const x = X(s.x), y = Y(s.y), r = 6 * (1 + 0.45 * Math.sin(u * Math.PI)) * Math.min(1, u * 2);
        g.fillStyle = c.route; g.strokeStyle = c.bg; g.lineWidth = 2; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.stroke();
        if (named.has(s.name)) text(s.name, x, y + 18, 13, u, c.ink);
      }
      if (by !== 'home') for (const [q, name, on] of [[geo.a, from, 1], [geo.b, to, 1]] as const) {
        const x = X(q[0]), y = Y(q[1]), d = Math.hypot(x - X(v.x), y - Y(v.y));
        g.fillStyle = c.ink; g.beginPath(); g.arc(x, y, 6.5, 0, 7); g.fill(); g.fillStyle = c.bg; g.beginPath(); g.arc(x, y, 2.6, 0, 7); g.fill();
        text(name, x, y + 22, 15, on * clamp((d - 24) / 30), c.ink);
      }
      // Banking up and settling down: the plane grows and its shadow drifts away mid-flight.
      const lift = Math.sin(v.p * Math.PI), x = X(v.x), y = Y(v.y), base = (W < 500 ? 0.95 : 1.25) * (0.82 + 0.4 * lift);
      if (by === 'plane') {
        g.save(); g.translate(x + 5 + 9 * lift, y + 7 + 15 * lift); g.rotate(v.angle); g.scale(base, base); g.globalAlpha = 0.16; g.fillStyle = '#0F1720'; g.fill(plane); g.restore();
        g.save(); g.translate(x, y); g.rotate(v.angle); g.scale(base, base); g.fillStyle = t.dark ? '#F2F6F6' : '#0F1720'; g.strokeStyle = c.bg; g.lineWidth = 2.6; g.stroke(plane); g.fill(plane); g.restore();
      } else {
        g.fillStyle = c.action; g.beginPath(); g.arc(x, y, 25, 0, 7); g.fill();
        g.save(); g.translate(x - 13, y - 13); g.scale(26 / 24, 26 / 24); g.strokeStyle = c.onAction; g.lineWidth = 2; g.lineCap = 'round'; g.lineJoin = 'round'; g.stroke(icon!); g.restore();
      }
      const here = [...geo.below].reverse().find((s) => v.p >= s.from - 0.005)?.name ?? '';
      if (here !== over) { over = here; onOver(here); }
    };
    const frame = (now: number) => {
      start ||= now;
      const k = Math.min(1, (now - start) / duration);
      draw(k);
      if (k < 1) id = requestAnimationFrame(frame); else if (!done) { done = true; onLanded(); }
    };
    if (still) { draw(1); const w = setTimeout(onLanded, 500); return () => clearTimeout(w); }
    id = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(id);
    // Colors are read once; a theme change mid-flight can wait two seconds.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geo, W, H, duration, still]);
  return <canvas ref={ref} style={{ width: W, height: H, display: 'block' }} />;
}

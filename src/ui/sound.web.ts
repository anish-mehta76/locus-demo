import sounds from '@/config/sounds.json';
export type Sound = keyof typeof sounds;
type Note = { from: number; to: number; at: number; len: number; vol: number; soft?: boolean };
let ctx: AudioContext | undefined;
/** Web: the notes are made on the spot, so there is nothing to download. Browsers allow it once someone has tapped the page. */
export function play(name: Sound) {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    const t0 = ctx.currentTime;
    for (const n of sounds[name] as Note[]) {
      const o = ctx.createOscillator(), g = ctx.createGain(), t = t0 + n.at;
      o.type = n.soft ? 'sine' : 'triangle';
      o.frequency.setValueAtTime(n.from, t); o.frequency.exponentialRampToValueAtTime(n.to, t + n.len);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(n.vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + n.len);
      o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + n.len + 0.02);
    }
  } catch { /* a missing sound should never stop a swipe */ }
}

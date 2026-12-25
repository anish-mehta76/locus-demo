// Writes the short sounds in src/config/sounds.json as wav files for the iPhone app. The website plays the same notes itself.
//   node scripts/make-sounds.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const RATE = 44100, all = JSON.parse(readFileSync('src/config/sounds.json', 'utf8'));
mkdirSync('assets/sounds', { recursive: true });
for (const [name, notes] of Object.entries(all)) {
  const n = Math.ceil((Math.max(...notes.map((x) => x.at + x.len)) + 0.03) * RATE), out = new Float64Array(n);
  for (const { from, to, at, len, vol, soft } of notes) {
    let phase = 0;
    for (let i = 0; i < len * RATE; i++) {
      const k = i / (len * RATE), t = i / RATE;
      phase += (2 * Math.PI * from * (to / from) ** k) / RATE;
      const wave = soft ? Math.sin(phase) : (2 / Math.PI) * Math.asin(Math.sin(phase));
      out[Math.floor(at * RATE) + i] += wave * vol * Math.min(1, t / 0.005) * 0.001 ** k;
    }
  }
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  out.forEach((v, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2));
  writeFileSync(`assets/sounds/${name}.wav`, b);
}

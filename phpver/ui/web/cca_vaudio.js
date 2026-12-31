// Mixes the sound rows into one stereo sound for the exported file.
import { readAudio } from "./cca_vmedia.js";
import { renderFx, fxOn, fxTail, peakGain } from "./cca_voice.js";

export const RATE = 48000;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

async function toStereo(buf) {
  const n = Math.max(1, Math.round((buf.length / buf.sampleRate) * RATE));
  const C = new OfflineAudioContext(2, n, RATE), s = C.createBufferSource();
  s.buffer = buf; s.connect(C.destination); s.start();
  const r = await C.startRendering();
  return [r.getChannelData(0), r.getChannelData(1)];
}
function resample(ch, n) {
  const m = ch[0].length, k = (m - 1) / Math.max(1, n - 1);
  return ch.map((s) => { const o = new Float32Array(n); for (let i = 0; i < n; i++) { const p = i * k, j = Math.floor(p), f = p - j; o[i] = s[j] * (1 - f) + (s[Math.min(m - 1, j + 1)] || 0) * f; } return o; });
}
// changes the length and keeps the pitch: overlapping pieces, each moved to where the wave fits best
export function stretch(ch, speed, nOut) {
  const n = ch[0].length, N = 2048, H = N / 2, R = 512;
  if (n < N * 2) return resample(ch, nOut);
  const mono = new Float32Array(n), out = ch.map(() => new Float32Array(nOut + N));
  for (let i = 0; i < n; i++) mono[i] = ch[0][i] + ch[1][i];
  const win = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
  let prev = -1;
  for (let o = 0; o < nOut; o += H) {
    const want = Math.round(o * speed);
    let best = clamp(want, 0, n - N);
    if (prev >= 0 && prev + H + H < n) {
      const ref = prev + H, a = Math.max(0, want - R), b = Math.min(n - N, want + R);
      const score = (p, st) => { let x = 0, e = 1e-9; for (let i = 0; i < H; i += st) { const v = mono[p + i]; x += v * mono[ref + i]; e += v * v; } return x / Math.sqrt(e); };
      let top = -Infinity;
      for (let p = a; p <= b; p += 8) { const s = score(p, 8); if (s > top) { top = s; best = p; } }
      const c = best; top = -Infinity;
      for (let p = Math.max(a, c - 7); p <= Math.min(b, c + 7); p++) { const s = score(p, 4); if (s > top) { top = s; best = p; } }
    }
    for (let c = 0; c < 2; c++) for (let i = 0; i < N; i++) out[c][o + i] += ch[c][best + i] * (o === 0 && i < H ? 1 : win[i]);
    prev = best;
  }
  return out.map((x) => x.subarray(0, nOut));
}
// items: { src, start, in, out, speed, keepPitch, gain(t), fadeIn, fadeOut, fx }. Returns null when there is no sound at all
export async function mixAudio(items, total, step = () => {}) {
  const n = Math.max(1, Math.round(total * RATE)), mix = [new Float32Array(n), new Float32Array(n)];
  let any = false;
  for (const a of items) {
    await step();
    const sp = a.speed || 1, at = Math.round(a.start * RATE);
    const len = Math.min(a.out - a.in, Math.max(0, total - a.start) * sp);
    if (len < 0.01 || at >= n) continue;
    const buf = await readAudio(a.src, a.in, len);
    if (!buf) continue;
    let ch = await toStereo(buf);
    if (Math.abs(sp - 1) > 1e-3) { const m = Math.max(1, Math.round(ch[0].length / sp)); ch = a.keepPitch ? stretch(ch, sp, m) : resample(ch, m); }
    const body = ch[0].length, full = (a.out - a.in) / sp;
    // プレビューと同じ順番: 音量(1倍まで) → 効果 → 1倍を超える分
    const env = (t) => { let g = a.gain(t); if (a.fadeIn > 0) g *= clamp(t / a.fadeIn, 0, 1); if (a.fadeOut > 0) g *= clamp((full - t) / a.fadeOut, 0, 1); return g; };
    let k = 1, pre = null;
    if (a.fx) {
      const tail = fxTail(a.fx);
      if (a.fx.norm) k = peakGain(await renderFx(ch, RATE, a.fx, { tail, step }));
      if (fxOn(a.fx)) { pre = (t) => Math.min(1, env(t)); ch = await renderFx(ch, RATE, a.fx, { gain: pre, tail, step }); }
    }
    const m = Math.min(ch[0].length, n - at);
    let g = 1;
    for (let i = 0; i < m; i++) {
      if (i % 64 === 0) { const t = Math.min(i, body - 1) / RATE; g = (pre ? Math.max(1, env(t)) : env(t)) * k; }
      mix[0][at + i] += ch[0][i] * g; mix[1][at + i] += ch[1][i] * g;
    }
    any = true;
  }
  if (!any) return null;
  let pk = 0;
  for (const c of mix) for (let i = 0; i < n; i++) { const v = Math.abs(c[i]); if (v > pk) pk = v; if (v > 1) c[i] = Math.sign(c[i]); }
  if (!pk) return null;
  const b = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: RATE });
  b.copyToChannel(mix[0], 0); b.copyToChannel(mix[1], 1);
  return b;
}

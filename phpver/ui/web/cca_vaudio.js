// Mixes the sound rows into one stereo sound for the exported file.
import { readAudio } from "./cca_vmedia.js";
import { shiftVoice } from "./cca_voice.js";

export const RATE = 48000;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const EQ = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
const num = (v, d = 0) => (Number.isFinite(Number(v)) && v !== null && v !== "" ? Number(v) : d);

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
function robot(ch) {
  const N = 512, H = 128, win = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
  const re = new Float32Array(N), im = new Float32Array(N);
  const fft = () => {
    for (let i = 1, j = 0; i < N; i++) { let b = N >> 1; for (; j & b; b >>= 1) j ^= b; j |= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
    for (let len = 2; len <= N; len <<= 1) for (let k = 0; k < len / 2; k++) {
      const a = (-2 * Math.PI * k) / len, c = Math.cos(a), s = Math.sin(a);
      for (let i = k; i < N; i += len) { const q = i + len / 2, x = re[q] * c - im[q] * s, y = re[q] * s + im[q] * c; re[q] = re[i] - x; im[q] = im[i] - y; re[i] += x; im[i] += y; }
    }
  };
  return ch.map((s) => {
    const o = new Float32Array(s.length + N);
    for (let p = 0; p < s.length; p += H) {
      for (let i = 0; i < N; i++) { re[i] = (s[p + i] || 0) * win[i]; im[i] = 0; }
      fft(); for (let i = 0; i < N; i++) { re[i] = Math.hypot(re[i], im[i]); im[i] = 0; }
      fft(); for (let i = 0; i < N; i++) o[p + i] += ((re[i] / N) * win[i]) / 1.5;
    }
    return o.subarray(0, s.length);
  });
}
async function effects(ch, fx, step) {
  const n = ch[0].length;
  if (!fx || !n) return ch;
  ch = await shiftVoice(ch, RATE, clamp(num(fx.pitch), -24, 24), clamp(num(fx.formant), -12, 12), fx.vkeep !== false, step);
  const tone = fx.tone || "";
  if (tone === "robot") ch = robot(ch);
  const C = new OfflineAudioContext(2, n, RATE), buf = C.createBuffer(2, n, RATE), s = C.createBufferSource();
  buf.copyToChannel(ch[0], 0); buf.copyToChannel(ch[1], 1); s.buffer = buf;
  let last = s;
  const add = (x) => { last.connect(x); last = x; };
  const bq = (type, f, g = 0, q = 0.707) => { const b = C.createBiquadFilter(); b.type = type; b.frequency.value = f; b.gain.value = g; b.Q.value = type === "highpass" || type === "lowpass" ? 0 : q; add(b); };
  if (num(fx.bass)) bq("lowshelf", 200, clamp(num(fx.bass), -30, 30));
  if (num(fx.treble)) bq("highshelf", 3000, clamp(num(fx.treble), -15, 15));
  EQ.forEach((hz, i) => { const g = clamp(num(fx[`eq${i}`]), -12, 12); if (g) bq(i === 0 ? "lowshelf" : i === 9 ? "highshelf" : "peaking", hz, g, 1.1); });
  if (tone === "phone") { bq("highpass", 400); bq("lowpass", 3200); }
  if (tone === "radio") { bq("highpass", 250); bq("lowpass", 5000); const c = C.createDynamicsCompressor(); c.threshold.value = -20; c.ratio.value = 6; c.attack.value = 0.02; c.release.value = 0.25; add(c); }
  if (tone === "muffle") bq("lowpass", 700);
  const taps = (list) => {
    const inp = last, sum = C.createGain(), dry = C.createGain(); dry.gain.value = 0.72; sum.gain.value = 1; inp.connect(dry); dry.connect(sum);
    for (const [ms, g] of list) { const d = C.createDelay(1), w = C.createGain(); d.delayTime.value = ms / 1000; w.gain.value = g * 0.9; inp.connect(d); d.connect(w); w.connect(sum); }
    last = sum;
  };
  const e = clamp(num(fx.echo), 0, 100) / 100, r = clamp(num(fx.reverb), 0, 100) / 100;
  if (e > 0) taps([[350, 0.5 * e], [700, 0.25 * e]]);
  if (r > 0) taps([[40, 0.5 * r], [67, 0.42 * r], [97, 0.35 * r], [131, 0.28 * r], [173, 0.2 * r]]);
  last.connect(C.destination); s.start();
  const out = await C.startRendering();
  ch = [out.getChannelData(0), out.getChannelData(1)];
  if (fx.norm) { let pk = 0; for (const c of ch) for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(c[i])); if (pk > 1e-4) for (const c of ch) for (let i = 0; i < n; i++) c[i] *= 0.95 / pk; }
  return ch;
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
    ch = await effects(ch, a.fx, () => step());
    const m = Math.min(ch[0].length, n - at), full = (a.out - a.in) / sp;
    let g = 1;
    for (let i = 0; i < m; i++) {
      if (i % 64 === 0) { const t = i / RATE; g = a.gain(t); if (a.fadeIn > 0) g *= clamp(t / a.fadeIn, 0, 1); if (a.fadeOut > 0) g *= clamp((full - t) / a.fadeOut, 0, 1); }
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

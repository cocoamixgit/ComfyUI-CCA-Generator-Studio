// 声の高さ(ピッチ)と声のトーン(フォルマント)を、別々に変える。長さは変えない。
// ピッチ: 山(倍音)ごとに、まわりの成分をまとめて動かし、位相をつなぐ方法
//   J. Laroche, M. Dolson, "New phase-vocoder techniques for pitch-shifting, harmonizing and other exotic effects" (WASPAA 1999)
// フォルマント: 倍音の山をつないだ「声の形」を測り、形だけを動かす。形の測り方(山から一定の割合で下げてつなぐ)は
//   Signalsmith Stretch (Copyright (c) 2022 Geraint Luff / Signalsmith Audio Ltd., MIT License) を参考にした
// cca/voicefx.py と同じ計算(プレビューと書き出しで同じ音になる)。片方を直したら、もう片方も直す。
/* Signalsmith Stretch (MIT License)
Copyright (c) 2022 Geraint Luff / Signalsmith Audio Ltd.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE. */
export const SIZE = 3072, HOP = 768;
const FFT = 8192, BINS = FFT / 2 + 1, HALF = SIZE / 2, TAU = 2 * Math.PI, ADV = TAU * HOP / FFT;
const WIN = Float64Array.from({ length: SIZE }, (_, i) => 0.5 - 0.5 * Math.cos(TAU * (i + 0.5) / SIZE));
const COS = Float64Array.from({ length: FFT / 2 }, (_, i) => Math.cos(TAU * i / FFT)), SIN = Float64Array.from({ length: FFT / 2 }, (_, i) => -Math.sin(TAU * i / FFT));
const REV = (() => { const r = new Uint32Array(FFT), b = Math.log2(FFT); for (let i = 0; i < FFT; i++) r[i] = (r[i >> 1] >> 1) | ((i & 1) << (b - 1)); return r; })();
function fft(re, im) {
  for (let i = 0; i < FFT; i++) { const j = REV[i]; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let len = 2; len <= FFT; len <<= 1) {
    const h = len >> 1, st = FFT / len;
    for (let i = 0; i < FFT; i += len) for (let k = 0, w = 0; k < h; k++, w += st) {
      const p = i + k, q = p + h, x = re[q] * COS[w] - im[q] * SIN[w], y = re[q] * SIN[w] + im[q] * COS[w];
      re[q] = re[p] - x; im[q] = im[p] - y; re[p] += x; im[p] += y;
    }
  }
}
const lerp = (e, x) => { if (x <= 0) return e[0]; if (x >= BINS - 1) return e[BINS - 1]; const k = Math.floor(x); return e[k] + (e[k + 1] - e[k]) * (x - k); };

// 1 こま(SIZE)を受け取り、変えた 1 こまを返す。左右 2 つの音を、1 回の FFT(実部と虚部)で計算する
class Voice {
  constructor(rate) {
    this.rate = rate; this.f0 = 200; this.before = 0; this.has = false;
    const a = () => new Float64Array(BINS);
    this.re = new Float64Array(FFT); this.im = new Float64Array(FFT); this.ar = new Float64Array(FFT); this.ai = new Float64Array(FFT);
    this.X = [a(), a(), a(), a()]; this.Q = [a(), a(), a(), a()]; this.Y = [a(), a(), a(), a()];
    this.p = a(); this.m = a(); this.e = a(); this.rot = a(); this.next = a(); this.dst = a();
  }
  set(pitch, formant, keep) { this.r = 2 ** (pitch / 12); this.f = 2 ** (formant / 12) * (keep ? 1 : this.r); this.shape = keep || this.f !== this.r; }
  envelope() {
    const { ar, ai, p, e, rate } = this;
    for (let k = 0; k < BINS; k++) { ar[k] = p[k]; if (k && k < FFT / 2) ar[FFT - k] = p[k]; }
    ai.fill(0); fft(ar, ai);
    const lo = Math.floor(rate / 500), hi = Math.floor(rate / 70); let i = lo;
    for (let k = lo; k < hi; k++) if (ar[k] > ar[i]) i = k;
    if (ar[0] > 0 && ar[i] > 0.3 * ar[0]) this.f0 += (rate / i - this.f0) * 0.3;
    const s = Math.log1p(2 / (this.f0 * FFT / rate));
    for (let k = 0; k < BINS; k++) e[k] = Math.log(p[k] + 1e-12);
    for (let k = 1; k < BINS; k++) e[k] = Math.max(e[k], e[k - 1] - s);
    for (let k = BINS - 2; k >= 0; k--) e[k] = Math.max(e[k], e[k + 1] - s);
    for (let k = 1; k < BINS; k++) e[k] = Math.min(e[k], e[k - 1] + s);
    for (let k = BINS - 2; k >= 0; k--) e[k] = Math.min(e[k], e[k + 1] + s);
  }
  // L・R: Float32Array(SIZE)。結果を outL・outR(Float64Array)の at から足す
  frame(L, R, outL, outR, at) {
    const { re, im, X, Q, Y, p, m, e, rot, dst, next, r, f } = this;
    re.fill(0); im.fill(0);
    for (let i = 0; i < SIZE; i++) { const k = i < HALF ? FFT - HALF + i : i - HALF; re[k] = L[i] * WIN[i]; im[k] = R[i] * WIN[i]; }
    fft(re, im);
    let total = 0;
    for (let k = 0; k < BINS; k++) {
      const j = (FFT - k) % FFT;
      X[0][k] = (re[k] + re[j]) / 2; X[1][k] = (im[k] - im[j]) / 2; X[2][k] = (im[k] + im[j]) / 2; X[3][k] = (re[j] - re[k]) / 2;
      total += p[k] = X[0][k] ** 2 + X[1][k] ** 2 + X[2][k] ** 2 + X[3][k] ** 2;
    }
    if (total < 1e-9) { this.has = false; this.before = 0; rot.fill(0); return; }
    if (r !== 1) {
      const pk = [], floor = total * 1e-12;
      for (let k = 1; k < BINS - 1; k++) {
        if (p[k] <= floor) continue;
        let top = true;
        for (let d = 1; top && d <= 4; d++) if (p[k] < (p[k - d] ?? 0) || p[k] < (p[k + d] ?? 0)) top = false;
        if (top) pk.push(k);
      }
      if (!pk.length) pk.push(1);
      const fresh = !this.has || total > this.before * 6; // 音の立ち上がり: 位相をそろえ直す
      for (let i = 0, a = 0; i < pk.length; i++) {
        const k = pk[i], b = i + 1 < pk.length ? (k + pk[i + 1] + 1) >> 1 : BINS;
        let w = k;
        if (this.has) {
          const c = X[0][k] ** 2 + X[1][k] ** 2 >= X[2][k] ** 2 + X[3][k] ** 2 ? 0 : 2, xr = X[c][k], xi = X[c + 1][k], qr = Q[c][k], qi = Q[c + 1][k];
          const d = Math.atan2(xi * qr - xr * qi, xr * qr + xi * qi) - k * ADV;
          w = k + (d - TAU * Math.round(d / TAU)) / ADV;
        }
        let t = fresh ? 0 : rot[k] + (r - 1) * w * ADV;
        t -= TAU * Math.floor(t / TAU);
        const s = (r - 1) * w;
        for (; a < b; a++) { next[a] = t; dst[a] = a + s; }
      }
      rot.set(next);
    }
    if (this.shape) this.envelope();
    for (const y of Y) y.fill(0);
    let q = 0, c = 1, s = 0, last = NaN;
    for (let k = 0; k < BINS; k++) {
      const to = r === 1 ? k : dst[k], n = Math.floor(to);
      if (r !== 1 && (n < 0 || n >= BINS - 1)) continue;
      const g = this.shape ? Math.exp(Math.min(2.8, Math.max(-4.6, 0.5 * (lerp(e, to / f) - e[k])))) : 1;
      if (r !== 1 && rot[k] !== last) { last = rot[k]; c = Math.cos(last); s = Math.sin(last); }
      const fr = to - n;
      for (let h = 0; h < 4; h += 2) {
        const a = (X[h][k] * c - X[h + 1][k] * s) * g, b = (X[h][k] * s + X[h + 1][k] * c) * g;
        Y[h][n] += a * (1 - fr); Y[h + 1][n] += b * (1 - fr);
        if (fr) { Y[h][n + 1] += a * fr; Y[h + 1][n + 1] += b * fr; }
      }
    }
    for (let k = 0; k < BINS; k++) q += Y[0][k] ** 2 + Y[1][k] ** 2 + Y[2][k] ** 2 + Y[3][k] ** 2;
    const v = q > 0 ? Math.min(2, Math.max(0.25, Math.sqrt(total / q))) / FFT / 1.5 : 0;
    // 逆変換: 共役を入れて FFT する(L が実部、R が虚部になる)
    for (const h of [1, 3]) { Y[h][0] = 0; Y[h][BINS - 1] = 0; }
    for (let k = 0; k < BINS; k++) {
      const j = (FFT - k) % FFT, a = Y[0][k] - Y[3][k], b = Y[1][k] + Y[2][k];
      re[k] = a; im[k] = -b;
      if (j !== k) { re[j] = Y[0][k] + Y[3][k]; im[j] = -(Y[2][k] - Y[1][k]); }
    }
    fft(re, im);
    for (let i = 0; i < SIZE; i++) { const k = i < HALF ? FFT - HALF + i : i - HALF; outL[at + i] += re[k] * WIN[i] * v; outR[at + i] -= im[k] * WIN[i] * v; }
    for (let h = 0; h < 4; h++) Q[h].set(X[h]);
    this.before = total; this.has = true;
  }
}

// 全部まとめて変える(書き出し用)。ch: [左, 右] の Float32Array。step(0〜1) は await される
export async function shiftVoice(ch, rate, pitch = 0, formant = 0, keep = true, step = null) {
  if (Math.abs(pitch) < 0.01 && Math.abs(formant) < 0.01) return ch;
  const L = ch[0], R = ch[1] || ch[0], n = L.length, V = new Voice(rate), frames = Math.ceil(n / HOP) + 5;
  V.set(pitch, formant, keep);
  const a = new Float32Array(HALF + frames * HOP + SIZE), b = new Float32Array(a.length), oa = new Float64Array(a.length), ob = new Float64Array(a.length);
  a.set(L, HALF); b.set(R, HALF);
  for (let t = 0; t < frames; t++) {
    V.frame(a.subarray(t * HOP, t * HOP + SIZE), b.subarray(t * HOP, t * HOP + SIZE), oa, ob, t * HOP);
    if (step && t % 64 === 63) await step(t / frames);
  }
  return [oa, ob].slice(0, ch.length).map((o) => Float32Array.from(o.subarray(HALF, HALF + n)));
}

// 流れてくる音を変える(プレビュー用)。push(左, 右, 出力の左, 出力の右) を、同じ長さで何回でも呼べる
export class VoiceStream {
  constructor(rate) { this.v = new Voice(rate); this.a = new Float32Array(SIZE); this.b = new Float32Array(SIZE); this.oa = new Float64Array(SIZE); this.ob = new Float64Array(SIZE); this.n = 0; }
  push(L, R, oL, oR, pitch, formant, keep) {
    this.v.set(pitch, formant, keep);
    const at = SIZE - HOP;
    for (let i = 0; i < L.length; i++) {
      this.a[at + this.n] = L[i]; this.b[at + this.n] = R[i];
      oL[i] = this.oa[this.n]; oR[i] = this.ob[this.n];
      if (++this.n < HOP) continue;
      this.n = 0;
      for (const o of [this.oa, this.ob]) { o.copyWithin(0, HOP); o.fill(0, SIZE - HOP); }
      this.v.frame(this.a, this.b, this.oa, this.ob, 0);
      this.a.copyWithin(0, HOP); this.b.copyWithin(0, HOP);
    }
  }
}

// ---- 音の効果。プレビューと書き出しで同じ音にする。cca/videoedit.py の audio_fx も同じ計算(片方を直したら、もう片方も直す) ----
const FX_EQ = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
const fxNum = (v, lo, hi) => Math.max(lo, Math.min(hi, Number(v) || 0));
// 残響の形。毎回同じ乱数で作り、大きさは ConvolverNode の normalize と同じ計算でそろえる
export function reverbIr(rate) {
  const len = Math.round(rate * 2.2), ch = [new Float32Array(len), new Float32Array(len)];
  let s = 1, sum = 0;
  for (const d of ch) for (let i = 0; i < len; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    d[i] = (s / 4294967296 * 2 - 1) * Math.pow(1 - i / len, 3);
    sum += d[i] * d[i];
  }
  const k = 0.00125 / Math.max(0.000125, Math.sqrt(sum / (2 * len))) * 44100 / rate;
  for (const d of ch) for (let i = 0; i < len; i++) d[i] *= k;
  return ch;
}
export const fxOn = (fx) => !!fx && !!(fx.reverb || fx.echo || fx.bass || fx.treble || fx.tone || fx.pitch || fx.formant || FX_EQ.some((_, i) => fx["eq" + i]));
// 効果で後ろに残る音の長さ(秒)
export const fxTail = (fx) => (!fxOn(fx) ? 0 : Math.max(0.05, fx.reverb > 0 ? 2.2 : 0, fx.echo > 0 ? 3.5 : 0));
function robotVoice(ch) {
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
    const o = new Float32Array(s.length);
    for (let p = H - N; p < s.length; p += H) {
      for (let i = 0; i < N; i++) { re[i] = (s[p + i] || 0) * win[i]; im[i] = 0; }
      fft(); for (let i = 0; i < N; i++) { re[i] = Math.hypot(re[i], im[i]); im[i] = 0; }
      fft(); for (let i = Math.max(0, -p); i < N && p + i < s.length; i++) o[p + i] += ((re[i] / N) * win[i]) / 1.5;
    }
    return o;
  });
}
// ch: [左, 右]。gain(秒) は効果の前にかける音量。戻り値は元の長さ + tail 秒
export async function renderFx(ch, rate, fx, { gain = null, tail = 0, step = null } = {}) {
  const n = ch[0].length;
  ch = await shiftVoice(ch, rate, fxNum(fx.pitch, -24, 24), fxNum(fx.formant, -12, 12), fx.vkeep !== false, step);
  if (gain) ch = ch.map((s) => { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = s[i] * gain(i / rate); return o; });
  const tone = fx.tone || "";
  if (tone === "robot") ch = robotVoice(ch);
  if (!fxOn(fx)) return ch;
  const len = n + Math.round(tail * rate), C = new OfflineAudioContext(2, len, rate), buf = C.createBuffer(2, len, rate), src = C.createBufferSource();
  buf.copyToChannel(ch[0], 0); buf.copyToChannel(ch[1] || ch[0], 1); src.buffer = buf;
  let last = src;
  const bq = (type, f, g = 0, q = null) => { const b = C.createBiquadFilter(); b.type = type; b.frequency.value = f; b.gain.value = g; if (q !== null) b.Q.value = q; last.connect(b); last = b; };
  FX_EQ.forEach((hz, i) => bq(i === 0 ? "lowshelf" : i === 9 ? "highshelf" : "peaking", hz, fxNum(fx["eq" + i], -12, 12), 1.1));
  bq("lowshelf", 200, Number(fx.bass) || 0);
  bq("highshelf", 3000, Number(fx.treble) || 0);
  bq("highpass", tone === "phone" ? 400 : tone === "radio" ? 250 : 10);
  bq("lowpass", tone === "phone" ? 3200 : tone === "radio" ? 5000 : tone === "muffle" ? 700 : 22000);
  const out = C.createGain(), e = (Number(fx.echo) || 0) / 100, r = (Number(fx.reverb) || 0) / 100;
  last.connect(out); out.connect(C.destination);
  if (e > 0) {
    const dl = C.createDelay(2), fb = C.createGain(), ew = C.createGain();
    dl.delayTime.value = 0.35; fb.gain.value = e * 0.45; ew.gain.value = e * 0.6;
    last.connect(dl); dl.connect(fb); fb.connect(dl); dl.connect(ew); ew.connect(out);
  }
  if (r > 0) {
    const cv = C.createConvolver(), rw = C.createGain(), ir = reverbIr(rate), b = C.createBuffer(2, ir[0].length, rate);
    b.copyToChannel(ir[0], 0); b.copyToChannel(ir[1], 1);
    cv.normalize = false; cv.buffer = b; rw.gain.value = r * 0.8;
    last.connect(cv); cv.connect(rw); rw.connect(out);
  }
  src.start();
  const res = await C.startRendering();
  return [res.getChannelData(0), res.getChannelData(1)];
}
export function peakGain(ch) {
  let pk = 0;
  for (const c of ch) for (let i = 0; i < c.length; i++) if (Math.abs(c[i]) > pk) pk = Math.abs(c[i]);
  return pk > 1e-4 ? 0.95 / pk : 1;
}
// プレビュー用の「音量をそろえる」の倍率。調べ終わるまでは 1
const normCache = new Map();
export function normGain(url, from, to, fx) {
  if (!fx?.norm || !url) return 1;
  const key = JSON.stringify([url, from, to, fx]);
  let e = normCache.get(key);
  if (!e) {
    e = { g: 1 };
    normCache.set(key, e);
    (async () => {
      const R = 48000, buf = await new OfflineAudioContext(2, 1, R).decodeAudioData(await (await fetch(url)).arrayBuffer());
      const a = Math.max(0, Math.round(from * R)), b = Math.min(buf.length, Math.round(to * R));
      if (b <= a) return;
      const ch = [0, 1].map((c) => buf.getChannelData(Math.min(c, buf.numberOfChannels - 1)).slice(a, b));
      e.g = peakGain(await renderFx(ch, R, fx, { tail: fxTail(fx) }));
    })().catch((err) => console.warn(err));
  }
  return e.g;
}

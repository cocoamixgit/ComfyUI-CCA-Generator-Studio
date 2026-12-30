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

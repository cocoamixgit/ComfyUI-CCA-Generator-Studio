// 4 面図の投影: 3D を写した絵と、もらった絵の、ずれ(どの画素がどこへ動くか)を求める。
//  1. ふたつの絵を「輪郭」「線の向きと強さ」「色み」の層に分ける(塗りの明るさや色がちがっても、線と形でくらべられる)
//  2. ごく小さい絵で全体の大きなずれを求め、少しずつ大きい絵にして、残りの細かいずれを足していく
//  3. 手がかりの無い所(無地の所・片方にしか無い物)は、まわりの動きになめらかに合わせる
const cl = (v, a, b) => Math.max(a, Math.min(b, v)), NC = 7; // 層: 0 = 輪郭, 1-4 = 線の向き, 5-6 = 色み
// 横と縦のぼかし(箱を 3 回重ねて、なめらかにする)
function blur(a, w, h, s) {
  const r = Math.max(1, Math.round((Math.sqrt(4 * s * s + 1) - 1) / 2)), t = new Float32Array(Math.max(w, h)), k = 1 / (r * 2 + 1);
  const line = (o, n, st) => { let v = a[o] * (r + 1); for (let i = 1; i <= r; i++) v += a[o + Math.min(n - 1, i) * st]; for (let i = 0; i < n; i++) { t[i] = v * k; v += a[o + Math.min(n - 1, i + r + 1) * st] - a[o + Math.max(0, i - r) * st]; } for (let i = 0; i < n; i++) a[o + i * st] = t[i]; };
  for (let q = 0; q < (s < 1 ? 1 : 3); q++) { for (let y = 0; y < h; y++) line(y * w, w, 1); for (let x = 0; x < w; x++) line(x, h, w); } return a;
}
const half = (a, w, h) => { const W = w >> 1, H = h >> 1, o = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * 2 * w + x * 2; o[y * W + x] = (a[i] + a[i + 1] + a[i + w] + a[i + w + 1]) / 4; } return o; };
const get = (a, w, h, x, y) => { x = cl(x, 0, w - 1.001); y = cl(y, 0, h - 1.001); const X = x | 0, Y = y | 0, p = x - X, q = y - Y, i = Y * w + X; return (a[i] * (1 - p) + a[i + 1] * p) * (1 - q) + (a[i + w] * (1 - p) + a[i + w + 1] * p) * q; };
// 絵(明るさ・色み 2 つ・輪郭)から、くらべる層を作る
function layers([L, A, B, M], w, h) {
  const n = w * h, o = [Float32Array.from(M)]; blur(o[0], w, h, 1); const G = [0, 1, 2, 3].map(() => new Float32Array(n)), E = new Float32Array(n);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (M[i] < 0.5 || M[i - 1] < 0.5 || M[i + 1] < 0.5 || M[i - w] < 0.5 || M[i + w] < 0.5) continue; let gx = 0, gy = 0, m = 0; for (const c of [L, A, B]) { const a = c[i + 1] - c[i - 1], b = c[i + w] - c[i - w], v = a * a + b * b; if (v > m) { m = v; gx = a; gy = b; } } m = Math.sqrt(m); if (m < 1) continue; const t = ((Math.atan2(gy, gx) / Math.PI + 1) % 1) * 4, k = t | 0, f = t - k; G[k & 3][i] = m * (1 - f); G[(k + 1) & 3][i] = m * f; E[i] = m * m; }
  blur(E, w, h, Math.max(3, h * 0.03)); for (const g of G) { blur(g, w, h, 1); for (let i = 0; i < n; i++) g[i] /= Math.sqrt(Math.max(0, E[i])) * 1.6 + 5; o.push(g); }
  for (const c of [A, B]) { const v = c.slice(), m = blur(Float32Array.from(M), w, h, Math.max(3, h * 0.05)), a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = v[i] * M[i]; blur(a, w, h, Math.max(3, h * 0.05)); for (let i = 0; i < n; i++) v[i] = M[i] > 0.5 ? cl((v[i] - a[i] / (Math.max(0, m[i]) + 1e-3)) / 60, -1, 1) : 0; o.push(blur(v, w, h, 1)); }
  return o;
}
const split = (d, m, n) => { const L = new Float32Array(n), A = new Float32Array(n), B = new Float32Array(n), M = new Float32Array(n); for (let i = 0; i < n; i++) { if (!m[i]) continue; const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2]; M[i] = 1; L[i] = r * 0.3 + g * 0.59 + b * 0.11; A[i] = r - g; B[i] = (r + g) / 2 - b; } return [L, A, B, M]; };
// a = 3D を写した絵, b = もらった絵を同じ大きさ・位置に合わせた物。どちらも { d: 色, m: 人物の所 }。b.k = 輪郭が当てになる度合い(床の映り込み・影・背景に近い薄い所は小さい)。返り値: 画素ごとの動き(a の画素 → b の画素)
export function register(a, b, w, h, opt = {}) {
  const P = [split(a.d, a.m, w * h)], Q = [split(b.d, b.m, w * h)], S = [[w, h]], K = [b.k || new Float32Array(w * h).fill(1)]; while (S[S.length - 1][1] >= (opt.min || 128) * 2) { const [u, v] = S[S.length - 1]; K.push(half(K[K.length - 1], u, v)); P.push(P[P.length - 1].map((c) => half(c, u, v))); Q.push(Q[Q.length - 1].map((c) => half(c, u, v))); S.push([u >> 1, v >> 1]); }
  let U = null, V = null; const W = opt.w || [1.6, 1, 1, 1, 1, 0.8, 0.8];
  for (let l = S.length - 1; l >= 0; l--) {
    const [cw, ch] = S[l], n = cw * ch, F = layers(P[l], cw, ch), G = layers(Q[l], cw, ch), u = new Float32Array(n), v = new Float32Array(n); if (U) { const [pw, ph] = S[l + 1]; for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const i = y * cw + x, X = (x - 0.5) / 2, Y = (y - 0.5) / 2; u[i] = get(U, pw, ph, X, Y) * 2; v[i] = get(V, pw, ph, X, Y) * 2; } }
    const R = Array.from({ length: NC }, () => new Float32Array(n)), XX = new Float32Array(n), XY = new Float32Array(n), YY = new Float32Array(n), BX = new Float32Array(n), BY = new Float32Array(n), Z = new Float32Array(n), C = new Float32Array(n), win = l ? 2.5 : 4, soft = l > 1 ? 4 : l ? 5 : 7;
    for (let it = 0; it < (l ? 14 : 8); it++) {
      for (let c = 0; c < NC; c++) { const g = G[c], r = R[c]; for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const i = y * cw + x; r[i] = get(g, cw, ch, x + u[i], y + v[i]); } }
      for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const i = y * cw + x; Z[i] = get(K[l], cw, ch, x + u[i], y + v[i]); } // その所の輪郭が、どれだけ当てになるか
      for (const z of [XX, XY, YY, BX, BY]) z.fill(0);
      for (let y = 1; y < ch - 1; y++) for (let x = 1; x < cw - 1; x++) { const i = y * cw + x; let xx = 0, xy = 0, yy = 0, bx = 0, by = 0; for (let c = 0; c < NC; c++) { const f = F[c], r = R[c], gx = (f[i + 1] - f[i - 1] + r[i + 1] - r[i - 1]) / 4, gy = (f[i + cw] - f[i - cw] + r[i + cw] - r[i - cw]) / 4, e = f[i] - r[i], k = (W[c] * (c ? 1 : Z[i])) / (1 + e * e * 4); xx += gx * gx * k; xy += gx * gy * k; yy += gy * gy * k; bx += gx * e * k; by += gy * e * k; } XX[i] = xx; XY[i] = xy; YY[i] = yy; BX[i] = bx; BY[i] = by; }
      for (const z of [XX, XY, YY, BX, BY]) blur(z, cw, ch, win);
      for (let i = 0; i < n; i++) { const e = 2e-4, p = Math.max(0, XX[i]) + e, q = Math.max(0, YY[i]) + e, D = Math.max(e * e, p * q - XY[i] * XY[i]); let du = (BX[i] * q - BY[i] * XY[i]) / D, dv = (BY[i] * p - BX[i] * XY[i]) / D; const s = Math.hypot(du, dv); if (s > 1) { du /= s; dv /= s; } C[i] = Math.min(XX[i] + YY[i], 0.05) + 1e-4; BX[i] = du * C[i]; BY[i] = dv * C[i]; }
      // 足す動きを、手がかりの強さで重みを付けてなめらかにしてから足す。足したあとの全体は、少しだけなめらかにする
      blur(BX, cw, ch, soft); blur(BY, cw, ch, soft); blur(C, cw, ch, soft); for (let i = 0; i < n; i++) { const c = Math.max(C[i], 1e-5); u[i] += BX[i] / c; v[i] += BY[i] / c; } blur(u, cw, ch, opt.stiff || 4); blur(v, cw, ch, opt.stiff || 4);
    }
    U = u; V = v;
  }
  // 折り重なり・急な引きのばしを無くす: となりの画素との動きの差が大きい所だけ、まわりとならす
  const lim = opt.steep || 0.6, T = new Float32Array(w * h); for (let q = 0; q < 12; q++) { let bad = 0; T.fill(0); for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) { const i = y * w + x, g = Math.max(Math.hypot(U[i + 1] - U[i], V[i + 1] - V[i]), Math.hypot(U[i + w] - U[i], V[i + w] - V[i])); if (g > lim) { T[i] = Math.min(1, g / lim); bad++; } } if (!bad) break; const k = blur(T, w, h, 5), a1 = blur(U.slice(), w, h, 6), a2 = blur(V.slice(), w, h, 6); for (let i = 0; i < w * h; i++) { const t = Math.min(1, k[i] * 4); U[i] += (a1[i] - U[i]) * t; V[i] += (a2[i] - V[i]) * t; } }
  return { u: U, v: V };
}

// 3D の形の計算の土台: つながった部品ごとの種類(中身のある物・うすい板)と、場所ごとの厚み・幅を調べる。整える・作り直す・焼き写す・骨入れが、この結果を使います。
import { boxOf, diagOf, edgesOf, faceN, partsOfMesh, ringsOf, vertexN } from "./cca_3d_mesh.js";
import { nearest, tree } from "./cca_3d_atlas.js";
const hyp = Math.hypot;
// 部品ごと: A = 広さ、rim = ふちの長さ、sheet = 1 なら板(髪の束・布など、裏と表の間に中身がない物)
export function kinds(m) {
  const { X, T } = m, F = T.length / 3, p = partsOfMesh(m), { N: FN, A } = faceN(m), ed = edgesOf(T), n = p.N, ar = new Float64Array(n), rim = new Float64Array(n), vec = new Float64Array(n * 3);
  for (let f = 0; f < F; f++) { const k = p.of[f]; ar[k] += A[f]; for (let c = 0; c < 3; c++) vec[k * 3 + c] += FN[f * 3 + c] * A[f]; }
  for (let e = 0; e < ed.E; e++) if (ed.cnt[e] === 1) { const a = ed.a[e] * 3, b = ed.b[e] * 3; rim[p.of[(ed.one[e] / 3) | 0]] += hyp(X[a] - X[b], X[a + 1] - X[b + 1], X[a + 2] - X[b + 2]); }
  const sheet = new Uint8Array(n), ask = new Set(); for (let k = 0; k < n; k++) if (rim[k] > 0) ask.add(k); if (ask.size) {
    const by = new Map(), D = diagOf(X), P = Float32Array.from(X); for (let f = 0; f < F; f++) if (ask.has(p.of[f])) { let a = by.get(p.of[f]); if (!a) by.set(p.of[f], (a = [])); a.push(f); }
    for (const [k, L] of by) { const I = new Uint32Array(L.length * 3); L.forEach((f, i) => { for (let c = 0; c < 3; c++) I[i * 3 + c] = T[f * 3 + c]; }); const W = winder(tree(P, I)), e = D * 5e-5; let ok = 0, all = 0; for (let i = 0; i < L.length; i += Math.max(1, (L.length / 60) | 0)) { const f = L[i], c = [0, 1, 2].map((j) => (X[T[f * 3] * 3 + j] + X[T[f * 3 + 1] * 3 + j] + X[T[f * 3 + 2] * 3 + j]) / 3), w = Math.max(Math.abs(W(c[0] - FN[f * 3] * e, c[1] - FN[f * 3 + 1] * e, c[2] - FN[f * 3 + 2] * e)), Math.abs(W(c[0] + FN[f * 3] * e, c[1] + FN[f * 3 + 1] * e, c[2] + FN[f * 3 + 2] * e))); all++; if (w > 0.7) ok++; } if (ok < all * 0.5) sheet[k] = 1; }
  }
  return { of: p.of, n, A: ar, rim, vec, sheet, ed };
}
// 光線がはじめに当たる面。ok(面, u, v) が false の面は通り抜ける。返り値 { f, t, u, v } か null
const SK = new Uint32Array(256);
export function cast(t, ox, oy, oz, dx, dy, dz, far, ok, any = false) {
  const { P, I, ix, box, lo, ct, kid } = t, ax = 1 / (dx || 1e-20), ay = 1 / (dy || 1e-20), az = 1 / (dz || 1e-20); let best = far, bf = -1, bu = 0, bv = 0, sp = 0; SK[sp++] = 0;
  while (sp) {
    const q = SK[--sp], i = q * 6, x0 = (box[i] - ox) * ax, x1 = (box[i + 3] - ox) * ax, y0 = (box[i + 1] - oy) * ay, y1 = (box[i + 4] - oy) * ay, z0 = (box[i + 2] - oz) * az, z1 = (box[i + 5] - oz) * az, a = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), 0), b = Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), best); if (a > b + 1e-12) continue;
    if (!ct[q]) { SK[sp++] = kid[q]; SK[sp++] = kid[q] + 1; continue; }
    for (let j = lo[q], e = j + ct[q]; j < e; j++) {
      const f = ix[j], A = I[f * 3] * 3, B = I[f * 3 + 1] * 3, C = I[f * 3 + 2] * 3, e0 = P[B] - P[A], e1 = P[B + 1] - P[A + 1], e2 = P[B + 2] - P[A + 2], g0 = P[C] - P[A], g1 = P[C + 1] - P[A + 1], g2 = P[C + 2] - P[A + 2], h0 = dy * g2 - dz * g1, h1 = dz * g0 - dx * g2, h2 = dx * g1 - dy * g0, dt = e0 * h0 + e1 * h1 + e2 * h2; if (Math.abs(dt) < 1e-24) continue;
      const s0 = ox - P[A], s1 = oy - P[A + 1], s2 = oz - P[A + 2], u = (s0 * h0 + s1 * h1 + s2 * h2) / dt; if (u < -1e-6 || u > 1.000001) continue; const r0 = s1 * e2 - s2 * e1, r1 = s2 * e0 - s0 * e2, r2 = s0 * e1 - s1 * e0, v = (dx * r0 + dy * r1 + dz * r2) / dt; if (v < -1e-6 || u + v > 1.000001) continue; const tt = (g0 * r0 + g1 * r1 + g2 * r2) / dt; if (tt < 0 || tt >= best) continue; if (ok && !ok(f, u, v)) continue; best = tt; bf = f; bu = u; bv = v; if (any) return { t: best, f: bf, u: bu, v: bv };
    }
  }
  return bf < 0 ? null : { f: bf, t: best, u: bu, v: bv };
}
// 点ごとの厚み: 中身のある所は、面の裏へまっすぐ進んで反対側の面までの長さ。板は、その板の幅
export function thickness(m, K = kinds(m)) {
  const { X, T } = m, n = X.length / 3, D = diagOf(X), far = D * 0.25, out = new Float32Array(n).fill(far), t = tree(Float32Array.from(X), T), cn = vertexN(m), N = new Float32Array(n * 3), pt = new Int32Array(n).fill(-1);
  for (let i = 0; i < T.length; i++) { const v = T[i]; pt[v] = K.of[(i / 3) | 0]; for (let c = 0; c < 3; c++) N[v * 3 + c] = cn[i * 3 + c]; }
  for (let v = 0; v < n; v++) {
    const k = pt[v]; if (k < 0) continue; if (K.sheet[k]) { out[v] = Math.min(far, (2 * K.A[k]) / K.rim[k]); continue; }
    const x = N[v * 3], y = N[v * 3 + 1], z = N[v * 3 + 2], e = D * 2e-5, r = cast(t, X[v * 3] - x * e, X[v * 3 + 1] - y * e, X[v * 3 + 2] - z * e, -x, -y, -z, far, (f) => T[f * 3] !== v && T[f * 3 + 1] !== v && T[f * 3 + 2] !== v && K.of[f] === k); if (r) out[v] = r.t;
  }
  // すぐ前後に別の部品が重なっている所(髪の層・服と肌)は、その間の余裕までにする
  const gap = new Float32Array(n).fill(far); if (K.n > 1) for (let v = 0; v < n; v++) { const k = pt[v]; if (k < 0) continue; const x = N[v * 3], y = N[v * 3 + 1], z = N[v * 3 + 2]; for (const g of [1, -1]) { const r = cast(t, X[v * 3], X[v * 3 + 1], X[v * 3 + 2], x * g, y * g, z * g, D * 0.02, (f) => K.of[f] !== k); if (r) gap[v] = Math.min(gap[v], r.t * 3); } }
  // となりと比べて、外れた値をならす
  const ed = K.ed, a = out.slice(), c = new Uint16Array(n).fill(1); for (let e = 0; e < ed.E; e++) { const p = ed.a[e], q = ed.b[e]; a[p] += out[q]; a[q] += out[p]; c[p]++; c[q]++; } for (let v = 0; v < n; v++) out[v] = Math.min(out[v] * 1.5, a[v] / c[v], gap[v]);
  return out;
}
// 部品ごとの傷み具合: 細かいでこぼこ(1 つの点だけが、まわりのなめらかな面から飛び出している大きさ ÷ 辺の長さ)。はじめから整っている部品は、整える作業で触らない
export function rough(m, K = kinds(m)) {
  const { X, T } = m, n = X.length / 3, ed = K.ed, rg = ringsOf(n, ed), cn = vertexN(m), N = new Float32Array(n * 3), pt = new Int32Array(n).fill(-1); for (let i = 0; i < T.length; i++) { pt[T[i]] = K.of[(i / 3) | 0]; for (let c = 0; c < 3; c++) N[T[i] * 3 + c] = cn[i * 3 + c]; }
  const H = new Float32Array(n), el = new Float32Array(n); for (let v = 0; v < n; v++) { const a = rg.start[v], b = rg.start[v + 1]; if (b === a) continue; let h = 0, l = 0; for (let j = a; j < b; j++) { const q = rg.list[j] * 3, x = X[q] - X[v * 3], y = X[q + 1] - X[v * 3 + 1], z = X[q + 2] - X[v * 3 + 2]; h += x * N[v * 3] + y * N[v * 3 + 1] + z * N[v * 3 + 2]; l += hyp(x, y, z); } H[v] = h / (b - a); el[v] = l / (b - a); }
  // まわりの点と、へこみ・出っぱりの向きが食いちがう分だけを数える(丸み・折り目は数えない)
  const L = Array.from({ length: K.n }, () => []); for (let v = 0; v < n; v++) { const a = rg.start[v], b = rg.start[v + 1]; if (rg.rim[v] || b === a || pt[v] < 0) continue; let s = 0; for (let j = a; j < b; j++) s += H[rg.list[j]]; s /= b - a; L[pt[v]].push(H[v] * s < 0 ? Math.min(Math.abs(H[v]), Math.abs(H[v] - s)) / (el[v] || 1) : 0); }
  return Float32Array.from(L, (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0));
}
// 見えている面(see)から、面づたいに reach までの面も残す。部品どうしが刺さり合う所を見えるぎりぎりで切ると、面を減らしたときにふちが縮んで、すき間が開く
export function margin(m, see, reach) {
  const { X, T } = m, n = X.length / 3, F = T.length / 3, D = new Float32Array(n).fill(Infinity); for (let f = 0; f < F; f++) if (see[f]) for (let c = 0; c < 3; c++) D[T[f * 3 + c]] = 0; const L = []; for (let f = 0; f < F; f++) if (!see[f]) L.push(f);
  for (let r = 0, ch = 1; r < 60 && ch; r++) { ch = 0; for (const f of L) for (let c = 0; c < 3; c++) { const a = T[f * 3 + c], b = T[f * 3 + ((c + 1) % 3)], l = hyp(X[a * 3] - X[b * 3], X[a * 3 + 1] - X[b * 3 + 1], X[a * 3 + 2] - X[b * 3 + 2]); if (D[a] + l < D[b] - 1e-9 && D[a] + l < reach) { D[b] = D[a] + l; ch = 1; } if (D[b] + l < D[a] - 1e-9 && D[b] + l < reach) { D[a] = D[b] + l; ch = 1; } } }
  for (const f of L) if (D[T[f * 3]] < reach || D[T[f * 3 + 1]] < reach || D[T[f * 3 + 2]] < reach) see[f] = 1; return see;
}
// 外から見える面(1)と、どこからも見えない面(0)。いろいろな向きへ光線を出して、1 本でも外へ抜ければ見える(thru: 絵が透けている所なら true)。見える面のとなりも残す
export function seen(m, thru = null, grow = 2, K = kinds(m), rays = 40) {
  const { X, T } = m, F = T.length / 3, D = diagOf(X), t = tree(Float32Array.from(X), T), { N } = faceN(m), out = new Uint8Array(F), near = new Uint8Array(X.length / 3), skip = new Uint8Array(F), e = D * 1e-5, S = []; let last = 0; // near = 見えている面の角。その角を使う面は、どのみち残すので調べない(速さのため)
  for (let i = 0; i < rays; i++) { const y = 1 - (2 * i + 1) / rays, r = Math.sqrt(1 - y * y), a = i * 2.399963; S.push([Math.cos(a) * r, y, Math.sin(a) * r]); }
  // 大きい面は、真ん中の 1 点だけでは決めない(真ん中だけ手や髪に隠れた、スカートなどの大きな面を消してしまう)
  const AT = [[1 / 3, 1 / 3], [0.8, 0.1], [0.1, 0.8], [0.1, 0.1], [0.45, 0.45], [0.1, 0.45], [0.45, 0.1], [0.6, 0.2], [0.2, 0.6], [0.2, 0.2]];
  for (let f = 0; f < F; f++) {
    const a = T[f * 3] * 3, b = T[f * 3 + 1] * 3, c = T[f * 3 + 2] * 3; if (grow > 0 && near[T[f * 3]] + near[T[f * 3 + 1]] + near[T[f * 3 + 2]]) { skip[f] = 1; continue; }
    const n0 = N[f * 3], n1 = N[f * 3 + 1], n2 = N[f * 3 + 2], sh = K.sheet[K.of[f]], len = Math.max(hyp(X[a] - X[b], X[a + 1] - X[b + 1], X[a + 2] - X[b + 2]), hyp(X[b] - X[c], X[b + 1] - X[c + 1], X[b + 2] - X[c + 2]), hyp(X[c] - X[a], X[c + 1] - X[a + 1], X[c + 2] - X[a + 2])) / D, pts = len < 0.006 ? 1 : len < 0.02 ? 4 : AT.length;
    const ok = (h, u, v) => h !== f && !(thru && thru(h, u, v));
    for (let k = 0; k < pts && !out[f]; k++) {
      const [u, v] = AT[k], w = 1 - u - v; if (thru && pts > 1 && thru(f, u, v)) continue; const x = X[a] * w + X[b] * u + X[c] * v, y = X[a + 1] * w + X[b + 1] * u + X[c + 1] * v, z = X[a + 2] * w + X[b + 2] * u + X[c + 2] * v; let bk = 0;
      // 裏返しに作られた部品(靴など)は、裏側から外が見える。中がふさがった部品なら、裏から外へは抜けない
      for (let j = 0; j < S.length; j++) { const d = S[(last + j) % S.length], q = d[0] * n0 + d[1] * n1 + d[2] * n2; if (Math.abs(q) < 0.08) continue; const g = q > 0 ? e : -e; if (cast(t, x + n0 * g, y + n1 * g, z + n2 * g, d[0], d[1], d[2], D * 2, ok, true)) continue; if (q < 0 && !sh && ++bk < 3) continue; out[f] = 1; last = (last + j) % S.length; near[T[f * 3]] = near[T[f * 3 + 1]] = near[T[f * 3 + 2]] = 1; break; }
    }
  }
  for (let f = 0; f < F; f++) if (skip[f]) out[f] = 1;
  for (let k = 1; k < grow; k++) { const V = new Uint8Array(X.length / 3); for (let f = 0; f < F; f++) if (out[f]) V[T[f * 3]] = V[T[f * 3 + 1]] = V[T[f * 3 + 2]] = 1; for (let f = 0; f < F; f++) if (!out[f] && (V[T[f * 3]] || V[T[f * 3 + 1]] || V[T[f * 3 + 2]])) out[f] = 1; } return out;
}
// 巻き数: 点が面に囲まれている度合い(1 = 中、0 = 外)。穴が開いていても分かる。遠い面はまとめて数える
export function winder(t) {
  const { P, I, ix, box, lo, ct, kid } = t, n = box.length / 6, C = new Float64Array(n * 3), V = new Float64Array(n * 3), S = new Float64Array(n), R = new Float64Array(n), live = []; { const st = [0]; while (st.length) { const q = st.pop(); live.push(q); if (!ct[q]) st.push(kid[q], kid[q] + 1); } live.sort((a, b) => b - a); }
  const vec = (f) => { const a = I[f * 3] * 3, b = I[f * 3 + 1] * 3, c = I[f * 3 + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]; return [(uy * vz - uz * vy) / 2, (uz * vx - ux * vz) / 2, (ux * vy - uy * vx) / 2, (P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3]; };
  for (const q of live) { if (ct[q]) for (let j = lo[q]; j < lo[q] + ct[q]; j++) { const g = vec(ix[j]), a = hyp(g[0], g[1], g[2]); S[q] += a; for (let c = 0; c < 3; c++) { V[q * 3 + c] += g[c]; C[q * 3 + c] += g[c + 3] * a; } } else for (const k of [kid[q], kid[q] + 1]) { S[q] += S[k]; for (let c = 0; c < 3; c++) { V[q * 3 + c] += V[k * 3 + c]; C[q * 3 + c] += C[k * 3 + c] * S[k]; } } let r = 0; for (let c = 0; c < 3; c++) { C[q * 3 + c] = S[q] > 0 ? C[q * 3 + c] / S[q] : (box[q * 6 + c] + box[q * 6 + 3 + c]) / 2; const e = Math.max(box[q * 6 + 3 + c] - C[q * 3 + c], C[q * 3 + c] - box[q * 6 + c]); r += e * e; } R[q] = r; }
  const st = new Uint32Array(256);
  return (x, y, z) => {
    let w = 0, sp = 0; st[sp++] = 0; while (sp) {
      const q = st[--sp], dx = C[q * 3] - x, dy = C[q * 3 + 1] - y, dz = C[q * 3 + 2] - z, d2 = dx * dx + dy * dy + dz * dz; if (d2 > 4.8 * R[q]) { if (d2 > 0) w += (V[q * 3] * dx + V[q * 3 + 1] * dy + V[q * 3 + 2] * dz) / (d2 * Math.sqrt(d2)); continue; } if (!ct[q]) { st[sp++] = kid[q]; st[sp++] = kid[q] + 1; continue; }
      for (let j = lo[q], e = j + ct[q]; j < e; j++) { const f = ix[j], a = I[f * 3] * 3, b = I[f * 3 + 1] * 3, c = I[f * 3 + 2] * 3, ax = P[a] - x, ay = P[a + 1] - y, az = P[a + 2] - z, bx = P[b] - x, by = P[b + 1] - y, bz = P[b + 2] - z, cx = P[c] - x, cy = P[c + 1] - y, cz = P[c + 2] - z, la = Math.sqrt(ax * ax + ay * ay + az * az), lb = Math.sqrt(bx * bx + by * by + bz * bz), lc = Math.sqrt(cx * cx + cy * cy + cz * cz); w += 2 * Math.atan2(ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx), la * lb * lc + (ax * bx + ay * by + az * bz) * lc + (bx * cx + by * cy + bz * cz) * la + (cx * ax + cy * ay + cz * az) * lb); }
    } return w / (4 * Math.PI);
  };
}
// ふちの輪が、ふさいでよい穴か。板の外まわり(髪の束・すそ)と、中に別の部品(目・歯など)が見えている所は、穴ではない
export function holeTest(m) {
  const K = kinds(m), X = m.X, T = m.T; let t = null;
  return (lp) => {
    const n = lp.v.length, k = K.of[(lp.h[0] / 3) | 0], c = [0, 0, 0], a = [0, 0, 0]; for (const v of lp.v) for (let i = 0; i < 3; i++) c[i] += X[v * 3 + i] / n; let len = 0, r = 0;
    for (let i = 0; i < n; i++) { const p = lp.v[i] * 3, q = lp.v[(i + 1) % n] * 3, u = [0, 1, 2].map((j) => X[p + j] - c[j]), w = [0, 1, 2].map((j) => X[q + j] - c[j]); a[0] += (u[1] * w[2] - u[2] * w[1]) / 2; a[1] += (u[2] * w[0] - u[0] * w[2]) / 2; a[2] += (u[0] * w[1] - u[1] * w[0]) / 2; len += hyp(X[p] - X[q], X[p + 1] - X[q + 1], X[p + 2] - X[q + 2]); r = Math.max(r, hyp(...u)); }
    const ar = hyp(...a); if (K.sheet[k] && (ar > 0.12 * K.A[k] || len > 0.3 * K.rim[k])) return false; if (ar > 0.3 * K.A[k]) return false; if (K.n < 2 || !(ar > 0)) return true;
    t ||= tree(Float32Array.from(X), T); const N = a.map((v) => v / ar), far = r * 0.9; let hit = 0, all = 0; for (let i = 0; i < n; i += Math.max(1, (n / 12) | 0)) for (const s of [0.25, 0.65]) { const v = lp.v[i] * 3, p = [0, 1, 2].map((j) => c[j] + (X[v + j] - c[j]) * s); all++; for (const g of [1, -1]) if (cast(t, p[0], p[1], p[2], N[0] * g, N[1] * g, N[2] * g, far, (f) => K.of[f] !== k)) { hit++; break; } } return hit < all * 0.25;
  };
}
// 穴も重なりもない、外側だけの閉じた形に作り直す。
//  1. 格子点ごとに「いちばん近い面までの長さ」を調べ、一定の幅 E を引く(うすい髪・布にも厚みができる。面の表裏は使わない)
//  2. 外側から空気を流し込み、届かない所はすべて中身にする
//  3. 境目に面を張り、E だけふくらんだ分を、元の面のすぐ外(SK)まで戻す。うすい髪・布は、表と裏がくっつかずに厚みが残る
// o.res = いちばん長い辺の升の数、o.gap = さらに埋めるすき間・穴の幅(升の数。0 = 埋めない)
export function rebuild(m, o = {}, prog) {
  const res = Math.max(16, Math.min(512, Math.round(o.res || 256))), gap = Math.max(0, Math.min(8, Math.round(o.gap ?? 0))), X = m.X, T = m.T, F = T.length / 3, b = boxOf(X), s = Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / res || 1, E = (0.9 + gap / 2) * s, R0 = Math.ceil(E / s) + 1, pd = R0 + 3, nx = Math.ceil((b[3] - b[0]) / s) + pd * 2, ny = Math.ceil((b[4] - b[1]) / s) + pd * 2, nz = Math.ceil((b[5] - b[2]) / s) + pd * 2, xy = nx * ny, L = xy * nz, t = tree(Float32Array.from(X), T);
  // 面の通る升に印を付け、そのまわりの格子点だけを調べる
  const C0 = new Uint8Array(L), B = new Uint8Array(L); for (let f = 0; f < F; f++) { const p = T[f * 3] * 3, q = T[f * 3 + 1] * 3, r = T[f * 3 + 2] * 3, l = Math.max(hyp(X[p] - X[q], X[p + 1] - X[q + 1], X[p + 2] - X[q + 2]), hyp(X[q] - X[r], X[q + 1] - X[r + 1], X[q + 2] - X[r + 2]), hyp(X[r] - X[p], X[r + 1] - X[p + 1], X[r + 2] - X[p + 2])), k = Math.max(1, Math.min(4000, Math.ceil((l / s) * 1.5))); for (let i = 0; i <= k; i++) for (let j = 0; j <= k - i; j++) { const u = i / k, v = j / k, w = 1 - u - v; C0[(Math.floor((X[p + 2] * w + X[q + 2] * u + X[r + 2] * v - b[2]) / s) + pd) * xy + (Math.floor((X[p + 1] * w + X[q + 1] * u + X[r + 1] * v - b[1]) / s) + pd) * nx + Math.floor((X[p] * w + X[q] * u + X[r] * v - b[0]) / s) + pd] = 1; } }
  for (let c = 0; c < L; c++) if (C0[c]) for (let z = 1 - R0; z <= R0; z++) for (let y = 1 - R0; y <= R0; y++) for (let x = 1 - R0; x <= R0; x++) B[c + z * xy + y * nx + x] = 1; prog?.(0.15);
  const V = new Float32Array(L).fill(1e9), far = (E + s * 1.01) ** 2; { let last = -1; for (let c = 0; c < L; c++) if (B[c]) { const r = nearest(t, b[0] + ((c % nx) - pd) * s, b[1] + ((((c / nx) | 0) % ny) - pd) * s, b[2] + (((c / xy) | 0) - pd) * s, 0, 0, 0, null, last, far); if (r.f < 0) continue; last = r.f; V[c] = Math.sqrt(r.d) - E; } } prog?.(0.6);
  { const O = new Uint8Array(L), Q = new Int32Array(L), N6 = [1, -1, nx, -nx, xy, -xy]; let a = 0, e = 0; Q[e++] = 0; O[0] = 1; while (a < e) { const c = Q[a++]; for (const d of N6) { const n = c + d; if (n < 0 || n >= L || O[n] || V[n] <= 0) continue; O[n] = 1; Q[e++] = n; } } for (let c = 0; c < L; c++) if (!O[c] && V[c] > 0) V[c] = -s; } prog?.(0.7);
  // 外からほとんど見えない奥のすき間(前髪と額の間・まつ毛の裏など)は、中身にする。開いている所(指の間・わき)は、そのまま残す
  const FL = new Uint8Array(L); if (o.pocket !== 0) {
    const TV = o.pocket ?? 0.19, LM = Math.max(5, Math.round((14 * res) / 512)), LY = Math.max(2, Math.round((7 * res) / 512)), near = []; let cur = []; const N6 = [1, -1, nx, -nx, xy, -xy], S = new Uint8Array(L); for (let c = xy; c < L - xy; c++) if (V[c] <= 0) S[c] = 1; for (let c = xy; c < L - xy; c++) if (S[c] === 1) for (const d of N6) if (!S[c + d]) { S[c + d] = 2; cur.push(c + d); }
    for (let r = 0; r < LY; r++) { for (const c of cur) near.push(c); if (r === LY - 1) break; const nx2 = []; for (const c of cur) for (const d of N6) { const n = c + d; if (n >= 0 && n < L && !S[n]) { S[n] = 2; nx2.push(n); } } cur = nx2; }
    // 見る向き: 球の上に、ほぼ同じ間で並べた 74 の向き(はじめの 14 で、開いている所を先に外す)
    const DR = []; { const M = 74; for (let i = 0; i < M; i++) { const y = 1 - (2 * i + 1) / M, r = Math.sqrt(1 - y * y), a = i * 2.399963; DR.push([Math.cos(a) * r, y, Math.sin(a) * r]); } DR.sort((p, q) => ((DR0(p) - DR0(q)) || 0)); } function DR0(p) { const h = Math.sin(p[0] * 127.1 + p[1] * 311.7 + p[2] * 74.7) * 43758.5453; return h - Math.floor(h); }
    const ST = DR.map(([x, y, z]) => { const l = [], q = Math.max(Math.abs(x), Math.abs(y), Math.abs(z)); let was = 0; for (let k = 1; k * 1 <= LM * q; k++) { const t = k / q, c = Math.round(x * t) + Math.round(y * t) * nx + Math.round(z * t) * xy; if (c !== was) { l.push(c); was = c; } } return Int32Array.from(l); });
    const F = new Float32Array(near.length); for (let i = 0; i < near.length; i++) { const c = near[i]; let see = 0, k = 0; for (; k < ST.length; k++) { if (k === 14 && see >= 7) break; const l = ST[k]; let ok = 1; for (let j = 0; j < l.length; j++) { const n = c + l[j]; if (n < 0 || n >= L) break; if (S[n] === 1) { ok = 0; break; } } see += ok; } F[i] = k < ST.length ? 1 : see / k; }
    { const g = new Float32Array(L).fill(-1); for (let r = 0; r < 3; r++) { for (let i = 0; i < near.length; i++) g[near[i]] = F[i]; for (let i = 0; i < near.length; i++) { let m = F[i] * 2, k = 2; for (const d of N6) { const v = g[near[i] + d]; if (v >= 0) { m += v; k++; } } F[i] = m / k; } } } // 埋める所の境目を、なだらかにする
    for (let i = 0; i < near.length; i++) if (F[i] < TV + 0.05) { const c = near[i], w = (F[i] - TV) * 22 * s; if (w < V[c]) { V[c] = w; FL[c] = 1; } }
    // 埋めたことで外から切り離された所も、中身にする
    const O = new Uint8Array(L), Q = new Int32Array(L); let a = 0, e = 0; Q[e++] = 0; O[0] = 1; while (a < e) { const c = Q[a++]; for (const d of N6) { const n = c + d; if (n < 0 || n >= L || O[n] || V[n] <= 0) continue; O[n] = 1; Q[e++] = n; } } for (let c = 0; c < L; c++) if (!O[c] && V[c] > 0) V[c] = -s;
  } prog?.(0.76);
  // 角どうしだけで触れている所は、間を埋める(面が 3 枚以上重なる辺を作らない)
  const G = new Uint8Array(L); for (let c = 0; c < L; c++) { G[c] = V[c] < 0 ? 1 : 0; const w = Math.abs(V[c]); if (w < 0.03 * s) V[c] = (V[c] < 0 ? -1 : 1) * 0.03 * s; }
  for (let k = 0, ch = 1; k < 12 && ch; k++) { ch = 0; for (let c = 0; c < L - xy - nx - 1; c++) for (const [i, j] of [[1, nx], [1, xy], [nx, xy]]) { const p = G[c], q = G[c + i], r = G[c + j], t = G[c + i + j]; if (p === t && q === r && p !== q) { const z = p ? c + i : c; G[z] = 1; V[z] = -0.1 * s; ch++; } } }
  // 境目の升に点を 1 つずつ置く(長さの割合で、正しい位置に置く)
  const id = new Int32Array(L).fill(-1), R = [], I = [], fill = []; for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
    const c = z * xy + y * nx + x, k = [c, c + 1, c + nx, c + nx + 1, c + xy, c + xy + 1, c + xy + nx, c + xy + nx + 1], n = G[k[0]] + G[k[1]] + G[k[2]] + G[k[3]] + G[k[4]] + G[k[5]] + G[k[6]] + G[k[7]]; if (n === 0 || n === 8) continue; let px = 0, py = 0, pz = 0, e = 0;
    for (let i = 0; i < 8; i++) for (const q of [1, 2, 4]) if (!(i & q) && G[k[i]] !== G[k[i | q]]) { const v0 = Math.min(Math.abs(V[k[i]]), s), v1 = Math.min(Math.abs(V[k[i | q]]), s), t = v0 / (v0 + v1); px += (i & 1 ? 1 : 0) + (q === 1 ? t : 0); py += (i & 2 ? 1 : 0) + (q === 2 ? t : 0); pz += (i & 4 ? 1 : 0) + (q === 4 ? t : 0); e++; }
    fill.push(k.some((q) => FL[q]) ? 1 : 0); id[c] = R.length / 3; R.push(b[0] + (x + px / e - pd) * s, b[1] + (y + py / e - pd) * s, b[2] + (z + pz / e - pd) * s);
  }
  const quad = (a, c, d, e, fl) => { if (a < 0 || c < 0 || d < 0 || e < 0) return; const q = (i, j) => hyp(R[i * 3] - R[j * 3], R[i * 3 + 1] - R[j * 3 + 1], R[i * 3 + 2] - R[j * 3 + 2]); const L2 = q(a, d) <= q(c, e) ? [a, c, d, a, d, e] : [a, c, e, c, d, e]; if (fl) I.push(L2[0], L2[2], L2[1], L2[3], L2[5], L2[4]); else I.push(...L2); };
  for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) { const c = z * xy + y * nx + x, v = G[c]; if (v !== G[c + 1]) quad(id[c - nx - xy], id[c - xy], id[c], id[c - nx], !v); if (v !== G[c + nx]) quad(id[c - 1 - xy], id[c - 1], id[c], id[c - xy], !v); if (v !== G[c + xy]) quad(id[c - 1 - nx], id[c - nx], id[c], id[c - 1], !v); }
  const r = { X: Float64Array.from(R), T: Uint32Array.from(I), K: Uint32Array.from(I), UV: null, C: null, M: new Uint16Array(I.length / 3), cell: s }; prog?.(0.9);
  // ならしながら、ふくらんだ分を元の面の位置まで戻す(内向きにだけ、少しずつ動かす)
  const n = R.length / 3, rg = ringsOf(n, edgesOf(r.T)), Y = r.X, U = new Float64Array(n * 3), lap = (la) => { for (let v = 0; v < n; v++) { let x = 0, y = 0, z = 0; const a = rg.start[v], e = rg.start[v + 1], q = e - a || 1; for (let j = a; j < e; j++) { const w = rg.list[j] * 3; x += Y[w]; y += Y[w + 1]; z += Y[w + 2]; } U[v * 3] = x / q - Y[v * 3]; U[v * 3 + 1] = y / q - Y[v * 3 + 1]; U[v * 3 + 2] = z / q - Y[v * 3 + 2]; } for (let i = 0; i < n * 3; i++) Y[i] += la * U[i]; };
  lap(0.4); lap(-0.42); const G1 = new Float32Array(n * 3), SK = 0.38 * s, step = E - SK, K = 3; for (let k = 0; k < K; k++) {
    const cn = vertexN(r); for (let i = 0; i < r.T.length; i++) for (let c = 0; c < 3; c++) G1[r.T[i] * 3 + c] = cn[i * 3 + c]; const M = new Float32Array(n); let last = -1;
    for (let v = 0; v < n; v++) { const q = nearest(t, Y[v * 3], Y[v * 3 + 1], Y[v * 3 + 2], 0, 0, 0, null, last); last = q.f; M[v] = Math.max(-0.3 * s, Math.min(step / (K - k), Math.sqrt(q.d) - SK)); }
    // 動かす量を、となりとならす(とがった所だけが先に進まない)
    for (let z = 0; z < 2; z++) { const A = M.slice(); for (let v = 0; v < n; v++) { let x = A[v] * 2, c = 2; for (let j = rg.start[v]; j < rg.start[v + 1]; j++) { x += A[rg.list[j]]; c++; } M[v] = Math.min(A[v], x / c); } }
    for (let v = 0; v < n; v++) for (let c = 0; c < 3; c++) Y[v * 3 + c] -= G1[v * 3 + c] * M[v]; if (k < K - 1) { lap(0.3); lap(-0.31); }
  }
  // 最後に、元の面のいちばん近い所へぴったり合わせる(毛先・指先がちぢまない)。離れすぎた点(ふさいだ穴の面など)は動かさない
  { let last = -1; const lim = 0.9 * s, D = new Float32Array(n * 3), ok = new Uint8Array(n); for (let v = 0; v < n; v++) { const q = nearest(t, Y[v * 3], Y[v * 3 + 1], Y[v * 3 + 2], 0, 0, 0, null, last); last = q.f; if (q.d > lim * lim) continue; const a = T[q.f * 3] * 3, c = T[q.f * 3 + 1] * 3, d = T[q.f * 3 + 2] * 3; if (fill[v]) { let w = 0; for (let i = 0; i < 3; i++) w += (X[a + i] * q.w + X[c + i] * q.u + X[d + i] * q.v - Y[v * 3 + i]) * G1[v * 3 + i]; if (Math.abs(w) < 0.75 * Math.sqrt(q.d)) continue; /* 埋めた所を、横にある毛先のほうへ引っぱらない */ } ok[v] = 1; for (let i = 0; i < 3; i++) D[v * 3 + i] = X[a + i] * q.w + X[c + i] * q.u + X[d + i] * q.v + G1[v * 3 + i] * SK - Y[v * 3 + i]; } for (let v = 0; v < n; v++) if (ok[v]) for (let i = 0; i < 3; i++) Y[v * 3 + i] += D[v * 3 + i] * 0.85; }
  // 埋めた所と、細かくささくれた所(まつ毛・毛先のふち)だけを、なだらかにする
  { const W = new Float32Array(n), NA = new Float32Array(n * 3), c = new Uint8Array(n); for (let i = 0; i < r.T.length; i += 3) { const a = r.T[i] * 3, b2 = r.T[i + 1] * 3, d = r.T[i + 2] * 3, ux = Y[b2] - Y[a], uy = Y[b2 + 1] - Y[a + 1], uz = Y[b2 + 2] - Y[a + 2], vx = Y[d] - Y[a], vy = Y[d + 1] - Y[a + 1], vz = Y[d + 2] - Y[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = hyp(x, y, z) || 1; for (let k = 0; k < 3; k++) { const q = r.T[i + k]; NA[q * 3] += x / l; NA[q * 3 + 1] += y / l; NA[q * 3 + 2] += z / l; c[q]++; } }
    for (let v = 0; v < n; v++) { const h = 1 - hyp(NA[v * 3], NA[v * 3 + 1], NA[v * 3 + 2]) / (c[v] || 1); W[v] = fill[v] ? 1 : Math.min(1, Math.max(0, (h - 0.008) / 0.02)); }
    for (let k = 0; k < 2; k++) { const A = W.slice(); for (let v = 0; v < n; v++) { let m = A[v]; for (let j = rg.start[v]; j < rg.start[v + 1]; j++) m = Math.max(m, A[rg.list[j]] * 0.7); W[v] = m; } }
    // ならす → 面に垂直な向きにだけ元の面へ戻す、をくり返す(段差ののこぎり歯が消え、毛先はちぢまない)
    const NV = new Float32Array(n * 3), turn = () => { NV.fill(0); for (let i = 0; i < r.T.length; i += 3) { const a = r.T[i] * 3, b2 = r.T[i + 1] * 3, d = r.T[i + 2] * 3, ux = Y[b2] - Y[a], uy = Y[b2 + 1] - Y[a + 1], uz = Y[b2 + 2] - Y[a + 2], vx = Y[d] - Y[a], vy = Y[d + 1] - Y[a + 1], vz = Y[d + 2] - Y[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const q of [a, b2, d]) { NV[q] += x; NV[q + 1] += y; NV[q + 2] += z; } } for (let v = 0; v < n * 3; v += 3) { const l = hyp(NV[v], NV[v + 1], NV[v + 2]) || 1; NV[v] /= l; NV[v + 1] /= l; NV[v + 2] /= l; } };
    const ease = (la) => { U.fill(0); for (let v = 0; v < n; v++) { if (!W[v]) continue; const a = rg.start[v], e = rg.start[v + 1], q = e - a || 1; let x = 0, y = 0, z = 0; for (let j = a; j < e; j++) { const w = rg.list[j] * 3; x += Y[w]; y += Y[w + 1]; z += Y[w + 2]; } const g = W[v] * la; U[v * 3] = (x / q - Y[v * 3]) * g; U[v * 3 + 1] = (y / q - Y[v * 3 + 1]) * g; U[v * 3 + 2] = (z / q - Y[v * 3 + 2]) * g; } for (let i = 0; i < n * 3; i++) Y[i] += U[i]; };
    for (let k = 0; k < 4; k++) { ease(0.6); ease(0.6); turn(); const A = new Float32Array(n); let last = -1; for (let v = 0; v < n; v++) { if (!W[v] || fill[v]) continue; const q = nearest(t, Y[v * 3], Y[v * 3 + 1], Y[v * 3 + 2], 0, 0, 0, null, last); last = q.f; if (q.d > 2.2 * s * s) continue; const a = T[q.f * 3] * 3, c = T[q.f * 3 + 1] * 3, d = T[q.f * 3 + 2] * 3; let w = 0; for (let i = 0; i < 3; i++) w += (X[a + i] * q.w + X[c + i] * q.u + X[d + i] * q.v - Y[v * 3 + i]) * NV[v * 3 + i]; A[v] = Math.max(-0.5 * s, Math.min(0.9 * s, w + SK)) * W[v]; }
      for (let z = 0; z < 2; z++) { const B = A.slice(); for (let v = 0; v < n; v++) { if (!W[v]) continue; let x = B[v] * 2, c = 2; for (let j = rg.start[v]; j < rg.start[v + 1]; j++) { x += B[rg.list[j]]; c++; } A[v] = x / c; } } for (let v = 0; v < n; v++) if (A[v]) for (let i = 0; i < 3; i++) Y[v * 3 + i] += NV[v * 3 + i] * A[v] * 0.9; }
    ease(0.35);
  }
  return r;
}

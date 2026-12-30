// 3D の形を整える計算: つなぐ・ごみ取り・穴埋め・でこぼこならし・面を減らす・作り直し・展開・色の焼き付け。
// cca_3d_worker.js から呼びます(画面を止めないため)。画面(DOM)と three.js は使いません。
// 形は { P: 点の位置, UV: 絵の位置(なければ null), C: 点の色(なければ null), I: 面, M: 面ごとの材質の番号 } で受け渡しします。
const hyp = Math.hypot;
export const srgb = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

// ---------------------------------------------------------------- 近い点をひとつに
export function boxOf(P, n = P.length / 3) {
  const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { const v = P[i * 3 + c]; if (v < b[c]) b[c] = v; if (v > b[c + 3]) b[c + 3] = v; }
  return b;
}
export const diagOf = (P) => { const b = boxOf(P); return hyp(b[3] - b[0], b[4] - b[1], b[5] - b[2]) || 1; };
// eps より近い点に同じ番号を付ける。gid: 点 → まとめた番号、rep: 番号 → 代表の点
export function weldIds(P, eps) {
  const n = P.length / 3, b = boxOf(P), q = 1 / Math.max(eps, 1e-12); let cap = 1024; while (cap < n * 2) cap <<= 1;
  const head = new Int32Array(cap).fill(-1), nx = new Int32Array(n), gid = new Int32Array(n), rep = new Int32Array(n), e2 = eps * eps; let W = 0;
  const H = (x, y, z) => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & (cap - 1);
  for (let i = 0; i < n; i++) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], fx = (x - b[0]) * q, fy = (y - b[1]) * q, fz = (z - b[2]) * q, cx = Math.floor(fx), cy = Math.floor(fy), cz = Math.floor(fz); let hit = -1;
    // となりの升まで見る(升の境目をまたぐ近い点を見落とさない)。近い側の升だけでよい
    const sx = fx - cx < 0.5 ? -1 : 1, sy = fy - cy < 0.5 ? -1 : 1, sz = fz - cz < 0.5 ? -1 : 1;
    find: for (let k = 0; k < 8; k++) for (let j = head[H(cx + (k & 1 ? sx : 0), cy + (k & 2 ? sy : 0), cz + (k & 4 ? sz : 0))]; j >= 0; j = nx[j]) { const r = rep[j], dx = P[r * 3] - x, dy = P[r * 3 + 1] - y, dz = P[r * 3 + 2] - z; if (dx * dx + dy * dy + dz * dz <= e2) { hit = j; break find; } }
    if (hit < 0) { hit = W++; rep[hit] = i; const h = H(cx, cy, cz); nx[hit] = head[h]; head[h] = hit; }
    gid[i] = hit;
  }
  return { gid, W, rep: rep.slice(0, W) };
}

// ---------------------------------------------------------------- 中で使う形: X = 点、T = 面の角 → 点、K = 面の角 → 絵の位置の番号
export function open(d, weld = 1e-6) {
  const w = weldIds(d.P, diagOf(d.P) * weld), X = new Float64Array(w.W * 3), I = d.I, T = new Uint32Array(I.length);
  for (let i = 0; i < w.W; i++) { const r = w.rep[i] * 3; X[i * 3] = d.P[r]; X[i * 3 + 1] = d.P[r + 1]; X[i * 3 + 2] = d.P[r + 2]; }
  for (let i = 0; i < I.length; i++) T[i] = w.gid[I[i]];
  return { X, T, K: Uint32Array.from(I), UV: d.UV || null, C: d.C || null, M: d.M || new Uint16Array(I.length / 3) };
}
// 開いたふちの割れ目だけをつなぐ: ふちの点どうしで、eps より近く、面の向きがそろっている物をひとつにする。重なっているだけの別の層(髪・服)は動かさない
export function stitch(m, eps) {
  if (!(eps > 0)) return 0; const { X, T } = m, n = X.length / 3, ed = edgesOf(T), { rim } = ringsOf(n, ed), cn = vertexN(m), N = new Float32Array(n * 3), L = []; for (let i = 0; i < T.length; i++) for (let c = 0; c < 3; c++) N[T[i] * 3 + c] = cn[i * 3 + c]; for (let v = 0; v < n; v++) if (rim[v]) L.push(v); if (L.length < 2) return 0;
  // 辺の長さより十分に短い割れ目だけ
  const sh = new Float32Array(n).fill(Infinity); for (let e = 0; e < ed.E; e++) { const a = ed.a[e], b = ed.b[e], l = hyp(X[a * 3] - X[b * 3], X[a * 3 + 1] - X[b * 3 + 1], X[a * 3 + 2] - X[b * 3 + 2]); if (l < sh[a]) sh[a] = l; if (l < sh[b]) sh[b] = l; }
  const H = new Map(), q = 1 / eps, to = new Int32Array(n); for (let i = 0; i < n; i++) to[i] = i; let k = 0;
  for (const v of L) { const c = [0, 1, 2].map((i) => Math.floor(X[v * 3 + i] * q)); let b = -1, bd = eps; for (let z = -1; z <= 1; z++) for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) for (const w of H.get(`${c[0] + x},${c[1] + y},${c[2] + z}`) || []) { const d = hyp(X[v * 3] - X[w * 3], X[v * 3 + 1] - X[w * 3 + 1], X[v * 3 + 2] - X[w * 3 + 2]); if (d < bd && d < Math.min(sh[v], sh[w]) * 0.3 && N[v * 3] * N[w * 3] + N[v * 3 + 1] * N[w * 3 + 1] + N[v * 3 + 2] * N[w * 3 + 2] > 0.7) { bd = d; b = w; } } if (b >= 0) { to[v] = b; k++; } else { const h = c.join(); if (H.has(h)) H.get(h).push(v); else H.set(h, [v]); } }
  if (k) for (let i = 0; i < T.length; i++) T[i] = to[T[i]]; return k;
}
export function facesOnly(m, keep) {
  let n = 0; for (let f = 0; f < keep.length; f++) if (keep[f]) n++;
  if (n === keep.length) return 0;
  const T = new Uint32Array(n * 3), K = new Uint32Array(n * 3), M = new Uint16Array(n); let k = 0;
  for (let f = 0; f < keep.length; f++) if (keep[f]) { for (let c = 0; c < 3; c++) { T[k * 3 + c] = m.T[f * 3 + c]; K[k * 3 + c] = m.K[f * 3 + c]; } M[k++] = m.M[f]; }
  m.T = T; m.K = K; m.M = M; return keep.length - n;
}
// 使われていない点を詰める
export function compact(m) {
  const n = m.X.length / 3, id = new Int32Array(n).fill(-1); let k = 0; for (let i = 0; i < m.T.length; i++) if (id[m.T[i]] < 0) id[m.T[i]] = k++; if (k === n) return m;
  const X = new Float64Array(k * 3); for (let i = 0; i < n; i++) if (id[i] >= 0) for (let c = 0; c < 3; c++) X[id[i] * 3 + c] = m.X[i * 3 + c]; const T = new Uint32Array(m.T.length); for (let i = 0; i < T.length; i++) T[i] = id[m.T[i]]; m.X = X; m.T = T; return m;
}
// 面の法線と広さ
export function faceN(m) {
  const { X, T } = m, F = T.length / 3, N = new Float32Array(F * 3), A = new Float32Array(F);
  for (let f = 0; f < F; f++) {
    const a = T[f * 3] * 3, b = T[f * 3 + 1] * 3, c = T[f * 3 + 2] * 3, ux = X[b] - X[a], uy = X[b + 1] - X[a + 1], uz = X[b + 2] - X[a + 2], vx = X[c] - X[a], vy = X[c + 1] - X[a + 1], vz = X[c + 2] - X[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = hyp(x, y, z); A[f] = l / 2; if (l > 0) { N[f * 3] = x / l; N[f * 3 + 1] = y / l; N[f * 3 + 2] = z / l; }
  }
  return { N, A };
}
// 辺の表: he = 面の角(その角 → 次の角)の辺の番号、cnt = 辺を使う面の数、one = 最初の角、nx = 同じ辺の次の角
export function edgesOf(T) {
  const H = T.length; let cap = 1024; while (cap < H * 1.5) cap <<= 1;
  const tab = new Int32Array(cap).fill(-1), he = new Int32Array(H), a = new Uint32Array(H), b = new Uint32Array(H), cnt = new Uint16Array(H), one = new Int32Array(H), nx = new Int32Array(H).fill(-1); let E = 0;
  for (let i = 0; i < H; i++) {
    const p = T[i], q = T[i % 3 === 2 ? i - 2 : i + 1], lo = p < q ? p : q, hi = p < q ? q : p; let h = (Math.imul(lo, 73856093) ^ Math.imul(hi, 83492791)) >>> 0; h = (h ^ (h >>> 15)) & (cap - 1);
    for (;;) { const e = tab[h]; if (e < 0) { tab[h] = E; a[E] = lo; b[E] = hi; cnt[E] = 1; one[E] = i; he[i] = E++; break; } if (a[e] === lo && b[e] === hi) { cnt[e]++; nx[i] = one[e]; one[e] = i; he[i] = e; break; } h = (h + 1) & (cap - 1); }
  }
  return { E, he, a: a.subarray(0, E), b: b.subarray(0, E), cnt: cnt.subarray(0, E), one, nx };
}
// 点のとなりの点(start・list)と、ふち(片側にしか面がない辺)の点
export function ringsOf(n, ed) {
  const start = new Uint32Array(n + 1), rim = new Uint8Array(n);
  for (let e = 0; e < ed.E; e++) { start[ed.a[e] + 1]++; start[ed.b[e] + 1]++; if (ed.cnt[e] === 1) rim[ed.a[e]] = rim[ed.b[e]] = 1; }
  for (let i = 0; i < n; i++) start[i + 1] += start[i];
  const list = new Uint32Array(start[n]), at = start.slice(0, n);
  for (let e = 0; e < ed.E; e++) { list[at[ed.a[e]]++] = ed.b[e]; list[at[ed.b[e]]++] = ed.a[e]; }
  return { start, list, rim };
}
// つながっている部分の番号(面ごと)
export function partsOfMesh(m) {
  const n = m.X.length / 3, p = new Int32Array(n); for (let i = 0; i < n; i++) p[i] = i;
  const root = (i) => { while (p[i] !== i) { p[i] = p[p[i]]; i = p[i]; } return i; };
  for (let i = 0; i < m.T.length; i += 3) { const a = root(m.T[i]), b = root(m.T[i + 1]), c = root(m.T[i + 2]); p[b] = a; p[root(c)] = a; }
  const id = new Int32Array(n).fill(-1), of = new Int32Array(m.T.length / 3); let N = 0;
  for (let f = 0; f < of.length; f++) { const r = root(m.T[f * 3]); if (id[r] < 0) id[r] = N++; of[f] = id[r]; }
  return { of, N };
}

// ---------------------------------------------------------------- ごみ取り
export function clean(m, o = {}) {
  const F = m.T.length / 3, keep = new Uint8Array(F).fill(1), { A } = faceN(m), D = diagOf(m.X), seen = new Map(), all = {}, bk = {}; let deg = 0; for (let f = 0; f < F; f++) all[m.M[f]] = (all[m.M[f]] || 0) + 1;
  // つぶれた面・同じ面の重なり
  for (let f = 0; f < F; f++) { const a = m.T[f * 3], b = m.T[f * 3 + 1], c = m.T[f * 3 + 2]; if (a === b || b === c || a === c || !(A[f] > D * D * 1e-16)) { keep[f] = 0; deg++; } }
  const ed = edgesOf(m.T);
  const turn = (f) => { const a = m.T[f * 3], b = m.T[f * 3 + 1], c = m.T[f * 3 + 2]; return ((a > b) + (a > c) + (b > c)) & 1; };
  // 同じ場所に重なった面は、材質も絵の位置も同じときだけ、あとに描かれる方を残して消す(絵の違う面は、透けた所から互いが見えているので残す)
  const look = (f) => { const c = [0, 1, 2].sort((x, y) => m.T[f * 3 + x] - m.T[f * 3 + y]); return `${m.M[f]}|` + c.map((q) => { const v = m.T[f * 3 + q], k = m.K[f * 3 + q]; return v + (m.UV ? `,${Math.round(m.UV[k * 2] * 4096)},${Math.round(m.UV[k * 2 + 1] * 4096)}` : ""); }).join("|"); };
  for (let e = 0; e < ed.E; e++) if (ed.cnt[e] > 2) for (let h = ed.one[e]; h >= 0; h = ed.nx[h]) { const f = (h / 3) | 0; if (!keep[f]) continue; const s = look(f), g = seen.get(s); if (g !== undefined && g !== f) { const a = Math.max(f, g), b = Math.min(f, g); keep[b] = 0; seen.set(s, a); deg++; if (turn(f) !== turn(g)) bk[m.M[a]] = (bk[m.M[a]] || 0) + 2; } else seen.set(s, f); }
  // 裏向きの面を重ねて両面にしてある材質(1 枚にまとめたので、両面表示にする)
  const two = Object.keys(bk).filter((k) => bk[k] > all[k] * 0.1).map(Number);
  facesOnly(m, keep);
  // 離れた小さなかけら
  let bits = 0; const lim = (o.bits ?? 3) / 100;
  if (lim > 0) {
    const p = partsOfMesh(m), B = new Float64Array(p.N * 6); for (let i = 0; i < p.N; i++) for (let c = 0; c < 3; c++) { B[i * 6 + c] = Infinity; B[i * 6 + c + 3] = -Infinity; }
    for (let i = 0; i < m.T.length; i++) { const k = p.of[(i / 3) | 0] * 6, v = m.T[i] * 3; for (let c = 0; c < 3; c++) { const x = m.X[v + c]; if (x < B[k + c]) B[k + c] = x; if (x > B[k + c + 3]) B[k + c + 3] = x; } }
    let big = 0, bs = -1; const sz = new Float64Array(p.N); for (let i = 0; i < p.N; i++) { sz[i] = hyp(B[i * 6 + 3] - B[i * 6], B[i * 6 + 4] - B[i * 6 + 1], B[i * 6 + 5] - B[i * 6 + 2]); if (sz[i] > bs) { bs = sz[i]; big = i; } }
    const k2 = new Uint8Array(m.T.length / 3); for (let f = 0; f < k2.length; f++) k2[f] = p.of[f] === big || sz[p.of[f]] >= lim * D ? 1 : 0; for (let i = 0; i < p.N; i++) if (i !== big && sz[i] < lim * D) bits++; facesOnly(m, k2);
  }
  compact(m); return { deg, bits, two };
}
// 面の表裏をそろえる
export function orient(m) {
  const ed = edgesOf(m.T), F = m.T.length / 3, st = new Int8Array(F).fill(-1), { A } = faceN(m); let flips = 0; const Q = new Int32Array(F);
  for (let s = 0; s < F; s++) {
    if (st[s] >= 0) continue; let qh = 0, qt = 0, a0 = 0, a1 = 0; st[s] = 0; Q[qt++] = s;
    while (qh < qt) { const f = Q[qh++]; if (st[f]) a1 += A[f]; else a0 += A[f]; for (let c = 0; c < 3; c++) { const h = f * 3 + c, e = ed.he[h]; if (ed.cnt[e] !== 2) continue; const g = ed.one[e] === h ? ed.nx[h] : ed.one[e], k = (g / 3) | 0; if (st[k] >= 0) continue; st[k] = (m.T[g] === m.T[h] ? 1 : 0) ^ st[f]; Q[qt++] = k; } }
    const sw = a1 > a0 ? 1 : 0; for (let i = 0; i < qt; i++) if (st[Q[i]] !== sw) { const f = Q[i] * 3; for (const L of [m.T, m.K]) { const t = L[f + 1]; L[f + 1] = L[f + 2]; L[f + 2] = t; } flips++; }
  }
  // いちばん大きな閉じた部分が裏返しなら、全部を表にする
  const p = partsOfMesh(m), V = new Float64Array(p.N), S = new Float64Array(p.N), X = m.X; for (let f = 0; f < F; f++) { const a = m.T[f * 3] * 3, b = m.T[f * 3 + 1] * 3, c = m.T[f * 3 + 2] * 3; V[p.of[f]] += X[a] * (X[b + 1] * X[c + 2] - X[b + 2] * X[c + 1]) + X[a + 1] * (X[b + 2] * X[c] - X[b] * X[c + 2]) + X[a + 2] * (X[b] * X[c + 1] - X[b + 1] * X[c]); S[p.of[f]] += A[f]; }
  let big = 0; for (let i = 1; i < p.N; i++) if (S[i] > S[big]) big = i;
  if (V[big] < 0) for (let f = 0; f < F; f++) if (p.of[f] === big) { for (const L of [m.T, m.K]) { const t = L[f * 3 + 1]; L[f * 3 + 1] = L[f * 3 + 2]; L[f * 3 + 2] = t; } flips++; }
  return flips;
}

// ---------------------------------------------------------------- 穴埋め: ふちをたどる → 三角で張る → まわりと同じ細かさに割る → まわりの曲がり方につなげる
export function loopsOf(m, ed) {
  const out = new Map(), used = new Set(), L = [];
  // ふちの辺を、面とは逆向きにたどる
  for (let h = 0; h < m.T.length; h++) if (ed.cnt[ed.he[h]] === 1) { const p = m.T[h], q = m.T[h % 3 === 2 ? h - 2 : h + 1]; let a = out.get(q); if (!a) out.set(q, (a = [])); a.push([p, h]); }
  for (const [s, A] of out) for (const e0 of A) {
    if (used.has(e0[1])) continue; const path = [s], hs = [], at = new Map([[s, 0]]); let e = e0;
    for (let g = 0; g < 1e6; g++) {
      used.add(e[1]); hs.push(e[1]); const v = e[0];
      if (at.has(v)) { const i = at.get(v), lp = path.splice(i), lh = hs.splice(i); for (const x of lp) at.delete(x); if (lp.length >= 3) L.push({ v: lp, h: lh }); if (!path.length) break; at.set(v, path.length); path.push(v); } else { at.set(v, path.length); path.push(v); }
      const nx = (out.get(v) || []).find((x) => !used.has(x[1])); if (!nx) break; e = nx;
    }
  }
  // 面の表裏がそろっていない所: 向きを気にせずにたどる
  const inL = new Set(); for (const l of L) for (const h of l.h) inL.add(h); const adj = new Map(), ad = (v, x) => { let a = adj.get(v); if (!a) adj.set(v, (a = [])); a.push(x); }; for (let h = 0; h < m.T.length; h++) if (ed.cnt[ed.he[h]] === 1 && !inL.has(h)) { const p = m.T[h], q = m.T[h % 3 === 2 ? h - 2 : h + 1]; ad(p, [q, h]); ad(q, [p, h]); }
  const us = new Set(); for (const [s, A] of adj) for (const e0 of A) {
    if (us.has(e0[1])) continue; const path = [s], hs = [], at = new Map([[s, 0]]); let e = e0;
    for (let g = 0; g < 1e6; g++) { us.add(e[1]); hs.push(e[1]); const v = e[0]; if (at.has(v)) { const i = at.get(v), lp = path.splice(i), lh = hs.splice(i); for (const x of lp) at.delete(x); if (lp.length >= 3) L.push({ v: lp, h: lh, any: true }); if (!path.length) break; } at.set(v, path.length); path.push(v); const nx = (adj.get(v) || []).find((x) => !us.has(x[1])); if (!nx) break; e = nx; }
  }
  return L;
}
const sub = (X, a, b) => [X[a * 3] - X[b * 3], X[a * 3 + 1] - X[b * 3 + 1], X[a * 3 + 2] - X[b * 3 + 2]];
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => hyp(a[0], a[1], a[2]);
const nrm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
// ふち v(点の番号の輪)を三角で張る。折れ方が小さく、広さが小さい張り方を選ぶ
function patchTris(X, v, side) {
  const n = v.length, tri = [];
  if (n === 3) return [[0, 1, 2]];
  const nor = (i, j, k) => { const c = crs(sub(X, v[j], v[i]), sub(X, v[k], v[i])), l = len(c); return [c[0] / (l || 1), c[1] / (l || 1), c[2] / (l || 1), l / 2]; };
  if (n <= 160) {
    const A = new Float64Array(n * n), G = new Float64Array(n * n), O = new Int32Array(n * n).fill(-1), N = new Array(n * n);
    for (let d = 2; d < n; d++) for (let i = 0; i + d < n; i++) {
      const k = i + d; let ba = Infinity, bg = Infinity, bj = -1, bn = null;
      for (let j = i + 1; j < k; j++) {
        const t = nor(i, j, k), n1 = j - i > 1 ? N[i * n + j] : side[i], n2 = k - j > 1 ? N[j * n + k] : side[j]; let g = Math.max(G[i * n + j], G[j * n + k], n1 ? 1 - dot(t, n1) : 0, n2 ? 1 - dot(t, n2) : 0); if (i === 0 && k === n - 1 && side[n - 1]) g = Math.max(g, 1 - dot(t, side[n - 1]));
        const a = A[i * n + j] + A[j * n + k] + t[3]; g = Math.round(g * 8) / 8; if (g < bg || (g === bg && a < ba)) { bg = g; ba = a; bj = j; bn = t; }
      }
      A[i * n + k] = ba; G[i * n + k] = bg; O[i * n + k] = bj; N[i * n + k] = bn;
    }
    const st = [[0, n - 1]]; while (st.length) { const [i, k] = st.pop(); if (k - i < 2) continue; const j = O[i * n + k]; tri.push([i, j, k]); st.push([i, j], [j, k]); }
    return tri;
  }
  // 大きな穴: とがった角から順に閉じていく
  const nx = v.map((_, i) => (i + 1) % n), pv = v.map((_, i) => (i + n - 1) % n), cost = new Float64Array(n), ax = [0, 0, 0]; for (let i = 0; i < n; i++) { const c = crs([X[v[i] * 3], X[v[i] * 3 + 1], X[v[i] * 3 + 2]], [X[v[(i + 1) % n] * 3], X[v[(i + 1) % n] * 3 + 1], X[v[(i + 1) % n] * 3 + 2]]); for (let k = 0; k < 3; k++) ax[k] += c[k]; }
  const al = nrm(ax), ev = (i) => { const a = sub(X, v[pv[i]], v[i]), b = sub(X, v[nx[i]], v[i]), cs = dot(a, b) / ((len(a) * len(b)) || 1), c = crs(b, a); cost[i] = Math.acos(Math.max(-1, Math.min(1, cs))) + (dot(c, al) < 0 ? 4 : 0) + 0.001 * len([a[0] - b[0], a[1] - b[1], a[2] - b[2]]); };
  const alive = new Uint8Array(n).fill(1); for (let i = 0; i < n; i++) ev(i);
  for (let left = n; left > 3; left--) { let b = -1; for (let i = 0; i < n; i++) if (alive[i] && (b < 0 || cost[i] < cost[b])) b = i; tri.push([pv[b], b, nx[b]]); alive[b] = 0; nx[pv[b]] = nx[b]; pv[nx[b]] = pv[b]; ev(pv[b]); ev(nx[b]); }
  const r = alive.indexOf(1); tri.push([pv[r], r, nx[r]]); return tri;
}
function patchRefine(X, tri, sig, nb, cap) {
  // X: 使う点(先頭 nb 個がふち)。長すぎる面のまん中に点を足し、辺を入れ替えて形を整える
  const key = (a, b) => (a < b ? a * 4194304 + b : b * 4194304 + a), E = new Map(), rm = (f) => { const t = tri[f]; for (let c = 0; c < 3; c++) { const k = key(t[c], t[(c + 1) % 3]), l = E.get(k); if (l) { const i = l.indexOf(f); if (i >= 0) l.splice(i, 1); } } }, ad = (f) => { const t = tri[f]; for (let c = 0; c < 3; c++) { const k = key(t[c], t[(c + 1) % 3]); let l = E.get(k); if (!l) E.set(k, (l = [])); l.push(f); } };
  tri.forEach((_, f) => ad(f));
  const relax = (S) => {
    let g = 0; while (S.length && g++ < 200000) {
      const [a, b] = S.pop(), l = E.get(key(a, b)); if (!l || l.length !== 2) continue; const [f, h] = l, c = tri[f].find((x) => x !== a && x !== b), d = tri[h].find((x) => x !== a && x !== b); if (c === d || E.get(key(c, d))?.length) continue;
      const ang = (p, q, r) => { const u = sub(X, q, p), w = sub(X, r, p); return Math.acos(Math.max(-1, Math.min(1, dot(u, w) / ((len(u) * len(w)) || 1)))); }; if (ang(c, a, b) + ang(d, a, b) <= Math.PI + 1e-6) continue;
      const t = tri[f], i = t.indexOf(a), fw = t[(i + 1) % 3] === b; rm(f); rm(h); if (fw) { tri[f] = [a, d, c]; tri[h] = [d, b, c]; } else { tri[f] = [b, d, c]; tri[h] = [d, a, c]; } ad(f); ad(h); S.push([a, d], [d, b], [b, c], [c, a]);
    }
  };
  { const S = []; for (const [k, l] of E) if (l.length === 2) S.push([Math.floor(k / 4194304), k % 4194304]); relax(S); }
  for (let pass = 0; pass < 24; pass++) {
    let add = 0; const n0 = tri.length;
    for (let f = 0; f < n0; f++) {
      const [a, b, c] = tri[f], cx = [0, 1, 2].map((k) => (X[a * 3 + k] + X[b * 3 + k] + X[c * 3 + k]) / 3), s = (sig[a] + sig[b] + sig[c]) / 3; let ok = true;
      for (const v of [a, b, c]) { const d = 1.41 * hyp(cx[0] - X[v * 3], cx[1] - X[v * 3 + 1], cx[2] - X[v * 3 + 2]); if (!(d > s && d > sig[v])) { ok = false; break; } }
      if (!ok || sig.length >= cap) continue; const v = sig.length; X.push(...cx); sig.push(s); rm(f); tri[f] = [a, b, v]; ad(f); tri.push([b, c, v]); ad(tri.length - 1); tri.push([c, a, v]); ad(tri.length - 1); add++; relax([[a, b], [b, c], [c, a]]);
    }
    if (!add) break;
  }
  return tri;
}
// o.max: ふさぐ穴の大きさ(全体に対する %)、o.round: ふくらみ(0 = 平ら、1 = まわりの曲がり方に合わせる)
export function fillHoles(m, o = {}, prog) {
  // 張った面のふちに細いすき間が残ることがあるので、くり返す
  let filled = 0, left = 0; for (let k = 0; k < 4; k++) { const r = fillOnce(m, o, prog); filled += r.filled; left = r.left; if (!r.filled) break; } return { filled, left };
}
function fillOnce(m, o, prog) {
  const ed = edgesOf(m.T), D = diagOf(m.X), lim = ((o.max ?? 12) / 100) * D, L = o.split ? loopsOf(m, ed).flatMap(o.split) : loopsOf(m, ed), { N } = faceN(m), ok = o.test?.(m); if (!L.length) return { filled: 0, left: 0 };
  const n0 = m.X.length / 3, rg = ringsOf(n0, ed), addX = [], addT = [], addK = [], addM = [], uv0 = m.UV; let nv = n0, filled = 0, left = 0;
  L.forEach((lp, li) => {
    const n = lp.v.length, b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (const v of lp.v) for (let c = 0; c < 3; c++) { const x = m.X[v * 3 + c]; if (x < b[c]) b[c] = x; if (x > b[c + 3]) b[c + 3] = x; }
    if (ok && !ok(lp)) return; if (hyp(b[3] - b[0], b[4] - b[1], b[5] - b[2]) > lim * (lp.k || 1) || n > 6000) { left++; return; }
    // 輪の点だけを取り出して計算する
    const X = [], sig = [], side = [], kw = []; for (let i = 0; i < n; i++) { const v = lp.v[i]; X.push(m.X[v * 3], m.X[v * 3 + 1], m.X[v * 3 + 2]); let s = 0, c = 0; for (let j = rg.start[v]; j < rg.start[v + 1]; j++) { s += len(sub(m.X, rg.list[j], v)); c++; } sig.push(c ? s / c : lim); const h = lp.h[i], f = (h / 3) | 0; side.push([N[f * 3], N[f * 3 + 1], N[f * 3 + 2]]); kw.push(m.T[h] === v ? m.K[h] : m.K[h % 3 === 2 ? h - 2 : h + 1]); }
    const loc = lp.v.map((_, i) => i); let tri = patchTris(X, loc, side); tri = patchRefine(X, tri, sig, n, n + 12000);
    const nn = sig.length, mat = m.M[(lp.h[0] / 3) | 0];
    // まわりの曲がり方につなげる: まず平らにならし、次に曲がり方の変化をならす
    if (nn > n) {
      const nb = Array.from({ length: nn }, () => new Set()); for (const t of tri) for (let c = 0; c < 3; c++) { nb[t[c]].add(t[(c + 1) % 3]); nb[t[(c + 1) % 3]].add(t[c]); } const R = nb.map((s) => [...s]);
      const w = 1.3; for (let it = 0; it < 60; it++) for (let v = n; v < nn; v++) for (let c = 0; c < 3; c++) { let s = 0; for (const q of R[v]) s += X[q * 3 + c]; X[v * 3 + c] += w * (s / R[v].length - X[v * 3 + c]); }
      const rd = lp.round ?? o.round ?? 1;
      if (rd > 0 && n >= 5) {
        const fl = X.slice(), U = new Float64Array(nn * 3), nu = R.map((r) => 1 + r.reduce((s, q) => s + 1 / R[q].length, 0) / r.length);
        const outer = lp.v.map((v) => { const a = []; for (let j = rg.start[v]; j < rg.start[v + 1]; j++) a.push(rg.list[j]); return a; });
        const lap = (v) => { for (let c = 0; c < 3; c++) { let s = 0, k = 0; for (const q of R[v]) { if (v < n && q < n) continue; s += X[q * 3 + c]; k++; } if (v < n) for (const q of outer[v]) { s += m.X[q * 3 + c]; k++; } U[v * 3 + c] = s / (k || 1) - X[v * 3 + c]; } };
        const itn = Math.min(400, 40 + nn); for (let it = 0; it < itn; it++) { for (let v = 0; v < nn; v++) lap(v); for (let v = n; v < nn; v++) for (let c = 0; c < 3; c++) { let s = 0; for (const q of R[v]) s += U[q * 3 + c]; X[v * 3 + c] -= (s / R[v].length - U[v * 3 + c]) / nu[v]; } }
        const sz = hyp(b[3] - b[0], b[4] - b[1], b[5] - b[2]) * 0.6; for (let v = n; v < nn; v++) { const d = [0, 1, 2].map((c) => X[v * 3 + c] - fl[v * 3 + c]), l = len(d), k = (l > sz ? sz / l : 1) * rd; for (let c = 0; c < 3; c++) X[v * 3 + c] = fl[v * 3 + c] + (Number.isFinite(d[c]) ? d[c] * k : 0); }
      }
    }
    const id = (i) => (i < n ? lp.v[i] : nv + i - n); for (let v = n; v < nn; v++) addX.push(X[v * 3], X[v * 3 + 1], X[v * 3 + 2]);
    // 絵の位置: ふちのいちばん近い点と同じ所の色にする(絵の離れた所をまたいで引き伸ばさない)
    const near = new Int32Array(nn); for (let v = 0; v < nn; v++) { if (v < n) { near[v] = v; continue; } let bd = Infinity; const st = Math.max(1, Math.floor(n / 200)); for (let i = 0; i < n; i += st) { const d = hyp(X[v * 3] - X[i * 3], X[v * 3 + 1] - X[i * 3 + 1], X[v * 3 + 2] - X[i * 3 + 2]); if (d < bd) { bd = d; near[v] = i; } } }
    const hue = o.hue?.(lp), hk = hue && Array.from({ length: nn }, (_, v) => hue(X[v * 3], X[v * 3 + 1], X[v * 3 + 2]));
    // 1 点だけ違う色にならないように、まわりといちばん合う色にそろえる
    if (hk && hue.dif) { const nb = Array.from({ length: nn }, () => new Set()); for (const t of tri) for (let c = 0; c < 3; c++) { nb[t[c]].add(t[(c + 1) % 3]); nb[t[(c + 1) % 3]].add(t[c]); } for (let r = 0; r < 6; r++) for (let v = 0; v < nn; v++) { const L = [...nb[v]].map((q) => hk[q]); let b = hk[v], bs = Infinity; for (const c of [hk[v], ...L]) { let t = 0; for (const e of L) t += hue.dif(c, e); if (t < bs - 1e-6) { bs = t; b = c; } } hk[v] = b; } }
    for (const t of tri) {
      addT.push(id(t[0]), id(t[1]), id(t[2])); addM.push(mat); let k = hk ? [hk[t[0]], hk[t[1]], hk[t[2]]] : [kw[near[t[0]]], kw[near[t[1]]], kw[near[t[2]]]];
      if (uv0) { const d = (a, c) => hyp(uv0[a * 2] - uv0[c * 2], uv0[a * 2 + 1] - uv0[c * 2 + 1]); if (Math.max(d(k[0], k[1]), d(k[1], k[2]), d(k[2], k[0])) > 0.02) k = [k[0], k[0], k[0]]; } addK.push(...k);
    }
    nv += nn - n; filled++; if (prog && li % 20 === 0) prog(li / L.length);
  });
  if (filled) {
    const cat = (A, B, C) => { const r = new C(A.length + B.length); r.set(A); r.set(B, A.length); return r; };
    m.X = cat(m.X, addX, Float64Array); m.T = cat(m.T, addT, Uint32Array); m.K = cat(m.K, addK, Uint32Array); m.M = cat(m.M, addM, Uint16Array);
  }
  return { filled, left };
}

// ---------------------------------------------------------------- でこぼこをならす
// o.size: ならすでこぼこの大きさ(全体に対する %)、o.how: "keep"(縮まない)・"edge"(角を残す)・"soft"(強い)、o.move: 動かしてよい幅(%)、o.top: 上から何 % を弱くするか(顔)、o.topK: その弱さ、o.thick: 点ごとの厚み(うすい所ほど動かさない)、o.only: 1 の点だけ動かす
export function smooth(m, o = {}, prog) {
  const size = o.size ?? 0.8; if (!(size > 0)) return;
  const n = m.X.length / 3, ed = edgesOf(m.T), rg = ringsOf(n, ed), D = diagOf(m.X), X0 = Float64Array.from(m.X), X = m.X; let el = 0; const st = Math.max(1, (ed.E / 20000) | 0); let k = 0; for (let e = 0; e < ed.E; e += st) { el += len(sub(X, ed.a[e], ed.b[e])); k++; } el /= k || 1;
  const w = (size / 100) * D, it = Math.max(1, Math.min(400, Math.round(1.2 * (w / el) * (w / el)) + 2)), U = new Float64Array(n * 3);
  const step = (la) => {
    for (let v = 0; v < n; v++) { const a = rg.start[v], b = rg.start[v + 1]; let x = 0, y = 0, z = 0, c = 0; for (let j = a; j < b; j++) { const q = rg.list[j]; if (rg.rim[v] && !rg.rim[q]) continue; x += X[q * 3]; y += X[q * 3 + 1]; z += X[q * 3 + 2]; c++; } const i = v * 3; if (!c) { U[i] = U[i + 1] = U[i + 2] = 0; continue; } U[i] = x / c - X[i]; U[i + 1] = y / c - X[i + 1]; U[i + 2] = z / c - X[i + 2]; }
    for (let i = 0; i < n * 3; i++) X[i] += la * U[i];
  };
  if (o.how === "edge") bilateral(m, rg, Math.max(2, Math.min(40, Math.round(it / 3) + 2)), o.angle ?? 35, prog);
  else for (let i = 0; i < it; i++) { step(0.5); if (o.how !== "soft") step(-0.53); if (prog && i % 4 === 0) prog(i / it); }
  // 面に沿った向きには動かさない(髪の束・指がやせない、絵がずれない)。開いたふちは動かさない
  { const cn = vertexN({ X: X0, T: m.T }), N = new Float32Array(n * 3); for (let i = 0; i < m.T.length; i++) for (let c = 0; c < 3; c++) N[m.T[i] * 3 + c] = cn[i * 3 + c]; for (let v = 0; v < n; v++) { let d = 0; for (let c = 0; c < 3; c++) d += (X[v * 3 + c] - X0[v * 3 + c]) * N[v * 3 + c]; if (rg.rim[v] || (o.only && !o.only[v])) d = 0; for (let c = 0; c < 3; c++) X[v * 3 + c] = X0[v * 3 + c] + N[v * 3 + c] * d; } }
  // 動かしすぎない・上の方(顔)を弱く
  const mv = ((o.move ?? 2) / 100) * D, b = boxOf(X0), H = b[4] - b[1], ty = b[4] - ((o.top || 0) / 100) * H, tk = 1 - (o.topK ?? 0.7);
  //  強くならすとき: 動ける幅がとなりどうしで急に変わると、うすい所や開いたふち(あごの先など)だけが元の場所に残って、とげになる。幅の変わり方をゆるやかにそろえる
  const LM = Float32Array.from({ length: n }, (_, v) => (o.thick ? Math.min(mv, o.thick[v] * 0.1) : mv)); if (o.how === "soft") { for (let v = 0; v < n; v++) if (rg.rim[v]) LM[v] = 0; for (let k = 0; k < 40; k++) { let ch = 0; for (let i = 0; i < n; i++) { const v = k & 1 ? n - 1 - i : i; for (let j = rg.start[v]; j < rg.start[v + 1]; j++) { const q = rg.list[j], t = LM[q] + 0.12 * len(sub(X0, q, v)); if (t < LM[v] - 1e-9) { LM[v] = t; ch++; } } } if (!ch) break; } }
  for (let v = 0; v < n; v++) { const d = [X[v * 3] - X0[v * 3], X[v * 3 + 1] - X0[v * 3 + 1], X[v * 3 + 2] - X0[v * 3 + 2]], l = len(d), lm = LM[v]; let s = l > lm ? lm / l : 1; if (o.top > 0) { const t = Math.max(0, Math.min(1, (X0[v * 3 + 1] - ty) / (H * 0.04) + 0.5)); s *= 1 - t * (1 - tk); } if (s < 1) for (let c = 0; c < 3; c++) X[v * 3 + c] = X0[v * 3 + c] + d[c] * s; }
  return it;
}
// 面の向きだけを、近い向きどうしでならしてから、点を合わせる(角が残る)
function bilateral(m, rg, it, ang, prog) {
  const F = m.T.length / 3, n = m.X.length / 3, X = m.X, T = m.T, vs = new Uint32Array(n + 1); for (let i = 0; i < T.length; i++) vs[T[i] + 1]++; for (let i = 0; i < n; i++) vs[i + 1] += vs[i]; const vf = new Uint32Array(T.length), at = vs.slice(0, n); for (let i = 0; i < T.length; i++) vf[at[T[i]]++] = (i / 3) | 0;
  let { N, A } = faceN(m); const C = new Float32Array(F * 3); const cen = () => { for (let f = 0; f < F; f++) for (let c = 0; c < 3; c++) C[f * 3 + c] = (X[T[f * 3] * 3 + c] + X[T[f * 3 + 1] * 3 + c] + X[T[f * 3 + 2] * 3 + c]) / 3; }; cen();
  const sr = 2 * (1 - Math.cos((ang * Math.PI) / 180)), s2 = 1 / Math.max(1e-6, 2 * sr * sr * 0.25); const mark = new Int32Array(F).fill(-1);
  for (let k = 0; k < it; k++) {
    const G = new Float32Array(F * 3);
    for (let f = 0; f < F; f++) { let x = N[f * 3] * A[f], y = N[f * 3 + 1] * A[f], z = N[f * 3 + 2] * A[f]; mark[f] = f; for (let c = 0; c < 3; c++) { const v = T[f * 3 + c]; for (let j = vs[v]; j < vs[v + 1]; j++) { const g = vf[j]; if (mark[g] === f) continue; mark[g] = f; const dx = N[f * 3] - N[g * 3], dy = N[f * 3 + 1] - N[g * 3 + 1], dz = N[f * 3 + 2] - N[g * 3 + 2], d = dx * dx + dy * dy + dz * dz, w = A[g] * Math.exp(-d * d * s2); x += N[g * 3] * w; y += N[g * 3 + 1] * w; z += N[g * 3 + 2] * w; } } const l = hyp(x, y, z) || 1; G[f * 3] = x / l; G[f * 3 + 1] = y / l; G[f * 3 + 2] = z / l; }
    N = G; mark.fill(-1); if (prog) prog((k / it) * 0.7);
  }
  for (let k = 0; k < 12; k++) { cen(); for (let v = 0; v < n; v++) { if (rg.rim[v]) continue; let x = 0, y = 0, z = 0, c = 0; for (let j = vs[v]; j < vs[v + 1]; j++) { const f = vf[j] * 3, d = N[f] * (C[f] - X[v * 3]) + N[f + 1] * (C[f + 1] - X[v * 3 + 1]) + N[f + 2] * (C[f + 2] - X[v * 3 + 2]); x += N[f] * d; y += N[f + 1] * d; z += N[f + 2] * d; c++; } if (c) { X[v * 3] += x / c; X[v * 3 + 1] += y / c; X[v * 3 + 2] += z / c; } } if (prog) prog(0.7 + k / 40); }
}

// ---------------------------------------------------------------- 外から見えない面を消す(升目に区切って、外の空気が届かない面を探す)
export function dropInside(m, res = 160) {
  const b = boxOf(m.X), s = Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / res || 1, nx = Math.ceil((b[3] - b[0]) / s) + 4, ny = Math.ceil((b[4] - b[1]) / s) + 4, nz = Math.ceil((b[5] - b[2]) / s) + 4, G = new Uint8Array(nx * ny * nz), F = m.T.length / 3;
  const cell = (x, y, z) => (Math.floor((z - b[2]) / s) + 2) * nx * ny + (Math.floor((y - b[1]) / s) + 2) * nx + Math.floor((x - b[0]) / s) + 2;
  const each = (f, fn) => { const p = [0, 1, 2].map((c) => { const v = m.T[f * 3 + c] * 3; return [m.X[v], m.X[v + 1], m.X[v + 2]]; }), l = Math.max(hyp(p[0][0] - p[1][0], p[0][1] - p[1][1], p[0][2] - p[1][2]), hyp(p[1][0] - p[2][0], p[1][1] - p[2][1], p[1][2] - p[2][2]), hyp(p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2])), k = Math.min(400, Math.ceil((l / s) * 2)) || 1; for (let i = 0; i <= k; i++) for (let j = 0; j <= k - i; j++) { const u = i / k, v = j / k, w = 1 - u - v; if (fn(cell(p[0][0] * w + p[1][0] * u + p[2][0] * v, p[0][1] * w + p[1][1] * u + p[2][1] * v, p[0][2] * w + p[1][2] * u + p[2][2] * v))) return true; } return false; };
  for (let f = 0; f < F; f++) each(f, (c) => { G[c] = 1; });
  const Q = new Int32Array(G.length); let h = 0, t = 0; Q[t++] = 0; G[0] = 2; const xy = nx * ny; while (h < t) { const c = Q[h++], x = c % nx, y = ((c / nx) | 0) % ny, z = (c / xy) | 0; const go = (d) => { if (!G[d]) { G[d] = 2; Q[t++] = d; } }; if (x > 0) go(c - 1); if (x < nx - 1) go(c + 1); if (y > 0) go(c - nx); if (y < ny - 1) go(c + nx); if (z > 0) go(c - xy); if (z < nz - 1) go(c + xy); }
  const keep = new Uint8Array(F); for (let f = 0; f < F; f++) keep[f] = each(f, (c) => { for (let z = -xy; z <= xy; z += xy) for (let y = -nx; y <= nx; y += nx) for (let x = -1; x <= 1; x++) if (G[c + z + y + x] === 2) return true; return false; }) ? 1 : 0;
  return facesOnly(m, keep);
}

// ---------------------------------------------------------------- 出す: 同じ点・同じ絵の位置・同じ向きの角を 1 つの頂点に(o.N: 角ごとの向きを、元のまま使うとき)
// o.shade: "smooth"(なめらか)・"angle"(o.angle 度より急な角は角のまま)・"flat"(面ごと)
export function vertexN(m, o = {}) {
  const { X, T } = m, { N } = faceN(m), n = X.length / 3, F = T.length / 3, V = new Float64Array(n * 3), W = new Float32Array(T.length);
  for (let i = 0; i < T.length; i++) { const f = (i / 3) | 0, a = T[i], b = T[i % 3 === 2 ? i - 2 : i + 1], c = T[i % 3 === 0 ? i + 2 : i - 1], u = sub(X, b, a), v = sub(X, c, a), w = Math.acos(Math.max(-1, Math.min(1, dot(u, v) / ((len(u) * len(v)) || 1)))); W[i] = w; for (let k = 0; k < 3; k++) V[a * 3 + k] += N[f * 3 + k] * w; }
  const out = new Float32Array(T.length * 3), put = (i, x, y, z) => { const l = hyp(x, y, z) || 1; out[i * 3] = x / l; out[i * 3 + 1] = y / l; out[i * 3 + 2] = z / l; };
  if (o.shade === "flat") for (let i = 0; i < T.length; i++) { const f = ((i / 3) | 0) * 3, v = T[i] * 3, w = o.face ? 0.8 * o.face(X[v], X[v + 1], X[v + 2]) : 0, l = w ? hyp(V[v], V[v + 1], V[v + 2]) || 1 : 1; put(i, N[f] * (1 - w) + (V[v] / l) * w, N[f + 1] * (1 - w) + (V[v + 1] / l) * w, N[f + 2] * (1 - w) + (V[v + 2] / l) * w); } // o.face: 顔の所は角の影を弱くする(ほおやあごに濃い影の三角形が出て、顔がよごれて見えるため)
  else if (o.shade === "angle") {
    const cs = Math.cos(((o.angle ?? 60) * Math.PI) / 180), vs = new Uint32Array(n + 1); for (let i = 0; i < T.length; i++) vs[T[i] + 1]++; for (let i = 0; i < n; i++) vs[i + 1] += vs[i]; const vc = new Uint32Array(T.length), at = vs.slice(0, n); for (let i = 0; i < T.length; i++) vc[at[T[i]]++] = i;
    for (let i = 0; i < T.length; i++) { const f = ((i / 3) | 0) * 3, v = T[i]; let x = 0, y = 0, z = 0; for (let j = vs[v]; j < vs[v + 1]; j++) { const q = vc[j], g = ((q / 3) | 0) * 3; if (N[f] * N[g] + N[f + 1] * N[g + 1] + N[f + 2] * N[g + 2] < cs) continue; x += N[g] * W[q]; y += N[g + 1] * W[q]; z += N[g + 2] * W[q]; } put(i, x, y, z); }
  } else for (let i = 0; i < T.length; i++) { const v = T[i] * 3; put(i, V[v], V[v + 1], V[v + 2]); }
  return out;
}
export function close(m, o = {}) {
  const T = m.T, H = T.length, N = o.N || vertexN(m, o); let cap = 1024; while (cap < H * 2) cap <<= 1;
  const tab = new Int32Array(cap).fill(-1), I = new Uint32Array(H), src = new Uint32Array(H), qn = (i) => (Math.round(N[i * 3] * 500) * 1000003 + Math.round(N[i * 3 + 1] * 500) * 1009 + Math.round(N[i * 3 + 2] * 500)) | 0, sm = !o.N && (!o.shade || o.shade === "smooth"); let n = 0;
  // 材質の順に並べる
  const F = H / 3, ord = new Uint32Array(F), nm = Math.max(0, ...new Set(m.M)) + 1, ct = new Uint32Array(nm + 1); for (let f = 0; f < F; f++) ct[m.M[f] + 1]++; for (let i = 0; i < nm; i++) ct[i + 1] += ct[i]; const at = ct.slice(0, nm); for (let f = 0; f < F; f++) ord[at[m.M[f]]++] = f;
  for (let g = 0; g < F; g++) for (let c = 0; c < 3; c++) {
    const i = ord[g] * 3 + c, v = T[i], k = m.UV || m.C ? m.K[i] : 0, q = sm ? 0 : qn(i), mt = m.M[ord[g]]; let h = (Math.imul(v, 73856093) ^ Math.imul(k, 19349663) ^ Math.imul(q, 83492791) ^ mt) >>> 0; h = (h ^ (h >>> 13)) & (cap - 1);
    for (;;) { const j = tab[h]; if (j < 0) { tab[h] = n; src[n] = i; I[g * 3 + c] = n++; break; } const s = src[j]; if (T[s] === v && (!(m.UV || m.C) || m.K[s] === k) && (sm || qn(s) === q) && m.M[(s / 3) | 0] === mt) { I[g * 3 + c] = j; break; } h = (h + 1) & (cap - 1); }
  }
  const P = new Float32Array(n * 3), NN = new Float32Array(n * 3), UV = m.UV ? new Float32Array(n * 2) : null, C = m.C ? new Float32Array(n * 3) : null;
  for (let j = 0; j < n; j++) { const i = src[j], v = T[i] * 3, k = m.K[i]; for (let c = 0; c < 3; c++) { P[j * 3 + c] = m.X[v + c]; NN[j * 3 + c] = N[i * 3 + c]; if (C) C[j * 3 + c] = m.C[k * 3 + c]; } if (UV) { UV[j * 2] = m.UV[k * 2]; UV[j * 2 + 1] = m.UV[k * 2 + 1]; } }
  const G = []; for (let i = 0; i < nm; i++) if (ct[i + 1] > ct[i]) G.push([ct[i] * 3, (ct[i + 1] - ct[i]) * 3, i]);
  return { P, N: NN, UV, C, I, G, F: ord, ...(o.sourceMap ? { V: Uint32Array.from({ length: n }, (_, j) => T[src[j]]) } : {}) };
}

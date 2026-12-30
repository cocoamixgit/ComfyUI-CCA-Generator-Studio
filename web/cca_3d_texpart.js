// 3D 編集のテクスチャの画面: 1 枚の絵を、3D の形のつながり・折れ目・色の境目で、パーツ(髪・服・靴など、ひとまとまりに見える所)に分ける
// SPDX-License-Identifier: GPL-3.0-or-later
//  1. 位置が同じ点をつなぎ直して、となり合う面を調べる(絵の上では離れていても、3D でつながっていれば、となり)
//  2. 色の差と折れ目の深さが小さい所から順につなぐ。大きなまとまりほど、つなぐ条件をきびしくする
//  3. 小さなまとまりは、いちばん色の近いとなりへ入れる
const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }, LT = Float32Array.from({ length: 256 }, (_, i) => lin(i));
function lab(r, g, b, o, i) { const R = LT[r], G = LT[g], B = LT[b], f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116), x = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047), y = f(0.2126 * R + 0.7152 * G + 0.0722 * B), z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883); o[i] = 116 * y - 16; o[i + 1] = 500 * (x - y); o[i + 2] = 200 * (y - z); }
const BP = [[0.34, 0.33, 0.33], [0.7, 0.15, 0.15], [0.15, 0.7, 0.15], [0.15, 0.15, 0.7]];

// 面ごとの広さ・色・向き・真ん中
function faceInfo(F, V, D) {
  const { T, U, nt, W, H } = F, A = new Float32Array(nt), C = new Float32Array(nt * 3), N = new Float32Array(nt * 3), M = new Float32Array(nt * 3), q = [0, 0, 0];
  for (let t = 0; t < nt; t++) {
    const a = T[t * 3], b = T[t * 3 + 1], c = T[t * 3 + 2], x1 = V[b * 3] - V[a * 3], y1 = V[b * 3 + 1] - V[a * 3 + 1], z1 = V[b * 3 + 2] - V[a * 3 + 2], x2 = V[c * 3] - V[a * 3], y2 = V[c * 3 + 1] - V[a * 3 + 1], z2 = V[c * 3 + 2] - V[a * 3 + 2], nx = y1 * z2 - z1 * y2, ny = z1 * x2 - x1 * z2, nz = x1 * y2 - y1 * x2, l = Math.hypot(nx, ny, nz);
    A[t] = l / 2; if (l) { N[t * 3] = nx / l; N[t * 3 + 1] = ny / l; N[t * 3 + 2] = nz / l; } for (let k = 0; k < 3; k++) M[t * 3 + k] = (V[a * 3 + k] + V[b * 3 + k] + V[c * 3 + k]) / 3;
    if (F.VC) { const v = (k) => Math.round((F.VC[a * 3 + k] + F.VC[b * 3 + k] + F.VC[c * 3 + k]) / 3); lab(v(0), v(1), v(2), q, 0); C[t * 3] = q[0]; C[t * 3 + 1] = q[1]; C[t * 3 + 2] = q[2]; continue; }
    let s0 = 0, s1 = 0, s2 = 0, n = 0; for (const [i, j, k] of BP) { let x = Math.floor(U[a * 2] * i + U[b * 2] * j + U[c * 2] * k), y = Math.floor(U[a * 2 + 1] * i + U[b * 2 + 1] * j + U[c * 2 + 1] * k); x = ((x % W) + W) % W; y = ((y % H) + H) % H; const p = (y * W + x) * 4; if (D[p + 3] < 20) continue; lab(D[p], D[p + 1], D[p + 2], q, 0); s0 += q[0]; s1 += q[1]; s2 += q[2]; n++; }
    if (n) { C[t * 3] = s0 / n; C[t * 3 + 1] = s1 / n; C[t * 3 + 2] = s2 / n; } else C[t * 3] = 50;
  }
  return { A, C, N, M };
}
// 位置が同じ点を 1 つにまとめた番号
function weld(F, V) {
  let lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9]; for (let i = 0; i < F.nt * 3; i++) for (let k = 0, v = F.T[i] * 3; k < 3; k++) { lo[k] = Math.min(lo[k], V[v + k]); hi[k] = Math.max(hi[k], V[v + k]); }
  const s = 20000 / Math.max(1e-6, hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]), by = new Map(), id = new Int32Array(F.nv).fill(-1); let n = 0;
  for (let i = 0; i < F.nt * 3; i++) { const v = F.T[i]; if (id[v] >= 0) continue; const k = (Math.round((V[v * 3] - lo[0]) * s) * 20011 + Math.round((V[v * 3 + 1] - lo[1]) * s)) * 20011 + Math.round((V[v * 3 + 2] - lo[2]) * s), e = by.get(k); if (e === undefined) { by.set(k, n); id[v] = n++; } else id[v] = e; }
  return { id, n, lo, hi };
}
// 分ける。fine: 0(大きく)〜1(細かく)。only: この面だけを分ける(選んだパーツをもっと細かくするとき)
export function segParts(F, V, D, { fine = 0.5, only = null, max = 40, lab: LB = null, neck: fixHair = null } = {}) {
  const { T, nt } = F, I = faceInfo(F, V, D), wd = weld(F, V), use = (t) => !only || only[t];
  let area = 0; for (let t = 0; t < nt; t++) if (use(t)) area += I.A[t]; area = area || 1;
  // となり合う面の組
  const ed = new Map(), Ea = [], Eb = [], El = []; for (let t = 0; t < nt; t++) if (use(t)) for (let q = 0; q < 3; q++) { const a = wd.id[T[t * 3 + q]], b = wd.id[T[t * 3 + ((q + 1) % 3)]]; if (a === b) continue; const k = a < b ? a * wd.n + b : b * wd.n + a, o = ed.get(k); if (o === undefined) ed.set(k, t); else if (o !== t) { Ea.push(o); Eb.push(t); const i = T[t * 3 + q] * 3, j = T[t * 3 + ((q + 1) % 3)] * 3; El.push(Math.hypot(V[i] - V[j], V[i + 1] - V[j + 1], V[i + 2] - V[j + 2])); } }
  const n = Ea.length, w = new Float32Array(n), cv = new Float32Array(n);
  // 細かいでこぼこに引っぱられないように、向きと色をまわりの面とならす
  const N = Float32Array.from(I.N, (v, i) => v * I.A[(i / 3) | 0]), C = Float32Array.from(I.C), ca = new Float32Array(nt);
  for (let g = 0; g < 5; g++) { const o = N.slice(); for (let i = 0; i < n; i++) { const a = Ea[i] * 3, b = Eb[i] * 3; for (let k = 0; k < 3; k++) { N[a + k] += o[b + k] * 0.5; N[b + k] += o[a + k] * 0.5; } } if (g === 4) for (let t = 0; t < nt; t++) { const l = Math.hypot(N[t * 3], N[t * 3 + 1], N[t * 3 + 2]) || 1; for (let k = 0; k < 3; k++) N[t * 3 + k] /= l; } }
  for (let g = 0; g < 2; g++) { const o = C.slice(); ca.fill(1); for (let i = 0; i < n; i++) { const a = Ea[i], b = Eb[i], d = Math.hypot((o[a * 3] - o[b * 3]) * 0.6, o[a * 3 + 1] - o[b * 3 + 1], o[a * 3 + 2] - o[b * 3 + 2]), q = Math.exp(-d * d / 60); for (let k = 0; k < 3; k++) { C[a * 3 + k] += o[b * 3 + k] * q; C[b * 3 + k] += o[a * 3 + k] * q; } ca[a] += q; ca[b] += q; } for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) C[t * 3 + k] /= ca[t]; }
  for (let i = 0; i < n; i++) {
    const a = Ea[i] * 3, b = Eb[i] * 3, x = Math.hypot((C[a] - C[b]) * 0.55, C[a + 1] - C[b + 1], C[a + 2] - C[b + 2]);
    // へこんだ折れ目(重なった布・髪と服の境目・腕と体の境目など)は、分かれやすくする
    const c = N[a] * N[b] + N[a + 1] * N[b + 1] + N[a + 2] * N[b + 2], s = (I.M[b] - I.M[a]) * (N[a] - N[b]) + (I.M[b + 1] - I.M[a + 1]) * (N[a + 1] - N[b + 1]) + (I.M[b + 2] - I.M[a + 2]) * (N[a + 2] - N[b + 2]); if (s > 0) cv[i] = Math.min(1, (1 - c) * 6); w[i] = x + cv[i] * 9;
  }
  if (LB && fixHair) hairFill(LB, { nt, n, Ea, Eb, w, M: I.M, N, neck: fixHair });
  // 顔の中に島のように残った、小さな「髪」(まゆの間の赤みなど)は、顔に戻す
  if (LB) { const q = new Int32Array(nt); for (let t = 0; t < nt; t++) q[t] = t; const f0 = (i) => { while (q[i] !== i) { q[i] = q[q[i]]; i = q[i]; } return i; }; for (let i = 0; i < n; i++) if (LB[Ea[i]] === LB[Eb[i]]) q[f0(Ea[i])] = f0(Eb[i]); const ar = new Float32Array(nt), al = new Float32Array(nt), fl = new Float32Array(nt); for (let t = 0; t < nt; t++) ar[f0(t)] += I.A[t]; for (let i = 0; i < n; i++) { const a = f0(Ea[i]), b = f0(Eb[i]); if (a === b) continue; for (const [x, y] of [[a, b], [b, a]]) if (LB[x] === 1) { al[x] += El[i]; if (LB[y] === 2) fl[x] += El[i]; } } const bk = new Set(); for (let t = 0; t < nt; t++) if (q[t] === t && LB[t] === 1 && ar[t] < area * 0.004 && al[t] > 0 && fl[t] > al[t] * 0.9) bk.add(t); if (bk.size) { const z = []; for (let t = 0; t < nt; t++) if (bk.has(f0(t))) z.push(t); for (const t of z) LB[t] = 2; } }
  const same = (i) => !LB || LB[Ea[i]] === LB[Eb[i]], od = Uint32Array.from({ length: n }, (_, i) => i).filter(same).sort((p, q) => w[p] - w[q]), p = new Int32Array(nt), sz = new Float32Array(nt), it = new Float32Array(nt), S = Float64Array.from({ length: nt * 3 }, (_, i) => I.C[i] * I.A[(i / 3) | 0]);
  for (let t = 0; t < nt; t++) { p[t] = t; sz[t] = I.A[t] / area; } const fd = (i) => { while (p[i] !== i) { p[i] = p[p[i]]; i = p[i]; } return i; };
  const meanD = (a, b) => { const x = area * sz[a] || 1e-12, y = area * sz[b] || 1e-12; return Math.hypot((S[a * 3] / x - S[b * 3] / y) * 0.5, S[a * 3 + 1] / x - S[b * 3 + 1] / y, S[a * 3 + 2] / x - S[b * 3 + 2] / y); };
  const join = (a, b, v) => { if (sz[a] < sz[b]) [a, b] = [b, a]; p[b] = a; sz[a] += sz[b]; it[a] = Math.max(it[a], it[b], v); for (let k = 0; k < 3; k++) S[a * 3 + k] += S[b * 3 + k]; return a; };
  const K = 0.03 * (1.6 - fine), Q = 17 - 10 * fine;
  for (const i of od) { const a = fd(Ea[i]), b = fd(Eb[i]); if (a === b) continue; const v = w[i]; if (v <= Math.min(it[a] + K / Math.max(sz[a], 1e-6), it[b] + K / Math.max(sz[b], 1e-6)) && (Math.min(sz[a], sz[b]) < 0.0006 || meanD(a, b) < Q)) join(a, b, v); }
  // となりどうしのまとめ: 小さい物・色の近い物から
  const nb = () => { const M = new Map(); for (let i = 0; i < n; i++) { if (!same(i)) continue; const a = fd(Ea[i]), b = fd(Eb[i]); if (a === b) continue; const k = a < b ? a * nt + b : b * nt + a, e = M.get(k); if (e) { e.l += El[i]; e.w += w[i] * El[i]; e.v += cv[i] * El[i]; } else M.set(k, { a, b, l: El[i], w: w[i] * El[i], v: cv[i] * El[i] }); } return [...M.values()]; };
  const small = 0.006 * (1.5 - fine), sm = (a) => small * (LB && LB[a] === 2 ? 0.2 : 1); // 顔の中(目・まゆなど)は、小さくても残す
  for (let g = 0; g < 12; g++) { const L = nb().map((e) => ({ ...e, s: Math.min(sz[e.a], sz[e.b]), d: meanD(e.a, e.b) })), best = new Map(); let ch = 0; for (const e of L) for (const [x, y] of [[e.a, e.b], [e.b, e.a]]) if (sz[x] < sm(x)) { const c = e.d + (e.w / e.l) * 0.5 - Math.log(1 + e.l * 50) * 2, o = best.get(x); if (!o || c < o.c) best.set(x, { y, c }); } for (const [x, { y }] of [...best].sort((u, v) => sz[u[0]] - sz[v[0]])) { const a = fd(x), b = fd(y); if (a !== b && sz[a] < sm(a)) { join(a, b, 0); ch++; } } if (!ch) break; }
  for (;;) { const L = nb().map((e) => ({ ...e, d: Math.hypot(meanD(e.a, e.b) * (0.5 + 0.5 * Math.min(1, e.w / e.l / 6)), (e.v / e.l) * 14) })).sort((x, y) => x.d - y.d), roots = new Set(); for (let t = 0; t < nt; t++) if (use(t)) { const r = fd(t); if (sz[r] >= sm(r)) roots.add(r); } let ch = 0; const lim = Q * 0.62; for (const e of L) { if (e.d > lim && !(roots.size - ch > max && e.d < 40)) break; const a = fd(e.a), b = fd(e.b); if (a === b) continue; if (a !== e.a && b !== e.b && ch) continue; join(a, b, 0); ch++; if (ch > L.length / 6) break; } if (!ch) break; }
  // 部位の取りちがえ: ほとんどを別の部位に囲まれ、境目に色の差も折れ目も無いまとまり(手の近くのスカートなど)は、囲んでいる方へ入れる
  if (LB) for (let g = 0; g < 3; g++) { const M = new Map(), pe = new Float32Array(nt); let ch = 0; for (let i = 0; i < n; i++) { const a = fd(Ea[i]), b = fd(Eb[i]); if (a === b) continue; pe[a] += El[i]; pe[b] += El[i]; if (LB[a] === LB[b] || LB[a] < 3 || LB[b] < 3) continue; const k = a < b ? a * nt + b : b * nt + a, e = M.get(k); if (e) { e.l += El[i]; e.v += cv[i] * El[i]; } else M.set(k, { a, b, l: El[i], v: cv[i] * El[i] }); } for (const e of M.values()) { let { a, b } = e; if (fd(a) !== a || fd(b) !== b) continue; if (sz[a] > sz[b]) [a, b] = [b, a]; if (LB[a] >= 6 && LB[a] <= 7 && (LB[b] === 3 || LB[b] >= 8) && e.l > pe[a] * 0.55 && e.v / e.l < 0.3 && meanD(a, b) < 9) { join(b, a, 0); ch++; } } if (!ch) break; }
  // 顔の中の小さな色むら(まゆの間の赤みなど)は、まわりを 1 つのパーツに囲まれていて、色も近ければ、そのパーツに入れる
  if (LB) for (let g = 0; g < 2; g++) { const B = new Map(); for (let i = 0; i < n; i++) { const a = fd(Ea[i]), b = fd(Eb[i]); if (a === b) continue; for (const [x, y] of [[a, b], [b, a]]) { if (LB[x] !== 2 || sz[x] > 0.004) continue; let m = B.get(x); if (!m) B.set(x, (m = new Map())); m.set(y, (m.get(y) || 0) + El[i]); } } for (const [x, m] of B) { const L = [...m].sort((p, q) => q[1] - p[1]), T0 = L.reduce((s, q) => s + q[1], 0), y = L[0][0]; if (fd(x) !== x || fd(y) !== y || LB[y] !== 2 || L[0][1] < T0 * 0.6 || meanD(x, y) > 26) continue; join(y, x, 0); } }
  // どことも つながっていない小さな物は、いちばん近い所の、色の近いパーツへ
  const inf = () => { const R = new Map(); for (let t = 0; t < nt; t++) if (use(t)) { const r = fd(t); let e = R.get(r); if (!e) R.set(r, (e = { r, f: [], a: 0, m: [0, 0, 0], n: [0, 0, 0], c: [0, 0, 0], lo: [9e9, 9e9, 9e9], hi: [-9e9, -9e9, -9e9] })); const a = I.A[t]; e.f.push(t); e.a += a; for (let k = 0; k < 3; k++) { e.m[k] += I.M[t * 3 + k] * a; e.n[k] += I.N[t * 3 + k] * a; e.c[k] += I.C[t * 3 + k] * a; e.lo[k] = Math.min(e.lo[k], I.M[t * 3 + k]); e.hi[k] = Math.max(e.hi[k], I.M[t * 3 + k]); } } for (const e of R.values()) for (const k of ["m", "c"]) e[k] = e[k].map((x) => x / (e.a || 1)); return [...R.values()].sort((x, y) => y.a - x.a); };
  const L = inf(), keep = L.filter((e, i) => i < max && e.a > area * sm(e.r) * 0.35), rest = L.filter((e) => !keep.includes(e)), H = Math.max(...[0, 1, 2].map((k) => wd.hi[k] - wd.lo[k])) || 1;
  if (keep.length) for (const e of rest) { let b = null, bd = 1e9; for (const o of keep) { const other = LB && LB[o.r] !== LB[e.r] ? 60 : 0; const g = Math.hypot(...[0, 1, 2].map((k) => Math.max(0, o.lo[k] - e.m[k], e.m[k] - o.hi[k]))) / H, d = other + g * 200 + Math.hypot((o.c[0] - e.c[0]) * 0.5, o.c[1] - e.c[1], o.c[2] - e.c[2]); if (d < bd) { bd = d; b = o; } } if (b) join(fd(b.r), fd(e.r), 0); }
  // 髪と同じ色で、髪にくっついている物(お団子など)は、髪にする
  const out = inf().map((e) => ({ ...e, lab: LB ? LB[e.r] : 0 })), hr = out.filter((e) => e.lab === 1); if (hr.length) { const W = hr.reduce((s, e) => s + e.a, 0) || 1, hc = [0, 1, 2].map((k) => hr.reduce((s, e) => s + e.c[k] * e.a, 0) / W), tl = new Map(), th = new Map(); for (let i = 0; i < n; i++) { const a = fd(Ea[i]), b = fd(Eb[i]); if (a === b) continue; for (const [x, y] of [[a, b], [b, a]]) { tl.set(x, (tl.get(x) || 0) + El[i]); if (LB[y] === 1) th.set(x, (th.get(x) || 0) + El[i]); } } for (const e of out) if (e.lab === 2 && Math.hypot((e.c[0] - hc[0]) * 0.5, e.c[1] - hc[1], e.c[2] - hc[2]) < 16 && (th.get(e.r) || 0) > (tl.get(e.r) || 0) * 0.6) e.lab = 1; }
  return { list: out, box: [wd.lo, wd.hi] };
}
// 背中に下ろした髪の、取りこぼし: 首より下・後ろ側の胴と腕の面を、髪と体のどちらから(色の段差や折れ目をこえずに)たどり着けるかで決め直す
function hairFill(LB, { nt, n, Ea, Eb, w, M, N, neck }) {
  let y0 = 1e9, x0 = 1e9, x1 = -1e9, nh = 0; for (let t = 0; t < nt; t++) if (LB[t] === 1 && M[t * 3 + 2] < neck[2] && M[t * 3 + 1] < neck[1]) { y0 = Math.min(y0, M[t * 3 + 1]); x0 = Math.min(x0, M[t * 3]); x1 = Math.max(x1, M[t * 3]); nh++; } if (nh < 30) return;
  const un = new Uint8Array(nt), st = new Int32Array(nt + 1); let k = 0; for (let t = 0; t < nt; t++) if (LB[t] >= 3 && LB[t] <= 5 && M[t * 3 + 1] > y0 && M[t * 3 + 1] < neck[1] && M[t * 3] > x0 && M[t * 3] < x1 && M[t * 3 + 2] < neck[2] && N[t * 3 + 2] < 0.1) { un[t] = 1; k++; } if (!k) return;
  for (let i = 0; i < n; i++) { st[Ea[i] + 1]++; st[Eb[i] + 1]++; } for (let t = 0; t < nt; t++) st[t + 1] += st[t]; const at = st.slice(), ls = new Int32Array(n * 2); for (let i = 0; i < n; i++) { ls[at[Ea[i]]++] = i; ls[at[Eb[i]]++] = i; }
  const BN = 256, bk = Array.from({ length: BN }, () => []), push = (t, l, c) => { for (let q = st[t]; q < st[t + 1]; q++) { const i = ls[q], e = Ea[i] === t ? Eb[i] : Ea[i]; if (un[e]) { const v = Math.max(c, Math.min(BN - 1, Math.floor(w[i] * 8))); bk[v].push([e, l]); } } };
  for (let t = 0; t < nt; t++) if (!un[t]) push(t, LB[t] === 1 ? 1 : 0, 0);
  for (let c = 0; c < BN; c++) for (let i = 0; i < bk[c].length; i++) { const [t, l] = bk[c][i]; if (!un[t]) continue; un[t] = 0; if (l === 1) LB[t] = 1; push(t, l, c); }
}
// 色の呼び名
export function colorName([l, a, b]) {
  const c = Math.hypot(a, b), h = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360; if (l < 18) return "黒"; if (c < 7) return l > 82 ? "白" : l > 45 ? "灰色" : "濃い灰色";
  if (h > 25 && h < 80 && l > 72 && c < 32) return "肌色"; if (h > 40 && h < 95 && l < 52) return "茶色"; if (h < 22 || h >= 338) return l > 62 ? "ピンク" : "赤"; if (h < 45) return l > 68 ? "ピンク" : "赤"; if (h < 72) return "オレンジ"; if (h < 105) return c < 30 && l > 80 ? "クリーム色" : "黄色"; if (h < 165) return "緑"; if (h < 215) return "青緑"; if (h < 285) return l > 70 ? "水色" : "青"; return l > 72 && c < 30 ? "うす紫" : "紫";
}
// 体のどのあたりか(高さ・左右・前後)
export function placeName(e, [lo, hi]) {
  const f = (k) => (e.m[k] - lo[k]) / (hi[k] - lo[k] || 1), y = f(1), x = f(0), z = f(2), tall = (e.hi[1] - e.lo[1]) / (hi[1] - lo[1] || 1);
  return [tall > 0.75 ? "全体" : y > 0.8 ? "いちばん上" : y > 0.6 ? "上" : y > 0.36 ? "まん中" : y > 0.14 ? "下" : "いちばん下", x > 0.62 ? "左" : x < 0.38 ? "右" : "", z > 0.64 ? "前" : z < 0.36 ? "後ろ" : ""].filter(Boolean);
}
// 体の部位: 0 わからない・1 髪・2 顔/頭・3 胴・4 左腕・5 右腕・6 左手・7 右手・8 左脚・9 右脚・10 左足・11 右足
export const LABS = ["", "髪", "顔・頭", "胴", "左腕", "右腕", "左手", "右手", "左脚", "右脚", "左足", "右足"];
// J = 関節の位置(正面 +Z)、P = 点の位置(同じ向き)、hair = 髪の面(1/0)か null
export function bodyLabs(P, T, J, hair, H) {
  const nt = T.length / 3, out = new Uint8Array(nt), S = [], add = (l, a, b, r, far = 9) => { if (a && b) S.push([l, a, b, r * H, far * H]); }, mid = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  add(2, mid(J.neck, J.head || J.neck, 0.5), J.top || [J.neck[0], J.neck[1] + 0.16 * H, J.neck[2]], 0.075); add(3, J.hips, mid(J.neck, J.hips, 0.12), 0.085);
  for (const [k, o] of [["L", 0], ["R", 1]]) { const hd = J["hand" + k], ft = J["foot" + k]; add(4 + o, J["arm" + k], J["fore" + k], 0.032, 0.09); add(4 + o, J["fore" + k], hd, 0.028, 0.09); add(6 + o, hd && mid(hd, J["tip" + k] || hd, 0.15), J["tip" + k], 0.022, 0.07); add(8 + o, J["thigh" + k], J["shin" + k], 0.05, 0.085); add(8 + o, J["shin" + k], ft, 0.035, 0.08); add(10 + o, ft && [ft[0], ft[1] * 0.6 + (J["toe" + k] || ft)[1] * 0.4, ft[2]], J["toe" + k], 0.03, 0.12); }
  for (let t = 0; t < nt; t++) {
    if (hair?.[t]) { out[t] = 1; continue; } const p = [0, 1, 2].map((c) => (P[T[t * 3] * 3 + c] + P[T[t * 3 + 1] * 3 + c] + P[T[t * 3 + 2] * 3 + c]) / 3); let b = 3, bd = 1e9;
    for (const [l, a, e, r, far] of S) { const u = [e[0] - a[0], e[1] - a[1], e[2] - a[2]], L = u[0] * u[0] + u[1] * u[1] + u[2] * u[2] || 1e-12, k = Math.max(0, Math.min(1, ((p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1] + (p[2] - a[2]) * u[2]) / L)), q = Math.hypot(p[0] - a[0] - u[0] * k, p[1] - a[1] - u[1] * k, p[2] - a[2] - u[2] * k); if (l !== 2 && l !== 3 && q > far) continue; const d = q - r; if (d < bd) { bd = d; b = l; } }
    out[t] = b;
  }
  if (J.hips) { const B = 80, y0 = Math.min(J.footL?.[1] ?? 1e9, J.footR?.[1] ?? 1e9), y1 = J.hips[1], bin = new Uint8Array(B), at = (y) => Math.floor(((y1 - y) / (y1 - y0 || 1)) * B); for (let t = 0; t < nt; t++) for (let e = 0; e < 3; e++) { const a = T[t * 3 + e] * 3, b = T[t * 3 + ((e + 1) % 3)] * 3; if ((P[a] - J.hips[0]) * (P[b] - J.hips[0]) > 0) continue; const i = T[t * 3] * 3, j = T[t * 3 + 1] * 3, m = T[t * 3 + 2] * 3, ux = P[j] - P[i], uy = P[j + 1] - P[i + 1], uz = P[j + 2] - P[i + 2], vx = P[m] - P[i], vy = P[m + 1] - P[i + 1], vz = P[m + 2] - P[i + 2]; if (P[i + 2] < J.hips[2] || ux * vy - uy * vx < Math.abs(uy * vz - uz * vy)) continue; /* スカートの前の面だけを見る(内ももどうしが触れている所・後ろに垂れた布は数えない) */ const k = at((P[a + 1] + P[b + 1]) / 2); if (k >= 0 && k < B) bin[k] = 1; } let k = 0; while (k < B && (bin[k] || bin[k + 1])) k++; const hem = y1 - ((y1 - y0) * k) / B; if (hem < y1 - 0.02 * H) for (let t = 0; t < nt; t++) if ((out[t] === 8 || out[t] === 9) && (P[T[t * 3] * 3 + 1] + P[T[t * 3 + 1] * 3 + 1] + P[T[t * 3 + 2] * 3 + 1]) / 3 > hem) out[t] = 3; }
  return out;
}
// Lab → 画面の色
export function labRGB([l, a, b]) {
  const y = (l + 16) / 116, f = (t) => (t > 0.2069 ? t ** 3 : (t - 16 / 116) / 7.787), X = f(a / 500 + y) * 0.95047, Y = f(y), Z = f(y - b / 200) * 1.08883, g = (v) => Math.round(255 * Math.max(0, Math.min(1, v <= 0.0031308 ? v * 12.92 : 1.055 * Math.max(0, v) ** (1 / 2.4) - 0.055)));
  return [g(3.2406 * X - 1.5372 * Y - 0.4986 * Z), g(-0.9689 * X + 1.8758 * Y + 0.0415 * Z), g(0.0557 * X - 0.204 * Y + 1.057 * Z)];
}
// 絵の画素 → 面の番号(+1)の表。すき間へも少しはみ出させる
export function faceMap(F, w, h) {
  const M = new Int32Array(w * h), { T, U, nt } = F, sx = w / F.W, sy = h / F.H;
  for (let t = 0; t < nt; t++) {
    const a = T[t * 3] * 2, b = T[t * 3 + 1] * 2, c = T[t * 3 + 2] * 2, ax = U[a] * sx, ay = U[a + 1] * sy, bx = U[b] * sx, by = U[b + 1] * sy, cx = U[c] * sx, cy = U[c + 1] * sy, ar = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    const mx = Math.floor((ax + bx + cx) / 3), my = Math.floor((ay + by + cy) / 3); if (mx >= 0 && my >= 0 && mx < w && my < h && !M[my * w + mx]) M[my * w + mx] = t + 1; if (Math.abs(ar) < 1e-9) continue;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx, cx))), y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const px = x + 0.5 - ax, py = y + 0.5 - ay, u = (px * (cy - ay) - (cx - ax) * py) / ar, v = ((bx - ax) * py - px * (by - ay)) / ar; if (u >= -1e-4 && v >= -1e-4 && u + v <= 1.0001) M[y * w + x] = t + 1; }
  }
  for (let g = 0; g < 2; g++) { const o = M.slice(); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (!o[i]) M[i] = (x && o[i - 1]) || (x < w - 1 && o[i + 1]) || (y && o[i - w]) || (y < h - 1 && o[i + w]) || 0; } }
  return M;
}

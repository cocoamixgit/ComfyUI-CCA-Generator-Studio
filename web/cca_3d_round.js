// 人物の体の肌の、角ばった所を丸くする。cca_3d_doll.js が、標準の人を読み込んだときに 1 回だけ呼びます。
// 辺の両端の面の向きから、辺の真ん中が本当はどれだけふくらむかを求め(PN 三角形と同じ考え方)、ふくらみの大きい辺だけに点を足して割る。
// 元の点の番号と位置は変えない(足した点は後ろに付く)。となりの形とつながっているふちは、すき間ができないように、まっすぐのまま割らない。

const ATTR4 = ["skinIndex", "skinWeight"];

// 1 つの形の、点の並びを配列で読む
const read = (a) => { if (!a) return null; const n = a.itemSize, o = new Float32Array(a.count * n); for (let i = 0; i < a.count; i++) for (let c = 0; c < n; c++) o[i * n + c] = a.getComponent(i, c); return o; };

/**
 * meshes: まとめて丸くする形(肌と、肌にぴったり付く服)。同じ位置の点は、形をまたいで同じ点とみなす
 * eps: これより小さいふくらみの辺は、割らない(m)
 */
export function roundSkin(THREE, meshes, { eps = 0.00035, pass = 2 } = {}) {
  const G = meshes.map((m) => {
    const g = m.geometry, A = {}; for (const k of Object.keys(g.attributes)) A[k] = { n: g.attributes[k].itemSize, v: read(g.attributes[k]), nz: g.attributes[k].normalized, T: g.attributes[k].array.constructor };
    const M = {}; for (const k of Object.keys(g.morphAttributes || {})) M[k] = g.morphAttributes[k].map((a) => ({ n: a.itemSize, v: read(a), name: a.name }));
    let I = g.index ? Array.from(g.index.array) : Array.from({ length: g.attributes.position.count }, (_, i) => i);
    // 材質の組(輪郭線など)が、同じ範囲を何度も使っていることがある。範囲ごとに 1 回だけ割る
    const R = []; for (const q of g.groups || []) if (!R.some((r) => r.s === q.start && r.c === q.count)) R.push({ s: q.start, c: Math.min(q.count, I.length - q.start) });
    if (!R.length) R.push({ s: 0, c: I.length });
    return { m, g, A, M, I: R.map((r) => I.slice(r.s, r.s + r.c)), R, n: g.attributes.position.count, add: [] };
  });
  let made = 0;
  for (let it = 0; it < pass; it++) {
    // 同じ位置の点をまとめ、面の向きの平均を求める
    const id = new Map(), N = [], own = G.map((q) => new Int32Array(q.n));
    G.forEach((q, gi) => { const P = q.A.position.v; for (let i = 0; i < q.n; i++) { const k = `${Math.round(P[i * 3] * 2e4)},${Math.round(P[i * 3 + 1] * 2e4)},${Math.round(P[i * 3 + 2] * 2e4)}`; let w = id.get(k); if (w == null) { w = N.length / 3; id.set(k, w); N.push(0, 0, 0); } own[gi][i] = w; } });
    const edge = new Map(), ek = (a, b) => (a < b ? a * 1e6 + b : b * 1e6 + a), layer = (q) => (q.m.userData.roundOver ? 1 : 0);
    G.forEach((q, gi) => { const P = q.A.position.v, W = own[gi]; for (const I of q.I) for (let t = 0; t + 2 < I.length; t += 3) {
      const [a, b, c] = [I[t], I[t + 1], I[t + 2]], ax = P[b * 3] - P[a * 3], ay = P[b * 3 + 1] - P[a * 3 + 1], az = P[b * 3 + 2] - P[a * 3 + 2], bx = P[c * 3] - P[a * 3], by = P[c * 3 + 1] - P[a * 3 + 1], bz = P[c * 3 + 2] - P[a * 3 + 2], n = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
      const L = Math.hypot(...n); if (L < 1e-14) continue; for (const x of [a, b, c]) for (let k = 0; k < 3; k++) N[W[x] * 3 + k] += n[k];
      for (const [x, y] of [[a, b], [b, c], [c, a]]) { const e = ek(W[x], W[y]) + layer(q) * 1e13; let z = edge.get(e); if (!z) edge.set(e, (z = [])); z.push([n[0] / L, n[1] / L, n[2] / L]); } } });
    const rim = new Set(); for (const [e, z] of edge) if (z.length === 1) { const k = e % 1e13; rim.add(Math.floor(k / 1e6)); rim.add(k % 1e6); } // 口・目などの穴のふちの点
    for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; }
    // 辺の真ん中の、ふくらみ(まっすぐの真ん中からのずれ)。割らない辺は null
    const bulge = (q, gi, a, b) => {
      const W = own[gi], z = edge.get(ek(W[a], W[b]) + layer(q) * 1e13); if (!z || z.length !== 2) return null; // ふち・3 枚以上の面が集まる辺
      if (z[0][0] * z[1][0] + z[0][1] * z[1][1] + z[0][2] * z[1][2] < 0.35) return null; // 折り目(まぶた・唇のふちなど)は、そのまま
      if (rim.has(W[a]) || rim.has(W[b])) return null; // 穴のふちにつながる辺も、そのまま(唇・まぶたの形を変えない)
      const P = q.A.position.v;
      const u = W[a] * 3, v = W[b] * 3, d = [0, 1, 2].map((k) => P[b * 3 + k] - P[a * 3 + k]), wa = d[0] * N[u] + d[1] * N[u + 1] + d[2] * N[u + 2], wb = -(d[0] * N[v] + d[1] * N[v + 1] + d[2] * N[v + 2]);
      const o = [0, 1, 2].map((k) => -(wa * N[u + k] + wb * N[v + k]) / 8), l = Math.hypot(...o), L = Math.hypot(...d);
      if (l < eps) return null; const f = Math.min(1, (L * 0.12) / l); return o.map((x) => x * f);
    };
    let any = 0;
    G.forEach((q, gi) => {
      const mid = new Map(), P = q.A.position.v; q.add = [];
      const at = (a, b) => { const k = a < b ? a * 1e6 + b : b * 1e6 + a; let r = mid.get(k); if (r === undefined) { const o = bulge(q, gi, a, b); r = o ? q.n + q.add.length : null; if (o) q.add.push([a, b, o]); mid.set(k, r); } return r; };
      q.I = q.I.map((I) => { const O = [];
        for (let t = 0; t + 2 < I.length; t += 3) { const v = [I[t], I[t + 1], I[t + 2]], e = [at(v[0], v[1]), at(v[1], v[2]), at(v[2], v[0])], c = e.filter((x) => x != null).length;
          if (!c) O.push(...v);
          else if (c === 3) O.push(v[0], e[0], e[2], e[0], v[1], e[1], e[2], e[1], v[2], e[0], e[1], e[2]);
          else if (c === 1) { const k = e.findIndex((x) => x != null), A = v[k], B = v[(k + 1) % 3], C = v[(k + 2) % 3]; O.push(A, e[k], C, e[k], B, C); }
          else { const k = e.findIndex((x) => x == null), A = v[k], B = v[(k + 1) % 3], C = v[(k + 2) % 3], m1 = e[(k + 1) % 3], m2 = e[(k + 2) % 3]; // A-B は割らない。B-C の真ん中が m1、C-A の真ん中が m2
            O.push(m2, m1, C); const l1 = Math.hypot(...[0, 1, 2].map((x) => P[A * 3 + x] - P[C * 3 + x])), l2 = Math.hypot(...[0, 1, 2].map((x) => P[B * 3 + x] - P[C * 3 + x])); if (l1 < l2) O.push(A, B, m1, A, m1, m2); else O.push(A, B, m2, B, m1, m2); } }
        return O; });
      const nn = q.add.length; if (!nn) return; any += nn; made += nn;
      const grow = (x, n, f) => { const o = new Float32Array((q.n + nn) * n); o.set(x.v); q.add.forEach(([a, b, of], i) => f(o, (q.n + i) * n, a * n, b * n, of)); x.v = o; }, avg = (n) => (o, k, a, b) => { for (let c = 0; c < n; c++) o[k + c] = (o[a + c] + o[b + c]) / 2; };
      const SI = q.A.skinIndex, SW = q.A.skinWeight;
      if (SI && SW) { // 骨の重み: 両端を足して、大きい順に 4 つ
        const oi = new Float32Array((q.n + nn) * 4), ow = new Float32Array((q.n + nn) * 4); oi.set(SI.v); ow.set(SW.v); const k = SW.nz ? 1 : 1;
        q.add.forEach(([a, b], i) => { const w = new Map(); for (const x of [a, b]) for (let c = 0; c < 4; c++) { const g = ow[x * 4 + c]; if (g > 0) w.set(oi[x * 4 + c], (w.get(oi[x * 4 + c]) || 0) + g / 2); } const s = [...w].sort((x, y) => y[1] - x[1]).slice(0, 4), t = s.reduce((x, y) => x + y[1], 0) || 1; s.forEach(([bi, g], c) => { oi[(q.n + i) * 4 + c] = bi; ow[(q.n + i) * 4 + c] = (g / t) * k; }); });
        SI.v = oi; SW.v = ow; }
      for (const k of Object.keys(q.A)) { if (ATTR4.includes(k)) continue; const x = q.A[k];
        grow(x, x.n, k === "position" ? (o, i, a, b, of) => { for (let c = 0; c < 3; c++) o[i + c] = (o[a + c] + o[b + c]) / 2 + of[c]; } : k === "normal" ? (o, i, a, b) => { const v = [0, 1, 2].map((c) => o[a + c] + o[b + c]), l = Math.hypot(...v) || 1; for (let c = 0; c < 3; c++) o[i + c] = v[c] / l; } : avg(x.n)); }
      for (const k of Object.keys(q.M)) for (const x of q.M[k]) grow(x, x.n, avg(x.n));
      q.n += nn;
    });
    if (!any) break;
  }
  if (!made) return 0;
  for (const q of G) {
    const g = q.g, n0 = g.attributes.position.count; if (q.n === n0) continue;
    const g2 = new THREE.BufferGeometry(); g2.name = g.name; g2.userData = g.userData; g2.morphTargetsRelative = g.morphTargetsRelative;
    for (const [k, x] of Object.entries(q.A)) { const T = k === "skinIndex" ? Uint16Array : Float32Array; g2.setAttribute(k, new THREE.BufferAttribute(T === Float32Array ? x.v : T.from(x.v), x.n)); }
    for (const [k, L] of Object.entries(q.M)) g2.morphAttributes[k] = L.map((x) => { const a = new THREE.BufferAttribute(x.v, x.n); a.name = x.name; return a; });
    const flat = q.I.flat(), st = []; let s = 0; for (const I of q.I) { st.push(s); s += I.length; } g2.setIndex(new THREE.BufferAttribute(q.n > 65535 ? new Uint32Array(flat) : new Uint16Array(flat), 1));
    for (const c of g.groups || []) { const r = q.R.findIndex((x) => x.s === c.start); g2.addGroup(st[r], q.I[r].length, c.materialIndex); }
    q.m.geometry = g2; g.dispose();
  }
  return made;
}

/**
 * 顔のほおからあごの面を張り直して、境目の段(輪郭の折れ)をなくす。まわりの動かさない所へ、いちばん曲がりの少ない面でつなぎ(曲がりの 2 乗の合計を最小にする)、
 * やせる分は下あごの側を外へ丸く出して戻す。口・目などの穴のふちと、真ん中(鼻・口・あご先)は動かさない
 */
export function fairJaw(mesh, { out = 0.006, side = 0 } = {}) {
  const g = mesh.geometry, A = g.attributes.position, I = g.index; if (!I) return null;
  const id = new Map(), own = new Int32Array(A.count), P = [];
  for (let i = 0; i < A.count; i++) { const p = [A.getX(i), A.getY(i), A.getZ(i)], k = p.map((x) => Math.round(x * 2e4)).join(); let w = id.get(k); if (w == null) { w = P.length; id.set(k, w); P.push(p); } own[i] = w; }
  const nb = P.map(() => new Set()), ec = new Map(), n = g.groups?.length ? Math.min(I.count, g.groups[0].count) : I.count;
  for (let t = 0; t + 2 < n; t += 3) { const v = [0, 1, 2].map((k) => own[I.getX(t + k)]); for (const [a, b] of [[v[0], v[1]], [v[1], v[2]], [v[2], v[0]]]) { if (a === b) continue; nb[a].add(b); nb[b].add(a); const k = Math.min(a, b) * 1e6 + Math.max(a, b); ec.set(k, (ec.get(k) || 0) + 1); } }
  const rim = new Set(); for (const [k, c] of ec) if (c === 1) { rim.add(Math.floor(k / 1e6)); rim.add(k % 1e6); }
  const B = [...rim].map((i) => P[i]); let y0 = Infinity, y1 = -Infinity; for (const p of P) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  const H = y1 - y0, ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, S = H / 0.232;
  const N = P.length, w = P.map((p) => { let d = Infinity; for (const q of B) d = Math.min(d, (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2); return ss(0.004 * S, 0.014 * S, Math.sqrt(d)) * (1 - ss(0.42, 0.62, (p[1] - y0) / H)) * ss(0.004 * S, 0.02 * S, Math.abs(p[0] - side)); });
  const K = nb.map((s, i) => { const js = [...s], q = js.map((j) => 1 / Math.max(1e-4, Math.hypot(P[j][0] - P[i][0], P[j][1] - P[i][1], P[j][2] - P[i][2]))), t = q.reduce((a, b) => a + b, 0) || 1; return [js, q.map((x) => x / t)]; });
  const lap = (x) => { const o = new Float64Array(N); for (let i = 0; i < N; i++) { const [js, q] = K[i]; if (!js.length) continue; let v = x[i]; for (let k = 0; k < js.length; k++) v -= q[k] * x[js[k]]; o[i] = v; } return o; };
  const lapT = (x) => { const o = new Float64Array(N); for (let i = 0; i < N; i++) { const [js, q] = K[i]; if (!js.length) continue; o[i] += x[i]; for (let k = 0; k < js.length; k++) o[js[k]] -= q[k] * x[i]; } return o; };
  const D = w.map((v) => (1 - v) * 1e3 + 5e-4), dg = D.map((v) => v + 1); K.forEach(([js, q]) => js.forEach((j, k) => { dg[j] += q[k] * q[k]; }));
  const mulA = (x) => { const o = lapT(lap(x)); for (let i = 0; i < N; i++) o[i] += D[i] * x[i]; return o; }, dot = (a, b) => { let v = 0; for (let i = 0; i < N; i++) v += a[i] * b[i]; return v; };
  const X = P.map((p) => [...p]);
  for (let c = 0; c < 3; c++) { // 共役勾配法: 今の形から始めて、動いた分だけを解く
    const x0 = Float64Array.from(P, (p) => p[c]), r = lapT(lap(x0)).map((v) => -v), d = new Float64Array(N), z = r.map((v, i) => v / dg[i]), p = Float64Array.from(z); let rz = dot(r, z); const e0 = rz * 1e-10;
    for (let it = 0; it < 1500 && rz > e0; it++) { const Ap = mulA(p), a = rz / dot(p, Ap); for (let i = 0; i < N; i++) { d[i] += a * p[i]; r[i] -= a * Ap[i]; z[i] = r[i] / dg[i]; } const r2 = dot(r, z), b = r2 / rz; rz = r2; for (let i = 0; i < N; i++) p[i] = z[i] + b * p[i]; }
    for (let i = 0; i < N; i++) X[i][c] = x0[i] + d[i];
  }
  let zm = 0; for (const p of P) zm += p[2] / N;
  X.forEach((q, i) => { const p = P[i], k = w[i] * out * S * Math.exp(-((((p[1] - y0) / H - 0.16) / 0.13) ** 2)); if (k < 1e-7) return; const v = [p[0] - side, -0.3 * Math.abs(p[0] - side), p[2] - zm], l = Math.hypot(...v) || 1; for (let c = 0; c < 3; c++) q[c] += (v[c] / l) * k; });
  for (let i = 0; i < A.count; i++) if (w[own[i]] >= 1e-4) A.setXYZ(i, ...X[own[i]]);
  A.needsUpdate = true;
}

/** 服の襟ぐりのふち(いちばん上にある輪)のがたつきをならす。ふちの近くの布も、少しだけ一緒に動かす */
export function fairRim(mesh, { times = 30, reach = 0.02 } = {}) {
  const g = mesh.geometry, A = g.attributes.position, I = g.index; if (!I) return;
  const id = new Map(), own = new Int32Array(A.count), P = [];
  for (let i = 0; i < A.count; i++) { const p = [A.getX(i), A.getY(i), A.getZ(i)], k = p.map((x) => Math.round(x * 1e4)).join(); let w = id.get(k); if (w == null) { w = P.length; id.set(k, w); P.push(p); } own[i] = w; }
  const ec = new Map(); for (let t = 0; t + 2 < I.count; t += 3) for (let e = 0; e < 3; e++) { const a = own[I.getX(t + e)], b = own[I.getX(t + ((e + 1) % 3))]; if (a === b) continue; const k = Math.min(a, b) * 1e6 + Math.max(a, b); ec.set(k, (ec.get(k) || 0) + 1); }
  const nx = new Map(), put = (a, b) => (nx.get(a) || nx.set(a, []).get(a)).push(b); for (const [k, c] of ec) if (c === 1) { const a = Math.floor(k / 1e6), b = k % 1e6; put(a, b); put(b, a); }
  let best = null; const seen = new Set(); for (const s of nx.keys()) { if (seen.has(s)) continue; const L = [s]; seen.add(s); for (let q = 0; q < L.length; q++) for (const y of nx.get(L[q])) if (!seen.has(y)) { seen.add(y); L.push(y); } if (L.length < 12) continue; const y = L.reduce((a, i) => a + P[i][1], 0) / L.length; if (!best || y > best.y) best = { L, y }; }
  if (!best) return; const R = best.L, X = new Map(R.map((i) => [i, [...P[i]]]));
  for (let r = 0; r < times; r++) for (const s of [0.5, -0.52]) { const N = new Map(); for (const i of R) { const n = nx.get(i), p = X.get(i); N.set(i, n.length === 2 ? p.map((v, c) => v + ((X.get(n[0])[c] + X.get(n[1])[c]) / 2 - v) * s) : p); } for (const [i, p] of N) X.set(i, p); }
  const D = R.map((i) => [P[i], X.get(i).map((v, c) => v - P[i][c])]);
  for (let i = 0; i < A.count; i++) { const p = P[own[i]], q = X.get(own[i]); if (q) { A.setXYZ(i, ...q); continue; } let w = 0, d = [0, 0, 0], m = 0; for (const [b, e] of D) { const l = Math.hypot(p[0] - b[0], p[1] - b[1], p[2] - b[2]); if (l >= reach) continue; const f = (1 - l / reach) ** 2; w += f; m = Math.max(m, f); for (let c = 0; c < 3; c++) d[c] += e[c] * f; } if (w > 0) A.setXYZ(i, ...p.map((v, c) => v + (d[c] / w) * m)); }
  A.needsUpdate = true;
}

/**
 * 腰の後ろ(お尻から太ももの付け根)の線のがたつきを、大きさを変えずにならす。面の向きの方へだけ動かすので、点の並びは寄らない。
 * skins: 肌の形、overs: 肌にぴったり付く服(肌と同じだけ動かす)、hy・ty: 腰と太ももの付け根の高さ
 */
export function fairHip(THREE, skins, overs, hy, ty, { times = 16 } = {}) {
  const id = new Map(), P = [], own = skins.map((m) => { const A = m.geometry.attributes.position, o = new Int32Array(A.count); for (let i = 0; i < A.count; i++) { const p = [A.getX(i), A.getY(i), A.getZ(i)], k = p.map((x) => Math.round(x * 2e4)).join(); let w = id.get(k); if (w == null) { w = P.length; id.set(k, w); P.push(p); } o[i] = w; } return o; });
  const nb = P.map(() => new Set()), N = P.map(() => [0, 0, 0]), done = new Set(), ec = new Map();
  skins.forEach((m, mi) => { const g = m.geometry, I = g.index, W = own[mi]; if (!I) return;
    for (let t = 0; t + 2 < I.count; t += 3) { const v = [W[I.getX(t)], W[I.getX(t + 1)], W[I.getX(t + 2)]], tk = [...v].sort((a, b) => a - b).join(); if (done.has(tk)) continue; done.add(tk); // 輪郭線の組で同じ面が 2 回入っているときは、1 回だけ
      const [a, b, c] = v.map((x) => P[x]), e = [0, 1, 2].map((k) => b[k] - a[k]), f = [0, 1, 2].map((k) => c[k] - a[k]), n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
      for (const x of v) for (let k = 0; k < 3; k++) N[x][k] += n[k]; for (const [x, y] of [[v[0], v[1]], [v[1], v[2]], [v[2], v[0]]]) { if (x === y) continue; nb[x].add(y); nb[y].add(x); const k = Math.min(x, y) * 1e6 + Math.max(x, y); ec.set(k, (ec.get(k) || 0) + 1); } } });
  for (const n of N) { const l = Math.hypot(...n) || 1; for (let k = 0; k < 3; k++) n[k] /= l; }
  const L = hy - ty || 0.04, ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const w = P.map((p) => ss(ty - L * 3.2, ty - L * 1.6, p[1]) * (1 - ss(hy + L * 1.5, hy + L * 3, p[1])) * (1 - ss(-L * 0.2, L * 0.8, p[2])) * ss(L * 0.12, L * 0.5, Math.abs(p[0])) * (1 - ss(L * 5, L * 6, Math.abs(p[0]))));
  for (const [k, c] of ec) if (c === 1) { w[Math.floor(k / 1e6)] = 0; w[k % 1e6] = 0; }
  let X = P.map((p) => [...p]); const R = w.flatMap((x, i) => (x > 1e-4 && nb[i].size ? [i] : []));
  for (let r = 0; r < times; r++) for (const s of [0.55, -0.57]) { const Q = R.map((i) => { const m = [0, 0, 0]; let W = 0; for (const j of nb[i]) { const q = 1 / Math.max(1e-4, Math.hypot(X[j][0] - X[i][0], X[j][1] - X[i][1], X[j][2] - X[i][2])); W += q; for (let c = 0; c < 3; c++) m[c] += X[j][c] * q; } const n = N[i], d = (m[0] / W - X[i][0]) * n[0] + (m[1] / W - X[i][1]) * n[1] + (m[2] / W - X[i][2]) * n[2]; return X[i].map((v, c) => v + n[c] * d * s * w[i]); }); R.forEach((i, k) => (X[i] = Q[k])); }
  skins.forEach((m, mi) => { const A = m.geometry.attributes.position; for (let i = 0; i < A.count; i++) if (w[own[mi][i]] > 1e-4) A.setXYZ(i, ...X[own[mi][i]]); A.needsUpdate = true; });
  for (const m of overs) { const A = m.geometry.attributes.position; for (let i = 0; i < A.count; i++) { const p = [A.getX(i), A.getY(i), A.getZ(i)]; let W = 0; const d = [0, 0, 0]; for (const j of R) { const q = P[j], l = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 + (q[2] - p[2]) ** 2; if (l > 0.0004) continue; const k = 1 / (l + 1e-7); W += k; for (let c = 0; c < 3; c++) d[c] += (X[j][c] - q[c]) * k; } if (W > 0) A.setXYZ(i, ...p.map((v, c) => v + d[c] / W)); } A.needsUpdate = true; }
}

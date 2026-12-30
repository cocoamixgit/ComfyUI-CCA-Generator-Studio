// 生クリーム: 付いた所のたまりから、体の表面を伝って下へ流れ落ちる筋を作り、とろっとつながった 1 枚の厚い層にする。
// 筋は、今のポーズでの「下」へ進む。断面は丸く、途中は細く、先はしずくのようにふくらむ。近い物どうしは、丸いふちでなめらかにつながる
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hs = (x, y, z) => { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return v - Math.floor(v); };
const vn = (x, y, z) => {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const L = (a, b, t) => a + (b - a) * t, c = (i, j, k) => hs(xi + i, yi + j, zi + k);
  return L(L(L(c(0, 0, 0), c(1, 0, 0), u), L(c(0, 1, 0), c(1, 1, 0), u), v), L(L(c(0, 0, 1), c(1, 0, 1), u), L(c(0, 1, 1), c(1, 1, 1), u), v), w);
};
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(a[0], a[1], a[2]), mad = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, mix = (a, b, t) => a.map((x, j) => x + (b[j] - x) * t);
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
// 三角形のいちばん近い点の、重み(W に入れる)。A: 三角形の点を並べた配列、o: 始まり
const W = [0, 0, 0];
function nearTri(px, py, pz, A, o) {
  const ax = A[o], ay = A[o + 1], az = A[o + 2], abx = A[o + 3] - ax, aby = A[o + 4] - ay, abz = A[o + 5] - az, acx = A[o + 6] - ax, acy = A[o + 7] - ay, acz = A[o + 8] - az, x = px - ax, y = py - ay, z = pz - az;
  const d1 = abx * x + aby * y + abz * z, d2 = acx * x + acy * y + acz * z; let b = 0, c = 0;
  const bx = x - abx, by = y - aby, bz = z - abz, d3 = abx * bx + aby * by + abz * bz, d4 = acx * bx + acy * by + acz * bz, cx = x - acx, cy = y - acy, cz = z - acz, d5 = abx * cx + aby * cy + abz * cz, d6 = acx * cx + acy * cy + acz * cz, vc = d1 * d4 - d3 * d2, vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4;
  if (d1 <= 0 && d2 <= 0); else if (d3 >= 0 && d4 <= d3) b = 1; else if (vc <= 0 && d1 >= 0 && d3 <= 0) b = d1 / (d1 - d3 || 1e-12); else if (d6 >= 0 && d5 <= d6) c = 1; else if (vb <= 0 && d2 >= 0 && d6 <= 0) c = d2 / (d2 - d6 || 1e-12);
  else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { c = (d4 - d3) / (d4 - d3 + d5 - d6 || 1e-12); b = 1 - c; } else { const q = 1 / (va + vb + vc || 1e-12); b = vb * q; c = vc * q; }
  W[0] = 1 - b - c; W[1] = b; W[2] = c; const ex = x - abx * b - acx * c, ey = y - aby * b - acy * c, ez = z - abz * b - acz * c; return ex * ex + ey * ey + ez * ez;
}
const bar = (A, w) => [0, 1, 2].map((j) => A[0][j] * w[0] + A[1][j] * w[1] + A[2][j] * w[2]);

export function creamCoat(THREE, M, cr, thick, cover, op, { alphaAt, glowLit }) {
  const H = cr.H, onHead = cr.at === "head", EC = /^(face|upper|all)$/.test(cr.at) && cr.eyes?.p.length === 2 ? { x: (cr.eyes.p[0].x + cr.eyes.p[1].x) / 2, y: (cr.eyes.p[0].y + cr.eyes.p[1].y) / 2, D: cr.eyes.p[0].distanceTo(cr.eyes.p[1]) } : null;
  // 顔: おでこ・こめかみ・耳は、前髪や横の髪のすぐ下なので薄くする(厚いと髪から突き出る)。目の上にも厚く載せない
  const eyeThin = (x, y, z) => { let k = 1; if (EC && y > EC.y - EC.D * 1.3) k = 1 - 0.92 * Math.max(sm(0.05, 0.35, (y - EC.y) / EC.D), sm(0.75, 1.05, Math.abs(x - EC.x) / EC.D)); for (const q of cr.eyes?.p || []) k = Math.min(k, 0.14 + 0.86 * sm(0.55, 1.25, Math.hypot(x - q.x, y - q.y, z - q.z) / cr.eyes.r)); return k; };

  // ---- 体の表面を集める
  const S = [], vx = new THREE.Vector3();
  for (const [mi, m] of M.C.meshes.entries()) {
    if (!m.visible || !m.isSkinnedMesh || m.userData.part !== "body") continue;
    const skin = M.T.partMap.get(M.T.meshPart[mi])?.cat === "skin" || /_SKIN/i.test(M.T.meshPart[mi] || ""), topY = cr.at === "face" && !skin && cr.eyes?.p.length ? cr.eyes.p[0].y : Infinity;
    if (!skin && /ear/i.test(M.T.meshPart[mi] || "")) continue;
    const g = m.geometry, A = g.attributes, P = A.position, N = A.normal, R = A.ccaRest, SI = A.skinIndex, SW = A.skinWeight, UV = A.uv, al = UV ? alphaAt(m) : null; if (!P || !N || !R || !SI || !SW) continue;
    const MO = g.morphAttributes?.position && g.morphTargetsRelative ? g.morphAttributes.position.map((a, k) => [a, m.morphTargetInfluences?.[k] || 0]).filter(([, w]) => Math.abs(w) > 1e-4) : [];
    const V = [], ky = new Map(), gid = new Int32Array(P.count);
    for (let i = 0; i < P.count; i++) {
      const p = [P.getX(i), P.getY(i), P.getZ(i)]; for (const [a, w] of MO) { p[0] += a.getX(i) * w; p[1] += a.getY(i) * w; p[2] += a.getZ(i) * w; }
      const w = new Map(); for (let k = 0; k < 4; k++) { const x = SW.getComponent(i, k), b = SI.getComponent(i, k); if (x > 0) w.set(b, (w.get(b) || 0) + x); }
      m.getVertexPosition(i, vx); vx.applyMatrix4(m.matrixWorld);
      const r = [R.getX(i), R.getY(i), R.getZ(i)], n = [N.getX(i), N.getY(i), N.getZ(i)], k = r.map((x) => Math.round((x / H) * 5e4)).join(), G = ky.get(k) || ky.set(k, []).get(k);
      let q = G.find((o) => dot(o.n, n) > 0.1); if (!q) G.push((q = { n: [0, 0, 0], id: i })); q.n = mad(q.n, n, 1); gid[i] = q.id; // 絵の切れ目で分かれた点は、同じ向きにそろえる(分かれたままだと、継ぎ目で割れる)
      V.push({ p, r, n, q, t: al ? [UV.getX(i), UV.getY(i)] : null, w, x: vx.toArray() });
    }
    const I = g.index?.array, nt = (I ? I.length : P.count) / 3, T = [], nb = new Map();
    for (let k = 0; k < nt; k++) {
      const v = [0, 1, 2].map((j) => (I ? I[k * 3 + j] : k * 3 + j)); if (v.every((i) => V[i].r[1] > topY)) continue;
      if (al && [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5], [0.34, 0.33, 0.33]].every((b) => al(V[v[0]].t[0] * b[0] + V[v[1]].t[0] * b[1] + V[v[2]].t[0] * b[2], V[v[0]].t[1] * b[0] + V[v[1]].t[1] * b[1] + V[v[2]].t[1] * b[2]) < 0)) continue; // 画面に出ない(透明な)面
      T.push(v); for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const x = V[v[a]].q, y = V[v[b]].q; if (x === y) continue; (nb.get(x) || nb.set(x, new Set()).get(x)).add(y); (nb.get(y) || nb.set(y, new Set()).get(y)).add(x); }
    }
    if (!T.length) continue;
    // 服の編み目などの細かい向きの乱れをならす(そのまま厚みを付けると、でこぼこの板になるため)
    for (const q of nb.keys()) q.n = unit(q.n);
    for (let k = 0; k < 4; k++) { const L = [...nb].map(([q, s]) => { let n = q.n; for (const o of s) n = mad(n, o.n, dot(o.n, q.n) > 0.2 ? 1 / s.size : 0); return [q, unit(n)]; }); for (const [q, n] of L) q.n = n; }
    for (const v of V) v.n = len(v.q.n) > 0.5 ? v.q.n : unit(v.n);
    const [a, b] = T[0]; let k0 = 1; for (const [c, d] of T) { const x = len(sub(V[c].r, V[d].r)), y = len(sub(V[c].p, V[d].p)); if (x > 1e-9 && y > 1e-9) { k0 = x / y; break; } } void a; void b;
    S.push({ mi, m, V, T, al, k0 });
  }
  if (!S.length) return;
  // 元の形の向き(厚みの向き)を、元の形の座標で持つ
  for (const s of S) { const F = new Map(); for (const [a, b, c] of s.T) { const n = crs(sub(s.V[b].r, s.V[a].r), sub(s.V[c].r, s.V[a].r)), np = crs(sub(s.V[b].p, s.V[a].p), sub(s.V[c].p, s.V[a].p)); const sg = dot(np, s.V[a].n) < 0 ? -1 : 1; for (const i of [a, b, c]) { const q = s.V[i].q; F.set(q, mad(F.get(q) || [0, 0, 0], n, sg)); } } for (const v of s.V) v.m = unit(F.get(v.q) || [0, 0, 1]); }
  const C = H * 0.013, cell = new Map(), key = (x, y, z) => (Math.floor(x) + 512) * 1048576 + (Math.floor(y) + 512) * 1024 + Math.floor(z) + 512;
  const nT = S.reduce((a, q) => a + q.T.length, 0), TP = new Float64Array(nT * 9), TS = new Int32Array(nT), TI = new Int32Array(nT), seen = new Int32Array(nT); let tn = 0, stamp = 0;
  S.forEach((q, si) => q.T.forEach((t, ti) => { t.forEach((i, k) => TP.set(q.V[i].r, tn * 9 + k * 3)); TS[tn] = si; TI[tn] = ti; const o = tn * 9, lo = [0, 1, 2].map((j) => Math.floor(Math.min(TP[o + j], TP[o + 3 + j], TP[o + 6 + j]) / C)), hi = [0, 1, 2].map((j) => Math.floor(Math.max(TP[o + j], TP[o + 3 + j], TP[o + 6 + j]) / C)); for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const k = key(x, y, z); (cell.get(k) || cell.set(k, []).get(k)).push(tn); } tn++; }));
  const near = (p, far = C) => {
    let bd = far * far, bt = -1, b0 = 0, b1 = 0, b2 = 0; const px = p[0], py = p[1], pz = p[2], c0 = Math.floor(px / C), c1 = Math.floor(py / C), c2 = Math.floor(pz / C), m = Math.ceil(far / C); stamp++;
    for (let x = -m; x <= m; x++) for (let y = -m; y <= m; y++) for (let z = -m; z <= m; z++) { const G = cell.get(key(c0 + x, c1 + y, c2 + z)); if (!G) continue; for (const t of G) { if (seen[t] === stamp) continue; seen[t] = stamp; const d = nearTri(px, py, pz, TP, t * 9); if (d < bd) { bd = d; bt = t; b0 = W[0]; b1 = W[1]; b2 = W[2]; } } }
    if (bt < 0) return null; const q = S[TS[bt]], t = q.T[TI[bt]], w = [b0, b1, b2]; return { s: q, t, w, r: bar(t.map((i) => q.V[i].r), w), d: Math.sqrt(bd), n: unit(bar(t.map((i) => q.V[i].m), w)) };
  };
  const lift = H * 0.007, on = (r, n) => near(mad(r, n, lift)) || near(mad(r, n, lift), C * 2); // いちばん外の布の上に乗せる
  const hidden = (h) => { const s = h.s, y = h.r[1]; if (cr.hipY != null && /^(chest|upper)$/.test(cr.at) && y < cr.hipY - 0.02 * H) return true; if (cr.at === "lower" && cr.hipY != null && y > cr.hipY + 0.02 * H) return true; void s; return false; };
  // 今のポーズで真下へ向かう向きを、元の形の座標にする
  const down = (h) => { const V = h.s.V, [a, b, c] = h.t.map((i) => V[i]), u = sub(b.x, a.x), v = sub(c.x, a.x), uu = dot(u, u), vv = dot(v, v), uv = dot(u, v), dt = uu * vv - uv * uv; if (dt < 1e-18) return null; const gu = -u[1], gv = -v[1], p = (gu * vv - gv * uv) / dt, q = (gv * uu - gu * uv) / dt, wv = mad(u.map((x) => x * p), v, q); const d = mad(sub(b.r, a.r).map((x) => x * p), sub(c.r, a.r), q); return [unit(d), len(wv)]; }; // [向き, 傾き(0 = 水平な所・1 = 縦の面)]

  // ---- 形: たまり・筋・となりへのつながり
  const wide = cr.wide, r0 = H * (wide ? 0.0048 : 0.0024), amt = 0.6 + 0.4 * cr.amt, hK = (0.42 + 0.85 * thick) * amt * (onHead ? 0.35 : 1), L = [];
  const node = (h, rad, k = 1) => ({ r: h.r, n: h.n, rad, h: Math.min(rad * 0.8, H * (wide ? 0.0066 : 0.0034)) * hK * k });
  const flow = (h, l, rad, seed) => { // 表面を伝って流れ落ちる筋
    const st = H * 0.0045, P = [node(h, rad * 1.45, 0.9)]; let q = h, d0 = null, w = 0;
    for (let s = st; s <= l; s += st) {
      const g = down(q); if (!g || g[1] < 0.12) break; let d = g[0]; const side = crs(q.n, d); w += (hs(seed, s / st, 5) - 0.5) * 0.16; w *= 0.93; d = unit(mad(d, side, w)); if (d0) d = unit(mad(d, d0, 0.8)); d0 = d;
      const x = on(mad(q.r, d, st), q.n); if (!x || len(sub(x.r, q.r)) > st * 2.6 || dot(sub(x.r, q.r), d) < st * 0.2 || hidden(x)) break; q = x;
      const u = s / l; P.push(node(q, rad * (1.45 - 0.75 * sm(0, 0.35, u) + 0.12 * Math.sin(s / rad * 0.35 + seed)), 0.85));
    }
    if (P.length < 3) return null; const e = P.length, dr = rad * (1.15 + 0.35 * hs(seed, 8, 2)); // 先のしずく
    for (let k = Math.max(1, e - 6); k < e; k++) { const u = (k - (e - 6)) / 5, a = sm(0, 1, u); P[k].rad += (dr - P[k].rad) * a; P[k].h = Math.max(P[k].h, Math.min(P[k].rad * 1.05, H * 0.011) * hK * (0.85 + 0.35 * a)); }
    L.push(P); return P;
  };
  const cen = [];
  cr.spots.forEach(([p, r], i) => {
    if (EC && p.y > EC.y - EC.D * 0.1) return; // 目より上は前髪にかくれるので付けない
    const c0 = near([p.x, p.y, p.z], C * 2), c = c0 && (on(c0.r, c0.n) || c0); if (!c) return; cen.push([c, r, i]);
    const R = r * (0.5 + 0.55 * cover) * (onHead ? 0.6 : wide ? 1 : 0.34), tx = unit(Math.abs(c.n[1]) < 0.9 ? crs([0, 1, 0], c.n) : [1, 0, 0]), ty = crs(c.n, tx), n = 3 + Math.floor(hs(i, 3, 5) * 3 + cover * 3), low = [];
    L.push([node(c, R * (0.5 + 0.2 * hs(i, 1, 1)))]);
    for (let k = 0; k < n; k++) { // たまり: 丸い塊がいくつもつながった形
      const a = (k + hs(i, k, 9) * 0.8) / n * Math.PI * 2, d = R * (0.55 + 0.55 * hs(i, k, 4)), h = on(mad(mad(c.r, tx, Math.cos(a) * d * 1.15), ty, Math.sin(a) * d * 0.8), c.n); if (!h || hidden(h)) continue;
      const rk = R * (0.2 + 0.3 * hs(i, k, 7)); L.push([node(c, rk * 0.75), node(h, rk)]); low.push([h, rk, Math.sin(a)]);
    }
    if (cr.drip) { low.sort((a, b) => a[2] - b[2]); const m = Math.max(2, Math.round((wide ? 2.2 : 1.6) + 1.8 * cover + 1.4 * hs(i, 6, 6))), hit = [c, ...low.map((x) => x[0])];
      for (let k = 0; k < m; k++) { const u = hs(i * 7 + k, 2, 13), l = (wide ? 0.035 + 0.13 * u * u : 0.018 + 0.05 * u) * H * (0.7 + 0.5 * cr.amt), b = hit[k % hit.length], q = on(mad(b.r, tx, (hs(i, k, 21) - 0.5) * R * 0.5), b.n); if (q) flow(q, l + R * 1.1, r0 * (0.75 + 0.75 * hs(i, k, 31)), i * 17 + k); } }
  });
  // 近いたまりどうしを、たるんだ糸のようにつなぐ
  cen.forEach(([a, ra, i], x) => cen.forEach(([b, rb, j], y) => { if (y <= x) return; const d = len(sub(a.r, b.r)); if (d > (ra + rb) * (1.4 + 1.3 * cover) || hs(i, j, 41) > (wide ? 0.35 : 0.1) + 0.6 * cover) return; const n = Math.max(3, Math.ceil(d / (H * 0.005))), P = []; let nn = a.n; const g = down(a)?.[0] || [0, -1, 0]; for (let k = 0; k <= n; k++) { const u = k / n, q = on(mad(mix(a.r, b.r, u), g, d * 0.22 * 4 * u * (1 - u)), nn); if (!q || hidden(q)) return; nn = q.n; P.push(node(q, r0 * (0.8 + 1.5 * (2 * u - 1) ** 4 + 0.3 * hs(i, j, 3)), 0.85)); } L.push(P); }));
  // 飛んだしずく
  cen.forEach(([c, r, i]) => { const tx = unit(Math.abs(c.n[1]) < 0.9 ? crs([0, 1, 0], c.n) : [1, 0, 0]), ty = crs(c.n, tx); for (let k = 0; k < 2; k++) { if (hs(i, k, 51) > 0.6) continue; const a = hs(i, k, 52) * 6.28, d = r * (1.5 + hs(i, k, 53)), h = on(mad(mad(c.r, tx, Math.cos(a) * d), ty, Math.sin(a) * d), c.n); if (h && !hidden(h)) L.push([node(h, r0 * (0.5 + 0.7 * hs(i, k, 54)), 1.1)]); } });

  // ---- 形までの距離。筋どうしは、丸みを付けてつなぐ
  const K = r0 * 0.42, D = H * 0.012, FAR = H * 0.012, pc = new Map(), Q = []; let qn = 0;
  L.forEach((P, li) => { for (let k = 0; k < Math.max(1, P.length - 1); k++) {
    const a = P[k], b = P[k + 1] || a, u = sub(b.r, a.r), m = Math.max(a.rad, b.rad) + FAR * 0.7, lo = [0, 1, 2].map((j) => Math.floor((Math.min(a.r[j], b.r[j]) - m) / D)), hi = [0, 1, 2].map((j) => Math.floor((Math.max(a.r[j], b.r[j]) + m) / D)); Q.push(...a.r, ...u, 1 / Math.max(dot(u, u), 1e-18), a.rad, b.rad - a.rad, a.h, b.h - a.h, ...a.n, li, 0);
    const c = mix(a.r, b.r, 0.5), rr = len(u) / 2 + m + D * 0.87; for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { if (Math.hypot((x + 0.5) * D - c[0], (y + 0.5) * D - c[1], (z + 0.5) * D - c[2]) > rr) continue; const q = key(x, y, z); (pc.get(q) || pc.set(q, []).get(q)).push(qn); } qn++; } });
  const QA = Float64Array.from(Q);
  const field = (p, n) => {
    const G = pc.get(key(p[0] / D, p[1] / D, p[2] / D)); if (!G) return [FAR, 0, r0];
    let s = 0, hh = 0, rr = 0, cur = -1, bd = 99, bh = 0, br = 0;
    for (let i = 0; i <= G.length; i++) {
      const o = i < G.length ? G[i] * 16 : -1, li = o < 0 ? -2 : QA[o + 14];
      if (li !== cur) { if (cur >= 0 && bd < FAR) { const e = Math.exp(Math.min(60, -bd / K)); s += e; hh += e * bh; rr += e * br; } cur = li; bd = 99; if (o < 0) break; }
      if (QA[o + 11] * n[0] + QA[o + 12] * n[1] + QA[o + 13] * n[2] < -0.1) continue;
      const x = p[0] - QA[o], y = p[1] - QA[o + 1], z = p[2] - QA[o + 2], ux = QA[o + 3], uy = QA[o + 4], uz = QA[o + 5]; let t = (x * ux + y * uy + z * uz) * QA[o + 6]; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = x - ux * t, ey = y - uy * t, ez = z - uz * t, ra = QA[o + 7] + QA[o + 8] * t, d = Math.sqrt(ex * ex + ey * ey + ez * ez) - ra; if (d < bd) { bd = d; bh = QA[o + 9] + QA[o + 10] * t; br = ra; }
    }
    return s > 0 ? [Math.min(FAR, -K * Math.log(s)), hh / s, rr / s] : [FAR, 0, r0];
  };
  const full = (p, n) => { const f = field(p, n); f[0] += (vn(p[0] / (r0 * 3), p[1] / (r0 * 3), p[2] / (r0 * 3)) - 0.5) * r0 * 0.35; return f; };

  const col = new THREE.Color(M.creamCol || "#fffdf8"), mat = new THREE.MeshPhysicalMaterial({ color: col, emissive: col.clone().multiplyScalar(0.34), roughness: 0.46, metalness: 0, sheen: 0.35, sheenRoughness: 0.6, sheenColor: new THREE.Color("#fff6ea"), transparent: op < 1, opacity: op, depthWrite: op >= 1 }); glowLit(mat); mat.name = "生クリーム";
  for (const { m, V: V0, T, al, k0 } of S) {
    const bones = m.skeleton.bones, noHead = /^(chest|hands|body|lower)$/.test(cr.at), HB = noHead ? new Set(bones.map((b, k) => (cr.owner(b) === cr.head ? k : -1)).filter((k) => k >= 0)) : null, HS = new Set(bones.map((b, k) => (cr.hands.has(cr.owner(b)) ? k : -1)).filter((k) => k >= 0)), part = (v, B) => { let w = 0; for (const [b, x] of v.w) if (B.has(b)) w += x; return w; };
    // 選んだ場所の外へは広げない
    const top = cr.hipY != null && /^(chest|upper)$/.test(cr.at) ? cr.hipY : null, lowY = cr.hipY != null && cr.at === "lower" ? cr.hipY : null, lim = (v) => { let q = cr.at === "hands" ? part(v, HS) - 0.4 : 1; if (HB) q = Math.min(q, 0.35 - part(v, HB)); if (top != null) q = Math.min(q, ((v.r[1] - top) / H + 0.05) * 8); if (lowY != null) q = Math.min(q, ((lowY - v.r[1]) / H + 0.03) * 8); return q; };
    const eyeCut = (v) => (EC ? (EC.y + EC.D * 0.02 - v.r[1]) / (EC.D * 0.1) : 1);
    const V = [], vm = new Map(), info = [];
    const open = (v) => { const c = near(mad(v.r, v.m, H * 0.01), H * 0.0098); return c && dot(sub(c.r, v.r), v.m) > H * 0.0035 ? 0 : 1; };
    const put = (v) => { V.push(v); const f = full(v.r, v.m); info.push(f); return V.length - 1; };
    const add = (i) => { if (vm.has(i)) return vm.get(i); const v = V0[i]; if (v.e === undefined) v.e = open(v); const k = put(v); vm.set(i, k); return k; }; // e: 上に別の布がかぶっていないか
    const far = (t) => Math.max(len(sub(V[t[0]].r, V[t[1]].r)), len(sub(V[t[1]].r, V[t[2]].r)), len(sub(V[t[2]].r, V[t[0]].r))), out = (t, e) => t.every((v) => info[v][0] > e + K);
    let tris = []; for (const t of T) { const a = V0[t[0]].r, b = V0[t[1]].r, c = V0[t[2]].r; let hit = false; const lo = [0, 1, 2].map((j) => Math.floor(Math.min(a[j], b[j], c[j]) / D)), hi = [0, 1, 2].map((j) => Math.floor(Math.max(a[j], b[j], c[j]) / D)); for (let x = lo[0]; x <= hi[0] && !hit; x++) for (let y = lo[1]; y <= hi[1] && !hit; y++) for (let z = lo[2]; z <= hi[2] && !hit; z++) hit = pc.has(key(x, y, z)); if (hit) { const q = t.map(add); if (q.some((v) => V[v].e > 0)) tris.push(q); } }
    if (!tris.length) continue; void 0;
    const md = new Map(), pair = (a, b) => (a < b ? a * 1e7 + b : b * 1e7 + a);
    const blend = (A, B, t, round) => { // 間の点。面の粗い所が角ばらないように、向きに合わせて丸くふくらませる
      const w = new Map(); for (const [k, x] of A.w) w.set(k, (w.get(k) || 0) + x * (1 - t)); for (const [k, x] of B.w) w.set(k, (w.get(k) || 0) + x * t);
      let p = mix(A.p, B.p, t); if (round) { const pa = mad(p, A.n, -dot(sub(p, A.p), A.n)), pb = mad(p, B.n, -dot(sub(p, B.p), B.n)); p = mix(p, mix(pa, pb, t), 0.6); }
      return { p, r: mix(A.r, B.r, t), n: unit(mix(A.n, B.n, t)), m: unit(mix(A.m, B.m, t)), t: A.t ? mix(A.t, B.t, t) : null, w, e: A.e + (B.e - A.e) * t };
    };
    const mid = (a, b) => { const k = pair(a, b); if (md.has(k)) return md.get(k); const [x, y] = a < b ? [a, b] : [b, a], v = put(blend(V[x], V[y], 0.5, true)); md.set(k, v); return v; };
    const fine = H * (!wide ? 0.0011 : cr.spots.length < 14 ? 0.0018 : 0.0025);
    for (let lv = 0; lv < 8; lv++) {
      const L2 = [], big = new Set(); for (const t of tris) { const e = far(t); if (out(t, e)) continue; L2.push(t); if (e > fine && V.length < 260000) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) if (len(sub(V[t[a]].r, V[t[b]].r)) > fine) big.add(pair(t[a], t[b])); }
      if (!big.size) { tris = L2; break; }
      const o = []; for (const t of L2) { // 長い辺だけを割る(となりと同じ割り方になるので、すき間が出ない)
        const c = [0, 1, 2].map((k) => (big.has(pair(t[k], t[(k + 1) % 3])) ? mid(t[k], t[(k + 1) % 3]) : -1)), n = c.filter((x) => x >= 0).length;
        if (!n) o.push(t); else if (n === 3) o.push([t[0], c[0], c[2]], [c[0], t[1], c[1]], [c[2], c[1], t[2]], [c[0], c[1], c[2]]);
        else if (n === 1) { const k = c.findIndex((x) => x >= 0); o.push([t[k], c[k], t[(k + 2) % 3]], [c[k], t[(k + 1) % 3], t[(k + 2) % 3]]); }
        else { const k = c.findIndex((x) => x < 0), a = t[k], b = t[(k + 1) % 3], d = t[(k + 2) % 3], p = c[(k + 1) % 3], q = c[(k + 2) % 3]; o.push([a, b, p], [a, p, q], [q, p, d]); }
      }
      tris = o;
    }
    if (!tris.length) continue;
    for (const v of V) if (v.e > 0 && v.e < 1) v.e = open(v); // 布の重なりのきわは、細かい点で決め直す
    const fv = V.map((v, i) => { let f = -info[i][0] / r0; f = Math.min(f, lim(v), eyeCut(v), (v.e - 0.5) * 2); if (al && v.t) f = Math.min(f, al(...v.t) * 3); return f; });
    const height = (i) => { const v = V[i], [d, h, rad] = info[i], x = Math.max(0, -d), w = Math.min(rad, r0 * 1.5), u = Math.min(1, x / w), k = Math.min(1, Math.max(0, fv[i] * 5)); let t = h * (Math.sqrt(1 - (1 - u) ** 2) * 0.82 + 0.3 * sm(0, 1, x / Math.max(rad, 1e-6))) * eyeThin(...v.r) * k; if (HS.size && part(v, HS) > 0.5) t = Math.min(t, H * 0.004); return t; };
    const tv = V.map((_, i) => (fv[i] > 0 ? height(i) : 0)), cut = (a, b) => { const k = pair(a, b); if (md.has("c" + k)) return md.get("c" + k); const [x, y] = a < b ? [a, b] : [b, a]; V.push(blend(V[x], V[y], Math.min(1, Math.max(0, fv[x] / (fv[x] - fv[y]))), false)); tv.push(0); fv.push(0); md.set("c" + k, V.length - 1); return V.length - 1; };
    const keep = []; for (const t of tris) { const s = t.map((v) => fv[v] > 0), n = s.filter(Boolean).length; if (!n) continue; if (n === 3) { keep.push(t); continue; } const P = []; for (let j = 0; j < 3; j++) { const u = t[j], v = t[(j + 1) % 3]; if (s[j]) P.push(u); if (s[j] !== s[(j + 1) % 3]) P.push(cut(u, v)); } for (let j = 1; j + 1 < P.length; j++) keep.push([P[0], P[j], P[j + 1]]); }
    if (!keep.length) continue;
    // 布の端(すそ・そで口)では、断ち切った面が見えないように、下まで側面を付ける
    const cnt = new Map(); for (const t of keep) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const k = pair(t[a], t[b]); cnt.set(k, cnt.has(k) ? null : [t[a], t[b]]); }
    const base = new Map(), foot = (a) => { if (!base.has(a)) { V.push({ ...V[a] }); tv.push(0); base.set(a, V.length - 1); } return base.get(a); };
    for (const e of cnt.values()) if (e && tv[e[0]] + tv[e[1]] > H * 0.0004) { const [a, b] = e, x = foot(a), y = foot(b); keep.push([b, a, x], [b, x, y]); }
    const used = new Map(), list = [], ix = keep.flat().map((v) => { if (!used.has(v)) { used.set(v, list.length); list.push(v); } return used.get(v); });
    const n = list.length, pos = new Float32Array(n * 3), si = new Float32Array(n * 4), sw = new Float32Array(n * 4);
    list.forEach((v, o) => { const q = V[v], d = (tv[v] + H * 0.0003) / k0; for (let j = 0; j < 3; j++) pos[o * 3 + j] = q.p[j] + q.n[j] * d; const ws = [...q.w].sort((x, y) => y[1] - x[1]).slice(0, 4), tot = ws.reduce((a, x) => a + x[1], 0) || 1; ws.forEach(([b, x], j) => { si[o * 4 + j] = b; sw[o * 4 + j] = x / tot; }); });
    // 面の向き: 絵の切れ目で分かれた点もまとめて計算し、少しならす(継ぎ目や面の角が線に見えないように)
    const id = new Map(), own = new Int32Array(n), Nn = []; for (let o = 0; o < n; o++) { const k = `${Math.round((pos[o * 3] * k0 / H) * 2e5)},${Math.round((pos[o * 3 + 1] * k0 / H) * 2e5)},${Math.round((pos[o * 3 + 2] * k0 / H) * 2e5)}`; let w = id.get(k); if (w == null) { w = Nn.length; id.set(k, w); Nn.push([0, 0, 0]); } own[o] = w; }
    const at = (o) => [pos[o * 3], pos[o * 3 + 1], pos[o * 3 + 2]], ed = [];
    for (let k = 0; k < ix.length; k += 3) { const [a, b, c] = [ix[k], ix[k + 1], ix[k + 2]], A = at(a), q = crs(sub(at(b), A), sub(at(c), A)); for (const o of [a, b, c]) { const w = Nn[own[o]]; w[0] += q[0]; w[1] += q[1]; w[2] += q[2]; } ed.push(own[a], own[b], own[b], own[c], own[c], own[a]); }
    let U = Nn.map(unit); for (let r = 0; r < 2; r++) { const X = U.map((q) => [...q]); for (let k = 0; k < ed.length; k += 2) { const a = ed[k], b = ed[k + 1]; for (let j = 0; j < 3; j++) { X[a][j] += U[b][j] * 0.25; X[b][j] += U[a][j] * 0.25; } } U = X.map(unit); }
    const nor = new Float32Array(n * 3); for (let o = 0; o < n; o++) nor.set(U[own[o]], o * 3);
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); g.setAttribute("skinIndex", new THREE.BufferAttribute(si, 4)); g.setAttribute("skinWeight", new THREE.BufferAttribute(sw, 4)); g.setIndex(ix);
    const s = new THREE.SkinnedMesh(g, mat); s.name = "生クリーム"; s.frustumCulled = false; s.castShadow = true; s.receiveShadow = true; s.userData.part = "body"; s.userData.fxLayer = true;
    s.position.copy(m.position); s.quaternion.copy(m.quaternion); s.scale.copy(m.scale); m.parent.add(s); s.bind(m.skeleton, m.bindMatrix); M.fxNodes.push(s);
  }
}

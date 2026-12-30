// 3D 編集: 置ける物(100 種類)とシーンのひな形。どれも three.js の基本の形から作ります(外部ファイルなし)。
// 大きさはメートル(人の身長 1.6m 前後)。原点は床の真ん中(y=0 が床)。
export const LIB_CATS = [["basic", "基本の形"], ["furniture", "家具・室内"], ["build", "建物・屋外"], ["nature", "植物・自然"], ["animal", "動物"], ["prop", "小物"], ["light", "照明"]];

export function kit(THREE) {
  const V = (x, y) => new THREE.Vector2(x, y);
  const M = (c, name = "本体", o = {}) => {
    const m = new THREE.MeshStandardMaterial({ color: c, roughness: o.r ?? 0.75, metalness: o.m ?? 0, flatShading: !!o.flat, side: o.ds ? THREE.DoubleSide : THREE.FrontSide });
    if (o.a != null && o.a < 1) { m.transparent = true; m.opacity = o.a; }
    m.name = name;
    return m;
  };
  const mesh = (g, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z); o.rotation.set(rx, ry, rz);
    o.castShadow = true; o.receiveShadow = true;
    return o;
  };
  const B = (w, h, d, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z, rx, ry, rz);
  const C = (rt, rb, h, m, x = 0, y = 0, z = 0, seg = 24, rx = 0, ry = 0, rz = 0) => mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m, x, y, z, rx, ry, rz);
  const S = (r, m, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, seg = 24) => { const o = mesh(new THREE.SphereGeometry(r, seg, Math.max(8, seg * 0.66 | 0)), m, x, y, z); o.scale.set(sx, sy, sz); return o; };
  const K = (r, h, m, x = 0, y = 0, z = 0, seg = 24, rx = 0, ry = 0, rz = 0) => mesh(new THREE.ConeGeometry(r, h, seg), m, x, y, z, rx, ry, rz);
  const Tor = (R, r, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, arc = Math.PI * 2) => mesh(new THREE.TorusGeometry(R, r, 12, 40, arc), m, x, y, z, rx, ry, rz);
  const curve = (pts, closed = false) => new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), closed);
  const Tube = (pts, r, m, seg = 64, closed = false) => mesh(new THREE.TubeGeometry(curve(pts, closed), seg, r, 10, closed), m);
  const Lathe = (pts, m, seg = 32, x = 0, y = 0, z = 0) => mesh(new THREE.LatheGeometry(pts.map(([r, h]) => V(r, h)), seg), m, x, y, z);
  const shape = (pts) => { const s = new THREE.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath(); return s; };
  const Ext = (pts, depth, m, bevel = 0, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const g = new THREE.ExtrudeGeometry(pts instanceof THREE.Shape ? pts : shape(pts), { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 24 });
    g.translate(0, 0, -depth / 2);
    return mesh(g, m, x, y, z, rx, ry, rz);
  };
  const G = (...kids) => { const g = new THREE.Group(); for (const k of kids.flat()) if (k) g.add(k); return g; };
  const at = (o, x = 0, y = 0, z = 0, ry = 0, s = 1) => { o.position.set(x, y, z); o.rotation.y = ry; o.scale.setScalar(s); return o; };
  const rnd = (seed) => { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };
  const starPts = (n, R, r) => Array.from({ length: n * 2 }, (_, i) => { const a = Math.PI / 2 + (i * Math.PI) / n, q = i % 2 ? r : R; return [Math.cos(a) * q, Math.sin(a) * q]; });
  return { THREE, V, M, mesh, B, C, S, K, Tor, Tube, Lathe, Ext, G, at, curve, shape, rnd, starPts };
}

// ---------------------------------------------------------------- 粘土のようにつないだ形(動物など)
// 部品(だ円体 e: [x, y, z, 半径x, 半径y, 半径z]、太さの変わる棒 c: [[x, y, z, 半径], ...])をなめらかにつなぎ、
// 表面を三角形にする(Surface Nets + 表面に戻しながらならす)。面は一番近い部品の材質で分ける。
// 部品: m(材質の番号)、k(つなぎのなめらかさ)、mx(左右対称に 2 つ作る)、rot(だ円体の向き [x, y, z] ラジアン)、f(棒の太さの比 [x, y, z])
const CLAY_CACHE = new Map();
const cSmin = (a, b, k) => { if (k <= 0) return Math.min(a, b); const h = Math.max(0, Math.min(1, 0.5 + (0.5 * (b - a)) / k)); return b + (a - b) * h - k * h * (1 - h); };
// なめらかな乱れ(0〜1)。格子の点ごとに決まった乱数を置き、間はなめらかにつなぐ
const vHash = (i, j, k) => { let h = (i * 374761393 + j * 668265263 + k * 1274126177) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) & 0xffff) / 65535; };
function vNoise(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = x - i, v = y - j, w = z - k, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v), sw = w * w * (3 - 2 * w);
  const L = (a, b, t) => a + (b - a) * t;
  return L(L(L(vHash(i, j, k), vHash(i + 1, j, k), su), L(vHash(i, j + 1, k), vHash(i + 1, j + 1, k), su), sv), L(L(vHash(i, j, k + 1), vHash(i + 1, j, k + 1), su), L(vHash(i, j + 1, k + 1), vHash(i + 1, j + 1, k + 1), su), sv), sw);
}
function clayPart(THREE, p) {
  if (p.e && p.wn) {
    // 羊毛のような細かいもこもこ: なめらかな乱れ(大小 2 つの細かさ)を表面に足す。規則的なもようにならない
    const f0 = clayPart(THREE, { ...p, wn: null }), [a, f] = p.wn;
    return (x, y, z) => {
      const d = f0(x, y, z);
      if (d > a * 3) return d;
      const n = vNoise(x * f, y * f, z * f) * 0.7 + vNoise(x * f * 2.3 + 17.1, y * f * 2.3 + 3.7, z * f * 2.3 + 9.2) * 0.3;
      return d - a * (n * 2 - 0.6);
    };
  }
  if (p.e) {
    const [cx, cy, cz, rx, ry, rz] = p.e, R = p.rot ? new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...p.rot)).invert().elements : null;
    return (x, y, z) => {
      let u = x - cx, v = y - cy, w = z - cz;
      if (R) { const a = R[0] * u + R[4] * v + R[8] * w, b = R[1] * u + R[5] * v + R[9] * w, c = R[2] * u + R[6] * v + R[10] * w; u = a; v = b; w = c; }
      const k0 = Math.hypot(u / rx, v / ry, w / rz), k1 = Math.hypot(u / rx / rx, v / ry / ry, w / rz / rz);
      return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -Math.min(rx, ry, rz);
    };
  }
  const P = p.c, f = p.f || [1, 1, 1];
  return (x, y, z) => {
    let d = 1e9;
    for (let i = 0; i < P.length - 1; i++) {
      const a = P[i], b = P[i + 1], bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2];
      const t = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz || 1)));
      d = Math.min(d, Math.hypot((px - bx * t) / f[0], (py - by * t) / f[1], (pz - bz * t) / f[2]) - (a[3] + (b[3] - a[3]) * t));
    }
    return d;
  };
}
function clayBox(p) {
  const pts = p.e ? [[p.e[0], p.e[1], p.e[2], Math.max(p.e[3], p.e[4], p.e[5])]] : p.c;
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const q of pts) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], q[i] - q[3] * 1.2); hi[i] = Math.max(hi[i], q[i] + q[3] * 1.2); }
  return [lo, hi];
}
function clayMesh(THREE, parts0, kDef, h, bones = null) {
  const parts = parts0.flatMap((p) => (p.mx ? [p, mirrorPart(p)] : [p])), fns = parts.map((p) => clayPart(THREE, p));
  // 部品を囲む球(遠い部品は計算しない)
  const BS = parts.map((p) => { const [a, b] = clayBox(p), c = [0, 1, 2].map((i) => (a[i] + b[i]) / 2); return [...c, Math.hypot(b[0] - c[0], b[1] - c[1], b[2] - c[2]), p.k ?? kDef]; });
  const field = (x, y, z) => {
    let f = 1e9;
    for (let i = 0; i < fns.length; i++) { const b = BS[i]; if (Math.hypot(x - b[0], y - b[1], z - b[2]) - b[3] > f + b[4]) continue; f = cSmin(f, fns[i](x, y, z), b[4]); }
    return f;
  };
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const p of parts) { const [a, b] = clayBox(p); for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], a[i]); hi[i] = Math.max(hi[i], b[i]); } }
  for (let i = 0; i < 3; i++) { lo[i] -= h * 2; hi[i] += h * 2; }
  const nx = Math.ceil((hi[0] - lo[0]) / h) + 1, ny = Math.ceil((hi[1] - lo[1]) / h) + 1, nz = Math.ceil((hi[2] - lo[2]) / h) + 1;
  const F = new Float32Array(nx * ny * nz), id = (i, j, k) => i + nx * (j + ny * k);
  // 粗い格子(4 つおき)で先に測り、表面から遠い所は細かく測らない
  const S = 4, cx = Math.ceil((nx - 1) / S) + 1, cy = Math.ceil((ny - 1) / S) + 1, cz = Math.ceil((nz - 1) / S) + 1, Cg = new Float32Array(cx * cy * cz), cg = (i, j, k) => i + cx * (j + cy * k);
  for (let k = 0; k < cz; k++) for (let j = 0; j < cy; j++) for (let i = 0; i < cx; i++) Cg[cg(i, j, k)] = field(lo[0] + i * S * h, lo[1] + j * S * h, lo[2] + k * S * h);
  const far = S * h * 1.6;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const fi = i / S, fj = j / S, fk = k / S, i0 = Math.min(cx - 2, Math.floor(fi)), j0 = Math.min(cy - 2, Math.floor(fj)), k0 = Math.min(cz - 2, Math.floor(fk)), a = fi - i0, b = fj - j0, c = fk - k0, at = (di, dj, dk) => Cg[cg(i0 + di, j0 + dj, k0 + dk)];
    const v = (1 - c) * ((1 - b) * ((1 - a) * at(0, 0, 0) + a * at(1, 0, 0)) + b * ((1 - a) * at(0, 1, 0) + a * at(1, 1, 0))) + c * ((1 - b) * ((1 - a) * at(0, 0, 1) + a * at(1, 0, 1)) + b * ((1 - a) * at(0, 1, 1) + a * at(1, 1, 1)));
    F[id(i, j, k)] = Math.abs(v) > far ? v : field(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
  }
  const cell = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1), cid = (i, j, k) => i + (nx - 1) * (j + (ny - 1) * k);
  const pos = [], E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]], cv = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let neg = 0;
    for (let c = 0; c < 8; c++) { cv[c] = F[id(i + (c & 1), j + ((c >> 1) & 1), k + ((c >> 2) & 1))]; if (cv[c] < 0) neg++; }
    if (neg === 0 || neg === 8) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of E) {
      if ((cv[a] < 0) === (cv[b] < 0)) continue;
      const t = cv[a] / (cv[a] - cv[b]);
      sx += (a & 1) + ((b & 1) - (a & 1)) * t; sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; sz += ((a >> 2) & 1) + (((b >> 2) & 1) - ((a >> 2) & 1)) * t; n++;
    }
    cell[cid(i, j, k)] = pos.length / 3;
    pos.push(lo[0] + (i + sx / n) * h, lo[1] + (j + sy / n) * h, lo[2] + (k + sz / n) * h);
  }
  const idx = [], quad = (a, b, c, d, fl) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (fl) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const f0 = F[id(i, j, k)] < 0;
    if (f0 !== (F[id(i + 1, j, k)] < 0)) quad(cell[cid(i, j - 1, k - 1)], cell[cid(i, j, k - 1)], cell[cid(i, j, k)], cell[cid(i, j - 1, k)], !f0);
    if (f0 !== (F[id(i, j + 1, k)] < 0)) quad(cell[cid(i - 1, j, k - 1)], cell[cid(i - 1, j, k)], cell[cid(i, j, k)], cell[cid(i, j, k - 1)], !f0);
    if (f0 !== (F[id(i, j, k + 1)] < 0)) quad(cell[cid(i - 1, j - 1, k)], cell[cid(i, j - 1, k)], cell[cid(i, j, k)], cell[cid(i - 1, j, k)], !f0);
  }
  // ならす: となりの点の平均へ寄せてから、表面へ戻す(1 回に動くのは格子 1 つ分まで)
  const n = pos.length / 3, nb = Array.from({ length: n }, () => []);
  for (let t = 0; t < idx.length; t += 3) for (let a = 0; a < 3; a++) nb[idx[t + a]].push(idx[t + (a + 1) % 3]);
  let P = Float32Array.from(pos);
  const e = h * 0.4;
  for (let it = 0; it < 2; it++) {
    const Q = P.slice();
    for (let v = 0; v < n; v++) {
      const L = nb[v];
      if (!L.length) continue;
      let x = 0, y = 0, z = 0;
      for (const q of L) { x += P[q * 3]; y += P[q * 3 + 1]; z += P[q * 3 + 2]; }
      x = P[v * 3] + (x / L.length - P[v * 3]) * 0.6; y = P[v * 3 + 1] + (y / L.length - P[v * 3 + 1]) * 0.6; z = P[v * 3 + 2] + (z / L.length - P[v * 3 + 2]) * 0.6;
      const d = field(x, y, z), gx = (field(x + e, y, z) - d) / e, gy = (field(x, y + e, z) - d) / e, gz = (field(x, y, z + e) - d) / e, g2 = gx * gx + gy * gy + gz * gz;
      if (g2 > 0.05) { let sx = (d * gx) / g2, sy = (d * gy) / g2, sz = (d * gz) / g2; const sl = Math.hypot(sx, sy, sz); if (sl > h) { sx *= h / sl; sy *= h / sl; sz *= h / sl; } x -= sx; y -= sy; z -= sz; }
      Q[v * 3] = x; Q[v * 3 + 1] = y; Q[v * 3 + 2] = z;
    }
    P = Q;
  }
  // 面を、一番近い部品の材質ごとにまとめる
  const byM = new Map(), lab = new Int32Array(idx.length / 3), vl = Array.from({ length: n }, () => new Set());
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3, x = (P[a] + P[b] + P[c]) / 3, y = (P[a + 1] + P[b + 1] + P[c + 1]) / 3, z = (P[a + 2] + P[b + 2] + P[c + 2]) / 3;
    let best = 0, bd = 1e9;
    for (let i = 0; i < fns.length; i++) { const d = fns[i](x, y, z); if (d < bd) { bd = d; best = i; } }
    const m = parts[best].m || 0;
    lab[t / 3] = m; for (let q = 0; q < 3; q++) vl[idx[t + q]].add(m);
    if (!byM.has(m)) byM.set(m, []);
    byM.get(m).push(idx[t], idx[t + 1], idx[t + 2]);
  }
  // 色の境目をなめらかに: 境目の点を、2 つの材質の部品から同じ距離になる所へ(表面に沿って)寄せる
  const dm = (x, y, z, m) => { let d = 1e9; for (let i = 0; i < fns.length; i++) if ((parts[i].m || 0) === m) d = Math.min(d, fns[i](x, y, z)); return d; };
  const eb = h * 0.3;
  for (let v = 0; v < n; v++) {
    if (vl[v].size !== 2) continue;
    const [ma, mb] = [...vl[v]];
    let x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
    for (let it = 0; it < 3; it++) {
      const g = dm(x, y, z, ma) - dm(x, y, z, mb), gx = dm(x + eb, y, z, ma) - dm(x + eb, y, z, mb) - g, gy = dm(x, y + eb, z, ma) - dm(x, y + eb, z, mb) - g, gz = dm(x, y, z + eb, ma) - dm(x, y, z + eb, mb) - g;
      const f0 = field(x, y, z), nx0 = field(x + eb, y, z) - f0, ny0 = field(x, y + eb, z) - f0, nz0 = field(x, y, z + eb) - f0, nl = Math.hypot(nx0, ny0, nz0) || 1;
      const Nx = nx0 / nl, Ny = ny0 / nl, Nz = nz0 / nl, dn = (gx * Nx + gy * Ny + gz * Nz), tx = (gx - Nx * dn) / eb, ty = (gy - Ny * dn) / eb, tz = (gz - Nz * dn) / eb, t2 = tx * tx + ty * ty + tz * tz;
      if (t2 < 1e-6) break;
      let sx = (g * tx) / t2, sy = (g * ty) / t2, sz = (g * tz) / t2;
      const sl = Math.hypot(sx, sy, sz);
      if (sl > h * 0.6) { sx *= (h * 0.6) / sl; sy *= (h * 0.6) / sl; sz *= (h * 0.6) / sl; }
      x -= sx + Nx * f0; y -= sy + Ny * f0; z -= sz + Nz * f0;
    }
    P[v * 3] = x; P[v * 3 + 1] = y; P[v * 3 + 2] = z;
  }
  const out = [], groups = [];
  for (const [m, L] of [...byM.entries()].sort((a, b) => a[0] - b[0])) { groups.push([out.length, L.length, m]); for (const v of L) out.push(v); }
  // 面の向きは形の場の傾きから(なめらかで正確)。くぼみの陰(環境光のさえぎり)を点ごとに測って色に焼き込む
  const N = new Float32Array(n * 3), AO = new Float32Array(n), en = h * 0.5, dl = h * 2.2;
  for (let v = 0; v < n; v++) {
    const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
    let gx = field(x + en, y, z) - field(x - en, y, z), gy = field(x, y + en, z) - field(x, y - en, z), gz = field(x, y, z + en) - field(x, y, z - en);
    const gl = Math.hypot(gx, gy, gz) || 1; gx /= gl; gy /= gl; gz /= gl;
    N[v * 3] = gx; N[v * 3 + 1] = gy; N[v * 3 + 2] = gz;
    let occ = 0;
    for (let i = 1; i <= 5; i++) occ += (i * dl - field(x + gx * i * dl, y + gy * i * dl, z + gz * i * dl)) / 2 ** i;
    AO[v] = Math.max(0.5, Math.min(1, 1 - 1.6 * occ / dl));
  }
  // 骨があるとき: 点ごとに、近い部品の骨へ重みを分ける(部品のつなぎ目は、なめらかに 2 つの骨で分ける)
  let SI = null, SW = null;
  if (bones) {
    const pcs = [], bi = (nm) => bones.get(nm) ?? 0;
    parts.forEach((p, i) => {
      if (p.c && Array.isArray(p.b)) for (let s = 0; s < p.c.length - 1; s++) pcs.push([clayPart(THREE, { ...p, c: [p.c[s], p.c[s + 1]] }), bi(p.b[Math.min(s, p.b.length - 1)])]);
      else if (p.split) {
        // だ円体を面で 2 つに分ける: split [軸, 値, 値より小さい側の骨, 大きい側の骨]
        const [ax, v, lo, hi] = p.split, f = fns[i];
        pcs.push([(x, y, z) => Math.max(f(x, y, z), [x, y, z][ax] - v), bi(lo)], [(x, y, z) => Math.max(f(x, y, z), v - [x, y, z][ax]), bi(hi)]);
      } else pcs.push([fns[i], bi(Array.isArray(p.b) ? p.b[0] : p.b)]);
    });
    const nb = bones.size, dB = new Float32Array(nb), sm = kDef * 0.8 + h;
    SI = new Uint16Array(n * 4); SW = new Float32Array(n * 4);
    for (let v = 0; v < n; v++) {
      const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
      dB.fill(1e9);
      for (const [f, b] of pcs) { const d = f(x, y, z); if (d < dB[b]) dB[b] = d; }
      let dmin = 1e9; for (let b = 0; b < nb; b++) dmin = Math.min(dmin, dB[b]);
      const top = [];
      for (let b = 0; b < nb; b++) { const e = (dB[b] - dmin) / sm; if (e < 5) top.push([b, Math.exp(-e * e)]); }
      top.sort((a, c) => c[1] - a[1]);
      const use = top.slice(0, 4), sum = use.reduce((a, c) => a + c[1], 0) || 1;
      use.forEach(([b, w], j) => { SI[v * 4 + j] = b; SW[v * 4 + j] = w / sum; });
    }
  }
  return { P, N, AO, idx: Uint32Array.from(out), groups, SI, SW };
}
const mirBone = (nm) => nm?.replace(/L$/, "R");
// 骨の並び [名前, 表示名, 親の名前, x, y, z, 左右対称]。左右対称の骨は、名前の L を R、表示名の「左」を「右」にした骨も作る
function boneDefs(rows) {
  const out = [], at = new Map();
  const put = (nm, label, par, pos) => { at.set(nm, out.length); out.push({ name: nm, label, parent: par == null ? -1 : at.get(par) ?? 0, pos }); };
  for (const [nm, label, par, x, y, z, mx] of rows) {
    put(nm, label, par, [x, y, z]);
    if (mx) put(mirBone(nm), label.replace("左", "右"), par && at.has(mirBone(par)) ? mirBone(par) : par, [-x, y, z]);
  }
  return out;
}
function mirrorPart(p) {
  const q = { ...p, mx: false };
  if (p.e) q.e = [-p.e[0], ...p.e.slice(1)];
  if (p.c) q.c = p.c.map(([x, y, z, r]) => [-x, y, z, r]);
  if (p.rot) q.rot = [p.rot[0], -p.rot[1], -p.rot[2]];
  if (p.b) q.b = Array.isArray(p.b) ? p.b.map(mirBone) : mirBone(p.b);
  if (p.split?.[0] === 0) q.split = [0, -p.split[1], mirBone(p.split[3]), mirBone(p.split[2])];
  else if (p.split) q.split = [p.split[0], p.split[1], mirBone(p.split[2]), mirBone(p.split[3])];
  return q;
}
// key: 形の名前(同じ形は計算を 1 回だけにする)。mats: 材質の並び。extra: 目など、別に置く物
function clay(k, key, mats, parts, { kDef = 0.02, h = 0.008, extra = [], bones = null } = {}) {
  const BD = bones ? boneDefs(bones) : null;
  let C = CLAY_CACHE.get(key);
  if (!C) { C = clayMesh(k.THREE, parts, kDef, h, BD ? new Map(BD.map((b, i) => [b.name, i])) : null); CLAY_CACHE.set(key, C); }
  const g = new k.THREE.BufferGeometry();
  g.setAttribute("position", new k.THREE.BufferAttribute(C.P.slice(), 3));
  g.setIndex(new k.THREE.BufferAttribute(C.idx.slice(), 1));
  for (const [s, n, m] of C.groups) g.addGroup(s, n, m);
  g.setAttribute("normal", new k.THREE.BufferAttribute(C.N.slice(), 3));
  // くぼみの陰は色に掛ける(材質の色を変えても陰は残る)
  const col = new Float32Array(C.AO.length * 3); for (let v = 0; v < C.AO.length; v++) col[v * 3] = col[v * 3 + 1] = col[v * 3 + 2] = C.AO[v];
  g.setAttribute("color", new k.THREE.BufferAttribute(col, 3));
  for (const m of mats) m.vertexColors = true;
  if (!BD) return k.G(k.mesh(g, mats), ...extra);
  // 骨で動かせる形(脚・首・しっぽなどを、関節の印で回せる)
  const THREE = k.THREE;
  g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(C.SI.slice(), 4));
  g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(C.SW.slice(), 4));
  const sm = new THREE.SkinnedMesh(g, mats);
  sm.castShadow = sm.receiveShadow = true;
  const B = BD.map((d) => { const b = new THREE.Bone(); b.name = d.name; b.userData.label = d.label; return b; });
  BD.forEach((d, i) => {
    if (d.parent < 0) { B[i].position.set(...d.pos); sm.add(B[i]); return; }
    const pp = BD[d.parent].pos;
    B[i].position.set(d.pos[0] - pp[0], d.pos[1] - pp[1], d.pos[2] - pp[2]);
    B[d.parent].add(B[i]);
  });
  sm.updateMatrixWorld(true);
  sm.bind(new THREE.Skeleton(B));
  // 目などは頭の骨に付ける(頭を回すと一緒に動く)
  const hi = Math.max(0, BD.findIndex((d) => d.name === "head")), hp = BD[hi].pos;
  for (const e of extra.flat()) { if (!e) continue; e.position.x -= hp[0]; e.position.y -= hp[1]; e.position.z -= hp[2]; B[hi].add(e); }
  return k.G(sm);
}
// 目: 黒目と小さな光
const eyePair = (k, x, y, z, r, c = "#1b1b1f") => { const m = k.M(c, "目", { r: 0.15 }), w = k.M("#ffffff", "目の光", { r: 0.2 }); return [-1, 1].flatMap((s) => [k.S(r, m, s * x, y, z), k.S(r * 0.32, w, s * x + s * r * 0.2, y + r * 0.35, z + r * 0.75)]); };

const WOOD = "#b98a5e", WOOD2 = "#8a5f3c", WHITE = "#eeeae2", METAL = "#9aa3ad", LEAF = "#4f8f3a", TRUNK = "#6b4a2f";
const legs4 = (k, w, d, h, m, r = 0.025) => [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => k.B(r * 2, h, r * 2, m, a * (w / 2 - r), h / 2, b * (d / 2 - r)));

// 蔦(壁をはうツタ): 根元から数本のつるが上へのび、ところどころで枝分かれする。葉は 5 つに裂けた形で、
// 中央の葉脈で少し折れ、つるに互い違いに付く。葉の大きさ・向き・壁からの距離はばらつかせる(上の方は若い明るい葉)
function ivyLeaf(THREE) {
  const o = [[0, 0.06], [0.16, 0.0], [0.38, 0.06], [0.5, 0.22], [0.34, 0.34], [0.47, 0.6], [0.2, 0.64], [0, 1]];
  const pts = [...o, ...o.slice(1, -1).reverse().map(([x, y]) => [-x, y])].map(([x, y]) => new THREE.Vector2(x, y));
  const sh = new THREE.Shape(); sh.moveTo(pts[0].x, pts[0].y); sh.splineThru([...pts.slice(1), pts[0]]);
  const g = new THREE.ShapeGeometry(sh, 6), P = g.attributes.position;
  // 中央の葉脈で折る・先を少し反らす
  for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i); P.setZ(i, Math.abs(x) * 0.32 - y * y * 0.1); }
  // 葉柄(葉とつるをつなぐ細い柄)
  const st = new THREE.CylinderGeometry(0.0022, 0.003, 1, 5);
  g.computeVertexNormals();
  return [g, st];
}
function mergeGeo(THREE, list) {
  const pos = [], nor = [], idx = [];
  let base = 0;
  for (const [g0, m] of list) {
    const g = g0, P = g.attributes.position, N = g.attributes.normal, nm = new THREE.Matrix3().getNormalMatrix(m), v = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m); pos.push(v.x, v.y, v.z); v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); nor.push(v.x, v.y, v.z); }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(base + g.index.getX(i)); else for (let i = 0; i < P.count; i++) idx.push(base + i);
    base += P.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); out.setIndex(idx);
  return out;
}
function ivy(k) {
  const THREE = k.THREE, r = k.rnd(11), [leaf, stalk] = ivyLeaf(THREE), old = [], young = [], stalks = [], stems = [];
  const stemM = k.M("#5a4a30", "つる", { r: 0.9 }), oldM = k.M("#2f5e2a", "葉", { ds: true, r: 0.45 }), youngM = k.M("#5b9440", "若い葉", { ds: true, r: 0.5 });
  const mt = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), up = new THREE.Vector3();
  const grow = (x0, y0, z0, len, ang, rad, depth) => {
    // つる: 少しずつ曲がりながらのびる点の列
    const pts = [[x0, y0, z0]]; let x = x0, y = y0, z = z0, a = ang;
    const n = Math.max(4, Math.round(len / 0.04));
    for (let i = 0; i < n; i++) { a += (r() - 0.5) * 0.35 - (a - Math.PI / 2) * 0.05; x += Math.cos(a) * 0.04; y += Math.sin(a) * 0.04; z = 0.012 + r() * 0.012; pts.push([x, y, z]); }
    stems.push(k.Tube(pts, rad, stemM, n * 3));
    const c = k.curve(pts), L = c.getLength();
    // 葉: 約 5cm ごとに、互い違いの向きで
    let side = r() < 0.5 ? 1 : -1;
    for (let d = 0.03; d < L; d += 0.045 + r() * 0.025) {
      const u = d / L, p = c.getPointAt(u), t = c.getTangentAt(u), h = (p.y / 1.9);
      const s = (0.075 - h * 0.02) * (0.7 + r() * 0.5) * (1 - u * 0.25), yg = u > 0.82 || h > 0.85 && r() < 0.6;
      side = -side;
      const ta = Math.atan2(t.y, t.x) - Math.PI / 2 + side * (0.6 + r() * 0.6);
      e.set(-0.35 + (r() - 0.5) * 0.6, (r() - 0.5) * 0.5, ta, "ZYX"); q.setFromEuler(e);
      up.set(0, 1, 0).applyQuaternion(q);
      const lift = 0.008 + r() * 0.035;
      mt.compose(new THREE.Vector3(p.x + up.x * s * 0.6, p.y + up.y * s * 0.6, p.z + lift), q, sc.set(s, s, s));
      (yg ? young : old).push([leaf, mt.clone()]);
      // 葉柄: つるから葉の付け根へ
      const from = new THREE.Vector3(p.x, p.y, p.z), to = new THREE.Vector3(p.x + up.x * s * 0.6, p.y + up.y * s * 0.6, p.z + lift), dir = to.clone().sub(from), dl = dir.length();
      stalks.push([stalk, new THREE.Matrix4().compose(from.clone().add(to).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()), new THREE.Vector3(1, dl, 1))]);
    }
    // 枝分かれ
    if (depth < 2) for (let d = 0.2 + r() * 0.15; d < L - 0.15; d += 0.28 + r() * 0.2) {
      const u = d / L, p = c.getPointAt(u), t = c.getTangentAt(u), dir = Math.atan2(t.y, t.x) + (r() < 0.5 ? 1 : -1) * (0.6 + r() * 0.5);
      grow(p.x, p.y, p.z, (L - d) * (0.3 + r() * 0.3), dir, rad * 0.65, depth + 1);
    }
  };
  for (const [x, len, a] of [[-0.16, 1.75, 1.72], [0.02, 1.9, 1.55], [0.18, 1.6, 1.4]]) grow(x, 0, 0.015, len, a, 0.007, 0);
  const parts = [...stems, k.mesh(mergeGeo(THREE, old), oldM), k.mesh(mergeGeo(THREE, young), youngM), k.mesh(mergeGeo(THREE, stalks), stemM)];
  return k.G(...parts);
}

// [id, 分類, 名前, 作る関数]
// ---------------------------------------------------------------- 食べ物(手に持つ物・置く物で同じ形)
// h: 手の長さ(m)。持つ所(握る所)が原点で、食べる側が +y。userData.eatPt は口に当てる所(この形の座標)
function taper(THREE, pts, r0, r1, { flat = 1, radial = 14, seg = 32, bulge = 0, cap = 0.35 } = {}) {
  const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), fr = c.computeFrenetFrames(seg, false), P = [], I = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, p = c.getPointAt(t), r = (r0 + (r1 - r0) * t) * (1 + bulge * Math.sin(t * Math.PI)) * (i === 0 || i === seg ? cap : 1);
    for (let j = 0; j < radial; j++) { const a = (j / radial) * Math.PI * 2, nx = Math.cos(a) * r, ny = Math.sin(a) * r * flat; P.push(p.x + fr.normals[i].x * nx + fr.binormals[i].x * ny, p.y + fr.normals[i].y * nx + fr.binormals[i].y * ny, p.z + fr.normals[i].z * nx + fr.binormals[i].z * ny); }
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < radial; j++) { const a = i * radial + j, b = i * radial + ((j + 1) % radial); I.push(a, a + radial, b, b, a + radial, b + radial); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
  return g;
}
export const FOOD = {
  // フランクフルト(串に刺したソーセージ): 両端の丸いソーセージ・斜めの焼き目 4 本・前にマスタード。串は握った手の下まで通す
  sausage(k, h, m) {
    const L = h * 0.95, r = h * 0.085, y0 = h * 0.42, burn = k.M("#4a2210", "焼き目", { r: 0.7 }), mus = k.M("#e3b21c", "マスタード", { r: 0.45 });
    const g = k.G(k.C(h * 0.02, h * 0.02, h * 0.42 + y0 + L * 0.55, k.M("#dcc69c", "串", { r: 0.8 }), 0, (y0 + L * 0.55 - h * 0.42) / 2, 0, 8),
      k.Lathe([[0, 0], [r * 0.55, r * 0.07], [r * 0.88, r * 0.3], [r, r * 0.75], [r, L - r * 0.75], [r * 0.88, L - r * 0.3], [r * 0.55, L - r * 0.07], [0, L]], m, 24, 0, y0, 0));
    for (const t of [0.22, 0.42, 0.62, 0.82]) g.add(k.Tor(r * 1.004, r * 0.09, burn, 0, y0 + L * t, 0, Math.PI / 2 + 0.45, 0, 0, Math.PI * 0.85));
    const zz = []; for (let i = 0; i <= 12; i++) zz.push([(i % 2 ? 1 : -1) * r * 0.5, y0 + L * (0.12 + 0.76 * (i / 12)), r * 0.93]);
    g.add(k.mesh(new k.THREE.TubeGeometry(k.curve(zz), 96, r * 0.11, 8, false), mus));
    g.userData.eatPt = [0, y0 + L * 0.97, 0];
    return g;
  },
  // バナナ(半分むいた形): 下は黄色い皮(軸と黒い先)、上は白い実。むいた皮 3 枚が外へ垂れる
  banana(k, h, m) {
    const T = k.THREE, L = h * 1.15, R = L / 0.9, pt = (t) => { const a = -0.45 + 0.9 * t; return [0, R * (Math.sin(a) + Math.sin(0.45)) - h * 0.2, -R * (1 - Math.cos(a)) + R * (1 - Math.cos(0.45))]; };
    const seg = (t0, t1, n = 8) => Array.from({ length: n + 1 }, (_, i) => pt(t0 + ((t1 - t0) * i) / n));
    const fruit = k.M("#f6eccb", "実", { r: 0.6 }), dk = k.M("#4b3621", "軸", { r: 0.8 });
    const g = k.G(k.mesh(taper(T, seg(0.02, 0.6), h * 0.05, h * 0.115, { bulge: 0.25, radial: 5 }), m), k.mesh(taper(T, seg(0.5, 1), h * 0.1, h * 0.065, { bulge: 0.1 }), fruit));
    const s0 = pt(0.02), s1 = pt(0); g.add(k.mesh(taper(T, [[s0[0], s0[1] + h * 0.02, s0[2]], [s1[0], s1[1] - h * 0.08, s1[2] + h * 0.01]], h * 0.035, h * 0.028, { cap: 1, seg: 4 }), dk));
    const c = new T.Vector3(...pt(0.58));
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.4, o = new T.Vector3(Math.cos(a), 0, Math.sin(a)), p0 = c.clone().addScaledVector(o, h * 0.1);
      const pts = [p0, p0.clone().addScaledVector(o, h * 0.09).add(new T.Vector3(0, -h * 0.05, 0)), p0.clone().addScaledVector(o, h * 0.15).add(new T.Vector3(0, -h * 0.25, 0)), p0.clone().addScaledVector(o, h * 0.17).add(new T.Vector3(0, -h * 0.42, 0))].map((v) => v.toArray());
      g.add(k.mesh(taper(T, pts, h * 0.06, h * 0.035, { flat: 0.22, radial: 10 }), m));
    }
    g.userData.eatPt = pt(0.99);
    return g;
  },
  // 棒付きキャンディ: 白い棒・丸い飴(縁を丸める)・両面に白いうず巻き
  lollipop(k, h, m) {
    const R = h * 0.34, T = h * 0.1, yc = h * 0.85 + R, wh = k.M("#fff7fa", "うず巻き", { r: 0.25 });
    const g = k.G(k.C(h * 0.024, h * 0.024, h * 1.2, k.M("#f4f1ea", "棒", { r: 0.6 }), 0, h * 0.3 - h * 0.05, 0, 10),
      k.C(R - T / 2, R - T / 2, T, m, 0, yc, 0, 48, Math.PI / 2), k.Tor(R - T / 2, T / 2, m, 0, yc, 0, 0, 0, 0));
    for (const sz of [-1, 1]) {
      const sp = []; for (let i = 0; i <= 120; i++) { const th = (i / 120) * Math.PI * 2 * 3.2, r = (R - T * 0.7) * (i / 120); sp.push([r * Math.cos(th) * sz, yc + r * Math.sin(th), sz * T * 0.51]); }
      g.add(k.mesh(new k.THREE.TubeGeometry(k.curve(sp), 240, R * 0.07, 6, false), wh));
    }
    g.userData.eatPt = [0, yc, T * 0.55]; g.userData.eatN = [0, 0, 1]; // なめる面(この面を口へ向ける)
    return g;
  },
  // 包み飴: だ円の飴を透ける包み紙で包み、両端をねじって広げる
  candy(k, h, m) {
    const r = h * 0.11, y = h * 0.2, wr = k.M("#ffffff", "包み紙", { a: 0.45, r: 0.15 }), g = k.G(k.S(r, m, 0, y, 0, 1.45, 1, 1, 24), k.S(r * 1.06, wr, 0, y, 0, 1.45, 1, 1, 24));
    for (const sg of [-1, 1]) { const f = k.Lathe([[0, 0], [r * 0.12, r * 0.05], [r * 0.18, r * 0.25], [r * 0.6, r * 0.85], [r * 0.72, r * 0.95]], wr, 20, sg * r * 1.45, y, 0); f.rotation.z = -sg * Math.PI / 2; g.add(f); }
    g.userData.eatPt = [0, y, 0];
    return g;
  },
};
export const LIB = [
  // ---------------------------------------------------------------- 基本の形
  ["sphere", "basic", "球", (k) => k.S(0.25, k.M("#d9dde3"), 0, 0.25, 0, 1, 1, 1, 48)],
  ["cube", "basic", "立方体", (k) => k.B(0.5, 0.5, 0.5, k.M("#d9dde3"), 0, 0.25)],
  ["box", "basic", "直方体", (k) => k.B(0.8, 0.4, 0.4, k.M("#d9dde3"), 0, 0.2)],
  ["tetra", "basic", "三角錐", (k) => k.K(0.3, 0.5, k.M("#d9dde3"), 0, 0.25, 0, 3)],
  ["pyramid", "basic", "四角錐", (k) => k.K(0.35, 0.5, k.M("#d9dde3"), 0, 0.25, 0, 4, 0, Math.PI / 4)],
  ["cylinder", "basic", "円柱", (k) => k.C(0.22, 0.22, 0.5, k.M("#d9dde3"), 0, 0.25, 0, 40)],
  ["cone", "basic", "円錐", (k) => k.K(0.25, 0.5, k.M("#d9dde3"), 0, 0.25, 0, 40)],
  ["torus", "basic", "ドーナツ形", (k) => k.Tor(0.22, 0.08, k.M("#d9dde3"), 0, 0.3, 0)],
  ["hemi", "basic", "半球", (k) => k.mesh(new k.THREE.SphereGeometry(0.3, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), k.M("#d9dde3", "本体", { ds: true }))],
  ["capsule", "basic", "カプセル", (k) => k.mesh(new k.THREE.CapsuleGeometry(0.15, 0.4, 8, 24), k.M("#d9dde3"), 0, 0.35)],
  ["octa", "basic", "八面体", (k) => k.mesh(new k.THREE.OctahedronGeometry(0.3), k.M("#d9dde3", "本体", { flat: true }), 0, 0.3)],
  ["dodeca", "basic", "十二面体", (k) => k.mesh(new k.THREE.DodecahedronGeometry(0.28), k.M("#d9dde3", "本体", { flat: true }), 0, 0.26)],
  ["icosa", "basic", "二十面体", (k) => k.mesh(new k.THREE.IcosahedronGeometry(0.28), k.M("#d9dde3", "本体", { flat: true }), 0, 0.26)],
  ["plane", "basic", "板", (k) => k.B(1, 0.02, 1, k.M("#d9dde3"), 0, 0.01)],
  ["disc", "basic", "円盤", (k) => k.C(0.4, 0.4, 0.03, k.M("#d9dde3"), 0, 0.015, 0, 48)],
  ["pipe", "basic", "パイプ", (k) => k.Lathe([[0.15, 0], [0.2, 0], [0.2, 0.6], [0.15, 0.6], [0.15, 0]], k.M("#d9dde3", "本体", { ds: true }), 40)],
  ["star", "basic", "星", (k) => k.Ext(k.starPts(5, 0.3, 0.13), 0.1, k.M("#ffd24d"), 0.01, 0, 0.3)],
  ["heart", "basic", "ハート", (k) => {
    const s = new k.THREE.Shape();
    s.moveTo(0, -0.25); s.bezierCurveTo(-0.05, -0.18, -0.3, -0.05, -0.3, 0.1); s.bezierCurveTo(-0.3, 0.25, -0.12, 0.3, 0, 0.16);
    s.bezierCurveTo(0.12, 0.3, 0.3, 0.25, 0.3, 0.1); s.bezierCurveTo(0.3, -0.05, 0.05, -0.18, 0, -0.25);
    return k.Ext(s, 0.1, k.M("#ff6f8f"), 0.02, 0, 0.28);
  }],
  ["arrow", "basic", "矢印", (k) => k.Ext([[-0.4, -0.06], [0.1, -0.06], [0.1, -0.16], [0.4, 0], [0.1, 0.16], [0.1, 0.06], [-0.4, 0.06]], 0.08, k.M("#4f9bff"), 0.01, 0, 0.2)],
  ["prism3", "basic", "三角柱", (k) => k.C(0.3, 0.3, 0.5, k.M("#d9dde3", "本体", { flat: true }), 0, 0.25, 0, 3)],
  ["prism6", "basic", "六角柱", (k) => k.C(0.28, 0.28, 0.5, k.M("#d9dde3", "本体", { flat: true }), 0, 0.25, 0, 6)],
  ["gear", "basic", "歯車", (k) => {
    const pts = [];
    for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2, r = i % 4 < 2 ? 0.3 : 0.24; pts.push([Math.cos(a) * r, Math.sin(a) * r]); }
    const s = k.shape(pts), h = new k.THREE.Path(); h.absarc(0, 0, 0.08, 0, Math.PI * 2, true); s.holes.push(h);
    return k.Ext(s, 0.08, k.M(METAL, "金属", { m: 0.6, r: 0.4 }), 0, 0, 0.04, 0, -Math.PI / 2);
  }],
  ["knot", "basic", "結び目", (k) => k.mesh(new k.THREE.TorusKnotGeometry(0.18, 0.06, 160, 16), k.M("#c77dff"), 0, 0.32)],
  ["stairs", "basic", "階段", (k) => k.G(...Array.from({ length: 6 }, (_, i) => k.B(0.9, 0.18 * (i + 1), 0.28, k.M(WOOD, "木"), 0, 0.09 * (i + 1), -i * 0.28)))],
  ["wedge", "basic", "坂", (k) => k.Ext([[0, 0], [1, 0], [1, 0.4]], 0.8, k.M("#d9dde3", "本体", { flat: true }), 0, -0.5, 0, 0)],

  // ---------------------------------------------------------------- 家具・室内
  ["bed", "furniture", "ベッド", (k) => { const w = k.M(WOOD, "木"), f = k.M("#f2a0a0", "布"), p = k.M(WHITE, "枕");
    return k.G(...legs4(k, 1.0, 2.0, 0.25, w, 0.04), k.B(1.0, 0.12, 2.0, w, 0, 0.3, 0), k.B(0.96, 0.18, 1.94, k.M(WHITE, "敷き布団"), 0, 0.45, 0),
      k.B(0.98, 0.06, 1.45, f, 0, 0.56, 0.27), k.B(0.6, 0.1, 0.32, p, 0, 0.6, -0.75), k.B(1.0, 0.75, 0.06, w, 0, 0.375, -1.0)); }],
  ["desk", "furniture", "机", (k) => { const w = k.M(WOOD, "木");
    return k.G(...legs4(k, 1.2, 0.6, 0.72, w, 0.03), k.B(1.2, 0.04, 0.6, w, 0, 0.74, 0), k.B(0.4, 0.5, 0.56, k.M(WOOD2, "引き出し"), 0.38, 0.47, 0)); }],
  ["chair", "furniture", "椅子", (k) => { const w = k.M(WOOD, "木");
    return k.G(...legs4(k, 0.42, 0.42, 0.44, w, 0.02), k.B(0.44, 0.04, 0.44, w, 0, 0.46, 0), k.B(0.04, 0.45, 0.04, w, -0.2, 0.7, -0.2), k.B(0.04, 0.45, 0.04, w, 0.2, 0.7, -0.2), k.B(0.44, 0.16, 0.03, w, 0, 0.82, -0.2)); }],
  ["sofa", "furniture", "ソファ", (k) => { const c = k.M("#5d7fb0", "布");
    return k.G(k.B(1.8, 0.25, 0.85, c, 0, 0.2, 0), k.B(1.6, 0.15, 0.7, c, 0, 0.38, 0.06), k.B(1.8, 0.5, 0.2, c, 0, 0.55, -0.33), k.B(0.18, 0.4, 0.85, c, -0.81, 0.45, 0), k.B(0.18, 0.4, 0.85, c, 0.81, 0.45, 0),
      ...legs4(k, 1.7, 0.75, 0.08, k.M(WOOD2, "脚"), 0.025)); }],
  ["bookshelf", "furniture", "本棚", (k) => { const w = k.M(WOOD, "木"), r = k.rnd(7), parts = [k.B(0.9, 1.8, 0.03, w, 0, 0.9, -0.15), k.B(0.03, 1.8, 0.3, w, -0.435, 0.9, 0), k.B(0.03, 1.8, 0.3, w, 0.435, 0.9, 0)];
    const cols = ["#c0504d", "#4f81bd", "#9bbb59", "#8064a2", "#f79646", "#4bacc6"];
    for (let i = 0; i < 6; i++) { parts.push(k.B(0.87, 0.03, 0.3, w, 0, i * 0.35 + 0.015, 0)); if (i < 5) { let x = -0.4; while (x < 0.36) { const bw = 0.03 + r() * 0.04, bh = 0.2 + r() * 0.08; parts.push(k.B(bw, bh, 0.22, k.M(cols[(r() * 6) | 0], "本"), x + bw / 2, i * 0.35 + 0.03 + bh / 2, 0.02)); x += bw + 0.005; } } }
    return k.G(...parts); }],
  ["shelf", "furniture", "棚", (k) => { const w = k.M(WOOD, "木"); return k.G(...legs4(k, 0.8, 0.35, 1.2, w, 0.02), ...[0.05, 0.45, 0.85, 1.2].map((y) => k.B(0.8, 0.025, 0.35, w, 0, y, 0))); }],
  ["window", "furniture", "窓", (k) => { const f = k.M(WHITE, "枠"), g = k.M("#bfe3ff", "ガラス", { a: 0.55, r: 0.1 });
    return k.G(k.B(1.2, 0.06, 0.08, f, 0, 0.83, 0), k.B(1.2, 0.06, 0.08, f, 0, 2.17, 0), k.B(0.06, 1.4, 0.08, f, -0.57, 1.5, 0), k.B(0.06, 1.4, 0.08, f, 0.57, 1.5, 0), k.B(0.04, 1.3, 0.06, f, 0, 1.5, 0), k.B(1.1, 1.3, 0.01, g, 0, 1.5, 0.03)); }],
  ["door", "furniture", "ドア", (k) => { const w = k.M(WOOD2, "木"); return k.G(k.B(0.9, 2.0, 0.05, w, 0, 1.0, 0), k.B(1.0, 0.06, 0.1, k.M(WOOD, "枠"), 0, 2.03, 0), k.S(0.03, k.M("#d4b04c", "取っ手", { m: 0.8, r: 0.3 }), 0.36, 1.0, 0.05)); }],
  ["table_round", "furniture", "丸テーブル", (k) => { const w = k.M(WOOD, "木"); return k.G(k.C(0.45, 0.45, 0.04, w, 0, 0.72, 0, 40), k.C(0.04, 0.04, 0.7, w, 0, 0.36, 0), k.C(0.25, 0.28, 0.03, w, 0, 0.015, 0, 32)); }],
  ["stool", "furniture", "スツール", (k) => { const w = k.M(WOOD, "木"); return k.G(k.C(0.17, 0.17, 0.04, w, 0, 0.6, 0, 32), ...[0, 1, 2, 3].map((i) => { const a = i * Math.PI / 2 + Math.PI / 4; return k.C(0.015, 0.02, 0.6, w, Math.cos(a) * 0.12, 0.3, Math.sin(a) * 0.12, 8, Math.sin(a) * 0.12, 0, -Math.cos(a) * 0.12); })); }],
  ["dresser", "furniture", "タンス", (k) => { const w = k.M(WOOD, "木"), h = k.M("#d4b04c", "取っ手", { m: 0.8, r: 0.3 });
    return k.G(k.B(0.9, 1.1, 0.45, w, 0, 0.55, 0), ...[0.2, 0.5, 0.8].flatMap((y) => [k.B(0.84, 0.26, 0.02, k.M(WOOD2, "引き出し"), 0, y, 0.23), k.B(0.12, 0.02, 0.02, h, 0, y, 0.25)])); }],
  ["lamp", "furniture", "スタンドライト", (k) => k.G(k.C(0.16, 0.18, 0.03, k.M("#333", "台"), 0, 0.015, 0), k.C(0.015, 0.015, 1.4, k.M(METAL, "金属", { m: 0.6 }), 0, 0.7, 0, 8), k.Lathe([[0.12, 0], [0.2, 0], [0.13, 0.25], [0.08, 0.25]], k.M("#f5e6c8", "かさ", { ds: true }), 32, 0, 1.35, 0))],
  ["tv", "furniture", "テレビ", (k) => k.G(k.B(1.1, 0.64, 0.05, k.M("#1d1f23", "本体"), 0, 0.5, 0), k.B(1.04, 0.58, 0.01, k.M("#2c3440", "画面", { r: 0.2 }), 0, 0.5, 0.026), k.B(0.08, 0.16, 0.05, k.M("#1d1f23", "本体"), 0, 0.1, 0), k.B(0.4, 0.02, 0.2, k.M("#1d1f23", "本体"), 0, 0.01, 0))],
  // 振り子時計(壁掛け): 木の箱・文字盤と針・ガラスの扉の中の振り子。振り子は重力で揺れる(「選んだ物」→「重力」)
  ["pclock", "furniture", "振り子時計", (k) => {
    const wd = k.M(WOOD2, "箱", { r: 0.5 }), br = k.M("#c9a347", "真ちゅう", { m: 0.8, r: 0.3 }), dk = k.M("#222", "針"), gl = k.M("#cfe3ff", "ガラス", { a: 0.18, r: 0.05 });
    const pend = k.G(k.C(0.006, 0.006, 0.42, br, 0, -0.21, 0, 8), k.C(0.065, 0.065, 0.018, br, 0, -0.44, 0, 32, Math.PI / 2));
    pend.name = "pendulum"; pend.position.set(0, 1.62, 0.03);
    return k.G(k.B(0.38, 0.95, 0.03, wd, 0, 1.4, -0.06), k.B(0.03, 0.95, 0.14, wd, -0.175, 1.4, 0), k.B(0.03, 0.95, 0.14, wd, 0.175, 1.4, 0), k.B(0.38, 0.04, 0.16, wd, 0, 1.9, 0), k.B(0.38, 0.04, 0.16, wd, 0, 0.92, 0),
      k.C(0.15, 0.15, 0.02, k.M(WHITE, "文字盤"), 0, 1.76, 0.06, 40, Math.PI / 2), k.Tor(0.15, 0.012, br, 0, 1.76, 0.07),
      k.B(0.008, 0.09, 0.004, dk, 0, 1.8, 0.075), k.B(0.065, 0.007, 0.004, dk, 0.03, 1.76, 0.075), k.B(0.32, 0.55, 0.004, gl, 0, 1.3, 0.072), pend);
  }, { phys: { mode: "hang", target: "pendulum", pivot: "top", tilt: 14, drive: true, mass: 0.6, w: [0.2, 0.5, 0.2, 0.2, 0.2, 0.2, 3, 3, 3, 3] } }],
  ["clock", "furniture", "掛け時計", (k) => k.G(k.C(0.16, 0.16, 0.04, k.M(WHITE, "文字盤"), 0, 1.8, 0, 40, Math.PI / 2), k.Tor(0.16, 0.015, k.M(WOOD2, "枠"), 0, 1.8, 0), k.B(0.01, 0.1, 0.005, k.M("#222", "針"), 0, 1.84, 0.025), k.B(0.08, 0.008, 0.005, k.M("#222", "針"), 0.035, 1.8, 0.025))],
  ["curtain", "furniture", "カーテン", (k) => { const g = new k.THREE.PlaneGeometry(1.4, 2.0, 40, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 28) * 0.04); g.computeVertexNormals();
    return k.G(k.mesh(g, k.M("#c9b8e8", "布", { ds: true }), 0, 1.1, 0), k.C(0.015, 0.015, 1.6, k.M(METAL, "金属", { m: 0.6 }), 0, 2.12, 0, 8, 0, 0, Math.PI / 2)); }],
  ["mirror", "furniture", "姿見", (k) => k.G(k.B(0.5, 1.5, 0.04, k.M(WOOD, "枠"), 0, 0.9, 0, -0.08), k.B(0.44, 1.42, 0.01, k.M("#dfe8ef", "鏡", { m: 1, r: 0.05 }), 0, 0.9, 0.025, -0.08), k.B(0.5, 0.04, 0.3, k.M(WOOD, "枠"), 0, 0.02, -0.05))],
  ["bench", "furniture", "ベンチ", (k) => { const w = k.M(WOOD, "木"), m = k.M("#444", "金属", { m: 0.5 }); return k.G(...[-0.12, 0, 0.12].map((z) => k.B(1.5, 0.03, 0.1, w, 0, 0.45, z)), ...[-0.65, 0.65].flatMap((x) => [k.B(0.04, 0.45, 0.04, m, x, 0.22, -0.13), k.B(0.04, 0.45, 0.04, m, x, 0.22, 0.13)])); }],
  ["blackboard", "furniture", "黒板", (k) => k.G(k.B(3.0, 1.2, 0.03, k.M("#2f4f3a", "板"), 0, 1.5, 0), k.B(3.1, 0.05, 0.05, k.M(WOOD, "枠"), 0, 2.12, 0), k.B(3.1, 0.05, 0.05, k.M(WOOD, "枠"), 0, 0.88, 0), k.B(3.0, 0.03, 0.08, k.M(WOOD, "枠"), 0, 0.88, 0.05))],
  ["school_desk", "furniture", "学校の机", (k) => { const m = k.M("#6f7680", "金属", { m: 0.5, r: 0.5 }), w = k.M("#d8b98a", "天板"); return k.G(...legs4(k, 0.6, 0.4, 0.7, m, 0.012), k.B(0.6, 0.025, 0.42, w, 0, 0.71, 0), k.B(0.56, 0.12, 0.38, m, 0, 0.62, 0)); }],
  ["locker", "furniture", "ロッカー", (k) => { const m = k.M("#8fa4b8", "金属", { m: 0.5, r: 0.5 }); return k.G(k.B(0.4, 1.8, 0.45, m, 0, 0.9, 0), k.B(0.36, 1.7, 0.01, k.M("#7f94a8", "扉", { m: 0.5, r: 0.5 }), 0, 0.9, 0.23), ...[1.5, 1.45, 1.4].map((y) => k.B(0.24, 0.01, 0.005, k.M("#333", "すき間"), 0, y, 0.236))); }],
  ["fridge", "furniture", "冷蔵庫", (k) => { const b = k.M(WHITE, "本体", { r: 0.4 }); return k.G(k.B(0.65, 1.7, 0.65, b, 0, 0.85, 0), k.B(0.64, 0.01, 0.005, k.M("#999", "すき間"), 0, 1.15, 0.326), k.B(0.03, 0.35, 0.04, k.M(METAL, "取っ手", { m: 0.8 }), 0.27, 1.4, 0.34), k.B(0.03, 0.3, 0.04, k.M(METAL, "取っ手", { m: 0.8 }), 0.27, 0.9, 0.34)); }],
  ["bathtub", "furniture", "浴槽", (k) => { const s = k.shape([[-0.8, -0.38], [0.8, -0.38], [0.8, 0.38], [-0.8, 0.38]]), h = new k.THREE.Path(); h.absellipse(0, 0, 0.7, 0.3, 0, Math.PI * 2, true); s.holes.push(h);
    return k.G(k.Ext(s, 0.55, k.M(WHITE, "本体", { r: 0.3 }), 0, 0, 0.275, 0, Math.PI / 2), k.B(1.4, 0.02, 0.6, k.M("#9fd0ea", "お湯", { a: 0.6, r: 0.1 }), 0, 0.42, 0)); }],
  ["cardboard", "furniture", "段ボール箱", (k) => { const c = k.M("#c79c62", "紙"); return k.G(k.B(0.5, 0.35, 0.35, c, 0, 0.175, 0), k.B(0.5, 0.005, 0.06, k.M("#d9c39a", "テープ"), 0, 0.353, 0)); }],
  ["rug", "furniture", "ラグ", (k) => k.G(k.B(2.0, 0.012, 1.4, k.M("#d98c7a", "布"), 0, 0.006, 0), k.B(1.7, 0.014, 1.1, k.M("#e9b8a8", "布2"), 0, 0.007, 0))],
  ["side_table", "furniture", "サイドテーブル", (k) => { const w = k.M(WOOD, "木"); return k.G(...legs4(k, 0.4, 0.4, 0.55, w, 0.02), k.B(0.42, 0.03, 0.42, w, 0, 0.56, 0), k.B(0.38, 0.02, 0.38, w, 0, 0.2, 0)); }],

  // ---------------------------------------------------------------- 建物・屋外
  ["wall", "build", "壁", (k) => k.B(4, 2.6, 0.12, k.M("#e8e2d6", "壁"), 0, 1.3, 0)],
  ["floor", "build", "床", (k) => k.B(4, 0.04, 4, k.M("#a77b55", "床"), 0, -0.016, 0)],
  ["pillar", "build", "柱", (k) => k.G(k.C(0.18, 0.18, 2.6, k.M("#e6e0d4", "柱"), 0, 1.3, 0, 32), k.B(0.5, 0.12, 0.5, k.M("#d6d0c4", "台"), 0, 0.06, 0), k.B(0.5, 0.12, 0.5, k.M("#d6d0c4", "台"), 0, 2.54, 0))],
  ["house", "build", "家", (k) => { const r = new k.THREE.ConeGeometry(2.4, 1.4, 4); r.rotateY(Math.PI / 4);
    return k.G(k.B(3, 2.4, 3, k.M("#efe3cf", "壁"), 0, 1.2, 0), k.mesh(r, k.M("#a54a3c", "屋根", { flat: true }), 0, 3.1, 0), k.B(0.9, 1.9, 0.05, k.M(WOOD2, "ドア"), 0, 0.95, 1.51), k.B(0.8, 0.7, 0.05, k.M("#bfe3ff", "窓", { r: 0.1 }), 0.95, 1.5, 1.51)); }],
  ["fence", "build", "柵", (k) => { const w = k.M("#f2efe8", "木"); return k.G(...Array.from({ length: 8 }, (_, i) => k.B(0.08, 0.9, 0.03, w, -0.875 + i * 0.25, 0.45, 0)), k.B(2.0, 0.08, 0.03, w, 0, 0.25, -0.03), k.B(2.0, 0.08, 0.03, w, 0, 0.7, -0.03)); }],
  ["streetlight", "build", "街灯", (k) => { const m = k.M("#3a3f46", "金属", { m: 0.6, r: 0.4 }); return k.G(k.C(0.05, 0.07, 4, m, 0, 2, 0, 12), k.Tube([[0, 3.9, 0], [0, 4.2, 0.2], [0, 4.15, 0.6]], 0.035, m), k.B(0.3, 0.08, 0.2, m, 0, 4.1, 0.65), k.B(0.26, 0.02, 0.16, k.M("#fff6d0", "光", { r: 0.2 }), 0, 4.05, 0.65)); }],
  ["traffic_light", "build", "信号機", (k) => { const m = k.M("#7a8088", "金属", { m: 0.5 }); return k.G(k.C(0.05, 0.06, 3.2, m, 0, 1.6, 0, 12), k.B(0.9, 0.3, 0.2, m, 0.3, 3.0, 0.1), k.C(0.09, 0.09, 0.04, k.M("#3ad06b", "青"), 0.0, 3.0, 0.22, 20, Math.PI / 2), k.C(0.09, 0.09, 0.04, k.M("#f2c84b", "黄"), 0.3, 3.0, 0.22, 20, Math.PI / 2), k.C(0.09, 0.09, 0.04, k.M("#e2504a", "赤"), 0.6, 3.0, 0.22, 20, Math.PI / 2)); }],
  ["road_cone", "build", "カラーコーン", (k) => k.G(k.B(0.38, 0.04, 0.38, k.M("#e86a2a", "本体"), 0, 0.02, 0), k.K(0.15, 0.68, k.M("#e86a2a", "本体"), 0, 0.38, 0), k.C(0.088, 0.115, 0.12, k.M(WHITE, "白"), 0, 0.42, 0))],

  // ---------------------------------------------------------------- 植物・自然
  ["tree", "nature", "木", (k) => { const l = k.M(LEAF, "葉", { flat: true }); return k.G(k.C(0.12, 0.18, 2.0, k.M(TRUNK, "幹"), 0, 1.0, 0, 12), ...[[0, 2.6, 0, 1.0], [0.5, 2.2, 0.2, 0.7], [-0.45, 2.3, -0.2, 0.75], [0.1, 2.1, -0.5, 0.65], [-0.1, 2.2, 0.5, 0.65]].map(([x, y, z, r]) => k.mesh(new k.THREE.IcosahedronGeometry(r, 1), l, x, y, z))); }],
  ["pine", "nature", "針葉樹", (k) => { const l = k.M("#2f6b3a", "葉", { flat: true }); return k.G(k.C(0.1, 0.14, 1.0, k.M(TRUNK, "幹"), 0, 0.5, 0, 10), k.K(1.0, 1.4, l, 0, 1.3, 0, 10), k.K(0.8, 1.2, l, 0, 2.0, 0, 10), k.K(0.55, 1.0, l, 0, 2.7, 0, 10)); }],
  ["palm", "nature", "ヤシの木", (k) => { const l = k.M("#4c9a3f", "葉", { ds: true });
    return k.G(k.Tube([[0, 0, 0], [0.15, 1.5, 0], [0.5, 3.2, 0]], 0.1, k.M("#8b6b44", "幹")), ...Array.from({ length: 7 }, (_, i) => { const a = (i / 7) * Math.PI * 2, g = new k.THREE.PlaneGeometry(1.6, 0.35, 8, 1), p = g.attributes.position;
      for (let j = 0; j < p.count; j++) { const x = p.getX(j) + 0.8, w = p.getY(j) * (1 - x / 1.9); p.setX(j, x); p.setZ(j, w); p.setY(j, -0.25 * x * x); } g.computeVertexNormals(); const m = k.mesh(g, l, 0.5, 3.2, 0, 0, a, 0); return m; })); }],
  ["bush", "nature", "低木", (k) => { const l = k.M("#3f7f35", "葉", { flat: true }); return k.G(...[[0, 0.35, 0, 0.45], [0.35, 0.28, 0.1, 0.35], [-0.32, 0.3, -0.05, 0.36], [0.05, 0.3, 0.3, 0.33]].map(([x, y, z, r]) => k.mesh(new k.THREE.IcosahedronGeometry(r, 1), l, x, y, z))); }],
  ["grass", "nature", "草", (k) => { const l = k.M("#5fa845", "葉", { ds: true }), r = k.rnd(3); return k.G(...Array.from({ length: 30 }, () => { const h = 0.15 + r() * 0.2, g = new k.THREE.ConeGeometry(0.015, h, 3); g.translate(0, h / 2, 0); const m = k.mesh(g, l, (r() - 0.5) * 0.5, 0, (r() - 0.5) * 0.5); m.rotation.set((r() - 0.5) * 0.5, r() * 3, (r() - 0.5) * 0.5); return m; })); }],
  ["flower", "nature", "花", (k) => { const p = k.M("#ff7fa8", "花びら"); return k.G(k.C(0.008, 0.008, 0.4, k.M(LEAF, "茎"), 0, 0.2, 0, 6), k.S(0.03, k.M("#ffd24d", "中心"), 0, 0.41, 0.01), ...Array.from({ length: 6 }, (_, i) => { const a = (i / 6) * Math.PI * 2; return k.S(0.035, p, Math.cos(a) * 0.045, 0.41 + Math.sin(a) * 0.045, 0, 1, 1, 0.3); }), k.S(0.05, k.M(LEAF, "葉"), 0.04, 0.15, 0, 1, 0.3, 0.6)); }],
  ["sunflower", "nature", "ひまわり", (k) => { const p = k.M("#ffcc22", "花びら"); return k.G(k.C(0.015, 0.02, 1.4, k.M(LEAF, "茎"), 0, 0.7, 0, 8), k.C(0.1, 0.1, 0.04, k.M("#5a3a1a", "中心"), 0, 1.42, 0.02, 24, Math.PI / 2), ...Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * Math.PI * 2; const m = k.S(0.06, p, Math.cos(a) * 0.15, 1.42 + Math.sin(a) * 0.15, 0, 1, 0.35, 0.15); m.rotation.z = a; return m; }), k.S(0.12, k.M(LEAF, "葉"), 0.12, 0.7, 0, 1, 0.15, 0.6)); }],
  ["potted", "nature", "鉢植え", (k) => { const l = k.M("#3f8f4a", "葉", { ds: true }); return k.G(k.Lathe([[0, 0], [0.14, 0], [0.18, 0.3], [0.19, 0.3], [0.19, 0.33], [0, 0.33]], k.M("#b8643e", "鉢")), ...Array.from({ length: 9 }, (_, i) => { const a = (i / 9) * Math.PI * 2, g = new k.THREE.ConeGeometry(0.05, 0.55, 4); g.translate(0, 0.27, 0); const m = k.mesh(g, l, 0, 0.3, 0); m.rotation.set(Math.sin(a) * 0.5, 0, Math.cos(a) * 0.5); m.scale.set(1, 1, 0.25); return m; })); }],
  ["cactus", "nature", "サボテン", (k) => { const c = k.M("#4e9a52", "本体"); return k.G(k.Lathe([[0, 0], [0.16, 0], [0.18, 0.25], [0.18, 0.3], [0, 0.3]], k.M("#c9744a", "鉢")), k.mesh(new k.THREE.CapsuleGeometry(0.09, 0.5, 6, 12), c, 0, 0.62, 0), k.mesh(new k.THREE.CapsuleGeometry(0.05, 0.18, 6, 10), c, 0.14, 0.7, 0), k.mesh(new k.THREE.CapsuleGeometry(0.05, 0.14, 6, 10), c, -0.13, 0.62, 0)); }],
  ["ivy", "nature", "蔦", (k) => ivy(k)],
  ["rock", "nature", "岩", (k) => { const g = new k.THREE.IcosahedronGeometry(0.5, 2), p = g.attributes.position, r = k.rnd(5), seen = new Map();
    for (let i = 0; i < p.count; i++) { const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`; if (!seen.has(key)) seen.set(key, 0.8 + r() * 0.35); const s = seen.get(key); p.setXYZ(i, p.getX(i) * s, Math.max(-0.2, p.getY(i) * s * 0.7), p.getZ(i) * s); }
    g.computeVertexNormals(); return k.mesh(g, k.M("#8c8b86", "石", { flat: true }), 0, 0.18, 0); }],
  ["stones", "nature", "小石", (k) => { const m = k.M("#9a978f", "石", { flat: true }), r = k.rnd(9); return k.G(...Array.from({ length: 8 }, () => { const o = k.mesh(new k.THREE.DodecahedronGeometry(0.05 + r() * 0.05), m, (r() - 0.5) * 0.6, 0.04, (r() - 0.5) * 0.6); o.scale.y = 0.6; return o; })); }],
  ["stump", "nature", "切り株", (k) => k.G(k.C(0.3, 0.36, 0.4, k.M("#6b4a2f", "幹"), 0, 0.2, 0, 16), k.C(0.29, 0.29, 0.01, k.M("#d9b98a", "切り口"), 0, 0.405, 0, 24))],
  ["log", "nature", "丸太", (k) => k.G(k.C(0.18, 0.18, 1.6, k.M("#6b4a2f", "幹"), 0, 0.18, 0, 16, 0, 0, Math.PI / 2), k.C(0.17, 0.17, 0.01, k.M("#d9b98a", "切り口"), 0.805, 0.18, 0, 20, 0, 0, Math.PI / 2), k.C(0.17, 0.17, 0.01, k.M("#d9b98a", "切り口"), -0.805, 0.18, 0, 20, 0, 0, Math.PI / 2))],
  ["cloud", "nature", "雲", (k) => { const m = k.M("#ffffff", "雲"); return k.G(...[[0, 0, 0, 0.5], [0.5, -0.1, 0, 0.38], [-0.5, -0.1, 0, 0.4], [0.2, 0.25, 0, 0.36], [-0.2, 0.2, 0.1, 0.34]].map(([x, y, z, r]) => k.S(r, m, x, 3 + y, z))); }],
  ["mountain", "nature", "山", (k) => { const g = new k.THREE.ConeGeometry(4, 3.5, 9, 4), p = g.attributes.position, r = k.rnd(2); for (let i = 0; i < p.count; i++) if (p.getY(i) < 1.7 && p.getY(i) > -1.7) { p.setX(i, p.getX(i) * (0.85 + r() * 0.3)); p.setZ(i, p.getZ(i) * (0.85 + r() * 0.3)); } g.computeVertexNormals();
    return k.G(k.mesh(g, k.M("#6f8a5a", "山", { flat: true }), 0, 1.75, 0), k.K(1.1, 1.0, k.M("#f4f6f8", "雪", { flat: true }), 0, 3.0, 0, 9)); }],
  ["mushroom", "nature", "キノコ", (k) => k.G(k.C(0.04, 0.05, 0.16, k.M("#f2e6cf", "柄"), 0, 0.08, 0, 12), k.mesh(new k.THREE.SphereGeometry(0.1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), k.M("#d9453b", "かさ", { ds: true }), 0, 0.15, 0), ...[[0.04, 0.22, 0.05], [-0.05, 0.2, 0.06], [0.0, 0.245, -0.03], [0.07, 0.19, -0.04]].map(([x, y, z]) => k.S(0.015, k.M("#ffffff", "点"), x, y, z)))],

  // ---------------------------------------------------------------- 動物
  ["dog", "animal", "犬", (k) => clay(k, "dog", [k.M("#c8925a", "毛"), k.M("#f4e9d8", "白い毛"), k.M("#2a2526", "鼻", { r: 0.3 })], [
    { c: [[0, 0.33, -0.17, 0.105], [0, 0.35, 0.1, 0.12]], b: "body" }, { e: [0, 0.3, 0.06, 0.085, 0.085, 0.12], m: 1, b: "body" }, { e: [0, 0.36, 0.17, 0.07, 0.09, 0.07], m: 1, b: "body" },
    { c: [[0, 0.38, 0.12, 0.08], [0, 0.48, 0.2, 0.068]], b: "neck" }, { e: [0, 0.53, 0.23, 0.095, 0.085, 0.09], b: "head" }, { e: [0.045, 0.5, 0.28, 0.05, 0.04, 0.045], m: 1, mx: 1, b: "head" },
    { c: [[0, 0.505, 0.28, 0.045], [0, 0.497, 0.35, 0.036]], m: 1, b: "head" }, { e: [0, 0.507, 0.385, 0.02, 0.015, 0.014], m: 2, k: 0.004, b: "head" },
    { e: [0.055, 0.625, 0.22, 0.034, 0.055, 0.012], rot: [0, 0, -0.35], mx: 1, k: 0.012, b: "earL" },
    { c: [[0.06, 0.3, 0.12, 0.042], [0.06, 0.14, 0.13, 0.034], [0.06, 0.035, 0.14, 0.03]], mx: 1, b: ["legFL", "footFL"] }, { e: [0.06, 0.022, 0.165, 0.032, 0.022, 0.04], m: 1, mx: 1, k: 0.01, b: "footFL" },
    { c: [[0.07, 0.33, -0.15, 0.06], [0.075, 0.2, -0.2, 0.04]], mx: 1, b: "legBL" }, { c: [[0.075, 0.2, -0.2, 0.034], [0.07, 0.035, -0.17, 0.028]], mx: 1, b: "footBL" }, { e: [0.07, 0.022, -0.145, 0.03, 0.022, 0.04], m: 1, mx: 1, k: 0.01, b: "footBL" },
    { c: [[0, 0.4, -0.25, 0.035], [0, 0.49, -0.28, 0.032], [0, 0.53, -0.22, 0.026], [0, 0.5, -0.17, 0.018]], k: 0.01, b: ["tail", "tail2", "tail2"] },
  ], { kDef: 0.025, h: 0.0075, extra: eyePair(k, 0.04, 0.55, 0.303, 0.013), bones: [
    ["body", "体", null, 0, 0.34, -0.03], ["neck", "首", "body", 0, 0.4, 0.12], ["head", "頭", "neck", 0, 0.5, 0.2], ["earL", "左耳", "head", 0.05, 0.6, 0.22, 1],
    ["legFL", "左前脚", "body", 0.06, 0.3, 0.12, 1], ["footFL", "左前脚の先", "legFL", 0.06, 0.14, 0.13, 1], ["legBL", "左後ろ脚", "body", 0.07, 0.33, -0.15, 1], ["footBL", "左後ろ脚の先", "legBL", 0.075, 0.2, -0.2, 1],
    ["tail", "しっぽ", "body", 0, 0.4, -0.25], ["tail2", "しっぽの先", "tail", 0, 0.49, -0.28],
  ] })],
  ["cat", "animal", "猫", (k) => clay(k, "cat", [k.M("#8d939c", "毛"), k.M("#f1f1ef", "白い毛"), k.M("#e89aa0", "鼻", { r: 0.3 })], [
    { e: [0, 0.1, -0.02, 0.1, 0.1, 0.12], b: "body" }, { e: [0, 0.2, 0.04, 0.068, 0.1, 0.07], b: "body" }, { e: [0, 0.19, 0.08, 0.045, 0.075, 0.04], m: 1, b: "body" }, { e: [0.065, 0.075, -0.01, 0.045, 0.07, 0.085], mx: 1, b: "legBL" },
    { c: [[0.035, 0.2, 0.08, 0.026], [0.037, 0.03, 0.1, 0.022]], mx: 1, b: "legFL" }, { e: [0.037, 0.016, 0.115, 0.024, 0.016, 0.03], m: 1, mx: 1, k: 0.008, b: "legFL" },
    { e: [0, 0.33, 0.06, 0.082, 0.07, 0.072], b: "head" }, { e: [0.04, 0.31, 0.1, 0.045, 0.035, 0.035], mx: 1, b: "head" }, { e: [0.014, 0.305, 0.12, 0.022, 0.02, 0.02], m: 1, mx: 1, k: 0.008, b: "head" },
    { e: [0, 0.322, 0.133, 0.009, 0.007, 0.006], m: 2, k: 0.003, b: "head" }, { c: [[0.045, 0.375, 0.05, 0.03], [0.065, 0.44, 0.045, 0.004]], f: [1, 1, 0.4], mx: 1, k: 0.012, b: "earL" },
    { c: [[0, 0.05, -0.12, 0.022], [0.08, 0.025, -0.12, 0.021], [0.13, 0.022, -0.03, 0.02], [0.11, 0.022, 0.06, 0.017]], k: 0.008, b: ["tail", "tail2", "tail2"] },
  ], { kDef: 0.02, h: 0.0055, extra: eyePair(k, 0.036, 0.345, 0.121, 0.014, "#3a3020"), bones: [
    ["body", "体", null, 0, 0.12, 0], ["head", "頭", "body", 0, 0.27, 0.06], ["earL", "左耳", "head", 0.045, 0.37, 0.05, 1],
    ["legFL", "左前脚", "body", 0.035, 0.2, 0.08, 1], ["legBL", "左後ろ脚", "body", 0.065, 0.1, -0.01, 1],
    ["tail", "しっぽ", "body", 0, 0.05, -0.12], ["tail2", "しっぽの先", "tail", 0.08, 0.025, -0.12],
  ] })],
  ["rabbit", "animal", "うさぎ", (k) => clay(k, "rabbit", [k.M("#f2efe8", "毛"), k.M("#efb3b8", "耳の中")], [
    { e: [0, 0.1, -0.02, 0.09, 0.095, 0.11], b: "body" }, { e: [0, 0.15, 0.04, 0.06, 0.07, 0.06], b: "body" }, { e: [0, 0.225, 0.07, 0.06, 0.056, 0.065], b: "head" }, { e: [0.03, 0.21, 0.1, 0.035, 0.03, 0.03], mx: 1, b: "head" },
    { e: [0, 0.218, 0.132, 0.008, 0.006, 0.005], m: 1, k: 0.003, b: "head" }, { c: [[0.022, 0.265, 0.05, 0.02], [0.032, 0.34, 0.035, 0.022], [0.04, 0.4, 0.025, 0.012]], f: [1, 1, 0.4], mx: 1, k: 0.012, b: "earL" },
    { e: [0.031, 0.335, 0.044, 0.011, 0.045, 0.004], rot: [-0.2, 0, -0.12], m: 1, mx: 1, k: 0, b: "earL" },
    { c: [[0.03, 0.12, 0.08, 0.02], [0.03, 0.02, 0.1, 0.018]], mx: 1, b: "legFL" }, { e: [0.055, 0.018, 0.01, 0.026, 0.018, 0.07], mx: 1, b: "legBL" }, { e: [0, 0.08, -0.125, 0.032, 0.032, 0.028], b: "tail" },
  ], { kDef: 0.018, h: 0.0052, extra: eyePair(k, 0.035, 0.235, 0.115, 0.011, "#5a1a22"), bones: [
    ["body", "体", null, 0, 0.1, -0.01], ["head", "頭", "body", 0, 0.19, 0.06], ["earL", "左耳", "head", 0.022, 0.265, 0.05, 1],
    ["legFL", "左前脚", "body", 0.03, 0.12, 0.08, 1], ["legBL", "左後ろ脚", "body", 0.055, 0.05, -0.02, 1], ["tail", "しっぽ", "body", 0, 0.08, -0.11],
  ] })],
  ["bird", "animal", "小鳥", (k) => clay(k, "bird", [k.M("#5aa0e0", "羽"), k.M("#f4f1ea", "おなか"), k.M("#f2a43a", "くちばし", { r: 0.4 })], [
    { e: [0, 0.07, 0, 0.045, 0.044, 0.06], rot: [0.35, 0, 0], b: "body" }, { e: [0, 0.06, 0.015, 0.038, 0.038, 0.048], rot: [0.35, 0, 0], m: 1, b: "body" }, { e: [0, 0.118, 0.03, 0.036, 0.034, 0.036], b: "head" },
    { c: [[0, 0.114, 0.062, 0.009], [0, 0.111, 0.082, 0.002]], m: 2, k: 0.003, b: "head" }, { c: [[0, 0.07, -0.05, 0.016], [0, 0.085, -0.11, 0.01]], f: [1, 0.3, 1], k: 0.01, b: "tail" },
    { e: [0.04, 0.075, -0.012, 0.01, 0.03, 0.05], rot: [0.35, 0, 0], mx: 1, k: 0.006, b: "wingL" }, { c: [[0.012, 0.035, 0.0, 0.004], [0.012, 0.0, 0.008, 0.003]], m: 2, mx: 1, k: 0.002, b: "legL" },
  ], { kDef: 0.01, h: 0.003, extra: eyePair(k, 0.022, 0.125, 0.057, 0.0065), bones: [
    ["body", "体", null, 0, 0.07, 0], ["head", "頭", "body", 0, 0.1, 0.025], ["wingL", "左の翼", "body", 0.035, 0.09, 0.01, 1], ["tail", "しっぽ", "body", 0, 0.07, -0.04], ["legL", "左脚", "body", 0.012, 0.04, 0, 1],
  ] })],
  ["fish", "animal", "魚", (k) => clay(k, "fish", [k.M("#f08a3c", "うろこ"), k.M("#f8d9b8", "おなか"), k.M("#f5a35a", "ひれ")], [
    { e: [0, 0.13, 0, 0.042, 0.075, 0.14], split: [2, -0.05, "tail", "body"] }, { e: [0, 0.1, 0.01, 0.038, 0.05, 0.11], m: 1, split: [2, -0.05, "tail", "body"] },
    { c: [[0, 0.13, -0.12, 0.012], [0, 0.18, -0.21, 0.014]], f: [0.35, 1, 1], m: 2, k: 0.01, b: "fin" }, { c: [[0, 0.13, -0.12, 0.012], [0, 0.08, -0.21, 0.014]], f: [0.35, 1, 1], m: 2, k: 0.01, b: "fin" }, { e: [0, 0.13, -0.18, 0.007, 0.05, 0.035], m: 2, k: 0.01, b: "fin" },
    { e: [0, 0.2, -0.03, 0.008, 0.035, 0.06], rot: [0.35, 0, 0], m: 2, k: 0.012, b: "body" }, { e: [0.042, 0.11, 0.04, 0.006, 0.02, 0.03], rot: [0, 0.4, 0.3], m: 2, mx: 1, k: 0.006, b: "finL" },
  ], { kDef: 0.015, h: 0.0038, extra: eyePair(k, 0.031, 0.145, 0.09, 0.011), bones: [
    ["body", "体", null, 0, 0.13, 0.03], ["tail", "しっぽ", "body", 0, 0.13, -0.05], ["fin", "尾びれ", "tail", 0, 0.13, -0.12], ["finL", "左の胸びれ", "body", 0.04, 0.11, 0.035, 1],
  ] })],
  ["bear", "animal", "クマ", (k) => clay(k, "bear", [k.M("#6b4a32", "毛"), k.M("#a5815f", "口元"), k.M("#1c1614", "鼻", { r: 0.3 })], [
    { e: [0, 0.47, -0.02, 0.22, 0.22, 0.34], b: "body" }, { e: [0, 0.58, 0.12, 0.17, 0.13, 0.15], b: "body" }, { c: [[0, 0.55, 0.25, 0.15], [0, 0.58, 0.36, 0.14]], b: "neck" }, { e: [0, 0.6, 0.42, 0.15, 0.14, 0.14], b: "head" },
    { c: [[0, 0.56, 0.5, 0.07], [0, 0.55, 0.58, 0.06]], m: 1, b: "head" }, { e: [0, 0.57, 0.635, 0.03, 0.022, 0.018], m: 2, k: 0.005, b: "head" }, { e: [0.105, 0.725, 0.38, 0.048, 0.048, 0.022], mx: 1, k: 0.015, b: "earL" },
    { c: [[0.12, 0.4, 0.2, 0.09], [0.12, 0.2, 0.22, 0.075], [0.12, 0.05, 0.23, 0.07]], mx: 1, b: ["legFL", "footFL"] }, { c: [[0.13, 0.42, -0.22, 0.1], [0.13, 0.2, -0.24, 0.08], [0.13, 0.05, -0.22, 0.072]], mx: 1, b: ["legBL", "footBL"] },
    { e: [0.12, 0.035, 0.26, 0.07, 0.035, 0.085], mx: 1, k: 0.02, b: "footFL" }, { e: [0.13, 0.035, -0.19, 0.072, 0.035, 0.085], mx: 1, k: 0.02, b: "footBL" }, { e: [0, 0.52, -0.35, 0.04, 0.04, 0.035], b: "tail" },
  ], { kDef: 0.05, h: 0.015, extra: eyePair(k, 0.065, 0.63, 0.532, 0.016), bones: [
    ["body", "体", null, 0, 0.47, 0], ["neck", "首", "body", 0, 0.57, 0.24], ["head", "頭", "neck", 0, 0.6, 0.37], ["earL", "左耳", "head", 0.1, 0.7, 0.38, 1],
    ["legFL", "左前脚", "body", 0.12, 0.42, 0.2, 1], ["footFL", "左前脚の先", "legFL", 0.12, 0.2, 0.22, 1], ["legBL", "左後ろ脚", "body", 0.13, 0.44, -0.22, 1], ["footBL", "左後ろ脚の先", "legBL", 0.13, 0.2, -0.24, 1],
    ["tail", "しっぽ", "body", 0, 0.52, -0.33],
  ] })],
  ["penguin", "animal", "ペンギン", (k) => clay(k, "penguin", [k.M("#222831", "背中"), k.M("#f5f5f0", "おなか"), k.M("#f2a43a", "くちばし", { r: 0.4 })], [
    { e: [0, 0.28, 0, 0.16, 0.26, 0.14], b: "body" }, { e: [0, 0.26, 0.035, 0.13, 0.22, 0.12], m: 1, b: "body" }, { e: [0, 0.54, 0.01, 0.115, 0.1, 0.105], k: 0.05, b: "head" }, { e: [0, 0.525, 0.06, 0.085, 0.065, 0.06], m: 1, k: 0.02, b: "head" },
    { c: [[0, 0.52, 0.1, 0.022], [0, 0.505, 0.16, 0.005]], m: 2, k: 0.006, b: "head" }, { c: [[0.15, 0.38, 0, 0.04], [0.2, 0.18, 0.02, 0.022]], f: [0.35, 1, 1], mx: 1, k: 0.02, b: "wingL" },
    { e: [0.06, 0.012, 0.07, 0.045, 0.012, 0.06], m: 2, mx: 1, k: 0.01, b: "footL" },
  ], { kDef: 0.03, h: 0.0085, extra: eyePair(k, 0.042, 0.55, 0.113, 0.012), bones: [
    ["body", "体", null, 0, 0.25, 0], ["head", "頭", "body", 0, 0.45, 0.01], ["wingL", "左の翼", "body", 0.14, 0.4, 0, 1], ["footL", "左足", "body", 0.06, 0.03, 0.05, 1],
  ] })],
  ["horse", "animal", "馬", (k) => clay(k, "horse", [k.M("#8a5a35", "毛"), k.M("#2b1e14", "たてがみ"), k.M("#3a3a3a", "ひづめ")], [
    { c: [[0, 1.1, -0.45, 0.3], [0, 1.12, 0.0, 0.32], [0, 1.18, 0.38, 0.31]], b: "body" }, { c: [[0, 1.3, 0.46, 0.23], [0, 1.55, 0.62, 0.16], [0, 1.74, 0.72, 0.11]], b: "neck" }, { e: [0, 1.66, 0.84, 0.085, 0.1, 0.075], rot: [-0.6, 0, 0], k: 0.04, b: "head" },
    { c: [[0, 1.78, 0.74, 0.11], [0, 1.66, 0.9, 0.085], [0, 1.56, 1.02, 0.07]], b: "head" }, { c: [[0.06, 1.86, 0.7, 0.025], [0.07, 1.96, 0.68, 0.006]], f: [1, 1, 0.6], mx: 1, k: 0.01, b: "head" },
    { c: [[0, 1.9, 0.69, 0.03], [0, 1.72, 0.6, 0.04], [0, 1.5, 0.48, 0.045], [0, 1.35, 0.36, 0.035]], f: [0.4, 1, 1], m: 1, k: 0.015, b: ["head", "neck", "neck"] },
    // 前脚: 肩の筋肉 → 太い前腕 → ひざのふくらみ → 細い管骨 → 球節 → 前へ傾いたつなぎ → ひづめ
    { c: [[0.15, 1.12, 0.36, 0.14], [0.16, 0.86, 0.4, 0.1], [0.16, 0.62, 0.38, 0.07]], mx: 1, k: 0.05, b: ["legFL", "legFL"] }, { e: [0.16, 0.56, 0.385, 0.062, 0.06, 0.06], mx: 1, k: 0.02, b: "footFL" },
    { c: [[0.16, 0.52, 0.385, 0.046], [0.16, 0.2, 0.38, 0.042]], mx: 1, k: 0.02, b: "footFL" }, { e: [0.16, 0.16, 0.39, 0.052, 0.05, 0.055], mx: 1, k: 0.015, b: "hoofFL" },
    { c: [[0.16, 0.14, 0.395, 0.042], [0.16, 0.07, 0.43, 0.04]], mx: 1, k: 0.012, b: "hoofFL" }, { c: [[0.16, 0.075, 0.43, 0.05], [0.16, 0.01, 0.45, 0.064]], m: 2, mx: 1, k: 0.006, b: "hoofFL" },
    // 後ろ脚: 太もも → すね(後ろへ) → 飛節(後ろへ突き出る) → 管骨 → 球節 → ひづめ
    { c: [[0.16, 1.12, -0.42, 0.18], [0.17, 0.82, -0.47, 0.13], [0.165, 0.64, -0.55, 0.08]], mx: 1, k: 0.05, b: ["legBL", "legBL"] }, { e: [0.16, 0.58, -0.565, 0.058, 0.066, 0.062], mx: 1, k: 0.02, b: "footBL" },
    { c: [[0.16, 0.54, -0.555, 0.046], [0.16, 0.2, -0.5, 0.042]], mx: 1, k: 0.02, b: "footBL" }, { e: [0.16, 0.16, -0.495, 0.052, 0.05, 0.055], mx: 1, k: 0.015, b: "hoofBL" },
    { c: [[0.16, 0.14, -0.49, 0.042], [0.16, 0.07, -0.46, 0.04]], mx: 1, k: 0.012, b: "hoofBL" }, { c: [[0.16, 0.075, -0.46, 0.05], [0.16, 0.01, -0.44, 0.064]], m: 2, mx: 1, k: 0.006, b: "hoofBL" },
    { c: [[0, 1.22, -0.65, 0.05], [0, 1.05, -0.75, 0.06], [0, 0.7, -0.72, 0.05], [0, 0.5, -0.7, 0.03]], m: 1, k: 0.02, b: ["tail", "tail2", "tail2"] },
  ], { kDef: 0.06, h: 0.024, extra: eyePair(k, 0.1, 1.74, 0.8, 0.021), bones: [
    ["body", "体", null, 0, 1.12, 0], ["neck", "首", "body", 0, 1.3, 0.45], ["head", "頭", "neck", 0, 1.72, 0.72],
    ["legFL", "左前脚", "body", 0.15, 1.0, 0.38, 1], ["footFL", "左前脚の先", "legFL", 0.16, 0.56, 0.385, 1], ["hoofFL", "左前のひづめ", "footFL", 0.16, 0.16, 0.39, 1],
    ["legBL", "左後ろ脚", "body", 0.16, 1.0, -0.44, 1], ["footBL", "左後ろ脚の先", "legBL", 0.16, 0.58, -0.565, 1], ["hoofBL", "左後ろのひづめ", "footBL", 0.16, 0.16, -0.495, 1],
    ["tail", "しっぽ", "body", 0, 1.22, -0.65], ["tail2", "しっぽの先", "tail", 0, 1.05, -0.75],
  ] })],
  ["sheep", "animal", "羊", (k) => {
    // 毛は細かい不規則なもこもこ(wn)。顔・脚は黒く、顔は鼻先が前へのびる。耳は横に垂れる
    const W = [0.018, 38];
    return clay(k, "sheep", [k.M("#efe9dc", "毛", { r: 0.95 }), k.M("#2b2623", "顔", { r: 0.6 }), k.M("#1a1614", "ひづめ", { r: 0.4 })], [
      { e: [0, 0.51, -0.02, 0.215, 0.2, 0.34], wn: W, b: "body" }, { e: [0, 0.55, 0.2, 0.16, 0.17, 0.14], wn: W, k: 0.06, b: "neck" },
      { e: [0, 0.53, -0.35, 0.045, 0.075, 0.04], rot: [-0.35, 0, 0], wn: W, k: 0.03, b: "tail" },
      // 頭: 頭の骨 → 前へ下がる鼻先。頭の上は毛の帽子
      { e: [0, 0.69, 0.37, 0.07, 0.075, 0.08], m: 1, k: 0.03, b: "head" }, { c: [[0, 0.68, 0.4, 0.062], [0, 0.61, 0.49, 0.042]], m: 1, k: 0.03, b: "head" },
      { e: [0, 0.605, 0.505, 0.038, 0.03, 0.022], m: 1, k: 0.015, b: "head" },
      { e: [0, 0.74, 0.34, 0.08, 0.055, 0.075], wn: W, k: 0.03, b: "head" },
      { e: [0.085, 0.695, 0.36, 0.055, 0.016, 0.028], rot: [0, 0.25, -0.45], m: 1, mx: 1, k: 0.01, b: "earL" },
      // 脚: 付け根は毛の中、下は細く黒い。前脚はひざ、後ろ脚はかかとが後ろへ出る。先は小さなひづめ
      { e: [0.1, 0.38, 0.19, 0.07, 0.1, 0.07], wn: W, k: 0.04, mx: 1, b: "legFL" }, { e: [0.1, 0.38, -0.22, 0.075, 0.11, 0.08], wn: W, k: 0.04, mx: 1, b: "legBL" },
      { c: [[0.1, 0.34, 0.2, 0.034], [0.1, 0.2, 0.21, 0.027]], m: 1, mx: 1, k: 0.01, b: "legFL" }, { c: [[0.1, 0.2, 0.21, 0.029], [0.1, 0.05, 0.215, 0.022]], m: 1, mx: 1, k: 0.01, b: "footFL" },
      { c: [[0.1, 0.34, -0.23, 0.036], [0.1, 0.21, -0.265, 0.028]], m: 1, mx: 1, k: 0.01, b: "legBL" }, { c: [[0.1, 0.21, -0.265, 0.029], [0.1, 0.05, -0.245, 0.022]], m: 1, mx: 1, k: 0.01, b: "footBL" },
      { e: [0.1, 0.02, 0.222, 0.027, 0.018, 0.033], m: 2, mx: 1, k: 0.006, b: "footFL" }, { e: [0.1, 0.02, -0.238, 0.027, 0.018, 0.033], m: 2, mx: 1, k: 0.006, b: "footBL" },
    ], { kDef: 0.03, h: 0.0075, extra: eyePair(k, 0.058, 0.695, 0.415, 0.011, "#2a1a10"), bones: [
      ["body", "体", null, 0, 0.51, 0], ["neck", "首", "body", 0, 0.57, 0.2], ["head", "頭", "neck", 0, 0.67, 0.34], ["earL", "左耳", "head", 0.07, 0.7, 0.36, 1],
      ["legFL", "左前脚", "body", 0.1, 0.4, 0.2, 1], ["footFL", "左前脚の先", "legFL", 0.1, 0.2, 0.21, 1], ["legBL", "左後ろ脚", "body", 0.1, 0.4, -0.22, 1], ["footBL", "左後ろ脚の先", "legBL", 0.1, 0.21, -0.265, 1],
      ["tail", "しっぽ", "body", 0, 0.55, -0.33],
    ] });
  }],
  ["duck", "animal", "アヒル", (k) => clay(k, "duck", [k.M("#f7f4ec", "羽"), k.M("#f2a43a", "くちばし", { r: 0.4 })], [
    { e: [0, 0.13, 0, 0.11, 0.09, 0.15], b: "body" }, { c: [[0, 0.15, -0.12, 0.05], [0, 0.2, -0.18, 0.015]], b: "tail" }, { c: [[0, 0.17, 0.08, 0.05], [0, 0.27, 0.1, 0.045]], b: "neck" }, { e: [0, 0.3, 0.1, 0.068, 0.065, 0.072], b: "head" },
    { c: [[0, 0.285, 0.155, 0.028], [0, 0.28, 0.225, 0.024]], f: [1, 0.4, 1], m: 1, k: 0.006, b: "head" }, { e: [0.095, 0.15, -0.02, 0.025, 0.06, 0.11], rot: [0.15, 0, 0], mx: 1, k: 0.01, b: "wingL" },
    { c: [[0.045, 0.06, 0.02, 0.012], [0.045, 0.008, 0.03, 0.01]], m: 1, mx: 1, k: 0.004, b: "legL" }, { e: [0.045, 0.008, 0.045, 0.03, 0.008, 0.04], m: 1, mx: 1, k: 0.004, b: "legL" },
  ], { kDef: 0.025, h: 0.006, extra: eyePair(k, 0.045, 0.315, 0.147, 0.0095), bones: [
    ["body", "体", null, 0, 0.13, 0], ["tail", "しっぽ", "body", 0, 0.15, -0.12], ["neck", "首", "body", 0, 0.17, 0.08], ["head", "頭", "neck", 0, 0.27, 0.1],
    ["wingL", "左の翼", "body", 0.09, 0.16, 0.04, 1], ["legL", "左脚", "body", 0.045, 0.07, 0.02, 1],
  ] })],

  // ---------------------------------------------------------------- 小物
  ["hose", "prop", "ホース", (k) => { const pts = []; for (let i = 0; i <= 80; i++) { const a = i * 0.32, r = 0.25 + i * 0.0025; pts.push([Math.cos(a) * r, 0.03 + (i % 2) * 0.002, Math.sin(a) * r]); } pts.push([0.7, 0.03, 0.3], [1.0, 0.03, 0.6]);
    return k.G(k.Tube(pts, 0.02, k.M("#3fa34d", "ホース"), 400), k.C(0.025, 0.02, 0.08, k.M("#f2c84b", "口"), 1.02, 0.03, 0.63, 12, Math.PI / 2, 0, -0.7)); }],
  ["rope", "prop", "ロープ", (k) => { const pts = []; for (let i = 0; i <= 60; i++) { const a = i * 0.45; pts.push([Math.cos(a) * 0.2, 0.02 + i * 0.004, Math.sin(a) * 0.2]); } return k.Tube(pts, 0.018, k.M("#c9a66b", "ロープ"), 300); }],
  ["bottle", "prop", "瓶", (k) => k.G(k.Lathe([[0, 0], [0.036, 0], [0.04, 0.006], [0.04, 0.15], [0.036, 0.175], [0.022, 0.205], [0.015, 0.23], [0.015, 0.252], [0.018, 0.256], [0.018, 0.262], [0.013, 0.262], [0.013, 0.012], [0.032, 0.008], [0, 0.012]], k.M("#4a8f5c", "ガラス", { a: 0.7, r: 0.05, ds: true }), 40), k.C(0.03, 0.03, 0.07, k.M("#f2ead8", "ラベル", { r: 0.8 }), 0, 0.085, 0, 40), k.C(0.019, 0.019, 0.016, k.M("#c9a347", "ふた", { m: 0.7, r: 0.35 }), 0, 0.268, 0, 24))],
  ["cup", "prop", "コップ", (k) => k.Lathe([[0, 0], [0.028, 0], [0.031, 0.003], [0.04, 0.108], [0.0395, 0.112], [0.0365, 0.112], [0.028, 0.016], [0.022, 0.012], [0, 0.012]], k.M("#cfe8f5", "ガラス", { a: 0.45, r: 0.05, ds: true }), 48)],
  ["mug", "prop", "マグカップ", (k) => { const m = k.M("#f2efe8", "陶器"); return k.G(k.Lathe([[0, 0], [0.04, 0], [0.04, 0.09], [0.035, 0.09], [0.035, 0.008], [0, 0.008]], m), k.Tor(0.025, 0.007, m, 0.045, 0.05, 0, 0, 0, 0, Math.PI * 2)); }],
  ["plate", "prop", "皿", (k) => k.Lathe([[0, 0.006], [0.064, 0.006], [0.067, 0], [0.074, 0], [0.077, 0.006], [0.105, 0.015], [0.12, 0.021], [0.125, 0.026], [0.121, 0.028], [0.104, 0.021], [0.07, 0.012], [0, 0.012]], k.M("#ffffff", "陶器", { r: 0.25 }), 48)],
  // 本: 表紙の板 2 枚(紙より少し大きい)・丸い背・紙の束・背の金の帯
  ["book", "prop", "本", (k) => { const cv = k.M("#4f81bd", "表紙", { r: 0.55 }), pg = k.M("#f6f2e6", "紙", { r: 0.95 }), au = k.M("#c9a347", "金の帯", { m: 0.7, r: 0.35 }), W = 0.15, D = 0.21, T = 0.032, b = 0.0035;
    return k.G(k.B(W, b, D, cv, 0.003, b / 2, 0), k.B(W, b, D, cv, 0.003, T - b / 2, 0), k.C(T / 2, T / 2, D, cv, -W / 2 + 0.003, T / 2, 0, 20, Math.PI / 2), k.B(W - 0.01, T - 2 * b, D - 0.01, pg, 0.005, T / 2, 0),
      ...[-1, 1].map((sg) => k.C(T / 2 + 0.0012, T / 2 + 0.0012, 0.008, au, -W / 2 + 0.003, T / 2, sg * D * 0.36, 20, Math.PI / 2))); }],
  // 雨: 幅 3 m・高さ 3 m の中に降る雨の筋(斜めに少し流れる)と、地面の波紋。人物を「ぬれ・よごれ」でぬらすと合わせて使える
  ["rain", "nature", "雨", (k) => {
    const T = k.THREE, R = k.rnd(7), n = 900, ln = 0.16, geo = new T.CylinderGeometry(0.0012, 0.0012, ln, 3, 1, true), m = new T.MeshBasicMaterial({ color: "#cfe3ff", transparent: true, opacity: 0.42, depthWrite: false });
    m.name = "雨"; const im = new T.InstancedMesh(geo, m, n), mx = new T.Matrix4(), q = new T.Quaternion().setFromEuler(new T.Euler(0, 0, 0.12)), sc = new T.Vector3(1, 1, 1);
    for (let i = 0; i < n; i++) { sc.y = 0.6 + R() * 0.9; mx.compose(new T.Vector3((R() - 0.5) * 3, 0.1 + R() * 3, (R() - 0.5) * 3), q, sc); im.setMatrixAt(i, mx); }
    const rp = new T.MeshBasicMaterial({ color: "#dbe9ff", transparent: true, opacity: 0.35, depthWrite: false }); rp.name = "波紋";
    const g = k.G(im);
    for (let i = 0; i < 60; i++) { const r = 0.02 + R() * 0.06, t = k.Tor(r, 0.0015, rp, (R() - 0.5) * 3, 0.002, (R() - 0.5) * 3, Math.PI / 2); g.add(t); }
    g.userData.noShadow = true;
    return g;
  }],
  // 食べ物(人物の手にも持たせられる): 横に寝かせて置く
  ["food_sausage", "prop", "フランクフルト", (k) => { const o = FOOD.sausage(k, 0.18, k.M("#b5532c", "ソーセージ", { r: 0.45 })); o.rotation.z = -Math.PI / 2; o.position.set(-0.05, 0.016, 0); return k.G(o); }],
  ["food_banana", "prop", "バナナ", (k) => { const o = FOOD.banana(k, 0.18, k.M("#f2cf3b", "皮", { r: 0.55 })); o.rotation.z = -Math.PI / 2; o.position.set(-0.05, 0.022, 0); return k.G(o); }],
  ["food_lollipop", "prop", "棒付きキャンディ", (k) => { const o = FOOD.lollipop(k, 0.18, k.M("#f06292", "飴", { r: 0.2 })); o.rotation.x = -Math.PI / 2; o.position.set(0, 0.009, 0.12); return k.G(o); }],
  ["food_candy", "prop", "包み飴", (k) => { const o = FOOD.candy(k, 0.18, k.M("#ff8fb1", "飴", { r: 0.2 })); o.position.set(0, 0.021 - 0.036, 0); return k.G(o); }],
  // バランスボール: 直径 60 cm(下が床)。つなぎ目の線と空気の口
  ["exball", "prop", "バランスボール", (k) => { const m = k.M("#6fa8dc", "ボール", { r: 0.35 }), ln = k.M("#4f86b8", "つなぎ目", { r: 0.4 });
    return k.G(k.S(0.3, m, 0, 0.3, 0, 1, 1, 1, 48), k.Tor(0.3005, 0.0025, ln, 0, 0.3, 0, 0, 0, 0), k.Tor(0.3005, 0.0025, ln, 0, 0.3, 0, Math.PI / 2, 0, 0), k.C(0.012, 0.014, 0.012, ln, 0.212, 0.512, 0, 12, 0, 0, -Math.PI / 4)); }, { press: { on: true, hard: 0.15, strength: 0.5 } }],
  // ヨガマット: 長さ 183 cm・幅 61 cm・厚さ 6 mm(よくある大きさ)。角は丸く、縁は少し丸める。
  // 上の面に、体の位置を合わせる目安の線(真ん中の線と、横の線 2 本)を薄く入れる
  ["exmat", "prop", "ヨガマット", (k) => {
    const L = 1.83, Wd = 0.61, T = 0.006, r = 0.03, m = k.M("#7d8fc9", "マット", { r: 0.85 }), ln = k.M("#93a3d6", "目安の線", { r: 0.85 }), sh = new k.THREE.Shape();
    sh.moveTo(-Wd / 2 + r, -L / 2); sh.lineTo(Wd / 2 - r, -L / 2); sh.quadraticCurveTo(Wd / 2, -L / 2, Wd / 2, -L / 2 + r); sh.lineTo(Wd / 2, L / 2 - r); sh.quadraticCurveTo(Wd / 2, L / 2, Wd / 2 - r, L / 2);
    sh.lineTo(-Wd / 2 + r, L / 2); sh.quadraticCurveTo(-Wd / 2, L / 2, -Wd / 2, L / 2 - r); sh.lineTo(-Wd / 2, -L / 2 + r); sh.quadraticCurveTo(-Wd / 2, -L / 2, -Wd / 2 + r, -L / 2);
    const top = T + 0.0004;
    return k.G(k.Ext(sh, T - 0.002, m, 0.001, 0, T / 2, 0, -Math.PI / 2), k.B(0.004, 0.0004, L - 0.12, ln, 0, top, 0), ...[-1, 1].map((sg) => k.B(Wd - 0.08, 0.0004, 0.004, ln, 0, top, sg * L * 0.2)));
  }],
  ["umbrella", "prop", "傘", (k) => { const cl = k.M("#3d7fd8", "布", { ds: true, r: 0.6 }), mt = k.M("#555b63", "骨", { m: 0.6, r: 0.35 }), hd = k.M("#6b4a2f", "柄", { r: 0.5 });
    const R = 0.5, g = new k.THREE.SphereGeometry(R * 1.25, 64, 12, 0, Math.PI * 2, 0, 0.92), P = g.attributes.position;
    for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i), a = Math.atan2(z, x), q = 1 - 0.06 * Math.pow(Math.abs(Math.cos(a * 4)), 6) * (Math.hypot(x, z) / R); P.setXYZ(i, x * q, P.getY(i), z * q); }
    g.computeVertexNormals();
    const top = 0.85 + 0.25;
    return k.G(k.mesh(g, cl, 0, top - R * 1.25, 0), ...Array.from({ length: 8 }, (_, i) => { const a = (i * Math.PI) / 4; return k.Tube([[0, top, 0], [Math.cos(a) * 0.3, top - 0.08, Math.sin(a) * 0.3], [Math.cos(a) * 0.49, top - 0.25, Math.sin(a) * 0.49]], 0.004, mt, 16); }),
      k.C(0.008, 0.008, 0.95, mt, 0, 0.6, 0, 10), k.K(0.01, 0.06, mt, 0, top + 0.03, 0, 10), k.Tube([[0, 0.16, 0], [0, 0.06, 0], [0.025, 0.02, 0], [0.06, 0.04, 0]], 0.013, hd, 24)); }],
  ["balloon", "prop", "風船", (k) => k.G(k.S(0.15, k.M("#ff5d73", "風船", { r: 0.3 }), 0, 1.4, 0, 1, 1.18, 1), k.K(0.02, 0.03, k.M("#ff5d73", "風船"), 0, 1.22, 0, 8, Math.PI), k.Tube([[0, 1.2, 0], [0.03, 0.8, 0], [-0.02, 0.4, 0], [0, 0.0, 0]], 0.002, k.M("#eeeeee", "ひも")))],
  ["ball", "prop", "ボール", (k) => k.G(k.S(0.11, k.M("#f2f2f2", "白", { r: 0.5 }), 0, 0.11, 0, 1, 1, 1, 32), ...[[0, 1, 0], [0.9, 0.3, 0.3], [-0.6, 0.2, 0.75], [0.1, -0.2, 0.97], [-0.8, 0.4, -0.4], [0.4, 0.3, -0.85]].map(([x, y, z]) => { const v = new k.THREE.Vector3(x, y, z).normalize().multiplyScalar(0.105), m = k.C(0.04, 0.04, 0.012, k.M("#222", "黒"), v.x, 0.11 + v.y, v.z, 5); m.lookAt(v.x * 3, 0.11 + v.y * 3, v.z * 3); m.rotateX(Math.PI / 2); return m; }))],
  // 剣: 刃(中に溝)・反ったつば・巻いた握り・柄頭
  ["sword", "prop", "剣", (k) => { const st = k.M("#d8dde3", "刃", { m: 0.9, r: 0.18 }), au = k.M("#c9a347", "つば", { m: 0.7, r: 0.3 }), gr = k.M("#3a2a1f", "柄", { r: 0.7 }), fl = k.M("#aeb6bf", "刃の溝", { m: 0.9, r: 0.25 });
    return k.G(k.Ext([[-0.026, 0], [0.026, 0], [0.024, 0.62], [0.012, 0.72], [0, 0.78], [-0.012, 0.72], [-0.024, 0.62]], 0.004, st, 0.0025, 0, 0.22, 0),
      ...[-1, 1].map((sg) => k.B(0.008, 0.5, 0.001, fl, 0, 0.5, sg * 0.0045)),
      k.Tube([[-0.11, 0.24, 0], [-0.06, 0.215, 0], [0, 0.21, 0], [0.06, 0.215, 0], [0.11, 0.24, 0]], 0.011, au, 24), k.S(0.016, au, -0.112, 0.242, 0), k.S(0.016, au, 0.112, 0.242, 0),
      k.C(0.015, 0.017, 0.17, gr, 0, 0.12, 0, 14), ...Array.from({ length: 7 }, (_, i) => k.Tor(0.0165, 0.0035, gr, 0, 0.05 + i * 0.022, 0, Math.PI / 2)), k.S(0.026, au, 0, 0.02, 0, 1, 0.85, 1)); }],
  ["bucket", "prop", "バケツ", (k) => k.G(k.Lathe([[0, 0], [0.12, 0], [0.123, 0.006], [0.15, 0.27], [0.156, 0.275], [0.156, 0.285], [0.146, 0.285], [0.116, 0.012], [0, 0.012]], k.M("#4f9bff", "本体", { ds: true, r: 0.45 }), 48), ...[0.09, 0.18].map((y) => k.Tor(0.12 + y * 0.1, 0.003, k.M("#3f86e8", "ふち"), 0, y, 0, Math.PI / 2)), ...[-1, 1].map((sg) => k.C(0.01, 0.01, 0.012, k.M(METAL, "金具", { m: 0.7 }), sg * 0.152, 0.25, 0, 12, 0, 0, Math.PI / 2)), k.Tor(0.152, 0.004, k.M(METAL, "取っ手", { m: 0.7, r: 0.3 }), 0, 0.25, 0, 0, 0, 0, Math.PI))],
  ["barrel", "prop", "樽", (k) => k.G(k.Lathe([[0, 0], [0.24, 0], [0.29, 0.2], [0.3, 0.4], [0.29, 0.6], [0.24, 0.8], [0, 0.8]], k.M("#8a5f3c", "木")), ...[0.08, 0.25, 0.55, 0.72].map((y) => k.Tor(y < 0.4 ? 0.27 + (y - 0.08) * 0.15 : 0.27 + (0.72 - y) * 0.15, 0.008, k.M("#444", "金属", { m: 0.6 }), 0, y, 0, Math.PI / 2)))],
  // 車: 横から見た形を角を丸めて押し出した車体・窓・タイヤとホイール・ライト・バンパー(おもちゃのような丸み)
  ["car", "prop", "車", (k) => { const b = k.M("#d8453b", "車体", { r: 0.3, m: 0.35 }), t = k.M("#222", "タイヤ", { r: 0.85 }), wh = k.M("#c8ccd2", "ホイール", { m: 0.8, r: 0.3 }), g = k.M("#9fc6e6", "窓", { r: 0.08, m: 0.2 }), lt = k.M("#fff6d0", "ライト", { r: 0.2 }), rl = k.M("#c22", "後ろのライト", { r: 0.3 }), bp = k.M("#3a3d42", "バンパー", { r: 0.6 });
    const side = [[-2.0, 0.25], [2.0, 0.25], [2.05, 0.55], [1.95, 0.8], [1.0, 0.88], [0.55, 1.32], [-0.9, 1.35], [-1.55, 0.95], [-2.0, 0.85], [-2.05, 0.5]];
    const body = k.Ext(side, 1.5, b, 0.09, 0, 0, 0, 0, -Math.PI / 2);
    const win = k.Ext([[0.45, 0.95], [0.3, 1.25], [-0.82, 1.28], [-1.35, 0.95]], 1.7, g, 0.01, 0, 0, 0, 0, -Math.PI / 2);
    // 前と後ろのガラス(屋根の前後の斜めの面に貼る。車体は角を丸めた分だけふくらむので、その外に置く)
    const fw = k.B(1.36, 0.02, 0.56, g, 0, 1.178, 0.852, 0.78), rw = k.B(1.36, 0.02, 0.7, g, 0, 1.244, -1.282, -0.547);
    return k.G(body, win, fw, rw, ...[[-0.82, 1.3], [0.82, 1.3], [-0.82, -1.3], [0.82, -1.3]].flatMap(([x, z]) => [k.C(0.36, 0.36, 0.26, t, x, 0.36, z, 28, 0, 0, Math.PI / 2), k.C(0.2, 0.2, 0.28, wh, x, 0.36, z, 20, 0, 0, Math.PI / 2)]),
      ...[-1, 1].flatMap((sg) => [k.S(0.12, lt, sg * 0.55, 0.62, 2.05, 1, 0.7, 0.4), k.B(0.32, 0.1, 0.04, rl, sg * 0.55, 0.7, -2.08)]), k.B(1.7, 0.14, 0.12, bp, 0, 0.35, 2.12), k.B(1.7, 0.14, 0.12, bp, 0, 0.35, -2.12)); }],
  ["laptop", "prop", "ノートパソコン", (k) => { const m = k.M("#b8bec6", "本体", { m: 0.5, r: 0.4 }); return k.G(k.B(0.34, 0.015, 0.24, m, 0, 0.0075, 0), k.B(0.34, 0.24, 0.008, m, 0, 0.13, -0.12, -0.25), k.B(0.31, 0.2, 0.002, k.M("#202a36", "画面", { r: 0.2 }), 0, 0.13, -0.114, -0.25), k.B(0.28, 0.002, 0.1, k.M("#2a2d33", "キー"), 0, 0.016, -0.02)); }],
  // ---------------------------------------------------------------- 地面(外のシーン用)。上の面は少しだけ上げて、画面の地面の格子とちらつかないようにする
  ["ground_grass", "build", "芝生の地面", (k) => { const r = k.rnd(7), g = k.M("#6f9a4a", "芝"), d = k.M("#5f8a3e", "芝の濃い所");
    return k.G(k.B(12, 0.04, 12, g, 0, -0.016, 0), ...Array.from({ length: 14 }, () => k.C(0.4 + r() * 0.9, 0.4 + r() * 0.9, 0.006, d, (r() - 0.5) * 10, 0.005, (r() - 0.5) * 10, 20))); }],
  ["ground_soil", "build", "土の地面", (k) => { const r = k.rnd(11), g = k.M("#8a7458", "土"), d = k.M("#6f8a4a", "草の所");
    return k.G(k.B(12, 0.04, 12, g, 0, -0.016, 0), ...Array.from({ length: 12 }, () => k.C(0.5 + r() * 1.2, 0.5 + r() * 1.2, 0.006, d, (r() - 0.5) * 10, 0.005, (r() - 0.5) * 10, 20))); }],
  ["ground_sand", "build", "砂浜", (k) => k.G(k.B(12, 0.04, 8, k.M("#e8d6a8", "砂"), 0, -0.016, 1.5), k.B(12, 0.02, 0.6, k.M("#d8c08e", "ぬれた砂"), 0, -0.004, -2.2))],
  ["sea", "nature", "海", (k) => { const w = k.M("#4aa3c8", "海", { r: 0.15 }); return k.G(k.B(16, 0.04, 8, w, 0, -0.016, 0), k.B(16, 0.012, 0.25, k.M("#f4fbff", "波", { r: 0.3 }), 0, 0.006, 3.9)); }],
  ["ground_road", "build", "道路", (k) => { const a = k.M("#55585e", "アスファルト", { r: 0.9 }), wl = k.M("#f2f2ee", "白線"), sw = k.M("#b9b4aa", "歩道");
    return k.G(k.B(12, 0.04, 4, a, 0, -0.016, 0), ...Array.from({ length: 6 }, (_, i) => k.B(1.2, 0.006, 0.12, wl, -5 + i * 2, 0.006, 0)), k.B(12, 0.15, 2, sw, 0, 0.075, -3), k.B(12, 0.15, 2, sw, 0, 0.075, 3)); }],
  ["gravel", "build", "砂利の地面", (k) => { const r = k.rnd(5), g = k.M("#cfcac0", "砂利", { r: 0.95 }), s = k.M("#9c968c", "石"), p = k.M("#b8b2a6", "石畳");
    return k.G(k.B(12, 0.04, 12, g, 0, -0.016, 0), ...Array.from({ length: 60 }, () => k.S(0.03 + r() * 0.03, s, (r() - 0.5) * 11, 0.005, (r() - 0.5) * 11, 1, 0.4, 1, 8)),
      ...Array.from({ length: 10 }, (_, i) => k.B(1.2, 0.05, 0.9, p, 0, 0.012, 5 - i * 1.0))); }],
  // ---------------------------------------------------------------- 和室(参考: 畳の大きさは江戸間 約 176 x 88 cm)
  ["tatami", "furniture", "畳の床", (k) => { const t = k.M("#cdbf7c", "畳"), h = k.M("#2f4a3a", "へり"), mats = [];
    // 8 畳(3.52 m 四方)の敷き方: 長い向きを交互に
    const L = 1.76, W = 0.88, lay = [[-0.88, -1.32, 0], [0.88, -1.32, 0], [-1.32, 0, 1], [-0.44, 0, 1], [0.44, 0, 1], [1.32, 0, 1], [-0.88, 1.32, 0], [0.88, 1.32, 0]];
    for (const [x, z, rot] of lay) { const g = k.G(k.B(L - 0.01, 0.05, W - 0.01, t, 0, 0.0, 0), k.B(L - 0.01, 0.052, 0.035, h, 0, 0.001, W / 2 - 0.025), k.B(L - 0.01, 0.052, 0.035, h, 0, 0.001, -W / 2 + 0.025)); g.position.set(x, -0.022, z); g.rotation.y = rot ? Math.PI / 2 : 0; mats.push(g); }
    return k.G(...mats); }],
  ["shoji", "furniture", "障子", (k) => { const w = k.M("#c9a678", "木"), p = k.M("#f6f2e6", "紙", { a: 0.9, ds: true }), f = [];
    for (const sx of [-0.45, 0.45]) { f.push(k.B(0.88, 1.76, 0.01, p, sx, 0.9, 0)); for (let i = 0; i <= 3; i++) f.push(k.B(0.02, 1.76, 0.03, w, sx - 0.44 + i * 0.293, 0.9, 0)); for (let j = 0; j <= 6; j++) f.push(k.B(0.88, 0.02, 0.03, w, sx, 0.02 + j * 0.293, 0)); f.push(k.B(0.88, 0.2, 0.03, w, sx, 0.1, 0)); }
    return k.G(...f, k.B(1.84, 0.05, 0.06, w, 0, 1.8, 0), k.B(1.84, 0.03, 0.06, w, 0, 0.015, 0)); }],
  ["chabudai", "furniture", "ちゃぶ台", (k) => { const w = k.M("#8a5a34", "木", { r: 0.5 }); return k.G(k.C(0.45, 0.45, 0.03, w, 0, 0.32, 0, 40), ...[0, 1, 2, 3].map((i) => k.B(0.04, 0.3, 0.04, w, Math.cos(i * Math.PI / 2 + 0.78) * 0.3, 0.15, Math.sin(i * Math.PI / 2 + 0.78) * 0.3))); }],
  ["zabuton", "furniture", "座布団", (k) => k.G(k.S(0.3, k.M("#7a3b5a", "布"), 0, 0.045, 0, 1, 0.16, 1.07, 24), k.S(0.025, k.M("#e2c26a", "房"), 0, 0.09, 0))],
  ["kakejiku", "furniture", "掛け軸", (k) => { const p = k.M("#efe6cf", "紙"), b = k.M("#6a5a3a", "表装"), r = k.M("#3a2a1a", "軸"), ink = k.M("#2a2a2a", "墨");
    return k.G(k.B(0.5, 1.3, 0.01, b, 0, 1.35, 0), k.B(0.4, 0.95, 0.012, p, 0, 1.35, 0.002), k.Tor(0.1, 0.012, ink, 0, 1.45, 0.01, 0, 0, 0, Math.PI * 1.7), k.B(0.012, 0.25, 0.004, ink, 0, 1.15, 0.01), k.C(0.015, 0.015, 0.6, r, 0, 0.7, 0, 12, 0, 0, Math.PI / 2), k.C(0.01, 0.01, 0.52, r, 0, 2.0, 0, 12, 0, 0, Math.PI / 2)); }],
  ["andon", "furniture", "行灯", (k) => { const w = k.M("#3a2a1a", "木"), p = k.M("#fff3d6", "紙", { a: 0.92, ds: true });
    return k.G(k.B(0.3, 0.45, 0.3, p, 0, 0.45, 0), ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => k.B(0.025, 0.75, 0.025, w, a * 0.16, 0.375, b * 0.16)), k.B(0.34, 0.02, 0.34, w, 0, 0.21, 0), k.B(0.34, 0.02, 0.34, w, 0, 0.69, 0)); }],
  // ---------------------------------------------------------------- かわいい部屋
  ["canopy_bed", "furniture", "天蓋ベッド", (k) => { const w = k.M("#f6eef2", "木", { r: 0.5 }), f = k.M("#f4b6cc", "布団"), c = k.M("#fbd6e4", "天蓋の布", { a: 0.9, ds: true }), p = k.M(WHITE, "枕"), lace = k.M("#ffffff", "レース", { a: 0.85, ds: true });
    const posts = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => k.C(0.035, 0.035, 2.3, w, a * 0.62, 1.15, b * 1.07, 16));
    // 天蓋: 上の枠からカーテンをたらす(左右と頭の側)、上はふくらんだ布
    // 柱ごとに、上からたらしてリボンで束ねたカーテン(ひだのある筒)
    const drape = (x, z) => { const prof = [[0.05, 2.28], [0.16, 2.1], [0.1, 1.45], [0.05, 1.3], [0.11, 1.15], [0.2, 0.6], [0.24, 0.32]]; const g = new k.THREE.LatheGeometry(prof.map(([r, y]) => new k.THREE.Vector2(r, y)), 36), q = g.attributes.position;
      for (let i = 0; i < q.count; i++) { const a = Math.atan2(q.getZ(i), q.getX(i)), f = 1 + 0.12 * Math.sin(a * 9); q.setX(i, q.getX(i) * f); q.setZ(i, q.getZ(i) * f); } g.computeVertexNormals(); return k.mesh(g, c, x, 0, z); };
    const valance = [-1, 1].flatMap((s) => [k.B(1.3, 0.22, 0.02, c, 0, 2.2, s * 1.09), k.B(0.02, 0.22, 2.2, c, s * 0.64, 2.2, 0)]);
    return k.G(...posts, k.B(1.24, 0.06, 2.2, w, 0, 2.3, 0), k.B(1.2, 0.3, 2.1, w, 0, 0.25, 0), k.B(1.14, 0.2, 2.02, k.M(WHITE, "敷き布団"), 0, 0.5, 0),
      k.B(1.18, 0.08, 1.5, f, 0, 0.63, 0.25), k.B(1.2, 0.3, 0.02, f, 0, 0.45, 1.01), k.B(0.45, 0.13, 0.3, p, -0.25, 0.67, -0.78), k.B(0.45, 0.13, 0.3, p, 0.25, 0.67, -0.78),
      k.B(1.24, 1.2, 0.06, w, 0, 0.95, -1.08), k.S(0.62, c, 0, 2.33, 0, 1, 0.25, 1.75, 24), ...valance, ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].flatMap(([a, b2]) => [drape(a * 0.62, b2 * 1.07), k.Tor(0.07, 0.018, lace, a * 0.62, 1.3, b2 * 1.07, Math.PI / 2)])); }],
  // 座ったクマ: 頭を大きく(体より大きいくらい)、目は黒くつやを入れ、口元・耳の内側・足の裏は明るい布、首にリボン
  ["teddy", "prop", "クマのぬいぐるみ", (k) => { const b = k.M("#c99a6a", "毛", { r: 0.95 }), m = k.M("#f3dcc0", "口元", { r: 0.9 }), e = k.M("#1e1410", "目", { r: 0.2 }), w = k.M("#ffffff", "目の光", { r: 0.2 }), r = k.M("#e86f8f", "リボン", { r: 0.6 });
    return k.G(k.S(0.1, b, 0, 0.12, 0, 1.05, 1.15, 0.95), k.S(0.068, m, 0, 0.115, 0.04, 1, 1.15, 0.55), k.S(0.125, b, 0, 0.33, 0.01, 1.08, 1, 0.98),
      k.S(0.05, m, 0, 0.3, 0.1, 1.15, 0.8, 0.7), k.S(0.018, e, 0, 0.322, 0.135, 1.3, 0.9, 0.8),
      ...[-1, 1].flatMap((s) => [k.S(0.046, b, s * 0.098, 0.44, -0.005, 1, 1, 0.6), k.S(0.028, m, s * 0.098, 0.438, 0.018, 1, 1, 0.4),
        k.S(0.018, e, s * 0.052, 0.358, 0.108), k.S(0.0055, w, s * 0.052 + 0.006, 0.365, 0.124),
        k.S(0.042, b, s * 0.108, 0.15, 0.035, 0.8, 1.3, 0.85), k.S(0.047, b, s * 0.06, 0.045, 0.075, 0.9, 0.8, 1.3), k.S(0.03, m, s * 0.06, 0.045, 0.133, 1, 1, 0.3),
        k.S(0.032, r, s * 0.036, 0.225, 0.093, 1.25, 0.8, 0.5)]),
      k.Tor(0.082, 0.01, r, 0, 0.225, 0.008, Math.PI / 2), k.S(0.016, r, 0, 0.225, 0.1)); }],
  ["vanity", "furniture", "ドレッサー", (k) => { const w = k.M("#fbf3f6", "木"), mi = k.M("#cfe6f2", "鏡", { r: 0.05, m: 0.6 }), h = k.M("#e8c07a", "取っ手", { m: 0.6, r: 0.3 });
    return k.G(...legs4(k, 0.9, 0.42, 0.72, w, 0.025), k.B(0.94, 0.04, 0.46, w, 0, 0.74, 0), k.B(0.86, 0.16, 0.4, w, 0, 0.64, 0), k.S(0.02, h, 0, 0.64, 0.21),
      k.C(0.3, 0.3, 0.03, w, 0, 1.15, -0.2, 40, Math.PI / 2), k.C(0.26, 0.26, 0.035, mi, 0, 1.15, -0.19, 40, Math.PI / 2), k.B(0.05, 0.12, 0.04, w, 0, 0.82, -0.2)); }],
  ["heart_cushion", "prop", "ハートのクッション", (k) => { const h = new k.THREE.Shape(); h.moveTo(0, -0.18); h.bezierCurveTo(-0.3, 0.02, -0.15, 0.22, 0, 0.09); h.bezierCurveTo(0.15, 0.22, 0.3, 0.02, 0, -0.18);
    return k.G(k.Ext(h, 0.08, k.M("#f07aa0", "布"), 0.03, 0, 0.2, 0)); }],
  // ---------------------------------------------------------------- 教会(長椅子・祭壇・十字架・ステンドグラス)
  ["pew", "furniture", "教会の長椅子", (k) => { const w = k.M("#6f4527", "木", { r: 0.55 });
    return k.G(k.B(2.4, 0.06, 0.42, w, 0, 0.45, 0), k.B(2.4, 0.5, 0.05, w, 0, 0.75, -0.2, -0.12), ...[-1, 1].map((s) => k.B(0.06, 0.95, 0.5, w, s * 1.18, 0.475, -0.02)), k.B(2.3, 0.04, 0.12, w, 0, 0.12, 0.1)); }],
  ["altar", "furniture", "祭壇", (k) => { const s = k.M("#e9e3d6", "石"), c = k.M("#f8f6f0", "布"), g = k.M("#d8b45a", "金", { m: 0.7, r: 0.3 });
    return k.G(k.B(1.8, 0.95, 0.8, s, 0, 0.475, 0), k.B(1.9, 0.02, 0.9, c, 0, 0.96, 0), k.B(0.5, 0.6, 0.01, k.M("#b0283a", "飾り布"), 0, 0.62, 0.41), k.B(0.3, 0.02, 0.02, g, 0, 0.75, 0.42), k.B(0.02, 0.3, 0.02, g, 0, 0.72, 0.42),
      ...[-0.6, 0.6].flatMap((x) => [k.C(0.05, 0.08, 0.04, g, x, 0.99, 0), k.C(0.025, 0.025, 0.3, k.M("#fbf6e6", "ろうそく"), x, 1.16, 0, 12), k.S(0.015, k.M("#ffd27a", "火"), x, 1.33, 0, 1, 1.8, 1, 8)])); }],
  ["cross", "furniture", "十字架", (k) => { const w = k.M("#5a3a22", "木", { r: 0.5 }); return k.G(k.B(0.14, 2.2, 0.1, w, 0, 1.1, 0), k.B(1.2, 0.14, 0.1, w, 0, 1.6, 0)); }],
  ["stained", "furniture", "ステンドグラス", (k) => { const W = 1.0, H = 2.2, fr = k.M("#3a3a42", "枠", { m: 0.4, r: 0.5 }), cols = ["#c83a4a", "#3a6ac8", "#e8c04a", "#4aa86a", "#9a4ac8", "#e87a3a"], parts = [];
    // 上が丸いアーチの窓を、色ガラスの格子で埋める
    const r = k.rnd(3);
    for (let j = 0; j < 8; j++) for (let i = 0; i < 4; i++) { const y = 0.15 + j * 0.25, x = -W / 2 + 0.125 + i * 0.25; if (y > H - W / 2) { const dy = y - (H - W / 2); if (Math.hypot(x, dy) > W / 2 - 0.08) continue; } parts.push(k.B(0.23, 0.23, 0.01, k.M(cols[(r() * cols.length) | 0], "ガラス", { a: 0.8, r: 0.1, ds: true }), x, y + 0.5, 0)); }
    const arch = new k.THREE.Shape(); arch.moveTo(-W / 2 - 0.06, 0); arch.lineTo(-W / 2 - 0.06, H - W / 2); arch.absarc(0, H - W / 2, W / 2 + 0.06, Math.PI, 0, true); arch.lineTo(W / 2 + 0.06, 0); arch.lineTo(-W / 2 - 0.06, 0);
    const hole = new k.THREE.Path(); hole.moveTo(-W / 2, 0.05); hole.lineTo(-W / 2, H - W / 2); hole.absarc(0, H - W / 2, W / 2, Math.PI, 0, true); hole.lineTo(W / 2, 0.05); hole.lineTo(-W / 2, 0.05); arch.holes.push(hole);
    return k.G(...parts, k.Ext(arch, 0.06, fr, 0, 0, 0.5, 0)); }],
  ["candle_stand", "furniture", "燭台", (k) => { const g = k.M("#c9a44a", "金", { m: 0.7, r: 0.3 }), c = k.M("#fbf6e6", "ろうそく"), f = k.M("#ffd27a", "火");
    return k.G(k.C(0.15, 0.2, 0.04, g, 0, 0.02, 0), k.C(0.02, 0.025, 1.2, g, 0, 0.62, 0, 12), k.B(0.6, 0.03, 0.03, g, 0, 1.15, 0),
      ...[-0.28, 0, 0.28].flatMap((x) => [k.C(0.04, 0.03, 0.04, g, x, 1.19, 0, 12), k.C(0.022, 0.022, 0.2, c, x, 1.31, 0, 12), k.S(0.012, f, x, 1.43, 0, 1, 1.8, 1, 8)])); }],
  ["carpet_long", "furniture", "長いじゅうたん", (k) => k.G(k.B(1.4, 0.012, 8, k.M("#a8283a", "布"), 0, 0.006, 0), ...[-1, 1].map((s) => k.B(0.08, 0.014, 8, k.M("#d8b45a", "ふち"), s * 0.62, 0.007, 0)))],
  // ---------------------------------------------------------------- 神社(参考: 明神鳥居の笠木・島木・貫・額束、石灯籠の宝珠・笠・火袋・中台・竿・基礎)
  ["torii", "build", "鳥居", (k) => { const red = k.M("#c8352b", "朱", { r: 0.6 }), blk = k.M("#222222", "笠木"), H = 4.2, sp = 1.6;
    // 笠木: 両はしが上へそる
    const N = 24, pts = [];
    for (let i = 0; i <= N; i++) { const t = i / N * 2 - 1, x = t * 2.6; pts.push([x, H + 0.32 + Math.pow(Math.abs(t), 3) * 0.28]); }
    const top = new k.THREE.Shape(); top.moveTo(pts[0][0], pts[0][1] - 0.22); for (const [x, y] of pts) top.lineTo(x, y + 0.02); for (let i = N; i >= 0; i--) top.lineTo(pts[i][0], pts[i][1] - 0.2); top.closePath();
    return k.G(...[-1, 1].flatMap((s) => [k.C(0.17, 0.2, H, red, s * sp, H / 2, 0, 24), k.C(0.24, 0.24, 0.35, blk, s * sp, 0.175, 0, 24)]),
      k.Ext(top, 0.42, blk), k.B(4.6, 0.2, 0.36, red, 0, H + 0.06, 0), k.B(4.0, 0.22, 0.2, red, 0, H - 0.6, 0), k.B(0.16, 0.6, 0.16, red, 0, H - 0.2, 0), k.B(0.5, 0.6, 0.06, k.M("#1f2a3a", "額"), 0, H - 0.2, 0.12)); }],
  ["haiden", "build", "拝殿", (k) => { const red = k.M("#c8352b", "朱", { r: 0.6 }), wd = k.M("#8a6a4a", "板"), wall = k.M("#f1ece0", "白壁"), roof = k.M("#3c4a3e", "屋根", { r: 0.8 }), st = k.M("#a9a398", "石");
    const W = 5, D = 4, base = 0.6, colH = 2.4, y0 = base;
    const gable = new k.THREE.Shape(); gable.moveTo(-W / 2 - 0.9, 0); gable.quadraticCurveTo(-W / 4, 0.9, 0, 1.9); gable.quadraticCurveTo(W / 4, 0.9, W / 2 + 0.9, 0); gable.lineTo(W / 2 + 0.9, -0.15); gable.quadraticCurveTo(W / 4, 0.75, 0, 1.72); gable.quadraticCurveTo(-W / 4, 0.75, -W / 2 - 0.9, -0.15); gable.closePath();
    const roofs = k.Ext(gable, D + 1.6, roof, 0, 0, y0 + colH + 0.1, 0);
    const cols = []; for (const x of [-W / 2, -W / 6, W / 6, W / 2]) for (const z of [-D / 2, D / 2]) cols.push(k.C(0.12, 0.12, colH, red, x, y0 + colH / 2, z, 16));
    return k.G(k.B(W + 0.6, base, D + 0.6, st, 0, base / 2, 0), k.B(W, 0.08, D, wd, 0, y0 + 0.04, 0), ...cols, k.B(W, colH, 0.06, wall, 0, y0 + colH / 2, -D / 2), ...[-1, 1].map((s) => k.B(0.06, colH, D, wall, s * W / 2, y0 + colH / 2, 0)),
      k.B(W + 0.3, 0.16, D + 0.3, red, 0, y0 + colH + 0.02, 0), roofs, ...[0, 1, 2].map((i) => k.B(1.6, 0.2, 0.35, st, 0, 0.1 + i * 0.2, D / 2 + 0.3 + (2 - i) * 0.35)),
      k.Tube([[-1.4, y0 + colH - 0.05, D / 2 + 0.05], [0, y0 + colH - 0.35, D / 2 + 0.05], [1.4, y0 + colH - 0.05, D / 2 + 0.05]], 0.07, k.M("#e6d6a0", "しめ縄"), 24),
      k.S(0.12, k.M("#d8b45a", "鈴", { m: 0.7, r: 0.3 }), 0, y0 + colH - 0.65, D / 2 + 0.1), k.C(0.02, 0.02, 1.3, k.M("#c84a4a", "鈴の緒"), 0, y0 + colH - 1.35, D / 2 + 0.1, 8)); }],
  ["saisen", "furniture", "賽銭箱", (k) => { const w = k.M("#7a4f2c", "木", { r: 0.6 }); return k.G(k.B(1.2, 0.6, 0.6, w, 0, 0.3, 0), ...Array.from({ length: 7 }, (_, i) => k.B(0.04, 0.04, 0.62, k.M("#5a3a1e", "格子"), -0.48 + i * 0.16, 0.62, 0, Math.PI / 4)), k.B(1.1, 0.12, 0.08, k.M("#f2ece0", "白"), 0, 0.42, 0.31)); }],
  ["toro", "build", "石灯籠", (k) => { const s = k.M("#a8a49a", "石", { r: 0.95 }), d = k.M("#2a2a2a", "窓");
    const roof = new k.THREE.ConeGeometry(0.42, 0.26, 6); return k.G(k.C(0.32, 0.36, 0.18, s, 0, 0.09, 0, 6), k.C(0.11, 0.13, 0.9, s, 0, 0.63, 0, 16), k.C(0.3, 0.2, 0.16, s, 0, 1.16, 0, 6),
      k.B(0.36, 0.34, 0.36, s, 0, 1.41, 0), k.B(0.2, 0.18, 0.38, d, 0, 1.43, 0), k.B(0.38, 0.18, 0.2, d, 0, 1.43, 0), k.mesh(roof, s, 0, 1.71, 0), k.S(0.08, s, 0, 1.9, 0, 1, 1.2, 1, 12)); }],
  ["shinboku", "nature", "ご神木", (k) => { const t = k.M(TRUNK, "幹", { r: 0.9 }), l = k.M("#3f7a32", "葉"), r = k.M("#e6d6a0", "しめ縄"), p = k.M("#ffffff", "紙垂", { ds: true });
    return k.G(k.C(0.45, 0.6, 4, t, 0, 2, 0, 20), ...[[0, 4.6, 0, 2.2], [-1.2, 4, 0.6, 1.4], [1.1, 4.2, -0.5, 1.5], [0.2, 5.4, 0.2, 1.4]].map(([x, y, z, rr]) => k.S(rr, l, x, y, z, 1, 0.8, 1, 16)),
      k.Tor(0.53, 0.06, r, 0, 1.6, 0, Math.PI / 2), ...[0, 1, 2, 3].map((i) => k.B(0.08, 0.25, 0.005, p, Math.cos(i * 1.57) * 0.56, 1.45, Math.sin(i * 1.57) * 0.56, 0, -i * 1.57 + Math.PI / 2, 0))); }],
  // ---------------------------------------------------------------- 照明(置くと光る。光の強さ・色などは LIGHT_DEF と「照明」の欄で)
  // 光だけの道具: 目印は画面にだけ出て、書き出しやゲームには写らない
  ["light_point", "light", "全方位の光", (k) => { const g = k.G(k.S(0.03, k.M("#fff4d6", "光", { r: 0.3 }), 0, 0, 0, 1, 1, 1, 24)); g.userData.noShadow = true; return g; }],
  ["light_spot", "light", "スポットライト", (k) => { const m = k.M("#2c2f35", "金属", { m: 0.5, r: 0.4 }), g = k.G(k.C(0.07, 0.11, 0.2, m, 0, 0.02, 0, 20), k.C(0.095, 0.095, 0.01, k.M("#fff4d6", "光", { r: 0.3 }), 0, -0.085, 0, 20), k.C(0.018, 0.018, 0.12, m, 0, 0.17, 0, 8)); g.userData.noShadow = true; return g; }],
  // 見た目のある照明器具
  ["ceiling_light", "light", "シーリングライト", (k) => k.G(k.C(0.3, 0.3, 0.03, k.M(WHITE, "台"), 0, 0, 0, 40), k.S(0.28, k.M("#fffaf0", "光", { r: 0.4 }), 0, -0.015, 0, 1, 0.22, 1, 40))],
  ["pendant_light", "light", "ペンダントライト", (k) => { const m = k.M("#3b3530", "かさ", { r: 0.5, ds: true }); return k.G(k.C(0.004, 0.004, 0.6, k.M("#222", "電源コード"), 0, 0.42, 0, 6), k.C(0.03, 0.03, 0.06, k.M("#888", "金具", { m: 0.6 }), 0, 0.12, 0, 12), k.Lathe([[0.03, 0.12], [0.08, 0.1], [0.17, 0.0], [0.2, -0.06]], m, 40), k.S(0.05, k.M("#fff4d6", "光", { r: 0.3 }), 0, 0.0, 0, 1, 1, 1, 16)); }],
  ["desk_lamp", "light", "卓上ランプ", (k) => { const m = k.M("#e9e4da", "本体", { r: 0.5 }); return k.G(k.C(0.08, 0.09, 0.02, m, 0, 0.01, 0, 24), k.Tube([[0, 0.02, 0], [0, 0.22, -0.03], [0.02, 0.34, 0.05]], 0.009, m, 24), k.K(0.07, 0.09, m, 0.03, 0.33, 0.09, 24, 0.7, 0, 0), k.C(0.045, 0.045, 0.005, k.M("#fff4d6", "光", { r: 0.3 }), 0.03, 0.30, 0.12, 20, 0.7, 0, 0)); }],
  ["wall_lamp", "light", "壁のランプ", (k) => { const m = k.M("#4a3b2c", "金具", { m: 0.5, r: 0.4 }); return k.G(k.B(0.1, 0.16, 0.02, m, 0, 0, 0.01), k.Tube([[0, 0, 0.02], [0, 0.03, 0.1], [0, 0.06, 0.14]], 0.01, m, 16), k.Lathe([[0.04, 0], [0.07, 0.02], [0.08, 0.14], [0.05, 0.16]], k.M("#fff0cf", "光", { a: 0.9, ds: true }), 24, 0, 0.05, 0.16)); }],
  // 自作の 3D(3d_ccapack/other)だけにある物。形は glb から読み込む
  ["tendrils", "nature", "巻きひげ", (k) => k.G()],
  ["tentacles", "animal", "触手", (k) => k.G()],
  ["slime", "animal", "スライム", (k) => k.G()],
  ["knit_beanie", "prop", "ニット帽", (k) => k.G()],
];

export const LIB_MAP = new Map(LIB.map((x) => [x[0], x]));
// 光る物: type point(全方位)・spot(スポット、物の下向き)、at: 光の出る所、c: 色、i: 強さ、d: 届く距離(0 はどこまでも)、a: スポットの広がり(度)、
// soft: スポットのふちのぼかし、glow: 光らせる材質の名前、mark: 光だけの道具(書き出しでは隠す)、y: 置いたときの高さ
export const LIGHT_DEF = {
  light_point: { type: "point", at: [0, 0, 0], c: "#ffe2b0", i: 1, d: 0, glow: ["光"], mark: true, y: 2.2 },
  light_spot: { type: "spot", at: [0, -0.09, 0], c: "#fff1d6", i: 40, d: 0, a: 50, soft: 0.4, glow: ["光"], mark: true, y: 2.6 },
  ceiling_light: { type: "point", at: [0, -0.12, 0], c: "#fff4e2", i: 12, d: 0, glow: ["光"], y: 2.5 },
  pendant_light: { type: "spot", at: [0, -0.02, 0], c: "#ffd9a0", i: 10, d: 0, a: 120, soft: 0.6, glow: ["光"], y: 1.9 },
  desk_lamp: { type: "spot", at: [0.04, 0.28, 0.14], dir: [0.15, -1, 0.75], c: "#ffe6c0", i: 3, d: 0, a: 70, soft: 0.5, glow: ["光"] },
  wall_lamp: { type: "point", at: [0, 0.13, 0.16], c: "#ffcf8a", i: 3, d: 0, glow: ["光"], y: 1.6 },
  lamp: { type: "point", at: [0, 1.45, 0], c: "#ffd9a0", i: 1.5, d: 0, glow: ["lampshade"] },
  streetlight: { type: "spot", at: [0, 3.55, 0], c: "#ffe6b0", i: 70, d: 0, a: 100, soft: 0.5, glow: ["light_warm"] },
  andon: { type: "point", at: [0, 0.4, 0], c: "#ffcf8a", i: 0.8, d: 0, glow: ["paper_glow"] },
};
// 明るさの上限。全方位の光は近くの物に強く当たるので、小さい範囲で細かく決める
export const lightMax = (id, type) => (id === "light_point" || (LIGHT_DEF[id]?.mark && type === "point") ? 5 : 300);
// 照明の設定(o.spec.lt)を、物の中の光に反映する。光がなければ作る
export function syncLight(THREE, node, id, lt) {
  const def = LIGHT_DEF[id];
  if (!def) return;
  const L = lt || {}, type = L.type || def.type, on = !!lt && L.on !== false, c = L.c || def.c, i = Math.min(+(L.i ?? def.i), lightMax(id, type));
  const host = node.children[0] || node;
  // 光は物の中から探す(userData に入れると、複製のときに壊れる)。スポットの向く先も物の中の目印
  let lg = host.children.find((n) => n.isLight);
  if (lg && lg.userData.type !== type) { host.remove(lg); lg.dispose?.(); lg = null; }
  if (!lg) {
    lg = type === "spot" ? new THREE.SpotLight() : new THREE.PointLight();
    lg.userData.type = type; lg.position.fromArray(def.at); host.add(lg);
    lg.shadow.mapSize.set(1024, 1024); lg.shadow.bias = -0.0006; lg.shadow.normalBias = 0.02; lg.shadow.camera.near = 0.05;
  }
  if (type === "spot") {
    let tg = host.children.find((n) => n.userData.ltTarget);
    if (!tg) { const d = def.dir || [0, -1, 0]; tg = new THREE.Object3D(); tg.userData.ltTarget = true; tg.position.set(def.at[0] + d[0], def.at[1] + d[1], def.at[2] + d[2]); host.add(tg); }
    lg.target = tg;
  }
  lg.visible = on; lg.color.set(c); lg.intensity = on ? +i : 0; lg.distance = +(L.d ?? def.d ?? 0); lg.decay = 2;
  if (type === "spot") { lg.angle = (Math.min(170, Math.max(2, +(L.a ?? def.a ?? 50))) * Math.PI) / 360; lg.penumbra = +(L.soft ?? def.soft ?? 0.4); }
  lg.castShadow = on && !!L.sh;
  // 光る所(電球・かさ)を、光の色で光らせる
  host.traverse((n) => {
    if (!n.isMesh || !def.glow?.includes(n.material?.name) || !n.material.emissive) return;
    n.material.emissive.set(on ? c : "#000000"); n.material.emissiveIntensity = on ? Math.min(1.6, 0.5 + (0.7 * i) / def.i) : 0;
    n.castShadow = false;
  });
}
export const lightDefaults = (id) => (LIGHT_DEF[id] ? { on: true, type: LIGHT_DEF[id].type, c: LIGHT_DEF[id].c, i: LIGHT_DEF[id].i, d: 0, a: LIGHT_DEF[id].a ?? 50, soft: LIGHT_DEF[id].soft ?? 0.4, sh: false } : null);
// 自作の 3D(3d_ccapack/other/<名前>.glb)。名前が同じ物は、これを使う(なければ従来の形)。使うときに 1 つずつ読み込む
export const LIB_GLB_IDS = new Set(["altar", "andon", "ball", "barrel", "bathtub", "bed", "bench", "blackboard", "book", "bookshelf", "bottle", "bush", "candle_stand", "canopy_bed", "car", "cardboard", "carpet_long", "chabudai", "chair", "clock", "cloud", "cross", "curtain", "desk", "dresser", "exball", "exmat", "fence", "floor", "flower", "fridge", "grass", "gravel", "ground_road", "ground_sand", "ground_soil", "haiden", "heart_cushion", "house", "kakejiku", "knit_beanie", "lamp", "locker", "log", "mirror", "mountain", "mug", "mushroom", "palm", "pew", "pillar", "pine", "plate", "potted", "road_cone", "rock", "rope", "rug", "saisen", "school_desk", "sea", "shelf", "shinboku", "shoji", "side_table", "slime", "sofa", "stained", "stones", "stool", "streetlight", "stump", "sunflower", "table_round", "tatami", "tendrils", "tentacles", "torii", "toro", "traffic_light", "tree", "tv", "vanity", "wall", "window", "zabuton"]);
const GLB_BASE = new URL("../../cca_generator/3d_ccapack/other/", import.meta.url).href;
const GLB_SRC = new Map(), GLB_LOADING = new Map();
let GLB_LOADER = null;
export const initLibGlb = (GLTFLoader) => { GLB_LOADER = GLTFLoader; };
export const libGlbReady = (id) => !LIB_GLB_IDS.has(id) || GLB_SRC.has(id);
export function ensureLibGlb(id) {
  if (!LIB_GLB_IDS.has(id) || GLB_SRC.has(id) || !GLB_LOADER) return Promise.resolve();
  if (!GLB_LOADING.has(id)) GLB_LOADING.set(id, new GLB_LOADER().loadAsync(GLB_BASE + encodeURIComponent(id) + ".glb").then((gl) => { GLB_SRC.set(id, gl.scene); }).catch((e) => { console.warn("[CCA 3D]", id, e); }).finally(() => GLB_LOADING.delete(id)));
  return GLB_LOADING.get(id);
}
// 従来の大きさ(x, z のメートル)。自作の形がタイル 1 枚分のとき、この大きさになるまで並べる。0 は並べない向き
const GLB_TILE = { floor: [4, 4], wall: [4, 0], ground_soil: [12, 12], ground_sand: [12, 8], ground_road: [12, 8], gravel: [12, 12], sea: [16, 8], carpet_long: [1.4, 8], tatami: [3.5, 3.5], shoji: [1.84, 0] };
// 従来の向き(正面が +z)に合わせて回す
const GLB_ROT = { car: -Math.PI / 2 };
function glbInstance(THREE, id, src) {
  // 形は共有し、材質だけ物ごとに複製する(色や光を物ごとに変えられるように)。並べた分は同じ材質を使う
  const mats = new Map(), cm = (m) => { if (!mats.has(m)) mats.set(m, m.clone()); return mats.get(m); };
  const one = () => { const o = src.clone(true); o.traverse((n) => { if (n.isMesh) n.material = Array.isArray(n.material) ? n.material.map(cm) : cm(n.material); }); return o; };
  let o = null;
  const want = GLB_TILE[id];
  if (want) {
    const sz = new THREE.Box3().setFromObject(src).getSize(new THREE.Vector3());
    const nx = want[0] >= 0.3 ? Math.max(1, Math.round(want[0] / sz.x)) : 1, nz = want[1] >= 0.3 ? Math.max(1, Math.round(want[1] / sz.z)) : 1;
    if (nx * nz > 1) {
      o = new THREE.Group();
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const t = one(); t.position.x += (i - (nx - 1) / 2) * sz.x; t.position.z += (j - (nz - 1) / 2) * sz.z; o.add(t); }
      // 並べた大きさが従来より大きいときは縮める
      o.scale.set(nx > 1 && nx * sz.x > want[0] ? want[0] / (nx * sz.x) : 1, 1, nz > 1 && nz * sz.z > want[1] ? want[1] / (nz * sz.z) : 1);
    }
  }
  if (!o) o = one();
  if (GLB_ROT[id]) { const g = new THREE.Group(); g.add(o); g.rotation.y = GLB_ROT[id]; o = g; }
  return o;
}
export function buildLib(THREE, id) {
  const it = LIB_MAP.get(id);
  if (!it) return null;
  const src = GLB_SRC.get(id);
  const o = src ? glbInstance(THREE, id, src) : it[3](kit(THREE));
  o.traverse((n) => { if (n.isMesh) { n.castShadow = !o.userData.noShadow; n.receiveShadow = !o.userData.noShadow; } });
  return o;
}

// シーンのひな形: 物は [id, x, z, 向き(度), 大きさ], 人物は { doll: "f"|"m", x, z, ry, pose }
export const SCENES = [
  ["empty", "何もない", "🟪", []],
  ["living", "リビング", "🛋", [["floor", 0, 0, 0, 1.6], ["wall", 0, -3.2, 0, [1.6, 1.12, 1]], ["wall", -3.2, 0, 90, [1.6, 1.12, 1]], ["sofa", 0, -1.6, 0], ["rug", 0, 0, 0], ["side_table", 0, -0.2, 0], ["side_table", 2.7, 0.2, -90, [2.4, 0.8, 0.9]], ["tv", 2.7, 0.2, -90, 1, null, "on"], ["shelf", -1.9, -2.92, 0], ["bookshelf", -2.9, -1.4, 90], ["lamp", 1.3, -2.2, 0], ["window", -3.12, 1.2, 90], ["potted", 2.6, -2.7, 0], { doll: "m", x: 0, z: -1.45, ry: 0, pose: "sit_chair" }]],
  ["mountain", "山の上", "⛰", [["ground_soil", 0, 0, 0, 5], ["mountain", -6, -12, 0, 2], ["mountain", 6, -14, 30, 2.4], ["rock", -1.8, -1.5, 0, 1.4], ["rock", 2, -2, 40], ["pine", -3.5, 1.5, 0], ["stones", 1, 1.4, 0], { doll: "f", x: 0, z: 0, ry: 0, pose: "stand" }], { cam: [1.8, 1.5, 4.6, 0, 1.2, -0.6] }],
  ["kitchen", "台所", "🍳", [["floor", 0, 0, 0, 1.5], ["wall", 0, -3, 0, [1.5, 1.12, 1]], ["wall", -3, 0, 90, [1.5, 1.12, 1]], ["fridge", -2.4, -2.5, 0], ["shelf", 0, -2.8, 0], ["table_round", 0.4, -0.6, 0], ["chair", -0.3, -0.6, 90], ["plate", 0.4, -0.55, 0, 1, null, "on"], ["mug", 0.65, -0.4, 0, 1, null, "on"], ["window", -2.92, 0, 90], { doll: "f", x: 0.4, z: 0.4, ry: 180, pose: "stand" }]],
  ["library", "図書室", "📚", [["floor", 0, 0, 0, 2], ["wall", 0, -4, 0, [2, 1.12, 1]], ["wall", -4, 0, 90, [2, 1.12, 1]], ...[-2.4, -0.8, 0.8, 2.4].map((x) => ["bookshelf", x, -3.7, 0]), ["bookshelf", -3.7, 1, 90], ["desk", 0, -0.6, 0], ["chair", 0, 0, 180], ["book", 0, -0.6, 0, 1, null, "on"], ["lamp", 1.4, -1, 0], { doll: "f", x: 0, z: 0.05, ry: 180, pose: "sit_chair" }]],
  ["gym", "トレーニング室", "🏋", [["floor", 0, 0, 0, 2], ["wall", 0, -4, 0, [2, 1.12, 1]], ["mirror", -1, -3.9, 0], ["mirror", 1, -3.9, 0], ["exmat", -1, -1, 90], ["exmat", 1, -1, 90], ["exball", 2.4, -2.4, 0], ["bench", -2.8, 0.6, 90], ["bottle", 2.6, 0.6, 0], { doll: "f", x: 0, z: 0, ry: 0, pose: "stand" }]],
  ["classroom", "教室", "🏫", [["floor", 0, 0, 0, 2], ["wall", 0, -4, 0, [2, 1.12, 1]], ["blackboard", 0, -3.9, 0], ["wall", -4, 0, 90, [2, 1.12, 1]], ["window", -3.92, -1.5, 90], ["window", -3.92, 1.5, 90],
    ...[-1.4, 0, 1.4].flatMap((x) => [["school_desk", x, -0.8, 0], ["chair", x, -0.35, 180], ["school_desk", x, 0.8, 0], ["chair", x, 1.25, 180]]), ["clock", 2.0, -3.9, 0], ["locker", 3.6, 1.0, -90], { doll: "f", x: 0, z: -2.2, ry: 0, pose: "stand" }]],
  ["beach", "海辺", "🏖", [["ground_sand", 0, 3, 0, 4, null, 0, -2], ["sea", 0, -20.2, 0, 4, null, -0.2], ["palm", -3, -2.5, 0, 1.2], ["palm", 3.2, -3, 30], ["umbrella", 1.2, -1.2, 0, 2], ["rock", -2.2, 1.8, 0], ["stones", 2, 2, 0], ["ball", 0.6, 0.8, 0], ["bucket", -0.8, 1.2, 0], { doll: "f", x: 0, z: 0, ry: 0, pose: "stand" }], { cam: [1.6, 1.6, 4.6, 0.1, 1, -0.8] }],
  ["park", "公園", "🌳", [["ground_grass", 0, 0, 0, 5], ["tree", -3, -3, 0], ["tree", 3.2, -2.5, 40, 1.2], ["pine", -4, 2, 0], ["bush", 1.8, -3.2, 0], ["bush", -1.5, -3.4, 0, 0.8], ["bench", 0, -2.2, 0], ["streetlight", 2.4, -1.8, 0], ["grass", 1, 1, 0, 2], ["grass", -2, 0.5, 0, 2], ["flower", 1.2, 0.8, 0], ["flower", 1.4, 1.1, 0], ["flower", -1.8, 0.4, 0], ["fence", -3, 3.5, 0], ["fence", -1, 3.5, 0], ["fence", 1, 3.5, 0], ["rock", 3.5, 1.5, 0], ["cloud", -6, -20, 0, 2], ["cloud", 5, -22, 0, 2.5],
    { doll: "f", x: 0, z: 0, ry: 0, pose: "stand" }], { cam: [1.8, 1.7, 5, 0, 1.1, -1] }],
  ["bathroom", "お風呂", "🛁", [["floor", 0, 0, 0, 1.2], ["wall", 0, -2.4, 0, [1.2, 1.12, 1]], ["wall", -2.4, 0, 90, [1.2, 1.12, 1]], ["bathtub", -0.9, -1.4, 0], ["mirror", 1.2, -2.3, 0], ["bucket", 0.6, -1.2, 0], ["potted", 2.0, -2.0, 0, 0.7], { doll: "f", x: 0.4, z: 0.2, ry: 0, pose: "stand" }]],
  ["forest", "森", "🌲", [["ground_soil", 0, 0, 0, 5], ["pine", -3, -3, 0, 1.3], ["pine", 2.5, -3.5, 0, 1.1], ["tree", -4, 1, 0], ["tree", 3.6, 0.5, 60], ["stump", 1.2, -1.5, 0], ["log", -1.5, -1.2, 30], ["mushroom", 2.1, -0.9, 0], ["bush", -2.5, 2.5, 0], ["rabbit", 0.8, 1.5, -40], ["grass", -0.9, 0.7, 0, 2], ["pine", -6, -7, 40, 1.4], ["pine", 0.4, -7.5, 100, 1.5], ["pine", 6, -7, 200, 1.3], ["tree", -1.8, -6, 140], { doll: "f", x: 0, z: 0.3, ry: 0, pose: "stand" }], { cam: [1.8, 1.5, 4.6, 0, 1.2, -0.6] }],
  ["storage", "倉庫", "📦", [["floor", 0, 0, 0, 2], ["wall", 0, -4, 0, [2, 1.12, 1]], ["wall", -4, 0, 90, [2, 1.12, 1]], ["cardboard", -3.3, -3.3, 0], ["cardboard", -2.2, -3.3, 12], ["cardboard", -2.9, -2.3, -8, 0.8], ["barrel", 2.8, -3, 0], ["barrel", 3.3, -2.3, 0], ["shelf", 0, -3.7, 0], ["rope", 1.2, -1, 0], ["lamp", -3, 2.5, 0], { doll: "f", x: 0, z: 0.5, ry: 0, pose: "stand" }]],
  ["street", "街角", "🚦", [["ground_road", 0, 0.6, 0, 1.2], ["ground_grass", 0, 0, 0, 3, null, -0.1], ["house", -4.2, -7.8, 0], ["house", 4.2, -7.8, 0], ["streetlight", -2, -3.2, 0], ["traffic_light", 2.4, -3.2, 0], ["road_cone", 1, 1.6, 0], ["road_cone", 1.6, 1.9, 0], ["car", -2.6, 1.6, 90], ["fence", 0, -5.4, 0], { doll: "f", x: 0, z: 0, ry: 0, pose: "stand" }], { cam: [2, 1.6, 5.2, 0, 1.4, -1] }],
  ["bedroom", "寝室", "🛏", [["floor", 0, 0, 0, 1.5], ["wall", 0, -3, 0, [1.5, 1.12, 1]], ["wall", -3, 0, 90, [1.5, 1.12, 1]], ["bed", -1.6, -1.8, 0], ["side_table", -0.5, -2.62, 0], ["rug", 0.2, 0.2, 0], ["window", -2.92, 0.4, 90], ["curtain", -2.88, 0.4, 90], ["dresser", 1.5, -2.7, 0], ["lamp", -0.5, -2.62, 0, 0.45, null, "on"], ["potted", 2.6, -2.6, 0], { doll: "f", x: 0.6, z: 0, ry: -20, pose: "stand" }]],
  ["garden", "花畑", "🌷", [["ground_grass", 0, 0, 0, 5], ...[-2, -1, 0, 1, 2].flatMap((x) => [["flower", x, -2, 0], ["sunflower", x + 0.5, -3, 0]]), ["fence", -3.1, -3.8, 0], ["fence", -1.05, -3.8, 0], ["fence", 1, -3.8, 0], ["fence", 3.05, -3.8, 0], ["bench", -2.6, 0.5, 90], ["potted", 2.6, 1.6, 0], ["bird", 1.8, -1, 0], ["grass", 1, 0.6, 0, 2], { doll: "f", x: 0, z: 0, ry: 0, pose: "stand" }], { cam: [1.6, 1.6, 4.4, 0, 1, -0.8] }],
  ["cafe", "カフェ", "☕", [["floor", 0, 0, 0, 2], ["wall", 0, -4, 0, [2, 1.12, 1]], ["wall", -4, 0, 90, [2, 1.12, 1]], ...[[-1.5, -1], [1.2, -1.2], [-1.2, 1.4], [1.5, 1.2]].flatMap(([x, z]) => [["table_round", x, z, 0], ["chair", x - 0.6, z, 90], ["chair", x + 0.6, z, -90]]),
    ["mug", -1.5, -1.1, 0, 1, null, "on"], ["window", -3.92, 0, 90], ["shelf", 0, -3.7, 0], ["potted", 3.2, -3.2, 0], ["lamp", 3.2, 2.8, 0], { doll: "f", x: -2.05, z: -1, ry: 90, pose: "sit_chair" }]],  ["washitsu", "和室", "🎎", [["tatami", 0, 0, 0], ["wall", 0, -1.82, 0, [0.9, 1, 1], { 壁: "#d9c9a6" }], ["wall", -1.82, 0, 90, [0.9, 1, 1], { 壁: "#d9c9a6" }], ["shoji", 1.76, -0.9, -90], ["shoji", 1.76, 0.95, -90], ["kakejiku", -0.6, -1.74, 0], ["andon", -1.45, -1.4, 0],
    ["chabudai", 0, 0.1, 0], ["zabuton", 0, -0.55, 0], ["zabuton", 0, 0.8, 0], ["zabuton", -0.7, 0.1, 0], ["mug", 0.15, 0.1, 0, 0.7, null, "on"], { doll: "f", x: 0, z: -0.62, ry: 0, pose: "seiza" }]],
  ["cute_room", "かわいい部屋", "🎀", [["floor", 0, 0, 0, 1.5, { 床: "#f3dfe6" }], ["wall", 0, -3, 0, [1.5, 1.12, 1], { 壁: "#f8d8e6" }], ["wall", -3, 0, 90, [1.5, 1.12, 1], { 壁: "#fbe6ef" }], ["canopy_bed", -1.6, -1.75, 0], ["rug", 0.4, 0.2, 0, 1, { 布: "#f6b6cc", 布2: "#fde4ee" }],
    ["vanity", 1.6, -2.65, 0], ["stool", 1.6, -1.8, 0], ["teddy", -1.3, -2.1, 20, 1, null, "on"], ["teddy", -1.9, -2.1, -15, 0.8, null, "on"], ["heart_cushion", 1.15, 0.1, -20], ["heart_cushion", -0.35, 0.35, 30], ["window", -2.92, 0.6, 90], ["curtain", -2.88, 0.6, 90, 1, { 布: "#f6b6cc" }], ["potted", 2.5, 1.8, 0, 0.7], ["lamp", -0.5, -2.6, 0],
    { doll: "f", x: 0.4, z: 0.2, ry: 0, pose: "stand" }]],
  ["church", "教会", "⛪", [["floor", 0, -1, 0, 2.6, { 床: "#cfc6b6" }], ["wall", 0, -6.2, 0, [2.6, 2, 1], { 壁: "#efeadf" }], ["wall", -5.2, -1, 90, [2.6, 2, 1], { 壁: "#efeadf" }], ["wall", 5.2, -1, -90, [2.6, 2, 1], { 壁: "#efeadf" }],
    ["carpet_long", 0, -1.2, 0], ["altar", 0, -5.0, 0], ["cross", 0, -6.05, 0, 1.3], ["candle_stand", -1.6, -5.2, 0], ["candle_stand", 1.6, -5.2, 0],
    ...[-4, -2.6, -1.2, 0.2, 1.6].flatMap((z) => [["pew", -2.1, z, 180], ["pew", 2.1, z, 180]]), ...[-4.5, -2.0, 0.5].flatMap((z) => [["stained", -5.1, z, 90], ["stained", 5.1, z, -90]]), ["pillar", -3.6, -5.4, 0, 1.6], ["pillar", 3.6, -5.4, 0, 1.6],
    { doll: "f", x: 0, z: -3.6, ry: 180, pose: "stand" }]],
  ["shrine", "神社", "⛩", [["gravel", 0, 0, 0, 3], ["haiden", 0, -8.2, 0], ["torii", 0, 4, 0], ["saisen", 0, -3.6, 0], ["toro", -2.2, 0.2, 0], ["toro", 2.2, 0.2, 0], ["shinboku", -8, -4, 0], ["pine", 6.5, -5, 0, 1.2], ["pine", 5.5, 2, 0],
    { doll: "f", x: 0, z: -2.3, ry: 180, pose: "stand" }], { cam: [1.6, 1.7, 2.6, 0, 1.7, -4] }],
];

// ---------------------------------------------------------------- 素材(拡張パック 3d_addpack/assets3d)で作るシーン
// 素材の zip が入っているときだけ出す。並べ方は SCENES と同じ [物, x, z, 向き(度), 大きさ, 色, 高さ(y)]。物が "asset:" で始まるときは素材のファイル
// 人物の後ろが空にならないよう、部屋は 4 方の壁で囲み、外は建物・生け垣・木で囲んで地面を広げる。cam: はじめのカメラ [位置 x, y, z, 見る所 x, y, z]
const AK = "asset:tiny_treats_charming_kitchen_1.0/", AB = "asset:tiny_treats_bubbly_bathroom_1.0/", AP = "asset:tiny_treats_pretty_park_1.0/", AH = "asset:tiny_treats_homely_house_1.0/", AG = "asset:tiny_treats_baked_goods_1.0/";
// 部屋: 壁の部品(幅 2・高さ 4・厚さ 0.5、内側が +z)と床の部品(2 × 2、厚さ 0.5)を s 倍にして、横 nx・奥 nz 枚で囲む。sides = { back: [部品…], left, right, front }(足りない所は plain)
function assetRoom(s, nx, nz, floor, plain, sides = {}) {
  const u = 2 * s, th = 0.5 * s, W = (nx * u) / 2, Dp = (nz * u) / 2, out = [];
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) out.push([floor, -W + u / 2 + i * u, -Dp + u / 2 + j * u, 0, s, null, -th]);
  const put = (list, n, at) => { for (let i = 0; i < n; i++) out.push([list?.[i] || plain, ...at(i)]); };
  put(sides.back, nx, (i) => [-W + u / 2 + i * u, -Dp - th / 2, 0, s]);
  put(sides.front, nx, (i) => [W - u / 2 - i * u, Dp + th / 2, 180, s]);
  put(sides.left, nz, (i) => [-W - th / 2, Dp - u / 2 - i * u, 90, s]);
  put(sides.right, nz, (i) => [W + th / 2, -Dp + u / 2 + i * u, -90, s]);
  return out;
}
const KS = 0.7, BS = 0.7;
export const ASSET_SCENES = [
  ["a_kitchen", "キッチン", "🍳", [
    ...assetRoom(KS, 5, 4, AK + "floor_tiles_kitchen.glb", AK + "wall_plain_kitchen_straight.glb", {
      back: [AK + "wall_tiles_kitchen_straight.glb", AK + "wall_tiles_kitchen_straight.glb", AK + "wall_tiles_kitchen_window.glb", AK + "wall_tiles_kitchen_straight.glb", AK + "wall_tiles_kitchen_straight.glb"],
      left: [null, AK + "wall_plain_kitchen_window.glb", null, null], right: [null, null, AK + "wall_tiles_kitchen_doorway.glb", null], front: [null, AK + "wall_plain_kitchen_window.glb", null, null, null] }),
    // 奥の壁ぞい: 冷蔵庫・調理台・流し・コンロ
    [AK + "fridge.glb", -2.75, -2.23, 0, KS], [AK + "countertop_straight_A.glb", -1.4, -2.275, 0, KS], [AK + "countertop_sink.glb", 0, -2.275, 0, KS], [AK + "countertop_straight_B.glb", 1.4, -2.275, 0, KS], [AK + "stove.glb", 2.8, -2.21, 0, KS],
    [AK + "wall_cabinet_straight.glb", -1.4, -2.55, 0, KS, null, 1.45], [AK + "extractor_hood.glb", 2.8, -2.24, 0, KS, null, 1.35], [AK + "wall_shelf_kitchen_hooks_decorated.glb", 1.4, -2.55, 0, KS, null, 1.75],
    [AK + "kettle.glb", -1.7, -2.3, 20, 0.45, null, 0.7], [AK + "toaster.glb", 1.15, -2.4, 0, 0.45, null, 0.7], [AK + "utensils_cup.glb", 1.75, -2.5, 0, 0.45, null, 0.7], [AK + "dishrack_plates.glb", -0.95, -2.4, 0, 0.45, null, 0.7], [AK + "pot.glb", 2.55, -2.2, 0, 0.45, null, 0.91],
    // 真ん中の作業台(背中合わせ)と、上の食べ物
    [AK + "countertop_straight_C.glb", 0, 0.05, 0, KS], [AK + "countertop_straight_A.glb", 0, 1.1, 180, KS],
    [AG + "cake_strawberry.glb", -0.35, 0.45, 0, 0.22, null, 0.7], [AG + "cupcake.glb", 0.1, 0.35, 0, 0.3, null, 0.7], [AG + "cupcake.glb", 0.22, 0.5, 40, 0.3, null, 0.7], [AK + "cuttingboard.glb", 0.35, 0.85, 0, 0.45, null, 0.7], [AG + "bread.glb", 0.35, 0.85, 30, 0.3, null, 0.745], [AK + "mug_red.glb", -0.35, 0.95, 0, 0.45, null, 0.7], [AK + "plate.glb", -0.05, 0.9, 0, 0.45, null, 0.7], [AG + "croissant.glb", -0.05, 0.9, 0, 0.3, null, 0.745],
    [AK + "wall_shelf_kitchen.glb", -3.5, 1.4, 90, KS, null, 1.7], [AB + "plant.glb", 3.1, 2.4, 0, KS],
    { doll: "f", x: -1.5, z: 0.3, ry: 45, pose: "stand" }], { cam: [1.9, 1.6, 2.7, -0.7, 1.0, -0.3] }],
  ["a_bathroom", "お風呂", "🛁", [
    ...assetRoom(BS, 4, 3, AB + "floor_tiled.glb", AB + "wall_tiled_straight.glb", { back: [null, AB + "wall_tiled_window.glb", null, null], right: [null, AB + "wall_tiled_doorway.glb", null] }),
    [AB + "bath.glb", -1.7, -1.05, 90, BS], [AB + "cabinet_bathroom.glb", 1.4, -1.55, 0, BS], [AB + "mirror.glb", 1.4, -2.05, 0, BS, null, 1.55], [AB + "wall_shelf.glb", -1.9, -2.05, 0, BS, null, 1.6],
    [AB + "towel_stacked.glb", 2.4, -1.75, 0, BS], [AB + "mat.glb", -0.4, -0.3, 90, BS], [AB + "slippers.glb", 0.5, 1.2, 0, BS], [AB + "ducky.glb", -1.5, -0.9, 30, BS, null, 0.95], [AB + "plant.glb", 2.4, 1.6, 0, BS],
    [AB + "toothbrush_cup_decorated.glb", 0.85, -1.75, 0, BS, null, 0.7], [AB + "container_bathroom_A_pink.glb", 1.95, -1.8, 0, BS, null, 0.7], [AB + "candle.glb", -0.4, -1.9, 0, BS], [AB + "towel_pink.glb", 2.4, -1.75, 0, BS, null, 0.42],
    { doll: "f", x: -0.2, z: -0.4, ry: 30, pose: "stand" }], { cam: [1.6, 1.5, 2.0, -0.4, 0.95, -0.6] }],
  ["a_park", "公園", "⛲", [
    [AH + "floor_base.glb", 0, 0, 0, 6, null, -2.99],
    [AP + "fountain.glb", 0, -2.5, 0, 0.8], ...[[-3.2, 1, 90], [3.2, 1, -90], [-2, -6.2, 0], [2, -6.2, 0]].map(([x, z, r]) => [AP + "bench.glb", x, z, r, 0.6]),
    ...[[-4.2, -3.6], [4.2, -3.6], [-4.2, 4.2], [4.2, 4.2]].map(([x, z]) => [AP + "street_lantern.glb", x, z, 0, 0.7]),
    ...[[-6.5, -6], [6.8, -5.5], [-7, 3], [7.2, 4], [-3, -9], [3.5, -9.5], [0, 8.6]].map(([x, z], i) => [AP + (i % 2 ? "tree.glb" : "tree_large.glb"), x, z, i * 50, 1]),
    ...[[-1.6, 2.2], [1.8, 2.6], [-2.4, -4.4], [2.6, -4.6], [-5.5, -1], [5.6, -0.5]].map(([x, z], i) => [AP + (i % 2 ? "flower_A.glb" : "flower_B.glb"), x, z, i * 40, 1.2]),
    ...[[-5.2, 6.2], [5.4, 6.6], [-8.2, -1.5], [8.4, 0]].map(([x, z], i) => [AP + (i % 2 ? "bush.glb" : "bush_large.glb"), x, z, i * 70, 1]),
    // 生け垣で囲む(南の真ん中は入り口)
    ...[-8, -4, 0, 4, 8].map((x) => [AP + "hedge_straight_long.glb", x, -11, 0, 0.8]), ...[-8, -4, 4, 8].map((x) => [AP + "hedge_straight_long.glb", x, 11, 0, 0.8]),
    ...[-8, -4, 0, 4, 8].flatMap((z) => [[AP + "hedge_straight_long.glb", -10.8, z, 90, 0.8], [AP + "hedge_straight_long.glb", 10.8, z, 90, 0.8]]),
    [AP + "trashcan.glb", -4.9, -3.6, 0, 0.6], [AP + "cobble_stones_large.glb", 0, 6, 0, 1.4], [AP + "cobble_stones_large.glb", 0, 9.4, 90, 1.4],
    // 外の家並み
    ...[[-12, -17, 0], [-3, -18, 0], [7, -17.5, 0], [15, -16, -20], [-17, -6, 90], [-17, 5, 90], [17.5, -4, -90], [17, 7, -90], [-12, 17, 180], [10, 17.5, 180]].map(([x, z, r]) => [AH + "house.glb", x, z, r, 1]),
    ...[[-17, -15], [-18, 14], [17.5, -13.5], [18, 15], [0, 17.5], [2, -20]].map(([x, z], i) => [AH + (i % 2 ? "tree.glb" : "tree_large.glb"), x, z, i * 30, 1.2]),
    { doll: "f", x: 0, z: 2.6, ry: 10, pose: "stand" }], { cam: [1.6, 1.6, 7.8, 0, 1.2, 0] }],
  ["a_town", "町の広場", "🏘", [
    ["gravel", 0, 0, 0, 6], ["asset:cozy_town/well.glb", 0, -1, 0, 1.1],
    ["asset:cozy_town/building_1.glb", 0, -19, 0, 1], ["asset:cozy_town/house_1.glb", -12.5, -14, 25, 1], ["asset:cozy_town/house_2.glb", 13, -14.5, -25, 1],
    ["asset:misc/medievaltavern.glb", -19, 0, 90, 1], ["asset:misc/medievalblacksmith.glb", 18.5, 1, -90, 1],
    ["asset:misc/housemedium.glb", -9, 18, 180, 1], ["asset:misc/housesmall.glb", 9, 17.5, 180, 1], ["asset:cozy_town/house_1.glb", 0, 20, 180, 1], ["asset:cozy_town/house_1.glb", 19.5, 15, -135, 1],
    ["asset:cozy_town/crate.glb", 12.6, 4.5, 20, 0.5], ["asset:cozy_town/crate.glb", 13.3, 5.3, 0, 0.5], ["asset:cozy_town/crate.glb", 12.9, 4.9, 40, 0.5, null, 0.75], ["asset:cozy_town/crate.glb", -12.8, -5, 10, 0.5],
    ["asset:cozy_town/fence_1_large.glb", -14, 9, 60, 1], ["asset:cozy_town/fence_1_large.glb", 14, -8.5, -60, 1],
    ...[[-20, -12], [20, -11], [-8, -22], [8, -22.5], [-21, 8], [21.5, 9], [-17, 15], [-14, 20]].map(([x, z]) => ["asset:misc/pinetree.glb", x, z, 0, 1]),
    ...[[-26, -2], [26, -4], [-4, 27], [6, 26], [-25, 20], [25, 21], [0, -28]].map(([x, z]) => ["asset:tree/tree.glb", x, z, x * 7, 1]),
    { doll: "f", x: 0, z: 4.5, ry: 10, pose: "stand" }], { cam: [2.0, 1.7, 10.5, 0, 1.6, 2] }],
];

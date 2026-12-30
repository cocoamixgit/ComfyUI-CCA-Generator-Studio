// しっぽ: 1 本の形を中心の線に沿って曲げて、床・自分の体・ほかの人の体をよけさせる
const N = 14, TAILS = new WeakMap(), BASE = new WeakMap(), COL = new WeakMap();
export const tailBaseGeo = (g) => BASE.get(g) || g;
const isTail = (n) => n.isMesh && !n.isSkinnedMesh && /_Tail_/i.test([].concat(n.material)[0]?.name || "");
// 曲げていない元の形へ戻す(作り直し・点の編集・書き出しの前)
export function tailRest(root) { root.traverse((m) => { const b = m.isMesh && BASE.get(m.geometry); if (b) m.geometry = b; }); const e = TAILS.get(root); if (e) e.stamp = null; TAILS.delete(root); COL.delete(root); }
function find(root) {
  const L = [], acc = new Map();
  const go = (n) => { for (const c of n.children) { if (c.userData?.oid != null && c.userData.oid !== root.userData.oid || c.visible === false) continue; if (isTail(c)) L.push([c]); else if (c.isMesh && !c.isSkinnedMesh && c.userData.part === "acc") { let g = c; while (g && !g.userData.accId) g = g.parent; if (g?.userData.accId === "dogtail" || (g?.userData.accId === "kemotail" && c.userData.tailLine)) { if (!acc.has(g)) { acc.set(g, []); L.push(acc.get(g)); } acc.get(g).push(c); } } go(c); } };
  go(root); return L;
}
// 形を調べる: 付け根からの道のりで輪切りにして、中心の線と太さを出す(腰の骨から見た位置で持つ)
function build(THREE, root, ms) {
  const H = root.userData.dj.hips, inv = new THREE.Matrix4().copy(H.matrixWorld).invert(), v = new THREE.Vector3(), parts = [];
  for (const m of ms) {
    const g0 = BASE.get(m.geometry) || m.geometry, A = g0.attributes.position, NA = g0.attributes.normal, n = A.count, M = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld), nm = new THREE.Matrix3().getNormalMatrix(M), P = new Float32Array(n * 3), Q = new Float32Array(n * 3);
    const inf = m.morphTargetInfluences, MP = g0.morphAttributes.position;
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(A, i); if (inf && MP) for (let k = 0; k < MP.length; k++) if (inf[k]) { const a = MP[k], w = inf[k]; v.x += a.getX(i) * w; v.y += a.getY(i) * w; v.z += a.getZ(i) * w; }
      v.applyMatrix4(M).toArray(P, i * 3); if (NA) v.fromBufferAttribute(NA, i).applyMatrix3(nm).normalize().toArray(Q, i * 3);
    }
    parts.push({ m, g0, n, P, Q: NA ? Q : null, S: new Float32Array(n) });
  }
  // しっぽの種類から作った形は、中心の線・太さ・点ごとの位置が分かっているので、それを使う
  const TL = parts.length === 1 && ms[0].userData.tailLine; if (TL) { const M = new THREE.Matrix4().multiplyMatrices(inv, ms[0].matrixWorld), s = M.getMaxScaleOnAxis(); for (let i = 0; i < parts[0].n; i++) parts[0].S[i] = TL.u[i] * (N - 1); return { parts, c: TL.c(N).map((p) => p.applyMatrix4(M)), r: Float32Array.from(TL.r(N), (x) => x * s), last: 0, own: true }; }
  const B = parts.reduce((a, b) => (b.n > a.n ? b : a)), { P, n } = B, id = new Map(), w = new Int32Array(n), pt = [];
  for (let i = 0; i < n; i++) { const k = `${Math.round(P[i * 3] * 1e4)},${Math.round(P[i * 3 + 1] * 1e4)},${Math.round(P[i * 3 + 2] * 1e4)}`; if (!id.has(k)) { id.set(k, pt.length); pt.push([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]); } w[i] = id.get(k); }
  const adj = pt.map(() => new Set()), ix = B.g0.index, cnt = ix ? ix.count : n;
  for (let t = 0; t + 2 < cnt; t += 3) { const a = w[ix ? ix.getX(t) : t], b = w[ix ? ix.getX(t + 1) : t + 1], c = w[ix ? ix.getX(t + 2) : t + 2]; adj[a].add(b).add(c); adj[b].add(a).add(c); adj[c].add(a).add(b); }
  const D = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const far = (s0) => { const d = new Float64Array(pt.length).fill(Infinity), done = new Uint8Array(pt.length); for (const s of s0) d[s] = 0; for (;;) { let k = -1, b = Infinity; for (let i = 0; i < d.length; i++) if (!done[i] && d[i] < b) { b = d[i]; k = i; } if (k < 0) break; done[k] = 1; for (const q of adj[k]) { const e = b + D(pt[k], pt[q]); if (e < d[q]) d[q] = e; } } return d; };
  // 両端: いちばん離れた 2 点。腰に近い方が付け根
  const top = (d) => { let k = 0; for (let i = 0; i < d.length; i++) if (d[i] < Infinity && d[i] > (d[k] < Infinity ? d[k] : -1)) k = i; return k; };
  const a = top(far([0])), b = top(far([a])), r0 = Math.hypot(...pt[a]) < Math.hypot(...pt[b]) ? a : b, d = far([r0]), len = Math.max(...[...d].filter((x) => x < Infinity));
  if (!(len > 0.02)) return null;
  const C = Array.from({ length: N }, () => [0, 0, 0, 0]);
  pt.forEach((p, i) => { if (!(d[i] < Infinity)) return; const u = d[i] / len * (N - 1); for (let q = 0; q < N; q++) { const k = Math.exp(-((u - q) ** 2) * 2.2); C[q][0] += p[0] * k; C[q][1] += p[1] * k; C[q][2] += p[2] * k; C[q][3] += k; } });
  const c = C.map((x) => new THREE.Vector3(x[0] / x[3], x[1] / x[3], x[2] / x[3])), r = new Float32Array(N), rn = new Float32Array(N);
  for (const q of parts) for (let i = 0; i < q.n; i++) { // 中心の線のいちばん近い所
    let bd = Infinity, bu = 0; v.fromArray(q.P, i * 3);
    for (let k = 0; k + 1 < N; k++) { const ab = c[k + 1].clone().sub(c[k]), t = Math.min(1, Math.max(0, v.clone().sub(c[k]).dot(ab) / (ab.lengthSq() || 1))), e = c[k].clone().addScaledVector(ab, t).distanceTo(v); if (e < bd) { bd = e; bu = k + t; } }
    q.S[i] = bu; const k = Math.round(bu); r[k] += bd; rn[k]++;
  }
  for (let k = 0; k < N; k++) r[k] = rn[k] ? r[k] / rn[k] : r[Math.max(0, k - 1)];
  return { parts, c, r, last: 0 };
}
// 体の太さ: 今の形の点から、骨ごとに横・前後の太さを測る。sample: [位置, 骨の名前]
const SEG = { hips: ["hips", "chest"], chest: ["chest", "neck"], head: ["head", null] };
for (const L of "LR") Object.assign(SEG, { ["arm" + L]: ["arm" + L, "fore" + L], ["fore" + L]: ["fore" + L, "hand" + L], ["hand" + L]: ["hand" + L, "f23" + L], ["thigh" + L]: ["thigh" + L, "shin" + L], ["shin" + L]: ["shin" + L, "foot" + L] });
const OFHB = { hips: "hips", spine: "hips", chest: "chest", upperChest: "chest", neck: "chest", head: "head" };
for (const [L, s] of [["L", "left"], ["R", "right"]]) Object.assign(OFHB, { [s + "UpperArm"]: "arm" + L, [s + "LowerArm"]: "fore" + L, [s + "Hand"]: "hand" + L, [s + "UpperLeg"]: "thigh" + L, [s + "LowerLeg"]: "shin" + L, [s + "Foot"]: "shin" + L, [s + "Toes"]: "shin" + L });
function frame(THREE, J, k, H) {
  if (k === "pelv") { // 腰から太ももの半ばまで(スカートの中・足の間も体とみなす)
    if (!J.hips || !J.thighL || !J.shinL) return null;
    const P = (n) => J[n].getWorldPosition(new THREE.Vector3()), A = P("hips"), a = P("shinL").sub(P("thighL")), b = P("shinR").sub(P("thighR")), l = a.length() * 0.6, Y = a.normalize().add(b.normalize());
    if (Y.lengthSq() < 0.05) return null; Y.normalize();
    const X = new THREE.Vector3(1, 0, 0).applyQuaternion(J.hips.getWorldQuaternion(new THREE.Quaternion())); X.addScaledVector(Y, -X.dot(Y)).normalize();
    return { A, Y, X, Z: new THREE.Vector3().crossVectors(X, Y), l };
  }
  const [a, b] = SEG[k]; if (!J[a] || (b && !J[b])) return null;
  const A = J[a].getWorldPosition(new THREE.Vector3()), q = J[a].getWorldQuaternion(new THREE.Quaternion()), X = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
  let Bp; if (b) Bp = J[b].getWorldPosition(new THREE.Vector3()); else { Bp = A.clone().add(new THREE.Vector3(0, H * 0.1, 0).applyQuaternion(q)); }
  const Y = Bp.clone().sub(A), l = Y.length() || 1e-6; Y.multiplyScalar(1 / l); X.addScaledVector(Y, -X.dot(Y)).normalize(); const Z = new THREE.Vector3().crossVectors(X, Y);
  return { A, Y, X, Z, l };
}
function colliders(THREE, root, sampleOf) {
  const J = root.userData.dj, H = (root.userData.dm?.H || 1.6) * root.getWorldScale(new THREE.Vector3()).y, ver = root.userData.vm?.ver;
  let e = COL.get(root);
  const F = {}; for (const k of [...Object.keys(SEG), "pelv"]) F[k] = frame(THREE, J, k, H);
  if (!e || e.ver !== ver) {
    const by = {}; for (const [P, hb] of sampleOf(root)) for (let i = 0; i < hb.length; i++) {
      const k = OFHB[hb[i]], g = /^(hips|thigh)/.test(k || "") && F.pelv; if (g) { const x = P[i * 3] - g.A.x, y = P[i * 3 + 1] - g.A.y, z = P[i * 3 + 2] - g.A.z, t = x * g.Y.x + y * g.Y.y + z * g.Y.z; if (t > 0 && t < g.l) { (by.pelv ||= [[], []])[0].push(x * g.X.x + y * g.X.y + z * g.X.z); by.pelv[1].push(x * g.Z.x + y * g.Z.y + z * g.Z.z); } }
      const f = k && F[k]; if (!f) continue;
      const x = P[i * 3] - f.A.x, y = P[i * 3 + 1] - f.A.y, z = P[i * 3 + 2] - f.A.z, t = x * f.Y.x + y * f.Y.y + z * f.Y.z; if (t < -0.1 * H || t > f.l + 0.06 * H) continue;
      (by[k] ||= [[], [], []])[0].push(x * f.X.x + y * f.X.y + z * f.X.z); by[k][1].push(x * f.Z.x + y * f.Z.y + z * f.Z.z);
    }
    e = { ver, R: {} };
    for (const [k, [X, Z]] of Object.entries(by)) { X.sort((a, b) => a - b); Z.sort((a, b) => a - b); const q = (L, t) => L[Math.floor((L.length - 1) * t)]; e.R[k] = { cx: (q(X, 0.03) + q(X, 0.97)) / 2 / H, cz: (q(Z, 0.03) + q(Z, 0.97)) / 2 / H, rx: (q(X, 0.97) - q(X, 0.03)) / 2 / H, rz: (q(Z, 0.97) - q(Z, 0.03)) / 2 / H }; }
    COL.set(root, e);
  }
  const out = [];
  for (const [k, R] of Object.entries(e.R)) { const f = F[k]; if (f) out.push({ k, root, A: f.A.clone().addScaledVector(f.X, R.cx * H).addScaledVector(f.Z, R.cz * H), Y: f.Y, X: f.X, Z: f.Z, l: f.l, rx: Math.max(R.rx * H, 0.01), rz: Math.max(R.rz * H, 0.01) }); }
  return out;
}
// 点 p(半径 r)が体の中なら、外へ押し出す量(戻り値は食い込みの深さ)
function push(c, p, r, o) {
  const x = p.x - c.A.x, y = p.y - c.A.y, z = p.z - c.A.z, t0 = x * c.Y.x + y * c.Y.y + z * c.Y.z, t = Math.min(c.l, Math.max(0, t0)), e = t0 - t, rx = c.rx + r, rz = c.rz + r, ry = Math.min(rx, rz);
  if (Math.abs(e) >= ry) return 0;
  const a = x * c.X.x + y * c.X.y + z * c.X.z, b = x * c.Z.x + y * c.Z.y + z * c.Z.z, k = Math.hypot(a / rx, b / rz, e / ry);
  if (k >= 1) return 0;
  const kk = Math.max(k, 1e-3), ga = a / (rx * rx) / kk, gb = (b || 1e-4) / (rz * rz) / kk, ge = e / (ry * ry) / kk, g2 = ga * ga + gb * gb + ge * ge, s = Math.min((1 - k) / g2, 4 * ry);
  const da = ga * s, db = gb * s, de = ge * s;
  o.set(c.X.x * da + c.Z.x * db + c.Y.x * de, c.X.y * da + c.Z.y * db + c.Y.y * de, c.X.z * da + c.Z.z * db + c.Y.z * de);
  return Math.min(o.length(), (1 - k) * Math.min(rx, rz));
}
const YAW = [0, 0.6, -0.6, 1.2, -1.2, 1.75, -1.75, 2.4, -2.4, Math.PI];
function solve(THREE, T, HM, cols, root, up, y0) {
  const sc = HM.getMaxScaleOnAxis(), W = T.c.map((p) => p.clone().applyMatrix4(HM)), r = T.r.map((x) => x * sc), o = new THREE.Vector3(), seg = []; for (let i = 1; i < N; i++) seg.push(W[i].distanceTo(W[i - 1]));
  const L = seg.reduce((a, b) => a + b, 0), soft = (c, i) => (c.root === root && /^(hips|pelv|thigh|chest)/.test(c.k) ? Math.min(1, Math.max(0, (i - 1) / 3)) : 1); // 付け根は腰に埋まっているので、だんだん効かせる
  const lie = Math.abs(new THREE.Vector3(0, 1, 0).transformDirection(HM).dot(up)) < 0.6, under = (c, q, i) => lie && c.root === root && !/^(arm|fore|hand)/.test(c.k) && q.dot(up) - y0 < r[i] * 2.6;
  // 形を決めたしっぽ(own)は、立っている間は自分の体ではよけない(決めた角度のまま出す)。座る・寝るなどで体や床に当たるときだけよける
  const J = root.userData.dj, down = (a, b) => { const p = J[a]?.getWorldPosition(new THREE.Vector3()), q = J[b]?.getWorldPosition(new THREE.Vector3()); return !p || !q || q.sub(p).normalize().dot(up) < -0.8; };
  const stand = T.own && new THREE.Vector3(0, 1, 0).transformDirection(HM).dot(up) > 0.85 && down("thighL", "shinL") && down("thighR", "shinR");
  const near = cols.filter((c) => !(stand && c.root === root) && c.A.clone().addScaledVector(c.Y, c.l / 2).distanceTo(W[0]) < L + c.l + Math.max(c.rx, c.rz));
  const depth = (p) => { let s = 0; for (let i = 1; i < N; i++) { for (const c of near) { const f = under(c, p[i], i) ? 0 : soft(c, i); if (f) { const d = push(c, p[i], r[i] * 0.8, o) * f; if (d > 0.002) s += d; } } const h = p[i].dot(up) - y0 - r[i] * 0.6; if (h < -0.002) s -= h; } return s; };
  if (depth(W) < 0.004) return null;
  const ax = W[2].clone().sub(W[0]).normalize(), bk = new THREE.Vector3(0, 0, -1).transformDirection(HM); ax.add(bk).normalize();
  // 寝ているときは床に沿わせる。前(お腹の側)へは回り込ませない
  const hi = (a) => a.reduce((x, q) => x + Math.max(0, q.dot(up) - y0 - 0.05 * L), 0) / N / L, fw = (a) => a.reduce((x, q) => x - Math.min(0, q.clone().sub(W[0]).dot(bk)), 0) / N / L;
  const flat = [W[0].clone()]; for (let i = 1; i < N; i++) flat.push(flat[i - 1].clone().addScaledVector(W[i].clone().sub(W[i - 1]).normalize().multiplyScalar(0.3).addScaledVector(ax, 0.7).normalize(), seg[i - 1])); // すき間がせまいときのための、まっすぐに近い形
  let best = null;
  // yaw: 後ろへ伸びる向きのまわりに回す。tilt: すぐ後ろに人や床があるとき、付け根から横へ寝かせる
  const cu = W[N - 1].clone().sub(W[0]); cu.addScaledVector(ax, -cu.dot(ax)); if (cu.lengthSq() < 1e-8) cu.set(0, 1, 0).transformDirection(HM); cu.normalize();
  for (const tilt of [0, 1.1, 1.5]) for (const yaw of YAW) {
    const tq = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3().crossVectors(ax, cu.clone().applyAxisAngle(ax, yaw)).normalize(), tilt);
    const I = (tilt > 1.4 ? flat : W).map((p) => p.clone().sub(W[0]).applyAxisAngle(ax, yaw).applyQuaternion(tq).add(W[0])), p = I.map((x) => x.clone());
    const pass = (k) => {
      for (let i = 2; i < N - 1; i++) { o.copy(p[i - 1]).add(p[i + 1]).multiplyScalar(0.5); p[i].lerp(o, 0.05 * k); }
      for (let i = 1; i < N; i++) p[i].lerp(I[i], 0.015 * k * (1 - i / N * 0.6));
      for (let i = 1; i < N; i++) { for (const c of near) { const f = under(c, p[i], i) ? 0 : soft(c, i); if (f && push(c, p[i], r[i] * 1.1, o)) p[i].addScaledVector(o, f * 0.8); } const h = p[i].dot(up) - y0 - r[i]; if (h < 0) p[i].addScaledVector(up, -h); }
      for (let i = 1; i < N; i++) { o.copy(p[i]).sub(p[i - 1]); const d = o.length() || 1e-6; p[i].copy(p[i - 1]).addScaledVector(o, seg[i - 1] / d); }
    };
    for (let q = 0; q < 70; q++) pass(q < 50 ? 1 : 0.3);
    let e = depth(p) / L * 60, bend = 0; for (let i = 2; i < N; i++) { const t0 = p[i - 1].clone().sub(p[i - 2]).normalize(), t1 = p[i].clone().sub(p[i - 1]).normalize(), a = Math.acos(Math.min(1, Math.max(-1, t0.dot(t1)))); if (a > 0.5) bend += (a - 0.5) * 2; }
    let mv = 0; for (let i = 1; i < N; i++) mv += p[i].distanceToSquared(I[i]) / (L * L); e += bend + mv * 0.4 + Math.abs(yaw) * 0.12 + tilt * 0.25 - (yaw + tilt * 10 === T.last ? 0.25 : 0);
    e += fw(p) * 6 + (lie ? hi(p) * 5 : 0);
    if (!best || e < best.e) best = { e, p, yaw: yaw + tilt * 10 };
  }
  T.last = best.yaw;
  // 体に押された所が角に折れないように、進む向きをならしてから、もう一度つなぎ直す
  for (let q = 0; q < 6; q++) {
    const p = best.p; if (q && q < 5) for (let i = 1; i < N; i++) { for (const c of near) { const f = under(c, p[i], i) ? 0 : soft(c, i); if (f && push(c, p[i], r[i], o)) p[i].addScaledVector(o, f * 0.5); } const h = p[i].dot(up) - y0 - r[i]; if (h < 0) p[i].addScaledVector(up, -h); }
    let t = []; for (let i = 1; i < N; i++) t.push(p[i].clone().sub(p[i - 1]).normalize());
    for (let z = 0; z < 4; z++) t = t.map((x, i) => (i ? x.clone().multiplyScalar(2).add(t[i - 1]).add(t[Math.min(t.length - 1, i + 1)]).normalize() : x));
    for (let i = 1; i < N; i++) p[i].copy(p[i - 1]).addScaledVector(t[i - 1], seg[i - 1]);
  }
  return { W, p: best.p };
}
function bend(THREE, T, HM, S) {
  if (!S) { for (const q of T.parts) if (q.m.geometry !== q.g0) q.m.geometry = q.g0; return; }
  // 節ごとの回し方: 前の節の回し方に、向きの差を足していく(ねじれない)
  // 節の間も、なめらかな線でつなぐ(4 倍に細かくする)
  const F = 4, fine = (a) => { const c = new THREE.CatmullRomCurve3(a, false, "centripetal"); return Array.from({ length: (N - 1) * F + 1 }, (_, i) => c.getPoint(i / ((N - 1) * F))); }, W = fine(S.W), p = fine(S.p);
  const R = [], q0 = new THREE.Quaternion(), tan = (a, i) => a[Math.min(a.length - 1, i + 1)].clone().sub(a[Math.max(0, i - 1)]).normalize(), v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let i = 0; i < W.length; i++) { const q = i ? R[i - 1].clone() : q0.clone(); R.push(new THREE.Quaternion().setFromUnitVectors(tan(W, i).applyQuaternion(q), tan(p, i)).multiply(q)); }
  for (const t of T.parts) {
    if (!t.g) { t.g = new THREE.BufferGeometry(); for (const [k, x] of Object.entries(t.g0.attributes)) t.g.setAttribute(k, k === "position" || k === "normal" ? new THREE.BufferAttribute(new Float32Array(t.n * 3), 3) : x); t.g.setIndex(t.g0.index); for (const x of t.g0.groups) t.g.addGroup(x.start, x.count, x.materialIndex); t.g.userData = t.g0.userData; BASE.set(t.g, t.g0); }
    const O = t.g.attributes.position, ON = t.Q && t.g.attributes.normal, inv = new THREE.Matrix4().copy(t.m.matrixWorld).invert(), nm = new THREE.Matrix3().getNormalMatrix(inv), hn = new THREE.Matrix3().getNormalMatrix(HM);
    for (let i = 0; i < t.n; i++) {
      const u = t.S[i] * F, k = Math.min(W.length - 2, Math.floor(u)), w = u - k; v.fromArray(t.P, i * 3).applyMatrix4(HM);
      a.copy(v).sub(W[k]).applyQuaternion(R[k]).add(p[k]); b.copy(v).sub(W[k + 1]).applyQuaternion(R[k + 1]).add(p[k + 1]); a.lerp(b, w).applyMatrix4(inv); O.setXYZ(i, a.x, a.y, a.z);
      if (ON) { v.fromArray(t.Q, i * 3).applyMatrix3(hn); a.copy(v).applyQuaternion(R[k]); b.copy(v).applyQuaternion(R[k + 1]); a.lerp(b, w).applyMatrix3(nm).normalize(); ON.setXYZ(i, a.x, a.y, a.z); }
    }
    O.needsUpdate = true; if (ON) ON.needsUpdate = true; t.g.boundingBox = null; t.g.boundingSphere = null; t.m.geometry = t.g; t.m.frustumCulled = false;
  }
}
// 人物みんなの今の姿勢に合わせて、しっぽを曲げ直す。変わっていなければ何もしない。戻り値: 形が変わったか
export function tailTick(THREE, roots, sampleOf) {
  const L = roots.filter((r) => r.userData.dj?.hips && r.userData.vm); let has = false;
  for (const r of L) { let e = TAILS.get(r); if (!e || e.ver !== r.userData.vm.ver) { e = { ver: r.userData.vm.ver, list: null, stamp: null, last: e?.last }; TAILS.set(r, e); r.updateMatrixWorld(true); e.list = find(r).map((ms) => { try { return build(THREE, r, ms); } catch (x) { console.warn("[CCA 3D] tail", x); return null; } }).filter(Boolean); if (e.last) e.list.forEach((t) => { t.last = e.last; }); } if (e.list.length) has = true; }
  if (!has) return false;
  let h = 0, i = 1; for (const r of L) for (const j of Object.values(r.userData.dj)) { const m = j.matrixWorld.elements; h += (m[12] * 3.1 + m[13] * 5.7 + m[14] * 7.3 + m[0] * 1.3 + m[5] * 1.7 + m[6] * 2.3) * (1 + (i++ % 97) * 0.13); }
  h = Math.round(h * 2e3);
  if (L.every((r) => TAILS.get(r).stamp === h)) return false;
  const cols = L.flatMap((r) => colliders(THREE, r, sampleOf)), up = new THREE.Vector3(0, 1, 0); let ch = false;
  for (const r of L) {
    const e = TAILS.get(r); e.stamp = h; if (!e.list.length) continue;
    const HM = r.userData.dj.hips.matrixWorld, y0 = r.getWorldPosition(new THREE.Vector3()).y;
    for (const T of e.list) { bend(THREE, T, HM, solve(THREE, T, HM, cols, r, up, y0)); e.last = T.last; ch = true; }
  }
  return ch;
}

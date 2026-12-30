// 3D 編集の揺れ物(髪・スカートなど)の計算。VRM の揺れ物と同じ式を、骨と当たり判定をまとめた配列で計算する。
const mul = (O, o, A, a, B, b) => {
  const a0 = A[a], a1 = A[a + 1], a2 = A[a + 2], a4 = A[a + 4], a5 = A[a + 5], a6 = A[a + 6], a8 = A[a + 8], a9 = A[a + 9], a10 = A[a + 10];
  for (let c = 0; c < 4; c++) {
    const x = B[b + c * 4], y = B[b + c * 4 + 1], z = B[b + c * 4 + 2], w = c === 3 ? 1 : 0;
    O[o + c * 4] = a0 * x + a4 * y + a8 * z + (w ? A[a + 12] : 0);
    O[o + c * 4 + 1] = a1 * x + a5 * y + a9 * z + (w ? A[a + 13] : 0);
    O[o + c * 4 + 2] = a2 * x + a6 * y + a10 * z + (w ? A[a + 14] : 0);
    O[o + c * 4 + 3] = w;
  }
};
const put = (O, o, p, q0, q1, q2, q3, s) => {
  const x2 = q0 + q0, y2 = q1 + q1, z2 = q2 + q2, xx = q0 * x2, xy = q0 * y2, xz = q0 * z2, yy = q1 * y2, yz = q1 * z2, zz = q2 * z2, wx = q3 * x2, wy = q3 * y2, wz = q3 * z2;
  O[o] = (1 - (yy + zz)) * s.x; O[o + 1] = (xy + wz) * s.x; O[o + 2] = (xz - wy) * s.x; O[o + 3] = 0;
  O[o + 4] = (xy - wz) * s.y; O[o + 5] = (1 - (xx + zz)) * s.y; O[o + 6] = (yz + wx) * s.y; O[o + 7] = 0;
  O[o + 8] = (xz + wy) * s.z; O[o + 9] = (yz - wx) * s.z; O[o + 10] = (1 - (xx + yy)) * s.z; O[o + 11] = 0;
  O[o + 12] = p.x; O[o + 13] = p.y; O[o + 14] = p.z; O[o + 15] = 1;
};

function build(mgr) {
  mgr._sortJoints();
  const J = mgr._sortedJoints, at = new Map(), N = [];
  // 骨: 揺れる骨と、その下の揺れない骨(次の揺れる骨・当たり判定まで)を、親から順に並べる
  const byBone = new Map(J.map((j) => [j.bone, j]));
  if (byBone.size !== J.length) return null;
  const down = (n, p) => { for (const c of n.children) { if (byBone.has(c)) continue; const i = N.length; N.push({ n: c, p, j: null, jp: null }); at.set(c, i); down(c, i); } };
  for (const j of J) {
    if (j.center || j.limit || j.bone.parent == null) return null;
    const pi = at.has(j.bone.parent) ? at.get(j.bone.parent) : -1, i = N.length;
    N.push({ n: j.bone, p: pi, j }); at.set(j.bone, i); down(j.bone, i);
  }
  const cols = [], cat = new Map(), list = [], lim = [], from = new Int32Array(J.length + 1), cg = [];
  J.forEach((j, k) => {
    from[k] = list.length; cg.push(j.colliderGroups);
    for (const g of j.colliderGroups) for (const c of g.colliders) {
      if (c.ccaGone) continue;
      let i = cat.get(c);
      if (i === undefined) { i = cols.length; cat.set(c, i); cols.push({ c, node: at.has(c) ? at.get(c) : -1, t: c.shape.type === "sphere" ? 0 : c.shape.type === "capsule" ? 1 : c.shape.type === "plane" ? 2 : 9, i: c.shape.inside ? 1 : 0 }); }
      list.push(i); lim.push(j.ccaLim?.get(c) ?? 1e9);
    }
  });
  from[J.length] = list.length;
  if (cols.some((c) => c.t === 9)) return null;
  const n = N.length, jn = new Int32Array(n).fill(-1); let k = 0; N.forEach((e, i) => { if (e.j) jn[i] = k++; });
  const moving = new Map(); cols.forEach((c, i) => { if (c.node >= 0) { let L = moving.get(c.node); if (!L) moving.set(c.node, (L = [])); L.push(i); } });
  return { J, N, jn, cols, cg, list: Int32Array.from(list), lim: Float64Array.from(lim), from, moving, W: new Float64Array(n * 16), L0: new Float64Array(J.length * 16), Q: new Float64Array(J.length * 4), cur: new Float64Array(J.length * 3), prv: new Float64Array(J.length * 3), set: new Float64Array(J.length * 6), C: new Float64Array(cols.length * 8) };
}
const same = (F, mgr) => { if (mgr._isSortedJointsDirty || F.J !== mgr._sortedJoints) return false; for (let k = 0; k < F.J.length; k++) if (F.cg[k] !== F.J[k].colliderGroups) return false; return true; };

// 当たり判定の世界の位置
function place(F, i, E) {
  const { c, t } = F.cols[i], C = F.C, o = i * 8, s = c.shape;
  if (t === 2) {
    const e = c.colliderMatrix.elements, nx = s.normal ? s.normal.x : 0, ny = s.normal ? s.normal.y : 1, nz = s.normal ? s.normal.z : 0;
    let x, y, z;
    { const a = e[0], b = e[1], d = e[2], f = e[4], g = e[5], h = e[6], k = e[8], l = e[9], m = e[10]; x = (g * m - h * l) * nx + (d * l - b * m) * ny + (b * h - d * g) * nz; y = (h * k - f * m) * nx + (a * m - d * k) * ny + (d * f - a * h) * nz; z = (f * l - g * k) * nx + (b * k - a * l) * ny + (a * g - b * f) * nz; }
    const l = Math.hypot(x, y, z) || 1; C[o] = e[12]; C[o + 1] = e[13]; C[o + 2] = e[14]; C[o + 3] = x / l; C[o + 4] = y / l; C[o + 5] = z / l; return;
  }
  const p = s.offset || { x: 0, y: 0, z: 0 }; C[o] = E[0] * p.x + E[4] * p.y + E[8] * p.z + E[12]; C[o + 1] = E[1] * p.x + E[5] * p.y + E[9] * p.z + E[13]; C[o + 2] = E[2] * p.x + E[6] * p.y + E[10] * p.z + E[14];
  if (t === 1) { const x = s.tail.x - p.x, y = s.tail.y - p.y, z = s.tail.z - p.z; C[o + 3] = E[0] * x + E[4] * y + E[8] * z; C[o + 4] = E[1] * x + E[5] * y + E[9] * z; C[o + 5] = E[2] * x + E[6] * y + E[10] * z; C[o + 6] = C[o + 3] ** 2 + C[o + 4] ** 2 + C[o + 5] ** 2; }
  C[o + 7] = s.radius;
}

// reset: 元の形から始める。steps 回、dt 秒ずつ進めて、最後に動いた量を返す
export function runSprings(mgr, steps, dt, reset = false) {
  let F = mgr.ccaFast;
  if (!F || !same(F, mgr)) { F = build(mgr); mgr.ccaFast = F; }
  if (!F) { if (reset) mgr.reset(); for (let k = 0; k < steps; k++) mgr.update(dt); return 0; }
  const { J, N, jn, W, L0, Q, cur, prv, set, C, list, lim, from, cols, moving } = F, n = N.length, nj = J.length, PW = new Float64Array(16), T = new Float64Array(16);
  for (let k = 0; k < nj; k++) {
    const j = J[k], s = j.settings, q = j.bone.quaternion, a = j._currentTail, b = j._prevTail, e = j._initialLocalMatrix.elements;
    for (let i = 0; i < 16; i++) L0[k * 16 + i] = e[i];
    Q[k * 4] = q.x; Q[k * 4 + 1] = q.y; Q[k * 4 + 2] = q.z; Q[k * 4 + 3] = q.w;
    cur[k * 3] = a.x; cur[k * 3 + 1] = a.y; cur[k * 3 + 2] = a.z; prv[k * 3] = b.x; prv[k * 3 + 1] = b.y; prv[k * 3 + 2] = b.z;
    const o = k * 6; set[o] = s.stiffness * dt; set[o + 1] = 1 - s.dragForce; set[o + 2] = s.gravityDir.x * s.gravityPower * dt; set[o + 3] = s.gravityDir.y * s.gravityPower * dt; set[o + 4] = s.gravityDir.z * s.gravityPower * dt; set[o + 5] = s.hitRadius;
  }
  for (let i = 0; i < cols.length; i++) if (cols[i].t === 2 && cols[i].c.parent) cols[i].c.updateWorldMatrix(false, false);
  for (let i = 0; i < cols.length; i++) if (cols[i].node < 0) place(F, i, cols[i].c.matrixWorld.elements);
  const parent = (e) => { if (e.p >= 0) return e.p * 16; const E = e.n.parent.matrixWorld.elements; for (let i = 0; i < 16; i++) PW[i] = E[i]; return -1; };
  const after = (i) => { const L = moving.get(i); if (L) { const E = W.subarray(i * 16, i * 16 + 16); for (const c of L) place(F, c, E); } };
  if (reset) for (let i = 0; i < n; i++) {
    const e = N[i], po = parent(e), P = po < 0 ? PW : W, p = po < 0 ? 0 : po, k = jn[i];
    if (k < 0) { mul(W, i * 16, P, p, e.n.matrix.elements, 0); after(i); continue; }
    const r = e.j._initialLocalRotation, c = e.j._initialLocalChildPosition, o = i * 16;
    Q[k * 4] = r.x; Q[k * 4 + 1] = r.y; Q[k * 4 + 2] = r.z; Q[k * 4 + 3] = r.w;
    put(T, 0, e.n.position, r.x, r.y, r.z, r.w, e.n.scale); mul(W, o, P, p, T, 0); after(i);
    for (let q = 0; q < 3; q++) cur[k * 3 + q] = prv[k * 3 + q] = W[o + q] * c.x + W[o + 4 + q] * c.y + W[o + 8 + q] * c.z + W[o + 12 + q];
  }
  const M = new Float64Array(16);
  for (let st = 0; st < steps; st++) for (let i = 0; i < n; i++) {
    const e = N[i], po = parent(e), P = po < 0 ? PW : W, p = po < 0 ? 0 : po, k = jn[i], o = i * 16;
    if (k < 0) { mul(W, o, P, p, e.n.matrix.elements, 0); after(i); continue; }
    const j = e.j, bp = e.n.position, ax = j._boneAxis, r0 = j._initialLocalRotation, so = k * 6, k3 = k * 3;
    const wx = P[p] * bp.x + P[p + 4] * bp.y + P[p + 8] * bp.z + P[p + 12], wy = P[p + 1] * bp.x + P[p + 5] * bp.y + P[p + 9] * bp.z + P[p + 13], wz = P[p + 2] * bp.x + P[p + 6] * bp.y + P[p + 10] * bp.z + P[p + 14];
    mul(M, 0, P, p, L0, k * 16);
    // 骨の長さ
    put(T, 0, bp, Q[k * 4], Q[k * 4 + 1], Q[k * 4 + 2], Q[k * 4 + 3], e.n.scale); mul(W, o, P, p, T, 0);
    const cp = j.child ? j.child.position : j._initialLocalChildPosition;
    const lx = W[o] * cp.x + W[o + 4] * cp.y + W[o + 8] * cp.z, ly = W[o + 1] * cp.x + W[o + 5] * cp.y + W[o + 9] * cp.z, lz = W[o + 2] * cp.x + W[o + 6] * cp.y + W[o + 10] * cp.z, len = Math.sqrt(lx * lx + ly * ly + lz * lz);
    let dx = M[0] * ax.x + M[4] * ax.y + M[8] * ax.z, dy = M[1] * ax.x + M[5] * ax.y + M[9] * ax.z, dz = M[2] * ax.x + M[6] * ax.y + M[10] * ax.z, dl = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    const sf = set[so] / dl, kd = set[so + 1];
    let x = cur[k3] + (cur[k3] - prv[k3]) * kd + dx * sf + set[so + 2] - wx, y = cur[k3 + 1] + (cur[k3 + 1] - prv[k3 + 1]) * kd + dy * sf + set[so + 3] - wy, z = cur[k3 + 2] + (cur[k3 + 2] - prv[k3 + 2]) * kd + dz * sf + set[so + 4] - wz;
    let l = Math.sqrt(x * x + y * y + z * z) || 1; x = x / l * len + wx; y = y / l * len + wy; z = z / l * len + wz;
    const hr0 = set[so + 5];
    for (let q = from[k]; q < from[k + 1]; q++) {
      const ci = list[q], ce = cols[ci], c = ci * 8, hr = Math.min(hr0, lim[q]);
      let ex = x - C[c], ey = y - C[c + 1], ez = z - C[c + 2], h;
      if (ce.t === 2) { h = ex * C[c + 3] + ey * C[c + 4] + ez * C[c + 5] - hr; if (!(h < 0)) continue; ex = C[c + 3]; ey = C[c + 4]; ez = C[c + 5]; }
      else {
        if (ce.t === 1) { const d = C[c + 3] * ex + C[c + 4] * ey + C[c + 5] * ez, L2 = C[c + 6]; if (d > 0) { const u = L2 <= d ? 1 : d / L2; ex -= C[c + 3] * u; ey -= C[c + 4] * u; ez -= C[c + 5] * u; } }
        const d2 = ex * ex + ey * ey + ez * ez, R = C[c + 7];
        if (ce.i) { const d = Math.sqrt(d2); h = R - hr - d; if (!(h < 0)) continue; ex /= -d; ey /= -d; ez /= -d; }
        else { const rr = R + hr; if (rr <= 0 || !(d2 < rr * rr)) continue; const d = Math.sqrt(d2) || 1e-9; h = d - rr; ex /= d; ey /= d; ez /= d; }
      }
      x += -h * ex - wx; y += -h * ey - wy; z += -h * ez - wz;
      l = Math.sqrt(x * x + y * y + z * z) || 1; x = x / l * len + wx; y = y / l * len + wy; z = z / l * len + wz;
    }
    // 足した服の列: はじめの形より体の内側へは入れない(向きは、つなぐ先の骨と一緒に回る)
    if (j.ccaIn) {
      const { b, p: ip, n: iv } = j.ccaIn, E = b.matrixWorld.elements, s = Math.hypot(E[0], E[1], E[2]) || 1, nx = (E[0] * iv.x + E[4] * iv.y + E[8] * iv.z) / s, ny = (E[1] * iv.x + E[5] * iv.y + E[9] * iv.z) / s, nz = (E[2] * iv.x + E[6] * iv.y + E[10] * iv.z) / s;
      const d = (x - (E[0] * ip.x + E[4] * ip.y + E[8] * ip.z + E[12])) * nx + (y - (E[1] * ip.x + E[5] * ip.y + E[9] * ip.z + E[13])) * ny + (z - (E[2] * ip.x + E[6] * ip.y + E[10] * ip.z + E[14])) * nz + 0.004 * s;
      if (d < 0) { x -= d * nx + wx; y -= d * ny + wy; z -= d * nz + wz; l = Math.sqrt(x * x + y * y + z * z) || 1; x = x / l * len + wx; y = y / l * len + wy; z = z / l * len + wz; }
    }
    prv[k3] = cur[k3]; prv[k3 + 1] = cur[k3 + 1]; prv[k3 + 2] = cur[k3 + 2]; cur[k3] = x; cur[k3 + 1] = y; cur[k3 + 2] = z;
    // 先の位置に向く回転
    const a = M[0], b = M[1], c = M[2], d = M[4], f = M[5], g = M[6], h = M[8], m = M[9], q = M[10], t0 = f * q - g * m, t1 = g * h - d * q, t2 = d * m - f * h, det = a * t0 + b * t1 + c * t2 || 1e-12, vx = x - M[12], vy = y - M[13], vz = z - M[14];
    let ux = (t0 * vx + t1 * vy + t2 * vz) / det, uy = ((c * m - b * q) * vx + (a * q - c * h) * vy + (b * h - a * m) * vz) / det, uz = ((b * g - c * f) * vx + (c * d - a * g) * vy + (a * f - b * d) * vz) / det;
    l = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1; ux /= l; uy /= l; uz /= l;
    let r = ax.x * ux + ax.y * uy + ax.z * uz + 1, qx, qy, qz, qw;
    if (r < Number.EPSILON) { qw = 0; if (Math.abs(ax.x) > Math.abs(ax.z)) { qx = -ax.y; qy = ax.x; qz = 0; } else { qx = 0; qy = -ax.z; qz = ax.y; } } else { qx = ax.y * uz - ax.z * uy; qy = ax.z * ux - ax.x * uz; qz = ax.x * uy - ax.y * ux; qw = r; }
    l = Math.sqrt(qx * qx + qy * qy + qz * qz + qw * qw) || 1; qx /= l; qy /= l; qz /= l; qw /= l;
    const X = r0.x, Y = r0.y, Z = r0.z, Wq = r0.w, k4 = k * 4;
    Q[k4] = X * qw + Wq * qx + Y * qz - Z * qy; Q[k4 + 1] = Y * qw + Wq * qy + Z * qx - X * qz; Q[k4 + 2] = Z * qw + Wq * qz + X * qy - Y * qx; Q[k4 + 3] = Wq * qw - X * qx - Y * qy - Z * qz;
    put(T, 0, bp, Q[k4], Q[k4 + 1], Q[k4 + 2], Q[k4 + 3], e.n.scale); mul(W, o, P, p, T, 0); after(i);
  }
  let mv = 0; for (let k = 0; k < nj * 3; k++) mv = Math.max(mv, Math.abs(cur[k] - prv[k]));
  // 骨へ戻す
  for (let i = 0; i < n; i++) {
    const e = N[i], k = jn[i], E = e.n.matrixWorld.elements, o = i * 16;
    for (let q = 0; q < 16; q++) E[q] = W[o + q];
    if (k < 0) { if (e.n.colliderMatrix) e.n.updateWorldMatrix(false, false); continue; }
    e.n.quaternion.set(Q[k * 4], Q[k * 4 + 1], Q[k * 4 + 2], Q[k * 4 + 3]); put(e.n.matrix.elements, 0, e.n.position, Q[k * 4], Q[k * 4 + 1], Q[k * 4 + 2], Q[k * 4 + 3], e.n.scale);
    e.j._currentTail.set(cur[k * 3], cur[k * 3 + 1], cur[k * 3 + 2]); e.j._prevTail.set(prv[k * 3], prv[k * 3 + 1], prv[k * 3 + 2]);
  }
  return mv;
}

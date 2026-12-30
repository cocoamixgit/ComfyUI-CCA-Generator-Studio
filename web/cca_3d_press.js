// CCA Generator 3D 編集: 圧力(押されたらへこむ)
// やわらかい物の頂点のうち、ほかの物(人物の体・物の箱)の中に入った頂点だけを、押している物の表面まで押し戻す(当たった所だけへこむ)。
// へこんだ分だけ、まわりを少しふくらませる(体積を保つ見え方)。
// 硬い物(硬さが高い)は、つぶれにくさを超えて押されたときだけ、まわりを巻き込んでつぶれる(空き缶のように)。

const BB = new WeakMap(); // 箱を測り直すのは、形が変わったときだけ
// 押す物の形: 人物は骨に沿った棒(カプセル)、物は向きのある箱
export function pressers(THREE, objs, self) {
  const out = [];
  for (const o of objs) {
    if (o === self || o.hidden) continue;
    if (o.kind === "doll") {
      const J = o.node.userData.dj, d = o.node.userData.dm;
      if (!J || !d) continue;
      o.node.updateMatrixWorld(true);
      const sc = o.node.getWorldScale(new THREE.Vector3()).x || 1, P = (n) => J[n]?.getWorldPosition(new THREE.Vector3());
      const cap = (a, b, r) => { const A = P(a), B = P(b); if (A && B) out.push({ t: "cap", a: A, b: B, r: r * sc }); };
      // おしり・腰は太め(座ったときに体重がかかる所)
      const hipR = Math.max(d.hiW || 0.15, d.hiD || 0.12) * 0.82;
      cap("hips", "spine", hipR); cap("thighL", "thighR", (d.th0 || 0.08) * 1.05);
      for (const L of ["L", "R"]) { cap("thigh" + L, "shin" + L, ((d.th0 || 0.08) + (d.th1 || 0.06)) / 2); cap("shin" + L, "foot" + L, ((d.sh0 || 0.05) + (d.sh1 || 0.04)) / 2); cap("arm" + L, "fore" + L, ((d.ua0 || 0.045) + (d.ua1 || 0.035)) / 2); cap("fore" + L, "hand" + L, ((d.fa0 || 0.035) + (d.fa1 || 0.03)) / 2); }
      cap("spine", "chest", (d.waW || 0.13) * 0.9); cap("chest", "neck", (d.chW || 0.15) * 0.85);
      const H = P("head"); if (H) out.push({ t: "cap", a: H, b: H.clone().add(new THREE.Vector3(0, (d.hb || 0.11) * sc, 0)), r: (d.ha || 0.09) * sc });
    } else {
      o.node.updateMatrixWorld(true);
      const box = new THREE.Box3();
      o.node.traverse((n) => { if (n.isMesh && !n.userData.helper && n.geometry?.attributes.position) { const v = n.geometry.attributes.position.version; if (!n.geometry.boundingBox || BB.get(n.geometry) !== v) { n.geometry.computeBoundingBox(); BB.set(n.geometry, v); } box.union(n.geometry.boundingBox.clone().applyMatrix4(new THREE.Matrix4().copy(o.node.matrixWorld).invert().multiply(n.matrixWorld))); } });
      if (box.isEmpty()) continue;
      out.push({ t: "box", inv: o.node.matrixWorld.clone().invert(), m: o.node.matrixWorld.clone(), min: box.min, max: box.max });
    }
  }
  return out;
}
// 形の外箱(世界)
function boundsOf(THREE, s) {
  if (s.t === "cap") return new THREE.Box3().setFromPoints([s.a, s.b]).expandByScalar(s.r);
  return new THREE.Box3(s.min.clone(), s.max.clone()).applyMatrix4(s.m);
}
// やわらかい物 o をへこませる(元の形からいつも計算し直す)。押す物も o も動いていなければ、何もしない
export function pressObject(THREE, o, objs) {
  const P = o.press || {}, meshes = [], hard = Math.max(0, Math.min(1, +(P.hard ?? 0.2))), strong = Math.max(0, Math.min(1, +(P.strength ?? 0.5)));
  o.node.updateMatrixWorld(true);
  o.node.traverse((n) => { if (n.isMesh && !n.isInstancedMesh && !n.userData.helper && n.geometry?.attributes?.position) meshes.push(n); });
  const sh = pressers(THREE, objs, o), r5 = (v) => Math.round(v * 1e5), all = new THREE.Box3();
  const sig = [hard, strong, ...meshes.flatMap((m) => [m.uuid, ...m.matrixWorld.elements.map(r5)]), ...sh.flatMap((s) => (s.t === "cap" ? [...s.a.toArray(), ...s.b.toArray(), s.r] : [...s.m.elements, ...s.min.toArray(), ...s.max.toArray()]).map(r5))].join();
  if (o.pressSig === sig && meshes.every((m) => m.userData.pressRest)) return;
  Object.defineProperty(o, "pressSig", { value: sig, writable: true, configurable: true, enumerable: false });
  for (const m of meshes) {
    if (!m.userData.pressRest) {
      if (m.geometry.userData.shared) m.geometry = m.geometry.clone();
      const A = m.geometry.attributes, R = new Float32Array(A.position.count * 3); for (let i = 0; i < A.position.count; i++) { R[i * 3] = A.position.getX(i); R[i * 3 + 1] = A.position.getY(i); R[i * 3 + 2] = A.position.getZ(i); }
      if (!A.normal) m.geometry.computeVertexNormals(); const N = m.geometry.attributes.normal, N0 = new Float32Array(R.length); for (let i = 0; i < N.count; i++) { N0[i * 3] = N.getX(i); N0[i * 3 + 1] = N.getY(i); N0[i * 3 + 2] = N.getZ(i); }
      m.userData.pressRest = R; m.userData.pressNrm = N0; m.userData.pressBox = new THREE.Box3().setFromArray(R);
    }
    all.union(m.userData.pressBox.clone().applyMatrix4(m.matrixWorld));
  }
  const size = all.getSize(new THREE.Vector3()).length() || 1;
  for (const m of meshes) dent(THREE, m, sh, size, hard, strong);
}
function dent(THREE, m, sh, size, hard, strong) {
  const wb = m.userData.pressBox.clone().applyMatrix4(m.matrixWorld), S = sh.map((s) => ({ s, b: boundsOf(THREE, s) })).filter((x) => x.b.intersectsBox(wb)), G = m.geometry, PA = G.attributes.position, NA = G.attributes.normal, R = m.userData.pressRest, N0 = m.userData.pressNrm, n = PA.count, was = m.userData.pressWas;
  if (!S.length && !was) return;
  const e = m.matrixWorld.elements, q = m.matrixWorld.clone().invert().elements, D = new Float32Array(n * 3), hit = new Float32Array(n), soft = 1 - hard * 0.92, ks = Math.cbrt(Math.abs(m.matrixWorld.determinant())) || 1;
  let any = 0, deep = 0;
  // 1. 押している物の中に入った頂点を、表面まで押し戻す
  if (S.length) for (let i = 0; i < n; i++) {
    const a = R[i * 3], b = R[i * 3 + 1], c = R[i * 3 + 2], x = e[0] * a + e[4] * b + e[8] * c + e[12], y = e[1] * a + e[5] * b + e[9] * c + e[13], z = e[2] * a + e[6] * b + e[10] * c + e[14]; let bd = 0, nx = 0, ny = 0, nz = 0;
    for (const { s, b: B } of S) {
      if (x < B.min.x || x > B.max.x || y < B.min.y || y > B.max.y || z < B.min.z || z > B.max.z) continue;
      if (s.t === "cap") {
        const ux = s.b.x - s.a.x, uy = s.b.y - s.a.y, uz = s.b.z - s.a.z, t = Math.max(0, Math.min(1, ((x - s.a.x) * ux + (y - s.a.y) * uy + (z - s.a.z) * uz) / Math.max(ux * ux + uy * uy + uz * uz, 1e-10))), dx = x - s.a.x - ux * t, dy = y - s.a.y - uy * t, dz = z - s.a.z - uz * t, l = Math.sqrt(dx * dx + dy * dy + dz * dz), d = s.r - l;
        if (d > bd && l > 1e-7) { bd = d; nx = dx / l; ny = dy / l; nz = dz / l; }
      } else {
        const v = s.inv.elements, px = v[0] * x + v[4] * y + v[8] * z + v[12], py = v[1] * x + v[5] * y + v[9] * z + v[13], pz = v[2] * x + v[6] * y + v[10] * z + v[14], w = [px - s.min.x, s.max.x - px, py - s.min.y, s.max.y - py, pz - s.min.z, s.max.z - pz]; let k = 0; for (let j = 1; j < 6; j++) if (w[j] < w[k]) k = j;
        const ax = k >> 1, M = s.m.elements, gx = M[ax * 4], gy = M[ax * 4 + 1], gz = M[ax * 4 + 2], gl = Math.hypot(gx, gy, gz) || 1, d = w[k] * gl, sg = (k & 1 ? 1 : -1) / gl; if (w[k] > 0 && d > bd) { bd = d; nx = gx * sg; ny = gy * sg; nz = gz * sg; }
      }
    }
    if (!(bd > 0)) continue;
    const l = bd * soft, X = nx * l, Y = ny * l, Z = nz * l; D[i * 3] = q[0] * X + q[4] * Y + q[8] * Z; D[i * 3 + 1] = q[1] * X + q[5] * Y + q[9] * Z; D[i * 3 + 2] = q[2] * X + q[6] * Y + q[10] * Z; hit[i] = bd; any++; if (bd > deep) deep = bd;
  }
  // 2. 押されていないまわりの頂点を、少しふくらませる(やわらかい物)・つぶす(硬い物が限界を超えたとき)。
  //    へこんだ所を小さな升ごとにまとめ、まわりの升の角だけで量を計算して、頂点へは間をとって配る(頂点どうしを総当たりしない)
  if (any) {
    const crush = hard >= 0.6 && deep > (0.01 + strong * 0.08) * size, h = (size * 0.02) / ks, b0 = m.userData.pressBox.min, dim = m.userData.pressBox.getSize(new THREE.Vector3()), nx = Math.ceil(dim.x / h) + 2, ny = Math.ceil(dim.y / h) + 2, nz = Math.ceil(dim.z / h) + 2, C = new Map(), cell = (i) => Math.floor((R[i * 3] - b0.x) / h) + nx * (Math.floor((R[i * 3 + 1] - b0.y) / h) + ny * Math.floor((R[i * 3 + 2] - b0.z) / h));
    for (let i = 0; i < n; i++) if (hit[i]) { const k = cell(i); let c = C.get(k); if (!c) C.set(k, (c = { x: 0, y: 0, z: 0, n: 0, d: 0, a: 0, b: 0, c: 0 })); c.x += R[i * 3]; c.y += R[i * 3 + 1]; c.z += R[i * 3 + 2]; c.a += D[i * 3]; c.b += D[i * 3 + 1]; c.c += D[i * 3 + 2]; c.n++; if (hit[i] > c.d) c.d = hit[i]; }
    const L = [...C.values()].map((c) => { const rr = Math.max(c.d * 3, size * 0.03) / ks; return { x: c.x / c.n, y: c.y / c.n, z: c.z / c.n, a: c.a, b: c.b, c: c.c, d: c.d / ks, r2: rr * rr }; }), F = new Float32Array(nx * ny * nz * (crush ? 3 : 1)), ok = new Uint8Array(nx * ny * nz), kp = 0.7 / Math.max(1, any * 0.15), kb = 0.35 * (1 - hard);
    const at = (gx, gy, gz) => { const k = gx + nx * (gy + ny * gz); if (ok[k]) return k; ok[k] = 1; const x = b0.x + gx * h, y = b0.y + gy * h, z = b0.z + gz * h; let u = 0, v = 0, w = 0; for (const c of L) { const d2 = (x - c.x) ** 2 + (y - c.y) ** 2 + (z - c.z) ** 2; if (d2 > c.r2 * 9) continue; const f = Math.exp(-d2 / c.r2); if (crush) { u += c.a * f; v += c.b * f; w += c.c * f; } else if (c.d * f > u) u = c.d * f; } if (crush) { F[k * 3] = u * kp; F[k * 3 + 1] = v * kp; F[k * 3 + 2] = w * kp; } else F[k] = u * kb; return k; };
    for (let i = 0; i < n; i++) {
      if (hit[i]) continue; const x = (R[i * 3] - b0.x) / h, y = (R[i * 3 + 1] - b0.y) / h, z = (R[i * 3 + 2] - b0.z) / h, X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), fx = x - X, fy = y - Y, fz = z - Z; let u = 0, v = 0, w = 0;
      for (let j = 0; j < 8; j++) { const p = j & 1, r = (j >> 1) & 1, t = j >> 2, g = (p ? fx : 1 - fx) * (r ? fy : 1 - fy) * (t ? fz : 1 - fz); if (!g) continue; const k = at(X + p, Y + r, Z + t); if (crush) { u += F[k * 3] * g; v += F[k * 3 + 1] * g; w += F[k * 3 + 2] * g; } else u += F[k] * g; }
      if (crush) { D[i * 3] = u; D[i * 3 + 1] = v; D[i * 3 + 2] = w; } else if (u) { D[i * 3] = N0[i * 3] * u; D[i * 3 + 1] = N0[i * 3 + 1] * u; D[i * 3 + 2] = N0[i * 3 + 2] * u; }
    }
  }
  for (let i = 0; i < n; i++) PA.setXYZ(i, R[i * 3] + D[i * 3], R[i * 3 + 1] + D[i * 3 + 1], R[i * 3 + 2] + D[i * 3 + 2]);
  PA.needsUpdate = true;
  // 3. 面の向き: 動いた所だけ、元の向きを面の傾いた分だけ変える(絵の継ぎ目に線が出ない)
  const T = G.index?.array, nt = (T ? T.length : n) / 3, A0 = new Float32Array(any ? n * 3 : 0), A1 = new Float32Array(any ? n * 3 : 0);
  if (any) for (let t = 0; t < nt; t++) {
    const a = (T ? T[t * 3] : t * 3) * 3, b = (T ? T[t * 3 + 1] : t * 3 + 1) * 3, c = (T ? T[t * 3 + 2] : t * 3 + 2) * 3; if (!(D[a] || D[a + 1] || D[a + 2] || D[b] || D[b + 1] || D[b + 2] || D[c] || D[c + 1] || D[c + 2])) continue;
    for (const [O, k] of [[A0, 0], [A1, 1]]) { const p = (i) => R[i] + k * D[i], ux = p(b) - p(a), uy = p(b + 1) - p(a + 1), uz = p(b + 2) - p(a + 2), vx = p(c) - p(a), vy = p(c + 1) - p(a + 1), vz = p(c + 2) - p(a + 2), x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const i of [a, b, c]) { O[i] += x; O[i + 1] += y; O[i + 2] += z; } }
  }
  for (let i = 0; i < n * 3; i += 3) { let x = N0[i], y = N0[i + 1], z = N0[i + 2]; if (any) { const l0 = Math.hypot(A0[i], A0[i + 1], A0[i + 2]), l1 = Math.hypot(A1[i], A1[i + 1], A1[i + 2]); if (l0 > 0 && l1 > 0) { x += A1[i] / l1 - A0[i] / l0; y += A1[i + 1] / l1 - A0[i + 1] / l0; z += A1[i + 2] / l1 - A0[i + 2] / l0; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l; } } NA.setXYZ(i / 3, x, y, z); }
  NA.needsUpdate = true; G.computeBoundingSphere(); m.userData.pressWas = !!any;
}
export function pressReset(o) {
  o.pressSig = ""; o.node.traverse((m) => { const R = m.userData?.pressRest; if (!R) return; const A = m.geometry.attributes, N = m.userData.pressNrm; for (let i = 0; i < A.position.count; i++) { A.position.setXYZ(i, R[i * 3], R[i * 3 + 1], R[i * 3 + 2]); A.normal.setXYZ(i, N[i * 3], N[i * 3 + 1], N[i * 3 + 2]); } A.position.needsUpdate = A.normal.needsUpdate = true; delete m.userData.pressRest; delete m.userData.pressNrm; m.userData.pressWas = false; });
}

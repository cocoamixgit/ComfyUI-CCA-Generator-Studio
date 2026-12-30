// CCA Generator 3D 編集: 重力(物理)
// 物を「点の集まり」として扱う(点ごとに重さを付けられる)。点の重さから重心・回りにくさ(慣性)を求め、
// 重力で動かす剛体の計算をする。
//   fall: 重力で落ち、床(高さ 0)に当たるとはね返り(はね返り係数)、こすれて止まる(摩擦)。重い点が下になるように倒れる
//   hang: 1 点(つる点)で止めて、重力で揺れる(振り子)。drive が true なら、揺れの大きさを保つ(時計の動力)
// 点: 物の形(またはその中の部品)を囲む箱の 8 つの角・真ん中・上の真ん中の 10 点

export const PHYS_PT = [["c", "真ん中"], ["top", "上の真ん中"], ["tlf", "上・左・前"], ["trf", "上・右・前"], ["tlb", "上・左・後ろ"], ["trb", "上・右・後ろ"], ["blf", "下・左・前"], ["brf", "下・右・前"], ["blb", "下・左・後ろ"], ["brb", "下・右・後ろ"]];
export const PHYS_DEF = { mode: "off", mass: 1, w: PHYS_PT.map(() => 1), pivot: "top", tilt: 15, drive: false, damp: 0.25, bounce: 0.3, friction: 0.6 };
const G = 9.8;

// 物理で動かす部品(target の名前の部品があればそれ、なければ物全体)
export function physTarget(o) { return (o.phys?.target && o.node.getObjectByName(o.phys.target)) || o.node; }

// 点(部品の座標)
export function physPoints(THREE, node) {
  node.updateMatrixWorld(true);
  const inv = node.matrixWorld.clone().invert(), box = new THREE.Box3(), v = new THREE.Vector3();
  node.traverse((n) => {
    if (!n.isMesh || n.userData.helper || !n.geometry?.attributes?.position) return;
    const P = n.geometry.attributes.position, m = inv.clone().multiply(n.matrixWorld), step = Math.max(1, Math.floor(P.count / 3000));
    for (let i = 0; i < P.count; i += step) box.expandByPoint(v.fromBufferAttribute(P, i).applyMatrix4(m));
  });
  if (box.isEmpty()) box.set(new THREE.Vector3(-0.1, -0.1, -0.1), new THREE.Vector3(0.1, 0.1, 0.1));
  const a = box.min, b = box.max, c = box.getCenter(new THREE.Vector3());
  const at = (x, y, z) => new THREE.Vector3(x, y, z);
  return { c, top: at(c.x, b.y, c.z), tlf: at(a.x, b.y, b.z), trf: at(b.x, b.y, b.z), tlb: at(a.x, b.y, a.z), trb: at(b.x, b.y, a.z), blf: at(a.x, a.y, b.z), brf: at(b.x, a.y, b.z), blb: at(a.x, a.y, a.z), brb: at(b.x, a.y, a.z) };
}

// 計算を始める: 今の位置・向きから
export function physStart(THREE, o) {
  const P = { ...PHYS_DEF, ...(o.phys || {}) }, node = physTarget(o);
  if (P.mode === "off") return null;
  const pts = physPoints(THREE, node), ws = PHYS_PT.map(([k], i) => Math.max(0, +(P.w?.[i] ?? 1))), sw = ws.reduce((a, b) => a + b, 0) || 1;
  node.updateMatrixWorld(true);
  const sc = node.getWorldScale(new THREE.Vector3()), q0 = node.getWorldQuaternion(new THREE.Quaternion());
  // 点(物の向きにそろえた、大きさを掛けた座標)と重さ
  const mass = Math.max(0.01, +P.mass || 1), list = PHYS_PT.map(([k], i) => ({ r: pts[k].clone().multiply(sc), m: (mass * ws[i]) / sw }));
  const com = new THREE.Vector3(); for (const p of list) com.addScaledVector(p.r, p.m / mass);
  const S = {
    o, node, P, mass, list, com, q: q0.clone(), v: new THREE.Vector3(), w: new THREE.Vector3(), rest: { p: node.position.clone(), q: node.quaternion.clone() }, sleep: 0,
  };
  // 回りにくさ(慣性テンソル): 中心は、落ちるときは重心、つり下げるときはつる点
  const piv = P.mode === "hang" ? pts[P.pivot in pts ? P.pivot : "top"].clone().multiply(sc) : com.clone();
  S.piv = piv;
  const I = new THREE.Matrix3().set(0, 0, 0, 0, 0, 0, 0, 0, 0), e = I.elements;
  for (const p of list) {
    const r = p.r.clone().sub(piv), rr = r.lengthSq();
    e[0] += p.m * (rr - r.x * r.x); e[4] += p.m * (rr - r.y * r.y); e[8] += p.m * (rr - r.z * r.z);
    e[1] -= p.m * r.x * r.y; e[3] -= p.m * r.x * r.y; e[2] -= p.m * r.x * r.z; e[6] -= p.m * r.x * r.z; e[5] -= p.m * r.y * r.z; e[7] -= p.m * r.y * r.z;
  }
  // 点が 1 か所に集まっていても計算が壊れないように、少しだけ足す
  const tiny = mass * 1e-4; e[0] += tiny; e[4] += tiny; e[8] += tiny;
  S.Ib = I; S.Ibi = I.clone().invert();
  // 世界の座標: 重心(落ちる)・つる点(つり下げ)
  const wpos = node.getWorldPosition(new THREE.Vector3());
  S.x = wpos.clone().add(com.clone().applyQuaternion(S.q));
  S.pw = wpos.clone().add(piv.clone().applyQuaternion(S.q));
  if (P.mode === "hang") {
    // はじめの傾き: 物の前後の軸(z)のまわりに回す(時計の振り子は、文字盤の面の中で揺れる)
    const ax = new THREE.Vector3(0, 0, 1).applyQuaternion(S.q).normalize();
    S.q.premultiply(new THREE.Quaternion().setFromAxisAngle(ax, ((+P.tilt || 0) * Math.PI) / 180));
    S.E0 = energy(THREE, S);
  }
  return S;
}
// 世界の慣性テンソルの逆
function Iinv(THREE, S) {
  const R = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(S.q));
  return R.clone().multiply(S.Ibi).multiply(R.clone().transpose());
}
function Iw(THREE, S) {
  const R = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(S.q));
  return R.clone().multiply(S.Ib).multiply(R.clone().transpose());
}
// 振り子のエネルギー(動き + 高さ)
function energy(THREE, S) {
  const I = Iw(THREE, S), Iw_ = S.w.clone().applyMatrix3(I), ke = 0.5 * S.w.dot(Iw_);
  let pe = 0;
  for (const p of S.list) pe += p.m * G * (S.pw.y + p.r.clone().sub(S.piv).applyQuaternion(S.q).y);
  return ke + pe;
}
const rotq = (THREE, q, w, dt) => {
  const W = new THREE.Quaternion(w.x * dt * 0.5, w.y * dt * 0.5, w.z * dt * 0.5, 0).multiply(q);
  q.set(q.x + W.x, q.y + W.y, q.z + W.z, q.w + W.w).normalize();
};
// 1 歩すすめる
export function physStep(THREE, S, dt, floorY = 0) {
  const P = S.P;
  if (P.mode === "hang") {
    // トルク = Σ(つる点からの位置 × 重さ × 重力)
    const tau = new THREE.Vector3(), g = new THREE.Vector3(0, -G, 0);
    for (const p of S.list) tau.add(p.r.clone().sub(S.piv).applyQuaternion(S.q).cross(g.clone().multiplyScalar(p.m)));
    const I = Iw(THREE, S), Ii = Iinv(THREE, S), gyro = S.w.clone().cross(S.w.clone().applyMatrix3(I));
    S.w.add(tau.sub(gyro).applyMatrix3(Ii).multiplyScalar(dt));
    if (!P.drive) S.w.multiplyScalar(Math.exp(-(+P.damp || 0) * dt));
    rotq(THREE, S.q, S.w, dt);
    if (P.drive && S.E0 != null) {
      // 時計の動力: エネルギーを最初と同じに保つ(揺れの大きさが変わらない)
      const E = energy(THREE, S), Ik = Iw(THREE, S), ke = 0.5 * S.w.dot(S.w.clone().applyMatrix3(Ik)), pe = E - ke, want = S.E0 - pe;
      if (ke > 1e-9 && want > 0) S.w.multiplyScalar(Math.sqrt(want / ke));
    }
    return;
  }
  // 落ちる
  if (S.sleep > 60) return;
  S.v.y -= G * dt;
  S.x.addScaledVector(S.v, dt);
  rotq(THREE, S.q, S.w, dt);
  const Ii = Iinv(THREE, S), n = new THREE.Vector3(0, 1, 0), e = Math.max(0, Math.min(1, +P.bounce || 0)), mu = Math.max(0, +P.friction || 0.6);
  let pen = 0;
  for (let it = 0; it < 3; it++) for (const p of S.list) {
    const r = p.r.clone().sub(S.com).applyQuaternion(S.q), pw = S.x.clone().add(r);
    if (pw.y > floorY) continue;
    pen = Math.max(pen, floorY - pw.y);
    const vp = S.v.clone().add(S.w.clone().cross(r)), vn = vp.dot(n);
    if (vn >= 0) continue;
    const rn = r.clone().cross(n), k = 1 / S.mass + n.dot(rn.clone().applyMatrix3(Ii).cross(r));
    const j = (-(1 + (Math.abs(vn) > 0.4 ? e : 0)) * vn) / k;
    S.v.addScaledVector(n, j / S.mass); S.w.add(rn.multiplyScalar(j).applyMatrix3(Ii));
    // 摩擦: こすれる向きの速さを減らす(摩擦の強さまで)
    const vp2 = S.v.clone().add(S.w.clone().cross(r)), vt = vp2.clone().addScaledVector(n, -vp2.dot(n)), sp = vt.length();
    if (sp > 1e-6) {
      const t = vt.divideScalar(sp), rt = r.clone().cross(t), kt = 1 / S.mass + t.dot(rt.clone().applyMatrix3(Ii).cross(r)), jt = Math.max(-mu * j, -sp / kt);
      S.v.addScaledVector(t, jt / S.mass); S.w.add(rt.multiplyScalar(jt).applyMatrix3(Ii));
    }
  }
  if (pen > 0) S.x.y += pen * 0.9;
  // 空気の抵抗(少し)
  S.w.multiplyScalar(Math.exp(-0.15 * dt));
  S.sleep = pen > 0 && S.v.length() < 0.02 && S.w.length() < 0.05 ? S.sleep + 1 : 0;
}
// 計算の結果を物(部品)の位置・向きにする
export function physApply(THREE, S) {
  const node = S.node, par = node.parent;
  let wp;
  if (S.P.mode === "hang") wp = S.pw.clone().sub(S.piv.clone().applyQuaternion(S.q));
  else wp = S.x.clone().sub(S.com.clone().applyQuaternion(S.q));
  if (par) {
    par.updateMatrixWorld(true);
    const pq = par.getWorldQuaternion(new THREE.Quaternion()).invert();
    node.quaternion.copy(pq.multiply(S.q));
    node.position.copy(par.worldToLocal(wp));
  } else { node.quaternion.copy(S.q); node.position.copy(wp); }
  node.updateMatrixWorld(true);
}
export function physReset(S) { S.node.position.copy(S.rest.p); S.node.quaternion.copy(S.rest.q); S.node.updateMatrixWorld(true); }

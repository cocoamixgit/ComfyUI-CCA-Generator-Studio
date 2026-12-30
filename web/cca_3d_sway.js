// CCA Generator Studio - 3D 編集の「揺れるボーンと重さ」「衝突する範囲」の計算
// SPDX-License-Identifier: GPL-3.0-or-later
//  spec.bn: 足した揺れるボーンの列 { id, nm, at: つなぐ先の骨の名前, p: 点(元の形での位置), pk: 効かせる部品, R: 届く範囲, a: 強さ, st, gp, dr, hr, off }
//  spec.wp: 手で塗った重さ { 部品: { 骨の名前: { i: 点の番号, w: 重さ } } }
//  spec.hitR: 衝突する範囲 { m: { 番号: { r, o, h } }, a: [{ id, b: 骨の名前, r, o }] }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ss = (a, b, x) => { const t = clamp((x - a) / (b - a || 1e-9), 0, 1); return t * t * (3 - 2 * t); };
const b64 = (a) => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
const unb = (s, T) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new T(u.buffer); };

const skinned = (M) => (M?.C?.meshes || []).map((m, i) => [m, i]).filter(([m]) => m.isSkinnedMesh && m.skeleton && m.geometry.attributes.skinIndex && m.geometry.attributes.skinWeight);
// 部品の名前(同じ名前が何個もあるので、点の数と順番も付ける)
export function wpKeys(M) { const cnt = new Map(), out = new Map(); for (const [m, i] of skinned(M)) { const k = `${M.T.meshPart[i] || m.name}|${m.geometry.attributes.position.count}`, n = cnt.get(k) || 0; cnt.set(k, n + 1); out.set(m, `${k}|${n}`); } return out; }
// 骨の、元の形での位置と向き
export function bindOf(THREE, M, bone) {
  const C = (M.bnBind ||= new Map()); if (C.has(bone)) return C.get(bone);
  let r = null; for (const [m] of skinned(M)) { const i = m.skeleton.bones.indexOf(bone); if (i >= 0) { r = new THREE.Matrix4().copy(m.skeleton.boneInverses[i]).invert(); break; } }
  if (!r) { let p = bone.parent, L = [bone]; while (p && !r) { for (const [m] of skinned(M)) { const i = m.skeleton.bones.indexOf(p); if (i >= 0) { r = new THREE.Matrix4().copy(m.skeleton.boneInverses[i]).invert(); break; } } if (!r) { L.push(p); p = p.parent; } } if (!r) { bone.updateWorldMatrix(true, false); r = bone.matrixWorld.clone(); } else for (const b of L.reverse()) r.multiply(new THREE.Matrix4().compose(b.position, b.quaternion, b.scale)); }
  C.set(bone, r); return r;
}
// つなぐ先に選べる骨: 人型の骨
export const HUM_BONES = [["hips", "腰"], ["spine", "背骨"], ["chest", "胸"], ["upperChest", "上胸"], ["neck", "首"], ["head", "頭"], ["leftShoulder", "左肩"], ["leftUpperArm", "左の二の腕"], ["leftLowerArm", "左の前腕"], ["leftHand", "左手"], ["rightShoulder", "右肩"], ["rightUpperArm", "右の二の腕"], ["rightLowerArm", "右の前腕"], ["rightHand", "右手"], ["leftUpperLeg", "左のもも"], ["leftLowerLeg", "左のすね"], ["leftFoot", "左足"], ["rightUpperLeg", "右のもも"], ["rightLowerLeg", "右のすね"], ["rightFoot", "右足"]];
export function humBone(M, k) { let r = null; M.C.sc.traverse((n) => { if (!r && n.userData.hb === k) r = n; }); return r; }
export const boneByName = (M, nm) => { let r = null; M.C.sc.traverse((n) => { if (!r && n.isBone && n.name === nm) r = n; }); return r; };
const anchor = (M, at) => humBone(M, at) || boneByName(M, at) || humBone(M, "hips");

// 部品の形から、列の位置を決める。cols = 列の数、n = 1 列のボーンの数
// lay: 並べ方("" 自動・"ring" 輪・"row" 横一列)、t0・t1: 列を作る範囲(0 根元〜1 先)
export function chainGuess(THREE, M, pk, at, cols, n, { lay = "", t0 = 0, t1 = 1 } = {}) {
  const v = new THREE.Vector3(), P = []; for (const [m, i] of skinned(M)) if (M.T.meshPart[i] === pk) { const a = m.geometry.attributes.position; for (let k = 0; k < a.count; k++) { v.fromBufferAttribute(a, k).applyMatrix4(m.bindMatrix); P.push([v.x, v.y, v.z]); } }
  if (P.length < 8) return [];
  const mean = (L, k) => L.reduce((a, p) => a + p[k], 0) / L.length, c = [0, 1, 2].map((k) => mean(P, k)), y0 = Math.max(...P.map((p) => p[1])), y1 = Math.min(...P.map((p) => p[1])), H = y0 - y1 || 1e-6;
  // 横に長い物(袖・腕の飾り)は横へ、ほかは上から下へ列を伸ばす
  const w = Math.max(...P.map((p) => Math.abs(p[0] - c[0]))) * 2, side = /Arm|Hand|Shoulder/.test(at) && w > H * 1.2, sg = /^left|L$/.test(at) ? Math.sign(c[0]) || 1 : Math.sign(c[0]) || -1, along = side ? (p) => p[0] * sg : (p) => -p[1], b0 = Math.min(...P.map(along)), b1 = Math.max(...P.map(along)), a0 = b0 + (b1 - b0) * Math.min(t0, t1 - 0.05), a1 = b0 + (b1 - b0) * Math.max(t1, t0 + 0.05), L = a1 - a0 || 1e-6;
  const dirs = new Set(P.map((p) => Math.floor(((Math.atan2(p[0] - c[0], p[2] - c[2]) / (Math.PI * 2) + 1) % 1) * 12))), ring = !side && (lay === "ring" || (!lay && dirs.size >= 10)), xs = P.map((p) => (side ? p[1] : p[0])), x0 = Math.min(...xs), x1 = Math.max(...xs), out = [];
  for (let q = 0; q < cols; q++) {
    const inC = ring ? (p) => { const a = ((Math.atan2(p[0] - c[0], p[2] - c[2]) / (Math.PI * 2) + 1) % 1) * cols, d = Math.abs(a - q); return Math.min(d, cols - d) <= (cols > 1 ? 0.5 : cols); } : (p) => { const t = (((side ? p[1] : p[0]) - x0) / (x1 - x0 || 1e-6)) * cols; return t >= q && t <= q + 1; };
    const C = P.filter(inC), pts = []; if (!C.length) continue;
    for (let k = 0; k <= n; k++) { const t = a0 + (L * k) / n, B = C.filter((p) => Math.abs(along(p) - t) <= L / n / 1.6); if (B.length) { const m = [0, 1, 2].map((z) => mean(B, z)); if (side) m[0] = t * sg; else m[1] = -t; pts.push(m); } else if (pts.length) pts.push([...pts[pts.length - 1]].map((z, i) => (i === (side ? 0 : 1) ? (side ? t * sg : -t) : z))); }
    if (pts.length > 1) out.push(pts.map((p) => p.map((z) => +z.toFixed(4))));
  }
  return out;
}
export function chainRange(THREE, M, pk, pts) { // はじめの「届く範囲」: その部品の点が、列からどれくらい離れているか
  const v = new THREE.Vector3(), D = []; for (const [m, i] of skinned(M)) if (M.T.meshPart[i] === pk) { const a = m.geometry.attributes.position; for (let k = 0; k < a.count; k += 3) { v.fromBufferAttribute(a, k).applyMatrix4(m.bindMatrix); let b = 9; for (const L of pts) b = Math.min(b, near(L, v.x, v.y, v.z)[0]); D.push(b); } }
  D.sort((a, b) => a - b); return +clamp((D[Math.floor(D.length * 0.95)] || 0.05) * 1.6, 0.02, 0.6).toFixed(3);
}
// 折れ線のいちばん近い所: [距離, 区間 + 割合]
function near(L, x, y, z) { let bd = 1e9, bu = 0; for (let j = 0; j + 1 < L.length; j++) { const a = L[j], b = L[j + 1], dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], q = dx * dx + dy * dy + dz * dz || 1e-9, t = clamp(((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / q, 0, 1), d = Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y, a[2] + dz * t - z); if (d < bd) { bd = d; bu = j + t; } } return [bd, bu]; }

const sigOf = (spec) => { const B = (spec.bn || []).filter((c) => c.p?.length > 1), W = spec.wp && Object.keys(spec.wp).length ? spec.wpV || JSON.stringify(spec.wp).length : 0; return B.length || W ? JSON.stringify([B.map((c) => [c.id, c.at, c.p, c.pk, c.R, c.a, c.arm]), W, spec.sprAdd || 0]) : ""; };
export const swayDirty = (M, spec) => (M.bnSig || "") !== sigOf(spec) || (M.bnO && [...M.bnO].some(([m, o]) => m.geometry.attributes.skinWeight !== o.now && !m.userData.ccaLF));
export function swayStrip(M) {
  if (M.bnO) for (const [m, o] of M.bnO) { m.geometry.setAttribute("skinIndex", o.si); m.geometry.setAttribute("skinWeight", o.sw); if (m.skeleton !== o.sk) { m.bind(o.sk, m.bindMatrix); hull(M, m, o.sk); } }
  for (const j of M.bnJ || []) { M.spMgr?.deleteJoint?.(j); const i = (M.addJ || []).indexOf(j); if (i >= 0) M.addJ.splice(i, 1); }
  for (const b of M.bnR || []) b.parent?.remove(b);
  M.bnO = null; M.bnJ = []; M.bnR = []; M.bnB = new Map(); M.bnBind = null; M.springStamp = null;
}
const hull = (M, m, sk) => { for (const h of M.olHull || []) if (h.geometry === m.geometry && h.isSkinnedMesh) h.bind(sk, h.bindMatrix); };
export function swayBuild(THREE, M, spec, { instGeo, Joint }) {
  M.bnSig = sigOf(spec); if (!M.bnSig) return;
  const B0 = (spec.bn || []).filter((c) => c.p?.length > 1), O = (M.bnO = new Map()); M.bnJ = []; M.bnR = []; M.bnB = new Map();
  const own = (m) => { if (O.has(m)) return; instGeo(THREE, m); const g = m.geometry; O.set(m, { si: g.attributes.skinIndex, sw: g.attributes.skinWeight, sk: m.skeleton }); };
  const cg0 = [...(M.C.spring?.colliderGroups || [])], CH = [], CL = colList(M).map(({ c, s0 }) => { const b = colBone(c); return { c, s0, arm: /arm|hand|shoulder/i.test(b?.name || ""), m: b ? bindOf(THREE, M, b) : null }; }), arms = new Set(CL.filter((e) => e.arm).map((e) => e.c));
  // 足した服の列は、はじめは腕・手の範囲には当てない(下ろした腕に引っかかって、めくれ上がるため)。c.arm で当てる
  const cgNo = arms.size ? cg0.map((g) => (g.colliders.some((k) => arms.has(k)) ? { name: g.name, colliders: g.colliders.filter((k) => !arms.has(k)) } : g)) : cg0, soft = (c) => !/^(head|neck)$/.test(c.at) && !/hair|tail|髪|しっぽ/i.test(String(c.pk));
  for (const c of B0) {
    const an = anchor(M, c.at); if (!an) continue; const cg = soft(c) && !c.arm ? cgNo : cg0; const AB = bindOf(THREE, M, an), AR = new THREE.Matrix4().extractRotation(AB), W = c.p.map((p) => new THREE.Matrix4().copy(AR).setPosition(p[0], p[1], p[2])), bs = [];
    W.forEach((w, j) => { const b = new THREE.Bone(); b.name = `ccabn_${c.id}_${j}`; new THREE.Matrix4().copy(j ? W[j - 1] : AB).invert().multiply(w).decompose(b.position, b.quaternion, b.scale); (j ? bs[j - 1] : an).add(b); bs.push(b); });
    bs[0].userData.sb = 0; M.bnR.push(bs[0]); M.bnB.set(c.id, bs); CH.push({ c, bs, inv: W.map((w) => w.clone().invert()) }); an.updateMatrixWorld(true);
    if (Joint) for (let j = 0; j + 1 < bs.length; j++) { const jt = new Joint(bs[j], bs[j + 1], { hitRadius: 0.02, stiffness: 1, gravityPower: 0, gravityDir: new THREE.Vector3(0, -1, 0), dragForce: 0.4 }, cg); jt.ccaG = "bn:" + c.id; jt.setInitState?.();
      // はじめから範囲に重なっている分は、当たりに数えない(足しただけで形がふくらまないように)
      { const lim = new Map(), t = new THREE.Vector3(...c.p[j + 1]), a = new THREE.Vector3(), e = new THREE.Vector3(); for (const { c: k, s0, m: mm } of CL) { if (!mm) continue; a.copy(s0.offset).applyMatrix4(mm); let d; if (s0.tail) { e.copy(s0.tail).applyMatrix4(mm).sub(a); const u = clamp(t.clone().sub(a).dot(e) / (e.lengthSq() || 1e-9), 0, 1); d = t.distanceTo(a.addScaledVector(e, u)); } else d = t.distanceTo(a); if (d - s0.radius < 0.2) lim.set(k, d - s0.radius - 0.001); } jt.ccaLim = lim; }
      if (soft(c)) { const q = c.p[j + 1], o = new THREE.Vector3().setFromMatrixPosition(AB), n = new THREE.Vector3(q[0] - o.x, 0, q[2] - o.z); if (n.length() > 0.03) { const IV = AB.clone().invert(); jt.ccaIn = { b: an, p: new THREE.Vector3(...q).applyMatrix4(IV), n: n.normalize().transformDirection(IV) }; } } M.bnJ.push(jt); (M.addJ ||= []).push(jt); }
  }
  const v = new THREE.Vector3(), keys = wpKeys(M);
  for (const [m, mi] of skinned(M)) {
    const L = CH.filter(({ c }) => (c.pk || []).includes(M.T.meshPart[mi])), wp = spec.wp?.[keys.get(m)]; if (!L.length && !wp) continue;
    own(m); const o = O.get(m), g = m.geometry, n = g.attributes.position.count, nb = o.sk.bones.length, all = [...o.sk.bones], inv = [...o.sk.boneInverses], base = new Map(); for (const h of L) { base.set(h, all.length); all.push(...h.bs); inv.push(...h.inv); }
    // 塗った重さの骨が、この部品にまだ付いていなければ足す
    const paint = []; if (wp) for (const [nm, e] of Object.entries(wp)) { let i = all.findIndex((b) => b.name === nm); if (i < 0) { const b = boneByName(M, nm); if (!b) continue; i = all.length; all.push(b); inv.push(bindOf(THREE, M, b).clone().invert()); } const ix = unb(e.i, Uint32Array), w = unb(e.w, Float32Array); paint.push([i, new Map(Array.from(ix, (q, k) => [q, w[k]]))]); }
    const SI = new Uint16Array(n * 4), SW = new Float32Array(n * 4), P = g.attributes.position;
    for (let i = 0; i < n; i++) {
      const ws = new Map(); let keep = 1; const add = [];
      if (L.length) { v.fromBufferAttribute(P, i).applyMatrix4(m.bindMatrix); let sum = 0; for (const h of L) { const [d, u] = near(h.c.p, v.x, v.y, v.z), R = h.c.R || 0.1, w = (1 - ss(R * 0.45, R, d)) * ss(0, 0.7, u) * clamp(h.c.a ?? 1, 0, 1); if (w > 1e-3) { add.push([h, u, w * (1 / (d + R * 0.05))]); sum = Math.max(sum, w); } } keep = 1 - sum; const q = add.reduce((a, x) => a + x[2], 0) || 1; for (const x of add) x[2] = (x[2] / q) * sum; }
      if (keep > 0) for (let k = 0; k < 4; k++) { const w = o.sw.getComponent(i, k) * keep; if (w > 0) { const b = o.si.getComponent(i, k); ws.set(b, (ws.get(b) || 0) + w); } }
      for (const [h, u, w] of add) { const S = h.bs.length, j = Math.min(S - 2, Math.floor(u)), f = u - j, b = base.get(h); ws.set(b + j, (ws.get(b + j) || 0) + w * (1 - f)); ws.set(b + j + 1, (ws.get(b + j + 1) || 0) + w * f); }
      for (const [b, W] of paint) { const t = W.get(i); if (t == null) continue; const cur = ws.get(b) || 0, rest = [...ws].reduce((a, [k, x]) => a + (k === b ? 0 : x), 0); for (const [k, x] of ws) if (k !== b) ws.set(k, rest > 0 ? (x * (1 - t)) / rest : 0); ws.set(b, rest > 0 || t > 0 ? t : cur); }
      const top = [...ws].filter((x) => x[1] > 0).sort((x, y) => y[1] - x[1]).slice(0, 4), tot = top.reduce((a, x) => a + x[1], 0) || 1; top.forEach(([b, w], k) => { SI[i * 4 + k] = b; SW[i * 4 + k] = w / tot; });
    }
    g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(SI, 4)); g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(SW, 4)); o.now = g.attributes.skinWeight;
    if (all.length !== nb) { const sk = new THREE.Skeleton(all, inv); m.bind(sk, m.bindMatrix); hull(M, m, sk); }
  }
  M.springStamp = null; M.spKey = null;
}
// 列ごとの揺れ方
export function swayParams(M, spec) {
  const G = new Map((spec.bn || []).map((c) => ["bn:" + c.id, c]));
  for (const j of M.bnJ || []) { let c = G.get(j.ccaG); if (!c) continue; const e = c.j?.[(M.bnB?.get(c.id) || []).indexOf(j.bone)]; if (e) c = { ...c, ...e }; const s = j.settings; s.stiffness = c.off ? 4 : c.st ?? 1; s.gravityPower = c.off ? 0 : c.gp ?? 0.1; s.dragForce = c.off ? 1 : c.dr ?? 0.4; s.hitRadius = c.hr ?? 0.02; }
}

// ---- 親子と、親に追随する強さ
//  spec.fol: { まとまりの名前: { p: つなぐ先(空はモデルの元の親), f: 0〜1 } }。足した列は c.fl(0〜1)。
//  まとまりの根元の骨と親の間に、向きだけを決める節を 1 つ入れる。1 で親と一緒に動き、0 で体(腰)の向きのまま。根元の場所は、いつも親に付いて行く
const folOf = (spec) => { const R = {}; for (const [k, e] of Object.entries(spec.fol || {})) if (e.p || (e.f ?? 1) < 1 || e.c) R[k] = { p: e.p || "", f: e.f ?? 1, c: e.c || null }; for (const c of spec.bn || []) if ((c.fl ?? 1) < 1) R["bn:" + c.id] = { p: "", f: c.fl }; return R; };
const folAt = (e, nm) => { const c = e?.c?.[nm]; return { p: c?.p ?? e?.p ?? "", f: c?.f ?? e?.f ?? 1 }; }; // 列(根元の骨)ごとの値
export function followStrip(M) { for (const e of M.folL || []) { const r = e.r; if (r.parent === e.n) { e.n.remove(r); e.P.add(r); } e.n.parent?.remove(e.n); } M.folL = null; }
export function followBuild(THREE, M, spec, jointsOf) {
  const F = folOf(spec), sig = JSON.stringify([Object.entries(F).map(([k, e]) => [k, e.p, Object.entries(e.c || {}).map(([n, c]) => [n, c.p, (c.f ?? 1) < 1])]), M.bnSig || "", (M.addJ || []).length, (M.strandJ || []).length]); if (M.folSig === sig && M.folL) { for (const e of M.folL) e.f = folAt(F[e.k], e.r.name).f; M.springStamp = null; return; }
  if (!Object.keys(F).length && !M.folL) return; followStrip(M); M.folSig = sig; if (!Object.keys(F).length) { M.springStamp = null; return; }
  const L = (M.folL = []), H = humBone(M, "hips");
  for (const [k, e] of Object.entries(F)) {
    const B = jointsOf(k).map((j) => j.bone).filter(Boolean), S = new Set(B);
    for (const r of S) { const v = folAt(e, r.name), at = v.p ? humBone(M, v.p) : null; if (!v.p && v.f >= 1 && !e.c) continue; let up = r.parent, in1 = false; while (up) { if (S.has(up)) { in1 = true; break; } up = up.parent; } const P = r.parent; if (in1 || !P || !H || (at && (at === r || (() => { let q = at; while (q) { if (q === r) return true; q = q.parent; } return false; })()))) continue;
      const n = new THREE.Bone(); n.name = "ccafol_" + L.length; n.userData.fol = 1; P.add(n); n.add(r); const bP = bindOf(THREE, M, P); L.push({ k, f: v.f, P, r, n, at, H, toA: at ? bindOf(THREE, M, at).clone().invert().multiply(bP) : null, toH: bindOf(THREE, M, H).clone().invert().multiply(bP) }); }
  }
  M.springStamp = null; if (M.spMgr) M.spMgr.ccaFast = null; M.spKey = null;
}
export function followApply(THREE, M, rest = false) {
  if (!M.folL?.length) return; const A = new THREE.Matrix4(), B = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), s = new THREE.Vector3(), s2 = new THREE.Vector3(), w = new THREE.Vector3(), t = new THREE.Vector3();
  for (const e of M.folL) {
    if (rest) { e.n.position.set(0, 0, 0); e.n.quaternion.identity(); e.n.scale.set(1, 1, 1); e.n.updateMatrixWorld(true); continue; }
    e.P.updateWorldMatrix(true, false); e.H.updateWorldMatrix(true, false); if (e.at) { e.at.updateWorldMatrix(true, false); A.multiplyMatrices(e.at.matrixWorld, e.toA); } else A.copy(e.P.matrixWorld);
    A.decompose(p, q, s); B.multiplyMatrices(e.H.matrixWorld, e.toH).decompose(t, q2, s2); w.copy(e.r.position).applyMatrix4(A); q2.slerp(q, clamp(e.f, 0, 1)); t.copy(e.r.position).multiply(s).applyQuaternion(q2); w.sub(t);
    A.compose(w, q2, s).premultiply(B.copy(e.P.matrixWorld).invert()).decompose(e.n.position, e.n.quaternion, e.n.scale); e.n.updateMatrixWorld(true);
  }
}

// ---- 重さを塗る
// この部品(複数)の、骨 nm の今の重さ
export function weightsOf(M, m, nm) { const a = m.geometry.attributes, n = a.position.count, W = new Float32Array(n), I = m.skeleton.bones.map((b, i) => (b.name === nm ? i : -1)).filter((i) => i >= 0); if (!I.length) return W; for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) if (I.includes(a.skinIndex.getComponent(i, k))) W[i] += a.skinWeight.getComponent(i, k); return W; }
export function weightPut(M, spec, m, nm, W, idx) { // W: 全部の点の重さ、idx: 変えた点
  const k = wpKeys(M).get(m); if (!k) return; const S = (spec.wp ||= {}), e = (S[k] ||= {}), old = e[nm] ? new Map(Array.from(unb(e[nm].i, Uint32Array), (q, i, a) => [q, 0])) : new Map(); if (e[nm]) { const ix = unb(e[nm].i, Uint32Array), w = unb(e[nm].w, Float32Array); ix.forEach((q, i) => old.set(q, w[i])); }
  for (const i of idx) old.set(i, clamp(W[i], 0, 1)); const q = [...old].sort((a, b) => a[0] - b[0]); e[nm] = { i: b64(Uint32Array.from(q.map((x) => x[0]))), w: b64(Float32Array.from(q.map((x) => x[1]))) };
  spec.wpV = (spec.wpV || 0) + 1;
}
export function weightClear(spec, nm) { for (const [k, e] of Object.entries(spec.wp || {})) { delete e[nm]; if (!Object.keys(e).length) delete spec.wp[k]; } if (spec.wp && !Object.keys(spec.wp).length) delete spec.wp; spec.wpV = (spec.wpV || 0) + 1; }

// ---- 標準の人物: 二重に入っている当たり判定と、固すぎる髪
//  同じ骨に、体に合った組と、服から 5〜15cm はみ出した大きい組の 2 組が入っていて、髪がいつも押されて動けない。大きい組は、腕では外し、胴では体の表面に合わせて小さくする。
//  髪(毛束)は、硬さ 2・空気抵抗 0.7 で棒のようになっているので、揺れる値にする。書き出し用のデータ(data)も同じに直す
export const HAIR_SWAY = { st: 0.35, gp: 0.15, dr: 0.35 };
export function springTidy(mgr, data) {
  const C = data?.colliders, G = data?.colliderGroups; if (!mgr || !C || !G) return;
  const near = (a, b) => Math.abs(a - b) < 1.5e-3, sph = (i) => C[i]?.shape?.sphere, first = new Set(), two = [];
  for (const g of G) { if (g.name) continue; const L = (g.colliders || []).filter(sph), n = C[L[0]]?.node; if (!n) continue; if (first.has(n)) two.push(g); else first.add(n); }
  if (two.some((g) => /Arm/i.test(C[g.colliders[0]].node))) {
    const gone = new Set(), S = [...new Set((mgr.colliderGroups || []).flatMap((g) => g.colliders))];
    for (const g of two) for (const i of g.colliders) {
      const s = sph(i); if (!s) continue; const nm = C[i].node, r = s.radius, o = s.offset || [0, 0, 0], hit = S.filter((c) => colBone(c)?.name === nm && c.shape.type === "sphere" && near(c.shape.radius, r) && o.every((v, k) => near(v, c.shape.offset.getComponent(k))));
      let r1 = 0, dz = 0;
      if (/Spine/i.test(nm)) { r1 = 0.06; const L = g.colliders.map((k) => sph(k).offset[1]), y0 = Math.min(...L), t = (o[1] - y0) / ((Math.max(...L) - y0) || 1); dz = t < 0.25 ? 0.065 : 0.1; }
      else if (/Chest/i.test(nm)) { const back = o[2] < -0.02, wide = Math.abs(o[0]); if (r > 0.09) { r1 = 0.07; dz = 0.045; } else if (near(r, 0.08)) r1 = 0.063; else if (wide > 0.05 && wide < 0.1 && !back) r1 = 0.045; }
      if (r1) { s.radius = r1; s.offset = [o[0], o[1], o[2] + dz]; for (const c of hit) { c.shape.radius = r1; c.shape.offset.z += dz; } } else { gone.add(i); for (const c of hit) { c.ccaGone = true; c.shape.radius = 1e-4; } }
    }
    for (const g of G) g.colliders = (g.colliders || []).filter((i) => !gone.has(i));
  }
  const hard = (st, gp, dr) => near(st, 2) && near(dr, 0.7) && gp <= 1.001;
  for (const j of mgr.joints || []) { const s = j.settings; if (/strand|HairJoint/i.test(j.bone?.name || "") && hard(s.stiffness, s.gravityPower, s.dragForce)) { s.stiffness = HAIR_SWAY.st; s.gravityPower = HAIR_SWAY.gp; s.dragForce = HAIR_SWAY.dr; } }
  for (const x of data.springs || []) for (const j of x.joints || []) if (/strand|HairJoint/i.test(`${j.node}|${x.name}`) && hard(j.stiffness ?? 1, j.gravityPower ?? 0, j.dragForce ?? 0.5)) { j.stiffness = HAIR_SWAY.st; j.gravityPower = HAIR_SWAY.gp; j.dragForce = HAIR_SWAY.dr; }
}
// ---- 衝突する範囲
const shapeCopy = (s) => { const c = Object.assign(Object.create(Object.getPrototypeOf(s)), s); if (s.offset?.clone) c.offset = s.offset.clone(); if (s.tail?.clone) c.tail = s.tail.clone(); return c; };
export function colList(M) { // モデルにもともとある範囲
  if (M.clL) return M.clL; const L = [], S = new Set(); for (const g of M.C?.spring?.colliderGroups || []) for (const c of g.colliders || []) if (!S.has(c) && (c.shape?.type === "sphere" || c.shape?.type === "capsule")) { S.add(c); L.push({ c, s0: shapeCopy(c.shape) }); } return (M.clL = L);
}
// モデルにもともとある揺れ物: 元の姿勢で、はじめから範囲に重なっている分は、当たりに数えない(頭の範囲に重なっている前髪などが、置いただけで頭から離れて浮かないように)。範囲を大きくしたときは、その分だけよける。
//  strand(j): 細い毛束か。腕・手には当てない(1 本だけ腕に引っかかって、横へ飛び出すため)
export function restLims(THREE, M, joints, strand) {
  const CL = colList(M).map(({ c, s0 }) => { const b = colBone(c), m = b && bindOf(THREE, M, b); return m && { c, r: s0.radius, arm: /arm|hand/i.test(b.name || ""), a: s0.offset.clone().applyMatrix4(m), e: s0.tail ? s0.tail.clone().applyMatrix4(m) : null }; }).filter(Boolean), t = new THREE.Vector3(), v = new THREE.Vector3(), w = new THREE.Vector3();
  for (const j of joints) {
    if (j.child) { const m = bindOf(THREE, M, j.child); if (!m) continue; t.setFromMatrixPosition(m); } else { const m = bindOf(THREE, M, j.bone); if (!m || !j._initialLocalChildPosition) continue; t.copy(j._initialLocalChildPosition).applyMatrix4(m); }
    const lim = new Map(), th = strand(j); for (const k of CL) { if (th && k.arm) { lim.set(k.c, -1e3); continue; } let d; if (k.e) { v.copy(k.e).sub(k.a); const u = Math.max(0, Math.min(1, w.copy(t).sub(k.a).dot(v) / (v.lengthSq() || 1e-9))); d = t.distanceTo(w.copy(k.a).addScaledVector(v, u)); } else d = t.distanceTo(k.a); if (d - k.r < 0.1) lim.set(k.c, d - k.r - 0.001); }
    j.ccaLim = lim;
  }
}
export function colBone(c) { let p = c.parent; while (p && !p.isBone) p = p.parent; return p; }
//  e.t: カプセルのもう一方の端(もとからある物は、元の位置からのずれ。足した物は、骨から見た位置)、e.x: 当てない揺れ物の名前
export function colApply(THREE, M, spec, { Collider, Sphere, Capsule, keyOf }) {
  const L = colList(M), E = spec.hitR?.m || {}, A = spec.hitR?.a || [], sig = JSON.stringify(spec.hitR || 0); if (M.clSig === sig) return; if (!M.clSig && sig === "0") { M.clSig = sig; return; } M.clSig = sig;
  L.forEach(({ c, s0 }, i) => { const e = E[i] || {}, s = shapeCopy(s0); if (e.r != null) s.radius = e.r; if (e.o) s.offset.add(new THREE.Vector3(...e.o)); if (e.o && s.tail) s.tail.add(new THREE.Vector3(...e.o)); if (e.t && s.tail) s.tail.add(new THREE.Vector3(...e.t)); if (e.h) s.radius = 0.0001; c.shape = s; });
  for (const n of M.clA || []) n.parent?.remove(n); M.clA = [];
  const G = { name: "cca_add", colliders: [] };
  for (const a of A) { const b = humBone(M, a.b) || boneByName(M, a.b); if (!b || !Collider) continue; const c = new Collider(a.t && Capsule ? new Capsule({ offset: new THREE.Vector3(...a.o), tail: new THREE.Vector3(...a.t), radius: a.r }) : new Sphere({ offset: new THREE.Vector3(...a.o), radius: a.r })); c.ccaX = a.x || null; c.name = "ccacol_" + a.id; b.add(c); M.clA.push(c); if (!a.h) G.colliders.push(c); }
  M.clG = G; for (const j of [...(M.C?.sj || []).map((e) => e.j), ...(M.strandJ || []), ...(M.addJ || [])]) j.colliderGroups = [...(j.colliderGroups || []).filter((g) => g.name !== "cca_add"), ...(G.colliders.length ? [G] : [])];
  L.forEach(({ c }, i) => { c.ccaX = E[i]?.x || null; }); M.clKey = keyOf; colOnly(M);
  if (M.spMgr) M.spMgr.ccaFast = null; M.spKey = null; M.springStamp = null;
}
// 「当てない」と決めた揺れ物からは、その範囲を外す
function colOnly(M) {
  const all = [...(M.C?.sj || []).map((e) => e.j), ...(M.strandJ || []), ...(M.addJ || [])], bad = new Map(), out = new Map(), has = (g) => { if (!bad.has(g)) bad.set(g, (g.colliders || []).some((c) => c.ccaX?.length)); return bad.get(g); };
  for (const j of all) { let gs = (j.colliderGroups || []).map((g) => g.cca0 || g); if (gs.some(has) && M.clKey) { const k = M.clKey(j); gs = gs.map((g) => { if (!has(g)) return g; if (!out.has(g)) out.set(g, new Map()); const m = out.get(g); if (!m.has(k)) m.set(k, { name: g.name, cca0: g, colliders: g.colliders.filter((c) => !c.ccaX?.includes(k)) }); return m.get(k); }); } if (gs.some((g, i) => g !== j.colliderGroups[i])) j.colliderGroups = gs; }
}
export const colAddGroup = (M) => { const G = M.clG; if (!G?.colliders.length) return; for (const j of [...(M.strandJ || []), ...(M.addJ || [])]) if (!(j.colliderGroups || []).includes(G)) j.colliderGroups = [...(j.colliderGroups || []).filter((g) => g.name !== "cca_add"), G]; colOnly(M); };

// ---- 書き出し: 足した列の揺れ方と、衝突する範囲を VRM のデータに入れる。byNm(名前) → ノードの番号
export function swayExport(M, spec, sb, v1, byNm) {
  const B = new Map((spec.bn || []).map((c) => [c.id, c])), L = colList(M), E = spec.hitR?.m || {}, A = (spec.hitR?.a || []).filter((a) => !a.h);
  const same = (a, b) => Math.abs(a - b) < 1e-4, hit = (nm, r, o) => L.findIndex(({ c, s0 }) => colBone(c)?.name === nm && same(s0.radius, r) && same(s0.offset.x, o[0]) && same(s0.offset.y, o[1]) && same(s0.offset.z, o[2])), nameOf = new Map([...byNm].map(([k, i]) => [i, k]));
  const nodeOf = (b) => { const n = humBone(M, b) || boneByName(M, b); return n ? byNm.get(n.name) : undefined; };
  if (v1) {
    sb.colliders ||= []; sb.colliderGroups ||= []; const XC = new Map(); // 当てない相手: 範囲の番号 → 揺れ物の名前
    sb.colliders.forEach((c, q) => { const s = c.shape?.sphere || c.shape?.capsule; if (s) { const x = E[hit(nameOf.get(c.node), s.radius, s.offset || [0, 0, 0])]?.x; if (x?.length) XC.set(q, x); } });
    for (const c of sb.colliders) { const s = c.shape?.sphere || c.shape?.capsule; if (!s) continue; const o = s.offset || [0, 0, 0], i = hit(nameOf.get(c.node), s.radius, o), e = E[i]; if (!e) continue; if (e.r != null) s.radius = e.r; if (e.o) { s.offset = o.map((v, k) => v + e.o[k]); if (s.tail) s.tail = s.tail.map((v, k) => v + e.o[k]); } if (e.t && s.tail) s.tail = s.tail.map((v, k) => v + e.t[k]); if (e.h) s.radius = 0; }
    let gi = -1; const ix = []; for (const a of A) { const node = nodeOf(a.b); if (node == null) continue; ix.push(sb.colliders.length); sb.colliders.push({ node, shape: a.t ? { capsule: { offset: a.o, tail: a.t, radius: a.r } } : { sphere: { offset: a.o, radius: a.r } } }); if (a.x?.length) XC.set(sb.colliders.length - 1, a.x); } if (ix.length) { gi = sb.colliderGroups.length; sb.colliderGroups.push({ name: "cca_add", colliders: ix }); }
    const allG = sb.colliderGroups.map((_, i) => i); for (const x of sb.springs || []) { const c = B.get(/^ccabn_(\w+?)_0$/.exec(nameOf.get(x.joints?.[0]?.node) || "")?.[1]); if (c) { x.name = c.nm || "sway"; x.colliderGroups = allG; for (const j of x.joints) Object.assign(j, { hitRadius: c.hr ?? 0.02, stiffness: c.off ? 4 : c.st ?? 1, gravityPower: c.off ? 0 : c.gp ?? 0.1, dragForce: c.off ? 1 : c.dr ?? 0.4 }); } else if (gi >= 0) x.colliderGroups = [...(x.colliderGroups || []), gi]; }
    if (XC.size) for (const x of sb.springs || []) { const id = /^ccabn_(\w+?)_0$/.exec(nameOf.get(x.joints?.[0]?.node) || "")?.[1], key = id ? "bn:" + id : (M.C.sj || []).find((e) => e.j.bone?.name === nameOf.get(x.joints?.[0]?.node)) ? M.clKey?.((M.C.sj || []).find((e) => e.j.bone.name === nameOf.get(x.joints[0].node)).j) : x.name; x.colliderGroups = (x.colliderGroups || []).map((g) => { const c = sb.colliderGroups[g]?.colliders || [], k = c.filter((q) => !XC.get(q)?.includes(key)); if (k.length === c.length) return g; sb.colliderGroups.push({ name: "cca_part", colliders: k }); return sb.colliderGroups.length - 1; }); }
  } else {
    sb.colliderGroups ||= [];
    for (const g of sb.colliderGroups) for (const c of g.colliders || []) { const o = [c.offset?.x || 0, c.offset?.y || 0, c.offset?.z || 0]; let i = hit(nameOf.get(g.node), c.radius, o); if (i < 0) i = hit(nameOf.get(g.node), c.radius, [-o[0], o[1], o[2]]); if (i < 0) i = hit(nameOf.get(g.node), c.radius, [o[0], o[1], -o[2]]); const e = E[i]; if (!e) continue; if (e.r != null) c.radius = e.r; if (e.h) c.radius = 0; if (e.o) { const f = [L[i].s0.offset.x, L[i].s0.offset.y, L[i].s0.offset.z].map((v, k) => (Math.abs(v) > 1e-6 && Math.sign(v) !== Math.sign(o[k]) ? -1 : 1)); c.offset = { x: o[0] + e.o[0] * f[0], y: o[1] + e.o[1] * f[1], z: o[2] + e.o[2] * f[2] }; } }
    const add = []; for (const a of A) { const node = nodeOf(a.b); if (node == null) continue; add.push(sb.colliderGroups.length); sb.colliderGroups.push({ node, colliders: (a.t ? [0, 0.25, 0.5, 0.75, 1] : [0]).map((f) => { const o = a.o.map((v, k) => v + ((a.t?.[k] ?? v) - v) * f); return { offset: { x: o[0], y: o[1], z: -o[2] }, radius: a.r }; }) }); }
    const allG = sb.colliderGroups.map((_, i) => i); for (const b of sb.boneGroups || []) { const c = B.get(/^ccabn_(\w+?)_0$/.exec(nameOf.get(b.bones?.[0]) || "")?.[1]); if (c) Object.assign(b, { comment: c.nm || "sway", stiffiness: c.off ? 4 : c.st ?? 1, gravityPower: c.off ? 0 : c.gp ?? 0.1, dragForce: c.off ? 1 : c.dr ?? 0.4, hitRadius: c.hr ?? 0.02, colliderGroups: allG }); else if (add.length) b.colliderGroups = [...(b.colliderGroups || []), ...add]; }
  }
  return sb;
}

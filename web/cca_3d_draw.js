// 3D 編集の描画をまとめる: 同じ材質・同じ骨組みの形を 1 つにつなぎ、体型・表情の変形を頂点の差分にして描く。
// 骨のない物の部品も、動いていない間は同じ材質ごとに 1 つにつないで描く。物の木(node)は変えない。描く間だけ、つないだ形に入れ替える。
let THREE = null, seq = 0, active = null;
const LIVE = new Set(), RECS = new WeakMap(), SPARSE = new WeakMap(), SKMAP = new WeakMap(), LOC = new WeakMap();
const REST = 12, PART_MAX = 20000, SUM_MAX = 200000; // 部品が止まってからつなぐまでの描画回数・つなぐ部品と全体の頂点数の上限
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

export function initDraw(T) {
  if (THREE) return;
  THREE = T;
  const C = T.ShaderChunk;
  C.morphtarget_pars_vertex += "\n#ifdef USE_SKINNING\n\tattribute vec3 ccaDp;\n\tattribute vec3 ccaDn;\n#endif\n";
  C.morphnormal_vertex += "\n#ifdef USE_SKINNING\n\tobjectNormal += ccaDn;\n#endif\n";
  C.morphtarget_vertex += "\n#ifdef USE_SKINNING\n\ttransformed += ccaDp;\n#endif\n";
  // 大きさを測るとき、まだ計算していない形は数えない
  for (const k of ["computeBoundingBox", "computeBoundingSphere"]) {
    const f0 = T.BufferGeometry.prototype[k];
    T.BufferGeometry.prototype[k] = function () {
      const M = this.morphAttributes, L = M.position;
      if (!L?.some((a) => a.ccaLate)) return f0.call(this);
      M.position = L.filter((a) => !a.ccaLate); try { return f0.call(this); } finally { M.position = L; }
    };
  }
  const P = T.Scene.prototype;
  P.onBeforeRender = function (r, sc, cam) { begin(this, cam); };
  P.onAfterRender = function () { finish(); };
}

// root の下の形を、まとめて描く(parts: 骨のない部品も、動いていない間はつなぐ。人物では使わない)
export function attachDraw(root, parts = false) {
  if (!THREE || !root || RECS.has(root)) return;
  const rec = { ref: null, parts, src: new Map(), batches: [], slots: new Map(), bones: [], inv: [], sk: null, ok: false, stamp: 0, tick: 0 };
  rec.ref = new WeakRef(root);
  RECS.set(root, rec); LIVE.add(rec);
}
export function detachDraw(root) {
  const rec = RECS.get(root); if (!rec) return;
  for (const b of rec.batches) dropBatch(b);
  rec.sk?.dispose?.(); RECS.delete(root); LIVE.delete(rec);
}

// 画面から外した物: つないだ形を捨てる(戻したら、また作る)
export function releaseDraw(node) {
  node.traverse((n) => {
    const rec = RECS.get(n); if (!rec) return;
    for (const b of rec.batches) dropBatch(b);
    rec.sk?.dispose?.(); rec.sk = null; rec.batches = []; rec.src = new Map(); rec.slots.clear(); rec.bones = []; rec.inv = []; rec.stamp++; rec.ok = false;
  });
}

const topOf = (n) => { let x = n; for (; ;) { if (!x.visible) return null; if (!x.parent) return x; x = x.parent; } };

function begin(scene, cam) {
  finish();
  const still = !!THREE.Skeleton.ccaCamOnly;
  let G = null;
  for (const rec of LIVE) {
    const root = rec.ref.deref();
    if (!root) { rec.sk?.dispose?.(); LIVE.delete(rec); continue; }
    if (topOf(root) !== scene) continue;
    if (!still || !rec.ok || rec.wait) { try { sync(rec, root); rec.ok = true; } catch (e) { rec.ok = false; console.warn("[CCA 3D] draw", e); for (const b of rec.batches) dropBatch(b); rec.batches = []; rec.src.clear(); continue; } }
    if (!rec.batches.length) continue;
    active ||= { scene, G: (G = new THREE.Group()), hid: [] };
    for (const b of rec.batches) { active.G.children.push(b.mesh); for (const s of b.list) { active.hid.push(s.m, s.m.layers.mask); s.m.layers.mask = 0; } }
  }
  if (active) scene.children.push(active.G);
}
function finish() {
  if (!active) return;
  const { scene, G, hid } = active; active = null;
  const i = scene.children.lastIndexOf(G); if (i >= 0) scene.children.splice(i, 1);
  for (let k = 0; k < hid.length; k += 2) hid[k].layers.mask = hid[k + 1];
}

// ---------------------------------------------------------------- 集める
function usable(m, order, parts) {
  const g = m.geometry, a = g?.attributes, mp = g?.morphAttributes;
  if (!a?.position || !m.material || order || own(m, "onBeforeRender") || m.customDepthMaterial || m.isInstancedMesh || m.isBatchedMesh) return false;
  if (m.isSkinnedMesh) { if (!m.skeleton || !a.skinIndex || !a.skinWeight || (m.bindMode && m.bindMode !== "attached")) return false; }
  else if (!m.parent || (!mp.position?.length && !(parts && plain(m)))) return false;
  if (mp.color || ((mp.position || mp.normal) && !g.morphTargetsRelative)) return false;
  return true;
}
// 骨も変形もない部品のうち、1 つにつないでも同じに見える物(透明・模様を物の向きで計算する材質は、そのまま描く)
function plain(m) {
  const p = m.geometry.attributes.position;
  return p.count <= PART_MAX && p.count > 0 && [].concat(m.material).every((t) => t && !t.transparent && !(t.transmission > 0) && (!t.isShaderMaterial || t.isMToonMaterial) && !t.displacementMap && !(t.normalMap && t.normalMapType === THREE.ObjectSpaceNormalMap));
}
// 部品の位置・向き・大きさ(root から見た)
function relOf(m, root) {
  const M = m.matrix.clone(); for (let q = m.parent; q && q !== root; q = q.parent) M.premultiply(q.matrix);
  return M;
}
// 色だけが違う材質: 色を頂点に入れれば、まとめて 1 回で描ける。色のほかの設定を文字にしたもの
const COLORS = 4; // 材質がこの数以上あるときだけ使う
function colorKey(t) {
  if (t.type !== "MeshStandardMaterial" || t.vertexColors || own(t, "onBeforeCompile")) return null;
  let k = "";
  for (const n in t) {
    if (!own(t, n) || n === "uuid" || n === "name" || n === "color" || n === "userData" || n === "version" || n === "_listeners") continue;
    const v = t[n];
    if (v == null || typeof v !== "object") { if (typeof v !== "function") k += v + ","; }
    else if (v.isTexture) k += "t" + v.id + ",";
    else if (v.isColor) k += v.r + "/" + v.g + "/" + v.b + ",";
    else if (n === "defines") k += Object.entries(v).join("/") + ",";
    else if (v.toArray) k += v.toArray().join("/") + ",";
    else return null;
  }
  return k;
}
const watchOf = (t) => [t.version, t.roughness, t.metalness, t.emissiveIntensity, t.emissive.r, t.emissive.g, t.emissive.b, t.opacity, t.side, t.map, t.normalMap, t.emissiveMap, t.visible, t.wireframe, t.envMapIntensity];
const isIdent = (M) => M.elements.every((v, i) => Math.abs(v - (i % 5 ? 0 : 1)) < 1e-9);
// 部品の位置が変わったか(最後に変わった回を返す)
function movedAt(rec, n) {
  const e = n.matrix.elements; let l = LOC.get(n);
  if (!l) { LOC.set(n, (l = { e: Float64Array.from(e), rec, t: -REST })); return l.t; }
  if (l.rec !== rec) { l.rec = rec; l.t = -REST; }
  for (let i = 0; i < 16; i++) if (l.e[i] !== e[i]) { l.e.set(e); l.t = rec.tick; break; }
  return l.t;
}
function collect(rec, n, order, t, out) {
  if (n.isGroup) order = n.renderOrder;
  if (n.isMesh && n.layers.mask && usable(n, order, rec.parts)) out.push(n, rec.tick - t < REST);
  const c = n.children;
  for (let i = 0; i < c.length; i++) { const k = c[i]; if (k.visible && !RECS.has(k) && k.userData.oid == null) collect(rec, k, order, rec.parts ? Math.max(t, movedAt(rec, k)) : t, out); }
}
const matKey = (m) => (Array.isArray(m) ? "[" + m.map((x) => x?.id ?? "-").join(",") + "]" : String(m.id));
const mxKey = (e) => { let s = ""; for (let i = 0; i < 16; i++) s += Math.round(e[i] * 1e5) + ","; return s; };
const TA = new Map(); const clearOf = (t) => (Array.isArray(t) ? t.some((x) => x?.transparent) : !!t.transparent);
const taId = (c) => { let i = TA.get(c); if (!i) TA.set(c, (i = TA.size + 1)); return i; };

// 形・材質・骨組みが変わったか
function changed(s) {
  const m = s.m, g = m.geometry;
  if (s.g !== g || (s.rig ? s.par !== m.parent : s.sk !== m.skeleton || s.bones !== m.skeleton.bones) || s.ro !== m.renderOrder || s.cs !== m.castShadow || s.rs !== m.receiveShadow || s.lm !== m.layers.mask || s.ix !== g.index || s.ds !== g.drawRange.start || s.dc !== g.drawRange.count) return true;
  if (s.mat !== m.material || s.clear !== clearOf(m.material)) return true;
  if (s.mats) for (let i = 0; i < s.mats.length; i++) if (s.mats[i] !== m.material[i]) return true;
  if (s.ck && watchOf(m.material).some((v, i) => v !== s.wt[i])) return true;
  if ((g.index ? g.index.version : 0) !== s.ixv) return true;
  let n = 0; for (const k in g.attributes) { if (s.at[k] !== g.attributes[k]) return true; n++; }
  return n !== s.an;
}
function describe(m, root) {
  const g = m.geometry, at = { ...g.attributes }, names = Object.keys(at).sort(), mats = Array.isArray(m.material) ? [...m.material] : null;
  const cnt = g.index ? g.index.count : at.position.count, full = g.drawRange.start === 0 && g.drawRange.count >= cnt;
  let gk = "";
  if (mats) gk = g.groups.every((x) => x.start === 0 && x.count >= cnt) ? "f" + g.groups.map((x) => x.materialIndex).join(".") : "u" + m.id;
  const clear = clearOf(m.material);
  let lay = ""; for (const k of names) { const a = at[k]; lay += `${k}:${a.isInterleavedBufferAttribute ? "i" + m.id : taId(a.array.constructor)}:${a.itemSize}:${a.normalized ? 1 : 0};`; }
  const s = { m, g, at, an: names.length, names, mat: m.material, mats, rig: !m.isSkinnedMesh, stat: !m.isSkinnedMesh && !g.morphAttributes.position?.length, par: m.parent, sk: m.isSkinnedMesh ? m.skeleton : null, bones: m.isSkinnedMesh ? m.skeleton.bones : null, ro: m.renderOrder, cs: m.castShadow, rs: m.receiveShadow, lm: m.layers.mask, ix: g.index, ixv: g.index ? g.index.version : 0, ds: g.drawRange.start, dc: g.drawRange.count, cnt, n: at.position.count, inf: null, ver: null, clear, id: ++seq };
  if (s.stat) {
    lay = ""; for (const k of names) lay += `${k}:${at[k].itemSize};`;
    // 輪郭線の太さは物の大きさで変わるので、トゥーンの材質は、位置も大きさも付いていない部品だけつなぐ
    s.key = !full || gk[0] === "u" || ([].concat(m.material).some((x) => x.isShaderMaterial) && !isIdent(relOf(m, root))) ? "1#" + s.id : ["s", matKey(m.material), gk, m.renderOrder, +m.castShadow, +m.receiveShadow, m.layers.mask, +m.frustumCulled, lay].join("|");
    const c = s.key[0] === "s" && !mats && !at.color ? colorKey(m.material) : null;
    if (c != null) { s.ck = ["c", c, m.renderOrder, +m.castShadow, +m.receiveShadow, m.layers.mask, +m.frustumCulled, lay].join("|"); s.wt = watchOf(m.material); }
    return s;
  }
  s.key = clear || !full || gk[0] === "u" ? "1#" + s.id : [matKey(m.material), gk, m.renderOrder, +m.castShadow, +m.receiveShadow, m.layers.mask, s.rig ? "r" + m.parent.id + ":" + mxKey(m.matrix.elements) : mxKey(m.bindMatrix.elements), lay].join("|");
  return s;
}

function sync(rec, root) {
  const list = []; rec.tick++; collect(rec, root, 0, -REST, list);
  let re = list.length !== rec.src.size * 2;
  const next = new Map(); rec.wait = false; // 止まるのを待っている部品がある間は、視点だけの描画でも確かめる
  for (let i = 0; i < list.length; i += 2) {
    const m = list[i], mv = list[i + 1]; if (mv && rec.parts) rec.wait = true;
    let s = rec.src.get(m);
    if (!s || changed(s) || (s.stat && s.mv !== mv)) { s = describe(m, root); s.mv = mv; if (s.stat && mv) { s.key = "1#" + s.id; s.ck = null; } re = true; }
    next.set(m, s);
  }
  if (re) regroup(rec, next);
  rec.src = next;
  for (const b of rec.batches) if (b.stat) updateStill(b, root); else update(rec, b);
}
function regroup(rec, next) {
  const groups = new Map(), cols = new Map();
  if (rec.parts) for (const s of next.values()) if (s.ck) { let c = cols.get(s.ck); if (!c) cols.set(s.ck, (c = new Set())); c.add(s.mat); }
  for (const s of next.values()) { let k = cols.get(s.ck)?.size >= COLORS ? s.ck : s.key, l; while ((l = groups.get(k)) && s.stat && l.sum + s.n > SUM_MAX) k += "+"; if (!l) { groups.set(k, (l = [])); l.sum = 0; l.col = k[0] === "c"; } l.push(s); l.sum += s.n; }
  if (rec.bones.length > 3000) { rec.slots.clear(); rec.bones = []; rec.inv = []; for (const b of rec.batches) dropBatch(b); rec.batches = []; rec.stamp++; }
  const old = new Map(rec.batches.map((b) => [b.sig, b])), out = [], n0 = rec.bones.length;
  for (const l of groups.values()) {
    if (l[0].stat && l.length < 2) continue;
    const sig = (l.col ? "c" : "") + l.map((s) => s.id).join(",");
    let b = old.get(sig);
    if (b) old.delete(sig); else b = l[0].stat ? makeStill(l, sig, rec.ref.deref(), l.col) : makeBatch(rec, l, sig);
    out.push(b);
  }
  for (const b of old.values()) dropBatch(b);
  rec.batches = out;
  if (!rec.bones.length) return;
  if (!rec.sk || rec.bones.length !== n0) { rec.sk?.dispose?.(); rec.sk = new THREE.Skeleton([...rec.bones], [...rec.inv]); }
  for (const b of out) if (!b.stat) b.mesh.skeleton = rec.sk;
}
// 骨: 使っている骨だけを、人物ごとに 1 組にまとめる
function slotMap(rec, s) {
  let per = SKMAP.get(s.sk); if (!per) SKMAP.set(s.sk, (per = new WeakMap()));
  let e = per.get(rec);
  if (!e || e.bones !== s.bones || e.inv !== s.sk.boneInverses || e.stamp !== rec.stamp) per.set(rec, (e = { bones: s.bones, inv: s.sk.boneInverses, stamp: rec.stamp, map: new Int32Array(s.bones.length).fill(-1) }));
  return e.map;
}
function slotOf(rec, s, map, i) {
  if (i >= map.length) return 0;
  let k = map[i]; if (k >= 0) return k;
  const b = s.bones[i], v = s.sk.boneInverses[i]; if (!b || !v) return (map[i] = 0);
  const key = b.id + "|" + mxKey(v.elements);
  return (map[i] = slotAdd(rec, key, b, v));
}
function slotAdd(rec, key, b, v) {
  let k = rec.slots.get(key);
  if (k === undefined) { k = rec.bones.length; rec.slots.set(key, k); rec.bones.push(b); rec.inv.push(v); }
  return k;
}
function putSkin(rec, s, out, off) {
  if (s.rig) { const k = slotAdd(rec, "m" + s.m.id, s.m, new THREE.Matrix4()); for (let i = 0; i < s.n; i++) out[(off + i) * 4] = k; return; }
  const si = s.at.skinIndex, sw = s.at.skinWeight, map = slotMap(rec, s), n = s.n;
  const A = si.isInterleavedBufferAttribute || si.normalized ? null : si.array, W = sw.isInterleavedBufferAttribute ? null : sw.array;
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) {
    const j = i * 4 + k, w = W ? W[j] : sw.getComponent(i, k);
    out[off * 4 + j] = w ? slotOf(rec, s, map, A ? A[j] : si.getComponent(i, k)) : 0;
  }
}
function makeBatch(rec, list, sig) {
  const one = list.length === 1, s0 = list[0], g = new THREE.BufferGeometry(), N = list.reduce((a, s) => a + s.n, 0), shared = [];
  let off = 0; for (const s of list) { s.off = off; off += s.n; }
  if (!rec.bones.length && !s0.rig) slotOf(rec, s0, slotMap(rec, s0), 0);
  for (const k of s0.names) {
    if (k === "skinIndex") continue;
    const a0 = s0.at[k];
    if (one) { g.setAttribute(k, a0); shared.push(k); continue; }
    const arr = new a0.array.constructor(N * a0.itemSize);
    for (const s of list) arr.set(s.at[k].array.length === s.n * a0.itemSize ? s.at[k].array : s.at[k].array.subarray(0, s.n * a0.itemSize), s.off * a0.itemSize);
    g.setAttribute(k, new THREE.BufferAttribute(arr, a0.itemSize, a0.normalized));
  }
  const SI = new Uint16Array(N * 4); for (const s of list) putSkin(rec, s, SI, s.off);
  g.setAttribute("skinIndex", new THREE.BufferAttribute(SI, 4));
  if (s0.rig) { const W = new Float32Array(N * 4); for (let i = 0; i < N; i++) W[i * 4] = 1; g.setAttribute("skinWeight", new THREE.BufferAttribute(W, 4)); }
  const dp = new THREE.BufferAttribute(new Float32Array(N * 3), 3).setUsage(THREE.DynamicDrawUsage), dn = new THREE.BufferAttribute(new Float32Array(N * 3), 3).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute("ccaDp", dp); g.setAttribute("ccaDn", dn);
  if (one) { g.setIndex(s0.ix); for (const x of s0.g.groups) g.addGroup(x.start, x.count, x.materialIndex); g.setDrawRange(s0.ds, s0.dc); }
  else {
    const T = list.reduce((a, s) => a + s.cnt, 0), I = N > 65535 ? new Uint32Array(T) : new Uint16Array(T);
    let p = 0;
    for (const s of list) { const a = s.ix?.array; for (let i = 0; i < s.cnt; i++) I[p++] = (a ? a[i] : i) + s.off; }
    g.setIndex(new THREE.BufferAttribute(I, 1));
    if (s0.mats) for (const x of s0.g.groups) g.addGroup(0, T, x.materialIndex);
  }
  const mesh = new THREE.SkinnedMesh(g, s0.mats ? [...s0.mats] : s0.mat);
  if (!s0.rig) mesh.bindMatrix.copy(s0.m.bindMatrix); mesh.matrixAutoUpdate = mesh.matrixWorldAutoUpdate = false; mesh.frustumCulled = false;
  mesh.renderOrder = s0.ro; mesh.castShadow = s0.cs; mesh.receiveShadow = s0.rs; mesh.layers.mask = s0.lm;
  mesh.morphTargetInfluences = undefined; mesh.morphTargetDictionary = undefined; mesh.raycast = () => {};
  if ([].concat(s0.mat).some((x) => x?.transparent)) { const o = s0.rig ? s0.g : s0.m; if (!o.boundingSphere) o.computeBoundingSphere(); mesh.boundingSphere = o.boundingSphere.clone(); }
  else { if (!s0.g.boundingSphere) s0.g.computeBoundingSphere(); mesh.boundingSphere = s0.g.boundingSphere.clone(); }
  for (const s of list) { s.inf = null; s.ver = one ? null : s.names.map((k) => s.at[k].version); }
  return { sig, list, mesh, g, dp, dn, shared, one };
}
// 動かない部品: 位置・向き・大きさを頂点に入れてつなぐ
function makeStill(list, sig, root, col) {
  const s0 = list[0], g = new THREE.BufferGeometry(), N = list.reduce((a, s) => a + s.n, 0), T = list.reduce((a, s) => a + s.cnt, 0);
  let off = 0; for (const s of list) { s.off = off; off += s.n; }
  for (const k of s0.names) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(N * s0.at[k].itemSize), s0.at[k].itemSize));
  const I = N > 65535 ? new Uint32Array(T) : new Uint16Array(T); let p = 0;
  for (const s of list) {
    const M = (s.rel = relOf(s.m, root)); bake(s, g);
    const a = s.ix, flip = M.determinant() < 0;
    for (let i = 0; i < s.cnt; i++) { const j = flip ? i - (i % 3) + [0, 2, 1][i % 3] : i; I[p++] = (a ? a.getX(j) : j) + s.off; }
    s.ver = s.names.map((k) => s.at[k].version);
  }
  g.setIndex(new THREE.BufferAttribute(I, 1));
  if (s0.mats) for (const x of s0.g.groups) g.addGroup(0, T, x.materialIndex);
  let mat = s0.mats ? [...s0.mats] : s0.mat;
  if (col) {
    // 作り直すたびに描き方を組み立て直さないよう、この材質は dispose しない(色と設定だけの小さな物)
    const u = s0.mat.userData; s0.mat.userData = {}; try { mat = s0.mat.clone(); } finally { s0.mat.userData = u; }
    mat.color.setRGB(1, 1, 1, THREE.ColorManagement.workingColorSpace); mat.vertexColors = true;
    g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(N * 3), 3)); for (const s of list) paint(s, g);
  }
  const mesh = new THREE.Mesh(g, mat);
  mesh.matrixAutoUpdate = mesh.matrixWorldAutoUpdate = false; mesh.frustumCulled = s0.m.frustumCulled; mesh.raycast = () => {};
  mesh.renderOrder = s0.ro; mesh.castShadow = s0.cs; mesh.receiveShadow = s0.rs; mesh.layers.mask = s0.lm;
  return { sig, list, mesh, g, stat: true, col };
}
function paint(s, g) {
  const c = s.mat.color, A = g.attributes.color.array; s.cr = c.r; s.cg = c.g; s.cb = c.b;
  for (let i = s.off * 3, e = i + s.n * 3; i < e; i += 3) { A[i] = c.r; A[i + 1] = c.g; A[i + 2] = c.b; }
}
function bake(s, g) {
  const e = s.rel.elements, N = new THREE.Matrix3().getNormalMatrix(s.rel).elements;
  for (const k of s.names) {
    const a = s.at[k], z = a.itemSize, O = g.attributes[k].array, o = s.off * z;
    if (!a.isInterleavedBufferAttribute && !a.normalized) O.set(a.array.length === s.n * z ? a.array : a.array.subarray(0, s.n * z), o);
    else for (let i = 0; i < s.n; i++) for (let c = 0; c < z; c++) O[o + i * z + c] = a.getComponent(i, c);
    const q = k === "position" ? e : k === "normal" ? N : k === "tangent" ? e : null; if (!q) continue;
    const w = k === "normal" ? 3 : 4, tr = k === "position" ? 1 : 0;
    for (let j = o, end = o + s.n * z; j < end; j += z) {
      const x = O[j], y = O[j + 1], v = O[j + 2];
      O[j] = q[0] * x + q[w] * y + q[2 * w] * v + tr * e[12]; O[j + 1] = q[1] * x + q[w + 1] * y + q[2 * w + 1] * v + tr * e[13]; O[j + 2] = q[2] * x + q[w + 2] * y + q[2 * w + 2] * v + tr * e[14];
    }
  }
}
function updateStill(b, root) {
  b.mesh.matrixWorld.copy(root.matrixWorld);
  for (const s of b.list) {
    if (b.col) { const c = s.mat.color; if (c.r !== s.cr || c.g !== s.cg || c.b !== s.cb) { paint(s, b.g); b.g.attributes.color.needsUpdate = true; } }
    if (!s.names.some((k, i) => s.at[k].version !== s.ver[i])) continue;
    s.ver = s.names.map((k) => s.at[k].version); bake(s, b.g);
    for (const k of s.names) b.g.attributes[k].needsUpdate = true;
    b.g.boundingSphere = null;
  }
}
function dropBatch(b) {
  if (b.one) { b.g.index = null; for (const k of b.shared) delete b.g.attributes[k]; }
  b.g.dispose(); b.mesh.skeleton = null;
}

// ---------------------------------------------------------------- 毎回の更新
function update(rec, b) {
  const s0 = b.list[0], mesh = b.mesh;
  mesh.matrixWorld.copy(s0.m.matrixWorld); mesh.bindMatrixInverse.copy(s0.m.matrixWorld).invert();
  if (b.one) { if (!s0.rig) { if (s0.siv !== s0.at.skinIndex.version) { if (s0.siv != null) { putSkin(rec, s0, b.g.attributes.skinIndex.array, 0); b.g.attributes.skinIndex.needsUpdate = true; } s0.siv = s0.at.skinIndex.version; } } }
  else for (const s of b.list) for (let i = 0; i < s.names.length; i++) {
    const k = s.names[i], a = s.at[k]; if (s.ver[i] === a.version) continue;
    s.ver[i] = a.version;
    const o = b.g.attributes[k];
    if (k === "skinIndex") putSkin(rec, s, o.array, s.off); else o.array.set(a.array.subarray(0, s.n * a.itemSize), s.off * a.itemSize);
    o.needsUpdate = true;
  }
  for (const s of b.list) morph(s, b);
}
function morph(s, b) {
  const I = s.m.morphTargetInfluences, P = s.g.morphAttributes.position, NN = s.g.morphAttributes.normal;
  const n = I ? Math.min(I.length, Math.max(P?.length || 0, NN?.length || 0)) : 0;
  if (!s.inf) { s.inf = new Float64Array(n); s.mv = new Float64Array(n); s.on = false; if (!n) return; }
  else if (s.inf.length !== n) { s.inf = new Float64Array(n); s.mv = new Float64Array(n); }
  let ch = false, any = false;
  for (let k = 0; k < n; k++) {
    const w = I[k] || 0;
    if (w !== s.inf[k]) { s.inf[k] = w; ch = true; }
    if (w) { any = true; const v = (P?.[k]?.version || 0) + (NN?.[k]?.version || 0) * 4096 + 1; if (s.mv[k] !== v) { s.mv[k] = v; ch = true; } }
  }
  if (!ch || (!any && !s.on)) return;
  s.on = any;
  const D = b.dp.array, E = b.dn.array, o = s.off * 3;
  D.fill(0, o, o + s.n * 3); b.dp.needsUpdate = true;
  if (NN) { E.fill(0, o, o + s.n * 3); b.dn.needsUpdate = true; }
  for (let k = 0; k < n; k++) { const w = s.inf[k]; if (!w) continue; if (P?.[k]) add(P[k], w, D, o, s.n); if (NN?.[k]) add(NN[k], w, E, o, s.n); }
}
// 動く頂点だけを足す(どの頂点が動くかは、はじめて使うときに調べて覚えておく)
function add(a, w, D, o, n) {
  let e = SPARSE.get(a);
  if (!e || e.v !== a.version) {
    let A = a.array;
    if (a.isInterleavedBufferAttribute || a.normalized) { A = new Float32Array(n * 3); for (let i = 0; i < n; i++) { A[i * 3] = a.getX(i); A[i * 3 + 1] = a.getY(i); A[i * 3 + 2] = a.getZ(i); } }
    let c = 0; for (let i = 0; i < n * 3; i += 3) if (A[i] || A[i + 1] || A[i + 2]) c++;
    let ix = null; if (c < n * 0.6) { ix = new Uint32Array(c); c = 0; for (let i = 0; i < n * 3; i += 3) if (A[i] || A[i + 1] || A[i + 2]) ix[c++] = i; }
    SPARSE.set(a, (e = { v: a.version, A, ix }));
  }
  const { A, ix } = e;
  if (ix) for (let c = 0; c < ix.length; c++) { const i = ix[c]; D[o + i] += A[i] * w; D[o + i + 1] += A[i + 1] * w; D[o + i + 2] += A[i + 2] * w; }
  else for (let i = 0; i < n * 3; i++) D[o + i] += A[i] * w;
}

// 描く前の準備(材質ごとの描き方の組み立て)に渡す形
export function drawMeshes(root) {
  const rec = RECS.get(root); if (!rec) return null;
  root.updateMatrixWorld(true);
  sync(rec, root); rec.ok = true;
  const G = new THREE.Group(), hid = new Set();
  for (const b of rec.batches) { G.children.push(b.mesh); for (const s of b.list) hid.add(s.m); }
  root.traverse((n) => { if ((n.isMesh || n.isLine || n.isPoints || n.isSprite) && !hid.has(n)) G.children.push(n); });
  return G;
}

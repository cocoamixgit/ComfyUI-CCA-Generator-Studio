// 人物のメッシュ編集: 点の動き(骨を付ける前の形での差)と、消した点だけを覚えて、体型・服・ポーズを変えても骨の付いた形の上に重ねる
const STORE = new Map(); // 番号 → Map(部品の名前 → { n, D: 位置の差, DN: 面の向きの差, del: 消した点 })
const LIVE = new WeakMap(); // 部品 → { g0: 元の形, g: 編集した形, B/BN: 元の位置・向き, P/N: 編集した位置・向き }
let seq = 0;
const newKey = () => "e" + Date.now().toString(36) + (seq++).toString(36);
const walk = (root, fn) => { const go = (n) => { for (const c of n.children) { if (c.userData?.oid != null && c.userData.oid !== root.userData.oid) continue; if (c.isMesh && !c.userData.helper && !c.isInstancedMesh && c.geometry?.attributes?.position) fn(c); go(c); } }; go(root); };
const baseOf = (m) => { const L = LIVE.get(m); return L?.g && m.geometry === L.g ? L.g0 : m.geometry; };
// 部品の名前: 名前 | 点の数 | 同じ物の何番目か
export function meditNames(root) {
  const out = new Map(), cnt = new Map();
  walk(root, (m) => { const k = `${m.name || m.userData.part || ""}|${baseOf(m).attributes.position.count}`, i = cnt.get(k) || 0; cnt.set(k, i + 1); out.set(m, `${k}|${i}`); });
  return out;
}
// 作り直す前に、元の形へ戻しておく(作り直しは、元の形をもとに行う)
export function meditStrip(root) { root.traverse((m) => { const L = m.isMesh && LIVE.get(m); if (L?.g && m.geometry === L.g) m.geometry = L.g0; }); }
const arr3 = (a, n) => { const f = new Float32Array(n * 3); if (a) for (let i = 0; i < n; i++) { f[i * 3] = a.getX(i); f[i * 3 + 1] = a.getY(i); f[i * 3 + 2] = a.getZ(i); } return f; };
function live(m, rec) {
  const g0 = baseOf(m), n = g0.attributes.position.count;
  let L = LIVE.get(m);
  if (!L || L.g0 !== g0) { L = { g0, g: null, P: new Float32Array(n * 3), N: new Float32Array(n * 3) }; LIVE.set(m, L); }
  L.B = arr3(g0.attributes.position, n); L.BN = arr3(g0.attributes.normal, n);
  L.rec = rec; put(L);
  return L;
}
function put(L) { const { B, BN, P, N, rec } = L; for (let i = 0; i < P.length; i++) { P[i] = B[i] + (rec ? rec.D[i] : 0); N[i] = BN[i] + (rec ? rec.DN[i] : 0); } if (L.g) { L.g.attributes.position.needsUpdate = true; if (L.g.attributes.normal) L.g.attributes.normal.needsUpdate = true; } }
function cutIndex(THREE, L) {
  const { g, g0, rec } = L, del = rec?.del;
  g.clearGroups();
  if (!del || !del.some((x) => x)) { g.setIndex(g0.index); for (const x of g0.groups) g.addGroup(x.start, x.count, x.materialIndex); return; }
  const cnt = g0.index ? g0.index.count : g0.attributes.position.count, at = g0.index ? (i) => g0.index.getX(i) : (i) => i, out = [], had = g0.groups.length > 0;
  for (const x of had ? g0.groups : [{ start: 0, count: cnt, materialIndex: 0 }]) {
    const s = out.length, end = Math.min(cnt, x.start + x.count);
    for (let t = x.start; t + 2 < end; t += 3) { const a = at(t), b = at(t + 1), c = at(t + 2); if (!(del[a] || del[b] || del[c])) out.push(a, b, c); }
    if (had) g.addGroup(s, out.length - s, x.materialIndex);
  }
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(out), 1));
}
// 編集した形を、この部品だけの物として付ける(ほかの人物と形を共有しているので、元の形は変えない)
export function meditOwn(THREE, m) {
  const L = LIVE.get(m), g0 = L.g0;
  if (!L.g) { L.g = new THREE.BufferGeometry(); L.g.setAttribute("position", new THREE.BufferAttribute(L.P, 3)); }
  const g = L.g;
  for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal" && !g0.attributes[k]) g.deleteAttribute(k);
  for (const [k, a] of Object.entries(g0.attributes)) if (k === "normal") { if (g.attributes.normal?.array !== L.N) g.setAttribute("normal", new THREE.BufferAttribute(L.N, 3)); } else if (k !== "position" && g.attributes[k] !== a) g.setAttribute(k, a);
  g.morphAttributes = g0.morphAttributes; g.morphTargetsRelative = g0.morphTargetsRelative; g.userData = g0.userData;
  cutIndex(THREE, L);
  g.boundingBox = g0.boundingBox; g.boundingSphere = g0.boundingSphere;
  m.geometry = g;
  return g;
}
// 作り直したあとに、覚えている編集を重ねる
export function meditApply(THREE, root, spec) {
  if (spec?.medit && typeof spec.medit === "object") spec.medit = unpack(spec.medit);
  const S = spec?.medit ? STORE.get(spec.medit) : null;
  for (const [m, k] of meditNames(root)) {
    const rec = S?.get(k), use = rec && (rec.del?.some((x) => x) || rec.D.some((x) => x));
    if (!use) { const L = LIVE.get(m); if (L?.g && m.geometry === L.g) { L.rec = rec || null; put(L); cutIndex(THREE, L); } continue; }
    live(m, rec); meditOwn(THREE, m);
  }
}
// 編集を始める: この人物だけの記録を用意して、部品ごとの配列を返す
export function meditOpen(root, spec, fork) {
  let S = spec.medit && STORE.get(spec.medit);
  if (!S || fork) { const T = new Map(); if (S) for (const [k, r] of S) T.set(k, { n: r.n, D: r.D.slice(), DN: r.DN.slice(), del: r.del?.slice() }); spec.medit = newKey(); STORE.set(spec.medit, T); S = T; }
  const names = meditNames(root);
  return (m) => {
    const k = names.get(m), n = baseOf(m).attributes.position.count;
    let r = S.get(k); if (!r) S.set(k, (r = { n, D: new Float32Array(n * 3), DN: new Float32Array(n * 3) }));
    return live(m, r);
  };
}
// 保存: 動いた点だけを文字にする
const b64 = (a) => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
const unb = (s, T) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new T(u.buffer); };
export function meditPack(key) {
  const S = STORE.get(key); if (!S) return undefined;
  const out = {};
  for (const [k, r] of S) {
    const ix = [], dl = []; for (let i = 0; i < r.n; i++) { let z = false; for (let c = i * 3; c < i * 3 + 3; c++) if (r.D[c] || r.DN[c]) z = true; if (z) ix.push(i); if (r.del?.[i]) dl.push(i); }
    if (!ix.length && !dl.length) continue;
    const D = new Float32Array(ix.length * 3), N = new Float32Array(ix.length * 3); ix.forEach((i, j) => { for (let c = 0; c < 3; c++) { D[j * 3 + c] = r.D[i * 3 + c]; N[j * 3 + c] = r.DN[i * 3 + c]; } });
    out[k] = { n: r.n, i: b64(Uint32Array.from(ix)), d: b64(D), m: b64(N), ...(dl.length ? { x: b64(Uint32Array.from(dl)) } : {}) };
  }
  return Object.keys(out).length ? out : undefined;
}
function unpack(o) {
  const S = new Map(), key = newKey();
  for (const [k, e] of Object.entries(o)) try {
    const r = { n: e.n, D: new Float32Array(e.n * 3), DN: new Float32Array(e.n * 3) }, ix = unb(e.i, Uint32Array), D = unb(e.d, Float32Array), N = unb(e.m, Float32Array);
    ix.forEach((i, j) => { for (let c = 0; c < 3; c++) { r.D[i * 3 + c] = D[j * 3 + c]; r.DN[i * 3 + c] = N[j * 3 + c]; } });
    if (e.x) { r.del = new Uint8Array(e.n); for (const i of unb(e.x, Uint32Array)) r.del[i] = 1; }
    S.set(k, r);
  } catch (err) { console.warn("[CCA 3D] mesh edit", err); }
  STORE.set(key, S); return key;
}

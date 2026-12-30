// 3D 編集: 「3D を整える」と「アニメ調」の欄。計算は cca_3d_worker.js、描き方は cca_3d_npr.js。
import { T, confirm } from "./cca_i18n.js";
import { vrmBlob } from "./cca_3d_rigui.js";
import { NPR_DEF, NPR_SETS, baseGeo, nprApply, nprOff } from "./cca_3d_npr.js";
let h = null, seq = 0; const jobs = new Map(), wks = new Map();
const LIB = new URL("../../cca_generator/third_party/meshoptimizer/meshopt_simplifier.mjs", import.meta.url).href;
export function initFix(host) { h = host; Object.assign(ui, h.lsGet("fix", {})); const s = SETS.find((x) => x[0] === ui.set); if (s) Object.assign(ui, DEF, s[2], { set: s[0] }); /* ひな形を選んだままなら、ひな形の今の値にそろえる */ }

// ---------------------------------------------------------------- 計算の受け渡し
// 作業の組ごとに別の所で動かす(1 つを中止しても、ほかの計算は続く)
const GRP = { fix: "fix", look: "look", softN: "npr", rigFind: "rig", rig: "rig" };
function end(g, msg) { wks.get(g)?.terminate(); wks.delete(g); for (const [id, j] of [...jobs]) if (j.g === g) { jobs.delete(id); j.rej(new Error(msg)); } }
function worker(g) {
  let w = wks.get(g); if (w) return w; w = new Worker(new URL("./cca_3d_worker.js", import.meta.url), { type: "module" }); wks.set(g, w);
  w.onmessage = (e) => { const { id, p, t, ok, err } = e.data, j = jobs.get(id); if (!j) return; if (p != null) { j.say?.(p, t); return; } jobs.delete(id); if (err) j.rej(new Error(err)); else j.res(ok); };
  w.onerror = (e) => { if (wks.get(g) === w) end(g, e.message || "worker"); }; return w;
}
export function run(op, d, o, mats, say, tr = [], g = GRP[op] || "proj") { return new Promise((res, rej) => { const id = ++seq; jobs.set(id, { res, rej, say, g }); worker(g).postMessage({ id, op, d, o: { ...o, lib: LIB }, mats }, tr); }); }
export const wid = () => (worker("proj").__id ||= ++seq);
export const stop = (g) => end(g, "stop");

// ---------------------------------------------------------------- 物の形を 1 つにまとめて取り出す(物から見た位置。材質ごとに番号を付ける)
const f32 = (a, n) => { const o = new Float32Array(a.count * n); if (a.array instanceof Float32Array && !a.isInterleavedBufferAttribute && !a.normalized && a.itemSize === n) { o.set(a.array.subarray(0, o.length)); return o; } for (let i = 0; i < a.count; i++) { o[i * n] = a.getX(i); o[i * n + 1] = a.getY(i); if (n > 2) o[i * n + 2] = a.getZ(i); } return o; };
// 「パーツ」で指定した部位(形ごとに、面の番号 → 部位の番号。0 = 自動)
export const partLab = new WeakMap(), partHair = new WeakMap(); // partHair: 「パーツ」の一覧で、自動で髪に分かれた面
export function flatten(o) {
  const { THREE } = h, parts = [], mats = []; o.node.updateWorldMatrix(true, true); const inv = o.node.matrixWorld.clone().invert(), M = new THREE.Matrix4(), NM = new THREE.Matrix3(), v = new THREE.Vector3(); let nv = 0, ni = 0, hasUV = false, hasC = false;
  for (const m of h.meshesOf(o)) {
    let vis = true; for (let p = m; p && p !== o.node.parent; p = p.parent) if (!p.visible) vis = false; if (!vis) continue;
    const geo = m.isSkinnedMesh ? h.D.bakeSkinned(THREE, m) : baseGeo(m), A = geo.attributes; if (!A?.position) continue; M.multiplyMatrices(inv, m.matrixWorld); NM.getNormalMatrix(M); const P = f32(A.position, 3), N = A.normal ? f32(A.normal, 3) : null; for (let i = 0; i < P.length; i += 3) { v.fromArray(P, i).applyMatrix4(M).toArray(P, i); if (N) v.fromArray(N, i).applyMatrix3(NM).normalize().toArray(N, i); }
    const I = geo.index ? Uint32Array.from(geo.index.array) : Uint32Array.from({ length: A.position.count }, (_, i) => i); if (M.determinant() < 0) for (let i = 0; i < I.length; i += 3) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; }
    const ml = [].concat(m.material), gs = Array.isArray(m.material) && geo.groups.length ? geo.groups.map((x) => [x.start, Math.min(x.count, I.length - x.start), ml[x.materialIndex]]) : [[0, I.length, ml[0]]], Q = [];
    for (const [s, c, mt] of gs) { if (!mt || mt.visible === false || mt.isOutline || mt.colorWrite === false) continue; let k = mats.indexOf(mt); if (k < 0) { k = mats.length; mats.push(mt); } Q.push([s, c - (c % 3), k]); } if (!Q.length) continue;
    const UV = A.uv ? f32(A.uv, 2) : null, C = A.color && ml.some((x) => x?.vertexColors) ? f32(A.color, 3) : null; if (UV) hasUV = true; if (C) hasC = true; const nt = Math.floor(I.length / 3), lab = partLab.get(m), hr = partHair.get(m), a1 = lab?.length === nt ? lab : null, a2 = hr?.length === nt ? hr : null; parts.push({ P, N, UV, C, I, Q, FL: a1 && a2 ? Uint8Array.from(a1, (v, i) => v || a2[i]) : a1 || a2 }); nv += P.length / 3; ni += Q.reduce((s, q) => s + q[1], 0);
  }
  const d = { P: new Float32Array(nv * 3), N: new Float32Array(nv * 3), UV: hasUV ? new Float32Array(nv * 2) : null, C: hasC ? new Float32Array(nv * 3).fill(1) : null, I: new Uint32Array(ni), M: new Uint16Array(ni / 3) }; let a = 0, b = 0;
  for (const p of parts) { d.P.set(p.P, a * 3); if (p.N) d.N.set(p.N, a * 3); if (p.UV) d.UV.set(p.UV, a * 2); if (p.C && d.C) d.C.set(p.C, a * 3); for (const [s, c, k] of p.Q) { for (let i = 0; i < c; i++) d.I[b + i] = p.I[s + i] + a; d.M.fill(k, b / 3, (b + c) / 3); if (p.FL) (d.FL ||= new Uint8Array(ni / 3)).set(p.FL.subarray(s / 3, (s + c) / 3), b / 3); b += c; } a += p.P.length / 3; }
  return { d, mats };
}
// 絵を画素にする(焼き写しの元)
export function texPixels(tx, max = 4096) {
  if (!tx?.image) return null; const im = tx.image, w0 = im.width || im.naturalWidth, h0 = im.height || im.naturalHeight; if (!w0 || !h0) return null; const k = Math.min(1, max / Math.max(w0, h0)), c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w0 * k)); c.height = Math.max(1, Math.round(h0 * k)); const x = c.getContext("2d", { willReadFrequently: true });
  if (im.data && !(im instanceof HTMLImageElement)) { const q = new ImageData(w0, h0), D = im.data, n = D.length / (w0 * h0); for (let i = 0; i < w0 * h0; i++) for (let j = 0; j < 4; j++) q.data[i * 4 + j] = j < n ? D[i * n + j] : 255; if (k === 1) x.putImageData(q, 0, 0); else { const c2 = document.createElement("canvas"); c2.width = w0; c2.height = h0; c2.getContext("2d").putImageData(q, 0, 0); x.drawImage(c2, 0, 0, c.width, c.height); } } else x.drawImage(im, 0, 0, c.width, c.height);
  if (tx.flipY) { const c2 = document.createElement("canvas"); c2.width = c.width; c2.height = c.height; const y = c2.getContext("2d", { willReadFrequently: true }); y.translate(0, c.height); y.scale(1, -1); y.drawImage(c, 0, 0); return { w: c.width, h: c.height, d: y.getImageData(0, 0, c.width, c.height).data }; }
  return { w: c.width, h: c.height, d: x.getImageData(0, 0, c.width, c.height).data };
}
// 材質の中身。al: 0 = 透けない・1 = 抜き・2 = 半透明。now = 画面で変えた透明度も入れる(入れないときは、あとから掛かる)
const seeThru = (im) => { if (im) for (let i = 3; i < im.d.length; i += 4) if (im.d[i] < 250) return true; return false; };
export const matOf = (m, max = 4096, now = false) => {
  const c = m.color ? m.color.clone().convertLinearToSRGB() : null, u = now ? {} : m.userData, map = texPixels(m.map, max), cut = m.alphaTest || 0, op = u.a0 ?? m.opacity ?? 1, am = m.alphaMap ? texPixels(m.alphaMap, max) : null; let al = u.t0 ?? m.transparent ? 2 : cut > 0 ? 1 : 0; if (al && op > 0.98 && !am && !seeThru(map)) al = 0;
  return { map, orm: max < 4096 ? null : texPixels(m.roughnessMap || m.metalnessMap), color: c ? [c.r, c.g, c.b] : [1, 1, 1], r: u.r0 ?? m.roughness ?? 1, k: u.m0 ?? m.metalness ?? 0, al, op, cut, am, hair: /(^|[^c])hair|髪/i.test(m.name || "") };
};
// 髪や肌を色で見分けるときの材質: 投影や塗りの下に元の 3D の色があれば、そちらを使う(元の絵が 1 色だけのときは、今の絵)
export const lookOf = (m) => {
  const q = matOf(m, 1024, true), o = m.map?.userData?.orig; if (!o?.image) return q; const p = texPixels(o, 1024); if (!p) return q; let n = 0; const a = [0, 0, 0], b = [0, 0, 0]; for (let i = 0; i < p.d.length; i += 4 * 97) if (p.d[i + 3] >= 20) { n++; for (let k = 0; k < 3; k++) { a[k] += p.d[i + k]; b[k] += p.d[i + k] ** 2; } }
  if (n && Math.max(...b.map((v, k) => v / n - (a[k] / n) ** 2)) >= 30) q.map = p; return q;
};
export function texFrom(px, w, hh, srgb) { const { THREE } = h, c = document.createElement("canvas"); c.width = w; c.height = hh; c.getContext("2d").putImageData(new ImageData(px, w, hh), 0, 0); const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t; }
// 計算の結果を、新しい形として置き換える(元の形は「元に戻す」で戻る)
export function putMesh(o, g, mats) {
  const { THREE } = h, node = new THREE.Group(), grp = new THREE.Group(); node.add(grp);
  for (const [s, c, k] of g.G) {
    const geo = new THREE.BufferGeometry(); if (g.G.length === 1) { geo.setAttribute("position", new THREE.BufferAttribute(g.P, 3)); geo.setAttribute("normal", new THREE.BufferAttribute(g.N, 3)); if (g.UV) geo.setAttribute("uv", new THREE.BufferAttribute(g.UV, 2)); if (g.C) geo.setAttribute("color", new THREE.BufferAttribute(g.C, 3)); geo.setIndex(new THREE.BufferAttribute(g.I, 1)); }
    else { const id = new Map(), I = new Uint32Array(c), L = []; for (let i = 0; i < c; i++) { const v = g.I[s + i]; let q = id.get(v); if (q === undefined) { q = L.length; id.set(v, q); L.push(v); } I[i] = q; } const at = (A, n) => { const B = new Float32Array(L.length * n); L.forEach((v, i) => { for (let j = 0; j < n; j++) B[i * n + j] = A[v * n + j]; }); return new THREE.BufferAttribute(B, n); }; geo.setAttribute("position", at(g.P, 3)); geo.setAttribute("normal", at(g.N, 3)); if (g.UV) geo.setAttribute("uv", at(g.UV, 2)); if (g.C) geo.setAttribute("color", at(g.C, 3)); geo.setIndex(new THREE.BufferAttribute(I, 1)); }
    const m = new THREE.Mesh(geo, mats[k] || mats[0]); m.castShadow = m.receiveShadow = true; grp.add(m);
  }
  h.swapNode(o, node); return node;
}

// ---------------------------------------------------------------- 骨の入った人物(オートリグで作った物)を、骨を残したまま作り直す
const HUMAN = /^(hips|spine|chest|upperChest|neck|head|(left|right)(Shoulder|UpperArm|LowerArm|Hand|UpperLeg|LowerLeg|Foot|Toes|Eye|(Thumb|Index|Middle|Ring|Little)(Metacarpal|Proximal|Intermediate|Distal)))$/, bn = (b) => (b?.name ? b.name[0].toLowerCase() + b.name.slice(1) : "");
export const boneKey = (b) => b?.userData?.hb || (HUMAN.test(bn(b)) ? bn(b) : `x_${b?.name || ""}_${(b?.uuid || "").slice(0, 8)}`);
/* 腰の骨がある人物は、作者が入れた骨・部品分けの物も含めて、すべて編集し直せる */
export function rigged(o) { if (o?.kind !== "doll") return false; return h.meshesOf(o).some((m) => m.isSkinnedMesh && m.skeleton.bones.some((b) => boneKey(b) === "hips")); }
/* 作り直すと失われる物(表情・揺れ骨・部品分け)がある人物は、実行の前に確かめる */
export async function keepOk(o) {
  if (o?.kind !== "doll") return true; const ms = h.meshesOf(o).filter((m) => !m.isInstancedMesh && m.visible);
  const lose = ms.length > 4 || ms.some((m) => m.geometry.morphAttributes?.position?.length || (m.isSkinnedMesh && m.skeleton.bones.some((b) => boneKey(b).startsWith("x_"))));
  return !lose || !!(await confirm("このまま実行するとモデルが作り直され、表情と、髪やスカートの揺れ、部品分けは失われます(Ctrl+Z で元に戻せます)。続けますか?"));
}
export const editable = (o) => !!o && o.kind !== "path" && (o.kind !== "doll" || rigged(o));
// 骨を付ける前の形・重み・骨の一覧
export function bindFlat(o) {
  const { THREE } = h; nprDoll(o, false); o.node.updateMatrixWorld(true);
  const ms = h.meshesOf(o).filter((m) => !m.isInstancedMesh && m.visible), v = new THREE.Vector3(), mats = [], S = [], all = new Map(), bindOf = new Map();
  for (const m of ms) if (m.isSkinnedMesh) m.skeleton.bones.forEach((b, i) => { const n = boneKey(b), w = m.skeleton.boneInverses[i].clone().invert(); if (!bindOf.has(b)) bindOf.set(b, w); if (!all.has(n)) all.set(n, { n, b, p: -1, pos: v.setFromMatrixPosition(w).toArray() }); });
  // 腰を先頭に、人の骨を次に並べる(番号は 1 バイトなので、256 本を超える揺れ骨は親の骨にまとめる)
  const rank = (q) => (q.n === "hips" ? 0 : HUMAN.test(q.n) ? 1 : 2), bones = [...all.values()].sort((a, b) => rank(a) - rank(b)).slice(0, 256), at = new Map(bones.map((q, i) => [q.n, i]));
  const near = (b) => { for (; b; b = b.parent) { const i = at.get(boneKey(b)); if (i != null) return i; } return 0; };
  bones.forEach((q, i) => { q.p = i ? near(q.b.parent) : -1; });
  let nv = 0, ni = 0; for (const m of ms) { const g = m.geometry, A = g.attributes, I = g.index ? g.index.array : Uint32Array.from({ length: A.position.count }, (_, i) => i), L = [].concat(m.material), gs = Array.isArray(m.material) && g.groups.length ? g.groups.map((x) => [x.start, Math.min(x.count, I.length - x.start), L[x.materialIndex], x.materialIndex]) : [[0, I.length, L[0], 0]], Q = []; for (const [s, c, mt, mi] of gs) { if (!mt || mt.isOutline || mt.visible === false) continue; let k = mats.indexOf(mt); if (k < 0) { k = mats.length; mats.push(mt); } Q.push([s, c - (c % 3), k, mi]); ni += c - (c % 3); } S.push({ m, A, I, Q }); nv += A.position.count; }
  const d = { P: new Float32Array(nv * 3), N: new Float32Array(nv * 3), UV: new Float32Array(nv * 2), C: null, I: new Uint32Array(ni), M: new Uint16Array(ni / 3), JI: new Uint8Array(nv * 4), WT: new Float32Array(nv * 4) }; let a = 0, b = 0;
  const ranges = [];
  for (const { m, A, I, Q } of S) { const n = A.position.count, sk = m.isSkinnedMesh, base = a, groups = []; let up = m.parent; while (!sk && up && !bindOf.has(up)) up = up.parent; const BM = sk ? m.bindMatrix : up ? bindOf.get(up).clone().multiply(up.matrixWorld.clone().invert()).multiply(m.matrixWorld) : m.matrixWorld.clone(), NM = new THREE.Matrix3().getNormalMatrix(BM), id = sk ? m.skeleton.bones.map(near) : null, one = sk ? 0 : up ? near(up) : 0; for (let i = 0; i < n; i++) { v.fromBufferAttribute(A.position, i).applyMatrix4(BM).toArray(d.P, (a + i) * 3); if (A.normal) v.fromBufferAttribute(A.normal, i).applyMatrix3(NM).normalize().toArray(d.N, (a + i) * 3); if (A.uv) { d.UV[(a + i) * 2] = A.uv.getX(i); d.UV[(a + i) * 2 + 1] = A.uv.getY(i); } if (sk) for (let c = 0; c < 4; c++) { d.JI[(a + i) * 4 + c] = id[A.skinIndex.getComponent(i, c)] ?? 0; d.WT[(a + i) * 4 + c] = A.skinWeight.getComponent(i, c); } else { d.JI[(a + i) * 4] = one; d.WT[(a + i) * 4] = 1; } } for (const [s, c, k, mi] of Q) { const faceStart = b / 3; for (let i = 0; i < c; i++) d.I[b + i] = I[s + i] + a; d.M.fill(k, b / 3, (b + c) / 3); groups.push({ faceStart, faceCount: c / 3, sourceStart: s, count: c, materialIndex: mi }); b += c; } ranges.push({ mesh: m, base, groups }); a += n; }
  return { d, mats: mats.map(stdOf), toon: mats, bones, ranges };
}
// 新しい形に、元の重みを写して、同じ骨の人物として入れ替える(ポーズ・場所・表情の設定はそのまま)
async function dollPut(o, B, g, mats) {
  const w = await run("skinTo", { P: B.d.P, I: B.d.I, JI: B.d.JI, WT: B.d.WT }, { P: g.P, N: g.N, I: g.I }, null, null, [], "fix"), M = new Uint16Array(g.I.length / 3); for (const [s, c, k] of g.G) M.fill(k, s / 3, (s + c) / 3);
  mats = Array.from(mats, (m) => m || mats.find(Boolean)); const al = mats.map((m) => (m.transparent ? 2 : m.alphaTest > 0 ? 1 : 0)), q = o.matp?.npr?.on ? { ...NPR_DEF, ...o.matp.npr } : null, r = { P: g.P, N: g.N, UV: g.UV, I: g.I, M, JI: w.JI, WT: w.WT, H: 1, y0: 0, bones: B.bones.map(({ n, p, pos }) => ({ n, p, pos })), faceRel: o.node.userData.vm?.T?.scene?.userData?.ccaFace || null };
  const nm = String(o.name || "model").replace(/\.\w+$/, "").replace(/[\\/:*?"<>|]+/g, "_") || "model", blob = await vrmBlob(r, { UV: g.UV }, mats, nm, q, al, 1); await h.swapVrm(o, new File([blob], nm + "_fix.vrm", { type: "model/gltf-binary" }));
}
// ---------------------------------------------------------------- 「3D を整える」の設定
const DEF = { set: "ai", weld: 0.01, clean: true, bits: 3, orient: true, inside: false, fill: true, hole: 12, round: 1, rebuild: false, res: 256, gap: 0, smooth: true, size: 1, how: "keep", move: 2, top: 0, topK: 70, edge: 35, simp: false, target: 50000, detail: 50, border: false, tex: "auto", ts: 2048, pad: 6, nor: false, shade: "smooth", angle: 60 };
const SETS = [
  ["ai", "AI で作った 3D をきれいに(おすすめ)", { simp: true, target: 100000, ts: 4096 }],
  ["face", "AI で作った人物(顔の形を守る)", { top: 18, simp: true, target: 100000, ts: 4096 }],
  ["strong", "でこぼこが強い 3D", { size: 1.8, how: "soft", move: 3, hole: 25, round: 0.8 }],
  ["game", "軽くする(1 万面が目安・部品が多いと増えます)", { inside: true, simp: true, target: 10000, tex: "bake", nor: false }],
  ["low", "ローポリ(2000 面が目安・カクカク)", { rebuild: true, res: 256, hole: 40, gap: 1, simp: true, target: 2000, detail: 0, tex: "bake", ts: 2048, shade: "flat" }],
  ["print", "穴のない形に作り直す(穴・重なりがひどいとき)", { rebuild: true, res: 512, hole: 40, gap: 0, simp: true, target: 160000, tex: "bake" }],
];
const ui = { ...DEF }; let info = null, prog = null, openD = new Set();
export function fixSet(k, v) {
  if (k === "set") { const s = SETS.find((x) => x[0] === v); if (s) Object.assign(ui, DEF, s[2], { set: v }); else ui.set = ""; }
  else { ui[k] = k === "ts" ? +v : v; ui.set = ""; }
  h.lsSet("fix", ui); if (typeof v !== "number" || k === "ts") setTimeout(renderFix); else { const s = h.box("fixp")?.querySelector('[data-k="fx.set"]'); if (s) s.value = ""; }
}
const n0 = (v) => Math.round(v).toLocaleString();
export async function lookAt(o, force = false) {
  if (!editable(o)) return; const ms = h.meshesOf(o), key = ms.map((m) => { const g = baseGeo(m); return g.uuid + g.attributes.position?.version + (g.index?.version ?? ""); }).join(); if (!force && info?.key === key) return; info = { key, id: o.id }; const me = info;
  try { const { d } = flatten(o); const r = await run("look", { P: d.P, I: d.I, M: d.M }, {}, null, null, [d.P.buffer, d.I.buffer, d.M.buffer]); if (info === me) { info.r = r; renderFix(); } } catch (e) { if (info === me) { info.err = e.message; renderFix(); } }
}
export function renderFix() {
  const box = h?.box("fixp"); if (!box) return; const { esc, rg, ck, fl, sel } = h, o = h.selObj(), u = ui;
  if (!editable(o)) { h.setBox(box, `<div class="note${o ? " kfnote" : ""}">${esc(T(o?.kind === "doll" ? "この人物は、顔・髪・服などの部品に分かれているので、ここではまとめて整えられません。形は「メッシュ編集」で、骨を残したまま直せます。" : o?.kind === "path" ? "パスは、先に「メッシュに変換」すると使えます。" : "GLB などの 3D(TRELLIS.2 で作った物など)を選ぶと、穴・でこぼこ・面の数を直せます。"))}</div>${o?.kind === "path" ? `<div class="row"><button data-c="tomesh" title="${esc(T("形だけのメッシュにして、点を編集できるようにします"))}">${esc(T("メッシュに変換"))}</button></div>` : ""}`); return; }
  lookAt(o); const I = info?.id === o.id ? info.r : null, sec = (id, on, title, tip, body) => `<div class="fxs"><div class="fxh">${on == null ? `<b>${esc(T(title))}</b>` : ck("fx." + id, T(title), on, T(tip))}${body ? `<button data-c="fxopen" data-fx="${id}" class="${openD.has(id) ? "on" : ""}" title="${esc(T("この作業の設定を開きます"))}">⚙</button>` : ""}</div>${body && openD.has(id) ? `<div class="fxb">${body}</div>` : ""}</div>`;
  h.setBox(box, `<div class="note">${I ? esc(T("面 {0}・穴 {1}・離れたかけら {2}", n0(I.faces), n0(I.holes), n0(I.bits))) : esc(T(info?.id === o.id && info.err ? "計算できませんでした" : "形を調べています…"))}</div>
    ${fl(T("おすすめ"), sel("fx.set", [["", T("自分で設定")], ...SETS.map(([k, n]) => [k, T(n)])], u.set))}
    ${sec("clean", u.clean, "ごみを取る", "つぶれた面・重なった面・離れた小さなかけらを消します", rg("fx.bits", T("消すかけらの大きさ(全体の %)"), 0, 30, 0.5, u.bits) + rg("fx.weld", T("ひとつにまとめる点の近さ(全体の %)"), 0, 1, 0.01, u.weld) + ck("fx.orient", T("裏返った面を直す"), u.orient) + ck("fx.inside", T("外から見えない面を消す"), u.inside, T("中に隠れた面を消して軽くします")))}
    ${sec("fill", u.fill, "穴をふさぐ", "ふちをたどって面を張り、まわりの曲がり方につなげます。色はまわりの色になります", rg("fx.hole", T("ふさぐ穴の大きさ(全体の % まで)"), 0.5, 100, 0.5, u.hole, T("大きくすると、スカートのすそなど、開いていてよい所もふさがります")) + rg("fx.round", T("ふくらみ(0 = 平ら・1 = まわりに合わせる)"), 0, 1, 0.05, u.round))}
    ${sec("rebuild", u.rebuild, "形を作り直す", "小さな升目に区切って、穴も重なりもない閉じた形に作り直します。色は元の 3D から焼き写します", rg("fx.res", T("細かさ(高さを何個の升に分けるか)"), 32, 512, 4, u.res) + rg("fx.gap", T("ふさぐすき間・穴の幅(升の数)"), 0, 8, 1, u.gap, T("大きくすると、服と体の間などのせまいすき間や小さな穴もうまります")))}
    ${sec("smooth", u.smooth, "でこぼこをならす", "形の細かいでこぼこをならします", rg("fx.size", T("ならすでこぼこの大きさ(全体の %)"), 0.1, 5, 0.1, u.size) + fl(T("ならし方"), sel("fx.how", [["keep", T("やせないようにならす")], ["edge", T("角を残してならす")], ["soft", T("強くならす(少しやせる)")]], u.how)) + (u.how === "edge" ? rg("fx.edge", T("残す角の急さ(度)"), 10, 80, 1, u.edge) : "") + rg("fx.move", T("動かしてよい幅(全体の %)"), 0.1, 10, 0.1, u.move) + rg("fx.top", T("上から何 % を弱くするか(顔を守る)"), 0, 60, 1, u.top) + rg("fx.topK", T("弱くする度合い(%)"), 0, 100, 5, u.topK))}
    ${sec("simp", u.simp, "面を減らす(ローポリ化)", "形の細かい所を残しながら、面の数を減らします", rg("fx.target", T("面の数"), 200, Math.max(200000, I?.faces || 0), 100, u.target) + rg("fx.detail", T("細かい形を残す強さ(%)"), 0, 200, 5, u.detail) + ck("fx.border", T("開いたふちを動かさない"), u.border))}
    ${sec("tex", null, "色(テクスチャ)", "", fl(T("色の扱い"), sel("fx.tex", [["auto", T("自動(大きく減らすときは焼き直す)")], ["keep", T("今の絵をそのまま使う")], ["bake", T("きれいに並べ直して焼き写す")], ["none", T("色を付けない")]], u.tex)) + fl(T("絵の大きさ"), sel("fx.ts", [["512", "512"], ["1024", "1024"], ["2048", "2048"], ["4096", "4096"]], String(u.ts))) + rg("fx.pad", T("すき間(画素)"), 2, 32, 1, u.pad) + ck("fx.nor", T("元の細かい凹凸を絵で残す(法線マップ)"), u.nor, T("アニメ調にするときは切っておきます")))}
    ${sec("shade", null, "面の見え方", "", fl(T("見え方"), sel("fx.shade", [["smooth", T("なめらか")], ["angle", T("急な角だけ角ばらせる")], ["flat", T("面ごとに角ばらせる(カクカク)")]], u.shade)) + (u.shade === "angle" ? rg("fx.angle", T("角ばらせる角の急さ(度)"), 5, 175, 1, u.angle) : ""))}
    <div class="row">${prog ? `<button data-c="fxstop">${esc(T("中止"))}</button>` : `<button data-c="fxrun" class="pri" title="${esc(T("上の設定で形を整えます。Ctrl+Z で元に戻せます"))}">✨ ${esc(T("整える"))}</button>`}</div>
    ${prog ? `<div class="fxp"><progress max="1" value="${prog.p}"></progress><span>${esc(T(prog.t || ""))}</span></div>` : ""}`);
}
export function fixOpen(id) { if (openD.has(id)) openD.delete(id); else openD.add(id); renderFix(); }
export async function fixRun() {
  const o = h.selObj(); if (prog || !editable(o) || !(await keepOk(o)) || prog || !h.alive(o)) return;
  prog = { p: 0, t: "読んでいます" }; renderFix(); let last = "";
  try {
    const B = o.kind === "doll" ? bindFlat(o) : null, { d, mats } = B || flatten(o); if (!d.I.length) throw new Error(T("編集できる形がありません")); const need = ui.inside || ui.tex === "bake" || ui.rebuild || (ui.tex === "auto" && ui.simp);
    const ms = need && (ui.tex !== "none" || ui.inside) ? mats.map((m) => matOf(m)) : mats.map(() => ({})), al = ms.map((q) => q.al || 0), r = await run("fix", d, B ? { ...ui, hole: Math.min(ui.hole, 2) } : { ...ui }, /* 人物は、髪と体のすき間のような大きな穴をふさぐと、ポーズで伸びる板になるので、小さな穴だけにする */ ms, (p, t) => { prog.p = p; if (t) prog.t = t; const b = h.box("fixp"), q = b?.querySelector(".fxp"); if (q) { q.querySelector("progress").value = prog.p; if (prog.t !== last) { last = prog.t; q.querySelector("span").textContent = T(prog.t); } } });
    if (!h.alive(o)) return; if (!B) h.pushUndo(); let M = mats;
    if (r.maps || ui.tex === "none" || (!d.UV && ui.rebuild)) M = B ? newMats(r, mats, al) : oneMat(o, r, mats, al);
    else if (r.two.length) M = mats.map((x, i) => { if (!r.two.includes(i) || x.side === h.THREE.DoubleSide) return x; const c = h.matCopy(x); c.side = h.THREE.DoubleSide; return c; });
    if (B) await dollPut(o, B, r.g, M); else putMesh(o, r.g, M); const q = r.r; info = null; const msg = [T("面 {0} → {1}", n0(q.from), n0(q.to))]; if (q.bits) msg.push(T("かけら {0} 個を消しました", q.bits)); if (q.filled) msg.push(T("穴 {0} 個をふさぎました", q.filled)); if (q.left) msg.push(T("大きな穴 {0} 個はそのままです", q.left)); h.notify(msg.join(" / "), "info");
  } catch (e) { if (e.message !== "stop") h.notify(`${T("できませんでした")}: ${e.message}`, "error"); } finally { prog = null; renderFix(); }
}
export function fixStop() { stop("fix"); }
// 絵をきれいに並べ直して焼き写すだけ(形は変えない)。投影の準備に使う
const bakeOnly = (d, ms, u, say, g) => run("fix", d, { ...DEF, set: "", weld: 0.0001, clean: true, bits: 0, same: true, orient: false, inside: false, fill: false, smooth: false, simp: false, tex: "bake", ...u }, ms, say, [], g);
// 絵が細かいかけらに分かれているか(2D で見ても、どこがどこか分からない並び)
export function scattered(o) { const { d } = flatten(o); if (!d.UV) return true;
  // 左右対称にした形などで、2 か所の面が絵の同じ場所を使っているとき(片方に塗ると、もう片方にも出てしまう・片方しか貼れない)も、並べ直す
  { const G = 768, S = new Uint8Array(G * G), at = (u, v) => { const x = Math.floor((u - Math.floor(u)) * G), y = Math.floor((v - Math.floor(v)) * G); S[Math.min(G - 1, y) * G + Math.min(G - 1, x)] = 1; }; let A = 0, C = 0; for (let i = 0; i < d.I.length; i += 3) { const a = d.I[i] * 2, b = d.I[i + 1] * 2, c = d.I[i + 2] * 2, U = d.UV, ex = U[b] - U[a], ey = U[b + 1] - U[a + 1], fx = U[c] - U[a], fy = U[c + 1] - U[a + 1]; A += Math.abs(ex * fy - ey * fx) / 2; const n = Math.min(60, Math.ceil(Math.max(Math.hypot(ex, ey), Math.hypot(fx, fy)) * G)); for (let p = 0; p <= n; p++) for (let q = 0; q <= n - p; q++) at(U[a] + (ex * p + fx * q) / (n || 1), U[a + 1] + (ey * p + fy * q) / (n || 1)); } for (const v of S) C += v; if (A > (C / (G * G)) * 1.25) return true; } const n = d.P.length / 3, p = new Int32Array(n); for (let i = 0; i < n; i++) p[i] = i; const fd = (i) => { while (p[i] !== i) { p[i] = p[p[i]]; i = p[i]; } return i; }; for (let i = 0; i < d.I.length; i += 3) { p[fd(d.I[i])] = fd(d.I[i + 1]); p[fd(d.I[i + 1])] = fd(d.I[i + 2]); } let c = 0; for (let i = 0; i < n; i++) if (p[i] === i) c++; return c > 400; }
export async function rebake(o, u, say) { if (o.kind === "doll") { const B = bindFlat(o), ms = B.mats.map((m) => matOf(m)), r = await bakeOnly(B.d, ms, u, say, "proj"); await dollPut(o, B, r.g, newMats(r, B.mats, ms.map((q) => q.al))); info = null; return; } const { d, mats } = flatten(o), ms = mats.map((m) => matOf(m)), al = ms.map((q) => q.al), r = await bakeOnly(d, ms, u, say, "proj"); putMesh(o, r.g, oneMat(o, r, mats, al)); info = null; }
// 人物の UV だけを展開し直す。頂点属性・骨・表情用 morph・メッシュ階層は元の geometry から複製する。
export async function rebakeDollAtlas(o, u, say) {
  const { THREE } = h;
  for (const m of h.meshesOf(o)) if (m.visible && !m.isInstancedMesh && !m.geometry.attributes.uv) { const mats = [].concat(m.material); if (mats.some((q) => q?.map || q?.uniforms?.map?.value || q?.uniforms?.ccaPaintMap?.value)) throw new Error("UV がない部品に元の画像テクスチャがあります。元画像を正しく読み取れないため、変更せずに中止しました"); }
  const B = bindFlat(o);
  for (const q of B.ranges) { const I = q.mesh.geometry.index, count = I ? I.count : q.mesh.geometry.attributes.position.count, packed = q.groups.reduce((n, x) => n + x.count, 0); if (packed !== count) throw new Error("一部の部品に非表示・輪郭用の面が混在しています。部品を欠落させないため、UV の並べ直しを中止しました"); }
  const ms = B.mats.map((m) => matOf(m, 4096)), r = await run("dollAtlas", B.d, { ts: u.ts || 2048, pad: u.pad ?? 6 }, ms, say, [], "proj"), g = r.g;
  const faceOut = new Int32Array(B.d.I.length / 3).fill(-1); for (let f = 0; f < g.F.length; f++) faceOut[g.F[f]] = f;
  const copyAttr = (attr, ids) => { const C = attr.array?.constructor || attr.data?.array?.constructor || Float32Array, A = new C(ids.length * attr.itemSize); for (let i = 0; i < ids.length; i++) for (let c = 0; c < attr.itemSize; c++) A[i * attr.itemSize + c] = attr.getComponent(ids[i], c); return new THREE.BufferAttribute(A, attr.itemSize, attr.normalized); }, changes = [];
  for (const range of B.ranges) {
    const old = range.mesh.geometry, ids = [], uv = [], index = [], groups = [], cache = new Map();
    for (const gr of range.groups) {
      const start = index.length;
      for (let f = 0; f < gr.faceCount; f++) {
        const df = gr.faceStart + f, of = faceOut[df]; if (of < 0) throw new Error("UV の面対応を確認できませんでした");
        for (let c = 0; c < 3; c++) {
          const outV = g.I[of * 3 + c], globalV = g.V[outV], localV = globalV - range.base;
          if (localV < 0 || localV >= old.attributes.position.count) throw new Error("UV と元の頂点の対応が一致しません");
          const key = `${localV}:${outV}`; let v = cache.get(key); if (v === undefined) { v = ids.length; cache.set(key, v); ids.push(localV); uv.push(g.UV[outV * 2], g.UV[outV * 2 + 1]); } index.push(v);
        }
      }
      if (index.length > start) groups.push({ start, count: index.length - start, materialIndex: gr.materialIndex });
    }
    const geo = new THREE.BufferGeometry(); geo.name = old.name; geo.userData = { ...old.userData };
    for (const [name, attr] of Object.entries(old.attributes)) if (name !== "uv") geo.setAttribute(name, copyAttr(attr, ids));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    for (const [name, attrs] of Object.entries(old.morphAttributes || {})) geo.morphAttributes[name] = attrs.map((attr) => copyAttr(attr, ids));
    geo.morphTargetsRelative = old.morphTargetsRelative;
    geo.setIndex(index); for (const q of groups) geo.addGroup(q.start, q.count, q.materialIndex);
    geo.drawRange.start = 0; geo.drawRange.count = index.length; geo.computeBoundingBox(); geo.computeBoundingSphere();
    changes.push({ mesh: range.mesh, old, geo });
  }
  const tex = r.maps?.map ? texFrom(r.maps.map, r.size, r.size, true) : null;
  for (const { mesh, old, geo } of changes) { mesh.geometry = geo; old.dispose?.(); }
  if (tex) {
    for (const m of B.toon) { if (!m) continue; m.map = tex; m.needsUpdate = true; if (m.uniforms?.map) m.uniforms.map.value = tex; if (m.uniforms?.ccaPaintMap) m.uniforms.ccaPaintMap.value = tex; }
    for (const m of B.mats) if (m) { m.map = tex; m.needsUpdate = true; }
  }
  nprDoll(o, true, true); h.need(); info = null; return { charts: g.G.length, size: r.size };
}
function oneMat(o, r, mats, al) { o.mats = {}; if (o.matp?.tex) delete o.matp.tex; if (o.spec?.paint) { delete o.spec.paint; delete o.spec.paintImg; delete o.spec.paintSel; } return newMats(r, mats, al); }
// 焼き写した絵の材質を作る。透けない所・抜き・半透明は、同じ絵を使う別の材質にする
function newMats(r, mats, al) {
  const { THREE } = h, tx = {}, out = [], nm = new Set(); if (r.maps) { tx.map = texFrom(r.maps.map, r.size, r.size, true); if (r.maps.orm) tx.roughnessMap = tx.metalnessMap = texFrom(r.maps.orm, r.size, r.size, false); if (r.maps.nor) tx.normalMap = texFrom(r.maps.nor, r.size, r.size, false); }
  const many = r.g.G.some((g) => g[2]) && r.maps; if (!many) { for (const g of r.g.G) g[2] = 0; if (r.g.G.length > 1) r.g.G = [[0, r.g.I.length, 0]]; }
  for (const k of new Set(r.g.G.map((g) => g[2]))) {
    const q = many ? mats.filter((_, i) => (al[i] || 0) === k) : mats, L = q.length ? q : mats, b = L[0], u = b?.userData || {}, orm = !!r.maps?.orm, m = new THREE.MeshStandardMaterial({ ...tx, roughness: orm ? 1 : u.r0 ?? b?.roughness ?? 0.7, metalness: orm ? 1 : u.m0 ?? b?.metalness ?? 0 }), nm0 = b?.name || T("本体"); let n = nm0; for (let i = 2; nm.has(n); i++) n = `${nm0} ${i}`; nm.add(n); m.name = n; if (!r.maps && b?.color) m.color.copy(b.color);
    const sd = new Set(L.map((x) => (r.two.includes(mats.indexOf(x)) ? THREE.DoubleSide : x.side))); m.side = (r.built && !k) || !sd.size ? THREE.FrontSide : sd.size === 1 && !r.built ? [...sd][0] : THREE.DoubleSide; if (k === 1) m.alphaTest = 0.5; if (k === 2) { m.transparent = true; m.depthWrite = L.every((x) => x.depthWrite !== false); } out[k] = m;
  }
  return out;
}

// 点の色を、絵に焼いて持たせる(物はそのまま。VRM のアニメ塗りは点の色を使えないため)
export async function inkIn(d, mats, say) {
  const ms = mats.map((m) => matOf(m, 4096, true)), r = await bakeOnly(d, ms, { ts: ms.some((q) => q.map?.w > 2048) ? 4096 : 2048 }, say, "rig"), L = newMats(r, mats, ms.map((q) => q.al)), any = L.find(Boolean), g = r.g, M = new Uint16Array(g.I.length / 3); for (const [s, c, k] of g.G) M.fill(k, s / 3, (s + c) / 3);
  return { d: { P: g.P, N: g.N, UV: g.UV, C: null, I: g.I, M }, mats: Array.from(L, (m) => m || any) };
}

// ---------------------------------------------------------------- アニメ調(NPR)
export function nprSet(k, v) {
  const o = h.selObj(); if (!o) return; const P = (o.matp ||= {}), full = k === "on" || k === "set" || typeof v !== "number"; h.gesture();
  if (k === "on") P.npr = { ...NPR_DEF, ...(P.npr || {}), on: !!v }; else if (k === "set") { const s = NPR_SETS.find((x) => x[0] === v); if (s) P.npr = { ...NPR_DEF, ...s[2], set: v, on: true }; } else P.npr = { ...NPR_DEF, ...(P.npr || {}), [k]: v, set: "" };
  if (o.kind === "doll") applyNprTo(o, false, true); else h.applyMats(o); h.touch(); if (full) setTimeout(renderNpr); else { const s = h.box("nprp")?.querySelector('[data-k="np.set"]'); if (s) s.value = ""; }
}
export function nprAll() { const o = h.selObj(), p = o?.matp?.npr; if (!p) return; h.pushUndo(); for (const x of h.objs()) if (x !== o && x.kind !== "doll") { (x.matp ||= {}).npr = { ...p }; h.applyMats(x); } h.touch(); h.notify("シーンのほかの物にも同じ描き方を当てました", "info"); }
// 塗っている間(tex)は、塗った所がそのまま見えるように、絵のざらつきならしを止める
export function applyNprTo(o, tex, force) { if (o.kind === "doll") { nprDoll(o, !tex, force); return; } const p = o.matp?.npr; nprApply(o, h.meshesOf(o), tex && p?.on ? { ...p, tex: 0 } : p); }
export { nprOff };
// 人物(VRM など): 骨と表情はそのままで、描き方だけを替える。元のトゥーンの材質は覚えておき、切ると戻す
const DSTD = new WeakMap(), DHIDE = { m: null }, DON = new WeakSet();
const thin = (n) => /eye|brow|lash|iris|mouth|cheek|teeth|tongue|highlight|白目|目|眉|口|頬|ほお|舌|歯/i.test(n || "");
export function stdOf(x) {
  const { THREE } = h; if (!x || x.visible === false || x.isOutline) return (DHIDE.m ||= new THREE.MeshBasicMaterial({ visible: false })); if (x.isMeshBasicMaterial || x.isMeshStandardMaterial) return x;
  let m = DSTD.get(x); if (!m) DSTD.set(x, (m = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0 }))); const tx = (x.uniforms?.ccaPaintOn?.value && x.uniforms.ccaPaintMap?.value) || x.uniforms?.map?.value || x.map || null, c = x.litFactor || x.color;
  if (!!m.map !== !!tx || m.alphaTest !== (x.alphaTest || 0)) m.needsUpdate = true; m.map = tx; if (c?.isColor) m.color.copy(c); for (const k of ["name", "side", "transparent", "opacity", "alphaTest", "depthWrite", "depthTest", "vertexColors", "polygonOffset", "polygonOffsetFactor", "polygonOffsetUnits"]) if (x[k] !== undefined) m[k] = x[k]; m.userData.nprOf = x; return m;
}
// 部品に分かれていない人物(オートリグで作った物など)か
const oneBody = (o) => h.meshesOf(o).filter((m) => m.isSkinnedMesh).length <= 2;
export function nprDoll(o, show = true, force = false) {
  const p = o.matp?.npr, on = show && !!p?.on, ms = h.meshesOf(o); if (!on && !DON.has(o)) return;
  if (!on) { nprOff(o, ms); for (const m of ms) { const q = m.userData.nprSw; if (q && m.material === q.to) m.material = q.from; delete m.userData.nprSw; delete m.userData.nprNoLine; } DON.delete(o); h.need(); return; }
  let ch = force || !DON.has(o); for (const m of ms) { const q = m.userData.nprSw; if (q && m.material === q.to) continue; const from = m.material, to = Array.isArray(from) ? from.map(stdOf) : stdOf(from); Object.defineProperty(m.userData, "nprSw", { value: { from, to }, configurable: true, enumerable: false, writable: true }); m.material = to; const b = [].concat(from).find((x) => x && !x.isOutline); m.userData.nprNoLine = !b || !!b.transparent || thin(b.name) || thin(m.name) || (!oneBody(o) && /hair|髪/i.test(b.name + m.name)); /* 板でできた髪の束は、線が途中で切れて見えるので描かない */ ch = true; }
  if (!ch) return; DON.add(o); nprApply(o, ms.filter((m) => !m.isInstancedMesh && m.visible), { ...p, blur: oneBody(o) ? p.blur ?? NPR_DEF.blur : 0, ball: 0 });
}
export function renderNpr() {
  const box = h?.box("nprp"); if (!box) return; const { esc, rg, ck, fl, sel, col } = h, o = h.selObj();
  if (!o) { h.setBox(box, `<div class="note">${esc(T("物を選ぶと、アニメのような陰影と線で描けます。でこぼこのある 3D でも、きれいに見えます。"))}</div>`); return; }
  const p = { ...NPR_DEF, ...(o.matp?.npr || { on: false }) };
  let s = ck("np.on", T("アニメ調で描く(NPR)"), !!p.on, T("形はそのままで、描き方だけを変えます。切ると元に戻ります")) + fl(T("ひな形"), sel("np.set", [["", T("自分で設定")], ...NPR_SETS.map(([k, n]) => [k, T(n)])], p.on ? p.set ?? "anime" : ""));
  if (p.on) s += `<h5>${esc(T("陰影"))}</h5>${o.kind === "doll" && !oneBody(o) ? "" : rg("np.blur", T("陰影のでこぼこをかくす(ならす幅)"), 0, 6, 0.1, p.blur, T("形は変えずに、陰影だけをなめらかにします"))}${rg("np.steps", T("陰影の段の数"), 1, 5, 1, p.steps)}${rg("np.pos", T("陰の広さ"), 0, 100, 1, p.pos)}${p.steps > 2 ? rg("np.gap", T("段の間かく"), 2, 50, 1, p.gap) : ""}${rg("np.soft", T("境目のぼかし"), 0, 100, 1, p.soft)}${fl(T("陰の色"), col("np.shade", p.shade))}${rg("np.shadeA", T("陰の濃さ"), 0, 100, 1, p.shadeA)}
    ${o.kind === "doll" ? "" : rg("np.ball", T("頭の陰影を丸くする"), 0, 100, 1, p.ball, T("顔のでこぼこが陰影に出ないように、頭の部分だけ丸い玉のような陰影にします"))}${o.kind !== "doll" && p.ball > 0 ? rg("np.ballTop", T("頭の高さ(上から何 %)"), 3, 100, 1, p.ballTop) : ""}
    ${ck("np.flat", T("まわりの光を平らにする"), p.flat)}${ck("np.shadow", T("ほかの物の影・自分の影を受ける"), p.shadow)}${ck("np.nmap", T("元の凹凸の絵(法線マップ)も使う"), p.nmap)}
    <h5>${esc(T("色"))}</h5>${fl(T("塗り"), sel("np.fill", [["map", T("絵の色")], ["gray", T("白黒")], ["white", T("白")]], p.fill))}${rg("np.tex", T("絵のざらつきをならす"), 0, 8, 1, p.tex)}${rg("np.cols", T("明るさの段の数(0 = 減らさない)"), 0, 16, 1, p.cols)}${rg("np.light", T("明るさ"), 20, 250, 1, p.light)}${rg("np.sat", T("あざやかさ"), 0, 250, 1, p.sat)}
    ${fl(T("陰の模様"), sel("np.tone", [["none", T("なし")], ["dot", T("網点")], ["line", T("ななめ線")]], p.tone))}${p.tone !== "none" ? rg("np.tonePx", T("模様の大きさ(画素)"), 2, 40, 1, p.tonePx) : ""}
    <h5>${esc(T("線"))}</h5>${ck("np.line", T("輪郭線を描く"), p.line)}${p.line ? rg("np.lineW", T("線の太さ"), 0.1, 12, 0.1, p.lineW) + fl(T("太さの単位"), sel("np.lineU", [["mm", T("実物の大きさ(mm)")], ["px", T("画面の画素")]], p.lineU)) + rg("np.lineIn", T("中の線の出やすさ"), 0, 100, 1, p.lineIn, T("下げると、でこぼこの所に出る余分な線が減ります")) + fl(T("線の色"), sel("np.lineC", [["tex", T("絵の色を濃くした色")], ["col", T("決めた色")]], p.lineC)) + (p.lineC === "col" ? fl(T("決めた色"), col("np.lineCol", p.lineCol)) : "") : ""}
    <h5>${esc(T("光"))}</h5>${rg("np.spec", T("つや"), 0, 200, 1, p.spec)}${p.spec > 0 ? rg("np.specS", T("つやの大きさ"), 1, 100, 1, p.specS) + fl(T("つやの色"), col("np.specC", p.specC)) : ""}${rg("np.rim", T("ふちの光"), 0, 200, 1, p.rim)}${p.rim > 0 ? rg("np.rimW", T("ふちの光の幅"), 1, 100, 1, p.rimW) + fl(T("ふちの光の色"), col("np.rimC", p.rimC)) : ""}
    <div class="row"><button data-c="npall" title="${esc(T("人物をのぞく、シーンのすべての物に同じ描き方を当てます"))}">${esc(T("ほかの物にも当てる"))}</button></div>`;
  h.setBox(box, s);
}
export const CSS_FIX = `#cca-3d .fxs{border:1px solid var(--border,#3a414d);border-radius:6px;padding:4px 8px;margin:4px 0}#cca-3d .fxh{display:flex;align-items:center;justify-content:space-between;gap:6px;min-height:28px}#cca-3d .fxh .ck,#cca-3d .fxh b{flex:1;font-weight:600;font-size:12px}#cca-3d .fxh button{min-width:30px}#cca-3d .fxb{padding:4px 0 6px;border-top:1px dashed var(--border,#3a414d);margin-top:4px}#cca-3d .fxp{display:flex;align-items:center;gap:8px;font-size:12px}#cca-3d .fxp progress{flex:1}`;

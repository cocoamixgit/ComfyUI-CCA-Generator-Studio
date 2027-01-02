// 3D 編集: テクスチャの作業画面。人物の絵(肌・髪・服・目など)を、3D と 2Dの両方の画面で塗る。
//  道具・色・レイヤー・補正・出し入れを、この 1 画面にまとめている(別の窓や画像編集へは飛ばない)
import { T } from "./cca_i18n.js";
import { curBrush, brushOf, newStroke, strokeDab, strokeTo, finishStroke, texMul, setupBrushPanel, bumpBrushSize, BRUSH_CSS } from "./cca_brush.js";
import { adjPanelHtml, bindAdjPanel, adjPanelCss, adjStats, adjOn } from "./cca_adjust.js";
import { SHAPES, shapePath, outlineCanvas } from "./cca_shapes.js";
import { textSectionsHtml, applyTextField, setTextField, textLayout, drawTextAt, sectionCss, isTextField, isField, TEXT_DEFAULTS } from "./cca_text.js";
import { fontApi } from "./cca_videoedit.js";
import { buildFaces, facePoints, faceNormals, projectPts, depthMap, depthFar, facing, scatter, eachTexel, gather, sampleTo, islands, seams, blur5, selEdges } from "./cca_3d_texgeo.js";
import { LABS, colorName, faceMap, labRGB, placeName } from "./cca_3d_texpart.js";
import { partHair, partLab, run } from "./cca_3d_fix.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const RF = { willReadFrequently: true };
const mkCv = (w, h) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); c.getContext("2d", RF); return c; };
const rgbOf = (c) => { const n = parseInt(String(c || "#000000").slice(1), 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const hexOf = (r, g, b) => "#" + [r, g, b].map((q) => Math.round(clamp(q, 0, 255)).toString(16).padStart(2, "0")).join("");
const TILE = 128, HIST_MAX = 420e6;

// ---------------------------------------------------------------- 設定
const LS = "cca_generator.3dtex";
const DEF = {
  tool: "brush", win: {}, col: "#e0607a", col2: "#ffffff", recent: [], pal: null, sizeBy: "scr",
  sym: false, through: false, soft: true, auto: true, multi: false, uvLine: false, hideBase: false,
  ers: { size: 30, hard: 80, op: 100, same: false },
  rt: { mode: "blur", size: 50, str: 50, hard: 20, all: true },
  stp: { size: 60, hard: 60, op: 100, sc: 100, rot: 0, flip: false, keep: true, all: true },
  fill: { range: "near", tol: 24, grow: 1, op: 100, kind: "color", pat: "dots", pitch: 40, gap: 50, ang: 0, by: "uv", seam: true },
  grad: { type: "line", to: "col2", op: 100, thr: true },
  shp: { kind: "rect", fill: true, line: false, lw: 4, round: 25, pts: 5, op: 100, fea: 0 },
  sel: { kind: "rect", op: "new", tol: 24, contig: true, size: 40, grow: 4, fea: 4 },
  img: { op: 100 }, txt: null, newL: true, partFine: 0.5, partMap: false, partDim: true, partGo: false, bg: "",
};
const O = (() => { let v = {}; try { v = JSON.parse(localStorage.getItem(LS) || "{}") || {}; } catch { } const o = { ...DEF, ...v }; for (const k of ["ers", "rt", "stp", "fill", "grad", "shp", "sel", "img"]) o[k] = { ...DEF[k], ...(v[k] || {}) }; return o; })();
let saveT = 0; const saveO = () => { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(LS, JSON.stringify(O)); } catch { } }, 300); };

const I = (d, extra = "") => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${extra}>${d}</svg>`;
const TOOLS = [
  ["brush", "ブラシ", "B", '<path d="M4 20c3.200 0 5.500-1 5.500-4a2.700 2.700 0 0 0-5.400 0c0 2-.8 3-2 3 .4.7 1 1 1.900 1z"/><path d="M8.500 13.500 19 3.800a1.450 1.450 0 0 1 2 2L11.300 16.300"/>', "選んだレイヤーに塗ります。Shift+クリックで、前の点からまっすぐ結びます"],
  ["erase", "消しゴム", "E", '<path d="M8 20h12"/><path d="M4.500 14.500 14 5a2 2 0 0 1 2.800 0l3.200 3.200a2 2 0 0 1 0 2.800L11 20H8l-3.500-3.500a1.400 1.400 0 0 1 0-2z"/><path d="m9.500 9.500 6 6"/>', "選んだレイヤーに塗った所を消します(元の絵は消えません)"],
  ["retouch", "なでる", "R", '<path d="M9 11.500V5a1.700 1.700 0 0 1 3.400 0v5.200l4.700 1c1.200.3 2 1.300 2 2.500 0 3.600-1.600 7.300-6 7.300-3 0-4.600-1.700-5.700-4L5.300 14c-.5-1.100.8-2.200 1.900-1.300L9 14.200"/>', "なぞった所をぼかす・こする・ずらす・明るさや鮮やかさを変えます"],
  ["stamp", "スタンプ", "S", '<path d="M5 20.500h14"/><path d="M6 16.500h12v-2a2 2 0 0 0-2-2h-2c-.6 0-1-.5-.8-1.100l.8-2.700a3 3 0 1 0-4 0l.8 2.700c.2.600-.2 1.100-.8 1.100H8a2 2 0 0 0-2 2z"/>', "絵のほかの場所を写し取って塗ります。Alt+クリックで写す元を決めます(3D で取って 2D に塗ることも、その逆もできます)"],
  ["fill", "塗りつぶし", "G", '<path d="m11.500 3.500 8 8-6.600 6.600a2 2 0 0 1-2.800 0l-5.200-5.200a2 2 0 0 1 0-2.800z"/><path d="M4.500 12.500h14"/><path d="M21 15.500s-1.700 2.100-1.700 3.300a1.700 1.700 0 0 0 3.400 0c0-1.200-1.700-3.300-1.700-3.300z"/>', "押した所から、色や模様で塗りつぶします"],
  ["grad", "グラデーション", "D", '<rect x="4" y="4" width="16" height="16" rx="1.500"/><path d="M4 8h16M4 11h16M4 13.200h16M4 15h16M4 16.500h16M4 17.800h16"/>', "ドラッグした向きに、色をなめらかに変えて塗ります"],
  ["shape", "図形", "U", '<rect x="3.500" y="3.500" width="10" height="10" rx="1"/><circle cx="15.500" cy="15.500" r="5.500"/>', "ドラッグした大きさで図形を描きます(Shift で縦横を同じに)"],
  ["text", "文字", "T", '<path d="M5 7V4.500h14V7"/><path d="M12 4.500v15"/><path d="M9 19.500h6"/>', "押した所に文字を置き、動かして貼り付けます"],
  ["image", "画像", "I", '<rect x="3.500" y="5" width="17" height="14" rx="1.500"/><path d="m4 16.500 4.500-4.500 4 4 2.500-2.500 5 4.500"/><circle cx="15.500" cy="9.500" r="1.300"/>', "画像を読み込んで、動かして貼り付けます(画面へのドラッグ・Ctrl+V でも入ります)"],
  ["sel", "選択", "M", '<rect x="4" y="4" width="16" height="16" rx="1" stroke-dasharray="3 2.600"/>', "選んだ範囲の中だけに塗れるようにします"],
  ["move", "移動・変形", "V", '<path d="M12 3v18M3 12h18"/><path d="m9.500 5.500 2.500-2.500 2.500 2.500M9.500 18.500l2.500 2.500 2.500-2.500M5.500 9.500 3 12l2.500 2.500M18.500 9.500 21 12l-2.500 2.500"/>', "選んだレイヤーの絵を動かす・大きさ・回転・ゆがみを変えます"],
  ["pick", "スポイト", "P", '<path d="m13 6.500 4.500 4.500"/><path d="m11.500 8 4.500 4.500L8.500 20H4v-4.500z"/><path d="m15 5 1.800-1.800a2.100 2.100 0 0 1 3 0l1 1a2.100 2.100 0 0 1 0 3L19 9"/>', "絵から色を取ります(ほかの道具のときも、Ctrl+クリックで取れます)"],
  ["view", "視点", "H", '<path d="M12.500 4.500a7.500 7.500 0 1 1-7.200 5.500"/><path d="M4.500 4.500V10H10"/>', "ドラッグで視点を回します(ほかの道具のときも、人物の外側のドラッグ・Alt+ドラッグ・中ボタンで回せます)"],
];
const TOOL = new Map(TOOLS.map((t) => [t[0], t]));
const RT_MODES = [["blur", "ぼかす"], ["smudge", "こする(指先)"], ["push", "押してずらす"], ["sharp", "くっきり"], ["dark", "暗くする"], ["light", "明るくする"], ["satup", "鮮やかに"], ["satdn", "くすませる"]];

let H = null, THREE = null, D = null, g = null, ui = null; // cca_3d.js から受け取る道具
const S = { on: false, o: null, C: null, cs: new Map(), hist: [], hp: 0, own: new Set(), field: "d", uz: 0, ux: 0, uy: 0, drag: null, place: null, clone: null, hover: null, last: {}, pd: [], ud: [], uAll: true, uk: "" };
const q = (s) => ui.querySelector(s);
const notify = (m, k = "info") => H.notify(m, k);

// ---------------------------------------------------------------- 塗る絵(材質 1 つぶん)
function getCtx(name) {
  let C = S.cs.get(name); if (C) return C;
  const mt = H.texMats(S.o).get(name); if (!mt) return null;
  const tx = D.paintTex(THREE, mt); if (!tx) return null;
  const cv = tx.userData.cv, W = cv.width, h = cv.height, comp = mkCv(W, h), TW = Math.ceil(W / TILE), TH = Math.ceil(h / TILE), TI = new Uint16Array(W * h);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < W; x++, i++) TI[i] = ((y / TILE) | 0) * TW + ((x / TILE) | 0);
  tx.userData.live = true; tx.userData.sig = null;
  S.o.node.traverse((m) => { if (!m.isMesh) return; for (const m2 of [].concat(m.userData?.toon || [], m.material)) if (m2 && m2.name === name && m2.uniforms?.ccaPaintMap) { m2.uniforms.ccaPaintMap.value = tx; m2.uniforms.ccaPaintOn.value = 1; m2.uniformsNeedUpdate = true; } });
  const L = D.paintClone(D.paintLayers(S.o.spec.paint?.[name])), n = L.length;
  C = { name, mt, tx, W, h, comp, TW, TH, TI, ovl: !!tx.userData.ovl, flip: tx.flipY !== false, t: { userData: { cv: comp, ovl: !!tx.userData.ovl, orig: tx.userData.orig } }, L, pa: [Math.max(0, n - 1)], sel: null, flat: null, geo: null };
  S.cs.set(name, C); composeAll(C); return C;
}
const spec = () => S.o.spec;
function compose(C, rects) {
  for (const r of rects) if (!D.paintCompose(C.t, C.L, spec().paintImg, spec().paintSel, r)) C.wait = true;
  C.flat = null; for (const r of rects) show(C, r);
}
function composeAll(C) { C.wait = false; compose(C, [[0, 0, C.W, C.h]]); C.tx.needsUpdate = true; }
// 重ねた結果を、人物に貼ってある絵へ写す(選択範囲の点線は、見せるだけなのでここで足す)
function show(C, [x0, y0, x1, y1]) {
  const x = C.tx.userData.cv.getContext("2d", RF), w = x1 - x0, h = y1 - y0; if (w <= 0 || h <= 0) return;
  x.clearRect(x0, y0, w, h); x.drawImage(C.comp, x0, y0, w, h, x0, y0, w, h); if (C.ants) x.drawImage(C.ants, x0, y0, w, h, x0, y0, w, h);
  H.paintMark(C.tx, x0, y0, x1, y1); S.pd.push([C, x0, y0, x1, y1]); H.needPaint(dirtyBox); halfOf(C.comp, [x0, y0, x1, y1]); uvSoon(C, [x0, y0, x1, y1]);
}
// 塗って変わった絵の範囲が、3D の画面のどこに出ているか(px)。求められない・広すぎるときは null(全体を描き直す)
function dirtyBox() {
  const L = S.pd; S.pd = []; const V = S.view, C = S.C; if (!S.on || !L.length || !V || V.key !== viewKey().key || V.p !== S.posed || L.some((r) => r[0] !== C)) return null;
  let a0 = 1e9, b0 = 1e9, a1 = -1e9, b1 = -1e9; for (const r of L) { a0 = Math.min(a0, r[1]); b0 = Math.min(b0, r[2]); a1 = Math.max(a1, r[3]); b1 = Math.max(b1, r[4]); } if ((a1 - a0) * (b1 - b0) > C.W * C.h * 0.5) return null;
  const v = viewOf(C), F = geoOf(C).F, U = F.U, W = C.W, h = C.h, m = 3; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (let t = 0; t < F.nt; t++) {
    const a = F.T[t * 3], b = F.T[t * 3 + 1], c = F.T[t * 3 + 2]; let p = Math.min(U[a * 2], U[b * 2], U[c * 2]), q = Math.max(U[a * 2], U[b * 2], U[c * 2]), i = Math.min(U[a * 2 + 1], U[b * 2 + 1], U[c * 2 + 1]), j = Math.max(U[a * 2 + 1], U[b * 2 + 1], U[c * 2 + 1]);
    if (p < 0 || q > W) { const s = Math.floor(p / W) * W; p -= s; q -= s; if (q > W) { p = 0; q = W; } } if (i < 0 || j > h) { const s = Math.floor(i / h) * h; i -= s; j -= s; if (j > h) { i = 0; j = h; } }
    if (p > a1 + m || q < a0 - m || i > b1 + m || j < b0 - m || !L.some((r) => p <= r[3] + m && q >= r[1] - m && i <= r[4] + m && j >= r[2] - m)) continue;
    for (const k of [a, b, c]) { const X = v.X[k], Y = v.Y[k]; if (X !== X) return null; if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y; }
  }
  const e = 8; x0 = Math.max(0, Math.floor(x0 / V.k) - e); y0 = Math.max(0, Math.floor(y0 / V.k) - e); x1 = Math.min(g.vw, Math.ceil(x1 / V.k) + e); y1 = Math.min(g.vh, Math.ceil(y1 / V.k) + e);
  if (x1 <= x0 || y1 <= y0) return [0, 0, 1, 1]; return (x1 - x0) * (y1 - y0) > g.vw * g.vh * 0.7 ? null : [x0, y0, x1, y1];
}
// 縮めて見せるときの、半分ずつ小さくした絵。変わった所だけを作り直す
function halfOf(cv, r = null) {
  const L = cv.__half; if (!L) { if (r) return null; const A = []; let a = cv; while (Math.max(a.width, a.height) > 256) { const b = mkCv(Math.ceil(a.width / 2), Math.ceil(a.height / 2)); A.push(b); a = b; } cv.__half = A; r = [0, 0, cv.width, cv.height]; }
  if (r) { let a = cv, [x0, y0, x1, y1] = r; for (const b of cv.__half) { x0 = Math.max(0, Math.floor(x0 / 2)); y0 = Math.max(0, Math.floor(y0 / 2)); x1 = Math.min(b.width, Math.ceil(x1 / 2)); y1 = Math.min(b.height, Math.ceil(y1 / 2)); if (x1 <= x0 || y1 <= y0) break; const x = b.getContext("2d", RF); x.globalCompositeOperation = "source-over"; x.clearRect(x0, y0, x1 - x0, y1 - y0); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = "low"; x.drawImage(a, x0 * 2, y0 * 2, (x1 - x0) * 2, (y1 - y0) * 2, x0, y0, x1 - x0, y1 - y0); a = b; } }
  return cv.__half;
}
// z 倍で見せるときに、ちょうどよい大きさの絵を選んで描く
function drawHalf(x, cv, z, sx, sy, sw, sh, dx, dy, dw, dh) { let k = 1, a = cv; if (z <= 0.5) for (const b of halfOf(cv)) { if (z * k > 0.5) break; a = b; k *= 2; } x.drawImage(a, sx / k, sy / k, sw / k, sh / k, dx, dy, dw, dh); }
const showAll = (C) => show(C, [0, 0, C.W, C.h]);
// 元の絵+塗り(見えている色)
function flat(C) {
  if (C.flat) return C.flat; const c = mkCv(C.W, C.h), x = c.getContext("2d", RF); if (C.ovl && C.t.userData.orig?.image) { x.imageSmoothingQuality = "high"; x.drawImage(baseCv(C), 0, 0); } x.drawImage(C.comp, 0, 0);
  C.flatCv = c; return (C.flat = x.getImageData(0, 0, C.W, C.h).data);
}
function baseCv(C) { const im = C.t.userData.orig?.image; if (!im) return null; if (C.base?.__of !== im) { C.base = mkCv(C.W, C.h); C.base.__of = im; const x = C.base.getContext("2d", RF); x.imageSmoothingQuality = "high"; x.drawImage(im, 0, 0, C.W, C.h); } return C.base; }

// ---------------------------------------------------------------- 履歴(タイル単位で、変わった所だけを覚える)
const layStr = (C) => JSON.stringify(C.L);
function begin(C, label) { return { C: C.name, label, L0: layStr(C), pa0: [...C.pa], s0: C.sel, P: [], f0: S.field }; }
function commit(it, C) {
  it.L1 = layStr(C); it.pa1 = [...C.pa]; it.s1 = C.sel; it.f1 = S.field;
  if (it.L0 === it.L1 && !it.P.length) { renderTop(); return false; } // 選択だけの変更は、「元に戻す」の回数に入れない
  if (!S.pushed) { S.pushed = true; H.pushUndo(); }
  S.hist.splice(S.hp); S.hist.push(it); it.sz = it.P.reduce((a, p) => a + p.a.length * 2, 0) + it.L0.length;
  let tot = S.hist.reduce((a, x) => a + x.sz, 0); while (S.hist.length > 1 && (tot > HIST_MAX || S.hist.length > 300)) tot -= S.hist.shift().sz;
  S.hp = S.hist.length; writeSpec(C); renderHist(); renderTop(); encodeSoon(); return true;
}
function stepHist(dir) {
  cancelPlace(); if (S.drag) return; const it = S.hist[dir < 0 ? S.hp - 1 : S.hp]; if (!it) return; S.hp += dir;
  const C = getCtx(it.C); if (!C) return; if (S.C !== C) setCtx(it.C, true);
  const tiles = new Uint8Array(C.TW * C.TH), seen = new Set();
  for (const p of it.P) { const x0 = (p.t % C.TW) * TILE, y0 = Math.floor(p.t / C.TW) * TILE, cv = D.paintImg(p.k, "@"); if (!cv) continue; cv.getContext("2d", RF).putImageData(new ImageData(dir < 0 ? p.a : p.b, p.w), x0, y0); tiles[p.t] = 1; seen.add(p.k); }
  S.work = null; for (const k of seen) D.paintImgTouch(k);
  const same = it.L0 === it.L1; C.L = JSON.parse(dir < 0 ? it.L0 : it.L1); if (!same) { C.pa = [...(dir < 0 ? it.pa0 : it.pa1)]; S.field = (dir < 0 ? it.f0 : it.f1) || "d"; }
  if (it.s0 !== it.s1) { const s = dir < 0 ? it.s0 : it.s1; if (s !== C.sel) setSel(C, s, true); } // 今の選択と、選んでいるレイヤーは、そのままにする
  if (same) { if (it.P.length) compose(C, rectsOf(C, tiles)); } else composeAll(C);
  writeSpec(C); renderRight(); renderTop(); drawOver(); encodeSoon();
  if (dir < 0 ? it.link : S.hist[S.hp]?.link) stepHist(dir); // 1 回の線で何枚もの絵に塗ったときは、まとめて戻す
}
// 塗った結果を人物の設定に入れる(保存・3D 編集の「元に戻す」に残る)
function writeSpec(C) {
  const sp = spec(), P = { ...(sp.paint || {}) }; if (C.L.length) P[C.name] = { L: D.paintClone(C.L) }; else delete P[C.name];
  if (Object.keys(P).length) sp.paint = P; else delete sp.paint;
  const used = new Set(), walk = (d) => { if (d[0] === "I") used.add(d[1]); else if (d[0] === "M") walk(d[2]); else if (d[0] === "A") walk(d[1]); }, each = (L) => { for (const l of L || []) { if (l.mk) used.add(l.mk); if (l.k === "F") each(l.L); else for (const d of l.d || []) walk(d); } };
  for (const v of Object.values(P)) each(D.paintLayers(v)); const im = {}; for (const k of used) im[k] = "@"; if (used.size) sp.paintImg = im; else delete sp.paintImg;
  H.touch();
}
let encT = 0;
function encodeSoon() { clearTimeout(encT); encT = setTimeout(async () => { if (S.drag) { encodeSoon(); return; } for (const k of Object.keys(S.o?.spec?.paintImg || {})) if (!S.drag) await D.paintEncode(k); }, 2500); }

// ---------------------------------------------------------------- レイヤーへの書き込み
const curL = (C) => D.paintAt(C.L, C.pa);
const cont = (C, pa = C.pa) => (pa.length > 1 ? C.L[pa[0]].L : C.L);
function countL(L) { let n = 0; for (const l of L) { n++; if (l.k === "F") n += countL(l.L || []); } return n; }
const newLayer = (C, n) => D.paintNewLayer(n || T("レイヤー {0}", countL(C.L) + 1));
// 選んでいるレイヤーの上に足して、それを選ぶ
function insertL(C, item) {
  const l = curL(C); if (!l) { C.L.push(item); C.pa = [C.L.length - 1]; return; }
  if (l.k === "F" && l.open !== false && item.k !== "F") { (l.L ||= []).push(item); C.pa = [C.pa[0], l.L.length - 1]; return; }
  if (item.k === "F") { const i = C.pa[0]; C.L.splice(i + 1, 0, item); C.pa = [i + 1]; return; }
  const i = C.pa[C.pa.length - 1]; cont(C).splice(i + 1, 0, item); C.pa = [...C.pa.slice(0, -1), i + 1];
}
function targetL(C, fresh) {
  let l = curL(C); if (S.field === "m" && l?.mk && !fresh) { if (l.lk) { notify(T("ロックしたレイヤーには塗れません"), "warn"); return null; } return l; }
  S.field = "d"; if (fresh || !l || l.k) { const n = newLayer(C, typeof fresh === "string" ? fresh : ""); insertL(C, n); return n; }
  if (l.lk) { notify(T("ロックしたレイヤーには塗れません"), "warn"); return null; }
  if (!l.v) { notify(T("隠しているレイヤーには塗れません。👁 を押して出してください"), "warn"); return null; }
  return l;
}
const isFull = (l) => l.d?.length === 1 && l.d[0][0] === "I" && l.d[0][2] === 0.5 && l.d[0][3] === 0.5 && l.d[0][4] === 1 && l.d[0][5] === 1 && !(l.t || []).some((x, i) => x !== [0, 0, 1, 0][i]) && !(l.fl || []).some(Boolean) && !(l.w || []).some((z) => z[0] || z[1]);
// このレイヤーの絵を、1 枚の書き込める絵にする(前の作業までの絵は、元に戻すために残す)
function keyFor(C, l, field) {
  if (field === "m") { const im = D.paintImg(l.mk, "@"); if (S.own.has(l.mk) && im) return l.mk; const cv = mkCv(C.W, C.h); if (im) cv.getContext("2d", RF).drawImage(im, 0, 0, C.W, C.h); else { const x = cv.getContext("2d", RF); x.fillStyle = "#fff"; x.fillRect(0, 0, C.W, C.h); } const k = D.paintKey(); D.paintImgPut(k, cv); S.own.add(k); l.mk = k; return k; }
  if (isFull(l) && S.own.has(l.d[0][1])) { const im = D.paintImg(l.d[0][1], "@"); if (im && im.width === C.W && im.height === C.h) return l.d[0][1]; }
  const cv = mkCv(C.W, C.h); if (l.d?.length) cv.getContext("2d", RF).drawImage(D.paintFlatten(null, C.W, C.h, [{ ...l, v: 1, o: 1, c: 0, m: "", f: null, adj: null, mk: null }], spec().paintImg, true, spec().paintSel), 0, 0);
  const k = D.paintKey(); D.paintImgPut(k, cv); S.own.add(k); l.d = [["I", k, 0.5, 0.5, 1, 1]]; l.t = [0, 0, 1, 0]; delete l.w; delete l.wb; delete l.fl; return k;
}
function work(C, k) { if (S.work?.k !== k) { const cv = D.paintImg(k, "@"); S.work = { k, cv, x: cv.getContext("2d", RF), img: cv.getContext("2d", RF).getImageData(0, 0, C.W, C.h) }; } return S.work; }
let covBuf = null;
function covOf(n) { if (!covBuf || covBuf.length < n) covBuf = new Float32Array(n); return covBuf; }
function opStart(C, label, { fresh = null } = {}) {
  const it = begin(C, label), l = targetL(C, fresh); if (!l) return null;
  const k = keyFor(C, l, S.field), wk = work(C, k), n = C.TW * C.TH;
  return { C, it, l, k, wk, A: wk.img.data, B: new Uint8ClampedArray(wk.img.data), cov: covOf(C.W * C.h), tiles: new Uint8Array(n), all: new Uint8Array(n), lock: S.field === "d" && !!l.a, sel: C.sel?.a || null, mask: S.field === "m", made: it.L0 !== layStr(C) };
}
// 1 画素に色を重ねる(m = 濃さ 0〜1)。同じ所を何度通っても、いちばん濃い所の濃さになる
function over(E, i, r, gr, b, m) {
  if (E.sel) m *= E.sel[i] / 255; if (m <= E.cov[i]) return; E.cov[i] = m; const A = E.A, B = E.B, k = i * 4, ba = B[k + 3] / 255; E.tiles[E.C.TI[i]] = 1;
  if (E.lock) { if (!ba) return; A[k] = B[k] + (r - B[k]) * m; A[k + 1] = B[k + 1] + (gr - B[k + 1]) * m; A[k + 2] = B[k + 2] + (b - B[k + 2]) * m; A[k + 3] = B[k + 3]; return; }
  const z = ba * (1 - m), na = m + z; A[k] = (r * m + B[k] * z) / na; A[k + 1] = (gr * m + B[k + 1] * z) / na; A[k + 2] = (b * m + B[k + 2] * z) / na; A[k + 3] = na * 255;
}
function wipe(E, i, m) { if (E.sel) m *= E.sel[i] / 255; const k = i * 4, a = E.B[k + 3]; if (!a || m <= E.cov[i]) return; E.cov[i] = m; E.tiles[E.C.TI[i]] = 1; E.A[k + 3] = a * (1 - m); E.A[k] = E.B[k]; E.A[k + 1] = E.B[k + 1]; E.A[k + 2] = E.B[k + 2]; }
// 元の色から、別の色(透け具合を掛けた値)へ m だけ近づける
function mixTo(E, i, r, gr, b, a, m) {
  if (E.sel) m *= E.sel[i] / 255; if (m <= 0) return; const A = E.A, B = E.B, k = i * 4, ba = B[k + 3] / 255, z = ba * (1 - m), na = z + a * m; E.tiles[E.C.TI[i]] = 1; if (m > E.cov[i]) E.cov[i] = m;
  if (na < 1e-4) { if (!E.lock) A[k + 3] = 0; return; } A[k] = (B[k] * z + r * m) / na; A[k + 1] = (B[k + 1] * z + gr * m) / na; A[k + 2] = (B[k + 2] * z + b * m) / na; A[k + 3] = E.lock ? B[k + 3] : na * 255;
}
// 変わったタイルを、なるべく大きな四角にまとめる
function rectsOf(C, tiles) {
  const out = [], u = tiles.slice(), { TW, TH, W, h } = C;
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) { if (!u[y * TW + x]) continue; let x1 = x; while (x1 + 1 < TW && u[y * TW + x1 + 1]) x1++; let y1 = y; for (; y1 + 1 < TH; y1++) { let ok = true; for (let z = x; z <= x1; z++) if (!u[(y1 + 1) * TW + z]) { ok = false; break; } if (!ok) break; } for (let b = y; b <= y1; b++) for (let z = x; z <= x1; z++) u[b * TW + z] = 0; out.push([x * TILE, y * TILE, Math.min(W, (x1 + 1) * TILE), Math.min(h, (y1 + 1) * TILE)]); }
  return out;
}
function opFlush(E) {
  let any = false; for (let i = 0; i < E.tiles.length; i++) if (E.tiles[i]) { any = true; E.all[i] = 1; } if (!any) return;
  const R = rectsOf(E.C, E.tiles); for (const [x0, y0, x1, y1] of R) E.wk.x.putImageData(E.wk.img, 0, 0, x0, y0, x1 - x0, y1 - y0);
  E.tiles.fill(0); D.paintImgTouch(E.k); compose(E.C, R);
}
const tileEach = (C, tiles, fn) => { for (let t = 0; t < tiles.length; t++) if (tiles[t]) { const x0 = (t % C.TW) * TILE, y0 = Math.floor(t / C.TW) * TILE; fn(t, x0, y0, Math.min(TILE, C.W - x0), Math.min(TILE, C.h - y0)); } };
// 途中の絵を、始める前に戻す(動かしながら貼るとき)
function opReset(E) { tileEach(E.C, E.all, (t, x0, y0, w, h) => { for (let y = y0; y < y0 + h; y++) { const a = (y * E.C.W + x0) * 4; E.A.set(E.B.subarray(a, a + w * 4), a); E.cov.fill(0, y * E.C.W + x0, y * E.C.W + x0 + w); } E.tiles[t] = 1; }); }
function clearCov(E) { tileEach(E.C, E.all, (t, x0, y0, w, h) => { for (let y = y0; y < y0 + h; y++) E.cov.fill(0, y * E.C.W + x0, y * E.C.W + x0 + w); }); }
function opEnd(E) {
  opFlush(E); clearCov(E); delete E.l.__bx; const C = E.C;
  tileEach(C, E.all, (t, x0, y0, w, h) => { const a = new Uint8ClampedArray(w * h * 4), b = new Uint8ClampedArray(w * h * 4); let d = false; for (let y = 0; y < h; y++) { const o = ((y + y0) * C.W + x0) * 4; a.set(E.B.subarray(o, o + w * 4), y * w * 4); b.set(E.A.subarray(o, o + w * 4), y * w * 4); } const a32 = new Uint32Array(a.buffer), b32 = new Uint32Array(b.buffer); for (let i = 0; i < a32.length; i++) if (a32[i] !== b32[i]) { d = true; break; } if (d) E.it.P.push({ k: E.k, t, w, a, b }); });
  const chg = E.it.P.length > 0; if (!chg && !E.keep) { C.L = JSON.parse(E.it.L0); C.pa = E.it.pa0; S.work = null; return false; }
  commit(E.it, C); layersSoon(); return true;
}
function opCancel(E) { opReset(E); opFlush(E); clearCov(E); E.C.L = JSON.parse(E.it.L0); E.C.pa = E.it.pa0; S.work = null; composeAll(E.C); layersSoon(); }

// ---------------------------------------------------------------- 3D の画面
const posed = () => (S.posed ||= D.posedMeshes(THREE, S.o.node, g.cam.layers));
function geoOf(C) {
  if (C.geo && C.geo.p === posed()) return C.geo;
  const p0 = posed(), p = p0.filter((e) => e.G.some(([mt]) => mt.name === C.name)), key = p.map((e) => e.m.id + ":" + e.m.geometry.attributes.uv?.version).join() , F = C.fkey === key ? C.F : buildFaces(p, C.name, C.W, C.h, C.flip); C.fkey = key; C.F = F;
  const V = facePoints(F, p.map((e) => e.P)); let ua = 0, wa = 0;
  for (let t = 0; t < F.nt; t += 3) { const a = F.T[t * 3], b = F.T[t * 3 + 1], c = F.T[t * 3 + 2], U = F.U; ua += Math.abs((U[b * 2] - U[a * 2]) * (U[c * 2 + 1] - U[a * 2 + 1]) - (U[c * 2] - U[a * 2]) * (U[b * 2 + 1] - U[a * 2 + 1])); const x1 = V[b * 3] - V[a * 3], y1 = V[b * 3 + 1] - V[a * 3 + 1], z1 = V[b * 3 + 2] - V[a * 3 + 2], x2 = V[c * 3] - V[a * 3], y2 = V[c * 3 + 1] - V[a * 3 + 1], z2 = V[c * 3 + 2] - V[a * 3 + 2]; wa += Math.hypot(y1 * z2 - z1 * y2, z1 * x2 - x1 * z2, x1 * y2 - y1 * x2); }
  return (C.geo = { p: p0, q: p, F, V, N: faceNormals(F, V), tpm: Math.sqrt(ua / Math.max(1e-9, wa)), m: null });
}
const mirrorOf = (C) => { const G = geoOf(C); if (!G.m) { const V = facePoints(G.F, D.mirrorPts(THREE, S.o.node, G.q)); G.m = { V, N: faceNormals(G.F, V) }; } return G.m; };
const AMAP = new WeakMap();
// 透けている絵(髪・まつ毛・レースなど)の透け具合。透けていなければ null
function alphaOf(mt) {
  if (!(mt.alphaTest > 0 || mt.transparent)) return null; const tx = mt.uniforms?.map?.value || mt.map, im = tx?.userData?.orig?.image || tx?.image; if (!im) return null;
  let e = AMAP.get(im); if (e === undefined) { e = null; try { const w0 = im.naturalWidth || im.width, h0 = im.naturalHeight || im.height, k = Math.min(1, 1024 / Math.max(w0, h0)), c = mkCv(w0 * k, h0 * k), x = c.getContext("2d", RF); x.drawImage(im, 0, 0, c.width, c.height); const d = x.getImageData(0, 0, c.width, c.height).data, a = new Uint8Array(c.width * c.height); let mn = 255; for (let i = 0; i < a.length; i++) { a[i] = d[i * 4 + 3]; if (a[i] < mn) mn = a[i]; } if (mn < 200) e = { a, w: c.width, h: c.height, flip: tx.flipY !== false }; } catch { } AMAP.set(im, e); }
  return e;
}
function viewKey() {
  g.cam.updateMatrixWorld(); const k = Math.min(Math.min(2, window.devicePixelRatio || 1), Math.sqrt(2.2e6 / (g.vw * g.vh))), w = Math.max(1, Math.round(g.vw * k)), h = Math.max(1, Math.round(g.vh * k)), key = g.cam.matrixWorld.elements.map((x) => x.toFixed(5)).join() + g.cam.projectionMatrix.elements.join() + w + "x" + h; return { k, w, h, key };
}
function view3() {
  const { k, w, h, key } = viewKey();
  if (S.view?.key === key && S.view.p === posed()) return S.view;
  const M = new THREE.Matrix4().multiplyMatrices(g.cam.projectionMatrix, g.cam.matrixWorldInverse).elements, e = g.cam.position, eye = [e.x, e.y, e.z];
  return (S.view = { key, p: posed(), k, w, h, M, eye, Zf: depthFar(depthMap(posed(), M, eye, w, h, alphaOf), w, h), by: new Map() });
}
function viewOf(C, mir = false) {
  const V = view3(), id = C.name + (mir ? "|m" : ""); let v = V.by.get(id); if (v) return v; const G = geoOf(C), P = mir ? mirrorOf(C) : G, sc = S.o.node.scale.x || 1;
  v = { ...projectPts(P.V, V.M, V.w, V.h), f: facing(G.F, P.V, P.N, V.eye), w: V.w, h: V.h, k: V.k, Zf: V.Zf, eps: (mir ? 0.006 : 0.0018) * sc, flipFace: mir }; V.by.set(id, v); return v;
}
const poseChanged = () => { S.posed = null; S.view = null; partSoon(); };
let rc = null; const ndc = { x: 0, y: 0 };
// 画面の点の下にある面。only = その絵だけを調べる
function pick3(x, y, only = null) {
  rc ||= new THREE.Raycaster(); ndc.x = (x / g.vw) * 2 - 1; ndc.y = -(y / g.vh) * 2 + 1; rc.setFromCamera(ndc, g.cam);
  for (const h of D.rayHits(THREE, S.o.node, rc, g.cam.layers)) {
    const mt = [].concat(h.object.material)[h.face.materialIndex] || [].concat(h.object.material)[0]; if (!mt || !h.uv || mt.visible === false) continue; let vis = true; for (let p = h.object; p && p !== S.o.node; p = p.parent) if (!p.visible) vis = false; if (!vis) continue;
    const A = alphaOf(mt); if (A) { let u = h.uv.x - Math.floor(h.uv.x), v = A.flip ? 1 - h.uv.y : h.uv.y; v -= Math.floor(v); if (A.a[Math.min(A.h - 1, (v * A.h) | 0) * A.w + Math.min(A.w - 1, (u * A.w) | 0)] < 110) continue; }
    if (only && mt.name !== only) continue; return { name: mt.name, uv: h.uv, p: h.point, d: h.distance };
  }
  return null;
}
function texelAt(C, uv) { const x = clamp(Math.floor(uv.x * C.W), 0, C.W - 1), y = clamp(Math.floor((C.flip ? 1 - uv.y : uv.y) * C.h), 0, C.h - 1); return { x, y, i: y * C.W + x }; }
// 2D の絵で左右が対称に並んでいる絵なら、そのまん中の x(画素)。ばらばらなら null
function symAxis(C) {
  if (C.axis !== undefined) return C.axis; C.axis = null; const G = geoOf(C), F = G.F, M = mirrorOf(C).V, by = new Map(), key = (V, i, s = 2e3) => Math.round(V[i * 3] * s) + "," + Math.round(V[i * 3 + 1] * s) + "," + Math.round(V[i * 3 + 2] * s), A = [];
  for (let i = 0; i < F.nv; i++) { const k = key(G.V, i); if (!by.has(k)) by.set(k, []); by.get(k).push(i); }
  for (let i = 0; i < F.nv; i += Math.max(1, Math.floor(F.nv / 4000))) for (const j of by.get(key(M, i)) || []) if (j !== i && Math.abs(F.U[i * 2 + 1] - F.U[j * 2 + 1]) < C.h * 0.004) A.push((F.U[i * 2] + F.U[j * 2]) / 2);
  if (A.length < 30) return null; A.sort((a, b) => a - b); const md = A[A.length >> 1]; if (A.filter((x) => Math.abs(x - md) < C.W * 0.004).length > A.length * 0.6) C.axis = md; return C.axis;
}

// ---------------------------------------------------------------- なぞる道具
const cssPerTexel = () => S.uz;
// ブラシの太さ(画面の見た目 px)→ なぞる面の画素
function sizeIn(where, C, size, hit) {
  if (where === "uv") return O.sizeBy === "tex" ? size : size / cssPerTexel();
  const k = view3().k; if (O.sizeBy !== "tex") return size * k;
  const d = hit?.d || g.cam.position.distanceTo(g.oc.target); return (size / Math.max(1e-6, geoOf(C).tpm)) * (g.vh / (2 * Math.tan((g.cam.fov * Math.PI) / 360) * d)) * k;
}
const round = (size, hard, op, more) => ({ ...brushOf("pen"), shape: "round", size, hardness: hard, opacity: op, flow: 100, spacing: 6, roundness: 100, angle: 0, follow: false, sizeJit: 0, angleJit: 0, scatter: 0, texture: "none", texAmt: 0, bleed: 0, pOpacity: false, smooth: 10, ...more });
function toolBrush(tool) {
  if (tool === "erase") return O.ers.same ? { ...curBrush(), size: O.ers.size, opacity: O.ers.op } : round(O.ers.size, O.ers.hard, O.ers.op);
  if (tool === "retouch") return round(O.rt.size, O.rt.hard, 100, { flow: /smudge|push/.test(O.rt.mode) ? 100 : 12 + O.rt.str * 0.5, pSize: false, pOpacity: true, spacing: 8 });
  if (tool === "stamp") return round(O.stp.size, O.stp.hard, O.stp.op, { pSize: false });
  if (tool === "sel") return round(O.sel.size, 100, 100, { pSize: false });
  return curBrush();
}
const curSize = () => (O.tool === "erase" ? O.ers.size : O.tool === "retouch" ? O.rt.size : O.tool === "stamp" ? O.stp.size : O.tool === "sel" ? O.sel.size : curBrush().size);
// 4 点の間をなめらかに読む(外側はふちの値)
function bil(b, w, h, x, y) { x -= 0.5; y -= 0.5; x = x < 0 ? 0 : x > w - 1.001 ? w - 1.001 : x; y = y < 0 ? 0 : y > h - 1.001 ? h - 1.001 : y; const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = y0 * w + x0; return (b[i] * (1 - fx) + b[i + 1] * fx) * (1 - fy) + (b[i + w] * (1 - fx) + b[i + w + 1] * fx) * fy; }
function strokeStart(where, tool, pt, hit, C = S.C) {
  const K = { where, tool, C, pts: 0, axis: null }, B = { ...toolBrush(tool) }, labels = { brush: "ブラシ", erase: "消しゴム", retouch: RT_MODES.find((m) => m[0] === O.rt.mode)?.[1] || "なでる", stamp: "スタンプ", sel: "選択ブラシ" };
  B.size = Math.max(0.6, sizeIn(where, C, B.size, hit)); K.B = B;
  if (tool === "stamp" && !S.clone) { notify(T("先に、写す元を Alt+クリックで決めてください"), "warn"); return null; }
  if (tool === "sel") { K.s0 = C.sel; K.sub = pt.alt || (O.sel.op === "sub" && !pt.shift); K.a = C.sel && (O.sel.op !== "new" || pt.shift || pt.alt) ? C.sel.a.slice() : new Uint8Array(C.W * C.h); K.it = begin(C, T(labels.sel)); }
  else { K.E = opStart(C, T(labels[tool])); if (!K.E) return null; }
  const sym = O.sym && !(tool === "retouch" && !/dark|light|sat/.test(O.rt.mode)) && tool !== "stamp";
  if (where === "3d") { K.v = viewOf(C); if (sym) K.v2 = viewOf(C, true); K.w = K.v.w; K.h = K.v.h; }
  else { K.w = C.W; K.h = C.h; if (sym) { K.axis = symAxis(C); if (K.axis == null && !C.symNg) { C.symNg = true; notify(T("この絵は左右が別々に並んでいるので、2D の画面では左右対称に塗れません。3D の画面で塗ってください")); } } }
  K.S = newStroke(K.w, K.h, B); K.x = pt.x; K.y = pt.y; K.pr = pt.pr; K.mx = pt.x; K.my = pt.y; K.mp = pt.pr;
  if (tool === "retouch") { if (/blur|smudge|push|sharp/.test(O.rt.mode)) retouchInit(K); else K.apply = (R) => toneApply(K, R); }
  if (tool === "stamp") { if (!S.clone.off || !O.stp.keep) S.clone.off = { x: pt.x, y: pt.y, k: srcK(where), where }; else if (S.clone.off.where !== where) S.clone.off = { x: pt.x, y: pt.y, k: srcK(where), where }; K.clk = S.clone; }
  if (K.dab) K.dab(pt.x, pt.y, 0, 0, pt.pr); else strokeDab(K.S, pt.x, pt.y, pt.pr);
  return K;
}
const srcK = (where) => (where === "uv" ? 1 / cssPerTexel() : view3().k); // 画面 1px ぶんの、なぞる面の画素数
function strokePoint(K, pt) {
  const a = 1 - (K.B.smooth / 100) * 0.88, nx = K.x + (pt.x - K.x) * a, ny = K.y + (pt.y - K.y) * a, np = K.pr + (pt.pr - K.pr) * Math.max(a, 0.4); if (Math.hypot(nx - K.x, ny - K.y) < 0.05) return;
  const mx = (K.x + nx) / 2, my = (K.y + ny) / 2, mp = (K.pr + np) / 2;
  if (K.dab) dabLine(K, K.x, K.y, nx, ny, np); else strokeTo(K.S, { x: K.mx, y: K.my }, { x: K.x, y: K.y }, { x: mx, y: my }, K.mp, mp);
  K.x = nx; K.y = ny; K.pr = np; K.mx = mx; K.my = my; K.mp = mp; K.pts++;
}
function dabLine(K, x0, y0, x1, y1, pr) { const st = Math.max(1, K.B.size * 0.06), d = Math.hypot(x1 - x0, y1 - y0); K.rem = (K.rem || 0) + d; let n = Math.floor(K.rem / st); if (!n) { K.hx ??= x0; K.hy ??= y0; return; } const sx = K.hx ?? x0, sy = K.hy ?? y0; for (let i = 1; i <= n; i++) K.dab(sx + ((x1 - sx) * i) / n, sy + ((y1 - sy) * i) / n, (x1 - sx) / n, (y1 - sy) / n, pr); K.rem = 0; K.hx = x1; K.hy = y1; }
// 線の下にある絵の画素を順に渡す: cb(絵の番号, 濃さ, なぞる面の x, y)
function eachUnder(K, R, cb) {
  const { C, B, w, h, axis } = K, buf = K.S.buf, tx = B.texture !== "none" && B.texAmt > 0, W = C.W;
  if (K.where === "uv") {
    const x0 = Math.max(0, Math.floor(R.x0)), y0 = Math.max(0, Math.floor(R.y0)), x1 = Math.min(w, Math.ceil(R.x1)), y1 = Math.min(h, Math.ceil(R.y1));
    for (let y = y0; y < y1; y++) for (let x = x0, i = y * w + x0; x < x1; x++, i++) { let a = buf[i]; if (a <= 0) continue; if (tx) a *= texMul(B, x, y); cb(i, a, x + 0.5, y + 0.5); if (axis != null) { const m = Math.round(2 * axis - 1 - x); if (m >= 0 && m < W) cb(y * W + m, a, x + 0.5, y + 0.5); } }
    return;
  }
  const rect = [R.x0 - 1, R.y0 - 1, R.x1 + 1, R.y1 + 1], o = { buf, through: O.through, soft: O.soft }, F = geoOf(C).F, f = (i, sx, sy, wt) => { let a = bil(buf, w, h, sx, sy) * wt; if (tx) a *= texMul(B, sx | 0, sy | 0); if (a > 0.002) cb(i, a, sx, sy); };
  scatter(F, K.v, rect, o, f); if (K.v2) scatter(F, K.v2, rect, o, f);
}
function strokeFlush(K) {
  const R = K.S.box; if (!R) return; K.S.box = null; K.any = true; const E = K.E;
  if (K.tool === "brush") { const [r, gr, b] = E.mask ? [255, 255, 255] : rgbOf(O.col); eachUnder(K, R, (i, a) => over(E, i, r, gr, b, a)); }
  else if (K.tool === "erase") eachUnder(K, R, (i, a) => wipe(E, i, a));
  else if (K.tool === "sel") { const a0 = K.a, sub = K.sub; eachUnder(K, R, (i, a) => { const v = a > 0.5 ? 255 : 0; if (v) a0[i] = sub ? 0 : 255; }); K.C.sel = { a: a0 }; const t = performance.now(); if (t - (K.at || 0) > 160) { K.at = t; setSel(K.C, { a: a0 }); } return; }
  else if (K.tool === "stamp") stampApply(K, R);
  else K.apply(R);
  opFlush(E);
}
function strokeEnd(K) {
  if (!K.dab && Math.hypot(K.x - K.mx, K.y - K.my) > 0.05) strokeTo(K.S, { x: K.mx, y: K.my }, { x: (K.mx + K.x) / 2, y: (K.my + K.y) / 2 }, { x: K.x, y: K.y }, K.mp, K.pr);
  strokeFlush(K); if (K.B.bleed && K.tool === "brush") { finishStroke(K.S); if (K.S.box) K.E.cov.fill(0); strokeFlush(K); }
  if (K.tool === "sel") { setSel(K.C, K.a.some((x) => x) ? { a: K.a } : null); commit(K.it, K.C); return; }
  const ok = opEnd(K.E); if (K.tool === "brush") addRecent(O.col); if (O.multi && K.where === "3d" && /brush|erase/.test(K.tool)) strokeOthers(K); return ok;
}
// 「ほかの絵にもまたがって塗る」: 同じ線を、線の下に見えているほかの絵にも塗る(顔と体の境目など)
function strokeOthers(K) {
  const R = K.S.all, keep = S.C, f0 = S.field; if (!R) return; const names = new Set(posed().flatMap((e) => e.G.map(([m]) => m.name)));
  for (const n of names) {
    if (n === K.C.name || !H.texMats(S.o).has(n)) continue; const has = S.cs.has(n), C = getCtx(n); if (!C) continue; const v = viewOf(C), F = geoOf(C).F, o = { buf: K.S.buf, through: O.through, soft: O.soft }; let hit = false;
    scatter(F, v, [R.x0, R.y0, R.x1, R.y1], o, () => { hit = true; }); const l = curL(C); if (!hit || (K.tool === "erase" && !l)) { if (!has) dropCtx(n); continue; }
    S.field = "d"; const E = opStart(C, K.E.it.label); if (E) { E.it.link = true; const K2 = { ...K, C, E, v, v2: K.v2 ? viewOf(C, true) : null }; K2.S = { ...K.S, box: R }; strokeFlush(K2); opEnd(E); }
  }
  S.field = f0; S.C = keep; S.work = null;
}
function dropCtx(n) { const C = S.cs.get(n); if (!C) return; C.tx.userData.live = false; C.tx.userData.sig = null; S.cs.delete(n); }

// なでる道具: なぞる面(画面か 2D)に、元の絵を写し取ってから直し、直した分だけを絵へ戻す
function retouchInit(K) {
  const { C, w, h } = K, md = O.rt.mode, img = O.rt.all && !K.E.mask ? flat(C) : K.E.B, st = O.rt.str / 100; K.img = img;
  const src = (K.src = new Float32Array(w * h * 5));
  if (K.where === "3d") { gather(geoOf(C).F, K.v, [0, 0, w, h], img, src); K.need = () => {}; }
  else { const done = new Uint8Array(C.TW * C.TH), ins = geoOf(C).F.ins; K.need = (x0, y0, x1, y1) => { for (let ty = Math.max(0, Math.floor(y0 / TILE)); ty <= Math.min(C.TH - 1, Math.floor(y1 / TILE)); ty++) for (let tx = Math.max(0, Math.floor(x0 / TILE)); tx <= Math.min(C.TW - 1, Math.floor(x1 / TILE)); tx++) { const t = ty * C.TW + tx; if (done[t]) continue; done[t] = 1; for (let y = ty * TILE; y < Math.min(h, (ty + 1) * TILE); y++) for (let x = tx * TILE, i = y * w + x; x < Math.min(w, (tx + 1) * TILE); x++, i++) { const a = img[i * 4 + 3] / 255, o = i * 5; src[o] = img[i * 4] * a; src[o + 1] = img[i * 4 + 1] * a; src[o + 2] = img[i * 4 + 2] * a; src[o + 3] = a; src[o + 4] = ins[i]; } } }; }
  const s5 = (a, W, Hh, x, y, out) => { x -= 0.5; y -= 0.5; const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0; out[0] = out[1] = out[2] = out[3] = out[4] = 0; for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const X = clamp(x0 + i, 0, W - 1), Y = clamp(y0 + j, 0, Hh - 1), o = (Y * W + X) * 5, k = (i ? fx : 1 - fx) * (j ? fy : 1 - fy) * a[o + 4]; if (k <= 0) continue; out[0] += a[o] * k; out[1] += a[o + 1] * k; out[2] += a[o + 2] * k; out[3] += a[o + 3] * k; out[4] += k; } if (out[4] > 1e-4) { const q = 1 / out[4]; out[0] *= q; out[1] *= q; out[2] *= q; out[3] *= q; } return out; }, o5 = new Float32Array(5);
  if (md === "blur" || md === "sharp") {
    const r = Math.max(1, Math.round(K.B.size * (md === "blur" ? 0.03 + st * 0.1 : 0.02 + st * 0.03)));
    K.apply = (R) => { const rc0 = [Math.max(0, Math.floor(R.x0) - 2), Math.max(0, Math.floor(R.y0) - 2), Math.min(w, Math.ceil(R.x1) + 2), Math.min(h, Math.ceil(R.y1) + 2)]; K.need(rc0[0] - r * 3, rc0[1] - r * 3, rc0[2] + r * 3, rc0[3] + r * 3); const b = blur5(src, w, h, rc0, r), A = b.d;
      eachUnder(K, R, (i, a, sx, sy) => { const x = clamp(Math.floor(sx - b.x0), 0, b.w - 1), y = clamp(Math.floor(sy - b.y0), 0, b.h - 1), o = (y * b.w + x) * 5, c = A[o + 4]; if (c < 0.02) return; let r1 = A[o] / c, g1 = A[o + 1] / c, b1 = A[o + 2] / c, a1 = A[o + 3] / c;
        if (md === "sharp") { const k = i * 4, ia = img[k + 3] / 255, s = 0.6 + st * 1.2; if (a1 < 1e-3) return; r1 = clamp(img[k] + (img[k] - r1 / a1) * s, 0, 255) * ia; g1 = clamp(img[k + 1] + (img[k + 1] - g1 / a1) * s, 0, 255) * ia; b1 = clamp(img[k + 2] + (img[k + 2] - b1 / a1) * s, 0, 255) * ia; a1 = ia; }
        mixTo(K.E, i, r1, g1, b1, a1, Math.min(1, a)); }); };
    return;
  }
  const buf = () => K.S.buf, tip = (d2, r) => { const d = Math.sqrt(d2) / r, hd = O.rt.hard / 100; return d >= 1 ? 0 : d <= hd ? 1 : 1 - ((d - hd) / (1 - hd)) ** 2 * (3 - 2 * ((d - hd) / (1 - hd))); };
  const mark = (x0, y0, x1, y1) => { const b = K.S.box; K.S.box = { x0: Math.min(b ? b.x0 : 1e9, x0), y0: Math.min(b ? b.y0 : 1e9, y0), x1: Math.max(b ? b.x1 : -1e9, x1), y1: Math.max(b ? b.y1 : -1e9, y1) }; };
  if (md === "smudge") {
    const r = Math.max(1.5, K.B.size / 2), n = Math.ceil(r) * 2 + 1, car = new Float32Array(n * n * 5), hr = Math.ceil(r), keep = 0.55 + st * 0.43;
    K.dab = (cx, cy, dx, dy, pr) => { const ix = Math.round(cx), iy = Math.round(cy), b0 = buf(), first = !K.sm; K.sm = true; K.need(ix - hr, iy - hr, ix + hr, iy + hr);
      for (let y = -hr; y <= hr; y++) for (let x = -hr; x <= hr; x++) { const X = ix + x, Y = iy + y; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const m = tip(x * x + y * y, r) * pr; if (m <= 0) continue; const o = (Y * w + X) * 5, k = ((y + hr) * n + x + hr) * 5; if (!src[o + 4]) continue; if (first || !car[k + 4]) { for (let z = 0; z < 5; z++) car[k + z] = src[o + z]; continue; } for (let z = 0; z < 4; z++) { const c = src[o + z], v = car[k + z]; src[o + z] = c + (v - c) * m * keep; car[k + z] = v * keep + c * (1 - keep); } b0[Y * w + X] = Math.min(1, b0[Y * w + X] + m * 0.5); }
      mark(ix - hr, iy - hr, ix + hr + 1, iy + hr + 1); };
    K.apply = (R) => eachUnder(K, R, (i, a, sx, sy) => { s5(src, w, h, sx, sy, o5); if (o5[4] > 0.02) mixTo(K.E, i, o5[0], o5[1], o5[2], o5[3], Math.min(1, a * 1.4)); });
    return;
  }
  // 押してずらす: ずれの量を覚えておき、いつも元の絵から取り直す(何度なぞってもぼけない)
  const Fx = new Float32Array(w * h), Fy = new Float32Array(w * h), r = Math.max(2, K.B.size / 2), hr = Math.ceil(r);
  K.dab = (cx, cy, dx, dy, pr) => { if (!dx && !dy) return; const ix = Math.round(cx), iy = Math.round(cy), b0 = buf(), s = (0.25 + st * 0.75) * pr; for (let y = -hr; y <= hr; y++) for (let x = -hr; x <= hr; x++) { const X = ix + x, Y = iy + y; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const m = tip(x * x + y * y, r) * s, j = Y * w + X; if (m <= 0) continue; Fx[j] += dx * m; Fy[j] += dy * m; b0[j] = Math.min(1, Math.hypot(Fx[j], Fy[j]) * 1.5); } mark(ix - hr, iy - hr, ix + hr + 1, iy + hr + 1); };
  K.apply = (R) => { const mg = r * 2; K.need(R.x0 - mg, R.y0 - mg, R.x1 + mg, R.y1 + mg); eachUnder(K, R, (i, a, sx, sy) => { const fx = bil(Fx, w, h, sx, sy), fy = bil(Fy, w, h, sx, sy); s5(src, w, h, sx - fx, sy - fy, o5); if (o5[4] > 0.02) mixTo(K.E, i, o5[0], o5[1], o5[2], o5[3], Math.min(1, a)); }); };
}
// 明るさ・鮮やかさ(絵の画素を直接変える)
function toneApply(K, R) {
  const md = O.rt.mode, img = K.img || (K.img = O.rt.all && !K.E.mask ? flat(K.C) : K.E.B), s = 0.25 + (O.rt.str / 100) * 0.75;
  eachUnder(K, R, (i, a) => { const k = i * 4, ia = img[k + 3] / 255; if (ia <= 0) return; const m = a * s; let r = img[k], gr = img[k + 1], b = img[k + 2]; const y = r * 0.299 + gr * 0.587 + b * 0.114;
    if (md === "dark") { const f = 1 - m * 0.55; r *= f; gr *= f * (1 - m * 0.04); b *= f; } else if (md === "light") { r += (255 - r) * m * 0.55; gr += (255 - gr) * m * 0.55; b += (255 - b) * m * 0.55; } else { const f = md === "satup" ? 1 + m * 1.2 : 1 - m; r = clamp(y + (r - y) * f, 0, 255); gr = clamp(y + (gr - y) * f, 0, 255); b = clamp(y + (b - y) * f, 0, 255); }
    mixTo(K.E, i, r * ia, gr * ia, b * ia, ia, Math.min(1, a * 6)); });
}
// スタンプ: 写す元を決めた時の画面の絵を覚えておき、なぞった所へ写す
function setClone(where, pt) {
  const C = S.C, all = O.stp.all, img = all ? flat(C) : (() => { const l = curL(C); return l && !l.k ? work(C, keyForRead(C, l)).img.data : flat(C); })();
  if (where === "3d") { const v = viewOf(C), buf = new Float32Array(v.w * v.h * 5); gather(geoOf(C).F, v, [0, 0, v.w, v.h], img, buf); S.clone = { buf, w: v.w, h: v.h, x: pt.x, y: pt.y, k: v.k, where }; }
  else S.clone = { img: img.slice(), w: C.W, h: C.h, x: pt.x, y: pt.y, k: srcK("uv"), where };
  S.clone.thumb = null; notify(T("写す元を決めました。塗りたい所をなぞってください")); drawOver();
}
function keyForRead(C, l) { return isFull(l) && S.own.has(l.d[0][1]) ? l.d[0][1] : (() => { const cp = JSON.parse(JSON.stringify(l)), k = keyFor(C, cp, "d"); return k; })(); }
function clonePos(cl, sx, sy) { const f = cl.k / cl.off.k, a = (-O.stp.rot * Math.PI) / 180, s = 100 / O.stp.sc; let x = (sx - cl.off.x) * f * s, y = (sy - cl.off.y) * f * s; const X = x * Math.cos(a) - y * Math.sin(a), Y = x * Math.sin(a) + y * Math.cos(a); return [cl.x + (O.stp.flip ? -X : X), cl.y + Y]; }
function stampApply(K, R) {
  const cl = K.clk, o = new Float32Array(5); eachUnder(K, R, (i, a, sx, sy) => { const [x, y] = clonePos(cl, sx, sy); if (x < 0 || y < 0 || x >= cl.w || y >= cl.h) return;
    if (cl.buf) { const j = (Math.floor(y) * cl.w + Math.floor(x)) * 5; if (!cl.buf[j + 4]) return; const x0 = Math.floor(x - 0.5), y0 = Math.floor(y - 0.5), fx = x - 0.5 - x0, fy = y - 0.5 - y0; o.fill(0); let kk = 0; for (let v = 0; v < 2; v++) for (let u = 0; u < 2; u++) { const X = x0 + u, Y = y0 + v; if (X < 0 || Y < 0 || X >= cl.w || Y >= cl.h) continue; const p = (Y * cl.w + X) * 5, k = (u ? fx : 1 - fx) * (v ? fy : 1 - fy) * cl.buf[p + 4]; kk += k; for (let z = 0; z < 4; z++) o[z] += cl.buf[p + z] * k; } if (kk < 0.01) return; for (let z = 0; z < 4; z++) o[z] /= kk; }
    else sampleTo(cl.img, cl.w, cl.h, x - 0.5, y - 0.5, o, 0);
    if (o[3] < 0.004) return; over(K.E, i, o[0] / o[3], o[1] / o[3], o[2] / o[3], a * o[3]); });
}

// ---------------------------------------------------------------- 選択範囲
function setSel(C, s, quiet) {
  C.sel = s; const s0 = Math.max(1, Math.round(Math.max(C.W, C.h) / 1024));
  if (!s) { C.ants = null; C.antP = null; }
  else {
    C.antP = selEdges(s.a, C.W, C.h, s0, useOf(C)); if (s.parts) { C.ants = null; return; } /* パーツは、ほかを暗くして見せるので、3D の上に線は出さない */ const c = C.ants || (C.ants = mkCv(C.W, C.h)), x = c.getContext("2d", RF), lw = Math.max(1.2, C.W / 1100); x.clearRect(0, 0, C.W, C.h);
    x.lineWidth = lw * 2; x.strokeStyle = "#000"; x.stroke(C.antP); x.lineWidth = lw * 1.2; x.strokeStyle = "#fff"; x.setLineDash([lw * 5, lw * 4]); x.stroke(C.antP); x.setLineDash([]);
  }
  showAll(C); partSoon(); if (!quiet) { drawOver(); renderOptsSoon(); }
}
function selOp(e) { return e?.shiftKey && e?.altKey ? "and" : e?.shiftKey ? "add" : e?.altKey ? "sub" : O.sel.op; }
function applySel(C, m, op, label) {
  const it = begin(C, label), a0 = C.sel?.a, n = C.W * C.h; let a = m; if (a0 && op !== "new") { a = new Uint8Array(n); for (let i = 0; i < n; i++) a[i] = op === "add" ? Math.max(a0[i], m[i]) : op === "sub" ? Math.min(a0[i], 255 - m[i]) : Math.min(a0[i], m[i]); } else if (!a0 && op === "sub") { a = new Uint8Array(n); for (let i = 0; i < n; i++) a[i] = 255 - m[i]; }
  let any = false; for (let i = 0; i < n; i++) if (a[i]) { any = true; break; } setSel(C, any ? { a } : null); commit(it, C);
}
function boxBlur8(a, W, h, r) { const b = new Float32Array(W * h), c = new Float32Array(W * h), k = 1 / (2 * r + 1); for (let y = 0; y < h; y++) { let s = 0; const o = y * W; for (let i = -r; i <= r; i++) s += a[o + clamp(i, 0, W - 1)]; for (let x = 0; x < W; x++) { b[o + x] = s * k; s += a[o + Math.min(W - 1, x + r + 1)] - a[o + Math.max(0, x - r)]; } } for (let x = 0; x < W; x++) { let s = 0; for (let i = -r; i <= r; i++) s += b[clamp(i, 0, h - 1) * W + x]; for (let y = 0; y < h; y++) { c[y * W + x] = s * k; s += b[Math.min(h - 1, y + r + 1) * W + x] - b[Math.max(0, y - r) * W + x]; } } return c; }
function growMask(a, W, h, r) { // r > 0 で広げる・r < 0 で縮める
  let s = a; const n = Math.abs(Math.round(r)), up = r > 0; const pass = (src, st, len, cnt, os) => { const out = new Uint8Array(src.length); for (let l = 0; l < cnt; l++) { const o = l * os; let last = -1e9; for (let i = 0; i < len; i++) { const v = src[o + i * st] > 127; if (v === up) last = i; if (i - last <= n) out[o + i * st] = 1; } last = 1e9; for (let i = len - 1; i >= 0; i--) { const v = src[o + i * st] > 127; if (v === up) last = i; if (last - i <= n) out[o + i * st] = 1; } } for (let i = 0; i < out.length; i++) out[i] = (out[i] ? up : !up) ? 255 : 0; return out; };
  s = pass(s, 1, W, h, W); return pass(s, W, h, W, 1);
}
function selCmd(c) {
  const C = S.C, n = C.W * C.h, a = C.sel?.a; const put = (m, l) => { const it = begin(C, l); setSel(C, m && m.some((x) => x) ? { a: m } : null); commit(it, C); };
  if (c === "all") put(new Uint8Array(n).fill(255), T("すべて選択")); else if (c === "none") { if (a) put(null, T("選択を解除")); }
  else if (c === "inv") { const m = new Uint8Array(n); for (let i = 0; i < n; i++) m[i] = a ? 255 - a[i] : 255; put(m, T("選択を反転")); }
  else if (c === "layer") { const l = curL(C); if (!l || l.k === "J") return; const d = D.paintFlatten(null, C.W, C.h, [{ ...l, v: 1, o: 1, c: 0, m: "" }], spec().paintImg, true, spec().paintSel).getContext("2d", RF).getImageData(0, 0, C.W, C.h).data, m = new Uint8Array(n); for (let i = 0; i < n; i++) m[i] = d[i * 4 + 3]; put(m, T("レイヤーの絵から選択")); }
  else if (!a) notify(T("先に範囲を選んでください"));
  else if (c === "grow") put(growMask(a, C.W, C.h, O.sel.grow), T("選択を広げる")); else if (c === "shrink") put(growMask(a, C.W, C.h, -O.sel.grow), T("選択を縮める"));
  else if (c === "feather") { const b = boxBlur8(boxBlur8(a, C.W, C.h, Math.max(1, O.sel.fea)), C.W, C.h, Math.max(1, O.sel.fea)), m = new Uint8Array(n); for (let i = 0; i < n; i++) m[i] = b[i]; put(m, T("選択のふちをぼかす")); }
  else if (c === "fill") { const E = opStart(C, T("選択範囲を塗る")); if (!E) return; const [r, gr, b] = E.mask ? [255, 255, 255] : rgbOf(O.col); for (let i = 0; i < n; i++) if (a[i]) over(E, i, r, gr, b, 1); opEnd(E); addRecent(O.col); }
  else if (c === "clear") { const E = opStart(C, T("選択範囲を消す")); if (!E) return; for (let i = 0; i < n; i++) if (a[i]) wipe(E, i, 1); opEnd(E); }
  else if (c === "copy" || c === "cut") selLift(c === "cut");
  else if (c === "mask") maskCmd("sel");
}
// 選んだ範囲を、新しいレイヤーへ写す・切り取る
function selLift(cut) {
  const C = S.C, l = curL(C); if (!l || l.k) { notify(T("絵のレイヤーを選んでください")); return; } if (cut && l.lk) { notify(T("ロックしたレイヤーには塗れません"), "warn"); return; }
  const it = begin(C, T(cut ? "切り取って新しいレイヤーへ" : "写して新しいレイヤーへ")), k = keyFor(C, l, "d"), w = work(C, k), a = C.sel?.a, cv = mkCv(C.W, C.h), im = new ImageData(new Uint8ClampedArray(w.img.data), C.W);
  if (a) for (let i = 0; i < a.length; i++) im.data[i * 4 + 3] = (im.data[i * 4 + 3] * a[i]) / 255; cv.getContext("2d", RF).putImageData(im, 0, 0); const nk = D.paintKey(); D.paintImgPut(nk, cv); S.own.add(nk);
  if (cut && a) { const ck = D.paintKey(), cc = mkCv(C.W, C.h), d = new ImageData(new Uint8ClampedArray(w.img.data), C.W); for (let i = 0; i < a.length; i++) d.data[i * 4 + 3] = (d.data[i * 4 + 3] * (255 - a[i])) / 255; cc.getContext("2d", RF).putImageData(d, 0, 0); D.paintImgPut(ck, cc); S.own.add(ck); l.d = [["I", ck, 0.5, 0.5, 1, 1]]; }
  const nl = newLayer(C); nl.d = [["I", nk, 0.5, 0.5, 1, 1]]; insertL(C, nl); if (a) { setSel(C, null, true); } composeAll(C); commit(it, C); renderRight();
}
// 囲んだ形(なぞる面の上)→ 絵の上の範囲
function regionMask(C, where, path) {
  const m = new Uint8Array(C.W * C.h);
  if (where === "uv") { const c = mkCv(C.W, C.h), x = c.getContext("2d", RF); x.fill(path); const d = x.getImageData(0, 0, C.W, C.h).data; for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3]; return m; }
  const v = viewOf(C), c = mkCv(v.w, v.h), x = c.getContext("2d", RF); x.fill(path); const d = x.getImageData(0, 0, v.w, v.h).data, buf = new Float32Array(v.w * v.h); for (let i = 0; i < buf.length; i++) buf[i] = d[i * 4 + 3] / 255;
  const f = (i, sx, sy) => { const a = bil(buf, v.w, v.h, sx, sy) * 255; if (a > m[i]) m[i] = a; }, o = { buf, through: O.through, soft: false }; scatter(geoOf(C).F, v, [0, 0, v.w, v.h], o, f); if (O.sym) scatter(geoOf(C).F, viewOf(C, true), [0, 0, v.w, v.h], o, f); return m;
}

// ---------------------------------------------------------------- 塗りつぶし・グラデーション・図形
// 押した所と近い色の、つながった所。seam なら 絵の継ぎ目の向こう側へも続ける
function flood(C, i0, tol, contig, seam) {
  const R = flat(C), W = C.W, h = C.h, M = new Uint8Array(W * h), k0 = i0 * 4, r0 = R[k0], g0 = R[k0 + 1], b0 = R[k0 + 2], a0 = R[k0 + 3], F = geoOf(C).F, ins = F.ins, inA = ins[i0], ok = (i) => { const k = i * 4; return ins[i] === inA && Math.abs(R[k] - r0) <= tol && Math.abs(R[k + 1] - g0) <= tol && Math.abs(R[k + 2] - b0) <= tol && Math.abs(R[k + 3] - a0) <= Math.max(tol, 40); };
  if (!contig) { for (let i = 0; i < M.length; i++) if (ok(i)) M[i] = 255; return M; }
  const run = (s) => { const st = [s]; while (st.length) { const i = st.pop(); if (M[i]) continue; const y = Math.floor(i / W), y0 = y * W; let l = i, r = i; while (l > y0 && !M[l - 1] && ok(l - 1)) l--; while (r < y0 + W - 1 && !M[r + 1] && ok(r + 1)) r++; for (let j = l; j <= r; j++) M[j] = 255; for (const d of [-W, W]) { if (y + d / W < 0 || y + d / W >= h) continue; let on = false; for (let j = l + d; j <= r + d; j++) { const g1 = !M[j] && ok(j); if (g1 && !on) { st.push(j); on = true; } else if (!g1) on = false; } } } };
  run(i0); if (!seam || !inA) return M;
  const E = seams(F, geoOf(C).V), U = F.U, at = (L, t) => { const [a, b, c] = L; let x = U[a * 2] + (U[b * 2] - U[a * 2]) * t, y = U[a * 2 + 1] + (U[b * 2 + 1] - U[a * 2 + 1]) * t; const dx = U[c * 2] - x, dy = U[c * 2 + 1] - y, l = Math.hypot(dx, dy) || 1, z = Math.min(1.6, l * 0.4); x += (dx / l) * z; y += (dy / l) * z; return clamp(Math.floor(y), 0, h - 1) * W + clamp(Math.floor(x), 0, W - 1); };
  for (let it = 0; it < 12; it++) { let ch = false; for (const [A, B] of E) { const n = clamp(Math.ceil(Math.hypot(U[A[0] * 2] - U[A[1] * 2], U[A[0] * 2 + 1] - U[A[1] * 2 + 1]) / 3), 1, 60); for (let q0 = 0; q0 < n; q0++) { const t = (q0 + 0.5) / n, p = at(A, t), z = at(B, t), a = M[p] && ins[p], b = M[z] && ins[z]; if (a && !b && ok(z)) { run(z); ch = true; } else if (b && !a && ok(p)) { run(p); ch = true; } } } if (!ch) break; }
  return M;
}
function rangeMask(C, where, pt, range, e) {
  const h = where === "3d" ? pick3(pt.cx, pt.cy, O.through ? C.name : null) : null; if (where === "3d" && (!h || h.name !== C.name)) return null;
  const t = where === "3d" ? texelAt(C, h.uv) : { x: clamp(Math.floor(pt.x), 0, C.W - 1), y: clamp(Math.floor(pt.y), 0, C.h - 1) }; const i0 = t.y * C.W + t.x, F = geoOf(C).F;
  if (range === "near" || range === "same") return flood(C, i0, e.tol, range === "near", e.seam !== false);
  const m = new Uint8Array(C.W * C.h);
  if (range === "isl") { const isl = islands(F); let id = -1; eachTexel(F, (i, tt, a, b, c) => { if (i === i0 && id < 0 && a >= 0 && b >= 0 && c >= 0) id = isl[tt]; }, (tt) => { const a = F.T[tt * 3] * 2, b = F.T[tt * 3 + 1] * 2, c = F.T[tt * 3 + 2] * 2, U = F.U; return Math.min(U[a], U[b], U[c]) <= t.x + 1 && Math.max(U[a], U[b], U[c]) >= t.x && Math.min(U[a + 1], U[b + 1], U[c + 1]) <= t.y + 1 && Math.max(U[a + 1], U[b + 1], U[c + 1]) >= t.y; }); if (id < 0) return null; eachTexel(F, (i) => { m[i] = 255; }, (tt) => isl[tt] === id); return m; }
  m.fill(255); return m;
}
// 模様の濃さ(0〜1)。x, y は画素、p = 間隔
function patAt(kind, x, y, p, gap, ang) {
  if (ang) { const a = (ang * Math.PI) / 180, X = x * Math.cos(a) + y * Math.sin(a); y = -x * Math.sin(a) + y * Math.cos(a); x = X; } const w = 1 - gap / 100, aa = (d) => clamp(d + 0.5, 0, 1), md = (v) => v - Math.floor(v / p) * p;
  if (kind === "stripe") { const d = Math.abs(md(x) - p / 2); return aa((p * w) / 2 - d); } if (kind === "check") return (Math.floor(x / p) + Math.floor(y / p)) & 1 ? 1 : 0;
  if (kind === "gingham") { const a = md(x) < p * w ? 0.5 : 0, b = md(y) < p * w ? 0.5 : 0; return a + b; } if (kind === "grid") { const d = Math.min(md(x), p - md(x), md(y), p - md(y)); return aa((p * w) / 4 - d); }
  if (kind === "star") { const r = Math.floor(y / p), X = md(x + (r & 1 ? p / 2 : 0)) - p / 2, Y = md(y) - p / 2, a = Math.atan2(X, -Y), d = Math.hypot(X, Y), k = Math.abs(((a / (Math.PI * 2)) * 5 + 100) % 1 - 0.5) * 2, R = (p * w) / 2; return aa(R * (0.42 + 0.58 * Math.pow(1 - k, 1.4)) - d); }
  const r = Math.floor(y / p), X = md(x + (kind === "dots" && r & 1 ? p / 2 : 0)) - p / 2, Y = md(y) - p / 2; if (kind === "tile") return aa((p * w) / 2 - Math.max(Math.abs(X), Math.abs(Y))); return aa((p * w) / 2 - Math.hypot(X, Y));
}
function doFill(where, pt) {
  const C = S.C, F0 = O.fill; let m = rangeMask(C, where, pt, F0.range, F0); if (!m) { notify(T("塗る所が見つかりませんでした")); return; } if (F0.grow && /near|same/.test(F0.range)) m = growMask(m, C.W, C.h, F0.grow);
  const E = opStart(C, T("塗りつぶし")); if (!E) return; const [r, gr, b] = E.mask ? [255, 255, 255] : rgbOf(O.col), op = F0.op / 100, n = m.length;
  if (F0.kind !== "pat") { for (let i = 0; i < n; i++) if (m[i]) over(E, i, r, gr, b, op); }
  else if (F0.by === "uv") { const p = (F0.pitch * C.W) / 1024; for (let i = 0; i < n; i++) if (m[i]) { const a = patAt(F0.pat, i % C.W, Math.floor(i / C.W), p, F0.gap, F0.ang); if (a > 0) over(E, i, r, gr, b, a * op); } }
  else { // 体の上で同じ大きさ: 立体の位置から模様を決める(絵の継ぎ目でずれない)
    const G = geoOf(C), V = G.V, N = G.N, T0 = G.F.T, inv = S.o.node.matrixWorld.clone().invert().elements, p = F0.pitch / 1000, s = 1000; eachTexel(G.F, (i, t, a, b1, c) => { if (!m[i]) return; const A = T0[t * 3] * 3, B = T0[t * 3 + 1] * 3, Q = T0[t * 3 + 2] * 3, X = V[A] * a + V[B] * b1 + V[Q] * c, Y = V[A + 1] * a + V[B + 1] * b1 + V[Q + 1] * c, Z = V[A + 2] * a + V[B + 2] * b1 + V[Q + 2] * c, nx = Math.abs(N[A] * a + N[B] * b1 + N[Q] * c), nz = Math.abs(N[A + 2] * a + N[B + 2] * b1 + N[Q + 2] * c), x = inv[0] * X + inv[4] * Y + inv[8] * Z + inv[12], y = inv[1] * X + inv[5] * Y + inv[9] * Z + inv[13], z = inv[2] * X + inv[6] * Y + inv[10] * Z + inv[14]; const v = patAt(F0.pat, (nx > nz * 1.6 ? z : x) * s, y * s, p * s, F0.gap, F0.ang); if (v > 0) over(E, i, r, gr, b, v * op); }); }
  opEnd(E); addRecent(O.col);
}
function gradApply(E, where, p0, p1) {
  const C = E.C, G0 = O.grad, c1 = E.mask ? [255, 255, 255] : rgbOf(O.col), c2 = G0.to === "none" ? c1 : E.mask ? [255, 255, 255] : rgbOf(O.col2), op = G0.op / 100, dx = p1.x - p0.x, dy = p1.y - p0.y, L2 = dx * dx + dy * dy || 1, L = Math.sqrt(L2), clear = G0.to === "none" || E.mask;
  const put = (i, x, y) => { const X = x - p0.x, Y = y - p0.y; let t = clamp(G0.type === "rad" ? Math.hypot(X, Y) / L : (X * dx + Y * dy) / L2, 0, 1); const n = ((i * 7919) % 255) / 255 / 255 - 0.5 / 255; over(E, i, c1[0] + (c2[0] - c1[0]) * t + n * 255, c1[1] + (c2[1] - c1[1]) * t + n * 255, c1[2] + (c2[2] - c1[2]) * t + n * 255, op * (clear ? 1 - t : 1)); };
  if (where === "uv") { for (let y = 0, i = 0; y < C.h; y++) for (let x = 0; x < C.W; x++, i++) if (!E.sel || E.sel[i]) put(i, x + 0.5, y + 0.5); return; }
  const v = viewOf(C); scatter(geoOf(C).F, v, [-1e5, -1e5, 1e5, 1e5], { through: G0.thr || O.through, soft: false }, put);
}
// 絵(RGBA)を、なぞる面の四角 bb の所へ貼る。draw(x, 拡大率) が描く
function pasteOn(E, where, bb, draw, op) {
  const C = E.C, x0 = Math.floor(bb[0]) - 2, y0 = Math.floor(bb[1]) - 2, x1 = Math.ceil(bb[2]) + 2, y1 = Math.ceil(bb[3]) + 2, w = x1 - x0, h = y1 - y0; if (!(w > 0 && h > 0)) return; const ss = where === "uv" ? 1 : clamp(3600 / Math.max(w, h), 0.5, 3), c = mkCv(w * ss, h * ss), x = c.getContext("2d", RF); x.imageSmoothingQuality = "high"; x.scale(ss, ss); x.translate(-x0, -y0); draw(x);
  const cw = c.width, ch = c.height, d = x.getImageData(0, 0, cw, ch).data, o = new Float32Array(5), a0 = op / 100;
  if (where === "uv") { const ax = O.sym ? symAxis(C) : null; for (let y = Math.max(0, y0); y < Math.min(C.h, y1); y++) for (let z = Math.max(0, x0); z < Math.min(C.W, x1); z++) { const k = ((y - y0) * cw + z - x0) * 4; if (!d[k + 3]) continue; over(E, y * C.W + z, d[k], d[k + 1], d[k + 2], (d[k + 3] / 255) * a0); if (ax != null) { const m = Math.round(2 * ax - 1 - z); if (m >= 0 && m < C.W) over(E, y * C.W + m, d[k], d[k + 1], d[k + 2], (d[k + 3] / 255) * a0); } } return; }
  const f = (i, sx, sy, wt) => { sampleTo(d, cw, ch, (sx - x0) * ss - 0.5, (sy - y0) * ss - 0.5, o, 0); if (o[3] > 0.003) over(E, i, o[0] / o[3], o[1] / o[3], o[2] / o[3], o[3] * wt * a0); }, R = [x0, y0, x1, y1], op2 = { through: O.through, soft: O.soft }, F = geoOf(C).F;
  scatter(F, viewOf(C), R, op2, f); if (O.sym) scatter(F, viewOf(C, true), R, op2, f);
}
function shapeDraw(x, p0, p1, lw) {
  const s = O.shp, k = s.kind; x.fillStyle = O.col; x.strokeStyle = s.fill && s.line ? O.col2 : O.col; x.lineWidth = lw; x.lineCap = x.lineJoin = "round";
  if (k === "lineseg" || k === "arrow") { x.strokeStyle = O.col; x.beginPath(); x.moveTo(p0.x, p0.y); x.lineTo(p1.x, p1.y); x.stroke(); if (k === "arrow") { const a = Math.atan2(p1.y - p0.y, p1.x - p0.x), l = lw * 4; x.beginPath(); for (const q0 of [-0.45, 0.45]) { x.moveTo(p1.x, p1.y); x.lineTo(p1.x - Math.cos(a + q0) * l, p1.y - Math.sin(a + q0) * l); } x.stroke(); } return; }
  const X = Math.min(p0.x, p1.x), Y = Math.min(p0.y, p1.y), w = Math.max(1, Math.abs(p1.x - p0.x)), h = Math.max(1, Math.abs(p1.y - p0.y)); shapePath(x, { shape: k, x: X, y: Y, w, h, radius: s.round / 100, points: s.pts, pitch: 0.2, gap: 0.35 }); if (s.fill || !s.line) x.fill(); if (s.line) x.stroke();
}
function shapeApply(E, where, p0, p1) {
  const lw = Math.max(0.5, sizeIn(where, E.C, O.shp.lw, null)), m = O.shp.line || /lineseg|arrow/.test(O.shp.kind) ? lw * 5 + 2 : 1, bb = [Math.min(p0.x, p1.x) - m, Math.min(p0.y, p1.y) - m, Math.max(p0.x, p1.x) + m, Math.max(p0.y, p1.y) + m], bl = O.shp.fea ? sizeIn(where, E.C, O.shp.fea, null) : 0;
  if (bl) { bb[0] -= bl * 3; bb[1] -= bl * 3; bb[2] += bl * 3; bb[3] += bl * 3; } pasteOn(E, where, bb, (x) => { if (bl) x.filter = `blur(${bl}px)`; shapeDraw(x, p0, p1, lw); x.filter = "none"; }, O.shp.op);
}

// ---------------------------------------------------------------- 文字・画像を置いて動かす
const textFont = (o, px) => { const c = fontApi.css(o.font || fontApi.defaultKey?.() || ""); return `${c.fontStyle || "normal"} ${c.fontWeight || 700} ${px}px ${c.fontFamily || '"Hiragino Sans","Yu Gothic UI",Meiryo,"Noto Sans CJK JP",sans-serif'}`; };
function textCanvas() {
  const o = O.txt, px = 200, m = mkCv(4, 4).getContext("2d"), font = textFont(o, px), L = textLayout(m, o, px, font, o.wrap ? o.wrap * px * 10 : 0), k = Math.min(1, 3000 / Math.max(L.w, L.h)), c = mkCv(L.w * k, L.h * k), x = c.getContext("2d", RF); x.scale(k, k); x.translate(L.w / 2, L.h / 2); drawTextAt(x, o, L, font); c.__k = k; return c;
}
function newText() { return { ...TEXT_DEFAULTS, text: T("テキスト"), size: 0.08, color: O.col, stroke: "#ffffff", strokeWidth: 0, bg: "#000000", bgAlpha: 0, align: "center", ...(O.txt || {}) }; }
// 置く物: { kind, where, cx, cy(なぞる面の画素), w, h, r, cv }
function placeStart(kind, where, cx, cy, cv, w) {
  cancelPlace(); const C = S.C, E = opStart(C, T(kind === "text" ? "文字" : "画像"), { fresh: O.newL ? (kind === "text" ? String(O.txt.text).replace(/\s+/g, " ").slice(0, 16) : cv.__name || T("画像")) : null }); if (!E) return;
  S.place = { kind, where, cx, cy, w, h: (w * cv.height) / cv.width, r: 0, cv, E, cam: where === "3d" ? view3().key : "" }; placeApply(); layersSoon(); renderOpts(); drawOver();
}
const placeCorners = (P) => { const a = (P.r * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => [P.cx + ((x * P.w) / 2) * c - ((y * P.h) / 2) * s, P.cy + ((x * P.w) / 2) * s + ((y * P.h) / 2) * c]); };
let plRaf = 0;
function placeSoon() { if (!plRaf) plRaf = requestAnimationFrame(() => { plRaf = 0; if (S.place) { placeApply(); drawOver(); } }); }
function placeApply() {
  const P = S.place, E = P.E, K = placeCorners(P), xs = K.map((p) => p[0]), ys = K.map((p) => p[1]); opReset(E); clearCov(E);
  pasteOn(E, P.where, [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], (x) => { x.save(); x.translate(P.cx, P.cy); x.rotate((P.r * Math.PI) / 180); x.scale(P.fx ? -1 : 1, P.fy ? -1 : 1); x.drawImage(P.cv, -P.w / 2, -P.h / 2, P.w, P.h); x.restore(); }, O.img.op); opFlush(E);
}
function commitPlace() { const P = S.place; if (!P) return; if (plRaf) { cancelAnimationFrame(plRaf); plRaf = 0; placeApply(); } S.place = null; if (!opEnd(P.E)) { opReset(P.E); composeAll(P.E.C); } renderOpts(); layersSoon(); drawOver(); }
function cancelPlace() { const P = S.place; if (!P) return; if (plRaf) { cancelAnimationFrame(plRaf); plRaf = 0; } S.place = null; opCancel(P.E); renderOpts(); drawOver(); }
function placeText(where, pt) { O.txt = newText(); saveO(); const cv = textCanvas(), px = O.txt.size * (where === "uv" ? S.C.W : Math.min(view3().w, view3().h) * 0.6); placeStart("text", where, pt.x, pt.y, cv, (cv.width / cv.__k) * (px / 200)); }
function retext() { const P = S.place; if (P?.kind !== "text") return; const cv = textCanvas(), k = P.w / (P.cv.width / P.cv.__k); P.cv = cv; P.w = (cv.width / cv.__k) * k; P.h = (cv.height / cv.__k) * k; placeSoon(); }
async function loadImage(blob, name = "") { const u = URL.createObjectURL(blob); try { const im = new Image(); im.src = u; await im.decode(); const k = Math.min(1, 4096 / Math.max(im.naturalWidth, im.naturalHeight)), c = mkCv(im.naturalWidth * k, im.naturalHeight * k), x = c.getContext("2d", RF); x.imageSmoothingQuality = "high"; x.drawImage(im, 0, 0, c.width, c.height); c.__name = name.replace(/\.[^.]+$/, "").slice(0, 24); return c; } catch { notify(T("画像を読み込めませんでした: {0}", name), "error"); return null; } finally { URL.revokeObjectURL(u); } }
async function putImage(blob, name, where = null, pt = null) {
  const cv = await loadImage(blob, name); if (!cv || !S.on) return; setTool("image", true); const w = where || (winOn("uv") ? S.lastWhere || "3d" : "3d"), ref = w === "uv" ? [S.C.W, S.C.h] : [view3().w, view3().h];
  // 塗る絵とほぼ同じ大きさ・同じ縦横比の画像は、絵ぜんぶにぴったり重ねる(外で塗った絵を戻すとき)
  const same = Math.abs(cv.width / cv.height - S.C.W / S.C.h) < 0.01 && cv.width >= 1000; if (same && !where) { placeStart("image", "uv", S.C.W / 2, S.C.h / 2, cv, S.C.W); openWin("uv"); return; }
  const k = Math.min((ref[0] * 0.35) / cv.width, (ref[1] * 0.35) / cv.height); placeStart("image", w, pt ? pt.x : ref[0] / 2, pt ? pt.y : ref[1] / 2, cv, cv.width * k);
}
function pickImage() { const f = document.createElement("input"); f.type = "file"; f.accept = "image/*"; f.onchange = () => { const x = f.files?.[0]; if (x) putImage(x, x.name); }; f.click(); }

// ---------------------------------------------------------------- 移動・変形(選んだレイヤー)
function layBox(C, l) {
  if (l.__bx) return l.__bx; const N = 256, d = D.paintFlatten(null, N, N, [{ ...l, w: null, t: [0, 0, 1, 0], fl: null, o: 1, c: 0, m: "", v: 1, mk: null, adj: null }], spec().paintImg, true, spec().paintSel).getContext("2d", RF).getImageData(0, 0, N, N).data;
  let x0 = N, y0 = N, x1 = -1, y1 = -1; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (d[(y * N + x) * 4 + 3] > 8) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } if (x1 < 0) return null; const b = [x0 / N, y0 / N, (x1 + 1) / N, (y1 + 1) / N]; Object.defineProperty(l, "__bx", { value: b, enumerable: false, configurable: true }); return b;
}
// レイヤーの四隅(絵の画素)と、変形の式
function moveInfo(C) {
  const l = curL(C); if (!l || l.k) return null; const b = l.wb || layBox(C, l); if (!b) return null; const [cu, cv] = D.layPivot(l), W = C.W, h = C.h, [dx = 0, dy = 0, sc = 1, rt = 0] = l.t || [], [fx, fy] = l.fl || [0, 0], a = (rt * Math.PI) / 180;
  const f = (u, v) => { const X = (u - cu) * W * sc * (fx ? -1 : 1), Y = (v - cv) * h * sc * (fy ? -1 : 1); return [(cu + dx) * W + X * Math.cos(a) - Y * Math.sin(a), (cv + dy) * h + X * Math.sin(a) + Y * Math.cos(a)]; };
  const pre = [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].map(([u, v], i) => [u + (l.w?.[i]?.[0] || 0), v + (l.w?.[i]?.[1] || 0)]); return { l, b, pre, K: pre.map(([u, v]) => f(u, v)), cu, cv, dx, dy, sc, rt, fx, fy };
}
function moveDrag(C, m, e, x, y, d) { // m = 始めた時の moveInfo、d = { mode, i, x0, y0 }
  const l = curL(C), W = C.W, h = C.h, cen = [m.K.reduce((a, p) => a + p[0], 0) / 4, m.K.reduce((a, p) => a + p[1], 0) / 4]; if (!l) return; let { dx, dy, sc, rt } = m;
  if (d.mode === "in") { dx += (x - d.x0) / W; dy += (y - d.y0) / h; if (e.shiftKey) { if (Math.abs(x - d.x0) > Math.abs(y - d.y0)) dy = m.dy; else dx = m.dx; } l.t = [dx, dy, sc, rt]; }
  else if (d.mode === "free" || d.mode === "side") {
    const a = (-rt * Math.PI) / 180, X = (x - d.x0) / sc, Y = (y - d.y0) / sc, u = ((X * Math.cos(a) - Y * Math.sin(a)) * (m.fx ? -1 : 1)) / W, v = ((X * Math.sin(a) + Y * Math.cos(a)) * (m.fy ? -1 : 1)) / h; l.wb = m.b; const w = (m.l0w || [[0, 0], [0, 0], [0, 0], [0, 0]]).map((z) => [...z]);
    for (const i of d.mode === "free" ? [d.i] : [d.i, (d.i + 1) % 4]) { w[i][0] += d.mode === "side" && !e.shiftKey ? (d.i % 2 ? u : 0) : u; w[i][1] += d.mode === "side" && !e.shiftKey ? (d.i % 2 ? 0 : v) : v; } l.w = w;
  } else {
    if (d.mode === "rot") { rt = m.rt + ((Math.atan2(y - cen[1], x - cen[0]) - Math.atan2(d.y0 - cen[1], d.x0 - cen[0])) * 180) / Math.PI; if (e.shiftKey) rt = Math.round(rt / 15) * 15; rt = ((rt + 540) % 360) - 180; } else sc = clamp((m.sc * Math.hypot(x - cen[0], y - cen[1])) / Math.max(1, Math.hypot(d.x0 - cen[0], d.y0 - cen[1])), 0.02, 20);
    l.t = keepCenter(m, W, h, sc, rt);
  }
  l.t = l.t.map((z) => +z.toFixed(5));
}
// 絵のまん中の位置を変えずに、大きさ・回転だけ変える
function keepCenter(m, W, h, sc, rt) {
  const c = [m.pre.reduce((a, p) => a + p[0], 0) / 4, m.pre.reduce((a, p) => a + p[1], 0) / 4], P = (s, r) => { const a = (r * Math.PI) / 180, X = (c[0] - m.cu) * W * s * (m.fx ? -1 : 1), Y = (c[1] - m.cv) * h * s * (m.fy ? -1 : 1); return [X * Math.cos(a) - Y * Math.sin(a), X * Math.sin(a) + Y * Math.cos(a)]; }, p0 = P(m.sc, m.rt), p1 = P(sc, rt); return [m.dx + (p0[0] - p1[0]) / W, m.dy + (p0[1] - p1[1]) / h, sc, rt];
}
let mvRaf = 0; const moveSoon = (C) => { if (!mvRaf) mvRaf = requestAnimationFrame(() => { mvRaf = 0; composeAll(C); drawOver(); }); };
function moveCmd(c) {
  const C = S.C, m = moveInfo(C); if (!m) { notify(T("絵のレイヤーを選んでください")); return; } if (m.l.lk) { notify(T("ロックしたレイヤーには塗れません"), "warn"); return; } const it = begin(C, T("移動・変形")), l = m.l;
  if (c === "fx" || c === "fy") { const f = [...(l.fl || [0, 0])], i = c === "fx" ? 0 : 1; f[i] = f[i] ? 0 : 1; const m2 = { ...m, [i ? "fy" : "fx"]: f[i] }; const p = (mm) => { const z = [mm.pre.reduce((a, p1) => a + p1[0], 0) / 4 - m.cu, mm.pre.reduce((a, p1) => a + p1[1], 0) / 4 - m.cv], a = (m.rt * Math.PI) / 180, X = z[0] * C.W * m.sc * (mm.fx ? -1 : 1), Y = z[1] * C.h * m.sc * (mm.fy ? -1 : 1); return [X * Math.cos(a) - Y * Math.sin(a), X * Math.sin(a) + Y * Math.cos(a)]; }, a = p(m), b = p(m2); l.fl = f; l.t = [m.dx + (a[0] - b[0]) / C.W, m.dy + (a[1] - b[1]) / C.h, m.sc, m.rt]; }
  else if (c === "r90" || c === "l90") l.t = keepCenter(m, C.W, C.h, m.sc, ((m.rt + (c === "r90" ? 90 : -90) + 540) % 360) - 180);
  else if (c === "reset") { l.t = [0, 0, 1, 0]; delete l.w; delete l.wb; delete l.fl; } composeAll(C); commit(it, C); renderOpts(); drawOver();
}

// ---------------------------------------------------------------- 色を取る
function pickColor(where, pt) {
  let c = null; if (where === "3d") { const h = pick3(pt.cx, pt.cy); if (!h) return; const has = S.cs.has(h.name), C = getCtx(h.name); if (!C) return; const t = texelAt(C, h.uv), f = flat(C); c = [f[t.i * 4], f[t.i * 4 + 1], f[t.i * 4 + 2]]; if (!has && h.name !== S.C.name) dropCtxQuiet(h.name); }
  else { const C = S.C, x = Math.floor(pt.x), y = Math.floor(pt.y); if (x < 0 || y < 0 || x >= C.W || y >= C.h) return; const f = flat(C), i = (y * C.W + x) * 4; c = [f[i], f[i + 1], f[i + 2]]; }
  setCol(hexOf(...c));
}
function dropCtxQuiet(n) { const C = S.cs.get(n); if (!C || C.L.length) return; dropCtx(n); if (!D.paintLayers(spec().paint?.[n]).length && C.tx.userData.ovl) { S.o.node.traverse((m) => { if (m.isMesh) for (const m2 of [].concat(m.material)) if (m2?.name === n && m2.uniforms?.ccaPaintOn) m2.uniforms.ccaPaintOn.value = 0; }); } }

// ---------------------------------------------------------------- 画面(3D・2D)と操作
const uvBox = () => q("[data-tx=uvw]"), dprOf = () => Math.min(2, window.devicePixelRatio || 1);
function uvFit() { const b = uvBox(), C = S.C; if (!b?.clientWidth || !C) return; const z = Math.min(b.clientWidth / C.W, b.clientHeight / C.h) * 0.96; S.uz = z; S.ux = (b.clientWidth - C.W * z) / 2; S.uy = (b.clientHeight - C.h * z) / 2; S.fit = true; uvSoon(); renderZoom(); }
function uvZoom(f, cx = null, cy = null) { const b = uvBox(); cx ??= b.clientWidth / 2; cy ??= b.clientHeight / 2; const mn = Math.min(b.clientWidth / S.C.W, b.clientHeight / S.C.h) * 0.4, z = clamp(S.uz * f, mn, 40), k = z / S.uz; S.ux = cx - (cx - S.ux) * k; S.uy = cy - (cy - S.uy) * k; S.uz = z; S.fit = false; uvSoon(); renderZoom(); drawOver(); }
let uvR = 0, uvCost = 0; function uvSoon(C = null, r = null) { if (r && C === S.C) S.ud.push(r); else S.uAll = true; if (uvR || !S.on || !winOn("uv")) return; const run = () => { uvR = 0; const t = performance.now(); drawUV(); uvCost = performance.now() - t; }; uvR = 1; if (uvCost > 25 && S.drag?.where === "3d") setTimeout(run, uvCost * 3); else requestAnimationFrame(run); }
const LN = { k: "", cv: null, p: null, pk: "" };
function drawUV() {
  const cv = q("[data-tx=uv]"), b = uvBox(), C = S.C; if (!cv || !C || !b.clientWidth || !S.on) return; const r = dprOf(), w = Math.round(b.clientWidth * r), h = Math.round(b.clientHeight * r); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  if (!S.uz) uvFit(); const x = cv.getContext("2d", RF), z = S.uz * r, X = S.ux * r, Y = S.uy * r, D0 = S.ud, all = S.uAll, uk = [C.name, w, h, X, Y, z].join(); S.ud = []; S.uAll = false; x.setTransform(1, 0, 0, 1, 0, 0);
  // 塗っただけのときは、変わった所だけを描き直す
  let bx = [0, 0, w, h]; if (!all && S.uk === uk && D0.length) { bx = [Math.max(0, Math.floor(X + Math.min(...D0.map((r) => r[0])) * z) - 3), Math.max(0, Math.floor(Y + Math.min(...D0.map((r) => r[1])) * z) - 3), Math.min(w, Math.ceil(X + Math.max(...D0.map((r) => r[2])) * z) + 3), Math.min(h, Math.ceil(Y + Math.max(...D0.map((r) => r[3])) * z) + 3)]; if (bx[2] <= bx[0] || bx[3] <= bx[1]) return; } S.uk = uk;
  x.save(); x.beginPath(); x.rect(bx[0], bx[1], bx[2] - bx[0], bx[3] - bx[1]); x.clip(); try { drawUV1(x, C, z, w, h, X, Y, bx); } finally { x.restore(); }
}
function drawUV1(x, C, z, w, h, X, Y, bx) {
  x.fillStyle = "#23272e"; x.fillRect(bx[0], bx[1], bx[2] - bx[0], bx[3] - bx[1]);
  const x0 = Math.max(bx[0] - 4, 0, X), y0 = Math.max(bx[1] - 4, 0, Y), x1 = Math.min(bx[2] + 4, w, X + C.W * z), y1 = Math.min(bx[3] + 4, h, Y + C.h * z); if (x1 <= x0 || y1 <= y0) return;
  if (!S.chk) { const c = mkCv(20, 20), k = c.getContext("2d"); k.fillStyle = "#6b7280"; k.fillRect(0, 0, 20, 20); k.fillStyle = "#565d69"; k.fillRect(0, 0, 10, 10); k.fillRect(10, 10, 10, 10); S.chk = c; } x.fillStyle = x.createPattern(S.chk, "repeat"); x.fillRect(x0, y0, x1 - x0, y1 - y0);
  // 見えている所だけを切り出して拡大・縮小する
  const sx = (x0 - X) / z, sy = (y0 - Y) / z, sw = (x1 - x0) / z, sh = (y1 - y0) / z; x.imageSmoothingEnabled = z < 3; x.imageSmoothingQuality = "low"; if (C.ovl && !O.hideBase) { const bc = baseCv(C); if (bc) drawHalf(x, bc, z, sx, sy, sw, sh, x0, y0, x1 - x0, y1 - y0); } drawHalf(x, C.comp, z, sx, sy, sw, sh, x0, y0, x1 - x0, y1 - y0); partUV(x, sx, sy, sw, sh, x0, y0, x1 - x0, y1 - y0);
  if (O.uvLine) { const F = geoOf(C).F, pk = C.name + C.fkey; if (LN.pk !== pk) { const P = new Path2D(), Q = new Path2D(), U = F.U, seen = new Map(), by = new Map(), no = new Int32Array(F.nv); let len = 0; for (let i = 0; i < F.nv; i++) { const k = Math.round(U[i * 2] / 2) * 1e5 + Math.round(U[i * 2 + 1] / 2), e = by.get(k); if (e === undefined) { by.set(k, i); no[i] = i; } else no[i] = e; } for (let t = 0; t < F.nt; t++) for (let k = 0; k < 3; k++) { const a = no[F.T[t * 3 + k]], c = no[F.T[t * 3 + ((k + 1) % 3)]], id = a < c ? a * F.nv + c : c * F.nv + a; if (a === c) continue; const e = seen.get(id); if (e) { e[2]++; continue; } seen.set(id, [a, c, 1]); len += Math.hypot(U[a * 2] - U[c * 2], U[a * 2 + 1] - U[c * 2 + 1]); P.moveTo(U[a * 2], U[a * 2 + 1]); P.lineTo(U[c * 2], U[c * 2 + 1]); } const Z = useOf(C), on = (px, py) => { px = Math.floor(px); py = Math.floor(py); return px >= 0 && py >= 0 && px < C.W && py < C.h && Z[py * C.W + px]; }, gp = Math.max(3, C.W / 1024); /* まとまりの中の切れ目(両側に絵がある所)には、線を引かない */ for (const [a, c, n] of seen.values()) if (n === 1) { const ex = U[c * 2] - U[a * 2], ey = U[c * 2 + 1] - U[a * 2 + 1], el = Math.hypot(ex, ey) || 1, mx = (U[a * 2] + U[c * 2]) / 2, my = (U[a * 2 + 1] + U[c * 2 + 1]) / 2, ox = (-ey / el) * gp, oy = (ex / el) * gp; let all = true; for (const q of [1, 2, 3, 4]) if (!on(mx + ox * q, my + oy * q) || !on(mx - ox * q, my - oy * q)) { all = false; break; } if (all) continue; Q.moveTo(U[a * 2], U[a * 2 + 1]); Q.lineTo(U[c * 2], U[c * 2 + 1]); } LN.rim = Q; LN.len = len / (seen.size || 1); LN.p = P; LN.pk = pk; LN.k = ""; }
    const k = [pk, w, h, X.toFixed(1), Y.toFixed(1), z.toFixed(5)].join(); if (LN.k !== k) { LN.cv ||= mkCv(4, 4); LN.cv.width = w; LN.cv.height = h; const l = LN.cv.getContext("2d", RF); l.setTransform(z, 0, 0, z, X, Y); l.lineWidth = 1 / z; l.strokeStyle = "rgba(90,210,255,.38)"; if (LN.len * S.uz < 7) { l.strokeStyle = "rgba(90,210,255,.75)"; l.stroke(LN.rim); } else l.stroke(LN.p); /* 線どうしが 7px より近いときは、絵が見えなくなるので、つながりのふちだけにする */ LN.k = k; } x.drawImage(LN.cv, bx[0], bx[1], bx[2] - bx[0], bx[3] - bx[1], bx[0], bx[1], bx[2] - bx[0], bx[3] - bx[1]); }
  gapCover(x, sx, sy, sw, sh, x0, y0, x1 - x0, y1 - y0); partCover(x, sx, sy, sw, sh, x0, y0, x1 - x0, y1 - y0);
}
let ovR = 0; function drawOver() { if (!ovR && S.on) ovR = requestAnimationFrame(() => { ovR = 0; if (S.on) { over1("3d"); over1("uv"); } }); }
function over1(where) {
  const cv = q(where === "uv" ? "[data-tx=ou]" : "[data-tx=o3]"), b = cv?.parentElement; if (!b?.clientWidth || !S.C) return; const r = dprOf(), w = Math.round(b.clientWidth * r), h = Math.round(b.clientHeight * r); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const x = cv.getContext("2d"), C = S.C; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, w, h); x.setTransform(r, 0, 0, r, 0, 0);
  const css = where === "uv" ? (X, Y) => [S.ux + X * S.uz, S.uy + Y * S.uz] : (X, Y) => { const k = kOf(); return [X / k, Y / k]; }, two = (fn, lw = 1) => { x.lineWidth = lw + 2; x.strokeStyle = "rgba(0,0,0,.55)"; x.beginPath(); fn(); x.stroke(); x.lineWidth = lw; x.strokeStyle = "#fff"; x.beginPath(); fn(); x.stroke(); }, poly = (P) => { P.forEach((p, i) => (i ? x.lineTo(...p) : x.moveTo(...p))); x.closePath(); }, box = (p, f = "#fff") => { x.fillStyle = f; x.strokeStyle = "#2b6fd6"; x.lineWidth = 1.5; x.beginPath(); x.rect(p[0] - 5, p[1] - 5, 10, 10); x.fill(); x.stroke(); };
  if (where === "uv" && C.antP) { x.save(); x.translate(S.ux, S.uy); x.scale(S.uz, S.uz); x.lineWidth = 2.4 / S.uz; x.strokeStyle = "rgba(0,0,0,.8)"; x.stroke(C.antP); x.lineWidth = 1.3 / S.uz; x.strokeStyle = "#fff"; x.setLineDash([6 / S.uz, 5 / S.uz]); x.stroke(C.antP); x.restore(); }
  if (O.sym && where === "uv") { const ax = symAxis(C); if (ax != null) { const [X] = css(ax, 0); x.strokeStyle = "rgba(255,95,170,.85)"; x.lineWidth = 1.2; x.beginPath(); x.moveTo(X, S.uy); x.lineTo(X, S.uy + C.h * S.uz); x.stroke(); } }
  if (O.sym && where === "3d") { const n = S.o.node, hd = n.userData.dj?.head; if (hd) { const V = new THREE.Vector3(), P = (o) => { o.getWorldPosition(V); V.project(g.cam); return [((V.x + 1) / 2) * g.vw, ((1 - V.y) / 2) * g.vh]; }, L = ["hips", "spine", "chest", "neck", "head"].map((k) => n.userData.dj[k]).filter(Boolean).map(P); V.set(0, 0.24, 0).applyMatrix4(hd.matrixWorld).project(g.cam); L.push([((V.x + 1) / 2) * g.vw, ((1 - V.y) / 2) * g.vh]); if (L.length > 1) { x.strokeStyle = "rgba(255,95,170,.6)"; x.lineWidth = 1.2; x.setLineDash([4, 4]); x.beginPath(); L.forEach((p, i) => (i ? x.lineTo(...p) : x.moveTo(...p))); x.stroke(); x.setLineDash([]); } } }
  const P = S.place; if (P && P.where === where) { const K = placeCorners(P).map((p) => css(...p)); two(() => poly(K), 1.2); K.forEach((p) => box(p)); const R = rotKnob(K); two(() => { x.moveTo(...R.a); x.lineTo(...R.b); }); x.fillStyle = "#ffd24d"; x.beginPath(); x.arc(...R.b, 6, 0, 7); x.fill(); x.stroke(); }
  if (O.tool === "move" && where === "uv" && !P) { const m = moveInfo(C); if (m) { const K = m.K.map((p) => css(...p)); two(() => poly(K), 1.2); K.forEach((p) => box(p)); for (let i = 0; i < 4; i++) box([(K[i][0] + K[(i + 1) % 4][0]) / 2, (K[i][1] + K[(i + 1) % 4][1]) / 2], "#9fd0ff"); const R = rotKnob(K); two(() => { x.moveTo(...R.a); x.lineTo(...R.b); }); x.fillStyle = "#ffd24d"; x.beginPath(); x.arc(...R.b, 6, 0, 7); x.fill(); x.stroke(); } }
  const d = S.drag; if (d && d.where === where) {
    if (d.type === "marq") { x.setLineDash([5, 4]); two(() => { if (d.kind === "lasso") d.pts.forEach((p, i) => (i ? x.lineTo(p.cx, p.cy) : x.moveTo(p.cx, p.cy))); else { const X = Math.min(d.p0.cx, d.p1.cx), Y = Math.min(d.p0.cy, d.p1.cy), W = Math.abs(d.p1.cx - d.p0.cx), Hh = Math.abs(d.p1.cy - d.p0.cy); if (d.kind === "ell") x.ellipse(X + W / 2, Y + Hh / 2, W / 2, Hh / 2, 0, 0, 7); else x.rect(X, Y, W, Hh); } }); x.setLineDash([]); }
    if (d.type === "grad") { two(() => { x.moveTo(d.p0.cx, d.p0.cy); x.lineTo(d.p1.cx, d.p1.cy); }, 1.5); for (const [p, c] of [[d.p0, O.col], [d.p1, O.grad.to === "none" ? "#ffffff00" : O.col2]]) { x.fillStyle = c; x.strokeStyle = "#fff"; x.lineWidth = 2; x.beginPath(); x.arc(p.cx, p.cy, 6, 0, 7); x.fill(); x.stroke(); } }
  }
  linkDraw(x, where, css); const v = S.hover, t = O.tool; if (!v || v.where !== where || S.nav || (P && t !== "brush")) return; const cross = (X, Y, l = 8) => two(() => { x.moveTo(X - l, Y); x.lineTo(X + l, Y); x.moveTo(X, Y - l); x.lineTo(X, Y + l); });
  if (t === "stamp" && S.clone) { const cl = S.clone, sameW = cl.where === where; if (cl.off && cl.off.where === where && !v.alt) { const [X, Y] = clonePos(cl, v.x, v.y); if (sameW) cross(...(where === "uv" ? css(X, Y) : [X / cl.k, Y / cl.k])); } else if (sameW) cross(...(where === "uv" ? css(cl.x, cl.y) : [cl.x / cl.k, cl.y / cl.k])); }
  if (/^(brush|erase|retouch|stamp)$/.test(t) || (t === "sel" && O.sel.kind === "brush")) { if (t === "stamp" && v.alt) { cross(v.cx, v.cy); return; } const s = v.r, B = t === "brush" ? curBrush() : null; two(() => { if (B && B.roundness < 100 && !B.follow) x.ellipse(v.cx, v.cy, s, (s * B.roundness) / 100, (B.angle * Math.PI) / 180, 0, 7); else x.arc(v.cx, v.cy, Math.max(1, s), 0, 7); }); if (s < 4) cross(v.cx, v.cy, 6); }
  else if (t === "pick" || v.ctrl) { cross(v.cx, v.cy, 7); } else if (/^(fill|grad|shape|text|sel)$/.test(t)) cross(v.cx, v.cy, 7);
}
function rotKnob(K) { const a = [(K[0][0] + K[1][0]) / 2, (K[0][1] + K[1][1]) / 2], c = [(K[0][0] + K[2][0]) / 2, (K[0][1] + K[2][1]) / 2], l = Math.hypot(a[0] - c[0], a[1] - c[1]) || 1; return { a, b: [a[0] + ((a[0] - c[0]) / l) * 26, a[1] + ((a[1] - c[1]) / l) * 26] }; }
const kOf = () => Math.min(Math.min(2, window.devicePixelRatio || 1), Math.sqrt(2.2e6 / (g.vw * g.vh)));
function ptOf(e, where) {
  const cv = q(where === "uv" ? "[data-tx=ou]" : "[data-tx=o3]"), R = cv.getBoundingClientRect(), cx = e.clientX - R.left, cy = e.clientY - R.top, k = where === "uv" ? 0 : kOf(), pr = e.pointerType === "pen" ? clamp(e.pressure || 0.02, 0.02, 1) : 1;
  return { cx, cy, x: where === "uv" ? (cx - S.ux) / S.uz : cx * k, y: where === "uv" ? (cy - S.uy) / S.uz : cy * k, pr, shift: e.shiftKey, alt: e.altKey };
}
// 視点の操作
let lowT = 0; const navLow = (on) => { clearTimeout(lowT); if (on) { if (!g.navLow && (window.devicePixelRatio || 1) > 1) { g.navLow = true; H.applyLow(); } } else if (g.navLow) lowT = setTimeout(() => { g.navLow = false; if (S.on) H.applyLow(); }, 160); };
function navStart(e, where, kind) { if (where === "3d") navLow(true); const a = H.camAngles(); S.nav = { where, kind, x: e.clientX, y: e.clientY, az: a.az, el: a.el, dist: a.dist, ux: S.ux, uy: S.uy }; }
function navMove(e) {
  const n = S.nav, dx = e.clientX - n.x, dy = e.clientY - n.y; if (n.where === "uv") { S.ux = n.ux + dx; S.uy = n.uy + dy; uvSoon(); drawOver(); return; }
  if (n.kind === "rot") { H.setCam(n.az - dx * 0.45, clamp(n.el + dy * 0.45, -88, 88), n.dist); } else { pan3(dx, dy); n.x = e.clientX; n.y = e.clientY; } camMoved();
}
function pan3(dx, dy) { const c = g.cam, t = g.oc.target, d = c.position.distanceTo(t), u = (2 * d * Math.tan((c.fov * Math.PI) / 360)) / g.vh, X = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 0), Y = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 1), v = X.multiplyScalar(-dx * u).add(Y.multiplyScalar(dy * u)); c.position.add(v); t.add(v); c.updateMatrixWorld(); H.need(); }
function zoom3(f, cx = g.vw / 2, cy = g.vh / 2) { const c = g.cam, t = g.oc.target, d0 = c.position.distanceTo(t), h = pick3(cx, cy), d = clamp(d0 * f, 0.03, 60); if (h) { const v = h.p.clone().sub(t).multiplyScalar(1 - d / d0); t.add(v); c.position.add(v); } const a = H.camAngles(); H.setCam(a.az, a.el, d); camMoved(); }
let camT = 0; function camMoved() { drawOver(); clearTimeout(camT); if (S.place?.where === "3d") camT = setTimeout(() => { if (S.place) placeSoon(); }, 120); else camT = setTimeout(() => { if (S.on && !S.nav && !S.drag && g.vw > 4) { view3(); if (S.C) viewOf(S.C); } }, 180); }
// 上と下の窓に、頭や足が隠れないように、少し引いて見る
function roomy() { if (g.vw < 900) return; const a = H.camAngles(); H.setCam(a.az, a.el, a.dist * 1.28); }
function lookAt(k) {
  if (k === "face") { const hd = S.o.node.userData.dj?.head; if (!hd) return; const p = hd.getWorldPosition(new THREE.Vector3()), s = S.o.node.scale.x || 1; g.oc.target.set(p.x, p.y + 0.06 * s, p.z); const a = Math.atan2(S.o.node.matrixWorld.elements[8], S.o.node.matrixWorld.elements[10]) * (180 / Math.PI); H.setCam(a, 2, 0.72 * s); }
  else { const a0 = Math.atan2(S.o.node.matrixWorld.elements[8], S.o.node.matrixWorld.elements[10]) * (180 / Math.PI), A = H.camAngles(); if (k === "all") { H.fitTo([S.o]); roomy(); } else { const a = { front: 0, back: 180, left: 90, right: -90 }[k]; H.setCam(a0 + a, 4, A.dist); } }
  camMoved();
}
const ptrs = new Map();
function down(e, where) {
  ui.focus({ preventScroll: true }); e.preventDefault(); const cv = e.currentTarget; try { cv.setPointerCapture(e.pointerId); } catch { } ptrs.set(e.pointerId, e); S.lastWhere = where;
  if (e.pointerType === "touch" && ptrs.size === 2) { dragCancel(); const [a, b] = [...ptrs.values()]; S.nav = null; S.pinch = { where, d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 }; return; } if (S.pinch) return;
  const t = O.tool, p = ptOf(e, where), mod = e.ctrlKey || e.metaKey, free = S.space || t === "view" || (O.lmb && where === "3d" && !S.place) || (e.altKey && t !== "stamp" && t !== "sel");
  if (e.button === 1) { navStart(e, where, e.shiftKey ? "pan" : "rot"); return; } if (e.button === 2) { navStart(e, where, "pan"); return; } if (e.button !== 0) return;
  if (free) { navStart(e, where, e.shiftKey ? "pan" : "rot"); return; }
  if (S.place) { const P = S.place, K = P.where === where ? placeCorners(P).map((c) => (where === "uv" ? [S.ux + c[0] * S.uz, S.uy + c[1] * S.uz] : [c[0] / kOf(), c[1] / kOf()])) : null, m = K && hitBox(K, p); if (!m) { commitPlace(); return; } S.drag = { type: "place", where, m, p0: p, s: { cx: P.cx, cy: P.cy, w: P.w, h: P.h, r: P.r } }; return; }
  if (mod || t === "pick") { S.drag = { type: "pick", where }; pickColor(where, p); return; }
  let C = S.C, hit = null; const area = t === "grad" || t === "shape" || (t === "sel" && /rect|ell|lasso/.test(O.sel.kind));
  if (where === "3d") {
    hit = pick3(p.cx, p.cy, O.through ? C.name : null); if (!hit && !area) { navStart(e, where, "rot"); return; }
    if (hit && hit.name !== C.name && t !== "move") { if (O.auto) { if (!setCtx(hit.name)) return; C = S.C; } else if (!area) { notify(T("ここは別の絵です。塗る絵を「{0}」に切り替えるか、「さわった絵に切り替える」を入れてください", H.texLabel(S.o, hit.name))); return; } }
  }
  if (t === "stamp" && e.altKey) { setClone(where, p); return; }
  if (/^(brush|erase|retouch|stamp)$/.test(t) || (t === "sel" && O.sel.kind === "brush")) {
    const L = S.last[where]; if (e.shiftKey && t !== "sel" && L && L.C === C.name) { const K = strokeStart(where, t, { ...L.p, pr: p.pr }, hit); if (!K) return; K.B.smooth = 0; S.drag = { type: "stroke", K, where }; strokePoint(K, p); S.last[where] = { C: C.name, p }; frameSoon(); return; }
    const K = strokeStart(where, t, p, hit); if (!K) return; S.drag = { type: "stroke", K, where }; S.last[where] = { C: C.name, p }; frameSoon(); return;
  }
  if (t === "fill") { busyRun(() => doFill(where, p)); return; }
  if (t === "text") { placeText(where, p); return; } if (t === "image") { pickImage(); return; }
  if (t === "sel") { const k = O.sel.kind, op = selOp(e); if (k === "part") { const R = partNow(C); if (!R) { partRun(); notify(T("パーツを調べています…")); return; } let id = 0; const a = where === "3d" ? texelAt(C, hit.uv) : p, i = Math.floor((a.x * R.mw) / C.W), j = Math.floor((a.y * R.mh) / C.h); if (i >= 0 && j >= 0 && i < R.mw && j < R.mh && R.fm[j * R.mw + i]) id = R.id[R.fm[j * R.mw + i] - 1]; if (id) { const z = O.partGo; O.partGo = z && where === "uv"; partPick([id], op === "add" || op === "sub"); O.partGo = z; } return; }
    if (k === "wand" || k === "isl") { busyRun(() => { const m = rangeMask(C, where, p, k === "isl" ? "isl" : O.sel.contig ? "near" : "same", O.sel); if (m) applySel(C, m, op, T(k === "isl" ? "島を選択" : "近い色を選択")); }); return; } S.drag = { type: "marq", kind: k, where, p0: p, p1: p, pts: [p], op }; return; }
  if (t === "grad" || t === "shape") { const E = opStart(C, T(t === "grad" ? "グラデーション" : "図形"), { fresh: t === "shape" && O.newL ? T(SHP.find((s) => s[0] === O.shp.kind)?.[1] || "図形") : null }); if (!E) return; S.drag = { type: t, where, E, p0: p, p1: p }; return; }
  if (t === "move") { const l = curL(C); if (!l || l.k) { notify(T("絵のレイヤーを選んでください")); return; } if (l.lk) { notify(T("ロックしたレイヤーには塗れません"), "warn"); return; } const m = moveInfo(C); if (!m) return; m.l0w = l.w && l.w.map((z) => [...z]); const it = begin(C, T("移動・変形"));
    if (where === "3d") { if (!hit || hit.name !== C.name) { navStart(e, where, "rot"); return; } const a = texelAt(C, hit.uv); S.drag = { type: "move", where, m, it, mode: "in", x0: a.x, y0: a.y }; return; }
    const K = m.K.map((c) => [S.ux + c[0] * S.uz, S.uy + c[1] * S.uz]), hm = hitBox(K, p, true); if (!hm) return; S.drag = { type: "move", where, m, it, mode: hm.k === "c" ? (e.ctrlKey || S.freeT ? "free" : "sc") : hm.k === "e" ? "side" : hm.k === "r" ? "rot" : "in", i: hm.i, x0: p.x, y0: p.y }; }
}
// 四角の角・辺・回す点・中のどこを押したか
function hitBox(K, p, edge) { const n = (a, r = 11) => Math.hypot(a[0] - p.cx, a[1] - p.cy) < r; if (n(rotKnob(K).b, 13)) return { k: "r" }; for (let i = 0; i < 4; i++) if (n(K[i])) return { k: "c", i }; if (edge) for (let i = 0; i < 4; i++) if (n([(K[i][0] + K[(i + 1) % 4][0]) / 2, (K[i][1] + K[(i + 1) % 4][1]) / 2])) return { k: "e", i }; let c = false; for (let i = 0, j = 3; i < 4; j = i++) if (K[i][1] > p.cy !== K[j][1] > p.cy && p.cx < ((K[j][0] - K[i][0]) * (p.cy - K[i][1])) / (K[j][1] - K[i][1]) + K[i][0]) c = !c; return c ? { k: "in" } : null; }
let frR = 0; function frameSoon() { if (!frR) frR = requestAnimationFrame(() => { frR = 0; const d = S.drag; if (!d) return; if (d.type === "stroke") strokeFlush(d.K); else if (d.type === "grad" || d.type === "shape") { const t = performance.now(); opReset(d.E); clearCov(d.E); if (d.type === "grad") gradApply(d.E, d.where, d.p0, d.p1); else shapeApply(d.E, d.where, d.p0, d.p1); opFlush(d.E); d.cost = performance.now() - t; d.stale = false; } drawOver(); }); }
function move(e, where) {
  if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, e);
  if (S.pinch) { if (ptrs.size < 2) return; const [a, b] = [...ptrs.values()], P = S.pinch, d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), x = (a.clientX + b.clientX) / 2, y = (a.clientY + b.clientY) / 2, R = e.currentTarget.getBoundingClientRect(); if (P.where === "uv") { S.ux += x - P.x; S.uy += y - P.y; uvZoom(d / P.d, x - R.left, y - R.top); } else { pan3(x - P.x, y - P.y); zoom3(P.d / d, x - R.left, y - R.top); } P.d = d; P.x = x; P.y = y; return; }
  if (S.nav) { navMove(e); return; } const p = ptOf(e, where), d = S.drag;
  if (!d || d.type === "stroke") hoverAt(where, p, e);
  if (!d) return;
  if (d.type === "stroke") { for (const c of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) strokePoint(d.K, ptOf(c, where)); S.last[where] = { C: d.K.C.name, p }; frameSoon(); }
  else if (d.type === "pick") pickColor(where, p);
  else if (d.type === "marq") { if (d.kind === "lasso") { const l = d.pts[d.pts.length - 1]; if (Math.hypot(l.cx - p.cx, l.cy - p.cy) > 2) d.pts.push(p); } d.p1 = p; if (e.shiftKey && d.kind !== "lasso" && d.op === "new") { const m = Math.max(Math.abs(p.cx - d.p0.cx), Math.abs(p.cy - d.p0.cy)), sx = Math.sign(p.cx - d.p0.cx) || 1, sy = Math.sign(p.cy - d.p0.cy) || 1, k = (p.x - d.p0.x) / ((p.cx - d.p0.cx) || 1) || 1; d.p1 = { cx: d.p0.cx + sx * m, cy: d.p0.cy + sy * m, x: d.p0.x + sx * m * Math.abs(k), y: d.p0.y + sy * m * Math.abs(k) }; } drawOver(); }
  else if (d.type === "grad" || d.type === "shape") { d.p1 = snapPt(d.p0, p, e.shiftKey, d.type === "shape" && !/lineseg|arrow/.test(O.shp.kind)); d.stale = true; if (!(d.cost > 90)) frameSoon(); else { clearTimeout(d.tm); d.tm = setTimeout(() => { if (S.drag === d && d.stale) frameSoon(); }, 110); drawOver(); } }
  else if (d.type === "place") { const P = S.place, s = d.s, k = where === "uv" ? 1 / S.uz : kOf(), dx = (p.cx - d.p0.cx) * k, dy = (p.cy - d.p0.cy) * k; if (d.m.k === "in") { P.cx = s.cx + dx; P.cy = s.cy + dy; } else if (d.m.k === "r") { P.r = s.r + ((Math.atan2(p.y - s.cy, p.x - s.cx) - Math.atan2(d.p0.y - s.cy, d.p0.x - s.cx)) * 180) / Math.PI; if (e.shiftKey) P.r = Math.round(P.r / 15) * 15; P.r = ((P.r + 540) % 360) - 180; } else if (e.ctrlKey) { const a = (-s.r * Math.PI) / 180, X = p.x - s.cx, Y = p.y - s.cy; P.w = Math.max(2, Math.abs(X * Math.cos(a) - Y * Math.sin(a)) * 2); P.h = Math.max(2, Math.abs(X * Math.sin(a) + Y * Math.cos(a)) * 2); } else { const f = Math.max(0.01, Math.hypot(p.x - s.cx, p.y - s.cy) / Math.max(1, Math.hypot(d.p0.x - s.cx, d.p0.y - s.cy))); P.w = s.w * f; P.h = s.h * f; } placeSoon(); syncPlace(); }
  else if (d.type === "move") { let x = p.x, y = p.y; if (where === "3d") { const h = pick3(p.cx, p.cy, S.C.name); if (!h) return; const a = texelAt(S.C, h.uv); x = a.x; y = a.y; } moveDrag(S.C, d.m, e, x, y, d); d.ch = true; moveSoon(S.C); syncMove(); }
}
function snapPt(a, p, on, square) { if (!on) return p; const dx = p.cx - a.cx, dy = p.cy - a.cy, kx = dx ? (p.x - a.x) / dx : 0, k = Math.abs(kx) || Math.abs(dy ? (p.y - a.y) / dy : 1) || 1; let X, Y; if (square) { const m = Math.max(Math.abs(dx), Math.abs(dy)); X = (Math.sign(dx) || 1) * m; Y = (Math.sign(dy) || 1) * m; } else { const l = Math.hypot(dx, dy), t = (Math.round(Math.atan2(dy, dx) / (Math.PI / 12)) * Math.PI) / 12; X = Math.cos(t) * l; Y = Math.sin(t) * l; } return { ...p, cx: a.cx + X, cy: a.cy + Y, x: a.x + X * k, y: a.y + Y * k }; }
function up(e, where) {
  ptrs.delete(e.pointerId); if (S.pinch) { if (!ptrs.size) { S.pinch = null; navLow(false); } return; } if (S.nav) { S.nav = null; navLow(false); camMoved(); return; } const d = S.drag; if (!d) return; S.drag = null; if (frR) { cancelAnimationFrame(frR); frR = 0; } clearTimeout(d.tm);
  if (d.type === "stroke") strokeEnd(d.K);
  else if (d.type === "pick") addRecent(O.col);
  else if (d.type === "marq") { const P = new Path2D(), a = d.p0, b = d.p1; if (d.kind === "lasso") { if (d.pts.length > 3) { d.pts.forEach((p, i) => (i ? P.lineTo(p.x, p.y) : P.moveTo(p.x, p.y))); P.closePath(); } } else if (Math.abs(a.cx - b.cx) > 2 && Math.abs(a.cy - b.cy) > 2) { const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), w = Math.abs(a.x - b.x), h = Math.abs(a.y - b.y); if (d.kind === "ell") P.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); else P.rect(x, y, w, h); } else { if (d.op === "new") selCmd("none"); drawOver(); return; } applySel(S.C, regionMask(S.C, where, P), d.op, T("範囲を選択")); }
  else if (d.type === "grad" || d.type === "shape") { if (Math.hypot(d.p0.cx - d.p1.cx, d.p0.cy - d.p1.cy) < 3) { opCancel(d.E); drawOver(); return; } opReset(d.E); clearCov(d.E); if (d.type === "grad") gradApply(d.E, where, d.p0, d.p1); else shapeApply(d.E, where, d.p0, d.p1); if (!opEnd(d.E)) composeAll(S.C); addRecent(O.col); renderLayers(); }
  else if (d.type === "move") { if (d.ch) { if (mvRaf) { cancelAnimationFrame(mvRaf); mvRaf = 0; } composeAll(S.C); commit(d.it, S.C); layersSoon(); } }
  drawOver();
}
function dragCancel() { const d = S.drag; if (!d) return; S.drag = null; if (frR) { cancelAnimationFrame(frR); frR = 0; } if (d.type === "stroke") { if (d.K.E) opCancel(d.K.E); else { d.K.C.sel = d.K.s0; setSel(d.K.C, d.K.s0); } } else if (d.E) opCancel(d.E); else if (d.type === "move") { S.C.L = JSON.parse(d.it.L0); composeAll(S.C); } drawOver(); }
// ---------------------------------------------------------------- パーツ(塗る絵を、3D の見た目のまとまりに分けて、その中だけを塗る)
//  3D と 2D のどちらにカーソルを置いても、もう片方の同じ場所に印が出る
const PT = { mesh: null, G: null, id: null, hov: 0, list: 0, run: 0, hid: [], link: null, solo: false, ck: "" };
const ptCol = (i) => { const h = (i * 0.381966) % 1, s = 0.78, l = [0.5, 0.36, 0.66][i % 3], f = (n) => { const k = (n + h * 12) % 12; return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }; return [f(0), f(8), f(4)]; };
const partsOn = () => (S.C?.sel?.parts && S.C.sel.R === S.C.part ? S.C.sel.parts : []);
const partNow = (C = S.C) => { const p = C?.part; return p && p.F === C.F && p.fine === O.partFine ? p : null; };
const partPicking = () => O.tool === "sel" && O.sel.kind === "part";
function partNames(R) {
  // 1 行に収まる短い名前(色 + 番号)。どこにあるかは、重ねたときの説明に出す
  const by = new Map(); R.list.forEach((e, i) => { const l = e.lab; (by.get(l) || by.set(l, []).get(l)).push(i); }); let gn = 0;
  for (const [, L] of by) {
    const nm = L.map((i) => (R.list[i].kids ? "" : T(colorName(R.list[i].c)))), n1 = new Map(), no = new Map(); for (const n of nm) if (n) n1.set(n, (n1.get(n) || 0) + 1);
    L.forEach((i, k) => { const e = R.list[i]; let n = nm[k]; if (e.kids) n = `${T("グループ")} ${++gn}`; else if (n1.get(n) > 1) { const j = (no.get(n) || 0) + 1; no.set(n, j); n += ` ${j}`; } e.name = n; e.place = placeName(e, R.box).map((p) => T(p)).join(" "); e.rgb = labRGB(e.c); });
  }
  R.one = by.size === 1; R.order = [...by].sort((a, b) => (a[0] || 99) - (b[0] || 99)).map(([l, L]) => ({ l, L }));
}
// グループ化: 形ごとに、面の番号 → グループの番号(0 = なし)で覚えておき、分け直しても同じまとまりにする
const partGrp = new WeakMap(); let grpNo = 0;
function partBuild(C, R) {
  const B = R.base, n = B.id.length, G = new Uint32Array(n); let t = 0; partFaces(C, { id: B.id }, (m, k, f) => { const g = partGrp.get(m); G[t++] = g?.length === k ? g[f] : 0; });
  const key = new Map(), id = new Uint16Array(n), cnt = []; for (let i = 0; i < n; i++) { const p = B.id[i]; if (!p) continue; const k = G[i] ? -G[i] : p; let q = key.get(k); if (q === undefined) { q = key.size + 1; key.set(k, q); cnt.push(new Map()); } id[i] = q; cnt[q - 1].set(p, (cnt[q - 1].get(p) || 0) + 1); }
  R.list = [...key].map(([k, q]) => {
    const M = cnt[q - 1], P = [...M].map(([p, c]) => ({ p, w: (B.list[p - 1].a * c) / (B.list[p - 1].n || c), e: B.list[p - 1] })).sort((x, y) => y.w - x.w), W = P.reduce((s, x) => s + x.w, 0) || 1, mix = (f) => [0, 1, 2].map((j) => P.reduce((s, x) => s + x.e[f][j] * x.w, 0) / W);
    return { ...P[0].e, auto: P[0].e.lab, a: W, m: mix("m"), c: k < 0 ? mix("c") : P[0].e.c, lo: [0, 1, 2].map((j) => Math.min(...P.map((x) => x.e.lo[j]))), hi: [0, 1, 2].map((j) => Math.max(...P.map((x) => x.e.hi[j]))), n: P.reduce((s, x) => s + M.get(x.p), 0), kids: k < 0 ? P.map((x) => x.p) : null, grp: k < 0 ? -k : 0 };
  });
  R.id = id; R.cc = null; R.cck = null; R.cv = null; partLabRead(C, R); partNames(R);
}
// 選んだパーツを 1 つにまとめる / まとめたのを解除する(kid: グループの中の 1 つだけを外す)
function partGroup(on, ids, kid = 0) {
  const C = S.C, R = partNow(C); if (!R) return; const Q = new Set(ids); if (on && Q.size < 2) { notify(T("まとめたいパーツを、2 つ以上選んでください(＋ か Shift を押しながら)")); return; } if (!on && !ids.some((i) => R.list[i - 1]?.kids)) { notify(T("解除したいグループを選んでください")); return; }
  const old = on ? ids.map((i) => R.list[i - 1].grp).find(Boolean) : 0, no = on ? old || ++grpNo : 0, lab = on ? R.list[(ids.find((i) => R.list[i - 1].grp) || ids.slice().sort((a, b) => R.list[b - 1].a - R.list[a - 1].a)[0]) - 1].lab : 0; let t = 0; const B = R.base.id;
  partFaces(C, { id: R.id }, (m, k, f, id) => { const i = t++; if (!Q.has(id) || (kid && B[i] !== kid)) return; let g = partGrp.get(m); if (g?.length !== k) partGrp.set(m, (g = new Uint32Array(k))); g[f] = no; if (on) { let L = partLab.get(m); if (L?.length !== k) partLab.set(m, (L = new Uint8Array(k))); L[f] = lab; } });
  partShow(false); if (C.sel?.parts) setSel(C, null, true); partBuild(C, R); PT.id = null; PT.ck = ""; PT.hov = PT.list = 0; if (on) { const i = R.list.findIndex((e) => e.grp === no); if (i >= 0) { partPick([i + 1]); return; } } partList(); partSoon(); uvSoon(); drawOver();
}
// 分ける計算(時間がかかるので、画面とは別の所で)
// 分けるときに見る絵: 投影や塗りの下にある、元の 3D の色(投影した絵の色で分けると、髪と顔などがまざる)。元の絵が 1 色だけ・無いときは、今の絵
function partSrc(C) {
  const b = baseCv(C); if (!b) return C.flatCv; const n = 48, c = mkCv(n, n), x = c.getContext("2d", RF); x.drawImage(b, 0, 0, n, n); const d = x.getImageData(0, 0, n, n).data; let k = 0; for (let i = 3; i < d.length; i += 4) if (d[i] >= 20) k++;
  if (!k) return C.flatCv; const m = [0, 0, 0], v = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) if (d[i + 3] >= 20) for (let e = 0; e < 3; e++) m[e] += d[i + e] / k; for (let i = 0; i < d.length; i += 4) if (d[i + 3] >= 20) for (let e = 0; e < 3; e++) v[e] += (d[i + e] - m[e]) ** 2 / k; return Math.max(...v) < 30 ? C.flatCv : b;
}
async function partRun(force) {
  const C = S.C; if (!C || !S.on || (!force && partNow(C))) return; const G = geoOf(C), F = G.F, no = ++PT.run, fine = O.partFine, V = new Float32Array(G.V.length), inv = S.o.node.matrixWorld.clone().invert(), v = new THREE.Vector3(); for (let i = 0; i < V.length; i += 3) v.fromArray(G.V, i).applyMatrix4(inv).toArray(V, i);
  let J = null, H0 = 0; const dj = S.o.node.userData.dj; if (dj?.hips && dj?.neck) { J = {}; for (const k in dj) if (dj[k]?.isObject3D) J[k] = dj[k].getWorldPosition(new THREE.Vector3()).applyMatrix4(inv).toArray(); const d = (a, b, t) => a.map((x, i) => x + (x - b[i]) * t); if (J.head) J.top = d(J.head, J.neck, 2.6); for (const k of ["L", "R"]) { if (J["hand" + k] && J["fore" + k] && !J["tip" + k]) J["tip" + k] = d(J["hand" + k], J["fore" + k], 0.75); if (J["foot" + k] && !J["toe" + k]) J["toe" + k] = [J["foot" + k][0], J["foot" + k][1] * 0.3, J["foot" + k][2] + (J["shin" + k] ? Math.abs(J["shin" + k][1] - J["foot" + k][1]) * 0.35 : 0.1)]; } H0 = J.top && J.footL ? J.top[1] - J.footL[1] : 0; }
  flat(C); const k = Math.min(1, 1024 / Math.max(C.W, C.h)), w = Math.round(C.W * k), h = Math.round(C.h * k), c = mkCv(w, h), x = c.getContext("2d", RF); x.imageSmoothingQuality = "high"; x.drawImage(partSrc(C), 0, 0, w, h); const U = new Float32Array(F.U.length); for (let i = 0; i < U.length; i += 2) { U[i] = F.U[i] * (w / C.W); U[i + 1] = F.U[i + 1] * (h / C.h); }
  C.partBusy = no; partList();
  try {
    const R = await run("texParts", { P: V, I: Uint32Array.from(F.T), U, D: x.getImageData(0, 0, w, h).data, W: w, H: h }, { fine, J, H: H0, cat: /hair|髪/i.test(C.name) ? "hair" : "" }, []); if (C.partBusy !== no || !S.on || S.C !== C || C.F !== F) return;
    if (C.sel?.parts) { setSel(C, null, true); } partShow(false); R.F = F; R.fine = fine; R.base = { id: R.id, list: R.list }; partBuild(C, R); const mw = Math.round(C.W * k), mh = Math.round(C.h * k); R.mw = mw; R.mh = mh; R.fm = faceMap(F, mw, mh); R.cv = null; C.part = R;
  } catch (e) { console.warn("[CCA 3D] parts", e); if (C.partBusy === no) C.partErr = true; } finally { if (C.partBusy === no) C.partBusy = 0; }
  partList(); partSoon(); drawOver(); uvSoon();
}
// 部位の指定(「これは髪」など)。形ごとに、面の番号で覚えておき、オートリグで使う
function partFaces(C, R, fn) { const G = geoOf(C); let t = 0; for (const u of G.F.list) { const m = G.q[u.k].m, ge = m.geometry, n = Math.floor((ge.index ? ge.index.count : ge.attributes.position.count) / 3); for (const [st, en] of u.r) for (let i = st; i + 2 < en; i += 3, t++) fn(m, n, (i / 3) | 0, R.id[t]); } }
function partLabRead(C, R) {
  const N = R.list.map(() => new Uint32Array(LABS.length)); partFaces(C, R, (m, n, f, id) => { const L = partLab.get(m); if (id && L?.length === n) N[id - 1][L[f]]++; else if (id) N[id - 1][0]++; });
  R.list.forEach((e, i) => { let k = 0; for (let j = 1; j < LABS.length; j++) if (N[i][j] > N[i][k]) k = j; e.set = k; e.lab = k || e.auto; });
  partFaces(C, R, (m, n, f, id) => { let H = partHair.get(m); if (H?.length !== n) partHair.set(m, (H = new Uint8Array(n))); H[f] = id && R.list[id - 1].auto === 1 ? 1 : 0; });
}
function partLabSet(ids, k) {
  const C = S.C, R = partNow(C); if (!R) return; const on = new Set(ids); partFaces(C, R, (m, n, f, id) => { if (!on.has(id)) return; let L = partLab.get(m); if (L?.length !== n) partLab.set(m, (L = new Uint8Array(n))); L[f] = k; });
  for (const i of ids) { const e = R.list[i - 1]; e.set = k; e.lab = k || e.auto; } partNames(R); partList(); partSoon();
}
const partOpen = () => { if (winOn("part") || partPicking()) partRun(); };
// 一覧
function partList() {
  const b = q("[data-tx=parts]"), C = S.C; if (!b || !C) return; for (const e of ui.querySelectorAll("[data-pc]")) e.classList.toggle("on", e.dataset.pc === "pick" ? partPicking() : e.dataset.pc === "only" ? !!PT.hid.length : false);
  const R = partNow(C), on = new Set(partsOn()); if (!R) { b.innerHTML = `<p class="tnote">${esc(T(C.partBusy ? "パーツを調べています…" : C.partErr ? "うまくできませんでした" : "パーツを調べています…"))}</p>`; return; }
  const kind = (ids, v) => S.o.kind === "doll" ? "" : `<select data-pl="${ids.join()}"${tip("ここが体のどこかを選びます。オートリグのときに使います")}>${v < 0 ? `<option value="-1" selected>${esc(T("混在"))}</option>` : ""}${LABS.map((n, k) => `<option value="${k}"${v === k ? " selected" : ""}>${esc(T(n || "自動"))}</option>`).join("")}</select>`;
  const row = (i) => { const e = R.list[i], op = e.kids && PT.open?.has(e.grp); return `<div class="pr" draggable="true" data-pr="${i + 1}">${e.kids ? `<button class="pk" data-px="${e.grp}"${tip("グループの中を見る・閉じる")}>${op ? "▾" : "▸"}</button>` : ""}<button data-pp="${i + 1}" class="${on.has(i + 1) ? "on" : ""}" title="${esc(e.place)}"><i data-no-theme style="background:rgb(${(O.partMap ? ptCol(i) : e.rgb).join()})"></i><span data-no-i18n>${esc(e.name)}</span><b data-pa="${i + 1}"${tip("ほかのパーツも一緒に選びます(Shift を押しながらでも同じです)")}>${on.has(i + 1) ? "✓" : "＋"}</b></button>${kind([i + 1], e.set || 0)}</div>${op ? `<div class="kids">${e.kids.map((p) => { const q = R.base.list[p - 1]; return `<div class="pr"><span class="kd"><i data-no-theme style="background:rgb(${labRGB(q.c).join()})"></i><span>${esc(T(colorName(q.c)))}</span></span><button data-pu="${i + 1}:${p}"${tip("この 1 つだけを、グループから外します")}>${esc(T("外す"))}</button></div>`; }).join("")}</div>` : ""}`; };
  b.innerHTML = R.order.map(({ l, L }) => (LABS[l] && !R.one ? `<div class="pr" data-pd="${l}"><button class="gp${L.every((i) => on.has(i + 1)) ? " on" : ""}" data-pg="${l}"><span>${esc(T(LABS[l]))}</span><em>${L.length}</em></button>${L.length > 1 ? kind(L.map((i) => i + 1), L.every((i) => (R.list[i].set || 0) === (R.list[L[0]].set || 0)) ? R.list[L[0]].set || 0 : -1) : ""}</div>` : "") + `<div class="${LABS[l] && !R.one ? "sub" : ""}" data-pd="${l}">${L.map(row).join("")}</div>`).join("");
}
// 選ぶ。その中だけに塗れるように、選択範囲にする
function partPick(ids, add) {
  const C = S.C, R = partNow(C); if (!R) return; commitPlace(); let a = [...ids]; const cur = partsOn(); if (add) { const all = a.every((i) => cur.includes(i)); a = all ? cur.filter((i) => !a.includes(i)) : [...new Set([...cur, ...a])]; } else if (cur.length === a.length && a.every((i) => cur.includes(i))) a = [];
  const it = begin(C, T("パーツを選択")); if (!a.length) { partShow(false); setSel(C, null); if (S.uvPart) uvFit(); } else { const k = new Uint8Array(R.list.length + 1), m = new Uint8Array(C.W * C.h); for (const i of a) k[i] = 1; eachTexel(R.F, (i) => { m[i] = 255; }, (t) => k[R.id[t]]); setSel(C, { a: m, parts: a, R }); if (PT.hid.length) partShow(true); if (S.uvPart) uvPartFit(a); if (O.partGo && !add) { partLook(a); if (PT.seen < 90 && !PT.hid.length) { partShow(true); notify(T("ほかの所に隠れているので、ここだけを表示しました")); } } } commit(it, C); partList(); partSoon(); uvSoon(); drawOver();
}
// 選んだパーツが、ほかに隠れずいちばん広く見える向き
function bestSide(G, F, R, on, B) {
  const a0 = Math.atan2(S.o.node.matrixWorld.elements[8], S.o.node.matrixWorld.elements[10]) * (180 / Math.PI), c = B.getCenter(new THREE.Vector3()), n = 72, rad = (B.getSize(new THREE.Vector3()).length() / 2) * 1.05 || 1, cell = (2 * rad) / n, V = G.V, dp = new Float32Array(n * n), own = new Uint8Array(n * n), own3 = new Set(G.q.map((e) => e.m)), OT = []; let best = [a0, 5], bv = -1;
  // ほかの部品(服など)も、手前にあれば隠す物として数える
  for (const e of G.p) { if (own3.has(e.m)) continue; const I = e.m.geometry.index?.array, m = I ? I.length : e.P.length / 3, st = Math.max(1, Math.ceil(m / 90000)) * 3; for (let i = 0; i + 2 < m; i += st) { const [a, b, q] = [0, 1, 2].map((k) => (I ? I[i + k] : i + k) * 3); OT.push(e.P[a], e.P[a + 1], e.P[a + 2], (e.P[a] + e.P[b] + e.P[q]) / 3, (e.P[a + 1] + e.P[b + 1] + e.P[q + 1]) / 3, (e.P[a + 2] + e.P[b + 2] + e.P[q + 2]) / 3); } }
  for (const [az, el, k] of [[0, 6, 1.12], [30, 6, 1.06], [-30, 6, 1.06], [60, 6, 1], [-60, 6, 1], [90, 6, 1], [-90, 6, 1], [120, 6, 1], [-120, 6, 1], [150, 6, 1], [-150, 6, 1], [180, 6, 1], [0, 55, 0.75], [180, 55, 0.75], [0, -50, 0.55]]) {
    const A = ((az + a0) * Math.PI) / 180, E = (el * Math.PI) / 180, d = [Math.sin(A) * Math.cos(E), Math.sin(E), Math.cos(A) * Math.cos(E)], r = [Math.cos(A), 0, -Math.sin(A)], u = [d[1] * r[2] - d[2] * r[1], d[2] * r[0] - d[0] * r[2], d[0] * r[1] - d[1] * r[0]]; dp.fill(-1e9); own.fill(0);
    for (let t = 0; t < F.nt; t++) { const f = on.has(R.id[t]) ? 1 : 0; let mx = 0, my = 0, mz = 0; for (let q = 0; q < 4; q++) { let x, y, z; if (q < 3) { const i = F.T[t * 3 + q] * 3; x = V[i] - c.x; y = V[i + 1] - c.y; z = V[i + 2] - c.z; mx += x / 3; my += y / 3; mz += z / 3; } else { x = mx; y = my; z = mz; } const X = Math.floor((x * r[0] + y * r[1] + z * r[2] + rad) / cell), Y = Math.floor((x * u[0] + y * u[1] + z * u[2] + rad) / cell); if (X < 0 || Y < 0 || X >= n || Y >= n) continue; const o = Y * n + X, D0 = x * d[0] + y * d[1] + z * d[2]; if (D0 > dp[o]) { dp[o] = D0; own[o] = f; } } }
    for (let i = 0; i < OT.length; i += 3) { const x = OT[i] - c.x, y = OT[i + 1] - c.y, z = OT[i + 2] - c.z, X = Math.floor((x * r[0] + y * r[1] + z * r[2] + rad) / cell), Y = Math.floor((x * u[0] + y * u[1] + z * u[2] + rad) / cell); if (X < 0 || Y < 0 || X >= n || Y >= n) continue; const o = Y * n + X, D0 = x * d[0] + y * d[1] + z * d[2]; if (D0 > dp[o]) { dp[o] = D0; own[o] = 0; } }
    let v = 0; for (let i = 0; i < own.length; i++) v += own[i]; if (v * k > bv) { bv = v * k; best = [az + a0, el]; }
  }
  PT.seen = bv; return best;
}
// 選んだ所へ、3D の視点と 2D を寄せる
function uvPartFit(a) {
  const C = S.C, R = partNow(C); if (!R || !a.length) { uvFit(); return; } const F = geoOf(C).F, on = new Set(a); let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
  for (let t = 0; t < F.nt; t++) if (on.has(R.id[t])) for (let k = 0; k < 3; k++) { const i = F.T[t * 3 + k]; u0 = Math.min(u0, F.U[i * 2]); u1 = Math.max(u1, F.U[i * 2]); v0 = Math.min(v0, F.U[i * 2 + 1]); v1 = Math.max(v1, F.U[i * 2 + 1]); }
  const bx = uvBox(); if (bx?.clientWidth && (u1 - u0 < C.W * 0.75 || v1 - v0 < C.h * 0.75)) { const z = Math.min(bx.clientWidth / (u1 - u0 + 20), bx.clientHeight / (v1 - v0 + 20)) * 0.9; S.uz = clamp(z, 0.02, 12); S.ux = bx.clientWidth / 2 - ((u0 + u1) / 2) * S.uz; S.uy = bx.clientHeight / 2 - ((v0 + v1) / 2) * S.uz; S.fit = false; renderZoom(); uvSoon(); } else { uvFit(); }
}
// 2D の窓: 全体表示・部分表示(選んだパーツだけを見せる)
function uvShow(k) {
  S.uvPart = k === "part"; if (!S.uvPart) uvFit(); else if (partsOn().length) uvPartFit(partsOn()); else { if (!partPicking()) partCmd("pick"); notify(T("見たいパーツを、3D か 2D の絵の中で押してください")); } renderTop(); uvSoon(); drawOver();
}
// 面の使っていないすき間は、暗くして、まとまりの形が見えるようにする
function useOf(C) { const F = geoOf(C).F; if (C.useF !== F) { C.useF = F; C.gut = null; C.use = new Uint8Array(C.W * C.h); eachTexel(F, (i) => { C.use[i] = 1; }); } return C.use; }
function gapCover(x, sx, sy, sw, sh, dx, dy, dw, dh) {
  const C = S.C, U = useOf(C), k = Math.max(1, Math.round(C.W / 2048)); if (!C.gut) { const w = Math.ceil(C.W / k), h = Math.ceil(C.h / k), im = new ImageData(w, h), d = new Uint32Array(im.data.buffer); for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) if (!U[Math.min(C.h - 1, v * k) * C.W + Math.min(C.W - 1, u * k)]) d[v * w + u] = 0xff2e2723; C.gut = mkCv(w, h); C.gut.getContext("2d", RF).putImageData(im, 0, 0); }
  x.imageSmoothingEnabled = true; x.drawImage(C.gut, sx / k, sy / k, sw / k, sh / k, dx, dy, dw, dh);
}
// 部分表示のとき、選んでいないパーツを隠す
function partCover(x, sx, sy, sw, sh, dx, dy, dw, dh) {
  const C = S.C, R = partNow(C), on = partsOn(); if (!S.uvPart || !R || !on.length) return; const ck = on.join(); if (!R.cc) R.cc = mkCv(R.mw, R.mh);
  if (R.cck !== ck) { R.cck = ck; const k = new Set(on), im = new ImageData(R.mw, R.mh), d = new Uint32Array(im.data.buffer); for (let i = 0; i < d.length; i++) { const t = R.fm[i]; if (!t || !k.has(R.id[t - 1])) d[i] = 0xff2e2723; } R.cc.getContext("2d", RF).putImageData(im, 0, 0); }
  const kx = R.mw / C.W, ky = R.mh / C.h; x.imageSmoothingEnabled = true; x.drawImage(R.cc, sx * kx, sy * ky, sw * kx, sh * ky, dx, dy, dw, dh);
}
function partLook(a) {
  const C = S.C, R = partNow(C), G = geoOf(C), F = G.F, on = new Set(a), B = new THREE.Box3(), p = [0, 1, 2].map(() => new THREE.Vector3()); const X = [], Y = [], Z = [];
  for (let t = 0; t < F.nt; t++) { if (!on.has(R.id[t])) continue; for (let k = 0; k < 3; k++) { const i = F.T[t * 3 + k]; p[k].fromArray(G.V, i * 3); } X.push(p[0].x); Y.push(p[0].y); Z.push(p[0].z); }
  if (!X.length) return; for (const A of [X, Y, Z]) A.sort((a, b) => a - b); const at = (A, k) => A[Math.min(A.length - 1, Math.floor(A.length * k))]; B.min.set(at(X, 0.005), at(Y, 0.005), at(Z, 0.005)); B.max.set(at(X, 0.995), at(Y, 0.995), at(Z, 0.995)); const c = B.getCenter(new THREE.Vector3()), s = B.getSize(new THREE.Vector3()).length(), [az, el] = bestSide(G, F, R, on, B);
  g.oc.target.copy(c); H.setCam(az, el, Math.max(0.12, ((s / 2) * 1.35) / Math.tan((g.cam.fov * Math.PI) / 360) / Math.min(1, g.vw / g.vh / 1.1))); camMoved();
  uvPartFit(a);
}
// 選んだパーツのほかを、3D から一時的に隠す(形のデータは変えず、面の順番の表だけを差し替える)
function partShow(on) {
  for (const h of PT.hid) if (h.g.index === h.ix) h.g.setIndex(h.i0); const had = PT.hid.length; PT.hid = []; if (!on) { if (PT.solo && S.solo) solo(false); PT.solo = false; if (had) { poseChanged(); H.need(); drawOver(); } return; }
  const C = S.C, R = partNow(C), k = new Set(partsOn()); if (!R || !k.size) { if (had) { poseChanged(); H.need(); } return; } const G = geoOf(C), F = G.F; let t = 0;
  for (const u of F.list) { const m = G.q[u.k].m, geo = m.geometry, i0 = geo.index || new THREE.BufferAttribute(Uint32Array.from({ length: geo.attributes.position.count }, (_, i) => i), 1), A = i0.array.slice(); for (const [st, en] of u.r) for (let i = st; i + 2 < en; i += 3, t++) if (!k.has(R.id[t])) A[i + 1] = A[i + 2] = A[i]; const ix = new THREE.BufferAttribute(A, 1); PT.hid.push({ g: geo, i0: geo.index, ix }); geo.setIndex(ix); }
  if (!S.solo) { PT.solo = true; solo(true); } else poseChanged(); H.need(); drawOver();
}
// 3D に重ねる色(パーツの色分け・選んでいない所を暗く・カーソルの下のパーツを光らせる)
let ptR = 0; function partSoon() { if (!ptR && S.on) ptR = requestAnimationFrame(() => { ptR = 0; if (!S.on) return; if (PT.sel !== S.C?.sel) { PT.sel = S.C?.sel; if (PT.hid.length) partShow(partsOn().length > 0); partList(); } partMesh(); uvSoon(); }); }
function partCols() { const R = partNow(), on = new Set(partsOn()), dim = on.size && O.partDim, n = R.list.length, L = new Uint8Array((n + 1) * 4), hv = PT.list || PT.hov; for (let i = 1; i <= n; i++) { let c = [0, 0, 0, 0]; if (O.partMap) c = [...ptCol(i - 1), 190]; if (dim && !on.has(i)) c = O.partMap ? [...c.slice(0, 3).map((v) => v * 0.3), 215] : [14, 17, 22, 175]; if (hv === i && !on.has(i)) c = [255, 208, 60, 135]; L.set(c, i * 4); } return L; }
function partMesh() {
  const R = partNow(), show = R && (O.partMap || (partsOn().length && O.partDim) || PT.list || PT.hov); if (!show) { if (PT.mesh?.visible) { PT.mesh.visible = false; H.need(); } PT.ck = ""; return; }
  const G = geoOf(S.C), F = G.F, L = partCols(); if (!PT.mesh) { const mt = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, toneMapped: false, fog: false }); PT.mesh = new THREE.Mesh(new THREE.BufferGeometry(), mt); PT.mesh.userData.helper = true; PT.mesh.frustumCulled = false; PT.mesh.renderOrder = 60; PT.mesh.raycast = () => {}; PT.mesh.layers.mask = g.cam.layers.mask; g.scene.add(PT.mesh); }
  const geo = PT.mesh.geometry, hid = PT.hid.length ? new Set(partsOn()) : null; if (PT.G !== G || PT.id !== R) { const P = new Float32Array(F.nt * 9); for (let i = 0; i < F.nt * 3; i++) { const v = F.T[i] * 3; P[i * 3] = G.V[v]; P[i * 3 + 1] = G.V[v + 1]; P[i * 3 + 2] = G.V[v + 2]; } geo.setAttribute("position", new THREE.BufferAttribute(P, 3)); geo.setAttribute("color", new THREE.BufferAttribute(new Uint8Array(F.nt * 12), 4, true)); PT.G = G; PT.id = R; PT.ck = ""; }
  const ck = L.join() + (hid ? [...hid].join("+") : ""); if (PT.ck !== ck) { PT.ck = ck; const A = geo.attributes.color, a = A.array; for (let t = 0, o = 0; t < F.nt; t++) { const j = R.id[t], z = hid && !hid.has(j) ? 0 : j * 4; for (let k = 0; k < 3; k++, o += 4) { a[o] = L[z]; a[o + 1] = L[z + 1]; a[o + 2] = L[z + 2]; a[o + 3] = L[z + 3]; } } A.needsUpdate = true; } PT.mesh.visible = true; H.need();
}
// 2D の絵に重ねる色
function partUV(x, sx, sy, sw, sh, dx, dy, dw, dh) {
  const C = S.C, R = partNow(C); if (!R || !(O.partMap || (partsOn().length && O.partDim) || PT.list || PT.hov)) return; const L = partCols(), ck = L.join(); if (!R.cv) R.cv = mkCv(R.mw, R.mh); if (R.ck !== ck) { R.ck = ck; const im = new ImageData(R.mw, R.mh), d = new Uint32Array(im.data.buffer), P = new Uint32Array(L.buffer); for (let i = 0; i < d.length; i++) { const t = R.fm[i]; if (t) d[i] = P[R.id[t - 1]]; } R.cv.getContext("2d", RF).putImageData(im, 0, 0); }
  const kx = R.mw / C.W, ky = R.mh / C.h; x.drawImage(R.cv, sx * kx, sy * ky, sw * kx, sh * ky, dx, dy, dw, dh);
}
// カーソルの下の場所を、3D と 2D の両方で調べる
let lkT = 0, lkA = null; function linkSoon(where, p) { lkA = [where, p]; if (lkT) return; lkT = setTimeout(() => { lkT = 0; if (S.on && lkA && S.hover && !S.drag && !S.nav) linkAt(...lkA); }, 45); }
function linkOff() { lkA = null; if (PT.link || PT.hov) { PT.link = null; PT.hov = 0; partSoon(); drawOver(); } }
function linkAt(where, p) {
  const C = S.C; let R = partNow(C), l = null; if (!C.fm0 || C.fm0.F !== geoOf(C).F) { if (R) C.fm0 = { F: R.F, m: R.fm, w: R.mw, h: R.mh }; else { const F = C.F, k = Math.min(1, 1024 / Math.max(C.W, C.h)), w = Math.round(C.W * k), h = Math.round(C.h * k); C.fm0 = { F, m: faceMap(F, w, h), w, h }; } } const M = C.fm0, face = (X, Y) => { const i = Math.floor((X * M.w) / C.W), j = Math.floor((Y * M.h) / C.h); return i < 0 || j < 0 || i >= M.w || j >= M.h ? -1 : M.m[j * M.w + i] - 1; };
  if (where === "3d") { const h = pick3(p.cx, p.cy); if (h) { if (h.name !== C.name) l = { where, name: H.texLabel(S.o, h.name), id: 0 }; else { const a = texelAt(C, h.uv), t = face(a.x, a.y); l = { where, u: [a.x + 0.5, a.y + 0.5], id: t >= 0 && R ? R.id[t] : 0 }; } } }
  else { const t = face(p.x, p.y); if (t >= 0) { const { T: TT, U } = C.F, V = geoOf(C).V, [a, b, c] = [0, 1, 2].map((k) => TT[t * 3 + k]), ax = U[a * 2], ay = U[a * 2 + 1], bx = U[b * 2] - ax, by = U[b * 2 + 1] - ay, cx = U[c * 2] - ax, cy = U[c * 2 + 1] - ay, ar = bx * cy - cx * by || 1e-9; let u = ((p.x - ax) * cy - cx * (p.y - ay)) / ar, v = (bx * (p.y - ay) - (p.x - ax) * by) / ar; u = clamp(u, 0, 1); v = clamp(v, 0, 1 - u); l = { where, v: [0, 1, 2].map((k) => V[a * 3 + k] * (1 - u - v) + V[b * 3 + k] * u + V[c * 3 + k] * v), id: R ? R.id[t] : 0 }; } }
  if (l && l.id && R) l.name = R.list[l.id - 1].name; const hv = l && (partPicking() || (where === "uv" && R)) ? l.id : 0; PT.link = l; if (hv !== PT.hov) { PT.hov = hv; partSoon(); } drawOver();
}
// 印と名前を描く
function linkDraw(x, where, css) {
  const l = PT.link, v = S.hover; if (!l || S.drag || S.nav) return; let p = null; if (l.where !== where) { if (where === "uv" && l.u) p = css(...l.u); else if (where === "3d" && l.v) { const q3 = new THREE.Vector3(...l.v).project(g.cam); if (q3.z < 1) p = [((q3.x + 1) / 2) * g.vw, ((1 - q3.y) / 2) * g.vh]; } }
  if (p) { for (const [w, c] of [[6, "rgba(0,0,0,.6)"], [3, "#ffd03c"]]) { x.lineWidth = w; x.strokeStyle = c; x.beginPath(); x.arc(p[0], p[1], 13, 0, 7); x.moveTo(p[0] - 24, p[1]); x.lineTo(p[0] - 7, p[1]); x.moveTo(p[0] + 7, p[1]); x.lineTo(p[0] + 24, p[1]); x.moveTo(p[0], p[1] - 24); x.lineTo(p[0], p[1] - 7); x.moveTo(p[0], p[1] + 7); x.lineTo(p[0], p[1] + 24); x.stroke(); } }
  const t = l.name; if (!t || (!p && !(l.where === where && v?.where === where))) return; const at = p || [v.cx, v.cy], r = p ? 26 : Math.min(60, (v.r || 0) + 14); x.font = "600 13px sans-serif"; const w = x.measureText(t).width + 16, W = where === "uv" ? uvBox().clientWidth : g.vw; let X = at[0] + r, Y = at[1] + r * 0.6; if (X + w > W - 4) X = at[0] - r - w; Y = Math.max(4, Y); x.fillStyle = "rgba(14,17,22,.88)"; x.beginPath(); x.roundRect(X, Y, w, 24, 7); x.fill(); x.fillStyle = "#fff"; x.textBaseline = "middle"; x.fillText(t, X + 8, Y + 12.5);
}
function partCmd(c) {
  if (c === "group" || c === "ungroup") { partGroup(c === "group", partsOn()); return; }
  if (c === "pick") { if (partPicking()) setTool("brush"); else { O.sel.kind = "part"; saveO(); if (O.tool === "sel") renderOpts(); else setTool("sel"); partOpen(); } } else if (c === "none") { partShow(false); if (S.C.sel) selCmd("none"); } else if (c === "only") { if (PT.hid.length) partShow(false); else if (partsOn().length) partShow(true); else notify(T("先に、パーツを選んでください")); } else if (c === "again") { if (S.C.part) S.C.part.fine = -1; partRun(true); }
  partList(); partSoon(); drawOver();
}
function partOff() { PT.run++; partShow(false); PT.solo = false; if (PT.mesh) { PT.mesh.removeFromParent(); PT.mesh.geometry.dispose(); PT.mesh.material.dispose(); } PT.mesh = PT.G = PT.id = PT.link = null; PT.hov = PT.list = 0; PT.ck = ""; }

let hvR = 0; function hoverAt(where, p, e) {
  S.hover = { where, ...p, ctrl: e.ctrlKey, r: 0 }; const t = O.tool, C = S.C; if (/^(brush|erase|retouch|stamp|sel)$/.test(t)) { const s = curSize(); if (O.sizeBy !== "tex") S.hover.r = s / 2; else if (where === "uv") S.hover.r = (s * S.uz) / 2; else { if (!hvR) { hvR = 1; const h = pick3(p.cx, p.cy); S.hd = h?.d || S.hd; setTimeout(() => { hvR = 0; }, 60); } S.hover.r = sizeIn("3d", C, s, { d: S.hd }) / kOf() / 2; } } drawOver(); renderPos(where, p); if (!S.drag && e.pointerType !== "touch") linkSoon(where, p);
}
function wheel(e, where) { e.preventDefault(); const R = e.currentTarget.getBoundingClientRect(), f = Math.exp(clamp(e.deltaY * (e.deltaMode ? 16 : 1), -240, 240) * 0.0016), x = e.clientX - R.left, y = e.clientY - R.top; if (S.drag) return; if (where === "uv") uvZoom(1 / f, x, y); else zoom3(f, x, y); }
function busyRun(fn) { document.body.style.cursor = "progress"; setTimeout(() => { try { fn(); } catch (e) { console.warn("[CCA 3D] texture", e); notify(T("うまくできませんでした"), "error"); } finally { document.body.style.cursor = ""; } }, 16); }

// ---------------------------------------------------------------- 画面の部品
const SHP = [["lineseg", "線"], ["arrow", "矢印"], ...SHAPES.filter(([k]) => k !== "tile" && k !== "dots")];
const PATS = [["dots", "水玉"], ["dots2", "水玉(まっすぐ)"], ["stripe", "しま"], ["check", "市松"], ["gingham", "ギンガム"], ["grid", "格子の線"], ["tile", "四角"], ["star", "星"]];
const tip = (t) => (t ? ` title="${esc(T(t))}"` : "");
const rg = (k, l, a, z, sp, v, t = "") => `<label class="rg"${tip(t)}>${esc(T(l))}<input type="range" data-tk="${k}" min="${a}" max="${z}" step="${sp}" value="${v}"><input type="number" data-tk="${k}" min="${a}" max="${z}" step="${sp}" value="${v}"></label>`;
const ck = (k, l, on, t = "") => `<label class="ck"${tip(t)}><input type="checkbox" data-tk="${k}"${on ? " checked" : ""}> <span>${esc(T(l))}</span></label>`;
const seg = (k, list, v, cls = "") => `<div class="seg ${cls}">${list.map(([id, n, t]) => `<button data-ts="${k}" data-v="${id}" class="${id === v ? "on" : ""}"${tip(t)}>${esc(T(n))}</button>`).join("")}</div>`;
const slc = (k, l, list, v, t = "") => `<label class="fl"${tip(t)}>${esc(T(l))}<select data-tk="${k}">${list.map(([id, n]) => `<option value="${esc(id)}"${id === v ? " selected" : ""}>${esc(T(n))}</option>`).join("")}</select></label>`;
const bt = (c, l, t = "", x = "") => `<button data-tc="${c}"${tip(t)}${x}>${esc(T(l))}</button>`;
const h5 = (t) => `<h5>${esc(T(t))}</h5>`;
const colR = (k, l) => `<label class="fl">${esc(T(l))}<input type="color" data-tk="${k}" value="${esc(O[k])}"></label>`;

function optsH() {
  const t = O.tool, common = h5("太さの基準") + seg("sizeBy", [["scr", "画面の見た目", "拡大しても、画面の上でいつも同じ太さです"], ["tex", "絵の画素", "拡大すると一緒に太く見えます(絵の上ではいつも同じ太さ)"]], O.sizeBy);
  if (t === "brush") return `<div data-tx="brushbox"></div>${common}`;
  if (t === "erase") return rg("ers.size", "太さ(px)", 1, 400, 1, O.ers.size) + rg("ers.op", "不透明度(%)", 1, 100, 1, O.ers.op) + (O.ers.same ? "" : rg("ers.hard", "硬さ(%)", 0, 100, 1, O.ers.hard)) + ck("ers.same", "ブラシと同じ先で消す", O.ers.same, "ブラシで選んでいる筆先(鉛筆・水彩など)で消します") + common;
  if (t === "retouch") return seg("rt.mode", RT_MODES, O.rt.mode, "g2") + rg("rt.size", "太さ(px)", 2, 400, 1, O.rt.size) + rg("rt.str", "強さ(%)", 1, 100, 1, O.rt.str) + rg("rt.hard", "硬さ(%)", 0, 95, 1, O.rt.hard) + ck("rt.all", "元の絵・ほかのレイヤーも含める", O.rt.all, "見えている絵を写し取って直し、結果を選んだレイヤーに描きます。外すと、選んだレイヤーの絵だけを直します") + common;
  if (t === "stamp") return `<div class="tnote">${esc(T(S.clone ? "塗りたい所をなぞると、写す元の絵が写ります。Alt+クリックで写す元を決め直せます。" : "Alt+クリックで、写す元の場所を決めます。"))}</div>` + rg("stp.size", "太さ(px)", 2, 400, 1, O.stp.size) + rg("stp.op", "不透明度(%)", 1, 100, 1, O.stp.op) + rg("stp.hard", "硬さ(%)", 0, 100, 1, O.stp.hard) + rg("stp.sc", "写す大きさ(%)", 10, 400, 1, O.stp.sc) + rg("stp.rot", "写す角度(°)", -180, 180, 1, O.stp.rot) + ck("stp.flip", "左右を逆にして写す", O.stp.flip) + ck("stp.keep", "写す元の位置を続ける", O.stp.keep, "線を引き直しても、写す元との位置の関係を保ちます。外すと、線を引くたびに写す元から始めます") + ck("stp.all", "元の絵・ほかのレイヤーも含めて写す", O.stp.all) + common;
  if (t === "fill") return h5("塗る範囲") + seg("fill.range", [["near", "近い色", "押した所と近い色の、つながった所"], ["same", "近い色(全体)", "絵の中の、近い色の所を全部"], ["isl", "つながった面", "押した所のつながった面のまとまり"], ["all", "絵の全部", "選択範囲があれば、その中だけ"]], O.fill.range, "g2")
    + (/near|same/.test(O.fill.range) ? rg("fill.tol", "近い色とみなす幅", 0, 200, 1, O.fill.tol) + rg("fill.grow", "広げて塗る(px)", 0, 12, 1, O.fill.grow, "ふちの塗り残しが出ないように、塗る所を少し広げます") : "") + (O.fill.range === "near" ? ck("fill.seam", "絵の継ぎ目の向こう側も続けて塗る", O.fill.seam, "2D の絵では離れていても、立体でつながっている所へ続けて塗ります") : "") + rg("fill.op", "不透明度(%)", 1, 100, 1, O.fill.op)
    + h5("塗るもの") + seg("fill.kind", [["color", "色"], ["pat", "模様"]], O.fill.kind) + (O.fill.kind === "pat" ? slc("fill.pat", "模様", PATS, O.fill.pat) + rg("fill.pitch", "間隔", 4, 300, 1, O.fill.pitch) + rg("fill.gap", "すき間(%)", 5, 95, 1, O.fill.gap) + rg("fill.ang", "角度(°)", -90, 90, 1, O.fill.ang) + slc("fill.by", "並べ方", [["uv", "絵に合わせる"], ["body", "体の上で同じ大きさ"]], O.fill.by, "「体の上で同じ大きさ」は、立体の位置から模様を決めるので、絵の継ぎ目でずれたり、伸びたりしません") : "");
  if (t === "grad") return seg("grad.type", [["line", "まっすぐ"], ["rad", "円"]], O.grad.type) + h5("終わりの色") + seg("grad.to", [["col2", "2 つ目の色"], ["none", "透明"]], O.grad.to) + (O.grad.to === "col2" ? colR("col2", "2 つ目の色") : "") + rg("grad.op", "不透明度(%)", 1, 100, 1, O.grad.op) + ck("grad.thr", "3D では裏側にも塗る", O.grad.thr, "3D の画面で引いたとき、見えていない裏側にも同じ高さ・同じ位置の色を塗ります") + `<div class="tnote">${esc(T("選択範囲を作っておくと、その中だけに塗れます。Shift で 15 度ずつの向きになります。"))}</div>`;
  if (t === "shape") return slc("shp.kind", "形", SHP, O.shp.kind) + (/lineseg|arrow/.test(O.shp.kind) ? "" : ck("shp.fill", "中を塗る", O.shp.fill) + ck("shp.line", "線を引く", O.shp.line, "中も塗るときは、線は 2 つ目の色になります")) + rg("shp.lw", "線の太さ(px)", 1, 100, 1, O.shp.lw) + (O.shp.kind === "rrect" ? rg("shp.round", "角の丸み(%)", 0, 100, 1, O.shp.round) : "") + (/star|spark|flower/.test(O.shp.kind) ? rg("shp.pts", "とがりの数", 3, 24, 1, O.shp.pts) : "") + rg("shp.fea", "ふちのぼかし(px)", 0, 60, 1, O.shp.fea) + rg("shp.op", "不透明度(%)", 1, 100, 1, O.shp.op) + colR("col2", "2 つ目の色") + ck("newL", "新しいレイヤーに描く", O.newL);
  if (t === "text" || t === "image") { const P = S.place; return (P ? `<div class="row plb"><button data-tc="placeok" class="pri"${tip("Enter キーでも貼り付けられます")}>${esc(T("✓ 貼り付ける"))}</button><button data-tc="placeno"${tip("Esc キーでもやめられます")}>${esc(T("やめる"))}</button></div><div data-tx="plv">${placeNumH()}</div><div class="row">${bt("plfx", "⇆ 左右に反転")}${bt("plfy", "⇅ 上下に反転")}${bt("plall", "絵ぜんぶに合わせる", "2D の画面で、絵の端から端までの大きさにします")}</div>` : `<div class="tnote">${esc(T(t === "text" ? "3D か 2D の画面の、文字を入れたい所を押します。" : "画像を選ぶか、画面へドラッグします。Ctrl+V でも入ります。"))}</div>${t === "image" ? `<div class="row">${bt("imgpick", "🖼 画像を選ぶ")}</div>` : ""}`) + rg("img.op", "不透明度(%)", 1, 100, 1, O.img.op) + ck("newL", "新しいレイヤーに置く", O.newL) + (t === "text" ? `<div data-tx="txbox"></div>` : ""); }
  if (t === "sel") { const has = !!S.C?.sel; return seg("sel.kind", [["rect", "四角"], ["ell", "丸"], ["lasso", "囲む", "なぞって囲んだ所"], ["wand", "近い色"], ["part", "パーツ", "押した所のパーツ(髪・服・靴などのまとまり)を選びます"], ["isl", "つながった面"], ["brush", "なぞる", "なぞった所を選びます"]], O.sel.kind, "g3") + h5("選び方") + seg("sel.op", [["new", "新しく"], ["add", "足す", "Shift を押しながらでも足せます"], ["sub", "引く", "Alt を押しながらでも引けます"], ["and", "重なり", "Shift+Alt でも選べます"]], O.sel.op)
    + (O.sel.kind === "wand" ? rg("sel.tol", "近い色とみなす幅", 0, 200, 1, O.sel.tol) + ck("sel.contig", "つながった所だけ", O.sel.contig) : "") + (O.sel.kind === "brush" ? rg("sel.size", "太さ(px)", 2, 400, 1, O.sel.size) : "") + `<div class="row">${bt("s:all", "すべて選択", "Ctrl+A")}<button data-tc="s:none"${has ? "" : " disabled"} title="Ctrl+D">${esc(T("選択を解除"))}</button>${bt("s:inv", "反転", "Ctrl+Shift+I")}${bt("s:layer", "レイヤーの絵から")}</div>`
    + h5("選んだ範囲を直す") + rg("sel.grow", "広げる・縮める(px)", 1, 64, 1, O.sel.grow) + `<div class="row">${bt("s:grow", "広げる")}${bt("s:shrink", "縮める")}</div>` + rg("sel.fea", "ぼかす(px)", 1, 64, 1, O.sel.fea) + `<div class="row">${bt("s:feather", "ふちをぼかす")}</div>` + h5("選んだ範囲を使う") + `<div class="row">${bt("s:fill", "色で塗る")}${bt("s:clear", "消す", "Delete")}${bt("s:copy", "新しいレイヤーへ写す", "Ctrl+J")}${bt("s:cut", "新しいレイヤーへ切り取る", "Ctrl+Shift+J")}${bt("s:mask", "レイヤーのマスクにする")}</div>`; }
  if (t === "move") { const m = S.C && moveInfo(S.C); return (m ? `<div data-tx="mvv">${moveNumH(m)}</div><div class="row">${bt("m:fx", "⇆ 左右に反転")}${bt("m:fy", "⇅ 上下に反転")}${bt("m:l90", "↺ 90°")}${bt("m:r90", "↻ 90°")}${bt("m:reset", "変形を元に戻す")}</div><label class="ck"><input type="checkbox" data-tk="$free"${S.freeT ? " checked" : ""}> <span>${esc(T("角を 1 つずつ動かす(自由にゆがめる)"))}</span></label>` : `<div class="tnote">${esc(T("絵のあるレイヤーを選ぶと、動かせます。"))}</div>`) + `<div class="tnote">${esc(T("2D の画面: 中をドラッグで移動、角で大きさ、辺の点で伸び縮み、黄色い点で回転(Shift で 15 度ずつ)。3D の画面: 人物の上をドラッグで移動。選択範囲だけを動かすときは、先に「新しいレイヤーへ切り取る」を使います。"))}</div>`; }
  if (t === "pick") return `<div class="tnote">${esc(T("絵の上を押すか、なぞると、その色を取ります。光や影の付く前の、絵そのものの色です。"))}</div>`;
  return `<div class="tnote">${esc(T("左ドラッグ: 回す、右ドラッグ: 動かす、ホイール: 拡大・縮小。2D の画面は、ドラッグで動かします。"))}</div>`;
}
const placeNumH = () => { const P = S.place, u = P.where === "uv" ? 100 / S.C.W : 100 / view3().w; return rg("$pw", "大きさ(%)", 1, 300, 0.5, +(P.w * u).toFixed(1)) + rg("$pr", "回転(°)", -180, 180, 1, Math.round(P.r)); };
const moveNumH = (m) => rg("$mx", "左右に動かす(%)", -100, 100, 0.1, +(m.dx * 100).toFixed(1)) + rg("$my", "上下に動かす(%)", -100, 100, 0.1, +(m.dy * 100).toFixed(1)) + rg("$ms", "大きさ(%)", 2, 800, 1, Math.round(m.sc * 100)) + rg("$mr", "回転(°)", -180, 180, 1, Math.round(m.rt));
// どの塗る道具にも効く、3D の画面での塗り方
const how3H = () => (/^(brush|erase|retouch|stamp|fill|shape|text|image)$/.test(O.tool) ? h5("3D の画面での塗り方") + `<div class="how3">${TGL.slice(3).map(([k, n, t]) => ck(k, n, O[k], t)).join("")}</div>` : "");
const setNums = (box, o) => { for (const [k, v] of Object.entries(o)) for (const el of box?.querySelectorAll(`[data-tk="${k}"]`) || []) if (el !== document.activeElement) el.value = v; };
function syncPlace() { const P = S.place, u = P.where === "uv" ? 100 / S.C.W : 100 / view3().w; setNums(q("[data-tx=plv]"), { $pw: +(P.w * u).toFixed(1), $pr: Math.round(P.r) }); }
function syncMove() { const m = moveInfo(S.C); if (m) setNums(q("[data-tx=mvv]"), { $mx: +(m.dx * 100).toFixed(1), $my: +(m.dy * 100).toFixed(1), $ms: Math.round(m.sc * 100), $mr: Math.round(m.rt) }); }
let brushBox = null, brushApi = null, txBox = null, opT = 0;
const renderOptsSoon = () => { clearTimeout(opT); opT = setTimeout(renderOpts, 30); };
function renderOpts() {
  const b = q("[data-tx=opts]"); if (!b || !S.on) return; const t = TOOL.get(O.tool), y = b.scrollTop, same = b.dataset.t === O.tool; q("[data-wtt=opts]").textContent = T(t[1]); b.innerHTML = `<div class="tnote thint">${esc(T(t[4]))}</div>` + optsH() + how3H(); b.dataset.t = O.tool; b.scrollTop = same ? y : 0;
  if (O.tool === "brush") { if (!brushBox) { brushBox = document.createElement("div"); brushApi = setupBrushPanel(brushBox, { onChange: () => drawOver() }); } b.querySelector("[data-tx=brushbox]").replaceWith(Object.assign(brushBox, {})); brushBox.dataset.tx = "brushbox"; brushApi.refresh(); }
  if (O.tool === "text") { O.txt ||= newText(); txBox ||= mkTextBox(); b.querySelector("[data-tx=txbox]").replaceWith(txBox); renderText(); }
}
function mkTextBox() {
  const d = document.createElement("div"); d.dataset.tx = "txbox"; const put = (e) => { const el = e.target.closest("[data-k]"); if (!el) return; if (applyTextField(O.txt, el.dataset.k, el)) { saveO(); retext(); } };
  d.addEventListener("input", put); d.addEventListener("change", put); d.addEventListener("click", (e) => { const a = e.target.closest("[data-ta]")?.dataset.ta; if (a === "swapcol") { const o = O.txt; [o.color, o.stroke] = [o.stroke, o.color]; [o.colorA, o.strokeAlpha] = [o.strokeAlpha ?? 1, o.colorA ?? 1]; saveO(); renderText(); retext(); } });
  fontApi.use(H.ctx()); fontApi.onChange((i) => { if (S.on && O.tool === "text") { if (!i?.face) renderText(); retext(); } }); return d;
}
function renderText() { if (document.activeElement && txBox.contains(document.activeElement) && isTextField(document.activeElement)) return; const op = {}; for (const s of txBox.querySelectorAll("details[data-sec]")) op[s.dataset.sec] = s.open; txBox.innerHTML = textSectionsHtml(O.txt, { fontOptions: (c) => fontApi.options(c), size: O.txt.size, open: (k) => op[k] ?? k === "main", sizeLabel: "置く時の大きさ(%)", swap: true }); }

function renderTools() { for (const b of ui.querySelectorAll("[data-tt]")) b.classList.toggle("on", b.dataset.tt === O.tool); }
function setTool(t, quiet) { if (!TOOL.has(t) || t === O.tool) { if (t === "image" && !quiet && !S.place) pickImage(); return; } if (S.drag) dragCancel(); if (S.place) commitPlace(); O.tool = t; saveO(); PT.hov = 0; renderTools(); renderOpts(); renderStat(); partList(); partSoon(); drawOver(); if (t === "image" && !quiet) pickImage(); }

// 上の帯・3D と 2D の帯・下の帯
function renderTop() {
  const m = q("[data-tx=mat]"); if (!m) return; const names = [...H.texMats(S.o).keys()], P = spec().paint || {}; const h = names.map((n) => `<option value="${esc(n)}"${n === S.C?.name ? " selected" : ""}>${D.paintLayers(P[n]).length ? "● " : ""}${esc(H.texLabel(S.o, n))}</option>`).join(""); if (m.dataset.h !== h) { m.innerHTML = h; m.dataset.h = h; } m.value = S.C?.name || "";
  for (const [c, on] of [["undo", S.hp > 0], ["redo", S.hp < S.hist.length]]) { const b = q(`.txtop [data-tc=${c}]`); if (b) b.disabled = !on; } for (const b of ui.querySelectorAll("[data-wt]")) b.classList.toggle("on", winOn(b.dataset.wt));
  for (const b of ui.querySelectorAll("[data-tg]")) b.classList.toggle("on", !!(b.dataset.tg === "solo" ? S.solo : O[b.dataset.tg]));
  for (const b of ui.querySelectorAll("[data-bg]")) b.classList.toggle("on", b.dataset.bg === (O.bg || ""));
  for (const b of ui.querySelectorAll("[data-uvs]")) b.classList.toggle("on", b.dataset.uvs === (S.uvPart ? "part" : "all"));
}
function renderZoom() { const z = q("[data-tx=uzv]"); if (z) z.textContent = Math.round(S.uz * dprOf() * 100) + "%"; }
function renderPos(where, p) { const e = q("[data-tx=pos]"); if (e) e.textContent = where === "uv" ? `${Math.floor(p.x)}, ${Math.floor(p.y)}` : ""; }
function renderStat() { const e = q("[data-tx=stat]"), C = S.C; if (!e || !C) return; const l = curL(C); e.textContent = `${H.texLabel(S.o, C.name)}  ${C.W}×${C.h}  |  ${T("塗る先")}: ${l ? layName(l) + (S.field === "m" ? ` (${T("マスク")})` : "") : T("塗ると、レイヤーができます")}`; }

// ---------------------------------------------------------------- 色
const hsv = (() => { const f = (r, gr, b) => { r /= 255; gr /= 255; b /= 255; const mx = Math.max(r, gr, b), d = mx - Math.min(r, gr, b); let h = 0; if (d) h = mx === r ? ((gr - b) / d) % 6 : mx === gr ? (b - r) / d + 2 : (r - gr) / d + 4; return [((h * 60) + 360) % 360, mx ? d / mx : 0, mx]; }; return f; })();
const rgbHsv = (h, s, v) => { const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c, [r, gr, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x]; return [(r + m) * 255, (gr + m) * 255, (b + m) * 255]; };
let HS = [0, 0, 0];
function setCol(c, from = "") { O.col = c; saveO(); if (from !== "hsv") { const n = hsv(...rgbOf(c)); HS = [n[1] < 0.004 || n[2] < 0.004 ? HS[0] : n[0], n[2] < 0.004 ? HS[1] : n[1], n[2]]; } renderCol(from); }
function renderCol(from = "") {
  const cv = q("[data-tx=cw]"); if (!cv) return; const r = dprOf(), N = 168; if (cv.width !== N * r) { cv.width = cv.height = N * r; } const x = cv.getContext("2d"), c = N / 2, R = c - 2, r0 = R - 17, s = (r0 - 6) * 1.414, o = c - s / 2; x.setTransform(r, 0, 0, r, 0, 0); x.clearRect(0, 0, N, N);
  const gr = x.createConicGradient(0, c, c); for (let i = 0; i <= 12; i++) gr.addColorStop(i / 12, `hsl(${i * 30},100%,50%)`); x.strokeStyle = gr; x.lineWidth = 17; x.beginPath(); x.arc(c, c, R - 8.5, 0, 7); x.stroke();
  x.fillStyle = `hsl(${HS[0]},100%,50%)`; x.fillRect(o, o, s, s); let g1 = x.createLinearGradient(o, 0, o + s, 0); g1.addColorStop(0, "#fff"); g1.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g1; x.fillRect(o, o, s, s); g1 = x.createLinearGradient(0, o, 0, o + s); g1.addColorStop(0, "rgba(0,0,0,0)"); g1.addColorStop(1, "#000"); x.fillStyle = g1; x.fillRect(o, o, s, s);
  const dot = (X, Y, q0) => { x.lineWidth = 3; x.strokeStyle = "#000"; x.beginPath(); x.arc(X, Y, q0, 0, 7); x.stroke(); x.lineWidth = 1.6; x.strokeStyle = "#fff"; x.stroke(); }, a = (HS[0] * Math.PI) / 180; dot(c + Math.cos(a) * (R - 8.5), c + Math.sin(a) * (R - 8.5), 7); dot(o + HS[1] * s, o + (1 - HS[2]) * s, 6);
  for (const [k, v] of [["c1", O.col], ["c2", O.col2]]) { const e = q(`[data-tx=${k}]`); if (e) e.style.background = v; } if (from !== "hex") { const h = q('[data-tk="$hex"]'); if (h) h.value = O.col; } const V = [Math.round(HS[0]), Math.round(HS[1] * 100), Math.round(HS[2] * 100)]; ["$h", "$s", "$v"].forEach((k, i) => { for (const el of ui.querySelectorAll(`[data-tk="${k}"]`)) if (el !== document.activeElement) el.value = V[i]; });
  for (const el of ui.querySelectorAll('[data-tk="col2"]')) el.value = O.col2;
}
const PAL0 = ["#000000", "#ffffff", "#8a8f98", "#f7dcc9", "#e8b796", "#c98a6b", "#e0607a", "#d9363e", "#f08a3c", "#f7c948", "#6fbf73", "#2f8f6b", "#4fb3d9", "#3a6fd8", "#7a5bd0", "#c774c9", "#5b3a2e", "#2b2230"];
function addRecent(c) { if (O.recent[0] === c) return; O.recent = [c, ...O.recent.filter((x) => x !== c)].slice(0, 12); saveO(); renderPal(); }
function renderPal() { const p = q("[data-tx=pal]"); if (!p) return; const L = O.pal || PAL0, sw = (c, i, k) => `<button data-tcol="${c}" data-pi="${k ? i : ""}" data-no-theme style="background:${c}" title="${c}"></button>`; p.innerHTML = `<div class="sws" data-tx="rec">${O.recent.map((c, i) => sw(c, i)).join("") || `<span class="tnote">${esc(T("使った色がここに並びます"))}</span>`}</div><div class="sws">${L.map((c, i) => sw(c, i, 1)).join("")}<button data-tc="paladd"${tip("今の色をパレットに足します。パレットの色は右クリックで消せます")}>＋</button></div>`; }
function wheelDrag(e) {
  const cv = e.currentTarget, R0 = cv.getBoundingClientRect(), N = 168, c = N / 2, R = c - 2, r0 = R - 17, s = (r0 - 6) * 1.414, o = c - s / 2, at = (v) => [((v.clientX - R0.left) / R0.width) * N, ((v.clientY - R0.top) / R0.height) * N], [X, Y] = at(e), ring = Math.hypot(X - c, Y - c) > r0 - 1; cv.setPointerCapture(e.pointerId);
  const mv = (v) => { const [x, y] = at(v); if (ring) HS[0] = ((Math.atan2(y - c, x - c) * 180) / Math.PI + 360) % 360; else { HS[1] = clamp((x - o) / s, 0, 1); HS[2] = clamp(1 - (y - o) / s, 0, 1); } setCol(hexOf(...rgbHsv(...HS)), "hsv"); }, up0 = () => { cv.removeEventListener("pointermove", mv); cv.removeEventListener("pointerup", up0); cv.removeEventListener("pointercancel", up0); }; mv(e); cv.addEventListener("pointermove", mv); cv.addEventListener("pointerup", up0); cv.addEventListener("pointercancel", up0);
}

// ---------------------------------------------------------------- レイヤー
const layName = (l) => l.n || T(l.k === "F" ? "フォルダ" : l.k === "J" ? "色調補正" : "レイヤー");
const ps = (pa) => pa.join("."), pa0 = (s) => String(s).split(".").map(Number);
let lyT = 0; const layersSoon = () => { clearTimeout(lyT); lyT = setTimeout(() => { if (S.on) { renderLayers(); renderStat(); renderTop(); if (O.tool === "move") renderOpts(); } }, 40); };
function renderRight() {
  if (!ui.querySelector(".txtop")) return; if (winOn("layer")) renderLayers(); if (winOn("adj")) renderAdj(); renderHist(); renderStat(); if (O.tool === "move") renderOpts();
}
function renderLayers() {
  const box = q("[data-tx=lays]"); if (!box || !S.C) return; const C = S.C, sel = ps(C.pa), md = (l) => (l.m && l.m !== "source-over" && l.m !== "pass" ? T((D.PAINT_MODES.find((z) => z[0] === l.m) || [0, ""])[1]) : ""), act = document.activeElement;
  const row = (l, p, inF) => { const pp = ps(p), on = pp === sel, th = l.k === "F" ? `<span class="th tt">📁</span>` : l.k === "J" ? `<span class="th tt">◐</span>` : `<canvas class="th${on && S.field === "d" ? " tgt" : ""}" data-lth="${pp}" width="40" height="40" data-lf="d"></canvas>`, sub = [md(l), (l.o ?? 1) < 1 ? Math.round((l.o ?? 1) * 100) + "%" : "", adjOn(l.adj) && l.k !== "J" ? T("補正") : "", l.a ? T("透明保護") : ""].filter(Boolean).join("・");
    return `<div class="lyr${on ? " sel" : ""}${l.v ? "" : " hid"}${inF ? " inf" : ""}" data-lp="${pp}" draggable="true"><button class="eye" data-lc="v"${tip(l.v ? "隠す" : "見せる")}>${l.v ? "👁" : "◌"}</button>${l.k === "F" ? `<button class="fo" data-lc="open"${tip("開く・閉じる")}>${l.open === false ? "▸" : "▾"}</button>` : ""}${l.c ? `<b class="cl"${tip("下のレイヤーで切り抜く")}>↳</b>` : ""}${th}${l.mk ? `<canvas class="th mk${on && S.field === "m" ? " tgt" : ""}${l.mo ? " off" : ""}" data-lth="${pp}" data-lf="m" width="40" height="40"${tip("マスク(黒い所は隠れます)。押すと、ブラシで出す・消しゴムで隠すように塗れます")}></canvas>` : ""}<span class="ln" data-no-i18n><b>${esc(layName(l))}</b>${sub ? `<i>${esc(sub)}</i>` : ""}</span>${l.lk ? `<span${tip("ロック中")}>🔒</span>` : ""}</div>`; };
  let h = ""; for (let i = C.L.length - 1; i >= 0; i--) { const l = C.L[i]; h += row(l, [i], false); if (l.k === "F" && l.open !== false) for (let j = (l.L || []).length - 1; j >= 0; j--) h += row(l.L[j], [i, j], true); }
  if (C.ovl) h += `<div class="lyr base"><button class="eye" data-lc="base"${tip("2D の画面で、元の絵を見せる・隠す")}>${O.hideBase ? "◌" : "👁"}</button><canvas class="th" data-lth="base" width="40" height="40"></canvas><span class="ln"><b>${esc(T("元の絵"))}</b><i>${esc(T("描き込めません"))}</i></span></div>`;
  if (!act?.closest?.(".lyr input")) box.innerHTML = h; const l = curL(C), pr = q("[data-tx=lpro]"), i = C.pa[C.pa.length - 1], ct = l ? cont(C) : [];
  if (!pr.contains(act) || act.type === "checkbox" || !l) pr.innerHTML = l ? `<label class="fl">${esc(T("合成"))}<select data-tk="$m">${(l.k === "F" ? [["pass", "通過"], ...D.PAINT_MODES] : D.PAINT_MODES).map(([k, n]) => `<option value="${k}"${(l.m || (l.k === "F" ? "pass" : "source-over")) === k ? " selected" : ""}>${esc(T(n))}</option>`).join("")}</select></label>${rg("$o", "不透明度(%)", 0, 100, 1, Math.round((l.o ?? 1) * 100))}<div class="row lyt">${[["c", "切り抜き", l.c, "すぐ下のレイヤーの絵のある所だけに出します", i === 0], ["a", "透明保護", l.a, "今ある絵の上だけに塗ります", !!l.k], ["lk", "ロック", l.lk, "このレイヤーに塗れなくします"]].map(([k, n, on, t, dis]) => `<button data-lt="${k}" class="${on ? "on" : ""}"${dis ? " disabled" : ""}${tip(t)}>${esc(T(n))}</button>`).join("")}${l.mk ? `<button data-tc="k:off" class="${l.mo ? "" : "on"}"${tip("マスクを使う・使わない")}>${esc(T("マスク"))}</button>` : ""}</div>` : `<div class="tnote">${esc(T("塗ると、レイヤーができます"))}</div>`;
  for (const [c, dis] of [["l:del", !l], ["l:dup", !l], ["l:up", !l], ["l:down", !l], ["l:merge", !(l && !l.k && i > 0 && ct[i - 1] && !ct[i - 1].k)], ["k:add", !l || !!l.mk], ["k:del", !l?.mk], ["k:apply", !l?.mk || !!l.k], ["l:ren", !l]]) { const b = q(`[data-tc="${c}"]`); if (b) b.disabled = dis; } thumbSoon();
}
let thR = 0; function thumbSoon() { if (thR) return; thR = 1; (window.requestIdleCallback || ((f) => setTimeout(f, 60)))(() => { thR = 0; if (!S.on || !S.C) return; if (S.drag) { setTimeout(thumbSoon, 300); return; } const C = S.C; for (const cv of ui.querySelectorAll("canvas[data-lth]")) try { const x = cv.getContext("2d"), k = cv.dataset.lth; x.clearRect(0, 0, 40, 40); if (k === "base") { const b = baseCv(C); if (b) x.drawImage(b, 0, 0, 40, 40); continue; } const l = D.paintAt(C.L, pa0(k)); if (!l) continue; if (cv.dataset.lf === "m") { const im = D.paintImg(l.mk, "@"); x.fillStyle = "#000"; x.fillRect(0, 0, 40, 40); if (im) x.drawImage(im, 0, 0, 40, 40); } else D.paintThumb({ ...l, mk: null, adj: null }, spec().paintImg, cv, null, spec().paintSel); } catch { } }, { timeout: 500 }); }
function edit(label, fn, all = true) { const C = S.C, it = begin(C, T(label)); if (fn(C) === false) return; if (all) composeAll(C); commit(it, C); renderRight(); drawOver(); }
function layCmd(c) {
  const C = S.C, l = curL(C), i = C.pa[C.pa.length - 1], ct = l ? cont(C) : C.L; commitPlace();
  if (c === "add") edit("新しいレイヤー", () => { insertL(C, newLayer(C)); S.field = "d"; }, false); else if (c === "fold") edit("新しいフォルダ", () => insertL(C, { k: "F", n: T("フォルダ"), v: 1, o: 1, m: "pass", open: true, L: [] }), false);
  else if (c === "adj") { edit("色調補正レイヤー", () => insertL(C, { k: "J", n: T("色調補正"), v: 1, o: 1, c: 0, bs: 1 }), false); openWin("adj"); }
  else if (c === "base") edit("元の絵をレイヤーに写す", () => { const b = baseCv(C); if (!b) return false; const k = D.paintKey(), cv = mkCv(C.W, C.h); cv.getContext("2d", RF).drawImage(b, 0, 0); D.paintImgPut(k, cv); S.own.add(k); C.L.unshift({ ...newLayer(C, T("元の絵の写し")), d: [["I", k, 0.5, 0.5, 1, 1]] }); C.pa = [0]; });
  else if (c === "flat") edit("見えている塗りを 1 枚にまとめる", () => { if (!C.L.some((z) => z.v)) return false; const k = D.paintKey(), cv = mkCv(C.W, C.h); cv.getContext("2d", RF).drawImage(C.comp, 0, 0); D.paintImgPut(k, cv); S.own.add(k); C.L = [{ ...D.paintNewLayer(T("まとめた絵")), d: [["I", k, 0.5, 0.5, 1, 1]] }]; C.pa = [0]; });
  else if (!l) return;
  else if (c === "del") edit("レイヤーを消す", () => { ct.splice(i, 1); C.pa = ct.length ? [...C.pa.slice(0, -1), Math.max(0, i - 1)] : C.pa.length > 1 ? [C.pa[0]] : [0]; S.field = "d"; });
  else if (c === "dup") edit("レイヤーを複製", () => { ct.splice(i + 1, 0, { ...JSON.parse(JSON.stringify(l)), n: layName(l) + " " + T("コピー") }); C.pa = [...C.pa.slice(0, -1), i + 1]; own(ct[i + 1]); });
  else if (c === "up" || c === "down") edit("レイヤーの順番", () => { const j = i + (c === "up" ? 1 : -1); if (j >= 0 && j < ct.length) { [ct[i], ct[j]] = [ct[j], ct[i]]; C.pa = [...C.pa.slice(0, -1), j]; } else if (C.pa.length > 1) { const f = C.pa[0]; ct.splice(i, 1); const z = f + (c === "up" ? 1 : 0); C.L.splice(z, 0, l); C.pa = [z]; } else return false; });
  else if (c === "merge") edit("下のレイヤーと結合", () => { const lo = ct[i - 1]; if (!lo || lo.k || l.k) return false; const cv = D.paintFlatten(C.ovl ? baseCv(C) : null, C.W, C.h, [{ ...lo, o: 1, m: "", c: 0, v: 1 }, { ...l, v: 1 }], spec().paintImg, true, spec().paintSel), k = D.paintKey(); D.paintImgPut(k, cv); S.own.add(k); ct.splice(i - 1, 2, { ...D.paintNewLayer(layName(lo)), o: lo.o, m: lo.m, c: lo.c, d: [["I", k, 0.5, 0.5, 1, 1]] }); C.pa = [...C.pa.slice(0, -1), i - 1]; });
  else if (c === "ren") renameL(q(`.lyr[data-lp="${ps(C.pa)}"]`));
}
// 複製したレイヤーは、元と同じ絵を指しているので、次に塗るときに写しを作らせる
function own(l) { if (l.k === "F") (l.L || []).forEach(own); else { const k = l.d?.length === 1 && l.d[0][0] === "I" ? l.d[0][1] : null; if (k && S.own.has(k)) { const cv = mkCv(S.C.W, S.C.h), n = D.paintKey(); cv.getContext("2d", RF).drawImage(D.paintImg(k, "@"), 0, 0); D.paintImgPut(n, cv); S.own.add(n); l.d = [["I", n, ...l.d[0].slice(2)]]; } } if (l.mk && S.own.has(l.mk)) { const cv = mkCv(S.C.W, S.C.h), n = D.paintKey(); cv.getContext("2d", RF).drawImage(D.paintImg(l.mk, "@"), 0, 0); D.paintImgPut(n, cv); S.own.add(n); l.mk = n; } }
function maskCmd(c) {
  const C = S.C, l = curL(C); if (!l) return; if (c === "off") { edit("マスクの入り切り", () => { l.mo = l.mo ? 0 : 1; }); return; } if (c === "del") { edit("マスクを消す", () => { delete l.mk; delete l.mo; S.field = "d"; }); return; }
  if (c === "apply") { edit("マスクを絵に反映", () => { if (l.k) return false; const k = D.paintKey(), cv = D.paintFlatten(null, C.W, C.h, [{ ...l, v: 1, o: 1, c: 0, m: "", adj: null, mo: 0 }], spec().paintImg, true, spec().paintSel); D.paintImgPut(k, cv); S.own.add(k); l.d = [["I", k, 0.5, 0.5, 1, 1]]; l.t = [0, 0, 1, 0]; delete l.w; delete l.wb; delete l.fl; delete l.f; delete l.mk; delete l.mo; S.field = "d"; }); return; }
  if (c === "add" || c === "sel") edit("マスクを付ける", () => { const k = D.paintKey(), cv = mkCv(C.W, C.h), x = cv.getContext("2d", RF), a = C.sel?.a; if (a) { const im = x.createImageData(C.W, C.h); for (let i = 0; i < a.length; i++) { im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = 255; im.data[i * 4 + 3] = a[i]; } x.putImageData(im, 0, 0); } else { x.fillStyle = "#fff"; x.fillRect(0, 0, C.W, C.h); } D.paintImgPut(k, cv); S.own.add(k); l.mk = k; delete l.mo; S.field = "m"; if (a) setSel(C, null, true); });
}
function renameL(row) { const l = curL(S.C), sp = row?.querySelector(".ln"); if (!l || !sp) return; const inp = document.createElement("input"); inp.type = "text"; inp.value = layName(l); sp.replaceWith(inp); inp.focus(); inp.select(); let done = false; const end = (ok) => { if (done) return; done = true; const v = inp.value.trim(); inp.remove(); if (ok && v && v !== l.n) edit("レイヤーの名前", () => { l.n = v; }, false); else renderLayers(); }; inp.addEventListener("blur", () => end(true)); inp.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") end(true); if (e.key === "Escape") end(false); }); }
// 不透明度などをドラッグしている間は 1 回の作業としてまとめる
let gst = null; function gStart(label) { if (!gst) gst = begin(S.C, T(label)); } function gEnd() { if (!gst) return; const it = gst; gst = null; commit(it, S.C); }
let coR = 0; const composeSoon = () => { if (!coR) coR = requestAnimationFrame(() => { coR = 0; if (S.on) { composeAll(S.C); drawOver(); } }); };

// ---------------------------------------------------------------- 補正・フィルター
let adjBox = null;
function renderAdj() {
  const l = curL(S.C); if (!q("[data-tx=adjb]")) return; if (!adjBox) { adjBox = q("[data-tx=adjb]"); bindAdjPanel(adjBox, { get: () => curL(S.C), stats: () => { try { flat(S.C); return adjStats(S.C.flatCv); } catch { return null; } }, after: () => renderAdj(), apply: (fn, p = {}) => { const x = curL(S.C); if (!x) return; if (p.start) { gEnd(); gStart("補正"); } fn(x); delete x.asel; composeSoon(); if (p.end) { gEnd(); layersSoon(); } } }); }
  const ok = l && l.k !== "F"; adjBox.innerHTML = ok ? adjPanelHtml(l, { target: layName(l) }) : `<div class="tnote">${esc(T("補正するレイヤーを選んでください。人物の元の絵の色を変えるときは「◐ 色調補正」レイヤーを足します。"))}</div>`; adjBox.querySelector('details[data-adjg="sel"]')?.remove(); const m = adjBox.querySelector('details[data-adjg="main"]'); if (m && !m.open) m.open = true;
  q("[data-tx=adjx]").innerHTML = l?.k === "J" ? ck("$bs", "元の絵にも掛ける", !!l.bs, "外すと、下のレイヤーの塗りだけに掛けます") : "";
}
const FLT = [["blur", "ぼかす"], ["sharp", "くっきり"], ["mosaic", "モザイク"], ["noise", "ざらざら(ノイズ)"], ["line", "ふちに線を付ける"], ["mono", "白黒にする"], ["inv", "色を反転する"], ["map", "明るさを 2 色に置き換える"]];
function runFilter() {
  const C = S.C, k = q('[data-tk="$fk"]').value, amt = +q('[data-tk="$fa"]').value || 1; const E = opStart(C, T(FLT.find((f) => f[0] === k)[1])); if (!E) return; const W = C.W, h = C.h, s = W / 1024, src = mkCv(W, h), x = src.getContext("2d", RF); x.putImageData(new ImageData(E.B, W), 0, 0); let out = null;
  if (k === "line") { let r = null, x0 = W, y0 = h, x1 = -1, y1 = -1; for (let y = 0, i = 3; y < h; y++) for (let z = 0; z < W; z++, i += 4) if (E.B[i] > 100) { if (z < x0) x0 = z; if (z > x1) x1 = z; if (y < y0) y0 = y; if (y > y1) y1 = y; } if (x1 < 0) { opCancel(E); return; } const c = mkCv(x1 - x0 + 1, y1 - y0 + 1); c.getContext("2d", RF).drawImage(src, -x0, -y0); r = outlineCanvas(c, amt * s * 0.5, 0, O.col, 1); const o = mkCv(W, h), z = o.getContext("2d", RF); if (r) z.drawImage(r.cv, x0 - r.pad, y0 - r.pad); z.drawImage(src, 0, 0); out = z.getImageData(0, 0, W, h).data; }
  else if (k === "blur" || k === "sharp") { const o = mkCv(W, h), z = o.getContext("2d", RF); z.filter = `blur(${amt * s * (k === "blur" ? 0.5 : 0.12)}px)`; z.drawImage(src, 0, 0); const b = z.getImageData(0, 0, W, h).data; if (k === "blur") out = b; else { out = new Uint8ClampedArray(E.B); for (let i = 0; i < out.length; i += 4) for (let c = 0; c < 3; c++) out[i + c] = E.B[i + c] + (E.B[i + c] - b[i + c]) * 1.2; } }
  else if (k === "mosaic") { const n = Math.max(2, Math.round(amt * s)), o = mkCv(Math.ceil(W / n), Math.ceil(h / n)), z = o.getContext("2d", RF); z.imageSmoothingQuality = "high"; z.drawImage(src, 0, 0, W / n, h / n); const p = mkCv(W, h), y = p.getContext("2d", RF); y.imageSmoothingEnabled = false; y.drawImage(o, 0, 0, o.width * n, o.height * n); out = y.getImageData(0, 0, W, h).data; }
  else { out = new Uint8ClampedArray(E.B); const c1 = rgbOf(O.col), c2 = rgbOf(O.col2); for (let i = 0; i < out.length; i += 4) { if (!out[i + 3]) continue; const y = (out[i] * 0.299 + out[i + 1] * 0.587 + out[i + 2] * 0.114) / 255; if (k === "noise") { const n = (Math.random() - 0.5) * amt * 2; for (let c = 0; c < 3; c++) out[i + c] += n; } else if (k === "mono") out[i] = out[i + 1] = out[i + 2] = y * 255; else if (k === "inv") for (let c = 0; c < 3; c++) out[i + c] = 255 - out[i + c]; else for (let c = 0; c < 3; c++) out[i + c] = c1[c] + (c2[c] - c1[c]) * y; } }
  const n = W * h; for (let i = 0; i < n; i++) { const a = out[i * 4 + 3] / 255; if (!a && !E.B[i * 4 + 3]) continue; mixTo(E, i, out[i * 4] * a, out[i * 4 + 1] * a, out[i * 4 + 2] * a, a, 1); } opEnd(E);
}

// ---------------------------------------------------------------- 履歴・出し入れ
function renderHist() { const b = q("[data-tx=hist]"); if (!b || !winOn("hist")) return; b.innerHTML = `<button data-hi="0" class="${S.hp === 0 ? "on" : ""}">${esc(T("塗り始める前"))}</button>` + S.hist.map((h, i) => `<button data-hi="${i + 1}" class="${S.hp === i + 1 ? "on" : ""}${i >= S.hp ? " off" : ""}">${i + 1}. ${esc(h.label)}</button>`).join(""); b.querySelector(".on")?.scrollIntoView({ block: "nearest" }); }
function goHist(n) { let c = 400; while (S.hp > n && c--) stepHist(-1); while (S.hp < n && c--) stepHist(1); }
function savePng(cv, name) { cv.toBlob((b) => { if (!b) return; const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = name.replace(/[^0-9A-Za-z\u3040-\u30ff\u4e00-\u9fff _.-]/g, "_") + ".png"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }, "image/png"); }
async function ioCmd(c) {
  const C = S.C, nm = H.texLabel(S.o, C.name) || "texture"; commitPlace();
  if (c === "all") { flat(C); savePng(C.flatCv, nm); } else if (c === "paint") savePng(C.comp, nm + "_" + T("塗り"));
  else if (c === "uv") { const F = geoOf(C).F, cv = mkCv(C.W, C.h), x = cv.getContext("2d", RF); x.strokeStyle = "#00a0ff"; x.lineWidth = Math.max(1, C.W / 1400); x.beginPath(); for (let t = 0; t < F.nt; t++) { const a = F.T[t * 3] * 2, b = F.T[t * 3 + 1] * 2, d = F.T[t * 3 + 2] * 2; x.moveTo(F.U[a], F.U[a + 1]); x.lineTo(F.U[b], F.U[b + 1]); x.lineTo(F.U[d], F.U[d + 1]); x.closePath(); } x.stroke(); savePng(cv, nm + "_UV"); }
  else if (c === "in") pickImage();
  else if (c === "ao" || c === "light") {
    notify(T(c === "ao" ? "すき間の影を計算しています…" : "光と影を計算しています…")); await new Promise((r) => setTimeout(r, 30)); let cv = null; try { cv = c === "ao" ? await H.bakeAO(S.o, C.name) : bakeLight(C); } catch (e) { console.warn("[CCA 3D] bake", e); } if (!cv || !S.on) { notify(T("計算できませんでした"), "error"); return; }
    edit(c === "ao" ? "すき間の影" : "光と影", () => { const k = D.paintKey(), o = mkCv(C.W, C.h), x = o.getContext("2d", RF); x.imageSmoothingQuality = "high"; x.drawImage(cv, 0, 0, C.W, C.h); D.paintImgPut(k, o); S.own.add(k); insertL(C, { ...newLayer(C, T(c === "ao" ? "すき間の影" : "光と影")), m: "multiply", o: c === "ao" ? 0.6 : 0.5, d: [["I", k, 0.5, 0.5, 1, 1]] }); }); notify(T("乗算のレイヤーとして足しました。不透明度で強さを変えられます"));
  } else if (c === "clr") { if (!C.L.length || !(await H.confirm("この絵の塗りとレイヤーを全部消します。よろしいですか?"))) return; edit("この絵の塗りを全部消す", () => { C.L = []; C.pa = [0]; S.field = "d"; }); }
}
// 今の視点の左上からの光で、明るい所・影の所を絵に焼く(乗算用)
function bakeLight(C) {
  const G = geoOf(C), N = G.N, F = G.F, E = g.cam.matrixWorld.elements, L = [E[0] * -0.45 + E[4] * 0.7 + E[8] * 0.55, E[1] * -0.45 + E[5] * 0.7 + E[9] * 0.55, E[2] * -0.45 + E[6] * 0.7 + E[10] * 0.55], l = Math.hypot(...L), cv = mkCv(C.W, C.h), x = cv.getContext("2d", RF), im = x.createImageData(C.W, C.h), d = im.data;
  eachTexel(F, (i, t, a, b, c) => { const A = F.T[t * 3] * 3, B = F.T[t * 3 + 1] * 3, Q = F.T[t * 3 + 2] * 3, nx = N[A] * a + N[B] * b + N[Q] * c, ny = N[A + 1] * a + N[B + 1] * b + N[Q + 1] * c, nz = N[A + 2] * a + N[B + 2] * b + N[Q + 2] * c, v = (nx * L[0] + ny * L[1] + nz * L[2]) / (l * (Math.hypot(nx, ny, nz) || 1)), k = clamp((v + 0.35) / 0.75, 0, 1), s = k * k * (3 - 2 * k); d[i * 4] = 150 + 105 * s; d[i * 4 + 1] = 135 + 120 * s; d[i * 4 + 2] = 165 + 90 * s; d[i * 4 + 3] = 255; }); x.putImageData(im, 0, 0); return cv;
}

// ---------------------------------------------------------------- 表示の設定
function setCtx(name, quiet) { if (S.C?.name === name) return true; if (S.place) commitPlace(); if (S.C && PT.hid.length) partShow(false); const C = getCtx(name); if (!C) { notify(T("この部品には絵がありません"), "warn"); return false; } S.C = C; S.work = null; S.field = "d"; S.uz = 0; if (PT.hid.length) partShow(false); PT.link = null; PT.hov = PT.list = 0; if (S.solo) solo(true); partList(); partOpen(); partSoon(); if (!quiet) { renderTop(); renderRight(); renderOpts(); renderStat(); } uvFit(); drawOver(); return true; }
function solo(on) { for (const m of S.soM || []) m.layers.enable(0); for (const m of S.soH || []) m.visible = true; S.soM = []; S.soH = []; S.solo = on; if (on) S.o.node.traverse((m) => { if (!m.isMesh || m.userData.helper) return; const ms = [].concat(m.material); if (!ms.some((z) => z?.name === S.C.name)) { if (m.layers.test(g.cam.layers)) { m.layers.disable(0); S.soM.push(m); } } else if (ms.length > 1) for (const z of ms) if (z && z.name !== S.C.name && z.visible !== false) { z.visible = false; S.soH.push(z); } }); poseChanged(); H.need(); renderTop(); drawOver(); }
// ---------------------------------------------------------------- ミニウィンドウ(タイトルの所をドラッグで移動・右下で大きさ・たたむ・閉じる)
const WINS = { tools: "道具", opts: "道具の設定", color: "色", layer: "レイヤー", part: "パーツ", uv: "2D", view: "見え方", adj: "補正", hist: "履歴", io: "出し入れ" };
// 初めの並び。ax・ay = どの端から測るか(画面の大きさが変わっても、近い端からの距離を保つ)
function winDef(k, W, h) {
  const nr = W < 900, tw = Math.min(W - 16, 13 * 50 + 14), ch = winEl("color")?.offsetHeight || 420;
  if (nr) return { tools: { ax: "l", x: 6, ay: "b", y: 6, w: W - 12, open: true }, view: { ax: "l", x: 6, ay: "t", y: 6, w: W - 12, open: true, fold: true }, opts: { ax: "l", x: 6, ay: "b", y: 120, w: Math.min(280, W - 12), h: 260 }, color: { ax: "r", x: 6, ay: "t", y: 46, w: 250 }, layer: { ax: "r", x: 6, ay: "b", y: 120, w: 270, h: 280 }, uv: { ax: "l", x: 6, ay: "t", y: 46, w: W - 12, h: h * 0.45 }, part: { ax: "l", x: 6, ay: "t", y: 46, w: Math.min(270, W - 12), h: Math.round(h * 0.42) } }[k] || { ax: "l", x: 20, ay: "t", y: 60, w: 290, h: 340 };
  return { tools: { ax: "l", x: Math.round((W - tw) / 2), ay: "b", y: 10, w: tw, open: true }, view: { ax: "l", x: Math.round((W - Math.min(610, W * 0.44)) / 2), ay: "t", y: 10, w: Math.min(610, W * 0.44), open: true }, color: { ax: "l", x: 10, ay: "t", y: 10, w: 256, open: true }, opts: h - ch > 230 ? { ax: "l", x: 10, ay: "b", y: 10, w: 256, h: h - ch - 28, open: true } : { ax: "l", x: 274, ay: "b", y: 10, w: 256, h: Math.min(420, h - 90), open: true },
    uv: { ax: "r", x: 10, ay: "t", y: 10, w: clamp(Math.round(W * 0.26), 300, 460), h: Math.round(h * 0.46), open: true }, layer: { ax: "r", x: 10, ay: "b", y: 10, w: 288, h: Math.round(h * 0.48), open: true }, adj: { ax: "r", x: 310, ay: "b", y: 90, w: 300, h: Math.min(460, h - 120) }, part: { ax: "l", x: 274, ay: "t", y: Math.round(h * 0.12), w: 238, h: Math.round(h * 0.6), open: W > 1250 }, hist: { ax: "l", x: 276, ay: "t", y: 60, w: 230, h: 300 }, io: { ax: "l", x: 276, ay: "t", y: 90, w: 270, h: 320 } }[k];
}
const winBox = () => ui.querySelector(".txdesk"), winEl = (k) => q(`.txw[data-w="${k}"]`);
function winSt(k) { const b = winBox(); return { ...winDef(k, b?.clientWidth || 1200, b?.clientHeight || 700), ...(O.win[k] || {}) }; }
const winOn = (k) => { const w = winSt(k); return !!w.open && !w.fold; };
function winSet(k, v) { O.win[k] = { ...winSt(k), ...v }; saveO(); }
function placeWin(k) {
  const e = winEl(k), b = winBox(); if (!e || !b.clientWidth) return; const w = winSt(k), W = b.clientWidth, h = b.clientHeight, big = S.big === k; e.hidden = !w.open; e.classList.toggle("fold", !!w.fold); e.classList.toggle("big", big); if (!w.open) return;
  const ww = big ? W - 20 : Math.min(k === "part" ? Math.max(w.w, 304) : w.w, W - 8); e.style.width = ww + "px"; e.style.height = w.fold ? "auto" : big ? h - 20 + "px" : w.h ? Math.min(w.h, h - 8) + "px" : "auto"; const eh = e.offsetHeight; if (big) { e.style.left = e.style.top = "10px"; e.style.zIndex = 0; return; }
  e.style.left = clamp(w.ax === "r" ? W - w.x - ww : w.x, Math.min(0, 60 - ww), W - 60) + "px"; e.style.top = clamp(w.ay === "b" ? h - w.y - eh : w.y, 0, Math.max(0, h - 30)) + "px"; e.style.zIndex = w.z || 1;
}
function placeWins() { for (const k of ["color", ...Object.keys(WINS)]) placeWin(k); }
let winZ = 10; function winTop(k) { const e = winEl(k); if (e && +e.style.zIndex !== winZ) { e.style.zIndex = ++winZ; O.win[k] = { ...winSt(k), z: winZ }; } }
function winFill(k) { if (k === "layer") renderLayers(); else if (k === "adj") renderAdj(); else if (k === "hist") renderHist(); else if (k === "opts") renderOpts(); else if (k === "uv") { requestAnimationFrame(() => { uvFit(); drawOver(); }); } else if (k === "color") { renderCol(); renderPal(); } else if (k === "part") { partList(); partOpen(); } }
function openWin(k, on = true) { if (!on && S.big === k) S.big = null; winSet(k, { open: on, ...(on ? { fold: false } : {}) }); placeWin(k); if (on) { winTop(k); winFill(k); } renderTop(); }
function winBig(k) { S.big = S.big === k ? null : k; placeWins(); }
// 画面の端・ほかの窓の端に、近づくと吸い付く
function winSnap(e, x, y, w, h) { const b = winBox(), X = [0, 10, b.clientWidth, b.clientWidth - 10], Y = [0, 10, b.clientHeight, b.clientHeight - 10]; for (const o of ui.querySelectorAll(".txw:not([hidden])")) if (o !== e) { X.push(o.offsetLeft - 8, o.offsetLeft, o.offsetLeft + o.offsetWidth, o.offsetLeft + o.offsetWidth + 8); Y.push(o.offsetTop - 8, o.offsetTop, o.offsetTop + o.offsetHeight, o.offsetTop + o.offsetHeight + 8); } const f = (v, l, A) => { let best = v, d = 8; for (const a of A) { if (Math.abs(a - v) < d) { d = Math.abs(a - v); best = a; } if (Math.abs(a - v - l) < d) { d = Math.abs(a - v - l); best = a - l; } } return best; }; return [f(x, w, X), f(y, h, Y)]; }
function winDrag(e, k) {
  const el = winEl(k), b = winBox(), rs = e.target.closest("[data-wr]"), hd = e.target.closest(".txh"); if (S.big !== k) winTop(k); if (e.button !== 0 || (!rs && (!hd || e.target.closest("button")))) return; e.preventDefault(); if (S.big === k) return; const x0 = e.clientX, y0 = e.clientY, L = el.offsetLeft, t = el.offsetTop, w = el.offsetWidth, h = el.offsetHeight, cap = rs || hd; cap.setPointerCapture(e.pointerId); let mv = false;
  const go = (v) => { const dx = v.clientX - x0, dy = v.clientY - y0; if (!mv && Math.hypot(dx, dy) < 3) return; mv = true; if (rs) { const nw = clamp(w + dx, k === "tools" ? 62 : 190, b.clientWidth - L), nh = clamp(h + dy, 90, b.clientHeight - t); el.style.width = nw + "px"; if (k !== "tools" && k !== "view") el.style.height = nh + "px"; return; } const [x, y] = v.altKey ? [L + dx, t + dy] : winSnap(el, L + dx, t + dy, w, h); el.style.left = clamp(x, 60 - w, b.clientWidth - 60) + "px"; el.style.top = clamp(y, 0, b.clientHeight - 30) + "px"; };
  const end = () => { cap.removeEventListener("pointermove", go); cap.removeEventListener("pointerup", end); cap.removeEventListener("pointercancel", end); if (!mv) return; const W = b.clientWidth, H0 = b.clientHeight, l2 = el.offsetLeft, t2 = el.offsetTop, w2 = el.offsetWidth, h2 = el.offsetHeight, fold = !!winSt(k).fold, ax = l2 + w2 / 2 > W / 2 ? "r" : "l", ay = t2 + h2 / 2 > H0 / 2 ? "b" : "t"; winSet(k, { ax, x: ax === "r" ? W - l2 - w2 : l2, ay, y: ay === "b" ? H0 - t2 - h2 : t2, w: w2, ...(rs && k !== "tools" && k !== "view" && !fold ? { h: h2 } : {}) }); placeWin(k); };
  cap.addEventListener("pointermove", go); cap.addEventListener("pointerup", end); cap.addEventListener("pointercancel", end);
}
function layout() { placeWins(); renderTop(); requestAnimationFrame(() => { if (S.on) { S.uz = 0; uvFit(); drawOver(); } }); }

// ---------------------------------------------------------------- 値の変更
const NUMK = /^(ers|rt|stp|fill|grad|shp|sel|img)\./;
function setOpt(k, v, el, end) {
  const C = S.C;
  if (k[0] === "$") {
    const l = curL(C), n = +v;
    if (k === "$hex") { const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(v).trim()); if (m) setCol("#" + (m[1].length === 3 ? [...m[1]].map((x) => x + x).join("") : m[1]).toLowerCase(), end ? "" : "hex"); return; }
    if (/^\$[hsv]$/.test(k)) { if (Number.isNaN(n)) return; HS[{ $h: 0, $s: 1, $v: 2 }[k]] = k === "$h" ? clamp(n, 0, 360) : clamp(n, 0, 100) / 100; setCol(hexOf(...rgbHsv(...HS)), "hsv"); return; }
    if (k === "$pw" || k === "$pr") { const P = S.place; if (!P || Number.isNaN(n)) return; if (k === "$pr") P.r = n; else { const r = P.h / P.w; P.w = Math.max(1, n * (P.where === "uv" ? S.C.W : view3().w) / 100); P.h = P.w * r; } placeSoon(); return; }
    if (k === "$free") { S.freeT = !!v; return; } if (!l) return;
    if (/^\$m[xysr]$/.test(k)) { const m = moveInfo(C); if (!m || Number.isNaN(n)) return; gStart("移動・変形"); if (k === "$mx") l.t = [n / 100, m.dy, m.sc, m.rt]; else if (k === "$my") l.t = [m.dx, n / 100, m.sc, m.rt]; else l.t = keepCenter(m, C.W, C.h, k === "$ms" ? clamp(n, 2, 2000) / 100 : m.sc, k === "$mr" ? n : m.rt); composeSoon(); if (end) gEnd(); return; }
    if (k === "$o") { if (Number.isNaN(n)) return; gStart("不透明度"); l.o = clamp(n, 0, 100) / 100; composeSoon(); if (end) { gEnd(); layersSoon(); } return; }
    if (k === "$m") { edit("合成のしかた", () => { l.m = v; }); return; } if (k === "$bs") { edit("色調補正", () => { l.bs = v ? 1 : 0; }); return; } return;
  }
  if (k === "mat") { setCtx(v); return; } if (k === "partFine") { if (Number.isNaN(+v) || v === "") return; O.partFine = clamp(+v, 0, 1); saveO(); if (end) partRun(); return; }
  if (NUMK.test(k)) { const [a, b] = k.split("."); if (typeof DEF[a][b] === "number") { if (Number.isNaN(+v) || v === "") return; v = +v; } O[a][b] = v; } else O[k] = v;
  saveO(); if (end && /^(ers\.same|shp\.(kind|fill|line)|sizeBy)$/.test(k)) renderOpts(); if (k === "col2") renderCol(); if (k === "img.op" && S.place) placeSoon(); drawOver();
}
function onSeg(k, v) {
  const [a, b] = k.split("."); if (b) O[a][b] = v; else O[k] = v; saveO(); renderOpts(); drawOver(); if (k === "sel.kind") { PT.hov = 0; partOpen(); partList(); partSoon(); }
}
function onCmd(c, el) {
  if (c === "close") { closeTex(); return; } if (c === "relay") { H.relay(); return; } if (c === "undo") { stepHist(-1); return; } if (c === "redo") { stepHist(1); return; } if (c === "placeok") { commitPlace(); return; } if (c === "placeno") { cancelPlace(); return; }
  if (c === "plfx" || c === "plfy") { const P = S.place; if (P) { P[c.slice(2)] = !P[c.slice(2)]; placeSoon(); } return; } if (c === "plall") { const P = S.place; if (!P) return; if (P.where !== "uv") { const { kind, cv } = P; cancelPlace(); placeStart(kind, "uv", S.C.W / 2, S.C.h / 2, cv, S.C.W); openWin("uv"); } const Q = S.place; if (Q) { Q.cx = S.C.W / 2; Q.cy = S.C.h / 2; Q.w = S.C.W; Q.h = S.C.h; Q.r = 0; placeSoon(); renderOpts(); } return; }
  if (c === "imgpick") { pickImage(); return; } if (c === "swap") { [O.col, O.col2] = [O.col2, O.col]; setCol(O.col); return; } if (c === "paladd") { const L = (O.pal || PAL0).filter((x) => x !== O.col); O.pal = [...L, O.col].slice(-60); saveO(); renderPal(); return; }
  if (c === "zin") { uvZoom(1.35); return; } if (c === "zout") { uvZoom(1 / 1.35); return; } if (c === "zfit") { uvFit(); drawOver(); return; }
  if (c === "solo") { solo(!S.solo); return; } if (c === "keys") { S.help = !S.help; q("[data-tx=help]").hidden = !S.help; return; } if (c === "winreset") { O.win = {}; saveO(); placeWins(); renderTop(); renderRight(); return; }
  const [a, b] = c.split(":"); if (a === "v") lookAt(b); else if (a === "s") { commitPlace(); selCmd(b); } else if (a === "m") moveCmd(b); else if (a === "l") layCmd(b); else if (a === "k") { commitPlace(); maskCmd(b); } else if (a === "io") ioCmd(b); else if (a === "f") busyRun(runFilter); void el;
}
// 3D の窓の背景。照明は変えないので、塗る色の見え方は同じ
const BGS = [["", "非表示", { sky: "", ground: "", grid: false }, "背景を出しません"], ["day", "青空・草", { sky: "day", ground: "grass", grid: false }, "青空と草地の中で見ます"], ["night", "夜空", { sky: "night", ground: "", grid: false }, "夜空の中で見ます。明るい色や白い髪のふちを見るのに向いています"]];
const setBg = () => H.setBg((BGS.find((b) => b[0] === O.bg) || BGS[0])[2]);
const TGL = [["sym", "左右対称", "人物の左右のまん中で折り返して、反対側にも塗ります。体や顔を傾けたポーズでも、対になる所に塗れます"], ["through", "隠れた所にも塗る", "手前の部品や、裏側に隠れている所にも塗ります。塗る絵が髪などに隠れていても、直接さわれます"], ["solo", "この絵だけ見る", "塗っている絵の部品だけを出し、ほかを隠します"], ["auto", "さわった絵に切り替える", "さわった部品に合わせて、塗る絵を自動で切り替えます"], ["multi", "ほかの絵にもまたがる", "線の下に見えているほかの絵(顔と体の境目など)にも、同じ線を塗ります"], ["soft", "横向きの面は弱く", "ふちの、斜めになった面に色がのびないように、弱く塗ります"]];

function buildUI() {
  const main = ui.querySelector(".main"), vp = ui.querySelector('[data-c="vp"]'), mk = (cls, html) => { const d = document.createElement("div"); d.className = "tx " + cls; d.innerHTML = html; return d; };
  if (!document.getElementById("cca-3dtex-css")) { const s = document.createElement("style"); s.id = "cca-3dtex-css"; s.textContent = adjPanelCss("#cca-3d .tx") + sectionCss("#cca-3d .tx") + BRUSH_CSS.replaceAll("#cca-imged", "#cca-3d .tx") + CSS_TX; document.head.appendChild(s); }
  const top = mk("txtop", `<button data-tc="keys"${tip("キー操作の一覧")}>⌨</button><label class="mt">${esc(T("塗る絵"))}<select data-tk="mat" data-tx="mat"></select></label><button data-tc="undo"${tip("元に戻す(Ctrl+Z)")}>↶</button><button data-tc="redo"${tip("やり直す(Ctrl+Y)")}>↷</button><label class="ck"${tip("左ボタンのドラッグで、3D の窓を回します。塗るときは外してください(外していても、ホイールのボタンか、何もない所からのドラッグで回せます)")}><input type="checkbox" data-tx="lmb"${O.lmb ? " checked" : ""}> ${esc(T("左クリックで回転"))}</label><span class="sp"></span>
    <div class="wts"><span>${esc(T("窓"))}</span>${Object.entries(WINS).map(([k, n]) => `<button data-wt="${k}"${tip("この窓を出す・しまう")}>${esc(T(n))}</button>`).join("")}<button data-tc="winreset"${tip("窓を、最初の場所と大きさに戻します")}>${esc(T("並べ直す"))}</button></div><button data-tc="close" class="pri"${tip("テクスチャの画面を閉じて、3D 編集に戻ります(塗った絵は人物に残ります)")}>← ${esc(T("3D 編集に戻る"))}</button>`);
  const win = (k, html, cls = "") => { const d = mk("txw w-" + k + " " + cls, `<div class="txh"><i class="grip"></i><b data-wtt="${k}">${esc(T(WINS[k]))}</b>${k === "uv" ? `<button data-wc="big"${tip("大きくする・戻す(Tab)")}>⤢</button>` : ""}<button data-wc="fold"${tip("たたむ・開く")}>–</button><button data-wc="close"${tip("閉じる(上の「窓」のボタンで、また出せます)")}>✕</button></div><div class="txb${/tools|view|uv/.test(k) ? "" : " scr"}">${html}</div><span class="rsz" data-wr="1"></span>`); d.dataset.w = k; return d; };
  const desk = mk("txdesk", ""), tools = win("tools", `<div class="tgrid">${TOOLS.map(([k, n, key, ic, t]) => `<button data-tt="${k}" title="${esc(T(n))}(${key})&#10;${esc(T(t))}">${I(ic)}<span>${esc(T(k === "grad" ? "グラデ" : n))}</span></button>`).join("")}</div>`), opts = win("opts", `<div data-tx="opts"></div>`);
  const uv = win("uv", `<div class="uvt"><button data-uvs="all"${tip("2D の絵を、端から端まで全部見せます")}>${esc(T("全体表示"))}</button><button data-uvs="part"${tip("選んだパーツだけを、2D の窓いっぱいに見せます。まだ選んでいないときは、押したあとに、見たい所を 3D か 2D の絵の中で押します")}>${esc(T("部分表示"))}</button></div><div class="uvw" data-tx="uvw"><canvas data-tx="uv"></canvas><canvas data-tx="ou" class="ov"></canvas></div><div class="uvb"><button data-tc="zout"${tip("縮小")}>−</button><span data-tx="uzv">100%</span><button data-tc="zin"${tip("拡大")}>＋</button><button data-tg="partMap"${tip("パーツごとに色を付けて、3D と 2D のどこが同じ場所かを見分けられるようにします")}>${esc(T("色分け"))}</button>${H.relay ? `<button data-tc="relay"${tip("2D の絵を、髪・顔・服・腕・脚などのまとまりごとに並べ直します。塗ったレイヤーは、1 枚の絵にまとまります")}>${esc(T("まとまりに並べ直す"))}</button>` : ""}<button data-tg="uvLine"${tip("面の線を出します")}>${esc(T("面の線"))}</button></div>`);
  const color = win("color", `<div class="colbox"><canvas data-tx="cw" class="cw"></canvas><div class="cside"><div class="cc"><button data-tx="c2" data-no-theme data-tc="swap"${tip("2 つ目の色(押すと入れ替え)")}></button><button data-tx="c1" data-no-theme${tip("今の色")}></button></div><button data-tc="swap"${tip("2 つの色を入れ替えます(X)")}>⇄</button></div>
      <input type="text" class="hex" data-tk="$hex" maxlength="7" spellcheck="false" aria-label="${esc(T("色の番号"))}"><div class="hsv">${[["$h", "色相", 360], ["$s", "鮮やかさ", 100], ["$v", "明るさ", 100]].map(([k, n, z]) => rg(k, n, 0, z, 1, 0)).join("")}</div><div data-tx="pal"></div></div>`);
  const layer = win("layer", `<div data-tx="lpro"></div><div class="lays" data-tx="lays"></div>
        <div class="row lb">${bt("l:add", "＋ レイヤー", "新しいレイヤーを足します(Ctrl+Shift+N)")}${bt("l:fold", "📁 フォルダ")}${bt("l:adj", "◐ 色調補正", "下にある絵ぜんぶの色を変えるレイヤーを足します(元の絵にも掛けられます)")}${bt("l:dup", "⧉ 複製")}${bt("l:up", "▲ 前へ")}${bt("l:down", "▼ 後ろへ")}${bt("l:merge", "下と結合", "Ctrl+E")}${bt("l:ren", "名前")}${bt("l:del", "🗑 消す")}${bt("k:add", "＋ マスク", "選んだレイヤーに、出す所・隠す所を決めるマスクを付けます(選択範囲があれば、その形になります)")}${bt("k:apply", "マスク反映", "マスクで隠れている所を、絵から消してマスクを外します")}${bt("k:del", "マスク消す")}${bt("l:base", "元の絵を写す", "元の絵を、描き直せるレイヤーとしていちばん下に足します")}${bt("l:flat", "まとめる", "見えている塗りを、1 枚のレイヤーにまとめます")}</div>`);
  const part = win("part", `<div class="pbs"><button data-pc="pick"${tip("押してから、3D か 2D の、塗りたい所を押します。Shift を押しながらで、いくつも選べます")}>🖱 ${esc(T("押して選ぶ"))}</button><button data-pc="only"${tip("選んだパーツのほかを、3D から一時的に隠します")}>${esc(T("ここだけ表示"))}</button><button data-pc="none"${tip("選ぶのをやめて、どこにでも塗れるようにします")}>${esc(T("選択を解除"))}</button><button data-tg="partMap"${tip("パーツごとに色を付けて、3D と 2D のどこが同じ場所かを見分けられるようにします")}>${esc(T("色分け"))}</button><button data-tg="partDim"${tip("選んだパーツのほかを、暗くして見分けやすくします")}>${esc(T("ほかを暗く"))}</button><button data-tg="partGo"${tip("選んだパーツへ、3D の視点と 2D を寄せます")}>${esc(T("選んだ所へ寄る"))}</button><button data-pc="group"${tip("選んだパーツを、1 つにまとめます。グループと一緒に選ぶと、そのグループに入ります")}>${esc(T("グループ化"))}</button><button data-pc="ungroup"${tip("選んだグループを、元のパーツに戻します")}>${esc(T("グループ解除"))}</button></div><div class="plist" data-tx="parts"></div>${rg("partFine", "分ける細かさ", 0, 1, 0.05, O.partFine, "大きくすると、色や形の境目で、より細かく分けます")}<div class="row"><button data-pc="again"${tip("今の色で、分け直します")}>${esc(T("分け直す"))}</button></div>`);
  const adj = win("adj", `<div data-tx="adjx"></div><div data-tx="adjb"></div><h5>${esc(T("絵を直接変える"))}</h5>${`<label class="fl">${esc(T("種類"))}<select data-tk="$fk">${FLT.map(([k, n]) => `<option value="${k}">${esc(T(n))}</option>`).join("")}</select></label>`}${rg("$fa", "強さ", 1, 100, 1, 10)}<div class="row">${bt("f:run", "選んだレイヤーに掛ける", "選択範囲があれば、その中だけに掛けます")}</div>`);
  const hist = win("hist", `<div class="hist" data-tx="hist"></div>`);
  const io = win("io", `<h5>${esc(T("読み込む"))}</h5><div class="row">${bt("io:in", "🖼 画像を読み込む", "新しいレイヤーに置きます。塗る絵と同じ縦横比の大きな画像は、絵ぜんぶにぴったり重ねます")}</div><h5>${esc(T("PNG で書き出す"))}</h5><div class="row">${bt("io:all", "仕上がり", "元の絵に塗りを重ねた絵です(髪の色などを変えた色は入りません)")}${bt("io:paint", "塗りだけ", "塗った所だけの、背景が透明な絵です")}${bt("io:uv", "面の線", "ほかのソフトで描くときの下書きに使える、面の線の絵です")}</div><h5>${esc(T("自動で足す"))}</h5><div class="row">${bt("io:ao", "すき間の影", "光の届きにくい所(すき間・重なりの奥)の暗さを計算して、乗算のレイヤーとして足します。今のポーズ・表情のまま計算します")}${bt("io:light", "光と影", "今の視点の左上からの光で、影の付き方を計算して、乗算のレイヤーとして足します")}</div><h5>${esc(T("消す"))}</h5><div class="row">${bt("io:clr", "この絵の塗りを全部消す")}</div>`);
  const b3 = win("view", `<div class="vgrid"><span>${[["front", "正面"], ["left", "左"], ["right", "右"], ["back", "後ろ"], ["face", "顔"], ["all", "全身"]].map(([k, n]) => bt("v:" + k, n)).join("")}</span><span>${TGL.slice(0, 3).map(([k, n, t]) => `<button data-tg="${k}"${tip(t)}>${esc(T(n))}</button>`).join("")}</span><span class="bgs"><em>${esc(T("背景"))}</em>${BGS.map(([k, n, , t]) => `<button data-bg="${k}"${tip(t)}>${esc(T(n))}</button>`).join("")}</span></div>`);
  const stat = mk("txstat", `<span data-tx="stat" data-no-i18n></span><span class="sp"></span><span data-tx="pos"></span>`);
  const o3 = document.createElement("canvas"); o3.className = "txo3"; o3.dataset.tx = "o3";

  const help = mk("txhelp", `<h5>${esc(T("キー操作"))}</h5><dl>${[...TOOLS.map((t) => [t[2], T(t[1])]), ["[ ]", T("太さを変える")], ["X", T("2 つの色を入れ替える")], ["Ctrl+" + T("クリック"), T("色を取る")], ["Shift+" + T("クリック"), T("前の点からまっすぐ塗る")], ["Alt+" + T("ドラッグ"), T("視点を回す")], ["Space+" + T("ドラッグ"), T("視点を回す・2D を動かす")], [T("右ドラッグ"), T("画面を動かす")], ["Ctrl+Z / Ctrl+Y", T("元に戻す・やり直す")], ["Ctrl+A / Ctrl+D", T("すべて選択・選択を解除")], ["Ctrl+Shift+I", T("選択を反転")], ["Ctrl+J / Ctrl+Shift+J", T("選択範囲を新しいレイヤーへ写す・切り取る")], ["Delete", T("選択範囲(なければレイヤーの絵)を消す")], ["Tab", T("2D の窓を大きくする・戻す")], ["Enter / Esc", T("置いた文字・画像を貼り付ける・やめる")]].map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join("")}</dl>`); help.dataset.tx = "help"; help.hidden = true;
  desk.append(color, opts, uv, layer, part, b3, tools, adj, hist, io); main.append(top, desk, stat, help); vp.append(o3);
  for (const p of [top, desk, stat, help]) {
    p.addEventListener("click", (e) => { const b = e.target.closest("button,canvas[data-lth],[data-lp]"); if (!b || b.disabled) return; const d = b.dataset;
      if (d.wt) { openWin(d.wt, !winOn(d.wt)); return; } if (d.wc) { const k = b.closest("[data-w]").dataset.w; if (d.wc === "close") openWin(k, false); else if (d.wc === "big") winBig(k); else { const f = !winSt(k).fold; if (S.big === k) S.big = null; winSet(k, { fold: f }); placeWin(k); if (!f) winFill(k); renderTop(); } return; }
      if (d.uvs) uvShow(d.uvs); else if (d.bg != null) { O.bg = d.bg; saveO(); setBg(); renderTop(); } else if (d.tt) setTool(d.tt); else if (d.ts) onSeg(d.ts, d.v); else if (d.tc) onCmd(d.tc, b); else if (d.tg) { if (d.tg === "solo") solo(!S.solo); else { O[d.tg] = !O[d.tg]; saveO(); renderTop(); uvSoon(); drawOver(); if (/^part/.test(d.tg)) { partOpen(); partList(); partSoon(); } } } else if (d.px) { const w = (PT.open ||= new Set()); if (!w.delete(+d.px)) w.add(+d.px); partList(); } else if (d.pu) { const [i, p] = d.pu.split(":").map(Number); partGroup(false, [i], p); } else if (d.pc) partCmd(d.pc); else if (d.pg) partPick(partNow().order.find((z) => z.l === +d.pg).L.map((i) => i + 1), e.shiftKey); else if (d.pp) partPick([+d.pp], e.shiftKey || !!e.target.closest("[data-pa]")); else if (d.tcol) setCol(d.tcol); else if (d.hi != null) goHist(+d.hi); else if (d.lt) { const l = curL(S.C); if (l) edit({ c: "下のレイヤーで切り抜く", a: "透明部分を保護", lk: "ロック" }[d.lt], () => { l[d.lt] = l[d.lt] ? 0 : 1; }, d.lt === "c"); } });
    for (const t of ["input", "change"]) p.addEventListener(t, (e) => { const el = e.target.closest("[data-tk]"); e.stopPropagation(); if (!el || el.dataset.tk === "$fk" || el.dataset.tk === "$fa") { if (el?.dataset.tk === "$fa") for (const o of ui.querySelectorAll('[data-tk="$fa"]')) if (o !== el) o.value = el.value; return; } const k = el.dataset.tk, v = el.type === "checkbox" ? el.checked : el.value; if (t === "input" && (el.type === "checkbox" || el.tagName === "SELECT")) return; if (el.type === "range" || el.type === "number") for (const o of p.querySelectorAll(`[data-tk="${k}"]`)) if (o !== el) o.value = v; setOpt(k, v, el, t === "change"); });
  }
  const pl = q("[data-tx=parts]"); let dr = 0; pl.addEventListener("dragstart", (e) => { const w = e.target.closest("[data-pr]"); if (!w) return; dr = +w.dataset.pr; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", w.dataset.pr); });
  // 行をつかんで、ほかの見出しへ落とすと、そこへ移る(選んでいる行なら、選んでいる物を全部)
  const over = (e) => { for (const x of pl.querySelectorAll(".drop")) x.classList.remove("drop"); const z = dr && e?.target.closest("[data-pd]"); if (z && LABS[+z.dataset.pd]) { e.preventDefault(); (pl.querySelector(`.pr[data-pd="${z.dataset.pd}"]`) || z).classList.add("drop"); return +z.dataset.pd; } return 0; };
  pl.addEventListener("dragover", over); pl.addEventListener("drop", (e) => { const l = over(e), on = partsOn(), ids = on.includes(dr) ? on : [dr]; over(); if (l && dr) { e.preventDefault(); partLabSet(ids, l); } dr = 0; }); pl.addEventListener("dragend", () => { over(); dr = 0; });
  pl.addEventListener("change", (e) => { const d = e.target.dataset; if (d.pl && +e.target.value >= 0) { e.stopPropagation(); partLabSet(d.pl.split(",").map(Number), +e.target.value); } }); pl.addEventListener("pointermove", (e) => { if (e.pointerType === "touch") return; const b = e.target.closest("[data-pp]"), i = b ? +b.dataset.pp : 0; if (i !== PT.list) { PT.list = i; partSoon(); } }); pl.addEventListener("pointerleave", () => { if (PT.list) { PT.list = 0; partSoon(); } });
  const lb = q("[data-tx=lays]"); lb.addEventListener("click", (e) => { const r = e.target.closest("[data-lp]"); if (e.target.closest("[data-lc]")?.dataset.lc === "base") { O.hideBase = !O.hideBase; saveO(); renderLayers(); uvSoon(); return; } if (!r || e.target.tagName === "INPUT") return; const C = S.C, pa = pa0(r.dataset.lp), l = D.paintAt(C.L, pa), c = e.target.closest("[data-lc]")?.dataset.lc; if (!l) return; commitPlace(); gEnd(); if (c === "v") { const keep = C.pa; edit("見せる・隠す", () => { l.v = l.v ? 0 : 1; }); C.pa = keep; return; } if (c === "open") { l.open = l.open === false; writeSpec(C); renderLayers(); return; } C.pa = pa; S.field = e.target.closest("canvas")?.dataset.lf === "m" ? "m" : "d"; renderRight(); drawOver(); });
  lb.addEventListener("dblclick", (e) => { const r = e.target.closest("[data-lp]"); if (r && e.target.closest(".ln")) renameL(q(`.lyr[data-lp="${r.dataset.lp}"]`)); });
  let dg = null; lb.addEventListener("dragstart", (e) => { const r = e.target.closest("[data-lp]"); if (!r) return; dg = r.dataset.lp; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", "layer"); }); const mark = (r, w) => { for (const x of lb.querySelectorAll(".dt,.db,.di")) x.classList.remove("dt", "db", "di"); if (r) r.classList.add(w); }, whr = (r, e) => { const R = r.getBoundingClientRect(), y = (e.clientY - R.top) / R.height, F = D.paintAt(S.C.L, pa0(r.dataset.lp))?.k === "F"; return F && y > 0.28 && y < 0.72 ? "di" : y < 0.5 ? "dt" : "db"; };
  lb.addEventListener("dragover", (e) => { const r = e.target.closest("[data-lp]"); if (dg == null || !r) return; e.preventDefault(); e.stopPropagation(); mark(r, whr(r, e)); }); lb.addEventListener("dragend", () => { dg = null; mark(null); });
  lb.addEventListener("drop", (e) => { const r = e.target.closest("[data-lp]"); if (dg == null || !r) return; e.preventDefault(); e.stopPropagation(); const from = pa0(dg), to = pa0(r.dataset.lp), w = whr(r, e); dg = null; mark(null); if (ps(from) === ps(to)) return; const C = S.C, l = D.paintAt(C.L, from), t = D.paintAt(C.L, to); if (!l || !t || (l.k === "F" && (to.length > 1 || w === "di"))) return;
    edit("レイヤーの順番", () => { cont(C, from).splice(from[from.length - 1], 1); let A, i; if (w === "di") { A = t.L ||= []; i = A.length; } else { A = C.L.includes(t) ? C.L : C.L.find((f) => f.k === "F" && (f.L || []).includes(t))?.L; if (!A) return false; i = A.indexOf(t) + (w === "dt" ? 1 : 0); } A.splice(i, 0, l); const fi = C.L.indexOf(l); C.pa = fi >= 0 ? [fi] : (() => { const f = C.L.findIndex((z) => z.k === "F" && z.L?.includes(l)); return [f, C.L[f].L.indexOf(l)]; })(); }); });
  q("[data-tx=pal]").addEventListener("contextmenu", (e) => { const b = e.target.closest("[data-pi]"); if (!b || b.dataset.pi === "") return; e.preventDefault(); const L = [...(O.pal || PAL0)]; L.splice(+b.dataset.pi, 1); O.pal = L; saveO(); renderPal(); });
  q("[data-tx=lmb]").onchange = (e) => { O.lmb = e.target.checked; saveO(); drawOver(); };
  q("[data-tx=cw]").addEventListener("pointerdown", wheelDrag);
  for (const [sel, w] of [["[data-tx=o3]", "3d"], ["[data-tx=ou]", "uv"]]) { const c = q(sel); c.addEventListener("pointerdown", (e) => { e.stopPropagation(); down(e, w); }); c.addEventListener("pointermove", (e) => { e.stopPropagation(); move(e, w); }); for (const t of ["pointerup", "pointercancel"]) c.addEventListener(t, (e) => { e.stopPropagation(); up(e, w); }); c.addEventListener("pointerleave", () => { if (!S.drag && !S.nav) { S.hover = null; linkOff(); drawOver(); renderPos("3d"); } }); c.addEventListener("wheel", (e) => { e.stopPropagation(); wheel(e, w); }, { passive: false }); c.addEventListener("contextmenu", (e) => e.preventDefault());
    c.addEventListener("dragover", (e) => { if ([...(e.dataTransfer?.items || [])].some((i) => i.kind === "file")) { e.preventDefault(); e.stopPropagation(); } }); c.addEventListener("drop", (e) => { const f = [...(e.dataTransfer?.files || [])].find((x) => x.type.startsWith("image/")); if (!f) return; e.preventDefault(); e.stopPropagation(); putImage(f, f.name, w, ptOf(e, w)); }); }
  desk.addEventListener("pointerdown", (e) => { const w = e.target.closest("[data-w]"); if (w) winDrag(e, w.dataset.w); }); desk.addEventListener("dblclick", (e) => { const h = e.target.closest(".txh"); if (!h || e.target.closest("button")) return; const k = h.parentElement.dataset.w; if (k === "uv") winBig(k); else h.querySelector('[data-wc="fold"]').click(); });
  new ResizeObserver(() => { if (!S.on) return; if (S.fit) uvFit(); else uvSoon(); drawOver(); }).observe(uvBox()); new ResizeObserver(() => { if (S.on) { drawOver(); camMoved(); } }).observe(vp); window.addEventListener("resize", () => { if (S.on) placeWins(); });
  window.addEventListener("keyup", (e) => { if (e.key === " ") { S.space = false; } if (S.on && (e.key === "Alt" || e.key === "Control") && S.hover) { S.hover.alt = e.altKey; S.hover.ctrl = e.ctrlKey; drawOver(); } }); window.addEventListener("blur", () => { S.space = false; });
  document.addEventListener("paste", (e) => { if (!S.on || isTextField(e.target)) return; const f = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith("image/"))?.getAsFile(); if (f) { e.preventDefault(); putImage(f, T("貼り付けた画像")); } });
}
// キー操作。使ったら true
export function texKey(e) {
  if (!S.on) return false; const t = e.target, inF = t && ui.contains(t) && isField(t), mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(); if (inF && (isTextField(t) || t.tagName === "SELECT" || t.closest?.(".cca-select-menu"))) { if (e.key === "Escape") t.blur(); return true; }
  const go = (f) => { e.preventDefault(); f(); return true; };
  if (mod && k === "s") return false; if (mod && k === "z") return go(() => stepHist(e.shiftKey ? 1 : -1)); if (mod && k === "y") return go(() => stepHist(1)); if (mod && k === "v") return true;
  if (mod && k === "a") return go(() => selCmd("all")); if (mod && k === "d") return go(() => selCmd("none")); if (mod && e.shiftKey && k === "i") return go(() => selCmd("inv")); if (mod && k === "j") return go(() => selLift(e.shiftKey)); if (mod && k === "e") return go(() => layCmd("merge")); if (mod && e.shiftKey && k === "n") return go(() => layCmd("add")); if (mod) return true;
  if (e.key === " ") { S.space = true; e.preventDefault(); return true; } if (e.key === "Alt") { e.preventDefault(); if (S.hover) { S.hover.alt = true; drawOver(); } return true; } if (e.key === "Control" && S.hover) { S.hover.ctrl = true; drawOver(); return true; }
  if (e.key === "Enter") return go(() => { if (S.place) commitPlace(); }); if (e.key === "Escape") return go(() => { if (S.drag) dragCancel(); else if (S.place) cancelPlace(); else if (S.help) onCmd("keys"); else if (S.C.sel) selCmd("none"); });
  if (e.key === "Tab") return go(() => { if (!winOn("uv")) openWin("uv"); else winBig("uv"); }); if (e.key === "Delete" || e.key === "Backspace") return go(() => { if (S.place) cancelPlace(); else if (S.C.sel) selCmd("clear"); else { const E = opStart(S.C, T("レイヤーの絵を消す")); if (E) { for (let i = 0; i < E.cov.length && i < S.C.W * S.C.h; i++) wipe(E, i, 1); opEnd(E); } } });
  if (e.key === "[" || e.key === "]") return go(() => { const f = e.key === "]" ? 1.15 : 1 / 1.15, st = (o, a, b) => { o.size = clamp(Math.round(f > 1 ? Math.max(o.size + 1, o.size * f) : Math.min(o.size - 1, o.size * f)), a, b); saveO(); renderOpts(); }; if (O.tool === "erase") st(O.ers, 1, 400); else if (O.tool === "retouch") st(O.rt, 2, 400); else if (O.tool === "stamp") st(O.stp, 2, 400); else if (O.tool === "sel") st(O.sel, 2, 400); else bumpBrushSize(f); if (S.hover) { S.hover.r *= f; } drawOver(); });
  if (k === "x") return go(() => onCmd("swap")); const tl = TOOLS.find((z) => z[2].toLowerCase() === k); if (tl) return go(() => setTool(tl[0])); return true;
}

// ---------------------------------------------------------------- 開く・閉じる
export const texOpen = () => S.on;
// 保存した絵の読み込みが終わったら、重ね直す
export const texImgReady = () => { if (S.on) for (const C of S.cs.values()) if (C.wait) { composeAll(C); layersSoon(); } };
export function openTex(host, o, mat) {
  H = host; ({ THREE, D, g, ui } = host); if (S.on) { if (mat) setCtx(mat); return true; } S.o = o; S.cs.clear(); S.C = null; S.posed = null; S.view = null;
  const names = [...H.texMats(o).keys()]; if (!names.length) { notify(T(o.kind === "doll" ? "この人物には、塗れる絵がありません" : "この 3D には、塗れる絵がありません"), "warn"); return false; }
  if (!ui.querySelector(".txtop")) buildUI(); S.on = true; S.pd = []; S.ud = []; S.uAll = true; S.uvPart = false; g.navLow = false; S.hist = []; S.hp = 0; S.pushed = false; S.own = new Set(); S.field = "d"; S.clone = null; S.place = S.drag = S.nav = S.pinch = null; S.uz = 0; S.solo = false; S.last = {}; S.big = null; ptrs.clear();
  ui.classList.add("texmode"); S.keep = { hold: g.vrmHold, vis: H.others(o).filter((x) => x.node.visible).map((x) => x.node) }; g.vrmHold = true; for (const n of S.keep.vis) n.visible = false; H.enter(); setBg();
  if (!setCtx(mat && names.includes(mat) ? mat : names[0], true)) { closeTex(); return false; }
  setCol(O.col); renderPal(); renderTools(); layout(); renderTop(); renderOpts(); renderRight(); renderZoom(); roomy(); H.need(); setTimeout(() => { if (S.on && !S.drag) { view3(); viewOf(S.C); } }, 400); return true;
}
export function closeTex() {
  if (!S.on) return; if (S.drag) dragCancel(); commitPlace(); gEnd(); partOff(); if (S.solo) solo(false); S.on = false; clearTimeout(lowT); g.navLow = false; clearTimeout(encT); const o = S.o;
  for (const C of S.cs.values()) { C.tx.userData.live = false; C.tx.userData.sig = null; }
  // どのレイヤーからも使われなくなった絵を捨てる
  const used = new Set(Object.keys(o.spec.paintImg || {})); for (const k of S.own) if (!used.has(k)) D.paintImgDrop(k); for (const n of S.keep.vis) n.visible = true; g.vrmHold = S.keep.hold; ui.classList.remove("texmode"); S.cs.clear(); S.C = null; S.hist = []; S.hp = 0; S.work = null; S.view = null; S.posed = null; S.clone = null; covBuf = null; LN.p = null; LN.pk = ""; H.leave(o);
  (async () => { for (const k of used) { if (S.on) return; await D.paintEncode(k); } })();
}

const CSS_TX = `
#cca-3d .tx,#cca-3d .vp>.txo3{display:none}
#cca-3d.texmode .main{grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr) auto}
#cca-3d.texmode>.box>.hd,#cca-3d.texmode .main>.side,#cca-3d.texmode .main>.cca-split,#cca-3d.texmode .vcol>:not(.vp),#cca-3d.texmode .vp>:not(canvas):not(.busy){display:none!important}
#cca-3d.texmode .main>.vcol{grid-area:2/1;min-height:0}
#cca-3d.texmode .tx{display:block;box-sizing:border-box;color:inherit}
#cca-3d.texmode .tx[hidden]{display:none}
#cca-3d.texmode .vp>.txo3{display:block;z-index:7;cursor:none;touch-action:none}
#cca-3d.texmode .txtop{grid-area:1/1;display:flex;gap:8px;align-items:center;padding:6px 10px;border-bottom:1px solid var(--border,#303744);flex-wrap:wrap}
#cca-3d .txtop .mt{display:flex;gap:6px;align-items:center;font-size:13px;min-width:0}
#cca-3d .txtop .mt select{min-width:10em;max-width:15em}
#cca-3d .txtop .wts{display:flex;gap:3px;align-items:center;flex-wrap:wrap;font-size:12px}
#cca-3d .txtop .wts button{padding:3px 8px;font-size:12px;border-radius:999px}
#cca-3d.texmode .txstat{grid-area:3/1;display:flex;gap:10px;align-items:center;padding:3px 12px;border-top:1px solid var(--border,#303744);font-size:12px;min-height:24px}
#cca-3d .txstat [data-tx=stat]{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#cca-3d.texmode .txdesk{grid-area:2/1;position:relative;z-index:8;overflow:hidden;pointer-events:none}
#cca-3d.texmode .txw:not([hidden]){position:absolute;display:flex;flex-direction:column;pointer-events:auto;border:1px solid var(--border,#3a4250);border-radius:14px;background:color-mix(in srgb,var(--card,#161a20) 96%,transparent);box-shadow:0 10px 30px rgba(0,0,0,.38);overflow:hidden}
#cca-3d .txh{display:flex;align-items:center;gap:6px;height:28px;padding:0 5px 0 9px;cursor:move;user-select:none;touch-action:none;flex:none;font-size:12.5px;background:color-mix(in srgb,#3db4a6 15%,transparent)}
#cca-3d .txh b{flex:1;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;pointer-events:none}
#cca-3d .txh .grip{width:12px;height:12px;flex:none;opacity:.6;background:radial-gradient(circle,currentColor 1.1px,transparent 1.4px) 0 0/6px 6px;pointer-events:none}
#cca-3d .txh button{width:22px;height:20px;padding:0;border:0;background:none;font-size:12px;line-height:1;border-radius:5px}#cca-3d .txh button:hover{background:#8884}
#cca-3d .txw .txb{flex:1;min-height:0;position:relative}
#cca-3d .txw.fold .txb,#cca-3d .txw.fold .rsz{display:none}
#cca-3d .txw .rsz{position:absolute;right:0;bottom:0;width:18px;height:18px;cursor:nwse-resize;touch-action:none;z-index:3;background:linear-gradient(135deg,transparent 55%,#8a96a8 55% 62%,transparent 62% 74%,#8a96a8 74% 81%,transparent 81%)}
#cca-3d .txw.big .rsz{display:none}
#cca-3d .tx .scr{overflow-y:auto;overflow-x:hidden;padding:6px 12px 14px;scrollbar-width:thin}
#cca-3d .txw .tgrid{display:flex;flex-wrap:wrap;gap:3px;padding:5px;justify-content:center}
#cca-3d .txw .tgrid button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;width:47px;height:47px;padding:2px 0;font-size:9.5px;line-height:1.1;border-radius:12px;border-color:transparent;background:none}
#cca-3d .txw .tgrid button:hover{border-color:#3db4a6}#cca-3d .txw .tgrid button.on{background:#2b8f84;border-color:#3db4a6}
#cca-3d .txw .tgrid svg,#cca-3d .txw .tgrid span{pointer-events:none}#cca-3d .txw .tgrid svg{width:21px;height:21px}
#cca-3d .txw .tgrid span{max-width:46px;overflow:hidden;text-overflow:clip;white-space:nowrap}
#cca-3d .txw .vgrid{display:flex;flex-wrap:wrap;gap:4px 12px;padding:6px 8px;justify-content:center}
#cca-3d .txw .vgrid span{display:flex;gap:3px;flex-wrap:wrap;align-items:center}#cca-3d .txw .vgrid em{font-style:normal;font-size:12px;opacity:.8;margin-right:3px}#cca-3d .txw .vgrid button.on{background:#2b8f84;border-color:#3db4a6;color:#fff}#cca-3d .txw .vgrid button{padding:3px 9px;font-size:12px;border-radius:8px}
#cca-3d .w-uv .txb{display:flex;flex-direction:column}
#cca-3d .w-uv .uvw{position:relative;flex:1;min-height:0;overflow:hidden;background:#23272e}
#cca-3d .w-uv canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none;display:block}
#cca-3d .w-uv .ov{cursor:none}
#cca-3d .w-uv .uvt{display:grid;grid-template-columns:1fr 1fr;gap:4px;padding:5px 8px;flex:none}#cca-3d .w-uv .uvt button{padding:4px 6px;font-size:12.5px;min-height:28px}#cca-3d .w-uv .uvt button.on{background:#2b8f84;border-color:#3db4a6;color:#fff}
#cca-3d .w-uv .uvb{display:flex;gap:4px;align-items:center;padding:4px 22px 4px 8px;font-size:12px;flex:none;flex-wrap:wrap}#cca-3d .w-uv .uvb button{padding:2px 9px;font-size:12px}#cca-3d .w-uv .uvb span{min-width:3.2em;text-align:center}
#cca-3d .tx .tnote{font-size:12.5px;line-height:1.55;margin:6px 0;opacity:.85}
#cca-3d .tx .thint{margin:0 0 8px}
#cca-3d .tx .bpal{max-height:none;grid-template-columns:repeat(3,minmax(0,1fr))}
#cca-3d .tx .bpal button{min-height:44px}
#cca-3d .colbox{display:grid;grid-template-columns:168px minmax(0,1fr);gap:4px 8px}
#cca-3d .colbox .cw{width:168px;height:168px;touch-action:none;cursor:crosshair}
#cca-3d .colbox .cside{display:flex;flex-direction:column;gap:8px;align-items:center;justify-content:center;min-width:0}
#cca-3d .colbox .cc{position:relative;width:54px;height:76px;flex:none}
#cca-3d .colbox .cc button{position:absolute;width:40px;height:44px;padding:0;border:2px solid #fff;border-radius:10px;box-shadow:0 0 0 1px #0008}
#cca-3d .colbox .cc [data-tx=c1]{left:0;top:0;z-index:1}#cca-3d .colbox .cc [data-tx=c2]{right:0;bottom:0}
#cca-3d .tx .colbox .hex{grid-column:1/-1;text-align:center;letter-spacing:.08em}
#cca-3d .colbox .hsv,#cca-3d .colbox [data-tx=pal]{grid-column:1/-1}
#cca-3d .tx .sws{display:flex;flex-wrap:wrap;gap:3px;margin-top:4px;min-height:20px;align-items:center}
#cca-3d .tx .sws button{width:20px;height:20px;min-width:0;padding:0;border-radius:50%;border:1px solid #0006;line-height:1;font-size:13px}
#cca-3d .tx .sws .tnote{margin:0;font-size:12px;opacity:.75}
#cca-3d .tx .seg{display:flex;gap:3px;flex-wrap:wrap;margin:5px 0}
#cca-3d .tx .seg button{flex:1 1 auto;padding:4px 6px;font-size:12.5px;white-space:nowrap}
#cca-3d .tx .seg.g2{display:grid;grid-template-columns:1fr 1fr}#cca-3d .tx .seg.g3{display:grid;grid-template-columns:1fr 1fr 1fr}
#cca-3d .tx label.rg{grid-template-columns:7.2em minmax(0,1fr) 3.6em;font-size:12.5px}
#cca-3d .tx label.fl{grid-template-columns:7.2em minmax(0,1fr);font-size:12.5px}
#cca-3d .tx label.ck{align-items:flex-start;font-size:12.5px}
#cca-3d .tx .bset label.rg{grid-template-columns:7.2em minmax(0,1fr) 3.6em}
#cca-3d .tx .colbox label.rg{grid-template-columns:4.6em minmax(0,1fr) 3.2em;margin-top:1px}
#cca-3d .tx input[type=number]{appearance:textfield;-moz-appearance:textfield;text-align:right}#cca-3d .tx input[type=number]::-webkit-inner-spin-button,#cca-3d .tx input[type=number]::-webkit-outer-spin-button{appearance:none;margin:0}
#cca-3d .tx textarea{background:var(--input,#0e1115);color:inherit;border:1px solid var(--border,#3a4250);border-radius:6px;padding:4px 6px;font:inherit;font-size:13px;width:100%;box-sizing:border-box;resize:vertical;min-height:44px}
#cca-3d .tx .row{margin-top:6px}#cca-3d .tx .row button{padding:4px 8px;font-size:12.5px}
#cca-3d .tx .row.lb{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:3px}#cca-3d .tx .row.lb button{padding:5px 2px;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#cca-3d .tx .plb button{flex:1;padding:7px 8px}
#cca-3d .tx .lays{display:flex;flex-direction:column;gap:3px;margin:6px 0}
#cca-3d .lyr{display:flex;gap:6px;align-items:center;padding:3px 6px 3px 2px;border:1.5px solid var(--border,#303744);border-radius:10px;background:var(--card2,#13161b);cursor:pointer;min-height:42px;box-sizing:border-box;position:relative}
#cca-3d .lyr.sel{border-color:#3db4a6;background:color-mix(in srgb,#3db4a6 24%,var(--card2,#13161b))}
#cca-3d .lyr.inf{margin-left:18px}#cca-3d .lyr.hid .ln,#cca-3d .lyr.hid .th{opacity:.45}
#cca-3d .lyr.base{cursor:default;opacity:.85}
#cca-3d .lyr.dt::before,#cca-3d .lyr.db::after{content:"";position:absolute;left:0;right:0;height:3px;background:#ffd24d;border-radius:2px}#cca-3d .lyr.dt::before{top:-3px}#cca-3d .lyr.db::after{bottom:-3px}#cca-3d .lyr.di{outline:2px solid #ffd24d}
#cca-3d .lyr button{padding:0;width:24px;height:30px;border:0;background:none;font-size:14px;flex:none}
#cca-3d .lyr .fo{width:16px}
#cca-3d .lyr .cl{color:#c77dff}
#cca-3d .lyr .th{width:34px;height:34px;flex:none;border-radius:7px;border:1.5px solid transparent;background:repeating-conic-gradient(#8a8f98 0 25%,#6b7078 0 50%) 0 0/10px 10px;box-sizing:border-box}
#cca-3d .lyr .th.tt{display:flex;align-items:center;justify-content:center;background:none;font-size:18px}
#cca-3d .lyr .th.tgt{border-color:#ffd24d}#cca-3d .lyr .th.off{opacity:.35}
#cca-3d .lyr .ln{flex:1;min-width:0;display:flex;flex-direction:column;line-height:1.25;font-size:13px}
#cca-3d .lyr .ln b,#cca-3d .lyr .ln i{font-weight:400;font-style:normal;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#cca-3d .lyr .ln i{font-size:11px;opacity:.75}
#cca-3d .lyr input{flex:1;min-width:0}
#cca-3d .tx .pbs{display:grid;grid-template-columns:1fr 1fr;gap:4px;margin:4px 0 6px}#cca-3d .tx .pbs button{padding:6px 4px;font-size:12px;min-height:32px}#cca-3d .tx .pbs button.on{background:#2b8f84;border-color:#3db4a6;color:#fff}
#cca-3d .tx .plist{display:flex;flex-direction:column;gap:2px;margin:4px 0 8px}#cca-3d .tx .plist .sub{padding-left:10px}#cca-3d .tx .plist .pr{display:flex;align-items:center;gap:4px}#cca-3d .tx .plist .pr button{flex:1;min-width:0}#cca-3d .tx .plist .pr .pk{flex:none;width:24px;min-width:0;padding:0;justify-content:center}#cca-3d .tx .plist .kids{padding-left:26px}#cca-3d .tx .plist .kids .kd{flex:1;display:flex;align-items:center;gap:7px;font-size:12.5px}#cca-3d .tx .plist .kids button{flex:none;width:auto;padding:3px 10px;min-height:28px}#cca-3d .tx .plist .drop{outline:2px solid #e08a3c;outline-offset:1px;border-radius:8px}#cca-3d .tx .plist .pr select{flex:none;width:96px;min-height:30px;margin:0;font-size:12px;white-space:nowrap}
#cca-3d .tx .plist button{display:flex;align-items:center;gap:7px;width:100%;text-align:left;padding:4px 4px 4px 7px;min-height:32px;font-size:12.5px;border-color:transparent;background:none;margin:0;box-sizing:border-box}#cca-3d .tx .plist button:hover{border-color:#ffd03c}#cca-3d .tx .plist button.on{border-color:#3db4a6;background:#2b8f84;color:#fff}#cca-3d .tx .plist button.on :is(b,em,span){color:inherit!important;opacity:1}
#cca-3d .tx .plist .gp{font-weight:700}#cca-3d .tx .plist .gp em{font-style:normal;font-size:11px;opacity:.65}
#cca-3d .tx .plist i{width:16px;height:16px;border-radius:5px;border:1px solid #fff6;flex:none}#cca-3d .tx .plist span{flex:1;min-width:0;white-space:nowrap}#cca-3d .tx .plist b{width:26px;height:24px;line-height:24px;text-align:center;border-radius:6px;flex:none;opacity:.7}#cca-3d .tx .plist b:hover{background:#8884;opacity:1}
#cca-3d .tx .hist{display:flex;flex-direction:column;gap:2px}
#cca-3d .tx .hist button{text-align:left;padding:4px 8px;font-size:12.5px}#cca-3d .tx .hist button.off{opacity:.45}
#cca-3d.texmode .txhelp:not([hidden]){position:absolute;left:10px;top:52px;z-index:20;width:330px;max-width:calc(100% - 20px);max-height:calc(100% - 90px);overflow:auto;padding:8px 14px 12px;border:1px solid var(--border,#303744);border-radius:14px;background:var(--card,#161a20);box-shadow:0 8px 28px #0008}
#cca-3d .txhelp dl{display:grid;grid-template-columns:auto 1fr;gap:3px 12px;margin:4px 0;font-size:12.5px}#cca-3d .txhelp dt{font-weight:700;white-space:nowrap}#cca-3d .txhelp dd{margin:0}
`;

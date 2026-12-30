// 3D 編集: 「4面図を投影」の欄。正面・左側面・背面・右側面の絵を 3D に写して、塗りのレイヤーにする。計算は cca_3d_proj.js(cca_3d_worker.js)
import { T } from "./cca_i18n.js";
import { SHEET_ORDERS, VIEW_NAME, countFigures, cleanMask, splitSheet, subjectMask } from "./cca_sheet.js";
import { bindFlat, flatten, matOf, nprDoll, rebake, rebakeDollAtlas, rigged, run, scattered, stop, wid } from "./cca_3d_fix.js";
import { handOver, fineMesh, meshInv, newMesh, reMesh } from "./cca_3d_proj.js";
let h = null, sel = "f", prog = null, held = null, vw = {}, tick = 0, ghost = 50;
const DEF = { turn: "auto", prep: "auto", ts: 2048, fit: true, rim: 100, pat: 100, sharp: 50, ang: 78, rest: "base", even: true, mirror: true, persp: 0, cut: 1, each: false, open: true, swap: true, order: "flbr", count: "auto" }, O = { ...DEF }, KS = ["f", "l", "b", "r"], ADJ = { x: 0, y: 0, s: 100, w: 100, r: 0, on: true, k: 100, t: null, mesh: null };
let nV = 0; const V = {}; // 向きごと: { cv, im, ...ADJ }
export function initProj(host) { h = host; Object.assign(O, h.lsGet("proj", {})); }
const usable = (o) => !!o && o.kind !== "path" && (o.kind !== "doll" || rigged(o)), turnOf = (o) => (O.turn === "auto" && o?.kind === "doll" ? 0 : O.turn); /* 骨の入った人物は、正面が +Z と決まっている */

// ---------------------------------------------------------------- 絵を入れる
function putView(k, cv) {
  const lim = 2048, s = Math.min(1, lim / Math.max(cv.width, cv.height)), c = document.createElement("canvas"); c.width = Math.round(cv.width * s); c.height = Math.round(cv.height * s); const x = c.getContext("2d", { willReadFrequently: true }); x.imageSmoothingQuality = "high"; x.drawImage(cv, 0, 0, c.width, c.height);
  const m = cleanMask(subjectMask(c), c.width, c.height), id = x.getImageData(0, 0, c.width, c.height); let n = 0; for (const v of m) n += v; if (n < 200) throw new Error(T("絵の中の人物(背景でない所)を見つけられませんでした")); V[k] = { ...ADJ, no: ++nV, cv: c, im: { w: c.width, h: c.height, d: id.data, m } }; if (k === "f") vw = {}; else delete vw[k];
}
const toCv = async (src) => { const im = new Image(); im.crossOrigin = "anonymous"; im.src = src; await im.decode(); const c = document.createElement("canvas"); c.width = im.naturalWidth; c.height = im.naturalHeight; c.getContext("2d").drawImage(im, 0, 0); return c; };
const pickFiles = (many) => new Promise((ok) => { const i = document.createElement("input"); i.type = "file"; i.accept = "image/*"; i.multiple = many; i.onchange = () => ok([...i.files]); i.click(); });
const guard = async (fn) => { try { await fn(); } catch (e) { h.notify(`${T("できませんでした")}: ${e.message}`, "error"); } renderProj(); };
const clearV = () => { for (const k of KS) delete V[k]; vw = {}; held = null; };
// 2 枚だけのとき: 2 枚目がどの向きかを、選んでいる 3D の色と形で確かめる(わからなければ k のまま)
async function putTwo(a, b, k = "b") {
  putView("f", a); putView(k, b); sel = "f"; const o = h.selObj(); if (!usable(o)) return;
  const { d, mats } = byName(geom(o)), S = await run("side", { ...d, ims: [V.f.im, V[k].im] }, { turn: turnOf(o) }, mats.map((m) => matOf(m, 1024))).catch(() => null); if (!S || !V[k]) return;
  const q = ["b", "l", "r"].reduce((x, y) => (S[y] > S[x] ? y : x)); if (q !== k && S[q] > S[k] + 0.1) { V[q] = V[k]; delete V[k]; held = null; }
}
async function sheetIn(src) {
  const c = await toCv(src), n = O.count === "auto" ? countFigures(c) : +O.count, P = splitSheet(c, n); if (P.length !== n) throw new Error(T(n === 4 ? "4 つの絵に分けられませんでした。絵どうしの間を空けた、背景が無地の画像を使ってください" : "絵を切り分けられませんでした。絵どうしの間を空けた、背景が無地の画像を使ってください"));
  // 3 枚は、正面・片方の側面・背面
  let side = 0; const L = n === 4 ? [...O.order] : [...O.order].filter((k) => k === "f" || k === "b" || !side++); clearV(); if (n === 2) await putTwo(P[0].cv, P[1].cv); else for (const [i, q] of P.entries()) putView(L[i], q.cv); sel = "f"; h.notify(n === 4 ? "4 面図を切り分けて入れました" : T("{0} 枚の絵を切り分けて入れました", n), "info");
}
export async function projFiles(files, k = null) { await guard(async () => { if (!files.length) return; const u = files.map((f) => URL.createObjectURL(f)); try { if (k) putView(k, await toCv(u[0])); else if (files.length === 1) await sheetIn(u[0]); else { const L = []; for (const x of u.slice(0, 4)) L.push(await toCv(x)); clearV(); if (L.length === 2) await putTwo(L[0], L[1]); else L.forEach((c, i) => putView(KS[i], c)); } } finally { u.forEach((x) => URL.revokeObjectURL(x)); } }); }
export async function projAct(a, k) {
  if (a === "pick") return projFiles(await pickFiles(false), k); if (a === "sheet") return projFiles(await pickFiles(false));
  if (a === "gen") return guard(async () => { const L = h.genViews?.() || []; if (!L.length) throw new Error(T("生成パネルに入力画像がありません")); if (L.length === 1) return sheetIn(L[0][1]); const C = []; for (const [q, url] of L) C.push([q, await toCv(url)]); clearV(); if (C.length === 2 && C[0][0] === "f") await putTwo(C[0][1], C[1][1], C[1][0]); else for (const [q, c] of C) putView(q, c); });
  // 入れた絵を画像編集で直す。合わせた位置・大きさはそのまま
  if (a === "edit") return guard(async () => { sel = k; renderProj(); const v = V[k]; if (!v) return; await h.editImage(v.cv, `4view_${k}.png`, async (c, hist) => { const old = { ...ADJ }; for (const f of Object.keys(ADJ)) old[f] = (V[k] || v)[f]; putView(k, c); Object.assign(V[k], old, { hist }); sel = k; renderProj(); }, v.hist || ""); });
  if (a === "sel") { if (sel !== k) pv.z = 1; sel = k; renderProj(); return; } if (a === "del") { delete V[k]; delete vw[k]; renderProj(); return; } if (a === "zero") { Object.assign(V[sel], { x: 0, y: 0, s: 100, w: 100, r: 0, t: null, mesh: null }); viewSoon(); renderProj(); return; }
  if (a === "mesh") return meshOpen(k); if (a === "mauto") return meshAuto(); if (a === "mundo") return meshStep(-1); if (a === "mredo") return meshStep(1); if (a === "mclear") { if (!vw[sel]) return; meshKeep(); const f = V[sel].mesh?.face, m = newMesh(vw[sel].ar, 1 / mw.n); /* 顔の合わせは残す(網目の動きだけを消す) */ if (f) Object.assign(m, { face: f, ref: m.d.slice() }); V[sel].mesh = m; paint(); return; } if (a === "mok") return meshClose(true); if (a === "mclose") return meshClose();
  if (a === "run") return projRun(); if (a === "stop") { stop("proj"); return; } if (a === "tex") { const o = h.selObj(); if (o) h.openTexture(o); }
}
export function projSet(k, v) { O[k] = k === "ts" ? +v : v; h.lsSet("proj", O); if (["fit", "rim", "pat", "turn", "persp"].includes(k)) { for (const q of KS) if (V[q]) { if (V[q].mesh?.auto) V[q].mesh = null; else if (V[q].mesh && /^(turn|fit|persp)$/.test(k)) V[q].mesh.re = true; if (k === "turn" || k === "fit") V[q].t = null; if (q !== sel) delete vw[q]; } viewSoon(); } if (typeof v !== "number") setTimeout(renderProj); }
export const projView = () => sel;
export function viewSet(k, f, v) { if (f === "ghost") { ghost = v; paint(); return; } if (f === "mr") { mw.r = v; return; } if (f === "md") { mw.n = Math.round(v); const m = V[sel]?.mesh, r = vw[sel]; if (m && r) { if (!mw.rs) { meshKeep(); mw.rs = m; } clearTimeout(mw.rt); mw.rt = setTimeout(() => { mw.rs = null; }, 600); V[sel].mesh = reMesh(mw.rs, r.ar, mw.n); mw.hot = -1; paint(); } return; } if (f === "mg") { mw.grid = v; mw.hot = -1; paint(); return; } if (!V[k]) return; if (f === "as") { if (v !== k) { const t = V[v]; V[v] = V[k]; if (t) V[k] = t; else delete V[k]; sel = v; vw = {}; held = null; } setTimeout(renderProj); return; } V[k][f] = v; if (f !== "k" && f !== "on") { if (V[k].mesh?.auto) V[k].mesh = null; else if (V[k].mesh && f === "t") V[k].mesh.re = true; viewSoon(); } if (typeof v === "boolean") setTimeout(renderProj); }

// ---------------------------------------------------------------- 計算へ渡す: 3D の形と絵は、変わったときだけ送る
// 塗りのレイヤーは材質の名前ごとに持つので、同じ名前の材質は 1 つにまとめる。mix: 名前は同じで、絵や色がちがう材質がある
const lookOf = (m) => { const t = m.map?.userData?.orig || m.map; return (t && !t.userData?.blank ? t.source?.uuid : "") + "/" + (m.color?.getHexString?.() || ""); };
function geom(o) { if (o.kind !== "doll") return flatten(o); const q = bindFlat(o); nprDoll(o); return q; }
function byName({ d, mats }) {
  const ix = new Map(), L = [], to = []; let mix = false; for (const m of mats) { const k = ix.get(m.name); if (k === undefined) { ix.set(m.name, L.length); L.push(m); } else if (lookOf(L[k]) !== lookOf(m)) mix = true; to.push(ix.get(m.name)); }
  return { d: L.length < mats.length ? { ...d, M: d.M.map((v) => to[v]) } : d, mats: L, mix };
}
async function hold(o) {
  const key = [wid(), o.id, h.shapeKey(o)].join("|"), nos = Object.fromEntries(KS.filter((k) => V[k]).map((k) => [k, V[k].no]));
  if (held?.key !== key) {
    const { d, mats } = byName(geom(o)), me = { key, mats, o, nos }; held = me;
    me.sent = run("hold", { ...d, ims: Object.fromEntries(Object.keys(nos).map((k) => [k, V[k].im])) }, { key }, mats.map((m) => matOf(m, 2048))); me.sent.catch(() => { if (held === me) held = null; });
  } else {
    // 3D が同じなら、変わった絵だけを送る
    const put = Object.keys(nos).filter((k) => held.nos[k] !== nos[k]), del = Object.keys(held.nos).filter((k) => !nos[k]);
    if (put.length || del.length) { const me = held; if (put.includes("f") || del.includes("f")) { me.front = null; me.turn = undefined; } me.nos = nos; me.sent = run("ims", { ims: Object.fromEntries(put.map((k) => [k, V[k].im])) }, { del }); me.sent.catch(() => { if (held === me) held = null; }); }
  }
  // 正面の向き: 自動のときは、当て終わるまで待つ
  const H = held; if (turnOf(H.o) === "auto" && V.f && !H.front) { H.front = run("turn", null, {}); H.front.catch(() => { H.front = null; }); }
  await H.sent; if (turnOf(H.o) === "auto" && H.front) H.turn = (await H.front).turn; return H;
}
const optOf = (H) => ({ ...O, turn: turnOf(H.o) === "auto" ? H.turn || 0 : +turnOf(H.o) }), adjOf = (v) => ({ x: v.x, y: v.y, s: v.s, w: v.w, r: v.r, t: v.t || 0 });
// 絵が少し横を向いているときの、見る角度を自動で当てる(手で変えたあとは、そのまま)
async function yawOf(k, H) { const v = V[k]; if (!v || v.t !== null) return; if (!O.fit) { v.t = 0; return; } const t = await run("yaw", null, { ...optOf(H), k }); if (V[k] === v && v.t === null) { v.t = t; if (k === sel) sync(); } }
// 絵を入れたら、まず網目で自動の変形をしておく(手で直したあとは、しない)。強さ 0 のときも、顔の場所だけは合わせる
async function warpOf(k, H) { const v = V[k]; const old = v?.mesh; if (!v || (old && !old.re) || (!O.fit && !(O.rim > 0))) return; const m = await run("mesh", null, { ...optOf(H), k, adj: adjOf(v), cells: old ? Math.round(1 / old.s) : mw.n }); if (V[k] === v && old && v.mesh === old) v.mesh = handOver(old, m); else if (V[k] === v && !v.mesh) { const q = O.rim / 100; if (q < 1) { m.d = m.d.map((e) => e * q); if (m.ref) m.ref = m.d.slice(); } m.auto = true; v.mesh = m; } }
let vt = 0; function viewSoon() { clearTimeout(vt); vt = setTimeout(viewNow, 160); }
let vb = false, va = false;
async function viewNow() {
  const o = h.selObj(); if (!usable(o) || prog || !V[sel]) { busyMark(); return; } if (vb) { va = true; return; } vb = true; va = false; busyMark(); const k = sel, me = ++tick;
  try { const H = await hold(o); if (me !== tick) return; await yawOf(k, H); if (va) return; await warpOf(k, H); if (va || me !== tick || !V[k]) return; const raw = !!V[k].mesh, r = await run("view", null, { ...optOf(H), k, adj: adjOf(V[k]), raw }); if (me !== tick || va) return; r.raw = raw; vw[k] = r; } catch (e) { delete vw[k]; if (e.message !== "stop") console.warn("[CCA 3D] view", e); }
  finally { vb = false; if (va) viewNow(); else { busyMark(); paint(); } }
}
// 計算している間は、確かめる絵の場所に「処理中」と出す
// 確かめる絵の上でスクロールすると、カーソルの所を中心に拡大・縮小する。拡大中はドラッグで動かし、ダブルクリックで元の大きさに戻す
const pv = { z: 1, x: 0, y: 0 };
function pvSet(c) { const f = c.parentElement, lim = (v, n, box, off) => (n * pv.z <= box ? (box - n * pv.z) / 2 - off : Math.min(-off, Math.max(box - n * pv.z - off, v))); if (pv.z > 1) { pv.x = lim(pv.x, c.offsetWidth, f.clientWidth, c.offsetLeft); pv.y = lim(pv.y, c.offsetHeight, f.clientHeight, c.offsetTop); } else pv.x = pv.y = 0; c.style.transform = pv.z > 1 ? `translate(${pv.x}px,${pv.y}px) scale(${pv.z})` : ""; c.style.cursor = pv.z > 1 ? "grab" : ""; }
// 拡大したら、確かめる絵を細かく作り直す(ぼやけたままにしない)
let hiT = 0; const hi = {}; function pvSharp() { clearTimeout(hiT); if (pv.z <= 1.3) { paint(); return; } hiT = setTimeout(async () => { const k = sel, of = vw[k], H = held; if (!of || !H || vb || prog || mw.busy || hi[k]?.of === of) { if (of && vb) pvSharp(); else paint(); return; } try { const q = await run("view", null, { ...optOf(H), k, adj: adjOf(V[k]), raw: of.raw, vr: 1400 }); if (vw[k] === of && V[k]) { hi[k] = { of, r: q }; paint(); } } catch (e) { if (e.message !== "stop") console.warn("[CCA 3D] view", e); } }, 250); }
function pvBind(box) {
  const c = box.querySelector("canvas[data-pjv]"), f = c?.parentElement; if (!c) return; pvSet(c); let d = null; const org = () => { const b = f.getBoundingClientRect(); return [b.left + c.offsetLeft, b.top + c.offsetTop]; };
  f.addEventListener("wheel", (e) => { e.preventDefault(); e.stopPropagation(); const [l, t] = org(), z = Math.max(1, Math.min(10, pv.z * Math.exp(-e.deltaY * (e.deltaMode ? 24 : 1) * 0.0016))), g = z / pv.z, x = e.clientX - l, y = e.clientY - t; pv.x = x - (x - pv.x) * g; pv.y = y - (y - pv.y) * g; pv.z = z; pvSet(c); pvSharp(); }, { passive: false });
  f.addEventListener("pointerdown", (e) => { if (e.button !== 0 || pv.z <= 1) return; e.preventDefault(); f.setPointerCapture(e.pointerId); d = [e.clientX - pv.x, e.clientY - pv.y]; c.style.cursor = "grabbing"; });
  f.addEventListener("pointermove", (e) => { if (!d) return; pv.x = e.clientX - d[0]; pv.y = e.clientY - d[1]; pvSet(c); if (d) c.style.cursor = "grabbing"; }); const up = () => { d = null; pvSet(c); }; f.addEventListener("pointerup", up); f.addEventListener("pointercancel", up); f.addEventListener("dblclick", () => { pv.z = 1; pvSet(c); });
}
function busyMark() { const on = vb || !!prog || !!mw.busy; h.box("projp")?.querySelector(".pjv")?.classList.toggle("pjwait", on); mw.el?.classList.toggle("pjwait", on); }
const cvOf = (w, hh, d) => { const c = document.createElement("canvas"); c.width = w; c.height = hh; c.getContext("2d").putImageData(new ImageData(d, w, hh), 0, 0); return c; };
// 確かめる絵に、網目の変形をかける
function bent(r, m) {
  const key = m ? (m.v ||= 0) + "/" + m.d.length : ""; if (r.b && r.bm === m && r.bk === key) return r.b; const inv = meshInv(m), { w, h, mg, pad, H } = r; let out = r.im, a = 0, u = 0; if (inv) { out = new Uint8ClampedArray(w * h * 4); const S = new Uint32Array(r.im.buffer), D = new Uint32Array(out.buffer), o = mg + pad; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const q = inv((x + 0.5 - o) / H, (y + 0.5 - o) / H), X = Math.floor(q[0] * H + o), Y = Math.floor(q[1] * H + o); if (X >= 0 && Y >= 0 && X < w && Y < h) D[y * w + x] = S[Y * w + X]; } }
  for (let i = 3; i < out.length; i += 4) { const p = out[i] > 0, q = r.sh[i] > 0; if (p && q) a++; if (p || q) u++; } r.fit = u ? a / u : 0; r.b = cvOf(w, h, out); r.bm = m; r.bk = key; return r.b;
}
function paint() {
  if (vw[sel] && V[sel] && vw[sel].raw !== !!V[sel].mesh && !vb) { viewNow(); return; }
  const r = vw[sel], m = V[sel]?.mesh || null, c = h.box("projp")?.querySelector("canvas[data-pjv]"), g = pv.z > 1.3 && hi[sel]?.of === r && r ? hi[sel].r : r, b = r && bent(r, m), b2 = g && g !== r ? bent(g, m) : b; if (c) { const x = c.getContext("2d"); if (!r) x.clearRect(0, 0, c.width, c.height); else { g.a ||= cvOf(g.w, g.h, g.sh); c.width = g.w; c.height = g.h; x.drawImage(g.a, 0, 0); x.globalAlpha = ghost / 100; x.drawImage(b2, 0, 0); x.globalAlpha = 1; pvSet(c); if (pv.z > 1.3 && g === r) pvSharp(); } }
  const s = h.box("projp")?.querySelector("[data-pjfit]"); if (s && r) s.textContent = T("重なり {0}%", Math.round(r.fit * 100)); meshPaint();
}

// ---------------------------------------------------------------- 画像の位置を調整する窓: 絵を網目にして、自動で変形してから、点をドラッグして直す
const mw = { el: null, n: 24, r: 9, grid: true, z: 1, px: 0, py: 0, hot: -1, past: [], next: [], P: new Map() };
const meshOf = () => { const v = V[sel], r = vw[sel]; if (!v || !r) return null; return (v.mesh ||= newMesh(r.ar, 1 / mw.n)); }, copyM = (m) => m && { ...m, d: [...m.d], v: (m.v || 0) + 1, auto: false };
const meshKeep = () => { mw.past.push([sel, copyM(V[sel]?.mesh)]); if (mw.past.length > 60) mw.past.shift(); mw.next = []; meshBtns(); };
function meshStep(q) { const A = q < 0 ? mw.past : mw.next, B = q < 0 ? mw.next : mw.past, e = A.pop(); if (!e || !V[e[0]]) return; B.push([e[0], copyM(V[e[0]].mesh)]); if (sel !== e[0]) { sel = e[0]; meshHead(); renderProj(); } V[sel].mesh = e[1]; paint(); meshBtns(); }
const meshBtns = () => { if (!mw.el) return; mw.el.querySelector('[data-pj="mundo"]').disabled = !mw.past.length; mw.el.querySelector('[data-pj="mredo"]').disabled = !mw.next.length; };
async function meshAuto() {
  const o = h.selObj(), v = V[sel], k = sel; if (!usable(o) || !v || mw.busy) return; mw.busy = true; busyMark(); const n = mw.el?.querySelector("[data-pjmn]"); if (n) n.textContent = T("自動で変形しています"); try { const H = await hold(o); await yawOf(k, H); const m = await run("mesh", null, { ...optOf(H), k, adj: adjOf(v), cells: mw.n }); if (V[k] === v) { meshKeep(); v.mesh = m; } } catch (e) { if (e.message !== "stop") h.notify(`${T("できませんでした")}: ${e.message}`, "error"); } finally { mw.busy = false; busyMark(); } paint();
}
function meshHead() { const e = mw.el?.querySelector(".pjmt"); if (e) e.innerHTML = KS.filter((k) => V[k]).map((k) => `<button data-c="pj" data-pj="mesh" data-pk="${k}" class="${k === sel ? "on" : ""}">${h.esc(T(VIEW_NAME[k]))}</button>`).join(""); }
async function meshOpen(k = sel) {
  if (!V[k]) return; sel = k; const { esc, rg, ck } = h; if (!mw.el) {
    const e = (mw.el = document.createElement("div")); e.className = "pjm"; e.innerHTML = `<div class="pjmh"><b>${esc(T("画像の位置を調整"))}</b><span class="pjmt"></span><span class="note" data-pjmn></span><button data-c="pj" data-pj="mok" class="pri">${esc(T("適用"))}</button><button data-c="pj" data-pj="mclose">${esc(T("キャンセル"))}</button></div><canvas title="${esc(T("点をドラッグで絵を動かす・ホイールで拡大・何もない所のドラッグで画面を動かす"))}"></canvas>
      <span class="pjw">${esc(T("処理中"))}</span><div class="pjmc"><div class="row"><button data-c="pj" data-pj="mauto" class="pri" title="${esc(T("絵の輪郭が 3D の輪郭に重なるように、網目を自動で動かします"))}">${esc(T("自動で変形"))}</button><button data-c="pj" data-pj="mundo">↶ ${esc(T("元に戻す"))}</button><button data-c="pj" data-pj="mredo">↷ ${esc(T("やり直す"))}</button><button data-c="pj" data-pj="mclear">${esc(T("変形を消す"))}</button></div>${rg("pv.md", T("網目の細かさ"), 6, 48, 1, mw.n, T("増やすと点が増えて細かく直せます。減らすと、まとめて大きく直せます。今の変形はそのまま残ります"))}${rg("pv.mr", T("一緒に動く範囲(%)"), 1, 40, 1, mw.r, T("小さいと、つかんだ点だけ、大きいと、まわりもまとめて動きます"))}${rg("pv.ghost", T("絵の濃さ(確かめる用)"), 0, 100, 1, ghost)}${ck("pv.mg", T("網目を表示"), mw.grid)}</div>`;
    (h.panel().closest("#cca-3d") || h.panel()).appendChild(e); mw.was = Object.fromEntries(KS.filter((q) => V[q]).map((q) => [q, [V[q], V[q].mesh]])); // キャンセルで、開く前に戻す
     meshBind(e.querySelector("canvas")); mw.ro = new ResizeObserver(() => meshPaint()); mw.ro.observe(e.querySelector("canvas"));
  }
  Object.assign(mw, { z: 1, px: 0, py: 0, hot: -1 }); meshHead(); meshBtns(); renderProj(); const fresh = !V[sel].mesh; if (!vw[sel]) await viewNow(); if (fresh && mw.el && V[sel] && !V[sel].mesh) await meshAuto(); else paint();
}
function meshClose(ok = false) { if (!ok) for (const [q, [v, m]] of Object.entries(mw.was || {})) if (V[q] === v) v.mesh = m; mw.was = null; mw.ro?.disconnect(); mw.el?.remove(); Object.assign(mw, { el: null, past: [], next: [] }); paint(); }
export const meshShown = () => !!mw.el;
export const meshKey = (e) => { if (!mw.el) return false; if (e.key === "Escape") { meshClose(); return true; } if ((e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key)) { meshStep(e.key.toLowerCase() === "y" || e.shiftKey ? 1 : -1); return true; } return false; };
const meshTf = (c, r) => { const k = Math.min(c.clientWidth / r.w, c.clientHeight / r.h) * mw.z; return { k, ox: c.clientWidth / 2 + mw.px - (r.w * k) / 2, oy: c.clientHeight / 2 + mw.py - (r.h * k) / 2 }; };
function meshPaint() {
  const c = mw.el?.querySelector("canvas"); if (!c) return; const r = vw[sel], D = Math.min(2, window.devicePixelRatio || 1), W = Math.round(c.clientWidth * D), Hh = Math.round(c.clientHeight * D); if (c.width !== W) c.width = W; if (c.height !== Hh) c.height = Hh; const x = c.getContext("2d"); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, W, Hh); if (!r) return;
  const t = meshTf(c, r), m = V[sel]?.mesh, o = r.mg + r.pad; x.setTransform(D * t.k, 0, 0, D * t.k, D * t.ox, D * t.oy); x.imageSmoothingQuality = "high"; r.a ||= cvOf(r.w, r.h, r.sh); x.drawImage(r.a, 0, 0); x.globalAlpha = ghost / 100; x.drawImage(bent(r, m || null), 0, 0); x.globalAlpha = 1; const n = mw.el.querySelector("[data-pjmn]"); if (!mw.busy) n.textContent = T("重なり {0}%", Math.round(r.fit * 100)); if (!m) return;
  x.setTransform(D, 0, 0, D, 0, 0); const at = (u, v) => [(u * r.H + o) * t.k + t.ox, (v * r.H + o) * t.k + t.oy];
  if (mw.grid) { const f = fineMesh(m, 3), g = (i) => at(f.P[i * 2], f.P[i * 2 + 1]); x.lineWidth = 1; x.strokeStyle = "rgba(43,179,163,.65)"; x.beginPath(); for (let y = 0; y < f.Y; y += 3) for (let i = 0; i < f.X; i++) x[i ? "lineTo" : "moveTo"](...g(y * f.X + i)); for (let i = 0; i < f.X; i += 3) for (let y = 0; y < f.Y; y++) x[y ? "lineTo" : "moveTo"](...g(y * f.X + i)); x.stroke(); }
  if (mw.grid) for (let y = 0; y < m.ny; y++) for (let i = 0; i < m.nx; i++) { const q = y * m.nx + i, p = at(m.x0 + i * m.s + m.d[q * 2], m.y0 + y * m.s + m.d[q * 2 + 1]), hot = q === mw.hot; x.beginPath(); x.arc(p[0], p[1], hot ? 6 : 3.5, 0, 7); x.fillStyle = hot ? "#ffb020" : "#fff"; x.fill(); x.lineWidth = 1.5; x.strokeStyle = "#157a6e"; x.stroke(); }
}
function meshBind(c) {
  const pos = (e) => { const b = c.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; }, uv = (p) => { const r = vw[sel], t = meshTf(c, r), o = r.mg + r.pad; return [((p[0] - t.ox) / t.k - o) / r.H, ((p[1] - t.oy) / t.k - o) / r.H]; };
  const pick = (p, touch) => { const m = V[sel]?.mesh, r = vw[sel]; if (!m || !r || !mw.grid) return -1; const q = uv(p), t = meshTf(c, r); let b = (touch ? 26 : 14) / (t.k * r.H), k = -1; for (let i = 0; i < m.nx * m.ny; i++) { const d = Math.hypot(m.x0 + (i % m.nx) * m.s + m.d[i * 2] - q[0], m.y0 + Math.floor(i / m.nx) * m.s + m.d[i * 2 + 1] - q[1]); if (d < b) { b = d; k = i; } } return k; };
  let d = null; const stopD = () => { d = null; };
  c.addEventListener("pointerdown", (e) => { if (!vw[sel]) return; e.preventDefault(); c.setPointerCapture(e.pointerId); const p = pos(e); mw.P.set(e.pointerId, p); if (mw.P.size === 2) { if (d?.m) { V[sel].mesh = d.m; mw.past.pop(); } const [a, b] = [...mw.P.values()]; d = { zoom: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, z: mw.z, c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], px: mw.px, py: mw.py }; return; } if (e.button === 0) meshOf(); const i = e.button === 0 ? pick(p, e.pointerType === "touch") : -1; if (i >= 0) { meshKeep(); const m = V[sel].mesh, n = m.nx, X = m.x0 + (i % n) * m.s + m.d[i * 2], Y = m.y0 + Math.floor(i / n) * m.s + m.d[i * 2 + 1], s = (mw.r / 100) * 0.6, w = []; for (let j = 0; j < n * m.ny; j++) { const l = Math.hypot(m.x0 + (j % n) * m.s + m.d[j * 2] - X, m.y0 + Math.floor(j / n) * m.s + m.d[j * 2 + 1] - Y); w.push(j === i ? 1 : Math.exp((-l * l) / (2 * s * s))); } d = { i, w, m: copyM(m), q: uv(p) }; mw.hot = i; } else d = { p, px: mw.px, py: mw.py }; meshPaint(); });
  c.addEventListener("pointermove", (e) => { const p = pos(e); if (mw.P.has(e.pointerId)) mw.P.set(e.pointerId, p); if (!d) { const i = pick(p, false); if (i !== mw.hot) { mw.hot = i; c.style.cursor = i >= 0 ? "grab" : "default"; meshPaint(); } return; }
    if (d.zoom) { if (mw.P.size < 2) return; const [a, b] = [...mw.P.values()], z = Math.max(0.5, Math.min(12, (d.z * Math.hypot(a[0] - b[0], a[1] - b[1])) / d.zoom)), q = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], g = z / d.z, cx = c.clientWidth / 2, cy = c.clientHeight / 2; mw.z = z; mw.px = q[0] - cx - (d.c[0] - cx - d.px) * g; mw.py = q[1] - cy - (d.c[1] - cy - d.py) * g; meshPaint(); return; }
    if (d.w) { const q = uv(p), m = copyM(d.m); m.v = (V[sel].mesh.v || 0) + 1; d.w.forEach((w, j) => { if (w > 0.002) { m.d[j * 2] += (q[0] - d.q[0]) * w; m.d[j * 2 + 1] += (q[1] - d.q[1]) * w; } }); V[sel].mesh = m; cancelAnimationFrame(mw.af); mw.af = requestAnimationFrame(paint); } else { mw.px = d.px + p[0] - d.p[0]; mw.py = d.py + p[1] - d.p[1]; meshPaint(); } });
  const up = (e) => { mw.P.delete(e.pointerId); stopD(); }; c.addEventListener("pointerup", up); c.addEventListener("pointercancel", up); c.addEventListener("contextmenu", (e) => e.preventDefault());
  c.addEventListener("wheel", (e) => { e.preventDefault(); e.stopPropagation(); const p = pos(e), g = Math.max(0.5 / mw.z, Math.min(12 / mw.z, Math.exp(-e.deltaY * 0.0014))), cx = c.clientWidth / 2, cy = c.clientHeight / 2; mw.z *= g; mw.px = p[0] - cx - (p[0] - cx - mw.px) * g; mw.py = p[1] - cy - (p[1] - cy - mw.py) * g; meshPaint(); }, { passive: false });
}

// ---------------------------------------------------------------- 投影する
export async function projRun() {
  let o = h.selObj(); if (!usable(o) || prog) return; const ks = KS.filter((k) => V[k]?.on); if (!ks.length) { h.notify("先に、投影する絵を入れてください", "warn"); return; } clearTimeout(vt); tick++; prog = { p: 0, t: "読んでいます" }; renderProj(); let undo = false; const say = (p, t) => { prog.p = p; if (t) prog.t = t; const q = h.box("projp")?.querySelector(".fxp"); if (q) { q.querySelector("progress").value = prog.p; q.querySelector("span").textContent = T(prog.t); } };
  try {
    // UV を展開し直す。人物は元の geometry の全属性を複製して UV だけ差し替えるため、骨・ウェイト・morph・揺れ骨・部品分けを作り直さない。
    const { d, mats, mix } = byName(geom(o)), mx = Math.max(0, ...mats.map((m) => m.map?.image?.width || 0));
    if (o.kind === "doll") {
      const noUv = h.meshesOf(o).some((m) => m.visible && !m.isInstancedMesh && !m.geometry.attributes.uv);
      if (O.prep === "new" || (O.prep === "auto" && (noUv || mx < 1024 || mats.length > 4 || scattered(o)))) { h.pushUndo(); undo = true; await rebakeDollAtlas(o, { ts: Math.max(+O.ts, mx > 2048 ? 4096 : 0), pad: 6 }, (p, t) => say(p * 0.4, t)); held = null; }
      else if (noUv) throw new Error(T("UV がない部品があります。「準備」を「並べ直す」にして実行してください"));
    } else if (O.prep === "new" || mix || (O.prep === "auto" && (!d.UV || mx < 1024 || mats.length > 4 || scattered(o)))) { h.pushUndo(); undo = true; await rebake(o, { ts: Math.max(+O.ts, mx > 2048 ? 4096 : 0), pad: 6 }, (p, t) => say(p * 0.4, t)); held = null; }
    const H = await hold(o); for (const q of ks) { await yawOf(q, H); await warpOf(q, H); } const sz = h.paintSizes(o, H.mats), R = await run("proj", null, { ...optOf(H), views: Object.fromEntries(ks.map((k) => [k, { w: V[k].k / 100, adj: { ...adjOf(V[k]), mesh: V[k].mesh } }])), size: sz }, null, (p, t) => say(0.4 + p * 0.6, t)); if (!h.alive(o)) return;
    if (!undo) h.pushUndo(); h.putLayers(o, H.mats, R.res, { each: O.each, swap: O.swap, names: VIEW_NAME }); const seen = R.res.filter(Boolean), s = seen.length ? Math.round((100 * seen.reduce((a, q) => a + q.seen, 0)) / seen.length) : 0; h.notify(T("投影しました(絵の色が入った所 {0}%)。レイヤーになっているので、テクスチャの画面で直せます", s), "info"); prog = null; if (O.open) h.openTexture(o);
  } catch (e) { if (e.message !== "stop") { console.warn("[CCA 3D] proj", e); h.notify(`${T("できませんでした")}: ${e.message}`, "error"); } } finally { prog = null; renderProj(); }
}

// ---------------------------------------------------------------- 欄
export function renderProj() {
  const box = h?.box("projp"); if (!box) return; const { esc, rg, ck, fl, sel: sl } = h, o = h.selObj();
  if (!usable(o)) { h.setBox(box, `<div class="note">${esc(T(o ? "4面図の投影は、骨を入れる前の 3D(GLB など)に使います。骨を入れたあとの人物は、ポーズで形が変わって絵と合わなくなるためです。人物の絵は「テクスチャを塗る」で直せます。" : "3D(TRELLIS.2 で作った物など)を選ぶと、4 面図の絵を写して、絵(テクスチャ)に焼き付けられます。"))}</div>`); return; }
  const v = V[sel], n = KS.filter((k) => V[k]).length, gen = (h.genViews?.() || []).length;
  h.setBox(box, `<div class="row"><button data-c="pj" data-pj="sheet" title="${esc(T("1 枚に並んだ絵(正面と背面だけの 2 面・3 面・4 面)を、向きごとに切り分けて入れます"))}">✂ ${esc(T("1 枚の 4 面図から入れる"))}</button>${gen ? `<button data-c="pj" data-pj="gen" title="${esc(T("生成パネルの入力画像1〜4 を、正面・左側面・背面・右側面として入れます"))}">🖼 ${esc(T("生成パネルの画像を使う"))}</button>` : ""}</div>
    ${fl(T("4 面図の並び(左から)"), sl("pj.order", SHEET_ORDERS.map(([k, t]) => [k, T(t)]), O.order))}${fl(T("1 枚に並んだ絵の数"), sl("pj.count", [["auto", T("自動で数える")], ["2", T("2 面(正面・背面)")], ["3", T("3 面")], ["4", T("4 面")]], String(O.count)))}
    <div class="pjg">${KS.map((k) => `<div class="pjs${k === sel ? " on" : ""}" data-pjdrop="${k}">${V[k] ? `<button data-c="pj" data-pj="sel" data-pk="${k}" title="${esc(T("この向きの合わせ方を調整します"))}"><i data-pjth="${k}" data-v="${V[k].no}"></i></button><button class="nm" data-c="pj" data-pj="sel" data-pk="${k}" title="${esc(T("この向きの合わせ方を調整します"))}">${esc(T(VIEW_NAME[k]))}</button>` : `<button data-c="pj" data-pj="pick" data-pk="${k}" title="${esc(T("画像を選びます(ドロップもできます)"))}"><i data-pjth="${k}"></i><span>＋ ${esc(T(VIEW_NAME[k]))}</span></button>`}</div>`).join("")}</div>
    ${v ? `<div class="pjb"><div class="pjv"><div class="pjz"><canvas data-pjv width="10" height="10"></canvas></div><span class="pjw">${esc(T("処理中"))}</span></div><div class="row"><span class="note" data-pjfit></span><button data-c="pj" data-pj="edit" data-pk="${sel}">✏ ${esc(T("画像を編集"))}</button><button data-c="pj" data-pj="pick" data-pk="${sel}">${esc(T("画像を替える"))}</button><button data-c="pj" data-pj="del" data-pk="${sel}">${esc(T("外す"))}</button><button data-c="pj" data-pj="mesh" data-pk="${sel}" title="${esc(T("絵を網目にして自動で変形し、点をドラッグして 3D にぴったり合わせます"))}">▦ ${esc(T("画像の位置を調整"))}</button><button data-c="pj" data-pj="zero">${esc(T("自動に戻す"))}</button></div>
      ${fl(T("この絵の向き"), sl("pv.as", KS.map((k) => [k, T(VIEW_NAME[k])]), sel))}${rg("pv.ghost", T("絵の濃さ(確かめる用)"), 0, 100, 1, ghost)}${ck("pv.on", T("この向きを使う"), v.on)}${rg("pv.t", T("見る角度(左右・度)"), -60, 60, 1, v.t || 0, T("絵が少し横を向いているときに、3D を同じ角度から見て合わせます。自動で当てます"))}${rg("pv.x", T("左右の位置(%)"), -30, 30, 0.1, v.x)}${rg("pv.y", T("上下の位置(%)"), -30, 30, 0.1, v.y)}${rg("pv.s", T("大きさ(%)"), 50, 200, 0.5, v.s)}${rg("pv.w", T("横の大きさ(%)"), 50, 200, 0.5, v.w)}${rg("pv.r", T("回転(度)"), -45, 45, 0.5, v.r)}${rg("pv.k", T("この向きの強さ(%)"), 0, 400, 5, v.k)}</div>` : `<div class="note">${esc(T("正面だけ・正面と背面の 2 枚だけでも使えます。左右の片方だけのときは、左右反転してもう片方にも使います。"))}</div>`}
    <details class="pjd"${O._d ? " open" : ""}><summary>${esc(T("細かい設定"))}</summary>
    ${fl(T("3D の正面の向き"), sl("pj.turn", [["auto", T("自動で当てる")], ["0", "+Z"], ["90", "+X"], ["180", "-Z"], ["270", "-X"]], String(O.turn)))}
    ${ck("pj.fit", T("位置と大きさを自動で合わせる"), O.fit)}${rg("pj.rim", T("輪郭のずれを合わせる強さ(%)"), 0, 100, 5, O.rim)}${rg("pj.pat", T("模様のずれを合わせる強さ(%)"), 0, 100, 5, O.pat, T("元の 3D の色と見くらべて、同じ模様の所へ絵をずらします(色のない 3D では使いません)"))}
    ${rg("pj.sharp", T("向きの境目(0 = 広くまぜる・100 = はっきり分ける)"), 0, 100, 5, O.sharp)}${rg("pj.ang", T("使うななめの角度(度まで)"), 30, 89, 1, O.ang)}${rg("pj.cut", T("絵のふちを使わない幅"), 0, 12, 1, O.cut, T("背景の色がまざった、ふちの画素をけずります"))}${rg("pj.persp", T("遠近の強さ(%)"), 0, 40, 1, O.persp, T("絵に遠近感があるときに上げます。4 面図は 0 がふつうです"))}
    ${ck("pj.even", T("向きどうしの明るさをそろえる"), O.even)}${ck("pj.mirror", T("左右の片方しかないときは、反転して使う"), O.mirror)}
    ${fl(T("絵に写っていない所"), sl("pj.rest", [["base", T("元の絵(色を合わせる)")], ["near", T("近くの色で埋める")], ["none", T("元の絵のまま")]], O.rest))}
    ${fl(T("準備"), sl("pj.prep", [["auto", T("自動(必要なときだけ絵を並べ直す)")], ["new", T(o.kind === "doll" ? "UV を並べ直してから(骨・表情は維持)" : "絵をきれいに並べ直してから")], ["keep", T("今の絵の並びのまま")]], O.prep))}${fl(T("並べ直すときの絵の大きさ"), sl("pj.ts", [["1024", "1024"], ["2048", "2048"], ["4096", "4096"]], String(O.ts)))}
    ${ck("pj.each", T("向きごとに別のレイヤーにする"), O.each)}${ck("pj.swap", T("前に投影したレイヤーと入れ替える"), O.swap)}${ck("pj.open", T("終わったらテクスチャの画面を開く"), O.open)}</details>
    <div class="row">${prog ? `<button data-c="pj" data-pj="stop">${esc(T("中止"))}</button>` : `<button data-c="pj" data-pj="run" class="pri"${n ? "" : " disabled"} title="${esc(T("絵を 3D に写して、塗りのレイヤーにします。Ctrl+Z で元に戻せます"))}">📽 ${esc(T("投影する"))}</button>`}<button data-c="pj" data-pj="tex" title="${esc(T("この 3D の絵を、テクスチャの画面で塗って直します"))}">🎨 ${esc(T("テクスチャの画面で直す"))}</button></div>
    ${prog ? `<div class="fxp"><progress max="1" value="${prog.p}"></progress><span>${esc(T(prog.t || ""))}</span></div>` : ""}`);
  pvBind(box);
  for (const k of KS) { const i = box.querySelector(`[data-pjth="${k}"]`); if (i && V[k] && !i.firstChild) { const c = document.createElement("canvas"), s = 96 / V[k].cv.height; c.height = 96; c.width = Math.max(1, Math.round(V[k].cv.width * s)); c.getContext("2d").drawImage(V[k].cv, 0, 0, c.width, 96); i.append(c); } }
  const dt = box.querySelector(".pjd"); if (dt && !dt.__b) { dt.__b = 1; dt.addEventListener("toggle", () => { O._d = dt.open; h.lsSet("proj", O); }); }
  if (v) { if (vw[sel]) paint(); else viewSoon(); } busyMark();
  for (const z of box.querySelectorAll("[data-pjdrop]")) if (!z.__b) { z.__b = 1; z.addEventListener("dragover", (e) => { e.preventDefault(); e.stopPropagation(); }); z.addEventListener("drop", (e) => { e.preventDefault(); e.stopPropagation(); projFiles([...e.dataTransfer.files].filter((f) => f.type.startsWith("image/")).slice(0, 1), z.dataset.pjdrop); }); }
}
const sync = () => { const b = h.box("projp"), v = V[sel]; for (const f of ["x", "y", "s", "t"]) for (const e of b?.querySelectorAll(`[data-k="pv.${f}"]`) || []) e.value = Math.round((v[f] || 0) * 10) / 10; };
export const CSS_PROJ = `#cca-3d .pjg{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;margin:6px 0}#cca-3d .pjs{border:1px solid var(--border,#3a414d);border-radius:6px;overflow:hidden}#cca-3d .pjs.on{border-color:#2bb3a3}#cca-3d .pjs button{width:100%;border:0;border-radius:0;background:none;padding:4px 2px;display:flex;flex-direction:column;align-items:center;gap:2px;font-size:11px;min-height:64px;justify-content:center}#cca-3d .pjs button.nm{min-height:0;padding:4px 2px;border-top:1px solid var(--border,#3a414d)}#cca-3d .pjs i{display:block}#cca-3d .pjs canvas{height:72px;max-width:100%;object-fit:contain;background:#fff;border-radius:3px}#cca-3d .pjv{position:relative;min-height:120px;margin:4px 0}#cca-3d .pjz{position:relative;overflow:hidden;border-radius:6px;touch-action:pan-y}#cca-3d .pjz canvas{transform-origin:0 0}#cca-3d .pjb canvas{display:block;max-width:100%;max-height:340px;margin:0 auto;background:var(--card2,#23272f);border-radius:6px}#cca-3d .pjw{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);display:none;padding:8px 18px;border-radius:8px;border:1px solid var(--border,#3a414d);background:var(--card,#1c2027);color:var(--text,#e8ecf2);font-size:14px;font-weight:700}#cca-3d .pjwait>.pjw{display:block;z-index:2}#cca-3d .pjwait>canvas{opacity:.35}#cca-3d .pjm{position:absolute;inset:0;z-index:60;display:flex;flex-direction:column;gap:6px;padding:10px;background:var(--card,#1c2027);box-sizing:border-box}#cca-3d .pjmh{display:flex;align-items:center;gap:8px;flex-wrap:wrap}#cca-3d .pjmh>[data-pj=mok]{margin-left:auto}#cca-3d .pjm>canvas{flex:1;min-height:0;width:100%;background:#23272f;border-radius:8px;touch-action:none}#cca-3d .pjd{margin:6px 0}#cca-3d .pjd summary{cursor:pointer;font-weight:600;font-size:12px;padding:4px 0}`;

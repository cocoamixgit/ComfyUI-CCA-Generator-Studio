// 3D 編集: 「オートリグ」の欄。3D に骨を自動で入れて、ポーズを付けられる人物(VRM)にする。計算は cca_3d_rig.js(cca_3d_worker.js)
import { T } from "./cca_i18n.js";
import { NPR_DEF } from "./cca_3d_npr.js";
import { armsDown } from "./cca_3d_doll.js";
import { bindFlat, keepOk, boneKey, flatten, inkIn, lookOf, rigged, run, scattered, stdOf, stop } from "./cca_3d_fix.js";
import { releaseDraw } from "./cca_3d_draw.js";
import { keepInv } from "./cca_3d_doll.js";
let h = null, R = null, prog = null, ov = null, raf = 0; // R: 見つけた関節 { J, note, H, turn, o }
const DEF = { turn: "auto", kind: "auto", mirror: true, fingers: true, hair: true, hairTol: 40, soft: 100, stiff: 100, res: 160, tpose: true, cut: true, clean: true, cm: 155, npr: true, hide: true }, O = { ...DEF };
export function initRig(host) { h = host; Object.assign(O, h.lsGet("rig", {})); }
const usable = (o) => !!o && o.kind !== "path" && (o.kind !== "doll" || rigged(o));
// 画面に出す点: [名前, 表示, 色, 線でつなぐ相手]
const PT = [["top", "頭のてっぺん", "", "head"], ["head", "あごの下", "", "neck"], ["neck", "首の付け根", "", "hips"], ["hips", "腰", "", null]]; for (const [k, l] of [["L", "左"], ["R", "右"]]) PT.push(["arm" + k, l + "肩", k, "neck"], ["fore" + k, l + "ひじ", k, "arm" + k], ["hand" + k, l + "手首", k, "fore" + k], ["tip" + k, l + "手の先", k, "hand" + k], ["thigh" + k, l + "脚の付け根", k, "hips"], ["shin" + k, l + "ひざ", k, "thigh" + k], ["foot" + k, l + "足首", k, "shin" + k], ["toe" + k, l + "つま先", k, "foot" + k]);
// 既存リグの再編集では、実在するヒューマノイドボーンだけを操作する。仮想点(top/tip)は表示しない。
const PT_EDIT = PT.filter(([k]) => k !== "top" && !k.startsWith("tip"));
const BONE_OF = { head: "head", neck: "neck", hips: "hips", armL: "leftUpperArm", armR: "rightUpperArm", foreL: "leftLowerArm", foreR: "rightLowerArm", handL: "leftHand", handR: "rightHand", thighL: "leftUpperLeg", thighR: "rightUpperLeg", shinL: "leftLowerLeg", shinR: "rightLowerLeg", footL: "leftFoot", footR: "rightFoot", toeL: "leftToes", toeR: "rightToes" };
const COL = { L: "#ffb340", R: "#58a6ff", "": "#2bd4a8" };
const rotY = (p, t) => { const a = (t * Math.PI) / 180, c = Math.round(Math.cos(a)), s = Math.round(Math.sin(a)); return [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c]; };
const toWorld = (p) => h.R3.o.node.localToWorld(new h.THREE.Vector3(...rotY(p, R.turn)));
const fromWorld = (v) => rotY(h.R3.o.node.worldToLocal(v.clone()).toArray(), -R.turn);

// ---------------------------------------------------------------- 画面の上の点(ドラッグで直す)
function activePT() { return R?.editExisting ? PT_EDIT.filter(([k]) => R.bones?.[k]) : PT; }
function openOv() {
  closeOv(); const vp = h.vp(); ov = document.createElement("div"); ov.className = "rigov"; ov.innerHTML = `<svg></svg>${activePT().map(([k, n, c]) => `<i data-rj="${k}" style="--c:${COL[c]}"><b>${h.esc(T(n))}</b></i>`).join("")}`; vp.append(ov); let dr = null;
  ov.addEventListener("pointerdown", (e) => { const i = e.target.closest("[data-rj]"); if (!i || !R) return; e.preventDefault(); e.stopPropagation(); i.setPointerCapture(e.pointerId); dr = { k: i.dataset.rj, i }; (R.hist ||= []).push(rigState()); R.redo = []; h.hd?.(); i.classList.add("on"); });
  ov.addEventListener("pointermove", (e) => {
    if (!dr || !R) return; e.stopPropagation(); const { THREE, g } = h, r = g.renderer.domElement.getBoundingClientRect(), n = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), w = toWorld(R.J[dr.k]), pl = new THREE.Plane().setFromNormalAndCoplanarPoint(g.cam.getWorldDirection(new THREE.Vector3()), w), rc = new THREE.Raycaster(); rc.setFromCamera(n, g.cam); const q = rc.ray.intersectPlane(pl, new THREE.Vector3()); if (q) move(dr.k, fromWorld(q));
  });
  const up = (e) => { if (!dr) return; e.stopPropagation(); dr.i.classList.remove("on"); dr = null; }; ov.addEventListener("pointerup", up); ov.addEventListener("pointercancel", up);
  const loop = () => { if (!ov) return; raf = requestAnimationFrame(loop); place(); }; loop();
}
function preserveMeshPose(state) {
  if (!state) return;
  // ボーン位置だけを動かし、編集開始時のメッシュ形状を保つよう逆バインド行列を補正する。
  for (const { skeleton, bones } of state) {
    for (let i = 0; i < bones.length; i++) {
      const q = bones[i];
      skeleton.boneInverses[i].copy(q.bone.matrixWorld).invert().multiply(q.world).multiply(q.inverse);
    }
    skeleton.update();
  }
}
function captureSkinPose(o) {
  const seen = new Set(), state = [];
  for (const m of h.meshesOf(o)) if (m.isSkinnedMesh && m.skeleton && !seen.has(m.skeleton)) {
    const skeleton = m.skeleton; seen.add(skeleton);
    keepInv(skeleton);
    skeleton.boneInverses = skeleton.boneInverses.map((x) => x.clone()); // ひな形と共有している行列は書き換えない
    state.push({ skeleton, bones: skeleton.bones.map((bone, i) => ({ bone, world: bone.matrixWorld.clone(), pos: bone.position.clone(), inverse: skeleton.boneInverses[i].clone() })) });
  }
  return state;
}
function move(k, p) {
  const J = R.J, cx = (J.hips[0] + J.neck[0]) / 2;
  if (R.editExisting) {
    const set = (key, pos) => {
      const list = R.bones[key]; if (!list?.length) return;
      const world = toWorld(pos);
      for (const b of list) {
        // 子の骨は今の場所に残す(ひじを動かしても、手首は付いて来ない)。腰は今までどおり全体を動かす
        const kids = b.userData?.hb === "hips" ? [] : b.children.filter((c) => c.isBone), was = b.position.clone();
        b.position.copy(b.parent ? b.parent.worldToLocal(world.clone()) : world); b.updateMatrix(); b.updateWorldMatrix(true, false);
        const d = b.position.clone().sub(was);
        for (const c of kids) { c.position.sub(d); c.updateMatrix(); }
      }
      R.o.node.updateMatrixWorld(true);
      preserveMeshPose(R.skinPose);
      J[key] = pos;
    };
    set(k, p);
    const side = k.slice(-1);
    if (O.mirror && (side === "L" || side === "R")) {
      const q = k.slice(0, -1) + (side === "L" ? "R" : "L");
      if (R.bones[q]) set(q, [cx * 2 - p[0], p[1], p[2]]);
    }
    R.edited = true; h.need(); return;
  }
  J[k] = p; const side = k.slice(-1); if (O.mirror && (side === "L" || side === "R") && k !== "tip") { const q = k.slice(0, -1) + (side === "L" ? "R" : "L"); if (J[q]) J[q] = [cx * 2 - p[0], p[1], p[2]]; } R.edited = true;
}
export function closeOv() { cancelAnimationFrame(raf); ov?.remove(); ov = null; }
function place() {
  const o = h.selObj(); if (!R || o !== R.o || o.node !== R.node || h.busy()) { ov.style.display = "none"; if (!R || !h.alive(R.o) || R.o.node !== R.node) { R = null; closeOv(); renderRig(); } return; } ov.style.display = ""; h.R3 = { o };
  const { THREE, g } = h, w = g.vw, hh = g.vh, P = {}; for (const [k] of activePT()) { const v = toWorld(R.J[k]).project(g.cam); P[k] = [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * hh, v.z > -1 && v.z < 1]; } void THREE;
  for (const i of ov.querySelectorAll("[data-rj]")) { const p = P[i.dataset.rj]; i.style.transform = `translate(${p[0]}px,${p[1]}px)`; i.style.visibility = p[2] ? "" : "hidden"; }
  ov.querySelector("svg").innerHTML = activePT().filter((x) => x[3] && P[x[3]]).map(([k, , c, t]) => `<line x1="${P[k][0]}" y1="${P[k][1]}" x2="${P[t][0]}" y2="${P[t][1]}" stroke="${COL[c]}"/>`).join("");
}

// ---------------------------------------------------------------- 作業
// リグの再設定: もう骨の入っている人物の、今の骨の位置を画面の点にする。形は T ポーズにそろえて、骨だけを入れ直す
const JB = { hips: "hips", spine: "spine", chest: "chest", neck: "neck", head: "head", arm: "UpperArm", fore: "LowerArm", hand: "Hand", thigh: "UpperLeg", shin: "LowerLeg", foot: "Foot", toe: "Toes" };
function toT(o) { if (R?.raw && R.o === o) return R.raw; const raw = h.D.getRaw(o.node); h.applyPose("tpose"); o.node.updateMatrixWorld(true); return raw; }
function current() {
  const o = h.selObj(); if (!rigged(o) || prog) return; dropStale(o); const raw = toT(o), at = {}, v = new h.THREE.Vector3(); for (const m of h.meshesOf(o)) if (m.isSkinnedMesh) for (const b of m.skeleton.bones) { const n = boneKey(b); if (!at[n]) at[n] = o.node.worldToLocal(b.getWorldPosition(v)).toArray(); }
  const J = {}, far = (a, b, t) => b.map((q, i) => a[i] + (q - a[i]) * t); for (const k of ["hips", "spine", "chest", "neck", "head"]) J[k] = at[k] || at.hips; for (const [s, w] of [["L", "left"], ["R", "right"]]) for (const k of ["arm", "fore", "hand", "thigh", "shin", "foot", "toe"]) J[k + s] = at[w + JB[k]] || J.hips;
  for (const s of "LR") { J["tip" + s] = far(J["fore" + s], J["hand" + s], 1.55); J["toe" + s] = far(J["foot" + s], J["toe" + s], 1 / 0.62); }
  const { d } = flatten(o); let y = -Infinity; for (let i = 1; i < d.P.length; i += 3) if (d.P[i] > y) y = d.P[i]; J.top = [J.head[0], J.head[1] + (y - J.head[1]) * 0.7, J.head[2]];
  R = { J, note: [], turn: 0, o, node: o.node, raw }; h.R3 = { o }; rigAct("front"); openOv(); renderRig();
}
function reeditExisting() {
  const o = h.selObj(); if (!rigged(o) || prog) return;
  dropStale(o); if (R) return;
  o.node.updateMatrixWorld(true);
  const bones = {}, J = {}, v = new h.THREE.Vector3();
  for (const m of h.meshesOf(o)) if (m.isSkinnedMesh) for (const b of m.skeleton.bones) {
    const key = boneKey(b);
    for (const [point, name] of Object.entries(BONE_OF)) if (key === name) { (bones[point] ||= []); if (!bones[point].includes(b)) bones[point].push(b); }
  }
  for (const [point] of PT_EDIT) {
    const b = bones[point]?.[0]; if (b) J[point] = o.node.worldToLocal(b.getWorldPosition(v).clone()).toArray();
  }
  if (!bones.hips?.length || !bones.head?.length || !bones.neck?.length) { h.notify(T("既存リグの hips・neck・head を確認できません"), "error"); return; }
  const skinPose = captureSkinPose(o);
  releaseDraw(o.node); // 描画用にまとめた骨は前の逆バインド行列を持ったままなので、作り直させる
  R = { J, bones, skinPose, editExisting: true, note: [], turn: 0, o, node: o.node, raw: h.D.getRaw(o.node) };
  h.R3 = { o }; rigAct("front"); openOv(); renderRig();
}
const back = (r) => { if (r?.raw && h.alive(r.o)) { h.D.setRaw(r.o.node, r.raw, { reset: true }); h.need(); } }; // 編集開始時のボーン姿勢に戻す
export function rigSet(k, v) { O[k] = v; h.lsSet("rig", O); if (k === "kind" || k === "turn") { if (R) find(); } if (typeof v !== "number") setTimeout(renderRig); }
// 骨の位置と逆バインド行列の控え(元に戻す用)
export function boneSnap(o) {
  const pos = [], inv = [], seen = new Set();
  o.node.traverse((n) => { if (n.isBone) pos.push([n, n.position.clone()]); if (n.isSkinnedMesh && n.skeleton && !seen.has(n.skeleton)) { seen.add(n.skeleton); inv.push([n.skeleton, n.skeleton.boneInverses.map((x) => x.clone())]); } });
  for (const j of Object.values(o.node.userData.dj || {})) pos.push([j, j.position.clone()]);
  return { pos, inv };
}
export function boneLoad(o, s) {
  if (!s) return;
  if (s.pos.every(([b, p]) => b.position.distanceTo(p) < 1e-7)) return;
  releaseDraw(o.node);
  for (const [b, p] of s.pos) { b.position.copy(p); b.updateMatrix(); }
  for (const [sk, m] of s.inv) sk.boneInverses = m.map((x) => x.clone());
  o.node.updateMatrixWorld(true); for (const [sk] of s.inv) sk.update(); h.need();
}
const rigState = () => ({ J: JSON.parse(JSON.stringify(R.J)), edited: R.edited, b: R.editExisting ? boneSnap(R.o) : null });
const editing = () => !!R && !!ov && !prog && R.o === h.selObj() && R.node === R.o.node;
export const rigCan = (dir) => editing() && !!(dir === "undo" ? R.hist : R.redo)?.length;
// 編集中は、シーン全体ではなく、点(骨)の移動を 1 つずつ戻す
export function rigStep(dir) {
  if (!editing()) return false;
  const from = dir === "undo" ? R.hist : R.redo, to = dir === "undo" ? R.redo : R.hist;
  if (!from?.length) return true;
  to.push(rigState()); const s = from.pop(); R.J = s.J; R.edited = s.edited; if (s.b) boneLoad(R.o, s.b); h.need(); return true;
}
// ほかの人物を選んだ後などに残った編集状態を片付ける(残ったままだと、設定のボタンが反応しない)
function dropStale(o) {
  if (!R || (R.o === o && R.node === o.node && ov)) return;
  if (R.editExisting && R.o.node === R.node) restoreBones(R.skinPose);
  if (R.o.node === R.node) back(R);
  R = null; closeOv();
}
export function rigAct(a) { if (a === "reedit") return reeditExisting(); if (a === "apply") return applyEdit(); if (a === "find") return find(); if (a === "cur") return current(); if (a === "close") { if (prog) return; const changed = !!R?.editExisting; if (changed) restoreBones(R.skinPose); back(R); if (changed) h.touch(); R = null; closeOv(); renderRig(); return; } if (a === "stop") { stop("rig"); return; } if (a === "make") return make(false); if (a === "dl") return make(true); if (a === "front" || a === "side" || a === "back") { const o = h.selObj(); if (!o) return; h.fitTo([o]); const q = Math.atan2(o.node.matrixWorld.elements[8], o.node.matrixWorld.elements[10]) * (180 / Math.PI); h.setCam(q + (R?.turn || 0) + { front: 0, side: 90, back: 180 }[a], 2, h.camAngles().dist); } }
// 動かす前の骨の位置と逆バインド行列に戻す
function restoreBones(state) {
  for (const { skeleton, bones } of state || []) { bones.forEach((q, i) => { q.bone.position.copy(q.pos); q.bone.updateMatrix(); skeleton.boneInverses[i].copy(q.inverse); }); }
  R?.o.node.updateMatrixWorld(true); for (const { skeleton } of state || []) skeleton.update(); h.need();
}
// 変更を確定: モデルは作り直さず、動かした骨の位置だけを保存する(服・部品・表情はそのまま)
function applyEdit() {
  if (!R?.editExisting || prog) return; const o = R.o, pos = {};
  for (const { bones } of R.skinPose) for (const q of bones) if (q.bone.name && q.bone.userData?.hb !== "hips" && q.bone.position.distanceTo(q.pos) > 1e-6) pos[q.bone.name] = q.bone.position.toArray();
  const n = Object.keys(pos).length;
  // いったん元の骨に戻して「元に戻す」に控え、動かした位置で体を作り直す(曲がる場所も新しい関節に合わせる)
  if (n) { restoreBones(R.skinPose); h.pushUndo(); o.spec.bonePos = { ...(o.spec.bonePos || {}), ...pos }; h.refill(o); }
  h.touch(); R = null; closeOv(); if (n) h.notify(T("既存ボーンの変更を適用しました"), "info"); renderRig();
}
async function find() {
  const o = h.selObj(); if (!usable(o) || prog) return; prog = { p: 0.3, t: "関節を探しています" }; renderRig();
  try { const raw = o.kind === "doll" ? toT(o) : null, { d, mats } = flatten(o); if (!d.I.length) throw new Error(T("編集できる形がありません")); const r = await run("rigFind", { ...d }, { turn: raw ? 0 : O.turn, kind: O.kind }, mats.map((m) => lookOf(raw ? stdOf(m) : m))); if (!h.alive(o)) return; R = { ...r, o, node: o.node, raw }; h.R3 = { o }; prog = null; rigAct("front"); openOv(); } catch (e) { if (e.message !== "stop") h.notify(`${T("できませんでした")}: ${e.message}`, "error"); } finally { prog = null; renderRig(); }
}
async function make(dl) {
  const o = R?.o; if (!o || prog || !h.alive(o) || (!dl && !(await keepOk(o))) || prog || !h.alive(o)) return; const say = (p, t) => { if (!prog) return; prog.p = p; if (t) prog.t = t; const q = h.box("rigp")?.querySelector(".fxp"); if (q) { q.querySelector("progress").value = prog.p; q.querySelector("span").textContent = T(prog.t); } };
  prog = { p: 0, t: "読んでいます" }; renderRig(); if (ov) ov.style.display = "none";
  try {
    const J = JSON.parse(JSON.stringify(R.J)), mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t); if (R.edited) { J.spine = mix(J.hips, J.neck, 0.26); J.chest = mix(J.hips, J.neck, 0.55); }
    const re = o.kind === "doll", raw = R.raw; let { d, mats } = flatten(o), p0 = 0; if (re) mats = mats.map(stdOf);
    // 絵が細かいかけらに分かれているときは、髪・顔・胴・腕・脚などのまとまりに並べ直してから骨を入れる(2D で見て塗れるように)
    if (d.C?.some((v) => v < 0.996) || scattered(o)) { p0 = 0.4; ({ d, mats } = await inkIn(d, mats, (p, t) => say(p * 0.4, t))); if (!h.alive(o)) return; }
    const ms = mats.map((m) => lookOf(m)), n = o.matp?.npr?.on ? { ...NPR_DEF, ...o.matp.npr } : null, r = await run("rig", { ...d }, { J, turn: R.turn, fingers: O.fingers, hair: O.hair, hairTol: O.hairTol, soft: O.soft, stiff: O.stiff, res: O.res, tpose: O.tpose, cut: O.cut, clean: O.clean, soften: n && (n.blur > 0 || n.ball > 0) ? { size: n.blur, ball: n.ball, top: n.ballTop } : O.npr && !n ? { size: 0.8 } : null }, ms, (p, t) => say(p0 + p * (1 - p0), t));
    say(0.96, "ファイルにしています"); const nm = String(o.name || "model").replace(/\.\w+$/, "").replace(/[\\/:*?"<>|]+/g, "_") || "model", blob = await vrmBlob(r, d, mats, nm, n, ms.map((q) => q.al), re ? 1 : 0);
    if (dl) { h.dlBlob(blob, nm + ".vrm"); h.notify("VRM をダウンロードしました", "info"); if (re) back({ o, raw }); return; }
    if (re) { back({ o, raw }); await h.swapVrm(o, new File([blob], nm.replace(/_rig\d*$/, "") + "_rig.vrm", { type: "model/gltf-binary" })); back({ o, raw: raw && { ...raw, _bp: undefined } }); R = null; closeOv(); h.notify(T("骨を入れ直しました"), "info"); return; }
    await h.placeVrm(new File([blob], nm + "_rig.vrm", { type: "model/gltf-binary" })); if (O.hide) h.hideObj(o); R = null; closeOv(); h.notify(T("人物化しました。「ポーズ」「人物」の欄が使えます") + (r.cut ? " / " + T("くっついて伸びた面 {0} 枚を切り離しました", r.cut) : ""), "info");
  } catch (e) { if (e.message !== "stop") { console.warn("[CCA 3D] rig", e); h.notify(`${T("できませんでした")}: ${e.message}`, "error"); } } finally { prog = null; renderRig(); }
}

// ---------------------------------------------------------------- VRM(1.0)のファイルにする
const pngOf = async (tx) => { const im = tx?.image; if (!im) return null; const w = im.width || im.naturalWidth, hh = im.height || im.naturalHeight, c = document.createElement("canvas"); c.width = w; c.height = hh; const x = c.getContext("2d"); if (tx.flipY) { x.translate(0, hh); x.scale(1, -1); } x.drawImage(im, 0, 0, w, hh); return new Uint8Array(await (await new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("png"))), "image/png"))).arrayBuffer()); };
export async function vrmBlob(r, d, mats, name, n, al = [], size = 0) {
  const parts = [], bv = [], ac = []; let off = 0; const add = (t, target) => { const u = new Uint8Array(t.buffer, t.byteOffset, t.byteLength), pad = (4 - (u.length % 4)) % 4; bv.push({ buffer: 0, byteOffset: off, byteLength: u.length, ...(target ? { target } : {}) }); parts.push(u); if (pad) parts.push(new Uint8Array(pad)); off += u.length + pad; return bv.length - 1; }, acc = (t, type, comp, target, ext) => { const k = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[type]; ac.push({ bufferView: add(t, target), componentType: comp, count: t.length / k, type, ...ext }); return ac.length - 1; };
  // 身長に合わせて、足もとを原点に置く
  const k = size || Math.max(0.05, O.cm / 100) / r.H, hp = r.bones[0].pos, fit = (p) => [(p[0] - hp[0]) * k, (p[1] - r.y0) * k, (p[2] - hp[2]) * k], P = new Float32Array(r.P.length); for (let i = 0; i < P.length; i += 3) P.set(fit([r.P[i], r.P[i + 1], r.P[i + 2]]), i); const B = r.bones.map((b) => ({ ...b, pos: fit(b.pos) }));
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < P.length; i++) { const c = i % 3; if (P[i] < mn[c]) mn[c] = P[i]; if (P[i] > mx[c]) mx[c] = P[i]; }
  const at = { POSITION: acc(P, "VEC3", 5126, 34962, { min: mn, max: mx }), NORMAL: acc(r.N, "VEC3", 5126, 34962), JOINTS_0: acc(r.JI, "VEC4", 5121, 34962), WEIGHTS_0: acc(r.WT, "VEC4", 5126, 34962) }; if (d.UV) at.TEXCOORD_0 = acc(r.UV || d.UV, "VEC2", 5126, 34962);
  const seen = [], images = [], textures = [], materials = [], prims = [], M = r.M || new Uint16Array(r.I.length / 3), lin = (c) => { const q = new h.THREE.Color(c); return [q.r, q.g, q.b]; }, q = n || NPR_DEF, sh = lin("#ffffff").map((v, i) => v + (lin(q.shade)[i] - v) * (q.shadeA / 100));
  for (const [i, m] of mats.entries()) {
    const I = []; for (let f = 0; f < M.length; f++) if (M[f] === i) I.push(r.I[f * 3], r.I[f * 3 + 1], r.I[f * 3 + 2]); if (!I.length) continue; let ti = null; if (m.map?.image && d.UV) { let x = seen.find((q) => q.im === m.map.image && q.flip === m.map.flipY); if (!x) { const px = await pngOf(m.map); x = seen.find((q) => q.px.length === px.length && q.px.every((v, k) => v === px[k])); const i = x ? x.i : images.length; if (!x) { images.push({ bufferView: add(px), mimeType: "image/png" }); textures.push({ source: i }); } x = { im: m.map.image, flip: m.map.flipY, px, i }; seen.push(x); } ti = { index: x.i }; } const c = m.color ? [m.color.r, m.color.g, m.color.b] : [1, 1, 1];
    materials.push({ name: m.name || `Body_${i}`, pbrMetallicRoughness: { baseColorFactor: [...c, al[i] ? m.opacity : 1], metallicFactor: 0, roughnessFactor: 0.9, ...(ti ? { baseColorTexture: ti } : {}) }, doubleSided: m.side === h.THREE.DoubleSide, alphaMode: ["OPAQUE", "MASK", "BLEND"][al[i] || 0], ...(al[i] === 1 ? { alphaCutoff: m.alphaTest } : {}), extensions: { VRMC_materials_mtoon: { specVersion: "1.0", transparentWithZWrite: al[i] === 2 && m.depthWrite !== false, renderQueueOffsetNumber: 0, shadeColorFactor: sh.map((v, j) => v * c[j]), ...(ti ? { shadeMultiplyTexture: ti } : {}), shadingShiftFactor: 1 - q.pos / 50, shadingToonyFactor: Math.max(0, Math.min(1, 1 - q.soft / 100)), giEqualizationFactor: 0.9, outlineWidthMode: q.line && q.lineU === "mm" ? "worldCoordinates" : q.line ? "screenCoordinates" : "none", outlineWidthFactor: q.line ? (q.lineU === "mm" ? q.lineW / 1000 : q.lineW / 500) : 0, outlineColorFactor: q.lineC === "tex" ? [0.16, 0.12, 0.14] : lin(q.lineCol), outlineLightingMixFactor: q.lineC === "tex" ? 1 : 0 } } });
    prims.push({ attributes: at, indices: acc(Uint32Array.from(I), "SCALAR", 5125, 34963), material: materials.length - 1 });
  }
  const ibm = new Float32Array(B.length * 16); B.forEach((b, i) => { ibm.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -b.pos[0], -b.pos[1], -b.pos[2], 1], i * 16); });
  // 節: 0 = 体の形、1 = 根元、2〜 = 骨
  const nodes = [{ name: "Body", mesh: 0, skin: 0 }, { name: "Root", children: [2] }]; B.forEach((b, i) => { const p = b.p >= 0 ? B[b.p].pos : [0, 0, 0], ch = B.map((x, j) => (x.p === i ? j + 2 : -1)).filter((x) => x > 0); nodes.push({ name: b.n[0].toUpperCase() + b.n.slice(1), translation: b.pos.map((v, c) => v - p[c]), ...(ch.length ? { children: ch } : {}) }); });
  // 顔の場所(頭の骨から見た位置)。OpenPose の顔の点などを、実際の目・鼻・あごに合わせるために入れておく
  const hp1 = B.find((b) => b.n === "head")?.pos, face = r.faceRel || (r.face && hp1 ? Object.fromEntries(Object.entries(r.face).map(([n, p]) => [n, fit(p).map((v, i) => v - hp1[i])])) : null);
  const js = { ...(face ? { extras: { ccaFace: face } } : {}), asset: { version: "2.0", generator: "CCA Generator" }, scene: 0, scenes: [{ nodes: [0, 1] }], nodes, meshes: [{ name: "Body", primitives: prims }], skins: [{ joints: B.map((_, i) => i + 2), skeleton: 2, inverseBindMatrices: acc(ibm, "MAT4", 5126) }], materials, ...(images.length ? { images, textures } : {}), accessors: ac, bufferViews: bv, buffers: [{ byteLength: off }], extensionsUsed: ["VRMC_vrm", "VRMC_materials_mtoon"], extensions: { VRMC_vrm: { specVersion: "1.0", meta: { name, version: "1", authors: ["-"], licenseUrl: "https://vrm.dev/licenses/1.0/", avatarPermission: "onlyAuthor", commercialUsage: "personalNonProfit", creditNotation: "required", modification: "prohibited", allowRedistribution: false, allowExcessivelyViolentUsage: false, allowExcessivelySexualUsage: false, allowPoliticalOrReligiousUsage: false, allowAntisocialOrHateUsage: false }, humanoid: { humanBones: Object.fromEntries(B.flatMap((b, i) => (b.n.startsWith("x_") ? [] : [[b.n, { node: i + 2 }]]))) } } } };
  let t = new TextEncoder().encode(JSON.stringify(js)); const pad = (4 - (t.length % 4)) % 4; if (pad) { const u = new Uint8Array(t.length + pad).fill(32); u.set(t); t = u; } const hd = new DataView(new ArrayBuffer(20)); hd.setUint32(0, 0x46546c67, true); hd.setUint32(4, 2, true); hd.setUint32(8, 28 + t.length + off, true); hd.setUint32(12, t.length, true); hd.setUint32(16, 0x4e4f534a, true); const h2 = new DataView(new ArrayBuffer(8)); h2.setUint32(0, off, true); h2.setUint32(4, 0x004e4942, true); return new Blob([hd, t, h2, ...parts], { type: "model/gltf-binary" });
}

// ---------------------------------------------------------------- 欄
const NOTE = { down: "腕が体に近いので、肩・ひじ・手首の位置を確かめてください。腕と体がくっついた 3D では、T ポーズか A ポーズの絵で 3D を作り直すときれいに入ります。", crotch: "スカートなどで脚の付け根が見えないので、割合で置きました。", neck: "首が見つからないので、割合で置きました。", arm: "手が見つからないので、割合で置きました。", fail: "人の形を見つけられなかったので、割合で置きました。点を動かして合わせてください。" };
export function renderRig() {
  const box = h?.box("rigp"); if (!box) return; const { esc, rg, ck, fl, sel } = h, o = h.selObj(); if (!usable(o)) { h.setBox(box, `<div class="note">${esc(T(o ? "この人物は、作者が入れた骨と部品でできているので、ここでは入れ直せません。" : "人の形をした 3D(TRELLIS.2 で作った物など)を選ぶと、骨を入れて、ポーズを付けられる人物にできます。"))}</div>`); return; }
  const on = R && R.o === o; h.setBox(box, `<div class="note">${esc(T(o.kind === "doll" ? "リグの再設定: 今の骨の位置を点で出します。点を動かして「骨を入れ直す」を押すと、ポーズや設定はそのままで、骨だけを入れ直します。" : "T ポーズ・A ポーズで立っている、人の形の 3D に使えます。"))}</div>
    ${fl(T("関節の置き方"), sel("rg.kind", [["auto", T("形から見つける(おすすめ)")], ["adult", T("ひな形: 等身大")], ["chibi", T("ひな形: ちび")]], O.kind))}
    <div class="row">${o.kind === "doll" && !on ? `<button data-c="rg" data-rg="cur" class="pri"${prog ? " disabled" : ""}>🦴 ${esc(T("リグの再設定"))}</button><button data-c="rg" data-rg="reedit"${prog ? " disabled" : ""}>✥ ${esc(T("既存リグを再編集"))}</button>` : ""}${R?.editExisting ? "" : `<button data-c="rg" data-rg="find" class="${on || o.kind === "doll" ? "" : "pri"}"${prog ? " disabled" : ""}>🦴 ${esc(T(on || o.kind === "doll" ? "関節を見つけ直す" : "1. 関節を見つける"))}</button>${on ? `<button data-c="rg" data-rg="close">${esc(T("やめる"))}</button>` : ""}`}</div>
    ${on ? `<div class="note">${esc(T(R.editExisting ? "既存の骨を直接ドラッグして位置を調整します。メッシュ・ウェイト・テクスチャは作り直しません。" : "画面の点をドラッグして、関節の位置を合わせます。横からも見て、体の中に入るように直します."))}</div>${R.note.filter((x) => NOTE[x]).map((x) => `<div class="note">⚠ ${esc(T(NOTE[x]))}</div>`).join("")}
    <div class="row"><button data-c="rg" data-rg="front">${esc(T("正面"))}</button><button data-c="rg" data-rg="side">${esc(T("横"))}</button><button data-c="rg" data-rg="back">${esc(T("後ろ"))}</button></div>${ck("rg.mirror", T("左右対称に動かす"), O.mirror)}` : ""}
    <details class="pjd"${O._d ? " open" : ""}><summary>${esc(T("細かい設定"))}</summary>
    ${fl(T("3D の正面の向き"), sel("rg.turn", [["auto", T("自動で当てる")], ["0", "+Z"], ["90", "+X"], ["180", "-Z"], ["270", "-X"]], String(O.turn)))}${rg("rg.cm", T("身長(cm)"), 20, 300, 1, O.cm)}
    ${ck("rg.fingers", T("指にも骨を入れる(指が分かれている手だけ)"), O.fingers)}${ck("rg.hair", T("長い髪を頭に付ける(色で見分けます)"), O.hair)}${O.hair ? rg("rg.hairTol", T("髪とみなす色の広さ"), 0, 100, 5, O.hairTol) : ""}
    ${rg("rg.soft", T("曲がる所のなめらかさ(%)"), 10, 400, 10, O.soft)}${rg("rg.stiff", T("骨への付き方の強さ(%)"), 10, 400, 10, O.stiff)}${rg("rg.res", T("計算の細かさ"), 80, 320, 10, O.res, T("大きいほど指や服の境目が正確になり、時間がかかります"))}
    ${ck("rg.tpose", T("T ポーズに直す"), O.tpose, T("人物のポーズは T ポーズを元に付けるので、ふつうは入れておきます"))}${ck("rg.cut", T("腕と体などがくっついて伸びた面を切り離す"), O.cut)}${ck("rg.clean", T("離れた小さなかけらを消す"), O.clean)}${ck("rg.npr", T("陰影のでこぼこをならす"), O.npr)}${ck("rg.hide", T("終わったら元の 3D を隠す"), O.hide)}</details>
    ${on || prog ? `<div class="row">${prog ? `<button data-c="rg" data-rg="stop">${esc(T("中止"))}</button>` : R.editExisting ? `<button data-c="rg" data-rg="apply" class="pri">✓ ${esc(T("変更を確定"))}</button><button data-c="rg" data-rg="close">${esc(T("キャンセル"))}</button>` : `<button data-c="rg" data-rg="make" class="pri" title="${esc(T("骨と重みを計算して、VRM の人物としてシーンに置きます(input/3d に保存されます)"))}">🧍 ${esc(T(o.kind === "doll" ? "骨を入れ直す" : "2. 人物化(骨を入れる)"))}</button><button data-c="rg" data-rg="dl">⬇ ${esc(T("VRM をダウンロード"))}</button>`}</div>` : ""}
    ${prog ? `<div class="fxp"><progress max="1" value="${prog.p}"></progress><span>${esc(T(prog.t || ""))}</span></div>` : ""}`);
  const dt = box.querySelector(".pjd"); if (dt && !dt.__b) { dt.__b = 1; dt.addEventListener("toggle", () => { O._d = dt.open; h.lsSet("rig", O); }); }
}
export const CSS_RIG = `#cca-3d .rigov{position:absolute;inset:0;pointer-events:none;z-index:4;overflow:hidden}#cca-3d .rigov svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}#cca-3d .rigov line{stroke-width:2;opacity:.75}#cca-3d .rigov i{position:absolute;left:-9px;top:-9px;width:18px;height:18px;border-radius:50%;background:var(--c);border:2px solid #fff;box-shadow:0 0 0 1px #0008,0 2px 6px #0008;pointer-events:auto;cursor:grab;touch-action:none}#cca-3d .rigov i::before{content:"";position:absolute;inset:-10px;border-radius:50%}#cca-3d .rigov i b{position:absolute;left:22px;top:-2px;font:600 11px/1.4 system-ui,sans-serif;color:#fff;background:#0b0f15cc;border-radius:4px;padding:1px 6px;white-space:nowrap;opacity:0;pointer-events:none;transition:opacity .1s}#cca-3d .rigov i:hover b,#cca-3d .rigov i.on b{opacity:1}#cca-3d .rigov i.on{cursor:grabbing;transform-origin:center;box-shadow:0 0 0 4px #fff6}`;

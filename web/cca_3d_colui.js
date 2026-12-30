// CCA Generator Studio - 3D 編集の「衝突する範囲」の設定ウィンドウ
// SPDX-License-Identifier: GPL-3.0-or-later
//  spec.hitR: { m: { 番号: { r, o: 元の位置からのずれ, h } }, a: [{ id, b: 部位の骨, r, o: 骨から見た位置, h }] }
import { T } from "./cca_i18n.js";
import * as D from "./cca_3d_doll.js";
import { liveGroups, still, testBar, testing } from "./cca_3d_swayui.js";
let X = null, box = null, grp = null, act = null, hitS = ""; // X: cca_3d_swayui.js の initSway と同じ物
const S = () => (X.st.colw ||= { open: false, sel: "", reg: "all", b: "head", mir: true });
const r4 = (x) => +x.toFixed(4);
const doll = () => { const o = X.selObj(); return o?.kind === "doll" && o.node.userData.vm?.C ? o : null; };
const vm = (o) => o.node.userData.vm;
const REG = [["all", "全部"], ["head", "頭・首"], ["body", "胴"], ["arm", "腕・手"], ["leg", "脚・足"]];
const regOf = (hb) => /head|neck/i.test(hb) ? "head" : /shoulder|arm|hand/i.test(hb) ? "arm" : /leg|foot|toe/i.test(hb) ? "leg" : "body";
const humKey = (n) => { for (let p = n; p; p = p.parent) if (p.userData?.hb && D.HUM_BONES.some(([k]) => k === p.userData.hb)) return p.userData.hb; return "hips"; };
const lab = (k) => T(D.HUM_BONES.find(([q]) => q === k)?.[1] || k);
// 画面と一覧に出す範囲: モデルにもともとある物と、足した物
function items(o) {
  const M = vm(o), L = [], cnt = {}, nm = (hb) => { cnt[hb] = (cnt[hb] || 0) + 1; return `${lab(hb)} ${cnt[hb]}`; };
  D.colList(M).forEach(({ c, s0 }, i) => { if (c.ccaGone) return; const e = o.spec.hitR?.m?.[i] || {}, hb = humKey(D.colBone(c)); L.push({ id: "m:" + i, hb, nm: nm(hb), c, r: e.r ?? s0.radius, r0: s0.radius, s0, o: e.o || [0, 0, 0], t: s0.tail ? e.t || [0, 0, 0] : null, x: e.x, h: !!e.h, own: false }); });
  for (const a of o.spec.hitR?.a || []) L.push({ id: "a:" + a.id, hb: a.b, nm: nm(a.b), c: (M.clA || []).find((n) => n.name === "ccacol_" + a.id), r: a.r, r0: a.r, o: a.o, t: a.t || null, x: a.x, h: !!a.h, own: true });
  return L;
}
const shown = (o) => items(o).filter((q) => S().reg === "all" || regOf(q.hb) === S().reg);
const rec = (o, id) => { const c = (o.spec.hitR ||= {}), k = id.slice(2); return id[0] === "a" ? (c.a || []).find((a) => a.id === k) : ((c.m ||= {})[k] ||= {}); };

export function initCol(x) {
  X = x; box = document.createElement("div"); box.dataset.c = "colwin"; X.ui.append(box);
  X.ui.addEventListener("click", (e) => { const t = e.target.closest("[data-cw]"); if (t) click(t.dataset.cw, t.dataset.v); });
  X.vp.addEventListener("pointerdown", (e) => { if (down(e)) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
}
export const colOpenBtn = () => `<div class="row" style="margin-top:6px"><button data-cw="open" class="${S().open ? "on" : ""}" title="${X.esc(T("髪や服が体に当たる範囲を、画面で見ながら調整する小さなウィンドウを開きます"))}">${X.esc(T("衝突する範囲を調整"))}</button></div>`;

export function renderCol() {
  if (!box) return; const s = S(), sec0 = box.firstElementChild, top = sec0?.scrollTop || 0, ls = box.querySelector(".lylist")?.scrollTop || 0;
  if (!s.open) { if (sec0) { box.innerHTML = ""; X.need(); } return; }
  const { esc, rg, ck, sel, fl } = X, o = doll(), B = (a, l, v = "", on = false, tip = "") => `<button data-cw="${a}" data-v="${esc(v)}"${on ? ' class="on"' : ""}${tip ? ` title="${esc(T(tip))}"` : ""}>${esc(T(l))}</button>`, H = (t) => `<h5>${esc(T(t))}</h5>`, N = (t) => `<div class="note">${esc(T(t))}</div>`, R = (k, l, a, b, z, v, tip) => rg("cl." + k, esc(T(l)), a, b, z, v, tip ? T(tip) : "");
  let h = "";
  if (!o) h = N("人物を選ぶと、ここで調整できます");
  else {
    const M = vm(o), A = items(o), L = shown(o), hum = D.HUM_BONES.filter(([k]) => D.humBone(M, k)).map(([k, l]) => [k, T(l)]); if (!A.some((q) => q.id === s.sel)) s.sel = ""; const q = A.find((k) => k.id === s.sel);
    h += N("髪や服が、この球やカプセルの中に入らないように動きます。画面の点を押すと選べて、ドラッグすると動かせます。「●」は、今どこかが当たっている印です")
      + `<div class="tabs">${REG.map(([k, l]) => B("reg", l, k, s.reg === k)).join("")}</div>`;
    h += L.length ? `<div class="lylist">${L.map((k) => `<div class="ly${k.id === s.sel ? " sel on" : ""}${k.h ? " hid" : ""}"><span data-hit="${esc(k.id)}" style="display:inline-block;width:14px"></span><span class="ln" role="button" tabindex="0" style="flex:1;cursor:pointer" data-cw="sel" data-v="${esc(k.id)}">${esc(k.nm)}</span>${k.own ? `<span class="sub">${esc(T("足した範囲"))}</span>` : ""}<button data-cw="hide" data-v="${esc(k.id)}" title="${esc(T("当たるようにする・当たらないようにする"))}">${k.h ? "🚫" : "👁"}</button>${k.own ? `<button data-cw="del" data-v="${esc(k.id)}" title="${esc(T("この範囲を消します"))}">✕</button>` : ""}</div>`).join("")}</div>` : N("この部位には、まだ範囲がありません");
    h += `<div class="row">${fl(esc(T("部位")), sel("cl.nb", hum, s.b))}${B("add", "＋ 球を足す", "", false, "選んだ部位に、当たる球を足します")}${B("addc", "＋ カプセルを足す", "", false, "選んだ部位に、細長い範囲(両端が丸い棒)を足します")}</div>`;
    if (q) {
      const armC = !q.own && /Arm|Hand|Shoulder/.test(q.hb || ""), G = [...liveGroups(o).filter((k) => !armC || k !== "strand").map((k) => [k, T(D.sprLabel(k))]), ...(o.spec.bn || []).filter((c) => c.p?.length > 1 && (!armC || c.arm)).map((c) => ["bn:" + c.id, c.nm])], t = q.t;
      h += `<h5>${esc(q.nm)}</h5>` + ck("cl.mir", esc(T("左右の同じ所も一緒に変える")), !!s.mir) + (q.own ? fl(esc(T("部位")), sel("cl.b", hum, q.hb)) : "") + R("r", "太さ(半径)", 0.005, 0.5, 0.001, r4(q.r), "球やカプセルの半径です(メートル)") + R("o0", "左右の位置", -0.4, 0.4, 0.002, r4(q.o[0])) + R("o1", "上下の位置", -0.4, 0.4, 0.002, r4(q.o[1])) + R("o2", "前後の位置", -0.4, 0.4, 0.002, r4(q.o[2]))
        + (t ? H("カプセルのもう一方の端") + R("t0", "左右の位置", -0.6, 0.6, 0.002, r4(t[0])) + R("t1", "上下の位置", -0.6, 0.6, 0.002, r4(t[1])) + R("t2", "前後の位置", -0.6, 0.6, 0.002, r4(t[2])) : "")
        + (G.length ? H("当てる相手") + `<div class="row" style="flex-wrap:wrap">${G.map(([k, l]) => ck("cl.x." + k, esc(l), !(q.x || []).includes(k))).join("")}</div>` : "")
        + (q.own ? "" : `<div class="row" style="margin-top:6px">${B("reset", "この範囲を元に戻す", q.id)}</div>`);
    }
    if (o.spec.hitR) h += `<div class="row" style="margin-top:6px">${B("resetall", "全部を元に戻す")}</div>`;
  }
  h = `<section class="fwpart" data-fwk="col"><h4><span>${esc(T("衝突する範囲"))}</span><button data-cw="close" title="${esc(T("閉じる"))}">✕</button></h4><div class="dpadj">${h}${o ? testBar() : ""}</div></section>`;
  if (box._h !== h || !sec0) { box.innerHTML = box._h = h; hitS = ""; X.fwPlace(); const n = box.firstElementChild; n.scrollTop = top; const l = box.querySelector(".lylist"); if (l) l.scrollTop = ls; }
  X.need();
}

// 左右の反対側の同じ範囲(無ければ null)
const flipHb = (k) => (/^left/.test(k) ? k.replace(/^left/, "right") : /^right/.test(k) ? k.replace(/^right/, "left") : k);
function twin(o, q) { const A = items(o).filter((k) => k.id !== q.id && k.hb === flipHb(q.hb) && !!k.c?.shape?.tail === !!q.c?.shape?.tail && k.own === q.own); if (!A.length) return null; const p = base(q), s1 = flipHb(q.hb) === q.hb; const d = (k) => { const b = base(k); return Math.hypot(b[0] + p[0], b[1] - p[1], b[2] - p[2]) + Math.abs(k.r0 - q.r0); }; const b = A.sort((a, c) => d(a) - d(c))[0]; return d(b) < (s1 ? 0.02 : 0.04) ? b : null; }
const base = (q) => (q.own ? q.o : [q.s0.offset.x, q.s0.offset.y, q.s0.offset.z]);
export function colSet(k, v) {
  const s = S(), o = doll(); if (k === "nb") { s.b = v; return; } if (k === "mir") { s.mir = !!v; return; } if (!o || !s.sel) return; still(); X.gesture(); const q = items(o).find((a) => a.id === s.sel), e = rec(o, s.sel); if (!e || !q) return;
  const L = [[e, 1, q]]; if (s.mir && k !== "b") { const w = twin(o, q); if (w) L.push([rec(o, w.id), -1, w]); }
  if (k === "b") { e.b = v; X.refillSoon(o, false); setTimeout(renderCol, 60); return; }
  for (const [e1, sg, w] of L) {
    if (k === "r") e1.r = +v; else if (/^o[0-2]$/.test(k)) { e1.o = [...(e1.o || [0, 0, 0])]; e1.o[+k[1]] = k === "o0" ? +v * sg : +v; } else if (/^t[0-2]$/.test(k)) { e1.t = [...(e1.t || (w.own ? w.t : [0, 0, 0]))]; e1.t[+k[1]] = k === "t0" ? +v * sg : +v; }
    else if (k.startsWith("x.")) { const g = k.slice(2), x = (e1.x || []).filter((a) => a !== g); if (!v) x.push(g); if (x.length) e1.x = x; else delete e1.x; }
  }
  X.refillSoon(o, false);
}
const tidy = (o) => { const c = o.spec.hitR; if (!c) return; for (const [k, e] of Object.entries(c.m || {})) if (!Object.keys(e).length) delete c.m[k]; if (c.m && !Object.keys(c.m).length) delete c.m; if (c.a && !c.a.length) delete c.a; if (!Object.keys(c).length) delete o.spec.hitR; };
function click(a, v) {
  const s = S(), o = doll();
  if (a === "open") { s.open = !s.open; X.attachGizmo(); X.renderPerson(); return; }
  if (a === "close") { s.open = false; X.attachGizmo(); X.renderPerson(); return; }
  if (!o) return; if (a === "reg") { s.reg = v; renderCol(); return; } if (a === "sel") { s.sel = s.sel === v ? "" : v; renderCol(); return; }
  still(); X.pushUndo();
  if (a === "hide") { const e = rec(o, v); if (e.h) delete e.h; else e.h = 1; }
  else if (a === "del") { o.spec.hitR.a = o.spec.hitR.a.filter((q) => "a:" + q.id !== v); if (s.sel === v) s.sel = ""; }
  else if (a === "reset") delete o.spec.hitR?.m?.[v.slice(2)];
  else if (a === "resetall") { delete o.spec.hitR; s.sel = ""; }
  else if (a === "add" || a === "addc") { const L = ((o.spec.hitR ||= {}).a ||= []); let id; do id = Math.random().toString(36).slice(2, 8); while (L.some((q) => q.id === id)); L.push({ id, b: s.b, r: 0.06, o: [0, 0, 0], ...(a === "addc" ? { t: /Arm|Hand/.test(s.b) ? [/^left/.test(s.b) ? 0.2 : -0.2, 0, 0] : [0, /Leg|hips/.test(s.b) ? -0.25 : 0.15, 0] } : {}) }); s.sel = "a:" + id; if (s.reg !== "all") s.reg = regOf(s.b); }
  tidy(o); X.refill(o); X.renderPerson(); X.touch();
}

// ---- 画面の球
const center = (q, t = false) => { const s = q.c?.shape; if (!s) return null; const v = (t ? s.tail : s.offset).clone().applyMatrix4(q.c.matrixWorld); if (act?.moved && act.id === q.id) v.add(act.dw); return v; };
export function drawCol() {
  if (!X) return; const s = S(), g = X.g(), o = s.open ? doll() : null; if (!o || o.hidden || X.st.edit) { if (grp) grp.visible = false; return; }
  const TH = X.THREE();
  if (!grp || grp.parent !== g.scene) { const m = () => ({ depthTest: false, transparent: true }); grp = new TH.Group(); grp.userData.helper = "col"; grp.add(new TH.LineSegments(new TH.BufferGeometry(), new TH.LineBasicMaterial({ ...m(), opacity: 0.55 })), new TH.LineSegments(new TH.BufferGeometry(), new TH.LineBasicMaterial(m())), new TH.Points(new TH.BufferGeometry(), new TH.PointsMaterial({ ...m(), size: 7, sizeAttenuation: false })), new TH.Points(new TH.BufferGeometry(), new TH.PointsMaterial({ ...m(), size: 11, sizeAttenuation: false }))); for (const c of grp.children) { c.frustumCulled = false; c.renderOrder = 999; } g.scene.add(grp); }
  const V = [[], [], [], []], N = 28, ball = (A, c, r) => { for (let ax = 0; ax < 3; ax++) for (let i = 0; i < N; i++) for (const j of [i, i + 1]) { const t = (j / N) * Math.PI * 2, u = Math.cos(t) * r, w = Math.sin(t) * r; A.push(c.x + (ax === 0 ? 0 : u), c.y + (ax === 0 ? u : ax === 1 ? 0 : w), c.z + (ax === 2 ? 0 : w)); } };
  o.node.updateMatrixWorld(true);
  for (const q of shown(o)) {
    if (q.h && q.id !== s.sel) continue; const c = center(q), on = q.id === s.sel; if (!c) continue; ball(V[on ? 1 : 0], c, q.r); V[on ? 3 : 2].push(c.x, c.y, c.z);
    if (q.c.shape.tail) { const t = center(q, true), A = V[on ? 1 : 0]; ball(A, t, q.r); for (const [x, y, z] of [[q.r, 0, 0], [-q.r, 0, 0], [0, 0, q.r], [0, 0, -q.r]]) A.push(c.x + x, c.y + y, c.z + z, t.x + x, t.y + y, t.z + z); }
  }
  // 当たっている範囲に「●」を付ける: 揺れる骨の先が、範囲の表面まで届いているか
  { const M = vm(o), J = M.spMgr ? [...M.spMgr.joints] : [], hit = new Set(); for (const q of shown(o)) { if (q.h) continue; const a = center(q), b = q.c?.shape?.tail ? center(q, true) : null; if (!a) continue; const d = b ? b.clone().sub(a) : null, l2 = d ? d.lengthSq() || 1e-9 : 0; for (const j of J) { const p = j._currentTail; if (!p || !(j.colliderGroups || []).some((g) => g.colliders.includes(q.c))) continue; let x = p.x - a.x, y = p.y - a.y, z = p.z - a.z; if (d) { const u = Math.min(1, Math.max(0, (x * d.x + y * d.y + z * d.z) / l2)); x -= d.x * u; y -= d.y * u; z -= d.z * u; } if (Math.hypot(x, y, z) < q.r + (j.settings.hitRadius || 0) + 0.0015) { hit.add(q.id); break; } } }
    const sg = [...hit].join(); if (sg !== hitS) { hitS = sg; for (const e of box.querySelectorAll("[data-hit]")) e.textContent = hit.has(e.dataset.hit) ? "●" : ""; } }
  grp.visible = V.some((a) => a.length); grp.children.forEach((c, i) => { c.visible = V[i].length > 0; if (c.visible) { c.geometry.dispose(); c.geometry = new TH.BufferGeometry().setAttribute("position", new TH.Float32BufferAttribute(V[i], 3)); } c.material.color.copy(i % 2 ? g.col.sel : g.col.joint); });
}
function down(e) {
  const s = S(); if (!s.open || e.button !== 0 || e.altKey || e.target !== X.cv || X.st.edit || act || testing() || (X.st.sway?.open && X.st.sway.paint)) return false; const o = doll(); if (!o || o.hidden) return false;
  const g = X.g(), r = X.cv.getBoundingClientRect(), lim = e.pointerType === "touch" ? 20 : 11; let b = null, bd = lim; for (const q of shown(o)) { const c = center(q); if (!c || (q.h && q.id !== s.sel)) continue; const n = c.clone().project(g.cam); if (n.z > 1) continue; const d = Math.hypot(r.left + (n.x * 0.5 + 0.5) * r.width - e.clientX, r.top + (0.5 - n.y * 0.5) * r.height - e.clientY); if (d < bd) { bd = d; b = [q, c]; } } if (!b) return false;
  s.sel = b[0].id; act = { id: b[0].id, c: b[0].c, p0: b[1], x: e.clientX, y: e.clientY, dw: b[1].clone().set(0, 0, 0), moved: false }; renderCol();
  const mv = (q) => { if (q.pointerId !== e.pointerId) return; if (!act.moved && Math.hypot(q.clientX - act.x, q.clientY - act.y) < 4) return; act.moved = true; const n = act.p0.clone().project(g.cam); n.x += ((q.clientX - act.x) / r.width) * 2; n.y -= ((q.clientY - act.y) / r.height) * 2; act.dw.copy(n.unproject(g.cam)).sub(act.p0); X.need(); };
  const up = (q) => { if (q.pointerId !== e.pointerId) return; removeEventListener("pointermove", mv, true); removeEventListener("pointerup", up, true); removeEventListener("pointercancel", up, true); const a = act; act = null; if (!a.moved) { X.need(); return; } still(); X.pushUndo(); const TH = X.THREE(), d = a.dw.clone().applyMatrix3(new TH.Matrix3().setFromMatrix4(a.c.matrixWorld.clone().invert())), k = rec(o, a.id), w = k.o || [0, 0, 0]; k.o = [r4(w[0] + d.x), r4(w[1] + d.y), r4(w[2] + d.z)]; if (a.id[0] === "a" && k.t) k.t = [r4(k.t[0] + d.x), r4(k.t[1] + d.y), r4(k.t[2] + d.z)]; X.refill(o); X.renderPerson(); X.touch(); };
  addEventListener("pointermove", mv, true); addEventListener("pointerup", up, true); addEventListener("pointercancel", up, true); return true;
}

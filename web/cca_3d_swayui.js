// CCA Generator Studio - 3D 編集の「揺れるボーンと重さ」の設定ウィンドウ
// SPDX-License-Identifier: GPL-3.0-or-later
import { T } from "./cca_i18n.js";
import * as D from "./cca_3d_doll.js";
let X = null; // 3D 編集からもらう物 { st, g(), THREE(), ui, vp, cv, rg, ck, sel, fl, esc, selObj, pushUndo, gesture, refill, refillSoon, renderPerson, touch, need, fwPlace, notify }
let box = null, cur = null, lab = null, grp = null, cloud = null, tri = null, wc = null, act = null, test = null;
const S = () => (X.st.sway ||= { open: false, sel: [], grp: "", bone: "", paint: false, br: { r: 40, s: 0.5, m: "add", mir: false }, add: { pk: "", at: "", cols: 8, n: 3 }, tst: { sp: 1, w: 0.7 }, tab: "sway", ch: [], ji: -1, op: [], put: false });
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), r4 = (x) => +x.toFixed(4);
const doll = () => { const o = X.selObj(); return o?.kind === "doll" && o.node.userData.vm?.C ? o : null; };
const vm = (o) => o.node.userData.vm;
const cols = (o) => (o.spec.bn || []).filter((c) => c.p?.length > 1);
const picked = (o) => cols(o).filter((c) => S().sel.includes(c.id));
const skins = (M) => (M.C.meshes || []).map((m, i) => [m, i]).filter(([m]) => m.isSkinnedMesh && m.skeleton && m.geometry.attributes.skinIndex && m.geometry.attributes.skinWeight);
const seen = (m) => { for (let p = m; p; p = p.parent) if (!p.visible) return false; return true; };
const flipLR = (s) => /^left/.test(s) ? s.replace(/^left/, "right") : /^right/.test(s) ? s.replace(/^right/, "left") : /(^|_)L(_|$)/.test(s) ? s.replace(/(^|_)L(?=_|$)/, "$1R") : /(^|_)R(_|$)/.test(s) ? s.replace(/(^|_)R(?=_|$)/, "$1L") : s;

export function initSway(x) {
  X = x; box = document.createElement("div"); box.dataset.c = "swaywin"; X.ui.append(box);
  cur = document.createElement("div"); cur.style.cssText = "position:fixed;z-index:29;border:1.5px solid #fff;outline:1px solid rgba(0,0,0,.6);border-radius:50%;pointer-events:none;display:none;box-sizing:border-box"; X.ui.append(cur);
  lab = document.createElement("div"); lab.style.cssText = "position:fixed;inset:0;z-index:28;pointer-events:none;overflow:hidden"; X.ui.append(lab);
  X.ui.addEventListener("click", (e) => { const t = e.target.closest("[data-sw]"); if (t) click(t.dataset.sw, t.dataset.v, e); });
  X.vp.addEventListener("pointerdown", (e) => { if (down(e)) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
  X.vp.addEventListener("pointermove", (e) => ring(e.target === X.cv ? e : null), true);
  X.vp.addEventListener("pointerleave", () => ring(null));
}
export const swayOpenBtn = () => `<div class="row" ><button data-sw="open" class="${S().open ? "on" : ""}" title="${X.esc(T("揺れるボーンを足し、揺れ方と、ボーンが形を動かす強さ(重さ)を調整する小さなウィンドウを開きます"))}">${X.esc(T("揺れるボーンと重さを調整"))}</button></div>`;

// ---- 選べる物
function partList(o) {
  const M = vm(o), on = new Set(skins(M).filter(([m]) => seen(m)).map(([, i]) => M.T.meshPart[i])), n = new Map();
  return D.partsOf(M.key).filter((p) => on.has(p.key) && !["eye", "face"].includes(p.cat)).map((p) => { const l = (p.raw ? p.label : T(p.label)) + (p.num ? ` ${p.num}` : ""); return { ...p, l }; });
}
const atOf = (p) => p.cat === "hair" ? "head" : /skirt|bottom|pants|tail|スカート|ズボン|しっぽ/i.test(p.key + p.label) ? "hips" : "chest";
const humList = (M) => D.HUM_BONES.filter(([k]) => D.humBone(M, k));
const grpName = (o, k) => String(k).startsWith("add:") ? T(partList(o).find((p) => p.key === String(k).slice(4))?.label || String(k).slice(4)) : T(D.sprLabel(k));
function boneList(o) {
  const M = vm(o), L = [], S1 = new Set(), put = (nm, l) => { if (nm && !S1.has(nm)) { S1.add(nm); L.push([nm, l]); } };
  for (const c of cols(o)) (M.bnB?.get(c.id) || []).forEach((b, i) => put(b.name, `${c.nm} - ${i + 1}`));
  for (const [k, l] of humList(M)) put(D.humBone(M, k).name, T(l));
  for (const k of D.springGroups(M)) D.springChains(M, k).forEach((l, n) => l.js.forEach((j, i) => put(j.bone?.name, `${grpName(o, k)} ${T("{0}本目", n + 1)} - ${i + 1}`)));
  return L;
}

// 今見えている形を、少しでも動かしているボーンの名前
let mvC = null; const moves = (o) => { const M = vm(o), L = skins(M).filter(([m]) => seen(m)).map(([m]) => m), k = (M.bnSig || "") + L.map((m) => m.id + ":" + m.geometry.id).join(); if (mvC?.M === M && mvC.k === k) return mvC.S; const R = new Set(); for (const m of L) { const a = m.geometry.attributes, B = m.skeleton.bones, H = new Uint8Array(B.length); for (let i = 0; i < a.position.count; i += 2) for (let q = 0; q < 4; q++) if (a.skinWeight.getComponent(i, q) > 0.05) H[a.skinIndex.getComponent(i, q)] = 1; H.forEach((v, i) => v && R.add(B[i]?.name)); } mvC = { M, k, S: R }; return R; };
const idle = (o, k) => { const R = moves(o); return !D.springJoints(vm(o), k).some((j) => R.has(j.bone?.name) || (j.child && R.has(j.child.name)) || (vm(o).strandJ || []).includes(j)); };

// ---- 画面
//  窓の上の 4 つのタブで、することを分ける: 揺れ方(今ある揺れ物・足した列の設定)/ 親子 / ボーンを足す(仮置き → 足す → 位置の調整)/ 重さ。いちばん下は、いつも「動きのテスト」
const FT = "1 でつなぐ先と一緒に動き、小さくするほど、つなぐ先が向きを変えてもついて行かず、体の向きのままになります。画面の三角が大きいほど、強くついて行きます";
const TABS = [["sway", "揺れ方"], ["par", "親子"], ["add", "ボーンを足す"], ["wt", "重さ"]], V_KEYS = [["st", "硬さ", 0, 4, "大きいほど揺れにくく、元の形に戻ろうとします"], ["gp", "重力", 0, 2, "下へ引っぱる強さです"], ["dr", "空気抵抗", 0, 1, "0 でいつまでも揺れ、1 ですぐ止まります"]];
const chains = (o, k) => D.springChains(vm(o), k), nBone = (o) => { const s = S(); if (s.sel.length === 1) return Math.max(0, (cols(o).find((c) => c.id === s.sel[0])?.p.length || 1) - 1); if (s.grp && s.ch.length === 1) return chains(o, s.grp).find((l) => l.root === s.ch[0])?.js.length || 0; return 0; };
// 一覧に出すまとまり: 今見えている形を動かす物だけ(前の髪・服の、形の無い残り物のボーンは出さない)
export const liveGroups = (o) => { const G = D.springGroups(vm(o)), L = G.filter((k) => !idle(o, k)); return L.length ? L : G; };
const hasOwn = (o, k, r) => { const e = r ? o.spec.spr?.[k]?.c?.[r] : o.spec.spr?.[k], f = r ? o.spec.fol?.[k]?.c?.[r] : o.spec.fol?.[k]; return !!((e && Object.keys(e).some((q) => q !== "c")) || (f && Object.keys(f).some((q) => q !== "c"))); };
export const testBar = () => { const s = S(), { esc, rg } = X, on = test?.kind || "", b = (v, l, tip) => `<button data-sw="test" data-v="${v}"${on === v ? ' class="on"' : ""} title="${esc(T(tip))}">${esc(T(l))}</button>`;
  return `<div class="swtest"><b>${esc(T("動きのテスト"))}</b><div class="row">${b("sway", "左右にゆらす", "人物を左右に動かし続けます")}${b("jump", "ジャンプ", "人物を上下に動かし続けます")}${b("spin", "回す", "人物を左右に回し続けます")}${b("grab", "つかんで動かす", "画面の人物をドラッグして振り回します。放すと元の場所に戻ります")}${on ? `<button data-sw="teststop">${esc(T("止める"))}</button>` : ""}</div>${rg("bn.tst.sp", esc(T("動きの速さ")), 0.3, 3, 0.1, s.tst.sp)}${rg("bn.tst.w", esc(T("動きの幅")), 0.2, 3, 0.1, s.tst.w)}</div>`; };
export function renderSway() {
  if (!box) return; const s = S(), sec0 = box.firstElementChild, top = sec0?.scrollTop || 0, ls = box.querySelector(".lylist")?.scrollTop || 0;
  if (!s.open) { if (sec0) { box.innerHTML = ""; X.need(); } return; }
  const { esc, rg, ck, sel, fl } = X, o = doll(), R = (k, l, a, b, z, v, tip) => rg("bn." + k, esc(T(l)), a, b, z, v, tip ? T(tip) : ""), B = (a, l, v = "", tip = "", on = false) => `<button data-sw="${a}" data-v="${esc(v)}"${on ? ' class="on"' : ""}${tip ? ` title="${esc(T(tip))}"` : ""}>${esc(T(l))}</button>`, H = (t) => `<h5>${esc(T(t))}</h5>`, N = (t) => `<div class="note">${esc(T(t))}</div>`;
  let h = "";
  if (!o) h = N("人物を選ぶと、ここで調整できます");
  else {
    const M = vm(o), C = cols(o), P = picked(o), G = liveGroups(o); if (s.grp && !G.includes(s.grp)) { s.grp = ""; s.ch = []; } if (s.grp) { const Q = new Set(chains(o, s.grp).map((l) => l.root)); s.ch = s.ch.filter((r) => Q.has(r)); }
    s.sel = s.sel.filter((i) => C.some((c) => c.id === i)); if (s.ji >= nBone(o)) s.ji = -1; if (s.tab === "par" && s.ji >= 0) s.ji = -1;
    if ((s.tab === "sway" || s.tab === "par") && !s.sel.length && !s.grp && G.length) { const A = G.filter((k) => !idle(o, k)); s.grp = A.includes("Skirt") ? "Skirt" : A.find((k) => /hair|strand/i.test(k)) || A[0] || G[0]; }
    h += `<div class="tabs">${TABS.map(([k, l]) => B("tab", l, k, "", s.tab === k)).join("")}</div>`;
    const hum = humList(M).map(([k, l]) => [k, T(l)]), row = (on, l, a, v, r = "", ind = 0) => `<div class="ly${on ? " sel on" : ""}" style="padding-left:${6 + ind * 18}px"><span class="ln" role="button" tabindex="0" style="flex:1;cursor:pointer" data-sw="${a}" data-v="${esc(v)}">${l}</span>${r}</div>`;
    // 選ぶ所: まとまり → 1 本ずつ。足した列は、自分で足した物のまとまり
    const list = () => `<div class="lylist">${C.length ? row(false, `<b>${esc(T("足した列"))}</b> (${C.length})`, "all", "") + C.map((c, i) => row(s.sel.includes(c.id), `${i + 1}. ${esc(c.nm)}`, "one", c.id, c.off ? `<span class="sub">${esc(T("揺らさない"))}</span>` : "", 1)).join("") : ""}${G.map((k) => { const L = chains(o, k), op = s.op.includes(k); return row(s.grp === k && !s.ch.length, `<span data-sw="fold" data-v="${esc(k)}" style="display:inline-block;width:18px">${op ? "▼" : "▶"}</span>${esc(grpName(o, k))} (${T("{0}本", L.length)})`, "grp", k, idle(o, k) ? `<span class="sub" title="${esc(T("今見えている服・髪には、このボーンで動く所がありません。「重さ」のタブで塗ると動きます"))}">${esc(T("動く形なし"))}</span>` : hasOwn(o, k) ? `<span class="sub">${esc(T("変更あり"))}</span>` : "") + (op ? L.map((l, i) => row(s.grp === k && s.ch.includes(l.root), T("{0}本目", i + 1), "ch", k + "\t" + l.root, hasOwn(o, k, l.root) ? `<span class="sub">${esc(T("変更あり"))}</span>` : "", 1)).join("") : ""); }).join("")}</div>`;
    const bones = () => { const n = nBone(o); return n > 1 ? `<div class="row">${B("ji", "1本まるごと", "-1", "この列のボーン全部を、まとめて変えます", s.ji < 0)}${Array.from({ length: n }, (_, i) => B("ji", T("{0}番目", i + 1), String(i), "付け根から数えた順番です。このボーンだけを変えます", s.ji === i)).join("")}</div>` : ""; };
    const name = () => { const b = s.ji >= 0 ? " / " + T("{0}番目のボーン", s.ji + 1) : ""; if (P.length) return (P.length > 1 ? T("足した列 {0}本", P.length) : P[0].nm) + b; if (!s.grp) return ""; const L = chains(o, s.grp), g = grpName(o, s.grp); return (s.ch.length === 1 ? `${g} ${T("{0}本目", L.findIndex((l) => l.root === s.ch[0]) + 1)}` : s.ch.length ? `${g} ${T("{0}本", s.ch.length)}` : T("{0}(全部)", g)) + b; };
    if (s.tab === "sway") {
      h += N("一覧で選ぶと、下の欄でその分だけを変えられます。▶ で 1 本ずつに分かれます。画面の点を押しても選べます(Ctrl か Shift で何本でも)") + list();
      if (P.length || s.grp) {
        h += `<h5>${esc(name())}</h5>` + bones();
        if (P.length) { const c = P[0], e = s.ji >= 0 ? { ...c, ...(c.j?.[s.ji] || {}) } : c, d0 = { st: 1, gp: 0.1, dr: 0.4 }; h += ck("bn.v.off", esc(T("揺らさない")), !!e.off) + V_KEYS.map(([k, l, a, b, t]) => R("v." + k, l, a, b, 0.01, +(e[k] ?? d0[k]).toFixed(3), t)).join("") + R("v.hr", "当たりの大きさ", 0, 0.2, 0.002, e.hr ?? 0.02, "体などに当たるときの太さです") + (s.ji < 0 ? ck("bn.arm", esc(T("腕・手にも当てる")), !!c.arm) : ""); }
        else { const r = s.ch[0] || "", g = (k) => D.springVal(M, o.spec, s.grp, r, s.ji, k); h += ck("bn.v.off", esc(T("揺らさない")), !!g("off")) + V_KEYS.map(([k, l, a, b, t]) => R("v." + k, l, a, b, 0.01, +(+g(k)).toFixed(3), t)).join("") + R("v.r", "当たりの大きさ", 0, 3, 0.01, +(+g("r")).toFixed(3), "体に当たるときの太さです。1 が元の大きさです"); }
        h += `<div class="row" style="margin-top:6px">${B("vclr", "選んだ所を元の値に戻す")}</div>`;
      }
    } else if (s.tab === "par") {
      h += N("つなぐ先(親)と、その動きにどれだけついて行くかを決めます。画面の三角が、親から子へ向かい、大きいほど強くついて行きます") + list();
      if (P.length || s.grp) { const F = o.spec.fol?.[s.grp], c = s.ch[0] ? F?.c?.[s.ch[0]] : null; h += `<h5>${esc(name())}</h5>` + (P.length ? fl(esc(T("つなぐ先")), sel("bn.at", hum, P[0].at)) + R("fl", "ついて行く強さ", 0, 1, 0.01, P[0].fl ?? 1, FT) : fl(esc(T("つなぐ先")), sel("bn.fp", [["", T("モデルの元の親")], ...hum], c?.p ?? F?.p ?? "")) + R("ff", "ついて行く強さ", 0, 1, 0.01, c?.f ?? F?.f ?? 1, FT)) + `<div class="row" style="margin-top:6px">${B("fclr", "選んだ所を元に戻す")}</div>`; }
    } else if (s.tab === "add") {
      const A = partList(o), a = s.add; if (!A.some((p) => p.key === a.pk)) { const p = A.find((p) => /skirt/i.test(p.key)) || A.find((p) => p.cat === "cloth") || A[0]; a.pk = p?.key || ""; a.at = p ? atOf(p) : ""; }
      if (!A.length) h += N("足せる部品がありません");
      else if (s.put) h += H("仮置き") + N("画面の点線が、これから足すボーンです。数や範囲を変えると、部品の形に沿って並び直します。よければ「この形で足す」を押します") + fl(esc(T("揺らす部品")), sel("bn.add.pk", A.map((p) => [p.key, p.l]), a.pk)) + fl(esc(T("つなぐ先")), sel("bn.add.at", hum, a.at)) + fl(esc(T("並べ方")), sel("bn.add.lay", [["", T("自動")], ["row", T("横に並べる")], ["ring", T("輪に並べる")]], a.lay || "")) + R("add.cols", "列の数", 1, 24, 1, a.cols) + R("add.n", "1 列のボーンの数", 1, 10, 1, a.n) + R("add.t0", "始まる所", 0, 0.9, 0.01, a.t0 ?? 0, "0 が部品の付け根の側、1 が先です") + R("add.t1", "終わる所", 0.1, 1, 0.01, a.t1 ?? 1, "0 が部品の付け根の側、1 が先です") + `<div class="row" style="margin-top:6px">${B("add", "この形で足す", "", "", true)}${B("put", "やめる")}</div>`;
      else h += `<div class="row">${B("put", "＋ 新しい列を足す", "", "部品の形に沿って、揺れるボーンの列を並べます")}</div>`;
      if (!s.put) {
        h += H("足した列") + (C.length ? `<div class="lylist">${C.map((c, i) => row(s.sel.includes(c.id), `${i + 1}. ${esc(c.nm)}`, "one", c.id, `<button data-sw="del" data-v="${c.id}" title="${esc(T("この列を消します"))}">✕</button>`)).join("")}</div>${C.length > 1 ? `<div class="row">${B("all", "足した列を全部選ぶ")}${B("none", "選択を外す")}</div>` : ""}` : N("まだありません"));
        if (P.length) { const c = P[0]; h += `<h5>${esc(P.length > 1 ? T("足した列 {0}本", P.length) : c.nm)}</h5>` + (P.length === 1 ? fl(esc(T("名前")), `<input type="text" data-k="bn.nm" value="${esc(c.nm)}">`) : "") + R("len", "長さ", 0.2, 3, 0.01, c.len ?? 1, "1 が足したときの長さです") + R("o0", "左右の位置", -0.3, 0.3, 0.002, c.o?.[0] || 0) + R("o1", "上下の位置", -0.3, 0.3, 0.002, c.o?.[1] || 0) + R("o2", "前後の位置", -0.3, 0.3, 0.002, c.o?.[2] || 0) + R("R", "形を動かす範囲", 0.01, 0.8, 0.005, c.R ?? 0.1, "列からこの距離までの形が、一緒に動きます") + R("a", "形を動かす強さ", 0, 1, 0.01, c.a ?? 1, "1 でボーンの動きにそのままついて行きます") + `<div class="row" style="margin-top:6px">${B("mirror", "反対側にも作る", "", "左右をひっくり返した位置に、同じ列を作ります")}${B("dels", "選んだ列を消す")}</div>` + N("画面の点をドラッグすると、1 点ずつ動かせます。揺れ方は「揺れ方」のタブで変えます"); }
      }
    } else {
      const BL = boneList(o); if (!BL.some(([n]) => n === s.bone)) { s.bone = ""; s.paint = false; }
      h += N("ボーンが、形のどこをどれだけ動かすかを塗ります。ボーンを選ぶと、画面の点が濃い所ほど、一緒に動きます") + fl(esc(T("ボーン")), sel("bn.bone", [["", T("(ボーンを選ぶ)")], ...BL], s.bone));
      if (s.bone) h += `<div class="row">${B("paint", s.paint ? "塗るのをやめる" : "塗り始める", "", "画面の人物をなぞって、重さを変えます。何もない所のドラッグは、画面の回転です", s.paint)}${B("wclr", "塗った重さを消す")}</div>`;
      if (s.bone && s.paint) h += `<div class="row">${[["add", "足す"], ["sub", "減らす"], ["blur", "ぼかす"]].map(([k, l]) => B("mode", l, k, "", s.br.m === k)).join("")}</div>` + R("br.r", "ブラシの大きさ", 5, 200, 1, s.br.r) + R("br.s", "ブラシの強さ", 0.02, 1, 0.01, s.br.s) + ck("bn.br.mir", esc(T("左右同時に塗る")), s.br.mir);
      if (s.bone && !weights(o).some((e) => e.W.some((w) => w > 0.01))) h += `<div class="sub" style="margin-top:6px">${esc(T("今見えている形には、このボーンで動く所がありません。塗ると、塗った所が動くようになります"))}</div>`;
    }
  }
  h = `<section class="fwpart" data-fwk="sway"><h4><span>${esc(T("揺れるボーンと重さ"))}</span><button data-sw="close" title="${esc(T("閉じる"))}">✕</button></h4><div class="dpadj">${h}${o ? testBar() : ""}</div></section>`;
  if (box._h !== h || !sec0) { box.innerHTML = box._h = h; X.fwPlace(); const n = box.firstElementChild; n.scrollTop = top; const l = box.querySelector(".lylist"); if (l) l.scrollTop = ls; }
  X.need();
}

// ---- 値
const calc = (c) => { const b0 = c.b[0], L = c.len ?? 1, q = c.o || [0, 0, 0]; c.p = c.b.map((b) => b.map((v, k) => r4(b0[k] + (v - b0[k]) * L + q[k]))); };
const prune = (O, k) => { const e = O[k]; if (!e) return; if (e.c) { for (const [r, c] of Object.entries(e.c)) { if (c.j) { for (const [i, j] of Object.entries(c.j)) if (!Object.keys(j).length) delete c.j[i]; if (!Object.keys(c.j).length) delete c.j; } if (!Object.keys(c).length) delete e.c[r]; } if (!Object.keys(e.c).length) delete e.c; } if (!Object.keys(e).length) delete O[k]; };
// 今選んでいる所(まとまり・列・ボーン)の、設定を入れる場所
function targets(o) { const s = S(); if (s.sel.length) return picked(o).map((c) => (s.ji >= 0 ? ((c.j ||= {})[s.ji] ||= {}) : c)); if (!s.grp) return []; const g = ((o.spec.spr ||= {})[s.grp] ||= {}); if (!s.ch.length) return [g]; return s.ch.map((r) => { const c = ((g.c ||= {})[r] ||= {}); return s.ji >= 0 ? ((c.j ||= {})[s.ji] ||= {}) : c; }); }
export function swaySet(k, v) {
  const s = S(), o = doll();
  if (k === "bone") { s.bone = v; if (!v) s.paint = false; renderSway(); return; }
  if (k.startsWith("tst.")) { s.tst[k.slice(4)] = +v; return; }
  if (k.startsWith("br.")) { const q = k.slice(3); s.br[q] = q === "mir" ? !!v : +v; ring(null); return; }
  if (k.startsWith("add.")) { const q = k.slice(4), num = !/^(pk|at|lay)$/.test(q); s.add[q] = !num ? v : /^t[01]$/.test(q) ? +v : Math.round(+v); if (q === "pk" && o) { const p = partList(o).find((p) => p.key === v); if (p) s.add.at = atOf(p); } if (!num) renderSway(); X.need(); return; }
  if (!o) return;
  if (k.startsWith("v.")) { const q = k.slice(2); still(); X.gesture(); for (const e of targets(o)) { if (q === "off") { if (v) e.off = 1; else if (s.ch.length || s.ji >= 0) e.off = 0; else delete e.off; } else e[q] = +v; } X.refillSoon(o, false); if (q === "off") renderSway(); return; }
  if ((k === "fp" || k === "ff") && s.grp) { still(); X.gesture(); const F = (o.spec.fol ||= {}), g = (F[s.grp] ||= {}); for (const e of s.ch.length ? s.ch.map((r) => ((g.c ||= {})[r] ||= {})) : [g]) { if (k === "fp") { if (v || s.ch.length) e.p = v; else delete e.p; } else { e.f = +v; if (e.f >= 1 && !s.ch.length) delete e.f; } } prune(F, s.grp); if (!Object.keys(F).length) delete o.spec.fol; X.refillSoon(o, false); return; }
  const P = picked(o); if (!P?.length) return; still(); X.gesture();
  for (const c of P) {
    if (k === "nm") c.nm = String(v).slice(0, 40) || c.nm; else if (k === "at") c.at = v; else if (k === "arm") { if (v) c.arm = 1; else delete c.arm; }
    else if (/^o[0-2]$/.test(k)) { (c.o ||= [0, 0, 0])[+k[1]] = +v; calc(c); } else if (k === "len") { c.len = +v; calc(c); } else c[k] = +v;
  }
  X.refillSoon(o, false); if (k === "nm") renderSway();
}
const newId = (o) => { let i; do i = Math.random().toString(36).slice(2, 8); while (cols(o).some((c) => c.id === i)); return i; };
const multi = (e) => e && (e.ctrlKey || e.metaKey || e.shiftKey), flip1 = (L, v) => (L.includes(v) ? L.filter((x) => x !== v) : [...L, v]);
let pre = null; // 仮置き { key, L }
function guess(o) { const a = S().add, M = vm(o), key = JSON.stringify([a, M.ver, M.key]); if (pre?.key !== key || pre.M !== M) pre = { key, M, L: a.pk ? D.chainGuess(X.THREE(), M, a.pk, a.at, a.cols, a.n, { lay: a.lay || "", t0: a.t0 ?? 0, t1: a.t1 ?? 1 }) : [] }; return pre.L; }
function click(a, v, e) {
  const s = S(), o = doll();
  if (a === "open") { s.open = !s.open; if (!s.open) { s.paint = s.put = false; test?.(); } X.attachGizmo(); X.renderPerson(); return; }
  if (a === "close") { s.open = s.paint = s.put = false; test?.(); ring(null); X.attachGizmo(); X.renderPerson(); return; }
  if (!o) return; const done = () => { X.refill(o); X.renderPerson(); X.touch(); };
  if (a === "tab") { s.tab = v; s.paint = false; if (v !== "add") s.put = false; ring(null); }
  else if (a === "one") { s.sel = multi(e) ? flip1(s.sel, v) : [v]; s.grp = ""; s.ch = []; s.ji = -1; }
  else if (a === "fold") s.op = flip1(s.op, v);
  else if (a === "grp") { s.grp = v; s.ch = []; s.sel = []; s.ji = -1; }
  else if (a === "ch") { const [g, r] = v.split("\t"); s.ch = multi(e) && s.grp === g ? flip1(s.ch, r) : [r]; s.grp = g; s.sel = []; s.ji = -1; }
  else if (a === "ji") s.ji = +v;
  else if (a === "all") { s.sel = cols(o).map((c) => c.id); s.grp = ""; s.ch = []; s.ji = -1; }
  else if (a === "none") { s.sel = []; }
  else if (a === "put") { s.put = !s.put; s.sel = []; }
  else if (a === "paint") { s.paint = !s.paint; ring(null); }
  else if (a === "mode") s.br.m = v;
  else if (a === "test") return run(o, v);
  else if (a === "teststop") { test?.(); return; }
  else if (a === "vclr" || a === "fclr") {
    still(); X.pushUndo(); const O = a === "vclr" ? o.spec.spr : o.spec.fol;
    if (s.sel.length) for (const c of picked(o)) { if (a === "fclr") delete c.fl; else if (s.ji >= 0) delete c.j?.[s.ji]; else { Object.assign(c, { st: 1, gp: 0.1, dr: 0.4, hr: 0.02 }); delete c.off; delete c.j; } }
    else if (O?.[s.grp]) { if (!s.ch.length) delete O[s.grp]; else for (const r of s.ch) { if (s.ji >= 0) delete O[s.grp].c?.[r]?.j?.[s.ji]; else delete O[s.grp].c?.[r]; } prune(O, s.grp); if (!Object.keys(O).length) delete o.spec[a === "vclr" ? "spr" : "fol"]; }
    return done();
  }
  else if (a === "del" || a === "dels") { const D0 = a === "del" ? [v] : [...s.sel]; still(); X.pushUndo(); o.spec.bn = o.spec.bn.filter((c) => !D0.includes(c.id)); for (const id of D0) for (const e1 of Object.values(o.spec.wp || {})) for (const nm of Object.keys(e1)) if (nm.startsWith(`ccabn_${id}_`)) D.weightClear(o.spec, nm); if (!o.spec.bn.length) delete o.spec.bn; s.sel = s.sel.filter((x) => !D0.includes(x)); return done(); }
  else if (a === "wclr") { still(); X.pushUndo(); D.weightClear(o.spec, s.bone); return done(); }
  else if (a === "add") {
    const M = vm(o), L = guess(o); if (!L.length) { X.notify(T("この部品には、列を足せませんでした"), "warn"); return; }
    const R = D.chainRange(X.THREE(), M, s.add.pk, L), nm = partList(o).find((p) => p.key === s.add.pk)?.l || s.add.pk, n0 = cols(o).filter((c) => c.pk[0] === s.add.pk).length; still(); X.pushUndo(); o.spec.bn ||= []; s.sel = []; s.grp = ""; s.ch = []; s.put = false;
    L.forEach((p, i) => { const id = newId(o); o.spec.bn.push({ id, nm: `${nm} ${n0 + i + 1}`, at: s.add.at, p, b: p.map((q) => [...q]), len: 1, o: [0, 0, 0], pk: [s.add.pk], R, a: 1, st: 1, gp: 0.1, dr: 0.4, hr: 0.02 }); s.sel.push(id); }); return done();
  } else if (a === "mirror") {
    const P = picked(o), N = []; still(); X.pushUndo();
    for (const c of P) { const m = c.p.map(([x, y, z]) => [r4(-x), y, z]); if (cols(o).some((d) => Math.hypot(...d.p[0].map((q, k) => q - m[0][k])) < 0.01)) continue; const id = newId(o); o.spec.bn.push({ ...JSON.parse(JSON.stringify(c)), id, nm: `${c.nm} ${T("(反対側)")}`, at: flipLR(c.at), p: m, b: m.map((q) => [...q]), len: 1, o: [0, 0, 0] }); N.push(id); }
    if (!N.length) { X.notify(T("反対側には、もう列があります"), "warn"); return; } s.sel = [...s.sel, ...N]; return done();
  } else return;
  renderSway();
}

// ---- 動きのテスト: 「止める」を押すまで人物を動かし続ける。元の場所(base)からのずれだけを足すので、止めると必ず元に戻る
const redraw = () => { renderSway(); X.renderCol?.(); };
export const still = () => { if (test) { const n = test.o.node; n.position.copy(test.p); n.quaternion.copy(test.r); n.updateMatrixWorld(true); } }; // 設定を変える・元に戻すを記録する前に、元の場所へ置く
export const testing = () => !!test;
function run(o, kind) {
  const same0 = test?.kind === kind; test?.(); if (same0) return; const TH = X.THREE(), n0 = o.node, p = n0.position.clone(), r = n0.quaternion.clone(), y = new TH.Vector3(0, 1, 0), t0 = performance.now(), q = r.clone(), off = new TH.Vector3(), vel = new TH.Vector3(); let id = 0, ph = 0, last = t0;
  const end = () => { cancelAnimationFrame(id); const n = o.node, M = vm(o); test = null; n.position.copy(p); n.quaternion.copy(r); if (M) { M.live = false; M.springStamp = null; } n.updateMatrixWorld(true); redraw(); X.need(); };
  Object.assign(end, { kind, o, p, r, off, hold: false }); test = end;
  const go = () => {
    if (test !== end) return; if (!X.st.objs.includes(o) || o.hidden || !(S().open || X.st.colw?.open)) return end(); const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000), n = o.node, f = Math.min(1, (now - t0) / 400), { sp, w } = S().tst; last = now; ph += dt * sp * Math.PI * 2; n.position.copy(p); n.quaternion.copy(r);
    if (kind === "sway") n.position.x += Math.sin(ph) * 0.22 * w * f; else if (kind === "jump") n.position.y += Math.abs(Math.sin(ph / 2)) * 0.35 * w * f; else if (kind === "spin") n.quaternion.premultiply(q.setFromAxisAngle(y, Math.sin(ph / 2) * Math.PI * 0.6 * w * f));
    else { if (!end.hold) { vel.addScaledVector(off, -90 * dt).multiplyScalar(Math.exp(-9 * dt)); off.addScaledVector(vel, dt); if (off.lengthSq() < 1e-8) off.set(0, 0, 0); } else vel.set(0, 0, 0); n.position.add(off); }
    const M = vm(o); if (M) { M.live = true; M.springStamp = null; } n.updateMatrixWorld(true); X.need(); id = requestAnimationFrame(go);
  };
  go(); redraw();
}

// ---- 画面の点と線
const view = () => { const g = X.g(), r = X.cv.getBoundingClientRect(); g.cam.updateMatrixWorld(); return { r, m: g.cam.matrixWorldInverse, pm: new (X.THREE().Matrix4)().multiplyMatrices(g.cam.projectionMatrix, g.cam.matrixWorldInverse) }; };
const toScr = (V, p) => { const e = V.pm.elements, w = e[3] * p.x + e[7] * p.y + e[11] * p.z + e[15]; return w <= 0 ? null : [V.r.left + ((e[0] * p.x + e[4] * p.y + e[8] * p.z + e[12]) / w * 0.5 + 0.5) * V.r.width, V.r.top + (0.5 - (e[1] * p.x + e[5] * p.y + e[9] * p.z + e[13]) / w * 0.5) * V.r.height]; };
function marks(o) { // [列, 番号, 位置]
  const M = vm(o), L = [], q = act?.kind === "drag" && act.moved ? act : null;
  for (const c of cols(o)) (M.bnB?.get(c.id) || []).forEach((b, i) => { const p = b.getWorldPosition(new (X.THREE().Vector3)()); if (q && q.i === i && S().sel.includes(c.id)) p.add(q.dw); L.push([c, i, p]); }); return L;
}
// 部品の点の、今の画面での位置(ポーズ・揺れ・形の変化を入れる)
function poser(m) {
  const TH = X.THREE(), g = m.geometry, P = g.attributes.position, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight; m.skeleton.update(); const B = m.skeleton.boneMatrices, a = new TH.Matrix4().multiplyMatrices(m.matrixWorld, m.bindMatrixInverse), b = m.bindMatrix, v = new TH.Vector3(), rel = g.morphTargetsRelative;
  const mt = (m.morphTargetInfluences || []).map((w, k) => [w, g.morphAttributes.position?.[k]]).filter(([w, t]) => Math.abs(w) > 1e-4 && t);
  return (i, out) => {
    v.fromBufferAttribute(P, i); if (mt.length) { const x = v.x, y = v.y, z = v.z; for (const [w, t] of mt) { v.x += w * (t.getX(i) - (rel ? 0 : x)); v.y += w * (t.getY(i) - (rel ? 0 : y)); v.z += w * (t.getZ(i) - (rel ? 0 : z)); } }
    v.applyMatrix4(b); let x = 0, y = 0, z = 0; for (let k = 0; k < 4; k++) { const w = SW.getComponent(i, k); if (!w) continue; const q = SI.getComponent(i, k) * 16; x += w * (B[q] * v.x + B[q + 4] * v.y + B[q + 8] * v.z + B[q + 12]); y += w * (B[q + 1] * v.x + B[q + 5] * v.y + B[q + 9] * v.z + B[q + 13]); z += w * (B[q + 2] * v.x + B[q + 6] * v.y + B[q + 10] * v.z + B[q + 14]); }
    return out.set(x, y, z).applyMatrix4(a);
  };
}
function weights(o) { const M = vm(o), nm = S().bone, L = skins(M).filter(([m]) => seen(m)).map(([m]) => m); if (wc && wc.nm === nm && wc.M === M && wc.L.length === L.length && wc.L.every((e, i) => e.m === L[i] && e.a === L[i].geometry.attributes.skinWeight)) return wc.L; wc = { nm, M, L: L.map((m) => ({ m, a: m.geometry.attributes.skinWeight, W: D.weightsOf(M, m, nm) })) }; return wc.L; }
export function drawSway() {
  if (!X) return; const s = S(), g = X.g(), o = s.open ? doll() : null; if (!o || o.hidden || X.st.edit) { if (grp) grp.visible = false; if (cloud) cloud.visible = false; if (tri) tri.visible = false; if (lab?.firstChild) lab.textContent = ""; return; }
  const TH = X.THREE();
  if (!grp || grp.parent !== g.scene) {
    const mk = (size) => new TH.Points(new TH.BufferGeometry(), new TH.PointsMaterial({ size, sizeAttenuation: false, depthTest: false, transparent: true })), ln = () => new TH.LineSegments(new TH.BufferGeometry(), new TH.LineBasicMaterial({ depthTest: false, transparent: true }));
    grp = new TH.Group(); grp.userData.helper = "sway"; grp.add(ln(), ln(), mk(8), mk(12)); cloud = new TH.Points(new TH.BufferGeometry(), new TH.PointsMaterial({ size: 5, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false })); cloud.userData.helper = "sway"; for (const c of [...grp.children, cloud]) { c.frustumCulled = false; c.renderOrder = c === cloud ? 996 : 999; } g.scene.add(grp, cloud);
  }
  const V = [[], [], [], []], put = (A, p) => A.push(p.x, p.y, p.z); let pr = null;
  if (!s.paint && !(s.tab === "add" && s.put)) for (const e of marks(o)) { const on = s.sel.includes(e[0].id) && (s.ji < 0 || s.ji === e[1]); put(V[on ? 3 : 2], e[2]); if (pr && pr[0] === e[0]) { put(V[on ? 1 : 0], pr[2]); put(V[on ? 1 : 0], e[2]); } pr = e; }
  const wt = s.tab === "wt", put0 = s.tab === "add" && s.put;
  if (!s.paint && s.grp && !wt && s.tab !== "add") for (const l of chains(o, s.grp)) { const on = !s.ch.length || s.ch.includes(l.root); l.js.forEach((j, i) => { const a = j.bone?.getWorldPosition(new TH.Vector3()), c = j.child || j.bone?.children[0], b1 = on && (s.ji < 0 || s.ji === i); if (!a) return; put(V[b1 ? 3 : 2], a); if (c) { put(V[b1 ? 1 : 0], a); put(V[b1 ? 1 : 0], c.getWorldPosition(new TH.Vector3())); } }); }
  // 仮置き: これから足す列(点線)
  if (put0) { const M = vm(o), an = D.humBone(M, s.add.at) || D.humBone(M, "hips"); if (an) { const m = an.matrixWorld.clone().multiply(D.bindOf(TH, M, an).clone().invert()); for (const L of guess(o)) { const Q = L.map((q) => new TH.Vector3(...q).applyMatrix4(m)); Q.forEach((q, i) => { put(V[3], q); if (i) for (let k = 0; k < 8; k += 2) { put(V[1], Q[i - 1].clone().lerp(q, k / 8)); put(V[1], Q[i - 1].clone().lerp(q, (k + 1) / 8)); } }); } } }
  grp.visible = V.some((a) => a.length); grp.children.forEach((c, i) => { c.visible = V[i].length > 0; if (c.visible) { c.geometry.dispose(); c.geometry = new TH.BufferGeometry().setAttribute("position", new TH.Float32BufferAttribute(V[i], 3)); } c.material.color.copy(i % 2 ? g.col.sel : g.col.joint); });
  // 親子: 選んだ列・まとまりを、親から先へ向かう三角で見せる。三角の大きさ = 追随する強さ
  if (!tri || tri.parent !== g.scene) { tri = new TH.Mesh(new TH.BufferGeometry(), new TH.MeshBasicMaterial({ depthTest: false, transparent: true, opacity: 0.6, side: TH.DoubleSide })); tri.frustumCulled = false; tri.renderOrder = 998; tri.userData.helper = "sway"; g.scene.add(tri); }
  const Q = [], cam = g.cam.position, d1 = new TH.Vector3(), d2 = new TH.Vector3(), tr = (a, b, f, root) => { const len = a.distanceTo(b); if (len < 1e-4) return; d1.subVectors(b, a); d2.subVectors(cam, a).cross(d1).normalize().multiplyScalar((root ? 0.009 : Math.min(0.02, Math.max(0.01, len * 0.2))) * (0.12 + 0.88 * f)); Q.push(a.x + d2.x, a.y + d2.y, a.z + d2.z, a.x - d2.x, a.y - d2.y, a.z - d2.z, b.x, b.y, b.z); };
  if (!s.paint && (s.tab === "par" || s.tab === "sway")) {
    const M = vm(o), wp = (n) => n.getWorldPosition(new TH.Vector3()); let a = null;
    for (const e of marks(o)) { if (!s.sel.includes(e[0].id)) { a = null; continue; } const f = e[0].fl ?? 1; if (a && a[0] === e[0]) tr(a[2], e[2], f); else { const an = D.humBone(M, e[0].at) || D.boneByName(M, e[0].at); if (an) tr(wp(an), e[2], f, true); } a = e; }
    if (s.grp) for (const l of chains(o, s.grp)) { if (s.ch.length && !s.ch.includes(l.root)) continue; const J = l.js, S1 = new Set(J.map((j) => j.bone)), E0 = o.spec.fol?.[s.grp] || {}, E = { ...E0, ...(E0.c?.[l.root] || {}) }, f = E.f ?? 1; for (const j of J) { if (!j.bone) continue; const c = j.child || j.bone.children[0]; if (c) tr(wp(j.bone), wp(c), f); let q = j.bone.parent; if (q?.userData.fol) q = q.parent; if (q && !S1.has(q)) { const an = (E.p && D.humBone(M, E.p)) || q; tr(wp(an), wp(j.bone), f, true); } } }
  }
  tri.visible = Q.length > 0; if (Q.length) { tri.geometry.dispose(); tri.geometry = new TH.BufferGeometry().setAttribute("position", new TH.Float32BufferAttribute(Q, 3)); tri.material.color.copy(g.col.sel); }
  // 選んだ列の点に「列.ボーン」の番号を出す(一覧の並びと同じ番号)
  { const L = s.paint ? [] : marks(o).filter((e) => s.sel.includes(e[0].id)), V2 = L.length ? view() : null, ids = cols(o).map((c) => c.id); while (lab.children.length > L.length) lab.lastChild.remove(); while (lab.children.length < L.length) { const d = document.createElement("span"); d.style.cssText = "position:absolute;transform:translate(8px,-50%);background:var(--card,#333);color:var(--text,#fff);border:1px solid var(--line,rgba(0,0,0,.35));border-radius:4px;padding:0 4px;font-size:11px;line-height:16px"; lab.append(d); }
    L.forEach((e, i) => { const d = lab.children[i], q = toScr(V2, e[2]), t = `${ids.indexOf(e[0].id) + 1}.${e[1] + 1}`, r = V2.r, on = q && q[0] > r.left && q[0] < r.right && q[1] > r.top && q[1] < r.bottom; d.style.display = on ? "" : "none"; if (on) { d.style.left = q[0] + "px"; d.style.top = q[1] + "px"; } if (d.textContent !== t) d.textContent = t; }); }
  // 重さ: 1 色の点の濃さで見せる
  cloud.visible = !!s.bone && s.tab === "wt"; if (!cloud.visible) return;
  const P = [], C = [], v = new TH.Vector3(), k = g.col.sel, e = g.cam.position; for (const { m, W } of weights(o)) { const f = poser(m); for (let i = 0; i < W.length; i++) if (W[i] > 0.01) { f(i, v).lerp(e, 0.004); P.push(v.x, v.y, v.z); C.push(k.r, k.g, k.b, 0.12 + W[i] * 0.88); } }
  cloud.geometry.dispose(); cloud.geometry = new TH.BufferGeometry().setAttribute("position", new TH.Float32BufferAttribute(P, 3)).setAttribute("color", new TH.Float32BufferAttribute(C, 4)); cloud.visible = P.length > 0;
}

// ---- 画面での操作
function ring(e) { const s = S(), on = e && s.open && s.paint && s.bone; cur.style.display = on ? "block" : "none"; if (on) Object.assign(cur.style, { left: e.clientX - s.br.r + "px", top: e.clientY - s.br.r + "px", width: s.br.r * 2 + "px", height: s.br.r * 2 + "px" }); }
function down(e) {
  const s = S(); if (test?.kind === "grab" && e.button === 0 && !e.altKey && e.target === X.cv && !act) return grab(e); if (!s.open || e.button !== 0 || e.altKey || e.target !== X.cv || X.st.edit || act) return false; const o = doll(); if (!o || o.hidden) return false;
  if (s.paint && s.bone) { const a = strokeStart(o, e); if (!a) return false; act = a; } else {
    const V = view(), lim = e.pointerType === "touch" ? 20 : 11; let b = null, bd = lim; if (s.tab === "add" && s.put) return false;
    // 選んでいるまとまりの点: 押すと、その 1 本を選ぶ。もう一度押すと、そのボーンだけを選ぶ
    if (s.grp && s.tab !== "add") { let c = null, cd = lim; for (const l of chains(o, s.grp)) l.js.forEach((j, i) => { const p = j.bone && toScr(V, j.bone.getWorldPosition(new (X.THREE().Vector3)())); if (!p) return; const d = Math.hypot(p[0] - e.clientX, p[1] - e.clientY); if (d < cd) { cd = d; c = [l.root, i, j.bone.name]; } });
      if (c) { if (s.tab === "wt") s.bone = c[2]; else if (multi(e)) { s.ch = flip1(s.ch, c[0]); s.ji = -1; } else if (s.ch.length === 1 && s.ch[0] === c[0]) s.ji = s.tab === "par" ? -1 : c[1]; else { s.ch = [c[0]]; s.ji = -1; } if (!s.op.includes(s.grp)) s.op = [...s.op, s.grp]; renderSway(); box.querySelector(".ly.sel.on")?.scrollIntoView({ block: "nearest" }); return true; } }
    for (const k of marks(o)) { const p = toScr(V, k[2]); if (!p) continue; const d = Math.hypot(p[0] - e.clientX, p[1] - e.clientY); if (d < bd) { bd = d; b = k; } } if (!b) return false;
    const id = b[0].id, add = e.ctrlKey || e.metaKey || e.shiftKey; if (add) s.sel = s.sel.includes(id) ? s.sel.filter((q) => q !== id) : [...s.sel, id]; else if (!s.sel.includes(id)) { s.sel = [id]; s.ji = -1; } s.grp = ""; s.ch = []; s.bone = vm(o).bnB.get(id)?.[b[1]]?.name || s.bone; if (s.tab !== "add") { renderSway(); return true; } still(); act = { kind: "drag", o, i: b[1], p0: b[2], x: e.clientX, y: e.clientY, dw: new (X.THREE().Vector3)(), moved: false }; renderSway();
  }
  const mv = (q) => { if (q.pointerId !== e.pointerId) return; if (act.kind === "drag") dragMove(q); else { ring(q); stroke(q.clientX, q.clientY); } }, up = (q) => { if (q.pointerId !== e.pointerId) return; removeEventListener("pointermove", mv, true); removeEventListener("pointerup", up, true); removeEventListener("pointercancel", up, true); const a = act; act = null; if (a.kind === "drag") dragEnd(a); else strokeEnd(a); };
  addEventListener("pointermove", mv, true); addEventListener("pointerup", up, true); addEventListener("pointercancel", up, true); return true;
}
// つかんで動かす: 画面の人物を、カーソルに合わせて動かす。放すと元の場所へ戻る
function grab(e) {
  const T0 = test, g = X.g(), n = T0.o.node, r = X.cv.getBoundingClientRect(), c = n.position.clone(), z = c.project(g.cam), p0 = T0.off.clone(), at = (q) => z.clone().set(((q.clientX - r.left) / r.width) * 2 - 1, 1 - ((q.clientY - r.top) / r.height) * 2, z.z).unproject(g.cam), a0 = at(e); T0.hold = true;
  const mv = (q) => { if (q.pointerId === e.pointerId) { T0.off.copy(at(q)).sub(a0).add(p0); X.need(); } }, up = (q) => { if (q.pointerId !== e.pointerId) return; T0.hold = false; removeEventListener("pointermove", mv, true); removeEventListener("pointerup", up, true); removeEventListener("pointercancel", up, true); };
  addEventListener("pointermove", mv, true); addEventListener("pointerup", up, true); addEventListener("pointercancel", up, true); return true;
}
function dragMove(e) {
  const a = act, g = X.g(), TH = X.THREE(); if (!a.moved && Math.hypot(e.clientX - a.x, e.clientY - a.y) < 4) return; a.moved = true; const r = X.cv.getBoundingClientRect(), n = a.p0.clone().project(g.cam); n.x += ((e.clientX - a.x) / r.width) * 2; n.y -= ((e.clientY - a.y) / r.height) * 2; a.dw.copy(n.unproject(g.cam)).sub(a.p0); X.need();
}
function dragEnd(a) {
  const o = a.o, M = vm(o), TH = X.THREE(); if (!a.moved) { X.need(); return; } X.pushUndo();
  for (const c of picked(o)) { if (!c.p[a.i]) continue; const an = D.humBone(M, c.at) || D.boneByName(M, c.at); if (!an) continue; const m = D.bindOf(TH, M, an).clone().multiply(an.matrixWorld.clone().invert()), d = a.dw.clone().applyMatrix3(new TH.Matrix3().setFromMatrix4(m)); c.b = c.p.map((p) => [...p]); c.b[a.i] = c.b[a.i].map((v, k) => r4(v + [d.x, d.y, d.z][k])); c.len = 1; c.o = [0, 0, 0]; calc(c); }
  X.refill(o); X.renderPerson(); X.touch();
}
// 重さを塗る: なぞり始めに全部の点の画面での位置を取り、円の中の手前の点だけ変える
function strokeStart(o, e) {
  const TH = X.THREE(), V = view(), v = new TH.Vector3(), z = new TH.Vector3(), L = weights(o).map(({ m, W }) => { const f = poser(m), n = W.length, xs = new Float32Array(n), ys = new Float32Array(n), zs = new Float32Array(n); for (let i = 0; i < n; i++) { f(i, v); const p = toScr(V, v); if (!p) { xs[i] = -1e6; continue; } xs[i] = p[0]; ys[i] = p[1]; zs[i] = -z.copy(v).applyMatrix4(V.m).z; } return { m, W, xs, ys, zs, ch: new Set() }; });
  const s = S(), hit = L.some((q) => { for (let i = 0; i < q.xs.length; i++) if (Math.hypot(q.xs[i] - e.clientX, q.ys[i] - e.clientY) < s.br.r) return true; return false; }); if (!hit) return null;
  act = { kind: "paint", o, L, nm: s.bone }; stroke(e.clientX, e.clientY); return act;
}
function same(m) { // 同じ場所にある点をまとめる(縫い目)
  const P = m.geometry.attributes.position; if (same.c?.P === P) return same.c.R; const M0 = new Map(), R = new Uint32Array(P.count); for (let i = 0; i < P.count; i++) { const k = `${Math.round(P.getX(i) * 1e4)},${Math.round(P.getY(i) * 1e4)},${Math.round(P.getZ(i) * 1e4)}`; const j = M0.get(k); R[i] = j ?? i; if (j == null) M0.set(k, i); } same.c = { P, R }; return R;
}
function stroke(x, y) {
  const { L } = act, b = S().br, r = b.r, H = []; let z0 = 1e9; for (const q of L) for (let i = 0; i < q.xs.length; i++) { const d = Math.hypot(q.xs[i] - x, q.ys[i] - y); if (d < r) { H.push([q, i, d]); if (q.zs[i] < z0) z0 = q.zs[i]; } }
  const near = H.filter(([q, i]) => q.zs[i] < z0 + 0.09), avg = new Map();
  if (b.m === "blur") for (const q of new Set(near.map((k) => k[0]))) { const ix = q.m.geometry.index, R = same(q.m), n = ix ? ix.count : q.W.length, A = new Float32Array(q.W.length), N = new Uint16Array(q.W.length); for (let t = 0; t + 2 < n; t += 3) { const a = ix ? ix.getX(t) : t, c = ix ? ix.getX(t + 1) : t + 1, d = ix ? ix.getX(t + 2) : t + 2; A[R[a]] += q.W[c] + q.W[d]; N[R[a]] += 2; A[R[c]] += q.W[a] + q.W[d]; N[R[c]] += 2; A[R[d]] += q.W[a] + q.W[c]; N[R[d]] += 2; } avg.set(q, (i) => N[R[i]] ? A[R[i]] / N[R[i]] : q.W[i]); }
  for (const [q, i, d] of near) { const t = 1 - d / r, f = t * t * (3 - 2 * t) * b.s, w = q.W[i], n = b.m === "add" ? w + f * 0.35 : b.m === "sub" ? w - f * 0.35 : w + (avg.get(q)(i) - w) * f; q.W[i] = clamp(n, 0, 1); q.ch.add(i); }
  X.need();
}
function flipBone(o, nm) {
  const M = vm(o), h = D.HUM_BONES.find(([k]) => D.humBone(M, k)?.name === nm)?.[0]; if (h) return D.humBone(M, flipLR(h))?.name || nm;
  const c = /^ccabn_(.+)_(\d+)$/.exec(nm); if (c) { const p = cols(o).find((q) => q.id === c[1])?.p[0]; if (!p) return nm; let b = nm, bd = 0.03; for (const q of cols(o)) { const d = Math.hypot(q.p[0][0] + p[0], q.p[0][1] - p[1], q.p[0][2] - p[2]); if (d < bd && q.p[+c[2]]) { bd = d; b = `ccabn_${q.id}_${c[2]}`; } } return b; }
  const f = flipLR(nm); return D.boneByName(M, f) ? f : nm;
}
function strokeEnd(a) {
  const { o, L, nm } = a, M = vm(o), E = L.filter((q) => q.ch.size); if (!E.length) return; X.pushUndo();
  const put = E.map((q) => [q.m, nm, q.W, [...q.ch]]);
  if (S().br.mir) {
    const fn = flipBone(o, nm), v = new (X.THREE().Vector3)(), key = (x, y, z) => `${Math.round(x / 0.005)},${Math.round(y / 0.005)},${Math.round(z / 0.005)}`, G = new Map(), W2 = new Map(), ch = new Map();
    for (const { m } of L) { const P = m.geometry.attributes.position; W2.set(m, fn === nm ? L.find((q) => q.m === m).W : D.weightsOf(M, m, fn)); ch.set(m, new Set()); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m.bindMatrix); const k = key(v.x, v.y, v.z); (G.get(k) || G.set(k, []).get(k)).push([m, i, v.x, v.y, v.z]); } }
    for (const q of E) for (const i of q.ch) { v.fromBufferAttribute(q.m.geometry.attributes.position, i).applyMatrix4(q.m.bindMatrix); if (fn === nm && Math.abs(v.x) < 0.002) continue; for (let dx = -1; dx < 2; dx++) for (let dy = -1; dy < 2; dy++) for (let dz = -1; dz < 2; dz++) for (const [m, j, x, y, z] of G.get(key(-v.x + dx * 0.005, v.y + dy * 0.005, v.z + dz * 0.005)) || []) if (Math.hypot(x + v.x, y - v.y, z - v.z) < 0.004) { W2.get(m)[j] = q.W[i]; ch.get(m).add(j); } }
    for (const [m, c] of ch) if (c.size) put.push([m, fn, W2.get(m), [...c]]);
  }
  for (const [m, n, W, ix] of put) D.weightPut(M, o.spec, m, n, W, ix);
  wc = null; X.refill(o); X.renderPerson(); X.touch();
}

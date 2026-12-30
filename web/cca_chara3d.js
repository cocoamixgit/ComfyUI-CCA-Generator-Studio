// 生成画面の「っぽい子3D」: キャラクターの絵から 3D の人物を作り、結果の欄で回して見て、左の欄で調整し、VRM で保存する。
import { T, lang, prompt } from "./cca_i18n.js";
import { likeAi, likeBase, likeCan, likeHas, likeHist, likeKeep, likeLeave, likeMake, likeOn, likeOpen, likeSave, likeShow, likeStep, likeView } from "./cca_3d.js";
import { fmtTime, openHistory } from "./cca_history.js";

const VIEWS = [["face", "顔"], ["obl", "斜め"], ["side", "横"], ["body", "全身"]];
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
let h = null, active = false, adj = false, view = "face", info = null, saving = false;

export const CHARA_BASE = `<div class="hide" id="cca-chara-base" style="margin-bottom:12px"><div class="row" style="margin-bottom:6px"><b>${esc("元にするモデル")}</b><span class="hint">これはAIモデルではなく、画像を識別して作成するものです</span></div><div data-b></div></div>`;
export const CHARA_AI = `<div class="hide" style="margin-top:10px"><div class="row" id="cca-chara-ai" style="gap:8px;flex-wrap:wrap"></div><div class="row" style="margin-top:6px"><button id="cca-chara-back" class="hide" title="前に作った人物を、もう一度右に出します">作った人物をもう一度表示</button><button id="cca-chara-load" title="名前を付けて一時保存した調整を、一覧から選んで開きます">一時保存した調整を開く</button></div></div>`;
export const CHARA_CSS = `
.lkg{display:grid;grid-template-columns:repeat(auto-fill,minmax(104px,1fr));gap:6px;max-height:232px;overflow:auto;padding:2px}
.lkg button{position:relative;display:flex;flex-direction:column;align-items:center;gap:3px;padding:5px 4px;min-width:0;white-space:normal;font-size:12px;line-height:1.25}
.lkg img,.lkg i{width:64px;height:64px;object-fit:contain;display:flex;align-items:center;justify-content:center;font-style:normal;font-size:26px}
.lkg img:not([src]){visibility:hidden}
.lkg span{max-width:100%;overflow:hidden;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;text-align:center;overflow-wrap:anywhere}
#cca-ui .lkg button.on,#cca-ui #cca-chara-res button.on,#cca-ui .cca-likep button.on{background:#2b8f84;border-color:#3db4a6;color:#fff}
#cca-ui .viewer .lkv{position:relative;flex:1;min-width:0;min-height:300px;height:100%}
#cca-ui #cca-chara-res .row{gap:6px;flex-wrap:wrap}
#cca-ui #cca-chara-res .chips{display:flex;flex-wrap:wrap;gap:4px;margin-top:8px}
#cca-ui #cca-chara-res .chips span{padding:1px 9px;border:1px solid var(--line);border-radius:999px;font-size:12px}
#cca-ui #cca-chara-res .sw{display:inline-block;width:20px;height:20px;border-radius:5px;border:1px solid var(--line);vertical-align:middle}
#cca-ui #cca-ui #cca-chara-ai label,#cca-ui #cca-chara-ai.row label{color:var(--text) !important}
#cca-chara-panel{container-type:inline-size}`;

export function initChara(host) {
  h = host;
  h.$("#cca-chara-back").onclick = () => back();
  h.$("#cca-chara-load").onclick = () => openList();
  h.$("#cca-chara-res").onclick = async (e) => {
    const b = e.target.closest("button"); if (!b || b.disabled) return;
    if (b.dataset.v) { view = b.dataset.v; likeView(view); draw(); }
    else if (b.dataset.a === "undo" || b.dataset.a === "redo") likeStep(b.dataset.a === "undo");
    else if (b.dataset.a === "adj") { adj = !adj; draw(); panel(); if (adj) h.$("#cca-sec-audio").scrollIntoView({ behavior: "smooth", block: "nearest" }); }
    else if (b.dataset.a === "keep") await keep(b);
    else if (b.dataset.a === "save") await save(b);
  };
  likeHist(() => { if (active) hist(); });
  // 3D 編集を閉じたら、出していた人物を戻す
  window.addEventListener("cca3d-closed", () => { if (active) back().catch(() => {}); });
}
const sw = (c) => `<i class="sw" data-no-theme style="background:${esc(c)}" title="${esc(c)}"></i>`;
function draw() {
  const box = h.$("#cca-chara-res"); box.classList.toggle("hide", !active); if (!active) { box.innerHTML = ""; return; }
  const ok = !!info;
  box.innerHTML = `<div class="row" style="margin-top:8px"><button data-a="undo" title="${esc(T("調整を1つ前に戻します"))}">${esc(T("戻す"))}</button><button data-a="redo" title="${esc(T("戻した調整を、もう一度行います"))}">${esc(T("やり直す"))}</button>${VIEWS.map(([k, l]) => `<button data-v="${k}" class="${k === view ? "on" : ""}" ${ok ? "" : "disabled"}>${esc(k === "side" && lang() !== "ja" ? "Side" : T(l))}</button>`).join("")}<span class="sp" style="flex:1"></span>
    <button data-a="adj" class="on" ${ok ? "" : "disabled"} title="${esc(T("左の欄に、髪・顔・服などの調整の項目を出します"))}">${esc(T("調整する"))}</button><button data-a="keep" ${ok && !saving ? "" : "disabled"} title="${esc(T("今の調整に名前を付けて残します。左の「一時保存した調整を開く」から、続きを始められます"))}">${esc(T("一時保存"))}</button><button data-a="save" class="${adj ? "pri" : ""}" ${ok && !saving ? "" : "disabled"} title="${esc(T("今の見た目のまま、VRM ファイルで保存します"))}">${esc(T(saving ? "保存しています…" : adj ? "保存" : "このまま保存"))}</button></div>
    ${ok ? `<div class="chips">${info.sum.map((x) => `<span>${esc(x)}</span>`).join("")}</div><div class="row" style="margin-top:6px">${esc(T("髪"))} ${info.hair.map(sw).join("")} ${esc(T("瞳"))} ${info.eye.map(sw).join("")}${info.cloth.length ? ` ${esc(T("服"))} ${info.cloth.map(sw).join("")}` : ""}</div>` : ""}`;
  hist();
}
// 「戻す」「やり直す」を、押せるときだけ押せるようにする
function hist() { const c = likeCan(); for (const k of ["undo", "redo"]) { const b = h.$(`#cca-chara-res [data-a="${k}"]`); if (b) b.disabled = !info || saving || !c[k]; } }
// 左の調整の欄
function panel() {
  const on = active && adj && !!info; h.$("#cca-sec-audio").classList.toggle("hide", !on); h.$("#cca-chara-panel").classList.toggle("hide", !on);
}
export const charaActive = () => active;
export function charaPanelOn() { panel(); }
// 結果の欄に、ほかの結果を出すとき
export function charaOff() { if (!active) return; active = false; likeLeave(); draw(); panel(); h.$("#cca-chara-back").classList.toggle("hide", !likeHas()); }
// 種別が「っぽい子3D」かどうかで、欄を出し入れする
let shown = false;
export function charaRefresh(on, base, pick) {
  h.$("#cca-chara-base").classList.toggle("hide", !on); h.$("#cca-chara-ai").parentElement.classList.toggle("hide", !on);
  if (!on) { if (shown) { shown = false; if (active) h.show(null); } return; }
  h.$("#cca-chara-back").classList.toggle("hide", active || !likeHas());
  if (shown) return; shown = true;
  likeAi(h.$("#cca-chara-ai"));
  likeBase(h.$("#cca-chara-base [data-b]"), h.opts(), base, pick).catch((e) => h.notify(`${T("3D の部品を読み込めませんでした")}: ${e.message}`, "error"));
}
function open() { h.show({ chara: true }); active = true; h.$("#cca-chara-back").classList.add("hide"); const v = h.$("#cca-viewer"); v.classList.add("w3d"); v.innerHTML = `<div class="lkv"></div><div class="v3dh">${esc(T("ドラッグで回転・ホイールで拡大縮小・右ドラッグで移動"))}</div>`; return v.querySelector(".lkv"); }
async function back() { const el = open(); draw(); await likeShow(el, h.$("#cca-chara-panel"), h.opts()); draw(); panel(); h.$("#cca-chara-back").classList.add("hide"); }
export async function charaMake(file, base) {
  info = null; adj = false; view = "face";
  const el = open(); draw(); panel();
  try { info = await likeMake({ file, base, view: el, panel: h.$("#cca-chara-panel"), opts: h.opts() }); }
  finally { draw(); panel(); }
}
// 調整の一時保存と、一覧からの読み込み
async function keep(btn) {
  const name = await prompt(T("この調整の名前"), `${T("キャラ")} ${fmtTime(Date.now() / 1000)}`); if (name == null) return;
  saving = true; draw();
  try { const it = await likeKeep(name.trim(), info); h.notify(T("「{0}」を一時保存しました。左の「一時保存した調整を開く」から開けます", it.name || it.title || fmtTime(it.updated)), "info", null); }
  catch (e) { h.notify(`${T("一時保存できませんでした")}: ${e.message}`, "error", btn); }
  finally { saving = false; view = "face"; draw(); }
}
function openList() {
  openHistory({ kind: "chara", notify: (m, k, el) => h.notify(m, k, el), current: () => "", onOpen: async (e) => {
    const d = e.data, was = active, el = was ? h.$("#cca-viewer .lkv") : open(); if (!was) { info = null; draw(); }
    try { await likeOpen(d, { view: el, panel: h.$("#cca-chara-panel"), opts: h.opts() }); info = { sum: [], hair: [], eye: [], cloth: [], ...(d.info || {}) }; adj = true; view = "face"; }
    finally { draw(); panel(); }
  } });
}
async function save(btn) {
  saving = true; draw();
  try { const j = await likeSave(); h.saved(j); h.notify(`${T("保存しました")}: ${j.path}`, "info", null, { sticky: true, file: { filename: j.filename, subfolder: j.subfolder || "", type: "output" } }); }
  catch (e) { h.notify(`${T("VRM を書き出せませんでした")}: ${e.message}`, "error", btn); }
  finally { saving = false; draw(); }
}
export { likeOn };

import "./cca_dbg.js";
import { api } from "../../scripts/api.js";
import { T, confirm, prompt } from "./cca_i18n.js";
import { openWatermark, watermarkKey } from "./cca_watermark.js";
import { curBrush, newStroke, strokeDab, strokeTo, texMul, setupBrushPanel, BRUSH_CSS, finishStroke, bumpBrushSize } from "./cca_brush.js";
import { frameHlHtml, frameHlCss, bindFrameHl, frameHlPad } from "./cca_framehl.js";
import { rulesHtml, setRule, addRule, SHAPES, shapePath as cutShapePath, PATTERNS, PAT_DEF, PAT_KEYS, patSizeSpace, patFromSizeSpace, featherBase, outlineCanvas, outlineSides, innerOutlineCanvas, nearPathLine, askClose, sideSplitter } from "./cca_shapes.js";
import { setupSections, sectionEditBar, SECTIONS_CSS, cardCss, sideCss, mirrorButtons } from "./cca_sections.js";
import { saveEntry, getEntry, openHistory, historyKey, makeThumb, newSid, fmtTime, fileUrl, HIST_EVERY } from "./cca_history.js";
import { cloneSectionHtml, initClone } from "./cca_clone.js";
import { fontApi } from "./cca_fontslist.js";
import { isZip, zipBlob, readProject, projectPdf } from "./cca_project.js";
import { splitPage } from "./cca_pdfsplit.js";
import { isPdf, pdfToImages, pdfKey, PDF_ACCEPT } from "./cca_pdf.js";
import { buildPdf, pdfFont, plainText } from "./cca_pdftext.js";
import { adjOn, adjSig, adjustCanvas, adjStats, adjPanelHtml, adjPanelCss, bindAdjPanel, syncAdjAll, adjActive, selSig, flattenPath } from "./cca_adjust.js";
import { setDrawPreview } from "./cca_theme.js";
import { keepInPlace, keepTyping, dragPos, BLENDS, blendOf, blendOptions, viewBg, setViewBg, attachDroppers, pickColor, selectKey } from "./cca_text.js";
import { textLayout, textItems, styleSample, drawTextAt, textSectionsHtml, applyTextField, setTextField, sectionCss, bboxHtml, bboxCss, bboxDrag, num as tnum, sec as tsec, STYLE_RESET, STYLE_KEYS,
  clipboard, pickText, isField, isTextField, snapLines, snapMove, snapResize, showSnapGuides, rotatedBounds, lineX, holdShift, enhanceNotes } from "./cca_text.js";

const MAX_UNDO = 30;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const RM = {
  unet: { re: /klein.*4b|4b.*klein/i, not: /9b/i, prefer: /base/i, rec: "flux-2-klein-base-4b-fp8.safetensors", kind: "diffusion_models" },
  lora: { re: /object[-_ ]?remov|kdekt5q7/i, prefer: /kdekt5q7|comfy[-_]?converted/i, rec: "kDEkt5q7tDLKOpQJIVMPx_pytorch_lora_weights_comfy_converted.safetensors", kind: "loras" },
  clip: { re: /qwen_?3_?4b/i, not: /vl/i, rec: "qwen_3_4b.safetensors", kind: "text_encoders" },
  vae: { re: /flux2[-_]vae/i, not: /small/i, rec: "flux2-vae.safetensors", kind: "vae" },
};
const RM_LABEL = { unet: "拡散モデル", lora: "オブジェクト除去 LoRA", clip: "テキストエンコーダー", vae: "VAE" };

let ui = null;
const ovc = (k, d) => { try { return (ui && getComputedStyle(ui).getPropertyValue(`--ov-${k}`).trim()) || d; } catch { return d; } };
let ctx = null;
const st = {
  W: 0, H: 0, layers: [], aimg: null, isel: null,
  source: "", name: "",
  undo: [], redo: [], dirty: false, saved: null,
  tool: "select", snap: true, msel: [], brush: 40, balpha: 100, bhard: 100, bsmooth: 0, bcolor: "#222222", btype: "round", pen: true, penWhat: "both", tol: 32, contig: true, rmMethod: "lama", mzsize: 16, mzmode: "pixel",
  tsel: null, secOpen: {}, styles: null, tplSel: "",
  bg: null, bgp: { thr: 0, grow: 0, feather: 0 },
  view: { z: 1, px: 0, py: 0, k: 1, ox: 0, oy: 0 },
  drag: null, mouse: null, space: false, busy: false,
  out: { fmt: "png", q: 92, dpi: 300, tximg: false, bg: "transparent", color: "#ffffff", name: "" },
  path: null, popt: { color: "#ff3b30", alpha: 1, width: 4, feather: 0 },
  crop: null,
  lcrop: null,
  shapeType: "rect", shapeStyle: loadShapeStyle("shape"), lineStyle: loadShapeStyle("line"),
  tedit: null, blink: true,
  job: null, tmpFiles: [],
  ver: 0,
  hist: { sid: "", ver: -1, timer: null, q: Promise.resolve() },
};
{
  let dirty = false;
  Object.defineProperty(st, "dirty", { get: () => dirty, set: (v) => { dirty = !!v; if (v) st.ver++; }, enumerable: true });
}
const activeImg = () => st.layers.find((l) => l.kind === "image" && l.id === st.aimg) || null;
for (const [k, f] of [["img", "cv"], ["orig", "orig"], ["paint", "paint"]]) {
  Object.defineProperty(st, k, { get: () => activeImg()?.[f] || null, set: (v) => { const L = activeImg(); if (L) L[f] = v; }, enumerable: true });
}
{
  // 画素をその場で描き換えたら増やす番号。その画像にも付けて、ほかの画像の控えは残す
  let n = 0;
  Object.defineProperty(st, "pxv", { get: () => n, set: (v) => { n = v; const c = activeImg()?.cv; if (c) c._pv = (c._pv || 0) + 1; }, enumerable: true });
}
Object.defineProperty(st, "texts", {
  get: () => st.layers.filter((l) => l.kind === "text"),
  set: (arr) => { st.layers = st.layers.filter((l) => l.kind !== "text").concat((arr || []).map((t) => ({ ...t, kind: "text" }))); },
  enumerable: true,
});
const selImage = () => st.layers.find((l) => l.kind === "image" && l.id === st.isel) || null;
const selObj = () => st.layers.find((l) => l.kind !== "text" && l.id === st.isel) || null;
const imageLayers = () => st.layers.filter((l) => l.kind === "image");

function css() {
  if (document.getElementById("cca-imged-style")) return;
  const s = document.createElement("style");
  s.id = "cca-imged-style";
  s.textContent = `${BRUSH_CSS}
#cca-imged{position:fixed;inset:0;z-index:1001;background:#000c;display:none;align-items:center;justify-content:center;
  font:14px/1.5 system-ui,"Segoe UI","Hiragino Sans","Yu Gothic UI",Meiryo,sans-serif;color:#e4e7eb}
#cca-imged.open{display:flex}
#cca-imged .box{background:#1a1e25;border:0;border-radius:0;width:100%;height:100%;display:flex;flex-direction:column}
#cca-imged .hd{display:flex;gap:8px;align-items:center;padding:10px 14px;border-bottom:1px solid #303744;flex-wrap:wrap}
#cca-imged .hd b{font-size:16px}
#cca-imged .hd .nm{color:inherit;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:40vw}
#cca-imged .sp{flex:1}
#cca-imged .main{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1fr) var(--sidew,360px)}
#cca-imged .stage{position:relative;min-width:0;min-height:0;overflow:hidden;background:repeating-conic-gradient(#2a2f37 0% 25%,#1d2128 0% 50%) 50%/20px 20px}
#cca-imged .stage.drop{outline:3px dashed #3db4a6;outline-offset:-6px}
#cca-imged canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none}
#cca-imged .empty{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;color:inherit;cursor:pointer;padding:20px}
#cca-imged .empty b{display:block;font-size:17px;color:inherit;margin-bottom:6px}
#cca-imged .zoomv{position:absolute;right:10px;bottom:8px;background:var(--card,rgba(0,0,0,.7));color:var(--text,#fff);border:1px solid rgba(0,0,0,.35);font-size:12px;line-height:1.5;padding:2px 8px;border-radius:4px;font-variant-numeric:tabular-nums;white-space:pre;pointer-events:none;z-index:20}
#cca-imged .side{border-left:1px solid #303744;overflow-y:auto;padding:10px 12px;display:flex;flex-direction:column;gap:10px;container-type:inline-size}
@media (any-pointer:coarse){
#cca-imged .stage,#cca-imged .stage *:not(textarea):not(input){touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
#cca-imged .hd{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
#cca-imged .cca-split{width:22px;margin-left:-11px;touch-action:none}
}
@media (any-pointer:coarse) and (max-width:1199px){
#cca-imged .hd{padding:6px 10px;gap:6px}
#cca-imged .hd button{padding:4px 9px}
#cca-imged .main{grid-template-columns:minmax(0,1fr) var(--sidew,300px)}
}
#cca-imged section{border:1px solid #303744;border-radius:12px;padding:9px 12px;background:#161a20}
#cca-imged h4{margin:0 0 6px;font-size:14px;color:inherit}
#cca-imged [data-orow][hidden]{display:none}
#cca-imged label.fl>.cca-select-wrap{min-width:0!important;width:100%!important}
#cca-imged .row{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
#cca-imged button{background:#20252e;color:#e4e7eb;border:1px solid #3a4250;border-radius:6px;padding:5px 10px;cursor:pointer;font:inherit;font-size:13px}
#cca-imged button:hover{border-color:#3db4a6}
#cca-imged button.on{background:#2b8f84;border-color:#3db4a6;color:#fff}
#cca-imged button[data-c="snap"].on{background:#3a3417;border-color:#ffd24d;color:#ffe9a3}
#cca-imged button.pri{background:#2b8f84;border-color:#3db4a6;color:#fff;font-weight:700}
#cca-imged button:disabled{opacity:.45;cursor:default}
#cca-imged select{background:#0e1115;color:#e4e7eb;border:1px solid #3a4250;border-radius:6px;padding:5px 8px;font:inherit;font-size:13px;max-width:100%;flex:1;min-width:0}
#cca-imged label.rg{display:grid;grid-template-columns:8em minmax(0,1fr) 4.5em;gap:6px;align-items:center;font-size:13px;color:inherit;margin-top:4px}
#cca-imged label.rg.off{opacity:.45}
#cca-imged label.fl{display:grid;grid-template-columns:9.5em minmax(0,1fr);gap:6px;align-items:center;font-size:13px;color:inherit;margin-top:4px}
#cca-imged input[type=range]{width:100%;accent-color:#3db4a6}
#cca-imged input[type=number]{background:#0e1115;color:#e4e7eb;border:1px solid #3a4250;border-radius:6px;padding:3px 5px;font:inherit;font-size:13px;width:100%;box-sizing:border-box}
#cca-imged .note{font-size:13px;color:inherit;margin-top:4px}
#cca-imged .guide{font-size:13px;margin-top:6px;color:#e8d9b5}
#cca-imged .guide .lead{color:#e8d9b5;background:#231d12;border:1px solid #6b5422;border-radius:6px;padding:6px 8px}
#cca-imged .guide .cca-help button{padding:2px 8px;font-size:12.5px}
#cca-imged .guide .cca-help summary{margin-top:0;color:inherit}
#cca-imged details summary{cursor:pointer;color:inherit;font-size:13px;margin-top:6px}
#cca-imged .busy{position:absolute;left:50%;top:12px;transform:translateX(-50%);background:var(--card,#161a20);color:var(--text,#e8ecf2);border:1px solid var(--border,#303744);box-shadow:0 4px 14px #0005;padding:6px 12px;border-radius:8px;display:none;z-index:3;
  max-width:calc(100% - 24px);box-sizing:border-box}
#cca-imged .busy.on{display:block}
#cca-imged .busy.job{border:1px solid #3db4a6;padding:10px 14px;width:min(440px,calc(100% - 24px));box-shadow:0 8px 24px #000a}
#cca-imged .busy .jt{font-weight:700;color:inherit}
#cca-imged .busy .js{font-size:13px;color:inherit;margin-top:2px}
#cca-imged .busy .jb{height:8px;background:var(--border,#2a2f37);border-radius:4px;overflow:hidden;margin-top:8px;position:relative}
#cca-imged .busy .jb i{display:block;height:100%;background:#3db4a6;width:0;transition:width .4s;position:absolute;left:0;top:0}
#cca-imged .busy .jb.ind i{width:35%;transition:none;animation:cca-imged-ind 1.4s ease-in-out infinite}
@keyframes cca-imged-ind{0%{left:-35%}100%{left:100%}}
#cca-imged .busy .jm{display:flex;justify-content:space-between;gap:8px;font-size:12px;color:inherit;margin-top:4px}
#cca-imged .busy .jm .je{white-space:nowrap}
#cca-imged .busy .jm .jr{text-align:right}
#cca-imged .busy .jc{margin-top:8px}
#cca-imged textarea{background:#0e1115;color:#e4e7eb;border:1px solid #3a4250;border-radius:6px;padding:4px 6px;font:inherit;font-size:13px;width:100%;box-sizing:border-box;min-height:56px;resize:vertical}
#cca-imged input[type=color]{width:100%;height:28px;padding:0;border:1px solid #3a4250;border-radius:6px;background:#0e1115}
#cca-imged .tbox,#cca-imged .obox{position:absolute;display:none;cursor:move;z-index:3}
#cca-imged .stage.spc :is(.obox,.tbox,.cbox,.lcbox),#cca-imged .stage.spc :is(.obox,.tbox,.cbox,.lcbox) *{cursor:grab!important}
#cca-imged .ctxm{position:fixed;z-index:20;display:flex;flex-direction:column;min-width:160px;padding:4px;background:var(--card,#161a20);color:var(--text,#e8ecf2);border:1px solid var(--border,#303744);border-radius:6px;box-shadow:0 8px 24px #000a}
#cca-imged .ctxm button{background:none;color:inherit;border:0;border-radius:4px;padding:6px 14px;text-align:left;cursor:pointer}
#cca-imged .ctxm button:hover{background:#3db4a6;color:#fff}
#cca-imged .cbox{position:absolute;display:none;cursor:move;z-index:4;box-shadow:0 0 0 9999px rgba(0,0,0,.5)}
#cca-imged .cbox .bb{border-color:#ffd24d}
#cca-imged .cbox .bb-h{border-color:#ffd24d}
#cca-imged .cbox .bb-rot,#cca-imged .cbox .bb-stem{display:none}
#cca-imged .lcbox{position:absolute;display:none;cursor:move;z-index:4}
#cca-imged .lcbox .bb{border-color:#ffd24d}
#cca-imged .lcbox .bb-h{border-color:#ffd24d}
#cca-imged .lcbox .bb-rot,#cca-imged .lcbox .bb-stem{display:none}
#cca-imged .selbox{position:absolute;display:none;box-sizing:border-box;z-index:5;pointer-events:none;border:1px dashed var(--accent,#3db4a6);background:color-mix(in srgb,var(--accent,#3db4a6) 16%,transparent)}
#cca-imged .stage.altsel,#cca-imged .stage.altsel *{cursor:default!important}
#cca-imged .dropbox{position:absolute;display:none;box-sizing:border-box;z-index:5;pointer-events:none;border:4px solid var(--accent,#3db4a6);outline:2px solid var(--card,#161a20);background:color-mix(in srgb,var(--accent,#3db4a6) 30%,transparent)}
#cca-imged .lcrop{margin-top:8px;padding-top:6px;border-top:1px solid #303744}
#cca-imged .lcrop .lch{font-size:13px;font-weight:700;color:inherit;margin-bottom:2px}
#cca-imged .ly .ctag{color:#c77dff;font-weight:700}
#cca-imged .cbox .cdim,#cca-imged .lcbox .cdim{position:absolute;left:4px;top:4px;background:#000c;color:#ffd24d;font-size:12px;padding:1px 6px;border-radius:4px;pointer-events:none;white-space:nowrap}
#cca-imged .lylist{display:flex;flex-direction:column;gap:3px;margin:6px 0;max-height:240px;overflow:auto}
#cca-imged .ly{display:flex;gap:6px;align-items:center;padding:3px 6px;border:1px solid #303744;border-radius:6px;background:#13161b;cursor:pointer;font-size:13px}
#cca-imged .ly.sel{border-color:#4f8bff;background:#1a2540}
#cca-imged .ly.dropb{box-shadow:inset 0 2px 0 #3db4a6}
#cca-imged .ly.dropa{box-shadow:inset 0 -2px 0 #3db4a6}
#cca-imged .ly .ln{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#cca-imged .ly .th{width:34px;height:24px;flex:none;border-radius:3px;background:repeating-conic-gradient(#3a3f48 0% 25%,#2a2e35 0% 50%) 0 0/8px 8px;position:static}
#cca-imged .ly .tt{display:inline-flex;align-items:center;justify-content:center;font-weight:700;color:inherit}
#cca-imged .ly .act{font-size:11px;color:#ffd24d;white-space:nowrap}
#cca-imged .obox.locked [data-h]{display:none}
#cca-imged [data-c="lyinsp"].locked,#cca-imged [data-c="txinsp"].locked{opacity:.55;pointer-events:none}
#cca-imged .ly button{padding:0 5px;font-size:12px}
#cca-imged .ly.hid .ln{opacity:.45;text-decoration:line-through}
#cca-imged .lyops{margin-top:4px}
#cca-imged .ly.grp{position:relative}
#cca-imged .ly.grp::before{content:"";position:absolute;left:0;top:4px;bottom:4px;width:3px;background:hsl(var(--g) 70% 60%)}
#cca-imged .ly .gtag{color:hsl(var(--g) 70% 70%);font-weight:700}
#cca-imged .obox.multi .bb-rot,#cca-imged .obox.multi .bb-stem{display:none}
#cca-imged [data-c="msel"]:empty{display:none}
#cca-imged .lyops button{padding:3px 7px;font-size:12px}
#cca-imged .shapes button{padding:4px 7px;font-size:12.5px}
#cca-imged textarea.tedit{position:absolute;left:0;top:0;width:4px;height:20px;min-height:0;padding:0;margin:0;border:0;opacity:0;resize:none;overflow:hidden;
  white-space:pre;font-size:16px;line-height:20px;z-index:6;pointer-events:none;background:transparent;color:transparent;caret-color:transparent}
#cca-imged .g2{display:grid;grid-template-columns:repeat(auto-fill,minmax(16em,1fr));gap:2px 14px}
#cca-imged .g2 label.fl{grid-template-columns:9.5em minmax(0,1fr)}#cca-imged .g2 > button[data-ga=swapfs]{justify-self:start;align-self:center;white-space:nowrap}
#cca-imged [data-c="libgrid"]{display:grid;grid-template-columns:repeat(auto-fill,minmax(72px,1fr));gap:6px;max-height:320px;overflow-y:auto}
#cca-imged [data-c="libgrid"] img{width:100%;aspect-ratio:1;object-fit:contain;cursor:grab}
#cca-imged select[data-c="placepick"]{flex:1 1 100%;min-width:0}
#cca-imged div.fl{font-size:13px;color:inherit}
#cca-imged .g2 > label.fl:has(.cca-cpk),#cca-imged .g2 > label.fl:has(input[type=color]){grid-column:1 / -1;grid-template-columns:9.5em minmax(0,1fr)}
#cca-imged .g2 > label.fl .cca-cpk,#cca-imged .g2 > label.fl > input[type=color]{max-width:14em}
#cca-imged .mnbtn,#cca-imged .mntabs,#cca-imged .mnsplit,#cca-imged .mnout,#cca-imged .mncol{display:none}
#cca-imged.mob .hd .nm{display:none}#cca-imged.mob .mncol{display:inline-flex;align-self:stretch}#cca-imged.mob .mncol .cca-cpk{gap:14px;align-items:center}#cca-imged.mob .mncol .cca-cpk .cca-dropper{align-self:stretch;font-size:13px;padding:0 clamp(10px,3.2vw,20px)}#cca-imged.mob .mnbtn.mnadd{display:none}#cca-imged.mob .main.mnopen .mnbtn.mnadd{display:block}#cca-imged.mob .mnbar{position:absolute;right:10px;bottom:10px;z-index:21;display:flex;gap:8px}#cca-imged.mob .mncol .cca-cpk input[type=color]{flex:none;width:34px;height:34px;min-width:0;padding:0;border-radius:50%;overflow:hidden;-webkit-appearance:none;appearance:none}#cca-imged.mob .mncol input[type=color]::-webkit-color-swatch-wrapper{padding:0}#cca-imged.mob .mncol input[type=color]::-webkit-color-swatch{border-radius:50%}#cca-imged.mob .main[data-tab=out] .mnout{display:flex;flex-wrap:wrap;gap:6px;order:-1}#cca-imged.mob .main[data-tab=out] .mnout.mnfoot{order:998}#cca-imged.mob .mnout button{flex:1 1 auto;padding:8px 6px}#cca-imged.mob .main{grid-template-columns:minmax(0,1fr)!important;grid-template-rows:minmax(0,1fr) auto}#cca-imged.mob .cca-split,#cca-imged.mob .zoomv,#cca-imged.mob .secbar{display:none!important}#cca-imged.mob .mnbtn{display:block;padding:8px 20px;font-size:14px;border-radius:18px}#cca-imged.mob .side{display:none;border-left:0;border-top:1px solid #303744}#cca-imged.mob .main.mnopen{display:flex;flex-direction:column}#cca-imged.mob .main.mnopen .stage{flex:1 1 0}#cca-imged.mob .main.mnopen .side{display:flex;flex:0 1 var(--sideh,50%);min-height:0}#cca-imged.mob .main.mnopen .mnsplit{display:flex;flex:none;height:22px;align-items:center;justify-content:center;cursor:row-resize;touch-action:none;background:var(--card,#161a20);border-top:1px solid var(--border,#303744)}#cca-imged.mob .mnsplit::before{content:"";width:48px;height:5px;border-radius:3px;background:var(--border,#3a4250)}#cca-imged.mob .mntabs{display:flex;gap:4px;order:-1;position:sticky;top:-10px;z-index:5;padding:4px 0;background:var(--card,#161a20)}#cca-imged.mob .mntabs button{flex:1;min-width:0;padding:8px 2px;font-size:13px}#cca-imged.mob .mntabs button.on{background:var(--accent,#3db4a6);color:#fff}#cca-imged.mob .side section[data-sec]{display:none}#cca-imged.mob .main[data-tab=tools] .side section[data-sec=tools],#cca-imged.mob .main[data-tab=layers] .side section[data-sec=layers],#cca-imged.mob .main[data-tab=layers] .side section[data-sec=text],#cca-imged.mob .main[data-tab=layers] .side section[data-sec=shapes],#cca-imged.mob .main[data-tab=adjust] .side section[data-sec=adjust],#cca-imged.mob .main[data-tab=adjust] .side section[data-sec=bg],#cca-imged.mob .main[data-tab=adjust] .side section[data-sec=remove],#cca-imged.mob .main[data-tab=adjust] .side section[data-sec=clone],#cca-imged.mob .main[data-tab=out] .side section[data-sec=canvas],#cca-imged.mob .main[data-tab=out] .side section[data-sec=watermark],#cca-imged.mob .main[data-tab=out] .side section[data-sec=output]{display:block!important}
@media (max-width:430px){#cca-imged .hd button{padding-left:5px;padding-right:5px}}
#cca-imged input[type=text]{background:#0e1115;color:#e4e7eb;border:1px solid #3a4250;border-radius:6px;padding:3px 6px;font:inherit;font-size:13px;width:100%;box-sizing:border-box}
#cca-imged .tlist{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px}
#cca-imged .tlist button{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
${sectionCss("#cca-imged")}
${adjPanelCss("#cca-imged")}
${frameHlCss("#cca-imged")}
${bboxCss("#cca-imged")}
${SECTIONS_CSS("#cca-imged")}
${cardCss("#cca-imged .side", "> section[data-sec]", { image: "blue", layers: "teal", canvas: "cyan", output: "yellow", shapes: "pink", text: "orange", watermark: "lime", tools: "purple", bg: "red", remove: "red" })}
#cca-imged .secbar{gap:6px;order:999;margin-top:6px}${sideCss("#cca-imged", "360px", ":not(.mob)")}
@container (max-width:300px){#cca-imged label.rg,#cca-imged label.fl{display:flex;flex-wrap:wrap;gap:2px 6px}#cca-imged label.rg::before,#cca-imged label.fl::before{content:"";order:1;flex-basis:100%;height:0}#cca-imged label.rg>*,#cca-imged label.fl>*{order:2}#cca-imged label.rg>input[type=range]{flex:1 1 0;min-width:0}#cca-imged label.rg>input:not([type=range]){width:4.5em}#cca-imged label.fl>*{flex:1 1 100%;min-width:0}}
#cca-imged .secbar button{font-size:12px;padding:3px 8px}
`;
  document.head.appendChild(s);
}

const range = (k, label, min, max, step, val, extra = "") => `<label class="rg" data-rg="${k}" ${extra}>${label}<input type="range" data-c="${k}" min="${min}" max="${max}" step="${step}" value="${val}"><input type="number" data-n="${k}" min="${min}" max="${max}" step="${step}" value="${val}"></label>`;
const wandOpts = (id, hid = "") => `<div data-wand="${id}" ${hid}>
          ${range("tol", "似た色の幅", 0, 160, 1, 32)}
          <div class="note">「似た色の幅」は、「色で抜く」でクリックしたときに使います。変えたあとは、もう一度クリックして再処理してください(すでに抜いた所は変わりません。やり直すときは Ctrl+Z で戻してからクリックします)。</div>
          <label class="row" style="margin-top:4px;font-size:13px;flex-wrap:nowrap;align-items:flex-start"><input type="checkbox" data-c="contig" checked style="margin-top:3px"> <span>つながっている所だけ(「色で抜く」)</span></label></div>`;

function build() {
  css();
  ui = document.createElement("div");
  ui.id = "cca-imged";
  ui.tabIndex = -1;
  ui.innerHTML = `<div class="box">
    <div class="hd"><b>画像編集</b><span class="nm" data-c="name"></span><span class="mncol"><input type="color" data-c="bcolor2" value="#222222" title="ブラシの色" aria-label="ブラシの色"></span><span class="sp"></span>
      <button data-c="undo" title="元に戻す(Ctrl+Z)" disabled>↶ 元に戻す</button>
      <button data-c="redo" title="やり直す(Ctrl+Y)" disabled>↷ やり直す</button>
      <button data-c="hsave" title="今の編集(文字のレイヤーも)を一時保存します(Ctrl+S)。🕘 履歴から開き直せます" disabled>📌 一時保存</button>
      <button data-c="hist" title="一時保存・自動保存した編集を開き直します">🕘 履歴</button>
      <button class="pri" data-c="save" title="生成パネルの「画像の保存先」と同じフォルダ(output の中)に「元の名前_edit.png」で保存します(同じ名前があれば _edit_1、_edit_2 …)" disabled>💾 保存</button>
      <button data-c="download" title="パソコンに「元の名前_edit.png」でダウンロードします" disabled>⬇ ダウンロード</button>
      <button data-c="copyimg" title="今の見た目をそのまま、画像としてクリップボードにコピーします(PNG)" disabled>📝クリップボードにコピー</button>
      <button data-c="use" title="保存してから入力画像1にします" disabled>入力画像1に使う</button>
      <button class="pri" data-c="apply" hidden title="保存せずに、この画像を文章編集のフリーページに入れて戻ります" disabled>文章編集に適用</button>
      <button data-c="close">閉じる</button></div>
    <div class="main">
      <div class="stage"><canvas></canvas><div class="obox" data-c="ibox"></div><div class="cbox" data-c="cbox"></div><div class="lcbox" data-c="lcbox"></div><div class="dropbox" data-c="dropbox"></div><div class="selbox" data-c="selbox"></div><textarea class="tedit" data-c="tedit" spellcheck="false" autocomplete="off" aria-label="文字"></textarea><div class="tbox" data-c="tbox"></div>
        <div class="empty" data-c="empty"><div><b>画像を選んでください</b>ここをクリックして選ぶか、画像をドラッグ&ドロップします。コピーした画像は Ctrl+V で貼り付けられます。
          前の作業は、上の「🕘 履歴」から開き直せます。</div></div>
        <div class="busy"></div><div class="zoomv" data-c="zoomv"></div><div class="mnbar"><button type="button" class="mnbtn mnadd" data-c="mnadd">画像挿入</button><button type="button" class="mnbtn" data-c="mnbtn">メニュー</button></div></div>
      <div class="side">
        <div class="mntabs" data-c="mntabs"><button type="button" data-tab="tools">ツール</button><button type="button" data-tab="layers">レイヤー</button><button type="button" data-tab="adjust">補正</button><button type="button" data-tab="out">出力</button></div>
        <div class="mnout" data-c="mnout"></div><div class="mnout mnfoot" data-c="mnfoot"></div>
<div class="row secbar" data-c="secbar"></div>
        <section data-sec="tools"><h4>ツール</h4>
          <div class="row">
            <button data-tool="select" class="on" title="押したレイヤー(画像・文字)を選び、枠で動かす・大きさ・回転を変える">↖ 選択</button>
            <button data-tool="pan" title="ドラッグで画面を動かす、ホイールで拡大・縮小">✋ 移動</button>
            <button data-c="snap" class="on" title="動かす・大きさを変えるとき、キャンバスやほかのレイヤーの端・真ん中にそろえる(Alt を押しながらドラッグすると、そろえない)">🧲 スナップ</button>
            <button data-tool="wand" title="クリックした所と似た色を透明にする">色で抜く</button>
            <button data-tool="erase" title="なぞった所を透明にする">消しゴム</button>
            <button data-tool="restore" title="なぞった所を開いたときの画像に戻す">戻すブラシ</button>
            <button data-tool="mosaic" title="なぞった所をモザイク(またはぼかし)にする">▦ モザイク</button>
            <button data-tool="paint" title="なぞった所に色を塗ります(ペンタブの筆圧も使えます)">お絵描き</button>
            <button data-tool="text" title="クリックした所に文字を入れる。文字を押すと選べます">T 文字</button>
            <button data-tool="path" title="クリックで点を置いてパスを作ります(Alt + クリックで曲線)。内側・外側の削除・モザイク、塗りつぶし、線の描画ができます">✒ パスを編集</button>
            <button data-tool="msrect" title="ドラッグで四角く範囲を選びます(Shift で正方形)。切り抜いて移動・コピー・削除・モザイク・塗りつぶしができます">四角で選択</button>
            <button data-tool="msell" title="ドラッグで円形に範囲を選びます(Shift で正円)。切り抜いて移動・コピー・削除・モザイク・塗りつぶしができます">円で選択</button>
          </div>
          ${range("brush", "ブラシの太さ", 2, 400, 1, 40)}
          ${range("balpha", "アルファ値(%)", 1, 100, 1, 100)}
          ${range("bhard", "ブラシの硬さ(%)", 0, 100, 1, 100)}
          <div data-c="paintopts" hidden>
            <div class="row"><button data-pm="paint" class="on" title="描きます(B)">ブラシ</button><button data-pm="erase" title="選んでいるブラシの形で消します(E)。ペンタブのペンの消しゴム側でも消せます">消しゴム</button></div>
            <label class="fl">ブラシの色<input type="color" data-c="bcolor" value="#222222"></label>
            <div data-c="bpanel"></div>
          </div>
          ${wandOpts("tool", "hidden")}
          <div data-c="penopts" hidden>
            <label class="row" style="font-size:13px"><input type="checkbox" data-c="pen"> ペンタブモード(筆圧を使う)</label>
            <label class="fl">筆圧で変えるもの<select data-c="penwhat"><option value="both">太さと濃さ</option><option value="size">太さ</option><option value="alpha">濃さ</option></select></label>
          </div>
          <div data-c="mzopts" hidden>
            <label class="fl">モザイクの種類<select data-c="mzmode"><option value="pixel">モザイク(ブロック)</option><option value="blur">ぼかし</option></select></label>
            ${range("mzsize", "モザイクの大きさ(px)", 2, 200, 1, 16)}
          </div>
          <div data-c="pathopts" hidden>
            <div class="row"><button data-c="pathcut" title="作業中の画像の、選んだ範囲(パスの内側)を切り抜いて新しいレイヤーにします。そのままドラッグで動かせます(Ctrl+X で切り取り)">切り抜いて移動</button><button data-c="pathcopy" title="作業中の画像の、選んだ範囲(パスの内側)をコピーして新しいレイヤーにします(Ctrl+C でコピー、Ctrl+V で同じ位置に貼り付け)">コピーして新しいレイヤー</button></div>
            <div class="row"><button data-c="pathin" title="作業中の画像の、パスの内側を透明にします">✂ 内側を削除</button><button data-c="pathout" title="作業中の画像の、パスの外側を透明にします">✂ 外側を削除</button></div>
            <div class="row"><button data-c="pathmzin" title="作業中の画像の、パスの内側をモザイク(またはぼかし)にします">▦ 内側をモザイク</button><button data-c="pathmzout" title="作業中の画像の、パスの外側をモザイク(またはぼかし)にします">▦ 外側をモザイク</button></div>
            <div class="row"><button data-c="pathselin" title="作業中の画像の、パスの内側を「範囲を選ぶ」に入れます(色・明るさの補正を、その範囲だけに掛けます)">内側を選ぶ</button><button data-c="pathselout" title="作業中の画像の、パスの外側を「範囲を選ぶ」に入れます(色・明るさの補正を、その範囲だけに掛けます)">外側を選ぶ</button></div>
            <div class="row"><button data-c="pathfill" title="パスの内側を選んだ色で塗りつぶし、新しいレイヤーとして追加します">■ 塗りつぶし</button><button data-c="pathline" title="パスに沿った線を、新しいレイヤーとして追加します(閉じたパスは 1 周)">〰 線を描画</button></div>
            <label class="fl">色<input type="color" data-c="pcolor" value="#ff3b30"></label>
            ${range("palpha", "不透明度(%)", 1, 100, 1, 100)}
            ${range("pwidth", "線の太さ(px)", 1, 200, 1, 4)}
            ${range("pfeather", "削除・モザイクのときの境目のぼかし(px)", 0, 100, 1, 0)}
            <div class="row" style="margin-top:4px"><button data-c="pathback" title="Backspace">最後の点を削除</button><button data-c="pathclear" title="Esc">パスをクリア</button></div>
          </div>
          <div class="note" data-c="toolnote"></div></section>
        <section data-sec="layers" data-c="lysec"><h4>レイヤー</h4>
          <div class="row"><select data-c="placepick" title="ライブラリの画像を選んで、新しいレイヤーとして挿入します(何も開いていなければ、その画像で開きます)"></select><button data-c="placerf" title="保存先(output)と input のファイルの一覧を読み直して、最新にします">更新</button><button data-c="placeup" title="パソコンの画像を選んで、新しいレイヤーとして挿入します(何も開いていなければ、その画像で開きます)">＋ 画像を挿入</button><button data-c="newlayer" title="何も描かれていない透明なレイヤーを追加します(お絵描きなどに使います)">＋ 新規レイヤー</button></div>
          <div class="lylist" data-c="lylist"></div>
          <div class="row lyops"><button data-lo="top" title="いちばん前へ">⏫ 一番前</button><button data-lo="up" title="1 つ前へ">前へ</button><button data-lo="down" title="1 つ後ろへ">後ろへ</button><button data-lo="bottom" title="いちばん後ろへ">⏬ 一番後ろ</button>
            <button data-lo="dup" title="複製(Ctrl+C → Ctrl+V でも)">⧉ 複製</button><button data-lo="lock" title="ロックすると、画面の上で選ぶ・動かす・変える・消すができなくなります(一覧からは選べます)">ロック</button><button data-lo="del" title="消す(Delete)">🗑 消す</button>
            <button data-lo="group" title="選んだレイヤーをグループにする(Ctrl+G)。Shift / Ctrl を押しながら押すと、いくつも選べます">⛓ グループ</button><button data-lo="ungroup" title="グループを解く(Ctrl+Shift+G)">解く</button></div>
          <div class="note" data-c="msel"></div>
          <div data-c="lyinsp"></div>
          <div data-c="lyclip"></div>
          <div class="note">一覧の上にあるレイヤーほど前に描きます(ドラッグで並べ替え)。画像を開いているときは、画面へのドラッグ&ドロップ・Ctrl+V で画像を挿入できます。消しゴム・背景を消す・オブジェクト除去などは「✎ 作業中」の画像に掛かります(画像を押すと作業中になります)。</div></section>
        <section data-sec="text" data-c="txsec"><h4>文字</h4>
          <div class="row"><button data-c="txadd" title="画像の真ん中に文字を入れます(「T 文字」ツールで、クリックした所にも入れられます)">＋ 文字を入れる</button>
            <button data-c="txflat" title="選んでいる文字を、下の画像に描き込みます(何も選んでいなければ全部。元に戻せます)。保存・ダウンロードのときも描き込みます">✔ 画像に描き込む</button></div>
          <div class="note">PDF: 「書き出し」の「文字を画像にする」がオフのときは、文字を文字のまま入れます。フォントを PDF の中に埋め込むので、開く側の端末にフォントがなくても崩れません。埋め込めないフォントのときは、その文字だけ画像にします。ここで画像に描き込んだ文字は画素になるので、拡大するとギザギザになります。</div>
          <div class="tlist" data-c="tlist"></div>
          <div data-c="txinsp"></div></section>
        <section class="sec-folded" data-sec="shapes" data-c="shsec"><h4>図形</h4>
          <div class="row shapes">
            <button data-shape="rect" title="四角">▭ 四角</button><button data-shape="rrect" title="角の丸い四角">▢ 角丸</button><button data-shape="ellipse" title="丸(楕円)">◯ 丸</button>
            <button data-shape="tri" title="三角">△ 三角</button><button data-shape="line" title="線">╱ 線</button><button data-shape="arrow" title="矢印">→ 矢印</button>
            <button data-shape="pen" title="手書きの線(なぞった線が 1 つのレイヤーになります)">✎ ペン</button>
            <button data-tool="path" title="クリックで点を置いてパスを作ります(Alt + クリックで曲線)。内側・外側の削除・モザイク、塗りつぶし、線の描画ができます">✒ パスを編集</button></div>
          <div class="note">形を選んで、画面の上をドラッグすると、その大きさで置きます(Shift で正方形・正円・15 度ずつ)。クリックだけなら決まった大きさで置きます。置いたあとは「↖ 選択」で動かす・大きさ・色を変えられます。</div></section>
        <section class="sec-folded" data-sec="bg"><h4>背景を透明にする</h4>
          <div class="row"><button data-c="bg">背景を自動で消す</button></div>
          ${range("thr", "しきい値", 0, 100, 1, 0, 'class="rg off"')}
          ${range("grow", "縮める・広げる", -40, 40, 1, 0, 'class="rg off"')}
          ${range("feather", "縁のぼかし", 0, 40, 1, 0, 'class="rg off"')}
          <div class="note" data-c="bgnote">「背景を自動で消す」のあと、しきい値(上げると薄い所も消える)・縮める/広げる(px)・縁のぼかし(px)で縁を調整できます。パス・四角・円で範囲を囲んでいるときは、その内側だけを消します(範囲を外すには Esc か「パスをクリア」)。</div>
          <div class="guide" data-c="bgguide" hidden></div>
          <div class="row" style="margin-top:6px"><button data-tool="wand" title="クリックした所と似た色を透明にする">色で抜く</button></div>
          ${wandOpts("bg")}</section>
        <section class="sec-folded" data-sec="remove"><h4>修正ブラシ</h4>
          <div class="row"><button data-tool="remove" title="消したい部分を塗る(「塗った所を消す」で消える)">🖌 塗る</button>
            <button data-tool="rmerase" title="除去範囲の塗りを、なぞった所だけ消します(塗りすぎた所を戻す)">🧽 塗りを消す</button>
            <label class="row" style="font-size:13px;gap:4px" title="塗る・塗りを消すブラシの太さ(画像の px)">太さ <input type="number" data-c="rmbrush" min="2" max="400" step="1" value="40" style="width:5em"></label></div>
          <label class="fl" style="display:none">方法<select data-c="rmmethod">
            <option value="lama">軽い(LaMa・約 200MB)</option>
            <option value="flux">きれい(FLUX.2 Klein・重い)</option>
            <option value="basic">モデルを使わない(まわりから埋める)</option></select></label>
          <div data-c="rmfillbox"><label class="fl">埋め方<select data-c="rmfill">
            <option value="patch">近くの模様をコピー</option>
            <option value="stretch">引き伸ばして埋める</option></select></label>
            ${range("rmrange", "参照する範囲(px)", 8, 300, 1, 60)}</div>
          <div class="note" data-c="rmnote"></div>
          <div data-c="rmoncebox"><label class="row" title="塗って筆を離すたびに、その場で消します(「塗った所を消す」を押さなくても反映されます)。Ctrl+Z で 1 筆ずつ戻せます" style="margin-top:4px;font-size:13px;flex-wrap:nowrap;align-items:flex-start"><input type="checkbox" data-c="rmonce" style="margin-top:3px"> <span>1筆ごとに反映する(塗って離すとすぐ消える)</span></label></div>
          <div class="row" style="margin-top:6px"><button class="pri" data-c="rm">塗った所を消す</button><button data-c="rmclear" title="除去範囲の塗りを全部消します(元に戻せます)">塗りを全部消す</button>
            <label class="row" title="塗りの見える色です(画像に似た色があって見えにくいときに変えます。消す処理には関係しません)" style="margin-left:auto;font-size:13px">塗りの色 <input type="color" data-c="maskcolor"></label></div>
          <div class="guide" data-c="rmguide" hidden></div>
          <details data-c="rmlama"><summary>使うモデル・設定</summary>
            <label class="fl">モデル<select data-c="lamamodel"></select></label>
            ${range("lamagrow", "塗りを広げる(px)", 0, 64, 1, 8)}
            ${range("lamafeather", "縁のぼかし(px)", 0, 64, 1, 3)}
            ${range("lamacolor", "色を周りに合わせる(%)", 0, 100, 5, 100)}
            ${range("lamaside", "作業の大きさ(長い辺 px)", 256, 4096, 8, 1024)}
            <div class="note">塗った所を少し広げてから埋めます(消し残しの縁を防ぐ)。「色を周りに合わせる」は、埋めた所の色あせ・色ずれを、塗っていない所の色に合わせて直します。
              作業の大きさを上げると細かくなりますが、遅くなり、メモリも使います。ライセンス: LaMa は Apache-2.0(商用可)。</div>
          </details>
          <details data-c="rmset"><summary>使うモデル・設定</summary>
            <label class="fl">拡散モデル<select data-rm="unet"></select></label>
            <label class="fl">オブジェクト除去 LoRA<select data-rm="lora"></select></label>
            <label class="fl">テキストエンコーダー<select data-rm="clip"></select></label>
            <label class="fl">VAE<select data-rm="vae"></select></label>
            ${range("rmstr", "LoRA の強さ", 0, 2, 0.05, 1.1)}
            ${range("rmsteps", "ステップ数", 1, 50, 1, 20)}
            ${range("rmcfg", "CFG", 1, 10, 0.5, 5)}
            <label class="fl" title="-1 にすると毎回変わります(同じ数にすると、同じ結果をもう一度作れます)">シード<input type="number" data-c="rmseed" min="-1" max="4294967295" step="1" value="-1"></label>
            ${range("rmmp", "作業の大きさ(MP)", 0.25, 4, 0.05, 1)}
            <label class="fl">差し替える範囲<select data-c="rmarea">
              <option value="paint">塗った所(少し広げる)</option><option value="box">塗った所を囲む四角全体</option></select></label>
            ${range("rmgrow", "塗りを広げる(px)", 0, 128, 1, 12)}
            ${range("rmfeather", "縁のぼかし(px)", 0, 128, 1, 8)}
            ${range("rmcolor", "色を周りに合わせる(%)", 0, 100, 5, 100)}
            <div class="note">作り直すのは塗った所を囲む四角のまわりです。「差し替える範囲」を「塗った所」にすると、塗った所(広げた分も)だけを入れ替え、ほかは元の画素のままです。
              「色を周りに合わせる」は、作り直した所の色あせ・色ずれを、塗っていない所の色に合わせて直します(0% で直さない)。
              作業の大きさ(MP = 百万画素)を上げると細かくなりますが、遅くなり、メモリも使います。</div>
            <div class="note">ライセンス: FLUX.2 Klein 4B・オブジェクト除去 LoRA(fal)とも Apache-2.0(商用可)。</div>
          </details></section>
        ${cloneSectionHtml(range)}
        <section data-sec="adjust"><h4>色・明るさの補正</h4><div data-c="adjbox"></div></section>
        <section class="sec-folded" data-sec="canvas" data-c="cvsec"><h4>キャンバスサイズ(出力サイズ)</h4>
          <div class="note" data-c="cvinfo"></div>
          <div class="g2"><label class="fl">幅(px)<input type="number" data-cv="w" min="1" max="16384" step="1"></label>
            <label class="fl">高さ(px)<input type="number" data-cv="h" min="1" max="16384" step="1"></label></div>
          <label class="row" style="font-size:13px"><input type="checkbox" data-cv="keep" checked> <span>縦横比を保つ</span></label>
          <div class="row" style="margin-top:4px"><label class="row" style="font-size:13px">倍率 <input type="number" data-cv="pct" min="1" max="1000" step="1" value="100" style="width:5.5em"> %</label>
            <button class="pri" data-ca="resize" title="キャンバスを、置いたレイヤーごと拡大・縮小します(元に戻せます)">リサイズ</button></div>
          <div class="row" style="margin-top:6px"><button data-ca="crop" title="枠で、書き出す範囲(キャンバスの大きさ)を決めます。レイヤーは切らずに残り、キャンバスからはみ出た所は書き出されません。外まで広げると余白になります">▭ 範囲で指定…</button>
            <button data-ca="fitall" title="置いたレイヤーがすべて入る大きさに、キャンバスを広げる / 狭める">全部が入る大きさに</button></div>
          <label class="fl" title="透明な所の見え方です(書き出す画像には関係しません。書き出しの背景は「書き出し」で選びます)">背景の表示<span class="row" style="flex-wrap:nowrap;gap:6px;min-width:0">
            <select data-c="vbg" style="flex:1;min-width:0"><option value="checker">透明柄</option><option value="white">白</option><option value="black">黒</option><option value="color">色を選ぶ</option></select>
            <input type="color" data-c="vbgc" style="width:3em"></span></label>
          ${frameHlHtml()}
          <div data-c="cropbar" hidden>
            <label class="fl">比率<select data-cv="ratio"><option value="free">自由</option><option value="orig">今のキャンバスと同じ</option>
              <option value="1:1">1:1(正方形)</option><option value="4:3">4:3</option><option value="3:4">3:4</option><option value="3:2">3:2</option><option value="2:3">2:3</option>
              <option value="16:9">16:9</option><option value="9:16">9:16</option></select></label>
            <div class="g2"><label class="fl">左(px)<input type="number" data-cr="x" step="1"></label><label class="fl">上(px)<input type="number" data-cr="y" step="1"></label>
              <label class="fl">幅(px)<input type="number" data-cr="w" min="1" step="1"></label><label class="fl">高さ(px)<input type="number" data-cr="h" min="1" step="1"></label></div>
            <div class="row" style="margin-top:4px"><button class="pri" data-ca="cropok">この大きさにする</button><button data-ca="cropno">やめる</button></div>
            <div class="note">枠の中をドラッグで動かし、角・辺で大きさを変えます(Shift で比率をそのまま)。レイヤーは切らずに残り、キャンバスからはみ出た所は書き出されません。キャンバスの外まで広げると、そこは余白(書き出しの背景)になります。Enter で決定、Esc でやめます。</div>
          </div></section>
        <section class="sec-folded" data-sec="library"><h4>ライブラリ</h4>
          <div class="note">画像をアートボードへドラッグ&ドロップします。画像のレイヤーの上に落とすと、枠に合わせて切り抜いて差し替えます。</div>
          <div data-c="libgrid"></div></section>
        <section class="sec-folded" data-sec="watermark"><h4>透かし</h4>
          <div class="row"><button data-c="wm" title="登録した透かし画像(ロゴなど)を、右下・左下・右上・左上・真ん中に入れます">💧 透かしを入れる…</button></div>
          <div class="note">透かしの画像を登録しておき、置く所・大きさ(画像に対しての %)・余白・不透明度を決めて「透かし追加」で入れます。</div></section>
        <section class="sec-folded" data-sec="output" data-c="outsec"><h4>書き出し(保存・ダウンロード)</h4>
          <label class="fl">形式<select data-o="fmt"><option value="png">PNG(劣化なし・透明も)</option><option value="jpeg">JPEG(小さい・透明なし)</option><option value="webp">WebP(小さい・透明も)</option><option value="pdf">PDF(1 ページ・印刷や配布に)</option><option value="svg">SVG(図形はベクターのまま)</option></select></label>
          <label class="fl" data-orow="dpi">解像度<select data-o="dpi"><option value="96">96 dpi(元の画素数)</option><option value="150">150 dpi</option><option value="300">300 dpi</option><option value="600">600 dpi</option></select></label>
          <label class="row" data-orow="tximg" style="font-size:13px;margin-top:4px"><input type="checkbox" data-o="tximg"> <span>文字を画像にする</span></label>
          <label class="fl" data-orow="q">画質(%)<input type="number" data-o="q" min="1" max="100" step="1"></label>
          <label class="fl">背景<select data-o="bg"><option value="transparent">透明</option><option value="white">白</option><option value="black">黒</option><option value="color">色を選ぶ</option></select></label>
          <label class="fl" data-orow="color">背景の色<input type="color" data-o="color"></label>
          <label class="fl">ファイル名<input type="text" data-o="name" maxlength="120"></label>
          <div class="row" data-c="outbtns" style="margin-top:8px"></div>
          <div class="note" data-c="outnote"></div></section>
        <section class="sec-folded" data-sec="ccafile"><h4>CCA構造のファイルを出力する</h4>
          <div class="row"><label><input type="radio" name="cca-file" value="pdf" checked> PDF</label><label><input type="radio" name="cca-file" value="zip"> ZIP</label>
          <button data-c="ccaout">出力</button></div>
          <div class="note">レイヤー・画像・文字・フォントをまとめて入れます。CCA の画像編集で読み込むと、同じ状態で編集できます。</div></section>
      </div>
    </div></div>`;
  document.body.appendChild(ui);
  bind();
  enhanceNotes(ui);
}

const $ = (sel) => ui.querySelector(sel);
const $$ = (sel) => [...ui.querySelectorAll(sel)];
const BUSY_KEYS = ["save", "download", "copyimg", "use", "apply", "bg", "rm", "rmclear", "wm", "txadd", "hsave"];
function busy(text) {
  st.busy = !!text;
  const b = $(".busy");
  if (!st.job) { b.classList.remove("job"); b.textContent = text || ""; }
  b.classList.toggle("on", !!text);
  if (text) { for (const k of BUSY_KEYS) { const el = $(`[data-c="${k}"]`); if (el) el.disabled = true; } }
  else refresh();
}

// ---------------------------------------------------------------- SVG -> path layers (vector shapes that can be moved, resized and recolored one by one)
const SVG_MAX_SHAPES = 5000;
const SVG_NS = "http://www.w3.org/2000/svg", XLINK_NS = "http://www.w3.org/1999/xlink";
const isSvgValue = (v) => /\.svg(?![a-z0-9_])/i.test(String(v || ""));
function arcCubics(x1, y1, rx, ry, ang, fa, fs, x2, y2) {
  rx = Math.abs(rx); ry = Math.abs(ry);
  if (!rx || !ry || (x1 === x2 && y1 === y2)) return null;
  const phi = (ang * Math.PI) / 180, cs = Math.cos(phi), sn = Math.sin(phi);
  const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2, xp = cs * dx + sn * dy, yp = -sn * dx + cs * dy;
  const lam = (xp * xp) / (rx * rx) + (yp * yp) / (ry * ry);
  if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
  const den = rx * rx * yp * yp + ry * ry * xp * xp;
  let co = Math.sqrt(Math.max(0, (rx * rx * ry * ry - den) / den));
  if (fa === fs) co = -co;
  const cxp = (co * rx * yp) / ry, cyp = (-co * ry * xp) / rx;
  const cx = cs * cxp - sn * cyp + (x1 + x2) / 2, cy = sn * cxp + cs * cyp + (y1 + y2) / 2;
  const angle = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const t1 = angle(1, 0, (xp - cxp) / rx, (yp - cyp) / ry);
  let dt = angle((xp - cxp) / rx, (yp - cyp) / ry, (-xp - cxp) / rx, (-yp - cyp) / ry);
  if (!fs && dt > 0) dt -= 2 * Math.PI; else if (fs && dt < 0) dt += 2 * Math.PI;
  const n = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2) - 1e-9)), d = dt / n, kk = (4 / 3) * Math.tan(d / 4);
  const pt = (t) => [cx + rx * Math.cos(t) * cs - ry * Math.sin(t) * sn, cy + rx * Math.cos(t) * sn + ry * Math.sin(t) * cs];
  const dv = (t) => [-rx * Math.sin(t) * cs - ry * Math.cos(t) * sn, -rx * Math.sin(t) * sn + ry * Math.cos(t) * cs];
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = t1 + i * d, b = a + d, p0 = pt(a), p1 = pt(b), d0 = dv(a), d1 = dv(b);
    out.push([p0[0] + kk * d0[0], p0[1] + kk * d0[1], p1[0] - kk * d1[0], p1[1] - kk * d1[1], i === n - 1 ? x2 : p1[0], i === n - 1 ? y2 : p1[1]]);
  }
  return out;
}
// the "d" of a <path> -> sub paths of points with Bezier handles ({x, y, hi: incoming handle, ho: outgoing handle})
function svgPathSubs(d) {
  const s = String(d || "");
  let i = 0;
  const sep = () => { while (i < s.length && /[\s,]/.test(s[i])) i++; };
  const NUM = /[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:[eE][-+]?\d+)?/y;
  const num = () => { sep(); NUM.lastIndex = i; const m = NUM.exec(s); if (!m) throw new Error("number"); i = NUM.lastIndex; return +m[0]; };
  const flag = () => { sep(); const c = s[i++]; if (c !== "0" && c !== "1") throw new Error("flag"); return c === "1"; };
  const subs = [];
  let cur = null, x = 0, y = 0, sx = 0, sy = 0, lc = null, lq = null, cmd = "", pc = "";
  const start = (nx, ny) => { cur = { pts: [{ x: nx, y: ny }], closed: false }; subs.push(cur); };
  const last = () => cur.pts[cur.pts.length - 1];
  const line = (nx, ny) => { if (!cur) start(x, y); cur.pts.push({ x: nx, y: ny }); x = nx; y = ny; };
  const cubic = (c1x, c1y, c2x, c2y, nx, ny) => {
    if (!cur) start(x, y);
    const p = last();
    p.ho = [c1x - p.x, c1y - p.y];
    cur.pts.push({ x: nx, y: ny, hi: [c2x - nx, c2y - ny] });
    x = nx; y = ny; lc = [c2x, c2y];
  };
  try {
    for (;;) {
      sep();
      if (i >= s.length) break;
      if (/[A-Za-z]/.test(s[i])) cmd = s[i++];
      else if (!cmd) break;
      const C = cmd.toUpperCase(), rel = cmd !== C, ox = rel ? x : 0, oy = rel ? y : 0;
      if (C === "Z") {
        if (cur) {
          cur.closed = true;
          const a = cur.pts[0], b = last();
          if (cur.pts.length > 1 && Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6) { if (b.hi) a.hi = b.hi; cur.pts.pop(); }
          cur = null;
        }
        x = sx; y = sy; lc = lq = null; cmd = ""; pc = "Z";
        continue;
      }
      if (C === "M") {
        const nx = num() + ox, ny = num() + oy;
        start(nx, ny); x = sx = nx; y = sy = ny;
        cmd = rel ? "l" : "L"; lc = lq = null; pc = "M";
        continue;
      }
      if (C === "L") { const nx = num() + ox, ny = num() + oy; line(nx, ny); }
      else if (C === "H") line(num() + ox, y);
      else if (C === "V") line(x, num() + oy);
      else if (C === "C") { const v = [num() + ox, num() + oy, num() + ox, num() + oy, num() + ox, num() + oy]; cubic(...v); }
      else if (C === "S") {
        const c1 = (pc === "C" || pc === "S") && lc ? [2 * x - lc[0], 2 * y - lc[1]] : [x, y];
        const v = [num() + ox, num() + oy, num() + ox, num() + oy];
        cubic(c1[0], c1[1], ...v);
      } else if (C === "Q" || C === "T") {
        const q = C === "Q" ? [num() + ox, num() + oy] : (pc === "Q" || pc === "T") && lq ? [2 * x - lq[0], 2 * y - lq[1]] : [x, y];
        const nx = num() + ox, ny = num() + oy, x0 = x, y0 = y;
        cubic(x0 + (2 / 3) * (q[0] - x0), y0 + (2 / 3) * (q[1] - y0), nx + (2 / 3) * (q[0] - nx), ny + (2 / 3) * (q[1] - ny), nx, ny);
        lq = q;
      } else if (C === "A") {
        const rx = num(), ry = num(), ang = num(), fa = flag(), fs = flag(), nx = num() + ox, ny = num() + oy;
        const segs = arcCubics(x, y, rx, ry, ang, fa, fs, nx, ny);
        if (segs) for (const c of segs) cubic(...c); else line(nx, ny);
      } else break;
      if (C !== "Q" && C !== "T") lq = null;
      if (C !== "C" && C !== "S") lc = null;
      pc = C;
    }
  } catch { /* the rest of a broken "d" is left out, like browsers do */ }
  return subs.filter((q) => q.pts.length >= 2);
}
function svgElemSubs(el) {
  const n = el.nodeName.toLowerCase(), A = (k) => parseFloat(el.getAttribute(k)) || 0;
  if (n === "path") return svgPathSubs(el.getAttribute("d"));
  if (n === "rect") {
    const x = A("x"), y = A("y"), w = A("width"), h = A("height");
    return w > 0 && h > 0 ? [{ closed: true, pts: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }] }] : [];
  }
  if (n === "circle" || n === "ellipse") {
    const cx = A("cx"), cy = A("cy"), rx = n === "circle" ? A("r") : A("rx"), ry = n === "circle" ? A("r") : A("ry"), K = 0.5523;
    if (!(rx > 0 && ry > 0)) return [];
    return [{ closed: true, pts: [
      { x: cx + rx, y: cy, hi: [0, -K * ry], ho: [0, K * ry] }, { x: cx, y: cy + ry, hi: [K * rx, 0], ho: [-K * rx, 0] },
      { x: cx - rx, y: cy, hi: [0, K * ry], ho: [0, -K * ry] }, { x: cx, y: cy - ry, hi: [-K * rx, 0], ho: [K * rx, 0] }] }];
  }
  if (n === "line") return [{ closed: false, pts: [{ x: A("x1"), y: A("y1") }, { x: A("x2"), y: A("y2") }] }];
  const v = String(el.getAttribute("points") || "").trim().split(/[\s,]+/).map(Number), pts = [];
  for (let k = 0; k + 1 < v.length; k += 2) if (Number.isFinite(v[k]) && Number.isFinite(v[k + 1])) pts.push({ x: v[k], y: v[k + 1] });
  return pts.length >= 2 ? [{ closed: n === "polygon", pts }] : [];
}
function cssColor(c) {
  const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?/.exec(c || "");
  if (!m) return null;
  const a = m[4] == null ? 1 : m[4].endsWith("%") ? parseFloat(m[4]) / 100 : +m[4];
  return { hex: "#" + [m[1], m[2], m[3]].map((q) => clamp(Math.round(+q), 0, 255).toString(16).padStart(2, "0")).join(""), a };
}
// a paint of an element (fill / stroke): a color, or the first color of a gradient
const svgRef = (root, e) => { const id = (e.getAttribute("href") || e.getAttributeNS(XLINK_NS, "href") || "").replace(/^#/, ""); return id ? root.querySelector(`#${CSS.escape(id)}`) : null; };
const numOr = (v, d) => (Number.isFinite(v) ? v : d);
function svgPaint(root, v) {
  if (!v || v === "none") return null;
  const id = /url\(\s*["']?#([^"')]+)/.exec(v)?.[1];
  if (id) {
    const g = root.querySelector(`#${CSS.escape(id)}`), n = g?.nodeName.toLowerCase();
    if (n === "lineargradient" || n === "radialgradient") {
      const stop = svgStops(root, g)[0];
      const c = stop ? cssColor(getComputedStyle(stop).stopColor) : null;
      return c ? { ...c, gref: g } : null;
    }
    // a pattern (a repeated picture) cannot be a shape fill: use the first color in it
    if (n === "pattern") for (const e of g.querySelectorAll("path,rect,circle,ellipse,polygon,polyline")) { const c = cssColor(getComputedStyle(e).fill); if (c) return c; }
    return /\)\s*(\S.*)$/.test(v) ? cssColor(/\)\s*(\S.*)$/.exec(v)[1]) : null;  // the fallback color after url(...)
  }
  return cssColor(v);
}
// the stops / an attribute of a gradient, following href to the gradient it is based on
function svgStops(root, g) {
  for (let e = g, n = 0; e && n < 10; n++, e = svgRef(root, e)) { const s2 = e.querySelectorAll("stop"); if (s2.length) return [...s2]; }
  return [];
}
function svgGradAttr(root, g, k) {
  for (let e = g, n = 0; e && n < 10; n++, e = svgRef(root, e)) if (e.hasAttribute(k)) return e.getAttribute(k);
  return null;
}
// an SVG gradient as the shape's gradient: its own coordinates, and a matrix from them to the shape (0..1 of its box)
function svgGradient(root, gEl, el, Md, x0, y0, w, h, W, H, fillA) {
  const lin = gEl.nodeName.toLowerCase() === "lineargradient", A = (k) => svgGradAttr(root, gEl, k);
  const box = (A("gradientUnits") || "objectBoundingBox") !== "userSpaceOnUse";
  const len = (k, d, dim) => { const v = A(k); if (v == null || v.trim() === "") return d; const n = parseFloat(v); return !Number.isFinite(n) ? d : /%\s*$/.test(v) ? (n / 100) * (box ? 1 : dim) : n; };
  let m = new DOMMatrix([1 / w, 0, 0, 1 / h, -x0 / w, -y0 / h]).multiply(Md);
  if (box) { const b = el.getBBox(); m = m.multiply(new DOMMatrix([b.width || 1, 0, 0, b.height || 1, b.x, b.y])); }
  const gt = A("gradientTransform");
  if (gt) {
    const t = document.createElementNS(SVG_NS, "g");
    t.setAttribute("transform", gt);
    root.appendChild(t);
    const cm = t.transform.baseVal.consolidate()?.matrix;
    t.remove();
    if (cm) m = m.multiply(new DOMMatrix([cm.a, cm.b, cm.c, cm.d, cm.e, cm.f]));
  }
  const D = Math.hypot(W, H) / Math.SQRT2;
  let c;
  if (lin) c = [len("x1", 0, W), len("y1", 0, H), len("x2", box ? 1 : W, W), len("y2", 0, H)];
  else { const cx = len("cx", box ? 0.5 : W / 2, W), cy = len("cy", box ? 0.5 : H / 2, H); c = [len("fx", cx, W), len("fy", cy, H), cx, cy, len("r", box ? 0.5 : D / 2, D)]; }
  let last = 0;
  const stops = svgStops(root, gEl).map((st2) => {
    const cs = getComputedStyle(st2), col = cssColor(cs.stopColor) || { hex: "#000000", a: 1 }, o = st2.getAttribute("offset") || "0";
    last = Math.max(last, clamp(/%\s*$/.test(o) ? parseFloat(o) / 100 : numOr(parseFloat(o), 0), 0, 1));
    return { p: last, c: col.hex, a: col.a * numOr(parseFloat(cs.stopOpacity), 1) };
  });
  if (!stops.length || ![m.a, m.b, m.c, m.d, m.e, m.f].every(Number.isFinite)) return null;
  return { on: true, type: lin ? "linear" : "radial", angle: 0, x: 0, y: 0, scale: 100, aspect: 100, stops, svg: { m: [m.a, m.b, m.c, m.d, m.e, m.f], c } };
}
// <use> -> a <g> with a copy of what it shows (so it is read like any other shape)
function svgExpandUse(live) {
  for (let pass = 0; pass < 6; pass++) {
    const uses = [...live.querySelectorAll("use")].filter((u) => !u.closest("defs,clipPath,mask,pattern,symbol,marker"));
    if (!uses.length) return;
    for (const u of uses) {
      const ref = svgRef(live, u), gEl = document.createElementNS(SVG_NS, "g");
      for (const at of [...u.attributes]) if (!/^(x|y|width|height|href|xlink:href|id|transform)$/.test(at.name)) gEl.setAttribute(at.name, at.value);
      gEl.setAttribute("transform", `${u.getAttribute("transform") || ""} translate(${parseFloat(u.getAttribute("x")) || 0},${parseFloat(u.getAttribute("y")) || 0})`);
      if (ref && !ref.contains(u)) {
        if (ref.nodeName.toLowerCase() === "symbol") for (const ch of ref.childNodes) gEl.appendChild(ch.cloneNode(true));
        else { const cl = ref.cloneNode(true); cl.removeAttribute("id"); gEl.appendChild(cl); }
      }
      u.replaceWith(gEl);
    }
  }
}
// reads an SVG and makes one path layer per drawn element; returns { W, H, layers, skipped } or null
async function svgVector(url) {
  const r = await fetch(url, { cache: "no-store" });
  if (!r.ok) return null;
  const txt = await r.text();
  // as XML (an SVG without xmlns gets it); when that fails, the HTML parser, which also reads slightly broken SVG
  let doc = new DOMParser().parseFromString(txt.replace(/<svg\b(?![^>]*\sxmlns=)/i, '<svg xmlns="http://www.w3.org/2000/svg"'), "image/svg+xml");
  let svg = doc.documentElement;
  if (!svg || svg.nodeName.toLowerCase() !== "svg" || doc.querySelector("parsererror")) { doc = new DOMParser().parseFromString(txt, "text/html"); svg = doc.querySelector("svg"); }
  if (!svg) return null;
  const vb = String(svg.getAttribute("viewBox") || "").trim().split(/[\s,]+/).map(Number);
  const dim = (k, i) => { const a = svg.getAttribute(k) || ""; return /%$/.test(a) || !parseFloat(a) ? vb[i] || 1024 : parseFloat(a); };
  let W = dim("width", 2), H = dim("height", 3);
  const k0 = Math.min(1, 4096 / Math.max(W, H));
  W = Math.max(1, Math.round(W * k0)); H = Math.max(1, Math.round(H * k0));
  const host = document.createElement("div");
  host.style.cssText = `position:fixed;left:-100000px;top:0;width:${W}px;height:${H}px;overflow:hidden;opacity:0;pointer-events:none`;
  const live = document.importNode(svg, true);
  live.setAttribute("width", W); live.setAttribute("height", H);
  host.appendChild(live);
  document.body.appendChild(host);
  try {
    svgExpandUse(live);
    const R = live.getBoundingClientRect(), layers = [];
    const els = [...live.querySelectorAll("path,rect,circle,ellipse,polygon,polyline,line")].filter((e) => !e.closest("defs,clipPath,mask,pattern,symbol,marker"));
    const skipped = [...live.querySelectorAll("text,image,foreignObject")].filter((e) => !e.closest("defs,clipPath,mask,pattern,symbol,marker")).length;
    if (els.length > SVG_MAX_SHAPES) return { W, H, layers: [], skipped, tooMany: els.length };
    const nz = (v, s2) => (v == null ? null : Math.round((v / s2) * 1e5) / 1e5);
    for (const el of els) {
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden") continue;
      const m = el.getScreenCTM();
      if (!m) continue;
      const P = (x, y) => [m.a * x + m.c * y + m.e - R.left, m.b * x + m.d * y + m.f - R.top];
      const V = (h) => (h ? [m.a * h[0] + m.c * h[1], m.b * h[0] + m.d * h[1]] : null);
      const subs = svgElemSubs(el).map((sp) => ({ closed: sp.closed, pts: sp.pts.map((q) => { const [x, y] = P(q.x, q.y); return { x, y, hi: V(q.hi), ho: V(q.ho) }; }) }));
      if (!subs.length) continue;
      const fill = svgPaint(live, cs.fill), stroke = svgPaint(live, cs.stroke);
      const sw = stroke ? (parseFloat(cs.strokeWidth) || 0) * Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) : 0;
      if (!fill && !(stroke && sw > 0)) continue;
      let op = 1;
      for (let e = el; e && e !== live; e = e.parentElement) op *= clamp(parseFloat(getComputedStyle(e).opacity), 0, 1) || 0;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const sp of subs) for (const q of sp.pts) for (const [x, y] of [[q.x, q.y], ...["hi", "ho"].filter((k) => q[k]).map((k) => [q.x + q[k][0], q.y + q[k][1]])]) {
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
      }
      const w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0);
      const norm = (pts) => pts.map((q) => [nz(q.x - x0, w), nz(q.y - y0, h), nz(q.hi?.[0], w), nz(q.hi?.[1], h), nz(q.ho?.[0], w), nz(q.ho?.[1], h)]);
      const shut = (sp) => sp.closed || !!fill;  // SVG fills an open sub path as if it were closed
      layers.push({
        id: tuid++, kind: "shape", shape: "path", cx: x0 + w / 2, cy: y0 + h / 2, w, h, rot: 0, opacity: op, hidden: false,
        closed: shut(subs[0]), fill: fill?.hex || "#000000", fillA: fill ? clamp((fill.gref ? 1 : fill.a) * numOr(parseFloat(cs.fillOpacity), 1), 0, 1) : 0,
        stroke: stroke?.hex || "#000000", strokeW: stroke ? sw : 0, pts: norm(subs[0].pts),
        ...(subs.length > 1 ? { subs: subs.slice(1).map((sp) => ({ closed: shut(sp), pts: norm(sp.pts) })) } : {}),
        ...(cs.fillRule === "evenodd" ? { rule: "evenodd" } : {}),
      });
      if (fill?.gref) {
        const gr = svgGradient(live, fill.gref, el, new DOMMatrix([m.a, m.b, m.c, m.d, m.e - R.left, m.f - R.top]), x0, y0, w, h, W, H);
        if (gr) layers.at(-1).grad = gr;
      }
    }
    return { W, H, layers, skipped };
  } finally { host.remove(); }
}
// when the shapes cannot be read, say why (the SVG is then loaded as a picture)
const svgFail = (e) => { ctx.notify(T("SVG を図形として読めなかったため、画像として読み込みます: {0}", e?.message || e), "info"); return null; };
function svgNotice(vec) {
  if (vec.skipped) ctx.notify(T("SVG の中の文字・画像など {0} 個は読み込めないため省きました", vec.skipped), "info");
}
// puts the shapes of an SVG over the picture (fitted to 60% of the canvas, in the middle)
function placeVector(vec, name) {
  endBg();
  pushUndo(true);
  const k = Math.min(1, (st.W * 0.6) / vec.W, (st.H * 0.6) / vec.H), ox = st.W / 2 - (vec.W * k) / 2, oy = st.H / 2 - (vec.H * k) / 2;
  for (const l of vec.layers) {
    Object.assign(l, { cx: ox + l.cx * k, cy: oy + l.cy * k, w: l.w * k, h: l.h * k, strokeW: l.strokeW * k });
    st.layers.push(l);
  }
  if (st.tool !== "select") st.tool = "select";
  st.dirty = true;
  refresh();
  ctx.notify(T("「{0}」をパスのレイヤー {1} 個として置きました(1 つずつ動かす・大きさや色を変えられます)", name, vec.layers.length), "info");
  svgNotice(vec);
}

function loadImg(src) {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.crossOrigin = "anonymous";
    // an SVG without width / height has no size of its own: draw it at 1024 px on its long side
    im.onload = () => { if (!im.naturalWidth || !im.naturalHeight) { im.width = 1024; im.height = 1024; } resolve(im); };
    im.onerror = () => reject(new Error("画像を読み込めませんでした"));
    im.src = src;
  });
}
function canvasOf(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
function copyCanvas(src) { const c = canvasOf(src.width, src.height); c.getContext("2d").drawImage(src, 0, 0); return c; }
function toCanvas(im) { const c = canvasOf(im.naturalWidth || im.width, im.naturalHeight || im.height); c.getContext("2d").drawImage(im, 0, 0); return c; }
const toBlob = (c) => new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("画像を作れませんでした"))), "image/png"));
function displayName(value) {
  const m = /^(.*?)\s*\[(input|output|temp)\]$/.exec(String(value || ""));
  return (m ? m[1] : String(value || "")).split("/").pop();
}
function stem(value) { return (displayName(value).replace(/\.[^.]+$/, "") || "image").replace(/_edit(?:_\d+)?$/, ""); }

function imageLayer(cv, name, cx, cy, w, h) {
  return { id: tuid++, kind: "image", name: String(name || "image"), cv, orig: copyCanvas(cv), paint: canvasOf(cv.width, cv.height),
    cx, cy, w, h, rot: 0, opacity: 1, hidden: false };
}
function newDoc(cv, name) {
  st.W = cv.width; st.H = cv.height;
  st.crop = null; st.lcrop = null; st.out.name = "";
  const L = imageLayer(cv, name, cv.width / 2, cv.height / 2, cv.width, cv.height);
  st.layers = [L];
  st.aimg = L.id; st.isel = null; st.tsel = null; st.msel = [];
}
const BLANK_SIZE = 1024;
function startBlank() {
  newDoc(canvasOf(BLANK_SIZE, BLANK_SIZE), T("空のキャンバス"));
  st.layers[0].blank = true;
  st.source = ""; st.name = T("新規");
  st.undo = []; st.redo = []; st.bg = null; st.dirty = false; st.saved = null;
  st.view.z = 1; st.view.px = 0; st.view.py = 0;
  histNew();
  fillPick();
  refresh();
}
function replaceBlank(bl, cv, name, value = "") {
  const only = st.layers.every((l) => l === bl);
  endBg();
  if (!only) pushUndo(true);
  const L = imageLayer(cv, name, cv.width / 2, cv.height / 2, cv.width, cv.height);
  st.layers = [L, ...st.layers.filter((l) => l !== bl)];
  st.W = cv.width; st.H = cv.height; st.crop = null; st.lcrop = null; st.out.name = "";
  st.aimg = L.id; st.isel = null; st.tsel = null; st.msel = [];
  st.source = value; st.name = name; st.bg = null; st.saved = null;
  st.view.z = 1; st.view.px = 0; st.view.py = 0;
  if (only) { st.undo = []; st.redo = []; st.dirty = false; histNew(); } else st.dirty = true;
  fillPick();
  refresh();
}
async function openValue(value) {
  // an SVG opens as path layers (vector shapes) over a transparent canvas of its size
  const vec = isSvgValue(value) ? await svgVector(ctx.imageUrl(value)).catch(svgFail) : null;
  if (vec?.layers.length) {
    newDoc(canvasOf(vec.W, vec.H), displayName(value));
    st.layers.push(...vec.layers);
    ctx.notify(T("SVG をパスのレイヤー {0} 個として開きました(1 つずつ動かす・大きさや色を変えられます)", vec.layers.length), "info");
    svgNotice(vec);
  } else {
    if (vec?.tooMany) ctx.notify(T("SVG の図形が多すぎるため({0} 個)、画像として読み込みます", vec.tooMany), "info");
    const im = await loadImg(ctx.imageUrl(value));
    newDoc(toCanvas(im), displayName(value));
  }
  st.source = value;
  st.name = displayName(value);
  st.undo = []; st.redo = []; st.bg = null; st.dirty = false; st.saved = null;
  st.view.z = 1; st.view.px = 0; st.view.py = 0;
  histNew();
  fillPick();
  refresh();
}
function placeCanvas(cv, name, value = "") {
  if (!st.layers.length) { newDoc(cv, name); st.source = ""; st.name = name; histNew(); fillPick(); refresh(); return; }
  const bl = st.layers.find((l) => l.blank);
  if (bl) { replaceBlank(bl, cv, name, value); return; }
  endBg();
  pushUndo(true);
  const k = Math.min(1, (st.W * 0.6) / cv.width, (st.H * 0.6) / cv.height);
  const L = imageLayer(cv, name, st.W / 2, st.H / 2, r3(cv.width * k), r3(cv.height * k));
  st.layers.push(L);
  st.aimg = L.id; st.isel = L.id; st.tsel = null;
  if (st.tool !== "select") st.tool = "select";
  st.dirty = true;
  refresh();
  ctx.notify(T("「{0}」を置きました(枠で動かす・大きさを変えられます)", name), "info", null, { toast: true });
}
async function placeValue(value) {
  if (isSvgValue(value)) {
    const vec = await svgVector(ctx.imageUrl(value)).catch(svgFail);
    if (vec?.layers.length && st.layers.length) { placeVector(vec, displayName(value)); return; }
    if (vec?.tooMany) ctx.notify(T("SVG の図形が多すぎるため({0} 個)、画像として読み込みます", vec.tooMany), "info");
  }
  const im = await loadImg(ctx.imageUrl(value));
  placeCanvas(toCanvas(im), displayName(value), value);
}
async function pdfFiles(file) {
  busy("PDF を読み込み中…");
  try { return await pdfToImages(file, { busy: (t) => busy(t) }); }
  catch (e) { ctx.notify(`${T("PDF を読み込めませんでした")}: ${e.message}`, "error"); return []; }
  finally { busy(""); }
}
async function pdfParts(file) {
  busy("PDF を読み込み中…");
  try { const pages = await pdfToImages(file, { busy: (t) => busy(t), split: splitPage }); tellParts(pages); return pages; }
  catch (e) { ctx.notify(`${T("PDF を読み込めませんでした")}: ${e.message}`, "error"); return []; }
  finally { busy(""); }
}
function addParts(page, dx = 0, dy = 0) {
  const W = st.W, H = st.H;
  for (const p of page.layers) {
    let l;
    if (p.kind === "image") {
      l = imageLayer(p.cv, T(p.name), p.cx + dx, p.cy + dy, p.w, p.h);
      l.rot = p.rot; l.opacity = p.opacity;
    } else {
      l = { ...p, id: tuid++, x: (p.x * page.W + dx) / W, y: (p.y * page.H + dy) / H, size: (p.size * page.H) / H };
    }
    st.layers.push(l);
  }
}
// 全部のページの分を、1 回にまとめて知らせる
function tellParts(pages) {
  const miss = [...new Set(pages.flatMap((p) => p.missing || []))], skip = pages.reduce((a, p) => a + (p.skipped || 0), 0);
  if (miss.length) ctx.notify(T("次のフォントが無いため、標準のフォントにしました: {0}", miss.join(", ")), "info");
  if (skip) ctx.notify(T("グラデーションなど、読み込めない部分がありました({0} 個)", skip), "info");
}
async function placeFile(file) {
  if (await openProject(file)) return;
  if (isPdf(file)) {
    const pages = await pdfParts(file);
    if (!pages.length) return;
    if (!st.layers.length || st.layers.every((l) => l.blank)) { await openParts(file, pages); return; }
    endBg(); pushUndo(true);
    for (const p of pages) addParts(p, (st.W - p.W) / 2, (st.H - p.H) / 2);
    st.dirty = true; refresh(); return;
  }
  if (!file || !/^image\//.test(file.type || "image/")) return;
  if (!st.layers.length) { await openFile(file); return; }
  busy("画像を挿入中…");
  try { await placeValue(await ctx.upload(file)); }
  catch (e) { ctx.notify(`${T("画像を挿入できませんでした")}: ${e.message}`, "error"); }
  finally { busy(""); }
}
async function openParts(file, pages) {
  const name = String(file.name || "pdf").replace(/\.pdf$/i, "");
  newDoc(canvasOf(pages[0].W, pages[0].H), name);
  st.layers = [];
  for (const p of pages) addParts(p, (st.W - p.W) / 2, (st.H - p.H) / 2);
  st.aimg = imageLayers().at(0)?.id ?? null;
  st.source = ""; st.name = name;
  st.undo = []; st.redo = []; st.bg = null; st.dirty = true; st.saved = null;
  st.view.z = 1; st.view.px = 0; st.view.py = 0;
  histNew(); fillPick(); refresh();
}
async function openFile(file) {
  if (await openProject(file)) return;
  if (isPdf(file)) {
    const pages = await pdfParts(file);
    if (pages.length && await askDiscard("open")) await openParts(file, pages);
    return;
  }
  if (!file || !/^image\//.test(file.type || "image/")) return;
  if (!(await askDiscard("open"))) return;
  busy("画像を挿入中…");
  try { await openValue(await ctx.upload(file)); }
  catch (e) { ctx.notify(`画像を開けませんでした: ${e.message}`, "error"); }
  finally { busy(""); }
}
let asking = false;
async function askDiscard(why = "close") {
  if (asking) return false;
  asking = true;
  try { return await askDiscardRun(why); } finally { asking = false; }
}
async function askDiscardRun(why) {
  let keep = true;
  if (st.dirty) {
    const a = await askClose(T(why !== "close" ? "保存していない変更があります。別の画像を開く前に、どうしますか?" : api.guest ? "ゲストの一時保存は、お使いのブラウザに残ります。ブラウザのデータを消すと、一時保存も無くなります。終了しますか？" : "一時保存していない変更があります。終了しますか？"), T);
    if (a === "back") return false;
    keep = a === "keep";
  }
  const saved = keep ? await histSave(true) : null;
  if (keep && saved === false && !await confirm("一時保存できませんでした。それでも続けますか?")) return false;
  if (saved && why === "close") ctx.notify(T("編集の内容を一時保存しました(🕘 履歴から開き直せます)"), "info");
  return true;
}
function fillLib(list) {
  const g = $('[data-c="libgrid"]');
  const key = list.join("\n");
  if (g._key === key) return;
  g._key = key;
  if (ctx.pictureGrid) { g.style.display = "block"; g.style.maxHeight = "60vh"; (g._view ||= ctx.pictureGrid(g)).reload(); return; }
  g.innerHTML = list.map((v) => `<img loading="lazy" draggable="true" src="${esc(ctx.imageUrl(v))}" data-v="${esc(v)}" title="${esc(v)}" alt="">`).join("");
}
// 短い辺を枠に合わせて縮小し、はみ出た所を切り抜く
async function fillLayer(l, value) {
  const im = toCanvas(await loadImg(ctx.imageUrl(value)));
  const a = l.w / l.h;
  const w = Math.max(1, Math.round(Math.min(im.width, im.height * a))), h = Math.max(1, Math.round(Math.min(im.height, im.width / a)));
  const cv = canvasOf(w, h);
  cv.getContext("2d").drawImage(im, (im.width - w) / 2, (im.height - h) / 2, w, h, 0, 0, w, h);
  endBg();
  pushUndo(true);
  Object.assign(l, { cv, orig: copyCanvas(cv), paint: canvasOf(w, h), name: displayName(value) });
  for (const k of ["crop", "warp", "adj", "adjBase", "adjName", "adjK", "adjOff", "asel"]) delete l[k];
  selectLayer(l);
  st.dirty = true;
  refresh();
}
// 画像のレイヤーの上に落としたら、枠はそのままで中身を差し替える(全面の下地は対象外)
function dropTarget(sx, sy) {
  if (!st.layers.length || st.busy) return null;
  const d = toDoc(sx, sy);
  return [...st.layers].reverse().find((l) => l.kind === "image" && !l.hidden && !l.locked && !l.blank && !(l.w >= st.W * 0.99 && l.h >= st.H * 0.99) && hitOne(l, d)) || null;
}
// ドロップすると入れ替わるレイヤーに枠を出す(null なら消す)
function placeDropBox(l) {
  const box = $('[data-c="dropbox"]');
  if (!l) { box.style.display = "none"; return; }
  const { k, ox, oy } = st.view, q = l.warp ? warpQuad(l) : null;
  const xs = q ? q.map((p) => p[0]) : [-l.w / 2, l.w / 2], ys = q ? q.map((p) => p[1]) : [-l.h / 2, l.h / 2];
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  Object.assign(box.style, {
    display: "block", width: `${(x1 - x0) * k}px`, height: `${(y1 - y0) * k}px`, left: `${ox + (l.cx + x0) * k}px`, top: `${oy + (l.cy + y0) * k}px`,
    transformOrigin: `${-x0 * k}px ${-y0 * k}px`, transform: Math.abs(l.rot || 0) > 0.01 ? `rotate(${l.rot}deg)` : "",
  });
}
async function dropLibrary(value, sx, sy) {
  if (st.busy) return;
  const hit = dropTarget(sx, sy);
  busy("画像を挿入中…");
  try {
    if (!st.layers.length) { await openValue(value); return; }
    const d = toDoc(sx, sy), before = st.layers.length;
    if (hit) { await fillLayer(hit, value); return; }
    await placeValue(value);
    const L = st.layers.length === before + 1 ? st.layers.at(-1) : null;
    if (L?.kind === "image") { L.cx = d.x; L.cy = d.y; refresh(); }
  } catch (e) { ctx.notify(`${T("画像を挿入できませんでした")}: ${e.message}`, "error"); }
  finally { busy(""); }
}
function fillPick() {
  const list = [...ctx.images()];
  if (st.source && !list.includes(st.source)) list.unshift(st.source);
  fillLib(list);
  $('[data-c="placepick"]').innerHTML = `<option value="">${esc(T("(ライブラリから挿入)"))}</option>`
    + list.map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join("");
}

const cloneLayer = (l) => (l.kind === "image" ? { ...l } : JSON.parse(JSON.stringify(l)));
const undoSnap = (paintOnly = false) => ({ W: st.W, H: st.H, aimg: st.aimg, isel: st.isel, tsel: st.tsel, msel: [...(st.msel || [])], layers: st.layers.map(cloneLayer), paintOnly });
function pushUndo(textOnly = false, paintOnly = false) {
  if (!st.layers.length) return;
  st.undo.push(undoSnap(paintOnly));
  if (paintOnly) { if (st.paint) { st.paint = copyCanvas(st.paint); st.paint._dirty = true; } }
  else if (!textOnly && st.img) st.img = copyCanvas(st.img);
  if (st.undo.length > MAX_UNDO) st.undo.shift();
  st.redo = [];
  if (!paintOnly) st.dirty = true;
}
function undoRestore(u) {
  if (st.tedit != null) { st.tedit = null; blinkOn(false); }
  st.W = u.W; st.H = u.H; st.layers = u.layers; st.aimg = u.aimg; st.isel = u.isel; st.tsel = u.tsel;
  st.msel = (u.msel || []).filter((id) => st.layers.some((l) => l.id === id));
  for (const l of st.layers) if (l.paint) l.paint._dirty = true;
  if (!st.texts.some((t) => t.id === st.tsel)) st.tsel = null;
  if (!selImage()) st.isel = null;
  if (!activeImg()) st.aimg = imageLayers().at(-1)?.id ?? null;
  st.bg = null;
  if (!u.paintOnly) st.dirty = true;
  refresh();
}
function undo() {
  if (st.lcrop) { endLayerCrop(false); return; }
  if (!st.undo.length || st.busy) return;
  const u = st.undo.pop();
  st.redo.push(undoSnap(u.paintOnly));
  undoRestore(u);
}
function redo() {
  if (st.lcrop) { endLayerCrop(false); return; }
  if (!st.redo.length || st.busy) return;
  const u = st.redo.pop();
  st.undo.push(undoSnap(u.paintOnly));
  undoRestore(u);
}
function endBg() { if (st.bg) { st.bg = null; refreshBg(); } }

function refresh() {
  if (st.lcrop && (selObj()?.id !== st.lcrop.id || st.tool !== "select")) { endLayerCrop(true); return; }
  const has = st.layers.length > 0;
  $('[data-c="empty"]').style.display = has ? "none" : "";
  $('[data-c="name"]').textContent = has ? st.name + (st.dirty ? " *" : "") : "";
  $('[data-c="undo"]').disabled = !st.undo.length;
  $('[data-c="redo"]').disabled = !st.redo.length;
  for (const k of BUSY_KEYS) $(`[data-c="${k}"]`).disabled = !has || st.busy;
  $('[data-c="hist"]').disabled = st.busy;
  $('[data-c="txflat"]').disabled = !st.texts.length || st.busy;
  for (const k of ["bg", "rm", "rmclear"]) $(`[data-c="${k}"]`).disabled = !st.img || st.busy;
  renderLayers();
  refreshCanvasUi();
  refreshOut();
  renderTextList();
  renderTextInsp();
  renderAdj();
  refreshBg();
  refreshTool();
  draw();
}
const adjTarget = () => { const L = selObj(); return L?.kind === "image" ? L : activeImg(); };
const adjCache = new WeakMap();
const adjKey = (l) => (l?.adjOff ? "" : adjSig(l?.adj) + selSig(l?.asel));
function srcOf(l, full = false) {
  if (l.adjOff || !adjActive(l.adj, l.asel)) return l.cv;
  const key = `${adjKey(l)}|${l.cv._pv || 0}`, hit = adjCache.get(l);
  if (hit && hit.cv === l.cv && hit.key === key && (hit.full || !full)) return hit.out;
  const fast = st.adjFast && !full;
  const k = fast ? Math.min(1, 1200 / Math.max(l.cv.width, l.cv.height)) : 1;
  const out = canvasOf(Math.max(1, Math.round(l.cv.width * k)), Math.max(1, Math.round(l.cv.height * k)));
  out.getContext("2d").drawImage(l.cv, 0, 0, out.width, out.height);
  adjustCanvas(out, l.adj, l.asel);
  adjCache.set(l, { cv: l.cv, key, out, full: k === 1 });
  return out;
}
function drawSrc(g, l, sx, sy, sw, sh, dx, dy, dw, dh) {
  let src = srcOf(l);
  if (viewDraw) { const [a, b] = scaleOf(g); src = mipOf(src, Math.max((a * dw) / sw, (b * dh) / sh) * (l.cv.width / src.width)); }
  const fx = src.width / l.cv.width, fy = src.height / l.cv.height;
  g.drawImage(src, sx * fx, sy * fy, sw * fx, sh * fy, dx, dy, dw, dh);
}
function renderAdj() {
  const box = $('[data-c="adjbox"]');
  if (!box) return;
  const L = adjTarget();
  const sig = L ? `${L.id}|${adjSig(L.adj)}|${JSON.stringify(L.asel || {})}|${!!L.adjOff}|${L.adjName || ""}|${L.adjK ?? ""}|${!!L.adjBase}` : "";
  if (box.dataset.sig === sig) return;
  if (L && box.dataset.lid === String(L.id) && box.contains(document.activeElement) && document.activeElement.matches("input")) { syncAdjAll(box, L, !st.adjFast); box.dataset.sig = sig; return; }
  box.dataset.sig = sig; box.dataset.lid = L ? String(L.id) : "";
  const open = !!box.querySelector("details.adjd")?.open;
  box.innerHTML = adjPanelHtml(L, { target: L ? L.name || displayName(L.value || "") || T("画像") : null, open, empty: "画像のレイヤーを選んでください(選んだ画像のレイヤーに掛かります。元の画素はそのままです)" });
}
function refreshBg() {
  for (const k of ["thr", "grow", "feather"]) {
    $(`[data-rg="${k}"]`).classList.toggle("off", !st.bg);
    $(`[data-c="${k}"]`).disabled = !st.bg;
    $(`[data-n="${k}"]`).disabled = !st.bg;
  }
}
// phone layout / PC layout: follows the width unless the user chose one with the button
function setupViewMode() {
  const LS = "cca_generator.imgedit.view", mq = matchMedia("(max-width:700px)"), phone = Math.min(screen.width, screen.height) <= 700;
  const hd = $(".hd"), out = $('[data-c="mnout"]'), bar = $('[data-c="secbar"]');
  const [dl, cp, cl, use] = ["download", "copyimg", "close", "use"].map((k) => $(`[data-c="${k}"]`));
  const meta = document.querySelector('meta[name="viewport"]'), base = meta?.content || "";
  const btn = document.createElement("button");
  btn.type = "button";
  let pref = "", wide = false, last = null;
  try { pref = localStorage.getItem(LS) || ""; } catch { }
  const apply = () => {
    const mob = pref ? pref === "sp" : mq.matches;
    // on a phone the PC layout needs a wider page
    wide = phone && !mob && pref === "pc" && ui.classList.contains("open") && (wide || mq.matches);
    const vp = wide ? "width=1100" : base;
    if (meta && meta.content !== vp) meta.content = vp;
    if (mob === last) return;
    last = mob;
    ui.classList.toggle("mob", mob);
    if (mob) { out.append(dl, cp, cl); $('[data-c="mnfoot"]').append(btn); }
    else { use.before(dl, cp); hd.append(cl); bar.append(btn); }
    btn.textContent = mob ? `🖥 ${T("PC表示にする")}` : `📱 ${T("スマホ表示にする")}`;
    requestAnimationFrame(() => { try { draw(); } catch { } });
  };
  btn.onclick = () => {
    const mob = !last;
    pref = mob ? (mq.matches ? "" : "sp") : (phone || mq.matches ? "pc" : "");
    try { localStorage.setItem(LS, pref); } catch { }
    apply();
  };
  apply();
  mq.addEventListener("change", apply);
  new MutationObserver(apply).observe(ui, { attributes: true, attributeFilter: ["class"] });
}
let brushPanel = null;
function setBrushColor(hex) {
  st.bcolor = hex;
  for (const k of ["bcolor", "bcolor2"]) $(`[data-c="${k}"]`).value = hex;
}
function toBrush() {
  st.tool = "paint";
  setPaintMode("paint");
  refreshTool();
  draw();
}
const picking = () => $(".stage").classList.contains("cca-picking");
function canvasPick(put) {
  const cv = $(".stage > canvas"), g = cv.getContext("2d", { willReadFrequently: true });
  const end = pickColor($(".stage"), (cx, cy, n) => {
    const r = cv.getBoundingClientRect();
    const x = Math.floor(((cx - r.left) / Math.max(1, r.width)) * cv.width), y = Math.floor(((cy - r.top) / Math.max(1, r.height)) * cv.height);
    try { return g.getImageData(x - (n >> 1), y - (n >> 1), n, n).data; } catch { return null; }
  }, put);
  draw(); // without the brush ring
  return end;
}
let altPick = null;
function altPickOn() {
  const end = canvasPick((hex) => { setBrushColor(hex); setTimeout(() => { if (altPick) altPickOn(); }, 0); });
  altPick = end;
}
function altPickOff() {
  if (!altPick) return;
  altPick(); altPick = null;
  draw();
}
function setPaintMode(m) {
  st.pErase = m === "erase";
  for (const b of $$("[data-pm]")) b.classList.toggle("on", b.dataset.pm === m);
}
function refreshTool() {
  for (const b of $$("[data-tool]")) b.classList.toggle("on", b.dataset.tool === st.tool);
  for (const b of $$("[data-shape]")) b.classList.toggle("on", st.tool === "shape" && b.dataset.shape === st.shapeType);
  $('[data-c="toolnote"]').textContent = {
    shape: st.shapeType === "pen" ? "なぞった線が 1 つのレイヤーになります(続けて何本でも描けます)。線の色・太さは、描いたあと「レイヤー」の設定で変えられます。"
      : "画面の上をドラッグすると、その大きさで置きます(Shift で正方形・正円・15 度ずつ)。クリックだけなら決まった大きさで置きます。",
    select: "押したレイヤー(画像・文字・図形)を選びます。枠の中をドラッグで動かし、角で大きさ(縦横比はそのまま)、辺で幅・高さ、下の丸で回転(Shift で 15 度ずつ)。透明な所は押しても後ろのレイヤーが選ばれます。 Alt を押しながらドラッグすると範囲選択になり、囲みに全体が入ったものだけを選びます(Shift も押すと選択に足します)。",
    pan: "ドラッグで移動、ホイールで拡大・縮小します。どのツールでも、右ドラッグかスペースキーを押しながらのドラッグで移動できます。",
    wand: "透明にしたい色の所をクリックします。「似た色の幅」を広げると、近い色もまとめて透明になります。パス・四角・円で範囲を囲んでいるときは、その内側だけに掛かります。",
    erase: "なぞった所を透明にします。アルファ値 50% なら半分だけ透けます(1 回なぞる間は重ねても同じ。もう一度なぞると、さらに透けます)。",
    restore: "なぞった所を、開いたときの画像に戻します(消しすぎた所を直すとき)。アルファ値 50% なら半分だけ戻ります。",
    mosaic: "なぞった所をモザイクにします。「ブラシの太さ」で塗る幅、「モザイクの大きさ」で 1 マスの大きさ(画像の px)を変えます。種類を「ぼかし」にすると、なぞった所がぼけます。アルファ値 50% なら半分だけ掛かります。Ctrl+Z で戻せます。 「モザイクの種類」「モザイクの大きさ」を変えると、直前に掛けたモザイクも掛け直されます(そのあと別の操作をしていなければ)。",
    remove: "消したい部分を塗って、「塗った所を消す」を押します(軽い方法は塗った所だけ、きれいな方法は塗った所を囲む四角の中が作り直されます)。塗りすぎたら「🧽 塗りを消す」でなぞるか、Ctrl+Z でひと塗りずつ戻せます。軽い方法では「1筆ごとに反映する」にすると、塗って離すたびにその場で消えます。",
    rmerase: "除去範囲の塗りを、なぞった所だけ消します(塗りすぎた所を戻すとき)。全部消すときは「塗りを全部消す」。Ctrl+Z で戻せます。",
    text: "クリックした所に文字を入れます。入れた文字を押すと選べ、枠の角で大きさ・左右の □ で折り返す幅・下の丸で回転を変えられます。",
    path: "画像の上をクリックして点を置きます(点はドラッグで移動)。最初の点のクリック・ダブルクリック・Enter でパスを閉じます。Alt + クリックで点を曲線にし(もう一度で角に戻す)、出てきたハンドルをドラッグで曲がり方を変えます(Alt を押しながらで片側だけ)。Backspace で最後の点を削除、Esc でクリア。点をクリックで選び(Shift + クリックで複数)、ドラッグか矢印キー(Shift で 10 ずつ)で動かします。線をつかむとパス全体を動かします。「内側を削除」「外側を削除」は作業中の画像に、「塗りつぶし」「線を描画」は新しいレイヤーとして追加します。 Shift を押しながら押すと、ほかの場所にも範囲を足せます(削除・モザイク・切り抜き・選ぶ・塗りつぶし・線の描画は、足した範囲すべてに掛かります。塗りつぶし・線は範囲ごとに別のレイヤーになります)。 Ctrl または Alt を押しながら前のパスの点か線をクリックすると、そのパスをもう一度編集できます。",
    paint: "ブラシの一覧から選んで、なぞった所に「ブラシの色」で描きます。選んだブラシの太さ・不透明度・流量・硬さ・間隔などは下の欄で変えられ、ブラシごとに覚えます。元の画像に描きたくないときは「レイヤー」の「＋ 新規レイヤー」で新しいレイヤーに描きます。ペンタブモードにすると、筆圧で太さ・濃さが変わります(変えるものはブラシごとに選べます)。",
    msrect: "ドラッグで四角く範囲を選びます(Shift で正方形)。下のボタンで、切り抜いて移動・コピー・削除・モザイク・塗りつぶしができます。Ctrl+C でコピー、Ctrl+X で切り取り(Ctrl+V で同じ位置に貼り付け)、Delete で内側を削除、Esc で選ぶのをやめます。 Shift を押しながらドラッグすると、ほかの場所にも範囲を足せます(足すときの正方形・正円は、ドラッグを始めてから Shift を押し直します)。",
    msell: "ドラッグで円形に範囲を選びます(Shift で正円)。下のボタンで、切り抜いて移動・コピー・削除・モザイク・塗りつぶしができます。Ctrl+C でコピー、Ctrl+X で切り取り(Ctrl+V で同じ位置に貼り付け)、Delete で内側を削除、Esc で選ぶのをやめます。 Shift を押しながらドラッグすると、ほかの場所にも範囲を足せます(足すときの正方形・正円は、ドラッグを始めてから Shift を押し直します)。",
  }[st.tool];
  const cv = $(".stage > canvas");
  cv.parentElement.classList.toggle("spc", !!(st.tool === "pan" || st.space));
  cv.style.cursor = st.tool === "pan" ? "grab" : st.tool === "select" ? "default" : st.tool === "shape" || st.tool === "clonesrc" || SEL_TOOLS.includes(st.tool) ? "crosshair" : st.tool === "wand" ? "crosshair" : st.tool === "text" ? "text" : "none";
  const ba = st.tool === "erase" || st.tool === "restore" || st.tool === "mosaic" || st.tool === "paint";
  $('[data-rg="balpha"]').classList.toggle("off", !ba);
  $('[data-rg="bhard"]').classList.toggle("off", !ba);
  $('[data-c="paintopts"]').hidden = st.tool !== "paint";
  $('[data-c="penopts"]').hidden = !BRUSH_TOOLS.includes(st.tool);
  const pt = st.tool === "paint";
  if (pt && st._bpTool !== "paint") brushPanel?.refresh();
  st._bpTool = st.tool;
  for (const k of ["brush", "balpha", "bhard"]) $(`[data-rg="${k}"]`).style.display = pt ? "none" : "";
  $('[data-c="penwhat"]').closest("label").style.display = pt ? "none" : "";
  $('[data-c="mzopts"]').hidden = !(st.tool === "mosaic" || SEL_TOOLS.includes(st.tool));
  $('[data-wand="tool"]').hidden = st.tool !== "wand";
  $('[data-c="pathopts"]').hidden = !SEL_TOOLS.includes(st.tool);
  const lab = $('[data-rg="mzsize"]').firstChild;
  if (lab) lab.textContent = T(st.mzmode === "blur" ? "ぼかしの強さ(px)" : "モザイクの大きさ(px)");
}
function layout() {
  const cv = $(".stage > canvas");
  const r = cv.getBoundingClientRect();
  const iw = st.W || 1, ih = st.H || 1;
  const pad = 24 + frameHlPad(st.fhl) * 2;
  const base = Math.min((r.width - pad) / iw, (r.height - pad) / ih);
  const k = Math.max(0.01, base * st.view.z);
  st.view.k = k;
  st.view.ox = (r.width - iw * k) / 2 + st.view.px;
  st.view.oy = (r.height - ih * k) / 2 + st.view.py;
  return r;
}
// ---- 画面の描画を軽くするための控え(書き出しでは使わない)
let viewDraw = false;
// 画素をその場で描き換えたとき(st.pxv)・描き換えた恐れがあるとき(pixStale)に変わる番号
const pixVer = (cv) => `${cv._pv || 0}.${cv._mv || 0}`;
// 小さく表示する画像は、半分ずつ縮めた絵から描く。s: もとの 1 画素が画面で何画素になるか
const mips = new WeakMap();
function mipOf(cv, s) {
  if (!viewDraw || !(s < 0.5) || cv.width * cv.height < 65536) return cv;
  const v = pixVer(cv);
  let m = mips.get(cv), src = cv;
  if (!m || m.v !== v) mips.set(cv, m = { v, lv: [] });
  for (let n = 0; s < 0.5 && Math.min(src.width, src.height) > 16; n++, s *= 2) {
    if (!m.lv[n]) {
      const c = canvasOf(Math.ceil(src.width / 2), Math.ceil(src.height / 2)), x = c.getContext("2d");
      x.imageSmoothingQuality = "high";
      x.drawImage(src, 0, 0, c.width, c.height);
      m.lv[n] = c;
    }
    src = m.lv[n];
  }
  return src;
}
const scaleOf = (g) => { const m = g.getTransform(); return [Math.hypot(m.a, m.b), Math.hypot(m.c, m.d)]; };
// ぼかし・反転つきの切り抜きは、表示の大きさで作った絵を使い回す
const maskPics = new WeakMap();
function maskedPic(g, l, c, mask) {
  let s = Math.max(...scaleOf(g)), k = 1;
  while (s < 0.5 && Math.min(c.w, c.h) * k > 16) { s *= 2; k /= 2; }
  const key = `${JSON.stringify(l.crop)}|${adjKey(l)}|${pixVer(l.cv)}|${!!st.adjFast}`;
  let hit = maskPics.get(l);
  if (!hit || hit.cv !== l.cv || hit.key !== key) maskPics.set(l, hit = { cv: l.cv, key, outs: new Map() });
  if (hit.outs.has(k)) return hit.outs.get(k);
  const out = canvasOf(Math.max(1, Math.round(c.w * k)), Math.max(1, Math.round(c.h * k))), x = out.getContext("2d");
  x.imageSmoothingQuality = "high";
  x.scale(out.width / c.w, out.height / c.h);
  drawSrc(x, l, c.x, c.y, c.w, c.h, 0, 0, c.w, c.h);
  x.globalCompositeOperation = "destination-in";
  x.drawImage(mask, 0, 0, c.w, c.h);
  hit.outs.set(k, out);
  return out;
}
const cropPics = new WeakMap();
function warpSource(l, s) {
  if (!l.crop) return mipOf(srcOf(l, true), s);
  const key = `${JSON.stringify(l.crop)}|${adjKey(l)}|${pixVer(l.cv)}`;
  let hit = cropPics.get(l);
  if (!hit || hit.cv !== l.cv || hit.key !== key) cropPics.set(l, hit = { cv: l.cv, key, out: layerPixels(l) });
  return mipOf(hit.out, s);
}
// 文字は、表示の大きさで描いた絵を使い回す
const textPics = new WeakMap();
let fontEpoch = 0;
function textPic(t, s) {
  const key = `${JSON.stringify({ ...t, x: 0, y: 0, hidden: 0, locked: 0, gid: 0 })}|${s}|${st.W}|${st.H}|${fontEpoch}`, hit = textPics.get(t);
  if (hit?.key === key) return hit.pic;
  const L = layoutOf(t), px = Math.max(4, (t.size || 0.08) * st.H), b = rotatedBounds(0, 0, L.w + px, L.h + px, t.rot || 0);
  const x0 = Math.floor(b.x0 * s), y0 = Math.floor(b.y0 * s), w = Math.ceil(b.x1 * s) - x0, h = Math.ceil(b.y1 * s) - y0;
  let pic = null;
  if (w > 0 && h > 0 && w <= 4096 && h <= 4096 && w * h <= 6e6) {
    const c = canvasOf(w, h), x = c.getContext("2d");
    x.translate(-x0, -y0);
    x.scale(s, s);
    x.rotate(((t.rot || 0) * Math.PI) / 180);
    x.globalAlpha = clamp(t.opacity ?? 1, 0, 1);
    drawTextAt(x, t, L, L.font);
    pic = { cv: c, x: x0, y: y0 };
  }
  textPics.set(t, { key, pic });
  return pic;
}
// 押した所が透明かどうか。画素の読み出しは遅いので、縮めた濃さの表で見る
const alphaMaps = new WeakMap();
function alphaAt(cv, x, y) {
  const v = pixVer(cv);
  let m = alphaMaps.get(cv);
  if (!m || m.v !== v) {
    const f = Math.min(1, 1024 / Math.max(cv.width, cv.height)), w = Math.max(1, Math.round(cv.width * f)), h = Math.max(1, Math.round(cv.height * f)), c = canvasOf(w, h), g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(cv, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data, a = new Uint8Array(w * h);
    for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3];
    alphaMaps.set(cv, m = { v, w, h, a });
  }
  return m.a[clamp(Math.floor((y / cv.height) * m.h), 0, m.h - 1) * m.w + clamp(Math.floor((x / cv.width) * m.w), 0, m.w - 1)];
}
// 動かしている物のほかは、重ね終えた絵を使い回す。live: 変わったレイヤーだけの配列(空なら何も変わっていない)
let vcache = null;
const vpool = [];
function dropView() {
  for (const p of vcache?.parts || []) if (p.cv && vpool.length < 4) vpool.push(p.cv);
  vcache = null;
}
let seenVer = -1;
function pixStale() {
  if (seenVer === st.ver) return;
  seenVer = st.ver;
  const c = activeImg()?.cv;
  if (c) c._mv = (c._mv || 0) + 1;
}
function buildView(g, k, ox, oy, dpr, live, key, mx, my, bgc) {
  dropView();
  const W = g.canvas.width + mx * 2, H = g.canvas.height + my * 2, set = new Set(live), parts = [];
  let cur = null, seen = false, n = 0;
  const open = () => {
    const i = vpool.findIndex((c) => c.width === W && c.height === H), c = i >= 0 ? vpool.splice(i, 1)[0] : canvasOf(W, H);
    cur = c.getContext("2d");
    cur.setTransform(1, 0, 0, 1, 0, 0);
    cur.clearRect(0, 0, W, H);
    cur.setTransform(dpr, 0, 0, dpr, mx, my);
    parts.push({ cv: c });
    n++;
  };
  if (bgc) { open(); cur.fillStyle = bgc; cur.fillRect(ox, oy, st.W * k, st.H * k); }
  for (const u of layerUnits()) {
    const moving = set.has(u.l) || u.grp.some((l) => set.has(l));
    if (moving) { parts.push({ u }); cur = null; seen = true; continue; }
    if (u.l.hidden && u.grp.every((l) => l.hidden)) continue;
    if ((seen && (blendOf(u.l) || u.grp.some(blendOf))) || (!cur && n >= 8)) { parts.push({ u }); cur = null; seen = true; continue; }
    if (!cur) open();
    drawUnit(cur, u, k, ox, oy, true);
  }
  for (const c of vpool.splice(0)) c.width = c.height = 0;
  vcache = { key, ox, oy, mx, my, parts };
}
function drawView(g, dpr, live) {
  const { k, ox, oy } = st.view, bgc = outBg();
  if (!live) {
    dropView();
    pixStale();
    if (bgc) { g.fillStyle = bgc; g.fillRect(ox, oy, st.W * k, st.H * k); }
    drawLayers(g, k, ox, oy, true);
    return;
  }
  const pan = st.drag?.mode === "pan", W = g.canvas.width, H = g.canvas.height;
  const key = [W, H, dpr, k, st.W, st.H, bgc, st.layers.length, st.lcrop?.id, pan, live.length ? live.map((l) => l.id).join() : st.ver].join("|");
  const v = vcache, near = v && (pan ? Math.abs(ox - v.ox) * dpr <= v.mx && Math.abs(oy - v.oy) * dpr <= v.my : ox === v.ox && oy === v.oy);
  if (!near || v.key !== key) buildView(g, k, ox, oy, dpr, live, key, pan ? Math.round(W / 4) : 0, pan ? Math.round(H / 4) : 0, bgc);
  const C = vcache, dx = Math.round((ox - C.ox) * dpr) - C.mx, dy = Math.round((oy - C.oy) * dpr) - C.my;
  for (const p of C.parts) {
    if (p.u) { drawUnit(g, p.u, k, ox, oy, true); continue; }
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(p.cv, dx, dy);
    g.restore();
  }
}
// 次の画面の更新でまとめて描く(ポインターを動かすたびに描くと、描画が追いつかなくなる)
let soonId = 0, soonLive = null;
function drawSoon(live = null) {
  if (soonId) { soonLive = soonLive && live ? [...new Set([...soonLive, ...live])] : null; return; }
  soonLive = live;
  soonId = requestAnimationFrame(() => { soonId = 0; const l = soonLive; soonLive = null; draw(l); });
}
function draw(live = null) {
  if (!ui) return;
  if (!Array.isArray(live)) live = null;
  if (soonId) { cancelAnimationFrame(soonId); soonId = 0; live = live && soonLive ? [...new Set([...soonLive, ...live])] : null; soonLive = null; }
  const cv = $(".stage > canvas");
  const r = layout();
  const dpr = window.devicePixelRatio || 1;
  const cw = Math.max(1, Math.round(r.width * dpr)), ch = Math.max(1, Math.round(r.height * dpr));
  if (cv.width !== cw) cv.width = cw;
  if (cv.height !== ch) cv.height = ch;
  const g = cv.getContext("2d");
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, r.width, r.height);
  updZoomv();
  if (!st.layers.length) { placeTextBox(); placeImageBox(); placeCropBox(); placeLayerCropBox(); return; }
  const { k, ox, oy } = st.view;
  const bgc = outBg(), vbg = bgc ? null : viewBgColor(), chk = !bgc && !vbg;
  viewDraw = true;
  try { drawView(g, dpr, live); } finally { viewDraw = false; }
  if (chk) {
    const pat = checkerPattern(g, dpr, ox, oy);
    if (pat) { g.save(); g.globalCompositeOperation = "destination-over"; g.fillStyle = pat; g.fillRect(ox, oy, st.W * k, st.H * k); g.restore(); }
  }
  if (vbg) { g.save(); g.globalCompositeOperation = "destination-over"; g.fillStyle = vbg; g.fillRect(ox, oy, st.W * k, st.H * k); g.restore(); }
  g.save();
  g.fillStyle = "rgba(10,12,16,0.55)";
  g.beginPath();
  g.rect(0, 0, r.width, r.height);
  g.rect(ox, oy, st.W * k, st.H * k);
  g.fill("evenodd");
  if (st.fhl?.on) {
    const lw = st.fhl.w;
    g.strokeStyle = st.fhl.color;
    g.lineWidth = lw;
    g.strokeRect(ox - lw / 2, oy - lw / 2, st.W * k + lw, st.H * k + lw);
  } else {
    g.strokeStyle = ovc("artboard", "#56606e");
    g.lineWidth = 1;
    g.strokeRect(ox - 0.5, oy - 0.5, st.W * k + 1, st.H * k + 1);
  }
  g.restore();
  placeTextBox();
  placeImageBox();
  placeCropBox();
  placeLayerCropBox();
  const LC = lcropLayer();
  if (LC && cropOf(LC).shape !== "rect") {
    const c = cropOf(LC), sc = (k * (LC.w / c.w + LC.h / c.h)) / 2;
    g.save();
    layerTransform(g, LC);
    cropShapePath(g, c);
    g.lineWidth = 1.5 / sc;
    g.setLineDash([5 / sc, 4 / sc]);
    g.strokeStyle = ovc("crop", "#ffd24d");
    g.stroke();
    g.restore();
  }
  const A = activeImg();
  if (A && A.paint && !A.hidden) {
    const sc = (k * A.w) / cropOf(A).w;
    const b = st.drag ? null : paintBox();
    g.save();
    g.globalAlpha = 0.45;
    layerTransform(g, A);
    if (st.paint._dirty !== false || st.paint._box !== null) g.drawImage(tintedPaint(), 0, 0);
    if (b) {
      g.globalAlpha = 1;
      g.strokeStyle = ovc("remove", "#ff5d5d");
      g.lineWidth = 1 / sc;
      g.setLineDash([6 / sc, 4 / sc]);
      g.strokeRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
    }
    g.restore();
  }
  drawEditCaret(g);
  drawPathGuide(g);
  if (clone?.active() && A && !A.hidden && !panning()) {
    g.save();
    layerTransform(g, A);
    clone.cursor(g, st.mouse && !picking() && toImg(st.mouse.x, st.mouse.y), cropOf(A).w / (k * A.w));
    g.restore();
  }
  if (st.mouse && !picking() && BRUSH_TOOLS.includes(st.tool) && !panning()) {
    const rad = Math.max(1, ((st.tool === "paint" ? curBrush().size : st.brush) / 2) * k * (A ? A.w / cropOf(A).w : 1));
    g.save();
    g.strokeStyle = ovc("brush", "#fff");
    g.lineWidth = 1;
    g.beginPath();
    g.arc(st.mouse.x, st.mouse.y, rad, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = ovc("brush2", "#000");
    g.beginPath();
    g.arc(st.mouse.x, st.mouse.y, rad + 1, 0, Math.PI * 2);
    g.stroke();
    g.restore();
  }
}
function lineRanges(text, lines) {
  const out = [];
  let pos = 0;
  for (const ln of lines) {
    let i = ln === "" ? pos : text.indexOf(ln, pos);
    if (i < 0) i = pos;
    out.push([i, i + ln.length]);
    pos = i + ln.length;
    if (text[pos] === "\n") pos += 1;
  }
  return out;
}
function caretGeom(t) {
  const L = layoutOf(t), text = String(t.text ?? "");
  const ranges = lineRanges(text, L.lines);
  measureG.font = L.font;
  const top = -L.th / 2 + L.ow;
  const xAt = (r, i) => lineX(L, t, r) + measureG.measureText(L.lines[r].slice(0, Math.max(0, Math.min(i, ranges[r][1]) - ranges[r][0]))).width;
  const rowOf = (i) => { let r = 0; for (let j = 0; j < ranges.length; j++) if (ranges[j][0] <= i) r = j; return r; };
  return { L, ranges, top, xAt, rowOf, lh: L.lineH, ch: L.lineH - Math.round(((t.size || 0.08) * st.H) * 0.2) };
}
function textIndexAt(t, sx, sy) {
  const d = toDoc(sx, sy), a = (-(t.rot || 0) * Math.PI) / 180;
  const dx = d.x - t.x * st.W, dy = d.y - t.y * st.H;
  const lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a);
  const G = caretGeom(t);
  const r = clamp(Math.floor((ly - G.top) / G.lh), 0, G.ranges.length - 1);
  const [s0, e0] = G.ranges[r];
  let best = s0, bd = Infinity;
  for (let i = s0; i <= e0; i++) { const x = G.xAt(r, i), dd = Math.abs(x - lx); if (dd < bd) { bd = dd; best = i; } }
  return best;
}
function editSource() {
  const t = selText();
  if (!t || t.hidden) return null;
  const ov = $('[data-c="tedit"]');
  if (st.tedit === t.id) return { t, el: ov };
  const side = $('[data-c="txinsp"] [data-k="text"]');
  if (side && document.activeElement === side) return { t, el: side };
  return null;
}
function drawEditCaret(g) {
  const src = editSource();
  if (!src) return;
  const { t, el } = src, { k, ox, oy } = st.view;
  const G = caretGeom(t), L = G.L;
  g.save();
  g.translate(ox + t.x * st.W * k, oy + t.y * st.H * k);
  g.scale(k, k);
  g.rotate(((t.rot || 0) * Math.PI) / 180);
  g.strokeStyle = ovc("textedit", "#ffb020");
  g.lineWidth = 1.5 / k;
  g.setLineDash([5 / k, 3 / k]);
  g.strokeRect(-L.w / 2, -L.h / 2, L.w, L.h);
  g.setLineDash([]);
  const a = Math.min(el.selectionStart ?? 0, el.selectionEnd ?? 0), b = Math.max(el.selectionStart ?? 0, el.selectionEnd ?? 0);
  if (a !== b) {
    g.fillStyle = "rgba(79,139,255,0.38)";
    G.ranges.forEach(([s0, e0], r) => {
      const x0 = G.xAt(r, Math.max(a, s0)), x1 = G.xAt(r, Math.min(b, e0));
      const y = G.top + r * G.lh;
      if (b > s0 && a <= e0 && (x1 > x0 || (a <= s0 && b > e0))) g.fillRect(x0, y, Math.max(x1 - x0, 4 / k), G.ch);
    });
  } else if (st.blink) {
    const r = G.rowOf(a), x = G.xAt(r, a), y = G.top + r * G.lh;
    g.fillStyle = ovc("caret", "#ffb020");
    g.fillRect(x - 1 / k, y, 2 / k, G.ch);
    if (el.dataset.c === "tedit") {
      const a2 = ((t.rot || 0) * Math.PI) / 180, px = x, py = y + G.ch;
      const cx = ox + (t.x * st.W + px * Math.cos(a2) - py * Math.sin(a2)) * k, cy = oy + (t.y * st.H + px * Math.sin(a2) + py * Math.cos(a2)) * k;
      el.style.left = `${Math.round(cx)}px`;
      el.style.top = `${Math.round(cy - 20)}px`;
    }
  }
  g.restore();
}
// 打っている所が画面の外へ出たら、見えるところまで表示位置を動かす(アートボードの外側は、動いた先でもそのまま続く)
function followCaret() {
  const src = editSource();
  if (!src || src.el.selectionStart !== src.el.selectionEnd) return;
  const { t, el } = src, v = st.view, r = $(".stage > canvas").getBoundingClientRect(), G = caretGeom(t), i = el.selectionStart ?? 0, row = G.rowOf(i);
  const a = ((t.rot || 0) * Math.PI) / 180, x = G.xAt(row, i), y = G.top + row * G.lh;
  const P = [y, y + G.ch].map((q) => [v.ox + (t.x * st.W + x * Math.cos(a) - q * Math.sin(a)) * v.k, v.oy + (t.y * st.H + x * Math.sin(a) + q * Math.cos(a)) * v.k]);
  const move = (p, size, pad) => { const lo = Math.min(...p), hi = Math.max(...p); return lo < pad ? pad - lo : hi > size - pad ? Math.max(size - pad - hi, pad - lo) : 0; };
  const dx = move(P.map((p) => p[0]), r.width, Math.min(48, r.width * 0.1)), dy = move(P.map((p) => p[1]), r.height, Math.min(24, r.height * 0.1));
  if (!dx && !dy) return;
  v.px += dx; v.py += dy;
  draw();
}
let blinkTimer = 0;
const editLive = () => { const t = selText(); return t ? [t] : []; };
function blinkOn(on) {
  clearInterval(blinkTimer);
  st.blink = true;
  if (on) blinkTimer = setInterval(() => { if (!editSource()) { clearInterval(blinkTimer); return; } st.blink = !st.blink; draw(editLive()); }, 530);
}
const tapEd = { last: null };
function tapEdit(e, double) {
  const x0 = e.clientX, y0 = e.clientY, t0 = performance.now();
  const up = (u) => {
    if (u.pointerId !== e.pointerId) return;
    window.removeEventListener("pointerup", up, true);
    if (Math.hypot(u.clientX - x0, u.clientY - y0) > 8 || performance.now() - t0 > 600) { tapEd.last = null; return; }
    if (double) { const L = tapEd.last, now = performance.now(); tapEd.last = { x: u.clientX, y: u.clientY, t: now }; if (!L || now - L.t > 400 || Math.hypot(L.x - u.clientX, L.y - u.clientY) > 24) return; tapEd.last = null; }
    const cx = u.clientX, cy = u.clientY;
    setTimeout(() => { const t = selText(); if (!t || st.tedit != null) return; if (t.locked) { lockedNotify(); return; } const r = document.querySelector("#cca-imged .stage > canvas").getBoundingClientRect(); beginTextEdit(t, textIndexAt(t, cx - r.left, cy - r.top)); }, 0);
  };
  window.addEventListener("pointerup", up, true);
}
function beginTextEdit(t, at) {
  if (!t || st.busy) return;
  endBg();
  st.tsel = t.id; st.isel = null;
  if (!["text", "select"].includes(st.tool)) st.tool = "select";
  st.tedit = t.id;
  const ta = $('[data-c="tedit"]');
  ta.value = String(t.text ?? "");
  ta._ccaStart = ta.value;
  st.teditPushed = false;
  refresh();
  ta.focus({ preventScroll: true });
  const i = at ?? ta.value.length;
  ta.setSelectionRange(i, i);
  blinkOn(true);
  draw();
}
function endTextEdit() {
  if (st.tedit == null) return;
  st.tedit = null;
  const ta = $('[data-c="tedit"]');
  if (document.activeElement === ta) ta.blur();
  blinkOn(false);
  ui.focus({ preventScroll: true });
  refresh();
}
function onEditInput() {
  const t = selText();
  if (!t || st.tedit !== t.id) return;
  const ta = $('[data-c="tedit"]');
  if (!st.teditPushed) { pushUndo(true); st.teditPushed = true; }
  keepTextEdge(t, () => { t.text = ta.value; });
  st.dirty = true;
  st.blink = true;
  draw([t]);
  syncTextInsp();
  renderTextList();
  renderLayers();
}
function editPointer(e, sx, sy) {
  const t = selText();
  const ta = $('[data-c="tedit"]');
  if (!t || st.tedit !== t.id || textAt(sx, sy) !== t) return false;
  e.preventDefault();
  const i0 = textIndexAt(t, sx, sy);
  ta.focus({ preventScroll: true });
  ta.setSelectionRange(i0, i0);
  st.blink = true;
  draw();
  const r = $(".stage > canvas").getBoundingClientRect();
  const move = (ev) => {
    const i = textIndexAt(t, ev.clientX - r.left, ev.clientY - r.top);
    ta.setSelectionRange(Math.min(i0, i), Math.max(i0, i), i < i0 ? "backward" : "forward");
    drawSoon(editLive());
  };
  const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  return true;
}
let chkTile = null, chkKey = "";
function checkerPattern(g, dpr, ox, oy) {
  const a = ovc("checker", "#eeeeee"), b = ovc("checker2", "#bbbbbb"), key = `${a}|${b}|${dpr}`;
  if (!chkTile || chkKey !== key) {
    const n = Math.max(2, Math.round(16 * dpr)), t = document.createElement("canvas"); t.width = t.height = n;
    const x = t.getContext("2d"), h = n / 2;
    x.fillStyle = a; x.fillRect(0, 0, n, n); x.fillStyle = b; x.fillRect(0, 0, h, h); x.fillRect(h, h, h, h);
    chkTile = t; chkKey = key;
  }
  const pat = g.createPattern(chkTile, "repeat");
  try { pat.setTransform(new DOMMatrix([1 / dpr, 0, 0, 1 / dpr, ox, oy])); } catch { }
  return pat;
}
function thumbChecker(c) {
  const g = c.getContext("2d");
  g.fillStyle = ovc("checker", "#eeeeee"); g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = ovc("checker2", "#bbbbbb");
  for (let y = 0; y < c.height; y += 4) for (let x = (y / 4) % 2 ? 4 : 0; x < c.width; x += 8) g.fillRect(x, y, 4, 4);
}
function viewBgColor() { const v = viewBg(); return v.mode === "white" ? "#ffffff" : v.mode === "black" ? "#000000" : v.mode === "color" ? v.color : null; }
function outBg() {
  const o = st.out || {};
  if (o.bg === "transparent" || !o.bg) return o.fmt === "jpeg" ? "#ffffff" : null;
  return o.bg === "white" ? "#ffffff" : o.bg === "black" ? "#000000" : o.color || "#ffffff";
}
function docToLayer(L, x, y) {
  const a = (-(L.rot || 0) * Math.PI) / 180, dx = x - L.cx, dy = y - L.cy;
  let rx = dx * Math.cos(a) - dy * Math.sin(a), ry = dx * Math.sin(a) + dy * Math.cos(a);
  if (L.warp) { const iv = hInv(homog(warpQuad(L)), rx, ry); rx = (iv.u - 0.5) * L.w; ry = (iv.v - 0.5) * L.h; }
  const c = cropOf(L);
  return { x: (rx * c.w) / L.w + c.x + c.w / 2, y: (ry * c.h) / L.h + c.y + c.h / 2 };
}
const warpQuad = (L) => { const w = L.w / 2, h = L.h / 2, o = L.warp; return [[-w + o[0][0], -h + o[0][1]], [w + o[1][0], -h + o[1][1]], [w + o[2][0], h + o[2][1]], [-w + o[3][0], h + o[3][1]]]; };
function homog(q) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  let g = 0, h = 0;
  if (Math.abs(dx3) > 1e-9 || Math.abs(dy3) > 1e-9) { const den = dx1 * dy2 - dx2 * dy1 || 1e-9; g = (dx3 * dy2 - dx2 * dy3) / den; h = (dx1 * dy3 - dx3 * dy1) / den; }
  return { a: x1 - x0 + g * x1, b: x3 - x0 + h * x3, c: x0, d: y1 - y0 + g * y1, e: y3 - y0 + h * y3, f: y0, g, h };
}
const hPt = (m, u, v) => { const w = m.g * u + m.h * v + 1; return [(m.a * u + m.b * v + m.c) / w, (m.d * u + m.e * v + m.f) / w]; };
function hInv(m, x, y) {
  const { a, b, c, d, e, f, g, h } = m;
  const u = (e - f * h) * x + (c * h - b) * y + (b * f - c * e), v = (f * g - d) * x + (a - c * g) * y + (c * d - a * f), w = (d * h - e * g) * x + (b * g - a * h) * y + (a * e - b * d);
  return { u: u / (w || 1e-9), v: v / (w || 1e-9) };
}
function drawWarped(g, src, q, grow = 0.6) {
  const m = homog(q), N = 10, sw = src.width, sh = src.height;
  const tri = (s0, s1, s2, d0, d1, d2) => {
    const det = (s1[0] - s0[0]) * (s2[1] - s0[1]) - (s2[0] - s0[0]) * (s1[1] - s0[1]);
    if (Math.abs(det) < 1e-9) return;
    const a = ((d1[0] - d0[0]) * (s2[1] - s0[1]) - (d2[0] - d0[0]) * (s1[1] - s0[1])) / det;
    const c = ((d2[0] - d0[0]) * (s1[0] - s0[0]) - (d1[0] - d0[0]) * (s2[0] - s0[0])) / det;
    const b = ((d1[1] - d0[1]) * (s2[1] - s0[1]) - (d2[1] - d0[1]) * (s1[1] - s0[1])) / det;
    const d = ((d2[1] - d0[1]) * (s1[0] - s0[0]) - (d1[1] - d0[1]) * (s2[0] - s0[0])) / det;
    const cx = (d0[0] + d1[0] + d2[0]) / 3, cy = (d0[1] + d1[1] + d2[1]) / 3;
    const ex = (p) => { const dx = p[0] - cx, dy = p[1] - cy, n = Math.hypot(dx, dy) || 1; return [p[0] + (dx / n) * grow, p[1] + (dy / n) * grow]; };
    g.save();
    g.beginPath();
    for (const [i, p] of [ex(d0), ex(d1), ex(d2)].entries()) { if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); }
    g.closePath();
    g.clip();
    g.transform(a, b, c, d, d0[0] - a * s0[0] - c * s0[1], d0[1] - b * s0[0] - d * s0[1]);
    g.drawImage(src, 0, 0);
    g.restore();
  };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u0 = i / N, u1 = (i + 1) / N, v0 = j / N, v1 = (j + 1) / N;
    const S = (u, v) => [u * sw, v * sh], D = (u, v) => hPt(m, u, v);
    tri(S(u0, v0), S(u1, v0), S(u0, v1), D(u0, v0), D(u1, v0), D(u0, v1));
    tri(S(u1, v0), S(u1, v1), S(u0, v1), D(u1, v0), D(u1, v1), D(u0, v1));
  }
}
function layerTransform(g, L, k = st.view.k, ox = st.view.ox, oy = st.view.oy) {
  const c = cropOf(L);
  g.translate(ox + L.cx * k, oy + L.cy * k);
  g.rotate(((L.rot || 0) * Math.PI) / 180);
  g.scale((k * L.w) / c.w, (k * L.h) / c.h);
  g.translate(-(c.x + c.w / 2), -(c.y + c.h / 2));
}
function drawTextItem(g, t, k, ox, oy) {
  if (viewDraw) {
    const m = g.getTransform(), pic = textPic(t, k * m.a);
    if (pic) {
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(pic.cv, Math.round((ox + t.x * st.W * k) * m.a + m.e) + pic.x, Math.round((oy + t.y * st.H * k) * m.d + m.f) + pic.y);
      g.restore();
      return;
    }
  }
  const L = layoutOf(t);
  g.save();
  g.translate(ox + t.x * st.W * k, oy + t.y * st.H * k);
  g.scale(k, k);
  g.rotate(((t.rot || 0) * Math.PI) / 180);
  g.globalAlpha = clamp(t.opacity ?? 1, 0, 1);
  drawTextAt(g, t, L, L.font);
  g.restore();
}
const clipOf = (l) => (l?.clip === "in" || l?.clip === "out" ? l.clip : "");
function clipBaseIndex(i) { for (let j = i - 1; j >= 0; j--) if (!clipOf(st.layers[j])) return j; return -1; }
function clipGroup(i) { const out = []; for (let j = i + 1; j < st.layers.length && clipOf(st.layers[j]); j++) out.push(st.layers[j]); return out; }
const clipHidesBase = (i) => !clipOf(st.layers[i]) && clipGroup(i).some((c) => !c.hidden && c.clipHide);
const clipTmp = [document.createElement("canvas"), document.createElement("canvas")];
function clipCtx(n, g) {
  const c = clipTmp[n];
  if (c.width !== g.canvas.width || c.height !== g.canvas.height) { c.width = g.canvas.width; c.height = g.canvas.height; }
  const x = c.getContext("2d");
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.globalAlpha = 1;
  x.globalCompositeOperation = "source-over";
  x.clearRect(0, 0, c.width, c.height);
  x.setTransform(g.getTransform());
  return x;
}
const blendTmp = document.createElement("canvas");
function drawBlend(g, l, k, ox, oy, view) {
  const mode = blendOf(l);
  if (!mode) { drawOne(g, l, k, ox, oy, view); return; }
  if (blendTmp.width !== g.canvas.width || blendTmp.height !== g.canvas.height) { blendTmp.width = g.canvas.width; blendTmp.height = g.canvas.height; }
  const x = blendTmp.getContext("2d");
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = "source-over"; x.clearRect(0, 0, blendTmp.width, blendTmp.height);
  x.setTransform(g.getTransform());
  drawOne(x, l, k, ox, oy, view);
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = mode; g.drawImage(blendTmp, 0, 0); g.restore();
}
// いっしょに描くひとまとまり(下地のレイヤーと、それで切り抜くレイヤー)
function layerUnits() {
  const Ls = st.layers, out = [];
  for (let i = 0; i < Ls.length; i++) if (!(clipOf(Ls[i]) && clipBaseIndex(i) >= 0)) out.push({ l: Ls[i], i, grp: clipGroup(i) });
  return out;
}
function drawLayers(g, k, ox, oy, view = false) {
  for (const u of layerUnits()) if (view || !u.l.guide) drawUnit(g, u, k, ox, oy, view);
}
function drawUnit(g, { l, i, grp }, k, ox, oy, view) {
  if (!grp.length) { if (!l.hidden) drawBlend(g, l, k, ox, oy, view); return; }
  if (!l.hidden && !clipHidesBase(i)) drawBlend(g, l, k, ox, oy, view);
  const bg = clipCtx(0, g);
  if (!l.hidden) drawOne(bg, l, k, ox, oy, view);
  for (const c of grp) {
    if (c.hidden) continue;
    const cg = clipCtx(1, g);
    drawOne(cg, c, k, ox, oy, view);
    cg.setTransform(1, 0, 0, 1, 0, 0);
    cg.globalCompositeOperation = clipOf(c) === "out" ? "destination-out" : "destination-in";
    cg.drawImage(clipTmp[0], 0, 0);
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.globalCompositeOperation = blendOf(c) || "source-over";
    g.drawImage(clipTmp[1], 0, 0);
    g.restore();
  }
}
function drawOne(g, l, k, ox, oy, view) {
  {
    if (l.kind === "image") {
      g.save();
      g.globalAlpha = clamp(l.opacity ?? 1, 0, 1);
      g.imageSmoothingEnabled = !view || (k * l.w) / cropOf(l).w < 2;
      g.imageSmoothingQuality = "high";
      if (l.warp) {
        g.translate(ox + l.cx * k, oy + l.cy * k);
        g.rotate(((l.rot || 0) * Math.PI) / 180);
        g.scale(k, k);
        const q = warpQuad(l);
        if (!viewDraw) drawWarped(g, layerPixels(l), q, 0.6 / k);
        else {
          const c = cropOf(l), s = Math.max(...scaleOf(g)), len = (a, b) => Math.hypot(q[a][0] - q[b][0], q[a][1] - q[b][1]);
          drawWarped(g, warpSource(l, s * Math.max(Math.max(len(0, 1), len(2, 3)) / c.w, Math.max(len(1, 2), len(3, 0)) / c.h)), q, 0.6 / k);
        }
        g.restore();
        return;
      }
      layerTransform(g, l, k, ox, oy);
      if (view && st.lcrop?.id === l.id) { g.save(); g.globalAlpha *= 0.3; g.drawImage(l.cv, 0, 0); g.restore(); }
      const olr = layerOutline(l);
      if (olr) g.drawImage(olr.cv, olr.x, olr.y, olr.w, olr.h);
      drawImageLocal(g, l);
      const oli = layerInner(l);
      if (oli) g.drawImage(oli.cv, oli.x, oli.y, oli.w, oli.h);
      g.restore();
    } else if (l.kind === "shape") drawShape(g, l, k, ox, oy);
    else drawTextItem(g, l, k, ox, oy);
  }
}
function renderComposite(scale = 1) {
  const c = canvasOf(Math.max(1, Math.round(st.W * scale)), Math.max(1, Math.round(st.H * scale)));
  const g = c.getContext("2d");
  const bgc = outBg();
  if (bgc) { g.fillStyle = bgc; g.fillRect(0, 0, c.width, c.height); }
  drawLayers(g, scale, 0, 0, false);
  return c;
}
function updZoomv() {
  const el = $('[data-c="zoomv"]');
  if (!el) return;
  if (!st.layers.length) { el.textContent = ""; return; }
  let s = `${st.W} × ${st.H}・${Math.round(st.view.k * 100)}%`;
  if (st.mouse) { const d = toDoc(st.mouse.x, st.mouse.y); s += `   x:${Math.floor(d.x)} y:${Math.floor(d.y)}`; }
  el.textContent = s;
}
const toDoc = (sx, sy) => ({ x: (sx - st.view.ox) / st.view.k, y: (sy - st.view.oy) / st.view.k });
const toImg = (sx, sy) => { const d = toDoc(sx, sy), A = activeImg(); return A ? docToLayer(A, d.x, d.y) : d; };
const panning = () => st.tool === "pan" || st.space || st.drag?.mode === "pan";

const CROP_SHAPES = SHAPES;
const cropShapePath = (g, c) => cutShapePath(g, c);
function cropOf(L) {
  const W0 = L.cv.width, H0 = L.cv.height, c = L.crop;
  if (!c) return { x: 0, y: 0, w: W0, h: H0, shape: "rect" };
  const x = clamp(Math.round(c.x) || 0, 0, W0 - 1), y = clamp(Math.round(c.y) || 0, 0, H0 - 1);
  return { ...c, x, y, w: clamp(Math.round(c.w) || W0, 1, W0 - x), h: clamp(Math.round(c.h) || H0, 1, H0 - y), shape: c.shape || "rect" };
}
const featherMasks = new WeakMap();
const featherTmp = document.createElement("canvas");
function cropMask(l, c) {
  const f = clamp(Number(c.feather) || 0, 0, 0.5) * featherBase(c);
  if (f < 0.5 && !c.invert) return null;
  const key = JSON.stringify([c.x, c.y, c.w, c.h, c.shape, c.radius, c.points, c.feather, !!c.invert, ...PAT_KEYS.map((k) => c[k])]);
  const hit = featherMasks.get(l);
  if (hit?.key === key) return hit.cv;
  const sc = Math.min(1, 1024 / Math.max(c.w, c.h)), mw = Math.max(1, Math.round(c.w * sc)), mh = Math.max(1, Math.round(c.h * sc));
  const m = canvasOf(mw, mh), g = m.getContext("2d", { willReadFrequently: true });
  g.scale(mw / c.w, mh / c.h);
  g.translate(-c.x, -c.y);
  cropShapePath(g, c);
  g.fillStyle = "#fff";
  g.fill();
  g.globalCompositeOperation = "destination-out";
  g.lineWidth = f;
  g.lineJoin = "round";
  if (f >= 0.5) g.stroke();
  const img = g.getImageData(0, 0, mw, mh), d = img.data;
  let a = new Float32Array(mw * mh);
  for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3] / 255;
  const r = Math.max(1, Math.round((f * sc) / 4));
  if (f >= 0.5) for (let i = 0; i < 3; i++) a = boxBlur(a, mw, mh, r);
  if (c.invert) for (let i = 0; i < a.length; i++) a[i] = 1 - a[i];
  for (let i = 0; i < a.length; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255; d[i * 4 + 3] = Math.round(clamp(a[i], 0, 1) * 255); }
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = "copy";
  g.putImageData(img, 0, 0);
  featherMasks.set(l, { key, cv: m });
  return m;
}
function drawImageLocal(g, l) {
  if (!l.crop) { drawSrc(g, l, 0, 0, l.cv.width, l.cv.height, 0, 0, l.cv.width, l.cv.height); return; }
  const c = cropOf(l), mask = cropMask(l, c);
  if (mask) {
    if (viewDraw) { g.drawImage(maskedPic(g, l, c, mask), c.x, c.y, c.w, c.h); return; }
    if (featherTmp.width !== c.w || featherTmp.height !== c.h) { featherTmp.width = c.w; featherTmp.height = c.h; }
    const tg = featherTmp.getContext("2d");
    tg.globalCompositeOperation = "source-over";
    tg.clearRect(0, 0, c.w, c.h);
    drawSrc(tg, l, c.x, c.y, c.w, c.h, 0, 0, c.w, c.h);
    tg.globalCompositeOperation = "destination-in";
    tg.drawImage(mask, 0, 0, c.w, c.h);
    tg.globalCompositeOperation = "source-over";
    g.drawImage(featherTmp, c.x, c.y);
    return;
  }
  g.save();
  if (c.shape !== "rect") { cropShapePath(g, c); g.clip(); }
  drawSrc(g, l, c.x, c.y, c.w, c.h, c.x, c.y, c.w, c.h);
  g.restore();
}
function layerPixels(l) {
  if (!l.crop) return srcOf(l, true);
  const c = cropOf(l), out = canvasOf(c.w, c.h), g = out.getContext("2d");
  g.translate(-c.x, -c.y);
  drawImageLocal(g, l);
  return out;
}
const hitG = canvasOf(1, 1).getContext("2d");
function inCrop(l, q) {
  const c = cropOf(l);
  if (q.x < c.x || q.y < c.y || q.x >= c.x + c.w || q.y >= c.y + c.h) return false;
  if (c.shape === "rect") return true;
  cropShapePath(hitG, c);
  return hitG.isPointInPath(q.x, q.y);
}
function setLayerCrop(L, nc) {
  const c0 = cropOf(L), sx = L.w / c0.w, sy = L.h / c0.h, W0 = L.cv.width, H0 = L.cv.height;
  const w = clamp(Math.round(nc.w ?? c0.w), Math.min(4, W0), W0), h = clamp(Math.round(nc.h ?? c0.h), Math.min(4, H0), H0);
  const x = clamp(Math.round(nc.x ?? c0.x), 0, W0 - w), y = clamp(Math.round(nc.y ?? c0.y), 0, H0 - h);
  const dx = (x + w / 2 - (c0.x + c0.w / 2)) * sx, dy = (y + h / 2 - (c0.y + c0.h / 2)) * sy, a = ((L.rot || 0) * Math.PI) / 180;
  L.cx += dx * Math.cos(a) - dy * Math.sin(a);
  L.cy += dx * Math.sin(a) + dy * Math.cos(a);
  L.w = w * sx; L.h = h * sy;
  const shape = nc.shape ?? c0.shape, c = { x, y, w, h, shape };
  const radius = nc.radius ?? L.crop?.radius, points = nc.points ?? L.crop?.points, feather = nc.feather ?? L.crop?.feather;
  if (radius != null) c.radius = radius;
  if (points != null) c.points = points;
  if (feather > 0) c.feather = feather;
  if (nc.invert ?? L.crop?.invert) c.invert = true;
  for (const k of PAT_KEYS) { const v = nc[k] ?? L.crop?.[k]; if (v != null) c[k] = v; }
  if (L.crop?.alt && !("alt" in nc)) c.alt = L.crop.alt;
  L.crop = x === 0 && y === 0 && w === W0 && h === H0 && shape === "rect" && !c.feather ? null : c;
}
function layerCropRatio(L) {
  const v = st.lcrop?.ratio || "free";
  if (v === "free") return 0;
  const c = cropOf(L);
  if (v === "orig") return L.cv.width / L.cv.height;
  const [a, b] = v.split(":").map(Number);
  return (a / b) * ((L.h / c.h) / (L.w / c.w));
}
function fitLayerCropRatio(L) {
  const r = layerCropRatio(L);
  if (!r) return;
  const c = cropOf(L);
  let w = c.w, h = c.h;
  if (w / h > r) w = h * r; else h = w / r;
  const f = Math.min(1, L.cv.width / w, L.cv.height / h);
  w *= f; h *= f;
  setLayerCrop(L, { x: c.x + (c.w - w) / 2, y: c.y + (c.h - h) / 2, w, h });
}
function startLayerCrop() {
  const L = selImage();
  if (!L || st.busy) return;
  endBg();
  if (st.crop) endCrop(false);
  st.lcrop = { id: L.id, before: undoSnap(), L0: { crop: L.crop, cx: L.cx, cy: L.cy, w: L.w, h: L.h } };
  if (st.tool !== "select") st.tool = "select";
  delete $('[data-c="lyinsp"]').dataset.for;
  refresh();
}
function endLayerCrop(apply) {
  const lc = st.lcrop;
  if (!lc) return;
  st.lcrop = null;
  const L = st.layers.find((l) => l.id === lc.id);
  if (L) {
    const changed = JSON.stringify(L.crop || null) !== JSON.stringify(lc.L0.crop || null);
    if (!apply) Object.assign(L, lc.L0);
    else if (changed) {
      st.undo.push(lc.before);
      if (st.undo.length > MAX_UNDO) st.undo.shift();
      st.redo = [];
      st.dirty = true;
      ctx.notify(T(L.crop ? "レイヤーをトリミングしました(元に戻せます)" : "トリミングを外しました"), "info");
    }
  }
  delete $('[data-c="lyinsp"]').dataset.for;
  refresh();
}
const lcropLayer = () => (st.lcrop ? st.layers.find((l) => l.id === st.lcrop.id) || null : null);
function placeLayerCropBox() {
  const box = $('[data-c="lcbox"]'), L = lcropLayer();
  if (!L || !st.layers.length) { box.style.display = "none"; return; }
  if (!box.firstChild) box.innerHTML = `${bboxHtml("all")}<span class="cdim"></span>`;
  const { k, ox, oy } = st.view;
  Object.assign(box.style, {
    display: "block", width: `${L.w * k}px`, height: `${L.h * k}px`,
    left: `${ox + L.cx * k - (L.w * k) / 2}px`, top: `${oy + L.cy * k - (L.h * k) / 2}px`,
    transform: Math.abs(L.rot || 0) > 0.01 ? `rotate(${L.rot}deg)` : "",
  });
  const c = cropOf(L);
  box.querySelector(".cdim").textContent = `${c.w} × ${c.h}`;
}
function startLayerCropDrag(e) {
  const L = lcropLayer();
  if (!L) return;
  e.preventDefault();
  e.stopPropagation();
  const hd = e.target.dataset?.h || "move", c0 = cropOf(L), k = st.view.k;
  const sx = (L.w / c0.w) * k, sy = (L.h / c0.h) * k, a = (-(L.rot || 0) * Math.PI) / 180, W0 = L.cv.width, H0 = L.cv.height;
  const x0 = e.clientX, y0 = e.clientY;
  const move = (ev) => {
    const mx = ev.clientX - x0, my = ev.clientY - y0;
    const dx = (mx * Math.cos(a) - my * Math.sin(a)) / sx, dy = (mx * Math.sin(a) + my * Math.cos(a)) / sy;
    let { x, y, w, h } = c0;
    if (hd === "move") { x = clamp(x + dx, 0, W0 - w); y = clamp(y + dy, 0, H0 - h); }
    else {
      if (hd.includes("w")) { const nx = clamp(x + dx, 0, x + w - 4); w += x - nx; x = nx; }
      if (hd.includes("e")) w = clamp(w + dx, 4, W0 - x);
      if (hd.includes("n")) { const ny = clamp(y + dy, 0, y + h - 4); h += y - ny; y = ny; }
      if (hd.includes("s")) h = clamp(h + dy, 4, H0 - y);
      const r = layerCropRatio(L) || (ev.shiftKey ? c0.w / c0.h : 0);
      if (r) {
        if (hd === "n" || hd === "s") { const nw = h * r; x += (w - nw) / 2; w = nw; }
        else if (hd === "e" || hd === "w") { const nh = w / r; y += (h - nh) / 2; h = nh; }
        else if (w / h > r) { const nw = h * r; if (hd.includes("w")) x += w - nw; w = nw; }
        else { const nh = w / r; if (hd.includes("n")) y += h - nh; h = nh; }
        const f = Math.min(1, W0 / w, H0 / h);
        w *= f; h *= f;
      }
    }
    setLayerCrop(L, { x, y, w, h });
    drawSoon([L]);
    syncLayerInsp();
  };
  const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); renderLayers(); };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
}
function cropInspHtml(L) {
  const c = cropOf(L), on = st.lcrop?.id === L.id;
  const ratio = (v, n) => `<option value="${v}" ${(st.lcrop?.ratio || "free") === v ? "selected" : ""}>${esc(T(n))}</option>`;
  return `<div class="lcrop"><div class="lch">${esc(T("レイヤーのトリミング(範囲・形)"))}</div>
    <label class="fl">${esc(T("形"))}<select data-lk="cshape">${CROP_SHAPES.map(([v, n]) => `<option value="${v}" ${v === c.shape ? "selected" : ""}>${esc(T(n))}</option>`).join("")}</select></label>
    ${c.shape === "rrect" ? lyNum("cradius", "角の丸み(%)", r1((c.radius ?? 0.25) * 100), 0, 100, 1) : ""}
    ${c.shape === "star" ? lyNum("cpoints", "星の角の数", clamp(Math.round(c.points ?? 5), 3, 12), 3, 12, 1) : ""}
    ${PATTERNS.has(c.shape) ? patInspHtml(c) : ""}
    ${lyNum("cfeather", "ぼかす幅(%)", r1((c.feather ?? 0) * 100), 0, 50, 1)}
    <label class="row" style="font-size:13px;margin-top:4px"><input type="checkbox" data-lk="cinvert" ${c.invert ? "checked" : ""}> <span>${esc(T("反転(形の外側を残す)"))}</span></label>
    <div class="row" style="margin-top:4px">${on
    ? `<button class="pri" data-la="lcropok" title="Enter">${esc(T("✂ この範囲でトリミング"))}</button><button data-la="lcropno" title="Esc">${esc(T("やめる"))}</button>`
    : `<button data-la="lcrop" title="${esc(T("画像の上の枠を動かして、トリミングする範囲を決めます"))}">${esc(T("▭ 画面で範囲を指定"))}</button><button data-la="lcropcv" title="${esc(T("キャンバスからはみ出た所を隠します(隠した所も元の画像に残ります)"))}">${esc(T("キャンバスの外を隠す"))}</button><button data-la="lcropoff" ${L.crop ? "" : "disabled"}>${esc(T("トリミングを外す"))}</button>`}</div>
    ${on ? `<label class="fl">${esc(T("比率"))}<select data-lk="cratio">${ratio("free", "自由")}${ratio("orig", "元の画像と同じ")}${ratio("1:1", "1:1(正方形)")}${ratio("4:3", "4:3")}${ratio("3:4", "3:4")}${ratio("16:9", "16:9")}${ratio("9:16", "9:16")}</select></label>` : ""}
    <div class="note">${esc(T("ぼかす幅: 形のふちから内側へ、だんだん透明にします(範囲の短い辺に対しての %。タイル・水玉は 1 つの大きさに対しての %。0 でくっきり)。"))}</div>
    <div class="g2">${lyNum("crx", "左(px)", c.x, 0, L.cv.width - 1, 1)}${lyNum("cry", "上(px)", c.y, 0, L.cv.height - 1, 1)}
    ${lyNum("crw", "幅(px)", c.w, 4, L.cv.width, 1)}${lyNum("crh", "高さ(px)", c.h, 4, L.cv.height, 1)}</div>
    <div class="note">${esc(T(on ? "枠の中をドラッグで範囲を動かし、角・辺で大きさを変えます(Shift で比率をそのまま)。「✂ この範囲でトリミング」(Enter)で決め、「やめる」(Esc)で前に戻ります。"
    : "形を選ぶと、その形でトリミングします(範囲いっぱいの大きさ。星やハートを整った形にするときは、範囲を 1:1 に)。左・上・幅・高さは元の画像の画素です。隠した所も元の画像に残るので、あとから範囲・形を変えたり外したりできます。"))}</div></div>`;
}

function patInspHtml(c) {
  const v = (k) => c[k] ?? PAT_DEF[k], [sz, sp, spy] = patSizeSpace(c), r2 = (x) => Math.round(x * 100) / 100;
  const prow = (k, label, val, min, max, step, smin = min, smax = max) => `<label class="adjrow"><span>${esc(T(label))}</span><input type="range" data-lk="${k}" min="${smin}" max="${smax}" step="${step}" value="${val}"><input type="number" data-lk="${k}" value="${val}" min="${min}" max="${max}" step="${step}"></label>`;
  return `${prow("csize", "大きさ(%)", r2(sz * 100), 0.1, 100, 0.01, 0.1, 30)}${prow("cspace", "横の間隔(%)", r2(sp * 100), -50, 500, 0.01, -50, 100)}${prow("cspacey", "縦の間隔(%)", r2(spy * 100), -50, 500, 0.01, -50, 100)}
    ${prow("coffx", "横にずらす(%)", r1(v("offX") * 100), -100, 100, 1)}${prow("coffy", "縦にずらす(%)", r1(v("offY") * 100), -100, 100, 1)}<div class="g2">
    ${c.shape === "tile" ? lyNum("cround", "角の丸み(%)", r1(v("round") * 100), 0, 100, 1) : ""}</div>
    ${rulesHtml(c.rules, (i, f, val, w) => `<input type="number" data-lk="crule" data-i="${i}" data-f="${f}" value="${val}" style="width:${w}px">`,
    (i) => `<button data-la="ruledel" data-i="${i}" title="${esc(T("この条件を消す"))}">✕</button>`, `<button data-la="ruleadd">＋ ${esc(T("大きさを変える条件を追加"))}</button>`, (x) => esc(T(x)))}
    <label class="row" style="font-size:13px;margin-top:4px"><input type="checkbox" data-lk="cstagger" ${v("stagger") ? "checked" : ""}> <span>${esc(T("一行おきに半分ずらす"))}</span></label>
    <div class="note">${esc(T("大きさ・間隔は形の短い辺に対しての %。間隔をマイナスにすると、となりと重なります(斜めのすき間も埋まります)。「大きさを変える条件」は、上から w 番目の段から x 段おき、その段の左から y 番目から z つおきの物の大きさを変えます(0 おきは毎回。0% で無し)。条件はいくつでも足せて、後の条件が優先です。"))}</div>`;
}

const olOf = (l) => { if (l?.kind !== "image" || !l.ol) return null; const sd = outlineSides(l.ol); return Math.max(sd.t, sd.b, sd.l, sd.r) > 0 ? l.ol : null; };
const olInOf = (l) => (l?.kind === "image" && Number(l.ol?.iw) > 0 ? l.ol : null);
const olInCache = new WeakMap();
function layerInner(l) {
  const ol = olInOf(l);
  if (!ol) return null;
  const c = cropOf(l), s = Math.sqrt(Math.max(1e-6, (l.w / c.w) * (l.h / c.h)));
  const sc = Math.min(1, 1536 / Math.max(c.w, c.h));
  const t = (clamp(Number(ol.iw) || 0, 0, 500) / s) * sc, b = (clamp(Number(ol.ib) || 0, 0, 200) / s) * sc;
  const key = JSON.stringify([l.crop || null, ol.iw, ol.ib, ol.ic, ol.ia, Math.round(s * 1000), sc, l.cv._pv || 0, adjKey(l)]);
  const hit = olInCache.get(l);
  if (hit && hit.key === key && hit.cv === l.cv) return hit.res;
  let src = layerPixels(l);
  if (sc < 1 || src === l.cv) {
    const sm = canvasOf(Math.max(1, Math.round(c.w * sc)), Math.max(1, Math.round(c.h * sc)));
    sm.getContext("2d").drawImage(src, 0, 0, sm.width, sm.height);
    src = sm;
  }
  const cv = innerOutlineCanvas(src, t, b, ol.ic || "#ffffff", clamp(Number(ol.ia ?? 1), 0, 1));
  const res = cv ? { cv, x: c.x, y: c.y, w: c.w, h: c.h } : null;
  olInCache.set(l, { key, cv: l.cv, res });
  return res;
}
const olCache = new WeakMap();
function layerOutline(l) {
  const ol = olOf(l);
  if (!ol) return null;
  const c = cropOf(l), s = Math.sqrt(Math.max(1e-6, (l.w / c.w) * (l.h / c.h)));
  const sc = Math.min(1, 1536 / Math.max(c.w, c.h));
  const sd = outlineSides(ol, 1, 500), t = { t: (sd.t / s) * sc, b: (sd.b / s) * sc, l: (sd.l / s) * sc, r: (sd.r / s) * sc };
  const b = (clamp(Number(ol.blur) || 0, 0, 200) / s) * sc;
  const key = JSON.stringify([l.crop || null, ol, Math.round(s * 1000), Math.round(b * 20), sc, l.cv._pv || 0]);
  const hit = olCache.get(l);
  if (hit && hit.key === key && hit.cv === l.cv) return hit.res;
  let src = layerPixels(l);
  if (sc < 1) {
    const sm = canvasOf(Math.max(1, Math.round(c.w * sc)), Math.max(1, Math.round(c.h * sc)));
    sm.getContext("2d").drawImage(src, 0, 0, sm.width, sm.height);
    src = sm;
  }
  const o = outlineCanvas(src, t, b, ol.color || "#ffffff", clamp(Number(ol.alpha ?? 1), 0, 1));
  const kx = src.width / c.w, ky = src.height / c.h;
  const res = o ? { cv: o.cv, x: c.x - o.pad / kx, y: c.y - o.pad / ky, w: o.cv.width / kx, h: o.cv.height / ky } : null;
  olCache.set(l, { key, cv: l.cv, res });
  return res;
}
function olInspHtml(L) {
  const ol = L.ol || {}, sd = outlineSides(ol);
  return `<div class="lcrop lol"><div class="lch">${esc(T("ふち取り"))}</div>
    <div class="g2">${lyNum("olw", "まとめて調節(px)", r1(Math.max(sd.t, sd.b, sd.l, sd.r)), 0, 500, 1)}${lyNum("olblur", "ぼかし(px)", r1(ol.blur || 0), 0, 200, 1)}
    ${lyNum("olt", "上(px)", r1(sd.t), 0, 500, 1)}${lyNum("olb", "下(px)", r1(sd.b), 0, 500, 1)}${lyNum("oll", "左(px)", r1(sd.l), 0, 500, 1)}${lyNum("olr", "右(px)", r1(sd.r), 0, 500, 1)}
    <label class="fl">${esc(T("色"))}<input type="color" data-lk="olcolor" value="${esc(ol.color || "#ffffff")}"></label>${lyNum("olalpha", "不透明度(%)", r1((ol.alpha ?? 1) * 100), 0, 100, 1)}</div>
    <div class="note">${esc(T("画像の不透明な部分(切り抜いた形・透明にした所を除いた部分)のまわりに縁を付けます。上下左右で太さを変えられます(全部 0 で無し)。太さ・ぼかしはキャンバスの px です。"))}</div>
    <div class="lch" style="margin-top:8px">${esc(T("内側"))}</div>
    <div class="g2">${lyNum("oliw", "内側の太さ(px)", r1(ol.iw || 0), 0, 500, 1)}${lyNum("olib", "内側のぼかし(px)", r1(ol.ib || 0), 0, 200, 1)}
    <label class="fl">${esc(T("内側の色"))}<input type="color" data-lk="olic" value="${esc(ol.ic || "#ffffff")}"></label>${lyNum("olia", "内側の不透明度(%)", r1((ol.ia ?? 1) * 100), 0, 100, 1)}</div>
    <div class="note">${esc(T("内側: 不透明な部分のふちから内側へ縁を付けます(絵の上に重なります。0 で無し)。"))}</div>
    <div class="row" style="margin-top:6px"><button data-la="bake" ${L.crop || olOf(L) || olInOf(L) || (adjActive(L.adj, L.asel) && !L.adjOff) ? "" : "disabled"} title="${esc(T("切り抜き(範囲・形・ぼかし)とふち取りを、画像の画素に適用します(元に戻せます)"))}">✔ ${esc(T("処理を適用"))}</button></div></div>`;
}

const PATH_HIT = 8;
const ptOf = (q) => (Array.isArray(q) ? { x: q[0], y: q[1] } : q);
function tracePts(g, P0, closed, smooth = false, fresh = true) {
  if (fresh) g.beginPath();
  const P = P0.map(ptOf), n = P.length;
  if (!n) return;
  g.moveTo(P[0].x, P[0].y);
  if (smooth && n >= 3 && !P.some((q) => q.hi || q.ho)) {
    const at = (i) => (closed ? P[(i + n) % n] : P[clamp(i, 0, n - 1)]);
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
      g.bezierCurveTo(p1.x + (p2.x - p0.x) / 6, p1.y + (p2.y - p0.y) / 6, p2.x - (p3.x - p1.x) / 6, p2.y - (p3.y - p1.y) / 6, p2.x, p2.y);
    }
    if (closed) g.closePath();
    return;
  }
  const seg = (a, b) => {
    if (a.ho || b.hi) g.bezierCurveTo(a.x + (a.ho?.[0] || 0), a.y + (a.ho?.[1] || 0), b.x + (b.hi?.[0] || 0), b.y + (b.hi?.[1] || 0), b.x, b.y);
    else g.lineTo(b.x, b.y);
  };
  for (let i = 1; i < n; i++) seg(P[i - 1], P[i]);
  if (closed && n > 1) { seg(P[n - 1], P[0]); g.closePath(); }
}
function mapPath(P, fn) {
  return P.map(ptOf).map((q) => {
    const [x, y] = fn(q.x, q.y), o = { x, y };
    for (const sd of ["hi", "ho"]) if (q[sd]) { const [hx, hy] = fn(q.x + q[sd][0], q.y + q[sd][1]); o[sd] = [hx - x, hy - y]; }
    return o;
  });
}
function regionPts() {
  const out = (st.extra || []).filter((q) => q.pts?.length >= 3).map((q) => q.pts);
  const P = st.path?.pts || [];
  if (P.length >= 3) out.push(P);
  return out;
}
function pathSnap() {
  const s = JSON.stringify([st.path, st.extra || []]);
  st.pathUndo = st.pathUndo || [];
  const last = st.pathUndo.at(-1);
  if (!(last && last.t === "p" && last.s === s)) st.pathUndo.push({ t: "p", s });
  if (st.pathUndo.length > 300) st.pathUndo.shift();
  st.pathRedo = [];
}
function pathAct() { st.pathUndo = st.pathUndo || []; st.pathUndo.push({ t: "a" }); st.pathRedo = []; }
function pathUndoRedo(again) {
  st.pathUndo = st.pathUndo || []; st.pathRedo = st.pathRedo || [];
  const from = again ? st.pathRedo : st.pathUndo, to = again ? st.pathUndo : st.pathRedo;
  const cur = JSON.stringify([st.path, st.extra || []]);
  while (from.length && from.at(-1).t === "p" && from.at(-1).s === cur) from.pop();
  if (!from.length) return false;
  const e = from.pop();
  if (e.t === "a") { to.push(e); if (again) redo(); else undo(); return true; }
  to.push({ t: "p", s: cur });
  [st.path, st.extra] = JSON.parse(e.s);
  st.pathSel = [];
  draw();
  return true;
}
function pathDown(p, e) {
  pathSnap();
  const { k, ox, oy } = st.view, d = toDoc(p.x, p.y);
  const P = st.path?.pts || [];
  const near = (x, y) => Math.hypot(ox + x * k - p.x, oy + y * k - p.y) <= PATH_HIT;
  for (let i = 0; i < P.length; i++) {
    for (const sd of ["hi", "ho"]) {
      const h = P[i][sd];
      if (h && near(P[i].x + h[0], P[i].y + h[1])) { st.drag = { mode: "pathh", i, sd }; return; }
    }
  }
  const i = P.findIndex((q) => near(q.x, q.y));
  if (i >= 0 && e?.altKey) { toggleCurve(i); return; }
  if (i < 0 && (e?.ctrlKey || e?.metaKey || e?.altKey) && !nearPathLine(P, st.path?.closed, d.x, d.y, PATH_HIT / k)) {
    const ex = st.extra || [];
    for (let j = ex.length - 1; j >= 0; j--) {
      const Q = ex[j].pts || [];
      const qi = Q.findIndex((q) => near(q.x, q.y));
      if (qi < 0 && !nearPathLine(Q, true, d.x, d.y, PATH_HIT / k)) continue;
      const cur = st.path;
      ex.splice(j, 1);
      if (cur?.pts.length >= 3) { cur.closed = true; ex.push(cur); }
      st.extra = ex;
      st.path = { pts: Q, closed: true };
      st.pathSel = qi >= 0 ? [qi] : st.path.pts.map((_, n) => n);
      st.drag = { mode: "pathsel", x0: d.x, y0: d.y, org: st.pathSel.map((n) => [n, st.path.pts[n].x, st.path.pts[n].y]) };
      return;
    }
  }
  let sel = (st.pathSel || []).filter((j) => P[j]);
  if (i >= 0) {
    if (i === 0 && !st.path.closed && P.length >= 3 && !e?.shiftKey) st.path.closed = true;
    if (e?.shiftKey) sel = sel.includes(i) ? sel.filter((j) => j !== i) : [...sel, i];
    else if (!sel.includes(i)) sel = [i];
  } else if (nearPathLine(P, st.path?.closed, d.x, d.y, PATH_HIT / k)) sel = P.map((_, j) => j);
  else if (st.path?.closed && (e?.ctrlKey || e?.metaKey)) { st.pathSel = []; return; }
  else {
    if (!st.path || st.path.closed) {
      if (e?.shiftKey && st.path?.closed && st.path.pts.length >= 3) (st.extra = st.extra || []).push(st.path);
      else if (!e?.shiftKey) st.extra = [];
      st.path = { pts: [], closed: false };
    }
    st.path.pts.push({ x: r1(d.x), y: r1(d.y) });
    sel = [st.path.pts.length - 1];
  }
  st.pathSel = sel;
  st.drag = { mode: "pathsel", x0: d.x, y0: d.y, org: sel.map((j) => [j, st.path.pts[j].x, st.path.pts[j].y]) };
}
function toggleCurve(i) {
  const P = st.path.pts, q = P[i], n = P.length, closed = st.path.closed;
  if (q.hi || q.ho) { delete q.hi; delete q.ho; return; }
  const prev = P[i - 1] || (closed ? P[n - 1] : null), next = P[i + 1] || (closed ? P[0] : null);
  const [dx, dy] = prev && next ? [next.x - prev.x, next.y - prev.y] : next ? [next.x - q.x, next.y - q.y] : prev ? [q.x - prev.x, q.y - prev.y] : [1, 0];
  const len = Math.hypot(dx, dy) || 1;
  const dist = Math.min(prev ? Math.hypot(q.x - prev.x, q.y - prev.y) : Infinity, next ? Math.hypot(next.x - q.x, next.y - q.y) : Infinity);
  const L = (Number.isFinite(dist) ? dist : 120) / 3;
  q.ho = [r1((dx / len) * L), r1((dy / len) * L)];
  q.hi = [-q.ho[0], -q.ho[1]];
}
function pathBack() {
  if (!st.path) return;
  pathSnap();
  st.path.pts.pop();
  st.path.closed = false;
  if (!st.path.pts.length) st.path = null;
  draw();
}
function drawPathGuide(g) {
  const P = st.path?.pts;
  if (!(SEL_TOOLS.includes(st.tool) || st.tool === "wand")) return;
  for (const q of st.extra || []) {
    const { k, ox, oy } = st.view;
    g.save(); g.lineJoin = "round";
    tracePts(g, mapPath(q.pts, (x, y) => [ox + x * k, oy + y * k]), true);
    g.strokeStyle = "rgba(0,0,0,0.75)"; g.lineWidth = 3; g.stroke();
    g.strokeStyle = ovc("path", "#ffd24d"); g.lineWidth = 1.5; g.setLineDash([6, 4]); g.stroke(); g.setLineDash([]);
    g.restore();
  }
  if (!P?.length) return;
  const marq = st.tool !== "path";
  const { k, ox, oy } = st.view, S = mapPath(P, (x, y) => [ox + x * k, oy + y * k]);
  g.save();
  g.lineJoin = "round";
  if (S.length > 1) {
    tracePts(g, S, st.path.closed);
    g.strokeStyle = "rgba(0,0,0,0.75)"; g.lineWidth = 3; g.stroke();
    g.strokeStyle = ovc("path", "#ffd24d"); g.lineWidth = 1.5; g.setLineDash([6, 4]); g.stroke(); g.setLineDash([]);
  }
  if (marq) { g.restore(); return; }
  if (!st.path.closed && st.mouse && !panning()) {
    const L = S.at(-1);
    g.beginPath(); g.moveTo(L.x, L.y); g.lineTo(st.mouse.x, st.mouse.y);
    g.strokeStyle = "rgba(255,210,77,0.6)"; g.lineWidth = 1; g.setLineDash([3, 4]); g.stroke(); g.setLineDash([]);
  }
  for (const q of S) {
    for (const sd of ["hi", "ho"]) {
      if (!q[sd]) continue;
      const hx = q.x + q[sd][0], hy = q.y + q[sd][1];
      g.beginPath(); g.moveTo(q.x, q.y); g.lineTo(hx, hy);
      g.strokeStyle = ovc("pathhandle", "#7bd3ff"); g.lineWidth = 1; g.stroke();
      g.beginPath(); g.arc(hx, hy, 4, 0, Math.PI * 2);
      g.fillStyle = ovc("pathhandle", "#7bd3ff"); g.fill(); g.strokeStyle = "#000"; g.stroke();
    }
  }
  S.forEach((q, i) => {
    const near0 = i === 0 && !st.path.closed && S.length >= 3 && st.mouse && Math.hypot(st.mouse.x - q.x, st.mouse.y - q.y) <= PATH_HIT;
    const on = st.pathSel?.includes(i), r = on ? 6 : i === 0 ? 5 : 4;
    g.fillStyle = near0 ? "#6fe0a0" : on ? "#ff5d8f" : i === 0 ? "#ffd24d" : q.hi || q.ho ? "#7bd3ff" : "#ffffff";
    g.strokeStyle = "#000"; g.lineWidth = 1;
    g.fillRect(q.x - r, q.y - r, r * 2, r * 2);
    g.strokeRect(q.x - r + 0.5, q.y - r + 0.5, r * 2 - 1, r * 2 - 1);
  });
  g.restore();
}
function pathSelect(mode) {
  const A = activeImg();
  if (A?.locked) { lockedNotify(); return; }
  if (!A) { ctx.notify(T("作業する画像を選んでください(「↖ 選択」で画像をクリックするか、「レイヤー」の一覧で選びます)"), "info"); return; }
  const P = st.path?.pts || [];
  if (P.length < 3) { ctx.notify(T("点を 3 つ以上置いてください"), "info"); return; }
  endBg();
  pushUndo(true);
  const w = A.cv.width, h = A.cv.height;
  const fl = (R) => flattenPath(mapPath(R, (x, y) => { const q = docToLayer(A, x, y); return [q.x / w, q.y / h]; }));
  const regs = regionPts();
  const path = fl(regs.at(-1)), more = regs.slice(0, -1).map(fl);
  A.asel = { ...(A.asel || {}), on: true, path, more, pmode: mode };
  st.isel = A.id;
  st.dirty = true;
  refresh();
  ctx.notify(T(mode === "in" ? "パスの内側を選びました(「色・明るさの補正」の「範囲を選ぶ」で使います)" : "パスの外側を選びました(「色・明るさの補正」の「範囲を選ぶ」で使います)"), "info");
}
const SEL_TOOLS = ["path", "msrect", "msell"];
function marqDown(p, e) {
  const d = toDoc(p.x, p.y);
  pathSnap();
  const add = !!e?.shiftKey;
  if (add && st.path?.closed && st.path.pts.length >= 3) (st.extra = st.extra || []).push(st.path);
  else if (!add) st.extra = [];
  st.path = null;
  st.pathSel = [];
  st.drag = { mode: "marq", x0: d.x, y0: d.y, add };
}
function marqMove(p, e) {
  const d = toDoc(p.x, p.y), { x0, y0 } = st.drag;
  let dx = d.x - x0, dy = d.y - y0;
  if (st.drag.add && !e?.shiftKey) st.drag.add = false;
  if (e?.shiftKey && !st.drag.add) { const m = Math.max(Math.abs(dx), Math.abs(dy)); dx = Math.sign(dx || 1) * m; dy = Math.sign(dy || 1) * m; }
  const l = Math.min(x0, x0 + dx), t = Math.min(y0, y0 + dy), w = Math.abs(dx), h = Math.abs(dy);
  if (st.tool === "msrect") {
    st.path = { closed: true, pts: [[l, t], [l + w, t], [l + w, t + h], [l, t + h]].map(([x, y]) => ({ x: r1(x), y: r1(y) })) };
    return;
  }
  const rx = w / 2, ry = h / 2, cx = l + rx, cy = t + ry, K = 0.5523;
  st.path = { closed: true, pts: [
    { x: r1(cx), y: r1(t), hi: [r1(-K * rx), 0], ho: [r1(K * rx), 0] },
    { x: r1(l + w), y: r1(cy), hi: [0, r1(-K * ry)], ho: [0, r1(K * ry)] },
    { x: r1(cx), y: r1(t + h), hi: [r1(K * rx), 0], ho: [r1(-K * rx), 0] },
    { x: r1(l), y: r1(cy), hi: [0, r1(K * ry)], ho: [0, r1(-K * ry)] },
  ] };
}
function pathPiece(cut, undo = true) {
  const A = activeImg();
  if (A?.locked) { lockedNotify(); return null; }
  if (!A || A.hidden) { ctx.notify(T(A ? "作業中の画像が非表示です(一覧の 👁 で表示してください)" : "作業する画像を選んでください(「↖ 選択」で画像をクリックするか、「レイヤー」の一覧で選びます)"), "info"); return null; }
  const P = st.path?.pts || [];
  if (P.length < 3) { ctx.notify(T("点を 3 つ以上置いてください"), "info"); return null; }
  const w = A.cv.width, h = A.cv.height, c = cropOf(A);
  const m = canvasOf(w, h), mg = m.getContext("2d", { willReadFrequently: true });
  mg.save();
  mg.beginPath(); mg.rect(c.x, c.y, c.w, c.h); mg.clip();
  mg.fillStyle = "#fff";
  for (const R of regionPts()) {
    tracePts(mg, mapPath(R, (x, y) => { const q = docToLayer(A, x, y); return [q.x, q.y]; }), true);
    mg.fill();
  }
  mg.restore();
  const md = mg.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0, i = y * w * 4 + 3; x < w; x++, i += 4) if (md[i]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) { ctx.notify(T("選んだ範囲に、作業中の画像がありません"), "info"); return null; }
  if (undo) { endBg(); pushUndo(!cut); pathAct(); }
  const src = st.img;
  const plain = !A.warp && (!A.crop || Object.entries(A.crop).every(([k, v]) => ["x", "y", "w", "h"].includes(k) || (k === "shape" && v === "rect") || !v));
  const bx = plain ? x0 : 0, by = plain ? y0 : 0, bw = plain ? x1 - x0 + 1 : w, bh = plain ? y1 - y0 + 1 : h;
  const pc = canvasOf(bw, bh), pg = pc.getContext("2d");
  pg.drawImage(src, -bx, -by);
  pg.globalCompositeOperation = "destination-in";
  pg.drawImage(m, -bx, -by);
  if (cut) {
    const g = src.getContext("2d");
    g.save();
    g.globalCompositeOperation = "destination-out";
    g.drawImage(m, 0, 0);
    g.restore();
    st.pxv = (st.pxv || 0) + 1;
  }
  const L = { ...A, id: tuid++, name: T("{0} の切り抜き", A.name), cv: pc, orig: copyCanvas(pc), paint: canvasOf(bw, bh), locked: false, hidden: false, gid: undefined, asel: undefined, blank: undefined };
  if (plain) {
    const sx = A.w / c.w, sy = A.h / c.h, lx = (bx + bw / 2 - (c.x + c.w / 2)) * sx, ly = (by + bh / 2 - (c.y + c.h / 2)) * sy;
    const a = ((A.rot || 0) * Math.PI) / 180;
    Object.assign(L, { cx: A.cx + lx * Math.cos(a) - ly * Math.sin(a), cy: A.cy + lx * Math.sin(a) + ly * Math.cos(a), w: bw * sx, h: bh * sy, crop: null });
  }
  return L;
}
function pathCut(cut) {
  const A = activeImg(), L = pathPiece(cut);
  if (!L) return;
  st.layers.splice(st.layers.indexOf(A) + 1, 0, L);
  st.aimg = L.id;
  selectLayer(L);
  st.tool = "select";
  st.dirty = true;
  refresh();
  ctx.notify(T(cut ? "切り抜いて新しいレイヤーにしました(ドラッグで動かせます)" : "コピーして新しいレイヤーにしました(ドラッグで動かせます)"), "info");
}
function selCopy(cut) {
  if (!SEL_TOOLS.includes(st.tool) || !st.path?.closed || (st.path.pts?.length || 0) < 3 || !activeImg()) return false;
  const L = pathPiece(cut, cut);
  if (!L) return true;
  objClip = [L];
  clipboard.set({ type: "imgobjs", from: "img", n: 1 });
  if (cut) { st.dirty = true; refresh(); }
  ctx.notify(cut ? "切り取りました(Ctrl+V で貼り付け)" : "コピーしました(Ctrl+V で貼り付け)", "info");
  return true;
}
function pathMaskCanvas(A, P, w, h) {
  const m = canvasOf(w, h), mg = m.getContext("2d", { willReadFrequently: true });
  mg.fillStyle = "#fff";
  for (const R of regionPts()) {
    tracePts(mg, mapPath(R, (x, y) => { const q = docToLayer(A, x, y); return [q.x, q.y]; }), true);
    mg.fill();
  }
  const f = clamp(Number(st.popt.feather) || 0, 0, 200) * (cropOf(A).w / A.w);
  if (f >= 1) {
    const img = mg.getImageData(0, 0, w, h), d = img.data;
    let a = new Float32Array(w * h);
    for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3] / 255;
    const r = Math.max(1, Math.round(f / 2));
    for (let i = 0; i < 3; i++) a = boxBlur(a, w, h, r);
    for (let i = 0; i < a.length; i++) d[i * 4 + 3] = Math.round(clamp(a[i], 0, 1) * 255);
    mg.putImageData(img, 0, 0);
  }
  return m;
}
function pathErase(inside) {
  const A = activeImg();
  if (A?.locked) { ctx.notify(T("この画像はロック中です(ロック解除すると使えます)"), "error"); return; }
  if (!A || A.hidden) { ctx.notify(T(A ? "作業中の画像が非表示です(一覧の 👁 で表示してください)" : "作業する画像を選んでください(「↖ 選択」で画像をクリックするか、「レイヤー」の一覧で選びます)"), "info"); return; }
  const P = st.path?.pts || [];
  if (P.length < 3) { ctx.notify(T("点を 3 つ以上置いてください"), "info"); return; }
  endBg();
  pushUndo();
  pathAct();
  const cv = st.img, w = cv.width, h = cv.height;
  const m = pathMaskCanvas(A, P, w, h);
  const g = cv.getContext("2d");
  g.save();
  g.globalCompositeOperation = inside ? "destination-out" : "destination-in";
  g.drawImage(m, 0, 0);
  g.restore();
  st.pxv = (st.pxv || 0) + 1;
  st.dirty = true;
  refresh();
  ctx.notify(T(inside ? "パスの内側を削除しました(元に戻せます)" : "パスの外側を削除しました(元に戻せます)"), "info");
}
function mzRender() {
  const Z = st.lastMz;
  if (!Z || Z.img !== st.img || Z.pxv !== st.pxv) return;
  const { w, h } = Z, bc = canvasOf(w, h);
  bc.getContext("2d").putImageData(Z.base, 0, 0);
  const M = mosaicData(bc, st.mzmode, st.mzsize).data, B = Z.base.data, C = Z.cov;
  const out = new ImageData(w, h), D = out.data;
  for (let p = 0, i = 0; p < C.length; p++, i += 4) {
    const c = C[p];
    if (c <= 0) { D[i] = B[i]; D[i + 1] = B[i + 1]; D[i + 2] = B[i + 2]; D[i + 3] = B[i + 3]; continue; }
    const ba = B[i + 3] / 255, ma = M[i + 3] / 255, ao = ba * (1 - c) + ma * c;
    D[i + 3] = Math.round(ao * 255);
    if (ao > 0) for (let q = 0; q < 3; q++) D[i + q] = Math.round((B[i + q] * ba * (1 - c) + M[i + q] * ma * c) / ao);
  }
  st.img.getContext("2d").putImageData(out, 0, 0);
  st.pxv = (st.pxv || 0) + 1;
  Z.pxv = st.pxv;
  st.dirty = true;
  refresh();
}
let mzTimer = 0;
function mzRefresh() {
  const Z = st.lastMz;
  if (!Z || Z.img !== st.img || Z.pxv !== st.pxv) return;
  clearTimeout(mzTimer);
  mzTimer = setTimeout(mzRender, 40);
}
function pathMosaic(inside) {
  const A = activeImg();
  if (A?.locked) { ctx.notify(T("この画像はロック中です(ロック解除すると使えます)"), "error"); return; }
  if (!A || A.hidden) { ctx.notify(T(A ? "作業中の画像が非表示です(一覧の 👁 で表示してください)" : "作業する画像を選んでください(「↖ 選択」で画像をクリックするか、「レイヤー」の一覧で選びます)"), "info"); return; }
  const P = st.path?.pts || [];
  if (P.length < 3) { ctx.notify(T("点を 3 つ以上置いてください"), "info"); return; }
  endBg();
  pushUndo();
  pathAct();
  const cv = st.img, w = cv.width, h = cv.height;
  const md = pathMaskCanvas(A, P, w, h).getContext("2d").getImageData(0, 0, w, h).data;
  const cov = new Float32Array(w * h);
  for (let p = 0; p < cov.length; p++) { const v = md[p * 4 + 3] / 255; cov[p] = inside ? v : 1 - v; }
  st.pxv = (st.pxv || 0) + 1;
  st.lastMz = { img: cv, w, h, base: cv.getContext("2d").getImageData(0, 0, w, h), cov, pxv: st.pxv };
  mzRender();
  ctx.notify(T(inside ? "パスの内側をモザイクにしました(元に戻せます)" : "パスの外側をモザイクにしました(元に戻せます)"), "info");
}
function rangeAlpha() {
  const A = activeImg(), P = st.path?.pts || [];
  const regs = [...(st.extra || []).map((q) => q.pts), ...(st.path?.closed ? [P] : [])].filter((R) => R?.length >= 3);
  if (!A || !st.img || !regs.length) return null;
  const w = st.img.width, h = st.img.height;
  const m = canvasOf(w, h), mg = m.getContext("2d", { willReadFrequently: true });
  mg.fillStyle = "#fff";
  for (const R of regs) {
    tracePts(mg, mapPath(R, (x, y) => { const q = docToLayer(A, x, y); return [q.x, q.y]; }), true);
    mg.fill();
  }
  const d = mg.getImageData(0, 0, w, h).data;
  let a = new Float32Array(w * h);
  for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3] / 255;
  const f = clamp(Number(st.popt.feather) || 0, 0, 200) * (cropOf(A).w / A.w);
  if (f >= 1) { const r = Math.max(1, Math.round(f / 2)); for (let i = 0; i < 3; i++) a = boxBlur(a, w, h, r); }
  return a;
}
function pathShape(fill) {
  const need = fill ? 3 : 2;
  const regs = [...(st.extra || []).map((q) => ({ pts: q.pts, closed: true })), { pts: st.path?.pts || [], closed: !!st.path?.closed }]
    .map((r) => ({ P: r.pts.map(ptOf), closed: r.closed })).filter((r) => r.P.length >= need);
  if (!regs.length) { ctx.notify(T(fill ? "点を 3 つ以上置いてください" : "点を 2 つ以上置いてください"), "info"); return; }
  const o = st.popt, a = clamp(Number(o.alpha ?? 1), 0, 1);
  endBg();
  pushUndo(true);
  pathAct();
  const nz = (v, s2) => (v == null ? null : r3(v / s2));
  for (const { P, closed } of regs) {
    const all = P.flatMap((q) => [[q.x, q.y], ...["hi", "ho"].filter((sd) => q[sd]).map((sd) => [q.x + q[sd][0], q.y + q[sd][1]])]);
    const xs = all.map((q) => q[0]), ys = all.map((q) => q[1]);
    const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(1, Math.max(...xs) - x0), h = Math.max(1, Math.max(...ys) - y0);
    st.layers.push({
      id: tuid++, kind: "shape", shape: "path", cx: x0 + w / 2, cy: y0 + h / 2, w, h, rot: 0, opacity: fill ? 1 : a, hidden: false,
      closed: fill || closed, fill: o.color || "#ff3b30", fillA: fill ? a : 0, stroke: o.color || "#ff3b30",
      strokeW: fill ? 0 : Math.max(0.5, Number(o.width) || 4),
      pts: P.map((q) => [r3((q.x - x0) / w), r3((q.y - y0) / h), nz(q.hi?.[0], w), nz(q.hi?.[1], h), nz(q.ho?.[0], w), nz(q.ho?.[1], h)]),
    });
  }
  st.dirty = true;
  refresh();
  ctx.notify(T(fill ? "塗りつぶしを新しいレイヤーとして追加しました" : "線を新しいレイヤーとして追加しました"), "info");
}
function shapePathPts(l, pts = l.pts) {
  return (pts || []).map((q) => {
    const o = { x: (q[0] - 0.5) * l.w, y: (q[1] - 0.5) * l.h };
    if (q[2] != null) o.hi = [q[2] * l.w, q[3] * l.h];
    if (q[4] != null) o.ho = [q[4] * l.w, q[5] * l.h];
    return o;
  });
}

const SHAPE_NAME = { rect: "四角", rrect: "角丸の四角", ellipse: "丸", tri: "三角", line: "線", arrow: "矢印", pen: "ペン", path: "パス" };
const SHAPE_ICON = { rect: "▭", rrect: "▢", ellipse: "◯", tri: "△", line: "╱", arrow: "→", pen: "✎", path: "✒" };
const isLineShape = (t) => t === "line" || t === "arrow" || t === "pen";
const hexA = (hex, a) => { const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(hex || "") || [0, "ff", "ff", "ff"]; return `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${clamp(a, 0, 1)})`; };
function shapeStyleKey(kind) { return "cca_generator.imgedit.shapestyle." + kind; }
function loadShapeStyle(kind) {
  try {
    const o = JSON.parse(localStorage.getItem(shapeStyleKey(kind)) || "null");
    if (!o || typeof o !== "object") return null;
    const r = {};
    for (const k of ["fill", "stroke"]) if (/^#[0-9a-f]{6}$/i.test(o[k] || "")) r[k] = o[k];
    const w = Number(o.strokeW);
    if (Number.isFinite(w) && w >= 0 && w <= 1000) r.strokeW = w;
    for (const k of ["fillA", "opacity"]) { const a = Number(o[k]); if (o[k] != null && Number.isFinite(a) && a >= 0 && a <= 1) r[k] = a; }
    return Object.keys(r).length ? r : null;
  } catch { return null; }
}
function saveShapeStyle(kind, o) {
  try { localStorage.setItem(shapeStyleKey(kind), JSON.stringify(Object.fromEntries(["fill", "fillA", "stroke", "strokeW", "opacity"].filter((k) => o[k] != null).map((k) => [k, o[k]])))); } catch { }
}
function shapeStyleFor(type) {
  const base = Math.max(2, Math.round(Math.min(st.W, st.H) * 0.008));
  if (isLineShape(type)) return { fill: "#ffffff", fillA: 0, stroke: "#ff3b30", strokeW: base * 2, arrow: "end", ...(st.lineStyle || {}) };
  return { fill: "#4f8bff", fillA: 1, stroke: "#ffffff", strokeW: 0, radius: 0.25, ...(st.shapeStyle || {}) };
}
function rememberShapeStyle(l) {
  if (l.shape === "path") return;
  const keys = ["fill", "fillA", "stroke", "strokeW", "radius", "arrow", "opacity"];
  const o = Object.fromEntries(keys.filter((k) => l[k] != null).map((k) => [k, l[k]]));
  const kind = isLineShape(l.shape) ? "line" : "shape";
  if (kind === "line") st.lineStyle = o; else st.shapeStyle = o;
  saveShapeStyle(kind, o);
}
function shapePath(g, l) {
  const w = l.w, h = l.h;
  g.beginPath();
  if (l.shape === "rect") g.rect(-w / 2, -h / 2, w, h);
  else if (l.shape === "rrect") {
    const r = clamp(Number(l.radius ?? 0.25), 0, 1) * Math.min(w, h) / 2;
    if (g.roundRect) g.roundRect(-w / 2, -h / 2, w, h, r); else g.rect(-w / 2, -h / 2, w, h);
  } else if (l.shape === "ellipse") g.ellipse(0, 0, Math.max(0.5, w / 2), Math.max(0.5, h / 2), 0, 0, Math.PI * 2);
  else if (l.shape === "tri") { g.moveTo(0, -h / 2); g.lineTo(w / 2, h / 2); g.lineTo(-w / 2, h / 2); g.closePath(); }
}
function drawShape(g, l, k, ox, oy) {
  g.save();
  g.globalAlpha = clamp(l.opacity ?? 1, 0, 1);
  g.lineJoin = "round";
  g.lineCap = "round";
  const sw = Math.max(0, Number(l.strokeW) || 0);
  if (l.shape === "pen") {
    const pts = l.pts || [];
    if (l._abs) { g.translate(ox, oy); g.scale(k, k); }
    else { g.translate(ox + l.cx * k, oy + l.cy * k); g.rotate(((l.rot || 0) * Math.PI) / 180); g.scale(k, k); }
    g.beginPath();
    pts.forEach(([x, y], i) => {
      const px = l._abs ? x : (x - 0.5) * l.w, py = l._abs ? y : (y - 0.5) * l.h;
      if (i) g.lineTo(px, py); else g.moveTo(px, py);
    });
    if (pts.length === 1) { const [x, y] = pts[0]; g.lineTo(l._abs ? x + 0.01 : (x - 0.5) * l.w + 0.01, l._abs ? y : (y - 0.5) * l.h); }
    g.strokeStyle = l.stroke || "#ff3b30";
    g.lineWidth = Math.max(0.5, sw);
    g.stroke();
    g.restore();
    return;
  }
  g.translate(ox + l.cx * k, oy + l.cy * k);
  g.rotate(((l.rot || 0) * Math.PI) / 180);
  g.scale(k, k);
  if (l.shape === "path") {
    tracePts(g, shapePathPts(l), !!l.closed, !!l.smooth);
    // more sub paths of the same shape (holes of letters and so on, from SVG)
    for (const sp of l.subs || []) tracePts(g, shapePathPts(l, sp.pts), !!sp.closed, false, false);
    if (l.closed) fillShape(g, l, l.rule === "evenodd" ? "evenodd" : "nonzero");
    if (sw > 0 && l.closed && Number(l.strokeGap) > 0) shapeGapRing(g, l, (c) => tracePts(c, shapePathPts(l), true, !!l.smooth), sw);
    else if (sw > 0) { g.strokeStyle = hexA(l.stroke || "#ffffff", l.strokeA ?? 1); g.lineWidth = sw; g.stroke(); }
    g.restore();
    return;
  }
  if (l.shape === "line" || l.shape === "arrow") {
    const w = l.w, lw = Math.max(0.5, sw), head = Math.max(lw * 3, 8);
    const both = l.shape === "arrow" && l.arrow === "both", end = l.shape === "arrow";
    let x0 = -w / 2, x1 = w / 2;
    if (end) x1 -= head * 0.6;
    if (both) x0 += head * 0.6;
    g.beginPath(); g.moveTo(x0, 0); g.lineTo(x1, 0);
    g.strokeStyle = l.stroke || "#ff3b30";
    g.lineWidth = lw;
    g.stroke();
    g.fillStyle = l.stroke || "#ff3b30";
    const tip = (x, dir) => { g.beginPath(); g.moveTo(x, 0); g.lineTo(x - dir * head, -head * 0.55); g.lineTo(x - dir * head, head * 0.55); g.closePath(); g.fill(); };
    if (end) tip(w / 2, 1);
    if (both) tip(-w / 2, -1);
    g.restore();
    return;
  }
  shapePath(g, l);
  fillShape(g, l);
  if (sw > 0 && Number(l.strokeGap) > 0) shapeGapRing(g, l, (c) => shapePath(c, l), sw);
  else if (sw > 0) { g.strokeStyle = hexA(l.stroke || "#ffffff", l.strokeA ?? 1); g.lineWidth = sw; g.stroke(); }
  g.restore();
}
function shapeGapRing(g, l, trace, sw) {
  const gap = Math.max(0, Number(l.strokeGap) || 0), out = gap + sw / 2, inn = gap - sw / 2;
  const m = g.getTransform(), k0 = Math.hypot(m.a, m.b) || 1;
  const bw = Math.abs(l.w) + 2 * out + 4, bh = Math.abs(l.h) + 2 * out + 4;
  const k = clamp(Math.min(k0, 16384 / bw, 16384 / bh, Math.sqrt(67e6 / (bw * bh))), 0.05, 8);
  const cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.ceil(bw * k)); cv.height = Math.max(1, Math.ceil(bh * k));
  const c = cv.getContext("2d");
  const fat = (x, r) => { x.setTransform(k, 0, 0, k, cv.width / 2, cv.height / 2); x.lineJoin = "round"; x.lineCap = "round"; x.beginPath(); trace(x); x.fill(); if (r > 0) { x.lineWidth = 2 * r; x.stroke(); } };
  c.fillStyle = c.strokeStyle = hexA(l.stroke || "#ffffff", l.strokeA ?? 1);
  fat(c, out);
  c.globalCompositeOperation = "destination-out";
  if (inn >= 0) fat(c, inn);
  else {
    const t = document.createElement("canvas");
    t.width = cv.width; t.height = cv.height;
    const x = t.getContext("2d");
    x.fillStyle = x.strokeStyle = "#000";
    fat(x, 0);
    x.globalCompositeOperation = "destination-out";
    x.lineWidth = -2 * inn; x.stroke();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(t, 0, 0);
  }
  g.drawImage(cv, -cv.width / 2 / k, -cv.height / 2 / k, cv.width / k, cv.height / k);
}
function startShapeDraw(p) {
  const type = st.shapeType || "rect";
  const d0 = toDoc(p.x, p.y);
  endBg();
  pushUndo(true);
  const L = { id: tuid++, kind: "shape", shape: type, cx: d0.x, cy: d0.y, w: 1, h: 1, rot: 0, opacity: 1, hidden: false, ...shapeStyleFor(type) };
  if (type === "pen") { L.pts = [[d0.x, d0.y]]; L._abs = true; }
  st.layers.push(L);
  st.isel = L.id; st.tsel = null;
  st.drag = { mode: "shape", L, d0, moved: false };
}
function moveShapeDraw(p, ev) {
  const { L, d0 } = st.drag;
  const d = toDoc(p.x, p.y);
  let dx = d.x - d0.x, dy = d.y - d0.y;
  if (Math.hypot(dx, dy) * st.view.k > 3) st.drag.moved = true;
  if (L.shape === "pen") {
    const last = L.pts.at(-1);
    if (Math.hypot(d.x - last[0], d.y - last[1]) * st.view.k >= 1.5) L.pts.push([r1(d.x), r1(d.y)]);
    return;
  }
  if (L.shape === "line" || L.shape === "arrow") {
    let a = Math.atan2(dy, dx);
    if (ev?.shiftKey) a = Math.round(a / (Math.PI / 12)) * (Math.PI / 12);
    const len = Math.hypot(dx, dy);
    L.w = Math.max(1, len); L.h = Math.max(12, (L.strokeW || 4) * 4);
    L.rot = r1((a * 180) / Math.PI);
    L.cx = d0.x + (Math.cos(a) * len) / 2; L.cy = d0.y + (Math.sin(a) * len) / 2;
    return;
  }
  if (ev?.shiftKey) { const m = Math.max(Math.abs(dx), Math.abs(dy)); dx = Math.sign(dx || 1) * m; dy = Math.sign(dy || 1) * m; }
  L.w = Math.max(1, Math.abs(dx)); L.h = Math.max(1, Math.abs(dy));
  L.cx = d0.x + dx / 2; L.cy = d0.y + dy / 2;
}
function endShapeDraw() {
  const { L, moved } = st.drag;
  if (L.shape === "pen") {
    const xs = L.pts.map((q) => q[0]), ys = L.pts.map((q) => q[1]);
    const pad = Math.max(1, (L.strokeW || 2) / 2);
    const x0 = Math.min(...xs) - pad, y0 = Math.min(...ys) - pad, x1 = Math.max(...xs) + pad, y1 = Math.max(...ys) + pad;
    L.w = Math.max(1, x1 - x0); L.h = Math.max(1, y1 - y0); L.cx = (x0 + x1) / 2; L.cy = (y0 + y1) / 2;
    L.pts = L.pts.map(([x, y]) => [r3((x - x0) / L.w), r3((y - y0) / L.h)]);
    delete L._abs;
  } else if (!moved) {
    const s0 = Math.max(8, Math.round(Math.min(st.W, st.H) * 0.25));
    L.w = s0; L.h = L.shape === "line" || L.shape === "arrow" ? Math.max(12, (L.strokeW || 4) * 4) : s0;
    L.rot = 0;
  }
  st.dirty = true;
  if (L.shape !== "pen") st.tool = "select";
  refresh();
}

const lname = (l) => (l.kind === "text" ? `T ${String(l.text ?? "").split("\n")[0].slice(0, 24) || "…"}`
  : l.kind === "shape" ? (l.name || `${SHAPE_ICON[l.shape] || ""} ${T(SHAPE_NAME[l.shape] || "図形")}`) : l.name);
function selectLayer(l) {
  st.msel = [];
  if (!l) { st.isel = null; st.tsel = null; return; }
  if (l.kind === "text") { st.tsel = l.id; st.isel = null; }
  else { st.isel = l.id; if (l.kind === "image") st.aimg = l.id; st.tsel = null; }
  if (l.gid) st.msel = st.layers.filter((x) => x.gid === l.gid).map((x) => x.id);
}
function selList() {
  const ids = new Set(st.msel.length ? st.msel : [st.isel ?? st.tsel].filter((x) => x != null));
  const gids = new Set(st.layers.filter((l) => ids.has(l.id) && l.gid).map((l) => l.gid));
  return st.layers.filter((l) => ids.has(l.id) || (l.gid && gids.has(l.gid)));
}
const isMulti = () => selList().length > 1;
function toggleSelect(l) {
  if (!l) return;
  const cur = selList().map((x) => x.id);
  const mates = l.gid ? st.layers.filter((x) => x.gid === l.gid).map((x) => x.id) : [l.id];
  const on = cur.includes(l.id);
  const next = on ? cur.filter((id) => !mates.includes(id)) : [...cur, ...mates.filter((id) => !cur.includes(id))];
  st.msel = next.length > 1 ? next : [];
  const prim = on ? st.layers.find((x) => x.id === next.at(-1)) : l;
  st.isel = null; st.tsel = null;
  if (prim) { if (prim.kind === "text") st.tsel = prim.id; else { st.isel = prim.id; if (prim.kind === "image") st.aimg = prim.id; } }
}
// レイヤーの見えている形を囲む範囲(アートボードの座標)
function layerBounds(l) {
  if (!l.warp) return unionBox([l]);
  const ps = warpQuad(l).map(([x, y]) => turnBy(x, y, l.rot || 0)), xs = ps.map((p) => p[0] + l.cx), ys = ps.map((p) => p[1] + l.cy);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}
// 範囲に全体が入っているレイヤー。グループは、全部が入っているときだけ
function layersInside(x0, y0, x1, y1) {
  const inside = (l) => { const b = layerBounds(l); return !!b && b.x0 >= x0 && b.y0 >= y0 && b.x1 <= x1 && b.y1 <= y1; };
  const can = st.layers.filter((l) => !l.hidden && !l.locked), hit = new Set(can.filter(inside));
  return can.filter((l) => hit.has(l) && (!l.gid || can.every((m) => m.gid !== l.gid || hit.has(m))));
}
function selectMany(list, add) {
  const ids = add ? selList().map((l) => l.id) : [];
  for (const l of list) if (!ids.includes(l.id)) ids.push(l.id);
  const prim = st.layers.find((l) => l.id === ids.at(-1));
  st.msel = ids.length > 1 ? ids : [];
  st.isel = null; st.tsel = null;
  if (!prim) return;
  if (prim.kind === "text") st.tsel = prim.id;
  else { st.isel = prim.id; if (prim.kind === "image") st.aimg = prim.id; }
}
// Alt + ドラッグの範囲選択(レイヤーの上からでも始められる)
function startAreaSelect(e, stage) {
  const r = $(".stage > canvas").getBoundingClientRect(), box = $('[data-c="selbox"]'), at = (v) => [v.clientX - r.left, v.clientY - r.top];
  const [ax, ay] = at(e);
  let bx = ax, by = ay;
  const ends = ["pointerup", "pointercancel"];
  const move = (v) => {
    if (v.pointerId !== e.pointerId) return;
    [bx, by] = at(v);
    Object.assign(box.style, { display: "block", left: `${Math.min(ax, bx)}px`, top: `${Math.min(ay, by)}px`, width: `${Math.abs(bx - ax)}px`, height: `${Math.abs(by - ay)}px` });
  };
  const end = (v) => {
    if (v.pointerId !== e.pointerId) return;
    window.removeEventListener("pointermove", move, true);
    for (const n of ends) window.removeEventListener(n, end, true);
    box.style.display = "none";
    stage.classList.toggle("altsel", !!v.altKey);
    if (v.type !== "pointerup" || Math.hypot(bx - ax, by - ay) < 3) return;
    const a = toDoc(Math.min(ax, bx), Math.min(ay, by)), b = toDoc(Math.max(ax, bx), Math.max(ay, by));
    selectMany(layersInside(a.x, a.y, b.x, b.y), e.shiftKey);
    refresh();
  };
  window.addEventListener("pointermove", move, true);
  for (const n of ends) window.addEventListener(n, end, true);
}
function unionBox(list) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const l of list) {
    let cx, cy, w, h;
    if (l.kind === "text") { const L = layoutOf(l); cx = l.x * st.W; cy = l.y * st.H; w = L.w; h = L.h; } else ({ cx, cy, w, h } = l);
    const b = rotatedBounds(cx, cy, w, h, l.rot || 0);
    x0 = Math.min(x0, b.x0); y0 = Math.min(y0, b.y0); x1 = Math.max(x1, b.x1); y1 = Math.max(y1, b.y1);
  }
  return x0 === Infinity ? null : { x0, y0, x1, y1 };
}
function startMultiDrag(e) {
  const list = selList();
  const u = unionBox(list);
  if (!u || st.busy || list.some((l) => l.locked)) return;
  const k = st.view.k, W = st.W, H = st.H;
  const L0 = list.map((l) => ({ l, cx: l.cx, cy: l.cy, w: l.w, h: l.h, x: l.x, y: l.y, size: l.size, strokeW: l.strokeW }));
  const ucx = (u.x0 + u.x1) / 2, ucy = (u.y0 + u.y1) / 2;
  const cr = $(".stage > canvas").getBoundingClientRect(), { ox, oy } = st.view;
  const box0 = { x0: cr.left + ox + u.x0 * k, y0: cr.top + oy + u.y0 * k, x1: cr.left + ox + u.x1 * k, y1: cr.top + oy + u.y1 * k };
  const ids = new Set(list.map((l) => l.id));
  const rects = [{ x0: cr.left + ox, y0: cr.top + oy, x1: cr.left + ox + W * k, y1: cr.top + oy + H * k }];
  for (const l of st.layers) if (!ids.has(l.id) && !l.hidden) rects.push(objScreenBounds(l));
  const lines = snapLines(rects);
  let pushed = false;
  bboxDrag(e, {
    cx: (box0.x0 + box0.x1) / 2, cy: (box0.y0 + box0.y1) / 2, w: box0.x1 - box0.x0, h: box0.y1 - box0.y0, rot: 0, handle: e.target.dataset?.h || "move",
    onMove: (res, ev) => {
      if (res.rot != null) return;
      if (!pushed) { pushUndo(true); pushed = true; }
      res = snapRes(res, ev, box0, lines, 0);
      let sx = 1, sy = 1, dx = 0, dy = 0;
      if (res.dx != null) { dx = res.dx / k; dy = res.dy / k; }
      else if (res.k != null) { sx = sy = res.k; }
      else if (res.w != null) sx = res.w / (box0.x1 - box0.x0);
      else if (res.h != null) sy = res.h / (box0.y1 - box0.y0);
      const mcx = ucx + (res.dcx || 0) / k, mcy = ucy + (res.dcy || 0) / k;
      for (const o of L0) {
        const l = o.l;
        if (l.kind === "text") {
          const px = mcx + (o.x * W - ucx) * sx + dx, py = mcy + (o.y * H - ucy) * sy + dy;
          l.x = r3(px / W); l.y = r3(py / H);
          if (res.k != null) l.size = r3(clamp(o.size * res.k, 0.005, 1));
        } else {
          l.cx = r1(mcx + (o.cx - ucx) * sx + dx); l.cy = r1(mcy + (o.cy - ucy) * sy + dy);
          l.w = Math.max(1, o.w * sx); l.h = Math.max(1, o.h * sy);
          if (res.k != null && l.kind === "shape" && isLineShape(l.shape)) l.strokeW = r1(Math.max(0.5, (o.strokeW || 1) * res.k));
        }
      }
      st.dirty = true;
      drawSoon(list);
      syncLayerInsp();
    },
    onEnd: () => { showSnapGuides($(".stage"), null); refresh(); },
  });
}
function nudge(dx, dy) {
  const list = selList();
  if (!list.length || st.busy) return false;
  if (list.some((l) => l.locked)) return true;
  const now = Date.now();
  if (!st.nudgeAt || now - st.nudgeAt > 800) pushUndo(true);
  st.nudgeAt = now;
  for (const l of list) {
    if (l.kind === "text") { l.x = r6(l.x + dx / st.W); l.y = r6(l.y + dy / st.H); } else { l.cx = r1(l.cx + dx); l.cy = r1(l.cy + dy); }
  }
  st.dirty = true;
  draw();
  syncLayerInsp();
  syncTextInsp?.();
  return true;
}
function groupSel(on) {
  const list = selList();
  if (on && list.length < 2) { ctx.notify(T("グループにするレイヤーを 2 つ以上選んでください(Shift / Ctrl を押しながら押す)"), "info"); return; }
  if (!on && !list.some((l) => l.gid)) return;
  endBg();
  pushUndo(true);
  if (on) {
    const gid = `g${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const top = Math.max(...list.map((l) => st.layers.indexOf(l)));
    const rest = st.layers.filter((l) => !list.includes(l));
    const at = rest.indexOf(st.layers.slice(0, top + 1).filter((l) => !list.includes(l)).at(-1)) + 1;
    for (const l of list) l.gid = gid;
    rest.splice(at, 0, ...list);
    st.layers = rest;
    st.msel = list.map((l) => l.id);
  } else {
    for (const l of list) delete l.gid;
  }
  st.dirty = true;
  refresh();
  ctx.notify(T(on ? "グループにしました(押すとまとめて選びます)" : "グループを解きました"), "info");
}
let objClip = null;
function copyObjects(cut = false) {
  const list = selList();
  if (!list.length) return false;
  if (list.length === 1 && list[0].kind === "text") return copyText(cut);
  objClip = list.map((l) => (l.kind === "image" ? { ...l, cv: copyCanvas(l.cv), orig: copyCanvas(l.orig), paint: null } : JSON.parse(JSON.stringify(l))));
  clipboard.set({ type: "imgobjs", from: "img", n: objClip.length });
  if (cut) {
    endBg();
    pushUndo(true);
    const ids = new Set(list.map((l) => l.id));
    st.layers = st.layers.filter((l) => !ids.has(l.id));
    if (ids.has(st.aimg)) st.aimg = imageLayers().at(-1)?.id ?? null;
    selectLayer(null);
    st.dirty = true;
    refresh();
  }
  ctx.notify(cut ? "切り取りました(Ctrl+V で貼り付け)" : "コピーしました(Ctrl+V で貼り付け)", "info");
  return true;
}
function pasteObjects() {
  const c = clipboard.get();
  if (c?.type !== "imgobjs" || !objClip?.length) return pasteText();
  if (!(st.W > 0 && st.H > 0) || st.busy) return false;
  endBg();
  pushUndo(true);
  const gmap = new Map();
  const made = objClip.map((o) => {
    const n = o.kind === "image"
      ? { ...o, id: tuid++, cv: copyCanvas(o.cv), orig: copyCanvas(o.orig), paint: canvasOf(o.cv.width, o.cv.height), name: T("{0} のコピー", o.name) }
      : { ...JSON.parse(JSON.stringify(o)), id: tuid++ };
    if (o.gid) { if (!gmap.has(o.gid)) gmap.set(o.gid, `g${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`); n.gid = gmap.get(o.gid); }
    return n;
  });
  st.layers.push(...made);
  selectLayer(made[0]);
  st.msel = made.length > 1 ? made.map((l) => l.id) : [];
  st.tool = "select";
  st.dirty = true;
  refresh();
  ctx.notify("貼り付けました", "info");
  return true;
}
function clipMark() { st.clipMark = `cca-imgedit:${Date.now().toString(36)}`; }
function toggleLock() {
  const list = selList();
  if (!list.length || st.busy) return;
  if (st.tedit != null) endTextEdit();
  pushUndo(true);
  const on = !list.every((l) => l.locked);
  for (const l of list) l.locked = on || undefined;
  st.dirty = true;
  refresh();
}
function lockedNotify() { ctx.notify(T("ロック中です(ロック解除すると、動かす・変える・消すができます)"), "error"); }
function deleteSel() {
  const list = selList();
  if (!list.length || st.busy) return false;
  if (list.some((l) => l.locked)) { lockedNotify(); return true; }
  endBg();
  pushUndo(true);
  const ids = new Set(list.map((l) => l.id));
  st.layers = st.layers.filter((l) => !ids.has(l.id));
  if (ids.has(st.aimg)) st.aimg = imageLayers().at(-1)?.id ?? null;
  selectLayer(null);
  st.dirty = true;
  refresh();
  return true;
}
function renderLayers() {
  const box = $('[data-c="lylist"]');
  const sel = st.isel ?? st.tsel;
  const sids = new Set(selList().map((l) => l.id));
  const gno = new Map();
  for (const l of st.layers) if (l.gid && !gno.has(l.gid)) gno.set(l.gid, gno.size + 1);
  const clipped = new Set(st.layers.filter((l, i) => clipOf(l) && clipBaseIndex(i) >= 0).map((l) => l.id));
  box.innerHTML = [...st.layers].reverse().map((l) => `<div class="ly${sids.has(l.id) ? " sel" : ""}${l.hidden ? " hid" : ""}${l.gid ? " grp" : ""}" data-lid="${l.id}" draggable="true"${l.gid ? ` style="--g:${(gno.get(l.gid) * 67) % 360}"` : ""}>
      <button data-lv="${l.id}" title="${esc(T(l.hidden ? "見せる" : "隠す"))}">${l.hidden ? "◌" : "👁"}</button>
      ${l.kind !== "text" ? `<canvas class="th" width="34" height="24"></canvas>` : `<span class="th tt">T</span>`}
      <span class="ln" title="${esc(lname(l))}">${clipped.has(l.id) ? `<b class="ctag" title="${esc(T("下のレイヤーで切り抜く"))}">↳</b> ` : ""}${l.gid ? `<b class="gtag">⛓${gno.get(l.gid)}</b> ` : ""}${esc(lname(l))}</span>${l.locked ? `<span class="act" title="${esc(T("ロック解除すると、動かす・変える・消すができます"))}">${esc(T("ロック中"))}</span>` : ""}${!l.locked && l.kind === "image" && l.id === st.aimg ? `<span class="act" title="${esc(T("消しゴム・背景を消す・オブジェクト除去などは、この画像に掛かります"))}">${esc(T("✎ 作業中"))}</span>` : ""}</div>`).join("")
    || `<div class="note">${esc(T("まだ何もありません"))}</div>`;
  for (const c of box.querySelectorAll("canvas.th")) {
    const l = st.layers.find((x) => x.id === Number(c.closest("[data-lid]").dataset.lid));
    thumbChecker(c);
    if (l?.kind === "shape") {
      const kk = Math.min((c.width - 4) / Math.max(1, l.w), (c.height - 4) / Math.max(1, l.h));
      drawShape(c.getContext("2d"), { ...l, cx: 0, cy: 0, rot: 0, opacity: 1, strokeW: Math.max((l.strokeW || 0), 1.5 / kk) }, kk, c.width / 2, c.height / 2);
      continue;
    }
    if (!l?.cv) continue;
    const g = c.getContext("2d"), cc = cropOf(l), k = Math.min(c.width / cc.w, c.height / cc.h);
    g.translate((c.width - cc.w * k) / 2, (c.height - cc.h * k) / 2);
    g.scale(k, k);
    g.translate(-cc.x, -cc.y);
    viewDraw = true;
    try { drawImageLocal(g, l); } finally { viewDraw = false; }
  }
  for (const b of $$("[data-lo]")) b.disabled = sel == null || st.busy;
  {
    const ls = selList(), on = ls.length > 0 && ls.every((l) => l.locked), lk = $('[data-lo="lock"]');
    if (lk) lk.textContent = T(on ? "ロック解除" : "ロック");
    const any = ls.some((l) => l.locked);
    for (const c of ["ibox", "tbox", "lyinsp", "txinsp"]) $(`[data-c="${c}"]`)?.classList.toggle("locked", any);
  }
  const gb = $('[data-lo="group"]'), ub = $('[data-lo="ungroup"]');
  if (gb) gb.disabled = sids.size < 2 || st.busy;
  if (ub) ub.disabled = ![...st.layers].some((l) => sids.has(l.id) && l.gid) || st.busy;
  $('[data-c="msel"]').textContent = sids.size > 1 ? T("{0} 個を選んでいます(まとめて動かす・大きさ・方向キー・コピー・消す)", sids.size) : "";
  renderLayerInsp();
  renderClipBox();
}
function renderClipBox() {
  const box = $('[data-c="lyclip"]');
  if (!box) return;
  const id = isMulti() ? null : (st.isel ?? st.tsel);
  const i = st.layers.findIndex((l) => l.id === id);
  if (i < 0) { box.innerHTML = ""; delete box.dataset.for; return; }
  const l = st.layers[i], c = clipOf(l);
  if (box.contains(document.activeElement) && box.dataset.for === String(l.id)) return;
  box.dataset.for = String(l.id);
  const opt = (v, n) => `<option value="${v}" ${c === v ? "selected" : ""}>${esc(T(n))}</option>`;
  box.innerHTML = `<div class="lcrop lclip"><div class="lch">${esc(T("下のレイヤーで切り抜く"))}</div>
    <label class="fl">${esc(T("抜き方"))}<select data-cl="clip" ${i === 0 ? "disabled" : ""}>${opt("", "使わない")}${opt("in", "下のレイヤーの見えている部分だけ表示")}${opt("out", "下のレイヤーの見えている部分を除外")}</select></label>
    <label class="row" style="font-size:13px;margin-top:4px"><input type="checkbox" data-cl="hide" ${l.clipHide ? "checked" : ""} ${c && i > 0 ? "" : "disabled"}> <span>${esc(T("下のレイヤーはマスクにだけ使う(見せない)"))}</span></label>
    <div class="note">${esc(T(i === 0 ? "いちばん下のレイヤーには使えません(下にレイヤーがありません)。" : "すぐ下のレイヤー(下のレイヤーも「下のレイヤーで切り抜く」なら、さらに下)の、透明でない所を使います。一覧では ↳ が付きます。"))}</div></div>`;
}
function onClipInput(e) {
  const el = e.target, id = st.isel ?? st.tsel, l = st.layers.find((x) => x.id === id);
  if (!l || !el.dataset.cl) return;
  pushUndo(true);
  if (el.dataset.cl === "clip") { if (el.value === "in" || el.value === "out") l.clip = el.value; else { delete l.clip; delete l.clipHide; } }
  else if (el.checked) l.clipHide = true; else delete l.clipHide;
  st.dirty = true;
  delete $('[data-c="lyclip"]').dataset.for;
  refresh();
}
const lyNum = (k, label, v, min, max, step) => `<label class="fl">${esc(T(label))}<input type="number" data-lk="${k}" value="${v}" min="${min}" max="${max}" step="${step}"></label>`;
function renderLayerInsp() {
  const box = $('[data-c="lyinsp"]');
  const L = selObj();
  if (!L) { box.innerHTML = ""; delete box.dataset.for; return; }
  if (box.contains(document.activeElement) && box.dataset.for === String(L.id)) { syncLayerInsp(); return; }
  box.dataset.for = String(L.id);
  box.innerHTML = `<label class="fl">${esc(T("名前"))}<input type="text" data-lk="name" value="${esc(L.name)}"></label>
    <div class="g2">${lyNum("x", "左(px)", r1(L.cx - L.w / 2), -100000, 100000, 1)}${lyNum("y", "上(px)", r1(L.cy - L.h / 2), -100000, 100000, 1)}
    ${lyNum("w", "幅(px)", r1(L.w), 1, 100000, 1)}${lyNum("h", "高さ(px)", r1(L.h), 1, 100000, 1)}
    ${lyNum("rot", "回転(度)", r1(L.rot || 0), -3600, 3600, 1)}${lyNum("opacity", "全体の不透明度(%)", r1((L.opacity ?? 1) * 100), 0, 100, 1)}</div>
    <label class="fl" title="${esc(T("下のレイヤーとの重ね方(乗算・スクリーンなど)"))}">${esc(T("合成"))}<select data-lk="blend">${blendOptions(blendOf(L))}</select></label>
    <label class="row" style="font-size:13px;margin-top:4px"><input type="checkbox" data-lk="keep" ${st.keepRatio !== false ? "checked" : ""}> <span>${esc(T("幅・高さを変えるとき、縦横比を保つ"))}</span></label>
    ${L.kind === "shape" ? shapeInspHtml(L) : `<div class="row" style="margin-top:4px"><button data-la="fit" title="${esc(T("縦横比を保って、キャンバスに収まる大きさで真ん中に"))}">${esc(T("キャンバスに収める"))}</button>
      <button data-la="cover" title="${esc(T("縦横比を保って、キャンバスをすき間なく覆う大きさで真ん中に"))}">${esc(T("キャンバスいっぱい"))}</button>
      <button data-la="one" title="${esc(T("画像の画素 1 つをキャンバスの 1px に"))}">${esc(T("元の大きさ"))}</button>${L.warp ? `<button data-la="bakewarp" title="${esc(T("ゆがんだ形を画像の画素にして、ふつうの四角いレイヤーに戻します(元に戻せます)"))}">${esc(T("変形を適用"))}</button><button data-la="unwarp">${esc(T("ゆがみを戻す"))}</button>` : ""}</div>
    <div class="note">${esc(T("Ctrl を押しながら枠の辺をドラッグすると、その辺を自由に動かして画像をゆがめられます。"))}</div>
    <div class="note">${esc(T("元の画素の大きさ: {0} × {1}", L.cv.width, L.cv.height))}</div>${cropInspHtml(L)}${olInspHtml(L)}`}`;
}
// ---------------------------------------------------------------- gradient fill of shapes + swatches (saved colors and gradients)
const SWATCH_KEY = "cca_generator.imgedit.swatches";
let swOrg = false;  // スウォッチの整理中(1 つずつ消す・ドラッグで場所を移動する)
const SWATCH_DEF = [
  ...["#000000", "#ffffff", "#8e8e93", "#ff3b30", "#ff9500", "#ffcc00", "#34c759", "#00c7be", "#007aff", "#5856d6", "#af52de", "#ff2d55"].map((c) => ({ c, a: 1 })),
  ...[["#ff7e5f", "#feb47b"], ["#2193b0", "#6dd5ed"], ["#8e2de2", "#4a00e0"], ["#56ab2f", "#a8e063"], ["#f12711", "#f5af19"], ["#000000", "#ffffff"]]
    .map(([a, b]) => ({ g: { type: "linear", angle: 0, x: 0, y: 0, scale: 100, aspect: 100, stops: [{ p: 0, c: a, a: 1 }, { p: 1, c: b, a: 1 }] } })),
  { g: { type: "linear", angle: 0, x: 0, y: 0, scale: 100, aspect: 100, stops: ["#ff0000", "#ffff00", "#00ff00", "#00ffff", "#0000ff", "#ff00ff"].map((c, i) => ({ p: i / 5, c, a: 1 })) } },
  { g: { type: "radial", angle: 0, x: 0, y: 0, scale: 100, aspect: 100, stops: [{ p: 0, c: "#ffffff", a: 1 }, { p: 1, c: "#ffffff", a: 0 }] } },
];
function swatches() {
  try { const v = JSON.parse(localStorage.getItem(SWATCH_KEY) || "null"); if (Array.isArray(v)) return v.filter((s) => s && (s.g?.stops?.length || /^#[0-9a-f]{6}$/i.test(s.c || ""))); } catch { }
  return SWATCH_DEF.map((s) => JSON.parse(JSON.stringify(s)));
}
function saveSwatches(list) { try { localStorage.setItem(SWATCH_KEY, JSON.stringify(list.slice(-80))); } catch { } }
const cloneGrad = (g) => JSON.parse(JSON.stringify(g));
const defGrad = (L) => ({ on: true, type: "linear", angle: 0, x: 0, y: 0, scale: 100, aspect: 100, stops: [{ p: 0, c: L.fill || "#4f8bff", a: 1 }, { p: 1, c: "#ffffff", a: 1 }] });
const mixHex = (a, b) => "#" + [1, 3, 5].map((i) => Math.round((parseInt(a.slice(i, i + 2), 16) + parseInt(b.slice(i, i + 2), 16)) / 2).toString(16).padStart(2, "0")).join("");
function gradCss(g) {
  const s = [...(g.stops || [])].map((q) => ({ ...q, p: g.reverse ? 1 - q.p : q.p })).sort((a, b) => a.p - b.p).map((q) => `${hexA(q.c, q.a ?? 1)} ${r1(q.p * 100)}%`);
  if (s.length === 1) s.push(s[0]);
  return g.type === "radial" ? `radial-gradient(circle, ${s.join(",")})` : `linear-gradient(${90 + (+g.angle || 0)}deg, ${s.join(",")})`;
}
// the swatch picture shows the gradient the way it is painted: size, center and aspect included
function gradIcon(g) {
  const sc = clamp(+g.scale || 100, 1, 1000) / 100, t = ((+g.angle || 0) * Math.PI) / 180, X = (+g.x || 0) / 100, Y = (+g.y || 0) / 100;
  const base = [...(g.stops || [])].map((q) => ({ c: q.c, a: q.a ?? 1, p: g.reverse ? 1 - q.p : q.p })).sort((a, b) => a.p - b.p);
  if (!base.length) return "none";
  if (base.length === 1) base.push(base[0]);
  const list = (f) => base.map((q) => `${hexA(q.c, q.a)} ${r1(f(q.p) * 100)}%`).join(",");
  if (g.type === "radial") {
    const R = 14.14 * sc, ry = R * (clamp(+g.aspect || 100, 1, 1000) / 100);
    return `radial-gradient(${r1(R)}px ${r1(ry)}px at ${r1(50 + X * 100)}% ${r1(50 + Y * 100)}%,${list((p) => p)})`;
  }
  const d = (X * Math.cos(t) + Y * Math.sin(t)) / (Math.abs(Math.cos(t)) + Math.abs(Math.sin(t)));
  return `linear-gradient(${90 + (+g.angle || 0)}deg,${list((p) => 0.5 + sc * (p - 0.5) + d)})`;
}
// fills the current path of a shape (drawn around 0,0 in the shape's own units) with its color or gradient
function fillShape(g, l, rule = "nonzero") {
  const a = clamp(l.fillA ?? 1, 0, 1), gr = l.grad;
  if (a <= 0) return;
  if (!gr?.on || !(gr.stops || []).length) { g.fillStyle = hexA(l.fill || "#4f8bff", a); g.fill(rule); return; }
  const w = l.w, h = l.h, s = clamp(+gr.scale || 100, 1, 1000) / 100, t = ((+gr.angle || 0) * Math.PI) / 180;
  if (gr.svg) {
    g.save();
    g.translate(-w / 2, -h / 2);
    g.scale(w, h);
    g.transform(...gr.svg.m);
    const c = gr.svg.c;
    const G2 = gr.type === "radial" ? g.createRadialGradient(c[0], c[1], 0, c[2], c[3], Math.max(1e-6, c[4])) : g.createLinearGradient(c[0], c[1], c[2], c[3]);
    for (const q of gr.stops) G2.addColorStop(clamp(gr.reverse ? 1 - q.p : q.p, 0, 1), hexA(q.c, clamp(q.a ?? 1, 0, 1) * a));
    g.fillStyle = G2;
    g.fill(rule);
    g.restore();
    return;
  }
  g.save();
  // the gradient follows the transform at the time of fill (the path stays as it was drawn)
  g.translate(((+gr.x || 0) / 100) * w, ((+gr.y || 0) / 100) * h);
  g.rotate(t);
  let G;
  if (gr.type === "radial") {
    g.scale(1, clamp(+gr.aspect || 100, 1, 1000) / 100);
    G = g.createRadialGradient(0, 0, 0, 0, 0, Math.max(1e-3, (Math.hypot(w, h) / 2) * s));
  } else {
    const half = Math.max(1e-3, ((Math.abs(w * Math.cos(t)) + Math.abs(h * Math.sin(t))) / 2) * s);
    G = g.createLinearGradient(-half, 0, half, 0);
  }
  for (const q of gr.stops) G.addColorStop(clamp(gr.reverse ? 1 - q.p : q.p, 0, 1), hexA(q.c, clamp(q.a ?? 1, 0, 1) * a));
  g.fillStyle = G;
  g.fill(rule);
  g.restore();
}
function gradHtml(L) {
  const g = L.grad, on = !!g?.on;
  let h = `<label class="row" style="font-size:13px;margin-top:4px"><input type="checkbox" data-lk="gon" ${on ? "checked" : ""}> <span>${esc(T("塗りをグラデーションにする"))}</span></label>`;
  if (on) {
    h += `<label class="fl">${esc(T("グラデーションの種類"))}<select data-lk="gtype"><option value="linear" ${g.type !== "radial" ? "selected" : ""}>${esc(T("線形"))}</option><option value="radial" ${g.type === "radial" ? "selected" : ""}>${esc(T("円形"))}</option></select></label>
      <div class="g2">${lyNum("gangle", "角度(度)", r1(+g.angle || 0), -360, 360, 1)}${lyNum("gscale", "大きさ(%)", r1(+g.scale || 100), 1, 1000, 1)}
      ${g.type === "radial" ? lyNum("gaspect", "縦横比(%)", r1(+g.aspect || 100), 1, 1000, 1) : ""}
      ${lyNum("gx", "中心の横の位置(%)", r1(+g.x || 0), -100, 100, 1)}${lyNum("gy", "中心の縦の位置(%)", r1(+g.y || 0), -100, 100, 1)}</div>
      <div data-c="gprev" data-no-theme style="height:18px;border:1px solid #8888;border-radius:4px;margin:6px 0;background:${gradCss(g)}"></div>
      ${g.stops.map((q, i) => `<div class="g2" style="margin-bottom:6px"><label class="fl">${esc(T("色 {0}", i + 1))}<input type="color" data-lk="gs_c_${i}" value="${esc(q.c)}"></label>
        ${lyNum(`gs_p_${i}`, "位置(%)", r1(q.p * 100), 0, 100, 1)}${lyNum(`gs_a_${i}`, "不透明度(%)", r1((q.a ?? 1) * 100), 0, 100, 1)}
        <div class="row"><button data-ga="gdel" data-i="${i}" title="${esc(T("この色を消す"))}" ${g.stops.length <= 2 ? "disabled" : ""}>✕ ${esc(T("この色を消す"))}</button></div></div>`).join("")}
      <div class="row" style="gap:6px"><button data-ga="gadd">${esc(T("＋ 色を追加"))}</button><button data-ga="grev">${esc(T("向きを反転"))}</button></div>`;
  }
  const sw = swatches();
  h += `<div class="fl" style="margin-top:8px">${esc(T("スウォッチ"))}</div>
    <div style="display:flex;flex-wrap:wrap;gap:4px">${swOrg
    ? sw.map((s, i) => `<span data-swi="${i}" draggable="true" title="${esc(T("ドラッグで場所を移動します"))}" style="display:inline-flex;flex-direction:column;align-items:center;gap:2px;cursor:grab"><span data-no-theme style="display:block;width:20px;height:20px;border-radius:3px;margin:2px;background:${s.g ? gradIcon(s.g) : hexA(s.c, s.a ?? 1)}"></span><button data-ga="swdel" data-i="${i}" title="${esc(T("このスウォッチを消す"))}" style="padding:0 4px;font-size:11px;line-height:1.4">✕</button></span>`).join("")
    : sw.map((s, i) => `<button data-ga="swuse" data-i="${i}" title="${esc(T("押すと塗りに使います。Shift を押しながら押すと消します"))}" style="padding:2px"><span data-no-theme style="display:block;width:20px;height:20px;border-radius:3px;background:${s.g ? gradIcon(s.g) : hexA(s.c, s.a ?? 1)}"></span></button>`).join("")}</div>
    ${swOrg ? `<div class="note">${esc(T("整理中: スウォッチをドラッグして場所を移動し、✕ で 1 つずつ消します。終わったら「整理を終える」を押します。"))}</div>` : ""}
    <div class="row" style="margin-top:4px;gap:6px">${swOrg ? "" : `<button data-ga="swsave">${esc(T("＋ 今の塗りをスウォッチに保存"))}</button>`}<button data-ga="sworg" class="${swOrg ? "on" : ""}" title="${esc(T("スウォッチを 1 つずつ消したり、場所を移動したりします"))}">${esc(T(swOrg ? "整理を終える" : "整理"))}</button><button data-ga="swreset" title="${esc(T("スウォッチを最初の色とグラデーションに戻します"))}">${esc(T("初期のスウォッチに戻す"))}</button></div>`;
  return h;
}
const reInsp = () => { $('[data-c="lyinsp"]').dataset.for = ""; renderLayerInsp(); };
function gradInput(L, el, k) {
  const g = L.grad = cloneGrad(L.grad || defGrad(L));  // a new object each time, so undo keeps the old one
  if (k === "gon") g.on = el.checked;
  else if (k === "gtype") { g.type = el.value === "radial" ? "radial" : "linear"; delete g.svg; }
  else if (k.startsWith("gs_")) {
    // one key per field and color stop (gs_c_0, gs_p_0, gs_a_0 ...), so the inputs of other stops are not touched
    const [, f, n0] = k.split("_"), q = g.stops[+n0];
    if (!q) return;
    if (f === "c") q.c = el.value;
    else { const n = Number(el.value); if (el.value === "" || Number.isNaN(n)) return; q[f] = clamp(n, 0, 100) / 100; }
  } else {
    const n = Number(el.value);
    if (el.value === "" || Number.isNaN(n)) return;
    const lim = { angle: [-360, 360], x: [-100, 100], y: [-100, 100], scale: [1, 1000], aspect: [1, 1000] }[k.slice(1)];
    if (!lim) return;
    g[k.slice(1)] = clamp(n, lim[0], lim[1]);
    delete g.svg;  // a gradient from an SVG becomes a normal one when its shape settings are changed
  }
  st.dirty = true;
  draw();
  renderLayers();
  if (k === "gon" || k === "gtype") reInsp();
  else { const p = $('[data-c="gprev"]'); if (p) p.style.background = gradCss(g); }
}
function gradAction(a, i, e) {
  const L = selObj();
  if (!L || L.kind !== "shape") return;
  if (a === "swreset") {
    confirm("スウォッチを初期の色とグラデーションに戻します。今のスウォッチ(保存したもの・並べ替え)はなくなります。よろしいですか?").then((ok) => { if (!ok) return; try { localStorage.removeItem(SWATCH_KEY); } catch { } reInsp(); });
    return;
  }
  if (a === "sworg") { swOrg = !swOrg; reInsp(); return; }
  if (a === "swdel") { const sw = swatches(); sw.splice(i, 1); saveSwatches(sw); reInsp(); return; }
  if (a === "swuse" && e.shiftKey) { const sw = swatches(); sw.splice(i, 1); saveSwatches(sw); reInsp(); return; }
  if (a === "swsave") {
    const sw = swatches();
    sw.push(L.grad?.on ? { g: { ...cloneGrad(L.grad), on: undefined, svg: undefined } } : { c: L.fill || "#4f8bff", a: L.fillA ?? 1 });
    saveSwatches(sw);
    reInsp();
    ctx.notify(T("スウォッチに保存しました"), "info", null, { toast: true });
    return;
  }
  if (L.locked) { lockedNotify(); return; }
  pushUndo(true);
  if (a === "swapfs") {
    const c = L.fill || "#4f8bff", ca = L.fillA ?? 1;
    L.fill = L.stroke || "#ffffff"; L.fillA = L.strokeA ?? 1;
    L.stroke = c; L.strokeA = ca;
  } else if (a === "swuse") {
    const s = swatches()[i];
    if (!s) return;
    if (s.g) { L.grad = { ...cloneGrad(s.g), on: true }; if (!((L.fillA ?? 1) > 0)) L.fillA = 1; }
    else { L.fill = s.c; L.fillA = s.a ?? 1; if (L.grad) L.grad = { ...cloneGrad(L.grad), on: false }; }
  } else {
    const g = L.grad = cloneGrad(L.grad || defGrad(L));
    if (a === "gadd") {
      const s = [...g.stops].sort((p, q) => p.p - q.p);
      let bi = 0, gap = -1;
      for (let j = 0; j + 1 < s.length; j++) if (s[j + 1].p - s[j].p > gap) { gap = s[j + 1].p - s[j].p; bi = j; }
      const A = s[bi], B = s[bi + 1] || A;
      g.stops.push({ p: r3((A.p + B.p) / 2), c: mixHex(A.c, B.c), a: ((A.a ?? 1) + (B.a ?? 1)) / 2 });
    } else if (a === "gdel") { if (g.stops.length > 2) g.stops.splice(i, 1); }
    else if (a === "grev") g.stops = g.stops.map((q) => ({ ...q, p: r3(1 - q.p) }));
  }
  st.dirty = true;
  draw();
  renderLayers();
  reInsp();
}
function shapeInspHtml(L) {
  const line = isLineShape(L.shape) || (L.shape === "path" && !L.closed);
  return `<div class="g2">${line ? "" : `<label class="fl">${esc(T("塗りの色"))}<input type="color" data-lk="fill" value="${esc(L.fill || "#4f8bff")}"></label>
      ${lyNum("fillA", "塗りの不透明度(%)", r1((L.fillA ?? 1) * 100), 0, 100, 1)}`}
    ${line ? "" : `</div>${gradHtml(L)}<div class="g2">`}
    <label class="fl">${esc(T(line ? "線の色" : "縁の色"))}<input type="color" data-lk="stroke" value="${esc(L.stroke || "#ffffff")}"></label>
    ${lyNum("strokeW", line ? "線の太さ(px)" : "縁の太さ(px)", r1(L.strokeW || 0), 0, 1000, 0.5)}
    ${line ? "" : `${lyNum("strokeA", "縁の不透明度(%)", r1((L.strokeA ?? 1) * 100), 0, 100, 1)}<button data-ga="swapfs" title="${esc(T("色と不透明度を、塗りと縁で入れ替えます"))}">${esc(T("塗りと縁の色を入れ替える"))}</button>`}
    ${line ? "" : lyNum("strokeGap", "縁を離す(px)", r1(L.strokeGap || 0), 0, 1000, 0.5)}
    ${L.shape === "rrect" ? lyNum("radius", "角の丸み(%)", r1((L.radius ?? 0.25) * 100), 0, 100, 1) : ""}
    ${L.shape === "arrow" ? `<label class="fl">${esc(T("矢印"))}<select data-lk="arrow"><option value="end" ${L.arrow !== "both" ? "selected" : ""}>${esc(T("片方"))}</option><option value="both" ${L.arrow === "both" ? "selected" : ""}>${esc(T("両方"))}</option></select></label>` : ""}</div>
    <div class="note">${esc(T(line ? "線の太さを 0 にはできません(細くしたいときは 1 など)。" : "塗りの不透明度 0% で枠だけ、縁の太さ 0 で縁なし。"))}</div>`;
}
function syncLayerInsp() {
  const L = selObj();
  if (!L) return;
  const v = { name: L.name ?? "", x: r1(L.cx - L.w / 2), y: r1(L.cy - L.h / 2), w: r1(L.w), h: r1(L.h), rot: r1(L.rot || 0), opacity: r1((L.opacity ?? 1) * 100) };
  if (L.kind === "image") {
    const c = cropOf(L), sd = outlineSides(L.ol || {});
    Object.assign(v, { crx: c.x, cry: c.y, crw: c.w, crh: c.h, olt: r1(sd.t), olb: r1(sd.b), oll: r1(sd.l), olr: r1(sd.r), olw: r1(Math.max(sd.t, sd.b, sd.l, sd.r)) });
  }
  for (const el of $('[data-c="lyinsp"]').querySelectorAll("[data-lk]")) {
    if (el === document.activeElement || !(el.dataset.lk in v)) continue;
    el.value = v[el.dataset.lk];
  }
}
function onLayerInput(e) {
  const el = e.target, L = selObj(), k = el.dataset.lk;
  if (!L || !k) return;
  if (el.type === "range" || el.type === "number") for (const o of $('[data-c="lyinsp"]').querySelectorAll(`[data-lk="${k}"]`)) if (o !== el && (o.type === "range" || o.type === "number")) o.value = el.value;
  if (L.locked && k !== "keep") { lockedNotify(); $('[data-c="lyinsp"]').dataset.for = ""; renderLayerInsp(); return; }
  if (k === "keep") { st.keepRatio = el.checked; return; }
  if (k === "cratio") { if (st.lcrop) st.lcrop.ratio = el.value; fitLayerCropRatio(L); draw(); syncLayerInsp(); return; }
  const cropKey = /^(cshape|cradius|cpoints|cfeather|crx|cry|crw|crh|csize|cspace|cspacey|coffx|coffy|codd|ceven|crodd|creven|cround|calt|cstagger|crule|cinvert)$/.test(k);
  if (st.lyEditEl !== el && !(cropKey && st.lcrop)) { pushUndo(true); st.lyEditEl = el; }
  if (cropKey) {
    if (L.kind !== "image") return;
    const c = cropOf(L);
    if (k === "cshape") {
      setLayerCrop(L, { shape: CROP_SHAPES.some(([s]) => s === el.value) ? el.value : "rect" });
      delete $('[data-c="lyinsp"]').dataset.for;
    } else if (k === "calt") { setLayerCrop(L, { alt: el.value === "check" ? "check" : "col" }); delete $('[data-c="lyinsp"]').dataset.for; renderLayerInsp(); }
    else if (k === "cstagger") setLayerCrop(L, { stagger: el.checked });
    else if (k === "cinvert") setLayerCrop(L, { invert: el.checked });
    else if (k === "crule") { if (el.value !== "") setLayerCrop(L, { rules: setRule(c.rules, Number(el.dataset.i), Number(el.dataset.f), el.value) }); }
    else {
      const n = Number(el.value);
      if (el.value === "" || Number.isNaN(n)) return;
      if (k === "cradius") setLayerCrop(L, { radius: clamp(n, 0, 100) / 100 });
      else if (k === "cpoints") setLayerCrop(L, { points: clamp(Math.round(n), 3, 12) });
      else if (k === "cfeather") setLayerCrop(L, { feather: clamp(n, 0, 50) / 100 });
      else if (k === "coffx" || k === "coffy") setLayerCrop(L, { [k === "coffx" ? "offX" : "offY"]: clamp(n, -100, 100) / 100 });
      else if (k === "csize" || k === "cspace" || k === "cspacey") { const [sz, sp, spy] = patSizeSpace({ ...PAT_DEF, ...(L.crop || {}) }); setLayerCrop(L, k === "csize" ? patFromSizeSpace(clamp(n, 0.1, 100) / 100, sp, spy) : k === "cspace" ? patFromSizeSpace(sz, clamp(n, -50, 500) / 100, spy) : patFromSizeSpace(sz, sp, clamp(n, -50, 500) / 100)); }
      else if (k === "codd") setLayerCrop(L, { odd: clamp(n, 0, 200) / 100 });
      else if (k === "ceven") setLayerCrop(L, { even: clamp(n, 0, 200) / 100 });
      else if (k === "crodd") setLayerCrop(L, { rodd: clamp(n, 0, 200) / 100, alt: undefined });
      else if (k === "creven") setLayerCrop(L, { reven: clamp(n, 0, 200) / 100, alt: undefined });
      else if (k === "cround") setLayerCrop(L, { round: clamp(n, 0, 100) / 100 });
      else setLayerCrop(L, { x: k === "crx" ? n : c.x, y: k === "cry" ? n : c.y, w: k === "crw" ? n : c.w, h: k === "crh" ? n : c.h });
    }
    st.dirty = true;
    renderLayers();
    draw();
    syncLayerInsp();
    return;
  }
  if (/^ol(w|t|b|l|r|blur|color|alpha|iw|ib|ic|ia)$/.test(k)) {
    if (L.kind !== "image") return;
    const ol = { blur: 0, color: "#ffffff", alpha: 1, ...(L.ol || {}), ...outlineSides(L.ol || {}) };
    delete ol.w;
    if (k === "olcolor") ol.color = el.value;
    else if (k === "olic") ol.ic = el.value;
    else if (k === "oliw" || k === "olib" || k === "olia") {
      const n = Number(el.value);
      if (el.value === "" || Number.isNaN(n)) return;
      if (k === "oliw") ol.iw = clamp(n, 0, 500); else if (k === "olib") ol.ib = clamp(n, 0, 200); else ol.ia = clamp(n, 0, 100) / 100;
    }
    else {
      const n = Number(el.value);
      if (el.value === "" || Number.isNaN(n)) return;
      if (k === "olw") { const v = clamp(n, 0, 500); Object.assign(ol, { t: v, b: v, l: v, r: v }); }
      else if (/^ol[tblr]$/.test(k)) ol[k.slice(2)] = clamp(n, 0, 500);
      else if (k === "olblur") ol.blur = clamp(n, 0, 200);
      else ol.alpha = clamp(n, 0, 100) / 100;
    }
    L.ol = ol;
    st.dirty = true;
    draw();
    renderLayers();
    syncLayerInsp();
    return;
  }
  if (k === "name") { L.name = el.value.slice(0, 80); renderLayers(); st.dirty = true; return; }
  if (k === "blend") { L.blend = el.value || undefined; st.dirty = true; draw(); renderLayers(); return; }
  if (/^g(on|type|angle|x|y|scale|aspect)$|^gs_[cpa]_\d+$/.test(k)) { if (L.kind === "shape") gradInput(L, el, k); return; }
  if (k === "fill" || k === "stroke" || k === "arrow") { L[k] = el.value; rememberShapeStyle(L); st.dirty = true; draw(); renderLayers(); return; }
  if (k === "strokeGap") {
    const n2 = Number(el.value);
    if (el.value === "" || Number.isNaN(n2)) return;
    L.strokeGap = Math.max(0, n2) || undefined;
    st.dirty = true; draw(); renderLayers(); return;
  }
  if (k === "fillA" || k === "strokeA" || k === "strokeW" || k === "radius") {
    const n2 = Number(el.value);
    if (el.value === "" || Number.isNaN(n2)) return;
    L[k] = k === "strokeW" ? Math.max(isLineShape(L.shape) || (L.shape === "path" && !L.closed) ? 0.5 : 0, n2) : clamp(n2, 0, 100) / 100;
    rememberShapeStyle(L);
    st.dirty = true; draw(); renderLayers(); return;
  }
  const n = Number(el.value);
  if (el.value === "" || Number.isNaN(n)) return;
  const left = L.cx - L.w / 2, top = L.cy - L.h / 2, keep = st.keepRatio !== false;
  if (k === "x") L.cx = n + L.w / 2;
  else if (k === "y") L.cy = n + L.h / 2;
  else if (k === "w") { const w = Math.max(1, n); if (keep) L.h = (L.h * w) / L.w; L.w = w; L.cx = left + L.w / 2; L.cy = top + L.h / 2; }
  else if (k === "h") { const h = Math.max(1, n); if (keep) L.w = (L.w * h) / L.h; L.h = h; L.cx = left + L.w / 2; L.cy = top + L.h / 2; }
  else if (k === "rot") L.rot = clamp(n, -3600, 3600);
  else if (k === "opacity") { L.opacity = clamp(n, 0, 100) / 100; if (L.kind === "shape") rememberShapeStyle(L); }
  st.dirty = true;
  drawSoon([L]);
  syncLayerInsp();
}
function layerAction(a) {
  const L = selImage();
  if (!L) return;
  if (a === "lcrop") { if (st.lcrop) endLayerCrop(true); else startLayerCrop(); return; }
  if (a === "lcropok" || a === "lcropno") { endLayerCrop(a === "lcropok"); return; }
  if (a === "bake") { bakeLayer(L); return; }
  if (a === "bakewarp") { bakeWarp(selObj()); return; }
  if (a === "unwarp") { pushUndo(true); delete L.warp; st.dirty = true; delete $('[data-c="lyinsp"]').dataset.for; refresh(); return; }
  if (a === "ruleadd" || a === "ruledel") {
    const btn = document.activeElement?.closest?.("[data-la]") || null;
    pushUndo(true);
    const c = cropOf(L), i = Number(btn?.dataset.i ?? -1);
    setLayerCrop(L, { rules: a === "ruleadd" ? addRule(c.rules) : (c.rules || []).filter((_, j) => j !== i) });
    delete $('[data-c="lyinsp"]').dataset.for;
    renderLayerInsp();
    draw();
    return;
  }
  if (a === "lcropcv") {
    // キャンバスからはみ出た所を、レイヤーのトリミングで隠す(元の画像は残す)
    if (st.lcrop) endLayerCrop(true);
    if (Math.round(((L.rot || 0) % 360 + 360) % 360) !== 0) { ctx.notify(T("回転したレイヤーには使えません。「▭ 画面で範囲を指定」で決めてください"), "info"); return; }
    const c = cropOf(L), kx = c.w / L.w, ky = c.h / L.h, left = L.cx - L.w / 2, top = L.cy - L.h / 2;
    const x0 = Math.max(c.x, c.x + (0 - left) * kx), x1 = Math.min(c.x + c.w, c.x + (st.W - left) * kx);
    const y0 = Math.max(c.y, c.y + (0 - top) * ky), y1 = Math.min(c.y + c.h, c.y + (st.H - top) * ky);
    if (x1 - x0 < 1 || y1 - y0 < 1) { ctx.notify(T("キャンバスからはみ出た所はありません"), "info"); return; }
    const nx = Math.ceil(x0 - 1e-6), ny = Math.ceil(y0 - 1e-6), nw = Math.floor(x1 + 1e-6) - nx, nh = Math.floor(y1 + 1e-6) - ny;
    if (nx === c.x && ny === c.y && nw === c.w && nh === c.h) { ctx.notify(T("キャンバスからはみ出た所はありません"), "info"); return; }
    pushUndo(true);
    setLayerCrop(L, { x: nx, y: ny, w: nw, h: nh });
    st.dirty = true;
    delete $('[data-c="lyinsp"]').dataset.for;
    refresh();
    ctx.notify(T("レイヤーをトリミングしました(元に戻せます)"), "info");
    return;
  }
  if (a === "lcropoff") {
    if (!L.crop) return;
    pushUndo(true);
    setLayerCrop(L, { x: 0, y: 0, w: L.cv.width, h: L.cv.height, shape: "rect", feather: 0 });
    st.dirty = true;
    delete $('[data-c="lyinsp"]').dataset.for;
    refresh();
    return;
  }
  pushUndo(true);
  const { w: cw, h: ch } = cropOf(L);
  if (a === "fit" || a === "cover") {
    const k = (a === "fit" ? Math.min : Math.max)(st.W / cw, st.H / ch);
    L.w = r3(cw * k); L.h = r3(ch * k); L.cx = st.W / 2; L.cy = st.H / 2; L.rot = 0;
  } else if (a === "one") { L.w = cw; L.h = ch; }
  st.dirty = true;
  refresh();
}
function bakeLayer(L) {
  if (!L || L.kind !== "image" || (!L.crop && !olOf(L) && !olInOf(L) && !(adjActive(L.adj, L.asel) && !L.adjOff))) { ctx.notify(T("適用する処理がありません"), "info"); return; }
  endBg();
  const c = cropOf(L), olr = layerOutline(L);
  const x0 = Math.floor(olr ? Math.min(c.x, olr.x) : c.x), y0 = Math.floor(olr ? Math.min(c.y, olr.y) : c.y);
  const x1 = Math.ceil(olr ? Math.max(c.x + c.w, olr.x + olr.w) : c.x + c.w), y1 = Math.ceil(olr ? Math.max(c.y + c.h, olr.y + olr.h) : c.y + c.h);
  const W2 = Math.max(1, x1 - x0), H2 = Math.max(1, y1 - y0);
  const out = canvasOf(W2, H2), g = out.getContext("2d");
  g.imageSmoothingQuality = "high";
  g.translate(-x0, -y0);
  if (olr) g.drawImage(olr.cv, olr.x, olr.y, olr.w, olr.h);
  drawImageLocal(g, L);
  const oli = layerInner(L);
  if (oli) g.drawImage(oli.cv, oli.x, oli.y, oli.w, oli.h);
  pushUndo(true);
  const sx = L.w / c.w, sy = L.h / c.h, a = ((L.rot || 0) * Math.PI) / 180;
  const dx = (x0 + W2 / 2 - (c.x + c.w / 2)) * sx, dy = (y0 + H2 / 2 - (c.y + c.h / 2)) * sy;
  L.cx += dx * Math.cos(a) - dy * Math.sin(a);
  L.cy += dx * Math.sin(a) + dy * Math.cos(a);
  L.w = W2 * sx; L.h = H2 * sy;
  L.cv = out; L.orig = copyCanvas(out); L.paint = canvasOf(W2, H2);
  delete L.crop; delete L.ol;
  if (!L.adjOff) { delete L.adj; delete L.adjBase; delete L.adjName; delete L.adjK; delete L.asel; }
  st.pxv = (st.pxv || 0) + 1;
  st.dirty = true;
  delete $('[data-c="lyinsp"]').dataset.for;
  refresh();
  ctx.notify(T("切り抜き・ふち取りを画像に適用しました(元に戻せます)"), "info");
}
function bakeWarp(L) {
  if (!L || L.kind !== "image" || !L.warp) { ctx.notify(T("適用する変形がありません"), "info"); return; }
  endBg();
  const src = layerPixels(L), q = warpQuad(L);
  const xs = q.map((p) => p[0]), ys = q.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  let s = Math.max(src.width / L.w, src.height / L.h);
  const lim = 8192 / Math.max(1e-6, x1 - x0, y1 - y0);
  s = Math.min(s, lim);
  const W2 = Math.max(1, Math.ceil((x1 - x0) * s)), H2 = Math.max(1, Math.ceil((y1 - y0) * s));
  const out = canvasOf(W2, H2), g = out.getContext("2d");
  g.imageSmoothingQuality = "high";
  g.scale(W2 / (x1 - x0), H2 / (y1 - y0));
  g.translate(-x0, -y0);
  drawWarped(g, src, q, 0.6 / s);
  pushUndo(true);
  const a = ((L.rot || 0) * Math.PI) / 180, dx = (x0 + x1) / 2, dy = (y0 + y1) / 2;
  L.cx += dx * Math.cos(a) - dy * Math.sin(a);
  L.cy += dx * Math.sin(a) + dy * Math.cos(a);
  L.w = x1 - x0; L.h = y1 - y0;
  L.cv = out; L.orig = copyCanvas(out); L.paint = canvasOf(W2, H2);
  delete L.crop; delete L.warp;
  st.pxv = (st.pxv || 0) + 1;
  st.dirty = true;
  delete $('[data-c="lyinsp"]').dataset.for;
  refresh();
  ctx.notify(T("変形を画像に適用しました(元に戻せます)"), "info");
}
function layerOp(op) {
  if (op === "lock") { toggleLock(); return; }
  if (op === "group" || op === "ungroup") { groupSel(op === "group"); return; }
  if (isMulti()) { multiOp(op); return; }
  const id = st.isel ?? st.tsel;
  const i = st.layers.findIndex((l) => l.id === id);
  if (i < 0 || st.busy) return;
  if (op === "del" && st.layers[i].locked) { lockedNotify(); return; }
  endBg();
  pushUndo(true);
  const arr = st.layers, [l] = arr.splice(i, 1);
  if (op === "top") arr.push(l);
  else if (op === "bottom") arr.unshift(l);
  else if (op === "up") arr.splice(Math.min(arr.length, i + 1), 0, l);
  else if (op === "down") arr.splice(Math.max(0, i - 1), 0, l);
  else if (op === "dup") {
    arr.splice(i, 0, l);
    const c = l.kind === "image"
      ? { ...l, id: tuid++, cv: copyCanvas(l.cv), orig: copyCanvas(l.orig), paint: canvasOf(l.cv.width, l.cv.height), name: T("{0} のコピー", l.name) }
      : { ...JSON.parse(JSON.stringify(l)), id: tuid++ };
    c.locked = undefined;
    arr.splice(i + 1, 0, c);
    selectLayer(c);
  } else if (op === "del") {
    if (l.id === st.aimg) st.aimg = imageLayers().at(-1)?.id ?? null;
    st.isel = null; st.tsel = null;
  }
  st.dirty = true;
  refresh();
}
function multiOp(op) {
  const list = selList();
  if (!list.length || st.busy) return;
  if (op === "del") { deleteSel(); return; }
  if (op === "dup") { const keep = objClip; copyObjects(); pasteObjects(); objClip = keep; return; }
  endBg();
  pushUndo(true);
  const rest = st.layers.filter((l) => !list.includes(l));
  const first = st.layers.indexOf(list[0]), last = st.layers.indexOf(list.at(-1));
  let at;
  if (op === "top") at = rest.length;
  else if (op === "bottom") at = 0;
  else if (op === "up") at = Math.min(rest.length, rest.indexOf(st.layers.slice(last + 1).find((l) => !list.includes(l)) ?? rest.at(-1)) + 1);
  else at = Math.max(0, rest.indexOf(st.layers.slice(0, first).filter((l) => !list.includes(l)).at(-1) ?? rest[0]));
  rest.splice(at, 0, ...list);
  st.layers = rest;
  st.dirty = true;
  refresh();
}
function moveLayer(id, targetId, after) {
  const from = st.layers.findIndex((l) => l.id === id);
  if (from < 0 || id === targetId) return;
  pushUndo(true);
  const [l] = st.layers.splice(from, 1);
  let to = st.layers.findIndex((x) => x.id === targetId);
  if (to < 0) { st.layers.splice(from, 0, l); return; }
  st.layers.splice(after ? to : to + 1, 0, l);
  st.dirty = true;
  refresh();
}
function layerAt(sx, sy) {
  const d = toDoc(sx, sy);
  for (let i = st.layers.length - 1; i >= 0; i--) {
    const l = st.layers[i];
    if (l.hidden || l.locked || !hitOne(l, d)) continue;
    const bi = clipOf(l) ? clipBaseIndex(i) : -1;
    if (bi >= 0) { const b = st.layers[bi]; if ((clipOf(l) === "in") !== (!b.hidden && hitOne(b, d))) continue; }
    else if (clipHidesBase(i)) continue;
    return l;
  }
  return null;
}
function hitOne(l, d) {
  const { k } = st.view;
  {
    if (l.kind === "text") {
      const L = layoutOf(l);
      const dx = d.x - l.x * st.W, dy = d.y - l.y * st.H, a = (-(l.rot || 0) * Math.PI) / 180;
      const lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a);
      return Math.abs(lx) <= L.w / 2 && Math.abs(ly) <= L.h / 2;
    }
    if (l.kind === "shape") {
      const dx = d.x - l.cx, dy = d.y - l.cy, a = (-(l.rot || 0) * Math.PI) / 180;
      const lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a), pad = 6 / k;
      return Math.abs(lx) <= l.w / 2 + pad && Math.abs(ly) <= Math.max(l.h / 2, (l.strokeW || 0) / 2) + pad;
    }
    const q = docToLayer(l, d.x, d.y);
    if (!inCrop(l, q)) return false;
    try {
      return alphaAt(l.cv, q.x, q.y) > 8 || (l.opacity ?? 1) <= 0;
    } catch { return true; }
  }
}
function placeImageBox() {
  const box = $('[data-c="ibox"]');
  if (!box.firstChild) box.innerHTML = bboxHtml("all");
  if (isMulti() && st.tool === "select" && !st.crop) {
    const u = unionBox(selList().filter((l) => !l.hidden)), { k, ox, oy } = st.view;
    box.classList.add("multi"); placeWarpHandles(box, {}, 1);
    if (!u) { box.style.display = "none"; return; }
    Object.assign(box.style, { display: "block", left: `${ox + u.x0 * k}px`, top: `${oy + u.y0 * k}px`, width: `${(u.x1 - u.x0) * k}px`, height: `${(u.y1 - u.y0) * k}px`, transform: "" });
    return;
  }
  box.classList.remove("multi");
  const L = selObj();
  if (!L || L.hidden || st.tool !== "select" || st.crop || st.lcrop) { box.style.display = "none"; return; }
  const { k, ox, oy } = st.view;
  Object.assign(box.style, {
    display: "block", width: `${L.w * k}px`, height: `${L.h * k}px`,
    left: `${ox + L.cx * k - (L.w * k) / 2}px`, top: `${oy + L.cy * k - (L.h * k) / 2}px`,
    transform: Math.abs(L.rot || 0) > 0.01 ? `rotate(${L.rot}deg)` : "",
  });
  placeWarpHandles(box, L, k);
}
function placeWarpHandles(box, L, k) {
  const bb = box.querySelector(".bb");
  if (!bb) return;
  let sv = bb.querySelector(".bb-warp");
  const els = [...bb.querySelectorAll(".bb-h, .bb-stem, .bb-rot")];
  if (!(L.warp && L.kind === "image")) {
    for (const el of els) { el.style.left = ""; el.style.top = ""; }
    bb.style.borderColor = "";
    sv?.remove();
    return;
  }
  const q = warpQuad(L).map((p) => [(L.w / 2 + p[0]) * k, (L.h / 2 + p[1]) * k]);
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const at = { nw: q[0], ne: q[1], se: q[2], sw: q[3], n: mid(q[0], q[1]), e: mid(q[1], q[2]), s: mid(q[3], q[2]), w: mid(q[0], q[3]) };
  for (const [h, p] of Object.entries(at)) { const el = bb.querySelector(`.bb-${h}`); if (el) { el.style.left = `${p[0]}px`; el.style.top = `${p[1]}px`; } }
  for (const c of [".bb-stem", ".bb-rot"]) { const el = bb.querySelector(c); if (el) { el.style.left = `${at.s[0]}px`; el.style.top = `${at.s[1]}px`; } }
  bb.style.borderColor = "transparent";
  if (!sv) { sv = document.createElementNS("http://www.w3.org/2000/svg", "svg"); sv.setAttribute("class", "bb-warp"); sv.style.cssText = "position:absolute;left:0;top:0;width:1px;height:1px;overflow:visible;pointer-events:none"; bb.prepend(sv); }
  const col = getComputedStyle(bb.querySelector(".bb-nw") || bb).borderTopColor || "#4f8bff";
  sv.innerHTML = `<polygon points="${q.map((p) => p.join(",")).join(" ")}" fill="none" stroke="${col}" stroke-width="1.5"/>`;
}
const SNAP_LS = "cca_generator.imgedit.snap";
function loadSnap() { try { return localStorage.getItem(SNAP_LS) !== "0"; } catch { return true; } }
function setSnap(on) {
  st.snap = !!on;
  try { localStorage.setItem(SNAP_LS, st.snap ? "1" : "0"); } catch { }
  $('[data-c="snap"]')?.classList.toggle("on", st.snap);
}
function objScreenBounds(l) {
  const cr = $(".stage > canvas").getBoundingClientRect(), { k, ox, oy } = st.view;
  let cx, cy, w, h;
  if (l.kind === "text") { const L = layoutOf(l); cx = l.x * st.W; cy = l.y * st.H; w = L.w; h = L.h; }
  else ({ cx, cy, w, h } = l);
  const b = rotatedBounds(cx, cy, w, h, l.rot || 0);
  return { x0: cr.left + ox + b.x0 * k, y0: cr.top + oy + b.y0 * k, x1: cr.left + ox + b.x1 * k, y1: cr.top + oy + b.y1 * k };
}
function snapTargets(skip) {
  const cr = $(".stage > canvas").getBoundingClientRect(), { k, ox, oy } = st.view;
  const rects = [{ x0: cr.left + ox, y0: cr.top + oy, x1: cr.left + ox + st.W * k, y1: cr.top + oy + st.H * k }];
  for (const l of st.layers) if (l !== skip && !l.hidden) rects.push(objScreenBounds(l));
  return snapLines(rects);
}
function snapRes(res, ev, box0, lines, rot, resize = true) {
  let g = null;
  if (st.snap && !ev?.altKey && res.rot == null) {
    if (res.dx != null) { const m = snapMove(box0, res.dx, res.dy, lines); res = { dx: m.dx, dy: m.dy }; g = m; }
    else if (resize && res.c && Math.abs(rot || 0) < 0.01) { const m = snapResize(res, box0, lines); res = m.res; g = m; }
    else if (resize && !res.c && res.handle && Math.abs(rot || 0) < 0.01) { const m = snapAnchorResize(res, box0, lines); res = m.res; g = m; }
  }
  showSnapGuides($(".stage"), g && (g.gx.length || g.gy.length) ? g : null);
  return res;
}
function snapAnchorResize(res, b, L) {
  const h = res.handle, T = WARP_SNAP, W = b.x1 - b.x0, H = b.y1 - b.y0;
  const pick = (v, ts) => { let r = null; for (const t of ts) { const d = t - v; if (Math.abs(d) <= T && (!r || Math.abs(d) < Math.abs(r.d))) r = { d, at: t }; } return r; };
  if (res.w != null) { const e = h === "e" ? b.x0 + res.w : b.x1 - res.w, s = pick(e, L.xs); return s ? { res: (() => { const w = Math.max(8, res.w + (h === "e" ? s.d : -s.d)); return { ...res, w, dcx: (h === "e" ? 1 : -1) * (w - W) / 2, dcy: 0 }; })(), gx: [s.at], gy: [] } : { res, gx: [], gy: [] }; }
  if (res.h != null) { const e = h === "s" ? b.y0 + res.h : b.y1 - res.h, s = pick(e, L.ys); return s ? { res: (() => { const hh = Math.max(8, res.h + (h === "s" ? s.d : -s.d)); return { ...res, h: hh, dcx: 0, dcy: (h === "s" ? 1 : -1) * (hh - H) / 2 }; })(), gx: [], gy: [s.at] } : { res, gx: [], gy: [] }; }
  if (res.k != null && h.length === 2) {
    const ex = h.includes("e") ? b.x0 + W * res.k : b.x1 - W * res.k, ey = h.includes("s") ? b.y0 + H * res.k : b.y1 - H * res.k;
    const sx = pick(ex, L.xs), sy = pick(ey, L.ys);
    const kx = sx ? (res.k * W + (h.includes("e") ? sx.d : -sx.d)) / W : null, ky = sy ? (res.k * H + (h.includes("s") ? sy.d : -sy.d)) / H : null;
    const useX = sx && (!sy || Math.abs(sx.d) <= Math.abs(sy.d));
    const k2 = useX ? kx : sy ? ky : null;
    if (k2 == null) return { res, gx: [], gy: [] };
    const sxg = h.includes("w") ? -1 : 1, syg = h.includes("n") ? -1 : 1, th = 0;
    return { res: { ...res, k: Math.max(0.02, k2), dcx: sxg * (W / 2) * (Math.max(0.02, k2) - 1), dcy: syg * (H / 2) * (Math.max(0.02, k2) - 1) }, gx: useX ? [sx.at] : [], gy: useX ? [] : [sy.at] };
  }
  return { res, gx: [], gy: [] };
}
function startWarpDrag(e, L, h) {
  e.preventDefault();
  e.stopPropagation();
  const k = st.view.k, a = ((L.rot || 0) * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
  const w0 = L.warp ? L.warp.map((p) => [...p]) : [[0, 0], [0, 0], [0, 0], [0, 0]];
  const idx = { n: [0, 1], e: [1, 2], s: [3, 2], w: [0, 3], nw: [0], ne: [1], se: [2], sw: [3] }[h];
  const q0 = warpQuad({ ...L, warp: w0 }), lines = snapTargets(L);
  const cr = $(".stage > canvas").getBoundingClientRect(), { ox, oy } = st.view;
  const scr = (p) => [cr.left + ox + (L.cx + p[0] * ca - p[1] * sa) * k, cr.top + oy + (L.cy + p[0] * sa + p[1] * ca) * k];
  const near = (vals, targets, d0) => { let b = null; for (const v of vals) for (const t of targets) { const d = t - v; if (Math.abs(d) <= WARP_SNAP && (!b || Math.abs(d) < Math.abs(b.d))) b = { d, at: t }; } return b ? { d: b.d, at: b.at } : { d: 0, at: null }; };
  const x0 = e.clientX, y0 = e.clientY;
  let pushed = false;
  const move = (ev) => {
    let dxs = ev.clientX - x0, dys = ev.clientY - y0, g = null;
    if (st.snap && !ev.altKey) {
      const pts = idx.map((i) => { const s = scr(q0[i]); return [s[0] + dxs, s[1] + dys]; });
      const bx = near(pts.map((p) => p[0]), lines.xs), by = near(pts.map((p) => p[1]), lines.ys);
      dxs += bx.d; dys += by.d;
      g = { gx: bx.at != null ? [bx.at] : [], gy: by.at != null ? [by.at] : [] };
    }
    showSnapGuides($(".stage"), g && (g.gx.length || g.gy.length) ? g : null);
    const dx = dxs / k, dy = dys / k;
    const lx = dx * Math.cos(-a) - dy * Math.sin(-a), ly = dx * Math.sin(-a) + dy * Math.cos(-a);
    if (!pushed) { pushUndo(true); pushed = true; }
    const nw = w0.map((p) => [...p]);
    for (const i of idx) { nw[i][0] = r1(w0[i][0] + lx); nw[i][1] = r1(w0[i][1] + ly); }
    L.warp = nw;
    st.dirty = true;
    drawSoon([L]);
  };
  const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); showSnapGuides($(".stage"), null); if (pushed) { delete $('[data-c="lyinsp"]').dataset.for; refresh(); } };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
}
const WARP_SNAP = 8;
function startImageDrag(e) {
  if (isMulti()) { startMultiDrag(e); return; }
  const L = selObj();
  if (!L || st.busy || L.locked) return;
  if ((e.ctrlKey || e.metaKey || L.warp) && L.kind === "image" && ["e", "w", "n", "s", "nw", "ne", "se", "sw"].includes(e.target.dataset?.h)) { startWarpDrag(e, L, e.target.dataset.h); return; }
  const box = $('[data-c="ibox"]'), br = box.getBoundingClientRect();
  const k = st.view.k, L0 = { ...L };
  const box0 = objScreenBounds(L), lines = snapTargets(L);
  let pushed = false;
  bboxDrag(e, {
    cx: br.left + br.width / 2, cy: br.top + br.height / 2, w: box.offsetWidth, h: box.offsetHeight, rot: L.rot || 0, rotSnap: () => st.snap, handle: e.target.dataset?.h || "move",
    onMove: (res, ev) => {
      if (!pushed) { pushUndo(true); pushed = true; }
      res = snapRes(res, ev, box0, lines, L0.rot);
      if (res.dx != null) { L.cx = r1(L0.cx + res.dx / k); L.cy = r1(L0.cy + res.dy / k); }
      else if (res.rot != null) L.rot = res.rot;
      else if (res.k != null) {
        L.cx = r1(L0.cx + (res.dcx || 0) / k); L.cy = r1(L0.cy + (res.dcy || 0) / k);
        L.w = Math.max(1, L0.w * res.k); L.h = Math.max(1, L0.h * res.k);
        if (L.kind === "shape" && isLineShape(L.shape)) L.strokeW = r1(Math.max(0.5, (L0.strokeW || 1) * res.k));
      } else if (res.w != null) { L.cx = r1(L0.cx + (res.dcx || 0) / k); L.cy = r1(L0.cy + (res.dcy || 0) / k); L.w = Math.max(1, res.w / k); if (ev?.shiftKey) L.h = (L0.h * L.w) / L0.w; }
      else if (res.h != null) {
        L.cx = r1(L0.cx + (res.dcx || 0) / k); L.cy = r1(L0.cy + (res.dcy || 0) / k);
        L.h = Math.max(1, res.h / k); if (ev?.shiftKey) L.w = (L0.w * L.h) / L0.h;
        if (L.kind === "shape" && (L.shape === "line" || L.shape === "arrow")) L.strokeW = r1(Math.max(0.5, (L0.strokeW || 1) * (L.h / Math.max(1, L0.h))));
      }
      st.dirty = true;
      drawSoon([L]);
      syncLayerInsp();
    },
    onEnd: () => { showSnapGuides($(".stage"), null); refresh(); },
  });
}
const r1 = (v) => Math.round(v * 10) / 10;

const OUT_LS = "cca_generator.imgedit.out";
function loadOut() {
  try { const o = JSON.parse(localStorage.getItem(OUT_LS) || "{}"); if (o && typeof o === "object") Object.assign(st.out, { fmt: o.fmt, q: o.q, dpi: o.dpi, tximg: o.tximg === true, bg: o.bg, color: o.color }); } catch { }
  if (!["png", "jpeg", "webp", "pdf", "svg"].includes(st.out.fmt)) st.out.fmt = "png";
  if (!["transparent", "white", "black", "color"].includes(st.out.bg)) st.out.bg = "transparent";
  st.out.q = clamp(Number(st.out.q) || 92, 1, 100);
  st.out.dpi = [96, 150, 300, 600].includes(Number(st.out.dpi)) ? Number(st.out.dpi) : 300;
  if (!/^#[0-9a-f]{6}$/i.test(st.out.color || "")) st.out.color = "#ffffff";
}
function saveOut() {
  try { localStorage.setItem(OUT_LS, JSON.stringify({ fmt: st.out.fmt, q: st.out.q, dpi: st.out.dpi, tximg: st.out.tximg, bg: st.out.bg, color: st.out.color })); } catch { }
}
const defaultOutName = () => `${stem(st.source || st.name || "image")}_edit`;
function outName() {
  const n = String(st.out.name || "").trim().replace(/\.(png|jpe?g|webp|pdf)$/i, "").replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").trim();
  return n || defaultOutName();
}
const outExt = () => (st.out.fmt === "jpeg" ? "jpg" : st.out.fmt);
function refreshOut() {
  const box = $('[data-c="outsec"]');
  if (!box) return;
  for (const el of box.querySelectorAll("[data-o]")) { if (el.type === "checkbox") el.checked = !!st.out[el.dataset.o]; else if (el !== document.activeElement) el.value = st.out[el.dataset.o] ?? ""; }
  $('[data-o="name"]').placeholder = defaultOutName();
  $('[data-orow="tximg"]').hidden = st.out.fmt !== "pdf";
  $('[data-orow="dpi"]').hidden = st.out.fmt !== "pdf";
  $('[data-orow="q"]').hidden = st.out.fmt === "png";
  $('[data-orow="color"]').hidden = st.out.bg !== "color";
  const notes = [];
  if (st.out.fmt === "jpeg" && st.out.bg === "transparent") notes.push(T("JPEG は透明にできないので、透明な所は白になります。"));
  if (st.out.fmt === "svg") notes.push(T("SVG: 図形(四角・丸・三角・パス)はベクターのまま保存し、画像・文字・線などは画像として中に入れます。保存した SVG は入力画像には使えません。"));
  if (st.out.fmt === "pdf") notes.push(T("PDF: 1 ページに入れます。解像度を上げると、文字と図形をその細かさで描くので、拡大や印刷でもギザギザになりません(紙の大きさは同じ)。写真などの画像は、元の画素より細かくはなりません。画質 100 で劣化なし、それより下は JPEG で小さく。"));
  if (st.out.fmt === "pdf" && !st.out.tximg) notes.push(T("文字を文字のまま入れます。フォントは PDF の中に入れるので、開く側の端末にフォントがなくても崩れません。ぼかした影・縁の間隔・合成・切り抜きを使っている文字、フォントを入れられない文字は、画像にします。"));
  notes.push(T("保存先: 生成パネルの「画像の保存先」のフォルダ。ファイル名: {0}.{1}(同じ名前があれば _1、_2 …)", outName(), outExt()));
  $('[data-c="outnote"]').textContent = notes.join(" ");
}
function onOutInput(e) {
  const k = e.target.dataset.o;
  if (!k) return;
  const v = e.target.value;
  if (k === "q") { const n = Number(v); if (v === "" || Number.isNaN(n)) return; st.out.q = clamp(Math.round(n), 1, 100); }
  else st.out[k] = k === "dpi" ? Number(v) : k === "tximg" ? e.target.checked : v;
  if (k !== "name") saveOut();
  refreshOut();
  draw();
}
// ---------------------------------------------------------------- save as SVG: shapes stay vector, the other layers become embedded pictures
const fx = (v) => +(+v || 0).toFixed(3);
const xmlEsc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// a stand-in for a canvas context that writes the path as SVG path data
function svgRecorder() {
  let d = [];
  const p = (...v) => v.map(fx).join(" ");
  const arc = (cx, cy, rx, ry, a0, a1) => {
    const full = Math.abs(a1 - a0) >= Math.PI * 2 - 1e-6;
    const pt = (a) => [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
    if (full) { const [x0, y0] = pt(a0), [xm, ym] = pt(a0 + Math.PI); d.push(`M${p(x0, y0)}A${p(rx, ry)} 0 1 1 ${p(xm, ym)}A${p(rx, ry)} 0 1 1 ${p(x0, y0)}`); return; }
    const [x0, y0] = pt(a0), [x1, y1] = pt(a1);
    d.push(`${d.length ? "L" : "M"}${p(x0, y0)}A${p(rx, ry)} 0 ${Math.abs(a1 - a0) > Math.PI ? 1 : 0} ${a1 > a0 ? 1 : 0} ${p(x1, y1)}`);
  };
  return {
    beginPath() { d = []; }, closePath() { d.push("Z"); },
    moveTo(x, y) { d.push(`M${p(x, y)}`); }, lineTo(x, y) { d.push(`L${p(x, y)}`); },
    bezierCurveTo(a, b, c, e, x, y) { d.push(`C${p(a, b, c, e, x, y)}`); },
    quadraticCurveTo(a, b, x, y) { d.push(`Q${p(a, b, x, y)}`); },
    rect(x, y, w, h) { d.push(`M${p(x, y)}H${fx(x + w)}V${fx(y + h)}H${fx(x)}Z`); },
    roundRect(x, y, w, h, r) {
      r = Math.min(+r || 0, w / 2, h / 2);
      d.push(`M${p(x + r, y)}H${fx(x + w - r)}A${p(r, r)} 0 0 1 ${p(x + w, y + r)}V${fx(y + h - r)}A${p(r, r)} 0 0 1 ${p(x + w - r, y + h)}H${fx(x + r)}A${p(r, r)} 0 0 1 ${p(x, y + h - r)}V${fx(y + r)}A${p(r, r)} 0 0 1 ${p(x + r, y)}Z`);
    },
    ellipse(cx, cy, rx, ry, rot, a0, a1) { arc(cx, cy, rx, ry, a0, a1); },
    arc(cx, cy, r, a0, a1) { arc(cx, cy, r, r, a0, a1); },
    d: () => d.join(""),
  };
}
const SVG_VEC_SHAPES = ["rect", "rrect", "ellipse", "tri", "path"];
function svgGradDef(l, id, fa) {
  const gr = l.grad, w = l.w, h = l.h;
  const stops = gr.stops.map((q) => ({ ...q, p: clamp(gr.reverse ? 1 - q.p : q.p, 0, 1) })).sort((a, b) => a.p - b.p)
    .map((q) => `<stop offset="${fx(q.p)}" stop-color="${xmlEsc(q.c)}" stop-opacity="${fx(clamp(q.a ?? 1, 0, 1) * fa)}"/>`).join("");
  if (gr.svg) {
    const c = gr.svg.c, tf = `translate(${fx(-w / 2)} ${fx(-h / 2)}) scale(${fx(w)} ${fx(h)}) matrix(${gr.svg.m.map((v) => +(+v).toPrecision(8)).join(" ")})`;
    return gr.type === "radial"
      ? `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" gradientTransform="${tf}" fx="${c[0]}" fy="${c[1]}" cx="${c[2]}" cy="${c[3]}" r="${c[4]}">${stops}</radialGradient>`
      : `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" gradientTransform="${tf}" x1="${c[0]}" y1="${c[1]}" x2="${c[2]}" y2="${c[3]}">${stops}</linearGradient>`;
  }
  const s = clamp(+gr.scale || 100, 1, 1000) / 100, t = ((+gr.angle || 0) * Math.PI) / 180;
  const tf = `translate(${fx(((+gr.x || 0) / 100) * w)} ${fx(((+gr.y || 0) / 100) * h)}) rotate(${fx(+gr.angle || 0)})`;
  if (gr.type === "radial") {
    return `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" gradientTransform="${tf} scale(1 ${fx(clamp(+gr.aspect || 100, 1, 1000) / 100)})" cx="0" cy="0" r="${fx(Math.max(1e-3, (Math.hypot(w, h) / 2) * s))}">${stops}</radialGradient>`;
  }
  const half = Math.max(1e-3, ((Math.abs(w * Math.cos(t)) + Math.abs(h * Math.sin(t))) / 2) * s);
  return `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" gradientTransform="${tf}" x1="${fx(-half)}" y1="0" x2="${fx(half)}" y2="0">${stops}</linearGradient>`;
}
function shapeSvg(l, defs) {
  const rec = svgRecorder();
  if (l.shape === "path") {
    tracePts(rec, shapePathPts(l), !!l.closed, !!l.smooth);
    for (const sp of l.subs || []) tracePts(rec, shapePathPts(l, sp.pts), !!sp.closed, false, false);
  } else shapePath(rec, l);
  const d = rec.d();
  if (!d) return "";
  const fa = clamp(l.fillA ?? 1, 0, 1), filled = l.shape !== "path" || l.closed;
  let fill = ' fill="none"';
  if (filled && fa > 0) {
    if (l.grad?.on && (l.grad.stops || []).length) { const id = `cg${defs.length}`; defs.push(svgGradDef(l, id, fa)); fill = ` fill="url(#${id})"`; }
    else fill = ` fill="${xmlEsc(l.fill || "#4f8bff")}"${fa < 1 ? ` fill-opacity="${fx(fa)}"` : ""}`;
  }
  const sw = Math.max(0, Number(l.strokeW) || 0), sa = clamp(l.strokeA ?? 1, 0, 1);
  const stroke = sw > 0 ? ` stroke="${xmlEsc(l.stroke || "#ffffff")}" stroke-width="${fx(sw)}" stroke-linejoin="round" stroke-linecap="round"${sa < 1 ? ` stroke-opacity="${fx(sa)}"` : ""}` : "";
  const op = clamp(l.opacity ?? 1, 0, 1);
  return `<path transform="translate(${fx(l.cx)} ${fx(l.cy)}) rotate(${fx(l.rot || 0)})" d="${d}"${fill}${l.rule === "evenodd" ? ' fill-rule="evenodd"' : ""}${stroke}${op < 1 ? ` opacity="${fx(op)}"` : ""}/>`;
}
// a shape is written as a vector when nothing in it needs the canvas (blend modes, clipping, a ring away from the edge)
const svgVectorOk = (l, i) => l.kind === "shape" && SVG_VEC_SHAPES.includes(l.shape) && !blendOf(l) && !clipOf(l) && !clipGroup(i).length && !(Number(l.strokeGap) > 0);
function exportSvg() {
  const W = st.W, H = st.H, defs = [], body = [], bgc = outBg();
  if (bgc) body.push(`<rect width="${W}" height="${H}" fill="${xmlEsc(bgc)}"/>`);
  let bucket = [];
  const flush = () => {
    if (!bucket.some((l) => !l.hidden)) { bucket = []; return; }
    const c = canvasOf(W, H), g = c.getContext("2d"), keep = st.layers;
    st.layers = bucket;  // the layers between shapes are drawn together (clipping inside them still works)
    try { drawLayers(g, 1, 0, 0, false); } finally { st.layers = keep; }
    body.push(`<image width="${W}" height="${H}" href="${c.toDataURL("image/png")}"/>`);
    bucket = [];
  };
  st.layers.forEach((l, i) => {
    if (svgVectorOk(l, i)) { flush(); if (!l.hidden) body.push(shapeSvg(l, defs)); }
    else bucket.push(l);
  });
  flush();
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`
    + (defs.length ? `<defs>${defs.join("")}</defs>` : "") + body.join("\n") + "</svg>\n";
}
// PDF に入れる絵(s: 96 dpi の何倍で描くか。x0, y0, w, h: その細かさでの範囲)。文字と図形は、その細かさで描き直す。
// 実際に描くのは PDF を作るとき。ブラウザが 1 枚で作れない大きさ(split)は、分けて描く
function pdfArea(s, x0, y0, w, h, list, back = "") {
  const draw = (g, dx, dy) => {
    if (back) { g.fillStyle = back; g.fillRect(0, 0, g.canvas.width, g.canvas.height); }
    const Ls = st.layers;
    st.layers = list;
    try { drawLayers(g, s, -x0 - dx, -y0 - dy, false); } finally { st.layers = Ls; }
  };
  return { x: x0 / s, y: y0 / s, w: w / s, h: h / s, W: w, H: h, split: !canvasFits(w, h), draw };
}
function canvasFits(w, h) {
  if (Math.max(w, h) > 16384 || w * h > 200e6) return false;
  const t = canvasOf(w, h), g = t.getContext("2d");
  let ok = false;
  try { g?.fillRect(w - 1, h - 1, 1, 1); ok = g?.getImageData(w - 1, h - 1, 1, 1).data[3] === 255; } catch { ok = false; }
  t.width = t.height = 0;
  return ok;
}
const pdfWhole = (s) => pdfArea(s, 0, 0, Math.max(1, Math.round(st.W * s)), Math.max(1, Math.round(st.H * s)), st.layers, outBg());
// 分けて描いている間の進み具合。表示は、書き出しが終わった所で消す
const pdfStep = (n, all) => busy(T("PDF を作っています… {0}%", Math.floor((n / all) * 100)));
// ---- 文字を文字のまま入れる PDF
// i 番目の文字を、見た目を変えずに文字のまま入れられるか
function pdfTextOk(t, i) {
  const L = layoutOf(t);
  return !blendOf(t) && !(clipOf(t) && clipBaseIndex(i) >= 0) && !clipGroup(i).length && !(L.sb > 0.3) && !L.gap && !L.front && !(L.fa < 0.999) && plainText(t.text);
}
function pdfText(t, font) {
  const L = layoutOf(t), px = Math.max(4, (t.size || 0.08) * st.H), runs = [];
  measureG.font = L.font;
  for (const it of textItems(measureG, t, L)) {
    const f = it.tf;
    if (f) {
      const a = ((f.rot || 0) * Math.PI) / 180, dx = it.x - it.cx, dy = it.y - it.cy;
      runs.push({ c: it.s, a, x: it.cx + (f.dx || 0) + dx * Math.cos(a) - dy * Math.sin(a), y: it.cy + (f.dy || 0) + dx * Math.sin(a) + dy * Math.cos(a) });
      continue;
    }
    let pre = "";
    for (const c of it.s) { runs.push({ c, x: it.x + measureG.measureText(pre).width, y: it.y }); pre += c; }
  }
  const sa = clamp(t.strokeAlpha ?? 1, 0, 1), moved = Math.abs(L.sdx) > 0.5 || Math.abs(L.sdy) > 0.5, bw = L.tw + 2 * L.padx, bh = L.th + 2 * L.pady, ex = L.w / 2 + px, ey = L.h / 2 + px;
  return { font, px, runs, x: t.x * st.W, y: t.y * st.H, rot: ((t.rot || 0) * Math.PI) / 180, opacity: clamp(t.opacity ?? 1, 0, 1), color: t.color || "#ffffff", stroke: t.stroke || "#000000",
    sw: L.sw, sa, sdx: L.sdx, sdy: L.sdy, group: (L.sw > 0 || moved) && (moved || sa < 0.999), ext: [-ex, -ey, ex, ey],
    box: L.ba > 0 ? { a: clamp(L.ba, 0, 1), color: t.bg || "#000000", x: -L.tw / 2 - L.padx + L.bgx, y: -L.th / 2 - L.pady + L.bgy, w: bw, h: bh, r: (clamp(Number(t.bgRadius || 0), 0, 1) * Math.min(bw, bh)) / 2 } : null };
}
// 絵にするレイヤーが写る範囲(はみ出す縁・影の分を広めに取る)
function pdfPicBox(list) {
  let x0 = st.W, y0 = st.H, x1 = 0, y1 = 0;
  for (const l of list) {
    if (l.hidden) continue;
    const b = layerBounds(l), sd = olOf(l) ? outlineSides(l.ol) : null;
    const m = 2 + (sd ? Math.max(sd.t, sd.b, sd.l, sd.r) + 3 * (Number(l.ol.blur) || 0) : 0) + (l.kind === "shape" ? (Number(l.strokeW) || 0) * 3 + (Number(l.strokeGap) || 0) + 12 : 0) + (l.kind === "text" ? (l.size || 0.08) * st.H : 0);
    x0 = Math.min(x0, b.x0 - m); y0 = Math.min(y0, b.y0 - m); x1 = Math.max(x1, b.x1 + m); y1 = Math.max(y1, b.y1 + m);
  }
  return [Math.max(0, x0), Math.max(0, y0), Math.min(st.W, x1), Math.min(st.H, y1)];
}
async function exportTextPdf(dpi, quality) {
  await fontApi.load();
  const Ls = st.layers, bgc = outBg();
  // 合成を使うレイヤーは、下の絵と重ねてから入れないと色が変わるので、それより下の文字は絵にする
  let low = -1;
  Ls.forEach((l, i) => { if (!l.hidden && !l.guide && blendOf(l)) low = i; });
  const use = new Map(), byKey = new Map();
  for (let i = low + 1; i < Ls.length; i++) {
    const t = Ls[i];
    if (t.kind !== "text" || t.hidden || t.guide || !String(t.text ?? "").trim() || !pdfTextOk(t, i)) continue;
    const e = fontApi.entry(t.font);
    use.set(t, e);
    if (e) byKey.set(e, (byKey.get(e) || "") + t.text.replace(/\n/g, ""));
  }
  const fonts = new Map();
  for (const [e, s] of byKey) fonts.set(e, await pdfFont(e, s));
  let drawn = 0;
  for (const [t, e] of use) {
    const f = e && fonts.get(e);
    if (f && [...t.text].every((c) => !c.trim() || f.cids[c])) continue;
    use.delete(t); drawn++;
  }
  const s = dpi / 96, parts = [];
  let bucket = [], back = bgc && low >= 0 ? bgc : "";
  const flush = () => {
    const list = bucket; bucket = [];
    if (!back && !list.some((l) => !l.hidden && !l.guide)) return;
    const [bx0, by0, bx1, by1] = back ? [0, 0, st.W, st.H] : pdfPicBox(list);
    const x0 = Math.floor(bx0 * s), y0 = Math.floor(by0 * s), w = Math.min(Math.round(st.W * s), Math.ceil(bx1 * s)) - x0, h = Math.min(Math.round(st.H * s), Math.ceil(by1 * s)) - y0;
    if (w < 1 || h < 1) return;
    parts.push(pdfArea(s, x0, y0, w, h, list, back));  // 文字と文字の間のレイヤーは、まとめて 1 枚の絵にする
    back = "";
  };
  for (const l of Ls) {
    if (!use.has(l)) { bucket.push(l); continue; }
    flush();
    parts.push({ text: pdfText(l, fonts.get(use.get(l))) });
  }
  flush();
  const blob = await buildPdf({ W: st.W, H: st.H, bg: low >= 0 ? "" : bgc, parts, quality, step: pdfStep });
  if (drawn) ctx.notify(T("フォントを PDF に入れられない文字が {0} 個あったので、画像にしました", drawn), "info");
  return blob;
}
async function exportBlob(fmt = st.out.fmt) {
  if (fmt === "svg") return { blob: new Blob([exportSvg()], { type: "image/svg+xml" }), ext: "svg", name: outName() };
  if (fmt === "pdf" && !st.out.tximg) return { blob: await exportTextPdf(st.out.dpi, clamp(st.out.q, 1, 100)), ext: "pdf", name: outName() };
  if (fmt === "pdf") return { blob: await buildPdf({ W: st.W, H: st.H, parts: [pdfWhole(st.out.dpi / 96)], quality: clamp(st.out.q, 1, 100), step: pdfStep }), ext: "pdf", name: outName() };
  const c = renderComposite();
  const type = fmt === "jpeg" ? "image/jpeg" : fmt === "webp" ? "image/webp" : "image/png";
  const blob = await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error(T("画像を作れませんでした")))), type, type === "image/png" ? undefined : clamp(st.out.q, 1, 100) / 100));
  return { blob, ext: fmt === "jpeg" ? "jpg" : fmt, name: outName() };
}

function setCanvasRect(x0, y0, W2, H2) {
  W2 = Math.max(1, Math.round(W2)); H2 = Math.max(1, Math.round(H2));
  const W = st.W, H = st.H;
  for (const l of st.layers) {
    if (l.kind !== "text") { l.cx -= x0; l.cy -= y0; continue; }
    l.x = r3((l.x * W - x0) / W2); l.y = r3((l.y * H - y0) / H2);
    l.size = r3(clamp((l.size || 0.08) * (H / H2), 0.001, 10));
    if (Number(l.wrap) > 0) l.wrap = r3((l.wrap * W) / W2);
  }
  st.W = W2; st.H = H2;
}
function resizeCanvas(W2, H2) {
  W2 = Math.max(1, Math.round(W2)); H2 = Math.max(1, Math.round(H2));
  if (!st.layers.length || (W2 === st.W && H2 === st.H)) return;
  endBg();
  pushUndo(true);
  const sx = W2 / st.W, sy = H2 / st.H;
  for (const l of st.layers) {
    if (l.kind === "text") continue;
    l.cx *= sx; l.cy *= sy; l.w *= sx; l.h *= sy;
    if (l.kind === "shape" && l.strokeW) l.strokeW = r1(l.strokeW * Math.sqrt(sx * sy));
  }
  st.W = W2; st.H = H2;
  st.dirty = true;
  st.view.px = 0; st.view.py = 0;
  refresh();
  ctx.notify(T("キャンバスを {0} × {1} にしました(元に戻せます)", W2, H2), "info");
}
function contentBox() {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  for (const l of st.layers) {
    if (l.hidden) continue;
    let cx, cy, w, h, rot;
    if (l.kind !== "text") ({ cx, cy, w, h } = l), (rot = l.rot || 0);
    else { const L = layoutOf(l); cx = l.x * st.W; cy = l.y * st.H; w = L.w; h = L.h; rot = l.rot || 0; }
    const a = (rot * Math.PI) / 180, c = Math.cos(a), s2 = Math.sin(a);
    for (const [dx, dy] of [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]) add(cx + dx * c - dy * s2, cy + dx * s2 + dy * c);
  }
  return x0 === Infinity ? null : { x: Math.floor(x0), y: Math.floor(y0), w: Math.ceil(x1) - Math.floor(x0), h: Math.ceil(y1) - Math.floor(y0) };
}
function refreshCanvasUi() {
  const sec = $('[data-c="cvsec"]');
  if (!sec) return;
  $('[data-c="cvinfo"]').textContent = st.layers.length ? T("今の大きさ: {0} × {1} px", st.W, st.H) : "";
  for (const k of ["w", "h"]) { const el = $(`[data-cv="${k}"]`); if (el !== document.activeElement) el.value = k === "w" ? st.W || "" : st.H || ""; }
  for (const el of sec.querySelectorAll("button, input:not([data-fh]), select")) el.disabled = !st.layers.length || st.busy;
  $('[data-c="cropbar"]').hidden = !st.crop;
  $('[data-ca="crop"]').classList.toggle("on", !!st.crop);
  if (st.crop) for (const k of ["x", "y", "w", "h"]) { const el = $(`[data-cr="${k}"]`); if (el !== document.activeElement) el.value = Math.round(st.crop[k]); }
}
function cropRatio() {
  const v = $('[data-cv="ratio"]')?.value || "free";
  if (v === "free") return 0;
  if (v === "orig") return st.W / st.H;
  const [a, b] = v.split(":").map(Number);
  return a / b;
}
function fitCropRatio(c) {
  const r = cropRatio();
  if (!r) return c;
  const cx = c.x + c.w / 2, cy = c.y + c.h / 2;
  let w = c.w, h = c.h;
  if (w / h > r) w = h * r; else h = w / r;
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}
function startCrop() {
  if (st.lcrop) endLayerCrop(true);
  if (!st.layers.length || st.busy) return;
  endBg();
  st.crop = fitCropRatio({ x: 0, y: 0, w: st.W, h: st.H });
  refresh();
}
function endCrop(apply) {
  const c = st.crop;
  st.crop = null;
  if (apply && c) {
    const x = Math.round(c.x), y = Math.round(c.y), w = Math.max(1, Math.round(c.w)), h = Math.max(1, Math.round(c.h));
    if (x !== 0 || y !== 0 || w !== st.W || h !== st.H) {
      // レイヤーはまとめずに、キャンバスの範囲だけを変える(はみ出した所も消さずに残す)
      endBg();
      pushUndo(true);
      setCanvasRect(x, y, w, h);
      st.saved = null; st.dirty = true;
      st.view.z = 1; st.view.px = 0; st.view.py = 0;
      ctx.notify(T("キャンバスの大きさを {0} × {1} にしました。レイヤーは切らずに残しています(元に戻せます)", w, h), "info");
    }
  }
  refresh();
}
function placeCropBox() {
  const box = $('[data-c="cbox"]');
  const c = st.crop;
  if (!c || !st.layers.length) { box.style.display = "none"; return; }
  const { k, ox, oy } = st.view;
  if (!box.firstChild) box.innerHTML = `${bboxHtml("all")}<span class="cdim"></span>`;
  Object.assign(box.style, { display: "block", left: `${ox + c.x * k}px`, top: `${oy + c.y * k}px`, width: `${c.w * k}px`, height: `${c.h * k}px` });
  box.querySelector(".cdim").textContent = `${Math.round(c.w)} × ${Math.round(c.h)}`;
}
function startCropDrag(e) {
  const c0 = { ...st.crop }, h = e.target.dataset?.h || "move", k = st.view.k;
  e.preventDefault();
  e.stopPropagation();
  const x0 = e.clientX, y0 = e.clientY;
  const move = (ev) => {
    const dx = (ev.clientX - x0) / k, dy = (ev.clientY - y0) / k;
    let { x, y, w, h: hh } = c0;
    if (h === "move") { x += dx; y += dy; }
    else {
      if (h.includes("w")) { x += dx; w -= dx; }
      if (h.includes("e")) w += dx;
      if (h.includes("n")) { y += dy; hh -= dy; }
      if (h.includes("s")) hh += dy;
      if (w < 1) { if (h.includes("w")) x += w - 1; w = 1; }
      if (hh < 1) { if (h.includes("n")) y += hh - 1; hh = 1; }
      const r = cropRatio() || (ev.shiftKey ? c0.w / c0.h : 0);
      if (r) {
        if (h === "n" || h === "s") { const nw = hh * r; x += (w - nw) / 2; w = nw; }
        else if (h === "e" || h === "w") { const nh = w / r; y += (hh - nh) / 2; hh = nh; }
        else {
          if (w / hh > r) { const nw = hh * r; if (h.includes("w")) x += w - nw; w = nw; }
          else { const nh = w / r; if (h.includes("n")) y += hh - nh; hh = nh; }
        }
      }
    }
    // snap to the canvas edges / middle and to the layers' edges / middles (Alt: no snapping, like moving layers)
    const ratioOn = h !== "move" && !!(cropRatio() || ev.shiftKey);
    if (st.snap && !ev.altKey && !ratioOn) {
      const T0 = 8 / k, xs = [0, st.W, st.W / 2], ys = [0, st.H, st.H / 2];
      for (const l of st.layers) if (!l.hidden && l.w && l.h) { xs.push(l.cx - l.w / 2, l.cx + l.w / 2, l.cx); ys.push(l.cy - l.h / 2, l.cy + l.h / 2, l.cy); }
      const near = (v, arr) => { let b = null; for (const a of arr) if (Math.abs(a - v) <= T0 && (b == null || Math.abs(a - v) < Math.abs(b - v))) b = a; return b; };
      const shift = (vals, arr) => { let best = null; for (const v of vals) { const s = near(v, arr); if (s != null && (best == null || Math.abs(s - v) < Math.abs(best))) best = s - v; } return best || 0; };
      if (h === "move") { x += shift([x, x + w, x + w / 2], xs); y += shift([y, y + hh, y + hh / 2], ys); }
      else {
        if (h.includes("w")) { const s = near(x, xs); if (s != null && s < x + w - 1) { w += x - s; x = s; } }
        if (h.includes("e")) { const s = near(x + w, xs); if (s != null && s > x + 1) w = s - x; }
        if (h.includes("n")) { const s = near(y, ys); if (s != null && s < y + hh - 1) { hh += y - s; y = s; } }
        if (h.includes("s")) { const s = near(y + hh, ys); if (s != null && s > y + 1) hh = s - y; }
      }
    }
    st.crop = { x, y, w, h: hh };
    placeCropBox();
    refreshCanvasUi();
  };
  const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
}
function onCanvasUi(e) {
  const el = e.target;
  if (el.dataset.cv === "w" || el.dataset.cv === "h") {
    if (!$('[data-cv="keep"]').checked || !st.W) return;
    const n = Number(el.value);
    if (!(n > 0)) return;
    const other = el.dataset.cv === "w" ? $('[data-cv="h"]') : $('[data-cv="w"]');
    other.value = Math.max(1, Math.round(el.dataset.cv === "w" ? (n * st.H) / st.W : (n * st.W) / st.H));
    $('[data-cv="pct"]').value = r1(((el.dataset.cv === "w" ? n / st.W : n / st.H) * 100));
  } else if (el.dataset.cv === "pct") {
    const n = Number(el.value);
    if (!(n > 0)) return;
    $('[data-cv="w"]').value = Math.max(1, Math.round((st.W * n) / 100));
    $('[data-cv="h"]').value = Math.max(1, Math.round((st.H * n) / 100));
  } else if (el.dataset.cv === "ratio" && st.crop) { st.crop = fitCropRatio(st.crop); refresh(); }
  else if (el.dataset.cr && st.crop) {
    const n = Number(el.value);
    if (el.value === "" || Number.isNaN(n)) return;
    const c = { ...st.crop, [el.dataset.cr]: el.dataset.cr === "w" || el.dataset.cr === "h" ? Math.max(1, n) : n };
    const r = cropRatio();
    if (r && el.dataset.cr === "w") c.h = c.w / r;
    if (r && el.dataset.cr === "h") c.w = c.h * r;
    st.crop = c;
    placeCropBox();
    refreshCanvasUi();
  }
}
function canvasAction(a) {
  if (a === "resize") resizeCanvas(Number($('[data-cv="w"]').value), Number($('[data-cv="h"]').value));
  else if (a === "crop") { if (st.crop) endCrop(false); else startCrop(); }
  else if (a === "cropok") endCrop(true);
  else if (a === "cropno") endCrop(false);
  else if (a === "fitall") {
    const b = contentBox();
    if (!b) return;
    pushUndo(true);
    setCanvasRect(b.x, b.y, b.w, b.h);
    st.dirty = true;
    st.view.px = 0; st.view.py = 0;
    refresh();
    ctx.notify(T("キャンバスを {0} × {1} にしました(元に戻せます)", st.W, st.H), "info");
  }
}

const measureG = document.createElement("canvas").getContext("2d");
let tuid = 1;
function textFont(t, px) {
  const c = fontApi.css(t.font || fontApi.defaultKey?.() || "");
  return `${c.fontStyle || "normal"} ${c.fontWeight || 700} ${px}px ${c.fontFamily || '"Hiragino Sans","Yu Gothic UI",Meiryo,"Noto Sans CJK JP",sans-serif'}`;
}
function layoutOf(t) {
  const W = st.W, H = st.H, px = Math.max(4, (t.size || 0.08) * H);
  const font = textFont(t, px);
  const L = textLayout(measureG, t, px, font, (Number(t.wrap) || 0) * W);
  L.font = font;
  return L;
}
const selText = () => st.texts.find((t) => t.id === st.tsel) || null;
function newText(x = 0.5, y = 0.5) {
  const last = st.texts.at(-1);
  const style = last ? Object.fromEntries(STYLE_KEYS.filter((k) => last[k] != null).map((k) => [k, last[k]])) : {};
  return { id: tuid++, kind: "text", text: T("テキスト"), size: 0.08, color: "#ffffff", stroke: "#000000", strokeWidth: 0.08, bg: "#000000", bgAlpha: 0, rot: 0, opacity: 1, wrap: 0, align: "left", ...style, x, y };
}
// 文字を打つ(fn)前と後で、左上(中央寄せは中央、右寄せは右)の場所を変えない
function keepTextEdge(t, fn) {
  const a = layoutOf(t), r = fn(), b = layoutOf(t), [dx, dy] = holdShift(t, a.w, a.h, b.w, b.h);
  if (dx) t.x = r6(t.x + dx / st.W);
  if (dy) t.y = r6(t.y + dy / st.H);
  noteBox(t, b);
  return r;
}
// フォントのファイルは、打った後から届いて文字の幅が変わることがある。そのときも同じ端を動かさない
const EDGE_KEYS = new Set(["text", "wrap"]);
const textBoxes = new WeakMap();
const boxSig = (t) => [t.x, t.y, t.size, t.font, t.text, t.wrap, st.W, st.H].join("|");
const noteBox = (t, L) => textBoxes.set(t, { w: L.w, h: L.h, sig: boxSig(t) });
function holdBoxes() {
  for (const t of st.texts) {
    const a = textBoxes.get(t);
    if (!a || a.sig !== boxSig(t)) continue;
    const b = layoutOf(t), [dx, dy] = holdShift(t, a.w, a.h, b.w, b.h);
    if (dx) t.x = r6(t.x + dx / st.W);
    if (dy) t.y = r6(t.y + dy / st.H);
    noteBox(t, b);
  }
}
function fitTextToCanvas(t) {
  const lim = 0.9, minSize = 0.012;
  t.wrap = 0;
  let L = layoutOf(t);
  const wide = L.w > st.W * lim, fit = () => { if (wide) { t.wrap = 0; const q = layoutOf(t); t.wrap = r6(Math.max(0.05, lim - (q.w - Math.max(...q.widths)) / st.W)); } return layoutOf(t); };
  L = fit();
  for (let i = 0; i < 40 && (L.h > st.H * lim || L.w > st.W * lim * 1.001) && t.size > minSize; i++) {
    t.size = r3(Math.max(minSize, t.size * 0.9));
    L = fit();
  }
}
function pasteTextLayer(text) {
  if (!st.layers.length || st.busy) return false;
  endBg();
  pushUndo(true);
  const t = newText(0.5, 0.5);
  t.text = text.slice(0, 2000);
  fitTextToCanvas(t);
  st.layers.push(t);
  st.tsel = t.id; st.isel = null; st.msel = [];
  st.tool = "select";
  st.dirty = true;
  refresh();
  return true;
}
function addText(x, y) {
  if (!st.layers.length) return;
  endBg();
  pushUndo(true);
  const t = newText(x, y);
  st.layers.push(t);
  st.tsel = t.id; st.isel = null; st.msel = [];
  st.tool = "select";
  st.dirty = true;
  refresh();
  setTimeout(() => { const ta = $('[data-c="txinsp"] [data-k="text"]'); ta?.focus(); ta?.select(); }, 0);
}
// 文字を画素にして、すぐ下の画像のレイヤーに入れる。見た目が変わる重なり(間に別の物がある・合成やクリップが絡む)のときは、その場で画像のレイヤーにする
function textBase(t) {
  const i = st.layers.indexOf(t);
  if (clipOf(t)) return null;
  const size = layoutOf(t), box = rotatedBounds(t.x * st.W, t.y * st.H, size.w, size.h, t.rot || 0);
  for (let j = i - 1; j >= 0; j--) {
    const l = st.layers[j];
    if (l.hidden || l.guide) continue;
    if (l.kind === "image" && !clipOf(l)) {
      if (l.locked || blendOf(l) || clipGroup(j).length) return null;
      return l;
    }
    const b = unionBox([l]);
    if (b && b.x0 < box.x1 && b.x1 > box.x0 && b.y0 < box.y1 && b.y1 > box.y0) return null;
  }
  return null;
}
// 透明でない所の範囲(無ければ null)
function inkBox(c) {
  const { width: w, height: h } = c, d = c.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0, p = y * w * 4 + 3; x < w; x++, p += 4) if (d[p]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y; }
  return x1 < 0 ? null : { x0, y0, x1: x1 + 1, y1: y1 + 1 };
}
// 中心(cx, cy)・傾き rot の座標で、文字の画素と場所を作る。rx, ry: 1 あたりの画素数
function textRaster(t, cx, cy, rot, rx, ry, ox = 0, oy = 0) {
  const L = layoutOf(t), a = (-rot * Math.PI) / 180, px = Math.max(4, (t.size || 0.08) * st.H);
  const dx = t.x * st.W - cx, dy = t.y * st.H - cy, lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a);
  const b = rotatedBounds(lx, ly, L.w + px, L.h + px, (t.rot || 0) - rot);
  const x0 = Math.floor(b.x0 * rx - ox) + ox, y0 = Math.floor(b.y0 * ry - oy) + oy, c = canvasOf(Math.max(1, Math.ceil(b.x1 * rx) - x0), Math.max(1, Math.ceil(b.y1 * ry) - y0));
  const g = c.getContext("2d", { willReadFrequently: true });
  g.translate(-x0, -y0);
  g.scale(rx, ry);
  g.translate(lx, ly);
  g.rotate((((t.rot || 0) - rot) * Math.PI) / 180);
  g.globalAlpha = clamp(t.opacity ?? 1, 0, 1);
  drawTextAt(g, t, L, L.font);
  const k = inkBox(c);
  return k ? { cv: c, x: x0, y: y0, x0: x0 + k.x0, y0: y0 + k.y0, x1: x0 + k.x1, y1: y0 + k.y1 } : null;
}
const turnBy = (x, y, rot) => { const a = (rot * Math.PI) / 180; return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]; };
function textToLayer(t) {
  const r = textRaster(t, 0, 0, 0, 1, 1), i = st.layers.indexOf(t);
  if (!r) { st.layers.splice(i, 1); return null; }
  const w = r.x1 - r.x0, h = r.y1 - r.y0, cv = canvasOf(w, h);
  cv.getContext("2d").drawImage(r.cv, r.x - r.x0, r.y - r.y0);
  const N = imageLayer(cv, String(t.text ?? "").split("\n")[0].slice(0, 20) || T("文字"), r.x0 + w / 2, r.y0 + h / 2, w, h);
  for (const k of ["blend", "clip", "clipHide", "gid"]) if (t[k] != null) N[k] = t[k];
  st.layers.splice(i, 1, N);
  return N;
}
function textIntoImage(t, A) {
  const c = cropOf(A), olr = A.warp ? null : layerOutline(A), q = A.warp ? warpQuad(A) : null;
  const sx = A.w / c.w, sy = A.h / c.h, up = Math.max(1, sx, sy), room = 8192 / Math.max(c.w, c.h);
  const m = Math.max(1, Math.min(up, room)), rx = m / sx, ry = m / sy;
  // もとの画像の範囲(画素)
  let b;
  if (q) { const xs = q.map((p) => p[0] * rx), ys = q.map((p) => p[1] * ry); b = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }; }
  else {
    const X = (v) => (v - c.x - c.w / 2) * m, Y = (v) => (v - c.y - c.h / 2) * m;
    b = { x0: X(olr ? Math.min(c.x, olr.x) : c.x), y0: Y(olr ? Math.min(c.y, olr.y) : c.y), x1: X(olr ? Math.max(c.x + c.w, olr.x + olr.w) : c.x + c.w), y1: Y(olr ? Math.max(c.y + c.h, olr.y + olr.h) : c.y + c.h) };
  }
  // もとの画像の画素の並びに合わせる(ずれると、全体がにじむ)
  const gx = q ? 0 : (-c.w / 2) * m, gy = q ? 0 : (-c.h / 2) * m;
  const r = textRaster(t, A.cx, A.cy, A.rot || 0, rx, ry, gx, gy);
  if (!r) { st.layers = st.layers.filter((l) => l !== t); return A; }
  const mode = blendOf(t);
  if (mode && (r.x0 < b.x0 || r.y0 < b.y0 || r.x1 > b.x1 || r.y1 > b.y1)) return textToLayer(t);
  const x0 = gx + Math.floor(Math.min(b.x0, r.x0) - gx + 1e-6), y0 = gy + Math.floor(Math.min(b.y0, r.y0) - gy + 1e-6);
  const W2 = Math.max(1, Math.ceil(Math.max(b.x1, r.x1) - x0 - 1e-6)), H2 = Math.max(1, Math.ceil(Math.max(b.y1, r.y1) - y0 - 1e-6));
  if (W2 > 16384 || H2 > 16384) return textToLayer(t);
  const out = canvasOf(W2, H2), g = out.getContext("2d");
  g.imageSmoothingQuality = "high";
  g.translate(-x0, -y0);
  g.save();
  g.globalAlpha = clamp(A.opacity ?? 1, 0, 1);
  if (q) { g.scale(rx, ry); drawWarped(g, layerPixels(A), q, 0.6 / Math.max(rx, ry)); }
  else {
    g.scale(m, m);
    g.translate(-(c.x + c.w / 2), -(c.y + c.h / 2));
    if (olr) g.drawImage(olr.cv, olr.x, olr.y, olr.w, olr.h);
    drawImageLocal(g, A);
    const oli = layerInner(A);
    if (oli) g.drawImage(oli.cv, oli.x, oli.y, oli.w, oli.h);
  }
  g.restore();
  g.save();
  if (mode) g.globalCompositeOperation = mode;
  g.drawImage(r.cv, r.x, r.y);
  g.restore();
  const [dx, dy] = turnBy((x0 + W2 / 2) / rx, (y0 + H2 / 2) / ry, A.rot || 0);
  A.cx += dx; A.cy += dy;
  A.w = W2 / rx; A.h = H2 / ry;
  A.cv = out; A.orig = copyCanvas(out); A.paint = canvasOf(W2, H2); A.opacity = 1;
  for (const k of ["crop", "warp", "ol", "adj", "adjBase", "adjName", "adjK", "adjOff", "asel", "blank"]) delete A[k];
  st.layers = st.layers.filter((l) => l !== t);
  return A;
}
function flattenTexts(quiet = false) {
  if (!st.texts.length || st.busy) return false;
  if (st.tedit != null) endTextEdit();
  const picked = selList().filter((l) => l.kind === "text"), want = (picked.length ? picked : st.texts).filter((t) => !t.hidden && !t.guide);
  const list = want.filter((t) => !t.locked);
  if (!list.length) { if (want.length) lockedNotify(); return false; }
  endBg();
  pushUndo(true);
  let last = null;
  for (const t of list) {
    const A = textBase(t), L = A ? textIntoImage(t, A) : textToLayer(t);
    if (L) last = L;
  }
  st.msel = [];
  st.tsel = null;
  st.isel = null;
  if (last) st.aimg = last.id;
  st.pxv = (st.pxv || 0) + 1;
  st.dirty = true;
  delete $('[data-c="lyinsp"]').dataset.for;
  delete $('[data-c="txinsp"]').dataset.for;
  refresh();
  if (!quiet) ctx.notify("文字を画像に描き込みました(元に戻すで取り消せます)", "info");
  return true;
}
function copyText(cut = false) {
  const t = selText();
  if (!t) return false;
  clipboard.set({ type: "text", from: "img", text: pickText(t), full: JSON.parse(JSON.stringify(t)) });
  if (cut) textAction("del");
  ctx.notify(cut ? "切り取りました(Ctrl+V で貼り付け)" : "コピーしました(Ctrl+V で貼り付け)", "info");
  return true;
}
function pasteText() {
  const c = clipboard.get();
  const src = c?.text || (c?.type === "ov" && c.ov?.kind === "text" ? pickText(c.ov) : null);
  if (!src || !(st.W > 0 && st.H > 0) || st.busy) return false;
  endBg();
  pushUndo(true);
  const t = c.from === "img" && c.full ? { ...JSON.parse(JSON.stringify(c.full)), id: tuid++, kind: "text" } : { ...newText(), ...src, id: tuid++, kind: "text" };
  delete t.gid;
  st.layers.push(t);
  st.tsel = t.id; st.isel = null; st.msel = [];
  st.tool = "select";
  st.dirty = true;
  refresh();
  ctx.notify("貼り付けました", "info");
  return true;
}
function textAt(sx, sy) {
  if (!st.layers.length) return null;
  const { k, ox, oy } = st.view;
  const ts = st.texts;
  for (let i = ts.length - 1; i >= 0; i--) {
    const t = ts[i], L = layoutOf(t);
    if (t.hidden || t.locked) continue;
    const dx = (sx - ox) / k - t.x * st.W, dy = (sy - oy) / k - t.y * st.H;
    const a = (-(t.rot || 0) * Math.PI) / 180;
    const lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a);
    if (Math.abs(lx) <= L.w / 2 && Math.abs(ly) <= L.h / 2) return t;
  }
  return null;
}
function placeTextBox() {
  const box = $('[data-c="tbox"]');
  const t = selText();
  if (!t || t.hidden || !st.layers.length || !["text", "select"].includes(st.tool) || st.crop || st.tedit === t.id || isMulti()) { box.style.display = "none"; return; }
  const L = layoutOf(t), { k, ox, oy } = st.view;
  if (!box.firstChild) box.innerHTML = bboxHtml("ew");
  Object.assign(box.style, {
    display: "block", width: `${L.w * k}px`, height: `${L.h * k}px`,
    left: `${ox + t.x * st.W * k - (L.w * k) / 2}px`, top: `${oy + t.y * st.H * k - (L.h * k) / 2}px`,
    transform: Math.abs(t.rot || 0) > 0.01 ? `rotate(${t.rot}deg)` : "",
  });
}
function startTextDrag(e) {
  const t = selText();
  if (!t || st.busy || t.locked) return;
  const box = $('[data-c="tbox"]'), br = box.getBoundingClientRect();
  const k = st.view.k, W = st.W, H = st.H;
  const t0 = { ...t }, L0 = layoutOf(t);
  const box0 = objScreenBounds(t), lines = snapTargets(t), half = [br.width / (2 * W * k), br.height / (2 * H * k)];
  let pushed = false;
  bboxDrag(e, {
    cx: br.left + br.width / 2, cy: br.top + br.height / 2, w: box.offsetWidth, h: box.offsetHeight, rot: t.rot || 0, rotSnap: () => st.snap, handle: e.target.dataset?.h || "move",
    onMove: (res, ev) => {
      if (!pushed) { pushUndo(true); pushed = true; st.dirty = true; }
      if (res.w == null) res = snapRes(res, ev, box0, lines, t0.rot);
      if (res.dx != null) { t.x = r3(dragPos(t0.x, res.dx / (W * k), half[0])); t.y = r3(dragPos(t0.y, res.dy / (H * k), half[1])); }
      else if (res.rot != null) t.rot = res.rot;
      else if (res.k != null) { t.size = r3(clamp(t0.size * res.k, 0.005, 1)); t.x = r3(t0.x + (res.dcx || 0) / (W * k)); t.y = r3(t0.y + (res.dcy || 0) / (H * k)); }
      else if (res.w != null) {
        // 箱の外側の幅から、ふちや背景の分を引いた残りが折り返しの幅。つかんでいない側の辺と、上の辺は動かさない
        t.wrap = r6(clamp((res.w / k - (L0.w - Math.max(L0.tw - 2 * L0.ow, 1))) / W, 0.02, 2)); const L1 = layoutOf(t), a = ((t0.rot || 0) * Math.PI) / 180, sx = res.c ? 0 : res.handle === "w" ? -1 : 1, dx = (sx * (L1.w - L0.w)) / 2, dy = (L1.h - L0.h) / 2;
        t.x = r6(t0.x + (dx * Math.cos(a) - dy * Math.sin(a)) / W); t.y = r6(t0.y + (dx * Math.sin(a) + dy * Math.cos(a)) / H);
      }
      drawSoon([t]);
      syncTextInsp();
    },
    onEnd: () => { showSnapGuides($(".stage"), null); refresh(); },
  });
}
const r3 = (v) => Math.round(v * 1000) / 1000;
const r6 = (v) => Math.round(v * 1e6) / 1e6;
function renderTextList() {
  const el = $('[data-c="tlist"]');
  el.innerHTML = st.texts.map((t) => `<button data-tid="${t.id}" class="${t.id === st.tsel ? "on" : ""}" title="${esc(t.text)}">T ${esc(String(t.text).split("\n")[0].slice(0, 14) || "…")}</button>`).join("");
}
function renderTextInsp() {
  const box = $('[data-c="txinsp"]');
  const t = selText();
  if (!t) { box.innerHTML = st.texts.length ? `<div class="note">${esc(T("文字を押すと、ここで変えられます(「T 文字」ツールで)。"))}</div>` : ""; delete box.dataset.for; return; }
  if (box.contains(document.activeElement) && box.dataset.for === String(t.id)) { syncTextInsp(); return; }
  box.dataset.for = String(t.id);
  const open = (c) => st.secOpen[c] ?? true;
  box.innerHTML = textSectionsHtml(t, {
    fontOptions: (cur) => fontApi.options(cur), tplHtml: tplHtml(), size: t.size, open, sizeLabel: "文字の大きさ(%)", swap: true, curve: true,
    fontButtons: `<div class="row" style="margin-top:4px"><button data-ta="gfont">${esc(T("＋ Google Fonts から追加"))}</button><button data-ta="fontre" title="${esc(T("フォントの一覧を読み直す"))}">🔄</button></div>`,
  }) + tsec("pos", T("位置・回転・不透明度"), `${tnum("x", "位置 横(%)", r3(t.x * 100), -100, 200, 0.5)}${tnum("y", "位置 縦(%)", r3(t.y * 100), -100, 200, 0.5)}
      ${tnum("rot", "回転(度)", r3(t.rot || 0), -3600, 3600, 1)}${tnum("opacity", "不透明度(%)", r3((t.opacity ?? 1) * 100), 0, 100, 1)}
      <label class="fl">${esc(T("合成"))}<select data-k="blend">${blendOptions(blendOf(t))}</select></label>
      <div class="row" style="margin-top:6px"><button data-ta="dup">${esc(T("⧉ 複製"))}</button><button data-ta="del">${esc(T("🗑 消す"))}</button></div>
      <div class="note">${esc(T("文字の大きさは画像の高さに対しての %、折り返す幅は画像の幅に対しての %。"))}</div>`, open("pos"));
  for (const d of box.querySelectorAll("details.sec")) d.addEventListener("toggle", () => { st.secOpen[d.dataset.sec] = d.open; });
}
function syncTextInsp() {
  const t = selText();
  if (!t) return;
  for (const el of $('[data-c="txinsp"]').querySelectorAll("[data-k]")) if (el !== document.activeElement) setTextField(el, t);
}
async function loadStyles() {
  try { const r = await api.fetchApi("/cca_generator/videoedit/styles", { cache: "no-store" }); if (r.ok) st.styles = await r.json(); } catch { }
  if (!st.styles) st.styles = { builtin: [], user: [], hidden: [] };
  delete $('[data-c="txinsp"]').dataset.for;
  keepTyping($('[data-c="txinsp"]'), renderTextInsp);
}
function tplHtml() {
  const S = st.styles;
  if (!S) { loadStyles(); return `<div class="note">${esc(T("テンプレートを読み込んでいます…"))}</div>`; }
  const opt = (pfx, it, star) => `<option value="${pfx}:${esc(it.name)}" ${st.tplSel === `${pfx}:${it.name}` ? "selected" : ""}>${star}${esc(T(it.name))}</option>`;
  return `<label class="fl">${esc(T("テンプレート"))}<select data-tc="tpl" data-draw-preview="imgtpl" title="${esc(T("選ぶと、この文字に当てはめます"))}"><option value="">${esc(T("(選んで当てはめる)"))}</option>
    ${S.user.length ? `<optgroup label="${esc(T("保存したもの"))}">${S.user.map((it) => opt("u", it, "")).join("")}</optgroup>` : ""}
    <optgroup label="${esc(T("★ おすすめ"))}">${S.builtin.map((it) => opt("b", it, "★ ")).join("")}</optgroup></select></label>
    <div class="row" style="margin-top:4px"><button data-ta="tplsave" title="${esc(T("今の文字の色・縁・背景・フォント・大きさを、名前をつけて保存します"))}">${esc(T("💾 今の書式を保存"))}</button>
    <button data-ta="tpldel" ${st.tplSel ? "" : "disabled"} title="${esc(T("選んでいるテンプレートを消します(おすすめは隠します)"))}">${esc(T("🗑 消す"))}</button>
    ${S.hidden?.length ? `<button data-ta="tplunhide" title="${esc(T("隠したおすすめを戻します"))}">${esc(T("↺ おすすめを戻す({0})", S.hidden.length))}</button>` : ""}</div>`;
}
function findTpl(v) {
  const m = /^([bu]):(.*)$/.exec(v || "");
  if (!m || !st.styles) return null;
  const it = (m[1] === "b" ? st.styles.builtin : st.styles.user).find((x) => x.name === m[2]);
  return it ? { ...it, user: m[1] === "u" } : null;
}
setDrawPreview("imgtpl", (v, cv) => styleSample(cv, selText(), findTpl(v)?.style, fontApi));
async function postStyles(body) {
  const r = await api.fetchApi("/cca_generator/videoedit/styles", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error || `${r.status}`);
  st.styles = { builtin: j.builtin, user: j.user, hidden: j.hidden };
}
async function textAction(a, btn) {
  const t = selText();
  try {
    if (a === "gfont") { fontApi.google(); return; }
    if (a === "fontre") { btn.disabled = true; await fontApi.load(true); btn.disabled = false; delete $('[data-c="txinsp"]').dataset.for; renderTextInsp(); return; }
    if (!t) return;
    if (a === "dup") { pushUndo(true); const c = { ...JSON.parse(JSON.stringify(t)), id: tuid++ }; st.layers.splice(st.layers.indexOf(t) + 1, 0, c); st.tsel = c.id; }
    else if (a === "del") { if (t.locked) { lockedNotify(); return; } pushUndo(true); st.layers = st.layers.filter((x) => x !== t); st.tsel = null; }
    else if (a === "swapcol") {
      // the text color and the outline color trade places, with their opacity (RGBA)
      if (t.locked) { lockedNotify(); return; }
      pushUndo(true);
      for (const o of [t, ...textMates(t)]) {
        const c = o.color || "#ffffff", ca = o.colorA ?? 1;
        o.color = o.stroke || "#000000"; o.colorA = o.strokeAlpha ?? 1;
        o.stroke = c; o.strokeAlpha = ca;
      }
      st.dirty = true;
      delete $('[data-c="txinsp"]').dataset.for;
    }
    else if (a === "tplsave") {
      const name = (await prompt("テンプレートの名前", "") || "").trim();
      if (!name) return;
      if (st.styles?.user.some((x) => x.name === name) && !await confirm(T("「{0}」はもうあります。上書きしますか?", name))) return;
      const style = {};
      for (const k of STYLE_KEYS) if (t[k] != null && t[k] !== "") style[k] = t[k];
      style.font = t.font || "";  // フォントは「(標準)」(空)も入れる。当てはめたときに、そのフォントにする
      await postStyles({ action: "save", name, style });
      st.tplSel = `u:${name}`;
      ctx.notify(T("テンプレート「{0}」を保存しました", name), "info", btn);
    } else if (a === "tpldel") {
      const it = findTpl(st.tplSel);
      if (!it) return;
      if (it.user) { if (!await confirm(T("テンプレート「{0}」を消しますか?", it.name))) return; await postStyles({ action: "delete", name: it.name }); }
      else { if (!await confirm(T("おすすめ「{0}」を一覧から隠しますか? (「おすすめを戻す」で戻せます)", T(it.name)))) return; await postStyles({ action: "hide", name: it.name }); }
      st.tplSel = "";
    } else if (a === "tplunhide") { for (const n of [...(st.styles?.hidden || [])]) await postStyles({ action: "unhide", name: n }); }
  } catch (e) { ctx.notify(`${T("テンプレートを変えられませんでした")}: ${e.message}`, "error", btn); }
  st.dirty = true;
  delete $('[data-c="txinsp"]').dataset.for;
  refresh();
}
// いっしょに選んでいるほかの文字(ロック中は除く)。書式はまとめて変え、文章と位置は 1 つずつ
const textMates = (t) => selList().filter((l) => l.kind === "text" && l !== t && !l.locked);
function onTextInput(e) {
  const el = e.target, t = selText();
  if (!t) return;
  if (t.locked && el.dataset.tc !== "tpl") { lockedNotify(); $('[data-c="txinsp"]').dataset.for = ""; renderTextInsp(); return; }
  if (el.dataset.tc === "tpl") {
    st.tplSel = el.value || "";
    const it = findTpl(el.value);
    if (it) { pushUndo(true); for (const o of [t, ...textMates(t)]) { Object.assign(o, STYLE_RESET, it.style); if (it.style?.font === "") delete o.font; } st.dirty = true; ctx.notify(T("テンプレート「{0}」を当てはめました", T(it.name)), "info"); }
    delete $('[data-c="txinsp"]').dataset.for;
    refresh();
    return;
  }
  const k = el.dataset.k;
  if (!k) return;
  if (st.tEditEl !== el) { pushUndo(true); st.tEditEl = el; }
  if (k === "rot") { const n = Number(el.value); if (el.value === "" || Number.isNaN(n)) return; t.rot = clamp(n, -3600, 3600); }
  else if (!(EDGE_KEYS.has(k) ? keepTextEdge(t, () => applyTextField(t, k, el)) : applyTextField(t, k, el))) return;
  if (!["text", "x", "y"].includes(k)) for (const o of textMates(t)) {
    if (k === "rot") o.rot = t.rot;
    else if (EDGE_KEYS.has(k)) keepTextEdge(o, () => applyTextField(o, k, el));
    else applyTextField(o, k, el);
  }
  st.dirty = true;
  drawSoon([t, ...textMates(t)]);
  renderTextList();
  $('[data-c="txflat"]').disabled = !st.texts.length;
}

function strokePoints(a, b, r, fn, pa = 1, pb = 1) {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  const n = Math.max(1, Math.ceil(d / Math.max(1, (r * Math.min(pa, pb)) / 4)));
  for (let i = 1; i <= n; i++) fn(a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n, pa + ((pb - pa) * i) / n);
}
let clone = null;
const BRUSH_TOOLS = ["erase", "restore", "remove", "rmerase", "mosaic", "paint"];
const penP = (e) => { if (!st.pen || !e) return 1; const p = Number(e.pressure) || 0; if (e.pointerType === "pen") return clamp(p, 0.05, 1); return p > 0 && p !== 0.5 && p !== 1 ? clamp(p, 0.05, 1) : 1; };
function mosaicData(img, mode, size) {
  const w = img.width, h = img.height;
  const n = Math.max(2, Math.round(size));
  if (mode === "blur") {
    const p = Math.ceil(n * 3);
    const big = canvasOf(w + p * 2, h + p * 2), g = big.getContext("2d");
    g.drawImage(img, p, p);
    g.drawImage(img, 0, 0, 1, h, 0, p, p, h);
    g.drawImage(img, w - 1, 0, 1, h, p + w, p, p, h);
    g.drawImage(big, 0, p, w + p * 2, 1, 0, 0, w + p * 2, p);
    g.drawImage(big, 0, p + h - 1, w + p * 2, 1, 0, p + h, w + p * 2, p);
    const out = canvasOf(w, h), o = out.getContext("2d");
    o.filter = `blur(${n}px)`;
    if (o.filter && o.filter !== "none") o.drawImage(big, -p, -p);
    else {
      const sw = Math.max(1, Math.round((w + p * 2) / n)), sh = Math.max(1, Math.round((h + p * 2) / n));
      const sm = canvasOf(sw, sh), sg = sm.getContext("2d");
      sg.imageSmoothingQuality = "high";
      sg.drawImage(big, 0, 0, sw, sh);
      o.filter = "none";
      o.imageSmoothingQuality = "high";
      o.drawImage(sm, 0, 0, sw, sh, -p, -p, w + p * 2, h + p * 2);
    }
    return o.getImageData(0, 0, w, h);
  }
  const src = img.getContext("2d").getImageData(0, 0, w, h), S = src.data;
  const out = new ImageData(w, h), D = out.data;
  for (let by = 0; by < h; by += n) {
    const ye = Math.min(h, by + n);
    for (let bx = 0; bx < w; bx += n) {
      const xe = Math.min(w, bx + n);
      let r = 0, gg = 0, b = 0, a = 0, cnt = 0;
      for (let y = by; y < ye; y++) {
        for (let x = bx, i = (y * w + bx) * 4; x < xe; x++, i += 4) {
          const al = S[i + 3];
          r += S[i] * al; gg += S[i + 1] * al; b += S[i + 2] * al; a += al; cnt++;
        }
      }
      const R = a ? Math.round(r / a) : 0, G = a ? Math.round(gg / a) : 0, B = a ? Math.round(b / a) : 0, A = Math.round(a / cnt);
      for (let y = by; y < ye; y++) {
        for (let x = bx, i = (y * w + bx) * 4; x < xe; x++, i += 4) { D[i] = R; D[i + 1] = G; D[i + 2] = B; D[i + 3] = A; }
      }
    }
  }
  return out;
}
function strokeBegin() {
  const w = st.img.width, h = st.img.height;
  const B = st.tool === "paint" ? curBrush() : { shape: "round", size: st.brush, opacity: clamp(st.balpha, 1, 100), flow: 100, hardness: clamp(st.bhard, 0, 100), spacing: 10, roundness: 100,
    angle: 0, follow: false, sizeJit: 0, angleJit: 0, scatter: 0, texture: "none", texAmt: 0, pSize: st.penWhat !== "alpha", pOpacity: st.penWhat !== "size", minSize: 5, smooth: 0 };
  st.stroke = { base: st.img.getContext("2d").getImageData(0, 0, w, h), eng: newStroke(w, h, B), erase: st.tool === "paint" && (st.pErase || st._penTip) };
  if (st.tool === "paint") st.stroke.color = (String(st.bcolor).replace("#", "").match(/[0-9a-f]{2}/gi) || ["22", "22", "22"]).slice(0, 3).map((x) => parseInt(x, 16));
  if (st.tool === "restore" && st._origOf !== st.orig) {
    st._origOf = st.orig;
    st._origData = st.orig.getContext("2d").getImageData(0, 0, w, h);
  }
  if (st.tool === "mosaic") st.stroke.src = mosaicData(st.img, st.mzmode, st.mzsize);
  st.stroke.pxv0 = st.pxv;
}
function strokeApply() {
  const S = st.stroke, E = S?.eng;
  if (!E?.box) return;
  const w = st.img.width, h = st.img.height;
  const x0 = Math.max(0, Math.floor(E.box.x0)), y0 = Math.max(0, Math.floor(E.box.y0));
  const x1 = Math.min(w, Math.ceil(E.box.x1)), y1 = Math.min(h, Math.ceil(E.box.y1));
  E.box = null;
  if (x1 <= x0 || y1 <= y0) return;
  const bw = x1 - x0, bh = y1 - y0;
  const g = st.img.getContext("2d");
  st.pxv = (st.pxv || 0) + 1;
  const out = g.getImageData(x0, y0, bw, bh);
  const d = out.data, B = S.base.data, O = (S.src || st._origData)?.data;
  const tex = E.B.texture !== "none" && E.B.texAmt > 0;
  const erase = st.tool === "erase" || S.erase, C = S.erase ? null : S.color;
  for (let yy = 0; yy < bh; yy++) {
    for (let xx = 0; xx < bw; xx++) {
      const i = (yy * bw + xx) * 4;
      const mv = E.buf[(y0 + yy) * w + x0 + xx] * (tex ? texMul(E.B, x0 + xx, y0 + yy) : 1);
      if (mv <= 0) continue;
      const j = ((y0 + yy) * w + x0 + xx) * 4;
      if (C) {
        const ba = B[j + 3] / 255, na = mv + ba * (1 - mv);
        for (let c = 0; c < 3; c++) d[i + c] = Math.round((C[c] * mv + B[j + c] * ba * (1 - mv)) / na);
        d[i + 3] = Math.round(na * 255);
      } else if (erase) {
        d[i] = B[j]; d[i + 1] = B[j + 1]; d[i + 2] = B[j + 2];
        d[i + 3] = Math.round(B[j + 3] * (1 - mv));
      } else {
        const ba = B[j + 3] * (1 - mv), oa = O[j + 3] * mv, na = ba + oa;
        if (na <= 0) { d[i + 3] = 0; continue; }
        for (let c = 0; c < 3; c++) d[i + c] = Math.round((B[j + c] * ba + O[j + c] * oa) / na);
        d[i + 3] = Math.round(na);
      }
    }
  }
  g.putImageData(out, x0, y0);
}
function dab(x, y, pr = 1) {
  const r = (st.brush / 2) * (st.penWhat !== "alpha" ? pr : 1), v = st.penWhat !== "size" ? pr : 1;
  if (st.stroke?.eng) strokeDab(st.stroke.eng, x, y, pr);
  else if (st.tool === "remove" || st.tool === "rmerase") {
    const g = st.paint.getContext("2d");
    g.fillStyle = "#ff3b30";
    if (st.tool === "rmerase") g.globalCompositeOperation = "destination-out";
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    g.globalCompositeOperation = "source-over";
    st.paint._v = (st.paint._v || 0) + 1;
  }
}
export const MASK_COLOR_LS = "cca_generator.maskcolor";
function maskColor() {
  try { const c = localStorage.getItem(MASK_COLOR_LS); if (/^#[0-9a-f]{6}$/i.test(c || "")) return c; } catch { }
  return "#ff3b30";
}
const tint = { cv: document.createElement("canvas"), src: null, v: -1, color: "" };
function tintedPaint() {
  const p = st.paint, color = maskColor();
  if (tint.src !== p || tint.v !== (p._v || 0) || tint.color !== color) {
    const c = tint.cv;
    if (c.width !== p.width || c.height !== p.height) { c.width = p.width; c.height = p.height; }
    const g = c.getContext("2d");
    g.globalCompositeOperation = "source-over";
    g.clearRect(0, 0, c.width, c.height);
    g.drawImage(p, 0, 0);
    g.globalCompositeOperation = "source-in";
    g.fillStyle = color;
    g.fillRect(0, 0, c.width, c.height);
    g.globalCompositeOperation = "source-over";
    tint.src = p; tint.v = p._v || 0; tint.color = color;
  }
  return tint.cv;
}
function wandAt(px, py) {
  const w = st.img.width, h = st.img.height;
  const x0 = Math.floor(px), y0 = Math.floor(py);
  if (x0 < 0 || y0 < 0 || x0 >= w || y0 >= h) return false;
  const rg = rangeAlpha();
  if (rg && rg[y0 * w + x0] <= 0) { ctx.notify(T("囲った範囲の中をクリックしてください"), "info"); return false; }
  const g = st.img.getContext("2d");
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  const i0 = (y0 * w + x0) * 4;
  const [r0, g0, b0] = [d[i0], d[i0 + 1], d[i0 + 2]];
  const tol2 = st.tol * st.tol * 3;
  const near = (i) => { const dr = d[i] - r0, dg = d[i + 1] - g0, db = d[i + 2] - b0; return dr * dr + dg * dg + db * db <= tol2; };
  pushUndo();
  if (!st.contig) {
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] && near(i)) d[i + 3] = rg ? Math.round(d[i + 3] * (1 - rg[i / 4])) : 0;
  } else {
    const seen = new Uint8Array(w * h);
    const stack = [y0 * w + x0];
    while (stack.length) {
      const q = stack.pop();
      if (seen[q]) continue;
      seen[q] = 1;
      if (rg && rg[q] <= 0) continue;
      const i = q * 4;
      if (!d[i + 3] && q !== y0 * w + x0) continue;
      if (!near(i)) continue;
      d[i + 3] = rg ? Math.round(d[i + 3] * (1 - rg[q])) : 0;
      const x = q % w, y = (q - x) / w;
      if (x > 0) stack.push(q - 1);
      if (x < w - 1) stack.push(q + 1);
      if (y > 0) stack.push(q - w);
      if (y < h - 1) stack.push(q + w);
    }
  }
  st.img.getContext("2d").putImageData(img, 0, 0);
  return true;
}

async function uploadTemp(c, name) {
  const body = new FormData();
  name = name.replace(/\.png$/, `_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}.png`);
  body.append("image", await toBlob(c), name);
  body.append("type", "temp");
  body.append("subfolder", "cca_edit");
  body.append("overwrite", "true");
  const r = await api.fetchApi("/upload/image", { method: "POST", body });
  if (!r.ok) throw new Error(`upload ${r.status}`);
  const j = await r.json();
  st.tmpFiles.push({ filename: j.name, subfolder: j.subfolder || "", type: "temp" });
  return `${j.subfolder ? `${j.subfolder}/` : ""}${j.name} [temp]`;
}
function resultUrl(out, id) {
  const it = out?.outputs?.[id]?.images?.[0];
  if (!it) throw new Error("結果の画像が返ってきませんでした");
  const q = new URLSearchParams({ filename: it.filename, subfolder: it.subfolder || "", type: it.type || "temp", t: `${Date.now()}${Math.random().toString(36).slice(2, 6)}` });
  return api.apiURL(`/view?${q}`);
}
function showFileGuide(box, items, lead) {
  box.hidden = false;
  box.innerHTML = `<div class="lead">${esc(lead)}</div>` + items.map((x, i) => `<div data-f="${i}"></div>`).join("")
    + `<div class="row" style="margin-top:8px"><button data-c="reload">🔄 一覧を読み直す</button></div>`;
  box.querySelector('[data-c="reload"]').onclick = async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    try { await ctx.refreshChoices(); fillRm(); box.hidden = true; ctx.notify("モデル一覧を読み直しました", "info", b, { toast: false }); }
    catch (err) { ctx.notify(`モデル一覧を読み込めませんでした: ${err.message}`, "error", b); }
    finally { b.disabled = false; }
  };
  items.forEach((x, i) => ctx.renderFileHelp(box.querySelector(`[data-f="${i}"]`), x.kind, x.name, {
    status: x.status, label: x.label, why: x.why, open: items.length === 1,
    hint: "入れたら、下の「🔄 一覧を読み直す」を押してください。",
  }));
}
async function brokenItems(picks) {
  const out = [];
  for (const p of picks) {
    if (!p.name) continue;
    let r = null;
    try { r = await ctx.fileCheck(p.kind, p.name); } catch { r = null; }
    if (!r?.broken) continue;
    const size = r.need ? T("大きさ {0}(本来は {1})", mb(r.size), mb(r.need)) : T("中身が読めません");
    const why = r.better
      ? T("このファイルは配布元の時点で途中までしか入っていません({0})。同じ配布ページの次のファイルを入れて、こちらは消すか別の場所へ移してください: {1}", size, r.better)
      : T("途中で切れています({0})。ダウンロードかコピーが途中で止まった可能性があります。もう一度ダウンロードしてください。", size);
    out.push({ ...p, status: "broken", why });
  }
  return out;
}
function mb(n) { return `${(Number(n) / 1048576).toFixed(1)} MB`; }
const JOB_LS = "cca_generator.imgedit.jobtime.";
const mmss = (ms) => { const t = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`; };
const JOB_NODE = {
  LoadImage: "画像を読み込んでいます…", LoadImageMask: "画像を読み込んでいます…",
  LoadBackgroundRemovalModel: "モデルを読み込んでいます…(初回は時間がかかります)",
  RemoveBackground: "背景を消しています…",
  CCAObjectRemove: "モデルを読み込んでいます…(初回は時間がかかります)",
  CCALamaRemove: "LaMa で消しています…(初回はモデルの読み込みもあります)",
  InvertMask: "仕上げています…", JoinImageWithAlpha: "仕上げています…", PreviewImage: "仕上げています…",
};
function jobStart(kind, title) {
  let prev = 0;
  try { prev = Number(localStorage.getItem(JOB_LS + kind)) || 0; } catch { }
  const j = { kind, prev, t0: performance.now(), tRun: performance.now(), waiting: false, stage: T("ファイルを確かめています…"), value: 0, max: 0, p1: null, cancel: false, timer: 0 };
  st.job = j;
  const b = $(".busy");
  b.innerHTML = `<div class="jt"></div><div class="js"></div><div class="jb"><i></i></div><div class="jm"><span class="je"></span><span class="jr"></span></div>
    <button class="jc" title="この処理をやめます(順番待ちなら取り消します)">中止</button>`;
  b.querySelector(".jt").textContent = title;
  b.querySelector(".jc").onclick = () => { j.cancel = true; j.stage = T("止めています…"); jobRender(); };
  b.classList.add("job");
  busy(title);
  j.timer = setInterval(jobRender, 500);
  jobRender();
  return j;
}
function jobStage(text) { if (st.job && !st.job.cancel) { st.job.stage = text; jobRender(); } }
function jobStatus(x) {
  const j = st.job;
  if (!j || j.cancel) return;
  const now = performance.now();
  if (x.phase === "wait") {
    j.waiting = x.ahead > 0;
    j.stage = x.ahead > 0 ? T("順番待ち(前に {0} 件。生成などが終わるのを待っています)", x.ahead) : T("始まるのを待っています…");
  } else {
    if (j.waiting) { j.waiting = false; j.tRun = now; }
    if (x.phase === "node" && JOB_NODE[x.type] && !(x.type === "CCAObjectRemove" && j.max > 1)) j.stage = T(JOB_NODE[x.type]);
    if (x.phase === "progress" && x.max > 1) {
      if (x.max !== j.max || x.value < j.value) j.p1 = null;
      j.value = x.value; j.max = x.max;
      if (!j.p1) j.p1 = { t: now, v: x.value };
      j.stage = x.type === "CCAObjectRemove" ? T("AI で消しています({0} / {1} ステップ)", x.value, x.max) : T("処理しています({0} / {1})", x.value, x.max);
    }
  }
  jobRender();
}
function jobRender() {
  const j = st.job, b = $(".busy");
  if (!j || !b?.classList.contains("job")) return;
  const now = performance.now(), run = now - j.tRun;
  const bar = b.querySelector(".jb"), fill = bar.querySelector("i");
  let eta = "";
  const ind = (on) => { bar.classList.toggle("ind", on); if (on) fill.style.width = ""; };
  if (j.waiting) ind(true);
  else if (j.max > 1) {
    ind(false);
    fill.style.width = `${Math.round((j.value / j.max) * 100)}%`;
    if (j.p1 && j.value > j.p1.v) eta = T("あと約 {0}", mmss(((now - j.p1.t) / (j.value - j.p1.v)) * (j.max - j.value)));
    else eta = T("時間を計っています…");
  } else if (j.prev > 0 && run < j.prev * 0.97) {
    ind(false);
    fill.style.width = `${Math.round((run / j.prev) * 100)}%`;
    eta = T("あと約 {0}(前回かかった時間から)", mmss(j.prev - run));
  } else if (j.prev > 0) {
    ind(true);
    eta = T("前回は {0} でした。もう少しお待ちください", mmss(j.prev));
  } else {
    ind(true);
    eta = T("初めてのときは、モデルの読み込みに数分かかることがあります");
  }
  b.querySelector(".js").textContent = j.stage;
  b.querySelector(".je").textContent = T("経過 {0}", mmss(now - j.t0));
  b.querySelector(".jr").textContent = eta;
  b.querySelector(".jc").disabled = j.cancel;
}
function jobEnd(ok) {
  const j = st.job;
  if (!j) return;
  clearInterval(j.timer);
  if (ok) { try { localStorage.setItem(JOB_LS + j.kind, String(Math.round(performance.now() - j.tRun))); } catch { } }
  st.job = null;
  $(".busy").classList.remove("job");
}
const jobCancelled = () => { const e = new Error(T("中止しました")); e.cancelled = true; return e; };
function tempCleanup(out) {
  const files = st.tmpFiles.splice(0);
  for (const o of Object.values(out?.outputs || {})) for (const im of o.images || []) if ((im.type || "temp") === "temp") files.push(im);
  if (!files.length) return;
  api.fetchApi("/cca_generator/temp_cleanup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ files }) }).catch(() => {});
}
function jobFail(e, msg, btn) {
  if (e?.cancelled) ctx.notify(T("中止しました"), "info", btn, { toast: false });
  else ctx.notify(`${T(msg)}: ${e.message}`, "error", btn);
}
async function autoBg(btn) {
  if (!st.img || st.busy) return;
  if (activeImg()?.locked) { ctx.notify(T("この画像はロック中です(ロック解除すると使えます)"), "error"); return; }
  const models = ctx.choices().bg_models || [];
  const guide = $('[data-c="bgguide"]');
  if (!models.length) {
    showFileGuide(guide, [{ key: "bg", label: "背景を消すモデル", name: "birefnet.safetensors", kind: "background_removal" }],
      "背景を自動で消すには、BiRefNet のモデル(約 440MB)が必要です。入れたら、生成パネルの 🔄 を押してください(ComfyUI 本体の機能なので、追加のインストールはいりません)。");
    return;
  }
  const model = models.find((m) => /birefnet/i.test(m)) || models[0];
  const rg = rangeAlpha();
  const job = jobStart("bg", T("背景を消しています(AI)"));
  const bad = await brokenItems([{ label: "背景を消すモデル", name: model, kind: "background_removal" }]);
  if (bad.length) {
    jobEnd(false); busy(""); refresh();
    showFileGuide(guide, bad, "背景を消すモデルのファイルが壊れています。入れ直してから、もう一度押してください。");
    return;
  }
  guide.hidden = true;
  let out = null, ok = false;
  try {
    if (job.cancel) throw jobCancelled();
    jobStage(T("画像を送っています…"));
    const v = await uploadTemp(st.img, "bg_src.png");
    out = await ctx.runMini({
      1: { class_type: "LoadImage", inputs: { image: v } },
      2: { class_type: "LoadBackgroundRemovalModel", inputs: { bg_removal_name: model } },
      3: { class_type: "RemoveBackground", inputs: { bg_removal_model: ["2", 0], image: ["1", 0] } },
      4: { class_type: "InvertMask", inputs: { mask: ["3", 0] } },
      5: { class_type: "JoinImageWithAlpha", inputs: { image: ["1", 0], alpha: ["4", 0] } },
      6: { class_type: "PreviewImage", inputs: { images: ["5", 0] } },
    }, { onStatus: jobStatus, job });
    jobStage(T("結果を読み込んでいます…"));
    const im = await loadImg(resultUrl(out, "6"));
    const res = toCanvas(im);
    const w = st.img.width, h = st.img.height;
    const rd = res.getContext("2d").getImageData(0, 0, w, h).data;
    const mask = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) mask[i] = rd[i * 4 + 3] / 255;
    pushUndo();
    st.bg = { base: copyCanvas(st.img), mask, w, h, rg };
    applyBg();
    refresh();
    ctx.notify(rg ? "囲った範囲の中だけ、背景を消しました。数値で縁を調整できます" : "背景を消しました。数値で縁を調整できます", "info", btn, { toast: false });
    ok = true;
  } catch (e) {
    jobFail(e, "背景を消せませんでした", btn);
  } finally { tempCleanup(out); jobEnd(ok); busy(""); refresh(); }
}
function slideExt(src, dst, n, stride, off, r, isMax) {
  const dq = new Int32Array(n);
  let head = 0, tail = 0;
  const v = (i) => src[off + i * stride];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const hi = Math.min(n - 1, i + r);
    for (; j <= hi; j++) {
      while (tail > head && (isMax ? v(dq[tail - 1]) <= v(j) : v(dq[tail - 1]) >= v(j))) tail--;
      dq[tail++] = j;
    }
    while (dq[head] < i - r) head++;
    dst[off + i * stride] = v(dq[head]);
  }
}
function morph(a, w, h, r, isMax) {
  if (r <= 0) return a;
  const t = new Float32Array(a.length), o = new Float32Array(a.length);
  for (let y = 0; y < h; y++) slideExt(a, t, w, 1, y * w, r, isMax);
  for (let x = 0; x < w; x++) slideExt(t, o, h, w, x, r, isMax);
  return o;
}
function boxBlur(a, w, h, r) {
  if (r <= 0) return a;
  const t = new Float32Array(a.length), o = new Float32Array(a.length);
  const pass = (src, dst, n, m, stride, step) => {
    for (let l = 0; l < m; l++) {
      const base = l * step;
      let s = 0;
      for (let i = -r; i <= r; i++) s += src[base + Math.min(n - 1, Math.max(0, i)) * stride];
      for (let i = 0; i < n; i++) {
        dst[base + i * stride] = s / (2 * r + 1);
        s += src[base + Math.min(n - 1, i + r + 1) * stride] - src[base + Math.max(0, i - r) * stride];
      }
    }
  };
  pass(a, t, w, h, 1, w);
  pass(t, o, h, w, w, 1);
  return o;
}
function bgThr(bg, thr) {
  const N = 1024;
  if (!bg.hist) {
    const hist = new Uint32Array(N);
    let n = 0;
    for (let i = 0; i < bg.mask.length; i++) { const v = bg.mask[i]; if (v > 0.01 && v < 0.99) { hist[Math.min(N - 1, Math.floor(((v - 0.01) / 0.98) * N))]++; n++; } }
    bg.hist = hist; bg.nsoft = n;
  }
  const x = clamp(thr / 100, 0, 1);
  if (bg.nsoft < 64) return Math.min(0.99, x);
  const need = bg.nsoft * x;
  let acc = 0;
  for (let b = 0; b < N; b++) { acc += bg.hist[b]; if (acc >= need) return 0.01 + ((b + 1) / N) * 0.98; }
  return 0.99;
}
function applyBg() {
  const { base, mask, w, h, rg } = st.bg;
  const { thr, grow, feather } = st.bgp;
  let a = new Float32Array(mask);
  if (thr > 0) {
    const t = bgThr(st.bg, thr);
    for (let i = 0; i < a.length; i++) a[i] = a[i] < t ? 0 : t >= 1 ? 1 : (a[i] - t) / (1 - t);
  }
  if (grow > 0) a = morph(a, w, h, grow, true);
  else if (grow < 0) a = morph(a, w, h, -grow, false);
  if (feather > 0) { a = boxBlur(a, w, h, Math.ceil(feather / 2)); a = boxBlur(a, w, h, Math.ceil(feather / 2)); }
  if (rg && rg.length === a.length) for (let i = 0; i < a.length; i++) a[i] = 1 - rg[i] * (1 - a[i]);
  const src = base.getContext("2d").getImageData(0, 0, w, h);
  const d = src.data;
  for (let i = 0; i < w * h; i++) d[i * 4 + 3] = Math.round(d[i * 4 + 3] * Math.max(0, Math.min(1, a[i])));
  st.img = canvasOf(w, h);
  st.img.getContext("2d").putImageData(src, 0, 0);
}
let bgTimer = 0;
function scheduleBg() {
  if (!st.bg) return;
  cancelAnimationFrame(bgTimer);
  bgTimer = requestAnimationFrame(() => { applyBg(); st.dirty = true; refresh(); });
}

function paintBox() {
  if (!st.paint) return null;
  const w = st.paint.width, h = st.paint.height;
  if (!st.paint._dirty && st.paint._box !== undefined) return st.paint._box;
  const d = st.paint.getContext("2d").getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (d[(y * w + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  const pad = 4;
  st.paint._box = x1 < 0 ? null : { x0: Math.max(0, x0 - pad), y0: Math.max(0, y0 - pad), x1: Math.min(w, x1 + 1 + pad), y1: Math.min(h, y1 + 1 + pad) };
  st.paint._dirty = false;
  return st.paint._box;
}
function rmLists() {
  const c = ctx.choices();
  const lists = { unet: c.unets || [], lora: c.loras || [], clip: c.clips || [], vae: c.vaes || [] };
  const out = {};
  for (const [k, spec] of Object.entries(RM)) {
    let l = lists[k].filter((f) => f && f !== "(none)" && spec.re.test(f) && !(spec.not && spec.not.test(f)));
    if (spec.prefer) l = [...l.filter((f) => spec.prefer.test(f)), ...l.filter((f) => !spec.prefer.test(f))];
    out[k] = l;
  }
  return out;
}
function fillRm() {
  const lists = rmLists();
  for (const k of Object.keys(RM)) {
    const sel = $(`[data-rm="${k}"]`);
    const cur = sel.value;
    sel.innerHTML = lists[k].length ? lists[k].map((f) => `<option value="${esc(f)}">${esc(f)}</option>`).join("")
      : `<option value="">${esc(T("(見つかりません)"))}</option>`;
    if (lists[k].includes(cur) && sel.dataset.user === "1") sel.value = cur;
    else sel.dataset.user = "";
  }
  rmDefaults();
  fillLama();
  autoRmMethod();
}
function autoRmMethod() {
  st.rmMethod = "basic";
  refreshRmMethod();
}
function rmDefaults() {
  const u = $('[data-rm="unet"]').value || "";
  const base = /base/i.test(u);
  setVal("rmsteps", base ? 20 : 4);
  setVal("rmcfg", base ? 5 : 1);
}
function setVal(k, v) { $(`[data-c="${k}"]`).value = v; const n = $(`[data-n="${k}"]`); if (n) n.value = v; }
const RM_LS = "cca_generator.imgedit.rmopts";
const RM_KEEP = ["rmstr", "rmmp", "rmgrow", "rmfeather", "rmcolor", "rmseed", "rmarea", "lamagrow", "lamafeather", "lamacolor", "lamaside"];
function rmSave() {
  const o = {};
  for (const k of RM_KEEP) o[k] = $(`[data-c="${k}"]`).value;
  try { localStorage.setItem(RM_LS, JSON.stringify(o)); } catch { }
}
function rmLoad() {
  let o = {};
  try { o = JSON.parse(localStorage.getItem(RM_LS) || "{}") || {}; } catch { o = {}; }
  for (const k of RM_KEEP) if (o[k] !== undefined && o[k] !== "") setVal(k, o[k]);
}
function rmSeed() {
  const v = Math.floor(Number($('[data-c="rmseed"]').value));
  return Number.isFinite(v) && v >= 0 ? v % 4294967296 : Math.floor(Math.random() * 2 ** 31);
}
function num(k) { return Number($(`[data-n="${k}"]`).value); }
const LAMA = { re: /\.(pt|pth|safetensors|ckpt)$/i, prefer: /big[-_]?lama/i, rec: "big-lama.pt", kind: "inpaint" };
function lamaList() {
  const l = (ctx.choices().inpaint_models || []).filter((f) => LAMA.re.test(f));
  return [...l.filter((f) => LAMA.prefer.test(f)), ...l.filter((f) => !LAMA.prefer.test(f))];
}
function fillLama() {
  const sel = $('[data-c="lamamodel"]');
  const list = lamaList(), cur = sel.value;
  sel.innerHTML = list.length ? list.map((f) => `<option value="${esc(f)}">${esc(f)}</option>`).join("")
    : `<option value="">${esc(T("(見つかりません)"))}</option>`;
  if (list.includes(cur) && sel.dataset.user === "1") sel.value = cur;
  else sel.dataset.user = "";
}
function refreshRmMethod() {
  const lama = st.rmMethod === "lama", basic = st.rmMethod === "basic";
  $('[data-c="rmmethod"]').value = st.rmMethod;
  $('[data-c="rmlama"]').hidden = !lama;
  $('[data-c="rmfillbox"]').hidden = !basic;
  $('[data-c="rmoncebox"]').hidden = !lama && !basic;
  $('[data-c="rmset"]').hidden = lama || basic;
  $('[data-c="rmnote"]').textContent = basic
    ? T("「🖌 塗る」で消したい部分を塗り、「塗った所を消す」を押します。モデルを使わず、塗った所をまわりの色と模様の流れで埋めます(小さな傷・ゴミ・文字などを消す修正ブラシ向き。広い所は、ぼやけることがあります)。")
    : lama
    ? "「修正ブラシ」の「🖌 塗る」で消したい部分を塗り、「塗った所を消す」を押します。LaMa で、塗った所をまわりに合わせて埋めます(軽くて速い。CPU でも数秒)。塗った所の外は元のままです。"
    : "「修正ブラシ」の「🖌 塗る」で消したい部分を塗り、「塗った所を消す」を押します。FLUX.2 Klein 4B とオブジェクト除去 LoRA で、まわりに合わせて埋めます(塗った所のまわりを作り直し、塗った所だけを入れ替えます。色は周りに合わせます。重い代わりに、複雑な所もきれいに埋まります)。";
}
function paintMaskCanvas() {
  const w = st.paint.width, h = st.paint.height;
  const src = st.paint.getContext("2d").getImageData(0, 0, w, h).data;
  const c = canvasOf(w, h), g = c.getContext("2d");
  const out = g.createImageData(w, h), d = out.data;
  for (let i = 0; i < d.length; i += 4) { const v = src[i + 3] > 8 ? 255 : 0; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; }
  g.putImageData(out, 0, 0);
  return c;
}
async function applyRemoved(url, btn) {
  const res = toCanvas(await loadImg(url));
  const w = st.img.width, h = st.img.height;
  const cur = st.img.getContext("2d").getImageData(0, 0, w, h);
  const rd = res.getContext("2d").getImageData(0, 0, w, h).data;
  const d = cur.data;
  for (let i = 0; i < d.length; i += 4) { d[i] = rd[i]; d[i + 1] = rd[i + 1]; d[i + 2] = rd[i + 2]; }
  pushUndo();
  endBg();
  st.img = canvasOf(w, h);
  st.img.getContext("2d").putImageData(cur, 0, 0);
  clearPaint();
  refresh();
  ctx.notify("塗った範囲のオブジェクトを除去しました", "info", btn, { toast: false });
}
function teleaInpaint(px, w, h, mask, r) {
  const N = w * h, KNOWN = 0, BAND = 1, INSIDE = 2, INF = 1e6, f = new Uint8Array(N), T = new Float32Array(N);
  for (let i = 0; i < N; i++) { if (mask[i]) { f[i] = INSIDE; T[i] = INF; } }
  const hv = [], hi = [], push = (v, i) => { hv.push(v); hi.push(i); let k = hv.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (hv[p] <= hv[k]) break; [hv[p], hv[k]] = [hv[k], hv[p]]; [hi[p], hi[k]] = [hi[k], hi[p]]; k = p; } };
  const pop = () => { const i = hi[0], L = hv.length - 1; hv[0] = hv[L]; hi[0] = hi[L]; hv.pop(); hi.pop(); let k = 0; for (;;) { const a = 2 * k + 1, b = a + 1; let m = k; if (a < hv.length && hv[a] < hv[m]) m = a; if (b < hv.length && hv[b] < hv[m]) m = b; if (m === k) break; [hv[m], hv[k]] = [hv[k], hv[m]]; [hi[m], hi[k]] = [hi[k], hi[m]]; k = m; } return i; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (f[i] !== KNOWN) continue; if ((x > 0 && f[i - 1] === INSIDE) || (x < w - 1 && f[i + 1] === INSIDE) || (y > 0 && f[i - w] === INSIDE) || (y < h - 1 && f[i + w] === INSIDE)) { f[i] = BAND; T[i] = 0; push(0, i); } }
  const solve = (i1, i2) => { let sol = INF; const a = f[i1] === KNOWN, b = f[i2] === KNOWN; if (a && b) { const t1 = T[i1], t2 = T[i2], d = 2 - (t1 - t2) * (t1 - t2); if (d > 0) { const rr = Math.sqrt(d); let s = (t1 + t2 - rr) / 2; if (s >= t1 && s >= t2) sol = s; else { s += rr; if (s >= t1 && s >= t2) sol = s; } } else sol = 1 + Math.min(t1, t2); } else if (a) sol = 1 + T[i1]; else if (b) sol = 1 + T[i2]; return sol; };
  const ok = (x, y) => x >= 0 && y >= 0 && x < w && y < h;
  const gradT = (x, y) => { const i = y * w + x; let gx = 0, gy = 0;
    const L = x > 0 && f[i - 1] !== INSIDE, R = x < w - 1 && f[i + 1] !== INSIDE, U = y > 0 && f[i - w] !== INSIDE, D = y < h - 1 && f[i + w] !== INSIDE;
    if (L && R) gx = (T[i + 1] - T[i - 1]) * 0.5; else if (R) gx = T[i + 1] - T[i]; else if (L) gx = T[i] - T[i - 1];
    if (U && D) gy = (T[i + w] - T[i - w]) * 0.5; else if (D) gy = T[i + w] - T[i]; else if (U) gy = T[i] - T[i - w];
    return [gx, gy]; };
  const r2 = r * r;
  const fill = (x, y) => {
    const i = y * w + x, [tx, ty] = gradT(x, y), acc = [0, 0, 0, 0]; let sw = 0;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const qx = x + dx, qy = y + dy; if (!ok(qx, qy) || dx * dx + dy * dy > r2) continue;
      const q = qy * w + qx; if (f[q] === INSIDE || q === i) continue;
      const rx = -dx, ry = -dy, l2 = rx * rx + ry * ry, l = Math.sqrt(l2);
      const dir = Math.abs((rx * tx + ry * ty) / l) + 1e-6, dst = 1 / (l2 * l), lev = 1 / (1 + Math.abs(T[q] - T[i])), wq = dir * dst * lev;
      const kn = (j) => !mask[j], qK = kn(q), qL = qK && qx > 0 && kn(q - 1), qR = qK && qx < w - 1 && kn(q + 1), qU = qK && qy > 0 && kn(q - w), qD = qK && qy < h - 1 && kn(q + w);
      for (let c = 0; c < 4; c++) {
        const v = px[q * 4 + c];
        const gx = qL && qR ? (px[(q + 1) * 4 + c] - px[(q - 1) * 4 + c]) * 0.5 : qR ? px[(q + 1) * 4 + c] - v : qL ? v - px[(q - 1) * 4 + c] : 0;
        const gy = qU && qD ? (px[(q + w) * 4 + c] - px[(q - w) * 4 + c]) * 0.5 : qD ? px[(q + w) * 4 + c] - v : qU ? v - px[(q - w) * 4 + c] : 0;
        acc[c] += wq * (v + gx * rx + gy * ry);
      }
      sw += wq;
    }
    if (sw > 0) for (let c = 0; c < 4; c++) px[i * 4 + c] = Math.max(0, Math.min(255, Math.round(acc[c] / sw)));
  };
  while (hv.length) {
    const i = pop(); if (f[i] === KNOWN) continue; f[i] = KNOWN;
    const x = i % w, y = (i - x) / w;
    for (const [nx, ny] of [[x - 1, y], [x, y - 1], [x + 1, y], [x, y + 1]]) {
      if (!ok(nx, ny)) continue; const j = ny * w + nx; if (f[j] === KNOWN) continue;
      if (f[j] === INSIDE) { f[j] = BAND; fill(nx, ny); }
      const t = Math.min(solve(ok(nx, ny - 1) ? j - w : j, ok(nx - 1, ny) ? j - 1 : j), solve(ok(nx + 1, ny) ? j + 1 : j, ok(nx, ny - 1) ? j - w : j), solve(ok(nx - 1, ny) ? j - 1 : j, ok(nx, ny + 1) ? j + w : j), solve(ok(nx + 1, ny) ? j + 1 : j, ok(nx, ny + 1) ? j + w : j));
      T[j] = t; push(t, j);
    }
  }
}
function patchInpaint(px, w, h, mask, range) {
  const P = 3, shrink = (L) => {
    const nw = (L.w + 1) >> 1, nh = (L.h + 1) >> 1, c = new Float32Array(nw * nh * 3), m = new Uint8Array(nw * nh);
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
      const acc = [0, 0, 0]; let n = 0;
      for (let k = 0; k < 4; k++) {
        const q = Math.min(L.h - 1, y * 2 + (k >> 1)) * L.w + Math.min(L.w - 1, x * 2 + (k & 1));
        if (L.m[q]) { m[y * nw + x] = 1; continue; }
        for (let j = 0; j < 3; j++) acc[j] += L.c[q * 3 + j];
        n++;
      }
      if (n) for (let j = 0; j < 3; j++) c[(y * nw + x) * 3 + j] = acc[j] / n;
    }
    return { w: nw, h: nh, c, m, r: L.r / 2 };
  };
  const base = { w, h, c: new Float32Array(w * h * 3), m: mask, r: range };
  for (let i = 0; i < w * h; i++) for (let j = 0; j < 3; j++) base.c[i * 3 + j] = px[i * 4 + j];
  const pyr = [base];
  for (let L = base; Math.min(L.w, L.h) > 32 && L.m.some((v) => v); ) { L = shrink(L); pyr.push(L); }
  let seed = 12345, prev = null;
  const rnd = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
  for (let lv = pyr.length - 1; lv >= 0; lv--) {
    const { w: W, h: H, c, m, r } = pyr[lv], N = W * H;
    const dist = new Float32Array(N).map((_, i) => (m[i] ? 0 : 1e9));
    const relax = (i, x, y, dx, dy, d) => { const a = x + dx, b = y + dy; if (a >= 0 && b >= 0 && a < W && b < H) dist[i] = Math.min(dist[i], dist[b * W + a] + d); };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; relax(i, x, y, -1, 0, 1); relax(i, x, y, 0, -1, 1); relax(i, x, y, -1, -1, 1.414); relax(i, x, y, 1, -1, 1.414); }
    for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) { const i = y * W + x; relax(i, x, y, 1, 0, 1); relax(i, x, y, 0, 1, 1); relax(i, x, y, 1, 1, 1.414); relax(i, x, y, -1, 1, 1.414); }
    const ok = new Uint8Array(N), targets = [];
    let src = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let hit = false;
      for (let dy = -P; dy <= P && !hit; dy++) for (let dx = -P; dx <= P; dx++) { const a = x + dx, b = y + dy; if (a >= 0 && b >= 0 && a < W && b < H && m[b * W + a]) { hit = true; break; } }
      if (hit) targets.push(y * W + x);
      else if (x >= P && y >= P && x < W - P && y < H - P) src.push(y * W + x);
    }
    const near = src.filter((i) => dist[i] <= Math.max(r, P + 2));
    if (near.length) src = near;
    if (!src.length) continue;
    for (const i of src) ok[i] = 1;
    if (prev) {
      for (let i = 0; i < N; i++) if (m[i]) {
        const x = i % W, y = (i - x) / W, q = Math.min(prev.h - 1, y >> 1) * prev.w + Math.min(prev.w - 1, x >> 1);
        for (let j = 0; j < 3; j++) c[i * 3 + j] = prev.c[q * 3 + j];
      }
    } else {
      const tmp = new Uint8ClampedArray(N * 4);
      for (let i = 0; i < N; i++) { for (let j = 0; j < 3; j++) tmp[i * 4 + j] = c[i * 3 + j]; tmp[i * 4 + 3] = 255; }
      teleaInpaint(tmp, W, H, m, 5);
      for (let i = 0; i < N; i++) if (m[i]) for (let j = 0; j < 3; j++) c[i * 3 + j] = tmp[i * 4 + j];
    }
    const nnf = new Int32Array(N).fill(-1), cost = new Float32Array(N);
    const diff = (t, s0, best) => {
      const tx = t % W, ty = (t - tx) / W;
      let sum = 0, n = 0;
      for (let dy = -P; dy <= P; dy++) {
        if (ty + dy < 0 || ty + dy >= H) continue;
        for (let dx = -P; dx <= P; dx++) {
          if (tx + dx < 0 || tx + dx >= W) continue;
          const a = (t + dy * W + dx) * 3, b = (s0 + dy * W + dx) * 3;
          const d0 = c[a] - c[b], d1 = c[a + 1] - c[b + 1], d2 = c[a + 2] - c[b + 2];
          sum += d0 * d0 + d1 * d1 + d2 * d2; n++;
        }
        if (sum > best * 49) return Infinity;
      }
      return sum / n;
    };
    const attempt = (t, s0) => {
      if (s0 < 0 || s0 >= N || !ok[s0]) return;
      const d = diff(t, s0, cost[t]);
      if (d < cost[t]) { cost[t] = d; nnf[t] = s0; }
    };
    for (const t of targets) {
      const x = t % W, y = (t - x) / W;
      let s0 = prev ? prev.nnf[Math.min(prev.h - 1, y >> 1) * prev.w + Math.min(prev.w - 1, x >> 1)] : -1;
      if (s0 >= 0) s0 = Math.floor(s0 / prev.w) * 2 * W + (s0 % prev.w) * 2 + (y & 1) * W + (x & 1);
      nnf[t] = s0 >= 0 && s0 < N && ok[s0] ? s0 : src[rnd(src.length)];
    }
    const rounds = lv === 0 ? 3 : 6;
    for (let em = 0; em < rounds; em++) {
      for (const t of targets) cost[t] = diff(t, nnf[t], Infinity);
      for (let it = 0; it < 3; it++) {
        const step = it % 2 ? -1 : 1;
        for (let k = 0; k < targets.length; k++) {
          const t = targets[step > 0 ? k : targets.length - 1 - k];
          if (nnf[t - step] >= 0) attempt(t, nnf[t - step] + step);
          if (nnf[t - step * W] >= 0) attempt(t, nnf[t - step * W] + step * W);
          for (let rad = Math.max(W, H); rad >= 1; rad >>= 1) attempt(t, nnf[t] + (rnd(rad * 2 + 1) - rad) * W + rnd(rad * 2 + 1) - rad);
          attempt(t, src[rnd(src.length)]);
        }
      }
      const acc = new Float32Array(N * 3), sw = new Float32Array(N);
      for (const t of targets) {
        const tx = t % W, ty = (t - tx) / W, wt = Math.exp(-cost[t] / 600) + 1e-6;
        for (let dy = -P; dy <= P; dy++) for (let dx = -P; dx <= P; dx++) {
          const a = tx + dx, b = ty + dy, q = b * W + a;
          if (a < 0 || b < 0 || a >= W || b >= H || !m[q]) continue;
          const from = (nnf[t] + dy * W + dx) * 3;
          for (let j = 0; j < 3; j++) acc[q * 3 + j] += wt * c[from + j];
          sw[q] += wt;
        }
      }
      for (let i = 0; i < N; i++) if (m[i] && sw[i]) for (let j = 0; j < 3; j++) c[i * 3 + j] = acc[i * 3 + j] / sw[i];
    }
    prev = { w: W, h: H, c, nnf };
  }
  for (let i = 0; i < w * h; i++) if (mask[i]) for (let j = 0; j < 3; j++) px[i * 4 + j] = Math.round(base.c[i * 3 + j]);
}
async function runBasicRemove(btn) {
  const box = paintBox(); if (!box) return;
  const W = st.img.width, H = st.img.height, r = 5, grow = 2, patch = $('[data-c="rmfill"]').value === "patch", range = num("rmrange"), m0 = grow + (patch ? range + 8 : r + 2);
  const x0 = Math.max(0, box.x0 - m0), y0 = Math.max(0, box.y0 - m0), x1 = Math.min(W, box.x1 + m0), y1 = Math.min(H, box.y1 + m0), w = x1 - x0, h = y1 - y0;
  if (w <= 0 || h <= 0) return;
  busy(T("塗った所を埋めています…")); await new Promise((res) => setTimeout(res, 30));
  try {
    const img = st.img.getContext("2d").getImageData(x0, y0, w, h), pm = st.paint.getContext("2d").getImageData(x0, y0, w, h).data, mask = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) if (pm[i * 4 + 3] > 8) mask[i] = 1;
    for (let g = 0; g < grow; g++) { const m2 = mask.slice(); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (mask[i]) continue; if ((x > 0 && mask[i - 1]) || (x < w - 1 && mask[i + 1]) || (y > 0 && mask[i - w]) || (y < h - 1 && mask[i + w])) m2[i] = 1; } mask.set(m2); }
    if (patch) patchInpaint(img.data, w, h, mask, range);
    else teleaInpaint(img.data, w, h, mask, r);
    pushUndo(); endBg();
    const c = canvasOf(W, H), g = c.getContext("2d"); g.drawImage(st.img, 0, 0); g.putImageData(img, x0, y0); st.img = c;
    clearPaint(); refresh();
    ctx.notify(T("塗った所を、まわりに合わせて埋めました"), "info", btn, { toast: false });
  } finally { busy(""); refresh(); }
}
async function runRemove(btn) {
  if (!st.img || st.busy) return;
  if (activeImg()?.locked) { ctx.notify(T("この画像はロック中です(ロック解除すると使えます)"), "error"); return; }
  const box = paintBox();
  if (!box) { ctx.notify("先に、消したい部分を「修正ブラシ」の「🖌 塗る」で塗ってください。", "error", btn); return; }
  if (st.rmMethod === "basic") return runBasicRemove(btn);
  if (st.rmMethod === "lama") return runLama(btn);
  const lists = rmLists();
  const guide = $('[data-c="rmguide"]');
  const missing = Object.keys(RM).filter((k) => !lists[k].length).map((k) => ({ key: k, label: RM_LABEL[k], name: RM[k].rec, kind: RM[k].kind }));
  if (missing.length) {
    showFileGuide(guide, missing, "オブジェクトを除去するには、次のファイルが必要です。入れたら、生成パネルの 🔄 を押してください(ComfyUI 本体の機能だけで動くので、追加のインストールはいりません)。");
    return;
  }
  const pick = (k) => $(`[data-rm="${k}"]`).value || lists[k][0];
  const job = jobStart("rm", T("オブジェクトを除去しています(AI)"));
  const bad = await brokenItems(Object.keys(RM).map((k) => ({ key: k, label: RM_LABEL[k], name: pick(k), kind: RM[k].kind })));
  if (bad.length) {
    jobEnd(false); busy(""); refresh();
    showFileGuide(guide, bad, "オブジェクト除去に使うファイルが壊れています。入れ直してから、もう一度押してください。");
    return;
  }
  guide.hidden = true;
  let out = null, ok = false;
  try {
    if (job.cancel) throw jobCancelled();
    jobStage(T("画像を送っています…"));
    const v = await uploadTemp(st.img, "rm_src.png");
    const mk = await uploadTemp(paintMaskCanvas(), "rm_mask.png");
    out = await ctx.runMini({
      1: { class_type: "LoadImage", inputs: { image: v } },
      2: { class_type: "CCAObjectRemove", inputs: {
        image: ["1", 0], x0: box.x0, y0: box.y0, x1: box.x1, y1: box.y1,
        unet_name: pick("unet"), clip_name: pick("clip"), vae_name: pick("vae"), lora_name: pick("lora"),
        lora_strength: num("rmstr"), steps: Math.round(num("rmsteps")), cfg: num("rmcfg"),
        seed: rmSeed(),
        mask: ["4", 0], area: $('[data-c="rmarea"]').value === "box" ? "box" : "paint",
        grow: Math.round(num("rmgrow")), feather: Math.round(num("rmfeather")), color_match: num("rmcolor") / 100, megapixels: num("rmmp"),
      } },
      4: { class_type: "LoadImageMask", inputs: { image: mk, channel: "red" } },
      3: { class_type: "PreviewImage", inputs: { images: ["2", 0] } },
    }, { onStatus: jobStatus, job });
    jobStage(T("結果を読み込んでいます…"));
    await applyRemoved(resultUrl(out, "3"), btn);
    ok = true;
  } catch (e) {
    jobFail(e, "オブジェクトを除去できませんでした", btn);
  } finally { tempCleanup(out); jobEnd(ok); busy(""); refresh(); }
}
async function runLama(btn) {
  const guide = $('[data-c="rmguide"]');
  const list = lamaList();
  if (!list.length) {
    showFileGuide(guide, [{ key: "lama", label: "オブジェクト除去モデル(LaMa)", name: LAMA.rec, kind: LAMA.kind }],
      "軽い方法でオブジェクトを除去するには、LaMa のモデル(big-lama.pt・約 200MB)が必要です。入れたら、下の「🔄 一覧を読み直す」を押してください(ComfyUI 本体の機能だけで動くので、追加のインストールはいりません)。");
    return;
  }
  const model = $('[data-c="lamamodel"]').value || list[0];
  const job = jobStart("lama", T("オブジェクトを除去しています(LaMa)"));
  const bad = await brokenItems([{ key: "lama", label: "オブジェクト除去モデル(LaMa)", name: model, kind: LAMA.kind }]);
  if (bad.length) {
    jobEnd(false); busy(""); refresh();
    showFileGuide(guide, bad, "オブジェクト除去モデルのファイルが壊れています。入れ直してから、もう一度押してください。");
    return;
  }
  guide.hidden = true;
  let out = null, ok = false;
  try {
    if (job.cancel) throw jobCancelled();
    jobStage(T("画像を送っています…"));
    const v = await uploadTemp(st.img, "rm_src.png");
    const mk = await uploadTemp(paintMaskCanvas(), "rm_mask.png");
    out = await ctx.runMini({
      1: { class_type: "LoadImage", inputs: { image: v } },
      2: { class_type: "LoadImageMask", inputs: { image: mk, channel: "red" } },
      3: { class_type: "CCALamaRemove", inputs: { image: ["1", 0], mask: ["2", 0], model_name: model, grow: Math.round(num("lamagrow")),
        max_side: Math.round(num("lamaside") / 8) * 8, feather: Math.round(num("lamafeather")), color_match: num("lamacolor") / 100 } },
      4: { class_type: "PreviewImage", inputs: { images: ["3", 0] } },
    }, { onStatus: jobStatus, job });
    jobStage(T("結果を読み込んでいます…"));
    await applyRemoved(resultUrl(out, "4"), btn);
    ok = true;
  } catch (e) {
    jobFail(e, "オブジェクトを除去できませんでした", btn);
  } finally { tempCleanup(out); jobEnd(ok); busy(""); refresh(); }
}
async function removeOnce() {
  if (!paintBox()) return;
  await runRemove($('[data-c="rm"]'));
  const u = st.undo, top = u.at(-1), below = u.at(-2);
  if (paintBox() || !top || top.paintOnly || !below?.paintOnly) return;
  const lp = top.layers.find((l) => l.id === top.aimg);
  if (lp?.paint) { lp.paint = canvasOf(lp.paint.width, lp.paint.height); lp.paint._dirty = true; }
  u.splice(u.length - 2, 1);
}
function clearPaint() {
  if (!st.img) return;
  st.paint = canvasOf(st.img.width, st.img.height);
  st.paint._dirty = true;
}

async function save(btn, fmt) {
  if (!st.layers.length) return null;
  const { blob, ext, name } = await exportBlob(fmt);
  const body = new FormData();
  body.append("image", blob, `edit.${ext}`);
  body.append("source", st.source || "image.png");
  body.append("ext", ext);
  if (String(st.out.name || "").trim()) body.append("name", name);
  const pre = ctx.outPrefix?.();
  if (pre != null) body.append("prefix", pre);
  const r = await api.fetchApi("/cca_generator/imgedit/save", { method: "POST", body });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(j.error || `${r.status}`);
  st.saved = ext === "pdf" || ext === "svg" ? null : j;
  st.dirty = false;
  refresh();
  if (ext !== "pdf" && ext !== "svg") ctx.onSaved?.(j);
  ctx.notify(`保存しました: ${j.path}`, "info", btn, { sticky: true, file: { filename: j.filename, subfolder: j.subfolder || "", type: j.type || "output" } });
  return j;
}
async function copyToClipboard() {
  if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") throw new Error(T("このブラウザでは画像をクリップボードにコピーできません(https か localhost で開いてください)"));
  const c = renderComposite();
  const blob = new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error(T("画像を作れませんでした")))), "image/png"));
  await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
}
async function download() {
  let out;
  try { out = await exportBlob(); } finally { if (st.busy) busy(""); }
  const { blob, ext, name } = out, a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${name}.${ext}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

function bind() {
  const cv = $(".stage > canvas");
  const stage = $(".stage");
  keepInPlace(stage);
  const caretMoved = (e) => { if (e.target?.dataset?.c === "tedit" || e.target?.dataset?.k === "text") setTimeout(followCaret, 0); };
  for (const k of ["input", "compositionupdate"]) ui.addEventListener(k, caretMoved);
  window.addEventListener("keydown", (e) => { if (/^(Arrow|Home$|End$|Page)/.test(e.key) && ui.contains(e.target)) caretMoved(e); }, true);
  $('[data-c="close"]').onclick = () => close();
  $('[data-c="hsave"]').onclick = (e) => histSave(false, e.currentTarget);
  $('[data-c="hist"]').onclick = () => histList();
  $('[data-c="undo"]').onclick = () => undo();
  $('[data-c="redo"]').onclick = () => redo();
  $('[data-c="save"]').onclick = async (e) => {
    const b = e.currentTarget;
    try { busy("保存しています…"); await save(b); } catch (err) { ctx.notify(`保存できませんでした: ${err.message}`, "error", b); } finally { busy(""); refresh(); }
  };
  $('[data-c="download"]').onclick = async (e) => {
    try { await download(); } catch (err) { ctx.notify(`ダウンロードできませんでした: ${err.message}`, "error", e.currentTarget); }
  };
  $('[data-c="copyimg"]').onclick = async (e) => {
    const b = e.currentTarget;
    try { await copyToClipboard(); ctx.notify(T("クリップボードにコピーしました"), "info", b); }
    catch (err) { ctx.notify(`${T("クリップボードにコピーできませんでした")}: ${err.message}`, "error", b); }
  };
  mirrorButtons($('[data-c="outbtns"]'), ["save", "download", "copyimg"].map((k) => $(`[data-c="${k}"]`)));
  $('[data-c="apply"]').onclick = async (e) => {
    const b = e.currentTarget;
    try {
      busy("適用しています…");
      const { blob } = await exportBlob("png");
      // the layers are kept in the history too, so that the picture can be edited again with its layers
      const item = await histSave(false, null, st.applyHist);
      if (item?.id) st.applyHist = item.id;
      await ctx.applyImage(blob, st.applyHist || "");
      st.dirty = false;
      busy("");
      close(true);
    } catch (err) { ctx.notify(`適用できませんでした: ${err.message}`, "error", b); } finally { busy(""); }
  };
  $('[data-c="use"]').onclick = async (e) => {
    const b = e.currentTarget;
    try {
      busy("保存しています…");
      const j = st.saved && !st.dirty ? st.saved : await save(b, st.out.fmt === "pdf" || st.out.fmt === "svg" ? "png" : undefined);
      await ctx.useAsImage1(j.value);
      ctx.notify("編集した画像を入力画像1にしました", "info");
      busy("");
      close(true);
    } catch (err) { ctx.notify(`入力画像1にできませんでした: ${err.message}`, "error", b); } finally { busy(""); }
  };
  attachDroppers(ui, (put) => {
    canvasPick(put);
  });
  {
    const box = $('[data-c="adjbox"]');
    let raf = 0;
    bindAdjPanel(box, {
      get: adjTarget,
      apply: (fn, ph) => {
        const L = adjTarget();
        if (!L) return;
        if (L.locked) { lockedNotify(); return; }
        if (ph.start) { endBg(); pushUndo(true); }
        st.adjFast = !ph.end;
        fn(L);
        st.dirty = true;
        if (ph.end) { cancelAnimationFrame(raf); raf = 0; refresh(); }
        else if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw([L]); });
      },
      stats: () => { const L = adjTarget(); return L ? adjStats(L.cv) : null; },
      after: () => { delete box.dataset.sig; renderAdj(); },
    });
  }
  {
    const sel = $('[data-c="vbg"]'), col = $('[data-c="vbgc"]');
    const sync = () => { const v = viewBg(); sel.value = v.mode; col.value = v.color; col.hidden = v.mode !== "color"; };
    sync();
    const put = () => { setViewBg({ mode: sel.value, color: col.value }); sync(); draw(); };
    sel.onchange = put; col.oninput = put;
  }
  const pickFile = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = `image/*,${PDF_ACCEPT}`;
    input.onchange = () => openFile(input.files?.[0]);
    input.click();
  };
  $('[data-c="placerf"]').onclick = async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    try { await ctx.refreshChoices?.(); fillPick(); } finally { b.disabled = false; }
  };
  $('[data-c="placepick"]').onchange = async (e) => {
    const v = e.target.value;
    e.target.value = "";
    if (!v) return;
    try { busy("読み込み中…"); if (st.layers.length) await placeValue(v); else await openValue(v); } catch (err) { ctx.notify(err.message, "error", e.target); } finally { busy(""); }
  };
  $('[data-c="placeup"]').onclick = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = `image/*,${PDF_ACCEPT},.zip`;
    input.multiple = true;
    input.onchange = async () => { for (const f of [...(input.files || [])]) await placeFile(f); };
    input.click();
  };
  $('[data-c="ccaout"]').onclick = (e) => saveProject(e.currentTarget);
  $('[data-c="libgrid"]').addEventListener("dragstart", (e) => {
    const v = e.target.dataset?.v;
    if (v) { e.dataTransfer.setData("application/x-cca-lib", v); e.dataTransfer.effectAllowed = "copy"; }
  });
  const ly = $('[data-c="lylist"]');
  ly.addEventListener("click", (e) => {
    const v = e.target.closest("[data-lv]");
    if (v) {
      const l = st.layers.find((x) => x.id === Number(v.dataset.lv));
      if (l) { pushUndo(true); l.hidden = !l.hidden; st.dirty = true; refresh(); }
      return;
    }
    const row = e.target.closest("[data-lid]");
    if (!row) return;
    const l = st.layers.find((x) => x.id === Number(row.dataset.lid));
    if (e.shiftKey || e.ctrlKey || e.metaKey) { toggleSelect(l); refresh(); return; }
    selectLayer(l);
    if (l?.kind === "text" && !["text", "select"].includes(st.tool)) st.tool = "select";
    if (l?.kind === "image" && st.tool === "text") st.tool = "select";
    refresh();
  });
  let dragId = null;
  ly.addEventListener("dragstart", (e) => { const row = e.target.closest("[data-lid]"); if (!row) return; dragId = Number(row.dataset.lid); e.dataTransfer.setData("text/plain", "cca-layer"); e.dataTransfer.effectAllowed = "move"; });
  ly.addEventListener("dragover", (e) => {
    const row = e.target.closest("[data-lid]");
    if (dragId == null || !row) return;
    e.preventDefault();
    e.stopPropagation();
    const r = row.getBoundingClientRect(), before = e.clientY < r.top + r.height / 2;
    for (const x of ly.querySelectorAll(".dropb,.dropa")) x.classList.remove("dropb", "dropa");
    row.classList.add(before ? "dropb" : "dropa");
  });
  ly.addEventListener("drop", (e) => {
    const row = e.target.closest("[data-lid]");
    if (dragId == null || !row) return;
    e.preventDefault();
    e.stopPropagation();
    const r = row.getBoundingClientRect(), before = e.clientY < r.top + r.height / 2;
    moveLayer(dragId, Number(row.dataset.lid), !before);
    dragId = null;
  });
  ly.addEventListener("dragend", () => { dragId = null; for (const x of ly.querySelectorAll(".dropb,.dropa")) x.classList.remove("dropb", "dropa"); });
  for (const b of $$("[data-lo]")) b.onclick = () => layerOp(b.dataset.lo);
  const cvs = $('[data-c="cvsec"]');
  cvs.addEventListener("input", onCanvasUi);
  cvs.addEventListener("change", (e) => { if (e.target.tagName === "SELECT") onCanvasUi(e); });
  cvs.addEventListener("click", (e) => { const b = e.target.closest("[data-ca]"); if (b) canvasAction(b.dataset.ca); });
  $('[data-c="cbox"]').addEventListener("pointerdown", (e) => startCropDrag(e));
  $('[data-c="lcbox"]').addEventListener("pointerdown", (e) => startLayerCropDrag(e));
  const os = $('[data-c="outsec"]');
  os.addEventListener("input", onOutInput);
  os.addEventListener("change", onOutInput);
  loadOut();
  const li = $('[data-c="lyinsp"]');
  li.addEventListener("input", onLayerInput);
  li.addEventListener("change", (e) => { if (e.target.type === "checkbox") onLayerInput(e); });
  li.addEventListener("focusin", () => { st.lyEditEl = null; });
  $('[data-c="lyclip"]').addEventListener("change", onClipInput);
  li.addEventListener("click", (e) => { const b = e.target.closest("[data-la]"); if (b) { b.focus(); layerAction(b.dataset.la); } });
  li.addEventListener("click", (e) => { const b = e.target.closest("[data-ga]"); if (b && !b.disabled) gradAction(b.dataset.ga, Number(b.dataset.i), e); });
  // スウォッチの整理: ドラッグで場所を移動する
  li.addEventListener("dragstart", (e) => { const t = e.target.closest?.("[data-swi]"); if (!t) return; e.dataTransfer.setData("text/x-cca-swatch", t.dataset.swi); e.dataTransfer.effectAllowed = "move"; });
  li.addEventListener("dragover", (e) => { if (e.target.closest?.("[data-swi]") && e.dataTransfer.types.includes("text/x-cca-swatch")) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; } });
  li.addEventListener("drop", (e) => {
    const t = e.target.closest?.("[data-swi]"), from = Number(e.dataTransfer.getData("text/x-cca-swatch"));
    if (!t || !Number.isInteger(from)) return;
    e.preventDefault();
    const r = t.getBoundingClientRect(), to0 = Number(t.dataset.swi) + (e.clientX > r.left + r.width / 2 ? 1 : 0);
    const sw = swatches(), [it] = sw.splice(from, 1), to = to0 > from ? to0 - 1 : to0;
    if (!it || to === from) return;
    sw.splice(to, 0, it); saveSwatches(sw); reInsp();
  });
  $('[data-c="ibox"]').addEventListener("pointerdown", (e) => {
    if (!e.target.dataset?.h) {
      const r = $(".stage > canvas").getBoundingClientRect();
      const hit = layerAt(e.clientX - r.left, e.clientY - r.top);
      if (hit && (e.shiftKey || e.ctrlKey || e.metaKey)) { e.preventDefault(); toggleSelect(hit); refresh(); return; }
      if (hit && !selList().includes(hit)) { selectLayer(hit); refresh(); if (isMulti()) startMultiDrag(e); else if (hit.kind === "text") startTextDrag(e); else startImageDrag(e); return; }
    }
    startImageDrag(e);
  });
  $('[data-c="empty"]').onclick = pickFile;
  for (const b of $$("[data-tool]")) b.onclick = () => { st.tool = st.tool === b.dataset.tool ? "select" : b.dataset.tool; refreshTool(); draw(); };
  for (const b of $$("[data-shape]")) b.onclick = () => {
    if (st.tool === "shape" && st.shapeType === b.dataset.shape) st.tool = "select";
    else { st.tool = "shape"; st.shapeType = b.dataset.shape; }
    refreshTool(); draw();
  };
  const pair = (k, fn) => {
    const r = $(`[data-c="${k}"]`), n = $(`[data-n="${k}"]`);
    if (!r || !n) return; // この版の画面に無いつまみは飛ばす(ここで止まると、後ろの準備が全部飛ぶ)
    r.oninput = () => { n.value = r.value; fn(Number(r.value)); };
    n.oninput = () => { if (n.value === "" || Number.isNaN(Number(n.value))) return; r.value = n.value; fn(Number(n.value)); };
  };
  pair("brush", (v) => { st.brush = Math.max(1, v); const rb = $('[data-c="rmbrush"]'); if (rb && rb !== document.activeElement) rb.value = st.brush; draw(); });
  $('[data-c="rmbrush"]').oninput = (e) => {
    const v = Number(e.target.value);
    if (!v) return;
    st.brush = clamp(v, 2, 400);
    $('[data-c="brush"]').value = st.brush; $('[data-n="brush"]').value = st.brush;
    draw();
  };
  pair("balpha", (v) => { st.balpha = clamp(v, 1, 100); });
  pair("bhard", (v) => { st.bhard = clamp(v, 0, 100); });
  brushPanel = setupBrushPanel($('[data-c="bpanel"]'), { onChange: () => draw() });
  for (const b of $$("[data-pm]")) b.onclick = () => setPaintMode(b.dataset.pm);
  for (const k of ["bcolor", "bcolor2"]) $(`[data-c="${k}"]`).oninput = (e) => { setBrushColor(e.target.value); toBrush(); };
  try { const o = JSON.parse(localStorage.getItem("cca_generator.imgedit.pen") || "null"); if (o) { st.pen = !!o.pen; st.penWhat = ["both", "size", "alpha"].includes(o.what) ? o.what : "both"; } } catch { }
  const penSave = () => { try { localStorage.setItem("cca_generator.imgedit.pen", JSON.stringify({ pen: st.pen, what: st.penWhat })); } catch { } };
  $('[data-c="pen"]').checked = st.pen;
  $('[data-c="penwhat"]').value = st.penWhat;
  $('[data-c="pen"]').onchange = (e) => { st.pen = e.target.checked; penSave(); };
  $('[data-c="penwhat"]').onchange = (e) => { st.penWhat = e.target.value; penSave(); };
  $('[data-c="newlayer"]').onclick = () => {
    if (!(st.W > 0 && st.H > 0)) { st.W = BLANK_SIZE; st.H = BLANK_SIZE; }
    endBg();
    pushUndo(true);
    const L = imageLayer(canvasOf(st.W, st.H), T("お絵描き"), st.W / 2, st.H / 2, st.W, st.H);
    st.layers.push(L);
    st.aimg = L.id; st.isel = L.id; st.tsel = null;
    st.dirty = true;
    refresh();
    ctx.notify(T("透明なレイヤーを追加しました(ここに描きます)"), "info");
  };
  pair("rmrange", () => {});
  pair("mzsize", (v) => { st.mzsize = clamp(v, 2, 200); mzRefresh(); });
  pair("palpha", (v) => { st.popt.alpha = clamp(v, 1, 100) / 100; });
  pair("pwidth", (v) => { st.popt.width = clamp(v, 1, 200); });
  pair("pfeather", (v) => { st.popt.feather = clamp(v, 0, 100); });
  $('[data-c="pcolor"]').oninput = (e) => { st.popt.color = e.target.value; };
  $('[data-c="pathin"]').onclick = () => pathErase(true);
  $('[data-c="pathcut"]').onclick = () => pathCut(true);
  $('[data-c="pathcopy"]').onclick = () => pathCut(false);
  $('[data-c="pathout"]').onclick = () => pathErase(false);
  $('[data-c="pathmzin"]').onclick = () => pathMosaic(true);
  $('[data-c="pathmzout"]').onclick = () => pathMosaic(false);
  $('[data-c="pathselin"]').onclick = () => pathSelect("in");
  $('[data-c="pathselout"]').onclick = () => pathSelect("out");
  $('[data-c="pathfill"]').onclick = () => pathShape(true);
  $('[data-c="pathline"]').onclick = () => pathShape(false);
  $('[data-c="pathback"]').onclick = () => pathBack();
  $('[data-c="pathclear"]').onclick = () => { pathSnap(); st.path = null; st.extra = []; draw(); };
  $('[data-c="mzmode"]').onchange = (e) => { st.mzmode = e.target.value === "blur" ? "blur" : "pixel"; refreshTool(); mzRefresh(); };
  const wandBoxes = $$("[data-wand]");
  const setTol = (v) => {
    st.tol = v;
    for (const b of wandBoxes) for (const e of [b.querySelector('[data-c="tol"]'), b.querySelector('[data-n="tol"]')]) if (e !== document.activeElement) e.value = v;
  };
  for (const b of wandBoxes) {
    const r = b.querySelector('[data-c="tol"]'), n = b.querySelector('[data-n="tol"]');
    r.oninput = () => { n.value = r.value; setTol(Number(r.value)); };
    n.oninput = () => { if (n.value === "" || Number.isNaN(Number(n.value))) return; r.value = n.value; setTol(Number(n.value)); };
    b.querySelector('[data-c="contig"]').onchange = (e) => {
      st.contig = e.target.checked;
      for (const o of wandBoxes) o.querySelector('[data-c="contig"]').checked = st.contig;
    };
  }
  for (const k of ["thr", "grow", "feather"]) pair(k, (v) => { st.bgp[k] = v; scheduleBg(); });
  for (const k of ["rmstr", "rmsteps", "rmcfg", "rmmp", "rmgrow", "rmfeather", "rmcolor"]) pair(k, () => rmSave());
  for (const k of ["rmseed", "rmarea"]) $(`[data-c="${k}"]`).onchange = () => rmSave();
  rmLoad();
  $('[data-c="bg"]').onclick = (e) => autoBg(e.currentTarget);
  $('[data-c="wm"]').onclick = (e) => addWatermark(e.currentTarget);
  $('[data-c="snap"]').onclick = () => setSnap(!st.snap);
  sideSplitter($(".main"), "imgedit", $(".side"));
    { const main = $(".main"), mb = $('[data-c="mnbtn"]'), tb = $('[data-c="mntabs"]');
      if (main && mb && tb) {
        // phone layout: drag the bar above the menu to give it any height
        const sp = document.createElement("div"), side = $(".side"), LSH = "cca_generator.sideh.imgedit";
        sp.className = "mnsplit";
        main.insertBefore(sp, side);
        const setH = (h) => main.style.setProperty("--sideh", `${Math.round(h)}px`);
        try { const h = Number(localStorage.getItem(LSH)); if (h > 0) setH(h); } catch { }
        sp.onpointerdown = (e) => {
          e.preventDefault();
          sp.setPointerCapture(e.pointerId);
          const y0 = e.clientY, h0 = side.getBoundingClientRect().height;
          sp.onpointermove = (ev) => {
            setH(Math.max(0, Math.min(h0 + y0 - ev.clientY, main.clientHeight - sp.offsetHeight)));
            try { draw(); } catch { }
          };
          sp.onpointerup = sp.onpointercancel = () => {
            sp.onpointermove = sp.onpointerup = sp.onpointercancel = null;
            try { localStorage.setItem(LSH, String(Math.round(side.getBoundingClientRect().height))); } catch { }
          };
        };
        const seen = {}, seenBox = $(".side"), keepSeen = () => { if (seenBox?.clientHeight) seen[main.dataset.tab] = seenBox.scrollTop; }, showSeen = () => { if (seenBox?.clientHeight) seenBox.scrollTop = seen[main.dataset.tab] || 0; }; // 閉じて開き直しても、前に見ていた所を出す
        const setTab = (t) => { keepSeen(); main.dataset.tab = t; for (const b of tb.children) b.classList.toggle("on", b.dataset.tab === t); showSeen(); };
        tb.onclick = (e) => { const b = e.target.closest("button[data-tab]"); if (b) setTab(b.dataset.tab); };
        const ma = $('[data-c="mnadd"]');
        for (const ev of ["pointerdown", "mousedown", "touchstart"]) for (const b of [mb, ma]) b.addEventListener(ev, (e) => e.stopPropagation());
        ma.onclick = (e) => { e.stopPropagation(); $('[data-c="placeup"]').click(); };
        $('[data-c="bcolor2"]').addEventListener("click", toBrush);
        mb.onclick = () => { keepSeen(); main.classList.toggle("mnopen"); showSeen(); mb.classList.toggle("on", main.classList.contains("mnopen")); requestAnimationFrame(() => { try { draw(); } catch { } }); };
        setTab("tools");
      } }
  sectionEditBar($('[data-c="secbar"]'), [setupSections($(".side"), { name: "imgedit" })], { main: $(".main"), name: "imgedit" });
  setupViewMode();
  setSnap(loadSnap());
  bindFrameHl($('[data-c="cvsec"]'), "cca_generator.imgedit.frame", (v) => { st.fhl = v; draw(); });
  $('[data-c="txadd"]').onclick = () => addText(0.5, 0.5);
  $('[data-c="txflat"]').onclick = () => flattenTexts();
  $('[data-c="tlist"]').addEventListener("click", (e) => { const b = e.target.closest("[data-tid]"); if (b) { st.tsel = Number(b.dataset.tid); st.isel = null; if (!["text", "select"].includes(st.tool)) st.tool = "text"; refresh(); } });
  const tx = $('[data-c="txinsp"]');
  tx.addEventListener("input", onTextInput);
  tx.addEventListener("change", (e) => { if (e.target.type === "checkbox") onTextInput(e); });
  tx.addEventListener("focusin", () => { st.tEditEl = null; });
  tx.addEventListener("click", (e) => { const b = e.target.closest("[data-ta]"); if (b) textAction(b.dataset.ta, b); });
  $('[data-c="tbox"]').addEventListener("pointerdown", (e) => {
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      const r = $(".stage > canvas").getBoundingClientRect();
      const hit = layerAt(e.clientX - r.left, e.clientY - r.top);
      if (hit) { e.preventDefault(); toggleSelect(hit); refresh(); }
      return;
    }
    startTextDrag(e);
    if (st.tool === "text") tapEdit(e, false); else if (e.pointerType !== "mouse") tapEdit(e, true);
  });
  $('[data-c="tbox"]').addEventListener("dblclick", (e) => {
    const t = selText();
    if (!t) return;
    if (t.locked) { lockedNotify(); return; }
    const r = $(".stage > canvas").getBoundingClientRect();
    beginTextEdit(t, textIndexAt(t, e.clientX - r.left, e.clientY - r.top));
  });
  const te = $('[data-c="tedit"]');
  te.addEventListener("input", onEditInput);
  te.addEventListener("compositionupdate", () => setTimeout(onEditInput, 0));
  te.addEventListener("blur", () => { setTimeout(() => { if (st.tedit != null && document.activeElement !== te) endTextEdit(); }, 0); });
  document.addEventListener("selectionchange", () => { if (ui?.classList.contains("open") && editSource()) { st.blink = true; draw(editLive()); } });
  ui.addEventListener("focusin", (e) => {
    if (isTextField(e.target) && e.target.dataset.c !== "tedit") e.target._ccaStart = e.target.value;
    if (e.target?.dataset?.k === "text") { blinkOn(true); draw(); }
  });
  ui.addEventListener("focusout", (e) => { if (e.target?.dataset?.k === "text") setTimeout(() => draw(), 0); });
  fontApi.onChange((info) => {
    fontEpoch++;
    if (!ui?.classList.contains("open")) return;
    holdBoxes();
    if (info.face) { draw(); return; }
    const t = selText();
    if (info.installed && t && !t.locked) { pushUndo(true); for (const o of [t, ...textMates(t)]) o.font = info.installed.key; }
    delete $('[data-c="txinsp"]').dataset.for;
    keepTyping($('[data-c="txinsp"]'), renderTextInsp);
    draw();
  });
  $('[data-c="rm"]').onclick = (e) => runRemove(e.currentTarget);
  $('[data-c="rmmethod"]').onchange = (e) => {
    st.rmMethod = ["flux", "basic"].includes(e.target.value) ? e.target.value : "lama";
    st.rmChosen = true;
    try { localStorage.setItem("cca_generator.imgedit.rmmethod", st.rmMethod); } catch { }
    $('[data-c="rmguide"]').hidden = true;
    refreshRmMethod();
  };
  $('[data-c="lamamodel"]').addEventListener("change", (e) => { e.target.dataset.user = "1"; });
  try { st.rmOnce = localStorage.getItem("cca_generator.imgedit.rmonce") === "1"; } catch { st.rmOnce = false; }
  $('[data-c="rmonce"]').checked = !!st.rmOnce;
  $('[data-c="rmonce"]').onchange = (e) => {
    st.rmOnce = e.target.checked;
    try { localStorage.setItem("cca_generator.imgedit.rmonce", st.rmOnce ? "1" : "0"); } catch { }
  };
  for (const k of ["lamagrow", "lamafeather", "lamacolor", "lamaside"]) pair(k, () => rmSave());
  refreshRmMethod();
  $('[data-c="maskcolor"]').value = maskColor();
  $('[data-c="maskcolor"]').oninput = (e) => { try { localStorage.setItem(MASK_COLOR_LS, e.target.value); } catch { } draw(); };
  $('[data-c="rmclear"]').onclick = () => { if (!st.img || !paintBox()) return; pushUndo(false, true); clearPaint(); refresh(); };
  for (const k of Object.keys(RM)) $(`[data-rm="${k}"]`).addEventListener("change", (e) => { e.target.dataset.user = "1"; });
  $('[data-rm="unet"]').onchange = () => rmDefaults();

  const pos = (e) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  cv.addEventListener("contextmenu", (e) => e.preventDefault());
  cv.parentElement.addEventListener("pointerdown", (e) => {
    if (!e.altKey || e.button !== 0 || e.pointerType === "touch" || st.tool !== "select" || st.space || st.crop || st.lcrop || st.busy || !st.layers.length || !e.target.closest("canvas, .obox, .tbox")) return;
    e.preventDefault(); e.stopPropagation();
    if (st.tedit != null) endTextEdit();
    if (document.activeElement && ui.contains(document.activeElement) && document.activeElement !== ui) document.activeElement.blur();
    ui.focus({ preventScroll: true });
    startAreaSelect(e, e.currentTarget);
  }, true);
  clone = initClone({ st, $, cv, draw, refreshTool, pushUndo, endBg, activeImg, notify: (m) => ctx.notify(T(m), "info") });
  cv.addEventListener("pointerdown", (e) => {
    if (document.activeElement && ui.contains(document.activeElement) && document.activeElement !== ui) document.activeElement.blur();
    ui.focus({ preventScroll: true });
    if (!st.layers.length || st.busy) return;
    const p = pos(e);
    if (st.tedit != null) { if (e.button === 0 && editPointer(e, p.x, p.y)) return; endTextEdit(); }
    cv.setPointerCapture(e.pointerId);
    if (e.button === 2 || e.button === 1 || panning()) {
      st.drag = { mode: "pan", last: p };
      cv.style.cursor = "grabbing";
      return;
    }
    const penTip = e.pointerType === "pen" && (e.button === 5 || (e.buttons & 32) !== 0);
    st._penTip = penTip && st.tool === "paint";
    if (e.button !== 0 && !st._penTip) return;
    if (st.lcrop) return;
    if (st.tool === "path") { pathDown(p, e); draw(); return; }
    if (st.tool === "msrect" || st.tool === "msell") { marqDown(p, e); draw(); return; }
    if (st.tool === "shape") { startShapeDraw(p); draw(); return; }
    if (st.tool === "select") {
      const hit = layerAt(p.x, p.y);
      if (!hit && !(e.shiftKey || e.ctrlKey || e.metaKey)) {
        const d0 = toDoc(p.x, p.y);
        if (d0.x < 0 || d0.y < 0 || d0.x >= st.W || d0.y >= st.H) {
          selectLayer(null); refresh();
          st.drag = { mode: "pan", last: p };
          cv.style.cursor = "grabbing";
          return;
        }
      }
      if (e.shiftKey || e.ctrlKey || e.metaKey) { if (hit) { toggleSelect(hit); refresh(); } return; }
      if (hit && isMulti() && selList().includes(hit)) { startMultiDrag(e); return; }
      selectLayer(hit);
      refresh();
      if (isMulti()) startMultiDrag(e);
      else if (hit?.kind === "text") { startTextDrag(e); if (e.pointerType !== "mouse") tapEdit(e, true); } else if (hit) startImageDrag(e);
      return;
    }
    if (st.tool === "text") {
      const hit = textAt(p.x, p.y), d = toDoc(p.x, p.y);
      if (hit) { st.tsel = hit.id; st.isel = null; refresh(); startTextDrag(e); tapEdit(e, false); }
      else if (d.x >= 0 && d.y >= 0 && d.x <= st.W && d.y <= st.H) addText(r3(d.x / st.W), r3(d.y / st.H));
      else { st.tsel = null; refresh(); }
      return;
    }
    const A = activeImg();
    if (A?.locked) { ctx.notify(T("この画像はロック中です(ロック解除すると使えます)"), "error"); return; }
    if (!A || A.hidden) { ctx.notify(T(A ? "作業中の画像が隠れています(一覧の 👁 で見せてください)" : "作業する画像を選んでください(「↖ 選択」で画像を押すか、「レイヤー」の一覧で選びます)"), "info"); return; }
    const q = toImg(p.x, p.y);
    if (clone.down(q, e)) return;
    if (st.tool === "wand") {
      endBg();
      if (wandAt(q.x, q.y)) refresh();
      return;
    }
    if (st.tool === "erase" || st.tool === "restore" || st.tool === "mosaic" || st.tool === "paint") { endBg(); pushUndo(); strokeBegin(); if (st.tool === "paint" && A.blank) delete A.blank; }
    if (st.tool === "remove" || st.tool === "rmerase") { pushUndo(false, true); st.paint._dirty = true; }
    st.drag = { mode: "brush", last: q, lp: penP(e) };
    dab(q.x, q.y, st.drag.lp);
    strokeApply();
    draw();
  });
  cv.addEventListener("pointermove", (e) => {
    const p = pos(e);
    st.mouse = p;
    updZoomv();
    if (!st.drag) { if (BRUSH_TOOLS.includes(st.tool) || clone.active() || (st.tool === "path" && st.path)) drawSoon([]); return; }
    if (st.drag.mode === "clone") {
      for (const ce of (e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e])) { const cp = ce === e ? p : pos(ce); clone.move(toImg(cp.x, cp.y)); }
    } else if (st.drag.mode === "pan") {
      st.view.px += p.x - st.drag.last.x; st.view.py += p.y - st.drag.last.y;
      st.drag.last = p;
    } else if (st.drag.mode === "shape") {
      moveShapeDraw(p, e);
    } else if (st.drag.mode === "marq") {
      marqMove(p, e);
    } else if (st.drag.mode === "pathsel") {
      const d = toDoc(p.x, p.y);
      for (const [j, x, y] of st.drag.org) { const q = st.path?.pts[j]; if (q) { q.x = r1(x + d.x - st.drag.x0); q.y = r1(y + d.y - st.drag.y0); } }
    } else if (st.drag.mode === "pathpt") {
      const d = toDoc(p.x, p.y), q = st.path?.pts[st.drag.i];
      if (q) { q.x = r1(d.x); q.y = r1(d.y); }
    } else if (st.drag.mode === "pathh") {
      const d = toDoc(p.x, p.y), q = st.path?.pts[st.drag.i];
      if (q) {
        const hv = [r1(d.x - q.x), r1(d.y - q.y)];
        q[st.drag.sd] = hv;
        if (!e.altKey) q[st.drag.sd === "hi" ? "ho" : "hi"] = [-hv[0], -hv[1]];
      }
    } else {
      for (const ce of (e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e])) {
        const cp = ce === e ? p : pos(ce), pr = penP(ce);
        let q = toImg(cp.x, cp.y);
        const E = st.stroke?.eng;
        if (!E) { strokePoints(st.drag.last, q, st.brush / 2, dab, st.drag.lp ?? 1, pr); st.drag.last = q; st.drag.lp = pr; continue; }
        if (st.tool !== "paint") { strokeTo(E, st.drag.last, { x: (st.drag.last.x + q.x) / 2, y: (st.drag.last.y + q.y) / 2 }, q, st.drag.lp ?? 1, pr); st.drag.last = q; st.drag.lp = pr; continue; }
        st.drag.raw = q; st.drag.rawP = pr;
        if (E.B.smooth > 0) {
          const L = st.drag.sm || st.drag.last, k = 1 - (clamp(E.B.smooth, 0, 100) / 100) * 0.92;
          q = st.drag.sm = { x: L.x + (q.x - L.x) * k, y: L.y + (q.y - L.y) * k };
        }
        const c = st.drag.ctrl || st.drag.last, m = { x: (c.x + q.x) / 2, y: (c.y + q.y) / 2 };
        strokeTo(E, st.drag.last, c, m, st.drag.lp ?? 1, pr);
        st.drag.last = m; st.drag.ctrl = q; st.drag.lp = pr;
      }
      strokeApply();
      if (st.tool === "remove" || st.tool === "rmerase") st.paint._dirty = true;
    }
    const dm = st.drag.mode, AL = activeImg();
    drawSoon(dm === "shape" ? [st.drag.L] : dm === "clone" || (dm === "brush" && st.tool !== "remove" && st.tool !== "rmerase") ? (AL ? [AL] : []) : []);
  });
  const end = () => {
    const once = st.drag?.mode === "brush" && st.tool === "remove" && (st.rmMethod === "lama" || st.rmMethod === "basic") && st.rmOnce;
    if (st.drag?.mode === "brush") {
      if (st.drag.raw && st.stroke?.eng) strokeTo(st.stroke.eng, st.drag.last, st.drag.ctrl || st.drag.last, st.drag.raw, st.drag.lp ?? 1, st.drag.rawP ?? 1);
      if (st.tool === "paint" && st.stroke?.eng && !st.stroke.erase) finishStroke(st.stroke.eng);
      strokeApply();
      const S = st.stroke;
      if (st.tool === "mosaic" && S?.eng?.buf && st.pxv !== S.pxv0) st.lastMz = { img: st.img, w: st.img.width, h: st.img.height, base: S.base, cov: S.eng.buf, pxv: st.pxv };
      st.stroke = null; refresh();
    }
    if (st.drag?.mode === "clone") { clone.end(); refresh(); }
    if (st.drag?.mode === "shape") endShapeDraw();
    if (st.drag?.mode === "marq" && st.path && st.path.pts.every((q) => Math.abs(q.x - st.path.pts[0].x) < 2 && Math.abs(q.y - st.path.pts[0].y) < 2)) st.path = null;
    st.drag = null;
    refreshTool();
    draw();
    if (once) removeOnce();
  };
  cv.addEventListener("pointerup", end);
  cv.addEventListener("dblclick", () => {
    if (st.tool === "path" && st.path && !st.path.closed && st.path.pts.length >= 3) { pathSnap(); st.path.closed = true; draw(); }
  });
  cv.addEventListener("pointercancel", end);
  cv.addEventListener("pointerleave", () => { st.mouse = null; drawSoon([]); });
  // タッチ: 2 本指でつまんで拡大・縮小し、指の真ん中の動きで画面を動かす(Pointer Events で 2 本の指を追う)。
  // 2 本目の指が触れたら、1 本目の指で始めていた操作は終える。マウス・ペンは今までどおり
  {
    const stage = $(".stage"), tp = new Map();
    let pinch = null;
    const mid = () => { const [a, b] = [...tp.values()], r = cv.getBoundingClientRect(); return { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top, d: Math.hypot(a.x - b.x, a.y - b.y) || 1 }; };
    const stopFirst = (id) => {
      if (st.drag) { cv.dispatchEvent(new PointerEvent("pointercancel", { pointerId: id, pointerType: "mouse", bubbles: false })); }
      window.dispatchEvent(new PointerEvent("pointerup", { pointerId: id, pointerType: "mouse" }));
    };
    let t1 = null, tap = null;
    stage.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "touch") return;
      tp.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (tp.size === 1) t1 = { id: e.pointerId, t: performance.now(), x: e.clientX, y: e.clientY, moved: false, undo: st.undo.slice(), redo: st.redo.slice() };
      // a short tap with 2 fingers = undo, with 3 fingers = redo
      if (tp.size === 1) tap = { t: performance.now(), n: 1, ok: true, at: new Map(), view: { z: st.view.z, px: st.view.px, py: st.view.py } };
      if (tap) { tap.n = Math.max(tap.n, tp.size); tap.at.set(e.pointerId, { x: e.clientX, y: e.clientY }); }
      if (tp.size === 2 && st.layers.length) {
        e.stopPropagation(); e.preventDefault();
        const first = [...tp.keys()].find((k) => k !== e.pointerId), c = t1?.id === first ? t1 : null;
        stopFirst(first);
        if (c && (performance.now() - c.t < 400 || !c.moved)) { const u = st.undo.find((x) => !c.undo.includes(x)); if (u) { st.undo = c.undo; st.redo = c.redo; undoRestore(u); } }
        t1 = null;
        const m = mid(); pinch = { d0: m.d, z0: st.view.z, doc: toDoc(m.x, m.y) };
      } else if (tp.size > 2) { e.stopPropagation(); }
    }, true);
    stage.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "touch" || !tp.has(e.pointerId)) return;
      tp.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (t1?.id === e.pointerId && Math.hypot(e.clientX - t1.x, e.clientY - t1.y) > 12) t1.moved = true;
      { const a = tap?.at.get(e.pointerId); if (a && Math.hypot(e.clientX - a.x, e.clientY - a.y) > 12) tap.ok = false; }
      if (!pinch || tp.size < 2) return;
      e.stopPropagation(); e.preventDefault();
      const m = mid();
      st.view.z = Math.max(0.1, Math.min(40, pinch.z0 * (m.d / pinch.d0)));
      layout();
      st.view.px += m.x - (pinch.doc.x * st.view.k + st.view.ox);
      st.view.py += m.y - (pinch.doc.y * st.view.k + st.view.oy);
      drawSoon();
    }, true);
    const up = (e) => {
      if (e.pointerType !== "touch" || !tp.has(e.pointerId)) return;
      tp.delete(e.pointerId);
      if (pinch) { e.stopPropagation(); if (tp.size < 2) pinch = null; }  // 指が 1 本になったら終わり(残った指では描かない)
      if (e.type !== "pointerup" && tap) tap.ok = false;
      if (!tp.size && tap) {
        const q = tap; tap = null;
        if (q.ok && (q.n === 2 || q.n === 3) && performance.now() - q.t < 450 && st.layers.length) {
          Object.assign(st.view, q.view);
          if (q.n === 2) undo(); else redo();
          draw();
        }
      }
    };
    stage.addEventListener("pointerup", up, true);
    stage.addEventListener("pointercancel", up, true);
  }
  const onFrame = (e) => !!e.target.closest(".obox, .tbox, .cbox, .lcbox");
  cv.parentElement.addEventListener("contextmenu", (e) => { if (onFrame(e)) e.preventDefault(); });
  cv.parentElement.addEventListener("pointerdown", (e) => {
    if (!onFrame(e) || !e.isPrimary || !(e.button === 2 || e.button === 1 || panning())) return;
    e.preventDefault();
    e.stopPropagation();
    if (document.activeElement && ui.contains(document.activeElement) && document.activeElement !== ui) document.activeElement.blur();
    ui.focus({ preventScroll: true });
    if (!st.layers.length || st.busy) return;
    if (st.tedit != null) endTextEdit();
    cv.setPointerCapture(e.pointerId);
    st.drag = { mode: "pan", last: pos(e) };
    cv.style.cursor = "grabbing";
  }, true);
  cv.parentElement.addEventListener("pointermove", (e) => {
    if (!onFrame(e) || st.drag) return;
    st.mouse = pos(e);
    updZoomv();
  });
  cv.parentElement.addEventListener("wheel", (e) => {
    if (!st.layers.length || !e.target.closest("canvas, .obox, .tbox, .cbox, .lcbox")) return;
    e.preventDefault();
    const p = pos(e);
    const before = toDoc(p.x, p.y);
    st.view.z = Math.max(0.1, Math.min(40, st.view.z * Math.pow(1.15, -e.deltaY / 100)));
    layout();
    st.view.px += p.x - (before.x * st.view.k + st.view.ox);
    st.view.py += p.y - (before.y * st.view.k + st.view.oy);
    drawSoon();
  }, { passive: false });
  cv.parentElement.addEventListener("dblclick", (e) => {
    if (!e.target.closest("canvas, .obox, .cbox, .lcbox")) return;
    const p = pos(e), t = ["text", "select"].includes(st.tool) ? textAt(p.x, p.y) : null;
    if (t) { beginTextEdit(t, textIndexAt(t, p.x, p.y)); return; }
    st.view.z = 1; st.view.px = 0; st.view.py = 0; draw();
  });
  stage.addEventListener("dragover", (e) => {
    e.preventDefault();
    const lib = e.dataTransfer?.types.includes("application/x-cca-lib"), r = cv.getBoundingClientRect();
    const hit = lib ? dropTarget(e.clientX - r.left, e.clientY - r.top) : null;
    placeDropBox(hit);
    stage.classList.toggle("drop", !hit);
  });
  const dropEnd = () => { stage.classList.remove("drop"); placeDropBox(null); };
  stage.addEventListener("dragleave", (e) => { if (!stage.contains(e.relatedTarget)) dropEnd(); });
  ui.addEventListener("dragend", dropEnd);
  stage.addEventListener("drop", (e) => {
    e.preventDefault();
    dropEnd();
    const lib = e.dataTransfer?.getData("application/x-cca-lib");
    if (lib) { const r = cv.getBoundingClientRect(); dropLibrary(lib, e.clientX - r.left, e.clientY - r.top); return; }
    const fs = [...(e.dataTransfer?.files || [])].filter((x) => /^image\//.test(x.type) || isPdf(x) || isZip(x));
    (async () => { for (const f of fs) await placeFile(f); })();
  });
  const typing = (t) => isTextField(t) || (t?.tagName === "INPUT" && t.type === "number");
  window.addEventListener("copy", (e) => {
    if (!ui?.classList.contains("open") || !st.clipMark || typing(e.target)) return;
    e.clipboardData.setData("text/plain", st.clipMark);
    const one = objClip?.length === 1 && objClip[0].kind === "image" ? objClip[0] : null;
    if (one) { try { e.clipboardData.setData("text/html", `<img src="${layerPixels(one).toDataURL("image/png")}" alt="">`); } catch { } }
    e.preventDefault();
    st.clipMark = st.clipMark.replace(/:pending$/, "");
  }, true);
  window.addEventListener("cut", (e) => { if (ui?.classList.contains("open") && st.clipMark && !typing(e.target)) { e.clipboardData.setData("text/plain", st.clipMark); e.preventDefault(); } }, true);
  window.addEventListener("paste", (e) => {
    if (!ui?.classList.contains("open")) return;
    const txt = e.clipboardData?.getData("text/plain") || "";
    if (/^cca-(imgedit|vedit):/.test(txt) && !isTextField(e.target)) { if (pasteObjects()) { e.preventDefault(); e.stopPropagation(); } return; }
    const f = [...(e.clipboardData?.files || [])].find((x) => /^image\//.test(x.type));
    if (!f) {
      if (typing(e.target)) return;
      if (txt.trim() && pasteTextLayer(txt.replace(/\r\n?/g, "\n"))) { e.preventDefault(); e.stopPropagation(); return; }
      if (pasteObjects()) { e.preventDefault(); e.stopPropagation(); }
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    placeFile(f);
  }, true);
  let ctxMenu = null, rdown = null;
  const closeMenu = () => { ctxMenu?.remove(); ctxMenu = null; };
  const history = (redoIt) => {
    if (st.tedit != null) endTextEdit();
    if (SEL_TOOLS.includes(st.tool) && pathUndoRedo(redoIt)) return;
    if (redoIt) redo(); else undo();
  };
  const menuPaste = async () => {
    let items;
    try { items = await navigator.clipboard.read(); }
    catch { if (!pasteObjects()) ctx.notify(T("クリップボードを読めませんでした。Ctrl+V で貼り付けてください"), "info"); return; }
    let txt = "", img = null;
    for (const it of items) {
      if (it.types.includes("text/plain")) txt = await (await it.getType("text/plain")).text();
      const type = it.types.find((t) => t.startsWith("image/"));
      if (type && !img) img = new File([await it.getType(type)], "paste.png", { type });
    }
    if (/^cca-(imgedit|vedit):/.test(txt)) pasteObjects();
    else if (img) await placeFile(img);
    else if (!(txt.trim() && pasteTextLayer(txt.replace(/\r\n?/g, "\n")))) pasteObjects();
  };
  const MENU = [
    ["戻す", () => history(false)],
    ["やり直す", () => history(true)],
    ["コピー", () => { if (selCopy(false) || copyObjects()) { clipMark(); document.execCommand("copy"); } }],
    ["カット", () => { if (selCopy(true) || copyObjects(true)) { clipMark(); document.execCommand("copy"); } }],
    ["ペースト", menuPaste],
    ["選択解除", () => { if (st.path || st.extra?.length) { pathSnap(); st.path = null; st.extra = []; } selectLayer(null); refresh(); draw(); }],
    ["削除", () => {
      if (SEL_TOOLS.includes(st.tool) && st.path?.closed && st.path.pts.length >= 3) pathErase(true);
      else if (isMulti()) deleteSel();
      else if (selText()) textAction("del");
      else if (selObj()) layerOp("del");
    }],
    ["すべて選択", () => { if (!st.layers.length) return; st.tool = "select"; selectLayer(st.layers.at(-1)); st.msel = st.layers.filter((l) => !l.hidden).map((l) => l.id); refreshTool(); refresh(); }],
    ["レイヤー追加", () => $('[data-c="newlayer"]').click()],
  ];
  const NO_SEL = ["戻す", "やり直す", "ペースト", "すべて選択", "レイヤー追加"];
  const openMenu = (x, y) => {
    closeMenu();
    ctxMenu = document.createElement("div");
    ctxMenu.className = "ctxm";
    const selected = selList().length > 0 || (SEL_TOOLS.includes(st.tool) && !!st.path?.closed && st.path.pts.length >= 3);
    for (const [label, run] of MENU) {
      if (!selected && !NO_SEL.includes(label)) continue;
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = T(label);
      b.onclick = () => { closeMenu(); if (!st.busy) run(); ui.focus({ preventScroll: true }); };
      ctxMenu.append(b);
    }
    ui.append(ctxMenu);
    ctxMenu.style.left = `${Math.max(0, Math.min(x, window.innerWidth - ctxMenu.offsetWidth))}px`;
    ctxMenu.style.top = `${Math.max(0, Math.min(y, window.innerHeight - ctxMenu.offsetHeight))}px`;
  };
  const onStage = (e) => !!e.target.closest("canvas, .obox, .tbox, .cbox, .lcbox, .empty");
  cv.parentElement.addEventListener("contextmenu", (e) => { if (st.W > 0 && onStage(e)) e.preventDefault(); });
  cv.parentElement.addEventListener("pointerdown", (e) => { rdown = e.button === 2 && onStage(e) ? { x: e.clientX, y: e.clientY, moved: false } : null; }, true);
  cv.parentElement.addEventListener("pointermove", (e) => { if (rdown && Math.hypot(e.clientX - rdown.x, e.clientY - rdown.y) > 5) rdown.moved = true; }, true);
  cv.parentElement.addEventListener("pointerup", (e) => {
    const r = rdown;
    rdown = null;
    if (r && !r.moved && e.button === 2 && st.W > 0 && !st.busy) openMenu(e.clientX, e.clientY);
  }, true);
  window.addEventListener("pointerdown", (e) => { if (ctxMenu && !ctxMenu.contains(e.target)) closeMenu(); }, true);
  window.addEventListener("wheel", closeMenu, true);
  window.addEventListener("keydown", (e) => {
    if (ctxMenu) { closeMenu(); if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); return; } }
    if (!ui?.classList.contains("open") || document.querySelector(".cca-askclose") || pdfKey(e) || watermarkKey(e) || historyKey(e)) return;
    if (selectKey(e)) return;
    e.stopPropagation();
    const t = e.target;
    const inField = t && ui.contains(t) && isField(t);
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (e.key === "Alt" && !mod && st.tool === "paint" && st.tedit == null) {
      e.preventDefault();
      if (!altPick && !e.repeat && !st.drag && !st.busy && st.layers.length) altPickOn();
      return;
    }
    if (e.key === "Alt" && !mod && st.tool === "select" && st.tedit == null) {
      e.preventDefault();
      if (!st.drag && !st.crop && !st.lcrop && !st.busy && st.layers.length) $(".stage").classList.add("altsel");
      return;
    }
    if (mod && k === "s" && !e.shiftKey && !e.altKey) { e.preventDefault(); histSave(false, $('[data-c="hsave"]')); return; }
    if (st.tedit != null && e.key === "Escape") { e.preventDefault(); endTextEdit(); return; }
    const typed = inField && isTextField(t) && t.value !== (t._ccaStart ?? t.value);
    if (mod && (k === "z" || k === "y") && !typed) {
      e.preventDefault();
      if (st.tedit != null) endTextEdit();
      else if (inField) t.blur();
      if (SEL_TOOLS.includes(st.tool) && pathUndoRedo(!(k === "z" && !e.shiftKey))) return;
      if (k === "z" && !e.shiftKey) undo(); else redo();
      return;
    }
    if (st.crop && !inField && (e.key === "Enter" || e.key === "Escape")) { e.preventDefault(); endCrop(e.key === "Enter"); return; }
    if (st.lcrop && !inField && (e.key === "Enter" || e.key === "Escape")) { e.preventDefault(); endLayerCrop(e.key === "Enter"); return; }
    if (inField && e.key !== "Escape" && !(mod && (k === "c" || k === "x") && !typing(t))) return;
    if (!mod && !e.altKey && st.tedit == null && (k === "b" || k === "e")) {
      e.preventDefault();
      st.tool = "paint"; setPaintMode(k === "e" ? "erase" : "paint"); refreshTool(); draw();
      return;
    }
    if (!mod && !e.altKey && st.tedit == null && (e.key === "[" || e.key === "]") && BRUSH_TOOLS.includes(st.tool)) {
      e.preventDefault();
      const f = e.key === "]" ? 1.15 : 1 / 1.15;
      if (st.tool === "paint") bumpBrushSize(f);
      else { st.brush = clamp(Math.round(f > 1 ? Math.max(st.brush + 1, st.brush * f) : Math.min(st.brush - 1, st.brush * f)), 2, 400); $('[data-c="brush"]').value = st.brush; $('[data-n="brush"]').value = st.brush; }
      draw();
      return;
    }
    if (mod && k === "c") { if (selCopy(false) || copyObjects()) { clipMark(); document.execCommand("copy"); e.preventDefault(); } }
    else if (mod && k === "x") { if (selCopy(true) || copyObjects(true)) { clipMark(); document.execCommand("copy"); e.preventDefault(); } }
    else if (mod && k === "g") { e.preventDefault(); groupSel(!e.shiftKey); }
    else if (mod && k === "a" && st.tool === "select" && st.layers.length) { e.preventDefault(); selectLayer(st.layers.at(-1)); st.msel = st.layers.filter((l) => !l.hidden).map((l) => l.id); refresh(); }
    else if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key) && st.tool === "path" && st.pathSel?.some((j) => st.path?.pts[j])) {
      e.preventDefault();
      pathSnap();
      const n = e.shiftKey ? 10 : 1, dx = e.key === "ArrowLeft" ? -n : e.key === "ArrowRight" ? n : 0, dy = e.key === "ArrowUp" ? -n : e.key === "ArrowDown" ? n : 0;
      for (const j of st.pathSel) { const q = st.path.pts[j]; if (q) { q.x = r1(q.x + dx); q.y = r1(q.y + dy); } }
      draw();
    }
    else if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key) && st.tool === "select" && selList().length) {
      e.preventDefault();
      const n = e.shiftKey ? 5 : 1;
      nudge(e.key === "ArrowLeft" ? -n : e.key === "ArrowRight" ? n : 0, e.key === "ArrowUp" ? -n : e.key === "ArrowDown" ? n : 0);
    }
    else if (st.tool === "path" && st.path && (e.key === "Delete" || e.key === "Backspace")) { e.preventDefault(); pathBack(); }
    else if (st.tool === "path" && st.path?.pts.length >= 3 && !st.path.closed && e.key === "Enter") { e.preventDefault(); pathSnap(); st.path.closed = true; draw(); }
    else if (SEL_TOOLS.includes(st.tool) && (st.path || st.extra?.length) && e.key === "Escape") { e.preventDefault(); pathSnap(); st.path = null; st.extra = []; draw(); }
    else if ((st.tool === "msrect" || st.tool === "msell") && st.path && (e.key === "Delete" || e.key === "Backspace")) { e.preventDefault(); pathErase(true); }
    else if ((e.key === "Delete" || e.key === "Backspace") && isMulti() && st.tool === "select") { e.preventDefault(); deleteSel(); }
    else if ((e.key === "Delete" || e.key === "Backspace") && ["text", "select"].includes(st.tool) && selText()) { e.preventDefault(); textAction("del"); }
    else if ((e.key === "Delete" || e.key === "Backspace") && st.tool === "select" && selObj()) { e.preventDefault(); layerOp("del"); }
    else if (e.key === "Escape" && !["select", "pan"].includes(st.tool)) { st.tool = "select"; refreshTool(); draw(); }
    else if (e.key === "Escape" && (selText() || selObj() || isMulti())) { selectLayer(null); refresh(); }
    else if (e.key === "Escape") { if (!e.repeat) close(); }
    else if (e.key === " " && !st.space) { st.space = true; e.preventDefault(); refreshTool(); $(".stage > canvas").style.cursor = "grab"; }
  }, true);
  window.addEventListener("keyup", (e) => {
    if (e.key === "Alt" && altPick) { e.preventDefault(); altPickOff(); }
    if (e.key === "Alt" && ui) { const s = $(".stage"); if (s.classList.contains("altsel")) { e.preventDefault(); s.classList.remove("altsel"); } }
    if (!ui?.classList.contains("open")) return;
    e.stopPropagation();
    if (e.key === " ") { st.space = false; refreshTool(); }
  }, true);
  window.addEventListener("blur", () => { altPickOff(); $(".stage").classList.remove("altsel"); });
  ui.addEventListener("mousedown", (e) => { if (e.target === ui) close(); });
  window.addEventListener("resize", () => { if (ui?.classList.contains("open")) draw(); });
}

async function addWatermark(btn) {
  if (!st.layers.length || st.busy) return;
  endBg();
  await openWatermark({
    size: [st.W, st.H], base: renderComposite(Math.min(1, 900 / Math.max(st.W, st.H))), notify: (m, k, el) => ctx.notify(m, k, el || btn),
    onApply: async ({ item, img, rect }) => {
      pushUndo(true);
      const L = imageLayer(toCanvas(img), `💧 ${item?.name || T("透かし")}`, rect.x + rect.w / 2, rect.y + rect.h / 2, rect.w, rect.h);
      L.opacity = rect.opacity;
      st.layers.push(L);
      selectLayer(L);
      st.dirty = true;
      refresh();
      ctx.notify("透かしを入れました(元に戻すで取り消せます)", "info", btn);
    },
  });
}
function histNew() { st.hist.sid = newSid(); st.hist.ver = st.ver; }
function histThumb() {
  const W = st.W, H = st.H;
  return makeThumb(W, H, (g, w, h) => {
    const bgc = outBg();
    if (bgc) { g.fillStyle = bgc; g.fillRect(0, 0, w, h); }
    drawLayers(g, w / W, 0, 0, false);
  }, true);
}
async function layerData() {
  const files = {};
  for (const l of imageLayers()) {
    files[`L${l.id}.png`] = await toBlob(l.cv);
    if (l.orig) files[`L${l.id}_o.png`] = await toBlob(l.orig);
  }
  const layers = st.layers.map((l) => (l.kind === "image"
    ? { id: l.id, kind: "image", name: l.name, cx: l.cx, cy: l.cy, w: l.w, h: l.h, rot: l.rot || 0, opacity: l.opacity ?? 1, hidden: !!l.hidden, ...(l.locked ? { locked: true } : {}), ...(l.gid ? { gid: l.gid } : {}), ...(l.crop ? { crop: l.crop } : {}), ...(l.warp ? { warp: l.warp } : {}), ...(l.clip ? { clip: l.clip, clipHide: !!l.clipHide } : {}), ...(l.ol ? { ol: l.ol } : {}),
      ...(l.blend ? { blend: l.blend } : {}), ...(l.adj ? { adj: l.adj, adjBase: l.adjBase, adjName: l.adjName, adjK: l.adjK } : {}), ...(l.adjOff ? { adjOff: true } : {}), ...(l.asel ? { asel: l.asel } : {}) }
    : JSON.parse(JSON.stringify(l))));
  return { files, layers };
}
function histSave(auto = false, btn = null, keep = "") {
  const run = async () => {
    if (!st.layers.length) { if (!auto) ctx.notify(T("まだ画像を開いていません"), "info", btn); return null; }
    if (st.layers.every((l) => l.blank)) { if (!auto) ctx.notify(T("まだ何も置いていません"), "info", btn); return null; }
    const ver = st.ver;
    if (auto && ver === st.hist.ver) return null;
    if (btn) btn.disabled = true;
    try {
      const { files, layers } = await layerData();
      const item = await saveEntry("image", {
        data: { v: 2, source: st.source, name: st.name, W: st.W, H: st.H, aimg: st.aimg, out: st.out, layers },
        auto, id: auto ? st.hist.sid : keep, title: st.name,
        info: { w: st.W, h: st.H, texts: st.texts.length, images: imageLayers().length, shapes: st.layers.filter((l) => l.kind === "shape").length },
        files, thumb: await histThumb(),
      });
      if (auto) st.hist.sid = item.id;
      st.hist.ver = ver;
      if (!auto) ctx.notify(T("一時保存しました({0})。🕘 履歴から開き直せます", fmtTime(item.updated)), "info", btn);
      return item;
    } catch (e) {
      if (!auto) ctx.notify(`${T("一時保存できませんでした")}: ${e.message}`, "error", btn);
      else console.warn("[CCA Generator] 自動保存できませんでした:", e);
      return false;
    } finally { if (btn) { btn.disabled = false; refresh(); } }
  };
  const p = st.hist.q.then(run, run);
  st.hist.q = p.catch(() => null);
  return p;
}
function histTimer(on) {
  clearInterval(st.hist.timer);
  st.hist.timer = on ? setInterval(() => { if (ui?.classList.contains("open") && !st.busy && !st.drag) histSave(true); }, HIST_EVERY) : null;
}
async function histList() {
  if (st.busy) return;
  await openHistory({ kind: "image", notify: (m, k, el) => ctx.notify(m, k, el), current: () => st.hist.sid, onOpen: (entry) => histOpen(entry) });
  ui.focus({ preventScroll: true });
}
async function applyData(d, files, url, title) {
  const v2 = d.v === 2 && Array.isArray(d.layers);
  let layers = [], W, H, aimg = null;
  if (v2) {
    W = Number(d.W) || 1; H = Number(d.H) || 1;
    for (const l of d.layers) {
      if (l.kind === "image") {
        if (!files.includes(`L${l.id}.png`)) continue;
        const cv = toCanvas(await loadImg(url(`L${l.id}.png`)));
        const og = files.includes(`L${l.id}_o.png`) ? await loadImg(url(`L${l.id}_o.png`)).catch(() => null) : null;
        layers.push({ ...l, kind: "image", cv, orig: og && og.naturalWidth === cv.width && og.naturalHeight === cv.height ? toCanvas(og) : copyCanvas(cv),
          paint: canvasOf(cv.width, cv.height) });
      } else layers.push({ ...l, kind: l.kind === "shape" ? "shape" : "text" });
    }
    aimg = layers.some((l) => l.id === d.aimg && l.kind === "image") ? d.aimg : null;
    if (d.out && typeof d.out === "object") st.out = { ...st.out, ...d.out };
  } else {
    const cv = toCanvas(await loadImg(url("img.png")));
    const og = files.includes("orig.png") ? await loadImg(url("orig.png")).catch(() => null) : null;
    W = cv.width; H = cv.height;
    const L = { id: 0, kind: "image", name: String(d.name || title || "image"), cv, orig: og && og.naturalWidth === W && og.naturalHeight === H ? toCanvas(og) : copyCanvas(cv),
      paint: canvasOf(W, H), cx: W / 2, cy: H / 2, w: W, h: H, rot: 0, opacity: 1, hidden: false };
    layers = [L, ...(Array.isArray(d.texts) ? d.texts : []).map((t) => ({ ...t, kind: "text" }))];
  }
  for (const l of layers) { const old = l.id; l.id = tuid++; if (old === aimg) aimg = l.id; }
  endBg();
  st.W = W; st.H = H; st.layers = layers; st.msel = []; st.lcrop = null;
  st.aimg = aimg ?? imageLayers().at(0)?.id ?? null; st.isel = null; st.tsel = null;
  st.source = String(d.source || "");
  st.name = String(d.name || displayName(st.source) || title || "image.png");
  st.undo = []; st.redo = []; st.bg = null; st.dirty = false; st.saved = null;
  st.view.z = 1; st.view.px = 0; st.view.py = 0;
}
async function saveProject(btn) {
  if (!st.layers.length || st.busy) return;
  const type = ui.querySelector('input[name="cca-file"]:checked')?.value || "pdf";
  btn.disabled = true;
  try {
    endBg();
    if (st.tedit != null) endTextEdit();
    const { files, layers } = await layerData();
    const fonts = [];
    for (const key of new Set(layers.filter((l) => l.kind === "text" && l.font).map((l) => l.font))) {
      const f = await fontApi.fileOf(key).catch(() => null);
      if (f) { files[`font${fonts.length}`] = f.blob; fonts.push(f.info); }
    }
    const data = { v: 2, name: st.name, W: st.W, H: st.H, aimg: st.aimg, out: st.out, layers, fonts };
    files["project.json"] = new Blob([JSON.stringify(data)], { type: "application/json" });
    let blob = await zipBlob(files);
    if (type === "pdf") blob = await projectPdf(blob, pdfWhole(st.out.dpi / 96), pdfStep);
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `${outName()}.${type}`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    ctx.notify(T("出力しました"), "info", btn);
  } catch (e) { ctx.notify(`${T("出力できませんでした")}: ${e.message}`, "error", btn); }
  finally { if (st.busy) busy(""); btn.disabled = false; }
}
// CCA のファイルなら開いて true
async function openProject(file) {
  if (!isPdf(file) && !isZip(file)) return false;
  let p = null;
  try { p = await readProject(file); } catch (e) { console.warn("[CCA Generator]", e); }
  if (!p) { if (!isZip(file)) return false; ctx.notify(T("CCA のファイルではありません"), "error"); return true; }
  if (!(await askDiscard("open"))) return true;
  const urls = new Map([...p.files].filter(([n]) => n.endsWith(".png")).map(([n, u]) => [n, URL.createObjectURL(new Blob([u], { type: "image/png" }))]));
  busy("読み込み中…");
  try {
    for (const [i, info] of (p.data.fonts || []).entries()) await fontApi.addFile(info, p.files.get(`font${i}`)).catch((e) => console.warn("[CCA Generator]", e));
    await applyData(p.data, [...urls.keys()], (f) => urls.get(f), String(file.name).replace(/\.(pdf|zip)$/i, ""));
    histNew(); fillPick(); refreshOut?.();
  } finally { for (const u of urls.values()) URL.revokeObjectURL(u); busy(""); refresh(); }
  return true;
}
async function histOpen(entry) {
  const d = entry?.data || {};
  const files = entry?.files || [];
  const v2 = d.v === 2 && Array.isArray(d.layers);
  if (!v2 && !files.includes("img.png")) throw new Error(T("一時保存の中身を読めませんでした"));
  if (entry.id !== st.hist.sid && (await histSave(true)) === false && !await confirm("今の編集を自動保存できませんでした。それでも開きますか?")) return false;
  busy("読み込み中…");
  try {
    await applyData(d, files, (f) => fileUrl("image", entry.id, f, entry.updated), entry.title);
    histNew();
    fillPick();
    refreshOut?.();
  } finally { busy(""); refresh(); }
  ctx.notify(T("「{0}」を開きました", entry.name || entry.title || fmtTime(entry.updated)), "info");
  return true;
}

let closing = false;
async function close(force = false) {
  if (!ui?.classList.contains("open") || closing) return;
  closing = true;
  try {
    if (force) await histSave(true);
    else if (!(await askDiscard("close"))) return;
    histTimer(false);
    ui.classList.remove("open");
    dropView();
    for (const c of vpool.splice(0)) c.width = c.height = 0;
  } finally { closing = false; }
}

export async function openImageEditor(opts) {
  ctx = opts;
  fontApi.use(opts);
  // フォントの一覧を先に読む(読む前は、選んだフォントで描けない)
  fontApi.load().then(() => { fontEpoch++; if (ui?.classList.contains("open") && st.texts.some((t) => t.font)) draw(); });
  if (!ui) build();
  if (ui.classList.contains("open") && !(await askDiscard("open"))) return;
  ui.classList.add("open");
  ui.focus();
  $('[data-c="bgguide"]').hidden = true;
  $('[data-c="rmguide"]').hidden = true;
  $('[data-c="apply"]').hidden = !opts.applyImage;
  $('[data-c="close"]').textContent = T(opts.applyImage ? "キャンセル" : "閉じる"); // 「〜に適用」があるときは、押しても元の画面には入らない
  $('[data-c="use"]').hidden = !!opts.applyImage;
  st.layers = []; st.W = 0; st.H = 0; st.aimg = null; st.isel = null; st.source = ""; st.name = ""; st.crop = null; st.out.name = "";
  st.tsel = null; st.msel = [];
  st.tool = "select";
  st.undo = []; st.redo = []; st.bg = null; st.dirty = false; st.saved = null;
  histNew();
  st.bgp = { thr: 0, grow: 0, feather: 0 };
  for (const k of ["thr", "grow", "feather"]) setVal(k, 0);
  fillRm();
  fillPick();
  refresh();
  st.applyHist = opts.histId || "";
  let restored = false;
  if (opts.histId) { try { const e = await getEntry("image", opts.histId); if (e) restored = await histOpen(e); } catch { } }
  if (!restored && opts.value) {
    busy("読み込み中…");
    try { await openValue(opts.value); } catch (e) { ctx.notify(e.message, "error"); } finally { busy(""); refresh(); }
  }
  if (opts.file && !restored) { try { await openFile(opts.file); } catch (e) { ctx.notify(e.message, "error"); } finally { refresh(); } }
  if (!st.layers.length) startBlank();
  histTimer(true);
}
window.CCA_IMGEDIT = { _applyRemoved: (url) => applyRemoved(url, null), _paintCount: () => { const c = st.paint; if (!c) return 0; const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 8) n++; return n; }, state: st, _boxBlur: (...a) => boxBlur(...a), _morph: (...a) => morph(...a), histSave: (auto) => histSave(auto),
  composite: () => renderComposite(), docToLayer: (L, x, y) => docToLayer(L, x, y), active: () => activeImg() };

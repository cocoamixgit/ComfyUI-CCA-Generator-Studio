import "./cca_dbg.js";
import { api } from "../../scripts/api.js";
import { T, confirm, prompt } from "./cca_i18n.js";
import { setFontPreview, setDrawPreview } from "./cca_theme.js";
import { easeF, EASES, easeDef, MOTION_IN, PER_CHAR, CLIP_TYPES, MOTION_DIR, DIR_VEC, LOOPS, pcOn, pcLoop, trList, loopList, transFields, loopFields, fxValue, hash01, randRank, transAt, slidePos, applyMotion, charFx, applyLoop, loopMark, loopIo, clipCss } from "./cca_vmotion.js";
import { keepInPlace, keepTyping, dragPos, styleSample, blendOf, blendOptions, viewBg, setViewBg, attachDroppers, pickColor, selectKey } from "./cca_text.js";
import { isPdf, pdfToImages, pdfKey, PDF_ACCEPT } from "./cca_pdf.js";
import { adjOn, adjSig, adjustCanvas, adjStats, adjPanelHtml, adjPanelCss, bindAdjPanel, lerpAdj, syncAdjPanel, syncAdjAll, adjActive, selSig, selOn, keepOutsideSel, flattenPath } from "./cca_adjust.js";
import { openWatermark, watermarkKey } from "./cca_watermark.js";
import { VoiceStream, reverbIr, normGain } from "./cca_voice.js";
import { hoverPreview, hidePreview } from "./cca_hoverpv.js";
import { frameHlHtml, frameHlCss, bindFrameHl, frameHlPad } from "./cca_framehl.js";
import { rulesHtml, setRule, addRule, SHAPES, SHAPE_KEYS, MASK_DEF, applyShapeMask, PATTERNS, PAT_KEYS, patSizeSpace, patFromSizeSpace, outlineCanvas, outlineSides, innerOutlineCanvas, shapeMaskCanvas, decodePath, tracePath, toggleCurvePoint, nearPathLine, askClose, sideSplitter } from "./cca_shapes.js";
import { saveEntry, openHistory, historyKey, makeThumb, newSid, fmtTime, HIST_EVERY } from "./cca_history.js";
import { exportMovie } from "./cca_vexport.js";
import { setupSections, sectionEditBar, SECTIONS_CSS, cardCss, sideCss, mirrorButtons } from "./cca_sections.js";
import { sectionCss, wrapLines, bboxHtml, bboxCss, bboxDrag, textSectionsHtml, STYLE_RESET, clipboard, pickText, isField, isTextField, textLayout, drawTextAt, textItems,
  holdShift, snapLines, snapMove, snapResize, showSnapGuides, enhanceNotes } from "./cca_text.js";

const MAX_UNDO = 50;
const MIN_LEN = 0.04;
const GUT = 64;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const r3 = (v) => Math.round(v * 1000) / 1000;
const r6 = (v) => Math.round(v * 1e6) / 1e6;
const rf3 = (v) => Math.floor(v * 1000 + 1e-6) / 1000;
const fmt = (s) => { s = Math.max(0, s || 0); const m = Math.floor(s / 60); return `${m}:${(s - m * 60).toFixed(1).padStart(4, "0")}`; };
const nameOf = (v) => { const m = /^(.*?)\s*\[(input|output|temp|cca_wm)\]$/.exec(String(v || "")); return (m ? m[1] : String(v || "")).split("/").pop(); };
function viewUrl(value) {
  const wm = /^(.*?)\s*\[cca_wm\]$/.exec(String(value || "")) || /^cca_watermarks\/([^/]+?)\s*\[input\]$/.exec(String(value || ""));
  if (wm) return api.apiURL(`/cca_generator/watermarks/file?${new URLSearchParams({ name: wm[1] })}`);
  const m = /^(.*?)\s*\[(input|output|temp)\]$/.exec(String(value || ""));
  const path = (m ? m[1] : String(value || "")).replace(/\\/g, "/");
  const i = path.lastIndexOf("/");
  const q = new URLSearchParams({ filename: path.slice(i + 1), subfolder: i >= 0 ? path.slice(0, i) : "", type: m ? m[2] : "input" });
  return api.apiURL(`/view?${q}`);
}

let ui = null;
const ovc = (k, d) => { try { return (ui && getComputedStyle(ui).getPropertyValue(`--ov-${k}`).trim()) || d; } catch { return d; } };
let ctx = null;
let uid = 1;
const st = {
  proj: { size: [1280, 720], fps: 24, clips: [], overlays: [] },
  sel: null, msel: [], vz: { z: 1, px: 0, py: 0 }, t: 0, playing: false, pxs: 60, snap: true, follow: true, fonts: null, fontDefault: null, fontFaces: new Map(),
  undo: [], redo: [], dirty: false,
  media: { videos: [], images: [], font: null, font_dir: "" },
  cropMode: false, busy: false, cur: -1, token: 0, ovEls: new Map(), auEls: new Map(), drag: null, clock: null,
  secOpen: {}, styles: null, tplSel: "", eyedrop: false,
  hist: { sid: "", sig: "", timer: null, q: Promise.resolve() },
};

function css() {
  if (document.getElementById("cca-vedit-style")) return;
  const s = document.createElement("style");
  s.id = "cca-vedit-style";
  s.textContent = `
#cca-vedit{position:fixed;inset:0;z-index:1001;background:#000c;display:none;align-items:center;justify-content:center;
  font:14px/1.5 system-ui,"Segoe UI","Hiragino Sans","Yu Gothic UI",Meiryo,sans-serif;color:#e4e7eb}
#cca-vedit.open{display:flex}
#cca-vedit .box{background:#1a1e25;border:0;border-radius:0;width:100%;height:100%;display:flex;flex-direction:column}
#cca-vedit .hd{display:flex;gap:8px;align-items:center;padding:10px 14px;border-bottom:1px solid #303744;flex-wrap:wrap}
#cca-vedit .hd b{font-size:16px}
#cca-vedit .nm{color:inherit;font-size:13px}
#cca-vedit .sp{flex:1}
#cca-vedit .main{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1fr) var(--sidew,360px)}
#cca-vedit .left{display:flex;flex-direction:column;min-width:0;min-height:0}
#cca-vedit .stage{position:relative;flex:1;min-height:160px;background:#0b0d10;overflow:hidden}
#cca-vedit .frame{position:absolute;background:#000;overflow:hidden;box-shadow:0 0 0 1px #303744;isolation:isolate}
#cca-vedit .frame.cropping{overflow:visible}
#cca-vedit:has(.frame.cropping) :is(.cca-split,.tlsplit){pointer-events:none}
#cca-vedit .win{position:absolute;overflow:hidden;isolation:isolate}
#cca-vedit .win video{position:absolute;left:0;top:0;max-width:none;z-index:1}
#cca-vedit .ovl{position:absolute;inset:0}
#cca-vedit .ov{position:absolute;box-sizing:border-box;cursor:move;user-select:none}
#cca-vedit .ov.locked{pointer-events:none}
#cca-vedit .blk.hid{opacity:.45;background-image:repeating-linear-gradient(135deg,rgba(0,0,0,.28) 0 6px,transparent 6px 12px)}
#cca-vedit .ov.locked [data-h]{display:none}
#cca-vedit [data-c="insp"].locked{opacity:.55;pointer-events:none}
#cca-vedit .ov:not([data-kind="mosaic"]){isolation:isolate}
#cca-vedit .ov.txt{transform:translate(-50%,-50%);white-space:pre;text-align:center;line-height:1.2;font-weight:700;padding:0;
  font-family:"Hiragino Sans","Yu Gothic UI",Meiryo,"Noto Sans CJK JP",sans-serif;paint-order:stroke fill}
#cca-vedit .ov .ovc{position:absolute;inset:0}
#cca-vedit .tl .blk .gl{display:inline-block;width:3px;height:14px;margin-right:4px;vertical-align:-2px;border-radius:1px;background:hsl(var(--g) 70% 60%)}
#cca-vedit .tl .blk .gtag{font-weight:700}
#cca-vedit .tl-in > .gfr{position:absolute;border:1.5px solid color-mix(in srgb,var(--text,#e4e7eb) 60%,transparent);border-radius:6px;pointer-events:none;z-index:4;box-sizing:border-box}
#cca-vedit .tl-in > .gfr > .gfh{position:absolute;top:0;bottom:0;width:10px;pointer-events:auto;cursor:ew-resize}
#cca-vedit .tl-in > .gfr > .gfh.l{left:-6px}
#cca-vedit .tl-in > .gfr > .gfh.r{right:-6px}
#cca-vedit .ov.txt .ovc{position:relative;inset:auto}
#cca-vedit .ov img,#cca-vedit .ov video{width:100%;height:100%;display:block;pointer-events:none;position:relative;z-index:1}
#cca-vedit .ov.chide > :not(.bb){visibility:hidden}
#cca-vedit .ov .vcr{position:relative;width:100%;height:100%;overflow:hidden;pointer-events:none;z-index:1}
#cca-vedit .ov .vcr video{position:absolute;left:0;top:0;max-width:none}
#cca-vedit .ov .eb,#cca-vedit .win .eb{position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:0;display:none}
#cca-vedit .ov .kc,#cca-vedit .win .kc{position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:2}
#cca-vedit .ov .olc{position:absolute;pointer-events:none;z-index:0;display:none}
#cca-vedit .ov .ilc{position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:3;display:none}
#cca-vedit .ov canvas.shp{width:100%;height:100%;display:block;position:relative;z-index:1;pointer-events:none}
#cca-vedit .pathcv{position:absolute;left:0;top:0;width:100%;height:100%;z-index:8;display:none;cursor:crosshair;touch-action:none}
#cca-vedit .blk.shape{background:#4f8a7a;color:#fff}
#cca-vedit .frame[data-bg="white"]{background:#fff}
#cca-vedit .win.sel{cursor:move}
#cca-vedit .win .rz{position:absolute;right:0;bottom:0;width:12px;height:12px;background:#ffcc33;border:1px solid #000;cursor:nwse-resize;z-index:2}
#cca-vedit .win .rz.hide{display:none}
#cca-vedit .ov.txt .tfil{position:relative;display:block;z-index:1}
#cca-vedit .ov.txt .tstk{position:absolute;left:0;top:0;right:0;z-index:0;white-space:pre;pointer-events:none;
  color:var(--sc);-webkit-text-stroke:var(--sw) var(--sc);transform:translate(var(--sdx),var(--sdy));opacity:var(--sa)}
#cca-vedit .ov.txt.typing{width:max-content!important}
#cca-vedit .ov.txt.typing :is(.tfil,.tstk){max-width:var(--typew)}
#cca-vedit .ov.txt .tw{visibility:hidden}
#cca-vedit .ov.txt .tcv{position:absolute;pointer-events:none;z-index:2;display:none}
#cca-vedit .ov.txt.cvm .tcv{display:block}
#cca-vedit .ov.txt.cvm .tfil{color:transparent!important}
#cca-vedit .ov.txt.cvm .tstk{display:none!important}
#cca-vedit .wbox{position:absolute;pointer-events:none;display:none}
#cca-vedit .selfr{position:absolute;pointer-events:none;z-index:3}
#cca-vedit .selbx{position:absolute;pointer-events:none}
#cca-vedit .bb.rin .bb-rot{margin-top:-46px}#cca-vedit .bb.rin .bb-stem{top:calc(100% - 18px)}
${bboxCss("#cca-vedit")}
${adjPanelCss("#cca-vedit")}
${SECTIONS_CSS("#cca-vedit")}
${cardCss("#cca-vedit .side", "> section[data-sec]", { export: "yellow", insp: "blue", guide: "gray" })}
#cca-vedit .secbar{gap:6px;order:999;margin-top:6px}${sideCss("#cca-vedit", "360px", ":not(.mob)")}
@container (max-width:300px){#cca-vedit label.rg,#cca-vedit label.fl{display:flex;flex-wrap:wrap;gap:2px 6px}#cca-vedit label.rg::before,#cca-vedit label.fl::before{content:"";order:1;flex-basis:100%;height:0}#cca-vedit label.rg>*,#cca-vedit label.fl>*{order:2}#cca-vedit label.rg>input[type=range]{flex:1 1 0;min-width:0}#cca-vedit label.rg>input:not([type=range]){width:4.5em}#cca-vedit label.fl>*{flex:1 1 100%;min-width:0}}
#cca-vedit .secbar button{font-size:12px;padding:3px 8px}
#cca-vedit .ov.txt .tbg{position:absolute;pointer-events:none}
#cca-vedit .aibadge{position:absolute;right:12px;top:12px;background:#000c;border:1px solid #ffcc33;color:#ffe9a3;font-size:12px;padding:3px 8px;border-radius:6px;z-index:4;pointer-events:none}
#cca-vedit .ov.sel{outline:none}
#cca-vedit .ov .rz{position:absolute;right:-7px;bottom:-7px;width:12px;height:12px;background:#3db4a6;border:1px solid #fff;cursor:nwse-resize}
#cca-vedit .crop{position:absolute;cursor:move;touch-action:none;z-index:3}
#cca-vedit .crop .bb{border:2px solid white !important;outline:1px solid black}#cca-vedit .crop .bb-h{background:white !important;border-color:black !important}#cca-vedit .crop b.cdim{color:white !important}#cca-vedit .crop .bb-rot,#cca-vedit .crop .bb-stem{display:none}
#cca-vedit .cropdim i{position:absolute;background:#000a;pointer-events:none}
#cca-vedit .crop .cdim{position:absolute;left:4px;top:4px;background:#000c;color:#ffd24d;font-size:12px;padding:1px 6px;border-radius:4px;pointer-events:none;white-space:nowrap}
#cca-vedit .empty{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;color:inherit;padding:20px}
#cca-vedit .empty b{display:block;font-size:17px;color:inherit;margin-bottom:6px}
#cca-vedit .busy{position:absolute;left:12px;top:12px;right:12px;background:var(--card,#161a20);color:var(--text,#e8ecf2);border:1px solid var(--border,#303744);box-shadow:0 4px 14px #0005;padding:8px 12px;border-radius:6px;display:none;z-index:5}
#cca-vedit .busy.on{display:block}
#cca-vedit .busy .bar{height:6px;background:var(--border,#303744);border-radius:3px;margin-top:6px;overflow:hidden}
#cca-vedit .busy .bar i{display:block;height:100%;width:0;background:#3db4a6}
#cca-vedit .busy.up .row{display:none}
#cca-vedit .transport{display:flex;gap:6px;align-items:center;padding:6px 10px;border-top:1px solid #303744;flex-wrap:wrap}
#cca-vedit .transport .tm{font-variant-numeric:tabular-nums;color:inherit;min-width:9em}
#cca-vedit .tl{height:190px;overflow:auto;border-top:1px solid #303744;background:#13161b;position:relative}
#cca-vedit .tlsplit{flex:none;height:7px;cursor:ns-resize;background:#1a1e25;border-top:1px solid #303744;position:relative;touch-action:none}
#cca-vedit .tlsplit::after{content:"";position:absolute;left:50%;top:2px;width:44px;height:3px;margin-left:-22px;border-radius:2px;background:#4a5566}
#cca-vedit .tlsplit:hover::after,#cca-vedit .tlsplit.on::after{background:#ffd24d}
#cca-vedit .tl-in{position:relative;min-height:100%}
#cca-vedit .tl,#cca-vedit .transport,#cca-vedit .stage{user-select:none;-webkit-user-select:none}
#cca-vedit .ruler{position:sticky;top:0;height:22px;background:#1a1e25;border-bottom:1px solid #303744;cursor:pointer;z-index:2}
#cca-vedit .ruler span{position:absolute;top:2px;font-size:11px;color:inherit;transform:translateX(3px)}
#cca-vedit .ruler i{position:absolute;bottom:0;width:1px;height:6px;background:#555}
#cca-vedit [data-c="rows"]{display:flex;flex-direction:column-reverse}
#cca-vedit .trow{position:relative;height:34px;border-bottom:1px solid #20252e}
#cca-vedit .trow.zero{height:16px;background:#0f1216}
#cca-vedit [data-sec="tools"] button.on{background:#2b8f84;border-color:#3db4a6;color:#fff}
#cca-vedit .trow.zero .lab{line-height:16px}
#cca-vedit .trow[data-row="clip"]{background:#171d26;border-top:1px solid #2a3341}
#cca-vedit .trow[data-row="clip"] .lab{background:#171d26;color:inherit;font-weight:700}
#cca-gfont{position:fixed;inset:0;z-index:1003;background:#0009;display:none;align-items:center;justify-content:center;font:14px system-ui,sans-serif;color:#e4e7eb}
#cca-gfont.open{display:flex}
#cca-gfont .pb{background:#1a1e25;border:1px solid #303744;border-radius:10px;padding:12px;width:min(760px,calc(100vw - 32px));max-height:86vh;display:flex;flex-direction:column;gap:8px}
#cca-gfont .ph2{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
#cca-gfont input[data-f],#cca-gfont input[data-name]{flex:1;min-width:160px;background:#0e1115;color:#e4e7eb;border:1px solid #3a4250;border-radius:6px;padding:5px 8px;font:inherit}
#cca-gfont button{background:#20252e;color:#e4e7eb;border:1px solid #3a4250;border-radius:6px;padding:4px 10px;cursor:pointer;font:inherit;font-size:13px}
#cca-gfont button:disabled{opacity:.5;cursor:default}
#cca-gfont .ls{overflow-y:auto;flex:1;min-height:200px;border:1px solid #303744;border-radius:6px}
#cca-gfont .gf{display:grid;grid-template-columns:minmax(0,13em) minmax(0,1fr) auto auto;gap:10px;align-items:center;padding:6px 8px;border-bottom:1px solid #222831}
#cca-gfont .gf .sm{font-size:22px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#f2f4f7}
#cca-gfont .gf .tag{font-size:11px;color:#9fe0d6}
#cca-gfont .gf .ok{font-size:11px;color:#ffe9a3}
#cca-gfont .note{font-size:12.5px;color:inherit}
#cca-vedit .snapl{position:absolute;top:0;bottom:0;width:0;border-left:2px dashed #ffd24d;margin-left:-1px;pointer-events:none;z-index:4;display:none}
#cca-vedit .snapl.on{display:block}
#cca-vedit button[data-c="stretch"].on{background:#173a33;border-color:#3db4a6;color:#c9f1df}
#cca-vedit :is(button[data-c="snap"],button[data-c="follow"]).on{background:#3a3417;border-color:#ffd24d;color:#ffe9a3}
#cca-vedit .dmark{position:absolute;left:0;top:0;width:0;height:0;z-index:4;pointer-events:none;display:none}
#cca-vedit .dmark.on{display:block}
#cca-vedit .dmark .v{position:absolute;width:3px;margin-left:-1px;background:#3db4a6;border-radius:2px}
#cca-vedit .dmark .h{position:absolute;height:3px;margin-top:-1px;background:#3db4a6;border-radius:2px}
#cca-vedit .dmark .lb{position:absolute;background:#2b8f84;color:#fff;font-size:11.5px;line-height:18px;padding:0 6px;border-radius:4px;white-space:nowrap}
#cca-vedit .dmark.bad .v,#cca-vedit .dmark.bad .h{background:#c06055}
#cca-vedit .dmark.bad .lb{background:#a54a40}
#cca-vedit .stage.drop{outline:3px dashed #3db4a6;outline-offset:-6px}
#cca-vedit .tl.drop{outline:2px dashed #3db4a6;outline-offset:-3px}
#cca-vedit .dhint{position:absolute;left:50%;bottom:12px;transform:translateX(-50%);background:#000d;border:1px solid #3db4a6;color:#e4e7eb;
  padding:4px 10px;border-radius:6px;font-size:13px;display:none;z-index:6;pointer-events:none;white-space:nowrap}
#cca-vedit .stage.drop .dhint{display:block}
#cca-vedit .dhint.stretch{display:block}
#cca-vedit .trow .lab{position:sticky;left:0;z-index:1;display:inline-block;width:${GUT - 6}px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;line-height:34px;color:inherit;background:#13161b;padding:0 3px;pointer-events:none}
#cca-vedit .blk{position:absolute;top:4px;height:26px;border-radius:5px;box-sizing:border-box;border:1px solid #0006;overflow:hidden;
  font-size:12px;line-height:24px;padding:0 10px;white-space:nowrap;text-overflow:ellipsis;cursor:grab;color:#fff}
#cca-vedit .blk.clip{background:#2f6fb0;color:#fff}
#cca-vedit .blk.text{background:#8a5cc2;color:#fff}
#cca-vedit .blk.image{background:#b0812f;color:#fff}
#cca-vedit .blk.video{background:#2f9a6b;color:#fff}
#cca-vedit .blk.mosaic{background:#7a6a9a;color:#fff}
#cca-vedit .ov .mzb,#cca-vedit .ov .mz{position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none}
#cca-vedit .ov[data-kind="mosaic"]{outline:1px dashed #ffffff55}
#cca-vedit .blk.audio{background:#4d6b3a;color:#fff}
#cca-vedit .blk.audio.linked{background:#2f5a6f;color:#fff}
#cca-vedit .zm{display:inline-flex;align-items:center;gap:3px;margin-left:8px}
#cca-vedit .zm button{padding:2px 8px}
#cca-vedit .zm [data-c="zoomp"]{min-width:3.4em;text-align:center;font-size:12px;color:inherit}
#cca-vedit .stage.zoomed{cursor:grab}
#cca-vedit .stage.zoomed .frame{cursor:default}
#cca-vedit .stage.panning,#cca-vedit .stage.panning *{cursor:grabbing !important}
#cca-vedit .blk .wv{position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none}
#cca-vedit .vmeter{position:relative;height:14px;border-radius:4px;margin:6px 0 2px;background:linear-gradient(90deg,#1f3a24 0%,#1f3a24 72%,#3a3417 72%,#3a3417 90%,#3a1d1d 90%);overflow:hidden}
#cca-vedit .vmeter i{position:absolute;left:0;top:0;bottom:0;background:linear-gradient(90deg,#3dd68a 0%,#3dd68a 70%,#ffd24d 82%,#ff6b6b 95%);transition:width .06s linear}
#cca-vedit .vmeter b{position:absolute;top:0;bottom:0;width:2px;margin-left:-1px;background:#fff}
#cca-vedit .vmeter span{position:absolute;right:6px;top:-1px;font-size:11px;color:#fff;text-shadow:0 0 3px #000}
#cca-vedit .vmeter.over span{color:#ff9b9b}
#cca-vedit .vkl{display:grid;grid-template-columns:auto 1fr auto;gap:2px 8px;align-items:center;font-size:12px;margin-top:4px}
#cca-vedit .trow[data-row="au"]{background:#141a16}
#cca-vedit .blk .kfm{position:absolute;top:9px;width:8px;height:8px;margin-left:-4px;background:#ffd24d;border:1px solid #000;transform:rotate(45deg);pointer-events:none;z-index:1}
#cca-vedit .blk .trm{position:absolute;top:0;bottom:0;pointer-events:none}
#cca-vedit .blk .lpm{position:absolute;right:10px;top:0;font-style:normal;color:#ffb38f;font-weight:700;pointer-events:none}
#cca-vedit .blk .trm.l{left:0;background:linear-gradient(90deg,#ffffff70,#ffffff00)}
#cca-vedit .blk .trm.r{right:0;background:linear-gradient(270deg,#ffffff70,#ffffff00)}
#cca-vedit .blk.sel{box-shadow:0 0 0 2px #fff inset,0 0 0 2px #ffcc33;filter:brightness(1.18);z-index:3}
#cca-vedit .blk .eh{position:absolute;top:0;bottom:0;width:7px;background:#fff4;cursor:ew-resize}
#cca-vedit .blk .eh.l{left:0}
#cca-vedit .blk .eh.r{right:0}
#cca-vedit .ph{position:absolute;top:0;bottom:0;width:2px;background:#ff5d5d;pointer-events:none;z-index:3}
#cca-vedit .side{border-left:1px solid #303744;overflow-y:auto;padding:10px 12px;display:flex;flex-direction:column;gap:10px;container-type:inline-size}
#cca-vedit section{border:1px solid #303744;border-radius:12px;padding:9px 12px;background:#161a20}
#cca-vedit h4{margin:0 0 6px;font-size:14px;color:inherit}
#cca-vedit .row{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
#cca-vedit button{background:#20252e;color:#e4e7eb;border:1px solid #3a4250;border-radius:6px;padding:5px 10px;cursor:pointer;font:inherit;font-size:13px}
#cca-vedit button:hover{border-color:#3db4a6}
#cca-vedit button.on{background:#2b8f84;border-color:#3db4a6;color:#fff}
#cca-vedit button.pri{background:#2b8f84;border-color:#3db4a6;color:#fff;font-weight:700}
#cca-vedit button:disabled{opacity:.45;cursor:default}
#cca-vedit label.fl{display:grid;grid-template-columns:8.5em minmax(0,1fr);gap:6px;align-items:center;font-size:13px;color:inherit;margin-top:4px}
#cca-vedit input,#cca-vedit select,#cca-vedit textarea{background:#0e1115;color:#e4e7eb;border:1px solid #3a4250;border-radius:6px;padding:4px 6px;font:inherit;font-size:13px;box-sizing:border-box;width:100%}
#cca-vedit input[type=checkbox]{width:auto}
#cca-vedit input:disabled,#cca-vedit select:disabled{opacity:.5;cursor:not-allowed}
#cca-vedit input[type=color]{padding:0;height:28px}
#cca-vedit input[type=range]{accent-color:#3db4a6;padding:0}
#cca-vedit textarea{min-height:60px;resize:vertical}
#cca-vedit .note{font-size:13px;color:inherit;margin-top:4px}
${sectionCss("#cca-vedit")}
${frameHlCss("#cca-vedit")}
#cca-vedit label.ck{display:flex;gap:6px;align-items:center;font-size:13px;color:inherit;margin-top:5px;cursor:pointer}
#cca-vedit label.ck input:disabled+span{opacity:.45}
#cca-vedit .ckrow{gap:2px 12px}
#cca-vedit .trbox{border-top:1px dashed #4a3442;padding-top:4px;margin-top:6px}
#cca-vedit .fxmore{border-top:1px solid var(--line,#8886);margin-top:6px;padding-top:6px}
#cca-vedit .trbox:first-child{border-top:0;margin-top:0}
#cca-vedit .trbox>b{font-size:12.5px;color:#f6d2e5}
#cca-vedit .kfl{margin-top:6px;display:flex;flex-direction:column;gap:3px}
#cca-vedit .kfrow{display:grid;grid-template-columns:auto minmax(0,1fr) auto auto;gap:4px;align-items:center;font-size:12px;color:#e9e1bd;background:#2a2615;border-radius:5px;padding:2px 4px}
#cca-vedit .kfrow .kv{color:#b8ae86;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#cca-vedit .kfrow button{padding:1px 6px;font-size:12px}
#cca-vedit .kfnote{color:#ffd24d}
#cca-vedit .stage.eyedrop,#cca-vedit .stage.eyedrop *{cursor:crosshair !important}
#cca-vedit .warn{font-size:13px;background:#231d12;border:1px solid #6b5422;border-radius:6px;padding:6px 8px;color:#e8d9b5;margin-top:6px}
#cca-vedit .xy{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px}
#cca-vedit .mbar,#cca-vedit .mntabs,#cca-vedit .mnsplit,#cca-vedit .tmore{display:none}
#cca-vedit .stage,#cca-vedit .ruler,#cca-vedit .blk.sel,#cca-vedit .blk.sel .eh,#cca-vedit .ov,#cca-vedit .crop{touch-action:none}
#cca-vedit.mob .hd{padding:6px 8px;gap:6px;flex-wrap:nowrap}#cca-vedit.mob .hd b,#cca-vedit.mob .hd .nm{display:none}#cca-vedit.mob .hd button{white-space:nowrap;padding:8px 7px;font-size:12px}
#cca-vedit.mob .main{display:flex!important;flex-direction:column}#cca-vedit.mob .cca-split,#cca-vedit.mob .secbar{display:none!important}#cca-vedit.mob .left{flex:1 1 0}
#cca-vedit.mob .stage{min-height:90px}#cca-vedit.mob .tl{height:min(34vh,250px);max-height:calc(100dvh - 360px);min-height:80px}
#cca-vedit.mob .transport{padding:6px 8px;border-top:0}#cca-vedit.mob .transport .tm{min-width:0;font-size:13px}#cca-vedit.mob .transport button{padding:9px 10px;white-space:nowrap}#cca-vedit.mob .transport .tmore{display:block;min-width:46px}
#cca-vedit.mob .transport>.ed{flex:1 1 auto;padding:9px 4px}#cca-vedit.mob .transport .brk{flex:1 0 100%;height:0}#cca-vedit.mob .transport:not(.more)>.ex{display:none}
#cca-vedit.mob .mbar{display:flex;gap:4px;flex:none;padding:6px 8px calc(6px + env(safe-area-inset-bottom));border-top:1px solid var(--border,#303744)}#cca-vedit.mob .mbar button{flex:1 1 0;padding:10px 4px}#cca-vedit.mob .mbar button.on{background:var(--accent,#3db4a6);color:#fff}
#cca-vedit.mob .side{display:none;border-left:0}#cca-vedit.mob .mnopen .side{display:flex;flex:0 1 var(--sideh,56%);min-height:0}
#cca-vedit.mob .mnopen :is(.tl,.tlsplit,.transport>.ed,.transport>.ex,.transport .tmore,.transport .brk){display:none!important}
#cca-vedit.mob .tlsplit,#cca-vedit.mob .mnopen .mnsplit{display:flex;flex:none;height:24px;align-items:center;justify-content:center;cursor:row-resize;touch-action:none;background:var(--card,#161a20);border-top:1px solid var(--border,#303744)}#cca-vedit.mob .tlsplit::after{display:none}#cca-vedit.mob .mnsplit::before,#cca-vedit.mob .tlsplit>i{content:"";width:56px;height:6px;border-radius:3px;background:var(--muted,#8a94a3)}#cca-vedit.mob :is(.mnsplit,.tlsplit).on{background:var(--accent,#3db4a6)}
#cca-vedit.mob .mntabs{display:flex;gap:4px;order:-1;position:sticky;top:-10px;z-index:5;padding:4px 0;background:var(--card,#161a20)}#cca-vedit.mob .mntabs button{flex:1;min-width:0;padding:8px 2px;font-size:13px}#cca-vedit.mob .mntabs button.on{background:var(--accent,#3db4a6);color:#fff}
#cca-vedit.mob .side>section[data-sec]{display:none}#cca-vedit.mob .main[data-tab=tools] .side>section[data-sec=tools],#cca-vedit.mob .main[data-tab=insp] .side>section[data-sec=insp],#cca-vedit.mob .main[data-tab=out] .side>section[data-sec=export],#cca-vedit.mob .main[data-tab=guide] .side>section[data-sec=guide]{display:block!important}
#cca-vedit.mob [data-sec=tools] button{padding:10px 14px}#cca-vedit.mob input,#cca-vedit.mob select,#cca-vedit.mob textarea{font-size:16px}#cca-vedit.mob .side .row>button{padding:8px 12px}
#cca-vedit.mob .trow{height:42px}#cca-vedit.mob .trow.zero{height:14px}#cca-vedit.mob .blk{height:34px;line-height:32px}#cca-vedit.mob .trow .lab{line-height:42px}#cca-vedit.mob .trow.zero .lab{line-height:14px}#cca-vedit.mob .ruler{height:28px}
#cca-vedit.mob .blk .eh{display:none}#cca-vedit.mob .blk.sel .eh{display:block;width:min(24px,30%);background:#fff7}
#cca-vedit.mob .zm{display:none}#cca-vedit.mob .bb-h{width:14px;height:14px;margin:-7px 0 0 -7px}#cca-vedit.mob .bb-h::after{content:"";position:absolute;inset:-10px}#cca-vedit.mob .bb-e,#cca-vedit.mob .bb-w{width:10px;height:18px;margin:-9px 0 0 -5px}#cca-vedit.mob .bb-n,#cca-vedit.mob .bb-s{width:18px;height:10px;margin:-5px 0 0 -9px}#cca-vedit.mob .bb-rot{width:28px;height:28px;line-height:28px;margin-left:-14px}
@media (any-pointer:coarse){
#cca-vedit .stage,#cca-vedit .stage *:not(textarea):not(input){touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
#cca-vedit .stage [contenteditable=true],#cca-vedit .stage [contenteditable=true] *{-webkit-user-select:text;user-select:text}
#cca-vedit .hd,#cca-vedit .tl,#cca-vedit .transport{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
#cca-vedit .cca-split{width:22px;margin-left:-11px;touch-action:none}
#cca-vedit .tlsplit::before{content:"";position:absolute;left:0;right:0;top:-10px;bottom:-10px;z-index:9}
#cca-vedit .trow{height:42px}#cca-vedit .trow.zero{height:14px}#cca-vedit .blk{height:34px;line-height:32px}#cca-vedit .trow .lab{line-height:42px}#cca-vedit .trow.zero .lab{line-height:14px}#cca-vedit .ruler{height:28px}
#cca-vedit .blk .eh{display:none}#cca-vedit .blk.sel .eh{display:block;width:min(24px,30%);background:#fff7}
#cca-vedit .bb-h{width:14px;height:14px;margin:-7px 0 0 -7px}#cca-vedit .bb-h::after{content:"";position:absolute;inset:-12px}#cca-vedit .bb-e,#cca-vedit .bb-w{width:10px;height:18px;margin:-9px 0 0 -5px}#cca-vedit .bb-n,#cca-vedit .bb-s{width:18px;height:10px;margin:-5px 0 0 -9px}#cca-vedit .bb-rot{width:28px;height:28px;line-height:28px;margin-left:-14px}
#cca-vedit .crop .bb-h::after{inset:-16px}
}
`;
  document.head.appendChild(s);
}

function build() {
  css();
  ui = document.createElement("div");
  ui.id = "cca-vedit";
  ui.tabIndex = -1;
  ui.innerHTML = `<div class="box">
    <div class="hd"><b>動画編集</b><span class="nm" data-c="name"></span><span class="sp"></span>
      <button data-c="undo" title="元に戻す(Ctrl+Z)" disabled>↶ 元に戻す</button>
      <button data-c="redo" title="やり直す(Ctrl+Y)" disabled>↷ やり直す</button>
      <button data-c="hsave" title="今の編集を一時保存します(Ctrl+S)。🕘 履歴から開き直せます">📌 一時保存</button>
      <button data-c="hist" title="一時保存・自動保存した編集を開き直します">🕘 履歴</button>
      <button class="pri" data-c="export" title="この端末の中で書き出して、ダウンロードします(サーバーには送りません)" disabled>🎬 書き出す</button>
      <button data-c="close">閉じる</button></div>
    <div class="main">
      <div class="left">
        <div class="stage" data-c="stage">
          <div class="frame" data-c="frame"><div class="win" data-c="win"><canvas class="eb" data-c="ebc"></canvas><video data-c="vmain" playsinline preload="auto"></video><canvas class="kc" data-c="keycv"></canvas></div><div class="ovl" data-c="ovl"></div><canvas class="pathcv" data-c="pathcv"></canvas></div>
          <div class="aibadge" data-c="aibadge" hidden>AI で背景を消すのは書き出しのときです(プレビューでは消えません)</div>
          <div class="selfr" data-c="selfr"><div class="wbox" data-c="wbox"></div></div>
          <div class="empty" data-c="empty"><div><b>動画を入れてください</b>下の「＋ 動画をつなげる」で選びます。何本でも順につなげられます。動画なしで、文字や画像だけでも作れます。</div></div>
          <div class="dhint" data-c="dhint"></div>
          <div class="busy" data-c="busy"><span data-c="busytext"></span><div class="bar"><i data-c="busybar"></i></div>
            <div class="row" style="margin-top:6px"><button data-c="cancel">中止</button></div></div>
        </div>
        <div class="tlsplit" data-c="tlsplit" title="上下にドラッグすると、プレビューとタイムラインの境目を動かせます(ダブルクリックで元の高さ)"><i></i></div>
        <div class="transport">
          <button data-c="play" title="再生 / 停止(スペース)">▶ 再生</button><span class="tm" data-c="time">0:00.0 / 0:00.0</span>
          <span class="zm" title="プレビューの拡大: ホイールで拡大・縮小、右ボタン・中ボタンのドラッグ(拡大中は、画面の外側の灰色の所をドラッグしても)で動かす"><button data-c="zout" title="縮小">－</button><span data-c="zoomp">100%</span><button data-c="zin" title="拡大">＋</button><button data-c="zfit" title="全体を表示">全体</button></span>
          <span class="sp"></span>
          <button data-c="add-video" title="動画を、いちばん下の段の最後につなげます">＋ 動画をつなげる</button>
          <button data-c="add-pip" title="動画を、再生位置から画面に重ねます(ピクチャーインピクチャー)">＋ 動画を重ねる</button>
          <button data-c="add-image">＋ 画像の挿入</button>
          
          <button data-c="add-audio" title="音声ファイル(mp3・wav など)や、動画の音だけを音声の段に置きます">＋ 音声の挿入</button>
          <button data-c="split" title="選んだもの(動画・文字・画像)を、再生位置で 2 つに分ける(S)。再生位置が外なら真ん中で分けます">✂ 分割</button>
          <button data-c="dup" title="選んだものを複製する(Ctrl+D)。すぐ後ろに置きます。Ctrl+C でコピー・Ctrl+X で切り取り・Ctrl+V で再生位置に貼り付け">⧉ 複製</button>
          <button data-c="lock" title="ロックすると、動かす・伸び縮み・分割・変える・消すができなくなります。プレビューでは押しても選ばれず、後ろのものを選べます(タイムラインからは選べます)">ロック</button>
          <button data-c="hide" title="選んだレイヤー(文字・画像・動画・図形・モザイク)を、プレビューと書き出しに出さないようにします(タイムラインには残ります。もう一度押すと表示)">非表示</button>
          <button data-c="group" title="選んだレイヤーをグループにする(Ctrl+G)。Shift / Ctrl を押しながら押すと、いくつも選べます">⛓ グループ</button><button data-c="ungroup" title="グループを解く(Ctrl+Shift+G)">解く</button>
          <button data-c="del" title="選んだものを消す(Delete)">🗑 消す</button>
          <button data-c="stretch" title="オンのとき、タイムラインで動画・音声の端をドラッグすると、切り取らずに速さを変えて伸び縮みさせます(タイムストレッチ。速さ % も変わります)。Shift を押しながらドラッグしても同じ">⇔ 伸縮(タイムストレッチ)</button>
          <button data-c="snap" class="on" title="ドラッグしたときに、ほかのレイヤーの始まり・終わり・再生位置にそろえる(近くに無ければ 0.1 秒ずつ。大きく拡大しているときは 0.01 秒ずつ)。プレビューの枠も、画面やほかのレイヤーの端・真ん中にそろえる(Alt を押しながらドラッグすると、そろえない)">🧲 スナップ</button><button data-c="follow" class="on" title="再生中に、タイムラインを再生位置に合わせて自動でスクロールする">追従</button>
          <label class="row" style="font-size:12px;color:inherit">表示の幅<input type="range" data-c="zoom" min="10" max="400" value="60" style="width:110px"></label>
        </div>
        <div class="tl" data-c="tl"><div class="tl-in" data-c="tlin"><div class="ruler" data-c="ruler"></div><div data-c="rows"></div><div class="ph" data-c="ph"></div><div class="snapl" data-c="snapl"></div><div class="dmark" data-c="dmark"><div class="v"></div><div class="h"></div><div class="lb"></div></div></div></div>
      </div>
      <div class="mnsplit" data-c="mnsplit"></div>
      <div class="side">
        <div class="mntabs" data-c="mntabs"><button type="button" data-tab="tools">追加</button><button type="button" data-tab="insp">編集</button><button type="button" data-tab="out">書き出し</button><button type="button" data-tab="guide">使い方</button></div>
        <div class="row secbar" data-c="secbar"></div>
        <section data-sec="tools"><h4>ツール</h4>
          <div class="row">
            <button data-c="tool-sel" class="on" title="プレビューやタイムラインで押したレイヤーを選び、枠で動かす・大きさ・回転を変える">↖ 選択</button>
            <button data-c="add-text">＋ 文字</button>
            <button data-c="add-mosaic" title="モザイク(またはぼかし・塗りつぶし)を画像のように置きます。動かす・大きさ・回すは枠で、動く被写体に合わせるときはキーフレームで">＋ モザイク</button>
            <button data-c="add-shape" title="図形(四角・丸・星・ハート・タイル・水玉など)のレイヤーを追加します。動画・画像のマスクに使えます(上の段の動画・画像で「下のレイヤーで切り抜く」)">＋ 図形</button>
            <button data-c="add-path" title="プレビューに点を置いてパスを描き、図形のレイヤーにします(Alt + クリックで曲線)。マスクに使えます">✒ パス</button>
            <button data-c="wm" title="登録した透かし画像を、右下・左下・右上・左上・真ん中に置きます(最初から最後まで)">💧 透かし</button>
          </div></section>
        <section data-sec="export"><h4>書き出す動画</h4>
          <div class="row" data-c="hsout"></div>
          <label class="fl">大きさ(幅×高さ)<span class="row" style="flex-wrap:nowrap"><input type="number" data-p="w" min="16" max="4096" step="2"> × <input type="number" data-p="h" min="16" max="4096" step="2"></span></label>
          <label class="fl">fps<input type="number" data-p="fps" min="1" max="120" step="0.001"></label>
          <div class="row" style="margin-top:6px"><button data-c="fitfirst" title="書き出す大きさと fps を、選んだ動画(選んでいなければ最初の動画)の切り取った範囲に合わせます">選んだ動画に合わせる</button></div>
          ${frameHlHtml()}
          <label class="fl">形式<select data-p="format">
            <option value="mp4">MP4(H.264・音あり)</option><option value="webm">WebM(VP9・透明と音あり)</option>
            <option value="gif">GIF アニメ(透明あり・音なし)</option><option value="wav">WAV(音だけ)</option></select></label>
          <label class="fl">背景<select data-p="bg"><option value="black">黒</option><option value="white">白</option><option value="transparent">透明</option></select></label>
          <label class="fl" title="背景が透明のときの、プレビューでの見え方です(書き出しには関係しません)">透明の表示<span class="row" style="flex-wrap:nowrap;gap:6px;min-width:0">
            <select data-c="vbg" style="flex:1;min-width:0"><option value="checker">透明柄</option><option value="white">白</option><option value="black">黒</option><option value="color">色を選ぶ</option></select>
            <input type="color" data-c="vbgc" style="width:3em"></span></label>
          <div data-c="expopts"></div>
          <div class="row" data-c="outbtns" style="margin-top:8px"></div>
          <div class="note" data-c="fmtnote"></div>
          <div class="note" data-c="info"></div>
          <div data-c="fontwarn" hidden></div></section>
        <section data-sec="insp" data-c="insp"></section>
        <section data-sec="guide"><h4>使い方</h4>
          <div class="note">タイムライン: 動画や文字をドラッグして動かし、両端をドラッグして長さを変えます。上の目盛りを押すと、その位置へ移ります。
            文字・画像・動画はプレビューの上でドラッグして動かし、右下の■で大きさを変えます。</div>
          <div class="note">重なる順番: 上の段ほど手前に重なり、いちばん下の「動画」の段が土台です。段を上下にドラッグすると順番が変わります。
            「動画」の段の動画を上へドラッグすると重ねる動画に、重ねる動画を「動画」の段へドラッグするとつなげる動画になります。</div>
          <div class="note">ドラッグ&ドロップ: 動画・画像のファイルを、タイムラインに置くとその場所に(「動画」の段ならつなげる、上の段なら重ねる)、
            プレビューに置くと置いた所に重ねます(ピクチャーインピクチャー)。何も入っていないときは 1 本目の動画になります。</div></section>
      </div>
    </div></div>`;
  document.body.appendChild(ui);
  bind();
  setupViewMode();
  setupPinch();
  enhanceNotes(ui);
}

const $ = (sel) => ui.querySelector(sel);
const P = () => st.proj;
const vmain = () => $('[data-c="vmain"]');

const spd = (x) => clamp(Number(x?.speed) || 1, 0.05, 16);
const pctOf = (x) => `${Math.round(spd(x) * 100)}%`;
const lenOf = (c) => (c.out - c.in) / spd(c);
function starts() { let t = 0; return P().clips.map((c) => { const s = t; t += lenOf(c); return s; }); }
function total() {
  if (P().clips.length) return P().clips.reduce((a, c) => a + lenOf(c), 0);
  return Math.max(0, ...P().overlays.map((o) => o.end), ...(P().audios || []).map((a) => audioView(a).start + audioLen(a)));
}
function clipAt(t) {
  const ss = starts(), cs = P().clips;
  for (let i = 0; i < cs.length; i++) if (t < ss[i] + lenOf(cs[i]) - 1e-6 || i === cs.length - 1) return { i, c: cs[i], s: ss[i], local: cs[i].in + clamp(t - ss[i], 0, lenOf(cs[i])) * spd(cs[i]) };
  return null;
}
function audioView(a) {
  if (a.link != null) {
    const o = P().overlays.find((x) => x.id === a.link && x.kind === "video");
    if (o) return { start: o.start, in: o.in || 0, out: (o.in || 0) + (o.end - o.start) * spd(o), speed: spd(o) };
    const i = P().clips.findIndex((c) => c.id === a.link);
    if (i >= 0) { const c = P().clips[i]; return { start: starts()[i], in: c.in, out: c.out, speed: spd(c) }; }
  }
  return { start: a.start || 0, in: a.in || 0, out: a.out, speed: spd(a) };
}
const audioLen = (a) => { const v = audioView(a); return (v.out - v.in) / v.speed; };
const rowOf = (o) => (Number.isInteger(o?.row) && o.row >= 0 ? o.row : 0);
function orderedOverlays() { return P().overlays.map((o, i) => [o, i]).sort((a, b) => rowOf(a[0]) - rowOf(b[0]) || a[1] - b[1]).map((x) => x[0]); }
function normRows() {
  const rs = [...new Set(P().overlays.map(rowOf))].sort((a, b) => a - b);
  const m = new Map(rs.map((r, i) => [r, i]));
  for (const o of P().overlays) o.row = m.get(rowOf(o));
}
const rowCount = () => (P().overlays.length ? Math.max(...P().overlays.map(rowOf)) + 1 : 1);
const rowEnd = (r) => Math.max(0, ...P().overlays.filter((o) => rowOf(o) === r).map((o) => o.end));
function fitWH(vw, vh, crop) {
  const [W, H] = P().size;
  const cw = crop ? crop[2] : vw || 16, ch = crop ? crop[3] : vh || 9;
  const k = Math.min(W / cw, H / ch);
  return [r3((cw * k) / W), r3((ch * k) / H)];
}
function migrateProject(p) {
  p.clips = Array.isArray(p.clips) ? p.clips : [];
  p.overlays = Array.isArray(p.overlays) ? p.overlays : [];
  p.audios = Array.isArray(p.audios) ? p.audios : [];
  if (p.v >= 26 && !p.clips.length) return p;
  const base = p.clips.length ? 1 : 0;
  if (!p.overlays.every((o) => Number.isInteger(o.row))) p.overlays.forEach((o, i) => { o.row = i + base; });
  else if (base) for (const o of p.overlays) o.row = (o.row || 0) + 1;
  const [W, H] = Array.isArray(p.size) ? p.size : [1280, 720];
  let t = 0;
  const conv = p.clips.map((c) => {
    const cw = c.crop ? c.crop[2] : c.w || 16, ch = c.crop ? c.crop[3] : c.h || 9;
    const k = Math.min(W / cw, H / ch), bw = (cw * k) / W, bh = (ch * k) / H, sc = Number(c.s ?? 1) || 1;
    const sp = clamp(Number(c.speed) || 1, 0.05, 16), len = (c.out - c.in) / sp;
    const kf = (c.kf || []).map((q) => { const n = { ...q }; if (q.s != null) { n.w = r3(bw * q.s); n.h = r3(bh * q.s); delete n.s; } return n; });
    const o = { id: c.id, kind: "video", src: c.src, name: c.name, start: r3(t), end: r3(t + len), row: 0, in: c.in, dur: c.dur, speed: sp,
      audio: false, volume: c.volume ?? 1, fps: c.fps, vw: c.w, vh: c.h, hasAudio: c.audio, alpha: !!c.alpha, aspect: cw / ch, keepAspect: true,
      x: c.x ?? 0.5, y: c.y ?? 0.5, w: r3(bw * sc), h: r3(bh * sc), rot: c.rot || 0, opacity: c.opacity ?? 1,
      crop: c.crop || null, key: c.key, edge: c.edge, loop: c.loop, tin: c.tin, tout: c.tout, kf, kfEase: c.kfEase };
    t += len;
    return o;
  });
  p.overlays = [...conv, ...p.overlays];
  p.clips = [];
  p.v = 26;
  return p;
}
function volAt(a, tl) {
  const ks = a.vkf;
  if (!ks?.length) return Number(a.volume ?? 1);
  if (tl <= ks[0].t) return ks[0].v;
  for (let i = 1; i < ks.length; i++) if (tl <= ks[i].t) {
    let q = (tl - ks[i - 1].t) / Math.max(1e-6, ks[i].t - ks[i - 1].t);
    q = easeF(q, a.vkEase || "smooth");
    return ks[i - 1].v + (ks[i].v - ks[i - 1].v) * q;
  }
  return ks.at(-1).v;
}
function setVolKey(a, v, tl = st.t - audioView(a).start) {
  tl = r3(clamp(tl, 0, audioLen(a)));
  a.vkf = [...(a.vkf || [])];
  const k = a.vkf.find((x) => Math.abs(x.t - tl) < 0.03);
  if (k) k.v = r3(clamp(v, 0, 4)); else a.vkf.push({ t: tl, v: r3(clamp(v, 0, 4)) });
  a.vkf.sort((x, y) => x.t - y.t);
}
const peaks = new Map();
function getPeaks(src) {
  if (!src) return null;
  const c = peaks.get(src);
  if (c) return c.data || null;
  const e = { data: null };
  peaks.set(src, e);
  api.fetchApi(`/cca_generator/videoedit/peaks?value=${encodeURIComponent(src)}`, { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null)).then((j) => { if (j?.peak) { e.data = j; if (ui?.classList.contains("open")) { clearTimeout(st.wvTimer); st.wvTimer = setTimeout(() => { drawWaves(); updateMeter(); }, 60); } } })
    .catch(() => {});
  return null;
}
function levelAt(a, t) {
  const v = audioView(a), len = audioLen(a), tl = t - v.start;
  if (tl < 0 || tl >= len || a.mute) return { rms: 0, peak: 0 };
  const pk = getPeaks(a.src);
  if (!pk) return null;
  let g = volAt(a, tl);
  if (a.fadeIn > 0) g *= clamp(tl / a.fadeIn, 0, 1);
  if (a.fadeOut > 0) g *= clamp((len - tl) / a.fadeOut, 0, 1);
  const i = Math.floor((v.in + tl * v.speed) * pk.rate);
  return { rms: (pk.rms[i] || 0) * g, peak: (pk.peak[i] || 0) * g };
}
const dbOf = (x) => (x > 1e-5 ? 20 * Math.log10(x) : -Infinity);
function updateMeter() {
  const m = ui && $('[data-c="vmeter"]');
  if (!m) return;
  const a = st.sel?.type === "au" ? findSel() : null;
  const lv = a ? levelAt(a, st.t) : null;
  const w = (x) => `${clamp((dbOf(x) + 60) / 66, 0, 1) * 100}%`;
  m.querySelector("i").style.width = lv ? w(lv.rms) : "0%";
  m.querySelector("b").style.left = lv ? w(lv.peak) : "0%";
  m.querySelector("span").textContent = lv ? (lv.peak > 1e-5 ? `${dbOf(lv.peak).toFixed(1)} dB` : "-∞ dB") : a ? T("読み込み中…") : "";
  m.classList.toggle("over", !!lv && lv.peak >= 1);
}
function drawWaves() {
  if (!ui) return;
  for (const cv of $('[data-c="rows"]').querySelectorAll("canvas.wv")) {
    const a = (P().audios || []).find((x) => x.id === Number(cv.dataset.id));
    if (!a) continue;
    const blk = cv.parentElement, cw = Math.max(1, blk.clientWidth), w = Math.min(16000, cw), h = Math.max(1, blk.clientHeight);
    cv.width = w; cv.height = h;
    const g = cv.getContext("2d");
    g.clearRect(0, 0, w, h);
    const v = audioView(a), pk = getPeaks(a.src);
    const k = st.pxs;
    if (pk) {
      g.fillStyle = a.mute ? "rgba(255,255,255,.18)" : "rgba(210,255,190,.55)";
      for (let x = 0; x < w; x++) {
        const tl = (1 + x * cw / w) / k, tn = (1 + (x + 1) * cw / w) / k;
        const i0 = Math.floor((v.in + tl * v.speed) * pk.rate), i1 = Math.max(i0 + 1, Math.floor((v.in + tn * v.speed) * pk.rate));
        let top = 0;
        for (let i = i0; i < i1; i++) top = Math.max(top, pk.peak[i] || 0);
        // 小さい音も見えるように、高さは平方根で描く
        const lv = clamp(top * volAt(a, tl), 0, 1), y = lv > 0.001 ? Math.max(1, Math.sqrt(lv) * (h / 2 - 2)) : 0;
        if (y > 0) g.fillRect(x, h / 2 - y, 1, y * 2);
      }
    }
    g.strokeStyle = ovc("volume", "#ffd24d");
    g.lineWidth = 1.5;
    g.beginPath();
    for (let x = 0; x <= w; x += 2) { const y = h - 2 - clamp(volAt(a, (1 + x * cw / w) / k) / 4, 0, 1) * (h - 4); if (x) g.lineTo(x, y); else g.moveTo(x, y); }
    g.stroke();
    g.fillStyle = ovc("volume", "#ffd24d");
    for (const q of a.vkf || []) { const x = (q.t * k - 1) * w / cw, y = h - 2 - clamp(q.v / 4, 0, 1) * (h - 4); g.beginPath(); g.arc(x, y, 3, 0, Math.PI * 2); g.fill(); }
  }
}
function newAudio(src, name, dur, extra = {}) {
  return { id: uid++, src, name, dur, link: null, start: 0, in: 0, out: dur, speed: 1, volume: 1, mute: false, keepPitch: true, fadeIn: 0, fadeOut: 0, ...extra };
}
const DEF = { x: 0.5, y: 0.5, s: 1, w: 0.3, h: 0.3, size: 0.08, rot: 0, opacity: 1 };
const AKEYS = { clip: ["x", "y", "s", "rot", "opacity"], text: ["x", "y", "size", "rot", "opacity"], media: ["x", "y", "w", "h", "rot", "opacity"] };
const kindKey = (type, it) => (type === "clip" ? "clip" : it.kind === "text" ? "text" : "media");
function animState(it, keys, tl) {
  const out = {};
  for (const k of keys) out[k] = Number.isFinite(Number(it[k])) ? Number(it[k]) : DEF[k];
  const kf = [...(it.kf || [])].sort((a, b) => a.t - b.t);
  if (!kf.length) return out;
  let a, b, p = 0;
  if (tl <= kf[0].t) { a = b = kf[0]; } else if (tl >= kf[kf.length - 1].t) { a = b = kf[kf.length - 1]; } else {
    let i = 0;
    while (i < kf.length - 1 && kf[i + 1].t <= tl) i++;
    a = kf[i]; b = kf[i + 1];
    p = easeF((tl - a.t) / Math.max(1e-6, b.t - a.t), it.kfEase || "smooth");
  }
  for (const k of keys) {
    const va = Number.isFinite(Number(a[k])) ? Number(a[k]) : out[k], vb = Number.isFinite(Number(b[k])) ? Number(b[k]) : out[k];
    out[k] = va + (vb - va) * p;
  }
  return out;
}
function lookAt(it, type, tl, len) {
  const key = kindKey(type, it), stt = animState(it, AKEYS[key], tl);
  return { stt, ...transAt(stt, it, tl, len, key) };
}
function snapshot() { return JSON.stringify(P()); }
function commit(before) {
  if (st.batch) return;
  if (before === snapshot()) return;
  st.undo.push(before);
  st.pathPrev = null;
  if (st.undo.length > MAX_UNDO) st.undo.shift();
  st.redo = [];
  st.dirty = true;
}
function change(fn) { const b = snapshot(); fn(); commit(b); refresh(); }
function undo() {
  if (st.cropMode) { cancelCrop(); return; }
  if (!st.pathDraw && st.pathPrev) { st.pathDraw = st.pathPrev; st.pathPrev = null; st.sel = null; st.msel = []; refresh(); renderPathCv(); renderInspector(); return; } if (!st.undo.length) return; st.redo.push(snapshot()); st.proj = JSON.parse(st.undo.pop()); st.dirty = true; afterLoad(); }
function redo() { if (!st.redo.length) return; st.undo.push(snapshot()); st.proj = JSON.parse(st.redo.pop()); st.dirty = true; afterLoad(); }
function afterLoad() {
  if (st.sel && !findSel()) st.sel = null;
  st.t = clamp(st.t, 0, total());
  st.cur = -1;
  refresh();
  seek(st.t);
}
function selOvIds() {
  if (st.msel.length) return st.msel.filter((id) => P().overlays.some((o) => o.id === id));
  return st.sel?.type === "ov" && P().overlays.some((o) => o.id === st.sel.id) ? [st.sel.id] : [];
}
const selOvs = () => { const ids = new Set(selOvIds()); return P().overlays.filter((o) => ids.has(o.id)); };
const isSelOv = (id) => selOvIds().includes(id);
function toggleOv(id) {
  const cur = selOvIds();
  const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
  st.msel = next.length > 1 ? next : [];
  st.sel = next.length ? { type: "ov", id: next.at(-1) } : null;
}
function selItems() {
  if (st.msel.length > 1) return selOvs();
  const s = findSel();
  return s ? [s] : [];
}
function toggleLockSel() {
  const list = selItems();
  if (!list.length) return;
  const on = !list.every((x) => x.locked);
  change(() => { for (const x of list) x.locked = on || undefined; });
}
function groupSelV(on) {
  const list = selOvs();
  if (on) {
    if (list.length < 2) { ctx.notify(T("2 つ以上のレイヤーを選んでください(Shift / Ctrl を押しながら押すと、いくつも選べます)"), "info"); return; }
    if (list.some((x) => x.locked)) { lockedNotifyV(); return; }
    const gid = `g${Date.now().toString(36)}`;
    const ord = [...list].sort((a, b) => rowOf(b) - rowOf(a) || a.start - b.start);
    change(() => {
      for (const x of list) if (x.gid && !P().overlays.some((y) => y.gid === x.gid && !list.includes(y))) delete P().groups?.[x.gid];
      ord.forEach((x, i) => { x.gid = gid; x.gi = i; });
      (P().groups ||= {})[gid] = { tin: { order: "fwd", stagger: 0.7 }, tout: { order: "fwd", stagger: 0.7 } };
      st.msel = list.map((x) => x.id);
    });
    ctx.notify(T("グループにしました(押すとまとめて選びます)"), "info");
  } else {
    const gs = new Set(list.map((x) => x.gid).filter(Boolean));
    const sv = findSel(), lk = st.sel?.type === "au" && sv?.link != null ? sv : (st.sel?.type === "clip" || st.sel?.type === "ov") ? (P().audios || []).find((a) => a.link === sv?.id) : null;
    if (!gs.size && lk) { change(() => { const v = audioView(lk); Object.assign(lk, { link: null, start: v.start, in: v.in, out: v.out, speed: v.speed }); }); ctx.notify(T("動画と音声を切り離しました"), "info"); return; }
    if (!gs.size) return;
    change(() => { for (const x of P().overlays) if (gs.has(x.gid)) { delete x.gid; delete x.gi; } for (const g of gs) delete P().groups?.[g]; });
    ctx.notify(T("グループを解きました"), "info");
  }
}
function drawGroupFrames() {
  const tin = $('[data-c="tlin"]');
  for (const f of tin.querySelectorAll(":scope > .gfr")) f.remove();
  const R = tin.getBoundingClientRect();
  for (const [gid, list] of groupMap()) {
    const rs = list.map((o) => tin.querySelector(`.blk[data-type="ov"][data-id="${o.id}"]`)?.getBoundingClientRect()).filter((r) => r?.width);
    if (rs.length < 2) continue;
    const l = Math.min(...rs.map((r) => r.left)) - R.left - 3, t = Math.min(...rs.map((r) => r.top)) - R.top - 3;
    const w = Math.max(...rs.map((r) => r.right)) - R.left + 3 - l, h = Math.max(...rs.map((r) => r.bottom)) - R.top + 3 - t;
    const f = document.createElement("div");
    f.className = "gfr";
    f.dataset.gid = gid;
    Object.assign(f.style, { left: `${l}px`, top: `${t}px`, width: `${w}px`, height: `${h}px` });
    f.innerHTML = `<div class="gfh l" data-gedge="l" title="${esc(T("ドラッグで、グループの中全体の長さを同じ割合で変えます"))}"></div><div class="gfh r" data-gedge="r" title="${esc(T("ドラッグで、グループの中全体の長さを同じ割合で変えます"))}"></div>`;
    for (const hd of f.querySelectorAll(".gfh")) hd.addEventListener("pointerdown", (e) => startGroupFrameDrag(e, gid, hd.dataset.gedge));
    tin.appendChild(f);
  }
}
function startGroupFrameDrag(e, gid, side) {
  e.preventDefault();
  e.stopPropagation();
  const mem = P().overlays.filter((x) => x.gid === gid);
  if (mem.some((x) => x.locked)) { lockedNotifyV(); return; }
  const S0 = Math.min(...mem.map((x) => x.start)), E0 = Math.max(...mem.map((x) => x.end)), x0 = e.clientX, before = snapshot();
  const org = new Map(mem.map((x) => [x.id, { s: x.start, e: x.end, sp: spd(x) }]));
  const move = (ev) => {
    const dt = Math.round(((ev.clientX - x0) / st.pxs) * 10) / 10;
    const S = side === "l" ? clamp(S0 + dt, 0, E0 - MIN_LEN) : S0, E = side === "r" ? Math.max(S0 + MIN_LEN, E0 + dt) : E0;
    const k = (E - S) / Math.max(1e-6, E0 - S0);
    for (const x of mem) {
      const o = org.get(x.id);
      x.start = r3(S + (o.s - S0) * k);
      x.end = r3(Math.max(x.start + MIN_LEN, S + (o.e - S0) * k));
      if (x.kind === "video") x.speed = r3(o.sp / k);
    }
    renderTimeline();
    renderOverlays();
  };
  const up = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    commit(before);
    refresh();
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
}
function groupMap() {
  const m = new Map();
  for (const x of P().overlays) if (x.gid) { if (!m.has(x.gid)) m.set(x.gid, []); m.get(x.gid).push(x); }
  for (const l of m.values()) l.sort((a, b) => (a.gi ?? 0) - (b.gi ?? 0));
  return m;
}
function expandGroupSel(id) {
  const o = P().overlays.find((x) => x.id === id);
  if (!o?.gid || (st.msel.length > 1 && st.msel.includes(id))) return;
  const ids = P().overlays.filter((x) => x.gid === o.gid).map((x) => x.id);
  if (ids.length > 1) st.msel = ids;
}
function effOv(o, gm) {
  const list = o.gid ? gm.get(o.gid) : null, n = list?.length || 0;
  if (n < 2) return o;
  const k = list.indexOf(o), g = P().groups?.[o.gid] || {}, out = { ...o };
  const gS = Math.min(...list.map((x) => x.start)), gE = Math.max(...list.map((x) => x.end));
  for (const which of ["tin", "tout"]) {
    const tr = o[which], gs = g[which] || { order: "fwd", stagger: 0.7 };
    if (gs.order === "sync") continue;
    if (which === "tin") out.start = gS; else out.end = gE;
    if (!tr?.type) continue;
    const s = clamp(Number(gs.stagger ?? 0.7), 0, 0.95);
    let kk = gs.order === "rev" ? n - 1 - k : gs.order === "rand" ? randRank(n)[k] : k;
    if (which === "tout") kk = n - 1 - kk;
    const D = Number(tr.dur) || 0.5, off = (D * s * kk) / (n - 1);
    out[which] = { ...tr, dur: r3(Math.max(0.05, D * (1 - s))), ...(tr.more ? { more: tr.more.map((x) => ({ ...x, dur: r3(Math.max(0.05, (Number(x.dur) || 0.5) * (1 - s))) })) } : {}) };
    if (which === "tin") out.start = r3(gS + off); else out.end = r3(gE - off);
  }
  if (out.end - out.start < MIN_LEN) out.end = r3(out.start + MIN_LEN);
  return out;
}
const GROUP_ORDER_OPTS = [["fwd", "順番(前から)"], ["rev", "順番(後ろから)"], ["rand", "順番(ばらばら)"], ["sync", "個別"]];
function grpSec(s) {
  const g = P().groups?.[s.gid] || {};
  const row = (which, title) => {
    const x = g[which] || { order: "fwd", stagger: 0.7 }, ord = ["rev", "rand", "sync"].includes(x.order) ? x.order : "fwd";
    return `<label class="fl">${esc(T(title))}<select data-k="grp.${which}.order">${GROUP_ORDER_OPTS.map(([v, l]) => `<option value="${v}" ${ord === v ? "selected" : ""}>${esc(T(l))}</option>`).join("")}</select></label>`
      + (ord === "sync" ? "" : num(`grp.${which}.stagger`, "ずらす(%)", r3((x.stagger ?? 0.7) * 100), 0, 95, 5, `title="${esc(T("動きの長さのうち、順番にずらすのに使う割合。大きいほど 1 つずつ順に動きます"))}"`));
  };
  return sec("grp", T("グループの動き"), row("tin", "入るときの順番") + row("tout", "出るときの順番")
    + `<div class="note">${esc(T("順番のときは、グループ全体(最初の始まりから最後の終わりまで)を使い、入る・出る動きを中の順番で少しずつずらします(位置はそれぞれの場所のまま)。「個別」は、それぞれのタイムラインの始まり・終わりで動きます。タイムラインのバーの端を引くとそのレイヤーだけ、グループの外枠の端を引くと中全体の長さが変わります。入る・出る動きを変えると、グループの全部のレイヤーが同じ動きになります。"))}</div>`, st.secOpen.grp ?? true);
}
function toggleHideSel() {
  const list = selOvs();
  if (!list.length) return;
  const on = !list.every((x) => x.hidden);
  change(() => { for (const x of list) x.hidden = on || undefined; });
}
function lockedNotifyV() { ctx.notify(T("ロック中です(ロック解除すると、動かす・変える・消すができます)"), "error"); }
function findSel() {
  if (!st.sel) return null;
  if (st.sel.type === "au") return (P().audios || []).find((a) => a.id === st.sel.id);
  return st.sel.type === "clip" ? P().clips.find((c) => c.id === st.sel.id) : P().overlays.find((o) => o.id === st.sel.id);
}

async function probe(value) {
  const r = await api.fetchApi(`/cca_generator/videoedit/probe?value=${encodeURIComponent(value)}`, { cache: "no-store" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `${r.status}`);
  return j;
}
async function addClip(value, opt = {}) {
  if (typeof opt !== "object" || opt === null) opt = {};
  const info = await probe(value);
  if (info.video === false) throw new Error(T("音声だけのファイルは、音声の段に入れてください"));
  const first = !P().overlays.some((o) => o.kind === "video");
  const row = opt.row ?? 0;
  const o = { id: uid++, kind: "video", src: value, name: nameOf(value), row, in: 0, dur: info.duration, speed: 1, audio: false, volume: 1,
    fps: info.fps, vw: info.width, vh: info.height, hasAudio: !!info.audio, alpha: !!info.alpha, aspect: (info.width || 16) / (info.height || 9), keepAspect: true,
    x: 0.5, y: 0.5, rot: 0, opacity: 1, crop: null };
  change(() => {
    if (first && !P().overlays.length) { const k = Math.min(1, 1920 / Math.max(info.width || 1280, info.height || 720)); P().size = [Math.max(16, Math.round(((info.width || 1280) * k) / 2) * 2), Math.max(16, Math.round(((info.height || 720) * k) / 2) * 2)]; P().fps = r3(info.fps || 24); }
    [o.w, o.h] = fitWH(o.vw, o.vh, null);
    o.start = r3(Math.max(0, opt.start ?? rowEnd(row)));
    o.end = r3(o.start + info.duration);
    P().overlays.push(o);
    normRows();
    if (info.audio) P().audios.push(newAudio(value, nameOf(value), info.duration, { link: o.id }));
    st.sel = { type: "ov", id: o.id };
  });
  if (first) seek(o.start);
  return o;
}
function fitFirst(o = null) {
  const sel = findSel();
  o = o || (st.sel?.type === "ov" && sel?.kind === "video" ? sel : null)
    || P().overlays.filter((x) => x.kind === "video").sort((a, b) => a.start - b.start || rowOf(a) - rowOf(b))[0];
  if (!o) return;
  const cw = o.crop ? o.crop[2] : o.vw || 16, ch = o.crop ? o.crop[3] : o.vh || 9;
  setFrameSize(Math.max(16, Math.round(cw / 2) * 2), Math.max(16, Math.round(ch / 2) * 2));
  P().fps = r3(o.fps || 24);
  [o.w, o.h] = fitWH(o.vw, o.vh, o.crop);
  o.x = 0.5; o.y = 0.5;
}
function setFrameSize(W2, H2) {
  const [W, H] = P().size;
  P().size = [W2, H2];
  if (W === W2 && H === H2) return;
  for (const o of P().overlays) {
    if (!["image", "video"].includes(o.kind) || o.keepAspect === false) continue;
    const a = o.aspect || (o.kind === "video" ? (o.crop ? o.crop[2] / o.crop[3] : (o.vw || 16) / (o.vh || 9)) : 1);
    const k = (o.w * W) / W2;
    o.w = r3(k);
    o.h = r3(clamp((o.w * W2) / a / H2, 0.005, 8));
    for (const q of o.kf || []) if (q.w != null) { q.w = r3((q.w * W) / W2); q.h = r3(clamp((q.w * W2) / a / H2, 0.005, 8)); }
  }
}
function natSize(kind, value) {
  return new Promise((res) => {
    const el = document.createElement(kind === "image" ? "img" : "video");
    const done = () => res(kind === "image" ? [el.naturalWidth || 1, el.naturalHeight || 1] : [el.videoWidth || 16, el.videoHeight || 9]);
    if (kind === "image") { el.onload = done; el.onerror = () => res([1, 1]); }
    else { el.preload = "metadata"; el.onloadedmetadata = done; el.onerror = () => res([16, 9]); }
    el.src = viewUrl(value);
  });
}
function fitOvText(o) {
  const [W, H] = P().size, lim = 0.9, text = String(o.text ?? "");
  const cs = getComputedStyle(document.body);
  let size = o.size || 0.08;
  const lines = () => { measureCv.font = `700 ${size * H}px ${cs.fontFamily}`; return wrapLines(text, (x) => measureCv.measureText(x).width, W * lim); };
  let ls = lines();
  while (size > 0.012 && ls.length * size * H * 1.3 > H * lim) { size = Math.max(0.012, size * 0.9); ls = lines(); }
  o.size = Math.round(size * 1000) / 1000;
  if (ls.length > text.split("\n").length || measureCv.measureText(text.split("\n").reduce((a, b) => (b.length > a.length ? b : a), "")).width > W * lim) o.wrap = lim;
}
async function addOverlay(kind, value, opt = {}) {
  const D = total() || 3;
  const start = opt.start != null ? r3(Math.max(0, opt.start)) : rf3(Math.max(0, clamp(st.t, 0, Math.max(0, D - MIN_LEN))));
  const o = { id: uid++, kind, start, end: r3(Math.min(D, start + 3) > start + MIN_LEN ? Math.min(D, start + 3) : start + 3), opacity: 1 };
  if (kind === "text") Object.assign(o, { text: opt.text ?? T("テキスト"), size: 0.08, color: "#ffffff", stroke: "#000000", strokeWidth: 0.08, bg: "#000000", bgAlpha: 0, align: "left", x: 0.5, y: 0.85, w: 0.5, h: 0.1 });
  if (kind === "text" && opt.text) fitOvText(o);
  else if (kind === "shape") {
    const [W, H] = P().size;
    const h = opt.h ?? 0.3, w = opt.w ?? r3((h * H) / W);
    Object.assign(o, { name: T(opt.shape === "path" ? "パス" : "図形"), x: r3(opt.x ?? 0.5), y: r3(opt.y ?? 0.5), w, h, rot: 0,
      shape: opt.shape || "rect", fill: "#ffffff", fillA: 1, radius: 0.25, points: 5 });
    if (opt.pts) Object.assign(o, { pts: opt.pts, closed: opt.closed !== false, strokeW: opt.strokeW ?? 0.01, noFill: !!opt.noFill,
      fill: opt.fill || "#ffffff", fillA: opt.fillA ?? 1 });
  } else if (kind === "mosaic") {
    const [W, H] = P().size;
    const h = opt.h ?? 0.25, w = opt.w ?? r3((h * H) / W);
    if (opt.mask) o.mask = opt.mask;
    Object.assign(o, { name: T("モザイク"), x: r3(opt.x ?? 0.5), y: r3(opt.y ?? 0.5), w, h, rot: 0, mosaic: "pixel", block: 0.03, shape: "rect", color: "#000000" });
  } else {
    const [nw, nh] = await natSize(kind, value);
    const [W, H] = P().size;
    const w = kind === "image" ? 0.3 : 0.35;
    const h = clamp((w * W * nh) / nw / H, 0.02, 1);
    Object.assign(o, { src: value, name: nameOf(value), w, h, aspect: nw / nh,
      x: r3(clamp(opt.x ?? 0.5, w / 2, 1 - w / 2)), y: r3(clamp(opt.y ?? 0.5, h / 2, 1 - h / 2)) });
    if (kind === "video") {
      const info = await probe(value);
      Object.assign(o, { in: 0, dur: info.duration, audio: false, volume: 1, fps: info.fps, vw: info.width, vh: info.height, hasAudio: info.audio, alpha: !!info.alpha });
      o.end = r3(o.start + info.duration);
    }
  }
  o.row = opt.row ?? rowCount();
  change(() => {
    P().overlays.push(o);
    normRows();
    if (kind === "video" && o.hasAudio) P().audios.push(newAudio(value, o.name, o.dur, { link: o.id }));
    st.sel = { type: "ov", id: o.id };
  });
  renderOverlays();
  if (kind === "text") placeTextTopLeft(o);
  return o;
}
function placeTextTopLeft(o) {
  const [W, H] = P().size, mx = 0.03, my = r3((mx * W) / H);
  const el = st.ovEls.get(o.id), r = frameRect();
  const w = el?.offsetWidth ? el.offsetWidth / r.fw : o.w ?? 0.5, h = el?.offsetHeight ? el.offsetHeight / r.fh : o.h ?? 0.1;
  o.x = r3(mx + w / 2); o.y = r3(my + h / 2);
  renderOverlays();
  renderInspector();
}
function clipToOverlay(c, start) {
  const [W, H] = P().size;
  const nw = c.w || 16, nh = c.h || 9, w = 0.35;
  const la = (P().audios || []).find((a) => a.link === c.id);
  return { id: uid++, kind: "video", src: c.src, name: c.name, start: r3(Math.max(0, start)), end: r3(Math.max(0, start) + lenOf(c)), opacity: 1,
    in: c.in, dur: c.dur, audio: !!la && !la.mute && la.volume > 0, volume: la ? la.volume : 1, fps: c.fps, vw: c.w, vh: c.h, hasAudio: c.audio,
    speed: spd(c), alpha: !!c.alpha, key: c.key, rot: 0,
    x: 0.5, y: 0.5, w, h: clamp((w * W * nh) / nw / H, 0.02, 1), aspect: nw / nh };
}
function overlayToClip(o) {
  const dur = o.dur || (o.end - o.start);
  const a = clamp(o.in || 0, 0, Math.max(0, dur - MIN_LEN));
  return { id: uid++, src: o.src, name: o.name, dur, fps: o.fps || P().fps, w: o.vw || 16, h: o.vh || 9, audio: o.hasAudio ?? true,
    in: r3(a), out: r3(clamp(a + (o.end - o.start) * spd(o), a + MIN_LEN, dur)), crop: null, volume: o.volume ?? 1, speed: spd(o), alpha: !!o.alpha, key: o.key };
}
function splitSel() {
  let s = findSel(), type = st.sel?.type;
  if (!s) {
    const at = clipAt(st.t);
    if (!at) return;
    s = at.c; type = "clip";
  }
  if (type === "au" && s.link != null) {
    const id = s.link;
    s = P().clips.find((c) => c.id === id); type = "clip";
    if (!s) { s = P().overlays.find((o) => o.id === id); type = "ov"; }
    if (!s) return;
  }
  if (s.locked) { lockedNotifyV(); return; }
  const s0 = type === "clip" ? starts()[P().clips.indexOf(s)] : type === "au" ? s.start : s.start;
  const len = type === "clip" ? lenOf(s) : type === "au" ? audioLen(s) : s.end - s.start;
  if (len < MIN_LEN * 2) { ctx.notify("短すぎて分けられません", "error"); return; }
  let t = st.t, mid = false;
  if (!(t >= s0 + MIN_LEN && t <= s0 + len - MIN_LEN)) { t = s0 + len / 2; mid = true; }
  t = r3(t);
  change(() => {
    if (type === "clip") {
      const local = r3(s.in + (t - s0) * spd(s));
      const b2 = { ...s, id: uid++, in: local, kf: shiftKf(s.kf, t - s0), loop: shiftLoop(s.loop, t - s0), tin: null };
      s.out = local;
      s.tout = null;
      P().clips.splice(P().clips.indexOf(s) + 1, 0, b2);
      for (const a of P().audios.filter((x) => x.link === s.id)) P().audios.push({ ...a, id: uid++, link: b2.id, ...splitSound(a, t - s0) });
      st.sel = { type: "clip", id: b2.id };
    } else if (type === "au") {
      const local = r3(s.in + (t - s.start) * spd(s));
      const b2 = { ...s, id: uid++, start: t, in: local, ...splitSound(s, t - s.start) };
      s.out = local;
      P().audios.splice(P().audios.indexOf(s) + 1, 0, b2);
      st.sel = { type: "au", id: b2.id };
    } else {
      const b2 = { ...s, id: uid++, start: t, kf: shiftKf(s.kf, t - s.start), loop: shiftLoop(s.loop, t - s.start), tin: null };
      s.tout = null;
      if (s.kind === "video") b2.in = r3((s.in || 0) + (t - s.start) * spd(s));
      s.end = t;
      P().overlays.splice(P().overlays.indexOf(s) + 1, 0, b2);
      for (const a of P().audios.filter((x) => x.link === s.id)) P().audios.push({ ...a, id: uid++, link: b2.id, ...splitSound(a, t - s0) });
      st.sel = { type: "ov", id: b2.id };
    }
  });
  st.cur = -1;
  seek(t);
  if (mid) ctx.notify("再生位置が選んだものの外だったので、真ん中で分けました", "info");
}
// 音を dt 秒の所で分ける。a は前半になり、返り値を後半に入れる(分けた所にフェードや音量の段差を作らない)
function splitSound(a, dt) {
  const out = { fadeIn: 0, fadeOut: a.fadeOut || 0 };
  a.fadeOut = 0;
  if (a.vkf?.length) {
    const v = r3(volAt(a, dt));
    out.vkf = [{ t: 0, v }, ...a.vkf.filter((q) => q.t > dt).map((q) => ({ ...q, t: r3(q.t - dt) }))];
    a.vkf = [...a.vkf.filter((q) => q.t < dt), { t: r3(dt), v }];
  }
  return out;
}
const shiftLoop = (lp, dt) => (!lp ? lp : { ...lp, ...(lp.io ? { io: lp.io.map((q) => [r3(q[0] - dt), q[1] == null ? null : r3(q[1] - dt)]) } : {}), ...(lp.more ? { more: lp.more.map((x) => shiftLoop(x, dt)) } : {}) });
function shiftKf(kf, dt) { return kf?.length ? kf.map((k) => ({ ...k, t: r3(k.t - dt) })) : kf; }
// 0 秒から始まる動画の先頭を縮めたり、分割した前半を消したりしたとき、空いた時間を詰める(詰めないと、前に黒い時間が残って、長さが元のままになる)
const headAt = () => Math.min(...P().overlays.map((o) => o.start), ...(P().audios || []).filter((a) => a.src).map((a) => audioView(a).start));
function packHead(h0) {
  if (P().clips.length || !(h0 < 0.001)) return;
  const d = headAt();
  if (!Number.isFinite(d) || d < 0.001 || !P().overlays.some((o) => o.kind === "video" && Math.abs(o.start - d) < 0.001)) return;
  for (const o of P().overlays) { o.start = r3(o.start - d); o.end = r3(o.end - d); }
  for (const a of P().audios || []) if (a.link == null) a.start = r3((a.start || 0) - d);
  st.t = Math.max(0, st.t - d);
}
function deleteSel() {
  if (selItems().some((x) => x.locked)) { lockedNotifyV(); return; }
  if (st.msel.length > 1) {
    const ids = new Set(selOvIds());
    change(() => {
      const h0 = headAt(), vid = [...selItems()].some((x) => x.kind === "video");
      P().overlays = P().overlays.filter((o) => !ids.has(o.id));
      P().audios = P().audios.filter((a) => !ids.has(a.link));
      normRows();
      if (vid) packHead(h0);
      st.sel = null; st.msel = [];
    });
    st.cur = -1;
    seek(clamp(st.t, 0, total()));
    return;
  }
  if (!st.sel) return;
  change(() => {
      const h0 = headAt(), vid = [...selItems()].some((x) => x.kind === "video");
    if (st.sel.type === "clip") {
      P().clips = P().clips.filter((c) => c.id !== st.sel.id);
      P().audios = P().audios.filter((a) => a.link !== st.sel.id);
    } else if (st.sel.type === "au") P().audios = P().audios.filter((a) => a.id !== st.sel.id);
    else {
      P().overlays = P().overlays.filter((o) => o.id !== st.sel.id);
      P().audios = P().audios.filter((a) => a.link !== st.sel.id);
      normRows();
      if (vid) packHead(h0);
    }
    st.sel = null;
  });
  st.cur = -1;
  seek(clamp(st.t, 0, total()));
}

function duplicateSel() {
  const s = findSel(), type = st.sel?.type;
  if (!s) { ctx.notify("複製するものを選んでください", "error"); return; }
  let seekTo = null;
  change(() => {
    if (type === "clip") {
      const c2 = JSON.parse(JSON.stringify({ ...s, id: uid++, locked: undefined }));
      const i = P().clips.indexOf(s);
      P().clips.splice(i + 1, 0, c2);
      for (const a of P().audios.filter((x) => x.link === s.id)) P().audios.push({ ...a, id: uid++, link: c2.id });
      st.sel = { type: "clip", id: c2.id };
      seekTo = starts()[i + 1];
    } else if (type === "au") {
      const v = audioView(s), len = audioLen(s);
      const a2 = { ...s, id: uid++, locked: undefined, link: null, start: r3(v.start + len), in: v.in, out: v.out, speed: v.speed };
      P().audios.splice(P().audios.indexOf(s) + 1, 0, a2);
      st.sel = { type: "au", id: a2.id };
      seekTo = a2.start;
    } else {
      const len = s.end - s.start;
      const o2 = JSON.parse(JSON.stringify({ ...s, id: uid++, locked: undefined, start: r3(s.end), end: r3(s.end + len) }));
      P().overlays.splice(P().overlays.indexOf(s) + 1, 0, o2);
      for (const a of P().audios.filter((x) => x.link === s.id)) P().audios.push({ ...a, id: uid++, link: o2.id });
      st.sel = { type: "ov", id: o2.id };
      seekTo = o2.start;
    }
  });
  st.cur = -1;
  if (seekTo != null) seek(seekTo);
  ctx.notify("複製しました", "info");
}
const deep = (x) => JSON.parse(JSON.stringify(x));
function copySel(cut = false) {
  if (st.msel.length > 1) {
    const list = selOvs();
    const t0 = Math.min(...list.map((o) => o.start));
    clipboard.set({ type: "ovs", t0, items: list.map((o) => ({ ov: o, audios: P().audios.filter((a) => a.link === o.id) })) });
    if (cut) deleteSel();
    ctx.notify(cut ? "切り取りました(Ctrl+V で貼り付け)" : "コピーしました(Ctrl+V で一段上に貼り付け)", "info");
    return true;
  }
  const s = findSel(), type = st.sel?.type;
  if (!s) return false;
  if (type === "clip") clipboard.set({ type, clip: s, audios: P().audios.filter((a) => a.link === s.id) });
  else if (type === "au") { const v = audioView(s); clipboard.set({ type, audio: { ...s, link: null, start: v.start, in: v.in, out: v.out, speed: v.speed } }); }
  else clipboard.set(s.kind === "text" ? { type: "ov", ov: s, text: pickText(s) } : { type: "ov", ov: s, audios: P().audios.filter((a) => a.link === s.id) });
  if (cut) deleteSel();
  ctx.notify(cut ? "切り取りました(Ctrl+V で貼り付け)" : type === "ov" ? "コピーしました(Ctrl+V で一段上に貼り付け)" : "コピーしました(Ctrl+V で再生位置に貼り付け)", "info");
  return true;
}
let clipMarkV = "", pasteTimer = 0;
function markClip() {
  clipMarkV = `cca-vedit:${Date.now().toString(36)}`;
  let ok = false;
  try { ok = document.execCommand("copy"); } catch { ok = false; }
  if (!ok) clipMarkV = `!${clipMarkV}`;
}
function pasteClip() {
  const c = clipboard.get();
  if (!c) return false;
  if (c.type === "ovs") {
    const made = [];
    change(() => {
      const rs = (c.items || []).map((it) => rowOf(it.ov));
      const lo = Math.min(...rs), hi = Math.max(...rs), gap = hi - lo + 1;
      for (const x of P().overlays) if (rowOf(x) > hi) x.row = rowOf(x) + gap;
      const gmap = new Map();
      for (const it of c.items || []) {
        const o = { ...deep(it.ov), id: uid++ };
        if (o.gid) { if (!gmap.has(o.gid)) { const ng = `g${Date.now().toString(36)}${gmap.size}`; gmap.set(o.gid, ng); (P().groups ||= {})[ng] = deep(P().groups?.[o.gid] || { tin: { order: "fwd", stagger: 0.7 }, tout: { order: "fwd", stagger: 0.7 } }); } o.gid = gmap.get(o.gid); }
        o.row = rowOf(it.ov) + gap;
        P().overlays.push(o);
        for (const a of it.audios || []) P().audios.push({ ...deep(a), id: uid++, link: o.id });
        made.push(o.id);
      }
      normRows();
      st.sel = made.length ? { type: "ov", id: made.at(-1) } : null;
      st.msel = made.length > 1 ? made : [];
    });
    st.cur = -1;
    { const ms = P().overlays.filter((x) => made.includes(x.id)); const hit = ms.some((x) => st.t >= x.start && st.t < x.end); seek(hit || !ms.length ? st.t : Math.min(...ms.map((x) => x.start))); }
    ctx.notify("一段上に貼り付けました", "info");
    return true;
  }
  let seekTo = null;
  change(() => {
    if (c.type === "clip") {
      const cl = { ...deep(c.clip), id: uid++ };
      const at = P().clips.length ? clipAt(st.t) : null;
      const i = at ? at.i + 1 : P().clips.length;
      P().clips.splice(i, 0, cl);
      for (const a of c.audios || []) P().audios.push({ ...a, id: uid++, link: cl.id });
      if (P().clips.length === 1) fitFirst();
      st.sel = { type: "clip", id: cl.id };
      seekTo = starts()[i];
    } else if (c.type === "au") {
      const a = { ...c.audio, id: uid++, link: null, start: rf3(st.t) };
      P().audios.push(a);
      st.sel = { type: "au", id: a.id };
    } else {
      const o = c.ov ? { ...deep(c.ov), id: uid++ } : { id: uid++, kind: "text", ...c.text, start: 0, end: 3 };
      delete o.gid; delete o.gi;
      const len = Math.max(MIN_LEN, (o.end ?? 3) - (o.start ?? 0));
      if (c.ov && Number.isInteger(c.ov.row)) {
        const r0 = c.ov.row;
        for (const x of P().overlays) if (rowOf(x) > r0) x.row = rowOf(x) + 1;
        o.row = r0 + 1;
        o.start = r3(c.ov.start ?? 0);
      } else {
        o.start = rf3(st.t);
        o.row = rowCount();
      }
      o.end = r3(o.start + len);
      if (o.kind === "text") Object.assign(o, { x: o.x ?? 0.5, y: o.y ?? 0.5, w: o.w ?? 0.5, h: o.h ?? 0.1 });
      P().overlays.push(o);
      for (const a of c.audios || []) P().audios.push({ ...deep(a), id: uid++, link: o.id });
      normRows();
      st.sel = { type: "ov", id: o.id };
      if (!(st.t >= o.start && st.t < o.end)) seekTo = o.start;
    }
  });
  st.cur = -1;
  seek(seekTo ?? st.t);
  ctx.notify("貼り付けました", "info");
  return true;
}
async function addAudioItem(value, start = null) {
  const info = await probe(value);
  if (!info.audio) throw new Error(T("このファイルには音がありません"));
  const a = newAudio(value, nameOf(value), info.duration, { start: r3(Math.max(0, start ?? st.t)) });
  change(() => { P().audios.push(a); st.sel = { type: "au", id: a.id }; });
  return a;
}

function frameRect() {
  const sr = $('[data-c="stage"]').getBoundingClientRect();
  const [W, H] = P().size;
  const z = st.vz.z;
  const pad = Math.max(ui.classList.contains("mob") ? 44 : 16, st.cropMode ? 60 : 0) + frameHlPad(st.fhl) * 2; // 切り取るときは、枠の角が画面の端に付かないように、まわりを空ける
  const k = Math.min((sr.width - pad) / W, (sr.height - pad) / H) * z;
  const fw = Math.max(1, W * k), fh = Math.max(1, H * k);
  return { fw, fh, k, left: (sr.width - fw) / 2 + st.vz.px, top: (sr.height - fh) / 2 + st.vz.py };
}
function setZoom(z, cx = null, cy = null) {
  const sr = $('[data-c="stage"]').getBoundingClientRect();
  const r0 = frameRect();
  z = clamp(z, 0.25, 8);
  const ax = cx == null ? sr.width / 2 : cx - sr.left, ay = cy == null ? sr.height / 2 : cy - sr.top;
  const u = (ax - r0.left) / r0.fw, v = (ay - r0.top) / r0.fh;
  st.vz.z = z;
  $('[data-c="stage"]').classList.toggle("zoomed", z > 1.001);
  const r1 = frameRect();
  st.vz.px += ax - (r1.left + u * r1.fw);
  st.vz.py += ay - (r1.top + v * r1.fh);
  if (Math.abs(z - 1) < 1e-3) { st.vz.px = 0; st.vz.py = 0; st.vz.z = 1; }
  $('[data-c="zoomp"]').textContent = `${Math.round(st.vz.z * 100)}%`;
  placeMain();
  renderOverlays();
}
function layoutFrame() {
  const f = $('[data-c="frame"]');
  const r = frameRect();
  for (const el of [f, $('[data-c="selfr"]')]) Object.assign(el.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.fw}px`, height: `${r.fh}px` });
  return r;
}
function placeMain(at = P().clips.length ? clipAt(st.t) : null) {
  const r = layoutFrame();
  const frame = $('[data-c="frame"]');
  frame.dataset.bg = P().bg || "black";
  { const v = viewBg(), tr = (P().bg || "black") === "transparent";
    frame.style.background = !tr ? (P().overlays.length ? (P().bg === "white" ? "#fff" : "#000") : "") : v.mode === "checker" ? `repeating-conic-gradient(${ovc("checker", "#eeeeee")} 0 25%,${ovc("checker2", "#bbbbbb")} 0 50%) 0 0/16px 16px` : v.mode === "white" ? "#fff" : v.mode === "black" ? "#000" : v.color; }
  const win = $('[data-c="win"]'), v = vmain();
  const co = st.cropMode && st.sel?.type === "ov" ? findSel() : null;
  if (co?.kind === "video") { cropModeObj(co, r, win, v); return; }
  if (!at || st.t > total() + 1e-6) { win.style.display = "none"; $('[data-c="wbox"]').style.display = "none"; dropCrop(); return; }
  win.style.display = "";
  const c = at.c;
  const kc = $('[data-c="keycv"]');
  if (st.cropMode) {
    const s0 = Math.min(r.fw / c.w, r.fh / c.h);
    Object.assign(win.style, { left: `${(r.fw - c.w * s0) / 2}px`, top: `${(r.fh - c.h * s0) / 2}px`, width: `${c.w * s0}px`, height: `${c.h * s0}px`, transform: "", opacity: 1, clipPath: "", filter: "" });
    Object.assign(v.style, { width: `${c.w * s0}px`, height: `${c.h * s0}px`, left: "0px", top: "0px", opacity: 1 });
    kc.style.display = "none";
    $('[data-c="wbox"]').style.display = "none";
    featherMask(v, 0); $('[data-c="ebc"]').style.display = "none"; win.style.filter = "";
    renderCrop(c, s0, win);
    return;
  }
  dropCrop();
  const cr = c.crop || [0, 0, c.w, c.h];
  const tl = st.t - at.s, L = lenOf(c);
  const { stt, dip, trs } = lookAt(c, "clip", tl, L);
  let s = Math.min(r.fw / cr[2], r.fh / cr[3]) * stt.s;
  const w0 = cr[2] * s, h0 = cr[3] * s;
  let [cx, cy] = slidePos(stt, stt.x * r.fw, stt.y * r.fh, w0, h0, r.fw, r.fh);
  let w, h;
  [cx, cy, w, h] = applyMotion(stt, cx, cy, w0, h0, r.fw, r.fh);
  [cx, cy, w, h] = applyLoop(stt, c, tl, cx, cy, w, h);
  s *= w / Math.max(1e-6, w0);
  const tf = Math.abs(stt.rot) > 0.01 ? `rotate(${stt.rot}deg)` : "";
  Object.assign(win.style, {
    left: `${cx - w / 2}px`, top: `${cy - h / 2}px`, width: `${w}px`, height: `${h}px`,
    transform: tf, opacity: clamp(stt.opacity, 0, 1),
    clipPath: clipCss(trs, "clip", w, h, win), filter: fxFilter(stt, dip, r.fh),
  });
  Object.assign(v.style, { width: `${c.w * s}px`, height: `${c.h * s}px`, left: `${-cr[0] * s}px`, top: `${-cr[1] * s}px` });
  const eg = edgeOf(c), ebc = $('[data-c="ebc"]');
  const ef = eg ? clamp(Number(eg.size ?? 0.15), 0, 0.5) * Math.min(w, h) : 0;
  featherMask(v, ef, w, h, cr[0] * s, cr[1] * s);
  featherMask($('[data-c="keycv"]'), ef, w, h);
  if (eg?.mode === "blur") { drawEdgeBlur(ebc, c.key?.mode === "chroma" ? $('[data-c="keycv"]') : v, c.key?.mode === "chroma" ? [0, 0, $('[data-c="keycv"]').width, $('[data-c="keycv"]').height] : cr, w, h, edgeBlurPx(eg, w, h)); ebc.style.display = "block"; }
  else ebc.style.display = "none";
  const csel = st.sel?.type === "clip" && st.sel.id === c.id;
  win.classList.toggle("sel", csel);
  const wb = $('[data-c="wbox"]');
  if (csel) {
    if (!wb.firstChild) wb.innerHTML = bboxHtml("");
    Object.assign(wb.style, { display: "block", left: win.style.left, top: win.style.top, width: win.style.width, height: win.style.height, transform: tf });
    rotInside(wb, cy + h / 2);
  } else wb.style.display = "none";
  const cadj = adjAt(c, tl);
  const casel = c.adjOff ? null : c.asel;
  const chroma = c.key?.mode === "chroma", adj = adjActive(cadj, casel), viaK = chroma || adj;
  v.style.opacity = viaK ? 0 : 1;
  kc.style.display = viaK ? "" : "none";
  if (chroma) drawKeyed(kc, v, cr, c.key, w, h, casel); else if (adj) drawPlain(kc, v, cr, w, h);
  if (adj) adjustCanvas(kc, cadj, casel);
  $('[data-c="aibadge"]').hidden = !(c.key?.mode === "ai" || P().overlays.some((o) => o.key?.mode === "ai" && st.t >= o.start && st.t < o.end));
}
function cropModeObj(o, r, win, v) {
  const url = viewUrl(o.src);
  if (v.dataset.src !== url) { v.dataset.src = url; v.src = url; }
  const want = (o.in || 0) + clamp(st.t - o.start, 0, o.end - o.start) * spd(o);
  if (v.readyState >= 1 && Math.abs(v.currentTime - want) > 0.05) v.currentTime = want;
  if (!v.paused) v.pause();
  const W0 = o.vw || 16, H0 = o.vh || 9, s0 = Math.min(r.fw / W0, r.fh / H0);
  win.style.display = "";
  Object.assign(win.style, { left: `${(r.fw - W0 * s0) / 2}px`, top: `${(r.fh - H0 * s0) / 2}px`, width: `${W0 * s0}px`, height: `${H0 * s0}px`, transform: "", opacity: 1, clipPath: "", filter: "" });
  Object.assign(v.style, { width: `${W0 * s0}px`, height: `${H0 * s0}px`, left: "0px", top: "0px", opacity: 1 });
  $('[data-c="keycv"]').style.display = "none";
  $('[data-c="wbox"]').style.display = "none";
  featherMask(v, 0); $('[data-c="ebc"]').style.display = "none";
  renderCrop({ ...o, w: W0, h: H0 }, s0, win);
}
function fxFilter(stt, dip, fh) {
  const b = (stt.blur || 0) * fh;
  return [b > 0.05 ? `blur(${b.toFixed(2)}px)` : "", dipFilter(dip)].filter(Boolean).join(" ");
}
function edgeOf(it) { const e = it?.edge; return e && (e.mode === "feather" || e.mode === "blur") && Number(e.size ?? 0.15) > 0 ? e : null; }
const edgeBlurPx = (e, w, h) => Math.max(0.5, clamp(Number(e.amt ?? 1), 0, 3) * 0.025 * Math.min(w, h));
function featherMask(el, f, mw, mh, px = 0, py = 0) {
  if (!f) {
    for (const k of ["maskImage", "webkitMaskImage", "maskComposite", "webkitMaskComposite", "maskSize", "webkitMaskSize", "maskPosition", "webkitMaskPosition", "maskRepeat", "webkitMaskRepeat"]) el.style[k] = "";
    return;
  }
  const g = (d) => `linear-gradient(${d}, transparent 0, #000 ${f}px, #000 calc(100% - ${f}px), transparent 100%)`;
  const img = `${g("to right")}, ${g("to bottom")}`;
  Object.assign(el.style, { maskImage: img, webkitMaskImage: img, maskComposite: "intersect", webkitMaskComposite: "source-in",
    maskSize: `${mw}px ${mh}px`, webkitMaskSize: `${mw}px ${mh}px`, maskPosition: `${px}px ${py}px`, webkitMaskPosition: `${px}px ${py}px`,
    maskRepeat: "no-repeat", webkitMaskRepeat: "no-repeat" });
}
const maskUrls = new Map();
function shapeMaskCss(els, mk, w, h) {
  const W = Math.max(1, Math.round(w)), H = Math.max(1, Math.round(h)), key = JSON.stringify([mk, W, H]);
  let url = maskUrls.get(key);
  if (!url) {
    const cv = document.createElement("canvas");
    cv.width = W; cv.height = H;
    const g = cv.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, W, H);
    applyShapeMask(cv, mk, 0);
    url = `url(${cv.toDataURL()})`;
    maskUrls.set(key, url);
    if (maskUrls.size > 12) maskUrls.delete(maskUrls.keys().next().value);
  }
  for (const x of els) Object.assign(x.style, { maskImage: url, webkitMaskImage: url, maskSize: "100% 100%", webkitMaskSize: "100% 100%", maskRepeat: "no-repeat", webkitMaskRepeat: "no-repeat" });
}
const rotOf = (tf) => Number((/rotate\((-?[\d.]+)deg\)/.exec(tf || "") || [])[1] || 0) * Math.PI / 180;
function drawScene(g, upto) {
  const win = $('[data-c="win"]');
  if (P().clips.length && win.style.display !== "none") {
    const at = clipAt(st.t), v = vmain(), kc = $('[data-c="keycv"]');
    if (at) {
      const c = at.c, cr = c.crop || [0, 0, c.w, c.h];
      const L = parseFloat(win.style.left) || 0, T0 = parseFloat(win.style.top) || 0, w = parseFloat(win.style.width) || 0, h = parseFloat(win.style.height) || 0;
      g.save();
      g.globalAlpha = Number(win.style.opacity || 1);
      g.translate(L + w / 2, T0 + h / 2);
      g.rotate(rotOf(win.style.transform));
      try { if (kc.style.display !== "none") g.drawImage(kc, -w / 2, -h / 2, w, h); else g.drawImage(v, cr[0], cr[1], cr[2], cr[3], -w / 2, -h / 2, w, h); } catch { }
      g.restore();
    }
  }
  const ovl = $('[data-c="ovl"]');
  for (let i = 0; i < upto && i < ovl.children.length; i++) {
    const el = ovl.children[i];
    if (el.style.display === "none" || el.classList.contains("chide") || !["image", "video"].includes(el.dataset.kind)) continue;
    const kc = el.querySelector(".kc"), m = el.querySelector("img, video");
    const src = kc && kc.style.display !== "none" ? kc : m;
    const L = parseFloat(el.style.left) || 0, T0 = parseFloat(el.style.top) || 0, w = parseFloat(el.style.width) || 0, h = parseFloat(el.style.height) || 0;
    g.save();
    g.globalAlpha = Number(el.style.opacity || 1);
    g.translate(L + w / 2, T0 + h / 2);
    g.rotate(rotOf(el.style.transform));
    const cr = src === m && el.dataset.kind === "video" ? P().overlays.find((o) => String(o.id) === el.dataset.id)?.crop : null;
    try { if (cr) g.drawImage(src, cr[0], cr[1], cr[2], cr[3], -w / 2, -h / 2, w, h); else g.drawImage(src, -w / 2, -h / 2, w, h); } catch { }
    g.restore();
  }
}
const mosaicFull = document.createElement("canvas");
const mosaicSmall = document.createElement("canvas");
function drawMosaicPreview(cv, cx, cy, w, h, rotDeg, blk, upto) {
  const W = Math.max(2, Math.round(w)), H = Math.max(2, Math.round(h));
  const sw = Math.max(1, Math.ceil(W / blk)), sh = Math.max(1, Math.ceil(H / blk));
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  const o = cv.getContext("2d");
  o.clearRect(0, 0, W, H);
  const FW = Math.ceil(sw * blk), FH = Math.ceil(sh * blk);
  if (mosaicFull.width !== FW || mosaicFull.height !== FH) { mosaicFull.width = FW; mosaicFull.height = FH; }
  const g = mosaicFull.getContext("2d", { willReadFrequently: true });
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, FW, FH);
  g.translate(W / 2, H / 2);
  g.rotate((-rotDeg * Math.PI) / 180);
  g.translate(-cx, -cy);
  drawScene(g, upto);
  let d = null;
  try { d = g.getImageData(0, 0, FW, FH).data; } catch { }
  if (d) {
    for (let j = 0; j < sh; j++) {
      const y0 = Math.round(j * blk), y1 = Math.min(FH, Math.round((j + 1) * blk));
      for (let i = 0; i < sw; i++) {
        const x0 = Math.round(i * blk), x1 = Math.min(FW, Math.round((i + 1) * blk));
        let r = 0, gg = 0, bb = 0, a = 0, n = 0;
        for (let y = y0; y < y1; y++) {
          for (let x = x0, k = (y * FW + x0) * 4; x < x1; x++, k += 4) { const al = d[k + 3]; r += d[k] * al; gg += d[k + 1] * al; bb += d[k + 2] * al; a += al; n++; }
        }
        if (!a) continue;
        o.fillStyle = `rgba(${Math.round(r / a)},${Math.round(gg / a)},${Math.round(bb / a)},${(a / n / 255).toFixed(3)})`;
        o.fillRect(x0, y0, x1 - x0, y1 - y0);
      }
    }
    return;
  }
  if (mosaicSmall.width !== sw || mosaicSmall.height !== sh) { mosaicSmall.width = sw; mosaicSmall.height = sh; }
  const sg = mosaicSmall.getContext("2d");
  sg.clearRect(0, 0, sw, sh);
  sg.imageSmoothingEnabled = true;
  sg.imageSmoothingQuality = "high";
  sg.drawImage(mosaicFull, 0, 0, FW, FH, 0, 0, sw, sh);
  o.imageSmoothingEnabled = false;
  o.drawImage(mosaicSmall, 0, 0, sw, sh, 0, 0, sw * blk, sh * blk);
}
function drawEdgeBlur(cv, src, sr, w, h, r) {
  const W = Math.max(2, Math.round(w)), H = Math.max(2, Math.round(h));
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  const g = cv.getContext("2d");
  g.clearRect(0, 0, W, H);
  g.filter = `blur(${r}px)`;
  try { g.drawImage(src, sr[0], sr[1], sr[2], sr[3], -2 * r, -2 * r, W + 4 * r, H + 4 * r); } catch { }
  g.filter = "none";
}
function dipFilter(dip) {
  if (!dip || dip.amt <= 0.001) return "";
  // 書き出しと同じ「元の色 × (1 - 量) + 色 × 量」になる組み合わせ
  const p = Math.max(1e-4, 1 - dip.amt * dip.tone), u = clamp((1 - dip.amt) / p, 0, 1);
  return `brightness(${u.toFixed(4)})${p < 0.9999 ? ` invert(1) brightness(${p.toFixed(4)}) invert(1)` : ""}`;
}
function drawPlain(cv, src, cr, w, h) {
  const kw = Math.max(2, Math.min(640, Math.round(w))), kh = Math.max(2, Math.round(kw * h / Math.max(1, w)));
  if (cv.width !== kw || cv.height !== kh) { cv.width = kw; cv.height = kh; }
  const g = cv.getContext("2d");
  g.clearRect(0, 0, kw, kh);
  try { g.drawImage(src, cr[0], cr[1], cr[2], cr[3], 0, 0, kw, kh); } catch { }
}
function drawKeyed(cv, src, cr, key, w, h, sel = null) {
  const kw = Math.max(2, Math.min(640, Math.round(w))), kh = Math.max(2, Math.round(kw * h / Math.max(1, w)));
  if (cv.width !== kw || cv.height !== kh) { cv.width = kw; cv.height = kh; }
  const g = cv.getContext("2d", { willReadFrequently: true });
  try { g.drawImage(src, cr[0], cr[1], cr[2], cr[3], 0, 0, kw, kh); } catch { return; }
  let im;
  try { im = g.getImageData(0, 0, kw, kh); } catch { return; }
  const area = key.area && selOn(sel);
  let orig = null;
  if (area) { orig = document.createElement("canvas"); orig.width = kw; orig.height = kh; orig.getContext("2d").drawImage(cv, 0, 0); }
  keyPixels(im.data, key);
  g.putImageData(im, 0, 0);
  if (orig) keepOutsideSel(cv, orig, sel);
}
function keyPixels(d, key) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(key.color || "#00ff00") || [0, "00", "ff", "00"];
  const kr = parseInt(m[1], 16), kg = parseInt(m[2], 16), kb = parseInt(m[3], 16);
  const tol = Number(key.tol ?? 0.3), soft = Math.max(0.001, Number(key.soft ?? 0.1));
  const kc = [kr, kg, kb], ch = kc.indexOf(Math.max(kr, kg, kb)), others = [0, 1, 2].filter((i) => i !== ch), desp = key.despill !== false && kc[ch] >= 128;
  for (let i = 0; i < d.length; i += 4) {
    const dist = Math.sqrt((d[i] - kr) ** 2 + (d[i + 1] - kg) ** 2 + (d[i + 2] - kb) ** 2) / 441.7;
    const a = clamp((dist - tol) / soft, 0, 1);
    if (desp && a < 0.999) { const lim = Math.max(d[i + others[0]], d[i + others[1]]); if (d[i + ch] > lim) d[i + ch] = lim; }
    d[i + 3] = Math.round(d[i + 3] * a);
  }
}
const dropCrop = () => { for (const q of ["cropbox", "cropdim"]) $(`[data-c="${q}"]`)?.remove(); };
function renderCrop(c, s, win) {
  let box = $('[data-c="cropbox"]');
  if (!st.cropMode || !st.sel || st.sel.id !== c.id) { dropCrop(); return; }
  if (!box) {
    const dim = document.createElement("div");
    dim.className = "cropdim"; dim.dataset.c = "cropdim"; dim.innerHTML = "<i></i><i></i><i></i><i></i>";
    box = document.createElement("div");
    box.className = "crop";
    box.dataset.c = "cropbox";
    box.innerHTML = `${bboxHtml("all")}<b class="cdim"></b>`;
    $('[data-c="frame"]').append(dim, box);
    box.addEventListener("pointerdown", (e) => startCropDrag(e, e.target.dataset.h || "move"));
  }
  const cr = c.crop || [0, 0, c.w, c.h];
  const wl = parseFloat(win.style.left), wt = parseFloat(win.style.top), px = (l, t, w, h) => ({ left: `${wl + l * s}px`, top: `${wt + t * s}px`, width: `${Math.max(0, w) * s}px`, height: `${Math.max(0, h) * s}px` });
  Object.assign(box.style, px(...cr));
  // 残さない所を暗くする(上・下・左・右)
  [[0, 0, c.w, cr[1]], [0, cr[1] + cr[3], c.w, c.h - cr[1] - cr[3]], [0, cr[1], cr[0], cr[3]], [cr[0] + cr[2], cr[1], c.w - cr[0] - cr[2], cr[3]]].forEach((q, i) => Object.assign($('[data-c="cropdim"]').children[i].style, px(...q)));
  box._s = s;
  box.querySelector(".cdim").textContent = `${Math.round(cr[2])} × ${Math.round(cr[3])}`;
}
function startCropDrag(e, mode) {
  e.stopPropagation();
  e.preventDefault();
  const c = findSel(), box = $('[data-c="cropbox"]');
  if (!c || !box || e.button > 0 || box._drag) return;
  const s = box._s, id = e.pointerId, isOv = st.sel?.type === "ov", win = $('[data-c="win"]');
  const IW = isOv ? c.vw || 16 : c.w, IH = isOv ? c.vh || 9 : c.h;
  const start = { x: e.clientX, y: e.clientY, cr: [...(c.crop || [0, 0, IW, IH])], before: snapshot() };
  let at = null, raf = 0;
  box._drag = true;
  try { box.setPointerCapture(id); } catch { }
  // 動かしている間は、枠と数字だけを 1 コマに 1 回書き換える(動画や設定の欄は触らない)
  const put = () => {
    raf = 0;
    const dx = (at.x - start.x) / s, dy = (at.y - start.y) / s;
    let [x, y, w, h] = start.cr;
    if (mode === "move") { x = clamp(x + dx, 0, IW - w); y = clamp(y + dy, 0, IH - h); }
    else {
      if (mode.includes("w")) { const nx = clamp(x + dx, 0, x + w - 16); w += x - nx; x = nx; }
      if (mode.includes("e")) w = clamp(w + dx, 16, IW - x);
      if (mode.includes("n")) { const ny = clamp(y + dy, 0, y + h - 16); h += y - ny; y = ny; }
      if (mode.includes("s")) h = clamp(h + dy, 16, IH - y);
    }
    const X = Math.round(x), Y = Math.round(y);
    c.crop = [X, Y, Math.round(x + w) - X, Math.round(y + h) - Y];
    renderCrop({ ...c, w: IW, h: IH }, s, win);
    dragInspector();
  };
  const move = (ev) => {
    if (ev.pointerId !== id) return;
    at = { x: ev.clientX, y: ev.clientY };
    raf ||= requestAnimationFrame(put);
  };
  const up = (ev) => {
    if (ev.pointerId !== id) return;
    for (const [n, f] of [["pointermove", move], ["pointerup", up], ["pointercancel", up]]) window.removeEventListener(n, f);
    box._drag = false;
    if (raf) { cancelAnimationFrame(raf); put(); }
    if (!isOv) { commit(start.before); refresh(); }
  };
  for (const [n, f] of [["pointermove", move], ["pointerup", up], ["pointercancel", up]]) window.addEventListener(n, f);
}
function startCropMode(s) {
  if (st.playing) pause();
  st.cropMode = true;
  st.cropStart = { before: snapshot(), geo: s ? { x: s.x, y: s.y, w: s.w, h: s.h, crop: s.crop ? [...s.crop] : null, kf: (s.kf || []).map((q) => ({ ...q })) } : null, id: s?.id, full: !!s && st.sel?.type === "ov" && Math.abs((s.w || 0) - 1) < 0.02 && Math.abs((s.h || 0) - 1) < 0.02 };
  seekToSel();
  redrawInsp();
}
// 範囲を動かしたまま別の操作へ移ったときも、動かした範囲で切り取る(書き出し・再生・ほかの物を選ぶ・保存)
function finishCrop() {
  if (!st.cropMode) return;
  if (st.cropStart && snapshot() !== st.cropStart.before) { applyCrop(); return; }
  st.cropMode = false; st.cropStart = null;
}
// fit: 書き出す大きさ(アートボード)も、切り取った範囲に合わせる
function applyCrop(fit = false) {
  const cs = st.cropStart;
  st.cropMode = false;
  st.cropStart = null;
  const o = cs ? P().overlays.find((x) => x.id === cs.id) : null;
  if (o && o.kind === "video") {
    cropAspect(o);
    if (fit) fitFirst(o);
    else cropKeep(o, cs.geo);
  }
  if (cs) commit(cs.before);
  redrawInsp();
  seek(st.t);
  ctx.notify(o?.crop ? "切り取りました(元に戻せます)" : "切り取りを外しました", "info");
}
function redrawInsp() {
  const box = $('[data-c="insp"]');
  if (box) delete box.dataset.for;
  refresh();
}
function cancelCrop() {
  const cs = st.cropStart;
  st.cropMode = false;
  st.cropStart = null;
  if (cs && snapshot() !== cs.before) { st.proj = JSON.parse(cs.before); }
  const box = $('[data-c="insp"]');
  if (box) delete box.dataset.for;
  afterLoad();
}
// 切り取った範囲を、画面の同じ場所・同じ大きさのまま残す(書き出す大きさも、残った絵の大きさも変えない)
function cropKeep(o, g0) {
  if (!g0 || g0.x == null) return;
  const [W, H] = P().size, a = g0.crop || [0, 0, o.vw || 16, o.vh || 9], b = o.crop || [0, 0, o.vw || 16, o.vh || 9];
  const put = (t, q) => {
    const w = q.w ?? g0.w, h = q.h ?? g0.h, r = ((q.rot ?? o.rot ?? 0) * Math.PI) / 180;
    const dx = ((b[0] + b[2] / 2 - a[0] - a[2] / 2) / a[2]) * w * W * (o.flipH ? -1 : 1), dy = ((b[1] + b[3] / 2 - a[1] - a[3] / 2) / a[3]) * h * H * (o.flipV ? -1 : 1);
    t.x = (q.x ?? g0.x) + (dx * Math.cos(r) - dy * Math.sin(r)) / W; t.y = (q.y ?? g0.y) + (dx * Math.sin(r) + dy * Math.cos(r)) / H;
    t.w = (w * b[2]) / a[2]; t.h = (h * b[3]) / a[3];
  };
  put(o, g0);
  for (const q of g0.kf) { const t = (o.kf || []).find((k) => Math.abs(k.t - q.t) < 1e-4); if (t && (q.w != null || q.x != null)) put(t, q); }
}
function cropAspect(o) {
  const [W, H] = P().size;
  const cw = o.crop ? o.crop[2] : o.vw || 16, ch = o.crop ? o.crop[3] : o.vh || 9;
  o.aspect = cw / ch;
  o.h = r3(clamp((o.w * W) / o.aspect / H, 0.01, 4));
}
function clipBases() {
  const bases = new Map(), hide = new Set();
  let last = null;
  if (st.cropMode) return { bases, hide };
  for (const o of orderedOverlays()) {
    if (!(st.t >= o.start && st.t < o.end) || o.hidden) continue;
    if ((o.clip === "in" || o.clip === "out") && (o.kind === "image" || o.kind === "video" || o.kind === "shape")) {
      if (last) { bases.set(o.id, last); if (o.clipHide || o.clip === "out") hide.add(last.id); }
      continue;
    }
    if (o.kind !== "mosaic") last = o;
  }
  return { bases, hide };
}
function drawFrameItem(g, b, bel) {
  g.save();
  g.globalAlpha *= clamp(Number(bel.style.opacity || 1), 0, 1);
  const tf = bel.style.transform || "";
  if (b.kind === "text") {
    const fil = bel.querySelector(".tfil");
    if (fil) {
      const cs = getComputedStyle(fil), px = parseFloat(fil.style.fontSize) || parseFloat(cs.fontSize) || 16;
      const font = `${cs.fontStyle} ${cs.fontWeight} ${px}px ${cs.fontFamily}`;
      const ks = Number((/scale\(([-\d.]+)\)/.exec(tf) || [])[1] || 1);
      const t = { ...b, text: fil.textContent };
      const L = textLayout(g, t, px, font, 0);
      g.translate(parseFloat(bel.style.left) || 0, parseFloat(bel.style.top) || 0);
      g.rotate(rotOf(tf));
      g.scale(ks, ks);
      drawTextAt(g, t, L, font);
    }
  } else {
    const kc = bel.querySelector(".kc"), m = bel.querySelector("img, video, canvas.shp");
    const src = kc && kc.style.display !== "none" ? kc : m;
    const L = parseFloat(bel.style.left) || 0, T0 = parseFloat(bel.style.top) || 0, w = parseFloat(bel.style.width) || 0, h = parseFloat(bel.style.height) || 0;
    g.translate(L + w / 2, T0 + h / 2);
    g.rotate(rotOf(tf));
    const olc = bel.querySelector(".olc");
    if (olc && olc.style.display !== "none" && olc.width) { try { g.drawImage(olc, -w / 2 - olc._px, -h / 2 - olc._py, w + 2 * olc._px, h + 2 * olc._py); } catch { } }
    try { if (src === m && b.kind === "video" && b.crop) g.drawImage(m, b.crop[0], b.crop[1], b.crop[2], b.crop[3], -w / 2, -h / 2, w, h); else if (src) g.drawImage(src, -w / 2, -h / 2, w, h); } catch { }
  }
  g.restore();
}
function drawOutline(olc, kc, ol, w, h, fh, ef) {
  const kx = kc.width / Math.max(1e-6, w), ky = kc.height / Math.max(1e-6, h), k = (kx + ky) / 2;
  const res = outlineCanvas(kc, outlineSides({ w: 0.01, ...ol }, fh * k, 0.2 * fh * k), clamp(Number(ol.blur ?? 0), 0, 0.1) * fh * k,
    ol.color || "#ffffff", clamp(Number(ol.alpha ?? 1), 0, 1), ef * k);
  if (!res) { olc._on = false; return; }
  if (olc.width !== res.cv.width || olc.height !== res.cv.height) { olc.width = res.cv.width; olc.height = res.cv.height; }
  const g = olc.getContext("2d");
  g.clearRect(0, 0, olc.width, olc.height);
  g.drawImage(res.cv, 0, 0);
  olc._on = true;
  olc._px = res.pad / kx; olc._py = res.pad / ky;
  olc._dw = w + 2 * olc._px; olc._dh = h + 2 * olc._py;
}
function drawInner(ilc, kc, ol, w, h, fh) {
  const kx = kc.width / Math.max(1e-6, w), ky = kc.height / Math.max(1e-6, h), k = (kx + ky) / 2;
  const cv = innerOutlineCanvas(kc, clamp(Number(ol.iw) || 0, 0, 0.2) * fh * k, clamp(Number(ol.ib ?? 0), 0, 0.1) * fh * k, ol.ic || "#ffffff", clamp(Number(ol.ia ?? 1), 0, 1));
  if (!cv) { ilc._on = false; return; }
  if (ilc.width !== cv.width || ilc.height !== cv.height) { ilc.width = cv.width; ilc.height = cv.height; }
  const g = ilc.getContext("2d");
  g.clearRect(0, 0, ilc.width, ilc.height);
  g.drawImage(cv, 0, 0);
  ilc._on = true;
}
function drawShapeSrc(cv, o, w, h, fh) {
  const kw = Math.max(2, Math.min(1024, Math.round(w))), kh = Math.max(2, Math.round((kw * h) / Math.max(1, w)));
  const sig = JSON.stringify([o.shape, o.fill, o.fillA, o.radius, o.points, ...PAT_KEYS.map((k) => o[k]), o.pts, o.closed, o.noFill, o.strokeW, kw, kh, Math.round(fh)]);
  if (cv._sig === sig) return sig;
  cv._sig = sig;
  if (cv.width !== kw || cv.height !== kh) { cv.width = kw; cv.height = kh; }
  const g = cv.getContext("2d");
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = "source-over";
  g.clearRect(0, 0, kw, kh);
  const col = hexA(o.fill || "#ffffff", clamp(Number(o.fillA ?? 1), 0, 1));
  if (o.shape === "path") {
    tracePath(g, decodePath(o.pts, 0, 0, kw, kh), o.closed !== false);
    if (o.closed !== false && !o.noFill) { g.fillStyle = col; g.fill(); }
    const sw = clamp(Number(o.strokeW ?? 0), 0, 0.2) * fh * (kw / Math.max(1, w));
    if (sw >= 0.5) { g.strokeStyle = col; g.lineWidth = sw; g.lineJoin = "round"; g.lineCap = "round"; g.stroke(); }
  } else {
    g.drawImage(shapeMaskCanvas({ ...o, feather: 0, center: true }, kw, kh), 0, 0);
    g.globalCompositeOperation = "source-in";
    g.fillStyle = col;
    g.fillRect(0, 0, kw, kh);
    g.globalCompositeOperation = "source-over";
  }
  return sig;
}
const PATH_HIT = 8;
st.popt = { color: "#ffffff", alpha: 100, width: 1, feather: 0 };
function startPathDraw(target = null) {
  if (st.pathDraw && target == null) { endPathDraw(); return; }
  if (st.playing) pause();
  const cur = st.sel?.type === "ov" ? findSel() : null;
  const tg = target ?? (cur && (cur.kind === "image" || cur.kind === "video") ? cur.id : null);
  const keep = target == null ? st.pathKeep : null;
  const tg2 = tg ?? (keep?.target != null && P().overlays.some((o) => o.id === keep.target) ? keep.target : null);
  if (!(target == null && cur && tg != null && tg === cur.id)) st.sel = null;
  st.msel = []; st.pathPrev = null;
  st.pathDraw = { pts: keep?.pts || [], closed: !!keep?.closed, extra: keep?.extra || [], target: tg2, undo: (keep?.undo || []).filter((q) => q.t === "p"), redo: [] };
  const so = tg == null ? null : P().overlays.find((o) => o.id === tg);
  if (so && so.kind === "shape" && so.shape === "path" && so.pts?.length) {
    const [W, H] = P().size, a = curAnim(so, "ov"), bw = Math.max(1, a.w * W), bh = Math.max(1, a.h * H), r = ((a.rot || 0) * Math.PI) / 180;
    const fw = (dx, dy) => [dx * Math.cos(r) - dy * Math.sin(r), dx * Math.sin(r) + dy * Math.cos(r)];
    st.pathDraw.pts = so.pts.map((q) => {
      const [dx, dy] = fw((q[0] - 0.5) * bw, (q[1] - 0.5) * bh);
      return { x: a.x * W + dx, y: a.y * H + dy, hi: q[2] != null ? fw(q[2] * bw, q[3] * bh) : null, ho: q[4] != null ? fw(q[4] * bw, q[5] * bh) : null };
    });
    st.pathDraw.closed = so.closed !== false;
  }
  refresh();
  renderInspector();
}
function pathLayer() {
  if (!st.pathDraw || st.sel?.type !== "ov") return null;
  const s = findSel();
  return s && (s.kind === "image" || s.kind === "video") && s.id === st.pathDraw.target ? s : null;
}
function pathTarget() {
  const id = st.pathDraw?.target;
  return id == null ? null : P().overlays.find((o) => o.id === id) || null;
}
function pathSnapV() {
  const pd = st.pathDraw;
  if (!pd) return;
  const s = JSON.stringify([pd.pts, pd.closed, pd.extra || []]), last = pd.undo.at(-1);
  if (!(last && last.t === "p" && last.s === s)) pd.undo.push({ t: "p", s });
  if (pd.undo.length > 300) pd.undo.shift();
  pd.redo = [];
}
function pathActV() { const pd = st.pathDraw; if (pd) { pd.undo.push({ t: "a" }); pd.redo = []; } }
function pathUndoRedoV(again) {
  const pd = st.pathDraw;
  if (!pd) return false;
  const from = again ? pd.redo : pd.undo, to = again ? pd.undo : pd.redo, cur = JSON.stringify([pd.pts, pd.closed, pd.extra || []]);
  while (from.length && from.at(-1).t === "p" && from.at(-1).s === cur) from.pop();
  if (!from.length) return false;
  const e = from.pop();
  if (e.t === "a") { to.push(e); if (again) redo(); else undo(); renderPathCv(); renderInspector(); return true; }
  to.push({ t: "p", s: cur });
  [pd.pts, pd.closed, pd.extra] = JSON.parse(e.s);
  pd.extra = pd.extra || [];
  pd.sel = [];
  renderPathCv();
  return true;
}
function pathCvXY(e) {
  const cv = $('[data-c="pathcv"]'), r = cv.getBoundingClientRect(), [W] = P().size;
  const k = r.width / W;
  return { x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k, k };
}
function pathPanelHtml() {
  const tg = pathTarget(), media = tg && (tg.kind === "image" || tg.kind === "video"), o = st.popt;
  return `<h4>✒ ${esc(T("パスツール"))}</h4>
    <div class="note">${esc(T("プレビューをクリックして点を置きます(点はドラッグで移動)。最初の点のクリック・ダブルクリック・Enter でパスを閉じます。Alt + クリックで点を曲線にし(もう一度で角に戻す)、出てきたハンドルをドラッグで曲がり方を変えます(Alt を押しながらで片側だけ)。Backspace で最後の点を削除、Esc でクリア、Ctrl+Z / Ctrl+Y で 1 手ずつ戻す / やり直す。点をクリックで選び(Shift + クリックで複数)、ドラッグか矢印キー(Shift で 10 ずつ)で動かします。線をつかむとパス全体を動かします。処理の後もパスは残り、元に戻すと処理の前に戻ります。 Shift を押しながら閉じたパスの外を押すと、ほかの場所にも範囲を足せます(削除・モザイク・選ぶ・塗りつぶし・線は、足した範囲すべてに掛かります。塗りつぶし・線は範囲ごとに別のレイヤーになります)。Ctrl または Alt を押しながら前のパスの点か線をクリックすると、そのパスをもう一度編集できます。タイムラインで画像・動画を押すと、パスはそのままで、使う相手が切り替わります。"))}</div>
    <label class="fl">${esc(T("色"))}<input type="color" data-pb="color" value="${esc(o.color)}"></label>
    <label class="fl">${esc(T("不透明度(%)"))}<input type="number" data-pb="alpha" min="0" max="100" step="1" value="${o.alpha}"></label>
    <label class="fl">${esc(T("線の太さ(%)"))}<input type="number" data-pb="width" min="0.1" max="20" step="0.1" value="${o.width}"></label>
    <label class="fl">${esc(T("境目のぼかし(%)"))}<input type="number" data-pb="feather" min="0" max="50" step="1" value="${o.feather}"></label>
    <div class="row" style="margin-top:6px"><button data-pa="in" ${media ? "" : "disabled"} title="${esc(T("パスの内側を、選んでいた画像・動画のレイヤーから消します(パスの形の図形マスク)"))}">✂ ${esc(T("内側を削除"))}</button>
      <button data-pa="out" ${media ? "" : "disabled"} title="${esc(T("パスの外側を、選んでいた画像・動画のレイヤーから消します(パスの形の図形マスク)"))}">✂ ${esc(T("外側を削除"))}</button></div>
    <div class="row" style="margin-top:4px"><button data-pa="selin" ${media ? "" : "disabled"} title="${esc(T("パスの内側を、選んでいた画像・動画のレイヤーの「範囲を選ぶ」に入れます(色・明るさの補正を、その範囲だけに掛けます)"))}">${esc(T("内側を選ぶ"))}</button>
      <button data-pa="selout" ${media ? "" : "disabled"} title="${esc(T("パスの外側を、選んでいた画像・動画のレイヤーの「範囲を選ぶ」に入れます(色・明るさの補正を、その範囲だけに掛けます)"))}">${esc(T("外側を選ぶ"))}</button></div>
    <div class="row" style="margin-top:4px"><button data-pa="mzin" title="${esc(T("パスの内側を、モザイクのレイヤーとして足します"))}">▦ ${esc(T("内側をモザイク"))}</button>
      <button data-pa="mzout" title="${esc(T("パスの外側を、モザイクのレイヤーとして足します"))}">▦ ${esc(T("外側をモザイク"))}</button></div>
    <div class="row" style="margin-top:4px"><button data-pa="fill" title="${esc(T("パスの内側を塗りつぶした図形のレイヤーにします"))}">■ ${esc(T("塗りつぶし"))}</button>
      <button data-pa="line" title="${esc(T("パスに沿った線の図形のレイヤーにします"))}">〰 ${esc(T("線を描画"))}</button></div>
    <div class="row" style="margin-top:4px"><button data-pa="back" title="Backspace">${esc(T("最後の点を削除"))}</button><button data-pa="clear" title="Esc">${esc(T("パスをクリア"))}</button>
      <button data-pa="quit">${esc(T("パスツールを終える"))}</button></div>
    ${media ? "" : `<div class="note">${esc(T("「内側を削除」「外側を削除」は、画像・動画のレイヤーを選んでから「✒ パス」を押したときに使えます"))}</div>`}`;
}
function markTools() {
  $('[data-c="tool-sel"]')?.classList.toggle("on", !st.pathDraw);
  $('[data-c="add-path"]')?.classList.toggle("on", !!st.pathDraw);
}
function toSelectTool() {
  if (!st.pathDraw) return;
  st.pathPrev = st.pathDraw;
  endPathDraw();
}
function endPathDraw() {
  const pd = st.pathDraw;
  st.pathKeep = pd && (pd.pts.length || pd.extra?.length) ? pd : null;
  st.pathDraw = null;
  renderPathCv();
  refresh();
  renderInspector();
}
function renderPathCv() {
  const cv = $('[data-c="pathcv"]');
  const pd = st.pathDraw;
  cv.style.display = pd ? "block" : "none";
  if (!pd) return;
  const r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1, [W] = P().size, k = (r.width / W) * dpr;
  cv.width = Math.max(1, Math.round(r.width * dpr)); cv.height = Math.max(1, Math.round(r.height * dpr));
  const g = cv.getContext("2d");
  const sc = (q) => ({ x: q.x * k, y: q.y * k, hi: q.hi && [q.hi[0] * k, q.hi[1] * k], ho: q.ho && [q.ho[0] * k, q.ho[1] * k] });
  for (const q of pd.extra || []) {
    tracePath(g, q.pts.map(sc), true);
    g.strokeStyle = "rgba(0,0,0,0.8)"; g.lineWidth = 3 * dpr; g.stroke();
    g.strokeStyle = ovc("path", "#ffd24d"); g.lineWidth = 1.5 * dpr; g.setLineDash([6 * dpr, 4 * dpr]); g.stroke(); g.setLineDash([]);
  }
  const S = pd.pts.map(sc);
  if (S.length > 1) {
    tracePath(g, S, pd.closed);
    g.strokeStyle = "rgba(0,0,0,0.8)"; g.lineWidth = 3 * dpr; g.stroke();
    g.strokeStyle = ovc("path", "#ffd24d"); g.lineWidth = 1.5 * dpr; g.setLineDash([6 * dpr, 4 * dpr]); g.stroke(); g.setLineDash([]);
  }
  for (const q of S) {
    for (const sd of ["hi", "ho"]) {
      if (!q[sd]) continue;
      const hx = q.x + q[sd][0], hy = q.y + q[sd][1];
      g.beginPath(); g.moveTo(q.x, q.y); g.lineTo(hx, hy); g.strokeStyle = ovc("pathhandle", "#7bd3ff"); g.lineWidth = dpr; g.stroke();
      g.beginPath(); g.arc(hx, hy, 4 * dpr, 0, Math.PI * 2); g.fillStyle = ovc("pathhandle", "#7bd3ff"); g.fill();
    }
  }
  S.forEach((q, i) => {
    const on = st.pathDraw?.sel?.includes(i), s2 = (on ? 6 : i === 0 ? 5 : 4) * dpr;
    g.fillStyle = on ? "#ff5d8f" : i === 0 ? "#ffd24d" : q.hi || q.ho ? "#7bd3ff" : "#ffffff";
    g.strokeStyle = "#000"; g.lineWidth = dpr;
    g.fillRect(q.x - s2, q.y - s2, s2 * 2, s2 * 2); g.strokeRect(q.x - s2, q.y - s2, s2 * 2, s2 * 2);
  });
}
function bindPathCv() {
  const cv = $('[data-c="pathcv"]');
  cv.addEventListener("pointerdown", (e) => {
    const pd = st.pathDraw;
    if (!pd || e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    pathSnapV();
    pd.extra = pd.extra || [];
    const p = pathCvXY(e), near = (x, y) => Math.hypot((x - p.x) * p.k, (y - p.y) * p.k) <= PATH_HIT;
    let drag = null;
    for (let i = 0; i < pd.pts.length && !drag; i++) {
      for (const sd of ["hi", "ho"]) { const q = pd.pts[i], h = q[sd]; if (h && near(q.x + h[0], q.y + h[1])) { drag = { i, sd }; break; } }
    }
    if (!drag && (e.ctrlKey || e.metaKey || e.altKey) && !pd.pts.some((q) => near(q.x, q.y)) && !nearPathLine(pd.pts, pd.closed, p.x, p.y, PATH_HIT / p.k)) {
      for (let j = pd.extra.length - 1; j >= 0 && !drag; j--) {
        const Q = pd.extra[j].pts, qi = Q.findIndex((q) => near(q.x, q.y));
        if (qi < 0 && !nearPathLine(Q, true, p.x, p.y, PATH_HIT / p.k)) continue;
        pd.extra.splice(j, 1);
        if (pd.pts.length >= 3) pd.extra.push({ pts: pd.pts, closed: true });
        pd.pts = Q; pd.closed = true;
        pd.sel = qi >= 0 ? [qi] : Q.map((_, n) => n);
        drag = { many: true, x0: p.x, y0: p.y, org: pd.sel.map((n) => [n, Q[n].x, Q[n].y]) };
      }
    }
    if (!drag) {
      const i = pd.pts.findIndex((q) => near(q.x, q.y));
      if (i >= 0 && e.altKey) { toggleCurvePoint(pd.pts, i, pd.closed); renderPathCv(); return; }
      pd.sel = (pd.sel || []).filter((j) => pd.pts[j]);
      if (i >= 0) {
        if (i === 0 && pd.pts.length >= 3 && !pd.closed && !e.shiftKey) pd.closed = true;
        if (e.shiftKey) pd.sel = pd.sel.includes(i) ? pd.sel.filter((j) => j !== i) : [...pd.sel, i];
        else if (!pd.sel.includes(i)) pd.sel = [i];
      } else if (nearPathLine(pd.pts, pd.closed, p.x, p.y, PATH_HIT / p.k)) pd.sel = pd.pts.map((_, j) => j);
      else if (pd.closed && (e.ctrlKey || e.metaKey)) { pd.sel = []; renderPathCv(); return; }
      else {
        if (pd.closed) {
          if (e.shiftKey && pd.pts.length >= 3) pd.extra.push({ pts: pd.pts, closed: true }); else if (!e.shiftKey) pd.extra = [];
          pd.pts = []; pd.closed = false;
        }
        pd.pts.push({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 }); pd.sel = [pd.pts.length - 1];
      }
      drag = { many: true, x0: p.x, y0: p.y, org: pd.sel.map((j) => [j, pd.pts[j].x, pd.pts[j].y]) };
    }
    cv.setPointerCapture(e.pointerId);
    const move = (ev) => {
      const q2 = pathCvXY(ev);
      if (drag.many) {
        for (const [j, x, y] of drag.org) { const t = pd.pts[j]; if (t) { t.x = Math.round((x + q2.x - drag.x0) * 10) / 10; t.y = Math.round((y + q2.y - drag.y0) * 10) / 10; } }
        renderPathCv(); return;
      }
      const pt = pd.pts[drag.i];
      if (!pt) return;
      if (drag.sd) {
        const hv = [Math.round((q2.x - pt.x) * 10) / 10, Math.round((q2.y - pt.y) * 10) / 10];
        pt[drag.sd] = hv;
        if (!ev.altKey) pt[drag.sd === "hi" ? "ho" : "hi"] = [-hv[0], -hv[1]];
      } else { pt.x = Math.round(q2.x * 10) / 10; pt.y = Math.round(q2.y * 10) / 10; }
      renderPathCv();
    };
    const up = () => { cv.removeEventListener("pointermove", move); cv.removeEventListener("pointerup", up); };
    cv.addEventListener("pointermove", move);
    cv.addEventListener("pointerup", up);
    renderPathCv();
  });
  cv.addEventListener("dblclick", (e) => {
    e.stopPropagation();
    const pd = st.pathDraw;
    if (pd?.pts.length >= 3 && !pd.closed) { pathSnapV(); pd.closed = true; renderPathCv(); }
  });
  const bar = $('[data-c="insp"]');
  bar.addEventListener("input", (e) => {
    const k = e.target.dataset.pb;
    if (!k) return;
    st.popt[k] = k === "color" ? e.target.value : clamp(Number(e.target.value) || 0, 0, k === "alpha" ? 100 : 50);
  });
  bar.addEventListener("click", (e) => {
    const a = e.target.closest("[data-pa]")?.dataset.pa;
    if (!a || !st.pathDraw) return;
    if (a === "back") { pathSnapV(); st.pathDraw.pts.pop(); if (!st.pathDraw.pts.length) st.pathDraw.closed = false; renderPathCv(); }
    else if (a === "clear") { pathSnapV(); st.pathDraw.pts = []; st.pathDraw.closed = false; st.pathDraw.extra = []; renderPathCv(); }
    else if (a === "quit") endPathDraw();
    else finishPathDraw(a);
  });
}
function pathToBox(pts, cx, cy, bw, bh, rot = 0) {
  const a = (-rot * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
  const rv = (dx, dy) => [dx * ca - dy * sa, dx * sa + dy * ca];
  return pts.map((q) => {
    const [ux, uy] = rv(q.x - cx, q.y - cy), hi = q.hi && rv(...q.hi), ho = q.ho && rv(...q.ho);
    return [r3(ux / bw + 0.5), r3(uy / bh + 0.5), hi ? r3(hi[0] / bw) : null, hi ? r3(hi[1] / bh) : null, ho ? r3(ho[0] / bw) : null, ho ? r3(ho[1] / bh) : null];
  });
}
async function finishPathDraw(how = "fill") {
  const pd = st.pathDraw;
  if (!pd) return;
  const need = how === "line" ? 2 : 3;
  const items = [...(pd.extra || []).filter((q) => q.pts.length >= 3).map((q) => ({ pts: q.pts, closed: true })), ...(pd.pts.length >= need ? [{ pts: pd.pts, closed: pd.closed }] : [])];
  if (!items.length) { ctx.notify(T(need === 3 ? "点を 3 つ以上置いてください" : "点を 2 つ以上置いてください"), "error"); return; }
  const cur = items.at(-1), more = items.slice(0, -1);
  const [W, H] = P().size, o = st.popt, tg = pathTarget();
  if (how === "selin" || how === "selout") {
    if (!tg || (tg.kind !== "image" && tg.kind !== "video")) return;
    const a = curAnim(tg, "ov");
    const fl = (pts) => flattenPath(pathToBox(pts, a.x * W, a.y * H, Math.max(1, a.w * W), Math.max(1, a.h * H), a.rot || 0)
      .map((q) => ({ x: q[0], y: q[1], hi: q[2] != null ? [q[2], q[3]] : null, ho: q[4] != null ? [q[4], q[5]] : null })));
    const path = fl(cur.pts), more2 = more.map((q) => fl(q.pts));
    change(() => { tg.asel = { ...(tg.asel || {}), on: true, path, more: more2, pmode: how === "selin" ? "in" : "out" }; });
    pathActV();
    refresh();
    renderInspector();
    ctx.notify(T(how === "selin" ? "パスの内側を選びました(「色・明るさの補正」の「範囲を選ぶ」で使います)" : "パスの外側を選びました(「色・明るさの補正」の「範囲を選ぶ」で使います)"), "info");
    return;
  }
  if (how === "mzin" || how === "mzout") {
    const box = (q) => pathToBox(q, W / 2, H / 2, W, H, 0);
    const mask = { ...MASK_DEF, shape: "path", pts: box(cur.pts), ...(more.length ? { more: more.map((q) => box(q.pts)) } : {}), closed: true, fit: "fill", size: 1, x: 0, y: 0, rot: 0,
      feather: r3(clamp(o.feather, 0, 50) / 100), invert: how === "mzout" };
    pathActV();
    const sel0 = st.sel;
    await addOverlay("mosaic", null, { x: 0.5, y: 0.5, w: 1, h: 1, mask });
    st.sel = sel0;
    refresh();
    renderInspector();
    return;
  }
  if (how === "in" || how === "out") {
    if (!tg || (tg.kind !== "image" && tg.kind !== "video")) return;
    const a = curAnim(tg, "ov");
    const box = (q) => pathToBox(q, a.x * W, a.y * H, Math.max(1, a.w * W), Math.max(1, a.h * H), a.rot || 0);
    const pts = box(cur.pts), mo = more.map((q) => box(q.pts));
    change(() => { tg.mask = { ...MASK_DEF, shape: "path", pts, ...(mo.length ? { more: mo } : {}), closed: true, fit: "fill", size: 1, x: 0, y: 0, rot: 0, feather: r3(clamp(o.feather, 0, 50) / 100), invert: how === "in" }; });
    pathActV();
    refresh();
    renderInspector();
    ctx.notify(T(how === "in" ? "パスの内側を削除しました(図形マスク。元に戻せます)" : "パスの外側を削除しました(図形マスク。元に戻せます)"), "info");
    return;
  }
  const geoOf = (it) => {
    const closed = how === "fill" ? true : it.closed;
    const all = it.pts.flatMap((q) => [[q.x, q.y], ...["hi", "ho"].filter((sd) => q[sd]).map((sd) => [q.x + q[sd][0], q.y + q[sd][1]])]);
    const x0 = Math.min(...all.map((q) => q[0])), y0 = Math.min(...all.map((q) => q[1]));
    const bw = Math.max(2, Math.max(...all.map((q) => q[0])) - x0), bh = Math.max(2, Math.max(...all.map((q) => q[1])) - y0);
    const pts = pathToBox(it.pts, x0 + bw / 2, y0 + bh / 2, bw, bh, 0);
    return { x: r3((x0 + bw / 2) / W), y: r3((y0 + bh / 2) / H), w: r3(bw / W), h: r3(bh / H), rot: 0, shape: "path", pts, closed,
      noFill: how === "line", fill: o.color, fillA: r3(clamp(o.alpha, 0, 100) / 100), strokeW: how === "line" ? r3(clamp(o.width, 0.1, 20) / 100) : 0 };
  };
  pathActV();
  const sel = st.sel, before = snapshot();
  st.batch = true;
  try {
    for (let n = 0; n < items.length; n++) {
      const geo = geoOf(items[n]);
      if (n === 0 && tg && tg.kind === "shape") { Object.assign(tg, geo); tg.kf = []; }
      else await addOverlay("shape", null, geo);
    }
  } finally { st.batch = false; commit(before); }
  st.sel = sel;
  refresh();
  renderInspector();
}
const clipCv = document.createElement("canvas");
function applyClipKc(kc, mode, cx, cy, w, h, rot, b) {
  const bel = st.ovEls.get(b.id);
  if (!bel || !w || !h) return;
  const kw = kc.width, kh = kc.height;
  if (clipCv.width !== kw || clipCv.height !== kh) { clipCv.width = kw; clipCv.height = kh; }
  const g = clipCv.getContext("2d");
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, kw, kh);
  g.scale(kw / w, kh / h);
  g.translate(w / 2, h / 2);
  g.rotate((-rot * Math.PI) / 180);
  g.translate(-cx, -cy);
  drawFrameItem(g, b, bel);
  const kg = kc.getContext("2d");
  kg.save();
  kg.setTransform(1, 0, 0, 1, 0, 0);
  kg.globalCompositeOperation = mode === "out" ? "destination-out" : "destination-in";
  kg.drawImage(clipCv, 0, 0);
  kg.restore();
}
function renderOverlays() {
  renderPathCv();
  const ovl = $('[data-c="ovl"]');
  const r = frameRect();
  const alive = new Set();
  let idx = 0;
  const clips = clipBases(), gm = groupMap();
  for (const o0 of orderedOverlays()) {
    const o = effOv(o0, gm);
    alive.add(o.id);
    let el = st.ovEls.get(o.id);
    if (!el || el.dataset.kind !== o.kind) {
      el?.remove();
      el = document.createElement("div");
      el.dataset.kind = o.kind;
      el.dataset.id = o.id;
      if (o.kind === "image") el.innerHTML = `<canvas class="olc"></canvas><canvas class="eb"></canvas><img alt=""><canvas class="kc"></canvas><canvas class="ilc"></canvas>`;
      if (o.kind === "video") el.innerHTML = `<canvas class="olc"></canvas><canvas class="eb"></canvas><div class="vcr"><video muted playsinline preload="auto"></video></div><canvas class="kc"></canvas><canvas class="ilc"></canvas>`;
      if (o.kind === "shape") el.innerHTML = `<canvas class="olc"></canvas><canvas class="eb"></canvas><canvas class="shp"></canvas><canvas class="kc"></canvas><canvas class="ilc"></canvas>`;
      if (o.kind === "mosaic") el.innerHTML = `<div class="mzb"></div><canvas class="mz"></canvas>`;
      if (o.kind === "text") el.innerHTML = `<div class="tbg"></div><span class="tstk" aria-hidden="true"></span><span class="tfil"></span><canvas class="tcv"></canvas>`;
      el.addEventListener("pointerdown", (e) => { if (ovEdit?.id === o.id && ovEdit.fil.contains(e.target)) return; startOvDrag(e, o.id, e.target.dataset?.h || "move"); });
      el.innerHTML = `<div class="ovc">${el.innerHTML}</div>`;
      if (o.kind === "video") {
        const v = el.querySelector("video");
        v.addEventListener("loadedmetadata", () => { if (!st.playing) v.currentTime = Math.max(0.001, v._want || 0); });
        for (const ev of ["loadeddata", "seeked"]) v.addEventListener(ev, () => { if (!st.playing && ui.classList.contains("open")) { cancelAnimationFrame(st.ovRaf); st.ovRaf = requestAnimationFrame(() => renderOverlays()); } });
      }
      if (o.kind === "text") el.addEventListener("dblclick", (e) => { if (!e.target.dataset?.h) beginOvTextEdit(o.id); });
      st.ovEls.set(o.id, el);
    }
    const on = st.t >= o.start && st.t < o.end && !st.cropMode && !o.hidden;
    el.style.display = on ? "" : "none";
    const sel = (st.sel?.type === "ov" && st.sel.id === o.id) || st.msel.includes(o.id);
    el.className = `ov ${o.kind === "text" ? "txt" : ""} ${sel ? "sel" : ""} ${clips.hide.has(o.id) ? "chide" : ""} ${o.locked ? "locked" : ""}`;
    { const bm = blendOf(o); el.style.mixBlendMode = bm === "lighter" ? "plus-lighter" : bm; }
    const tl = clamp(st.t - o.start, 0, o.end - o.start);
    const { stt, dip, trs } = lookAt(o, "ov", tl, o.end - o.start);
    if (o.kind === "text") {
      const px = stt.size * r.fh;
      const fil = el.querySelector(".tfil"), stk = el.querySelector(".tstk"), bg = el.querySelector(".tbg");
      Object.assign(el.style, fontCss(o.font));
      el.style.textAlign = o.align === "left" || o.align === "right" ? o.align : "center";
      const lines = textLinesOf(o, fil, r);
      fil.style.fontSize = `${px}px`;
      { const bw0 = Number(o.wrap) > 0 ? `${o.wrap * r.fw * (px / Math.max(1e-6, (Number(o.size) || 0.08) * r.fh))}px` : ""; if (fil.style.width !== bw0) fil.style.width = bw0; if (stk.style.width !== bw0) stk.style.width = bw0; }
      let k = stt._reveal == null ? Infinity : Math.floor(stt._reveal * lines.reduce((n, l) => n + [...l].length, 0) + 1e-9);
      const html = lines.map((l) => {
        const cs = [...l], n = clamp(k, 0, cs.length);
        k -= cs.length;
        return esc(cs.slice(0, n).join("")) + (n < cs.length ? `<span class="tw">${esc(cs.slice(n).join(""))}</span>` : "");
      }).join("\n");
      if (ovEdit?.id === o.id) { const tx = esc(String(o.text ?? "")); if (stk.innerHTML !== tx) stk.innerHTML = tx; fil._h = null; }
      else if (fil._h !== html) { fil.innerHTML = html; stk.innerHTML = html; fil._h = html; }
      const sw = Math.max(0, (o.strokeWidth ?? 0.08) * px);
      const sb = Math.max(0, Number(o.strokeBlur || 0)) * px;
      const shadow = Math.abs((o.strokeDx || 0) * px) > 0.5 || Math.abs((o.strokeDy || 0) * px) > 0.5 || sb > 0.3;
      stk.style.display = sw > 0 || shadow ? "" : "none";
      const fa = clamp(Number(o.colorA ?? 1), 0, 1);
      fil.style.color = fa < 0.999 ? hexA(o.color, fa) : o.color;
      el.style.setProperty("--sc", o.stroke || "#000");
      el.style.setProperty("--sw", `${sw * 2}px`);
      el.style.setProperty("--sdx", `${(o.strokeDx || 0) * px}px`);
      el.style.setProperty("--sdy", `${(o.strokeDy || 0) * px}px`);
      el.style.setProperty("--sa", String(clamp(o.strokeAlpha ?? 1, 0, 1)));
      el.style.fontSize = `${px}px`;
      const ba = Number(o.bgAlpha || 0);
      const padx = (o.bgPadX ?? 0.3) * px, pady = (o.bgPadY ?? 0.3) * px, ox = (o.bgOffX || 0) * px, oy = (o.bgOffY || 0) * px;
      const bw = el.offsetWidth || px, bh = el.offsetHeight || px;
      const rad = clamp(Number(o.bgRadius || 0), 0, 1) * Math.min(bw + 2 * padx, bh + 2 * pady) / 2;
      Object.assign(bg.style, { display: ba > 0 ? "" : "none", background: hexA(o.bg, ba), left: `${-padx + ox}px`, right: `${-padx - ox}px`, top: `${-pady + oy}px`, bottom: `${-pady - oy}px`, borderRadius: `${rad}px` });
      let [cx, cy] = slidePos(stt, stt.x * r.fw, stt.y * r.fh, bw, bh, r.fw, r.fh);
      let w, h;
      [cx, cy, w, h] = applyMotion(stt, cx, cy, bw, bh, r.fw, r.fh);
      [cx, cy, w, h] = applyLoop(stt, o, tl, cx, cy, w, h);
      const ks = w / Math.max(1e-6, bw);
      const fx = fxFilter(stt, dip, r.fh);
      stk.style.filter = [sb > 0.3 ? `blur(${sb.toFixed(2)}px)` : "", fx].filter(Boolean).join(" ");
      fil.style.filter = fx;
      bg.style.filter = fx;
      Object.assign(el.style, {
        left: `${cx}px`, top: `${cy}px`, width: "", height: "", opacity: clamp(stt.opacity, 0, 1),
        transform: `translate(-50%,-50%)${Math.abs(stt.rot) > 0.01 ? ` rotate(${stt.rot}deg)` : ""}${Math.abs(ks - 1) > 1e-4 ? ` scale(${ks})` : ""}`,
        clipPath: clipCss(trs, "text", bw, bh, el), filter: "",
      });
      const cvm = on && ovEdit?.id !== o.id && ((sw > 0 && ((Number(o.strokeGap) || 0) !== 0 || !!o.strokeFront)) || ((sw > 0 || shadow) && fa < 0.999) || !!stt._pc?.length || pcLoop(o));
      el.classList.toggle("cvm", cvm);
      if (cvm) drawTextCanvas(el.querySelector(".tcv"), o, fil, lines, px, bw, bh, ks, stt, fx, tl);
    } else if (o.kind === "mosaic") {
      const w0 = stt.w * r.fw, h0 = stt.h * r.fh;
      let [cx, cy] = slidePos(stt, stt.x * r.fw, stt.y * r.fh, w0, h0, r.fw, r.fh);
      let w, h;
      [cx, cy, w, h] = applyMotion(stt, cx, cy, w0, h0, r.fw, r.fh);
      [cx, cy, w, h] = applyLoop(stt, o, tl, cx, cy, w, h);
      Object.assign(el.style, { left: `${cx - w / 2}px`, top: `${cy - h / 2}px`, width: `${w}px`, height: `${h}px`, opacity: 1,
        transform: Math.abs(stt.rot) > 0.01 ? `rotate(${stt.rot}deg)` : "", clipPath: "", filter: "" });
      const mode = ["pixel", "blur", "fill"].includes(o.mosaic) ? o.mosaic : "pixel";
      const blk = Math.max(2, clamp(Number(o.block ?? 0.03), 0.005, 0.2) * Math.min(r.fw, r.fh));
      const mzb = el.querySelector(".mzb"), mz = el.querySelector(".mz");
      const cp = clipCss(trs, "media", w, h, el);
      const eg = edgeOf(o);
      const ef = eg?.mode === "feather" ? clamp(Number(eg.size ?? 0.15), 0, 0.5) * Math.min(w, h) : 0;
      const fx = fxFilter(stt, dip, r.fh);
      for (const x of [mzb, mz]) {
        Object.assign(x.style, { opacity: clamp(stt.opacity, 0, 1), clipPath: cp, borderRadius: o.shape === "ellipse" ? "50%" : "", filter: fx });
        featherMask(x, ef, w, h);
      }
      if (o.mask?.shape === "path" && o.mask.pts?.length > 2) shapeMaskCss([mzb, mz], o.mask, w, h);
      mzb.style.background = mode === "fill" ? (o.color || "#000000") : "";
      mzb.style.backdropFilter = mzb.style.webkitBackdropFilter = mode === "blur" ? `blur(${blk.toFixed(1)}px)` : "";
      mz.style.display = mode === "pixel" ? "" : "none";
      if (mode === "pixel" && on) drawMosaicPreview(mz, cx, cy, w, h, stt.rot, blk, idx);
    } else {
      const w0 = stt.w * r.fw, h0 = stt.h * r.fh;
      let [cx, cy] = slidePos(stt, stt.x * r.fw, stt.y * r.fh, w0, h0, r.fw, r.fh);
      let w, h;
      [cx, cy, w, h] = applyMotion(stt, cx, cy, w0, h0, r.fw, r.fh);
      [cx, cy, w, h] = applyLoop(stt, o, tl, cx, cy, w, h);
      Object.assign(el.style, {
        left: `${cx - w / 2}px`, top: `${cy - h / 2}px`, width: `${w}px`, height: `${h}px`, opacity: clamp(stt.opacity, 0, 1),
        transform: `${Math.abs(stt.rot) > 0.01 ? `rotate(${stt.rot}deg)` : ""}${VIDEO_WARP_ENABLED && o.warp ? ` ${warpMatrix3d(o, w, h, r)}` : ""}`.trim(),
        clipPath: clipCss(trs, "media", w, h, el), filter: "",
      });
      const m = el.querySelector(o.kind === "image" ? "img" : o.kind === "shape" ? "canvas.shp" : "video");
      const kc = el.querySelector(".kc"), eb = el.querySelector(".eb"), olc = el.querySelector(".olc");
      const fx = fxFilter(stt, dip, r.fh);
      for (const x of [m, kc, eb, olc]) x.style.filter = fx;
      const url = o.kind === "shape" ? drawShapeSrc(m, o, w, h, r.fh) : viewUrl(o.src);
      if (o.kind !== "shape" && m.dataset.src !== url) { if (o.src) m.src = url; m.dataset.src = url; if (o.kind === "image") m.crossOrigin = "anonymous"; }
      let mx = 0, my = 0;
      if (o.kind === "video") {
        syncOvVideo(o, m, on, tl);
        const cr = o.crop;
        if (cr) {
          const sx = w / cr[2], sy = h / cr[3];
          mx = cr[0] * sx; my = cr[1] * sy;
          Object.assign(m.style, { left: `${-mx}px`, top: `${-my}px`, width: `${(o.vw || cr[0] + cr[2]) * sx}px`, height: `${(o.vh || cr[1] + cr[3]) * sy}px` });
        } else Object.assign(m.style, { left: "0px", top: "0px", width: "100%", height: "100%" });
      }
      const chroma = o.key?.mode === "chroma";
      const shp = SHAPE_KEYS.has(o.mask?.shape) || (o.mask?.shape === "path" && o.mask.pts?.length > 2) ? o.mask : null;
      const clipB = clips.bases.get(o.id) || null;
      const ol = o.ol?.on && Math.max(...Object.values(outlineSides({ w: 0.01, ...o.ol }))) > 0 ? o.ol : null;
      const oli = o.ol?.on && Number(o.ol.iw) > 0 ? o.ol : null;
      const ilc = el.querySelector(".ilc");
      const oadj = o.kind === "image" || o.kind === "video" ? adjAt(o, tl) : null;
      const osel = (o.kind === "image" || o.kind === "video") && !o.adjOff ? o.asel : null;
      const adj = adjActive(oadj, osel);
      const viaKc = chroma || !!shp || !!clipB || !!ol || !!oli || adj || o.kind === "shape";
      m.style.opacity = viaKc ? 0 : 1;
      kc.style.display = viaKc ? "" : "none";
      if (viaKc && on) {
        const nw = o.kind === "image" ? m.naturalWidth : o.kind === "shape" ? m.width : m.videoWidth, nh = o.kind === "image" ? m.naturalHeight : o.kind === "shape" ? m.height : m.videoHeight;
        const eg0 = edgeOf(o), ef0 = eg0?.mode === "feather" ? clamp(Number(eg0.size ?? 0.15), 0, 0.5) * Math.min(w, h) : 0;
        const sig = `${JSON.stringify(o.key)}|${url}|${Math.round(w)}x${Math.round(h)}${ol || oli ? `|${JSON.stringify(o.ol)}|${Math.round(r.fh)}|${Math.round(ef0)}` : ""}|${adj ? adjSig(oadj) + selSig(osel) : ""}|${chroma && o.key?.area ? selSig(osel) : ""}`;
        if (nw && (o.kind === "video" || shp || clipB || kc._sig !== sig)) {
          const src = o.kind === "video" && o.crop ? o.crop : [0, 0, nw, nh];
          if (chroma) drawKeyed(kc, m, src, o.key, w, h, osel); else drawPlain(kc, m, src, w, h);
          if (adj) adjustCanvas(kc, oadj, osel);
          if (shp) applyShapeMask(kc, shp, tl);
          if (ol) drawOutline(olc, kc, ol, w, h, r.fh, ef0); else olc._on = false;
          if (oli) drawInner(ilc, kc, oli, w, h, r.fh); else ilc._on = false;
          if (clipB) {
            applyClipKc(kc, o.clip, cx, cy, w, h, stt.rot, clipB);
            if (olc._on) applyClipKc(olc, o.clip, cx, cy, olc._dw, olc._dh, stt.rot, clipB);
            if (ilc._on) applyClipKc(ilc, o.clip, cx, cy, w, h, stt.rot, clipB);
          }
          kc._sig = shp || clipB ? "" : sig;
        }
      }
      ilc.style.display = oli && ilc._on && on && viaKc ? "block" : "none";
      ilc.style.filter = fx;
      if (ol && olc._on && on) Object.assign(olc.style, { display: "block", left: `${-olc._px}px`, top: `${-olc._py}px`, width: `${w + 2 * olc._px}px`, height: `${h + 2 * olc._py}px` });
      else olc.style.display = "none";
      const eg = edgeOf(o);
      const ef = eg ? clamp(Number(eg.size ?? 0.15), 0, 0.5) * Math.min(w, h) : 0;
      featherMask(m, ef, w, h, mx, my);
      featherMask(kc, ef, w, h);
      if (eg?.mode === "blur" && on) {
        const nw = o.kind === "image" ? m.naturalWidth : o.kind === "shape" ? m.width : m.videoWidth, nh = o.kind === "image" ? m.naturalHeight : o.kind === "shape" ? m.height : m.videoHeight;
        const esig = `${JSON.stringify(eg)}|${url}|${Math.round(w)}x${Math.round(h)}|${chroma ? JSON.stringify(o.key) : ""}`;
        if (nw && (o.kind === "video" || shp || clipB || eb._sig !== esig)) { drawEdgeBlur(eb, viaKc ? kc : m, viaKc ? [0, 0, kc.width, kc.height] : o.kind === "video" && o.crop ? o.crop : [0, 0, nw, nh], w, h, edgeBlurPx(eg, w, h)); eb._sig = esig; }
        eb.style.display = "block";
      } else eb.style.display = "none";
    }
    visMask(el, o, stt, trs, r);
    placeSelBox(o, el, sel);
    if (ovl.children[idx] !== el) ovl.insertBefore(el, ovl.children[idx] || null);
    idx++;
  }
  for (const [id, el] of st.ovEls) if (!alive.has(id)) { el.remove(); st.ovEls.delete(id); }
  for (const b of [...$('[data-c="selfr"]').querySelectorAll(".selbx")]) if (![...alive].some((id) => String(id) === b.dataset.id)) b.remove();
}
// 選んだ物の枠とつまみは、画面の外で切れないように、画面の上の別の層に置く(画面いっぱいの動画でも、四隅のつまみをつかめる)
function placeSelBox(o, el, sel) {
  const lay = $('[data-c="selfr"]');
  let b = [...lay.children].find((x) => x.dataset.id === String(o.id));
  if (!sel || el.style.display === "none") { b?.remove(); return; }
  if (!b) {
    b = document.createElement("div");
    b.className = "selbx";
    b.dataset.id = o.id;
    b.innerHTML = bboxHtml(o.kind === "text" ? "ew" : o.kind === "video" ? "" : "all");
    b.addEventListener("pointerdown", (e) => { if (e.target.dataset?.h) startOvDrag(e, o.id, e.target.dataset.h); });
    lay.appendChild(b);
  }
  const x = el.offsetLeft, y = el.offsetTop, w = el.offsetWidth, h = el.offsetHeight;
  Object.assign(b.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px`, transform: el.style.transform });
  rotInside(b, y + h);
}
// 下に置く場所がないときは、回すつまみを枠の内側に置く
function rotInside(b, bottom) {
  b.querySelector(".bb")?.classList.toggle("rin", $('[data-c="selfr"]').offsetTop + bottom + 46 > $('[data-c="stage"]').clientHeight);
}
async function textToCharImages(o) {
  if (!o || o.kind !== "text") return;
  if (o.locked) { lockedNotifyV(); return; }
  const fil = st.ovEls.get(o.id)?.querySelector(".tfil");
  if (!fil) return;
  const [W, H] = P().size, a = curAnim(o, "ov");
  const px = Math.max(6, Math.round((a.size ?? o.size ?? 0.08) * H));
  const cs = getComputedStyle(fil), font = `${cs.fontStyle} ${cs.fontWeight} ${px}px ${cs.fontFamily}`;
  const t = { ...o, text: textLinesOf({ ...o, size: a.size ?? o.size }, fil, { fw: W, fh: H }).join("\n"), wrap: 0, boxW: Number(o.wrap) > 0 ? o.wrap * W * ((a.size ?? o.size ?? 0.08) / (o.size || 0.08)) : 0 };
  const L = textLayout(measureCv, t, px, font, 0), lineH = px * 1.2;
  const items = textItems(measureCv, t, L, { fx: () => ({}), lineH });
  const n = items.length;
  if (!n) return;
  const M = Math.ceil(px * 0.5), cw = Math.ceil(L.w) + 2 * M, chh = Math.ceil(L.h) + 2 * M;
  ctx.notify(T("1 文字ずつ画像にしています…"), "info");
  const made = [];
  for (let k = 0; k < n; k++) {
    const c = document.createElement("canvas");
    c.width = cw; c.height = chh;
    const g = c.getContext("2d", { willReadFrequently: true });
    g.translate(cw / 2, chh / 2);
    drawTextAt(g, t, L, font, { noBg: true, lineH, margin: M, fx: (i) => ({ op: i === k ? 1 : 0 }) });
    const d = g.getImageData(0, 0, cw, chh).data;
    let x0 = cw, y0 = chh, x1 = -1, y1 = -1;
    for (let y = 0; y < chh; y++) for (let x = 0; x < cw; x++) if (d[(y * cw + x) * 4 + 3] > 2) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) continue;
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1, out = document.createElement("canvas");
    out.width = bw; out.height = bh;
    out.getContext("2d").drawImage(c, x0, y0, bw, bh, 0, 0, bw, bh);
    const blob = await new Promise((r) => out.toBlob(r, "image/png"));
    let value;
    try { value = await ctx.upload(new File([blob], `${(o.name || "text").replace(/[\\/:*?"<>|]/g, "_")}_${k + 1}.png`, { type: "image/png" }), true); } catch (e) { ctx.notify(`${T("画像を保存できませんでした")}: ${e.message || e}`, "error"); return; }
    const r = ((a.rot || 0) * Math.PI) / 180, dx = x0 + bw / 2 - cw / 2, dy = y0 + bh / 2 - chh / 2;
    made.push({ k, value, bw, bh, x: (a.x * W + dx * Math.cos(r) - dy * Math.sin(r)) / W, y: (a.y * H + dx * Math.sin(r) + dy * Math.cos(r)) / H });
  }
  const plain = (tr) => { const x = deep(tr); if (x.more) x.more = x.more.map((m) => (m.type === "typing" ? { type: "fade", dur: m.dur ?? 0.5 } : plain(m))); for (const key of ["perChar", "order", "stagger"]) delete x[key]; return x; };
  const gid = `g${Date.now().toString(36)}`, gset = {};
  change(() => {
    const r0 = rowOf(o);
    for (const x of P().overlays) if (rowOf(x) > r0) x.row = rowOf(x) + made.length;
    for (const which of ["tin", "tout"]) {
      const tr = o[which];
      gset[which] = tr?.type === "typing" ? { order: "fwd", stagger: 0.95 } : pcOn(tr, "text") ? { order: ["rev", "rand", "sync"].includes(tr.order) ? tr.order : "fwd", stagger: tr.order === "sync" ? 0 : clamp(Number(tr.stagger ?? 0.7), 0, 0.95) } : { order: "sync", stagger: 0.7 };
    }
    made.forEach((m, j) => {
      const im = { id: uid++, kind: "image", src: m.value, name: nameOf(m.value), start: o.start, end: o.end, opacity: o.opacity ?? 1, row: r0 + made.length - j, gid, gi: j,
        x: r3(m.x), y: r3(m.y), w: r3(m.bw / W), h: r3(m.bh / H), aspect: m.bw / m.bh, rot: a.rot || 0, ...(o.blend ? { blend: o.blend } : {}) };
      for (const which of ["tin", "tout"]) {
        const tr = o[which];
        if (!tr?.type) continue;
        im[which] = plain(tr); if (tr.type === "typing") im[which] = { type: "fade", dur: tr.dur ?? 0.5, more: im[which].more };
      }
      const lps = loopList(o.loop).filter((x) => !x.perChar).map((x) => { const y = deep(x); delete y.more; return y; });
      if (lps.length) im.loop = { ...lps[0], ...(lps.length > 1 ? { more: lps.slice(1) } : {}) };
      P().overlays.push(im);
    });
    (P().groups ||= {})[gid] = gset;
    o.hidden = true;
    normRows();
    st.sel = null; st.msel = made.length ? [] : st.msel;
  });
  await loadMedia?.();
  refresh();
  renderInspector();
  ctx.notify(T("{0} 文字を画像にしました(元の文字は非表示にしました。元に戻すで取り消せます)", made.length), "info");
}
function visRect(cx, cy, w, h, tr) {
  const v = (k) => clamp(Number(tr[k] ?? 0.5), -0.5, 5);
  const x0 = cx - w / 2 - v("visL") * w, y0 = cy - h / 2 - v("visT") * h, x1 = Math.max(x0, cx + w / 2 + v("visR") * w), y1 = Math.max(y0, cy + h / 2 + v("visB") * h);
  return [x0, y0, x1, y1, Math.min(clamp(Number(tr.visF ?? 0), 0, 1) * Math.min(w, h), (x1 - x0) / 2, (y1 - y0) / 2)];
}
function visMask(el, o, stt, trs, r) {
  const tr = trs.find((x) => x.tr.vis)?.tr;
  const box = el.querySelector(".ovc") || el, S = box.style;
  if (!tr) { if (el._vis) { for (const k of ["mask-image", "mask-size", "mask-position", "mask-repeat", "mask-clip", "clip-path"]) S.removeProperty(k); el._vis = false; } return; }
  const bw = o.kind === "text" ? el.offsetWidth : stt.w * r.fw, bh = o.kind === "text" ? el.offsetHeight : stt.h * r.fh;
  const [x0, y0, x1, y1, f] = visRect(stt.x * r.fw, stt.y * r.fh, bw, bh, tr);
  const cs = getComputedStyle(el), [ox, oy] = cs.transformOrigin.split(" ").map(parseFloat);
  const I = new DOMMatrix().translate(el.offsetLeft + ox, el.offsetTop + oy).multiply(new DOMMatrix(cs.transform === "none" ? undefined : cs.transform)).translate(-ox, -oy).inverse();
  const pts = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => I.transformPoint({ x, y }));
  const lx = Math.floor(Math.min(...pts.map((p) => p.x))) - 1, ly = Math.floor(Math.min(...pts.map((p) => p.y))) - 1;
  const lw = Math.ceil(Math.max(...pts.map((p) => p.x))) + 1 - lx, lh = Math.ceil(Math.max(...pts.map((p) => p.y))) + 1 - ly;
  const n = (v) => +v.toFixed(3), w = x1 - x0, h = y1 - y0, bx = box === el ? 0 : box.offsetLeft, by = box === el ? 0 : box.offsetTop;
  S.setProperty("clip-path", `polygon(${pts.map((q) => `${n(q.x - bx)}px ${n(q.y - by)}px`).join(", ")})`);
  el._vis = true;
  if (f <= 0.5) { for (const k of ["mask-image", "mask-size", "mask-position", "mask-repeat", "mask-clip"]) S.removeProperty(k); return; }
  const st = (a, o2) => `<stop offset="${n(a)}" stop-color="#fff" stop-opacity="${o2}"/>`;
  const ramp = (L) => (f > 0.5 && L > 0 ? st(0, 0) + st(f / L, 1) + st(1 - f / L, 1) + st(1, 0) : st(0, 1) + st(1, 1));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${lw}" height="${lh}" viewBox="${lx} ${ly} ${lw} ${lh}"><defs>`
    + `<linearGradient id="x" gradientUnits="userSpaceOnUse" x1="${n(x0)}" y1="0" x2="${n(x1)}" y2="0">${ramp(w)}</linearGradient>`
    + `<linearGradient id="y" gradientUnits="userSpaceOnUse" x1="0" y1="${n(y0)}" x2="0" y2="${n(y1)}">${ramp(h)}</linearGradient>`
    + `<mask id="m" maskUnits="userSpaceOnUse" x="${n(x0)}" y="${n(y0)}" width="${n(w)}" height="${n(h)}" style="mask-type:alpha"><rect x="${n(x0)}" y="${n(y0)}" width="${n(w)}" height="${n(h)}" fill="url(#y)"/></mask></defs>`
    + `<g transform="matrix(${[I.a, I.b, I.c, I.d, I.e, I.f].map(n).join(" ")})"><rect x="${n(x0)}" y="${n(y0)}" width="${n(w)}" height="${n(h)}" fill="url(#x)" mask="url(#m)"/></g></svg>`;
  S.setProperty("mask-image", `url("data:image/svg+xml,${encodeURIComponent(svg)}")`);
  S.setProperty("mask-size", `${lw}px ${lh}px`); S.setProperty("mask-position", `${lx - bx}px ${ly - by}px`); S.setProperty("mask-repeat", "no-repeat"); S.setProperty("mask-clip", "no-clip");
  el._vis = true;
}
const measureCv = document.createElement("canvas").getContext("2d");
function drawTextCanvas(cv, o, fil, lines, px, bw, bh, ks, stt, fx, tl = 0) {
  const cs = getComputedStyle(fil);
  const font = `${cs.fontStyle} ${cs.fontWeight} ${px}px ${cs.fontFamily}`;
  const t = { ...o, text: lines.join("\n"), wrap: 0, boxW: Number(o.wrap) > 0 ? parseFloat(fil.style.width) || 0 : 0 };
  const L = textLayout(measureCv, t, px, font, 0);
  const pcs = stt._pc?.length ? stt._pc : null, moving = !!(pcs || pcLoop(o));
  const M = Math.ceil(Math.max(L.w - bw, L.h - bh, 0) / 2 + (moving ? 2 * px : 0) + 4);
  const cw = bw + 2 * M, chh = bh + 2 * M;
  const res = clamp((window.devicePixelRatio || 1) * Math.max(1, ks), 1, 4);
  const W = Math.max(1, Math.min(8192, Math.round(cw * res))), H = Math.max(1, Math.min(8192, Math.round(chh * res)));
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  Object.assign(cv.style, { left: `${-M}px`, top: `${-M}px`, width: `${cw}px`, height: `${chh}px`, filter: fx || "" });
  const g = cv.getContext("2d");
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, W, H);
  g.setTransform(W / cw, 0, 0, H / chh, W / 2, H / 2);
  drawTextAt(g, t, L, font, { noBg: true, lineH: px * 1.2, reveal: stt._reveal, margin: moving ? 2 * px : 0, fx: moving ? (i, n, it) => charFx(pcs || [], i, n, px, it, o, tl) : null });
}
function textLinesOf(o, fil, r) {
  const text = String(o.text ?? "");
  if (!(Number(o.wrap) > 0)) return text.split("\n");
  const base = (Number(o.size) || 0.08) * r.fh, maxW = o.wrap * r.fw;
  const cs = getComputedStyle(fil);
  const font = `${cs.fontStyle} ${cs.fontWeight} ${base}px ${cs.fontFamily}`;
  const sig = `${text}|${font}|${maxW}`;
  if (fil._wsig !== sig) {
    measureCv.font = font;
    fil._lines = wrapLines(text, (x) => measureCv.measureText(x).width, maxW);
    fil._wsig = sig;
  }
  return fil._lines;
}
function hexA(hex, a) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(hex || "#000000");
  return m ? `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${a})` : `rgba(0,0,0,${a})`;
}
function syncOvVideo(o, v, on, tl) {
  if (!on) { if (!v.paused) v.pause(); return; }
  const want = (o.in || 0) + tl * spd(o);
  v._want = want;
  if (Math.abs((v.currentTime || 0) - want) > (st.playing ? 0.25 : 0.02) && v.readyState >= 1 && (st.playing || !v.seeking)) v.currentTime = Math.max(0.001, want);
  v.playbackRate = clamp(spd(o), 0.0625, 16);
  v.muted = !o.audio;
  const vg = clamp(o.volume ?? 1, 0, 4);
  v.volume = Math.min(1, vg);
  if (st.playing && o.audio) auFx(v, null, vg);
  if (st.playing && v.paused) v.play().catch(() => {});
  if (!st.playing && !v.paused) v.pause();
}
function setAnim(type, it, vals) {
  if (it.kf?.length) {
    const s0 = type === "clip" ? starts()[P().clips.indexOf(it)] : it.start;
    const len = type === "clip" ? lenOf(it) : it.end - it.start;
    const tl = r3(clamp(st.t - s0, 0, len));
    let k = it.kf.find((x) => Math.abs(x.t - tl) < 0.03);
    if (!k) { k = { t: tl, ...animState(it, AKEYS[kindKey(type, it)], tl) }; it.kf.push(k); it.kf.sort((a, b) => a.t - b.t); }
    Object.assign(k, vals);
  } else Object.assign(it, vals);
}
function previewSnapLines(skipEl) {
  const skip = skipEl instanceof Set ? skipEl : new Set([skipEl]);
  const rects = [$('[data-c="frame"]').getBoundingClientRect()];
  const win = $('[data-c="win"]');
  if (!skip.has(win) && P().clips.length && win.offsetParent) rects.push(win.getBoundingClientRect());
  for (const el of st.ovEls.values()) if (!skip.has(el) && el.style.display !== "none" && el.offsetParent) rects.push(el.getBoundingClientRect());
  return snapLines(rects.map((r) => ({ x0: r.left, y0: r.top, x1: r.right, y1: r.bottom })));
}
const ANCHOR_SNAP = 8;
const VIDEO_WARP_ENABLED = false;
const WARP_IDX = { n: [0, 1], e: [1, 2], s: [3, 2], w: [0, 3], nw: [0], ne: [1], se: [2], sw: [3] };
function warpMatrix3d(o, w, h, r) {
  const wo = o.warp, hw = w / 2, hh = h / 2;
  const q = [[-hw + wo[0][0] * r.fw, -hh + wo[0][1] * r.fh], [hw + wo[1][0] * r.fw, -hh + wo[1][1] * r.fh], [hw + wo[2][0] * r.fw, hh + wo[2][1] * r.fh], [-hw + wo[3][0] * r.fw, hh + wo[3][1] * r.fh]];
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  let g = 0, hh2 = 0;
  if (Math.abs(dx3) > 1e-9 || Math.abs(dy3) > 1e-9) { const den = dx1 * dy2 - dx2 * dy1 || 1e-9; g = (dx3 * dy2 - dx2 * dy3) / den; hh2 = (dx1 * dy3 - dx3 * dy1) / den; }
  const a = x1 - x0 + g * x1, b = x3 - x0 + hh2 * x3, c = x0, d = y1 - y0 + g * y1, e = y3 - y0 + hh2 * y3, f = y0;
  const m = [[a / w, b / h, a * 0.5 + b * 0.5 + c], [d / w, e / h, d * 0.5 + e * 0.5 + f], [g / w, hh2 / h, g * 0.5 + hh2 * 0.5 + 1]];
  const n = m[2][2] || 1;
  const v = (i, j) => (m[i][j] / n).toFixed(8);
  return `matrix3d(${v(0, 0)},${v(1, 0)},0,${v(2, 0)},${v(0, 1)},${v(1, 1)},0,${v(2, 1)},0,0,1,0,${v(0, 2)},${v(1, 2)},0,1)`;
}
function startOvWarpDrag(e, o, mode) {
  e.stopPropagation();
  e.preventDefault();
  st.sel = { type: "ov", id: o.id };
  const r = frameRect(), tl = clamp(st.t - o.start, 0, o.end - o.start);
  const rot = (animState(o, AKEYS[kindKey("ov", o)], tl).rot || 0) * Math.PI / 180;
  const w0 = o.warp ? o.warp.map((p) => [...p]) : [[0, 0], [0, 0], [0, 0], [0, 0]];
  const before = snapshot(), x0 = e.clientX, y0 = e.clientY;
  const move = (ev) => {
    const dx = ev.clientX - x0, dy = ev.clientY - y0;
    const lx = (dx * Math.cos(-rot) - dy * Math.sin(-rot)) / r.fw, ly = (dx * Math.sin(-rot) + dy * Math.cos(-rot)) / r.fh;
    const nw = w0.map((p) => [...p]);
    for (const i of WARP_IDX[mode]) { nw[i][0] = r3(w0[i][0] + lx); nw[i][1] = r3(w0[i][1] + ly); }
    o.warp = nw;
    st.dirty = true;
    renderOverlays();
  };
  const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); if (snapshot() !== before) commit(before); refresh(); };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
}
function snapAnchorResize(res, b, L) {
  const h = res.handle, T = ANCHOR_SNAP, W = b.x1 - b.x0, H = b.y1 - b.y0;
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
function previewSnap(res, ev, box0, lines, rot, resize = true) {
  let g = null;
  if (st.snap && !ev?.altKey && res.rot == null) {
    if (res.dx != null) { const m = snapMove(box0, res.dx, res.dy, lines); res = { dx: m.dx, dy: m.dy }; g = m; }
    else if (resize && res.c && Math.abs(rot || 0) < 0.01) { const m = snapResize(res, box0, lines); res = m.res; g = m; }
    else if (resize && !res.c && res.handle && Math.abs(rot || 0) < 0.01) { const m = snapAnchorResize(res, box0, lines); res = m.res; g = m; }
  }
  showSnapGuides($('[data-c="stage"]'), g && (g.gx.length || g.gy.length) ? g : null);
  return res;
}
const cShift = (res, s0, r) => (res.dcx || res.dcy ? { x: r3(s0.x + (res.dcx || 0) / r.fw), y: r3(s0.y + (res.dcy || 0) / r.fh) } : {});
let ovEdit = null;
// 文字の箱の大きさ(傾き・拡大の前)
const ovTextBox = (id) => { const el = st.ovEls.get(id); return el && el.style.display !== "none" ? [el.offsetWidth, el.offsetHeight] : null; };
// 文字を打つ(fn)前と後で、左上(中央寄せは中央、右寄せは右)の場所を変えない。動き(キーフレーム)があれば全部同じだけずらす
function keepOvEdge(o, fn) {
  const a = ovTextBox(o.id), ok = fn(); if (!a || ok === false) return ok; renderOverlays(); const b = ovTextBox(o.id); if (!b) return ok;
  shiftOv(o, a, b); return ok;
}
function shiftOv(o, a, b) {
  const r = frameRect(), [dx, dy] = holdShift(o, a[0], a[1], b[0], b[1]);
  if (dx || dy) {
    for (const q of [o, ...(o.kf || [])]) { if (q.x != null) q.x = Math.round((q.x + dx / r.fw) * 1e6) / 1e6; if (q.y != null) q.y = Math.round((q.y + dy / r.fh) * 1e6) / 1e6; }
    renderOverlays();
  }
  ovBoxes.set(o, { box: b, sig: ovSig(o) });
}
// フォントのファイルは、打った後から届いて文字の幅が変わることがある。そのときも同じ端を動かさない
const ovBoxes = new WeakMap();
const ovSig = (o) => [o.x, o.y, o.size, o.font, o.text, o.wrap, frameRect().fw].join("|");
function holdOvBoxes() {
  for (const o of P().overlays) {
    const a = o.kind === "text" && ovBoxes.get(o), b = a && a.sig === ovSig(o) && ovTextBox(o.id);
    if (!b) continue;
    shiftOv(o, a.box, b);
    if (ovEdit?.id === o.id) ovEdit.box = b;
  }
}
function endOvTextEdit() {
  if (!ovEdit) return;
  const { id, fil, stk, before, ac, text0, pos0 } = ovEdit, o = P().overlays.find((x) => x.id === id), box = ovTextBox(id);
  ovEdit = null;
  ac.abort();
  fil.removeAttribute("contenteditable");
  for (const x of [fil, stk]) { x.style.whiteSpace = ""; x.style.cursor = ""; x.style.userSelect = ""; x.style.outline = ""; }
  fil._h = null;
  st.ovEls.get(id)?.classList.remove("typing");
  { const fr = $('[data-c="frame"]'); fr.scrollLeft = fr.scrollTop = 0; }
  if (o) {
    renderOverlays();
    const b = ovTextBox(id);
    if (o.text === text0) for (const [q, x, y] of pos0) { q.x = x; q.y = y; }
    else if (box && b) shiftOv(o, box, b);
  }
  if (snapshot() !== before) commit(before);
  refresh();
}
function beginOvTextEdit(id) {
  if (ovEdit?.id === id) return;
  const o = P().overlays.find((x) => x.id === id);
  if (o?.locked) return;
  const el = st.ovEls.get(id);
  if (!o || o.kind !== "text" || !el || st.playing) return;
  endOvTextEdit();
  st.sel = { type: "ov", id };
  const fil = el.querySelector(".tfil"), stk = el.querySelector(".tstk");
  const before = snapshot();
  const ac = new AbortController(), sg = { signal: ac.signal };
  const box0 = ovTextBox(id);
  ovEdit = { id, fil, stk, before, ac, text0: o.text, pos0: [o, ...(o.kf || [])].filter((q) => q.x != null).map((q) => [q, q.x, q.y]) };
  fil.textContent = o.text || "";
  const wrapPx = Number(o.wrap) > 0 ? o.wrap * frameRect().fw : 0;
  for (const x of [fil, stk]) { x.style.whiteSpace = "pre-wrap"; if (wrapPx) x.style.width = `${wrapPx}px`; }
  stk.textContent = o.text || "";
  Object.assign(fil.style, { cursor: "text", userSelect: "text", outline: "1px dashed #4f8bff" });
  try { fil.contentEditable = "plaintext-only"; } catch { }
  if (fil.contentEditable !== "plaintext-only") fil.contentEditable = "true";
  fil.spellcheck = false;
  // 打っている間は、動かさない端から画面の端までの幅で折り返して、全部見えるようにする
  if (!wrapPx) {
    const fr = frameRect(), cx = parseFloat(el.style.left) || 0, hw = (box0?.[0] || 0) / 2;
    const room = o.align === "center" ? 2 * Math.min(cx, fr.fw - cx) : o.align === "right" ? cx + hw : fr.fw - (cx - hw);
    el.style.setProperty("--typew", `${Math.round(clamp(room - 4, fr.fw * 0.3, fr.fw))}px`);
    el.classList.add("typing");
  }
  ovEdit.box = ovTextBox(id);
  if (box0 && ovEdit.box) shiftOv(o, box0, ovEdit.box);
  fil.addEventListener("input", () => {
    o.text = fil.textContent.replace(/\u00a0/g, " "); st.dirty = true; renderOverlays();
    const a = ovEdit?.box, b = ovTextBox(id); if (a && b) shiftOv(o, a, b); if (b && ovEdit) ovEdit.box = b;
  }, sg);
  fil.addEventListener("paste", (e) => { e.preventDefault(); document.execCommand("insertText", false, (e.clipboardData?.getData("text/plain") || "").replace(/\r\n?/g, "\n")); }, sg);
  fil.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Escape") { e.preventDefault(); endOvTextEdit(); } }, sg);
  fil.addEventListener("blur", () => setTimeout(() => { if (ovEdit?.fil === fil) endOvTextEdit(); }, 0), sg);
  fil.focus();
  const rg = document.createRange(); rg.selectNodeContents(fil);
  const sel = getSelection(); sel.removeAllRanges(); sel.addRange(rg);
}
const elBox = (el) => { const r = el.getBoundingClientRect(); return { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom }; };
function startOvDrag(e, id, mode) {
  e.stopPropagation();
  e.preventDefault();
  const o = P().overlays.find((x) => x.id === id);
  if (!o || o.locked) return;
  if ((e.shiftKey || e.ctrlKey || e.metaKey) && mode === "move") { toggleOv(id); refresh(); return; }
  if (VIDEO_WARP_ENABLED && (e.ctrlKey || e.metaKey) && (o.kind === "image" || o.kind === "video") && WARP_IDX[mode]) { startOvWarpDrag(e, o, mode); return; }
  expandGroupSel(id);
  if (st.msel.length > 1 && st.msel.includes(id)) { st.sel = { type: "ov", id }; startMultiOvDrag(e, id, mode); return; }
  st.msel = [];
  st.sel = { type: "ov", id };
  const r = frameRect();
  const tl = clamp(st.t - o.start, 0, o.end - o.start);
  const s0 = animState(o, AKEYS[kindKey("ov", o)], tl);
  const el = st.ovEls.get(id);
  const br = el.getBoundingClientRect();
  const before = snapshot();
  const box0 = elBox(el), lines = previewSnapLines(el), tb0 = [el.offsetWidth, el.offsetHeight];
  bboxDrag(e, {
    cx: br.left + br.width / 2, cy: br.top + br.height / 2, w: el.offsetWidth, h: el.offsetHeight, rot: s0.rot, handle: mode,
    onMove: (res, ev) => {
      if (!(o.kind === "text" && res.w != null)) res = previewSnap(res, ev, box0, lines, s0.rot);
      if (res.dx != null) setAnim("ov", o, { x: r3(dragPos(s0.x, res.dx / r.fw, br.width / (2 * r.fw))), y: r3(dragPos(s0.y, res.dy / r.fh, br.height / (2 * r.fh))) });
      else if (res.rot != null) setAnim("ov", o, { rot: res.rot });
      else if (o.kind === "text") {
        if (res.k != null) setAnim("ov", o, { size: r3(clamp(s0.size * res.k, 0.005, 1)), ...cShift(res, s0, r) });
        else if (res.w != null) {
          // つかんでいない側の辺と、上の辺は動かさない(箱の本当の大きさで計算する)
          o.wrap = Math.round(clamp(res.w / r.fw, 0.03, 2) * 1e6) / 1e6; renderOverlays(); const b = ovTextBox(id) || [res.w, tb0[1]], a = ((s0.rot || 0) * Math.PI) / 180, sx = res.c ? 0 : res.handle === "w" ? -1 : 1, dx = (sx * (b[0] - tb0[0])) / 2, dy = (b[1] - tb0[1]) / 2;
          setAnim("ov", o, { x: Math.round((s0.x + (dx * Math.cos(a) - dy * Math.sin(a)) / r.fw) * 1e6) / 1e6, y: Math.round((s0.y + (dx * Math.sin(a) + dy * Math.cos(a)) / r.fh) * 1e6) / 1e6 });
        }
      } else if (res.k != null) setAnim("ov", o, { w: r3(clamp(s0.w * res.k, 0.01, 4)), h: r3(clamp(s0.h * res.k, 0.01, 4)), ...cShift(res, s0, r) });
      else if (res.w != null) { o.keepAspect = false; setAnim("ov", o, { w: r3(clamp(res.w / r.fw, 0.01, 4)), ...cShift(res, s0, r) }); }
      else if (res.h != null) { o.keepAspect = false; setAnim("ov", o, { h: r3(clamp(res.h / r.fh, 0.01, 4)), ...cShift(res, s0, r) }); }
      renderOverlays();
      dragInspector();
    },
    onEnd: () => { showSnapGuides($('[data-c="stage"]'), null); if (snapshot() !== before) commit(before); refresh(); },
  });
  refresh();
}
function startMultiOvDrag(e, id, mode) {
  const list = selOvs();
  if (list.some((o) => o.locked)) return;
  const r = frameRect(), [W, H] = P().size;
  const s0 = new Map(list.map((o) => [o.id, animState(o, AKEYS[kindKey("ov", o)], clamp(st.t - o.start, 0, o.end - o.start))]));
  const els = list.map((o) => st.ovEls.get(o.id)).filter((x) => x && x.style.display !== "none");
  if (!els.length) return;
  const bs = els.map(elBox);
  const box0 = { x0: Math.min(...bs.map((b) => b.x0)), y0: Math.min(...bs.map((b) => b.y0)), x1: Math.max(...bs.map((b) => b.x1)), y1: Math.max(...bs.map((b) => b.y1)) };
  const fr = $('[data-c="frame"]').getBoundingClientRect();
  const ucx = ((box0.x0 + box0.x1) / 2 - fr.left) / r.fw, ucy = ((box0.y0 + box0.y1) / 2 - fr.top) / r.fh;
  const lines = previewSnapLines(new Set(els));
  const before = snapshot();
  void W; void H;
  bboxDrag(e, {
    cx: (box0.x0 + box0.x1) / 2, cy: (box0.y0 + box0.y1) / 2, w: box0.x1 - box0.x0, h: box0.y1 - box0.y0, rot: 0, handle: mode === "rot" ? "move" : mode,
    onMove: (res, ev) => {
      if (res.rot != null) return;
      res = previewSnap(res, ev, box0, lines, 0, true);
      let k = 1, dx = 0, dy = 0, mx = 0, my = 0;
      if (res.dx != null) { dx = res.dx / r.fw; dy = res.dy / r.fh; }
      else if (res.k != null) { k = res.k; mx = (res.dcx || 0) / r.fw; my = (res.dcy || 0) / r.fh; }
      else return;
      for (const o of list) {
        const a = s0.get(o.id);
        const vals = { x: r3(ucx + mx + (a.x - ucx) * k + dx), y: r3(ucy + my + (a.y - ucy) * k + dy) };
        if (k !== 1) { if (o.kind === "text") vals.size = r3(clamp(a.size * k, 0.005, 1)); else { vals.w = r3(clamp(a.w * k, 0.01, 4)); vals.h = r3(clamp(a.h * k, 0.01, 4)); } }
        setAnim("ov", o, vals);
      }
      renderOverlays();
      dragInspector();
    },
    onEnd: () => { showSnapGuides($('[data-c="stage"]'), null); if (snapshot() !== before) commit(before); refresh(); },
  });
}
function nudgeOvs(dx, dy) {
  const list = selOvs();
  if (!list.length) return false;
  if (list.some((o) => o.locked)) return true;
  const [W, H] = P().size;
  const now = Date.now();
  if (!st.nudge || now - st.nudge.at > 800) st.nudge = { before: snapshot() };
  st.nudge.at = now;
  for (const o of list) {
    const a = animState(o, AKEYS[kindKey("ov", o)], clamp(st.t - o.start, 0, o.end - o.start));
    setAnim("ov", o, { x: r6(a.x + dx / W), y: r6(a.y + dy / H) });
  }
  const b = st.nudge.before;
  clearTimeout(st.nudgeTimer);
  st.nudgeTimer = setTimeout(() => { if (st.nudge?.before === b) { commit(b); st.nudge = null; refresh(true); } }, 800);
  renderOverlays();
  renderInspector();
  st.dirty = true;
  return true;
}
function startClipDrag(e) {
  const at = clipAt(st.t);
  if (!at || st.cropMode || !(st.sel?.type === "clip" && st.sel.id === at.c.id)) return;
  const c = at.c, r = frameRect(), mode = e.target.dataset?.h || "move";
  if (c.locked) return;
  const s0 = animState(c, AKEYS.clip, st.t - at.s);
  const win = $('[data-c="win"]');
  const br = win.getBoundingClientRect();
  const before = snapshot();
  const box0 = elBox(win), lines = previewSnapLines(win);
  bboxDrag(e, {
    cx: br.left + br.width / 2, cy: br.top + br.height / 2, w: win.offsetWidth, h: win.offsetHeight, rot: s0.rot, handle: mode,
    onMove: (res, ev) => {
      res = previewSnap(res, ev, box0, lines, s0.rot);
      if (res.dx != null) setAnim("clip", c, { x: r3(dragPos(s0.x, res.dx / r.fw, br.width / (2 * r.fw))), y: r3(dragPos(s0.y, res.dy / r.fh, br.height / (2 * r.fh))) });
      else if (res.rot != null) setAnim("clip", c, { rot: res.rot });
      else if (res.k != null) setAnim("clip", c, { s: r3(clamp(s0.s * res.k, 0.05, 8)), ...cShift(res, s0, r) });
      placeMain();
      dragInspector();
    },
    onEnd: () => { showSnapGuides($('[data-c="stage"]'), null); if (snapshot() !== before) commit(before); refresh(); },
  });
}

function syncMain(hard) {
  const at = P().clips.length && st.t <= total() + 1e-6 ? clipAt(st.t) : null;
  const v = vmain();
  if (!at) { if (!v.paused) v.pause(); placeMain(null); return; }
  if (st.cur !== at.i) {
    st.cur = at.i;
    const url = viewUrl(at.c.src);
    if (v.dataset.src !== url) { v.dataset.src = url; v.src = url; }
    hard = true;
  }
  v.muted = true;
  v.playbackRate = spd(at.c);
  if (v.readyState >= 1 && (hard || Math.abs(v.currentTime - at.local) > 0.25)) v.currentTime = at.local;
  if (st.playing && v.paused && v.readyState >= 1) v.play().catch(() => {});
  if (!st.playing && !v.paused) v.pause();
  placeMain(at);
}
function fxVoice(C) {
  const node = C.createScriptProcessor(1024, 2, 2), N = 512, H = 128;
  const win = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
  const ch = [0, 1].map(() => ({ in: new Float32Array(N), out: new Float32Array(N), ready: new Float32Array(H) }));
  const re = new Float32Array(N), im = new Float32Array(N);
  const fft = () => {
    for (let i = 1, j = 0; i < N; i++) {
      let b = N >> 1;
      for (; j & b; b >>= 1) j ^= b;
      j |= b;
      if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
    }
    for (let len = 2; len <= N; len <<= 1) for (let i = 0; i < N; i += len) for (let k = 0; k < len / 2; k++) {
      const a = -2 * Math.PI * k / len, c = Math.cos(a), s = Math.sin(a), p = i + k, q = p + len / 2;
      const x = re[q] * c - im[q] * s, y = re[q] * s + im[q] * c;
      re[q] = re[p] - x; im[q] = im[p] - y; re[p] += x; im[p] += y;
    }
  };
  let n = 0, vs = null;
  node.pitch = 0; node.formant = 0; node.keep = true; node.robot = false;
  node.onaudioprocess = (ev) => {
    const src = [0, 1].map((c) => ev.inputBuffer.getChannelData(c)), dst = [0, 1].map((c) => ev.outputBuffer.getChannelData(c));
    if (node.pitch || node.formant) (vs ||= new VoiceStream(C.sampleRate)).push(src[0], src[1], dst[0], dst[1], node.pitch, node.formant, node.keep);
    else { vs = null; dst[0].set(src[0]); dst[1].set(src[1]); }
    if (!node.robot) return;
    for (let i = 0; i < src[0].length; i++) {
      for (let c = 0; c < 2; c++) {
        const b = ch[c];
        b.in[N - H + n] = dst[c][i];
        dst[c][i] = b.ready[n];
      }
      if (++n < H) continue;
      n = 0;
      for (const b of ch) {
        for (let k = 0; k < N; k++) { re[k] = b.in[k] * win[k]; im[k] = 0; }
        fft();
        for (let k = 0; k < N; k++) { re[k] = Math.hypot(re[k], im[k]); im[k] = 0; }
        fft();
        for (let k = 0; k < N; k++) b.out[k] += re[k] / N * win[k] / 1.5;
        b.ready.set(b.out.subarray(0, H));
        b.out.copyWithin(0, H); b.out.fill(0, N - H);
        b.in.copyWithin(0, H);
      }
    }
  };
  return node;
}
const VOL_FIXED = (() => { const a = new Audio(); a.volume = 0.5; return a.volume !== 0.5; })();
const EQ_FREQ = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
// 声の感じ: [キー, 名前, 高さ(半音), トーン(半音)]
const VOICES = [["up", "声を高くする", 1, 0.5], ["down", "声を低くする", -1, -0.5], ["", "そのまま", 0, 0], ["thin", "高く細い声", 3, 2], ["deep", "低く太い声", -4, -3], ["gas", "ヘリウムガスの声", 0, 7], ["giant", "巨人の声", -9, -7]];
const EQ_PRESETS = [
  ["flat", "フラット", [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]], ["bass", "低音を強く", [7, 6, 5, 3, 1, 0, 0, 0, 0, 0]],
  ["treble", "高音を強く", [0, 0, 0, 0, 0, 1, 3, 5, 6, 7]], ["vocal", "声を聞きやすく", [-3, -2, -1, 1, 3, 4, 4, 2, 0, -1]],
  ["loud", "ドンシャリ", [6, 5, 3, 0, -2, -2, 0, 3, 5, 6]], ["soft", "やわらかく", [2, 2, 1, 0, 0, -1, -2, -3, -4, -5]],
];
let userEq = null, userEqTimer = 0;
api.fetchApi("/cca_generator/videoedit_eq").then((r) => r.json()).then((j) => { userEq ||= j.custom || null; }).catch(() => {});
function saveUserEq(custom) {
  userEq = custom;
  clearTimeout(userEqTimer);
  userEqTimer = setTimeout(() => api.fetchApi("/cca_generator/videoedit_eq", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ custom: userEq }) }).catch((e) => console.warn(e)), 400);
}
function auFx(el, fx, g = 1, k = 1) {
  const on = VOL_FIXED || g > 1 || (fx && (fx.norm || fx.reverb || fx.echo || fx.bass || fx.treble || fx.tone || fx.pitch || fx.formant || EQ_FREQ.some((_, i) => fx["eq" + i])));
  if (!on && !el._fx) return;
  try {
    const C = (st.actx ||= new AudioContext({ sampleRate: 48000 }));
    if (C.state === "suspended") C.resume().catch(() => {});
    let n = el._fx;
    if (!n) {
      const src = C.createMediaElementSource(el), bass = C.createBiquadFilter(), treb = C.createBiquadFilter(), hp = C.createBiquadFilter(), lp = C.createBiquadFilter(), dry = C.createGain(), out = C.createGain(), px = fxVoice(C);
      bass.type = "lowshelf"; bass.frequency.value = 200; treb.type = "highshelf"; treb.frequency.value = 3000; hp.type = "highpass"; lp.type = "lowpass";
      const dl = C.createDelay(2), fb = C.createGain(), ew = C.createGain(), cv = C.createConvolver(), rw = C.createGain(), wave = reverbIr(C.sampleRate), ir = C.createBuffer(2, wave[0].length, C.sampleRate);
      ir.copyToChannel(wave[0], 0); ir.copyToChannel(wave[1], 1);
      cv.normalize = false; cv.buffer = ir; dl.delayTime.value = 0.35;
      const eq = EQ_FREQ.map((hz, i) => { const q = C.createBiquadFilter(); q.type = i === 0 ? "lowshelf" : i === 9 ? "highshelf" : "peaking"; q.frequency.value = hz; q.Q.value = 1.1; return q; });
      for (let i = 0; i < 9; i++) eq[i].connect(eq[i + 1]);
      src.connect(px); px.connect(eq[0]); eq[9].connect(bass); bass.connect(treb); treb.connect(hp); hp.connect(lp); lp.connect(dry); dry.connect(out);
      lp.connect(dl); dl.connect(fb); fb.connect(dl); dl.connect(ew); ew.connect(out); lp.connect(cv); cv.connect(rw); rw.connect(out); out.connect(C.destination);
      n = el._fx = { eq, px, bass, treb, hp, lp, fb, ew, rw, out };
    }
    const f = fx || {}, tone = f.tone || "";
    n.px.pitch = clamp(+f.pitch || 0, -24, 24); n.px.formant = clamp(+f.formant || 0, -12, 12); n.px.keep = f.vkeep !== false; n.px.robot = tone === "robot";
    n.eq.forEach((q, i) => { q.gain.value = clamp(+f["eq" + i] || 0, -12, 12); });
    n.bass.gain.value = +f.bass || 0; n.treb.gain.value = +f.treble || 0;
    n.hp.frequency.value = tone === "phone" ? 400 : tone === "radio" ? 250 : 10;
    n.lp.frequency.value = tone === "phone" ? 3200 : tone === "radio" ? 5000 : tone === "muffle" ? 700 : 22000;
    const e = (+f.echo || 0) / 100, r = (+f.reverb || 0) / 100;
    n.fb.gain.value = e * 0.45; n.ew.gain.value = e * 0.6; n.rw.gain.value = r * 0.8; n.out.gain.value = (VOL_FIXED ? g : Math.max(1, g)) * k;
  } catch {}
}
// mp3 は途中から鳴らすと位置がずれるので、全体を読み込んで WAV にしてから鳴らす
const wavUrls = new Map();
function toWav(b) {
  const ch = Math.min(2, b.numberOfChannels), n = b.length, v = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const tag = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  tag(0, "RIFF"); v.setUint32(4, 36 + n * ch * 2, true); tag(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true);
  v.setUint32(24, b.sampleRate, true); v.setUint32(28, b.sampleRate * ch * 2, true); v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true); tag(36, "data"); v.setUint32(40, n * ch * 2, true);
  for (let c = 0; c < ch; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) v.setInt16(44 + (i * ch + c) * 2, clamp(d[i], -1, 1) * 32767, true); }
  return URL.createObjectURL(new Blob([v.buffer], { type: "audio/wav" }));
}
function setAudioSrc(el, url, name) {
  let e = wavUrls.get(url);
  if (!e) {
    e = { url: /\.mp3(\s*\[\w+\])?$/i.test(String(name)) ? null : url };
    wavUrls.set(url, e);
    if (!e.url) fetch(url).then((r) => r.arrayBuffer()).then((buf) => new OfflineAudioContext(2, 1, 48000).decodeAudioData(buf))
      .then((b) => { e.url = toWav(b); }).catch(() => { e.url = url; });
  }
  const src = e.url || url;
  if (el.dataset.src !== src) { el.dataset.src = src; el.src = src; }
}
function syncAudio(hard) {
  const alive = new Set();
  for (const a of P().audios || []) {
    alive.add(a.id);
    let el = st.auEls.get(a.id);
    if (!el) { el = new Audio(); el.preload = "auto"; st.auEls.set(a.id, el); }
    setAudioSrc(el, viewUrl(a.src), a.src);
    const v = audioView(a), len = audioLen(a);
    const on = st.playing && st.t >= v.start && st.t < v.start + len;
    el._on = on;
    if (!on) { if (!el.paused && !el.muted) el.pause(); continue; }
    let g = a.mute ? 0 : clamp(volAt(a, st.t - v.start), 0, 4);
    if (a.fadeIn > 0) g *= clamp((st.t - v.start) / a.fadeIn, 0, 1);
    if (a.fadeOut > 0) g *= clamp((v.start + len - st.t) / a.fadeOut, 0, 1);
    el.volume = Math.min(1, g);
    el.playbackRate = clamp(v.speed, 0.0625, 16);
    el.preservesPitch = a.keepPitch !== false;
    auFx(el, a.fx, g, normGain(viewUrl(a.src), v.in, v.out, a.fx));
    const want = v.in + (st.t - v.start) * v.speed;
    if (el.readyState >= 1 && (hard || Math.abs(el.currentTime - want) > 0.25)) el.currentTime = want;
    if (el.paused) el.play().catch(() => {});
  }
  for (const [id, el] of st.auEls) if (!alive.has(id)) { el.pause(); st.auEls.delete(id); }
}
function syncAll(hard) {
  syncMain(hard);
  renderOverlays();
  syncAudio(hard);
}
function seek(t) {
  st.t = clamp(t, 0, total());
  if (st.playing) st.clock = { t0: performance.now(), s0: st.t };
  syncAll(true);
  drawPlayhead();
  syncInspectorAnim();
  updateMeter();
  const a = st.sel?.type === "au" ? findSel() : null;
  const ve = a?.vkf?.length ? $('[data-c="insp"]').querySelector('[data-k="volume"]') : null;
  if (ve && ve !== document.activeElement) ve.value = r3(volAt(a, st.t - audioView(a).start) * 100);
}
function syncInspectorAnim() {
  const s = findSel();
  if (!s?.kf?.length || !ui) return;
  for (const el of $('[data-c="insp"]').querySelectorAll("[data-k]")) if (el !== document.activeElement && ANIM_ALL.has(el.dataset.k)) setField(el, s);
  for (const n of $('[data-c="insp"]').querySelectorAll(".kfnote")) n.textContent = n.closest('[data-sec="adj"]') ? T("◆ キーフレームがあります。補正を変えると再生位置({0})のキーフレームに入り、キーフレームの間でなめらかに変わります。", fmt(st.t))
    : T("◆ キーフレームがあります。ここで変えると再生位置({0})のキーフレームに入ります。", fmt(st.t));
  const ab = $('[data-c="insp"]').querySelector('[data-sec="adj"]');
  if (ab && adjKfOn(s)) syncAdjPanel(ab, adjView(s).adj);
  syncKfList(s);
}
function play() {
  if (!P().clips.length && !P().overlays.length && !(P().audios || []).length) return;
  if (st.t >= total() - 0.02) st.t = 0;
  finishCrop();
  st.playing = true;
  st.clock = { t0: performance.now(), s0: st.t };
  $('[data-c="play"]').textContent = "⏸ 停止";
  syncAll(true);
  for (const el of st.auEls.values()) if (!el._ok && el.paused) { el._ok = true; el.muted = true; el.play().then(() => { if (!el._on) el.pause(); el.muted = false; }).catch(() => { el.muted = false; }); }
  requestAnimationFrame(tick);
}
function pause() {
  // 止めた位置は、聞こえていた音の位置にする(ここで分割するとずれないように)
  const h = st.playing ? heardTime() : null;
  if (h !== null) { st.t = clamp(h, 0, total()); drawPlayhead(); }
  st.playing = false;
  vmain().pause();
  for (const el of st.ovEls.values()) el.querySelector("video")?.pause();
  for (const el of st.auEls.values()) el.pause();
  $('[data-c="play"]').textContent = "▶ 再生";
}
// 実際に鳴っている音の時刻(鳴っている音が無ければ null)
function heardTime() {
  for (const a of P().audios || []) {
    const el = st.auEls.get(a.id);
    if (!el || el.paused || el.seeking || el.muted || el.readyState < 3 || a.mute) continue;
    const v = audioView(a), t = v.start + (el.currentTime - v.in) / v.speed;
    if (st.t >= v.start && st.t < v.start + audioLen(a) && Math.abs(t - st.t) < 0.35) return t;
  }
  return null;
}
function tick() {
  if (!st.playing) return;
  st.t = st.clock.s0 + (performance.now() - st.clock.t0) / 1000;
  // 再生位置の線を音に合わせる(音のほうは動かさない)
  const h = heardTime();
  if (h !== null) { const d = (h - st.t) * 0.2; st.clock.s0 += d; st.t += d; }
  if (st.t >= total()) {
    st.t = total();
    pause();
    syncAll(true);
    drawPlayhead();
    return;
  }
  syncAll(false);
  drawPlayhead();
  updateMeter();
  requestAnimationFrame(tick);
}

function renderTimeline() {
  const aus = P().audios || [];
  const D = Math.max(total(), ...P().overlays.map((o) => o.end), ...aus.map((a) => audioView(a).start + audioLen(a)), 1);
  const width = Math.max($('[data-c="tl"]').clientWidth - 4, Math.ceil(D * st.pxs) + 80 + GUT);
  const tlin = $('[data-c="tlin"]');
  tlin.style.width = `${width}px`;
  const step = st.pxs >= 120 ? 0.5 : st.pxs >= 40 ? 1 : st.pxs >= 15 ? 5 : 10;
  let ru = "";
  for (let s = 0; s <= D + step; s += step) ru += `<i style="left:${GUT + s * st.pxs}px"></i>${Math.abs(s - Math.round(s)) < 1e-6 ? `<span style="left:${GUT + s * st.pxs}px">${fmt(s).replace(/\.0$/, "")}</span>` : ""}`;
  $('[data-c="ruler"]').innerHTML = ru;
  const ss = starts();
  const deco = (it, len) => {
    let h = "";
    for (const k of it.kf || []) if (k.t >= -1e-6 && k.t <= len + 1e-6) h += `<i class="kfm" style="left:${k.t * st.pxs}px"></i>`;
    if (it.tin?.type) h += `<i class="trm l" style="width:${Math.min(len, Math.max(...trList(it.tin).map((x) => Number(x.dur) || 0.5), 0)) * st.pxs}px"></i>`;
    if (it.tout?.type) h += `<i class="trm r" style="width:${Math.min(len, Math.max(...trList(it.tout).map((x) => Number(x.dur) || 0.5), 0)) * st.pxs}px"></i>`;
    if (it.loop?.type) h += `<i class="lpm" title="${esc(T("ずっと動かす: {0}", loopList(it.loop).map((x) => T(LOOP_NAMES[x.type])).join("・")))}">∿</i>`;
    return h;
  };
  const lockedOf = (type, id) => !!(type === "clip" ? P().clips.find((c) => c.id === id) : type === "au" ? (P().audios || []).find((a) => a.id === id) : P().overlays.find((o) => o.id === id))?.locked;
  const hiddenOf = (type, id) => type === "ov" && !!P().overlays.find((o) => o.id === id)?.hidden;
  const gno = new Map([...new Set(P().overlays.map((o) => o.gid).filter(Boolean))].map((g, i) => [g, i + 1]));
  const gtag = (o) => (o.gid ? `<span class="gl" style="--g:${(gno.get(o.gid) * 67) % 360}"></span><b class="gtag">⛓${gno.get(o.gid)}</b> ` : "");
  const blk = (cls, id, type, left, w, label, title, extra = "", pre = "") => `<div class="blk ${cls} ${(st.sel?.type === type && st.sel.id === id) || (type === "ov" && st.msel.includes(id)) ? "sel" : ""} ${hiddenOf(type, id) ? "hid" : ""}" data-type="${type}" data-id="${id}"
    style="left:${GUT + left}px;width:${Math.max(6, w)}px" title="${esc(title)}">${extra}<div class="eh l" data-edge="l"></div>${hiddenOf(type, id) ? `[${esc(T("非表示中"))}] ` : ""}${lockedOf(type, id) ? `[${esc(T("ロック中"))}] ` : ""}${pre}${esc(label)}<div class="eh r" data-edge="r"></div></div>`;
  let rows = "";
  for (let i = aus.length - 1; i >= 0; i--) {
    const a = aus[i], v = audioView(a), len = audioLen(a);
    const label = `${a.mute || !(a.volume > 0) ? "🔇" : "🔊"} ${a.link != null ? "🔗 " : ""}${a.name}${v.speed !== 1 ? ` ${Math.round(v.speed * 100)}%` : ""}`;
    const fades = (a.fadeIn > 0 ? `<i class="trm l" style="width:${Math.min(len, a.fadeIn) * st.pxs}px"></i>` : "") + (a.fadeOut > 0 ? `<i class="trm r" style="width:${Math.min(len, a.fadeOut) * st.pxs}px"></i>` : "");
    rows += `<div class="trow" data-row="au" data-i="${i}"><span class="lab" title="音声">音声</span>${blk(`audio${a.link != null ? " linked" : ""}`, a.id, "au", v.start * st.pxs, len * st.pxs, label,
      a.link != null ? `${a.name}(${T("動画とつながっています。切り離すと別に動かせます")})` : a.name, `<canvas class="wv" data-id="${a.id}"></canvas>${fades}${(a.vkf || []).filter((q) => q.t <= len + 1e-6).map((q) => `<i class="kfm" style="left:${q.t * st.pxs}px"></i>`).join("")}`)}</div>`;
  }
  void ss;
  const labelOf = (o) => `${o.kind === "text" ? `T ${o.text}` : o.kind === "mosaic" ? `▦ ${T("モザイク")}` : o.kind === "shape" ? `◆ ${o.name || T("図形")}` : `${o.kind === "image" ? "🖼" : "🎞"} ${o.name}`}${o.kind === "video" ? ` (${(o.end - o.start).toFixed(1)}s${spd(o) !== 1 ? ` ${pctOf(o)}` : ""})` : ""}`;
  rows += `<div class="trow zero" data-row="ov0"><span class="lab" title="${esc(T("ここへ動かすと、いちばん下の新しい段になります"))}">0</span></div>`;
  for (let r = 0, n = rowCount(); r < n; r++) {
    const items = P().overlays.filter((o) => rowOf(o) === r);
    rows += `<div class="trow" data-row="ov" data-r="${r}"><span class="lab" title="${esc(T("{0} 段目(上の段ほど手前に重なります)", r + 1))}">${r + 1}</span>${items.map((o) => blk(o.kind, o.id, "ov", o.start * st.pxs, (o.end - o.start) * st.pxs, labelOf(o), labelOf(o), deco(o, o.end - o.start), gtag(o))).join("")}</div>`;
  }
  $('[data-c="rows"]').innerHTML = rows;
  drawGroupFrames();
  drawWaves();
  drawPlayhead();
}
function drawPlayhead() {
  const x = GUT + st.t * st.pxs, box = $('[data-c="tl"]');
  $('[data-c="ph"]').style.left = `${x}px`;
  if (st.playing && st.follow && (x > box.scrollLeft + box.clientWidth - 40 || x < box.scrollLeft + GUT)) box.scrollLeft = Math.max(0, x - GUT - 20);
  $('[data-c="time"]').textContent = `${fmt(st.t)} / ${fmt(total())}`;
}
function timelineTarget(cx, cy) {
  const base = $('[data-c="tlin"]').getBoundingClientRect();
  const t = Math.max(0, (cx - base.left - GUT) / st.pxs);
  const rowEls = [...$('[data-c="rows"]').querySelectorAll('[data-row="ov"]')];
  const z = $('[data-c="rows"]').querySelector('[data-row="ov0"]')?.getBoundingClientRect();
  if (z && cy >= z.top && cy < z.bottom - 1) return { mode: "row", r: 0, newRow: true, bottom: true, t, y: (z.top + z.bottom) / 2 - base.top };
  const r0 = z || rowEls.find((e) => e.dataset.r === "0")?.getBoundingClientRect();
  if (r0 && cy >= r0.bottom - 1) {
    const tlb = $('[data-c="tl"]').getBoundingClientRect();
    return { mode: "audio", t, y0: r0.bottom - base.top, y1: Math.max(r0.bottom + 20, tlb.bottom) - base.top };
  }
  for (const e of rowEls) {
    const b = e.getBoundingClientRect();
    if (cy >= b.top && cy < b.bottom) return { mode: "row", r: Number(e.dataset.r), t, y0: b.top - base.top, y1: b.bottom - base.top };
  }
  const top = Math.min(...rowEls.map((e) => e.getBoundingClientRect().top));
  return { mode: "row", r: rowCount(), newRow: true, t, y: (Number.isFinite(top) ? top : base.top) - base.top };
}
function showMark(tg, label, bad = false) {
  const m = $('[data-c="dmark"]');
  const v = m.querySelector(".v"), h = m.querySelector(".h"), lb = m.querySelector(".lb");
  m.classList.add("on");
  m.classList.toggle("bad", bad);
  const x = GUT + tg.t * st.pxs;
  if (tg.mode === "clip" || tg.mode === "audio" || (tg.mode === "row" && !tg.newRow)) {
    Object.assign(v.style, { display: "", left: `${x}px`, top: `${tg.y0}px`, height: `${tg.y1 - tg.y0}px` });
    h.style.display = "none";
    Object.assign(lb.style, { left: `${x + 6}px`, top: `${tg.y0 - 20}px` });
  } else {
    const w = $('[data-c="tlin"]').clientWidth;
    Object.assign(h.style, { display: "", left: `${GUT}px`, top: `${tg.y}px`, width: `${Math.max(0, w - GUT)}px` });
    Object.assign(v.style, { display: "", left: `${x}px`, top: `${tg.y - 12}px`, height: "24px" });
    Object.assign(lb.style, { left: `${x + 6}px`, top: `${tg.y - 21}px` });
  }
  lb.textContent = T(label);
}
function hideMark() { $('[data-c="dmark"]').classList.remove("on"); }
const SNAP_PX = 8;
function snapPoints(skip) {
  const pts = [0, st.t];
  let t = 0, moving = false;
  for (const c of P().clips) {
    pts.push(t);
    if (c === skip) { moving = true; break; }
    t += lenOf(c);
  }
  if (!moving) pts.push(t);
  for (const o of P().overlays) if (o !== skip) pts.push(o.start, o.end);
  for (const a of P().audios || []) if (a !== skip && a.link == null) { const v = audioView(a); pts.push(v.start, v.start + audioLen(a)); }
  return pts;
}
function snapShift(times, skip, ev) {
  if (!st.snap || ev?.altKey) { showSnap(null); return 0; }
  const lim = SNAP_PX / st.pxs;
  let best = null;
  for (const p of snapPoints(skip)) for (const t of times) {
    const d = p - t;
    if (Math.abs(d) <= lim && (best === null || Math.abs(d) < Math.abs(best.d))) best = { d, p };
  }
  showSnap(best ? best.p : null);
  if (best) return best.d;
  const t0 = times[0];
  const g = st.pxs >= 100 ? 100 : 10;
  return Number.isFinite(t0) ? Math.round(t0 * g) / g - t0 : 0;
}
function showSnap(t) {
  const el = $('[data-c="snapl"]');
  el.classList.toggle("on", t !== null);
  if (t !== null) el.style.left = `${GUT + t * st.pxs}px`;
}
function layerTarget(ev, type, item) {
  if (type !== "ov") return null;
  const tg = timelineTarget(ev.clientX, ev.clientY);
  if (tg.mode !== "row" || (!tg.newRow && tg.r === rowOf(item))) return null;
  if (tg.bottom && P().overlays.every((o) => o === item || rowOf(o) > rowOf(item))) return null;
  return { ...tg, t: item.start, label: tg.bottom ? T("いちばん下の新しい段へ") : tg.newRow ? T("新しい段(いちばん手前)へ") : T("{0} 段目へ", tg.r + 1) };
}
function applyLayer(type, item, tg) {
  if (tg.bad) { ctx.notify(tg.bad, "error"); return; }
  if (type !== "ov" || tg.mode !== "row") return;
  if (tg.bottom) { for (const o of P().overlays) o.row = rowOf(o) + 1; item.row = 0; }
  else item.row = tg.newRow ? rowCount() : tg.r;
  normRows();
}
function startBlockDrag(e) {
  const b = e.target.closest(".blk");
  if (!b || e.isPrimary === false) return;
  e.preventDefault();
  const type = b.dataset.type, id = Number(b.dataset.id), edge = e.target.dataset.edge || "";
  if (type === "ov" && (e.shiftKey || e.ctrlKey || e.metaKey) && !edge) { toggleOv(id); refresh(); return; }
  if (type === "ov") expandGroupSel(id);
  const group = type === "ov" && !edge && st.msel.length > 1 && st.msel.includes(id) ? selOvs() : null;
  const gOf = P().overlays.find((x) => x.id === id)?.gid, grpOnly = !!gOf && selOvs().every((x) => x.gid === gOf);
  const egroup = type === "ov" && edge && !grpOnly && st.msel.length > 1 && st.msel.includes(id) ? selOvs() : null;
  if (!group && !egroup) st.msel = [];
  finishCrop();
  st.sel = { type, id };
  const before = snapshot(), head0 = headAt();
  const x0 = e.clientX, y0 = e.clientY;
  const item = type === "clip" ? P().clips.find((c) => c.id === id) : type === "au" ? P().audios.find((a) => a.id === id) : P().overlays.find((o) => o.id === id);
  if (type === "au" && item.link != null) { refresh(); return; }
  if (item.locked || group?.some((o) => o.locked) || egroup?.some((o) => o.locked)) { refresh(); return; }
  const eorig = egroup ? new Map(egroup.map((o) => [o.id, { start: o.start, end: o.end, in: o.in, speed: spd(o) }])) : null;
  const orig = { ...item };
  const order = type === "clip" ? [...P().clips] : null;
  const start0 = type === "clip" ? starts()[P().clips.indexOf(item)] : item.start;
  const sp = spd(item);
  const stretch = !!edge && (st.stretch || e.shiftKey) && (type === "clip" || type === "au" || item.kind === "video") && !egroup;
  let moved = false, tg = null;
  const move = (ev) => {
    const dt = (ev.clientX - x0) / st.pxs;
    if (Math.abs(ev.clientX - x0) > 2 || Math.abs(ev.clientY - y0) > 6) moved = true;
    if (!moved) return;
    if (stretch) {
      const src = type === "ov" ? (orig.end - orig.start) * sp : orig.out - orig.in;
      const L0 = src / sp, Lmin = src / 16, Lmax = src / 0.05;
      const s0 = type === "clip" ? start0 : orig.start;
      let L, st0 = s0;
      if (edge === "r" || type === "clip") {
        L = clamp(L0 + (edge === "r" ? dt : -dt), Lmin, Lmax);
        L = clamp(L + snapShift([s0 + L], item, ev), Lmin, Lmax);
      } else {
        let a = clamp(s0 + dt, s0 + L0 - Lmax, s0 + L0 - Lmin);
        a = Math.max(0, a + snapShift([a], item, ev));
        st0 = Math.min(a, s0 + L0 - Lmin);
        L = s0 + L0 - st0;
      }
      item.speed = r3(clamp(src / L, 0.05, 16));
      if (type === "ov") { item.start = r3(st0); item.end = r3(st0 + src / spd(item)); }
      else if (type === "au") item.start = r3(Math.max(0, st0));
      showStretch(ev, item);
      renderTimeline();
      renderOverlays();
      dragInspector();
      return;
    }
    tg = edge || type === "au" || group ? null : layerTarget(ev, type, item);
    if (tg && type === "clip" && tg.mode === "ov" && !tg.bad) tg.t = Math.max(0, tg.t + snapShift([tg.t], null, ev));
    if (type === "clip") {
      if (tg) P().clips = [...order];
      else if (edge === "l") {
        let inn = clamp(orig.in + dt * sp, 0, orig.out - MIN_LEN * sp);
        inn = clamp(inn - snapShift([start0 + (orig.out - inn) / sp], item, ev) * sp, 0, orig.out - MIN_LEN * sp);
        item.in = r3(inn);
      } else if (edge === "r") {
        let out = clamp(orig.out + dt * sp, orig.in + MIN_LEN * sp, item.dur);
        out = clamp(out + snapShift([start0 + (out - orig.in) / sp], item, ev) * sp, orig.in + MIN_LEN * sp, item.dur);
        item.out = r3(out);
      } else {
        showSnap(null);
        P().clips = [...order];
        const cs = P().clips;
        const from = cs.indexOf(item);
        const ss = starts();
        const center = ss[from] + lenOf(item) / 2 + dt;
        let to = 0;
        for (let k = 0; k < cs.length; k++) if (k !== from && center > ss[k] + lenOf(cs[k]) / 2) to++;
        if (to !== from) { cs.splice(from, 1); cs.splice(to, 0, item); }
      }
    } else if (type === "au") {
      const len = (orig.out - orig.in) / sp;
      if (edge === "l") {
        let d = clamp(dt, -orig.in / sp, len - MIN_LEN);
        d += snapShift([orig.start + d], item, ev);
        d = clamp(d, -orig.in / sp, len - MIN_LEN);
        item.start = r3(Math.max(0, orig.start + d)); item.in = r3(orig.in + d * sp);
      } else if (edge === "r") {
        let out = clamp(orig.out + dt * sp, orig.in + MIN_LEN * sp, item.dur || orig.out);
        out = clamp(out + snapShift([orig.start + (out - orig.in) / sp], item, ev) * sp, orig.in + MIN_LEN * sp, item.dur || orig.out);
        item.out = r3(out);
      } else {
        let a = Math.max(0, orig.start + dt);
        a = Math.max(0, a + snapShift([a, a + len], item, ev));
        item.start = r3(a);
      }
    } else if (egroup && (st.stretch || ev.shiftKey || e.shiftKey)) {
      const v = (edge === "l" ? orig.start : orig.end) + dt;
      let d = v + snapShift([v], item, ev) - (edge === "l" ? orig.start : orig.end);
      for (const o of egroup) {
        const o0 = eorig.get(o.id), L0 = o0.end - o0.start;
        const src = o.kind === "video" ? L0 * o0.speed : 0;
        const lo = o.kind === "video" ? Math.max(MIN_LEN, src / 16) : MIN_LEN, hi = o.kind === "video" ? src / 0.05 : Infinity;
        if (edge === "l") d = clamp(d, Math.max(-o0.start, L0 - hi), L0 - lo); else d = clamp(d, lo - L0, hi - L0);
      }
      for (const o of egroup) {
        const o0 = eorig.get(o.id), L0 = o0.end - o0.start, L = edge === "l" ? L0 - d : L0 + d;
        if (edge === "l") o.start = r3(o0.start + d); else o.end = r3(o0.end + d);
        if (o.kind === "video") { o.speed = r3(clamp((L0 * o0.speed) / Math.max(1e-6, L), 0.05, 16)); o.end = r3(o.start + (L0 * o0.speed) / o.speed); }
      }
      showStretch(ev, item);
    } else if (egroup) {
      const v = (edge === "l" ? orig.start : orig.end) + dt;
      let d = v + snapShift([v], item, ev) - (edge === "l" ? orig.start : orig.end);
      for (const o of egroup) {
        const o0 = eorig.get(o.id), sp = spd(o);
        if (edge === "l") d = Math.max(d, -o0.start, o.kind === "video" ? -(o0.in || 0) / sp : -Infinity);
        d = edge === "l" ? Math.min(d, o0.end - MIN_LEN - o0.start) : Math.max(d, o0.start + MIN_LEN - o0.end);
      }
      for (const o of egroup) {
        const o0 = eorig.get(o.id);
        if (edge === "l") {
          o.start = r3(o0.start + d);
          if (o.kind === "video") o.in = r3(Math.max(0, (o0.in || 0) + d * spd(o)));
        } else o.end = r3(o0.end + d);
      }
    } else {
      if (edge === "l") {
        const v = orig.start + dt;
        let ns = clamp(v + snapShift([v], item, ev), 0, orig.end - MIN_LEN);
        if (item.kind === "video") {
          const sp = spd(item);
          ns = Math.max(ns, orig.start - (orig.in || 0) / sp);
          item.in = r3(Math.max(0, (orig.in || 0) + (ns - orig.start) * sp));
        }
        item.start = r3(ns);
      } else if (edge === "r") {
        const v = orig.end + dt;
        item.end = r3(Math.max(orig.start + MIN_LEN, v + snapShift([v], item, ev)));
      } else if (group) {
        if (!st.gorig) st.gorig = new Map(group.map((o) => [o.id, [o.start, o.end]]));
        const minS = Math.min(...group.map((o) => st.gorig.get(o.id)[0]));
        let d = Math.max(-minS, dt);
        d += snapShift([orig.start + d, orig.end + d], item, ev);
        d = Math.max(-minS, d);
        for (const o of group) { const [a0, a1] = st.gorig.get(o.id); o.start = r3(a0 + d); o.end = r3(a1 + d); }
      } else {
        const d = orig.end - orig.start;
        let a = Math.max(0, orig.start + dt);
        a = Math.max(0, a + snapShift([a, a + d], item, ev));
        item.start = r3(a); item.end = r3(a + d);
      }
    }
    renderTimeline();
    renderOverlays();
    dragInspector();
    if (tg) showMark(tg, tg.bad || tg.label, !!tg.bad); else hideMark();
  };
  const up = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    hideMark();
    showSnap(null);
    $('[data-c="dhint"]').classList.remove("stretch");
    st.gorig = null;
    if (tg && !group) applyLayer(type, item, tg);
    if (edge === "l" && (item.kind === "video" || item.link != null)) packHead(head0);
    commit(before);
    st.cur = -1;
    refresh();
    seek(st.t);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  refresh();
}

function showStretch(ev, item) {
  const h = $('[data-c="dhint"]');
  const len = st.sel?.type === "clip" ? lenOf(item) : st.sel?.type === "au" ? audioLen(item) : item.end - item.start;
  h.textContent = T("伸縮: 速さ {0}・長さ {1} 秒", pctOf(item), len.toFixed(2));
  h.classList.add("stretch");
}
const VIDEO_EXT = /\.(mp4|webm|mov|mkv|avi|m4v|mpe?g|wmv|flv|ts)$/i;
const AUDIO_EXT = /\.(mp3|wav|ogg|oga|opus|m4a|aac|flac|wma|aiff?)$/i;
const fileKind = (f) => (/^audio\//.test(f.type) || AUDIO_EXT.test(f.name || "") ? "audio" : /^video\//.test(f.type) || VIDEO_EXT.test(f.name || "") ? "video" : /^image\//.test(f.type) ? "image" : isPdf(f) ? "pdf" : null);
const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes("Files");
function dragKinds(e) {
  const ks = [...(e.dataTransfer?.items || [])].filter((it) => it.kind === "file").map((it) => (/^image\//.test(it.type) || it.type === "application/pdf" ? "image" : /^audio\//.test(it.type) ? "audio" : "video"));
  return ks.length ? ks : ["video"];
}
function dropPlan(zone, e) {
  const kinds = dragKinds(e);
  if (!P().overlays.length && kinds.includes("video")) return { zone: "first", label: "1 本目の動画にする" };
  const tlT = () => Math.max(0, (e.clientX - $('[data-c="tlin"]').getBoundingClientRect().left - GUT) / st.pxs);
  const row0 = () => ($('[data-c="rows"]').querySelector('[data-row="ov0"]') || $('[data-c="rows"]').querySelector('[data-row="ov"][data-r="0"]')).getBoundingClientRect();
  if (kinds.every((k) => k === "audio")) {
    if (zone !== "tl") return { zone: "audio", t: st.t, label: "音声の段に置く(再生位置から)" };
    let t = tlT();
    t = Math.max(0, t + snapShift([t], null, e));
    const tg = timelineTarget(e.clientX, row0().bottom + 2);
    return { zone: "audio", t, tg: { ...tg, t }, label: "ここから音声を置く" };
  }
  if (zone === "stage") return { zone: "stage", label: "置いた所に重ねる(ピクチャーインピクチャー)" };
  if (zone === "tl") {
    const tg = timelineTarget(e.clientX, e.clientY);
    if (tg.mode === "audio") {
      let t = tlT();
      t = Math.max(0, t + snapShift([t], null, e));
      return { zone: "audio", t, tg: { ...tg, t }, label: kinds.includes("video") ? "ここから動画の音を音声の段に置く" : "ここから音声を置く" };
    }
    tg.t = Math.max(0, tg.t + snapShift([tg.t], null, e));
    return { zone: "tl", tg, label: tg.bottom ? "いちばん下の新しい段に置く" : tg.newRow ? "新しい段に置く" : "この段のここに置く" };
  }
  return { zone: "none", label: "タイムラインかプレビューに置いてください", bad: true };
}
function clearDrop() {
  showSnap(null);
  $('[data-c="stage"]').classList.remove("drop");
  $('[data-c="tl"]').classList.remove("drop");
  hideMark();
}
function onDragOver(zone, e) {
  if (!hasFiles(e)) return;
  e.preventDefault();
  e.stopPropagation();
  const plan = dropPlan(zone, e);
  e.dataTransfer.dropEffect = plan.bad ? "none" : "copy";
  const stage = $('[data-c="stage"]'), tl = $('[data-c="tl"]');
  stage.classList.toggle("drop", plan.zone === "stage" || (plan.zone === "first" && zone === "stage"));
  tl.classList.toggle("drop", plan.zone === "first" && zone === "tl");
  $('[data-c="dhint"]').textContent = T(plan.label);
  if (plan.tg && (plan.zone === "tl" || plan.zone === "audio")) showMark(plan.tg, plan.label); else hideMark();
}
async function onDrop(zone, e) {
  if (!hasFiles(e)) return;
  e.preventDefault();
  e.stopPropagation();
  const plan = dropPlan(zone, e);
  clearDrop();
  if (st.busy) return;
  const files = [...(e.dataTransfer?.files || [])].map((f) => ({ f, kind: fileKind(f) })).filter((x) => x.kind);
  if (!files.length) { ctx.notify("動画・画像・音声のファイルを入れてください", "error"); return; }
  let pos = null;
  if (plan.zone === "stage") {
    const fr = $('[data-c="frame"]').getBoundingClientRect();
    pos = { x: clamp((e.clientX - fr.left) / Math.max(1, fr.width), 0, 1), y: clamp((e.clientY - fr.top) / Math.max(1, fr.height), 0, 1) };
  }
  await insertFiles(files, plan, pos);
}
// pasted files (Ctrl+V): the first video starts the movie, sounds go to the sound row, the rest is put over the picture at the play position
async function pasteFiles(list) {
  const files = list.map((f) => ({ f, kind: fileKind(f) })).filter((x) => x.kind);
  if (!files.length || st.busy) return false;
  const plan = !P().overlays.length && files.some((x) => x.kind === "video") ? { zone: "first" }
    : files.every((x) => x.kind === "audio") ? { zone: "audio", t: st.t } : { zone: "stage" };
  await insertFiles(files, plan, null);
  return true;
}
async function insertFiles(files, plan, pos) {
  if (files.some((x) => x.kind === "pdf")) {
    const out = [];
    for (const x of files) {
      if (x.kind !== "pdf") { out.push(x); continue; }
      try { for (const f of await pdfToImages(x.f)) out.push({ f, kind: "image" }); }
      catch (err) { ctx.notify(`${T("PDF を読み込めませんでした")}: ${err.message}`, "error"); }
    }
    files = out;
    if (!files.length) return;
  }
  if (plan.zone === "none") { ctx.notify(plan.label, "error"); return; }
  if (plan.zone === "first") files.sort((a, b) => (a.kind === "video" ? 0 : 1) - (b.kind === "video" ? 0 : 1));
  const busyEl = $('[data-c="busy"]');
  st.busy = true;
  busyEl.classList.add("on", "up");
  const before = snapshot();
  st.batch = true;
  if (plan.zone === "tl" && plan.tg?.bottom) for (const o of P().overlays) o.row = rowOf(o) + 1;
  const row = plan.zone === "tl" && plan.tg?.mode === "row" ? (plan.tg.bottom ? 0 : plan.tg.newRow ? rowCount() : plan.tg.r) : plan.zone === "first" ? 0 : null;
  const t0 = plan.zone === "tl" ? plan.tg.t : plan.zone === "audio" ? plan.t : plan.zone === "first" ? 0 : st.t;
  let vt = t0;
  let auT = t0;
  let seekTo = null;
  try {
    for (let i = 0; i < files.length; i++) {
      const { f, kind } = files[i];
      $('[data-c="busytext"]').textContent = T("読み込んでいます… {0} / {1}: {2}", i + 1, files.length, f.name);
      $('[data-c="busybar"]').style.width = `${Math.round((i / files.length) * 100)}%`;
      const v = await ctx.upload(f);
      if (plan.zone === "audio" || kind === "audio") {
        const a = await addAudioItem(v, auT);
        if (seekTo === null) seekTo = a.start;
        auT = r3(a.start + audioLen(a));
        continue;
      }
      if (kind === "video" && row !== null) {
        const o = await addClip(v, { row, start: vt });
        vt = o.end;
        if (seekTo === null) seekTo = o.start;
        continue;
      }
      const o = await addOverlay(kind, v, { start: t0, ...(pos || {}), ...(row !== null ? { row } : {}) });
      if (seekTo === null) seekTo = o.start;
    }
  } catch (err) {
    ctx.notify(`入れられませんでした: ${err.message}`, "error");
  } finally {
    st.batch = false;
    commit(before);
    st.busy = false;
    busyEl.classList.remove("on", "up");
    $('[data-c="busybar"]').style.width = "0";
    await loadMedia();
    st.cur = -1;
    refresh();
    seek(seekTo ?? st.t);
    if (seekTo !== null) ui._pane?.("tl");
  }
}

const num = (k, label, v, min, max, step, extra = "") => `<label class="fl">${label}<input type="number" data-k="${k}" value="${v}" min="${min}" max="${max}" step="${step}" ${extra}></label>`;
const chk = (k, label, v, extra = "") => `<label class="ck"><input type="checkbox" data-k="${k}" ${v ? "checked" : ""} ${extra}><span>${label}</span></label>`;
const SEC_DEFAULT = { main: true, stk: true, bgs: true, pos: true, crop: true, au: true, key: false, kf: false, tr: false, lp: false, eg: false, mk: false, cl: false, ol: false };
function sec(cls, title, body, forceOpen = false) {
  const open = forceOpen || (st.secOpen[cls] ?? SEC_DEFAULT[cls] ?? true);
  return `<details class="sec s-${cls}" data-sec="${cls}" ${open ? "open" : ""}><summary>${title}</summary><div class="sb">${body}</div></details>`;
}
const PCT = new Set(["x", "y", "s", "w", "h", "size", "opacity", "colorA", "strokeWidth", "strokeGap", "tin.stagger", "tout.stagger", ...["visT", "visB", "visL", "visR", "visF"].flatMap((x) => [`tin.${x}`, `tout.${x}`]), "strokeDx", "strokeDy", "strokeAlpha", "bgAlpha", "bgPadX", "bgPadY", "bgOffX", "bgOffY", "bgRadius", "wrap", "volume", "key.tol", "key.soft", "loop.amt", "strokeBlur", "edge.size", "edge.amt", "speed", "block",
  "mask.size", "mask.x", "mask.y", "mask.radius", "mask.feather", "mask.pulseAmt", "mask.pitch", "mask.gap", "mask.odd", "mask.even", "mask.round",
  "mask.rodd", "mask.reven", "ol.w", "ol.t", "ol.b", "ol.l", "ol.r", "ol.blur", "ol.alpha", "ol.iw", "ol.ib", "ol.ia",
  "fillA", "radius", "pitch", "gap", "offX", "offY", "mask.offX", "mask.offY", "odd", "even", "rodd", "reven", "round", "strokeW"]);
const FDEF = { colorA: 1, strokeWidth: 0.08, strokeGap: 0, "tin.stagger": 0.7, "tout.stagger": 0.7, ...Object.fromEntries(["visT", "visB", "visL", "visR"].flatMap((x) => [[`tin.${x}`, 0.5], [`tout.${x}`, 0.5]])), "tin.visF": 0, "tout.visF": 0, strokeDx: 0, strokeDy: 0, strokeAlpha: 1, bgAlpha: 0, bgPadX: 0.3, bgPadY: 0.3, bgOffX: 0, bgOffY: 0, volume: 1, speed: 1, fadeIn: 0, fadeOut: 0,
  "key.color": "#00ff00", "key.tol": 0.3, "key.soft": 0.1, "key.despill": true, "tin.dur": 0.5, "tout.dur": 0.5, kfEase: "smooth", keepAspect: true,
  bgRadius: 0, wrap: 0, align: "center", "loop.speed": 1, "loop.amt": 1, strokeBlur: 0, "edge.size": 0.15, "edge.amt": 1, block: 0.03, mosaic: "pixel", shape: "rect",
  ...Object.fromEntries(Object.entries(MASK_DEF).map(([k, v]) => [`mask.${k}`, v])), "ol.w": 0.01, "ol.blur": 0, "ol.color": "#ffffff", "ol.alpha": 1, "ol.iw": 0, "ol.ib": 0, "ol.ic": "#ffffff", "ol.ia": 1,
  fill: "#ffffff", fillA: 1, radius: 0.25, points: 5, pitch: 0.25, gap: 0.15, offX: 0, offY: 0, "mask.offX": 0, "mask.offY": 0, odd: 1, even: 1, rodd: 1, reven: 1, round: 0, stagger: false, strokeW: 0.01 };
const FRANGE = { x: [-50, 50], y: [-50, 50], s: [0.01, 8], w: [0.01, 4], h: [0.01, 4], size: [0.005, 1], rot: [-3600, 3600], opacity: [0, 1],
  colorA: [0, 1], strokeWidth: [0, 0.5], strokeGap: [-1, 1], strokeDx: [-1, 1], strokeDy: [-1, 1], strokeAlpha: [0, 1], bgAlpha: [0, 1], bgPadX: [0, 3], bgPadY: [0, 3], bgOffX: [-3, 3], bgOffY: [-3, 3],
  "tin.stagger": [0, 0.95], "tout.stagger": [0, 0.95], ...Object.fromEntries(["visT", "visB", "visL", "visR"].flatMap((x) => [[`tin.${x}`, [-0.5, 5]], [`tout.${x}`, [-0.5, 5]]])), "tin.visF": [0, 1], "tout.visF": [0, 1],
  volume: [0, 4], speed: [0.05, 16], fadeIn: [0, 600], fadeOut: [0, 600], "key.tol": [0, 1], "key.soft": [0.001, 1], "tin.dur": [0.05, 30], "tout.dur": [0.05, 30],
  bgRadius: [0, 1], wrap: [0, 2], "loop.speed": [0.1, 5], "loop.amt": [0, 3], strokeBlur: [0, 0.5], "edge.size": [0.01, 0.5], "edge.amt": [0.1, 3], block: [0.005, 0.2],
  "mask.size": [0.05, 3], "mask.x": [-1, 1], "mask.y": [-1, 1], "mask.rot": [-360, 360], "mask.radius": [0, 1], "mask.points": [3, 12], "mask.feather": [0, 0.5],
  "mask.spinSpeed": [-5, 5], "mask.swing": [0, 180], "mask.pulseSpeed": [0.05, 5], "mask.pulseAmt": [0, 0.9],
  "mask.pitch": [0.005, 1], "mask.gap": [-1, 0.95], "mask.odd": [0, 2], "mask.even": [0, 2], "mask.round": [0, 1], "mask.rodd": [0, 2], "mask.reven": [0, 2],
  "ol.w": [0, 0.2], "ol.t": [0, 0.2], "ol.b": [0, 0.2], "ol.l": [0, 0.2], "ol.r": [0, 0.2], "ol.blur": [0, 0.1], "ol.alpha": [0, 1], "ol.iw": [0, 0.2], "ol.ib": [0, 0.1], "ol.ia": [0, 1],
  fillA: [0, 1], radius: [0, 1], points: [3, 12], pitch: [0.005, 1], gap: [-1, 0.95], offX: [-1, 1], offY: [-1, 1], "mask.offX": [-1, 1], "mask.offY": [-1, 1], odd: [0, 2], even: [0, 2], rodd: [0, 2], reven: [0, 2], round: [0, 1], strokeW: [0, 0.2] };
const TRANS_NAMES = { fade: "じんわり", dip_black: "暗転をはさむ", dip_white: "白をはさむ", wipe_h: "ワイプ(横)", wipe_v: "ワイプ(縦)", slide_h: "すべり込み(横)", slide_v: "すべり込み(縦)",
  split_h: "スプリット(横)", split_v: "スプリット(縦)", iris_circle: "アイリス(円)", iris_box: "アイリス(四角)", iris_diamond: "アイリス(ひし形)", clock: "時計回りに現れる", zoom: "ズーム(寄る・引く)", spin: "くるりん",
  pop: "ぱちん", boing: "ぽよよん", drop: "すとん(落ちて弾む)", bungee: "びよーん(ゴムのように)", rise: "にょきっ", tumble: "ころりん(転がる)", drift: "すーっ(流れ込む)", stagger: "よちよち",
  flicker: "チカッ(点滅しながら)", typing: "カタカタ(一文字ずつ)", blur: "ぼかし ⇄ 鮮明", swing: "くいっ(傾きから戻る)" };
const TRANS_GROUPS = [["じわっと", ["fade", "dip_black", "dip_white", "blur"]], ["形で見せる", ["wipe_h", "wipe_v", "split_h", "split_v", "iris_circle", "iris_box", "iris_diamond", "clock"]],
  ["動いて入る・出る", ["slide_h", "slide_v", "drop", "bungee", "rise", "tumble", "drift", "stagger"]], ["大きさ・回転", ["zoom", "spin", "pop", "boing", "swing"]], ["光・文字", ["flicker", "typing"]]];
const TRANS_FLAGS = { wipe_h: ["flipH"], wipe_v: ["flipV"], slide_h: ["flipH"], slide_v: ["flipV"], clock: ["flipH"], spin: ["flipH", "rev"], zoom: ["rev"],
  split_h: ["rev"], split_v: ["rev"], iris_circle: ["rev"], iris_box: ["rev"], iris_diamond: ["rev"] };
const DIR_TYPES = ["drop", "bungee", "rise", "tumble", "drift", "stagger"];
const DIR_NAMES = { top: "上", bottom: "下", left: "左", right: "右" };
const LOOP_NAMES = { sway: "ゆらゆら", pendulum: "ふりこ", jiggle: "ぷるぷる", spin: "ぐるぐる", breeze: "なびく", hop: "ぴょこぴょこ", float: "ふわふわ", wave: "うねうね", shake: "ガタガタ",
  beat: "ドキドキ", pulse: "ビート", breathe: "すーはー", blink: "ぴかぴか", flicker: "チカチカ", focus: "ぼんやり ⇄ くっきり" };
const LOOP_GROUPS = [["回る・ゆれる", ["sway", "pendulum", "jiggle", "spin", "breeze"]], ["上下・左右に動く", ["hop", "float", "wave", "shake"]], ["大きさが変わる", ["pulse", "beat", "breathe"]], ["光り方・ぼかし", ["blink", "flicker", "focus"]]];
const PIN_NAMES = { "": "おまかせ", c: "真ん中", t: "上", b: "下", l: "左", r: "右" };
const ANIM_ALL = new Set(["x", "y", "s", "w", "h", "size", "rot", "opacity"]);
function selStart(s, type = st.sel?.type) { return type === "clip" ? starts()[P().clips.indexOf(s)] : type === "au" ? audioView(s).start : s.start; }
function selLen(s, type = st.sel?.type) { return type === "clip" ? lenOf(s) : type === "au" ? audioLen(s) : s.end - s.start; }
function curAnim(s, type = st.sel?.type) {
  return animState(s, AKEYS[kindKey(type, s)], clamp(st.t - selStart(s, type), 0, selLen(s, type)));
}
function fieldVal(s, k, type = st.sel?.type) {
  const [a, b] = k.split(".");
  if (!b && type !== "au" && AKEYS[kindKey(type, s)].includes(a)) return curAnim(s, type)[a];
  if (k === "speed") return spd(s);
  const v = b ? s[a]?.[b] : s[a];
  return v ?? FDEF[k];
}
function showVal(k, v) {
  if (typeof v === "boolean" || typeof v === "string" || v == null) return v ?? "";
  return PCT.has(k) ? r3(v * 100) : k === "rot" ? r3(v) : r3(v);
}
const ORDER_OPTS = [["fwd", "順番(前から)"], ["rev", "順番(後ろから)"], ["rand", "順番(ばらばら)"], ["sync", "同時"]];
// n: 何番目の効果か(0 = 1 つ目)。欄には data-n を付けて、2 つ目からは more の中へ書く
const withN = (h, n) => (n ? h.replace(/ data-k="/g, ` data-n="${n}" data-k="`) : h);
const powerRows = (which, x, fields, pc) => Object.entries(fields).map(([k, [label, , min, max, step, unit]]) => num(`${which}.${k}`, esc(T(which === "tout" ? label.replace("始めから見える量", "最後まで見える量").replace("始めの", "終わりの") : label)), r3(fxValue(x, which, k, pc) * unit), r3(min * unit), r3(max * unit), step)).join("");
function transItem(s, which, tr, n) {
  const flags = TRANS_FLAGS[tr?.type] || [];
  const isText = s.kind === "text";
  const groups = TRANS_GROUPS.map(([g, ts]) => {
    const list = ts.filter((t) => isText || t !== "typing");
    return `<optgroup label="${esc(T(g))}">${list.map((t) => `<option value="${t}" ${tr?.type === t ? "selected" : ""}>${esc(T(TRANS_NAMES[t]))}</option>`).join("")}</optgroup>`;
  }).join("");
  let h = `<label class="fl">${n ? esc(T("効果 {0}", n + 1)) : "効果"}<select data-k="${which}.type"><option value="">${n ? esc(T("外す")) : "使わない"}</option>${groups}</select></label>`;
  if (tr?.type) {
    h += num(`${which}.dur`, "長さ(秒)", r3(tr.dur ?? 0.5), 0.05, 30, 0.05) + easeRow(which, tr);
    if (DIR_TYPES.includes(tr.type)) {
      const d = DIR_VEC[tr.dir] ? tr.dir : MOTION_DIR[tr.type];
      h += `<label class="fl">向き<select data-k="${which}.dir" title="入るときはその向きから入り、出るときはその向きへ出ていきます">${Object.entries(DIR_NAMES).map(([k, v]) => `<option value="${k}" ${d === k ? "selected" : ""}>${v}</option>`).join("")}</select></label>`;
    } else if (!MOTION_IN.includes(tr.type) && tr.type !== "blur") {
      h += `<div class="row ckrow">${chk(`${which}.flipH`, "左右反転", tr.flipH, flags.includes("flipH") ? "" : "disabled")}${chk(`${which}.flipV`, "上下反転", tr.flipV, flags.includes("flipV") ? "" : "disabled")}${chk(`${which}.rev`, "効果反転(中から外 ⇄ 外から中)", tr.rev, flags.includes("rev") ? "" : "disabled")}</div>`;
    }
    const pc = isText && !!tr.perChar && PER_CHAR.includes(tr.type);
    h += powerRows(which, tr, transFields(tr, pc), pc);
    if (isText && PER_CHAR.includes(tr.type)) {
      h += chk(`${which}.perChar`, "一文字ずつ動かす", tr.perChar, `title="${esc(T("文字を 1 文字ずつ、少しずつずらして動かします"))}"`);
      if (tr.perChar) {
        const ord = ["rev", "rand", "sync"].includes(tr.order) ? tr.order : "fwd";
        h += `<label class="fl">${esc(T("順番"))}<select data-k="${which}.order">${ORDER_OPTS.map(([v, l]) => `<option value="${v}" ${ord === v ? "selected" : ""}>${esc(T(l))}</option>`).join("")}</select></label>`;
        if (ord !== "sync") h += num(`${which}.stagger`, "ずらす(%)", r3((tr.stagger ?? 0.7) * 100), 0, 95, 5, `title="${esc(T("長さのうち、文字ごとにずらすのに使う割合。大きいほど 1 文字ずつ順に動きます(0 = 全部の文字が同時)"))}"`);
      }
    }
    if (s.kind) {
      h += chk(`${which}.vis`, "見える範囲を決める", tr.vis, `title="${esc(T("止まる位置の枠を基準にした範囲の中だけを見せます(遠くから見えてしまうのを防ぎます)"))}"`);
      if (tr.vis) {
        const vt = `title="${esc(T("止まる位置の枠から、枠の大きさに対して何 % 外までを見せるか。0 で枠ぴったり、マイナスで枠より内側"))}"`;
        h += `${num(`${which}.visT`, "上(%)", r3((tr.visT ?? 0.5) * 100), -50, 500, 5, vt)}${num(`${which}.visB`, "下(%)", r3((tr.visB ?? 0.5) * 100), -50, 500, 5, vt)}
          ${num(`${which}.visL`, "左(%)", r3((tr.visL ?? 0.5) * 100), -50, 500, 5, vt)}${num(`${which}.visR`, "右(%)", r3((tr.visR ?? 0.5) * 100), -50, 500, 5, vt)}`
          + num(`${which}.visF`, "見える範囲のぼかし(%)", r3((tr.visF ?? 0) * 100), 0, 100, 5, `title="${esc(T("範囲のふちから内側へ、だんだん透明にする幅(枠の短い辺に対しての %)"))}"`);
      }
    }
    if (tr.type !== "blur") h += chk(`${which}.blur`, "ぼかしも重ねる(入るときは ぼかし → 鮮明、出るときは 鮮明 → ぼかし)", tr.blur);
  }
  return withN(h, n);
}
const EASE_NAMES = { smooth: "なめらか(始めと終わりがゆっくり)", linear: "等倍", in: "次第に早く", out: "次第に遅く" };
function easeRow(which, x) {
  const cur = EASES.includes(x.ease) ? x.ease : easeDef(which, x);
  return `<label class="fl">${esc(T("変化の方法"))}<select data-k="${which}.ease" title="${esc(T(which === "loop" ? "1 回の動きの中で、速さがどう変わるか" : "始めから終わりまでに、速さがどう変わるか"))}">${EASES.map((k) => `<option value="${k}" ${cur === k ? "selected" : ""}>${esc(T(EASE_NAMES[k]))}</option>`).join("")}</select></label>`;
}
const addBtn = (which, label) => `<button data-a="fxadd" data-w="${which}">＋ ${esc(T(label))}</button>`;
function transBox(s, which, title) {
  const first = s[which], more = first?.type ? first.more || [] : [];
  return `<div class="trbox"><b>${title}</b>${transItem(s, which, first, 0)}${more.map((x, i) => `<div class="fxmore">${transItem(s, which, x, i + 1)}</div>`).join("")}${first?.type ? addBtn(which, "効果を追加") : ""}</div>`;
}
function edgeSec(s) {
  const e = s.edge || {};
  let h = `<label class="fl">方法<select data-k="edge.mode"><option value="">使わない</option>
    <option value="feather" ${e.mode === "feather" ? "selected" : ""}>ふちを透明にぼかす</option>
    ${s.kind === "mosaic" ? "" : `<option value="blur" ${e.mode === "blur" ? "selected" : ""}>外側だけぼかす(真ん中はくっきり)</option>`}</select></label>`;
  if (e.mode) {
    h += num("edge.size", "ぼかす幅(%)", r3((e.size ?? 0.15) * 100), 1, 50, 1);
    if (e.mode === "blur") h += num("edge.amt", "ぼかしの強さ(%)", r3((e.amt ?? 1) * 100), 10, 300, 10);
  }
  h += `<div class="note">幅は短い辺に対しての %。「ふちを透明に」はまわりの段や背景になじみ、「外側だけぼかす」は外側をぼかして真ん中はくっきりのままです。</div>`;
  return sec("eg", `ふちのぼかし${e.mode ? " ●" : ""}`, h, !!e.mode && st.secOpen.eg !== false);
}
function maskSec(s) {
  const mk = s.mask || {};
  const on = SHAPE_KEYS.has(mk.shape) || mk.shape === "path";
  const v = (k) => showVal(`mask.${k}`, fieldVal(s, `mask.${k}`));
  let h = `<label class="fl">形<select data-k="mask.shape"><option value="">使わない</option>${mk.shape === "path" ? `<option value="path" selected>${esc(T("パス"))}</option>` : ""}${SHAPES.map(([x, n]) => `<option value="${x}" ${mk.shape === x ? "selected" : ""}>${esc(T(n))}</option>`).join("")}</select></label>`;
  if (on) h += chk("mask.invert", "反転(形の中を消す)", !!mk.invert);
  if (on && mk.shape !== "path") {
    h += `<label class="fl">形の縦横<select data-k="mask.fit"><option value="square" ${mk.fit !== "fill" ? "selected" : ""}>正方形・正円(短い辺に合わせる)</option><option value="fill" ${mk.fit === "fill" ? "selected" : ""}>レイヤーの縦横に合わせる</option></select></label>
      ${num("mask.size", "大きさ(%)", v("size"), 5, 300, 5)}${num("mask.x", "位置 横(%)", v("x"), -100, 100, 1)}${num("mask.y", "位置 縦(%)", v("y"), -100, 100, 1)}
      ${num("mask.rot", "向き(度)", v("rot"), -360, 360, 1)}
      ${mk.shape === "rrect" ? num("mask.radius", "角の丸み(%)", v("radius"), 0, 100, 1) : ""}${mk.shape === "star" ? num("mask.points", "星の角の数", v("points"), 3, 12, 1) : ""}
      ${PATTERNS.has(mk.shape) ? patFields(v, mk) : ""}
      ${num("mask.feather", "ぼかす幅(%)", v("feather"), 0, 50, 1)}
      <label class="fl">回す<select data-k="mask.spin"><option value="">回さない</option><option value="spin" ${mk.spin === "spin" ? "selected" : ""}>回り続ける</option><option value="swing" ${mk.spin === "swing" ? "selected" : ""}>左右に揺れる</option></select></label>
      ${mk.spin === "spin" ? num("mask.spinSpeed", "回る速さ(回/秒)", v("spinSpeed"), -5, 5, 0.05) : ""}
      ${mk.spin === "swing" ? num("mask.spinSpeed", "揺れる速さ(往復/秒)", v("spinSpeed"), -5, 5, 0.05) + num("mask.swing", "揺れる幅(度)", v("swing"), 0, 180, 1) : ""}
      <label class="fl">大きさの動き<select data-k="mask.pulse"><option value="">動かさない</option><option value="pulse" ${mk.pulse === "pulse" ? "selected" : ""}>伸び縮み</option></select></label>
      ${mk.pulse === "pulse" ? num("mask.pulseSpeed", "伸び縮みの速さ(回/秒)", v("pulseSpeed"), 0.05, 5, 0.05) + num("mask.pulseAmt", "伸び縮みの幅(%)", v("pulseAmt"), 0, 90, 1) : ""}`;
  }
  h += `<div class="note">レイヤーの中を、選んだ形だけ見せます(外は透明)。大きさ・位置はレイヤーの枠に対しての %、ぼかす幅は形の短い辺(タイル・水玉は 1 つの大きさ)に対しての %。
    回す・大きさの動きは、表示している間ずっとくり返します(速さは 1 秒に何回か。回る速さをマイナスにすると左回り)。</div>`;
  return sec("mk", `図形マスク${on ? " ●" : ""}`, h, on && st.secOpen.mk !== false);
}
function patFields(v, mk, pre = "mask.") {
  const [sz, sp, spy] = patSizeSpace(mk), r2 = (x) => Math.round(x * 100) / 100;
  const prow = (k, label, val, min, max, step, smin = min, smax = max) => `<label class="adjrow"><span>${esc(T(label))}</span><input type="range" data-k="${k}" min="${smin}" max="${smax}" step="${step}" value="${val}"><input type="number" data-k="${k}" value="${val}" min="${min}" max="${max}" step="${step}"></label>`;
  return `${prow(`${pre}psize`, "大きさ(%)", r2(sz * 100), 0.1, 100, 0.01, 0.1, 30)}${prow(`${pre}pspace`, "横の間隔(%)", r2(sp * 100), -50, 500, 0.01, -50, 100)}${prow(`${pre}pspacey`, "縦の間隔(%)", r2(spy * 100), -50, 500, 0.01, -50, 100)}
    ${prow(`${pre}offX`, "横にずらす(%)", r3((mk.offX ?? 0) * 100), -100, 100, 1)}${prow(`${pre}offY`, "縦にずらす(%)", r3((mk.offY ?? 0) * 100), -100, 100, 1)}
    ${rulesHtml(mk.rules, (i, f, val, w) => `<input type="number" data-k="${pre}rules" data-i="${i}" data-f="${f}" value="${val}" style="width:${w}px">`,
    (i) => `<button data-a="ruledel" data-pre="${pre}" data-i="${i}" title="この条件を消す">✕</button>`, `<button data-a="ruleadd" data-pre="${pre}">＋ 大きさを変える条件を追加</button>`, (x) => esc(T(x)))}
    ${mk.shape === "tile" ? num(`${pre}round`, "角の丸み(%)", v("round"), 0, 100, 1) : ""}
    ${chk(`${pre}stagger`, "一行おきに半分ずらす", !!mk.stagger)}
    <div class="note">大きさ・間隔は形の短い辺に対しての %。間隔をマイナスにすると、となりと重なります(斜めのすき間も埋まります)。「大きさを変える条件」は、上から w 番目の段から x 段おき、その段の左から y 番目から z つおきの物の大きさを変えます(0 おきは毎回。0% で無し)。条件はいくつでも足せて、後の条件が優先です。図形マスクの「回す」「大きさの動き」は、並べた 1 つずつが動きます。</div>`;
}
function shapeMainHtml(s) {
  const v = (k) => showVal(k, fieldVal(s, k));
  const opts = [...SHAPES, ["path", "パス"]];
  let h = `<label class="fl">形<select data-k="shape">${opts.map(([x, n]) => `<option value="${x}" ${s.shape === x ? "selected" : ""}>${esc(T(n))}</option>`).join("")}</select></label>
    <label class="fl">塗りの色<input type="color" data-k="fill" value="${esc(s.fill || "#ffffff")}"></label>${num("fillA", "塗りの不透明度(%)", v("fillA"), 0, 100, 1)}`;
  if (s.shape === "rrect") h += num("radius", "角の丸み(%)", v("radius"), 0, 100, 1);
  if (s.shape === "star") h += num("points", "星の角の数", v("points"), 3, 12, 1);
  if (PATTERNS.has(s.shape)) h += patFields(v, s, "");
  if (s.shape === "path") {
    h += `${chk("closed", "パスを閉じる", s.closed !== false)}${chk("noFill", "線だけ(内側を塗らない)", !!s.noFill)}${num("strokeW", "線の太さ(%)", v("strokeW"), 0, 20, 0.1)}
      <div class="row" style="margin-top:4px"><button data-a="redrawpath">✒ パスを描き直す</button></div>`;
  }
  h += `<div class="note">マスクに使うときは、見せたい動画・画像をこの図形のすぐ上の段に置き、その動画・画像の「下のレイヤーで切り抜く」を使います(「下のレイヤーはマスクにだけ使う」で図形は表示しない)。線の太さは画面の高さに対しての %。</div>`;
  return h;
}
function adjAt(it, tl) { return it?.adjOff ? null : adjRaw(it, tl); }
function adjRaw(it, tl) {
  const ks = (it.kf || []).filter((k) => k.adj).sort((a, b) => a.t - b.t);
  if (!ks.length) return it.adj || null;
  if (tl <= ks[0].t) return ks[0].adj;
  if (tl >= ks[ks.length - 1].t) return ks[ks.length - 1].adj;
  let i = 0;
  while (i < ks.length - 1 && ks[i + 1].t <= tl) i++;
  const a = ks[i], b = ks[i + 1];
  return lerpAdj(a.adj, b.adj, easeF((tl - a.t) / Math.max(1e-6, b.t - a.t), it.kfEase || "smooth"));
}
const adjKfOn = (it) => !!it?.kf?.some((k) => k.adj);
function adjView(s, type = st.sel?.type) {
  if (!s?.kf?.length) return s;
  return { adj: adjRaw(s, clamp(st.t - selStart(s, type), 0, selLen(s, type))), adjBase: s.adjBase, adjName: s.adjName, adjK: s.adjK, adjOff: s.adjOff, asel: s.asel };
}
function adjSec(s) {
  const kfn = s.kf?.length ? `<div class="note kfnote">${T("◆ キーフレームがあります。補正を変えると再生位置({0})のキーフレームに入り、キーフレームの間でなめらかに変わります。", fmt(st.t))}</div>` : "";
  return sec("adj", `色・明るさの補正${adjOn(s.adj) || adjKfOn(s) ? " ●" : ""}`, kfn + adjPanelHtml(adjView(s), { open: !!st.adjOpen }), st.secOpen.adj !== false);
}
const adjSel = () => { const s = st.sel?.type === "clip" || (st.sel?.type === "ov" && ["image", "video"].includes(findSel()?.kind)) ? findSel() : null; return s || null; };
function olSec(s) {
  const ol = s.ol || {}, on = !!ol.on;
  const v = (k) => showVal(`ol.${k}`, fieldVal(s, `ol.${k}`));
  let h = chk("ol.on", "ふち取りを付ける", on);
  const sd = outlineSides({ w: 0.01, ...ol }), pc = (x) => r3(x * 100);
  if (on) h += `${num("ol.w", "まとめて調節(%)", pc(Math.max(sd.t, sd.b, sd.l, sd.r)), 0, 20, 0.1)}
    ${num("ol.t", "上(%)", pc(sd.t), 0, 20, 0.1)}${num("ol.b", "下(%)", pc(sd.b), 0, 20, 0.1)}${num("ol.l", "左(%)", pc(sd.l), 0, 20, 0.1)}${num("ol.r", "右(%)", pc(sd.r), 0, 20, 0.1)}
    ${num("ol.blur", "ぼかし(%)", v("blur"), 0, 10, 0.1)}
    <label class="fl">色<input type="color" data-k="ol.color" value="${esc(fieldVal(s, "ol.color"))}"></label>${num("ol.alpha", "不透明度(%)", v("alpha"), 0, 100, 1)}
    <div class="note" style="margin-top:8px;font-weight:700">内側</div>
    ${num("ol.iw", "内側の太さ(%)", v("iw"), 0, 20, 0.1)}${num("ol.ib", "内側のぼかし(%)", v("ib"), 0, 10, 0.1)}
    <label class="fl">内側の色<input type="color" data-k="ol.ic" value="${esc(fieldVal(s, "ol.ic"))}"></label>${num("ol.ia", "内側の不透明度(%)", v("ia"), 0, 100, 1)}`;
  h += `<div class="note">レイヤーの不透明な部分(色で抜いた・図形マスクの後の形)のまわりに縁を付けます。上下左右で太さを変えられます。内側は、ふちから内側へ付けます(絵の上に重なります。0 で無し)。太さ・ぼかしは画面の高さに対しての %。</div>`;
  return sec("ol", `ふち取り${on ? " ●" : ""}`, h, on && st.secOpen.ol !== false);
}
function clipSec(s) {
  const on = s.clip === "in" || s.clip === "out";
  const opt = (v, n) => `<option value="${v}" ${(s.clip || "") === v ? "selected" : ""}>${n}</option>`;
  const h = `<label class="fl">抜き方<select data-k="clip">${opt("", "使わない")}${opt("in", "下のレイヤーの見えている部分だけ表示")}${opt("out", "下のレイヤーの見えている部分を除外")}</select></label>
    ${chk("clipHide", "下のレイヤーはマスクにだけ使う(見せない)", !!s.clipHide || s.clip === "out", s.clip === "in" ? "" : "disabled")}
    ${s.clip === "out" ? `<div class="note">${esc(T("「除外」のときは、抜く形に使う下のレイヤーは見せません"))}</div>` : ""}
    <div class="note">その時刻に見えている、すぐ下のレイヤー(画像・動画・文字。下のレイヤーも「下のレイヤーで切り抜く」なら、さらに下)の透明でない所を使います。下のレイヤーを動かすと、抜く形も動きます。</div>`;
  return sec("cl", `下のレイヤーで切り抜く${on ? " ●" : ""}`, h, on && st.secOpen.cl !== false);
}
// ループの始まり(in)と終わり(out)。再生位置で「開始」「終了」を押して決める。いくつでも作れる
function loopIoRows(s, lp, n) {
  if (!lp?.type) return "";
  const s0 = selStart(s, st.sel.type), len = selLen(s, st.sel.type), tm = (v) => r3(s0 + clamp(v, 0, len)).toFixed(2);
  const L = loopRanges(s, lp, n);
  return `<div class="row"><button data-a="lpin" data-w="${n}" title="${esc(T("再生位置から動き始めます(in)。何回でも足せます"))}">${esc(T("⇤ 開始(in)"))}</button><button data-a="lpout" data-w="${n}" title="${esc(T("再生位置で動きを止めます(out)"))}">${esc(T("終了(out) ⇥"))}</button></div>
    ${L.length ? `<div class="kfl">${L.map((q, i) => (q[0] >= len || (q[1] != null && q[1] <= 0) ? "" : `<div class="kfrow" style="color:var(--text,#e9e1bd)"><span>in ${tm(q[0])}</span><span>${q[1] == null ? "out ―" : `out ${tm(q[1])}`} ${esc(T("秒"))}</span><button data-a="lpgo" data-w="${n}" data-i="${i}" title="${esc(T("この始まりの時刻へ移る"))}">${esc(T("移る"))}</button><button data-a="lpdel" data-w="${n}" data-i="${i}">${esc(T("消す"))}</button></div>`)).join("")}</div>` : `<div class="note">${esc(T("今は最初から最後まで動きます"))}</div>`}`;
}
function loopItem(s, lp, n) {
  const groups = LOOP_GROUPS.map(([g, ts]) => `<optgroup label="${esc(T(g))}">${ts.map((t) => `<option value="${t}" ${lp.type === t ? "selected" : ""}>${esc(T(LOOP_NAMES[t]))}</option>`).join("")}</optgroup>`).join("");
  let h = `<label class="fl">${n ? esc(T("動き {0}", n + 1)) : "動き"}<select data-k="loop.type"><option value="">${n ? esc(T("外す")) : "使わない"}</option>${groups}</select></label>${loopIoRows(s, lp, n)}`;
  if (lp.type) {
    h += (lp.type === "pulse"
      ? num("loop.bpm", esc(T("テンポ(BPM)")), r3(lp.bpm ?? 120), 10, 400, 1, `title="${esc(T("1 分間に何回打つか。動画全体の時刻で打つので、ほかのレイヤーのビートともそろいます"))}"`) + num("loop.ofs", esc(T("打ち始めをずらす(秒)")), r3(lp.ofs ?? 0), -10, 10, 0.01)
      : num("loop.speed", "速さ(倍)", r3(lp.speed ?? 1), 0.1, 5, 0.1))
      + (["shake", "flicker"].includes(lp.type) ? "" : easeRow("loop", lp)) + num("loop.amt", esc(T("全体の強さ(%)")), r3((lp.amt ?? 1) * 100), 0, 300, 10) + powerRows("loop", lp, loopFields(lp), false)
      + `<label class="fl">支点<select data-k="loop.pin" title="回る・大きさが変わるときの中心">${Object.entries(PIN_NAMES).map(([k, v]) => `<option value="${k}" ${(lp.pin || "") === k ? "selected" : ""}>${v}</option>`).join("")}</select></label>`;
    if (lp.type === "spin") h += `<label class="fl">回る向き<select data-k="loop.dir"><option value="cw" ${lp.dir !== "ccw" ? "selected" : ""}>右回り</option><option value="ccw" ${lp.dir === "ccw" ? "selected" : ""}>左回り</option></select></label>`;
    if (s.kind === "text") {
      h += chk("loop.perChar", "一文字ずつ動かす", lp.perChar, `title="${esc(T("文字を 1 文字ずつ、少しずつ遅らせて動かします(波のように)"))}"`);
      if (lp.perChar) {
        const ord = ["rev", "rand", "sync"].includes(lp.order) ? lp.order : "fwd";
        h += `<label class="fl">${esc(T("順番"))}<select data-k="loop.order">${ORDER_OPTS.map(([v, l]) => `<option value="${v}" ${ord === v ? "selected" : ""}>${esc(T(l))}</option>`).join("")}</select></label>`;
        if (ord !== "sync") h += num("loop.lag", "ずらす(秒)", r3(lp.lag ?? 0.1), 0, 2, 0.02, `title="${esc(T("次の文字を何秒遅らせるか"))}"`);
      }
    }
  }
  return withN(h, n);
}
function loopSec(s) {
  const lp = s.loop || {}, more = lp.type ? lp.more || [] : [];
  const h = `${loopItem(s, lp, 0)}${more.map((x, i) => `<div class="fxmore">${loopItem(s, x, i + 1)}</div>`).join("")}${lp.type ? addBtn("loop", "動きを追加") : ""}
    <div class="note">表示している間、ずっとくり返します。入る・出るのトランジションや、キーフレームの動きと一緒に使えます。</div>`;
  return sec("lp", `ずっと動かす(ループ)${lp.type ? " ●" : ""}`, h, !!lp.type && st.secOpen.lp !== false);
}
function transSec(s) {
  const used = !!(s.tin?.type || s.tout?.type);
  return sec("tr", `トランジション(入る・出る)${used ? " ●" : ""}`, `${transBox(s, "tin", "入るとき")}${transBox(s, "tout", "出るとき")}
    <div class="note">左右反転・上下反転は、ワイプ・すべり込みなどの向きを逆にします。効果反転は、アイリス・スプリット・ズームの「中から外」と「外から中」を入れ替えます(その効果で使えないチェックは押せません)。</div>`, false);
}
function kfListHtml(s, type) {
  const kf = s.kf || [];
  const keys = AKEYS[kindKey(type, s)];
  const lab = { x: "横", y: "縦", s: "大きさ", w: "幅", h: "高さ", size: "大きさ", rot: "回転", opacity: "不透明度" };
  const rows = kf.map((k, i) => `<div class="kfrow"><span>◆ ${r3(k.t).toFixed(2)} ${T("秒")}</span><span class="kv">${keys.map((x) => `${T(lab[x])} ${x === "rot" ? r3(k[x] ?? 0) : r3((k[x] ?? DEF[x]) * 100)}${x === "rot" ? "°" : "%"}`).join(" · ")}${k.adj ? ` · ${T("補正")}` : ""}</span>
    <button data-a="kfgo" data-i="${i}" title="${T("このキーフレームの時刻へ移る")}">${T("移る")}</button><button data-a="kfdel" data-i="${i}">${T("消す")}</button></div>`).join("");
  return rows || `<div class="note">${T("まだありません")}</div>`;
}
function syncKfList(s, type = st.sel?.type) {
  const box = $('[data-c="insp"]');
  const l = box.querySelector("[data-kfl]");
  if (!l || !s) return;
  const h = kfListHtml(s, type);
  if (l.dataset.h !== h) { l.innerHTML = h; l.dataset.h = h; }
  const n = box.querySelector("[data-kfn]");
  if (n) n.textContent = s.kf?.length ? ` ◆${s.kf.length}` : "";
  const c = box.querySelector('[data-a="kfclear"]');
  if (c) c.disabled = !s.kf?.length;
}
function kfSec(s, type) {
  const kf = s.kf || [];
  return sec("kf", `動き(キーフレーム)<span data-kfn>${kf.length ? ` ◆${kf.length}` : ""}</span>`, `<div class="note">再生位置に、今の位置・大きさ・回転・不透明度を「◆ 記録」します。時刻を変えてもう一つ記録すると、その間をなめらかに動きます。
    キーフレームがあるときは、プレビューや上の欄で変えると、再生位置のキーフレームに入ります(無ければ作ります)。</div>
    <div class="row" style="margin-top:4px"><button data-a="kfadd">◆ 再生位置に記録</button><button data-a="kfclear" ${kf.length ? "" : "disabled"}>すべて消す</button></div>
    <label class="fl">動き方<select data-k="kfEase" title="なめらか: ゆっくり動き始めて、ゆっくり止まる。一定の速さ: 同じ速さで動く"><option value="smooth" ${["linear", "in", "out"].includes(s.kfEase) ? "" : "selected"}>なめらか</option><option value="linear" ${s.kfEase === "linear" ? "selected" : ""}>一定の速さ</option><option value="in" ${s.kfEase === "in" ? "selected" : ""}>次第に早く</option><option value="out" ${s.kfEase === "out" ? "selected" : ""}>次第に遅く</option></select></label>
    <div class="kfl" data-kfl>${kfListHtml(s, type)}</div>`, kf.length > 0 && st.secOpen.kf !== false);
}
function keySec(s, type) {
  const k = s.key || {};
  const isImg = s.kind === "image";
  let h = `<label class="fl">方法<select data-k="key.mode"><option value="">しない${!isImg && s.alpha ? "(元の透明度はそのまま使います)" : ""}</option>
    <option value="chroma" ${k.mode === "chroma" ? "selected" : ""}>色で抜く(緑の背景など)</option>
    ${isImg ? "" : `<option value="alpha" ${k.mode === "alpha" ? "selected" : ""}>元の透明度を使う</option>`}</select></label>`;
  if (k.mode === "chroma") {
    h += `<label class="fl">抜く色<span class="row" style="flex-wrap:nowrap"><input type="color" data-k="key.color" data-no-dropper value="${k.color || "#00ff00"}" style="flex:1;min-width:0"><button data-a="eyedrop" class="${st.eyedrop ? "on" : ""}" style="white-space:nowrap" title="プレビューを押して、その所の色を抜く色にします">💧 スポイト</button></span></label>
      ${num("key.tol", "抜く範囲(%)", r3((k.tol ?? 0.3) * 100), 0, 100, 1)}${num("key.soft", "境目のぼかし(%)", r3((k.soft ?? 0.1) * 100), 0.1, 100, 1)}
      ${chk("key.despill", "色かぶりを消す(縁に残った緑などを抑える)", k.despill !== false)}
      <div class="note">プレビューでもその場で抜けます。抜けすぎるときは「抜く範囲」を小さく、残るときは大きくします。</div>`;
  } else if (k.mode === "ai") h += `<div class="note">背景を消すモデル(BiRefNet、画像編集の「背景を自動で消す」と同じファイル)で、書き出すときにコマごとに消します。プレビューでは消えません。時間がかかります。</div>`;
  else if (k.mode === "alpha") h += `<div class="note">透明な部分のある動画(VP9 の WebM など)の透明度をそのまま使います。</div>`;
  if (k.mode === "chroma" || k.mode === "ai") h += `${chk("key.area", "「範囲を選ぶ」で選んだ範囲の内側だけ消す", !!k.area)}
    <div class="note">囲む範囲は、「色・明るさの補正」の「範囲を選ぶ」に入れます(パスを描いて「内側を選ぶ」)。範囲の外は、そのまま残ります。</div>`;
  h += `<div class="note">背景を透明にしたものは、下の段や背景(書き出しの「背景」)が透けて見えます。透明のまま書き出すには、書き出す形式を WebM・WebP・GIF にして、背景を「透明」にします。</div>`;
  return sec("key", `背景を透明にする${k.mode ? " ●" : ""}`, h, false);
}
function posSec(s, type, extra = "") {
  const a = curAnim(s, type);
  const kfn = s.kf?.length ? `<div class="note kfnote">${T("◆ キーフレームがあります。ここで変えると再生位置({0})のキーフレームに入ります。", fmt(st.t))}</div>` : "";
  let h = kfn + `${num("x", "位置 横(%)", r3(a.x * 100), -100, 200, 0.5)}${num("y", "位置 縦(%)", r3(a.y * 100), -100, 200, 0.5)}`;
  if (type === "clip") h += num("s", "大きさ(%)", r3(a.s * 100), 1, 800, 1);
  else if (s.kind === "text") h += num("size", "文字の大きさ(%)", r3(a.size * 100), 0.5, 100, 0.5);
  else h += `${num("w", "幅(%)", r3(a.w * 100), 1, 400, 0.5)}${num("h", "高さ(%)", r3(a.h * 100), 1, 400, 0.5)}${s.kind === "mosaic" || s.kind === "shape" ? "" : chk("keepAspect", "縦横比を保つ", s.keepAspect !== false)}`;
  h += `${num("rot", "回転(度)", r3(a.rot), -3600, 3600, 1)}${num("opacity", "不透明度(%)", r3(a.opacity * 100), 0, 100, 1)}`;
  if (type === "ov") h += `<label class="fl" title="${esc(T("下のレイヤー・動画との重ね方(乗算・スクリーンなど)"))}">${esc(T("合成"))}<select data-k="blend">${blendOptions(blendOf(s))}</select></label>`;
  if (type === "ov" && ["video", "image"].includes(s.kind)) h += `<div class="row" style="margin-top:6px"><button data-a="resetpos" title="真ん中・画面に収まる大きさ・回転なし・不透明に戻します(キーフレームも消えます)">↺ 元に戻す</button></div>`;
  if (type === "clip") h += `<div class="row" style="margin-top:6px"><button data-a="resetpos" title="真ん中・元の大きさ・回転なし・不透明に戻します(キーフレームも消えます)">↺ 元に戻す</button></div>
    <div class="note">プレビューの上でドラッグして動かし、右下の■で大きさを変えられます。小さくすると、書き出しの背景(黒・白・透明)が見えます。</div>`;
  return sec("pos", "位置・大きさ・回転・不透明度", h + extra);
}
function timeRows(s) {
  return `${num("start", "出し始め(秒)", s.start, 0, 99999, 0.01)}${num("end", "出し終わり(秒)", s.end, 0, 99999, 0.01)}
    <div class="row" style="margin-top:6px"><button data-a="here">再生位置から出す</button><button data-a="toend">最後まで出す</button></div>`;
}
function tplSelect(s) {
  const S = st.styles;
  if (!S) { loadStyles(); return `<div class="note">テンプレートを読み込んでいます…</div>`; }
  const opt = (pfx, it, star) => `<option value="${pfx}:${esc(it.name)}" ${st.tplSel === `${pfx}:${it.name}` ? "selected" : ""}>${star}${esc(T(it.name))}</option>`;
  return `<label class="fl">テンプレート<select data-c="tpl" data-draw-preview="vidtpl" title="選ぶと、この文字に当てはめます"><option value="">(選んで当てはめる)</option>
    ${S.user.length ? `<optgroup label="${T("保存したもの")}">${S.user.map((it) => opt("u", it, "")).join("")}</optgroup>` : ""}
    <optgroup label="${T("★ おすすめ")}">${S.builtin.map((it) => opt("b", it, "★ ")).join("")}</optgroup></select></label>
    <div class="row" style="margin-top:4px"><button data-a="tplsave" title="今の文字の色・縁・背景・フォント・大きさを、名前をつけて保存します">💾 今の書式を保存</button>
    <button data-a="tpldel" ${st.tplSel ? "" : "disabled"} title="選んでいるテンプレートを消します(おすすめは隠します)">🗑 消す</button>
    ${S.hidden?.length ? `<button data-a="tplunhide" title="隠したおすすめを戻します">↺ おすすめを戻す(${S.hidden.length})</button>` : ""}</div>`;
}
// ドラッグの途中: 設定の欄は作り直さず、数字だけを 1 コマに 1 回書き換える(作り直すと重く、欄の高さやタブも動いて見える)。離したときに refresh() で全部を描き直す
let inspRaf = 0;
function dragInspector() {
  inspRaf ||= requestAnimationFrame(() => {
    inspRaf = 0;
    const box = $('[data-c="insp"]'), s = findSel(), k = s && `${st.sel.type}${s.id}`;
    if (!s || (box.dataset.for !== k && box.dataset.for !== `${k}p`)) { renderInspector(); return; }
    for (const el of box.querySelectorAll("[data-k]")) if (el !== document.activeElement) setField(el, s);
  });
}
function renderInspector() {
  const box = $('[data-c="insp"]');
  markTools();
  const pl = st.pathDraw ? pathLayer() : null;
  if (st.pathDraw && !pl) { box.innerHTML = pathPanelHtml(); delete box.dataset.for; return; }
  const ph = st.pathDraw ? pathPanelHtml() : "";
  const s = findSel();
  if (!s) {
    box.innerHTML = `<h4>選んだもの</h4><div class="note">タイムラインの動画・文字・画像・音声を押すと、ここで細かく変えられます。</div>`;
    delete box.dataset.for;
    st.secs?.side.apply();
    return;
  }
  const type = st.sel.type;
  if (box.contains(document.activeElement) && box.dataset.for === `${type}${s.id}${ph ? "p" : ""}`) {
    for (const el of box.querySelectorAll("[data-k]")) if (el !== document.activeElement) setField(el, s);
    const as = box.querySelector('[data-sec="adj"]');
    if (as && adjSel() === s) syncAdjAll(as, adjView(s), !st.adjBefore);
    return;
  }
  box.dataset.for = `${type}${s.id}${ph ? "p" : ""}`;
  let h = "";
  if (type === "clip") {
    const cr = s.crop || [0, 0, s.w, s.h];
    const la = P().audios.find((a) => a.link === s.id);
    h = `<h4>動画: ${esc(s.name)}</h4><div class="note">元の長さ ${s.dur.toFixed(2)} 秒・${s.w}×${s.h}・${(+s.fps).toFixed(2)} fps${s.audio ? "" : "・音なし"}${s.alpha ? "・透明あり" : ""}</div>`;
    h += sec("main", "使う所・速さ", `${num("in", "使う所の始め(秒)", s.in, 0, s.dur, 0.01)}${num("out", "使う所の終わり(秒)", s.out, 0, s.dur, 0.01)}
      ${num("speed", "速さ(%)", r3(spd(s) * 100), 5, 1600, 5)}
      <div class="note">100% がそのまま。200% で 2 倍速(長さは半分)、50% でゆっくり(長さは 2 倍)。タイムラインの「⇔ 伸縮」をオンにして(または Shift を押しながら)端をドラッグしても変えられます。
        つながっている音声も同じ速さになります(音の高さは音声の設定で)。</div>
      ${la ? `<div class="row" style="margin-top:6px"><button data-a="selau" title="この動画の音(音声の段)を選んで、音量などを変えます">🔊 この動画の音を調節</button><button data-a="auonly" title="映像を外して、この動画の音だけを音声の段に残します">🎵 音だけにする</button></div>` : ""}`);
    h += sec("crop", "画面を切り取る", `<div class="row"><button data-a="crop" class="${st.cropMode ? "on" : ""}">▭ 画面で範囲を指定</button><button data-a="uncrop">切り取りを外す</button></div>
      <div class="xy" style="margin-top:4px">${["x", "y", "w", "h"].map((k, i) => `<input type="number" data-k="crop${i}" value="${cr[i]}" title="${["左", "上", "幅", "高さ"][i]}(px)">`).join("")}</div>
      <div class="note">左・上・幅・高さ(元の動画の画素)。切り取った範囲は、書き出す大きさに合わせて拡大・縮小します。</div>`);
    h += posSec(s, type) + adjSec(s) + edgeSec(s) + keySec(s, type) + kfSec(s, type) + transSec(s) + loopSec(s);
  } else if (type === "au") {
    const v = audioView(s), linked = s.link != null;
    const dis = linked ? "disabled" : "";
    h = `<h4>音声: ${esc(s.name)}</h4>`;
    if (linked) h += `<div class="note">🔗 動画とつながっています(置く所・使う所・速さは動画と同じ)。切り離すと、音だけを別に動かせます。</div>
      <div class="row" style="margin-top:4px"><button data-a="unlink">切り離す</button><button data-a="selclip">つながっている動画を選ぶ</button></div>`;
    const vk = s.vkf || [];
    h += sec("au", "音量", `${num("volume", vk.length ? "音量(%・再生位置)" : "音量(%)", r3(volAt(s, st.t - v.start) * 100), 0, 400, 5)}
      <div class="vmeter" data-c="vmeter" title="${esc(T("再生位置の音の大きさ(音量・フェードを掛けたあと)。白い線は一番大きい所"))}"><i></i><b></b><span></span></div>
      ${chk("mute", "無音にする(ミュート)", s.mute)}
      <div class="note">音声が全部無音(またはミュート)なら、音の無いファイルで書き出します。</div>
      ${num("fadeIn", "フェードイン(秒)", r3(s.fadeIn || 0), 0, 600, 0.1)}${num("fadeOut", "フェードアウト(秒)", r3(s.fadeOut || 0), 0, 600, 0.1)}`);
    h += sec("kf", `音量の動き(キーフレーム)<span data-kfn>${vk.length ? ` ◆${vk.length}` : ""}</span>`, `<div class="note">再生位置に、今の音量を「◆ 記録」します。時刻を変えてもう一つ記録すると、その間で音量が変わります。
      キーフレームがあるときは、上の「音量」を変えると、再生位置のキーフレームに入ります(無ければ作ります)。タイムラインの音声の段に、黄色い線で出ます。</div>
      <div class="row" style="margin-top:4px"><button data-a="vkadd">◆ 再生位置に記録</button><button data-a="vkclear" ${vk.length ? "" : "disabled"}>すべて消す</button></div>
      <label class="fl">動き方<select data-k="vkEase" title="なめらか: ゆっくり変わり始めて、ゆっくり止まる。一定の速さ: 同じ速さで変わる"><option value="smooth" ${["linear", "in", "out"].includes(s.vkEase) ? "" : "selected"}>なめらか</option><option value="linear" ${s.vkEase === "linear" ? "selected" : ""}>一定の速さ</option><option value="in" ${s.vkEase === "in" ? "selected" : ""}>次第に早く</option><option value="out" ${s.vkEase === "out" ? "selected" : ""}>次第に遅く</option></select></label>
      <div class="kfl">${vk.map((q, i) => `<div class="kfrow"><span>◆ ${r3(v.start + q.t).toFixed(2)} ${T("秒")}</span><span class="kv">${T("音量")} ${Math.round(q.v * 100)}%</span>
        <button data-a="vkgo" data-i="${i}" title="${T("このキーフレームの時刻へ移る")}">${T("移る")}</button><button data-a="vkdel" data-i="${i}">${T("消す")}</button></div>`).join("") || `<div class="note">${T("まだありません")}</div>`}</div>`, vk.length > 0 && st.secOpen.kf !== false);
    h += sec("main", "置く所・使う所・速さ", `${num("start", "置く時刻(秒)", r3(v.start), 0, 99999, 0.01, dis)}
      ${num("in", "元の音声のどこから(秒)", r3(v.in), 0, s.dur || 99999, 0.01, dis)}${num("out", "元の音声のどこまで(秒)", r3(v.out), 0, s.dur || 99999, 0.01, dis)}
      ${num("speed", "速さ(%)", r3(v.speed * 100), 5, 1600, 5, dis)}${chk("keepPitch", "速さを変えても音の高さを保つ(タイムストレッチ)", s.keepPitch !== false)}
      <div class="note">高さを保たないと、速くすると高い声、遅くすると低い声になります。</div>`);
    { const fx = s.fx || {}, fr = (k, l, mn, mx, stp, tip = "") => `<label class="fl" ${tip ? `title="${esc(T(tip))}"` : ""}>${T(l)}<input type="range" data-k="fx.${k}" min="${mn}" max="${mx}" step="${stp}" value="${fx[k] ?? 0}"><input type="number" data-k="fx.${k}" min="${mn}" max="${mx}" step="${stp}" value="${fx[k] ?? 0}"></label>`;
      h += sec("voice", T("声の高さ・トーン"), `<label class="fl">${T("声の感じ")}<select data-k="fx.vp">${VOICES.map(([k, l]) => `<option value="${k}" ${(fx.vp || (fx.pitch || fx.formant ? "custom" : "")) === k ? "selected" : ""}>${T(l)}</option>`).join("")}<option value="custom" ${fx.vp === "custom" || (!fx.vp && (fx.pitch || fx.formant)) ? "selected" : ""}>${T("自分で調整")}</option></select></label>
        ${fr("pitch", "声の高さ(半音)", -24, 24, 0.1, "長さは変えずに、音の高さだけを上げ下げします")}${fr("formant", "声のトーン(太い ⇔ 細い)", -12, 12, 0.1, "声の高さは変えずに、響き(フォルマント)だけを変えます。下げると太く大人っぽい声、上げると細く子どもっぽい声になります")}
        ${chk("fx.vkeep", T("高さを変えても、声の太さを保つ"), fx.vkeep !== false)}
        <div class="note">${T("外すと、テープの早回しのように、高さと一緒に太さも変わります(楽器や効果音に向いています)。")}</div>`, !!(fx.pitch || fx.formant));
      h += sec("aufx", "音の効果", `${fr("reverb", "残響(リバーブ・%)", 0, 100, 1, "広い部屋やホールで鳴っているような響きを足します")}${fr("echo", "やまびこ(エコー・%)", 0, 100, 1, "少し遅れて同じ音が返ってきます")}
        ${fr("bass", "低音(dB)", -30, 30, 1)}${fr("treble", "高音(dB)", -15, 15, 1)}
        <label class="fl">${T("音の色")}<select data-k="fx.tone">${[["", "そのまま"], ["phone", "電話の声"], ["radio", "ラジオ"], ["muffle", "こもった音(壁の向こう)"], ["robot", "ロボット"]].map(([v, l]) => `<option value="${v}" ${(fx.tone || "") === v ? "selected" : ""}>${T(l)}</option>`).join("")}</select></label>
        <label class="fl">${T("イコライザー")}<select data-k="fx.eqp">${EQ_PRESETS.map(([k, l]) => `<option value="${k}" ${(fx.eqp || "flat") === k ? "selected" : ""}>${T(l)}</option>`).join("")}<option value="custom" ${fx.eqp === "custom" ? "selected" : ""}>${T("自分で調整")}</option></select></label>
        ${EQ_FREQ.map((hz, i) => fr("eq" + i, hz < 1000 ? `${hz}Hz` : `${hz / 1000}kHz`, -12, 12, 1)).join("")}
        ${chk("fx.norm", "音量をそろえる(ノーマライズ)", !!fx.norm)}
        <div class="note">${T("音量をそろえるは、書き出したファイルで効きます(再生中の確認ではかかりません)。")}</div>`, !!Object.keys(fx).length);
    }
  } else if (s.kind === "text") {
    h = `<h4>文字</h4>`;
    h += textSectionsHtml(s, {
      fontOptions: (cur) => fontOptions(cur), tplHtml: tplSelect(s), size: fieldVal(s, "size"),
      open: (c) => st.secOpen[c] ?? SEC_DEFAULT[c] ?? true,
      fontButtons: `<div class="row" style="margin-top:4px"><button data-a="gfont">＋ Google Fonts から追加</button><button data-a="fontdir" title="フォント(.ttf / .otf / .ttc)を入れるフォルダを開く">📂 フォントのフォルダ</button><button data-a="fontre" title="フォントの一覧を読み直す">🔄</button></div>
      <div class="note">この PC のフォントと、フォントのフォルダに入れたフォントから選べます。</div>`,
    });
    h += posSec(s, type, timeRows(s)) + kfSec(s, type) + transSec(s) + loopSec(s);
    h += sec("cimg", T("一文字ずつ画像にする"), `<div class="row"><button data-a="charimg">${esc(T("一文字ずつ画像にする"))}</button></div>
      <div class="note">${esc(T("文字を、縁・影などの見た目ごと 1 文字ずつの画像のレイヤーにします(元の文字は非表示にします)。画像はグループにまとめ、一文字ずつの入る・出る動きは、グループの動き(順番・ずらす)で同じように動かします。背景の帯と、一文字ずつのずっと続ける動きは入りません。"))}</div>`, st.secOpen.cimg ?? false);
  } else if (s.kind === "mosaic") {
    const mode = ["pixel", "blur", "fill"].includes(s.mosaic) ? s.mosaic : "pixel";
    h = `<h4>モザイク</h4>`;
    h += sec("main", "モザイク(種類・大きさ・形)", `<label class="fl">種類<select data-k="mosaic">
        <option value="pixel" ${mode === "pixel" ? "selected" : ""}>モザイク(ブロック)</option>
        <option value="blur" ${mode === "blur" ? "selected" : ""}>ぼかし</option>
        <option value="fill" ${mode === "fill" ? "selected" : ""}>塗りつぶし(黒帯など)</option></select></label>
      ${mode !== "fill" ? num("block", mode === "pixel" ? "モザイクの大きさ(%)" : "ぼかしの強さ(%)", r3((s.block ?? 0.03) * 100), 0.5, 20, 0.5, `title="${esc(T("画面の短い辺に対しての %。大きいほど粗く(強く)なります"))}"`) : `<label class="fl">色<input type="color" data-k="color" value="${s.color || "#000000"}"></label>`}
      <label class="fl">形<select data-k="shape"><option value="rect" ${s.shape !== "ellipse" ? "selected" : ""}>四角</option><option value="ellipse" ${s.shape === "ellipse" ? "selected" : ""}>まる</option></select></label>
      <div class="note">置いた所の下にある動画・画像・文字を加工します。枠の中をドラッグで動かし、角で大きさ、下の丸で回します。
        動く人などに合わせるときは、「動き(キーフレーム)」で時刻ごとの位置を記録します。プレビューのモザイクには下の文字は入りません(書き出しには入ります)。</div>`);
    h += posSec(s, type, timeRows(s)) + edgeSec(s) + kfSec(s, type) + transSec(s) + loopSec(s);
  } else if (s.kind === "shape") {
    h = `<h4>${esc(T("図形"))}: ${esc(s.name || "")}</h4>`;
    h += sec("main", "図形(形・色)", shapeMainHtml(s));
    h += posSec(s, type, timeRows(s)) + edgeSec(s) + clipSec(s) + olSec(s) + kfSec(s, type) + transSec(s) + loopSec(s);
  } else {
    h = `<h4>${s.kind === "image" ? "画像" : "動画"}: ${esc(s.name)}</h4>`;
    if (s.kind === "video") h += sec("main", "使う所・速さ・音", `${num("in", "元の動画のどこから(秒)", s.in, 0, s.dur, 0.01)}${num("speed", "速さ(%)", r3(spd(s) * 100), 5, 1600, 5)}
      ${P().audios.some((a) => a.link === s.id) ? `<div class="row" style="margin-top:6px"><button data-a="selau" title="この動画の音(音声の段)を選んで、音量などを変えます">🔊 この動画の音を調節</button><button data-a="auonly" title="映像を外して、この動画の音だけを音声の段に残します">🎵 音だけにする</button></div>`
    : `${chk("audio", "音を入れる", s.audio)}${num("volume", "音量(%)", r3((s.volume ?? 1) * 100), 0, 400, 5)}`}`);
    if (s.kind === "video") {
      const cr = s.crop || [0, 0, s.vw || 16, s.vh || 9];
      h += sec("crop", "画面を切り取る", `<div class="row">${st.cropMode
        ? `<button class="pri" data-a="cropok" title="Enter">✂ この範囲で切り取る</button><button data-a="cropno" title="Esc">やめる</button>`
        : `<button data-a="crop">▭ 画面で範囲を指定</button><button data-a="uncrop">切り取りを外す</button>`}</div>
      <div class="xy" style="margin-top:4px">${["x", "y", "w", "h"].map((k, i) => `<input type="number" data-k="crop${i}" value="${cr[i]}" title="${["左", "上", "幅", "高さ"][i]}(px)">`).join("")}</div>
      <div class="row" style="margin-top:6px"><button data-a="fitcrop" title="書き出す動画の大きさを、この動画(切り取った範囲)と同じにして、画面いっぱいに置きます">⤢ 書き出す大きさをこの範囲に合わせる</button></div>
      <div class="note">${st.cropMode ? "枠の角・辺・中をドラッグして範囲を決め、「✂ この範囲で切り取る」(Enter)で切り取ります。「やめる」(Esc)で指定する前に戻ります。" : "左・上・幅・高さ(元の動画の画素)。「▭ 画面で範囲を指定」で、画面の枠を動かして決められます。"}</div>
      <div class="note">切り取ると、幅はそのままで縦横比が合います。画面いっぱいの動画を切り取ったときは、書き出す大きさも切り取った範囲になります。</div>`);
    }
    h += posSec(s, type, timeRows(s)) + adjSec(s) + edgeSec(s) + maskSec(s) + clipSec(s) + olSec(s) + keySec(s, type) + kfSec(s, type) + transSec(s) + loopSec(s);
  }
  if (type === "ov" && s.gid) h = h.replace("</h4>", `</h4>${grpSec(s)}`);
  box.innerHTML = ph + h;
  for (const d of box.querySelectorAll("details.sec")) d.addEventListener("toggle", () => { st.secOpen[d.dataset.sec] = d.open; });
  st.secs?.side.apply();
  st.secs?.insp.rerendered();
  updateMeter();
}
// 2 つ目からの効果(data-n)を、1 つ目と同じ名前の欄として読み書きするための入れ物
function fxAt(s, k, n) { const a = k.split(".")[0]; return { kind: s.kind, [a]: s[a]?.more?.[n - 1] || null }; }
const FX_KEY = /^(tin|tout|loop)\.(sz|ang|op0|dst|bnc|cnt|dens|rv|bl|mx|my|op|b2|len|rate)$/;
function setField(el, s) {
  const k = el.dataset.k;
  if (el.dataset.n) s = fxAt(s, k, Number(el.dataset.n));
  if (/\.ease$/.test(k)) { const a = k.split(".")[0], o = s[a] || {}; el.value = EASES.includes(o.ease) ? o.ease : easeDef(a, o); return; }
  if (FX_KEY.test(k)) { const [a, b] = k.split("."), o = s[a] || {}, pc = pcOn(o, s.kind), v = fxValue(o, a, b, pc), f = (a === "loop" ? loopFields(o) : transFields(o, pc))[b]; if (f) el.value = r3(v * f[5]); return; }
  if (el.dataset.f !== undefined) return;
  if (/^crop\d$/.test(k)) el.value = (s.crop || (st.sel?.type === "ov" ? [0, 0, s.vw || 16, s.vh || 9] : [0, 0, s.w, s.h]))[Number(k[4])];
  else if (k === "font") el.value = s.font || "";
  else if (k.startsWith("grp.")) { const [, which, f] = k.split("."), x = P().groups?.[s.gid]?.[which] || { order: "fwd", stagger: 0.7 }; el.value = f === "order" ? x.order || "fwd" : r3((x.stagger ?? 0.7) * 100); }
  else if (/^(mask\.)?p(size|space|spacey)$/.test(k)) { const v = patSizeSpace(k.startsWith("mask.") ? { ...MASK_DEF, ...(s.mask || {}) } : s); el.value = Math.round(v[/size$/.test(k) ? 0 : /spacey$/.test(k) ? 2 : 1] * 10000) / 100; }
  else if (st.sel?.type === "au" && ["start", "in", "out", "speed"].includes(k)) el.value = r3(audioView(s)[k] * (k === "speed" ? 100 : 1));
  else {
    const v = fieldVal(s, k);
    if (el.type === "checkbox") el.checked = k === "keepAspect" || k === "keepPitch" || k === "key.despill" ? v !== false : !!v;
    else el.value = showVal(k, v);
  }
}
// ループの始まりと終わりは、ループごとに別。前の版で作った物は、キーフレームの印(k.lp / k.lpm)で持っている
const clearLoop = (s, lp) => { for (const q of s.kf || []) { if (!loopMark(q, lp)) continue; if (!lp?.id) { delete q.lp; continue; } q.lpm = { ...q.lpm }; delete q.lpm[lp.id]; if (!Object.keys(q.lpm).length) delete q.lpm; } };
const loopId = () => "l" + Math.random().toString(36).slice(2, 8);
function loopRanges(s, lp, n) {
  const io = loopIo(lp); if (io) return io.map((q) => [...q]);
  const L = n && !lp?.id ? [] : (s.kf || []).filter((q) => loopMark(q, lp)).sort((a, b) => a.t - b.t), out = [];
  if (L.length && loopMark(L[0], lp) === "off") out.push([0, null]);
  for (const q of L) { const z = out[out.length - 1]; if (z && z[1] == null) z[1] = q.t; if (loopMark(q, lp) === "on") out.push([q.t, null]); }
  return out;
}
const loopAt = (s, n) => (n ? s.loop?.more?.[n - 1] : s.loop);
function putLoopRanges(s, n, L) {
  const lp = loopAt(s, n); if (!lp) return;
  clearLoop(s, lp);
  const v = { ...lp, io: L.sort((a, b) => a[0] - b[0]) }; if (!L.length) delete v.io;
  if (n) { const more = [...s.loop.more]; more[n - 1] = v; s.loop = { ...s.loop, more }; } else s.loop = v;
}
// 開始: 動いている所の中なら、その始まりを移す。ほかは、新しい始まりを足す。終了: すぐ前の始まりの終わりにする(始まりが無ければ、最初から)
function loopMarkAt(s, type, n, out) {
  const len = selLen(s, type), t = r3(st.t - selStart(s, type));
  if (t < -0.001 || t > len + 0.001) { ctx.notify(T("再生位置を、このレイヤーがある所に合わせてください"), "error"); return; }
  const L = loopRanges(s, loopAt(s, n), n), p = L.filter((q) => q[0] < t - 0.005).pop();
  if (out) {
    if (L.some((q) => Math.abs(q[0] - t) <= 0.005)) { ctx.notify(T("終了は、開始より後ろの時刻で押してください"), "error"); return; }
    if (p) p[1] = t; else if (t > 0.005) L.push([0, t]); else { ctx.notify(T("ここでは決められません。再生位置を、レイヤーの途中に合わせてください"), "error"); return; }
  } else {
    if (t >= len - 0.005) { ctx.notify(T("ここでは決められません。再生位置を、レイヤーの途中に合わせてください"), "error"); return; }
    if (L.some((q) => Math.abs(q[0] - t) <= 0.005)) return;
    if (p && (p[1] == null || p[1] > t + 0.005)) p[0] = t; else L.push([t, null]);
  }
  change(() => putLoopRanges(s, n, L));
}
function setLoop(s, type, n, v) {
  const more = [...(s.loop?.more || [])], cur = n ? more[n - 1] : s.loop;
  if (n && !cur) return false;
  let lp = cur?.type ? cur : null; if (n && lp && !lp.id) lp = { ...lp, id: loopId() };
  if (!v) { // 外す。1 つ目を外したら、2 つ目を 1 つ目にする(始まりと終わりは、そのループの物のまま)
    if (lp) clearLoop(s, lp);
    if (n) more.splice(n - 1, 1);
    else { const x = more.shift(); s.loop = x ? { id: loopId(), ...x } : null; if (!x) return true; }
    s.loop = { ...s.loop, more }; if (!more.length) delete s.loop.more; return true;
  }
  const keep = { speed: 1, amt: 1, ...(lp || {}) }; if (lp && lp.type !== v) for (const x of Object.keys(keep)) if (x === "ease" || FX_KEY.test(`loop.${x}`)) delete keep[x]; // 効果を変えたら、前の効果の強さは残さない
  if (!lp) clearLoop(s, null);
  lp = { ...keep, type: v };
  st.secOpen.lp = true;
  if (n) { more[n - 1] = lp; s.loop = { ...s.loop, more }; } else s.loop = lp;
  return true;
}
function applyField(s, type, k, el) {
  if (k === "loop.type") return setLoop(s, type, Number(el.dataset?.n) || 0, el.value);
  if (el.dataset?.n) {
    const n = Number(el.dataset.n), a = k.split(".")[0], x = fxAt(s, k, n), more = [...(s[a]?.more || [])];
    if (!s[a] || !applyField(x, type, k, { value: el.value, checked: el.checked, type: el.type, tagName: el.tagName, dataset: {} })) return false;
    if (x[a]?.type) more[n - 1] = x[a]; else more.splice(n - 1, 1);
    s[a] = { ...s[a], more };
    if (!more.length) delete s[a].more;
    return true;
  }
  if (/^(tin|tout|loop)\.type$/.test(k) && !el.value) { // 1 つ目を外したら、2 つ目を 1 つ目にする
    const a = k.split(".")[0], [x, ...rest] = s[a]?.more || [];
    if (x) { s[a] = { ...x, ...(rest.length ? { more: rest } : {}) }; return true; }
  }
  if (/^(tin|tout|loop)\.type$/.test(k)) { // 効果を変えたら、前の効果の強さは残さない
    const a = k.split(".")[0]; if (s[a] && s[a].type !== el.value) { s[a] = { ...s[a] }; for (const x of Object.keys(s[a])) if (x === "ease" || FX_KEY.test(`${a}.${x}`)) delete s[a][x]; }
  }
  if (FX_KEY.test(k)) {
    const [a, b] = k.split("."), v = Number(el.value), o = s[a]; if (el.value === "" || Number.isNaN(v) || !o) return false;
    const f = (a === "loop" ? loopFields(o) : transFields(o, pcOn(o, s.kind)))[b]; if (!f) return false;
    s[a] = { ...o, [b]: Math.round(clamp(v / f[5], f[2], f[3]) * 1e5) / 1e5 };
    return true;
  }
  if (k === "vkEase") { s.vkEase = EASES.includes(el.value) ? el.value : "smooth"; return true; }
  if (k.startsWith("grp.")) {
    if (!s.gid) return false;
    const [, which, f] = k.split("."), g = ((P().groups ||= {})[s.gid] ||= {}), x = (g[which] = { order: "fwd", stagger: 0.7, ...(g[which] || {}) });
    if (f === "order") x.order = ["rev", "rand", "sync"].includes(el.value) ? el.value : "fwd";
    else { const n = Number(el.value); if (el.value === "" || Number.isNaN(n)) return false; x.stagger = clamp(n, 0, 95) / 100; }
    return true;
  }
  if (/^(mask\.)?p(size|space|spacey)$/.test(k)) {
    const n = Number(el.value);
    if (el.value === "" || Number.isNaN(n)) return false;
    const tgt = k.startsWith("mask.") ? (s.mask = { ...MASK_DEF, ...(s.mask || {}) }) : s;
    const [sz, sp, spy] = patSizeSpace(tgt), e = clamp(n, -50, 500) / 100;
    Object.assign(tgt, /size$/.test(k) ? patFromSizeSpace(clamp(n, 0.1, 100) / 100, sp, spy) : /spacey$/.test(k) ? patFromSizeSpace(sz, sp, e) : patFromSizeSpace(sz, e, spy));
    return true;
  }
  const [a, b] = k.split(".");
  if (/^crop\d$/.test(k)) {
    const n = Number(el.value);
    const IW = type === "ov" ? s.vw || 16 : s.w, IH = type === "ov" ? s.vh || 9 : s.h;
    const cr = [...(s.crop || [0, 0, IW, IH])];
    cr[Number(k[4])] = Math.round(n || 0);
    cr[0] = clamp(cr[0], 0, IW - 16); cr[1] = clamp(cr[1], 0, IH - 16);
    cr[2] = clamp(cr[2], 16, IW - cr[0]); cr[3] = clamp(cr[3], 16, IH - cr[1]);
    s.crop = cr;
    if (type === "ov" && !st.cropMode) {
      const full = Math.abs((s.w || 0) - 1) < 0.02 && Math.abs((s.h || 0) - 1) < 0.02;
      cropAspect(s);
      if (full) fitFirst(s);
    }
    return true;
  }
  if (k === "font") { if (el.value) s.font = el.value; else delete s.font; return true; }
  if (k === "key.mode") {
    s.key = el.value ? { color: "#00ff00", tol: 0.3, soft: 0.1, despill: true, ...(s.key || {}), mode: el.value } : null;
    if (el.value) st.secOpen.key = true;
    return true;
  }
  if (k === "edge.mode") {
    s.edge = el.value ? { size: 0.15, amt: 1, ...(s.edge || {}), mode: el.value } : null;
    if (el.value) st.secOpen.eg = true;
    return true;
  }
  if (k === "mask.shape") {
    const was = s.mask?.shape;
    s.mask = SHAPE_KEYS.has(el.value) || (el.value === "path" && s.mask?.pts?.length) ? { ...MASK_DEF, ...(s.mask || {}), shape: el.value } : null;
    if (s.mask && PATTERNS.has(el.value) && !PATTERNS.has(was)) s.mask.fit = "fill";
    if (s.mask) st.secOpen.mk = true;
    return true;
  }
  if (k === "rules" || k === "mask.rules") {
    if (el.value === "") return false;
    const tgt = k === "rules" ? s : s.mask || {};
    const rules = setRule(tgt.rules, Number(el.dataset.i), Number(el.dataset.f), el.value);
    if (k === "rules") s.rules = rules; else s.mask = { ...(s.mask || {}), rules };
    return true;
  }
  if (/^ol\.[wtblr]$/.test(k)) {
    let n = Number(el.value);
    if (el.value === "" || Number.isNaN(n)) return false;
    n = r3(clamp(n / 100, 0, 0.2));
    const sd = outlineSides({ w: 0.01, ...(s.ol || {}) });
    if (b === "w") Object.assign(sd, { t: n, b: n, l: n, r: n }); else sd[b] = n;
    s.ol = { ...(s.ol || {}), ...sd };
    delete s.ol.w;
    return true;
  }
  if (k === "shape" && s.kind === "shape") {
    s.shape = el.value;
    if (el.value === "path" && !s.pts?.length) setTimeout(() => startPathDraw(s.id), 0);
    return true;
  }
  if (k === "ol.on") {
    s.ol = el.checked ? { w: 0.01, blur: 0, color: "#ffffff", alpha: 1, ...(s.ol || {}), on: true } : s.ol ? { ...s.ol, on: false } : null;
    if (el.checked) st.secOpen.ol = true;
    return true;
  }
  if (/^(tin|tout|loop)\.ease$/.test(k)) { // 初めの方法のときは書かない
    s[a] = { ...(s[a] || {}), ease: el.value }; if (el.value === easeDef(a, s[a])) delete s[a].ease;
    return true;
  }
  if (k === "loop.pin" || k === "loop.dir") { s.loop = { ...(s.loop || {}), [b]: el.value || undefined }; return true; }
  if (b === "type" && (a === "tin" || a === "tout")) {
    s[a] = el.value ? { dur: 0.5, flipH: false, flipV: false, rev: false, ...(s[a] || {}), type: el.value } : null;
    if (el.value) st.secOpen.tr = true;
    return true;
  }
  const put = (v) => { if (b) s[a] = { ...(s[a] || {}), [b]: v }; else s[a] = v; };
  if (el.type === "checkbox") { put(el.checked); return true; }
  if (el.tagName === "SELECT" || el.tagName === "TEXTAREA" || el.type === "color") { put(el.value); return true; }
  let n = Number(el.value);
  if (el.value === "" || Number.isNaN(n)) return false;
  if (PCT.has(k)) n /= 100;
  if (FRANGE[k]) n = clamp(n, ...FRANGE[k]);
  n = r3(n);
  if (type !== "au" && ANIM_ALL.has(k) && AKEYS[kindKey(type, s)].includes(k)) {
    const vals = { [k]: n };
    if ((k === "w" || k === "h") && s.aspect && s.keepAspect !== false) {
      const [W, H] = P().size;
      if (k === "w") vals.h = r3(clamp((n * W) / s.aspect / H, 0.01, 4)); else vals.w = r3(clamp((n * H * s.aspect) / W, 0.01, 4));
    }
    setAnim(type, s, vals);
    return true;
  }
  if (type === "clip") {
    if (k === "in") s.in = r3(clamp(n, 0, s.out - MIN_LEN));
    else if (k === "out") s.out = r3(clamp(n, s.in + MIN_LEN, s.dur));
    else put(n);
    return true;
  }
  if (type === "au") {
    if (k === "volume" && s.vkf?.length) { setVolKey(s, n); return true; }
    if (k === "start") s.start = r3(Math.max(0, n));
    else if (k === "in") s.in = r3(clamp(n, 0, s.out - MIN_LEN * spd(s)));
    else if (k === "out") s.out = r3(clamp(n, s.in + MIN_LEN * spd(s), s.dur || n));
    else put(n);
    return true;
  }
  if (k === "start") s.start = r3(clamp(n, 0, s.end - MIN_LEN));
  else if (k === "end") s.end = r3(Math.max(s.start + MIN_LEN, n));
  else if (k === "in") s.in = r3(clamp(n, 0, Math.max(0, (s.dur || 0) - MIN_LEN)));
  else if (k === "speed" && s.kind === "video") {
    const src = (s.end - s.start) * spd(s);
    s.speed = n;
    s.end = r3(s.start + Math.max(MIN_LEN, src / spd(s)));
  } else put(n);
  if (s.kind === "video" && (k === "speed" || k === "in") && s.dur) {
    const maxLen = (s.dur - (s.in || 0)) / spd(s);
    if (s.end - s.start > maxLen) s.end = r3(s.start + Math.max(MIN_LEN, maxLen));
  }
  return true;
}
// いっしょに選んでいるほかの文字(ロック中は除く)。書式はまとめて変え、文章と位置は 1 つずつ
const textMates = (s) => (s?.kind === "text" ? selOvs().filter((o) => o.kind === "text" && o !== s && !o.locked) : []);
function onInspectorInput(e) {
  const el = e.target;
  if (findSel()?.locked) { lockedNotifyV(); renderInspector(); return; }
  if (el.dataset.c === "tpl") { applyTemplate(el.value); return; }
  const k = el.dataset.k;
  const s = findSel();
  if (!k || !s) return;
  const type = st.sel.type;
  const before = snapshot();
  if (!(type === "ov" && s.kind === "text" && ["text", "wrap"].includes(k) ? keepOvEdge(s, () => applyField(s, type, k, el)) : applyField(s, type, k, el))) return;
  if (type === "ov" && MATE_KEYS.has(k)) for (const o of textMates(s)) { const put = () => applyField(o, type, k, el); if (k === "wrap") keepOvEdge(o, put); else put(); }
  if (k === "fx.vp") { const v = VOICES.find((x) => x[0] === el.value); if (v) { s.fx.pitch = v[2]; s.fx.formant = v[3]; delete s.fx.vkeep; } }
  if (k === "fx.pitch" || k === "fx.formant") { s.fx.vp = "custom"; const q = el.closest("details")?.querySelector('[data-k="fx.vp"]'); if (q) q.value = "custom"; }
  if (k === "fx.eqp") { const p = EQ_PRESETS.find((x) => x[0] === el.value); const g = p ? p[2] : userEq; if (g) g.forEach((v, i) => { s.fx["eq" + i] = v; }); }
  else if (/^fx\.eq\d$/.test(k)) { s.fx.eqp = "custom"; saveUserEq(EQ_FREQ.map((_, i) => +s.fx["eq" + i] || 0)); }
  if (k.startsWith("fx.")) for (const o of el.closest("label")?.querySelectorAll("input") || []) if (o !== el && o.dataset.k === k) o.value = el.value;
  if (type === "ov" && s.gid && /^(tin|tout)\./.test(k)) { const w = k.split(".")[0]; for (const m of P().overlays) if (m !== s && m.gid === s.gid) { if (s[w]) m[w] = deep(s[w]); else delete m[w]; } }
  commit(before);
  if (type === "clip") st.cur = -1;
  const rebuild = (el.tagName === "SELECT" && (k === "fx.eqp" || k === "fx.vp" || k === "key.mode" || k === "edge.mode" || k === "mosaic" || k === "shape" || k === "alt" || k === "mask.alt" || /\.type$/.test(k) || k === "mask.shape" || k === "mask.spin" || k === "mask.pulse")) || k === "ol.on" || /^(tin|tout|loop)\.(perChar|order|vis)$/.test(k) || /^grp\.(tin|tout)\.order$/.test(k);
  if (rebuild) delete $('[data-c="insp"]').dataset.for;
  refresh(!rebuild);
  if (!rebuild) syncKfList(s, type);
  if (type === "clip") seek(st.t);
}
async function kfAction(a, s, i) {
  const type = st.sel.type;
  const s0 = selStart(s, type), len = selLen(s, type);
  if (a === "kfgo") { const k = s.kf?.[i]; if (k) seek(s0 + k.t); return; }
  if (a === "kfadd") {
    if (st.t < s0 - 1e-6 || st.t > s0 + len + 1e-6) { ctx.notify("再生位置が選んだものの外です。タイムラインで中に移ってから記録してください", "error"); return; }
    const tl = r3(clamp(st.t - s0, 0, len));
    change(() => {
      const cur = curAnim(s, type);
      const ad = (type === "clip" || ["image", "video"].includes(s.kind)) ? adjRaw(s, tl) : null;
      const kq0 = (s.kf || []).find((k) => Math.abs(k.t - tl) < 0.03), lp0 = kq0?.lp, lpm0 = kq0?.lpm;
      s.kf = (s.kf || []).filter((k) => Math.abs(k.t - tl) >= 0.03);
      s.kf.push({ t: tl, ...cur, ...(lp0 ? { lp: lp0 } : {}), ...(lpm0 ? { lpm: lpm0 } : {}), ...(adjOn(ad) || adjKfOn(s) ? { adj: { ...(ad || {}) } } : {}) });
      s.kf.sort((x, y) => x.t - y.t);
    });
    st.secOpen.kf = true;
    return;
  }
  if (a === "kfdel") {
    change(() => {
      const k = s.kf.splice(i, 1)[0];
      if (!s.kf.length && k) for (const x of AKEYS[kindKey(type, s)]) if (k[x] != null) s[x] = k[x];
    });
    return;
  }
  if (a === "kfclear") {
    if (!await confirm(T("キーフレームをすべて消しますか? (今の再生位置の位置・大きさなどが残ります)"))) return;
    change(() => { Object.assign(s, curAnim(s, type)); s.kf = []; });
  }
}
const STYLE_KEYS = ["font", "size", "color", "stroke", "strokeWidth", "strokeDx", "strokeDy", "strokeAlpha", "strokeBlur", "bg", "bgAlpha", "bgPadX", "bgPadY", "bgOffX", "bgOffY", "bgRadius"];
const MATE_KEYS = new Set([...STYLE_KEYS, "colorA", "strokeGap", "strokeFront", "align", "curve", "wrap"]);
let stylesLoading = null;
function loadStyles(force = false) {
  if (stylesLoading && !force) return stylesLoading;
  stylesLoading = (async () => {
    try {
      const r = await api.fetchApi("/cca_generator/videoedit/styles", { cache: "no-store" });
      if (r.ok) st.styles = await r.json();
    } catch { }
    if (!st.styles) st.styles = { builtin: [], user: [], hidden: [] };
    if (ui?.classList.contains("open")) { delete $('[data-c="insp"]').dataset.for; keepTyping($('[data-c="insp"]'), renderInspector); }
  })();
  return stylesLoading;
}
async function postStyles(body) {
  const r = await api.fetchApi("/cca_generator/videoedit/styles", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error || `${r.status}`);
  st.styles = { builtin: j.builtin, user: j.user, hidden: j.hidden };
}
function findTemplate(v) {
  const m = /^([bu]):(.*)$/.exec(v || "");
  if (!m || !st.styles) return null;
  const it = (m[1] === "b" ? st.styles.builtin : st.styles.user).find((x) => x.name === m[2]);
  return it ? { ...it, user: m[1] === "u" } : null;
}
function applyTemplate(v) {
  const s = findSel();
  st.tplSel = v || "";
  const it = findTemplate(v);
  if (!s || s.kind !== "text" || !it) { renderInspector(); return; }
  change(() => {
    const style = { ...it.style };
    for (const o of [s, ...textMates(s)]) {
      Object.assign(o, STYLE_RESET, style);
      if (style?.font === "") delete o.font;  // 「(標準)」のフォントで保存したテンプレート
      if (style.size != null && o.kf?.length) for (const k of o.kf) k.size = style.size;
    }
  });
  delete $('[data-c="insp"]').dataset.for;
  renderInspector();
  ctx.notify(T("テンプレート「{0}」を当てはめました", T(it.name)), "info");
}
async function templateAction(a, btn) {
  const s = findSel();
  try {
    if (a === "tplsave") {
      if (!s || s.kind !== "text") return;
      const name = (await prompt("テンプレートの名前", "") || "").trim();
      if (!name) return;
      if (st.styles?.user.some((x) => x.name === name) && !await confirm(T("「{0}」はもうあります。上書きしますか?", name))) return;
      const style = {};
      for (const k of STYLE_KEYS) if (s[k] != null && s[k] !== "") style[k] = s[k];
      style.font = s.font || "";  // フォントは「(標準)」(空)も入れる。当てはめたときに、そのフォントにする
      await postStyles({ action: "save", name, style });
      st.tplSel = `u:${name}`;
      ctx.notify(T("テンプレート「{0}」を保存しました", name), "info", btn);
    } else if (a === "tpldel") {
      const it = findTemplate(st.tplSel);
      if (!it) return;
      if (it.user) {
        if (!await confirm(T("テンプレート「{0}」を消しますか?", it.name))) return;
        await postStyles({ action: "delete", name: it.name });
      } else {
        if (!await confirm(T("おすすめ「{0}」を一覧から隠しますか? (「おすすめを戻す」で戻せます)", T(it.name)))) return;
        await postStyles({ action: "hide", name: it.name });
      }
      st.tplSel = "";
    } else if (a === "tplunhide") {
      for (const n of [...(st.styles?.hidden || [])]) await postStyles({ action: "unhide", name: n });
    }
  } catch (e) {
    ctx.notify(`${T("テンプレートを変えられませんでした")}: ${e.message}`, "error", btn);
  }
  delete $('[data-c="insp"]').dataset.for;
  renderInspector();
}
function eyedropAt(e) {
  const s = findSel();
  st.eyedrop = false;
  $('[data-c="stage"]').classList.remove("eyedrop");
  if (!s) return;
  let src = null, rect = null, nw = 0, nh = 0;
  if (st.sel.type === "clip") { src = vmain(); rect = src.getBoundingClientRect(); nw = src.videoWidth; nh = src.videoHeight; }
  else {
    const el = st.ovEls.get(s.id);
    src = el?.querySelector(s.kind === "image" ? "img" : "video");
    if (src) { rect = src.getBoundingClientRect(); nw = s.kind === "image" ? src.naturalWidth : src.videoWidth; nh = s.kind === "image" ? src.naturalHeight : src.videoHeight; }
  }
  if (!src || !nw || !rect?.width) { ctx.notify("色を取れませんでした", "error"); return; }
  const px = clamp(Math.floor(((e.clientX - rect.left) / rect.width) * nw), 0, nw - 1), py = clamp(Math.floor(((e.clientY - rect.top) / rect.height) * nh), 0, nh - 1);
  const cv = document.createElement("canvas");
  cv.width = cv.height = 1;
  const g = cv.getContext("2d");
  let d;
  try { g.drawImage(src, px, py, 1, 1, 0, 0, 1, 1); d = g.getImageData(0, 0, 1, 1).data; } catch { ctx.notify("色を取れませんでした", "error"); return; }
  const hex = `#${[d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  change(() => { s.key = { ...(s.key || { mode: "chroma", tol: 0.3, soft: 0.1, despill: true }), color: hex }; });
  delete $('[data-c="insp"]').dataset.for;
  renderInspector();
}
function onInspectorAction(e) {
  const btn = e.target.closest("[data-a]");
  const a = btn?.dataset.a;
  const s = findSel();
  if (!a || !s) return;
  if (s.locked) { lockedNotifyV(); return; }
  const type = st.sel.type;
  if (a === "crop") { if (st.cropMode) cancelCrop(); else startCropMode(s); return; }
  else if (a === "cropok") { applyCrop(); return; }
  else if (a === "cropno") { cancelCrop(); return; }
  else if (a === "fxadd") {
    const w = (btn || e.target.closest("[data-a]")).dataset.w;
    const nl = { id: loopId(), type: "sway", speed: 1, amt: 1 };
    change(() => { if (s[w]) s[w] = { ...s[w], more: [...(s[w].more || []), w === "loop" ? nl : { type: s[w].type === "fade" ? "zoom" : "fade", dur: s[w].dur ?? 0.5 }] }; if (s.gid && w !== "loop") for (const m of P().overlays) if (m !== s && m.gid === s.gid) m[w] = deep(s[w]); });
    redrawInsp(); return;
  }
  else if (a === "uncrop") { change(() => { s.crop = null; if (type === "ov") cropAspect(s); }); st.cropMode = false; }
  else if (a === "here") change(() => { const d = s.end - s.start; s.start = r3(st.t); s.end = r3(st.t + d); });
  else if (a === "toend") change(() => { s.end = r3(Math.max(s.start + MIN_LEN, total())); });
  else if (a === "gfont") { openGoogleFonts(); return; }
  else if (a === "charimg") { textToCharImages(s); return; }
  else if (a === "fontdir") { ctx.openPath?.(st.media.font_dir, btn); return; }
  else if (a === "fontre") { btn.disabled = true; loadFonts(true).finally(() => { btn.disabled = false; renderInspector(); }); return; }
  else if (a.startsWith("kf")) { kfAction(a, s, Number(btn.dataset.i)); delete $('[data-c="insp"]').dataset.for; }
  else if (a.startsWith("tpl")) { templateAction(a, btn); return; }
  else if (a === "resetpos") change(() => {
    if (st.sel?.type === "ov") {
      const [w, h] = s.kind === "video" ? fitWH(s.vw, s.vh, s.crop) : fitWH(s.aspect || 1, 1, null);
      Object.assign(s, { x: 0.5, y: 0.5, w, h, rot: 0, opacity: 1, kf: [] });
    } else Object.assign(s, { x: 0.5, y: 0.5, s: 1, rot: 0, opacity: 1, kf: [] });
  });
  else if (a === "lpin" || a === "lpout") { loopMarkAt(s, type, Number(btn.dataset.w) || 0, a === "lpout"); redrawInsp(); return; }
  else if (a === "lpgo" || a === "lpdel") {
    const n = Number(btn.dataset.w) || 0, i = Number(btn.dataset.i), L = loopRanges(s, loopAt(s, n), n); if (!L[i]) return;
    if (a === "lpgo") { seek(r3(selStart(s, type) + Math.max(0, L[i][0]))); return; }
    L.splice(i, 1); change(() => putLoopRanges(s, n, L)); redrawInsp(); return;
  }
  else if (a === "fitcrop") { if (st.cropMode) applyCrop(true); else change(() => { fitFirst(s); }); }
  else if (a === "redrawpath") startPathDraw(s.id);
  else if (a === "ruleadd" || a === "ruledel") {
    const pre = btn.dataset.pre || "", i = Number(btn.dataset.i ?? -1);
    change(() => {
      const tgt = pre ? s.mask || {} : s;
      const rules = a === "ruleadd" ? addRule(tgt.rules) : (tgt.rules || []).filter((_, j) => j !== i);
      if (pre) s.mask = { ...(s.mask || {}), rules }; else s.rules = rules;
    });
    renderInspector();
  }
  else if (a === "vkadd") change(() => { setVolKey(s, volAt(s, st.t - audioView(s).start)); });
  else if (a === "vkdel") change(() => { s.vkf = (s.vkf || []).filter((_, i) => i !== Number(btn.dataset.i)); });
  else if (a === "vkclear") change(() => { s.volume = r3(volAt(s, st.t - audioView(s).start)); s.vkf = []; });
  else if (a === "vkgo") { const q = (s.vkf || [])[Number(btn.dataset.i)]; if (q) { if (st.playing) pause(); seek(audioView(s).start + q.t); } return; }
  else if (a === "selau") { const la = P().audios.find((x) => x.link === s.id); if (la) st.sel = { type: "au", id: la.id }; }
  else if (a === "selclip") { if (s.link != null) st.sel = P().overlays.some((o) => o.id === s.link) ? { type: "ov", id: s.link } : { type: "clip", id: s.link }; }
  else if (a === "auonly") { const la = P().audios.find((x) => x.link === s.id); if (!la) return; change(() => { const v = audioView(la); Object.assign(la, { link: null, start: v.start, in: v.in, out: v.out, speed: v.speed }); if (type === "clip") P().clips = P().clips.filter((c) => c !== s); else P().overlays = P().overlays.filter((o) => o !== s); st.sel = { type: "au", id: la.id }; }); }
  else if (a === "unlink") change(() => { const v = audioView(s); Object.assign(s, { link: null, start: v.start, in: v.in, out: v.out, speed: v.speed }); });
  else if (a === "eyedrop") {
    st.eyedrop = !st.eyedrop;
    if (st.playing) pause();
    $('[data-c="stage"]').classList.toggle("eyedrop", st.eyedrop);
    btn.classList.toggle("on", st.eyedrop);
    if (st.eyedrop) ctx.notify("プレビューの抜きたい色の所を押してください", "info", btn);
    return;
  }
  if (type === "clip") st.cur = -1;
  delete $('[data-c="insp"]').dataset.for;
  refresh();
  if (type === "clip") seek(st.t);
}
function seekToSel() {
  if (st.sel?.type === "ov") {
    const o = findSel();
    if (o && !(st.t >= o.start && st.t < o.end)) seek(o.start); else placeMain();
    return;
  }
  if (st.sel?.type !== "clip") return;
  const i = P().clips.findIndex((c) => c.id === st.sel.id);
  const ss = starts();
  if (i >= 0 && !(st.t >= ss[i] && st.t < ss[i] + lenOf(P().clips[i]))) seek(ss[i]);
  else placeMain();
}

function refresh(keepInspector = false) {
  if (st.cropMode && st.cropStart && st.sel?.id !== st.cropStart.id) finishCrop();
  $('[data-c="frame"]')?.classList.toggle("cropping", st.cropMode);
  const vids = P().overlays.filter((o) => o.kind === "video").sort((a, b) => a.start - b.start);
  const has = P().overlays.length > 0;
  const p0 = P(), snd = !has && !(p0.clips || []).length && (p0.audios || []).some((a) => a.src);
  if (snd && p0.format !== "wav") { p0.autoFrom = p0.format || "mp4"; p0.format = "wav"; }
  else if (!snd && p0.autoFrom) { if (p0.format === "wav") p0.format = p0.autoFrom; delete p0.autoFrom; }
  $('[data-c="empty"]').style.display = has ? "none" : "";
  $('[data-c="name"]').textContent = has ? `${vids.length ? `${vids[0].name}${vids.length > 1 ? ` + ${vids.length - 1}` : ""}` : T("文字・画像だけ")}${st.dirty ? " *" : ""}` : "";
  $('[data-c="undo"]').disabled = !st.undo.length;
  $('[data-c="redo"]').disabled = !st.redo.length;
  const ex = $('[data-c="export"]');
  ex.disabled = !(has || (["mp3", "wav"].includes(P().format) && (P().audios || []).some((a) => a.src && !a.mute))) || st.busy;
  ex.textContent = T("🎬 書き出す({0})", FMT_LABEL[P().format] || "MP4");
  $('[data-c="play"]').disabled = !(total() > 0);
  $('[data-c="split"]').disabled = !has && !(P().audios || []).length;
  $('[data-c="del"]').disabled = !st.sel;
  $('[data-c="dup"]').disabled = !st.sel;
  {
    const ls = selItems(), on = ls.length > 0 && ls.every((x) => x.locked), lk = $('[data-c="lock"]');
    lk.disabled = !ls.length;
    lk.textContent = T(on ? "ロック解除" : "ロック");
    const hs = selOvs(), hb = $('[data-c="hide"]');
    hb.disabled = !hs.length;
    hb.textContent = T(hs.length && hs.every((x) => x.hidden) ? "表示する" : "非表示");
    $('[data-c="insp"]').classList.toggle("locked", ls.some((x) => x.locked) && !(st.pathDraw && !pathLayer()));
  }
  for (const k of ["format", "bg"]) { const el = $(`[data-p="${k}"]`); if (el !== document.activeElement) el.value = P()[k] || (k === "bg" ? "black" : "mp4"); }
  renderExportOpts();
  const [W, H] = P().size;
  for (const [k, v] of [["w", W], ["h", H], ["fps", P().fps]]) { const el = $(`[data-p="${k}"]`); if (el !== document.activeElement) el.value = v; }
  $('[data-c="info"]').textContent = has || (P().audios || []).length ? T("長さ {0} 秒・レイヤー {1} 個(動画 {2} 本)・段 {3}・音声 {4} 個", total().toFixed(2), P().overlays.length, vids.length, rowCount(), (P().audios || []).length) : "";
  renderFontGuide();
  renderTimeline();
  if (!keepInspector || !$('[data-c="insp"]').contains(document.activeElement)) renderInspector();
  placeMain();
  renderOverlays();
}

let fontsLoading = null;
const fontListeners = new Set();
let fontCtx = null;
const fontNote = (...a) => (ctx || fontCtx)?.notify?.(...a);
const vopen = () => !!ui?.classList.contains("open");
function fontChanged(info) {
  if (vopen()) { renderOverlays(); holdOvBoxes(); }
  for (const fn of fontListeners) { try { fn(info || {}); } catch { } }
}
// 書体のファイルを読み終えたとき。一覧は変わらないので、描き直しだけを知らせる(続けて読み終えた分は 1 回にまとめる)
let faceWait = 0;
function faceReady() {
  if (!faceWait) faceWait = requestAnimationFrame(() => { faceWait = 0; fontChanged({ face: true }); });
}
function loadFonts(refresh = false) {
  if (fontsLoading && !refresh) return fontsLoading;
  fontsLoading = (async () => {
    try {
      const r = await api.fetchApi(`/cca_generator/videoedit/fonts${refresh ? "?refresh=1" : ""}`, { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || `${r.status}`);
      st.fonts = j.fonts || [];
      st.fontDefault = j.default || null;
    } catch (e) {
      st.fonts = st.fonts || [];
      fontNote(`フォントの一覧を読めませんでした: ${e.message}`, "error");
    }
    return st.fonts;
  })();
  return fontsLoading;
}
const fontLabel = (f) => `${f.family}${f.style && !/^(regular|normal|book|standard)$/i.test(f.style) ? ` ${f.style}` : ""}`;
function fontOptions(cur) {
  if (!st.fonts) {
    if (!st.fontWait) {
      st.fontWait = true;
      loadFonts().then(() => { st.fontWait = false; if (vopen() && findSel()?.kind === "text") { $('[data-c="insp"]').dataset.for = ""; renderInspector(); } fontChanged({ list: true }); });
    }
    return `<option value="${esc(cur || "")}">${esc(T("読み込み中…"))}</option>`;
  }
  const d = st.fontDefault;
  const opt = (f) => `<option value="${esc(f.key)}" ${f.key === cur ? "selected" : ""}>${esc(fontLabel(f))}</option>`;
  const grp = (label, list) => (list.length ? `<optgroup label="${esc(T(label))}">${list.map(opt).join("")}</optgroup>` : "");
  const fs = st.fonts;
  let h = `<option value="" ${cur ? "" : "selected"}>${esc(T("(標準)"))}${d ? ` ${esc(fontLabel(d))}` : ""}</option>`;
  if (cur && !fs.some((f) => f.key === cur)) h += `<option value="${esc(cur)}" selected>${esc(T("(見つかりません)"))} ${esc(cur.split(/[\\/]/).pop())}</option>`;
  h += grp("追加したフォント", fs.filter((f) => f.source !== "system"));
  h += grp("この PC のフォント(日本語が書ける)", fs.filter((f) => f.source === "system" && f.ja));
  h += grp("この PC のフォント(英数字など)", fs.filter((f) => f.source === "system" && !f.ja));
  return h;
}
function fontCss(key) {
  const f = key && st.fonts?.find((x) => x.key === key);
  if (!f) return { fontFamily: "", fontWeight: "", fontStyle: "" };
  if (f.css) {
    if (!document.querySelector(`link[data-cca-gf="${CSS.escape(f.css)}"]`)) {
      const l = document.createElement("link"); l.rel = "stylesheet"; l.href = f.css; l.dataset.ccaGf = f.css; document.head.appendChild(l);
      l.onload = () => { document.fonts.load(`${f.weight || 400} 16px "${f.family}"`).then(faceReady).catch(() => {}); };
      if (!st.gfWatch) { st.gfWatch = true; document.fonts.addEventListener?.("loadingdone", faceReady); }
    }
    return { fontFamily: `"${f.family}", sans-serif`, fontWeight: String(f.weight || 400), fontStyle: "normal" };
  }
  if (!/\.ttc(#\d+)?$/i.test(f.key)) {
    let face = st.fontFaces.get(f.key);
    if (!face) {
      face = { name: `cca-vf-${st.fontFaces.size + 1}`, ok: false };
      st.fontFaces.set(f.key, face);
      const ff = new FontFace(face.name, `url(${api.apiURL(`/cca_generator/videoedit/font_file?key=${encodeURIComponent(f.key)}`)})`);
      face.p = ff.load().then((x) => { document.fonts.add(x); face.ok = true; faceReady(); }).catch(() => { face.bad = true; faceReady(); });
    }
    if (face.ok) return { fontFamily: `"${face.name}", sans-serif`, fontWeight: "normal", fontStyle: "normal" };
  }
  return { fontFamily: `"${f.family}", sans-serif`, fontWeight: String(f.weight || 400), fontStyle: f.italic ? "italic" : "normal" };
}
function fontPreview(key, el) {
  const k = key || st.fontDefault?.key || "";
  const put = () => { const c = fontCss(k); Object.assign(el.style, { fontFamily: c.fontFamily || "", fontWeight: c.fontWeight || "", fontStyle: c.fontStyle || "" }); };
  put();
  const face = st.fontFaces.get(k);
  if (face && !face.ok && face.p) face.p.then(put);
}
setFontPreview(fontPreview);
setDrawPreview("vidtpl", (v, cv) => { const s = findSel(); styleSample(cv, s?.kind === "text" ? s : null, findTemplate(v)?.style, fontApi); });
async function openGoogleFonts() {
  css();
  let m = document.getElementById("cca-gfont");
  if (!m) { m = document.createElement("div"); m.id = "cca-gfont"; document.body.appendChild(m); }
  m.innerHTML = `<div class="pb"><div class="ph2"><b>Google Fonts から追加</b><input data-f placeholder="絞り込み(名前)">
      <label class="row" style="font-size:13px"><input type="checkbox" data-ja checked> 日本語が書けるものだけ</label><button data-x>閉じる</button></div>
    <div class="note">Google Fonts(fonts.google.com)のフォントは、オープンなライセンス(OFL など)で、動画にも使えます。「入れる」を押すと、ふつうの太さと太字(あれば)をフォントのフォルダの google に入れて、選んでいる文字に使います。</div>
    <div class="ls" data-ls><div class="note" style="padding:8px">読み込み中…</div></div>
    <div class="ph2"><input data-name placeholder="一覧に無いときは名前を入力(例: Noto Sans JP)"><button data-byname>入れる</button></div></div>`;
  m.classList.add("open");
  const close = () => m.classList.remove("open");
  m.querySelector("[data-x]").onclick = close;
  m.onclick = (e) => { if (e.target === m) close(); };
  m.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Escape") close(); });
  let fams = [];
  try {
    const r = await api.fetchApi("/cca_generator/videoedit/gfonts", { cache: "no-store" });
    const j = await r.json();
    fams = j.families || [];
    if (!j.ok) m.querySelector(".note").insertAdjacentHTML("afterend", `<div class="note" style="color:#ffd27a">${esc(T("Google Fonts の一覧を読めなかったので、主なフォントだけを出しています。"))}</div>`);
  } catch { fams = []; }
  const ls = m.querySelector("[data-ls]");
  const have = new Set((st.fonts || []).filter((f) => f.source === "google").map((f) => f.family));
  const io = new IntersectionObserver((ents) => {
    for (const en of ents) {
      if (!en.isIntersecting) continue;
      const row = en.target;
      io.unobserve(row);
      const fam = row.dataset.fam, sample = row.querySelector(".sm").textContent;
      const l = document.createElement("link");
      l.rel = "stylesheet";
      l.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(fam).replace(/%20/g, "+")}&text=${encodeURIComponent(sample)}&display=swap`;
      document.head.appendChild(l);
    }
  }, { root: ls });
  const fill = () => {
    const q = m.querySelector("[data-f]").value.trim().toLowerCase();
    const ja = m.querySelector("[data-ja]").checked;
    const items = fams.filter((f) => (!ja || f.ja) && (!q || f.family.toLowerCase().includes(q))).slice(0, 300);
    ls.innerHTML = items.length ? items.map((f) => `<div class="gf" data-fam="${esc(f.family)}"><span>${esc(f.family)}${f.ja ? ` <span class="tag">${esc(T("日本語"))}</span>` : ""}</span>
        <span class="sm" style="font-family:'${esc(f.family)}',sans-serif">${f.ja ? "あいうえお 永 Abc 123" : "Hello Abc 123"}</span>
        <span class="ok">${have.has(f.family) ? esc(T("入っています")) : ""}</span><button data-dl>入れる</button></div>`).join("")
      : `<div class="note" style="padding:8px">${esc(T("一致するものがありません"))}</div>`;
    for (const row of ls.querySelectorAll(".gf")) io.observe(row);
  };
  m.querySelector("[data-f]").oninput = fill;
  m.querySelector("[data-ja]").onchange = fill;
  fill();
  const install = async (fam, btn) => {
    btn.disabled = true;
    const old = btn.textContent;
    btn.textContent = T("入れています…");
    try {
      const r = await api.fetchApi("/cca_generator/videoedit/gfont", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ family: fam }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) throw new Error(j.error || `${r.status}`);
      await loadFonts(true);
      await loadMedia();
      const got = j.fonts || [];
      const pickF = got.find((f) => f.weight === 700) || got[0];
      if (vopen()) {
        const s = findSel();
        if (pickF && s?.kind === "text") change(() => { for (const o of [s, ...textMates(s)]) o.font = pickF.key; });
        $('[data-c="insp"]').dataset.for = "";
        renderInspector();
        renderOverlays();
      }
      fontChanged({ installed: pickF });
      close();
      fontNote(T("「{0}」を入れました", fam), "info");
    } catch (e) {
      fontNote(`フォントを入れられませんでした: ${e.message}`, "error", btn);
    } finally { btn.disabled = false; btn.textContent = old; }
  };
  ls.onclick = (e) => { const b = e.target.closest("[data-dl]"); if (b) install(b.closest(".gf").dataset.fam, b); };
  m.querySelector("[data-byname]").onclick = (e) => { const v = m.querySelector("[data-name]").value.trim(); if (v) install(v, e.currentTarget); };
  m.querySelector("[data-f]").focus();
}

const FONT_LINKS = [
  { kind: "source", label: "Noto Sans JP(Google Fonts)", url: "https://fonts.google.com/noto/specimen/Noto+Sans+JP" },
  { kind: "search", label: "Google", url: `https://www.google.com/search?q=${encodeURIComponent("日本語 フォント ttf 無料")}` },
];
function renderFontGuide() {
  const fw = $('[data-c="fontwarn"]');
  const needFont = P().overlays.some((o) => o.kind === "text" && !o.font);
  fw.hidden = !needFont || !!st.media.font;
  if (fw.hidden) { fw._key = null; return; }
  if (fw._key === st.media.font_dir) return;
  fw._key = st.media.font_dir;
  const why = "字幕などの文字を書き出すのに使います。Windows(メイリオ・游ゴシック)や Mac(ヒラギノ)には最初から入っているので、見つからないときだけ入れてください。";
  if (!ctx.guideBox) {
    fw.className = "warn";
    fw.textContent = `日本語の文字を書けるフォントが見つかりませんでした。フォント(.ttf / .ttc / .otf)を ${st.media.font_dir} に入れてください。`;
    return;
  }
  fw.className = "";
  fw.innerHTML = `<div data-box></div><div class="row" style="margin-top:6px"><button data-c="fontgf">＋ Google Fonts から追加</button><button data-c="fontre">🔄 フォントを探し直す</button></div>`;
  fw.querySelector('[data-c="fontgf"]').onclick = () => openGoogleFonts();
  ctx.guideBox(fw.querySelector("[data-box]"), {
    label: "日本語の文字を書けるフォント", why, links: FONT_LINKS, open: true,
    folderLabel: "フォント(.ttf / .ttc / .otf)", folders: st.media.font_dir ? [{ path: st.media.font_dir }] : [],
    hint: "入れたら、下の「🔄 フォントを探し直す」を押してください。",
  });
  fw.querySelector('[data-c="fontre"]').onclick = async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    await loadMedia();
    b.disabled = false;
    if (st.media.font) { fw._key = null; loadFonts(true).then(() => refresh()); ctx.notify(`フォントが見つかりました: ${st.media.font}`, "info"); refresh(); }
    else ctx.notify("まだ見つかりません。フォントのファイルを入れた場所を確かめてください。", "error", b);
  };
}

let mediaBusy = 0, mediaLoaded = false;
async function loadMedia() {
  mediaBusy++;
  try {
    const r = await api.fetchApi("/cca_generator/videoedit/media", { cache: "no-store" });
    if (r.ok) { st.media = await r.json(); mediaLoaded = true; }
  } catch { }
  finally { mediaBusy--; }
}
function pickFiles(kind) {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.accept = kind === "image" ? `image/*,${PDF_ACCEPT}` : kind === "audio" ? "audio/*,video/*" : "video/*";
    input.style.display = "none";
    const done = () => { input.remove(); resolve([...(input.files || [])]); };
    input.onchange = done;
    input.addEventListener("cancel", done);
    document.body.appendChild(input);
    input.click();
  });
}
async function addFiles(kind, join = false) {
  if (st.busy) return;
  pause();
  const files = (await (ctx.pickFiles ? ctx.pickFiles(kind, pickFiles) : pickFiles(kind))).map((f) => ({ f, kind: kind === "audio" ? "audio" : fileKind(f) || kind }));
  if (!files.length) return;
  const plan = kind === "audio" ? { zone: "audio", t: P().overlays.length ? st.t : 0 } : kind !== "video" ? { zone: "stage" }
    : !P().overlays.length ? { zone: "first" } : join ? { zone: "tl", tg: { mode: "row", r: 0, t: rowEnd(0) } } : { zone: "stage" };
  await insertFiles(files, plan, null);
}

const FMT_LABEL = { mp4: "MP4", webm: "WebM", webp: "WebP", gif: "GIF", mp3: "MP3", wav: "WAV" };
function renderExportOpts() {
  const p = P(), f = p.format || "mp4", ex = p.export || {};
  const box = $('[data-c="expopts"]');
  const sig = f;
  if (box.dataset.sig !== sig || !box.contains(document.activeElement)) {
    let h = "";
    if (f === "webp") h += `<label class="fl">画質(1〜100)<input type="number" data-e="quality" min="1" max="100" step="1" value="${ex.quality ?? 85}"></label>
      <label class="ck"><input type="checkbox" data-e="lossless" ${ex.lossless ? "checked" : ""}><span>ロスレス(劣化なし・ファイルが大きい)</span></label>`;
    if (f === "webp" || f === "gif") h += `<label class="fl">ループ回数<input type="number" data-e="loop" min="0" max="1000" step="1" value="${ex.loop ?? 0}" title="0 = ずっと繰り返す"></label>`;
    if (f === "mp3") h += `<label class="fl">音質<select data-e="kbps">${[128, 192, 256, 320].map((k) => `<option value="${k}" ${(ex.kbps || 192) === k ? "selected" : ""}>${k} kbps</option>`).join("")}</select></label>`;
    if (f !== "mp3" && f !== "wav") h += `<label class="fl">書き出す fps<input type="number" data-e="fps" min="0" max="120" step="1" value="${ex.fps || 0}" title="0 = 上の fps と同じ"></label>`;
    box.innerHTML = h;
    box.dataset.sig = sig;
  }
  const notes = [];
  if (f === "mp4" && p.bg === "transparent") notes.push("MP4 は透明にできないので、背景は黒になります。透明にするなら WebM・GIF を選んでください。");
  if (f === "webp" || f === "gif") notes.push("GIF には音が入りません。");
  if (f === "mp3" || f === "wav") notes.push("音声の段の音(動画の音も含む)だけを書き出します。映像は入りません。");
  if (f === "gif") notes.push("GIF は 256 色で、半透明は透明か不透明のどちらかになります。書き出す fps を 10〜15 にすると軽くなります(50 まで)。");
  if (f === "webm" && p.bg === "transparent") notes.push("透明な WebM は、対応したソフト(ブラウザ・動画編集ソフトなど)で透けて見えます。");
  if (f !== "mp4" && f !== "mp3" && f !== "wav" && p.bg !== "transparent") notes.push("背景を「透明」にすると、動画を小さくした所や、背景を透明にした所が透けます。");
  $('[data-c="fmtnote"]').innerHTML = notes.map((n) => esc(T(n))).join("<br>");
}
async function openWatermarkVideo(btn) {
  if (st.busy) return;
  pause();
  const base = orderedOverlays().filter((o) => o.kind === "video" && st.t >= o.start && st.t < o.end).map((o) => st.ovEls.get(o.id)?.querySelector("video")).find((v) => v?.readyState >= 2) || null;
  await openWatermark({
    size: P().size, base, notify: (m, k, el) => ctx.notify(m, k, el || btn),
    onApply: async ({ item, rect, natural }) => {
      const [W, H] = P().size;
      const D = total() || 3;
      const o = { id: uid++, kind: "image", src: item.value, name: `💧 ${item.name}`, start: 0, end: r3(D), opacity: r3(rect.opacity), rot: 0,
        x: r3((rect.x + rect.w / 2) / W), y: r3((rect.y + rect.h / 2) / H), w: r3(rect.w / W), h: r3(rect.h / H), aspect: natural[0] / natural[1], wm: true };
      change(() => { P().overlays.push(o); st.sel = { type: "ov", id: o.id }; });
      ctx.notify("透かしを入れました(最初から最後まで・いちばん手前)。位置や大きさはプレビューやメニューで直せます", "info", btn);
    },
  });
}
const EXPORT_HELP = { lookAt, slidePos, applyMotion, applyLoop, pcOn, pcLoop, charFx, adjAt, edgeOf, edgeBlurPx, keyPixels, drawShapeSrc, drawOutline, drawInner, visRect, spd,
  patSig: (o) => PAT_KEYS.map((k) => o[k]),
  textFace: (o, W, H) => {
    const fil = st.ovEls.get(o.id).querySelector(".tfil"), cs = getComputedStyle(fil);
    return { lines: textLinesOf(o, fil, { fw: W, fh: H }), font: (px) => `${cs.fontStyle} ${cs.fontWeight} ${px}px ${cs.fontFamily}` };
  } };
let exportStop = null;
function exportJob() {
  const p = P(), gm = groupMap();
  return { size: p.size, fps: p.fps, bg: p.bg || "black", format: p.format || "mp4", opts: p.export || {}, total: total(), ed: EXPORT_HELP, viewUrl,
    items: orderedOverlays().map((x) => effOv(x, gm)),
    audios: (p.audios || []).filter((a) => a.src && !a.mute).map((a) => { const v = audioView(a); return { src: a.src, start: v.start, in: v.in, out: v.out, speed: v.speed, keepPitch: a.keepPitch !== false, gain: (t) => clamp(volAt(a, t), 0, 4), fadeIn: a.fadeIn || 0, fadeOut: a.fadeOut || 0, fx: a.fx }; }) };
}
async function exportVideo(btn) {
  finishCrop();
  if ((!P().overlays.length && !(P().audios || []).some((a) => a.src)) || st.busy) return;
  pause();
  st.busy = true;
  const busy = $('[data-c="busy"]'), text = $('[data-c="busytext"]'), bar = $('[data-c="busybar"]');
  busy.classList.add("on");
  text.textContent = T("書き出しています…");
  bar.style.width = "0";
  refresh();
  exportStop = new AbortController();
  let wake = null, res = null;
  try {
    wake = await navigator.wakeLock?.request("screen").catch(() => null);
    await document.fonts.ready;
    res = await exportMovie(exportJob(), (i, n, what) => {
      const p = Math.round((i / n) * 100);
      bar.style.width = `${p}%`;
      text.textContent = what === "audio" ? T("音をまとめています…") : T("書き出しています… {0} / {1} コマ({2}%)", i, n, p);
    }, exportStop.signal);
  } catch (e) {
    console.warn(e);
    ctx.notify(T("書き出せませんでした: {0}", e.message), "error", btn);
  } finally {
    wake?.release?.().catch?.(() => {});
    exportStop = null;
    st.busy = false;
    busy.classList.remove("on");
    refresh();
  }
  if (res) { st.dirty = false; await ctx.onExport(res, histTitle()); refresh(true); }
}

function leaveField() {
  const a = document.activeElement;
  if (a && a !== ui && ui.contains(a)) a.blur();
  ui.focus({ preventScroll: true });
}
function bind() {
  $('[data-c="close"]').onclick = () => close();
  $('[data-c="undo"]').onclick = () => undo();
  $('[data-c="redo"]').onclick = () => redo();
  for (const k of ["stage", "frame", "win", "ovl"]) keepInPlace($(`[data-c="${k}"]`), () => k !== "frame" || !ovEdit);
  $('[data-c="export"]').onclick = (e) => exportVideo(e.currentTarget);
  mirrorButtons($('[data-c="outbtns"]'), [$('[data-c="export"]')]);
  $('[data-c="hsave"]').onclick = (e) => histSave(false, e.currentTarget);
  $('[data-c="hist"]').onclick = () => histList();
  $('[data-c="cancel"]').onclick = () => exportStop?.abort();
  $('[data-c="play"]').onclick = () => (st.playing ? pause() : play());
  const guard = (fn) => async (e) => { const b = e.currentTarget; b.disabled = true; try { await fn(); } catch (err) { ctx.notify(err.message, "error", b); } finally { b.disabled = false; refresh(); } };
  $('[data-c="add-text"]').onclick = guard(async () => { await addOverlay("text"); });
  $('[data-c="add-image"]').onclick = guard(() => addFiles("image"));
  $('[data-c="add-video"]').onclick = guard(() => addFiles("video", true));
  $('[data-c="add-pip"]').onclick = guard(() => addFiles("video"));
  $('[data-c="tool-sel"]').onclick = () => toSelectTool();
  $('[data-c="tl"]').addEventListener("pointerdown", (e) => {
    const pd = st.pathDraw, b = e.target.closest?.(".blk"), o = pd && b?.dataset.type === "ov" ? P().overlays.find((x) => x.id === Number(b.dataset.id)) : null;
    if (o && (o.kind === "image" || o.kind === "video")) { pd.target = o.id; setTimeout(() => { if (st.pathDraw) renderInspector(); }, 0); } else toSelectTool();
  }, true);
  $('[data-c="add-mosaic"]').onclick = guard(async () => { await addOverlay("mosaic"); });
  $('[data-c="add-shape"]').onclick = guard(async () => { await addOverlay("shape"); });
  $('[data-c="add-path"]').onclick = guard(async () => { startPathDraw(null); });
  bindPathCv();
  $('[data-c="add-audio"]').onclick = guard(() => addFiles("audio"));
  $('[data-c="dup"]').onclick = () => duplicateSel();
  $('[data-c="wm"]').onclick = (e) => openWatermarkVideo(e.currentTarget);
  $('[data-c="split"]').onclick = () => splitSel();
  $('[data-c="del"]').onclick = () => deleteSel();
  $('[data-c="lock"]').onclick = () => toggleLockSel();
  {
    const sel = $('[data-c="vbg"]'), col = $('[data-c="vbgc"]');
    const sync = () => { const v = viewBg(); sel.value = v.mode; col.value = v.color; col.hidden = v.mode !== "color"; };
    sync();
    const put = () => { setViewBg({ mode: sel.value, color: col.value }); sync(); placeMain(); };
    sel.onchange = put; col.oninput = put;
  }
  attachDroppers(ui, (put) => {
    if (st.playing) pause();
    const r = frameRect(), frame = $('[data-c="frame"]');
    const snap = document.createElement("canvas");
    snap.width = Math.max(1, Math.round(r.fw)); snap.height = Math.max(1, Math.round(r.fh));
    const sg = snap.getContext("2d", { willReadFrequently: true });
    const bg = P().bg || "black";
    sg.fillStyle = bg === "white" ? "#fff" : "#000"; sg.fillRect(0, 0, snap.width, snap.height);
    try { drawScene(sg, $('[data-c="ovl"]').children.length); } catch { }
    ctx.notify(T("プレビューの色を取りたい所を押してください(Esc でやめる)"), "info");
    pickColor(frame, (cx, cy, n) => {
      const fr = frame.getBoundingClientRect();
      const x = Math.floor(((cx - fr.left) / Math.max(1, fr.width)) * snap.width), y = Math.floor(((cy - fr.top) / Math.max(1, fr.height)) * snap.height);
      try { return sg.getImageData(x - (n >> 1), y - (n >> 1), n, n).data; } catch { return null; }
    }, put);
  });
  {
    const sp = $('[data-c="tlsplit"]'), tl = $('[data-c="tl"]'), KEY = () => `cca_generator.vedit.tlh${ui.classList.contains("mob") ? ".sp" : ""}`;
    const apply = (h) => {
      const left = sp.parentElement, tr = left.querySelector(".transport");
      const max = Math.max(80, left.clientHeight - (tr?.offsetHeight || 0) - sp.offsetHeight - (ui.classList.contains("mob") ? 100 : 160));
      tl.style.height = h == null ? "" : `${Math.round(clamp(h, 80, max))}px`;
      placeMain(); renderOverlays(); renderTimeline();
    };
    ui._tlh = () => { let h = 0; try { h = Number(localStorage.getItem(KEY())); } catch { } tl.style.height = h > 0 ? `${h}px` : ""; };
    ui._tlh();
    sp.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const y0 = e.clientY, h0 = tl.offsetHeight;
      sp.classList.add("on");
      sp.setPointerCapture?.(e.pointerId);
      const move = (ev) => apply(h0 - (ev.clientY - y0));
      const up = () => {
        sp.removeEventListener("pointermove", move); sp.removeEventListener("pointerup", up); sp.removeEventListener("pointercancel", up);
        sp.classList.remove("on");
        try { localStorage.setItem(KEY(), String(tl.offsetHeight)); } catch { }
      };
      sp.addEventListener("pointermove", move); sp.addEventListener("pointerup", up); sp.addEventListener("pointercancel", up);
    });
    sp.addEventListener("dblclick", () => { try { localStorage.removeItem(KEY()); } catch { } apply(null); });
  }
  $('[data-c="hide"]').onclick = () => toggleHideSel();
  $('[data-c="group"]').onclick = () => groupSelV(true);
  $('[data-c="ungroup"]').onclick = () => groupSelV(false);
  $('[data-c="zoom"]').oninput = (e) => { st.pxs = Number(e.target.value); renderTimeline(); };
  $('[data-c="follow"]').onclick = (e) => {
    st.follow = !st.follow;
    e.currentTarget.classList.toggle("on", st.follow);
    try { localStorage.setItem("cca_generator.vedit.follow", st.follow ? "1" : "0"); } catch { }
  };
  try { st.follow = localStorage.getItem("cca_generator.vedit.follow") !== "0"; } catch { st.follow = true; }
  $('[data-c="follow"]').classList.toggle("on", st.follow);
  $('[data-c="snap"]').onclick = (e) => {
    st.snap = !st.snap;
    e.currentTarget.classList.toggle("on", st.snap);
    try { localStorage.setItem("cca_generator.vedit.snap", st.snap ? "1" : "0"); } catch { }
  };
  try { st.snap = localStorage.getItem("cca_generator.vedit.snap") !== "0"; } catch { st.snap = true; }
  $('[data-c="stretch"]').onclick = (e) => {
    st.stretch = !st.stretch;
    e.currentTarget.classList.toggle("on", st.stretch);
    try { localStorage.setItem("cca_generator.vedit.stretch", st.stretch ? "1" : "0"); } catch { }
  };
  try { st.stretch = localStorage.getItem("cca_generator.vedit.stretch") === "1"; } catch { st.stretch = false; }
  $('[data-c="stretch"]').classList.toggle("on", st.stretch);
  $('[data-c="snap"]').classList.toggle("on", st.snap);
  $('[data-c="fitfirst"]').onclick = () => change(() => fitFirst());
  bindFrameHl($('[data-sec="export"]'), "cca_generator.vedit.frame", (v) => {
    st.fhl = v;
    $('[data-c="frame"]').style.boxShadow = v.on ? `0 0 0 ${v.w}px ${v.color}` : "";
    if (ui?.classList.contains("open") && P()) { placeMain(); renderOverlays(); }
  });
  sideSplitter($(".main"), "vedit", $(".side"));
  st.secs = { side: setupSections($(".side"), { name: "vedit" }), insp: setupSections($('[data-c="insp"]'), { name: "vedit.insp" }) };
  sectionEditBar($('[data-c="secbar"]'), [st.secs.side, st.secs.insp], { main: $(".main"), name: "vedit" });
  for (const k of ["w", "h", "fps"]) {
    $(`[data-p="${k}"]`).onchange = (e) => {
      const n = Number(e.target.value);
      if (!n) return;
      change(() => {
        if (k === "fps") P().fps = r3(clamp(n, 1, 120));
        else { const sz = [...P().size]; sz[k === "w" ? 0 : 1] = clamp(Math.round(n / 2) * 2, 16, 4096); setFrameSize(sz[0], sz[1]); }
      });
    };
  }
  for (const k of ["format", "bg"]) $(`[data-p="${k}"]`).onchange = (e) => change(() => { P()[k] = e.target.value; });
  const expo = $('[data-c="expopts"]');
  const onExp = (e) => {
    const el = e.target, k = el.dataset.e;
    if (!k) return;
    const v = el.type === "checkbox" ? el.checked : Number(el.value);
    if (el.type !== "checkbox" && (el.value === "" || Number.isNaN(v))) return;
    const b = snapshot();
    P().export = { ...(P().export || {}), [k]: el.type === "checkbox" || el.tagName === "SELECT" ? v : clamp(v, Number(el.min), Number(el.max)) };
    commit(b);
    refresh(true);
  };
  expo.addEventListener("input", onExp);
  expo.addEventListener("change", (e) => { if (e.target.type === "checkbox") onExp(e); });
  const insp = $('[data-c="insp"]');
  bindAdjPanel(insp, {
    get: () => { const s = adjSel(); return s ? adjView(s) : null; },
    apply: (fn, ph) => {
      const s = adjSel();
      if (!s) return;
      if (s.locked) { lockedNotifyV(); return; }
      if (ph.start && !st.adjBefore) st.adjBefore = snapshot();
      if (s.kf?.length && !ph.item) {
        const type = st.sel.type, s0 = selStart(s, type), len = selLen(s, type), tl = r3(clamp(st.t - s0, 0, len));
        const v = adjView(s, type);
        fn(v);
        let k = s.kf.find((x) => Math.abs(x.t - tl) < 0.03);
        if (!k) { k = { t: tl, ...animState(s, AKEYS[kindKey(type, s)], tl) }; s.kf.push(k); s.kf.sort((a, b) => a.t - b.t); }
        if (adjOn(v.adj)) k.adj = { ...v.adj }; else k.adj = {};
        for (const x of ["adjBase", "adjName", "adjK", "adjOff"]) { if (v[x] == null) delete s[x]; else s[x] = v[x]; }
      } else fn(s);
      st.dirty = true;
      if (ph.end && st.adjBefore) { const b = st.adjBefore; st.adjBefore = null; commit(b); }
      if (st.sel?.type === "clip") placeMain(); else renderOverlays();
      if (ph.end) refresh(true);
    },
    stats: () => {
      const s = adjSel();
      if (!s) return null;
      const src = st.sel.type === "clip" ? vmain() : st.ovEls.get(s.id)?.querySelector(s.kind === "image" ? "img" : "video");
      return src ? adjStats(src) : null;
    },
    after: () => { st.adjOpen = !!insp.querySelector('[data-sec="adj"] details.adjd')?.open; delete insp.dataset.for; renderInspector(); },
  });
  insp.addEventListener("toggle", (e) => { if (e.target.matches?.("details.adjd")) st.adjOpen = e.target.open; }, true);
  insp.addEventListener("input", onInspectorInput);
  insp.addEventListener("change", (e) => { if (e.target.type === "checkbox") onInspectorInput(e); });
  insp.addEventListener("click", onInspectorAction);
  const ruler = $('[data-c="ruler"]');
  const seekAt = (e) => { const r = $('[data-c="tlin"]').getBoundingClientRect(); seek((e.clientX - r.left - GUT) / st.pxs); };
  ruler.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    window.getSelection?.()?.removeAllRanges();
    leaveField();
    if (st.playing) pause();
    seekAt(e);
    // 左右の端までドラッグしたら、タイムラインを横スクロールする(端に近いほど速い。ポインターを止めていても続ける)
    const box = $('[data-c="tl"]');
    let x = e.clientX, raf = 0;
    const auto = () => {
      const r = box.getBoundingClientRect(), EDGE = 40;
      const l = r.left + GUT + EDGE - x, rt = x - (r.left + box.clientWidth - EDGE);
      const d = l > 0 ? -Math.ceil(Math.min(l, EDGE * 2) / 3) : rt > 0 ? Math.ceil(Math.min(rt, EDGE * 2) / 3) : 0;
      const before = box.scrollLeft;
      if (d) box.scrollLeft = before + d;
      if (box.scrollLeft !== before) seekAt({ clientX: x });
      raf = requestAnimationFrame(auto);
    };
    const mv = (ev) => { x = ev.clientX; if (!raf) raf = requestAnimationFrame(auto); seekAt(ev); };
    const up = () => { cancelAnimationFrame(raf); for (const [n, f] of [["pointermove", mv], ["pointerup", up], ["pointercancel", up]]) window.removeEventListener(n, f); };
    for (const [n, f] of [["pointermove", mv], ["pointerup", up], ["pointercancel", up]]) window.addEventListener(n, f);
  });
  for (const [zone, el] of [["stage", $('[data-c="stage"]')], ["tl", $('[data-c="tl"]')], ["other", ui]]) {
    el.addEventListener("dragover", (e) => onDragOver(zone, e));
    el.addEventListener("drop", (e) => onDrop(zone, e));
  }
  ui.addEventListener("dragleave", (e) => { if (!e.relatedTarget || !ui.contains(e.relatedTarget)) clearDrop(); });
  $('[data-c="rows"]').addEventListener("pointerdown", (e) => {
    const hit = e.target.closest(".blk");
    if (e.pointerType === "touch" && !hit?.classList.contains("sel")) {
      const x0 = e.clientX, y0 = e.clientY;
      const end = (ev) => {
        window.removeEventListener("pointerup", end); window.removeEventListener("pointercancel", end);
        if (ev.type === "pointercancel" || Math.hypot(ev.clientX - x0, ev.clientY - y0) > 10) return;
        leaveField(); finishCrop(); st.msel = [];
        st.sel = hit ? { type: hit.dataset.type, id: Number(hit.dataset.id) } : null;
        if (hit?.dataset.type === "ov") expandGroupSel(st.sel.id);
        refresh();
      };
      window.addEventListener("pointerup", end); window.addEventListener("pointercancel", end);
      return;
    }
    e.preventDefault();
    window.getSelection?.()?.removeAllRanges();
    leaveField();
    if (e.target.closest(".blk")) startBlockDrag(e);
    else { finishCrop(); st.sel = null; refresh(); }
  });
  $('[data-c="stage"]').addEventListener("pointerdown", (e) => {
    if (!st.eyedrop) return;
    e.stopPropagation();
    e.preventDefault();
    eyedropAt(e);
  }, true);
  const stage = $('[data-c="stage"]');
  stage.addEventListener("wheel", (e) => {
    if (!P().overlays.length) return;
    e.preventDefault();
    setZoom(st.vz.z * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX, e.clientY);
  }, { passive: false });
  stage.addEventListener("pointerdown", (e) => {
    const onBg = e.button === 0 && st.vz.z > 1.001 && !e.target.closest('[data-c="frame"], .ov, .crop, .selfr, button, input, select');
    if (!(e.button === 1 || e.button === 2 || onBg)) return;
    e.preventDefault();
    e.stopPropagation();
    const x0 = e.clientX, y0 = e.clientY, p0 = { ...st.vz };
    stage.classList.add("panning");
    const move = (ev) => { st.vz.px = p0.px + ev.clientX - x0; st.vz.py = p0.py + ev.clientY - y0; placeMain(); renderOverlays(); };
    const up = () => { stage.classList.remove("panning"); window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }, true);
  stage.addEventListener("contextmenu", (e) => e.preventDefault());
  $('[data-c="zin"]').onclick = () => setZoom(st.vz.z * 1.25);
  $('[data-c="zout"]').onclick = () => setZoom(st.vz.z / 1.25);
  $('[data-c="zfit"]').onclick = () => setZoom(1);
  stage.addEventListener("pointerdown", (e) => {
    if (st.cropMode || e.target.closest(".ov, .crop, .selfr")) return;
    if (st.sel?.type === "ov" || st.msel.length) { st.sel = null; st.msel = []; refresh(); }
  });
  window.addEventListener("copy", (e) => {
    if (!ui?.classList.contains("open") || !clipMarkV || isField(e.target)) return;
    e.clipboardData.setData("text/plain", clipMarkV);
    e.preventDefault();
  }, true);
  window.addEventListener("cut", (e) => { if (ui?.classList.contains("open") && clipMarkV && !isField(e.target)) { e.clipboardData.setData("text/plain", clipMarkV); e.preventDefault(); } }, true);
  window.addEventListener("paste", (e) => {
    if (!ui?.classList.contains("open") || document.getElementById("cca-vpick")?.classList.contains("open") || isField(e.target)) return;
    clearTimeout(pasteTimer);
    e.preventDefault();
    e.stopPropagation();
    const txt = (e.clipboardData?.getData("text/plain") || "").replace(/\r\n?/g, "\n");
    const fs = /^cca-(vedit|imgedit):/.test(txt) ? [] : [...(e.clipboardData?.files || [])].filter((x) => fileKind(x));
    if (fs.length) {
      pasteFiles(fs).catch((err) => ctx.notify(`入れられませんでした: ${err.message}`, "error"));
      return;
    }
    if (txt.trim() && !clipMarkV.startsWith("!") && !/^cca-(vedit|imgedit):/.test(txt)) { addOverlay("text", null, { text: txt.slice(0, 2000) }).catch((err) => ctx.notify(err.message, "error")); return; }
    pasteClip();
  }, true);
  window.addEventListener("keydown", (e) => {
    if (!ui?.classList.contains("open") || pdfKey(e) || document.getElementById("cca-vpick")?.classList.contains("open") || watermarkKey(e) || historyKey(e)) return;
    if (selectKey(e)) return;
    e.stopPropagation();
    const t = e.target;
    const inField = t && ui.contains(t) && isField(t);
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (st.pathDraw && !inField && mod && (k === "z" || k === "y") && pathUndoRedoV(!(k === "z" && !e.shiftKey))) { e.preventDefault(); return; }
    if (st.pathDraw && !inField && ["Enter", "Escape", "Backspace", "Delete"].includes(e.key)) {
      e.preventDefault();
      const pd = st.pathDraw;
      if (e.key === "Enter") { if (pd.pts.length >= 3 && !pd.closed) { pathSnapV(); pd.closed = true; } }
      else if (e.key === "Escape") {
        if (pd.pts.length || pd.extra?.length) { pathSnapV(); pd.pts = []; pd.closed = false; pd.extra = []; }
        else endPathDraw();
      } else { pathSnapV(); pd.pts.pop(); if (!pd.pts.length) pd.closed = false; }
      renderPathCv();
      return;
    }
    if (e.key === "Escape") {
      if (ovEdit) { e.preventDefault(); endOvTextEdit(); return; }
      if (st.cropMode) cancelCrop();
      else if (!inField && (st.sel || st.msel.length)) { st.sel = null; st.msel = []; refresh(); }
      else close();
      return;
    }
    if (mod && k === "s" && !e.shiftKey && !e.altKey) { e.preventDefault(); histSave(false, $('[data-c="hsave"]')); return; }
    const typed = inField && isTextField(t) && t.value !== (t._ccaStart ?? t.value);
    if (mod && (k === "z" || k === "y") && !typed) {
      e.preventDefault();
      if (inField) t.blur();
      if (k === "z" && !e.shiftKey) undo(); else redo();
      return;
    }
    if (inField) return;
    if (st.cropMode && e.key === "Enter") { e.preventDefault(); applyCrop(); return; }
    if (mod && k === "c") { if (copySel()) { markClip(); e.preventDefault(); } }
    else if (mod && k === "x") { if (copySel(true)) { markClip(); e.preventDefault(); } }
    else if (mod && k === "g") { e.preventDefault(); groupSelV(!e.shiftKey); }
    else if (mod && k === "v") { pasteTimer = setTimeout(pasteClip, 250); }
    else if (e.key === " ") { e.preventDefault(); st.playing ? pause() : play(); }
    else if (st.pathDraw?.sel?.some((j) => st.pathDraw.pts[j]) && ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key) && !mod) {
      e.preventDefault();
      pathSnapV();
      const n = e.shiftKey ? 10 : 1, dx = e.key === "ArrowLeft" ? -n : e.key === "ArrowRight" ? n : 0, dy = e.key === "ArrowUp" ? -n : e.key === "ArrowDown" ? n : 0;
      for (const j of st.pathDraw.sel) { const q = st.pathDraw.pts[j]; if (q) { q.x += dx; q.y += dy; } }
      renderPathCv();
    }
    else if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key) && !mod) {
      e.preventDefault();
      const n = e.shiftKey ? 5 : 1;
      const dx = e.key === "ArrowLeft" ? -n : e.key === "ArrowRight" ? n : 0, dy = e.key === "ArrowUp" ? -n : e.key === "ArrowDown" ? n : 0;
      if (selOvIds().length) nudgeOvs(dx, dy);
      else if (dx) { if (st.playing) pause(); seek(st.t + dx / (P().fps || 24)); }
    }
    else if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); deleteSel(); }
    else if ((e.ctrlKey || e.metaKey) && k === "d") { e.preventDefault(); duplicateSel(); }
    else if (k === "s" && !e.ctrlKey && !e.metaKey) splitSel();
  }, true);
  window.addEventListener("keyup", (e) => { if (ui?.classList.contains("open")) e.stopPropagation(); }, true);
  ui.addEventListener("focusin", (e) => { if (isTextField(e.target)) e.target._ccaStart = e.target.value; });
  window.addEventListener("resize", () => { if (ui?.classList.contains("open")) { placeMain(); renderOverlays(); renderTimeline(); } });
  vmain().addEventListener("loadeddata", () => placeMain());
  vmain().addEventListener("loadedmetadata", () => { if (st.cur >= 0) syncMain(true); });
  vmain().addEventListener("seeked", () => { if (!st.playing) placeMain(); });
  $('[data-c="win"]').addEventListener("pointerdown", (e) => startClipDrag(e));
  $('[data-c="wbox"]').addEventListener("pointerdown", (e) => { if (e.target.dataset?.h) startClipDrag(e); });
}

// phone layout / PC layout: follows the width unless the user chose one with the button
function setupViewMode() {
  const LS = "cca_generator.vedit.view", mq = matchMedia("(max-width:700px)"), phone = Math.min(screen.width, screen.height) <= 700;
  const meta = document.querySelector('meta[name="viewport"]'), base = meta?.content || "", main = $(".main"), side = $(".side");
  const btn = document.createElement("button");
  let pref = "", last = null;
  try { pref = localStorage.getItem(LS) || ""; } catch { }
  const redraw = () => { if (ui.classList.contains("open")) { placeMain(); renderOverlays(); renderTimeline(); } };
  // 欄を閉じて開き直しても、別の欄へ移って戻っても、前に見ていた所を出す
  const seen = {}, seenKey = () => `${main.dataset.tab}|${main.dataset.tab === "insp" ? `${st.sel?.type || ""}${st.sel?.id ?? ""}` : ""}`;
  const keepSeen = () => { if (side.clientHeight) seen[seenKey()] = side.scrollTop; };
  const setTab = (t) => {
    keepSeen();
    main.dataset.tab = t;
    for (const b of $('[data-c="mntabs"]').children) b.classList.toggle("on", b.dataset.tab === t);
    for (const s of side.querySelectorAll(":scope > section.sec-folded")) s.classList.remove("sec-folded");
    side.scrollTop = seen[seenKey()] || 0;
  };
  // スマホ: 文章編集と同じように、画面のいちばん下の「ツール/タイムライン」で切り替える
  const bar = document.createElement("div");
  bar.className = "mbar";
  bar.innerHTML = `<button type="button" data-pane="tools">${T("ツール")}</button><button type="button" data-pane="tl">${T("タイムライン")}</button>`;
  main.after(bar);
  const show = (k) => { keepSeen(); main.classList.toggle("mnopen", k === "tools"); if (k === "tools") side.scrollTop = seen[seenKey()] || 0; for (const b of bar.children) b.classList.toggle("on", b.dataset.pane === k); requestAnimationFrame(redraw); };
  ui._pane = (k) => { if (ui.classList.contains("mob")) show(k); };
  bar.onclick = (e) => { const b = e.target.closest("button[data-pane]"); if (!b) return; if (b.dataset.pane === "tools" && !main.classList.contains("mnopen") && st.sel) setTab("insp"); show(b.dataset.pane); };
  // スマホのタイムラインの操作: よく使う物を 1 段に並べ、残りは「⋯」で出す
  const tr = $(".transport"), more = document.createElement("button"), brk = document.createElement("span");
  more.type = "button"; more.className = "tmore"; more.textContent = "⋯"; more.title = T("その他の操作");
  more.onclick = () => { more.classList.toggle("on", tr.classList.toggle("more")); requestAnimationFrame(redraw); };
  brk.className = "brk";
  tr.querySelector(".sp").after(more, brk);
  for (const k of ["split", "dup", "del", "lock", "hide"]) $(`[data-c="${k}"]`).classList.add("ed");
  for (const k of ["group", "ungroup", "stretch", "snap", "follow"]) $(`[data-c="${k}"]`).classList.add("ex");
  $('[data-c="zoom"]').closest("label").classList.add("ex");
  const apply = () => {
    const mob = pref ? pref === "sp" : mq.matches, vp = phone && !mob && pref === "pc" ? "width=1100" : base;
    if (meta && meta.content !== vp) meta.content = vp;
    if (mob === last) return;
    last = mob;
    ui.classList.toggle("mob", mob);
    if (mob) $('[data-sec="guide"]').append(btn); else $('[data-c="secbar"]').append(btn);
    btn.textContent = mob ? `🖥 ${T("PC表示にする")}` : `📱 ${T("スマホ表示にする")}`;
    { const more = ["add-video", "add-pip", "add-image", "add-audio"].map((k) => $(`[data-c="${k}"]`)); if (mob) $('[data-c="add-text"]').before(...more); else $('[data-c="split"]').before(...more); }
    { const hs = ["hsave", "hist"].map((k) => $(`[data-c="${k}"]`)); if (mob) $('[data-c="hsout"]').append(...hs); else $('[data-c="export"]').before(...hs); }
    ui._tlh?.();
    requestAnimationFrame(redraw);
  };
  btn.type = "button";
  btn.onclick = () => { const mob = !last; pref = mob ? (mq.matches ? "" : "sp") : (phone || mq.matches ? "pc" : ""); try { localStorage.setItem(LS, pref); } catch { } apply(); };
  $('[data-c="mntabs"]').onclick = (e) => { const b = e.target.closest("button[data-tab]"); if (b) setTab(b.dataset.tab); };
  $('[data-c="mnsplit"]').onpointerdown = (e) => {
    const sp = e.currentTarget, y0 = e.clientY, h0 = side.offsetHeight, H = main.clientHeight;
    e.preventDefault(); sp.setPointerCapture(e.pointerId); sp.classList.add("on");
    sp.onpointermove = (ev) => { side.style.setProperty("--sideh", `${clamp(h0 - ev.clientY + y0, 110, H - 170)}px`); redraw(); };
    sp.onpointerup = sp.onpointercancel = () => { sp.onpointermove = null; sp.classList.remove("on"); };
  };
  setTab("tools");
  show("tools");
  apply();
  mq.addEventListener("change", apply);
}
// 指の操作(画像編集と同じ): プレビューは、2 本指でつまんで拡大・縮小し、指の真ん中の動きで画面を動かす。2 本目の指が触れたら、1 本目の指で始めていた操作は取り消す。
// 2 本指で軽くたたくと元に戻す、3 本指でやり直す。タイムラインは、2 本指で表示の幅を変える
function setupPinch() {
  const tl = $('[data-c="tl"]'), stage = $('[data-c="stage"]');
  {
    const tp = new Map(); let pinch = null, tap = null;
    const mid = () => { const [a, b] = [...tp.values()], q = stage.getBoundingClientRect(); return { x: (a.x + b.x) / 2 - q.left, y: (a.y + b.y) / 2 - q.top, d: Math.hypot(a.x - b.x, a.y - b.y) || 1 }; };
    stage.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "touch") return;
      tp.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (tp.size === 1) tap = { t: performance.now(), n: 1, ok: true, moved: false, at: new Map(), vz: { ...st.vz }, before: snapshot(), un: st.undo.length, redo: [...st.redo], sel: st.sel && { ...st.sel }, msel: [...st.msel] };
      if (tap) { tap.n = Math.max(tap.n, tp.size); tap.at.set(e.pointerId, { x: e.clientX, y: e.clientY }); }
      if (tp.size === 2 && P().overlays.length) {
        e.stopPropagation(); e.preventDefault();
        const first = [...tp.keys()].find((k) => k !== e.pointerId);
        window.dispatchEvent(new PointerEvent("pointerup", { pointerId: first, pointerType: "mouse" }));
        if (tap && (performance.now() - tap.t < 400 || !tap.moved)) { if (st.undo.length > tap.un) { st.undo.length = tap.un; st.redo = tap.redo; } st.sel = tap.sel; st.msel = tap.msel; if (snapshot() !== tap.before) { st.proj = JSON.parse(tap.before); afterLoad(); } else refresh(); }
        const m = mid(), f = frameRect(); pinch = { d0: m.d, z0: st.vz.z, u: (m.x - f.left) / f.fw, v: (m.y - f.top) / f.fh };
      } else if (tp.size > 2) { e.stopPropagation(); e.preventDefault(); }
    }, true);
    window.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "touch" || !tp.has(e.pointerId)) return;
      tp.set(e.pointerId, { x: e.clientX, y: e.clientY });
      { const a = tap?.at.get(e.pointerId); if (a && Math.hypot(e.clientX - a.x, e.clientY - a.y) > 12) { tap.ok = false; tap.moved = true; } }
      if (!pinch) return;
      e.stopPropagation(); e.preventDefault(); if (tp.size < 2) return;
      const m = mid();
      st.vz.z = clamp(pinch.z0 * (m.d / pinch.d0), 0.25, 8);
      stage.classList.toggle("zoomed", st.vz.z > 1.001);
      const f = frameRect();
      st.vz.px += m.x - (f.left + pinch.u * f.fw); st.vz.py += m.y - (f.top + pinch.v * f.fh);
      $('[data-c="zoomp"]').textContent = `${Math.round(st.vz.z * 100)}%`;
      placeMain(); renderOverlays();
    }, true);
    const up = (e) => {
      if (e.pointerType !== "touch" || !tp.has(e.pointerId)) return;
      tp.delete(e.pointerId);
      if (pinch) { e.stopPropagation(); if (!tp.size) pinch = null; } // 残った指では動かさない
      if (e.type !== "pointerup" && tap) tap.ok = false;
      if (!tp.size && tap) {
        const q = tap; tap = null;
        if (q.ok && (q.n === 2 || q.n === 3) && performance.now() - q.t < 450) { st.vz = { ...q.vz }; if (q.n === 2) undo(); else redo(); placeMain(); renderOverlays(); }
      }
    };
    window.addEventListener("pointerup", up, true); window.addEventListener("pointercancel", up, true);
  }
  const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  let from = null;
  tl.addEventListener("touchstart", (e) => { if (e.touches.length === 2) { e.preventDefault(); from = { d: dist(e.touches), pxs: st.pxs }; } }, { passive: false });
  tl.addEventListener("touchmove", (e) => {
    if (!from || e.touches.length !== 2) return;
    e.preventDefault();
    const k = dist(e.touches) / Math.max(1, from.d), cx = (e.touches[0].clientX + e.touches[1].clientX) / 2;
    const x = cx - tl.getBoundingClientRect().left, t = (tl.scrollLeft + x - GUT) / st.pxs;
    st.pxs = clamp(from.pxs * k, 10, 400);
    $('[data-c="zoom"]').value = st.pxs;
    renderTimeline();
    tl.scrollLeft = t * st.pxs + GUT - x;
  }, { passive: false });
  for (const n of ["touchend", "touchcancel"]) tl.addEventListener(n, (e) => { if (e.touches.length < 2) from = null; });
  window.addEventListener("pointercancel", (e) => { window.dispatchEvent(new PointerEvent("pointerup", { pointerId: e.pointerId, clientX: e.clientX, clientY: e.clientY })); });
}

const histHas = () => P().clips.length > 0 || P().overlays.length > 0 || (P().audios || []).length > 0;
function histTitle() {
  const p = P();
  const vids = p.overlays.filter((o) => o.kind === "video").sort((a, b) => a.start - b.start);
  if (vids.length) return `${vids[0].name}${vids.length > 1 ? ` + ${vids.length - 1}` : ""}`;
  const o = p.overlays.find((x) => x.name) || p.overlays.find((x) => x.kind === "text");
  return o ? (o.name || String(o.text || "").split("\n")[0].slice(0, 40)) : "";
}
function histThumb() {
  const r = frameRect();
  const fr = $('[data-c="frame"]').getBoundingClientRect();
  const bg = P().bg || "black";
  return makeThumb(r.fw, r.fh, (g, w, h) => {
    if (bg !== "transparent") { g.fillStyle = bg === "white" ? "#fff" : "#000"; g.fillRect(0, 0, w, h); }
    g.scale(w / r.fw, h / r.fh);
    drawScene(g, $('[data-c="ovl"]').children.length);
    for (const el of $('[data-c="ovl"]').children) {
      if (el.dataset.kind !== "text" || el.style.display === "none") continue;
      const fil = el.querySelector(".tfil");
      const b = fil?.getBoundingClientRect();
      if (!b?.width) continue;
      const cs = getComputedStyle(fil);
      const fs = parseFloat(cs.fontSize) || 16;
      const lines = (fil.textContent || "").split("\n");
      g.save();
      g.font = `${cs.fontWeight} ${fs}px ${cs.fontFamily}`;
      g.fillStyle = cs.color;
      const al = el.style.textAlign === "left" || el.style.textAlign === "right" ? el.style.textAlign : "center";
      g.textAlign = al;
      g.textBaseline = "middle";
      g.globalAlpha = Number(el.style.opacity || 1);
      const cx = (al === "left" ? b.left : al === "right" ? b.right : b.left + b.width / 2) - fr.left, top = b.top - fr.top, lh = b.height / Math.max(1, lines.length);
      lines.forEach((ln, i) => g.fillText(ln, cx, top + lh * (i + 0.5)));
      g.restore();
    }
  }, bg === "transparent");
}
function histSave(auto = false, btn = null) {
  finishCrop();
  if (!ctx.history) return Promise.resolve(null);
  const run = async () => {
    if (!histHas()) { if (!auto) ctx.notify(T("まだ何も入っていません"), "info", btn); return null; }
    const snap = snapshot();
    if (auto && snap === st.hist.sig) return null;
    if (btn) btn.disabled = true;
    try {
      const p = P();
      const item = await saveEntry("video", {
        data: snap, auto, id: auto ? st.hist.sid : "", title: histTitle(),
        info: { size: p.size, dur: r3(total()), clips: p.overlays.filter((o) => o.kind === "video").length, overlays: p.overlays.length, audios: (p.audios || []).length },
        thumb: await histThumb(),
      });
      if (auto) st.hist.sid = item.id;
      st.hist.sig = snap;
      if (!auto) ctx.notify(T("一時保存しました({0})。🕘 履歴から開き直せます", fmtTime(item.updated)), "info", btn);
      return item;
    } catch (e) {
      if (!auto) ctx.notify(`${T("一時保存できませんでした")}: ${e.message}`, "error", btn);
      else console.warn("[CCA Generator] 自動保存できませんでした:", e);
      return false;
    } finally { if (btn) btn.disabled = false; }
  };
  const p = st.hist.q.then(run, run);
  st.hist.q = p.catch(() => null);
  return p;
}
function histTimer(on) {
  clearInterval(st.hist.timer);
  st.hist.timer = on ? setInterval(() => { if (ui?.classList.contains("open") && !st.busy && !st.drag && !st.cropMode) histSave(true); }, HIST_EVERY) : null;
}
async function histList() {
  pause();
  await openHistory({
    kind: "video", notify: (m, k, el) => ctx.notify(m, k, el), current: () => st.hist.sid,
    onOpen: (entry) => histOpen(entry),
  });
  ui.focus({ preventScroll: true });
}
async function histOpen(entry) {
  const p = entry?.data;
  if (!p || !Array.isArray(p.overlays)) throw new Error(T("一時保存の中身を読めませんでした"));
  if (entry.id !== st.hist.sid && (await histSave(true)) === false && !await confirm("今の編集を自動保存できませんでした。それでも開きますか?")) return false;
  pause();
  p.audios = Array.isArray(p.audios) ? p.audios : [];
  p.bg = p.bg || "black";
  p.format = p.format || "mp4";
  p.export = { fps: 0, loop: 0, quality: 85, lossless: false, ...(p.export || {}) };
  p.size = Array.isArray(p.size) ? p.size : [1280, 720];
  p.fps = Number(p.fps) || 24;
  migrateProject(p);
  for (const x of [...p.clips, ...p.overlays, ...p.audios]) if (Number(x.id) >= uid) uid = Number(x.id) + 1;
  for (const el of st.ovEls.values()) el.remove();
  st.ovEls.clear();
  for (const el of st.auEls.values()) el.pause();
  st.auEls.clear();
  const v = vmain();
  v.removeAttribute("src"); v.dataset.src = ""; v.load();
  st.proj = p;
  st.sel = null; st.t = 0; st.undo = []; st.redo = []; st.dirty = false; st.cropMode = false; st.cur = -1;
  afterLoad();
  st.hist.sid = newSid();
  st.hist.sig = snapshot();
  const miss = entry.missing || [];
  if (miss.length) ctx.notify(T("見つからないファイルがあります(消したか、名前や場所を変えた可能性があります): {0}", miss.map(nameOf).join(", ")), "error");
  else ctx.notify(T("「{0}」を開きました", entry.name || entry.title || fmtTime(entry.updated)), "info");
  return true;
}

async function close(force = false) {
  if (!ui?.classList.contains("open")) return;
  if (st.busy) return;
  let keep = true;
  if (!force && st.dirty) {
    const a = await askClose(T("書き出していない変更があります。どうしますか?"), T);
    if (a === "back") return;
    keep = a === "keep";
  }
  const saved = keep ? await histSave(true) : null;
  if (!force && keep && saved === false && !await confirm("一時保存できませんでした。それでも閉じますか?")) return;
  if (saved) ctx.notify(T("編集の内容を一時保存しました(🕘 履歴から開き直せます)"), "info");
  pause();
  histTimer(false);
  ui.classList.remove("open");
}

export async function openVideoEditor(opts) {
  ctx = opts;
  if (!ui) build();
  if (ui.classList.contains("open")) {
    if (st.dirty && !await confirm("書き出していない変更があります。別の動画を開きますか? (今の内容は 🕘 履歴に自動保存されます)")) return;
    if ((await histSave(true)) === false && !await confirm("自動保存できませんでした。それでも続けますか?")) return;
  }
  pause();
  ui.classList.add("open");
  ui.focus();
  st.proj = { v: 26, size: [1280, 720], fps: 24, bg: "black", format: "mp4", export: { fps: 0, loop: 0, quality: 85, lossless: false }, clips: [], overlays: [], audios: [] };
  st.sel = null; st.t = 0; st.undo = []; st.redo = []; st.dirty = false; st.cropMode = false; st.cur = -1;
  for (const el of st.ovEls.values()) el.remove();
  st.ovEls.clear();
  const v = vmain();
  v.removeAttribute("src"); v.dataset.src = ""; v.load();
  await loadMedia();
  refresh();
  if (opts.value) {
    try {
      const info = await probe(opts.value);
      if (info.video === false && info.audio) await addAudioItem(opts.value, 0); else await addClip(opts.value);
      st.undo = []; st.dirty = false; refresh();
    } catch (e) { ctx.notify(`動画を開けませんでした: ${e.message}`, "error"); }
  }
  st.hist.sid = newSid();
  st.hist.sig = snapshot();
  histTimer(true);
}
export const fontApi = {
  use: (c) => { fontCtx = c; },
  load: (refresh = false) => loadFonts(refresh),
  options: (cur) => fontOptions(cur),
  css: (key) => fontCss(key),
  entry: (key) => st.fonts?.find((f) => f.key === (key || st.fontDefault?.key)) || null,
  google: () => openGoogleFonts(),
  onChange: (fn) => { fontListeners.add(fn); return () => fontListeners.delete(fn); },
  fontDir: async () => { if (!st.media.font_dir) await loadMedia(); return st.media.font_dir; },
  defaultKey: () => st.fontDefault?.key || "",
  // CCA のファイルに入れる/取り出すフォント(ユーザーフォルダのもの)
  fileOf: async (key) => {
    const f = st.fonts?.find((x) => x.key === key);
    if (!f || f.css) return null;
    const r = await api.fetchApi(`/cca_generator/videoedit/font_file?key=${encodeURIComponent(key)}`);
    return r.ok ? { info: f, blob: await r.blob() } : null;
  },
  addFile: async (info, data) => {
    await loadFonts();
    if (st.fonts?.some((x) => x.key === info.key)) return;
    const face = { name: `cca-vf-${st.fontFaces.size + 1}`, ok: false };
    const ff = new FontFace(face.name, data);
    await ff.load();
    document.fonts.add(ff);
    face.ok = true;
    st.fonts = [...(st.fonts || []), info];
    st.fontFaces.set(info.key, face);
  },
  faceKey: (name) => { for (const [k, v] of st.fontFaces) if (v.name === name) return k; return ""; },
};
window.CCA_VEDIT = { state: st, seek: (t) => seek(t), total: () => total(), refresh: () => refresh(), GUT, histSave: (auto) => histSave(auto), snapshot: () => snapshot(), migrate: (p) => migrateProject(p) };

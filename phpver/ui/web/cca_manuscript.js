import "./cca_dbg.js";
import { T } from "./cca_i18n.js";
import { baseCss, esc, post, get, lsGet, lsSet, llmHtml, llmBind, llmLoadInfo, llmConfig, llmInfo, jobEstimate, fmtDuration, dlRepaint } from "./cca_story.js";
import { api } from "../../scripts/api.js";
import { fontApi } from "./cca_fontslist.js";
import { enhanceNotes, fieldInfo, sectionCss, viewBg, setViewBg } from "./cca_text.js";
import { mountShelf, shelfHtml, shelfCurrent } from "./cca_shelf.js";
import { saveEntry, openHistory, newSid, fmtTime, HIST_EVERY } from "./cca_history.js";
import { sideSplitter, askClose, askYesNo, askText, askNotice } from "./cca_shapes.js";
import { HL, createWordEditor, wordCss, wordPaperCss, fromText, toNotation, cleanHtml, bindShift, bindTake, defWf, defMargins, WPAGES, pageMm } from "./cca_word.js";
import { docxParts, readDocx, office, plainText } from "./cca_docx.js";

const PAGES = { A4: [210, 297], A5: [148, 210], B5: [182, 257], B6: [128, 182], "文庫(A6)": [105, 148], 新書: [103, 182], 四六判: [127, 188] };
const KEY = "cca_ms_prefs";
const SRV = { prefs: {}, presets: {}, ignored: [], loaded: false };
let srvTimer = 0; const srvDirty = new Set();
async function loadSrv() {
  try {
    const j = await (await api.fetchApi("/cca_generator/ms_data", { cache: "no-store" })).json();
    if (j.ok) { SRV.prefs = j.prefs || {}; SRV.presets = j.presets || {}; SRV.ignored = j.ignored || []; }
    const old = lsGet(KEY, null), oldPre = lsGet("cca_ms_presets", null), oldIgn = lsGet("cca_proof_ignored", null);
    if (old && typeof old === "object" && !Object.keys(SRV.prefs).length) SRV.prefs = old;
    if (oldPre && typeof oldPre === "object") for (const kind of ["fmt", "colo"]) for (const [n, v] of Object.entries(oldPre[kind] || {})) if (!SRV.presets[`${kind}::${n}`]) SRV.presets[`${kind}::${n}`] = v;
    if (Array.isArray(oldIgn)) SRV.ignored = [...new Set([...oldIgn, ...SRV.ignored])].slice(-300);
    if (old || oldPre || oldIgn) { saveSrv(); for (const k of [KEY, "cca_ms_presets", "cca_proof_ignored"]) try { localStorage.removeItem(k); } catch { } }
  } catch (e) { console.warn(e); }
  SRV.loaded = true;
}
function saveSrv(...parts) {
  for (const p of parts.length ? parts : ["prefs", "presets", "ignored"]) srvDirty.add(p);
  clearTimeout(srvTimer);
  srvTimer = setTimeout(() => { const body = {}; for (const p of srvDirty) body[p] = SRV[p]; srvDirty.clear(); api.fetchApi("/cca_generator/ms_data", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch((e) => console.warn(e)); }, 300);
}
const prefSet = (k, v) => { SRV.prefs = { ...SRV.prefs, [k]: v }; saveSrv("prefs"); };
function migFmt(f) {
  const o = { ...f };
  for (const k of ["head", "foot"]) {
    const v = o[k + "Font"];
    if (typeof v === "string" && /^[ns]:/.test(v)) { if (v[0] === "s") { o[k + "UseSpecial"] = true; o[k + "FontKey"] = v.slice(2); o[k + "Font"] = ""; } else o[k + "Font"] = v.slice(2); }
  }
  if (o.edgeMirror !== undefined) { if (o.headMirror === undefined) o.headMirror = o.edgeMirror; if (o.footMirror === undefined) o.footMirror = o.edgeMirror; delete o.edgeMirror; }
  return o;
}
const fmtPrefs = () => { const f = SRV.prefs.fmt; return f && typeof f === "object" ? migFmt(f) : {}; };
const fmtRemember = () => { const { headText, ...f } = M.fmt; prefSet("fmt", f); };
// 太字の太さ(文字の大きさに対する倍)。縁取りの太さとして使う
const bwv = (v) => { const n = +v; return (Number.isFinite(n) ? Math.min(0.3, Math.max(0, n)) : 0.08) + "em"; };
const bwApply = () => { try { document.documentElement.style.setProperty("--cca-bw", bwv(M.word ? M.wf?.bold : M.fmt?.bold)); } catch { } };
const defFmt = () => ({ ...baseFmt(), ...fmtPrefs() });
const baseFmt = () => ({ mdDir: "assets", vertical: true, genko: false, cols: 1, gap: 2, cpl: 40, lines: 17, size: 9, pitch: 1.75, bold: 0.08, page: "文庫(A6)", mt: 15, mb: 12, ml: 15, mr: 15, bind: 0, bindSide: "left", bindWrap: true, bleed: false, font: "", fontKey: "", useSpecial: false, pdfMode: "300", pdfStyle: true, pdfSpread: false, imgFmt: "png", imgDpi: "300", head: "title", headPages: "", headText: "", headSep: " - ", headV: "top", headH: "center", headPy: 4, headPx: 50, headSize: 8, headFont: "", headUseSpecial: false, headFontKey: "", headSame: true, headColor: "#000000", foot: true, footFrom: 1, footStart: 1, footV: "bottom", footH: "center", footPy: 96, footPx: 50, footSize: 8, footFont: "", footUseSpecial: false, footFontKey: "", footSame: true, footColor: "#000000", headMirror: true, footMirror: true, indent: true, chapterNewPage: true, titlePage: true, auto: true, lineNo: false, pageBg: "#ffffff", pageFg: "#000000", pageClear: false });
const EDGE_CUSTOM = { headV: "headPy", headH: "headPx", footV: "footPy", footH: "footPx" };
const PRESET_PCT = { top: 4, mid: 50, bottom: 96, left: 4, center: 50, right: 96 };
const defCover = () => ({ posY: 50, on: false, img: "", mode: "full", sub: "", size: 2.4, color: "#ffffff", pos: "mid", shade: true, gray: false, back: false, backText: "", backImg: "", backMode: "text" });
const defColo = () => ({ hpos: "center", px: 50, py: 50, on: false, date: "", edition: "", publisher: "", printer: "", contact: "", isbn: "", extra: "", pos: "bottom", size: 0.9, dir: "", logos: [] });
const defToc = () => ({ on: false, pos: "front", leader: "dot", gap: 1, cols: 0, width: 0, align: "start", off: 0, size: 1, lead: 0, indent: 1 });
const defTp = () => ({ title: "", sub: "", author: "", pos: "mid", py: 50, hpos: "center", px: 50, size: 2.4, subSize: 1.4, authorSize: 1.2, gap: 2, dir: "" });
const TOC_MARK = /^\[\[(?:目次|toc)\]\][ \t]*$/m;
const lastAuthor = () => String(SRV.prefs.author || "");
// page background image (frames, patterns): drawn under the text of each page
const defPbg = () => ({ on: false, img: "", w: 0, h: 0, opacity: 100, fit: "fill", scale: 100, x: 50, y: 50, inset: 0, pages: "all", list: "", mirror: false, gray: false });
const blank = () => ({ word: true, md: false, html: "", comments: {}, alt: null, wf: defWf(), title: "無題の原稿", author: lastAuthor(), text: "", images: {}, mdImg: {}, imgOpts: {}, free: {}, cover: defCover(), fmt: defFmt(), tp: defTp(), colo: defColo(), toc: defToc(), pbg: defPbg() });
const withDefaults = (d) => ({ ...blank(), ...d, word: "word" in d ? !!d.word : !String(d.text || "").trim() && !d.md, wf: { ...defWf(), ...(d.wf || {}) }, author: d.author || lastAuthor(), imgOpts: d.imgOpts || {}, mdImg: d.mdImg || {}, free: d.free || {}, fmt: { ...defFmt(), useSpecial: !!d.fmt?.fontKey, ...migFmt(d.fmt || {}) }, cover: { ...defCover(), ...(d.cover || {}) }, tp: { title: "", sub: "", author: "", ...(d.tp || {}) }, colo: { ...defColo(), ...(d.colo || {}) }, pbg: { ...defPbg(), ...(d.pbg || {}) }, toc: { ...defToc(), ...(d.toc || (TOC_MARK.test(String(d.text || "")) ? { on: true, pos: "custom" } : {})) } });
const NORMAL_FONTS = [["", "標準(明朝)"], ["Yu Mincho", "游明朝"], ["Hiragino Mincho ProN", "ヒラギノ明朝"], ["MS Mincho", "MS 明朝"], ["Noto Serif JP", "Noto Serif JP(明朝)"],
  ["Yu Gothic", "游ゴシック"], ["Meiryo", "メイリオ"], ["Hiragino Kaku Gothic ProN", "ヒラギノ角ゴ"], ["Noto Sans JP", "Noto Sans JP(ゴシック)"]];
const BASE_STACK = '"Yu Mincho","Hiragino Mincho ProN","MS Mincho",serif';
function fontStack(f) {
  const sp = f.useSpecial && f.fontKey ? fontApi.css(f.fontKey).fontFamily : "";
  return (sp ? sp.replace(/,\s*sans-serif$/, "") + "," : "") + (f.font ? `"${f.font}",` : "") + BASE_STACK;
}
let rBar = null;
let ui = null, ctx = null, M = blank(), pid = "", undo = [], redo = [], issues = [], layoutPages = [], timer = 0;

const $ = (s) => ui.querySelector(s);
const $$ = (s) => [...ui.querySelectorAll(s)];
const close = async () => {
  let keep = true;
  if (api.guest && histHas() && histSnap() !== hist.sig) {
    const a = await askClose(T("ゲストの一時保存は、お使いのブラウザに残ります。ブラウザのデータを消すと、一時保存も無くなります。終了しますか？"), T);
    if (a === "back") return;
    keep = a === "keep";
  }
  const saved = keep ? await histSave(true) : null;
  if (saved === false && !(await askYesNo(T("一時保存できませんでした。それでも閉じますか?"), { T }))) return;
  if (saved) msg(T("編集の内容を一時保存しました(🕘 履歴から開き直せます)"));
  histTimer(false); ui.classList.remove("open");
};
const msg = (t, k = "info") => ctx?.notify ? ctx.notify(t, k, null, { toast: true }) : askNotice(t, { T });

function css() {
  baseCss("cca-ms");
  if (document.getElementById("cca-ms-style2")) return;
  const s = document.createElement("style");
  const paper = document.createElement("style");
  paper.id = "cca-word-paper";
  paper.textContent = wordPaperCss;
  document.head.appendChild(paper);
  s.id = "cca-ms-style2";
  s.textContent = sectionCss("#cca-ms") + wordCss + `
#cca-ms .aist{font-size:13px;line-height:1.6;color:var(--text);background:color-mix(in srgb,var(--warn,#d4a017) 16%,var(--card,#161a20));border:1px solid color-mix(in srgb,var(--warn,#d4a017) 60%,transparent);border-radius:6px;padding:6px 10px;margin:4px 0 6px}
#cca-ms .aist.ok{background:color-mix(in srgb,var(--ok,#3db4a6) 14%,var(--card,#161a20));border-color:color-mix(in srgb,var(--ok,#3db4a6) 55%,transparent)}
#cca-ms .aist:empty{display:none}
#cca-ms ol.steps{margin:4px 0 0;padding-left:1.4em;font-size:13px;line-height:1.7}
#cca-ms .main{grid-template-columns:var(--lw,330px) minmax(0,1fr) var(--rw,minmax(0,1fr))}
#cca-ms .col.m{border-right:1px solid var(--border,#303744)}
#cca-ms .edwrap{position:relative;flex:1;min-height:200px;border:1px solid var(--border,#3a4250);border-radius:6px;overflow:hidden;display:flex}
#cca-ms .gut{white-space:pre;overflow:hidden;text-align:right;padding:6px 6px;color:var(--muted,#9fb0c2);font:13px/1.8 monospace;border-right:1px solid var(--border,#3a4250);background:var(--card2,#20252e)}
#cca-ms .edin{position:relative;flex:1;min-width:0}
#cca-ms .dfo{position:absolute;inset:0;z-index:5;display:flex;flex-direction:column;background:var(--card,#1a1e25);border:2px solid var(--accent,#3db4a6);border-radius:6px;box-sizing:border-box}
#cca-ms .dfo.old{border-color:var(--err,#e2625f)}
#cca-ms .dfh{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;padding:6px 8px;border-bottom:1px solid var(--border,#3a4250);background:var(--card2,#20252e)}
#cca-ms .dfh .note{margin:0}
#cca-ms .dfh button.dfx{background:var(--err,#e2625f);border-color:var(--err,#e2625f);color:#fff;font-weight:700}
#cca-ms .dfb{flex:1;overflow:auto;margin:0;padding:6px 8px;white-space:pre-wrap;word-break:break-all;font:14px/1.8 system-ui,"Yu Gothic UI",Meiryo,sans-serif;color:var(--text,#e4e7eb)}
#cca-ms .dfb del{background:color-mix(in srgb,var(--err,#e2625f) 38%,transparent);text-decoration:line-through}
#cca-ms .dfb ins{background:color-mix(in srgb,var(--ok,#3db46b) 38%,transparent);text-decoration:none}
#cca-ms .dfb .dfgap{display:inline-block;width:6px;height:1.1em;vertical-align:middle;background:var(--accent,#3db4a6);border-radius:2px}
#cca-ms .freeed{min-height:10em;max-height:45vh;overflow:auto;margin-top:6px;padding:8px 10px;line-height:1.7;font-size:14px;background:var(--sel-bg,var(--card,#0e1115));color:var(--sel-fg,var(--text,#e4e7eb));border:1px solid var(--sel-border,var(--border,#3a4250));border-radius:6px;outline:none;white-space:normal}
#cca-ms .freeed:empty::before{content:attr(data-ph);color:var(--muted,#9fb0c2)}
#cca-ms .hl,#cca-ms .src{position:absolute;inset:0;margin:0;padding:6px 8px;font:14px/1.8 system-ui,"Yu Gothic UI",Meiryo,sans-serif;white-space:pre-wrap;word-break:break-all;overflow:auto;scrollbar-gutter:stable;border:0;box-sizing:border-box}
#cca-ms .hl{color:transparent;pointer-events:none;overflow:hidden}
#cca-ms .src{background:transparent !important;border:0 !important;resize:none;width:100%;border-radius:0}
#cca-ms mark{background:color-mix(in srgb,var(--accent,#3db4a6) 40%,transparent);color:transparent;border-radius:2px}
#cca-ms mark.cur{outline:2px solid var(--accent,#3db4a6)}
#cca-ms .pv{overflow:auto;background:color-mix(in srgb,var(--bg,#1a1e25) 85%,#000);padding:10px;display:flex;flex-wrap:wrap;gap:14px;align-content:flex-start;flex:1}
#cca-ms .pv.rtl{flex-direction:row-reverse}
#cca-ms .pv{-webkit-text-size-adjust:100%;text-size-adjust:100%}
#cca-ms .tabs{display:flex;gap:4px;flex-wrap:wrap}#cca-ms .tabs button{flex:1 1 auto}
#cca-ms .main.pve{grid-template-columns:var(--lw,330px) minmax(0,1fr)}#cca-ms .main.pve .col.m{display:none}
#cca-ms .pv.edit .ln[contenteditable]{cursor:text;outline:1px dashed color-mix(in srgb,var(--accent,#3db4a6) 35%,transparent)}
#cca-ms .pv.edit .ln[contenteditable]:focus{outline:2px solid var(--accent,#3db4a6);background:color-mix(in srgb,var(--accent,#3db4a6) 22%,transparent)}
#cca-ms .imgrow{display:flex;gap:8px;border-top:1px solid var(--border,#303744);margin-top:8px;padding-top:6px}
#cca-ms .mdpv{background:#fff;color:#222;max-width:820px;margin:16px auto;padding:28px 36px;border-radius:6px;box-shadow:0 2px 10px #0004;font:15px/1.8 system-ui,"Yu Gothic UI",Meiryo,sans-serif;writing-mode:horizontal-tb;direction:ltr;text-align:left;overflow-wrap:anywhere}
#cca-ms .mdpv h1,#cca-ms .mdpv h2{border-bottom:1px solid color-mix(in srgb,currentColor 25%,transparent);padding-bottom:4px}
#cca-ms .mdpv code{background:color-mix(in srgb,currentColor 10%,transparent);padding:1px 4px;border-radius:3px;font-family:Consolas,monospace}
#cca-ms .mdpv pre{background:color-mix(in srgb,currentColor 8%,transparent);padding:10px;border-radius:4px;overflow:auto}#cca-ms .mdpv pre code{background:none;padding:0}
#cca-ms .mdpv blockquote{margin:8px 0;padding:2px 12px;border-left:4px solid color-mix(in srgb,currentColor 30%,transparent);color:color-mix(in srgb,currentColor 75%,transparent)}
#cca-ms .mdpv table{border-collapse:collapse}#cca-ms .mdpv th,#cca-ms .mdpv td{border:1px solid color-mix(in srgb,currentColor 30%,transparent);padding:4px 8px}#cca-ms .mdpv th{background:color-mix(in srgb,currentColor 8%,transparent)}
#cca-ms .mdpv hr{border:0;border-top:1px solid color-mix(in srgb,currentColor 30%,transparent)}
#cca-ms .mdpv.mdpv.mdpv :not(blockquote){color:inherit!important}
#cca-ms .mdpv img{max-width:100%}#cca-ms .mdpv a{color:inherit;text-decoration:underline}
#cca-ms.md [data-t="fmt"],#cca-ms.md [data-t="cover"],#cca-ms.md [data-t="ill"],#cca-ms.md [data-tab="fmt"],#cca-ms.md [data-tab="cover"],#cca-ms.md [data-tab="ill"]{display:none!important}
#cca-ms.md [data-tab="out"]:not([data-mdok]){display:none!important}
#cca-ms.md [data-x]:not([data-x="md"]){display:none!important}#cca-ms:not(.md) [data-mdonly]{display:none!important}
#cca-ms.md [data-k="pcount"],#cca-ms.md [data-k="pvlbl"]{display:none!important}
#cca-ms .imgrow>img{width:64px;height:64px;object-fit:contain;background:#fff;border-radius:4px;flex:none}
#cca-ms .imgrow .grow{flex:1;min-width:0}#cca-ms .imgrow input[type=range]{width:100%}
#cca-ms .pdfwork{position:fixed;left:-30000px;top:0;pointer-events:none}
#cca-ms .code{font:12px monospace;border:1px solid var(--border,#3a4250);border-radius:6px;padding:3px 6px;margin-top:4px;user-select:text;word-break:break-all}
#cca-ms .iss{border-top:1px solid var(--border,#303744);margin-top:5px;padding-top:4px;font-size:12px}
#cca-ms .nav{font-size:12.5px}
#cca-ms .nav [role=tree]{display:block}
#cca-ms .nav .ti{display:block;outline:none}
#cca-ms .nav .tr{display:flex;align-items:center;gap:4px;height:24px;padding-right:6px;padding-left:calc(var(--lv,0) * 14px + 4px);cursor:pointer;border-radius:4px;min-width:0;background-image:repeating-linear-gradient(to right,transparent 0 13px,var(--border,#3a4250) 13px 14px);background-size:calc(var(--lv,0) * 14px) 100%;background-repeat:no-repeat}
#cca-ms .nav .tr:hover{background-color:color-mix(in srgb,var(--accent,#3db4a6) 14%,transparent)}
#cca-ms .nav .ti:focus-visible>.tr{outline:2px solid var(--accent,#3db4a6);outline-offset:-2px}
#cca-ms .nav .ti[aria-current=true]>.tr{background-color:color-mix(in srgb,var(--accent,#3db4a6) 24%,transparent)}
#cca-ms .nav .tg{flex:none;width:14px;height:14px;position:relative}
#cca-ms .nav .tg.has::before{content:"";position:absolute;left:4px;top:3px;width:5px;height:5px;border:solid var(--muted,#9fb0c2);border-width:0 1.5px 1.5px 0;transform:rotate(-45deg);transition:transform .12s}
#cca-ms .nav .ti[aria-expanded=true]>.tr>.tg.has::before{transform:rotate(45deg);top:2px}
#cca-ms .nav .tt{flex:1 1 auto;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#cca-ms .nav .tt.h1{font-weight:700;font-size:13px}#cca-ms .nav .tt.h2{font-weight:600}
#cca-ms .nav .no{flex:none;min-width:2em;text-align:right;font-style:normal;color:var(--muted,#9fb0c2);font-size:11px}
#cca-ms .nav [role=group][hidden]{display:none}
#cca-ms .igbox{border:1px solid var(--border,#c6c0b6);border-radius:6px;margin:4px 0 8px;overflow:hidden}
#cca-ms .ighd{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:4px 6px 4px 8px;background:var(--card2,#e2ddd2);font-size:12px}
#cca-ms .igbox button{padding:2px 10px;font-size:12px;min-height:0;height:auto;flex:none}
#cca-ms .iglist{max-height:10.5em;overflow:auto}
#cca-ms .igrow{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:8px;padding:3px 6px 3px 8px;border-top:1px solid var(--border,#c6c0b6);font-size:12.5px}
#cca-ms .igrow .igt{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#cca-ms .col.l select,#cca-ms .col.l input[type=text],#cca-ms .col.l textarea{max-width:100%;min-width:0;box-sizing:border-box;text-overflow:ellipsis}
#cca-ms .col.l button{max-width:100%;white-space:normal;overflow-wrap:anywhere;height:auto;min-height:26px;line-height:1.3}
#cca-ms .col.l .row{flex-wrap:wrap}#cca-ms .col.l .row>*{min-width:0}
#cca-ms .col.l label.f,#cca-ms .col.l .note{overflow-wrap:anywhere;min-width:0}
#cca-ms .col.l label.f>select,#cca-ms .col.l label.f>input[type=text],#cca-ms .col.l label.f>input[type=number],#cca-ms .col.l label.f>input[type=color],#cca-ms .col.l label.f>textarea{display:block;margin-top:3px}\n#cca-ms .col.l label.f>select,#cca-ms .col.l label.f>input[type=text],#cca-ms .col.l label.f>textarea{width:100%}\n#cca-ms label.f{font-size:13px}\n#cca-ms label.row{flex-wrap:nowrap}\n#cca-ms label.row>span{flex:1 1 auto;min-width:0}\n#cca-ms button.ib{flex:0 0 22px!important;width:22px!important;min-width:22px}\n#cca-ms .f>select{width:100%;max-width:100%;box-sizing:border-box}\n#cca-ms .row:has(>label.f){align-items:flex-start}\n#cca-ms label.f>.lt{display:inline;margin-right:6px}\n#cca-ms label.f.ck{display:flex;align-items:center;gap:6px;color:var(--text);cursor:pointer}\n#cca-ms .row>.ibox{flex:1 1 100%}\n#cca-ms .ibox{font-size:13px;line-height:1.6;margin:4px 0 6px}
#cca-ms .col.l .row>label.f{flex:1 1 84px}
#cca-ms .col.l input[type=checkbox]{margin-right:4px}
#cca-ms .ibox{background:color-mix(in srgb,var(--text,#d5dbe2) 7%,var(--card,#20252e));border:1px solid var(--border,#303744);font-weight:400}
#cca-ms section>h3{margin:0 0 6px;font-size:14px;font-weight:700}
#cca-ms section>h4{font-size:16px;font-weight:700;margin:0 0 8px}
#cca-ms h5.sub{font-size:15px;font-weight:700;margin:16px 0 8px;padding:8px 0 0 8px;border-top:1px solid var(--border,#3a4250);border-left:4px solid var(--accent,#3db4a6);color:var(--text)}

#cca-ms .sub2{margin:6px 0 10px 24px;padding:4px 0 4px 12px;border-left:3px solid color-mix(in srgb,var(--accent,#3db4a6) 70%,transparent)}
#cca-ms .sub2 .lb{font-size:12px;font-weight:600;color:var(--text);margin:2px 0 4px}
#cca-ms .sub2 label.f{font-size:12px;font-weight:400}
#cca-ms .sub2 label.f.ck{font-size:12px;font-weight:400}
#cca-ms .sub2{margin-left:14px;padding-left:10px;border-left:3px solid var(--accent,#3db4a6)}
#cca-ms .sub2 h5.sub:first-child{border-top:0;margin-top:4px;padding-top:0}
#cca-ms label.f.ck{display:flex;align-items:center;gap:6px;font-size:13px}
#cca-ms label.f>.lt{font-weight:600}
#cca-ms label.f.ck>.lt{font-weight:400;margin-right:0}
#cca-ms .col.l .card>input[type=text]{display:block;width:100%;box-sizing:border-box;margin-top:4px}
#cca-ms .col.l .card>.row{flex-wrap:wrap;align-items:center;gap:4px;margin-top:4px}
`;
  document.head.appendChild(s);
  const p = document.createElement("style");
  p.id = "ms-page-style";
  p.textContent = `
.msp .pg,.msp .pg .ln,.msp .pg .ph,.msp .pg .toc,.msp .pg .blk{color:#000!important}
.msp .pg.pvc .ln,.msp .pg.pvc .ph,.msp .pg.pvc .toc,.msp .pg.pvc .blk{color:inherit!important}
.msp .pg{background:#fff!important;color:#000;position:relative;box-shadow:0 2px 10px #0008;flex:none;overflow:hidden;content-visibility:auto}
.msp .pg .body{position:absolute;display:flex;gap:2em}
.msp .pg.v .body{flex-direction:column}
.msp .blk{display:block;flex:none}
.msp .pg.v .blk{writing-mode:vertical-rl}
.msp .ln{white-space:pre;display:block;flex:none;position:relative}
.msp .pg.v .ln{text-orientation:upright}
.msp .pg.v .vd{text-orientation:sideways}
.msp .pg.genko .ln{background-image:repeating-linear-gradient(to right,#c66 0 1px,transparent 1px 1em);outline:1px solid #c66}
.msp .pg.genko.v .ln{background-image:repeating-linear-gradient(to bottom,#c66 0 1px,transparent 1px 1em)}
.msp .hw{display:inline-block;width:1em;text-align:center;text-orientation:upright}
.msp :is(b,strong,span:not(.ln)[style*="font-weight: bold"],span:not(.ln)[style*="font-weight:bold"]){-webkit-text-stroke:var(--cca-bw,.08em) currentColor}.msp ruby{ruby-position:over;ruby-align:center}.msp ruby rt{font-size:.5em}
.msp em.sesame{font-style:normal;text-emphasis:filled sesame;-webkit-text-emphasis:filled sesame}
.msp .pg.v em.sesame{text-emphasis-position:over right}
.msp .ph{position:absolute;font-size:8pt;color:#000;white-space:nowrap}
.msp .imgp{position:absolute;display:flex;align-items:center;justify-content:center}
.msp .imgp img{max-width:100%;max-height:100%}
.msp .ph.mk{border:1px dashed #c66;padding:2px 6px;color:#c33}
.msp .toc{display:flex;align-items:center;gap:.4em}
.msp .toc>.tt{min-width:0;overflow:hidden;text-overflow:ellipsis}
.msp .toc i{flex:1;min-inline-size:1em;block-size:0;border-block-end:1px dotted currentColor}
.msp .toc i.ld-mid{border-block-end:3px dotted currentColor}.msp .toc i.ld-line{border-block-end:1px solid currentColor}
.msp .toc i.ld-dash{border-block-end:1px dashed currentColor}.msp .toc i.ld-none{border-block-end:0}
.msp .pg.v .toc>.tt{min-width:auto}
.msp .lnno{position:absolute;font:7pt monospace;color:#c33;left:-3.2em;width:3em;text-align:right;writing-mode:horizontal-tb}
.msp .pg.v .lnno{left:auto;top:-1.4em;width:auto;text-align:center}
.msp .cov{position:absolute;inset:0;overflow:hidden}
.msp .pdfwork .pg{content-visibility:visible !important;zoom:1 !important;box-shadow:none}
`;
  document.head.appendChild(p);
}

const KINSOKU_HEAD = "、。，．）〕］｝〉》」』】！？ゃゅょっゎァィゥェォッャュョヮー…‥々ゝゞヽヾ";
const KINSOKU_END = "（〔［｛〈《「『【";
const ruby = (t) => t.replace(/[|｜]([^《》\n]+)《([^》\n]+)》/g, "\u0001$1\u0002$2\u0003").replace(/([一-鿿々〆]+)《([^》\n]+)》/g, "\u0001$1\u0002$2\u0003");
function tokens(line, raw) {
  line = line.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
  if (raw) return [...line].map((c) => ({ t: c, n: 1 }));
  const s = ruby(line.replace(/\[\[((?:大|小|太|斜|下|消|\d{2,3}%)+):([^\]\n]+)\]\]/g, "\u0006$1\u0008$2\u0007").replace(/《《([^》\n]+)》》/g, "\u0004$1\u0005"));
  const out = [];
  const scan = (str, st) => {
    const zz = st.z || 1;
    for (let i = 0; i < str.length;) {
      const c = str[i];
      if (c === "\u0001") { const a = str.indexOf("\u0002", i), b = str.indexOf("\u0003", a); const base = str.slice(i + 1, a), rt = str.slice(a + 1, b); out.push({ ...st, t: base, r: rt, n: Math.max([...base].length, [...rt].length * 0.5) * zz }); i = b + 1; }
      else if (c === "\u0006") {
        const a = str.indexOf("\u0008", i), b = str.indexOf("\u0007", a), sy = styOf(str.slice(i + 1, a));
        scan(str.slice(a + 1, b), { z: sy.z || st.z, b: sy.b || st.b, i: sy.i || st.i, u: sy.u || st.u, s: sy.s || st.s }); i = b + 1;
      }
      else if (c === "\u0004") { const b = str.indexOf("\u0005", i); const tx = str.slice(i + 1, b); out.push({ ...st, t: tx, em: true, n: [...tx].length * zz }); i = b + 1; }
      else { const cp = String.fromCodePoint(str.codePointAt(i)); out.push({ ...st, t: cp, n: zz }); i += cp.length; }
    }
  };
  scan(s, {});
  return out;
}
const SZ = { 大: 1.5, 小: 0.7 };
const szOf = (v) => SZ[v] || Math.min(4, Math.max(0.3, parseInt(v, 10) / 100 || 1));
function styOf(v) {
  const r = { z: 0, b: /太/.test(v), i: /斜/.test(v), u: /下/.test(v), s: /消/.test(v) };
  const m = /大|小|\d{2,3}%/.exec(v); if (m) r.z = szOf(m[0]);
  return r;
}
const isHalf = (ch) => /[ -~｡-ﾟ]/.test(ch);
// two or more dashes (——) or ellipses (……) in a row stand up in vertical writing (along the text)
const vDash = (h) => h.replace(/[—―─]{2,}|[…‥]{2,}/g, (m) => `<span class="vd">${m}</span>`);
function lineHtml(toks) {
  return vDash(toks.map((k) => {
    let h;
    if (k.r) h = `<ruby>${k.t.split("").map((c) => esc(c)).join("")}<rt>${esc(k.r)}</rt></ruby>`;
    else if (k.em) h = `<em class="sesame">${esc(k.t)}</em>`;
    else h = (k.z || k.b || k.i || k.u || k.s) ? esc(k.t) : (isHalf(k.t) ? `<span class="hw">${esc(k.t)}</span>` : esc(k.t));
    if (k.z || k.b || k.i || k.u || k.s) return `<span style="${k.z ? `font-size:${k.z}em;` : ""}${k.b ? "font-weight:bold;" : ""}${k.i ? "font-style:italic;" : ""}${k.u || k.s ? `text-decoration:${[k.u && "underline", k.s && "line-through"].filter(Boolean).join(" ")};` : ""}">${h}</span>`;
    return h;
  }).join(""));
}
function splitLong(toks, cpl) {
  const out = [];
  for (const k of toks) {
    const z = k.z || 1, per = Math.max(1, Math.floor(cpl / z));
    if (!(k.r || k.em) || k.n <= cpl || [...k.t].length <= per) { out.push(k); continue; }
    const base = [...k.t], rt = [...(k.r || "")], parts = Math.ceil(base.length / per);
    for (let i = 0; i < parts; i++) {
      const b = base.slice(i * per, (i + 1) * per), r = k.r ? rt.slice(Math.round((i * rt.length) / parts), Math.round(((i + 1) * rt.length) / parts)).join("") : "";
      if (k.em) out.push({ ...k, t: b.join(""), n: b.length * z });
      else if (r) out.push({ ...k, t: b.join(""), r, n: Math.max(b.length, [...r].length * 0.5) * z });
      else for (const c of b) { const { r: _r, ...rest } = k; out.push({ ...rest, t: c, n: z }); }
    }
  }
  return out;
}
function cutTok(k, m) {
  const base = [...k.t], rt = [...(k.r || "")], z = k.z || 1, at = Math.round((m * rt.length) / base.length);
  const mk = (bs, rs) => {
    if (k.em) return [{ ...k, t: bs.join(""), n: bs.length * z }];
    if (rs.length) return [{ ...k, t: bs.join(""), r: rs.join(""), n: Math.max(bs.length, rs.length * 0.5) * z }];
    return bs.map((c) => { const { r: _r, ...rest } = k; return { ...rest, t: c, n: z }; });
  };
  return [...mk(base.slice(0, m), rt.slice(0, at)), ...mk(base.slice(m), rt.slice(at))];
}
function wrap(toks, cpl, indent, hang = true) {
  toks = [...toks];
  const lines = []; let cur = [], w = indent ? 1 : 0;
  const first = indent ? 1 : 0;
  let pad = first;
  const flush = () => { lines.push({ toks: cur, pad }); cur = []; w = 0; pad = 0; };
  for (let qi = 0; qi < toks.length; qi++) {
    const k = toks[qi];
    if ((k.r || k.em) && w + k.n > cpl && (k.n > cpl || !cur.length)) {
      const m = Math.floor((cpl - w) / (k.z || 1));
      if (m < 1 && cur.length) { flush(); qi--; continue; }
      if (m >= 1 && m < [...k.t].length) { toks.splice(qi, 1, ...cutTok(k, m)); qi--; continue; }
    }
    if (cur.length && w + k.n > cpl && !(hang && KINSOKU_HEAD.includes(k.t) && k.n === 1 && w + k.n <= cpl + 1)) {
      if (cur.length && KINSOKU_END.includes(cur[cur.length - 1].t)) { const mv = cur.pop(); flush(); cur = [mv]; w = 1; }
      else if (!hang && cur.length > 1 && KINSOKU_HEAD.includes(k.t) && !KINSOKU_HEAD.includes(cur[cur.length - 1].t)) { const mv = cur.pop(); flush(); cur = [mv]; w = mv.n; }
      else flush();
    }
    cur.push(k); w += k.n;
  }
  if (cur.length || !lines.length) flush();
  return lines;
}

const imgCache = new Map(), pending = new Set();
async function procImage(src, tone, bright, contrast, thr, keep = false) {
  const img = new Image();
  await new Promise((ok, ng) => { img.onload = ok; img.onerror = () => ng(new Error("img")); img.src = src; });
  const k = keep ? 1 : Math.min(1, 3000 / Math.max(img.naturalWidth, img.naturalHeight, 1));
  const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
  const g = cv.getContext("2d", { willReadFrequently: true });
  if (!keep) { g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); }
  g.drawImage(img, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h), a = d.data, c = contrast * 2.55, f = (259 * (c + 255)) / (255 * (259 - c)), b = bright * 2.55;
  for (let i = 0; i < a.length; i += 4) {
    let r = a[i], gg = a[i + 1], bb = a[i + 2];
    if (tone) r = gg = bb = 0.299 * r + 0.587 * gg + 0.114 * bb;
    r = f * (r - 128) + 128 + b; gg = f * (gg - 128) + 128 + b; bb = f * (bb - 128) + 128 + b;
    if (tone === "bw") { r = gg = bb = r > thr ? 255 : 0; }
    a[i] = r; a[i + 1] = gg; a[i + 2] = bb;
  }
  g.putImageData(d, 0, 0);
  return cv.toDataURL(keep || tone === "bw" ? "image/png" : "image/jpeg", 0.92);
}
function imgSrc(id, src, o = {}) {
  const tone = o.tone || "", b = +o.bright || 0, c = +o.contrast || 0, th = +o.thr || 128, keep = !!o.keep;
  if (!tone && !b && !c) return src;
  const key = `${id}|${tone}|${b}|${c}|${th}|${keep}|${src.length}`, hit = imgCache.get(key);
  if (typeof hit === "string") return hit;
  if (!hit) {
    const job = procImage(src, tone, b, c, th, keep).then((u) => imgCache.set(key, u)).catch(() => imgCache.set(key, src)).finally(() => { pending.delete(job); later(); });
    imgCache.set(key, job); pending.add(job);
  }
  return src;
}
async function prepImages() { pagesHtml(M.fmt, M, layout(M.fmt, M), true); while (pending.size) await Promise.all([...pending]); }

const gapOf = (f, cell) => Math.max(0, Number(f.gap ?? 2)) * cell;
function geometry(f) {
  const [pw, ph] = PAGES[f.page] || PAGES.A4, pt = 25.4 / 72;
  const cell = f.size * pt, pitch = cell * f.pitch;
  if (f.auto) {
    const inW = pw - f.ml - f.mr - bindTake(f), inH = ph - f.mt - f.mb, gap = gapOf(f, cell);
    const along = (f.vertical ? inH : inW), across = f.vertical ? inW : inH;
    return { cpl: Math.max(5, Math.floor((along - gap * (f.cols - 1)) / f.cols / cell)), L: Math.max(3, Math.floor(across / pitch)), pw, ph, cell, pitch, gap };
  }
  // 字数・行数を指定していても、とじしろで入らなくなる分は減らして改行する
  let cpl = f.cpl, L = f.lines;
  const gap = gapOf(f, cell), bind = bindTake(f), inW = pw - f.ml - f.mr - bind, n = f.vertical ? 1 : f.cols;
  if (bind && f.vertical) L = Math.min(L, Math.max(3, Math.floor(inW / pitch)));
  else if (bind) cpl = Math.min(cpl, Math.max(5, Math.floor((inW - gap * (n - 1)) / n / cell)));
  return { cpl, L, pw, ph, cell, pitch, gap };
}
const unitsOf = (toks, pitch) => Math.max(1, Math.ceil(Math.max(1, ...toks.map((k) => (k.z || 1) * (k.r ? 1.5 : k.em ? 1.3 : 1))) / Math.max(1, pitch) - 0.001));
const HID_RE = /^\[\[(?:章\(非表示\)|hidden):(.*)\]\]$/;
const FREE_RE = /^\[\[(?:フリーページ|free):([^\]]+)\]\]$/;
const FREE_TAGS = new Set(["B", "STRONG", "I", "EM", "U", "S", "STRIKE", "BR", "DIV", "P", "SPAN", "FONT"]);
const FREE_CSS = ["font-size", "font-weight", "font-style", "text-decoration", "text-decoration-line", "text-align", "color"];
function freeClean(html) {
  const tpl = document.createElement("template"); tpl.innerHTML = String(html || "");
  const walk = (node) => {
    for (const el of [...node.childNodes]) {
      if (el.nodeType === 3) continue;
      if (el.nodeType !== 1) { el.remove(); continue; }
      walk(el);
      if (!FREE_TAGS.has(el.tagName)) { el.replaceWith(...el.childNodes); continue; }
      const keep = FREE_CSS.map((k) => [k, el.style.getPropertyValue(k)]).filter(([, v]) => v && !/url\(|expression/i.test(v));
      const fc = el.tagName === "FONT" ? el.getAttribute("color") : "";
      for (const a of [...el.attributes]) el.removeAttribute(a.name);
      for (const [k, v] of keep) el.style.setProperty(k, v);
      if (fc && /^#[0-9a-f]{3,8}$/i.test(fc)) el.style.color = fc;
    }
  };
  walk(tpl.content);
  return tpl.innerHTML;
}
function tocOpt(t, f) {
  const n = (v, d, lo, hi, r = 1) => { const x = v === "" || v == null ? NaN : Math.round(+v * r) / r; return Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : d; };
  t = t || {};
  return { leader: ["dot", "mid", "line", "dash", "none"].includes(t.leader) ? t.leader : "dot", gap: n(t.gap, 1, 1, 4, 10),
    cols: n(t.cols, 0, 0, 4) || f.cols, width: n(t.width, 0, 0, 200, 10), align: ["start", "center", "end"].includes(t.align) ? t.align : "start", off: n(t.off, 0, 0, 100, 10),
    size: n(t.size, 1, 0.5, 2, 100), lead: n(t.lead, 0, 0, 20, 10), indent: n(t.indent, 1, 0, 10, 10) };
}
function layout(f, doc, edit) {
  const g = geometry(f), pages = [], heads = [];
  let page = null;
  const newPage = () => { page = { lines: [], used: 0, col: 0, kind: "text" }; pages.push(page); };
  const special = (props) => { page = null; newPage(); Object.assign(page, props); page = null; };
  const add = (ln, cost = 1) => {
    if (!page) newPage();
    if (page.used + cost > g.L) { if (page.col < f.cols - 1) { page.col++; page.used = 0; } else newPage(); }
    ln.col = page.col; page.lines.push(ln); page.used += cost;
  };
  if (doc.cover?.on) special({ kind: "cover" });
  if (f.titlePage && doc.title) special({ kind: "title", title: doc.tp?.title || doc.title, sub: doc.tp?.sub || "", author: doc.tp?.author || doc.author });
  const srcLines = doc.text.split("\n");
  const tocPos = doc.toc?.on ? (doc.toc.pos || "front") : "";
  const to = tocOpt(doc.toc, f), tocCap = Math.max(1, Math.max(1, Math.floor((g.L - to.lead) / to.gap)) * to.cols);
  const tocN = srcLines.filter((l) => /^#{1,2}/.test(l) || HID_RE.test(l.replace(/\s+$/, ""))).length;
  const tocPages = () => { for (let k = 0; k * tocCap < Math.max(1, tocN); k++) special({ kind: "toc", from: k * tocCap, to: (k + 1) * tocCap }); };
  if (tocPos === "front") tocPages();
  for (let si = 0; si < srcLines.length; si++) {
    const t = srcLines[si].replace(/\s+$/, "");
    let m;
    if (/^\[\[(改ページ|pb)\]\]$/.test(t)) { page = null; continue; }
    if (/^\[\[(目次|toc)\]\]$/.test(t)) { if (tocPos === "custom") tocPages(); continue; }
    if ((m = /^!\[\[img:([^|\]]+)(?:\|(\d+))?\]\]$/.exec(t))) { special({ kind: "img", img: { id: m[1], w: +(m[2] || 100) }, si }); continue; }
    if ((m = /^［挿絵[:：](.*)］$/.exec(t))) { special({ kind: "mark", mark: m[1], si }); continue; }
    if ((m = FREE_RE.exec(t))) { special({ kind: "free", free: m[1], si }); continue; }
    if ((m = HID_RE.exec(t))) { heads.push({ lv: 1, text: m[1].trim(), hidden: true, page: page ? pages.length - 1 : pages.length }); continue; }
    if ((m = /^(#{1,2})\s*(.*)$/.exec(t))) {
      const lv = m[1].length, fac = lv === 1 ? 1.8 : 1.3, cost = Math.ceil(fac);
      if (lv === 1 && f.chapterNewPage) page = null;
      else if (page && g.L - page.used < cost + 2 && page.col >= f.cols - 1) page = null;
      if (!page) newPage();
      if (lv === 2 && page.used) add({ toks: [], pad: 0, blank: true, auto: true });
      heads.push({ lv, text: m[2], page: pages.length - 1 });
      for (const l of wrap(tokens(edit ? t : m[2], edit), Math.max(3, Math.floor(g.cpl / fac)), false, f.cols < 2)) add({ ...l, fac, head: true, p: si }, cost);
      add({ toks: [], pad: 0, blank: true, auto: true });
      continue;
    }
    // a line with only spaces is kept even at the top of a page (a truly empty line is dropped there)
    if (!t) { if (srcLines[si].replace(/\r/g, "") || (page && page.used)) add({ toks: [], pad: 0, blank: true, p: si }); continue; }
    for (const l of wrap(tokens(t, edit), g.cpl, f.indent, f.cols < 2)) { const u = unitsOf(l.toks, f.pitch); add({ ...l, p: si, units: u }, u); }
  }
  if (tocPos === "end") tocPages();
  if (doc.colo?.on) special({ kind: "colophon" });
  if (doc.cover?.on && doc.cover.back) special({ kind: "back" });
  return { pages, heads, g };
}

const edgeFamily = (o) => {
  const sp = o.useSpecial && o.fontKey ? String(fontApi.css(o.fontKey).fontFamily || "").replace(/,\s*sans-serif$/, "") : "";
  if (!sp && !o.font) return "";
  return `font-family:${esc((sp ? sp + "," : "") + (o.font ? `"${o.font}",` : "") + BASE_STACK)};`;
};
function edgeStyle(o, g, bleed, odd = true) {
  const flip = !odd && o.mirror !== false;
  let h = o.h || "center", px0 = Number.isFinite(+o.px) ? +o.px : 50;
  if (flip) { h = h === "left" ? "right" : h === "right" ? "left" : h; px0 = 100 - px0; }
  const v = o.v || "top", py = Number.isFinite(+o.py) ? +o.py : 50, px = px0;
  const top = v === "custom" ? [bleed + g.ph * py / 100, py] : v === "bottom" ? [bleed + g.ph - 6, 100] : v === "mid" ? [bleed + g.ph / 2, 50] : [bleed + 6, 0];
  const left = h === "custom" ? [bleed + g.pw * px / 100, px] : h === "right" ? [bleed + g.pw - 8, 100] : h === "left" ? [bleed + 8, 0] : [bleed + g.pw / 2, 50];
  return `position:absolute;white-space:nowrap;max-width:${Math.max(10, g.pw - 16)}mm;overflow:hidden;text-overflow:ellipsis;left:${left[0]}mm;top:${top[0]}mm;transform:translate(-${left[1]}%,-${top[1]}%);font-size:${Math.max(3, +o.size || 8)}pt;${edgeFamily(o)}${o.same ? "" : `color:${okColor(o.color, "#000000")}!important;`}`;
}
const pbgUse = (pb, p, odd, n) => !!(pb?.on && pb.img) && (pb.pages === "odd" ? odd : pb.pages === "even" ? !odd : pb.pages === "list" ? (String(pb.list || "").match(/\d+/g) || []).map(Number).includes(n) : pb.pages === "text" ? p.kind === "text" : pb.pages === "textodd" ? p.kind === "text" && odd : pb.pages === "texteven" ? p.kind === "text" && !odd : pb.pages === "nocover" ? !["cover", "back"].includes(p.kind) : true);
function pbgSize(pb, aw, ah) {
  const sc = Math.max(1, +pb.scale || 100), wide = (pb.w || 1) / (pb.h || 1) > aw / Math.max(ah, 0.01);
  if (pb.fit === "tile") return `${sc}% auto`;
  if (pb.fit === "cover") return wide ? `auto ${sc}%` : `${sc}% auto`;
  if (pb.fit === "contain") return wide ? `${sc}% auto` : `auto ${sc}%`;
  return "100% 100%";
}
function pbgHtml(pb, p, odd, W, H, bleed, n) {
  if (!pbgUse(pb, p, odd, n)) return "";
  const ins = Math.max(0, +pb.inset || 0), e = ins ? bleed + ins : 0, aw = W - 2 * e, ah = H - 2 * e;
  const op = Math.min(100, Math.max(0, Number.isFinite(+pb.opacity) ? +pb.opacity : 100)) / 100, x = Number.isFinite(+pb.x) ? +pb.x : 50, y = Number.isFinite(+pb.y) ? +pb.y : 50;
  return `<div class="pgbg" style="left:${e}mm;top:${e}mm;width:${aw}mm;height:${ah}mm;opacity:${op};background-size:${pbgSize(pb, aw, ah)};background-position:${x}% ${y}%;background-repeat:${pb.fit === "tile" ? "repeat" : "no-repeat"}${pb.gray ? ";filter:grayscale(1)" : ""}${pb.mirror && !odd ? ";transform:scaleX(-1)" : ""}"></div>`;
}
// the picture itself is written once in CSS (not copied into every page)
const pbgCss = (sel) => (M?.pbg?.on && M.pbg.img ? `${sel}{position:absolute;pointer-events:none;background-image:url("${M.pbg.img}")}` : "");

function pagesHtml(f, doc, lay, out, edit) {
  const { g } = lay, cell = g.cell, v = f.vertical, bleed = out && f.bleed ? 3 : 0;
  const colLen = g.cpl * cell, colSpan = g.L * g.pitch;
  const cw = v ? colSpan : colLen, ch = v ? colLen : colSpan;
  const totW = v ? cw : cw * f.cols + g.gap * (f.cols - 1), totH = v ? ch * f.cols + g.gap * (f.cols - 1) : ch;
  const W = g.pw + 2 * bleed, H = g.ph + 2 * bleed;
  const top = bleed + f.mt + (g.ph - f.mt - f.mb - totH) / 2;
  const bind = +f.bind || 0;
  const n0 = Math.max(1, Math.floor(+f.footFrom) || 1), s0 = Math.max(1, Math.floor(+f.footStart) || 1);
  // the page n0 gets the number s0 (a story in the middle of a magazine can start at 37); pages before it get none (0)
  const nom = (i) => (i + 1 >= n0 ? i + 1 - n0 + s0 : 0);
  const tocText = (t) => String(t).replace(/\[\[(?:(?:大|小|太|斜|下|消|\d{2,3}%)+):([^\]\n]+)\]\]/g, "$1").replace(/《《([^》]*)》》/g, "$1").replace(/｜/g, "").replace(/《[^》]*》/g, "");
  const tocRows = lay.heads.map((h) => ({ ...h, text: tocText(h.text), num: nom(h.page) || "" }));
  const total = lay.pages.length;
  const odd = (i) => (lay.odd ? lay.odd.has(i) : i % 2 === 0);
  const fontCss = `font-family:${esc(fontStack(f))};font-size:${f.size}pt;line-height:${f.pitch}`;
  const cov = doc.cover || {}, covImg = cov.img ? imgSrc("cover", cov.img, { tone: cov.gray ? "gray" : "" }) : "";
  return lay.pages.map((p, i) => {
    // とじしろ: 奇数ページはとじる側、偶数ページは反対側。見開き出力は中央(のど)側
    const pair = lay.groups?.find((gr) => gr.length > 1 && gr.includes(i));
    const bindLeft = pair ? odd(i) : (i % 2 === 0) === (f.bindSide !== "right");
    const bL = bindLeft ? bind : 0, bR = bind - bL, x0 = bleed + f.ml + bL + (f.bindWrap === false ? -bR : 0) + (g.pw - f.ml - f.mr - bindTake(f) - totW) / 2;
    let inner = "";
    if (p.kind === "title") {
      const t = { ...defTp(), ...(doc.tp || {}) }, num = (x, d) => (x === "" || x == null || !Number.isFinite(+x) ? d : +x), tv = t.dir === "v" || (t.dir !== "h" && v);
      const tbody = `<div style="display:flex;flex-direction:column;align-items:center;gap:${num(t.gap, 2)}em;text-align:center;overflow-wrap:anywhere;${tv ? "writing-mode:vertical-rl;" : ""}max-width:100%;max-height:100%"><div style="font-size:${f.size * num(t.size, 2.4)}pt">${esc(p.title)}</div>${p.sub ? `<div style="font-size:${f.size * num(t.subSize, 1.4)}pt">${esc(p.sub)}</div>` : ""}${p.author ? `<div style="font-size:${f.size * num(t.authorSize, 1.2)}pt">${esc(p.author)}</div>` : ""}</div>`;
      if (t.pos === "custom" || t.hpos === "custom") {
        const px = t.hpos === "custom" ? num(t.px, 50) : PRESET_PCT[t.hpos] ?? 50, py = t.pos === "custom" ? num(t.py, 50) : PRESET_PCT[t.pos] ?? 50;
        inner = `<div class="imgp" style="inset:0;display:block"><div style="position:absolute;left:${px}%;top:${py}%;transform:translate(-${px}%,-${py}%);max-width:90%;max-height:90%">${tbody}</div></div>`;
      } else inner = `<div class="imgp" style="inset:0;align-items:${({ top: "flex-start", bottom: "flex-end" })[t.pos] || "center"};justify-content:${({ left: "flex-start", right: "flex-end" })[t.hpos] || "center"};box-sizing:border-box;padding:${Math.max(f.mt, f.mb)}mm ${Math.max(f.ml, f.mr)}mm">${tbody}</div>`;
    }
    else if (p.kind === "colophon") {
      const c = doc.colo || {}, rows = [[T("書名"), c.title ?? doc.title], [T("著者"), doc.tp?.author || doc.author], [T("発行日"), c.date], [T("版"), c.edition], [T("発行者"), c.publisher], [T("印刷・製本"), c.printer], [T("連絡先"), c.contact], ["ISBN", c.isbn]].filter((r) => r[1]);
      const cbody = `<div style="${(c.dir === "v" || (c.dir !== "h" && v)) ? "writing-mode:vertical-rl;" : ""}font-size:${f.size * (+c.size || 0.9)}pt;line-height:1.9;white-space:pre-wrap;color:inherit">${rows.map((r) => esc(r[0] + "　" + r[1])).join("\n")}${c.extra ? "\n\n" + esc(c.extra) : ""}</div>`;
      if (c.pos === "custom" || c.hpos === "custom") {
        const px = c.hpos === "custom" ? +c.px : PRESET_PCT[c.hpos || "center"], py = c.pos === "custom" ? +c.py : PRESET_PCT[c.pos || "bottom"];
        inner = `<div class="imgp" style="inset:0;display:block"><div style="position:absolute;left:${Number.isFinite(px) ? px : 50}%;top:${Number.isFinite(py) ? py : 50}%;transform:translate(-${Number.isFinite(px) ? px : 50}%,-${Number.isFinite(py) ? py : 50}%);max-width:90%;max-height:90%">${cbody}</div></div>`;
      } else inner = `<div class="imgp" style="inset:0;align-items:${({ top: "flex-start", mid: "center", bottom: "flex-end" })[c.pos] || "flex-end"};justify-content:${({ left: "flex-start", right: "flex-end" })[c.hpos] || "center"};padding:14mm;box-sizing:border-box">${cbody}</div>`;
    }
    else if (p.kind === "cover" || p.kind === "back") {
      const bImg = p.kind === "back" && cov.backImg ? imgSrc("coverback", cov.backImg, { tone: cov.gray ? "gray" : "" }) : "", bm = cov.backMode || "text";
      const imgOnly = (p.kind === "cover" && cov.mode === "image" && !!covImg) || (p.kind === "back" && !!bImg && (bm === "image" || !String(cov.backText || "").trim())), useImg = !!covImg && cov.mode !== "plain";
      const full = cov.mode === "full" || !useImg, ink = p.kind === "cover" && cov.mode === "full" && covImg ? cov.color || "#fff" : "inherit", sz = f.size * (+cov.size || 2.4);
      const where = { top: "flex-start", mid: "center", bottom: "flex-end" }[cov.pos] || "center";
      const block = p.kind === "back" ? `<div style="${v ? "writing-mode:vertical-rl;" : ""}color:${bImg ? "#fff" : "inherit"};${bImg ? "background:rgba(0,0,0,.45);padding:5mm 7mm;" : ""}font-size:${f.size}pt;white-space:pre-wrap;max-height:100%">${esc(cov.backText || "")}</div>`
        : `<div ${cov.shade && covImg && cov.mode === "full" ? `data-pdf-fill="#000000" data-pdf-alpha="0.45" style="background:rgba(0,0,0,.45);padding:5mm 7mm;` : `style="`}display:flex;flex-direction:column;align-items:center;gap:${sz * 0.3}pt;text-align:center;${v ? "writing-mode:vertical-rl;" : ""}color:${esc(ink)}"><div style="font-size:${sz}pt;font-weight:bold">${esc(doc.title)}</div>${cov.sub ? `<div style="font-size:${f.size * 1.3}pt">${esc(cov.sub)}</div>` : ""}<div style="font-size:${f.size * 1.2}pt">${esc(doc.author || "")}</div></div>`;
      const pic = p.kind === "back" && bImg ? `<img src="${bImg}" style="position:absolute;left:0;top:0;width:100%;height:100%;object-fit:cover">` : p.kind === "cover" && useImg ? (cov.fit === "height"
        // the whole height of the picture's area; the width follows it (centered, cut at the edges of the page)
        ? `<div style="position:absolute;left:0;top:0;width:100%;height:${cov.mode === "top" ? 62 : 100}%;overflow:hidden"><img src="${covImg}" style="position:absolute;left:50%;top:0;height:100%;width:auto;max-width:none;transform:translateX(-50%)"></div>`
        : cov.fit === "width"
        // the whole width of the picture; the height follows it (centered, cut at the edges of its area)
        ? `<div style="position:absolute;left:0;top:0;width:100%;height:${cov.mode === "top" ? 62 : 100}%;overflow:hidden"><img src="${covImg}" style="position:absolute;left:0;top:50%;width:100%;height:auto;transform:translateY(-50%)"></div>`
        : `<img src="${covImg}" style="position:absolute;left:0;top:0;width:100%;height:${cov.mode === "top" ? 62 : 100}%;object-fit:cover">`) : "";
      const area = p.kind === "back" ? "inset:14mm" : full ? "inset:12mm" : "left:12mm;right:12mm;top:62%;bottom:12mm";
      const custom = p.kind === "cover" && cov.pos === "custom" && Number.isFinite(+cov.posY);
      inner = `<div class="cov">${pic}${imgOnly ? "" : custom ? `<div style="position:absolute;left:12mm;right:12mm;top:${+cov.posY}%;transform:translateY(-${+cov.posY}%);display:flex;justify-content:center">${block}</div>` : `<div style="position:absolute;${area};display:flex;align-items:${p.kind === "back" ? "center" : where};justify-content:center">${block}</div>`}</div>`;
    }
    else if (p.kind === "img") {
      const src = doc.images[p.img.id], o = doc.imgOpts?.[p.img.id] || {};
      if (src && (o.va === "custom" || o.ha === "custom")) {
        const px = o.ha === "custom" ? +o.x : PRESET_PCT[o.ha === "left" || o.ha === "right" ? o.ha : "center"], py = o.va === "custom" ? +o.y : PRESET_PCT[o.va === "top" || o.va === "bottom" ? o.va : "mid"];
        inner = `<div class="imgp" style="inset:0;display:block"><img src="${imgSrc(p.img.id, src, o)}" style="position:absolute;left:${Number.isFinite(px) ? px : 50}%;top:${Number.isFinite(py) ? py : 50}%;transform:translate(-${Number.isFinite(px) ? px : 50}%,-${Number.isFinite(py) ? py : 50}%);width:${p.img.w}%;max-height:${o.h || 100}%;object-fit:contain"></div>`;
      } else inner = `<div class="imgp" style="inset:0;align-items:${({ top: "flex-start", bottom: "flex-end" })[o.va] || "center"};justify-content:${({ left: "flex-start", right: "flex-end" })[o.ha] || "center"}">${src ? `<img src="${imgSrc(p.img.id, src, o)}" style="width:${p.img.w}%;max-height:${o.h || 100}%;object-fit:contain">` : `<span class="ph mk">${esc(T("画像がありません"))}</span>`}</div>`;
    }
    else if (p.kind === "mark") inner = `<div class="imgp" style="inset:0"><span class="ph mk" style="position:static">${esc(T("挿絵(未設定): "))}${esc(p.mark)}</span></div>`;
    else if (p.kind === "free" && (doc.free || {})[p.free]?.kind === "img") {
      const fr = (doc.free || {})[p.free], src = fr.src ? imgSrc(`free:${p.free}`, fr.src, { ...fr, keep: true }) : "";
      inner = `<div class="cov">${src ? `<img src="${src}" alt="" style="position:absolute;left:0;top:0;width:100%;height:100%;object-fit:fill">` : ""}</div>`;
    }
    else if (p.kind === "free") {
      const fr = (doc.free || {})[p.free] || {}, fv = fr.dir ? fr.dir === "v" : v;
      inner = `<div class="imgp" style="inset:0;display:block;box-sizing:border-box;padding:${f.mt}mm ${+f.mr + bR}mm ${f.mb}mm ${+f.ml + bL}mm;${fv ? "writing-mode:vertical-rl;" : ""}${fontCss.replace(/line-height:[^;]*/, "line-height:1.7")};white-space:normal;overflow:hidden;color:inherit">${freeClean(fr.html)}</div>`;
    }
    else if (p.kind === "toc") {
      const to = tocOpt(doc.toc, f), per = Math.max(1, Math.floor((g.L - to.lead) / to.gap)), tc = to.cols;
      const lineLen = ((v ? totH : totW) - g.gap * (tc - 1)) / tc;
      const rows = tocRows.slice(p.from, p.to);
      const bl = Array.from({ length: tc }, (_, ci) => rows.slice(ci * per, (ci + 1) * per));
      const rowH = g.pitch * to.gap;
      const w = to.width ? Math.min(lineLen, to.width * cell) : 0, off = Math.min(lineLen - (w || 0), to.off * cell);
      const free = w ? Math.max(0, lineLen - w) : 0;
      const [ps, pe] = to.align === "center" ? [free / 2, free / 2] : to.align === "end" ? [Math.max(0, free - off), off] : [off, Math.max(0, free - off)];
      inner = bl.map((rs) => `<div class="blk" style="width:${v ? cw : lineLen}mm;height:${v ? lineLen : ch}mm;box-sizing:border-box;padding-${v ? "right" : "top"}:${to.lead * g.pitch}mm">${rs.map((h) => `<div class="ln toc" style="${v ? "width" : "height"}:${rowH}mm;${v ? "height" : "width"}:${lineLen}mm;line-height:${rowH}mm;font-size:${to.size}em;box-sizing:border-box;padding-inline-start:calc(${ps}mm + ${h.lv === 2 ? to.indent : 0}em);padding-inline-end:${pe}mm"><span class="tt">${esc(h.text)}</span><i class="ld-${to.leader}"></i><span${v ? ' style="text-combine-upright:digits 2"' : ""}>${h.num}</span></div>`).join("")}</div>`).join("");
      inner = `<div class="body" style="left:${x0}mm;top:${top}mm;width:${totW}mm;height:${totH}mm;gap:${g.gap}mm">${inner}</div>`;
    }
    else {
      const cols = Array.from({ length: f.cols }, () => []);
      for (const l of p.lines) cols[l.col || 0].push(l);
      inner = cols.map((ls, ci) => `<div class="blk" style="width:${cw}mm;height:${ch}mm">${ls.map((l, n) => {
        const u = l.head ? Math.ceil(l.fac) : (l.units || 1);
        const st = `${v ? "width" : "height"}:${u * g.pitch}mm;${v ? "height" : "width"}:${colLen}mm;line-height:${u * g.pitch}mm;${l.head ? `font-size:${l.fac}em;font-weight:bold;` : ""}${l.pad ? `padding-${v ? "top" : "left"}:${l.pad}em;box-sizing:border-box;` : ""}`;
        const ed = edit && !out && l.p != null && !l.auto;
        return `<div class="ln"${l.p != null ? ` data-p="${l.p}"` : ""}${ed ? ' contenteditable="plaintext-only" spellcheck="false"' : ""} style="${st}">${f.lineNo && !l.blank && !out && !edit ? `<span class="lnno">${n + 1 + ci * g.L}</span>` : ""}${edit ? vDash(esc(l.toks.map((k) => k.t).join(""))) : lineHtml(l.toks)}</div>`;
      }).join("")}</div>`).join("");
      inner = `<div class="body" style="left:${x0}mm;top:${top}mm;width:${totW}mm;height:${totH}mm;gap:${g.gap}mm">${inner}</div>`;
    }
    const chap = [...lay.heads].reverse().find((h) => h.lv === 1 && h.page <= i)?.text || "";
    const hd = f.head === "none" ? "" : f.head === "text" ? f.headText : f.head === "chapter" ? (chap || doc.title) : f.head === "both" ? [doc.title, chap].filter(Boolean).join(f.headSep ?? " - ") : doc.title;
    const eo = (k) => ({ v: f[k + "V"], h: f[k + "H"], py: f[k + "Py"], px: f[k + "Px"], size: f[k + "Size"], font: f[k + "Font"], useSpecial: f[k + "UseSpecial"], fontKey: f[k + "FontKey"], same: f[k + "Same"] !== false, color: f[k + "Color"], mirror: f[k + "Mirror"] });
    const logos = p.kind === "colophon" ? (doc.colo?.logos || []).map((o) => `<img alt="" src="${esc(imgSrc("lg" + o.id, o.src, o))}" style="position:absolute;left:${bleed + g.pw * (+o.x) / 100}mm;top:${bleed + g.ph * (+o.y) / 100}mm;width:${g.pw * (+o.w || 20) / 100}mm;transform:translate(-50%,-50%)">`).join("") : "";
    const hdOn = hd && (f.headPages !== "odd" || odd(i)) && (f.headPages !== "even" || !odd(i));
    const edge0 = (p.kind === "text" || p.kind === "toc" || (p.kind === "free" && (doc.free || {})[p.free]?.kind !== "img")) ? `${hdOn ? `<div class="ph" style="${edgeStyle(eo("head"), g, bleed, odd(i))}">${esc(hd)}</div>` : ""}${f.foot && nom(i) >= 1 ? `<div class="ph" style="${edgeStyle(eo("foot"), g, bleed, odd(i))}">${nom(i)}</div>` : ""}` : "";
    const imo = p.kind === "img" ? (doc.imgOpts || {})[p.img?.id] || {} : null;
    const imCol = !imo ? "" : imo.pcol === "white" ? "#ffffff" : imo.pcol === "black" ? "#000000" : imo.pcol === "custom" ? okColor(imo.pcolv, "#ffffff") : "";
    const imNum = imo?.pnum && f.foot && nom(i) >= 1 ? `<div class="ph" style="${edgeStyle(eo("foot"), g, bleed, odd(i))};z-index:2${imCol ? `;color:${imCol}!important` : ""}">${nom(i)}</div>` : "";
    const edge = logos + edge0;
    const marks = bleed ? [[bleed, bleed], [W - bleed, bleed], [bleed, H - bleed], [W - bleed, H - bleed]].map(([x, y]) => `<i style="position:absolute;left:${x - 3}mm;top:${y}mm;width:6mm;border-top:.1mm solid #000"></i><i style="position:absolute;left:${x}mm;top:${y - 3}mm;height:6mm;border-left:.1mm solid #000"></i>`).join("") : "";
    return `<div class="pg ${v ? "v" : "h"} ${f.genko ? "genko" : ""}${out ? "" : " pvc"}" data-i="${i}" style="width:${W}mm;height:${H}mm;background:${okBg(f.pageBg)}!important;color:${okColor(f.pageFg, "#000000")}${out ? "" : "!important"};${fontCss};contain-intrinsic-size:${W}mm ${H}mm">${pbgHtml(doc.pbg, p, odd(i), W, H, bleed, i + 1)}${edge}${inner}${imNum}${marks}</div>`;
  }).join("");
}

function build() {
  css();
  ui = document.createElement("div");
  ui.id = "cca-ms";
  const optPages = Object.keys(PAGES).map((k) => `<option>${k}</option>`).join("");
  const num = (k, lbl, step = 1, min = 0) => `<label class="f">${lbl}<input type="number" data-f="${k}" step="${step}" min="${min}"></label>`;
  const chk = (k, lbl) => `<label class="f"><input type="checkbox" data-f="${k}"> ${lbl}</label>`;
  ui.innerHTML = `<div class="box">
  <div class="hd"><b>📝 文章編集</b>
    <input type="text" data-k="title" style="width:170px" placeholder="題名"><input type="text" data-k="author" style="width:120px" placeholder="著者">
    <button data-c="new">新規</button>
    <button data-c="hsave" title="今の編集を一時保存します(Ctrl+S)。🕘 履歴から開き直せます">📌 一時保存</button>
    <button data-c="hist" title="一時保存・自動保存した編集を開き直します">🕘 履歴</button>
    <button data-c="file">ファイルを読み込む</button><input type="file" hidden data-k="fileIn" accept=".txt,.md,.markdown,.doc,.docx,.pdf">
    <select data-k="emode" title="文章: 画像・表・マーカー・コメントを使って書きます。原稿: 縦書き・ルビなどの原稿の記法で組みます。Markdown: Markdown で書き、プレビューも Markdown で表示します"><option value="word">文章</option><option value="">原稿</option><option value="md">Markdown</option></select>
    <span style="flex:1"></span><span class="note" data-k="count"></span><button data-c="usage">使い方</button><button data-c="close">閉じる</button></div>
  <div class="main">
   <div class="col l">
    <div class="tabs"><button data-t="shelf">本棚</button><button data-t="fmt" class="on">組み方</button><button data-t="cover">表紙</button><button data-t="ill">挿絵</button><button data-t="edit">編集</button><button data-t="proof">校正</button><button data-t="out">書き出し</button></div>
    <section class="card" data-tab="fmt" data-word><h4>ページ設定</h4>
      <div class="row"><label class="f">用紙<select data-wf="page">${Object.keys(WPAGES).map((k) => `<option>${k}</option>`).join("")}</select></label><label class="f">段組み<select data-wf="cols"><option value="1">1 段</option><option value="2">2 段</option><option value="3">3 段</option></select></label></div>
      <label class="f"><input type="checkbox" data-wf="land"> 横向き</label>
      <label class="f"><input type="checkbox" data-wf="vertical"> 縦書き</label>
      <div class="row"><label class="f">上の余白(mm)<input type="number" data-wf="mt" min="0" step="1"></label><label class="f">下の余白(mm)<input type="number" data-wf="mb" min="0" step="1"></label></div>
      <div class="row"><label class="f">左の余白(mm)<input type="number" data-wf="ml" min="0" step="1"></label><label class="f">右の余白(mm)<input type="number" data-wf="mr" min="0" step="1"></label></div>
      <div class="row"><label class="f">とじしろ(mm)<input type="number" data-wf="bind" min="0" step="1"></label><label class="f">とじる側<select data-wf="bindSide"><option value="left">左</option><option value="right">右</option></select></label></div>
      <div class="row"><button data-mdef="wf">余白をデフォルトに戻す</button></div>
      <div class="row"><label class="f">文字の大きさ(pt)<input type="number" data-wf="size" min="4" step=".5"></label><label class="f">行の高さ(倍)<input type="number" data-wf="pitch" min="1" step=".05"></label></div>
      <label class="f">フォント<select data-wf="font"></select></label>
      <label class="f">ヘッダーの文字<input type="text" data-wf="header"></label>
      <label class="f"><input type="checkbox" data-wf="pageNo"> ページ番号を出す</label></section>
    <section class="card" data-tab="shelf" hidden><h4>本棚(シリーズ・話)</h4>${shelfHtml()}
      <div class="row" style="margin-top:10px"><button data-c="ms-latest" class="grow">最新に更新する</button></div>
      <div class="note">開いている話の本文ファイル(.txt)を、別のところで書き換えたときに使います。違いがあれば、プレビューの枠に旧(いまの内容)、編集の枠に新(ファイルの内容)を並べて表示します。</div></section>
    <section class="card" data-tab="fmt"><h4>組み方</h4>
      <div class="row"><select data-k="fmtpre" class="grow"></select><button data-c="fmtpre-save">プリセットに保存</button><button data-c="fmtpre-del">削除</button></div>
      <div class="row"><button data-v="1">縦書き</button><button data-v="0">横書き</button></div>
      ${chk("genko", "原稿用紙風の升目")}${chk("auto", "ページと余白から字数・行数を自動で決める")}
      <div class="row"><label class="f">字数/行<input type="number" data-f="cpl" min="5" style="width:100%"></label><label class="f">行数/ページ<input type="number" data-f="lines" min="3" style="width:100%"></label></div>
      <div class="note" data-k="geo"></div>
      <div class="row"><label class="f">段組み<select data-f="cols"><option value="1">1 段</option><option value="2">2 段</option><option value="3">3 段</option></select></label>
        <label class="f" data-k="gapbox">段のあいだ(字)<input type="number" data-f="gap" step=".5" min="0" style="width:70px"></label></div>
      <label class="f">ページの大きさ<select data-f="page">${optPages}</select></label>
      <div class="row"><label class="f">文字(pt)<input type="number" data-f="size" step=".5" min="5" style="width:100%"></label><label class="f">行間(倍)<input type="number" data-f="pitch" step=".05" min="1" style="width:100%"></label></div>
      <div class="row"><label class="f">余白 上(mm)<input type="number" data-f="mt" style="width:100%"></label><label class="f">下(mm)<input type="number" data-f="mb" style="width:100%"></label></div>
      <div class="row"><label class="f">左(mm)<input type="number" data-f="ml" style="width:100%"></label><label class="f">右(mm)<input type="number" data-f="mr" style="width:100%"></label></div>
      <div class="row"><label class="f">とじしろ(mm)<input type="number" data-f="bind" min="0" style="width:100%"></label><label class="f">とじる側<select data-f="bindSide"><option value="left">左</option><option value="right">右</option></select></label></div>
      <label class="f"><input type="checkbox" data-f="bindWrap"> とじしろの分で改行する</label>
      <div class="row"><button data-mdef="f">余白をデフォルトに戻す</button></div>
      <label class="f">フォント<select data-f="font" data-font-preview="family"></select></label>
      <label class="f"><input type="checkbox" data-f="useSpecial"> 特殊フォントを使う</label>
      <label class="f" data-k="spbox"><select data-f="fontKey" data-font-preview></select></label>
      <div class="row" data-k="spbtn"><button data-c="fontgoogle">フォントを追加</button><button data-c="fontre">一覧を読み直す</button></div>
      ${chk("indent", "段落の最初を 1 字下げる")}${chk("chapterNewPage", "章(#)は新しいページから")}
      ${chk("bleed", "塗り足し 3mm と トンボを付けて書き出す")}${chk("lineNo", "プレビューに行番号を出す")}</section>
    <section class="card" data-tab="fmt"><h4>マスターページ(全ページ共通)</h4>
      <label class="f">ページの見出し<select data-f="head"><option value="title">題名</option><option value="chapter">今の章の名前</option><option value="both">題名と章の名前</option><option value="text">決めた文字</option><option value="none">なし</option></select></label>
      <label class="f">見出しを出すページ<select data-f="headPages"><option value="">すべてのページ</option><option value="odd">奇数ページだけ</option><option value="even">偶数ページだけ</option></select></label>
      <input type="text" data-f="headText" placeholder="決めた文字">
      <label class="f" data-k="sepbox">題名と章の名前のあいだの文字<input type="text" data-f="headSep" placeholder="例:  - "></label>
      <div class="row"><label class="f">上下の位置<select data-f="headV"><option value="top">上</option><option value="mid">中央</option><option value="bottom">下</option><option value="custom">任意</option></select></label><label class="f" data-show="f:headV">上から(%)<input type="number" data-f="headPy" min="0" max="100" step="1" style="width:100%"></label></div>
      <div class="row"><label class="f">左右の位置<select data-f="headH"><option value="left">左</option><option value="center">中央</option><option value="right">右</option><option value="custom">任意</option></select></label><label class="f" data-show="f:headH">左から(%)<input type="number" data-f="headPx" min="0" max="100" step="1" style="width:100%"></label></div>
      <div class="row"><label class="f">文字の大きさ(pt)<input type="number" data-f="headSize" step=".5" min="4" style="width:70px"></label><label class="f">文字の色<input type="color" data-f="headColor"></label></div>
      <label class="f"><input type="checkbox" data-f="headSame"> 色を本文と同じにする</label>
      <label class="f">フォント<select data-f="headFont" data-font-preview="family"></select></label>
      <label class="f"><input type="checkbox" data-f="headUseSpecial"> 特殊フォントを使う</label>
      <label class="f" data-k="headspbox"><select data-f="headFontKey" data-font-preview></select></label>
      ${chk("headMirror", "奇数・偶数ページで左右を入れ替える")}
    </section>
    <section class="card" data-tab="fmt"><h4>ページ番号</h4>
      ${chk("foot", "ページ番号を出す")}
      <label class="f">何ページ目を 1 ページにするか<input type="number" data-f="footFrom" min="1" step="1" style="width:70px"></label>
      <label class="f">そのページの番号<input type="number" data-f="footStart" min="1" step="1" style="width:70px"></label>
      <div class="note" data-k="footinfo"></div>
      <div class="row"><label class="f">上下の位置<select data-f="footV"><option value="top">上</option><option value="mid">中央</option><option value="bottom">下</option><option value="custom">任意</option></select></label><label class="f" data-show="f:footV">上から(%)<input type="number" data-f="footPy" min="0" max="100" step="1" style="width:100%"></label></div>
      <div class="row"><label class="f">左右の位置<select data-f="footH"><option value="left">左</option><option value="center">中央</option><option value="right">右</option><option value="custom">任意</option></select></label><label class="f" data-show="f:footH">左から(%)<input type="number" data-f="footPx" min="0" max="100" step="1" style="width:100%"></label></div>
      <div class="row"><label class="f">文字の大きさ(pt)<input type="number" data-f="footSize" step=".5" min="4" style="width:70px"></label><label class="f">文字の色<input type="color" data-f="footColor"></label></div>
      <label class="f"><input type="checkbox" data-f="footSame"> 色を本文と同じにする</label>
      <label class="f">フォント<select data-f="footFont" data-font-preview="family"></select></label>
      <label class="f"><input type="checkbox" data-f="footUseSpecial"> 特殊フォントを使う</label>
      <label class="f" data-k="footspbox"><select data-f="footFontKey" data-font-preview></select></label>
      ${chk("footMirror", "奇数・偶数ページで左右を入れ替える")}
    </section>
    <section class="card" data-tab="fmt"><h4>背景画像</h4>
      <label class="f"><input type="checkbox" data-pb="on"> 背景画像を使う</label>
      <label class="f">画像<select data-k="pbPick" style="width:100%"></select></label><div class="row"><button data-up="pbFile" title="パソコンの画像を選んで使います">＋ 画像をアップロード</button></div><input type="file" hidden accept="image/*" data-k="pbFile">
      <div class="row"><button data-c="pb-clear">画像を外す</button></div>
      <div class="row"><label class="f">不透明度(%)<input type="number" data-pb="opacity" min="0" max="100" step="5" style="width:70px"></label>
        <label class="f">置き方<select data-pb="fit"><option value="fill">ページいっぱいに伸ばす</option><option value="cover">ページを埋める(はみ出しは切る)</option><option value="contain">全体が入るように</option><option value="tile">並べる</option></select></label></div>
      <div class="row"><label class="f">大きさ(%)<input type="number" data-pb="scale" min="1" max="1000" step="5" style="width:70px"></label>
        <label class="f">横の位置(%)<input type="number" data-pb="x" min="0" max="100" step="5" style="width:70px"></label>
        <label class="f">縦の位置(%)<input type="number" data-pb="y" min="0" max="100" step="5" style="width:70px"></label></div>
      <div class="row"><label class="f">端からの余白(mm)<input type="number" data-pb="inset" min="0" step="1" style="width:70px"></label>
        <label class="f">使うページ<select data-pb="pages"><option value="all">すべてのページ</option><option value="nocover">表紙・裏表紙のほか</option><option value="text">本文のページだけ</option><option value="odd">奇数ページだけ</option><option value="even">偶数ページだけ</option><option value="textodd">本文のみの奇数ページ</option><option value="texteven">本文のみの偶数ページ</option><option value="list">番号で指定</option></select></label></div>
      <label class="f">ページ番号(「番号で指定」のとき)<input type="text" data-pb="list" placeholder="[1,2,4]"></label>
      <label class="f"><input type="checkbox" data-pb="mirror"> 偶数ページは左右反転する(見開きで左右対称)</label>
      <label class="f"><input type="checkbox" data-pb="gray"> 白黒にする</label>
      <div class="note">枠や模様の画像を、ページの文字の下に敷きます。透明な部分がある PNG を使うと、枠だけを重ねられます。大きさは「ページいっぱいに伸ばす」のときは使いません。プレビュー・PDF・画像・HTML に入ります(EPUB には入りません)。</div>
    </section>
    <section class="card" data-tab="fmt"><h4>扉(題名のページ)</h4>
      ${chk("titlePage", "扉を付ける")}
      <label class="f">題名<input type="text" data-tp="title" placeholder="空欄なら上の題名"></label>
      <label class="f">サブタイトル<input type="text" data-tp="sub"></label>
      <label class="f">著者<input type="text" data-tp="author" placeholder="空欄なら上の著者"></label>
      <div class="row"><label class="f">上下の位置<select data-tp="pos"><option value="top">上</option><option value="mid">中央</option><option value="bottom">下</option><option value="custom">任意</option></select></label><label class="f" data-show="tp:pos">上から(%)<input type="number" data-tp="py" min="0" max="100" step="1" style="width:100%"></label></div>
      <div class="row"><label class="f">左右の位置<select data-tp="hpos"><option value="left">左</option><option value="center">中央</option><option value="right">右</option><option value="custom">任意</option></select></label><label class="f" data-show="tp:hpos">左から(%)<input type="number" data-tp="px" min="0" max="100" step="1" style="width:100%"></label></div>
      <div class="row"><label class="f">題名の大きさ(倍)<input type="number" data-tp="size" step=".1" min=".5" max="6" style="width:70px"></label><label class="f">サブタイトルの大きさ(倍)<input type="number" data-tp="subSize" step=".1" min=".5" max="6" style="width:70px"></label><label class="f">著者の大きさ(倍)<input type="number" data-tp="authorSize" step=".1" min=".5" max="6" style="width:70px"></label></div>
      <div class="row"><label class="f">行の間(字)<input type="number" data-tp="gap" step=".1" min="0" max="10" style="width:70px"></label><label class="f">書き方<select data-tp="dir"><option value="">本文に合わせる</option><option value="v">縦書き</option><option value="h">横書き</option></select></label></div></section>
    <section class="card" data-tab="fmt"><h4>目次</h4>
      <label class="f"><input type="checkbox" data-toc="on"> 目次を付ける</label>
      <label class="f">場所<select data-toc="pos"><option value="front">本文の前(扉のあと)</option><option value="end">本文のあと(奥付の前)</option><option value="custom">任意(本文の中で決める)</option></select></label>
      <div class="row" data-show="toc:pos"><button data-c="toc-ins">いまの位置に目次を入れる</button></div>
      <div class="aist" data-k="tocwarn" hidden></div>
      <h5 class="sub">書式</h5>
      <div class="row"><label class="f">点線<select data-toc="leader"><option value="dot">点線(……)</option><option value="mid">太い点線(・・・)</option><option value="line">線(――)</option><option value="dash">破線(- - -)</option><option value="none">なし</option></select></label>
        <label class="f">1 項目の行数<input type="number" data-toc="gap" min="1" max="4" step=".1" style="width:70px"></label>
        <label class="f">段数<select data-toc="cols"><option value="0">本文と同じ</option><option value="1">1 段</option><option value="2">2 段</option><option value="3">3 段</option></select></label></div>
      <div class="row"><label class="f">幅(字)<input type="number" data-toc="width" min="0" max="200" step=".1" style="width:70px"></label>
        <label class="f">寄せ方<select data-toc="align"><option value="start">左(縦書きは上)</option><option value="center">中央</option><option value="end">右(縦書きは下)</option></select></label>
        <label class="f">端から(字)<input type="number" data-toc="off" min="0" max="100" step=".1" style="width:70px"></label></div>
      <div class="row"><label class="f">文字の大きさ(倍)<input type="number" data-toc="size" min=".5" max="2" step=".05" style="width:70px"></label>
        <label class="f">前をあける(行)<input type="number" data-toc="lead" min="0" max="20" step=".1" style="width:70px"></label>
        <label class="f">小見出しの字下げ(字)<input type="number" data-toc="indent" min="0" max="10" step=".1" style="width:70px"></label></div>
      <div class="note">幅を 0 にすると、行の長さいっぱいに並べます。「端から」は、寄せた側の端からの字数です(中央のときは使いません)。非表示の章も目次に載ります。</div></section>
    <section class="card" data-tab="fmt"><h4>奥付(最後のページ)</h4>
      <div class="row"><select data-k="colopre" class="grow"></select><button data-c="colopre-save">プリセットに保存</button><button data-c="colopre-del">削除</button></div>
      <label class="f"><input type="checkbox" data-co="on"> 奥付を付ける</label>
      <div class="row"><label class="f">上下の位置<select data-co="pos"><option value="top">上</option><option value="mid">中央</option><option value="bottom">下</option><option value="custom">任意</option></select></label><label class="f" data-show="co:pos">上から(%)<input type="number" data-co="py" min="0" max="100" step="1" style="width:100%"></label></div>
      <div class="row"><label class="f">左右の位置<select data-co="hpos"><option value="left">左</option><option value="center">中央</option><option value="right">右</option><option value="custom">任意</option></select></label><label class="f" data-show="co:hpos">左から(%)<input type="number" data-co="px" min="0" max="100" step="1" style="width:100%"></label></div>
      <label class="f">文字の大きさ(倍)<input type="number" data-co="size" step=".1" min=".5" max="2" style="width:70px"></label>
      <label class="f">書き方<select data-co="dir"><option value="">本文に合わせる</option><option value="v">縦書き</option><option value="h">横書き</option></select></label>
      <label class="f">書名<input type="text" data-co="title" placeholder="空欄なら載せません"></label>
      <label class="f">発行日<input type="text" data-co="date" placeholder="例: 2026年11月29日 初版発行"></label>
      <label class="f">版<input type="text" data-co="edition" placeholder="例: 第1版第1刷"></label>
      <label class="f">発行者<input type="text" data-co="publisher"></label>
      <label class="f">印刷・製本<input type="text" data-co="printer"></label>
      <label class="f">連絡先<input type="text" data-co="contact" placeholder="メールアドレスやサイトなど"></label>
      <label class="f">ISBN<input type="text" data-co="isbn"></label>
      <label class="f">そのほか<textarea data-co="extra" rows="2" placeholder="例: 無断転載を禁じます"></textarea></label>
      <label class="f">ロゴや画像を足す<select data-k="logoPick" style="width:100%"></select></label><div class="row"><button data-up="logoFile" title="パソコンの画像を選んで使います">＋ 画像をアップロード</button></div><input type="file" hidden accept="image/*" data-k="logoFile">
      <div data-k="logos"></div></section>
    <section class="card" data-tab="cover" hidden><h4>表紙</h4>
      <label class="f"><input type="checkbox" data-cv="on"> 表紙を付ける(最初のページ)</label>
      <label class="f">見せ方<select data-cv="mode"><option value="image">画像だけ(文字は入れない)</option><option value="full">画像を全面に敷いて、題名を重ねる</option><option value="top">上に画像、下に題名</option><option value="plain">題名だけ</option></select></label>
      <label class="f">画像の合わせ方<select data-cv="fit"><option value="">ページいっぱいに広げる(はみ出す所は切る)</option><option value="width">横幅に合わせる(縦は真ん中)</option><option value="height">縦幅に合わせる(横は真ん中)</option></select></label>
      <label class="f">表紙の画像<select data-k="cvPick" style="width:100%"></select></label><div class="row"><button data-up="cvFile" title="パソコンの画像を選んで使います">＋ 画像をアップロード</button></div><input type="file" hidden accept="image/*" data-k="cvFile">
      <div class="row"><button data-c="cv-clear">画像を外す</button><label class="f" style="margin:0"><input type="checkbox" data-cv="gray"> 白黒にする</label></div>
      <label class="f">サブタイトル(任意)<input type="text" data-cv="sub"></label>
      <div class="row"><label class="f">題名の大きさ(倍)<input type="number" data-cv="size" step=".2" min="1" style="width:70px"></label><label class="f">文字の色<input type="color" data-cv="color"></label></div>
      <div class="row"><label class="f">題名の位置<select data-cv="pos"><option value="top">上</option><option value="mid">中央</option><option value="bottom">下</option><option value="custom">任意</option></select></label><label class="f" data-show="cv:pos">上から(%)<input type="number" data-cv="posY" min="0" max="100" step="1" style="width:100%"></label><label class="f" style="margin-top:20px"><input type="checkbox" data-cv="shade"> 文字の後ろをうす暗くする</label></div>
      <label class="f"><input type="checkbox" data-cv="back"> 裏表紙を付ける(最後のページ)</label>
      <label class="f">裏表紙の見せ方<select data-cv="backMode"><option value="text">文章だけ</option><option value="image">画像だけ(文字は入れない)</option><option value="both">画像に文章を重ねる</option></select></label>
      <label class="f">裏表紙の画像<select data-k="bcPick" style="width:100%"></select></label><div class="row"><button data-up="bcFile" title="パソコンの画像を選んで使います">＋ 画像をアップロード</button></div><input type="file" hidden accept="image/*" data-k="bcFile">
      <div class="row"><button data-c="bc-clear">裏表紙の画像を外す</button></div>
      <textarea data-cv="backText" rows="3" placeholder="裏表紙の文章(あらすじなど)"></textarea>
      <div class="note">題名と著者は、上の欄に入れたものを使います。表紙の画像は、画像生成のページで作った絵からも選べます。</div></section>
    <section class="card" data-tab="ill" hidden><h4>挿絵</h4>
      <select data-k="imgPick" style="width:100%"></select><div class="row"><button data-up="imgFile" title="パソコンの画像を選んで使います">＋ 画像をアップロード</button></div><input type="file" hidden accept="image/*" data-k="imgFile">
      <div class="row"><button data-i="img" class="pri">本文の今の位置に入れる</button></div>
      <div class="note">入れた挿絵は、下の一覧で横幅・高さ・白黒を調整できます。</div>
      <div data-k="imgs"></div></section>
    <section class="card" data-tab="ill" hidden><h4>フリーページ</h4>
      <div class="note">画像編集で作る、本のページと同じ大きさのページです。1 つが 1 ページになります。</div>
      <div class="row"><button class="pri" data-c="free-img">画像編集で作る</button></div>
      <div class="note">「画像編集で作る」は、ページと同じ大きさ・解像度(画像の書き出しの解像度)の透明な画像を画像編集で開きます。保存すると、その画像がページ全体にぴったり入ります。</div>
      <div data-k="frees"></div></section>
    <section class="card" data-tab="out" hidden><h4>PDF</h4>
      <label class="f">方式<select data-f="pdfMode"><option value="text">文字を文字のまま入れる</option><option value="300">300 dpi</option><option value="600">600 dpi</option></select></label>
      <label class="f ck"><input type="checkbox" data-f="pdfStyle"><span>フォントと配色を適用する(文字のまま以外)</span></label>
      <label class="f ck"><input type="checkbox" data-f="pdfSpread"><span>2 ページずつ横向きにする(見開き)</span></label>
      <div class="row"><button class="pri" data-c="savepdf">PDF を保存</button></div>
      <div class="note" data-k="outstat"></div>
</section>
    <section class="card" data-tab="out" data-word hidden><h4>Word・PDF</h4>
      <div class="row"><button class="pri" data-wx="docx">Word(.docx)</button><button data-wx="doc" data-office>Word 97-2003(.doc)</button><button class="pri" data-wx="pdf">PDF</button><button data-wx="pdftext" data-office>PDF(文字のまま)</button></div>
      <label class="f">解像度<select data-f="imgDpi"><option value="150">150 dpi</option><option value="300">300 dpi</option><option value="600">600 dpi</option></select></label></section>
    <section class="card" data-tab="out" data-word hidden><h4>画像(PNG / JPG / WebP)</h4>
      <label class="f">形式<select data-f="imgFmt"><option value="png">PNG</option><option value="jpg">JPG</option><option value="webp">WebP</option></select></label>
      <label class="f">解像度<select data-f="imgDpi"><option value="150">150 dpi</option><option value="300">300 dpi</option><option value="600">600 dpi</option></select></label>
      <div class="row"><button class="pri" data-wx="img">画像で保存</button></div></section>
    <section class="card" data-tab="out" data-word hidden><h4>ほかの形式</h4>
      <div class="row"><button data-wx="epub">電子書籍(EPUB)</button><button data-wx="txt">テキスト(.txt)</button><button data-wx="md">Markdown(.md)</button><button data-wx="html">HTML</button></div>
      <div class="note" data-k="wstat"></div></section>
    <section class="card" data-tab="out" hidden><h4>ページの色(画像・HTML)</h4>
      <div class="aist" data-k="pgwarn" hidden></div>
      <div class="note">背景と文字の色は、プレビューの上で選びます。プレビューと同じ色で、画像と HTML に書き出します。PDF は、「文字のまま」のときはいつも白地・黒字です。300dpi・600dpi では、PDF の「フォントと配色を適用する」を入れると、プレビューと同じ色で保存します。</div></section>
    <section class="card" data-tab="out" hidden><h4>画像(PNG / JPG / WebP)</h4>
      <label class="f">形式<select data-f="imgFmt"><option value="png">PNG</option><option value="jpg">JPG</option><option value="webp">WebP</option></select></label>
      <label class="f">解像度<select data-f="imgDpi"><option value="150">150 dpi</option><option value="300">300 dpi</option><option value="600">600 dpi</option></select></label>
      <label class="f ck"><input type="checkbox" data-f="pageClear"><span>背景を透明にする(PNG・WebP の画像のみ)</span></label>
      <div class="row"><button class="pri" data-c="saveimg">画像で保存</button></div>
      <div class="note">ページごとの画像にします。2 ページ以上のときは、まとめて 1 つの ZIP にします。</div></section>
    <section class="card" data-tab="out" data-mdok hidden><h4>ほかの形式</h4>
      <div class="row"><button data-x="epub">電子書籍(EPUB)</button><button data-x="txt">テキスト(.txt)</button><button data-x="md">Markdown(.md)</button><button data-x="html">HTML</button></div>
      <label class="f" data-mdonly>画像のフォルダ<input data-f="mdDir" placeholder="assets"></label>
      <div class="note" data-mdonly>Markdown(.md)で書き出すとき、画像はこのフォルダに入れ、文中の画像の場所もこのフォルダに合わせます。画像があるときは、.md と画像をまとめて 1 つの ZIP にします。</div></section>
    <section class="card" data-tab="edit" data-k="msdoc" hidden><h4>記法・挿入</h4>
      <div data-k="mdins" hidden><div class="row"><button data-i="md-b"><b>太字</b></button><input type="number" data-f="bold" min="0" max="0.3" step=".01" title="太字の太さ" style="width:5.5em"><button data-i="md-i"><i>斜体</i></button><button data-i="md-s"><s>取り消し線</s></button><button data-i="md-code">コード</button><button data-i="md-link">リンク</button><button data-i="md-h1"># 見出し1</button><button data-i="md-h2">## 見出し2</button><button data-i="md-h3">### 見出し3</button><button data-i="md-ul">- 箇条書き</button><button data-i="md-ol">1. 番号付き</button><button data-i="md-task">- [ ] チェック</button><button data-i="md-q">&gt; 引用</button><button data-i="md-pre">コードブロック</button><button data-up="mdImgFile" title="パソコンの画像を選んで、カーソルの所に入れます(ファイル名が自動で入ります)">＋ 画像をアップロード</button><select data-k="mdImgPick" title="ライブラリの画像を選んで、カーソルの所に入れます(ファイル名が自動で入ります)"></select><input type="file" hidden accept="image/*" multiple data-k="mdImgFile"><button data-i="md-hr">区切り線</button><button data-i="md-table">表</button></div>
      <div class="note">太字: **語** / 斜体: *語* / 取り消し線: ~~語~~ / コード: \`語\` / リンク: [文字](アドレス) / 画像: ![説明](アドレス) / 見出し: # / 箇条書き: - / 番号付き: 1. / 引用: &gt; / 区切り線: ---</div></div>
      <div data-k="msins"><div class="row"><button data-i="ruby">ルビ</button><button data-i="sesame">傍点</button><button data-i="big">文字を大きく</button><button data-i="small">文字を小さく</button><button data-i="bold"><b>太字</b></button><input type="number" data-f="bold" min="0" max="0.3" step=".01" title="太字の太さ" style="width:5.5em"><button data-i="italic"><i>斜体</i></button><button data-i="under"><u>下線</u></button><button data-i="strike"><s>取り消し線</s></button><button data-i="h1"># 章</button><button data-i="h2">## 節</button><button data-i="hid">章(非表示)</button><button data-i="pb">改ページ</button><button data-i="toc">目次</button></div>
      <div class="note">ルビ: 漢字《かんじ》 / 傍点: 《《語》》 / 文字の大きさ: [[大:語]] [[小:語]] [[150%:語]] / 太字: [[太:語]] / 斜体: [[斜:語]] / 下線: [[下:語]] / 取り消し線: [[消:語]] / 組み合わせ: [[大太:語]]</div>
      <div class="note">非表示の章: [[hidden:名前]](本文には出ません。ページ上の見出しと、段落への移動に使います)</div></div></section>
    <section class="card" data-tab="edit" hidden><h4>文字を探す・置き換える</h4>
      <label class="f">探す文字<input type="text" data-k="find"></label>
      <label class="f">置き換える文字<input type="text" data-k="repl"></label>
      <div class="row"><button data-c="f-prev">前を探す</button><button data-c="f-next">次を探す</button><span class="note" data-k="fcount"></span></div>
      <div class="row"><button data-c="f-one">置き換え</button><button data-c="f-all">すべて置き換え</button></div></section>
    <section class="card" data-tab="edit" hidden><h4>段落へ移動</h4><div class="nav" data-k="nav" style="max-height:220px;overflow:auto"></div></section>
    <section class="card" data-tab="proof" hidden><h4>校正</h4>
      <h5 class="sub">調べる方法</h5>
      <label class="f ck"><input type="checkbox" data-pe="rule" checked><span class="lt">組み込みのルールで調べる</span></label>
      <div class="note">句読点の重なりや、同じ言葉の繰り返しなど、決まった形の間違いを調べます。数秒で終わります。</div>
      <label class="f ck"><input type="checkbox" data-pe="textlint"><span class="lt">textlint で調べる</span></label>
      <div class="note">日本語の文章ルールで、細かく調べます。入っていないときは、下に案内が出ます。</div>
      <div class="note" data-k="tlnote"></div>
      <label class="f ck"><input type="checkbox" data-pe="llm"><span class="lt">AI で調べる</span></label>
      <div class="note">文脈も読んで調べます。時間がかかります。使う AI(モデル)が必要です。</div>
      <div class="sub2" data-k="aibox" hidden>
        <div class="lb">使う AI(モデル)</div>
        <div class="row"><select data-k="mchoice" class="grow"></select><button data-c="lrefresh" title="モデルの一覧を読み直す">🔄</button></div>
        <div class="aist" data-k="ainote"></div>
        <div class="row"><button data-c="lguide">📋 モデルの選び方・ライセンス</button></div>
        <label class="f">AI への追加の指示(任意)<input type="text" data-k="pextra" placeholder="例: 会話文は直さない"></label>
        <details><summary>詳しい設定(VRAM・メモリ・文章の出し方)</summary>${llmHtml("", true, "pf", true)}</details>
      </div>
      <label class="f ck"><input type="checkbox" data-k="pskip" checked><span class="lt">無視する項目は出さない</span></label>
      <div class="note">校正の結果で「無視」を押した項目を、次からの校正に出しません。AI を使わないときも効きます。</div>
      <div class="igbox"><div class="ighd"><span data-k="pign"></span><button data-c="pignclear">すべて消す</button></div><div data-k="pignlist" class="iglist"></div></div>
      <h5 class="sub">結果の扱い</h5>
      <label class="f">直し方<select data-k="pmode"><option value="hl">おかしな所をハイライトするだけ</option><option value="sug">ハイライトして、直し案も出す</option><option value="auto">すべて自動で直す</option></select></label>
      <h5 class="sub">実行</h5>
      <div class="note" data-k="ptime"></div>
      <div class="row"><button class="pri" data-c="proof">校正する</button><button data-c="pstop">止める</button><button data-c="pclear">ハイライトを消す</button></div>
      <div class="note" data-k="pstat"></div>
      <div data-k="issues"></div></section>
   </div>
   <div class="col m" style="padding:8px">
    <div class="row" style="margin:0"><span class="note" data-k="cursor"></span><span style="flex:1"></span><label class="note"><input type="checkbox" data-k="gutter"> 行番号</label><label class="note"><input type="checkbox" data-k="wrapoff"> 折り返さない</label><button data-c="undo">元に戻す</button><button data-c="redo">やり直す</button></div>
    <div class="edwrap"><div class="gut" data-k="gut" hidden></div><div class="edin"><div class="hl" data-k="hl"></div><textarea class="src" data-k="src" spellcheck="false"></textarea></div></div><div class="wd"></div></div>
   <div class="col" style="padding:8px">
    <div class="row" style="margin:0"><span class="note">プレビュー</span><button data-c="zoom-">−</button><button data-c="zoom+">＋</button><span class="note" data-k="pcount"></span><span style="flex:1"></span><label class="note" data-k="pvlbl"><input type="checkbox" data-k="pvedit"> プレビューで編集</label><button data-c="relayout" hidden>ページを組み直す</button><button data-c="pundo" hidden>元に戻す</button><button data-c="predo" hidden>やり直す</button></div>
    <div class="row" style="margin:4px 0 0"><label class="note">ページの色 <select data-k="pgpreset" title="プレビューのページの色が、そのまま画像と HTML に書き出されます(PDF は入稿用なので、いつも白地・黒字)"><option value="">自分で選ぶ</option><option value="white">白地・黒字</option><option value="black">黒地・白字</option><option value="sepia">生成り・こげ茶</option><option value="dark">紺・薄い文字</option></select></label><label class="note">背景 <input type="color" data-f="pageBg"></label><label class="note">文字 <input type="color" data-f="pageFg"></label></div>
    <div class="note" data-k="pvhint" hidden>文字を押すと、そのまま書き換えられます。書き換えは、手を止めると自動でページに組み直されます(ルビ・傍点は記号のまま表示)。</div>
    <div class="pv msp" data-no-theme data-k="pv"></div></div>
  </div></div>`;
  document.body.appendChild(ui);
  wd = createWordEditor($(".wd"), { onChange: wordChanged, msg: (t, k) => msg(t, k), author: () => M.author || T("コメント"), images: () => ctx?.images() || [], imageUrl: (v) => ctx.imageUrl(v) });
  { const bb = $('.wd [data-w="bold"]'); if (bb) bb.insertAdjacentHTML("afterend", `<input type="number" data-wf="bold" min="0" max="0.3" step=".01" title="太字の太さ" style="width:5.5em">`); }
  wordBind();
  {
    const main = $(".main"), cl = $(".main > .col.l"), cr = $(".main > .col:last-child");
    sideSplitter(main, "msl", cl, { left: true, varName: "--lw", minSide: 240, minMain: () => 240 + cr.offsetWidth });
    rBar = sideSplitter(main, "msr", cr, { varName: "--rw", minSide: 240, minMain: () => 240 + cl.offsetWidth });
  }
  ui.addEventListener("keydown", (e) => {
    e.stopPropagation(); if (e.key === "Escape") close();
    const k = String(e.key).toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === "s" && !e.shiftKey && !e.altKey) { e.preventDefault(); histSave(false, $('[data-c="hsave"]')); return; }
    if ((e.ctrlKey || e.metaKey) && (k === "f" || k === "h") && !e.shiftKey && !e.altKey) {
      const f = $('[data-k="find"]'), to = k === "h" ? $('[data-k="repl"]') : f;
      if (f && to) { e.preventDefault(); const t = String(getSelection()).trim(); if (t && !t.includes("\n") && !f.contains(e.target) && e.target !== $('[data-k="repl"]')) { f.value = t; f.dispatchEvent(new Event("input")); } to.closest("details")?.setAttribute("open", ""); to.scrollIntoView({ block: "nearest" }); to.focus(); to.select?.(); return; }
    }
    if ((e.ctrlKey || e.metaKey) && (k === "z" || k === "y") && (e.target === $('[data-k="src"]') || e.target.closest?.(".pv"))) { e.preventDefault(); if (k === "y" || e.shiftKey) doRedo(); else doUndo(); }
  });
  bind();
  bindExtra();
}

let zoom = 0.6;
function geo() { const g = geometry(M.fmt); $('[data-k="geo"]').textContent = T("実際の升目: {0} 字 × {1} 行", g.cpl, g.L) + (M.fmt.cols > 1 ? T("(1 段あたり)") : ""); return g; }
let renderLines = [], pvDirty = false, pvTimer = 0;
const editing = () => !!$('[data-k="pvedit"]')?.checked;
let pbgKey = "";
function footInfo(lay) {
  const el = $('[data-k="footinfo"]'); if (!el) return;
  const n0 = Math.max(1, Math.floor(+M.fmt.footFrom) || 1), s0 = Math.max(1, Math.floor(+M.fmt.footStart) || 1), b = lay.pages.findIndex((p) => p.kind === "text");
  if (b < 0) { el.textContent = ""; return; }
  const n = b + 1 >= n0 ? b + 1 - n0 + s0 : 0;
  el.textContent = n >= 1 ? T("いまの設定では、本文の最初のページは {0} ページです(表紙・扉・目次も 1 ページずつ数えます)。", n)
    : T("いまの設定では、本文の最初のページには番号が出ません。");
}

// ---------------------------------------------------------------- Markdown mode: the text is Markdown, the preview shows it rendered
function mdInline(t) {
  return esc(t)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (a, alt, src) => `<img alt="${alt}" src="${esc(mdImgSrc(src))}">`)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/__([^_]+)__/g, "<strong>$1</strong>")
    .replace(/\*([^*\s][^*]*)\*/g, "<em>$1</em>").replace(/(^|[^\w])_([^_\s][^_]*)_(?=[^\w]|$)/g, "$1<em>$2</em>")
    .replace(/~~([^~]+)~~/g, "<del>$1</del>")
    .replace(/&lt;(\/?(?:u|ruby|rt|br|sub|sup|mark))&gt;/g, "<$1>");
}
// Markdown の画像: 文章に入れた画像(M.mdImg、名前 → data URL)は、文中の場所(フォルダ/名前)の名前で探す
const mdImgName = (src) => { let s = String(src || "").replace(/&amp;/g, "&").split(/[?#]/)[0]; try { s = decodeURIComponent(s); } catch { } return s.split("/").pop(); };
const mdImgSrc = (src) => (/^(https?:|data:|blob:)/i.test(src) ? src : M.mdImg?.[mdImgName(src)] || src);
const mdDir = () => String(M.fmt.mdDir ?? "assets").replace(/\\/g, "/").split("/").map((x) => x.trim().replace(/[:*?"<>|]/g, "_")).filter((x) => x && x !== "." && x !== "..").join("/");
const mdPath = (name) => (mdDir() ? `${mdDir()}/` : "") + encodeURI(name);
// ドラッグ&ドロップ・貼り付けした画像を文章に入れ、カーソルの所に画像の記法を入れる
async function mdAddImages(files) {
  const imgs = [...files].filter((f) => /^image\//.test(f.type));
  if (!imgs.length) return false;
  M.mdImg ||= {};
  const lines = [];
  for (const f of imgs) {
    const src = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(f); });
    const ext = (/\.([a-z0-9]{1,5})$/i.exec(f.name || "")?.[1] || (f.type.split("/")[1] || "png").replace("jpeg", "jpg").replace("svg+xml", "svg")).toLowerCase();
    const stem = String(f.name || "image").replace(/\.[^.]*$/, "").replace(/[\s\\/:*?"<>|#%()[\]]+/g, "_").replace(/^_+|_+$/g, "") || "image";
    let name = `${stem}.${ext}`;
    for (let n = 1; M.mdImg[name] && M.mdImg[name] !== src; n++) name = `${stem}_${n}.${ext}`;
    M.mdImg[name] = src;
    lines.push(`![${stem}](${mdPath(name)})`);
  }
  const ta = $('[data-k="src"]'), t = M.text;
  let s0 = ta.selectionStart, e0 = ta.selectionEnd;
  // 行の途中のときは、文字を分けないように、その行の後ろに入れる
  if (s0 === e0 && s0 > 0 && t[s0 - 1] !== "\n") { const le = t.indexOf("\n", s0); s0 = e0 = le < 0 ? t.length : le; }
  const pre = s0 > 0 && t[s0 - 1] !== "\n" ? "\n" : "", post = t[e0] && t[e0] !== "\n" ? "\n" : "";
  const ins = pre + lines.join("\n") + post;
  setText(t.slice(0, s0) + ins + t.slice(e0));
  jump(s0 + ins.length, s0 + ins.length);
  return true;
}
// 文章モードから Markdown にしたとき: 文中の画像のデータ(data URL)を、画像のファイル(M.mdImg)にして、文中は「画像のフォルダ/名前」にする
function mdFileImages(text) {
  M.mdImg ||= {};
  let n = 0;
  return String(text || "").replace(/!\[([^\]]*)\]\((data:image\/([a-z0-9.+-]+)[^)\s]*)\)/gi, (a, alt, src, typ) => {
    let name = Object.keys(M.mdImg).find((k) => M.mdImg[k] === src);
    if (!name) {
      const ext = typ.toLowerCase().replace("jpeg", "jpg").replace("svg+xml", "svg");
      const stem = String(alt || "").replace(/[\s\\/:*?"<>|#%()[\]]+/g, "_").replace(/^_+|_+$/g, "") || "image";
      do { n++; name = `${stem}_${n}.${ext}`; } while (M.mdImg[name]);
      M.mdImg[name] = src;
    }
    return `![${alt}](${mdPath(name)})`;
  });
}
// Markdown の書き出し: 文中の画像の場所を「画像のフォルダ/名前」にし、使っている画像を一緒に入れる(画像があれば ZIP)
function mdExport(name) {
  const used = new Map();
  const text = M.text.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (a, alt, src) => {
    if (/^(https?:|data:|blob:)/i.test(src)) return a;
    const nm = mdImgName(src);
    if (!M.mdImg?.[nm]) return a;
    used.set(nm, M.mdImg[nm]);
    return `![${alt}](${mdPath(nm)})`;
  });
  if (!used.size) return download(name + ".md", text, "text/markdown");
  const bin = (u) => { const b = atob(u.slice(u.indexOf(",") + 1)), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; };
  const files = [{ name: name + ".md", data: new TextEncoder().encode(text) }, ...[...used].map(([nm, u]) => ({ name: (mdDir() ? mdDir() + "/" : "") + nm, data: bin(u) }))];
  download(name + ".zip", zipStore(files), "application/zip");
}
function mdToHtml(text) {
  const L = String(text || "").replace(/\r\n?/g, "\n").split("\n"), out = [], para = [];
  const flush = () => { if (para.length) { out.push(`<p>${para.map(mdInline).join("<br>")}</p>`); para.length = 0; } };
  const LIST = /^\s*([-*+]|\d+[.)])\s+/, ROW = /^\|.*\|\s*$/;
  let i = 0, m;
  while (i < L.length) {
    const l = L[i];
    if (/^```/.test(l)) { flush(); const buf = []; i++; while (i < L.length && !/^```/.test(L[i])) buf.push(L[i++]); i++; out.push(`<pre><code>${esc(buf.join("\n"))}</code></pre>`); continue; }
    if ((m = /^(#{1,6})\s+(.*)$/.exec(l))) { flush(); out.push(`<h${m[1].length}>${mdInline(m[2])}</h${m[1].length}>`); i++; continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { flush(); out.push("<hr>"); i++; continue; }
    if (/^>\s?/.test(l)) { flush(); const buf = []; while (i < L.length && /^>\s?/.test(L[i])) buf.push(L[i++].replace(/^>\s?/, "")); out.push(`<blockquote>${mdToHtml(buf.join("\n"))}</blockquote>`); continue; }
    if (LIST.test(l)) {
      flush();
      const tag = /^\s*\d/.test(l) ? "ol" : "ul", items = [];
      while (i < L.length && LIST.test(L[i])) items.push(L[i++].replace(LIST, "").replace(/^\[( |x)\]\s*/i, (a, c) => (c.trim() ? "☑ " : "☐ ")));
      out.push(`<${tag}>${items.map((t) => `<li>${mdInline(t)}</li>`).join("")}</${tag}>`);
      continue;
    }
    if (ROW.test(l) && i + 1 < L.length && /^\|?\s*:?-{2,}/.test(L[i + 1])) {
      flush();
      const row = (r) => r.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim()), head = row(l), rows = [];
      i += 2;
      while (i < L.length && ROW.test(L[i])) rows.push(row(L[i++]));
      out.push(`<table><thead><tr>${head.map((c) => `<th>${mdInline(c)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${mdInline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`);
      continue;
    }
    if (!l.trim()) { flush(); i++; continue; }
    para.push(l); i++;
  }
  flush();
  return out.join("\n");
}
const MD_INS = { "md-b": ["wrap", "**", "**"], "md-i": ["wrap", "*", "*"], "md-s": ["wrap", "~~", "~~"], "md-code": ["wrap", "`", "`"], "md-link": ["wrap", "[", "](https://)"],
  "md-h1": ["line", "# "], "md-h2": ["line", "## "], "md-h3": ["line", "### "], "md-ul": ["line", "- "], "md-ol": ["line", "1. "], "md-task": ["line", "- [ ] "], "md-q": ["line", "> "],
  "md-pre": ["line", "```\n\n```\n"], "md-img": ["line", "![説明](画像のアドレス)\n"], "md-hr": ["line", "---\n"], "md-table": ["line", "| 見出し | 見出し |\n| --- | --- |\n| 内容 | 内容 |\n"] };
function render() {
  try { fvPreview(); } catch { }
  { const k = M.pbg?.on && M.pbg.img ? M.pbg.img.length + M.pbg.img.slice(-64) : "";
    if (k !== pbgKey) { pbgKey = k; let st = document.getElementById("cca-ms-pbgcss"); if (!st) { st = document.createElement("style"); st.id = "cca-ms-pbgcss"; document.head.appendChild(st); } st.textContent = pbgCss(".msp .pg .pgbg"); } }
  { const em = $('[data-k="emode"]'); if (em && em !== document.activeElement) em.value = M.word ? "word" : M.md ? "md" : ""; }
  if (M.word) return wordRender();
  ui.classList.remove("word"); if (rBar) rBar.hidden = false;
  const f = M.fmt; geo();
  const edit = editing() && !M.md;
  const lay = layout(f, M, edit); layoutPages = lay; renderLines = M.text.split("\n"); pvDirty = false;
  footInfo(lay);
  $('[data-k="pv"]').innerHTML = pagesHtml(f, M, lay, false, edit);
  const pv = $('[data-k="pv"]'); pv.classList.toggle("rtl", f.vertical); pv.classList.toggle("edit", edit);
  $('.main').classList.toggle("pve", edit); if (rBar) rBar.hidden = edit; $('[data-c="relayout"]').hidden = !edit; $('[data-c="pundo"]').hidden = !edit; $('[data-c="predo"]').hidden = !edit; $('[data-k="pvhint"]').hidden = !edit;
  // 縮小表示: CSS の zoom は iPad の Safari で文字の大きさだけが別に変わり、縦書きの行がページからはみ出すので、
  // transform: scale() で縮め、縮めたあとの大きさの枠に入れて並べる
  for (const pg of pv.querySelectorAll(".pg")) {
    const box = document.createElement("div");
    box.className = "pgz";
    box.style.cssText = `flex:none;width:calc(${pg.style.width} * ${zoom});height:calc(${pg.style.height} * ${zoom})`;
    pg.style.transform = `scale(${zoom})`; pg.style.transformOrigin = "0 0";
    pg.replaceWith(box); box.appendChild(pg);
  }
  if (M.md) { pv.classList.remove("rtl", "edit"); pv.innerHTML = `<div class="mdpv" style="zoom:${zoom};background:${okBg(f.pageBg) === "transparent" ? "#ffffff" : okBg(f.pageBg)}!important;color:${okColor(f.pageFg, "#222222")}!important">${mdToHtml(M.text)}</div>`; }
  { const a = $('[data-k="mdins"]'), b = $('[data-k="msins"]'); if (a) a.hidden = !M.md; if (b) b.hidden = !!M.md; }
  ui.classList.toggle("md", !!M.md);
  if (M.md) { const on = $('[data-t].on'); if (on && ["fmt", "cover", "ill"].includes(on.dataset.t)) $('[data-t="edit"]')?.click(); }
  $('[data-k="pcount"]').textContent = T("{0} ページ", lay.pages.length);
  $('[data-k="count"]').textContent = T("{0} 字", [...M.text.replace(/\n/g, "")].length);
  nav(); imgPanel(); freePanel(); tocUi(); gut();
}
const later = () => { bwApply(); clearTimeout(timer); timer = setTimeout(render, 350); };

function fontUi() {
  const n = $('[data-f="font"]');
  n.innerHTML = NORMAL_FONTS.map(([v, l]) => `<option value="${esc(v)}">${esc(T(l))}</option>`).join("") + (M.fmt.font && !NORMAL_FONTS.some((x) => x[0] === M.fmt.font) ? `<option value="${esc(M.fmt.font)}">${esc(M.fmt.font)}</option>` : "");
  $('[data-f="fontKey"]').innerHTML = fontApi.options(M.fmt.fontKey || "");
  for (const k of ["head", "foot"]) {
    const cur = M.fmt[k + "Font"] || "";
    $(`[data-f="${k}Font"]`).innerHTML = `<option value="">${esc(T("本文と同じ"))}</option>` + NORMAL_FONTS.filter((x) => x[0]).map(([v, l]) => `<option value="${esc(v)}">${esc(T(l))}</option>`).join("") + (cur && !NORMAL_FONTS.some((x) => x[0] === cur) ? `<option value="${esc(cur)}">${esc(cur)}</option>` : "");
    $(`[data-f="${k}FontKey"]`).innerHTML = fontApi.options(M.fmt[k + "FontKey"] || "");
  }
  fvPreview();
}
function fvPreview() {
  const el = $('[data-k="fvpv"]'); if (!el) return;
  el.style.fontFamily = fontStack(M.fmt);
  el.textContent = T("吾輩は猫である。名前はまだ無い。ABC abc 0123");
}
// background image: kept small enough for the shelf file (long side 2400 px; PNG when it has transparent parts)
async function pbgLoad(src) {
  const img = new Image();
  await new Promise((ok, ng) => { img.onload = ok; img.onerror = () => ng(new Error(T("画像を読み込めませんでした"))); img.src = src; });
  const k = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight, 1));
  const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
  const g = cv.getContext("2d", { willReadFrequently: true }); g.drawImage(img, 0, 0, w, h);
  const a = g.getImageData(0, 0, w, h).data; let clear = false;
  for (let i = 3; i < a.length; i += 4 * 7) if (a[i] < 250) { clear = true; break; }
  M.pbg = { ...M.pbg, img: clear ? cv.toDataURL("image/png") : cv.toDataURL("image/jpeg", 0.9), w, h, on: true };
  pbUi(); render();
}
function pbUi() {
  M.pbg = { ...defPbg(), ...(M.pbg || {}) };
  for (const el of $$("[data-pb]")) { const v = M.pbg[el.dataset.pb]; if (el.type === "checkbox") el.checked = !!v; else el.value = v ?? ""; }
  const sel = $('[data-k="pbPick"]');
  if (sel) sel.innerHTML = `<option value="">${esc(M.pbg.img ? T("(今の画像のまま)") : T("(ライブラリから選ぶ)"))}</option>` + (ctx?.images() || []).map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join("");
}
function cvUi() {
  for (const el of $$("[data-cv]")) { const v = M.cover[el.dataset.cv]; if (el.type === "checkbox") el.checked = !!v; else el.value = v ?? ""; }
  posVis();
  const sel = $('[data-k="cvPick"]');
  sel.innerHTML = `<option value="">${esc(M.cover.img ? T("(今の画像のまま)") : T("(ライブラリから選ぶ)"))}</option>` + (ctx?.images() || []).map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join("");
  const bs = $('[data-k="bcPick"]');
  if (bs) bs.innerHTML = `<option value="">${esc(M.cover.backImg ? T("(今の画像のまま)") : T("(ライブラリから選ぶ)"))}</option>` + (ctx?.images() || []).map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join("");
}
let imgSig = "";
let freeOpen = "", freeSig = "", freeTimer = 0;
function freePanel(force) {
  const box = $('[data-k="frees"]'); if (!box) return;
  M.free = M.free || {};
  const ids = Object.keys(M.free), sig = JSON.stringify([ids, freeOpen]);
  if (!force && sig === freeSig) return; freeSig = sig;
  const opt = (v, l, cur) => `<option value="${v}" ${cur === v ? "selected" : ""}>${esc(T(l))}</option>`;
  box.innerHTML = ids.length ? ids.map((id) => {
    const fr = M.free[id] || {}, open = id === freeOpen;
    if (fr.kind === "img") {
      const rng = (k, lbl, min, max, step, val) => `<label class="f">${lbl} <span data-v="${k}">${val}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${val}" data-fo="${k}"></label>`;
      return `<div class="imgrow" data-fid="${esc(id)}"><img src="${esc(fr.src || "")}" alt="" style="background:repeating-conic-gradient(#c9c9c9 0% 25%,#ffffff 0% 50%) 0 0/12px 12px"><div class="grow"><div class="row"><b>${esc(T("フリーページ {0}(画像)", id))}</b><button data-fa="imged">${esc(T("画像編集で開く"))}</button><button data-fa="ins">${esc(T("今の位置に入れる"))}</button><button data-fa="del">${esc(T("削除"))}</button></div>
      <label class="f">${esc(T("色"))}<select data-fo="tone"><option value="" ${!fr.tone ? "selected" : ""}>${esc(T("そのまま"))}</option><option value="gray" ${fr.tone === "gray" ? "selected" : ""}>${esc(T("白黒(グレー)"))}</option><option value="bw" ${fr.tone === "bw" ? "selected" : ""}>${esc(T("白黒(2 値)"))}</option></select></label>
      ${rng("bright", esc(T("明るさ")), -50, 50, 5, fr.bright || 0)}${rng("contrast", esc(T("コントラスト")), -50, 50, 5, fr.contrast || 0)}${fr.tone === "bw" ? rng("thr", esc(T("2 値のしきい値")), 30, 220, 5, fr.thr || 128) : ""}</div></div>`;
    }
    return `<div class="imgrow" data-fid="${esc(id)}" style="display:block"><div class="row"><b>${esc(T("フリーページ {0}", id))}</b><button data-fa="edit">${esc(T(open ? "閉じる" : "編集"))}</button><button data-fa="ins">${esc(T("今の位置に入れる"))}</button><button data-fa="del">${esc(T("削除"))}</button></div>${open ? `
      <div class="row"><label class="f">${esc(T("書き方"))}<select data-fa="dir">${opt("", "本文に合わせる", fr.dir || "")}${opt("h", "横書き", fr.dir || "")}${opt("v", "縦書き", fr.dir || "")}</select></label></div>
      <div class="row"><button data-fx="bold"><b>${esc(T("太字"))}</b></button><button data-fx="italic"><i>${esc(T("斜体"))}</i></button><button data-fx="underline"><u>${esc(T("下線"))}</u></button><button data-fx="strikeThrough"><s>${esc(T("取り消し線"))}</s></button></div>
      <div class="row"><label class="f">${esc(T("文字の大きさ"))}<select data-fx="size"><option value=""></option>${[["0.75", "小さく"], ["1", "標準"], ["1.5", "大きく"], ["2.2", "とても大きく"]].map(([v, l]) => `<option value="${v}">${esc(T(l))}</option>`).join("")}</select></label>
        <label class="f">${esc(T("文字の色"))}<input type="color" data-fx="color" value="#000000"></label></div>
      <div class="row"><button data-fx="justifyLeft">${esc(T("左"))}</button><button data-fx="justifyCenter">${esc(T("中央"))}</button><button data-fx="justifyRight">${esc(T("右"))}</button><button data-fx="removeFormat">${esc(T("書式を消す"))}</button></div>
      <div class="freeed" contenteditable="true" data-fa="ed" data-ph="${esc(T("ここに書きます。文字を選んで、上のボタンで書式を付けます。"))}"></div>` : ""}</div>`;
  }).join("") : `<div class="note">${esc(T("フリーページはまだありません。"))}</div>`;
  for (const row of box.querySelectorAll("[data-fid]")) {
    const id = row.dataset.fid, ed = row.querySelector('[data-fa="ed"]');
    const eb = row.querySelector('[data-fa="edit"]'), ib = row.querySelector('[data-fa="imged"]');
    if (eb) eb.onclick = () => { freeOpen = freeOpen === id ? "" : id; freePanel(true); };
    if (ib) ib.onclick = () => editFreeImg(id).catch((e) => msg(e.message, "error"));
    for (const el of row.querySelectorAll("[data-fo]")) {
      el.oninput = () => { const sp = row.querySelector(`[data-v="${el.dataset.fo}"]`); if (sp) sp.textContent = el.value; };
      el.onchange = () => { const k = el.dataset.fo; M.free[id] = { ...(M.free[id] || {}), [k]: el.type === "range" ? +el.value : el.value }; if (k === "tone") freePanel(true); render(); };
    }
    row.querySelector('[data-fa="ins"]').onclick = () => insLine(`[[フリーページ:${id}]]\n`);
    row.querySelector('[data-fa="del"]').onclick = async () => {
      if (!(await askYesNo(T("このフリーページを消します。よろしいですか?"), { T, ok: "削除" }))) return;
      delete M.free[id]; if (freeOpen === id) freeOpen = "";
      setText(M.text.replace(new RegExp(`^\\[\\[(?:フリーページ|free):${id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\]\\]\\n?`, "gm"), ""));
      freePanel(true);
    };
    if (!ed) continue;
    ed.innerHTML = freeClean(M.free[id]?.html || "");
    const save = () => { clearTimeout(freeTimer); freeTimer = setTimeout(() => { M.free[id] = { ...(M.free[id] || {}), html: freeClean(ed.innerHTML) }; render(); }, 300); };
    ed.oninput = save;
    row.querySelector('[data-fa="dir"]').onchange = (e) => { M.free[id] = { ...(M.free[id] || {}), dir: e.target.value }; render(); };
    const cmd = (c, v) => { ed.focus(); document.execCommand("styleWithCSS", false, true); document.execCommand(c, false, v); save(); };
    for (const b of row.querySelectorAll("button[data-fx]")) { b.onmousedown = (e) => e.preventDefault(); b.onclick = () => cmd(b.dataset.fx); }
    row.querySelector('[data-fx="color"]').oninput = (e) => cmd("foreColor", e.target.value);
    row.querySelector('[data-fx="size"]').onchange = (e) => {
      const v = e.target.value; e.target.value = ""; if (!v) return;
      ed.focus(); document.execCommand("styleWithCSS", false, false); document.execCommand("fontSize", false, "7");
      for (const fnt of ed.querySelectorAll('font[size="7"]')) { const sp = document.createElement("span"); sp.style.fontSize = `${v}em`; sp.append(...fnt.childNodes); fnt.replaceWith(sp); }
      save();
    };
  }
}
async function newFreeImg() {
  if (!ctx?.editImage || !ctx?.upload) throw new Error(T("画像編集を開けませんでした"));
  const g = geometry(M.fmt), bl = M.fmt.bleed ? 6 : 0, wmm = g.pw + bl, hmm = g.ph + bl, k = Math.min((+M.fmt.imgDpi || 300) / 25.4, 8192 / Math.max(wmm, hmm));
  const c = document.createElement("canvas"); c.width = Math.round(wmm * k); c.height = Math.round(hmm * k);
  M.free = M.free || {};
  const id = String(Object.keys(M.free).reduce((a, n) => Math.max(a, +n || 0), 0) + 1);
  M.free[id] = { kind: "img", src: c.toDataURL("image/png"), w: c.width, h: c.height };
  insLine(`[[フリーページ:${id}]]\n`); freePanel(true);
  await editFreeImg(id);
}
async function editFreeImg(id) {
  const fr = M.free?.[id];
  if (!fr) return;
  if (!ctx?.editImage || !ctx?.upload) throw new Error(T("画像編集を開けませんでした"));
  const blob = await (await fetch(fr.src)).blob();
  const value = await ctx.upload(new File([blob], `free_page_${id}.png`, { type: blob.type || "image/png" }));
  // keeps the page size (pixels), so that the image fits the page exactly
  const put = async (src, hist = "") => {
    const w0 = M.free[id]?.w, h0 = M.free[id]?.h;
    if (w0 && h0) {
      const im = new Image(); im.src = src; await im.decode();
      if (im.naturalWidth !== w0 || im.naturalHeight !== h0) {
        const c = document.createElement("canvas"); c.width = w0; c.height = h0;
        const x = c.getContext("2d");
        const s = Math.min(w0 / im.naturalWidth, h0 / im.naturalHeight), dw = im.naturalWidth * s, dh = im.naturalHeight * s;
        x.drawImage(im, (w0 - dw) / 2, (h0 - dh) / 2, dw, dh);
        src = c.toDataURL("image/png");
      }
    }
    M.free[id] = { ...(M.free[id] || {}), kind: "img", src, ...(hist ? { hist } : {}) };
    freePanel(true); render();
  };
  ctx.editImage(value, async (info) => {
    try {
      const q = new URLSearchParams({ filename: info.filename, subfolder: info.subfolder || "", type: info.type || "output" });
      await put(await dataUrlOf(api.apiURL(`/view?${q}`)));
    } catch (e) { msg(e.message, "error"); }
  }, async (blob, hist) => {
    await put(await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(blob); }), hist);
  }, M.free[id]?.hist || "");
}
function lcsOps(a, b) {
  const n = a.length, m = b.length, w = m + 1, dp = new Uint32Array((n + 1) * w), ops = [];
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i * w + j] = a[i] === b[j] ? dp[(i + 1) * w + j + 1] + 1 : Math.max(dp[(i + 1) * w + j], dp[i * w + j + 1]);
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { ops.push(["=", a[i]]); i++; j++; }
    else if (dp[(i + 1) * w + j] >= dp[i * w + j + 1]) ops.push(["-", a[i++]]);
    else ops.push(["+", b[j++]]);
  }
  while (i < n) ops.push(["-", a[i++]]);
  while (j < m) ops.push(["+", b[j++]]);
  return ops;
}
function diffView(a, b) {
  const A = a.split("\n"), B = b.split("\n");
  let s0 = 0; while (s0 < A.length && s0 < B.length && A[s0] === B[s0]) s0++;
  let e0 = 0; while (e0 < A.length - s0 && e0 < B.length - s0 && A[A.length - 1 - e0] === B[B.length - 1 - e0]) e0++;
  const a2 = A.slice(s0, A.length - e0), b2 = B.slice(s0, B.length - e0);
  const mid = a2.length * b2.length <= 4e6 ? lcsOps(a2, b2) : [...a2.map((l) => ["-", l]), ...b2.map((l) => ["+", l])];
  const ops = [...A.slice(0, s0).map((l) => ["=", l]), ...mid, ...A.slice(A.length - e0).map((l) => ["=", l])];
  let oh = "", nh = "", hunks = 0;
  for (let i = 0; i < ops.length;) {
    if (ops[i][0] === "=") { oh += esc(ops[i][1]) + "\n"; nh += esc(ops[i][1]) + "\n"; i++; continue; }
    const del = [], add = [];
    while (i < ops.length && ops[i][0] !== "=") { (ops[i][0] === "-" ? del : add).push(ops[i][1]); i++; }
    hunks++;
    const dt = del.join("\n"), at = add.join("\n");
    const co = dt && at && dt.length * at.length <= 4e6 ? lcsOps([...dt], [...at]) : [...(dt ? [["-", dt]] : []), ...(at ? [["+", at]] : [])];
    let os = "", ns = "";
    for (let k = 0; k < co.length;) {
      const op = co[k][0]; let t = "";
      while (k < co.length && co[k][0] === op) t += co[k++][1];
      if (op === "=") { os += esc(t); ns += esc(t); } else if (op === "-") os += `<del>${esc(t)}</del>`; else ns += `<ins>${esc(t)}</ins>`;
    }
    oh += del.length ? os + "\n" : `<span class="dfgap" title="${esc(T("ここに増えます"))}"></span>\n`;
    nh += add.length ? ns + "\n" : `<span class="dfgap" title="${esc(T("ここが消えます"))}"></span>\n`;
  }
  return { oh, nh, hunks };
}
function closeDiff() { for (const el of $$(".dfo")) el.remove(); }
async function latestFromFile() {
  const cs = shelfCurrent();
  if (!cs.sid || !cs.wid) { msg(T("本棚で話を開いてから使ってください。"), "error"); return; }
  const w = (await get(`/cca_shelf/work?sid=${encodeURIComponent(cs.sid)}&id=${encodeURIComponent(cs.wid)}`)).work;
  const neu = String((w.manuscript ? w.manuscript.text : w.story?.text) || "").replace(/\r\n?/g, "\n"), old = M.text;
  if (neu === old) { msg(T("ファイルの内容は、いまの内容と同じです。"), "info"); return; }
  closeDiff();
  const d = diffView(old, neu);
  const oldBox = document.createElement("div"); oldBox.className = "dfo old";
  oldBox.innerHTML = `<div class="dfh"><b>${esc(T("旧(いまの内容)"))}</b><span class="note">${esc(T("赤い所が、新しい内容ではなくなる所です。変更 {0} か所", d.hunks))}</span><span style="flex:1"></span>`
    + `<button class="dfx" data-df="discard">${esc(T("旧を破棄して、新しい内容にする"))}</button><button data-df="keep">${esc(T("やめる(旧のまま)"))}</button></div><div class="dfb">${d.oh}</div>`;
  const newBox = document.createElement("div"); newBox.className = "dfo";
  newBox.innerHTML = `<div class="dfh"><b>${esc(T("新(ファイルの内容)"))}</b><span class="note">${esc(T("緑の所が、ファイルで増えた所です"))}</span></div><div class="dfb">${d.nh}</div>`;
  const pvCol = $('[data-k="pv"]').parentElement;
  if (getComputedStyle(pvCol).position === "static") pvCol.style.position = "relative";
  pvCol.appendChild(oldBox);
  $(".edwrap").appendChild(newBox);
  for (const [box, sel] of [[oldBox, "del, .dfgap"], [newBox, "ins, .dfgap"]]) {
    const first = box.querySelector(`.dfb ${sel.split(", ").join(", .dfb ")}`), body = box.querySelector(".dfb");
    if (first) body.scrollTop = Math.max(0, first.offsetTop - body.offsetTop - 40);
  }
  oldBox.querySelector('[data-df="keep"]').onclick = () => closeDiff();
  oldBox.querySelector('[data-df="discard"]').onclick = () => { closeDiff(); setText(neu); shelfApi?.adopt(); msg(T("新しい内容にしました(「元に戻す」で戻せます)"), "info"); };
}
function newFree() {
  M.free = M.free || {};
  const id = String(Object.keys(M.free).reduce((a, k) => Math.max(a, +k || 0), 0) + 1);
  M.free[id] = { html: "", dir: "" }; freeOpen = id;
  insLine(`[[フリーページ:${id}]]\n`); freePanel(true);
}
function imgPanel(force) {
  const box = $('[data-k="imgs"]'), ids = Object.keys(M.images), sig = JSON.stringify([ids, M.imgOpts, ids.map((i) => widthOf(i))]);
  if (!force && sig === imgSig) return; imgSig = sig;
  box.innerHTML = ids.length ? ids.map((id) => {
    const o = M.imgOpts[id] || {}, w = widthOf(id);
    const rng = (k, lbl, min, max, step, val) => `<label class="f">${lbl} <span data-v="${k}">${val}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${val}" data-io="${k}"></label>`;
    return `<div class="imgrow" data-id="${esc(id)}"><img src="${esc(M.images[id])}" alt=""><div class="grow"><div class="row"><b>${esc(T("挿絵 {0}", id))}</b><button data-ii="ins">${esc(T("今の位置に入れる"))}</button><button data-ii="del">${esc(T("削除"))}</button></div>
      ${rng("w", esc(T("横幅(%)")), 10, 100, 5, w)}${rng("h", esc(T("高さの上限(%)")), 20, 100, 5, o.h || 100)}
      <div class="row"><label class="f">${esc(T("上下の位置"))}<select data-io="va"><option value="top" ${o.va === "top" ? "selected" : ""}>${esc(T("上"))}</option><option value="mid" ${!o.va || o.va === "mid" ? "selected" : ""}>${esc(T("中央"))}</option><option value="bottom" ${o.va === "bottom" ? "selected" : ""}>${esc(T("下"))}</option><option value="custom" ${o.va === "custom" ? "selected" : ""}>${esc(T("任意"))}</option></select></label>${o.va === "custom" ? `<label class="f">${esc(T("上から(%)"))}<input type="number" data-io="y" min="0" max="100" step="1" value="${Number.isFinite(+o.y) && o.y !== undefined ? o.y : 50}" style="width:100%"></label>` : ""}</div>
      <div class="row"><label class="f">${esc(T("左右の位置"))}<select data-io="ha"><option value="left" ${o.ha === "left" ? "selected" : ""}>${esc(T("左"))}</option><option value="mid" ${!o.ha || o.ha === "mid" ? "selected" : ""}>${esc(T("中央"))}</option><option value="right" ${o.ha === "right" ? "selected" : ""}>${esc(T("右"))}</option><option value="custom" ${o.ha === "custom" ? "selected" : ""}>${esc(T("任意"))}</option></select></label>${o.ha === "custom" ? `<label class="f">${esc(T("左から(%)"))}<input type="number" data-io="x" min="0" max="100" step="1" value="${Number.isFinite(+o.x) && o.x !== undefined ? o.x : 50}" style="width:100%"></label>` : ""}</div>
      <label class="f">${esc(T("色"))}<select data-io="tone"><option value="" ${!o.tone ? "selected" : ""}>${esc(T("そのまま"))}</option><option value="gray" ${o.tone === "gray" ? "selected" : ""}>${esc(T("白黒(グレー)"))}</option><option value="bw" ${o.tone === "bw" ? "selected" : ""}>${esc(T("白黒(2 値)"))}</option></select></label>
      <label class="f"><input type="checkbox" data-io="pnum" ${o.pnum ? "checked" : ""}> ${esc(T("このページにページ番号を出す"))}</label>
      <div class="row"><label class="f">${esc(T("番号の色"))}<select data-io="pcol"><option value="" ${!o.pcol ? "selected" : ""}>${esc(T("本文と同じ"))}</option><option value="white" ${o.pcol === "white" ? "selected" : ""}>${esc(T("白"))}</option><option value="black" ${o.pcol === "black" ? "selected" : ""}>${esc(T("黒"))}</option><option value="custom" ${o.pcol === "custom" ? "selected" : ""}>${esc(T("任意"))}</option></select></label>
        ${o.pcol === "custom" ? `<label class="f">${esc(T("任意の色"))}<input type="color" data-io="pcolv" value="${esc(o.pcolv || "#ffffff")}"></label>` : ""}</div>
      ${rng("bright", esc(T("明るさ")), -50, 50, 5, o.bright || 0)}${rng("contrast", esc(T("コントラスト")), -50, 50, 5, o.contrast || 0)}${o.tone === "bw" ? rng("thr", esc(T("2 値のしきい値")), 30, 220, 5, o.thr || 128) : ""}</div></div>`;
  }).join("") : `<div class="note">${esc(T("挿絵はまだありません。"))}</div>`;
  for (const row of box.querySelectorAll(".imgrow")) {
    const id = row.dataset.id;
    for (const el of row.querySelectorAll("[data-io]")) {
      el.oninput = () => { const sp = row.querySelector(`[data-v="${el.dataset.io}"]`); if (sp) sp.textContent = el.value; };
      el.onchange = () => {
        const k = el.dataset.io, v = el.type === "checkbox" ? el.checked : el.type === "range" || el.type === "number" ? +el.value : el.value, prev = (M.imgOpts[id] || {})[k];
        if ((k === "va" || k === "ha") && v === "custom") { const pk = k === "va" ? "y" : "x", pv = PRESET_PCT[prev === "mid" || !prev ? (k === "va" ? "mid" : "center") : prev]; M.imgOpts[id] = { ...(M.imgOpts[id] || {}), [k]: v, [pk]: pv ?? 50 }; imgSig = ""; render(); return; }
        if (k === "w") { setText(M.text.replace(new RegExp(`!\\[\\[img:${id}(?:\\|\\d+)?\\]\\]`, "g"), `![[img:${id}|${v}]]`)); return; }
        M.imgOpts[id] = { ...(M.imgOpts[id] || {}), [k]: v }; imgSig = ""; render();
      };
    }
    row.querySelector('[data-ii="ins"]').onclick = () => placeImage(id);
    row.querySelector('[data-ii="del"]').onclick = async () => { if (!(await askYesNo(T("この挿絵を消します。よろしいですか?"), { T, ok: "削除" }))) return; delete M.images[id]; delete M.imgOpts[id]; setText(M.text.replace(new RegExp(`^!\\[\\[img:${id}(?:\\|\\d+)?\\]\\]\\n?`, "gm"), "")); imgSig = ""; imgPanel(true); };
  }
}
function widthOf(id) { const m = new RegExp(`!\\[\\[img:${id}(?:\\|(\\d+))?\\]\\]`).exec(M.text); return m && m[1] ? +m[1] : 90; }
function fToUi() {
  bwApply();
  fontUi();
  for (const el of $$("[data-f]")) { const v = M.fmt[el.dataset.f]; if (el.type === "checkbox") el.checked = !!v; else el.value = v; }
  for (const b of $$("[data-v]")) b.classList.toggle("on", (b.dataset.v === "1") === M.fmt.vertical);
  pgCheck();
  for (const k of ["cpl", "lines"]) $(`[data-f="${k}"]`).disabled = M.fmt.auto;
  const sp = !!M.fmt.useSpecial;
  $('[data-f="font"]').disabled = sp; $('[data-f="fontKey"]').disabled = !sp;
  $('[data-k="spbox"]').hidden = !sp; $('[data-k="spbtn"]').hidden = !sp;
  $('[data-k="gapbox"]').hidden = !(M.fmt.cols > 1);
  for (const k of ["head", "foot"]) { const e = !!M.fmt[k + "UseSpecial"]; $(`[data-f="${k}Font"]`).disabled = e; $(`[data-f="${k}FontKey"]`).disabled = !e; $(`[data-k="${k}spbox"]`).hidden = !e; }
  $('[data-k="sepbox"]').hidden = M.fmt.head !== "both";
  posVis();
}
function posVis() {
  for (const el of $$("[data-show]")) { const [g, k] = el.dataset.show.split(":"); el.hidden = (g === "co" ? M.colo : g === "f" ? M.fmt : g === "toc" ? M.toc : g === "tp" ? M.tp : M.cover)?.[k] !== "custom"; }
}
function logoPanel() {
  const box = $('[data-k="logos"]'); if (!box) return;
  const l = M.colo?.logos || [];
  const rng = (k, lbl, min, max, step, val) => `<label class="f">${lbl} <span data-v="${k}">${val}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${val}" data-lo="${k}"></label>`;
  box.innerHTML = l.map((o) => `<div class="imgrow" data-lid="${esc(o.id)}"><img src="${esc(o.src)}" alt=""><div class="grow"><div class="row"><b>${esc(T("ロゴ {0}", o.id))}</b><button data-lg="del">${esc(T("削除"))}</button></div>
      ${rng("x", esc(T("左から(%)")), 0, 100, 1, o.x)}${rng("y", esc(T("上から(%)")), 0, 100, 1, o.y)}${rng("w", esc(T("横幅(%)")), 5, 100, 1, o.w)}
      <label class="f">${esc(T("色"))}<select data-lo="tone"><option value="" ${!o.tone ? "selected" : ""}>${esc(T("そのまま"))}</option><option value="gray" ${o.tone === "gray" ? "selected" : ""}>${esc(T("白黒(グレー)"))}</option><option value="bw" ${o.tone === "bw" ? "selected" : ""}>${esc(T("白黒(2 値)"))}</option></select></label>
      ${o.tone === "bw" ? rng("thr", esc(T("2 値のしきい値")), 30, 220, 5, o.thr || 128) : ""}</div></div>`).join("");
  for (const row of box.querySelectorAll(".imgrow")) {
    const o = l.find((x) => String(x.id) === row.dataset.lid); if (!o) continue;
    for (const el of row.querySelectorAll("[data-lo]")) {
      el.oninput = () => { const sp = row.querySelector(`[data-v="${el.dataset.lo}"]`); if (sp) sp.textContent = el.value; if (el.type === "range") { o[el.dataset.lo] = +el.value; later(); } };
      el.onchange = () => { o[el.dataset.lo] = el.type === "range" ? +el.value : el.value; if (el.dataset.lo === "tone") logoPanel(); later(); };
    }
    row.querySelector('[data-lg="del"]').onclick = () => { M.colo.logos = l.filter((x) => x !== o); logoPanel(); render(); };
  }
}
function addLogo(src) {
  M.colo = M.colo || defColo(); const l = M.colo.logos || [];
  const id = Math.max(0, ...l.map((x) => +x.id).filter(Number.isFinite)) + 1;
  M.colo.logos = [...l, { id, src, x: 50, y: 85, w: 20, tone: "", thr: 128 }]; M.colo.on = true;
  xToUi(); render();
}
function xToUi() {
  { const tp = { ...defTp(), ...(M.tp || {}) }; for (const el of $$("[data-tp]")) el.value = tp[el.dataset.tp] ?? ""; }
  for (const el of $$("[data-co]")) { const v = el.dataset.co === "title" ? (M.colo?.title ?? M.title) : M.colo?.[el.dataset.co]; if (el.type === "checkbox") el.checked = !!v; else el.value = v ?? ""; }
  posVis(); logoPanel(); tocUi();
}
function tocUi() {
  const t = M.toc || (M.toc = defToc());
  for (const el of $$("[data-toc]")) { const v = t[el.dataset.toc] ?? defToc()[el.dataset.toc]; if (el.type === "checkbox") el.checked = !!v; else el.value = v ?? ""; }
  posVis();
  const has = TOC_MARK.test(M.text || ""), use = t.on && t.pos === "custom", w = $('[data-k="tocwarn"]');
  if (!w) return;
  const m = use && !has ? T("本文に目次を入れる位置がありません。入れたい行にカーソルを置いて、「いまの位置に目次を入れる」を押してください。")
    : has && !use ? T("本文に [[目次]] がありますが、今の設定では使われません。使うときは、「目次を付ける」にチェックを入れて、場所を「任意」にしてください。") : "";
  w.textContent = m; w.hidden = !m;
}
function insToc() {
  const ta = $('[data-k="src"]'), p = ta.selectionStart, ls = M.text.lastIndexOf("\n", p - 1) + 1;
  let cut = 0;
  const t = M.text.replace(/^\[\[(?:目次|toc)\]\][ \t]*(?:\n|$)/gm, (m, off) => { if (off < ls) cut += m.length; return ""; });
  M.toc = { ...(M.toc || defToc()), on: true, pos: "custom" };
  const at = ls - cut;
  setText(t.slice(0, at) + "[[目次]]\n" + t.slice(at));
}
const INFO = [
  ['[data-f="auto"]', "オンにすると、ページの大きさ・余白・文字の大きさから字数と行数が決まります。「40字×40行」のように決めたいときはオフにして、字数と行数を入れます。"],
  ['[data-f="useSpecial"]', "画像編集・動画編集で追加したフォントを使います。オンにして、下の一覧から選びます。"],
  ['[data-f="bleed"]', "印刷所へ入稿するときの設定です。仕上がりの外側に 3mm の塗り足しと、トンボ(裁ち位置の印)を付けて書き出します。"],
  ['[data-tp="title"]', "空欄のときは、上の題名を使います。"],
  ['[data-toc="on"]', "章(#)と節(##)の見出しから、ページ番号つきの目次を作ります。場所は「本文の前」「本文のあと」「任意」から選びます。「任意」のときは、入れたい行にカーソルを置いて「いまの位置に目次を入れる」を押します。"],
  ['[data-co="on"]', "最後の本文ページ(裏表紙の前)に、発行日などを書いたページを付けます。入れた項目だけが並びます。"],
  ['[data-f="pdfStyle"]', "300dpi・600dpi で保存するときに、選んだフォントとページの色を使います。切ると、標準の明朝・白地・黒字で保存します。「文字のまま」のときは、フォントはいつも使い、色は白地・黒字です。"],
  ['[data-f="footStart"]', "「何ページ目を 1 ページにするか」で決めたページに付ける番号です。雑誌の途中に載る原稿などで、37 ページから始まるときは 37 にします(表紙から数えるときは、表紙の番号になります)。目次の番号も同じ数え方です。"],
  ['[data-f="footFrom"]', "何ページ目を 1 ページとして数えるかを決めます。表紙と扉があるときは、それも 1 ページ目から数えます。たとえば表紙と扉があって「3」にすると、本文の最初のページが 1 になり、表紙と扉には番号が出ません。「1」なら、最初のページが 1 です。目次の番号も同じ数え方になります。"],
  ['[data-f="pdfSpread"]', "PDF を、2 ページずつ横向きの 1 枚にして保存します。表紙と扉があれば、その 2 つが最初の 1 枚になります。どちらか 1 つだけのときは、それだけを 1 ページで入れて、本文から 2 ページずつにします。縦書きは右のページから、横書きは左のページから並べます。裏表紙は 1 ページのままです。"],
  ['[data-f="pdfMode"]', "「文字のまま」は、文字を選んだり検索したりでき、容量も小さくなります。300dpi・600dpi は、ページを画像にして保存します。"],
  ['[data-k="pmode"]', "「ハイライトするだけ」は本文を変えません。「直し案も出す」は、押した所だけ直します。「すべて自動」は、直し案のある所をすべて直します(元に戻せます)。意味や文体は変えません。"],
  ['[data-k="pextra"]', "AI に伝えたいことがあれば入れます(例: 会話文は直さない)。"],
];
function fieldify() {
  for (const lab of $$("label.f")) {
    const c = lab.querySelector("input, select, textarea");
    if (c?.type === "checkbox") lab.classList.add("ck");
  }
  for (const [sel, txt] of INFO) {
    const ctl = ui.querySelector(sel), lab = ctl?.closest("label.f");
    if (!lab || lab._fy) continue;
    const tn = [...lab.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim());
    if (!tn.length) continue;
    lab._fy = true;
    const lt = document.createElement("span"); lt.className = "lt";
    tn[0].before(lt); for (const n of tn) lt.append(n);
    const b = document.createElement("button"); b.type = "button"; b.className = "ib fi"; b.title = T("説明を表示"); b.textContent = "ⓘ";
    const box = document.createElement("div"); box.className = "ibox hide"; box.textContent = T(txt);
    lab._ib = box;
    lt.after(b);
    if (lab.classList.contains("ck")) lab.after(box); else b.after(box);
    box.addEventListener("click", (e) => e.preventDefault());
    b.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); box.classList.toggle("hide"); b.classList.toggle("on", !box.classList.contains("hide")); });
  }
}
const preGet = (k) => Object.fromEntries(Object.entries(SRV.presets).filter(([n]) => n.startsWith(k + "::")).map(([n, v]) => [n.slice(k.length + 2), v]));
function preFill(kind, pick) {
  const sel = $(`[data-k="${kind}pre"]`); if (!sel) return;
  const names = Object.keys(preGet(kind)).sort((a, b) => a.localeCompare(b, "ja")), cur = pick ?? sel.value;
  sel.innerHTML = `<option value="">${esc(T("(プリセットを選択)"))}</option>` + names.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join("");
  sel.value = names.includes(cur) ? cur : "";
}
function bindExtra() {
  $('[data-k="logoPick"]').onchange = (e) => {
    const v = e.target.value; if (!v) return; e.target.value = "";
    if (v === "__file") { $('[data-k="logoFile"]').click(); return; }
    toDataUrl(ctx.imageUrl(v)).then(addLogo).catch((er) => msg(er.message, "error"));
  };
  $('[data-k="logoFile"]').onchange = (e) => { const f = e.target.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => addLogo(r.result); r.readAsDataURL(f); e.target.value = ""; };
  for (const kind of ["fmt", "colo"]) {
    const sel = $(`[data-k="${kind}pre"]`); if (!sel) continue;
    sel.onchange = () => {
      const p = preGet(kind)[sel.value]; if (!p) return;
      if (kind === "fmt") { M.fmt = { ...M.fmt, ...JSON.parse(JSON.stringify(p)) }; fToUi(); fmtRemember(); } else { M.colo = { ...defColo(), logos: M.colo?.logos || [], ...JSON.parse(JSON.stringify(p)), on: true }; xToUi(); }
      render();
    };
    $(`[data-c="${kind}pre-save"]`).onclick = async () => {
      const name = ((await askText(T("プリセット名(同じ名前は上書き)"), sel.value, { T })) || "").trim(); if (!name) return;
      const { on, ...colo } = M.colo || {}; SRV.presets = { ...SRV.presets, [`${kind}::${name}`]: JSON.parse(JSON.stringify(kind === "fmt" ? M.fmt : colo)) }; saveSrv("presets"); preFill(kind, name);
    };
    $(`[data-c="${kind}pre-del"]`).onclick = async () => {
      const n = sel.value; if (!n || !preGet(kind)[n]) return;
      if (!(await askYesNo(T("プリセット「{0}」を削除しますか?", n), { T, ok: "削除" }))) return;
      const { [`${kind}::${n}`]: gone, ...rest } = SRV.presets; SRV.presets = rest; saveSrv("presets"); preFill(kind);
    };
    preFill(kind);
  }
  for (const el of $$("[data-tp]")) el.oninput = el.onchange = () => {
    M.tp = { ...defTp(), ...(M.tp || {}) }; const k = el.dataset.tp, prev = M.tp[k];
    M.tp[k] = el.type === "number" ? (el.value === "" ? defTp()[k] : +el.value) : el.value;
    if (el.tagName === "SELECT" && el.value === "custom" && PRESET_PCT[prev] != null) { M.tp[k === "pos" ? "py" : "px"] = PRESET_PCT[prev]; xToUi(); }
    posVis(); later();
  };
  for (const el of $$("[data-toc]")) el.onchange = () => { M.toc = M.toc || defToc(); M.toc[el.dataset.toc] = el.type === "checkbox" ? el.checked : el.type === "number" ? (el.value === "" ? defToc()[el.dataset.toc] : +el.value) : el.dataset.toc === "cols" ? +el.value || 0 : el.value; tocUi(); render(); };
  $('[data-c="toc-ins"]').onclick = insToc;
  for (const el of $$("[data-co]")) el.oninput = el.onchange = () => {
    M.colo = M.colo || defColo(); const k = el.dataset.co, prev = M.colo[k];
    M.colo[k] = el.type === "checkbox" ? el.checked : el.type === "number" ? +el.value : el.value;
    if (el.tagName === "SELECT" && el.value === "custom" && PRESET_PCT[prev] != null) { M.colo[k === "pos" ? "py" : "px"] = PRESET_PCT[prev]; xToUi(); }
    posVis(); later();
  };
  for (const n of $$(".note[data-k]")) if (!n.hasAttribute("style")) n.setAttribute("style", "margin:0");
  try { fieldify(); fieldInfo(ui); } catch (e) { console.warn(e); }
}
function mToUi() { M.text = String(M.text || "").replace(/\r\n?/g, "\n"); xToUi(); cvUi(); pbUi(); $('[data-k="title"]').value = M.title; $('[data-k="author"]').value = M.author; $('[data-k="src"]').value = M.text; fToUi(); wordUi(); if (M.word) { if (!M.html || M.html === "<p><br></p>") M.html = fromText(M.text, M.images); wd.load(M.html, M.comments); wordSync(); } hlDraw(); gut(); imgSig = ""; render(); imgPick(); }

function snap() { if (undo[undo.length - 1] !== M.text) { undo.push(M.text); if (undo.length > 200) undo.shift(); redo = []; } }
let snapAt = 0;
function snapTyping() { const now = Date.now(); if (now - snapAt > 700) snap(); snapAt = now; }
const brief = (t) => { const a = [...t]; return a.length > 14 ? T("{0}…({1} 字)", a.slice(0, 12).join(""), a.length) : t; };
function diffNote(from, to, redoing) {
  let i = 0; while (i < from.length && i < to.length && from[i] === to[i]) i++;
  let j = 0; while (j < from.length - i && j < to.length - i && from[from.length - 1 - j] === to[to.length - 1 - j]) j++;
  const a = from.slice(i, from.length - j), b = to.slice(i, to.length - j), line = from.slice(0, i).split("\n").length;
  const what = redoing ? (!a ? T("「{0}」を入れました", brief(b)) : !b ? T("「{0}」を消しました", brief(a)) : T("「{0}」を「{1}」にしました", brief(a), brief(b)))
    : (!b ? T("「{0}」を取り消しました", brief(a)) : !a ? T("「{0}」を戻しました", brief(b)) : T("「{0}」を「{1}」に戻しました", brief(a), brief(b)));
  return T(redoing ? "やり直しました({0} 行目): {1}" : "元に戻しました({0} 行目): {1}", line, what);
}
const flash = (t) => { if (ctx?.notify) ctx.notify(t, "info", null, { toast: true, ms: 1000, key: "ms-undo" }); else askNotice(t, { T }); };
function stepText(from, stack, other, redoing) {
  while (stack.length && stack[stack.length - 1] === from) stack.pop();
  if (!stack.length) { flash(T(redoing ? "これ以上、やり直せません" : "これ以上、元に戻せません")); return; }
  other.push(from); const to = stack.pop(); setText(to, true); flash(diffNote(from, to, redoing));
}
function doUndo() { stepText(M.text, undo, redo, false); snapAt = 0; }
function doRedo() { stepText(M.text, redo, undo, true); snapAt = 0; }
function setText(t, noSnap) {
  if (!noSnap) snap(); const before = M.text; M.text = t;
  const ta = $('[data-k="src"]'), st = ta.scrollTop, sl = ta.scrollLeft;
  ta.value = t; ta.scrollTop = st; ta.scrollLeft = sl;
  shiftIssues(before, t); marksRefresh(); hlDraw(); gut(); render();
}
let issueSug = false;
function shiftIssues(a, b) {
  if (!issues.length || a === b) return;
  const n = Math.min(a.length, b.length);
  let p = 0; while (p < n && a.charCodeAt(p) === b.charCodeAt(p)) p++;
  let q = 0; while (q < n - p && a.charCodeAt(a.length - 1 - q) === b.charCodeAt(b.length - 1 - q)) q++;
  const ea = a.length - q, d = b.length - a.length;
  issues = issues.filter((x) => x.end <= p || x.start >= ea).map((x) => (x.start >= ea ? { ...x, start: x.start + d, end: x.end + d } : x))
    .filter((x) => b.slice(x.start, x.end) === x.original);
  const box = $('[data-k="issues"]'); if (box && box.innerHTML) issueList(issueSug);
}
let marks = []; // [{s,e,cur}]
function marksRefresh() {
  const f = $('[data-k="find"]'), q = f ? f.value : "";
  if (!q) { marks = []; return; }
  const all = findAll(); marks = all.map((s) => ({ s, e: s + q.length, cur: s === findPos }));
  const c = $('[data-k="fcount"]'); if (c) c.textContent = T("{0} 件", all.length);
}
function hlDraw() {
  if (M.word) return wd?.highlight(issues, marks);
  const t = M.text, hl = $('[data-k="hl"]'), ta = $('[data-k="src"]');
  const fit = (m) => {
    if (m.e > m.s) return m;
    if (m.s < t.length) return { ...m, e: m.s + (/[\uD800-\uDBFF]/.test(t[m.s]) ? 2 : 1) };
    return m.s > 0 ? { ...m, s: m.s - (/[\uDC00-\uDFFF]/.test(t[m.s - 1]) ? 2 : 1) } : m;
  };
  const all = [...issues.map((x) => ({ s: x.start, e: x.end })), ...marks.map((x) => ({ s: x.s, e: x.e, cur: x.cur }))].map(fit);
  hl.textContent = t + "\n";
  hl.scrollTop = ta.scrollTop; hl.scrollLeft = ta.scrollLeft;
  const node = hl.firstChild, hr = hl.getBoundingClientRect(); if (!node || !hr.width) return;
  const rg = document.createRange(), box = document.createDocumentFragment(), len = node.length;
  for (const m of all) {
    if (!(m.s >= 0 && m.e <= len && m.e > m.s)) continue;
    rg.setStart(node, m.s); rg.setEnd(node, m.e);
    for (const r of rg.getClientRects()) {
      if (!r.width || !r.height) continue;
      const el = document.createElement("mark"); if (m.cur) el.className = "cur";
      el.style.cssText = `position:absolute;left:${r.left - hr.left + hl.scrollLeft}px;top:${r.top - hr.top + hl.scrollTop}px;width:${r.width}px;height:${r.height}px`;
      box.appendChild(el);
    }
  }
  hl.appendChild(box);
}
// line labels: with page breaks in the text, "printed page number-line on that page"; page break lines get none
function lineLabels(src) {
  const isPb = (t) => /^\[\[(改ページ|pb)\]\]$/.test(t.replace(/\s+$/, ""));
  const pages = layoutPages?.pages;
  if (M.md || !pages || !src.some(isPb)) return src.map((_, i) => i + 1);
  const at = [];
  pages.forEach((pg, i) => { for (const l of [pg, ...pg.lines]) { const si = l === pg ? pg.si : l.p; if (si !== undefined && at[si] === undefined) at[si] = i; } });
  // lines that put nothing on a page: same page as the line before, or the next page right after a break
  let last = -1, broke = false;
  const page = src.map((t, si) => {
    if (isPb(t)) { broke = true; return -1; }
    let i = at[si];
    if (i === undefined && broke) { const next = at.slice(si + 1).find((x) => x !== undefined); i = next ?? last + 1; }
    if (i === undefined) i = last >= 0 ? last : at.find((x) => x !== undefined) ?? 0;
    broke = false;
    return (last = i);
  });
  const n0 = Math.max(1, Math.floor(+M.fmt.footFrom) || 1), s0 = Math.max(1, Math.floor(+M.fmt.footStart) || 1);
  let cur = -1, n = 0;
  return page.map((i) => {
    if (i < 0) return "";
    if (i !== cur) { cur = i; n = 0; }
    n++;
    return i + 1 >= n0 ? `${i + 1 - n0 + s0}-${n}` : n;
  });
}
function gut() {
  if (M.word) return;
  const g = $('[data-k="gut"]'), ta = $('[data-k="src"]');
  g.hidden = !$('[data-k="gutter"]').checked; if (g.hidden) return;
  // one number per line break; each number is as tall as its wrapped line in the text box
  const cs = getComputedStyle(ta), m = document.createElement("div");
  for (const k of ["fontFamily", "fontSize", "fontWeight", "fontStyle", "lineHeight", "letterSpacing", "whiteSpace", "wordBreak", "overflowWrap", "tabSize", "paddingLeft", "paddingRight"]) m.style[k] = cs[k];
  Object.assign(m.style, { position: "absolute", visibility: "hidden", boxSizing: "border-box", left: "0", top: "0", width: `${ta.clientWidth}px` });
  const lines = M.text.split("\n").map((t) => { const d = document.createElement("div"); d.textContent = t || "\u200b"; m.appendChild(d); return d; });
  ta.parentElement.appendChild(m);
  const hs = lines.map((d) => d.getBoundingClientRect().height);
  m.remove();
  const labels = lineLabels(M.text.split("\n"));
  g.style.lineHeight = cs.lineHeight;
  g.style.paddingTop = cs.paddingTop;
  g.style.paddingBottom = "40px";
  g.replaceChildren(...hs.map((h, i) => { const d = document.createElement("div"); d.style.height = `${h}px`; d.textContent = labels[i]; return d; }));
  g.scrollTop = ta.scrollTop;
}
function cursor() {
  if (M.word) return;
  const ta = $('[data-k="src"]'), pre = M.text.slice(0, ta.selectionStart).split("\n");
  const s = T("{0} 行 {1} 列 / {2} 文字", pre.length, pre[pre.length - 1].length + 1, [...M.text.replace(/\n/g, "")].length), i = s.indexOf(" / "), n = document.createElement("span");
  n.className = "cc"; n.textContent = i < 0 ? "" : s.slice(i);
  $('[data-k="cursor"]').replaceChildren(i < 0 ? s : s.slice(0, i), n);
}
function reveal(pos, end) {
  if (M.word) { hlDraw(); return wd.select(pos, end, false); }
  const ta = $('[data-k="src"]'), hl = $('[data-k="hl"]');
  hl.textContent = M.text + "\n"; hl.scrollTop = ta.scrollTop;
  const node = hl.firstChild, hr = hl.getBoundingClientRect();
  if (node && hr.width) {
    const rg = document.createRange(), at = Math.max(0, Math.min(pos, node.length - 1));
    rg.setStart(node, at); rg.setEnd(node, Math.min(node.length, at + 1));
    const r = rg.getClientRects()[0];
    if (r) { ta.scrollTop = Math.max(0, r.top - hr.top + hl.scrollTop - hl.clientHeight / 2 + r.height / 2); ta.scrollLeft = 0; }
  }
  hlDraw(); ta.setSelectionRange(pos, end ?? pos); cursor();
}
function jump(pos, end) { if (M.word) { hlDraw(); return wd.select(pos, end, true); } reveal(pos, end); $('[data-k="src"]').focus({ preventScroll: true }); }
const navClosed = new Set();
function nav() {
  const box = $('[data-k="nav"]'); if (!box) return;
  const top = [], stack = [{ lv: 0, kids: top }], seen = {};
  let pos = 0;
  M.text.split("\n").forEach((ln) => {
    let m = /^(#{1,2})\s*(.*)$/.exec(ln), hid = false;
    if (!m) { const h = HID_RE.exec(ln.trim()); if (h) { m = [ln, "#", h[1].trim()]; hid = true; } }
    if (m) {
      const lv = m[1].length; while (stack.length > 1 && stack[stack.length - 1].lv >= lv) stack.pop();
      const k = `${lv}:${hid ? "h:" : ""}${m[2]}`; seen[k] = (seen[k] || 0) + 1;
      const n = { pos, lv, text: (hid ? T("(非表示)") + " " : "") + (m[2] || T("(題名なし)")), kids: [], key: `${k}:${seen[k]}` };
      stack[stack.length - 1].kids.push(n); stack.push(n);
    }
    pos += ln.length + 1;
  });
  const draw = (kids, lvl) => kids.map((x, i) => {
    const has = !!x.kids?.length, open = has && !navClosed.has(x.key);
    return `<div class="ti" role="treeitem" tabindex="-1" aria-level="${lvl}" aria-posinset="${i + 1}" aria-setsize="${kids.length}"${x.lv && has ? ` aria-expanded="${open}"` : ""} data-p="${x.pos}" data-key="${esc(x.key || "")}">`
      + `<div class="tr" style="--lv:${lvl - 1}"><span class="tg${has ? " has" : ""}"></span>${x.lv ? "" : `<i class="no">${x.n}</i>`}<span class="tt${x.lv ? ` h${x.lv}` : ""}">${esc(x.text)}</span></div>`
      + (has ? `<div role="group"${open ? "" : " hidden"}>${draw(x.kids, lvl + 1)}</div>` : "") + `</div>`;
  }).join("");
  const html = draw(top, 1);
  box.innerHTML = html ? `<div role="tree" aria-label="${esc(T("段落へ移動"))}">${html}</div>` : `<div class="note">${esc(T("見出し(# 章・## 節・非表示の章)を書くと、ここに並びます"))}</div>`;
  const tree = box.querySelector('[role="tree"]'); if (!tree) return;
  const items = () => [...tree.querySelectorAll('[role="treeitem"]')].filter((el) => !el.parentElement.closest('[role="group"][hidden]'));
  const focus = (el) => { if (!el) return; for (const t of tree.querySelectorAll('[role="treeitem"][tabindex="0"]')) t.tabIndex = -1; el.tabIndex = 0; el.focus({ preventScroll: false }); };
  const setOpen = (el, on) => { const g = el.querySelector(':scope>[role="group"]'); if (!g) return; g.hidden = !on; el.setAttribute("aria-expanded", String(on)); on ? navClosed.delete(el.dataset.key) : navClosed.add(el.dataset.key); };
  const go = (el) => { for (const t of tree.querySelectorAll('[aria-current]')) t.removeAttribute("aria-current"); el.setAttribute("aria-current", "true"); jump(+el.dataset.p); };
  const first = tree.querySelector('[role="treeitem"]'); if (first) first.tabIndex = 0;
  tree.onclick = (e) => {
    const el = e.target.closest('[role="treeitem"]'); if (!el) return;
    if (e.target.closest(".tg.has")) { setOpen(el, el.getAttribute("aria-expanded") !== "true"); focus(el); return; }
    focus(el); go(el);
  };
  tree.onkeydown = (e) => {
    const el = e.target.closest?.('[role="treeitem"]'); if (!el) return;
    const vis = items(), i = vis.indexOf(el), open = el.getAttribute("aria-expanded"), k = e.key;
    let used = true;
    if (k === "ArrowDown") focus(vis[i + 1]);
    else if (k === "ArrowUp") focus(vis[i - 1]);
    else if (k === "Home") focus(vis[0]);
    else if (k === "End") focus(vis[vis.length - 1]);
    else if (k === "ArrowRight") { if (open === "false") setOpen(el, true); else if (open === "true") focus(el.querySelector('[role="treeitem"]')); }
    else if (k === "ArrowLeft") { if (open === "true") setOpen(el, false); else focus(el.parentElement.closest('[role="treeitem"]')); }
    else if (k === "Enter" || k === " ") go(el);
    else used = false;
    if (used) { e.preventDefault(); e.stopPropagation(); }
  };
}
function findAll() { const q = $('[data-k="find"]').value; if (!q) return []; const r = []; let i = 0; while ((i = M.text.indexOf(q, i)) >= 0) { r.push(i); i += q.length || 1; } return r; }
let findPos = null;
function findGo(dir, typing) {
  const q = $('[data-k="find"]').value, all = findAll(); marks = all.map((s) => ({ s, e: s + q.length }));
  $('[data-k="fcount"]').textContent = T("{0} 件", all.length);
  if (!all.length) { hlDraw(); return; }
  const ta = $('[data-k="src"]'), [ss, se] = M.word ? wd.selection() : [ta.selectionStart, ta.selectionEnd], at = typing ? (findPos ?? ss) : (dir > 0 ? se : ss - 1);
  let n = dir > 0 ? all.find((x) => x >= at) : [...all].reverse().find((x) => x <= at);
  if (n == null) n = dir > 0 ? all[0] : all[all.length - 1];
  findPos = n; marks.forEach((m) => { m.cur = m.s === n; }); hlDraw();
  if (typing) reveal(n, n + q.length); else jump(n, n + q.length);
}

function u16(t, list) {
  if (!/[\uD800-\uDBFF]/.test(t)) return list;
  const map = [0]; let u = 0; for (const ch of t) { u += ch.length; map.push(u); }
  return list.map((x) => ({ ...x, start: map[x.start] ?? t.length, end: map[x.end] ?? t.length }));
}
async function proof() {
  const engines = $$("[data-pe]").filter((e) => e.checked).map((e) => e.dataset.pe);
  if (!engines.length) return msg(T("使う方法を選んでください"), "error");
  const mode = $('[data-k="pmode"]').value;
  if (!M.text.trim()) return msg(T("校正する本文がありません"), "error");
  if (engines.includes("llm")) {
    const cfg = llmConfig("proof"), c = (llmInfo()?.choices || []).find((x) => x.id === cfg.choice);
    if (c && !c.ready) return msg(`${T("「使う AI(モデル)」で選んだモデルが、まだ使えません")}: ${c.note || ""}`, "error");
  }
  $('[data-k="pstat"]').textContent = T("校正中…(AI は初回に読み込みで時間がかかります)");
  try {
    const skip = $('[data-k="pskip"]').checked, ign = skip ? SRV.ignored : [];
    let extra = $('[data-k="pextra"]').value;
    if (ign.length && engines.includes("llm")) {
      const olds = [...new Set(ign.map((k) => k.split("\u0001")[0]).filter((o) => o && o.trim()))].slice(-30);
      extra = (extra ? extra + "\n" : "") + T("次の箇所は、以前に不要と判断されたので、指摘しないでください: ") + olds.map((o) => `「${o}」`).join("");
    }
    const text0 = M.text;
    const j = await post("/cca_story/proofread", { text: text0, engines, extra, llm: llmConfig("proof") });
    if (M.text !== text0) { $('[data-k="pstat"]').textContent = T("校正している間に本文が変わったため、結果を使いませんでした。もう一度校正してください"); return; }
    issues = u16(text0, skip ? j.issues.filter((x) => !ign.includes(ignKey(x))) : j.issues); marks = [];
    proofUi();
    if (mode === "auto") {
      const fixes = issues.filter((x) => x.fixed), n = fixes.length; issues = [];
      if (M.word) wd.replace(fixes.map((x) => ({ start: x.start, end: x.end, text: x.fixed })));
      else {
        let t = M.text; snap();
        for (const x of [...fixes].reverse()) t = t.slice(0, x.start) + x.fixed + t.slice(x.end);
        setText(t, true);
      } $('[data-k="pstat"]').textContent = T("{0} 件を直しました(「元に戻す」で戻せます)", n);
    } else { $('[data-k="pstat"]').textContent = issues.length ? T("{0} 件見つかりました", issues.length) : T("おかしな所は見つかりませんでした"); hlDraw(); issueList(mode === "sug"); }
  } catch (e) { $('[data-k="pstat"]').textContent = ""; msg(e.message, "error"); }
}
// a run of only spaces would be invisible in the lists: show each space as a box
const visSp = (s) => (s && !s.trim() ? "□".repeat(s.length) : s);
const ignKey = (x) => `${x.original}\u0001${x.fixed || ""}`;
function ignRemember(x) { if (!x) return; const l = SRV.ignored.filter((k) => k !== ignKey(x)); l.push(ignKey(x)); SRV.ignored = l.slice(-300); saveSrv("ignored"); proofUi(); }
function proofUi() {
  const box = $('[data-k="aibox"]'); if (!box) return;
  const engines = $$("[data-pe]").filter((e) => e.checked).map((e) => e.dataset.pe), llmOn = engines.includes("llm");
  box.hidden = !llmOn;
  const est = jobEstimate("/cca_story/proofread", { engines });
  $('[data-k="ptime"]').textContent = !engines.length ? T("使う方法を選んでください")
    : est ? T("所要時間の目安: 約 {0}(前回までの同じ方法での所要時間から)", fmtDuration(est))
    : llmOn ? T("所要時間の目安: まだありません(AI は初回にモデルの読み込みで時間がかかります。終わると、次から表示します)")
    : T("所要時間の目安: まだありません(組み込みのルールは、たいてい数秒です。終わると、次から表示します)");
  const n = SRV.ignored.length;
  $('[data-k="pign"]').textContent = n ? T("無視する項目: {0} 件", n) : T("無視する項目: なし");
  $('[data-c="pignclear"]').disabled = !n;
  const list = $('[data-k="pignlist"]'), keys = SRV.ignored;
  list.hidden = !keys.length;
  list.innerHTML = keys.map((k, i) => { const [a, b] = k.split("\u0001"), t = b ? `${a} → ${b}` : visSp(a); return `<div class="igrow" title="${esc(t)}"><span class="igt">${esc(t)}</span><button data-igdel="${i}">${esc(T("削除"))}</button></div>`; }).join("");
  for (const b of list.querySelectorAll("[data-igdel]")) b.onclick = () => { SRV.ignored = SRV.ignored.filter((_, i) => i !== +b.dataset.igdel); saveSrv("ignored"); proofUi(); };
}
function issueList(sug) {
  issueSug = sug;
  const box = $('[data-k="issues"]');
  const nfix = issues.filter((x) => x.fixed).length;
  box.innerHTML = (sug && nfix ? `<div class="row" style="margin-top:6px"><button data-apall>${esc(T("直し案をすべて直す"))}</button></div>` : "") + issues.map((x, i) => `<div class="iss" data-n="${i}"><a style="cursor:pointer" data-go="${i}"><b>${esc(visSp(x.original))}</b>${sug && x.fixed ? " → <b class=\"ok\">" + esc(x.fixed) + "</b>" : ""}</a><div class="note">${esc(x.reason)}</div>${sug && x.fixed ? `<div class="row"><button data-ap="${i}">直す</button><button data-ig="${i}">無視</button></div>` : `<div class="row"><button data-ig="${i}">無視</button></div>`}</div>`).join("");
  const all = box.querySelector("[data-apall]");
  if (all) all.onclick = () => {
    snap(); let t = M.text;
    const fx = issues.filter((x) => x.fixed), shift = (pos) => fx.reduce((a, x) => a + (x.end <= pos ? x.fixed.length - (x.end - x.start) : 0), 0);
    for (const x of [...fx].sort((a, b) => b.start - a.start)) t = t.slice(0, x.start) + x.fixed + t.slice(x.end);
    const n = nfix, rest = issues.filter((x) => !x.fixed).map((x) => { const d = shift(x.start); return { ...x, start: x.start + d, end: x.end + d }; });
    if (M.word) { issues = []; wd.replace(fx.map((x) => ({ start: x.start, end: x.end, text: x.fixed }))); t = M.text; }
    issues = rest; M.text = t; $('[data-k="src"]').value = t; marks = []; hlDraw(); gut(); render(); issueList(sug);
    $('[data-k="pstat"]').textContent = T("{0} 件を直しました(「元に戻す」で戻せます)", n);
  };
  for (const a of box.querySelectorAll("[data-go]")) a.onclick = () => jump(issues[+a.dataset.go].start, issues[+a.dataset.go].end);
  for (const b of box.querySelectorAll("[data-ig]")) b.onclick = () => { ignRemember(issues[+b.dataset.ig]); issues.splice(+b.dataset.ig, 1); hlDraw(); issueList(sug); };
  for (const b of box.querySelectorAll("[data-ap]")) b.onclick = () => {
    const x = issues[+b.dataset.ap]; const d = x.fixed.length - (x.end - x.start); snap();
    let t = M.text.slice(0, x.start) + x.fixed + M.text.slice(x.end);
    const rest = issues.filter((y) => y !== x);
    rest.forEach((y) => { if (y.start >= x.end) { y.start += d; y.end += d; } });
    if (M.word) { issues = []; wd.replace([{ start: x.start, end: x.end, text: x.fixed }]); t = M.text; }
    issues = rest;
    M.text = t; $('[data-k="src"]').value = t; marksRefresh(); hlDraw(); gut(); render(); issueList(sug);
  };
}

async function toDataUrl(url) {
  const b = await (await fetch(url)).blob();
  return new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b); });
}
function imgPick() {
  const lp = $('[data-k="logoPick"]');
  if (lp) lp.innerHTML = `<option value="">${esc(T("(ライブラリから選ぶ)"))}</option>` + (ctx?.images() || []).map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join("");
  const el = $('[data-k="imgPick"]');
  const mp = $('[data-k="mdImgPick"]');
  if (mp) mp.innerHTML = `<option value="">${esc(T("(ライブラリから挿入)"))}</option>` + (ctx?.images() || []).map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join("");
  el.innerHTML = `<option value="">${esc(T("(ライブラリから挿入)"))}</option>` + (ctx?.images() || []).map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join("");
}
function placeImage(id) {
  const ta = $('[data-k="src"]'), p = ta.selectionEnd;
  const before = M.text.slice(0, p), ln = before.endsWith("\n") || !before ? "" : "\n";
  setText(before + ln + `![[img:${id}|90]]\n` + M.text.slice(p));
}
async function insertImage(src) {
  const id = String(Math.max(0, ...Object.keys(M.images).map(Number).filter(Number.isFinite)) + 1);
  M.images[id] = src; imgSig = ""; placeImage(id);
}
function wrapSel(a, b) { const ta = $('[data-k="src"]'), s = ta.selectionStart, e = ta.selectionEnd; setText(M.text.slice(0, s) + a + M.text.slice(s, e) + b + M.text.slice(e)); jump(s + a.length, e + a.length); }

function toggleKey(keys, ch) {
  let size = (/大|小|\d{2,3}%/.exec(keys) || [""])[0]; const dec = new Set([...keys].filter((c) => "太斜下消".includes(c)));
  if (ch === "大" || ch === "小") size = size === ch ? "" : ch; else if (dec.has(ch)) dec.delete(ch); else dec.add(ch);
  return size + [...("太斜下消")].filter((c) => dec.has(c)).join("");
}
function styleSel(ch) {
  const ta = $('[data-k="src"]'), s = ta.selectionStart, e = ta.selectionEnd, t = M.text;
  const ls = t.lastIndexOf("\n", s - 1) + 1; let le = t.indexOf("\n", e); if (le < 0) le = t.length;
  const re = /\[\[((?:大|小|太|斜|下|消|\d{2,3}%)+):([^\]\n]+)\]\]/g, line = t.slice(ls, le); let m;
  while ((m = re.exec(line))) {
    const ts = ls + m.index, te = ts + m[0].length, bs = ts + 3 + m[1].length, be = te - 2;
    if (s < ts || e > te) continue;
    let a = s <= bs ? bs : s, b = e >= be ? be : e; if (s === e) { a = bs; b = be; }
    const nk = toggleKey(m[1], ch), mk = (k, x) => (x ? (k ? `[[${k}:${x}]]` : x) : "");
    const head = mk(m[1], t.slice(bs, a)), mid = mk(nk, t.slice(a, b)), tail = mk(m[1], t.slice(b, be));
    setText(t.slice(0, ts) + head + mid + tail + t.slice(te));
    const from = ts + head.length + (nk ? 3 + nk.length : 0); jump(from, from + (b - a)); return;
  }
  wrapSel(`[[${ch}:`, "]]");
}
function insLine(s) { const ta = $('[data-k="src"]'), p = ta.selectionStart, ls = M.text.lastIndexOf("\n", p - 1) + 1; setText(M.text.slice(0, ls) + s + M.text.slice(ls)); }
function plain() { return M.text.replace(/\[\[(?:(?:大|小|太|斜|下|消|\d{2,3}%)+):([^\]\n]+)\]\]/g, "$1").replace(/\[\[(?:目次|toc)\]\]\n?/g, "").replace(/!\[\[img:[^\]]*\]\]\n?/g, "").replace(/\[\[(?:改ページ|pb)\]\]\n?/g, "\n").replace(/^\[\[(?:章\(非表示\)|hidden):[^\]\n]*\]\]\n?/gm, "").replace(/^\[\[(?:フリーページ|free):[^\]\n]*\]\]\n?/gm, "").replace(/^#{1,2}\s*/gm, ""); }
function download(name, data, type) { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3000); }
const okColor = (c, d) => (/^#[0-9a-f]{6}$/i.test(c || "") ? c : d);
const okBg = (c) => (c === "transparent" ? c : okColor(c, "#ffffff"));
const PLAIN_FONT = { font: "", fontKey: "", useSpecial: false, headFont: "", headFontKey: "", headUseSpecial: false, footFont: "", footFontKey: "", footUseSpecial: false };
const PLAIN_EDGE = { headSame: true, footSame: true };
const PDF_FMT = () => (M.fmt.pdfMode !== "text" && M.fmt.pdfStyle !== false ? { ...M.fmt } : M.fmt.pdfMode !== "text" ? { ...M.fmt, ...PLAIN_FONT, ...PLAIN_EDGE, pageBg: "#ffffff", pageFg: "#000000" } : { ...M.fmt, ...PLAIN_EDGE, pageBg: "#ffffff", pageFg: "#000000" });
const IMG_FMT = () => ({ ...M.fmt, bind: 0, pageBg: M.fmt.pageClear && M.fmt.imgFmt !== "jpg" ? "transparent" : M.fmt.pageBg });
const lum = (h) => { const n = parseInt(String(h).slice(1), 16) || 0; return [n >> 16 & 255, n >> 8 & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0); };
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const PG_PRESETS = { white: ["#ffffff", "#000000"], black: ["#000000", "#ffffff"], sepia: ["#f3e9d2", "#3b2f22"], dark: ["#1e2430", "#e6e9ef"] };
function pgCheck() {
  const el = $('[data-k="pgwarn"]'); if (!el) return;
  const bg = okColor(M.fmt.pageBg, "#ffffff"), fg = okColor(M.fmt.pageFg, "#000000"), r = contrast(bg, fg);
  el.hidden = r >= 4.5; el.textContent = r >= 4.5 ? "" : T("背景と文字の色が近く、読みにくくなります(見分けやすさ {0}。4.5 以上が目安です)。", r.toFixed(1));
  const sel = $('[data-k="pgpreset"]'); if (sel) sel.value = Object.entries(PG_PRESETS).find(([, v]) => v[0] === bg.toLowerCase() && v[1] === fg.toLowerCase())?.[0] || "";
  const ck = $('[data-f="pageClear"]'); if (ck) ck.disabled = M.fmt.imgFmt === "jpg";
  const ps = $('[data-f="pdfStyle"]'); if (ps) ps.disabled = M.fmt.pdfMode === "text";
}
const outCss = (f) => `${pbgCss(".pg .pgbg")}html,body{margin:0;background:${okBg(f.pageBg)};-webkit-print-color-adjust:exact;print-color-adjust:exact}.pg{background:${okBg(f.pageBg)};color:${okColor(f.pageFg, "#000000")};position:relative;overflow:hidden;page-break-after:always;break-after:page}
.pg .body{position:absolute;display:flex;gap:2em}.pg.v .body{flex-direction:column}.blk{display:block;flex:none}.pg.v .blk{writing-mode:vertical-rl}
.ln{white-space:pre;display:block;flex:none}.pg.v .ln{text-orientation:upright}.pg.v .vd{text-orientation:sideways}.hw{display:inline-block;width:1em;text-align:center}ruby{ruby-position:over}ruby rt{font-size:.5em}
:is(b,strong,span:not(.ln)[style*="font-weight: bold"],span:not(.ln)[style*="font-weight:bold"]){-webkit-text-stroke:${bwv(f.bold)} currentColor}[style*="text-align: justify"],[style*="text-align:justify"]{text-justify:inter-character}em.sesame{font-style:normal;text-emphasis:filled sesame}.ph{position:absolute;font-size:8pt;color:inherit}.imgp{position:absolute;display:flex;align-items:center;justify-content:center}.imgp img{max-width:100%;max-height:100%}
.toc{display:flex;align-items:baseline;gap:.4em}.toc i{flex:1;border-bottom:1px dotted #888}.toc>.tt{min-width:0;overflow:hidden;text-overflow:ellipsis}.pg.v .toc i{border-bottom:0;border-left:1px dotted #888}
.pg.genko .ln{background-image:repeating-linear-gradient(to right,#c66 0 1px,transparent 1px 1em);outline:1px solid #c66}.pg.genko.v .ln{background-image:repeating-linear-gradient(to bottom,#c66 0 1px,transparent 1px 1em)}`;
const XML_BAD = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g;
const wellFormed = (s) => s.replace(XML_BAD, "").replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g, (m) => (m.length === 2 ? m : "�"));
const pageSvgUrl = (pg, css, wpx, hpx) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${wpx}" height="${hpx}" viewBox="0 0 ${wpx} ${hpx}"><style><![CDATA[${css}]]></style><foreignObject x="0" y="0" width="${wpx}" height="${hpx}">${wellFormed(new XMLSerializer().serializeToString(pg))}</foreignObject></svg>`;
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
};
async function embedFonts(fmt, pagesEl) {
  const keys = [...new Set([fmt.useSpecial && fmt.fontKey, fmt.headUseSpecial && fmt.headFontKey, fmt.footUseSpecial && fmt.footFontKey].filter(Boolean))].filter((k) => !/\.ttc(#\d+)?$/i.test(k));
  if (!keys.length) return "";
  const text = [...new Set(pagesEl.textContent + "0123456789")].join("");
  let css = "";
  for (const k of keys) {
    const name = String(fontApi.css(k).fontFamily || "").split(",")[0].trim().replace(/^"|"$/g, "");
    if (!/^cca-vf-\d+$/.test(name)) continue;
    const r = await api.fetchApi("/cca_story/font_subset", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: k, text }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.b64) throw new Error(j.error || `HTTP ${r.status}`);
    css += `@font-face{font-family:"${name}";src:url(data:font/ttf;base64,${j.b64})}\n`;
  }
  return css;
}
async function loadSvgImage(url, tries = 2) {
  let img;
  for (let i = 0; i < tries; i++) {
    img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error(T("ページを絵にできませんでした"))); img.src = url; });
    if (img.decode) { try { await img.decode(); } catch { } }
    await sleep(i ? 0 : 60);
  }
  return img;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stat =(t) => { const el = $('[data-k="outstat"]'); if (el) el.textContent = t || ""; };
async function dataUrlOf(src) {
  if (/^data:/.test(src)) return src;
  const b = await (await fetch(src)).blob();
  return await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(b); });
}
async function waitFonts(f = M.fmt) {
  for (const k of [f.useSpecial ? f.fontKey : "", f.headUseSpecial ? f.headFontKey : "", f.footUseSpecial ? f.footFontKey : ""])
    if (k && !/\.ttc(#\d+)?$/i.test(k)) for (let i = 0; i < 100 && !/cca-vf-/.test(fontApi.css(k).fontFamily); i++) await sleep(100);
  await document.fonts.ready;
}
async function savePdfRaster(name, lay, dpi) {
  const { canvasFlate, pdfFromPages } = await import("./cca_pdf.js");
  const fmt = PDF_FMT();
  await waitFonts(fmt);
  const tmp = document.createElement("div");
  tmp.innerHTML = pagesHtml(fmt, M, lay, true);
  const fcss = await embedFonts(fmt, tmp);
  for (const im of tmp.querySelectorAll("img")) { try { im.setAttribute("src", await dataUrlOf(im.getAttribute("src"))); } catch { } }
  const bl = M.fmt.bleed ? 6 : 0, wmm = lay.g.pw + bl, hmm = lay.g.ph + bl;
  const wpx = wmm * 96 / 25.4, hpx = hmm * 96 / 25.4, k = dpi / 96, pages = [];
  let n = 0;
  const wp = Math.round(wpx * k), hp = Math.round(hpx * k);
  for (const grp of lay.groups || [...tmp.children].map((_, i) => [i])) {
    const cv = document.createElement("canvas");
    cv.width = wp * grp.length; cv.height = hp;
    const g = cv.getContext("2d");
    g.fillStyle = okColor(fmt.pageBg, "#ffffff"); g.fillRect(0, 0, cv.width, cv.height);
    for (let j = 0; j < grp.length; j++) {
      stat(T("ページを絵にしています({0}/{1})", ++n, tmp.children.length));
      const img = await loadSvgImage(pageSvgUrl(tmp.children[grp[j]], outCss(fmt) + fcss, wpx, hpx));
      g.drawImage(img, (fmt.vertical ? grp.length - 1 - j : j) * wp, 0, wp, hp);
    }
    pages.push({ ...(await canvasFlate(cv)), wmm: wmm * grp.length, hmm });
    cv.width = cv.height = 0;
  }
  stat(T("PDF をまとめています…"));
  download(name + ".pdf", await pdfFromPages(pages, { title: M.title, author: M.author }), "application/pdf");
  stat(T("PDF を保存しました({0} ページ)", pages.length));
}
// "text as text" PDF: the background layer becomes one page-size picture (opacity, tiling, mirror and gray drawn in)
async function pbgBake(root) {
  const divs = [...root.querySelectorAll(".pgbg")];
  if (!divs.length) return;
  const pb = M.pbg, img = new Image();
  await new Promise((ok, ng) => { img.onload = ok; img.onerror = () => ng(new Error(T("画像を読み込めませんでした"))); img.src = pb.img; });
  const made = new Map();
  for (const d of divs) {
    const r = d.getBoundingClientRect(), mir = !!d.style.transform, key = `${Math.round(r.width)}x${Math.round(r.height)}|${mir}`;
    if (!made.has(key)) made.set(key, pbgPaint(img, pb, r.width, r.height, mir));
    const im = document.createElement("img");
    im.src = made.get(key);
    im.style.cssText = `position:absolute;left:${d.style.left};top:${d.style.top};width:${d.style.width};height:${d.style.height};object-fit:fill`;
    d.replaceWith(im);
  }
  await Promise.all([...root.querySelectorAll("img")].map((i) => i.decode().catch(() => { })));
}
function pbgPaint(img, pb, cw, ch, mir) {
  const k = 300 / 96, W = Math.max(1, Math.round(cw * k)), H = Math.max(1, Math.round(ch * k));
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const g = cv.getContext("2d", { willReadFrequently: !!pb.gray });
  g.globalAlpha = Math.min(100, Math.max(0, Number.isFinite(+pb.opacity) ? +pb.opacity : 100)) / 100;
  if (mir) { g.translate(W, 0); g.scale(-1, 1); }
  const iw = img.naturalWidth || 1, ih = img.naturalHeight || 1, sc = Math.max(1, +pb.scale || 100) / 100, wide = iw / ih > W / H;
  const px = (Number.isFinite(+pb.x) ? +pb.x : 50) / 100, py = (Number.isFinite(+pb.y) ? +pb.y : 50) / 100;
  if (pb.fit !== "cover" && pb.fit !== "contain" && pb.fit !== "tile") g.drawImage(img, 0, 0, W, H);
  else {
    let dw, dh;
    if (pb.fit === "tile" || (pb.fit === "cover" ? !wide : wide)) { dw = W * sc; dh = dw * ih / iw; } else { dh = H * sc; dw = dh * iw / ih; }
    const ox = (W - dw) * px, oy = (H - dh) * py;
    if (pb.fit === "tile") {
      for (let yy = oy - Math.ceil(oy / dh) * dh; yy < H; yy += dh) for (let xx = ox - Math.ceil(ox / dw) * dw; xx < W; xx += dw) g.drawImage(img, xx, yy, dw, dh);
    } else g.drawImage(img, ox, oy, dw, dh);
  }
  if (pb.gray) {
    const d = g.getImageData(0, 0, W, H), a = d.data;
    for (let i = 0; i < a.length; i += 4) a[i] = a[i + 1] = a[i + 2] = 0.299 * a[i] + 0.587 * a[i + 1] + 0.114 * a[i + 2];
    g.putImageData(d, 0, 0);
  }
  return cv.toDataURL("image/png");
}

async function savePdfText(name, lay) {
  const { collectPages, spreadPages } = await import("./cca_mspdf.js");
  await waitFonts();
  const work = document.createElement("div");
  work.className = "pdfwork msp"; work.setAttribute("data-no-theme", "");
  work.innerHTML = pagesHtml(PDF_FMT(), M, lay, true);
  ui.appendChild(work);
  try {
    await document.fonts.ready;
    stat(T("文字の位置を測っています…"));
    await pbgBake(work);
    const urls = new Map(), once = (src) => { if (!urls.has(src)) urls.set(src, dataUrlOf(src)); return urls.get(src); };
    let pages = await collectPages(work, { dataUrlOf: once });
    if (lay.groups) pages = spreadPages(pages, lay.groups, M.fmt.vertical);
    stat(T("PDF を作っています…"));
    const stack = fontStack(M.fmt).split(",").map((x) => x.trim().replace(/^"|"$/g, "")).filter((x) => x && !/^(serif|sans-serif|cca-vf-\d+)$/.test(x));
    const fontmap = {};
    for (const pg of pages) for (const it of pg.items) {
      if (it.k !== "t" || !it.ff || fontmap[it.ff]) continue;
      const names = it.ff.split(",").map((x) => x.trim().replace(/^["']|["']$/g, "")).filter(Boolean), m = { keys: [], families: [] };
      for (const n of names) { if (/^cca-vf-\d+$/.test(n)) { const kk = fontApi.faceKey(n); if (kk) m.keys.push(kk); } else if (!/^(serif|sans-serif)$/.test(n)) m.families.push(n); }
      fontmap[it.ff] = m;
    }
    const images = {}, refOf = new Map();
    for (const pg of pages) for (const it of pg.items) {
      if (it.k !== "i" || !it.src || it.src.length < 8192) continue;
      if (!refOf.has(it.src)) { refOf.set(it.src, String(refOf.size + 1)); images[refOf.get(it.src)] = it.src; }
      it.src = "ref:" + refOf.get(it.src);
    }
    const r = await api.fetchApi("/cca_story/pdf_text", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ images, pages, title: M.title, author: M.author, families: stack, font_key: (M.fmt.useSpecial && M.fmt.fontKey) || "", fontmap }) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `HTTP ${r.status}`);
    download(name + ".pdf", await r.blob(), "application/pdf");
    stat(T("PDF を保存しました({0} ページ・文字のまま)", pages.length));
  } finally { work.remove(); }
}
function zipStore(files) {
  const tbl = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; tbl[n] = c >>> 0; }
  const crc = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = tbl[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const enc = new TextEncoder(), parts = [], cen = [];
  let off = 0;
  for (const f of files) {
    const nm = enc.encode(f.name), cs = crc(f.data), h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint32(14, cs, true);
    h.setUint32(18, f.data.length, true); h.setUint32(22, f.data.length, true); h.setUint16(26, nm.length, true);
    parts.push(new Uint8Array(h.buffer), nm, f.data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint32(16, cs, true);
    c.setUint32(20, f.data.length, true); c.setUint32(24, f.data.length, true); c.setUint16(28, nm.length, true); c.setUint32(42, off, true);
    cen.push(new Uint8Array(c.buffer), nm);
    off += 30 + nm.length + f.data.length;
  }
  const cl = cen.reduce((a, b) => a + b.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cl, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...cen, new Uint8Array(e.buffer)], { type: "application/zip" });
}
async function saveImages(name, lay) {
  const fmt = ["png", "jpg", "webp"].includes(M.fmt.imgFmt) ? M.fmt.imgFmt : "png", dpi = +M.fmt.imgDpi || 300;
  const mime = fmt === "jpg" ? "image/jpeg" : fmt === "webp" ? "image/webp" : "image/png";
  await waitFonts();
  const tmp = document.createElement("div");
  tmp.innerHTML = pagesHtml(IMG_FMT(), M, lay, true);
  const fcss = await embedFonts(IMG_FMT(), tmp);
  for (const im of tmp.querySelectorAll("img")) { try { im.setAttribute("src", await dataUrlOf(im.getAttribute("src"))); } catch { } }
  const bl = M.fmt.bleed ? 6 : 0, wpx = (lay.g.pw + bl) * 96 / 25.4, hpx = (lay.g.ph + bl) * 96 / 25.4, k = dpi / 96, files = [];
  let n = 0;
  for (const pg of tmp.children) {
    stat(T("ページを画像にしています({0}/{1})", ++n, tmp.children.length));
    const url = pageSvgUrl(pg, outCss(IMG_FMT()) + fcss, wpx, hpx);
    const img = await loadSvgImage(url);
    const cv = document.createElement("canvas");
    cv.width = Math.round(wpx * k); cv.height = Math.round(hpx * k);
    const g = cv.getContext("2d");
    if (IMG_FMT().pageBg !== "transparent") { g.fillStyle = okColor(M.fmt.pageBg, "#ffffff"); g.fillRect(0, 0, cv.width, cv.height); }
    g.drawImage(img, 0, 0, cv.width, cv.height);
    const blob = await new Promise((res) => cv.toBlob(res, mime, 0.92));
    cv.width = cv.height = 0;
    if (!blob) throw new Error(T("この形式で保存できませんでした"));
    files.push({ name: `${name}_${String(n).padStart(3, "0")}.${fmt}`, data: new Uint8Array(await blob.arrayBuffer()) });
  }
  if (files.length === 1) download(files[0].name, files[0].data, mime);
  else download(`${name}_${fmt}.zip`, zipStore(files), "application/zip");
  stat(T("画像を保存しました({0} ページ)", files.length));
}
function spreadGroups(lay) {
  const k = lay.pages.map((p) => p.kind), out = [];
  let i = 0;
  if (k[0] === "cover" && k[1] === "title") { out.push([0, 1]); i = 2; }
  else if (k[0] === "cover" || k[0] === "title") { out.push([0]); i = 1; }
  while (i < k.length) {
    if (k[i] !== "back" && i + 1 < k.length && k[i + 1] !== "back") { out.push([i, i + 1]); i += 2; } else { out.push([i]); i++; }
  }
  return out;
}
async function savePdf(name, lay) {
  const mode = M.fmt.pdfMode || "text";
  await prepImages();
  lay = layout(M.fmt, M);
  if (M.fmt.pdfSpread) {
    lay.groups = spreadGroups(lay);
    lay.odd = new Set(lay.groups.map((gr) => (gr.length > 1 && !M.fmt.vertical ? gr[1] : gr[0])));
  }
  if (mode === "text") return savePdfText(name, lay);
  return savePdfRaster(name, lay, mode === "600" ? 600 : 300);
}
async function exportAs(kind) {
  const name = (M.title || "book").replace(/[\\/:*?"<>|]/g, "_");
  if (kind === "txt") return download(name + ".txt", plain(), "text/plain");
  if (kind === "md") return M.md ? mdExport(name) : download(name + ".md", M.text, "text/markdown");
  await prepImages();
  const F0 = { ...M.fmt, bind: 0 }, lay = layout(F0, M);
  const html = `<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>${esc(M.title)}</title><style>@page{size:${lay.g.pw + (M.fmt.bleed ? 6 : 0)}mm ${lay.g.ph + (M.fmt.bleed ? 6 : 0)}mm;margin:0}
${outCss(M.fmt)}</style></head><body>${pagesHtml(F0, M, lay, true)}</body></html>`;
  if (kind === "html") return download(name + ".html", html, "text/html");
  if (kind === "pdf") {
    try { return await savePdf(name, lay); }
    catch (e) { stat(""); console.warn(e); return msg(`${T("PDF を保存できませんでした")}: ${e.message}`, "error"); }
  }
  if (kind === "img") return saveImages(name, lay);
  if (kind === "epub") return saveEpub(name, M.text, M.images, M.fmt.vertical);
}
async function saveEpub(name, text, srcs, vertical) {
    const paras = text.split("\n").filter((l) => !/^\[\[/.test(l)).map((l) => { let m; if ((m = /^(#{1,2})\s*(.*)$/.exec(l))) return { type: "h" + m[1].length, text: m[2] }; if ((m = /^!\[\[img:([^|\]]+)/.exec(l))) return { type: "img", text: `img${m[1]}.jpg` }; return l.trim() ? { type: "p", text: l } : { type: "br", text: "" }; });
    const images = {}; for (const [k, v] of Object.entries(srcs)) images[`img${k}.jpg`] = v;
    const r = await api.fetchApi("/cca_story/epub", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: M.title, author: M.author, paras, vertical, images }) });
    if (!r.ok) return msg((await r.json().catch(() => ({}))).error || "EPUB", "error");
    return download(name + ".epub", await r.blob(), "application/epub+zip");
}

function bind() {
  const on = (sel, fn) => { for (const el of $$(sel)) el.onclick = () => fn(el); };
  on('[data-c="close"]', close);
  on('[data-c="usage"]', () => ctx?.openUsage?.("文章編集"));
  
  $('[data-k="src"]').oninput = () => { snapTyping(); const before = M.text; M.text = $('[data-k="src"]').value; shiftIssues(before, M.text); marks = []; hlDraw(); gut(); later(); cursor(); };
  // Markdown: 画像をドラッグ&ドロップ・貼り付けで入れる(落とした所に入れる)
  { const ta = $('[data-k="src"]'), hasImg = (dt) => [...(dt?.items || [])].some((it) => it.kind === "file" && /^image\//.test(it.type));
    ta.addEventListener("dragover", (e) => { if (M.md && hasImg(e.dataTransfer)) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } });
    ta.addEventListener("drop", (e) => {
      if (!M.md || !hasImg(e.dataTransfer)) return;
      e.preventDefault();
      const cp = document.caretPositionFromPoint?.(e.clientX, e.clientY);
      if (cp && cp.offsetNode === ta) { ta.focus(); ta.setSelectionRange(cp.offset, cp.offset); }
      mdAddImages(e.dataTransfer.files).catch((er) => msg(er.message, "error"));
    });
    ta.addEventListener("paste", (e) => { if (!M.md || !hasImg(e.clipboardData)) return; e.preventDefault(); mdAddImages(e.clipboardData.files).catch((er) => msg(er.message, "error")); }); }
  $('[data-k="src"]').onfocus = snap;
  $('[data-k="src"]').onscroll = () => { $('[data-k="hl"]').scrollTop = $('[data-k="src"]').scrollTop; $('[data-k="hl"]').scrollLeft = $('[data-k="src"]').scrollLeft; $('[data-k="gut"]').scrollTop = $('[data-k="src"]').scrollTop; };
  for (const e of ["keyup", "click"]) $('[data-k="src"]').addEventListener(e, cursor);
  $('[data-k="gutter"]').onchange = gut;
  let hlW = 0; new ResizeObserver(() => { const w = $('[data-k="hl"]').clientWidth; if (w !== hlW) { hlW = w; hlDraw(); gut(); } }).observe($('[data-k="hl"]'));
  const pv = $('[data-k="pv"]');
  const pvSync = (p) => {
    snapTyping();
    renderLines[p] = [...$$(`.pv .ln[data-p="${p}"]`)].map((el) => el.textContent.replace(/\u200b/g, "")).join("");
    M.text = renderLines.join("\n"); pvDirty = true; issues = []; marks = [];
    $('[data-k="src"]').value = M.text; hlDraw(); gut();
    $('[data-k="count"]').textContent = T("{0} 字", [...M.text.replace(/\n/g, "")].length);
  };
  pv.addEventListener("focusin", (e) => { if (e.target.closest?.(".ln[data-p]")) { clearTimeout(pvTimer); snap(); } });
  pv.addEventListener("input", (e) => { const ln = e.target.closest?.(".ln[data-p]"); if (ln) pvSync(ln.dataset.p); });
  pv.addEventListener("focusout", () => { clearTimeout(pvTimer); if (pvDirty) pvTimer = setTimeout(() => { if (!pv.contains(document.activeElement)) render(); }, 800); });
  const pve = () => { prefSet("pve", editing()); render(); };
  $('[data-k="pvedit"]').checked = !!SRV.prefs.pve;
  $('[data-k="pvedit"]').onchange = pve;
  on('[data-c="relayout"]', () => render());
  $('[data-k="emode"]').onchange = (e) => { switchMode(e.target.value).catch((er) => msg(er.message, "error")); };
  on('[data-c="pundo"]', doUndo);
  on('[data-c="predo"]', doRedo);
  fontApi.onChange((i) => { if (ui) { if (i?.face) fvPreview(); else fToUi(); later(); } });
  on('[data-c="fontgoogle"]', () => fontApi.google());
  on('[data-c="fontre"]', () => fontApi.load(true).then(() => { fToUi(); later(); }));
  for (const el of $$("[data-cv]")) el.oninput = el.onchange = () => {
    const k = el.dataset.cv, prev = M.cover[k]; M.cover[k] = el.type === "checkbox" ? el.checked : el.type === "number" ? +el.value : el.value;
    if (k === "pos" && el.value === "custom" && PRESET_PCT[prev] != null) { M.cover.posY = PRESET_PCT[prev]; cvUi(); }
    posVis(); later();
  };
  $('[data-k="cvPick"]').onchange = (e) => {
    const v = e.target.value; if (!v) return;
    if (v === "__file") { $('[data-k="cvFile"]').click(); e.target.value = ""; return; }
    toDataUrl(ctx.imageUrl(v)).then((u) => { M.cover.img = u; M.cover.on = true; cvUi(); render(); }).catch((er) => msg(er.message, "error"));
  };
  for (const el of $$("[data-pb]")) el.oninput = el.onchange = () => {
    const k = el.dataset.pb; M.pbg[k] = el.type === "checkbox" ? el.checked : el.type === "number" ? +el.value : el.value; later();
  };
  $('[data-k="pbPick"]').onchange = (e) => {
    const v = e.target.value; if (!v) return;
    if (v === "__file") { $('[data-k="pbFile"]').click(); e.target.value = ""; return; }
    toDataUrl(ctx.imageUrl(v)).then(pbgLoad).catch((er) => msg(er.message, "error"));
  };
  $('[data-k="pbFile"]').onchange = (e) => { const f = e.target.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => pbgLoad(r.result).catch((er) => msg(er.message, "error")); r.readAsDataURL(f); e.target.value = ""; };
  on('[data-c="pb-clear"]', () => { M.pbg = { ...M.pbg, img: "", w: 0, h: 0 }; pbUi(); render(); });
  $('[data-k="cvFile"]').onchange = (e) => { const f = e.target.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => { M.cover.img = r.result; M.cover.on = true; cvUi(); render(); }; r.readAsDataURL(f); e.target.value = ""; };
  on('[data-c="cv-clear"]', () => { M.cover.img = ""; cvUi(); render(); });
  on('[data-c="bc-clear"]', () => { M.cover.backImg = ""; cvUi(); render(); });
  $('[data-k="bcPick"]').onchange = (e) => {
    const v = e.target.value; if (!v) return;
    if (v === "__file") { $('[data-k="bcFile"]').click(); e.target.value = ""; return; }
    toDataUrl(ctx.imageUrl(v)).then((u) => { M.cover.backImg = u; M.cover.back = true; if (M.cover.backMode === "text") M.cover.backMode = "image"; cvUi(); render(); }).catch((er) => msg(er.message, "error"));
  };
  $('[data-k="bcFile"]').onchange = (e) => { const f = e.target.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => { M.cover.backImg = r.result; M.cover.back = true; if (M.cover.backMode === "text") M.cover.backMode = "image"; cvUi(); render(); }; r.readAsDataURL(f); e.target.value = ""; };
  on('[data-c="savepdf"]', () => exportAs("pdf").catch((er) => msg(er.message, "error")));
  on('[data-c="saveimg"]', () => exportAs("img").catch((er) => { stat(""); msg(er.message, "error"); }));
  on("[data-x]", (b) => exportAs(b.dataset.x).catch((er) => msg(er.message, "error")));
  on('[data-c="free-new"]', () => newFree());
  on('[data-c="free-img"]', () => newFreeImg().catch((e) => msg(e.message, "error")));
  on('[data-c="ms-latest"]', () => latestFromFile().catch((e) => msg(e.message, "error")));
  on('[data-t]', (b) => { if (b.dataset.t === "ill") { imgPanel(true); freePanel(true); } for (const x of $$('[data-t]')) x.classList.toggle('on', x === b); for (const el of $$('[data-tab]')) el.hidden = el.dataset.tab !== b.dataset.t; });
  $('[data-k="wrapoff"]').onchange = (e) => { for (const el of [$('[data-k="src"]'), $('[data-k="hl"]')]) el.style.whiteSpace = e.target.checked ? "pre" : "pre-wrap"; gut(); };
  for (const k of ["title", "author"]) $(`[data-k="${k}"]`).oninput = (e) => { M[k] = e.target.value; if (k === "author") prefSet("author", e.target.value); if (k === "title" && M.colo?.title === undefined) { const ct = $('[data-co="title"]'); if (ct) ct.value = M.title; } later(); };
  for (const el of $$("[data-f]")) el.oninput = el.onchange = () => { const k = el.dataset.f, prev = M.fmt[k]; M.fmt[k] = el.type === "checkbox" ? el.checked : el.type === "number" || k === "cols" ? +el.value : el.value; if (EDGE_CUSTOM[k] && el.value === "custom" && PRESET_PCT[prev] != null) M.fmt[EDGE_CUSTOM[k]] = PRESET_PCT[prev]; if (k === "headColor" || k === "footColor") { const g = k.slice(0, 4); M.fmt[g + "Same"] = false; $(`[data-f="${g}Same"]`).checked = false; }
    if (["auto", "useSpecial", "cols", "head", "headV", "headH", "headSame", "headUseSpecial", "foot", "footV", "footH", "footSame", "footUseSpecial"].includes(k)) fToUi(); if (k === "pageBg" || k === "pageFg" || k === "pageClear" || k === "imgFmt" || k === "pdfMode") pgCheck(); fmtRemember(); later(); };
  const pre = $('[data-k="pgpreset"]'); if (pre) pre.onchange = () => { const v = PG_PRESETS[pre.value]; if (!v) return; [M.fmt.pageBg, M.fmt.pageFg] = v; fToUi(); fmtRemember(); later(); };
  on("[data-v]", (b) => { M.fmt.vertical = b.dataset.v === "1"; fToUi(); fmtRemember(); render(); });
  on('[data-c="zoom+"]', () => { zoom = Math.min(2, zoom + 0.1); render(); });
  on('[data-c="zoom-"]', () => { zoom = Math.max(0.2, zoom - 0.1); render(); });
  on('[data-c="undo"]', doUndo);
  on('[data-c="redo"]', doRedo);
  on("[data-i]", (b) => {
    const k = b.dataset.i;
    if (MD_INS[k]) { const [how, a, z] = MD_INS[k]; if (how === "wrap") wrapSel(a, z); else insLine(T(a)); return; }
    if (k === "ruby") wrapSel("｜", "《るび》"); else if (k === "sesame") wrapSel("《《", "》》");
    else if (k === "big") styleSel("大"); else if (k === "small") styleSel("小");
    else if (k === "bold") styleSel("太"); else if (k === "italic") styleSel("斜"); else if (k === "under") styleSel("下"); else if (k === "strike") styleSel("消");
    else if (k === "h1") insLine("# "); else if (k === "h2") insLine("## "); else if (k === "hid") insLine("[[hidden:名前]]\n");
    else if (k === "pb") insLine("[[改ページ]]\n");
    else if (k === "toc") insToc();
    else if (k === "img") { const v = $('[data-k="imgPick"]').value; if (!v) return msg(T("画像を選んでください"), "error"); if (v === "__file") $('[data-k="imgFile"]').click(); else toDataUrl(ctx.imageUrl(v)).then(insertImage).catch((e) => msg(e.message, "error")); }
  });
  for (const b of $$("[data-up]")) b.onclick = () => $(`[data-k="${b.dataset.up}"]`).click();
  // Markdown の画像: アップロード・ライブラリから選ぶと、文章に入れて ![名前](フォルダ/ファイル名) をカーソルの所に入れる
  $('[data-k="mdImgFile"]').onchange = (e) => { const fs = [...(e.target.files || [])]; e.target.value = ""; mdAddImages(fs).catch((er) => msg(er.message, "error")); };
  $('[data-k="mdImgPick"]').onchange = async (e) => {
    const v = e.target.value; e.target.value = "";
    if (!v) return;
    try {
      const b = await (await fetch(ctx.imageUrl(v))).blob();
      const name = String(v).replace(/\s*\[(input|output|temp)\]$/, "").split("/").pop() || "image.png";
      await mdAddImages([new File([b], name, { type: b.type || "image/png" })]);
    } catch (er) { msg(er.message, "error"); }
  };
  $('[data-k="imgFile"]').onchange = (e) => { const f = e.target.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => insertImage(r.result); r.readAsDataURL(f); };
  $('[data-k="find"]').oninput = () => findGo(1, true);
  $('[data-k="find"]').onfocus = () => { if (!$('[data-k="find"]').value) findPos = $('[data-k="src"]').selectionStart; };
  on('[data-c="f-next"]', () => findGo(1)); on('[data-c="f-prev"]', () => findGo(-1));
  on('[data-c="f-one"]', () => { const ta = $('[data-k="src"]'), q = $('[data-k="find"]').value; if (M.word) { const [s, e] = wd.selection(), r = $('[data-k="repl"]').value; if (q && M.text.slice(s, e) === q) { wd.replace([{ start: s, end: e, text: r }]); wd.select(s + r.length, s + r.length, true); findPos = s + r.length; } findGo(1); return; } if (q && M.text.slice(ta.selectionStart, ta.selectionEnd) === q) { const s = ta.selectionStart, r = $('[data-k="repl"]').value; setText(M.text.slice(0, s) + r + M.text.slice(ta.selectionEnd)); ta.setSelectionRange(s + r.length, s + r.length); findPos = s + r.length; } findGo(1); });
  on('[data-c="f-all"]', () => { const q = $('[data-k="find"]').value; if (q && M.word) { const r = $('[data-k="repl"]').value; wd.replace(findAll().map((s) => ({ start: s, end: s + q.length, text: r }))); marks = []; hlDraw(); } else if (q) { setText(M.text.split(q).join($('[data-k="repl"]').value)); marks = []; hlDraw(); } });
  on('[data-c="proof"]', proof);
  on('[data-c="pignclear"]', async () => {
    if (!SRV.ignored.length) return;
    if (!(await askYesNo(T("無視する項目 {0} 件を、すべて消します。消した項目は、次の校正からまた出るようになります。よろしいですか?", SRV.ignored.length), { T, ok: "すべて消す" }))) return;
    SRV.ignored = []; saveSrv("ignored"); proofUi(); msg(T("無視する項目を消しました"), "info");
  });
  ui.addEventListener("change", (e) => { if (e.target?.dataset?.pe !== undefined) proofUi(); });
  document.addEventListener("cca-llm-changed", () => { if (ui?.isConnected) setTimeout(aiUi, 0); });
  proofUi();
  on('[data-c="pstop"]', () => post("/cca_story/cancel", {}).catch(() => {}));
  on('[data-c="pclear"]', () => { issues = []; marks = []; hlDraw(); $('[data-k="issues"]').innerHTML = ""; $('[data-k="pstat"]').textContent = ""; });
  llmBind(ui, () => ctx);
  on('[data-c="new"]', async () => { if (M.text && !(await askYesNo(T("今の内容を閉じて、新しく始めます。よろしいですか?"), { T }))) return; await histSave(true); M = blank(); pid = ""; undo = []; redo = []; mToUi(); histNew(); });
  on('[data-c="hsave"]', (b) => histSave(false, b));
  on('[data-c="hist"]', histList);
  on('[data-c="file"]', () => $('[data-k="fileIn"]').click());
  $('[data-k="fileIn"]').onchange = async (e) => {
    let f = e.target.files[0]; if (!f) return;
    if (M.word) { try { await wordImport(f); } catch (er) { msg(er.message, "error"); } e.target.value = ""; return; }
    try { if (/\.doc$/i.test(f.name)) f = new File([await office(f, "in.doc", "docx")], f.name + "x"); const fd = new FormData(); fd.append("file", f); const r = await api.fetchApi("/cca_story/import", { method: "POST", body: fd }); const j = await r.json(); if (!j.ok) throw new Error(j.error); snap(); M.text = j.text; if (!M.title || M.title === "無題の原稿") M.title = f.name.replace(/\.[^.]+$/, ""); mToUi(); } catch (er) { msg(er.message, "error"); }
    e.target.value = "";
  };
}
// ---------------------------------------------------------------- Word mode: a rich text page (images, tables, markers, comments) saved as HTML
let wd = null, hasOffice = false;
const wordFamily = () => fontStack({ font: M.wf.font });
function wordSync() {
  const d = wd.get();
  M.html = d.html; M.comments = d.comments; M.text = wd.text();
  $('[data-k="src"]').value = M.text;
}
function wordChanged() {
  const before = M.text;
  wordSync();
  shiftIssues(before, M.text); marksRefresh(); later();
}
function wordUi() {
  bwApply();
  for (const el of $$("[data-wf]")) { const v = M.wf[el.dataset.wf]; if (el.type === "checkbox") el.checked = !!v; else el.value = v ?? ""; }
  const f = $('[data-wf="font"]');
  f.innerHTML = NORMAL_FONTS.map(([v, l]) => `<option value="${esc(v)}">${esc(T(l))}</option>`).join("") + (M.wf.font && !NORMAL_FONTS.some((x) => x[0] === M.wf.font) ? `<option value="${esc(M.wf.font)}">${esc(M.wf.font)}</option>` : "");
  f.value = M.wf.font || "";
}
function wordRender() {
  ui.classList.add("word"); ui.classList.remove("md");
  $('.main').classList.remove("pve"); if (rBar) rBar.hidden = true;
  layoutPages = [];
  wd.apply(M.wf, wordFamily());
  const on = $('[data-t].on'); if (on && ["cover", "ill"].includes(on.dataset.t)) $('[data-t="edit"]')?.click();
  $('[data-k="count"]').textContent = T("{0} 字", [...M.text.replace(/\n/g, "")].length);
  nav(); wd.highlight(issues, marks);
}
async function switchMode(to) {
  const from = M.word ? "word" : M.md ? "md" : "";
  if (from === to) return;
  // 文章モードと原稿・Markdown は書ける書式が違うので、行き来すると崩れることがある(改ページ・フリーページ・画像のページは保つ)
  if ((from === "word" || to === "word") && !(await askYesNo(T("文章モードと原稿・Markdown では使える書式が違うため、切り替えると、文字の飾り・表・マーカー・コメントなどが崩れることがあります。改ページ・フリーページ・画像のページは保ちます。切り替えますか?"), { T }))) { $('[data-k="emode"]').value = from; return; }
  if (from === "word") {
    wordSync();
    const md = to === "md";
    if (M.alt && M.alt.html === M.html && M.alt.md === md) { M.text = M.alt.text; M.images = M.alt.images; }
    else { const n = toNotation(M.html, md); M.text = n.text; M.images = n.images; }
    if (md) M.text = mdFileImages(M.text);
    M.alt = { text: M.text, images: M.images, html: M.html, md };
  } else if (to === "word") {
    if (!M.alt || M.alt.text !== M.text) {
      if (M.alt && !(await askYesNo(T("内容が変わっているため、今の本文から文章を作り直します。前の文章モードの書式・マーカー・コメントはなくなります。よろしいですか?"), { T }))) { $('[data-k="emode"]').value = from; return; }
      M.html = M.md ? cleanHtml(mdToHtml(M.text)) : fromText(M.text, M.images, M.free);
      M.comments = {};
      M.alt = { text: M.text, images: M.images, html: M.html, md: !!M.md };
    }
  }
  M.word = to === "word"; M.md = to === "md"; undo = []; redo = []; issues = []; marks = [];
  mToUi();
}
const wordDocx = async () => {
  wordSync();
  const parts = await docxParts({ html: M.html, comments: M.comments, wf: M.wf, title: M.title, author: M.author, defaultFont: "Yu Mincho" });
  return new Blob([zipStore(parts)], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
};
const wordRules = () => `p,h1,h2,h3,blockquote,pre{margin:0;white-space:pre-wrap}blockquote{margin-inline-start:2em}table{border-collapse:collapse;inline-size:100%}td,th{border:1px solid #000;padding:2px 6px;vertical-align:top}img{max-width:100%;height:auto}em.sesame{font-style:normal;text-emphasis:filled sesame}hr.pb{break-after:page;border:0;margin:0}mark{background:transparent}h1{font-size:160%;font-weight:700}h2{font-size:135%;font-weight:700}h3{font-size:115%;font-weight:700}ul,ol{margin:0;padding-inline-start:2em}a{color:#0563c1;text-decoration:underline}th{background:#e7e6e6;font-weight:700}td,th{background:#fff}[data-cid]{background:transparent}:is(b,strong,span[style*="font-weight: bold"],span[style*="font-weight:bold"],span[style*="font-weight: 600"],span[style*="font-weight: 700"],span[style*="font-weight: 800"],span[style*="font-weight: 900"]){font-weight:700;-webkit-text-stroke:${bwv(M.wf.bold)} currentColor}[style*="text-align: justify"],[style*="text-align:justify"]{text-justify:inter-character}${Object.entries(HL).map(([k, v]) => `mark[data-hl="${k}"]{background:${v}}`).join("")}`;
const wordPage = () => {
  const [pw, ph] = pageMm(M.wf), f = M.wf;
  const css = `@page{size:${pw}mm ${ph}mm;margin:${f.mt}mm ${f.mr}mm ${f.mb}mm ${f.ml}mm}body{margin:0;font-family:${wordFamily()};font-size:${f.size}pt;line-height:${f.pitch};${f.vertical ? "writing-mode:vertical-rl;" : ""}${f.cols > 1 ? `column-count:${f.cols};` : ""}-webkit-print-color-adjust:exact;print-color-adjust:exact}${wordRules()}`;
  return `<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>${esc(M.title)}</title><style>${css}</style></head><body>${M.html}</body></html>`;
};
const mmpx = (mm) => mm * 96 / 25.4;
async function wordCanvases(dpi, each, gut) {
  const f = M.wf, [pw, ph] = pageMm(f), k = dpi / 96, vert = !!f.vertical, cols = vert ? 1 : Math.max(1, +f.cols || 1);
  const W = mmpx(pw), H = mmpx(ph), cw = W - mmpx(+f.ml + +f.mr + (gut ? +f.bind || 0 : 0)), ch = H - mmpx(+f.mt + +f.mb), gap = cols > 1 ? mmpx(8) : 0;
  const css = wordRules() + (vert ? "hr.pb{display:none}" : "hr.pb{break-after:column;height:0;border:0;margin:0}");
  const base = `font-family:${wordFamily()};font-size:${f.size}pt;line-height:${f.pitch};text-align:left;overflow-wrap:anywhere;color:#000;`
    + (vert ? "writing-mode:vertical-rl;" : `column-count:${cols};column-gap:${gap}px;column-fill:auto;`);
  const area = document.createElement("div");
  area.style.cssText = `position:absolute;top:0;width:${cw}px;height:${ch}px;${base}`;
  area.innerHTML = M.html;
  for (const im of area.querySelectorAll("img")) { try { im.setAttribute("src", await dataUrlOf(im.getAttribute("src"))); } catch { } }
  const host = document.createElement("div");
  host.style.cssText = `position:fixed;left:-30000px;top:0;width:${cw}px;height:${ch}px;visibility:hidden;pointer-events:none`;
  const style = document.createElement("style"); style.textContent = css;
  host.append(style, area); document.body.appendChild(host);
  try {
    await document.fonts.ready;
    let n, step;
    if (vert) {
      const pitch = Math.max(1, f.size * 96 / 72 * f.pitch); step = Math.max(pitch, Math.floor(cw / pitch) * pitch);
      const r = area.getBoundingClientRect(); let used = 0;
      for (const c of area.querySelectorAll("*")) used = Math.max(used, r.right - c.getBoundingClientRect().left);
      n = Math.max(1, Math.ceil((used - 1) / step));
    } else { step = cw + gap; n = Math.max(1, Math.ceil((area.scrollWidth + gap - 1) / step)); }
    n = Math.min(n, 800);
    const hd = String(f.header || "").trim(), foot = "font-size:9pt;color:#000;position:absolute;left:0;right:0;text-align:center;";
    for (let i = 0; i < n; i++) {
      each?.(i + 1, n);
      const pg = document.createElement("div");
      pg.style.cssText = `position:relative;width:${W}px;height:${H}px;background:#fff;overflow:hidden`;
      const clip = document.createElement("div");
      clip.style.cssText = `position:absolute;left:${mmpx(+f.ml + (gut ? bindShift(f, i) : 0))}px;top:${mmpx(+f.mt)}px;width:${cw}px;height:${ch}px;overflow:hidden`;
      const inner = area.cloneNode(true);
      inner.style.left = (vert ? i * step : -i * step) + "px";
      clip.appendChild(inner); pg.appendChild(clip);
      if (hd) { const h = document.createElement("div"); h.style.cssText = foot + `top:${mmpx(+f.mt) / 2 - 8}px;font-family:${wordFamily()}`; h.textContent = hd; pg.appendChild(h); }
      if (f.pageNo) { const h = document.createElement("div"); h.style.cssText = foot + `bottom:${mmpx(+f.mb) / 2 - 8}px;font-family:${wordFamily()}`; h.textContent = String(i + 1); pg.appendChild(h); }
      const cv = document.createElement("canvas"); cv.width = Math.round(W * k); cv.height = Math.round(H * k);
      const g = cv.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height);
      g.drawImage(await loadSvgImage(pageSvgUrl(pg, css, W, H)), 0, 0, cv.width, cv.height);
      await each?.(i + 1, n, cv);
      cv.width = cv.height = 0;
    }
  } finally { host.remove(); }
}
async function wordRaster(name, kind) {
  const dpi = +M.fmt.imgDpi || 300;
  if (kind === "pdf") {
    const { canvasFlate, pdfFromPages } = await import("./cca_pdf.js");
    const [pw, ph] = pageMm(M.wf), pages = [];
    await wordCanvases(dpi, async (n, all, cv) => { wstat(T("ページを絵にしています({0}/{1})", n, all)); if (cv) pages.push({ ...(await canvasFlate(cv)), wmm: pw, hmm: ph }); }, true);
    wstat(T("PDF をまとめています…"));
    download(name + ".pdf", await pdfFromPages(pages, { title: M.title, author: M.author }), "application/pdf");
    wstat(T("PDF を保存しました({0} ページ)", pages.length));
    return;
  }
  const fmt = ["png", "jpg", "webp"].includes(M.fmt.imgFmt) ? M.fmt.imgFmt : "png", mime = fmt === "jpg" ? "image/jpeg" : `image/${fmt}`, files = [];
  await wordCanvases(dpi, async (n, all, cv) => {
    wstat(T("ページを絵にしています({0}/{1})", n, all));
    if (!cv) return;
    const blob = await new Promise((res) => cv.toBlob(res, mime, 0.92));
    if (!blob) throw new Error(T("この形式で保存できませんでした"));
    files.push({ name: `${name}_${String(n).padStart(3, "0")}.${fmt}`, data: new Uint8Array(await blob.arrayBuffer()) });
  });
  if (files.length === 1) download(files[0].name, files[0].data, mime);
  else download(`${name}_${fmt}.zip`, zipStore(files), "application/zip");
}
const wstat = (t) => { const el = $('[data-k="wstat"]'); if (el) el.textContent = t || ""; };
async function wordExport(kind) {
  wordSync();
  const name = (M.title || "book").replace(/[\\/:*?"<>|]/g, "_");
  wstat(T("書き出しています…"));
  try {
    if (kind === "docx") download(name + ".docx", await wordDocx(), "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    else if (kind === "doc") download(name + ".doc", await office(await wordDocx(), "in.docx", "doc"), "application/msword");
    else if (kind === "pdf") await wordRaster(name, "pdf");
    else if (kind === "pdftext") download(name + ".pdf", await office(await wordDocx(), "in.docx", "pdf"), "application/pdf");
    else if (kind === "img") await wordRaster(name, "img");
    else if (kind === "txt") download(name + ".txt", M.text.replace(/^#{1,2} /gm, ""), "text/plain");
    else if (kind === "md") download(name + ".md", toNotation(M.html, true).text, "text/markdown");
    else if (kind === "html") download(name + ".html", wordPage(), "text/html");
    else if (kind === "epub") { const n = toNotation(M.html, false); await saveEpub(name, n.text, n.images, M.wf.vertical); }
  } finally { wstat(""); }
}
async function wordImport(file) {
  const ext = file.name.split(".").pop().toLowerCase();
  let got = null;
  if (ext === "docx" || ext === "doc") got = await readDocx(await (ext === "doc" ? await office(file, "in.doc", "docx") : file).arrayBuffer());
  else {
    const fd = new FormData(); fd.append("file", file);
    const j = await (await api.fetchApi("/cca_story/import", { method: "POST", body: fd })).json();
    if (!j.ok) throw new Error(j.error);
    got = { html: ext === "md" || ext === "markdown" ? cleanHtml(mdToHtml(j.text)) : fromText(j.text), comments: {}, wf: M.wf };
  }
  if (M.text.trim() && !(await askYesNo(T("今の内容を、読み込んだ内容に置き換えます。よろしいですか?"), { T }))) return;
  await histSave(true);
  M.html = got.html; M.comments = got.comments; M.wf = got.wf; M.alt = null; M.text = plainText(got.html);
  if (!M.title || M.title === "無題の原稿") M.title = file.name.replace(/\.[^.]+$/, "");
  issues = []; marks = [];
  mToUi(); histNew();
}
function wordBind() {
  for (const b of $$("[data-mdef]")) b.onclick = () => {
    const a = b.dataset.mdef;
    for (const [k, v] of Object.entries(defMargins((a === "wf" ? M.wf : M.fmt).page))) { const el = $(`[data-${a}="${k}"]`); el.value = v; el.dispatchEvent(new Event("input")); }
  };
  for (const el of $$("[data-wf]")) el.oninput = el.onchange = () => {
    const k = el.dataset.wf;
    if (el.type === "checkbox") M.wf[k] = el.checked;
    else if (el.type === "number") { const v = +el.value; if (el.value === "" || !(v >= +el.min)) return; M.wf[k] = v; }
    else M.wf[k] = k === "cols" ? +el.value : el.value;
    later();
  };
  for (const b of $$("[data-wx]")) b.onclick = () => wordExport(b.dataset.wx).catch((e) => msg(e.message, "error"));
  for (const el of $$("[data-office]")) el.style.display = "none";
  get("/cca_story/office_info").then((j) => { hasOffice = !!j.available; if (hasOffice) for (const el of $$("[data-office]")) el.style.display = ""; }).catch(() => { hasOffice = false; });
}

function aiUi() {
  const n = $('[data-k="ainote"]'); if (!n) return;
  const main = $('[data-l="choice"]'), mir = $('[data-k="mchoice"]');
  if (main && mir) { if (mir.innerHTML !== main.innerHTML) mir.innerHTML = main.innerHTML; mir.value = main.value; mir.onchange = () => { main.value = mir.value; main.dispatchEvent(new Event("change", { bubbles: true })); }; }
  const i = llmInfo() || {}, cfg = llmConfig(), c = (i.choices || []).find((x) => x.id === cfg.choice);
  const lines = []; let ok = false, fetchable = false;
  if (!c) lines.push(T("使えるモデルがまだ見つかっていません。「使う AI(モデル)」で選んでください。"));
  else if (c.ready) { ok = true; lines.push(T("{0} が使えます。", c.label)); }
  else if (c.id === "party_local") {
    lines.push(T("LLM Party が使えません。入れ方と注意は、「詳しい設定」の中に出ています。"));
  } else if (c.fetch) { fetchable = true; lines.push(T("{0} は、まだダウンロードされていません(途中で止まっている場合もあります)。下のボタンを押すと、足りないファイルだけ続きから取得します。", c.label)); }
  else lines.push(T("選んだモデルがまだ使えません。入手のしかたは、「📋 モデルの選び方・ライセンス」に出ています。"));
  n.classList.toggle("ok", ok);
  n.innerHTML = lines.map(esc).join("<br>")
    + (fetchable ? `<div class="row"><button type="button" data-c="lfetch">${esc(T("ダウンロードする"))}</button></div><div data-k="dlmsg" hidden><div class="bar"><i></i></div><div class="hint"></div></div>` : "");
  if (fetchable) dlRepaint();
}
function tlUi() {
  const i = llmInfo() || {}, ok = !!i.have?.textlint, n = $('[data-k="tlnote"]');
  if (ok) { n.className = "note ok"; n.textContent = T("textlint: 使えます"); return; }
  n.className = "";
  const o = { head: "⚠ 見つかりません", label: T("校正の道具"), name: "textlint", open: false,
    why: T("入っていなくても、組み込みのルールで調べます。"),
    links: [{ kind: "source", label: "GitHub: textlint", url: "https://github.com/textlint/textlint" }],
    folderLabel: "textlint", folders: i.textlint_dir ? [{ path: i.textlint_dir }] : [],
    hint: T("入れたら 🔄 を押してください。") };
  if (ctx?.guideBox) ctx.guideBox(n, o);
  else n.innerHTML = `<div><b>${esc(o.head)}</b> ― ${esc(o.label)}: textlint</div><div>${esc(o.why)}</div>`;
  if (!i.have?.npm) return;
  const row = document.createElement("div"); row.className = "ln";
  row.innerHTML = `<button data-c="tlinstall">${esc(T("ダウンロードする"))}</button>`;
  const box = n.querySelector("details > div"); if (box) box.insertBefore(row, box.querySelector(".hint")); else n.appendChild(row);
  const b = row.querySelector("button");
  b.onclick = async () => {
    if (!(await askYesNo(T("textlint と日本語のルールを、インターネットから(npm で)ダウンロードして、この拡張のフォルダの中に入れます。始めますか?"), { T, ok: "ダウンロードする" }))) return;
    b.disabled = true; b.textContent = T("入れています…(数分かかることがあります)");
    try { await post("/cca_story/textlint_install", {}); await llmLoadInfo(ui); tlUi(); aiUi(); msg(T("textlint を入れました"), "info"); }
    catch (e) { b.disabled = false; b.textContent = T("ダウンロードする"); msg(e.message, "error"); }
  };
}
let shelfApi = null;
const shelfHost = {
  kind: "manuscript",
  collect: () => ({ title: M.title, text: M.text, author: M.author, genre: "", theme: "", world: "", characters: "", setting: null, lorebook: [], data: M }),
  apply(w, ctxStr, sr) {
    snapshotIf();
    let m;
    if (w.manuscript) m = withDefaults(w.manuscript);
    else m = { ...blank(), title: w.title, text: (w.story?.text || "").replace(/［挿絵[:：]([^］]*)］/g, "［挿絵: $1］") };
    if (!m.author && sr?.author) m.author = sr.author;
    m.title = w.title; M = m; pid = ""; undo = []; redo = []; mToUi(); histNew();
  },
  fresh(sr, ctxStr, next) { snapshotIf(); M = { ...blank(), title: T("第{0}話", next.no), author: sr.author || lastAuthor() }; pid = ""; undo = []; redo = []; mToUi(); histNew(); },
  setTitle(t) { M.title = t; const e = $('[data-k="title"]'); if (e) e.value = t; render(); },
  llm: () => llmConfig(),
  notify: (t, k) => msg(t, k),
};


const hist = { sid: "", sig: "", timer: null, q: Promise.resolve() };
const histHas = () => !!(M.text || "").trim() || (M.word && /<(img|table)/.test(M.html || "")) || !!M.cover?.img || Object.keys(M.images || {}).length > 0;
const histSnap = () => JSON.stringify(M);
function histNew() { hist.sid = newSid(); hist.sig = histSnap(); }
const histNote = (m, k, el) => (ctx?.notify ? ctx.notify(m, k, el, { toast: true }) : askNotice(m, { T }));
function histSave(auto = false, btn = null) {
  const run = async () => {
    if (!histHas()) { if (!auto) histNote(T("まだ何も入っていません"), "info", btn); return null; }
    const snap = histSnap();
    if (auto && snap === hist.sig) return null;
    if (btn) btn.disabled = true;
    try {
      const item = await saveEntry("manuscript", {
        data: snap, auto, id: auto ? hist.sid : "", title: M.title || "",
        info: { chars: [...(M.text || "").replace(/\n/g, "")].length, pages: layoutPages?.pages?.length || 0 },
      });
      if (auto) hist.sid = item.id;
      hist.sig = snap;
      if (!auto) histNote(T("一時保存しました({0})。🕘 履歴から開き直せます", fmtTime(item.updated)), "info", btn);
      return item;
    } catch (e) {
      if (!auto) histNote(`${T("一時保存できませんでした")}: ${e.message}`, "error", btn);
      else console.warn("[CCA Generator] 自動保存できませんでした:", e);
      return false;
    } finally { if (btn) btn.disabled = false; }
  };
  const p = hist.q.then(run, run);
  hist.q = p.catch(() => null);
  return p;
}
function histTimer(on) {
  clearInterval(hist.timer);
  hist.timer = on ? setInterval(() => { if (ui?.classList.contains("open")) histSave(true); }, HIST_EVERY) : null;
}
async function histList() {
  await openHistory({ kind: "manuscript", notify: histNote, current: () => hist.sid, onOpen: (entry) => histOpen(entry) });
}
async function histOpen(entry) {
  const d = entry?.data;
  if (!d || typeof d !== "object" || typeof d.text !== "string") throw new Error(T("一時保存の中身を読めませんでした"));
  if (entry.id !== hist.sid && (await histSave(true)) === false && !(await askYesNo(T("今の編集を自動保存できませんでした。それでも開きますか?"), { T }))) return false;
  M = withDefaults(d); pid = ""; undo = []; redo = []; mToUi();
  histNew();
  histNote(T("「{0}」を開きました", entry.name || entry.title || fmtTime(entry.updated)), "info");
  return true;
}
async function histMigrate() {
  if (SRV.prefs.histMig) return;
  prefSet("histMig", 1);
  try {
    const items = (await get("/cca_story/list?kind=manuscript")).items || [];
    let n = 0, bad = 0;
    for (const x of items) {
      try {
        const d = (await get(`/cca_story/load?kind=manuscript&id=${encodeURIComponent(x.id)}`)).data;
        await saveEntry("manuscript", { data: d, name: x.title || "", title: x.title || "", info: { chars: [...String(d.text || "").replace(/\n/g, "")].length } });
        n++;
      } catch (e) { bad++; console.warn(e); }
    }
    if (n || bad) msg(bad ? T("以前に保存した原稿を、🕘 履歴に移しました({0} 件)。移せなかったもの: {1} 件", n, bad) : T("以前に保存した原稿を、🕘 履歴に移しました({0} 件)", n));
  } catch (e) { console.warn(e); }
}

export async function openManuscript(c, imp) {
  ctx = c; fontApi.use(c);
  if (ui?.classList.contains("open") && imp && imp.text != null) await histSave(true);
  if (!SRV.loaded) { await loadSrv(); if (!M.text) M = blank(); }
  if (!ui) build();
  // the page tells the editor when its image library changed (an image was uploaded or saved): fill the image lists again
  if (!ui.dataset.libHook) { ui.dataset.libHook = "1"; ui.addEventListener("cca-images-changed", () => { cvUi(); pbUi(); imgPick(); wd?.refreshPick?.(); }); }
  if (!shelfApi) shelfApi = mountShelf(ui.querySelector('[data-tab="shelf"]'), shelfHost);
  ui.classList.add("open");
  if (imp && imp.text != null) {
    snapshotIf(); M = { ...blank(), title: imp.title || "", text: imp.text, toc: TOC_MARK.test(imp.text) ? { on: true, pos: "custom" } : defToc() }; pid = "";
    const cs = shelfCurrent();
    if (cs.sid && cs.wid) { try { const w = (await get(`/cca_shelf/work?sid=${encodeURIComponent(cs.sid)}&id=${encodeURIComponent(cs.wid)}`)).work; if (w.manuscript) { M = { ...withDefaults(w.manuscript), title: imp.title || w.title, text: imp.text }; if (w.manuscript.text !== imp.text) { M.html = ""; M.comments = {}; M.alt = null; } } } catch { } }
  }
  await llmLoadInfo(ui); tlUi(); aiUi();
  ui.addEventListener("input", (e) => { if (e.target?.dataset?.l !== undefined) setTimeout(aiUi, 0); }, true);
  ui.addEventListener("change", (e) => { if (e.target?.dataset?.l !== undefined) setTimeout(aiUi, 0); }, true);
  mToUi(); cursor();
  if (imp && imp.text != null) shelfApi.adopt();
  else ui.querySelector('[data-t="shelf"]')?.click();
  if (imp?.work?.sid && imp.work.wid) { try { await shelfApi.openById(imp.work.sid, imp.work.wid); } catch (e) { ctx.notify?.(e.message, "error"); } }
  histNew(); histTimer(true); histMigrate();
}
const snapshotIf = () => { undo = []; redo = []; };
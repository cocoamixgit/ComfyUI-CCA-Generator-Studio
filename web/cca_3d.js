// 3D 編集: 3D モデル・人物(ドール)を置いてポーズを付け、画像(PNG)・ポーズ画像(OpenPose)・3D ファイル・動画に書き出します。
// three.js (MIT License; third_party/three) を最初に開いたときに読み込みます。
import "./cca_dbg.js";
import { api } from "../../scripts/api.js";
import { T, confirm, prompt, lang } from "./cca_i18n.js";
import { askClose, sideSplitter, askYesNo, askNotice } from "./cca_shapes.js";
import { setupSections, sectionEditBar, SECTIONS_CSS, cardCss, sideCss } from "./cca_sections.js";
import { saveEntry, openHistory, historyKey, makeThumb, newSid, fmtTime, fileUrl, HIST_EVERY } from "./cca_history.js";
import { enhanceNotes, isField, isTextField } from "./cca_text.js";
import { LIB, LIB_CATS, LIB_MAP, buildLib, LIB_GLB_IDS, initLibGlb, ensureLibGlb, libGlbReady, SCENES, ASSET_SCENES, LIGHT_DEF, syncLight, lightDefaults, lightMax } from "./cca_3d_lib.js";
import * as D from "./cca_3d_doll.js";
import { initDraw, attachDraw, drawMeshes, releaseDraw } from "./cca_3d_draw.js";
import { analyzeFile, mergeTags, headCrop, hexGap, bodyOf } from "./cca_3d_img2doll.js";
import * as U from "./cca_unity.js";
import { openTex, closeTex, texOpen, texKey, texImgReady } from "./cca_3d_tex.js";
import { SKIES, GROUNDS, LIGHTS, SKY_LIGHT, makeSky, aimSky, makeGround, skyFog, disposeMesh } from "./cca_3d_sky.js";
import { pressObject, pressReset } from "./cca_3d_press.js";
import { initNpr, baseGeo, nprSweep } from "./cca_3d_npr.js";
import { legShift, midPlane } from "./cca_3d_mid.js";
import { CSS_FIX, applyNprTo, run as nprJob, fixOpen, fixRun, fixSet, fixStop, initFix, nprAll, nprDoll, nprSet, rebake, keepOk, rigged, renderFix, renderNpr } from "./cca_3d_fix.js";
import { CSS_RIG, boneLoad, boneSnap, initRig, renderRig, rigAct, rigCan, rigSet, rigStep } from "./cca_3d_rigui.js";
import * as EY from "./cca_3d_eye.js";
import { CSS_PROJ, initProj, meshKey, meshShown, projAct, projSet, projView, renderProj, viewSet } from "./cca_3d_projui.js";
import { colOpenBtn, colSet, drawCol, initCol, renderCol } from "./cca_3d_colui.js";
import { drawSway, initSway, liveGroups, renderSway, still, swayOpenBtn, swaySet } from "./cca_3d_swayui.js";
import { PHYS_PT, PHYS_DEF, physStart, physStep, physApply, physReset } from "./cca_3d_phys.js";

const MAX_UNDO = 40;
const D2R = Math.PI / 180, R2D = 180 / Math.PI;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const r2 = (v, n = 3) => Math.round(v * 10 ** n) / 10 ** n;
const LS = "cca_generator.3d.";
const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(LS + k)) ?? d; } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(LS + k, JSON.stringify(v)); } catch { } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LIBP = new URL("../../cca_generator/third_party/three/", import.meta.url).href;
const LOAD_EXT = /\.(glb|gltf|obj|stl|vrm|fbx)$/i;
const isVrm = (v) => /\.vrm$/i.test(valueUrl(v).name);
const SIZES = [[1024, 1024], [832, 1216], [1216, 832], [768, 1344], [1344, 768], [896, 1152], [1152, 896], [1920, 1080], [1080, 1920]];
const IK_END = { handL: ["armL", "foreL"], handR: ["armR", "foreR"], footL: ["thighL", "shinL"], footR: ["thighR", "shinR"] };
const HINGE = { foreL: [1, -150, 0], foreR: [1, 0, 150], shinL: [0, 0, 160], shinR: [0, 0, 160] };
const PART_ICON = { doll: "🧍", lib: "🧊", file: "📦", path: "〰", mesh: "🔷" };

let ui = null, ctx = null, THREE = null, X = null;
const g = {};
const st = {
  mode: "pro", objs: [], sel: null, joint: null, tool: "translate", space: "world",
  undo: [], redo: [], dirty: false, ver: 0, busy: false, gest: false,
  ik: false, handSide: "B", pscope: "all", atab: "person", dtab: "body", ptab: "one", accCat: "head", libCat: "basic", libQ: "", fileList: [],
  cam: { fov: 40 }, light: { az: 35, el: 55, sun: 2.4, amb: 1.0, shadow: false, grid: true, sunC: "#ffffff", ambC: "#ffffff", fill: 0, sky: "", ground: "" },
  out: { what: "image", kind: "image", w: 1024, h: 1024, bg: "transparent", color: "#ffffff", frame: true, name: "", hands: true, fmt: "glb" },
  tl: { on: false, len: 120, fps: 30, f: 0, play: false, keys: {}, cam: [], ease: "smooth", auto: false, kf: null, r0: 0, r1: 30, clip: null, ks: new Set(), v0: 0, v1: null, loop: false, focus: false, sc: 100, ip: "" },
  mo: { id: "bridge", amt: 100, reps: 3, len: 40, hold: 0, extra: lsGet("moExtra", true) !== false },
  pitems: lsGet("pitems", true) !== false, accSel: null,
  // くっつける(磁石): { a: { id, pt }, b: { id, pt }, f: 追いかける側("a" / "b"), on, off: 相手の点からのずれ(相手から見た向き) }
  physOn: false, physRec: false, links: [], low: lsGet("lowres", true) !== false, linkAuto: lsGet("linkAuto", true) !== false, lk: { a: null, ap: "handR", b: null, bp: "headTop" },
  edit: null, path: null, ppt: null, pair: null, uid: 1, pv: 0,
  linkShow: lsGet("linkshow", true) !== false, // くっつけた所の●と点線を出す
  otab: "joint", // 「操作」の欄で開いているタブ
  lmbCam: lsGet("lmbcam", false) === true, // 左ドラッグでカメラを回す(外すと、左は物を選ぶ・囲んで選ぶ)
  ed: { soft: false, radius: 0.15, mirror: false, xray: false, tool: "select", selMode: "box", bsize: 60, bstr: 0.5, mask: false },
  hist: { sid: "", ver: -1, q: Promise.resolve(), timer: null },
  dw: { info: null, pct: 0, text: "", res: null, img: null, all: true, hands: true },
};
const $ = (s) => ui.querySelector(s) || (st.like ? lk.panel?.querySelector(s) : null) || null;
const $$ = (s) => [...ui.querySelectorAll(s), ...(st.like && lk.panel ? lk.panel.querySelectorAll(s) : [])];
const byId = (id) => st.objs.find((o) => o.id === id) || null;
const selObj = () => byId(st.sel);
// 複数選択: st.sel(設定欄と動かす道具の物)と、ほかに選んだ物 st.msel。グループの物は、まとめて選ばれる
const selAll = () => [st.sel, ...(st.msel || [])].map(byId).filter(Boolean);
const groupOf = (o) => (o?.group ? st.objs.filter((x) => x.group === o.group) : o ? [o] : []);
const notify = (m, k = "info", el = null, o) => ctx?.notify?.(T(m), k, el, o);

function loadThree() {
  X ||= Promise.all(["three.module.min.mjs", "OrbitControls.mjs", "TransformControls.mjs", "GLTFLoader.mjs", "GLTFExporter.mjs", "OBJLoader.mjs", "OBJExporter.mjs", "STLLoader.mjs", "STLExporter.mjs", "BufferGeometryUtils.mjs", "SkeletonUtils.mjs", "LineSegments2.mjs", "LineSegmentsGeometry.mjs", "LineMaterial.mjs", "../three-vrm/three-vrm.module.min.mjs"]
    .map((f) => import(LIBP + f))).then(([three, oc, tc, gl, ge, ol, oe, sl, se, bu, su, l2, lg, lm, vrm]) => ({ three, ...l2, ...lg, ...lm, ...oc, ...tc, ...gl, ...ge, ...ol, ...oe, ...sl, ...se, BU: bu, SU: su, VRM: vrm }))
    .catch((e) => { X = null; throw e; });
  return X;
}

// ---------------------------------------------------------------- 見た目
function css() {
  if (document.getElementById("cca-3d-style")) return;
  const s = document.createElement("style");
  s.id = "cca-3d-style";
  s.textContent = CSS_FIX + CSS_PROJ + CSS_RIG + `
#cca-3d{position:fixed;inset:0;z-index:1001;background:#000c;display:none;align-items:center;justify-content:center;
  font:14px/1.5 system-ui,"Segoe UI","Hiragino Sans","Yu Gothic UI",Meiryo,sans-serif;color:#e4e7eb}
#cca-3d.open{display:flex}
#cca-3d.like{position:absolute;inset:0;z-index:0;background:none !important}
#cca-3d.like > .box{background:none !important;border:0 !important;box-shadow:none !important;border-radius:0 !important}
#cca-3d.like > .box > :not(.main),#cca-3d.like .main > :not(.vcol),#cca-3d.like .vcol > :not(.vp),#cca-3d.like .vp > :not(canvas):not(.busy){display:none !important}
#cca-3d.like .main{display:block;height:100%}
#cca-3d.like .vcol,#cca-3d.like .vp{height:100%}
.cca-likep .tabs{display:flex;gap:4px;flex-wrap:wrap;margin-bottom:8px}
.cca-likep .row{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:4px}
.cca-likep label.rg{display:grid;grid-template-columns:11em minmax(0,1fr) 5em;gap:8px;align-items:center;margin-top:6px}
.cca-likep label.fl{display:grid;grid-template-columns:11em minmax(0,1fr);gap:8px;align-items:center;margin-top:6px}
.cca-likep label.ck{display:flex;gap:6px;align-items:center}
.cca-likep .ckrow{display:flex;gap:10px;flex-wrap:wrap}
.cca-likep input[type=range]{width:100%;min-width:0}
.cca-likep input[type=color]{width:100%;min-width:3em;height:28px;padding:0}
.cca-likep .row > input[type=color]{width:4em;flex:none}
.cca-likep .ly input[type=color]{width:3.5em !important;min-width:0;flex:none !important}
#cca-ui .cca-likep label{color:var(--text);font-size:13px}
.cca-likep .lkc{display:grid;grid-template-columns:minmax(0,1fr) 5em auto;gap:8px;align-items:center;margin-top:6px}
.cca-likep .ly{display:flex;gap:6px;align-items:center;margin-top:4px}
.cca-likep .ly .ln{flex:1;min-width:0}
.cca-likep details.lkf{border:1px solid var(--line,#303744);border-radius:8px;margin-top:6px;padding:0 10px}
.cca-likep details.lkf > summary{cursor:pointer;padding:7px 0;font-weight:600}
.cca-likep details.lkf > .dpadj{padding:0 0 10px}
@container (max-width:420px){.cca-likep label.rg,.cca-likep label.fl{grid-template-columns:8em minmax(0,1fr) 4.5em}.cca-likep label.fl{grid-template-columns:8em minmax(0,1fr)}}
#cca-3d .box{background:#1a1e25;border:0;border-radius:0;width:100%;height:100%;display:flex;flex-direction:column}
#cca-3d .hd{display:flex;gap:8px;align-items:center;padding:10px 14px;border-bottom:1px solid #303744;flex-wrap:wrap}
#cca-3d .hd b{font-size:16px}
#cca-3d .hd .ck{font-size:12px;gap:3px;margin:0;white-space:nowrap}
#cca-3d .hd .ck input{margin:0 2px 0 0}
#cca-3d .hd .nm{color:inherit;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:30vw}
#cca-3d .sp{flex:1}
#cca-3d .main{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1fr) var(--sidew,380px);position:relative}
#cca-3d .vcol{display:flex;flex-direction:column;min-width:0;min-height:0}
#cca-3d .vp{position:relative;user-select:none;-webkit-user-select:none;flex:1;min-height:0;overflow:hidden;background:#20242b;
  --g3-bg:#20242b;--g3-grid:#4a5260;--g3-grid2:#2e343e;--g3-sel:#4f8bff;--g3-joint:#ffd24d;--g3-ik:#3db4a6;--g3-pt:#ff9f43;--g3-ptsel:#ffd24d;--g3-path:#3db4a6;--g3-dollA:#dcd6e6;--g3-dollB:#b9cbe0;--g3-thumb:#2a2f37}
#cca-3d .vp.drop{outline:3px dashed #3db4a6;outline-offset:-6px}
#cca-3d .vp canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none;display:block}
#cca-3d .vp .frame{position:absolute;border:1px dashed #ffd24d;box-shadow:0 0 0 9999px rgba(0,0,0,.35);pointer-events:none;display:none}
#cca-3d .vp .frame.on{display:block}
#cca-3d .vp .frame span{position:absolute;right:4px;bottom:3px;font-size:12px;color:#ffd24d;background:#000c;padding:0 6px;border-radius:4px}
#cca-3d .vp .chip{position:absolute;left:10px;top:10px;display:none;gap:6px;align-items:center;background:#161a20;border:1px solid #4f8bff;border-radius:8px;padding:3px 4px 3px 10px;font-size:13px;z-index:6;max-width:calc(100% - 20px)}
#cca-3d .vp .chip.on{display:flex}
#cca-3d .vp .chip span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#cca-3d .vp .chip button{padding:1px 8px;font-size:12px}
#cca-3d .vp .ftb{position:absolute;display:none;gap:3px;background:#161a20;border:1px solid #303744;border-radius:8px;padding:3px;z-index:6;left:50%;top:8px;transform:translateX(-50%)}
#cca-3d .vp .ftb.on{display:flex}
#cca-3d .vp .bxh{position:absolute;left:0;top:0;width:0;height:0;display:none;z-index:5}
#cca-3d .vp .bxh.on{display:block}
#cca-3d .vp .bxh i{position:absolute;width:10px;height:10px;margin:-5px 0 0 -5px;background:var(--g3-sel,#4f8bff);border:1px solid #161a20;border-radius:2px;cursor:nwse-resize;touch-action:none}
#cca-3d .vp .bxh i:nth-child(2),#cca-3d .vp .bxh i:nth-child(3){cursor:nesw-resize}
#cca-3d .vp .ftb button{padding:2px 8px;font-size:13px}
#cca-3d .vp .vhint{position:absolute;left:10px;bottom:8px;font-size:12px;color:#ffd24d;pointer-events:none;background:#000c;padding:1px 8px;border-radius:4px;max-width:calc(100% - 20px)}
#cca-3d .vp .vhint:empty{display:none}
#cca-3d .vp:has(.vhint:not(:empty)) .frame span{bottom:auto;top:3px}
#cca-3d .note.nh{display:none!important}
#cca-3d .rg-h{background:color-mix(in srgb,var(--g3-sel,#4f8bff) 22%,#fff);color:#111}
#cca-3d .rg-a{background:color-mix(in srgb,var(--g3-pt,#ff9f43) 26%,#fff);color:#111}
#cca-3d .note.ibflash{outline:2px solid var(--g3-sel,#4f8bff);outline-offset:2px;border-radius:4px}
#cca-3d .ibc{position:relative}
#cca-3d button.ib.hd{position:absolute;top:5px;right:8px;margin:0!important;z-index:2}
#cca-3d details:not([open])>button.ib.hd{display:none}
#cca-3d details:has(section.fwpart)>button.ib.hd{display:none}
#cca-3d section.fwpart>button.ib.hd{right:48px}
#cca-3d .lylist{display:flex;flex-direction:column;gap:3px;margin:6px 0;max-height:240px;overflow:auto}
#cca-3d .ly{display:flex;gap:6px;align-items:center;padding:3px 6px;border:1px solid var(--border,#303744);border-radius:6px;background:var(--card2,#13161b);cursor:pointer;font-size:13px}
#cca-3d .ly.sel{border-color:var(--g3-sel,#4f8bff);background:color-mix(in srgb,var(--g3-sel,#4f8bff) 18%,var(--card2,#13161b))}
#cca-3d .ly.dropto{box-shadow:inset 0 2px 0 var(--g3-sel,#3db4a6)}
#cca-3d .ly.inf{margin-left:16px;position:relative}
#cca-3d .ly.inf::before{content:"";position:absolute;left:-10px;top:4px;bottom:4px;width:3px;border-radius:2px;background:var(--g3-sel,#4f8bff)}
#cca-3d .ly .ln{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#cca-3d .ly .th{width:34px;height:24px;flex:none;border-radius:3px;background:repeating-conic-gradient(#3a3f48 0% 25%,#2a2e35 0% 50%) 0 0/8px 8px;position:static}
#cca-3d .ly .tt{display:inline-flex;align-items:center;justify-content:center;font-weight:700}
#cca-3d .ly .act{font-size:11px;white-space:nowrap}
#cca-3d .ly .ctag{color:#c77dff;font-weight:700}
#cca-3d .ly button{padding:0 5px;font-size:12px}
#cca-3d .ly.hid .ln{opacity:.45;text-decoration:line-through}
#cca-3d .lyops{margin-top:4px;flex-wrap:wrap;gap:3px}
#cca-3d .lyops button{padding:3px 7px;font-size:12px}
#cca-3d details.ibc>summary{padding-right:34px}
#cca-3d .vp .boxsel{position:absolute;border:1px dashed #4f8bff;background:rgba(79,139,255,.12);pointer-events:none;display:none;z-index:5}
#cca-3d [hidden]{display:none!important}
#cca-3d h4 label.ck.alw{display:inline-flex;width:auto;flex:none;align-items:center;gap:4px;margin:0 0 0 12px;font-weight:normal;font-size:12px;cursor:pointer;vertical-align:middle}
#cca-3d .vp .brushc{position:absolute;border:1.5px solid #4f8bff;border-radius:50%;pointer-events:none;display:none;box-shadow:0 0 0 1px rgba(0,0,0,.35)}
#cca-3d .vp .lasso{position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;display:none;overflow:visible}
#cca-3d .vp .lasso path{fill:rgba(79,139,255,.12);stroke:#4f8bff;stroke-width:1.5;stroke-dasharray:5 4}
#cca-3d .vp .empty{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;color:inherit;padding:20px;pointer-events:none}
#cca-3d .vp .empty b{display:block;font-size:17px;font-weight:400;color:inherit;margin-bottom:6px}
#cca-3d .busy{position:absolute;left:50%;top:12px;transform:translateX(-50%);background:var(--card,#161a20);color:var(--text,#e8ecf2);border:1px solid var(--border,#303744);box-shadow:0 4px 14px #0005;padding:6px 12px;border-radius:8px;display:none;z-index:9;max-width:calc(100% - 24px);box-sizing:border-box}
#cca-3d .busy.on{display:block}
#cca-3d .tl{border-top:1px solid #303744;padding:6px 10px;display:none;flex-direction:column;gap:4px;background:#161a20;
  --tl-bg:#13161b;--tl-line:#303744;--tl-text:#9fb0c2;--tl-key:#ffd24d;--tl-keysel:#ff6b6b;--tl-head:#3db4a6;--tl-row:#1a2540;--tl-keycur:#ffffff;--tl-box:#4f9bff33;--tl-boxline:#4f9bff;--tl-range:#3db4a61f;--tl-ruler:#1b2027;--tl-cam:#5ec8ff}
#cca-3d .tl.on{display:flex}
#cca-3d .opv{width:100%;display:block;margin:6px 0;background:#000;border:1px solid #303744;border-radius:6px}
#cca-3d .tl canvas{width:100%;height:96px;display:block;cursor:pointer;background:#13161b;border:1px solid #303744;border-radius:6px;touch-action:none}
#cca-3d .tl input[type=number]{width:5.5em}
#cca-3d .tl select{flex:0 0 auto;width:auto}
#cca-3d .side{border-left:1px solid #303744;overflow-y:auto;padding:10px 12px;display:flex;flex-direction:column;gap:10px;container-type:inline-size}
#cca-3d section{border:1px solid #303744;border-radius:12px;padding:9px 12px;background:#161a20}
#cca-3d .side > section.fw,#cca-3d section.fwpart{position:fixed;z-index:30;width:360px;max-height:calc(100vh - 140px);overflow:auto;box-sizing:border-box;box-shadow:0 8px 28px rgba(0,0,0,.35)}
#cca-3d section.fwpart{z-index:31;width:340px}
#cca-3d section.fwpart[data-fwk="sway"],#cca-3d section.fwpart[data-fwk="col"]{width:390px}
#cca-3d .side > section.fw > h4,#cca-3d section.fwpart > h4{cursor:move;user-select:none;touch-action:none}
#cca-3d .swtest{position:sticky;bottom:-1px;z-index:2;margin-top:10px;padding:8px 0 4px;border-top:1px solid var(--line,#303744);background:inherit}
#cca-3d section.fwpart[data-fwk="sway"] .dpadj,#cca-3d section.fwpart[data-fwk="col"] .dpadj{background:inherit}
#cca-3d .swtest > b{display:block;margin-bottom:6px}
#cca-3d .swtest .row{display:grid;grid-template-columns:1fr 1fr;gap:6px}
#cca-3d .swtest .row [data-sw=teststop]{grid-column:1/-1}
#cca-3d section.fwpart[data-fwk="sway"] .rg,#cca-3d section.fwpart[data-fwk="col"] .rg{grid-template-columns:104px 1fr 76px}
#cca-3d section.fwpart > h4{display:flex;gap:6px;align-items:center}
#cca-3d section.fwpart > h4 > span{flex:1}
#cca-3d h4{margin:0 0 6px;font-size:14px;color:inherit}
#cca-3d h5{margin:8px 0 2px;font-size:13px;color:inherit}
#cca-3d .row{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
#cca-3d .row + .row{margin-top:4px}
#cca-3d button{background:#20252e;color:#e4e7eb;border:1px solid #3a4250;border-radius:6px;padding:5px 10px;cursor:pointer;font:inherit;font-size:13px}
#cca-3d button:hover{border-color:#3db4a6}
#cca-3d button.on{background:#2b8f84;border-color:#3db4a6;color:#fff}
#cca-3d button.pri{background:#2b8f84;border-color:#3db4a6;color:#fff;font-weight:700}
#cca-3d button:disabled{opacity:.45;cursor:default}
#cca-3d select{background:#0e1115;color:#e4e7eb;border:1px solid #3a4250;border-radius:6px;padding:5px 8px;font:inherit;font-size:13px;max-width:100%;flex:1;min-width:0}
#cca-3d label.rg{display:grid;grid-template-columns:8em minmax(0,1fr) 4.5em;gap:6px;align-items:center;font-size:13px;color:inherit;margin-top:4px}
#cca-3d label.fl{display:grid;grid-template-columns:8em minmax(0,1fr);gap:6px;align-items:center;font-size:13px;color:inherit;margin-top:4px}
#cca-3d label.ck{display:flex;gap:6px;align-items:center;font-size:13px;color:inherit;margin-top:4px}
#cca-3d input[type=range]{width:100%;accent-color:#3db4a6}
#cca-3d input[type=number],#cca-3d input[type=text],#cca-3d input[type=search]{background:#0e1115;color:#e4e7eb;border:1px solid #3a4250;border-radius:6px;padding:3px 5px;font:inherit;font-size:13px;width:100%;box-sizing:border-box}
#cca-3d input[type=color]{width:100%;height:28px;padding:0;border:1px solid #3a4250;border-radius:6px;background:#0e1115}
#cca-3d .note{font-size:13px;color:inherit;margin-top:4px}
#cca-3d .fxg{border:1px solid var(--border,var(--line,#5a6475));border-radius:8px;padding:8px 10px 10px;margin-top:10px}
#cca-3d .fxg>h5{margin:0 0 4px;font-size:14px;font-weight:700 !important}
#cca-3d .g3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px}
#cca-3d .g3 label{display:flex;flex-direction:column;font-size:12px;color:inherit}
#cca-3d .tabs{display:flex;gap:4px;flex-wrap:wrap;margin-bottom:6px}
#cca-3d .tabs button{padding:3px 10px}
#cca-3d .thg{display:grid;grid-template-columns:repeat(auto-fill,minmax(70px,1fr));gap:4px;margin-top:6px;max-height:330px;overflow:auto;padding-right:2px}
#cca-3d .thg button{display:flex;flex-direction:column;align-items:center;padding:3px;font-size:11.5px;line-height:1.25;min-width:0;gap:2px}
#cca-3d .thg img:not([src]){visibility:hidden}
#cca-3d .thg button[data-ld]{position:relative}#cca-3d .thg button[data-ld]::after{content:attr(data-ld);position:absolute;left:50%;top:3px;width:58px;height:58px;transform:translateX(-50%);display:flex;align-items:center;justify-content:center;text-align:center;font-size:10.5px;line-height:1.2;border-radius:4px;background:#2a2f37;color:#e4e7eb}
#cca-3d .thg img,#cca-3d .thg i{width:58px;height:58px;object-fit:contain;display:flex;align-items:center;justify-content:center;font-style:normal;font-size:24px;border-radius:4px;background:#2a2f37}
#cca-3d .thg span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%}
#cca-3d [data-sec="add"].nothumb .thg img{display:none}
#cca-3d [data-sec="add"].nothumb .thg button:not(:has(> i)) span{white-space:normal;height:74px;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:5;overflow-wrap:anywhere;text-align:center}
#cca-3d .bar{height:8px;background:#0e1115;border-radius:999px;overflow:hidden;border:1px solid #303744;margin-top:6px}
#cca-3d .bar>i{display:block;height:100%;width:0;background:#3db4a6;transition:width .2s}
#cca-3d .dwpv{margin-top:6px;border:1px dashed #303744;border-radius:6px;background:#13161b;min-height:70px;display:flex;align-items:center;justify-content:center;text-align:center;color:inherit;font-size:12.5px;padding:4px}
#cca-3d .dwpv.drop{border-color:#3db4a6}
#cca-3d .dwpv canvas{max-width:100%;display:block}
#cca-3d .cmd{display:block;user-select:all;white-space:pre-wrap;word-break:break-all;background:#0e1115;border:1px solid #303744;border-radius:6px;padding:4px 6px;font-size:12px;margin-top:4px;color:#e4e7eb}
#cca-3d .lylist{display:flex;flex-direction:column;gap:3px;margin:6px 0;max-height:260px;overflow:auto}
#cca-3d .ly{display:flex;gap:6px;align-items:center;padding:3px 6px;border:1px solid #303744;border-radius:6px;background:#13161b;cursor:pointer;font-size:13px}
#cca-3d .ly.sel{border-color:#4f8bff;background:#1a2540}
#cca-3d .ly .ln{color:#e8eef6;opacity:1;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#cca-3d .ly .sub{color:inherit;font-size:12px}
#cca-3d .ly button{padding:0 5px;font-size:12px}

#cca-3d .ly.child{margin-left:16px}
#cca-3d .acclist{display:flex;flex-direction:column;gap:3px;margin-top:6px}
#cca-3d .acclist .ly{cursor:default}
#cca-3d .acclist .ly[data-ai]{cursor:pointer}
#cca-3d img[data-th]:not([src]){background:linear-gradient(90deg,var(--card,#20242b),var(--border,#303744),var(--card,#20242b));background-size:200% 100%;animation:ccaldsh 1.2s linear infinite}
@keyframes ccaldsh{from{background-position:200% 0}to{background-position:-200% 0}}
#cca-3d .ckrow{display:flex;flex-wrap:wrap;gap:2px 10px}
#cca-3d .acclist input[type=color]{width:34px;height:22px;flex:none}
#cca-3d .acclist select{flex:none;width:auto;padding:1px 4px;font-size:12px}
#cca-3d .sw{display:flex;gap:4px;flex-wrap:wrap;margin-top:4px}
#cca-3d .sw button{width:22px;height:22px;padding:0;border-radius:50%}
#cca-3d:not(.pro) [data-pro]{display:none !important}
#cca-3d .pro-only{display:none}
#cca-3d.pro .pro-only{display:inline-flex}
${SECTIONS_CSS("#cca-3d")}
${cardCss("#cca-3d .side", "> section[data-sec]", { add: "blue", scene: "teal", obj: "cyan", person: "pink", pose: "orange", ops: "blue", sway: "teal", mesh: "purple", path: "lime", camera: "yellow", out: "red" })}
#cca-3d .secbar{gap:6px;order:999;margin-top:6px}${sideCss("#cca-3d", "380px", ":not(.texmode)")}
#cca-3d .secbar button{font-size:12px;padding:3px 8px}
@container (max-width:300px){#cca-3d label.rg,#cca-3d label.fl{display:flex;flex-wrap:wrap;gap:2px 6px}#cca-3d label.rg>input[type=range]{flex:1 1 0;min-width:0}#cca-3d label.rg>input:not([type=range]){width:4.5em}#cca-3d label.fl>*{flex:1 1 100%;min-width:0}}
`;
  document.head.appendChild(s);
}
const cssv = (el, k, d) => { try { return getComputedStyle(el).getPropertyValue(k).trim() || d; } catch { return d; } };
const rg = (k, label, min, max, step, val, tip = "") => `<label class="rg"${tip ? ` title="${esc(tip)}"` : ""}>${label}<input type="range" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${val}"><input type="number" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${val}"></label>`;
const fl = (label, inner, tip = "") => `<label class="fl"${tip ? ` title="${esc(tip)}"` : ""}>${label}${inner}</label>`;
const ck = (k, label, on, tip = "") => `<label class="ck"${tip ? ` title="${esc(tip)}"` : ""}><input type="checkbox" data-k="${k}"${on ? " checked" : ""}> <span>${label}</span></label>`;
const sel = (k, list, v) => `<select data-k="${k}">${list.map(([id, n]) => `<option value="${esc(id)}"${id === v ? " selected" : ""}>${esc(n)}</option>`).join("")}</select>`;
const col = (k, v) => `<input type="color" data-k="${k}" value="${esc(v)}">`;

// ---------------------------------------------------------------- 画面を作る
function build() {
  css();
  ui = document.createElement("div");
  ui.id = "cca-3d";
  ui.tabIndex = -1;
  ui.innerHTML = `<div class="box">
    <div class="hd"><b>3D 編集</b><span class="nm" data-c="name"></span>
      ${ck("lmbcam", "左クリックで回転", st.lmbCam, "左ボタンのドラッグでカメラを回します。外すと、左クリックは物を選ぶ・ドラッグは囲んだ範囲の物をまとめて選ぶ、になります(カメラはホイールのボタンか Alt+左ドラッグで回せます)")}
      ${ck("low", "解像度を下げる", st.low, "3D 画面の解像度を下げて、動作を軽くします(画面が粗くなります)。書き出す画像・動画には影響しません")}
      ${ck("lt.shadow", "影をつける", st.light.shadow, "影を表示します。外すと動作が軽くなります。書き出す画像・動画にも反映されます")}
${ck("lt.walk", "歩く", !!st.light.walk, "人物を歩かせます")}<input type="range" data-k="lt.walkS" min="0.2" max="2.5" step="0.1" value="${st.light.walkS ?? 1}" title="${esc(T("歩く速度"))}" style="width:60px">
      <button data-mode="simple" hidden title="配置・ポーズ・カメラと照明・書き出しだけを出します">シンプル</button><button data-mode="pro" hidden title="シーンの一覧・選んだ物・人物の設定と、メッシュの点の編集・パスでの形作りも出します">プロ</button>
      <button data-c="tlon" hidden title="時間に沿って動きを付けるタイムラインを表示します">⏱ タイムライン</button>
      <button data-c="game" hidden title="今のシーンを、ComfyUI なしで動くゲームの窓で開きます。人物をゲームパッドやキーボードで動かして、動きを記録・保存できます(保存した動きは「📂 動きを取り込む」で使えます)">🕹 ゲーム</button>
      <span class="sp"></span>
      <button data-c="undo" title="元に戻す(Ctrl+Z)" disabled>↶ 元に戻す</button>
      <button data-c="redo" title="やり直す(Ctrl+Y)" disabled>↷ やり直す</button>
      <button data-c="hsave" title="今のシーンを一時保存します(Ctrl+S)。🕘 履歴から開き直せます">📌 一時保存</button>
      ${ck("hist.models", "モデルも保存する", false, "📌 一時保存に、使っている 3D ファイル・VRM(自分で入れたもの・素材)も一緒に入れます。あとでモデルを直しても、このシーンは保存したときのモデルのまま開きます。保存するデータは重くなります(自動保存には入れません)")}
      <button data-c="hist" title="一時保存・自動保存したシーンを開き直します">🕘 履歴</button>
      <button data-c="close">閉じる</button></div>
    <div class="main">
      <div class="vcol">
        <div class="vp" data-c="vp"><canvas></canvas><div class="frame" data-c="frame"><span></span></div><div class="boxsel" data-c="boxsel"></div><div class="bxh" data-c="bxh" title="角をドラッグすると、形を変えずに全体を拡大・縮小します"><i></i><i></i><i></i><i></i></div>
          <div class="chip" data-c="chip"><span></span><button data-c="desel" title="選択を外します(Esc)">✕ 選択を外す</button></div>
          <div class="ftb" data-c="ftb">
            <button data-tool="translate" title="動かす(G)">✥</button><button data-tool="rotate" title="回す(R)">⟳</button><button data-tool="scale" title="大きさ(S)">⤢</button>
            <button data-c="dup" title="複製(Ctrl+D)">⧉</button><button data-c="hide" title="隠す(H)">👁</button><button data-c="del" title="削除(Delete)">🗑</button><button data-c="fit" title="選んだ物にカメラを合わせます(F)">🎯</button></div>
          <div class="brushc" data-c="brushc"></div><svg class="lasso" data-c="lasso"><path></path></svg>
          <div class="empty" data-c="empty"><div><b>メニューの「配置」から人物や物を置きます</b>3D ファイル(GLB・glTF・OBJ・STL)はここへドラッグ&ドロップでも読み込めます。</div></div>
          <div class="vhint" data-c="vhint"></div><div class="busy"></div></div>
        <div class="tl" data-c="tl">
          <div class="row">
            <button data-c="tlplay" title="再生・停止(Space)">▶ 再生</button>
            <button data-c="tlfirst" title="最初のフレームへ">⏮</button><button data-c="tlprev" title="前のキーへ">◀◆</button><button data-c="tlnext" title="次のキーへ">◆▶</button>
            <label class="ck" title="今のフレーム">フレーム <input type="number" data-k="tl.f" min="0" step="1" value="0"></label>
            <label class="ck">長さ <input type="number" data-k="tl.len" min="2" max="6000" step="1" value="120"></label>
            <label class="ck">fps <input type="number" data-k="tl.fps" min="1" max="60" step="1" value="30"></label>
            ${sel("tl.ease", [["smooth", "なめらか"], ["linear", "一定の速さ"], ["step", "切り替え"]], "smooth")}
          </div>
          <div class="row"><b style="color:var(--tl-cam)">🎥 カメラ</b><button data-c="camkey" title="タイムラインの今のフレームに、今のカメラの位置・向き・視野角をキーとして入れます。キーが 2 つ以上あると、再生や動画の書き出しでカメラが動きます"><span style="color:var(--tl-cam)">◆</span> カメラのキー</button><button data-c="camkeydel" title="今のフレームのカメラのキーを消します">◇ カメラのキーを消す</button><button data-c="camkeyclr" title="カメラのキーをすべて消します(カメラは今の位置のままになります)">カメラのキーをすべて消す</button><span class="note" data-c="camkeyn"></span></div>
          <div class="row">
            <button data-c="tlkey" title="選んだ物(人物はポーズも)の今の状態を、今のフレームにキーとして記録します(K)">◆ キーを打つ</button>
            <button data-c="tldel" title="選んだ物の、今のフレームのキーを消します">◇ キーを消す</button>
            <button data-c="tlcopy" title="選んだ物の、今のフレームの状態(人物はポーズも)をコピーします">⧉ コピー</button>
            <button data-c="tlpaste" title="コピーした状態を、選んだ物の今のフレームに貼り付けてキーにします。別の人物に貼るときはポーズだけを写します">📋 貼り付け</button>
            <label class="ck" title="この範囲のキーをまとめてコピーします">範囲 <input type="number" data-k="tl.r0" min="0" step="1" value="0"> 〜 <input type="number" data-k="tl.r1" min="0" step="1" value="30"></label>
            <button data-c="tlcopyr" title="範囲のキーをまとめてコピーします。貼り付けると今のフレームから同じ間隔で並べます">範囲をコピー</button>
            ${ck("tl.auto", "動かしたら自動でキーを打つ", false)}
            ${ck("tl.autophys", "再生中に重力・くっつきを自動で計算(重くなります)", false, "再生しているあいだ、重力で動く物とくっつけた点を毎コマ計算します。物や人物が多いと動作が重くなります")}
            <button data-c="physbake" title="今のフレームから最後まで、重力・くっつきの動きを計算して、キーにします(計算の間は少し待ちます)">⏺ 重力・くっつきをキーにする</button>
            <span class="sp"></span>
          </div>
          <div class="row">
            <span class="ck" title="キーをクリックで選ぶ・Shift+クリックで追加・空いた所をドラッグで囲んで選ぶ・選んだキーをドラッグで動かす(Alt+ドラッグで複製)">選んだキー</span>
            <button data-c="tlkcopy" title="選んだキーをコピーします(Ctrl+C)。キーを選んでいないときは、選んだ物の今のフレームの状態をコピーします">⧉ コピー</button>
            <button data-c="tlkpaste" title="コピーしたキーを、今のフレームから同じ間隔で貼り付けます(Ctrl+V)">📋 貼り付け</button>
            <button data-c="tlkflip" title="人物のポーズの左右を入れ替えて貼り付けます(Ctrl+Shift+V)。歩く動きの反対側の足などに使います">⇋ 左右反転で貼り付け</button>
            <button data-c="tlkdup" title="選んだキーを、今のフレームから複製します(Shift+D)">⧉ 複製</button>
            <button data-c="tlkdel" title="選んだキーを消します(Delete)">✕ 消す</button>
            <label class="ck" title="選んだキーから次のキーまでの動き方。「全体の設定」は上の動き方を使います">補間 ${sel("tl.ip", [["", "全体の設定"], ["smooth", "なめらか"], ["linear", "一定の速さ"], ["step", "切り替え"], ["in", "だんだん速く"], ["out", "だんだん遅く"]], "")}</label>
            <label class="ck" title="今のフレームを中心に、選んだキーの間隔を伸ばす・縮めます(%)。200 で 2 倍の長さ、50 で半分">間隔 <input type="number" data-k="tl.sc" min="10" max="1000" step="10" value="100"></label>
            <button data-c="tlkscale" title="選んだキーの間隔を、左の % に変えます">伸ばす・縮める</button>
            <button data-c="tlkrev" title="選んだキーの順番を逆にして、その部分を逆再生の動きにします">⇄ 時間を逆に</button>
            ${ck("tl.loop", "範囲だけくり返す", false, "再生するとき、「範囲」の中だけをくり返します")}
            <button data-c="tlview" title="タイムラインの表示を全体に戻します(Home)。ホイールで拡大・縮小、Shift+ホイールで左右に動かせます">全体を表示</button>
          </div>
          <div class="row">
            <label class="ck" title="くり返しの運動の動きを、選んだ人物に今のフレームから入れます">モーション ${sel("mo.id", D.MOTIONS.map(([id, n]) => [id, n]), "bridge")}</label>
            <label class="ck" title="動きの大きさ(腰を上げる高さ・体を倒す角度・弾む深さなど)。100 がふつう">度合い <input type="number" data-k="mo.amt" min="10" max="150" step="5" value="100"></label>
            <label class="ck">回数 <input type="number" data-k="mo.reps" min="1" max="50" step="1" value="3"></label>
            <label class="ck" title="1 回の動きにかけるフレーム数。小さいほど速く動きます">1 回のフレーム数 <input type="number" data-k="mo.len" min="6" max="600" step="1" value="40"></label>
            <label class="ck" title="いちばん動いた所で止めるフレーム数">止める <input type="number" data-k="mo.hold" min="0" max="300" step="1" value="0"></label>
            <span data-c="mopar" style="display:contents"></span>
            <label class="ck" title="モーションで動かす体の範囲です。範囲の外は今のポーズのままです">動かす範囲 <select data-k="mo.scope">${[["all", "全身"], ["upper", "上半身だけ"], ["lower", "下半身だけ"]].map(([v, l]) => `<option value="${v}" ${(st.mo.scope || "all") === v ? "selected" : ""}>${esc(T(l))}</option>`).join("")}</select></label>
            ${ck("mo.stay", "位置を移動しない", !!st.mo.stay, "ポーズ・モーションで、人物の立っている位置(腰の前後・左右の位置)を今のまま変えません")}
            ${ck("mo.extra", "使う物も一緒に置く", st.mo.extra, "バランスボール・ヨガマットなど、モーションで使う物も置きます。切ると、人物の動きだけを入れます")}
            <button data-c="moadd" title="選んだ人物に、今のフレームからモーションのキーを入れます">＋ モーションを入れる</button>
            <button data-c="motload" title="ゲームで記録した動き(.ccamotion.json)を、選んだ人物に今のフレームから入れます">📂 動きを取り込む</button>
          </div>
          <canvas data-c="tlcv"></canvas></div>
      </div>
      <div class="side">
        <section data-sec="add"><h4>配置 <label class="ck alw" title="一覧に、モデルの絵(サムネイル)を出します。出さないときは、名前を長めに表示します(サムネイルを作らないので軽くなります)"><input type="checkbox" data-c="vthumb"> <span>サムネイルを表示</span></label></h4>
          <div class="row"><button data-c="vrmpick" title="パソコンのモデルのファイルを選んで読み込みます(input/3d にコピーされます)。VRM は人物として置きます">📂 モデルを読み込む</button><button data-c="threfresh" title="モデルのフォルダ・output・input の中身を読み直して、足したモデルを一覧に出し、消したモデルを一覧から外します">🔄 更新</button><button data-at="file" title="input・output のフォルダにあるモデルの一覧を開いて、選んで取り込みます">ライブラリから取り込む</button><button data-c="apkcca" title="追加データ(CCA のシーン用のモデル)をダウンロードします">追加データ(CCAオリジナル)をDL</button><button data-c="apkfree" title="追加データ(ほかの人物と 3D の素材)をダウンロードします">追加データ(無料素材)をDL</button></div>
          <div data-c="apkprog" hidden><progress max="100" style="width:100%"></progress><div class="note" data-c="apkprogt"></div></div>
          <div class="note">${esc(T("読み込めるフォーマット: VRM・GLB・glTF・OBJ・STL・FBX(付属の .bin・.mtl・画像 png / jpg / webp / tga も一緒に選べます)"))}</div>
          <div class="tabs" data-c="atabs"><button data-at="person">人物</button><button data-at="scene">シーン テンプレート</button><button data-at="lib">オブジェクト</button></div>
          <div data-ap="person"><div data-c="apk"></div><div class="thg" data-c="vrmg"></div>
            <div class="note">VRM の人型モデルを置きます。「人物」で体格・表情・パーツの色・小物、「ポーズ」で姿勢を変えられます。output・input フォルダにある VRM もここに出ます。</div></div>
          <div data-ap="lib" hidden><div class="row"><select data-k="libCat"><option value="all">${esc(T("すべて"))}</option><optgroup label="${esc(T("組み込み"))}">${LIB_CATS.map(([k, n]) => `<option value="${k}"${k === "basic" ? " selected" : ""}>${esc(n)}</option>`).join("")}</optgroup><optgroup label="${esc(T("素材"))}" data-c="libcata">${ASSET_CATS.map(([k, n]) => `<option value="${k}">${esc(n.replace(/^素材: /, ""))}</option>`).join("")}</optgroup></select><input type="search" data-k="libQ" placeholder="名前で探す"></div><div class="row"><button data-c="objpick" title="${esc(T("パソコンの 3D のファイル(VRM・GLB・glTF・OBJ・STL・FBX)を選んで、物として置きます。VRM も人物ではなく物として置きます"))}">📂 ${esc(T("ファイルから読み込む"))}</button></div><div class="thg" data-c="libg"></div></div>
          <div data-ap="file" hidden>
            <div class="row"><select data-c="flist"></select><button data-c="fadd" title="選んだファイルをシーンに置きます">置く</button><button data-c="fref" title="一覧を読み直します">🔄</button></div>
            <div class="note">output・input フォルダにある GLB・glTF・OBJ・STL・VRM・FBX を表示します(TRELLIS.2 などで作った 3D もここに出ます)。新しい順です。VRM は人物として置きます。</div></div>
            <!-- Unity の素材の読み込みは、いったん外しています(使いにくいため)
            <h5>Unity の素材</h5>
            <div class="row"><button data-c="unipick" title="VRChat などの Unity の素材(.unitypackage、または .anim・.controller・.fbx と模様の画像)を選びます。人型の動き(.anim)は人物の動きに、FBX は 3D の物にできます">📦 Unity の素材を取り込む</button></div>
            <div data-c="unilist"></div>
            <div class="note">人型(Humanoid)の動きは、選んだ人物に今のフレームからキーとして入れます。表情や服の出し入れ・耳の向きの動き(🎭)は、「人物の表情に」でこちらの人物の表情に近い形で当てるか、「モデルに当てる」で、Unity の素材から置いたそのモデル(同じ名前の部品があるもの)にそのまま当てます。素材の利用規約を守って使ってください。</div></div>
            -->
          <div data-ap="scene" hidden><div data-c="apks"></div><label class="ck" title="チェックすると、ひな形を選んでも今いる人物はそのまま残し、ひな形の人物は置きません"><input type="checkbox" data-k="keepppl"> <span>人物は入れ替えない</span></label><div class="thg" data-c="sceneg"></div><h5 data-c="sceneah" hidden>素材のシーン</h5><div class="thg" data-c="sceneg2"></div><div class="note">ひな形を選ぶと、今のシーンを置き換えます(元に戻すで戻せます)。</div></div>
          <div class="row"><span data-c="open3d" role="link" tabindex="0" style="text-decoration:underline;cursor:pointer" title="${esc(T("取り込んだデータを入れるフォルダ(input/3d)を開きます"))}">${esc(T("取り込んだデータのフォルダの場所を開く"))}⤴︎</span></div>
        </section>
        <section data-sec="scene" data-pro><h4>シーン</h4>
          <div class="lylist" data-c="layers"></div>
          <div class="row"><button data-c="lup" title="一覧で上へ">⬆</button><button data-c="ldown" title="一覧で下へ">⬇</button><button data-c="ldup" title="複製(Ctrl+D)">⧉ 複製</button><button data-c="ldel" title="削除(Delete)">🗑 削除</button>
            <button data-c="lclear" title="シーンの物をすべて消します">すべて消す</button></div>
          <div class="row"><button data-c="lgroup" title="Shift+クリックで選んだ物を 1 つのグループにします。グループの物は、クリックでまとめて選ばれ、一緒に動きます(Ctrl+G)">▣ グループにする</button><button data-c="lungroup" title="選んだ物のグループを解きます(Ctrl+Alt+G)">グループを解く</button></div>
          <div class="note">Shift+クリックで複数選べます(もう一度で外す)。グループの中の 1 つだけを選ぶときは Alt+クリック</div>
          ${ck("lt.grid", "床の格子を表示", true)}
        </section>
        <section data-sec="obj" data-pro><h4>オブジェクト</h4><div data-c="objp"></div></section>
        <section data-sec="fix" data-pro><h4>3D を整える</h4><div data-c="fixp"></div></section>
        <section data-sec="proj" data-pro><h4>4面図を投影</h4><div data-c="projp"></div></section>
        <section data-sec="rig" data-pro><h4>オートリグ(人物化)</h4><div data-c="rigp"></div></section>
        <section data-sec="npr" data-pro><h4>アニメ調(NPR)</h4><div data-c="nprp"></div></section>
        <section data-sec="person" data-pro><h4>人物</h4><div data-c="personp"></div></section>
        <section data-sec="look"><h4>見た目</h4><div data-c="lookp"></div></section>
        <section data-sec="pose"><h4>ポーズ <label class="ck alw" title="編集画面を開いたときに、この欄を開いた状態にします(中の一覧の読み込みもすぐ始まります)"><input type="checkbox" data-alw="pose"> <span>常に開く</span></label></h4><div data-c="posep"></div></section>
        <section data-sec="ops"><h4>操作</h4><div data-c="opsp"></div></section>
        ${SWAY_UI ? `<section data-sec="sway" data-pro><h4>ボーンの揺れと衝突</h4><div data-c="swayp"></div></section>` : ""}
        <section data-sec="mesh" data-pro><h4>メッシュ編集</h4><div data-c="meshp"></div></section>
        <section data-sec="path" data-pro><h4>玩具箱</h4><div class="row"><button data-c="toyfx" title="人物に、ぬれ・ペンキ・ケチャップ・生クリームを付けます">ぬれ・よごれ</button><button data-c="aero" title="選んだ人物に、くり返しの体操をさせます">体操</button></div><div data-c="toyfxp"></div><div data-c="aerop"></div><div data-c="pathp"></div></section>
        <section data-sec="camera"><h4>カメラ・照明</h4>
          <div class="row"><button data-cam="front">正面</button><button data-cam="back">後ろ</button><button data-cam="right">右</button><button data-cam="left">左</button>
            <button data-cam="top">真上</button><button data-cam="low" title="下から見上げる">あおり</button><button data-cam="high" title="上から見下ろす">俯瞰</button></div>
          <div class="row"><button data-c="fit" title="選んだ物(なければ全体)が収まるようにします(F)">選んだ物に合わせる</button><button data-c="fitall">全体を表示</button></div>
          ${rg("cam.az", "水平の角度", -180, 180, 1, 0)}${rg("cam.el", "上下の角度", -89, 89, 1, 10)}${rg("cam.dist", "距離", 0.2, 60, 0.05, 4)}${rg("cam.fov", "視野角", 10, 100, 1, 40, "小さいほど望遠、大きいほど広角になります")}
          <div class="note">ホイールのボタンのドラッグで回転・右ドラッグで移動・ホイールで拡大縮小。上の「左クリックで回転」にチェックを入れると、左ドラッグでも回せます。</div>
          <h5>背景(空と地面)</h5>
          ${fl("空", sel("lt.sky", SKIES, ""))}${fl("地面", sel("lt.ground", GROUNDS, ""))}
          <div class="note">空を選ぶと、照明もその時間帯に合わせます(あとから下で変えられます)。空と地面は画像の書き出しにも写ります。</div>
          <h5>照明</h5>
          <div class="row">${LIGHTS.map(([k, n]) => `<button data-lp="${k}" title="${esc(T("照明を「{0}」に合わせます", T(n)))}">${esc(T(n))}</button>`).join("")}</div>
          ${rg("lt.az", "光の向き", -180, 180, 1, 35)}${rg("lt.el", "光の高さ", 5, 90, 1, 55)}${rg("lt.sun", "光の強さ", 0, 6, 0.05, 2.4)}${fl("光の色", col("lt.sunC", "#ffffff"))}
          ${rg("lt.amb", "周りの明るさ", 0, 3, 0.05, 1)}${fl("周りの光の色", col("lt.ambC", "#ffffff"))}
          ${rg("lt.fill", "人物を照らす光", 0, 3, 0.05, 0, "カメラの側から人物を照らします。夜や暗い部屋で、顔が暗くなりすぎるときに上げます")}
          <h5>照明を置く</h5>
          <div class="row">${Object.keys(LIGHT_DEF).filter((k) => LIB_MAP.has(k)).map((k) => [k, LIB_MAP.get(k)[2]]).map(([k, n]) => `<button data-lib="${k}" title="${esc(T(LIGHT_DEF[k]?.mark ? "光だけを置きます。目印は画面にだけ出て、書き出した画像には写りません" : "光る照明器具を置きます"))}">＋ ${esc(T(n))}</button>`).join("")}</div>
          <div data-c="ltobj"></div>
        </section>
        <section data-sec="out"><h4>書き出し</h4>
          <div class="row"><button data-ow="image" title="見たままの画像、またはポーズの画像にします">画像</button><button data-ow="video" hidden title="タイムラインを動画(WebM)にします">動画</button><button data-ow="model" title="見えている物を 3D ファイルにします">3D ファイル</button><button data-ow="vrm" title="選んでいる人物を、今の見た目のまま VRM ファイルにします">VRM</button></div>
          <div class="row" data-for="image:image image:pose video"><button data-ok="image" title="見たままの画像にします">見たまま</button><button data-ok="pose" title="人物の骨格を、ControlNet などで使える OpenPose 形式にします">ポーズ(OpenPose)</button></div>
          <div data-c="ohands">
            <div class="row">${ck("out.hands", "手の指も描く", st.out.hands !== false)}${ck("out.face", "顔の点も描く", !!st.out.face, "目・まゆ・鼻・口・あごの 70 点を白い点で描きます(ControlNet の openpose_full・openpose_face 用)")}</div>
            <canvas class="opv" data-c="opv" title="${esc(T("書き出す OpenPose 画像の見本です(書き出す範囲の枠の中)"))}"></canvas>
            <div class="note">ControlNet(OpenPose)の入力に使う画像です。「入力画像1に使う」で、そのまま生成パネルへ渡せます。</div>
          </div>
          <div data-for="image:image image:pose video">
          ${fl("大きさ", `<select data-c="osize"><option value="">(大きさを選ぶ)</option>${SIZES.map(([w, h]) => `<option value="${w}x${h}">${w}×${h}</option>`).join("")}</select>`)}
          <div class="g3" style="grid-template-columns:1fr 1fr"><label>幅<input type="number" data-k="out.w" min="64" max="4096" step="8" value="1024"></label><label>高さ<input type="number" data-k="out.h" min="64" max="4096" step="8" value="1024"></label></div>
          ${fl("背景", `<select data-k="out.bg"><option value="transparent">透明</option><option value="white">白</option><option value="black">黒</option><option value="color">色を選ぶ</option></select>`)}
          <div data-c="obgc">${fl("背景の色", col("out.color", "#ffffff"))}</div>
          ${ck("out.frame", "書き出す範囲の枠を表示", true)}
          </div>
          <div data-for="image:image image:pose video model">${fl("ファイル名", `<input type="text" data-k="out.name" placeholder="空なら 3d・pose">`)}</div>
          <div data-for="model">${fl("形式", sel("out.fmt", [["glb", "GLB"], ["obj", "OBJ"], ["stl", "STL"]], "glb"))}
          <div class="note">GLB は色や形をそのまま保存できます。OBJ・STL は形だけです(STL は 3D プリンター向け)。</div></div>
          <div class="note" data-for="vrm">VRM の人物を選んでから押してください。作者・利用条件は元のモデルのものを引き継ぎます。</div>
          <div class="row">
            <button class="pri" data-c="save" data-for="image:image" title="「書き出し」の設定で画像にして、生成パネルの「保存先」と同じフォルダ(output の中)に保存します">💾 output に保存</button>
            <button class="pri" data-c="opsave" data-for="image:pose" title="OpenPose の画像(PNG)を、生成パネルの「保存先」と同じフォルダ(output の中)に保存します">💾 output に保存</button>
            <button class="pri" data-c="tlsave" data-for="video" title="タイムラインを「書き出し」の大きさ・背景で動画(WebM)にして、output に保存します">💾 output に保存</button>
            <button class="pri" data-c="m3save" data-for="model" title="見えている物を 3D ファイルにして output に保存します">💾 output に保存</button>
            <button data-c="download" data-for="image:image" title="「書き出し」の設定で画像にして、パソコンにダウンロードします">⬇ ダウンロード</button>
            <button data-c="opdl" data-for="image:pose" title="OpenPose の画像(PNG)をダウンロードします">⬇ PNG</button>
            <button data-c="opjson" data-for="image:pose" title="点の位置を OpenPose 形式の JSON でダウンロードします(OpenPose エディターなどで読み込めます)">⬇ JSON</button>
            <button data-c="tldl" data-for="video" title="タイムラインを動画(WebM)にして、パソコンにダウンロードします">⬇ ダウンロード</button>
            <button data-c="m3dl" data-for="model" title="見えている物を 3D ファイルにしてダウンロードします">⬇ ダウンロード</button>
            <button class="pri" data-c="xvrm" data-for="vrm" title="選んでいる人物を、今の見た目(体格・色・目・パーツ)のまま VRM ファイルにして、ダウンロードします">⬇ ダウンロード</button>
            <button data-c="copyimg" data-for="image:image image:pose" title="「書き出し」の設定で画像にして、クリップボードにコピーします(PNG)">📝クリップボードにコピー</button>
            <button data-c="use" data-for="image:image image:pose" title="画像にして保存してから、入力画像1にします">入力画像1に使う</button>
          </div>
        </section>
        <div class="row secbar" data-c="secbar"></div>
      </div>
    </div></div>`;
  document.body.appendChild(ui);
  enhanceNotes(ui);
  sideSplitter($(".main"), "model3d", $(".side"));
  sectionEditBar($('[data-c="secbar"]'), [setupSections($(".side"), { name: "model3d", foldDefault: true, onChange: () => renderSide() })], { main: $(".main"), name: "model3d" });
  const fixHost = { get THREE() { return THREE; }, D, refill, esc, rg, ck, fl, sel, col, setBox, selObj, box: (k) => $(`[data-c="${k}"]`), panel: () => $(".main") || ui, objs: () => st.objs, alive: (o) => st.objs.includes(o), meshesOf, lsGet, lsSet, pushUndo, gesture, applyMats, touch, need, notify: (m, k) => ctx.notify(T(m), k), swapNode, renderer: () => g.renderer,
    // 絵を画像編集で開き、「適用」や保存をしたら put(canvas) に渡す
    editImage: async (cv, name, put, hist = "", opt = {}) => {
      if (!ctx?.editImage || !ctx?.upload) throw new Error(T("画像編集を開けませんでした"));
      const b = await new Promise((ok) => cv.toBlob(ok, "image/png")), v = await ctx.upload(new File([b], name, { type: "image/png" })), back = async (url, h) => { const im = new Image(); im.src = url; await im.decode(); const c = document.createElement("canvas"); c.width = im.naturalWidth; c.height = im.naturalHeight; c.getContext("2d").drawImage(im, 0, 0); await put(c, h); };
      ctx.editImage(v, (info) => back(api.apiURL(`/view?${new URLSearchParams({ filename: info.filename, subfolder: info.subfolder || "", type: info.type || "output" })}`), "").catch((e) => ctx.notify(e.message, "error")), Object.assign(async (blob, h) => { const u = URL.createObjectURL(blob); try { await back(u, h); } finally { URL.revokeObjectURL(u); } }, { label: opt.label || "4面図に適用" }), hist, opt.guide || null);
    },
    openTexture, putLayers, matCopy, genViews: () => ctx?.genViews?.() || [], shapeKey: (o) => meshesOf(o).map((m) => { const q = baseGeo(m); return q.uuid + (q.attributes.position?.version ?? "") + (q.index?.version ?? ""); }).join() + (o.matp?.tex ? JSON.stringify(Object.keys(o.matp.tex)) : ""),
    paintSizes: (o, mats) => mats.map((m) => { const t = m.map?.image, w = t?.width || t?.naturalWidth || 0, h = t?.height || t?.naturalHeight || 0; return w && h ? [w, h] : m.isMeshStandardMaterial ? [1024, 1024] : null; }) };
  // オートリグで作った VRM を input/3d に入れて、人物として置く
  Object.assign(fixHost, { g, vp: () => $('[data-c="vp"]'), busy: () => texOpen() || !!st.edit || $(".busy").classList.contains("on"), fitTo, setCam, camAngles, dlBlob, hideObj: (x) => { x.hidden = true; x.node.visible = false; renderLayers(); need(); },
    // 人物の中身(モデル)だけを入れ替える。ポーズ・場所・表情などの設定はそのまま
    swapVrm: async (o, file) => { const fd = new FormData(); fd.append("file", file, file.name); const r = await api.fetchApi("/cca_generator/model3d/upload", { method: "POST", body: fd }), j = await r.json().catch(() => ({})); if (!r.ok || !j.ok) throw new Error(j.error || `${r.status}`); await loadModelB(j.value, async () => {}); D.takeRawDone(j.value)?.(); if (!st.objs.includes(o)) return; pushUndo(); o.spec = D.dollDefaults(o.spec.sex, false, j.value); refill(o); /* 新しいモデルは部品・服・尻尾を含んでいるので、前の設定は当て直さない */ selectObj(o.id); touch(); refreshFiles(); },
    applyPose: (id) => applyPose1(id),
    placeVrm: async (file) => { const fd = new FormData(); fd.append("file", file, file.name); const r = await api.fetchApi("/cca_generator/model3d/upload", { method: "POST", body: fd }), j = await r.json().catch(() => ({})); if (!r.ok || !j.ok) throw new Error(j.error || `${r.status}`); const n = st.objs.length; await addVrm(j.value); if (st.objs.length === n) throw new Error(T("読み込めませんでした")); refreshFiles(); } });
  fixH = fixHost; initFix(fixHost); initProj(fixHost); initRig(fixHost); fixHost.hd = () => refreshHd();
  bindUi();
  renderMoPar();
}

// ---------------------------------------------------------------- 3D の準備
async function init3d() {
  if (g.renderer) return;
  const L = await loadThree();
  THREE = L.three;
  initDraw(THREE);
  D.initDolls({ GLTFLoader: L.GLTFLoader, VRMLoaderPlugin: L.VRM.VRMLoaderPlugin, VRMUtils: L.VRM.VRMUtils, VRMSpringBoneManager: L.VRM.VRMSpringBoneManager, VRMSpringBoneJoint: L.VRM.VRMSpringBoneJoint, VRMSpringBoneCollider: L.VRM.VRMSpringBoneCollider, VRMSpringBoneColliderShapeSphere: L.VRM.VRMSpringBoneColliderShapeSphere, VRMSpringBoneColliderShapeCapsule: L.VRM.VRMSpringBoneColliderShapeCapsule, MToonMaterial: L.VRM.MToonMaterial, SU: L.SU });
  initLibGlb(L.GLTFLoader); ensureLibGlb("exmat"); ensureLibGlb("exball");
  D.setModelFileUrl((v) => valueUrl(v).url);
  D.setPartTexRefresh(() => { for (const o of st.objs) if (o.kind === "doll" && Object.values(o.spec.parts || {}).some((x) => x?.ti)) refillSoon(o, false); });
  D.setInnerUrl((f) => ASSET_BASE + String(f).split("/").map(encodeURIComponent).join("/"));
  // 素材の小物: 読み込めたら、それを付けている人物を作り直す
  D.setAccAssets((f) => (String(f).startsWith("@up:") ? D.modelFileUrl(String(f).slice(4)) : ASSET_BASE + String(f).split("/").map(encodeURIComponent).join("/")), (file, er) => {
    if (file) { notify(T("小物の元になるモデルを読み込めませんでした: {0}(3D 追加パックの assets3d/{0} があるか確認してください)", file) + (er?.message ? ` (${er.message})` : ""), "error"); return; } for (const o of st.objs) if (o.kind === "doll" && o.spec.acc?.some((a) => String(a.id).startsWith("asset:") || /^(plush|catears|ahoge|dogears|foxears|ribbon_side|bunnyears|lopears|bunnytail)$/.test(a.id))) refillSoon(o, false); if (st.dtab === "acc") requestAnimationFrame(renderPerson); },
    (f) => (st.assets?.items || []).find((x) => x.file === f)?.name || f.replace(/^.*\//, "").replace(/\.\w+$/, ""));
  g.L = L;
  const vp = $('[data-c="vp"]'), cv = vp.querySelector("canvas");
  const r = (g.renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, preserveDrawingBuffer: true, stencil: true, powerPreference: "high-performance" }));
  r.debug.checkShaderErrors = false;
  r.setPixelRatio(pixRatio());
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = true; // 影は、物や光が変わったときだけ描き直す(tick で指定)
  fastSkeleton(THREE);
  const sc = (g.scene = new THREE.Scene());
  g.cam = new THREE.PerspectiveCamera(st.cam.fov, 1, 0.01, 500);
  g.cam.position.set(0, 1.4, 4);
  g.world = new THREE.Group(); g.world.name = "world"; sc.add(g.world);
  g.hemi = new THREE.HemisphereLight(0xffffff, 0x6b6f78, 1); sc.add(g.hemi);
  g.sun = new THREE.DirectionalLight(0xffffff, 2.4); g.sun.castShadow = true; g.sun.shadow.mapSize.set(2048, 2048); g.sun.shadow.bias = -0.0004; g.sun.shadow.normalBias = 0.02;
  sc.add(g.sun, g.sun.target);
  // 人物を照らす光: カメラと一緒に動き、カメラの向いている方を照らす
  g.fill = new THREE.DirectionalLight(0xffffff, 0); g.fill.target.position.set(0, 0, -1); g.cam.add(g.fill, g.fill.target); sc.add(g.cam);
  g.ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.ShadowMaterial({ opacity: 0.28 }));
  g.ground.rotation.x = -Math.PI / 2; g.ground.receiveShadow = true; g.ground.userData.helper = "ground"; sc.add(g.ground);
  g.oc = new L.OrbitControls(g.cam, cv);
  g.oc.target.set(0, 0.9, 0); g.oc.screenSpacePanning = true; g.oc.update();
  g.oc.addEventListener("change", () => { needCam(); syncCamSoon(); });
  if (!g.redrawHook) { g.redrawHook = true; window.addEventListener("cca3d-redraw", () => { g.need = true; g.camOnly = false; }); }
  // 画面をずらす(右ドラッグ・中ドラッグ)ときは、つかんだ所(カーソルの下の物、なければ床)が手に付いて動くように、ずらす速さを合わせる。
  //  遠くを見ているときは回転が速くなりすぎないよう距離に応じて回転速度を抑える
  const viewHitDist = (ev) => {
    try {
      g.ray.setFromCamera(ndcOf(ev), g.cam);
      const hit = g.ray.intersectObjects(st.objs.filter((o) => !o.hidden).map((o) => o.node), true).find((x) => x.object.visible && !x.object.userData?.helper);
      if (hit) return hit.distance;
      const q = g.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
      if (q) return q.distanceTo(g.cam.position);
    } catch {}
    return 0;
  };
  cv.addEventListener("pointerdown", (e) => {
    const d = g.cam.position.distanceTo(g.oc.target);
    g.oc.rotateSpeed = d > 4 ? clamp(4 / d, 0.18, 1) : 1;
    if (!(e.button === 1 || e.button === 2 || (e.button === 0 && (e.shiftKey || e.ctrlKey || e.metaKey)))) { g.oc.panSpeed = 1; return; }
    const h = viewHitDist(e);
    g.oc.panSpeed = h > 0 && d > 1e-4 ? clamp(h / d, 0.25, 1) : 1;
  }, true);
  window.addEventListener("pointerup", () => { if (g.oc) { g.oc.rotateSpeed = 1; g.oc.panSpeed = 1; } });
  window.addEventListener("pointercancel", () => { if (g.oc) { g.oc.rotateSpeed = 1; g.oc.panSpeed = 1; } });
  // ホイール: 回転の中心(注視点)はそのままにして、カメラだけを注視点へ近づけ・遠ざけます。
  //  マウスの位置・物・奥行きには合わせません
  g.oc.enableZoom = false;
  cv.addEventListener("wheel", (e) => {
    if (!g.oc || !g.cam || !g.oc.enabled) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const T0 = g.oc.target, off = g.cam.position.clone().sub(T0), d = off.length();
    if (!(d > 0)) return;
    const k = clamp(d * Math.exp(clamp(e.deltaY, -240, 240) * 0.0012), 0.05, 300) / d;
    g.cam.position.copy(T0).addScaledVector(off, k);
    g.oc.update(); needCam();
  }, { capture: true, passive: false });
  g.TC = L.TransformControls; g.tc = new L.TransformControls(g.cam, cv);
  g.tc.setSize(0.9);
  g.tcH = g.tc.getHelper(); sc.add(g.tcH);
  g.tc.addEventListener("dragging-changed", (e) => { g.oc.enabled = !e.value; });
  { const h = $('[data-c="bxh"]'); h.addEventListener("pointerdown", (e) => { if (e.target.tagName === "I") bxhDown(e); }); h.addEventListener("pointermove", bxhMove); h.addEventListener("pointerup", bxhUp); h.addEventListener("pointercancel", bxhUp); }
  setupDraw();
  setupSkEdit();
  g.tc.addEventListener("mouseDown", tcDown);
  g.tc.addEventListener("objectChange", tcChange);
  g.tc.addEventListener("mouseUp", tcUp);
  g.tc.addEventListener("change", need);
  g.ray = new THREE.Raycaster();
  g.L2 = L; g.selBox = fatBox(); g.selBox.visible = false; sc.add(g.selBox);
  g.jm = new THREE.Group(); g.jm.renderOrder = 998; sc.add(g.jm);
  g.ikT = new THREE.Object3D(); sc.add(g.ikT);
  g.skT = new THREE.Object3D(); sc.add(g.skT);
  g.pivot = new THREE.Object3D(); sc.add(g.pivot);
  g.extra = new THREE.Group(); sc.add(g.extra);
  initNpr(THREE, sc, { need, worker: (op, d, o) => nprJob(op, d, o), renderer: () => g.renderer });
  colorsFromTheme();
  applyLight();
  bindViewport();
  new ResizeObserver(() => { resize(); }).observe(vp);
  resize();
  const loop = (t) => { g.raf = requestAnimationFrame(loop); tick(t); };
  g.raf = requestAnimationFrame(loop);
}
function colorsFromTheme() {
  const vp = $('[data-c="vp"]');
  const c = (k, d) => new THREE.Color(cssv(vp, k, d));
  g.col = { bg: c("--g3-bg", "#20242b"), grid: c("--g3-grid", "#4a5260"), grid2: c("--g3-grid2", "#2e343e"), sel: c("--g3-sel", "#4f8bff"), joint: c("--g3-joint", "#ffd24d"), ik: c("--g3-ik", "#3db4a6"),
    pt: c("--g3-pt", "#ff9f43"), ptsel: c("--g3-ptsel", "#ffd24d"), path: c("--g3-path", "#3db4a6"), dollA: cssv(vp, "--g3-dollA", "#dcd6e6"), dollB: cssv(vp, "--g3-dollB", "#b9cbe0"), thumb: cssv(vp, "--g3-thumb", "#2a2f37") };
  const key = [g.col.bg, g.col.grid, g.col.grid2, g.col.sel].map((x) => x.getHexString()).join();
  if (key === g.colKey) return;
  g.colKey = key;
  g.scene.background = g.col.bg;
  if (g.grid) { g.scene.remove(g.grid); g.grid.geometry.dispose(); }
  g.grid = new THREE.GridHelper(20, 40, g.col.grid, g.col.grid2); g.grid.userData.helper = "grid"; g.grid.visible = st.texBg ? st.texBg.grid : st.light.grid; g.scene.add(g.grid);
  g.selBox.material.color.copy(g.col.sel);
  need();
}
function resize() {
  const vp = $('[data-c="vp"]');
  const w = Math.max(1, vp.clientWidth), h = Math.max(1, vp.clientHeight);
  g.renderer.setSize(w, h, false);
  g.cam.aspect = w / h; g.cam.updateProjectionMatrix();
  g.vw = w; g.vh = h;
  placeFrame();
  need();
}
const need = () => { g.need = true; g.camOnly = false; g.linkDirty = true; g.pressDirty = true; };
// 塗っている間: 塗った所だけを絵に送り、人物の形は計算し直さない
// box = 描き直す範囲を返す関数(画面の px。返り値が null なら全体)。塗って変わった所だけを描き直す
const needPaint = (box = null) => { if (!g.need) { g.camOnly = true; g.need = true; g.pBox = box; g.pAll = !box; } else if (!box || g.pBox !== box) g.pAll = true; };
const PDIRTY = new Map(); let pPatch = null;
function paintMark(tx, x0, y0, x1, y1) {
  let L = PDIRTY.get(tx); if (!L) PDIRTY.set(tx, (L = []));
  for (const r of L) if (x0 <= r[2] && x1 >= r[0] && y0 <= r[3] && y1 >= r[1]) { r[0] = Math.min(r[0], x0); r[1] = Math.min(r[1], y0); r[2] = Math.max(r[2], x1); r[3] = Math.max(r[3], y1); return; }
  L.push([x0, y0, x1, y1]); if (L.length > 12) PDIRTY.set(tx, [[Math.min(...L.map((r) => r[0])), Math.min(...L.map((r) => r[1])), Math.max(...L.map((r) => r[2])), Math.max(...L.map((r) => r[3]))]]);
}
function paintFlush() {
  for (const [tx, L] of PDIRTY) {
    const c = tx.userData.cv, P = g.renderer.properties.get(tx); let sum = 0; for (const r of L) sum += (r[2] - r[0]) * (r[3] - r[1]);
    if (tx.flipY || !P.__webglTexture || P.__version !== tx.version || sum > c.width * c.height * 0.5) { tx.needsUpdate = true; continue; }
    pPatch ||= new THREE.CanvasTexture(document.createElement("canvas"));
    for (const r of L) {
      const x0 = Math.max(0, Math.floor(r[0])), y0 = Math.max(0, Math.floor(r[1])), w = Math.min(c.width, Math.ceil(r[2])) - x0, h = Math.min(c.height, Math.ceil(r[3])) - y0; if (w <= 0 || h <= 0) continue;
      const q = pPatch.image; if (q.width !== w) q.width = w; if (q.height !== h) q.height = h; const x = q.getContext("2d", { willReadFrequently: true }); x.globalCompositeOperation = "copy"; x.drawImage(c, x0, y0, w, h, 0, 0, w, h);
      try { g.renderer.copyTextureToTexture(pPatch, tx, null, new THREE.Vector2(x0, y0)); } catch { tx.needsUpdate = true; break; }
    }
  }
  PDIRTY.clear();
}
// 視点を動かしただけのとき: 影・くっつき・圧力は計算し直さない(物は動いていないので、見た目は変わらない)
const needCam = () => { if (!g.need) g.camOnly = true; g.need = true; g.pAll = true; };
let syncCamT = 0;
function syncCamSoon() { if (syncCamT) return; syncCamT = setTimeout(() => { syncCamT = 0; syncCam(); }, 90); }
// 骨の行列は、動いていないときは GPU へ送り直さない(スキンが多い人物で、視点を回すだけでも毎こま大量に送っていた)
function fastSkeleton(T) {
  const P = T.Skeleton?.prototype;
  if (!P || P.__ccaFast) return;
  const off = new T.Matrix4(), idm = new T.Matrix4();
  P.update = function () {
    if (T.Skeleton.ccaCamOnly && this.__ccaTex === this.boneTexture && this.__ccaTex) return;
    const bones = this.bones, inv = this.boneInverses, arr = this.boneMatrices, tex = this.boneTexture;
    let ch = false;
    for (let i = 0, n = bones.length; i < n; i++) {
      off.multiplyMatrices(bones[i] ? bones[i].matrixWorld : idm, inv[i]);
      const e = off.elements, o = i * 16;
      for (let k = 0; k < 16; k++) if (arr[o + k] !== e[k]) { arr[o + k] = e[k]; ch = true; }
    }
    if (tex !== null && (ch || this.__ccaTex !== tex)) { tex.needsUpdate = true; this.__ccaTex = tex; }
  };
  P.__ccaFast = true;
}
// 選んでいる揺れものを、3D の画面に赤い線と点で出す(メニューに欄が出ている間だけ)
  function showSpring() {
    const el = document.querySelector('#cca-3d input[data-x="sprg"]'), v = st.sprShow;
    const J = el && el.offsetParent && v && !st.sway?.open && !st.colw?.open ? D.springJoints(v.M, v.key) : [];
    if (!J.length) { if (g.sprMark?.visible) { g.sprMark.visible = false; g.need = true; g.pAll = true; } return; }
    if (!g.sprMark) {
      const geo = new THREE.BufferGeometry(), o = { color: 0xff2060, depthTest: false, transparent: true };
      g.sprMark = new THREE.Group(); g.sprMark.userData.helper = "spr";
      g.sprMark.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial(o)), new THREE.Points(geo, new THREE.PointsMaterial({ ...o, size: 7, sizeAttenuation: false })));
      for (const c of g.sprMark.children) { c.renderOrder = 999; c.frustumCulled = false; }
      g.scene.add(g.sprMark);
    }
    const P = [], a = new THREE.Vector3(), b = new THREE.Vector3();
    for (const j of J) {
      if (!j.bone) continue;
      j.bone.getWorldPosition(a);
      const c = j.child || j.bone.children[0];
      if (c) c.getWorldPosition(b); else b.copy(a);
      P.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
    g.sprMark.children[0].geometry.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    g.sprMark.visible = true; g.need = true; g.pAll = true;
  }
  function tick(t) {
    showSpring();
  if (!ui?.classList.contains("open") || (st.like && !g.vw)) return;
  const dt = Math.min(0.1, (t - (g.lastT || t)) / 1000);
  g.lastT = t;
  // 髪の細かい編集中(画面で根元・流れを動かす間)は軽くする: 揺れ(重力)を止め、ほかの物を隠し、影を作り直さず、解像度を下げる
  const lite = editLite();
  if (!lite && !texOpen()) { const ds = st.objs.filter((x) => x.kind === "doll" && !x.hidden && x !== st.edit?.o).map((x) => x.node); if (ds.length && D.tailFit(THREE, ds)) { g.need = true; g.camOnly = false; } }
  if (!g.vrmHold && !lite) for (const x of st.objs) if (x.kind === "doll" && !x.hidden && x !== st.edit?.o) { try { if (D.vrmTick(x.node, dt)) { g.need = true; g.camOnly = false; } } catch (e) { if (!x._tickErr) { x._tickErr = 1; console.warn("[CCA 3D]", e); } } }
  {
      const on = !!st.light.walk && !st.tl.play;
      if (on) g.walkPh = (g.walkPh || 0) + dt * 5 * (+st.light.walkS || 1);
      if (on || g.walking) {
        const A = D.POSE_MAP.get("walk")?.p;
        for (const o of st.objs) {
          if (o.kind !== "doll" || o.hidden || !A) continue;
          if (!on) { if (g.walkPose?.get(o)) D.applyPose(o.node, g.walkPose.get(o), THREE); continue; }
          (g.walkPose ||= new Map()).has(o) || g.walkPose.set(o, o.spec.pose && typeof o.spec.pose === "object" ? o.spec.pose : D.POSE_MAP.get(o.spec.pose || "apose")?.p || D.POSE_MAP.get("apose").p);
          walkStep(o, A, (1 + Math.sin(g.walkPh)) / 2, t);
          g.need = true; g.camOnly = false;
        }
        if (!on) { g.walkPose = null; g.walkKeys = null; }
        g.walking = on;
      }
    }
    if (st.tl.play) {
    st.tl.fpos = (st.tl.fpos ?? st.tl.f) + dt * st.tl.fps;
    const [r0, r1] = tlRange(), lo = st.tl.loop ? r0 : 0, hi = st.tl.loop ? Math.max(r0 + 1, r1) : st.tl.len;
    if (st.tl.fpos > hi || st.tl.fpos < lo) st.tl.fpos = lo;
    const f = Math.floor(st.tl.fpos);
    if (f !== st.tl.f) { st.tl.f = f; applyFrame(f); syncTl(); if (st.tl.autophys) { physTick(1 / st.tl.fps, true); g.linkDirty = true; } }
  }
  if (t - (g.themeT || 0) > 1500) { g.themeT = t; colorsFromTheme(); }
  if (g.opDirty && st.out.kind === "pose" && t - (g.opT || 0) > 250) { g.opT = t; g.opDirty = false; try { drawOpPreview(); } catch (e) { console.warn("[CCA 3D]", e); } }
  if (st.physOn && !lite) physTick(dt);
  if (!st.tl.on) { g.animT = (g.animT || 0) + dt; let any = false; for (const o of st.objs) if (o.anim?.clip && !o.hidden) { animAt(o, g.animT); any = true; } if (any) { g.need = true; g.camOnly = false; } }
  // 圧力: やわらかい物は、何かが動いたら、へこみを計算し直す
  //  計算に時間のかかる大きな 3D では、動かしている間の回数を減らして、画面が止まらないようにする(動きが止まったら、最後に必ず合わせる)
  if (g.pressDirty && t - (g.pressAt || 0) > (g.pressMs || 0) * 3) { g.pressDirty = false; const t0 = performance.now(); g.need = true; for (const o of st.objs) if (o.press?.on) { try { pressObject(THREE, o, st.objs); } catch (e) { console.warn("[CCA 3D] press", e); } } g.pressAt = t; g.pressMs = performance.now() - t0; }
  if (g.linkDirty) placeBase();
  if (g.linkDirty && st.links.length) { g.linkDirty = false; try { solveLinks(); } catch (e) { console.warn("[CCA 3D] links", e); } }
  // 視点を止めて少し経ったら、念のため影も含めて 1 回描き直す
  if (!g.need && g.camSettle && t - g.camSettle > 300) { g.camSettle = 0; g.need = true; g.camOnly = false; }
  if (!g.need) return;
  const camOnly = !!g.camOnly;
  g.camOnly = false; g.camSettle = camOnly ? t : 0;
  let pb = null; if (camOnly && !g.pAll && g.pBox) { try { pb = g.pBox(); } catch (e) { console.warn("[CCA 3D] paint", e); } } g.pBox = null; g.pAll = false;
  g.need = false; g.opDirty = true;
  try { updateOverlays(camOnly); } catch (e) { console.warn("[CCA 3D] overlays", e); }
  if (st.like) for (const x of [g.selBox, g.mBox, g.jm, g.tcH, g.links, g.sprMark]) if (x) x.visible = false;
  if (!camOnly && !lite) g.renderer.shadowMap.needsUpdate = true;
  if (PDIRTY.size) paintFlush();
  for (const o of st.objs) if (o.kind === "doll" && (o.matp?.npr || o.node.userData.nprWas)) { const on = !!o.matp?.npr?.on && st.edit?.o !== o && st.texO !== o; o.node.userData.nprWas = on; nprDoll(o, on); } // 人物のアニメ調: 作り直したあとも当て直す。編集・塗っている間は外す
  THREE.Skeleton.ccaCamOnly = camOnly;
  // 遠くから見るときは手前の限りを離して、重なった面のちらつきを防ぐ
  const nr = clamp(g.cam.position.distanceTo(g.oc.target) * 0.005, 0.01, 0.5);
  if (Math.abs(nr - g.cam.near) > g.cam.near * 0.1) { g.cam.near = nr; g.cam.updateProjectionMatrix(); }
  if (pb) { g.renderer.setScissor(pb[0], g.vh - pb[3], pb[2] - pb[0], pb[3] - pb[1]); g.renderer.setScissorTest(true); }
  try { g.renderer.render(g.scene, g.cam); } finally { THREE.Skeleton.ccaCamOnly = false; if (pb) g.renderer.setScissorTest(false); }
  try { placeFtb(); } catch (e) { console.warn("[CCA 3D] ftb", e); }
}
// 歩く: 足を出した形から、反対の足を出した形までを 5 つに分け、手が体に入らない形を、はじめに 1 回だけ計算して覚える。
// 毎こまは、覚えた形の間をつなぐだけにする(毎こま計算し直すと、とても重い)。体格・服を変えたときだけ作り直す
const WALK_N = 4;
function walkStep(o, A, w, t) {
  const m = (g.walkKeys ||= new Map()), root = o.node, J = root.userData.dj;
  let W = m.get(o);
  if (!W || t - W.t > 1000) {
    const sig = JSON.stringify(o.spec, (k, v) => (k === "pose" ? undefined : v)) + (root.userData.vm?.ver ?? "") + root.scale.x;
    if (W && W.sig === sig && W.J === J) W.t = t; else m.set(o, (W = { t, sig, J, K: null }));
  }
  if (!W.K) {
    W.K = [];
    for (let i = 0; i <= WALK_N; i++) {
      const u = i / WALK_N, P = {};
      for (const key of Object.keys(A)) {
        const other = key.replace(/(L|R)$/, (c) => (c === "L" ? "R" : "L")), x = A[key], y = A[other] ?? x;
        P[key] = Array.isArray(x) ? x.map((v, n) => v * u + (y[n] ?? v) * (1 - u)) : typeof x === "number" ? x * u + y * (1 - u) : x;
      }
      D.applyPose(root, P, THREE, { rest: false });
      W.K.push({ q: Object.values(J).map((j) => j.quaternion.clone()), p: J.hips.position.clone() });
    }
    W.L = Object.values(J);
  }
  const x = w * WALK_N, i = Math.min(WALK_N - 1, Math.floor(x)), a = W.K[i], b = W.K[i + 1], f = x - i;
  for (let k = 0; k < W.L.length; k++) W.L[k].quaternion.slerpQuaternions(a.q[k], b.q[k], f);
  J.hips.position.lerpVectors(a.p, b.p, f);
}
// 解像度を下げる: 3D 画面だけ解像度を半分にする(書き出しは別の描画なので影響しない)
function pixRatio() { const r = Math.min(2, window.devicePixelRatio || 1); return texOpen() ? (st.low || g.navLow ? Math.min(1, r) : r) : st.low ? 0.5 : r; }
function applyLow() {
  const r = g.renderer;
  if (!r) return;
  r.setPixelRatio(g.liteOn ? Math.min(1, pixRatio()) : pixRatio());
  need();
}
// 髪の細かい編集中の軽い表示: 入るときに切り替え、出るときに元に戻す(物の「隠す」の設定は変えず、画面の表示だけ一時的に消す)
function editLite() {
  const on = st.draw === "phflow" || st.draw === "phroot", r = g.renderer;
  if (on === !!g.liteOn) return on;
  g.liteOn = on;
  if (on) {
    const sel = selObj(); g.liteHid = [];
    for (const x of st.objs) if (x !== sel && x.node?.visible) { x.node.visible = false; g.liteHid.push(x); }
    r.setPixelRatio(Math.min(1, pixRatio())); r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = true;
  } else {
    for (const x of g.liteHid || []) if (st.objs.includes(x) && !x.hidden) x.node.visible = true;
    g.liteHid = null; r.setPixelRatio(pixRatio()); r.shadowMap.needsUpdate = true;
  }
  need();
  return on;
}
function applyLight() {
  const L = st.light;
  const c = g.oc ? g.oc.target : new THREE.Vector3();
  const a = L.az * D2R, e = L.el * D2R, R = 12;
  g.sun.position.set(c.x + Math.sin(a) * Math.cos(e) * R, Math.sin(e) * R, c.z + Math.cos(a) * Math.cos(e) * R);
  g.sun.target.position.set(c.x, 0, c.z);
  g.sun.intensity = L.sun; g.hemi.intensity = L.amb;
  g.sun.color.set(L.sunC || "#ffffff"); g.hemi.color.set(L.ambC || "#ffffff"); g.hemi.groundColor.set(L.ambC || "#ffffff").multiplyScalar(0.42);
  g.fill.intensity = +L.fill || 0;
  // 空と地面: 種類が変わったときだけ作り直す。テクスチャの画面では、そこで選んだ背景を使う(照明は変えない)
  const B = st.texBg || { sky: L.sky || "", ground: L.ground || "", grid: !!L.grid };
  if ((g.sky?.userData.sky || "") !== B.sky) { disposeMesh(g.sky); g.sky = makeSky(THREE, B.sky); if (g.sky) g.scene.add(g.sky); }
  if ((g.gnd?.userData.groundKind || "") !== B.ground) { disposeMesh(g.gnd); g.gnd = makeGround(THREE, B.ground); if (g.gnd) g.scene.add(g.gnd); }
  aimSky(g.sky, L.az, L.el); skyFog(THREE, g.scene, g.sky, g.gnd);
  g.sun.castShadow = !!L.shadow; g.ground.visible = !!L.shadow && !g.gnd;
  if (g.grid) g.grid.visible = B.grid;
  fitShadow();
  need();
}
// 照明のおすすめ(昼・夕方・夜など)を当てて、欄の値も合わせる
function lightPreset(k, apply = true) {
  const p = LIGHTS.find((x) => x[0] === k)?.[2];
  if (!p) return;
  Object.assign(st.light, p);
  for (const el of $$('[data-k^="lt."]')) { const v = st.light[el.dataset.k.slice(3)]; if (v === undefined) continue; if (el.type === "checkbox") el.checked = !!v; else el.value = v; }
  if (apply) { lsSet("light", st.light); applyLight(); }
}
function fitShadow() {
  const b = visBox();
  const s = b.isEmpty() ? 4 : Math.max(2, b.getSize(new THREE.Vector3()).length() * 0.65);
  const c = g.sun.shadow.camera;
  c.left = -s; c.right = s; c.top = s; c.bottom = -s; c.near = 0.1; c.far = 40;
  g.sun.shadow.normalBias = clamp((2 * s / g.sun.shadow.mapSize.x) * 2, 0.003, 0.02); // 影の絵の 1 ますの大きさに合わせる(大きすぎると、帽子のつばのすぐ下の髪に影が落ちず、明るい帯が残る)
  c.updateProjectionMatrix();
}
function visBox(objs = null) {
  const b = new THREE.Box3();
  for (const o of objs || st.objs) if (!o.hidden && o.node.parent) b.union(o.kind === "doll" ? D.boxOf(THREE, o.node) : new THREE.Box3().setFromObject(o.node));
  return b;
}

// ---------------------------------------------------------------- 物の管理
function nameFor(kind, base) {
  const n = st.objs.filter((o) => o.kind === kind).length + 1;
  return kind === "doll" ? `${T("人物")} ${n}` : base;
}
function addObj(o, { select = true, place = true } = {}) {
  o.id ??= st.uid++;
  st.uid = Math.max(st.uid, o.id + 1);
  o.mats ||= {}; o.hidden ||= false; o.locked ||= false; o.parent ||= null;
  o.node.userData.oid = o.id;
  if (!o.node.parent) g.world.add(o.node);
  if (o.kind !== "doll") attachDraw(o.node, true); else setTimeout(() => D.prepHair(o.node), 1000);
  st.objs.push(o);
  if (place) placeNew(o);
  applyMats(o);
  fitShadow();
  if (select) selectObj(o.id);
  touch();
  return o;
}
const boxNode = (n) => {
  if (n.userData?.dj) return D.boxOf(THREE, n);
  const b = new THREE.Box3(), dolls = [];
  n.traverse((x) => { if (x !== n && x.userData?.dj) dolls.push(x); });
  if (!dolls.length) return b.setFromObject(n);
  for (const d of dolls) b.union(D.boxOf(THREE, d));
  return b;
};
// 置く場所の中心: 今までどおり注視点の真下。それが画面の外になるとき(ズームや向きを変えたあと)だけ、画面に見える床の上へ寄せる
function viewSpot(y) {
  const t = g.oc.target, cam = g.cam;
  cam.updateMatrixWorld(true);
  const p = new THREE.Vector3(t.x, y, t.z).project(cam);
  if (Number.isFinite(p.x + p.y + p.z) && p.z > -1 && p.z < 1 && Math.abs(p.x) < 0.85 && Math.abs(p.y) < 0.85) return { x: t.x, z: t.z };
  const c = cam.position, f = new THREE.Vector3(0, 0, -1).transformDirection(cam.matrixWorld);
  if (f.y < -0.05 && c.y > y) { const k = (c.y - y) / -f.y; if (k < 60) { const hd = Math.hypot(f.x, f.z) * k, m = hd > 8 ? 8 / hd : 1; return { x: c.x + f.x * k * m, z: c.z + f.z * k * m }; } }
  const h = Math.hypot(f.x, f.z) || 1, d = Math.max(3, Math.hypot(t.x - c.x, t.z - c.z));
  return { x: c.x + f.x / h * d, z: c.z + f.z / h * d };
}
function placeNew(o) {
  const y0 = o.kind === "lib" ? LIGHT_DEF[o.libId]?.y || 0 : 0, t = viewSpot(y0), others = st.objs.filter((x) => x !== o && !x.hidden && !x.parent);
  const b = boxNode(o.node), w = Math.max(0.4, b.max.x - b.min.x);
  let x = t.x;
  for (let i = 0; i < 40; i++) {
    const nb = new THREE.Box3(new THREE.Vector3(x - w / 2, 0, t.z - 0.3), new THREE.Vector3(x + w / 2, 2, t.z + 0.3));
    if (!others.some((q) => nb.intersectsBox(boxNode(q.node)))) break;
    x += (i % 2 ? -1 : 1) * (i + 1) * w * 0.6;
  }
  o.node.position.set(x, y0, t.z);
}
// 画面から外した物の、グラフィックメモリだけを空ける(元に戻すで戻したときは、描くときにまた送られる)
function freeGpu(node) {
  releaseDraw(node);
  const used = new Set();
  g.world.traverse((n) => { if (n.geometry) used.add(n.geometry); for (const m of [].concat(n.material || [])) if (m) for (const k in m) if (m[k]?.isTexture) used.add(m[k]); });
  node.traverse((n) => {
    if (n.geometry && !used.has(n.geometry)) n.geometry.dispose();
    n.skeleton?.dispose();
    for (const m of [].concat(n.material || [])) if (m && !m.userData?.vrmSrc) for (const k in m) if (m[k]?.isTexture && !used.has(m[k])) m[k].dispose();
  });
}
// ---------------------------------------------------------------- くっつける(磁石)
// 点の世界の位置: 人物はその点、ほかの物は、くっつけたときの所(物から見た位置)
function linkPos(o, pt, lo) {
  if (o.kind === "doll") return D.linkPoint(THREE, o.node, pt);
  if (pt?.startsWith("p:")) { const n = partNode(o, pt.slice(2)); if (n) { n.updateMatrixWorld(true); return n.getWorldPosition(new THREE.Vector3()); } }
  o.node.updateMatrixWorld(true);
  return lo ? o.node.localToWorld(new THREE.Vector3(...lo)) : o.node.getWorldPosition(new THREE.Vector3());
}
// くっつける: 今の位置のずれを覚える(くっつけた瞬間に飛ばないように)
function addLink(a, ap, b, bp, f = "a", alo = null, blo = null) {
  const keep = (o, p) => (o.kind === "doll" || p?.startsWith("p:") ? p : "center");
  const L = { a: { id: a.id, pt: keep(a, ap) }, b: { id: b.id, pt: keep(b, bp) }, f, on: true };
  const lead = f === "a" ? b : a, fol = f === "a" ? a : b, lp = f === "a" ? L.b : L.a, fp = f === "a" ? L.a : L.b;
  // 物の側の点: くっつけた所(相手の点の今の位置)を、物から見た位置で覚える
  for (const [o, P, other, oP] of [[a, L.a, b, L.b], [b, L.b, a, L.a]]) if (o.kind !== "doll" && !P.pt.startsWith("p:")) { const lo0 = o === a ? alo : blo; o.node.updateMatrixWorld(true); P.lo = lo0 || o.node.worldToLocal(linkPos(other, oP.pt, oP.lo)).toArray(); }
  const d = linkPos(fol, fp.pt, fp.lo).sub(linkPos(lead, lp.pt, lp.lo)), q = lead.node.getWorldQuaternion(new THREE.Quaternion()).invert();
  L.off = d.length() < 0.004 * ((lead.node.userData.dm?.H || 1.6) / 1.6) ? [0, 0, 0] : d.applyQuaternion(q).toArray();
  st.links.push(L);
  return L;
}
// すべてのくっつきを解く: 動かしている物(選んでいる物)を先にして、もう片方が追いかける
function solveLinks() {
  st.links = st.links.filter((L) => byId(L.a.id) && byId(L.b.id));
  for (let pass = 0; pass < 2; pass++) for (const L of st.links) {
    if (!L.on) continue;
    const A = byId(L.a.id), B = byId(L.b.id);
    // 追いかける側: ふつうはくっつけたときの向き。動かしている物(選んでいる物)が追いかける側のときは、
    // くっついた点が体ごと動く所(手・足・頭以外)か、相手の点も曲げて追いかけられるとき(なでる手と頭など)は、相手が追いかける
    let f = L.f;
    const defFol = L.f === "a" ? A : B, defLead = L.f === "a" ? B : A, dfp = L.f === "a" ? L.a.pt : L.b.pt, dlp = L.f === "a" ? L.b.pt : L.a.pt;
    if (st.sel === defFol.id && st.sel !== defLead.id && (!D.bendPoint(dfp) || (defLead.kind === "doll" && D.bendPoint(dlp)) || defLead.kind !== "doll")) f = L.f === "a" ? "b" : "a";
    const lead = f === "a" ? B : A, fol = f === "a" ? A : B, lp = f === "a" ? L.b : L.a, fp = f === "a" ? L.a : L.b;
    if (fol.locked || (fol.kind !== "doll" && fol.id === st.sel)) continue;
    // ずれ(off)は「a が b を追いかける」向きで覚えている
    const off = new THREE.Vector3(...(L.off || [0, 0, 0])), qL = lead.node.getWorldQuaternion(new THREE.Quaternion());
    const tgt = linkPos(lead, lp.pt, lp.lo).add(f === L.f ? off.applyQuaternion(qL) : off.applyQuaternion(byId(L.f === "a" ? L.b.id : L.a.id).node.getWorldQuaternion(new THREE.Quaternion())).multiplyScalar(-1));
    // 動かしている物(選んでいる物)は、ほかのくっつきで勝手に動かさない
    if (fol.kind === "doll") D.followPoint(THREE, fol.node, fp.pt, tgt, { move: fol.id !== st.sel, flat: D.bendPoint(fp.pt) });
    else {
      // 物: 動かずに、点がそこへ来るように物ごと動く
      const cur = linkPos(fol, fp.pt, fp.lo), dv = tgt.sub(cur);
      if (dv.lengthSq() > 1e-10) { const w = fol.node.getWorldPosition(new THREE.Vector3()).add(dv); fol.node.parent?.worldToLocal(w); fol.node.position.copy(w); fol.node.updateMatrixWorld(true); }
    }
  }
  drawLinks();
  g.need = true; g.camOnly = false;
}
// くっつけた所を、点線で見せる(書き出しには出ない)
function drawLinks() {
  if (!g.links) { g.links = new THREE.Group(); g.links.userData.helper = true; g.scene.add(g.links); }
  for (const c of [...g.links.children]) { g.links.remove(c); c.geometry.dispose(); }
  if (!st.linkShow) return;
  g.linkMat ||= new THREE.LineDashedMaterial({ color: 0xff5fa2, dashSize: 0.02, gapSize: 0.015, depthTest: false, transparent: true });
  g.linkDot ||= new THREE.MeshBasicMaterial({ color: 0xff5fa2, depthTest: false, transparent: true, opacity: 0.85 });
  for (const L of st.links) {
    const A = byId(L.a.id), B = byId(L.b.id);
    if (!A || !B || !L.on) continue;
    const pa = linkPos(A, L.a.pt, L.a.lo), pb = linkPos(B, L.b.pt, L.b.lo), ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints([pa, pb]), g.linkMat);
    ln.computeLineDistances(); ln.renderOrder = 999; ln.userData.helper = true; g.links.add(ln);
    for (const p of [pa, pb]) { const m = new THREE.Mesh(g.linkDotG ||= new THREE.SphereGeometry(0.012, 10, 8), g.linkDot); m.position.copy(p); m.renderOrder = 999; m.userData.helper = true; g.links.add(m); }
  }
}
const linkLabel = (o, pt) => `${o?.name || "?"}・${pt?.startsWith("j:") ? T(D.JOINT_LABEL[pt.slice(2)] || pt.slice(2)) : pt?.startsWith("p:") ? T("部品") : o?.kind === "doll" ? T(D.LINK_POINTS.find((x) => x[0] === pt)?.[1] || pt) : T("物")}`;
function linksHtml() {
  const objs = st.objs.filter((o) => ["doll", "lib", "mesh", "file"].includes(o.kind) || o.node);
  const K = st.lk, o1 = byId(K.a) || selObj() || objs[0], o2 = byId(K.b) || objs.find((x) => x !== o1);
  K.a = o1?.id ?? null; K.b = o2?.id ?? null;
  const osel = (k, v) => `<select data-k="${k}">${objs.map((o) => `<option value="${o.id}"${o.id === v ? " selected" : ""}>${esc(o.name)}</option>`).join("")}</select>`;
  const psel = (k, o, v) => (o?.kind === "doll" ? sel(k, D.LINK_POINTS, v) : `<span class="note">${esc(T("物の今の所"))}</span>`);
  return `<div class="note">${esc(T("2 つの点をくっつけます。片方を動かすと、もう片方がついてきます。手・足・頭は曲げて追いかけ、届かないときは、伸びずに体ごとその方向へ動きます。"))}</div>
    <div class="acclist">${st.links.map((L, i) => `<div class="ly"><label class="ck"><input type="checkbox" data-k="lkon.${i}"${L.on ? " checked" : ""}></label><span class="ln">${esc(linkLabel(byId(L.a.id), L.a.pt))} ⇄ ${esc(linkLabel(byId(L.b.id), L.b.pt))}</span><button data-lkdel="${i}" title="${esc(T("外す"))}">✕</button></div>`).join("") || `<div class="note">${esc(T("まだくっつけていません"))}</div>`}</div>
    <h5>${esc(T("くっつける点"))}</h5>
    <div class="row">${osel("lk.a", K.a)}${psel("lk.ap", o1, K.ap)}</div>
    <div class="row">⇄ ${osel("lk.b", K.b)}${psel("lk.bp", o2, K.bp)}</div>
    <div class="row" style="margin-top:4px"><button class="pri" data-c="lkadd" title="上の 2 つの点をくっつけます。今の位置のまま、くっつきます(相手の点まで動かすときは「くっつけて寄せる」)">＋ くっつける</button><button data-c="lksnap" title="1 つ目の点を、2 つ目の点まで動かしてから、くっつけます">くっつけて寄せる</button>${st.links.length ? `<button data-c="lkclear">すべて外す</button>` : ""}</div>
    <div class="row" style="margin-top:6px">${ck("linkAuto", "2 人のポーズで、触れている所をくっつける", st.linkAuto, "肩車の手と肩・頭をなでる手と頭などを、2 人のポーズを当てたときに自動でくっつけます")}</div>
    <div class="row">${ck("linkshow", "グループ表示", st.linkShow, "くっつけた所の●と点線を表示します。外すと隠します(くっつきはそのまま効きます)")}</div>`;
}
// ---------------------------------------------------------------- 物をつかむ
// 手(手のひら)に一番近い物をつかむ。届けば手をのばし、届かなければ物を手のひらへ寄せる。指は物に当たるまで曲げる
function grabNearest(o, L, btn) {
  const pm = D.palmOf(THREE, o.node, L);
  if (!pm) return;
  let best = null, bd = Infinity;
  const box = new THREE.Box3(), cp = new THREE.Vector3();
  for (const x of st.objs) {
    if (x === o || x.kind === "doll" || x.hidden || (x.parent && x.parent.id !== o.id)) continue;
    box.setFromObject(x.node); if (box.isEmpty()) continue;
    box.clampPoint(pm.p, cp);
    const dd = cp.distanceTo(pm.p);
    if (dd < bd) { bd = dd; best = x; }
  }
  if (!best) { notify("つかむ物がありません。ライブラリから物を置いてください", "info", btn); return; }
  pushUndo();
  if (best.parent) detach(best);
  const dm = o.node.userData.dm || {}, reach = ((dm.ua || 0.28) + (dm.fa || 0.25)) * (o.node.scale.x || 1);
  box.setFromObject(best.node); box.clampPoint(pm.p, cp);
  const sh = o.node.userData.dj["arm" + L].getWorldPosition(new THREE.Vector3());
  if (cp.distanceTo(sh) <= reach * 1.05) {
    // 届く: 手のひらを物の面へ(少し手前)
    const out = pm.p.clone().sub(cp); if (out.lengthSq() < 1e-8) out.copy(pm.n).negate(); out.normalize();
    D.reachPalmTo(THREE, o.node, L, cp.clone().addScaledVector(out, 0.012 * ((dm.H || 1.6) / 1.6)), 0);
  } else {
    // 届かない: 物を手のひらへ寄せる(物の真ん中を、手のひらの前へ)
    const c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3()), p2 = D.palmOf(THREE, o.node, L);
    const w = best.node.getWorldPosition(new THREE.Vector3()).add(p2.p.clone().addScaledVector(p2.n, Math.min(sz.x, sz.y, sz.z) * 0.5).sub(c));
    best.node.parent?.worldToLocal(w); best.node.position.copy(w); best.node.updateMatrixWorld(true);
  }
  const n = D.gripObject(THREE, o.node, L, best.node);
  attachTo(best, o, "hand" + L);
  autoKey(o); renderSide(); touch(); need();
  notify(T(n ? "「{0}」をつかみました。手を動かすと一緒に動きます(「離す」で離せます)" : "「{0}」を手に付けました(指が届く所に物の面がありません)", best.name), "info", btn);
}
// ---------------------------------------------------------------- 重力(物理)
// 物を点の集まりとして、点ごとの重さで重力を受けて動かす(cca_3d_phys.js)。「▶ 重力で動かす」の間、画面で動き続ける
function physHtml(o) {
  const P = { ...PHYS_DEF, ...(o.phys || {}) }, on = P.mode !== "off";
  let h = `<h5>${esc(T("重力(物理)"))}</h5>${fl("動き方", sel("ph.mode", [["off", "なし"], ["fall", "重力で落ちる(床で止まる)"], ["hang", "つり下げる(振り子)"]], P.mode))}`;
  if (!on) return h;
  h += rg("ph.mass", "重さ(kg)", 0.05, 200, 0.05, P.mass, "物全体の重さ");
  if (P.mode === "hang") h += `${fl("つる点", sel("ph.pivot", PHYS_PT, P.pivot))}${rg("ph.tilt", "はじめの傾き(度)", -80, 80, 1, P.tilt, "動かし始めるときに、つる点のまわりに傾ける角度")}${ck("ph.drive", "揺れを止めない(時計の動力)", P.drive, "振り子時計のように、揺れの大きさを保ちます")}${P.drive ? "" : rg("ph.damp", "揺れの止まりやすさ", 0, 3, 0.05, P.damp)}`;
  else h += rg("ph.bounce", "はね返り", 0, 1, 0.05, P.bounce, "床に当たったときに、はね返る強さ") + rg("ph.friction", "すべりにくさ", 0, 1.5, 0.05, P.friction);
  h += `<details><summary>${esc(T("点ごとの重さ"))}</summary><div class="note">${esc(T("重い点ほど下へ引かれます(重心が重い点の方へ寄ります)。0 にすると重さのない点になります"))}</div>
    ${PHYS_PT.map(([k, l], i) => rg("ph.w." + i, l, 0, 10, 0.1, P.w?.[i] ?? 1)).join("")}</details>
    <div class="row" style="margin-top:6px"><button class="${st.physOn ? "on" : ""}" data-c="physrun" title="重力で動かします。もう一度押すと止まります(物は止めた所に残ります)">${st.physOn ? "■ 止める" : "▶ 重力で動かす"}</button><button data-c="physreset" title="重力で動かす前の位置・向きに戻します">最初に戻す</button></div>`;
  return h;
}
// 圧力(押されたらへこむ)の設定
function pressHtml(o) {
  const P = o.press || {};
  let h = `<h5>${esc(T("圧力(へこむ)"))}</h5>${ck("pr.on", "押されたらへこむ", !!P.on, "人物の体やほかの物が当たった所だけ、へこみます(当たっていない所はへこみません)")}`;
  if (!P.on) return h;
  h += rg("pr.hard", "硬さ", 0, 1, 0.01, P.hard ?? 0.2, "0 でとてもやわらかい(ボール・クッション)。1 に近いほど、へこみにくい");
  if ((P.hard ?? 0.2) >= 0.6) h += rg("pr.strength", "つぶれにくさ", 0, 1, 0.01, P.strength ?? 0.5, "硬い物(空き缶など)が、これを超えて押されると、まわりを巻き込んでつぶれます");
  return h;
}
function physTick(dt, keyed = false) {
  g.phys ||= new Map();
  for (const o of st.objs) {
    if (o.kind === "doll" || !o.phys || o.phys.mode === "off") continue;
    // キーで動かしている物は、キーのほうを使う(自動計算のとき)
    if (keyed && st.tl.keys[o.id]?.length) continue;
    let S = g.phys.get(o.id);
    if (!S) { S = physStart(THREE, o); if (!S) continue; g.phys.set(o.id, S); }
    const n = Math.max(1, Math.min(16, Math.ceil(dt / (1 / 240))));
    for (let i = 0; i < n; i++) physStep(THREE, S, dt / n);
    physApply(THREE, S);
  }
  g.need = true; g.camOnly = false;
}
// 重力・くっつきの動きをキーにする: 今のフレームから最後まで 1 コマずつ計算し、2 コマごとにキーを打つ
function bakePhys(btn) {
  const f0 = st.tl.f, L = st.tl.len, dt = 1 / (st.tl.fps || 30);
  const physObjs = st.objs.filter((o) => o.kind !== "doll" && o.phys && o.phys.mode !== "off");
  const linkObjs = new Set(st.links.filter((l) => l.on).flatMap((l) => [l.a.id, l.b.id]));
  // くっつきで追いかける側(キーを持たない物)だけ記録する。キーで動かしている物は、そのキーのまま
  const rec = [...physObjs, ...st.objs.filter((o) => linkObjs.has(o.id) && !st.tl.keys[o.id]?.length)];
  if (!rec.length && !linkObjs.size) { notify("重力で動く物も、くっつけた点もありません", "info", btn); return; }
  pushUndo();
  g.phys = new Map(); st.physOn = false;
  const was = st.sel; st.sel = null;
  for (const o of physObjs) st.tl.keys[o.id] = (st.tl.keys[o.id] || []).filter((k) => k.f < f0);
  for (let f = f0; f <= L; f++) {
    applyFrame(f);
    physTick(f === f0 ? 0 : dt);
    if (st.links.length) solveLinks();
    if ((f - f0) % 2 === 0 || f === L) for (const o of rec) setKey(o, f);
  }
  st.sel = was; g.phys = new Map();
  if (!st.tl.on) setTlOn(true);
  applyFrame(f0); renderTl(); touch();
  notify(T("{0} フレーム分の動きをキーにしました", L - f0), "info", btn);
}
function physToggle(on) {
  st.physOn = on;
  if (on) { pushUndo(); g.phys = new Map(); g.lastT = performance.now(); }
  renderObj(); need();
}
function removeObj(o) {
  st.links = st.links.filter((L) => L.a.id !== o.id && L.b.id !== o.id);
  for (const k of st.objs.filter((x) => x.parent?.id === o.id)) removeObj(k);
  o.node.parent?.remove(o.node); freeGpu(o.node);
  st.objs = st.objs.filter((x) => x !== o);
  delete st.tl.keys[o.id];
  if (st.sel === o.id) { st.sel = null; st.joint = null; }
}
function newDoll(sex, chibi, model) {
  const spec = D.dollDefaults(sex, chibi, model);
  if (model && model !== "chibi" && D.modelReady(model)) wearOwnSet({ spec }, model);
  if (/^cca_std/.test(spec.model)) { spec.bangN = true; spec.face.bangS = "betweenP"; } // 標準の人の前髪は、2 か所分け(遊び毛あり)から始める
  const node = D.buildDoll(THREE, spec);
  // ちび(ケモ耳)だけ、置いたときに胸の前で手を合わせる(ほかのモデルは今までどおり)
  D.applyPose(node, D.POSE_MAP.get(spec.model === "chibi_snow" && D.POSE_MAP.get("hands_chest") ? "hands_chest" : "stand").p, THREE);
  return { kind: "doll", spec, node, name: nameFor("doll") };
}
function newLib(id) {
  const it = LIB_MAP.get(id);
  const node = new THREE.Group();
  node.add(buildLib(THREE, id));
  return { kind: "lib", libId: id, node, name: T(it[2]), ...(LIGHT_DEF[id] ? { spec: { lt: lightDefaults(id) } } : {}), ...(it[4]?.phys ? { phys: { ...PHYS_DEF, ...it[4].phys } } : {}), ...(it[4]?.press ? { press: { ...it[4].press } } : {}) };
}
// ---------------------------------------------------------------- 素材(別の zip で入れる 3d_addpack/assets3d): catalog.json の一覧を、ライブラリと人物に出す
// 値は "asset:<フォルダ>/<ファイル>"。素材の zip が入っていなければ、何も出さない
const ASSET_BASE = new URL("../../cca_generator/3d_addpack/assets3d/", import.meta.url).href;
let assetsP = null;
const assetsList = () => (assetsP ||= fetch(ASSET_BASE + "catalog.json", { cache: "no-store" }).then((r) => (r.ok ? r.json() : { items: [] })).catch(() => ({ items: [] })));
const assetItem = (v) => (st.assets?.items || []).find((x) => "asset:" + x.file === v);
// 毛束の形(描くときの初期値と、描いた毛束の調整): [キー, 名前, 最小, 最大, 初期値, 説明]
const HD_SHAPE = [["cu", "毛先の巻き", -100, 100, 0, "プラスで毛先が外へはね、マイナスで内側へ巻きます(%)"], ["wv", "うねり", 0, 100, 0, "毛束を波打たせます(%)。根元は動かさず、毛先ほど大きく波打ちます"], ["tw", "ねじれ", -720, 720, 0, "根元から毛先へ、毛束をねじります(度)。厚みを小さくした平らな毛束でよく分かります"]];
const HD_LIM = { wd: [100, 800], th: [5, 100], ...Object.fromEntries(HD_SHAPE.map(([k, , a, b]) => [k, [a, b]])) };
const HAIR_PARTS = [["", "指定しない"], ["front", "前髪"], ["side", "横髪"], ["back", "後ろ髪"], ["tie", "結んだ髪"], ["top", "アホ毛・頭の上"]];
const ASSET_CATS = [["a_animal", "素材: 動物・生き物"], ["a_char", "素材: キャラクター・ロボット"], ["a_hair", "素材: 髪型・服"], ["a_furn", "素材: 家具・室内"], ["a_prop", "素材: 小物・食べ物"],
  ["a_build", "素材: 建物"], ["a_nature", "素材: 植物・自然"], ["a_vehicle", "素材: 乗り物"], ["a_scene", "素材: 部屋・景色"]];
// 一緒に保存したモデル(st.embed)は、そのファイルを読む(テクスチャなど横のファイルは元の場所から)
function valueUrl(v) { const r = rawValueUrl(v); if (st.embed?.has(v)) r.url = st.embed.get(v); return r; }
function rawValueUrl(v) {
  if (String(v || "").startsWith("asset:")) { const rel = String(v).slice(6); return { url: ASSET_BASE + rel.split("/").map(encodeURIComponent).join("/"), sub: "", type: "asset", name: rel.slice(rel.lastIndexOf("/") + 1), asset: true }; }
  const m = String(v || "").match(/^(.*?)\s*\[(input|output|temp)\]$/);
  const p = (m ? m[1] : String(v || "")).replace(/\\/g, "/");
  const i = p.lastIndexOf("/");
  return { url: api.apiURL(`/view?${new URLSearchParams({ filename: p.slice(i + 1), subfolder: i >= 0 ? p.slice(0, i) : "", type: m ? m[2] : "input" })}`), sub: i >= 0 ? p.slice(0, i) : "", type: m ? m[2] : "input", name: p.slice(i + 1) };
}
const fileCache = new Map(), clipStore = new Map();
// ---------------------------------------------------------------- 3D ファイルに入っている動き(歩く・飛ぶなど)
// o.anim = { clip: 動きの名前, speed: 速さ }。タイムラインを使うときはそのフレームの時間、使わないときは画面でくり返し再生する
const CLIP_JP = [[/idle|basic|stand/i, "待機"], [/walk/i, "歩く"], [/run/i, "走る"], [/fly/i, "飛ぶ"], [/swim/i, "泳ぐ"], [/jump/i, "跳ぶ"], [/attack|melee/i, "攻撃"], [/bite/i, "かみつく"], [/dying|dead/i, "倒れる"], [/sit/i, "座る"], [/guard/i, "身構える"], [/salute/i, "敬礼"]];
const clipsOf = (o) => (o?.kind === "file" && clipStore.get(o.src)) || [];
const clipLabel = (n) => { const j = CLIP_JP.find(([re]) => re.test(n)); return j ? `${T(j[1])} (${n})` : n; };
// ---------------------------------------------------------------- ほかのファイルの動きを使う
// 骨の名前から体のどこの骨か(腰・腕・ももなど)を読み取り、元の骨の「休めの姿勢からの回り方」を、こちらの骨へ移す。
// 同じ作りの骨(同じ名前の骨がそろう)どうしは、名前のまま移す。o.anim = { src: 動きの入ったファイル, clip, speed }
const HUM_C = { hips: ["hips", "hip", "pelvis"], spine: ["spine", "spine01", "spine1", "abdomen"], chest: ["chest", "spine02", "spine2", "upperchest", "spine3"], neck: ["neck", "neck01"], head: ["head"],
  clav: ["shoulder", "clavicle", "collar"], arm: ["armstretch", "upperarm", "arm"], fore: ["forearmstretch", "forearm", "lowerarm"], hand: ["hand", "wrist"],
  thigh: ["thighstretch", "upperleg", "upleg", "thigh"], shin: ["legstretch", "lowerleg", "calf", "shin", "leg"], foot: ["foot", "ankle"] };
const HUM_KEYS = ["hips", "spine", "chest", "neck", "head", ..."LR".split("").flatMap((L) => ["clav", "arm", "fore", "hand", "thigh", "shin", "foot"].map((x) => x + L))];
const HUM_SKIP = /(^c_|ik|pole|_ref|twist|target|bend|track|snap|scale_fix|nostr|_rot$|_base|_end$|helper)/i;
function sideBase(name) {
  let s = String(name).toLowerCase().replace(/^mixamorig\d*[:_]?/, "").replace(/^j_bip_/, "").replace(/^(def|org|bip0?1)[-_ ]/, ""), side = "";
  if (/left/.test(s)) { side = "L"; s = s.replace("left", ""); }
  else if (/right/.test(s)) { side = "R"; s = s.replace("right", ""); }
  else { const m = s.match(/(^|[._\s-])([lr])([._\s-]|$)/); if (m) { side = m[2].toUpperCase(); s = s.slice(0, m.index) + " " + s.slice(m.index + m[0].length); } }
  return [side, s.replace(/\.x$/, "").replace(/^c_/, "").replace(/[^a-z0-9]/g, "")];
}
const normName = (n) => String(n).toLowerCase().replace(/[^a-z0-9]/g, "");
// 骨の一覧 → { hips: 番号, armL: 番号, … }
function humanMap(list) {
  // 読み込むと名前の「.」が消える(arm_stretch.l → arm_stretchl・head.x → headx)ので、末尾の l・r・x も見る
  const cand = (n) => { const a = [sideBase(n)]; const m = String(n).match(/^(.+?)[._]?([lrx])$/i); if (m && !a[0][0]) { const b = sideBase(m[1])[1]; a.push([m[2].toLowerCase() === "x" ? "" : m[2].toUpperCase(), b]); } return a; };
  const sb = list.map((b) => (HUM_SKIP.test(b.node.name) ? null : cand(b.node.name))), out = new Map();
  for (const K of HUM_KEYS) {
    const side = /[LR]$/.test(K) && K !== "hips" ? K.slice(-1) : "", base = side ? K.slice(0, -1) : K;
    for (const c of HUM_C[base]) { const i = sb.findIndex((x) => x && x.some((y) => y[0] === side && y[1] === c)); if (i >= 0) { out.set(K, i); break; } }
    if (K === "hips" && !out.has(K)) { const i = list.findIndex((b) => /^root\.?x$/i.test(b.node.name)); if (i >= 0) out.set(K, i); }
  }
  return out;
}
const RT_FPS = 30;
function bakeRetarget(srcObj, clip, o) {
  const Q = THREE.Quaternion, V = THREE.Vector3, isDoll = o.kind === "doll";
  const J = isDoll ? o.node.userData.dj : null;
  if (isDoll && !J?.hips) return null;
  let raw0 = null;
  if (isDoll) { raw0 = D.getRaw(o.node); D.setRaw(o.node, {}, { reset: true }); }
  const troot = isDoll ? J.hips.parent : o.node;
  troot.updateMatrixWorld(true);
  const tInvM = troot.matrixWorld.clone().invert(), tInvQ = troot.getWorldQuaternion(new Q()).invert(), tSc = troot.getWorldScale(new V()).x || 1;
  const tb = [];
  if (isDoll) for (const [n, j] of Object.entries(J)) tb.push({ node: j, hk: n });
  else o.node.traverse((n) => { if (n.isBone && !/_end$/.test(n.name)) tb.push({ node: n }); });
  const measure = (list, invQ, invM) => {
    const idx = new Map(list.map((t, i) => [t.node, i]));
    for (const t of list) {
      t.Wr = invQ.clone().multiply(t.node.getWorldQuaternion(new Q())); t.P = t.node.getWorldPosition(new V()).applyMatrix4(invM);
      let p = t.node.parent, d = 0; while (p && !idx.has(p)) p = p.parent; for (let x = t.node.parent; x; x = x.parent) d++;
      t.pi = p && idx.has(p) ? idx.get(p) : -1; t.depth = d;
    }
  };
  measure(tb, tInvQ, tInvM);
  for (const t of tb) { const Wp = t.pi >= 0 ? tb[t.pi].Wr : new Q(); t.Lr = t.node.quaternion.clone(); t.off = Wp.clone().invert().multiply(t.Wr).multiply(t.Lr.clone().invert()); t.pos0 = t.node.position.clone(); }
  if (isDoll) D.setRaw(o.node, raw0, { reset: true });
  // 元のファイル
  const S = g.L.SU.clone(srcObj); S.position.set(0, 0, 0); S.quaternion.identity(); S.scale.set(1, 1, 1); S.updateMatrixWorld(true);
  const sb = []; S.traverse((n) => { if (n.isBone) sb.push({ node: n }); });
  measure(sb, new Q(), new THREE.Matrix4());
  // 対応する骨
  const pairs = new Map();
  let human = false;
  if (!isDoll) { const byN = new Map(sb.map((s, i) => [normName(s.node.name), i])); tb.forEach((t, i) => { const j = byN.get(normName(t.node.name)); if (j != null) pairs.set(i, j); }); }
  if (pairs.size < 3) {
    pairs.clear(); human = true;
    const sH = humanMap(sb), tH = isDoll ? new Map(tb.map((t, i) => [t.hk, i]).filter(([k]) => HUM_KEYS.includes(k))) : humanMap(tb);
    for (const [k, ti] of tH) if (sH.has(k)) pairs.set(ti, sH.get(k));
  }
  if (pairs.size < 2) return null;
  // 向きをそろえる(左右の骨の並びから、体の正面を合わせる)
  const A = new Q();
  if (human) {
    const lat = (list, M, a, b) => (M.has(a) && M.has(b) ? list[M.get(a)].P.clone().sub(list[M.get(b)].P).setY(0) : null);
    const sMap = new Map(), tMap = new Map();
    const keyOf = new Map(); const sH = humanMap(sb); for (const [k, si] of sH) keyOf.set(si, k);
    for (const [ti, si] of pairs) { const k = keyOf.get(si); if (k) { tMap.set(k, ti); sMap.set(k, si); } }
    const ls = lat(sb, sMap, "thighL", "thighR") || lat(sb, sMap, "armL", "armR"), lt = lat(tb, tMap, "thighL", "thighR") || lat(tb, tMap, "armL", "armR");
    if (ls && lt && ls.lengthSq() > 1e-10 && lt.lengthSq() > 1e-10) { ls.normalize(); lt.normalize(); A.setFromAxisAngle(new V(0, 1, 0), Math.atan2(ls.z * lt.x - ls.x * lt.z, ls.x * lt.x + ls.z * lt.z)); }
  }
  const Ai = A.clone().invert();
  // 休めの姿勢の違い(T 字と A 字など)をそろえる: こちらの骨の向きを、元の骨の向きへ回す
  const C = new Map();
  if (human) for (const [ti, si] of pairs) {
    const ch = [...pairs.keys()].find((k) => tb[k].pi === ti); if (ch == null) continue;
    const dt = tb[ch].P.clone().sub(tb[ti].P), ds = sb[pairs.get(ch)].P.clone().sub(sb[si].P).applyQuaternion(A);
    if (dt.lengthSq() < 1e-12 || ds.lengthSq() < 1e-12) continue;
    C.set(ti, new Q().setFromUnitVectors(dt.normalize(), ds.normalize()));
  }
  // いちばん根元の対応する骨: 位置も動かす(高さの比で縮める)
  const rootTi = [...pairs.keys()].sort((a, b) => tb[a].depth - tb[b].depth)[0], rootSi = pairs.get(rootTi);
  const hOf = (list, i) => { const ys = list.map((x) => x.P.y); return Math.max(1e-6, list[i].P.y - Math.min(...ys)); };
  const ratio = hOf(tb, rootTi) / hOf(sb, rootSi);
  const order = tb.map((_, i) => i).sort((a, b) => tb[a].depth - tb[b].depth);
  const mixer = new THREE.AnimationMixer(S); mixer.clipAction(clip).play();
  const dur = Math.max(1 / RT_FPS, clip.duration), N = Math.max(2, Math.round(dur * RT_FPS) + 1);
  const ents = [...pairs.keys()].map((ti) => ({ ti, node: tb[ti].node, q: new Float32Array(N * 4) }));
  const hip = { node: tb[rootTi].node, base: tb[rootTi].pos0.clone(), d: new Float32Array(N * 3) };
  const rp = tb[rootTi].pi >= 0 ? tb[tb[rootTi].pi] : null, rpQi = rp ? rp.Wr.clone().invert() : new Q();
  const rpS = rp ? rp.node.getWorldScale(new V()).x / tSc : 1;
  const W = tb.map(() => new Q()), q = new Q(), dW = new Q(), sQ = new Q(), v = new V();
  for (let f = 0; f < N; f++) {
    mixer.setTime(Math.min(f / RT_FPS, dur - 1e-4)); S.updateMatrixWorld(true);
    for (const i of order) {
      const t = tb[i], Wp = t.pi >= 0 ? W[t.pi] : q.identity();
      if (pairs.has(i)) {
        const s = sb[pairs.get(i)];
        dW.copy(s.node.getWorldQuaternion(sQ)).multiply(s.Wr.clone().invert());
        W[i].copy(A).multiply(dW).multiply(Ai);
        if (C.has(i)) W[i].multiply(C.get(i));
        W[i].multiply(t.Wr);
      } else W[i].copy(Wp).multiply(t.off).multiply(t.Lr);
    }
    for (const e of ents) {
      const t = tb[e.ti], Wp = t.pi >= 0 ? W[t.pi] : new Q();
      q.copy(t.off).invert().multiply(Wp.clone().invert()).multiply(W[e.ti]).normalize();
      e.q.set([q.x, q.y, q.z, q.w], f * 4);
    }
    v.copy(sb[rootSi].node.getWorldPosition(v)).sub(sb[rootSi].P).applyQuaternion(A).multiplyScalar(ratio).applyQuaternion(rpQi).divideScalar(rpS || 1);
    hip.d.set([v.x, v.y, v.z], f * 3);
  }
  mixer.stopAllAction();
  return { ok: true, N, ents, hip };
}
function rtApply(rt, t) {
  const P = rt.N - 1, u = ((t * RT_FPS) % P + P) % P, i0 = Math.floor(u), i1 = Math.min(P, i0 + 1), w = u - i0;
  const a = new THREE.Quaternion(), b = new THREE.Quaternion();
  for (const e of rt.ents) { a.fromArray(e.q, i0 * 4); b.fromArray(e.q, i1 * 4); e.node.quaternion.copy(a.slerp(b, w)); }
  const d = rt.hip.d; rt.hip.node.position.set(d[i0 * 3] + (d[i1 * 3] - d[i0 * 3]) * w, d[i0 * 3 + 1] + (d[i1 * 3 + 1] - d[i0 * 3 + 1]) * w, d[i0 * 3 + 2] + (d[i1 * 3 + 2] - d[i0 * 3 + 2]) * w).add(rt.hip.base);
}
const foreign = (o) => !!o.anim?.src && (o.kind === "doll" || o.anim.src !== o.src);
function rtFor(o) {
  const key = o.anim.src + "\n" + o.anim.clip;
  if (o._rt?.key === key) return o._rt.ok ? o._rt : null;
  if (o._rtP === key) return null;
  o._rtP = key;
  (async () => {
    let rt = null;
    loadBusy(1);
    try {
      const src = await loadFileObj(o.anim.src), clip = (clipStore.get(o.anim.src) || []).find((c) => c.name === o.anim.clip);
      if (clip) { if (o.kind === "doll" && !o._raw0) o._raw0 = D.getRaw(o.node); rt = bakeRetarget(src, clip, o); }
    } catch (e) { console.warn("[CCA 3D] retarget", e); } finally { loadBusy(-1); }
    if (o._rtP !== key) return;
    o._rtP = null; o._rt = rt ? { ...rt, key } : { key, ok: false };
    if (!rt) notify(T("この動きは、選んだ物の骨に合わせられませんでした"), "error");
    need();
  })();
  return null;
}
// 動きを借りられるファイル: 素材の動き入りファイルと、読み込み済みのファイル
function clipSources(o) {
  const out = [], seen = new Set([o.src]);
  for (const it of st.assets?.items || []) if (it.anim?.length && (o.kind !== "doll" || it.rig === "human")) { const v = "asset:" + it.file; if (seen.has(v)) continue; seen.add(v); out.push([v, it.name, it.anim, it.rig === "human" ? "h" : "a"]); }
  for (const [v, cl] of clipStore) if (!seen.has(v) && cl.length) { seen.add(v); out.push([v, valueUrl(v).name, cl.map((c) => c.name), ""]); }
  return out;
}
function animAt(o, t) {
  if (foreign(o)) { const rt = rtFor(o); if (rt) rtApply(rt, Math.max(0, t) * (o.anim.speed || 1)); return; }
  const c = clipsOf(o).find((x) => x.name === o.anim?.clip);
  if (!c) return;
  if (!o.mixer || o.mixer.getRoot() !== o.node) o.mixer = new THREE.AnimationMixer(o.node);
  if (o.mixClip !== c) { o.mixer.stopAllAction(); o.mixer.clipAction(c).play(); o.mixClip = c; }
  o.mixer.setTime(Math.max(0, t) * (o.anim.speed || 1));
}
function animStop(o) {
  o._rt = null; o._rtP = null;
  if (o.kind === "doll") { if (o._raw0) D.setRaw(o.node, o._raw0, { reset: true }); o._raw0 = null; return; }
  if (o.mixer) { o.mixer.stopAllAction(); o.mixer.uncacheRoot(o.node); }
  o.mixer = null; o.mixClip = null;
  for (const [, n] of partsList(o)) if (n.userData.rest) setT(n, n.userData.rest);
}
// 凹凸の絵(法線マップ)の直し: 面の裏側や真横を向いた画素があると、そこだけ真っ黒・真っ白に光って、色も見えなくなる。その画素を、平らな面の向きに戻す
function mendBumps(root) {
  const seen = new Map(); root?.traverse((m) => { if (!m.isMesh) return; for (const mt of [].concat(m.material)) {
    const t = mt?.normalMap, im = t?.image; if (!im || seen.has(t)) continue; seen.set(t, 1); const w = im.width || im.naturalWidth, h = im.height || im.naturalHeight; if (!w || !h) continue;
    try {
      const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(im, 0, 0); const q = x.getImageData(0, 0, w, h), d = q.data; let n = 0;
      for (let i = 0; i < d.length; i += 4) { const b = d[i + 2]; if (b >= 232) continue; const u = Math.max(0, (b - 200) / 32), k = u * u * (3 - 2 * u); d[i] = 128 + (d[i] - 128) * k; d[i + 1] = 128 + (d[i + 1] - 128) * k; d[i + 2] = 255 + (b - 255) * k; n++; }
      if (n) { x.putImageData(q, 0, 0); t.image = c; if (t.source) t.source.data = c; t.needsUpdate = true; }
    } catch (e) { console.warn("[CCA 3D] normal map", e); }
  } });
}
function loadFileObj(v) {
  if (!fileCache.has(v)) {
    const p = (async () => {
      const { url, sub, type, name } = valueUrl(v);
      const mgr = new THREE.LoadingManager();
      mgr.setURLModifier((u) => {
        if (u === url || u.startsWith("data:") || u.startsWith("blob:") || u.includes("/view?") || u.startsWith(ASSET_BASE)) return u;
        const rel = decodeURIComponent(u.replace(/^.*[/\\](?=[^/\\]*$)/, ""));
        return api.apiURL(`/view?${new URLSearchParams({ filename: rel, subfolder: sub, type })}`);
      });
      const ext = name.split(".").pop().toLowerCase();
      let obj;
      if (ext === "glb" || ext === "gltf") { const gl = await new g.L.GLTFLoader(mgr).loadAsync(url); obj = gl.scene; mendBumps(obj); clipStore.set(v, gl.animations || []); }
      else if (ext === "vrm") { const ld = new g.L.GLTFLoader(mgr); if (g.L.VRM?.VRMLoaderPlugin) ld.register((p) => new g.L.VRM.VRMLoaderPlugin(p)); const gl = await ld.loadAsync(url); obj = gl.userData.vrm?.scene || gl.scene; clipStore.set(v, gl.animations || []); }
      else if (ext === "obj") obj = await new g.L.OBJLoader(mgr).loadAsync(url);
      else if (ext === "fbx") {
        // FBX は使うときだけ読み込む(Unity の素材など)。TGA の模様も読めるようにする
        const [{ FBXLoader }, { TGALoader }] = await Promise.all([import(LIBP + "FBXLoader.mjs"), import(LIBP + "TGALoader.mjs")]);
        mgr.addHandler(/\.tga$/i, new TGALoader(mgr));
        obj = await new FBXLoader(mgr).loadAsync(url); clipStore.set(v, obj.animations || []);
        obj.traverse((n) => { if (n.isMesh) for (const m of [].concat(n.material)) if (m?.map) m.map.colorSpace = THREE.SRGBColorSpace; });
      }
      else if (ext === "stl") { const geo = await new g.L.STLLoader(mgr).loadAsync(url); geo.computeVertexNormals(); const m = new THREE.MeshStandardMaterial({ color: geo.hasColors ? 0xffffff : 0xb8bec6, vertexColors: !!geo.hasColors, roughness: 0.6 }); m.name = T("本体"); obj = new THREE.Mesh(geo, m); }
      else throw new Error(T("読み込めない形式です: {0}", name));
      obj.traverse((n) => { if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; for (const m of [].concat(n.material)) if (m && !m.name) m.name = T("本体"); } });
      return obj;
    })();
    fileCache.set(v, p);
    loadBusy(1); p.finally(() => loadBusy(-1)).catch(() => {});
    p.catch(() => fileCache.delete(v));
  }
  return fileCache.get(v);
}
// 骨で動く形(SkinnedMesh)は、骨ごと複製する(ふつうの複製だと、骨が元の物を指したままになり形が崩れる)
const hasSkin = (n) => { let r = false; n.traverse((q) => { if (q.isSkinnedMesh) r = true; }); return r; };
const cloneDeep = (n) => (hasSkin(n) ? g.L.SU.clone(n) : n.clone(true));
async function newFile(v) {
  const src = await loadFileObj(v);
  const inner = cloneDeep(src);
  inner.traverse((n) => { if (n.isMesh) n.material = Array.isArray(n.material) ? n.material.map((m) => m.clone()) : n.material.clone(); });
  // 素材は、一覧に書いた実物の大きさ(いちばん長い辺)にそろえる
  const ai = String(v).startsWith("asset:") ? assetItem(v) : null;
  // 骨で動く形は、骨で動いた後の頂点で大きさを測る(Unity の FBX など、元の形が横倒しの物があるため)。素材は一覧の大きさに合わせて今までどおり
  if (!ai && hasSkin(inner)) inner.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(inner, !ai && hasSkin(inner)), sz = b.getSize(new THREE.Vector3()), mx = Math.max(sz.x, sz.y, sz.z) || 1;
  const k = ai?.size ? ai.size / mx : mx < 0.05 || mx > 50 ? 1 / mx : 1;
  inner.scale.multiplyScalar(k);
  inner.position.set(-(b.min.x + b.max.x) / 2 * k, -b.min.y * k, -(b.min.z + b.max.z) / 2 * k);
  const node = new THREE.Group(); node.add(inner); attachDraw(node, true);
  return { kind: "file", src: v, node, name: valueUrl(v).name };
}
function partsOf(o) {
  const m = new Map();
  o.node.traverse((n) => {
    if (!n.isMesh || n.userData.oid != null && n !== o.node) return;
    if (objOfNode(n) !== o) return;
    for (const mt of [].concat(n.material)) { if (!mt) continue; const k = mt.name || T("本体"); if (!m.has(k)) m.set(k, []); if (!m.get(k).includes(mt)) m.get(k).push(mt); }
  });
  return m;
}
// 選んだ画像の模様(画像は長い辺 1024px までに縮めて、シーンに入れて保存する)
const texCache = new Map();
const assetUrl = (f) => ASSET_BASE + String(f).split("/").map(encodeURIComponent).join("/");
function texOf(url, rep, lin) {
  let t = texCache.get(url);
  if (!t) { t = new THREE.TextureLoader().load(url, () => need()); t.colorSpace = lin ? THREE.NoColorSpace : THREE.SRGBColorSpace; t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; texCache.set(url, t); }
  if (t.repeat.x !== +rep) { t.repeat.set(+rep, +rep); t.needsUpdate = true; }
  return t;
}
async function texDataUrl(file) {
  const bmp = await createImageBitmap(file), k = Math.min(1, 1024 / Math.max(bmp.width, bmp.height)), c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL("image/webp", 0.9);
}
function applyMats(o) {
  if (o.kind === "doll") return;
  const p = o.matp || {};
  for (const [k, list] of partsOf(o)) for (const m of list) {
    m.userData.c0 ??= m.color ? "#" + m.color.getHexString() : null;
    m.userData.r0 ??= m.roughness; m.userData.m0 ??= m.metalness; m.userData.a0 ??= m.opacity; m.userData.t0 ??= m.transparent;
    if (m.color) m.color.set(o.mats[k] || m.userData.c0 || "#ffffff");
    // 模様: 元の模様 / 模様なし / 選んだ画像(繰り返しの回数を付けて貼る)
    if (!("map0" in m.userData)) m.userData.map0 = m.map || null;
    if (!("nmap0" in m.userData)) m.userData.nmap0 = m.normalMap || null;
    const tx = String(p.tex?.[k] || ""), mi = tx.startsWith("mat:") ? (st.assets?.items || []).find((x) => x.kind === "mat" && x.file === tx.slice(4)) : null;
    const w0 = m.map, w1 = m.normalMap, w2 = m.transparent, map = tx === "none" ? null : tx.startsWith("data:") ? texOf(tx, p.rep ?? 1) : mi ? texOf(assetUrl(mi.file), p.rep ?? 1) : m.userData.map0;
    // 塗ったレイヤーを重ねた絵(own)が付いているときは、その元の絵が変わったときだけ入れ替える
    const own = m.map?.userData?.own === m.uuid, bs = own ? m.map.userData.orig : m.map;
    if (bs !== map && !(own && m.map.userData.live) && !(map === null && bs?.userData?.blank && o.spec?.paint?.[m.name])) { m.map = map; if (m.uniforms?.map) m.uniforms.map.value = map; }
    // 素材(玉に貼って見せる模様)は、でこぼこ(法線の絵)も一緒に貼る
    if ("normalMap" in m) { const nm = mi?.normal ? texOf(assetUrl(mi.normal), p.rep ?? 1, true) : m.userData.nmap0; if (m.normalMap !== nm) m.normalMap = nm; }
    if (m.roughness != null) m.roughness = p.r ?? m.userData.r0;
    if (m.metalness != null) m.metalness = p.m ?? m.userData.m0;
    const a = (p.a ?? 1) * (m.userData.a0 ?? 1);
    m.opacity = a; m.transparent = a < 1 || m.userData.t0;
    // 描き方の組み立て直しは、模様・透明が変わったときだけ
    if (m.map !== w0 || m.normalMap !== w1 || m.transparent !== w2) m.needsUpdate = true;
  }
  if (o.kind === "lib" && LIGHT_DEF[o.libId]) syncLight(THREE, o.node, o.libId, o.spec?.lt);
  if (o.kind !== "path" && (o.spec?.paint || o.painted)) { D.paintObj(THREE, new Set([...partsOf(o).values()].flat()), o.spec); o.painted = !!o.spec?.paint; }
  applyNprTo(o, texOpen() && st.texO === o);
  need();
}
function objOfNode(n) {
  while (n) { if (n.userData?.oid != null) return byId(n.userData.oid); n = n.parent; }
  return null;
}
const isVisible = (n) => { for (let p = n; p; p = p.parent) if (!p.visible) return false; return true; };
// 物の関節: 骨があれば骨、なければ部品(2 つ以上のメッシュ)。id は物の中の並び順("p:0.1.2")
function partsList(o) {
  if (!o || o.kind === "doll" || o.kind === "path") return [];
  const bones = [], meshes = [];
  const walk = (n, path) => n.children.forEach((c, i) => {
    if (c.userData.oid != null || c.userData.helper) return;
    const p = path ? `${path}.${i}` : `${i}`;
    if (c.isBone) { if (!/_end$/.test(c.name)) bones.push([p, c]); } else if (c.isMesh) meshes.push([p, c]);
    if (!c.userData.rest) c.userData.rest = tOf(c);
    walk(c, p);
  });
  walk(o.node, "");
  return bones.length ? bones : meshes.length > 1 ? meshes : [];
}
function partNode(o, id) {
  let n = o?.node;
  for (const i of String(id).split(".")) { n = n?.children[+i]; if (!n) return null; }
  return n;
}
// 同じ名前が並ぶとき(椅子の脚が全部「木」など)は、番号を付けて見分けられるようにする
function numbered(list) {
  const cnt = new Map(), at = new Map();
  for (const [, l] of list) cnt.set(l, (cnt.get(l) || 0) + 1);
  return list.map(([v, l]) => { if (cnt.get(l) < 2) return [v, l]; const k = (at.get(l) || 0) + 1; at.set(l, k); return [v, `${l} ${k}`]; });
}
function partLabel(n, i) {
  if (n.userData.label) return T(n.userData.label);
  const m = Array.isArray(n.material) ? n.material[0] : n.material;
  return n.name || m?.name || T(n.isBone ? "骨 {0}" : "部品 {0}", i + 1);
}
const ppOf = (o) => { const L = partsList(o); return L.length ? Object.fromEntries(L.map(([p, n]) => [p, tOf(n)])) : null; };
const ppSet = (o, pp) => { if (!pp) return; partsList(o); for (const [p, t] of Object.entries(pp)) { const n = partNode(o, p); if (n && t?.length === 10) setT(n, t); } };

// 人物のモデルを替える(体格・ポーズ・小物はそのまま。色と表示はモデルごとなので戻す)
async function changeModel(o, key) {
  busy(T("読み込み中です。動作が重くなります"));
  try {
    await loadModelB(key);
    pushUndo();
    o.spec.model = key; o.spec.parts = {};
    if (D.isBuiltinModel(key)) o.spec.sex = D.sexOfModel(key);
    refill(o, true);
  } catch (e) { notify(`${T("読み込めませんでした")}: ${vrmErr(e)}`, "error"); }
  finally { busy(""); renderPerson(); touch(); }
}
// 人物を作り直す(持たせた物は付け直す)
function refill(o, ground = false, keepGizmo = false) {
  const kids = st.objs.filter((x) => x.parent?.id === o.id);
  for (const k of kids) k.node.parent?.remove(k.node);
  if (st.edit?.o === o) endEdit(true);
  nprDoll(o, false); D.fillDoll(THREE, o.node, o.spec);
  if (o.spec?.ua) { o.node.userData.ua0 = null; applyUA(o); }
  // ぬいぐるみを抱くポーズ: 人形ができてから(読み込み後も)、手のひらを人形の横の面に当て直す
  if (o.spec.acc?.some((a) => a.id === "plush" && a.auto)) D.hugItem(THREE, o.node);
  if (ground) D.groundDoll(o.node, THREE);
  for (const k of kids) (o.node.userData.dj[k.parent.joint] || o.node).add(k.node);
  if (st.sel === o.id && !keepGizmo) attachGizmo();
  if (st.skEdit) skShow();
  need();
}
let refillRaf = 0, refillGround = false;
function refillSoon(o, ground) {
  refillGround ||= ground;
  if (refillRaf) return;
  refillRaf = requestAnimationFrame(() => { refillRaf = 0; const gr = refillGround; refillGround = false; if (st.objs.includes(o)) refill(o, gr); touch(); });
}
function attachTo(o, doll, joint) {
  const j = doll.node.userData.dj[joint];
  if (!j) return;
  j.attach(o.node);
  o.parent = { id: doll.id, joint };
}
function detach(o) {
  if (!o.parent) return;
  g.world.attach(o.node);
  o.parent = null;
}

// ---------------------------------------------------------------- 元に戻す
const tOf = (n) => [...n.position.toArray(), ...n.quaternion.toArray(), ...n.scale.toArray()].map((v) => r2(v, 5));
const setT = (n, t) => { n.position.fromArray(t, 0); n.quaternion.fromArray(t, 3); n.scale.fromArray(t, 7); };
const meshesOf = (o) => { const a = []; o.node.traverse((n) => { if (n.isMesh && objOfNode(n) === o && !n.userData.helper) a.push(n); }); return a; };
function snap(geoFor = null) {
  if (AE) return aeRest(() => snap(geoFor));
  return {
    objs: st.objs.map((o) => ({
      o, node: o.node, kind: o.kind, name: o.name, hidden: o.hidden, locked: o.locked, group: o.group, parent: o.parent ? { ...o.parent } : null, t: tOf(o.node),
      spec: o.spec ? JSON.stringify(o.spec) : null, phys: o.phys ? JSON.stringify(o.phys) : null, press: o.press ? JSON.stringify(o.press) : null, raw: o.kind === "doll" ? D.getRaw(o.node) : null, bones: o.kind === "doll" ? boneSnap(o) : null, mats: JSON.stringify(o.mats || {}), matp: JSON.stringify(o.matp || {}),
      path: o.path ? JSON.stringify(o.path) : null, edited: !!o.edited, pp: ppOf(o), pg: o.pg ? JSON.parse(JSON.stringify(o.pg)) : null, anim: o.anim ? { ...o.anim } : null,
      geos: geoFor && geoFor.includes(o) && o.kind !== "doll" ? meshesOf(o).map((m) => geoCopy(ownGeo(m))) : null,
      // 人物の UV 再展開は geometry と material.map を差し替えるため、参照を履歴に保持する。
      // geometry の配列データ自体は変更せず、新しい geometry を割り当てるので参照保存で復元できる。
      dollGeo: o.kind === "doll" ? meshesOf(o).map((m) => ({
        mesh: m, geometry: m.geometry, material: m.material,
        maps: [].concat(m.material || []).filter(Boolean).map((mat) => ({
          mat, map: mat.map,
          uniformMap: mat.uniforms?.map?.value,
          paintMap: mat.uniforms?.ccaPaintMap?.value,
        })),
      })) : null,
    })),
    sel: st.sel, joint: st.joint, keys: JSON.stringify(st.tl.keys), camKeys: JSON.stringify(st.tl.cam || []), links: JSON.stringify(st.links), geoFor: geoFor ? [...geoFor] : null,
  };
}
function restore(s) {
  const keep = new Set(s.objs.map((e) => e.o));
  for (const o of st.objs) if (!keep.has(o)) { o.node.parent?.remove(o.node); freeGpu(o.node); }
  st.objs = s.objs.map((e) => e.o);
  for (const e of s.objs) try {
    const o = e.o;
    if (o.node !== e.node) { o.node.parent?.remove(o.node); freeGpu(o.node); } // 「メッシュにする」を戻したとき、作ったメッシュを残さない
    o.node = e.node; o.kind = e.kind; o.name = e.name; o.hidden = e.hidden; o.locked = e.locked; o.edited = e.edited; o.group = e.group;
    o.node.userData.oid = o.id;
    if (!o.node.parent) g.world.add(o.node);
    if (o.kind === "doll") {
      const sp = e.spec;
      if (sp && sp !== JSON.stringify(o.spec)) { o.spec = JSON.parse(sp); refill(o); }
      if (o.node === e.node) boneLoad(o, e.bones);
      D.setRaw(o.node, e.raw, { reset: true });
    } else o.spec = e.spec ? JSON.parse(e.spec) : undefined;
    o.mats = JSON.parse(e.mats); o.matp = JSON.parse(e.matp); o.phys = e.phys ? JSON.parse(e.phys) : undefined; o.press = e.press ? JSON.parse(e.press) : undefined;
    if (e.path && e.path !== JSON.stringify(o.path)) { o.path = JSON.parse(e.path); buildPath(o); }
    if (e.geos) meshesOf(o).forEach((m, i) => { if (e.geos[i]) geoPut(ownGeo(m), e.geos[i]); });
    o.node.visible = !o.hidden;
  } catch (err) { console.warn("[CCA 3D] restore", err); }
  for (const e of s.objs) try {
    const o = e.o, want = e.parent;
    const par = want ? byId(want.id)?.node.userData.dj?.[want.joint] : g.world;
    if (par && o.node.parent !== par) par.add(o.node);
    o.parent = want && par ? want : null;
    setT(o.node, e.t);
    if ((e.anim?.clip || null) !== (o.anim?.clip || null)) animStop(o);
    o.anim = e.anim ? { ...e.anim } : null;
    ppSet(o, e.pp); if (e.pg) o.pg = JSON.parse(JSON.stringify(e.pg)); else delete o.pg;
    applyMats(o); applyUA(o);
    // UV 再展開前の人物 geometry・材質・テクスチャを戻す。
    // 先に applyMats を済ませ、その後で元の map を復元して上書きを防ぐ。
    if (e.dollGeo) for (const q of e.dollGeo) {
      if (!q.mesh) continue;
      q.mesh.geometry = q.geometry;
      q.mesh.material = q.material;
      for (const v of q.maps || []) {
        v.mat.map = v.map;
        if (v.mat.uniforms?.map) v.mat.uniforms.map.value = v.uniformMap;
        if (v.mat.uniforms?.ccaPaintMap) v.mat.uniforms.ccaPaintMap.value = v.paintMap;
        v.mat.needsUpdate = true;
      }
    }
  } catch (err) { console.warn("[CCA 3D] restore", err); }
  st.tl.keys = JSON.parse(s.keys);
  st.tl.cam = JSON.parse(s.camKeys || "[]"); camKeyNote();
  st.links = JSON.parse(s.links || "[]"); drawLinks();
  st.sel = byId(s.sel) ? s.sel : null; st.joint = st.sel ? s.joint : null;
  if (st.edit) endEdit(true);
  st.ppt = null;
  attachGizmo(); renderSide(); fitShadow(); touch(); need();
}
// 形をまるごと覚えた記録は大きいので、合わせて 600MB をこえたら古いものから捨てる
function trimUndo() {
  const bufferGeoBytes = (g) => Object.values(g?.attributes || {}).reduce((n, a) => n + (a.array?.byteLength || a.data?.array?.byteLength || 0), 0)
    + (g?.index?.array?.byteLength || 0)
    + Object.values(g?.morphAttributes || {}).flat().reduce((n, a) => n + (a.array?.byteLength || a.data?.array?.byteLength || 0), 0);
  const size = (s) => (s.geoDiff ? s.parts.reduce((a, p) => a + p.pos.byteLength * 2 + p.idx.byteLength, 0) : (s.objs || []).reduce((a, e) => a + (e.geos || []).reduce((b, c) => b + geoBytes(c), 0) + (e.dollGeo || []).reduce((b, q) => b + bufferGeoBytes(q.geometry), 0), 0));
  let total = st.undo.reduce((a, s) => a + size(s), 0);
  while (st.undo.length > 1 && total > 600e6) total -= size(st.undo.shift());
}
function pushUndo(geoFor = null) {
  st.undo.push(snap(geoFor));
  if (st.undo.length > MAX_UNDO) st.undo.shift();
  st.redo = [];
  trimUndo();
  refreshHd();
}
function undoStep(from, to) {
  if (!from.length) return; still();
  const s = from.pop();
  if (s.selDiff) { const E = s.E; if (st.edit !== E || s.sel.length !== E.sel.length) { undoStep(from, to); refreshHd(); return; } const cur = E.sel.slice(); E.sel.set(s.sel); E.selPrev = E.sel.slice(); s.sel = cur; to.push(s); paintSel(E); attachGizmo(); renderMesh(); refreshHd(); return; }
  if (s.geoDiff) { swapDiff(s); to.push(s); refreshHd(); return; }
  const was = st.edit?.o;
  to.push(snap(s.geoFor));
  restore(s);
  if (was && s.geoFor?.includes(was) && st.objs.includes(was) && !st.edit) { selectObj(was.id); startEdit(); }
  refreshHd();
}
function undo() { if (rigStep("undo")) return refreshHd(); undoStep(st.undo, st.redo); }
function redo() { if (rigStep("redo")) return refreshHd(); undoStep(st.redo, st.undo); }
function gesture() { if (!st.gest) { pushUndo(); st.gest = true; } }
function touch() { nprSweep(); st.dirty = true; st.ver++; refreshHd(); renderTl(); }

// ---------------------------------------------------------------- 選択・ギズモ
function selectObj(id, joint = null, keep = false) {
  if (!pinned && ui?.isConnected && id !== st.sel) { pinSide(); if (pinned) pinned.up = performance.now(); } // ボタンやキーで選択が変わったときも、右のメニューの見えている所を動かさない
  if (!keep) st.msel = new Set();
  if (st.msel) st.msel.delete(id);
  if (st.edit && st.edit.o.id !== id) endEdit();
  if (st.path && id != null) stopPathDraw(false);
  if (st.sel !== id || joint) st.accSel = null;
  // 部品のグループ: グループの部品をクリックしたら、ほかの部品もまとめて選ぶ
  st.pjs = new Set(); st.jsel = [];
  if (joint?.startsWith("p:")) { const ob = byId(id), gr = (ob?.pg || []).find((g0) => g0.includes(joint.slice(2))); if (gr) for (const x of gr) if (x !== joint.slice(2)) st.pjs.add("p:" + x); }
  st.sel = id; st.joint = joint; st.ppt = null;
  if (joint?.startsWith("s:")) { const ob = byId(id), ch = ob?.kind === "doll" ? D.secChainOf(ob.node, joint.slice(2)) : null; if (ch) st.secChain = ch.id; }
  attachGizmo();
  renderSide();
  renderLayers();
  if (st.draw === "hair") gdShow();
  aeFollow();
  need();
}
// 物をクリックしたとき: Shift で選ぶ物に足す(もう選んでいれば外す)・Alt でグループの中の 1 つだけ・ふつうはグループごと
function clickSelect(o, e) {
  if (!o) { selectObj(null); return; }
  if (e?.shiftKey) {
    const all = new Set(selAll().map((x) => x.id)), add = e.altKey ? [o] : groupOf(o);
    if (all.has(o.id)) { for (const x of add) all.delete(x.id); const rest = [...all]; st.msel = new Set(rest.slice(1)); selectObj(rest[0] ?? null, null, true); return; }
    for (const x of add) all.add(x.id);
    all.delete(o.id); st.msel = all; selectObj(o.id, null, true); return;
  }
  const mem = e?.altKey ? [o] : groupOf(o);
  st.msel = new Set(mem.filter((x) => x !== o).map((x) => x.id));
  selectObj(o.id, null, true);
}
function attachGizmo() {
  if ((st.sway?.open || st.colw?.open) && !st.edit) { g.tc?.detach(); need(); return; } // 揺れるボーン・衝突する範囲のウィンドウでは、人物ごと動かす矢印を出さない
  const tc = g.tc;
  if (!tc) return;
  tc.detach(); if (st.like) return;
  const o = selObj();
  skSync(o);
  if (!o || o.locked || o.hidden) return;
  tc.setSpace(st.space);
  if (st.edit) { if (st.edit.ns && st.edit.tool === "select") { placePivot(); tc.setMode(st.tool); tc.attach(g.pivot); } return; }
  if (o.kind === "path" && st.ppt != null && st.mode === "pro") { const h = o.node.userData.handles?.[st.ppt]; if (h) { tc.setMode("translate"); tc.attach(h); } return; }
  if (o.kind === "doll" && st.joint?.startsWith("s:")) {
    const n = D.secNode(o.node, st.joint.slice(2));
    // 髪・スカートなどの揺れる骨も「動かす」で先を引っぱると、根元側の骨が付いてくる
    const sch = D.secChainOf(o.node, st.joint.slice(2));
    if (n && st.tool === "translate" && sch?.bones.length > 1) { (n.name === sch.bones[0] ? D.secNode(o.node, sch.bones[1]) || n : n).getWorldPosition(g.ikT.position); g.ikT.userData.j = st.joint; tc.setMode("translate"); tc.setSpace("world"); tc.attach(g.ikT); return; }
    if (n && st.tool !== "rotate") { tc.setMode(st.tool); tc.attach(o.node); return; }
    if (n) { tc.setMode("rotate"); tc.setSpace("local"); tc.attach(n); }
    return;
  }
  if (o.kind === "doll" && st.joint) {
    const J = o.node.userData.dj, j = J[st.joint];
    if (!j) return;
    if (st.tool === "translate" && st.joint === "hips") { tc.setMode("translate"); tc.setSpace("world"); tc.attach(j); return; }
    // 関節を「動かす」で引っぱると、親の関節が回って付いてくる(手首・足首は腕・脚、ほかの関節は親 2 つ)
    if (st.tool === "translate" && ikChain(o, st.joint).length) { j.getWorldPosition(g.ikT.position); g.ikT.userData.j = st.joint; tc.setMode("translate"); tc.setSpace("world"); tc.attach(g.ikT); return; }
    // 「動かす」のときは、引っぱれない関節でも回すギズモにせず、人物全体を動かす(ボタンの表示とギズモを必ず合わせる)
    if (st.tool !== "rotate") { tc.setMode(st.tool); tc.attach(o.node); return; }
    tc.setMode("rotate"); tc.setSpace("local"); tc.attach(j);
    return;
  }
  if (st.joint?.startsWith("p:")) {
    const n = partNode(o, st.joint.slice(2));
    if (n) { tc.setMode(st.tool); if (st.tool !== "translate") tc.setSpace("local"); tc.attach(n); }
    return;
  }
  // 描いた毛束を選んでいるとき: 毛束そのものを動かす・回す・大きさを変える(中心は毛束のまん中)
  if (o.kind === "doll" && !st.joint && skSel(o)) {
    if (st.skEdit) return;
    const c = skCenterWorld(o);
    if (c) { const k = g.skT.userData; k.p0 = c.clone(); k.c0 = skMean(skSel(o)); g.skT.position.copy(c); g.skT.quaternion.identity(); g.skT.scale.set(1, 1, 1); tc.setMode(st.tool); tc.setSpace("world"); tc.attach(g.skT); return; }
  }
  o.node.updateMatrixWorld(true);
  tc.setMode(st.tool);
  tc.attach(o.node);
  tc.updateMatrixWorld?.(true);
}
// 描いた毛束の編集: 毛束の点は頭の関節から見た位置。a.o(位置)・a.r(向き)・a.s(大きさ)を、毛束のまん中を中心に変える
const skSel = (o) => { const a = st.accSel != null ? o.spec.acc?.[st.accSel] : null; return a?.id === "strand" ? a : null; };
function skMean(a) { const c = new THREE.Vector3(); for (const q of a.pts || []) c.add(new THREE.Vector3(...q)); return (a.pts || []).length ? c.divideScalar(a.pts.length) : c; }
const skRot = (r) => new THREE.Quaternion().setFromEuler(new THREE.Euler(...(r || [0, 0, 0]).map((v) => v * D2R)));
function skCenterWorld(o) {
  const a = skSel(o), hd = o.node.userData.dj?.head, d = o.node.userData.dm;
  if (!a || !hd || !d || !(a.pts || []).length) return null;
  o.node.updateMatrixWorld(true);
  const off = a.o || [0, 0, 0], c = skMean(a).multiplyScalar(+a.s || 1).applyQuaternion(skRot(a.r)).add(new THREE.Vector3(off[0] * d.u, off[1] * d.u, off[2] * d.u));
  return hd.localToWorld(c);
}
function skApply(o) {
  const a = skSel(o), k = g.skT.userData, a0 = k.a0, hd = o.node.userData.dj?.head, d = o.node.userData.dm;
  if (!a || !a0 || !hd || !d) return;
  hd.updateMatrixWorld(true);
  const hq = hd.getWorldQuaternion(new THREE.Quaternion()), hqi = hq.clone().invert(), hs = hd.getWorldScale(new THREE.Vector3()).x || 1;
  const dp = g.skT.position.clone().sub(k.p0).applyQuaternion(hqi).divideScalar(hs);
  const R0 = skRot(a0.r), R1 = hqi.clone().multiply(g.skT.quaternion).multiply(hq).multiply(R0);
  const e = new THREE.Euler().setFromQuaternion(R1, "XYZ");
  const s1 = Math.max(0.2, Math.min(4, a0.s * (g.skT.scale.x + g.skT.scale.y + g.skT.scale.z) / 3));
  // 回す・大きさを変えても、毛束のまん中が動かないように位置を直す
  const w0 = k.c0.clone().multiplyScalar(a0.s).applyQuaternion(R0), w1 = k.c0.clone().multiplyScalar(s1).applyQuaternion(R1);
  a.o = a0.o.map((v, i) => r2(v + (dp.getComponent(i) + w0.getComponent(i) - w1.getComponent(i)) / d.u, 3));
  a.r = [e.x, e.y, e.z].map((v) => r2(v / D2R, 1)); a.s = r2(s1, 3);
  refill(o, false, true);
}
function setTool(t) {
  st.tool = t;
  attachGizmo();
  for (const b of $$("[data-tool]")) b.classList.toggle("on", b.dataset.tool === t);
  if (selObj()) renderObj();
  need();
}
let tcMoved = false;
function tcDown() {
  const o = selObj();
  tcMoved = false;
  if (st.edit) { startPointDrag(); return; }
  pushUndo();
  // 複数選択: 動かし始めの位置を覚える(st.sel の動きと同じだけ、ほかの物も動かす)
  g.mStart = null;
  if (o && !st.joint && st.msel?.size) { o.node.updateMatrixWorld(true); g.mStart = { inv: o.node.matrixWorld.clone().invert(), others: selAll().slice(1).filter((x) => !x.locked).map((x) => { x.node.updateMatrixWorld(true); return [x, x.node.matrixWorld.clone()]; }) }; }
  // 部品の複数選択: 選んだ部品と同じだけ、ほかの選んだ部品も動かす
  g.pStart = null;
  if (o && o.kind !== "doll" && st.joint?.startsWith("p:") && st.pjs?.size) {
    const pn = partNode(o, st.joint.slice(2));
    if (pn) { o.node.updateMatrixWorld(true); g.pStart = { inv: pn.matrixWorld.clone().invert(), pn, others: [] };
      const ns = [...st.pjs].map((id) => partNode(o, id.slice(2))).filter((n) => n && n !== pn), all = new Set([pn, ...ns]);
      // 親も選ばれている部品は、親と一緒に動くので外す
      const under = (n) => { for (let q = n.parent; q; q = q.parent) if (all.has(q)) return true; return false; };
      g.pStart.others = ns.filter((n) => !under(n)).map((n) => [n, n.matrixWorld.clone()]); }
  }
  if (g.tc.object === g.skT && o) { const a = skSel(o); g.skT.userData.a0 = a ? { o: [...(a.o || [0, 0, 0])], r: [...(a.r || [0, 0, 0])], s: +a.s || 1 } : null; }
  if (g.tc.object === g.ikT) g.ikT.userData.start = true;
  if (o?.kind === "doll" && st.joint?.startsWith("s:") && g.tc.object !== o.node) { D.secBake(o.node, st.joint.slice(2), THREE); g.secG = D.secGrab(o.node, st.joint.slice(2), THREE); } else g.secG = null;
}
function tcChange() {
  tcMoved = true;
  const o = selObj();
  if (st.edit) { movePoints(); return; }
  if (g.tc.object === g.skT && o?.kind === "doll") { skApply(o); need(); return; }
  if (o?.kind === "path" && st.ppt != null) { const h = o.node.userData.handles[st.ppt]; o.path.pts[st.ppt] = h.position.toArray().map((v) => r2(v, 4)); buildPath(o, true); }
  if (g.tc.object === g.ikT && o?.kind === "doll") {
    const jk = g.ikT.userData.j, tp = g.ikT.getWorldPosition(new THREE.Vector3());
    // 揺れる骨(髪・スカートなど)は、束全体をやわらかく曲げる
    if (jk.startsWith("s:")) { if (g.secG) D.secPull(o.node, g.secG, tp, THREE); syncJoint(); }
    else solveIK(o, jk, tp);
  }
  if (o?.kind === "doll" && st.joint?.startsWith("s:") && g.tc.object !== o.node && g.tc.object !== g.ikT) { if (g.secG) D.secTurn(o.node, g.secG, THREE); else D.secFromNode(o.node, st.joint.slice(2), THREE); syncJoint(); }
  if (g.pStart) {
    g.pStart.pn.updateMatrixWorld(true);
    const dm = g.pStart.pn.matrixWorld.clone().multiply(g.pStart.inv);
    // 親子の両方を選んだときは、親を動かした分が子にも入るので、根元に近い順に合わせる
    for (const [n, w0] of g.pStart.others) { n.parent.updateMatrixWorld(true); const w = dm.clone().multiply(w0); n.parent.matrixWorld.clone().invert().multiply(w).decompose(n.position, n.quaternion, n.scale); n.updateMatrixWorld(true); }
  }
  if (g.mStart && o) {
    o.node.updateMatrixWorld(true);
    const dm = o.node.matrixWorld.clone().multiply(g.mStart.inv);
    for (const [x, w0] of g.mStart.others) { const w = dm.clone().multiply(w0), pi = x.node.parent ? x.node.parent.matrixWorld.clone().invert() : new THREE.Matrix4(); pi.multiply(w).decompose(x.node.position, x.node.quaternion, x.node.scale); }
    updateOverlays();
  }
  syncObjVals();
  need();
}
function tcUp() {
  if (st.edit) { if (tcMoved) endPointDrag(); else { st.edit.drag = null; st.edit.rec = null; } return; }
  if (!tcMoved) { st.undo.pop(); refreshHd(); return; }
  const o = selObj();
  autoKey(o);
  for (const [x] of g.mStart?.others || []) autoKey(x);
  g.mStart = null; g.pStart = null;
  fitShadow();
  touch();
  syncObjVals();
  if (g.tc.object === g.skT) { attachGizmo(); renderSide(); }
}

// IK: 手首・足首を引っぱると、肩・ひじ(股・ひざ)が付いてくる
// 引っぱる関節の、回す親の並び(根元から順)。手首・足首は決まった腕・脚。ほかは親 2 つ(腰より上へは行かない)
function ikChain(o, end) {
  const J = o.node.userData.dj; if (!J) return [];
  if (IK_END[end]) return IK_END[end].map((n) => J[n]).filter(Boolean);
  const eff = end.startsWith("s:") ? D.secNode(o.node, end.slice(2)) : J[end];
  if (!eff || eff === J.hips) return [];
  const c = []; for (let p = eff.parent; p && p !== o.node && c.length < 2; p = p.parent) { if (p === J.hips || p.userData?.oid != null) break; c.unshift(p); }
  return c;
}
function solveIK(o, end, target) {
  const J = o.node.userData.dj, chain = ikChain(o, end), eff = end.startsWith("s:") ? D.secNode(o.node, end.slice(2)) : J[end];
  if (!eff || !chain.length) return;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), p = new THREE.Vector3(), q = new THREE.Quaternion(), pq = new THREE.Quaternion();
  for (let it = 0; it < 12; it++) {
    for (let i = chain.length - 1; i >= 0; i--) {
      const j = chain[i];
      j.updateMatrixWorld(true);
      j.getWorldPosition(p);
      eff.getWorldPosition(a).sub(p).normalize();
      b.copy(target).sub(p).normalize();
      if (a.lengthSq() < 1e-9 || b.lengthSq() < 1e-9) continue;
      q.setFromUnitVectors(a, b);
      j.parent.getWorldQuaternion(pq);
      const lq = pq.clone().invert().multiply(q).multiply(pq).multiply(j.quaternion);
      j.quaternion.copy(lq);
      const h = HINGE[j.name];
      if (h) {
        const e = new THREE.Euler().setFromQuaternion(j.quaternion, j.rotation.order), arr = [0, 0, 0];
        arr[h[0]] = clamp([e.x, e.y, e.z][h[0]] * R2D, h[1], h[2]) * D2R;
        j.rotation.set(arr[0], arr[1], arr[2]);
      }
      j.updateMatrixWorld(true);
    }
    if (eff.getWorldPosition(a).distanceTo(target) < 0.002) break;
  }
}

// ---------------------------------------------------------------- 画面の重ね表示
const MARK_J = ["hips", "spine", "chest", "neck", "head", "clavL", "armL", "foreL", "handL", "clavR", "armR", "foreR", "handR", "thighL", "shinL", "footL", "thighR", "shinR", "footR"];
// 選択の枠。画面上でいつも同じ太さの線(ふつうの線は 1px でしか描けないので、太い線の部品で描く)
const FRAME_W = 3;
function fatBox() {
  if (!g.fbGeo) {
    const P = [], C = [-1, 1];
    for (const a of C) for (const b of C) P.push(-1, a, b, 1, a, b, a, -1, b, a, 1, b, a, b, -1, a, b, 1);
    g.fbGeo = new g.L2.LineSegmentsGeometry().setPositions(P);
  }
  const m = new g.L2.LineSegments2(g.fbGeo, new g.L2.LineMaterial({ linewidth: FRAME_W, color: g.col?.sel || 0x4f8bff }));
  m.box = new THREE.Box3(); m.userData.helper = "msel";
  m.updateMatrixWorld = function (force) {
    if (this.box.isEmpty()) return;
    this.box.getCenter(this.position); this.box.getSize(this.scale).multiplyScalar(0.5);
    THREE.Object3D.prototype.updateMatrixWorld.call(this, force);
  };
  return m;
}
function updateOverlays(camOnly = false) {
  const o = selObj();
  if (camOnly) { if (g.jm.visible && o) drawBones(o); return; }
  // 選択の枠
  if (o && !o.hidden && !st.edit) { const b = o.kind === "doll" ? D.boxOf(THREE, o.node) : new THREE.Box3().setFromObject(o.node); g.selBox.box.copy(b); g.selBox.visible = !b.isEmpty(); } else g.selBox.visible = false;
  // ほかに選んだ物の枠(同じ太さ・同じ濃さ)
  if (!g.mBox) { g.mBox = new THREE.Group(); g.scene.add(g.mBox); }
  let mk = 0;
  if (!st.edit && !st.noFrame) for (const x of selAll().slice(1)) {
    if (x.hidden) continue;
    const b = x.kind === "doll" ? D.boxOf(THREE, x.node) : new THREE.Box3().setFromObject(x.node);
    if (b.isEmpty()) continue;
    const h = g.mBox.children[mk] || fatBox();
    if (!h.parent) g.mBox.add(h);
    h.box.copy(b); h.material.color.copy(g.col.sel); h.visible = true; mk++;
  }
  for (let i = mk; i < g.mBox.children.length; i++) g.mBox.children[i].visible = false;
  // 骨(関節を結ぶ線と、関節の丸い印)。「髪・服」のときは揺れものの骨を出す
  // 物は、骨があるときと、部品が 40 個までのとき(多すぎると印で埋まる。そのときは一覧から選ぶ)
  const PL = o && o.kind !== "doll" ? partsList(o) : [];
  const showJ = !!o && !o.hidden && !st.edit && (o.kind === "doll" || (PL.length > 0 && (PL[0][1].isBone || PL.length <= 40)));
  g.jm.visible = showJ;
  // 枠と骨の線を隠す: 見えなくするだけ(選んだまま・道具の帯・関節のクリックはそのまま)
  g.selBox.material.visible = !((st.noFrame || st.sway?.open || st.colw?.open) && (o?.kind === "doll" || st.texO === o));
  for (const m of g.jm.children) if (m.material) m.material.visible = !(st.noFrame || st.sway?.open || st.colw?.open);
  if (showJ) drawBones(o);
  drawSway(); drawCol();
  // 出力の枠
  placeFrame();
  // 選択中の表示
  const chip = $('[data-c="chip"]');
  chip.classList.toggle("on", !!o);
  if (o) { const tx = `${T("選択中")}: ${o.name}${st.joint ? ` › ${T(D.JOINT_LABEL[st.joint] || jointLabel(st.joint))}` : ""}${st.edit ? ` › ${T("メッシュ編集")}` : ""}`, sp = chip.querySelector("span"); if (sp.textContent !== tx) sp.textContent = tx; }
  { const em = $('[data-c="empty"]'), eh = st.objs.length > 0 || !!g.raw; if (em.hidden !== eh) em.hidden = eh; }
}
// 関節の丸い印(画面上で同じ大きさ)と、骨の線(画面上で同じ太さの帯)
function boneTex() {
  if (g.jTex) return g.jTex;
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const x = c.getContext("2d");
  x.beginPath(); x.arc(32, 32, 25, 0, Math.PI * 2); x.fillStyle = "rgba(255,255,255,0.28)"; x.fill();
  x.lineWidth = 6; x.strokeStyle = "#ffffff"; x.stroke();
  return (g.jTex = new THREE.CanvasTexture(c));
}
function selTex() {
  if (g.jSelTex) return g.jSelTex;
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const x = c.getContext("2d");
  x.beginPath(); x.arc(32, 32, 27, 0, Math.PI * 2); x.fillStyle = "#000"; x.fill();
  x.beginPath(); x.arc(32, 32, 22, 0, Math.PI * 2); x.fillStyle = "#fff"; x.fill();
  x.beginPath(); x.arc(32, 32, 9, 0, Math.PI * 2); x.fillStyle = "#000"; x.fill();
  return (g.jSelTex = new THREE.CanvasTexture(c));
}
function drawBones(o) {
  const root = o.node, J = root.userData.dj, d = root.userData.dm, pts = [], segs = [];
  const wp = (n) => n.getWorldPosition(new THREE.Vector3());
  if (o.kind !== "doll") {
    // 物の骨・部品: 関節の印と、親の骨とを結ぶ線
    const L = partsList(o), P = new Map();
    for (const [, n] of L) P.set(n, wp(n));
    for (const [p, n] of L) {
      const id = "p:" + p;
      const on = id === st.joint || st.pjs?.has(id);
      pts.push([id, P.get(n), id === st.joint ? 15 : on ? 13 : 11, on ? g.col.sel : g.col.joint]);
      if (P.has(n.parent)) segs.push([P.get(n.parent), P.get(n), g.col.joint, 2]);
    }
  } else if (secTab()) {
    for (const ch of D.secInfo(root)?.chains || []) {
      const on = ch.id === st.secChain;
      let prev = null;
      for (const b of ch.bones) {
        const n = D.secNode(root, b);
        if (!n) continue;
        const p = wp(n), nm = "s:" + b;
        pts.push([nm, p, nm === st.joint ? 15 : on ? 11 : 8, nm === st.joint ? g.col.sel : on ? g.col.joint : g.col.path]);
        if (prev) segs.push([prev, p, on ? g.col.joint : g.col.path, on ? 3 : 2]);
        prev = p;
      }
    }
  } else {
    const fing = !!st.joint && (D.isFinger(st.joint) || /^hand[LR]$/.test(st.joint));
    const names = [...MARK_J, ...(fing ? D.ALL_JOINTS.filter(D.isFinger) : [])], P = {};
    for (const n of names) if (J[n]) P[n] = wp(J[n]);
    for (const n of names) {
      if (!P[n]) continue;
      const fin = D.isFinger(n);
      pts.push([n, P[n], n === st.joint ? 17 : fin ? 9 : 13, n === st.joint ? g.col.sel : st.ik && IK_END[n] ? g.col.ik : g.col.joint]);
      const pa = D.jointParent(n);
      if (pa && P[pa]) segs.push([P[pa], P[n], g.col.joint, fin ? 2 : 3]);
    }
    const tipOf = (j, nm) => j?.children.find((c) => c.name === nm);
    if (d && P.head) segs.push([P.head, new THREE.Vector3(d.hc[0], d.hc[1] + d.hb, d.hc[2]).applyMatrix4(J.head.matrixWorld), g.col.joint, 3]);
    for (const L of "LR") {
      const t = tipOf(J["foot" + L], "toe" + L);
      if (t && P["foot" + L]) segs.push([P["foot" + L], wp(t), g.col.joint, 3]);
      if (fing) { for (let i = 0; i < 5; i++) { const f3 = `f${i}3${L}`, tp = tipOf(J[f3], `tip${i}${L}`); if (tp && P[f3]) segs.push([P[f3], wp(tp), g.col.joint, 2]); } }
      else if (P["hand" + L]) { const tp = tipOf(J[`f23${L}`], `tip2${L}`); if (tp) segs.push([P["hand" + L], wp(tp), g.col.joint, 3]); }
    }
  }
  // Shift で足した点(ほかの人物・物の点も)
  (st.jsel || []).forEach((x, i) => { const ob = byId(x.id); if (ob) pts.push(["x:" + i, linkPos(ob, x.pt, x.lo), 24, g.col.sel]); });
  const tanF = Math.tan((g.cam.fov * D2R) / 2), vh = Math.max(1, g.vh);
  g.jSpr ||= [];
  while (g.jSpr.length < pts.length) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: boneTex(), depthTest: false, depthWrite: false, transparent: true, sizeAttenuation: false }));
    sp.renderOrder = 999; sp.userData.helper = "joint"; g.jm.add(sp); g.jSpr.push(sp);
  }
  g.jSpr.forEach((sp, i) => {
    const q = pts[i];
    sp.visible = !!q;
    if (!q) return;
    const k = (q[2] / vh) * 2 * tanF;
    sp.position.copy(q[1]); sp.scale.set(k, k, 1);
    sp.material.color.copy(q[3]);
    // 選んでいる点は、塗りつぶした印で大きく出す(ほかの点と見分けやすく)
    const on = q[0] === st.joint || q[0].startsWith("x:") || st.pjs?.has(q[0]);
    const k2 = on ? Math.max(q[2], 24) : q[2], kk = (k2 / vh) * 2 * tanF;
    sp.scale.set(kk, kk, 1);
    const mp = on ? selTex() : boneTex();
    if (sp.material.map !== mp) { sp.material.map = mp; sp.material.needsUpdate = true; }
    sp.userData.joint = q[0];
  });
  if (!g.jLine) {
    g.jLine = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85, depthTest: false, depthWrite: false, side: THREE.DoubleSide }));
    g.jLine.renderOrder = 998; g.jLine.frustumCulled = false; g.jLine.userData.helper = "bone"; g.jm.add(g.jLine);
  }
  const ns = segs.length, geo = g.jLine.geometry;
  // 帯のバッファは使い回す(毎こま作り直すと、GPU への確保と破棄が毎こま起きる)。足りなくなったときだけ大きく作り直す
  if (!g.jCap || g.jCap < ns) {
    const cap = Math.max(64, ns * 2), ix = new Uint32Array(cap * 6);
    for (let i = 0; i < cap; i++) ix.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    geo.dispose();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(cap * 12), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(cap * 12), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setIndex(new THREE.BufferAttribute(ix, 1));
    g.jCap = cap;
  }
  const pos = geo.attributes.position.array, col = geo.attributes.color.array;
  const dir = new THREE.Vector3(), view = new THREE.Vector3(), side = new THREE.Vector3(), mid = new THREE.Vector3();
  segs.forEach(([a, b, c, w], i) => {
    mid.addVectors(a, b).multiplyScalar(0.5);
    const hw = (mid.distanceTo(g.cam.position) * tanF * w) / vh;
    dir.subVectors(b, a); view.subVectors(g.cam.position, mid);
    side.crossVectors(dir, view).normalize().multiplyScalar(hw);
    const o = i * 12;
    [[a, 1], [a, -1], [b, -1], [b, 1]].forEach(([p, sg], k) => { const q = o + k * 3; pos[q] = p.x + side.x * sg; pos[q + 1] = p.y + side.y * sg; pos[q + 2] = p.z + side.z * sg; col[q] = c.r; col[q + 1] = c.g; col[q + 2] = c.b; });
  });
  geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
  geo.setDrawRange(0, ns * 6);
}
function jointLabel(n) {
  if (n?.startsWith("p:")) { const L = partsList(selObj()), i = L.findIndex(([p]) => p === n.slice(2)); return i >= 0 ? partLabel(L[i][1], i) : ""; }
  if (n?.startsWith("s:")) {
    const o = selObj(), ch = o?.kind === "doll" ? D.secChainOf(o.node, n.slice(2)) : null;
    return ch ? `${secLabel(ch)}・${T("{0} 番目", ch.bones.indexOf(n.slice(2)) + 1)}` : n.slice(2);
  }
  if (!D.isFinger(n)) return D.JOINT_LABEL[n] || n;
  return T(n.endsWith("L") ? "左手の{0}・第{1}関節" : "右手の{0}・第{1}関節", T(D.FINGER_LABEL[+n[1]]), n[2]);
}
// 選択の箱の四隅: ドラッグで、形を変えずに全体を拡大・縮小する(箱の底のまん中を中心に)
function boxCorners() {
  const b = g.selBox.box, P = [];
  for (let i = 0; i < 8; i++) { const v = new THREE.Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).project(g.cam); if (v.z > 1) return null; P.push([(v.x + 1) / 2 * g.vw, (1 - v.y) / 2 * g.vh]); }
  const xs = P.map((q) => q[0]), ys = P.map((q) => q[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
function placeBxh() {
  const h = $('[data-c="bxh"]'), o = selObj();
  const r = g.bxDrag || (o && !o.hidden && !o.locked && !st.edit && !st.joint && !st.msel?.size && g.selBox.visible && !((st.noFrame || st.sway?.open || st.colw?.open) && o.kind === "doll")) ? boxCorners() : null;
  if (!r) { h.classList.remove("on"); return; }
  const c = [[r[0], r[1]], [r[2], r[1]], [r[0], r[3]], [r[2], r[3]]];
  h.querySelectorAll("i").forEach((e, i) => { e.style.left = `${c[i][0]}px`; e.style.top = `${c[i][1]}px`; });
  h.classList.add("on");
}
function bxhDown(e) {
  const o = selObj(); if (!o || e.button !== 0) return;
  const r = boxCorners(); if (!r) return;
  e.preventDefault(); e.stopPropagation();
  const vr = $('[data-c="vp"]').getBoundingClientRect(), cx = (r[0] + r[2]) / 2, cy = (r[1] + r[3]) / 2;
  const b = g.selBox.box, anc = new THREE.Vector3((b.min.x + b.max.x) / 2, b.min.y, (b.min.z + b.max.z) / 2);
  o.node.updateMatrixWorld(true);
  pushUndo();
  g.bxDrag = { o, r, cx, cy, vr, d0: Math.max(4, Math.hypot(e.clientX - vr.left - cx, e.clientY - vr.top - cy)), s0: o.node.scale.clone(), w0: o.node.getWorldPosition(new THREE.Vector3()), anc, moved: false };
  e.target.setPointerCapture?.(e.pointerId);
}
function bxhMove(e) {
  const D0 = g.bxDrag; if (!D0) return;
  const f = clamp(Math.hypot(e.clientX - D0.vr.left - D0.cx, e.clientY - D0.vr.top - D0.cy) / D0.d0, 0.02, 50), n = D0.o.node;
  D0.moved = true;
  n.scale.copy(D0.s0).multiplyScalar(f);
  const w = D0.anc.clone().add(D0.w0.clone().sub(D0.anc).multiplyScalar(f));
  n.position.copy(n.parent ? n.parent.worldToLocal(w) : w);
  g.pressDirty = true; g.linkDirty = true;
  syncObjVals(); need();
}
function bxhUp() {
  const D0 = g.bxDrag; if (!D0) return;
  g.bxDrag = null;
  if (!D0.moved) { st.undo.pop(); refreshHd(); return; }
  autoKey(D0.o); fitShadow(); touch(); syncObjVals(); need();
}
function placeFtb() {
  placeBxh();
  const tb = $('[data-c="ftb"]'), o = selObj();
  const E = st.edit;
  if (!o || o.hidden || (E ? !E.ns || E.tool !== "select" : st.joint || !g.selBox.visible)) { tb.classList.remove("on"); return; }
  for (const c of ["dup", "hide"]) { const x = tb.querySelector(`[data-c="${c}"]`); if (x.hidden !== !!E) x.hidden = !!E; } // 点を選んでいるときは、使えない「複製」「隠す」を出さない
  tb.classList.add("on");
  // 場所は画面の上に固定する(カメラや物を動かしても動かない)。左上の「選択中」に重なる幅のときは、その下に置く
  const ch = $('[data-c="chip"]'), ty = ch.offsetWidth && ch.offsetLeft + ch.offsetWidth + 6 > (g.vw - tb.offsetWidth) / 2 ? `${ch.offsetTop + ch.offsetHeight + 6}px` : "8px";
  if (tb.style.top !== ty) tb.style.top = ty;
  for (const bt of tb.querySelectorAll("[data-tool]")) bt.classList.toggle("on", bt.dataset.tool === st.tool);
}
function frameRect() {
  // 書き出す範囲の枠: 画面いっぱい(上下左右に 4px だけあける)
  const ar = st.out.w / st.out.h, mw = Math.max(1, g.vw - 8), mh = Math.max(1, g.vh - 8);
  let fw = mw, fh = fw / ar;
  if (fh > mh) { fh = mh; fw = fh * ar; }
  return { x: (g.vw - fw) / 2, y: (g.vh - fh) / 2, w: fw, h: fh };
}
function placeFrame() {
  const f = $('[data-c="frame"]');
  if (!g.vw) return;
  const r = frameRect(), fk = `${r.x}|${r.y}|${r.w}|${r.h}`;
  if (f._ck !== fk) { f._ck = fk; Object.assign(f.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` }); }
  f.classList.toggle("on", !!st.out.frame);
  { const sp = f.querySelector("span"), tx = `${st.out.w}×${st.out.h}`; if (sp.textContent !== tx) sp.textContent = tx; }
}

// ---------------------------------------------------------------- 画面の操作
function ndcOf(e) {
  const r = g.renderer.domElement.getBoundingClientRect();
  return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
}
function pick(e) {
  g.ray.setFromCamera(ndcOf(e), g.cam);
  if (g.jm.visible) {
    const hj = g.ray.intersectObjects(g.jm.children.filter((m) => m.isSprite && m.visible), false)[0];
    if (hj) {
      // 手に持った小物が関節の印に重なるとき: 小物が手前にあるか、同じ関節をもう一度クリックしたら小物を選ぶ
      const ha = g.ray.intersectObjects(g.world.children, true).find((h) => h.object.isMesh && h.object.userData.accIdx != null && isVisible(h.object));
      const ob = ha && objOfNode(ha.object);
      if (ob && !ob.hidden && (ha.distance < hj.distance || st.joint === hj.object.userData.joint)) return { obj: ob, hit: ha, acc: ha.object.userData.accIdx };
      return { joint: hj.object.userData.joint, obj: selObj() };
    }
  }
  const o = selObj();
  if (o?.kind === "path" && st.mode === "pro" && o.node.userData.handles) {
    const hh = g.ray.intersectObjects(o.node.userData.handles, false)[0];
    if (hh) return { ppt: o.node.userData.handles.indexOf(hh.object), obj: o };
  }
  let best = null;
  for (const ob of st.objs) {
    if (ob.kind !== "doll" || ob.hidden || !isVisible(ob.node)) continue;
    const h = D.rayDoll(THREE, ob.node, g.ray.ray);
    if (h && (!best || h.distance < best.hit.distance)) best = { obj: ob, hit: h };
  }
  const hits = g.ray.intersectObjects(g.world.children, true).filter((h) => h.object.isMesh && isVisible(h.object) && !h.object.userData.helper);
  for (const h of hits) { const ob = objOfNode(h.object); if (ob && !ob.hidden) return best && best.hit.distance < h.distance && h.object.userData.accIdx == null ? best : { obj: ob, hit: h, acc: h.object.userData.accIdx }; }
  return best;
}
function floorHit(e) {
  g.ray.setFromCamera(ndcOf(e), g.cam);
  const hits = g.ray.intersectObjects(g.world.children, true).filter((h) => h.object.isMesh && isVisible(h.object) && !h.object.userData.helper && !h.object.userData.pathOf);
  if (hits[0]) return hits[0].point.clone();
  const p = new THREE.Vector3();
  return g.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), p) ? p : null;
}
function bindViewport() {
  const cv = g.renderer.domElement, vp = $('[data-c="vp"]');
  let down = null;
  const at = (e) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  // 点の編集・パスを描いている間は、Alt+左ドラッグでも視点を回せる
  // 「左クリックで回転」のとき: 選ぶ道具は、押すだけなら点を選び、ドラッグは回転(Shift・Ctrl を押しながらのドラッグは囲んで選ぶ)。なぞる道具は、物の上ならなぞり、物の無い所からのドラッグは回転
  const turns = (e) => {
    const E = st.edit; if (!st.lmbCam || !E || e.altKey) return false;
    if (E.tool === "select" && st.ed.selMode !== "brush") return !e.shiftKey && !e.ctrlKey && !e.metaKey;
    const p = at(e); return !surfAt(E, p.x, p.y);
  };
  { const wx = { renderCol, st, g: () => g, THREE: () => THREE, ui, vp, cv, rg, ck, sel, fl, esc, selObj, pushUndo, gesture, refill, refillSoon, renderPerson, touch, need, fwPlace, notify, attachGizmo: () => { attachGizmo(); updateOverlays(); placeBxh(); } }; initSway(wx); initCol(wx); }
  let turn = false, told = 0;
  // 「左クリックで回転」が入っていて、点を選べないとき・何もない所を押したときに、理由を知らせる
  const tellTurn = () => { if (performance.now() - told < 6000) return; told = performance.now(); notify(T("「左クリックで回転」にチェックが入っているので、左クリックは画面の回転になります。形を編集するときは、画面の上の「左クリックで回転」のチェックを外してください"), "warn"); };
  vp.addEventListener("pointerdown", (e) => { turn = false; if (st.like) { g.oc.mouseButtons.LEFT = THREE.MOUSE.ROTATE; return; } if ((st.edit || st.path || lmbSelect()) && e.button === 0) { turn = e.target === cv && !st.path && turns(e); g.oc.mouseButtons.LEFT = (e.altKey && !(st.path && penPick(e))) || turn ? THREE.MOUSE.ROTATE : null; } }, true);
  cv.addEventListener("pointerdown", (e) => {
    if (e.button === 0 && !st.draw && g.tc?.object) {
      g.tc.updateMatrixWorld?.(true);
      if (!g.tc.axis && typeof g.tc._onPointerHover === "function") {
        try { g.tc._onPointerHover(e); } catch {}
      }
      if (g.tc.axis) g.oc.enabled = false;
    }
  }, true);
  cv.addEventListener("pointerdown", (e) => {
    if (st.like) return; pinSide(); ui.focus({ preventScroll: true }); st.tl.focus = false;
    if (g.tc.axis || g.tc.dragging) { g.oc.enabled = false; down = null; return; }
    down = { x: e.clientX, y: e.clientY, b: e.button, shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey, alt: e.altKey };
    const E = st.edit;
    if (st.path && e.button === 0 && (!e.altKey || penPick(e))) { down.pen = true; down.hit = penPick(e); try { cv.setPointerCapture(e.pointerId); } catch {} return; }
    if (e.button === 0 && !E && !e.altKey && e.pointerType !== "touch" && lmbSelect()) { down.box = down.objBox = true; try { cv.setPointerCapture(e.pointerId); } catch {} return; }
    if (e.button !== 0 || !E || e.altKey) return;
    if (turn) { down.turn = true; down.mode = "set"; return; }
    const p = at(e);
    cv.setPointerCapture(e.pointerId);
    if (E.tool !== "select") { down.brush = brushStart(E, p.x, p.y); return; }
    down.mode = down.ctrl ? "del" : down.shift ? "add" : "set";
    down.sel = st.ed.selMode;
    if (down.sel === "lasso") { down.poly = [[p.x, p.y]]; showLasso(down.poly); }
    else if (down.sel === "brush") { E.selDrag = true; if (down.mode === "set") E.sel.fill(0); selectCircle(E, p.x, p.y, st.ed.bsize / 2, down.mode === "del" ? "del" : "add"); }
    else down.box = true;
  });
  cv.addEventListener("pointermove", (e) => {
    if (down?.pen) { penMove(down, e); return; }
    const p = at(e), E = st.edit;
    if (E) showBrush(down?.alt || down?.turn || (down && down.b !== 0) ? null : p);
    if (!down || down.alt || down.turn || down.b !== 0) return;
    if (down.brush) { brushMove(E, p.x, p.y); return; }
    if (down.poly) { const l = down.poly[down.poly.length - 1]; if (Math.hypot(p.x - l[0], p.y - l[1]) > 3) { down.poly.push([p.x, p.y]); showLasso(down.poly); } return; }
    if (down.sel === "brush" && E) { selectCircle(E, p.x, p.y, st.ed.bsize / 2, down.mode === "del" ? "del" : "add"); return; }
    if (!down.box || (down.objBox && Math.hypot(e.clientX - down.x, e.clientY - down.y) <= 4)) return;
    const r = vp.getBoundingClientRect(), bx = $('[data-c="boxsel"]');
    const x0 = Math.min(down.x, e.clientX) - r.left, y0 = Math.min(down.y, e.clientY) - r.top;
    Object.assign(bx.style, { display: "block", left: `${x0}px`, top: `${y0}px`, width: `${Math.abs(e.clientX - down.x)}px`, height: `${Math.abs(e.clientY - down.y)}px` });
  });
  cv.addEventListener("pointerleave", () => showBrush(null));
  cv.addEventListener("pointercancel", () => { down = null; $('[data-c="boxsel"]').style.display = "none"; });
  cv.addEventListener("pointerup", (e) => {
    const d = down;
    down = null; if (st.edit) st.edit.selDrag = false;
    $('[data-c="boxsel"]').style.display = "none";
    showLasso(null);
    if (!d || d.b !== 0) return;
    if (d.pen) { penUp(d, e); return; }
    const moved = Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4, E = st.edit;
    if (E) {
      if (d.turn && !d.alt) tellTurn();
      if (d.alt || (d.turn && (moved || E.tool !== "select"))) return;
      if (d.brush) { brushEnd(E); return; }
      if (E.tool !== "select") return; // ブラシの道具では、何もない所からなぞっても、選択を変えない
      const p = at(e), q = at({ clientX: d.x, clientY: d.y });
      if (d.sel === "brush") { attachGizmo(); renderMesh(); return; }
      if (!moved) { selectNear(E, p.x, p.y, d.mode); return; }
      if (d.poly) { selectLasso(E, d.poly, d.mode); return; }
      selectRect(E, Math.min(p.x, q.x), Math.min(p.y, q.y), Math.max(p.x, q.x), Math.max(p.y, q.y), d.mode);
      return;
    }
    if (moved && d.objBox) { const p = at(e), q = at({ clientX: d.x, clientY: d.y }); boxSelect(Math.min(p.x, q.x), Math.min(p.y, q.y), Math.max(p.x, q.x), Math.max(p.y, q.y), d); return; }
    if (moved) return;
    const h = pick(e);
    if (!h) { if (!e.shiftKey) selectObj(null); return; }
    if (h.joint?.startsWith("x:")) { if (e.shiftKey) { st.jsel.splice(+h.joint.slice(2), 1); updateOverlays(); need(); } return; }
    if (h.joint && !e.shiftKey) { selectObj(h.obj.id, h.joint); return; }
    // Shift+クリックで、くっつける点を足す: 関節の印、またはほかの人物・物の好きな所(人物は一番近い関節)
    if (e.shiftKey && st.joint && !st.joint.startsWith("s:") && !(h.joint?.startsWith("p:") && st.joint.startsWith("p:") && st.sel === h.obj?.id)) {
      const pt = h.joint ? (h.joint.startsWith("p:") ? h.joint : "j:" + h.joint) : null;
      let add = null;
      if (pt) add = { id: h.obj.id, pt };
      else if (h.obj?.kind === "doll" && h.hit?.point) {
        const J = h.obj.node.userData.dj; let bn = null, bd = Infinity;
        for (const n of MARK_J) if (J?.[n]) { const dd = J[n].getWorldPosition(new THREE.Vector3()).distanceTo(h.hit.point); if (dd < bd) { bd = dd; bn = n; } }
        if (bn) add = { id: h.obj.id, pt: "j:" + bn };
      } else if (h.obj && h.hit?.point && h.acc == null) { h.obj.node.updateMatrixWorld(true); add = { id: h.obj.id, pt: "center", lo: h.obj.node.worldToLocal(h.hit.point.clone()).toArray() }; }
      if (add) {
        st.jsel ||= [];
        const i = st.jsel.findIndex((x) => x.id === add.id && x.pt === add.pt && !add.lo);
        if (i >= 0) st.jsel.splice(i, 1); else st.jsel.push(add);
        updateOverlays(); need();
        notify(T("{0} か所を選んでいます。Ctrl+G で、選んだ所をくっつけます(Ctrl+Alt+G で外す)", st.jsel.length + 1), "info");
        return;
      }
    }
    // Shift+クリックで部品を足す・外す(部品の複数選択)
    if (h.joint?.startsWith("p:") && e.shiftKey) {
      if (!st.joint?.startsWith("p:") || st.sel !== h.obj.id) { selectObj(h.obj.id, h.joint); return; }
      if (h.joint !== st.joint) { if (st.pjs?.has(h.joint)) st.pjs.delete(h.joint); else (st.pjs ||= new Set()).add(h.joint); }
      updateOverlays(); renderSide(); need(); return;
    }
    if (h.ppt != null) { st.ppt = h.ppt; attachGizmo(); renderSide(); need(); return; }
    // 人物の持っている小物をクリック: 人物を選び、その小物を選んだ状態にする(Delete キーで外す)
    if (h.acc != null && h.obj.kind === "doll" && h.obj.spec.acc[h.acc]) {
      selectObj(h.obj.id); st.accSel = h.acc; st.atab = "person"; st.dtab = h.obj?.spec?.acc?.[h.acc]?.id === "strand" ? "hair" : "acc"; attachGizmo();
      const cat = D.accDef(h.obj.spec.acc[h.acc].id)?.[1]; if (cat) st.accCat = cat;
      renderSide();
      notify(T("小物「{0}」を選びました。Delete キーで外せます", T(D.accDef(h.obj.spec.acc[h.acc].id)?.[2] || "")), "info");
      return;
    }
    clickSelect(h.obj, e);
  });
  cv.addEventListener("dblclick", (e) => { if (st.like) return;
    if (st.path) { finishPath(); return; }
    if (st.edit) return;
    const h = pick(e);
    if (h?.obj) fitTo([h.obj]);
  });
  cv.addEventListener("contextmenu", (e) => e.preventDefault());
  vp.addEventListener("dragover", (e) => { if ([...(e.dataTransfer?.items || [])].some((i) => i.kind === "file")) { e.preventDefault(); vp.classList.add("drop"); } });
  vp.addEventListener("dragleave", () => vp.classList.remove("drop"));
  vp.addEventListener("drop", (e) => {
    vp.classList.remove("drop");
    const fs = [...(e.dataTransfer?.files || [])];
    if (!fs.length) return;
    e.preventDefault();
    importFiles(fs);
  });
}
// 左ボタンで物を選ぶか(髪などを画面で描く・動かす間は、その操作が優先)
const lmbSelect = () => !st.lmbCam && !st.edit && !st.path && !st.draw && !st.skEdit;
// 囲んだ範囲に一部でも入っている物を、まとめて選ぶ(Shift で足す・Ctrl で外す)。グループの物は、まとめて選ぶ
// 3D の画面を押している間と、離した直後は、右のメニューの見えている所を動かさない(選んだ物が変わって欄の高さが変わっても、同じ欄が同じ位置に見えるようにする)
let pinned = null;
function pinSide(from = null) {
  const sd = ui?.querySelector(".side"); if (!sd) return; const t0 = sd.getBoundingClientRect().top, a = [...sd.children].filter((e) => e.offsetParent && e.dataset.sec), el = (from && from.closest?.(".side") === sd && a.find((e) => e.contains(from))) || a.find((e) => e.getBoundingClientRect().top >= t0 - 2) || a[a.length - 1]; if (!el) return; pinned?.stop();
  const me = (pinned = { up: 0, stop() { if (pinned === me) pinned = null; removeEventListener("pointerup", rel, true); removeEventListener("pointercancel", rel, true); sd.removeEventListener("wheel", me.stop); sd.removeEventListener("pointerdown", me.stop, true); } }), y = el.getBoundingClientRect().top - t0, top = sd.scrollTop, rel = () => { me.up = performance.now(); };
  addEventListener("pointerup", rel, true); addEventListener("pointercancel", rel, true); sd.addEventListener("wheel", me.stop, { passive: true }); sd.addEventListener("pointerdown", me.stop, true);
  const pad = (n) => { let p = sd.querySelector(":scope>.sidepad"); if (!p) { if (!n) return; p = document.createElement("div"); p.className = "sidepad"; sd.append(p); } p.style.cssText = `flex:none;height:${n}px`; };
  const step = () => {
    if (pinned !== me || !sd.isConnected) return; const live = el.isConnected && el.offsetParent, d = live ? el.getBoundingClientRect().top - sd.getBoundingClientRect().top - y : top - sd.scrollTop;
    if (Math.abs(d) > 0.5) { const want = sd.scrollTop + d, p = sd.querySelector(":scope>.sidepad")?.offsetHeight || 0, need = Math.ceil(want + sd.clientHeight - (sd.scrollHeight - p)); if (need > p) pad(need); sd.scrollTop = want; }
    if (me.up && performance.now() - me.up > 900) { me.stop(); return; } requestAnimationFrame(step);
  }; requestAnimationFrame(step);
}
function boxSelect(x0, y0, x1, y1, m) {
  const v = new THREE.Vector3(), hit = [];
  const inside = (P, step) => { for (let i = 0; i + 2 < P.length; i += 3 * step) { v.set(P[i], P[i + 1], P[i + 2]).project(g.cam); if (v.z > -1 && v.z < 1) { const x = (v.x + 1) / 2 * g.vw, y = (1 - v.y) / 2 * g.vh; if (x >= x0 && x <= x1 && y >= y0 && y <= y1) return true; } } return false; };
  for (const o of st.objs) {
    if (o.hidden || o.locked) continue;
    o.node.updateMatrixWorld(true);
    const ms = D.posedMeshes(THREE, o.node).filter(({ m: q }) => objOfNode(q) === o);
    if (ms.some(({ P }) => inside(P, P.length > 60000 ? 3 : 1))) hit.push(o);
  }
  // 面の途中だけを囲んだとき(大きな箱・床など)は、真ん中に見えている物
  if (!hit.length) { const r = g.renderer.domElement.getBoundingClientRect(), h = pick({ clientX: r.left + (x0 + x1) / 2, clientY: r.top + (y0 + y1) / 2 }); if (h?.obj && !h.obj.locked) hit.push(h.obj); }
  const ids = new Set(hit.flatMap((o) => groupOf(o)).map((o) => o.id)), all = m.shift || m.ctrl ? new Set(selAll().map((x) => x.id)) : new Set();
  for (const id of ids) if (m.ctrl) all.delete(id); else all.add(id);
  const L = [...all]; st.msel = new Set(L.slice(1)); selectObj(L[0] ?? null, null, true);
}
function setOrbitButtons() {
  const M = THREE.MOUSE, edit = !!st.edit || !!st.path || lmbSelect();
  // ホイールのボタン: ドラッグで回転・Shift+ドラッグで移動(左・右ボタン・ホイールは今までどおり)
  g.oc.mouseButtons = edit ? { LEFT: null, MIDDLE: M.ROTATE, RIGHT: M.PAN } : { LEFT: M.ROTATE, MIDDLE: M.ROTATE, RIGHT: M.PAN };
  $('[data-c="vhint"]').textContent = T(st.lmbCam && st.edit ? (st.edit.tool === "select" ? "クリックで点を選ぶ・Shift+ドラッグで囲んで足す・Ctrl+ドラッグで外す・ドラッグで回転・右ドラッグで移動・Tab で編集を終わる" : "物の上をなぞって形を変える([ と ] でブラシの大きさ)・物の無い所からのドラッグで回転・右ドラッグで移動・Tab で編集を終わる") : st.path ? "クリックで点を置く(なぞると手描きの線)・点をドラッグで動かす・Alt+クリックで曲線のハンドル・最初の点を押すと輪・Backspace で 1 つ戻す・ダブルクリックか Enter で完成・Esc でやめる(Alt+ドラッグか中ボタンのドラッグで回転)"
    : st.edit ? (st.edit.tool === "select" ? "クリック・ドラッグで点を選ぶ(Shift で追加・Ctrl で外す)・Alt+ドラッグか中ボタンのドラッグで回転・右ドラッグで移動・Tab で編集を終わる"
      : "なぞって形を変える([ と ] でブラシの大きさ)・Alt+ドラッグか中ボタンのドラッグで回転・右ドラッグで移動・Tab で編集を終わる") : "");
  // ふだんの操作の説明は画面に重ねず、マウスを載せたときに出す(画面を広く使う)
  $('[data-c="vp"]').title = T(!st.lmbCam ? "クリックで物を選ぶ・ドラッグで囲んでまとめて選ぶ(Shift で足す・Ctrl で外す)・ホイールのボタンか Alt+左のドラッグで回転・右ドラッグで移動・ホイールで拡大縮小(G 動かす・R 回す・S 大きさ)" : "ドラッグかホイールのボタンのドラッグで回転・右ドラッグか Shift+ホイールのボタンのドラッグで移動・ホイールで拡大縮小・物をクリックで選ぶ(G 動かす・R 回す・S 大きさ)");
}

// ---------------------------------------------------------------- カメラ
function camAngles() {
  const v = g.cam.position.clone().sub(g.oc.target), d = v.length() || 1;
  return { az: Math.atan2(v.x, v.z) * R2D, el: Math.asin(clamp(v.y / d, -1, 1)) * R2D, dist: d };
}
function setCam(az, el, dist) {
  const a = az * D2R, e = clamp(el, -89, 89) * D2R, t = g.oc.target;
  g.cam.position.set(t.x + Math.sin(a) * Math.cos(e) * dist, t.y + Math.sin(e) * dist, t.z + Math.cos(a) * Math.cos(e) * dist);
  g.cam.lookAt(t); g.oc.update(); need();
}
function syncCam() {
  if (!ui) return;
  const a = camAngles();
  for (const [k, v] of [["cam.az", a.az], ["cam.el", a.el], ["cam.dist", a.dist], ["cam.fov", g.cam.fov]]) for (const el of $$(`[data-k="${k}"]`)) if (document.activeElement !== el) el.value = r2(v, k === "cam.dist" ? 2 : 0);
}
function camPreset(k) {
  const a = camAngles();
  const P = { front: [0, 5], back: [180, 5], right: [-90, 5], left: [90, 5], top: [a.az, 89], low: [a.az, -18], high: [a.az, 50] }[k];
  if (P) setCam(P[0], P[1], a.dist);
}
// 選んだ点にカメラを合わせる
function fitPts(E) {
  const b = new THREE.Box3(), v = new THREE.Vector3();
  for (let k = 0; k < E.W; k++) if (E.sel[k]) b.expandByPoint(v.fromArray(E.wp, k * 3));
  fitBox(b.expandByScalar(0.03));
}
function fitTo(objs) { fitBox(visBox(objs)); }
function fitBox(b) {
  if (b.isEmpty()) return;
  const s = b.getBoundingSphere(new THREE.Sphere());
  const a = camAngles(), dist = Math.max(0.3, (s.radius / Math.sin((g.cam.fov * D2R) / 2)) * 1.05);
  g.oc.target.copy(s.center);
  setCam(a.az, a.el, dist);
  applyLight();
}

// ---------------------------------------------------------------- ポーズ・人物の操作
function poseDoll(o, p, ground = true) {
  if (!p) return;
  D.applyPose(o.node, p, THREE, { ground });
  let re = false;
  // ポーズに付いた表情: 前のポーズで変えた所(目を閉じるなど)は、まず元の表情へ戻す。自分で選び直した所と、目の形などの設定はそのまま
  const pf = o.spec.poseFace, F = { ...(o.spec.face || {}) };
  if (pf) { for (const k of Object.keys(pf.set)) if (F[k] === pf.set[k]) { if (pf.was[k] === undefined) delete F[k]; else F[k] = pf.was[k]; } delete o.spec.poseFace; re = true; }
  if (p.ex) {
    // ポーズに付いた表情を、人物の表情(VRM)に当てはめる
    const e = p.ex, f = {}, was = {};
    if (e.eyes === "closed") f.eyes = "blink";
    if (e.eyes === "smile" || e.mouth === "grin" || e.mouth === "smile") f.exp = "happy";
    if (e.mouth === "frown" || e.brows === "sad") f.exp = "sad";
    if (e.brows === "angry") f.exp = "angry";
    if (e.mouth === "open") f.mouth = "aa";
    if (e.mouth === "o") f.mouth = "oh";
    if (Object.keys(f).length) { for (const k of Object.keys(f)) if (F[k] !== undefined) was[k] = F[k]; Object.assign(F, f); o.spec.poseFace = { set: f, was }; re = true; }
  }
  if (re) o.spec.face = F;
  // ポーズの持ち物: ポーズで付けた物には印(auto)を付け、別のポーズにしたら、そのポーズで使わない物は外す。
  // 自分で付けた物・色や大きさを変えた物は残す。「持ち物も付ける」を切っていれば付けない
  if (!p.raw) {
    const want = st.pitems ? p.it || [] : [], n0 = o.spec.acc.length;
    o.spec.acc = o.spec.acc.filter((a) => !a.auto || want.some((w) => w.id === a.id));
    if (o.spec.acc.length !== n0) { re = true; st.accSel = null; }
    const add = [];
    for (const it of want) if (!o.spec.acc.some((a) => a.id === it.id)) { o.spec.acc.push({ ...it, auto: 1 }); add.push(T(D.accDef(it.id)?.[2] || "")); re = true; }
    if (add.length) ctx.notify(T("{0}を持たせました。物をクリックして Delete キーで外せます(ポーズを変えると自動で外れます)", add.join("・")), "info");
  }
  if (re) refill(o);
  autoKey(o);
}
function applyPose1(id) {
  const o = selObj();
  if (o?.kind !== "doll") { notify("先に人物を選んでください", "info"); return; }
  const it = D.POSE_MAP.get(id) || customPoses().find((x) => x.id === id);
  if (!it) return;
  pushUndo();
  leavePair(o);
  const before = st.pscope !== "all" || st.pstay || st.pnorot ? D.getRaw(o.node) : null;
  poseDoll(o, it.raw ? { raw: it.raw } : it.p);
  // 回転させない: 人物の向き(腰の左右の向き)は今のまま
  if (before && st.pnorot) { const r = D.getRaw(o.node); if (r.hips && before.hips) { r.hips = [r.hips[0], before.hips[1], r.hips[2]]; D.setRaw(o.node, r, { reset: true }); } }
  if (before && st.pstay) { const r = D.getRaw(o.node); if (r._hp && before._hp) { r._hp = [before._hp[0], r._hp[1], before._hp[2]]; D.setRaw(o.node, r, { reset: true }); } }
  // 上半身だけ・下半身だけ: 範囲の外の関節は今のポーズのまま
  if (before && st.pscope !== "all") { D.setRaw(o.node, mergeScope(before, D.getRaw(o.node), st.pscope), { reset: true }); if (st.pscope === "lower") D.groundDoll(o.node, THREE); autoKey(o); }
  st.pair = null;
  touch(); renderSide(); need();
}
const UPPER_J = (n) => /^(spine|chest|neck|head|clav|arm|fore|hand|f\d\d)/.test(n), LOWER_J = (n) => n === "_hp" || /^(hips|thigh|shin|foot|toe)/.test(n);
function mergeScope(old, neu, scope) {
  if (scope === "all") return neu;
  const take = scope === "upper" ? UPPER_J : LOWER_J, out = { ...old };
  for (const [k, v] of Object.entries(neu)) if (take(k)) out[k] = v;
  return out;
}
// 2 人のポーズをやめて、1 人だけ別のポーズにするとき: 2 人をつないだくっつきを外し、持ち上がっていた人を床に戻す
function leavePair(o) {
  const P = st.pair; if (!P || (P.a !== o.id && P.b !== o.id)) return;
  st.links = st.links.filter((L) => !L.pair || !([L.a.id, L.b.id].includes(P.a) && [L.a.id, L.b.id].includes(P.b)));
  drawLinks();
  const b = byId(P.b); if (b?.kind !== "doll" || !P.base) return;
  if (Math.abs(b.node.position.y - P.base.p.y) > 0.002 || Math.abs(D.lowOf(THREE, b.node)) > 0.01) { b.node.position.y = P.base.p.y; D.groundDoll(b.node, THREE); autoKey(b); }
}
function partnerOf(o) {
  const ds = st.objs.filter((x) => x.kind === "doll" && x !== o && !x.hidden);
  if (!ds.length) return null;
  const p = o.node.getWorldPosition(new THREE.Vector3());
  return ds.sort((a, b) => a.node.getWorldPosition(new THREE.Vector3()).distanceTo(p) - b.node.getWorldPosition(new THREE.Vector3()).distanceTo(p))[0];
}
async function applyPair(id, roles = null) {
  await ensureDef();
  const item = D.POSES2.find((x) => x[0] === id);
  if (!item) return;
  let a, b, base;
  if (roles) { [a, b] = roles; base = st.pair?.base; }
  else {
    a = selObj();
    if (a?.kind !== "doll") { notify("先に人物を選んでください", "info"); return; }
    const P = st.pair;
    // 2 人を選んでいれば、その 2 人で(Shift+クリックで 2 人目を選ぶ)
    b = selAll().find((x) => x !== a && x.kind === "doll") || null;
    b ||= P && (P.a === a.id || P.b === a.id) ? byId(P.a === a.id ? P.b : P.a) : null;
    b ||= partnerOf(a);
  }
  pushUndo();
  if (!b) { b = newDoll(a.spec.sex === "f" ? "m" : "f", a.spec.model === "chibi"); addObj(b, { select: false, place: false }); }
  base ||= { p: a.node.position.clone(), q: a.node.quaternion.clone() };
  const stay = st.pstay && !roles, bp = stay ? { p: b.node.position.clone(), q: b.node.quaternion.clone() } : null;
  if (!stay) { a.node.position.copy(base.p); a.node.quaternion.copy(base.q); }
  poseDoll(a, item[2]);
  poseDoll(b, D.pairPoseB(item));
  if (stay) {
    // 位置を移動しない: 2 人とも今の位置・向きのまま、ポーズだけ付ける
    b.node.position.copy(bp.p); b.node.quaternion.copy(bp.q);
  } else {
  const [ox, oz, ory = 0, oy = 0] = item[4], s = ((a.node.userData.dm?.H || 1.6) / 1.6) * a.node.scale.y;
  b.node.position.copy(base.p).add(new THREE.Vector3(ox * s, 0, oz * s).applyQuaternion(base.q));
  b.node.quaternion.copy(base.q).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ory * D2R));
  if (oy) b.node.userData.dj.hips.position.y += (oy * s) / (b.node.scale.y || 1);
  // 触れる所を合わせる(体の大きさが違っても、膝枕なら頭がひざに乗るように)
  D.solvePair(THREE, a.node, b.node, id);
  }
  // 触れている所をくっつける(前のポーズのくっつきは外す)
  st.links = st.links.filter((L) => !L.pair || !([L.a.id, L.b.id].includes(a.id) && [L.a.id, L.b.id].includes(b.id)));
  if (st.linkAuto) { a.node.updateMatrixWorld(true); b.node.updateMatrixWorld(true); for (const [w, fp, lp] of D.pairLinks(id)) { const L = addLink(w ? b : a, fp, w ? a : b, lp, "a"); L.pair = id; } }
  drawLinks(); // 前のポーズの、くっつきの印を残さない
  autoKey(a); autoKey(b);
  st.pair = { id, a: a.id, b: b.id, base };
  touch(); renderSide(); renderLayers(); fitShadow(); need();
}
function swapPair() {
  const P = st.pair, a = P && byId(P.a), b = P && byId(P.b);
  if (!a || !b) { notify("先に 2 人のポーズを選んでください", "info"); return; }
  applyPair(P.id, [b, a]);
}
const customPoses = () => lsGet("poses", []);
function mirrorPose(o) { pushUndo(); D.setRaw(o.node, D.mirrorRaw(D.getRaw(o.node), o.node), { reset: true }); D.groundDoll(o.node, THREE); autoKey(o); touch(); renderSide(); need(); }
function handPose(o, name, side) {
  pushUndo();
  const raw = {};
  for (const L of side === "B" ? ["L", "R"] : [side]) Object.assign(raw, D.handRaw(L, name));
  D.setRaw(o.node, raw);
  autoKey(o); touch(); need();
}

// ---------------------------------------------------------------- メッシュ編集(点の選択・変形・ブラシ)
// TRELLIS.2 の 70 万面のような大きなメッシュでも動くように、点は型付き配列で持つ。
// 同じ位置にある頂点(絵の切れ目など)はひとつの「点」として一緒に動かす。
const EDIT_MAX = 6000000;
const ETOOLS = [["select", "選ぶ"], ["grab", "つまんで動かす"], ["smooth", "なめらかにする"], ["inflate", "ふくらませる"], ["deflate", "へこませる"], ["flatten", "平らにする"]];
function geoCopy(geo) {
  const attrs = {};
  for (const [n, a] of Object.entries(geo.attributes)) attrs[n] = { array: a.array.slice(), itemSize: a.itemSize, normalized: a.normalized };
  return { attrs, index: geo.index ? geo.index.array.slice() : null, groups: geo.groups.map((x) => ({ ...x })), morph: { ...geo.morphAttributes }, rel: geo.morphTargetsRelative };
}
function geoPut(geo, c) {
  for (const n of Object.keys(geo.attributes)) if (!c.attrs[n]) geo.deleteAttribute(n);
  for (const [n, a] of Object.entries(c.attrs)) geo.setAttribute(n, new THREE.BufferAttribute(a.array, a.itemSize, a.normalized));
  geo.setIndex(c.index ? new THREE.BufferAttribute(c.index, 1) : null);
  geo.clearGroups(); for (const x of c.groups) geo.addGroup(x.start, x.count, x.materialIndex);
  if (c.morph) { const mc = Object.values(c.morph)[0]?.[0]?.count, had = Object.values(geo.morphAttributes)[0]?.[0]?.count; if (had !== undefined && mc !== had) geo.dispose(); geo.morphAttributes = { ...c.morph }; geo.morphTargetsRelative = c.rel; }
  geo.computeBoundingBox(); geo.computeBoundingSphere();
}
const geoBytes = (c) => Object.values(c.attrs).reduce((s, a) => s + a.array.byteLength, 0) + (c.index ? c.index.byteLength : 0);
const geoOwner = new WeakMap();
function ownGeo(mesh) {
  mesh.geometry = baseGeo(mesh); // アニメ調の陰影のために向きを入れ替えた形ではなく、元の形を使う
  if (geoOwner.get(mesh.geometry) === mesh) return mesh.geometry;
  const geo = mesh.geometry.clone();
  for (const n of ["position", "normal"]) {
    const a = geo.attributes[n];
    if (a && (a.isInterleavedBufferAttribute || !(a.array instanceof Float32Array) || a.normalized || a.itemSize !== 3)) {
      const f = new Float32Array(a.count * 3);
      for (let i = 0; i < a.count; i++) { f[i * 3] = a.getX(i); f[i * 3 + 1] = a.getY(i); f[i * 3 + 2] = a.getZ(i); }
      geo.setAttribute(n, new THREE.BufferAttribute(f, 3));
    }
  }
  if (!geo.attributes.normal) geo.computeVertexNormals();
  if (!geo.index) { const n = geo.attributes.position.count, ix = new Uint32Array(n); for (let i = 0; i < n; i++) ix[i] = i; geo.setIndex(new THREE.BufferAttribute(ix, 1)); }
  mesh.geometry = geo; geoOwner.set(geo, mesh);
  return geo;
}
function weldGeo(geo, P = geo.attributes.position.array) {
  const n = P.length / 3, b = new THREE.Box3().setFromArray(P), size = Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z) || 1, q = 1e6 / size;
  let cap = 1; while (cap < n * 2) cap <<= 1;
  const tab = new Int32Array(cap).fill(-1), gid = new Int32Array(n), rep = new Int32Array(n), Q = new Int32Array(n * 3);
  let W = 0;
  for (let i = 0; i < n; i++) {
    const x = Math.round((P[i * 3] - b.min.x) * q), y = Math.round((P[i * 3 + 1] - b.min.y) * q), z = Math.round((P[i * 3 + 2] - b.min.z) * q);
    Q[i * 3] = x; Q[i * 3 + 1] = y; Q[i * 3 + 2] = z;
    let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & (cap - 1);
    for (;;) {
      const j = tab[h];
      if (j < 0) { tab[h] = i; gid[i] = W; rep[W++] = i; break; }
      if (Q[j * 3] === x && Q[j * 3 + 1] === y && Q[j * 3 + 2] === z) { gid[i] = gid[j]; break; }
      h = (h + 1) & (cap - 1);
    }
  }
  const mStart = new Int32Array(W + 1);
  for (let i = 0; i < n; i++) mStart[gid[i] + 1]++;
  for (let w = 0; w < W; w++) mStart[w + 1] += mStart[w];
  const fill = mStart.slice(0, W), mIdx = new Int32Array(n);
  for (let i = 0; i < n; i++) mIdx[fill[gid[i]]++] = i;
  return { gid, W, rep: rep.slice(0, W), mStart, mIdx };
}
function editTargets(o) { return meshesOf(o).filter((m) => m.geometry?.attributes?.position && !m.isInstancedMesh && (o.kind !== "doll" || (isVisible(m) && !m.userData.noEdit))); }
// 画面に描いている面の番号(隠した材質・ふちの線・服の下で描かない肌は除く)
function shownTris(m) {
  const geo = m.geometry, ix = geo.index, cnt = ix ? ix.count : geo.attributes.position.count, at = ix ? (i) => ix.getX(i) : (i) => i, F = geo.attributes.ccaCull, out = [], seen = new Set();
  const list = Array.isArray(m.material) ? geo.groups.map((x) => [m.material[x.materialIndex], x.start, x.count]) : [[m.material, 0, cnt]];
  for (const [mt, st0, n] of list) {
    if (!mt || mt.isOutline || mt.visible === false || seen.has(st0)) continue; seen.add(st0);
    for (let t = st0, e = Math.min(cnt, st0 + n); t + 2 < e; t += 3) { const a = at(t), b = at(t + 1), c = at(t + 2); if (F && (F.getX(a) > 0.5) + (F.getX(b) > 0.5) + (F.getX(c) > 0.5) >= 2) continue; out.push(a, b, c); }
  }
  return new Uint32Array(out);
}
// 骨・表情などで動いているメッシュ: 点ごとの「形 → 画面の位置」の行列と、骨の前の形の差(モーフ)
function skinMap(m) {
  const geo = m.geometry, n = geo.attributes.position.count, inf = m.morphTargetInfluences, MP = geo.morphAttributes.position, rel = geo.morphTargetsRelative;
  let mo = null;
  if (inf && MP) for (let k = 0; k < MP.length; k++) if (inf[k]) { mo ||= new Float32Array(n * 3); const a = MP[k], b = geo.attributes.position, w = inf[k]; for (let i = 0; i < n; i++) { mo[i * 3] += (a.getX(i) - (rel ? 0 : b.getX(i))) * w; mo[i * 3 + 1] += (a.getY(i) - (rel ? 0 : b.getY(i))) * w; mo[i * 3 + 2] += (a.getZ(i) - (rel ? 0 : b.getZ(i))) * w; } }
  if (!m.isSkinnedMesh || !m.skeleton || !geo.attributes.skinIndex) return mo ? { mo } : null;
  m.skeleton.update?.();
  const pre = m.bindMode === "detached" ? new THREE.Matrix4().multiplyMatrices(m.matrixWorld, m.bindMatrixInverse) : new THREE.Matrix4();
  const B = m.skeleton.bones.map((b, i) => (b ? pre.clone().multiply(b.matrixWorld).multiply(m.skeleton.boneInverses[i]).multiply(m.bindMatrix) : m.matrixWorld).elements);
  return { mo, B, si: geo.attributes.skinIndex, sw: geo.attributes.skinWeight, bind: m.bindMatrix, bindI: m.bindMatrix.clone().invert() };
}
const _S = new Float64Array(16), _Q = new Float64Array(9);
// 点 i(形の中の番号)の「形 → 画面の位置」の行列
function matAt(it, i, o = _S) {
  const k = it.sk;
  if (!k?.B) { const e = it.mesh.matrixWorld.elements; for (let q = 0; q < 16; q++) o[q] = e[q]; return o; }
  o.fill(0);
  for (let j = 0; j < 4; j++) { const w = k.sw.getComponent(i, j); if (!w) continue; const e = k.B[k.si.getComponent(i, j)]; if (e) for (let q = 0; q < 16; q++) o[q] += e[q] * w; }
  return o;
}
function inv3(m, o = _Q) {
  const a = m[0], b = m[4], c = m[8], d = m[1], e = m[5], f = m[9], g0 = m[2], h = m[6], i = m[10], A = e * i - f * h, B = c * h - b * i, C = b * f - c * e, det = a * A + d * B + g0 * C;
  if (Math.abs(det) < 1e-12) return null;
  o[0] = A / det; o[1] = B / det; o[2] = C / det; o[3] = (f * g0 - d * i) / det; o[4] = (a * i - c * g0) / det; o[5] = (c * d - a * f) / det; o[6] = (d * h - e * g0) / det; o[7] = (b * g0 - a * h) / det; o[8] = (a * e - b * d) / det;
  return o;
}
// 点 k の、骨を付ける前の姿勢での位置(左右対称はこの姿勢で考える。ポーズを付けていても左右がずれない)
function restMat(E, k) { const it = E.items[E.im[k]], M = new THREE.Matrix4().fromArray(matAt(it, it.rep[k - it.base])); return it.sk?.B ? M.multiply(it.sk.bindI) : M.multiply(it.mesh.matrixWorld.clone().invert()).multiply(E.o.node.matrixWorld); }
function startEdit() {
  const o = selObj();
  if (!o) { notify("先に物を選んでください", "info"); return; }
  if (o.kind === "path") { notify("パスは「オブジェクト」で点を動かせます。形を自由に変えるときは「メッシュに変換」します", "info"); return; }
  if (o.kind === "doll") nprDoll(o, false);
  const meshes = editTargets(o);
  if (!meshes.length) { notify("編集できる形がありません", "info"); return; }
  if (st.path) stopPathDraw(false);
  try {
    const items = [];
    let base = 0, fb = 0;
    if (o.kind === "doll") D.tailRest(o.node);
    const doll = o.kind === "doll", open = doll ? D.meditOpen(o.node, o.spec, st.objs.some((x) => x !== o && x.spec?.medit && x.spec.medit === o.spec.medit)) : null;
    if (doll) o.node.updateMatrixWorld(true);
    for (const mesh of meshes) {
      let geo, P, N, I, L = null;
      if (doll) { L = open(mesh); geo = mesh.geometry; P = L.P; N = L.N; I = shownTris(mesh); if (!I.length) continue; }
      else { geo = ownGeo(mesh); if (!geo.index) setIndex(geo, triIndex(geo)); /* 「角ばって表示」のあとは番号の表が無い */ P = geo.attributes.position.array; N = geo.attributes.normal?.array; I = geo.index.array; }
      const w = weldGeo(geo, P);
      items.push({ mesh, geo, base, fbase: fb, P, N, I, L, sk: skinMap(mesh), ...w });
      base += w.W; fb += Math.floor(I.length / 3);
    }
    if (!items.length) { notify("編集できる形がありません", "info"); return; }
    if (base > EDIT_MAX) throw new Error(T("点が多すぎるため編集できません({0} 点まで)", EDIT_MAX.toLocaleString()));
    const E = { o, doll, sk: items.some((it) => it.sk), items, W: base, F: fb, im: new Uint16Array(base), wp: new Float32Array(base * 3), sel: new Uint8Array(base), ns: 0, ver: 0, tool: st.ed.tool || "select" };
    items.forEach((it, m) => E.im.fill(m, it.base, it.base + it.W));
    // 画面に出ていない面だけの点(服の下で描かない肌・どの面にも使っていない点など)は、選ばない・動かさない
    { E.off = new Uint8Array(base).fill(1); for (const it of items) for (let t = 0; t < it.I.length; t++) E.off[it.base + it.gid[it.I[t]]] = 0; }
    st.edit = E;
    syncWorld(E);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(E.wp, 3));
    E.col = new Uint8Array(base * 4);
    geo.setAttribute("color", new THREE.BufferAttribute(E.col, 4, true));
    geo.setAttribute("elen", new THREE.BufferAttribute(edgeLens(E), 1));
    E.uni = { px: { value: 1 }, pr: { value: 1 }, un: { value: 1 } };
    E.pts = new THREE.Points(geo, editMat(E, true));
    E.pts.userData.helper = "points"; E.pts.renderOrder = 997; E.pts.frustumCulled = false;
    const eg = new THREE.BufferGeometry(); // 面のふちの線(点と同じ位置・色を使う)
    for (const n of ["position", "color", "elen"]) eg.setAttribute(n, geo.attributes[n]);
    eg.setIndex(new THREE.BufferAttribute(edgeIndex(E), 1));
    E.wire = new THREE.LineSegments(eg, editMat(E, false));
    E.wire.userData.helper = "points"; E.wire.renderOrder = 996; E.wire.frustumCulled = false;
    E.pts.onBeforeRender = E.wire.onBeforeRender = (r, sc, cam) => { const h = r.getDrawingBufferSize(_dbs ||= new THREE.Vector2()).y; E.uni.px.value = h * cam.projectionMatrix.elements[5] / 2; E.uni.pr.value = Math.max(1, h / Math.max(1, g.vh)); };
    g.extra.add(E.wire, E.pts); editPlain(E, true);
    paintSel(E);
    if (st.ed.xray) setXray(true);
    g.tc.detach();
    setOrbitButtons();
    showBrush(null);
    showMeshSec();
    renderSide(); need();
  } catch (e) { st.edit = null; notify(`${T("編集を始められませんでした")}: ${e.message}`, "error"); }
}
function showMeshSec() {
  const s = $('.side > [data-sec="mesh"]'); if (!s) return;
  // 「オブジェクト」の欄から始めたときは、道具を、押したボタンのすぐ下に出す(右のメニューを動かさない)。終わったら「メッシュ編集」の欄へ戻す
  const tools = $('[data-c="meshp"]'), from = st.editFrom === "obj" ? $('.side > [data-sec="obj"]') : null; if (from && tools) from.append(tools); else s.classList.remove("sec-folded");
  renderMesh();
}
function fitPoints(E) {
  const b = new THREE.Box3(), v = new THREE.Vector3();
  for (let k = 0; k < E.W; k++) if (!E.ns || E.sel[k]) b.expandByPoint(v.fromArray(E.wp, k * 3));
  if (b.isEmpty()) return;
  const sp = b.getBoundingSphere(new THREE.Sphere()), a = camAngles();
  g.oc.target.copy(sp.center);
  setCam(a.az, a.el, Math.max(0.05, (Math.max(sp.radius, 0.02) / Math.sin((g.cam.fov * D2R) / 2)) * 1.1));
}
function startEditSoon() {
  busy(T("編集の準備をしています…"));
  setTimeout(() => { try { startEdit(); } finally { busy(""); } }, 30);
}
let _dbs = null;
// 点と線は、画面での面の細かさに合わせて大きさ・濃さを変える。細かすぎて模様が隠れる所では出さず、近づくと出る(選んだ点はいつも出す)
function editMat(E, dots) {
  return new THREE.ShaderMaterial({
    uniforms: E.uni, transparent: true, depthWrite: false, depthTest: !st.ed.xray,
    vertexShader: `attribute vec4 color; attribute float elen; uniform float px, pr, un; varying vec4 vC;
void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); float w = max(1e-5, -mv.z), sp = elen * px / w / pr; mv.xyz *= 0.998; gl_Position = projectionMatrix * mv; vC = color;
${dots ? `if (color.a > 0.9) gl_PointSize = clamp(sp * 0.55, 6.0, 9.0) * pr; else { float f = smoothstep(4.0, 9.0, sp) * un * step(0.1, color.a); gl_PointSize = clamp(sp * 0.32, 1.5, 5.0) * pr; vC.a = f; if (f < 0.02) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`
    : `float d = min(1.6, 0.6 + 0.4 * pr); vC.a = color.a > 0.9 ? 1.0 : (0.1 + 0.35 * smoothstep(1.0, 6.0, sp)) * d * (0.6 + 0.4 * un) * step(0.1, color.a);`} }`,
    fragmentShader: `varying vec4 vC; void main() { ${dots ? "vec2 q = gl_PointCoord - 0.5; if (dot(q, q) > 0.25) discard;" : ""} if (vC.a < 0.02) discard; gl_FragColor = vC;
#include <colorspace_fragment>
}` });
}
// 点ごとの、まわりの辺の長さ(ワールド)
function edgeLens(E) {
  const s = new Float32Array(E.W), n = new Uint16Array(E.W), mn = new Float32Array(E.W).fill(Infinity), p = E.wp;
  for (const it of E.items) {
    const I = it.I, G = it.gid, b = it.base;
    for (let t = 0; t + 2 < I.length; t += 3) for (let j = 0; j < 3; j++) {
      const a = b + G[I[t + j]], c = b + G[I[t + (j + 1) % 3]]; if (a === c) continue;
      const d = Math.hypot(p[a * 3] - p[c * 3], p[a * 3 + 1] - p[c * 3 + 1], p[a * 3 + 2] - p[c * 3 + 2]);
      if (d > 0) { if (d < mn[a]) mn[a] = d; if (d < mn[c]) mn[c] = d; }
      if (n[a] < 65535) { s[a] += d; n[a]++; } if (n[c] < 65535) { s[c] += d; n[c]++; }
    }
  }
  for (let k = 0; k < E.W; k++) s[k] = n[k] ? Math.min(s[k] / n[k], mn[k] * 1.4) : 1; // 片方向だけ細かい形(髪の束など)でも、点で模様が隠れないように
  return s;
}
function edgeIndex(E) {
  const A = adjOf(E), out = new Uint32Array(A.list.length);
  let w = 0;
  for (let k = 0; k < E.W; k++) for (let j = A.start[k]; j < A.start[k + 1]; j++) if (A.list[j] > k) { out[w++] = k; out[w++] = A.list[j]; }
  return out.slice(0, w);
}
function endEdit(silent = false) {
  const E = st.edit;
  if (!E) return;
  setTimeout(() => { if (E.o.matp?.npr?.on && !st.edit && st.objs.includes(E.o)) applyMats(E.o); }, 0);
  setXray(false);
  for (const x of [E.pts, E.wire]) { g.extra.remove(x); x.geometry.dispose(); x.material.dispose(); }
  editPlain(E, false);
  st.edit = null; if (!silent) { const s = $('.side > [data-sec="mesh"]'), t = $('[data-c="meshp"]'); if (s && t && t.parentElement !== s) s.append(t); st.editFrom = ""; }
  showBrush(null); showLasso(null);
  g.tc.detach();
  setOrbitButtons();
  if (!silent) { attachGizmo(); renderSide(); }
  need();
}
// 編集している間は、描くときだけスカートを脚の外へ押し出す動きを止めて、見えている形と、点・線をぴったり同じにする
function editPlain(E, on) {
  if (!on) { for (const [u, v] of E.plain || []) u.value = v; E.plain = null; return; }
  if (!E.doll) return; E.plain = new Map();
  E.o.node.traverse((m) => { if (m.isMesh) for (const x of [m.material, m.userData.toon].flat()) { const u = x?.uniforms?.ccaColOn || x?.userData?.colOn; if (u && u.value && !E.plain.has(u)) { E.plain.set(u, u.value); u.value = 0; } } });
}
function setXray(on) {
  const E = st.edit;
  if (!E) return;
  for (const it of E.items) for (const m of [].concat(it.mesh.material)) {
    if (!m || !!m.userData.xr === !!on) continue;
    if (on) { m.userData.xr = { transparent: m.transparent, opacity: m.opacity, depthWrite: m.depthWrite, alphaTest: m.alphaTest }; Object.assign(m, { transparent: true, opacity: m.opacity * 0.4, depthWrite: false, alphaTest: 0 }); }
    else { Object.assign(m, m.userData.xr); delete m.userData.xr; }
    if (m.uniforms?.opacity) m.uniforms.opacity.value = m.opacity;
    m.needsUpdate = true;
  }
  E.pts.material.depthTest = E.wire.material.depthTest = !on;
  need();
}
// 物の今の向き・位置での、点の位置(ワールド座標)を作り直す
function syncWorld(E) {
  E.o.node.updateMatrixWorld(true);
  for (const it of E.items) {
    const P = it.P, wp = E.wp, sk = it.sk, mo = sk?.mo; let e = it.mesh.matrixWorld.elements;
    for (let w = 0; w < it.W; w++) {
      const i = it.rep[w] * 3, x = P[i] + (mo ? mo[i] : 0), y = P[i + 1] + (mo ? mo[i + 1] : 0), z = P[i + 2] + (mo ? mo[i + 2] : 0), k = (it.base + w) * 3;
      if (sk?.B) e = matAt(it, it.rep[w]);
      wp[k] = e[0] * x + e[4] * y + e[8] * z + e[12]; wp[k + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; wp[k + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    }
    it.inv = it.mesh.matrixWorld.clone().invert().elements;
    it.nm = new THREE.Matrix3().getNormalMatrix(it.mesh.matrixWorld).elements;
  }
  E.ver++;
  if (E.pts) { E.pts.geometry.attributes.position.needsUpdate = true; E.pts.geometry.computeBoundingSphere(); }
}
function paintSel(E) {
  const C = E.col, S = E.sel, br = 255, bg = 106, bb = 0;
  let ns = 0;
  for (let k = 0; k < E.W; k++) { if (E.off?.[k]) S[k] = 0; const s = S[k], i = k * 4; ns += s; C[i] = s ? br : 5; C[i + 1] = s ? bg : 6; C[i + 2] = s ? bb : 9; C[i + 3] = s ? 255 : E.off?.[k] ? 0 : 128; } // 選んだ点はオレンジ、ほかは黒
  E.ns = ns;
  E.pts.geometry.attributes.color.needsUpdate = true;
  showPts(E);
  need();
}
// 線(メッシュ)は、点がどれだけ細かくても、どの道具でも、いつも出す。ブラシのときは点だけ隠す(「選んだ点だけに効かせる」のときは、どこに効くか分かるように選んだ点だけ出す)
function showPts(E) { const sel = E.tool === "select"; E.uni.un.value = sel ? 1 : 0; E.wire.visible = true; E.pts.visible = sel || (st.ed.mask && E.ns > 0); need(); }
// 点 k をワールド座標 (x, y, z) に置く(同じ位置の頂点もまとめて)
function setPoint(E, k, x, y, z) {
  const it = E.items[E.im[k]], w = k - it.base, e = it.inv, P = it.P;
  if (it.sk) {
    const mo = it.sk.mo;
    for (let j = it.mStart[w]; j < it.mStart[w + 1]; j++) {
      const i = it.mIdx[j], m = matAt(it, i), q = inv3(m); if (!q) continue;
      const a = x - m[12], b = y - m[13], c = z - m[14];
      for (let r = 0; r < 3; r++) P[i * 3 + r] = q[r * 3] * a + q[r * 3 + 1] * b + q[r * 3 + 2] * c - (mo ? mo[i * 3 + r] : 0);
    }
    E.wp[k * 3] = x; E.wp[k * 3 + 1] = y; E.wp[k * 3 + 2] = z;
    return;
  }
  const lx = e[0] * x + e[4] * y + e[8] * z + e[12], ly = e[1] * x + e[5] * y + e[9] * z + e[13], lz = e[2] * x + e[6] * y + e[10] * z + e[14];
  for (let j = it.mStart[w]; j < it.mStart[w + 1]; j++) { const i = it.mIdx[j] * 3; P[i] = lx; P[i + 1] = ly; P[i + 2] = lz; }
  E.wp[k * 3] = x; E.wp[k * 3 + 1] = y; E.wp[k * 3 + 2] = z;
}
// つながっている点(となり)と、点を使う面の一覧(必要になったときに作る)
function adjOf(E) {
  if (E.adj) return E.adj;
  const deg = new Int32Array(E.W + 1);
  for (const it of E.items) { const I = it.I, G = it.gid, b = it.base; for (let t = 0; t + 2 < I.length; t += 3) { deg[b + G[I[t]] + 1] += 2; deg[b + G[I[t + 1]] + 1] += 2; deg[b + G[I[t + 2]] + 1] += 2; } }
  for (let k = 0; k < E.W; k++) deg[k + 1] += deg[k];
  const fill = deg.slice(0, E.W), L = new Int32Array(deg[E.W]);
  for (const it of E.items) {
    const I = it.I, G = it.gid, b = it.base;
    for (let t = 0; t + 2 < I.length; t += 3) {
      const a = b + G[I[t]], c = b + G[I[t + 1]], d = b + G[I[t + 2]];
      L[fill[a]++] = c; L[fill[a]++] = d; L[fill[c]++] = a; L[fill[c]++] = d; L[fill[d]++] = a; L[fill[d]++] = c;
    }
  }
  const start = new Int32Array(E.W + 1), out = new Int32Array(L.length);
  let w = 0;
  for (let k = 0; k < E.W; k++) {
    const row = L.subarray(deg[k], deg[k + 1]).sort();
    start[k] = w;
    let last = -1;
    for (const v of row) if (v !== last && v !== k) { out[w++] = v; last = v; }
  }
  start[E.W] = w;
  return (E.adj = { start, list: out.slice(0, w) });
}
function vfOf(E) {
  if (E.vf) return E.vf;
  const cnt = new Int32Array(E.W + 1);
  for (const it of E.items) { const I = it.I, G = it.gid, b = it.base; for (let t = 0; t < I.length - 2; t += 3) { cnt[b + G[I[t]] + 1]++; cnt[b + G[I[t + 1]] + 1]++; cnt[b + G[I[t + 2]] + 1]++; } }
  for (let k = 0; k < E.W; k++) cnt[k + 1] += cnt[k];
  const fill = cnt.slice(0, E.W), L = new Int32Array(cnt[E.W]);
  for (const it of E.items) { const I = it.I, G = it.gid, b = it.base; for (let t = 0, f = it.fbase; t < I.length - 2; t += 3, f++) { L[fill[b + G[I[t]]]++] = f; L[fill[b + G[I[t + 1]]]++] = f; L[fill[b + G[I[t + 2]]]++] = f; } }
  return (E.vf = { start: cnt, list: L });
}
// 点のまわりの面から、なめらかな法線を作り直す(同じ位置の頂点は同じ向きにする)
// soft: なめらかにしたとき。元のでこぼこに合わせた向きが残ると、陰影と輪郭線(面の向きへふくらませて描く)が元の形のまま出っ張るので、今の形の向きへ近づける
function renorm(E, ks, soft = 0) {
  const vf = vfOf(E), dirty = new Set();
  for (const k of ks) {
    const it = E.items[E.im[k]], w = k - it.base, N = it.N;
    if (!N) continue;
    const [nx, ny, nz] = faceN(E, vf, it, k);
    if (E.doll) { // 人物の面の向きは作者が整えてあるので、作り直さず、面が傾いた分だけ回す
      const r0 = E.rec?.get(k), g0 = E.gn?.get(k); dirty.add(it); if (!r0 || !g0) continue;
      _qn.setFromUnitVectors(_v0.set(...g0), _v1.set(nx, ny, nz));
      for (let j = 0; j < r0.length; j += 7) { const i = r0[j] * 3; _v0.set(r0[j + 4], r0[j + 5], r0[j + 6]).applyQuaternion(_qn); if (soft) { const l = _v0.length() || 1; _v0.multiplyScalar((1 - soft) / l).addScaledVector(_v1, soft); if (_v0.lengthSq() < 1e-6) _v0.copy(_v1); _v0.normalize().multiplyScalar(l); } N[i] = _v0.x; N[i + 1] = _v0.y; N[i + 2] = _v0.z; }
      continue;
    }
    for (let j = it.mStart[w]; j < it.mStart[w + 1]; j++) { const i = it.mIdx[j] * 3; N[i] = nx; N[i + 1] = ny; N[i + 2] = nz; }
    dirty.add(it);
  }
  for (const it of dirty) if (it.geo.attributes.normal) it.geo.attributes.normal.needsUpdate = true;
}
let _qn, _v0, _v1;
function faceN(E, vf, it, k) {
  const P = it.P, I = it.I; _qn ||= new THREE.Quaternion(); _v0 ||= new THREE.Vector3(); _v1 ||= new THREE.Vector3();
  let nx = 0, ny = 0, nz = 0;
  for (let j = vf.start[k]; j < vf.start[k + 1]; j++) {
    const t = (vf.list[j] - it.fbase) * 3, a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    nx += uy * vz - uz * vy; ny += uz * vx - ux * vz; nz += ux * vy - uy * vx;
  }
  const l = Math.hypot(nx, ny, nz);
  return l ? [nx / l, ny / l, nz / l] : [0, 1, 0];
}
function ringOf(E, ks) {
  const A = adjOf(E), s = new Set(ks);
  for (const k of ks) for (let j = A.start[k]; j < A.start[k + 1]; j++) s.add(A.list[j]);
  return s;
}
function geoChanged(E, bounds = false) {
  for (const it of E.items) { if (E.doll && !it.own) continue; it.geo.attributes.position.needsUpdate = true; if (bounds && !E.doll) { it.geo.computeBoundingSphere(); it.geo.computeBoundingBox(); } }
  E.pts.geometry.attributes.position.needsUpdate = true;
  if (bounds) E.pts.geometry.computeBoundingSphere();
  E.ver++; E.dm = null;
  need();
}
// ---- 元に戻す用の記録(動いた点だけを覚える)
function recBegin(E) { E.rec = new Map(); E.gn = E.doll ? new Map() : null; }
function recTouch(E, ks) {
  const R = E.rec;
  if (!R) return;
  const vf = E.doll ? vfOf(E) : null;
  for (const k of ks) {
    if (R.has(k)) continue;
    const it = E.items[E.im[k]], w = k - it.base, P = it.P, N = it.N, rows = [];
    if (E.doll) { if (!it.own) { it.geo = D.meditOwn(THREE, it.mesh); it.own = true; } E.gn.set(k, faceN(E, vf, it, k)); }
    for (let j = it.mStart[w]; j < it.mStart[w + 1]; j++) { const i = it.mIdx[j]; rows.push(i, P[i * 3], P[i * 3 + 1], P[i * 3 + 2], N ? N[i * 3] : 0, N ? N[i * 3 + 1] : 0, N ? N[i * 3 + 2] : 0); }
    R.set(k, rows);
  }
}
function recCommit(E) {
  const R = E.rec;
  E.rec = null;
  if (!R || !R.size) return;
  const per = new Map();
  for (const [k, rows] of R) { const it = E.items[E.im[k]]; if (!per.has(it)) per.set(it, []); per.get(it).push(rows); }
  const parts = [];
  for (const [it, list] of per) {
    const n = list.reduce((s, r) => s + r.length / 7, 0), idx = new Int32Array(n), pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3);
    let q = 0;
    for (const r of list) for (let j = 0; j < r.length; j += 7, q++) { idx[q] = r[j]; pos.set([r[j + 1], r[j + 2], r[j + 3]], q * 3); nrm.set([r[j + 4], r[j + 5], r[j + 6]], q * 3); }
    if (E.doll) { // 人物は、元の形との差で覚える(体型などを変えて作り直しても使えるように)
      const { B, BN, rec } = it.L;
      for (let j = 0; j < n; j++) for (let c = 0; c < 3; c++) { const i = idx[j] * 3 + c; pos[j * 3 + c] -= B[i]; nrm[j * 3 + c] -= BN[i]; rec.D[i] = it.P[i] - B[i]; rec.DN[i] = it.N[i] - BN[i]; }
      parts.push({ rec, idx, pos, nrm });
    } else parts.push({ geo: it.geo, idx, pos, nrm });
  }
  st.undo.push({ geoDiff: true, o: E.o, parts });
  if (st.undo.length > MAX_UNDO) st.undo.shift();
  st.redo = [];
  if (!E.doll) E.o.edited = true;
  refreshHd(); touch();
}
function swapDiff(s) {
  for (const p of s.parts) {
    const P = p.rec ? p.rec.D : p.geo.attributes.position.array, N = p.rec ? p.rec.DN : p.geo.attributes.normal?.array;
    for (let q = 0; q < p.idx.length; q++) {
      const i = p.idx[q] * 3;
      for (let c = 0; c < 3; c++) {
        let t = P[i + c]; P[i + c] = p.pos[q * 3 + c]; p.pos[q * 3 + c] = t;
        if (N) { t = N[i + c]; N[i + c] = p.nrm[q * 3 + c]; p.nrm[q * 3 + c] = t; }
      }
    }
    if (p.rec) continue;
    p.geo.attributes.position.needsUpdate = true;
    if (N) p.geo.attributes.normal.needsUpdate = true;
    p.geo.computeBoundingSphere(); p.geo.computeBoundingBox();
  }
  if (s.o.kind === "doll" && s.parts[0]?.rec) { D.meditApply(THREE, s.o.node, s.o.spec); if (st.edit?.o === s.o) for (const it of st.edit.items) it.geo = it.mesh.geometry; }
  if (st.edit && st.edit.o === s.o) { syncWorld(st.edit); st.edit.dm = null; if (st.edit.ns) placePivot(); attachGizmo(); }
  touch(); need();
}
// ---- 画面上の位置と、見えているかどうか
function projOf(E) {
  const key = `${g.cam.matrixWorld.elements.join()}|${g.cam.projectionMatrix.elements.join()}|${E.ver}|${g.vw}x${g.vh}`;
  if (E.pj?.key === key) return E.pj;
  g.cam.updateMatrixWorld();
  const M = new THREE.Matrix4().multiplyMatrices(g.cam.projectionMatrix, g.cam.matrixWorldInverse).elements, W = E.W, p = E.wp;
  const sx = new Float32Array(W), sy = new Float32Array(W), vz = new Float32Array(W), w2 = g.vw / 2, h2 = g.vh / 2;
  for (let k = 0; k < W; k++) {
    const x = p[k * 3], y = p[k * 3 + 1], z = p[k * 3 + 2], cw = M[3] * x + M[7] * y + M[11] * z + M[15];
    vz[k] = cw;
    if (cw <= 1e-6) { sx[k] = -1e9; sy[k] = -1e9; continue; }
    sx[k] = ((M[0] * x + M[4] * y + M[8] * z + M[12]) / cw + 1) * w2;
    sy[k] = (1 - (M[1] * x + M[5] * y + M[9] * z + M[13]) / cw) * h2;
  }
  return (E.pj = { key, sx, sy, vz });
}
const DEPTH_VS = `varying float vD;
#include <common>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
void main() {
#include <morphinstance_vertex>
#include <begin_vertex>
#include <morphtarget_vertex>
#include <skinbase_vertex>
#include <skinning_vertex>
#include <project_vertex>
vD = -mvPosition.z; }`;
const DEPTH_FS = "uniform float far;\nvarying float vD;\nvoid main() { float v = floor(clamp(vD / far, 0.0, 1.0) * 16777215.0); float r = floor(v / 65536.0); float gg = floor((v - r * 65536.0) / 256.0); float b = v - r * 65536.0 - gg * 256.0; gl_FragColor = vec4(r, gg, b, 255.0) / 255.0; }";
// 編集中の物だけを描いて、画面の各ピクセルでの奥行きを読む
function depthOf(E) {
  if (E.stroke?.dm) return E.stroke.dm;
  const w = Math.max(1, Math.round(g.vw)), h = Math.max(1, Math.round(g.vh));
  const key = `${g.cam.matrixWorld.elements.join()}|${g.cam.projectionMatrix.elements.join()}|${E.ver}|${w}x${h}`;
  if (E.dm?.key === key) return E.dm;
  const r = g.renderer;
  g.drt ||= new THREE.WebGLRenderTarget(w, h);
  if (g.drt.width !== w || g.drt.height !== h) g.drt.setSize(w, h);
  g.dmat ||= new THREE.ShaderMaterial({ vertexShader: DEPTH_VS, fragmentShader: DEPTH_FS, uniforms: { far: { value: g.cam.far } }, side: THREE.DoubleSide });
  g.dmat.uniforms.far.value = g.cam.far;
  const LAYER = 7, cam = g.cam.clone();
  cam.layers.set(LAYER);
  for (const it of E.items) it.mesh.layers.enable(LAYER);
  const bg = g.scene.background, ov = g.scene.overrideMaterial, rt = r.getRenderTarget(), cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(), au = r.shadowMap.autoUpdate;
  try {
    g.scene.background = null; g.scene.overrideMaterial = g.dmat; r.shadowMap.autoUpdate = false;
    r.setRenderTarget(g.drt); r.setClearColor(0xffffff, 1); r.clear(); r.render(g.scene, cam);
  } finally {
    g.scene.background = bg; g.scene.overrideMaterial = ov; r.shadowMap.autoUpdate = au; r.setRenderTarget(rt); r.setClearColor(cc, ca);
    for (const it of E.items) it.mesh.layers.disable(LAYER);
  }
  const buf = new Uint8Array(w * h * 4);
  r.readRenderTargetPixels(g.drt, 0, 0, w, h, buf);
  const D = new Float32Array(w * h), far = g.cam.far;
  for (let i = 0; i < w * h; i++) D[i] = ((buf[i * 4] * 65536 + buf[i * 4 + 1] * 256 + buf[i * 4 + 2]) / 16777215) * far;
  need();
  return (E.dm = { key, w, h, D, far });
}
function depthAt(dm, x, y, rad = 1) {
  let mx = 0;
  const cx = Math.floor(x), cy = dm.h - 1 - Math.floor(y);
  for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
    const px = cx + dx, py = cy + dy;
    if (px < 0 || py < 0 || px >= dm.w || py >= dm.h) { mx = dm.far; continue; }
    mx = Math.max(mx, dm.D[py * dm.w + px]);
  }
  return mx;
}
function visibleFn(E) {
  if (st.ed.xray) return () => true;
  const dm = depthOf(E), pj = projOf(E);
  // 人物は服のすぐ下に肌があるので、重なりを細かく見分ける(肌まで一緒に選ばない)
  if (E.doll) return (k) => !E.off?.[k] && pj.vz[k] <= depthAt(dm, pj.sx[k], pj.sy[k]) + Math.max(5e-5, pj.vz[k] * 0.0003);
  return (k) => !E.off?.[k] && pj.vz[k] <= depthAt(dm, pj.sx[k], pj.sy[k]) + Math.max(1e-4, pj.vz[k] * 0.006);
}
// 画面の (x, y) にある面の位置(ワールド座標)。なければ null
function surfAt(E, x, y) {
  const dm = depthOf(E), cx = Math.floor(x), cy = dm.h - 1 - Math.floor(y);
  if (cx < 0 || cy < 0 || cx >= dm.w || cy >= dm.h) return null;
  const d = dm.D[cy * dm.w + cx];
  if (d >= dm.far * 0.999) return null;
  const ndc = new THREE.Vector3((x / g.vw) * 2 - 1, 1 - (y / g.vh) * 2, 0.5).unproject(g.cam), dir = ndc.sub(g.cam.position).normalize();
  const fwd = g.cam.getWorldDirection(new THREE.Vector3());
  return g.cam.position.clone().add(dir.multiplyScalar(d / Math.max(1e-6, dir.dot(fwd))));
}
const pxToWorld = (d) => (2 * d * Math.tan((g.cam.fov * D2R) / 2)) / Math.max(1, g.vh);
// ---- 選択
function applySel(E, ks, mode) {
  const S = E.sel;
  if (mode === "set") S.fill(0);
  for (const k of ks) S[k] = mode === "del" ? 0 : 1;
  paintSel(E); attachGizmo(); renderMesh();
}
function selectRect(E, x0, y0, x1, y1, mode) {
  const pj = projOf(E), vis = visibleFn(E), out = [];
  for (let k = 0; k < E.W; k++) { const x = pj.sx[k], y = pj.sy[k]; if (x >= x0 && x <= x1 && y >= y0 && y <= y1 && vis(k)) out.push(k); }
  applySel(E, out, mode);
}
function selectNear(E, x, y, mode) {
  const pj = projOf(E), vis = visibleFn(E);
  let best = -1, bd = 14 * 14;
  for (let k = 0; k < E.W; k++) { const dx = pj.sx[k] - x, dy = pj.sy[k] - y, d = dx * dx + dy * dy; if (d < bd && vis(k)) { bd = d; best = k; } }
  applySel(E, best >= 0 ? [best] : [], mode);
}
function selectLasso(E, poly, mode) {
  if (poly.length < 3) return;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of poly) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const pj = projOf(E), vis = visibleFn(E), out = [];
  for (let k = 0; k < E.W; k++) {
    const x = pj.sx[k], y = pj.sy[k];
    if (x < x0 || x > x1 || y < y0 || y > y1) continue;
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside; }
    if (inside && vis(k)) out.push(k);
  }
  applySel(E, out, mode);
}
function selectCircle(E, x, y, r, mode) {
  const pj = projOf(E), vis = visibleFn(E), out = [], r2 = r * r;
  for (let k = 0; k < E.W; k++) { const dx = pj.sx[k] - x, dy = pj.sy[k] - y; if (dx * dx + dy * dy <= r2 && vis(k)) out.push(k); }
  const S = E.sel;
  for (const k of out) S[k] = mode === "del" ? 0 : 1;
  paintSel(E);
}
function selectLinked(E) {
  const A = adjOf(E), S = E.sel, q = [];
  for (let k = 0; k < E.W; k++) if (S[k]) q.push(k);
  while (q.length) { const k = q.pop(); for (let j = A.start[k]; j < A.start[k + 1]; j++) { const v = A.list[j]; if (!S[v]) { S[v] = 1; q.push(v); } } }
  paintSel(E); attachGizmo(); renderMesh();
}
function growSel(E, grow) {
  const A = adjOf(E), S = E.sel, ch = [];
  for (let k = 0; k < E.W; k++) {
    if (grow ? S[k] : !S[k]) continue;
    for (let j = A.start[k]; j < A.start[k + 1]; j++) if (grow ? S[A.list[j]] : !S[A.list[j]]) { ch.push(k); break; }
  }
  for (const k of ch) S[k] = grow ? 1 : 0;
  paintSel(E); attachGizmo(); renderMesh();
}
function placePivot() {
  const E = st.edit, S = E.sel, p = E.wp;
  let x = 0, y = 0, z = 0, n = 0;
  for (let k = 0; k < E.W; k++) if (S[k]) { x += p[k * 3]; y += p[k * 3 + 1]; z += p[k * 3 + 2]; n++; }
  n = Math.max(1, n);
  g.pivot.position.set(x / n, y / n, z / n); g.pivot.quaternion.identity(); g.pivot.scale.set(1, 1, 1);
  g.pivot.updateMatrixWorld(true);
}
// ---- 左右対称(物の X = 0 の面で折り返した相手の点)
function mirrorOf(E) {
  if (E.mir) return E.mir;
  const inv = E.o.node.matrixWorld.clone().invert().elements, W = E.W, p = E.wp, L = new Float32Array(W * 3);
  let mn = Infinity, mx = -Infinity;
  for (let k = 0; k < W; k++) {
    const x = p[k * 3], y = p[k * 3 + 1], z = p[k * 3 + 2];
    if (E.sk) { const q = E.items[E.im[k]], r = q.rep[k - q.base] * 3; if (q.sk?.B) { const mo = q.sk.mo, v = new THREE.Vector3(q.P[r] + (mo ? mo[r] : 0), q.P[r + 1] + (mo ? mo[r + 1] : 0), q.P[r + 2] + (mo ? mo[r + 2] : 0)).applyMatrix4(q.sk.bind); L[k * 3] = v.x; L[k * 3 + 1] = v.y; L[k * 3 + 2] = v.z; mn = Math.min(mn, v.y); mx = Math.max(mx, v.y); continue; } }
    L[k * 3] = inv[0] * x + inv[4] * y + inv[8] * z + inv[12]; L[k * 3 + 1] = inv[1] * x + inv[5] * y + inv[9] * z + inv[13]; L[k * 3 + 2] = inv[2] * x + inv[6] * y + inv[10] * z + inv[14];
    mn = Math.min(mn, L[k * 3 + 1]); mx = Math.max(mx, L[k * 3 + 1]);
  }
  const tol = Math.max(1e-6, (mx - mn) * 1e-3), cell = (v) => Math.floor(v / tol), grid = new Map(), key = (a, b, c) => `${a},${b},${c}`;
  for (let k = 0; k < W; k++) { const kk = key(cell(L[k * 3]), cell(L[k * 3 + 1]), cell(L[k * 3 + 2])); let a = grid.get(kk); if (!a) grid.set(kk, (a = [])); a.push(k); }
  const mir = new Int32Array(W).fill(-1);
  for (let k = 0; k < W; k++) {
    const x = -L[k * 3], y = L[k * 3 + 1], z = L[k * 3 + 2], cx = cell(x), cy = cell(y), cz = cell(z);
    let best = -1, bd = tol * tol;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) for (const q of grid.get(key(cx + a, cy + b, cz + c)) || []) {
      const d = (L[q * 3] - x) ** 2 + (L[q * 3 + 1] - y) ** 2 + (L[q * 3 + 2] - z) ** 2;
      if (d < bd) { bd = d; best = q; }
    }
    mir[k] = best;
  }
  E.L = L; E.tolMid = tol;
  return (E.mir = mir);
}
function nearK(A, W, x, y, z, off) { let b = -1, bd = Infinity; for (let k = 0; k < W; k++) { if (off?.[k]) continue; const d = (A[k * 3] - x) ** 2 + (A[k * 3 + 1] - y) ** 2 + (A[k * 3 + 2] - z) ** 2; if (d < bd) { bd = d; b = k; } } return b; }
// 骨のある形: 画面の点 → 骨の前の姿勢 → 左右を返す → 今のポーズの反対側。[返した先へ直す関数, その向きの関数]
function mirrorSkin(E, x, y, z) {
  mirrorOf(E);
  const k = nearK(E.wp, E.W, x, y, z, E.off), A = restMat(E, k).invert(), r = new THREE.Vector3(x, y, z).applyMatrix4(A), q = nearK(E.L, E.W, -r.x, r.y, r.z, E.off), B = restMat(E, q), F = new THREE.Matrix4().makeScale(-1, 1, 1);
  return B.multiply(F).multiply(A);
}
// 点 k の動いた先 (x, y, z) を、反対側の点 m の動く先にする
function mirrorTo(E, k, m, x, y, z) {
  if (!E.sk) return mirrorPoint(E, x, y, z);
  const v = new THREE.Vector3(x, y, z).applyMatrix4(restMat(E, k).invert()); v.x = -v.x; return v.applyMatrix4(restMat(E, m));
}
// 左右を返す面。体の真ん中が原点からずれている形は、形から真ん中を見つけて使う(顔や体が二重にならないように)
const MIDS = new WeakMap();
function midOf(E) {
  const key = E.o.node; let R = MIDS.get(key); if (R) return R;
  const I = new THREE.Matrix4().makeScale(-1, 1, 1); R = { n: [1, 0, 0], d: 0, M: I };
  if (!E.sk && !E.doll) {
    const inv = key.matrixWorld.clone().invert(), v = new THREE.Vector3(), L = new Float32Array(E.W * 3);
    for (let k = 0; k < E.W; k++) v.fromArray(E.wp, k * 3).applyMatrix4(inv).toArray(L, k * 3);
    const m = midPlane(L);
    if (m) { const [a, b, c] = m.n, d = m.d; R = { n: m.n, d, M: new THREE.Matrix4().set(1 - 2 * a * a, -2 * a * b, -2 * a * c, 2 * a * d, -2 * a * b, 1 - 2 * b * b, -2 * b * c, 2 * b * d, -2 * a * c, -2 * b * c, 1 - 2 * c * c, 2 * c * d, 0, 0, 0, 1) }; }
  }
  MIDS.set(key, R); return R;
}
function mirrorPoint(E, x, y, z) {
  if (E.sk) return new THREE.Vector3(x, y, z).applyMatrix4(mirrorSkin(E, x, y, z));
  const M = E.o.node.matrixWorld;
  return new THREE.Vector3(x, y, z).applyMatrix4(M.clone().invert()).applyMatrix4(midOf(E).M).applyMatrix4(M);
}
// ---- まわりの点も一緒に動かす(面に沿った距離で、なだらかに)
function softWeights(E, seeds, R) {
  const A = adjOf(E), p = E.wp, dist = new Map(), heap = [];
  const push = (k, d) => { heap.push([d, k]); let i = heap.length - 1; while (i > 0) { const j = (i - 1) >> 1; if (heap[j][0] <= heap[i][0]) break; [heap[i], heap[j]] = [heap[j], heap[i]]; i = j; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[i], heap[m]] = [heap[m], heap[i]]; i = m; } } return top; };
  for (const k of seeds) { dist.set(k, 0); push(k, 0); }
  while (heap.length) {
    const [d, k] = pop();
    if (d > (dist.get(k) ?? Infinity)) continue;
    for (let j = A.start[k]; j < A.start[k + 1]; j++) {
      const v = A.list[j], nd = d + Math.hypot(p[v * 3] - p[k * 3], p[v * 3 + 1] - p[k * 3 + 1], p[v * 3 + 2] - p[k * 3 + 2]);
      if (nd < R && nd < (dist.get(v) ?? Infinity)) { dist.set(v, nd); push(v, nd); }
    }
  }
  const out = new Map();
  for (const [k, d] of dist) { const t = 1 - d / R; out.set(k, d === 0 ? 1 : t * t * (3 - 2 * t)); }
  return out;
}
// ---- ギズモで選んだ点を動かす・回す・大きさを変える
function startPointDrag() {
  const E = st.edit;
  placePivot();
  E.p0inv = g.pivot.matrixWorld.clone().invert();
  const seeds = [];
  for (let k = 0; k < E.W; k++) if (E.sel[k]) seeds.push(k);
  let wts = st.ed.soft && st.ed.radius > 0 ? softWeights(E, seeds, st.ed.radius) : new Map(seeds.map((k) => [k, 1]));
  const ks = [...wts.keys()], drag = { ks, ws: ks.map((k) => wts.get(k)), p0: ks.map((k) => [E.wp[k * 3], E.wp[k * 3 + 1], E.wp[k * 3 + 2]]), mirror: null };
  if (st.ed.mirror) {
    const mir = mirrorOf(E), own = new Set(ks), add = [];
    for (let i = 0; i < ks.length; i++) { const m = mir[ks[i]]; if (m >= 0 && m !== ks[i] && !own.has(m)) { own.add(m); add.push([m, i]); } }
    drag.mirror = add;
  }
  const all = [...ks, ...(drag.mirror || []).map((x) => x[0])];
  drag.ring = [...ringOf(E, all)];
  E.drag = drag;
  recBegin(E); recTouch(E, drag.ring);
}
function movePoints() {
  const E = st.edit, d = E?.drag;
  if (!d) return;
  g.pivot.updateMatrixWorld(true);
  const M = g.pivot.matrixWorld.clone().multiply(E.p0inv).elements, res = [];
  const mid = st.ed.mirror ? mirrorOf(E) && E.tolMid : 0, inv = E.o.node.matrixWorld.clone().invert(), W = E.o.node.matrixWorld;
  for (let i = 0; i < d.ks.length; i++) {
    const [x, y, z] = d.p0[i], w = d.ws[i];
    let nx = M[0] * x + M[4] * y + M[8] * z + M[12], ny = M[1] * x + M[5] * y + M[9] * z + M[13], nz = M[2] * x + M[6] * y + M[10] * z + M[14];
    nx = x + (nx - x) * w; ny = y + (ny - y) * w; nz = z + (nz - z) * w;
    if (st.ed.mirror && Math.abs(E.L[d.ks[i] * 3]) < mid) { const R = E.sk ? restMat(E, d.ks[i]) : null, v = new THREE.Vector3(nx, ny, nz).applyMatrix4(R ? R.clone().invert() : inv); v.x = 0; v.applyMatrix4(R || W); nx = v.x; ny = v.y; nz = v.z; }
    setPoint(E, d.ks[i], nx, ny, nz); res.push([nx, ny, nz]);
  }
  for (const [m, i] of d.mirror || []) { const v = mirrorTo(E, d.ks[i], m, ...res[i]); setPoint(E, m, v.x, v.y, v.z); }
  renorm(E, d.ring);
  geoChanged(E);
}
function endPointDrag() {
  const E = st.edit;
  if (!E?.drag) return;
  E.drag = null;
  geoChanged(E, true);
  recCommit(E);
  placePivot();
}
// ---- ブラシ(なぞって形を変える)
function brushStart(E, x, y) {
  const hit = surfAt(E, x, y);
  if (!hit) return false;
  const R = st.ed.bsize * pxToWorld(hit.distanceTo(g.cam.position)) / 2;
  E.stroke = { R, hit, x, y, n: 0, last: hit.clone(), dm: E.dm };
  recBegin(E);
  if (E.tool === "grab") {
    const reg = (c) => { const out = new Map(); const p = E.wp; for (let k = 0; k < E.W; k++) { if (st.ed.mask && E.ns && !E.sel[k]) continue; const d = Math.hypot(p[k * 3] - c.x, p[k * 3 + 1] - c.y, p[k * 3 + 2] - c.z); if (d < R) { const t = 1 - d / R; out.set(k, t * t * (3 - 2 * t)); } } return out; };
    const a = reg(hit), b = st.ed.mirror ? reg(mirrorPoint(E, hit.x, hit.y, hit.z)) : new Map();
    const pack = (m) => ({ ks: [...m.keys()], ws: [...m.values()], p0: [...m.keys()].map((k) => [E.wp[k * 3], E.wp[k * 3 + 1], E.wp[k * 3 + 2]]) });
    E.stroke.a = pack(a); E.stroke.b = pack(b);
    E.stroke.ring = [...ringOf(E, [...E.stroke.a.ks, ...E.stroke.b.ks])];
    recTouch(E, E.stroke.ring);
  } else dab(E, hit);
  return true;
}
function brushMove(E, x, y) {
  const S = E.stroke;
  if (!S) return;
  if (E.tool === "grab") {
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(g.cam.getWorldDirection(new THREE.Vector3()), S.hit);
    const at = (px, py) => { g.ray.setFromCamera(new THREE.Vector2((px / g.vw) * 2 - 1, 1 - (py / g.vh) * 2), g.cam); return g.ray.ray.intersectPlane(plane, new THREE.Vector3()); };
    const a = at(S.x, S.y), b = at(x, y);
    if (!a || !b) return;
    const D = b.sub(a);
    // 反対側の円には、左右を返した動きを加える。真ん中で円が重なる所は両方を合わせるので、真ん中がずれない
    const mv = new Map(), MM = E.sk && st.ed.mirror ? (S.mm ||= mirrorSkin(E, S.hit.x, S.hit.y, S.hit.z)) : null, o0 = MM ? null : mirrorPoint(E, 0, 0, 0), D2 = MM ? D.clone().applyMatrix3(new THREE.Matrix3().setFromMatrix4(MM)) : mirrorPoint(E, D.x, D.y, D.z).sub(o0);
    for (const [Q, d] of [[S.a, D], [S.b, D2]]) for (let i = 0; i < Q.ks.length; i++) { const w = Q.ws[i], k = Q.ks[i], m = mv.get(k); if (m) { m[1] += d.x * w; m[2] += d.y * w; m[3] += d.z * w; m[4] += w; m[5] = Math.max(m[5], w); } else mv.set(k, [Q.p0[i], d.x * w, d.y * w, d.z * w, w, w]); }
    for (const [k, [q, x, y, z, w, mx]] of mv) { const f = mx / w; setPoint(E, k, q[0] + x * f, q[1] + y * f, q[2] + z * f); }
    renorm(E, S.ring);
    geoChanged(E);
    return;
  }
  const hit = surfAt(E, x, y);
  if (!hit) return;
  if (hit.distanceTo(S.last) < S.R * 0.3) return;
  S.last.copy(hit);
  dab(E, hit);
  if (++S.n % 8 === 0) { S.dm = null; E.dm = null; S.dm = depthOf(E); }
}
function brushEnd(E) {
  if (!E.stroke) return;
  E.stroke = null;
  geoChanged(E, true);
  recCommit(E);
}
function dab(E, c) {
  const S = E.stroke, R = S.R, str = st.ed.bstr, centers = [c];
  if (st.ed.mirror) centers.push(mirrorPoint(E, c.x, c.y, c.z));
  const p = E.wp, A = E.tool === "smooth" ? adjOf(E) : null;
  for (const cc of centers) {
    const ks = [], ws = [];
    for (let k = 0; k < E.W; k++) {
      if (st.ed.mask && E.ns && !E.sel[k]) continue;
      const dx = p[k * 3] - cc.x, dy = p[k * 3 + 1] - cc.y, dz = p[k * 3 + 2] - cc.z, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < R * R) { const t = 1 - Math.sqrt(d2) / R; ks.push(k); ws.push(t * t * (3 - 2 * t)); }
    }
    if (!ks.length) continue;
    const ring = [...ringOf(E, ks)];
    recTouch(E, ring);
    // 点の法線(ワールド)
    const nOf = (k) => { const it = E.items[E.im[k]], N = it.N, i0 = it.mIdx[it.mStart[k - it.base]], i = i0 * 3, m = it.nm; if (!N) return [0, 1, 0]; const x = N[i], y = N[i + 1], z = N[i + 2]; let nx, ny, nz; if (it.sk?.B) { const e = matAt(it, i0); nx = e[0] * x + e[4] * y + e[8] * z; ny = e[1] * x + e[5] * y + e[9] * z; nz = e[2] * x + e[6] * y + e[10] * z; } else { nx = m[0] * x + m[3] * y + m[6] * z; ny = m[1] * x + m[4] * y + m[7] * z; nz = m[2] * x + m[5] * y + m[8] * z; } const l = Math.hypot(nx, ny, nz) || 1; return [nx / l, ny / l, nz / l]; };
    let cx = 0, cy = 0, cz = 0, ax = 0, ay = 0, az = 0, sw = 0;
    if (E.tool === "flatten") { for (let i = 0; i < ks.length; i++) { const k = ks[i], w = ws[i], n = nOf(k); cx += p[k * 3] * w; cy += p[k * 3 + 1] * w; cz += p[k * 3 + 2] * w; ax += n[0] * w; ay += n[1] * w; az += n[2] * w; sw += w; } cx /= sw; cy /= sw; cz /= sw; const l = Math.hypot(ax, ay, az) || 1; ax /= l; ay /= l; az /= l; }
    const out = [];
    for (let i = 0; i < ks.length; i++) {
      const k = ks[i], w = ws[i] * str, x = p[k * 3], y = p[k * 3 + 1], z = p[k * 3 + 2];
      if (E.tool === "smooth") {
        let sx = 0, sy = 0, sz = 0, n = 0;
        for (let j = A.start[k]; j < A.start[k + 1]; j++) { const v = A.list[j]; sx += p[v * 3]; sy += p[v * 3 + 1]; sz += p[v * 3 + 2]; n++; }
        if (!n) continue;
        out.push([k, x + (sx / n - x) * w * 0.6, y + (sy / n - y) * w * 0.6, z + (sz / n - z) * w * 0.6]);
      } else if (E.tool === "inflate" || E.tool === "deflate") {
        const n = nOf(k), s = (E.tool === "inflate" ? 1 : -1) * R * 0.04 * w;
        out.push([k, x + n[0] * s, y + n[1] * s, z + n[2] * s]);
      } else if (E.tool === "flatten") {
        const dd = (x - cx) * ax + (y - cy) * ay + (z - cz) * az;
        out.push([k, x - ax * dd * w * 0.5, y - ay * dd * w * 0.5, z - az * dd * w * 0.5]);
      }
    }
    for (const [k, x, y, z] of out) setPoint(E, k, x, y, z);
    renorm(E, ring, E.tool === "smooth" || E.tool === "flatten" ? 0.7 : 0);
  }
  geoChanged(E);
}
// ---- 形を整える操作(面の数が変わるものは、元に戻せるよう形ごと覚える)
function editOp(fn, label, topo = true) {
  const E = st.edit;
  if (!E) return;
  const o = E.o;
  busy(T("処理しています…"));
  setTimeout(() => {
    try {
      if (topo) { pushUndo([o]); fn(E); if (!E.doll) o.edited = true; endEdit(true); selectObj(o.id); startEdit(); touch(); label = E.said || label; }
      else { recBegin(E); fn(E); geoChanged(E, true); recCommit(E); paintSel(E); renderMesh(); }
      if (label) notify(label, "info");
    } catch (e) { notify(`${T("できませんでした")}: ${e.message}`, "error"); }
    finally { busy(""); }
  }, 30);
}
function triIndex(geo) {
  if (geo.index) return geo.index.array;
  const n = geo.attributes.position.count, a = new Uint32Array(n);
  for (let i = 0; i < n; i++) a[i] = i;
  return a;
}
function setIndex(geo, idx) { geo.setIndex(new THREE.BufferAttribute(idx instanceof Uint32Array ? idx : new Uint32Array(idx), 1)); }
function flipWinding(geo) {
  if (geo.index) { const ix = geo.index; for (let i = 0; i + 2 < ix.count; i += 3) { const t = ix.getX(i + 1); ix.setX(i + 1, ix.getX(i + 2)); ix.setX(i + 2, t); } return; }
  for (const a of Object.values(geo.attributes)) { const s = a.itemSize, A = a.array; for (let i = 0; i + 2 < a.count; i += 3) for (let c = 0; c < s; c++) { const t = A[(i + 1) * s + c]; A[(i + 1) * s + c] = A[(i + 2) * s + c]; A[(i + 2) * s + c] = t; } }
}
// 2 つの点の間の、骨の重み(強い順に 4 本)
function mixSkin(si, sw, a, b, t) {
  const m = new Map(); for (const [i, f] of [[a, 1 - t], [b, t]]) for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k) * f; if (w) { const q = si.getComponent(i, k); m.set(q, (m.get(q) || 0) + w); } }
  const L = [...m].sort((x, y) => y[1] - x[1]).slice(0, 4), s = L.reduce((x, y) => x + y[1], 0) || 1; while (L.length < 4) L.push([0, 0]);
  return L.map(([q, w]) => [q, w / s]);
}
// 使われなくなった頂点を詰める(書き出すファイルを小さくする)
function compactGeo(geo) {
  const I = geo.index.array, n = geo.attributes.position.count, map = new Int32Array(n).fill(-1);
  let m = 0;
  for (let i = 0; i < I.length; i++) if (map[I[i]] < 0) map[I[i]] = m++;
  if (m === n) return;
  for (const [name, a] of Object.entries(geo.attributes)) {
    const s = a.itemSize, src = a.array, dst = new src.constructor(m * s);
    for (let i = 0; i < n; i++) { const j = map[i]; if (j >= 0) for (let c = 0; c < s; c++) dst[j * s + c] = src[i * s + c]; }
    geo.setAttribute(name, new THREE.BufferAttribute(dst, s, a.normalized));
  }
  if (Object.keys(geo.morphAttributes).length) { // 表情などの形も同じように詰める
    const M = {}; for (const [name, L] of Object.entries(geo.morphAttributes)) M[name] = L.map((a) => { const s = a.itemSize, d = new Float32Array(m * s); for (let i = 0; i < n; i++) { const j = map[i]; if (j >= 0) for (let c = 0; c < s; c++) d[j * s + c] = a.getComponent(i, c); } return new THREE.BufferAttribute(d, s); });
    geo.dispose(); geo.morphAttributes = M;
  }
  const out = new Uint32Array(I.length);
  for (let i = 0; i < I.length; i++) out[i] = map[I[i]];
  setIndex(geo, out);
}
// 人物の点を消す: 形は変えず、消した点を使う面を描かないことにする(骨・体型の設定はそのまま使える)
function dollDelete(E) {
  const sel = E.items.map((it) => { const a = []; for (let w = 0; w < it.W; w++) if (E.sel[it.base + w]) for (let j = it.mStart[w]; j < it.mStart[w + 1]; j++) a.push(it.mIdx[j]); return a; });
  const open = D.meditOpen(E.o.node, E.o.spec, true); // 元に戻せるよう、記録を新しくする
  E.items.forEach((it, q) => { if (!sel[q].length) return; const L = open(it.mesh); L.rec.del ||= new Uint8Array(L.rec.n); for (const i of sel[q]) L.rec.del[i] = 1; });
  D.meditApply(THREE, E.o.node, E.o.spec);
}
// 人物を左右対称にする: 残す側で動かした分を、反対側の同じ所へ左右を返して写す
function dollSym(E, side) {
  const mir = mirrorOf(E), L = E.L, ks = [], out = [];
  let mn = Infinity, mx = -Infinity; for (let k = 0; k < E.W; k++) { mn = Math.min(mn, L[k * 3 + 1]); mx = Math.max(mx, L[k * 3 + 1]); }
  const tol = (mx - mn) * 0.02, v = new THREE.Vector3(), m3 = new THREE.Matrix3();
  for (const it of E.items) {
    const { rec } = it.L, bind = it.sk?.bind || new THREE.Matrix4(), cell = (a) => Math.floor(a / tol), grid = new Map(), F = m3.clone().setFromMatrix4(bind), G = F.clone().invert();
    const near0 = (x) => Math.abs(x) < E.tolMid;
    for (let w = 0; w < it.W; w++) { const k = (it.base + w) * 3; if (L[k] * side < -E.tolMid) continue; const h = `${cell(L[k])},${cell(L[k + 1])},${cell(L[k + 2])}`, a = grid.get(h); if (a) a.push(w); else grid.set(h, [w]); }
    for (let w = 0; w < it.W; w++) {
      const kk = it.base + w, k = kk * 3; if (E.off?.[kk]) continue;
      const d = new THREE.Vector3(), mid = near0(L[k]); if (!mid && L[k] * side > 0) continue;
      if (mid) { const i = it.rep[w] * 3; d.fromArray(rec.D, i).applyMatrix3(F); d.x = 0; }
      else {
        const x = -L[k], y = L[k + 1], z = L[k + 2], ex = mir[kk] >= it.base && mir[kk] < it.base + it.W ? [[0, mir[kk] - it.base]] : null, near = ex || [];
        if (!ex) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) for (const q of grid.get(`${cell(x) + a},${cell(y) + b},${cell(z) + c}`) || []) { const p = (it.base + q) * 3, r = Math.hypot(L[p] - x, L[p + 1] - y, L[p + 2] - z); if (r < tol) near.push([r, q]); }
        near.sort((a, b) => a[0] - b[0]); let sw = 0;
        for (const [r, q] of near.slice(0, 3)) { const wt = 1 / (r + 1e-6); d.addScaledVector(v.fromArray(rec.D, it.rep[q] * 3).applyMatrix3(F), wt); sw += wt; }
        if (sw) d.multiplyScalar(1 / sw); d.x = -d.x;
      }
      d.applyMatrix3(G);
      const i0 = it.rep[w] * 3; if (Math.abs(rec.D[i0] - d.x) + Math.abs(rec.D[i0 + 1] - d.y) + Math.abs(rec.D[i0 + 2] - d.z) < 1e-7) continue;
      ks.push(kk); out.push([it, w, d]);
    }
  }
  if (!ks.length) throw new Error(T("写す編集がありません(残す側で動かした所を、反対側へ写します)"));
  const ring = [...ringOf(E, ks)]; recTouch(E, ring);
  for (const [it, w, d] of out) for (let j = it.mStart[w]; j < it.mStart[w + 1]; j++) { const i = it.mIdx[j] * 3; it.P[i] = it.L.B[i] + d.x; it.P[i + 1] = it.L.B[i + 1] + d.y; it.P[i + 2] = it.L.B[i + 2] + d.z; }
  syncWorld(E); renorm(E, ring); E.mir = null;
}
function opDelete(E) {
  if (E.doll) return dollDelete(E);
  for (const it of E.items) {
    const geo = it.geo, I = geo.index.array, G = it.gid, b = it.base, S = E.sel, had = geo.groups.length > 0;
    const groups = had ? geo.groups.map((x) => ({ ...x })) : [{ start: 0, count: I.length, materialIndex: 0 }], keep = [], ng = [];
    let any = false;
    for (const gr of groups) {
      const s0 = keep.length, end = Math.min(I.length, gr.start + gr.count);
      for (let t = gr.start; t + 2 < end; t += 3) {
        if (S[b + G[I[t]]] || S[b + G[I[t + 1]]] || S[b + G[I[t + 2]]]) { any = true; continue; }
        keep.push(I[t], I[t + 1], I[t + 2]);
      }
      ng.push({ start: s0, count: keep.length - s0, materialIndex: gr.materialIndex });
    }
    if (!any) continue;
    setIndex(geo, new Uint32Array(keep));
    geo.clearGroups();
    if (had) for (const gr of ng) geo.addGroup(gr.start, gr.count, gr.materialIndex);
    compactGeo(geo);
    geo.computeBoundingBox(); geo.computeBoundingSphere();
  }
}
function opSmooth(E, k = 0.5, iters = 3) {
  const A = adjOf(E), p = E.wp, use = E.ns ? E.sel : null, ks = [];
  for (let q = 0; q < E.W; q++) if (!use || use[q]) ks.push(q);
  const ring = [...ringOf(E, ks)];
  recTouch(E, ring);
  const P = new Float32Array(p);
  for (let r = 0; r < iters; r++) {
    const Q = P.slice();
    for (const q of ks) {
      let x = 0, y = 0, z = 0, n = 0;
      for (let j = A.start[q]; j < A.start[q + 1]; j++) { const v = A.list[j]; x += P[v * 3]; y += P[v * 3 + 1]; z += P[v * 3 + 2]; n++; }
      if (!n) continue;
      Q[q * 3] += (x / n - P[q * 3]) * k; Q[q * 3 + 1] += (y / n - P[q * 3 + 1]) * k; Q[q * 3 + 2] += (z / n - P[q * 3 + 2]) * k;
    }
    P.set(Q);
  }
  for (const q of ks) setPoint(E, q, P[q * 3], P[q * 3 + 1], P[q * 3 + 2]);
  renorm(E, ring, 0.7);
}
function opSubdivide(E) {
  for (const it of E.items) {
    const src = it.geo.index ? it.geo.toNonIndexed() : it.geo;
    const n = src.attributes.position.count;
    if (n * 4 > 6000000) throw new Error(T("面が多すぎて細かくできません。細かくすると {0} 面になります(150 万面まで)", Math.round((n * 4) / 3).toLocaleString()));
    const out = new THREE.BufferGeometry(), split = (a) => {
      const s = a.itemSize, B = new Float32Array(n * 4 * s);
      let w = 0;
      const put = (f) => { for (let c = 0; c < s; c++) B[w++] = f(c); };
      for (let t = 0; t < n; t += 3) {
        const p = (i, c) => a.getComponent(t + i, c), mid = (i, j) => (c) => (p(i, c) + p(j, c)) / 2;
        const tri = [[(c) => p(0, c), mid(0, 1), mid(2, 0)], [mid(0, 1), (c) => p(1, c), mid(1, 2)], [mid(2, 0), mid(1, 2), (c) => p(2, c)], [mid(0, 1), mid(1, 2), mid(2, 0)]];
        for (const tr of tri) for (const f of tr) put(f);
      }
      return new THREE.BufferAttribute(B, s);
    }, si = src.attributes.skinIndex, sw = src.attributes.skinWeight;
    for (const [name, a] of Object.entries(src.attributes)) if (!si || (name !== "skinIndex" && name !== "skinWeight")) out.setAttribute(name, split(a));
    for (const [name, L] of Object.entries(src.morphAttributes)) out.morphAttributes[name] = L.map(split);
    out.morphTargetsRelative = src.morphTargetsRelative;
    if (si && sw) {
      const A = new Uint16Array(n * 16), B = new Float32Array(n * 16), V = [[0, 0], [0, 1], [2, 0], [0, 1], [1, 1], [1, 2], [2, 0], [1, 2], [2, 2], [0, 1], [1, 2], [2, 0]];
      for (let t = 0; t < n; t += 3) V.forEach(([p, q], j) => mixSkin(si, sw, t + p, t + q, 0.5).forEach(([b, w], c) => { A[(t * 4 + j) * 4 + c] = b; B[(t * 4 + j) * 4 + c] = w; }));
      out.setAttribute("skinIndex", new THREE.BufferAttribute(A, 4)); out.setAttribute("skinWeight", new THREE.BufferAttribute(B, 4));
    }
    for (const gr of src.groups || []) out.addGroup(gr.start * 4, gr.count * 4, gr.materialIndex);
    const merged = g.L.BU.mergeVertices(out);
    geoPut(it.geo, geoCopy(merged));
  }
}
function opNormals(E, smooth) {
  if (smooth) { const all = new Int32Array(E.W); for (let k = 0; k < E.W; k++) all[k] = k; recTouch(E, all); renorm(E, all); return; }
  for (const it of E.items) { const geo = it.geo.toNonIndexed(); geo.computeVertexNormals(); geoPut(it.geo, geoCopy(geo)); }
}
// 真ん中(物の X = 0)で切って、残す側(side: 1 = +X、-1 = -X)を反対側へ写す。左右の点の数や並びが違う形でも使える
function opSymmetrize(E, side) {
  const M = E.o.node.matrixWorld, inv = M.clone().invert(), mid = midOf(E), [ma, mb, mc] = mid.n;
  let cut = 0, leg = null;
  if (!E.sk) { const v = new THREE.Vector3(), L = new Float32Array(E.W * 3), A = adjOf(E); for (let k = 0; k < E.W; k++) v.fromArray(E.wp, k * 3).applyMatrix4(inv).toArray(L, k * 3); leg = legShift(L, A.start, A.list, mid); }
  const plan = E.items.map((it) => {
    const geo = it.geo, loc = it.sk?.B ? it.sk.bind.clone() : inv.clone().multiply(it.mesh.matrixWorld), mir = loc.clone().invert().multiply(mid.M).multiply(loc), nm = new THREE.Matrix3().getNormalMatrix(mir);
    const names = Object.keys(geo.attributes), A = names.map((n) => geo.attributes[n]), nV = A[0].count, e = loc.elements; let P = geo.attributes.position;
    if (leg) { P = P.clone(); A[names.indexOf("position")] = P; const u = new THREE.Vector3(...mid.n).applyMatrix3(new THREE.Matrix3().setFromMatrix4(loc.clone().invert())); for (let i = 0; i < nV; i++) { const w = leg[it.base + it.gid[i]]; if (w) P.setXYZ(i, P.getX(i) + u.x * w, P.getY(i) + u.y * w, P.getZ(i) + u.z * w); } }
    if (!geo.boundingBox) geo.computeBoundingBox();
    const eps = Math.max(1e-7, geo.boundingBox.getSize(new THREE.Vector3()).length() * loc.getMaxScaleOnAxis() * 1e-5);
    const X = new Float64Array(nV); for (let i = 0; i < nV; i++) { const px = P.getX(i), py = P.getY(i), pz = P.getZ(i), x = (ma * (e[0] * px + e[4] * py + e[8] * pz + e[12]) + mb * (e[1] * px + e[5] * py + e[9] * pz + e[13]) + mc * (e[2] * px + e[6] * py + e[10] * pz + e[14]) - mid.d) * side; X[i] = Math.abs(x) < eps ? 0 : x; }
    const add = [], cuts = new Map(), I = geo.index.array, had = geo.groups.length > 0, groups = had ? geo.groups : [{ start: 0, count: I.length, materialIndex: 0 }], keep = groups.map(() => []);
    const on = (a, b) => { if (a > b) [a, b] = [b, a]; const k = a * nV + b; let v = cuts.get(k); if (v === undefined) { v = nV + add.length; cuts.set(k, v); add.push([a, b, X[a] / (X[a] - X[b])]); } return v; };
    groups.forEach((gr, q) => {
      const out = keep[q], end = Math.min(I.length, gr.start + gr.count);
      for (let t = gr.start; t + 2 < end; t += 3) {
        const v = [I[t], I[t + 1], I[t + 2]];
        if (v.every((i) => X[i] <= 0)) { cut++; continue; }
        if (v.every((i) => X[i] >= 0)) { out.push(...v); continue; }
        cut++;
        const pl = [];
        for (let j = 0; j < 3; j++) { const a = v[j], b = v[(j + 1) % 3]; if (X[a] >= 0) pl.push(a); if (X[a] * X[b] < 0) pl.push(on(a, b)); }
        for (let j = 1; j + 1 < pl.length; j++) out.push(pl[0], pl[j], pl[j + 1]);
      }
    });
    return { it, geo, mir, nm, names, A, nV, add, keep, had, groups, X };
  });
  if (!plan.some((p) => p.keep.some((k) => k.length))) throw new Error(T("残す側に形がありません"));
  for (const { it, geo, mir, nm, names, A, nV, add, keep, had, groups, X } of plan) {
    const n = nV + add.length, out = new THREE.BufferGeometry(), v = new THREE.Vector3();
    const inP = geo.attributes.position, flat = (i) => i >= nV || X[i] === 0; // 真ん中の点は、写しても同じ場所
    names.forEach((name, q) => {
      if (it.sk?.B && (name === "skinIndex" || name === "skinWeight")) return;
      const a = A[q], s = a.itemSize, B = new Float32Array(n * 2 * s);
      for (let i = 0; i < nV; i++) for (let c = 0; c < s; c++) B[i * s + c] = a.getComponent(i, c);
      add.forEach(([x, y, t], j) => { for (let c = 0; c < s; c++) B[(nV + j) * s + c] = a.getComponent(x, c) * (1 - t) + a.getComponent(y, c) * t; });
      for (let i = 0; i < n; i++) {
        const d = (n + i) * s;
        if (s >= 3 && (name === "position" || name === "normal" || name === "tangent")) {
          v.fromArray(B, i * s); if (name === "position") v.applyMatrix4(mir); else if (name === "normal") v.applyMatrix3(nm).normalize(); else v.transformDirection(mir);
          if (name === "position" && flat(i)) { v.x = (v.x + B[i * s]) / 2; v.y = (v.y + B[i * s + 1]) / 2; v.z = (v.z + B[i * s + 2]) / 2; v.toArray(B, i * s); }
          if (name === "normal" && flat(i)) { v.x += B[i * s]; v.y += B[i * s + 1]; v.z += B[i * s + 2]; v.normalize().toArray(B, i * s); /* 真ん中の点の面の向きは左右で同じにする(顔の真ん中に、陰影の折れ目が出ないように) */ }
          v.toArray(B, d); if (s > 3) B[d + 3] = -B[i * s + 3];
        } else for (let c = 0; c < s; c++) B[d + c] = B[i * s + c];
      }
      out.setAttribute(name, new THREE.BufferAttribute(B, s));
    });
    if (it.sk?.B) { // 骨の重み: 写した側は、左右を入れ替えた骨に付ける
      const { si, sw } = it.sk, SI = new Uint16Array(n * 8), SW = new Float32Array(n * 8), bm = D.boneMirror(THREE, it.mesh);
      for (let i = 0; i < n; i++) { const e = i < nV ? [i, i, 0] : add[i - nV]; mixSkin(si, sw, ...e).forEach(([b, w], c) => { SI[i * 4 + c] = b; SW[i * 4 + c] = w; SI[(n + i) * 4 + c] = bm[b]; SW[(n + i) * 4 + c] = w; }); }
      out.setAttribute("skinIndex", new THREE.BufferAttribute(SI, 4)); out.setAttribute("skinWeight", new THREE.BufferAttribute(SW, 4));
    }
    for (const [name, L] of Object.entries(geo.morphAttributes)) out.morphAttributes[name] = L.map((a) => { // 表情などの形も、切り口と写した側の分を作る
      const s = a.itemSize, B = new Float32Array(n * 2 * s), lin = name === "normal" ? nm : new THREE.Matrix3().setFromMatrix4(mir);
      for (let i = 0; i < n; i++) { const [x, y, t] = i < nV ? [i, i, 0] : add[i - nV]; for (let c = 0; c < s; c++) B[i * s + c] = a.getComponent(x, c) * (1 - t) + a.getComponent(y, c) * t; if (s >= 3) { v.fromArray(B, i * s); if (name === "position" && !geo.morphTargetsRelative) v.applyMatrix4(mir); else v.applyMatrix3(lin); v.toArray(B, (n + i) * s); } }
      return new THREE.BufferAttribute(B, s);
    });
    out.morphTargetsRelative = geo.morphTargetsRelative;
    const idx = [], ng = [];
    keep.forEach((k, q) => { const s0 = idx.length; for (const i of k) idx.push(i); for (let t = 0; t < k.length; t += 3) idx.push(n + k[t], n + k[t + 2], n + k[t + 1]); ng.push([s0, idx.length - s0, groups[q].materialIndex]); });
    setIndex(out, new Uint32Array(idx));
    if (had) for (const x of ng) out.addGroup(...x);
    if (idx.length) compactGeo(out);
    geoPut(it.geo, geoCopy(out));
  }
}
// 近い点を同じ場所へ寄せて、つぶれた面を消す(模様の継ぎ目はそのまま残る)。選んだ点があれば、その中だけ
function opMerge(E, dist) {
  const p = E.wp, use = E.ns ? E.sel : null, to = new Int32Array(E.W).map((_, i) => i), grid = new Map(), c = (v) => Math.floor(v / dist);
  let n = 0;
  for (let k = 0; k < E.W; k++) {
    if (use && !use[k]) continue;
    const x = p[k * 3], y = p[k * 3 + 1], z = p[k * 3 + 2], X = c(x), Y = c(y), Z = c(z);
    let best = -1, bd = dist * dist;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let d = -1; d <= 1; d++) for (const q of grid.get(`${X + a},${Y + b},${Z + d}`) || []) {
      const r = (p[q * 3] - x) ** 2 + (p[q * 3 + 1] - y) ** 2 + (p[q * 3 + 2] - z) ** 2;
      if (r <= bd) { bd = r; best = q; }
    }
    if (best >= 0) { to[k] = best; n++; } else { const kk = `${X},${Y},${Z}`; const l = grid.get(kk); if (l) l.push(k); else grid.set(kk, [k]); }
  }
  if (!n) throw new Error(T("この距離より近い点はありません"));
  // 集まった点は、その平均の場所へ
  const sum = new Map();
  for (let k = 0; k < E.W; k++) if (!use || use[k]) { const t = to[k], s = sum.get(t) || [0, 0, 0, 0]; s[0] += p[k * 3]; s[1] += p[k * 3 + 1]; s[2] += p[k * 3 + 2]; s[3]++; sum.set(t, s); }
  for (let k = 0; k < E.W; k++) { const s = sum.get(to[k]); if (s && s[3] > 1) setPoint(E, k, s[0] / s[3], s[1] / s[3], s[2] / s[3]); }
  for (const it of E.items) {
    const geo = it.geo, I = geo.index.array, G = it.gid, b = it.base, had = geo.groups.length > 0, keep = [], ng = [];
    for (const gr of had ? geo.groups.map((x) => ({ ...x })) : [{ start: 0, count: I.length, materialIndex: 0 }]) {
      const s0 = keep.length, end = Math.min(I.length, gr.start + gr.count);
      for (let t = gr.start; t + 2 < end; t += 3) { const A = to[b + G[I[t]]], B = to[b + G[I[t + 1]]], C = to[b + G[I[t + 2]]]; if (A !== B && B !== C && A !== C) keep.push(I[t], I[t + 1], I[t + 2]); }
      ng.push([s0, keep.length - s0, gr.materialIndex]);
    }
    if (keep.length !== I.length) { setIndex(geo, new Uint32Array(keep)); geo.clearGroups(); if (had) for (const x of ng) geo.addGroup(...x); if (keep.length) compactGeo(geo); }
    for (const a of Object.values(geo.attributes)) a.needsUpdate = true;
    geo.computeBoundingBox(); geo.computeBoundingSphere();
  }
  E.said = T("{0} 点をまとめました", n.toLocaleString());
}
// ---- 編集中の画面の重ね表示(ブラシの円・なげなわ)
function showBrush(p) {
  const el = $('[data-c="brushc"]');
  if (!el) return;
  const E = st.edit, on = p && E && (E.tool !== "select" || st.ed.selMode === "brush");
  el.style.display = on ? "block" : "none";
  if (!on) return;
  const r = st.ed.bsize / 2;
  Object.assign(el.style, { left: `${p.x - r}px`, top: `${p.y - r}px`, width: `${r * 2}px`, height: `${r * 2}px` });
}
function showLasso(pts) {
  const el = $('[data-c="lasso"]');
  if (!el) return;
  el.style.display = pts ? "block" : "none";
  if (pts) el.querySelector("path").setAttribute("d", pts.length ? `M${pts.map((p) => p.join(",")).join("L")}Z` : "");
}

async function toMesh() {
  const o = selObj();
  if (!o || (o.kind !== "doll" && o.kind !== "path")) return;
  if (!await confirm(o.kind === "doll" ? "今のポーズのまま、形だけのメッシュにします(体格・ポーズ・服などは変えられなくなります)。よろしいですか?" : "パスをメッシュにします(点での編集はできなくなります)。よろしいですか?")) return;
  pushUndo();
  for (const k of st.objs.filter((x) => x.parent?.id === o.id)) detach(k);
  o.node.updateMatrixWorld(true);
  const inv = o.node.matrixWorld.clone().invert(), grp = new THREE.Group(), mats = new Map(), cm = (x) => { if (!mats.has(x)) mats.set(x, x.clone()); return mats.get(x); };
  o.node.traverse((n) => {
    if (!n.isMesh || n.userData.helper || objOfNode(n) !== o || [n.material].flat().every((x) => !x || x.visible === false || x.isOutline)) return;
    for (let q = n; q && q !== o.node; q = q.parent) if (!q.visible) return; // 隠してある部品は入れない
    const geo = (n.isSkinnedMesh ? D.bakeSkinned(THREE, n) : n.geometry.clone()).applyMatrix4(inv.clone().multiply(n.matrixWorld));
    if (n.isSkinnedMesh || n.morphTargetInfluences?.length) { geo.morphAttributes = {}; for (const k of ["skinIndex", "skinWeight"]) geo.deleteAttribute(k); geo.computeBoundingBox(); geo.computeBoundingSphere(); }
    if (n.matrixWorld.determinant() < 0) { flipWinding(geo); geo.computeVertexNormals(); }
    const m = new THREE.Mesh(geo, o.kind === "doll" ? n.material : Array.isArray(n.material) ? n.material.map(cm) : cm(n.material)); m.name = n.name;
    if (o.kind === "doll") D.exportMats(THREE, m); // 目の切り抜き・髪や服の色も、見たままの絵にする
    m.castShadow = m.receiveShadow = true; m.renderOrder = n.renderOrder;
    grp.add(m);
  });
  const node = new THREE.Group(); node.add(grp);
  node.position.copy(o.node.position); node.quaternion.copy(o.node.quaternion); node.scale.copy(o.node.scale);
  o.node.parent.add(node); o.node.parent.remove(o.node);
  o.node = node; node.userData.oid = o.id; attachDraw(node, true);
  o.kind = "mesh"; o.edited = true; o.spec = undefined; o.path = undefined;
  delete st.tl.keys[o.id];
  st.joint = null;
  attachGizmo(); renderSide(); renderLayers(); touch(); need();
}

// ---------------------------------------------------------------- パス
// 線の種類: [名前, 形, 太さ(半径 m), 色]
const PATH_K = { hose: ["ホース", "tube", 0.014, "#3fa34d"], rope: ["縄", "rope", 0.012, "#c9a66b"], ribbon: ["帯", "ribbon", 0.02, "#d64f6a"] };
const pathK = () => PATH_K[st.pathK] || PATH_K.hose;
function startPathDraw() {
  if (st.edit) endEdit();
  selectObj(null);
  const line = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: pathK()[3], roughness: 0.7, side: THREE.DoubleSide }));
  line.userData.helper = "path"; line.frustumCulled = false; g.extra.add(line);
  const dots = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ vertexColors: true, size: 9, sizeAttenuation: false, depthTest: false })), arms = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: "#2f8fd0", depthTest: false })); for (const x of [arms, dots]) { x.renderOrder = 998; x.frustumCulled = false; line.add(x); }
  st.path = { pts: [], line, dots, arms, pick: -1, closed: false };
  setOrbitButtons(); renderSide(); need();
}
// 点の曲がり方: 何も無ければ自動でなめらか、{ i, o } は手で決めたハンドル(入る側・出る側)、"c" は角
const hdOf = (L) => L.map((p) => (p.cr ? "c" : p.ho || p.hi ? { i: (p.hi || p.ho.clone().negate()).toArray().map((v) => r2(v, 4)), o: (p.ho || p.hi.clone().negate()).toArray().map((v) => r2(v, 4)) } : 0));
function drawPath(pts) { // 描いている途中の線。できあがりと同じ太さ・形で見せる
  const P = st.path, [, type, rad, c] = pathK(); P.line.geometry.dispose(); P.line.geometry = pathGeo({ pts: pts.map((p) => p.toArray()), hd: hdOf(pts), bz: 1, closed: P.closed, type, r: rad, seg: 10 }) || new THREE.BufferGeometry(); P.line.material.color.set(c);
  const pos = [], col = [], arm = [], put = (v, k) => { pos.push(...v.toArray()); col.push(...new THREE.Color(k).toArray()); };
  P.pts.forEach((p, i) => { put(p, i === P.pick ? "#ff5d8f" : i === 0 && P.pts.length > 2 ? "#e8a400" : p.ho ? "#2f8fd0" : p.cr ? "#444444" : "#8a4b1f"); if (p.ho) for (const h of [p.hi, p.ho]) { const q = p.clone().add(h); put(q, "#2f8fd0"); arm.push(...p.toArray(), ...q.toArray()); } });
  P.dots.geometry.dispose(); P.dots.geometry = new THREE.BufferGeometry(); P.dots.geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); P.dots.geometry.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  P.arms.geometry.dispose(); P.arms.geometry = new THREE.BufferGeometry(); P.arms.geometry.setAttribute("position", new THREE.Float32BufferAttribute(arm, 3)); need();
}
// 画面で押した点・ハンドル: { i: 何番目の点, h: "hi" / "ho"(ハンドルのとき) }
function penPick(e) {
  const L = st.path?.pts || [], b = g.renderer.domElement.getBoundingClientRect(), v = new THREE.Vector3(); let o = null, bd = 12;
  L.forEach((p, i) => { for (const h of p.ho ? ["ho", "hi", ""] : [""]) { v.copy(p); if (h) v.add(p[h]); v.project(g.cam); if (v.z > 1) continue; const d = Math.hypot(b.left + ((v.x + 1) / 2) * b.width - e.clientX, b.top + ((1 - v.y) / 2) * b.height - e.clientY); if (d < bd) { bd = d; o = { i, h }; } } }); return o;
}
// 線を置く所: 人物や物の上なら、その表面に乗せる。床から描き始めたときは床の上、何もない所では、直前の点と同じ奥行き
function pathHit(e, last) {
  const rad = pathK()[2]; g.ray.setFromCamera(ndcOf(e), g.cam); const R = g.ray.ray, dir = g.cam.getWorldDirection(new THREE.Vector3());
  const h = g.ray.intersectObjects(g.world.children, true).find((q) => q.object.isMesh && isVisible(q.object) && !q.object.userData.helper);
  const fl = R.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -rad), new THREE.Vector3()), onFloor = !last || st.path.floor;
  let p = null; if (h) { p = h.point.clone().addScaledVector(R.direction, -rad * 1.1); if (last && !st.path.floor && p.distanceTo(last) > 0.6) p = null; }
  if (h && p && !last) st.path.floor = false;
  if (!p && onFloor && fl && fl.distanceTo(g.cam.position) < 30) { p = fl; if (!last) st.path.floor = true; }
  return p || R.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(dir, last || g.oc.target), new THREE.Vector3());
}
// 画像編集の「パスを編集」と同じ操作: クリックで点を置く・点はドラッグで動かす・Alt+クリックで曲線のハンドルを出す(もう一度で角、もう一度で自動)・最初の点を押すと輪になる。何もない所からなぞると、手描きの線になる
function penMove(d, e) {
  const P = st.path; if (!P) return;
  if (!d.go) { if (Math.hypot(e.clientX - d.x, e.clientY - d.y) <= 4) return; d.go = true; if (d.hit) P.pick = d.hit.i; else { const a = pathHit({ clientX: d.x, clientY: d.y }, P.pts.at(-1)); d.raw = a ? [a] : []; d.lx = d.x; d.ly = d.y; } }
  if (d.hit) {
    const p = P.pts[d.hit.i]; if (!p) return;
    if (d.hit.h) { const q = p.clone().add(p[d.hit.h]), v = new THREE.Vector3(); g.ray.setFromCamera(ndcOf(e), g.cam); if (g.ray.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(g.cam.getWorldDirection(v.clone()), q), v)) { const o = d.hit.h === "ho" ? "hi" : "ho"; p[d.hit.h] = v.clone().sub(p); if (!e.altKey) p[o] = p[d.hit.h].clone().normalize().multiplyScalar(-p[o].length()); } }
    else { const q = pathHit(e, p); if (q) p.copy(q); }
    drawPath(P.pts); return;
  }
  if (Math.hypot(e.clientX - d.lx, e.clientY - d.ly) < 5) return; const p = pathHit(e, d.raw.at(-1) || P.pts.at(-1)); if (!p) return; d.lx = e.clientX; d.ly = e.clientY; d.raw.push(p); drawPath([...P.pts, ...d.raw]);
}
function penUp(d, e) {
  const P = st.path; if (!P) return;
  if (d.go && d.hit) return;
  if (!d.go) {
    const h = d.hit; if (h) {
      const p = P.pts[h.i]; P.pick = h.i;
      if (e.altKey && !h.h) { if (p.ho) { delete p.ho; delete p.hi; p.cr = 1; } else if (p.cr) delete p.cr; else { const B = bezPts(P.pts.map((x) => x.toArray()), hdOf(P.pts), P.closed)[h.i], c = p.toArray(); p.hi = new THREE.Vector3(...B.i.map((v, k) => v - c[k])); p.ho = new THREE.Vector3(...B.o.map((v, k) => v - c[k])); if (p.hi.lengthSq() < 1e-8) p.hi.copy(p.ho).negate(); if (p.ho.lengthSq() < 1e-8) p.ho.copy(p.hi).negate(); } }
      else if (!h.h && h.i === 0 && P.pts.length > 2 && !P.id) { P.closed = true; finishPath(); return; }
      drawPath(P.pts); return;
    }
    const p = pathHit(e, P.pts.at(-1)); if (p) { P.pts.push(p); P.pick = P.pts.length - 1; drawPath(P.pts); renderPathP(); } return;
  }
  // 手描き: 等間隔の点に置き直して手ぶれをならす(少ない点でも、なめらかな曲線になる)
  const c = new THREE.CatmullRomCurve3(d.raw.length > 1 ? d.raw : [d.raw[0], d.raw[0].clone().addScalar(0.001)], false, "centripetal"), m = 160; let R = c.getSpacedPoints(m); const w = Math.max(3, Math.round(m / Math.max(8, d.raw.length) * 1.6)); for (let k = 0; k < 3; k++) R = R.map((_, i) => { const a = Math.min(w, i, m - i), v = new THREE.Vector3(); for (let q = -a; q <= a; q++) v.add(R[i + q]); return v.multiplyScalar(1 / (2 * a + 1)); });
  let turn = 0; for (let i = 2; i <= m; i++) turn += R[i].clone().sub(R[i - 1]).angleTo(R[i - 1].clone().sub(R[i - 2])) || 0; const n = Math.max(3, Math.min(28, 4 + Math.round(turn * 2.2)));
  const first = !P.pts.length; for (let i = 0; i < n; i++) P.pts.push(R[Math.round((i / (n - 1)) * m)].clone()); if (first) finishPath(); else { drawPath(P.pts); renderPathP(); } // 離すとできあがり
}
function stopPathDraw(re = true) {
  if (!st.path) return;
  g.extra.remove(st.path.line); st.path.line.geometry.dispose(); st.path.line.material.dispose(); for (const x of [st.path.dots, st.path.arms]) { x.geometry.dispose(); x.material.dispose(); } if (st.path.id) { const o = st.objs.find((x) => x.id === st.path.id); if (o) o.node.visible = !o.hidden; }
  st.path = null;
  setOrbitButtons();
  if (re) renderSide();
  need();
}
function finishPath() {
  const { pts = [], closed = false, id } = st.path || {};
  stopPathDraw(false);
  if (pts.length < 2) { notify("点を 2 つ以上置いてください", "info"); renderSide(); return; }
  pushUndo(); const [nm, type, rad, col] = pathK(), ed = id && st.objs.find((x) => x.id === id);
  if (ed) { // 置いてある線を、もう一度編集したとき
    const M4 = ed.node.updateWorldMatrix(true, false) || ed.node.matrixWorld.clone().invert(), m3 = new THREE.Matrix3().setFromMatrix4(M4), dir = (v) => v.clone().applyMatrix3(m3); const L = pts.map((p) => Object.assign(p.clone().applyMatrix4(M4), { cr: p.cr, ho: p.ho && dir(p.ho), hi: p.hi && dir(p.hi) }));
    Object.assign(ed.path, { pts: L.map((p) => p.toArray().map((v) => r2(v, 4))), hd: hdOf(L), bz: 1, closed }); if (ed.path.type !== "lathe" && ed.path.type !== type) { ed.path.type = type; } st.ppt = null; buildPath(ed); selectObj(ed.id); touch(); return;
  }
  const c = pts.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / pts.length); c.y = Math.min(...pts.map((p) => p.y));
  const node = new THREE.Group(); node.position.copy(c);
  const o = { kind: "path", node, name: T(nm), path: { pts: pts.map((p) => p.clone().sub(c).toArray().map((v) => r2(v, 4))), hd: hdOf(pts), bz: 1, r: rad, type, closed, seg: 24, c: col } };
  addObj(o, { place: false });
  buildPath(o);
  applyMats(o);
}
// 置いてある線を、描くときと同じ操作でもう一度編集する
function editPath(o) {
  const P = o.path; st.pathK = Object.keys(PATH_K).find((k) => PATH_K[k][1] === P.type) || "hose"; startPathDraw(); o.node.updateWorldMatrix(true, false); const M4 = o.node.matrixWorld, m3 = new THREE.Matrix3().setFromMatrix4(M4);
  st.path.id = o.id; st.path.closed = !!P.closed; st.path.pts = P.pts.map((q, i) => { const p = new THREE.Vector3(...q).applyMatrix4(M4), h = P.hd?.[i]; if (h === "c") p.cr = 1; else if (h) { p.hi = new THREE.Vector3(...h.i).applyMatrix3(m3); p.ho = new THREE.Vector3(...h.o).applyMatrix3(m3); } return p; }); o.node.visible = false; drawPath(st.path.pts); renderPathP();
}
// 点ごとの、入る側・出る側のハンドルの位置。決めていない点は、前後の点からなめらかにつながるように自動で決める
function bezPts(L, hd, closed) {
  const n = L.length, at = (i) => (closed ? L[(i + n) % n] : L[i]), df = (a, b) => [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ln = (v) => Math.hypot(...v) || 1e-9;
  return L.map((p, i) => {
    const h = hd?.[i]; if (h === "c") return { p, i: p, o: p }; if (h) return { p, i: p.map((v, k) => v + h.i[k]), o: p.map((v, k) => v + h.o[k]) };
    const a = at(i - 1), b = at(i + 1); if (!a && !b) return { p, i: p, o: p }; if (!a || !b) return { p, i: p, o: p, end: 1 };
    const u = df(a, p), v = df(p, b), lu = ln(u), lv = ln(v), t = [0, 1, 2].map((k) => (u[k] / lu) * lv + (v[k] / lv) * lu), lt = ln(t); return { p, i: p.map((x, k) => x - (t[k] / lt) * lu * 0.36), o: p.map((x, k) => x + (t[k] / lt) * lv * 0.36) };
  }).map((q, i, A) => { if (!q.end) return q; const o = i ? A[i - 1] : A[1]; if (!o) return q; const k = i ? o.o : o.i, m = q.p.map((x, d) => x + (k[d] - x) * 0.5); return i ? { ...q, i: m } : { ...q, o: m }; }); // 端の点は、となりの曲がりに合わせる
}
let BezC = null;
function bezCurve(P) {
  BezC ||= class extends THREE.Curve { constructor(B, c) { super(); this.B = B; this.c = c; this.arcLengthDivisions = Math.max(200, B.length * 40); } getPoint(t, o = new THREE.Vector3()) { const B = this.B, n = this.c ? B.length : B.length - 1, x = Math.min(t, 1) * n, i = Math.min(n - 1, Math.floor(x)), u = x - i, w = 1 - u, a = B[i], b = B[(i + 1) % B.length], f = (k) => w * w * w * a.p[k] + 3 * w * w * u * a.o[k] + 3 * w * u * u * b.i[k] + u * u * u * b.p[k]; return o.set(f(0), f(1), f(2)); } };
  return new BezC(bezPts(P.pts, P.hd, P.closed), !!P.closed);
}
function pathGeo(P) {
  const pts = P.pts.map((p) => new THREE.Vector3(...p));
  let geo = null;
  if (pts.length >= 2) {
    const curve = P.bz ? bezCurve(P) : new THREE.CatmullRomCurve3(pts, !!P.closed, "centripetal"); // bz の無い物は、前の版で描いた線
    const segs = Math.max(8, (P.seg || 24) * pts.length);
    if (P.type === "lathe") {
      const lp = pts.map((p) => new THREE.Vector2(Math.hypot(p.x, p.z), p.y));
      geo = new THREE.LatheGeometry(lp.length >= 2 ? new THREE.SplineCurve(lp).getPoints(segs) : lp, 48);
    } else if (P.type === "ribbon") {
      const arr = [], idx = [], up = new THREE.Vector3(0, 1, 0);
      for (let i = 0; i <= segs; i++) {
        const t = i / segs, p = curve.getPointAt(t), tg = curve.getTangentAt(t), side = new THREE.Vector3().crossVectors(tg, up);
        if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
        side.normalize().multiplyScalar(P.r);
        arr.push(p.x - side.x, p.y - side.y, p.z - side.z, p.x + side.x, p.y + side.y, p.z + side.z);
        if (i < segs) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      }
      geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(arr, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    } else if (P.type === "rope") { // 縄: 3 本の束をより合わせた形。よりの 1 回りは、太さ(直径)の約 3.5 倍
      const R = Math.max(0.001, P.r), len = Math.max(curve.getLength(), 1e-4), n = Math.min(2600, Math.max(16, Math.ceil(len / (R * 0.55)))), F = curve.computeFrenetFrames(n, !!P.closed), m = 9, V = [], N = [], I = [], turn = P.closed ? (Math.PI * 2 * Math.max(1, Math.round(len / (R * 7)))) / len : (Math.PI * 2) / (R * 7), c = new THREE.Vector3(), x = new THREE.Vector3(), y = new THREE.Vector3();
      for (let k = 0; k < 3; k++) { const o0 = V.length / 3; for (let i = 0; i <= n; i++) { const q = curve.getPointAt(i / n), a = (i / n) * len * turn + (k * Math.PI * 2) / 3; x.copy(F.normals[i]).multiplyScalar(Math.cos(a)).addScaledVector(F.binormals[i], Math.sin(a)); y.copy(F.normals[i]).multiplyScalar(-Math.sin(a)).addScaledVector(F.binormals[i], Math.cos(a)); c.copy(q).addScaledVector(x, R * 0.5); const lean = 1 / Math.hypot(1, turn * R * 0.5); // 斜めに走る分、横へ広く見える
        for (let j = 0; j < m; j++) { const b = (j / m) * Math.PI * 2, u = Math.cos(b), w = Math.sin(b); V.push(c.x + (x.x * u + (y.x * w) / lean) * R * 0.52, c.y + (x.y * u + (y.y * w) / lean) * R * 0.52, c.z + (x.z * u + (y.z * w) / lean) * R * 0.52); N.push(x.x * u + y.x * w, x.y * u + y.y * w, x.z * u + y.z * w); if (i < n) { const p = o0 + i * m + j, q2 = o0 + i * m + ((j + 1) % m); I.push(p, q2, p + m, q2, q2 + m, p + m); } } }
        if (!P.closed) for (const [i, f] of [[0, 1], [n, -1]]) { const s0 = o0 + i * m, z = V.length / 3, t = F.tangents[i]; const q = [0, 0, 0]; for (let j = 0; j < m; j++) for (let d = 0; d < 3; d++) q[d] += V[(s0 + j) * 3 + d] / m; V.push(...q); N.push(-t.x * f, -t.y * f, -t.z * f); for (let j = 0; j < m; j++) { const e = s0 + j, w = s0 + ((j + 1) % m); I.push(...(f > 0 ? [z, w, e] : [z, e, w])); } } }
      geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(V, 3)); geo.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3)); geo.setIndex(I);
    } else geo = new THREE.TubeGeometry(curve, segs, Math.max(0.001, P.r), 12, !!P.closed);
  }
  return geo;
}
function buildPath(o, keepHandles = false) {
  const P = o.path, pts = P.pts.map((p) => new THREE.Vector3(...p));
  let mesh = o.node.children.find((n) => n.userData.pathMesh);
  let mat = mesh?.material;
  if (!mat) { mat = new THREE.MeshStandardMaterial({ color: P.c || "#3fa34d", roughness: 0.6, side: THREE.DoubleSide }); mat.name = T("本体"); }
  const geo = pathGeo(P);
  if (mesh) { mesh.geometry.dispose(); if (geo) mesh.geometry = geo; }
  else if (geo) { mesh = new THREE.Mesh(geo, mat); mesh.castShadow = mesh.receiveShadow = true; mesh.userData.pathMesh = true; o.node.add(mesh); }
  // 点の印
  const hs = (o.node.userData.handles ||= []);
  if (!keepHandles || hs.length !== pts.length) {
    for (const h of hs) o.node.remove(h);
    hs.length = 0;
    g.hGeo ||= new THREE.SphereGeometry(1, 12, 8);
    pts.forEach((p) => {
      const h = new THREE.Mesh(g.hGeo, new THREE.MeshBasicMaterial({ color: g.col.path, depthTest: false, transparent: true }));
      h.userData.helper = "handle"; h.renderOrder = 999; h.position.copy(p); h.scale.setScalar(0.02);
      o.node.add(h); hs.push(h);
    });
  }
  showHandles();
  need();
}
function showHandles() {
  for (const o of st.objs) if (o.kind === "path") for (const [i, h] of (o.node.userData.handles || []).entries()) {
    h.visible = st.mode === "pro" && st.sel === o.id;
    h.material.color.copy(i === st.ppt ? g.col.ptsel : g.col.path);
    const d = h.getWorldPosition(new THREE.Vector3()).distanceTo(g.cam.position);
    h.scale.setScalar((d * 0.012) / (o.node.scale.x || 1));
  }
}

// ---------------------------------------------------------------- タイムライン
function keyOf(o) {
  const k = { t: tOf(o.node), raw: o.kind === "doll" ? D.getRaw(o.node) : null };
  // 重力で動く部品(振り子時計の振り子など)
  const sub = o.phys?.target && o.node.getObjectByName(o.phys.target);
  if (sub) k.sub = { [o.phys.target]: tOf(sub) };
  const pp = ppOf(o);
  if (pp) k.pp = pp;
  return k;
}
function setKey(o, f = st.tl.f) {
  const list = (st.tl.keys[o.id] ||= []);
  const k = { f, ...keyOf(o) }, i = list.findIndex((x) => x.f === f);
  if (i >= 0) list[i] = k; else { list.push(k); list.sort((a, b) => a.f - b.f); }
}
// くり返しの運動のモーションを、選んだ人物に今のフレームから入れる(使う物を置くときは、その物のキーも入れる)
// 選んだモーションの設定(M 字開脚の腰の引き付け・ひざの曲げ・足先の向きなど)
function renderMoPar() {
  const box = $('[data-c="mopar"]'); if (!box) return;
  // 設定はモーションごとに覚える(ほかのモーションの値が混ざらないように)
  const P = D.motionParams(st.mo.id), all = (st.mo.pars ||= {}), cur = (all[st.mo.id] ||= {});
  // M 字開脚: 使い方(ポーズだけなら「ポーズ」の「M字開脚で座る」)
  const mhint = st.mo.id === "mlegs" ? `<span class="note" style="flex-basis:100%">${esc(T("人物を選んで「＋ モーションを入れる」を押すと、今のフレームから、ひざを開く・閉じる動きのキーが入ります(▶ 再生で動きます)。止まった形だけなら「ポーズ」→「1 人」→「M字開脚で座る」"))}</span>` : "";
  box.innerHTML = P.map(([k, l, a, b, step, def, tip]) => {
    // 選択肢: [キー, 名前, 選択肢, 初期値, 説明]
    if (Array.isArray(a)) { if (cur[k] == null) cur[k] = b; return `<label class="ck" title="${esc(T(step || ""))}">${esc(T(l))} ${sel("mop." + k, a.map(([v, n]) => [v, T(n)]), cur[k])}</label>`; }
    if (cur[k] == null) cur[k] = def;
    return `<label class="ck" title="${esc(T(tip || ""))}">${esc(T(l))} <input type="number" data-k="mop.${k}" min="${a}" max="${b}" step="${step}" value="${cur[k]}"></label>`;
  }).join("") + mhint;
}
// trial: 玩具箱の「体操」がその場で動かすためだけに作るとき。タイムラインの長さ・表示・知らせには触らない
function addMotion(trial = false) {
  const o = selObj();
  if (o?.kind !== "doll") { notify(T("先に人物を選んでください"), "info"); return; }
  const m = st.mo, par0 = { ...(m.pars?.[m.id] || {}) }, use = D.motionUses(m.id, par0);
  let undone = false;
  // 手に持って食べる: 「使う物も一緒に置く」なら、食べ物を持たせる(同じ手の別の食べ物は持ち替える)
  if (use?.held && m.extra) {
    const FOODS = ["sausage", "banana", "lollipop", "icecream", "candy"], h = use.held;
    if (!o.spec.acc.some((a) => a.id === h.id && (a.side || "R") === h.side)) {
      pushUndo(); undone = true;
      o.spec.acc = o.spec.acc.filter((a) => !(FOODS.includes(a.id) && (a.side || "R") === h.side));
      o.spec.acc.push({ id: h.id, side: h.side, auto: 1 }); refill(o); renderPerson();
    }
  }
  let seq = D.motionKeys(THREE, o.node, m.id, { amt: clamp(+m.amt || 100, 10, 150) / 100, reps: clamp(+m.reps || 1, 1, 50), len: clamp(+m.len || 40, 6, 600), hold: clamp(+m.hold || 0, 0, 300), par: { ...(m.pars?.[m.id] || {}) } });
  if (!seq) return;
  // ちびなど腕が短くて食べ物が口に届かないときは、届くまで食べ物を大きくする(大きさは「人物」→「小物」で変えられる)
  const fd = use?.held && m.extra && o.spec.acc.find((a) => a.id === use.held.id && (a.side || "R") === use.held.side);
  for (let i = 0; fd && seq.short > 0.004 * (o.node.userData.dm?.H || 1.6) && i < 3; i++) {
    if (!undone) { pushUndo(); undone = true; }
    fd.s = Math.round(clamp((+fd.s || 1) * (1 + seq.short / Math.max(0.01, seq.tipLen)) * 1.04, 1, 4) * 100) / 100;
    refill(o);
    seq = D.motionKeys(THREE, o.node, m.id, { amt: clamp(+m.amt || 100, 10, 150) / 100, reps: clamp(+m.reps || 1, 1, 50), len: clamp(+m.len || 40, 6, 600), hold: clamp(+m.hold || 0, 0, 300), par: par0 });
  }
  if (!undone) pushUndo();
  const f0 = st.tl.f, t = tOf(o.node), list = (st.tl.keys[o.id] ||= []);
  const put = (L, k) => { const i = L.findIndex((x) => x.f === k.f); if (i >= 0) L[i] = k; else L.push(k); };
  // 動かす範囲(上半身だけ・下半身だけ)と、位置を移動しない: 範囲の外・腰の前後左右の位置は今のまま
  const cur0 = D.getRaw(o.node), scope = m.scope || "all";
  const fix = (raw) => { const r = mergeScope(cur0, JSON.parse(JSON.stringify(raw)), scope); if (m.stay && r._hp && cur0._hp) r._hp = [cur0._hp[0], r._hp[1], cur0._hp[2]]; return r; };
  for (const k of seq.keys) put(list, { f: f0 + k.df, t: t.slice(), raw: fix(k.raw) });
  list.sort((a, b) => a.f - b.f);
  if (seq.prop && m.extra && seq.prop.id === "exmat") {
    // ヨガマット: 体の下に、体の向きに合わせて敷く(動かないのでキーは入れない)
    const P = seq.prop, b = addObj(newLib(P.id), { select: false, place: false });
    b.node.position.copy(o.node.localToWorld(new THREE.Vector3(P.x, 0, P.z))); b.node.position.y = o.node.position.y;
    b.node.quaternion.copy(o.node.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), P.ry)); b.node.scale.setScalar(P.s * o.node.scale.x);
    b.node.updateMatrixWorld(true);
  } else if (seq.prop && m.extra) {
    // バランスボール: 座る所の真下に置き、弾んで下がった分だけ上からつぶれる(底は床のまま)
    // ボールの大きさ: ひざの曲げで座る高さを合わせ、足りない分だけ人物を上へ(足の裏は床のまま)
    const P = seq.prop, lift = (P.lift || 0) * o.node.scale.x;
    if (lift) for (const k of seq.keys) { const e = list.find((x) => x.f === f0 + k.df); if (e) e.t[1] = r2(e.t[1] + lift, 5); }
    const P2 = P;
    const b = addObj(newLib(P.id), { select: false, place: false }), sc = P2.top / 2 / 0.3;
    b.node.position.copy(o.node.localToWorld(new THREE.Vector3(P.x, 0, P.z))); b.node.quaternion.copy(o.node.quaternion); b.node.scale.setScalar(sc * o.node.scale.x);
    b.node.updateMatrixWorld(true);
    const bt = tOf(b.node), bl = (st.tl.keys[b.id] ||= []), q = clamp(1 + P.squash / P2.top, 0.5, 1);
    for (const k of seq.keys) { const tt = bt.slice(), u = k.ph ? q : 1; tt[8] = bt[8] * u; tt[7] = bt[7] / Math.sqrt(u); tt[9] = bt[9] / Math.sqrt(u); put(bl, { f: f0 + k.df, t: tt, raw: null }); }
    bl.sort((a, c) => a.f - c.f);
  }
  if (trial) return;
  st.tl.len = Math.max(st.tl.len, f0 + seq.total);
  for (const el of $$('[data-k="tl.len"]')) el.value = st.tl.len;
  if (!st.tl.on) setTlOn(true);
  applyFrame(st.tl.f); renderTl(); touch();
  notify(T("モーションのキーを {0} 個入れました", seq.keys.length), "info");
}
function autoKey(o) { if (o && st.tl.on && st.tl.auto) { setKey(o); renderTl(); } }
// 補間: キーごとの設定(ip)がなければ、全体の設定を使う。in = だんだん速く、out = だんだん遅く
const easeBy = (m, u) => (m === "linear" ? u : m === "step" ? 0 : m === "in" ? u * u : m === "out" ? 1 - (1 - u) * (1 - u) : u * u * (3 - 2 * u));
const ease = (u, k) => easeBy(k?.ip || st.tl.ease, u);
function applyFrame(f) {
  for (const o of st.objs) if (o.anim?.clip) animAt(o, f / st.tl.fps);
  const q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), e = new THREE.Euler();
  for (const [id, list] of Object.entries(st.tl.keys)) {
    const o = byId(+id);
    if (!o || !list.length) continue;
    let a = list[0], b = list[list.length - 1];
    for (let i = 0; i < list.length; i++) { if (list[i].f <= f) a = list[i]; if (list[i].f >= f) { b = list[i]; break; } }
    if (f <= list[0].f) b = a = list[0];
    if (f >= list[list.length - 1].f) a = b = list[list.length - 1];
    const u = a === b ? 0 : ease((f - a.f) / (b.f - a.f), a);
    const t = a.t.map((v, i) => (i >= 3 && i < 7 ? v : v + (b.t[i] - v) * u));
    q0.fromArray(a.t, 3); q1.fromArray(b.t, 3); q0.slerp(q1, u); t.splice(3, 4, ...q0.toArray());
    setT(o.node, t);
    if (a.sub && b.sub) for (const [nm, ta] of Object.entries(a.sub)) {
      const n = o.node.getObjectByName(nm), tb = b.sub[nm];
      if (!n || !tb) continue;
      const v = ta.map((x, i) => (i >= 3 && i < 7 ? x : x + (tb[i] - x) * u));
      q0.fromArray(ta, 3); q1.fromArray(tb, 3); q0.slerp(q1, u); v.splice(3, 4, ...q0.toArray()); setT(n, v);
    }
    if (a.pp && b.pp) for (const [p, ta] of Object.entries(a.pp)) {
      const n = partNode(o, p), tb = b.pp[p];
      if (!n || !tb) continue;
      const v = ta.map((x, i) => (i >= 3 && i < 7 ? x : x + (tb[i] - x) * u));
      q0.fromArray(ta, 3); q1.fromArray(tb, 3); q0.slerp(q1, u); v.splice(3, 4, ...q0.toArray()); setT(n, v);
    }
    if (o.kind === "doll" && a.raw && b.raw) {
      const J = o.node.userData.dj;
      for (const [n, j] of Object.entries(J)) {
        const ra = a.raw[n], rb = b.raw[n];
        if (!ra || !rb) continue;
        q0.setFromEuler(e.set(ra[0] * D2R, ra[1] * D2R, ra[2] * D2R, j.rotation.order));
        q1.setFromEuler(e.set(rb[0] * D2R, rb[1] * D2R, rb[2] * D2R, j.rotation.order));
        j.quaternion.copy(q0.slerp(q1, u));
      }
      const ha = a.raw._hp || [0, 0, 0], hb = b.raw._hp || [0, 0, 0], dm = o.node.userData.dm;
      J.hips.position.set(ha[0] + (hb[0] - ha[0]) * u, (dm?.hipY || 0) + ha[1] + (hb[1] - ha[1]) * u, ha[2] + (hb[2] - ha[2]) * u);
      D.secLerp(o.node, a.raw, b.raw, u);
      // 口の開き(食べる・話すモーション)
      if (a.raw._mouth != null || b.raw._mouth != null || o.node.userData.vm?.mouthW) D.setMouth(o.node, (a.raw._mouth || 0) + ((b.raw._mouth || 0) - (a.raw._mouth || 0)) * u);
    }
  }
  camAt(f);
  need();
}
// カメラの動き: タイムラインのカメラのキー(位置・見る所・視野角)の間をなめらかにつなぐ。キーが 2 つ以上のときだけ動かす
function camAt(f) {
  const list = st.tl.cam || [];
  if (list.length < 2) return;
  let a = list[0], b = list[list.length - 1];
  for (let i = 0; i < list.length; i++) { if (list[i].f <= f) a = list[i]; if (list[i].f >= f) { b = list[i]; break; } }
  if (f <= list[0].f) b = a = list[0];
  if (f >= list[list.length - 1].f) a = b = list[list.length - 1];
  const u = a === b ? 0 : ease((f - a.f) / (b.f - a.f), a), L = (x, y) => x + (y - x) * u;
  // 見る所はまっすぐ、カメラは見る所のまわりを回り込むようにつなぐ(途中で近づきすぎないように、向き・高さ・距離で混ぜる)
  const sph = (k) => { const x = k.p[0] - k.t[0], y = k.p[1] - k.t[1], z = k.p[2] - k.t[2], r = Math.hypot(x, y, z) || 1e-6; return [Math.atan2(x, z), Math.asin(clamp(y / r, -1, 1)), r]; };
  const sa = sph(a), sb = sph(b); let daz = sb[0] - sa[0]; daz = Math.atan2(Math.sin(daz), Math.cos(daz));
  const az = sa[0] + daz * u, el = L(sa[1], sb[1]), r = L(sa[2], sb[2]);
  g.oc.target.set(L(a.t[0], b.t[0]), L(a.t[1], b.t[1]), L(a.t[2], b.t[2]));
  g.cam.position.set(g.oc.target.x + Math.sin(az) * Math.cos(el) * r, g.oc.target.y + Math.sin(el) * r, g.oc.target.z + Math.cos(az) * Math.cos(el) * r);
  g.cam.fov = L(a.fov, b.fov); g.cam.updateProjectionMatrix();
  g.cam.lookAt(g.oc.target); g.oc.update(); syncCam();
}
function camKeyNote() {
  const el = $('[data-c="camkeyn"]'); if (!el) return;
  const n = (st.tl.cam || []).length;
  el.textContent = n ? T("カメラのキー: {0} 個({1})", n, st.tl.cam.map((k) => k.f).join(", ")) : "";
}
function camKey(del) {
  pushUndo();
  const f = st.tl.f, list = (st.tl.cam ||= []).filter((k) => k.f !== f);
  if (!del) { list.push({ f, p: g.cam.position.toArray(), t: g.oc.target.toArray(), fov: g.cam.fov }); list.sort((a, b) => a.f - b.f); if (!st.tl.on) setTlOn(true); }
  st.tl.cam = list; camKeyNote(); renderTl(); touch();
}
function syncTl() {
  for (const el of $$('[data-k="tl.f"]')) if (document.activeElement !== el) el.value = st.tl.f;
  $('[data-c="tlplay"]').textContent = T(st.tl.play ? "■ 停止" : "▶ 再生");
  drawTl();
}
function renderTl() { if (st.tl.on) drawTl(); }
const TLG = 78, TLR = 16, TLH = 18, TLMAX = 10, TLO = TLR + TLH; // TLO: 物の行の始まり(上の 1 行はカメラ)
// 表示しているフレームの範囲(拡大・縮小・左右に動かす)
function tlView() {
  const L = st.tl.len, v1 = st.tl.v1 == null ? L : clamp(st.tl.v1, 1, L), v0 = clamp(st.tl.v0 || 0, 0, v1 - 1);
  return [v0, Math.max(v0 + 1, v1)];
}
const tlRange = () => { const a = Math.max(0, Math.round(Math.min(+st.tl.r0 || 0, +st.tl.r1 || 0))), b = Math.round(Math.max(+st.tl.r0 || 0, +st.tl.r1 || 0)); return [a, b]; };
const kid = (id, f) => id + ":" + f;
function drawTl() {
  const cv = $('[data-c="tlcv"]'), box = $('[data-c="tl"]');
  if (!st.tl.on || !cv.clientWidth) return;
  const rows = tlRows(), wantH = TLO + Math.max(4, rows.length) * TLH + 6;
  if (Math.abs(cv.clientHeight - wantH) > 1) { cv.style.height = wantH + "px"; requestAnimationFrame(resize); }
  const W = cv.clientWidth, H = cv.clientHeight, dpr = window.devicePixelRatio || 1;
  if (cv.width !== W * dpr || cv.height !== H * dpr) { cv.width = W * dpr; cv.height = H * dpr; }
  const c = cv.getContext("2d");
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  const C = (k, d) => cssv(box, k, d);
  c.fillStyle = C("--tl-bg", "#13161b"); c.fillRect(0, 0, W, H);
  const [v0, v1] = tlView(), x = (f) => TLG + ((f - v0) / (v1 - v0)) * (W - TLG - 8);
  c.fillStyle = C("--tl-ruler", "#1b2027"); c.fillRect(TLG - 3, 0, W, TLR - 2);
  // 範囲(コピー・くり返し再生に使う)
  const [r0, r1] = tlRange();
  if (r1 > r0) { c.fillStyle = C("--tl-range", "#3db4a61f"); c.fillRect(Math.max(TLG - 3, x(r0)), 0, Math.max(0, x(r1) - Math.max(TLG - 3, x(r0))), H); }
  c.fillStyle = C("--tl-text", "#9fb0c2"); c.font = "11px system-ui";
  c.strokeStyle = C("--tl-line", "#303744"); c.lineWidth = 1;
  const span = v1 - v0, step = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].find((s) => (s / span) * (W - TLG) >= 28) || 1000;
  c.beginPath(); c.moveTo(TLG - 3.5, 0); c.lineTo(TLG - 3.5, H); c.stroke();
  for (let f = Math.ceil(v0 / step) * step; f <= v1; f += step) { const px = x(f); c.beginPath(); c.moveTo(px + 0.5, TLR - 4); c.lineTo(px + 0.5, H); c.stroke(); if (f % (step * 2) === 0) c.fillText(String(f), px + 2, 10); }
  c.save(); c.beginPath(); c.rect(TLG - 3, 0, W, H); c.clip();
  // カメラの行(物の行と分けて、専用の色の ◆ で表示)
  { const y = TLR, ky = y + 9, ck = st.tl.cam || [], cc = C("--tl-cam", "#5ec8ff");
    c.strokeStyle = cc; c.globalAlpha = 0.5;
    for (let i = 1; i < ck.length; i++) { c.beginPath(); c.moveTo(x(ck[i - 1].f), ky + 0.5); c.lineTo(x(ck[i].f), ky + 0.5); c.stroke(); }
    c.globalAlpha = 1; c.strokeStyle = C("--tl-line", "#303744"); c.beginPath(); c.moveTo(0, y + TLH - 0.5); c.lineTo(W, y + TLH - 0.5); c.stroke();
    for (const k of ck) { const kx = x(k.f); if (kx < TLG - 8 || kx > W + 8) continue; c.fillStyle = cc; c.beginPath(); c.moveTo(kx, ky - 6); c.lineTo(kx + 5, ky); c.lineTo(kx, ky + 6); c.lineTo(kx - 5, ky); c.closePath(); c.fill(); if (k.f === st.tl.f) { c.strokeStyle = C("--tl-keycur", "#ffffff"); c.lineWidth = 1.5; c.stroke(); c.lineWidth = 1; } }
  }
  rows.forEach((o, r) => {
    const y = TLO + r * TLH;
    if (o.id === st.sel) { c.fillStyle = C("--tl-row", "#1a2540"); c.fillRect(0, y, W, TLH); }
    const ks = st.tl.keys[o.id] || [];
    // キーの間の線(同じ形が続く所は線で結ぶ)
    c.strokeStyle = C("--tl-line", "#303744");
    for (let i = 1; i < ks.length; i++) { c.beginPath(); c.moveTo(x(ks[i - 1].f), y + 9.5); c.lineTo(x(ks[i].f), y + 9.5); c.stroke(); }
    for (const k of ks) {
      const kx = x(k.f), ky = y + 9, on = st.tl.ks.has(kid(o.id, k.f)), m = k.ip || "";
      if (kx < TLG - 8 || kx > W + 8) continue;
      c.fillStyle = on ? C("--tl-keysel", "#ff6b6b") : C("--tl-key", "#ffd24d");
      c.beginPath();
      // 形で補間がわかる: ◆ なめらか(全体の設定) ● 一定の速さ ■ 切り替え ◀ だんだん速く ▶ だんだん遅く
      if (m === "linear") c.arc(kx, ky, 4.5, 0, Math.PI * 2);
      else if (m === "step") c.rect(kx - 4.5, ky - 4.5, 9, 9);
      else if (m === "in") { c.moveTo(kx + 5, ky - 6); c.lineTo(kx + 5, ky + 6); c.lineTo(kx - 5, ky); }
      else if (m === "out") { c.moveTo(kx - 5, ky - 6); c.lineTo(kx - 5, ky + 6); c.lineTo(kx + 5, ky); }
      else { c.moveTo(kx, ky - 6); c.lineTo(kx + 5, ky); c.lineTo(kx, ky + 6); c.lineTo(kx - 5, ky); }
      c.closePath(); c.fill();
      if (o.id === st.sel && k.f === st.tl.f) { c.strokeStyle = C("--tl-keycur", "#ffffff"); c.lineWidth = 1.5; c.stroke(); c.lineWidth = 1; }
    }
  });
  const bx = g.tlBox;
  if (bx) { c.fillStyle = C("--tl-box", "#4f9bff33"); c.strokeStyle = C("--tl-boxline", "#4f9bff"); const X0 = Math.min(bx.x0, bx.x1), Y0 = Math.min(bx.y0, bx.y1); c.fillRect(X0, Y0, Math.abs(bx.x1 - bx.x0), Math.abs(bx.y1 - bx.y0)); c.strokeRect(X0 + 0.5, Y0 + 0.5, Math.abs(bx.x1 - bx.x0), Math.abs(bx.y1 - bx.y0)); }
  c.strokeStyle = C("--tl-head", "#3db4a6"); c.lineWidth = 2;
  c.beginPath(); c.moveTo(x(st.tl.f), 0); c.lineTo(x(st.tl.f), H); c.stroke();
  c.restore();
  // 補間の欄: 選んだキーがみな同じ補間なら、それを表示する
  const ips = new Set(selKeys().map(([, k]) => k.ip || "")), ipEl = $('[data-k="tl.ip"]');
  if (ipEl && document.activeElement !== ipEl) ipEl.value = ips.size === 1 ? [...ips][0] : "";
  // 名前の列(上に重ねる)
  c.fillStyle = C("--tl-bg", "#13161b"); c.fillRect(0, TLR, TLG - 4, TLH); c.fillStyle = C("--tl-cam", "#5ec8ff"); c.fillText(T("🎥 カメラ"), 4, TLR + 13);
  rows.forEach((o, r) => { const y = TLO + r * TLH; c.fillStyle = o.id === st.sel ? C("--tl-row", "#1a2540") : C("--tl-bg", "#13161b"); c.fillRect(0, y, TLG - 4, TLH); c.fillStyle = C("--tl-text", "#9fb0c2"); c.save(); c.beginPath(); c.rect(0, y, TLG - 6, TLH); c.clip(); c.fillText(o.name, 4, y + 13); c.restore(); });
}
function tlRows() { return st.objs.filter((o) => (st.tl.keys[o.id]?.length || o.id === st.sel)).slice(0, TLMAX); }
// 選んだキー([物, キー] の組)。消えたキーは選択から外す
function selKeys() {
  const out = [];
  for (const id of Object.keys(st.tl.keys)) for (const k of st.tl.keys[id]) if (st.tl.ks.has(kid(id, k.f))) out.push([+id, k]);
  if (out.length !== st.tl.ks.size) st.tl.ks = new Set(out.map(([id, k]) => kid(id, k.f)));
  return out;
}
// キーを動かした後: 同じフレームに重なったら、動かした方を残す
function settleKeys(id, moved) {
  const list = st.tl.keys[id] || [], keep = new Map();
  for (const k of list) if (!moved.has(k)) keep.set(k.f, k);
  for (const k of list) if (moved.has(k)) keep.set(k.f, k);
  st.tl.keys[id] = [...keep.values()].sort((a, b) => a.f - b.f);
}
function bindTl() {
  const cv = $('[data-c="tlcv"]');
  let drag = null;
  const geo = () => { const r = cv.getBoundingClientRect(), [v0, v1] = tlView(); return { r, v0, v1, fx: (px) => v0 + ((px - TLG) / (r.width - TLG - 8)) * (v1 - v0), xf: (f) => TLG + ((f - v0) / (v1 - v0)) * (r.width - TLG - 8) }; };
  const at = (e) => {
    const G = geo(), px = e.clientX - G.r.left, py = e.clientY - G.r.top, f = clamp(Math.round(G.fx(px)), 0, st.tl.len), row = Math.floor((py - TLO) / TLH), rows = tlRows();
    const o = py >= TLO ? rows[row] : null;
    let key = null;
    if (o && px >= TLG - 6) { let best = 7; for (const k of st.tl.keys[o.id] || []) { const d = Math.abs(G.xf(k.f) - px); if (d < best) { best = d; key = k; } } }
    return { f, o, key, px, py, G };
  };
  cv.addEventListener("pointerdown", (e) => {
    if (e.button === 1) { e.preventDefault(); const h = at(e); drag = { pan: true, px: h.px, v: tlView() }; cv.setPointerCapture(e.pointerId); return; }
    if (e.button !== 0) return;
    cv.setPointerCapture(e.pointerId); st.tl.focus = true;
    const h = at(e), add = e.shiftKey || e.ctrlKey || e.metaKey;
    if (h.py < TLO || h.px < TLG - 6) { drag = { scrub: true }; if (h.o && h.o.id !== st.sel) selectObj(h.o.id); seek(h.f); return; }
    if (h.key) {
      const id = kid(h.o.id, h.key.f);
      if (add) { if (st.tl.ks.has(id)) st.tl.ks.delete(id); else st.tl.ks.add(id); }
      else if (!st.tl.ks.has(id)) st.tl.ks = new Set([id]);
      if (h.o.id !== st.sel) selectObj(h.o.id);
      drag = { move: true, f0: h.f, dup: e.altKey, ks: null, moved: false };
      drawTl(); return;
    }
    // 空いた所: クリックならそのフレームへ、ドラッグなら囲んだキーを選ぶ
    drag = { box: true, add, x0: h.px, y0: h.py, f: h.f, o: h.o, moved: false };
  });
  cv.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const h = at(e);
    if (drag.pan) { const [v0, v1] = drag.v, df = ((drag.px - h.px) / (h.G.r.width - TLG - 8)) * (v1 - v0), d = clamp(df, -v0, st.tl.len - v1); st.tl.v0 = v0 + d; st.tl.v1 = v1 + d; drawTl(); return; }
    if (drag.scrub) { seek(h.f); return; }
    if (drag.move) {
      const df = h.f - drag.f0;
      if (!drag.ks) { if (!df) return; pushUndo(); drag.ks = selKeys(); if (drag.dup) for (const [id, k] of drag.ks) st.tl.keys[id].push(JSON.parse(JSON.stringify(k))); drag.orig = drag.ks.map(([, k]) => k.f); }
      const lo = Math.min(...drag.orig), hi = Math.max(...drag.orig), d = clamp(df, -lo, st.tl.len - hi);
      drag.ks.forEach(([, k], i) => { k.f = drag.orig[i] + d; });
      st.tl.ks = new Set(drag.ks.map(([id, k]) => kid(id, k.f)));
      drag.moved = true; drawTl(); return;
    }
    if (drag.box) {
      if (!drag.moved && Math.abs(h.px - drag.x0) + Math.abs(h.py - drag.y0) < 4) return;
      drag.moved = true; g.tlBox = { x0: drag.x0, y0: drag.y0, x1: h.px, y1: h.py };
      const fa = Math.min(h.G.fx(drag.x0), h.G.fx(h.px)), fb = Math.max(h.G.fx(drag.x0), h.G.fx(h.px)), ra = Math.floor((Math.min(drag.y0, h.py) - TLO) / TLH), rb = Math.floor((Math.max(drag.y0, h.py) - TLO) / TLH);
      const set = new Set(drag.add ? st.tl.ks : []);
      tlRows().forEach((o, r) => { if (r < ra || r > rb) return; for (const k of st.tl.keys[o.id] || []) if (k.f >= fa - 0.5 && k.f <= fb + 0.5) set.add(kid(o.id, k.f)); });
      st.tl.ks = set; drawTl();
    }
  });
  const end = () => {
    if (!drag) return;
    if (drag.move && drag.moved) {
      const by = new Map();
      for (const [id, k] of drag.ks) { if (!by.has(id)) by.set(id, new Set()); by.get(id).add(k); }
      for (const [id, m] of by) settleKeys(id, m);
      applyFrame(st.tl.f); touch();
    }
    if (drag.box && !drag.moved) { if (!drag.add) st.tl.ks = new Set(); if (drag.o && drag.o.id !== st.sel) selectObj(drag.o.id); seek(drag.f); }
    g.tlBox = null; drag = null; drawTl();
  };
  cv.addEventListener("pointerup", end);
  cv.addEventListener("pointercancel", end);
  cv.addEventListener("dblclick", (e) => { const h = at(e); if (h.key) seek(h.key.f); });
  // ホイールで拡大・縮小(マウスの所が中心)、Shift+ホイールで左右に動かす
  cv.addEventListener("wheel", (e) => {
    e.preventDefault();
    const h = at(e), [v0, v1] = tlView(), L = st.tl.len;
    if (e.shiftKey) { const d = clamp(((e.deltaY || e.deltaX) / 400) * (v1 - v0), -v0, L - v1); st.tl.v0 = v0 + d; st.tl.v1 = v1 + d; }
    else {
      const fm = h.G.fx(h.px), k = Math.exp(e.deltaY * 0.0015), span = clamp((v1 - v0) * k, 4, L);
      let a = fm - (fm - v0) * (span / (v1 - v0)); a = clamp(a, 0, L - span);
      st.tl.v0 = a; st.tl.v1 = a + span;
    }
    drawTl();
  }, { passive: false });
}
// ---- キーの編集(コピー・貼り付け・左右反転・複製・消す・補間・間隔・時間を逆に)
function copyKeys(t, quiet = false) {
  const ks = selKeys(), o = selObj();
  if (!ks.length) {
    if (!o) { notify("先に物を選んでください", "info", t); return; }
    st.tl.clip = { rows: [{ id: o.id, kind: o.kind, keys: [{ f: 0, ...keyOf(o) }] }] };
    notify(T("今のフレームの状態をコピーしました"), "info", t); return;
  }
  const f0 = Math.min(...ks.map(([, k]) => k.f)), rows = new Map();
  for (const [id, k] of ks) { if (!rows.has(id)) rows.set(id, { id, kind: byId(id)?.kind, keys: [] }); rows.get(id).keys.push({ ...JSON.parse(JSON.stringify(k)), f: k.f - f0 }); }
  st.tl.clip = { rows: [...rows.values()] };
  if (!quiet) notify(T("{0} 個のキーをコピーしました", ks.length), "info", t);
}
// 貼り付け: 1 つの物からコピーしたキーは、選んだ物へ。いくつもの物からコピーしたキーは、それぞれ同じ物へ
// mirror: 人物のポーズの左右を入れ替える(位置・向きはそのまま)
function pasteKeys(t, mirror = false, sameObj = false) {
  const c = st.tl.clip, o = selObj();
  if (!c?.rows?.length) { notify("先にコピーしてください", "info", t); return; }
  const targets = c.rows.length === 1 && !sameObj ? (o ? [[o, c.rows[0]]] : []) : c.rows.map((r) => [byId(r.id), r]).filter(([x]) => x);
  if (!targets.length) { notify("先に物を選んでください", "info", t); return; }
  pushUndo();
  const ns = new Set();
  for (const [ob, row] of targets) {
    const list = (st.tl.keys[ob.id] ||= []), same = row.id === ob.id, cur = keyOf(ob);
    for (const k of row.keys) {
      const f = clamp(st.tl.f + k.f, 0, st.tl.len), old = list.find((x) => x.f === f) || cur;
      // 別の物へは位置・向きを写さない。人物どうしならポーズを写す(当てる範囲も使う)
      let raw = ob.kind === "doll" ? (row.kind === "doll" && k.raw ? JSON.parse(JSON.stringify(k.raw)) : old.raw) : null;
      if (raw && mirror && row.kind === "doll" && k.raw) raw = D.mirrorRaw(raw, ob.node);
      if (raw && ob.kind === "doll" && row.kind === "doll" && k.raw) raw = mergeScope(old.raw || cur.raw, raw, st.pscope);
      const nk = { f, t: same ? k.t.slice() : old.t.slice(), raw, ...(k.ip ? { ip: k.ip } : {}) };
      const i = list.findIndex((x) => x.f === f);
      if (i >= 0) list[i] = nk; else list.push(nk);
      ns.add(kid(ob.id, f));
    }
    list.sort((a, b) => a.f - b.f);
  }
  st.tl.ks = ns;
  applyFrame(st.tl.f); touch(); renderTl(); syncObjVals();
}
function editKeys(t, fn, msg) {
  const ks = selKeys();
  if (!ks.length) { notify("先にタイムラインでキーを選んでください", "info", t); return; }
  pushUndo();
  const by = new Map();
  for (const [id, k] of ks) { if (!by.has(id)) by.set(id, []); by.get(id).push(k); }
  fn(ks, by);
  for (const [id, a] of by) settleKeys(id, new Set(a));
  st.tl.ks = new Set([...by].flatMap(([id, a]) => a.filter((k) => st.tl.keys[id]?.includes(k)).map((k) => kid(id, k.f))));
  applyFrame(st.tl.f); touch(); renderTl(); syncObjVals();
  if (msg) notify(msg, "info", t);
}
// 複製: 選んだキーを、それぞれ同じ物へ、今のフレームから並べる(コピーした物は変えない)
const dupKeys = (t) => {
  if (!selKeys().length) { notify("先にタイムラインでキーを選んでください", "info", t); return; }
  const keep = st.tl.clip; copyKeys(null, true); pasteKeys(t, false, true); st.tl.clip = keep;
};
const delKeys = (t) => editKeys(t, (ks, by) => { for (const [id, a] of by) st.tl.keys[id] = st.tl.keys[id].filter((k) => !a.includes(k)); }, "");
const scaleKeys = (t) => { const s = clamp(+st.tl.sc || 100, 10, 1000) / 100, c = st.tl.f; editKeys(t, (ks) => { for (const [, k] of ks) k.f = clamp(Math.round(c + (k.f - c) * s), 0, st.tl.len); }, T("キーの間隔を {0}% にしました", Math.round(s * 100))); };
// 時間を逆に: キーの並びを逆にし、区間ごとの補間も付け替える(だんだん速く ⇔ だんだん遅く)ので、ちょうど逆再生の動きになる
const revKeys = (t) => editKeys(t, (ks, by) => {
  const sw = (m) => (m === "in" ? "out" : m === "out" ? "in" : m), put = (k, m) => { if (m) k.ip = m; else delete k.ip; };
  for (const [, a] of by) {
    const q = a.slice().sort((x, y) => x.f - y.f), n = q.length, ips = q.map((k) => k.ip), lo = q[0].f, hi = q[n - 1].f;
    for (const k of q) k.f = lo + hi - k.f;
    for (let j = 0; j < n - 1; j++) put(q[j + 1], sw(ips[j]));
    put(q[0], ips[n - 1]);
  }
}, T("選んだキーの時間を逆にしました"));
const ipKeys = (v) => { if (!selKeys().length) return; editKeys(null, (ks) => { for (const [, k] of ks) { if (v) k.ip = v; else delete k.ip; } }, ""); };
function seek(f) { st.tl.f = clamp(Math.round(f), 0, st.tl.len); st.tl.fpos = st.tl.f; applyFrame(st.tl.f); syncTl(); syncObjVals(); }
function jumpKey(dir) {
  const fs = [...new Set(Object.values(st.tl.keys).flat().map((k) => k.f))].sort((a, b) => a - b);
  const f = dir > 0 ? fs.find((x) => x > st.tl.f) : fs.reverse().find((x) => x < st.tl.f);
  if (f != null) seek(f);
}
// ---------------------------------------------------------------- 動きの取り込み
// 記録した動きを、人物の今の位置・向きから、今のフレーム以降のキーにする
function putMotion(o, m) {
  const fr = Array.isArray(m?.frames) ? m.frames.filter((x) => x && x.raw) : [];
  if (!fr.length) { notify(T("動きのファイルを読めませんでした"), "error"); return; }
  pushUndo();
  const fps = st.tl.fps || 30, step = (+m.fps || 30) / fps, n = o.node, p0 = n.position.clone(), ry0 = n.rotation.y, dr = ry0 - (+m.ry0 || 0);
  const cs = Math.cos(dr), sn = Math.sin(dr), f0 = st.tl.f, cnt = Math.max(1, Math.floor((fr.length - 1) / step) + 1);
  for (let i = 0; i < cnt; i++) {
    const q = fr[Math.min(fr.length - 1, Math.round(i * step))], p = q.p || [0, 0, 0];
    n.position.set(p0.x + p[0] * cs + p[2] * sn, p0.y + p[1], p0.z - p[0] * sn + p[2] * cs);
    n.rotation.y = ry0 + (+q.ry || 0);
    D.setRaw(n, q.raw, { reset: true }); n.updateMatrixWorld(true);
    setKey(o, f0 + i);
  }
  st.tl.len = Math.max(st.tl.len, f0 + cnt);
  for (const el of $$('[data-k="tl.len"]')) el.value = st.tl.len;
  if (!st.tl.on) setTlOn(true);
  seek(f0); renderTl(); touch();
  notify(T("動きを {0} フレームのキーにしました", cnt), "info");
}
function loadMotionFile(file) {
  const o = selObj();
  if (o?.kind !== "doll") { notify(T("先に人物を選んでください"), "info"); return; }
  file?.text().then((t) => { const m = JSON.parse(t); if (m?.kind !== "cca-motion") throw new Error("kind"); putMotion(o, m); }).catch(() => notify(T("動きのファイルを読めませんでした"), "error"));
}
function setTlOn(on) {
  st.tl.on = on;
  $('[data-c="tl"]').classList.toggle("on", on);
  $('[data-c="tlon"]').classList.toggle("on", on);
  if (!on) st.tl.play = false;
  requestAnimationFrame(() => { resize(); syncTl(); });
}

// ---------------------------------------------------------------- 書き出し
// 書き出し・アイコン用の描画。画面と同じ描画の仕組み(材質・絵・形)を使い回し、描いた絵だけを別のキャンバスに写す
function shotRenderer() {
  if (g.shot) return g.shot;
  const cv = document.createElement("canvas"); cv.width = cv.height = 128;
  const x = cv.getContext("2d", { willReadFrequently: false });
  return (g.shot = {
    domElement: cv, setClearColor() {}, setPixelRatio() {},
    setSize(w, h) { if (cv.width !== w) cv.width = w; if (cv.height !== h) cv.height = h; },
    render(scene, cam) {
      const r = g.renderer, el = r.domElement, W = cv.width, H = cv.height, pr = r.getPixelRatio(), sz = r.getSize(new THREE.Vector2()), cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(), fit = W <= el.width && H <= el.height;
      const vp = r.getViewport(new THREE.Vector4()), sc = r.getScissor(new THREE.Vector4()), st0 = r.getScissorTest();
      r.setClearColor(0x000000, 0); if (r.shadowMap.enabled) r.shadowMap.needsUpdate = true;
      try {
        if (fit) { r.setViewport(0, 0, W / pr, H / pr); r.setScissor(0, 0, W / pr, H / pr); r.setScissorTest(true); } else { r.setPixelRatio(1); r.setSize(W, H, false); }
        r.render(scene, cam);
        x.clearRect(0, 0, W, H); x.drawImage(el, 0, el.height - H, W, H, 0, 0, W, H);
      } finally {
        if (fit) { r.setViewport(vp); r.setScissor(sc); r.setScissorTest(st0); } else { r.setPixelRatio(pr); r.setSize(sz.x, sz.y, false); }
        r.setClearColor(cc, ca); g.need = true; g.camOnly = false;
      }
    },
  });
}
function shotCam() {
  const r = frameRect(), cam = g.cam.clone();
  cam.aspect = g.vw / g.vh;
  cam.setViewOffset(g.vw, g.vh, r.x, r.y, r.w, r.h);
  cam.updateProjectionMatrix();
  return cam;
}
function withHelpersHidden(fn) {
  // 光だけの道具(全方位の光・スポットライト)の目印も隠す(光はそのまま)
  const marks = st.objs.filter((o) => o.kind === "lib" && LIGHT_DEF[o.libId]?.mark).flatMap((o) => { const a = []; o.node.traverse((n) => { if (n.isMesh) a.push(n); }); return a; });
  const over = g.scene.children.filter((x) => (x.userData.helper && x.userData.helper !== "ground") || x.material?.depthTest === false); // 揺れ物・衝突の範囲など、画面にだけ出す印は全部隠す
  const hide = [...over, g.ptcH, g.grid, g.tcH, g.jm, g.selBox, g.mBox, g.extra, g.links, ...marks, ...st.objs.flatMap((o) => o.node.userData.handles || [])].filter((x, i, a) => x && a.indexOf(x) === i), was = hide.map((h) => h.visible);
  hide.forEach((h) => { h.visible = false; });
  try { return fn(); } finally { hide.forEach((h, i) => { h.visible = was[i]; }); need(); }
}
function outSize(max = 4096) {
  let w = clamp(Math.round(st.out.w) || 1024, 16, max), h = clamp(Math.round(st.out.h) || 1024, 16, max);
  return [w, h];
}
function bgColor() { const b = st.out.bg; return b === "white" ? "#ffffff" : b === "black" ? "#000000" : b === "color" ? st.out.color : null; }
function renderImage(W, H, rr = shotRenderer()) {
  return withHelpersHidden(() => {
    const cam = shotCam(), bg = bgColor(), old = g.scene.background;
    g.scene.background = bg ? new THREE.Color(bg) : null;
    rr.setClearColor(0x000000, 0);
    rr.setSize(W, H, false);
    rr.render(g.scene, cam);
    g.scene.background = old;
    return rr.domElement;
  });
}
const OP_COL = [[255, 0, 0], [255, 85, 0], [255, 170, 0], [255, 255, 0], [170, 255, 0], [85, 255, 0], [0, 255, 0], [0, 255, 85], [0, 255, 170], [0, 255, 255], [0, 170, 255], [0, 85, 255], [0, 0, 255], [85, 0, 255], [170, 0, 255], [255, 0, 255], [255, 0, 170], [255, 0, 85]];
const OP_LIMB = [[1, 2], [1, 5], [2, 3], [3, 4], [5, 6], [6, 7], [1, 8], [8, 9], [9, 10], [1, 11], [11, 12], [12, 13], [1, 0], [0, 14], [14, 16], [0, 15], [15, 17]];
const HAND_E = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [0, 9], [9, 10], [10, 11], [11, 12], [0, 13], [13, 14], [14, 15], [15, 16], [0, 17], [17, 18], [18, 19], [19, 20]];
function renderPose(W, H) {
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const c = cv.getContext("2d");
  c.fillStyle = "#000"; c.fillRect(0, 0, W, H);
  const cam = shotCam(), k = Math.min(W, H) / 512, proj = (v) => { const p = v.clone().project(cam); return p.z > 1 || p.z < -1 ? null : [(p.x + 1) / 2 * W, (1 - p.y) / 2 * H]; };
  for (const o of st.objs) {
    if (o.kind !== "doll" || o.hidden) continue;
    const P = D.openposePoints(o.node, THREE);
    if (!P) continue;
    const B = P.seen(cam.position).map((v) => v && proj(v));
    c.globalAlpha = 0.6;
    OP_LIMB.forEach(([a, b], i) => {
      if (!B[a] || !B[b]) return;
      const [x1, y1] = B[a], [x2, y2] = B[b], len = Math.hypot(x2 - x1, y2 - y1), ang = Math.atan2(y2 - y1, x2 - x1);
      c.fillStyle = `rgb(${OP_COL[i].join(",")})`;
      c.beginPath(); c.ellipse((x1 + x2) / 2, (y1 + y2) / 2, len / 2, 4 * k, ang, 0, Math.PI * 2); c.fill();
    });
    c.globalAlpha = 1;
    B.forEach((p, i) => { if (!p) return; c.fillStyle = `rgb(${OP_COL[i].join(",")})`; c.beginPath(); c.arc(p[0], p[1], 4 * k, 0, Math.PI * 2); c.fill(); });
    // 顔: こちらを向いているときだけ、白い点で描く
    if (st.out.face && P.face && P.faceN.dot(cam.position.clone().sub(P.faceC)) > 0) { c.fillStyle = "#ffffff"; for (const v of P.face) { const q = proj(v); if (q) { c.beginPath(); c.arc(q[0], q[1], Math.max(1.2, 1.5 * k), 0, Math.PI * 2); c.fill(); } } }
    if (st.out.hands) for (const hand of P.hands) {
      const hp = hand.map(proj);
      HAND_E.forEach(([a, b], i) => {
        if (!hp[a] || !hp[b]) return;
        c.strokeStyle = `hsl(${(i / HAND_E.length) * 360},100%,50%)`; c.lineWidth = Math.max(1, 2 * k);
        c.beginPath(); c.moveTo(...hp[a]); c.lineTo(...hp[b]); c.stroke();
      });
      c.fillStyle = "#0000ff";
      for (const p of hp) if (p) { c.beginPath(); c.arc(p[0], p[1], Math.max(1.5, 2 * k), 0, Math.PI * 2); c.fill(); }
    }
  }
  return cv;
}
// OpenPose 形式の JSON(画素の座標・[x, y, 確かさ] の並び)。体 18 点・手 21 点ずつ・顔 70 点
function poseJson() {
  const [W, H] = outSize(), cam = shotCam(), people = [];
  const proj = (v) => { const p = v.clone().project(cam); return p.z > 1 || p.z < -1 ? null : [(p.x + 1) / 2 * W, (1 - p.y) / 2 * H]; };
  const flat = (pts, ok = true) => pts.flatMap((v) => { const q = ok && v && proj(v); return q && q[0] >= 0 && q[0] <= W && q[1] >= 0 && q[1] <= H ? [Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100, 1] : [0, 0, 0]; });
  for (const o of st.objs) {
    if (o.kind !== "doll" || o.hidden) continue;
    const P = D.openposePoints(o.node, THREE);
    if (!P) continue;
    const faceOk = P.faceN.dot(cam.position.clone().sub(P.faceC)) > 0;
    people.push({ pose_keypoints_2d: flat(P.seen(cam.position)), face_keypoints_2d: st.out.face ? flat(P.face, faceOk) : null, hand_left_keypoints_2d: st.out.hands ? flat(P.hands[0]) : null, hand_right_keypoints_2d: st.out.hands ? flat(P.hands[1]) : null });
  }
  return { people, canvas_width: W, canvas_height: H };
}
// 書き出し欄の見本(書き出す範囲の OpenPose 画像)
function drawOpPreview() {
  const cv = $('[data-c="opv"]');
  if (!cv || st.out.kind !== "pose" || !cv.clientWidth) return;
  const [W, H] = outSize(), pw = Math.round(cv.clientWidth * (window.devicePixelRatio || 1)), ph = Math.round((pw * H) / W);
  if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
  cv.getContext("2d").drawImage(renderPose(pw, ph), 0, 0);
}
function renderOut(maxSide = 4096) {
  const [W, H] = outSize(maxSide);
  const src = st.out.kind === "pose" ? renderPose(W, H) : renderImage(W, H);
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  cv.getContext("2d").drawImage(src, 0, 0, W, H);
  return cv;
}
const toBlob = (cv, type = "image/png", q) => new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error(T("画像を作れませんでした")))), type, q));
function outName() { return String(st.out.name || "").trim() || (st.out.kind === "pose" ? "pose" : "3d"); }
async function saveImage(btn) {
  if (!st.objs.length) throw new Error(T("まだ何も置いていません"));
  const blob = await toBlob(renderOut());
  const body = new FormData();
  body.append("image", blob, "3d.png");
  body.append("source", `${outName()}.png`);
  body.append("ext", "png");
  body.append("name", outName());
  const pre = ctx.outPrefix?.();
  if (pre != null) body.append("prefix", pre);
  const r = await api.fetchApi("/cca_generator/imgedit/save", { method: "POST", body });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(j.error || `${r.status}`);
  ctx.onSaved?.(j);
  ctx.notify(`${T("保存しました")}: ${j.path}`, "info", btn, { sticky: true, file: { filename: j.filename, subfolder: j.subfolder || "", type: j.type || "output" } });
  return j;
}
// 「毛束を描く」: 頭の上をなぞった線を毛束にする(テクスチャに塗る方は cca_3d_tex.js)
function setupDraw() {
  const cv = g.renderer.domElement, rc = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const hit = (e) => {
    const o = selObj(); if (o?.kind !== "doll") return null;
    const R = cv.getBoundingClientRect(); ndc.set(((e.clientX - R.left) / R.width) * 2 - 1, -((e.clientY - R.top) / R.height) * 2 + 1); rc.setFromCamera(ndc, g.cam);
    const hs = D.rayHits(THREE, o.node, rc, g.cam.layers);
    return hs[0] ? { o, h: hs[0] } : null;
  };
  cv.addEventListener("pointerdown", (e) => { if (st.draw === "hair" && e.button === 0) hdDown(e); }, true);
  // 毛束で作る髪の根元を、画面で頭のガイドの上をドラッグして動かす(中心点(左右)と位置が変わる)
  let phDrag = false;
  const phRoot = (e) => {
    const o = selObj(), grp = o?.kind === "doll" ? (o.spec.phair || []).find((x) => x.id === st.phSel) : null, hd = o?.node.userData.dj?.head, G = grp && gdDims(o);
    if (!grp || !hd || !G) return false;
    const R = cv.getBoundingClientRect(); ndc.set(((e.clientX - R.left) / R.width) * 2 - 1, -((e.clientY - R.top) / R.height) * 2 + 1); rc.setFromCamera(ndc, g.cam);
    const h = gdHit(o, rc.ray); if (!h) return false;
    hd.updateMatrixWorld(true); const q = hd.worldToLocal(h.p.clone()), k0 = (st.dgs ?? 112) / 100, [c0, c1, c2] = G.c, ha = G.r[0] / k0, hb = G.r[1] / k0, hdp = G.r[2] / k0;
    grp.cx = Math.round(Math.atan2((q.x - c0) / ha, (q.z - c2) / hdp) * 180 / Math.PI);
    grp.pos = Math.round(clamp(Math.atan2((q.y - c1) / hb, Math.hypot((q.x - c0) / ha, (q.z - c2) / hdp)) * 180 / Math.PI, -40, 89));
    phApply(o, grp.id); refillSoon(o, false); return true;
  };
  cv.addEventListener("pointerdown", (e) => {
    if (st.draw !== "phroot" || e.button !== 0) return;
    e.stopImmediatePropagation(); e.preventDefault();
    pushUndo(); if (phRoot(e)) { phDrag = true; if (g.oc) g.oc.enabled = false; }
  }, true);
  cv.addEventListener("pointermove", (e) => { if (phDrag) { e.stopImmediatePropagation(); phRoot(e); } }, true);
  window.addEventListener("pointerup", () => { if (!phDrag) return; phDrag = false; if (g.oc) g.oc.enabled = true; renderPerson(); touch(); });
  // 流れの点を動かす: 点の近くを押してドラッグ(画面に平行な面の上で動かす)。点のない所で毛束を押すと、その毛束だけの点に切り替える
  let fDrag = null;
  const fRay = (e) => { const R = cv.getBoundingClientRect(); ndc.set(((e.clientX - R.left) / R.width) * 2 - 1, -((e.clientY - R.top) / R.height) * 2 + 1); rc.setFromCamera(ndc, g.cam); return R; };
  cv.addEventListener("pointerdown", (e) => {
    if (st.draw !== "phflow" || e.button !== 0) return;
    const o = selObj(), hd = o?.kind === "doll" ? o.node.userData.dj?.head : null, grp = hd ? (o.spec.phair || []).find((x) => x.id === st.phSel) : null, PC = grp && PH_FLOW.get(grp.id);
    if (!PC) return;
    const R = fRay(e), one = st.phStrand?.g === grp.id ? st.phStrand.k : null, chs = one != null ? [PC.str[one]] : PC.cols;
    hd.updateMatrixWorld(true);
    let best = null;
    chs.forEach((ch, j) => ch?.E.forEach((p, i) => { if (!i) return; const w = new THREE.Vector3(p[0], p[1], p[2]).applyMatrix4(hd.matrixWorld), sc = w.clone().project(g.cam), x = (sc.x + 1) / 2 * R.width + R.left, y = (1 - sc.y) / 2 * R.height + R.top, dd = Math.hypot(x - e.clientX, y - e.clientY); if (dd < 18 && (!best || dd < best.dd)) best = { j, i, dd, w }; }));
    if (best) {
      e.stopImmediatePropagation(); e.preventDefault(); if (g.oc) g.oc.enabled = false; pushUndo();
      const ch = chs[best.j];
      fDrag = { o, grp, hd, one, j: best.j, i: best.i, B: ch.B.map((p) => p.slice()), E: ch.E.map((p) => p.slice()), plane: new THREE.Plane().setFromNormalAndCoplanarPoint(g.cam.getWorldDirection(new THREE.Vector3()), best.w) };
      st.phHot = { j: best.j, i: best.i }; phFlowShow(); return;
    }
    // 点がなければ毛束を探す(このグループの毛束だけ)
    const ms = []; o.node.traverse((x) => { if (x.isSkinnedMesh && x.parent?.userData?.strand && x.parent.userData.pg === grp.id) ms.push(x); });
    const h = rc.intersectObjects(ms, false)[0];
    if (h) { e.stopImmediatePropagation(); e.preventDefault(); st.phStrand = { g: grp.id, k: h.object.parent.userData.sk }; renderPerson(); phFlowShow(); }
  }, true);
  // ドラッグ中の作り直しは 1 コマに 1 回だけ(マウスの動きが速くても重くならないように)
  cv.addEventListener("pointermove", (e) => {
    if (!fDrag) return; e.stopImmediatePropagation();
    fDrag.ev = e; if (fDrag.raf) return;
    fDrag.raf = requestAnimationFrame(() => { if (!fDrag) return; fDrag.raf = 0; fMove(fDrag.ev); });
  }, true);
  const fMove = (e) => {
    fRay(e); const w = rc.ray.intersectPlane(fDrag.plane, new THREE.Vector3()); if (!w) return;
    const { o, grp, hd, one, j, i, B, E } = fDrag, fm = B.length - 1, q = hd.worldToLocal(w.clone()), P2 = E.map((p) => p.slice());
    if ((st.phFlowMode || "pt") === "ch") {
      // チェーン: 1 つ前の点を中心に、動かした点から毛先までをまとめて回す(点の間の長さは変えない)
      const c0 = new THREE.Vector3(...E[i - 1]), a = new THREE.Vector3(...E[i]).sub(c0), b = q.clone().sub(c0);
      if (a.lengthSq() > 1e-10 && b.lengthSq() > 1e-10) { const rq = new THREE.Quaternion().setFromUnitVectors(a.normalize(), b.normalize()); for (let k = i; k <= fm; k++) { const v = new THREE.Vector3(...E[k]).sub(c0).applyQuaternion(rq).add(c0); P2[k] = [v.x, v.y, v.z]; } }
    } else P2[i] = [q.x, q.y, q.z];
    const Dd = Array.from({ length: fm }, (_, k) => [0, 1, 2].map((a) => +(P2[k + 1][a] - B[k + 1][a]).toFixed(4)));
    if (one != null) (grp.ind ||= {})[one] = Dd; else { grp.ch ||= []; grp.ch[j] = Dd; }
    phApply(o, grp.id); refillSoon(o, false); phFlowShow();
  };
  window.addEventListener("pointerup", () => { if (!fDrag) return; if (fDrag.raf) { cancelAnimationFrame(fDrag.raf); fMove(fDrag.ev); } fDrag = null; st.phHot = null; if (g.oc) g.oc.enabled = true; phFlowShow(); touch(); });
  // 毛束を置く: クリックで点を置く / ドラッグでなぞる。置いた点は、そのままの形で画面に出る(確定するまで人物には付かない)
  const surfN = (r) => r.h.face.normal.clone().transformDirection(r.h.object.matrixWorld);
  const surfPt = (r) => r.h.point.clone().add(r.h.face.normal.clone().transformDirection(r.h.object.matrixWorld).multiplyScalar(0.004));
  const airPt = (x, y, last) => { const R = cv.getBoundingClientRect(); ndc.set(((x - R.left) / R.width) * 2 - 1, -((y - R.top) / R.height) * 2 + 1); rc.setFromCamera(ndc, g.cam); return rc.ray.at(g.cam.position.distanceTo(last), new THREE.Vector3()); };
  let hp = null, hT = 0;
  // 描く所: 「ガイドに描く」ならガイドの上、そうでなければ人物の表面。どちらにも当たらなければ null
  const pick = (e) => {
    if (gdOn()) { const R = cv.getBoundingClientRect(); ndc.set(((e.clientX - R.left) / R.width) * 2 - 1, -((e.clientY - R.top) / R.height) * 2 + 1); rc.setFromCamera(ndc, g.cam); return gdHit(selObj(), rc.ray); }
    const r = hit(e); return r ? { p: surfPt(r), n: surfN(r) } : null;
  };
  const hdDown = (e) => {
    const o = selObj(); if (o?.kind !== "doll") return;
    const r = pick(e);
    if (hdPen()) {
      // ペン: なぞり始め。1 回のドラッグが 1 本の毛束(面のときは 1 本の線)になる
      if (!r) return;
      e.stopImmediatePropagation(); e.preventDefault(); if (g.oc) g.oc.enabled = false;
      if (st.hd && st.hd.o === o) { st.hd.pts = []; st.hd.nms = []; }
      hp = { pen: true, x: e.clientX, y: e.clientY }; gdShow(); hdAdd(o, r.p, r.n); return;
    }
    const H = st.hd && st.hd.o === o ? st.hd : null;
    if (!r && !H) return;
    if (!r) { hp = { miss: true, x: e.clientX, y: e.clientY }; return; }
    e.stopImmediatePropagation(); e.preventDefault(); if (g.oc) g.oc.enabled = false;
    hp = { x: e.clientX, y: e.clientY }; hdAdd(o, r.p, r.n);
  };
  cv.addEventListener("pointermove", (e) => {
    if (st.draw === "hair") {
      const H = st.hd; if (!H) return;
      if (hp && !hp.miss) { e.stopImmediatePropagation(); const last = H.pts[H.pts.length - 1]; if (!last) return; const r = pick(e), p = r ? r.p : airPt(e.clientX, e.clientY, last); if (p.distanceTo(last) > (hp.pen ? 0.004 : 0.012)) hdAdd(H.o, p, r ? r.n : null); return; }
      if (hp || hdPen()) return;
      const now = performance.now(); if (now - hT < 30) return; hT = now;
      const r = pick(e), last = H.pts[H.pts.length - 1]; if (!last) return; H.hover = r ? r.p : airPt(e.clientX, e.clientY, last); hdPreview(); return;
    }
  }, true);
  cv.addEventListener("dblclick", (e) => { if (st.draw === "hair" && st.hd && (!hdPen() || st.dkind === "sheet")) { e.stopImmediatePropagation(); hdFinish(); } }, true);
  window.addEventListener("pointerup", (e) => {
    if (hp) {
      const q = hp; hp = null; if (g.oc) g.oc.enabled = true;
      // ペン: なぞった線をなめらかにして、毛束にする(面のときは、次の線へ)
      if (q.pen) { const H = st.hd; if (!H) return; const sm = hdSmooth(H.pts, H.nms); if (!sm) { H.pts = []; H.nms = []; if (!H.lines.length) hdClear(); else hdPreview(); return; } [H.pts, H.nms] = sm; if (st.dkind === "sheet") hdNext(); else hdFinish(); return; }
      // 人物の外をクリックしただけ(動かしていない)なら、その向きの空中に点を置く
      if (q.miss && st.hd && Math.hypot(e.clientX - q.x, e.clientY - q.y) < 5) hdAdd(st.hd.o, airPt(q.x, q.y, st.hd.pts[st.hd.pts.length - 1]), null);
      return;
    }
  });
}
// ---- 毛束の置き方(置いている間のプレビュー・確定・やめる)
const hdPen = () => st.dmode !== "pt";
const gdOn = () => st.dgd !== false;
// ペンでなぞった線: 手ぶれをならし、長さに合わせた数の点に置き直す(根元と毛先の位置はそのまま)
function hdSmooth(P0, N0) {
  const [P, N] = hdDedupe(P0, N0, 0.002); if (P.length < 2) return null;
  let len = 0; for (let i = 1; i < P.length; i++) len += P[i].distanceTo(P[i - 1]); if (len < 0.02) return null;
  let A = P.map((p) => p.clone());
  for (let k = 0; k < 3; k++) A = A.map((p, i) => (i === 0 || i === A.length - 1 ? p : p.clone().multiplyScalar(0.5).addScaledVector(A[i - 1], 0.25).addScaledVector(A[i + 1], 0.25)));
  const m = clamp(Math.round(len / 0.02) + 1, 3, 24), cu = new THREE.CatmullRomCurve3(A), Q = [], M = [];
  for (let k = 0; k < m; k++) { const t = k / (m - 1); Q.push(cu.getPointAt(t)); const u = t * (N.length - 1), j = Math.min(N.length - 2, Math.floor(u)); M.push(N.length > 1 ? N[j].clone().lerp(N[j + 1], u - j).normalize() : N[0].clone()); }
  return [Q, M];
}
// ガイド: 頭を包む楕円の形(上半分)と、そこから下へのびる筒。頭の関節から見た位置で作る(肌・顔・目だけの頭の大きさを使う)
function gdDims(o) {
  const d = o?.node.userData.dm; if (!d) return null; const S = d.sk || d, k = clamp((st.dgs ?? 112) / 100, 0.9, 2);
  return { c: S.hc || d.hc, r: [S.ha * k, S.hb * k, S.hd * k], L: S.hb * 8 };
}
function gdHit(o, ray) {
  const hd = o?.node.userData.dj?.head, G = gdDims(o); if (!hd || !G) return null;
  hd.updateMatrixWorld(true); const inv = hd.matrixWorld.clone().invert();
  const p0 = ray.origin.clone().applyMatrix4(inv), dv = ray.at(1, new THREE.Vector3()).applyMatrix4(inv).sub(p0), [c0, c1, c2] = G.c, [rx, ry, rz] = G.r;
  const ox = (p0.x - c0) / rx, oy = (p0.y - c1) / ry, oz = (p0.z - c2) / rz, dx = dv.x / rx, dy = dv.y / ry, dz = dv.z / rz;
  let best = Infinity, kind = 0;
  const roots = (a, b, c) => { const D2 = b * b - 4 * a * c; if (a < 1e-12 || D2 < 0) return []; const q = Math.sqrt(D2); return [(-b - q) / (2 * a), (-b + q) / (2 * a)]; };
  for (const t of roots(dx * dx + dy * dy + dz * dz, 2 * (ox * dx + oy * dy + oz * dz), ox * ox + oy * oy + oz * oz - 1)) if (t > 0 && t < best && oy + t * dy >= 0) { best = t; kind = 1; }
  for (const t of roots(dx * dx + dz * dz, 2 * (ox * dx + oz * dz), ox * ox + oz * oz - 1)) { const y = oy + t * dy; if (t > 0 && t < best && y < 0 && y > -G.L / ry) { best = t; kind = 2; } }
  if (!kind) return null;
  const ux = ox + best * dx, uy = oy + best * dy, uz = oz + best * dz;
  const p = new THREE.Vector3(ux * rx + c0, uy * ry + c1, uz * rz + c2).applyMatrix4(hd.matrixWorld);
  const n = new THREE.Vector3(ux / rx, kind === 1 ? uy / ry : 0, uz / rz).transformDirection(hd.matrixWorld).normalize();
  return { p, n };
}
// ガイドを画面に出す(描いているあいだだけ。線の色はテーマの「IK」の色)
// 流れの点を画面に出す: 選んでいるグループの点の列(または選んだ 1 本の毛束の点の列)を、点と線で頭の関節に付けて描く。色はテーマの色
function phFlowShow() {
  if (g.phfMesh) { g.extra.remove(g.phfMesh); g.phfMesh.traverse((x) => { x.geometry?.dispose(); }); g.phfMesh = null; }
  const o = selObj(), hd = o?.kind === "doll" ? o.node.userData.dj?.head : null, grp = hd ? (o.spec.phair || []).find((x) => x.id === st.phSel) : null, PC = grp && PH_FLOW.get(grp.id);
  if (st.draw !== "phflow" || !PC) { need(); return; }
  const one = st.phStrand?.g === grp.id ? PC.str[st.phStrand.k] : null, chs = one ? [one] : PC.cols, gr = new THREE.Group(), col = one ? g.col.sel : g.col.joint;
  const dotG = (g.phfDot ||= new THREE.SphereGeometry(1, 14, 10)), dotM = new THREE.MeshBasicMaterial({ color: col, depthTest: false, transparent: true, opacity: 0.9 }), lnM = new THREE.LineBasicMaterial({ color: col, depthTest: false, transparent: true, opacity: 0.8 });
  const k0 = (st.dgs ?? 112) / 100, G = gdDims(o), r = (G ? G.r[1] / k0 : 0.1) * 0.06;
  chs.forEach((ch, j) => {
    const pts = ch.E.map((p) => new THREE.Vector3(p[0], p[1], p[2])), ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lnM); ln.renderOrder = 998; gr.add(ln);
    pts.forEach((p, i) => { if (!i) return; const m = new THREE.Mesh(dotG, dotM); m.position.copy(p); m.scale.setScalar(r * (st.phHot && st.phHot.j === j && st.phHot.i === i ? 1.5 : 1)); m.renderOrder = 999; gr.add(m); });
  });
  hd.updateMatrixWorld(true); gr.matrixAutoUpdate = false; gr.matrix.copy(hd.matrixWorld); gr.userData.helper = "hairflow";
  g.phfMesh = gr; g.extra.add(gr); need();
}
// 人物を決まった向きから見る(0 = 正面、90 = 左、-90 = 右、180 = 後ろ)。見る所は頭の少し下(後ろ髪まで入るように)
function phView(o, ang) {
  const hd = o.node.userData.dj?.head; if (!hd) return;
  hd.updateMatrixWorld(true);
  const p = hd.getWorldPosition(new THREE.Vector3()), fw = new THREE.Vector3(0, 0, 1).applyQuaternion(o.node.getWorldQuaternion(new THREE.Quaternion())), a = camAngles();
  g.oc.target.copy(p).add(new THREE.Vector3(0, -0.12, 0));
  // 髪と肩が入る近さにする(頭の大きさから決める)
  const G = gdDims(o), k0 = (st.dgs ?? 112) / 100, hb = G ? G.r[1] / k0 : 0.11;
  setCam(Math.atan2(fw.x, fw.z) * R2D + ang, 8, clamp(hb * 9, 0.5, 2.5)); applyLight(); void a;
}
function gdShow() {
  if (g.gdMesh) { g.extra.remove(g.gdMesh); g.gdMesh.geometry.dispose(); g.gdMesh.material.dispose(); g.gdMesh = null; }
  const o = selObj(), hd = o?.kind === "doll" ? o.node.userData.dj?.head : null, G = hd ? gdDims(o) : null;
  if ((st.draw !== "hair" && st.draw !== "phroot") || !gdOn() || !G) { need(); return; }
  const [c0, c1, c2] = G.c, [rx, ry, rz] = G.r, P = [], A = 24, ring = (y, s) => { for (let i = 0; i < A; i++) { const a0 = (i / A) * Math.PI * 2, a1 = ((i + 1) / A) * Math.PI * 2; P.push(c0 + Math.sin(a0) * rx * s, y, c2 + Math.cos(a0) * rz * s, c0 + Math.sin(a1) * rx * s, y, c2 + Math.cos(a1) * rz * s); } };
  for (let k = 0; k < 6; k++) { const v = k / 6; ring(c1 + Math.sin(v * Math.PI / 2) * ry, Math.cos(v * Math.PI / 2)); }
  for (let k = 1; k <= 6; k++) ring(c1 - (G.L * k) / 6, 1);
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, sx = Math.sin(a) * rx, sz = Math.cos(a) * rz; for (let k = 0; k < 6; k++) { const v0 = k / 6, v1 = (k + 1) / 6; P.push(c0 + sx * Math.cos(v0 * Math.PI / 2), c1 + Math.sin(v0 * Math.PI / 2) * ry, c2 + sz * Math.cos(v0 * Math.PI / 2), c0 + sx * Math.cos(v1 * Math.PI / 2), c1 + Math.sin(v1 * Math.PI / 2) * ry, c2 + sz * Math.cos(v1 * Math.PI / 2)); } P.push(c0 + sx, c1, c2 + sz, c0 + sx, c1 - G.L, c2 + sz); }
  const ge = new THREE.BufferGeometry(); ge.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  const m = new THREE.LineSegments(ge, new THREE.LineBasicMaterial({ color: g.col.ik, transparent: true, opacity: 0.35 }));
  hd.updateMatrixWorld(true); m.matrixAutoUpdate = false; m.matrix.copy(hd.matrixWorld); m.userData.helper = "hairguide"; m.renderOrder = 995;
  g.gdMesh = m; g.extra.add(m); need();
}
function hdVals() {
  const sh = st.dkind === "sheet", col = ui.querySelector('[data-x="dcol"]')?.value || st.drawC || selObj()?.spec?.hairC || "#3b2a24", P = (sh ? st.dps : st.dp) || {};
  const nv = (k, d) => { const e = ui.querySelector(`[data-x="d${k}"]`); return e ? +e.value || 0 : (P[k] ?? d); };
  return { col, sheet: sh, cl: sh && !!(ui.querySelector('[data-x="dcl"]')?.checked ?? st.drawCl), w: 0.002 * clamp(+(ui.querySelector('[data-x="dsz"]')?.value || st.drawW || 8), 1, 64), wp: sh ? [nv("wr", 100) / 100, nv("wm", 100) / 100, nv("wt", 80) / 100] : [nv("wr", 100) / 100, nv("wm", 58) / 100, nv("wt", 15) / 100], th: clamp(nv("th", 100) / 100, 0.05, 1), wd: clamp(nv("wd", 100) / 100, 1, 8), ...(sh ? {} : Object.fromEntries(HD_SHAPE.map(([k, , a, b]) => [k, clamp(nv(k, 0), a, b)]))), mir: !!(ui.querySelector('[data-x="dmir"]')?.checked ?? st.drawMir), pt: ui.querySelector('[data-x="dpt"]')?.value ?? st.dpt ?? "" };
}
function hdAdd(o, p, n) {
  if (!st.hd || st.hd.o !== o) { hdClear(); st.hd = { o, pts: [], nms: [], hover: null, lines: [] }; }
  const H = st.hd; H.pts.push(p); H.nms.push(n || H.nms[H.nms.length - 1] || p.clone().sub(o.node.userData.dj?.head?.getWorldPosition(new THREE.Vector3()) || new THREE.Vector3()).normalize()); H.hover = null; hdPreview();
}
function hdClear() {
  const H = st.hd; if (!H) return;
  for (const k of ["mesh", "dots", "guide"]) if (H[k]) { g.extra.remove(H[k]); H[k].geometry.dispose(); H[k].material.dispose(); H[k] = null; }
  st.hd = null; need();
  hdButtons();
}
// 描いている線の数(面を作るときは、確定した線と今の線を合わせる)
const hdLineN = () => { const H = st.hd; return H ? H.lines.length + (H.pts.length >= 2 ? 1 : 0) : 0; };
function hdButtons() {
  const H = st.hd, n = H?.pts.length || 0, sh = st.dkind === "sheet", m = H?.lines.length || 0;
  for (const [c, off] of [["hdok", sh ? hdLineN() < 2 : n < 2], ["hdnext", n < 2], ["hdundo", n < 1 && !m], ["hdcancel", n < 1 && !m]]) { const b = ui?.querySelector(`[data-c="${c}"]`); if (b) b.disabled = off; }
}
// 今の点と太さ・先の細さ・色から、確定したときと同じ形の筒を出す(人物の毛束と同じ作り方)
function hdDedupe(P, N, gap = 0.003) {
  const Q = [P[0]], M = [N[0]]; for (let i = 1; i < P.length; i++) if (P[i].distanceTo(Q[Q.length - 1]) > gap) { Q.push(P[i]); M.push(N[i] || N[N.length - 1]); }
  return [Q, M];
}
function hdTube(P, N, V) {
  const [Q, M] = hdDedupe(P, N);
  if (Q.length < 2) return null;
  return D.strandShape(THREE, { pts: Q, nm: M, w: V.w, wp: V.wp, th: V.th, wd: V.wd, cu: V.cu, wv: V.wv, tw: V.tw }).g;
}
function hdPreview() {
  const H = st.hd; if (!H) return;
  const V = hdVals(), P = H.pts.slice(), N = H.nms.slice(); if (H.hover && P.length) { P.push(H.hover); N.push(N[N.length - 1]); }
  for (const k of ["mesh", "dots", "guide"]) if (H[k]) { g.extra.remove(H[k]); H[k].geometry.dispose(); H[k].material.dispose(); H[k] = null; }
  let ge = null;
  if (V.sheet) {
    // 面: 確定した線と今の線をつないだ面を出す(線が 1 本のあいだは、その線だけ)
    const ls = H.lines.map((l) => hdDedupe(l.pts, l.nms)[0]); if (P.length >= 2) ls.push(hdDedupe(P, N)[0]);
    const ok = ls.filter((l) => l.length >= 2);
    if (ok.length >= 2) ge = D.strandShape(THREE, { lines: ok, cl: V.cl, wp: V.wp }).g;
    else if (P.length >= 2) ge = hdTube(P, N, { ...V, wp: [1, 1, 1] });
    const gp = []; for (const l of ok) for (let i = 1; i < l.length; i++) gp.push(l[i - 1], l[i]);
    if (gp.length) { H.guide = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(gp), new THREE.LineBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: 0.8 })); H.guide.userData.helper = "hairdraft"; H.guide.renderOrder = 997; g.extra.add(H.guide); }
  } else ge = P.length >= 2 ? hdTube(P, N, V) : null;
  if (ge) { H.mesh = new THREE.Mesh(ge, new THREE.MeshStandardMaterial({ color: V.col, roughness: 0.5, transparent: true, opacity: 0.88, side: THREE.DoubleSide })); H.mesh.userData.helper = "hairdraft"; H.mesh.renderOrder = 996; g.extra.add(H.mesh); }
  const dp = [...H.lines.flatMap((l) => l.pts), ...H.pts];
  H.dots = new THREE.Points(new THREE.BufferGeometry().setFromPoints(dp), new THREE.PointsMaterial({ color: 0xffffff, size: 8, sizeAttenuation: false, depthTest: false, transparent: true }));
  H.dots.userData.helper = "hairdraft"; H.dots.renderOrder = 998; g.extra.add(H.dots);
  need(); hdButtons();
}
// 今の線を確定して、次の線を引き始める(面を作るとき)
function hdNext() {
  const H = st.hd; if (!H || H.pts.length < 2) return;
  const [Q, M] = hdDedupe(H.pts, H.nms, 0.006); if (Q.length < 2) return;
  H.lines.push({ pts: Q, nms: M }); H.pts = []; H.nms = []; H.hover = null; hdPreview();
}
function hdUndo() {
  const H = st.hd; if (!H) return;
  if (!H.pts.length && H.lines.length) { const l = H.lines.pop(); H.pts = l.pts; H.nms = l.nms; H.hover = null; hdPreview(); return; }
  H.pts.pop(); H.nms.pop(); H.hover = null; if (!H.pts.length && !H.lines.length) hdClear(); else hdPreview();
}
function hdFinish() {
  const H = st.hd; if (!H) return;
  const o = H.o, head = o.node.userData.dj?.head, V = hdVals();
  if (V.sheet) {
    const ls = H.lines.map((l) => l.pts); if (H.pts.length >= 2) ls.push(H.pts);
    const all = ls.map((l) => hdDedupe(l, l, 0.006)[0]).filter((l) => l.length >= 2);
    if (!head || !st.objs.includes(o)) { hdClear(); return; }
    if (all.length < 2) { notify(T("髪の面は、2 本以上の線が必要です。「次の線へ」で、次の線を引いてください"), "info"); return; }
    head.updateMatrixWorld(true); pushUndo();
    const lines = all.map((l) => l.map((p) => head.worldToLocal(p.clone()).toArray().map((v) => +v.toFixed(4))));
    const mk = (L) => ({ id: "strand", lines: L, pts: D.sheetCenter(THREE, L), c: V.col, w: V.w, wp: V.wp, ...(V.cl && L.length >= 3 ? { cl: true } : {}), ...(V.pt ? { pt: V.pt } : {}) });
    o.spec.acc = [...(o.spec.acc || []), mk(lines)];
    if (V.mir) o.spec.acc.push(mk(lines.map((l) => l.map(([x, y, z]) => [-x, y, z]))));
    hdClear(); refill(o); renderPerson(); renderSide(); touch();
    return;
  }
  const P = [H.pts[0]], Nw = [H.nms[0]]; for (let i = 1; i < H.pts.length; i++) if (H.pts[i].distanceTo(P[P.length - 1]) > 0.006) { P.push(H.pts[i]); Nw.push(H.nms[i]); }
  if (P.length < 2 || !head || !st.objs.includes(o)) { hdClear(); return; }
  head.updateMatrixWorld(true); pushUndo();
  const inv = new THREE.Matrix4().copy(head.matrixWorld).invert();
  const loc = P.map((p) => head.worldToLocal(p.clone()).toArray().map((v) => +v.toFixed(4))), nl = Nw.map((n) => n.clone().transformDirection(inv).toArray().map((v) => +v.toFixed(3)));
  const shp = Object.fromEntries(HD_SHAPE.map(([k]) => [k, V[k]]).filter(([, v]) => v));
  const mk = (pts, nm, m) => ({ id: "strand", pts, nm, c: V.col, w: V.w, wp: V.wp, th: V.th, wd: V.wd, ...shp, ...(m && shp.tw ? { tw: -shp.tw } : {}), ...(V.pt ? { pt: V.pt } : {}) });
  o.spec.acc = [...(o.spec.acc || []), mk(loc, nl)];
  if (V.mir) o.spec.acc.push(mk(loc.map(([x, y, z]) => [-x, y, z]), nl.map(([x, y, z]) => [-x, y, z]), true));
  hdClear(); refill(o); renderPerson(); renderSide(); touch();
}
// ---- 描いた毛束・髪の面の点を直す: 画面の点をドラッグして動かす / 点のダブルクリックで消す / 線の上のダブルクリックで点を足す
const skLinesOf = (a) => (D.sheetOn(a) ? a.lines : [a.pts]);
const skFix = (a) => { if (D.sheetOn(a)) a.pts = D.sheetCenter(THREE, a.lines); };
function skHClear() {
  const H = st.skH; if (!H) return;
  H.grp.parent?.remove(H.grp); for (const k of ["pts", "seg"]) { H[k].geometry.dispose(); H[k].material.dispose(); }
  st.skH = null; need();
}
function skColors() {
  const H = st.skH; if (!H) return;
  const c = H.pts.geometry.attributes.color, sp = st.skPt;
  H.idx.forEach(([li, pi], i) => { const on = sp && sp[0] === li && sp[1] === pi; c.setXYZ(i, 1, on ? 0.62 : 1, on ? 0.26 : 1); }); c.needsUpdate = true; need();
}
function skShow() {
  skHClear();
  const o = selObj(), a = o?.kind === "doll" ? skSel(o) : null, hd = o?.node.userData.dj?.head, d = o?.node.userData.dm;
  if (!st.skEdit) return;
  if (!a || !hd || !d) { st.skEdit = false; requestAnimationFrame(() => { renderPerson(); attachGizmo(); }); return; }
  const Ls = skLinesOf(a), pos = [], seg = [], idx = [];
  Ls.forEach((l, li) => l.forEach((q, pi) => { pos.push(q[0], q[1], q[2]); idx.push([li, pi]); if (pi) seg.push(...l[pi - 1], q[0], q[1], q[2]); }));
  const off = a.o || [0, 0, 0], grp = new THREE.Group();
  grp.position.set(off[0] * d.u, off[1] * d.u, off[2] * d.u); grp.quaternion.copy(skRot(a.r)); grp.scale.setScalar(+a.s || 1); grp.userData.helper = "skedit";
  const pg = new THREE.BufferGeometry(); pg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); pg.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(pos.length).fill(1), 3));
  const pts = new THREE.Points(pg, new THREE.PointsMaterial({ size: 10, sizeAttenuation: false, vertexColors: true, depthTest: false, transparent: true }));
  const sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.Float32BufferAttribute(seg, 3));
  const sl = new THREE.LineSegments(sg, new THREE.LineBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: 0.55 }));
  for (const x of [pts, sl]) { x.userData.helper = "skedit"; x.frustumCulled = false; }
  pts.renderOrder = 998; sl.renderOrder = 997; grp.add(sl, pts); hd.add(grp);
  st.skH = { o, a, grp, pts, seg: sl, idx }; skColors();
}
// 選んでいる毛束が変わったとき・人物を選び直したときに、点の表示を合わせる
function skSync(o) {
  if (!st.skEdit) return;
  const a = o?.kind === "doll" ? skSel(o) : null;
  if (!a) { st.skEdit = false; skHClear(); requestAnimationFrame(renderPerson); return; }
  if (st.skAcc !== st.accSel) { st.skAcc = st.accSel; st.skPt = null; }
  skShow();
}
function skOff() { if (!st.skEdit) return; st.skEdit = false; st.skPt = null; skHClear(); attachGizmo(); }
function skToggle() {
  const o = selObj(), a = o?.kind === "doll" ? skSel(o) : null;
  if (!a) { notify(T("一覧から、直したい毛束を選んでください"), "info"); return; }
  if (st.skEdit) { skOff(); renderPerson(); return; }
  hdClear(); st.draw = null; g.renderer.domElement.style.cursor = "";
  st.skEdit = true; st.skPt = null; st.skAcc = st.accSel; attachGizmo(); skShow(); renderSide();
}
function skDone(o, a) { skFix(a); refill(o); touch(); }
function skDelPt() {
  const o = selObj(), a = o?.kind === "doll" ? skSel(o) : null, sp = st.skPt; if (!a || !sp || !st.skEdit) { notify(T("消したい点を、画面でクリックして選んでください"), "info"); return; }
  const l = skLinesOf(a)[sp[0]]; if (!l || l.length <= 2) { notify(T("線には、点が 2 つ以上必要です"), "info"); return; }
  pushUndo(); l.splice(sp[1], 1); if (!D.sheetOn(a) && a.nm?.length === l.length + 1) a.nm.splice(sp[1], 1);
  st.skPt = [sp[0], Math.max(0, sp[1] - 1)]; skDone(o, a);
}
// 選んでいる点のある線と、その隣の線のあいだに新しい線を足す
function skAddLine() {
  const o = selObj(), a = o?.kind === "doll" ? skSel(o) : null, sp = st.skPt; if (!a || !D.sheetOn(a) || !sp || !st.skEdit) { notify(T("線を足したい所の点を、画面でクリックして選んでください"), "info"); return; }
  const L = a.lines, m = L.length, li = sp[0], nb = li + 1 < m ? li + 1 : a.cl ? 0 : li - 1, A = L[li], B = L[nb];
  const nl = A.map((q, i) => { const r = B[Math.min(B.length - 1, Math.round((i * (B.length - 1)) / Math.max(1, A.length - 1)))]; return q.map((v, k) => +((v + r[k]) / 2).toFixed(4)); });
  pushUndo(); const at = nb > li ? nb : nb === 0 ? m : li; L.splice(at, 0, nl); st.skPt = [at, Math.min(sp[1], nl.length - 1)]; skDone(o, a);
}
function skDelLine() {
  const o = selObj(), a = o?.kind === "doll" ? skSel(o) : null, sp = st.skPt; if (!a || !D.sheetOn(a) || !sp || !st.skEdit) { notify(T("消したい線の点を、画面でクリックして選んでください"), "info"); return; }
  if (a.lines.length <= 2) { notify(T("面には、線が 2 本以上必要です"), "info"); return; }
  pushUndo(); a.lines.splice(sp[0], 1); if (a.lines.length < 3) delete a.cl; st.skPt = [Math.min(sp[0], a.lines.length - 1), 0]; skDone(o, a);
}
function setupSkEdit() {
  const cv = g.renderer.domElement, rc = new THREE.Raycaster(), ndc = new THREE.Vector2(), pl = new THREE.Plane(), hit = new THREE.Vector3(), tmp = new THREE.Vector3();
  let drag = null;
  const xy = (e) => { const R = cv.getBoundingClientRect(); return [e.clientX - R.left, e.clientY - R.top, R]; };
  const scr = (w, R) => { tmp.copy(w).project(g.cam); return [((tmp.x + 1) / 2) * R.width, ((1 - tmp.y) / 2) * R.height, tmp.z]; };
  const world = () => { const H = st.skH; if (!H) return []; H.grp.updateMatrixWorld(true); const Ls = skLinesOf(H.a); return H.idx.map(([li, pi]) => new THREE.Vector3(...Ls[li][pi]).applyMatrix4(H.grp.matrixWorld)); };
  const pick = (e) => { const [x, y, R] = xy(e); let bi = -1, bd = 12; world().forEach((w, i) => { const q = scr(w, R); if (q[2] > 1) return; const dd = Math.hypot(q[0] - x, q[1] - y); if (dd < bd) { bd = dd; bi = i; } }); return bi; };
  const on = (e) => st.skEdit && st.skH && !st.draw && e.button === 0;
  cv.addEventListener("pointerdown", (e) => {
    if (!on(e)) return; const i = pick(e); if (i < 0) return;
    e.stopImmediatePropagation(); e.preventDefault(); if (g.oc) g.oc.enabled = false;
    const w = world()[i]; g.cam.getWorldDirection(tmp); pl.setFromNormalAndCoplanarPoint(tmp, w);
    st.skPt = st.skH.idx[i].slice(); skColors(); drag = { moved: false, id: e.pointerId };
    try { cv.setPointerCapture(e.pointerId); } catch {}
  }, true);
  cv.addEventListener("pointermove", (e) => {
    if (!drag) return; e.stopImmediatePropagation();
    const H = st.skH, sp = st.skPt; if (!H || !sp) return;
    const [x, y, R] = xy(e); ndc.set((x / R.width) * 2 - 1, -(y / R.height) * 2 + 1); rc.setFromCamera(ndc, g.cam);
    if (!rc.ray.intersectPlane(pl, hit)) return;
    if (!drag.moved) { pushUndo(); drag.moved = true; }
    H.grp.updateMatrixWorld(true);
    const lo = H.grp.worldToLocal(hit.clone()), l = skLinesOf(H.a)[sp[0]];
    l[sp[1]] = [+lo.x.toFixed(4), +lo.y.toFixed(4), +lo.z.toFixed(4)];
    skFix(H.a); refillSoon(H.o, false);
  }, true);
  const end = (e) => { if (!drag) return; try { cv.releasePointerCapture(drag.id); } catch {} const m = drag.moved; drag = null; if (g.oc) g.oc.enabled = true; if (m) touch(); };
  window.addEventListener("pointerup", end);
  cv.addEventListener("dblclick", (e) => {
    if (!st.skEdit || !st.skH || st.draw) return;
    const o = selObj(), a = st.skH.a; if (!o || !a) return;
    const i = pick(e);
    if (i >= 0) { e.stopImmediatePropagation(); st.skPt = st.skH.idx[i].slice(); skDelPt(); return; }
    // 線の上: いちばん近い線分に点を足す
    const [x, y, R] = xy(e), W = world(), Ls = skLinesOf(a); let best = null, bd = 9, k0 = 0;
    Ls.forEach((l, li) => { for (let pi = 1; pi < l.length; pi++) {
      const A = scr(W[k0 + pi - 1], R), B = scr(W[k0 + pi], R), dx = B[0] - A[0], dy = B[1] - A[1], L2 = dx * dx + dy * dy || 1, u = clamp(((x - A[0]) * dx + (y - A[1]) * dy) / L2, 0.1, 0.9), dd = Math.hypot(A[0] + dx * u - x, A[1] + dy * u - y);
      if (dd < bd) { bd = dd; best = { li, pi, u }; } }
      k0 += l.length; });
    if (!best) return;
    e.stopImmediatePropagation(); e.preventDefault();
    const l = Ls[best.li], P = l[best.pi - 1], Q = l[best.pi]; pushUndo();
    l.splice(best.pi, 0, P.map((v, k) => +(v + (Q[k] - v) * best.u).toFixed(4)));
    if (!D.sheetOn(a) && a.nm?.length === l.length - 1) { const N0 = a.nm[best.pi - 1], N1 = a.nm[best.pi]; a.nm.splice(best.pi, 0, N0.map((v, k) => +(v + (N1[k] - v) * best.u).toFixed(3))); }
    st.skPt = [best.li, best.pi]; skDone(o, a);
  }, true);
}
// 選んでいる人物を VRM ファイルにして保存する
async function exportVrmSel() {
  const o = selObj();
  if (o?.kind !== "doll" || !o.node.userData.vm) { notify(T("VRM のモデルの人物を選んでください"), "info"); return; }
  busy(T("VRM を書き出しています"));
  try { dlBlob(await D.vrmExport(THREE, g.L, o.node, o.name || "model", true), `${String(o.name || "model").replace(/[\\/:*?"<>|]/g, "_")}.vrm`); notify(T("VRM を書き出しました"), "info"); }
  catch (e) { console.warn("[CCA 3D] vrm", e); notify(`${T("VRM を書き出せませんでした")}: ${e.message}`, "error"); }
  finally { busy(""); }
}
function dlBlob(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
// 複製した物の形を、アニメ調の陰影のために入れ替えた形ではなく、元の形に戻す
function realGeo(from, to) { const a = [], b = []; from.traverse((n) => a.push(n)); to.traverse((n) => b.push(n)); if (a.length === b.length) a.forEach((n, i) => { if (n.isMesh && b[i].isMesh) b[i].geometry = baseGeo(n); }); }
// 書き出す材質: 覚え書き(userData)に絵が入っていると、書き出しが重くなるので外す。now = false なら、色・模様・塗りを変える前の材質にする(設定は別に保存していて、開くときに当て直す)
function baseMats(root, now = false) {
  const done = new Map(), one = (m) => { if (!m?.isMeshStandardMaterial) return m; let c = done.get(m); if (c) return c; c = matCopy(m); const u = m.userData; c.userData = {}; if (!now) { if ("map0" in u) c.map = u.map0; else if (m.map?.userData?.own === m.uuid) c.map = m.map.userData.orig; if (c.map?.userData?.blank) c.map = null; if ("nmap0" in u) c.normalMap = u.nmap0; if (u.c0 && c.color) c.color.set(u.c0); if (u.r0 != null) c.roughness = u.r0; if (u.m0 != null) c.metalness = u.m0; if (u.a0 != null) { c.opacity = u.a0; c.transparent = !!u.t0; } } done.set(m, c); return c; };
  root.traverse((n) => { if (n.isMesh) { n.material = Array.isArray(n.material) ? n.material.map(one) : one(n.material); delete n.userData.nprRS; } });
}
// 材質の複製。three.js の clone は userData を文字にして写すので、中の絵まで文字にしてしまう(重い)。userData はそのまま渡す
function matCopy(m) { const u = m.userData; m.userData = {}; try { const c = m.clone(); c.userData = { ...u }; if (m.map?.userData?.own === m.uuid) c.map = m.map.userData.orig; return c; } finally { m.userData = u; } }
// 投影した絵(rs: 材質ごと)を、塗りのレイヤーとして入れる
function putLayers(o, mats, rs, { each, swap, names }) {
  o.spec ||= {}; const P = { ...(o.spec.paint || {}) }, I = { ...(o.spec.paintImg || {}) }; const lay = (n, d, w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").putImageData(new ImageData(d, w, h), 0, 0); const k = D.paintKey(); D.paintImgPut(k, c); I[k] = "@"; return { ...D.paintNewLayer(n), d: [["I", k, 0.5, 0.5, 1, 1]] }; };
  mats.forEach((m, i) => { const r = rs[i]; if (!r) return; let L = D.paintClone(D.paintLayers(P[m.name])); if (swap) L = L.filter((l) => !l.pj); const t = T("4 面図の投影"); L.push(each && r.each?.length > 1 ? { k: "F", n: t, v: 1, o: 1, m: "pass", open: true, pj: 1, L: [{ ...lay(T("写っていない所"), r.d, r.w, r.h) }, ...r.each.map((e) => lay(T(names[e.k]), e.d, r.w, r.h))] } : { ...lay(t, r.d, r.w, r.h), pj: 1 }); P[m.name] = { L }; });
  o.spec.paint = P; o.spec.paintImg = I; o.painted = true; if (o.kind === "doll") refill(o); else applyMats(o); touch(); renderSide();
}
// 物の中身(node)を入れ替えて、ただの形(メッシュ)にする。元の中身は「元に戻す」で戻る
function swapNode(o, node) {
  const old = o.node; node.position.copy(old.position); node.quaternion.copy(old.quaternion); node.scale.copy(old.scale);
  const par = old.parent; for (const k of st.objs.filter((x) => x.parent?.id === o.id)) detach(k); par.add(node); par.remove(old); o.node = node; node.userData.oid = o.id; attachDraw(node, true);
  o.kind = "mesh"; o.edited = true; o.spec = o.spec?.paint ? { paint: o.spec.paint, paintImg: o.spec.paintImg, ...(o.spec.paintSel ? { paintSel: o.spec.paintSel } : {}) } : undefined; o.path = undefined; o.anim = null; delete o.pg; st.joint = null; node.visible = !o.hidden;
  applyMats(o); attachGizmo(); renderSide(); renderLayers(); fitShadow(); touch(); need();
}
function exportRoot() {
  const grp = new THREE.Group();
  for (const o of st.objs) {
    if (o.hidden || o.parent) continue;
    const c = o.node.clone(true), a = [], b = []; realGeo(o.node, c); if (o.kind !== "doll") baseMats(c, true);
    o.node.traverse((n) => a.push(n)); c.traverse((n) => b.push(n));
    a.forEach((n, i) => { if (n.isSkinnedMesh && b[i]) { const m = new THREE.Mesh(D.bakeSkinned(THREE, n), n.material); m.name = n.name; m.visible = b[i].visible; b[i].parent.add(m); b[i].parent.remove(b[i]); } });
    c.traverse((n) => { if (n.userData.helper) n.visible = false; if (n.isMesh) D.exportMats(THREE, n); });
    grp.add(c);
  }
  grp.updateMatrixWorld(true);
  return grp;
}
async function model3dBlob() {
  const root = exportRoot(), fmt = st.out.fmt;
  const strip = []; root.traverse((n) => { if (!n.visible) strip.push(n); }); for (const n of strip) n.parent?.remove(n);
  if (fmt === "obj") return new Blob([new g.L.OBJExporter().parse(root)], { type: "text/plain" });
  if (fmt === "stl") return new Blob([new g.L.STLExporter().parse(root, { binary: true })], { type: "model/stl" });
  return new Blob([await new g.L.GLTFExporter().parseAsync(root, { binary: true, onlyVisible: true })], { type: "model/gltf-binary" });
}
// 3D のファイルを output に保存する。大きいときは 32MB ずつに分けて送る
async function saveModel(blob, ext, name) {
  const pre = ctx.outPrefix?.(), P = 32 << 20, n = Math.max(1, Math.ceil(blob.size / P)), uid = [...crypto.getRandomValues(new Uint8Array(12))].map((x) => x.toString(16).padStart(2, "0")).join("");
  let j = {};
  for (let i = 0; i < n; i++) {
    const fd = new FormData(); fd.append("file", n > 1 ? blob.slice(i * P, (i + 1) * P) : blob, `model.${ext}`); fd.append("ext", ext); fd.append("name", name); if (pre != null) fd.append("prefix", pre);
    if (n > 1) { fd.append("uid", uid); fd.append("part", String(i)); fd.append("last", i === n - 1 ? "1" : "0"); }
    const r = await api.fetchApi("/cca_generator/model3d/save", { method: "POST", body: fd }); j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) throw new Error(j.error || r.statusText || `${r.status}`);
  }
  return j;
}
async function save3d(btn, download) {
  if (!st.objs.some((o) => !o.hidden)) throw new Error(T("まだ何も置いていません"));
  const blob = await model3dBlob(), ext = st.out.fmt;
  if (download) { dlBlob(blob, `${String(st.out.name || "").trim() || "model"}.${ext}`); return; }
  const j = await saveModel(blob, ext, String(st.out.name || "").trim() || "model");
  ctx.notify(`${T("保存しました")}: ${j.path}`, "info", btn, { sticky: true, file: { filename: j.filename, subfolder: j.subfolder || "", type: "output" } });
  ctx.on3dSaved?.(j);
  st.fileList = [];
}
async function exportVideo(btn, download) {
  if (!Object.values(st.tl.keys).some((l) => l.length)) throw new Error(T("キーがありません。タイムラインで「◆ キーを打つ」を使ってください"));
  if (typeof MediaRecorder === "undefined") throw new Error(T("このブラウザでは動画を作れません"));
  let [W, H] = outSize(1920); W -= W % 2; H -= H % 2;
  const rr = shotRenderer();
  const out = document.createElement("canvas"); out.width = W; out.height = H;
  const oc = out.getContext("2d"), stream = out.captureStream(0), track = stream.getVideoTracks()[0];
  const mime = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find((m) => MediaRecorder.isTypeSupported(m));
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 10e6 }), chunks = [];
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  const done = new Promise((res) => { rec.onstop = res; });
  const keep = st.tl.f, was = st.tl.play;
  st.tl.play = false;
  g.vrmHold = true; // 書き出している間は、模様の動きを実時間では進めず、1 コマごとに 1 コマ分だけ進める
  rec.start();
  try {
    for (let f = 0; f <= st.tl.len; f++) {
      applyFrame(f);
      if (f > 0) for (const x of st.objs) if (x.kind === "doll" && !x.hidden) D.vrmTick(x.node, 1 / st.tl.fps);
      const src = st.out.kind === "pose" ? renderPose(W, H) : renderImage(W, H, rr);
      oc.clearRect(0, 0, W, H);
      if (st.out.kind !== "pose" && bgColor()) { oc.fillStyle = bgColor(); oc.fillRect(0, 0, W, H); }
      oc.drawImage(src, 0, 0);
      track.requestFrame?.();
      busy(T("動画を作っています… {0} / {1}", f, st.tl.len));
      await sleep(1000 / st.tl.fps);
    }
  } finally { g.vrmHold = false; rec.stop(); await done; seek(keep); st.tl.play = was; }
  const blob = new Blob(chunks, { type: "video/webm" });
  if (download) { dlBlob(blob, `${String(st.out.name || "").trim() || "3d"}.webm`); return; }
  const fd = new FormData();
  fd.append("file", blob, "3d.webm"); fd.append("ext", "webm"); fd.append("name", String(st.out.name || "").trim() || "3d_motion");
  const pre = ctx.outPrefix?.();
  if (pre != null) fd.append("prefix", pre);
  const r = await api.fetchApi("/cca_generator/model3d/save", { method: "POST", body: fd });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(j.error || `${r.status}`);
  ctx.notify(`${T("保存しました")}: ${j.path}`, "info", btn, { sticky: true, file: { filename: j.filename, subfolder: j.subfolder || "", type: "output" } });
}

// ---------------------------------------------------------------- ファイルの読み込み
async function refreshFiles() {
  let ok = false;
  try {
    const r = await api.fetchApi("/cca_generator/model3d/list", { cache: "no-store" });
    const j = await r.json();
    st.fileList = j.items || []; ok = !!j.ok;
  } catch { st.fileList = []; }
  const extra = (ctx.models3d?.() || []).filter((v) => !st.fileList.some((x) => x.value === v)).map((v) => ({ value: v }));
  // 生成の履歴に残っていても、ファイルが消えている物は出さない
  const alive = ok ? await Promise.all(extra.map((f) => verOf(f.value))) : extra;
  st.fileList = [...extra.filter((_, i) => alive[i]), ...st.fileList];
  fillFiles();
  renderVrmList();
}
// 置ける人物(同梱のモデルと、output・input にある VRM)
// ---------------------------------------------------------------- 3D の追加のモデル(GitHub のリリースから入れる。押して確認したときだけダウンロードする)
//  ccaother: CCA で作ったシーン用の物(3d_ccapack/other)。「シーンのひな形」の「追加データをダウンロード」から(ほかの素材も一緒に)
const apk = { info: null, polling: false };
const ADDPACK_MODELS = new Set(D.MODELS.filter((m) => m[3].startsWith("3d_addpack/")).map((m) => m[0]));
const APK_NAME = { addpack: "追加データ(ほかの人物と 3D の素材)", ccaother: "追加データ(CCA のシーン用のモデル)", ccachar: "追加データ(CCA の標準とちび)" };
const apkHas = (p) => apk.info?.packs?.[p]?.installed !== false;
async function apkGet(size = false) { const j = await (await api.fetchApi(`/cca_generator/addpack${size ? "?size=1" : ""}`, { cache: "no-store" })).json(); if (!j.ok) throw new Error(j.error); return j; }
function renderAddpack() {
  if (!ui) return;
  const i = apk.info, mb = (b) => Math.round(b / 1048576);
  const prog = i?.active ? `<div class="note">${esc(i.phase === "extract" ? T("ダウンロードしたファイルを展開しています…") : T("{0} をダウンロードしています… {1} / {2} MB({3}%)", T(APK_NAME[i.pack] || ""), mb(i.done), mb(i.total), i.total ? Math.min(100, Math.round((100 * i.done) / i.total)) : 0))}</div><div class="row"><button data-c="apkstop">${esc(T("やめる"))}</button></div>` : "";
  const err = !i?.active && i?.error ? `<div class="note">${esc(i.error)}</div>` : "";
  // 入っている追加データの「DL」ボタンは出さない
  for (const [c, ps] of [["apkcca", ["ccaother", "ccachar"]], ["apkfree", ["addpack"]]]) for (const root of [ui, lk.base]) { const b = root?.querySelector(`[data-c="${c}"]`); if (b) { b.style.display = i && ps.every(apkHas) ? "none" : ""; b.disabled = !!i?.active; } }
  for (const root of [ui, lk.base]) { const pb = root?.querySelector('[data-c="apkprog"]');
    if (pb) { pb.hidden = !i?.active; if (i?.active) { const pr = pb.querySelector("progress"), pct = i.phase === "extract" || !i.total ? null : Math.min(100, Math.round((100 * i.done) / i.total)); if (pct == null) pr.removeAttribute("value"); else pr.value = pct; pb.querySelector('[data-c="apkprogt"]').textContent = i.phase === "extract" ? T("ダウンロードしたファイルを展開しています…") : T("{0} をダウンロードしています… {1} / {2} MB({3}%)", T(APK_NAME[i.pack] || ""), mb(i.done), mb(i.total), pct ?? 0); } } }
  const box = ui.querySelector('[data-c="apk"]');
  if (box) box.innerHTML = prog || err;
  const sbox = ui.querySelector('[data-c="apks"]');
  if (sbox) {
    const miss = !i ? [] : ["ccaother", "ccachar", "addpack"].filter((p) => !apkHas(p));
    sbox.innerHTML = prog || (miss.length ? `${err}<div class="row"><button data-c="apkscene" title="${esc(T("追加データ(CCA のシーン用のモデルと、ほかの 3D の素材)をダウンロードします"))}">${esc(T("＋ 追加データをダウンロード"))}</button></div>` : "");
  }
}
async function apkFetch(packs) {
  const i = await apkGet(true);
  packs = packs.filter((p) => i.packs?.[p] && !i.packs[p].installed);
  if (!packs.length) return;
  const lines = packs.map((p) => { const v = i.packs[p]; return `・${T(APK_NAME[p])}(${v.size ? T("約 {0} MB", Math.round(v.size / 1048576)) : T("大きさは分かりません")})\n  ${v.url}\n  → ${v.dir}`; }).join("\n");
  if (!(await askYesNo(T("次のものを GitHub のリリースからダウンロードして入れます。始めますか?") + "\n" + lines, { T, ok: T("ダウンロードする") }))) return;
  const j = await (await api.fetchApi("/cca_generator/addpack/fetch", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ packs }) })).json();
  if (!j.ok) throw new Error(j.error);
  apk.info = j; renderAddpack(); renderVrmList(); apkPoll();
}
// 「追加データ(…)をDL」: 入っていなければダウンロードする(入っていればそう伝える)
async function apkFetch1(p) { const i = await apkGet(); if (i.packs?.[p]?.installed) { notify(T("この追加データは入っています"), "info"); return; } await apkFetch([p]); }
async function apkPoll() {
  if (apk.polling) return;
  apk.polling = true;
  const before = { ...apk.info?.packs };
  try {
    for (;;) {
      await sleep(1000);
      try { apk.info = await apkGet(); } catch { continue; }
      renderAddpack();
      if (!apk.info.active) break;
    }
    if (apk.info.error) notify(apk.info.error, "error");
    const got = Object.keys(apk.info.packs || {}).filter((p) => apk.info.packs[p].installed && !before[p]?.installed);
    if (got.length) {
      notify(T("ダウンロードしたモデルを入れました。"), "info");
      if (got.includes("addpack")) { assetsP = null; st.assets = await assetsList(); }
      renderVrmList(); renderScenes(); if (st.atab === "lib") renderLib();
    }
  } finally { apk.polling = false; renderAddpack(); }
}
// 「更新」: モデルの置いてある場所を全部読み直して、足した物を一覧に出し、消した物を一覧から外す(押したときだけ)。
//  サムネイルは消さない。表示しているときだけ、足した物・中身の変わった物の分を作る(アイコンの保存名にモデルの版が入っている)
async function modelRefresh() {
  const before = new Set(st.vrmKeys || []), files0 = new Set(st.fileList.map((f) => f.value)), old = [...fileVer.keys()], ver0 = new Map(await Promise.all(old.map(async (k) => [k, await fileVer.get(k)])));
  fileVer.clear(); assetsP = null;
  const [info, assets] = await Promise.all([apkGet().catch(() => null), assetsList()]);
  if (info) apk.info = info; st.assets = assets;
  await refreshFiles();
  // 中身が差し替わったモデルは、読み込んであった物とアイコンを捨てて、次に置くときに新しい中身を読む
  let changed = 0;
  for (const [k, v] of ver0) { const w = await verOf(k); if (v === w) continue; if (v && w) changed++; if (!st.objs.some((o) => o.spec?.model === k)) D.forgetModel(k, true); for (const t of [...thumbs.keys()]) if (t.startsWith(`vm:${k}|`)) thumbs.delete(t); }
  renderAddpack(); renderVrmList(); renderScenes(); if (st.atab === "lib") renderLib(); renderPerson();
  const now = new Set([...st.vrmKeys, ...st.fileList.map((f) => f.value)]), was = new Set([...before, ...files0]);
  const add = [...now].filter((k) => !was.has(k)).length, del = [...was].filter((k) => !now.has(k)).length;
  notify(add || del || changed ? T("モデルの一覧を更新しました(追加 {0}・削除 {1}・差し替え {2})", add, del, changed) : T("モデルの一覧を更新しました(変わったモデルはありません)"), "info");
}
// 人物の一覧の並び: CCA(標準)・CCA(ちび)・CCA(ちび素体)を先に、追加のモデルはそのあと(同じ組の中は元の並び)
const VRM_FIRST = ["cca_std_lite", "cca_std", "chibi_snow", "chibi"];
const vrmOrder = (k) => (VRM_FIRST.includes(k) ? VRM_FIRST.indexOf(k) : 10 + D.MODELS.findIndex((m) => m[0] === k));
function renderVrmList() {
  const box = ui?.querySelector('[data-c="vrmg"]');
  if (!box) return;
  const files = [...(st.assets?.items || []).filter((x) => x.kind === "vrm" && (!apk.info?.have || apk.info.have.includes("3d_addpack/assets3d/" + x.file))).map((x) => "asset:" + x.file), ...st.fileList.filter((f) => isVrm(f.value) && (/\[input\]$/.test(f.value) || st.objs.some((o) => o.spec?.model === f.value))).map((f) => f.value)];
  // output の VRM(生成や書き出しで作った物)は、置いている間だけ出す。一覧には、自分で読み込んだ物を出す
  // 追加の素材が入っていないときは、その人物を出さない(読み込めないので)
  // 同梱の人物は、モデルのフォルダ(3d_addpack/vrm・3d_ccapack/character)に実際にあるものだけを出す(フォルダの中身が分かる前は、これまでどおり)
  const have = apk.info?.have ? new Set(apk.info.have.map((s) => s.toLowerCase())) : null;
  const known = new Set([...D.MODELS, ...D.PARTS_MODELS].map((m) => m[3].toLowerCase()));
  // 同梱の一覧に無い VRM を、モデルのフォルダに自分で入れたときも出す。素材の VRM は、ファイルが消えていたら出さない
  const rel = (f) => (f.startsWith("3d_addpack/assets3d/") ? f.slice(20) : f.startsWith("3d_addpack/") ? "../" + f.slice(11) : "../../" + f);
  const own = (apk.info?.have || []).filter((f) => !known.has(f.toLowerCase()) && !f.startsWith("3d_addpack/assets3d/")).map((f) => "asset:" + rel(f));
  const builtin = D.MODELS.filter((m) => (have ? have.has(m[3].toLowerCase()) : apkHas("addpack") || !ADDPACK_MODELS.has(m[0]))).map((m) => m[0]).sort((a, b) => vrmOrder(a) - vrmOrder(b));
  st.vrmKeys = [...builtin, ...own, ...files];
  box.innerHTML = st.vrmKeys.map((k) => {
    // 素材の VRM は、素材に付いているプレビュー画像を使う(読み込む前から出る)
    const ai = String(k).startsWith("asset:") ? assetItem(k) : null;
    const nm = D.modelName(k), th = ai?.thumb && !D.modelReady(k) ? `<img src="${esc(ASSET_BASE + ai.thumb.split("/").map(encodeURIComponent).join("/"))}" alt="">` : `<img data-th="vm:${esc(k)}" alt="">`;
    return `<button data-add="${esc(k)}" title="${esc(D.isBuiltinModel(k) ? T("{0} を置きます", T(nm)) : `${T("{0} を置きます", nm)}\n${k}`)}">${th}<span>${esc(D.isBuiltinModel(k) ? T(nm) : nm)}</span></button>`;
  }).join("") + (apk.info && !apkHas("addpack") && !apk.info.active ? `<button data-c="apkget" title="${esc(T("ほかの人物(サンプルのモデルなど)と 3D の素材をダウンロードします"))}"><i>＋</i><span>${esc(T("他のモデル"))}</span></button>` : "");
  observeThumbs(box); lkBase();
}
function fillFiles() {
  const s = $('[data-c="flist"]');
  s.innerHTML = st.fileList.length ? st.fileList.map((f) => `<option value="${esc(f.value)}">${esc(f.value)}</option>`).join("") : `<option value="">${esc(T("(3D ファイルがありません)"))}</option>`;
}
// 素材のファイルが見つからないとき(展開のときにファイル名が変わった・素材の zip を入れていないなど)は、そう伝える
const notFound = (e) => /\b404\b|not found|fetch/i.test(e?.message || String(e));
const vrmErr = (e, key = "") => (e?.message === "VRM_NO_HUMANOID" ? T("人型の情報がない VRM です") : String(key).startsWith("asset:") && notFound(e) ? T("素材のファイルが見つかりません。素材の zip を展開し直してください") : e?.message || String(e));
async function warmUp(node) {
  try {
    const tex = new Set();
    node.traverse((o) => { for (const m of [].concat(o.material || [])) { for (const v of Object.values(m)) if (v?.isTexture) tex.add(v); for (const u of Object.values(m.uniforms || {})) if (u?.value?.isTexture) tex.add(u.value); } });
    let t = performance.now();
    for (const x of tex) { g.renderer.initTexture(x); if (performance.now() - t > 40) { await new Promise((r) => setTimeout(r, 0)); t = performance.now(); } }
    const top = node.userData.vm?.top;
    await g.renderer.compileAsync((top && drawMeshes(top)) || node, g.cam, g.scene);
  } catch (e) { console.warn("[CCA 3D] warm", e); }
}
async function addVrm(key, btn) {
  busy(T("読み込み中です。動作が重くなります"));
  try {
    await loadModelB(key, showRaw);
    pushUndo();
    const doll = newDoll(D.sexOfModel(key), false, key);
    await warmUp(doll.node);
    addObj(doll);
    D.takeRawDone(key)?.();
    fitTo(st.objs.filter((x) => !x.hidden));
    renderVrmList();
  } catch (e) { notify(`${T("読み込めませんでした")}: ${D.modelName(key)} (${vrmErr(e, key)})`, "error", btn); } finally { D.takeRawDone(key)?.(); busy(""); }
}
// っぽい子3D: 絵から、ちびか等身大か・ケモ耳・髪(長さ・結び方・色・前髪・ぼさぼさ・アホ毛)・目(色・形)・眉・口・服の色を読み、
//  選んだ人物(ちび・等身大が合わなければ、合う人物を新しく置く)に当てる。当てたあと、調整する/しないを選べる
// 結んだ髪の設定。結び方(毛束・三つ編み・縦ロール・お団子)ごとに、効く項目だけを出す
function tieUI(s) {
  const K = D.TIE_KINDS[s.hairTie]; if (!K) return "";
  const f = s.face || {}, bun = K.kind === "bun", ring = K.kind === "ring" || K.kind === "loop", tail = K.kind === "tail", R = (k, l, a, b, d0, tip = "") => rg("d.face." + k, l, a, b, 0.01, f[k] ?? d0, tip), h5 = (t) => `<h5>${esc(T(t))}</h5>`;
  return h5("結ぶ位置") + R("tieY", "結ぶ高さ", -1, 1, 0, "プラスで高い位置、マイナスで低い位置に結びます") + (K.two ? R("tieZ", "結ぶ位置(前後)", -1, 1, 0, "プラスで顔の側、マイナスで後ろへ動かします") + (bun ? "" : R("tieX", "頭からの離れ", -0.3, 1, 0, "結び目を頭から離します")) : K.az > 170 ? R("tieX", "結ぶ位置(左右)", -1, 1, 0) : R("tieZ", "結ぶ位置(前後)", -1, 1, 0, "プラスで顔の側、マイナスで後ろへ動かします"))
    + h5(bun ? "お団子の形" : ring ? "輪の形" : "毛束の形") + (bun ? "" : R("tieL", ring ? "輪の大きさ" : "毛束の長さ", 0.3, 3.5, 1.6, "結び目から毛先までの長さです")) + R("tieS", bun ? "お団子の大きさ" : "毛束の太さ", 0.4, 2.5, 1.3, bun ? "" : "毛束全体の太さ(髪の量)です")
    + (tail ? R("tieR", "根元の太さ", 0.2, 1.4, 0.75, "結び目のすぐ下の太さです") : "") + (tail || K.kind === "drill" ? R("tieT", "毛先の太さ", 0, 1, 0.45, "小さいほど、毛先へ向かって細くなります") : "") + (tail || bun || ring ? rg("d.face.tieN", "束の数", 4, 18, 1, f.tieN ?? 9, "少ないと大きい束、多いと細かい束になります") + R("tieU", bun ? "ゆるさ" : "毛先の広がり", 0, 1, 0.25, bun ? "大きいほど、束がふくらみ、短い毛が飛び出します" : "大きいほど、毛先がばらけて広がります") : "")
    + (bun ? R("tieG", "巻きの強さ", 0, 1, 0.6, "大きいほど、強くねじって巻き上げます") + R("tieH", "平たさ", 0, 1, 0) : (ring ? R("tieG", "輪の向き", 0, 1, 0.6, "輪を前や横へ向けます") + R("tieO", "輪の横幅", -1, 1, 0) : R("tieO", "毛束の開き", -1, 1, 0, "プラスで毛束が外へ張り出し、マイナスで体に沿って落ちます"))) + (tail ? R("tieC", "毛先の巻き", -1, 1, 0, "プラスで外巻き、マイナスで内巻きです") + R("tieW", "毛束のうねり", 0, 1.5, 0) : "")
    + h5("頭の髪") + R("tieV", "頭のふくらみ", -0.5, 1, 0, "頭の髪をふくらませます") + (K.half ? "" : (f.tieB ? "" : R("tieBL", "下ろした髪の長さ", 0, 1, 0, "結んだ毛束とは別に、頭に残る髪の長さです。0 でおかっぱ、1 で元の長さです")) + `<div class="row">${ck("d.face.tieB", "後ろ髪を残す", !!f.tieB, "後ろの髪を、元の長さのまま下ろします")}</div>`)
    + h5("結び目の飾り") + fl("飾り", sel("d.face.tieK", D.TIE_KNOTS, f.tieK || (bun ? "none" : "gom"))) + ((f.tieK || (bun ? "none" : "gom")) !== "none" ? fl("飾りの色", col("d.face.tieKC", f.tieKC || "#c0566e")) + R("tieKS", "飾りの大きさ", 0.5, 2, 1) + R("tieKY", "飾りの高さ", -1, 1, 0, "飾りだけを、結んだ毛束に沿って動かします") + (/^(flo|rib)$/.test(f.tieK || "") ? R("tieKN", "飾りを髪に近づける", -1, 1, 0, "プラスで髪に近づき、マイナスで離れます") : "") + ["X", "Z"].map((a) => rg("d.face.tieK" + a, a === "X" ? "飾りのX回転" : "飾りのY回転", -180, 180, 1, f["tieK" + a] ?? 0, a === "X" ? "飾りを上下に傾けます(度)" : "飾りを左右に向けます(度)。左右の飾りは、鏡のように動きます")).join("") : "");
}
// モデルにもともと付いている猫耳の部品(ちびは _CatEar_、等身大の CCA は cat_hair)
const CAT_PART = /_CatEar_|cat[_ ]?(hair|ear)/i;
const I2D_EARS = [["", "なし"], ["catears", "猫耳"], ["foxears", "狐耳"], ["dogears", "犬耳"], ["bunnyears", "うさ耳"], ["lopears", "垂れうさ耳"]];
// ケモ耳を付ける: ちびの猫耳はモデルの部品を使い、ほかは小物で付ける。付けない・別の耳のときは、モデルの猫耳を隠す
// 耳に合うしっぽ(形は cca_3d_tailkind.js)。色は耳と同じにする
const EAR_TAIL = { catears: "cat", foxears: "fox", dogears: "dog", bunnyears: "bunny", lopears: "bunny" };
function setTail(s, parts, id, c) {
  s.acc = (s.acc || []).filter((a) => !/^(dog|bunny)tail$/.test(a.id)); s.tail = { k: EAR_TAIL[id] || "" }; if (c && s.tail.k) s.tail.c = c; void parts;
}
function setEars(s, parts, id, c, tail = true) {
  if (tail) setTail(s, parts, id, c);
  const own = parts.filter((p) => CAT_PART.test(p.key)), chibi = own.some((p) => /_CatEar_/i.test(p.key));
  s.parts ||= {}; s.acc = (s.acc || []).filter((a) => !I2D_EARS.some(([k]) => k && k === a.id));
  const use = chibi && id === "catears"; for (const p of own) { const q = (s.parts[p.key] ||= {}); q.hide = !use; if (use && c && !/inner|inside/i.test(p.key)) q.c = c; }
  if (id && !use) s.acc.push(c ? { id, c } : { id });
}
// 手持ちのモデルの部品の耳・しっぽ(絵の耳と同じ種類なら使い、そうでなければ隠す)
const OWN_EAR = [["bunnyears", /(rabbit|bunny|usa(gi)?)[_ ]?(ear|mimi)/i], ["catears", /(cat|neko)[_ ]?(ear|mimi)/i], ["foxears", /(fox|kitsune)[_ ]?(ear|mimi)/i], ["dogears", /(dog|inu|wolf)[_ ]?(ear|mimi)/i]], OWN_TAIL = /(rabbit|bunny|usa(gi)?|cat|neko|fox|kitsune|dog|inu|wolf)[_ ]?(tail|shippo)/i;
function ownKemo(s, parts, id, c) {
  let used = false; for (const p of parts) { const e = OWN_EAR.find(([, r]) => r.test(p.key)), t = OWN_TAIL.test(p.key); if ((!e && !t) || CAT_PART.test(p.key)) continue; const ok = e ? e[0] === id : !!id && OWN_EAR.some(([k, r]) => k === id && parts.some((q) => r.test(q.key))); (s.parts[p.key] ||= {}).hide = !ok; if (ok) { if (c) s.parts[p.key].c = c; if (e) used = true; } }
  if (used) { s.acc = s.acc.filter((a) => a.id !== id); if (parts.some((p) => OWN_TAIL.test(p.key) && !s.parts?.[p.key]?.hide)) delete s.tail; }
}
const earsNow = (s, parts) => I2D_EARS.find(([k]) => k && (s.acc || []).some((a) => a.id === k))?.[0] || (parts.some((p) => CAT_PART.test(p.key) && !s.parts?.[p.key]?.hide) ? "catears" : "");
// ケモ耳の形の欄(折れる位置・向き、先の向き、長さ・太さなど)。左右いっしょ、または左右別々に変える
const KEMO_UI = [["sz", "ケモ耳の大きさ", -0.6, 1.5, 0.01, "0 が元の大きさです"], ["ln", "ケモ耳の長さ", -0.7, 2, 0.01, "0 が元の長さです"], ["th", "ケモ耳の太さ", -0.7, 1.5, 0.01, "0 が元の太さです"], ["tw", "ケモ耳の先の幅", -1, 1, 0.01, "マイナスで先がとがり、プラスで広がります"],
  ["bd", "折れる強さ", 0, 180, 1, "0 で折れません。90 で直角、180 で折り返します(度)"], ["bp", "折れる位置", 0.1, 0.9, 0.01, "0 に近いほど付け根、1 に近いほど先で折れます"], ["ba", "折れる向き", -180, 180, 1, "0 で前、90 で外、180 で後ろ、-90 で内へ折れます(度)"], ["bs", "折り目のはっきりさ", 0, 1, 0.01, "0 でゆるく丸く曲がり、1 ではっきり折れます"],
  ["tf", "先の向き(前・後ろ)", -1, 1, 0.01, "プラスで耳の先が前へ、マイナスで後ろへ曲がります"], ["to", "先の向き(外・内)", -1, 1, 0.01, "プラスで耳の先が外へ、マイナスで内へ曲がります"],
  ["tl", "ケモ耳の傾き(外・内)", -1, 1, 0.01, "付け根を中心に、耳ごと傾けます。プラスで外、マイナスで内"], ["tp", "ケモ耳の傾き(前・後ろ)", -1, 1, 0.01, "付け根を中心に、耳ごと傾けます。プラスで前、マイナスで後ろ"], ["yw", "ケモ耳の向き", -1, 1, 0.01, "耳の内側の向きです。プラスで外、マイナスで内を向きます"],
  ["x", "ケモ耳の位置(外・内)", -1, 1, 0.01, "プラスで外、マイナスで内へ動かします"], ["y", "ケモ耳の位置(上下)", -1, 1, 0.01, "プラスで上、マイナスで下へ動かします"], ["z", "ケモ耳の位置(前後)", -1, 1, 0.01, "プラスで前、マイナスで後ろへ動かします"]];
// ちびの眉(絵で描いた眉)
function browUi(s) {
  const f = s.face || {};
  return ck("d.face.brow", "眉を付ける", f.brow !== false) + fl("眉の色", col("d.browC", s.browC || s.hairC || "#a9b6d6")) + rg("d.face.browA", "眉の角度", -1, 1, 0.01, f.browA ?? 0, "プラスで眉じりが下がる困り眉、マイナスで眉じりが上がります")
        + rg("d.face.browArch", "眉のカーブ", -1, 3, 0.01, f.browArch ?? 1) + rg("d.face.browW", "眉の長さ", 0.3, 2, 0.01, f.browW ?? 1) + rg("d.face.browT", "眉の太さ", 0.3, 3, 0.01, f.browT ?? 1) + rg("d.face.browY", "眉の高さ", -0.3, 0.3, 0.01, f.browY ?? 0) + rg("d.face.browX", "眉の間隔", -0.5, 0.5, 0.01, f.browX ?? 0);
}
// 横の髪: 内巻きの遊び毛を足す・下で結んで前へ垂らす
function sideUi(f) {
  const k = f.stK || "gom";
  return ck("d.face.sideIn", "内巻きのもみあげを追加", !!f.sideIn, "もみあげから 1 束ずつ、ほおにかかる内巻きの遊び毛を足します") + ck("d.face.sideTie", "横の髪を下で結ぶ", !!f.sideTie, "顔の横の髪を下で結び、その先を長くして前へ垂らします")
    + (f.sideTie ? rg("d.face.stY", "結ぶ高さ(横の髪)", 0.7, 3.2, 0.01, f.stY ?? 1.05, "目からの距離です。大きいほど下で結びます(1 で耳の下・首の横、2 で胸の上)") + rg("d.face.stL", "結んだ先の長さ", 0.6, 4, 0.01, f.stL ?? 2.2, "結んだ所から毛先までの長さです") + fl("結び目の飾り(横の髪)", sel("d.face.stK", D.SIDE_KNOT, k)) + (k === "none" ? "" : fl("飾りの色(横の髪)", col("d.face.stKC", f.stKC || "#c0566e")) + rg("d.face.stKS", "飾りの大きさ(横の髪)", 0.5, 2, 0.01, f.stKS ?? 1) + rg("d.face.stKY", "飾りの高さ(横の髪)", -0.6, 1, 0.01, f.stKY ?? 0, "飾りだけを、毛束に沿って上下に動かします。プラスで下へ動きます")
      + (k === "flo" || k === "rib" ? rg("d.face.stKN", "飾りを髪に近づける(横の髪)", -1, 1, 0.01, f.stKN ?? 0, "プラスで髪に近づき、マイナスで離れます") : "") + rg("d.face.stKX", "飾りのX回転(横の髪)", -180, 180, 1, f.stKX ?? 0, "飾りを上下に傾けます(度)") + rg("d.face.stKZ", "飾りのY回転(横の髪)", -180, 180, 1, f.stKZ ?? 0, "飾りを左右に向けます(度)。左右の飾りは、鏡のように動きます")) : "");
}
function kemoUi(s, id) {
  if (!id) return ""; const ke = s.ke || {}, S = ke.u ? st.keS || "L" : "L";
  return `<h5>${esc(T("ケモ耳の形"))}</h5><div class="row">${ck("d.ke.u", esc(T("左右を別々にする")), !!ke.u, T("外すと、左の耳の形を右にも使います"))}${ke.u ? [["L", "左の耳"], ["R", "右の耳"]].map(([k, l]) => `<button data-c="keside" data-v="${k}" class="${S === k ? "on" : ""}" title="${esc(T("人物から見た左右です"))}">${esc(T(l))}</button>`).join("") : ""}<button data-c="kereset" title="${esc(T("ケモ耳の形を、初めの形に戻します"))}">${esc(T("元の形に戻す"))}</button></div>`
    + KEMO_UI.map(([k, l, a, b, c, tip]) => rg(`d.ke.${S}.${k}`, l, a, b, c, D.kemoVal(ke, S, id, k), tip)).join("");
}
const isChibiKey = (k) => /^chibi/.test(k || "");
// 瞳孔と、瞳のハイライトの欄(形・色・大きさ・位置・画像)
function eyeUi(s, f, key) {
  const E = D.eyeHas(key), W = (k, l, a = -1, b = 1, d = 0, tip = "") => rg(`d.face.${k}`, l, a, b, 0.01, f[k] ?? d, tip);
  const pic = (w) => `<div class="row"><button data-c="eyepick" data-v="${w}" title="${esc(T("画像を読み込んで、黒目に合わせて貼ります。背景が透明の画像が向いています"))}">${esc(T("画像を読み込む"))}</button><button data-c="eyedraw" data-v="${w}" title="${esc(T("今の形を画像編集で開きます。瞳の絵が下に見えるので、合わせて描けます"))}">${esc(T("画像編集で描く"))}</button></div>`;
  const own = E.own ? [] : [["", "モデルのまま"]], marks = D.EYE_MARKS.slice(1), img = (w) => (s.eyeImg?.[w] ? [["img", "画像"]] : []); let h = "";
  if (E.p) {
    const k = s.eyeMark || (E.own ? "none" : ""), on = k && k !== "none";
    h += `<h5>${esc(T("瞳孔"))}</h5>${fl("瞳孔の形", sel("d.eyeMark", [...own, ["none", "なし"], ...marks, ...img("p")], k))}`
      + (on && k !== "img" ? fl("瞳孔の色", col("d.pupilC", D.eyeMarkColor(s, "p"))) : "")
      + (on ? W("pupil", "瞳孔の大きさ", 0.2, 2.5, 1) + W("pupW", "瞳孔の横幅", -0.7, 1.5) + W("pupX", "瞳孔の横の位置") + W("pupY", "瞳孔の縦の位置") + rg("d.face.pupR", "瞳孔の回転", -180, 180, 1, f.pupR ?? 0) : "") + pic("p");
  }
  if (E.h) {
    const k = s.hlMark || "", on = k !== "none";
    h += `<h5>${esc(T("瞳のハイライト"))}</h5>${fl("ハイライトの形", sel("d.hlMark", [["", "モデルのまま"], ["none", "なし"], ...marks, ...img("h")], k))}`
      + (on && k !== "img" ? fl("ハイライトの色", col("d.hlC", s.hlC || "#ffffff")) : "")
      + (on ? W("hlS", "ハイライトの大きさ", 0, 3, 1) + (k === "img" ? "" : W("hlS2", "小さいハイライトの大きさ", 0, 4, 1, "0 で、小さい方のハイライトを消します")) + W("hlW", "ハイライトの横幅", -0.7, 1.5) + W("hlX", "ハイライトの横の位置", -1, 1, 0, "目のハイライトを動かします。両目で同じ向きに動くので、左上などにそろえると、横から見たときに目がそれぞれ違う方を見ているように見えません。0 が元の位置です") + W("hlY", "ハイライトの縦の位置") + rg("d.face.hlR", "ハイライトの回転", -180, 180, 1, f.hlR ?? 0) + W("hlA", "ハイライトの濃さ", 0, 1, 1) : "") + pic("h");
  }
  return h;
}
async function eyePut(o, w, im, k) {
  if (!st.objs.includes(o)) return; pushUndo(); const u = EY.eyeFit(im, k); o.spec.eyeImg = { ...(o.spec.eyeImg || {}), [w]: u }; o.spec[w === "p" ? "eyeMark" : "hlMark"] = "img";
  const f = (o.spec.face ||= {}); for (const x of w === "p" ? ["pupil", "pupW", "pupX", "pupY", "pupR"] : ["hlS", "hlW", "hlX", "hlY", "hlR", "hlA"]) delete f[x];
  refill(o); renderPerson(); touch();
}
async function eyeRead(o, w, file) { if (!file) return; const u = URL.createObjectURL(file); try { const im = new Image(); im.src = u; await im.decode(); await eyePut(o, w, im, 0.5); } catch { notify(T("画像を読み込めませんでした"), "error"); } finally { URL.revokeObjectURL(u); } }
async function eyeDraw(o, w) {
  const { cv, guide } = D.eyeSheetOf(o, w);
  await fixH.editImage(cv, w === "p" ? "pupil.png" : "eye_highlight.png", (c) => eyePut(o, w, c, 1), "", { label: "目に適用", guide: guide && { url: guide, name: "下に敷いた瞳の絵(保存されません)", under: true } });
}
window.addEventListener("cca3d-eyeimg", () => { for (const o of st.objs) if (o.kind === "doll" && o.spec?.eyeImg) refillSoon(o, false); });
// 足す歯。大きさを 0 より大きくすると、その歯の傾きの項目が出る
const TEETH = [["tIncU", "前歯(上)"], ["tIncL", "前歯(下)"], ["tFangU1", "八重歯 1(上)"], ["tFangU", "八重歯 2(上)"], ["tFangU3", "八重歯 3(上)"], ["tFangL1", "八重歯 1(下)"], ["tFangL", "八重歯 2(下)"], ["tFangL3", "八重歯 3(下)"]];
const drawnBrow = (k) => /^(chibi|cca_std)/.test(k || "") && !D.partsOf(k).some((p) => /Brow/i.test(p.key));
// 画像認識モデル(利用者がボタンを押したときだけダウンロードする)
const i2dAiOn = () => { try { return localStorage.getItem("cca3d.i2dai") === "1"; } catch { return false; } };
// 画像認識の結果を、色の読み取り結果に重ねる(色は絵の画素から読めたものを優先する)
async function i2dAiMerge(file, R) {
  const bmp = await createImageBitmap(file), k = Math.min(1, 896 / Math.max(bmp.width, bmp.height)), cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.round(bmp.width * k)); cv.height = Math.max(1, Math.round(bmp.height * k));
  cv.getContext("2d").drawImage(bmp, 0, 0, cv.width, cv.height); const hd = R.err ? null : headCrop(bmp, R); bmp.close?.();
  const res = await api.fetchApi("/cca_3d/partrec/run", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ image: cv.toDataURL("image/png"), head: hd ? hd.toDataURL("image/png") : "" }) });
  const j = await res.json();
  if (!j.ok) throw new Error(j.error);
  if (R.err) throw new Error(R.err); // 顔の場所が分からない絵は、色が取れない
  return mergeTags(R, j.result);
}
// 「AIモデルで認識する」: チェックしていて、モデルがまだないときだけ、ダウンロードのボタンを出す(押したときだけダウンロード)
async function i2dAiBox(box) {
  if (!box?.isConnected) return;
  let r = null;
  if (i2dAiOn()) try { r = await (await api.fetchApi("/cca_3d/partrec", { cache: "no-store" })).json(); } catch { r = null; }
  box.innerHTML = `<label class="ck"><input type="checkbox" ${i2dAiOn() ? "checked" : ""}> <span>${esc(T("AIモデルで認識する"))}</span></label>`
    + (r && !r.ready ? `<button type="button" ${r.active ? "disabled" : ""}>${esc(T(r.active ? "ダウンロード中…" : "画像認識モデルをダウンロードする"))}</button><span class="note">Qwen3-VL-2B-Instruct (Apache-2.0, ${esc(T("約4.5GB"))})${r.error ? " " + esc(r.error) : ""}</span>` : "");
  box.querySelector("input").onchange = (e) => { try { localStorage.setItem("cca3d.i2dai", e.target.checked ? "1" : "0"); } catch {} i2dAiBox(box); };
  const bt = box.querySelector("button");
  if (bt) bt.onclick = async (e) => { e.stopPropagation(); await api.fetchApi("/cca_3d/partrec/fetch", { method: "POST" }); i2dAiBox(box); };
  if (r?.active) setTimeout(() => i2dAiBox(box), 3000);
}
// 今の髪の毛先が、目からどれだけ下にあるか(両目の間の何倍か)
function hairEndOf(o, front = false) {
  const M = o.node.userData.vm, d = M?.T.m.d, J = o.node.userData.dj?.head; if (!d?.eyeL || !d.eyeR || !J) return null; o.node.updateMatrixWorld(true);
  const ex = Math.abs(d.eyeL[0] - d.eyeR[0]), ey = (d.eyeL[1] + d.eyeR[1]) / 2, L = [], v = new THREE.Vector3();
  const add = (m) => { if (!m.isMesh || !m.visible || !m.geometry.userData || !m.geometry.attributes.ccaRg) return; const n = m.geometry.attributes.position.count, q = Math.max(1, Math.floor(n / 400)); for (let i = 0; i < n; i += q) { m.getVertexPosition(i, v); m.localToWorld(v); J.worldToLocal(v); if (!front || v.z * (M.T.flip ? -1 : 1) > 0) L.push((ey - v.y) / ex); } };
  if (M.hairX && o.spec.hair) M.hairX.traverse(add); else for (const m of M.C.meshes) add(m);
  if (L.length < 50) return null; L.sort((a, b) => a - b); return L[Math.floor(L.length * 0.99)];
}
async function img2dollRun(file) {
  let R;
  const base = st.i2dBase || "";
  try { R = await analyzeFile(file, base ? { chibi: isChibiKey(base) } : {}); } catch (e) { throw new Error(`${T("画像を読み込めませんでした")}: ${e.message}`); }
  if (i2dAiOn()) {
    try { R = await i2dAiMerge(file, R); if (base) R.chibi = isChibiKey(base); }
    catch (e) { notify(`${T("画像認識に失敗したので、色と形から読み取ります")}: ${e.message}`, "error"); }
  }
  if (R.err) throw new Error(R.err);
  let o = selObj();
  // ちびか等身大か: 選んだ人物が合わなければ、合う人物を置く(ちびは猫耳つきのちび)
  // 元のモデルを選んでいれば、そのモデルで作る
  if (base) { if (o?.kind !== "doll" || (o.node.userData.vm?.key || o.spec.model) !== base) { await addVrm(base); o = selObj(); if (o?.kind !== "doll") return; } }
  else if (o?.kind !== "doll" || isChibiKey(o.node.userData.vm?.key || o.spec.model) !== !!R.chibi) { await addVrm(R.chibi ? "chibi_snow" : (D.modelReady("cca_std") ? "cca_std" : "cca_std_lite")); o = selObj(); if (o?.kind !== "doll") return; }
  const s = o.spec, key = o.node.userData.vm?.key || s.model, chibi = isChibiKey(key), parts = D.partsOf(key);
  // ちびの、頭の横の大きな飾り(横の結び目のリボンなど): 髪とはっきり違う色のときだけ付ける
  // ちびの髪は、横で結ぶと後ろの長い髪がなくなるので、長い髪のまま、飾りだけを付ける
  const kn = chibi && R.len === "long" ? [R.pin, R.pin2, ...(R.pins || [])].filter((q) => q && Math.abs(q.u) > 1.25 && Math.abs(q.u) < 2 && q.v < -0.85 && q.a > 0.3 && hexGap(q.c, R.hairC) > 40) : [], knot = kn[0] || null;
  pushUndo();
  // 2 回目以降も、前の絵の読み取り結果や手で変えた見た目を引き継がない(モデル・体つき・肌・ポーズ・位置はそのまま)
  for (const k of ["hairTipLow", "hairTipS", "hairTop", "bangN", "hairFlat", "hair", "hairTie", "hairC", "hairC2", "hairZ", "chibiHair", "borrowC", "cloth", "eyeC", "eyeCL"]) delete s[k];
  s.face = { ...D.dollDefaults(s.sex).face }; s.acc = []; s.parts = {};
  // 髪の長さ・結び方
  if (parts.some((p) => /_HairBob_/i.test(p.key))) s.chibiHair = R.twin || R.len;
  else if (chibi) { delete s.hair; if (R.twin && D.canBangN(key)) s.hairTie = R.twin; else delete s.hairTie; if (s.hairTie === "rings") { s.face.tieK = "gom"; s.face.tieKC = R.hairC; } } // 髪型を選べないちびは、そのモデルの髪のまま(大人の髪は頭に合わない)
  else {
    // 標準の人は、自分の毛束を動かして絵の髪に合わせる。ほかのモデルは、短い髪を、毛先がばらけた短い髪のモデルから借りる(入っていなければ、元の髪を縮める)
    const own = /^cca_std/.test(key), can = (k) => D.modelReady(k) || (st.vrmKeys || []).includes(k), want = own ? key : R.twin ? (R.len === "short" ? "vita" : "shibu") : { short: "vita", bob: "shibu", long: "shino" }[R.len];
    // 元のモデルを選んだときは、そのモデルの髪のまま(ほかのモデルの髪を借りない)
    // CCA の標準の人は、もともと長くまっすぐな髪。長い髪は、頭に合ったその髪を使う(借りた髪は前髪のすそが黒くなり、耳とも重なる)
    // 手持ちのモデルの髪は、絵に無いアホ毛・三つ編みなどが付いていて髪型も違うので、絵に合わせて長さや前髪の色を変えられる標準の髪にする(「髪型」で元の髪にも戻せる)
    const std = !own && st.i2dBase && !D.isBuiltinModel(key) ? ["cca_std", "cca_std_lite"].find(can) : null;
    if (std) s.hair = std; else if (want === key || st.i2dBase || !can(want)) delete s.hair; else s.hair = want;
    if (R.twin === "rings") { s.hairTie = "rings"; s.face.tieK = "gom"; s.face.tieKC = R.hairC; s.face.tieZ = 0; } // 輪の結び目には、絵の飾りが付く
    else if (R.twin) { s.hairTie = R.twin; s.face.tieL = { short: 0.8, bob: 1.1, long: 1.8 }[R.len] ?? 1.6; if (R.low) { s.face.tieL = 2.6; s.face.tieK = "shu"; s.face.hairLT = -0.35; } if (R.tieC) s.face.tieKC = R.tieC; } else delete s.hairTie;
  }
  // 前髪は、大きい束と細い束を重ねて作り直す(元の前髪は 1 枚の板のように見える)
  if (R.sideTie && !chibi) { s.face.sideTie = true; s.face.stK = R.sideTie; if (R.sideTieC) s.face.stKC = R.sideTieC; else delete s.face.stKC; } else delete s.face.sideTie; // 肩の前で結んだ横の髪
  const hk = s.hair || key; /* いま使っている髪のモデル */
  if (!chibi && (!s.hair || /^cca_std/.test(s.hair)) && D.canBangN(hk)) { s.bangN = true; if (!R.twin || R.twin === "rings" || R.low) s.face.sideF = 1; if (/^cca_std/.test(hk)) s.face.lockU = 0; /* もみあげのふちは、絵のふちに合わせる */ }
  s.phair = (s.phair || []).filter((g) => g.id !== "bangs"); if (!s.phair.length) delete s.phair;
  // 髪の色(2 色目は、毛先ならグラデーション、それ以外はインナーカラー)
  s.hairC = R.hairC; s.hairHL = { on: true, c: R.hairHL || hlDef(R.hairC), p: 0.9, w: 0.3, gl: 0.6 }; delete s.hairC2; s.hairFlat = 0.2; // 元の髪の模様の濃淡(暗い前髪など)が、読み取った色ににごりを付けないようにする
  if (s.hairZ) delete s.hairZ.in;
  for (const [c, at] of [[R.hairC2, R.hair2At], [R.hairC3, R.hair3At]]) if (c) { if (at === "tip") { s.hairC2 = c; s.hairTipLow = true; if (R.hairTipS) s.hairTipS = R.hairTipS; } else { s.hairZ ||= {}; s.hairZ.in = true; s.hairZ.inC = c; } }
  if (s.hairZ) delete s.hairZ.sk;
  if (R.hairSk) { s.hairZ ||= {}; Object.assign(s.hairZ, { sk: true, skC: R.hairSk.c, skX: +clamp(R.hairSk.u, -1.1, 1.1).toFixed(2), skW: +clamp(R.hairSk.w, 0.15, 0.8).toFixed(2), skS: R.hairSk.s }); }
  // 毛先も同じ色にする(モデルの元の毛先の色、ちびの白い毛先などが残らないように)
  if (!s.hairC2) s.hairC2 = R.hairC;
  if (s.hair === "vita") { s.hairTop = false; s.face.hairV = -0.15; } // 借りた短い髪の、もともとのアホ毛とふくらみは使わない
  // 前髪・ぼさぼさ・アホ毛
  s.face.bangS = R.bangS || (chibi || R.bangT || R.bangP ? "" : "betweenP"); s.face.bangF = 0; if (R.bangP && !chibi) s.face.bangP = R.bangP; if (R.bangT && !chibi) s.face.bangT = R.bangT;
  // もみあげの前のふち: 絵の、目の少し上からほおまでの、髪の内側のふちに合わせる(左・右)
  if (R.sil && !chibi) { const E = [3, 4].map((k) => { const q = R.sil.filter((r) => r[0] > -0.35 && r[0] < 0.55).map((r) => (r[k] != null && r[k] > 0.45 && r[k] < 1.1 ? r[k] : null)); if (q.filter((x) => x != null).length < 5) return null; const m = q.map((x, i) => { const n = [q[i - 1], x, q[i + 1]].filter((y) => y != null).sort((u, v) => u - v); return n.length ? n[n.length >> 1] : 0.78; }); return m.map((x, i) => +clamp(x, i < 6 ? 0.84 : 0.76, 1).toFixed(2)); }), e = E.map((x, i) => x || E[1 - i]); if (e[0] && e[1] && e[0].length > 5) s.face.sideE = e; } // 前髪の長さは、絵の前髪の下の線に合わせる
  s.face.hairMs = R.messy || 0;
  s.acc = s.acc.filter((a) => a.id !== "ahoge");
  if (R.ahoge) s.acc.push({ id: "ahoge", k: R.ahogeK ?? "moon", ...(R.ahogeFx ? { fx: true } : {}) });
  if (R.wave) s.face.permW = true;
  // 毛先の向き: 内巻き・外はね。波うった長い髪は、毛先を少し内へ入れて、袖にめりこまないようにする
  if (!chibi) s.face.hairIn = R.wave ? 0.3 : R.curl === "in" ? 0.4 : R.curl === "out" ? (R.len === "long" ? -0.4 : -0.55) : 0;
  // ケモ耳: ちびはモデルの猫耳を出す・隠す。等身大は猫耳の小物を髪の色で付ける
  // 猫・犬・うさぎは絵から見分けた種類(R.ear)。耳の色は、絵の耳の色(読めないときは髪の色)
  setEars(s, parts, R.kemo ? R.ear || "catears" : "", R.earC || R.hairC); if (!D.isBuiltinModel(key)) ownKemo(s, parts, R.kemo ? R.ear || "catears" : "", R.earC || R.hairC);
  if (R.earUp) for (const a of s.acc) if (a.id === "bunnyears") a.up = true;
  // ちびの飾り: ヘッドドレスは絵にあるときだけ出す(しっぽは setEars で、耳の種類に合わせる)
  s.parts ||= {};
  for (const p of parts) { if (/_Headdress_|Headwear/i.test(p.key)) (s.parts[p.key] ||= {}).hide = !R.hdress; if (/_Snowflake_/i.test(p.key)) (s.parts[p.key] ||= {}).hide = true; /* 雪の結晶の髪飾りは、このモデルだけの物 */ }
  s.parts ||= {}; if (/^(shino|shibu)$/.test(s.hair || key)) (s.parts["F00_000_Hair_00_HAIR_02"] ||= {}).hide = true;
  if (s.hair === "vita" || key === "vita") (s.parts["F00_000_Hair_00_HAIR_03"] ||= {}).hide = true; // 頭の両側のとがった飾り
  // リングヘアーの結び目に付いている飾り(顔の横の外側にあるもの)は、髪飾りではなく、結び目の飾りにする
  const PL = (R.hat ? R.pins || [] : [R.pin, R.pin2, ...(R.pins || [])]).filter(Boolean), KN = s.hairTie === "rings" && !R.hat ? PL.filter((q) => { const u = q.u ?? 1.05, v = q.v ?? -0.7; return Math.abs(u) > 1.12 && v > -1.45 && v < -0.1; }) : [];
  if (KN.length) { const q = KN[0], sz = KN.reduce((n, x) => n + clamp(Math.sqrt((x.a || 0.17) / 0.17), 0.7, 1.8), 0) / KN.length; s.face.tieK = (q.kind || R.pin?.kind) === "ribbon" ? "rib" : "flo"; const far = (c) => (c ? hexGap(c, R.hairC) : -1); s.face.tieKC = KN.map((x) => x.c).sort((a, b) => far(b) - far(a))[0] || "#ffffff"; /* 左右で読んだ色のうち、髪とはっきり違うほう */ s.face.tieKS = +clamp(sz * 0.62, 0.5, 2).toFixed(2); }
  // 帽子・カチューシャ・髪の飾り(等身大だけ。ちびは大きさが合わないので、ヘッドドレスの有無だけにする)
  if (!chibi) {
    const big = s.hair === "vita" ? 1.12 : 1; // 借りた短い髪は、元の髪よりふくらんでいる
    if (R.hat?.id && D.ACC_MAP.has(R.hat.id)) s.acc.push({ id: R.hat.id, c: R.hat.c, ...(R.hat.c2 ? { c2: R.hat.c2 } : {}), ...(big > 1 ? { s: big } : /^cca_std/.test(key) && /^(stationcap|sunhat)$/.test(R.hat.id) ? { s: 1.07 } : {}) }); // 髪が帽子の横から出ないように
    else if (R.band || R.hdress) s.acc.push({ id: "hairband", op: true, ...(R.hdress ? { fr: true } : {}), c: R.bandC || "#f6f4f2", s: big > 1 ? big : 1.05, r: [-14, 0, 0] });
    for (const q of PL.filter((q) => !KN.includes(q))) { const kd = q.kind || R.pin?.kind, u = q.u ?? (q.side === "R" ? -1.05 : 1.05), az = Math.abs(u) > 1.9 ? Math.sign(u) * 105 : Math.asin(clamp(u / 1.24, -0.86, 0.86)) / (Math.PI / 180), /* 顔の横より外にある飾りは、頭の後ろの横 */ el = Math.asin(clamp((-(q.v ?? -0.7) - 0.515) / 1.32, -0.6, 0.9)) / (Math.PI / 180); s.acc.push({ id: kd === "ribbon" ? "ribbon_side" : kd === "hairclip" ? "hairclip" : "flower_hair", c: q.c || "#ffffff", az: Math.round(az), el: Math.round(el), ...(q.a && kd !== "ribbon" ? { s: +clamp(Math.sqrt(q.a / 0.17), 0.7, 1.8).toFixed(2) } : {}), ...(q.side === "R" ? { fx: true } : {}), ...(q.hat ? { rr: 1.34 } : Math.abs(u) <= 1.9 ? { at: [u, q.v ?? -0.7] } : {}) }); }
    if (big > 1) for (const a of s.acc) if (I2D_EARS.some(([k]) => k === a.id)) a.s = 1.2;
    // ベレー帽とケモ耳がいっしょのときは、帽子を後ろへずらし、耳を手前に出す(耳が帽子に隠れないようにする)
    { const e = s.acc.find((a) => I2D_EARS.some(([k]) => k && k === a.id)), b = s.acc.find((a) => a.id === "beret"); if (e && b) { b.tl = 44; if (/^(cat|dog|fox)ears$/.test(e.id)) e.o = [0, 0, 0.12]; } }
  }
  if (knot && !s.hairTie) { const u = knot.u; s.acc.push({ id: "ribbon_side", c: knot.c, az: Math.round(clamp(u / 1.6, -1, 1) * 75), el: 38 }); }
  // 耳: 絵の猫耳・犬耳・狐耳は大きく、上へ立っていることが多いので、付け根はそのままで大きくして、先を起こし、耳の内側を前へ向ける
  for (const a of s.acc) if (/^(cat|dog|fox|lop|bunny)ears$/.test(a.id)) { a.s = 1; if (/^(cat|fox)ears$/.test(a.id)) a.ey = 42; if (R.earFit && a.id !== "dogears") a.fit = { t: R.earFit.t, b: /^(lop|bunny)/.test(a.id) ? [Math.max(0.55, R.earFit.b[0] - 0.25), R.earFit.b[1]] : R.earFit.b, w: R.earFit.w }; else if (/^(cat|fox)ears$/.test(a.id)) { a.s = 1.2; a.et = 14; } /* 耳の大きさ・向き・付ける所は、絵で読んだ付け根と先の位置に合わせる */ }
  // チョーカー(首輪)
  s.acc = s.acc.filter((a) => a.id !== "choker" && a.id !== "chokerbell");
  if (R.choker) s.acc.push({ id: R.bell ? "chokerbell" : "choker", bh: 2.2, ...(R.chokerC ? { c: R.chokerC } : {}) });
  // パーカー: モデルにフードがなければ、フードのあるモデルの服を借りる(ちびは合う服がないので、そのまま)
  { const hs = i2dHoodSrc(o.spec.model); if (R.hood && hs && !chibi) { s.cloth = hs; if (R.cloth?.length) s.borrowC = [...R.cloth]; } else if (!R.hood && i2dHoodKeys().includes(s.cloth)) delete s.cloth; }
  // 瞳の色(左右)
  if (R.eyeC) { s.eyeC = R.eyeC; if (R.eyeCL) s.eyeCL = R.eyeCL; else delete s.eyeCL; }
  // 顔と体のバランス(ちびは元の形のまま)
  if (R.shape) { if (chibi) delete s.body?.headY; else { s.body = { ...D.dollDefaults(s.sex).body, ...s.body, ...bodyOf(R) }; s.face.eye = R.shape.eye; s.face.eyeX = R.shape.eyeX; s.face.eyeY = +R.shape.eyeY.toFixed(2); if (s.bangN) R.shape.hairH = Math.max(0.97, R.shape.hairH); s.face.hairH = R.shape.hairH;
    // 頭のてっぺんを下げたぶん、上に付ける物(耳・帽子)も下げて、浮かないようにする
    const dn = (1 - R.shape.hairH) / 0.12, low = { hairband: 0.05 * dn, beret: 0.1 * dn, sunhat: 0.1 * dn, stationcap: 0.1 * dn };
    for (const a of s.acc) { const v = a.k ? 0 : low[a.id] ?? 0; /* 耳は、付け根が髪の高さに合わせて動く */ if (v) { const q = a.o || D.accO0(a.id); a.o = [q[0], +(q[1] - v).toFixed(3), q[2]]; } } } }
  // 目の形・眉・口(眉の色は、髪の色を暗くした色)
  if (!chibi && R.hairC) for (const p of parts) if (/FaceBrow/i.test(p.key)) (s.parts[p.key] ||= {}).c = "#" + [1, 3, 5].map((i) => Math.round(parseInt(R.hairC.slice(i, i + 2), 16) * 0.62).toString(16).padStart(2, "0")).join("");
  if (R.eyeH != null) s.face.eyeH = R.eyeH;
  if (R.eyeT != null) s.face.eyeT = R.eyeT;
  if (R.brow != null && chibi) s.face.browA = R.brow;
  if (R.blush > 0.15 && !chibi) { s.face.cheek = +Math.min(0.85, 0.25 + R.blush * 0.6).toFixed(2); }
  if (R.mouth > 0.2) { const sm = R.mouthW < (chibi ? 0.14 : 0.26); /* 小さく丸く開いた口(ちびは、目の間が広いぶん、口の幅を小さく見る) */ s.face.mouth = sm ? "ou" : "aa"; s.face.mAmt = sm ? 0.6 : Math.min(1, 0.3 + R.mouth * 0.7);
    // 笑って開いた口: モデルが持っている、笑った口の形を使う
    const jy = R.smile && !chibi ? D.blendNames(o.spec.model).find(([, n]) => /MTH_Joy$/i.test(n))?.[0] : null; if (jy != null) { delete s.face.mouth; s.face.bs = { ...s.face.bs, [jy]: +Math.min(0.8, 0.3 + R.mouth * 0.4).toFixed(2) }; } } else delete s.face.mouth;
  // 服の色: 1 色目は上の服(ワンピース・上着)、2 色目は下の服(スカート・ズボン)
  if (R.cloth?.length) {
    s.parts ||= {};
    for (const p of parts) {
      if (chibi && /WaistRibbon/i.test(p.key)) { (s.parts[p.key] ||= {}).c = R.neckC || R.cloth[0]; continue; }
      // 靴・靴下: 絵の足の色。絵のすねが素肌なら、長い靴下ははかせない
      if (p.cat === "cloth" && /Shoe/i.test(p.key) && !/Tie|Lace|Ribbon/i.test(p.key)) { if (R.shoeC) (s.parts[p.key] ||= {}).c = R.shoeC; continue; }
      if (p.cat === "cloth" && !chibi && /Sock|Tights|Stocking/i.test(p.key) && (R.sockC || R.shin > 0.6)) { const q = (s.parts[p.key] ||= {}); if (R.sockC) q.c = R.sockC; else q.hide = true; continue; }
      if (p.cat !== "cloth" || /Ribbon|Lace|Tie|Shoe|Ear|Tail|Snowflake|Print|Acc/i.test(p.key)) continue;
      const lo = /Bottom|Skirt|Pants|Shorts|Tights|Sock/i.test(p.key), up = /Tops|Dress|Onepiece|Hood|Jacket|Shirt|Coat|Uniform|CLOTH/i.test(p.key);
      if (!lo && !up) continue;
      (s.parts[p.key] ||= {}).c = lo ? R.cloth[1] || R.cloth[0] : R.cloth[0];
    }
  }
  busy(T("読み込み中です。動作が重くなります"));
  try { for (const k of [s.model, s.hair, s.cloth, s.cloth ? D.dollBodyFor(s.model) : null]) if (k && !D.modelReady(k)) await loadModelB(k); if (s.clothG && !D.glbReady(s.clothG)) await D.loadGlbCloth(THREE, s.clothG); } catch (e) { console.warn("[CCA 3D]", e); } finally { busy(""); }
  refill(o); if (await D.pieceWait()) refill(o); // 耳などの元の読み込みが終わってから、もう一度作る
  // 髪の長さ: 絵が短い・肩くらいのときは、今の髪をその長さまで縮める
  if (R.len === "short" || R.len === "bob") {
    let drop = 0;
    o.node.traverse((n) => { if (n.isMesh && n.visible && n.userData.ccaDrop > drop) drop = n.userData.ccaDrop; });
    const want = R.len === "short" ? 0.25 : 0.8;
    if (chibi && R.hairLen != null && !s.chibiHair) { /* ちびは体が短いので、あごから毛先までを、絵の体の長さとの比で縮める */ const bd = !R.cut && R.heads > 1.5 && R.headH ? (R.heads - 1) * R.headH : 0, q = R.hairLen * (bd ? clamp(1.56 / bd, 0.35, 1) : 1); s.face.hairL = +clamp(-0.995 + 0.606 * q, -0.9, -0.45).toFixed(2); refill(o); }
    else if (/^cca_std/.test(hk) && R.len === "bob" && R.hairLen != null) { /* 後ろ髪の毛先(目から下へ、両目の間の何倍か)を、絵の「あご + あごから毛先まで」に合わせる。式は標準の人で実測: -0.9 で 1.1、-0.8 で 1.7、-0.71 で 2.1 */ s.face.hairL = +Math.max(-0.9, Math.min(-0.6, -0.9 + 0.19 * ((R.chin ?? 0.8) + R.hairLen - 1.14))).toFixed(2); s.face.hairV = 0.08; refill(o); }
    else if (drop > want && s.hair !== "vita") { s.face.hairL = -Math.min(0.9, +(1 - want / drop).toFixed(2)); refill(o); }
  }
  // 長い髪: 毛先が、絵の毛先の高さ(あごから下へ、両目の間の何倍か)に来るまで伸ばす・縮める
  if (R.len === "long" && !R.ownLong && !R.cutHair && !R.twin && !chibi && R.hairLen > 0.85) {
    const E = hairEndOf(o); if (E) { const w = R.chin + R.hairLen, m = 0.75, v = (w - m) / Math.max(0.3, E - m) - 1; s.face.hairL = +clamp(v, -0.6, 0.6).toFixed(2); refill(o);
      // 横・もみあげの髪も、絵のように体の前や横で長く見えるよう、同じ高さまで伸ばす
      const F = hairEndOf(o, true); if (F && F < w - 0.2) { const q = +clamp((w - m) / Math.max(0.3, F - m) - 1, 0, 0.6).toFixed(2); s.face.hairLS = q; s.face.hairLT = q; }
      if (R.dbg?.spread?.[2] > 4.6 && s.face.hairIn > 0) s.face.hairIn = -0.35; // 体の横へ広がっている長い髪は、毛先を外へ流す
      refill(o); }
  }
  if (s.bangN || chibi) { bangApply(o); refill(o); }
  renderPerson(); touch();
  // 出来た人物の顔が見えるように寄って、読み取った内容と「調整する/しない」を出す
  fitTo([o]);
  st.i2d = { R, id: o.id };
}
function i2dHoodKeys() { return [...(assetItem("asset:vrm/goki9.vrm") ? ["asset:vrm/goki9.vrm"] : []), "hairsample_male"]; }
function i2dHoodSrc(model) { return /goki9|hairsample_male/.test(String(model || "")) ? "" : i2dHoodKeys()[0]; }
// 読み取った内容の一覧(はい・いいえで分かる短い言葉)
function i2dSummary(R) {
  const LEN = { short: "短い髪", bob: "肩までの髪", long: "長い髪" }, yes = (b, a, n) => T(b ? a : n);
  return [T(R.chibi ? "ちび" : "等身大"), R.kemo ? T(I2D_EARS.find(([k]) => k === (R.ear || "catears"))?.[1] || "ケモ耳あり") : T("ケモ耳なし"), R.hat?.id ? T(D.ACC_MAP.get(R.hat.id)?.[2] || "帽子") : yes(R.hdress, "ヘッドドレスあり", "ヘッドドレスなし"), T(LEN[R.len]) + (R.twin ? `(${T(D.HAIR_TIES.find(([k]) => k === R.twin)?.[1] || "ツインテール")})` : ""),
    T("髪は {0} 色", new Set([R.hairC, R.hairC2, R.hairC3, R.hairSk?.c].filter(Boolean)).size), T({ blunt: "まっすぐ(ぱっつん)", hime: "姫カット", center: "センター分け", seven: "7:3 分け", between: "2 か所分け", hideR: "片目が隠れた前髪", hideL: "片目が隠れた前髪", veilR: "片目が隠れた前髪", veilL: "片目が隠れた前髪" }[R.bangS] || "前髪がバラバラ"), yes((R.messy || 0) > 0.4, "ぼさぼさ", "ストレート"),
    yes(R.ahoge, "アホ毛あり", "アホ毛なし"), R.brow == null ? null : yes(R.brow > 0.15, "下がり眉", R.brow < -0.15 ? "上がり眉" : "まっすぐな眉"),
    R.eyeH == null ? null : yes(R.eyeH > 0.12, "見開いた目", R.eyeH < -0.12 ? "細い目" : "ふつうの目"), R.eyeT == null ? null : yes(R.eyeT > 0.12, "垂れ目", R.eyeT < -0.12 ? "つり目" : "まっすぐな目"),
    yes(R.mouth > 0.2, "口が開いている", "口を閉じている")].filter(Boolean);
}
// ---------------------------------------------------------------- 生成画面の「っぽい子3D」
// この画面の 3D の仕組みを、生成画面の結果の欄の中で動かす。3D 編集で開いている物とは入れ物を分けて、行き来しても混ざらないようにする
const LK_KEYS = ["objs", "sel", "msel", "joint", "undo", "redo", "dirty", "ver", "links", "light", "physOn", "edit", "path", "ppt", "dtab", "noFrame", "accSel", "dpOpen", "lmbCam", "low", "mode"];
const LK_TABS = [["hair", "髪"], ["face", "顔"], ["kemo", "ケモ耳"], ["tail", "しっぽ"], ["body", "体格"], ["lkcloth", "服"], ["acc", "小物"]];
let fixH = null; // 画像編集などへのつなぎ(initUi で入る)
const LK_DUP = new Set(["catears", "dogears", "foxears", "bunnyears", "lopears", "ahoge", "bunball", "bunballs"]); // ほかのタブ(ケモ耳・髪)にある物
const lk = { panel: null, base: null, pick: null, sess: null, keep: null, open: { hair: ["髪型"], face: ["目のまわり"], acc: ["付けている小物", "位置と向き"], tail: ["大きさと色", "付け根の向き", "曲がる場所1", "曲がる場所2", "曲がる場所3"] } };
function sessTake() {
  return { world: g.world, v: Object.fromEntries(LK_KEYS.map((k) => [k, st[k]])), tl: { on: st.tl.on, play: false, keys: st.tl.keys }, pos: g.cam.position.clone(), tg: g.oc.target.clone(), fov: g.cam.fov };
}
function sessPut(x) {
  g.tc?.detach(); g.scene.remove(g.world); g.world = x.world; g.scene.add(g.world);
  Object.assign(st, x.v); Object.assign(st.tl, x.tl); g.phys = new Map(); g.walkPose = null; g.walkKeys = null; g.walking = false;
  applyLow(); g.cam.fov = x.fov; g.cam.position.copy(x.pos); g.oc.target.copy(x.tg); g.cam.updateProjectionMatrix(); g.oc.update();
}
const sessNew = () => ({ world: new THREE.Group(), tl: { on: false, play: false, keys: {} }, pos: new THREE.Vector3(0, 1.4, 4), tg: new THREE.Vector3(0, 1, 0), fov: 30,
  v: { objs: [], sel: null, msel: [], joint: null, undo: [], redo: [], dirty: false, ver: 0, links: [], physOn: false, edit: null, path: null, ppt: null, dtab: "hair", noFrame: true, accSel: null, dpOpen: null, lmbCam: true, low: false, mode: "pro",
    light: { az: 35, el: 55, sun: 2.4, amb: 1.0, shadow: false, grid: false, sunC: "#ffffff", ambC: "#ffffff", fill: 0, sky: "", ground: "" } } });
async function likeUi(opts) {
  if (opts) ctx = opts;
  if (!ui) build();
  const first = !g.renderer;
  await init3d();
  if (first || !st.assets) {
    st.assets = await assetsList();
    try { apk.info = await apkGet(); } catch {}
    await refreshFiles(); if (apk.info?.active) apkPoll();
  }
}
// 元にするモデルの一覧。pick(key) は選んだとき("" は絵から決める)
export async function likeBase(el, opts, cur, pick) {
  lk.base = el; lk.cur = cur || ""; lk.pick = pick;
  if (!el._lk) {
    el._lk = true;
    el.addEventListener("click", async (e) => {
      const b = e.target.closest("button"); if (!b || b.disabled) return;
      try {
        if (b.dataset.lkb != null) { lk.cur = b.dataset.lkb; lkBase(); lk.pick?.(lk.cur); }
        else if (b.dataset.c === "apkcca") { const i = await apkGet(), need = ["ccaother", "ccachar"].filter((p) => !i.packs?.[p]?.installed); if (need.length) await apkFetch(need); }
        else if (b.dataset.c === "apkfree") await apkFetch1("addpack");
        else if (b.dataset.lkv != null) { const inp = document.createElement("input"); inp.type = "file"; inp.accept = ".vrm"; inp.onchange = () => lkOwn(inp.files[0], b); inp.click(); }
      } catch (err) { notify(`${T("できませんでした")}: ${err.message}`, "error", b); }
    });
  }
  if (!g.renderer) el.innerHTML = `<div class="hint">${esc(T("読み込み中です…"))}</div>`;
  await likeUi(opts); lkBase(); renderAddpack();
}
// 手持ちの VRM: input/3d に入れて、元のモデルに選ぶ
async function lkOwn(file, btn) {
  if (!file) return;
  if (!/\.vrm$/i.test(file.name)) { notify(T("VRM のファイルを選んでください"), "error", btn); return; }
  const fd = new FormData(); fd.append("file", file, file.name);
  const r = await api.fetchApi("/cca_generator/model3d/upload", { method: "POST", body: fd }), j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) { notify(`${T("読み込めませんでした")}: ${j.error || r.status}`, "error", btn); return; }
  lk.cur = j.value; await refreshFiles(); lkBase(); lk.pick?.(lk.cur);
}
function lkBase() {
  const el = lk.base; if (!el?.isConnected || !g.renderer || !st.vrmKeys) return;
  // 生成の履歴(output の VRM)は出さない。同梱・素材・input の VRM だけ
  const keys = st.vrmKeys.filter((k) => D.isBuiltinModel(k) || k.startsWith("asset:") || k.endsWith("[input]"));
  if (lk.cur && !keys.includes(lk.cur)) { lk.cur = ""; lk.pick?.(""); }
  const box = el.querySelector(".lkg"), top = box?.scrollTop || 0;
  el.innerHTML = `<div class="lkg"><button type="button" data-lkb="" class="${lk.cur ? "" : "on"}" title="${esc(T("ちびか等身大かも、絵から読んで決めます"))}"><i>🖼</i><span>${esc(T("絵から決める"))}</span></button>${keys.map((k) => { const nm = D.isBuiltinModel(k) ? T(D.modelName(k)) : D.modelName(k); return `<button type="button" data-lkb="${esc(k)}" class="${k === lk.cur ? "on" : ""}" title="${esc(nm)}"><img data-th="vm:${esc(k)}" alt=""><span>${esc(nm)}</span></button>`; }).join("")}</div>
    <div class="row" style="margin-top:6px;gap:6px;flex-wrap:wrap"><button type="button" data-lkv title="${esc(T("パソコンの VRM ファイルを選んで、元のモデルにします(input/3d にコピーされます)"))}">📂 ${esc(T("手持ちのVRMを使う"))}</button><button type="button" data-c="apkcca" title="${esc(T("追加データ(CCA のシーン用のモデル)をダウンロードします"))}">${esc(T("追加データ(CCAオリジナル)をDL"))}</button><button type="button" data-c="apkfree" title="${esc(T("追加データ(ほかの人物と 3D の素材)をダウンロードします"))}">${esc(T("追加データをDL"))}</button></div>
    <div data-c="apkprog" hidden><progress max="100" style="width:100%"></progress><div class="hint" data-c="apkprogt"></div></div>`;
  el.querySelector(".lkg").scrollTop = top; observeThumbs(el); renderAddpack();
}
// 「AIモデルで認識する」の欄
export const likeAi = (el) => i2dAiBox(el);
// 結果の欄に 3D を出す
async function likeMount(view, opts) {
  await likeUi(opts);
  if (!st.like) { lk.keep = sessTake(); sessPut(lk.sess || sessNew()); st.like = true; }
  view.append(ui); ui.classList.add("open", "like"); resize(); applyLight(); need();
}
export const likeOn = () => !!st.like;
export const likeHas = () => !!(st.like ? st.objs.length && st.i2d : lk.sess?.v.objs.length && st.i2d);
// 結果の欄から外す(作った人物は覚えておく)
export function likeLeave() {
  if (!st.like) return;
  lk.sess = sessTake(); sessPut(lk.keep); lk.keep = null; st.like = false;
  ui.classList.remove("open", "like"); document.body.appendChild(ui); applyLight();
}
export async function likeShow(view, panel, opts) { await likeMount(view, opts); lk.panel = panel; lkEvents(panel); renderPerson(); }
export async function likeMake({ file, base, view, panel, opts }) {
  await likeMount(view, opts);
  for (const o of [...st.objs]) removeObj(o);
  Object.assign(st, { sel: null, msel: [], joint: null, undo: [], redo: [], links: [], accSel: null, i2d: null, i2dBase: base || "", dtab: "hair" });
  lk.panel = panel; lkEvents(panel); if (panel) { panel.innerHTML = ""; panel._h = null; }
  busy(T("画像を調べて人物を作成中…")); st.busyHold = T("画像を調べて人物を作成中…");
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  try { await img2dollRun(file); } finally { st.busyHold = ""; busy(""); }
  if (!st.i2d) throw new Error(T("人物を作れませんでした"));
  st.undo = []; st.redo = []; st.gest = false; // 「戻す」は、作り終わった所から
  likeView("face"); renderPerson(); refreshHd();
  return { sum: i2dSummary(st.i2d.R), hair: [...new Set([st.i2d.R.hairC, st.i2d.R.hairC2, st.i2d.R.hairC3, st.i2d.R.hairSk?.c].filter(Boolean))], eye: [st.i2d.R.eyeC, st.i2d.R.eyeCL].filter(Boolean), cloth: st.i2d.R.cloth || [] };
}
// 調整の「戻す」「やり直す」。fn は、戻せるかどうかが変わったときに呼ぶ
export const likeCan = () => ({ undo: !!st.like && !st.busy && st.undo.length > 0, redo: !!st.like && !st.busy && st.redo.length > 0 });
export const likeHist = (fn) => { lk.hist = fn; };
export function likeStep(back) { if (!st.like || st.busy) return; st.gest = false; back ? undo() : redo(); renderPerson(); }
// 調整の一時保存と読み込み。人物の設定(髪・顔・耳・体格・服・小物の全部)を、名前を付けてサーバーに残す
export async function likeKeep(name, info) {
  const o = selObj() || st.objs[0]; if (!st.like || o?.kind !== "doll") throw new Error(T("先に「生成」で人物を作ってください"));
  const R = st.i2d?.R || {}; likeView("face");
  return saveEntry("chara", { data: { v: 1, model: o.spec.model, spec: JSON.parse(JSON.stringify(o.spec)), info, R: { earC: R.earC || null, cloth: R.cloth || [] } }, name, thumb: await histThumb() });
}
export async function likeOpen(d, { view, panel, opts }) {
  if (!d?.spec || !d.model) throw new Error(T("一時保存の中身を読めませんでした"));
  await likeMount(view, opts); lk.panel = panel; lkEvents(panel);
  const old = [...st.objs], n = st.undo.length; if (!(await placeMemo(d))) throw new Error(T("人物を作れませんでした"));
  for (const o of old) removeObj(o);
  st.undo.length = n + (old.length ? 1 : 0); st.redo = []; st.gest = false; // 1 回の「戻す」で、読み込む前の人物に戻る
  st.i2d = { R: d.R || {}, id: st.objs[0]?.id }; likeView("face"); renderPerson(); refreshHd();
}
// 見る向き: 顔・斜め・横・全身
export function likeView(v) {
  const o = selObj() || st.objs[0]; if (!st.like || !o) return;
  o.node.updateMatrixWorld(true);
  const bx = D.boxOf(THREE, o.node), c = bx.getCenter(new THREE.Vector3()), h = bx.max.y - bx.min.y, J = o.node.userData.dj, V = () => new THREE.Vector3(), hd = J?.head ? J.head.getWorldPosition(V()) : V().set(c.x, bx.max.y - h * 0.12, c.z);
  const fw = V().set(0, 0, 1).applyQuaternion(o.node.getWorldQuaternion(new THREE.Quaternion())).setY(0).normalize(), sd = V().set(fw.z, 0, -fw.x), Hh = Math.max(0.05, bx.max.y - hd.y), k = Math.max(1, 0.8 / (g.cam.aspect || 1));
  const tg = v === "body" ? c : V().set(hd.x, hd.y + Hh * 0.45, hd.z), R = (v === "body" ? h * 2.1 : Hh * 2.5) * k;
  const dir = v === "obl" ? fw.clone().multiplyScalar(0.8).addScaledVector(sd, 0.6).normalize() : v === "side" ? sd : fw;
  g.cam.fov = 30; g.cam.updateProjectionMatrix(); g.oc.target.copy(tg); g.cam.position.copy(tg).addScaledVector(dir, R); g.cam.lookAt(tg); g.oc.update(); need();
}
// 調整の欄: 3D 編集の「人物」と同じ項目を、見出しごとにたたんで出す
function lkEvents(el) {
  if (!el || el._lkEv) return; el._lkEv = true; el.classList.add("cca-likep");
  for (const [t, f, o] of uiEv) el.addEventListener(t, f, o);
  el.addEventListener("toggle", (e) => { const k = e.target.dataset?.lkf; if (!k) return; const L = (lk.open[st.dtab] ||= []), i = L.findIndex((x) => x === k || T(x) === k); if (e.target.open) { if (i < 0) L.push(k); } else if (i >= 0) L.splice(i, 1); }, true);
}
// 折り畳みを覚える名前: 数や、選んでいる物の名前が変わっても同じ見出しとみなす(「付けている小物(2)」「位置と向き: 横のリボン」など)
const lkKey = (t) => t.replace(/\s*[((]\d+[))]\s*$/, "").replace(/\s*[::].*$/, "");
function lkFold(h) {
  // 小物: 足した・一覧で選んだ小物が変わったら、その設定をいつも開いて出す(たたむのは、そのあと自由)
  if (st.dtab === "acc") { const A = (selObj() || st.objs[0])?.spec?.acc || [], a = st.accSel != null ? A[st.accSel] : null; if (a && lk.accSeen !== a) { const L = (lk.open.acc ||= []); for (const k of ["付けている小物", "位置と向き"]) if (!L.includes(k)) L.push(k); } lk.accSeen = a; }
  const i = h.indexOf("</div>") + 6, L = h.slice(i).split(/(?=<h5[ >])/), op = lk.open[st.dtab] || [];
  return h.slice(0, i) + L.map((x) => { const m = /^<h5[^>]*>([\s\S]*?)<\/h5>/.exec(x); if (!m) return x; const b = x.slice(m[0].length); if (!b.replace(/<!--[\s\S]*?-->/g, "").trim()) return ""; const k = lkKey(m[1]); return `<details class="lkf" data-lkf="${esc(k)}"${op.some((x) => x === k || T(x) === k) ? " open" : ""}><summary>${m[1]}</summary><div class="dpadj">${b}</div></details>`; }).join("");
}
function lkKemo(o) {
  const s = o.spec, key = o.node.userData.vm?.key || s.model, f = { ...D.dollDefaults(s.sex).face, ...s.face }, parts = D.partsOf(key), now = earsNow(s, parts);
  return `<div class="row">${I2D_EARS.map(([k, l]) => `<button data-c="i2dear" data-v="${esc(k)}" class="${k === now ? "on" : ""}">${esc(T(l))}</button>`).join("")}</div>`
    + (now === "catears" && parts.some((p) => /_CatEar_/i.test(p.key)) ? rg("d.face.earS", "猫耳の大きさ", -0.4, 1, 0.01, f.earS ?? 0) + rg("d.face.earO", "猫耳の開き", -0.5, 1, 0.01, f.earO ?? 0) : "") + kemoUi(s, now).replace(/^<h5>[\s\S]*?<\/h5>/, "");
}
// しっぽ: 種類・長さ・太さと、曲がる場所 3 か所
function lkTail(o) {
  const t = o.spec.tail || {}, R = (k, l, a, b, c, tip) => rg(`d.tail.${k}`, l, a, b, c, D.tailVal(t, k), tip);
  let h = `<div class="row">${[["", "なし"], ...D.TAIL_KINDS].map(([k, l]) => `<button data-c="tailkind" data-v="${k}" class="${k === (t.k || "") ? "on" : ""}">${esc(T(l))}</button>`).join("")}</div>`; if (!t.k) return h;
  h += `<h5>${esc(T("大きさと色"))}</h5>` + R("ln", "しっぽの長さ", -0.7, 1.5, 0.01, "0 が元の長さです") + R("th", "しっぽの太さ", -0.7, 1.5, 0.01, "0 が元の太さです") + fl("しっぽの色", col("d.tail.c", D.tailColor(t))) + (D.tailTip(t) ? fl("先の色", col("d.tail.c2", D.tailTip(t))) : "")
    + `<h5>${esc(T("付け根の向き"))}</h5>` + R("y0", "付け根の上下の向き", -90, 90, 1, "0 で真後ろ、プラスで上、マイナスで下を向きます(度)") + R("x0", "付け根の左右の向き", -90, 90, 1, "プラスで向かって右へ向きます(度)");
  if (D.tailBends(t.k)) for (const i of [1, 2, 3]) h += `<h5>${esc(T("曲がる場所{0}", i))}</h5>` + R("p" + i, `${T("曲がる場所{0}", i)}`, 0, 1, 0.01, "0 が付け根、1 が先です") + R("a" + i, `${T("曲がる角度{0}(上下)", i)}`, -180, 180, 1, "プラスで上へ、マイナスで下へ曲がります(度)") + R("s" + i, `${T("曲がる角度{0}(左右)", i)}`, -120, 120, 1, "プラスで向かって右へ、マイナスで左へ曲がります(度)");
  return h + `<div class="row" style="margin-top:6px"><button data-c="tailreset" title="${esc(T("しっぽの形を、この種類の初めの形に戻します"))}">${esc(T("元の形に戻す"))}</button></div>`;
}
function lkCloth(o) {
  const s = o.spec, key = o.node.userData.vm?.key || s.model, parts = D.partsOf(key), hood = !!s.cloth;
  return (hood ? `<div class="row"><button data-c="clothx" title="${esc(T("借りて着ている服を外し、モデルの服に戻します"))}">${esc(T("借りた服を外す"))}</button></div>` : "")
    + (s.cloth ? fl("借りた服の色(上)", col("i2d.bc0", s.borrowC?.[0] || "#ffffff")) + fl("借りた服の色(下)", col("i2d.bc1", s.borrowC?.[1] || s.borrowC?.[0] || "#ffffff"))
      : parts.map((p, i) => [p, i]).filter(([p]) => p.cat === "cloth" && !(s.tail && /_Tail_/i.test(p.key))).map(([p, i]) => { const v = s.parts?.[p.key] || {}, nm = (p.raw ? p.label : T(p.label)) + (p.num ? ` ${p.num}` : ""); return `<div class="lkc"><span>${esc(nm)}</span>${col(`dp.${i}.c`, v.c || p.avg)}<button data-dph="${i}" title="${esc(T("表示・非表示"))}">${v.hide ? "🚫" : "👁"}</button></div>`; }).join(""));
}
// 保存: 今の見た目の VRM に、髪の長さや色などの設定も入れておく(3D 編集で開いたとき、続けて変えられる)
const VRM_MEMO = "ccaPerson";
async function memoPut(blob, memo) {
  const B = await blob.arrayBuffer(), V = new DataView(B), n = V.getUint32(12, true), J = JSON.parse(new TextDecoder().decode(new Uint8Array(B, 20, n)));
  J.asset = { ...J.asset, extras: { ...(J.asset?.extras || {}), [VRM_MEMO]: memo } };
  let t = new TextEncoder().encode(JSON.stringify(J)); const m = (t.length + 3) & ~3, a = new Uint8Array(m).fill(32); a.set(t);
  const h = new DataView(new ArrayBuffer(20)); h.setUint32(0, 0x46546c67, true); h.setUint32(4, 2, true); h.setUint32(8, 20 + m + (B.byteLength - 20 - n), true); h.setUint32(12, m, true); h.setUint32(16, 0x4e4f534a, true);
  return new Blob([h.buffer, a, new Uint8Array(B, 20 + n)], { type: "model/gltf-binary" });
}
// VRM のファイルの先頭だけを読んで、設定が入っていれば返す
async function memoGet(v) {
  try {
    const r = await fetch(valueUrl(v).url); if (!r.ok || !r.body) return null;
    const rd = r.body.getReader(), P = []; let n = 0, need = 20, len = 0;
    while (n < need) { const { value, done } = await rd.read(); if (done) break; P.push(value); n += value.length; if (!len && n >= 20) { const a = new Uint8Array(20); let o = 0; for (const p of P) { const q = p.subarray(0, 20 - o); a.set(q, o); o += q.length; if (o >= 20) break; } const d = new DataView(a.buffer); if (d.getUint32(0, true) !== 0x46546c67) break; len = d.getUint32(12, true); need = 20 + len; } }
    rd.cancel().catch(() => {}); if (!len || n < need) return null;
    const a = new Uint8Array(n); let o = 0; for (const p of P) { a.set(p, o); o += p.length; }
    const m = JSON.parse(new TextDecoder().decode(a.subarray(20, 20 + len))).asset?.extras?.[VRM_MEMO]; return m?.spec && m.model ? m : null;
  } catch { return null; }
}
async function placeMemo(m) {
  if (!m) return false;
  busy(T("読み込み中です。動作が重くなります"));
  try {
    await loadModelB(m.model);
    const spec = { ...D.dollDefaults(m.spec.sex), ...m.spec };
    for (const k of new Set([spec.hair, spec.cloth, spec.eyes, spec.cloth || spec.fillBody === "on" || Object.values(spec.parts || {}).some((x) => x?.hide) ? D.dollBodyFor(spec.model) : null, ...(spec.wear || []).map((w) => w.m)].filter(Boolean))) if (!D.modelReady(k)) { try { await loadModelB(k); } catch (e) { console.warn("[CCA 3D]", e); } }
    pushUndo(); const o = { kind: "doll", name: nameFor("doll"), spec, node: D.buildDoll(THREE, spec) }; D.applyPose(o.node, D.POSE_MAP.get("stand").p, THREE); await warmUp(o.node); addObj(o); refill(o); if (await D.pieceWait()) refill(o);
    fitTo([o]); renderPerson(); return true;
  } catch (e) { console.warn("[CCA 3D]", e); return false; } finally { busy(""); }
}
export async function likeSave() {
  const o = selObj() || st.objs[0]; if (!st.like || o?.kind !== "doll") throw new Error(T("先に「生成」で人物を作ってください"));
  busy(T("VRM を書き出しています"));
  try {
    const b = await memoPut(await D.vrmExport(THREE, g.L, o.node, "chara", true), { v: 1, model: o.spec.model, spec: JSON.parse(JSON.stringify(o.spec)) });
    const j = await saveModel(b, "vrm", "chara");
    st.fileList = []; return j;
  } finally { busy(""); }
}
async function placeValue(v, btn, asObj = false) {
  if (!v) return;
  if (isVrm(v) && !asObj) { if (!(await placeMemo(await memoGet(v)))) await addVrm(v, btn); return; }
  busy(T("読み込み中です。動作が重くなります"));
  try { pushUndo(); addObj(await newFile(v)); fitTo([selObj()]); } catch (e) { st.undo.pop(); notify(`${T("読み込めませんでした")}: ${valueUrl(v).name} (${vrmErr(e, v)})`, "error", btn); } finally { busy(""); }
}
// ---------------------------------------------------------------- Unity の素材(.unitypackage・.anim・.controller・.fbx)
// 読んだ物は st.uni に並べる(このシーンの保存には入れない)。素材の動き(catalog の kind: "uanim")も同じ一覧に出す
async function uniLoad(files) {
  busy(T("読み込み中です。動作が重くなります"));
  try {
    const ents = [];
    for (const f of files || []) {
      if (/\.unitypackage$/i.test(f.name)) { for (const e of await U.readUnityPackage(f)) ents.push({ ...e, pkg: f.name }); }
      else ents.push({ path: f.name, name: f.name, data: new Uint8Array(await f.arrayBuffer()), pkg: "" });
    }
    const td = new TextDecoder(), label = new Map();
    for (const e of ents.filter((e) => /\.controller$/i.test(e.name))) {
      const c = U.parseController(td.decode(e.data));
      for (const s of c.states) if (!label.has(s.guid)) label.set(s.guid, s.state);
    }
    const tex = ents.filter((e) => /\.(png|jpe?g|tga)$/i.test(e.name));
    const mats = ents.filter((e) => /\.mat$/i.test(e.name)).map((e) => ({ guid: e.guid, ...U.parseMat(td.decode(e.data)) }));
    let nm = 0, skip = 0, nf = 0;
    const used = new Set();
    st.uni ||= [];
    for (const e of ents) {
      if (/\.anim$/i.test(e.name)) {
        let a;
        try { a = U.parseAnim(td.decode(e.data)); } catch { skip++; continue; }
        const st0 = label.get(e.guid), lb = st0 && st0 !== a.name ? `${a.name} (${st0})` : a.name;
        // モデルの GLB に残すモーフ: どれかの動きで 0 以外の値になるものだけ(すべてのモーフを 0 で並べた動きも多いため)
        for (const [k, keys] of a.curves) if (k.includes("|blendShape.") && keys.some((q) => Math.abs(q.v) > 1e-4)) used.add(k.slice(k.indexOf("|blendShape.") + 12).toLowerCase());
        if (U.isHumanoid(a)) { st.uni.push({ type: "motion", anim: a, label: lb, pkg: e.pkg }); nm++; }
        else if (U.isModelAnim(a)) { st.uni.push({ type: "manim", anim: a, face: U.faceFromAnim(a), label: lb, pkg: e.pkg }); nm++; }
        else skip++;
      } else if (/\.fbx$/i.test(e.name)) { st.uni.push({ type: "model", ent: e, tex, mats, used, label: e.name.replace(/\.fbx$/i, ""), pkg: e.pkg }); nf++; }
    }
    renderUni();
    notify(T("動き {0} 個・モデル {1} 個を読みました(使えない動き {2} 個)", nm, nf, skip), nm + nf ? "info" : "error");
  } catch (e) { notify(`${T("読み込めませんでした")}: ${e.message}`, "error"); } finally { busy(""); }
}
function renderUni() {
  const el = $('[data-c="unilist"]');
  if (!el) return;
  el.innerHTML = (st.uni || []).map((it, i) => `<div class="row"><span title="${esc(it.pkg || "")}">${it.type === "motion" ? "🏃" : it.type === "manim" ? "🎭" : "📦"} ${esc(it.asset ? T(it.label) : it.label)}</span>${it.type === "manim"
    ? `${it.face || it.sub === "face" ? `<button data-c="uniface" data-i="${i}" title="${esc(T("この表情を、選んだ人物の表情(表情・目・口)に近い形で当てます。目の形など、そのモデル専用の所は入りません"))}">${esc(T("人物の表情に"))}</button>` : ""}<button data-c="unimdl" data-i="${i}" title="${esc(T("選んだ人物や 3D の物(Unity の素材から置いたモデル)に、そのまま当てます。表情・服の出し入れ・耳の向きなど、同じ名前の部品がある所だけ変わります"))}">${esc(T("モデルに当てる"))}</button>`
    : it.type === "motion"
    ? `<button data-c="uniput" data-i="${i}" title="${esc(T("選んだ人物に、今のフレームからこの動きのキーを入れます"))}">${esc(T("人物に入れる"))}</button><button data-c="unisave" data-i="${i}" title="${esc(T("この動きを、動きのファイル(.ccamotion.json)に保存します"))}">💾</button>`
    : `<button data-c="uniobj" data-i="${i}" title="${esc(T("この FBX を 3D の物としてシーンに置きます(input/3d にコピーされます)"))}">${esc(T("置く"))}</button>`}</div>`).join("");
}
// 人型の動きを、人物の体に合わせて動き(cca-motion)にする。フレームごとに足(体のいちばん下)を床に着け、
// 元の動きで腰が床から離れている(跳ぶ・椅子に座る)ときだけ、その分を持ち上げる
function uniMotion(o, anim) {
  const n = o.node, J = n.userData.dj, hipY = n.userData.dm?.hipY || 0.9, keep = D.getRaw(n), base = { ...keep };
  delete base._hp;
  const m = U.animToMotion(anim, { fps: st.tl.fps || 30, base, height: hipY });
  try {
    for (const fr of m.frames) {
      D.setRaw(n, fr.raw, { reset: true });
      D.groundDoll(n, THREE);
      if (fr.rootY != null && J?.hips) { const lift = fr.rootY * hipY - J.hips.position.y; if (lift > hipY * 0.08) J.hips.position.y += lift; }
      fr.raw = D.getRaw(n);
      delete fr.rootY;
    }
  } finally { D.setRaw(n, keep, { reset: true }); n.updateMatrixWorld(true); }
  return m;
}
async function uniAnim(it) {
  if (!it.anim && it.file) it.anim = U.parseAnim(await (await fetch(ASSET_BASE + it.file.split("/").map(encodeURIComponent).join("/"))).text());
  return it.anim;
}
// 人型でない動き: 人物には表情として近い形で、取り込んだモデルにはそのまま(o.spec.ua に覚えて保存する)
async function uniApply(it, face, btn) {
  let a;
  try { a = await uniAnim(it); } catch { notify(T("動きのファイルを読めませんでした"), "error", btn); return; }
  const o = selObj();
  if (face) {
    const f = it.face || U.faceFromAnim(a);
    if (o?.kind !== "doll") { notify(T("先に人物を選んでください"), "info", btn); return; }
    if (!f) { notify(T("この動きには表情がありません"), "info", btn); return; }
    pushUndo();
    o.spec.face = { ...(o.spec.face || {}), ...f };
    refill(o); renderPerson(); autoKey?.(o); touch(); need();
    return;
  }
  if (o?.kind !== "file" && o?.kind !== "doll") { notify(T("先に、人物か Unity の素材から置いたモデルを選んでください"), "info", btn); return; }
  const s0 = U.animState(a), ua = JSON.parse(JSON.stringify(o.spec?.ua || { m: {}, v: {}, r: {} }));
  for (const [p, n, w] of s0.morph) ua.m[`${p}|${n}`] = Math.round(w * 10) / 1000;
  for (const [p, b] of s0.vis) ua.v[p] = b;
  for (const [p, e] of s0.rot) ua.r[p] = U.unityEulerQuat(e).map((x) => Math.round(x * 1e5) / 1e5);
  const hit = uaTargets(o, ua);
  // 人物は、同じ名前の形がないモデルでも、表情は近い形で当てる(星の目など)
  const f = o.kind === "doll" ? it.face || U.faceFromAnim(a) : null;
  if (!hit && !f) { notify(T("このモデルには、この動きで動かす部品がありません"), "info", btn); return; }
  pushUndo();
  o.spec = { ...(o.spec || {}), ua, ...(f ? { face: { ...(o.spec.face || {}), ...f } } : {}) };
  if (o.kind === "doll") { refill(o); renderPerson(); autoKey?.(o); } else applyUA(o);
  touch(); need();
}
const uaKey = (n) => String(n || "").replace(/[^\p{L}\p{N}_]/gu, "").toLowerCase();
// Unity の path(最後の名前)と同じ名前の物を探す(GLB に入れると "." などが消えるので、記号を除いて比べる)
function uaFind(o, path) {
  const want = uaKey(String(path).split("/").pop()), out = [];
  // 同じ名前が複数あると、読み込み時に "_2" などが付くので外して比べる(骨が皮ごとに複製されている FBX など)
  o.node.traverse((n) => { if (n !== o.node && (uaKey(n.name) === want || uaKey(String(n.name).replace(/_\d+$/, "")) === want)) out.push(n); });
  return out;
}
function uaTargets(o, ua) {
  let c = 0;
  for (const k of Object.keys(ua.m || {})) { const [p, nm] = k.split("|"); for (const n of uaFind(o, p)) n.traverse((m) => { if (m.morphTargetDictionary && Object.keys(m.morphTargetDictionary).some((x) => x.toLowerCase() === nm.toLowerCase())) c++; }); }
  for (const p of Object.keys(ua.v || {})) c += uaFind(o, p).length;
  for (const p of Object.keys(ua.r || {})) c += uaFind(o, p).filter((n) => !uaBody(o, n)).length;
  return c;
}
// 人物の体の骨(ポーズで動かす所)は、動きのファイルの回転で上書きしない
const uaBody = (o, n) => o.kind === "doll" && Object.values(o.node.userData.dj || {}).includes(n);
function applyUA(o) {
  if (o.kind !== "file" && o.kind !== "doll") return;
  const U0 = o.node.userData.ua0 ||= { m: new Map(), v: new Map(), r: new Map() };
  // 前に当てた分を元に戻してから当て直す(元に戻す・別の物に当てたとき用)
  for (const [m, idx] of U0.m) for (const i of idx) if (m.morphTargetInfluences) m.morphTargetInfluences[i] = 0;
  for (const [n, vis] of U0.v) n.visible = vis;
  for (const [n, q] of U0.r) n.quaternion.copy(q);
  U0.m.clear();
  const ua = o.spec?.ua;
  if (!ua) return;
  for (const [k, w] of Object.entries(ua.m || {})) {
    const [p, nm] = k.split("|");
    for (const n of uaFind(o, p)) n.traverse((m) => {
      const d = m.morphTargetDictionary;
      if (!d || !m.morphTargetInfluences) return;
      const key = Object.keys(d).find((x) => x.toLowerCase() === nm.toLowerCase());
      if (key == null) return;
      m.morphTargetInfluences[d[key]] = Math.max(0, Math.min(1, w));
      if (!U0.m.has(m)) U0.m.set(m, new Set());
      U0.m.get(m).add(d[key]);
    });
  }
  for (const [p, b] of Object.entries(ua.v || {})) for (const n of uaFind(o, p)) { if (!U0.v.has(n)) U0.v.set(n, n.visible); n.visible = b; }
  for (const [p, q] of Object.entries(ua.r || {})) for (const n of uaFind(o, p)) { if (uaBody(o, n)) continue; if (!U0.r.has(n)) U0.r.set(n, n.quaternion.clone()); n.quaternion.set(q[0], q[1], q[2], q[3]); }
}
async function uniUse(it, save, btn) {
  if (it.type !== "motion") return;
  if (!it.anim && it.file) { try { it.anim = U.parseAnim(await (await fetch(ASSET_BASE + it.file.split("/").map(encodeURIComponent).join("/"))).text()); } catch { notify(T("動きのファイルを読めませんでした"), "error", btn); return; } }
  const o = selObj();
  if (o?.kind !== "doll") { notify(T("先に人物を選んでください"), "info", btn); return; }
  const m = uniMotion(o, it.anim);
  if (save) { dlBlob(new Blob([JSON.stringify(m)], { type: "application/json" }), `${(it.anim.name || "motion").replace(/[\\/:*?"<>|]/g, "_")}.ccamotion.json`); return; }
  putMotion(o, m);
}
// FBX は、その場で読んで模様を貼り(Unity のマテリアルの指定を優先)、GLB にしてから input/3d に入れる
// (FBX の中に書かれた模様の名前と、Unity で実際に使う模様は違うことが多いため)
async function uniModel(it, btn) {
  busy(T("読み込み中です。動作が重くなります"));
  const made = [];
  try {
    const [{ FBXLoader }, { TGALoader }] = await Promise.all([import(LIBP + "FBXLoader.mjs"), import(LIBP + "TGALoader.mjs")]);
    const byName = new Map((it.tex || []).map((e) => [e.name.toLowerCase(), e])), byGuid = new Map((it.tex || []).filter((e) => e.guid).map((e) => [e.guid, e]));
    const blobUrl = (e) => { if (!e._url) { e._url = URL.createObjectURL(new Blob([e.data], { type: /\.png$/i.test(e.name) ? "image/png" : /\.jpe?g$/i.test(e.name) ? "image/jpeg" : "application/octet-stream" })); made.push(e); } return e._url; };
    const mgr = new THREE.LoadingManager();
    let started = false;
    const done = new Promise((r) => { mgr.onLoad = r; });
    mgr.onStart = () => { started = true; };
    mgr.addHandler(/\.tga$/i, new TGALoader(mgr));
    mgr.setURLModifier((u) => { if (/^(blob|data):/.test(u)) return u; const e = byName.get(decodeURIComponent(u.replace(/^.*[/\\]/, "")).toLowerCase()); return e ? blobUrl(e) : "data:,"; });
    const buf = it.ent.data.buffer.slice(it.ent.data.byteOffset, it.ent.data.byteOffset + it.ent.data.byteLength);
    const obj = new FBXLoader(mgr).parse(buf, "");
    if (started) await Promise.race([done, new Promise((r) => setTimeout(r, 30000))]);
    // Unity のマテリアル(FBX の .meta の割り当て → 同じ名前の .mat の順)で、模様と色を貼り直す
    const remap = U.fbxRemap(it.ent.meta || ""), matG = new Map((it.mats || []).map((m) => [m.guid, m])), matN = new Map((it.mats || []).map((m) => [m.name, m]));
    const texL = new THREE.TextureLoader(), texCache = new Map();
    const meshes = []; obj.traverse((n) => { if (n.isMesh) meshes.push(n); });
    for (const n of meshes) for (const m of [].concat(n.material)) {
      if (!m) continue;
      const um = matG.get(remap.get(m.name)) || matN.get(m.name), te = um?.tex && byGuid.get(um.tex);
      if (te) {
        if (!texCache.has(te)) texCache.set(te, /\.tga$/i.test(te.name) ? new TGALoader().loadAsync(blobUrl(te)) : texL.loadAsync(blobUrl(te)));
        const t = await texCache.get(te).catch(() => null);
        if (t) { t.colorSpace = THREE.SRGBColorSpace; m.map = t; m.color?.set(um.color ? new THREE.Color(...um.color) : 0xffffff); }
      }
      // 読めなかった模様は外す(GLB に書き出せないため)
      for (const k of ["map", "normalMap", "bumpMap", "specularMap", "emissiveMap", "alphaMap", "aoMap", "lightMap", "displacementMap"]) {
        const t = m[k];
        if (t && !(t.image && (t.image.width || t.image.data))) m[k] = null;
      }
      if (m.map) m.map.colorSpace = THREE.SRGBColorSpace;
      // Unity は FBX の中の光る色を使わない(光らせるのはマテリアル側)。そのままだと真っ白に光るので消す
      if (m.emissive) { m.emissive.set(0x000000); m.emissiveMap = null; }
      m.needsUpdate = true;
    }
    // 表情など(モーフ)は、GLB では全部の頂点の分を持つので大きくなる。動かない物を外し、それでも大きすぎるときは全部外す
    let est = 0, dropped = false;
    for (const n of meshes) {
      const ge = n.geometry, mp = ge.morphAttributes?.position;
      if (!mp?.length) continue;
      delete ge.morphAttributes.normal;
      ge.morphAttributes.position = mp.filter((a) => { if (it.used?.size && !it.used.has(String(a.name).toLowerCase())) return false; const v = a.array; for (let i = 0; i < v.length; i++) if (Math.abs(v[i]) > 1e-6) return true; return false; });
      n.updateMorphTargets();
      est += ge.morphAttributes.position.length * ge.attributes.position.count * 12;
    }
    if (est > 48e6) { for (const n of meshes) if (n.geometry.morphAttributes?.position?.length) { n.geometry.morphAttributes = {}; n.updateMorphTargets(); } dropped = true; }
    const glb = await new g.L.GLTFExporter().parseAsync(obj, { binary: true, animations: obj.animations || [] });
    if (dropped) notify(T("表情など(モーフ)が多くて大きすぎるため、形だけを読み込みます"), "info", btn);
    const fd = new FormData(); fd.append("file", new Blob([glb], { type: "model/gltf-binary" }), `${it.label.replace(/[\\/:*?"<>|]/g, "_")}.glb`);
    const r = await api.fetchApi("/cca_generator/model3d/upload", { method: "POST", body: fd });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) throw new Error(j.error || `${r.status}`);
    busy("");
    await placeValue(j.value, btn);
    await refreshFiles();
  } catch (e) { notify(`${T("読み込めませんでした")}: ${e.message}`, "error", btn); } finally {
    busy("");
    for (const e of made) { URL.revokeObjectURL(e._url); e._url = null; }
  }
}
async function importFiles(files, asObj = false) {
  const fs = [...files].filter((f) => LOAD_EXT.test(f.name) || /\.(bin|png|jpe?g|webp|mtl|tga)$/i.test(f.name));
  if (!fs.some((f) => LOAD_EXT.test(f.name))) { notify("GLB・glTF・OBJ・STL・VRM・FBX のファイルを選んでください", "error"); return; }
  busy(T("読み込み中です。動作が重くなります"));
  try {
    const vals = [];
    for (const f of fs) {
      const fd = new FormData(); fd.append("file", f, f.name);
      const r = await api.fetchApi("/cca_generator/model3d/upload", { method: "POST", body: fd });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) throw new Error(j.error || `${r.status}`);
      if (LOAD_EXT.test(j.filename)) vals.push(j.value);
    }
    busy("");
    for (const v of vals) await placeValue(v, null, asObj);
    await refreshFiles();
  } catch (e) { notify(`${T("読み込めませんでした")}: ${e.message}`, "error"); } finally { busy(""); }
}

// ---------------------------------------------------------------- サムネイル
const thumbs = new Map();
let thumbQ = [], thumbBusy = false, thumbIO = null;
function thumbR() {
  if (!g.ts) {
    g.ts = new THREE.Scene(); g.ts.add(new THREE.HemisphereLight(0xffffff, 0x777777, 1.6)); const d = new THREE.DirectionalLight(0xffffff, 2), d2 = new THREE.DirectionalLight(0xffffff, 0); d.position.set(2, 4, 3); g.ts.add(d, d2);
    g.tcam = new THREE.PerspectiveCamera(30, 1, 0.01, 200);
  }
  const r = shotRenderer(); r.setSize(128, 128); return r;
}
function snapThumb(obj, view = [0.55, 0.32]) {
  const r = thumbR();
  g.ts.add(obj);
  const b = boxNode(obj), s = b.getBoundingSphere(new THREE.Sphere()), d = (s.radius / Math.sin(15 * D2R)) * 1.02;
  g.tcam.position.set(s.center.x + Math.sin(view[0]) * Math.cos(view[1]) * d, s.center.y + Math.sin(view[1]) * d, s.center.z + Math.cos(view[0]) * Math.cos(view[1]) * d);
  g.tcam.lookAt(s.center);
  r.setClearColor(0x000000, 0);
  r.render(g.ts, g.tcam);
  g.ts.remove(obj);
  return r.domElement.toDataURL("image/png");
}
// 人物のアイコンは、いちばん軽い素の VRM から作る
async function rawThumb(k) {
  thumbR();
  const d = await D.loadRawModel(THREE, k);
  try { return snapThumb(d, [0.25, 0.08]); } finally { D.disposeTree(d); }
}
function thumbDoll(slot, color, items) {
  const sp = D.dollDefaults(slot === "B" ? "m" : "f"); sp.skin = color; sp.look = "mono";
  // 持ち物の付いたポーズは、その時だけの人物で撮る(撮ったら消す)
  if (items?.length) { sp.acc = items.map((x) => ({ ...x })); const d = D.buildDoll(THREE, sp); d.userData.tmp = true; return d; }
  g.tdoll ||= {};
  return (g.tdoll[slot + color] ||= D.buildDoll(THREE, sp));
}
function makeThumb3d(key) {
  const [kind, id] = key.split(":");
  if (kind === "lib") { if (!libGlbReady(id)) return ""; const o = buildLib(THREE, id); const u = snapThumb(o); D.disposeTree(o); return u; }
  if (kind === "p1") {
    const it = D.POSE_MAP.get(id) || customPoses().find((x) => x.id === id);
    const d = thumbDoll("A", g.col.dollA, it.p?.it);
    d.position.set(0, 0, 0); d.quaternion.identity();
    D.applyPose(d, it.raw ? { raw: it.raw } : it.p, THREE);
    const u = snapThumb(d, [0.45, 0.2]);
    if (d.userData.tmp) D.disposeTree(d);
    return u;
  }
  if (kind === "p2") {
    const it = D.POSES2.find((x) => x[0] === id), pb = D.pairPoseB(it), a = thumbDoll("A", g.col.dollA, it[2].it), b = thumbDoll("B", g.col.dollB, pb.it), grp = new THREE.Group();
    a.position.set(0, 0, 0); a.quaternion.identity();
    D.applyPose(a, it[2], THREE); D.applyPose(b, pb, THREE);
    const [ox, oz, ory = 0, oy = 0] = it[4];
    b.position.set(ox, 0, oz); b.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), ory * D2R);
    if (oy) b.userData.dj.hips.position.y += oy;
    grp.add(a, b);
    grp.updateMatrixWorld(true);
    D.solvePair(THREE, a, b, id);
    const u = snapThumb(grp, [0.7, 0.3]);
    grp.remove(a, b);
    for (const d of [a, b]) if (d.userData.tmp) D.disposeTree(d);
    return u;
  }
  return "";
}
// モデルのファイルの版(更新日時と大きさ)。アイコンの保存名に入れて、変わったモデルのアイコンだけ作り直す(開くたびに確かめ直す)
const fileVer = new Map();
function modelFileUrl(k) {
  const m = [...D.MODELS, ...D.PARTS_MODELS].find((x) => x[0] === k);
  if (m) return new URL(`../../cca_generator/${m[3]}`, import.meta.url).href;
  if (String(k).startsWith("asset:")) return ASSET_BASE + String(k).slice(6).split("/").map(encodeURIComponent).join("/");
  try { return valueUrl(k).url; } catch { return ""; }
}
function verOf(k) {
  if (!fileVer.has(k)) {
    const u = modelFileUrl(k);
    fileVer.set(k, !u ? Promise.resolve("") : fetch(u, { method: "HEAD", cache: "no-store" }).then((r) => (r.ok ? `${r.headers.get("last-modified") || ""}|${r.headers.get("content-length") || ""}` : "")).catch(() => ""));
  }
  return fileVer.get(k);
}
// アイコンが使うモデル: 人物は自分のファイル、ポーズは 1 人目・2 人目の人形(女性・男性の標準のモデル)
async function thumbVer(th) {
  if (th.startsWith("vm:")) return verOf(th.slice(3));
  if (th.startsWith("p1:") || th.startsWith("p2:")) return (await Promise.all([D.dollDefaults("f").model, D.dollDefaults("m").model].map(verOf))).join("/");
  return "";
}
function thumbWait(img, on) {
  const b = img.parentElement;
  if (!b) return;
  if (on) b.dataset.ld = T("読み込み中…"); else delete b.dataset.ld;
}
function observeThumbs(root) {
  thumbIO ||= new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) { thumbIO.unobserve(e.target); thumbQ.push(e.target); }
    pumpThumbs();
  }, { root: null, rootMargin: "120px" });
  for (const img of root.querySelectorAll("img[data-th]")) {
    if (!showThumbs() && img.closest('[data-sec="add"]')) continue;
    const k = `${img.dataset.th}|${g.col.dollA}|${g.col.dollB}`, t = thumbs.get(k);
    if (t && t.ok) img.src = t.url; else { thumbWait(img, true); thumbIO.observe(img); }
  }
}
// アイコンの保存場所の名前(16 桁の 16 進)
function thumbKey(s) { let h1 = 0x811c9dc5, h2 = 0x01000193; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619); h2 = Math.imul(h2 ^ c, 2246822519); } return (h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0"); }
async function thumbLoad(ck) {
  try { const r = await api.fetchApi(`/cca_generator/thumb3d?k=${ck}`, { cache: "no-store" }); if (!r.ok) return ""; return URL.createObjectURL(await r.blob()); } catch { return ""; }
}
function thumbSave(ck, dataUrl) {
  fetch(dataUrl).then((r) => r.blob()).then((b) => { const fd = new FormData(); fd.append("k", ck); fd.append("file", b, "t.png"); return api.fetchApi("/cca_generator/thumb3d", { method: "POST", body: fd }); }).catch(() => {});
}
async function pumpThumbs() {
  if (thumbBusy) return;
  thumbBusy = true;
  try {
    while (thumbQ.length) {
      const img = thumbQ.shift();
      if (!img.isConnected) continue;
      const k = `${img.dataset.th}|${g.col.dollA}|${g.col.dollB}`, ver = await thumbVer(img.dataset.th);
      if (thumbs.get(k)?.ver !== ver) thumbs.delete(k);
      if (!thumbs.has(k)) {
        // ユーザーのフォルダに保存したアイコンがあれば使い、なければ作って保存する(保存名にモデルのファイルの版を入れる)
        // CCA のシーン用のモデル(3d_ccapack/other)を入れる前と後で、サムネイルを分けて保存する(入れたあとに古いものが出ないように)
        const ck = thumbKey((k.startsWith("lib:") && LIB_GLB_IDS.has(k.slice(4).split("|")[0]) ? (apkHas("ccaother") ? "glb1|" : "glb0|") + k : k) + (ver ? "|" + ver : ""));
        let url = await thumbLoad(ck);
        let failed = false;
        if (!url) { try { if (img.dataset.th.startsWith("lib:")) await ensureLibGlb(img.dataset.th.slice(4)); url = img.dataset.th.startsWith("vm:") ? await rawThumb(img.dataset.th.slice(3)) : makeThumb3d(img.dataset.th); } catch (e) { console.warn("[CCA 3D]", img.dataset.th, e); url = ""; failed = true; } if (url) thumbSave(ck, url); }
        // まだ作れなかった(モデルを読み込む前)ときは覚えない。読み込んだあとに作り直す
        if (!url) { if (failed && img.parentElement) img.parentElement.dataset.ld = T("読み込めませんでした"); continue; }
        thumbs.set(k, { url, ver, ok: true });
      }
      img.src = thumbs.get(k).url; thumbWait(img, false);
      // 1 つ作るごとに少し待って、ほかの操作が止まらないようにする
      await sleep(30);
    }
  } finally { thumbBusy = false; }
}

// ---------------------------------------------------------------- 右側の表示
function renderSide() {
  if (!ui) return;
  ui.classList.toggle("pro", st.mode === "pro");
  for (const b of $$("[data-mode]")) b.classList.toggle("on", b.dataset.mode === st.mode);
  for (const b of $$("[data-at]")) b.classList.toggle("on", b.dataset.at === st.atab);
  for (const p of $$("[data-ap]")) p.hidden = p.dataset.ap !== st.atab;
  if (st.out.what === "video" && $('[data-ow="video"]')?.hidden) st.out.what = "image"; // 動画を作る機能を隠している間は、画像にする
  const ow = st.out.what || "image", okey = ow === "image" ? "image:" + (st.out.kind === "pose" ? "pose" : "image") : ow;
  for (const b of $$("[data-ow]")) b.classList.toggle("on", b.dataset.ow === ow);
  for (const b of $$("[data-ok]")) b.classList.toggle("on", b.dataset.ok === st.out.kind);
  for (const b of $$('[data-sec="out"] [data-for]')) b.style.display = b.dataset.for.split(" ").includes(okey) ? "" : "none";
  $('[data-c="ohands"]').hidden = st.out.kind !== "pose" || (ow !== "image" && ow !== "video");
  g.opDirty = true;
  $('[data-c="obgc"]').hidden = st.out.bg !== "color";
  fwSync();
  // たたんである欄は中身を作らない(開いたときに作る)
  const op = (k) => !$(`.side > [data-sec="${k}"]`)?.classList.contains("sec-folded");
  if (op("add")) renderLayers();
  if (op("obj")) renderObj(); else if (op("camera")) renderLtObj();
  if (op("fix")) renderFix();
  if (op("proj")) renderProj();
  if (op("rig")) renderRig();
  if (op("npr")) renderNpr();
  if (op("person")) renderPerson0();
  if (op("look")) renderLook();
  if (op("sway") || st.sway?.open || st.colw?.open) renderSwayP();
  if (op("path")) renderToyFx();
  if (op("pose")) renderPoseP(); else renderOpsP();
  if (op("mesh") || st.edit) renderMesh();
  if (op("path")) renderPathP();
  showHandles();
  refreshHd();
}
function renderLayers() {
  const box = $('[data-c="layers"]');
  const rows = [];
  const walk = (list, child) => {
    for (const o of list) {
      rows.push(`<div class="ly${o.id === st.sel || st.msel?.has(o.id) ? " sel" : ""}${o.hidden ? " hid" : ""}${child ? " child" : ""}" data-id="${o.id}">
        <span>${PART_ICON[o.kind] || "🧊"}</span><span class="ln" title="${esc(T("ダブルクリックで名前を変えます"))}">${o.group ? "▣ " : ""}${esc(o.name)}${o.hidden ? ` <span class="sub">${esc(T("(非表示)"))}</span>` : ""}${o.parent ? ` <span class="sub">(${esc(T(D.JOINT_LABEL[o.parent.joint] || ""))})</span>` : ""}</span>
        <button data-ly="vis" title="${esc(T("表示・非表示"))}">${o.hidden ? "🚫" : "👁"}</button><button data-ly="lock" title="${esc(T("ロック(動かせないようにする)"))}">${o.locked ? "🔒" : "🔓"}</button><button data-ly="del" title="${esc(T("削除"))}">🗑</button></div>`);
      walk(st.objs.filter((x) => x.parent?.id === o.id), true);
    }
  };
  walk(st.objs.filter((o) => !o.parent || !byId(o.parent.id)), false);
  box.innerHTML = rows.join("") || `<div class="note">${esc(T("まだ何もありません"))}</div>`;
  $('[data-c="name"]').textContent = "";
}
function vec3(k, label, v, step = 0.01) {
  return `<h5>${label}</h5><div class="g3">${["X", "Y", "Z"].map((a, i) => `<label>${a}<input type="number" data-k="${k}${i}" step="${step}" value="${r2(v[i], 3)}"></label>`).join("")}</div>`;
}
// 選んだ照明の設定(カメラ・照明の欄)。照明器具(スタンドライト・街灯など)もここで光らせる
function renderLtObj() {
  const box = $('[data-c="ltobj"]');
  if (!box) return;
  const o = selObj(), def = o?.kind === "lib" && LIGHT_DEF[o.libId];
  if (!def) { box.innerHTML = `<div class="note">${esc(T("置いた照明を選ぶと、ここで明るさ・色・広がりを変えられます。夜は「カメラ・照明」の「🌙 夜(月明かり)」で暗くしてから置くと分かりやすいです"))}</div>`; return; }
  const L = { ...lightDefaults(o.libId), on: false, ...(o.spec?.lt || {}) }, spot = (L.type || def.type) === "spot", iMax = lightMax(o.libId, L.type || def.type);
  box.innerHTML = `<h5>${esc(T("選んだ照明"))}: ${esc(o.name)}</h5>${ck("ol.on", T("光らせる"), !!o.spec?.lt && L.on !== false)}
    ${def.mark ? fl("光の形", sel("ol.type", [["point", T("全方位(電球)")], ["spot", T("スポット(下に向けて照らす)")]], L.type || def.type)) : ""}
    ${fl("光の色", col("ol.c", L.c))}${rg("ol.i", "明るさ", 0, iMax, iMax > 5 ? 0.5 : 0.01, Math.min(L.i, iMax), "数値が大きいほど明るくなります。離れるほど暗くなるので、高い所の照明は大きめにします")}
    ${rg("ol.d", "届く距離", 0, 60, 0.5, L.d || 0, "0 はどこまでも届きます(だんだん暗くなります)。数値にすると、その距離で光が消えます")}
    ${spot ? rg("ol.a", "広がり(角度)", 5, 170, 1, L.a, "スポットの光の広がりです。物を回すと、照らす向きが変わります") + rg("ol.soft", "ふちのぼかし", 0, 1, 0.05, L.soft) : ""}
    ${ck("ol.sh", T("影を付ける(重くなります)"), !!L.sh)}`;
  enhanceNotes(box);
}
// パーツごとの位置・角度・大きさ(人物の「パーツ」で、行をクリックして調整する)
const PC_TIP = { ch: "色みを回します。0 が元の色です", cs: "色の鮮やかさです。1 が元、0 で白黒になります", cv: "明るさです。1 が元の明るさです", cc: "明るい所と暗い所の差です。1 が元のままです" };
const PT_KEYS = [["px", "左右の位置", -0.3, 0.3, 0.001, 0], ["py", "上下の位置", -0.3, 0.3, 0.001, 0], ["pz", "前後の位置", -0.3, 0.3, 0.001, 0],
  ["rx", "X 軸(前後に倒す)", -180, 180, 1, 0], ["ry", "Y 軸(左右に向ける)", -180, 180, 1, 0], ["rz", "Z 軸(横に傾ける)", -180, 180, 1, 0],
  ["sc", "大きさ", 0.1, 4, 0.01, 1], ["sx", "幅(太さ)", 0.1, 4, 0.01, 1], ["sy", "高さ(長さ)", 0.1, 4, 0.01, 1], ["sz", "奥行き", 0.1, 4, 0.01, 1]];
function fwPlace() {
  const vp = $('[data-c="vp"]')?.getBoundingClientRect(); if (!vp) return;
  const def = { obj: [vp.right - 372, vp.top + 48], part: [vp.left + 12, vp.top + 48], sway: [vp.left + 12, vp.top + 48], col: [vp.left + 12, vp.top + 48] };
  for (const el of $$("[data-fwk]")) {
    if (!el.classList.contains("fw") && !el.classList.contains("fwpart")) continue;
    const k = el.dataset.fwk, p = lsGet("fw." + k, null), both = k === "col" && ui.querySelector('section.fwpart[data-fwk="sway"]')?.getClientRects().length && vp.width > 820; /* 2 つとも開いているときは、重ならないように右端へ置く */
    const [x, y] = p ? [p.x, p.y] : both ? [vp.right - 402, vp.top + 48] : def[k] || [vp.left + 12, vp.top + 48];
    el.style.left = Math.max(0, Math.min(innerWidth - 120, x)) + "px"; el.style.top = Math.max(0, Math.min(innerHeight - 60, y)) + "px";
    const sz = lsGet("fw." + k + ".size", null); if (sz?.w) { el.style.width = sz.w + "px"; el.style.height = sz.h + "px"; el.style.maxHeight = "none"; }
  }
}
function fwSync() {
  const o = selObj();
  for (const [k, on] of [["obj", false]]) {
    const el = $(`[data-sec="${k}"]`); if (!el) continue;
    el.dataset.fwk = k; el.classList.toggle("fw", on);
    if (on) el.classList.remove("sec-folded"); else { el.style.left = el.style.top = ""; }
  }
  fwPlace();
}
function fwSetup(ui) {
  let drag = null, rs = null;
  const EDGE = 6, edgeOf = (w, e) => { const r = w.getBoundingClientRect(), l = e.clientX - r.left < EDGE, rt = r.right - e.clientX < EDGE, t = e.clientY - r.top < EDGE, b = r.bottom - e.clientY < EDGE; return (l || rt || t || b) ? { l, r: rt, t, b } : null; };
  const curOf = (ed) => (!ed ? "" : (ed.l && ed.t) || (ed.r && ed.b) ? "nwse-resize" : (ed.r && ed.t) || (ed.l && ed.b) ? "nesw-resize" : ed.l || ed.r ? "ew-resize" : "ns-resize");
  ui.addEventListener("pointerdown", (e) => {
    const w = e.target.closest("section.fwpart"); if (!w || e.button !== 0) return;
    const ed = edgeOf(w, e); if (!ed) return;
    const r = w.getBoundingClientRect(); rs = { w, ed, r, x: e.clientX, y: e.clientY };
    w.setPointerCapture?.(e.pointerId); e.preventDefault(); e.stopPropagation();
  }, true);
  ui.addEventListener("pointermove", (e) => {
    if (rs) {
      const { w, ed, r } = rs, dx = e.clientX - rs.x, dy = e.clientY - rs.y, MINW = 240, MINH = 120;
      let L = r.left, T0 = r.top, W = r.width, H = r.height;
      if (ed.r) W = Math.max(MINW, r.width + dx); if (ed.b) H = Math.max(MINH, r.height + dy);
      if (ed.l) { W = Math.max(MINW, r.width - dx); L = r.right - W; } if (ed.t) { H = Math.max(MINH, r.height - dy); T0 = r.bottom - H; }
      Object.assign(w.style, { left: L + "px", top: T0 + "px", width: W + "px", height: H + "px", maxHeight: "none" });
      return;
    }
    if (drag) return;
    const w = e.target.closest?.("section.fwpart"); if (w) w.style.cursor = curOf(edgeOf(w, e));
  }, true);
  ui.addEventListener("pointerup", () => { if (!rs) return; const w = rs.w; lsSet("fw." + w.dataset.fwk, { x: parseFloat(w.style.left), y: parseFloat(w.style.top) }); lsSet("fw." + w.dataset.fwk + ".size", { w: parseFloat(w.style.width), h: parseFloat(w.style.height) }); rs = null; }, true);
  ui.addEventListener("pointerdown", (e) => {
    const h = e.target.closest("h4"), w = h?.parentElement;
    if (!w || e.button !== 0 || !(w.classList.contains("fw") || w.classList.contains("fwpart")) || e.target.closest("button,input,select,textarea,label,a")) return;
    const r = w.getBoundingClientRect(); drag = { w, dx: e.clientX - r.left, dy: e.clientY - r.top, moved: false };
    h.setPointerCapture?.(e.pointerId); e.preventDefault();
  }, true);
  ui.addEventListener("pointermove", (e) => {
    if (!drag) return; drag.moved = true;
    drag.w.style.left = Math.max(0, Math.min(innerWidth - 120, e.clientX - drag.dx)) + "px"; drag.w.style.top = Math.max(0, Math.min(innerHeight - 40, e.clientY - drag.dy)) + "px";
  }, true);
  ui.addEventListener("pointerup", () => { if (!drag) return; if (drag.moved) lsSet("fw." + drag.w.dataset.fwk, { x: parseFloat(drag.w.style.left), y: parseFloat(drag.w.style.top) }); drag = null; }, true);
  ui.addEventListener("click", (e) => { const h = e.target.closest("h4"), w = h?.parentElement; if (w && (w.classList.contains("fw") || w.classList.contains("fwpart")) && !e.target.closest("button,input,select,textarea,label,a")) e.stopImmediatePropagation(); }, true);
  const drop = () => { drag = rs = null; };
  ui.addEventListener("pointercancel", drop, true);
  ui.addEventListener("pointermove", (e) => { if ((drag || rs) && !e.buttons) drop(); }, true);
  addEventListener("resize", () => fwPlace());
}
const ACC_PAIR = new Set(["catears", "dogears", "foxears", "bunnyears", "lopears", "horns", "bunballs"]);
function renderObj() {
  renderLtObj();
  fwSync();
  const box = $('[data-c="objp"]'), o = selObj();
  if (!o) { box.innerHTML = `<div class="note">${esc(T("画面の物をクリックするか、「シーン」の一覧から選びます"))}</div>`; return; }
  const n = o.node, e = new THREE.Euler().setFromQuaternion(n.quaternion, "YXZ");
  const dolls = st.objs.filter((x) => x.kind === "doll" && x !== o);
  let h = `${fl("名前", `<input type="text" data-k="o.name" value="${esc(o.name)}">`)}
    <div class="row" style="margin-top:6px"><button data-tool="translate" title="動かす(G)">✥ 動かす</button><button data-tool="rotate" title="回す(R)">⟳ 回す</button><button data-tool="scale" title="大きさ(S)">⤢ 大きさ</button></div>
    ${st.tool === "rotate" ? vec3("o.r", "回転(度)", [e.x * R2D, e.y * R2D, e.z * R2D], 1) : st.tool === "scale" ? rg("o.s", "大きさ", 0.01, 10, 0.01, r2(n.scale.x, 3)) : vec3("o.p", "位置(m)", n.position.toArray())}
    <div class="row" style="margin-top:6px"><button data-c="ground" title="いちばん下を床(高さ 0)に合わせます">床に置く</button><button data-c="resetrot">回転をリセット</button><button data-c="resetscale">大きさをリセット</button></div>`;
  // 人物の関節を選んでいるときは、ここでも角度を数値で入れられるようにする(「ポーズ」の「関節」と同じ値)
  // 選んでいる道具(動かす・回す・大きさ)の数値だけを出す。関節の角度は「回す」のとき
  const dj = st.tool === "rotate" && o.kind === "doll" && st.joint && !/^[sxp]:/.test(st.joint) ? o.node.userData.dj?.[st.joint] : null;
  if (dj) h += `<h5>${esc(T("関節"))}: ${esc(D.JOINT_LABEL[st.joint] || jointLabel(st.joint))}</h5>${rg("j.0", "X 軸", -180, 180, 1, r2(dj.rotation.x * R2D, 1)) + rg("j.1", "Y 軸", -180, 180, 1, r2(dj.rotation.y * R2D, 1)) + rg("j.2", "Z 軸", -180, 180, 1, r2(dj.rotation.z * R2D, 1))}
    <div class="row" style="margin-top:6px"><button data-c="jreset">この関節をリセット</button></div>`;
  const PL = partsList(o);
  if (PL.length) {
    const bone = PL[0][1].isBone, pn = st.joint?.startsWith("p:") ? partNode(o, st.joint.slice(2)) : null, nm = bone ? "関節" : "部品";
    h += `<h5>${nm}</h5>${fl(nm, sel("psel", [["", bone ? "(関節を選ぶ)" : "(部品を選ぶ)"], ...numbered(PL.map(([p, n], i) => ["p:" + p, partLabel(n, i)]))], st.joint || ""))}
      ${pn ? rg("pj.0", "X 軸", -180, 180, 1, r2(pn.rotation.x * R2D, 1)) + rg("pj.1", "Y 軸", -180, 180, 1, r2(pn.rotation.y * R2D, 1)) + rg("pj.2", "Z 軸", -180, 180, 1, r2(pn.rotation.z * R2D, 1))
        + vec3("pjp.", T("位置(部品の親から見た位置)"), pn.position.toArray(), 0.001) + rg("pjs", "大きさ", 0.01, 10, 0.01, r2(pn.scale.x / (pn.userData.rest?.[7] || 1), 3)) : ""}
      <div class="row" style="margin-top:6px"><button data-c="pjreset"${pn ? "" : " disabled"}>${bone ? "この関節をリセット" : "この部品をリセット"}</button><button data-c="pjall">すべてリセット</button></div>
      <div class="row" style="margin-top:4px"><button data-c="pgroup"${st.joint?.startsWith("p:") && st.pjs?.size ? "" : " disabled"}>選んだ部品をグループにする</button><button data-c="pungroup"${st.joint?.startsWith("p:") && (o.pg || []).some((g0) => g0.includes(st.joint.slice(2))) ? "" : " disabled"}>グループを解く</button></div>
      <div class="note">画面の黄色い点をクリックして選び、出てくる輪や矢印をドラッグして動かします。</div>
      <div class="note">${esc(T("Shift+クリックで部品を足して選べます(いま {0} 個)。グループにした部品は、どれか 1 つをクリックするとまとめて選ばれ、一緒に動きます。", (st.pjs?.size || 0) + (st.joint?.startsWith("p:") ? 1 : 0)))}</div>`;
  }
  const CL = clipsOf(o), hasB = o.kind === "doll" || (() => { let b = false; o.node.traverse((n) => { if (n.isBone) b = true; }); return b; })(), XS = hasB ? clipSources(o) : [];
  if (CL.length || XS.length) {
    const cur = o.anim?.clip ? (foreign(o) ? JSON.stringify([o.anim.src, o.anim.clip]) : o.anim.clip) : "";
    const opt = (v, l) => `<option value="${esc(v)}"${v === cur ? " selected" : ""}>${esc(l)}</option>`;
    const anSel = `<select data-k="an.clip">${opt("", T("なし(止める)"))}${CL.map((c) => opt(c.name, clipLabel(c.name))).join("")}${XS.map(([v, n, cl, rg]) => `<optgroup class="${rg ? "rg-" + rg : ""}" label="${esc(T(rg === "h" ? "{0} の動き(人物)" : rg === "a" ? "{0} の動き(動物・そのほか)" : "{0} の動き", n))}">${cl.map((c) => opt(JSON.stringify([v, c]), clipLabel(c)).replace("<option", `<option class="${rg ? "rg-" + rg : ""}"`)).join("")}</optgroup>`).join("")}</select>`;
    // (非表示)選んだ物の「動き」「速さ」: 使うときは、下の /* と */ をはずす
    /*
    h += `<h5>動き</h5>${fl("動き", anSel)}
      ${rg("an.speed", "速さ", 0.1, 3, 0.05, r2(o.anim?.speed ?? 1, 2))}
      <div class="note">このファイルに入っている動きに加えて、ほかのファイルの動きも使えます(骨の名前から体の部分を合わせて移します。作りの違う骨には合わないことがあります)。タイムラインを使うときは、そのフレームの時間の姿勢になります。動きを選んでいる間は、関節を手で動かしても動きのほうが優先されます。</div>`;
    */
  }
  if (o.kind !== "doll") h += physHtml(o) + pressHtml(o);
  if (o.kind !== "doll" && dolls.length) {
    h += `<h5>人物に持たせる・付ける</h5><div class="row"><select data-c="attdoll">${dolls.map((d) => `<option value="${d.id}"${o.parent?.id === d.id ? " selected" : ""}>${esc(d.name)}</option>`).join("")}</select>
      <select data-c="attjoint">${[["handR", "右手"], ["handL", "左手"], ["head", "頭"], ["chest", "胸"], ["hips", "腰"], ["foreR", "右の前腕"], ["foreL", "左の前腕"], ["footR", "右足"], ["footL", "左足"]].map(([k, l]) => `<option value="${k}"${o.parent?.joint === k ? " selected" : ""}>${esc(T(l))}</option>`).join("")}</select></div>
      <div class="row"><button data-c="attach" title="選んだ人物の関節に付けます。ポーズを変えても一緒に動きます">付ける</button><button data-c="detach"${o.parent ? "" : " disabled"}>外す</button></div>`;
  }
  if (o.kind === "path") {
    const P = o.path;
    h += `<h5>パスの形</h5>${fl("形", sel("pa.type", [["tube", "管(ホース)"], ["rope", "縄"], ["ribbon", "帯"], ["lathe", "回転体(つぼ・柱など)"]], P.type))}
      ${rg("pa.r", "太さ・幅", 0.001, 1, 0.001, P.r)}${rg("pa.seg", "なめらかさ", 4, 64, 1, P.seg)}${ck("pa.closed", "輪にする(始めと終わりをつなぐ)", P.closed)}`;
  }
  if (o.kind !== "doll") {
    const parts = [...partsOf(o).entries()], p = o.matp || {};
    const TX = p.tex || {}, matA = (st.assets?.items || []).filter((x) => x.kind === "mat"), hasTex = parts.some(([, list]) => list.some((m) => m.map || m.userData.map0 || TX[m.name || T("本体")]));
    h += `<h5>色・質感</h5>${parts.slice(0, 24).map(([k, list]) => (list[0].color ? fl(esc(T(k)), col(`m.${k}`, o.mats[k] || list[0].userData.c0 || "#" + list[0].color.getHexString())) : "")
        + fl(T("{0} の模様", T(k)), sel(`mt.${k}`, [["", T("元の模様")], ["none", T("模様なし")], ...matA.map((x) => ["mat:" + x.file, T("素材: {0}", x.name)]), ...(String(TX[k] || "").startsWith("data:") ? [["img", T("選んだ画像")]] : []), ["pick", T("画像を選ぶ…")]], String(TX[k] || "").startsWith("data:") ? "img" : TX[k] || ""))).join("")}
      ${hasTex ? rg("mp.rep", "模様の繰り返し", 0.1, 20, 0.1, r2(p.rep ?? 1, 2), "選んだ画像・素材の模様を、何回くり返して貼るかです(元の模様には効きません)") : ""}
      ${rg("mp.r", "ざらざら", 0, 1, 0.01, r2(p.r ?? parts[0]?.[1][0].userData.r0 ?? 0.7, 2), "0 でつるつる、1 でざらざら")}${rg("mp.m", "金属っぽさ", 0, 1, 0.01, r2(p.m ?? parts[0]?.[1][0].userData.m0 ?? 0, 2))}${rg("mp.a", "不透明度", 0.05, 1, 0.01, r2(p.a ?? 1, 2))}
      <div class="row" style="margin-top:4px"><button data-c="matreset">色を元に戻す</button>${o.kind !== "path" ? `<button data-c="texobj" title="${esc(T("この 3D の絵を、テクスチャの画面で塗って直します"))}">🎨 ${esc(T("テクスチャを塗る"))}</button>` : ""}</div>`;
  }
  if (o.kind === "doll" && o.node.userData.vm) h += `<div class="row" style="margin-top:6px">${ck("d.cons", T("骨の連動"), o.spec.cons !== false, T("モデルに入っている、骨の回転をほかの骨に伝える設定(VRM 1.0)を使います"))}</div><div class="note">${esc(T("表情で変わる色・模様の位置は、表情を選ぶと一緒に変わります"))}</div>`;
  if (o.kind === "file" || o.kind === "lib" || o.kind === "mesh") h += `<h5>形</h5><div class="row"><button data-c="shapeedit" title="点を選んで動かして、形を変えます(Tab で編集を終わります)"${st.edit ? " disabled" : ""}>✎ 形を編集する</button></div>`;
  if (o.kind === "doll") h += `<h5>${esc(T("形・テクスチャ"))}</h5><div class="row"><button data-c="shapeedit" title="${esc(T("骨・ポーズ・服の設定はそのままで、点を動かしたりブラシでなぞったりして形を変えます(Tab で編集を終わります)"))}"${st.edit ? " disabled" : ""}>✎ ${esc(T("形を編集する"))}</button><button data-c="texobj" title="${esc(T("この 3D の絵を、テクスチャの画面で塗って直します"))}">🎨 ${esc(T("テクスチャを塗る"))}</button></div><div class="note">${esc(T("骨とポーズは残ります。アニメ調(NPR)も、骨を入れたまま使えます。"))}</div>`;
  setBox(box, h);
  for (const b of box.querySelectorAll("[data-tool]")) b.classList.toggle("on", b.dataset.tool === st.tool);
}
function syncObjVals() {
  const o = selObj();
  if (!o || !ui) return;
  const n = o.node, e = new THREE.Euler().setFromQuaternion(n.quaternion, "YXZ"), vals = { "o.p": n.position.toArray(), "o.r": [e.x * R2D, e.y * R2D, e.z * R2D] };
  for (const [k, v] of Object.entries(vals)) v.forEach((x, i) => { const el = $(`[data-k="${k}${i}"]`); if (el && document.activeElement !== el) el.value = r2(x, k === "o.r" ? 1 : 3); });
  for (const el of $$('[data-k="o.s"]')) if (document.activeElement !== el) el.value = r2(n.scale.x, 3);
  syncJoint();
}
// 人物
const BODY = [["shoulder", "肩幅", 0.6, 1.6], ["bust", "バスト", 0.3, 5], ["torso", "胴の長さ", 0.5, 1.5], ["hipW", "腰まわり", -1, 1], ["armLen", "腕の長さ", 0.5, 1.6], ["legLen", "脚の長さ", 0.5, 1.6], ["neck", "首の長さ", 0.5, 1.6],
  ["head", "頭の大きさ", 0.5, 1.6], ["headW", "頭の幅", 0.7, 1.4], ["neckT", "首の太さ(横)", 0.5, 1.8], ["neckD", "首の太さ(前後)", 0.5, 1.8], ["neckSp", "首の付け根の広がり", -1, 1], ["clav", "鎖骨を低く", -1, 1], ["gBody", "体の男女(マイナスで女性的、プラスで男性的)", -1, 1], ["adam", "のど仏", 0, 1], ["hand", "手の大きさ", 0.5, 1.6], ["handT", "手の細さ・太さ", 0.6, 1.4], ["finger", "指の太さ", 0.5, 1.8], ["foot", "足の大きさ", 0.5, 1.6], ["round", "顔の丸み", 0, 1.5], ["thick", "手足・胴の太さ", -0.3, 1], ["armT", "腕の太さ", -0.6, 1.5], ["legT", "脚の太さ", -0.6, 1.5], ["bodyT", "胴の太さ", -0.6, 1.5]];
// 体型のひな形(ちび): ドールの素体のような体型
const BODY_PRESETS = { doll: { head: 0.82, legLen: 1.5, armLen: 1.3, torso: 1.2, neck: 1.3, bodyT: -0.05, legT: 0.15, armT: 0.05, waist: 0.6, baseBelly: -0.4, baseButt: 0.3, bust: 1.5, bumps: 0.4 } };
// ちび(ケモ耳)の体の形: 0 が標準の形。数値を上げると大きく、下げると小さくなる
const BASE_BODY = [["baseEar", "耳の大きさ", "0 が標準の耳です。数値を上げると大きく、下げると小さくなります"], ["baseBelly", "お腹のふくらみ", "0 が標準です。数値を上げるとお腹がふくらみます"],
  ["baseButt", "お尻の大きさ", "0 が標準です。数値を上げるとお尻が大きくなります"], ["waist", "くびれ", "0 が標準です。数値を上げると腰が細くなり、下げると太くなります"],
  ["bumps", "体の凹凸", "0 が標準(背中からお尻、お腹から太ももがなめらかにつながる形)です。数値を上げると、くびれや段がはっきりします"]];
const PART_CAT = { hair: "髪", cloth: "服・アクセサリー", skin: "肌", eye: "目", face: "顔のパーツ", other: "そのほか" };
// パーツから組み立てる: ほかのモデルの部品(髪・服・アクセサリー)を 1 つずつ付ける。付けた部品の一覧と、部品を取るモデルの部品のボタン
// 付けた服・髪と同じ種類の、この人物の部品を隠す(付けたものを外したら、ほかに隠す理由がなければ戻す)
// VRM に入っている服のセットの部品(材質名が <頭>_<部品>_<番号>_CLOTH のセットの部品)があれば、置いたときにそのセットを着せる(VRM のままの見た目で出す)
function wearOwnSet(o, key) {
  if (o.spec.tpl?.length) return;
  const S = D.OUTFIT_SETS.find((x) => x[2].some((y) => y.t === "own" && D.hasOwnGroup(key, y.g)));
  if (!S) return;
  o.spec.tpl = S[2].map((y) => { const x = JSON.parse(JSON.stringify(y)); x.autoHid = autoHide(o, ownHideFor(key, x)); return x; });
}
// セットの部品を付けたときに隠す、人物の同じ種類の部品。セットの部品がこのモデルに無いときは隠さない(猫耳・しっぽが消えないように)
function ownHideFor(key, x) { return x.t === "own" && !D.hasOwnGroup(key, x.g) ? [] : D.ownPartsFor(key, x.hk || x.t); }
function autoHide(o, keys) { const ps = (o.spec.parts ||= {}), out = []; for (const k of keys) { if (ps[k]?.hide) continue; (ps[k] ||= {}).hide = true; out.push(k); } return out; }
function autoShow(o, keys) {
  const still = new Set([...(o.spec.tpl || []).flatMap((x) => x.autoHid || []), ...(o.spec.wear || []).flatMap((x) => x.autoHid || [])]);
  for (const k of keys || []) if (!still.has(k) && o.spec.parts?.[k]) { delete o.spec.parts[k].hide; if (!Object.keys(o.spec.parts[k]).length) delete o.spec.parts[k]; }
}
// ドレス一式(ドレス・襟のリボン・手首の飾り)を着せる。着ているときは脱ぐ
async function wearDress(o, on = null) {
  const m = D.DRESS_MODEL, W0 = o.spec.wear || [], has = W0.some((w) => w.m === m && w.sl === "onepiece"), want = on ?? !has;
  if (want) { try { await loadModelB(m); } catch (e) { notify(`${T("読み込めませんでした")}: ${e.message}`, "error"); return; } if (!st.objs.includes(o)) return; }
  pushUndo();
  const W = (o.spec.wear ||= []);
  for (let i = W.length - 1; i >= 0; i--) if (W[i].m === m && !/RabbitTail/.test(W[i].it)) { const [x] = W.splice(i, 1); autoShow(o, x.autoHid); }
  if (want) for (const e of D.itemsOf(m)) if (!/RabbitTail/.test(e.id)) { const x = { m, it: e.id, sl: e.slot, lb: e.label, n: 0, avg: e.avg }; x.autoHid = autoHide(o, D.ownPartsFor(o.node.userData.vm?.key || o.spec.model, e.slot)); W.push(x); }
  if (!W.length) delete o.spec.wear;
  refill(o); renderPerson(); touch();
}
function wearSrcOpts(key) {
  const vrms = [...D.PARTS_MODELS.map((m) => [m[0], T(m[1])]), ...D.MODELS.filter((m) => !/^3d_addpack\//.test(m[3]) || apkHas("addpack")).map((m) => [m[0], T(D.modelName(m[0]))]),
    ...(st.assets?.items || []).filter((x) => x.kind === "vrm").map((x) => ["asset:" + x.file, D.modelName("asset:" + x.file)]),
    ...st.fileList.filter((f) => isVrm(f.value)).map((f) => [f.value, D.modelName(f.value)])];
  return vrms.filter(([k], i) => k !== key && !D.missingModels.has(k) && vrms.findIndex(([x]) => x === k) === i);
}
function wearH(o, slots) {
  const s = o.spec, key = o.node.userData.vm?.key || s.model, W = (s.wear || []).map((w, i) => [w, i]).filter(([w]) => slots.includes(w.sl));
  const nm = (w) => `${D.isBuiltinModel(w.m) ? T(D.modelName(w.m)) : D.modelName(w.m)}: ${T(w.lb || "")}${w.n ? ` ${w.n}` : ""}`;
  let h = `<h5>${esc(T("ほかのモデルの部品を付ける"))}</h5>`;
  if (W.length) h += `<div class="acclist">${W.map(([w, i]) => `<div class="ly${w.hide ? " hid" : ""}"><span class="ln" style="flex:1" title="${esc(w.it)}">${esc(nm(w))}${w.hide ? ` <span class="sub">${esc(T("(非表示)"))}</span>` : ""}</span>
    <input type="color" data-k="wear.${i}.c" value="${esc(w.c || w.avg || "#888888")}" title="${esc(T("色"))}"${s.look === "mono" ? " disabled" : ""}>
    <button data-wr="${i}" title="${esc(T("元の色に戻す"))}"${w.c ? "" : " disabled"}>↺</button>
    <button data-wh="${i}" title="${esc(T("表示・非表示"))}">${w.hide ? "🚫" : "👁"}</button>
    <button data-wsh="${i}" class="${st.wearEd === i ? "on" : ""}" title="${esc(T("この部品の形(移動・回転・大きさ・伸ばす・曲げる・ねじる)を変えます"))}">${esc(T("形"))}</button>
    <button data-wx="${i}" title="${esc(T("この部品を外します"))}">✕</button></div>`).join("")}</div>`;
  { const E = W.find(([, i]) => i === st.wearEd); if (E) { const [w, i] = E; h += D.WEAR_SHAPE.map(([k, l, a, z]) => rg(`wsh.${i}.${k}`, l, a, z, 0.01, w.sh?.[k] ?? (k === "s" || k[0] === "l" ? 1 : 0))).join("") + fl("絵をライブラリの画像から", sel(`wear.${i}.ti`, [["", "元の絵"], ...st.fileList.filter((f) => /\.(png|jpe?g|webp)$/i.test(valueUrl(f.value).name)).map((f) => [f.value, valueUrl(f.value).name])], w.ti || ""), "画像をこの部品の絵にします(元の絵と同じ並びで描いた画像)") + `<div class="row"><button data-wshr="${i}">${esc(T("形を元に戻す"))}</button></div>`; } }
  h += fl("部品を取るモデル", sel("wsrc", [["", "選んでください"], ...wearSrcOpts(key)], st.wearSrc || ""), "部品(髪・服・アクセサリー)を取ってくるモデルです。骨の名前が同じモデルどうしなら、元のモデルに付いていた位置のまま付きます");
  const m = st.wearSrc;
  if (m && m !== key) {
    if (!D.modelReady(m)) h += `<div class="note">${esc(T("読み込み中…"))}</div>`;
    else {
      const its = D.itemsOf(m).filter((e) => slots.includes(e.slot)), cnt = {};
      for (const e of its) cnt[e.label] = (cnt[e.label] || 0) + 1;
      const no = {};
      h += its.length ? `<div class="row" style="flex-wrap:wrap">${its.map((e) => {
        const on = (s.wear || []).some((w) => w.m === m && w.it === e.id), n = cnt[e.label] > 1 ? (no[e.label] = (no[e.label] || 0) + 1) : 0;
        return `<button data-wadd="${esc(e.id)}" data-wn="${n}" class="${on ? "on" : ""}" title="${esc(e.id)}">${on ? "✓" : "＋"} ${esc(T(e.label))}${n ? ` ${n}` : ""}</button>`;
      }).join("")}</div><div class="note">${esc(T("上に重ねた服で隠れる所を消して書き出したモデルは、下に着る服だけを付けると欠けて見えることがあります"))}</div>`
        : `<div class="note">${esc(T("このモデルには、ここで付けられる部品がありません"))}</div>`;
    }
  }
  return h;
}
// ---- 毛束で作る髪: 数値から、頭のまわりに毛束をまとめて作る。
// 作った毛束は「毛束」(描いた毛束)と同じなので、揺れ・書き出し・1 本ずつの直しがそのまま使える(pg: どのグループの毛束か)
// 毛束の太さ(w)は、となりの毛束と重なる幅にする(1 で間隔の 6 割。重ならないと、毛束のすき間から地肌やベースヘアーが見える)
const PH_KIND = { front: ["前髪", { cx: 0, sp: 145, n: 18, pos: 85, hl: 0.15, len: 0.9, fit: 0.93, off: 1.05, w: 2.6, th: 0.3, tp: 0.95, vr: 0.8, lr: 0.3, fn: 0.7, arch: -0.1, sm: 0.6 }], side: ["横髪", { cx: 82, sp: 34, n: 7, pos: 85, hl: 0, len: 1.35, fit: 0.75, off: 1.09, w: 3.2, th: 0.3, tp: 0.95, vr: 0.8, lr: 0.3, fn: 0.7, sm: 0.6 }], back: ["後ろ髪", { cx: 180, sp: 210, n: 22, fc: 3, pos: 85, hl: 0, len: 1.7, fit: 0.82, off: 1.06, w: 2.6, th: 0.3, tp: 0.95, vr: 0.8, lr: 0.3, fn: 0.7, sm: 0.6 }],
  ahoge: ["アホ毛", { cx: 0, sp: 10, n: 1, pos: 85, hl: 0, len: 0.45, fit: 0, off: 1.04, rise: 1, arch: -0.8, w: 0.6, tp: 0.3 }], hane: ["はね毛", { cx: 180, sp: 160, n: 8, pos: -5, hl: 0, len: 0.35, fit: 0, off: 1.08, rise: 0.25, arch: 0.9, tp: 0.4 }],
  tied: ["結び髪", { cx: 180, sp: 50, n: 10, pos: 15, hl: 0, len: 1.8, fit: 0, off: 1.12, fg: 1, fb: 0, rise: 0.15 }] };
const PH_P = [["n", "本数", 1, 60, 1, 9, "グループの毛束の数です"], ["len", "長さ", 0.1, 8, 0.01, 1, "毛束の長さです(頭の高さを 1 とした長さ)"], ["pos", "位置", -40, 90, 1, 45, "毛束の根元の高さです(度。90 が頭のてっぺん)"], ["sp", "間隔", 0, 360, 1, 120, "最初の毛束から最後の毛束までの角度です(度)"], ["cx", "中心点(左右)", -180, 180, 1, 0, "グループの真ん中の向きです(度。0 が前、180 が後ろ)"], ["cz", "中心点(前後)", -1, 1, 0.01, 0, "根元を頭の前・後ろへずらします"],
  ["hl", "生え際", -1, 1, 0.01, 0, "真ん中の毛束ほど根元を下げ(プラス)・上げ(マイナス)ます"], ["off", "オフセット", 0.95, 1.5, 0.01, 1.06, "頭からの離れ具合です(1 が頭の表面)"], ["fit", "頭に沿わせる", 0, 1, 0.01, 0.5, "根元から、頭の形に沿って下りる長さの割合です"],
  ["w", "太さ", 0.2, 4, 0.01, 1, "毛束の横の太さです"], ["th", "厚さ", 0.05, 1, 0.01, 0.45, "毛束の厚さです(1 で丸)"], ["vr", "太さのばらつき(強さ)", 0, 1, 0.01, 0, "毛束ごとに太さを変えます"], ["lr", "長さのばらつき", 0, 1, 0.01, 0, "毛束ごとに長さを少し変えます(毛先がそろわなくなります)"], ["fn", "間に入れる細い毛束", 0, 1, 0.01, 0, "となりの毛束の間に細い毛束を入れる割合です(1 ですべての間に入ります)"], ["bp", "毛束の凹凸", 0, 1, 0.01, 0, "毛束ごとに頭からの浮き具合を変えて、髪の表面に凹凸を付けます"], ["s1", "太さのばらつき(1)", 0, 99, 1, 1, "ばらつきの並び方を変えます"], ["s2", "太さのばらつき(2)", 0, 99, 1, 2, "厚さのばらつきの並び方を変えます"],
  ["part", "分け目(長さ)", 0, 1, 0.01, 0, "真ん中で左右に分ける量です"], ["side", "分け目(横髪の量)", -1, 1, 0.01, 0, "分けたあと、左と右のどちらに多く分けるかです"], ["arch", "毛先アーチ", -1, 1, 0.01, 0, "プラスで毛先が外へ、マイナスで内側へ曲がります"],
  ["fd", "流れ(向き)", -1, 1, 0.01, 0, "毛先を左右へ流します"], ["fg", "流れ(まとまり)", 0, 1, 0.01, 0, "毛先をグループの真ん中へまとめます"], ["fb", "流れ(曲がり位置)", 0, 0.95, 0.01, 0.3, "流れが始まる所です(0 が根元、1 が毛先)"],
  ["rise", "立ち上がり", 0, 1, 0.01, 0, "頭から離れたあと、下へ垂れずに上・外へ向かう量です(アホ毛は 1)"],
  ["tp", "毛先のとがり", 0, 1, 0.01, 0.85, "大きいほど毛先が細くとがり、0 で毛先が平ら(切りそろえた形)になります"], ["ct", "毛先の高さをそろえる", 0, 1, 0.01, 0, "毛先を同じ高さで横に切りそろえます(1 で一直線。前髪のぱっつんなど)"], ["sm", "滑らかさ", 0, 1, 0.01, 0.5, "毛束の曲がりの細かさです"], ["tw", "ひねり", -360, 360, 1, 0, "根元から毛先へ、毛束をひねります(度)"],
  ["fc", "流れの列の数", 1, 8, 1, 1, "「画面で流れを動かす」で出す、点の列の数です(グループの横方向)。変えると流れの調整は元に戻ります"], ["fm", "流れの点の数", 2, 8, 1, 4, "1 列あたりの点の数です(根元から毛先の方向)。変えると流れの調整は元に戻ります"], ["tie", "結ぶ", 0, 1, 1, 0, "1 にすると、グループの毛束を結び目に集めて結びます(ツインテール・ポニーテール・ハーフアップ)"], ["tx", "結び目の向き", -180, 180, 1, 180, "結び目の位置の向きです(度。0 が前、90 が左、180 が後ろ)"], ["tyy", "結び目の高さ", -30, 85, 1, 30, "結び目の高さです(度。90 が頭のてっぺん)"], ["tl", "結んだ先の長さ", 0.1, 6, 0.01, 2, "結び目から先の長さです(頭の高さを 1 とした長さ)"], ["tsp", "結んだ先の広がり", 0, 2, 0.01, 0.6, "結び目から先の毛束の広がりです"],
  ["br", "三つ編み", 0, 1, 1, 0, "1 にすると、毛束を 3 つに分けて編みます(結んだときは結び目から先、結ばないときは頭から垂れる所)"], ["brw", "編み目の細かさ", 2, 20, 1, 8, "毛先までの編み目の数です"], ["bn", "お団子", 0, 1, 1, 0, "1 にすると、結び目から先を丸くまとめます(結ぶ を 1 にして使います)"], ["bns", "お団子の大きさ", 0.3, 2, 0.01, 1, "お団子の大きさです"],
  ["wv", "ウェーブ", 0, 1, 0.01, 0, "毛束を波打たせる強さです"], ["wf", "ウェーブの細かさ", 1, 12, 0.1, 4, "毛先までの波の数です"], ["wt", "毛先だけ巻く", 0, 1, 1, 0, "1 にすると、毛先の方だけを巻きます"],
  ["dk", "結び目の飾り", 0, 5, 1, 0, "0: なし 1: リボン 2: 丸 3: 星 4: ハート 5: 花"], ["dn", "飾りの数", 1, 8, 1, 1, "三つ編みや結んだ先に、縦に並べる飾りの数です"], ["ds", "飾りの大きさ", 0.3, 3, 0.01, 1, "飾りの大きさです"]];
// 髪の部品(積み木): 前髪・横髪・後ろ髪・飾りの形の見本。グループの設定の上書きだけを持つ(数値はこの部品のための値で、どのモデルでも頭の大きさに合わせて作る)
//  [id, 分類, 名前, 種類, 上書き]。横髪は左右 2 つのグループで置く
const PH_PRE = [
  ["f_std", "前髪", "ふつう", "front", {}],
  ["b_twin", "後ろ髪", "ツインテール", "back", { mirror: 1, cx: 125, sp: 100, n: 16, tie: 1, tx: 105, tyy: 35, tl: 2.4, tsp: 0.8, dk: 1 }],
  ["b_pony", "後ろ髪", "ポニーテール", "back", { n: 28, tie: 1, tx: 180, tyy: 40, tl: 2.6, tsp: 0.7, dk: 1 }],
  ["b_halfup", "後ろ髪", "ハーフアップ(上を結ぶ)", "back", { pos: 85, sp: 200, n: 18, len: 0.8, tie: 1, tx: 180, tyy: 45, tl: 1.6, tsp: 0.6, dk: 1 }],
  ["b_braid2", "後ろ髪", "三つ編み(左右)", "back", { mirror: 1, cx: 120, sp: 110, n: 12, tie: 1, tx: 115, tyy: -5, tl: 2.4, br: 1, brw: 9, tsp: 0.2, dk: 1, dn: 1 }],
  ["b_bun", "後ろ髪", "お団子", "back", { n: 26, tie: 1, tx: 180, tyy: 65, bn: 1, bns: 1, dk: 1 }],
  ["b_wave", "後ろ髪", "ロング(ウェーブ)", "back", { len: 2.8, n: 30, wv: 0.6, wf: 4 }],
  ["f_soft", "前髪", "ふんわり(目の上)", "front", { len: 0.78, n: 22, fn: 0.8 }],
  ["s_fluffy", "横髪", "ふんわり長め", "side", { len: 2.4, n: 10, off: 1.1, w: 3.4 }],
  ["b_fluffy", "後ろ髪", "ふんわりロング", "back", { len: 3.0, n: 34, off: 1.09, w: 3.0 }],
  ["f_blunt", "前髪", "ぱっつん", "front", { tp: 0.25, ct: 1, vr: 0.5, lr: 0, fn: 0.5, arch: -0.15 }],
  ["f_short", "前髪", "短め(眉の上)", "front", { len: 0.8, ct: 0.3, tp: 0.85 }],
  ["f_sweep", "前髪", "ななめに流す", "front", { len: 1.0, fd: 0.55, fb: 0.15, side: 0.4, lr: 0.4 }],
  ["f_center", "前髪", "真ん中で分ける", "front", { mirror: 1, cx: 38, sp: 70, n: 9, len: 1.15, fd: 0.55, fb: 0.1, fn: 0.5 }],
  ["f_thin", "前髪", "すき間のある前髪", "front", { n: 11, w: 1.7, fn: 1, vr: 0.9, len: 0.85 }],
  ["s_std", "横髪", "ふつう", "side", {}],
  ["s_short", "横髪", "短め(あごまで)", "side", { len: 0.95 }],
  ["s_long", "横髪", "長め(胸まで)", "side", { len: 2.1, n: 8 }],
  ["s_hime", "横髪", "姫カット", "side", { len: 1.25, ct: 1, tp: 0.2, sp: 28, vr: 0.4 }],
  ["s_feeler", "横髪", "細い一房", "side", { n: 3, sp: 12, cx: 62, len: 1.45, w: 2.2, fn: 0, tp: 1 }],
  ["b_short", "後ろ髪", "ショート", "back", { len: 1.05, tp: 0.8, n: 26, fn: 1 }],
  ["b_bob", "後ろ髪", "ボブ", "back", { len: 1.3, arch: -0.3, ct: 0.5, tp: 0.5, n: 28, fn: 1 }],
  ["b_semi", "後ろ髪", "セミロング", "back", {}],
  ["b_long", "後ろ髪", "ロング", "back", { len: 2.8, n: 26 }],
  ["b_hime", "後ろ髪", "まっすぐロング(そろえる)", "back", { len: 2.6, n: 26, ct: 1, tp: 0.2, vr: 0.5, lr: 0 }],
  ["a_ahoge", "飾り", "アホ毛", "ahoge", {}],
  ["a_hane", "飾り", "はね毛", "hane", {}],
  ["a_wisp", "飾り", "外れ毛", "front", { sp: 170, n: 5, len: 1.05, fit: 0.85, off: 1.1, w: 0.55, vr: 1, lr: 1, fn: 0, tp: 1, fd: 0.25, arch: 0.2 }],
  ["a_tied", "飾り", "結び髪", "tied", {}],
];
// 髪型のセット(部品の組み合わせ)。「この髪型で作り直す」で、元の髪を消して置き直す
const PH_SETS = [["std", "セミロング", ["f_std", "s_std", "b_semi"]], ["short", "ショート", ["f_short", "s_short", "b_short"], { be: -18 }], ["bob", "ボブ", ["f_std", "s_short", "b_bob"], { be: -30 }],
  ["long", "ロング", ["f_sweep", "s_long", "b_long", "a_wisp"]], ["hime", "姫カット", ["f_blunt", "s_hime", "b_hime"]], ["center", "真ん中分けロング", ["f_center", "s_long", "b_long"]], ["fluffy", "ふんわりロング", ["f_soft", "s_fluffy", "b_fluffy"]],
  ["twin", "ツインテール", ["f_std", "s_short", "b_short", "b_twin"], { be: -18 }], ["pony", "ポニーテール", ["f_sweep", "s_short", "b_pony"], { be: -18 }], ["halfup", "ハーフアップ", ["f_std", "s_long", "b_long", "b_halfup"]],
  ["braid", "三つ編み", ["f_std", "s_short", "b_short", "b_braid2"], { be: -18 }], ["bun", "お団子", ["f_std", "s_short", "b_short", "b_bun"], { be: -18 }], ["wave", "ウェーブロング", ["f_std", "s_long", "b_wave"]]];
// 部品から、置くグループ(横髪は左右 2 つ)を作る
// 横髪と、mirror の付いた部品は、左右 2 つのグループにする(中心点・流れの向き・分け目の向きを左右で逆にする)
const phFromPre = (id, c) => { const q = PH_PRE.find((x) => x[0] === id); if (!q) return []; const [, , label, kind, { mirror, ...ov }] = q, b = { sec: "dia", kind, pl: label, ...(c ? { c } : {}), ...ov }; if (kind !== "side" && !mirror) return [b]; const cx = Math.abs(ov.cx ?? 80), fd = Math.abs(ov.fd || 0), tx = ov.tx != null ? Math.abs(ov.tx) : null; return [{ ...b, cx, ...(fd ? { fd } : {}), ...(tx != null ? { tx } : {}) }, { ...b, cx: -cx, ...(fd ? { fd: -fd } : {}), ...(tx != null ? { tx: -tx } : {}) }]; };
const PH_SEC = [["flat", "平ら"], ["round", "丸"], ["tri", "三角形"], ["dia", "ひし形"]];
// 毛束で作る前髪: 大きい束を先に置き、間に中くらいの束と細い束を重ねる。根元はつむじに集め、毛先は顔の上の決めた所へ下ろす
//  1 本 = [毛先の横, 毛先の縦, 幅, 重なりの層, 根元の向き(度), 毛先の細さ, 横への曲がり]。横・縦は両目の間を 1 とした、両目の真ん中からの位置(縦は下がプラス)
const BANGS = {
"": [[-0.8, -0.02, 0.5, 0, -62], [-0.42, -0.1, 0.56, 0, -34], [0, -0.12, 0.54, 0, 0], [0.42, -0.1, 0.56, 0, 34], [0.8, -0.02, 0.5, 0, 62],
    [-0.72, 0.06, 0.44, 1, -48, 1, 0.1], [-0.2, 0.08, 0.48, 1, -14, 1, 0.14], [0.2, -0.02, 0.44, 1, 14, 1, -0.08], [0.7, 0.04, 0.46, 1, 46, 1, -0.12], [-0.4, -0.1, 0.24, 2, -28, 1, -0.08], [0.06, 0.14, 0.2, 2, 5, 1, 0.1], [0.42, -0.06, 0.2, 2, 30, 1, 0.1]],
  between: [[-0.78, 0.02, 0.5, 0, -62], [-0.42, -0.16, 0.5, 0, -34], [0, -0.05, 0.54, 0, 0], [0.42, -0.16, 0.5, 0, 34], [0.78, 0.02, 0.5, 0, 62],
    [-0.62, 0.08, 0.44, 1, -46, 1, 0.08], [-0.1, 0.12, 0.46, 1, -10, 1, 0.1], [0.14, 0.06, 0.4, 1, 10, 1, -0.08], [0.62, 0.1, 0.44, 1, 46, 1, -0.08], [-0.27, 0.06, 0.24, 2, -22, 1, 0.1], [0.02, 0.19, 0.2, 2, 2, 1, -0.06], [0.33, 0, 0.22, 2, 24, 1, -0.1]],
  blunt: [...Array.from({ length: 9 }, (_, i) => [(i - 4) * 0.205, -0.2 + (Math.abs(i - 4) > 3 ? 0.05 : 0), 0.34, 0, (i - 4) * 16, 0.35]), ...[-0.7, -0.33, 0.07, 0.4, 0.74].map((u, i) => [u, -0.15 - (i % 2) * 0.03, 0.3, 1, u * 75, 0.6]), [-0.5, -0.12, 0.13, 2, -40, 0.9], [0.24, -0.13, 0.12, 2, 18, 0.9]],
  center: [[-1.02, 0.34, 0.5, 0, -52, 1, -0.24], [1.02, 0.34, 0.5, 0, 52, 1, 0.24], [-0.94, 0.12, 0.5, 0, -34, 1, -0.4], [0.94, 0.12, 0.5, 0, 34, 1, 0.4], [-0.96, 0.3, 0.44, 1, -20, 1, -0.5], [0.96, 0.3, 0.44, 1, 20, 1, 0.5], [-0.86, 0, 0.36, 1, -9, 1, -0.56], [0.86, 0, 0.36, 1, 9, 1, 0.56], [-0.9, 0.18, 0.15, 2, -13, 1, -0.52], [0.92, 0.14, 0.15, 2, 14, 1, 0.52]],
  hideR: [[0.8, 0, 0.5, 0, 62], [0.48, -0.14, 0.5, 0, 40], [0.12, -0.05, 0.54, 0, 14], [-0.3, 0.2, 0.56, 0, -14], [-0.78, 0.4, 0.56, 0, -46],
    [0.62, 0.1, 0.42, 1, 44, 1, -0.12], [0.3, 0.02, 0.4, 1, 26, 1, -0.2], [-0.2, 0.42, 0.5, 1, 14, 1, -0.22], [-0.5, 0.66, 0.6, 1, 0, 1, -0.2], [-0.82, 0.74, 0.5, 1, -28, 1, -0.08], [-0.04, 0.24, 0.2, 2, 18, 1, -0.2], [-0.34, 0.56, 0.24, 2, 6, 1, -0.2], [-0.68, 0.84, 0.22, 2, -12, 1, -0.1]],
};
BANGS.hime = BANGS.blunt;
// ちびの「元のまま」で、長さやそろえ方だけを変えたときの形: 元の前髪と同じように、毛先が丸くそろう
const BANG_CHIBI = Array.from({ length: 9 }, (_, i) => [(i - 4) * 0.19, -0.5 + (Math.abs(i - 4) ** 2) * 0.01 + (i % 2) * 0.04, 0.42, i % 2, (i - 4) * 17, 0.7]); // 透ける片目隠れ: 目にかかる束(8 番目の値が 1)の毛先側を透かして、下の目が見えるようにする
BANGS.veilR = BANGS.hideR.filter((x) => !(x[3] === 0 && x[0] < -0.2)).concat([[-0.3, -0.16, 0.56, 0, -14], [-0.78, 0, 0.56, 0, -46]]).map((x) => (x[1] > 0.3 ? [...x.slice(0, 7), 1] : x));
for (const k of ["hide", "veil"]) BANGS[k + "L"] = BANGS[k + "R"].map((x) => [-x[0], x[1], x[2], x[3], -x[4], x[5] ?? 1, -(x[6] || 0), x[7]]);
// 顔の横へ下りる束(前髪と横・後ろの髪の境目を隠す)
const BANG_SIDE = [-1, 1].flatMap((s) => [[s * 0.98, 0.62, 0.42, 0, s * 78, 1, s * 0.06], [s * 1.06, 0.95, 0.34, 1, s * 88, 1, s * 0.04], [s * 0.93, 0.4, 0.2, 2, s * 70, 1, s * 0.1]]);
function bangItems(o, name) {
  const d = o.node.userData.dm, S = d?.sk; if (!S?.skinR) return null;
  const c = S.hc, ex = Math.abs(d.eyeL[0] - d.eyeR[0]), ey = (d.eyeL[1] + d.eyeR[1]) / 2, D2 = Math.PI / 180, mix = (a, b, t) => a + (b - a) * t;
  const at = (az, el, r) => [c[0] + Math.sin(az * D2) * Math.cos(el * D2) * r, c[1] + Math.sin(el * D2) * r, c[2] + Math.cos(az * D2) * Math.cos(el * D2) * r];
  // 顔の面の前後の位置(横 x・高さ y)。顔の横より外は null
  const faceZ = (x, y) => { let z = S.hd, r = 0; const dx = x - c[0], dy = y - c[1], q = dx * dx + dy * dy; for (let k = 0; k < 8; k++) { r = S.skinR(Math.atan2(dx, Math.max(1e-4, z)) / D2, Math.asin(clamp(dy / Math.hypot(dx, dy, z), -1, 1)) / D2); if (r * r < q * 1.12) return null; z = (z + Math.sqrt(r * r - q)) / 2; } return c[2] + z; };
  // 帽子をかぶっているときは、頭にぴったり沿わせて、帽子から突き抜けないようにする
  const cap = (o.spec.acc || []).some((a) => /^(beret|sunhat|stationcap|knitbeanie|tophat|witchhat|cap|beanie|strawhat|crown)$/.test(a.id)) ? 0.15 : 1;
  const cb = /^chibi/.test(o.node.userData.vm?.key || o.spec.model || ""), bl = cb && (name === "blunt" || name === "hime"), bf = bl ? 1 : clamp(+o.spec.face?.bangF || 0, 0, 1), pw = 0.75 + 0.25 * clamp(+(o.spec.face?.partW ?? 1), 0.2, 1.6);
  // ちび: 目が縦に大きいので、毛先を上げ、横の幅を顔に合わせる。横の束は元の髪のものがある
  const LF = clamp(+o.spec.face?.hairLF || 0, -0.9, 0.6), ms = clamp(+o.spec.face?.hairMs || 0, 0, 1), sd = (+o.spec.face?.hairMsSeed || 0) * 50, rn = (i) => { const q = Math.sin((i + 1 + sd) * 12.9898) * 43758.5453; return (q - Math.floor(q)) * 2 - 1; };
  const base = cb && (!name || bl) ? BANG_CHIBI : BANGS[name] || BANGS[""], side = cb ? [] : BANG_SIDE;
  const yB = ey + ex * (cb ? 0.5 : 0.36), K = 26, topK = clamp(0.35 - (1 - (o.spec.face?.hairH ?? 1)) * 6, -0.4, 1); // つむじの高さは、後ろの髪の高さに合わせる
  // 絵から読んだ前髪の下の線(face.bangP)があれば、毛先をその高さに合わせる(片目隠れは、読めた形をそのまま使う)
  const BP = !cb && !/^(hide|veil)/.test(name) && Array.isArray(o.spec.face?.bangP) && o.spec.face.bangP.length > 9 ? o.spec.face.bangP : null, bpAt = (u) => { const x = clamp(((u + 0.85) / 1.68) * (BP.length - 1), 0, BP.length - 1), i = Math.min(BP.length - 2, Math.floor(x)); return clamp(mix(BP[i], BP[i + 1], x - i), -0.75, 0.25) + 0.16; } /* 毛先はとがるので、見える線より少し長くする */, env = (u) => Math.max(...base.map(([a, b, w]) => { const q = Math.abs(u - a) / (w * 0.5); return q > 1.2 ? -9 : b - q * q * 0.12; }));
  const dv = BP ? base.map(([u]) => { const e = env(u); return e < -5 ? 0 : clamp(bpAt(u) - e, -0.45, 0.35); }) : null;
  return [...base, ...side].map(([u, v, w, ly, a0, tp = 1, sw = 0, vl], i, all) => {
    // 「前髪をそろえる」と、センター分けの「分ける幅」
    if (i < all.length - side.length) { if (dv) { v += dv[i]; if (ly < 2) { v = mix(v, bpAt(u), 0.65); w *= 1.12; } } v = mix(v, cb && (!name || bl) ? -0.45 : -0.18, bf); if (!cb) v += LF * (LF < 0 ? 0.45 : 0.9); u += rn(i) * ms * 0.1; v += rn(i + 40) * ms * 0.1; sw += rn(i + 80) * ms * 0.25; tp = mix(tp, 0.35, bf); if (name === "center") { u *= pw; sw *= pw; } }
    if (cb) { w *= 1 + 0.35 * bf; v -= name && !bl ? 0.36 * (1 - clamp((v - 0.15) / 0.45, 0, 1)) : 0; if (name === "center") { v = Math.min(v, 0.02 + Math.max(0, Math.abs(u) - 0.8)); u *= 1.06; } v = Math.min(v, 0.62); v += LF * (LF < 0 ? 0.5 : 0.8); u *= name === "center" ? 1 : 0.86; }
    const x1 = u * ex, y1 = ey - v * ex, x0 = x1 - sw * ex, up = ex * ((0.13 + ly * 0.045) * (cap < 1 ? 0.55 : 1) + clamp((Math.abs(u) - 0.55) * 0.3, 0, 0.09)), Q = []; // 横の束は、まつ毛の外を通るように少し浮かせる
    // 眉の高さで通る向き(ここまでは頭の丸みに沿い、ここから下は垂れる)
    const zB = faceZ(x0, yB), azB = zB == null ? Math.sign(x0) * Math.min(96, 58 + (Math.abs(x0) / ex - 0.7) * 95) : Math.atan2(x0 - c[0], zB - c[2]) / D2, elB = Math.asin(clamp((yB - c[1]) / S.skinR(azB, 10), -1, 1)) / D2;
    const n1 = 18, r0 = S.skinR(0, 88), late = name === "center";
    for (let k = 0; k <= n1; k++) { const t = k / n1, e = mix(98, elB, t), a = mix(a0, azB, late ? clamp((t - 0.4) / 0.5, 0, 1) ** 1.3 : clamp((t - 0.08) * 1.7, 0, 1)), r = mix(r0, S.skinR(a, e), Math.min(1, t * 2.2)); Q.push(at(a, e, r + up * (t < 0.08 ? mix(-0.5, topK, t / 0.08) : mix(topK, 1, Math.min(1, (t - 0.08) * 2.6))) + ex * 0.13 * cap * Math.sin(Math.PI * t))); }
    const b = Q[n1], n2 = Math.max(3, Math.round(K * clamp((b[1] - y1) / ex, 0.12, 1.2) * 0.6));
    if (y1 < b[1]) for (let k = 1; k <= n2; k++) { const t = k / n2; Q.push([mix(b[0], x1, t ** 1.4), mix(b[1], y1, t), b[2] - ex * 0.06 * t * t]); }
    else { while (Q.length > 4 && Q[Q.length - 1][1] < y1) Q.pop(); }
    // 段が付かないようにならし、顔の面より少し前に保つ
    for (let g = 0; g < 14; g++) { for (let k = 1; k < Q.length - 1; k++) for (let m = 0; m < 3; m++) Q[k][m] += ((Q[k - 1][m] + Q[k + 1][m]) / 2 - Q[k][m]) * 0.5; }
    for (let g = 0; g < 3; g++) { for (const q of Q) { if (q[1] > yB + ex * 0.1) continue; const f = faceZ(q[0], q[1]); if (f != null && q[2] < f + ex * (0.09 + ly * 0.035)) q[2] = f + ex * (0.09 + ly * 0.035); } for (let k = Q.length - 2; k > 0; k--) Q[k][2] += (Math.max(Q[k][2], (Q[k - 1][2] + Q[k + 1][2]) / 2) - Q[k][2]) * 0.7; }
    return { i, u: 0, Q, hw: (w * ex) / 2, ly, tp, vl };
  });
}
// 選べる前髪の形: 片目隠れは、前髪を毛束で作れる人物(借りた髪でないとき)だけ
const bangOpts = (o) => D.BANG_STYLES.filter(([k]) => k !== "betweenP" || (/^cca_std/.test(o.node.userData.vm?.key || o.spec.model || "") && !o.spec.hair)).filter(([k]) => k !== "seven" || (D.canBangN(o.node.userData.vm?.key || o.spec.model) && !o.spec.hair)).concat(D.canBangN(o.node.userData.vm?.key || o.spec.model) && !o.spec.hair ? [["hideR", "片目隠れ(右目)"], ["hideL", "片目隠れ(左目)"], ["veilR", "片目隠れ・透ける(右目)"], ["veilL", "片目隠れ・透ける(左目)"]] : []);
function bangApply(o) {
  const s = o.spec, key = o.node.userData.vm?.key || s.model, L = (s.phair || []).filter((g) => g.id !== "bangs");
  // ちびは、前髪の形・長さ・そろえ方を変えたときだけ作り直す(何も変えなければ、元の前髪のまま)
  if (isChibiKey(key) && D.canBangN(key)) { const f = s.face || {}; if (f.bangS || +f.bangF || +f.hairLF) s.bangN = true; else delete s.bangN; }
  if (!(s.bangN && (s.hair ? /^cca_std/.test(s.hair) : D.canBangN(key)))) delete s.bangN; // 形は、モデルの前髪の毛束を動かして作る(cca_3d_doll.js の bangShape)
  if (L.length) s.phair = L; else delete s.phair;
  phApply(o, "bangs");
}
function phGen(o, grp) {
  const G = gdDims(o); if (!G) return [];
  const P = { ...Object.fromEntries(PH_P.map((x) => [x[0], x[5]])), ...PH_KIND[grp.kind]?.[1], ...grp }, n = clamp(Math.round(+P.n || 1), 1, 60), [c0, c1, c2] = G.c, k0 = (st.dgs ?? 112) / 100, ha = G.r[0] / k0, hb = G.r[1] / k0, hd = G.r[2] / k0;
  const off = clamp(+P.off || 1.06, 0.95, 1.5), L = clamp(+P.len || 1, 0.1, 8) * hb * 2, rnd = (sd, i) => { const v = Math.sin((i + 1) * 12.9898 + sd * 78.233) * 43758.5453; return v - Math.floor(v); };
  const K = 6 + Math.round(clamp(+P.sm, 0, 1) * 14), D2 = Math.PI / 180, out = [];
  // 根元・頭に沿う道は、実際の頭の表面(ベースヘアーと同じ面)の上に置く。おおまかな楕円体に置くと、前に出たおでこの中に毛束が埋まる
  const HP = o.node.userData.dm?.sk?.hp || o.node.userData.dm?.hp;
  const sp = HP ? (az, el) => { const q = HP(az, el, off); return [q[0], q[1], q[2] + (+P.cz || 0) * hd * 0.3 * Math.cos(el * D2)]; }
    : (az, el) => [c0 + Math.sin(az * D2) * Math.cos(el * D2) * ha * off, c1 + Math.sin(el * D2) * hb * off, c2 + Math.cos(az * D2) * Math.cos(el * D2) * hd * off + (+P.cz || 0) * hd * 0.3 * Math.cos(el * D2)];
  const cxz = [c0 + Math.sin((+P.cx || 0) * D2) * ha * off, c2 + Math.cos((+P.cx || 0) * D2) * hd * off];
  // 頭と顔の表面より内側に入った点は、表面(少し浮かせた所)へ押し出す(前髪がおでこに、横髪がほおに埋まらず、表面に沿って垂れる)
  const push = (q) => { if (!HP) return q; const v = [q[0] - c0, q[1] - c1, q[2] - c2], r = Math.hypot(v[0], v[1], v[2]) || 1e-6, el = Math.asin(clamp(v[1] / r, -1, 1)) / D2, az = Math.atan2(v[0], v[2]) / D2, sq = HP(az, el, off), rs = Math.hypot(sq[0] - c0, sq[1] - c1, sq[2] - c2); return r < rs ? [c0 + (v[0] / r) * rs, c1 + (v[1] / r) * rs, c2 + (v[2] / r) * rs] : q; };
  // 毛束の幅: 間隔を本数で割った幅(となりの毛束と少し重なる)
  const aw = clamp(((clamp(+P.sp || 0, 20, 360) * D2 * Math.max(ha, hd) * off) / n) * 0.6, hb * 0.04, hb * 0.6);
  const items = [], fn = clamp(+P.fn || 0, 0, 1);
  for (let i = 0; i < n; i++) items.push({ u: n > 1 ? i / (n - 1) - 0.5 : 0, i });
  const bi = grp.bg ? bangItems(o, grp.bg === "none" ? "" : grp.bg) : null; if (bi) { items.length = 0; items.push(...bi); }
  if (!bi && n > 1 && fn > 0) for (let i = 0; i < n - 1; i++) if (rnd((+P.s1 || 1) + 31, i) < fn) items.push({ u: (i + 0.5 + (rnd((+P.s1 || 1) + 43, i) - 0.5) * 0.5) / (n - 1) - 0.5, i: 100 + i, thin: 1 });
  // 1 本の毛束の道(頭に沿って下り、そのあと垂れる。流れの向き・まとまりまで)。i < 0 は流れの点を置くための、ばらつきのない道
  const pathOf = (u, i) => {
    let az = (+P.cx || 0) + u * (+P.sp || 0) + (+P.side || 0) * (+P.sp || 0) * 0.25;
    if (+P.part) az += Math.sign(u || 0) * (+P.part) * 20;
    const e0 = clamp((+P.pos || 0) - (+P.hl || 0) * 15 * (1 - Math.abs(u) * 2), -60, 89), eEnd = e0 - clamp(+P.fit, 0, 1) * (e0 + 30);
    // 頭に沿って下りる道(角度の刻み)と、そのあと下へ垂れる道
    const Li = L * (i < 0 ? 1 : 1 + clamp(+P.lr || 0, 0, 1) * (rnd((+P.s1 || 1) + 17, i) * 2 - 1) * 0.15), pts = [], step = Li / K;
    let el = e0, rest = Li, p = sp(az, el);
    pts.push(p);
    for (let k = 1; k <= K; k++) {
      const arcR = Math.max(1e-4, hb * off * D2);
      if (el > eEnd && rest > 0) { const de = Math.min(el - eEnd, step / arcR); el -= de; p = sp(az, el); rest -= de * arcR; if (de * arcR < step * 0.999 && rest > 0) { const r2 = step - de * arcR; p = [p[0], p[1] - r2, p[2]]; rest -= r2; } }
      else { const ri = clamp(+P.rise || 0, 0, 1), ox = p[0] - c0, oy = p[1] - c1, oz = p[2] - c2, ol = Math.hypot(ox, oy, oz) || 1, dy = -(1 - ri) + ri * Math.max(0.3, oy / ol), dx = ox / ol * (0.02 + ri * 0.7), dz = oz / ol * (0.02 + ri * 0.7), dl = Math.hypot(dx, dy, dz) || 1; p = [p[0] + dx / dl * step, p[1] + dy / dl * step, p[2] + dz / dl * step]; rest -= step; }
      p = push(p); pts.push(p);
    }
    // 流れ(向き・まとまり・曲がり位置)
    const fb = clamp(+P.fb, 0, 0.95), fd = (+P.fd || 0) * 60 * D2, fg = clamp(+P.fg || 0, 0, 1);
    const Q = pts.map((q, k) => { const s2 = k / K, f = Math.max(0, (s2 - fb) / (1 - fb)); let x = q[0] - c0, z = q[2] - c2; const a = fd * f, ca = Math.cos(a), sa = Math.sin(a); [x, z] = [x * ca + z * sa, -x * sa + z * ca]; x += c0; z += c2; x += (cxz[0] - x) * fg * f * f; z += (cxz[1] - z) * fg * f * f; return [x, q[1], z]; });
    for (let k = 0; k < Q.length; k++) Q[k] = push(Q[k]);
    return Q;
  };
  // 流れの点(ボーンのような点の列): グループの横方向に fc 列、各列に根元から毛先へ fm 個。点を動かした分で、毛束を根元から曲げる
  const fc = clamp(Math.round(+P.fc || 1), 1, 8), fm = clamp(Math.round(+P.fm || 4), 2, 8), V3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
  const atS = (Q, s) => { const cum = [0]; for (let k = 1; k < Q.length; k++) cum.push(cum[k - 1] + Math.hypot(Q[k][0] - Q[k - 1][0], Q[k][1] - Q[k - 1][1], Q[k][2] - Q[k - 1][2])); const t = s * cum[cum.length - 1]; for (let k = 1; k < Q.length; k++) if (cum[k] >= t) { const f = (t - cum[k - 1]) / (cum[k] - cum[k - 1] || 1); return Q[k - 1].map((x, a) => x + (Q[k][a] - x) * f); } return Q[Q.length - 1].slice(); };
  const joints = (Q, D0) => { const B = [], E = []; for (let j = 0; j <= fm; j++) { const b = atS(Q, j / fm), d = j ? D0?.[j - 1] || [0, 0, 0] : [0, 0, 0]; B.push(b); E.push([b[0] + d[0], b[1] + d[1], b[2] + d[2]]); } return { B, E }; };
  const moved = (D0) => (D0 || []).some((d) => d && (d[0] || d[1] || d[2]));
  // 点の列の動きで毛束を曲げる: 元の点の列と動かした点の列をなめらかな線にし、同じ割合の所で「元の線からのずれ」を線の向きの回り方に合わせて回して、動かした線に付け直す
  const bend = (Q, chs) => {
    const cum = [0]; for (let k = 1; k < Q.length; k++) cum.push(cum[k - 1] + Math.hypot(Q[k][0] - Q[k - 1][0], Q[k][1] - Q[k - 1][1], Q[k][2] - Q[k - 1][2]));
    const tot = cum[cum.length - 1] || 1, qt = new THREE.Quaternion(), v = new THREE.Vector3();
    const cv = chs.map(({ ch, w }) => ({ w, cb: new THREE.CatmullRomCurve3(ch.B.map(V3), false, "centripetal"), ce: new THREE.CatmullRomCurve3(ch.E.map(V3), false, "centripetal") }));
    return Q.map((q, k) => {
      const s2 = clamp(cum[k] / tot, 0, 1), f = smooth(0, 0.6 / fm, s2), out = [0, 0, 0];
      for (const { w, cb, ce } of cv) {
        const pb = cb.getPointAt(s2), pe = ce.getPointAt(s2); qt.setFromUnitVectors(cb.getTangentAt(s2), ce.getTangentAt(s2));
        v.set(q[0] - pb.x, q[1] - pb.y, q[2] - pb.z).applyQuaternion(qt).add(pe);
        out[0] += w * v.x; out[1] += w * v.y; out[2] += w * v.z;
      }
      return [q[0] + (out[0] - q[0]) * f, q[1] + (out[1] - q[1]) * f, q[2] + (out[2] - q[2]) * f];
    });
  };
  const cols = Array.from({ length: fc }, (_, j) => { const uc = fc > 1 ? j / (fc - 1) - 0.5 : 0; return { uc, ...joints(pathOf(uc, -1), grp.ch?.[j]) }; });
  const gMoved = (grp.ch || []).some(moved), PC = { fc, fm, cols, str: {} };
  PH_FLOW.set(grp.id, PC);
  const Qs = items.map((it) => {
    const u = it.u, i = it.i;
    let Q = it.Q || pathOf(u, i);
    // グループの流れ: となりの 2 列の点の動きを、横の位置で混ぜて使う
    if (gMoved) { const x = fc > 1 ? clamp((u + 0.5) * (fc - 1), 0, fc - 1) : 0, j0 = Math.floor(x), j1 = Math.min(fc - 1, j0 + 1), f = x - j0; Q = bend(Q, j1 === j0 || f < 1e-3 ? [{ ch: cols[j0], w: 1 }] : [{ ch: cols[j0], w: 1 - f }, { ch: cols[j1], w: f }]); for (let k = 0; k < Q.length; k++) Q[k] = push(Q[k]); }
    // 1 本ごとの流れ: グループで曲げたあとの毛束に、その毛束だけの点の列を置いて曲げる
    const ich = joints(Q, grp.ind?.[i]); PC.str[i] = ich;
    if (moved(grp.ind?.[i])) { Q = bend(Q, [{ ch: ich, w: 1 }]); for (let k = 0; k < Q.length; k++) Q[k] = push(Q[k]); }
    return Q;
  });
  // 毛先の高さをそろえる: 太い毛束の毛先の高さの平均に向けて、毛先を横に切る(届かない毛束は、まっすぐ下へのばす)
  const ct = clamp(+P.ct || 0, 0, 1);
  if (ct > 0) {
    const tips = Qs.filter((_, k) => !items[k].thin).map((Q) => Q[Q.length - 1][1]), Yt = tips.reduce((a, b) => a + b, 0) / (tips.length || 1), stp = L / K;
    Qs.forEach((Q, k) => {
      const y = Q[Q.length - 1][1] + (Yt - Q[Q.length - 1][1]) * ct;
      if (Q[Q.length - 1][1] < y) { for (let m = 1; m < Q.length; m++) if (Q[m][1] <= y && Q[m - 1][1] > y) { const f = (Q[m - 1][1] - y) / (Q[m - 1][1] - Q[m][1] || 1); Q.length = m + 1; Q[m] = Q[m - 1].map((x, a) => x + (Q[m][a] - x) * f); break; } }
      else { const e = Q[Q.length - 1]; let yy = e[1]; while (yy - y > 1e-4) { yy = Math.max(y, yy - stp); Q.push([e[0], yy, e[2]]); } }
      if (Q.length < 3) Q.splice(1, 0, Q[0].map((x, a) => (x + Q[1][a]) / 2));
    });
  }
  // 結ぶ・三つ編み・お団子・ウェーブ: 毛束の道を作り直す。結び目は頭の表面の点、結んだ先は結び目から外へ出てから垂れる
  const V = (a, b, f) => a.map((x, k) => x + (b[k] - x) * f), nrm = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
  const tie = +P.tie >= 1, br = +P.br >= 1, bn = tie && +P.bn >= 1, wv = clamp(+P.wv || 0, 0, 1), deco = [];
  const tP = sp(+P.tx || 0, clamp(+P.tyy ?? 30, -30, 85)), tN = nrm([tP[0] - c0, tP[1] - c1, tP[2] - c2]), tS = nrm([tN[2], 0, -tN[0]]);
  const Kt = 24, TL = clamp(+P.tl || 2, 0.1, 6) * hb * 2, rb = hb * 0.13, bnR = hb * 0.32 * clamp(+P.bns || 1, 0.3, 2);
  // 結んだ先の中心の線(s: 0 結び目〜1 先)
  const tailC = (s) => [tP[0] + tN[0] * hb * 0.18 * Math.min(1, s * 4), tP[1] + tN[1] * hb * 0.18 * Math.min(1, s * 4) - TL * s, tP[2] + tN[2] * hb * 0.18 * Math.min(1, s * 4)];
  items.forEach((it, ix) => {
    let Q = Qs[ix]; const u = it.u, i = it.i, ph = (u + 0.5) * Math.PI * 2 * 0.999, lane = ((i % 3) + 3) % 3;
    if (tie) {
      // 根元から結び目まで: 頭の表面を、根元の向きから結び目の向きへ回しながら進む
      const r0 = Q[0], d0 = nrm([r0[0] - c0, r0[1] - c1, r0[2] - c2]), M2 = 10, head = [];
      for (let k = 0; k <= M2; k++) { const f = k / M2, d = nrm(V(d0, tN, f)), el = Math.asin(clamp(d[1], -1, 1)) / D2, az = Math.atan2(d[0], d[2]) / D2; const q = push(sp(az, el)); head.push([c0 + (q[0] - c0) * 1.025, c1 + (q[1] - c1) * 1.025, c2 + (q[2] - c2) * 1.025]); }
      const tail = [];
      for (let k = 1; k <= Kt; k++) {
        const s2 = k / Kt, c = tailC(s2);
        if (bn) { // お団子: 結び目の外の球のまわりを巻く
          const cc = [tP[0] + tN[0] * bnR * 0.8, tP[1] + tN[1] * bnR * 0.8, tP[2] + tN[2] * bnR * 0.8], th2 = ph + s2 * Math.PI * 3, la = (u * 1.6) * Math.PI / 2 * (1 - s2 * 0.3), up = nrm([tS[1] * tN[2] - tS[2] * tN[1], tS[2] * tN[0] - tS[0] * tN[2], tS[0] * tN[1] - tS[1] * tN[0]]);
          tail.push([0, 1, 2].map((a) => cc[a] + bnR * (Math.cos(la) * (Math.cos(th2) * tS[a] + Math.sin(th2) * up[a]) + Math.sin(la) * tN[a] * 0.8)));
          continue;
        }
        const r = rb * (0.6 + clamp(+P.tsp ?? 0.6, 0, 2) * s2 * 1.6);
        tail.push([c[0] + Math.cos(ph) * r * tS[0] + Math.sin(ph) * r * tN[0], c[1], c[2] + Math.cos(ph) * r * tS[2] + Math.sin(ph) * r * tN[2]]);
      }
      Q = head.concat(tail);
    }
    // 三つ編み: 3 つの組に分け、組ごとに位相をずらした 8 の字で編む(結んだときは結び目から先、結ばないときは頭を離れてから)
    if (br) {
      const s0 = tie ? 11 / Q.length : 0.35, Nn = clamp(+P.brw || 8, 2, 20), A = hb * 0.055, cum = [0];
      for (let k = 1; k < Q.length; k++) cum.push(cum[k - 1] + Math.hypot(Q[k][0] - Q[k - 1][0], Q[k][1] - Q[k - 1][1], Q[k][2] - Q[k - 1][2]));
      const tot = cum[cum.length - 1] || 1, ctr = tie ? null : Q.map((q) => q);
      Q = Q.map((q, k) => { const s2 = cum[k] / tot; if (s2 <= s0) return q; const f = (s2 - s0) / (1 - s0), a = f * Nn * Math.PI * 2 + lane * (Math.PI * 2 / 3), base = tie ? tailC(f) : q, ox = tie ? tS : nrm([q[2] - c2, 0, -(q[0] - c0)]), oz = tie ? tN : nrm([q[0] - c0, 0, q[2] - c2]), w2 = Math.min(1, f * 6) * (1 - f * 0.4);
        return [0, 1, 2].map((m) => base[m] + (Math.sin(a) * A * ox[m] + Math.sin(2 * a) * A * 0.45 * oz[m]) * w2); });
    }
    // ウェーブ: 毛束の向きに直角に波打たせる(毛先だけのときは後半だけ)
    if (wv > 0 && !bn) {
      const n2 = clamp(+P.wf || 4, 1, 12), tips = +P.wt >= 1, A = hb * 0.07 * wv;
      Q = Q.map((q, k) => { const s2 = k / (Q.length - 1), f = tips ? smooth(0.55, 0.85, s2) : smooth(0.15, 0.35, s2); if (!f) return q; const o2 = nrm([q[0] - c0, 0, q[2] - c2]), sd2 = [o2[2], 0, -o2[0]], a = s2 * n2 * Math.PI * 2 + (i % 5) * 0.4; return [q[0] + (Math.sin(a) * sd2[0] + Math.cos(a) * o2[0] * 0.6) * A * f, q[1], q[2] + (Math.sin(a) * sd2[2] + Math.cos(a) * o2[2] * 0.6) * A * f]; });
    }
    Qs[ix] = Q;
  });
  // 飾り: 結び目(結ばないときは三つ編みの始まり)と、そこから先に縦に並べる
  const dk = Math.round(clamp(+P.dk || 0, 0, 5));
  if (dk && (tie || br)) { const dn = clamp(Math.round(+P.dn || 1), 1, 8);
    for (let k = 0; k < dn; k++) { const s2 = dn > 1 ? (k / dn) * 0.85 : 0, q = tie ? (bn ? [tP[0] + tN[0] * bnR * 0.2, tP[1] + bnR * 0.9, tP[2] + tN[2] * bnR * 0.2] : tailC(s2 * 0.9)) : atS(Qs[0].map((_, m) => [0, 1, 2].map((a) => Qs.reduce((t, Q) => t + (Q[Math.min(m, Q.length - 1)][a]), 0) / Qs.length)), 0.35 + s2 * 0.6);
      deco.push({ id: "hairdeco", pg: grp.id, p: q.map((x) => +(x + (tie ? 0 : 0)).toFixed(4)), n: tN.map((x) => +x.toFixed(3)), sh: dk, c: grp.dc || "#c0392b", z: +(hb * 0.2 * clamp(+P.ds || 1, 0.3, 3)).toFixed(4) }); } }
  items.forEach((it, ix) => {
    const u = it.u, i = it.i;
    let Q = Qs[ix];
    // 毛束の凹凸: 毛束ごとに頭から少し浮かせる(根元から毛先まで同じ割合)
    const bp = clamp(+P.bp || 0, 0, 1) * rnd((+P.s1 || 1) + 71, i) * 0.05;
    if (bp) for (let k = 0; k < Q.length; k++) { const q = Q[k]; Q[k] = [c0 + (q[0] - c0) * (1 + bp), c1 + (q[1] - c1) * (1 + bp), c2 + (q[2] - c2) * (1 + bp)]; }
    const nm = Q.map((q) => { const v = [q[0] - c0, q[1] - c1, q[2] - c2], l = Math.hypot(...v) || 1; return v.map((x) => +(x / l).toFixed(3)); });
    const vr = clamp(+P.vr || 0, 0, 1), wv = it.thin ? 0.3 + rnd((+P.s1 || 1) + 57, i) * 0.15 : 1 + vr * (rnd(+P.s1 || 1, i) * 2 - 1) * 0.5, tv = 1 + vr * (rnd(+P.s2 || 2, i) * 2 - 1) * 0.3;
    // ハイライト(天使の輪): 頭の上で同じ高さに帯がそろうように、毛束ごとに「その高さを通る所」を根元〜毛先の割合で求める。
    //  位置 0 = 頭のてっぺん、1 = 耳の高さ。幅は頭の上の角度(位置と同じ目盛り)。その高さを通らない毛束には付けない
    const HL = o.spec.hairHL; let hl = null;
    if (HL?.on) {
      const E = 90 * (1 - clamp(+(HL.p ?? 0.9), 0, 1.5)) + 11.7 * (Q.length ? 1 - (Math.max(...Q.map((q) => Math.abs(q[2] - c2))) / (Math.max(...Q.map((q) => Math.hypot(q[0] - c0, q[2] - c2))) || 1)) ** 2 : 0), Wd = 90 * clamp(+(HL.w ?? 0.3), 0.01, 0.7), cum = [0];
      for (let k = 1; k < Q.length; k++) cum.push(cum[k - 1] + Math.hypot(Q[k][0] - Q[k - 1][0], Q[k][1] - Q[k - 1][1], Q[k][2] - Q[k - 1][2]));
      const elv = Q.map((q) => Math.asin(clamp((q[1] - c1) / (Math.hypot(q[0] - c0, q[1] - c1, q[2] - c2) || 1), -1, 1)) / D2);
      const tAt = (e) => { for (let k = 1; k < Q.length; k++) if (elv[k - 1] >= e && elv[k] < e) { const f = (elv[k - 1] - e) / (elv[k - 1] - elv[k] || 1); return (cum[k - 1] + f * (cum[k] - cum[k - 1])) / (cum[cum.length - 1] || 1); } return null; };
      const tm = tAt(E), t0 = tAt(E + Wd / 2) ?? (elv[0] < E + Wd / 2 ? 0 : null), t1 = tAt(E - Wd / 2) ?? 1;
      // 毛束ごとに帯の高さと幅を少しずらす(全部の毛束で一直線にそろうと、縫い目のような線に見える)
      if (tm != null && t0 != null) { const q = (x, st) => +(Math.round(x / st) * st).toFixed(3), bw = clamp(t1 - t0, 0.01, 0.6); hl = { c: HL.c || hlDef(grp.c || o.spec.hairC || "#3b2a24"), p: q(clamp(tm + (rnd((+P.s1 || 1) + 91, i) - 0.5) * bw * 0.4, 0.02, 0.95), 0.04), w: q(bw * (0.8 + rnd((+P.s1 || 1) + 97, i) * 0.4), 0.02), s: Math.floor(rnd((+P.s1 || 1) + 101, i) * 4) }; }
    }
    out.push({ id: "strand", pg: grp.id, sk: i, ...(grp.bg ? { nr: 1 } : {}), ...(it.vl ? { vl: 1 } : {}), pts: Q.map((q) => q.map((x) => +x.toFixed(4))), nm, c: grp.c || o.spec.hairC || "#3b2a24", ...(hl ? { hl } : {}), ...(HL ? { lk: { gl: +(HL.gl ?? 0.5), sc: +(HL.sc ?? 0.5), ...(+HL.tg ? { tc: HL.tc || "#ffffff", tg: +HL.tg } : {}) } } : {}), w: +(it.hw ? it.hw * clamp((+P.w || 1) / 2.6, 0.2, 2) : aw * 0.5 * clamp(+P.w || 1, 0.2, 4) * wv).toFixed(5),
      //  太さは根元の点から広がり、まん中を過ぎても太いまま保ち、毛先の近くで細くとがる(tp で毛先の細さ)。平らな断面は横に広げる
      th: +clamp(P.sec === "round" ? 1 : (+P.th || 0.3) * tv, 0.05, 1).toFixed(3), wd: P.sec === "flat" ? 2 : 1, sec: P.sec === "tri" || P.sec === "dia" ? P.sec : P.sec === "flat" || P.sec === "round" ? undefined : "dia", tp: clamp(+P.tp, 0, 1),
      wc: (() => { const tq = clamp(+P.tp, 0, 1); return (grp.bg ? [[0, 0.05], [0.04, 0.33], [0.1, 0.52], [0.2, 0.74], [0.32, 0.92], [0.45, 1.04], [0.54, 1.05], [0.64, 0.97], [0.74, 0.8], [0.84, 0.55], [0.93, 0.27], [1, 0.02]] /* 前髪: 眉のあたりから毛先へ、斜めに細くなる(すき間の両わきが、まっすぐ下へ落ちないように) */ : [[0, 0.05], [0.04, 0.33], [0.1, 0.5], [0.2, 0.68], [0.32, 0.83], [0.45, 0.95], [0.55, 1], [0.7, 0.97], [0.8, 0.88], [0.9, 0.6], [0.96, 0.3], [1, 0.02]]).map(([t, v]) => [t, +(t < 0.6 ? v : Math.max(1 - tq, v)).toFixed(3)]); })(), cu: Math.round((+P.arch || 0) * 100), tw: Math.round(+P.tw || 0) });
  });
  return out.concat(deco);
}
// 2D の絵を、髪・顔・服などのまとまりごとに並べ直して、テクスチャの画面に戻る
async function relayTex() {
  const o = st.texO; if (!o || st.busy) return; if (o.kind === "doll") { notify("骨の入った人物は、壊さないように、絵の並びを変えません。このまま塗る・投影することができます", "info"); return; } const mx = Math.max(2048, ...[...texMats(o).values()].flat().map((m) => m?.map?.image?.width || 0)); closeTex(); busy(T("絵を並べ直しています")); pushUndo();
  try { await rebake(o, { ts: mx > 2048 ? 4096 : 2048, pad: 6 }, (p) => busy(`${T("絵を並べ直しています")} ${Math.round(p * 100)}%`)); } catch (e) { console.warn("[CCA 3D] relay", e); notify(`${T("できませんでした")}: ${e.message}`, "error"); } finally { busy(""); }
  if (st.objs.includes(o)) openTexture(o);
}
// テクスチャの作業画面を開く。want = { part: 部品の番号 } か { cat: 分類(hair・cloth・acc など) }
function openTexture(o, want = {}) {
  if (!o) return;
  if (o.hidden) { o.hidden = false; o.node.visible = true; renderLayers(); need(); } // 隠してある物を塗るときは、見えるようにする
  if (o.kind !== "doll") {
    if (o.kind === "path") { notify("パスは、先に「メッシュに変換」してから塗ります", "info"); return; }
    if (![...texMats(o).values()].length) { notify("この 3D には絵がありません。「3D を整える」の「色(テクスチャ)」の ⚙ を押し、「色の扱い」を「きれいに並べ直して焼き写す」にして「✨ 整える」を押すと、塗れるようになります", "info"); return; }
    o.spec ||= {};
  }
  const names = [...texMats(o).keys()], key = o.node.userData.vm?.key || o.spec.model, parts = o.kind === "doll" ? D.partsOf(key) : []; let mat = null;
  if (want.part != null) {
    const p = parts[want.part], M = o.node.userData.vm, own = new Set((M?.C?.meshes || []).filter((m, i) => M.T?.meshPart?.[i] === p?.key));
    o.node.traverse((m) => { if (mat || !m.isMesh || !(own.has(m) || m.userData.pk === p?.key)) return; for (const mt of [].concat(m.material)) if (mt?.name && names.includes(mt.name)) { mat = mt.name; break; } });
    if (!mat) { notify(T("この部品には絵がありません"), "warn"); return; }
  } else if (want.cat) {
    // その分類の絵のうち、いちばん広く使われている物を開く
    const n = new Map(); for (const { m, P, G } of D.posedMeshes(THREE, o.node, g.cam.layers)) for (const [mt, a, z] of G) { const I = m.geometry.index?.array; let s = 0; for (let t = a; t + 2 < z; t += 3) { const A = (I ? I[t] : t) * 3, B = (I ? I[t + 1] : t + 1) * 3, C = (I ? I[t + 2] : t + 2) * 3, x1 = P[B] - P[A], y1 = P[B + 1] - P[A + 1], z1 = P[B + 2] - P[A + 2], x2 = P[C] - P[A], y2 = P[C + 1] - P[A + 1], z2 = P[C + 2] - P[A + 2]; s += Math.hypot(y1 * z2 - z1 * y2, z1 * x2 - x1 * z2, x1 * y2 - y1 * x2); } n.set(mt.name, (n.get(mt.name) || 0) + s); }
    mat = names.filter((x) => parts.find((y) => x.includes(y.key) || y.key.includes(x))?.cat === want.cat || (want.cat === "hair" && /hair/i.test(x))).sort((a, b) => (n.get(b) || 0) - (n.get(a) || 0))[0] || null;
  }
  if (o.id !== st.sel) selectObj(o.id);
  st.texO = o; applyNprTo(o, true); openTex({ THREE, D, g, ui, notify: (m, k) => ctx?.notify?.(m, k || "info"), confirm, ctx: () => ctx, texMats, texLabel, pushUndo, touch, need, needPaint, paintMark, applyLow, setBg: (b) => { st.texBg = b; applyLight(); }, camAngles, setCam, fitTo, bakeAO: paintBakeAO, relay: o.kind === "doll" && !rigged(o) ? null : relayTex,
    others: (x) => st.objs.filter((y) => y !== x),
    enter: () => {
      st.texKeep = { noFrame: st.noFrame, walk: st.light.walk, phys: st.physOn, draw: st.draw }; if (st.edit) endEdit(); if (st.path) stopPathDraw(); st.tl.play = false; st.light.walk = false; st.physOn = false; st.draw = null; hdClear(); st.dpOpen = null; st.tplSel = null; st.noFrame = true; st.joint = null; g.tc.detach(); updateOverlays(); placeBxh(); applyLow(); g.renderer.domElement.style.cursor = "";
    },
    leave: (x) => { const k = st.texKeep || {}; st.noFrame = k.noFrame; st.light.walk = k.walk; st.physOn = k.phys; st.texO = null; st.texBg = null; applyLight(); if (x.kind === "doll") refill(x); else { if (!Object.keys(x.spec || {}).length) x.spec = undefined; x.painted = true; applyMats(x); } attachGizmo(); updateOverlays(); placeBxh(); renderSide(); applyLow(); resize(); need(); },
  }, o, mat);
}
// 流れの点の列(グループごと): 画面に点を出すときと、ドラッグで動かすときに使う(頭の関節から見た位置)
const PH_FLOW = new Map();
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a || 1), 0, 1); return t * t * (3 - 2 * t); };
// ハイライトの色の初期値: 髪の色を明るくした色
function hlDef(c) { // つやの色: 白ではなく、髪の色を明るく鮮やかにした色(青系は水色へ、赤〜茶は黄みへ少し寄せる)
  const x = new THREE.Color(c), h = {}; x.getHSL(h); const H = h.h * 360, d = h.s < 0.08 ? 0 : H > 195 && H < 290 ? -Math.min(18, H - 195) : H < 40 || H > 340 ? 7 : 0;
  x.setHSL((((H + d) % 360) + 360) % 360 / 360, h.s < 0.08 ? h.s : d > 0 ? h.s * 0.95 : Math.min(1, h.s * 1.2 + 0.12), h.l < 0.5 ? Math.min(0.72, h.l + 0.27) : h.l + (1 - h.l) * 0.6); return "#" + x.getHexString(); }
function phApply(o, id) {
  const grp = (o.spec.phair || []).find((x) => x.id === id);
  o.spec.acc = (o.spec.acc || []).filter((a) => a.pg !== id);
  if (grp) o.spec.acc.push(...phGen(o, grp));
  if (!o.spec.acc.length) delete o.spec.acc;
}
function phairH(o) {
  const L = o.spec.phair || [], si = L.findIndex((x) => x.id === st.phSel), cur = L[si];
  const bi = (o.spec.acc || []).findIndex((a) => a.id === "hbase"), bh = bi >= 0 ? o.spec.acc[bi] : null;
  let h = `<h5>${esc(T("毛束で髪を作る"))}</h5><div class="note">${esc(T("髪型を選ぶと、元の髪を消して、その髪型で作り直します。消した髪は「パーツ」で表示に戻せます"))}</div><div class="row" style="flex-wrap:wrap">${PH_SETS.map(([id, l]) => `<button data-phnew="${id}" title="${esc(T("元の髪を消して、この髪型で作り直します"))}">${esc(T(l))}</button>`).join("")}</div>`;
  if (bh) h += `<h5>${esc(T("ベースヘアー"))}</h5>${fl("色", col(`acc.${bi}.c`, bh.c || o.spec.hairC || "#3b2a24"))}${rg(`acc.${bi}.fe`, "生え際の高さ(前)", -10, 70, 1, bh.fe ?? 28, "おでこの生え際の高さです(度)")}${rg(`acc.${bi}.se`, "生え際の高さ(横)", -40, 50, 1, bh.se ?? -6, "耳の上の生え際の高さです(度)")}${rg(`acc.${bi}.be`, "生え際の高さ(後ろ)", -75, 30, 1, bh.be ?? -48, "えり足の高さです(度)")}${rg(`acc.${bi}.off`, "頭からの離れ具合", 1, 1.15, 0.005, bh.off ?? 1.03, "1 が頭の表面です")}`;
  if (bh || L.length) {
    const HL = o.spec.hairHL || {};
    h += `<h5>${esc(T("髪の見た目"))}</h5>${rg("phl.gl", "つや", 0, 1, 0.01, HL.gl ?? 0.5, "毛束のふちの光と、ハイライトの明るさです")}${rg("phl.sc", "毛の筋の濃さ", 0, 1, 0.01, HL.sc ?? 0.5, "毛の筋の模様の濃さです(0.5 がふつう、1 で筋がいちばん濃くなります)")}${fl("毛先の色", col("phl.tc", HL.tc || hlDef(bh?.c || o.spec.hairC || "#3b2a24")))}${rg("phl.tg", "毛先の色の強さ", 0, 1, 0.01, HL.tg ?? 0, "毛束の半分あたりから毛先へ、毛先の色に近づけます(0 で使いません)")}`;
    h += `<h5>${esc(T("ハイライト"))}</h5>${ck("phl.on", "ハイライトを付ける", !!HL.on, "毛束の明るい所に、横切る帯の光(天使の輪)を付けます")}`;
    if (HL.on) h += `${fl("ハイライトの色", col("phl.c", HL.c || hlDef(bh?.c || o.spec.hairC || "#3b2a24")))}${rg("phl.p", "ハイライトの位置", 0, 1.5, 0.01, HL.p ?? 0.9, "頭のどの高さに付けるかです(0 で頭のてっぺん、1 で耳の高さ)")}${rg("phl.w", "ハイライトの幅", 0.02, 0.7, 0.01, HL.w ?? 0.3, "帯の上下の幅です(位置と同じ目盛り)")}`;
  }
  // 部品(積み木)を足す: 分類ごとに並べる
  h += `<h5>${esc(T("部品を足す"))}</h5>` + [...new Set(PH_PRE.map((x) => x[1]))].map((cat) => `<div class="row" style="flex-wrap:wrap;align-items:center"><span class="lbl" style="min-width:4em">${esc(T(cat))}</span>${PH_PRE.filter((x) => x[1] === cat).map(([id, , l]) => `<button data-phadd="${id}" title="${esc(T("この部品を足します"))}">＋ ${esc(T(l))}</button>`).join("")}</div>`).join("");
  if (L.length) h += `<div class="acclist">${L.map((x, i) => `<div class="ly${x.id === st.phSel ? " on" : ""}"><span class="ln" style="flex:1;cursor:pointer" data-phsel="${esc(x.id)}">${esc(T(x.pl || PH_KIND[x.kind]?.[0] || "髪"))} ${i + 1}</span>
    <input type="color" data-k="phr.${i}.c" value="${esc(x.c || o.spec.hairC || "#3b2a24")}" title="${esc(T("色"))}">
    <button data-phdup="${i}" title="${esc(T("このグループを複製します"))}">⧉</button><button data-phdel="${i}" title="${esc(T("このグループを消します"))}">✕</button></div>`).join("")}</div>`;
  if (cur) {
    const P = { ...Object.fromEntries(PH_P.map((x) => [x[0], x[5]])), ...PH_KIND[cur.kind]?.[1], ...cur };
    h += `<div class="row"><button data-c="dphroot" class="${st.draw === "phroot" ? "on" : ""}" title="${esc(T("頭のガイドの上をドラッグして、このグループの根元の位置(中心点・位置)を動かします"))}">✋ ${esc(T("画面で根元を動かす"))}</button><button data-c="dphflow" class="${st.draw === "phflow" ? "on" : ""}" title="${esc(T("毛束の途中に出る点をドラッグして、髪の流れを曲げます(肩の前に出すこともできます)"))}">〰 ${esc(T("画面で流れを動かす"))}</button></div>`;
    if (st.draw === "phflow") {
      const fmode = st.phFlowMode || "pt", one = st.phStrand?.g === cur.id;
      h += `<div class="row"><button data-phfm="pt" class="${fmode === "pt" ? "on" : ""}" title="${esc(T("動かした点だけが動き、前後はなめらかにつながります"))}">${esc(T("単点"))}</button><button data-phfm="ch" class="${fmode === "ch" ? "on" : ""}" title="${esc(T("動かした点から毛先までの点が、ひとつながりで回ります(長さは変わりません)"))}">${esc(T("チェーン"))}</button></div>`;
      h += `<div class="row">${[["0", "正面"], ["90", "左"], ["-90", "右"], ["180", "後ろ"]].map(([a, l]) => `<button data-phview="${a}" title="${esc(T("人物をこの向きから見ます"))}">${esc(T(l))}</button>`).join("")}</div>`;
      h += `<div class="row"><button data-phfreset="1" title="${esc(T(one ? "選んでいる毛束の流れを元に戻します" : "このグループの流れを元に戻します(1 本ごとに動かした分も戻ります)"))}">↺ ${esc(T(one ? "この毛束の流れを元に戻す" : "流れを元に戻す"))}</button>${one ? `<button data-phfone="0" title="${esc(T("毛束の選択を外して、グループ全体の点に戻ります"))}">${esc(T("グループの点に戻る"))}</button>` : ""}</div>`;
      h += `<div class="note">${esc(T(one ? "選んだ毛束だけの点です。ドラッグすると、この毛束だけが曲がります。" : "点をドラッグすると、グループの毛束がまとめて曲がります。毛束をクリックすると、その毛束だけの点に切り替わります。"))}</div>`;
    }
    h += fl("断面形状", sel(`phr.${si}.sec`, PH_SEC, P.sec || "dia")) + fl("飾りの色", `<input type="color" data-k="phr.${si}.dc" value="${esc(cur.dc || "#c0392b")}">`);
    for (const [k, l, a, z, stp, def, tip] of PH_P) h += rg(`phr.${si}.${k}`, l, a, z, stp, P[k] ?? def, tip);
  }
  return h;
}
function modelOpts(cur) {
  const keys = [...D.MODELS.map((m) => m[0]), ...st.fileList.filter((f) => isVrm(f.value)).map((f) => f.value)];
  if (cur && !keys.includes(cur)) keys.push(cur);
  return keys.map((k) => [k, D.isBuiltinModel(k) ? T(D.modelName(k)) : D.modelName(k)]);
}
// 人物に描く: 模様の塗り(「髪」「服」タブ)と、髪の毛束(「髪」タブ)
function texMats(o) {
  const out = new Map();
  o?.node?.traverse((m) => { if (!m.isMesh || !m.visible || m.userData.helper) return; for (const mt of [].concat(m.material)) { if (!mt || mt.isOutline || !mt.name || out.has(mt.name)) continue; const tx = mt.uniforms?.map?.value || mt.map; if (tx?.image || (m.geometry?.attributes?.uv && D.ensureMap(THREE, mt))) out.set(mt.name, mt); } });
  return out;
}
const texMat = (o, name) => texMats(o).get(name) || null;
function texLabel(o, name) {
  if (o.kind !== "doll") return T(name);
  const key = o.node.userData.vm?.key || o.spec.model, p = D.partsOf(key).find((x) => name.includes(x.key) || x.key.includes(name));
  return p ? (p.raw ? p.label : T(p.label)) + (p.num ? ` ${p.num}` : "") : name.replace(/^N00_(CCA_)?/, "");
}
async function paintBakeAO(o, k) {
  const mt = texMat(o, k), bt = mt?.uniforms?.map?.value || mt?.map; if (!mt || !bt?.image) return null;
  const r = g.renderer, W = Math.min(2048, bt.image.width || 1024), H = Math.min(2048, bt.image.height || 1024), flip = bt.flipY !== false && bt.flipY;
  const meshes = []; o.node.updateMatrixWorld(true);
  o.node.traverse((m) => { if (!m.isMesh || !m.visible || m.userData.helper || !m.geometry?.attributes?.position) return; let p = m, vis = true; while (p && p !== o.node) { if (!p.visible) vis = false; p = p.parent; } if (!vis) return;
    if (![].concat(m.material).some((q) => q && q.visible !== false && q.colorWrite !== false && (q.opacity ?? 1) > 0.05 && !q.isOutline)) return; meshes.push(m); });
  const tgt = meshes.filter((m) => [].concat(m.material).some((q) => q?.name === mt.name) && m.geometry.attributes.uv); if (!tgt.length) return null;
  const HF = { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false };
  const pos = new THREE.WebGLRenderTarget(W, H, { ...HF, type: THREE.FloatType }), nrm = new THREE.WebGLRenderTarget(W, H, { ...HF, type: THREE.FloatType }), acc = new THREE.WebGLRenderTarget(W, H, HF);
  const vs = `#include <common>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
varying vec3 vW; varying vec3 vN;
void main() {
  #include <skinbase_vertex>
  #include <beginnormal_vertex>
  #include <morphnormal_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <morphtarget_vertex>
  #include <skinning_vertex>
  vW = (modelMatrix * vec4(transformed, 1.0)).xyz; vN = normalize(mat3(modelMatrix) * objectNormal);
  vec2 u = uv; ${flip ? "" : "u.y = 1.0 - u.y;"} gl_Position = vec4(u.x * 2.0 - 1.0, 1.0 - u.y * 2.0, 0.0, 1.0);
}`;
  const mk = (out) => new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: `varying vec3 vW; varying vec3 vN; void main() { gl_FragColor = ${out}; }`, side: THREE.DoubleSide, depthTest: false, depthWrite: false });
  const mPos = mk("vec4(vW, 1.0)"), mNrm = mk("vec4(normalize(vN), 1.0)");
  const uvScene = new THREE.Scene(), cam0 = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const saved = r.getRenderTarget(), sc0 = r.getClearColor(new THREE.Color()), sa0 = r.getClearAlpha(), ac0 = r.autoClear;
  const clones = tgt.map((m) => { const q = m.isSkinnedMesh ? new THREE.SkinnedMesh(m.geometry, mPos) : new THREE.Mesh(m.geometry, mPos); if (m.isSkinnedMesh) q.bind(m.skeleton, m.bindMatrix); q.morphTargetInfluences = m.morphTargetInfluences; q.morphTargetDictionary = m.morphTargetDictionary; q.matrixAutoUpdate = false; q.matrix.copy(m.matrixWorld); q.matrixWorld.copy(m.matrixWorld); q.frustumCulled = false; uvScene.add(q); return q; });
  r.setClearColor(0x000000, 0); r.autoClear = true;
  r.setRenderTarget(pos); r.clear(); r.render(uvScene, cam0);
  for (const q of clones) q.material = mNrm; r.setRenderTarget(nrm); r.clear(); r.render(uvScene, cam0);
  const box = new THREE.Box3(); for (const m of meshes) { let b; if (m.isSkinnedMesh) { m.computeBoundingBox(); b = m.boundingBox; } else { m.geometry.computeBoundingBox?.(); b = m.geometry.boundingBox; } if (b) box.union(b.clone().applyMatrix4(m.matrixWorld)); }
  const ctr = box.getCenter(new THREE.Vector3()), rad = box.getSize(new THREE.Vector3()).length() * 0.55 + 1e-3;
  const dsc = new THREE.Scene(); const dclone = meshes.map((m) => { const q = m.isSkinnedMesh ? new THREE.SkinnedMesh(m.geometry, null) : new THREE.Mesh(m.geometry, null); if (m.isSkinnedMesh) q.bind(m.skeleton, m.bindMatrix); q.morphTargetInfluences = m.morphTargetInfluences; q.morphTargetDictionary = m.morphTargetDictionary; q.matrixAutoUpdate = false; q.matrix.copy(m.matrixWorld); q.matrixWorld.copy(m.matrixWorld); q.frustumCulled = false; dsc.add(q); return q; });
  const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }); for (const q of dclone) q.material = dm;
  const DS = 1024, drt = new THREE.WebGLRenderTarget(DS, DS, { depthBuffer: true });
  const dcam = new THREE.OrthographicCamera(-rad, rad, rad, -rad, 0.001, rad * 2.2);
  const fsq = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { pm: { value: pos.texture }, nm: { value: nrm.texture }, dmap: { value: drt.texture }, vp: { value: new THREE.Matrix4() }, dir: { value: new THREE.Vector3() }, bias: { value: 0.004 } },
    vertexShader: "varying vec2 vU; void main(){ vU = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: `#include <packing>
uniform sampler2D pm, nm, dmap; uniform mat4 vp; uniform vec3 dir; uniform float bias; varying vec2 vU;
void main() { vec4 p = texture2D(pm, vU); if (p.a < 0.5) discard; vec3 n = normalize(texture2D(nm, vU).xyz); float dn = dot(n, dir), c = abs(dn);
  vec3 sn = dn >= 0.0 ? n : -n; vec4 q = vp * vec4(p.xyz + sn * ${(0.01 * rad).toFixed(5)}, 1.0); vec3 s = q.xyz / q.w * 0.5 + 0.5; float d = unpackRGBAToDepth(texture2D(dmap, s.xy));
  float v = s.z - bias <= d ? 1.0 : 0.0; gl_FragColor = vec4(v * c, c, 0.0, 1.0); }`,
    blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, transparent: true }));
  const qsc = new THREE.Scene(); qsc.add(fsq);
  r.setRenderTarget(acc); r.clear(); r.autoClear = false;
  const N = 64, gold = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < N; i++) {
    const y = 1 - (2 * (i + 0.5)) / N, rr = Math.sqrt(1 - y * y), a = gold * i, d = new THREE.Vector3(Math.cos(a) * rr, y, Math.sin(a) * rr);
    dcam.position.copy(ctr).addScaledVector(d, rad * 1.1); dcam.lookAt(ctr); dcam.updateMatrixWorld(); dcam.updateProjectionMatrix();
    r.setRenderTarget(drt); r.setClearColor(0xffffff, 1); r.clear(); r.render(dsc, dcam);
    fsq.material.uniforms.vp.value.multiplyMatrices(dcam.projectionMatrix, dcam.matrixWorldInverse); fsq.material.uniforms.dir.value.copy(d);
    r.setRenderTarget(acc); r.render(qsc, cam0);
    if (i % 8 === 7) await new Promise((q) => setTimeout(q, 0));
  }
  const buf = new Uint16Array(W * H * 4); r.readRenderTargetPixels(acc, 0, 0, W, H, buf);
  const pa = new Float32Array(W * H * 4); r.readRenderTargetPixels(pos, 0, 0, W, H, pa);
  r.setRenderTarget(saved); r.setClearColor(sc0, sa0); r.autoClear = ac0;
  for (const x of [pos, nrm, acc, drt]) x.dispose(); mPos.dispose(); mNrm.dispose(); dm.dispose(); fsq.geometry.dispose(); fsq.material.dispose();
  const h2f = THREE.DataUtils.fromHalfFloat, cv = document.createElement("canvas"); cv.width = W; cv.height = H; const cx = cv.getContext("2d"), id = cx.createImageData(W, H);
  const VV = new Float32Array(W * H).fill(-1), smp = []; for (let i = 0; i < W * H; i++) { if (pa[i * 4 + 3] < 0.5) continue; const w = h2f(buf[i * 4 + 1]); VV[i] = w > 1e-4 ? h2f(buf[i * 4]) / w : 1; if (!(i % 7)) smp.push(VV[i]); }
  smp.sort((a2, b2) => a2 - b2); const top = Math.max(0.05, smp[Math.floor(smp.length * 0.95)] || 1);
  for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++) { const i = (yy * W + xx) * 4, o2 = i; if (VV[i / 4] < 0) continue;
    const v = Math.min(1, VV[i / 4] / top), c = Math.round(255 * Math.pow(v, 1.4)); id.data[o2] = c; id.data[o2 + 1] = c; id.data[o2 + 2] = c; id.data[o2 + 3] = 255; }
  cx.putImageData(id, 0, 0);
  const cp = document.createElement("canvas"); cp.width = W; cp.height = H; cp.getContext("2d").drawImage(cv, 0, 0);
  cx.globalCompositeOperation = "destination-over"; for (let s2 = 1; s2 <= 3; s2++) for (const [ox, oy] of [[s2, 0], [-s2, 0], [0, s2], [0, -s2]]) cx.drawImage(cp, ox, oy);
  return cv;
}
const texBtnH = (cat = "") => `<div class="row"><button data-c="texwin" data-pcat="${cat}" title="${esc(T("人物の絵(肌・髪・服・目など)を、3D と 2D の画面で塗る作業画面を開きます(選んでいる人物だけに付きます)"))}">🖌 ${esc(T("テクスチャを塗る"))}</button></div>`;
function hairToolsH(o) {
    return ""; // 非表示
  const sheet = st.dkind === "sheet", sk = (o.spec.acc || []).map((x, i) => [x, i]).filter(([x]) => x.id === "strand"), si = st.accSel != null && o.spec.acc?.[st.accSel]?.id === "strand" ? st.accSel : null;
  let h = `<h5>${esc(T("毛束を描く"))}</h5><div class="row"><button data-c="dhair" class="${st.draw === "hair" ? "on" : ""}" title="${esc(T("頭のまわりをなぞるか、点を置くと、その線を通る毛束になります。描いている間は、できあがりの形が画面に出ます"))}">〰 ${esc(T("毛束を描く"))}</button></div>
      <div class="row" style="margin-top:4px"><input type="color" data-x="dcol" value="${esc(st.drawC || (st.draw === "hair" ? o.spec.hairC : "") || "#ff6699")}" oninput="this.dataset.v=this.value"><span>${esc(T("太さ"))}</span><input type="number" data-x="dsz" min="1" max="64" value="${st.drawW || 8}" title="${esc(T("太さ"))}" style="width:4.2em;flex:none"></div>
      ${st.draw === "hair" ? `<div class="row" style="margin-top:4px"><span>${esc(T("描き方"))}</span><select data-x="dmode">${[["pen", "ペンでなぞる"], ["pt", "点を置く"]].map(([k, l]) => `<option value="${k}"${hdPen() === (k === "pen") ? " selected" : ""}>${esc(T(l))}</option>`).join("")}</select></div>
      <div class="row" style="margin-top:4px"><label class="ck" title="${esc(T("頭を包む形(ガイド)の上に描きます。頭や今の髪の凹凸に引っかからず、なめらかな線になります。ガイドの下は、そのまま下へのびています"))}"><input type="checkbox" data-x="dgd"${gdOn() ? " checked" : ""}> <span>${esc(T("ガイドに描く"))}</span></label><span title="${esc(T("ガイドの大きさです(%)。100 で頭の表面、大きいほど頭から離れた所に描きます"))}">${esc(T("ガイドの大きさ"))}</span><input type="number" data-x="dgs" min="90" max="200" step="1" value="${st.dgs ?? 112}" style="width:4.2em;flex:none"></div>
      <div class="row" style="margin-top:4px"><span>${esc(T("作るもの"))}</span><select data-x="dkind">${[["strand", "毛束"], ["sheet", "髪の面"]].map(([k, l]) => `<option value="${k}"${(st.dkind || "strand") === k ? " selected" : ""}>${esc(T(l))}</option>`).join("")}</select></div>
      <div class="row" style="margin-top:4px"><label class="ck" title="${esc(T("置いた毛束と左右が逆の毛束を、もう 1 本いっしょに作ります"))}"><input type="checkbox" data-x="dmir"${st.drawMir ? " checked" : ""}> <span>${esc(T("左右対称に作る"))}</span></label>${sheet ? `<label class="ck" title="${esc(T("最初の線と最後の線をつないで、頭をぐるっと囲む面にします(線が 3 本以上のとき)"))}"><input type="checkbox" data-x="dcl"${st.drawCl ? " checked" : ""}> <span>${esc(T("輪にする"))}</span></label>` : ""}</div>
      <div class="row" style="margin-top:4px"><span>${esc(T("部位"))}</span>${`<select data-x="dpt">${HAIR_PARTS.map(([k, l]) => `<option value="${k}"${(st.dpt || "") === k ? " selected" : ""}>${esc(T(l))}</option>`).join("")}</select>`}</div>
      <div class="row" style="margin-top:4px;flex-wrap:wrap">${(sheet ? [["wr", "根元の幅", 100, "面の根元の幅です(%)。置いた線の間隔を 100 としたときの割合です"], ["wm", "中間の幅", 100, "面のまん中あたりの幅です(%)"], ["wt", "毛先の幅", 80, "面の毛先の幅です(%)。小さいほど、先がすぼまります"]] : [["wr", "根元の太さ", 100, "根元の太さです(%)。「太さ」を 100 としたときの割合です"], ["wm", "中間の太さ", 58, "毛束のまん中あたりの太さです(%)"], ["wt", "毛先の太さ", 15, "毛先の太さです(%)。小さいほど、先がとがります"], ["th", "厚み", 100, "100 で丸い筒、小さいほど平らな面になります(%)"], ["wd", "横の広がり", 100, "100 より大きくすると、毛束が横に広がって幅のある面になります(%)"], ...HD_SHAPE.map(([k, l, , , d0, tip]) => [k, l, d0, tip])]).map(([k, l, d0, tip]) => `<span title="${esc(T(tip))}">${esc(T(l))}</span><input type="number" data-x="d${k}" min="${HD_LIM[k]?.[0] ?? 0}" max="${HD_LIM[k]?.[1] ?? 300}" value="${(sheet ? st.dps : st.dp)?.[k] ?? d0}" style="width:4.2em;flex:none">`).join("")}</div>
      <div class="row" style="margin-top:4px">${sheet ? `<button data-c="hdnext"${(st.hd?.pts.length || 0) < 2 ? " disabled" : ""} title="${esc(T("今の線を確定して、次の線を引き始めます(Shift+Enter キー)"))}">${esc(T("次の線へ"))}</button>` : ""}<button data-c="hdok" class="pri"${(sheet ? hdLineN() < 2 : (st.hd?.pts.length || 0) < 2) ? " disabled" : ""} title="${esc(T(sheet ? "置いた線をつないだ面を作ります(Enter キー・ダブルクリックでも作れます)" : "置いた点を通る毛束を作ります(Enter キー・ダブルクリックでも作れます)"))}">${esc(T(sheet ? "髪の面を作る" : "毛束を作る"))}</button><button data-c="hdundo"${st.hd?.pts.length || st.hd?.lines.length ? "" : " disabled"} title="${esc(T("最後に置いた点を取り消します(Backspace キー)"))}">${esc(T("1 点戻す"))}</button><button data-c="hdcancel"${st.hd?.pts.length || st.hd?.lines.length ? "" : " disabled"} title="${esc(T("置いた点を全部やめます(Esc キー)"))}">${esc(T("やめる"))}</button></div>
      ${sheet && hdPen() ? `<div class="note">${esc(T("ペンでなぞるときは、1 本なぞり終えると次の線に移ります。"))}</div>` : ""}${sheet ? `<div class="note">${esc(T("髪の根元から毛先へ向かう線を、頭をなぞるように 1 本ずつ引きます。1 本引いたら「次の線へ」を押して、横に少しずらして次の線を引きます。線と線のあいだが 1 枚の面になります。\n・2 本以上の線で「髪の面を作る」(Enter キー・ダブルクリック)を押すと、人物の髪になります。\n・「輪にする」は、頭を一周するように 3 本以上の線を置くときに使います。\n・できた面は、下の一覧で、色・位置・幅の変わり方を変えたり、「点を直す」で線の点を動かしたりできます。")).replace(/\n/g, "<br>")}</div>` : hdPen() ? `<div class="note">${esc(T("頭のまわりをドラッグしてなぞると、なぞった線が 1 本の毛束になります。根元から毛先へ向かってなぞります。\n・「ガイドに描く」を入れると、頭を包む形の上に描けるので、線がなめらかになります。ガイドから外れた所は、空中に描けます。\n・できた毛束は、下の「描いた毛束」の一覧で、色・太さ・毛先の巻き・うねり・ねじれ・位置を変えたり、✕ で消したりできます。\n・頭やガイドに当たらないドラッグは、これまでどおりカメラの操作です。")).replace(/\n/g, "<br>")}</div>` : `<div class="note">${esc(T("頭の上をクリックして点を置くと、その点を通る毛束の形が画面に出ます。ドラッグするとなぞって点を置けます。頭から外れた所をクリックすると、空中にも点を置けます。\n・「毛束を作る」(Enter キー・ダブルクリック)で、人物の毛束になります。置いている間は、人物には付きません。\n・できた毛束は、下の「描いた毛束」の一覧で、色・太さ・毛先の細さ・位置を変えたり、✕ で消したりできます。\n・頭に当たらないドラッグは、これまでどおりカメラの操作です。")).replace(/\n/g, "<br>")}</div>`}` : ""}`;
  if (sk.length) {
      h += `<h5>${esc(T("描いた毛束"))}(${sk.length})</h5><div class="acclist">${sk.map(([x, i], n) => `<div class="ly${si === i ? " on" : ""}"><span class="ln" data-c="sksel" data-i="${i}" style="cursor:pointer">${esc(T(D.sheetOn(x) ? "髪の面" : "毛束"))} ${n + 1}${x.pt ? `(${esc(T(HAIR_PARTS.find(([k]) => k === x.pt)?.[1] || ""))})` : ""}</span><input type="number" data-k="acc.${i}.wpx" min="1" max="64" step="1" value="${Math.round((x.w || 0.008) / 0.002)}" title="${esc(T("太さ"))}" style="width:4.2em;flex:none"><input type="color" data-k="acc.${i}.c" value="${esc(x.c || "#3b2a24")}"><button data-c="skdel" data-i="${i}" title="${esc(T("消す"))}">✕</button></div>`).join("")}</div>
        <div class="row" style="margin-top:4px"><button data-c="skclear">${esc(T("毛束を全部消す"))}</button></div>`;
      const sa = si != null ? o.spec.acc[si] : null;
      if (sa) { const O = sa.o || [0, 0, 0], R = sa.r || [0, 0, 0]; const shs = D.sheetOn(sa);
        h += `<h5>${esc(T("点を直す"))}</h5><div class="row"><button data-c="skedit" class="${st.skEdit ? "on" : ""}" title="${esc(T("画面に出る点をドラッグして動かします。点のダブルクリックで消し、線の上のダブルクリックで点を足せます"))}">${esc(T("点を直す"))}</button><button data-c="skptdel" title="${esc(T("選んでいる点(橙色)を消します"))}">${esc(T("点を消す"))}</button>${shs ? `<button data-c="skladd" title="${esc(T("選んでいる点のある線と、その隣の線のあいだに、新しい線を足します"))}">${esc(T("線を足す"))}</button><button data-c="skldel" title="${esc(T("選んでいる点のある線を消します(2 本は残ります)"))}">${esc(T("線を消す"))}</button>` : ""}</div>${shs ? `<div class="row" style="margin-top:4px">${ck(`acc.${si}.cl`, esc(T("輪にする")), !!sa.cl, T("最初の線と最後の線をつないで、頭をぐるっと囲む面にします(線が 3 本以上のとき)"))}</div>` : ""}${st.skEdit ? `<div class="note">${esc(T("画面の白い点をドラッグして動かします。点のダブルクリックで点を消し、線の上のダブルクリックで点を足せます。選んでいる点は橙色です。"))}</div>` : ""}
        <h5>${esc(T("位置"))}: ${esc(T(shs ? "髪の面" : "毛束"))}</h5><div class="note">${esc(T("画面の毛束は、上の「動かす」「回す」「大きさ」で直接動かせます。"))}</div>${rg(`acc.${si}.o0`, "左右", -3, 3, 0.01, O[0])}${rg(`acc.${si}.o1`, "上下", -3, 3, 0.01, O[1])}${rg(`acc.${si}.o2`, "前後", -3, 3, 0.01, O[2])}${rg(`acc.${si}.r0`, "X 軸", -180, 180, 1, R[0])}${rg(`acc.${si}.r1`, "Y 軸", -180, 180, 1, R[1])}${rg(`acc.${si}.r2`, "Z 軸", -180, 180, 1, R[2])}${rg(`acc.${si}.s`, "大きさ", 0.2, 4, 0.05, sa.s ?? 1)}<div class="row" style="margin-top:4px"><span>${esc(T("部位"))}</span>${sel(`acc.${si}.pt`, HAIR_PARTS.map(([k, l]) => [k, T(l)]), sa.pt || "")}</div><h5>${esc(T("形"))}</h5><div class="wcbox"><div class="row"><span>${esc(T("太さの変化"))}</span></div><canvas data-wc="${si}" width="320" height="140" style="width:100%;height:140px;touch-action:none;cursor:crosshair;border:1px solid var(--border,#303744);border-radius:4px;background:var(--card,#20242b)"></canvas>
        <div class="row" style="margin-top:4px;flex-wrap:wrap"><span>${esc(T("位置"))}</span><input type="number" data-wcx="t" min="0" max="100" step="1" style="width:4.2em;flex:none"><span>${esc(T("太さ"))}</span><input type="number" data-wcx="w" min="0" max="300" step="1" style="width:4.2em;flex:none"><button data-wcb="del" title="${esc(T("選んでいる点を消します(点をダブルクリックでも消せます)"))}">${esc(T("点を消す"))}</button><button data-wcb="reset" title="${esc(T("太さの変化を、根元から毛先へ細くなる形に戻します"))}">${esc(T("初期の形に戻す"))}</button></div>
        <div class="note">${esc(T("横が毛束の根元から毛先まで、縦が太さです(100% が「太さ」の値)。点をドラッグして太さを変え、何もない所をクリックすると点が増えます。"))}</div></div>${shs ? "" : rg(`acc.${si}.thp`, "厚み", 5, 100, 1, Math.round((sa.th ?? 1) * 100), "100 で丸い筒、小さいほど平らな面になります(%)") + rg(`acc.${si}.wdp`, "横の広がり", 100, 800, 1, Math.round((sa.wd ?? 1) * 100), "100 より大きくすると、横に広がった幅のある面になります(%)") + HD_SHAPE.map(([k, l, a, b, d0, tip]) => rg(`acc.${si}.${k}`, l, a, b, 1, sa[k] ?? d0, tip)).join("")}<div class="row" style="margin-top:4px"><button data-c="accpos0">${esc(T("位置と向きを元に戻す"))}</button><button data-c="skgroup" title="${esc(T("選んでいる毛束の色・太さ・形を、同じ部位の毛束すべてに合わせます"))}">${esc(T("同じ部位の毛束にも合わせる"))}</button></div>`; }
      else h += `<div class="note">${esc(T("一覧の毛束をクリックするか、画面の毛束をクリックすると、位置・向き・大きさを変えられます。"))}</div>`;
    }
  return h;
}
// 【次のバージョンへ持ち越し】3D 編集の「ボーンの揺れと衝突」(「揺れ」と「衝突」の 2 つの窓)は、まだ実際に使える出来ではないので、欄ごと非表示にしている。
//  次のバージョンで作り直すこと。中身は残してある: 窓 = cca_3d_swayui.js(揺れるボーンと重さ)・cca_3d_colui.js(衝突する範囲)、計算 = cca_3d_sway.js・cca_3d_spring.js。
//  直ったら、下の SWAY_UI を true にすると、欄がまた出る。保存済みの人物に入っている設定(spec.bn・spec.wp・spec.hitR・spec.fol)は、非表示の間もそのまま効く。
const SWAY_UI = false;
// 「ボーンの揺れと衝突」の欄と、そこから開く 2 つの窓
function renderSwayP() { const b = $('[data-c="swayp"]'); if (b) setBox(b, selObj()?.kind === "doll" ? swayOpenBtn() + colOpenBtn() : `<div class="note">${esc(T("人物を選ぶと、ここで調整できます"))}</div>`); renderSway(); renderCol(); }
function renderPerson() { renderPerson0(); renderLook(); renderToyFx(); renderAero(); renderSwayP(); fwSync(); }
function renderPerson0() {
  const LK = !!st.like, box = LK ? lk.panel : $('[data-c="personp"]'), o = selObj(); if (!box) return;
  if (o?.kind !== "doll") { box.innerHTML = `<div class="note">${esc(T("人物を選ぶと、体格・表情・パーツの色・小物を変えられます"))}</div>`; return; }
  const s = o.spec, def = D.dollDefaults(s.sex), b = { ...def.body, ...s.body }, f = { ...def.face, ...s.face }, dm = o.node.userData.dm || {}, key = o.node.userData.vm?.key || s.model;
  const tabs = LK ? LK_TABS : [["body", "体格"], ["hair", "髪"], ["cloth", "服"], ["face", "顔・表情"], ["parts", "パーツ確認"], ["acc", "小物追加"], ["spr", "揺れ物"]];
  if (st.dtab === "look") st.dtab = "body";
  if (!tabs.some((x) => x[0] === st.dtab)) st.dtab = tabs[0][0];
  let h = LK ? "" : `<label class="row" title="${esc(T("選んだ人物の枠・骨の線・四隅の点を表示します。外すと隠します(選んだまま・動かす道具もそのまま使えます)"))}"><input type="checkbox" data-c="noframe" ${st.noFrame ? "" : "checked"}> <span>${esc(T("ボーンの表示"))}</span></label>`;
  h += `<div class="tabs">${tabs.map(([k, l]) => `<button data-dt="${k}" class="${st.dtab === k ? "on" : ""}">${l}</button>`).join("")}</div>`;
  // 部品の一覧(色・表示・位置): keep で種類を絞れる。title があれば見出しを付ける
  const clShapeH = (pk) => {
    const R = (k, l) => rg("d.cl." + k, l, -1, 1, 0.01, s.cl?.[k] ?? 0, "0 が元の形です(ほかのモデルから付けた服にも効きます)");
    const sk = /Skirt|Onepiece|Dress/i.test(pk), pa = /Pants|Bottom|Shorts|Trousers/i.test(pk), tp = !pa && !/Skirt|Shoe|Sock|Acc/i.test(pk);
    let h = (tp ? R("clInf", "全体を膨らませる") + R("clWai", "ウエストを太くする") + R("clHem", "すそを広げる") + R("clSlT", "袖の太さ") + R("clSlC", "袖の絞り") + R("clSlW", "袖のシワ") : "")
      + (sk ? R("clSkP", "スカートを膨らませる") + R("clSkN", "スカートをすぼめる") + ((s.cloth && s.cloth !== key ? D.hasSkirt(s.cloth) : D.hasSkirt(key)) ? rg("d.skirtL", "スカート丈", -0.6, 1, 0.01, s.skirtL ?? 0, "プラスで長く、マイナスで短くなります。0 が元の丈です") + rg("d.skirtW", "スカートの広がり", -0.3, 1, 0.01, s.skirtW ?? 0, "プラスですそが広がり、マイナスですぼまります。0 が元の形です") : "") : "")
      + (pa ? R("clPfz", "パンツのすそを前後に") + R("clPfx", "パンツのすそを左右に") + R("clPkn", "ひざを縮める") + R("clPky", "ひざを下げる") + R("clPhm", "すそを縮める") + R("clPup", "すそを上げる") + R("clPwr", "ズボンのシワ") : "");
    return h ? `<h5>${esc(T("服の形"))}</h5>` + h : "";
  };
  const partRows = (keep, title) => {
    const parts = D.partsOf(key), ps = s.parts || {};
    let cat = "", out = "";
    parts.forEach((p, i) => {
      if (keep && !keep(p)) return;
      if (!keep && p.cat !== cat) { cat = p.cat; out += `<h5>${esc(T(PART_CAT[cat] || cat))}</h5>`; }
      const v = ps[p.key] || {}, nm = (p.raw ? p.label : T(p.label)) + (p.num ? ` ${p.num}` : "");
      const op = st.dpOpen === p.key, moved = PT_KEYS.some(([k, , , , , d0]) => v[k] != null && v[k] !== d0);
      out += `<div class="ly${v.hide ? " hid" : ""}${op ? " on" : ""}"><span class="ln" role="button" tabindex="0" data-dpo="${i}" style="flex:1;cursor:pointer" title="${esc(T("クリックで、色の調整・絵・位置・角度・大きさを設定します"))}">${esc(nm)}${moved ? " ✎" : ""}${v.hide ? ` <span class="sub">${esc(T("(非表示)"))}</span>` : ""}</span>
        <button data-dph="${i}" title="${esc(T("表示・非表示"))}">${v.hide ? "🚫" : "👁"}</button></div>`;
      if (op) out += `<section class="fwpart" data-fwk="part"><h4><span>${esc(nm)}</span><button data-dpo="${i}" title="${esc(T("閉じる"))}">✕</button></h4><div class="dpadj">
        <div class="row"><button data-dpdraw="${i}" title="${esc(T("この部品の絵を、テクスチャの作業画面で開いて塗ります(目の模様やハイライト、服の柄など)"))}">🖌 ${esc(T("テクスチャを塗る"))}</button></div>
        ${p.cat === "cloth" ? clShapeH(p.key) : ""}
        <h5>${esc(T("着色"))}</h5>
        ${fl("着色", `<input type="color" data-k="dp.${i}.c" value="${esc(v.c || p.avg)}"${s.look === "mono" ? " disabled" : ""}>`, "選んだ色で塗り替えます。元の絵の明るい所・暗い所はそのまま残ります")}
        <div class="row"><button data-dpcr="${i}">${esc(T("色を元に戻す"))}</button></div>
        <h5>${esc(T("位置・角度・大きさ"))}</h5>
        <div class="row">${st.ptG?.i === i && st.ptG?.o === o
          ? `<button data-dpgm="translate" class="${st.ptG.mode === "translate" ? "on" : ""}">${esc(T("移動"))}</button><button data-dpgm="rotate" class="${st.ptG.mode === "rotate" ? "on" : ""}">${esc(T("回転"))}</button><button data-dpgm="scale" class="${st.ptG.mode === "scale" ? "on" : ""}">${esc(T("拡大縮小"))}</button><button data-dpge="1">${esc(T("画面で動かすのを終える"))}</button>`
          : `<button data-dpg="${i}" title="${esc(T("画面に矢印・回転の輪・箱を出して、この部品の位置・角度・大きさを動かします"))}">${esc(T("画面で動かす"))}</button>`}</div>
        ${PT_KEYS.map(([k, lb, mn, mx, stp, d0]) => rg(`dp.${i}.${k}`, lb, mn, mx, stp, v[k] ?? d0)).join("")}
        <div class="row"><button data-dpt="${i}">${esc(T("位置・角度・大きさを元に戻す"))}</button></div></div></section>`;
    });
    return out ? (title ? `<h5>${esc(T(title))}</h5>` : "") + `<div class="acclist">${out}</div>` : "";
  };
    const info = D.modelInfo(key) || {}, hasBust = true; // 胸のふくらみは、どのモデルにも後から足したモーフで付けられる
    // 借りる元: 同梱のモデルに加えて、素材と入力フォルダの VRM も使える
    const others = [...(st.assets?.items || []).filter((x) => x.kind === "vrm").map((x) => "asset:" + x.file), ...st.fileList.filter((f) => isVrm(f.value)).map((f) => f.value)].filter((k) => k !== key && k !== s.model).map((k) => [k, D.modelName(k)]);
    const fromOpts = (fmt) => [["", "モデルのまま"], ...[...D.hairModels(), ...others].filter(([k]) => k !== key && !D.missingModels.has(k)).map(([k, n]) => [k, T(fmt, T(n))])];
  const hp = D.partsOf(key).some((p) => p.cat === "hair"), hs = hp || !!s.hair;
  // 顔のふくらみ・顎の丸み: 顔の「顔立ち」に出す(目の部品が無く「顔立ち」が出ないモデルでは、体格に出す)
  const hasEye = D.partsOf(key).some((p) => p.cat === "eye"), rE = BODY.find((x) => x[0] === "round"), faceR = rg("d.body.round", "顔のふくらみ", rE[2], rE[3], 0.01, b.round ?? def.body.round), chinR = rg("d.body.chin", "顎の丸み", -1, 1, 0.01, b.chin ?? 0, "マイナスであごがとがり、プラスで平らになります");
  if (st.dtab === "kemo") h += lkKemo(o);
  else if (st.dtab === "tail") h += lkTail(o);
  else if (st.dtab === "lkcloth") h += lkCloth(o);
  else if (st.dtab === "body") {
    const bR = (k, l, tip) => { const e = BODY.find((x) => x[0] === k); return rg(`d.body.${k}`, l, e[2], e[3], 0.01, b[k] ?? def.body[k], tip); };
    h += (hasEye ? "" : faceR + chinR) + rg("d.height", "身長", 40, 220, 1, Math.round(s.height ?? (dm.H || 1.6) * 100))
      + bR("shoulder", "肩幅") + bR("bust", "バスト") + rg("d.body.bustW", "胸の開き", -1, 1, 0.01, b.bustW ?? 0, "プラスで胸が外を向き、マイナスで内(真ん中)を向きます") + rg("d.body.bustY", "胸の上下", -1, 1, 0.01, b.bustY ?? 0, "プラスで胸が上を向き、マイナスで下を向きます") + rg("d.body.bustS", "胸の垂れ", -1, 1, 0.01, b.bustS ?? 0, "プラスで胸が下がり(重さで垂れる)、マイナスで上向きになります。胸が大きいほどよく変わります")
      + bR("torso", "胴の長さ") + bR("hipW", "ウェスト") + rg("d.body.thighW", "太もも", -1, 1, 0.01, b.thighW ?? 0, "太ももの太さです。付け根ほど大きく変わります") + rg("d.body.buttS", "お尻の大きさ", -1, 2, 0.01, b.buttS ?? 0, "0 が標準です。プラスで丸く大きく、マイナスで小さくなります") + rg("d.body.buttY", "お尻の位置", -1, 1, 0.01, b.buttY ?? 0, "お尻全体を上下に動かします。プラスで上へ動きます") + rg("d.body.buttR", "ヒップの上下", -1, 1, 0.01, b.buttR ?? 0, "プラスで上を向いた(ヒップアップした)形、マイナスで下がった形になります") + bR("armLen", "腕の長さ") + bR("legLen", "脚の長さ") + bR("neck", "首の長さ") + ["headY", "headX", "headZ"].map((k, i) => rg(`d.body.${k}`, ["頭の大きさ(縦)", "頭の大きさ(横)", "頭の大きさ(前後)"][i], 0.5, 1.8, 0.01, b[k] ?? 1)).join("")
      + bR("neckT", "首の太さ(横)") + bR("neckD", "首の太さ(前後)") + bR("clav", "肩の高さ") + bR("hand", "手の大きさ") + bR("handT", "手の細さ・太さ", "1 が元の太さです。小さくすると、手のひらと指がまとめて細くなります。長さは変わりません") + bR("finger", "指の太さ") + bR("foot", "足の大きさ") + rg("d.body.toe", "つま先の大きさ", 0.05, 1.5, 0.01, b.toe ?? 1, "1 が元の大きさです。小さくすると足の指が縮んで見えなくなり、足先が丸い棒のようになります")
      + bR("thick", "スレンダー") + bR("armT", "腕の太さ") + bR("legT", "脚の太さ") + bR("bodyT", "胴の太さ")
      + rg("d.body.baseBelly", "お腹のふくらみ", -1, 4, 0.01, b.baseBelly ?? 0, "0 が標準です。数値を上げるとお腹がふくらみます")
      + rg("d.body.dent", "腰と太ももの間のへこみ", -1, 1.5, 0.01, b.dent ?? 0, "プラスでへこみ、マイナスでふくらみます") + rg("d.body.dentY", "へこみの高さ", 0, 1, 0.01, b.dentY ?? 0.5, "0 は腰(おへその高さ)、1 は太ももの上の方です")
      + `<div class="row" style="margin-top:6px"><button data-c="bodyreset">体格をリセット</button></div>`;
  } else if (st.dtab === "spr") {
    h += `
      ${(() => { const M = o.node.userData.vm, G = M && D.springGroups(M).length ? liveGroups(o) : []; if (!G.length) return `<div class="row">${esc(T("このモデルには揺れ物がありません"))}</div>`;
        const lb = (k) => String(k).startsWith("add:") ? T(D.partsOf(key).find((p) => p.key === String(k).slice(4))?.label || String(k).slice(4)) : T(D.sprLabel(k)), g = G.includes(st.sprG) ? st.sprG : G[0], V = s.spr?.[g] || {};
    st.sprShow = { M, key: g };
        return `<div title="${esc(T("揺れる骨のまとまりです"))}">${esc(T("ボーングループ"))} <b style="color:#7fb0ff">${esc(T("選択中"))}: ${esc(lb(g))}</b></div><div class="lylist">${G.map((k) => `<label class="ly${k === g ? " sel" : ""}"${k === g ? ' style="background:#2b5cc7;border-color:#9cc2ff;font-weight:bold"' : ""}><input type="radio" name="sprg" data-x="sprg" value="${esc(k)}"${k === g ? " checked" : ""}><span class="ln">${esc(lb(k))}</span>${s.spr?.[k]?.off ? `<span class="sub">${esc(T("揺らさない"))}</span>` : ""}</label>`).join("")}</div>`
          + `<div class="row">${ck(`spr.${g}.off`, "揺らさない", !!V.off)}</div>` + (() => { const B0 = D.springBase(M, g), tip = { st: "大きいほど揺れにくく、元の形に戻ろうとします。最初はモデルの元の値です", gp: "下へ引っぱる強さです。スカートは少し足すと、めくれ上がりにくくなります。最初はモデルの元の値です", dr: "0 で軽く、1 で止まります。最初はモデルの元の値です", r: "1 がモデルの元の大きさです" };
            return D.SPR_KEYS.map(([k, l, a, z, def]) => rg(`spr.${g}.${k}`, l, a, z, 0.01, +(V[k] ?? def ?? B0[k] ?? 0).toFixed(3), tip[k])).join(""); })()
          + (D.hasSkirtBones(M) ? rg("d.legF", "スカートの脚への追従", 0, 1, 0.01, s.legF ?? 1, "1 がモデルの元のままです。小さくすると、スカートの裾が脚に引っぱられにくくなり、座ったときや脚を上げたときにめくれにくくなります") : "")
          + `<div class="row"><button data-sprr="${esc(g)}">${esc(T("このグループを元に戻す"))}</button></div>`; })()}`;
    h += (() => { const M = o.node.userData.vm, cur = (s.sprAdd || []).map(String), lbP = (k) => T(D.partsOf(key).find((p) => p.key === k)?.label || k), A = D.sprAddable(M).filter((p) => !cur.includes(p.key));
      return `<h5>${esc(T("揺れ物を足す"))}</h5>` + (A.length ? `<div class="row" title="${esc(T("揺れる骨が無い部品に骨を付けて、揺れるようにします"))}"><select data-x="spradd">${A.map((p) => `<option value="${esc(p.key)}">${esc(T(p.label))}</option>`).join("")}</select><button data-spradd="1">${esc(T("揺れるようにする"))}</button></div>` : `<div class="row">${esc(T("揺れ物を足せる部品はありません"))}</div>`)
        + cur.map((k) => `<div class="row"><span style="flex:1">${esc(lbP(k))}</span><button data-sprdel="${esc(k)}">${esc(T("揺れ物を外す"))}</button></div>`).join(""); })();
  } else if (st.dtab === "hair") {
    h += `${hp ? `<h5>${esc(T("髪型"))}</h5>${D.partsOf(key).some((p) => /_HairBob_/i.test(p.key)) ? fl("ちびの髪型", sel("d.chibiHair", D.CHIBI_HAIRS, s.chibiHair || "long")) : ""}${LK && fromOpts("{0}の髪").length < 2 ? "" : fl("髪型", sel("d.hair", fromOpts("{0}の髪"), s.hair || ""))}${!D.partsOf(key).some((p) => /_HairBob_/i.test(p.key)) ? fl("結んだ髪を足す", sel("d.hairTie", D.HAIR_TIES, s.hairTie || "")) + tieUI(s) : ""}${fl("アホ毛", sel("i2d.ahoge", [["-", "なし"], ...D.AHOGE_KINDS], (s.acc || []).some((a) => a.id === "ahoge") ? (s.acc || []).find((a) => a.id === "ahoge")?.k || "" : "-"), "頭のてっぺんに立つ毛束を付けます(色は髪の色)")}` : ""}
      

      ${hs ? `<h5>${esc(T("長さ・量"))}</h5>` + rg("d.face.hairL", "髪の長さ", -1.5, 0.6, 0.01, s.face?.hairL ?? 0, "口より下の髪を短く・長くします。0 が元の長さです(ほかのモデルの髪にも効きます)") + rg("d.face.hairIn", "横・後の毛先の巻き", -1, 1, 0.01, s.face?.hairIn ?? 0, "プラスで内巻き、マイナスで外巻きにします。0 が元の形です(ほかのモデルの髪にも効きます)") + rg("d.face.hairV", "髪のボリューム", -0.2, 0.4, 0.01, s.face?.hairV ?? 0, "髪を頭のまわりにふくらませます。0 が元の量です(ほかのモデルの髪にも効きます)") + `<h5>${esc(T("部位ごとの髪"))}</h5>` + [["F", "前髪", "顔の前の髪"], ["TL", "もみあげ(左)", "人物から見て左のもみあげ"], ["TR", "もみあげ(右)", "人物から見て右のもみあげ"], ["SL", "横髪(左)", "人物から見て左の横の髪"], ["SR", "横髪(右)", "人物から見て右の横の髪"], ["B", "後ろ髪", "頭の後ろの髪"]].map(([k, l, tip]) => rg("d.face.hairL" + k, l + "の長さ", k === "F" ? -0.9 : -1.5, 0.6, 0.01, s.face?.["hairL" + k] ?? 0, tip + "を短く・長くします。0 が元の長さです") + "").join("") + (/^cca_std/.test(key) && !s.hair ? rg("d.face.sideF", "もみあげを顔の横へまとめる", 0, 1, 0.01, s.face?.sideF ?? 1, "1 で耳より前の髪を顔の横にまとめ、0 で元の位置に下ろします") : "") + (/^cca_std/.test(key) && !s.hair ? rg("d.face.lockU", "もみあげの巻き(内・外)", -1, 1, 0.01, s.face?.lockU ?? D.LOCK_ROLL[0], "プラスで顔のほう(内)へ、マイナスで耳のほう(外)へ巻きます") + rg("d.face.lockZ", "もみあげの巻き(前・後ろ)", -1, 1, 0.01, s.face?.lockZ ?? D.LOCK_ROLL[1], "プラスで手前へ、マイナスで後ろへ向けます") + sideUi(s.face || {}) : "") : ""}
      ${false ? `<h5>${esc(T("毛束"))}</h5>` + rg("d.face.hairTW", "太さ倍率", 0.2, 2.5, 0.01, s.face?.hairTW ?? 1, "毛束の横の太さを変えます。1 が元の太さです(ほかのモデルの髪にも効きます)") + rg("d.face.hairTT", "厚さ倍率", 0.2, 2.5, 0.01, s.face?.hairTT ?? 1, "毛束の頭から外へ向く厚さを変えます。1 が元の厚さです") + rg("d.face.hairTR", "ひねり", -1, 1, 0.01, s.face?.hairTR ?? 0, "毛束を、根元から毛先へ向かって、毛束の向きのまわりにひねります") + rg("d.face.hairTP", "形状カーブ", -1, 1, 0.01, s.face?.hairTP ?? 0, "プラスで毛先ほど細く、マイナスで毛先ほど太くします") + rg("d.face.hairSM", "滑らかさ", 0, 1, 0.01, s.face?.hairSM ?? 0, "毛束の形を、となりの点となじませて滑らかにします") : ""}
      ${hs ? `<h5>${esc(T("前髪"))}</h5>` + (s.hair || D.canBangN(key) ? fl : () => "")("前髪の形", sel("d.face.bangS", bangOpts(o), s.face?.bangS || ""), "2 か所分けは、まん中の前髪を目と目の間へ垂らし、残りを左右へ流します。7:3 分けは、分け目を片側へ寄せて、多いほうを斜めに流します。まっすぐは眉の高さで切りそろえ、センター分けは額のまん中から左右へ分け、姫カットは、まっすぐな前髪に加えて、もみあげをあごの高さで切りそろえます") + (s.face?.bangS === "center" ? rg("d.face.partW", "分ける幅", 0.2, 1.6, 0.01, s.face?.partW ?? 1, "センター分けで、額が見える逆 V の開き具合です") : "") + rg("d.face.bangF", "前髪をそろえる", 0, 1, 0.01, s.face?.bangF ?? 0, "1 で前髪の毛先を眉の高さでまっすぐにそろえます(ぱっつん)") : ""}
      ${hs ? `<h5>${esc(T("質感"))}</h5>` + fl("パーマ", `<span class="ckrow">${D.PERM_STYLES.map(([k, l]) => ck("d.face.perm" + k, esc(T(l)), D.permOn(s.face, k))).join("")}</span>`, "ゆるいウェーブは耳のあたりから大きく波打ち、毛先カールは毛先だけをくるんと巻き、ウェーブは頭の上から毛先まで波打ちます。いくつでも重ねてかけられます") + (D.PERM_STYLES.some(([k]) => D.permOn(s.face, k)) ? rg("d.face.permA", "パーマの強さ", 0, 1.5, 0.01, s.face?.permA ?? 1, "大きいほど、強く巻きます") : "") + rg("d.face.hairMs", "ぼさぼさ", 0, 1, 0.01, s.face?.hairMs ?? 0, "髪を、ばらばらの向きに少しはねさせます(毛先ほど大きく)。0 でストレートです") + (LK && !(s.face?.hairMs > 0) ? "" : rg("d.face.hairMsSeed", "乱れ方", 0, 1, 0.01, s.face?.hairMsSeed ?? 0, "ぼさぼさのはね方を変えます")) : ""}
      ${hs ? `<h5>${esc(T("位置と大きさ"))}</h5>` + rg("d.face.hairX", "髪の左右", -1, 1, 0.01, s.face?.hairX ?? 0) + rg("d.face.hairY", "髪の上下", -1, 1, 0.01, s.face?.hairY ?? 0) + rg("d.face.hairZ", "髪の前後", -1, 1, 0.01, s.face?.hairZ ?? 0) + rg("d.face.hairW", "髪の幅", 0.5, 1.6, 0.01, s.face?.hairW ?? 1) + rg("d.face.hairH", "髪の高さ", 0.5, 1.6, 0.01, s.face?.hairH ?? 1) + rg("d.face.hairD", "髪の奥行き", 0.5, 1.6, 0.01, s.face?.hairD ?? 1, "ほかのモデルの髪を付けたとき、頭に合うよう位置と大きさを合わせます。1 が元の大きさです") : ""}
      ${hp ? `<h5>${esc(T("色"))}</h5>${fl("髪の色", col("d.hairC", s.hairC || D.partsOf(key).find((p) => p.cat === "hair")?.avg || "#333333"))}${fl("毛先の色", col("d.hairC2", s.hairC2 || s.hairC || D.partsOf(key).find((p) => p.cat === "hair")?.avg || "#333333"))}${s.hairC2 && s.hairC2 !== s.hairC ? rg("d.hairTipS", "毛先の色の始まる位置", 0, 0.95, 0.01, s.hairTipS ?? 0, "0 で根元からなだらかに変わります。大きくするほど、毛先の近くではっきり変わります") : ""}` : ""}
      ${hs && (s.hairC || s.hairC2) ? `<div class="row"><button data-c="haircreset" title="髪の色を元に戻します">髪の色を戻す</button></div>` : ""}
      ${D.partsOf(key).some((p) => p.cat === "hair") || s.hair ? (() => {
        // 髪の色を分ける: 毛束ごとに、内側・前髪・左側・ところどころの筋(メッシュ)の色を変える
        const z = s.hairZ || {}, C = (k) => z[k + "C"] || D.HAIR_ZONE_C[k];
        const row = (k, l, tip) => `<div class="row" title="${esc(T(tip))}">${ck("d.hairZ." + k, l, !!z[k])}${col("d.hairZ." + k + "C", C(k))}</div>`;
        return `${rg("d.hairFlat", "髪の濃淡をならす", 0, 0.9, 0.01, s.hairFlat ?? 0.2, "髪の色を変えたときに、元の髪の模様の濃淡で色がにごるのを弱めます。0 で元のままです")}<h5>${esc(T("髪の色を分ける"))}</h5>` + row("in", "インナーカラー", "髪の内側(頭に向いた面)の色を変えます")
          + row("fr", "前髪の色", "前髪の毛束の色を変えます") + row("sk", "前髪の束の色", "前髪の、1 つに集まった束だけ色を変えます") + (z.sk ? rg("d.hairZ.skX", "束の位置", -1.1, 1.1, 0.01, z.skX ?? 0.1, "画面で見て、プラスで右、マイナスで左の束になります") + fl("束の塗る所", sel("d.hairZ.skS", [["", "束の全部"], ["L", "左だけ(画面で見て)"], ["R", "右だけ(画面で見て)"], ["C", "真ん中だけ"]], z.skS || "")) : "") + row("lr", "左側の色", "人物の左側の毛束の色を変えます(左右で色ちがい)")
          + row("st", "メッシュ", "ところどころの毛束の色を変えます") + (z.st ? rg("d.hairZ.stA", "メッシュの量", 0.05, 0.9, 0.01, z.stA ?? 0.25, "色を変える毛束の割合") + rg("d.hairZ.stP", "メッシュの位置", 0, 1, 0.01, z.stP ?? 0, "色を変える毛束の場所をずらします") : "");
      })() : ""}
      ${LK ? "" : hairToolsH(o) + texBtnH("hair")}`;
  } else if (st.dtab === "cloth") {
    h += `
      ${(() => { const L = s.tpl || [], ti = L.findIndex((_, i) => i === st.tplSel), cur = L[ti];
        let h2 = `<h5>${esc(T("服のセット"))}</h5><div class="row" style="flex-wrap:wrap"><button data-c="clothpick" title="${esc(T("パソコンの VRM・GLB ファイルを選んで、その服をこの人物に着せます(GLB の服は体の大きさに合わせます)"))}">📂 ${esc(T("ファイルから読み込む"))}</button><button data-c="dressadd" class="${(s.wear || []).some((w) => w.m === D.DRESS_MODEL && w.sl === "onepiece") ? "on" : ""}" title="${esc(T("フリルの付いたドレスを、襟のリボン・手首の飾りと一緒に着せます。もう一度押すと脱ぎます。色は、下の「服」の一覧で変えられます"))}">👗 ${esc(T("ドレス"))}</button></div>`
          + `<h5>${esc(T("テンプレートから作る"))}</h5><div class="row" style="flex-wrap:wrap">${D.TPL_KINDS.map(([k, l]) => `<button data-tpladd="${k}">＋ ${esc(T(l))}</button>`).join("")}</div>`;
        const tplRowsH = L.map((x, i) => `<div class="ly${x.hide ? " hid" : ""}${i === st.tplSel ? " on" : ""}"><span class="ln" role="button" tabindex="0" style="flex:1;cursor:pointer" data-tplsel="${i}">${esc(T(D.TPL_KINDS.find(([k]) => k === x.t)?.[1] || x.n || x.t))}</span><button data-tplh="${i}" title="${esc(T("表示・非表示"))}">${x.hide ? "🚫" : "👁"}</button><button data-tplx="${i}" title="${esc(T("この服を消します"))}">✕</button></div>`).join("");
        const fileK = s.clothG || (s.cloth && s.cloth !== key ? s.cloth : ""), fileH = fileK ? `<div class="ly" style="flex-direction:column;align-items:stretch;cursor:default"><div class="row"><span class="ln" style="flex:1">${esc(String(fileK).split("/").pop())}</span><button data-c="clothx" title="${esc(T("この服を消します"))}">✕</button></div><div class="acclist" style="margin-top:2px">`
          + (s.clothG ? D.glbParts(s.clothG).map((nm, i) => [String(i), nm, !!s.ghide?.[i], "gph"]) : D.partsOf(s.cloth).filter((p) => p.cat === "cloth").map((p) => [p.key, (p.raw ? p.label : T(p.label)) + (p.num ? ` ${p.num}` : ""), !!s.bhide?.[p.key], "bph"]))
            .map(([k, nm, hd, dk]) => `<div class="ly${hd ? " hid" : ""}"><span class="ln" style="flex:1">${esc(nm)}</span><button data-${dk}="${esc(k)}" title="${esc(T("表示・非表示"))}">${hd ? "🚫" : "👁"}</button></div>`).join("") + `</div></div>` : "";
        const wearRowsH = (s.wear || []).map((w, i) => [w, i]).filter(([w]) => !["hair", "hairback"].includes(w.sl)).map(([w, i]) => `<div class="ly${w.hide ? " hid" : ""}"><span class="ln" style="flex:1" title="${esc(w.it)}">${esc(w.m === D.DRESS_MODEL && w.sl === "onepiece" ? T("ドレス") : T(w.lb || ""))}</span><input type="color" data-k="wear.${i}.c" value="${esc(w.c || w.avg || "#888888")}" title="${esc(T("色"))}"${s.look === "mono" ? " disabled" : ""}><button data-wr="${i}" title="${esc(T("元の色に戻す"))}"${w.c ? "" : " disabled"}>↺</button><button data-wh="${i}" title="${esc(T("表示・非表示"))}">${w.hide ? "🚫" : "👁"}</button><button data-wx="${i}" title="${esc(T("この部品を外します"))}">✕</button></div>`).join("");
        const partsH = partRows((p) => p.cat === "cloth", "").replace(/^<div class="acclist">|<\/div>$/g, "");
        h2 += fileH ? `<h5>${esc(T("読み込んだ服"))}</h5><div class="acclist">${fileH}</div>` : "";
        h2 += (tplRowsH || wearRowsH || partsH) ? `<h5>${esc(T("服"))}</h5><div class="acclist">${wearRowsH}${tplRowsH}${partsH}</div>` : fileH ? "" : `<div class="note">${esc(T("このモデルには服の部品がありません"))}</div>`;
        let win = "";
        if (L.some((x) => x.t === "own" && !D.hasOwnGroup(key, x.g))) h2 += `<div class="note">${esc(T("この服のセットは、CCA(標準サイズ)と CCA(ちび)で使えます"))}</div>`;
        if (cur) win += fl("色", `<input type="color" data-k="tpl.${ti}.c" value="${esc(cur.c || (cur.t === "own" && D.ownAvg(key, cur.g)) || "#e8e8e8")}">`);
        if (cur && D.TOP_KINDS.includes(cur.t)) { const df = D.topDefaults(cur.t);
          win += fl("首まわり", sel(`tpl.${ti}.nk`, D.NECK_KINDS.map(([k, l]) => [k, T(l)]), cur.nk || df.nk)) + rg(`tpl.${ti}.nd`, "首まわりの深さ", 0, 2, 0.01, cur.nd ?? 1) + rg(`tpl.${ti}.nw`, "首まわりの幅", 0.3, 2, 0.01, cur.nw ?? 1)
            + rg(`tpl.${ti}.sl`, "袖の長さ", 0, 1, 0.01, cur.sl ?? df.sl) + rg(`tpl.${ti}.hem`, "丈", 0, 1, 0.01, cur.hem ?? df.hem); }
        if (cur?.t === "innerT" || cur?.t === "innerB") win += fl("種類", sel(`tpl.${ti}.pic`, Array.from({ length: D.INNER_PICS }, (_, i) => [String(i + 1), String(i + 1)]), String(cur.pic || 1)));
        if (cur?.t === "skirt" || cur?.t === "dress") win += rg(`tpl.${ti}.len`, "スカートの長さ", 0.1, 2, 0.01, cur.len ?? 0.5) + rg(`tpl.${ti}.fl`, "スカートの広がり", 0, 2, 0.01, cur.fl ?? 0.5)
          + rg(`tpl.${ti}.pl`, "プリーツの数", 0, 40, 1, cur.pl ?? 0) + rg(`tpl.${ti}.pd`, "プリーツの深さ", 0, 1.5, 0.01, cur.pd ?? 0.5) + rg(`tpl.${ti}.tr`, "段の数", 1, 3, 1, cur.tr ?? 1)
          + rg(`tpl.${ti}.fr`, "すそのフリル", 0, 1.5, 0.01, cur.fr ?? 0) + (cur.fr > 0 ? fl("フリルの色", `<input type="color" data-k="tpl.${ti}.frc" value="${esc(cur.frc || cur.c || "#e8e8e8")}">`) + rg(`tpl.${ti}.frg`, "フリルの波の数", 8, 120, 1, cur.frg ?? 40) + rg(`tpl.${ti}.fra`, "フリルの波の深さ", 0, 1.5, 0.01, cur.fra ?? 0.5) : "") + rg(`tpl.${ti}.bl`, "すそのふくらみ(バルーン)", 0, 1, 0.01, cur.bl ?? 0) + rg(`tpl.${ti}.hl`, "前を短く・後ろを長く", 0, 1, 0.01, cur.hl ?? 0)
          + (cur.t === "skirt" ? rg(`tpl.${ti}.wh`, "ウエストの高さ", 0, 1, 0.01, cur.wh ?? 0) : "") + fl("段の色(2段目)", `<input type="color" data-k="tpl.${ti}.c2" value="${esc(cur.c2 || cur.c || "#ffffff")}">`);
        if (cur?.t === "socks") win += rg(`tpl.${ti}.len`, "靴下の長さ", 0.05, 1.05, 0.01, cur.len ?? 0.45);
        if (cur && D.TOP_KINDS.includes(cur.t)) win += rg(`tpl.${ti}.op`, "前あき", 0, 1, 0.01, cur.op ?? 0) + rg(`tpl.${ti}.ops`, "前あきの調整", -1, 1, 0.01, cur.ops ?? 0, "0 はまっすぐ(I 型)。プラスでまん中が広く上下が閉じた形(O 型)、マイナスでまん中が閉じて上下が開いた形になります") + rg(`tpl.${ti}.sf`, "袖口の広がり", 0, 2, 0.01, cur.sf ?? 0) + rg(`tpl.${ti}.ps`, "肩のふくらみ", 0, 1, 0.01, cur.ps ?? 0, "袖山を膨らませます(パフスリーブ)");
        if (cur) h2 += `<section class="fwpart" data-fwk="part"><h4><span>${esc(T(D.TPL_KINDS.find(([k]) => k === cur.t)?.[1] || cur.n || cur.t))}</span><button data-tplsel="-1" title="${esc(T("閉じる"))}">✕</button></h4><div class="dpadj">${win}</div></section>`;
        return h2; })()}
      ${D.sotaiOK(key) ? `<div title="${esc(T("服の下が透けている・くつ下などが描いてある体を、素肌の体(素体)にします"))}">${fl("素体にする", sel("d.fillBody", [["", "自動(服を隠したとき)"], ["on", "いつも"], ["off", "しない"]], s.fillBody || ""))}</div>`
        : D.dollBodyFor(key) ? `${fl("体を補う", sel("d.fillBody", [["", "自動(服を隠したとき)"], ["on", "いつも"], ["off", "しない"]], s.fillBody || ""))}<div class="row" title="${esc(T("服の下に体が無いモデルで、スカートの丈などで見えてしまう所を、素体の体で補います"))}">${ck("d.fillPart.up", "上半身", s.fillPart?.up !== false)}${ck("d.fillPart.low", "下半身", s.fillPart?.low !== false)}${ck("d.fillPart.leg", "足", s.fillPart?.leg !== false)}</div>` : ""}
      ${(() => { const t = D.partsOf(key).some((p) => /_Body_00_SKIN/i.test(p.key)) && (st.assets?.items || []).some((x) => x.kind === "inner") ? (() => {
        // インナー: 体の肌に描く下着(素材の inner フォルダの絵)。色を選ぶと、絵の明るさを残して色を変える
        const inn = s.inner || {}, li = (pt) => [["", "なし"], ...(st.assets?.items || []).filter((x) => x.kind === "inner" && x.part === pt).map((x) => [x.file, x.name])];
        return fl("インナー(上)", sel("d.inner.t", li("t"), inn.t || "")) + (inn.t ? fl("上の色", col("d.inner.tc", inn.tc || "#ffffff")) : "")
          + fl("インナー(下)", sel("d.inner.b", li("b"), inn.b || "")) + (inn.b ? fl("下の色", col("d.inner.bc", inn.bc || "#ffffff")) : "")
          + (inn.t || inn.b ? `<div class="row"><button data-c="innercreset" title="${esc(T("インナーの色を元の絵の色に戻します"))}">${esc(T("インナーの色を戻す"))}</button></div>` : "");
      })() : ""; return t ? `<h5>${esc(T("インナー"))}</h5>` + t : ""; })()}
      ${texBtnH("cloth")}`;
  } else if (st.dtab === "face") {
    const ex = D.exprsOf(key), ok = (k) => !k || k === "neutral" || k === "open" || ex.has(k.toLowerCase());
    if (!ex.size) h += `<div class="note">${esc(T("このモデルには表情の設定がありません"))}</div>`;
    else h += `${fl("表情", sel("d.face.exp", D.EXPS.filter(([k]) => ok(k)), f.exp))}${rg("d.face.amt", "強さ", 0, 1, 0.01, f.amt)}
      ${fl("目", sel("d.face.eyes", D.EYE_STATES.filter(([k]) => ok(k)), f.eyes))}
      ${fl("口", sel("d.face.mouth", D.MOUTH_SHAPES.filter(([k]) => ok(k)), f.mouth))}${f.mouth ? rg("d.face.mAmt", "口の開き", 0, 1, 0.01, f.mAmt) : ""}
      ${rg("d.face.tongue", "舌を出す長さ", 0, 1, 0.01, f.tongue ?? 0, "0 で出しません。口が閉じているときは、少し開けます")}${rg("d.face.drool", "よだれ", 0, 1, 0.01, f.drool ?? 0, "口のはしから、よだれを垂らします。数値を上げると長くなります")}
      <div class="row" style="margin-top:6px"><button data-c="facereset">表情をリセット</button></div>`;
    // 表情の形(ブレンドシェイプ)を 1 つずつ。開いたときだけ一覧を作る
    { const B = D.blendNames(key); if (B.length && !LK) { const on = Object.keys(f.bs || {}).length;
      h += `<h5>${esc(T("表情の形(ブレンドシェイプ)"))}</h5><div class="row"><button data-c="bsopen" class="${st.bsOpen ? "on" : ""}">${esc(T(st.bsOpen ? "一覧を閉じる" : "一覧を開く"))} (${B.length})</button>${on ? `<button data-c="bsreset">${esc(T("すべて 0 に戻す"))}</button>` : ""}</div>`;
      if (st.bsOpen) h += B.map(([nm, lb], i) => rg(`bs.${i}`, lb, 0, 1, 0.01, f.bs?.[nm] ?? 0, "")).join(""); } }
    const vfOn = D.partsOf(key).some((p) => /_Face_00_SKIN/i.test(p.key));
    const FX_TILT = `${rg("d.face.eyeT", "垂れ目・つり目", -0.8, 0.8, 0.01, f.eyeT ?? 0, "プラスで目じりが下がる垂れ目、マイナスで目じりが上がるつり目になります")}`;
    const FX_EYE = `${rg("d.face.eye", "目の大きさ", -0.3, 0.6, 0.01, f.eye ?? 0, "0 が元の大きさです")}${rg("d.face.lash", "まつ毛の長さ", 0, 1, 0.01, f.lash ?? 0)}${rg("d.face.eyeW", "目の幅", -0.3, 0.6, 0.01, f.eyeW ?? 0, "目を横に広げます。0 が元の幅です")}${rg("d.face.eyeH", "目の縦の長さ", -0.3, 0.6, 0.01, f.eyeH ?? 0, "目を縦にのばします。0 が元の長さです")}${rg("d.face.eyeY", "目の高さ", -1, 1, 0.01, f.eyeY ?? 0, "目を上下に動かします。0 が元の位置です")}${rg("d.face.eyeX", "目の間隔", -1, 1, 0.01, f.eyeX ?? 0, "左右の目の間を広げたり狭めたりします")}${rg("d.face.iris", "黒目の大きさ", -0.4, 0.6, 0.01, f.iris ?? 0, "黒目(と黒目の枠)を大きく・小さくします。0 が元の大きさです")}${vfOn ? rg("d.face.irisX", "黒目の横の大きさ", -1, 1, 0.01, f.irisX ?? 0, "0 が元の形です") + rg("d.face.irisY", "黒目の縦の大きさ", -1, 1, 0.01, f.irisY ?? 0, "0 が元の形です") : ""}${D.eyeHas(key).p ? rg("d.face.irisPX", "黒目の位置(左右)", -1, 1, 0.01, f.irisPX ?? 0, "黒目を左右に動かします。プラスで向かって右へ動きます") + rg("d.face.irisPY", "黒目の位置(上下)", -1, 1, 0.01, f.irisPY ?? 0, "黒目を上下に動かします。プラスで上へ動きます") : ""}`, FX_NOSE = `${rg("d.face.noseH", "鼻の長さ", -1, 1, 0.01, f.noseH ?? 0, "0 が元の形です")}`;
    if (D.partsOf(key).some((p) => p.cat === "eye")) h += `<h5>顔立ち</h5>${vfOn ? "" : FX_EYE + FX_TILT + FX_NOSE}${faceR}${rg("d.face.chinL", "あごの長さ", -1, 1, 0.01, f.chinL ?? 0, "0 が元の形です")}${chinR}${rg("d.face.mouthW", "口の幅", -1.6, 1, 0.01, f.mouthW ?? 0, "0 が元の形です")}${D.hasMouthBone(key) ? `${rg("d.face.mouthY", "口の位置(上下)", -1, 1, 0.01, f.mouthY ?? 0, "口を上下に動かします。プラスで上へ動きます")}${rg("d.face.mouthX", "口の位置(左右)", -1, 1, 0.01, f.mouthX ?? 0, "口を左右に動かします。プラスで向かって右へ動きます")}${rg("d.face.mouthS", "口の大きさ", -0.5, 1, 0.01, f.mouthS ?? 0, "口を大きく・小さくします。0 が元の大きさです")}` : ""}${D.hasEyeBones(key) ? `${rg("d.face.eyeZ", "目の奥行き(前後)", -1, 1, 0.01, f.eyeZ ?? 0, "眼球を前後に動かします。プラスで前に出ます")}${rg("d.face.gazeX", "視線(左右)", -1, 1, 0.01, f.gazeX ?? 0, "眼球を回して、見る向きを左右に動かします。プラスで向かって右を見ます")}${rg("d.face.gazeY", "視線(上下)", -1, 1, 0.01, f.gazeY ?? 0, "眼球を回して、見る向きを上下に動かします。プラスで上を見ます")}` : ""}`;
    if (D.partsOf(key).some((p) => /_Face_00_SKIN/i.test(p.key))) {
      const R = (k, l, tip, a = -1, z = 1) => rg("d.face." + k, l, a, z, 0.01, f[k] ?? 0, tip || "0 が元の形です");
      h += `<h5>${esc(T("男女"))}</h5>` + R("gFace", "顔の男女", "マイナスで女性的、プラスで男性的な形にします") + R("gEye", "目の男女", "マイナスで女性的、プラスで男性的な形にします") + R("gBrow", "眉の男女", "マイナスで女性的、プラスで男性的な形にします") + R("gNose", "鼻の男女", "マイナスで女性的、プラスで男性的な形にします") + R("gMouth", "口の男女", "マイナスで女性的、プラスで男性的な形にします");
      h += `<h5>${esc(T("輪郭"))}</h5>` + R("fRound", "顔の丸さ") + R("chinRound", "あごの丸さ") + R("chinSharp", "あごをとがらせる") + R("chinSlim", "あごを細く") + R("cheekFull", "ほおのふくらみ") + R("jawZ", "えらの前後") + R("mandS", "下あごの大きさ") + R("lineY", "顔の線の上下") + R("lineZ", "顔の線の前後")
        + `<h5>${esc(T("目のまわり"))}</h5>` + FX_EYE + FX_TILT + R("eInY", "目頭の上下") + R("eOutY", "目じりの上下") + R("eCtrY", "目の真ん中の上下") + R("jito", "ジト目") + R("lidU", "見開く") + R("lidL", "下まぶたをまっすぐ") + R("lashLow", "まつ毛を下げる") + R("eInCurve", "目頭のカーブを抑える")
        + (drawnBrow(key) ? "" : `<h5>${esc(T("眉"))}</h5>` + D.partsOf(key).filter((p) => /_FaceBrow_/i.test(p.key)).slice(0, 1).map((p) => fl("眉の色", col(`d.parts.${p.key}.c`, s.parts?.[p.key]?.c || p.avg || "#6b5a4a"))).join("") + R("vbY", "眉の上下") + R("vbZ", "眉の前後") + R("vbX", "眉の間隔") + R("vbA", "眉の回転") + R("vbArch", "眉山を上げる") + R("vbDr", "眉尻を下げる") + R("vbW", "眉の長さ") + R("vbT", "眉の太さ"))
        + `<h5>${esc(T("鼻"))}</h5>` + FX_NOSE + R("nsS", "鼻の大きさ") + R("nsW", "鼻の幅") + R("nsY", "鼻の上下") + R("nsWY", "鼻全体の上下") + R("nsTipZ", "鼻先の前後") + R("nsTipY", "鼻先の上下") + R("nsBr", "鼻すじの幅")
        + `<h5>${esc(T("口"))}</h5>` + R("mY", "口の上下") + R("mZ", "口の前後") + R("mCorner", "口角の上下") + R("lipU", "上唇の厚さ") + R("lipL", "下唇の厚さ") + R("lipFlat", "唇を平らに")
        + `<h5>${esc(T("歯"))}</h5>` + TEETH.map(([k, l]) => R(k, l, "", 0, 1) + (f[k] ? [["X", "X回転", "前後に傾けます(度)。歯の付け根が中心です"], ["Y", "Y回転", "左右に傾けます(度)。歯の付け根が中心です。左右の歯は、鏡のように傾きます"]].map(([a, n, tip]) => rg(`d.face.${k}${a}`, `${T(l)} ${T(n)}`, -60, 60, 1, f[k + a] ?? 0, tip)).join("") : "")).join("") + fl("八重歯・前歯の色", col("d.face.fangC", f.fangC || "#f7f5f0")) + R("tHideU", "上の歯を隠す", "", 0, 1) + R("tHideL", "下の歯を隠す", "", 0, 1)
        + (D.hasHumanEar(key) ? `<h5>${esc(T("人の耳"))}</h5>` + fl("耳の形", sel("d.earType", D.EAR_TYPES, s.earType || "normal")) + (D.kemoNow(key, s) ? `<div class="row">${ck("d.earBoth", "ケモ耳と一緒に出す", !!s.earBoth, "ケモ耳と、普通の耳・エルフ耳を、両方とも出します")}${s.earBoth ? "" : `<button data-c="kemooff" title="${esc(T("ケモ耳を付けているときは、人の耳は出ません"))}">${esc(T("ケモ耳を外して人の耳を出す"))}</button>`}</div>` : "") + (s.earType === "none" ? "" : R("earSc", "耳の大きさ") + R("earLen", "耳の長さ", "耳の先を、外へ伸ばします(マイナスで短く)", -1, 2) + R("earThk", "耳の太さ") + R("earTipW", "耳の先の幅", "マイナスで先がとがり、プラスで広がります") + R("earDroop", "耳の垂れ", "プラスで先が下へ垂れ、マイナスで上へ反ります") + R("earTilt", "耳の傾き", "前から見て、耳の先を上げ下げします。耳の付け根が中心です") + R("earUp", "耳を立てる・寝かせる") + R("earRd", "耳を丸く") + R("earX", "耳の内・外の位置") + R("earY", "耳の上下の位置") + R("earZ", "耳の前後の位置")) : "")
        + (D.modelHas(key, "earMX") ? `<h5>${esc(T("耳"))}</h5>` + R("earSc", "耳の大きさ") + R("earRd", "耳を丸く") + R("earUp", "耳を立てる・寝かせる") + R("earTipY", "耳の先の上下") + R("earTipW", "耳の先の幅") + R("earOff", "耳を消す", "1 で耳を頭に寄せて隠します", 0, 1) : "");
    }
    if (!LK && D.partsOf(key).some((p) => /_CatEar_/i.test(p.key))) h += `${rg("d.face.earS", "猫耳の大きさ", -0.4, 1, 0.01, f.earS ?? 0, "0 が元の大きさです")}${rg("d.face.earO", "猫耳の開き", -0.5, 1, 0.01, f.earO ?? 0, "プラスで外へ開き、マイナスで立ちます")}`;
    if (!LK) h += kemoUi(s, earsNow(s, D.partsOf(key)));
    if (false) h += ck("d.tailFlip", "しっぽを反対側に", !!s.tailFlip);
    // 眉(ちびキャラは眉の部品が無いので、目の上に付けた眉の形を変えられる)
    if (drawnBrow(key)) h += `<h5>眉</h5>${ck("d.face.brow", "眉を付ける", f.brow !== false)}${fl("眉の色", col("d.browC", s.browC || s.hairC || "#a9b6d6"))}${rg("d.face.browW", "眉の長さ", 0.3, 2, 0.01, f.browW ?? 1, "1 が元の長さです")}${rg("d.face.browT", "眉の太さ", 0.3, 3, 0.01, f.browT ?? 1, "1 が元の太さです")}${rg("d.face.browY", "眉の高さ", -0.3, 0.3, 0.01, f.browY ?? 0)}${rg("d.face.browX", "眉の間隔", -0.5, 0.5, 0.01, f.browX ?? 0, "プラスで左右の眉の間が広がります")}${rg("d.face.browA", "眉の角度", -1, 1, 0.01, f.browA ?? 0, "プラスで眉じりが下がる困り眉、マイナスで眉じりが上がります")}${rg("d.face.browArch", "眉のカーブ", -1, 3, 0.01, f.browArch ?? 1, "1 が元のカーブ、0 でまっすぐ、マイナスで下へ曲がります")}`;
    // 目: 目の差し替え・瞳の色・まつ毛の色・瞳の模様
    const eyeH = `${D.partsOf(key).some((p) => p.cat === "eye") ? (LK && fromOpts("{0}の目").length < 2 ? "" : fl("目", sel("d.eyes", fromOpts("{0}の目"), s.eyes || ""))) : ""}
      ${D.partsOf(key).some((p) => /_EyeIris_/i.test(p.key)) ? fl(s.eyeCL ? "右目の色" : "瞳の色", col("d.eyeC", s.eyeC || D.partsOf(key).find((p) => /_EyeIris_/i.test(p.key))?.avg || "#333333"))
        + `<div class="row">${ck("d.eyeLR", "左右の目で色を変える", !!s.eyeCL, "左目だけ別の色にします(オッドアイ)")}</div>`
        + (s.eyeCL ? fl("左目の色", col("d.eyeCL", s.eyeCL)) : "") + (s.eyeC || s.eyeCL ? `<div class="row"><button data-c="eyecreset" title="${esc(T("瞳の色を元に戻します"))}">${esc(T("瞳の色を戻す"))}</button></div>` : "") : ""}
      ${D.partsOf(key).some((p) => /_(FaceEyeline|FaceEyelash)_/i.test(p.key)) ? fl("まつ毛の色", col("d.lashC", s.lashC || D.partsOf(key).find((p) => /_(FaceEyeline|FaceEyelash)_/i.test(p.key))?.avg || "#222222")) : ""}`.trim();
    if (eyeH) h += `<h5>${esc(T("目"))}</h5>${eyeH}`;
    h += eyeUi(s, f, key);
    // チーク: ほほに色をのせる(顔の肌に重ねる。白黒の見た目では付けない)
    if (D.partsOf(key).some((p) => p.cat === "eye") && s.look !== "mono") h += `<h5>${esc(T("チーク"))}</h5>${rg("d.face.cheek", "チークの濃さ", 0, 1, 0.01, f.cheek ?? 0, "ほほに色をのせます。0 で付けません")}${fl("チークの色", col("d.cheekC", s.cheekC || "#ff8a8a"))}${rg("d.face.cheekS", "チークの大きさ", 0.5, 2, 0.01, f.cheekS ?? 1, "1 が初期の大きさです")}${rg("d.face.cheekY", "チークの高さ", -1, 1, 0.01, f.cheekY ?? 0, "プラスで目の方へ上がり、マイナスで口の方へ下がります")}${rg("d.face.cheekX", "チークの位置(左右)", -1, 1, 0.01, f.cheekX ?? 0, "プラスで耳の方へ、マイナスで鼻の方へ寄ります")}`;
    if (!LK) h += partRows((p) => p.cat === "eye" || p.cat === "face", "目・顔の部品");
  } else if (st.dtab === "look") {
    const cat = st.mtCat || "all", V = s.mt?.[cat] || {};
    h += fl("どの部品に", `<select data-x="mtcat">${D.MT_CATS.map(([k, l]) => `<option value="${k}"${k === cat ? " selected" : ""}>${esc(T(l))}</option>`).join("")}</select>`, "「すべて」に決めた値は、部品ごとに決めていない所に使います");
    for (const [k, l, a, z, def] of D.MT_KEYS) {
      const set = V[k] != null, rs = `<button data-mtr="${cat}.${k}" title="${esc(T("モデルの元の値に戻す"))}"${set ? "" : " disabled"}>↺</button>`;
      h += a === "c" ? fl(l, `<span class="row">${col(`d.mt.${cat}.${k}`, V[k] || "#808080")}${rs}</span>`)
        : a === "s" ? fl(l, `<span class="row">${sel(`d.mt.${cat}.${k}`, [["", "モデルのまま"], ["worldCoordinates", "ワールド座標(太さが一定)"], ["screenCoordinates", "画面座標(画面の上で一定)"]], V[k] || "")}${rs}</span>`)
        : `<div class="row">${rg(`d.mt.${cat}.${k}`, l, a, z, 0.01, V[k] ?? def ?? a)}${rs}</div>`;
    }
    h += `<div class="row"><button data-mtr="${cat}.*">${esc(T("この部品のルックを元に戻す"))}</button></div>`;
  } else if (st.dtab === "parts") {
    h += `${partRows(null) || `<div class="note">${esc(T("パーツがありません"))}</div>`}
      ${(() => {
        const tR = (s.tpl || []).map((x, i) => `<div class="ly${x.hide ? " hid" : ""}"><span class="ln" style="flex:1">${esc(T(D.TPL_KINDS.find(([k]) => k === x.t)?.[1] || x.n || x.t))}</span><button data-tplh="${i}" title="${esc(T("表示・非表示"))}">${x.hide ? "🚫" : "👁"}</button><button data-tplx="${i}" title="${esc(T("この服を消します"))}">✕</button></div>`).join("");
        const fk = s.clothG || (s.cloth && s.cloth !== key ? s.cloth : "");
        const aR = (s.acc || []).map((a, i) => { const d = D.accDef(a.id); return d ? `<div class="ly"><span class="ln" style="flex:1">${esc(T(d[2]))}</span><button data-accdel="${i}" title="${esc(T("外す"))}">✕</button></div>` : ""; }).join("");
        return (tR ? `<h5>${esc(T("テンプレートの服"))}</h5><div class="acclist">${tR}</div>` : "")
          + (fk ? `<h5>${esc(T("読み込んだ服"))}</h5><div class="acclist"><div class="ly"><span class="ln" style="flex:1">${esc(String(fk).split("/").pop())}</span><button data-c="clothx" title="${esc(T("この服を消します"))}">✕</button></div></div>` : "")
          + (aR ? `<h5>${esc(T("小物"))}</h5><div class="acclist">${aR}</div>` : "");
      })()}
      <div class="row" style="margin-top:6px"><button data-c="partsreset" title="色と表示を、すべてモデルの状態に戻します">すべて元に戻す</button></div>
      ${D.partsOf(key).some((p) => p.cat === "cloth") ? fl("服をまるごと入れ替える", sel("d.cloth", fromOpts("{0}の服"), s.cloth || ""), "このモデルの服を、ほかのモデルの服とまるごと入れ替えます") + (s.cloth ? fl("借りた服の色(上)", col("i2d.bc0", s.borrowC?.[0] || "#ffffff")) + fl("借りた服の色(下)", col("i2d.bc1", s.borrowC?.[1] || s.borrowC?.[0] || "#ffffff")) : "") : ""}
      ${wearH(o, ["hair", "hairback", "tops", "bottoms", "onepiece", "shoes", "acc", "other"])}
      <div class="note">${esc(T("色は、元の模様や影を残したまま変わります。服を非表示にすると、下の体が見えます。"))}</div>
      ${texBtnH("acc")}`;
  } else {
    const on = new Map(s.acc.map((a) => [a.id, a]));
    // 素材の小物(ヘッドホン・髪の束・羽など): 素材の zip が入っているときだけ「素材」の分類を出す
    const accA = (st.assets?.items || []).filter((x) => /^a_(prop|hair|char)$/.test(x.cat || ""));
    if (st.accCat === "asset" && !accA.length) st.accCat = "head";
    const ACC_GR = [["a_hair", "髪型"], ["a_prop", "小物"], ["a_char", "キャラクター・ロボット"]];
    h += `<div class="tabs">${[...D.ACC_CATS, ...(accA.length ? [["asset", "素材"]] : [])].map(([k, l]) => `<button data-ac="${k}" class="${st.accCat === k ? "on" : ""}">${l}</button>`).join("")}</div>
      ${st.accCat === "asset" ? `<div class="row"><select data-x="accA">${ACC_GR.flatMap(([pk, gl]) => [...new Set(accA.filter((x) => x.cat === pk).map((x) => x.pack || ""))].map((pn) => `<optgroup label="${esc(T(gl) + (pn ? " / " + pn : ""))}">${accA.filter((x) => x.cat === pk && (x.pack || "") === pn).map((x) => `<option value="${esc("asset:" + x.file)}"${st.accA === "asset:" + x.file ? " selected" : ""}>${esc(x.name)}</option>`).join("")}</optgroup>`)).join("")}</select></div>
        <div class="row"><select data-x="accJ" title="${esc(T("付ける所"))}">${D.ACC_ASSET_JOINTS.map(([k, l]) => `<option value="${k}"${(st.accJ || "head") === k ? " selected" : ""}>${esc(T(l))}</option>`).join("")}</select><button data-c="accadd">${esc(T("付ける"))}</button></div>`
      : `<div class="row">${D.ACCS.filter((a) => a[1] === st.accCat && !(LK && LK_DUP.has(a[0])) && (D.ACC_SHOW.has(a[0]) || on.has(a[0]))).map((a) => `<button data-acc="${a[0]}" class="${on.has(a[0]) ? "on" : ""}">${esc(a[2])}</button>`).join("")}</div>`}
      <div class="row"><button data-c="accpick" title="${esc(T("パソコンの GLB・VRM ファイルを選んで、小物として付けます(付ける所は一覧で選べます)"))}">📂 ${esc(T("ファイルから追加"))}</button></div>
      <h5>付けている小物(${s.acc.length})</h5><div class="acclist">${s.acc.map((a, i) => { const d = D.accDef(a.id); if (!d) return ""; return `<div class="ly${st.accSel === i ? " on" : ""}" data-ai="${i}"><span class="ln">${esc(T(d[2]))}</span>
        ${d[6]?.asset ? `<select data-k="acc.${i}.j" title="${esc(T("付ける所"))}">${D.ACC_ASSET_JOINTS.map(([k, l]) => `<option value="${k}"${(a.j || "head") === k ? " selected" : ""}>${esc(T(l))}</option>`).join("")}</select>` : ""}
        ${d[6]?.lr ? `<select data-k="acc.${i}.side"><option value="R"${a.side !== "L" && a.side !== "B" ? " selected" : ""}>${esc(T("右"))}</option><option value="L"${a.side === "L" ? " selected" : ""}>${esc(T("左"))}</option><option value="B"${a.side === "B" ? " selected" : ""}>${esc(T("両方"))}</option></select>` : ""}
        <input type="number" data-k="acc.${i}.s" min="0.2" max="4" step="0.05" value="${a.s ?? 1}" title="${esc(T("大きさ"))}" style="width:4.2em;flex:none">
        <input type="color" data-k="acc.${i}.c" value="${esc(a.c || d[4])}"><button data-accdel="${i}" title="${esc(T("外す"))}">✕</button></div>`; }).join("")}</div>
      ${s.acc.length ? `<div class="row" style="margin-top:4px"><button data-c="accclear">すべて外す</button></div>` : ""}`;
    const ai = st.accSel, sa = ai != null ? s.acc[ai] : null, sd = sa && D.accDef(sa.id);
    if (sd) {
      const O = sa.o || D.accO0(sa.id), R = sa.r || [0, 0, 0];
      h += `<h5>${esc(T("位置と向き"))}: ${esc(T(sd[2]))}</h5>
        ${rg(`acc.${ai}.o0`, "左右", -3, 3, 0.01, O[0])}${rg(`acc.${ai}.o1`, "上下", -3, 3, 0.01, O[1])}${rg(`acc.${ai}.o2`, "前後", -3, 3, 0.01, O[2])}
        ${rg(`acc.${ai}.r0`, "X 軸", -180, 180, 1, R[0])}${rg(`acc.${ai}.r1`, "Y 軸", -180, 180, 1, R[1])}${rg(`acc.${ai}.r2`, "Z 軸", -180, 180, 1, R[2])}
        ${rg(`acc.${ai}.s`, "大きさ", 0.2, 4, 0.05, sa.s ?? 1)}
        ${rg(`acc.${ai}.sw`, "幅", 0.2, 4, 0.05, sa.sw ?? 1)}${rg(`acc.${ai}.sh`, "高さ", 0.2, 4, 0.05, sa.sh ?? 1)}${rg(`acc.${ai}.sd`, "奥行き", 0.2, 4, 0.05, sa.sd ?? 1)}
        ${ACC_PAIR.has(sa.id) ? rg(`acc.${ai}.gap`, "左右の間隔", -2, 3, 0.01, sa.gap ?? 0, "2 つで 1 組の小物(耳・角など)の、左右の間を広げます。マイナスで狭めます") : ""}
        ${/^(cat|dog|fox|bunny|lop)ears$/.test(sa.id) ? kemoUi(o.spec, sa.id) : ""}
        <div class="row">${ck(`acc.${ai}.fx`, T("左右反転"), !!sa.fx)}${ck(`acc.${ai}.fy`, T("上下反転"), !!sa.fy)}${sa.id === "bunnyears" ? ck(`acc.${ai}.fold`, T("片耳を折る"), !!sa.fold) : ""}</div>${sa.id === "ahoge" ? fl(esc(T("形")), sel(`acc.${ai}.k`, D.AHOGE_KINDS.map(([a, b]) => [a, T(b)]), sa.k || "")) : ""}
        ${sd[6]?.asset ? (D.accVariants(sa.id) > 1 ? fl("種類", sel(`acc.${ai}.v`, Array.from({ length: D.accVariants(sa.id) }, (_, n) => [String(n), String(n + 1)]), String(sa.v || 0))) : "") + `<div class="row">${ck(`acc.${ai}.mir`, T("左右に 2 つ"), !!sa.mir, T("左右を反対にしたものも付けます(背中の羽など)"))}</div>` : ""}
        <div class="row" style="margin-top:4px"><button data-c="accpos0">位置と向きを元に戻す</button></div>`;
    } else if (s.acc.length) h += `<div class="note">${esc(T("一覧の小物の名前をクリックすると、位置や向きを細かく変えられます。"))}</div>`;
  }
  setBox(box, LK ? lkFold(h) : h); bindWc(box);
}
// 毛束の太さの変化のグラフ: 点をドラッグして場所ごとの太さを変える。何もない所のクリックで点を足し、点のダブルクリックで消す
function bindWc(box) {
  const cv = box.querySelector("canvas[data-wc]"), o = selObj(), a = cv && o?.kind === "doll" ? o.spec.acc?.[+cv.dataset.wc] : null;
  if (!a || a.id !== "strand") return;
  const W = cv.width, H = cv.height, PX = 12, PY = 12, YM = 3, cs = getComputedStyle(cv), V = (n, d) => cs.getPropertyValue(n).trim() || d;
  const g2 = cv.getContext("2d"), X = (t) => PX + t * (W - 2 * PX), Y = (w) => H - PY - (w / YM) * (H - 2 * PY), prof0 = () => (a.wc?.length >= 2 ? a.wc : (() => { const wp = a.wp?.length === 3 ? a.wp : (() => { const tp0 = a.tp ?? 0.85; return [1, 1 - tp0 * 0.5, 1 - tp0]; })(); return [[0, wp[0]], [0.5, wp[1]], [1, wp[2]]]; })());
  const ensure = () => { if (!(a.wc?.length >= 2)) { a.wc = prof0().map(([t, w]) => [t, w]); delete a.wp; delete a.tp; } return a.wc; };
  if (st.wcSel == null || st.wcAcc !== +cv.dataset.wc) { st.wcSel = 0; st.wcAcc = +cv.dataset.wc; }
  const ti = box.querySelector('[data-wcx="t"]'), wi = box.querySelector('[data-wcx="w"]'), line = V("--g3-sel", "#4f8bff"), dot = V("--g3-pt", "#ff9f43"), grid = V("--border", "#303744"), ink = cs.color;
  const sync = () => { const P = prof0(), k = Math.min(st.wcSel, P.length - 1); st.wcSel = k; ti.value = Math.round(P[k][0] * 100); wi.value = Math.round(P[k][1] * 100); ti.disabled = k === 0 || k === P.length - 1; };
  const draw = () => {
    const P = prof0(), f = D.strandProf({ wc: P });
    g2.clearRect(0, 0, W, H); g2.lineWidth = 1; g2.strokeStyle = grid; g2.fillStyle = ink; g2.font = "11px sans-serif";
    for (const w of [0, 1, 2, 3]) { g2.globalAlpha = w === 1 ? 0.9 : 0.4; g2.beginPath(); g2.moveTo(PX, Y(w)); g2.lineTo(W - PX, Y(w)); g2.stroke(); }
    g2.globalAlpha = 0.8; g2.fillText("100%", PX + 2, Y(1) - 3); g2.fillText(T("根元"), PX + 2, H - 1); const tw = g2.measureText(T("毛先")).width; g2.fillText(T("毛先"), W - PX - tw - 2, H - 1); g2.globalAlpha = 1;
    g2.beginPath(); for (let i = 0; i <= 80; i++) { const t = i / 80, y = Y(f(t)); i ? g2.lineTo(X(t), y) : g2.moveTo(X(t), y); }
    g2.lineTo(X(1), Y(0)); g2.lineTo(X(0), Y(0)); g2.closePath(); g2.globalAlpha = 0.22; g2.fillStyle = line; g2.fill(); g2.globalAlpha = 1;
    g2.beginPath(); for (let i = 0; i <= 80; i++) { const t = i / 80, y = Y(f(t)); i ? g2.lineTo(X(t), y) : g2.moveTo(X(t), y); } g2.lineWidth = 2; g2.strokeStyle = line; g2.stroke();
    P.forEach(([t, w], k) => { g2.beginPath(); g2.arc(X(t), Y(w), k === st.wcSel ? 6 : 4.5, 0, Math.PI * 2); g2.fillStyle = k === st.wcSel ? dot : grid; g2.fill(); g2.lineWidth = 2; g2.strokeStyle = dot; g2.stroke(); });
  };
  const at = (e) => { const r = cv.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * W, y = ((e.clientY - r.top) / r.height) * H; return { x, y, t: clamp((x - PX) / (W - 2 * PX), 0, 1), w: clamp(((H - PY - y) / (H - 2 * PY)) * YM, 0, YM) }; };
  const near = (p) => { let bk = -1, bd = 14; prof0().forEach(([t, w], k) => { const d = Math.hypot(X(t) - p.x, Y(w) - p.y); if (d < bd) { bd = d; bk = k; } }); return bk; };
  const apply = () => { delete a.auto; refillSoon(o, false); draw(); sync(); };
  let drag = false;
  cv.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return; e.preventDefault(); gesture(); const p = at(e); let k = near(p);
    if (k < 0) { const P = ensure(); if (P.length >= 12) return; P.push([+p.t.toFixed(3), +p.w.toFixed(3)]); P.sort((u, v) => u[0] - v[0]); k = P.findIndex((q) => q[0] === +p.t.toFixed(3) && q[1] === +p.w.toFixed(3)); if (k <= 0 || k >= P.length - 1) { P.splice(k, 1); draw(); return; } }
    st.wcSel = k; drag = true; cv.setPointerCapture(e.pointerId); apply();
  });
  cv.addEventListener("pointermove", (e) => {
    if (!drag) return; const P = ensure(), k = st.wcSel, p = at(e);
    P[k][1] = +p.w.toFixed(3); if (k > 0 && k < P.length - 1) P[k][0] = +clamp(p.t, P[k - 1][0] + 0.02, P[k + 1][0] - 0.02).toFixed(3);
    apply();
  });
  cv.addEventListener("pointerup", () => { drag = false; st.gest = false; });
  cv.addEventListener("dblclick", (e) => { const k = near(at(e)); if (k > 0 && k < prof0().length - 1) { gesture(); ensure().splice(k, 1); st.wcSel = Math.max(0, k - 1); apply(); st.gest = false; } });
  ti.addEventListener("input", () => { const P = ensure(), k = st.wcSel; if (k > 0 && k < P.length - 1) { gesture(); P[k][0] = +clamp((+ti.value || 0) / 100, P[k - 1][0] + 0.02, P[k + 1][0] - 0.02).toFixed(3); delete a.auto; refillSoon(o, false); draw(); } });
  wi.addEventListener("input", () => { gesture(); const P = ensure(); P[st.wcSel][1] = +clamp((+wi.value || 0) / 100, 0, YM).toFixed(3); delete a.auto; refillSoon(o, false); draw(); });
  for (const e of [ti, wi]) e.addEventListener("change", () => { st.gest = false; });
  box.querySelector('[data-wcb="del"]').addEventListener("click", () => { const P = prof0(), k = st.wcSel; if (k > 0 && k < P.length - 1) { pushUndo(); ensure().splice(k, 1); st.wcSel = k - 1; apply(); } });
  box.querySelector('[data-wcb="reset"]').addEventListener("click", () => { pushUndo(); delete a.wc; delete a.wp; delete a.tp; st.wcSel = 0; apply(); });
  draw(); sync();
}
// 中身が同じなら作り直さない(アイコンの読み直し・スクロールの戻りを防ぐ)。作り直すときは、中と外のスクロール位置を残す
function setBox(box, h) {
  if (box._h === h && box._f === box.firstChild) return false;
  const keep = [];
  for (let e = box; e; e = e.parentElement) if (e.scrollTop || e.scrollLeft) keep.push([e, e.scrollTop, e.scrollLeft]);
  const inner = [...box.querySelectorAll(".thg,.list,[data-keep-scroll]")].map((e) => [e.className, e.scrollTop]);
  const wx = window.scrollX, wy = window.scrollY;
  box.innerHTML = h; box._h = h; box._f = box.firstChild;
  const now = [...box.querySelectorAll(".thg,.list,[data-keep-scroll]")];
  for (const [i, [c, t]] of inner.entries()) if (t && now[i]?.className === c) now[i].scrollTop = t;
  for (const [e, t, l] of keep) { e.scrollTop = t; e.scrollLeft = l; }
  if (window.scrollX !== wx || window.scrollY !== wy) window.scrollTo(wx, wy);
  return true;
}
// 「1 人」のポーズの一覧に出さないもの
const P1_HIDE = new Set(["sit_knees", "seiza", "crossleg", "sidesit", "think", "hips", "crouch_think", "stretch", "selfie", "chinrest", "heart", "hands_chest", "salute", "sword_ready", "sword_raise", "gun_aim", "bow_draw", "spear_ready", "shield_guard", "katana_high", "katana_lunge", "katana_draw", "katana_leap", "katana_low", "katana_rest", "sword_kneel", "rifle_prone", "rifle_carry", "rifle_sit", "pistol_crouch", "dual_pistols", "staff_ready", "tongue", "drink", "phone", "read", "joy", "fistpump"]);
function renderPoseP() {
  const box = $('[data-c="posep"]'), o = selObj();
  const tabs = [["one", "1 人"], ["two", "2 人"], ["hand", "手"], ["img", "画像から"]];
  if (!tabs.some(([k]) => k === st.ptab)) st.ptab = "one";
  let h = `<div class="tabs">${tabs.map(([k, l]) => `<button data-pt="${k}" class="${st.ptab === k ? "on" : ""}">${l}</button>`).join("")}</div>`;
  if (o?.kind !== "doll" && st.ptab !== "img") h += `<div class="note">${esc(T("人物を選ぶと、ポーズを付けられます"))}</div>`;
  if (st.ptab === "img") h += dwHtml();
  else if (st.ptab === "one") {
    const cus = customPoses();
    h += `<div class="row" style="margin-bottom:6px">${[["all", "全身"], ["upper", "上半身だけ"], ["lower", "下半身だけ"]].map(([k, l]) => `<button data-ps="${k}" class="${st.pscope === k ? "on" : ""}" title="ポーズを当てる範囲です。範囲の外の関節は今のまま残ります(タイムラインの貼り付けにも使います)">${l}</button>`).join("")}</div>
      <div class="row" style="margin-bottom:6px">${ck("pstay", "移動させない", !!st.pstay, "ポーズ・モーションで、人物の立っている位置(腰の前後・左右の位置)を今のまま変えません")}</div>
      <div class="row" style="margin-bottom:6px">${ck("pnorot", "回転させない", !!st.pnorot, "ポーズで、人物の向き(腰の左右の向き)を今のまま変えません")}</div>
      <div class="row" style="margin-bottom:6px">${ck("pitems", "持ち物も一緒に持たせる", st.pitems, "剣・スマホなど、ポーズで使う物も手に持たせます。別のポーズにすると、前のポーズの持ち物は自動で外れます。持たせた物は、クリックして Delete キーで外せます")}</div>
      <div class="thg">${D.POSES1.filter(([id]) => !P1_HIDE.has(id)).map(([id, n]) => `<button data-p1="${id}" title="${esc(T(n))}"><img data-th="p1:${id}" alt=""><span>${esc(n)}</span></button>`).join("")}
      ${cus.map((p) => `<button data-p1="${esc(p.id)}" title="${esc(p.name)}"><img data-th="p1:${esc(p.id)}" alt=""><span>${esc(p.name)}</span></button>`).join("")}</div>
      <div class="row" style="margin-top:6px"><button data-c="psave" title="選んだ人物の今のポーズを、名前を付けて登録します">＋ 今のポーズを登録</button>${cus.length ? `<button data-c="pdel" title="登録したポーズを消します">登録を消す…</button>` : ""}</div>`;
  } else if (st.ptab === "two") {
    h += `<div class="row" style="margin-bottom:6px">${ck("pstay", "位置を移動しない", !!st.pstay, "ポーズ・モーションで、人物の立っている位置(腰の前後・左右の位置)を今のまま変えません")}</div>
      <div class="row" style="margin-bottom:6px">${ck("pitems", "持ち物も一緒に持たせる", st.pitems, "傘・剣など、ポーズで使う物も手に持たせます。別のポーズにすると、前のポーズの持ち物は自動で外れます")}</div>
      <div class="thg">${D.POSES2_SHOWN.map(([id, n]) => `<button data-p2="${id}" title="${esc(T(n))}"><img data-th="p2:${id}" alt=""><span>${esc(n)}</span></button>`).join("")}</div>
      <div class="row" style="margin-top:6px"><button data-c="pswap" title="A と B の役割・位置を入れ替えます"${st.pair ? "" : " disabled"}>⇄ A と B を入れ替える</button></div>
      <div class="note">選んだ人物が A になります。Shift+クリックで 2 人目を選ぶと、その人が B になります(選んでいなければ近くの人物、いなければ B を追加します)。</div>`;
  } else if (st.ptab === "hand") {
    h += `<div class="row"><button data-hs="L" class="${st.handSide === "L" ? "on" : ""}">左手</button><button data-hs="R" class="${st.handSide === "R" ? "on" : ""}">右手</button><button data-hs="B" class="${st.handSide === "B" ? "on" : ""}">両手</button></div>
      <div class="row" style="margin-top:6px">${D.HANDS.map(([k, n]) => `<button data-hand="${k}">${esc(n)}</button>`).join("")}</div>
      <h5>${esc(T("物をつかむ"))}</h5>
      <div class="row"><button data-c="grabL" title="左手に一番近い物へ手をのばし、指を物に当たるまで曲げて、手に付けます(手を動かすと一緒に動きます)">左手でつかむ</button><button data-c="grabR" title="右手に一番近い物へ手をのばし、指を物に当たるまで曲げて、手に付けます(手を動かすと一緒に動きます)">右手でつかむ</button><button data-c="grabOff" title="手に付けた物を離し、指を開きます">離す</button></div>
      <div class="note">${esc(T("手が届かないほど遠い物は、手のひらへ引き寄せてからつかみます。"))}</div>`;
  }
  const re = setBox(box, h);
  if (re && (st.ptab === "one" || st.ptab === "two")) observeThumbs(box);
  if (st.ptab === "img") dwDraw();
  renderOpsP();
}
// 操作: 関節・髪や服の揺れる骨・くっつける
function renderOpsP() {
  const box = $('[data-c="opsp"]'), o = selObj(); if (!box || box.closest("section").classList.contains("sec-folded")) return;
  const tabs = [["joint", "関節"], ["sec", "髪・服"], ["link", "くっつける"]];
  let h = `<div class="tabs">${tabs.map(([k, l]) => `<button data-opt="${k}" class="${st.otab === k ? "on" : ""}">${esc(T(l))}</button>`).join("")}</div>`;
  if (o?.kind !== "doll" && st.otab !== "link") h += `<div class="note">${esc(T("人物を選ぶと、ポーズを付けられます"))}</div>`;
  if (st.otab === "link") h += linksHtml();
  else if (st.otab === "sec") h += secHtml(o);
  else {
    const J = o?.kind === "doll" ? o.node.userData.dj : null, j = J && st.joint ? J[st.joint] : null;
    const opts = [["", "(関節を選ぶ)"], ...D.JOINT_NAMES.map((n) => [n, D.JOINT_LABEL[n]]), ...D.ALL_JOINTS.filter(D.isFinger).map((n) => [n, jointLabel(n)])];
    h += `${fl("関節", sel("jsel", opts, st.joint || ""))}
      ${j ? rg("j.0", "X 軸", -180, 180, 1, r2(j.rotation.x * R2D, 1)) + rg("j.1", "Y 軸", -180, 180, 1, r2(j.rotation.y * R2D, 1)) + rg("j.2", "Z 軸", -180, 180, 1, r2(j.rotation.z * R2D, 1)) : ""}
      <div class="note">${esc(T("関節の印(髪・スカートの骨も)を選んで「動かす」(G)で引っぱると、親の関節が付いてきます"))}</div>
      <div class="row" style="margin-top:6px"><button data-c="jreset"${j ? "" : " disabled"}>この関節をリセット</button><button data-c="preset" title="立った姿勢に戻します">全身をリセット</button></div>
      <div class="row"><button data-c="pmirror" title="ポーズを左右反転します">左右反転</button><button data-c="pcopy" title="左半身のポーズを右半身にコピーします">左を右にコピー</button><button data-c="pground" title="足の裏を床に合わせます">床に合わせる</button></div>
      <div class="note">画面の黄色い点(関節)をクリックして、出てくる輪をドラッグすると回せます。</div>`;
  }
  setBox(box, h);
}
const secTab = () => st.otab === "sec" && !$('.side > [data-sec="ops"]')?.classList.contains("sec-folded"); // 髪・服の骨の印は、この欄を開いているときだけ出す

// ---------------------------------------------------------------- 髪・服(揺れる骨)
const SEC_NAME = Object.fromEntries(D.SEC_CATS);
const secLabel = (c) => `${T(SEC_NAME[c.cat] || c.cat)}${c.dir ? " " + T(c.dir) : ""}${c.num ? " " + c.num : ""}`;
function secHtml(o) {
  if (o?.kind !== "doll") return "";
  const info = D.secInfo(o.node);
  if (!info?.chains.length) return `<div class="note">${esc(T("このモデルには、髪や服の揺れる骨がありません"))}</div>`;
  const w = D.windGet(o.node), cats = new Set(info.chains.map((c) => c.cat));
  let h = `<div class="note">${esc(T("髪・スカートなどの揺れる部分は、「髪や服を自然に垂らす(物理)」をオンにすると、重力で下へ垂れ、体の動きについて揺れます。髪のなびき・風の向きで流れる向きを、スカートの広がりですその開きを整えます。下の束を選んで骨の点を回すと、その束は物理で揺らさず、動かした形のままになります(「この束を元に戻す」で物理に戻ります)。人物以外の物を重力で動かすときは、物を選んで「重力(物理)」を使います。"))}</div>` + ck("phys", "髪や服を自然に垂らす(物理)", info.physics, "オフにすると、モデルの元の形のまま動かしません。手で動かした束は、どちらでもその形を保ちます");
  if ([...cats].some((c) => c.startsWith("hair"))) h += rg("wind.0", "髪のなびき", 0, 90, 1, r2(w[0], 1), "風で髪が流れる強さ(角度)") + rg("wind.1", "風の向き", -180, 180, 1, r2(w[1], 1), "0 で前から後ろへ、90 で人物の右から左へ流れます");
  if (cats.has("skirt")) h += rg("wind.2", "スカートの広がり", -20, 60, 1, r2(w[2], 1), "スカートのすそを外へ広げる角度。マイナスですぼまります") + ck("skirtcol", "スカートを脚にめり込ませない", o.spec.skirtCol !== false, "脚を上げたり座ったりしたとき、スカートが脚の中に入らないように、脚の外へ押し出します");
  for (const [cat] of D.SEC_CATS) {
    const list = info.chains.filter((c) => c.cat === cat);
    if (!list.length) continue;
    h += `<h5>${esc(T(SEC_NAME[cat]))}</h5><div class="row">${list.map((c) => `<button data-sch="${c.id}" class="${c.id === st.secChain ? "on" : ""}" title="${esc(T("{0} の骨 {1} 本", secLabel(c), c.bones.length))}">${esc(secLabel(c))}${c.manual ? " *" : ""}</button>`).join("")}</div>`;
  }
  const ch = info.chains.find((c) => c.id === st.secChain);
  if (ch) {
    const cur = st.joint?.startsWith("s:") && ch.bones.includes(st.joint.slice(2)) ? st.joint.slice(2) : null;
    h += `<h5>${esc(secLabel(ch))}</h5><div class="row">${ch.bones.map((b, i) => `<button data-sj="${esc(b)}" class="${cur === b ? "on" : ""}" title="${esc(T("付け根から {0} 番目", i + 1))}">${i + 1}</button>`).join("")}</div>`;
    if (cur) { const v = D.secGet(o.node, cur); h += rg("j.0", "X 軸", -180, 180, 1, r2(v[0], 1)) + rg("j.1", "Y 軸", -180, 180, 1, r2(v[1], 1)) + rg("j.2", "Z 軸", -180, 180, 1, r2(v[2], 1)); }
    h += `<div class="row" style="margin-top:6px"><button data-c="secchreset" title="この束を手で動かす前に戻します(物理に戻ります)"${ch.manual ? "" : " disabled"}>この束を元に戻す</button><button data-c="secmirror" title="この束の形を、左右反対の束に写します">反対側にコピー</button></div>`;
  }
  h += `<div class="row" style="margin-top:6px"><button data-c="secreset" title="手で動かした髪・服を、すべて物理に戻します"${info.chains.some((c) => c.manual) ? "" : " disabled"}>すべて元に戻す</button></div>
    <div class="note">${esc(T("束を選ぶと画面に骨の点が出ます。点をクリックして輪をドラッグすると回せます。手で動かした束(* の付いた束)は、物理で揺らさずにその形を保ちます。ポーズとタイムラインのキーにも入ります。"))}</div>`;
  return h;
}

// ---------------------------------------------------------------- 画像から姿勢を読み取る(DWPose)
const DW_REPO = "yzd-v/DWPose";
const dwGet = async () => { const j = await (await api.fetchApi("/cca_generator/model3d/dwpose", { cache: "no-store" })).json(); if (!j.ok) throw new Error(j.error); return j; };
function dwHtml() {
  const i = st.dw.info;
  let h = `<div class="note">${esc(T("写真やイラストから人の姿勢を読み取って、人物に当てはめます。"))}</div>`;
  if (!i) return h + `<div class="note">${esc(T("確認しています…"))}</div>`;
  if (i.failed) return h + `<div class="note">${esc(i.error || "")}</div><div class="row"><button data-c="dwref">🔄 ${esc(T("もう一度確かめる"))}</button></div>`;
  if (!i.have) {
    const on = !!i.active;
    return h + `<div class="note">${esc(T("読み取りには DWPose のモデル({0}、合わせて約 {1}MB・Apache-2.0)が必要です。「ダウンロードする」を押して確認したときだけダウンロードし、{2} に入れます。", i.names.join("・"), i.size_mb, i.dir))}</div>
      <div class="row" style="margin-top:6px"><button data-c="dwfetch" class="pri"${on ? " disabled" : ""}>${esc(on ? `${T("ダウンロード中")} ${st.dw.pct}%` : T("ダウンロードする"))}</button>${on ? `<button data-c="dwcancel">${esc(T("中止"))}</button>` : ""}<button data-c="dwref" title="${esc(T("入っているかを確かめ直します"))}">🔄</button></div>
      <div data-c="dwprog"${on ? "" : " hidden"}><div class="bar"><i style="width:${st.dw.pct}%"></i></div><div class="note" data-c="dwmsg">${esc(st.dw.text)}</div></div>
      ${i.error ? `<div class="note">${esc(i.error)}</div>` : ""}
      <div class="note">${esc(T("手で入れるときは、Hugging Face の {0} から 2 つのファイルを {1} に入れて、🔄 を押してください。", i.repo, i.dir))}</div>`;
  }
  if (!i.runtime) return h + `<div class="note">${esc(T("読み取りに使う onnxruntime が入っていません。ComfyUI の Python で次を実行してから、ComfyUI を再起動してください。"))}</div><code class="cmd">${esc(i.pip)}</code>
      <div class="row" style="margin-top:6px"><button data-c="dwref">🔄 ${esc(T("もう一度確かめる"))}</button></div>`;
  return h + `<div class="note">${esc(i.gpu ? T("読み取りには GPU({0})を使います。", i.gpu) : T("GPU を使える部品が入っていないため、CPU で読み取ります(少し時間がかかります)。GPU で読み取るには、ComfyUI の Python で次を実行してから、ComfyUI を再起動してください。"))}</div>${i.gpu ? "" : `<code class="cmd">${esc(i.pip_gpu || i.pip)}</code>`}
    <div class="row" style="margin-top:6px"><button data-c="dwpick" class="pri">🖼 ${esc(T("画像を選んで読み取る"))}</button>${st.dw.res?.people?.length ? `<button data-c="dwapply" title="${esc(T("読み取った姿勢を、選んだ人物にもう一度当てはめます"))}">${esc(T("もう一度当てはめる"))}</button>` : ""}</div>
    ${ck("dw.all", "見つかった全員に当てはめる(足りない人物は追加します)", st.dw.all)}
    ${ck("dw.hands", "手の指も合わせる", st.dw.hands)}
    <div class="dwpv" data-c="dwpv">${esc(T("画像をここへドラッグ&ドロップしても読み取れます"))}</div>
    <div class="note">${esc(T("奥行きは写り方から推し量るので、正面から写した画像ほど正確です。細かいところは「関節」で直せます。"))}</div>`;
}
async function dwStatus() {
  try { st.dw.info = await dwGet(); } catch (e) { st.dw.info = { failed: true, error: e.message }; }
  if (st.ptab === "img") renderPoseP();
  if (st.dw.info?.active) dwPoll();
}
let dwPolling = false;
async function dwPoll() {
  if (dwPolling) return;
  dwPolling = true;
  try {
    for (;;) {
      await sleep(2000);
      try { st.dw.info = await dwGet(); } catch { continue; }
      if (!st.dw.info.active) break;
    }
    if (st.dw.info.error) askNotice(st.dw.info.error + (/timeout|timed out/i.test(st.dw.info.error) ? "\n\n" + T("通信が途中で切れました。もう一度「ダウンロードする」を押すと、入っている分は捨てずに続きから取得します。") : ""), { T });
    else if (st.dw.info.have) notify("ダウンロードが終わりました。", "info");
  } finally {
    dwPolling = false; st.dw.pct = 0; st.dw.text = "";
    if (st.ptab === "img") renderPoseP();
  }
}
function dwProgress(d) {
  if (d.repo !== DW_REPO || !d.total) return;
  const gb = (b) => (b / 1e9).toFixed(1);
  st.dw.pct = Math.min(100, Math.round((100 * d.done) / d.total));
  st.dw.text = T("{0} / {1} GB({2}%)・ファイル {3} / {4}", gb(d.done), gb(d.total), st.dw.pct, d.index || 0, d.count || 0);
  const bar = ui?.querySelector('[data-c="dwprog"]');
  if (!bar) return;
  bar.hidden = false;
  bar.querySelector("i").style.width = `${st.dw.pct}%`;
  bar.querySelector('[data-c="dwmsg"]').textContent = st.dw.text;
  const b = ui.querySelector('[data-c="dwfetch"]'); if (b) b.textContent = `${T("ダウンロード中")} ${st.dw.pct}%`;
}
async function dwFetch() {
  const i = st.dw.info;
  if (!i?.names) return;
  if (!(await askYesNo(T("画像から姿勢を読み取るモデル(DWPose: {0}、合わせて約 {1}MB)を、Hugging Face の {2} からダウンロードして {3} に入れます。始めますか?", i.names.join("・"), i.size_mb, i.repo, i.dir), { T, ok: "ダウンロードする" }))) return;
  const j = await (await api.fetchApi("/cca_generator/model3d/dwpose/fetch", { method: "POST" })).json();
  if (!j.ok) throw new Error(j.error);
  st.dw.info = j; st.dw.pct = 0; st.dw.text = T("ダウンロードを始めています…");
  renderPoseP();
  dwPoll();
}
function dwDraw() {
  const box = ui.querySelector('[data-c="dwpv"]'), img = st.dw.img;
  if (!box || !img?.naturalWidth) return;
  const W = Math.max(120, box.clientWidth - 10), k = Math.min(W / img.naturalWidth, 260 / img.naturalHeight);
  const cv = document.createElement("canvas"), dpr = window.devicePixelRatio || 1;
  cv.width = Math.round(img.naturalWidth * k * dpr); cv.height = Math.round(img.naturalHeight * k * dpr);
  cv.style.width = `${Math.round(img.naturalWidth * k)}px`;
  const c = cv.getContext("2d");
  c.drawImage(img, 0, 0, cv.width, cv.height);
  const R = st.dw.res;
  if (R?.people) {
    const sx = cv.width / R.w, sy = cv.height / R.h, r = Math.max(1.5, 2.5 * dpr), ok = (p) => p && p[2] >= 0.3;
    const map = [0, -1, 6, 8, 10, 5, 7, 9, 12, 14, 16, 11, 13, 15, 2, 1, 4, 3];
    for (const pe of R.people) {
      const kp = pe.kp, neck = ok(kp[5]) && ok(kp[6]) ? [(kp[5][0] + kp[6][0]) / 2, (kp[5][1] + kp[6][1]) / 2, 1] : null;
      const B = map.map((i) => (i < 0 ? neck : ok(kp[i]) ? kp[i] : null));
      c.lineWidth = Math.max(2, 3 * dpr);
      OP_LIMB.forEach(([a, b], i) => { if (!B[a] || !B[b]) return; c.strokeStyle = `rgb(${OP_COL[i].join(",")})`; c.beginPath(); c.moveTo(B[a][0] * sx, B[a][1] * sy); c.lineTo(B[b][0] * sx, B[b][1] * sy); c.stroke(); });
      B.forEach((p, i) => { if (!p) return; c.fillStyle = `rgb(${OP_COL[i].join(",")})`; c.beginPath(); c.arc(p[0] * sx, p[1] * sy, r, 0, Math.PI * 2); c.fill(); });
      if (st.dw.hands) for (const base of [91, 112]) {
        const hp = kp.slice(base, base + 21).map((p) => (ok(p) ? p : null));
        c.lineWidth = Math.max(1, 1.5 * dpr);
        HAND_E.forEach(([a, b], i) => { if (!hp[a] || !hp[b]) return; c.strokeStyle = `hsl(${(i / HAND_E.length) * 360},100%,50%)`; c.beginPath(); c.moveTo(hp[a][0] * sx, hp[a][1] * sy); c.lineTo(hp[b][0] * sx, hp[b][1] * sy); c.stroke(); });
      }
    }
  }
  box.replaceChildren(cv);
}
async function dwRead(file) {
  if (!file) return;
  if (!/^image\//.test(file.type || "") && !/\.(png|jpe?g|webp|bmp|gif)$/i.test(file.name || "")) { notify("画像ファイルを選んでください", "info"); return; }
  const img = new Image();
  img.src = URL.createObjectURL(file);
  try { await img.decode(); } catch { notify("画像を読み込めませんでした", "error"); return; }
  if (st.dw.img?.src) URL.revokeObjectURL(st.dw.img.src);
  st.dw.img = img; st.dw.res = null;
  renderPoseP();
  busy(T("画像から姿勢を読み取っています…"));
  try {
    const fd = new FormData();
    fd.append("image", file, file.name || "image.png");
    const r = await api.fetchApi("/cca_generator/model3d/dwpose/detect", { method: "POST", body: fd });
    const j = await r.json().catch(() => ({ ok: false, error: r.statusText }));
    if (!j.ok) throw new Error(j.error || r.statusText);
    st.dw.res = j;
    renderPoseP();
    if (!j.people.length) { notify("人が見つかりませんでした", "info"); return; }
    dwApply();
  } catch (e) { notify(`${T("読み取れませんでした")}: ${e.message}`, "error"); }
  finally { busy(""); }
}
async function dwApply() {
  await ensureDef();
  const R = st.dw.res;
  if (!R?.people?.length) return;
  let first = selObj();
  pushUndo();
  if (first?.kind !== "doll") { first = newDoll("f", false); addObj(first); }
  const people = st.dw.all ? R.people : R.people.slice(0, 1);
  const others = st.objs.filter((x) => x.kind === "doll" && x !== first && !x.hidden && !x.locked);
  const used = [first], infos = [];
  for (let i = 0; i < people.length; i++) {
    let o = used[i];
    if (!o) {
      o = others.shift();
      if (!o) { const spec = JSON.parse(JSON.stringify(first.spec)); o = { kind: "doll", spec, node: D.buildDoll(THREE, spec), name: nameFor("doll") }; addObj(o, { select: false, place: false }); }
      used.push(o);
    }
    infos.push(D.fitPose(o.node, THREE, people[i].kp, { hands: st.dw.hands }));
  }
  const base = { p: first.node.position.clone(), q: first.node.quaternion.clone() }, i0 = infos[0];
  used.forEach((o, i) => {
    const f = infos[i];
    if (i > 0 && f && i0?.hip && f.hip) {
      const dx = (f.hip.x - i0.hip.x) / i0.s, dz = clamp((f.s / i0.s - 1) * 2.5, -2, 2);
      o.node.position.copy(base.p).add(new THREE.Vector3(dx, 0, dz).applyQuaternion(base.q));
      o.node.quaternion.copy(base.q);
    }
    autoKey(o);
  });
  const n = infos.filter(Boolean).length;
  st.pair = null;
  touch(); renderSide(); renderLayers(); fitShadow();
  camPreset("front"); fitTo(used);
  need();
  if (!n) notify("体の点が足りず、姿勢を当てはめられませんでした", "info");
  else notify(T("{0} 人の姿勢を当てはめました。細かいところは「関節」で直せます。", n), "info");
}
function syncJoint() {
  const o = selObj();
  if (o && o.kind !== "doll" && st.joint?.startsWith("p:")) {
    const n = partNode(o, st.joint.slice(2));
    if (n) [n.rotation.x, n.rotation.y, n.rotation.z].forEach((v, i) => { for (const el of $$(`[data-k="pj.${i}"]`)) if (document.activeElement !== el) el.value = r2(v * R2D, 1); });
    if (n) n.position.toArray().forEach((v, i) => { for (const el of $$(`[data-k="pjp.${i}"]`)) if (document.activeElement !== el) el.value = r2(v, 3); });
    return;
  }
  if (o?.kind === "doll" && st.otab === "sec" && st.joint?.startsWith("s:")) {
    D.secGet(o.node, st.joint.slice(2)).forEach((v, i) => { for (const el of $$(`[data-k="j.${i}"]`)) if (document.activeElement !== el) el.value = r2(v, 1); });
    return;
  }
  if (o?.kind !== "doll" || !st.joint || /^[sxp]:/.test(st.joint)) return;
  const j = o.node.userData.dj[st.joint];
  if (!j) return;
  [j.rotation.x, j.rotation.y, j.rotation.z].forEach((v, i) => { for (const el of $$(`[data-k="j.${i}"]`)) if (document.activeElement !== el) el.value = r2(v * R2D, 1); });
}
// 点の選択が変わったら、1 回の作業として覚える(「元に戻す」で、編集と同じ順番に 1 つずつ戻る)
function selMark(E) {
  if (E.selDrag) return; const S = E.sel, P = E.selPrev; if (!P || P.length !== S.length) { E.selPrev = S.slice(); return; } let ch = false; for (let i = 0; i < S.length; i++) if (S[i] !== P[i]) { ch = true; break; } if (!ch) return;
  st.undo.push({ selDiff: true, E, sel: P }); if (st.undo.length > MAX_UNDO) st.undo.shift(); st.redo = []; E.selPrev = S.slice(); refreshHd();
}
function renderMesh() {
  const box = $('[data-c="meshp"]'), o = selObj(), E = st.edit; if (E?.sel) selMark(E);
  if (!E) {
    const ok = o && o.kind !== "path";
    box.innerHTML = `<div class="row"><button data-c="edit" class="pri"${ok ? "" : " disabled"} title="選んだ物の形を、点を動かしたりブラシでなぞったりして変えます(Tab)">✎ 形の編集を始める</button></div>
      <div class="note${o && !ok ? " kfnote" : ""}">${esc(T(o?.kind === "doll" ? "骨・ポーズ・体格・服の設定を残したまま、今のポーズで形を変えられます。" : o?.kind === "path" ? "パスは、先に「メッシュに変換」すると使えます。" : ok ? "TRELLIS.2 などで作った大きなモデルもそのまま編集できます。" : "物を選んでから始めます。"))}</div>${o && !ok ? `<div class="row"><button data-c="tomesh" title="${esc(T("形だけのメッシュにして、点を編集できるようにします"))}">${esc(T("メッシュに変換"))}</button></div>` : ""}`;
    return;
  }
  const t = E.tool, sm = st.ed.selMode, nd = E.doll ? " disabled" : "";
  let h = `<div class="row"><button data-c="edit" class="on" title="編集を終わります(Tab)">✔ 編集を終わる</button><span class="note">${esc(T("{0} 点中 {1} 点を選択", E.W.toLocaleString(), E.ns.toLocaleString()))}</span></div>
    <div class="tabs" style="margin-top:6px">${ETOOLS.map(([k, l]) => `<button data-etool="${k}" class="${t === k ? "on" : ""}">${esc(T(l))}</button>`).join("")}</div>`;
  if (t === "select") {
    h += `<div class="row">${[["box", "四角で囲む"], ["lasso", "なげなわ"], ["brush", "ブラシで塗る"]].map(([k, l]) => `<button data-esel="${k}" class="${sm === k ? "on" : ""}">${esc(T(l))}</button>`).join("")}</div>
      ${sm === "brush" ? rg("ed.bsize", "ブラシの大きさ(画面の px)", 4, 400, 1, st.ed.bsize) : ""}
      <div class="row"><button data-c="eall">すべて選ぶ</button><button data-c="enone">選択を外す</button><button data-c="einv">選択を反転</button></div>
      <div class="row"><button data-c="elinked" title="選んだ点とつながっている部分をすべて選びます(L)。離れた小さなかけらを消すときに使います"${E.ns ? "" : " disabled"}>つながった部分を選ぶ</button><button data-c="egrow"${E.ns ? "" : " disabled"}>選択を広げる</button><button data-c="eshrink"${E.ns ? "" : " disabled"}>選択を狭める</button></div>
      <div class="note">${esc(T("点が細かい所は、近づくと点と線が見えます。"))}</div>
      ${ck("ed.xray", "裏側の点も選ぶ(透かして表示)", st.ed.xray)}
      ${ck("ed.soft", "まわりの点もなだらかに動かす", st.ed.soft)}${st.ed.soft ? rg("ed.radius", "影響の範囲(m)", 0.005, 2, 0.005, st.ed.radius) : ""}`;
  } else {
    h += `${rg("ed.bsize", "ブラシの大きさ(画面の px)", 4, 400, 1, st.ed.bsize)}${rg("ed.bstr", "強さ", 0.05, 1, 0.05, st.ed.bstr)}
      ${ck("ed.mask", "選んだ点だけに効かせる", st.ed.mask, "先に「選ぶ」で点を選んでおくと、そこだけが変わります")}`;
  }
  h += `${ck("ed.mirror", "左右対称に編集する(X)", st.ed.mirror)}
    <h5>形を整える</h5>
    <div class="row"><button data-c="edel" title="選んだ点と、その点を使う面を消します(Delete)"${E.ns ? "" : " disabled"}>選んだ点を消す</button><button data-c="esmooth" title="選んだ点(なければ全体)をなめらかにします">${esc(T(E.ns ? "選んだ所をなめらかに" : "全体をなめらかに"))}</button><button data-c="esub" title="面を 4 つに分けて細かくします"${nd}>細かくする</button></div>
    <div class="row"><button data-c="enorm1" title="面のつなぎ目をなめらかに見せます"${nd}>なめらかに表示</button><button data-c="enorm0" title="面ごとに角ばって見せます"${nd}>角ばって表示</button></div>
    <div class="row"><button data-c="esymr" title="真ん中で切って、右側(正面から見て右)の形を左側へ写します">右側を左へ写す</button><button data-c="esyml" title="真ん中で切って、左側(正面から見て左)の形を右側へ写します">左側を右へ写す</button></div>
    <div class="row"><button data-c="emerge" title="近い点をひとつにまとめて、点を減らします。点を選んでいるときは、その中だけ"${nd}>近い点をまとめる</button></div>${E.doll ? `<div class="note">${esc(T("点の数を変える操作は、骨と体格の設定が使えなくなるため、人物では選べません。左右へ写すのは、編集で動かした分です。"))}</div>` : ""}
    <div class="note">${esc(T(t === "select" ? "点を選んで、動かす・回す・大きさ(G・R・S)で形を変えます。Ctrl+Z で元に戻せます。" : "物の上をなぞって形を変えます。Ctrl+Z で元に戻せます。"))}</div>`;
  if (!setBox(box, h)) return;
}
function renderLook() {
  const box = $('[data-c="lookp"]'); if (!box) return;
  const o = selObj();
  if (o?.kind !== "doll") { setBox(box, `<div class="note">${esc(T("人物を選ぶと、見た目を変えられます"))}</div>`); return; }
  const s = o.spec;
  setBox(box, `<div class="row"><button data-look="model" class="${s.look !== "mono" && s.look !== "doll" ? "on" : ""}">モデルのまま</button><button data-look="mono" class="${s.look === "mono" ? "on" : ""}" title="目や口などの細かい部分を消して、ひとつの色で表示します">単色(マネキン風)</button><button data-look="doll" class="${s.look === "doll" ? "on" : ""}" title="このモデル自身の体だけを、ひとつの色で表示します。服・髪・飾りを外した状態です(持たせた小物はそのまま)">素体(服・髪なし)</button></div>
      ${s.look === "mono" || s.look === "doll" ? `${fl("色", col("d.skin", s.skin || "#dcd6e6"))}<div class="sw">${D.SKINS.map((x) => `<button data-skin="${x}" style="background:${x}" title="${x}"></button>`).join("")}</div>` : ""}`);
}
// 玩具箱の「ぬれ・よごれ」: 選んだ人物に付ける物
// 玩具箱の「体操」: くり返しの動きを、設定を変えながらその場で動かす。1 回分のくり返しを mp4 で出せる(タイムラインのキーは変えない)
const AERO = ["bridge", "hipthrust", "situp", "ballbounce", "straddle"];
let AE = null, aeT = 0; // { o, keys, len, raw, t, add, id, t0 }
const aeCfg = () => (st.ae ||= { id: "bridge", amt: 100, reps: 1, len: 40, hold: 0, scope: "all", stay: false, extra: true, pars: {}, times: 4 });
const aeList = (o) => D.MOTIONS.filter(([id]) => AERO.includes(id) && !(id === "hipthrust" && /chibi/i.test(o?.node.userData.vm?.key || o?.spec.model || "")));
function renderAero() {
  const box = $('[data-c="aerop"]'); if (!box) return; const o = AE?.o || selObj(), a = aeCfg();
  for (const b of $$('[data-c="aero"]')) b.classList.toggle("on", !!st.aeOn);
  if (!st.aeOn || o?.kind !== "doll") { setBox(box, ""); return; }
  const L = aeList(o); if (!L.some(([id]) => id === a.id)) a.id = L[0][0]; const cur = (a.pars[a.id] ||= {});
  setBox(box, `${fl("動き", sel("ae.id", L.map(([id, n]) => [id, T(n)]), a.id))}
      ${rg("ae.amt", "動きの大きさ", 10, 150, 5, a.amt, "100 がふつうです")}${rg("ae.len", "1 回のフレーム数", 6, 240, 1, a.len, "小さいほど速く動きます")}${rg("ae.hold", "止める(フレーム数)", 0, 120, 1, a.hold, "いちばん動いた所で止める長さです")}
      ${D.motionParams(a.id).map(([k, l, x, y, step, def, tip]) => Array.isArray(x) ? fl(T(l), sel("aep." + k, x.map(([v, n]) => [v, T(n)]), cur[k] ?? y), T(step || "")) : rg("aep." + k, T(l), x, y, step, cur[k] ?? def, T(tip || ""))).join("")}
      ${ck("ae.extra", T("使う物も一緒に置く"), a.extra, T("バランスボール・ヨガマットなどを、動かしている間だけ置きます"))}
      <div class="row" style="margin-top:6px"><button data-c="aeplay" class="${AE ? "on" : ""}">${esc(T(AE ? "■ 止める" : "▶ 動かす"))}</button></div>
      ${rg("ae.times", "くり返す回数(mp4)", 1, 30, 1, a.times)}
      <div class="row" style="margin-top:6px"><button data-c="aemp4" title="${esc(T("今の設定の動きを、つなぎ目の無いくり返しで output フォルダに保存します"))}">${esc(T("(今の設定の)ループをmp4で出力する"))}</button></div>`);
}
function aeSet(k, v) {
  const a = aeCfg(); if (k.startsWith("aep.")) (a.pars[a.id] ||= {})[k.slice(4)] = v; else { const q = k.slice(3); a[q] = q === "id" ? v : q === "extra" ? !!v : +v; if (q === "times") return; if (q === "id") renderAero(); }
  if (AE) { clearTimeout(aeT); aeT = setTimeout(() => { if (!AE) return; const o = AE.o; aeStop(); aeStart(o); renderAero(); }, 150); }
}
function aeStart(o = selObj()) {
  if (o?.kind !== "doll") { notify(T("先に人物を選んでください"), "info"); return false; }
  aeStop(); const a = aeCfg(), raw = JSON.parse(JSON.stringify(D.getRaw(o.node))), t = tOf(o.node), ids = new Set(st.objs.map((x) => x.id)), tl = { ...st.tl }, mo = st.mo, un = st.undo.slice(), re = st.redo.slice(), was = [st.sel, st.joint];
  let keys = {}; const pars = Object.fromEntries(D.motionParams(a.id).map(([k, , x, y, , def]) => [k, a.pars[a.id]?.[k] ?? (Array.isArray(x) ? y : def)]));
  if (st.sel !== o.id) selectObj(o.id);
  try { st.tl.keys = {}; st.tl.f = 0; st.tl.play = false; st.mo = { ...a, reps: 1, pars: { [a.id]: pars } }; addMotion(true); keys = st.tl.keys; } finally { Object.assign(st.tl, tl); st.mo = mo; st.undo = un; st.redo = re; }
  const len = Math.max(1, ...(keys[o.id] || []).map((k) => k.f)); AE = { o, keys, len, raw, t, add: st.objs.filter((x) => !ids.has(x.id)), last: new Map(), f: 0, t0: performance.now(), id: 0 }; if (st.sel !== was[0]) selectObj(...was);
  const go = () => { if (!AE) return; if (!st.objs.includes(AE.o) || !ui.classList.contains("open")) { aeStop(); renderAero(); return; } if (!AE.hold) aeFrame((((performance.now() - AE.t0) / 1000) * st.tl.fps) % AE.len); AE.id = requestAnimationFrame(go); }; go(); renderTl(); refreshHd(); return true;
}
// 動かしている間に、位置・回転・大きさが変えられていたら、その場所で続ける(毎コマ、始めた場所へ戻さない)。人物を動かしたときは、ボール・マットも一緒に動かす
function aeMoved() {
  const A = AE, M = (t) => new THREE.Matrix4().compose(new THREE.Vector3().fromArray(t, 0), new THREE.Quaternion().fromArray(t, 3), new THREE.Vector3().fromArray(t, 7)); if (!A) return;
  const shift = (x, D, k) => { const go = (t) => { const p = new THREE.Vector3().fromArray(t, 0).applyMatrix4(D.m), q = D.q.clone().multiply(new THREE.Quaternion().fromArray(t, 3)); p.toArray(t, 0); q.toArray(t, 3); for (let i = 0; i < 3; i++) t[7 + i] *= D.s[i]; return t; };
    for (const e of A.keys[x.id] || []) go(e.t); if (x === A.o) go(A.t); if (k) { const t = go(tOf(x.node)); setT(x.node, t); } };
  for (const x of [A.o, ...A.add]) { const a = A.last.get(x), b = tOf(x.node); if (!a || a.every((v, i) => Math.abs(v - b[i]) < 2e-5)) continue;
    const D = { m: M(b).multiply(M(a).invert()), q: new THREE.Quaternion().fromArray(b, 3).multiply(new THREE.Quaternion().fromArray(a, 3).invert()), s: [0, 1, 2].map((i) => b[7 + i] / (a[7 + i] || 1)) };
    shift(x, D, false); if (x === A.o) for (const y of A.add) { shift(y, D, true); A.last.set(y, tOf(y.node)); } A.last.set(x, b); }
}
// 選んでいる人物を動かす: 動かしている間に別の人物を選んだら、その人物に替える
function aeFollow() { const o = selObj(); if (!AE || AE.hold || !o || o.kind !== "doll" || o === AE.o) return; aeStop(); aeStart(o); renderAero(); }
// 元に戻す・一時保存に、動きの途中の形やボール・マットが入らないようにする
function aeRest(fn) { const A = AE, L = st.objs; aeMoved(); AE = null; const raw = D.getRaw(A.o.node), t = tOf(A.o.node); try { st.objs = L.filter((x) => !A.add.includes(x)); D.setRaw(A.o.node, A.raw, { reset: true }); setT(A.o.node, A.t); return fn(); } finally { st.objs = L; D.setRaw(A.o.node, raw, { reset: true }); setT(A.o.node, t); AE = A; } }
function aeFrame(f) { aeMoved(); const K = st.tl.keys, C = st.tl.cam; st.tl.keys = AE.keys; if (C) st.tl.cam = []; try { applyFrame(f); } finally { st.tl.keys = K; if (C) st.tl.cam = C; } for (const x of [AE.o, ...AE.add]) AE.last.set(x, tOf(x.node)); }
function aeStop() {
  if (!AE) return; if (st.objs.includes(AE.o)) aeMoved(); const A = AE; AE = null; cancelAnimationFrame(A.id); clearTimeout(aeT);
  for (const x of A.add) { x.node.parent?.remove(x.node); const i = st.objs.indexOf(x); if (i >= 0) st.objs.splice(i, 1); }
  if (st.objs.includes(A.o)) { D.setRaw(A.o.node, A.raw, { reset: true }); setT(A.o.node, A.t); } if (A.add.length) { if (!byId(st.sel)) selectObj(A.o.id); renderLayers(); } need();
}
async function aeMp4(btn) {
  const had = !!AE; if (!AE && !aeStart()) return; const A = AE, a = aeCfg(), fps = st.tl.fps || 30, n = Math.max(2, Math.round(A.len)); let [W, H] = outSize(1920); W -= W % 2; H -= H % 2;
  A.hold = true; g.vrmHold = true; const rr = shotRenderer(), out = document.createElement("canvas"); out.width = W; out.height = H; const oc = out.getContext("2d"), fd = new FormData();
  try {
    // 1 回分は、揺れ物を落ち着かせるために撮らずに動かす。2 回目を撮ると、つなぎ目が合う
    for (let i = 0; i < n * 2; i++) {
      aeFrame(((i % n) * A.len) / n); for (const x of st.objs) if (x.kind === "doll" && !x.hidden) D.vrmTick(x.node, 1 / fps);
      if (i < n) { if (i % 8 === 0) await sleep(0); continue; }
      const src = renderImage(W, H, rr); oc.fillStyle = bgColor() || "#ffffff"; oc.fillRect(0, 0, W, H); oc.drawImage(src, 0, 0); fd.append("frame", await new Promise((r) => out.toBlob(r, "image/jpeg", 0.95)), "f.jpg"); busy(T("動画を作っています… {0} / {1}", i - n + 1, n));
    }
  } finally { g.vrmHold = false; A.hold = false; A.t0 = performance.now(); if (!had) { aeStop(); renderAero(); } }
  fd.append("fps", String(fps)); fd.append("times", String(a.times)); fd.append("name", String(st.out.name || "").trim() || "3d_loop"); const pre = ctx.outPrefix?.(); if (pre != null) fd.append("prefix", pre);
  const r = await api.fetchApi("/cca_generator/model3d/loop_mp4", { method: "POST", body: fd }), j = await r.json().catch(() => ({})); if (!r.ok || !j.ok) throw new Error(j.error || `${r.status}`);
  ctx.notify(`${T("保存しました")}: ${j.path}`, "info", btn, { sticky: true, file: { filename: j.filename, subfolder: j.subfolder || "", type: "output" } });
}
function renderToyFx() {
  const box = $('[data-c="toyfxp"]'); if (!box) return;
  const o = selObj();
  for (const b of $$('[data-c="toyfx"]')) b.classList.toggle("on", !!st.toyFx && o?.kind === "doll");
  if (!st.toyFx || o?.kind !== "doll") { setBox(box, ""); return; }
  const s = o.spec;
  // 体に付く物: 雨にぬれる・ペンキをかぶる・ケチャップ・生クリームが付く(動いても体に付いたまま)
  const x = { ...D.FX_DEF, ...(s.fx || {}) };
  setBox(box, `<div class="note">${esc(T("体に付く物です。動いても体に付いたままです。量を 0 にすると消えます"))}</div>
      <div class="fxg"><h5>${esc(T("ぬれ(雨・水)"))}</h5>
      ${rg("d.fx.wet", "ぬれ具合(処理高)", 0, 1, 0.01, x.wet, "肌・髪・服を、ぬれた見た目にします(暗く・あざやかになり、つやが出ます)。上を向いた所ほど強くぬれます")}
      ${rg("d.fx.drops", "しずくの多さ(処理高)", 0, 1, 0.01, x.drops, "体の表面に付いた水のしずくの多さ")}</div>
      <div class="fxg"><h5>${esc(T("ペンキ"))}</h5>
      ${fl("かかり方", sel("d.fx.paintMode", [["head", "頭からかぶる(髪にも)"], ["front", "正面からかかる"], ["rand", "ランダムな所にかかる(そこから広がる)"]], x.paintMode))}
      ${rg("d.fx.paint", "かかった量", 0, 1, 0.01, x.paint, "ペンキがかかった広さ。ふちから下へ筋になってたれます")}
      ${fl("ペンキの色", col("d.fx.paintC", x.paintC))}
      ${rg("d.fx.seedP", "付き方を変える", 1, 50, 1, x.seedP ?? x.seed, "ペンキの付く場所と筋の並びを変えます")}</div>
      <div class="fxg"><h5>${esc(T("ケチャップ"))}</h5>
      ${rg("d.fx.cream", "付いた量", 0, 1, 0.01, x.cream, "ケチャップの付いた所の数。体の動きについていきます")}
      ${fl("色", col("d.fx.creamCol", x.creamCol || D.FX_DEF.creamCol))}
      ${rg("d.fx.seed", "付き方を変える", 1, 50, 1, x.seed, "ケチャップの付く場所と筋の並びを変えます")}
      ${fl("付く場所", sel("d.fx.creamAt", D.CREAM_AT, x.creamAt))}
      ${ck("d.fx.creamDrip", "下へたれる", x.creamDrip !== false, "付いた所から下へ、重さでたれた形にします")}</div>
      <div class="fxg"><h5>${esc(T("生クリーム"))}</h5>
      ${rg("d.fx.cream2", "付いた量", 0, 1, 0.01, x.cream2, "生クリームを塗り広げた所の数。体の動きについていきます")}
      ${fl("色", col("d.fx.cream2Col", x.cream2Col || D.FX_DEF.cream2Col))}
      ${rg("d.fx.cream2T", "厚み", 0, 1, 0.01, x.cream2T ?? 0.5, "薄く付いた所と、ぼてっと載った塊の厚み")}
      ${rg("d.fx.cream2Cov", "覆う広さ", 0, 1, 0.01, x.cream2Cov ?? 0.5, "0 でところどころに点々と、1 で付いた所をほぼ全部おおいます")}
      ${rg("d.fx.cream2Op", "濃さ", 0.05, 1, 0.01, x.cream2Op ?? 1, "付いたクリームの濃さ。下げると肌が透けて見えます")}
      ${fl("付く場所", sel("d.fx.cream2At", D.CREAM_AT, x.cream2At))}
      ${ck("d.fx.cream2Drip", "下へたれる", x.cream2Drip !== false, "付いた所から下へ、少したれた形にします")}
      ${ck("d.fx.cream2Eat", "クリームを食べる", !!x.cream2Eat, "口を開けて、口の中にもクリームが入ります")}
      ${rg("d.fx.seed2", "付き方を変える", 1, 50, 1, x.seed2 ?? x.seed, "生クリームの付く場所を変えます")}</div>
      <div class="row" style="margin-top:6px"><button data-c="fxclear" title="ぬれ・ペンキ・ケチャップ・生クリームを、すべて消します">すべて消す</button></div>`);
}
function renderPathP() {
  const box = $('[data-c="pathp"]'), o = selObj();
  const kinds = `<div class="row">${Object.entries(PATH_K).map(([k, [n]]) => `<button data-c="pkind" data-v="${k}"${pathK() === PATH_K[k] ? ' class="on"' : ""}>${esc(T(n))}</button>`).join("")}</div>`;
  if (st.path) { box.innerHTML = `${kinds}<div class="row"><button data-c="pfinish" class="pri">✔ 完成(Enter)</button><button data-c="pcancel">やめる(Esc)</button></div><div class="note">${esc(T("{0} 点", st.path.pts.length))}</div>`; return; }
  let h = `${kinds}<div class="row"><button data-c="pdraw" title="${esc(T("選んだ種類の線を描きます。操作は画像編集の「パスを編集」と同じです。クリックで点を置き、Alt+クリックで曲がり方を変えます。画面をなぞると、手描きの線になります"))}">〰 線を描く</button></div>`;
  if (o?.kind === "path") h += `<div class="row" style="margin-top:6px"><button data-c="pedit"${o.path.type === "lathe" ? " disabled" : ""} title="${esc(T("描いたときと同じ操作で、点と曲がり方をもう一度直します"))}">${esc(T("線を編集する"))}</button></div><div class="row" style="margin-top:6px"><button data-c="ppadd"${st.ppt != null ? "" : " disabled"} title="選んだ点の次に点を足します">点を足す</button><button data-c="ppdel"${st.ppt != null && o.path.pts.length > 2 ? "" : " disabled"}>点を消す</button></div>
    <div class="note">${esc(T("画面の点をクリックして選び、ドラッグで動かします。形・太さは「オブジェクト」で変えられます。"))}</div>`;
  if (!setBox(box, h)) return;
}
function renderLib() {
  const box = $('[data-c="libg"]'), q = st.libQ.trim().toLowerCase();
  const list = LIB.filter((x) => (st.libCat === "all" || x[1] === st.libCat) && (!q || x[2].toLowerCase().includes(q) || T(x[2]).toLowerCase().includes(q) || x[0].includes(q)));
  const al = (st.assets?.items || []).filter((x) => x.kind !== "vrm" && x.kind !== "inner" && x.kind !== "uanim" && x.kind !== "mat" && (st.libCat === "all" || x.cat === st.libCat) && (!q || x.name.toLowerCase().includes(q) || (x.pack || "").toLowerCase().includes(q)));
  box.innerHTML = list.map(([id, , n]) => `<button data-lib="${id}" title="${esc(T(n))}"><img data-th="lib:${id}" alt=""><span>${esc(n)}</span></button>`).join("")
    + al.map((x) => `<button data-asset="${esc(x.file)}" title="${esc(`${x.name}\n${x.pack}${x.credit ? ` / ${x.credit}` : ""} (${x.license})`)}"><img src="${esc(ASSET_BASE + x.thumb.split("/").map(encodeURIComponent).join("/"))}" alt="" loading="lazy"><span>${esc(x.name)}</span></button>`).join("") || `<div class="note">${esc(T("見つかりません"))}</div>`;
  observeThumbs(box);
}
// 素材のシーン: 使う素材がすべて入っているときだけ出す
const assetSceneOk = (sc) => { const have = new Set((st.assets?.items || []).map((x) => "asset:" + x.file)); return sc[3].every((it) => !Array.isArray(it) || !String(it[0]).startsWith("asset:") || have.has(it[0])); };
function renderScenes() {
  const btn = ([id, n, em]) => `<button data-scene="${id}" title="${esc(T(n))}"><i>${em}</i><span>${esc(n)}</span></button>`;
  $('[data-c="sceneg"]').innerHTML = SCENES.map(btn).join("");
  const al = ASSET_SCENES.filter(assetSceneOk);
  $('[data-c="sceneg2"]').innerHTML = al.map(btn).join("");
  $('[data-c="sceneah"]').hidden = !al.length;
}
function refreshHd() {
  if (!ui) return;
  $('[data-c="undo"]').disabled = (!st.undo.length && !rigCan("undo")) || st.busy;
  $('[data-c="redo"]').disabled = (!st.redo.length && !rigCan("redo")) || st.busy;
  const none = !st.objs.length || st.busy;
  for (const k of ["save", "download", "copyimg", "use", "hsave"]) $(`[data-c="${k}"]`).disabled = none;
  $('[data-c="hist"]').disabled = st.busy;
  if (st.like) lk.hist?.();
}
// 裏での読み込み(動きを借りるファイルなど): 読み込んでいる間は上に知らせる
let loadN = 0;
// 標準の人物(CCA(ちび))は、使うときに初めて読み込む(エディタを開いただけでは読み込まない)
function ensureDef() { return D.modelReady("cca_std_lite") ? Promise.resolve() : loadModelB("cca_std_lite").catch((e) => console.warn("[CCA 3D]", e)); }
function loadModelB(k, onRaw) { if (D.modelReady(k)) return D.loadModel(THREE, k); loadBusy(1); return D.loadModel(THREE, k, onRaw).finally(() => loadBusy(-1)); }
// 素の VRM を 1 回描くまで待つ(タブが裏で描画が止まっているときは 0.3 秒で先へ進む)
async function showRaw(node) {
  attachDraw(node); g.scene.add(node); g.raw = true;
  fitTo([...st.objs.filter((x) => !x.hidden), { node }]);
  g.need = true; g.camOnly = false;
  await new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(r)); setTimeout(r, 300); });
  let cv = null;
  try {
    const R = g.renderer, el = R.domElement;
    R.render(g.scene, g.cam);
    cv = document.createElement("canvas"); cv.width = el.width; cv.height = el.height;
    cv.getContext("2d").drawImage(el, 0, 0);
    Object.assign(cv.style, { position: "absolute", left: el.offsetLeft + "px", top: el.offsetTop + "px", width: el.clientWidth + "px", height: el.clientHeight + "px", pointerEvents: "none" });
    el.parentElement.appendChild(cv);
  } catch (e) { cv?.remove(); cv = null; }
  return () => { cv?.remove(); g.scene.remove(node); g.raw = false; g.need = true; g.camOnly = false; };
}
function loadBusy(dn) { loadN = Math.max(0, loadN + dn); if (!st.busy || loadN === 0) { const b = $(".busy"); if (!b) return; if (loadN > 0) { b.textContent = T("読み込み中です。動作が重くなります"); b.classList.add("on"); } else if (!st.busy) { b.textContent = ""; b.classList.remove("on"); } } }
function busy(text) {
  if (!text && st.busyHold) text = st.busyHold;
  st.busy = !!text;
  const b = $(".busy");
  b.textContent = text || "";
  b.classList.toggle("on", !!text);
  refreshHd();
}

// ---------------------------------------------------------------- 入力
function setVal(k, v) {
  const o = selObj();
  if (k.startsWith("bn.")) { swaySet(k.slice(3), v); return; }
  if (k.startsWith("cl.")) { colSet(k.slice(3), v); return; }
  if (k.startsWith("ae.") || k.startsWith("aep.")) { aeSet(k, v); return; }
  if (k.startsWith("fx.")) { fixSet(k.slice(3), v); return; }
  if (k.startsWith("np.")) { nprSet(k.slice(3), v); return; }
  if (k.startsWith("rg.")) { rigSet(k.slice(3), v); return; }
  if (k.startsWith("pj.")) { projSet(k.slice(3), v); return; }
  if (k.startsWith("pv.")) { viewSet(projView(), k.slice(3), v); return; }
  if (k === "libQ") { st.libQ = v; renderLib(); return; }
  if (k === "i2d.bc0" || k === "i2d.bc1") { if (o?.kind !== "doll") return; pushUndo(); const b = (o.spec.borrowC ||= []); b[+k.slice(-1)] = v; if (!b[0]) b[0] = v; refillSoon(o, false); touch(); return; }
  if (k === "i2d.ahoge") { if (o?.kind !== "doll") return; pushUndo(); o.spec.acc = (o.spec.acc || []).filter((a) => a.id !== "ahoge"); if (v !== "-" && v !== false) o.spec.acc.push({ id: "ahoge", ...(v && v !== true ? { k: v } : {}) }); refill(o); renderPerson(); touch(); return; }
  if (k === "libCat") { st.libCat = v; renderLib(); return; }
  if (k === "jsel") { if (o?.kind === "doll") selectObj(o.id, v || null); return; }
  if (k === "an.clip" && o) {
    gesture(); animStop(o);
    let src = null, clip = v;
    if (v && v.startsWith("[")) { try { [src, clip] = JSON.parse(v); } catch { clip = ""; } }
    o.anim = clip ? { clip, speed: o.anim?.speed ?? 1, ...(src ? { src } : {}) } : null;
    touch(); renderObj(); need(); return;
  }
  if (k === "an.speed" && o?.anim) { gesture(); o.anim.speed = +v || 1; touch(); need(); return; }
  if (k === "psel") { if (o && o.kind !== "doll") selectObj(o.id, v || null); return; }
  if (k === "ik") { st.ik = v; attachGizmo(); need(); return; }
  if (k === "keepppl") { st.keepPpl = !!v; return; }
  if (k.startsWith("ol.") && o?.kind === "lib" && LIGHT_DEF[o.libId]) {
    gesture();
    const b = k.slice(3), L = ((o.spec ||= {}).lt ||= { ...lightDefaults(o.libId), on: false });
    L[b] = b === "on" || b === "sh" ? !!v : b === "type" || b === "c" ? v : +v;
    syncLight(THREE, o.node, o.libId, L); touch(); need();
    if (b === "type" || b === "on") renderLtObj();
    return;
  }
  if (k.startsWith("pr.") && o && o.kind !== "doll") {
    const P = (o.press ||= { on: false, hard: 0.2, strength: 0.5 }), b = k.slice(3);
    P[b] = b === "on" ? !!v : +v;
    if (b === "on" && !v) pressReset(o);
    g.pressDirty = true; need(); touch();
    if (b === "on" || b === "hard") renderObj();
    return;
  }
  if (k.startsWith("ph.") && o && o.kind !== "doll") {
    const P = (o.phys ||= { ...PHYS_DEF }), b = k.slice(3);
    if (b.startsWith("w.")) { (P.w ||= PHYS_DEF.w.slice())[+b.slice(2)] = +v; } else P[b] = typeof v === "string" && b !== "mode" && b !== "pivot" ? +v : v;
    g.phys?.delete(o.id); touch();
    if (b === "mode" || b === "drive") renderObj();
    return;
  }
  if (k === "linkshow") { st.linkShow = !!v; lsSet("linkshow", st.linkShow); drawLinks(); need(); return; }
  if (k === "lmbcam") { st.lmbCam = !!v; lsSet("lmbcam", st.lmbCam); setOrbitButtons(); return; }
  if (k === "low") { st.low = !!v; lsSet("lowres", st.low); applyLow(); return; }
  if (k === "linkAuto") { st.linkAuto = !!v; lsSet("linkAuto", st.linkAuto); return; }
  if (k.startsWith("lk.")) { const b = k.slice(3); st.lk[b] = b === "a" || b === "b" ? +v : v; renderPoseP(); return; }
  if (k.startsWith("lkon.")) { const L = st.links[+k.slice(5)]; if (L) { pushUndo(); L.on = !!v; drawLinks(); need(); touch(); } return; }
  if (k === "pnorot") { st.pnorot = !!v; return; }
  if (k === "pstay") { st.pstay = !!v; for (const el of ui.querySelectorAll('[data-k="pstay"]')) el.checked = st.pstay; return; }
  if (k === "pitems") { st.pitems = !!v; lsSet("pitems", st.pitems); for (const el of ui.querySelectorAll('[data-k="pitems"]')) el.checked = st.pitems; return; }
  if (k === "skirtcol" && o?.kind === "doll") { pushUndo(); o.spec.skirtCol = !!v; D.setSkirtCol(o.node, v); touch(); need(); return; }
  if (k === "phys" && o?.kind === "doll") { pushUndo(); o.spec.physics = !!v; D.setPhysics(o.node, v); touch(); need(); return; }
  if (k === "d.model" && o?.kind === "doll") { changeModel(o, v); return; }
  if (k === "wsrc") { st.wearSrc = v; if (v && !D.modelReady(v)) loadModelB(v).catch((e) => { console.warn("[CCA 3D]", e); notify(`${T("読み込めませんでした")}: ${D.modelName(v)} (${vrmErr(e)})`, "error"); }).finally(renderPerson); renderPerson(); return; }
  if (k.startsWith("phl.") && o?.kind === "doll") {
    gesture();
    const c = k.slice(4), H = (o.spec.hairHL ||= { on: false, p: 0.9, w: 0.3 });
    H[c] = c === "c" || c === "tc" ? v : c === "on" ? !!v : +v;
    if (!H.c) H.c = hlDef((o.spec.acc || []).find((a) => a.id === "hbase")?.c || o.spec.hairC || "#3b2a24");
    for (const g of o.spec.phair || []) phApply(o, g.id);
    refillSoon(o, false);
    if (c === "on") renderPerson();
    return;
  }
  if (k.startsWith("phr.") && o?.kind === "doll") {
    gesture();
    const [, i, c] = k.split("."), x = o.spec.phair?.[+i];
    if (!x) return;
    x[c] = c === "c" || c === "sec" || c === "dc" ? v : +v;
    // 点の列の数が変わると、動かした分の並びが合わなくなるので元に戻す
    if (c === "fc" || c === "fm") { delete x.ch; delete x.ind; if (st.phStrand?.g === x.id) st.phStrand = null; }
    phApply(o, x.id); refillSoon(o, false); if (st.draw === "phflow") setTimeout(phFlowShow, 60);
    if (c === "sec") renderPerson();
    return;
  }
  if (k.startsWith("dptx.") && o?.kind === "doll") {
    const [, i, c] = k.split("."), p = D.partsOf(o.node.userData.vm?.key || o.spec.model)[+i];
    if (!p) return;
    pushUndo();
    const ps = (o.spec.parts ||= {}), x = (ps[p.key] ||= {});
    delete x.tm; delete x.ti;
    if (v) x[c] = v;
    if (c === "tm" && v && !D.modelReady(v)) loadModelB(v).then(() => refillSoon(o, false)).catch((e) => console.warn("[CCA 3D]", e));
    refill(o); renderPerson(); touch(); return;
  }
  if (k.startsWith("bs.") && o?.kind === "doll") {
    gesture();
    const nm = D.blendNames(o.node.userData.vm?.key || o.spec.model)[+k.slice(3)]?.[0];
    if (!nm) return;
    const F = (o.spec.face ||= {}), B = (F.bs ||= {});
    if (+v) B[nm] = +v; else delete B[nm];
    if (!Object.keys(B).length) delete F.bs;
    refillSoon(o, false); return;
  }
  if (k.startsWith("spr.") && o?.kind === "doll") {
    gesture();
    const i = k.lastIndexOf("."), g = k.slice(4, i), c = k.slice(i + 1), X = ((o.spec.spr ||= {})[g] ||= {});
    if (c === "off") { if (v) X.off = true; else delete X.off; } else X[c] = +v;
    refillSoon(o, false); return;
  }
  if (k.startsWith("tpl.") && o?.kind === "doll") {
    gesture();
    const [, i, c] = k.split("."), x = o.spec.tpl?.[+i];
    if (!x) return;
    const was = !!+x[c]; x[c] = c === "c" || c === "c2" || c === "frc" || c === "nk" ? v : +v; refillSoon(o, false);
    if (c === "fr" && was !== !!+x[c]) requestAnimationFrame(renderPerson);
    return;
  }
  if (k.startsWith("wsh.") && o?.kind === "doll") {
    gesture();
    const [, i, c] = k.split("."), w = o.spec.wear?.[+i];
    if (!w) return;
    (w.sh ||= {})[c] = +v; refillSoon(o, false);
    return;
  }
  if (k.startsWith("wear.") && o?.kind === "doll") {
    gesture();
    const [, i, c] = k.split("."), w = o.spec.wear?.[+i];
    if (!w) return;
    w[c] = v; refillSoon(o, false);
    requestAnimationFrame(() => { const r = ui.querySelector(`[data-wr="${i}"]`); if (r) r.disabled = false; });
    return;
  }
  if (k === "dw.all" || k === "dw.hands") { st.dw[k.slice(3)] = v; if (k === "dw.hands") dwDraw(); return; }
  const [a, b, c] = k.split(".");
  if (a === "cam") {
    const ang = camAngles();
    // 欄に出ている丸めた値と同じなら、操作で動かしたカメラを丸め直さない
    if (b !== "fov" && Math.abs(v - r2(ang[b], b === "dist" ? 2 : 0)) < 1e-9) return;
    if (b === "fov") { g.cam.fov = clamp(v, 10, 100); g.cam.updateProjectionMatrix(); need(); return; }
    setCam(b === "az" ? v : ang.az, b === "el" ? v : ang.el, b === "dist" ? Math.max(0.05, v) : ang.dist);
    return;
  }
  if (a === "lt") { st.light[b] = v; if (b === "sky" && SKY_LIGHT[v]) lightPreset(SKY_LIGHT[v], false); lsSet("light", st.light); applyLight(); return; }
  if (a === "out") {
    st.out[b] = b === "w" || b === "h" ? clamp(Math.round(v) || 1024, 16, 4096) : v;
    g.opDirty = true;
    lsSet("out", { ...st.out, name: "" });
    if (b === "bg") $('[data-c="obgc"]').hidden = v !== "color";
    placeFrame(); need();
    return;
  }
  if (a === "hist") { st.hist[b] = v; return; }
  if (a === "mo") { st.mo[b] = v; if (b === "extra") lsSet("moExtra", !!v); if (b === "id") renderMoPar(); return; }
  if (a === "mop") { ((st.mo.pars ||= {})[st.mo.id] ||= {})[b] = v; return; }
  if (a === "tl") {
    if (b === "f") { seek(v); return; }
    if (b === "len") st.tl.len = clamp(Math.round(v) || 120, 2, 6000);
    else if (b === "fps") st.tl.fps = clamp(Math.round(v) || 30, 1, 60);
    else if (b === "ip") { st.tl.ip = v; ipKeys(v); }
    else st.tl[b] = v;
    if (b === "ease") applyFrame(st.tl.f);
    drawTl();
    return;
  }
  if (a === "ed") {
    st.ed[b] = v;
    if (b === "xray") setXray(v);
    if (b === "soft") renderMesh();
    if (b === "mask" && st.edit) showPts(st.edit);
    if (b === "mirror" && st.edit) st.edit.mir = null;
    return;
  }
  if (!o) return;
  if (a === "o") {
    gesture();
    const n = o.node;
    if (b === "name") { o.name = String(v).trim() || o.name; renderLayers(); }
    else if (b === "s") n.scale.setScalar(Math.max(0.001, v));
    else if (b.startsWith("p")) n.position.setComponent(+b[1], v);
    else if (b.startsWith("r")) {
      const e = new THREE.Euler().setFromQuaternion(n.quaternion, "YXZ"), arr = [e.x, e.y, e.z];
      arr[+b[1]] = v * D2R;
      n.quaternion.setFromEuler(new THREE.Euler(arr[0], arr[1], arr[2], "YXZ"));
    }
    autoKey(o); touch(); need();
    return;
  }
  if (a === "mt") {
    const pk = k.slice(3);
    if (v === "img") return;
    if (v === "pick") {
      const inp = document.createElement("input"); inp.type = "file"; inp.accept = "image/*";
      inp.onchange = async () => {
        const f = inp.files?.[0]; if (!f) { renderObj(); return; }
        try { const url = await texDataUrl(f); pushUndo(); ((o.matp ||= {}).tex ||= {})[pk] = url; applyMats(o); touch(); }
        catch (e) { notify(T("画像を読み込めませんでした"), "error"); }
        renderObj();
      };
      inp.click(); renderObj(); return;
    }
    pushUndo(); const tx = ((o.matp ||= {}).tex ||= {}); if (v) tx[pk] = v; else delete tx[pk]; applyMats(o); touch(); return;
  }
  if (a === "m") { gesture(); o.mats[k.slice(2)] = v; applyMats(o); touch(); return; }
  if (a === "mp") { gesture(); (o.matp ||= {})[b] = v; applyMats(o); touch(); return; }
  if (a === "pa" && o.path) { gesture(); o.path[b] = b === "closed" ? !!v : b === "type" ? v : +v; buildPath(o, true); touch(); return; }
  if ((a === "pjp" || a === "pjs") && st.joint?.startsWith("p:")) {
    const n = partNode(o, st.joint.slice(2));
    if (!n || !Number.isFinite(+v)) return;
    gesture();
    if (a === "pjp") n.position.setComponent(+b, +v);
    else { const r = n.userData.rest; n.scale.set((r?.[7] || 1) * v, (r?.[8] || 1) * v, (r?.[9] || 1) * v); }
    n.updateMatrixWorld(true); updateOverlays(); autoKey(o); touch(); need();
    return;
  }
  if (a === "pj" && st.joint?.startsWith("p:")) {
    const n = partNode(o, st.joint.slice(2));
    if (!n) return;
    gesture();
    n.rotation[["x", "y", "z"][+b]] = v * D2R;
    autoKey(o); touch(); need();
    return;
  }
  if (a === "j" && o.kind === "doll" && st.joint?.startsWith("s:")) {
    gesture();
    const nm = st.joint.slice(2);
    D.secBake(o.node, nm, THREE);
    const v3 = D.secGet(o.node, nm); v3[+b] = v || 0.001;
    D.secSet(o.node, nm, v3);
    autoKey(o); touch(); need();
    return;
  }
  if (a === "j" && o.kind === "doll" && st.joint) {
    gesture();
    const j = o.node.userData.dj[st.joint];
    j.rotation[["x", "y", "z"][+b]] = v * D2R;
    autoKey(o); touch(); need();
    return;
  }
  if (a === "wind" && o.kind === "doll") { gesture(); D.windSet(o.node, +b, v); autoKey(o); touch(); need(); return; }
  if (a === "dp" && o.kind === "doll") {
    gesture();
    const p = D.partsOf(o.node.userData.vm?.key || o.spec.model)[+b];
    if (!p) return;
    ((o.spec.parts ||= {})[p.key] ||= {})[c] = v;
    refillSoon(o, false);
    requestAnimationFrame(() => { const r = ui.querySelector(`[data-dpr="${b}"]`); if (r) r.disabled = false; });
    return;
  }
  if (a === "acc" && o.kind === "doll") {
    gesture();
    const it = o.spec.acc[+b];
    if (!it) return;
    if (/^[or][012]$/.test(c)) { const A = (it[c[0]] ||= c[0] === "o" ? D.accO0(it.id) : [0, 0, 0]); A[+c[1]] = c[0] === "o" ? clamp(+v || 0, -3, 3) : clamp(+v || 0, -180, 180); }
    else if (c === "wpx") it.w = 0.002 * clamp(+v || 4, 1, 64);
    else if (/^(sw|sh|sd)$/.test(c)) { const n = clamp(+v || 1, 0.2, 4); if (n !== 1) it[c] = n; else delete it[c]; }
    else if (c === "gap") { const n = clamp(+v || 0, -2, 3); if (n) it.gap = n; else delete it.gap; }
    else if (c === "fx" || c === "fy" || c === "fold") { if (v) it[c] = 1; else delete it[c]; }
    else if (/^wp[012]$/.test(c)) { const tp0 = it.tp ?? 0.85; it.wp = it.wp?.length === 3 ? [...it.wp] : [1, 1 - tp0 * 0.5, 1 - tp0]; it.wp[+c[2]] = clamp((+v || 0) / 100, 0, 3); delete it.tp; }
    else if (c === "thp") it.th = clamp((+v || 100) / 100, 0.05, 1);
    else if (c === "wdp") it.wd = clamp((+v || 100) / 100, 1, 8);
    else if (HD_LIM[c] && HD_SHAPE.some(([x]) => x === c)) { const n = clamp(+v || 0, HD_LIM[c][0], HD_LIM[c][1]); if (n) it[c] = n; else delete it[c]; }
    else it[c] = c === "s" ? clamp(+v || 1, 0.2, 4) : v;
    delete it.auto;
    refillSoon(o, false);
    return;
  }
  if (a === "d" && o.kind === "doll") {
    gesture();
    // 左右の目で色を変える: 入れたら左目の色を右目と同じ色から始める
    if (k === "d.eyeLR") { if (v) o.spec.eyeCL = o.spec.eyeC || D.partsOf(o.node.userData.vm?.key || o.spec.model).find((p) => /_EyeIris_/i.test(p.key))?.avg || "#4a7bd0"; else delete o.spec.eyeCL; refillSoon(o, false); requestAnimationFrame(renderPerson); return; }
    // ケモ耳の左右を別々にする: 入れたら、右の耳は左の耳と同じ形から始める
    if (k === "d.ke.u") { const e = (o.spec.ke ||= {}); if (v) { e.R = { ...(e.L || {}) }; e.u = true; } else delete e.u; refillSoon(o, false); requestAnimationFrame(renderPerson); return; }
    const path = k.slice(2).split("."), last = path.pop();
    let t = o.spec;
    for (const p of path) t = t[p] ||= {};
    if (k === "d.fx.seed") { t.seed2 ??= t.seed ?? 1; t.seedP ??= t.seed ?? 1; } // ケチャップの付き方だけを変える(生クリーム・ペンキは、今の付き方のまま)
    // 歯を足した・外したとき: つまみから手を離したら、傾きの項目を出し入れする
    if (/^d\.face\.(tFang[UL]\d?|tInc[UL])$/.test(k) && !+t[last] !== !+v) { const f = () => { removeEventListener("pointerup", f, true); removeEventListener("keyup", f, true); clearTimeout(tm); requestAnimationFrame(renderPerson); }, tm = setTimeout(f, 1500); addEventListener("pointerup", f, true); addEventListener("keyup", f, true); }
    t[last] = v;
    if (k === "d.face.bangS") { delete o.spec.face.bangP; delete o.spec.face.bangT; delete o.spec.face.sideE; } // 形を選び直したら、その形の長さにする
    if (isChibiKey(o.node.userData.vm?.key || o.spec.model) && /^d\.(hairC|face\.(bangS|bangF|partW|hairLF|hairMs|hairMsSeed|perm[A-Z]))$/.test(k)) bangApply(o);
    else if (k === "d.face.bangS" && !o.spec.hair && D.canBangN(o.node.userData.vm?.key || o.spec.model)) { if (/^(hide|veil|center|between|seven)/.test(v)) o.spec.bangN = true; else delete o.spec.bangN; /* 「元のまま」とまっすぐな前髪は、モデルの前髪をそのまま・切りそろえて使う */ bangApply(o); } else if (o.spec.bangN && /^d\.(hairC|hair|face\.(hairH|eyeX|eyeY|bangF|partW|hairLF|hairMs|hairMsSeed|perm[A-Z]))$/.test(k)) bangApply(o);
    const re = /^(face\.bangS|face\.perm[WKS]|face\.eyeGrad|hair\.grad|inner\.[tb]|hairZ\.s[tk]|hairC2|hairTie|face\.tie[BK]|face\.sideTie|face\.stK|earBoth|earType|eyeMark|hlMark)$/.test(k.slice(2));
    refillSoon(o, /^(heads|height|body\.)/.test(k.slice(2)) || /^cloth\.shoes/.test(k.slice(2)));
    // 髪を取ってくるモデルがまだ読み込まれていなければ、読み込んでから付け直す
      if (k === "d.cloth") delete o.spec.clothG;
    if ((k === "d.hair" || k === "d.cloth" || k === "d.eyes") && v && !D.modelReady(v)) loadModelB(v).then(() => refillSoon(o, false)).catch((e) => console.warn("[CCA 3D]", e));
    if ((k === "d.cloth" && v) || (k === "d.fillBody" && v === "on")) { const dk = D.dollBodyFor(o.spec.model); if (dk && !D.modelReady(dk)) loadModelB(dk).then(() => refillSoon(o, false)).catch((e) => console.warn("[CCA 3D]", e)); }
    if (re) requestAnimationFrame(renderPerson);
  }
}
// 画面の操作。生成画面の「っぽい子3D」の調整の欄にも、同じ操作を付ける(uiEv)
const uiEv = [];
function onUi(t, f, o) { uiEv.push([t, f, o]); ui.addEventListener(t, f, o); }
const inUi = (e) => !!e && (ui.contains(e) || !!(st.like && lk.panel?.contains(e)));
function bindUi() {
  const side = $(".side");
  const onIn = (e) => {
    const el = e.target, k = el.dataset?.k;
    if (!k) return;
    const lab = el.closest("label.rg");
    if (lab) for (const x of lab.querySelectorAll("input")) if (x !== el) x.value = el.value;
    const v = el.type === "checkbox" ? el.checked : el.type === "range" || el.type === "number" ? +el.value : el.value;
    if ((el.type === "number" || el.type === "range") && !Number.isFinite(v)) return;
    setVal(k, v);
    if (e.type === "change") st.gest = false;
  };
  const stale = (e) => { for (let x = e.target; x && x !== ui; x = x.parentElement) if (x._h !== undefined) x._h = null; };
  onUi("input", stale, true); onUi("change", stale, true);
  D.paintImgOnLoad(() => { texImgReady(); for (const o of st.objs || []) if (o.spec?.paintImg) { if (o.kind === "doll") refillSoon(o); else applyMats(o); } });
  onUi("focusin", (e) => { const t = e.target; if (t?.matches?.('input[type="number"],input[type="text"]')) setTimeout(() => { if (document.activeElement !== t) return; /* すぐに別の所を押したとき、欄に戻さない(戻ると Del などのキーが欄に取られる) */ try { t.select(); } catch {} }, 0); });
  onUi("input", onIn);
  onUi("change", (e) => { if (e.target.type === "checkbox" || e.target.tagName === "SELECT" || e.target.type === "color" || e.target.type === "text") onIn(e); else st.gest = false; });
  onUi("pointerup", () => { st.gest = false; });
  $('[data-c="osize"]').onchange = (e) => {
    const [w, h] = e.target.value.split("x").map(Number);
    if (w && h) { setVal("out.w", w); setVal("out.h", h); for (const el of $$('[data-k="out.w"]')) el.value = w; for (const el of $$('[data-k="out.h"]')) el.value = h; }
    e.target.value = "";
  };
  onUi("click", onClick);
  fwSetup(ui);
  // 一覧で選んだり外したりしたときも、メニューの見えている所を動かさない
  ui.addEventListener("click", (e) => { const l = e.target.closest?.('[data-c="layers"]'); if (l) { pinSide(l); if (pinned) pinned.up = performance.now(); } }, true);
  // 付けている小物の一覧: 名前をクリックで選ぶ(位置と向きの欄が出る)
  onUi("click", (e) => { const r = e.target.closest("[data-ai]"), o = selObj(); if (!r || e.target.closest("button,input,select") || o?.kind !== "doll") return; st.accSel = st.accSel === +r.dataset.ai ? null : +r.dataset.ai; attachGizmo(); renderPerson(); });
  // 描く色と太さは、欄が描き直されても元に戻らないように覚えておく
  onUi("input", (e) => { const t = e.target, x = t?.dataset?.x; if (x === "dcol") st.drawC = t.value; else if (x === "dsz") { st.drawW = Math.max(1, Math.min(128, +t.value || 8)); for (const el of ui.querySelectorAll('[data-x="dsz"]')) if (el !== t) el.value = st.drawW; }
    else if (/^d(wr|wm|wt|th|wd|cu|wv|tw)$/.test(x || "")) { (st[st.dkind === "sheet" ? "dps" : "dp"] ||= {})[x.slice(1)] = +t.value || 0; hdPreview(); } else if (x === "dmode") { st.dmode = t.value === "pt" ? "pt" : "pen"; hdClear(); renderPerson(); } else if (x === "dgd") { st.dgd = t.checked; gdShow(); } else if (x === "dgs") { st.dgs = clamp(+t.value || 112, 90, 200); gdShow(); } else if (x === "dmir") st.drawMir = t.checked; else if (x === "dcl") st.drawCl = t.checked; else if (x === "dpt") st.dpt = t.value; else if (x === "dkind") { st.dkind = t.value === "sheet" ? "sheet" : "strand"; hdClear(); renderPerson(); } else if (x === "mtcat") { st.mtCat = t.value; renderPerson(); } else if (x === "sprg") {
      const keep = []; for (let e = t.parentElement; e; e = e.parentElement) if (e.scrollTop > 0 && !e.classList.contains("lylist")) keep.push([e, e.scrollTop]);
      const top = t.closest(".lylist")?.scrollTop || 0;
      st.sprG = t.value; renderPerson();
      const restore = () => { for (const [e, y] of keep) e.scrollTop = y; const l = document.querySelector('#cca-3d input[data-x="sprg"]')?.closest(".lylist"); if (l) l.scrollTop = top; };
      restore(); requestAnimationFrame(restore);
    }
    if (/^d(col|sz|wr|wm|wt|th|wd|cl|kind)$/.test(x || "") && st.hd) hdPreview(); });
  const dwZone = (e) => e.target.closest?.('[data-c="dwpv"]');
  onUi("dragover", (e) => { const z = dwZone(e); if (z && [...(e.dataTransfer?.items || [])].some((i) => i.kind === "file")) { e.preventDefault(); z.classList.add("drop"); } });
  onUi("dragleave", (e) => dwZone(e)?.classList.remove("drop"));
  onUi("drop", (e) => { const z = dwZone(e); if (!z) return; e.preventDefault(); z.classList.remove("drop"); dwRead(e.dataTransfer?.files?.[0]); });
  api.addEventListener("cca_generator.download", (e) => dwProgress(e.detail || {}));
  $('[data-c="layers"]').addEventListener("click", (e) => {
    const row = e.target.closest(".ly"), o = row && byId(+row.dataset.id);
    if (!o || e.target.closest("button") || (o.id === st.sel && !e.shiftKey && !e.altKey)) return;
    clickSelect(o, e);
  });
  $('[data-c="layers"]').addEventListener("dblclick", async (e) => {
    const row = e.target.closest(".ly"), o = row && byId(+row.dataset.id);
    if (!o || e.target.closest("button")) return;
    const n = await prompt("名前", o.name);
    if (n == null || !String(n).trim()) return;
    pushUndo(); o.name = String(n).trim(); renderSide(); touch();
  });
  bindTl();
  // 欄の外(画面・一覧など)を押したら、数字や名前の欄から抜ける(欄に入ったままだと、Del・BackSpace・G などのキーが欄のほうへ行き、選んだ物に効かない)
  onUi("pointerdown", (e) => { const f = document.activeElement; if (f && f !== e.target && inUi(f) && isField(f) && !isField(e.target) && !e.target.closest?.("label")) f.blur(); }, true);
  window.addEventListener("keydown", onKey, true);
  // 枠と骨の線を隠す(人物の欄のチェック)
  onUi("change", (e) => {
    if (e.target.matches?.("[data-alw]")) lsSet("always." + e.target.dataset.alw, e.target.checked);
    if (e.target.matches?.('[data-c="vthumb"]')) { lsSet("vthumb", e.target.checked); const a = $('.side > [data-sec="add"]'); a?.classList.toggle("nothumb", !e.target.checked); if (e.target.checked && a) observeThumbs(a); }
  });
  onUi("change", (e) => { if (e.target.matches?.('[data-c="noframe"]')) { st.noFrame = !e.target.checked; updateOverlays(); placeBxh(); need(); } });
}
async function onClick(e) {
  // ボタンのほか、一覧の名前(押せる文字。ボタンの見た目にしない)も押せる
  const t = e.target.closest('button, [data-dpo], [data-phsel], [data-tplsel], [data-plsel], [data-c="open3d"]');
  if (!t || !inUi(t) || t.disabled) return;
  const d = t.dataset, o = selObj();
  const run = async (fn) => { try { await fn(); } catch (err) { notify(`${T("できませんでした")}: ${err.message}`, "error", t); } };
  if (d.mode) { st.mode = d.mode; lsSet("mode", st.mode); if (st.mode !== "pro") { endEdit(true); stopPathDraw(false); st.ppt = null; } renderSide(); attachGizmo(); need(); return; }
  if (d.tool) { setTool(d.tool); return; }
  if (d.etool && st.edit) { st.ed.tool = st.edit.tool = d.etool; if (d.etool !== "select") g.tc.detach(); paintSel(st.edit); attachGizmo(); setOrbitButtons(); renderMesh(); return; }
  if (d.esel) { st.ed.selMode = d.esel; renderMesh(); return; }
  if (d.at) { st.atab = d.at; renderSide(); if (d.at === "lib") renderLib(); if (d.at === "file") renderUni(); if ((d.at === "file" || d.at === "person") && !st.fileList.length) refreshFiles(); else if (d.at === "person") renderVrmList(); return; }
  if (d.add) { await addVrm(d.add, t); return; }
  if (d.lib === "hose" || d.lib === "rope") {
    // ホース・ロープ: 点を動かして自由に曲げられる線(「プロ」で点を選んで動かす)
    pushUndo();
    const pts = [[-0.6, 0.02, 0], [-0.3, 0.02, 0.25], [0, 0.02, 0], [0.3, 0.02, -0.25], [0.6, 0.15, 0], [0.75, 0.5, 0.1]];
    const o = { kind: "path", node: new THREE.Group(), name: T(d.lib === "hose" ? "ホース" : "ロープ"), path: { pts, r: d.lib === "hose" ? 0.012 : 0.009, type: "tube", closed: false, seg: 24, c: d.lib === "hose" ? "#3fa34d" : "#c9a66b" } };
    addObj(o); buildPath(o); applyMats(o);
    if (st.mode !== "pro") { st.mode = "pro"; lsSet("mode", st.mode); renderSide(); }
    selectObj(o.id);
    notify("点(丸い印)をドラッグすると曲げられます。点を足すときはパスの欄から", "info");
    return;
  }
  if (d.lib) { await ensureLibGlb(d.lib); pushUndo(); addObj(newLib(d.lib)); return; }
  if (d.asset) { await placeValue("asset:" + d.asset, t); return; }
  if (d.scene) { loadScene(d.scene); return; }
  if (d.cam) { camPreset(d.cam); return; }
  if (d.lp) { lightPreset(d.lp); return; }
  if (d.ow) { st.out.what = d.ow; lsSet("out", { ...st.out, name: "" }); renderSide(); return; }
  if (d.ok) { st.out.kind = d.ok; lsSet("out", { ...st.out, name: "" }); renderSide(); return; }
  if (d.dt) {
    // 描く道具は、その道具のあるタブを離れたらやめる(毛束は「髪」、模様の塗りは「髪」「服」)
    if (st.draw && !(st.draw === "hair" ? d.dt === "hair" : d.dt === "hair" || d.dt === "cloth")) { hdClear(); st.draw = null; g.renderer.domElement.style.cursor = ""; }
    if (d.dt !== "hair") skOff();
    st.dtab = d.dt; if (d.dt === "hair") D.prepHair(selObj()?.node); renderPerson(); return;
  }
  if (d.opt) {
    if (o?.kind === "doll" && st.joint && (d.opt === "sec") !== st.joint.startsWith("s:")) { st.otab = d.opt; selectObj(o.id, null); }
    st.otab = d.opt; renderOpsP(); updateOverlays(); need(); return;
  }
  if (d.pt) {
    st.ptab = d.pt; renderPoseP(); need(); if (d.pt === "img" && (!st.dw.info || !st.dw.info.ready)) dwStatus(); return; }
  if (d.ac) { st.accCat = d.ac; renderPerson(); return; }
  if (d.p1) { applyPose1(d.p1); return; }
  if (d.p2) { applyPair(d.p2); return; }
  if (d.hs) { st.handSide = d.hs; renderPoseP(); return; }
  if (d.ps) { st.pscope = d.ps; renderPoseP(); return; }
  if (d.hand && o?.kind === "doll") { handPose(o, d.hand, st.handSide); return; }
  if (d.sch != null && o?.kind === "doll") { const ch = D.secInfo(o.node)?.chains[+d.sch]; if (ch) { st.secChain = ch.id; selectObj(o.id, "s:" + ch.bones[0]); } return; }
  if (d.sj && o?.kind === "doll") { selectObj(o.id, "s:" + d.sj); return; }
  if (d.cam) return;
  if (d.ly) {
    const row = t.closest(".ly"), lo = byId(+row.dataset.id);
    if (!lo) return;
    pushUndo();
    if (d.ly === "vis") { lo.hidden = !lo.hidden; lo.node.visible = !lo.hidden; }
    if (d.ly === "lock") lo.locked = !lo.locked;
    if (d.ly === "del") removeObj(lo);
    attachGizmo(); renderSide(); touch(); need();
    return;
  }
  if (d.heads && o?.kind === "doll") {
    pushUndo();
    const nd = D.dollDefaults(o.spec.sex, d.heads === "chibi");
    o.spec.heads = nd.heads; o.spec.height = nd.height;
    o.spec.body = { ...o.spec.body, torso: nd.body.torso, armLen: nd.body.armLen, legLen: nd.body.legLen, neck: nd.body.neck, hand: nd.body.hand, round: nd.body.round, thick: nd.body.thick, head: 1 };
    refill(o, true); renderPerson(); touch(); return;
  }
  if (d.skin && o?.kind === "doll") { pushUndo(); o.spec.skin = d.skin; refill(o); renderPerson(); touch(); return; }
  if (d.look && o?.kind === "doll") {
    pushUndo(); o.spec.look = d.look; refill(o); renderPerson(); touch();
    // 素体に使う体(同じ性別の体のそろったモデル)がまだ読み込まれていなければ、読み込んでから付け直す
    const dk = d.look === "doll" ? D.dollBodyFor(o.spec.model) : null;
    if (dk && !D.modelReady(dk)) loadModelB(dk).then(() => refill(o)).catch((e) => console.warn("[CCA 3D]", e));
    return;
  }

  if (d.dpo != null && o?.kind === "doll") {
    const p = D.partsOf(o.node.userData.vm?.key || o.spec.model)[+d.dpo];
    if (p) { st.dpOpen = st.dpOpen === p.key ? null : p.key; if (st.dpOpen) st.tplSel = null; renderPerson(); }
    return;
  }
  if (d.dpg != null && o?.kind === "doll") { partGizmo(o, +d.dpg); renderPerson(); return; }
  if (d.dpgm && st.ptG) { st.ptG.mode = d.dpgm; g.ptc?.setMode(d.dpgm); renderPerson(); return; }
  if (d.dpge && st.ptG) { partGizmoEnd(); renderPerson(); return; }
  if (d.dpt != null && o?.kind === "doll") {
    const p = D.partsOf(o.node.userData.vm?.key || o.spec.model)[+d.dpt], ps = o.spec.parts || {};
    if (!p || !ps[p.key]) return;
    pushUndo();
    for (const [k] of PT_KEYS) delete ps[p.key][k];
    if (!Object.keys(ps[p.key]).length) delete ps[p.key];
    refill(o); renderPerson(); touch();
    return;
  }
function partGizmo(o, i) {
  const M = o.node.userData.vm, p = M && D.partsOf(M.key)[i]; if (!p) return;
  const ms = M.C.meshes.filter((m, mi) => M.T.meshPart[mi] === p.key); if (!ms.length) return;
  if (st.ptG) partGizmoEnd();
  if (!g.ptc) {
    g.ptc = new g.TC(g.cam, g.renderer.domElement); g.ptc.setSize(0.8);
    g.ptcH = g.ptc.getHelper(); g.scene.add(g.ptcH);
    g.ptc.addEventListener("dragging-changed", (e) => { g.oc.enabled = !e.value; });
    g.ptc.addEventListener("mouseDown", () => { if (st.ptG) { pushUndo(); st.ptG.down = true; } });
    g.ptc.addEventListener("objectChange", () => partGizmoMove());
    g.ptc.addEventListener("mouseUp", () => { const G = st.ptG; if (!G?.down) return; G.down = false; refill(G.o); partGizmoBase(); renderPerson(); touch(); });
    g.ptc.addEventListener("change", need);
  }
  g.ptP ||= new THREE.Object3D(); if (g.ptP.parent !== g.scene) g.scene.add(g.ptP);
  st.ptG = { o, i, key: p.key, mode: "translate" };
  g.tcWas = g.tc.object || null; g.tc.detach();
  partGizmoBase(); g.ptc.attach(g.ptP); g.ptc.setMode("translate"); g.ptcH.visible = true; need();
}
function partGizmoBase() {
  const G = st.ptG; if (!G) return;
  const M = G.o.node.userData.vm; G.ms = M.C.meshes.filter((m, mi) => M.T.meshPart[mi] === G.key);
  const box = new THREE.Box3(); for (const m of G.ms) { m.updateWorldMatrix(true, false); box.expandByObject(m, true); }
  g.ptP.position.copy(box.isEmpty() ? new THREE.Vector3().setFromMatrixPosition(M.top.matrixWorld) : box.getCenter(new THREE.Vector3()));
  g.ptP.rotation.set(0, 0, 0, "YXZ"); g.ptP.scale.set(1, 1, 1); g.ptP.updateMatrixWorld(true);
  G.c0 = g.ptP.position.clone(); G.v0 = { ...((G.o.spec.parts || {})[G.key] || {}) };
}
function partGizmoMove() {
  const G = st.ptG; if (!G) return;
  const M = G.o.node.userData.vm, v0 = G.v0, R = 180 / Math.PI, r3 = (x) => Math.round(x * 1000) / 1000;
  const sk = (G.ms || []).some((m) => m.isSkinnedMesh);
  let root = G.ms?.[0] || M.top; while (sk && root.parent && !root.userData.dj) root = root.parent;
  const space = sk ? root : M.top, f = sk ? 1 : M.T.flip ? -1 : 1;
  space.updateWorldMatrix(true, false);
  const dl = g.ptP.position.clone().sub(G.c0).applyMatrix3(new THREE.Matrix3().setFromMatrix4(space.matrixWorld).invert()), sc = g.ptP.scale;
  const rq = space.getWorldQuaternion(new THREE.Quaternion()), e = new THREE.Euler().setFromQuaternion(rq.clone().invert().multiply(g.ptP.quaternion).multiply(rq), "YXZ");
  const v = { ...v0, px: r3((+v0.px || 0) + dl.x * f), py: r3((+v0.py || 0) + dl.y), pz: r3((+v0.pz || 0) + dl.z * f),
    rx: Math.round((+v0.rx || 0) + e.x * R * f), ry: Math.round((+v0.ry || 0) + e.y * R), rz: Math.round((+v0.rz || 0) + e.z * R * f),
    sx: r3((+(v0.sx ?? 1) || 1) * sc.x), sy: r3((+(v0.sy ?? 1) || 1) * sc.y), sz: r3((+(v0.sz ?? 1) || 1) * sc.z) };
  (G.o.spec.parts ||= {})[G.key] = v;
  for (const m of G.ms || []) D.partXform(THREE, m, v, M.T.flip);
  need();
}
function partGizmoEnd() {
  g.ptc?.detach(); if (g.ptcH) g.ptcH.visible = false;
  if (g.tcWas && g.tcWas.parent) g.tc.attach(g.tcWas); g.tcWas = null;
  st.ptG = null; need();
}
// 部品の色の設定: コピー・貼り付け・元に戻す(色の調整だけ。元に戻すは色相・彩度・明るさ・コントラストと影の設定)
  if (d.dpdraw != null && o?.kind === "doll") { openTexture(o, { part: +d.dpdraw }); return; }
  if ((d.dpcc != null || d.dpcv != null || d.dpcr != null) && o?.kind === "doll") {
    const p = D.partsOf(o.node.userData.vm?.key || o.spec.model)[+(d.dpcc ?? d.dpcv ?? d.dpcr)];
    if (!p) return;
    const ps = (o.spec.parts ||= {}), v = { ...(ps[p.key] || {}) }, CK = ["c", "c2", "ch", "cs", "cv", "cc", "shd"];
    if (d.dpcc != null) { st.pcClip = Object.fromEntries(CK.filter((k) => v[k] != null).map((k) => [k, v[k]])); notify(T("色の設定をコピーしました"), "info"); renderPerson(); return; }
    pushUndo();
    for (const k of d.dpcv != null || d.dpcr != null ? CK : ["ch", "cs", "cv", "cc", "shd"]) delete v[k];
    if (d.dpcv != null && st.pcClip) Object.assign(v, st.pcClip);
    if (Object.keys(v).length) ps[p.key] = v; else delete ps[p.key];
    refill(o); renderPerson(); touch();
    return;
  }
  if ((d.dpr != null || d.dph != null) && o?.kind === "doll") {
    const p = D.partsOf(o.node.userData.vm?.key || o.spec.model)[+(d.dpr ?? d.dph)];
    if (!p) return;
    pushUndo();
    const ps = (o.spec.parts ||= {}), v = { ...(ps[p.key] || {}) };
    if (d.dpr != null) { delete v.c; delete v.c2; } else v.hide = !v.hide;
    if (Object.keys(v).length) ps[p.key] = v; else delete ps[p.key];
    refill(o); renderPerson(); touch();
    // 服を消したときに体の穴をふさぐモデル(体のそろったモデル)を、まだなら読み込む
    { const dk = D.dollBodyFor(o.spec.model); if (v.hide && dk && !D.modelReady(dk)) loadModelB(dk).then(() => refillSoon(o, false)).catch((e) => console.warn("[CCA 3D]", e)); }
    return;
  }
  if ((d.phfm || d.phview != null || d.phfreset || d.phfone != null) && o?.kind === "doll") {
    const grp = (o.spec.phair || []).find((x) => x.id === st.phSel);
    if (d.phfm) { st.phFlowMode = d.phfm; renderPerson(); return; }
    if (d.phfone != null) { st.phStrand = null; renderPerson(); phFlowShow(); return; }
    if (d.phview != null) { phView(o, +d.phview); return; }
    if (d.phfreset && grp) { pushUndo(); if (st.phStrand?.g === grp.id) { if (grp.ind) delete grp.ind[st.phStrand.k]; } else { delete grp.ch; delete grp.ind; } phApply(o, grp.id); refillSoon(o, false); setTimeout(phFlowShow, 60); touch(); return; }
    return;
  }
  if ((d.phadd || d.phsel || d.phdup != null || d.phdel != null || d.phnew) && o?.kind === "doll") {
    const L = (o.spec.phair ||= []);
    if (d.phsel) { st.phSel = d.phsel; st.phStrand = null; renderPerson(); phFlowShow(); return; }
    pushUndo();
    const nid = () => "ph" + Math.random().toString(36).slice(2, 8);
    if (d.phnew) {
      // 元の髪(このモデルの髪の部品・ほかのモデルから借りた髪・作った毛束)を消し、ベースヘアーと前髪・横髪(左右)・後ろ髪を置く
      const key = o.node.userData.vm?.key || o.spec.model, ps = (o.spec.parts ||= {}), hc = o.spec.hairC || D.partsOf(key).find((p) => p.cat === "hair")?.avg || "#3b2a24";
      for (const p of D.partsOf(key)) if (p.cat === "hair") (ps[p.key] ||= {}).hide = true;
      delete o.spec.hair; delete o.spec.bangN;
      o.spec.acc = (o.spec.acc || []).filter((a) => !((a.id === "strand" || a.id === "hairdeco") && a.pg) && a.id !== "hbase");
      o.spec.acc.push({ id: "hbase", c: hc });
      o.spec.hairHL = { on: true, c: hlDef(hc), p: 0.9, w: 0.3, gl: 0.5, tc: hlDef(hc), tg: 0 };
      L.length = 0;
      const set = PH_SETS.find((x) => x[0] === d.phnew) || PH_SETS[0];
      // 短い髪型は、ベースヘアーの下のふちを上げる(短い毛束の下からベースヘアーがのぞかないように)
      if (set[3]) Object.assign(o.spec.acc.find((a) => a.id === "hbase"), set[3]);
      for (const pid of set[2]) for (const g of phFromPre(pid, hc)) L.push({ id: nid(), ...g });
      // 元の髪を消した形で作り直してから(頭の表面が髪の面から肌の面になる)、その面の上に毛束を置く
      refill(o);
      for (const g of L) phApply(o, g.id);
      st.phSel = L[0].id;
      refill(o); renderPerson(); touch(); return;
    }
    if (d.phadd) { const hc = (o.spec.acc || []).find((a) => a.id === "hbase")?.c || o.spec.hairC; const gs = phFromPre(d.phadd, hc).map((g) => ({ id: nid(), ...g })); for (const x of gs) { L.push(x); phApply(o, x.id); } st.phSel = gs[0]?.id || st.phSel; }
    else if (d.phdup != null) { const s0 = L[+d.phdup]; if (s0) { const x = { ...s0, id: nid() }; L.splice(+d.phdup + 1, 0, x); st.phSel = x.id; phApply(o, x.id); } }
    else { const s0 = L[+d.phdel]; if (s0) { L.splice(+d.phdel, 1); phApply(o, s0.id); if (s0.id === "bangs") delete o.spec.bangN; } }
    if (!L.length) delete o.spec.phair;
    refill(o); renderPerson(); touch(); return;
  }
  if (d.wadd != null && o?.kind === "doll" && st.wearSrc) {
    const m = st.wearSrc, e = D.itemsOf(m).find((x) => x.id === d.wadd);
    if (!e) return;
    pushUndo();
    const W = (o.spec.wear ||= []), i = W.findIndex((w) => w.m === m && w.it === e.id);
    if (i >= 0) { const [x] = W.splice(i, 1); autoShow(o, x?.autoHid); }
    else { const x = { m, it: e.id, sl: e.slot, lb: e.label, n: +d.wn || 0, avg: e.avg }; x.autoHid = autoHide(o, D.ownPartsFor(o.node.userData.vm?.key || o.spec.model, e.slot)); W.push(x); }
    if (!W.length) delete o.spec.wear;
    refill(o); renderPerson(); touch(); return;
  }
  if (d.spradd && o?.kind === "doll") {
    const v = ui.querySelector('[data-x="spradd"]')?.value; if (!v) return;
    pushUndo(); o.spec.sprAdd = [...new Set([...(o.spec.sprAdd || []), v])]; st.sprG = D.sprAddKey(v);
    refill(o); renderPerson(); touch(); return;
  }
  if (d.sprdel && o?.kind === "doll") {
    pushUndo(); o.spec.sprAdd = (o.spec.sprAdd || []).filter((k) => k !== d.sprdel); if (!o.spec.sprAdd.length) delete o.spec.sprAdd;
    if (o.spec.spr) { delete o.spec.spr[D.sprAddKey(d.sprdel)]; if (!Object.keys(o.spec.spr).length) delete o.spec.spr; }
    refill(o); renderPerson(); touch(); return;
  }
  if (d.sprr && o?.kind === "doll") {
    if (!o.spec.spr?.[d.sprr]) return;
    pushUndo(); delete o.spec.spr[d.sprr]; if (!Object.keys(o.spec.spr).length) delete o.spec.spr;
    refill(o); renderPerson(); touch(); return;
  }
  if (d.bph != null || d.gph != null) { const o = selObj(); if (o?.kind !== "doll") return; pushUndo(); const f = d.bph != null ? "bhide" : "ghide", k = d.bph ?? d.gph, h = (o.spec[f] ||= {}); if (h[k]) delete h[k]; else h[k] = true; refill(o); renderPerson(); touch(); return; }
  if ((d.tplset || d.tpladd || d.tplsel != null || d.tplh != null || d.tplx != null) && o?.kind === "doll") {
    const L = (o.spec.tpl ||= []);
    if (d.tplsel != null) { const n = +d.tplsel; st.tplSel = n < 0 || st.tplSel === n ? null : n; if (st.tplSel != null) st.dpOpen = null; renderPerson(); return; }
    pushUndo();
    const ok = o.node.userData.vm?.key || o.spec.model;
    // 服のセット: 今のテンプレートの服(インナーは残す)を、セットの服に入れ替える
    if (d.tplset) { const S = D.OUTFIT_SETS.find((x) => x[0] === d.tplset); if (S) {
      const rm = []; for (let i = L.length - 1; i >= 0; i--) if (!/^inner/.test(L[i].t)) rm.push(...L.splice(i, 1));
      for (const x of rm) autoShow(o, x.autoHid);
      for (const y of S[2]) { const x = JSON.parse(JSON.stringify(y)); x.autoHid = autoHide(o, ownHideFor(ok, x)); L.push(x); } st.tplSel = null; } }
    else if (d.tpladd) { const x = { t: d.tpladd, c: d.tpladd === "shoes" ? "#4a3a30" : /^inner/.test(d.tpladd) ? "#ffffff" : "#e8e8e8" }; x.autoHid = autoHide(o, D.ownPartsFor(ok, d.tpladd)); L.push(x); st.tplSel = L.length - 1; }
    else if (d.tplh != null) { const x = L[+d.tplh]; if (x) x.hide = !x.hide; }
    else { const [x] = L.splice(+d.tplx, 1); st.tplSel = null; if (x) autoShow(o, x.autoHid); }
    if (!L.length) delete o.spec.tpl;
    refill(o); renderPerson(); touch(); return;
  }
  if (d.mtr && o?.kind === "doll") {
    const [c, k] = d.mtr.split("."), X = o.spec.mt?.[c];
    if (!X) return;
    pushUndo();
    if (k === "*") delete o.spec.mt[c]; else delete X[k];
    if (o.spec.mt[c] && !Object.keys(o.spec.mt[c]).length) delete o.spec.mt[c];
    if (!Object.keys(o.spec.mt).length) delete o.spec.mt;
    refill(o); renderPerson(); touch(); return;
  }
  if ((d.wsh != null || d.wshr != null) && o?.kind === "doll") {
    if (d.wsh != null) { st.wearEd = st.wearEd === +d.wsh ? null : +d.wsh; renderPerson(); return; }
    const w = o.spec.wear?.[+d.wshr]; if (!w) return;
    pushUndo(); delete w.sh; refill(o); renderPerson(); touch(); return;
  }
  if ((d.wr != null || d.wh != null || d.wx != null) && o?.kind === "doll") {
    const W = o.spec.wear || [], i = +(d.wr ?? d.wh ?? d.wx), w = W[i];
    if (!w) return;
    pushUndo();
    if (d.wr != null) delete w.c; else if (d.wh != null) w.hide = !w.hide; else { W.splice(i, 1); st.wearEd = null; autoShow(o, w.autoHid); }
    if (!W.length) delete o.spec.wear;
    refill(o); renderPerson(); touch(); return;
  }
  if (d.acc && o?.kind === "doll") {
    pushUndo();
    const i = o.spec.acc.findIndex((a) => a.id === d.acc);
    if (i >= 0) o.spec.acc.splice(i, 1); else o.spec.acc.push({ id: d.acc, ...(D.accDef(d.acc)[6]?.lr ? { side: "R" } : {}) });
    // 付けた小物は選んだ状態にして、すぐ下に位置・向き・大きさの数値を出す
    st.accSel = i >= 0 ? null : o.spec.acc.length - 1;
    refill(o); renderPerson(); touch(); return;
  }
  if (d.lkdel != null) { pushUndo(); st.links.splice(+d.lkdel, 1); drawLinks(); renderPoseP(); touch(); need(); return; }
  if (d.accdel != null && o?.kind === "doll") { pushUndo(); o.spec.acc.splice(+d.accdel, 1); st.accSel = null; refill(o); renderPerson(); touch(); return; }
  switch (d.c) {
    case "close": close(); return;
    case "fxopen": fixOpen(d.fx); return;
    case "fxrun": fixRun(); return;
    case "fxstop": fixStop(); return;
    case "npall": nprAll(); return;
    case "pj": projAct(d.pj, d.pk); return;
    case "texobj": openTexture(o); return;
    case "rg": rigAct(d.rg); return;
    case "undo": undo(); return;
    case "redo": redo(); return;
    case "hsave": histSave(false, t); return;
    case "hist": histList(); return;
    case "save": case "opsave": busy(T("保存しています…")); await run(() => saveImage(t)); busy(""); return;
    case "opdl": await run(async () => { if (!st.objs.length) throw new Error(T("まだ何も置いていません")); dlBlob(await toBlob(renderOut()), `${outName()}.png`); }); return;
    case "opjson": await run(async () => { const j = poseJson(); if (!j.people.length) throw new Error(T("人物がいません")); dlBlob(new Blob([JSON.stringify(j)], { type: "application/json" }), `${outName()}.json`); }); return;
    case "download": await run(async () => dlBlob(await toBlob(renderOut()), `${outName()}.png`)); return;
    case "copyimg": await run(async () => {
      if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") throw new Error(T("このブラウザでは画像をクリップボードにコピーできません(https か localhost で開いてください)"));
      await navigator.clipboard.write([new ClipboardItem({ "image/png": toBlob(renderOut()) })]);
      notify("クリップボードにコピーしました", "info", t);
    }); return;
    case "use": busy(T("保存しています…")); await run(async () => { const j = await saveImage(t); await ctx.useAsImage1(j.value); notify("入力画像1にしました", "info"); busy(""); close(true); }); busy(""); return;
    case "tlon": setTlOn(!st.tl.on); return;
    case "game": busy(T("ゲームを起動しています…")); await run(async () => {
      if (!st.objs.some((o) => o.kind === "doll" && !o.hidden)) throw new Error(T("先に人物を置いてください"));
      const r = await api.fetchApi("/cca_game/launch", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scene: serial(), lang: lang() || "", app: true }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error || !j.url) throw new Error(j.error || `HTTP ${r.status}`);
      if (j.opened) notify(T("ゲームを別のウィンドウで開きました"), "info");
      else if (!window.open(j.url, "cca_game", "popup,width=1280,height=800")) notify(T("別のウィンドウを開けませんでした(ポップアップがブロックされています)。ブラウザーの設定で、このページのポップアップを許可してください。"), "error");
    }); busy(""); return;
    case "motload": { const inp = document.createElement("input"); inp.type = "file"; inp.accept = ".json"; inp.onchange = () => loadMotionFile(inp.files?.[0]); inp.click(); return; }

    case "apkget": await run(() => apkFetch(["addpack"])); return;
    case "apkscene": await run(() => apkFetch(["ccaother", "ccachar", "addpack"])); return;
    case "apkstop": api.fetchApi("/cca_generator/addpack/cancel", { method: "POST" }).catch(() => {}); return;
    case "threfresh": await run(modelRefresh); return;
    case "dwref": st.dw.info = null; renderPoseP(); dwStatus(); return;
    case "dwfetch": await run(dwFetch); return;
    case "dwcancel": await run(async () => { await api.fetchApi("/cca_generator/model3d/dwpose/cancel", { method: "POST" }); }); return;
    case "dwpick": { const inp = document.createElement("input"); inp.type = "file"; inp.accept = "image/*"; inp.onchange = () => dwRead(inp.files?.[0]); inp.click(); return; }
    case "dwapply": dwApply(); return;
    case "desel": selectObj(null); return;
    case "lgroup": if (!jointGroup(true)) groupSel(true); return;
    case "lungroup": if (!jointGroup(false)) groupSel(false); return;
    case "dup": case "ldup": dupSel(); return;
    case "hide": if (o) { pushUndo(); o.hidden = true; o.node.visible = false; attachGizmo(); renderSide(); touch(); need(); } return;
    case "del": case "ldel": delSel(); return;
    case "lup": case "ldown": if (o) { const i = st.objs.indexOf(o), j = i + (d.c === "lup" ? -1 : 1); if (j >= 0 && j < st.objs.length) { pushUndo(); [st.objs[i], st.objs[j]] = [st.objs[j], st.objs[i]]; renderLayers(); touch(); } } return;
    case "lclear": if (st.objs.length && await confirm("シーンの物をすべて消します。よろしいですか?")) { pushUndo(); for (const x of [...st.objs]) removeObj(x); selectObj(null); touch(); } return;
    case "fadd": await placeValue($('[data-c="flist"]').value, t); return;
    case "fref": refreshFiles(); return;
    case "unipick": { const inp = document.createElement("input"); inp.type = "file"; inp.multiple = true; inp.accept = ".unitypackage,.anim,.controller,.fbx,.png,.jpg,.jpeg,.tga"; inp.onchange = () => uniLoad(inp.files); inp.click(); return; }
    case "uniput": case "unisave": { const it = st.uni?.[+d.i]; if (it) uniUse(it, d.c === "unisave", t); return; }
    case "uniobj": { const it = st.uni?.[+d.i]; if (it) uniModel(it, t); return; }
    case "uniface": case "unimdl": { const it = st.uni?.[+d.i]; if (it) uniApply(it, d.c === "uniface", t); return; }
    case "fpick": { const inp = document.createElement("input"); inp.type = "file"; inp.multiple = true; inp.accept = ".glb,.gltf,.obj,.stl,.vrm,.fbx,.bin,.mtl,.png,.jpg,.jpeg,.webp,.tga"; inp.onchange = () => importFiles(inp.files); inp.click(); return; }
    case "fit": if (st.edit?.ns) fitPts(st.edit); else fitTo(o ? [o] : null); return;
    case "fitall": fitTo(null); return;
    case "camkey": camKey(false); return;
    case "camkeydel": camKey(true); return;
    case "camkeyclr": pushUndo(); st.tl.cam = []; camKeyNote(); renderTl(); touch(); return;
    case "ground": if (o) { pushUndo(); groundObj(o); touch(); } return;
    case "resetrot": if (o) { pushUndo(); o.node.quaternion.identity(); syncObjVals(); touch(); need(); } return;
    case "resetscale": if (o) { pushUndo(); o.node.scale.set(1, 1, 1); syncObjVals(); touch(); need(); } return;
    case "matreset": if (o) { pushUndo(); o.mats = {}; o.matp = o.matp?.npr ? { npr: o.matp.npr } : {}; applyMats(o); renderObj(); touch(); } return;
    case "attach": if (o) { const dl = byId(+$('[data-c="attdoll"]').value), jn = $('[data-c="attjoint"]').value; if (dl) { pushUndo(); attachTo(o, dl, jn); renderSide(); touch(); } } return;
    case "detach": if (o) { pushUndo(); detach(o); renderSide(); touch(); } return;
    case "tomesh": toMesh(); return;
    case "xvrm": exportVrmSel(); return;
    case "dhair": case "dphroot": case "dphflow": { const k = d.c === "dphroot" ? "phroot" : d.c === "dphflow" ? "phflow" : "hair"; hdClear(); skOff(); st.draw = st.draw === k ? null : k; st.phStrand = null; g.renderer.domElement.style.cursor = st.draw ? "crosshair" : ""; renderSide(); gdShow(); phFlowShow(); return; }
    case "texwin": openTexture(o, { cat: d.pcat }); return;
    case "hdok": hdFinish(); return;
    case "hdnext": hdNext(); return;
    case "skedit": skToggle(); return;
    case "skptdel": skDelPt(); return;
    case "skladd": skAddLine(); return;
    case "skldel": skDelLine(); return;
    case "hdundo": hdUndo(); return;
    case "hdcancel": hdClear(); return;
    case "sksel": if (o?.kind === "doll") { st.accSel = +d.i; attachGizmo(); renderSide(); } return;
    case "skdel": if (o?.kind === "doll" && o.spec.acc[+d.i]?.id === "strand") { pushUndo(); o.spec.acc.splice(+d.i, 1); st.accSel = null; refill(o); renderPerson(); renderSide(); touch(); } return;
    case "skgroup": { const a = o?.kind === "doll" ? skSel(o) : null; if (!a) return; pushUndo(); const same = (o.spec.acc || []).filter((x) => x !== a && x.id === "strand" && (x.pt || "") === (a.pt || "") && D.sheetOn(x) === D.sheetOn(a));
      for (const x of same) for (const k of ["c", "w", "wp", "wc", "tp", "th", "wd", ...HD_SHAPE.map(([k]) => k)]) { if (a[k] == null) delete x[k]; else x[k] = Array.isArray(a[k]) ? JSON.parse(JSON.stringify(a[k])) : a[k]; }
      refill(o); renderPerson(); touch(); notify(T("{0} 本の毛束を合わせました").replace("{0}", same.length), "info"); return; }
    case "skclear": if (o?.kind === "doll") { pushUndo(); o.spec.acc = (o.spec.acc || []).filter((a) => a.id !== "strand"); st.accSel = null; refill(o); renderPerson(); renderSide(); touch(); } return;
    case "bodyreset": if (o?.kind === "doll") { pushUndo(); const nd = D.dollDefaults(o.spec.sex); o.spec.body = nd.body; o.spec.heads = nd.heads; o.spec.height = nd.height; refill(o, true); renderPerson(); touch(); } return;
    case "innercreset": if (o?.kind === "doll" && o.spec.inner) { pushUndo(); delete o.spec.inner.tc; delete o.spec.inner.bc; refill(o); renderPerson(); touch(); } return;
    case "haircreset": if (o?.kind === "doll") { pushUndo(); delete o.spec.hairC; delete o.spec.hairC2; refill(o); renderPerson(); touch(); } return;
    case "bodypreset": if (o?.kind === "doll") {
      pushUndo();
      const v = t.dataset.v, keys = ["head", "legLen", "armLen", "torso", "neck", "bodyT", "legT", "armT", "waist", "baseBelly", "baseButt", "bust", "bumps"];
      o.spec.body = { ...(o.spec.body || {}) };
      for (const k of keys) delete o.spec.body[k];
      if (v === "doll") Object.assign(o.spec.body, BODY_PRESETS.doll);
      refill(o); renderPerson(); touch();
    } return;
    case "tailkind": if (o?.kind === "doll") { pushUndo(); const p = o.spec.tail || {}; o.spec.tail = { k: t.dataset.v || "", ...(p.c && p.k ? { c: p.c } : { c: st.i2d?.R?.earC || o.spec.hairC }), ...(p.ln ? { ln: p.ln } : {}), ...(p.th ? { th: p.th } : {}) }; if (!o.spec.tail.c) delete o.spec.tail.c; refill(o); renderPerson(); touch(); } return;
    case "tailreset": if (o?.kind === "doll" && o.spec.tail) { pushUndo(); const p = o.spec.tail; o.spec.tail = { k: p.k, ...(p.c ? { c: p.c } : {}) }; refill(o); renderPerson(); touch(); } return;
    case "keside": st.keS = t.dataset.v; renderPerson(); return;
    case "kereset": if (o?.kind === "doll") { pushUndo(); const e = o.spec.ke; if (e) { if (e.u) e[st.keS || "L"] = {}; else delete o.spec.ke; } refill(o); renderPerson(); touch(); } return;
    case "kemooff": if (o?.kind === "doll") { pushUndo(); setEars(o.spec, D.partsOf(o.node.userData.vm?.key || o.spec.model), "", null, false); refill(o); renderPerson(); touch(); } return;
    case "eyepick": if (o?.kind === "doll") { const w = t.dataset.v, inp = document.createElement("input"); inp.type = "file"; inp.accept = "image/*"; inp.onchange = () => eyeRead(o, w, inp.files?.[0]); inp.click(); } return;
    case "eyedraw": if (o?.kind === "doll") eyeDraw(o, t.dataset.v).catch((e) => notify(e.message, "error")); return;
    case "eyecreset": if (o?.kind === "doll") { pushUndo(); delete o.spec.eyeC; delete o.spec.eyeCL; delete o.spec.lashC; refill(o); renderPerson(); touch(); } return;
    case "bsopen": st.bsOpen = !st.bsOpen; renderPerson(); return;
    case "bsreset": if (o?.kind === "doll" && o.spec.face?.bs) { pushUndo(); delete o.spec.face.bs; refill(o); renderPerson(); touch(); } return;
    // 表情をリセット: 表情(表情・目・口・開き・舌・よだれ・表情の形)だけを元に戻す。顔の形の項目はそのまま
    case "facereset": if (o?.kind === "doll") { pushUndo(); const d0 = D.dollDefaults(o.spec.sex).face, F = { ...(o.spec.face || {}) }; for (const k of ["exp", "eyes", "mouth", "amt", "mAmt", "tongue", "drool", "bs"]) { if (k in d0) F[k] = d0[k]; else delete F[k]; } o.spec.face = F; refill(o); renderPerson(); touch(); } return;
    case "partsreset": if (o?.kind === "doll") { pushUndo(); o.spec.parts = {}; refill(o); renderPerson(); touch(); } return;
    case "i2dear": if (o?.kind === "doll") {
      const key = o.node.userData.vm?.key || o.spec.model, v = t.dataset.v || "", ps = D.partsOf(key);
      pushUndo();
      // しっぽは、耳に合わせたままなら一緒に替える(しっぽのタブで変えていたら、そのまま残す)
      const tl = o.spec.tail, follow = !tl || (tl.k === (EAR_TAIL[earsNow(o.spec, ps)] || "") && Object.keys(tl).every((k) => k === "k" || k === "c"));
      setEars(o.spec, ps, v, st.i2d?.R?.earC || o.spec.hairC || ps.find((p) => p.cat === "hair")?.avg, follow);
      refill(o); renderPerson(); touch();
    } return;
    case "aero": if (selObj()?.kind !== "doll" && !st.aeOn) { notify(T("先に人物を選んでください"), "info"); return; } st.aeOn = !st.aeOn; if (!st.aeOn) aeStop(); renderAero(); return;
    case "aeplay": if (AE) aeStop(); else aeStart(); renderAero(); return;
    case "aemp4": await run(() => aeMp4(t)); return;
    case "toyfx": if (selObj()?.kind !== "doll") { notify(T("選択してください"), "info"); return; } st.toyFx = !st.toyFx; renderToyFx(); return;
    case "apkcca": await run(async () => { const i = await apkGet(); const need = ["ccaother", "ccachar"].filter((p) => !i.packs?.[p]?.installed); if (!need.length) { notify(T("この追加データは入っています"), "info"); return; } await apkFetch(need); }); return;
    case "apkfree": await run(() => apkFetch1("addpack")); return;
    case "open3d": await run(async () => { const r = await api.fetchApi("/cca_generator/model3d/open_dir", { method: "POST" }); const j = await r.json().catch(() => ({})); if (!r.ok || j.ok === false) throw new Error(j.error || r.status); notify(T("エクスプローラーで開くよう指示しました: {0}\n画面に出ないときは、タスクバーのエクスプローラーを確認してください(ウィンドウがほかのウィンドウの後ろに隠れていることがあります)。", j.path || ""), "info"); }); return;
    case "accpick": {
      const o = selObj(); if (o?.kind !== "doll") return;
      const inp = document.createElement("input"); inp.type = "file"; inp.accept = ".glb,.gltf,.vrm";
      inp.onchange = async () => {
        const f = inp.files?.[0]; if (!f) return;
        busy(T("読み込み中です。動作が重くなります"));
        try {
          const fd = new FormData(); fd.append("file", f, f.name);
          const r = await api.fetchApi("/cca_generator/model3d/upload", { method: "POST", body: fd }), j = await r.json().catch(() => ({}));
          if (!r.ok || !j.ok) throw new Error(j.error || `${r.status}`);
          pushUndo(); (o.spec.acc ||= []).push({ id: "asset:@up:" + j.value, j: "head" }); st.accSel = o.spec.acc.length - 1;
          refill(o); renderPerson(); touch(); refreshFiles();
        } catch (e) { notify(`${T("読み込めませんでした")}: ${e.message}`, "error"); } finally { busy(""); }
      };
      inp.click(); return;
    }
    case "clothpick": {
      const o = selObj(); if (o?.kind !== "doll") return;
      const inp = document.createElement("input"); inp.type = "file"; inp.accept = ".vrm,.glb,.gltf";
      inp.onchange = async () => {
        const f = inp.files?.[0]; if (!f) return;
        busy(T("読み込み中です。動作が重くなります"));
        try {
          const fd = new FormData(); fd.append("file", f, f.name);
          const r = await api.fetchApi("/cca_generator/model3d/upload", { method: "POST", body: fd }), j = await r.json().catch(() => ({}));
          if (!r.ok || !j.ok) throw new Error(j.error || `${r.status}`);
          if (/\.vrm$/i.test(f.name)) { await loadModelB(j.value); pushUndo(); o.spec.cloth = j.value; delete o.spec.clothG; }
          else { await D.loadGlbCloth(THREE, j.value); pushUndo(); o.spec.clothG = j.value; delete o.spec.cloth; const dk = D.dollBodyFor(o.spec.model); if (dk && !D.modelReady(dk)) await loadModelB(dk); }
          refill(o); renderPerson(); touch(); refreshFiles();
        } catch (e) { notify(`${T("読み込めませんでした")}: ${e.message}`, "error"); } finally { busy(""); }
      };
      inp.click(); return;
    }
    case "dressadd": if (o?.kind === "doll") await wearDress(o); return;
    case "clothx": { const o = selObj(); if (o?.kind !== "doll") return; pushUndo(); delete o.spec.cloth; delete o.spec.clothG; delete o.spec.bhide; delete o.spec.ghide; refill(o); renderPerson(); touch(); return; }
    case "objpick": { const inp = document.createElement("input"); inp.type = "file"; inp.multiple = true; inp.accept = ".glb,.gltf,.obj,.stl,.vrm,.fbx,.bin,.mtl,.png,.jpg,.jpeg,.webp,.tga"; inp.onchange = () => importFiles(inp.files, true); inp.click(); return; }
    case "vrmpick": { const inp = document.createElement("input"); inp.type = "file"; inp.multiple = true; inp.accept = ".glb,.gltf,.obj,.stl,.vrm,.fbx,.bin,.mtl,.png,.jpg,.jpeg,.webp,.tga"; inp.onchange = () => importFiles(inp.files); inp.click(); return; }
    case "lkadd": case "lksnap": {
      const A = byId(st.lk.a), B = byId(st.lk.b);
      if (!A || !B || A === B) { notify("ちがう 2 つの物を選んでください", "info", t); return; }
      pushUndo();
      st.links = st.links.filter((L) => !(L.a.id === A.id && L.b.id === B.id && L.a.pt === st.lk.ap && L.b.pt === st.lk.bp));
      const L = addLink(A, st.lk.ap, B, st.lk.bp, "a");
      if (d.c === "lksnap") L.off = [0, 0, 0];
      g.linkDirty = true; need(); renderPoseP(); touch(); return;
    }
    case "lkclear": pushUndo(); st.links = []; drawLinks(); renderPoseP(); touch(); need(); return;
    case "grabL": case "grabR": if (o?.kind === "doll") grabNearest(o, d.c.slice(-1), t); else notify("先に人物を選んでください", "info", t); return;
    case "grabOff": if (o?.kind === "doll") { pushUndo(); for (const k of st.objs.filter((x) => x.parent?.id === o.id && /^hand[LR]$/.test(x.parent.joint))) { detach(k); D.setRaw(o.node, D.handRaw(k.parent?.joint?.slice(-1) || "R", "relax")); } for (const L of ["L", "R"]) D.setRaw(o.node, D.handRaw(L, "relax")); autoKey(o); renderSide(); touch(); need(); } return;
    case "physrun": physToggle(!st.physOn); return;
    case "physbake": busy(T("重力・くっつきの動きを計算しています…")); await new Promise((r) => setTimeout(r, 30)); try { bakePhys(t); } finally { busy(""); } return;
    case "physreset": { st.physOn = false; for (const S of (g.phys || new Map()).values()) physReset(S); g.phys = new Map(); renderObj(); need(); return; }
    case "fxclear": if (o?.kind === "doll") { pushUndo(); delete o.spec.fx; refill(o); renderPerson(); touch(); } return;
    case "accpos0": if (o?.kind === "doll" && o.spec.acc[st.accSel]) { pushUndo(); const it = o.spec.acc[st.accSel]; delete it.o; delete it.r; it.s = 1; refill(o); renderPerson(); touch(); } return;
    case "accadd": if (o?.kind === "doll") {
      const A = ui.querySelector('[data-x="accA"]')?.value, J = ui.querySelector('[data-x="accJ"]')?.value || "head";
      if (!A) return;
      st.accA = A; st.accJ = J; pushUndo(); o.spec.acc.push({ id: A, j: J }); st.accSel = o.spec.acc.length - 1; refill(o); renderPerson(); touch();
    } return;
    case "accclear": if (o?.kind === "doll") { pushUndo(); o.spec.acc = []; st.accSel = null; refill(o); renderPerson(); touch(); } return;
    case "psave": if (o?.kind === "doll") {
      const n = await prompt("ポーズの名前", "");
      if (!n || !String(n).trim()) return;
      const list = customPoses(); list.push({ id: `c${Date.now()}`, name: String(n).trim().slice(0, 40), raw: D.getRaw(o.node) }); lsSet("poses", list); renderPoseP();
    } return;
    case "pdel": {
      const list = customPoses(), n = await prompt(T("消すポーズの名前を入力してください({0})", list.map((p) => p.name).join("、")), "");
      if (!n) return;
      const left = list.filter((p) => p.name !== String(n).trim());
      if (left.length === list.length) { notify("見つかりません", "info", t); return; }
      lsSet("poses", left); renderPoseP(); return;
    }
    case "pswap": swapPair(); return;
    case "pgroup": case "pungroup": partGroup(d.c === "pgroup"); return;
    case "pjreset": { const n = o && st.joint?.startsWith("p:") ? partNode(o, st.joint.slice(2)) : null; if (n?.userData.rest) { pushUndo(); setT(n, n.userData.rest); syncJoint(); autoKey(o); touch(); need(); } return; }
    case "pjall": if (o && partsList(o).length) { pushUndo(); for (const [, n] of partsList(o)) if (n.userData.rest) setT(n, n.userData.rest); syncJoint(); autoKey(o); touch(); need(); } return;
    case "jreset": if (o?.kind === "doll" && st.joint) { pushUndo(); if (st.joint.startsWith("s:")) D.secSet(o.node, st.joint.slice(2), null); else o.node.userData.dj[st.joint].rotation.set(0, 0, 0); syncJoint(); autoKey(o); touch(); need(); if (st.otab === "sec") renderOpsP(); } return;
    case "secreset": if (o?.kind === "doll") { pushUndo(); D.secClear(o.node); autoKey(o); touch(); renderPoseP(); need(); } return;
    case "secchreset": if (o?.kind === "doll" && st.secChain != null) { pushUndo(); D.secClear(o.node, [st.secChain]); autoKey(o); touch(); renderPoseP(); need(); } return;
    case "secmirror": if (o?.kind === "doll" && st.secChain != null) {
      pushUndo();
      const to = D.secMirrorChain(o.node, st.secChain);
      if (to == null) notify("反対側の束が見つかりませんでした", "info", t);
      autoKey(o); touch(); renderPoseP(); need();
    } return;
    case "preset": if (o?.kind === "doll") { applyPose1("stand"); } return;
    case "pmirror": if (o?.kind === "doll") mirrorPose(o); return;
    case "pcopy": if (o?.kind === "doll") { pushUndo(); const raw = D.getRaw(o.node), m = D.mirrorRaw(raw), out = {}; for (const [n, v] of Object.entries(m)) if (/R$/.test(n)) out[n] = v; D.setRaw(o.node, out); D.groundDoll(o.node, THREE); autoKey(o); touch(); need(); } return;
    case "pground": if (o?.kind === "doll") { pushUndo(); D.groundDoll(o.node, THREE); autoKey(o); touch(); need(); } return;
    case "edit": if (st.edit) endEdit(); else { st.editFrom = "mesh"; startEditSoon(); } return;
    case "shapeedit": st.editFrom = "obj"; if (st.mode !== "pro") { st.mode = "pro"; lsSet("mode", st.mode); renderSide(); } startEditSoon(); return;
    case "eall": if (st.edit) { st.edit.sel.fill(1); paintSel(st.edit); attachGizmo(); renderMesh(); } return;
    case "enone": if (st.edit) applySel(st.edit, [], "set"); return;
    case "einv": if (st.edit) { const S = st.edit.sel; for (let q = 0; q < S.length; q++) S[q] = S[q] ? 0 : 1; paintSel(st.edit); attachGizmo(); renderMesh(); } return;
    case "elinked": if (st.edit?.ns) selectLinked(st.edit); return;
    case "egrow": if (st.edit?.ns) growSel(st.edit, true); return;
    case "eshrink": if (st.edit?.ns) growSel(st.edit, false); return;
    case "edel": if (st.edit?.ns) editOp(opDelete, T("消しました")); return;
    case "esmooth": editOp((E) => opSmooth(E), null, false); return;
    case "esub": editOp(opSubdivide, T("細かくしました")); return;
    case "enorm1": editOp((E) => opNormals(E, true), null, false); return;
    case "enorm0": editOp((E) => opNormals(E, false)); return;
    case "esymr": st.edit?.doll ? editOp((E) => dollSym(E, 1), T("左右対称にしました"), false) : editOp((E) => opSymmetrize(E, 1), T("左右対称にしました")); return;
    case "esyml": st.edit?.doll ? editOp((E) => dollSym(E, -1), T("左右対称にしました"), false) : editOp((E) => opSymmetrize(E, -1), T("左右対称にしました")); return;
    case "emerge": { const v = await prompt("まとめる距離(m)", "0.001"); if (v == null) return; editOp((E) => opMerge(E, +v || 0.001)); return; }
    case "pdraw": startPathDraw(); return;
    case "pkind": st.pathK = d.v; if (st.path) drawPath(st.path.pts); renderPathP(); return;
    case "pfinish": finishPath(); return;
    case "pcancel": stopPathDraw(); return;
    case "ppadd": if (o?.kind === "path" && st.ppt != null) { pushUndo(); const P = o.path.pts, i = st.ppt, a = P[i], b = P[i + 1] || P[i - 1]; o.path.hd?.splice(i + 1, 0, 0); P.splice(i + 1, 0, a.map((v, q) => r2(P[i + 1] ? (v + b[q]) / 2 : v + (v - b[q]) * 0.5, 4))); st.ppt = i + 1; buildPath(o); attachGizmo(); renderPathP(); touch(); } return;
    case "ppdel": if (o?.kind === "path" && st.ppt != null && o.path.pts.length > 2) { pushUndo(); o.path.pts.splice(st.ppt, 1); o.path.hd?.splice(st.ppt, 1); st.ppt = null; buildPath(o); attachGizmo(); renderPathP(); touch(); } return;
    case "pedit": if (o?.kind === "path" && o.path.type !== "lathe") editPath(o); return;
    case "tlplay": st.tl.play = !st.tl.play; st.tl.fpos = st.tl.f; syncTl(); return;
    case "tlfirst": seek(0); return;
    case "tlprev": jumpKey(-1); return;
    case "tlnext": jumpKey(1); return;
    case "tlkey": if (o) { pushUndo(); setKey(o); touch(); } else notify("先に物を選んでください", "info", t); return;
    case "moadd": addMotion(); return;
    case "tldel": if (selKeys().length) { delKeys(t); return; } if (o && st.tl.keys[o.id]) { pushUndo(); st.tl.keys[o.id] = st.tl.keys[o.id].filter((k) => k.f !== st.tl.f); touch(); renderTl(); } return;
    case "tlcopy": if (!o) { notify("先に物を選んでください", "info", t); return; } st.tl.clip = { rows: [{ id: o.id, kind: o.kind, keys: [{ f: 0, ...keyOf(o) }] }] }; notify(T("今のフレームの状態をコピーしました"), "info", t); return;
    case "tlkcopy": copyKeys(t); return;
    case "tlkpaste": pasteKeys(t); return;
    case "tlkflip": pasteKeys(t, true); return;
    case "tlkdup": dupKeys(t); return;
    case "tlkdel": delKeys(t); return;
    case "tlkscale": scaleKeys(t); return;
    case "tlkrev": revKeys(t); return;
    case "tlview": st.tl.v0 = 0; st.tl.v1 = null; drawTl(); return;
    case "tlcopyr": {
      if (!o) { notify("先に物を選んでください", "info", t); return; }
      const a = Math.max(0, Math.round(Math.min(+st.tl.r0 || 0, +st.tl.r1 || 0))), b = Math.round(Math.max(+st.tl.r0 || 0, +st.tl.r1 || 0));
      const ks = (st.tl.keys[o.id] || []).filter((k) => k.f >= a && k.f <= b).map((k) => ({ ...JSON.parse(JSON.stringify(k)), f: k.f - a }));
      if (!ks.length) { notify(T("この範囲にキーがありません"), "info", t); return; }
      st.tl.clip = { rows: [{ id: o.id, kind: o.kind, keys: ks }] }; st.tl.ks = new Set(ks.map((k) => kid(o.id, k.f + a))); drawTl(); notify(T("{0} 個のキーをコピーしました", ks.length), "info", t); return;
    }
    case "tlpaste": pasteKeys(t); return;
    case "tlsave": busy(T("動画を作っています…")); await run(() => exportVideo(t, false)); busy(""); return;
    case "tldl": busy(T("動画を作っています…")); await run(() => exportVideo(t, true)); busy(""); return;
    case "m3save": busy(T("保存しています…")); await run(() => save3d(t, false)); busy(""); return;
    case "m3dl": await run(() => save3d(t, true)); return;
  }
}
function groundObj(o) {
  if (o.kind === "doll") { D.groundDoll(o.node, THREE); o.node.position.y = o.parent ? o.node.position.y : 0; }
  else { const b = boxNode(o.node); if (!b.isEmpty()) { const wp = o.node.getWorldPosition(new THREE.Vector3()); wp.y -= b.min.y; o.node.parent.worldToLocal(wp); o.node.position.copy(wp); } }
  syncObjVals(); fitShadow(); need();
}
function cloneObj(o) {
  const c = { kind: o.kind, name: `${o.name} ${T("のコピー")}`, mats: { ...o.mats }, matp: { ...(o.matp || {}) }, libId: o.libId, src: o.src, edited: o.edited, anim: o.anim ? { ...o.anim } : null };
  if (o.kind === "doll") { c.spec = JSON.parse(JSON.stringify(o.spec)); c.node = D.buildDoll(THREE, c.spec); D.setRaw(c.node, D.getRaw(o.node), { reset: true }); }
  else if (o.kind === "path") { c.path = JSON.parse(JSON.stringify(o.path)); c.node = new THREE.Group(); }
  else {
    c.node = cloneDeep(o.node); realGeo(o.node, c.node);
    c.node.traverse((n) => { if (n.isMesh) { n.geometry = n.geometry.clone(); n.material = Array.isArray(n.material) ? n.material.map(matCopy) : matCopy(n.material); } });
    if (o.spec?.paint) c.spec = JSON.parse(JSON.stringify({ paint: o.spec.paint, paintImg: o.spec.paintImg, paintSel: o.spec.paintSel }));
    const drop = [];
    c.node.traverse((n) => { if (n !== c.node && n.userData.oid != null) drop.push(n); });
    for (const n of drop) n.parent?.remove(n);
  }
  c.node.position.copy(o.node.getWorldPosition(new THREE.Vector3())); c.node.quaternion.copy(o.node.getWorldQuaternion(new THREE.Quaternion())); c.node.scale.copy(o.node.getWorldScale(new THREE.Vector3()));
  c.node.position.x += 0.4;
  return c;
}
function dupSel() {
  const o = selObj();
  if (!o) return;
  pushUndo();
  // 選んだ物をすべて複製する(グループは、複製どうしで新しいグループにする)
  const gmap = new Map(), made = [];
  for (const x of selAll()) {
    const c = cloneObj(x);
    if (x.group) { if (!gmap.has(x.group)) gmap.set(x.group, "g" + Date.now().toString(36) + gmap.size); c.group = gmap.get(x.group); }
    addObj(c, { place: false, select: false });
    if (c.kind === "path") buildPath(c);
    applyMats(c);
    made.push(c);
  }
  st.msel = new Set(made.slice(1).map((x) => x.id)); selectObj(made[0].id, null, true);
}
// グループにする(Ctrl+G)・グループを解く(Ctrl+Alt+G)
// 点のグループ: 選んだ点(関節・部品・物の好きな所)と、Shift で足した点を、くっつける
function jointGroup(on) {
  const o = selObj();
  if (!o || !st.joint || st.joint.startsWith("s:") || !st.jsel?.length) return false;
  const P0 = st.joint.startsWith("p:") ? st.joint : o.kind === "doll" ? "j:" + st.joint : "center";
  pushUndo();
  if (on) for (const x of st.jsel) { const ob = byId(x.id); if (ob) addLink(ob, x.pt, o, P0, "a", x.lo || null, null); }
  else {
    const hit = (E) => (E.id === o.id && E.pt === P0) || st.jsel.some((x) => x.id === E.id && x.pt === E.pt);
    st.links = st.links.filter((L) => !(hit(L.a) && hit(L.b)));
  }
  const n = st.jsel.length + 1;
  st.jsel = [];
  drawLinks(); updateOverlays(); touch(); renderSide(); need();
  notify(T(on ? "{0} か所をくっつけました(ポーズ →「くっつける」で外せます)" : "選んだ所のくっつきを外しました", n), "info");
  return true;
}
// 部品のグループ(物の中の部品ごと)。o.pg = [[部品の番号の道すじ, …], …]
function partGroup(on) {
  const o = selObj();
  if (!o || !st.joint?.startsWith("p:")) return false;
  const ids = [st.joint, ...(st.pjs || [])].map((x) => x.slice(2));
  pushUndo();
  o.pg = (o.pg || []).map((g0) => g0.filter((x) => !ids.includes(x))).filter((g0) => g0.length > 1);
  if (on && ids.length > 1) o.pg.push(ids);
  if (!o.pg.length) delete o.pg;
  touch(); renderSide();
  notify(T(on ? "部品 {0} 個をグループにしました" : "部品のグループを解きました", ids.length), "info");
  return true;
}
function groupSel(on) {
  const xs = selAll();
  if (on && xs.length < 2) { notify(T("Shift を押しながらクリックして、2 つ以上の物を選んでください"), "info"); return; }
  if (!xs.length) return;
  pushUndo();
  const gid = "g" + Date.now().toString(36);
  for (const x of xs) { if (on) x.group = gid; else delete x.group; }
  renderLayers(); touch();
  notify(T(on ? "{0} 個をグループにしました(クリックでまとめて選べます。Alt+クリックで 1 つだけ)" : "グループを解きました", xs.length), "info");
}
function delSel() {
  const o = selObj();
  if (!o) return;
  if (st.edit) { if (st.edit.ns) editOp(opDelete, T("消しました")); return; }
  if (o.kind === "doll" && st.accSel != null && o.spec.acc[st.accSel]) {
    pushUndo(); const it = o.spec.acc.splice(st.accSel, 1)[0]; st.accSel = null; refill(o); renderPerson(); touch();
    notify(T("小物「{0}」を外しました", T(D.accDef(it.id)?.[2] || "")), "info");
    return;
  }
  pushUndo(); for (const x of selAll()) removeObj(x); selectObj(null); touch();
}
// シーンを置いたあとの仕上げ: 物は自作の形と素材の形で大きさ・基準の位置が違うので、置いたあとの実際の形で合わせる
const GROUND_IDS = new Set(["floor", "tatami", "ground_grass", "ground_soil", "ground_sand", "ground_road", "gravel", "sea"]);
const SUPPORT_IDS = new Set(["table_round", "desk", "side_table", "school_desk", "altar", "shelf", "dresser", "chabudai", "bed", "canopy_bed"]);
// 壁に付ける物の、真ん中の高さ(m)。0 は高さを変えない
const WALL_ITEMS = { window: 1.55, blackboard: 1.6, clock: 1.95, mirror: 0, kakejiku: 1.35, cross: 3, stained: 2.3, curtain: 0 };
const boxNow = (o) => { o.node.updateMatrixWorld(true); return new THREE.Box3().setFromObject(o.node); };
function topAt(objs, x, z, r = 0, from = 60) {
  const rc = new THREE.Raycaster(), dn = new THREE.Vector3(0, -1, 0), hs = [], nodes = objs.map((o) => o.node);
  for (const dx of r ? [-r, 0, r] : [0]) for (const dz of r ? [-r, 0, r] : [0]) {
    rc.set(new THREE.Vector3(x + dx, from, z + dz), dn);
    const h = rc.intersectObjects(nodes, true)[0];
    if (h) hs.push(h.point.y);
  }
  return hs.length ? hs.sort((a, b) => a - b)[hs.length >> 1] : null;
}
// シーンで決めた色を、素材の形の部品の名前に当てはめる(数字は、その部品の濃さ)
const MAT_ALIAS = { 壁: { plaster: 1 }, 床: { wood: 1, wood_mid: 0.94, wood_dark: 0.8 }, 布: { rug_red: 1, curtain: 1, book_blue: 0.85 }, 布2: { rug_cream: 1 } };
function sceneMats(o, mats) {
  const have = new Set([...partsOf(o)].map(([k]) => k)), out = {};
  for (const [k, c] of Object.entries(mats)) {
    if (have.has(k)) { out[k] = c; continue; }
    for (const [n, d] of Object.entries(MAT_ALIAS[k] || {})) if (have.has(n)) out[n] = "#" + new THREE.Color(c).multiplyScalar(d).getHexString();
  }
  return out;
}
function settleScene(put) {
  const libs = put.filter((e) => e.o.kind === "lib").map((e) => e.o), doll = put.find((e) => e.o.kind === "doll")?.o.node.position || new THREE.Vector3();
  // 地面・床: 人物のいる所の表面を、高さ 0 にそろえる
  const grounds = [];
  for (const { o, y } of put) {
    if (o.kind !== "lib" || !GROUND_IDS.has(o.libId)) continue;
    const b = boxNow(o), at = b.min.x < doll.x && b.max.x > doll.x && b.min.z < doll.z && b.max.z > doll.z ? doll : b.getCenter(new THREE.Vector3());
    const h = topAt([o], at.x, at.z, Math.min(1.5, (b.max.x - b.min.x) / 4));
    if (h !== null) o.node.position.y += 0.004 - h + (+y || 0);
    o.node.updateMatrixWorld(true);
    if (o.libId !== "sea") grounds.push(o);
  }
  // 物と人物: 地面の表面に立たせる。"on" は、机や台の上に置く
  if (grounds.length) for (const { o, y } of put) {
    if (GROUND_IDS.has(o.libId) || o.libId === "wall" || o.libId in WALL_ITEMS || o.libId === "cloud" || y === "on") continue;
    const h = topAt(grounds, o.node.position.x, o.node.position.z, o.kind === "doll" ? 0.1 : 0.3);
    if (h !== null) o.node.position.y += h;
  }
  for (const { o, y } of put) {
    if (o.libId === "cloud") o.node.position.y += 8 - boxNow(o).min.y;
    if (y !== "on") continue;
    const sp = libs.filter((x) => SUPPORT_IDS.has(x.libId)); for (const x of sp) x.node.updateMatrixWorld(true);
    o.node.position.y = topAt(sp, o.node.position.x, o.node.position.z, 0, 1.6) ?? 0;
  }
  seatOnWalls(libs);
}
// 壁に付ける物を、決まった高さで壁の表面に付ける。カーテンは窓の手前に出す
function seatOnWalls(libs) {
  const same = (a, b) => Math.abs(a.node.rotation.y - b.node.rotation.y) < 0.01, walls = libs.filter((o) => o.libId === "wall");
  for (const o of libs.filter((x) => x.libId in WALL_ITEMS).sort((a, b) => (a.libId === "curtain") - (b.libId === "curtain"))) {
    const r = o.node.rotation.y, ax = Math.abs(Math.sin(r)) > 0.5 ? "x" : "z", sg = (ax === "x" ? Math.sin(r) : Math.cos(r)) > 0 ? 1 : -1, side = ax === "x" ? "z" : "x";
    // 黒板は、どちらの形でも幅をそろえる
    if (o.libId === "blackboard") { const b = boxNow(o); o.node.scale.multiplyScalar(3.1 / Math.max(0.1, b.max[side] - b.min[side])); }
    const me = boxNow(o), cy = WALL_ITEMS[o.libId];
    const back = (b) => (sg > 0 ? b.min[ax] : -b.max[ax]), front = (b) => (sg > 0 ? b.max[ax] : -b.min[ax]);
    let face = null;
    for (const w of walls) {
      const b = boxNow(w);
      if (same(w, o) && b.min[side] < me.max[side] && b.max[side] > me.min[side] && Math.abs(front(b) - sg * o.node.position[ax]) < 0.5) face = Math.max(face ?? -Infinity, front(b));
    }
    if (face === null) continue;
    if (cy) o.node.position.y += cy - (me.min.y + me.max.y) / 2;
    if (o.libId === "curtain") for (const w of libs) if (w.libId === "window" && same(w, o)) { const b = boxNow(w); if (b.min[side] < me.max[side] && b.max[side] > me.min[side]) face = Math.max(face, front(b)); }
    o.node.position[ax] += sg * (face + 0.002 - back(me));
  }
}
// 床や地面の表面を高さ 0 に合わせると、底は 0 より下になる。マス目と影を受ける面は、その下に置く(床の上に透けて出ないように)
function placeBase() {
  let y = 0;
  for (const o of st.objs) {
    if (o.kind !== "lib" || o.hidden || !GROUND_IDS.has(o.libId)) continue;
    const b = boxNow(o); if (b.max.y > -0.5 && b.min.y < 0) y = Math.min(y, b.min.y - 0.004);
  }
  if (g.grid) g.grid.position.y = y;
  g.ground.position.y = y;
}
async function loadScene(id) {
  const sc = SCENES.find((x) => x[0] === id) || ASSET_SCENES.find((x) => x[0] === id);
  if (!sc) return;
  await ensureDef();
  if (st.objs.some((x) => !st.keepPpl || x.kind !== "doll") && !await confirm(st.keepPpl ? "人物以外を、ひな形で置き換えます。よろしいですか?" : "今のシーンを、ひな形で置き換えます。よろしいですか?")) return;
  const isAsset = sc[3].some((it) => Array.isArray(it) && String(it[0]).startsWith("asset:"));
  // 素材は先にまとめて読み込む(読み込み中も操作できるように、置くのは読み終わってから)
  if (isAsset) {
    busy(T("読み込み中です。動作が重くなります"));
    try { await Promise.all([...new Set(sc[3].filter((it) => Array.isArray(it) && String(it[0]).startsWith("asset:")).map((it) => it[0]))].map((v) => loadFileObj(v).catch((e) => console.warn("[CCA 3D]", v, e)))); }
    finally { busy(""); }
  }
  pushUndo();
  // 「人物は入れ替えない」: 人物と、人物に持たせた物は残す
  const keep = st.keepPpl ? new Set(st.objs.filter((x) => x.kind === "doll").map((x) => x.id)) : new Set();
  for (const x of [...st.objs]) if (!keep.has(x.id) && !keep.has(x.parent?.id) && st.objs.includes(x)) removeObj(x);
  const put = [];
  for (const it of sc[3]) {
    let o;
    if (!Array.isArray(it) && keep.size) continue;
    if (Array.isArray(it)) {
      const [lid, x, z, ry = 0, s = 1, , y = 0, tilt = 0] = it;
      if (String(lid).startsWith("asset:")) { try { o = await newFile(lid); } catch { continue; } }
      else if (LIB_MAP.has(lid)) { await ensureLibGlb(lid); o = newLib(lid); }
      else continue;
      o.node.position.set(x, +y || 0, z); o.node.rotation.y = ry * D2R; if (Array.isArray(s)) o.node.scale.fromArray(s); else o.node.scale.setScalar(s); if (tilt) o.node.rotation.x = tilt * D2R;
    }
    else { o = newDoll(it.doll, false); o.node.position.set(it.x, 0, it.z); o.node.rotation.y = (it.ry || 0) * D2R; if (it.pose && D.POSE_MAP.get(it.pose)) D.applyPose(o.node, D.POSE_MAP.get(it.pose).p, THREE); }
    addObj(o, { select: false, place: false }); put.push({ o, y: Array.isArray(it) ? GROUND_IDS.has(it[0]) || it[6] === "on" ? it[6] : 0 : 0 });
    if (Array.isArray(it) && it[5]) { o.mats = sceneMats(o, it[5]); applyMats(o); }
  }
  settleScene(put);
  selectObj(null);
  const cm = sc[4]?.cam;
  if (cm) { g.cam.position.set(cm[0], cm[1], cm[2]); g.oc.target.set(cm[3], cm[4], cm[5]); g.cam.lookAt(g.oc.target); g.oc.update(); syncCam(); need(); }
  else if (st.objs.some((o) => o.libId === "wall")) { setCam(18, 14, 5); fitTo(st.objs.filter((o) => o.libId !== "wall" && !GROUND_IDS.has(o.libId))); }
  else fitTo(null);
  touch();
}

// ---------------------------------------------------------------- キー操作
function onKey(e) { if (st.like) return; if (meshShown() && meshKey(e)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
  if (!ui?.classList.contains("open") || document.querySelector(".cca-askclose")) return;
  // 上に画像編集を開いているときは、キーを画像編集に渡す
  { const ed = document.getElementById("cca-imged"); if (ed?.classList.contains("open") && ui.compareDocumentPosition(ed) & Node.DOCUMENT_POSITION_FOLLOWING) return; }
  if (texOpen()) { if (texKey(e)) { e.stopPropagation(); return; } }
  if (historyKey(e)) return;
  const t = e.target, inField = t && ui.contains(t) && isField(t);
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  e.stopPropagation();
  if (mod && k === "s") { e.preventDefault(); histSave(false, $('[data-c="hsave"]')); return; }
  if (mod && (k === "z" || k === "y") && !(inField && isTextField(t))) { e.preventDefault(); (k === "y" || e.shiftKey) ? redo() : undo(); return; }
  // つまみ・チェック・色の欄では、Del・BackSpace は使わないので、選んだ物を消すほうに使う
  if (inField && !(/^(Delete|Backspace)$/.test(e.key) && t.tagName === "INPUT" && /^(range|checkbox|radio|color)$/.test(t.type))) return;
  if (st.draw === "hair" && st.hd) {
    if (e.key === "Enter") { e.preventDefault(); if (e.shiftKey && st.dkind === "sheet") hdNext(); else hdFinish(); return; }
    if (e.key === "Backspace") { e.preventDefault(); hdUndo(); return; }
    if (e.key === "Escape") { e.preventDefault(); hdClear(); return; }
  }
  if (e.key === "Escape") {
    e.preventDefault();
    if (st.path) stopPathDraw();
    else if (st.edit) endEdit();
    else if (st.joint) selectObj(st.sel);
    else if (st.sel != null) selectObj(null);
    else close();
    return;
  }
  if (e.key === "Enter" && st.path) { e.preventDefault(); finishPath(); return; }
  if (e.key === "Backspace" && st.path) { e.preventDefault(); st.path.pts.pop(); st.path.pick = -1; drawPath(st.path.pts); renderPathP(); return; }
  if (e.key === "Tab" && st.mode === "pro") { e.preventDefault(); st.edit ? endEdit() : startEditSoon(); return; }
  if (st.edit && mod && (k === "a" || k === "i")) { e.preventDefault(); $(`[data-c="${k === "a" ? "eall" : "einv"}"]`)?.click(); return; }
  if (st.edit && !mod && (e.key === "[" || e.key === "]")) { e.preventDefault(); st.ed.bsize = clamp(Math.round(st.ed.bsize * (e.key === "]" ? 1.15 : 0.87)), 4, 400); for (const el of $$('[data-k="ed.bsize"]')) el.value = st.ed.bsize; return; }
  if (st.edit && !mod && k === "l") { if (st.edit.ns) selectLinked(st.edit); return; }
  if (st.edit && !mod && k === "f") { fitPoints(st.edit); return; }
  // タイムライン: Ctrl+C / Ctrl+V(Shift で左右反転)・Ctrl+A ですべてのキー
  const tlk = st.tl.on && st.tl.focus && !st.edit;
  if (tlk && mod && k === "c") { e.preventDefault(); copyKeys(null); return; }
  if (tlk && mod && k === "v") { e.preventDefault(); pasteKeys(null, e.shiftKey); return; }
  if (tlk && mod && k === "a") { e.preventDefault(); st.tl.ks = new Set(tlRows().flatMap((o) => (st.tl.keys[o.id] || []).map((x) => kid(o.id, x.f)))); drawTl(); return; }
  if (mod && k === "d") { e.preventDefault(); dupSel(); return; }
  if (mod && k === "g") { e.preventDefault(); if (!jointGroup(!e.altKey) && !partGroup(!e.altKey)) groupSel(!e.altKey); return; }
  // A: すべて選ぶ・Alt+A: 選ぶのをやめる
  if (!mod && !st.edit && !(st.tl.on && st.tl.focus) && k === "a") { e.preventDefault(); if (e.altKey) selectObj(null); else { const vis = st.objs.filter((x) => !x.hidden); st.msel = new Set(vis.slice(1).map((x) => x.id)); selectObj(vis[0]?.id ?? null, null, true); } return; }
  if (mod) return;
  if (tlk && e.shiftKey && k === "d") { e.preventDefault(); dupKeys(null); return; }
  if (tlk && (e.key === "Delete" || e.key === "Backspace" || k === "x") && selKeys().length) { e.preventDefault(); delKeys(null); return; }
  if (st.tl.on && !st.edit && (e.key === "ArrowLeft" || e.key === "ArrowRight")) { e.preventDefault(); seek(st.tl.f + (e.key === "ArrowRight" ? 1 : -1) * (e.shiftKey ? 10 : 1)); return; }
  if (st.tl.on && !st.edit && (e.key === "ArrowUp" || e.key === "ArrowDown")) { e.preventDefault(); jumpKey(e.key === "ArrowUp" ? 1 : -1); return; }
  if (tlk && e.key === "Home") { e.preventDefault(); st.tl.v0 = 0; st.tl.v1 = null; drawTl(); return; }
  if (tlk && (e.key === "[" || e.key === "]")) { e.preventDefault(); st.tl.ks = new Set(tlRows().flatMap((o) => (st.tl.keys[o.id] || []).filter((x) => (e.key === "[" ? x.f <= st.tl.f : x.f >= st.tl.f)).map((x) => kid(o.id, x.f)))); drawTl(); return; }
  // G 動かす・R 回す・S 大きさ・X/Delete 消す・H 隠す・Alt+H すべて出す・Shift+D 複製・
  // テンキー 1 正面(Ctrl で後ろ)・3 右(Ctrl で左)・7 真上・. か F 選んだ物に合わせる・Home すべてに合わせる
  const code = e.code || "";
  if (k === "g") setTool("translate");
  else if (k === "r") setTool("rotate");
  else if (k === "s") setTool("scale");
  else if (e.shiftKey && k === "d") { e.preventDefault(); dupSel(); }
  else if (k === "f" || code === "NumpadDecimal") fitTo(selObj() ? [selObj()] : null);
  else if (e.key === "Home") { e.preventDefault(); fitTo(null); }
  else if (code === "Numpad1" || (e.ctrlKey && code === "Numpad1")) camPreset(e.ctrlKey ? "back" : "front");
  else if (code === "Numpad3") camPreset(e.ctrlKey ? "left" : "right");
  else if (code === "Numpad7") camPreset("top");
  else if (e.altKey && k === "h") { e.preventDefault(); const hid = st.objs.filter((o) => o.hidden); if (hid.length) { pushUndo(); for (const o of hid) { o.hidden = false; o.node.visible = true; } attachGizmo(); renderSide(); touch(); need(); } }
  else if (k === "h") { const o = selObj(); if (o) { pushUndo(); o.hidden = true; o.node.visible = false; attachGizmo(); renderSide(); touch(); need(); } }
  else if (k === "x" && !st.tl.focus) { e.preventDefault(); delSel(); }
  else if (k === "k" && st.tl.on) { const o = selObj(); if (o) { pushUndo(); setKey(o); touch(); } }
  else if (e.key === " " && st.tl.on) { e.preventDefault(); st.tl.play = !st.tl.play; st.tl.fpos = st.tl.f; syncTl(); }
  else if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); delSel(); }
  else return;
}

// ---------------------------------------------------------------- 一時保存(履歴)
function serial() {
  if (AE) return aeRest(serial);
  return {
    v: 1, mode: st.mode,
    objs: st.objs.map((o) => ({ id: o.id, kind: o.kind, name: o.name, hidden: o.hidden, locked: o.locked, group: o.group, parent: o.parent, t: tOf(o.node),
      spec: D.paintPack(o.spec), phys: o.phys, press: o.press, raw: o.kind === "doll" ? D.getRaw(o.node) : undefined, libId: o.libId, src: o.src, path: o.path, mats: o.mats, matp: o.matp, pp: ppOf(o) || undefined, pg: o.pg || undefined, anim: o.anim || undefined, baked: o.kind === "mesh" || !!o.edited })),
    cam: { p: g.cam.position.toArray(), t: g.oc.target.toArray(), fov: g.cam.fov }, light: st.light, out: st.out, tl: { len: st.tl.len, fps: st.tl.fps, ease: st.tl.ease, keys: st.tl.keys, cam: st.tl.cam || [] }, links: st.links,
  };
}
// 「モデルも保存する」: シーンが使う 3D ファイル・VRM(内蔵のモデル以外)を集める
const MODEL_REF = /\.(vrm|glb|gltf|fbx)(\s*\[(input|output|temp)\])?$/i;
function modelRefs(data) {
  const out = new Set();
  const walk = (v) => { if (typeof v === "string") { if (MODEL_REF.test(v) && !D.isBuiltinModel(v)) out.add(v); } else if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === "object") Object.values(v).forEach(walk); };
  for (const o of data.objs) { walk(o.src); walk(o.anim); walk(o.spec); }
  return [...out];
}
async function modelFiles(data) {
  const files = {}, map = {};
  for (const [i, v] of modelRefs(data).entries()) {
    const ext = (String(v).match(MODEL_REF)?.[1] || "glb").toLowerCase(), f = `m${i}.${ext}`;
    const r = await fetch(valueUrl(v).url); if (!r.ok) throw new Error(`${T("読み込めませんでした")}: ${valueUrl(v).name}`);
    files[f] = await r.blob(); map[v] = f;
  }
  return { files, map };
}
async function bakedGlb() {
  const list = st.objs.filter((o) => o.kind === "mesh" || o.edited);
  if (!list.length) return null;
  const grp = new THREE.Group();
  for (const o of list) {
    const c = o.node.clone(true); realGeo(o.node, c); baseMats(c);
    c.traverse((n) => { if (n.userData.helper) n.visible = false; });
    for (const k of st.objs.filter((x) => x.parent?.id === o.id)) c.traverse((n) => { if (n.userData.oid === k.id) n.visible = false; });
    c.position.set(0, 0, 0); c.quaternion.identity(); c.scale.set(1, 1, 1);
    c.name = `o${o.id}`;
    if (o.kind === "file" && o.src) { const plain = new THREE.MeshBasicMaterial(); c.traverse((n) => { if (n.isMesh) n.material = Array.isArray(n.material) ? n.material.map(() => plain) : plain; }); }
    grp.add(c);
  }
  const ab = await new g.L.GLTFExporter().parseAsync(grp, { binary: true, onlyVisible: true });
  return new Blob([ab], { type: "model/gltf-binary" });
}
async function histThumb() {
  try {
    const r = frameRect(), pr = g.renderer.getPixelRatio();
    const k = Math.min(1, 360 / Math.max(r.w, r.h)), w = Math.max(16, Math.round(r.w * k)), h = Math.max(16, Math.round(r.h * k));
    const src = withHelpersHidden(() => {
      g.renderer.render(g.scene, g.cam);
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      c.getContext("2d").drawImage(g.renderer.domElement, r.x * pr, r.y * pr, r.w * pr, r.h * pr, 0, 0, w, h);
      return c;
    });
    return await makeThumb(w, h, (gg, tw, th) => gg.drawImage(src, 0, 0, tw, th), true);
  } catch { return null; }
}
function histSave(auto = false, btn = null) {
  const run = async () => {
    if (!st.objs.length) { if (!auto) notify("まだ何も置いていません", "info", btn); return null; }
    const ver = st.ver;
    if (auto && ver === st.hist.ver) return null;
    if (btn) btn.disabled = true;
    try {
      const glb = await bakedGlb(), data = serial();
      // 自動保存には入れない(何度も重いファイルを送らないように)。📌 一時保存のときだけ
      const emb = st.hist.models && !auto ? await modelFiles(data) : { files: {}, map: {} };
      if (st.hist.models && !auto) data.models = emb.map;
      const item = await saveEntry("model3d", {
        data, auto, id: auto ? st.hist.sid : "", title: st.objs.map((o) => o.name).slice(0, 4).join("・"),
        info: { objs: st.objs.length, dolls: st.objs.filter((o) => o.kind === "doll").length },
        files: { ...(glb ? { "scene.glb": glb } : {}), ...emb.files }, thumb: await histThumb(),
      });
      if (auto) st.hist.sid = item.id;
      st.hist.ver = ver;
      if (!auto) ctx.notify(T("一時保存しました({0})。🕘 履歴から開き直せます", fmtTime(item.updated)), "info", btn);
      return item;
    } catch (e) {
      if (!auto) notify(`${T("一時保存できませんでした")}: ${e.message}`, "error", btn);
      else console.warn("[CCA Generator] 自動保存できませんでした:", e);
      return false;
    } finally { if (btn) { btn.disabled = false; refreshHd(); } }
  };
  const p = st.hist.q.then(run, run);
  st.hist.q = p.catch(() => null);
  return p;
}
function histTimer(on) {
  clearInterval(st.hist.timer);
  st.hist.timer = on ? setInterval(() => { if (ui?.classList.contains("open") && !st.like && !st.busy && !g.tc?.dragging) histSave(true); }, HIST_EVERY) : null;
}
async function histList() {
  if (st.busy) return;
  await openHistory({ kind: "model3d", notify: (m, k, el) => ctx.notify(m, k, el), current: () => st.hist.sid, onOpen: (entry) => histOpen(entry) });
  ui.focus({ preventScroll: true });
}
// 元のファイルを読み込み、形だけを一時保存のものに入れ替える(色や模様はそのまま)
async function fileWithShape(src, shaped) {
  if (!shaped) return null;
  const o = await newFile(src), a = [], b = [];
  o.node.traverse((n) => { if (n.isMesh) a.push(n); });
  shaped.traverse((n) => { if (n.isMesh) b.push(n); });
  if (!a.length || a.length !== b.length) return null;
  a.forEach((m, i) => { m.geometry = b[i].geometry; geoOwner.set(m.geometry, m); });
  o.edited = true;
  return o;
}
async function histOpen(entry) {
  const d = entry?.data || {};
  if (!Array.isArray(d.objs)) throw new Error(T("一時保存の中身を読めませんでした"));
  if (entry.id !== st.hist.sid && (await histSave(true)) === false && !await confirm("今の編集を自動保存できませんでした。それでも開きますか?")) return false;
  busy(T("読み込み中です。動作が重くなります"));
  try {
    let baked = null;
    // 一緒に保存したモデルは、そのときのファイルから読む
    st.embed = new Map(Object.entries(d.models || {}).filter(([, f]) => (entry.files || []).includes(f)).map(([v, f]) => [v, fileUrl("model3d", entry.id, f, entry.updated)]));
    for (const v of st.embed.keys()) { fileCache.delete(v); D.forgetModel?.(v); }
    if ((entry.files || []).includes("scene.glb")) baked = (await new g.L.GLTFLoader().loadAsync(fileUrl("model3d", entry.id, "scene.glb", entry.updated))).scene; mendBumps(baked);
    clearScene();
    const made = [];
    for (const s of d.objs) {
      let o = null;
      try {
        if (s.baked && baked && s.kind === "file" && s.src) o = await fileWithShape(s.src, baked.getObjectByName(`o${s.id}`));
        if (!o && s.baked && baked) { const n = baked.getObjectByName(`o${s.id}`); if (n) { n.parent.remove(n); n.traverse((q) => { if (q.isMesh) q.castShadow = q.receiveShadow = true; }); o = { kind: s.kind === "mesh" ? "mesh" : s.kind, node: n, edited: true, libId: s.libId, src: s.src }; } }
        if (!o && s.kind === "doll" && s.spec) {
          const spec = { ...D.dollDefaults(s.spec.sex), ...s.spec };
          try { await loadModelB(spec.model); } catch (e) { notify(`${T("読み込めませんでした")}: ${D.modelName(spec.model)} (${vrmErr(e)})`, "error"); }
          // 髪型・素体で使うほかのモデルも読み込んでおく
          for (const k2 of [spec.hair, spec.cloth, spec.eyes, spec.look === "doll" || spec.cloth || spec.fillBody === "on" || Object.values(spec.parts || {}).some((v) => v?.hide) ? D.dollBodyFor(spec.model) : null]) if (k2 && D.isBuiltinModel(k2) && !D.modelReady(k2)) { try { await loadModelB(k2); } catch (e) { console.warn("[CCA 3D]", e); } }
          // パーツから組み立てた部品のモデル(素材・入力フォルダの VRM も)
          for (const k2 of new Set([...(spec.wear || []).map((w) => w.m), ...Object.values(spec.parts || {}).map((x) => x?.tm)].filter(Boolean))) if (k2 && !D.modelReady(k2)) { try { await loadModelB(k2); } catch (e) { console.warn("[CCA 3D]", e); notify(`${T("読み込めませんでした")}: ${D.modelName(k2)} (${vrmErr(e, k2)})`, "error"); } }
          o = { kind: "doll", spec, node: D.buildDoll(THREE, spec) }; D.setRaw(o.node, s.raw || {}, { reset: true });
        }
        else if (!o && s.kind === "lib" && LIB_MAP.has(s.libId)) { await ensureLibGlb(s.libId); o = newLib(s.libId); }
        else if (!o && s.kind === "file" && s.src) o = await newFile(s.src);
        else if (!o && s.kind === "path" && s.path) o = { kind: "path", path: s.path, node: new THREE.Group() };
      } catch (e) { notify(`${T("読み込めませんでした")}: ${s.name} (${e.message})`, "error"); }
      if (!o) continue;
      Object.assign(o, { id: s.id, name: s.name, hidden: !!s.hidden, locked: !!s.locked, ...(s.group ? { group: s.group } : {}), mats: s.mats || {}, matp: s.matp || {} });
      if (o.kind === "lib") o.spec = s.spec || undefined; // 照明の設定がない古いファイルの器具は、光らせない
      if (o.kind === "file" && s.spec) { o.spec = s.spec; applyUA(o); }
      else if ((o.kind === "mesh" || o.kind === "lib") && s.spec?.paint) o.spec = { ...(o.spec || {}), ...s.spec };
      setT(o.node, s.t);
      o.node.visible = !o.hidden;
      addObj(o, { select: false, place: false });
      setT(o.node, s.t);
      if (o.kind === "path") { buildPath(o); applyMats(o); }
      if (s.pp && !s.baked) ppSet(o, s.pp);
      if (s.pg) o.pg = s.pg;
      if (s.anim?.clip) o.anim = { ...s.anim };
      if (s.phys) o.phys = s.phys;
      if (s.press) o.press = s.press;
      made.push([o, s.parent]);
    }
    for (const [o, par] of made) {
      const dl = par && byId(par.id), j = dl?.node.userData.dj?.[par.joint];
      if (j) { const t = tOf(o.node); j.add(o.node); setT(o.node, t); o.parent = { ...par }; }
    }
    if (d.cam) { g.cam.position.fromArray(d.cam.p); g.oc.target.fromArray(d.cam.t); g.cam.fov = d.cam.fov || 40; g.cam.updateProjectionMatrix(); g.oc.update(); }
    if (d.light) st.light = { ...st.light, sky: "", ground: "", fill: 0, sunC: "#ffffff", ambC: "#ffffff", ...d.light }; // 空や光の色がない古いファイルは、なしにする
    if (d.out) st.out = { ...st.out, ...d.out };
    if (d.tl) Object.assign(st.tl, { len: d.tl.len || 120, fps: d.tl.fps || 30, ease: d.tl.ease || "smooth", keys: d.tl.keys || {}, cam: d.tl.cam || [], f: 0 }); camKeyNote();
    st.links = Array.isArray(d.links) ? d.links : []; drawLinks();
    st.undo = []; st.redo = []; st.dirty = false;
    st.hist.sid = newSid(); st.hist.ver = st.ver;
    syncAll();
  } finally { busy(""); }
  notify(T("「{0}」を開きました", entry.name || entry.title || fmtTime(entry.updated)), "info");
  return true;
}
function clearScene() {
  endEdit(true); stopPathDraw(false);
  for (const o of [...st.objs]) { o.node.parent?.remove(o.node); }
  st.objs = []; st.sel = null; st.joint = null; st.pair = null; st.ppt = null;
  st.tl.keys = {}; st.tl.cam = []; st.tl.f = 0; st.tl.play = false; st.links = []; drawLinks();
  g.tc?.detach();
}
function syncAll() {
  for (const el of $$("[data-k]")) {
    const k = el.dataset.k, [a, b] = k.split(".");
    const v = a === "lt" ? st.light[b] : a === "out" ? st.out[b] : a === "tl" ? st.tl[b] : a === "ed" ? st.ed[b] : undefined;
    if (v === undefined) continue;
    if (el.type === "checkbox") el.checked = !!v; else el.value = v;
  }
  applyLight(); syncCam(); renderSide(); renderLib(); renderScenes(); syncTl(); placeFrame(); setOrbitButtons(); need();
}

// ---------------------------------------------------------------- 開く・閉じる
async function askDiscard() {
  if (!st.dirty) return true;
  const a = await askClose(T("保存していない変更があります。どうしますか?"), T);
  if (a === "back") return false;
  if (a === "keep") {
    const saved = await histSave(true);
    if (saved === false && !await confirm("一時保存できませんでした。それでも続けますか?")) return false;
    if (saved) notify("編集の内容を一時保存しました(🕘 履歴から開き直せます)", "info");
  }
  return true;
}
let closing = false;
async function close(force = false) {
  if (!ui?.classList.contains("open") || closing) return;
  closing = true; closeTex();
  try {
    if (force) await histSave(true);
    else if (!(await askDiscard())) return;
    histTimer(false);
    st.tl.play = false;
    ui.classList.remove("open"); window.dispatchEvent(new Event("cca3d-closed"));
  } finally { closing = false; }
}
// 開くと一覧の読み込み(サムネイル作り)が始まる欄: 編集画面を開いたときは閉じておく(「常に開く」にチェックした欄だけ開く)
const LOAD_SECS = ["pose"];
const alwaysOpen = (k) => lsGet("always." + k, false) === true;
function foldLoadSecs() {
  for (const k of LOAD_SECS) {
    const el = $(`.side > [data-sec="${k}"]`); if (!el) continue;
    el.classList.toggle("sec-folded", !alwaysOpen(k));
    const cb = el.querySelector(`[data-alw="${k}"]`); if (cb) cb.checked = alwaysOpen(k);
  }
  const a = $('.side > [data-sec="add"]');
  if (a) { a.classList.remove("sec-folded"); a.classList.toggle("nothumb", !showThumbs()); const cb = a.querySelector('[data-c="vthumb"]'); if (cb) cb.checked = showThumbs(); }
}
const showThumbs = () => lsGet("vthumb", false) === true;
export async function openModelEditor(opts) {
  assetsList().then((a) => {
    st.assets = a;
    // 素材の人型の動き(Unity の .anim)を、Unity の素材の一覧の先頭に出す
    const ua = (a.items || []).filter((x) => x.kind === "uanim");
    if (ua.length && !(st.uni || []).some((x) => x.asset)) { st.uni = [...ua.map((x) => ({ type: x.sub === "face" ? "manim" : "motion", sub: x.sub, asset: true, file: x.file, label: x.name, pkg: `${x.pack || ""} / ${x.credit || ""}` })), ...(st.uni || [])]; renderUni(); }
    if (ui && g.col) { renderVrmList(); renderScenes(); if (st.atab === "lib") renderLib(); } });
  ctx = opts;
  if (!ui) build();
  likeLeave();
  if (ui.classList.contains("open")) { ui.focus(); return; }
  fileVer.clear();
  apkGet().then((i) => { apk.info = i; renderAddpack(); if (g.renderer) renderVrmList(); if (i.active) apkPoll(); }).catch(() => {});
  ui.classList.add("open");
  foldLoadSecs();
  ui.focus();
  busy(T("読み込み中です。動作が重くなります"));
  try { await init3d(); }
  catch (e) { busy(""); ctx.notify(`${T("3D の部品を読み込めませんでした")}: ${e.message}`, "error"); ui.classList.remove("open"); return; }
  busy("");
  Object.assign(st.light, lsGet("light", {})); st.light.shadow = false; st.light.walk = false;
  Object.assign(st.out, lsGet("out", {}), { name: "" });
  if (!st.objs.length) { st.undo = []; st.redo = []; st.dirty = false; st.hist.sid = newSid(); st.hist.ver = st.ver; }
  syncAll();
  refreshFiles();
  if (opts.value) await placeValue(opts.value);
  histTimer(true);
}
// 右側の欄を描き直しても、スクロールの位置をそのままにする(選んだときに上へ戻らないように)
function keepScroll(fn) {
  return function (...args) {
    const sd = ui?.querySelector(".side"), y = sd ? sd.scrollTop : 0;
    const r = fn.apply(this, args);
    if (sd && sd.scrollTop !== y) sd.scrollTop = y;
    return r;
  };
}
renderSide = keepScroll(renderSide); renderLayers = keepScroll(renderLayers); renderObj = keepScroll(renderObj); renderPerson = keepScroll(renderPerson);
renderPoseP = keepScroll(renderPoseP); renderMesh = keepScroll(renderMesh); renderPathP = keepScroll(renderPathP); renderLib = keepScroll(renderLib);
window.CCA_3D = { state: st, three: () => g };

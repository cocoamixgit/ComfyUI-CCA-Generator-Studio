// CCA media viewer: frames (folders / list / preview / details), a list-only mode, detached windows,
// favorites lists, the shelf, and the media players. The CCA theme and language pack are shared with the generator.
import { ready as i18nReady, packs, choice, setChoice } from "/extensions/cca/cca_i18n.js";
import {
  $, $$, esc, T, jget, jpost, fileUrl, thumbUrl, fmtSize, fmtDate, fmtTime, KIND_ICON, KIND_NAME, SET, setting, saveSetting,
  dialog, toast, fontList, useFont, fontOptions, clamp, dragMoveWindow, autoHide,
} from "./vw_util.js";
import { player, mountAudioView, videoEnded, openVizView } from "./vw_media.js";
import { openShow, showSettingsDialog } from "./vw_show.js";
import { tileDialog } from "./vw_tile.js";
import { mountVideo, videoKey } from "./vw_video.js";
import { bookInfo, bookItems, pageUrl, pageThumb, coverUrl, lazyPages, openBook, bookOpen, isPdf } from "./vw_book.js";

const params = new URLSearchParams(location.search);
const PANE_ONLY = params.get("pane") || "";
const SOLO = params.get("solo") || "";      // one file in its own window
const VIZWIN = params.get("viz") === "1";   // the visualizer in its own window
const SHOWWIN = params.get("show") || "";    // a slideshow or the clock in its own window
const IS_MAIN = !PANE_ONLY && !SOLO && !VIZWIN && !SHOWWIN;
const WID = (crypto.randomUUID && crypto.randomUUID()) || String(Math.random()).slice(2);
const PANES = { tree: "ライブラリ", grid: "一覧", preview: "プレビュー", info: "情報" };
const SLOTS = ["L", "C", "RT", "RB"];
const DEFAULT_LAYOUT = { mode: "frames", slots: { L: "tree", C: "grid", RT: "preview", RB: "info" }, hidden: [], lw: 260, rw: 440, rs: 0.62 };
const bc = "BroadcastChannel" in window ? new BroadcastChannel("cca-viewer") : null;
const coll = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

const S = { undo: [],
  boot: null, roots: [], favs: [], loc: null, items: [], view: [], sel: new Set(), cur: "", anchor: "",
  detached: new Set(), open: new Set(), info: null, remote: false,
};
const root = $("#cca-viewer");

// ---------------------------------------------------------------- start
(async () => {
  S.boot = await jget("/viewer/boot");
  SET.data = S.boot.settings || {};
  try { if (S.boot.theme) localStorage.setItem("cca_generator.theme", S.boot.theme); } catch { }
  await i18nReady;
  const th = await import("/extensions/cca/cca_theme.js");
  window.__ccavTheme = th;
  css();
  await th.startTheme();
  S.roots = S.boot.roots || [];
  if (IS_MAIN) saveSetting("layoutDetached", []);
  if (SOLO || VIZWIN || SHOWWIN) { await buildSolo(); heartbeat(); return; }
  build();
  await loadFavs();
  const last = setting("lastLoc", null);
  if (PANE_ONLY) bc?.postMessage({ t: "ask-state" });
  else if (last) await nav(last, { keepSel: setting("lastSel", "") });
  else if (S.roots[0]) await nav({ type: "dir", path: S.roots[0].path });
  heartbeat();
  // once per missing set: tell where to install what makes thumbnails
  const miss = [S.boot.pil ? "" : "Pillow", S.boot.av ? "" : "PyAV"].filter(Boolean).join(", ");
  if (IS_MAIN && miss && setting("depsNotice", "") !== miss) {
    saveSetting("depsNotice", miss);
    toast(T("{0} が入っていないので、一部のサムネイルや情報が出ません。「⚙ 設定」の「必要なもの」から入れられます。", miss), "info", 9000);
  }
})().catch((e) => {
  console.error(e);
  root.innerHTML = `<p style="color:#e4e7eb;padding:20px">${esc(T("ビューアーを開けませんでした"))}: ${esc(e.message)}</p>`;
});

function heartbeat() {
  jpost("/viewer/hello", { id: WID, main: IS_MAIN }).catch(() => { });
  let fails = 0;
  setInterval(async () => {
    try {
      const r = await jpost("/viewer/beat", { id: WID });
      fails = 0;
      if (r.quit && !IS_MAIN) window.close();
      document.getElementById("cca-vw-gone")?.remove();
    } catch {
      if (++fails >= 2 && !IS_MAIN) window.close();
      if (fails >= 2 && IS_MAIN && !document.getElementById("cca-vw-gone")) {
        const d = document.createElement("div");
        d.id = "cca-vw-gone";
        d.dataset.vwgone = "1";
        d.dataset.noTheme = "1";
        d.textContent = T("ビューアーの本体(裏で動くプログラム)が止まりました。CCA の「⛶ ビューア起動」か、viewer フォルダの CCA_MediaViewer で起動し直してください。");
        document.body.appendChild(d);
      }
    }
  }, 10000);
  addEventListener("pagehide", () => {
    navigator.sendBeacon("/api/viewer/bye", WID);
    if (PANE_ONLY) bc?.postMessage({ t: "pane-closed", pane: PANE_ONLY });
  });
}

// ---------------------------------------------------------------- look (colors follow the CCA theme)
function css() {
  const st = document.createElement("style");
  st.id = "cca-vw-style";
  st.textContent = `
#cca-viewer{--bg:#12151a;--card:#1a1e25;--card2:#20252e;--line:#303744;--text:#e4e7eb;--muted:#959eab;--accent:#3db4a6;--accent-d:#2b8f84;--accent-fg:#0b1513;--warn:#e0a23c;--err:#e2625f;
  position:fixed;inset:0;display:flex;flex-direction:column;background:var(--bg);color:var(--text);
  font:13px/1.45 system-ui,-apple-system,"Segoe UI","Hiragino Sans","Yu Gothic UI",Meiryo,sans-serif}
#cca-viewer *{box-sizing:border-box}
#cca-viewer button,#cca-vw-dlg button,#cca-vw-full button,#cca-vw-pop button{background:#20252e;color:#e4e7eb;border:1px solid #3a4250;border-radius:6px;padding:4px 10px;cursor:pointer;font:inherit;white-space:nowrap}
#cca-viewer button:hover,#cca-vw-dlg button:hover,#cca-vw-pop button:hover{border-color:#3db4a6}
#cca-viewer button.on,#cca-vw-dlg button.on,#cca-vw-dlg button.pri,#cca-vw-pop button.pri{background-color:var(--accent,#1f6f66) !important;border-color:var(--accent,#1f6f66) !important;color:var(--accent-fg,#ffffff) !important}
#cca-viewer button:disabled{opacity:.45;cursor:default}
#cca-viewer select,#cca-viewer input,#cca-vw-dlg select,#cca-vw-dlg input,#cca-vw-dlg textarea{background:#12151a;color:#e4e7eb;border:1px solid #3a4250;border-radius:6px;padding:4px 6px;font:inherit}
#cca-viewer input[type=range],#cca-vw-dlg input[type=range]{padding:0;accent-color:#3db4a6}
#cca-viewer .top{display:flex;align-items:center;gap:8px;padding:7px 12px;border-bottom:1px solid #303744;background:#161a20;flex-wrap:wrap}
#cca-viewer .brand{font-weight:700;font-size:15px}
#cca-viewer .brand .ver{font-size:11px;font-weight:normal;color:#959eab;margin-left:6px}
#cca-viewer .sp{flex:1}
#cca-viewer .grp,#cca-vw-dlg .grp{display:inline-flex;gap:0}
#cca-viewer .grp button,#cca-vw-dlg .grp button{border-radius:0;margin-left:-1px}
#cca-viewer .grp button:first-child,#cca-vw-dlg .grp button:first-child{border-radius:6px 0 0 6px;margin-left:0}
#cca-viewer .grp button:last-child,#cca-vw-dlg .grp button:last-child{border-radius:0 6px 6px 0}
#cca-viewer .frames{flex:1;min-height:0;display:flex;padding:8px;gap:0}
#cca-viewer .col{display:flex;flex-direction:column;min-width:0;min-height:0}
#cca-viewer .col.c{flex:1}
#cca-viewer .split{flex:none;width:8px;cursor:col-resize;position:relative}
#cca-viewer .split.h{width:auto;height:8px;cursor:row-resize}
#cca-viewer .split::after{content:"";position:absolute;inset:0;margin:auto;width:2px;height:36px;border-radius:2px;background:#303744}
#cca-viewer .split.h::after{width:36px;height:2px}
#cca-viewer .split:hover::after{background:#3db4a6}
#cca-viewer .pane{display:flex;flex-direction:column;min-width:0;min-height:0;flex:1;background:#1a1e25;border:1px solid #303744;border-radius:10px;overflow:hidden}
#cca-viewer .pane.drop{outline:2px dashed #3db4a6;outline-offset:-3px}
#cca-viewer .ph{display:flex;align-items:center;gap:6px;padding:5px 8px;border-bottom:1px solid #303744;background:#20252e;cursor:grab;user-select:none;min-height:34px;flex-wrap:wrap}
#cca-viewer .ph > b{font-size:13px}
#cca-viewer .ph button{padding:2px 8px}
#cca-viewer .ph .x{padding:2px 7px;color:#959eab}
#cca-viewer .pc{flex:1;min-height:0;overflow:auto;position:relative}
#cca-viewer .tree{padding:6px 4px 14px}
#cca-viewer .sh{display:flex;align-items:center;gap:6px;margin:8px 6px 4px;color:#959eab;font-size:12px;font-weight:700}
#cca-viewer .sh button{padding:0 7px;font-size:12px}
#cca-viewer .tn{display:flex;align-items:center;gap:2px;padding:2px 4px;border-radius:6px;cursor:pointer;white-space:nowrap}
#cca-viewer .tn:hover{background:#20252e}
#cca-viewer .tn.cur{background:color-mix(in srgb,var(--accent,#3db4a6) 24%,transparent);font-weight:700}
#cca-viewer .tn .tw{width:22px;flex:none;text-align:center;color:#959eab;font-size:15px;line-height:1}
#cca-viewer .sh select{font-size:12px;padding:0 4px}
#cca-viewer .tn .tl{overflow:hidden;text-overflow:ellipsis;flex:1}
#cca-viewer .vp,#cca-vw-full .vp{position:relative;flex:1;min-height:0;width:100%;overflow:hidden;background:#000}
#cca-viewer .vp .vmsg,#cca-vw-full .vp .vmsg{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:16px;text-align:center;background:#000000cc;color:#ffffff}
#cca-viewer .vbar,#cca-vw-full .vbar{width:100%;display:flex;flex-direction:column;gap:4px;padding:6px 4px 2px}
#cca-viewer .vbar .vseek,#cca-vw-full .vbar .vseek{width:100%}
#cca-viewer .vbar .vrow,#cca-vw-full .vbar .vrow{display:flex;gap:4px;align-items:center;flex-wrap:wrap}
#cca-viewer .vbar .vrow .sp,#cca-vw-full .vbar .vrow .sp{flex:1}
#cca-viewer .vbar button,#cca-vw-full .vbar button{padding:2px 8px}
#cca-viewer .bookpv,#cca-vw-full .bookpv{flex:1;min-height:0;width:100%;display:flex;align-items:center;justify-content:center}
#cca-viewer .bookpv img,#cca-vw-full .bookpv img{max-width:100%;max-height:100%;object-fit:contain;box-shadow:0 2px 12px #0008}
#cca-viewer .tn .tag{font-size:10px;color:#959eab;border:1px solid #303744;border-radius:999px;padding:0 6px}
#cca-viewer .tn .rm{padding:0 5px;font-size:11px;visibility:hidden}
#cca-viewer .tn:hover .rm{visibility:visible}
#cca-viewer .tn.miss .tl{color:#959eab;text-decoration:line-through}
#cca-viewer .kids{margin-left:12px}
#cca-viewer .bar{display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:6px 8px;border-bottom:1px solid #303744;background:#1a1e25;position:sticky;top:0;z-index:2}
#cca-viewer [hidden],#cca-vw-full [hidden],#cca-vw-dlg [hidden]{display:none !important}
#cca-viewer .crumb{display:flex;align-items:center;gap:2px;flex-wrap:nowrap;overflow-x:auto;min-width:0;flex:1 1 100%;white-space:nowrap}
#cca-viewer .crumb a{color:#e4e7eb;cursor:pointer;padding:1px 4px;border-radius:4px;text-decoration:underline;text-underline-offset:3px}
#cca-viewer .crumb .hb{padding:0 7px}
#cca-viewer .tree:focus{outline:none}
#cca-viewer .tree:focus .tn.cur{outline:2px solid var(--accent,#3db4a6);outline-offset:-2px}
#cca-viewer .vl{display:inline-flex;align-items:center;gap:4px}
#cca-vw-solo{position:fixed;inset:0;display:flex;flex-direction:column;background:#000;color:#e4e7eb;font:13px system-ui,sans-serif}
#cca-vw-solo .stage{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;position:relative;overflow:hidden}
#cca-vw-solo .stage > img.mv{max-width:100%;max-height:100%;object-fit:contain}
#cca-vw-solo .sbar{position:absolute;left:0;right:0;top:0;display:flex;gap:8px;align-items:center;padding:6px 10px;background:#000000b3;transition:transform .3s,opacity .3s;z-index:5}
#cca-vw-solo .sbar b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#cca-vw-solo .sbar .sp{flex:1}
#cca-vw-solo .vbar{position:absolute;left:0;right:0;bottom:0;background:#000000b3;transition:transform .3s,opacity .3s;z-index:5}
#cca-vw-solo.idle{cursor:none}
#cca-vw-solo.idle .sbar{transform:translateY(-100%);opacity:0}
#cca-vw-solo.idle .vbar{transform:translateY(100%);opacity:0}
#cca-viewer .crumb a:hover{background:#20252e}
#cca-viewer .crumb i{color:#959eab;font-style:normal}
#cca-viewer .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(var(--ts,150px),1fr));gap:8px;padding:8px;align-content:start;outline:none}
#cca-viewer .tile{border:1px solid #303744;border-radius:8px;background:#20252e;overflow:hidden;cursor:pointer;position:relative;user-select:none}
#cca-viewer .tile:hover{border-color:#4a5568}
#cca-viewer .tile.sel{border-color:var(--accent,#3db4a6);box-shadow:0 0 0 2px var(--accent,#3db4a6) inset}
#cca-viewer .tile.cur{box-shadow:0 0 0 2px var(--accent,#3db4a6) inset,0 0 0 2px var(--text,#e4e7eb)}
#cca-viewer .tile .th{aspect-ratio:1;display:flex;align-items:center;justify-content:center;background:#12151a;overflow:hidden}
#cca-viewer .tile .th img{width:100%;height:100%;object-fit:contain}
#cca-viewer .tile .th .ic{font-size:calc(var(--ts,150px) * .3)}
#cca-viewer .tile .nm{padding:3px 6px;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#cca-viewer .tile .bd{position:absolute;left:5px;top:5px;font-size:11px;background:#12151acc;border-radius:4px;padding:0 5px}
#cca-viewer .tile.miss .th{opacity:.45}
#cca-viewer .tile.miss .nm{color:#e0a23c}
#cca-viewer .tile .fv{position:absolute;right:4px;top:4px;padding:0 6px;visibility:hidden}
#cca-viewer .tile:hover .fv{visibility:visible}
#cca-viewer .tile.dragover{outline:2px solid #3db4a6}
#cca-viewer .empty{color:#959eab;padding:24px;text-align:center}
#cca-viewer .pv{display:flex;flex-direction:column;height:100%}
#cca-viewer .stage{flex:1;min-height:0;position:relative;overflow:hidden;background:#0d0f13;display:flex;align-items:center;justify-content:center}
#cca-viewer .stage img.mv,#cca-vw-full .stage img.mv{max-width:100%;max-height:100%;object-fit:contain;transform-origin:0 0;user-select:none;-webkit-user-drag:none}
#cca-viewer .stage.zoom img.mv,#cca-vw-full .stage.zoom img.mv{max-width:none;max-height:none;position:absolute;left:0;top:0}
#cca-viewer .stage video,#cca-vw-full .stage video{max-width:100%;max-height:100%;background:#000}
#cca-viewer .reader,#cca-vw-full .reader{white-space:pre-wrap;line-height:1.9;padding:22px 26px;overflow:auto;height:100%;width:100%;font-size:var(--rs,16px)}
#cca-viewer .reader.v,#cca-vw-full .reader.v{writing-mode:vertical-rl;text-orientation:mixed;line-height:1.75}
#cca-viewer .model3d{position:absolute;inset:0}
#cca-viewer .info{padding:8px 10px 14px}
#cca-viewer .info table{border-collapse:collapse;width:100%}
#cca-viewer .info td{padding:3px 6px;border-bottom:1px solid #2a303b;vertical-align:top;word-break:break-all}
#cca-viewer .info td:first-child{color:#959eab;white-space:nowrap;width:1%}
#cca-viewer .info h4{margin:12px 0 4px;font-size:12px;color:#959eab}
#cca-viewer .info pre{white-space:pre-wrap;word-break:break-word;background:#12151a;border:1px solid #303744;border-radius:6px;padding:6px 8px;margin:4px 0;max-height:220px;overflow:auto;font:12px/1.5 ui-monospace,Consolas,monospace}
#cca-viewer .info label{display:flex;gap:6px;align-items:center;padding:2px 0}
#cca-viewer .note{color:#959eab;font-size:12px}
#cca-viewer .pbar{display:flex;align-items:center;gap:8px;padding:6px 12px;border-top:1px solid #303744;background:#161a20;flex-wrap:wrap}
#cca-viewer .pbar.hide{display:none}
#cca-viewer .pbar .tt{min-width:120px;max-width:30vw;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#cca-viewer .pbar input[type=range].seek{flex:1;min-width:120px}
#cca-viewer .simple .tile .nm{display:none}
#cca-viewer .au{display:flex;gap:14px;align-items:center;padding:12px;width:100%;flex:none}
#cca-viewer .au .cv{width:120px;height:120px;flex:none;border-radius:8px;background:#20252e;display:flex;align-items:center;justify-content:center;overflow:hidden;font-size:48px}
#cca-viewer .au .cv img{width:100%;height:100%;object-fit:cover}
#cca-viewer .au .tt{font-size:15px;font-weight:700;word-break:break-all}
#cca-viewer .lyrbox{position:relative;flex:1;min-height:0;width:100%}
#cca-viewer .lyr,#cca-vw-viz .lyr{overflow:auto;text-align:center;line-height:1.9;text-shadow:0 1px 3px #000}
#cca-viewer .lyr{position:absolute;inset:0;padding:10px 16px;font-size:15px}
#cca-viewer .lyr > div{opacity:.55}
#cca-viewer .lyr > div.on{font-weight:700;opacity:1}
#cca-vw-dlg.float{background:transparent;pointer-events:none}
#cca-vw-dlg.float .win{pointer-events:auto;opacity:.28;box-shadow:0 8px 30px #000a;transition:opacity .2s}
#cca-vw-dlg.float .win:hover{opacity:.96}
#cca-vw-dlg{position:fixed;inset:0;z-index:3000;background:#000a;display:flex;align-items:center;justify-content:center;font:13px/1.5 system-ui,-apple-system,"Segoe UI","Hiragino Sans","Yu Gothic UI",Meiryo,sans-serif;color:#e4e7eb}
#cca-vw-dlg *{box-sizing:border-box}
#cca-vw-dlg .win{background:#1a1e25;border:1px solid #303744;border-radius:10px;width:min(560px,calc(100vw - 32px));max-height:calc(100vh - 40px);display:flex;flex-direction:column}
#cca-vw-dlg .win.wide{width:min(980px,calc(100vw - 32px))}
#cca-vw-dlg .hd,#cca-vw-dlg .ft{display:flex;gap:8px;align-items:center;padding:9px 14px}
#cca-vw-dlg .hd{border-bottom:1px solid #303744}
#cca-vw-dlg .ft{border-top:1px solid #303744;justify-content:flex-end}
#cca-vw-dlg .sp{flex:1}
#cca-vw-dlg .bd{padding:12px 16px;overflow:auto}
#cca-vw-dlg .row{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:6px 0}
#cca-vw-dlg label.f{display:flex;flex-direction:column;gap:3px;min-width:150px;flex:1}
#cca-vw-dlg .note{color:#959eab;font-size:12px}
#cca-vw-dlg .list{border:1px solid #303744;border-radius:6px;max-height:260px;overflow:auto}
#cca-vw-dlg .list > div{padding:4px 8px;border-bottom:1px solid #2a303b;cursor:pointer;word-break:break-all}
#cca-vw-dlg .list > div:hover{background:#20252e}
#cca-vw-dlg .tabs{display:flex;gap:4px;margin-bottom:8px;flex-wrap:wrap}
#cca-vw-dlg fieldset{border:1px solid #303744;border-radius:8px;margin:8px 0;padding:6px 10px}
#cca-vw-dlg legend{color:#959eab;font-size:12px;padding:0 4px}
#cca-vw-dlg .chk{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:2px 10px}
#cca-vw-dlg .chk label{display:flex;gap:6px;align-items:center}
#cca-vw-toast{position:fixed;left:50%;bottom:60px;transform:translateX(-50%);z-index:4000;display:flex;flex-direction:column;gap:6px;align-items:center}
#cca-vw-toast .t{background:#20252e;color:#e4e7eb;border:1px solid #3db4a6;border-radius:8px;padding:7px 14px;font:13px system-ui,sans-serif;display:flex;gap:10px;align-items:center}
#cca-vw-toast .t button{padding:2px 10px;font-size:12px}
#cca-vw-toast .t.error{border-color:#e2625f}
#cca-vw-pop{position:fixed;z-index:3500;background:#1a1e25;border:1px solid #303744;border-radius:8px;padding:6px;min-width:220px;color:#e4e7eb;font:13px system-ui,sans-serif;box-shadow:0 6px 24px #0008}
#cca-vw-pop label{display:flex;gap:6px;align-items:center;padding:3px 6px;border-radius:4px;cursor:pointer}
#cca-vw-pop label:hover{background:#20252e}
#cca-vw-pop .row{display:flex;gap:6px;padding:4px 6px;border-top:1px solid #303744;margin-top:4px}
#cca-vw-pop input[type=text]{flex:1;min-width:0;background:#12151a;color:#e4e7eb;border:1px solid #3a4250;border-radius:6px;padding:3px 6px}
#cca-vw-full{position:fixed;inset:0;z-index:2500;background:#000;display:flex;flex-direction:column;color:#e4e7eb;font:13px system-ui,sans-serif}
#cca-vw-full .fb{display:flex;align-items:center;gap:8px;padding:6px 10px;background:#000c;position:absolute;left:0;right:0;top:0;z-index:3;opacity:0;transition:opacity .2s}
#cca-vw-full:hover .fb{opacity:1}
#cca-vw-full .fb .nm{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#cca-vw-full .stage{flex:1;min-height:0;position:relative;overflow:hidden;display:flex;align-items:center;justify-content:center}
#cca-vw-full .nav{position:absolute;top:50%;transform:translateY(-50%);z-index:3;font-size:22px;padding:10px 14px;opacity:.15}
#cca-vw-full .nav:hover{opacity:.9}
#cca-vw-full .nav.l{left:8px}#cca-vw-full .nav.r{right:8px}
`;
  document.head.appendChild(st);
  const fixed = document.createElement("style");
  fixed.id = "ccav-fixed-style";
  fixed.textContent = `
[data-vwviz]{position:fixed;inset:0;z-index:2600;background:#05070a;color:#e4e7eb;font:14px system-ui,sans-serif}
[data-vwviz] .lyr{position:absolute;left:10%;right:10%;top:18%;bottom:18%;overflow:hidden;text-align:center;font-size:clamp(16px,2.4vw,32px);line-height:1.8;text-shadow:0 2px 8px #000}
[data-vwviz] .lyr > div{opacity:.55}
[data-vwviz] .lyr > div.on{color:#ffffff;font-weight:700;opacity:1}
[data-vwviz] .vb{position:absolute;left:0;right:0;top:0;display:flex;gap:8px;align-items:center;padding:8px 12px;background:#000000aa;z-index:3;transition:transform .3s,opacity .3s}
[data-vwviz].idle{cursor:none}
[data-vwviz].idle .vb{transform:translateY(-100%);opacity:0}
[data-vwviz] .vb b{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#e4e7eb}
[data-vwviz] .vb label{color:#e4e7eb;display:flex;gap:4px;align-items:center}
[data-vwviz] button,[data-vwviz] select{background:#20252e;color:#e4e7eb;border:1px solid #3a4250;border-radius:6px;padding:4px 10px;font:inherit}
[data-vwgone]{position:fixed;left:0;right:0;top:0;z-index:5000;padding:10px 16px;background:#8c2f2f;color:#ffffff;font:14px system-ui,sans-serif;text-align:center}
`;
  document.head.appendChild(fixed);
}

// ---------------------------------------------------------------- the screen
function layout() { return { ...DEFAULT_LAYOUT, ...setting("layout", {}), slots: { ...DEFAULT_LAYOUT.slots, ...(setting("layout", {}).slots || {}) } }; }
function saveLayout(patch) { saveSetting("layout", { ...layout(), ...patch }); }

addEventListener("mouseup", (e) => {
  if (e.button !== 3 && e.button !== 4) return;
  e.preventDefault();
  if (!IS_MAIN || $("#cca-vw-dlg")) return;
  histGo(e.button === 3 ? -1 : 1);
});

function trackWindow() {
  if (!IS_MAIN) return;
  let last = JSON.stringify(setting("winBounds", null));
  setInterval(() => {
    if (document.fullscreenElement || document.hidden) return;
    const b = { x: window.screenX, y: window.screenY, w: window.outerWidth, h: window.outerHeight };
    if (b.w < 400 || b.h < 300) return;
    const j = JSON.stringify(b);
    if (j !== last) { last = j; saveSetting("winBounds", b); }
  }, 2000);
}

function build() {
  trackWindow();
  if (PANE_ONLY) {
    root.innerHTML = `<div class="frames" style="padding:0">${paneHtml(PANE_ONLY, true)}</div>`;
    document.title = `${T(PANES[PANE_ONLY] || "")} — CCA MediaViewer`;
  } else {
    root.innerHTML = `<div class="top">
      <span class="brand">CCA MediaViewer</span>
      <span class="grp"><button data-mode="frames" title="フォルダ・一覧・プレビュー・情報を並べて表示">▦ 枠で表示</button><button data-mode="simple" title="サムネイルだけを大きく表示">▢ 一覧だけ</button></span>
      <button data-act="panes" title="表示する枠を選ぶ">表示する枠</button>
      <span class="sp"></span>
      <button data-act="showwin" title="今の一覧の画像をこのウィンドウの中で順に表示">▶ スライドショー(ウィンドウ内)</button>
      <button data-act="showpop" title="今の一覧の画像を別のウィンドウで順に表示(⛶ か F で全画面)">▶ スライドショー(別ウィンドウ)</button>
      <button data-act="clockpop" title="時計と写真を別のウィンドウで表示(フォトフレーム。⛶ か F で全画面)">🕒 時計(別ウィンドウ)</button>
      <button data-act="viz" title="ビジュアライザーをこのウィンドウの中で大きく表示(ビューアーの音楽、または PC の音で動きます)">〰 ビジュアライザー(ウィンドウ内)</button>
      <button data-act="vizpop" title="ビジュアライザーを別のウィンドウで表示(画面をドラッグで移動できます)">〰 ビジュアライザー(別ウィンドウ)</button>
      <button data-act="showset" title="スライドショー・時計・背景効果の設定">スライドショーの設定</button>
      <button data-act="settings" title="テーマ・言語・文字・フォント">⚙ 設定</button>
    </div>
    <div class="frames"></div>
    <div class="pbar hide" id="cca-vw-pbar"></div>`;
    root.querySelector(".top").addEventListener("click", topClick);
    player.mountBar($("#cca-vw-pbar"));
  }
  renderFrames();
  bc && (bc.onmessage = (e) => onRemote(e.data));
  document.addEventListener("keydown", onKey);
}

function paneHtml(id, solo = false) {
  const tools = {
    grid: "",
    preview: `<button data-pv="prev" title="前へ(←)">◀</button><button data-pv="next" title="次へ(→)">▶</button><button data-pv="full" title="全画面で見る(F)">⛶</button>`,
  }[id] || "";
  return `<section class="pane" data-pane="${id}"><header class="ph" draggable="${solo ? "false" : "true"}"><b>${esc(T(PANES[id]))}</b><span class="sp"></span>${tools}
    ${solo ? "" : `<button class="x" data-pop title="別のウィンドウに分ける">⧉</button><button class="x" data-hidepane title="この枠を隠す">✕</button>`}</header><div class="pc"></div></section>`;
}

function renderFrames() {
  const host = $(".frames", root);
  if (PANE_ONLY) { mountPane(PANE_ONLY); return; }
  const L = layout();
  for (const b of $$("[data-mode]", root)) b.classList.toggle("on", b.dataset.mode === L.mode);
  root.classList.toggle("simple", L.mode === "simple");
  if (L.mode === "simple") {
    host.innerHTML = paneHtml("grid");
    $(".pane", host).querySelector("[data-pop]").remove();
    $(".pane", host).querySelector("[data-hidepane]").remove();
    mountPane("grid");
    return;
  }
  const show = (slot) => { const p = L.slots[slot]; return p && !L.hidden.includes(p) && !S.detached.has(p) ? p : ""; };
  const l = show("L"), c = show("C"), rt = show("RT"), rb = show("RB");
  const right = rt || rb;
  host.innerHTML = `${l ? `<div class="col l" style="width:${L.lw}px;flex:none">${paneHtml(l)}</div><div class="split" data-sp="lw"></div>` : ""}
    <div class="col c">${c ? paneHtml(c) : `<div class="empty">${esc(T("「表示する枠」で枠を選んでください"))}</div>`}</div>
    ${right ? `<div class="split" data-sp="rw"></div><div class="col r" style="width:${L.rw}px;flex:none">
      ${rt ? `<div class="col" style="flex:${rb ? L.rs : 1} 1 0">${paneHtml(rt)}</div>` : ""}${rt && rb ? `<div class="split h" data-sp="rs"></div>` : ""}
      ${rb ? `<div class="col" style="flex:${rt ? 1 - L.rs : 1} 1 0">${paneHtml(rb)}</div>` : ""}</div>` : ""}`;
  for (const p of [l, c, rt, rb].filter(Boolean)) mountPane(p);
  wireSplits(host);
  wireDrag(host);
}

function wireSplits(host) {
  for (const sp of $$(".split", host)) {
    sp.onpointerdown = (e) => {
      e.preventDefault();
      const k = sp.dataset.sp, L = layout(), start = { x: e.clientX, y: e.clientY, v: L[k] };
      const col = k === "rs" ? sp.parentElement : null, tot = col ? col.getBoundingClientRect().height : 0;
      const move = (ev) => {
        let v;
        if (k === "lw") v = clamp(start.v + ev.clientX - start.x, 160, innerWidth * 0.5);
        else if (k === "rw") v = clamp(start.v - (ev.clientX - start.x), 240, innerWidth * 0.7);
        else v = clamp(start.v + (ev.clientY - start.y) / Math.max(1, tot), 0.15, 0.85);
        if (k === "lw") sp.previousElementSibling.style.width = v + "px";
        else if (k === "rw") sp.nextElementSibling.style.width = v + "px";
        else { sp.previousElementSibling.style.flex = `${v} 1 0`; sp.nextElementSibling.style.flex = `${1 - v} 1 0`; }
        start.last = v;
      };
      const up = () => {
        removeEventListener("pointermove", move); removeEventListener("pointerup", up);
        if (start.last != null) saveLayout({ [k]: start.last });
      };
      addEventListener("pointermove", move); addEventListener("pointerup", up);
    };
  }
}

function wireDrag(host) {
  for (const pane of $$(".pane", host)) {
    const ph = $(".ph", pane);
    ph.addEventListener("dragstart", (e) => { e.dataTransfer.setData("text/x-ccav-pane", pane.dataset.pane); e.dataTransfer.effectAllowed = "move"; });
    pane.addEventListener("dragover", (e) => { if (e.dataTransfer.types.includes("text/x-ccav-pane")) { e.preventDefault(); pane.classList.add("drop"); } });
    pane.addEventListener("dragleave", () => pane.classList.remove("drop"));
    pane.addEventListener("drop", (e) => {
      pane.classList.remove("drop");
      const from = e.dataTransfer.getData("text/x-ccav-pane"), to = pane.dataset.pane;
      if (!from || from === to) return;
      e.preventDefault();
      const L = layout(), slots = { ...L.slots };
      const a = SLOTS.find((s) => slots[s] === from), b = SLOTS.find((s) => slots[s] === to);
      if (a && b) { slots[a] = to; slots[b] = from; saveLayout({ slots }); renderFrames(); }
    });
  }
}

function mountPane(id) {
  const pane = $(`.pane[data-pane="${id}"]`, root);
  if (!pane) return;
  const pc = $(".pc", pane);
  pane.addEventListener("click", (e) => {
    if (e.target.closest("[data-pop]")) popOut(id);
    else if (e.target.closest("[data-hidepane]")) { const L = layout(); saveLayout({ hidden: [...new Set([...L.hidden, id])] }); renderFrames(); }
    else if (e.target.closest("[data-pv]")) {
      const k = e.target.closest("[data-pv]").dataset.pv;
      if (k === "prev") step(-1); else if (k === "next") step(1); else openFull();
    }
  });
  if (id === "tree") renderTree();
  else if (id === "grid") renderGrid();
  else if (id === "preview") renderPreview();
  else if (id === "info") renderInfo();
  void pc;
}

function popOut(id) {
  const w = window.open(`/?pane=${id}`, `ccav-${id}`, "popup,width=900,height=720");
  if (!w) { toast("別のウィンドウを開けませんでした(ポップアップがブロックされています)", "error"); return; }
  S.detached.add(id);
  renderFrames();
}

async function topClick(e) {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.mode) { saveLayout({ mode: b.dataset.mode }); renderFrames(); return; }
  const a = b.dataset.act;
  if (a === "panes") panesMenu(b);
  else if (a === "show") openShow(showList(), { mode: "slides", start: curItem()?.path || "" });
  else if (a === "showwin") openShow(showList(), { mode: "slides", start: curItem()?.path || "", windowed: true });
  else if (a === "clock") openShow(showList(), { mode: "clock" });
  else if (a === "viz") openVizView();
  else if (a === "showpop" || a === "clockpop") popWindow(`/?show=${a === "clockpop" ? "clock" : "slides"}`, "cca_vw_show");
  else if (a === "vizpop") popWindow("/?viz=1", "cca_vw_viz");
  else if (a === "showset") showSettingsDialog();
  else if (a === "settings") settingsDialog();
}

function showList() {
  const pic = (x) => (x.kind === "image" || x.kind === "page") && !x.missing;
  const sel = S.view.filter((x) => S.sel.has(x.key) && pic(x));
  return (sel.length > 1 ? sel : S.view.filter(pic)).map((x) => (x.kind === "page"
    ? { path: x.key, name: x.name, load: (side) => pageUrl(x, side, true) } : { path: x.path, name: x.name, mtime: x.mtime }));
}

function panesMenu(anchor) {
  const L = layout();
  popMenu(anchor, `${Object.entries(PANES).map(([k, n]) => `<label><input type="checkbox" data-p="${k}" ${L.hidden.includes(k) ? "" : "checked"} ${S.detached.has(k) ? "disabled" : ""}> ${esc(T(n))}${S.detached.has(k) ? ` <span class="note">(${esc(T("別のウィンドウ"))})</span>` : ""}</label>`).join("")}
    <div class="row"><button data-reset>${esc(T("並びを元に戻す"))}</button></div>`, (pop) => {
    pop.addEventListener("change", (e) => {
      const k = e.target.dataset.p;
      const hid = new Set(layout().hidden);
      if (e.target.checked) hid.delete(k); else hid.add(k);
      saveLayout({ hidden: [...hid] });
      renderFrames();
    });
    pop.querySelector("[data-reset]").onclick = () => { saveSetting("layout", { ...DEFAULT_LAYOUT }); pop.remove(); renderFrames(); };
  });
}

function popMenu(anchor, html, wire) {
  $("#cca-vw-pop")?.remove();
  const pop = document.createElement("div");
  pop.id = "cca-vw-pop";
  pop.innerHTML = html;
  document.body.appendChild(pop);
  const r = anchor.getBoundingClientRect();
  pop.style.left = clamp(r.left, 4, innerWidth - pop.offsetWidth - 4) + "px";
  pop.style.top = clamp(r.bottom + 4, 4, innerHeight - pop.offsetHeight - 4) + "px";
  const off = (e) => { if (!pop.contains(e.target) && e.target !== anchor) { pop.remove(); removeEventListener("pointerdown", off, true); } };
  setTimeout(() => addEventListener("pointerdown", off, true));
  wire?.(pop);
  return pop;
}

// ---------------------------------------------------------------- places: folders, the shelf, favorites
function locKey(loc) { return loc ? `${loc.type}|${loc.path || loc.sid || loc.id || ""}` : ""; }
const parentOf = (p) => p.replace(/[\\/][^\\/]*$/, "") || p;

const hist = { back: [], fwd: [] };
function histGo(d) {
  const from = d < 0 ? hist.back : hist.fwd, to = d < 0 ? hist.fwd : hist.back;
  const loc = from.pop();
  if (!loc) return;
  if (S.loc) to.push(S.loc);
  nav(loc, { history: true });
}
async function nav(loc, { keepSel = "", remote = false, history = false } = {}) {
  if (!history && !remote && S.loc && locKey(S.loc) !== locKey(loc)) { hist.back.push(S.loc); if (hist.back.length > 100) hist.back.shift(); hist.fwd.length = 0; }
  S.loc = loc;
  S.items = [];
  S.sel.clear();
  S.cur = "";
  try {
    if (loc.type === "dir") {
      const j = await jget(`/viewer/list?path=${encodeURIComponent(loc.path)}`);
      S.items = [...j.dirs.map((d) => ({ key: d.path, name: d.name, path: d.path, kind: "dir", mtime: d.mtime })),
        ...j.files.map((f) => ({ ...f, key: f.path }))];
    } else if (loc.type === "book") {
      S.items = await bookItems(loc.path);
    } else if (loc.type === "shelf") {
      const j = await jget("/viewer/shelf");
      S.items = j.series.map((s) => ({ key: "s|" + s.id, name: s.title, kind: "series", sid: s.id }));
    } else if (loc.type === "series") {
      const j = await jget(`/viewer/shelf/series?id=${encodeURIComponent(loc.sid)}`);
      loc.title = j.title;
      S.items = j.works.map((w) => ({ key: `w|${loc.sid}|${w.id}`, name: w.title, kind: "work", sid: loc.sid, wid: w.id, size: w.chars, mtime: w.updated }));
    } else if (loc.type === "fav") {
      const f = S.favs.find((x) => x.id === loc.id);
      const paths = f ? f.items : [];
      const miss = new Set(paths.length ? (await jpost("/viewer/exists", { paths })).missing : []);
      S.items = paths.map((p, i) => ({ key: p, path: p, name: p.split(/[\\/]/).pop(), kind: kindOf(p), missing: miss.has(p), order: i }));
    }
  } catch (e) {
    toast(e.message, "error");
  }
  applyView();
  if (keepSel && S.view.some((x) => x.key === keepSel)) select(keepSel, { remote: true });
  if (!remote) {
    saveSetting("lastLoc", loc);
    bc?.postMessage({ t: "nav", loc });
  }
  renderTreeCur();
  renderGrid();
  renderPreview();
  renderInfo();
}

const EXT = { image: /\.(png|jpe?g|webp|gif|bmp|avif|tiff?|svg|ico|tga|psd)$/i, video: /\.(mp4|webm|mov|mkv|m4v|ogv|avi|wmv|flv|mpg|mpeg|ts|m2ts|mts|3gp)$/i, audio: /\.(mp3|wav|m4a|aac|ogg|oga|flac|opus)$/i, model: /\.(glb|gltf)$/i, text: /\.(txt|md)$/i, book: /\.(pdf|epub|cbz)$/i };
const NOT_FILE = ["dir", "series", "page", "chapter"]; // items of the list that are not files
const PIC_VIA_THUMB = /\.(tiff?|tga|psd)$/i; // pictures the browser cannot show: made by the viewer
function kindOf(p) { return Object.keys(EXT).find((k) => EXT[k].test(p)) || ""; }

function applyView() {
  const f = setting("filter", "all"), sort = setting("sort", "name"), desc = setting("desc", false);
  let v = S.items.filter((x) => f === "all" || x.kind === f || ["dir", "series", "page", "chapter"].includes(x.kind));
  if (S.loc?.type !== "fav" && S.loc?.type !== "book") {
    const cmp = sort === "date" ? (a, b) => (a.mtime || 0) - (b.mtime || 0) : sort === "size" ? (a, b) => (a.size || 0) - (b.size || 0) : (a, b) => coll.compare(a.name, b.name);
    const dirs = v.filter((x) => x.kind === "dir" || x.kind === "series").sort(sort === "date" ? cmp : (a, b) => coll.compare(a.name, b.name));
    const files = v.filter((x) => x.kind !== "dir" && x.kind !== "series").sort(cmp);
    if (desc) { dirs.reverse(); files.reverse(); }
    v = [...dirs, ...files];
  }
  S.view = v;
}

async function loadFavs() {
  try { S.favs = (await jget("/viewer/favs")).lists; } catch { S.favs = []; }
  renderTree();
}

function renderTree() {
  const pc = $('.pane[data-pane="tree"] .pc', root);
  if (!pc) return;
  pc.innerHTML = `<div class="tree">
    <div class="sh">${esc(T("フォルダ"))}<span class="sp"></span>${treeSortHtml()}<button data-addroot title="フォルダを追加">+</button></div>
    <div data-roots>${S.roots.map((r) => nodeHtml(r.path, r.label, { root: r })).join("")}</div>
    <div class="sh">${esc(T("本棚"))}</div>
    <div class="tn" data-shelf><span class="tw">📚</span><span class="tl">${esc(T("シリーズの一覧"))}</span></div>
    <div data-series></div>
    <div class="sh">${esc(T("お気に入り"))}<span class="sp"></span><button data-newfav title="お気に入りのリストを作る">+</button></div>
    <div data-favs>${S.favs.map((f) => `<div class="tn" data-fav="${esc(f.id)}"><span class="tw">♡</span><span class="tl">${esc(f.name)}</span><span class="tag">${f.items.length}</span>
      <button class="rm" data-favmenu="${esc(f.id)}" title="名前の変更・削除">⋯</button></div>`).join("") || `<div class="note" style="padding:2px 10px">${esc(T("「+」でリストを作れます"))}</div>`}</div></div>`;
  for (const id of S.open) { const n = pc.querySelector(`.tn[data-path="${CSS.escape(id)}"]`); if (n) toggleNode(n, true); }
  pc.onclick = treeClick;
  const tree = $(".tree", pc);
  tree.tabIndex = 0;
  tree.onkeydown = treeKey;
  pc.onchange = (e) => { if (e.target.dataset.tsort != null) { saveSetting("treeSort", e.target.value); resortTree(); } };
  renderTreeCur();
}

function treeSortHtml() {
  const s = setting("treeSort", "name"), d = setting("treeDesc", false);
  return `<select data-tsort title="フォルダの並べ方">${[["name", "名前順"], ["date", "日付順"]].map(([k, n]) => `<option value="${k}" ${s === k ? "selected" : ""}>${esc(T(n))}</option>`).join("")}</select>
    <button data-tdesc title="逆の順にする" class="${d ? "on" : ""}">${d ? "↓" : "↑"}</button>`;
}
function sortTreeDirs(dirs) {
  const s = setting("treeSort", "name");
  const out = [...dirs].sort(s === "date" ? (a, b) => (a.mtime || 0) - (b.mtime || 0) || coll.compare(a.name, b.name) : (a, b) => coll.compare(a.name, b.name));
  return setting("treeDesc", false) ? out.reverse() : out;
}
function resortTree() {
  const pc = $('.pane[data-pane="tree"] .pc', root);
  if (!pc) return;
  for (const kids of $$(".kids[data-done]", pc)) { delete kids.dataset.done; kids.innerHTML = ""; }
  renderTree();
}

function nodeHtml(path, label, { root: r = null } = {}) {
  const miss = r && !r.exists;
  return `<div class="node"><div class="tn${miss ? " miss" : ""}" data-path="${esc(path)}" title="${esc(path)}"><span class="tw" data-tw>▸</span><span class="tl">${esc(T(label))}</span>
    ${r?.source === "cca" ? `<span class="tag" title="CCA Generator の設定(保存先・画像や動画を読み込む場所)">CCA</span>` : ""}
    ${r?.source === "viewer" ? `<button class="rm" data-rmroot="${esc(path)}" title="ビューアーの一覧から外す(フォルダは消えません)">✕</button>` : ""}</div><div class="kids" hidden></div></div>`;
}

async function toggleNode(tn, open) {
  const kids = tn.nextElementSibling, tw = tn.querySelector("[data-tw]");
  const want = open ?? kids.hidden;
  if (!want) { kids.hidden = true; tw.textContent = "▸"; S.open.delete(tn.dataset.path); return; }
  tw.textContent = "▾";
  kids.hidden = false;
  S.open.add(tn.dataset.path);
  if (!kids.dataset.done) {
    kids.dataset.done = "1";
    try {
      const j = await jget(`/viewer/list?path=${encodeURIComponent(tn.dataset.path)}`);
      kids.innerHTML = sortTreeDirs(j.dirs).map((d) => nodeHtml(d.path, d.name)).join("") || `<div class="note" style="padding:0 10px">${esc(T("フォルダはありません"))}</div>`;
      for (const n of $$(".tn", kids)) { const d = j.dirs.find((x) => x.path === n.dataset.path); if (d && !d.sub) n.querySelector("[data-tw]").textContent = "·"; }
      for (const id of S.open) { const n = kids.querySelector(`.tn[data-path="${CSS.escape(id)}"]`); if (n) toggleNode(n, true); }
    } catch (e) { kids.innerHTML = `<div class="note" style="padding:0 10px">${esc(e.message)}</div>`; }
  }
}

function treeKey(e) {
  const k = e.key;
  if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Enter"].includes(k)) return;
  e.preventDefault();
  const tree = e.currentTarget;
  const all = $$(".tn", tree).filter((n) => n.offsetParent !== null);
  let i = all.findIndex((n) => n.classList.contains("cur"));
  const cur = all[i];
  if ((k === "ArrowRight" || k === "ArrowLeft") && cur?.dataset.path) {
    const open = !cur.nextElementSibling?.hidden;
    if (k === "ArrowRight" && !open) toggleNode(cur, true);
    else if (k === "ArrowLeft" && open) toggleNode(cur, false);
    else if (k === "ArrowLeft") { const up = cur.parentElement.parentElement.closest(".node")?.querySelector(":scope > .tn"); if (up) up.click(); }
    return;
  }
  if (k === "Enter") return;
  i = clamp(i + (k === "ArrowDown" ? 1 : -1), 0, all.length - 1);
  const n = all[i];
  if (!n || n === cur) return;
  n.scrollIntoView({ block: "nearest" });
  if (n.dataset.path) nav({ type: "dir", path: n.dataset.path });
  else if (n.dataset.shelf != null) nav({ type: "shelf" });
  else if (n.dataset.fav) nav({ type: "fav", id: n.dataset.fav });
  for (const t of $$(".tn.cur", tree)) t.classList.remove("cur");
  n.classList.add("cur");
}

async function treeClick(e) {
  const t = e.target;
  if (t.closest("[data-addroot]")) return addRootDialog();
  if (t.closest("[data-tsort]")) return;
  if (t.closest("[data-tdesc]")) { saveSetting("treeDesc", !setting("treeDesc", false)); return resortTree(); }
  if (t.closest("[data-newfav]")) { const l = await newFavList(); if (l) nav({ type: "fav", id: l.id }); return; }
  const rm = t.closest("[data-rmroot]");
  if (rm) {
    const j = await jpost("/viewer/folders/remove", { path: rm.dataset.rmroot });
    S.roots = j.roots; renderTree(); bc?.postMessage({ t: "roots", roots: S.roots }); return;
  }
  const fm = t.closest("[data-favmenu]");
  if (fm) return favMenu(fm, fm.dataset.favmenu);
  const tw = t.closest("[data-tw]");
  const tn = t.closest(".tn");
  if (!tn) return;
  if (tn.dataset.path) {
    if (tw) return toggleNode(tn);
    if (S.loc?.type === "dir" && S.loc.path === tn.dataset.path) return toggleNode(tn);
    nav({ type: "dir", path: tn.dataset.path });
    if (tn.nextElementSibling?.hidden) toggleNode(tn, true);
  } else if (tn.dataset.shelf != null) nav({ type: "shelf" });
  else if (tn.dataset.sid) nav({ type: "series", sid: tn.dataset.sid });
  else if (tn.dataset.fav) nav({ type: "fav", id: tn.dataset.fav });
}

function renderTreeCur() {
  const pc = $('.pane[data-pane="tree"] .pc', root);
  if (!pc) return;
  for (const n of $$(".tn.cur", pc)) n.classList.remove("cur");
  const L = S.loc;
  if (!L) return;
  const sel = L.type === "dir" ? `.tn[data-path="${CSS.escape(L.path)}"]` : L.type === "shelf" ? ".tn[data-shelf]" : L.type === "fav" ? `.tn[data-fav="${CSS.escape(L.id)}"]` : "";
  if (sel) pc.querySelector(sel)?.classList.add("cur");
  if (L.type === "series") pc.querySelector(".tn[data-shelf]")?.classList.add("cur");
}

async function addRootDialog() {
  const box = document.createElement("div");
  box.innerHTML = `<p class="note">${esc(T("一覧に出すフォルダを選びます。フォルダの中身は変わりません。"))}</p>
    <div class="row"><input type="text" data-k="path" style="flex:1" placeholder="${esc(T("フォルダのパス"))}"></div>
    <div class="row"><button data-up>${esc(T("上へ"))}</button><span class="note" data-where></span></div>
    <div class="list" data-list></div>`;
  let cur = "";
  const show = async (p) => {
    try {
      const j = await jget(`/viewer/browse?path=${encodeURIComponent(p)}`);
      cur = j.path;
      box.querySelector("[data-where]").textContent = j.path || T("場所を選んでください");
      box.querySelector("[data-up]").disabled = !j.path;
      box.querySelector("[data-up]").dataset.to = j.parent || "";
      if (j.path) box.querySelector("[data-k=path]").value = j.path;
      box.querySelector("[data-list]").innerHTML = j.dirs.map((d) => `<div data-to="${esc(d.path)}">📁 ${esc(d.name)}</div>`).join("") || `<div class="note">${esc(T("フォルダはありません"))}</div>`;
    } catch (e) { toast(e.message, "error"); }
  };
  box.addEventListener("click", (e) => { const to = e.target.closest("[data-to]"); if (to) show(to.dataset.to); });
  box.querySelector("[data-up]").onclick = () => show(box.querySelector("[data-up]").dataset.to || "");
  show("");
  const k = await dialog({ title: T("フォルダを追加"), body: box, buttons: [{ k: "x", label: T("やめる") }, { k: "ok", label: T("追加する"), primary: true }] });
  void cur;
  if (k !== "ok") return;
  try {
    const j = await jpost("/viewer/folders/add", { path: box.querySelector("[data-k=path]").value });
    S.roots = j.roots; renderTree(); bc?.postMessage({ t: "roots", roots: S.roots });
  } catch (e) { toast(e.message, "error"); }
}

// ---------------------------------------------------------------- the list
function renderGrid() {
  const pc = $('.pane[data-pane="grid"] .pc', root);
  if (!pc) return;
  const L = S.loc || {};
  const ts = setting("thumb", 150);
  const f = setting("filter", "all"), sort = setting("sort", "name"), desc = setting("desc", false);
  pc.innerHTML = `<div class="bar"><div class="crumb"><button class="hb" data-g="hback" title="前に表示した場所へ(Backspace・マウスの戻るボタン)" ${hist.back.length ? "" : "disabled"}>←</button><button class="hb" data-g="hfwd" title="次の場所へ(マウスの進むボタン)" ${hist.fwd.length ? "" : "disabled"}>→</button>${crumbHtml()}</div>
    ${L.type === "book" ? `<button data-g="read" class="on" title="本として開く(ページをめくって読む)">${esc(T("📖 本として読む"))}</button>` : `<select data-g="filter" title="表示する種類">${[["all", "すべて"], ["image", "画像"], ["video", "動画"], ["audio", "音楽"], ["model", "3D"], ["text", "文章"], ["book", "本"]].map(([k, n]) => `<option value="${k}" ${f === k ? "selected" : ""}>${esc(T(n))}</option>`).join("")}</select>`}
    ${L.type === "fav" || L.type === "book" ? "" : `<select data-g="sort" title="並べ方">${[["name", "名前順"], ["date", "日付順"], ["size", "大きさ順"]].map(([k, n]) => `<option value="${k}" ${sort === k ? "selected" : ""}>${esc(T(n))}</option>`).join("")}</select>
    <button data-g="desc" title="逆の順にする" class="${desc ? "on" : ""}">${desc ? "↓" : "↑"}</button>`}
    <input type="range" data-g="thumb" min="80" max="320" step="10" value="${ts}" title="サムネイルの大きさ" style="width:90px">
    ${L.type === "book" ? "" : `<button data-g="fav" title="選んだものをお気に入りに追加(複数のリストを選べます)">♡ 追加</button>
    <button data-g="play" title="この一覧の音楽・動画を順に再生">▶ 再生</button>`}
    ${L.type === "fav" ? `<button data-g="fix" title="見つからない項目の場所を直す">${esc(T("見つからない項目を直す"))}</button><button data-g="unfav" title="選んだものをこのリストから外す">${esc(T("リストから外す"))}</button>
      <button data-g="tile" title="この一覧の画像(2 枚以上選んだときは選んだ画像)をタイル状に並べて 1 枚の画像にする">${esc(T("▦ タイル画像"))}</button>` : ""}
    ${S.undo.length ? `<button data-g="undo" title="お気に入りの直前の変更を元に戻す(Ctrl+Z)">${esc(T("↶ 元に戻す"))}</button>` : ""}
    </div><div class="grid" tabindex="0" style="--ts:${ts}px">${S.view.map(tileHtml).join("") || `<div class="empty">${esc(T(S.loc ? "表示するものがありません" : "左のフォルダを選んでください"))}</div>`}</div>`;
  const grid = $(".grid", pc);
  for (const img of $$("img[data-th]", grid)) img.onerror = () => { img.replaceWith(Object.assign(document.createElement("span"), { className: "ic", textContent: KIND_ICON[img.dataset.th] || "📄" })); };
  pc.querySelector(".bar").addEventListener("change", gridBarChange);
  pc.querySelector(".bar").addEventListener("input", (e) => { if (e.target.dataset.g === "thumb") grid.style.setProperty("--ts", e.target.value + "px"); });
  pc.querySelector(".bar").addEventListener("click", gridBarClick);
  grid.addEventListener("click", tileClick);
  grid.addEventListener("dblclick", (e) => { const t = e.target.closest(".tile"); if (t) activate(t.dataset.key); });
  if (L.type === "fav") wireFavDrag(grid);
  lazyPages(grid);
  markSel();
}

function crumbHtml(at = null) {
  const L = at || S.loc;
  if (!L) return "";
  if (L.type === "shelf") return `<b>${esc(T("本棚"))}</b>`;
  if (L.type === "series") return `<a data-crumb-shelf>${esc(T("本棚"))}</a><i>›</i><b>${esc(L.title || L.sid)}</b>`;
  if (L.type === "fav") return `<b>♡ ${esc(S.favs.find((f) => f.id === L.id)?.name || "")}</b>`;
  if (L.type === "book") {
    const name = L.path.split(/[\\/]/).pop();
    return `${crumbHtml({ type: "dir", path: parentOf(L.path) })}<i>›</i><b>📕 ${esc(name)}</b>`;
  }
  const r = S.roots.filter((x) => isUnder(L.path, x.path)).sort((a, b) => b.path.length - a.path.length)[0];
  if (!r) return `<b>${esc(L.path)}</b>`;
  const sep = S.boot.sep || "/";
  const rest = L.path.slice(r.path.length).split(/[\\/]/).filter(Boolean);
  let acc = r.path;
  const parts = [`<a data-crumb="${esc(r.path)}">${esc(T(r.label))}</a>`];
  for (const p of rest) { acc = acc.replace(/[\\/]$/, "") + sep + p; parts.push(`<i>›</i><a data-crumb="${esc(acc)}">${esc(p)}</a>`); }
  return parts.join("");
}
function isUnder(p, base) {
  const a = p.replace(/\\/g, "/").toLowerCase(), b = base.replace(/\\/g, "/").replace(/\/$/, "").toLowerCase();
  return a === b || a.startsWith(b + "/");
}

const tsz = () => (setting("thumb", 150) > 200 ? 512 : 256);
function tileHtml(x) {
  let th;
  if (x.kind === "dir") th = `<span class="ic">📁</span>`;
  else if (x.kind === "series") th = `<span class="ic">📚</span>`;
  else if (x.kind === "work") th = `<span class="ic">📖</span>`;
  else if (x.missing) th = `<span class="ic">⚠</span>`;
  else if (x.kind === "book" && isPdf(x.path)) th = `<img data-th="book" data-pdf="${esc(x.path)}" data-page="1" data-side="${tsz()}" alt="">`;
  else if (x.kind === "page" && !x.entry) th = `<img data-th="page" data-pdf="${esc(x.book)}" data-page="${x.n + 1}" data-side="${tsz()}" alt="">`;
  else if (x.kind === "page") th = `<img data-th="page" loading="lazy" decoding="async" src="${esc(pageThumb(x, tsz()))}" alt="">`;
  else if (["image", "video", "audio", "book"].includes(x.kind)) th = `<img data-th="${x.kind}" loading="lazy" decoding="async" src="${thumbUrl(x.path, tsz())}" alt="">`;
  else th = `<span class="ic">${KIND_ICON[x.kind] || "📄"}</span>`;
  const badge = x.kind === "video" ? "🎬" : x.kind === "audio" ? "🎵" : x.kind === "model" ? "3D" : x.kind === "book" ? (x.path.split(".").pop() || "").toUpperCase() : "";
  const fav = NOT_FILE.includes(x.kind) ? "" : `<button class="fv" data-fv title="お気に入りに追加">♡</button>`;
  return `<div class="tile${x.missing ? " miss" : ""}" data-key="${esc(x.key)}" ${S.loc?.type === "fav" ? 'draggable="true"' : ""} title="${esc(x.missing ? T("見つかりません") + ": " + x.path : x.name)}">
    <div class="th">${th}</div><div class="nm">${esc(x.name)}</div>${badge ? `<span class="bd">${badge}</span>` : ""}${fav}</div>`;
}

function gridBarChange(e) {
  const k = e.target.dataset.g;
  if (k === "filter" || k === "sort") { saveSetting(k, e.target.value); applyView(); renderGrid(); }
  else if (k === "thumb") saveSetting("thumb", +e.target.value);
}
async function gridBarClick(e) {
  const b = e.target.closest("button, a");
  if (!b) return;
  if (b.dataset.crumb) return nav({ type: "dir", path: b.dataset.crumb });
  if (b.dataset.crumbShelf != null) return nav({ type: "shelf" });
  const k = b.dataset.g;
  if (k === "desc") { saveSetting("desc", !setting("desc", false)); applyView(); renderGrid(); }
  else if (k === "fav") { const paths = selectedPaths(); if (!paths.length) toast("お気に入りに入れるものを選んでください"); else favPicker(b, paths); }
  else if (k === "play") playView();
  else if (k === "fix") fixMissing(S.loc.id);
  else if (k === "undo") undoFav();
  else if (k === "hback") histGo(-1);
  else if (k === "hfwd") histGo(1);
  else if (k === "tile") makeTile(S.loc.id);
  else if (k === "read") readBook(S.loc.path, curItem());
  else if (k === "unfav") {
    const f = S.favs.find((x) => x.id === S.loc.id), rm = new Set(selectedPaths());
    if (!f || !rm.size) return toast("外すものを選んでください");
    await saveFav({ ...f, items: f.items.filter((p) => !rm.has(p)) });
    nav(S.loc);
    toast(T("{0} 件をリストから外しました", rm.size), "info", 8000, { label: T("元に戻す"), run: undoFav });
  }
}

function selectedPaths() {
  const keys = S.sel.size ? S.sel : new Set(S.cur ? [S.cur] : []);
  return S.view.filter((x) => keys.has(x.key) && x.path && !["dir", "series", "work"].includes(x.kind)).map((x) => x.path);
}

function tileClick(e) {
  const t = e.target.closest(".tile");
  if (!t) return;
  const key = t.dataset.key;
  if (e.target.closest("[data-fv]")) { favPicker(e.target.closest("[data-fv]"), [S.view.find((x) => x.key === key)?.path].filter(Boolean)); return; }
  if (e.shiftKey && S.anchor) {
    const a = S.view.findIndex((x) => x.key === S.anchor), b = S.view.findIndex((x) => x.key === key);
    S.sel = new Set(S.view.slice(Math.min(a, b), Math.max(a, b) + 1).map((x) => x.key));
    S.cur = key;
    markSel(); afterSelect();
    return;
  }
  if (e.ctrlKey || e.metaKey) {
    if (S.sel.has(key)) S.sel.delete(key); else S.sel.add(key);
    S.cur = key; S.anchor = key;
    markSel(); afterSelect();
    return;
  }
  select(key);
  if (layout().mode === "simple" && !PANE_ONLY && e.detail === 1) { /* opened by double click */ }
}

function select(key, { remote = false } = {}) {
  S.sel = new Set([key]);
  S.cur = key;
  S.anchor = key;
  markSel();
  afterSelect(remote);
}
function afterSelect(remote = false) {
  if (!remote) {
    saveSetting("lastSel", S.cur);
    bc?.postMessage({ t: "sel", key: S.cur, loc: locKey(S.loc) });
  }
  renderPreview();
  renderInfo();
  const t = $(`.grid .tile[data-key="${CSS.escape(S.cur)}"]`, root);
  t?.scrollIntoView({ block: "nearest" });
}
function markSel() {
  for (const t of $$(".grid .tile", root)) {
    t.classList.toggle("sel", S.sel.has(t.dataset.key));
    t.classList.toggle("cur", t.dataset.key === S.cur && S.sel.size > 1);
  }
}

function activate(key) {
  const x = S.view.find((i) => i.key === key);
  if (!x) return;
  if (x.kind === "dir") return nav({ type: "dir", path: x.path });
  if (x.kind === "series") return nav({ type: "series", sid: x.sid });
  if (x.missing) return toast("ファイルが見つかりません");
  if (x.kind === "book") return nav({ type: "book", path: x.path });
  if (x.kind === "chapter") return readBook(x.book, x);
  select(key);
  if (x.path && ["image", "video", "audio", "model", "text"].includes(x.kind)) return openSolo(x);
  openFull();
}

function playView(startKey) {
  const list = S.view.filter((x) => (x.kind === "audio" || x.kind === "video") && !x.missing);
  if (!list.length) return toast("再生できる音楽・動画がありません");
  const audio = list.filter((x) => x.kind === "audio");
  const start = startKey ? list.find((x) => x.key === startKey) : (list.find((x) => S.sel.has(x.key)) || list[0]);
  if (start?.kind === "video") { select(start.key); openFull(); return; }
  player.playList(audio.map((x) => ({ path: x.path, name: x.name })), Math.max(0, audio.findIndex((x) => x.key === start?.key)));
}

// the book view; when it is closed, the page that was open is selected in the list
function readBook(path, at = null) {
  const o = at?.book === path ? (at.kind === "chapter" ? { chapter: at.n } : { page: at.n }) : {};
  openBook(path, {
    ...o, onClose: (s) => {
      if (S.loc?.type !== "book" || S.loc.path !== path) return;
      const key = s.b.type === "html" ? `${path}#c${s.c + 1}` : `${path}#${s.page + 1}`;
      if (S.view.some((x) => x.key === key)) { select(key); $(`.tile[data-key="${CSS.escape(key)}"]`, root)?.scrollIntoView({ block: "nearest" }); }
    },
  });
}

function step(d) {
  const files = S.view.filter((x) => !["dir", "series"].includes(x.kind));
  if (!files.length) return;
  let i = files.findIndex((x) => x.key === S.cur);
  i = i < 0 ? 0 : (i + d + files.length) % files.length;
  select(files[i].key);
  if ($("#cca-vw-full")) renderFullItem();
}

// ---------------------------------------------------------------- preview and the full view
function curItem() { return S.view.find((x) => x.key === S.cur) || null; }

async function renderPreview() {
  const pc = $('.pane[data-pane="preview"] .pc', root);
  if (!pc) return;
  const x = curItem();
  pc.innerHTML = `<div class="pv"><div class="stage"></div></div>`;
  const st = $(".stage", pc);
  if (!x || x.kind === "dir" || x.kind === "series") { st.innerHTML = `<div class="empty">${esc(T(x ? "開くにはダブルクリック" : "一覧から選ぶと、ここに表示されます"))}</div>`; return; }
  await mountMedia(st, x, { full: false });
  st.addEventListener("dblclick", (e) => { if (!e.target.closest("button,input,select,.vbar,.bar,a")) openSolo(x); });
}
// the window of a slideshow / the clock / the visualizer
function popWindow(url, name) {
  const w = Math.min(screen.availWidth - 40, 1100), h = Math.min(screen.availHeight - 40, 680);
  if (!window.open(url, name, `popup,width=${w},height=${h}`)) toast("別のウィンドウを開けませんでした(ポップアップがブロックされています)", "error");
}
window.__ccavShowList = () => ({ list: showList(), start: curItem()?.path || "" });

// one file in a window of its own (a popup: the picture can be dragged to move the window)
function openSolo(x) {
  if (!x?.path || x.missing || !["image", "video", "audio", "model", "text", "book"].includes(x.kind)) return;
  const w = Math.min(screen.availWidth - 40, x.kind === "video" ? 1100 : 1000), h = Math.min(screen.availHeight - 40, x.kind === "video" ? 680 : 720);
  if (!window.open(`/?solo=${encodeURIComponent(x.path)}`, "_blank", `popup,width=${w},height=${h}`)) toast("別のウィンドウを開けませんでした(ポップアップがブロックされています)", "error");
}
async function buildSolo() {
  root.innerHTML = `<div id="cca-vw-solo"><div class="stage"></div><div class="sbar"><b data-nm></b><span class="sp"></span><button data-sx title="${esc(T("閉じる(Esc)"))}">✕</button></div></div>`;
  const box = $("#cca-vw-solo"), st = $(".stage", box);
  box.querySelector("[data-sx]").onclick = () => window.close();
  autoHide(box);
  dragMoveWindow(box, (e) => !e.target.closest("button,input,select,label,.vbar,.sbar,.reader,.model3d"));
  if (SHOWWIN) {
    // the pictures of the list of the main window
    let got = { list: [], start: "" };
    try { got = window.opener?.__ccavShowList?.() || got; } catch { /* the main window is gone */ }
    box.remove();
    document.title = `${T(SHOWWIN === "clock" ? "時計" : "スライドショー")} — CCA MediaViewer`;
    await openShow(got.list, { mode: SHOWWIN === "clock" ? "clock" : "slides", start: got.start, windowed: true, onClose: () => window.close() });
    const stg = document.getElementById("cca-vw-stage");
    if (stg) dragMoveWindow(stg, (e) => !e.target.closest(".hud,#cca-vw-dlg"));
    return;
  }
  if (VIZWIN) {
    // the sound comes from the main window of the viewer when it plays music there
    const { setAnalyserSource, openVizView } = await import("./vw_media.js");
    setAnalyserSource(() => { try { return window.opener?.__ccavAnalyser?.() || null; } catch { return null; } });
    document.title = `${T("ビジュアライザー")} — CCA MediaViewer`;
    box.remove();
    openVizView({ ownWindow: true });
    return;
  }
  const x = { key: SOLO, path: SOLO, name: SOLO.split(/[\\/]/).pop(), kind: kindOf(SOLO) };
  document.title = `${x.name} — CCA MediaViewer`;
  $("[data-nm]", box).textContent = x.name;
  st.style.flexDirection = "";
  await mountMedia(st, x, { full: true });
  addEventListener("keydown", (e) => {
    if ($("#cca-vw-dlg")) return;
    if (e.key === "Escape") { if (!document.fullscreenElement) window.close(); return; }
    if ((e.key === "f" || e.key === "F") && !e.ctrlKey) { e.preventDefault(); if (document.fullscreenElement) document.exitFullscreen().catch(() => { }); else box.requestFullscreen?.().catch(() => { }); return; }
    videoKey(e, $("video", st));
  });
}

export async function mountMedia(st, x, { full }) {
  st.classList.remove("zoom");
  if (x.missing) { st.innerHTML = `<div class="empty">⚠ ${esc(T("見つかりません"))}<br>${esc(x.path)}</div>`; return; }
  if (x.kind === "image") {
    const src = PIC_VIA_THUMB.test(x.path) ? thumbUrl(x.path, 2048) : fileUrl(x.path);
    st.innerHTML = `<img class="mv" src="${src}" alt="" draggable="false">`;
    zoomable(st, full && !SOLO);
  } else if (x.kind === "page") {
    const side = Math.min(4096, Math.ceil(Math.max(st.clientWidth || 800, st.clientHeight || 600) * (window.devicePixelRatio || 1)));
    st.innerHTML = `<div class="empty">${esc(T("読み込み中…"))}</div>`;
    try { const u = await pageUrl(x, side, true); st.innerHTML = `<img class="mv" src="${esc(u)}" alt="" draggable="false">`; zoomable(st); }
    catch (e) { st.innerHTML = `<div class="empty">${esc(e.message || T("このページを表示できません"))}</div>`; }
  } else if (x.kind === "book" || x.kind === "chapter") {
    const path = x.book || x.path;
    st.style.flexDirection = "column";
    st.innerHTML = `<div class="bookpv"></div><div class="row" style="justify-content:center;padding:8px"><button data-bk="read" class="on">${esc(T(x.kind === "chapter" ? "📖 この章から読む" : "📖 本として読む"))}</button>
      ${x.kind === "book" ? `<button data-bk="pages">${esc(T("ページの一覧"))}</button>` : ""}</div>`;
    st.querySelector("[data-bk=read]").onclick = () => readBook(path, x.kind === "chapter" ? x : null);
    const pg = st.querySelector("[data-bk=pages]");
    if (pg) pg.onclick = () => { closeFull(); nav({ type: "book", path }); };
    const pv = st.querySelector(".bookpv");
    if (x.kind === "chapter") pv.innerHTML = `<div class="empty">📑 ${esc(x.name)}</div>`;
    else {
      try { const u = await coverUrl(path, 1024); pv.innerHTML = `<img src="${esc(u)}" alt="" draggable="false">`; pv.querySelector("img").onerror = () => { pv.innerHTML = `<div class="empty">📕</div>`; }; }
      catch { pv.innerHTML = `<div class="empty">📕</div>`; }
    }
  } else if (x.kind === "video") {
    mountVideo(st, x, {
      full, onWindow: SOLO ? null : () => openSolo(x), onEnded: (v) => videoEnded(v, () => {
        const vids = S.view.filter((i) => i.kind === "video" && !i.missing);
        return { list: vids, i: vids.findIndex((i) => i.key === x.key), go: (it) => { select(it.key); if ($("#cca-vw-full")) renderFullItem(true); else setTimeout(() => $('.pane[data-pane="preview"] video', root)?.play()); } };
      }),
    });
  } else if (x.kind === "audio") {
    mountAudioView(st, { path: x.path, name: x.name }, () => (SOLO ? player.playList([{ path: x.path, name: x.name }], 0) : playView(x.key)));
    if (SOLO) player.playList([{ path: x.path, name: x.name }], 0);
    // the music starts when it is chosen (setting)
    if (!full && setting("autoAudio", false) && player.cur?.path !== x.path) playView(x.key);
  } else if (x.kind === "model") {
    st.innerHTML = `<div class="model3d"></div>`;
    try { const { view3d } = await import("/extensions/cca/cca_view3d.js"); view3d($(".model3d", st), fileUrl(x.path), { onError: (e) => toast(e.message || String(e), "error") }); }
    catch (e) { st.innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
  } else if (x.kind === "text" || x.kind === "work") {
    await mountReader(st, x);
  }
}

async function mountReader(st, x) {
  const vert = setting("readerV", false), size = setting("readerSize", 16), font = await useFont(setting("readerFont", ""));
  let text = "", parts = null;
  try {
    if (x.kind === "work") {
      const j = await jget(`/viewer/shelf/work?sid=${encodeURIComponent(x.sid)}&wid=${encodeURIComponent(x.wid)}`);
      parts = j.texts;
      text = parts.manuscript ?? parts.story ?? "";
    } else text = (await jget(`/viewer/text?path=${encodeURIComponent(x.path)}`)).text;
  } catch (e) { text = e.message; }
  st.style.flexDirection = "column";
  st.innerHTML = `<div class="bar" style="width:100%;position:static"><button data-r="v" class="${vert ? "on" : ""}" title="縦書き・横書き">${esc(T(vert ? "縦書き" : "横書き"))}</button>
    <button data-r="-" title="文字を小さく">A−</button><button data-r="+" title="文字を大きく">A＋</button>
    ${parts && parts.manuscript != null && parts.story != null ? `<select data-r="part"><option value="manuscript">${esc(T("文章編集の本文"))}</option><option value="story">${esc(T("ストーリーメイカーの本文"))}</option></select>` : ""}
    <span class="note">${esc(T("{0} 文字", [...text].length))}</span></div><div class="reader${vert ? " v" : ""}" style="--rs:${size}px;${font ? `font-family:${font}` : ""}"></div>`;
  $(".reader", st).textContent = text;
  st.querySelector(".bar").addEventListener("click", (e) => {
    const k = e.target.closest("[data-r]")?.dataset.r;
    if (k === "v") saveSetting("readerV", !vert);
    else if (k === "-" || k === "+") saveSetting("readerSize", clamp(size + (k === "+" ? 2 : -2), 10, 40));
    else return;
    mountReader(st, x);
  });
  st.querySelector("[data-r=part]")?.addEventListener("change", (e) => { $(".reader", st).textContent = parts[e.target.value] || ""; });
}

function zoomable(st, dblZoom = true) {
  const img = $("img.mv", st);
  let z = 0, ox = 0, oy = 0;
  const apply = () => { img.style.transform = z ? `translate(${ox}px,${oy}px) scale(${z})` : ""; st.classList.toggle("zoom", !!z); };
  const fitScale = () => Math.min(st.clientWidth / (img.naturalWidth || 1), st.clientHeight / (img.naturalHeight || 1), 1);
  st.addEventListener("wheel", (e) => {
    if (!img.naturalWidth) return;
    e.preventDefault();
    const r = st.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    if (!z) { z = fitScale(); ox = (st.clientWidth - img.naturalWidth * z) / 2; oy = (st.clientHeight - img.naturalHeight * z) / 2; }
    const nz = clamp(z * (e.deltaY < 0 ? 1.15 : 1 / 1.15), 0.05, 16);
    ox = mx - (mx - ox) * nz / z; oy = my - (my - oy) * nz / z; z = nz;
    apply();
  }, { passive: false });
  st.addEventListener("pointerdown", (e) => {
    if (!z || e.button !== 0) return;
    const s = { x: e.clientX, y: e.clientY, ox, oy };
    const mv = (ev) => { ox = s.ox + ev.clientX - s.x; oy = s.oy + ev.clientY - s.y; apply(); };
    const up = () => { removeEventListener("pointermove", mv); removeEventListener("pointerup", up); };
    addEventListener("pointermove", mv); addEventListener("pointerup", up);
  });
  st.addEventListener("dblclick", (e) => {
    if (!img.naturalWidth || !dblZoom) return;
    e.stopPropagation();
    if (z) z = 0; else { z = 1; ox = (st.clientWidth - img.naturalWidth) / 2; oy = (st.clientHeight - img.naturalHeight) / 2; }
    apply();
  });
}

function openFull() {
  const x = curItem();
  if (!x || ["dir", "series"].includes(x.kind)) return;
  $("#cca-vw-full")?.remove();
  const box = document.createElement("div");
  box.id = "cca-vw-full";
  box.innerHTML = `<div class="fb"><span class="nm"></span><button data-f="fs" title="画面いっぱい(F11 と同じ)">⛶</button><button data-f="x" title="閉じる(Esc)">✕</button></div>
    <button class="nav l" data-f="prev" title="前へ(←)">◀</button><div class="stage"></div><button class="nav r" data-f="next" title="次へ(→)">▶</button>`;
  document.body.appendChild(box);
  box.addEventListener("click", (e) => {
    const k = e.target.closest("[data-f]")?.dataset.f;
    if (k === "x") closeFull();
    else if (k === "prev") step(-1);
    else if (k === "next") step(1);
    else if (k === "fs") { if (document.fullscreenElement) document.exitFullscreen(); else box.requestFullscreen?.(); }
  });
  renderFullItem();
}
function closeFull() { if (document.fullscreenElement) document.exitFullscreen().catch(() => { }); $("#cca-vw-full")?.remove(); renderPreview(); }
function renderFullItem() {
  const box = $("#cca-vw-full");
  const x = curItem();
  if (!box || !x) return;
  box.querySelector(".nm").textContent = x.name;
  const st = box.querySelector(".stage");
  st.innerHTML = "";
  st.style.flexDirection = "";
  const pv = $('.pane[data-pane="preview"] video', root);
  if (pv) pv.pause();
  st.style.flexDirection = "";
  mountMedia(st, x, { full: true });
}

// ---------------------------------------------------------------- "edit this file in CCA Generator"
// shown only while ComfyUI runs with CCA Generator (and its first setup is done)
let ccaP = null, ccaT = 0;
function ccaStatus() {
  if (!ccaP || Date.now() - ccaT > 15000) { ccaT = Date.now(); ccaP = jget("/viewer/cca").catch(() => ({ ok: false })); }
  return ccaP;
}
const CCA_EDITOR = { image: "✏ 画像編集", video: "🎬 動画編集", audio: "🎬 動画編集", text: "📝 文章編集", work: "📝 文章編集", book: "✏ 画像編集" };
const ccaEditable = (x) => !!x && !x.missing && (["image", "video", "audio", "text", "work"].includes(x.kind) || (x.kind === "book" && isPdf(x.path)));
async function editInCca(x) {
  try {
    toast("CCA Generator に送っています…");
    const j = await jpost("/viewer/cca_edit", x.kind === "work" ? { sid: x.sid, wid: x.wid } : { path: x.path });
    if (!j.clients) {
      window.open(j.url, "_blank");
      toast("ComfyUI の画面を開きました。読み込みが終わると CCA Generator の編集画面が開きます。", "info", 8000);
    } else toast("CCA Generator で開きました。ComfyUI の画面に切り替えてください。", "info", 8000);
  } catch (e) {
    ccaT = 0;
    toast(e.message || String(e), "error", 8000);
  }
}

// ---------------------------------------------------------------- details
async function renderInfo() {
  const pc = $('.pane[data-pane="info"] .pc', root);
  if (!pc) return;
  const x = curItem();
  if (!x || ["dir", "series"].includes(x.kind)) { pc.innerHTML = `<div class="info note">${esc(T(x ? (x.kind === "dir" ? "フォルダ" : "シリーズ") : "一覧から選ぶと、ここに詳しい情報が出ます"))}${x?.path ? `<br>${esc(x.path)}` : ""}</div>`; return; }
  const key = S.cur;
  let d = {};
  if (x.kind === "work") d = { name: x.name, kind: "work", chars: x.size, mtime: x.mtime };
  else if (x.kind === "page" || x.kind === "chapter") { try { const b = await bookInfo(x.book); d = { folder: x.book, title: b.title, author: b.author, pos: `${x.n + 1} / ${b.count}` }; } catch (e) { d = { error: e.message }; } }
  else if (!x.missing) { try { d = await jget(`/viewer/info?path=${encodeURIComponent(x.path)}`); } catch (e) { d = { error: e.message }; } }
  if (x.kind === "book" && !x.missing && !d.error) { try { const b = await bookInfo(x.path); d.title = b.title; d.author = b.author; d.pages = b.count; d.format = b.format; } catch (e) { d.error = e.message; } }
  const cca = ccaEditable(x) ? await ccaStatus() : null;
  if (key !== S.cur) return;
  const rows = [["名前", x.name], ["種類", T(KIND_NAME[x.kind] || "")], ["場所", x.kind === "work" ? "" : (d.folder || x.path)]];
  if (d.title) rows.push(["題名", d.title]);
  if (d.author) rows.push(["著者", d.author]);
  if (d.format) rows.push(["形式", d.format]);
  if (d.pages) rows.push([x.kind === "book" && x.path.toLowerCase().endsWith(".epub") ? "ページ・章の数" : "ページ数", String(d.pages)]);
  if (d.pos) rows.push([x.kind === "chapter" ? "章" : "ページ", d.pos]);
  if (d.width) rows.push(["大きさ(ピクセル)", `${d.width} × ${d.height}`]);
  if (d.duration) rows.push(["長さ", fmtTime(d.duration)]);
  if (d.fps) rows.push(["fps", d.fps.toFixed(2)]);
  if (d.acodec) rows.push(["音声", `${d.acodec} ${d.sample_rate ? d.sample_rate + " Hz" : ""} ${d.channels ? d.channels + "ch" : ""}`]);
  if (d.vcodec) rows.push(["映像", d.vcodec]);
  if (d.size != null) rows.push(["ファイルの大きさ", fmtSize(d.size)]);
  if (x.kind === "work" && d.chars) rows.push(["文字数", String(d.chars)]);
  if (d.mtime) rows.push(["更新日時", fmtDate(d.mtime)]);
  if (x.missing) rows.push(["状態", T("見つかりません")]);
  const meta = d.meta || {};
  const metaKeys = Object.keys(meta);
  const favs = x.path ? S.favs : [];
  // from a favorites list (or anywhere else than its folder): open the folder of the file, with the file selected
  const canReveal = !!x.path && !x.missing && !["work", "page", "chapter"].includes(x.kind) && !(S.loc?.type === "dir" && S.loc.path === parentOf(x.path));
  pc.innerHTML = `<div class="info"><table>${rows.filter((r) => r[1]).map(([k, v]) => `<tr><td>${esc(T(k))}</td><td>${esc(v)}</td></tr>`).join("")}</table>
    ${canReveal ? `<div style="margin:4px 0 6px"><button data-reveal title="${esc(T("このファイルのあるフォルダをビューアーで開き、このファイルを選びます"))}">${esc(T("📂 ファイルの場所を開く"))}</button></div>` : ""}
    ${favs.length ? `<h4>${esc(T("お気に入り"))}</h4>${favs.map((f) => `<label><input type="checkbox" data-favck="${esc(f.id)}" ${f.items.includes(x.path) ? "checked" : ""}> ${esc(f.name)}</label>`).join("")}` : ""}
    ${(x.path && !x.missing && x.kind !== "work") || cca?.ok ? `<h4>${esc(T("操作"))}</h4><div style="display:flex;gap:6px;flex-wrap:wrap">
      ${cca?.ok ? `<button data-cca title="${esc(T("CCA Generator の「{0}」で開きます", T(CCA_EDITOR[x.kind])))}">${esc(T("✎ このファイルを CCA Generator で編集する"))}</button>` : ""}
      ${x.path && !x.missing && x.kind !== "work" ? `<button data-copy="${esc(x.path)}">${esc(T("パスをコピー"))}</button>` : ""}</div>` : ""}
    ${metaKeys.map((k) => `<h4>${esc(k)}</h4><pre>${esc(meta[k])}</pre><button data-copytext="${esc(k)}">${esc(T("コピー"))}</button>`).join("")}
    ${d.error ? `<p class="note">${esc(d.error)}</p>` : ""}</div>`;
  pc.onchange = async (e) => {
    const fid = e.target.dataset.favck;
    if (!fid) return;
    const f = S.favs.find((v) => v.id === fid);
    const items = e.target.checked ? [...f.items, x.path] : f.items.filter((p) => p !== x.path);
    await saveFav({ ...f, items });
  };
  pc.onclick = async (e) => {
    if (e.target.closest("[data-cca]")) return editInCca(x);
    if (e.target.closest("[data-reveal]")) {
      const dir = parentOf(x.path);
      await nav({ type: "dir", path: dir }, { keepSel: x.path });
      if (S.loc?.type === "dir" && S.loc.path === dir) $(`.tile[data-key="${CSS.escape(x.path)}"]`, root)?.scrollIntoView({ block: "nearest" });
      return;
    }
    const c = e.target.closest("[data-copy]"), ct = e.target.closest("[data-copytext]");
    const text = c ? c.dataset.copy : ct ? meta[ct.dataset.copytext] : null;
    if (text == null) return;
    try { await navigator.clipboard.writeText(text); toast("コピーしました"); } catch { toast("コピーできませんでした", "error"); }
  };
}

// ---------------------------------------------------------------- favorites (several lists; an item can be in many lists)
// the state of a list before each change, for "undo" (the newest last)
function pushUndo(id) {
  const f = S.favs.find((x) => x.id === id);
  if (!f) return;
  S.undo.push({ id: f.id, name: f.name, items: [...f.items], order: f.order || 0 });
  if (S.undo.length > 30) S.undo.shift();
}
async function undoFav() {
  const u = S.undo.pop();
  if (!u) return toast("元に戻せる変更はありません");
  await saveFav(u, { undo: false });
  if (S.loc?.type === "fav" && S.loc.id === u.id) await nav(S.loc);
  else renderGrid();
  toast(T("「{0}」を元に戻しました", u.name));
}
async function saveFav(list, { undo = true } = {}) {
  if (undo && list.id) pushUndo(list.id);
  const j = await jpost("/viewer/favs/save", list);
  const i = S.favs.findIndex((f) => f.id === j.list.id);
  if (i >= 0) S.favs[i] = j.list; else S.favs.push(j.list);
  renderTree();
  bc?.postMessage({ t: "favs" });
  return j.list;
}
async function newFavList(items = []) {
  const box = document.createElement("div");
  box.innerHTML = `<label class="f">${esc(T("リストの名前"))}<input type="text" data-k="name" value="${esc(T("お気に入り"))} ${S.favs.length + 1}"></label>`;
  const k = await dialog({ title: T("お気に入りのリストを作る"), body: box, buttons: [{ k: "x", label: T("やめる") }, { k: "ok", label: T("作る"), primary: true }],
    onOpen: (bd) => setTimeout(() => bd.querySelector("input").select()) });
  if (k !== "ok") return null;
  return saveFav({ name: box.querySelector("input").value.trim() || T("お気に入り"), items, order: S.favs.length });
}
function favPicker(anchor, paths) {
  const html = `<div class="note" style="padding:2px 6px">${esc(T("{0} 件を入れるリスト", paths.length))}</div>
    ${S.favs.map((f) => `<label><input type="checkbox" data-id="${esc(f.id)}" ${paths.every((p) => f.items.includes(p)) ? "checked" : ""}> ${esc(f.name)}</label>`).join("")}
    <div class="row"><input type="text" data-new placeholder="${esc(T("新しいリストの名前"))}"><button data-mk class="pri">${esc(T("作って追加"))}</button></div>`;
  popMenu(anchor, html, (pop) => {
    pop.addEventListener("change", async (e) => {
      const f = S.favs.find((v) => v.id === e.target.dataset.id);
      if (!f) return;
      const items = e.target.checked ? [...new Set([...f.items, ...paths])] : f.items.filter((p) => !paths.includes(p));
      await saveFav({ ...f, items });
      toast(e.target.checked ? "お気に入りに追加しました" : "お気に入りから外しました");
      renderInfo();
    });
    pop.querySelector("[data-mk]").onclick = async () => {
      const name = pop.querySelector("[data-new]").value.trim();
      if (!name) return pop.querySelector("[data-new]").focus();
      await saveFav({ name, items: paths, order: S.favs.length });
      pop.remove();
      toast("お気に入りに追加しました");
      renderInfo();
    };
  });
}
function favMenu(anchor, id) {
  const f = S.favs.find((v) => v.id === id);
  if (!f) return;
  popMenu(anchor, `<div style="display:flex;flex-direction:column;gap:4px">
    <button data-a="play">${esc(T("▶ 音楽・動画を再生"))}</button><button data-a="show">${esc(T("▶ スライドショー"))}</button>
    <button data-a="tile">${esc(T("▦ タイル画像を作る"))}</button>
    <button data-a="rename">${esc(T("名前を変える"))}</button><button data-a="fix">${esc(T("見つからない項目を直す"))}</button>
    <button data-a="del">${esc(T("このリストを削除"))}</button></div>`, (pop) => {
    pop.onclick = async (e) => {
      const a = e.target.closest("[data-a]")?.dataset.a;
      if (!a) return;
      pop.remove();
      if (a === "play" || a === "show") {
        const miss = new Set(f.items.length ? (await jpost("/viewer/exists", { paths: f.items })).missing : []);
        const ok = f.items.filter((p) => !miss.has(p));
        if (a === "show") return openShow(ok.filter((p) => kindOf(p) === "image").map((p) => ({ path: p, name: p.split(/[\\/]/).pop() })), { mode: "slides" });
        const au = ok.filter((p) => kindOf(p) === "audio").map((p) => ({ path: p, name: p.split(/[\\/]/).pop() }));
        if (au.length) player.playList(au, 0);
        else { await nav({ type: "fav", id }); const v = S.view.find((x) => x.kind === "video" && !x.missing); if (v) { select(v.key); openFull(); } else toast("再生できる音楽・動画がありません"); }
      } else if (a === "rename") {
        const box = document.createElement("div");
        box.innerHTML = `<label class="f">${esc(T("リストの名前"))}<input type="text" value="${esc(f.name)}"></label>`;
        if (await dialog({ title: T("名前を変える"), body: box, buttons: [{ k: "x", label: T("やめる") }, { k: "ok", label: "OK", primary: true }] }) === "ok") {
          await saveFav({ ...f, name: box.querySelector("input").value.trim() || f.name });
          if (S.loc?.type === "fav" && S.loc.id === id) renderGrid();
        }
      } else if (a === "fix") fixMissing(id);
      else if (a === "tile") makeTile(id);
      else if (a === "del") {
        if (await dialog({ title: T("このリストを削除"), body: `<p>${esc(T("「{0}」を削除します。中のファイルは消えません。", f.name))}</p>`, buttons: [{ k: "x", label: T("やめる") }, { k: "ok", label: T("削除する"), primary: true }] }) !== "ok") return;
        pushUndo(id);
        await jpost("/viewer/favs/delete", { id });
        S.favs = S.favs.filter((v) => v.id !== id);
        toast(T("「{0}」を削除しました", f.name), "info", 8000, { label: T("元に戻す"), run: undoFav });
        renderTree();
        bc?.postMessage({ t: "favs" });
        if (S.loc?.type === "fav" && S.loc.id === id) { S.loc = null; S.items = []; applyView(); renderGrid(); }
      }
    };
  });
}
// the pictures of a favorites list in one picture (selected pictures when two or more are selected)
async function makeTile(id) {
  const f = S.favs.find((x) => x.id === id);
  if (!f) return;
  let paths;
  if (S.loc?.type === "fav" && S.loc.id === id) {
    const pics = S.view.filter((x) => x.kind === "image" && !x.missing);
    const sel = pics.filter((x) => S.sel.has(x.key));
    paths = (sel.length > 1 ? sel : pics).map((x) => x.path);
  } else {
    paths = f.items.filter((p) => kindOf(p) === "image");
    const miss = new Set(paths.length ? (await jpost("/viewer/exists", { paths })).missing : []);
    paths = paths.filter((p) => !miss.has(p));
  }
  const dirs = [...new Set([...paths.map(parentOf), ...S.roots.filter((r) => r.exists !== false).map((r) => r.path)])];
  tileDialog(paths.map((p) => ({ path: p, name: p.split(/[\\/]/).pop() })), {
    name: `${f.name}_tile`, dirs,
    onSaved: (saved) => nav({ type: "dir", path: parentOf(saved[0]) }, { keepSel: saved[0] }),
  });
}

function commonPrefix(paths) {
  if (!paths.length) return "";
  let p = paths[0];
  for (const x of paths) while (p && !x.startsWith(p)) p = p.slice(0, -1);
  const cut = Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\"));
  return cut >= 0 ? p.slice(0, cut + 1) : p;
}
async function fixMissing(id) {
  const f = S.favs.find((v) => v.id === id);
  if (!f) return;
  const missing = f.items.length ? (await jpost("/viewer/exists", { paths: f.items })).missing : [];
  if (!missing.length) return toast("見つからない項目はありません");
  const box = document.createElement("div");
  box.innerHTML = `<p class="note">${esc(T("フォルダを移したときなどに、パスの先頭をまとめて置き換えます。"))}</p>
    <label class="f">${esc(T("置き換える前の先頭"))}<input type="text" data-k="from" value="${esc(commonPrefix(missing))}"></label>
    <label class="f">${esc(T("置き換えた後の先頭"))}<input type="text" data-k="to" placeholder="${esc(T("例: D:\\pictures\\"))}"></label>
    <div class="row"><button data-check>${esc(T("確かめる"))}</button><span class="note" data-res></span></div>
    <h4 class="note">${esc(T("見つからない項目({0} 件)", missing.length))}</h4><div class="list">${missing.map((p) => `<div>${esc(p)}</div>`).join("")}</div>`;
  const plan = () => {
    const from = box.querySelector("[data-k=from]").value, to = box.querySelector("[data-k=to]").value;
    return missing.filter((p) => from && p.startsWith(from)).map((p) => [p, to + p.slice(from.length)]);
  };
  box.querySelector("[data-check]").onclick = async () => {
    const pl = plan();
    if (!pl.length) { box.querySelector("[data-res]").textContent = T("当てはまる項目がありません"); return; }
    const still = new Set((await jpost("/viewer/exists", { paths: pl.map((x) => x[1]) })).missing);
    box.querySelector("[data-res]").textContent = T("{0} 件のうち {1} 件が見つかります", pl.length, pl.filter((x) => !still.has(x[1])).length);
  };
  const k = await dialog({ title: T("見つからない項目を直す"), body: box, wide: true,
    buttons: [{ k: "drop", label: T("見つからない項目を外す") }, { k: "x", label: T("やめる") }, { k: "ok", label: T("置き換える"), primary: true }] });
  if (k === "drop") {
    const ms = new Set(missing);
    await saveFav({ ...f, items: f.items.filter((p) => !ms.has(p)) });
  } else if (k === "ok") {
    const map = new Map(plan());
    if (!map.size) return toast("当てはまる項目がありません");
    await saveFav({ ...f, items: [...new Set(f.items.map((p) => map.get(p) || p))] });
    toast(T("{0} 件を置き換えました", map.size));
  } else return;
  if (S.loc?.type === "fav" && S.loc.id === id) nav(S.loc);
}
function wireFavDrag(grid) {
  let from = null;
  grid.addEventListener("dragstart", (e) => { const t = e.target.closest(".tile"); if (t) { from = t.dataset.key; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/x-ccav-item", from); } });
  grid.addEventListener("dragover", (e) => { const t = e.target.closest(".tile"); if (from && t) { e.preventDefault(); $$(".tile.dragover", grid).forEach((x) => x.classList.remove("dragover")); t.classList.add("dragover"); } });
  grid.addEventListener("drop", async (e) => {
    const t = e.target.closest(".tile");
    $$(".tile.dragover", grid).forEach((x) => x.classList.remove("dragover"));
    if (!from || !t || t.dataset.key === from) return;
    e.preventDefault();
    const f = S.favs.find((v) => v.id === S.loc.id);
    const items = f.items.filter((p) => p !== from);
    items.splice(items.indexOf(t.dataset.key) + (f.items.indexOf(from) < f.items.indexOf(t.dataset.key) ? 1 : 0), 0, from);
    from = null;
    await saveFav({ ...f, items });
    nav(S.loc, { keepSel: S.cur });
  });
}

// ---------------------------------------------------------------- settings
async function settingsDialog() {
  const th = window.__ccavTheme;
  await th.loadThemes();
  const fl = await fontList();
  const box = document.createElement("div");
  const cur = th.themeChoice();
  box.innerHTML = `<div class="row"><label class="f">${esc(T("テーマ"))}<select data-k="theme">${th.THEMES.map((t) => `<option value="${esc(t.id)}" ${t.id === cur ? "selected" : ""}>${esc(T(t.name || t.id))}</option>`).join("")}</select></label>
    <label class="f">${esc(T("言語"))}<select data-k="lang"><option value="auto">${esc(T("自動"))}</option>${packs().map((p) => `<option value="${esc(p.code)}" ${choice() === p.code ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label></div>
    <p class="note">${esc(T("テーマ・言語・フォントは CCA Generator と同じ設定を使います。CCA から開いたときは、CCA で選んでいるテーマになります。"))}</p>
    <fieldset><legend>${esc(T("文章の表示"))}</legend><div class="row"><label class="f">${esc(T("フォント"))}<select data-k="readerFont">${fontOptions(fl.fonts || [], setting("readerFont", ""))}</select></label>
      <label class="f">${esc(T("文字の大きさ"))}<input type="number" data-k="readerSize" min="10" max="40" value="${setting("readerSize", 16)}"></label></div></fieldset>
    <fieldset><legend>${esc(T("再生"))}</legend>
      <div class="row"><label><input type="checkbox" data-k="autoVideo" ${setting("autoVideo", false) ? "checked" : ""}> ${esc(T("プレビューで動画を自動で再生する"))}</label>
        <label><input type="checkbox" data-k="autoAudio" ${setting("autoAudio", false) ? "checked" : ""}> ${esc(T("プレビューで音楽を自動で再生する"))}</label></div>
      <div class="row"><label><input type="checkbox" data-k="resume" ${setting("resume", true) ? "checked" : ""}> ${esc(T("続きから再生する(動画と、10 分以上の音声)"))}</label>
        <label class="f" style="flex:0 1 200px">${esc(T("戻る・進むボタンの秒数"))}<input type="number" data-k="skipSec" min="1" max="600" value="${setting("skipSec", 10)}"></label></div>
      <div class="row"><label class="f">${esc(T("動画をクリックしたとき"))}<select data-k="vClick"><option value="toggle" ${setting("vClick", "halves") === "toggle" ? "selected" : ""}>${esc(T("再生・一時停止"))}</option><option value="halves" ${setting("vClick", "halves") === "halves" ? "selected" : ""}>${esc(T("左で少し戻る・右で少し進む(真ん中は再生・一時停止)"))}</option></select></label>
        <label class="f">${esc(T("大きく見ている動画の ← →"))}<select data-k="vArrows"><option value="seek" ${setting("vArrows", "seek") === "seek" ? "selected" : ""}>${esc(T("少し戻る・進む"))}</option><option value="file" ${setting("vArrows", "seek") === "file" ? "selected" : ""}>${esc(T("前・次のファイル"))}</option></select></label>
        <label class="f" style="flex:0 1 200px">${esc(T("少し戻る・進む秒数"))}<input type="number" data-k="smallSec" min="1" max="120" value="${setting("smallSec", 5)}"></label></div>
      <p class="note">${esc(T("大きく見ている動画では、↑ ↓ で音量、Space か K で再生・一時停止、J・L で戻る・進む、M で消音、F で全画面です。"))}</p></fieldset>
    <fieldset><legend>${esc(T("フォント"))}</legend><p class="note">${esc(T("追加したフォントは CCA Generator(動画編集・文章編集など)でも使えます。"))}<br>${esc(fl.dir || "")}</p>
      <div class="row"><button data-addfont>${esc(T("フォントを追加"))}</button><button data-refont>${esc(T("一覧を読み直す"))}</button><input type="file" data-fontfile accept=".ttf,.otf,.ttc" hidden></div></fieldset>
    <fieldset><legend>${esc(T("必要なもの"))}</legend><div data-deps class="note">${esc(T("確かめています…"))}</div>
      <div class="row"><button data-depcheck>${esc(T("もう一度確かめる"))}</button></div><pre data-deplog hidden style="max-height:180px;overflow:auto;white-space:pre-wrap;font-size:11px;margin:4px 0"></pre></fieldset>`;
  wireDeps(box);
  box.querySelector("[data-addfont]").onclick = () => box.querySelector("[data-fontfile]").click();
  box.querySelector("[data-refont]").onclick = async () => { await fontList(true); toast("フォントの一覧を読み直しました"); };
  box.querySelector("[data-fontfile]").onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const r = await fetch(`/api/viewer/fonts/add?name=${encodeURIComponent(file.name)}`, { method: "POST", body: file });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return toast(j.error || "フォントを追加できませんでした", "error");
    await fontList(true);
    toast("フォントを追加しました");
  };
  const k = await dialog({ title: T("設定"), body: box, buttons: [{ k: "x", label: T("閉じる") }, { k: "ok", label: T("保存"), primary: true }] });
  if (k !== "ok") return;
  const tid = box.querySelector("[data-k=theme]").value;
  if (tid !== cur) { th.setTheme(tid); saveSetting("theme", tid); bc?.postMessage({ t: "theme", id: tid }); }
  const lang = box.querySelector("[data-k=lang]").value;
  if (lang !== choice()) { await setChoice(lang); bc?.postMessage({ t: "lang", c: lang }); }
  saveSetting("readerFont", box.querySelector("[data-k=readerFont]").value);
  saveSetting("readerSize", clamp(+box.querySelector("[data-k=readerSize]").value || 16, 10, 40));
  for (const k of ["autoVideo", "autoAudio", "resume"]) saveSetting(k, box.querySelector(`[data-k=${k}]`).checked);
  saveSetting("skipSec", clamp(Math.round(+box.querySelector("[data-k=skipSec]").value || 10), 1, 600));
  saveSetting("smallSec", clamp(Math.round(+box.querySelector("[data-k=smallSec]").value || 5), 1, 120));
  for (const k of ["vClick", "vArrows"]) saveSetting(k, box.querySelector(`[data-k=${k}]`).value);
  renderPreview();
}

// what the viewer can use (Pillow, PyAV): shown in the settings, installed only when the button is pressed
async function wireDeps(box) {
  const host = box.querySelector("[data-deps]"), logEl = box.querySelector("[data-deplog]");
  let timer = 0;
  const paint = (j) => {
    host.innerHTML = `<div>${esc(T("Python {0}", j.python))} <span class="note">(${esc(j.exe)})</span></div>`
      + j.items.map((x) => `<div class="row" style="margin:4px 0"><b style="min-width:70px">${esc(x.name)}</b>
        ${x.ok ? `<span>✓ ${esc(T("入っています"))}${x.version ? " " + esc(x.version) : ""}</span>` : `<span><b style="color:#e0a23c">⚠</b> ${esc(T("入っていません"))}</span>
          <button data-install="${esc(x.id)}" ${!j.pip || j.job.running ? "disabled" : ""}>${esc(T("インストール"))}</button>`}
        <span class="note">${esc(T(x.use))}</span></div>`).join("")
      + (j.pip ? "" : `<div style="color:#e0a23c">${esc(T("この Python には pip が無いので、ここからは入れられません。"))}</div>`)
      + `<div class="note">${esc(T(j.browser ? "専用のウィンドウ: Chrome / Edge で開けます" : "専用のウィンドウ: Chrome / Edge が見つからないので、いつものブラウザーで開きます"))}</div>`;
    if (j.job.id) {
      logEl.hidden = false;
      logEl.textContent = (j.job.log || []).join("\n");
      logEl.scrollTop = logEl.scrollHeight;
    }
  };
  const load = async () => {
    try {
      const j = await jget("/viewer/deps");
      paint(j);
      clearTimeout(timer);
      if (j.job.running && box.isConnected) timer = setTimeout(load, 1000);
      else if (j.job.id && j.job.ok !== null && box.dataset.waiting === j.job.id) {
        box.dataset.waiting = "";
        toast(j.job.ok ? T("{0} を入れました。サムネイルは一覧を開き直すと作られます。", j.items.find((x) => x.id === j.job.id)?.name || j.job.id) : T("インストールできませんでした。下の記録を確かめてください。"), j.job.ok ? "info" : "error", 6000);
        S.boot.pil = j.items.find((x) => x.id === "pillow")?.ok; S.boot.av = j.items.find((x) => x.id === "av")?.ok;
      }
    } catch (e) { host.textContent = e.message; }
  };
  box.addEventListener("click", async (e) => {
    if (e.target.closest("[data-depcheck]")) return load();
    const b = e.target.closest("[data-install]");
    if (!b) return;
    const name = b.closest(".row").querySelector("b").textContent;
    const ok = await dialog({ title: T("インストール"), body: `<p>${esc(T("{0} をインストールします。pip でインターネットからダウンロードし、このビューアーを動かしている Python に入れます。", name))}</p><p class="note">${esc(T("ComfyUI と同じ Python のときは、ComfyUI にも入ります。"))}</p>`,
      buttons: [{ k: "x", label: T("やめる") }, { k: "ok", label: T("インストールする"), primary: true }] });
    if (ok !== "ok") return;
    try { await jpost("/viewer/deps/install", { id: b.dataset.install }); box.dataset.waiting = b.dataset.install; load(); }
    catch (err) { toast(err.message, "error"); }
  });
  load();
}

// ---------------------------------------------------------------- keys and the other windows
function onKey(e) {
  if ($("#cca-vw-dlg") || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || "")) return;
  if ($("#cca-vw-stage") || bookOpen() || $("#cca-vw-viz")) return;
  if (document.activeElement?.closest(".tree")) return;
  const full = $("#cca-vw-full");
  if (e.key === "Escape" && full) { e.preventDefault(); closeFull(); return; }
  if (e.key === "Backspace" || (e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight"))) { e.preventDefault(); histGo(e.key === "ArrowRight" ? 1 : -1); return; }
  if (full && videoKey(e, $("video", full))) return;
  if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
    if (full || !document.activeElement?.closest(".grid")) { e.preventDefault(); step(e.key === "ArrowRight" ? 1 : -1); return; }
  }
  const grid = document.activeElement?.closest(".grid");
  if (grid && ["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) {
    e.preventDefault();
    const tiles = $$(".tile", grid);
    if (!tiles.length) return;
    const cols = Math.max(1, Math.round(grid.clientWidth / (tiles[0].offsetWidth + 8)));
    let i = Math.max(0, tiles.findIndex((t) => t.dataset.key === S.cur));
    i = { ArrowRight: i + 1, ArrowLeft: i - 1, ArrowDown: i + cols, ArrowUp: i - cols, Home: 0, End: tiles.length - 1 }[e.key];
    select(tiles[clamp(i, 0, tiles.length - 1)].dataset.key);
    return;
  }
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z") { if (S.undo.length) { e.preventDefault(); undoFav(); } return; }
  if (e.key === "Enter" && S.cur) { e.preventDefault(); activate(S.cur); }
  else if ((e.key === "f" || e.key === "F") && !e.ctrlKey) { e.preventDefault(); if (full) closeFull(); else openFull(); }
  else if (e.key === " ") {
    const v = $("#cca-vw-full video") || $('.pane[data-pane="preview"] video', root);
    e.preventDefault();
    if (v) { if (v.paused) v.play(); else v.pause(); } else player.toggle();
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a" && grid) {
    e.preventDefault();
    S.sel = new Set(S.view.map((x) => x.key)); markSel();
  }
}

async function onRemote(m) {
  if (!m || typeof m !== "object") return;
  if (m.t === "nav" && locKey(m.loc) !== locKey(S.loc)) await nav(m.loc, { remote: true });
  else if (m.t === "sel" && m.loc === locKey(S.loc) && m.key !== S.cur) select(m.key, { remote: true });
  else if (m.t === "favs") { await loadFavs(); if (S.loc?.type === "fav") nav(S.loc, { remote: true, keepSel: S.cur }); else renderInfo(); }
  else if (m.t === "roots") { S.roots = m.roots; renderTree(); }
  else if (m.t === "theme") window.__ccavTheme?.setTheme(m.id);
  else if (m.t === "lang") setChoice(m.c);
  else if (m.t === "ask-state" && IS_MAIN && S.loc) bc?.postMessage({ t: "state", loc: S.loc, key: S.cur });
  else if (m.t === "state" && PANE_ONLY) { await nav(m.loc, { remote: true, keepSel: m.key }); }
  else if (m.t === "pane-closed" && IS_MAIN) { S.detached.delete(m.pane); renderFrames(); }
}

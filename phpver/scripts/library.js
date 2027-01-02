// The library: a list with search, filters (place, kind, format, date), pages, and a viewer. Used by the library page and by the choosers of the editors.
import { api } from "./api.js";
import { T, lang } from "../ui/web/cca_i18n.js";
import { openPdf } from "../ui/web/cca_pdf.js";

const PER_PAGE = 48;
const KINDS = [["image", "画像"], ["video", "動画"], ["audio", "音声"], ["pdf", "PDF"], ["other", "そのほか"]];
const PLACES = [["output", "作成した画像"], ["input", "アップロードしたファイル"]];
const SORTS = [["new", "新しい順"], ["old", "古い順"], ["name", "名前順"], ["big", "大きい順"]];
const ICON = { video: "🎬", audio: "♪", pdf: "📄", other: "📦" };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = (n) => String(n).padStart(2, "0");
const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dateOf = (k) => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
const sizeText = (n) => (n > 0 ? (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`) : "");
const fmt = (o) => new Intl.DateTimeFormat(lang() || "ja", o);
const dayText = (k) => fmt({ year: "numeric", month: "long", day: "numeric", weekday: "short" }).format(dateOf(k));
const shortDay = (k) => fmt({ year: "numeric", month: "numeric", day: "numeric" }).format(dateOf(k));
const monthText = (y, m) => fmt({ year: "numeric", month: "long" }).format(new Date(y, m, 1));
const timeText = (t) => (t ? fmt({ year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(t * 1000)) : "");

const CSS = `
ROOT .lv .lvbar{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
ROOT .lv .lvbar input[type="search"]{flex:1 1 200px;min-width:0;box-sizing:border-box;background:#0e1115;color:#e4e7eb;border:1px solid #3a4250;border-radius:6px;padding:5px 8px;font:inherit;font-size:14px}
ROOT .lv select{max-width:100%;box-sizing:border-box;background:#0e1115;color:#e4e7eb;border:1px solid #3a4250;border-radius:6px;padding:5px 8px;font:inherit;font-size:14px}
ROOT .lv .lvbar .cca-select-wrap{flex:0 1 auto!important;width:auto!important;min-width:150px!important;max-width:100%}
ROOT .lv .lvinfo{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:8px 0 2px;font-size:13px}
ROOT .lv .lvinfo button{padding:2px 8px;font-size:12.5px}
ROOT .lv .lvcal{border:1px solid #303744;border-radius:8px;padding:10px;margin-top:8px;max-width:420px;box-sizing:border-box}
ROOT .lv .lvcal .hd{display:flex;gap:6px;align-items:center;margin-bottom:8px}
ROOT .lv .lvcal .hd b{flex:1;text-align:center}
ROOT .lv .lvcal .q{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
ROOT .lv .lvcal .q button{padding:4px 8px;font-size:13px}
ROOT .lv .lvcal .g{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:3px}
ROOT .lv .lvcal .g > span{text-align:center;font-size:12px;padding:2px 0}
ROOT .lv .lvcal .g button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;min-height:42px;padding:2px 0;font-size:14px;line-height:1.2}
ROOT .lv .lvcal .g button i{font-style:normal;font-size:11px;line-height:1.1;color:inherit}
ROOT .lv .lvcal .g button.has{font-weight:700}
ROOT .lv .lvcal .g button:disabled{background:none!important;border-color:transparent!important;box-shadow:none!important}
ROOT .lv .lvcal .g button.in:disabled{outline:1px dashed #8a8a8a;outline-offset:-2px}
ROOT .lv .lvday{margin:14px 0 6px;font-size:14px;font-weight:700}
ROOT .lv .lvgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(164px,1fr));gap:10px;margin-top:8px}
ROOT .lv .lvday + .lvgrid{margin-top:0}
ROOT .lv .it{border:1px solid #303744;border-radius:8px;padding:6px;display:flex;flex-direction:column;gap:5px;min-width:0;text-align:left}
ROOT .lv .it .th{display:flex;align-items:center;justify-content:center;width:100%;height:130px;padding:0;border:0;border-radius:4px;overflow:hidden;cursor:pointer;font-size:38px;position:relative}
ROOT .lv .it .th img{width:100%;height:100%;object-fit:contain;display:block}
ROOT .lv .it .th.im{background:repeating-conic-gradient(lightgray 0% 25%,white 0% 50%) 0 0/12px 12px}
ROOT .lv .it .nm{overflow-wrap:anywhere;font-size:13px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
ROOT .lv .it small{font-size:12px}
ROOT .lv .it .row{display:flex;gap:4px;margin-top:auto;flex-wrap:nowrap}
ROOT .lv .it .row button{flex:1 1 auto;min-width:0;padding:4px 6px;font-size:12.5px;white-space:nowrap}
ROOT .lv .lvpage{display:flex;gap:4px;flex-wrap:wrap;justify-content:center;align-items:center;margin-top:14px}
ROOT .lv .lvpage button{min-width:38px}
ROOT .lv .lvnone{padding:18px 4px}
ROOT .lvbox{position:fixed;inset:0;z-index:1100;background:#000c;display:flex;flex-direction:column}
ROOT .lvbox .top{display:flex;gap:6px;align-items:center;flex-wrap:wrap;padding:8px 12px;background:#1a1e25;color:#e4e7eb}
ROOT .lvbox .top b{flex:1 1 200px;min-width:0;overflow-wrap:anywhere}
ROOT .lvbox .body{flex:1;min-height:0;overflow:auto;display:flex;flex-direction:column;align-items:center;gap:10px;padding:10px;-webkit-overflow-scrolling:touch}
ROOT .lvbox .body > img,ROOT .lvbox .body > video{max-width:100%;max-height:100%;margin:auto;object-fit:contain}
ROOT .lvbox .body > img{background:repeating-conic-gradient(lightgray 0% 25%,white 0% 50%) 0 0/16px 16px}
ROOT .lvbox .body > audio{width:min(600px,100%);margin:auto}
ROOT .lvbox .body canvas{max-width:100%;height:auto;background:#fff;flex:none}
ROOT .lvbox .body .say{margin:auto;padding:14px 18px;border-radius:8px;background:#1a1e25;color:#e4e7eb}
ROOT .lv.mini .lvgrid{grid-template-columns:repeat(auto-fill,minmax(84px,1fr));gap:6px}
ROOT .lv.mini .it .th{height:84px;font-size:26px}
ROOT .lv.mini .it .nm{font-size:11.5px}
ROOT .lv.mini .lvbar input[type="search"]{flex:1 1 100%}ROOT .lv.mini .lvbar .cca-select-wrap{flex:1 1 calc(50% - 3px)!important;min-width:0!important}ROOT .lv.mini .lvbar > button{flex:1 1 calc(50% - 3px);padding-left:6px;padding-right:6px}
@media (max-width:600px){ROOT .lv .lvgrid{grid-template-columns:repeat(2,minmax(0,1fr))}ROOT .lv .lvbar input[type="search"]{flex:1 1 100%}ROOT .lv .lvbar .cca-select-wrap{flex:1 1 calc(50% - 3px)!important;min-width:0!important}ROOT .lv .lvbar > button{flex:1 1 calc(50% - 3px);padding-left:6px;padding-right:6px}}
`;
const WINDOW = `
ROOT{position:fixed;inset:0;z-index:1002;background:#0009;display:none;align-items:center;justify-content:center;font:14px system-ui,sans-serif;color:#e4e7eb}
ROOT.open{display:flex}
ROOT .pb{background:#1a1e25;border:1px solid #303744;border-radius:10px;width:min(960px,94vw);height:84vh;display:flex;flex-direction:column}
ROOT .ph2{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:10px 12px;border-bottom:1px solid #303744}
ROOT .ph2 b{flex:1 1 auto}
ROOT .ph3{padding:8px 12px 0;font-size:13px}
ROOT .lv .it.on{outline:3px solid #3db4a6}
ROOT input{background:#0e1115;color:#e4e7eb;border:1px solid #3a4250;border-radius:6px;padding:5px 8px}
ROOT button{background:#20252e;color:#e4e7eb;border:1px solid #3a4250;border-radius:6px;padding:5px 10px;cursor:pointer;font:inherit}
ROOT button.pri{background:#2b8f84;border-color:#3db4a6;color:#fff;font-weight:700}
@media (max-width:760px){ROOT{align-items:stretch}ROOT .pb{width:100vw;max-width:none;height:100dvh;border-radius:0;border:0}ROOT .ph2 b{flex:1 0 100%}ROOT .ph2 button{min-height:40px}}
`;
function style(rootSel, win = false) {
  const id = `cca-lv-${rootSel.replace(/\W/g, "")}`;
  if (document.getElementById(id)) return;
  const st = document.createElement("style");
  st.id = id; st.textContent = ((win ? WINDOW : "") + CSS).replaceAll("ROOT", rootSel);
  document.head.appendChild(st);
}

async function pdfPage(doc, n, width) {
  const page = await doc.getPage(n), v = page.getViewport({ scale: 1 }), s = Math.min(width / v.width, 4096 / Math.max(v.width, v.height));
  const vp = page.getViewport({ scale: s }), cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.round(vp.width)); cv.height = Math.max(1, Math.round(vp.height));
  await page.render({ canvasContext: cv.getContext("2d"), viewport: vp, background: "#fff" }).promise;
  page.cleanup();
  return cv;
}
// Opens a PDF file for showing. Returns null when a page holds huge pictures (posters such as A0 at 600 dpi): pdf.js unpacks all of them at once and the browser can run out of memory
const HUGE = 150e6;
async function showPdf(it) {
  const r = await fetch(it.src, { credentials: "same-origin" });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const data = new Uint8Array(await r.arrayBuffer()), t = new TextDecoder("latin1").decode(data);
  let px = 0;
  for (let p = t.indexOf("/Image"); p >= 0; p = t.indexOf("/Image", p + 6)) {
    const a = t.lastIndexOf("<<", p), b = t.indexOf("stream", p), d = a >= 0 && b > 0 && b - a < 2000 ? t.slice(a, b) : "";
    px += Number(/\/Width\s+(\d+)/.exec(d)?.[1] || 0) * Number(/\/Height\s+(\d+)/.exec(d)?.[1] || 0);
  }
  const doc = await openPdf({ data });
  if (px / doc.numPages > HUGE) { doc.destroy(); return null; }
  return doc;
}
const small = (src, w, h) => { const k = Math.min(1, 256 / Math.max(w, h)), c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); c.getContext("2d").drawImage(src, 0, 0, c.width, c.height); return c; };
async function videoFrame(src) {
  const v = document.createElement("video");
  v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = src;
  try {
    await new Promise((ok, ng) => { v.onloadeddata = ok; v.onerror = () => ng(new Error("video")); setTimeout(() => ng(new Error("timeout")), 20000); });
    await new Promise((ok) => { v.onseeked = ok; setTimeout(ok, 4000); v.currentTime = Math.min(0.1, (v.duration || 1) / 2); });
    return small(v, v.videoWidth, v.videoHeight);
  } finally { v.removeAttribute("src"); v.load(); }
}
// small pictures of PDF files and videos: made one by one in this browser when they come into view, then kept on the server
const made = new Map();
let chain = Promise.resolve();
function makeThumb(it, alive) {
  const k = `${it.type}|${it.name}|${it.mtime}`;
  if (made.has(k)) return Promise.resolve(made.get(k));
  const run = chain.then(async () => {
    if (made.has(k)) return made.get(k);
    if (!alive()) return "";
    let cv = null, doc = null;
    try {
      if (it.kind === "pdf") { doc = await showPdf(it); if (!doc) throw new Error("large"); const p = await pdfPage(doc, 1, 256); cv = small(p, p.width, p.height); } else cv = await videoFrame(it.src);
      const b = await new Promise((ok) => cv.toBlob(ok, "image/png"));
      const u = URL.createObjectURL(b);
      made.set(k, u);
      const fd = new FormData();
      fd.append("image", b, "thumb.png"); fd.append("type", it.type); fd.append("name", it.name); fd.append("v", String(it.mtime || 0));
      if (it.mtime) api.fetchApi("/cca_editor/library/thumb", { method: "POST", body: fd }).catch(() => {});
      return u;
    } catch { made.set(k, ""); return ""; } finally { doc?.destroy(); }
  });
  chain = run.catch(() => {});
  return run;
}

// Opens one file over the page: pictures, videos, sounds and PDF files are shown. Other files can only be downloaded.
function openViewer(root, list, at, say) {
  const m = document.createElement("div");
  m.className = "lvbox"; m.tabIndex = -1;
  m.innerHTML = `<div class="top"><b></b><small></small><button type="button" data-v="prev">‹ ${esc(T("前のファイル"))}</button><button type="button" data-v="next">${esc(T("次のファイル"))} ›</button><button type="button" data-v="close">${esc(T("閉じる"))}</button></div><div class="body"></div>`;
  root.appendChild(m);
  const q = (s) => m.querySelector(s), body = q(".body");
  let turn = 0, doc = null, io = null;
  const stop = () => { turn++; io?.disconnect(); io = null; doc?.destroy(); doc = null; body.innerHTML = ""; };
  const text = (t) => { body.innerHTML = `<div class="say">${esc(t)}</div>`; };
  const elsewhere = (it, msg, tab = false) => {
    body.innerHTML = `<div class="say">${esc(T(msg))}<div style="margin-top:10px;display:flex;gap:16px;justify-content:center">${tab ? `<a target="_blank" rel="noopener" href="${esc(it.src)}">${esc(T("別のタブで開く"))}</a>` : ""}<a download="${esc(it.name)}" href="${esc(it.src)}">⬇ ${esc(T("ダウンロード"))}</a></div></div>`;
  };
  const show = async () => {
    stop();
    const it = list[at], my = turn;
    q("b").textContent = it.name;
    q("small").textContent = [timeText(it.mtime), sizeText(it.size)].filter(Boolean).join(" ・ ");
    q('[data-v="prev"]').disabled = at <= 0; q('[data-v="next"]').disabled = at >= list.length - 1;
    if (it.kind === "image") { body.innerHTML = `<img alt="" src="${esc(it.src)}">`; body.firstChild.onerror = () => text(T("表示できませんでした")); return; }
    if (it.kind === "video" || it.kind === "audio") { body.innerHTML = `<${it.kind} controls playsinline autoplay src="${esc(it.src)}"></${it.kind}>`; body.firstChild.onerror = () => text(T("このブラウザでは再生できない形式です")); return; }
    if (it.kind === "pdf") {
      text(T("読み込み中です"));
      try {
        const d = await showPdf(it);
        if (my !== turn) { d?.destroy(); return; }
        if (!d) { elsewhere(it, "とても大きい絵が入っている PDF です。ここで開くとメモリが足りなくなることがあるので、別のタブで開いてください。", true); return; }
        doc = d; body.innerHTML = "";
        // each page is drawn when it comes near the screen, and dropped again when it is far away
        const w = Math.min(1100, body.clientWidth - 20), dpr = Math.min(2, window.devicePixelRatio || 1), first = (await doc.getPage(1)).getViewport({ scale: 1 });
        if (my !== turn) return;
        io = new IntersectionObserver((es) => es.forEach(async (e) => {
          const box = e.target, n = Number(box.dataset.p);
          if (!e.isIntersecting) { box.innerHTML = ""; box.dataset.on = ""; return; }
          if (box.dataset.on) return;
          box.dataset.on = "1";
          try {
            const cv = await pdfPage(d, n, w * dpr);
            if (my !== turn || !box.dataset.on) return;
            box.style.height = `${w * cv.height / cv.width}px`; cv.style.width = "100%"; box.replaceChildren(cv);
          } catch { box.dataset.on = ""; }
        }), { root: body, rootMargin: "1200px 0px" });
        for (let n = 1; n <= doc.numPages; n++) {
          const box = document.createElement("div");
          box.dataset.p = n; box.style.cssText = `flex:none;width:${w}px;height:${w * first.height / first.width}px;background:#fff`;
          body.append(box); io.observe(box);
        }
      } catch (e) { if (my === turn) text(`${T("表示できませんでした")}: ${e.message}`); }
      return;
    }
    elsewhere(it, "この形式は、ここでは表示できません。");
  };
  const close = () => { stop(); m.remove(); removeEventListener("keydown", key, true); };
  const go = (d) => { const n = at + d; if (n >= 0 && n < list.length) { at = n; show(); } };
  const key = (e) => {
    if (e.key === "Escape") close(); else if (e.key === "ArrowLeft" && !/^(VIDEO|AUDIO)$/.test(e.target.tagName)) go(-1); else if (e.key === "ArrowRight" && !/^(VIDEO|AUDIO)$/.test(e.target.tagName)) go(1); else return;
    e.preventDefault(); e.stopImmediatePropagation();
  };
  addEventListener("keydown", key, true);
  m.onclick = (e) => { const b = e.target.closest("[data-v]"); if (b) { if (b.dataset.v === "close") close(); else go(b.dataset.v === "next" ? 1 : -1); } };
  show(); m.focus();
}

// box: where the list is put. root: the selector of the window it is in (for the styles).
// mini: for narrow places. drag(it): the value given to the picture while it is dragged.
// load(): returns the files. pick(it): when given, a click chooses the file instead of opening it. actions: [[key, label]], onAction(key, it)
export function libraryView(box, { root, load, pick = null, drag = null, mini = false, actions = [], onAction = null, empty = "まだありません。" }) {
  style(root);
  const S = { q: "", place: "", kind: "", ext: "", sort: "new", from: "", to: "", page: 1, cal: false, month: null };
  const per = mini ? 24 : PER_PAGE;
  let all = [], shown = [], io = null;
  box.innerHTML = `<div class="lv${mini ? " mini" : ""}"><div class="lvbar"><input type="search" data-l="q" placeholder="${esc(T("ファイル名で検索"))}" aria-label="${esc(T("ファイル名で検索"))}">
    <select data-l="place" title="${esc(T("場所"))}"></select><select data-l="kind" title="${esc(T("種類"))}"></select><select data-l="ext" title="${esc(T("形式"))}"></select>
    <button type="button" data-l="date" aria-expanded="false"></button><select data-l="sort" title="${esc(T("並び順"))}">${SORTS.map(([v, l]) => `<option value="${v}">${esc(T(l))}</option>`).join("")}</select></div>
    <div class="lvcal" hidden></div><div class="lvinfo"></div><div class="lvlist"></div><div class="lvpage"></div></div>`;
  const q = (s) => box.querySelector(s), f = (k) => q(`[data-l="${k}"]`), list = q(".lvlist");
  const word = () => S.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  // the files that match every filter except the ones named in "but" (the counts shown beside the choices)
  const match = (...but) => {
    const w = but.includes("q") ? [] : word();
    return all.filter((it) => (!w.length || w.every((x) => it.name.toLowerCase().includes(x)))
      && (but.includes("place") || !S.place || it.type === S.place) && (but.includes("kind") || !S.kind || it.kind === S.kind)
      && (but.includes("ext") || !S.ext || it.ext === S.ext) && (but.includes("date") || !S.from || (it.day && it.day >= S.from && it.day <= S.to)));
  };
  const count = (L, k) => { const m = new Map(); for (const it of L) m.set(it[k], (m.get(it[k]) || 0) + 1); return m; };
  const fill = (el, head, rows, now) => {
    const h = `<option value="">${esc(head)}</option>` + rows.map(([v, l, n]) => `<option value="${esc(v)}">${esc(l)} (${n})</option>`).join("");
    if (el._h !== h) { el.innerHTML = h; el._h = h; }
    el.value = now;
  };
  const days = () => count(match("date"), "day");
  function bar() {
    const p = count(match("place"), "type"), k = count(match("kind", "ext"), "kind"), x = count(match("ext"), "ext");
    fill(f("place"), T("すべての場所"), PLACES.map(([v, l]) => [v, T(l), p.get(v) || 0]), S.place);
    fill(f("kind"), T("すべての種類"), KINDS.filter(([v]) => k.get(v) || S.kind === v).map(([v, l]) => [v, T(l), k.get(v) || 0]), S.kind);
    const one = new Set(all.map((it) => it.kind)).size < 2;
    (f("kind").closest(".cca-select-wrap") || f("kind")).style.display = f("kind").style.display = one ? "none" : "";
    fill(f("ext"), T("すべての形式"), [...new Set([...x.keys(), ...(S.ext ? [S.ext] : [])])].filter(Boolean).sort().map((v) => [v, v.toUpperCase(), x.get(v) || 0]), S.ext);
    f("date").textContent = `📅 ${S.from ? rangeText() : T("すべての日")}`;
    f("date").setAttribute("aria-expanded", String(S.cal));
    f("date").classList.toggle("pri", !!S.from);
  }
  const rangeText = () => (S.from === S.to ? shortDay(S.from) : `${shortDay(S.from)} 〜 ${shortDay(S.to)}`);
  function calendar() {
    const c = q(".lvcal");
    c.hidden = !S.cal;
    if (!S.cal) return;
    const D = days(), keys = [...D.keys()].filter(Boolean).sort();
    if (!S.month) { const k = S.to || keys[keys.length - 1] || keyOf(new Date()); S.month = k.slice(0, 7); }
    const [y, mo] = S.month.split("-").map(Number), M = new Map();
    for (const k of keys) M.set(k.slice(0, 7), (M.get(k.slice(0, 7)) || 0) + D.get(k));
    const months = [...new Set([...M.keys(), S.month])].sort().reverse();
    const first = new Date(y, mo - 1, 1).getDay(), last = new Date(y, mo, 0).getDate(), wd = fmt({ weekday: "short" }), today = keyOf(new Date());
    let h = `<div class="hd"><button type="button" data-m="-1" title="${esc(T("前の月"))}">‹</button><select data-m="sel" title="${esc(T("月"))}">${months.map((k) => `<option value="${k}" ${k === S.month ? "selected" : ""}>${esc(monthText(+k.slice(0, 4), +k.slice(5) - 1))} (${M.get(k) || 0})</option>`).join("")}</select><button type="button" data-m="1" title="${esc(T("次の月"))}">›</button></div><div class="g">`;
    for (let i = 0; i < 7; i++) h += `<span>${esc(wd.format(new Date(2023, 0, 1 + i)))}</span>`;
    for (let i = 0; i < first; i++) h += "<span></span>";
    for (let d = 1; d <= last; d++) {
      const k = `${S.month}-${pad(d)}`, n = D.get(k) || 0, on = S.from && k >= S.from && k <= S.to;
      h += `<button type="button" data-d="${k}" class="${n ? (on ? "has pri" : "has") : on ? "in" : ""}" ${n ? "" : "disabled"} ${k === today ? 'aria-current="date"' : ""} title="${esc(n ? `${dayText(k)}: ${T("{0} 件", n)}` : dayText(k))}">${d}<i>${n || "&nbsp;"}</i></button>`;
    }
    h += `</div><div class="q"><button type="button" data-r="0">${esc(T("今日"))}</button><button type="button" data-r="6">${esc(T("7 日間"))}</button><button type="button" data-r="29">${esc(T("30 日間"))}</button><button type="button" data-r="all">${esc(T("すべての日"))}</button></div>
      <div class="note">${esc(T("数字は、その日のファイルの数です。日を押すとその日だけ、続けて別の日を押すと、その間の日を全部表示します。"))}</div>`;
    c.innerHTML = h;
  }
  function info(n) {
    const b = [];
    if (S.q.trim()) b.push(["q", `🔍 ${S.q.trim()}`]);
    if (S.place) b.push(["place", T(PLACES.find((x) => x[0] === S.place)[1])]);
    if (S.kind) b.push(["kind", T(KINDS.find((x) => x[0] === S.kind)[1])]);
    if (S.ext) b.push(["ext", S.ext.toUpperCase()]);
    if (S.from) b.push(["date", `📅 ${rangeText()}`]);
    q(".lvinfo").innerHTML = all.length ? `<span>${esc(b.length ? T("{0} 件(全部で {1} 件)", n, all.length) : T("{0} 件", n))}</span>${b.map(([k, l]) => `<button type="button" data-off="${k}" title="${esc(T("この条件を外す"))}">${esc(l)} ✕</button>`).join("")}${b.length > 1 ? `<button type="button" data-off="all">${esc(T("条件を全部外す"))}</button>` : ""}` : "";
  }
  const card = (it, i) => `<div class="it" data-i="${i}"><div role="button" tabindex="0" class="th${it.kind === "image" ? " im" : ""}" title="${esc(it.name)}">${it.kind === "image" || it.hasThumb ? `<img loading="lazy" decoding="async" alt="" ${drag ? `draggable="true" data-v="${esc(drag(it))}"` : ""} src="${esc(it.thumb)}">` : ICON[it.kind]}</div>
    <div class="nm" title="${esc(it.name)}">${esc(it.name)}</div><small>${esc([it.ext.toUpperCase(), sizeText(it.size)].filter(Boolean).join(" ・ "))}</small>${actions.length ? `<div class="row">${actions.map(([k, l]) => `<button type="button" data-a="${k}">${esc(T(l))}</button>`).join("")}</div>` : ""}</div>`;
  function pages(n) {
    const P = Math.max(1, Math.ceil(n / per)), el = q(".lvpage");
    if (P < 2) { el.innerHTML = ""; return; }
    const near = [...new Set([1, P, ...[-2, -1, 0, 1, 2].map((d) => S.page + d)])].filter((x) => x >= 1 && x <= P).sort((a, b) => a - b);
    let h = `<button type="button" data-g="${S.page - 1}" ${S.page < 2 ? "disabled" : ""}>‹ ${esc(T("前のページ"))}</button>`;
    near.forEach((x, i) => { if (i && x - near[i - 1] > 1) h += "<span>…</span>"; h += `<button type="button" data-g="${x}" class="${x === S.page ? "pri" : ""}" ${x === S.page ? 'aria-current="page"' : ""}>${x}</button>`; });
    el.innerHTML = `${h}<button type="button" data-g="${S.page + 1}" ${S.page >= P ? "disabled" : ""}>${esc(T("次のページ"))} ›</button>`;
  }
  function draw() {
    bar(); calendar();
    const by = { new: (a, b) => (b.mtime || 0) - (a.mtime || 0), old: (a, b) => (a.mtime || 0) - (b.mtime || 0), name: (a, b) => a.name.localeCompare(b.name, lang() || "ja", { numeric: true }), big: (a, b) => (b.size || 0) - (a.size || 0) }[S.sort];
    shown = match().sort(by);
    S.page = Math.min(Math.max(1, S.page), Math.max(1, Math.ceil(shown.length / per)));
    info(shown.length); pages(shown.length);
    io?.disconnect();
    if (!shown.length) { list.innerHTML = `<div class="note lvnone">${esc(T(all.length ? "一致するものがありません" : empty))}</div>`; return; }
    const a = (S.page - 1) * per, L = shown.slice(a, a + per), group = S.sort === "new" || S.sort === "old";
    let h = "", day = null;
    L.forEach((it, n) => {
      if (group ? it.day !== day : !n) { h += `${n ? "</div>" : ""}${group ? `<div class="lvday">${esc(it.day ? dayText(it.day) : T("日付なし"))}</div>` : ""}<div class="lvgrid">`; day = it.day; }
      h += card(it, a + n);
    });
    list.innerHTML = `${h}</div>`;
    io = new IntersectionObserver((es) => es.forEach(async (e) => {
      if (!e.isIntersecting) return;
      io.unobserve(e.target);
      const el = e.target, it = shown[+el.dataset.i], u = await makeThumb(it, () => el.isConnected);
      if (u) { it.hasThumb = true; it.thumb = u; if (el.isConnected) el.querySelector(".th").innerHTML = `<img alt="" src="${u}">`; }
    }), { rootMargin: "200px 0px" });
    for (const el of list.querySelectorAll(".it")) { const it = shown[+el.dataset.i]; if (!it.hasThumb && (it.kind === "pdf" || (it.kind === "video" && it.type === "input")) && (it.size || 0) <= 104857600) io.observe(el); }
  }
  const reset = (k) => { if (k === "q" || k === "all") { S.q = ""; f("q").value = ""; } for (const x of ["place", "kind", "ext"]) if (k === x || k === "all") S[x] = ""; if (k === "date" || k === "all") S.from = S.to = ""; };
  let wait = 0;
  f("q").oninput = (e) => { clearTimeout(wait); wait = setTimeout(() => { S.q = e.target.value; S.page = 1; draw(); }, 200); };
  for (const k of ["place", "kind", "ext", "sort"]) f(k).onchange = (e) => { S[k] = e.target.value || (k === "sort" ? "new" : ""); if (k === "kind") S.ext = ""; S.page = 1; draw(); };
  f("date").onclick = () => { S.cal = !S.cal; S.month = null; draw(); };
  q(".lvcal").onchange = (e) => { if (e.target.dataset.m === "sel") { S.month = e.target.value; calendar(); } };
  q(".lvcal").onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.m) { const [y, m] = S.month.split("-").map(Number), d = new Date(y, m - 1 + Number(b.dataset.m), 1); S.month = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; calendar(); return; }
    if (b.dataset.d) {
      const k = b.dataset.d;
      if (S.from && S.from === S.to && k !== S.from) { if (k < S.from) S.from = k; else S.to = k; } else S.from = S.to = k;
    } else if (b.dataset.r === "all") S.from = S.to = "";
    else { const t = new Date(), a = new Date(t.getFullYear(), t.getMonth(), t.getDate() - Number(b.dataset.r)); S.from = keyOf(a); S.to = keyOf(t); S.month = S.to.slice(0, 7); }
    S.page = 1; draw();
  };
  q(".lvinfo").onclick = (e) => { const b = e.target.closest("[data-off]"); if (b) { reset(b.dataset.off); S.page = 1; draw(); } };
  q(".lvpage").onclick = (e) => { const b = e.target.closest("[data-g]"); if (b) { S.page = +b.dataset.g; draw(); q(".lvbar").scrollIntoView({ block: "start" }); } };
  list.onclick = (e) => {
    const el = e.target.closest(".it"), b = e.target.closest("button,.th");
    if (!el || !b) return;
    const i = +el.dataset.i;
    if (b.dataset.a) onAction?.(b.dataset.a, shown[i], b); else if (pick) pick(shown[i], el); else openViewer(document.querySelector(root), shown, i);
  };
  list.onkeydown = (e) => { if ((e.key === "Enter" || e.key === " ") && e.target.classList.contains("th")) { e.preventDefault(); e.target.click(); } };
  return {
    async reload() {
      if (!all.length) list.innerHTML = `<div class="note lvnone">${esc(T("読み込み中です"))}</div>`;
      try { all = (await load()).map((it) => ({ ...it, day: it.mtime ? keyOf(new Date(it.mtime * 1000)) : "" })); draw(); }
      catch (e) { list.innerHTML = `<div class="note lvnone">${esc(T("ライブラリを読み込めませんでした"))}: ${esc(e.message)}</div>`; }
    },
  };
}

// keys pressed in the window below do not reach the shortcuts of the editor behind it
window.addEventListener("keydown", (e) => {
  const m = document.querySelector("#cca-vpick.open"), t = e.target;
  if (!m || document.querySelector(".cca-askclose")) return;
  if (t.closest?.(".cca-select-button, .cca-select-menu") && ["ArrowUp", "ArrowDown", "Enter", " ", "Escape", "Home", "End"].includes(e.key)) return;
  e.stopImmediatePropagation();
  if (e.key === "Escape") { e.preventDefault(); m._close?.(); } else if ((e.key === "Enter" || e.key === " ") && t.classList?.contains("th")) { e.preventDefault(); t.click(); }
}, true);

// The window for choosing a file from the library. fits(it): which files are listed. fromDevice(): adds a button to choose from this device.
// Returns the chosen file of the library ({ it }), files of the device ({ files }), or null.
export function pickFromLibrary({ title, fits, fromDevice = null, open = null, notify = () => {} }) {
  return new Promise((resolve) => {
    const root = "#cca-vpick";
    style(root, true);
    let m = document.querySelector(root);
    if (!m) { m = document.createElement("div"); m.id = "cca-vpick"; document.body.appendChild(m); }
    m.innerHTML = `<div class="pb"><div class="ph2"><b>${esc(T(title))}</b><button type="button" data-rf>${esc(T("更新"))}</button>${fromDevice ? `<button type="button" data-up class="pri">${esc(T("端末から選択"))}</button>` : ""}<button type="button" data-x>${esc(T("閉じる"))}</button></div>
      <div class="ph3">${esc(T("ライブラリから選ぶ"))}</div><div data-ls style="padding:8px 12px 14px;overflow:auto;flex:1;min-height:0"></div></div>`;
    const q = (s) => m.querySelector(s);
    let busy = false;
    const done = (v) => { m.classList.remove("open"); m.onclick = null; m.innerHTML = ""; resolve(v); };
    const view = libraryView(q("[data-ls]"), {
      root, empty: fromDevice ? "ライブラリには、まだありません。「端末から選択」で入れると、ここに並びます。" : "まだありません。",
      load: async () => (await api.library.list()).filter(fits),
      pick: async (it, el) => {
        if (busy) return;
        busy = true; el.classList.add("on");
        try { done({ it, file: open ? await open(it) : null }); } catch (err) { notify(`${T("挿入できませんでした")}: ${err.message}`, "error"); } finally { busy = false; el.classList.remove("on"); }
      },
    });
    q("[data-rf]").onclick = () => view.reload(); q("[data-x]").onclick = () => done(null);
    if (fromDevice) q("[data-up]").onclick = async () => { const f = await fromDevice(); if (f.length) done({ files: f }); };
    m.onclick = (e) => { if (e.target === m) done(null); };
    m._close = () => done(null);
    m.classList.add("open"); view.reload();
  });
}

// Lists of library pictures in the editors ("name [output]", "name [input]"): opens the window above instead of a long list
const valueOf = (it) => `${it.name} [${it.type}]`;
export const isPicture = (it) => it.kind === "image" && it.ext !== "svg";
export const pictureGrid = (box) => libraryView(box, { root: "#cca-imged", mini: true, pick: () => {}, drag: valueOf, load: async () => (await api.library.list()).filter(isPicture) });
export function libraryForSelects() {
  if (!api.library) return;
  const find = (t) => { const s = t?.matches?.("select") ? t : t?.closest?.(".cca-select-wrap")?.querySelector("select"); return s && !s.disabled && / \[(input|output)\]$/.test(s.options[1]?.value || "") ? s : null; };
  const on = async (e) => {
    if (e.type === "keydown" && !["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) return;
    const s = find(e.target);
    if (!s) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.type === "mousedown" && !e.target.matches("select")) return;
    if (document.querySelector("#cca-vpick.open")) return;
    const r = await pickFromLibrary({ title: "画像を選ぶ", fits: isPicture });
    if (!r?.it) return;
    const v = valueOf(r.it);
    if (![...s.options].some((o) => o.value === v)) s.add(new Option(v, v));
    s.value = v;
    s.dispatchEvent(new Event("input", { bubbles: true })); s.dispatchEvent(new Event("change", { bubbles: true }));
  };
  for (const t of ["mousedown", "click", "keydown"]) window.addEventListener(t, on, true);
}

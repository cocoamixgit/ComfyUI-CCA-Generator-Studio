// Books: PDF (drawn by pdf.js, Mozilla, Apache License 2.0; third_party/pdfjs), EPUB and CBZ (served from the zip by the viewer).
// A book is shown like a folder of pages, and can be read in the book view (page turning, spreads, binding direction).
import { $, esc, T, jget, fileUrl, thumbUrl, setting, saveSetting, dialog, toast, clamp } from "./vw_util.js";

// ---------------------------------------------------------------- PDF
const LIB = "/cca_generator/third_party/pdfjs/";
let libP = null;
async function loadPdfLib() {
  let m;
  try { m = await import(LIB + "pdf.min.mjs"); }
  catch {
    // a broken copy in the browser's cache, or a failed transfer: ask once more past the cache, then say what the server answered
    try { m = await import(`${LIB}pdf.min.mjs?r=${Date.now()}`); }
    catch (e2) {
      let why = e2?.message || "";
      try { const r = await fetch(LIB + "pdf.min.mjs", { cache: "no-store" }); why = `HTTP ${r.status} ${r.headers.get("content-type") || ""}`.trim(); } catch (e3) { why = e3?.message || why; }
      throw new Error(T("PDF を表示する部品(pdf.js)を読み込めませんでした({0})。CCA Generator のフォルダの third_party/pdfjs に pdf.min.mjs があるか確かめ、無いときは CCA Generator の zip を入れ直してください。", why));
    }
  }
  m.GlobalWorkerOptions.workerSrc = LIB + "pdf.worker.min.mjs";
  return m;
}
// a failure is not kept: the next PDF tries again (before, one failure broke PDF until the page was reloaded)
const pdfLib = () => (libP ||= loadPdfLib().catch((e) => { libP = null; throw e; }));
const docs = new Map();
export function pdfDoc(path) {
  let p = docs.get(path);
  if (!p) {
    p = pdfLib().then((m) => m.getDocument({ url: fileUrl(path), cMapUrl: LIB + "cmaps/", cMapPacked: true, standardFontDataUrl: LIB + "standard_fonts/", isEvalSupported: false }).promise);
    p.catch(() => docs.delete(path));
    docs.set(path, p);
    while (docs.size > 6) { const [k, old] = docs.entries().next().value; docs.delete(k); old.then((d) => d.destroy()).catch(() => { }); }
  }
  return p;
}

// two pages are drawn at a time; the pages of the book view go before the small pictures of the list
let running = 0;
const waiting = [];
function queued(fn, urgent) {
  return new Promise((res, rej) => { waiting[urgent ? "unshift" : "push"]({ fn, res, rej }); pump(); });
}
function pump() {
  while (running < 2 && waiting.length) {
    const j = waiting.shift();
    running++;
    j.fn().then(j.res, j.rej).finally(() => { running--; pump(); });
  }
}

const urls = new Map(); // drawn pages: key -> Promise<object URL> (the oldest are released)
export function pdfPageUrl(path, n, side, urgent = false) {
  side = clamp(Math.ceil(side / 128) * 128, 128, 4096);
  const key = `${path}|${n}|${side}`;
  let p = urls.get(key);
  if (p) { urls.delete(key); urls.set(key, p); return p; }
  p = queued(async () => {
    const doc = await pdfDoc(path);
    const page = await doc.getPage(n);
    const v1 = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: side / Math.max(v1.width, v1.height) });
    const cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.round(vp.width)); cv.height = Math.max(1, Math.round(vp.height));
    await page.render({ canvasContext: cv.getContext("2d"), viewport: vp, background: "#ffffff" }).promise;
    page.cleanup();
    const blob = await new Promise((res) => cv.toBlob(res, "image/jpeg", 0.92));
    if (!blob) throw new Error(T("このページを表示できません"));
    return URL.createObjectURL(blob);
  }, urgent);
  p.catch(() => urls.delete(key));
  urls.set(key, p);
  while (urls.size > 90) { const [k, old] = urls.entries().next().value; urls.delete(k); old.then((u) => setTimeout(() => URL.revokeObjectURL(u), 4000)).catch(() => { }); }
  return p;
}

// ---------------------------------------------------------------- details and pages of a book
const infos = new Map();
export function bookInfo(path) {
  let p = infos.get(path);
  if (!p) {
    p = (async () => {
      const b = await jget(`/viewer/book/info?path=${encodeURIComponent(path)}`);
      if (b.type === "pdf") {
        const d = await pdfDoc(path);
        b.count = d.numPages;
        try { const md = await d.getMetadata(); b.title = String(md?.info?.Title || ""); b.author = String(md?.info?.Author || ""); } catch { /* no details */ }
        try { const vp = await d.getViewerPreferences?.(); if (vp?.Direction === "R2L") b.dir = "rtl"; } catch { /* no preference */ }
      } else b.count = (b.pages || b.items || []).length;
      return b;
    })();
    p.catch(() => infos.delete(path));
    infos.set(path, p);
  }
  return p;
}
export const isPdf = (path) => /\.pdf$/i.test(path || "");
const entryUrl = (b, e) => `/api/viewer/bookz/${b.id}/${String(e).split("/").map(encodeURIComponent).join("/")}`;
const entryThumb = (path, e, s) => `${thumbUrl(path, s)}&entry=${encodeURIComponent(e)}`;

// the items of the list for a book: pages (PDF, picture books) or chapters (EPUB with text)
export async function bookItems(path) {
  const b = await bookInfo(path);
  if (b.type === "html") return b.items.map((it, i) => ({ key: `${path}#c${i + 1}`, name: it.title || T("{0} 章", i + 1), kind: "chapter", book: path, n: i }));
  return Array.from({ length: b.count }, (_, i) => ({ key: `${path}#${i + 1}`, name: T("{0} ページ", i + 1), kind: "page", book: path, n: i, entry: b.pages ? b.pages[i] : "" }));
}
// a small picture of a page (zip books: an address; PDF: drawn later by lazyPages)
export const pageThumb = (x, s) => (x.entry ? entryThumb(x.book, x.entry, s) : "");
export async function pageUrl(x, side, urgent = false) {
  const b = await bookInfo(x.book);
  if (b.type === "pdf") return pdfPageUrl(x.book, x.n + 1, side, urgent);
  return entryUrl(b, b.pages[x.n]);
}
export const coverUrl = (path, side) => (isPdf(path) ? pdfPageUrl(path, 1, side) : Promise.resolve(thumbUrl(path, side)));

// PDF pictures in the list are drawn when they come into view
export function lazyPages(box) {
  const io = new IntersectionObserver((ents) => {
    for (const e of ents) {
      if (!e.isIntersecting) continue;
      io.unobserve(e.target);
      const im = e.target.querySelector("img[data-pdf]");
      if (!im) continue;
      const side = +im.dataset.side || 256;
      pdfPageUrl(im.dataset.pdf, +im.dataset.page || 1, side).then((u) => { im.src = u; }, () => im.dispatchEvent(new Event("error")));
    }
  }, { root: box, rootMargin: "300px" });
  for (const im of box.querySelectorAll("img[data-pdf]")) io.observe(im.parentElement);
}

// ---------------------------------------------------------------- the book view
const BOOK_DEF = { view: "auto", cover: true, click: "auto", wheel: true, bg: "#1b1b1b", paper: "white", size: 100, bindUnknown: "ltr" };
export const bookCfg = () => ({ ...BOOK_DEF, ...setting("book", {}) });
const PAPER = { white: ["#ffffff", "#1a1a1a"], sepia: ["#f4ecd8", "#3b2f20"], dark: ["#1d1f23", "#d9dde3"] };
const VIEWS = [["auto", "自動(横長の画面は見開き)"], ["spread", "見開き"], ["single", "1 ページずつ"]];
const BINDS = [["auto", "本の設定に従う"], ["rtl", "右綴じ(右から左へ読む)"], ["ltr", "左綴じ(左から右へ読む)"]];
const UNKNOWN = [["ltr", "左綴じ(左から右へ読む)"], ["rtl", "右綴じ(右から左へ読む)"]];
const CLICKS = [["auto", "綴じ方向に合わせる"], ["right", "右半分で次へ"], ["left", "左半分で次へ"]];
const PAPERS = [["white", "白"], ["sepia", "セピア"], ["dark", "黒"]];

const posOf = (path) => setting("bookPos", {})[path] || {};
function savePos(path, patch) {
  const all = { ...setting("bookPos", {}) };
  const v = { ...(all[path] || {}), ...patch };
  delete all[path];
  all[path] = v;
  const ks = Object.keys(all);
  for (const k of ks.slice(0, Math.max(0, ks.length - 300))) delete all[k];
  saveSetting("bookPos", all);
}

function bookCss() {
  if (document.getElementById("cca-vw-book-style")) return;
  const st = document.createElement("style");
  st.id = "cca-vw-book-style";
  st.textContent = `
[data-vwbook]{position:fixed;inset:0;z-index:2700;background:var(--bk,#1b1b1b);overflow:hidden;color:#e4e7eb;font:14px system-ui,sans-serif;outline:none;user-select:none}
[data-vwbook].idle{cursor:none}
[data-vwbook] .pg{position:absolute;inset:0;display:flex}
[data-vwbook] .slot{flex:1;min-width:0;height:100%;display:flex;align-items:center;justify-content:center}
[data-vwbook] .slot.l{justify-content:flex-end}
[data-vwbook] .slot.r{justify-content:flex-start}
[data-vwbook] .slot img{display:block;max-width:100%;max-height:100%;object-fit:contain}
[data-vwbook] .slot .err{padding:20px;text-align:center}
[data-vwbook] iframe.tx{position:absolute;inset:0;width:100%;height:100%;border:0;background:#ffffff}
[data-vwbook] .hit{position:absolute;inset:0;z-index:2}
[data-vwbook] .hud{position:absolute;left:50%;transform:translateX(-50%);z-index:4;display:flex;gap:6px;align-items:center;padding:6px;border-radius:10px;background:#000000c0;transition:opacity .3s}
[data-vwbook] .hud.top{top:12px;max-width:calc(100% - 24px)}
[data-vwbook] .hud.bot{bottom:12px;width:min(760px,calc(100% - 24px))}
[data-vwbook].rtl .hud.bot{flex-direction:row-reverse}
[data-vwbook].idle .hud{opacity:0;pointer-events:none}
[data-vwbook] .hud button{background:#20252e;color:#e4e7eb;border:1px solid #3a4250;border-radius:6px;padding:4px 10px;cursor:pointer;font:inherit}
[data-vwbook] .hud .ti{max-width:36vw;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:0 6px;color:#ffffff}
[data-vwbook] .hud .no{white-space:nowrap;color:#e4e7eb;padding:0 6px;font-variant-numeric:tabular-nums}
[data-vwbook] .hud .sl{flex:1;min-width:0}
`;
  document.head.appendChild(st);
}

let cur = null;
export function bookOpen() { return !!cur; }

export async function openBook(path, { page = null, chapter = null, onClose = null } = {}) {
  cur?.close();
  let b;
  try { b = await bookInfo(path); } catch (e) { toast(e.message || String(e), "error"); return; }
  if (!b.count) { toast("表示できるページがありません"); return; }
  bookCss();
  const el = document.createElement("div");
  el.id = "cca-vw-book";
  el.dataset.vwbook = "1";
  el.dataset.noTheme = "1"; // its own fixed look, like the slideshow
  el.tabIndex = -1;
  el.innerHTML = `<div class="pg"></div><iframe class="tx" sandbox="allow-same-origin" hidden></iframe><div class="hit"></div>
    <div class="hud top"><b class="ti"></b><span class="no"></span><button data-b="set" title="本の表示の設定">⚙</button><button data-b="fs" title="全画面とウィンドウを切り替える(F)">⛶</button><button data-b="x" title="閉じる(Esc)">✕</button></div>
    <div class="hud bot"><button data-b="first" title="最初へ(Home)"></button><input type="range" class="sl" min="0" value="0" title="ページ"><button data-b="last" title="最後へ(End)"></button></div>`;
  document.body.appendChild(el);
  const saved = posOf(path);
  const s = { el, path, b, page: 0, k: 0, c: 0, p: 0, pages: 1, step: 1, vert: false, tok: 0, onClose };
  cur = s;
  $(".ti", el).textContent = b.title || b.name || path.split(/[\\/]/).pop();
  if (b.type === "html") {
    s.c = clamp(chapter ?? saved.c ?? 0, 0, b.items.length - 1);
    s.p = chapter != null ? 0 : (saved.p || 0);
  } else s.page = clamp(page ?? saved.page ?? 0, 0, b.count - 1);

  s.close = () => {
    s.tok++;
    removeEventListener("keydown", s.key, true);
    s.ro?.disconnect();
    clearTimeout(s.idle); clearTimeout(s.saveT); clearTimeout(s.reT);
    writePos(s);
    if (document.fullscreenElement === el) document.exitFullscreen().catch(() => { });
    el.remove();
    if (cur === s) cur = null;
    s.onClose?.(s);
  };
  el.addEventListener("click", (e) => {
    const k = e.target.closest("[data-b]")?.dataset.b;
    if (k === "x") s.close();
    else if (k === "fs") toggleFs(el);
    else if (k === "set") bookSettings(s);
    else if (k === "first") jump(s, 0);
    else if (k === "last") jump(s, Infinity);
  });
  $(".sl", el).addEventListener("input", (e) => {
    const v = +e.target.value;
    if (b.type === "html") { if (v !== s.c) loadChapter(s, v, 0); } else { s.page = (spreads(s)[v] || [0])[0]; showPaged(s); }
  });
  $(".hit", el).addEventListener("click", (e) => hitClick(s, e));
  let wheelAt = 0;
  el.addEventListener("wheel", (e) => {
    if (!bookCfg().wheel || e.target.closest(".hud")) return;
    e.preventDefault();
    const now = performance.now();
    if (now - wheelAt < 220 || Math.abs(e.deltaY) < 4) return;
    wheelAt = now;
    turn(s, e.deltaY > 0 ? 1 : -1);
  }, { passive: false });
  const wake = () => { el.classList.remove("idle"); clearTimeout(s.idle); s.idle = setTimeout(() => el.classList.add("idle"), 2500); };
  el.addEventListener("pointermove", wake);
  wake();
  s.key = (e) => {
    if (document.getElementById("cca-vw-dlg")) return;
    const rtl = isRtl(s);
    const k = e.key;
    let d = 0;
    if (k === "ArrowLeft") d = rtl ? 1 : -1;
    else if (k === "ArrowRight") d = rtl ? -1 : 1;
    else if (k === "ArrowDown" || k === "PageDown" || k === " ") d = 1;
    else if (k === "ArrowUp" || k === "PageUp" || k === "Backspace") d = -1;
    if (d) { e.preventDefault(); e.stopPropagation(); turn(s, d); return; }
    if (k === "Home") { e.preventDefault(); jump(s, 0); }
    else if (k === "End") { e.preventDefault(); jump(s, Infinity); }
    else if (k === "Escape") { e.preventDefault(); e.stopPropagation(); s.close(); }
    else if ((k === "f" || k === "F") && !e.ctrlKey && !e.metaKey) { e.preventDefault(); toggleFs(el); }
    else return;
    e.stopPropagation();
  };
  addEventListener("keydown", s.key, true);
  s.ro = new ResizeObserver(() => { clearTimeout(s.reT); s.reT = setTimeout(() => redraw(s), 150); });
  s.ro.observe(el);
  el.focus();
  applyLook(s);
  if (b.type === "html") await loadChapter(s, s.c, s.p);
  else await showPaged(s);
  return s;
}

function toggleFs(el) {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => { });
  else el.requestFullscreen?.().catch(() => { });
}
function isRtl(s) {
  const bind = posOf(s.path).bind || "auto";
  if (bind !== "auto") return bind === "rtl";
  if (s.b.dir === "rtl" || s.b.dir === "ltr") return s.b.dir === "rtl";
  return bookCfg().bindUnknown === "rtl";
}
function isSpread(s) {
  const v = bookCfg().view;
  return v === "spread" || (v === "auto" && s.el.clientWidth > s.el.clientHeight * 1.15);
}
function applyLook(s) {
  const c = bookCfg(), rtl = isRtl(s);
  s.el.style.setProperty("--bk", c.bg);
  s.el.classList.toggle("rtl", rtl);
  $("[data-b=first]", s.el).textContent = rtl ? "⇥" : "⇤";
  $("[data-b=last]", s.el).textContent = rtl ? "⇤" : "⇥";
  $(".sl", s.el).style.direction = rtl ? "rtl" : "ltr";
}
function redraw(s) {
  applyLook(s);
  if (s.b.type === "html") { const r = s.p / Math.max(1, s.pages); layoutText(s); s.p = clamp(Math.round(r * s.pages), 0, s.pages - 1); scrollText(s); }
  else showPaged(s);
}
function writePos(s) {
  if (s.b.type === "html") savePos(s.path, { c: s.c, p: s.p });
  else savePos(s.path, { page: s.page });
}
function laterPos(s) { clearTimeout(s.saveT); s.saveT = setTimeout(() => writePos(s), 800); }

// ---- books of pictures and PDF
function spreads(s) {
  const n = s.b.count, out = [];
  if (!isSpread(s)) { for (let i = 0; i < n; i++) out.push([i]); return out; }
  let i = 0;
  if (bookCfg().cover) { out.push([0]); i = 1; }
  for (; i < n; i += 2) out.push(i + 1 < n ? [i, i + 1] : [i]);
  return out;
}
async function showPaged(s) {
  const { el, b } = s;
  const sp = spreads(s);
  let k = sp.findIndex((g) => g.includes(s.page));
  if (k < 0) k = 0;
  s.k = k;
  const g = sp[k];
  s.page = g[0];
  const rtl = isRtl(s);
  const order = rtl ? [...g].reverse() : g;
  const dpr = window.devicePixelRatio || 1;
  const side = Math.min(4096, Math.ceil(Math.max(el.clientWidth / g.length, el.clientHeight) * dpr));
  const tok = ++s.tok;
  $(".no", el).textContent = g.length === 2 ? `${g[0] + 1}-${g[1] + 1} / ${b.count}` : `${g[0] + 1} / ${b.count}`;
  const sl = $(".sl", el);
  sl.max = String(Math.max(0, sp.length - 1)); sl.value = String(k);
  laterPos(s);
  const srcs = await Promise.all(order.map((i) => pageUrl({ book: s.path, n: i }, side, true).catch(() => "")));
  if (tok !== s.tok) return;
  $(".pg", el).innerHTML = order.map((i, j) => `<div class="slot ${g.length === 2 ? (j === 0 ? "l" : "r") : "c"}">${srcs[j]
    ? `<img src="${esc(srcs[j])}" alt="" draggable="false">` : `<span class="err">${esc(T("このページを表示できません"))}</span>`}</div>`).join("");
  // the next pages are made ready
  for (const i of sp[k + 1] || []) pageUrl({ book: s.path, n: i }, side).then((u) => { const im = new Image(); im.src = u; }).catch(() => { });
}

// ---- books of text (EPUB): the chapter is laid out in columns, one screen is one page
function chapterDoc(s) { return $("iframe.tx", s.el).contentDocument; }
async function loadChapter(s, c, at = 0) {
  const fr = $("iframe.tx", s.el);
  fr.hidden = false;
  s.c = c;
  const tok = ++s.tok;
  await new Promise((res) => { fr.onload = res; fr.src = entryUrl(s.b, s.b.items[c].entry); });
  if (tok !== s.tok) return;
  const doc = chapterDoc(s);
  layoutText(s);
  if (at === -1) s.p = s.pages - 1;
  else if (at && typeof at === "object" && at.anchor) s.p = pageOfAnchor(s, at.anchor);
  else s.p = clamp(+at || 0, 0, s.pages - 1);
  scrollText(s);
  // pictures and fonts can change the layout after loading
  const again = () => { if (tok !== s.tok) return; const r = s.p / Math.max(1, s.pages); layoutText(s); if (at !== -1) s.p = clamp(Math.round(r * s.pages), 0, s.pages - 1); else s.p = s.pages - 1; scrollText(s); };
  doc?.fonts?.ready.then(again).catch(() => { });
  for (const im of doc?.images || []) if (!im.complete) im.addEventListener("load", again, { once: true });
}
function layoutText(s) {
  const doc = chapterDoc(s);
  if (!doc?.documentElement) return;
  const c = bookCfg(), [bg, fg] = PAPER[c.paper] || PAPER.white;
  const W = s.el.clientWidth, H = s.el.clientHeight;
  const de = doc.documentElement, body = doc.body || de;
  let st = doc.getElementById("ccav-book-style");
  if (st) st.textContent = "";
  const wm = `${getComputedStyle(de).writingMode} ${getComputedStyle(body).writingMode}`;
  s.vert = /vertical/.test(wm);
  const padX = Math.round(clamp(W * 0.05, 16, 64)), padY = Math.round(clamp(H * 0.05, 16, 48)), gap = padX * 2;
  const cols = !s.vert && isSpread(s) ? 2 : 1;
  let css;
  if (!s.vert) {
    const colW = Math.max(80, (W - padX * 2 - gap * (cols - 1)) / cols); // not rounded: the pages must line up to the end
    css = `html{column-width:${colW}px !important;column-count:${cols} !important}`;
    s.colStep = colW + gap;
    s.cols = cols;
  } else {
    const colH = Math.max(80, H - padY * 2);
    css = `html,body{writing-mode:vertical-rl !important}html{column-width:${colH}px !important}`;
    s.colStep = colH + gap;
    s.cols = 1;
  }
  css += `html{box-sizing:border-box !important;width:${W}px !important;height:${H}px !important;margin:0 !important;padding:${padY}px ${padX}px !important;overflow:hidden !important;column-gap:${gap}px !important;column-fill:auto !important;font-size:${c.size}% !important;background:${bg} !important;color:${fg} !important}
body{margin:0 !important;padding:0 !important;background:transparent !important;color:inherit !important;max-width:none !important;max-height:none !important}
img,svg,video{max-width:100% !important;max-height:${Math.max(40, H - padY * 2)}px !important;object-fit:contain;break-inside:avoid}
a{color:inherit !important}
#ccav-pad,#ccav-pad2{break-before:column !important;block-size:1px !important;inline-size:1px !important;margin:0 !important;padding:0 !important}`;
  if (!st) { st = doc.createElement("style"); st.id = "ccav-book-style"; (doc.head || de).appendChild(st); }
  st.textContent = css;
  $("iframe.tx", s.el).style.background = bg;
  s.padX = padX; s.padY = padY;
  // the number of pages: where the end of the chapter is
  let end = doc.getElementById("ccav-end");
  if (!end) { end = doc.createElement("span"); end.id = "ccav-end"; body.appendChild(end); }
  // two more (empty) columns after the end, so that the last page can be scrolled to its full place
  if (!doc.getElementById("ccav-pad")) for (let i = 0; i < 2; i++) { const pad = doc.createElement("div"); pad.id = i ? "ccav-pad2" : "ccav-pad"; body.appendChild(pad); }
  s.pages = Math.max(1, pageAt(s, end) + 1);
  updateText(s);
}
function scroller(s) { const doc = chapterDoc(s); return doc?.scrollingElement || doc?.documentElement; }
function pageAt(s, node) {
  const se = scroller(s);
  const r = node.getBoundingClientRect();
  const col = s.vert ? Math.floor((r.top + se.scrollTop - s.padY + 1) / s.colStep) : Math.floor((r.left + se.scrollLeft - s.padX + 1) / s.colStep);
  return Math.max(0, Math.floor(Math.max(0, col) / s.cols));
}
function pageOfAnchor(s, id) {
  const n = chapterDoc(s)?.getElementById(decodeURIComponent(id));
  return n ? clamp(pageAt(s, n), 0, s.pages - 1) : 0;
}
function scrollText(s) {
  const se = scroller(s);
  if (!se) return;
  if (s.vert) { se.scrollLeft = 0; se.scrollTop = s.p * s.colStep * s.cols; } else { se.scrollTop = 0; se.scrollLeft = s.p * s.colStep * s.cols; }
  updateText(s);
}
function updateText(s) {
  const it = s.b.items[s.c];
  $(".no", s.el).textContent = `${it.title || T("{0} 章", s.c + 1)} — ${s.p + 1} / ${s.pages}`;
  const sl = $(".sl", s.el);
  sl.max = String(s.b.items.length - 1); sl.value = String(s.c);
  laterPos(s);
}

// ---- turning pages
function turn(s, d) {
  if (s.b.type === "html") {
    if (d > 0) {
      if (s.p + 1 < s.pages) { s.p++; scrollText(s); } else if (s.c + 1 < s.b.items.length) loadChapter(s, s.c + 1, 0);
    } else if (s.p > 0) { s.p--; scrollText(s); } else if (s.c > 0) loadChapter(s, s.c - 1, -1);
    return;
  }
  const sp = spreads(s), k = clamp(s.k + d, 0, sp.length - 1);
  if (k === s.k) return;
  s.page = sp[k][0];
  showPaged(s);
}
function jump(s, to) {
  if (s.b.type === "html") { const c = to === Infinity ? s.b.items.length - 1 : 0; loadChapter(s, c, to === Infinity ? -1 : 0); return; }
  s.page = to === Infinity ? s.b.count - 1 : 0;
  showPaged(s);
}
function hitClick(s, e) {
  const r = s.el.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  if (s.b.type === "html") {
    // a link in the book (table of contents, notes) goes to its place in the book
    const doc = chapterDoc(s);
    const a = doc?.elementFromPoint(x, y)?.closest?.("a[href]");
    if (a) {
      let u = null;
      try { u = new URL(a.getAttribute("href"), doc.URL); } catch { /* not an address */ }
      const pre = `/api/viewer/bookz/${s.b.id}/`;
      if (u && u.origin === location.origin && u.pathname.startsWith(pre)) {
        const entry = u.pathname.slice(pre.length).split("/").map(decodeURIComponent).join("/");
        const c = s.b.items.findIndex((it) => it.entry === entry);
        const anchor = u.hash.slice(1);
        if (c === s.c) { if (anchor) { s.p = pageOfAnchor(s, anchor); scrollText(s); } return; }
        if (c >= 0) { loadChapter(s, c, anchor ? { anchor } : 0); return; }
      }
      return;
    }
  }
  const c = bookCfg().click, left = x < r.width / 2;
  const nextSide = c === "auto" ? (isRtl(s) ? "left" : "right") : c;
  turn(s, (nextSide === "left") === left ? 1 : -1);
}

// ---- settings
async function bookSettings(s) {
  const c = bookCfg(), pos = posOf(s.path);
  const opt = (list, v) => list.map(([k, n]) => `<option value="${k}" ${String(v) === k ? "selected" : ""}>${esc(T(n))}</option>`).join("");
  const box = document.createElement("div");
  box.innerHTML = `<div class="row"><label class="f">${esc(T("綴じ方向(この本)"))}<select data-o="bind">${opt(BINDS, pos.bind || "auto")}</select></label>
      <label class="f">${esc(T("綴じ方向がわからない本"))}<select data-o="bindUnknown">${opt(UNKNOWN, c.bindUnknown)}</select></label></div>
    <div class="row"><label class="f">${esc(T("ページの並べ方"))}<select data-o="view">${opt(VIEWS, c.view)}</select></label>
      <label class="f">${esc(T("クリックでページを進める側"))}<select data-o="click">${opt(CLICKS, c.click)}</select></label></div>
    <div class="row"><label><input type="checkbox" data-o="cover" ${c.cover ? "checked" : ""}> ${esc(T("見開きのとき表紙は 1 ページだけで表示する"))}</label>
      <label><input type="checkbox" data-o="wheel" ${c.wheel ? "checked" : ""}> ${esc(T("マウスのホイールでページをめくる"))}</label></div>
    <div class="row"><label class="f">${esc(T("背景の色"))}<input type="color" data-o="bg" value="${esc(c.bg)}"></label></div>
    <fieldset><legend>${esc(T("文章の本(EPUB)"))}</legend>
      <div class="row"><label class="f">${esc(T("紙の色"))}<select data-o="paper">${opt(PAPERS, c.paper)}</select></label>
        <label class="f">${esc(T("文字の大きさ(%)"))} <span class="note" data-v="size">${c.size}</span><input type="range" data-o="size" min="60" max="250" step="5" value="${c.size}"></label></div></fieldset>
    <p class="note">${esc(T("左右のクリック、← →、ホイールでページをめくります。Home で最初、End で最後、F で全画面です。"))}</p>`;
  const save = (e) => {
    const k = e.target.dataset.o;
    if (!k) return;
    const v = e.target.type === "checkbox" ? e.target.checked : k === "size" ? +e.target.value : e.target.value;
    if (k === "bind") savePos(s.path, { bind: v });
    else saveSetting("book", { ...bookCfg(), [k]: v });
    const sv = box.querySelector(`[data-v="${k}"]`);
    if (sv) sv.textContent = String(v);
    redraw(s);
  };
  box.addEventListener("input", save);
  box.addEventListener("change", save);
  await dialog({ title: T("本の表示の設定"), body: box, buttons: [{ k: "ok", label: T("閉じる"), primary: true }] });
  s.el.focus();
}

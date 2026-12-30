import { startTheme } from "./ui/web/cca_theme.js";
import { openManuscript } from "./ui/web/cca_manuscript.js";
import { openImageEditorHere, uploadImage, imageValueUrl, libraryImages, refreshImages } from "./imgctx.js";
import { T as tr } from "./ui/web/cca_i18n.js";

const ME = JSON.parse(document.getElementById("cca-me").textContent);
const T = (s) => s;
const GUEST = !!document.querySelector('meta[name="cca-guest"]');

// features that need the AI, ComfyUI or the Python server are not part of this editor
const st = document.createElement("style");
st.textContent = `
#cca-ms [data-c="usage"],
#cca-ms label:has(> [data-pe="llm"]),#cca-ms [data-k="aibox"],#cca-ms label:has(> [data-pe="textlint"]),#cca-ms [data-k="tlnote"],
#cca-ms [data-sh="ai"],#cca-ms .f:has([data-sh="root"]),
#cca-ms [data-k="spbtn"],#cca-ms label:has(> [data-f$="seSpecial"]),#cca-ms [data-k$="spbox"],
#cca-ms select[data-f="pdfMode"] option[value="text"]{display:none !important}
#cca-ms .tabs .ed-gear{flex:none}
#cca-ms .ed-acct{position:fixed;z-index:3;display:flex;flex-direction:column;align-items:stretch;gap:6px;min-width:180px;max-width:calc(100vw - 16px);padding:8px 10px;background:var(--card,#161a20);border:1px solid var(--border,#303744);border-radius:8px;box-shadow:0 8px 24px #0006;box-sizing:border-box}
#cca-ms .ed-acct[hidden]{display:none}
#cca-ms .ed-acct .note{margin:0;overflow-wrap:anywhere}
#cca-ms .ed-acct form{margin:0;display:flex;flex-direction:column}
html #cca-ms .ed-more,html #cca-ms .ed-pane,html #cca-ms .ed-size{display:none}
@media (max-width:760px){
html #cca-ms .box{width:100vw;height:100vh;height:100dvh;border:0;border-radius:0}
html #cca-ms .hd{gap:6px;padding:6px 8px;flex-wrap:wrap}
html #cca-ms .hd:not(.open)>:not([data-k="title"]):not([data-k="count"]):not(.ed-more):not(.ed-size),html #cca-ms .hd>b{display:none!important}
html #cca-ms .hd>*{order:3}
html #cca-ms .hd>[data-k="title"]{order:0;flex:1 1 90px;width:auto;min-width:0}
html #cca-ms .hd>.ed-size{order:0;flex:none;gap:4px}
html #cca-ms[data-pane="m"] .hd>.ed-size{display:inline-flex}
html #cca-ms .ed-size button{padding:6px 12px}
html #cca-ms :is(.hl,.src){font-size:var(--ed-fs,16px)}
html #cca-ms .col.m [data-k="cursor"] .cc{display:none}
html #cca-ms .hd>[data-k="count"]{order:1}
html #cca-ms .hd>.ed-more{order:2;display:inline-block;flex:none}
html #cca-ms .hd>[data-k="author"]{flex:1 1 100%}
html #cca-ms .main{grid-template-columns:minmax(0,1fr)!important}
html #cca-ms .main>.cca-split{display:none!important}
html #cca-ms .main>.col{grid-column:1;grid-row:1;border:0!important}
html #cca-ms[data-pane="l"] .main>.col:not(.l),html #cca-ms[data-pane="m"] .main>.col:not(.m),html #cca-ms[data-pane="r"] .main>.col:is(.l,.m){display:none!important}
html #cca-ms .ed-pane{display:flex;gap:4px;padding:6px 8px calc(6px + env(safe-area-inset-bottom));border-top:1px solid var(--border,#303744)}
html #cca-ms .ed-pane button{flex:1 1 0;padding:8px 4px}
}
@media (hover:none){#cca-hoverpv{display:none!important}}
#ed-toast{position:fixed;z-index:100002;display:flex;flex-direction:column;gap:6px;max-width:min(420px,calc(100vw - 16px));cursor:move;touch-action:none;user-select:none}
#ed-toast:empty{display:none}
#ed-toast .ed-msg{background:var(--card,#1f2a33);color:var(--text,#fff);border:1px solid var(--border,#3a4250);border-radius:8px;padding:8px 12px;box-shadow:0 4px 14px rgba(0,0,0,.35);font:14px/1.5 system-ui,sans-serif}
#ed-toast .ed-msg.err{border-color:var(--err,#e2625f)}
#ed-toast .ed-auth{cursor:default}
#ed-toast button{background:var(--card2,#20252e);color:var(--text,#e4e7eb);border:1px solid var(--border,#3a4250);border-radius:6px;padding:4px 10px;cursor:pointer;font:inherit}
#ed-toast .ed-busy::before{content:"";display:inline-block;width:12px;height:12px;margin-right:8px;vertical-align:-1px;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:ed-spin .8s linear infinite}
@keyframes ed-spin{to{transform:rotate(360deg)}}
`;
if (GUEST) st.textContent += `#cca-ms [data-t="shelf"],#cca-ms [data-tab="shelf"],#cca-ms [data-c="hist"],#cca-ms [data-c="hsave"]{display:none !important}`;
document.head.appendChild(st);

// messages in the middle of the screen; drag them anywhere (the place is remembered on this device)
const POS_KEY = "ed_msg_pos";
function msgBox() {
  let box = document.getElementById("ed-toast");
  if (box) return box;
  box = document.createElement("div");
  box.id = "ed-toast";
  box.title = T("ドラッグで動かせます");
  document.body.appendChild(box);
  const place = (p) => {
    if (!p) { box.style.left = "50%"; box.style.top = "50%"; box.style.transform = "translate(-50%, -50%)"; return; }
    const w = box.offsetWidth || 240, h = box.offsetHeight || 40;
    box.style.transform = "none";
    box.style.left = `${Math.max(4, Math.min(p.x, innerWidth - w - 4))}px`;
    box.style.top = `${Math.max(4, Math.min(p.y, innerHeight - h - 4))}px`;
  };
  let pos = null;
  try { pos = JSON.parse(localStorage.getItem(POS_KEY) || "null"); } catch { }
  place(pos);
  addEventListener("resize", () => place(pos));
  box.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    const r = box.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    box.setPointerCapture(e.pointerId);
    const mv = (ev) => { pos = { x: ev.clientX - dx, y: ev.clientY - dy }; place(pos); };
    const up = () => { box.removeEventListener("pointermove", mv); box.removeEventListener("pointerup", up); try { localStorage.setItem(POS_KEY, JSON.stringify(pos)); } catch { } };
    box.addEventListener("pointermove", mv); box.addEventListener("pointerup", up);
  });
  return box;
}

function toast(msg, kind) {
  const t = document.createElement("div");
  t.className = `ed-msg${kind === "error" ? " err" : ""}`;
  t.textContent = msg;
  msgBox().appendChild(t);
  setTimeout(() => t.remove(), kind === "error" ? 9000 : 4000);
}

// sign-in expired: keep this page (nothing is lost) and sign in again in another tab, then save again
window.ccaOnAuthLost = (home) => {
  if (document.querySelector("#ed-toast .ed-auth")) return;
  const m = document.createElement("div");
  m.className = "ed-msg err ed-auth";
  m.innerHTML = `<div></div><div style="display:flex;gap:6px;justify-content:flex-end;margin-top:6px"><button type="button" data-a="login"></button><button type="button" data-a="close"></button></div>`;
  m.firstChild.textContent = T("ログインの期限が切れたため、保存できませんでした。開いている内容は消えていません。「ログインし直す」で新しいタブにログイン画面を開き、ログインしたらこのタブに戻って、もう一度保存してください。");
  m.querySelector('[data-a="login"]').textContent = T("ログインし直す");
  m.querySelector('[data-a="close"]').textContent = T("閉じる");
  m.addEventListener("pointerdown", (e) => { if (e.target.closest("button")) e.stopPropagation(); });
  m.querySelector('[data-a="login"]').onclick = () => window.open(home, "_blank");
  m.querySelector('[data-a="close"]').onclick = () => m.remove();
  msgBox().prepend(m);
};

// "loading" while the server is working (shown after a short wait so quick answers do not flicker)
let busyTimer = 0;
addEventListener("cca-busy", (e) => {
  const { count, saving } = e.detail || {};
  clearTimeout(busyTimer);
  const old = document.querySelector("#ed-toast .ed-busy");
  if (!count) { old?.remove(); return; }
  busyTimer = setTimeout(() => {
    const b = old || Object.assign(document.createElement("div"), { className: "ed-msg ed-busy" });
    b.textContent = saving ? T("処理中…") : T("読み込み中…");
    if (!b.isConnected) msgBox().prepend(b);
  }, old ? 0 : 300);
});

// PDF: "text as text" is made by the Python server in CCA Generator; this editor uses the image modes
document.addEventListener("click", (e) => {
  if (!e.target.closest?.('#cca-ms [data-c="savepdf"]')) return;
  const sel = document.querySelector('#cca-ms [data-f="pdfMode"]');
  if (sel && sel.value !== "300" && sel.value !== "600") { sel.value = "300"; sel.dispatchEvent(new Event("change", { bubbles: true })); }
}, true);

await startTheme();
await refreshImages();
await openManuscript({
  // the image library (uploaded images and images saved by the image editor)
  images: () => libraryImages(),
  imageUrl: (v) => imageValueUrl(v),
  imageTypes: () => [],
  upload: (file) => uploadImage(file),
  // free pages: the image editor opens over this page; "apply to the text editor" puts the picture in the page
  editImage: (value, after, apply, hist) => openImageEditorHere({ value, apply, hist, notify: (m, k) => toast(String(m), k),
    onSaved: (info) => { refreshImages().then(() => ms.dispatchEvent(new Event("cca-images-changed"))); after?.(info); } }),
  notify: (msg, kind) => toast(String(msg), kind),
});

// an image chosen with "+ Upload image" also goes into the library, so it can be chosen again later
const msRoot = document.getElementById("cca-ms");
if (GUEST) msRoot.querySelector('[data-t="fmt"]')?.click();
msRoot.addEventListener("change", (e) => {
  const inp = e.target;
  if (!inp?.matches?.('input[type="file"][accept^="image"]')) return;
  const files = [...(inp.files || [])];
  if (!files.length) return;
  Promise.all(files.map((f) => uploadImage(f).catch(() => null))).then(() => msRoot.dispatchEvent(new Event("cca-images-changed")));
}, true);
// the cover note: covers come from the library here (no image generation on this site)
const COVER_NOTE = "題名と著者は、上の欄に入れたものを使います。表紙の画像は、画像生成のページで作った絵からも選べます。";
for (const n of msRoot.querySelectorAll(".note")) if ([COVER_NOTE, tr(COVER_NOTE)].includes(n.textContent.trim())) n.textContent = tr("題名と著者は、上の欄に入れたものを使います。表紙の画像は、ライブラリの画像からも選べます。");

const sel = document.getElementById("cca-ms").querySelector('[data-f="pdfMode"]');
if (sel && sel.value === "text") { sel.value = "300"; sel.dispatchEvent(new Event("change", { bubbles: true })); }
// closing the editor (the button at the top right, the same as CCA Generator) goes back to the menu
const ms = document.getElementById("cca-ms");
new MutationObserver(() => { if (!ms.classList.contains("open")) location.href = "./"; }).observe(ms, { attributes: true, attributeFilter: ["class"] });

// narrow screens (phones): one column at a time, switched with the bar at the bottom
const hd = ms.querySelector(".hd"), box = ms.querySelector(".box");
if (hd && box) {
  const more = document.createElement("button");
  more.type = "button";
  more.className = "ed-more";
  more.title = T("その他の操作");
  more.textContent = "⋯";
  more.onclick = () => { hd.classList.toggle("open"); more.classList.toggle("on", hd.classList.contains("open")); };
  hd.appendChild(more);
  const pane = document.createElement("div");
  pane.className = "ed-pane";
  pane.innerHTML = `<button type="button" data-pane="l">${T("ツール")}</button><button type="button" data-pane="m">${T("本文")}</button><button type="button" data-pane="r">${T("プレビュー")}</button>`;
  const show = (k) => { ms.dataset.pane = k; for (const b of pane.children) b.classList.toggle("on", b.dataset.pane === k); };
  pane.onclick = (e) => { const b = e.target.closest("button[data-pane]"); if (b) show(b.dataset.pane); };
  box.appendChild(pane);
  // phones: the account / file / mode / close controls live in the tools column, not in the folded menu
  const colL = ms.querySelector(".col.l"), ph = matchMedia("(max-width:760px)");
  if (colL) {
    const st = document.createElement("style");
    st.textContent = '#cca-ms .ed-hdbox{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:10px}#cca-ms .ed-hdbox>[data-k="author"]{flex:1 1 100%}#cca-ms.word .ed-pane [data-pane="r"]{display:none}';
    document.head.appendChild(st);
    const holder = document.createElement("div");
    holder.className = "ed-hdbox";
    const items = [...hd.children].filter((c) => !c.matches('b,[data-k="title"],[data-k="count"],[data-c="close"],.ed-more'));
    const marks = items.map((c) => { const m = document.createComment(""); hd.insertBefore(m, c); return m; });
    const xb = hd.querySelector('[data-c="close"]');
    const place = () => {
      if (ph.matches) { colL.prepend(holder); for (const c of items) holder.appendChild(c); more.style.display = "none"; hd.classList.remove("open"); xb?.style.setProperty("display", "inline-block", "important"); xb?.style.setProperty("order", "2"); }
      else { items.forEach((c, i) => marks[i].after(c)); holder.remove(); more.style.display = ""; xb?.style.removeProperty("display"); xb?.style.removeProperty("order"); }
    };
    place();
    ph.addEventListener("change", place);
  }
  // phones: larger / smaller letters in the text box; in the text mode the whole page is zoomed
  {
    const num = (k, d) => { try { return Number(localStorage.getItem(k)) || d; } catch { return d; } };
    const keep = (k, v) => { try { localStorage.setItem(k, String(v)); } catch { } };
    let fs = num("ed_fs", 16), wz = num("ed_wz", 1);
    const wrap = document.createElement("span");
    wrap.className = "ed-size";
    const set = () => {
      ms.style.setProperty("--ed-fs", `${fs}px`);
      ms.dataset.wz = String(wz);
      const page = ms.querySelector(".wpage"), sc = page?.parentElement;
      const at = sc?.scrollHeight ? sc.scrollTop / sc.scrollHeight : 0;
      page?._fitW?.();
      if (sc) sc.scrollTop = at * sc.scrollHeight;
      ms.querySelector('[data-k="gutter"]')?.onchange?.();
    };
    for (const [t, d, name] of [["−", -1, "文字を小さくする"], ["＋", 1, "文字を大きくする"]]) {
      const b = document.createElement("button");
      b.type = "button"; b.textContent = t; b.title = T(name); b.setAttribute("aria-label", T(name));
      b.onclick = () => {
        if (ms.classList.contains("word")) { wz = Math.max(0.5, Math.min(5, Math.round(wz * (d > 0 ? 1.25 : 0.8) * 100) / 100)); keep("ed_wz", wz); }
        else { fs = Math.max(12, Math.min(40, fs + d * 2)); keep("ed_fs", fs); }
        set();
      };
      wrap.appendChild(b);
    }
    hd.appendChild(wrap);
    set();
  }
  show("l");
  // opening a work from the shelf shows its text (list, then the item: the usual phone flow)
  const phone = matchMedia("(max-width:760px)");
  let watch = null;
  ms.addEventListener("click", (e) => {
    const b = e.target.closest?.('[data-sh="open"]');
    const wid = b?.closest("[data-w]")?.dataset.w;
    if (!wid || !phone.matches) return;
    watch?.disconnect();
    if (b.classList.contains("pri")) { show("m"); return; }
    const done = () => { watch?.disconnect(); watch = null; clearTimeout(stop); };
    const stop = setTimeout(done, 60000);
    watch = new MutationObserver(() => {
      if (!ms.querySelector(`[data-w="${CSS.escape(wid)}"] [data-sh="open"].pri`)) return;
      done(); hd.classList.remove("open"); more.classList.remove("on"); show("m");
    });
    watch.observe(ms, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
  }, true);
}

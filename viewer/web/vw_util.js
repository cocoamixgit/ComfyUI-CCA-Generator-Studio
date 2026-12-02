// Small helpers shared by the viewer modules.
import { T } from "/extensions/cca/cca_i18n.js";

export { T };
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export async function jget(route) {
  const r = await fetch("/api" + route, { cache: "no-store" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(T(j.error || `${r.status}`));
  return j;
}
export async function jpost(route, body) {
  const r = await fetch("/api" + route, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(T(j.error || `${r.status}`));
  return j;
}
export const fileUrl = (p) => `/api/viewer/file?path=${encodeURIComponent(p)}`;
export const thumbUrl = (p, s = 256) => `/api/viewer/thumb?path=${encodeURIComponent(p)}&s=${s}`;

export function fmtSize(n) {
  if (!Number.isFinite(n)) return "";
  const u = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(i && n < 10 ? 1 : 0)} ${u[i]}`;
}
export function fmtTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  sec = Math.floor(sec);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return (h ? `${h}:${String(m).padStart(2, "0")}` : `${m}`) + `:${String(s).padStart(2, "0")}`;
}
export function fmtDate(t) {
  if (!t) return "";
  const d = new Date(t * 1000), p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
export const KIND_ICON = { image: "🖼", video: "🎬", audio: "🎵", model: "🧊", text: "📄", work: "📖", book: "📕", page: "🗎", chapter: "📑", missing: "⚠" };
export const KIND_NAME = { image: "画像", video: "動画", audio: "音楽", model: "3D", text: "文章", work: "本棚の話", book: "本(PDF・EPUB・CBZ)", page: "本のページ", chapter: "本の章" };

// settings of the viewer (saved by the server, shared by all windows of this viewer)
export const SET = { data: {} };
let saveTimer = null;
const pending = {};
export function setting(key, def) { return SET.data[key] ?? def; }
export function saveSetting(key, value) {
  SET.data[key] = value;
  pending[key] = value;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    const body = { ...pending };
    for (const k of Object.keys(pending)) delete pending[k];
    try { await jpost("/viewer/settings", { settings: body }); } catch (e) { console.warn("[viewer] settings", e); }
  }, 400);
}

// a simple dialog in the viewer's look (the CCA theme recolors it)
export function dialog({ title, body, buttons = [{ k: "ok", label: "OK", primary: true }], wide = false, onOpen, float = false }) {
  return new Promise((done) => {
    const box = document.createElement("div");
    box.id = "cca-vw-dlg";
    // float: see-through, does not cover the screen, and can be moved by its title (to adjust while watching)
    if (float) box.classList.add("float");
    box.innerHTML = `<div class="win${wide ? " wide" : ""}" role="dialog"><div class="hd"><b>${esc(title || "")}</b><span class="sp"></span><button data-k="x" title="閉じる">✕</button></div>
      <div class="bd"></div><div class="ft">${buttons.map((b) => `<button data-k="${b.k}" class="${b.primary ? "pri" : ""}">${esc(b.label)}</button>`).join("")}</div></div>`;
    const bd = box.querySelector(".bd");
    if (typeof body === "string") bd.innerHTML = body; else if (body) bd.appendChild(body);
    const close = (k) => { box.remove(); document.removeEventListener("keydown", key, true); done(k); };
    const key = (e) => { if (e.key === "Escape") { e.stopPropagation(); close("x"); } };
    box.addEventListener("click", (e) => {
      const b = e.target.closest("[data-k]");
      if (b && b.parentElement.matches(".ft, .hd")) close(b.dataset.k);
      else if (e.target === box) close("x");
    });
    document.addEventListener("keydown", key, true);
    (document.fullscreenElement || document.body).appendChild(box);
    if (float) {
      const win = box.querySelector(".win"), hd = box.querySelector(".hd");
      hd.style.cursor = "move";
      hd.addEventListener("pointerdown", (e) => {
        if (e.target.closest("button")) return;
        const r = win.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top;
        // keep the bottom buttons on the screen: the window gets shorter (and scrolls) when it is moved down
        const mv = (ev) => { const top = clamp(ev.clientY - sy, 0, innerHeight - 120); Object.assign(win.style, { position: "fixed", margin: "0", left: `${clamp(ev.clientX - sx, 0, innerWidth - 80)}px`, top: `${top}px`, maxHeight: `${innerHeight - top - 8}px` }); };
        const up = () => { removeEventListener("pointermove", mv); removeEventListener("pointerup", up); };
        addEventListener("pointermove", mv); addEventListener("pointerup", up);
      });
    }
    onOpen?.(bd, close);
  });
}

export function toast(msg, kind = "info", ms = 3500, action = null) {
  let box = document.getElementById("cca-vw-toast");
  const host = document.fullscreenElement || document.body;
  if (!box || box.parentElement !== host) { box?.remove(); box = document.createElement("div"); box.id = "cca-vw-toast"; host.appendChild(box); }
  const t = document.createElement("div");
  t.className = `t ${kind}`;
  t.textContent = T(msg);
  if (action) {
    // a button in the message (for example "undo")
    const b = document.createElement("button");
    b.textContent = action.label;
    b.onclick = () => { t.remove(); action.run(); };
    t.appendChild(b);
  }
  box.appendChild(t);
  setTimeout(() => t.remove(), ms);
}

// a window opened by the viewer (popup) moves when its picture is dragged
export function dragMoveWindow(el, ok = () => true) {
  el.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || !ok(e)) return;
    const sx = e.screenX, sy = e.screenY, wx = window.screenX, wy = window.screenY;
    let moved = false;
    const mv = (ev) => { const dx = ev.screenX - sx, dy = ev.screenY - sy; if (!moved && Math.hypot(dx, dy) < 5) return; moved = true; window.moveTo(wx + dx, wy + dy); };
    const up = () => {
      removeEventListener("pointermove", mv); removeEventListener("pointerup", up, true);
      if (!moved) return;
      // only the click that ends this drag is ignored (none may come: then the next click must still work)
      const eat = (c) => { c.stopPropagation(); c.preventDefault(); };
      addEventListener("click", eat, { capture: true, once: true });
      setTimeout(() => removeEventListener("click", eat, { capture: true }), 250);
    };
    addEventListener("pointermove", mv); addEventListener("pointerup", up, true);
  });
}
// the bars slide away when the mouse does not move for a while
export function autoHide(el, ms = 2500, bars = ".vb,.sbar,.vbar,.hud") {
  let t = 0;
  // not while the mouse is on a bar, a list is open or a box is being typed in
  const busy = () => [...el.querySelectorAll(bars)].some((b) => b.matches(":hover")) || !!el.querySelector("select:focus,input:focus")
    || !!document.querySelector(".cca-select-menu:not([hidden])") || !!document.getElementById("cca-vw-dlg");
  const hide = () => { if (busy()) { t = setTimeout(hide, ms); return; } el.classList.add("idle"); };
  const wake = () => { el.classList.remove("idle"); clearTimeout(t); t = setTimeout(hide, ms); };
  el.addEventListener("pointermove", wake);
  el.addEventListener("pointerdown", wake);
  wake();
  return wake;
}

// fonts shared with the generator (system fonts and the fonts folder of the CCA user data)
let fontsP = null;
const loaded = new Map();
export function fontList(refresh = false) {
  if (!fontsP || refresh) fontsP = jget(`/viewer/fonts${refresh ? "?refresh=1" : ""}`).then((j) => j).catch(() => ({ fonts: [], dir: "" }));
  return fontsP;
}
export async function useFont(key) {
  if (!key) return "";
  if (loaded.has(key)) return loaded.get(key);
  const name = `ccav-font-${loaded.size + 1}`;
  const p = (async () => {
    const j = await fontList();
    const f = (j.fonts || []).find((x) => x.key === key);
    if (!f) return "";
    try {
      const face = new FontFace(name, `local("${f.family.replace(/"/g, "")}"), url("/api/viewer/font?key=${encodeURIComponent(key)}")`);
      await face.load();
      document.fonts.add(face);
      return `"${name}"`;
    } catch { return `"${f.family.replace(/"/g, "")}"`; }
  })();
  loaded.set(key, p);
  return p;
}
export function fontOptions(fonts, cur) {
  return `<option value="">${esc(T("標準のフォント"))}</option>` + fonts.map((f) => `<option value="${esc(f.key)}" ${f.key === cur ? "selected" : ""}>${esc(f.family)}${f.style && f.style !== "Regular" ? " " + esc(f.style) : ""}${f.source === "user" ? " ★" : ""}</option>`).join("");
}

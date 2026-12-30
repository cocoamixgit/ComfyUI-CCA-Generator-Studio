// The video editor of CCA Generator Studio on this site. Files are read, edited and written inside the browser.
import { api } from "./scripts/api.js";
import { T } from "./ui/web/cca_i18n.js";
import { askDialog } from "./ui/web/cca_shapes.js";
import { openVideoEditor } from "./ui/web/cca_videoedit.js";

const st = document.createElement("style");
// parts that need ComfyUI or the server
st.textContent = `#cca-vedit [data-c="wm"],#cca-vedit .aibadge,#cca-hbox [data-open],#cca-vedit [data-a="fontdir"],#cca-vedit [data-a="fontre"]{display:none !important}`;
document.head.appendChild(st);

async function upload(file, made) {
  const fd = new FormData();
  fd.append("image", file, file.name || "file");
  api.lastFile = file; api.lastMade = !!made; // made: drawn by the editor itself (not put in the library)
  let r;
  try { r = await api.fetchApi("/upload/image", { method: "POST", body: fd }); } finally { api.lastFile = null; }
  const j = await r.json();
  return `${j.name} [input]`;
}
async function onExport({ blob, ext, notes }, title) {
  const stem = String(title || "video").replace(/ \+ \d+$/, "").replace(/\.[^.]+$/, "").replace(/[\\/:*?"<>|]/g, "_").trim() || "video";
  const file = new File([blob], `${stem}_edit${ext}`, { type: blob.type });
  const share = !!navigator.canShare?.({ files: [file] });
  const mb = (blob.size / 1048576).toFixed(1);
  for (;;) {
    const a = await askDialog([T("書き出しました({0} MB)。まだ保存していません。", mb), ...notes].join("\n"), {
      T, cancel: "none", buttons: [...(share ? [{ k: "share", label: "共有・写真に保存" }] : []), { k: "dl", label: "ダウンロード", pri: true }, { k: "close", label: "閉じる" }],
    });
    if (a === "dl") {
      const l = document.createElement("a"), url = URL.createObjectURL(file);
      l.href = url; l.download = file.name; document.body.appendChild(l); l.click(); l.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } else if (a === "share") await navigator.share({ files: [file] }).catch(() => {});
    else if (a === "close") return;
  }
}
// signed-in users: choose from the library, or from this device
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const TITLE = { image: "画像を選ぶ", audio: "音声を選ぶ(音声ファイル・音のある動画)", video: "動画を選ぶ" };
const sizeText = (n) => (n > 0 ? (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`) : "");
function pickFromLibrary(kind, fromDevice, notify) {
  return new Promise((resolve) => {
    let m = document.getElementById("cca-vpick");
    if (!m) { m = document.createElement("div"); m.id = "cca-vpick"; document.body.appendChild(m); }
    m.innerHTML = `<div class="pb"><div class="ph2"><b>${esc(T(TITLE[kind]))}</b><input data-f placeholder="${esc(T("絞り込み(文字を入力)"))}"><button data-rf>${esc(T("更新"))}</button><button data-up class="pri">${esc(T("端末から選択"))}</button><button data-x>${esc(T("閉じる"))}</button></div>
      <div class="ph3">${esc(T("ライブラリから選ぶ"))}</div><div class="ls lib" data-ls></div></div>`;
    const q = (s) => m.querySelector(s), ls = q("[data-ls]"), note = (t) => { ls.innerHTML = `<div class="note">${esc(T(t))}</div>`; };
    let items = [], busy = false;
    const done = (v) => { m.classList.remove("open"); m.onclick = null; resolve(v); };
    const fill = () => {
      const w = q("[data-f]").value.trim().toLowerCase(), L = items.filter((it) => !w || it.name.toLowerCase().includes(w));
      if (!L.length) { note(items.length ? "一致するものがありません" : "ライブラリには、まだありません。「端末から選択」で入れると、ここに並びます。"); return; }
      ls.innerHTML = L.map((it) => `<button type="button" class="it" data-i="${items.indexOf(it)}"><span class="th">${it.kind === "image" ? `<img loading="lazy" src="${esc(it.thumb)}" alt="">` : it.kind === "video" ? `<video muted playsinline preload="metadata" src="${esc(it.src)}#t=0.1"></video>` : "♪"}</span><span class="nm">${esc(it.name)}</span><small>${esc(sizeText(it.size))}</small></button>`).join("");
    };
    const load = async () => { note("読み込み中です"); try { items = (await api.library.list()).filter((it) => it.kind === kind || (kind === "audio" && it.kind === "video")).sort((a, b) => (b.mtime || 0) - (a.mtime || 0)); fill(); } catch (e) { ls.innerHTML = `<div class="note">${esc(T("ライブラリを読み込めませんでした"))}: ${esc(e.message)}</div>`; } };
    q("[data-f]").oninput = fill; q("[data-rf]").onclick = load; q("[data-x]").onclick = () => done([]);
    q("[data-up]").onclick = async () => { const f = await fromDevice(kind); if (f.length) done(f); };
    m.onclick = async (e) => {
      if (e.target === m) { done([]); return; }
      const b = e.target.closest(".it"); if (!b || busy) return;
      busy = true; b.classList.add("on");
      try { done([await api.library.open(items[+b.dataset.i])]); }
      catch (err) { busy = false; b.classList.remove("on"); notify(`${T("挿入できませんでした")}: ${err.message}`, "error"); }
    };
    m.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Escape") done([]); };
    m.classList.add("open"); load();
  });
}
export function openVideoEditorHere({ notify }) {
  window.addEventListener("cca-library", (e) => { if (!e.detail.ok) notify(`${T("ライブラリに保存できませんでした: {0}", e.detail.name)} (${e.detail.error})`, "error"); });
  return openVideoEditor({ history: typeof indexedDB !== "undefined", upload, onExport, pickFiles: api.library ? (kind, fromDevice) => pickFromLibrary(kind, fromDevice, notify) : null, notify: (msg, kind, el, opts) => notify(T(String(msg)), kind, el, opts) });
}

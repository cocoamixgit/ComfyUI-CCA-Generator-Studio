import "./cca_dbg.js";
import { api } from "../../scripts/api.js";
import { T } from "./cca_i18n.js";
import { setFontPreview } from "./cca_theme.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const st = { fonts: null, fontDefault: null, fontFaces: new Map() };

function gfontCss() {
  if (document.getElementById("cca-gfont-style")) return;
  const s = document.createElement("style");
  s.id = "cca-gfont-style";
  s.textContent = `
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
`;
  document.head.appendChild(s);
}

let fontsLoading = null;
const fontListeners = new Set();
let fontCtx = null;
const fontNote = (...a) => fontCtx?.notify?.(...a);
function fontChanged(info) {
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
      loadFonts().then(() => { st.fontWait = false; fontChanged({ list: true }); });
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
  const own = st.fontFaces.get(f.key);
  if (own?.file) return { fontFamily: `"${own.name}", sans-serif`, fontWeight: "normal", fontStyle: "normal" };  // CCA のファイルに入っていたフォント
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
async function openGoogleFonts() {
  gfontCss();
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
      const got = j.fonts || [];
      const pickF = got.find((f) => f.weight === 700) || got[0];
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

export const fontApi = {
  use: (c) => { fontCtx = c; },
  load: (refresh = false) => loadFonts(refresh),
  options: (cur) => fontOptions(cur),
  css: (key) => fontCss(key),
  entry: (key) => st.fonts?.find((f) => f.key === (key || st.fontDefault?.key)) || null,
  google: () => openGoogleFonts(),
  onChange: (fn) => { fontListeners.add(fn); return () => fontListeners.delete(fn); },
  defaultKey: () => st.fontDefault?.key || "",
  // CCA のファイルに入れる/取り出すフォント
  fileOf: async (key) => {
    const f = st.fonts?.find((x) => x.key === key);
    if (!f) return null;
    const r = await api.fetchApi(f.css ? `/cca_generator/videoedit/gfont_file?${new URLSearchParams({ family: f.family, weight: String(f.weight || 400) })}` : `/cca_generator/videoedit/font_file?key=${encodeURIComponent(key)}`);
    return r.ok ? { info: f, blob: await r.blob() } : null;
  },
  addFile: async (info, data) => {
    await loadFonts();
    if (st.fonts?.some((x) => x.key === info.key)) return;
    const face = { name: `cca-vf-${st.fontFaces.size + 1}`, ok: true, file: true }, ff = new FontFace(face.name, data);
    await ff.load();
    document.fonts.add(ff);
    st.fonts = [...(st.fonts || []), info];
    st.fontFaces.set(info.key, face);
  },
  faceKey: (name) => { for (const [k, v] of st.fontFaces) if (v.name === name) return k; return ""; },
};

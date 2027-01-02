// Stand-in for ComfyUI's scripts/api.js: sends the CCA screens' requests to api.php.
const BASE = new URL("../", import.meta.url);
const TOKEN = document.querySelector('meta[name="cca-token"]')?.content || "";

function url(route) {
  const s = String(route || "");
  const i = s.indexOf("?");
  const path = i < 0 ? s : s.slice(0, i), q = i < 0 ? "" : s.slice(i + 1);
  return new URL(`api.php?r=${encodeURIComponent(path)}${q ? "&" + q : ""}`, BASE).href;
}

// guest: pictures and automatic saves stay in this browser tab and are not sent to the server
const GUEST = !!document.querySelector('meta[name="cca-guest"]');
// the video editor: files stay in this browser tab for signed-in users too
const VIDEO = !!document.querySelector('meta[name="cca-video"]');
const LOCAL = GUEST || VIDEO;
// signed-in users: files inserted in the video editor are also sent to the library on the server
const LIBRARY = VIDEO && !GUEST;
const files = new Map(), blobs = new Map(), thumbs = new Map(), pics = new Map(), marks = new Map();
function addFile(f, overwrite = false) {
  const full = f.name || "image.png", dot = full.lastIndexOf(".");
  const stem = dot > 0 ? full.slice(0, dot) : full, ext = dot > 0 ? full.slice(dot) : ".png";
  let name = stem + ext;
  for (let n = 1; files.has(name) && !overwrite; n++) name = `${stem}_${n}${ext}`;
  files.set(name, URL.createObjectURL(f));
  blobs.set(name, f);
  return name;
}
// ---- library of a signed-in user (video editor)
const fromLib = new WeakSet(); // files opened from the library: not sent again
let sending = Promise.resolve(), nSend = 0;
async function post(route, fd) {
  const r = await fetch(url(route), { method: "POST", credentials: "same-origin", headers: { "X-CCA-Token": TOKEN }, body: fd });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(j.error || `${r.status}`);
  return j;
}
async function sendToLibrary(f, name) {
  const id = [...crypto.getRandomValues(new Uint8Array(12))].map((x) => x.toString(16).padStart(2, "0")).join("");
  let at = 0, chunk = 1048576, miss = 0;
  for (;;) {
    const fd = new FormData(), part = f.slice(at, at + chunk);
    fd.append("id", id); fd.append("at", at); fd.append("size", f.size); fd.append("name", name); fd.append("part", part, "part");
    let j;
    try { j = await post("/cca_editor/media/chunk", fd); miss = 0; }
    catch (e) { if (++miss > 3) throw e; await new Promise((r) => setTimeout(r, 1500 * miss)); continue; }
    if (j.name) return j.name;
    at = j.have; if (j.chunk) chunk = j.chunk;
  }
}
function queueLibrary(f, name) {
  if (!LIBRARY || fromLib.has(f)) return;
  nSend++;
  sending = sending.then(async () => {
    try { await sendToLibrary(f, name); window.dispatchEvent(new CustomEvent("cca-library", { detail: { ok: true, name } })); }
    catch (e) { window.dispatchEvent(new CustomEvent("cca-library", { detail: { ok: false, name, error: e.message || String(e) } })); }
    finally { nSend--; }
  });
}
if (LIBRARY) window.addEventListener("beforeunload", (e) => { if (nSend) { e.preventDefault(); e.returnValue = ""; } });
const MEDIA_EXT = { video: /\.(mp4|m4v|mov|webm|mkv)$/i, audio: /\.(mp3|wav|m4a|aac|ogg|oga|opus|flac)$/i, image: /\.(png|jpe?g|webp|gif|bmp|svg)$/i, pdf: /\.pdf$/i };
const kindOfName = (n) => Object.keys(MEDIA_EXT).find((k) => MEDIA_EXT[k].test(n)) || "other";
const serverView = (it, thumb) => url(`/view?${new URLSearchParams({ filename: it.name, subfolder: "", type: it.type, ...(it.mtime ? { v: it.mtime } : {}), ...(thumb ? { thumb: "1" } : {}) })}`);
// the library list: [{ name, type, kind, ext, size, mtime, src, thumb (the small picture), hasThumb }], "folder": where the saved images are
async function libraryList() {
  const r = await fetch(url("/cca_editor/library"), { credentials: "same-origin", cache: "no-store" }), j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(j.error || `${r.status}`);
  const L = j.items.map((it) => ({ ...it, kind: kindOfName(it.name), ext: (/\.([^.]+)$/.exec(it.name)?.[1] || "").toLowerCase(), src: serverView(it), hasThumb: !!it.thumb, thumb: serverView(it, true) }));
  L.folder = j.folder || "";
  return L;
}
async function libraryOpen(it) {
  const r = await fetch(it.src, { credentials: "same-origin" });
  if (!r.ok) throw new Error(`${r.status}`);
  const b = await r.blob(), f = new File([b], it.name, { type: b.type });
  fromLib.add(f);
  return f;
}
const json = (d) => new Response(JSON.stringify(d), { headers: { "Content-Type": "application/json" } });

function localUrl(route) {
  const [path, q] = String(route || "").split("?");
  if (!LOCAL) return "";
  const p = new URLSearchParams(q);
  if (path === "/cca_generator/history/file") { const f = p.get("f") || "thumb.jpg"; return (f === "thumb.jpg" ? thumbs.get(p.get("id")) : pics.get(`${p.get("id")}|${f}`)) || ""; }
  if (GUEST && path === "/cca_generator/watermarks/file") return marks.get(p.get("name")) || "";
  if (path !== "/view") return "";
  return (p.get("type") || "input") === "input" ? files.get(p.get("filename")) || "" : "";
}

const nameOf = (v) => String(v || "").replace(/\s*\[(input|output|temp)\]$/, "");
const store = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k)); localStorage.setItem(k, JSON.stringify(v)); } catch { } return null; };
async function videoRoute(path, route, opts) {
  const q = new URLSearchParams(String(route).split("?")[1] || ""), LS = "cca_generator.vedit.";
  const err = (e) => new Response(JSON.stringify({ error: e.message || String(e) }), { status: 500, headers: { "Content-Type": "application/json" } });
  if (path === "/cca_generator/videoedit/media") {
    const of = (re) => [...blobs].filter(([, f]) => re.test(f.type)).map(([n]) => `${n} [input]`);
    return json({ videos: of(/^video\//), images: of(/^image\//), audios: of(/^audio\//), font: "ok", font_dir: "" });
  }
  if (path === "/cca_generator/videoedit/probe" || path === "/cca_generator/videoedit/peaks") {
    try { const m = await import("../ui/web/cca_vmedia.js"); return json(await (path.endsWith("probe") ? m.probe : m.peaks)(q.get("value"))); } catch (e) { return err(e); }
  }
  if (path.startsWith("/cca_generator/history")) {
    const io = { fileOf: (n) => blobs.get(n), add: (f) => addFile(f), setThumb: (id, b) => { if (thumbs.has(id)) URL.revokeObjectURL(thumbs.get(id)); if (b) thumbs.set(id, URL.createObjectURL(b)); else thumbs.delete(id); },
      setPic: (id, n, b) => { const k = `${id}|${n}`; if (pics.has(k)) URL.revokeObjectURL(pics.get(k)); if (b) pics.set(k, URL.createObjectURL(b)); else pics.delete(k); } };
    try { return json(await (await import("../ui/web/cca_vhistory.js")).historyRoute(path, q, opts, io)); } catch (e) { return err(e); }
  }
  if (path === "/cca_generator/videoedit_eq") {
    if (opts.method === "POST") { store(`${LS}eq`, JSON.parse(opts.body).custom || null); return json({ ok: true }); }
    return json({ custom: store(`${LS}eq`) });
  }
  if (path.startsWith("/cca_generator/watermarks")) {
    const setMark = (n, b) => { if (marks.has(n)) URL.revokeObjectURL(marks.get(n)); if (b) marks.set(n, URL.createObjectURL(b)); else marks.delete(n); };
    try { return json(await (await import("../ui/web/cca_vhistory.js")).watermarkRoute(path, opts, setMark)); } catch (e) { return err(e); }
  }
  if (path === "/cca_generator/ms_data") {
    const d = store("cca_generator.ms_data") || {};
    if (opts.method === "POST") { store("cca_generator.ms_data", { ...d, ...JSON.parse(opts.body) }); return json({ ok: true }); }
    return json({ ok: true, prefs: d.prefs || {}, presets: d.presets || {}, ignored: d.ignored || [] });
  }
  if (path === "/cca_generator/videoedit/styles") {
    const d = store(`${LS}styles`) || { user: [], hidden: [] }, b = opts.method === "POST" ? JSON.parse(opts.body) : {};
    if (b.action === "save" || b.action === "delete") d.user = d.user.filter((x) => x.name !== b.name);
    if (b.action === "save") d.user.push({ name: b.name, style: b.style });
    if (b.action === "hide" || b.action === "unhide") d.hidden = d.hidden.filter((x) => x !== b.name);
    if (b.action === "hide") d.hidden.push(b.name);
    if (b.action) store(`${LS}styles`, d);
    const all = (await (await fetch(url(path), { credentials: "same-origin" })).json()).builtin || [];
    return json({ ok: true, builtin: all.filter((x) => !d.hidden.includes(x.name)), user: d.user, hidden: d.hidden });
  }
  if (path === "/cca_generator/videoedit/fonts") return json({ fonts: store(`${LS}fonts`) || [], default: null });
  if (path === "/cca_generator/videoedit/gfont") {
    const fam = String(JSON.parse(opts.body).family || "").trim();
    const all = (await (await api.fetchApi("/cca_generator/videoedit/gfonts")).json()).families || [], m = all.find((f) => f.family.toLowerCase() === fam.toLowerCase());
    if (!m) return err(new Error(`Google Fonts に見つかりません: ${fam}`));
    const ws = [400, 700].filter((w) => m.weights.includes(w)), out = (ws.length ? ws : [m.weights[0] || 400]).map((w) => ({ key: `google:${m.family}:${w}`, family: m.family, style: w >= 700 ? "Bold" : "Regular", weight: w, source: "google", ja: !!m.ja,
      css: `https://fonts.googleapis.com/css2?family=${encodeURIComponent(m.family).replace(/%20/g, "+")}:wght@${w}&display=swap` }));
    store(`${LS}fonts`, [...(store(`${LS}fonts`) || []).filter((f) => f.family !== m.family), ...out]);
    return json({ ok: true, fonts: out });
  }
  return null;
}
const VIDEO_ROUTES = /^\/cca_generator\/(videoedit\/(media|probe|peaks|styles|fonts|gfont)$|videoedit_eq$|history(\/(save|get|delete|rename))?$)/;

function local(route, opts) {
  if (!LOCAL) return null;
  const path = String(route || "").split("?")[0];
  // guests: the list of added Google Fonts, the text templates, the temporary saves, the watermarks and the presets of the text editor are kept in this browser
  if ((VIDEO && VIDEO_ROUTES.test(path)) || (GUEST && /^\/cca_generator\/(videoedit\/(styles|fonts|gfont)|history(\/(save|get|delete|rename))?|watermarks(\/delete)?|ms_data)$/.test(path))) return videoRoute(path, route, opts);
  if (path === "/upload/image") {
    const f = opts.body.get("image"), name = addFile(api.lastFile || f, opts.body.get("overwrite") === "true");
    if (!api.lastMade) queueLibrary(api.lastFile || f, name);
    return json({ name, subfolder: "", type: "input" });
  }
  if (path === "/cca_editor/images") return json({ ok: true, images: [...files.keys()].map((n) => `${n} [input]`) });
  const u = localUrl(route);
  return u ? fetch(u) : null;
}

let nAll = 0, nPost = 0;
function busy(dPost, dAll) {
  nPost += dPost; nAll += dAll;
  window.dispatchEvent(new CustomEvent("cca-busy", { detail: { count: nAll, saving: nPost > 0 } }));
}

export const api = {
  clientId: "",
  initialClientId: "",
  apiURL: (route) => localUrl(route) || url(route),
  guest: GUEST,
  // the library of a signed-in user (null for guests)
  library: !GUEST ? { list: libraryList, open: libraryOpen } : null,
  lastMade: false,
  lastFile: null, // the original File of the upload that is running (FormData makes a copy of it)
  fileOf: (value) => blobs.get(nameOf(value)) || null,
  async fetchApi(route, opts = {}) {
    const own = local(route, opts);
    if (own) return own;
    const headers = new Headers(opts.headers || {});
    headers.set("X-CCA-Token", TOKEN);
    // the page shows a "loading" message while requests are running (app.js listens)
    const post = String(opts.method || "GET").toUpperCase() !== "GET";
    busy(post ? 1 : 0, 1);
    let r;
    try { r = await fetch(url(route), { credentials: "same-origin", ...opts, headers }); } finally { busy(post ? -1 : 0, -1); }
    if (r.status === 401) {
      const j = await r.clone().json().catch(() => ({}));
      const home = new URL("./", BASE);
      // the editor keeps the page (unsaved text stays) and asks to sign in again in another tab; other pages go to the sign-in page
      if (j.relogin || /ログイン/.test(j.error || "")) {
        if (window.ccaOnAuthLost) window.ccaOnAuthLost(home.href);
        else if (location.pathname !== home.pathname) location.href = home.href;
      }
    }
    return r;
  },
  addEventListener() {},
  removeEventListener() {},
};

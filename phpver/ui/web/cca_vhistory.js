// Temporary saves of the video editor, and of the image and text editors for guests, kept in this browser (IndexedDB) together with the files that were used.
import { newSid } from "./cca_history.js";
import { T } from "./cca_i18n.js";

const MAX_FILES = 600 * 1048576, MAX_AUTO = 10;
let db = null;
const open = () => (db ||= new Promise((res, ng) => {
  const q = indexedDB.open("cca_vedit", 1);
  q.onupgradeneeded = () => { q.result.createObjectStore("entries", { keyPath: "id" }); q.result.createObjectStore("files"); };
  q.onsuccess = () => res(q.result);
  q.onerror = () => { db = null; ng(q.error); };
}));
async function run(store, mode, fn, db = open) {
  const d = await db();
  return new Promise((res, ng) => {
    const t = d.transaction(store, mode), r = fn(t.objectStore(store));
    t.oncomplete = () => res(r?.result);
    t.onerror = t.onabort = () => ng(t.error || new Error(T("この端末の空き容量が足りません")));
  });
}
const all = () => run("entries", "readonly", (s) => s.getAll());
const meta = ({ data, thumb, files, pics, ...e }) => ({ ...e, thumb: !!thumb });
const keyOf = (f) => `${f.name}|${f.size}|${f.lastModified}`;
const used = (data) => [...new Set([...String(data).matchAll(/"src":"((?:[^"\\]|\\.)*?) \[input\]"/g)].map((m) => JSON.parse(`"${m[1]}"`)))];
async function sweep() {
  const keep = new Set((await all()).flatMap((e) => [...Object.values(e.files), ...Object.values(e.pics || {})])), keys = await run("files", "readonly", (s) => s.getAllKeys());
  const old = keys.filter((k) => !keep.has(k));
  if (old.length) await run("files", "readwrite", (s) => { for (const k of old) s.delete(k); });
}

// io: { fileOf(name), add(file) -> name, setThumb(id, blob), setPic(id, name, blob) }
export async function historyRoute(path, q, opts, io) {
  const kind = opts.body instanceof FormData ? String(opts.body.get("kind") || "video") : q.get("kind") || "video";
  const body = opts.method === "POST" && typeof opts.body === "string" ? JSON.parse(opts.body) : {};
  if (path.endsWith("/save")) {
    const fd = opts.body, data = String(fd.get("data")), now = Date.now() / 1000, auto = fd.get("auto") === "1", files = {};
    const id = String(fd.get("id") || "") || newSid(), old = (await all()).find((e) => e.id === id);
    const have = new Set(await run("files", "readonly", (s) => s.getAllKeys())), names = used(data), list = names.map((n) => io.fileOf(n)).filter(Boolean);
    let size = data.length;
    if (list.reduce((a, f) => a + f.size, 0) <= MAX_FILES) for (const n of names) {
      const f = io.fileOf(n);
      if (!f) continue;
      const k = keyOf(f);
      if (!have.has(k)) await run("files", "readwrite", (s) => s.put(f, k));
      files[n] = k; size += f.size;
    }
    // the pictures of an entry of the image editor (file:L<id>.png, img, orig)
    const pics = {};
    for (const [k, f] of fd.entries()) {
      if (!(f instanceof Blob) || k === "thumb") continue;
      const n = k.startsWith("file:") ? k.slice(5) : `${k}.png`, key = `${id}|${now}|${n}`;
      await run("files", "readwrite", (s) => s.put(f, key));
      pics[n] = key; size += f.size;
    }
    const e = { id, kind, name: fd.get("name") || old?.name || "", title: fd.get("title") || "", auto, created: old?.created || now, updated: now, info: JSON.parse(fd.get("info") || "{}"), bytes: size, data, files, pics, thumb: fd.get("thumb") || null };
    await run("entries", "readwrite", (s) => s.put(e));
    if (auto) { const a = (await all()).filter((x) => x.auto && x.kind === kind).sort((x, y) => y.updated - x.updated).slice(MAX_AUTO); if (a.length) await run("entries", "readwrite", (s) => { for (const x of a) s.delete(x.id); }); }
    await sweep();
    io.setThumb(id, e.thumb);
    return { ok: true, item: meta(e) };
  }
  if (path.endsWith("/history")) {
    const l = (await all()).filter((e) => e.kind === kind).sort((a, b) => b.updated - a.updated);
    for (const e of l) io.setThumb(e.id, e.thumb);
    return { ok: true, items: l.map(meta), max_auto: MAX_AUTO, dir: "" };
  }
  const id = q.get("id") || body.id;
  if (path.endsWith("/delete")) { await run("entries", "readwrite", (s) => s.delete(id)); await sweep(); return { ok: true }; }
  const e = await run("entries", "readonly", (s) => s.get(id));
  if (!e) throw new Error(T("一時保存が見つかりません"));
  if (path.endsWith("/rename")) { e.name = String(body.name || "").trim().slice(0, 80); e.auto = false; await run("entries", "readwrite", (s) => s.put(e)); return { ok: true, item: meta(e) }; }
  if (path.endsWith("/get")) {
    let data = e.data;
    const missing = [];
    for (const n of used(data)) {
      const f = e.files[n] && await run("files", "readonly", (s) => s.get(e.files[n])), now = io.fileOf(n);
      if (!f) { if (!now) missing.push(`${n} [input]`); continue; }
      const to = now && keyOf(now) === keyOf(f) ? n : io.add(f);
      if (to !== n) data = data.replaceAll(`"src":${JSON.stringify(`${n} [input]`)}`, `"src":${JSON.stringify(`${to} [input]\u0000`)}`);
    }
    const names = Object.keys(e.pics || {});
    for (const n of names) io.setPic?.(e.id, n, await run("files", "readonly", (s) => s.get(e.pics[n])));
    return { ok: true, ...meta(e), data: JSON.parse(data.replaceAll("\\u0000", "")), missing, ...(names.length ? { files: names } : {}) };
  }
  throw new Error(T("この機能は使えません"));
}

// Watermarks registered by guests, kept in this browser
let wdb = null;
const openMarks = () => (wdb ||= new Promise((res, ng) => {
  const q = indexedDB.open("cca_watermarks", 1);
  q.onupgradeneeded = () => q.result.createObjectStore("items", { keyPath: "name" });
  q.onsuccess = () => res(q.result);
  q.onerror = () => { wdb = null; ng(q.error); };
}));
async function toPng(f) {
  const u = URL.createObjectURL(f);
  try {
    const im = new Image(); im.src = u;
    await im.decode().catch(() => { throw new Error(T("画像を読み込めませんでした")); });
    if (f.type === "image/png") return f;
    const c = document.createElement("canvas"); c.width = im.naturalWidth; c.height = im.naturalHeight;
    c.getContext("2d").drawImage(im, 0, 0);
    return await new Promise((res) => c.toBlob(res, "image/png"));
  } finally { URL.revokeObjectURL(u); }
}
export async function watermarkRoute(path, opts, setMark) {
  const marks = (mode, fn) => run("items", mode, fn, openMarks), list = async () => (await marks("readonly", (s) => s.getAll())).sort((a, b) => b.time - a.time);
  let item = null;
  if (path.endsWith("/delete")) {
    const { name } = JSON.parse(opts.body);
    await marks("readwrite", (s) => s.delete(name)); setMark(name, null);
  } else if (opts.method === "POST") {
    const f = opts.body.get("image"), blob = await toPng(f), have = new Set((await list()).map((x) => x.name)), stem = String(f.name || "image").replace(/\.[^.]*$/, "") || "image";
    let name = `${stem}.png`;
    for (let n = 1; have.has(name); n++) name = `${stem}_${n}.png`;
    await marks("readwrite", (s) => s.put({ name, blob, time: Date.now() }));
    item = { name, value: `${name} [cca_wm]` };
  }
  const L = await list();
  for (const x of L) setMark(x.name, x.blob);
  return { ok: true, items: L.map((x) => ({ name: x.name, value: `${x.name} [cca_wm]` })), ...(item ? { item } : {}) };
}

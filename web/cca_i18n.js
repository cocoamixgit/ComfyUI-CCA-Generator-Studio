import { askYesNo, askNotice, askText } from "./cca_shapes.js";
import { api } from "../../scripts/api.js";

const JP = /[぀-ヿ㐀-䶿一-鿿！-～「-』]/;
const ATTRS = ["title", "placeholder", "label", "aria-label"];
const INLINE = new Set(["B", "STRONG", "I", "EM", "CODE", "BR", "SMALL", "KBD", "A", "U", "SUB", "SUP"]);
const SKIP = new Set(["TEXTAREA", "SCRIPT", "STYLE", "CANVAS", "VIDEO", "AUDIO", "svg", "SVG", "IMG", "INPUT"]);

const st = {
  lang: "ja", choice: "auto", packs: [{ code: "ja", name: "日本語" }],
  exact: new Map(), pats: [], cache: new Map(), active: false,
};
export const misses = new Set();
const listeners = new Set();

export const lang = () => st.lang;
export const choice = () => st.choice;
export const packs = () => st.packs;
export const onLangChange = (fn) => listeners.add(fn);

function compile(strings) {
  st.exact = new Map();
  st.pats = [];
  st.cache = new Map();
  for (const [k, v] of Object.entries(strings || {})) {
    if (typeof v !== "string" || !v || k === "_meta") continue;
    st.exact.set(k, v);
    if (!/\{[A-Za-z0-9_]+\}/.test(k)) continue;
    const names = [];
    const parts = k.split(/(\{[A-Za-z0-9_]+\})/);
    let lit = "";
    const re = parts.map((p) => {
      const m = /^\{([A-Za-z0-9_]+)\}$/.exec(p);
      if (m) { names.push(m[1]); return "([\\s\\S]*?)"; }
      if (p.length > lit.length) lit = p;
      return p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }).join("");
    if (!JP.test(parts.filter((p) => !/^\{[A-Za-z0-9_]+\}$/.test(p)).join(""))) continue;
    st.pats.push({ re: new RegExp(`^${re}$`), names, out: v, lit, size: k.length - names.join("").length });
  }
  st.pats.sort((a, b) => b.size - a.size);
}
function byPattern(s, depth) {
  for (const p of st.pats) {
    if (p.lit && !s.includes(p.lit)) continue;
    const m = p.re.exec(s);
    if (!m) continue;
    const vals = {};
    let ok = true;
    p.names.forEach((n, i) => {
      const g = m[i + 1];
      const t = lookup(g, depth + 1);
      if (t === undefined && (JP.test(g) || /<\/?[a-zA-Z]/.test(g))) ok = false;
      vals[n] = t ?? g;
    });
    if (!ok) continue;
    return p.out.replace(/\{([A-Za-z0-9_]+)\}/g, (all, n) => (n in vals ? vals[n] : all));
  }
  return undefined;
}
const PREFIX = /^(★ |✓ |⚠ |— |・|▸ |→ |← |\+ |↓ |● )([\s\S]+)$/;
const SEPS = [" — ", " / ", " ・ ", ": ", " → ", "・"];
function byParts(s, depth) {
  let m = PREFIX.exec(s);
  if (m) { const t = lookup(m[2], depth + 1); return t === undefined ? undefined : m[1] + t; }
  m = /^([\s\S]+?)\s*[:：]$/.exec(s);
  if (m) { const t = lookup(m[1], depth + 1); return t === undefined ? undefined : `${t}:`; }
  m = /^\(([\s\S]+)\)$/.exec(s);
  if (m) { const t = lookup(m[1], depth + 1); return t === undefined ? undefined : `(${t})`; }
  m = /^([\s\S]*?[^\s(])(\((?:[^()]|\([^()]*\))*\))$/.exec(s);
  if (m) {
    const a = lookup(m[1], depth + 1), b = lookup(m[2], depth + 1);
    if (a !== undefined && b !== undefined) return `${a} ${b}`;
  }
  for (const sep of SEPS) {
    if (!s.includes(sep)) continue;
    const parts = s.split(sep);
    const out = parts.map((x) => { const mm = /^(\s*)([\s\S]*?)(\s*)$/.exec(x); const t = lookup(mm[2], depth + 1); return t === undefined ? undefined : mm[1] + t + mm[3]; });
    if (out.every((x) => x !== undefined)) return out.join(sep === "・" ? " · " : sep);
  }
  return undefined;
}
function lookup(s, depth = 0) {
  if (!JP.test(s)) return s;
  let out = st.exact.get(s);
  if (out !== undefined) return out;
  if (depth > 4) return undefined;
  out = byPattern(s, depth);
  if (out !== undefined) return out;
  if (s.includes("\n")) {
    const lines = s.split("\n").map((l) => {
      const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(l);
      const t = lookup(m[2], depth + 1);
      return t === undefined ? undefined : m[1] + t + m[3];
    });
    if (lines.every((x) => x !== undefined)) return lines.join("\n");
  }
  return byParts(s, depth);
}
function trText(s, quiet = false) {
  if (!st.active || typeof s !== "string" || !JP.test(s)) return s;
  const c = st.cache.get(s);
  if (c !== undefined) return c;
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s);
  const t = lookup(m[2]);
  if (t === undefined) {
    if (quiet) return s;
    misses.add(m[2]);
    if (m[2].includes("\n")) {
      const r = m[1] + m[2].split("\n").map((l) => { const mm = /^(\s*)([\s\S]*?)(\s*)$/.exec(l); const x = lookup(mm[2]); if (x === undefined && JP.test(mm[2])) misses.add(mm[2]); return x === undefined ? l : mm[1] + x + mm[3]; }).join("\n") + m[3];
      st.cache.set(s, r);
      return r;
    }
    return s;
  }
  const r = m[1] + t + m[3];
  if (st.cache.size > 8000) st.cache.clear();
  st.cache.set(s, r);
  return r;
}
export function T(s, ...args) {
  let r = trText(s);
  if (args.length) r = String(r).replace(/\{(\d+)\}/g, (all, i) => (Number(i) < args.length ? String(args[Number(i)]) : all));
  return r;
}
export const confirm = (msg) => askYesNo(T(msg), { T });
export const alert = (msg) => askNotice(T(msg), { T });
export const prompt = (msg, def) => askText(T(msg), def ?? "", { T });

const origText = new WeakMap();
const setText = new WeakMap();
const origAttr = new WeakMap();
const setAttr = new WeakMap();
const origHtml = new WeakMap();
const setHtml = new WeakMap();
const roots = new Set();

function trTextNode(n) {
  const v = n.nodeValue;
  if (setText.get(n) === v) return;
  if (!JP.test(v)) { origText.delete(n); return; }
  origText.set(n, v);
  const t = trText(v);
  if (t !== v) { setText.set(n, t); n.nodeValue = t; } else setText.delete(n);
}
function trAttr(el, a) {
  const v = el.getAttribute(a);
  if (v == null) return;
  const sa = setAttr.get(el) || {};
  if (sa[a] === v) return;
  const oa = origAttr.get(el) || {};
  if (!JP.test(v)) { delete oa[a]; return; }
  oa[a] = v; origAttr.set(el, oa);
  const t = trText(v);
  if (t !== v) { sa[a] = t; setAttr.set(el, sa); el.setAttribute(a, t); } else delete sa[a];
}
function isMixed(el) {
  let txt = false, inl = false;
  for (const c of el.childNodes) {
    if (c.nodeType === 3) { if (JP.test(c.nodeValue)) txt = true; continue; }
    if (c.nodeType !== 1) continue;
    if (!INLINE.has(c.tagName) || c.id || c.querySelector("*:not(b,strong,i,em,code,br,small,kbd,u,sub,sup)")) return false;
    inl = true;
  }
  return txt && inl;
}
function trMixed(el) {
  const html = el.innerHTML;
  if (setHtml.get(el) === html) return true;
  const t = trText(html, true);
  if (t === html) return false;
  origHtml.set(el, html);
  el.innerHTML = t;
  setHtml.set(el, el.innerHTML);
  return true;
}
function trEl(el) {
  if (SKIP.has(el.tagName) || el.hasAttribute("data-no-i18n")) {
    if (["INPUT", "IMG", "TEXTAREA"].includes(el.tagName)) for (const a of ATTRS) trAttr(el, a);
    return;
  }
  for (const a of ATTRS) if (el.hasAttribute(a)) trAttr(el, a);
  if (el.tagName === "OPTION" && !el.hasAttribute("value")) el.setAttribute("value", el.textContent);
  if (isMixed(el) && trMixed(el)) return;
  for (const c of [...el.childNodes]) {
    if (c.nodeType === 3) trTextNode(c);
    else if (c.nodeType === 1) trEl(c);
  }
}
function trNode(n) {
  const p = n.parentElement;
  if (p && p.hasAttribute?.("data-no-i18n")) return;
  if (p && isMixed(p) && trMixed(p)) return;
  if (n.nodeType === 3) trTextNode(n);
  else if (n.nodeType === 1) trEl(n);
}
function restore(el) {
  if (origHtml.has(el) && setHtml.get(el) === el.innerHTML) {
    el.innerHTML = origHtml.get(el); setHtml.delete(el); origHtml.delete(el);
  }
  const oa = origAttr.get(el);
  if (oa) {
    const sa = setAttr.get(el) || {};
    for (const [a, v] of Object.entries(oa)) if (sa[a] === el.getAttribute(a)) el.setAttribute(a, v);
    setAttr.delete(el); origAttr.delete(el);
  }
  for (const c of [...el.childNodes]) {
    if (c.nodeType === 3) {
      if (origText.has(c) && setText.get(c) === c.nodeValue) c.nodeValue = origText.get(c);
      setText.delete(c); origText.delete(c);
    } else if (c.nodeType === 1) restore(c);
  }
}
function watchRoot(el) {
  if (roots.has(el)) return;
  roots.add(el);
  trEl(el);
  const mo = new MutationObserver((ms) => {
    if (!st.active) return;
    for (const m of ms) {
      if (m.type === "childList") m.addedNodes.forEach(trNode);
      else if (m.type === "characterData") trNode(m.target);
      else if (m.type === "attributes") trAttr(m.target, m.attributeName);
    }
  });
  mo.observe(el, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}
const isOurs = (el) => el?.nodeType === 1 && ((typeof el.id === "string" && el.id.startsWith("cca-")) || el.classList.contains("cca-select-menu"));
function watchBody() {
  for (const el of document.body.children) if (isOurs(el)) watchRoot(el);
  new MutationObserver((ms) => {
    for (const m of ms) m.addedNodes.forEach((el) => { if (isOurs(el)) watchRoot(el); });
    for (const r of [...roots]) if (!r.isConnected) roots.delete(r);
  }).observe(document.body, { childList: true });
}
export function watch(el) { if (el) watchRoot(el); }

async function comfyLocale() {
  try {
    const r = await api.fetchApi("/settings/Comfy.Locale", { cache: "no-store" });
    if (r.ok) { const v = await r.json(); if (typeof v === "string" && v) return v; }
  } catch { }
  return navigator.language || "en";
}
function apply(data) {
  const prev = st.lang;
  st.lang = data.lang || "ja";
  st.choice = data.choice || "auto";
  st.packs = data.packs?.length ? data.packs : st.packs;
  compile(data.strings || {});
  st.active = st.exact.size > 0;
  misses.clear();
  document.documentElement.dataset.ccaLang = st.lang;
  return prev !== st.lang;
}
async function fetchPack(body) {
  const comfy = await comfyLocale();
  const r = body
    ? await api.fetchApi("/cca_generator/i18n", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, comfy }) })
    : await api.fetchApi(`/cca_generator/i18n?comfy=${encodeURIComponent(comfy)}`, { cache: "no-store" });
  if (!r.ok) throw new Error(`/cca_generator/i18n: ${r.status}`);
  return r.json();
}
export const ready = (async () => {
  const timeout = new Promise((_, ng) => setTimeout(() => ng(new Error("timeout")), 4000));
  try { apply(await Promise.race([fetchPack(), timeout])); } catch (e) { console.warn("[CCA Generator] 言語パックを読めませんでした:", e); }
  if (document.body) watchBody();
  else window.addEventListener("DOMContentLoaded", watchBody, { once: true });
})();
export async function setChoice(c) {
  const data = await fetchPack({ choice: c });
  for (const r of roots) restore(r);
  apply(data);
  for (const r of roots) trEl(r);
  for (const fn of listeners) { try { fn(st.lang); } catch (e) { console.error(e); } }
  return st.lang;
}
export async function recheck() {
  if (st.choice !== "auto") return;
  const data = await fetchPack();
  if (data.lang === st.lang) return;
  for (const r of roots) restore(r);
  apply(data);
  for (const r of roots) trEl(r);
  for (const fn of listeners) { try { fn(st.lang); } catch (e) { console.error(e); } }
}

window.CCA_I18N = { T, misses, lang, choice, packs, setChoice, state: st };

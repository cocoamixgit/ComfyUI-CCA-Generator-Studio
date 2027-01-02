import "./cca_dbg.js";
import "./cca_keepscroll.js";
import { api } from "../../scripts/api.js";
import { hoverPreview, hoverText, hidePreview, mediaKind } from "./cca_hoverpv.js";
const KEY = "cca_generator.theme";
export const THEMES = [];
let themesLoading = null;
export function loadThemes(reload = false) {
  if (themesLoading && !reload) return themesLoading;
  const bust = reload ? `?t=${Date.now()}` : "";
  themesLoading = (async () => {
    let files = [], user = [];
    try {
      const r = await api.fetchApi("/cca_generator/themes", { cache: "no-store" });
      const j = await r.json();
      files = j.files || []; user = j.user || [];
      FONTS = j.fonts && typeof j.fonts === "object" ? j.fonts : {};
    } catch (e) { console.warn("[CCA Generator] テーマの一覧を読めませんでした:", e); }
    const base = new URL("./themes/", import.meta.url);
    const imp = (url, f) => import(url).then((m) => m.default)
      .catch((e) => { console.warn(`[CCA Generator] テーマ ${f} を読めませんでした:`, e); return null; });
    const ubust = `?t=${Date.now()}`;
    const list = await Promise.all([...files.map((f) => imp(new URL(f, base).href + bust, f)),
      ...user.map((f) => imp(api.apiURL(`/cca_generator/themes/user/${encodeURIComponent(f)}`) + ubust, f))]);
    const byId = new Map();
    for (const t of list) if (t && typeof t === "object" && t.id) byId.set(t.id, t);
    const ok = [...byId.values()];
    ok.sort((a, b) => (a.order ?? 9999) - (b.order ?? 9999) || String(a.id).localeCompare(String(b.id)));
    if (!ok.some((t) => t.id === "classic")) ok.push({ id: "classic", name: "クラシック", light: false, classic: true, order: 9999 });
    THEMES.splice(0, THEMES.length, ...ok);
    return THEMES;
  })();
  return themesLoading;
}
const DEFAULT = "cca10";
let cur = null;
const cache = new Map();

const hex = (h) => {
  let s = String(h).replace("#", "");
  if (s.length <= 4) s = [...s].map((c) => c + c).join("");
  return [0, 2, 4, 6].map((i) => (i === 6 && s.length < 8 ? 255 : parseInt(s.slice(i, i + 2), 16)));
};
function rgb2hsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function hsl2rgb(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [r, g, b].map((v) => Math.round((v + m) * 255));
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const PENCIL = [0, 28, 52, 120, 188, 222, 282];
const hueDist = (a, b) => { const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d); };
function ramp(th, l) {
  const t = clamp((l - 0.05) / 0.88, 0, 1), e = t * t * (3 - 2 * t) * 0.35 + t * 0.65;
  const a = hex(th.bg), b = hex(th.fg);
  return a.map((v, i) => Math.round(v + (b[i] - v) * e));
}
function mapRGB(th, r, g, b, a) {
  if (a < 1 && ((r === 0 && g === 0 && b === 0) || (r === 255 && g === 255 && b === 255))) return null;
  const [h, s, l] = rgb2hsl(r, g, b);
  const base = ramp(th, l);
  if (s < 0.2 || (s < 0.35 && (l < 0.2 || l > 0.85))) return base;
  const teal = Math.abs(h - 172) < 24, blue = h >= 196 && h <= 255, yellow = h >= 38 && h <= 58;
  let H = h, S = s;
  let A = base[3];
  const hit = th.hueMap?.find(([c]) => hueDist(c, h) < 28);
  const hitMode = hit?.[2];
  if (teal || blue || yellow) { const src = hex((teal || blue) ? th.accent : th.accent2), [ah, as] = rgb2hsl(...src); H = ah; S = Math.max(0.25, Math.min(as, s)); A = src[3]; }
  else if (hit) { const src = hex(hit[1]), [ah, as] = rgb2hsl(...src); H = ah; S = Math.max(0.35, Math.min(as, s)); A = src[3]; }
  else if (th.rainbow) { H = PENCIL.reduce((p, q) => (hueDist(q, h) < hueDist(p, h) ? q : p)); S = Math.max(S, 0.75); }
  const bl = rgb2hsl(...base)[2];
  if (l < 0.26 || l > 0.84) return [...hsl2rgb(H, Math.min(S, hitMode ? 0.22 : 0.5), bl), A];
  if (teal || blue) { const [, , al] = rgb2hsl(...hex(th.accent)); return [...hsl2rgb(H, S, clamp(al + (l - 0.4) * 0.8, 0.2, 0.8)), A]; }
  if (hit && hitMode === "dark") return [...hsl2rgb(H, S, 0.24), A];
  if (hit && hitMode === "pale") return [...hsl2rgb(H, S, 0.68), A];
  return [...hsl2rgb(H, S, th.light ? clamp(1.05 - l, 0.3, 0.55) : l), A];
}
const toHex = ([r, g, b]) => `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
const fmt = (v, a) => { const A = ((v[3] ?? 255) / 255) * a; return A >= 0.999 ? toHex(v) : `rgba(${v[0]},${v[1]},${v[2]},${Math.round(A * 1000) / 1000})`; };
function mapToken(tok, th) {
  const k = `${th.id}|${tok}`;
  if (cache.has(k)) return cache.get(k);
  let r, g, b, a = 1, out = tok;
  const m = /^#([0-9a-f]{3,8})$/i.exec(tok);
  if (m) {
    let s = m[1];
    if (s.length === 3 || s.length === 4) s = [...s].map((c) => c + c).join("");
    [r, g, b] = [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16));
    if (s.length === 8) a = parseInt(s.slice(6, 8), 16) / 255;
    const v = mapRGB(th, r, g, b, a);
    if (v) out = fmt(v, a);
  } else {
    const p = tok.slice(tok.indexOf("(") + 1, -1).split(/[\s,/]+/).filter(Boolean).map(Number);
    [r, g, b] = p; a = p.length > 3 ? p[3] : 1;
    if ([r, g, b].every(Number.isFinite)) {
      const v = mapRGB(th, r, g, b, a);
      if (v) out = fmt(v, a);
    }
  }
  cache.set(k, out);
  return out;
}
const COLOR = /(^|[:,\s(])(#[0-9a-fA-F]{3,8}|rgba?\([^)]*\))(?![0-9a-zA-Z_-])/g;
let FONTS = {}, fontRes = null, fontTried = false, uiFont = { fam: "", scale: 1, prompt: 0 }, fontSig = "";
export function themeFontOf(id = themeChoice()) { return { font: "", size: 100, prompt: 0, ...(FONTS[id] || {}) }; }
export function setFontResolver(r) { fontRes = r; applyFont(); }
export async function saveThemeFont(id, v) {
  const r = await api.fetchApi("/cca_generator/themes/font", { method: "POST", body: JSON.stringify({ id, ...v }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `${r.status}`);
  FONTS = j.fonts || FONTS;
  applyFont();
}
function syncFont() {
  const f = themeFontOf();
  let fam = "";
  if (f.font && fontRes) {
    fam = String(fontRes.css(f.font) || "").replace(/,\s*sans-serif\s*$/, "").trim();
    if (!fam && !fontTried) { fontTried = true; Promise.resolve(fontRes.load()).then(() => applyFont()).catch(() => {}); }
  }
  const next = { fam, scale: Math.max(0.5, Math.min(2, (Number(f.size) || 100) / 100)), prompt: Math.max(0, Math.min(64, Number(f.prompt) || 0)) };
  const sig = JSON.stringify(next);
  if (sig === fontSig) return false;
  uiFont = next; fontSig = sig;
  return true;
}
export function applyFont() {
  if (!syncFont()) return;
  all();
  promptCss();
  refreshCustomSelects();
}
function promptCss() {
  let st = document.getElementById("cca-theme-font");
  if (!st) { st = document.createElement("style"); st.id = "cca-theme-font"; document.head.appendChild(st); }
  st.textContent = uiFont.prompt ? `#cca-ui textarea{font-size:${uiFont.prompt}px !important}` : "";
}
const FONT_SKIP = /textarea\.tedit|\.msp\b/;
const FONT_SHORT = /(font\s*:\s*(?:(?:italic|oblique|normal|bold|bolder|lighter|small-caps|\d{3})\s+)*)([\d.]+)px(?:\s*\/\s*([\d.]+)px)?/g;
const FONT_SIZE = /(font-size\s*:\s*)([\d.]+)px/g;
function withFont(text) {
  const { fam, scale } = uiFont;
  if (!fam && scale === 1) return text;
  const k = (v) => `${Math.round(parseFloat(v) * scale * 100) / 100}px`;
  return text.replace(/([^{}]+)\{([^{}]*)\}/g, (rule, sel, body) => {
    if (FONT_SKIP.test(sel)) return rule;
    let b = body;
    if (scale !== 1) b = b.replace(FONT_SHORT, (m, pre, sz, lh) => pre + k(sz) + (lh ? `/${k(lh)}` : "")).replace(FONT_SIZE, (m, pre, sz) => pre + k(sz));
    if (fam) b = b.replace(/(font(?:-family)?\s*:[^;{}]*?)(?=system-ui)/g, `$1${fam},`);
    return `${sel}{${b}}`;
  });
}
export function mapCss(text, th = cur) {
  if (!th || !text) return text;
  return fixTextColors(text.replace(COLOR, (all, pre, tok) => pre + mapToken(tok, th)), th);
}
const lumOf3 = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const ratioOf = (a, b) => { const x = lumOf3(a), y = lumOf3(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const TEXT_DECL = /(^|[{;\s])(color\s*:\s*)([^;}]+)/g;
const bgColorOf = (t) => { const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?/i.exec(t); return m ? [+m[1], +m[2], +m[3], m[4] == null ? 255 : +m[4] * 255] : hex(t); };
const BG_DECL = /(?:^|[;\s{])background(?:-color)?\s*:\s*([^;}]+)/i;
function fixTextColors(text, th) {
  if (th.textContrast === false) return text;
  const card = hex(th.vars?.["--card"] || th.bg), fg = hex(th.fg);
  if (!card || !fg) return text;
  // each rule is checked against its own background when it paints one (a light label on a dark chip stays light);
  // otherwise against the card color
  return text.replace(/([^{}]*)\{([^{}]*)\}/g, (rule, sel, body) => {
    let ground = card, own = false;
    const bm = BG_DECL.exec(body), tk = bm && /#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/i.exec(bm[1]), bc = tk && bgColorOf(tk[0]);
    if (bc) { const ba = (bc[3] ?? 255) / 255; if (ba >= 0.5) own = true, ground = [0, 1, 2].map((i) => bc[i] * ba + card[i] * (1 - ba)); }
    const target = ratioOf(fg, ground) >= 4.5 ? fg : lumOf3(ground) < 0.18 ? [255, 255, 255] : [0, 0, 0];
    return sel + "{" + body.replace(TEXT_DECL, (all, pre, prop, val) => pre + prop + val.replace(COLOR, (m, p2, tok) => {
      const c = bgColorOf(tok);  // a color already mapped by the theme can be rgba()
      if (!c || c.some((v) => !Number.isFinite(v))) return m;
      const a = (c[3] ?? 255) / 255;
      const eff = (x) => [0, 1, 2].map((i) => x[i] * a + ground[i] * (1 - a));
      const r0 = ratioOf(eff(c), ground);
      if (r0 >= 4.5 || (r0 < 1.6 && !own)) return m;  // on its own background, even a nearly invisible text is fixed
      for (let t = 0.1; t <= 1.001; t += 0.1) {
        const n = [0, 1, 2].map((i) => Math.round(c[i] + (target[i] - c[i]) * t));
        if (ratioOf(eff(n), ground) >= 4.5 || t > 0.95) return p2 + fmt([...n, c[3] ?? 255], 1);
      }
      return m;
    })) + "}";
  });
}

const ROOT = '#cca-ui, #cca-vedit, #cca-imged, #cca-3d, [id^="cca-"], [class^="cca-"], [class*=" cca-"]';
const SKIP = '.stage, [data-c="stage"], [data-no-theme]';
const styleOrig = new WeakMap(), attrRec = new WeakMap();
function doStyle(st) {
  if (st.id === "cca-theme-deco" || st.id === "cca-disabled-check" || st.id === "cca-theme-font" || st.id === "cca-word-paper") return;
  if (!styleOrig.has(st)) { if (!/#cca-|\.cca-/.test(st.textContent)) return; styleOrig.set(st, st.textContent); }
  const want = withFont(mapCss(styleOrig.get(st)));
  if (st.textContent !== want) { st.__ccaSet = want; st.textContent = want; }
}
function doAttr(el) {
  const v = el.getAttribute("style");
  if (v == null) return;
  let rec = attrRec.get(el);
  if (rec && v === rec.mapped) { if (rec.th === cur) return; } else rec = { orig: v };
  if (!rec.orig || !/#|rgb/.test(rec.orig) || !el.closest(ROOT) || el.closest(SKIP)) { attrRec.delete(el); return; }
  rec.mapped = mapCss(rec.orig); rec.th = cur;
  attrRec.set(el, rec);
  if (v !== rec.mapped) el.setAttribute("style", rec.mapped);
}
function doTree(n) {
  if (n.nodeType !== 1) return;
  if (n.tagName === "STYLE") { doStyle(n); return; }
  if (n.hasAttribute("style")) doAttr(n);
  for (const e of n.querySelectorAll("[style]")) doAttr(e);
  for (const s of n.querySelectorAll("style")) doStyle(s);
}
function all() {
  for (const s of document.querySelectorAll("style")) doStyle(s);
  for (const r of document.querySelectorAll(ROOT)) for (const e of [r, ...r.querySelectorAll("[style]")]) doAttr(e);
}
const ONFG_ATTR = "data-cca-onfg";
function rgbaOf(css) {
  const m = /^(rgba?|color)\(([^)]*)\)/.exec(css || "");
  if (!m) return null;
  const n = m[2].replace("srgb", "").split(/[\s,/]+/).filter(Boolean).map(Number);
  if (n.length < 3 || n.slice(0, 3).some(Number.isNaN)) return null;
  const k = m[1] === "color" ? 255 : 1;
  return [n[0] * k, n[1] * k, n[2] * k, n.length > 3 && !Number.isNaN(n[3]) ? n[3] : 1];
}
function lumOf([r, g, b]) {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function markOnFg(root) {
  if (!cur?.onFg || !root || root.nodeType !== 1) return;
  for (const b of root.tagName === "BUTTON" ? [root] : root.querySelectorAll("button")) {
    if (b.classList.contains("on") || b.hasAttribute(ONFG_ATTR) || !b.closest(ROOT) || b.closest(SKIP)) continue;
    const cs = getComputedStyle(b), bg = rgbaOf(cs.backgroundColor), fg = rgbaOf(cs.color);
    if (bg && fg && bg[3] >= 0.5 && lumOf(bg) < 0.18 && lumOf(fg) < 0.35) b.setAttribute(ONFG_ATTR, "");
  }
}
function refreshOnFg() {
  for (const b of document.querySelectorAll(`[${ONFG_ATTR}]`)) b.removeAttribute(ONFG_ATTR);
  markOnFg(document.documentElement);
}
const SELECT_VARS = {
  bg: "--sel-bg", fg: "--sel-fg", border: "--sel-border", arrow: "--sel-arrow",
  menuBg: "--sel-menu-bg", menuFg: "--sel-menu-fg", menuBorder: "--sel-menu-border",
  hoverBg: "--sel-hover-bg", hoverFg: "--sel-hover-fg",
  selectedBg: "--sel-selected-bg", selectedFg: "--sel-selected-fg",
  groupFg: "--sel-group-fg",
  group1Bg: "--sel-grp-1", group2Bg: "--sel-grp-2", group3Bg: "--sel-grp-3", group4Bg: "--sel-grp-4", group5Bg: "--sel-grp-5",
  group1Bar: "--sel-grp-bar-1", group2Bar: "--sel-grp-bar-2", group3Bar: "--sel-grp-bar-3", group4Bar: "--sel-grp-bar-4", group5Bar: "--sel-grp-bar-5"
};
const MENU_VARS = ["--text", "--muted", "--border", "--card", "--card2", "--accent", "--accent-fg", ...Object.values(SELECT_VARS)];
const customSelects = new WeakMap();
let fontPreviewFn = null;
export function setFontPreview(fn) { fontPreviewFn = fn; }
function fontPv(select, v, el) {
  if (select.getAttribute("data-font-preview") === "edge") {
    if (!v) { el.style.fontFamily = ""; el.style.fontWeight = ""; el.style.fontStyle = ""; return; }
    if (v.startsWith("n:")) { el.style.fontFamily = `"${v.slice(2)}",` + '"Yu Mincho","Hiragino Mincho ProN","MS Mincho",serif'; return; }
    if (fontPreviewFn) fontPreviewFn(v.slice(2), el);
    return;
  }
  if (select.getAttribute("data-font-preview") === "family") { el.style.fontFamily = (v ? `"${v}",` : "") + '"Yu Mincho","Hiragino Mincho ProN","MS Mincho",serif'; return; }
  if (fontPreviewFn) fontPreviewFn(v, el);
}
// 一覧の項目に、見た目の見本の絵を出す(data-draw-preview="名前" の選択欄)。fn(項目の値, canvas)
const drawPvs = new Map();
export function setDrawPreview(name, fn) { drawPvs.set(name, fn); }
const FONT_SAMPLE = "あいうえお 永 Abc 123";

const noExt = (t) => String(t ?? "").replace(/\.(safetensors|ckpt|pt|pth|gguf|bin|sft|onnx)(?=$|[\s(（\[])/gi, "");
function initCustomSelects() {
  const roots = LOOK_ROOTS;

  let style = document.getElementById("cca-custom-select-style");
  if (!style) {
    style = document.createElement("style");
    style.id = "cca-custom-select-style";
    style.textContent = `
      .cca-select-wrap {
        position: relative;
        display: inline-flex;
        vertical-align: middle;
        min-width: 0;
      }
      .cca-select-wrap:has(> select.hide) {
        display: none !important;
      }
      .cca-select-native {
        position: absolute !important;
        width: 1px !important;
        height: 1px !important;
        opacity: 0 !important;
        pointer-events: none !important;
        overflow: hidden !important;
      }
      .cca-select-button {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        width: 100%;
        min-width: 0;
        cursor: pointer;
        text-align: left;
        color: var(--text, inherit);
      }
      .cca-select-button:disabled {
        cursor: not-allowed;
        opacity: .55;
      }
      .cca-select-label {
        display: inline-grid;
        min-width: 0;
        white-space: nowrap;
      }
      .cca-select-label span {
        grid-area: 1 / 1;
        min-width: 0;
      }
      .cca-select-label-text {
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .cca-select-label-sizer {
        visibility: hidden;
        height: 0;
        overflow: hidden;
      }
      .cca-select-arrow {
        flex: none;
      }
      .cca-select-menu.fontpv { max-height: min(460px, 70vh); }
      .cca-select-menu.fontpv .cca-select-option { display: block; }
      .cca-select-fname { display: block; font-size: 11px; line-height: 1.3; }
      .cca-select-dsample { display: block; width: 100%; height: 46px; margin-top: 3px; border-radius: 5px; background: color-mix(in srgb, var(--sel-menu-fg, var(--text, CanvasText)) 50%, var(--sel-menu-bg, var(--card, Canvas))); }
      .cca-select-fsample { display: block; font-size: 21px; line-height: 1.35; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .cca-select-menu {
        position: fixed;
        z-index: 2147483000;
        overflow-y: auto;
        max-height: 320px;
        padding: 4px;
        border: 1px solid var(--sel-menu-border, var(--border, #888));
        border-radius: 6px;
        background: var(--sel-menu-bg, var(--card, Canvas));
        color: var(--sel-menu-fg, var(--text, CanvasText));
        box-shadow: 0 5px 18px rgba(0,0,0,.28);
      }
      .cca-select-filter {
        position: sticky;
        top: 0;
        z-index: 1;
        display: block;
        width: 100%;
        box-sizing: border-box;
        margin: 0 0 4px;
        padding: 6px 8px;
        border: 1px solid var(--sel-menu-border, var(--border, #888));
        border-radius: 6px;
        background: var(--sel-menu-bg, var(--card, Canvas));
        color: var(--sel-menu-fg, var(--text, CanvasText));
        font: inherit;
      }
      .cca-select-none {
        padding: 8px 9px;
        opacity: .7;
      }
      .cca-select-option {
        display: block;
        width: 100%;
        padding: 6px 9px;
        border: 0;
        border-radius: 4px;
        background: transparent;
        color: inherit;
        text-align: left;
        white-space: normal;
        cursor: pointer;
      }
      .cca-select-option:hover,
      .cca-select-option:focus {
        background: var(--sel-hover-bg, var(--card2, color-mix(in srgb, currentColor 18%, transparent))) !important;
        color: var(--sel-hover-fg, var(--text, inherit)) !important;
      }

      .cca-select-option[aria-selected="true"] {
        background: var(--sel-selected-bg, var(--accent, Highlight)) !important;
        color: var(--sel-selected-fg, var(--accent-fg, HighlightText)) !important;
      }
      .cca-select-option:disabled {
        opacity: .45;
        cursor: not-allowed;
      }
      .cca-select-group {
        padding: 7px 9px 3px;
        color: var(--sel-group-fg, var(--muted, inherit));
        font-size: .85em;
        font-weight: bold;
      }
      .cca-select-menu [data-grp] { position: relative; padding-left: 13px; --g: 67; }
      .cca-select-menu [data-grp="2"] { --g: 134; }
      .cca-select-menu [data-grp="3"] { --g: 201; }
      .cca-select-menu [data-grp="4"] { --g: 268; }
      .cca-select-menu [data-grp="5"] { --g: 335; }
      .cca-select-menu [data-grp="1"] { --bar: var(--sel-grp-bar-1, hsl(var(--g) 70% 60%)); background-color: var(--sel-grp-1, hsl(var(--g) 70% 60% / .10)); }
      .cca-select-menu [data-grp="2"] { --bar: var(--sel-grp-bar-2, hsl(var(--g) 70% 60%)); background-color: var(--sel-grp-2, hsl(var(--g) 70% 60% / .10)); }
      .cca-select-menu [data-grp="3"] { --bar: var(--sel-grp-bar-3, hsl(var(--g) 70% 60%)); background-color: var(--sel-grp-3, hsl(var(--g) 70% 60% / .10)); }
      .cca-select-menu [data-grp="4"] { --bar: var(--sel-grp-bar-4, hsl(var(--g) 70% 60%)); background-color: var(--sel-grp-4, hsl(var(--g) 70% 60% / .10)); }
      .cca-select-menu [data-grp="5"] { --bar: var(--sel-grp-bar-5, hsl(var(--g) 70% 60%)); background-color: var(--sel-grp-5, hsl(var(--g) 70% 60% / .10)); }
      .cca-select-menu [data-grp]::before { content: ""; position: absolute; left: 0; top: 4px; bottom: 4px; width: 3px; background: var(--bar); }
      .cca-select-lic {
        margin-left: 6px;
      }
      .cca-select-note {
        display: block;
        margin-top: 1px;
        font-size: 12px;
        font-weight: 400;
        line-height: 1.35;
        opacity: .75;
      }
      .cca-select-arrow {
        color: var(--sel-arrow, inherit);
      }
    `;
    document.head.appendChild(style);
  }

  document.querySelectorAll(`:is(${roots}) select:not([multiple]):not([size]):not([data-lorapick])`).forEach(select => {
    if (customSelects.has(select)) return;

    const rect = select.getBoundingClientRect();
    const cs = getComputedStyle(select);

    const wrap = document.createElement("span");
    wrap.className = "cca-select-wrap";
    const fixedWidth = rect.width > 0
      ? `${rect.width}px`
      : (cs.width && cs.width !== "auto" ? cs.width : "");
    wrap.style.width = fixedWidth;
    wrap.style.flex = cs.flex;
    wrap.style.minWidth = fixedWidth ? cs.minWidth : "max-content";
    wrap.style.maxWidth = cs.maxWidth !== "none" ? cs.maxWidth : "100%";

    const button = document.createElement("button");
    button.type = "button";
    button.className = "cca-select-button";
    button.setAttribute("data-no-theme", "");
    button.disabled = select.disabled;

    for (const prop of [
      "font", "fontFamily", "fontSize", "fontWeight",
      "lineHeight", "color", "backgroundColor", "border",
      "borderRadius", "padding", "boxSizing", "minHeight",
      "letterSpacing"
    ]) {
      button.style[prop] = cs[prop];
    }

    button.style.width = "100%";
    button.style.height = rect.height > 0 ? `${rect.height}px` : "";

    const label = document.createElement("span");
    label.className = "cca-select-label";
    const labelText = document.createElement("span");
    labelText.className = "cca-select-label-text";
    const labelSizers = document.createElement("span");
    labelSizers.className = "cca-select-label-sizers";
    labelSizers.style.display = "contents";
    labelSizers.setAttribute("aria-hidden", "true");
    label.append(labelText, labelSizers);
    let sizerKey = null;
    const arrow = document.createElement("span");
    arrow.className = "cca-select-arrow";
    arrow.textContent = "▾";
    arrow.setAttribute("aria-hidden", "true");
    button.append(label, arrow);

    const menu = document.createElement("div");
    menu.className = "cca-select-menu";
    menu.setAttribute("data-no-theme", "");
    menu.setAttribute("role", "listbox");
    menu.hidden = true;
    hoverPreview(menu, ".cca-select-option", (it) => it.dataset.pv || "");
    hoverText(menu, ".cca-select-option[data-pvt]", (it) => (select._ccaPvText ? select._ccaPvText(it.dataset.pvt) : null));

    function sync() {
      const text = noExt(select.selectedOptions[0]?.textContent ?? "");
      if (labelText.textContent !== text) labelText.textContent = text;
      if (select.hasAttribute("data-font-preview") && (fontPreviewFn || ["family", "edge"].includes(select.getAttribute("data-font-preview"))) && labelText._fk !== select.value) { labelText._fk = select.value; try { fontPv(select, select.value, labelText); } catch { } }
      button.disabled = select.disabled;

      const texts = Array.from(select.options, o => noExt(o.textContent));
      const key = texts.join("\n");
      if (key !== sizerKey) {
        sizerKey = key;
        labelSizers.replaceChildren(...texts.map(t => {
          const s = document.createElement("span");
          s.className = "cca-select-label-sizer";
          s.textContent = t;
          return s;
        }));
      }
    }

    function refresh() {
      const c = getComputedStyle(select);
      for (const prop of ["color", "backgroundColor", "border", "fontFamily", "fontSize", "lineHeight"]) button.style[prop] = c[prop];
    }

    function close() {
      hidePreview();
      menu.hidden = true;
      button.setAttribute("aria-expanded", "false");
    }

    function open() {
      sync();
      menu.replaceChildren();
      let hasNote = false;
      let filter = null;
      const fontPvOn = select.hasAttribute("data-font-preview") && (!!fontPreviewFn || ["family", "edge"].includes(select.getAttribute("data-font-preview")));
      const drawPv = drawPvs.get(select.getAttribute("data-draw-preview")) || null, pvOn = fontPvOn || !!drawPv;
      menu.classList.toggle("fontpv", pvOn);
      menu._io?.disconnect();
      menu._io = pvOn ? new IntersectionObserver((ents) => {
        for (const en of ents) {
          if (!en.isIntersecting) continue;
          menu._io.unobserve(en.target);
          try { if (drawPv) drawPv(en.target.dataset.fv, en.target); else fontPv(select, en.target.dataset.fv, en.target); } catch { }
        }
      }, { root: menu, rootMargin: "120px 0px" }) : null;
      if (select.closest("#cca-ui, #cca-dirs, #cca-guide") || pvOn) {
        filter = document.createElement("input");
        filter.type = "text";
        filter.className = "cca-select-filter";
        filter.placeholder = "絞り込み(文字を入力)";
        filter.setAttribute("autocomplete", "off");
        menu.appendChild(filter);
      }

      const addOption = (option, index) => {
        const item = document.createElement("button");
        item.type = "button";
        item.className = "cca-select-option";
        item.setAttribute("role", "option");
        item.setAttribute(
          "aria-selected",
          String(index === select.selectedIndex)
        );
        const note = option.dataset?.note || "";
        const lic = option.dataset?.licHtml || "";
        if (note || lic) {
          const name = document.createElement("span");
          name.className = "cca-select-name";
          name.textContent = option.textContent;
          item.appendChild(name);
          if (lic) {
            const badge = document.createElement("span");
            badge.className = "cca-select-lic";
            badge.innerHTML = lic;
            item.appendChild(badge);
          }
          if (note) {
            const nt = document.createElement("span");
            nt.className = "cca-select-note";
            nt.textContent = note;
            item.appendChild(nt);
            item.title = `${option.textContent} — ${note}`;
            hasNote = true;
          }
        } else if (drawPv && option.value) {
          const name = document.createElement("span");
          name.className = "cca-select-fname";
          name.textContent = option.textContent;
          const pic = document.createElement("canvas");
          pic.className = "cca-select-dsample";
          pic.dataset.fv = option.value;
          item.append(name, pic);
          item.title = option.textContent;
          menu._io.observe(pic);
        } else if (fontPvOn) {
          const name = document.createElement("span");
          name.className = "cca-select-fname";
          name.textContent = option.textContent;
          const sample = document.createElement("span");
          sample.className = "cca-select-fsample";
          sample.textContent = select.dataset.fontSample || FONT_SAMPLE;
          sample.dataset.fv = option.value;
          item.append(name, sample);
          item.title = option.textContent;
          menu._io.observe(sample);
        } else {
          item.textContent = noExt(option.textContent);
        }
        item.disabled = option.disabled;
        if (mediaKind(option.value)) item.dataset.pv = option.value;
        if (option.hasAttribute("data-pvt") && option.value) item.dataset.pvt = option.value;

        item.addEventListener("click", () => {
          select.selectedIndex = index;
          select.dispatchEvent(new Event("input", { bubbles: true }));
          select.dispatchEvent(new Event("change", { bubbles: true }));
          sync();
          close();
          button.focus({ preventScroll: true });
        });

        menu.appendChild(item);
      };

      let grpNo = 0;
      Array.from(select.children).forEach(child => {
        if (child.tagName === "OPTGROUP") {
          grpNo += 1;
          const gk = /^[1-5]$/.test(child.dataset.grp || "") ? child.dataset.grp : "";
          const heading = document.createElement("div");
          heading.className = "cca-select-group";
          heading.textContent = child.label;
          if (gk) heading.dataset.grp = gk;
          menu.appendChild(heading);

          Array.from(child.children).forEach(option => {
            const before = menu.children.length;
            addOption(option, Array.from(select.options).indexOf(option));
            if (gk && menu.children.length > before) menu.lastElementChild.dataset.grp = gk;
          });
        } else if (child.tagName === "OPTION") {
          addOption(child, Array.from(select.options).indexOf(child));
        }
      });

      const vs = getComputedStyle(wrap);
      for (const n of MENU_VARS) {
        const v = vs.getPropertyValue(n).trim();
        if (v) menu.style.setProperty(n, v);
        else menu.style.removeProperty(n);
      }

      const r = button.getBoundingClientRect();
      menu.style.minWidth = `${r.width}px`;
      if (pvOn) {
        const nw = Math.min(window.innerWidth - 16, Math.max(r.width, 360));
        menu.style.width = `${nw}px`;
        menu.style.maxWidth = `${nw}px`;
        menu.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - nw - 8))}px`;
      } else if (hasNote) {
        const nw = Math.min(window.innerWidth - 16, Math.max(r.width, 300));
        menu.style.width = `${nw}px`;
        menu.style.maxWidth = `${nw}px`;
        menu.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - nw - 8))}px`;
      } else {
        menu.style.width = "max-content";
        menu.style.maxWidth = `${Math.max(r.width, window.innerWidth - r.left - 8)}px`;
        menu.style.left = `${r.left}px`;
      }

      const place = () => {
        const menuHeight = menu.offsetHeight;
        const below = window.innerHeight - r.bottom;
        menu.style.top = below >= menuHeight + 8
          ? `${r.bottom + 3}px`
          : `${Math.max(4, r.top - menuHeight - 3)}px`;
      };
      menu.style.visibility = "hidden";
      menu.hidden = false;
      place();
      menu.style.visibility = "";
      button.setAttribute("aria-expanded", "true");

      if (filter) {
        const none = document.createElement("div");
        none.className = "cca-select-none";
        none.textContent = "一致するものがありません";
        none.style.display = "none";
        menu.appendChild(none);
        filter.addEventListener("input", () => {
          const q = filter.value.trim().toLowerCase();
          let head = null, headShown = false, any = false;
          for (const el of menu.children) {
            if (el.classList.contains("cca-select-group")) { head = el; headShown = false; el.style.display = q ? "none" : ""; continue; }
            if (!el.classList.contains("cca-select-option")) continue;
            const hit = !q || el.textContent.toLowerCase().includes(q) || (el.title || "").toLowerCase().includes(q);
            el.style.display = hit ? "" : "none";
            if (hit) { any = true; if (head && !headShown) { head.style.display = ""; headShown = true; } }
          }
          none.style.display = any ? "none" : "";
          place();
        });
        filter.addEventListener("keydown", event => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          const first = [...menu.querySelectorAll(".cca-select-option:not(:disabled)")].find(x => x.style.display !== "none");
          first?.click();
        });
        filter.focus({ preventScroll: true });
      }

      const selected = menu.querySelector('[aria-selected="true"]');
      if (selected) menu.scrollTop = Math.max(0, selected.offsetTop + selected.offsetHeight - menu.clientHeight + 4);
    }

    button.setAttribute("aria-haspopup", "listbox");
    button.setAttribute("aria-expanded", "false");

    button.addEventListener("click", () => {
      if (menu.hidden) open();
      else close();
    });

    button.addEventListener("keydown", event => {
      if ((event.key === "ArrowDown" || event.key === "ArrowUp") && !event.altKey && menu.hidden) {
        event.preventDefault();
        event.stopPropagation();
        const opts = [...select.options];
        let i = select.selectedIndex;
        for (;;) {
          i += event.key === "ArrowDown" ? 1 : -1;
          if (i < 0 || i >= opts.length) return;
          if (!opts[i].disabled) break;
        }
        select.selectedIndex = i;
        select.dispatchEvent(new Event("input", { bubbles: true }));
        select.dispatchEvent(new Event("change", { bubbles: true }));
        sync();
        return;
      }
      if (event.key === "Enter" || event.key === " " || (event.key === "ArrowDown" && event.altKey)) {
        event.preventDefault();
        open();
        menu.querySelector('[aria-selected="true"]')?.focus();
      }
    });

    menu.addEventListener("keydown", event => {
      const items = [...menu.querySelectorAll(".cca-select-option:not(:disabled)")].filter(x => x.style.display !== "none");
      const current = items.indexOf(document.activeElement);

      if (event.key === "Escape") {
        close();
        button.focus({ preventScroll: true });
      } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const next = event.key === "ArrowDown"
          ? Math.min(current + 1, items.length - 1)
          : Math.max(current - 1, 0);
        items[next]?.focus();
      }
    });

    document.addEventListener("pointerdown", event => {
      if (!wrap.contains(event.target) && !menu.contains(event.target)) {
        close();
      }
    });

    select.addEventListener("change", sync);
    select.addEventListener("input", sync);
    new MutationObserver(() => sync()).observe(select, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled", "selected", "label"], characterData: true });
    for (const prop of ["value", "selectedIndex"]) {
      const d = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, prop);
      if (d?.set) Object.defineProperty(select, prop, { configurable: true, get() { return d.get.call(this); }, set(v) { d.set.call(this, v); sync(); } });
    }

    select.before(wrap);
    wrap.append(button, select);
    document.body.appendChild(menu);
    select.classList.add("cca-select-native");

    customSelects.set(select, { wrap, button, menu, sync, refresh });
    sync();
  });
}
function refreshCustomSelects() {
  for (const s of document.querySelectorAll("select.cca-select-native")) customSelects.get(s)?.refresh();
}
let obs = null;
function disabledCheckCss() {
  if (document.getElementById("cca-disabled-check")) return;
  const s = document.createElement("style");
  s.id = "cca-disabled-check";
  const R = LOOK_ROOTS.split(",").map((x) => x.trim()).filter(Boolean).map((x) => `${x} input[type=checkbox]:disabled`).join(",");
  const check = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12'%3E%3Cpath d='M2.5 6.2l2.3 2.3 4.7-5' fill='none' stroke='%23444' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E";
  s.textContent = `${R}{-webkit-appearance:none !important;appearance:none !important;width:13px !important;height:13px !important;margin:3px 3px 3px 4px;flex:none;box-sizing:border-box !important;border:1.5px solid #8c8c8c !important;border-radius:3px !important;background:#a9a9a9 center/11px 11px no-repeat !important;opacity:1 !important;filter:none !important;box-shadow:none !important;outline:none !important;cursor:default !important;vertical-align:middle}
${R.split(",").map((x) => `${x}:checked`).join(",")}{background-image:url("${check}") !important}`;
  document.head.appendChild(s);
}
const WRAP_ROWS = ".row, .tools, .transport, .ph2, .adjp, .ckrow, .hd, .ft";
let wrapTimer = 0, wrapRo = null;
function markWrapped() {
  wrapTimer = 0;
  for (const root of document.querySelectorAll(LOOK_ROOTS)) {
    if (!root.offsetParent && getComputedStyle(root).position !== "fixed") continue;
    for (const r of root.querySelectorAll(WRAP_ROWS)) {
      if (!r.offsetParent || r.closest(".tl, .stage, .frame")) continue;
      if (wrapRo && !r._ccaWrapObs) { r._ccaWrapObs = true; wrapRo.observe(r); }
      let wrapped = false;
      if (getComputedStyle(r).flexWrap === "wrap") {
        const kids = [...r.children].filter((c) => c.offsetParent && getComputedStyle(c).position !== "absolute");
        if (kids.length > 1) { const b0 = kids[0].getBoundingClientRect().bottom; wrapped = kids.some((c) => c.getBoundingClientRect().top >= b0 - 2); }
      }
      if (r.classList.contains("cca-wrapped") !== wrapped) r.classList.toggle("cca-wrapped", wrapped);
    }
  }
}
const scheduleWrap = () => { if (!wrapTimer) wrapTimer = setTimeout(markWrapped, 150); };
function wrapRows() {
  if (document.getElementById("cca-wrap-rows")) return;
  const st = document.createElement("style");
  st.id = "cca-wrap-rows";
  const R = `:is(${LOOK_ROOTS})`;
  st.textContent = `${R} .cca-wrapped > :not(.sp):not(.sep):not(.grow){flex-grow:1}
${R} :is(.row, .tools) > :is(select.grow, .cca-select-button){min-width:0;flex:1 1 8em}`;
  document.head.appendChild(st);
  window.addEventListener("resize", scheduleWrap);
  new MutationObserver(scheduleWrap).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "hidden", "open"] });
  if (window.ResizeObserver) wrapRo = new ResizeObserver(scheduleWrap);
  scheduleWrap();
}
export async function startTheme() {
  disabledCheckCss();
  wrapRows();
  await loadThemes();
  cur = themeOf(themeChoice());
  if (obs) return;
  obs = new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === "attributes") doAttr(m.target);
      else if (m.type === "characterData" || (m.type === "childList" && m.target.tagName === "STYLE")) {
        const st = m.type === "characterData" ? m.target.parentNode : m.target;
        if (st?.tagName === "STYLE" && st.textContent !== st.__ccaSet) { styleOrig.delete(st); doStyle(st); }
      } else for (const n of m.addedNodes) { doTree(n); markOnFg(n); }
    }
  initCustomSelects();
  });
  obs.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ["style"], characterData: true });
  syncFont();
  if (cur || fontSig !== JSON.stringify({ fam: "", scale: 1, prompt: 0 })) all();
  promptCss();
  initCustomSelects();
  applyDeco();
  refreshOnFg();
}
function themeOf(id) { const t = THEMES.find((x) => x.id === id) || THEMES.find((x) => x.id === DEFAULT); return !t || t.classic ? null : prepTheme(t); }
let ctx2d = null;
function colorOf(v) {
  if (typeof v !== "string" || !v.trim()) return null;
  const s = v.trim();
  if (/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(s)) return hex(s);
  try {
    ctx2d ||= document.createElement("canvas").getContext("2d");
    ctx2d.fillStyle = "#010203";
    ctx2d.fillStyle = s;
    const o = String(ctx2d.fillStyle);
    if (o === "#010203") return null;
    if (o.startsWith("#")) return hex(o);
    const m = o.match(/[\d.]+/g);
    return m ? [+m[0], +m[1], +m[2], Math.round((m[3] != null ? +m[3] : 1) * 255)] : null;
  } catch { return null; }
}
const hex8 = (c) => `#${c.slice(0, 3).map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0")).join("")}${(c[3] ?? 255) >= 255 ? "" : clamp(Math.round(c[3]), 0, 255).toString(16).padStart(2, "0")}`;
const over = (c, g) => { const a = (c[3] ?? 255) / 255; return [0, 1, 2].map((i) => c[i] * a + g[i] * (1 - a)); };
function avgColor(v, ground) {
  const list = (Array.isArray(v) ? v : String(v || "").match(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)|hsla?\([^)]*\)/gi) || []).map(colorOf).filter(Boolean);
  if (!list.length) return null;
  const s = list.map((c) => over(c, ground)).reduce((a, c) => a.map((x, i) => x + c[i]), [0, 0, 0]);
  return s.map((x) => x / list.length);
}
let candFg = [[255, 255, 255], [0, 0, 0]];
function readable(fg, bg, min = 3) {
  if (!fg || !bg) return null;
  if (ratioOf(over(fg, bg), bg) >= min) return null;
  const c = candFg.concat([[255, 255, 255], [0, 0, 0]]);
  return hex8(c.find((x) => ratioOf(x, bg) >= min) || c.reduce((a, x) => (ratioOf(x, bg) > ratioOf(a, bg) ? x : a)));
}
const prepCache = new WeakMap();
export function prepTheme(t) {
  if (!t || t.classic) return t;
  if (prepCache.has(t)) return prepCache.get(t);
  const th = JSON.parse(JSON.stringify(t));
  const fixed = [];
  const norm = (o, k) => { if (typeof o?.[k] !== "string") return; const c = colorOf(o[k]); if (c && !/^#[0-9a-f]{3,8}$/i.test(o[k].trim())) o[k] = hex8(c); else if (!c) { fixed.push(k); delete o[k]; } };
  for (const k of ["bg", "fg", "accent", "accent2"]) norm(th, k);
  if (Array.isArray(th.grad)) th.grad.forEach((_, i) => norm(th.grad, i));
  if (Array.isArray(th.hueMap)) th.hueMap = th.hueMap.filter((h) => Array.isArray(h) && colorOf(h[1])).map((h) => { const x = [...h]; norm(x, 1); return x; });
  if (!th.bg) th.bg = th.light ? "#f5f5f5" : "#16191e";
  if (!th.fg) th.fg = lumOf3(hex(th.bg)) > 0.35 ? "#1a1a1a" : "#eeeeee";
  if (!th.accent) th.accent = th.light ? "#2b6cb0" : "#38b2ac";
  if (!th.accent2) th.accent2 = th.accent;
  if (!th.sections || typeof th.sections !== "object") th.sections = {};
  {
    const B = hex(th.bg), F = hex(th.fg), mx = (t) => hex8(B.map((v, i) => v + (F[i] - v) * t)), lt = lumOf3(B) > 0.35;
    const ac = hex(th.accent), onAc = ratioOf(F, ac) >= ratioOf(B, ac) ? th.fg : th.bg;
    th.vars = {
      "--bg": th.bg, "--panel": mx(0.03), "--card": mx(0.06), "--card2": mx(0.12), "--text": th.fg, "--muted": th.fg,
      "--border": `rgba(${F[0]}, ${F[1]}, ${F[2]}, 0.22)`, "--accent": th.accent, "--accent2": th.accent2, "--accent-fg": onAc,
      "--danger": lt ? "#b3261e" : "#ff6b6b", "--warn": lt ? "#8a6a1c" : "#ffd166", "--ok": lt ? "#2e7d32" : "#5fd38d",
      ...(th.vars && typeof th.vars === "object" ? th.vars : {}),
    };
  }
  const bgL = lumOf3(hex(th.bg)), light = bgL > 0.35;
  if (typeof th.light !== "boolean" || th.light !== light) { if (typeof th.light === "boolean") fixed.push("light"); th.light = light; }
  const bg = over(hex(th.bg), [128, 128, 128]);
  candFg = [over(hex(th.fg), bg), bg];
  const ground = over(colorOf(th.vars?.["--card"]) || hex(th.bg), bg);
  if (ratioOf(over(hex(th.fg), ground), ground) < 3) { th.fg = ratioOf([255, 255, 255], ground) > ratioOf([0, 0, 0], ground) ? "#f2f2f2" : "#1a1a1a"; fixed.push("fg"); candFg = [hex(th.fg), bg]; }
  const accent = over(colorOf(th.vars?.["--accent"]) || hex(th.accent), ground);
  const fix = (o, k, bgc, min = 3) => { if (!o || o[k] == null) return; const c = colorOf(o[k]); if (!c) { fixed.push(k); delete o[k]; return; } const n = readable(c, bgc, min); if (n) { o[k] = n; fixed.push(k); } };
  // text on the accent color (highlighted buttons, selected tabs): at least 4.5:1 so it stays readable in every theme
  if (th.vars) fix(th.vars, "--accent-fg", accent, 4.5);
  fix(th, "onFg", accent, 4.5);
  if (th.deco) fix(th.deco, "goColor", accent, 3);
  const sl = th.select;
  if (sl) {
    const g = (k) => colorOf(sl[k]) ? over(colorOf(sl[k]), ground) : null;
    if (g("bg")) fix(sl, "fg", g("bg"));
    if (g("menuBg")) fix(sl, "menuFg", g("menuBg"));
    if (g("hoverBg")) fix(sl, "hoverFg", g("hoverBg"));
    if (g("selectedBg")) fix(sl, "selectedFg", g("selectedBg"));
  }
  const tn = th.tune;
  if (tn) {
    fix(tn, "selFg", accent);
    fix(tn, "labelColor", ground, 4.5);
    fix(tn, "descColor", ground, 4.5);
    if (colorOf(tn.infoBg)) fix(tn, "infoFg", over(colorOf(tn.infoBg), ground), 3);
    if (tn.spin && colorOf(tn.spin.bg)) fix(tn.spin, "fg", over(colorOf(tn.spin.bg), ground), 3);
    if (tn.layerSel) {
      const lb = avgColor(tn.layerSel.bg, ground) || ground;
      tn.layerSel.fg = tn.layerSel.fg && colorOf(tn.layerSel.fg) ? tn.layerSel.fg : th.fg;
      fix(tn.layerSel, "fg", lb);
    }
  }
  if (th.snapOn && colorOf(th.snapOn.bg)) fix(th.snapOn, "fg", over(colorOf(th.snapOn.bg), ground), 3);
  if (th.secDoneFg) { const m = mapRGB(th, 0x3a, 0x34, 0x17, 1) || hex(th.bg); fix(th, "secDoneFg", over(m, ground)); }
  const lk = th.look;
  if (lk?.selection && colorOf(lk.selection.bg)) fix(lk.selection, "fg", over(colorOf(lk.selection.bg), ground));
  for (const grp of ["notice", "license", "clip"]) for (const v of Object.values(lk?.[grp] || {})) {
    const b = v?.back?.gradation ? avgColor(v.back.gradation, ground) : null;
    if (b && v.color) fix(v, "color", b);
  }
  th.link = th.link && colorOf(th.link) ? th.link : th.accent;
  fix(th, "link", ground, 4.5);
  th._accentFg = readable([255, 255, 255], accent) ? (readable([0, 0, 0], accent) ? "#ffffff" : "#000000") : "#ffffff";
  if (fixed.length) console.info(`[CCA Generator] テーマ「${th.id}」の読みにくい色・読めない値を直しました:`, [...new Set(fixed)].join(", "));
  prepCache.set(t, th);
  return th;
}
export async function themeFromText(text) {
  const src = String(text || "").replace(/^﻿/, "");
  const ok = (t) => t && typeof t === "object" && !Array.isArray(t);
  const load = async (code) => {
    const url = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
    try { return (await import(url)).default; } finally { URL.revokeObjectURL(url); }
  };
  try { const t = await load(src); if (ok(t)) return t; } catch { }
  const blocks = [...src.matchAll(/```[^\n]*\n([\s\S]*?)(```|$)/g)].map((m) => m[1]).sort((a, b) => b.length - a.length);
  for (const s of [...blocks, src]) {
    const i = s.indexOf("{"), j = s.lastIndexOf("}");
    if (i < 0 || j <= i) continue;
    const body = s.slice(i, j + 1);
    try { const t = await load(`export default (${body});`); if (ok(t)) return t; } catch { }
    try { const t = JSON.parse(body); if (ok(t)) return t; } catch { }
  }
  const open = (src.match(/\{/g) || []).length, close = (src.match(/\}/g) || []).length;
  throw new Error(open > close ? "ファイルが途中で切れているようです(最後が }; で終わっていません)。AI に「続きを最後まで」と頼むか、省略できる項目を減らして作り直してもらってください"
    : "export default { … } の形のテーマではありません");
}
export function themeChoice() { try { return localStorage.getItem(KEY) || DEFAULT; } catch { return DEFAULT; } }
const mixHex = (a, b, t) => toHex(hex(a).map((v, i) => Math.round(v + (hex(b)[i] - v) * t)));
const STOPS9 = [0, 12.5, 25, 37.5, 50, 62.5, 75, 87.5, 100];
function splitTop(s) {
  const out = [];
  let d = 0, cur = "";
  for (const ch of s) {
    if (ch === "(") d++;
    if (ch === ")") d--;
    if (ch === "," && d === 0) { out.push(cur.trim()); cur = ""; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
function parseGrad(css) {
  const m = /^\s*linear-gradient\((.*)\)\s*$/s.exec(css || "");
  if (!m) return null;
  const parts = splitTop(m[1]);
  let angle = "180deg";
  if (/^-?[\d.]+deg$|^to /.test(parts[0] || "")) angle = parts.shift();
  if (!parts.length) return null;
  const st = parts.map((x) => { const mm = /^(.*?)\s+(-?[\d.]+)%$/.exec(x); return mm ? [mm[1].trim(), Number(mm[2])] : [x, null]; });
  if (st[0][1] == null) st[0][1] = 0;
  if (st[st.length - 1][1] == null) st[st.length - 1][1] = 100;
  for (let i = 1; i < st.length; i++) {
    if (st[i][1] != null) continue;
    let j = i;
    while (st[j][1] == null) j++;
    const a = st[i - 1][1], b = st[j][1];
    for (let k = i; k < j; k++) st[k][1] = a + ((b - a) * (k - i + 1)) / (j - i + 1);
    i = j;
  }
  return { angle, stops: st.map(([c, q]) => [q, c]) };
}
function to9(stops) {
  return STOPS9.map((q) => {
    if (q <= stops[0][0]) return stops[0][1];
    if (q >= stops[stops.length - 1][0]) return stops[stops.length - 1][1];
    const i = stops.findIndex(([x]) => x >= q), [a, ca] = stops[i - 1], [b, cb] = stops[i];
    if (b === q) return cb;
    const w = Math.round((1 - (q - a) / (b - a)) * 1000) / 10;
    return `color-mix(in srgb, ${ca} ${w}%, ${cb})`;
  });
}
function nineVars(name, back, defAngle, defStops) {
  const g = back?.gradation;
  const list = Array.isArray(g) && g.length ? (g.length === 9 ? g : to9(g.map((c, i) => [g.length === 1 ? 0 : (i * 100) / (g.length - 1), c]))) : to9(defStops);
  const ang = back?.angle == null ? defAngle : (typeof back.angle === "number" ? `${back.angle}deg` : back.angle);
  return [`--${name}-angle:${ang}`, ...list.map((c, i) => `--${name}-g${i + 1}:${c}`)].join(";");
}
const gradOf = (name) => `linear-gradient(var(--${name}-angle), ${STOPS9.map((q, i) => `var(--${name}-g${i + 1}) ${q}%`).join(", ")})`;
const pxOf = (v) => (typeof v === "number" ? `${v}px` : String(v));
const LOOK_ROOTS = "#cca-ui,#cca-vedit,#cca-imged,#cca-3d,#cca-setio,#cca-site,#cca-firstrun,#cca-mask,#cca-comp,#cca-story,#cca-ms,#cca-pnginfo,#cca-layout,#cca-gal,#cca-hbox,#cca-wm,#cca-dirs,#cca-mediadirs,#cca-guide,#cca-addon,#cca-mg,#cca-gfont,#cca-vpick,#cca-pdfpick,#cca-pop,.cca-askclose,#cca-viewer,#cca-vw-dlg,#cca-vw-pop,#cca-vw-full,#cca-vw-toast";
const LOOK_SEL = {
  modal: "#cca-comp .box, #cca-story .box, #cca-ms .box, #cca-gal .win, #cca-hbox .hb, #cca-layout .win, #cca-mg .win, #cca-pnginfo .box, #cca-setio .bx, #cca-site .bx, .cca-askclose > div, #cca-guide .box, #cca-addon .box, #cca-dirs .box, #cca-mediadirs .box, #cca-pop, #cca-gfont .pb, #cca-vpick .pb, #cca-pdfpick .pb, #cca-wm .wb, #cca-mask .mb",
  inner: "#cca-ui .card .card, #cca-ui .sizebox, #cca-ui .slot, #cca-ui .drop, #cca-ui .viewer, #cca-ui .audiohelp, #cca-ui .layoutrow, #cca-ui .help, .cca-help, #cca-ui .info .txt, #cca-ui .tilebox, #cca-ui .tprev, #cca-ui .foldbox, #cca-ui .wced, #cca-ui .editinfo, #cca-layout .row, #cca-layout .bx .h, #cca-mg .licbox, #cca-vedit .kfrow, #cca-imged .guide .lead, #cca-setio .msg, #cca-comp .guide",
  editor: "#cca-imged > .box, #cca-vedit > .box, #cca-3d > .box",
  item: "#cca-gal .it, #cca-hbox .it, #cca-hbox .th, #cca-wm .it, #cca-wm .it .th, #cca-imged .ly, #cca-3d .ly, #cca-ui .hist .t, #cca-ui .words .chip",
  input: `:is(${LOOK_ROOTS}) :is(input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]), textarea, select), .cca-select-button`,
};
const LOOK_SUB = {
  notice: { error: "#cca-toast .t.error, #cca-ui .inl-msg.error, #cca-ui .err", info: "#cca-toast .t.info, #cca-ui .inl-msg.info", warn: "#cca-toast .t.warn, #cca-ui .warn, #cca-vedit .warn" },
  license: { ok: ".cca-lic.ok.ok", cond: ".cca-lic.cond.cond", out: ".cca-lic.out.out", no: ".cca-lic.no.no", unknown: ".cca-lic.unknown.unknown" },
  clip: { clip: "#cca-vedit .blk.clip.clip", video: "#cca-vedit .blk.video.video", image: "#cca-vedit .blk.image.image", text: "#cca-vedit .blk.text.text", shape: "#cca-vedit .blk.shape.shape", mosaic: "#cca-vedit .blk.mosaic.mosaic", audio: "#cca-vedit .blk.audio.audio", selected: "#cca-vedit .blk.sel.sel.sel" },
};
function lookPartsCss(sel, cfg, name, weak) {
  if (!cfg) return "";
  const parts = [];
  if (cfg.back) parts.push(`${nineVars(name, cfg.back, "180deg", [[0, "transparent"], [100, "transparent"]])};background:${gradOf(name)} !important`);
  if (cfg.radius != null) parts.push(`border-radius:${pxOf(cfg.radius)} !important`);
  if (cfg.border != null) parts.push(`border-width:${pxOf(cfg.border)} !important;border-style:solid !important`);
  if (cfg.borderColor) parts.push(`border-color:${cfg.borderColor} !important`);
  if (cfg.color) parts.push(`color:${cfg.color} !important`);
  if (!parts.length) return "";
  const kids = cfg.color ? `\n${sel.split(",").map((x) => `${x.trim()} *:not(canvas)`).join(",")}{color:${cfg.color} !important}` : "";
  return `${weak ? `:where(${sel})` : sel}{${parts.join(";")}}${kids}`;
}
function lookOverlayCss(o) {
  if (!o) return "";
  const E = ":is(#cca-imged,#cca-vedit,#cca-3d)", out = [];
  const vars = Object.entries(o).filter(([, v]) => typeof v === "string" && v).map(([k, v]) => `--ov-${k}:${v}`);
  if (vars.length) out.push(`${E}{${vars.join(";")}}`);
  if (o.frame) out.push(`${E} .bb{border-color:${o.frame} !important}`);
  if (o.handleBg) out.push(`${E} .bb-h,#cca-vedit .ov .rz,#cca-vedit .win .rz{background:${o.handleBg} !important}`);
  if (o.handleBorder) out.push(`${E} .bb-h,#cca-vedit .ov .rz,#cca-vedit .win .rz{border-color:${o.handleBorder} !important}`);
  if (o.crop) out.push(`#cca-imged .cbox .bb,#cca-imged .cbox .bb-h,#cca-imged .lcbox .bb,#cca-imged .lcbox .bb-h{border-color:${o.crop} !important}`);
  if (o.dim) out.push(`#cca-imged .cbox,#cca-vedit .crop{box-shadow:0 0 0 9999px ${o.dim} !important}`);
  out.push(`${E} :is(.cdim,.vp .frame span,.vp .vhint){background:${o.chipBg || "#000000cc"} !important;color:${o.chipText || "#ffd24d"} !important}`);
  if (o.guide) out.push(`#cca-vedit .dmark .v,#cca-vedit .dmark .h{background:${o.guide} !important}\n#cca-vedit .dmark .lb{border-color:${o.guide} !important}`);
  return out.join("\n");
}
const LOOK_BACKDROP = "#cca-comp, #cca-story, #cca-ms, #cca-gal, #cca-hbox, #cca-pnginfo, #cca-setio, #cca-site, #cca-guide, #cca-addon, #cca-dirs, #cca-mg, #cca-layout, #cca-mask, #cca-zoom, #cca-gfont, #cca-vpick, #cca-pdfpick, #cca-wm, .cca-askclose";
function lookRoleCss(name, cfg) {
  if (!cfg) return "";
  const parts = [];
  if (cfg.back) parts.push(`${nineVars(name, cfg.back, "180deg", [[0, "transparent"], [100, "transparent"]])};background:${gradOf(name)} !important`);
  if (cfg.radius != null) parts.push(`border-radius:${pxOf(cfg.radius)} !important`);
  if (cfg.border != null) parts.push(`border-width:${pxOf(cfg.border)} !important;border-style:solid !important`);
  if (cfg.borderColor) parts.push(`border-color:${cfg.borderColor} !important`);
  if (!parts.length) return "";
  const strong = name === "input" ? `\n:is(${LOOK_ROOTS}) .cca-select-button.cca-select-button.cca-select-button{${parts.join(";")}}` : "";
  const weak = !["modal", "editor"].includes(name);
  return `${weak ? `:where(${LOOK_SEL[name]})` : LOOK_SEL[name]}{${parts.join(";")}}${strong}`;
}
function decoCss(th) {
  if (!th) return "";
  const lk = th.look || {};
  const al = { panel: 1, card: 0.86, go: 0.78, ...(th.alpha || {}) };
  const deco = {
    cardShadow: "0 2px 10px rgba(0,0,0,.12), inset 0 1px 0 rgba(255,255,255,.32)",
    secCardShadow: "0 2px 10px rgba(0,0,0,.11), inset 0 1px 0 rgba(255,255,255,.35)",
    btnGrad: "linear-gradient(180deg, rgba(255,255,255,.32), rgba(255,255,255,.06) 48%, rgba(0,0,0,.08))",
    btnShadow: "inset 0 1px 0 rgba(255,255,255,.55), inset 0 -2px 3px rgba(0,0,0,.16), 0 1px 3px rgba(0,0,0,.22)",
    btnActiveShadow: "inset 0 2px 4px rgba(0,0,0,.3)",
    goBorder: "#ffffff",
    goColor: "#ffffff",
    goTextShadow: "0 1px 2px rgba(0,0,0,.5)",
    goShadow: "inset 0 2px 0 rgba(255,255,255,.45), inset 0 -6px 12px rgba(0,0,0,.22), 0 6px 16px rgba(0,0,0,.45)",
    ...(th.deco || {})
  };
  const ga = (c) => fmt(hex(c), al.panel);
  const [g0, g1] = (th.grad || (th.light ? [th.bg, mixHex(th.bg, th.fg, 0.45) + hex(th.bg)[3].toString(16).padStart(2, "0")] : [mixHex(th.bg, th.accent, 0.22) + hex(th.bg)[3].toString(16).padStart(2, "0"), th.bg])).map(ga);
  const [ar, ag, ab, aa] = hex(th.accent), B = `:is(${LOOK_ROOTS}) button:not(:disabled):not(.errx):not(.cca-tag)`;
  const varLines = [
    ...Object.entries(th.vars || {}).map(([k, v]) => `${k}:${v}`),
    ...Object.entries(SELECT_VARS).filter(([k]) => th.select?.[k] != null).map(([k, name]) => `${name}:${th.select[k]}`)
  ].join(";");
  const selBtn = [["bg", "background-color"], ["fg", "color"], ["border", "border-color"]]
    .filter(([k]) => th.select?.[k] != null)
    .map(([k, prop]) => `${prop}:var(${SELECT_VARS[k]}) !important`).join(";");
  const cardPct = Math.round(clamp(lk.block?.opacity ?? al.card, 0, 1) * 100);
  const blkVars = nineVars("blk", lk.block?.back, "135deg", [[0, "var(--sec-tint)"], [52, `color-mix(in srgb,var(--card) ${cardPct}%,transparent)`], [100, "color-mix(in srgb,var(--sec-accent) 8%,transparent)"]]);
  const blkShape = [lk.block?.radius != null ? `border-radius:${pxOf(lk.block.radius)} !important` : "", lk.block?.border != null ? `border-width:${pxOf(lk.block.border)} !important` : "",
    lk.block?.borderColor ? `border-color:${lk.block.borderColor} !important` : ""].filter(Boolean).map((x) => `;${x}`).join("");
  const btnDef = parseGrad(deco.btnGrad);
  const btnBack = lk.button?.back || btnDef ? `${nineVars("btn", lk.button?.back, btnDef?.angle || "180deg", btnDef?.stops || [[0, "transparent"], [100, "transparent"]])};background-image:${gradOf("btn")} !important` : `background-image:${deco.btnGrad} !important`;
  const btnShape = (lk.button?.radius != null ? `;border-radius:${pxOf(lk.button.radius)}` : "") + (lk.button?.borderColor ? `;border-color:${lk.button.borderColor} !important` : "");
  const goBack = lk.go?.back || btnDef ? `${nineVars("go", lk.go?.back, btnDef?.angle || "180deg", btnDef?.stops || [[0, "transparent"], [100, "transparent"]])};background-image:${gradOf("go")} !important;` : "";
  const goShape = (lk.go?.radius != null ? `border-radius:${pxOf(lk.go.radius)} !important;` : "") + (lk.go?.borderColor ? `border-color:${lk.go.borderColor} !important;` : "");
  const blkAllCss = lk.block?.back || blkShape ? `:where(#cca-ui .area > [data-sec], #cca-imged [data-sec], #cca-vedit [data-sec], #cca-3d [data-sec], #cca-setio [data-sec], #cca-site [data-sec], #cca-mask [data-sec], #cca-comp section, #cca-story section, #cca-ms section, #cca-imged section, #cca-vedit section, #cca-3d section, #cca-pnginfo section, #cca-setio .sec, #cca-site .sec){--sec-tint:transparent;--sec-accent:var(--accent);--sec-border:var(--border)${lk.block?.back ? `;${blkVars};background:${gradOf("blk")} !important` : ""}${blkShape}}` : "";
  const ROOTS = `:is(${LOOK_ROOTS})`;
  const snapOn = [["bg", "background-color"], ["fg", "color"], ["border", "border-color"]]
    .filter(([k]) => th.snapOn?.[k] != null)
    .map(([k, prop]) => `${prop}:${th.snapOn[k]} !important`).join(";");
  const onCss = [
    th.onFg != null ? `${ROOTS} button.on.on:not([data-c="snap"]):not([data-c="follow"]){color:${th.onFg} !important}\nbutton[${ONFG_ATTR}]{color:${th.onFg} !important}` : "",
    snapOn ? `${ROOTS} :is(button[data-c="snap"],button[data-c="follow"]).on{${snapOn}}` : "",
    th.secDoneFg ? `${ROOTS} button.sec-edit.on.on.on.on{color:${th.secDoneFg} !important}` : ""
  ].filter(Boolean).join("\n");
  const secRule = (sel, cfg) => {
    const headRule = th.secTitleUseAccent ? `${sel} > .sec-head,${sel} > summary.sec-head{color:var(--sec-accent) !important;border-bottom:1px solid color-mix(in srgb,var(--sec-accent) 28%,transparent) !important;padding-bottom:6px}` : `${sel} > .sec-head,${sel} > summary.sec-head{border-bottom:1px solid color-mix(in srgb,var(--sec-accent) 24%,transparent) !important;padding-bottom:6px}`;
    return `${sel}{${cfg ? `--sec-accent:${cfg.accent};--sec-tint:${cfg.tint};--sec-border:${cfg.border};` : ""}${blkVars};background:${gradOf("blk")} !important;border-color:var(--sec-border) !important;box-shadow:${deco.secCardShadow} !important${blkShape}}`
      + headRule
      + `${sel} .sec-grip{color:color-mix(in srgb,var(--sec-accent) 78%,var(--muted)) !important}`
      + `${sel} button.pri,${sel} .seg button.on,${sel} .tabs button.on{background-color:var(--sec-accent) !important;color:var(--accent-fg) !important;border-color:var(--sec-accent) !important}`;
  };
  const secCss = [
    th.sections ? `:where(#cca-ui .area > [data-sec]){--sec-accent:var(--accent);--sec-tint:color-mix(in srgb,var(--accent) 22%,transparent);--sec-border:color-mix(in srgb,var(--accent) 46%,transparent)}\n`
      + secRule(":where(#cca-ui .area > [data-sec])", null) : "",
    ...Object.entries(th.sections || {}).map(([sec, cfg]) => secRule(`:is(#cca-ui [data-sec="${sec}"], #cca-imged [data-sec="${sec}"], #cca-vedit [data-sec="${sec}"], #cca-3d [data-sec="${sec}"], #cca-setio [data-sec="${sec}"], #cca-mask [data-sec="${sec}"])`, cfg)),
  ].filter(Boolean).join("\n");
  const textCss = [
    `html :is(${LOOK_ROOTS}){color:var(--text)}`,
    th.link ? `:is(${LOOK_ROOTS}) a[href],:is(${LOOK_ROOTS}) a[href]:visited,#cca-ui .brand b{color:${th.link} !important}` : "",
    th._accentFg ? `:is(#cca-imged,#cca-vedit) .bb-rot{color:${th._accentFg} !important}` : "",
    `html :is(${LOOK_ROOTS}) :is(summary,.sec-head,h1,h2,h3,h4,b,strong){color:var(--text)}`,
    `:is(${LOOK_ROOTS}) :is(.note,.hint,.help,.sub,.muted,.desc,.tip,small,label){color:var(--muted) !important}`,
    `:is(${LOOK_ROOTS}) label:is(.rg,.ck,.fl,.l,.row){color:var(--text) !important}`, // 設定の項目の名前は、説明の薄い色にしない
    `:is(#cca-ui,#cca-vedit,#cca-imged,#cca-3d) .note{background:transparent !important;border:none !important;box-shadow:none !important}`,
    `:is(${LOOK_ROOTS}) :is(input,textarea,select){color:var(--text) !important}`,
    `:is(${LOOK_ROOTS}) select option:hover{background:var(--hover, revert) !important;color:var(--text) !important}`,
    `:is(${LOOK_ROOTS}) select option:checked{background:var(--checked, revert) !important;color:var(--text) !important}`,
    `:is(${LOOK_ROOTS}) button.pri,:is(${LOOK_ROOTS}) .seg button.on,:is(${LOOK_ROOTS}) .tabs button.on,#cca-hbox .bd.m,#cca-hbox .bd.c{background-color:var(--accent) !important;color:var(--accent-fg) !important;border-color:var(--accent) !important}`
  ].join("\n");
  return `${varLines ? `${LOOK_ROOTS},#cca-zoom{${varLines}}\n` : ""}#cca-ui{${nineVars("pnl", lk.panel?.back, "170deg", [[0, g0], [100, g1]])};background-image:${gradOf("pnl")}
#cca-imged > .box, #cca-vedit > .box, #cca-3d > .box, ${LOOK_SEL.modal}{${nineVars("mdl", null, "170deg", [[0, "var(--bg)"], [100, "var(--panel, var(--bg))"]])};background-image:${gradOf("mdl")} !important} !important}
#cca-ui .card, #cca-vedit .card, #cca-imged .card, #cca-3d .card, #cca-comp .card, #cca-story .card, #cca-ms .card, #cca-pnginfo .card{background-color:color-mix(in srgb, var(--card) ${cardPct}%, transparent);box-shadow:${deco.cardShadow}}
${B}{${btnBack};box-shadow:${deco.btnShadow}${btnShape}}
${B}:hover{filter:brightness(1.06)}
${B}:active{box-shadow:${deco.btnActiveShadow}}
#cca-ui #cca-go:not(:disabled){${goBack}${goShape}background-color:rgba(${ar},${ag},${ab},${Math.round(clamp(al.go, 0, 1) * (aa / 255) * 1000) / 1000}) !important;border:2px solid ${deco.goBorder} !important;color:${deco.goColor} !important;text-shadow:${deco.goTextShadow};
  box-shadow:${deco.goShadow} !important}
${varLines ? `\n:is(${LOOK_ROOTS}) :is(input[type=checkbox],input[type=radio],input[type=range]){accent-color:var(--accent)}` : ""}
${textCss}${blkAllCss ? `\n${blkAllCss}` : ""}${["editor", "modal", "inner", "item", "input"].map((k) => lookRoleCss(k, lk[k])).filter(Boolean).map((x) => `\n${x}`).join("")}${lk.backdrop ? `\n:where(${LOOK_BACKDROP}){background-color:${lk.backdrop} !important}` : ""}${Object.entries(LOOK_SUB).flatMap(([g, m]) => Object.entries(m).map(([k, sel]) => lookPartsCss(sel, lk[g]?.[k], `${g}-${k}`, g === "notice"))).filter(Boolean).map((x) => `\n${x}`).join("")}${lk.overlay ? `\n${lookOverlayCss(lk.overlay)}` : ""}${lk.selection ? `\n:is(${LOOK_ROOTS}) ::selection,:is(${LOOK_ROOTS})::selection{${lk.selection.bg ? `background:${lk.selection.bg} !important;` : ""}${lk.selection.fg ? `color:${lk.selection.fg} !important` : ""}}` : ""}${secCss ? `\n${secCss}` : ""}${onCss ? `\n${onCss}` : ""}${tuneCss(th) ? `\n${tuneCss(th)}` : ""}${th.extraCss ? `\n${th.extraCss}` : ""}${selBtn ? `\n.cca-select-button{${selBtn}}` : ""}`;
}
function spinDecl({ bg, fg }) {
  const c = encodeURIComponent(fg);
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='12' height='22' viewBox='0 0 12 22'><path d='M2.5 8 6 4.5 9.5 8M2.5 14 6 17.5 9.5 14' fill='none' stroke='${fg}' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/></svg>`;
  return `-webkit-appearance:none !important;appearance:none !important;opacity:1 !important;width:20px !important;height:26px !important;margin-left:4px;border-radius:4px;background:${bg} url("data:image/svg+xml,${encodeURIComponent(svg)}") center/12px 22px no-repeat !important;cursor:pointer`;
}
function tuneCss(th) {
  const t = th.tune;
  if (!t) return "";
  const R = `:is(${LOOK_ROOTS})`;
  const sel = (arr) => arr.map((x) => `${R} ${x}`).join(", ");
  const decl = (o) => Object.entries(o).filter(([, v]) => v != null).map(([k, v]) => `${k}:${v} !important`).join(";");
  const op = t.solid ? 1 : null;
  const rules = [
    [sel([":is(.note,.hint,.help,.sub,.muted,.desc,.tip,small,label)"]), { opacity: op }],
    [sel([":is(.sec-head,summary,h4)"]), { opacity: op, "font-weight": t.headWeight }],
    [sel(["label.rg", "label.ck", "label.row"]), { color: t.labelColor, opacity: op }],
    [sel(["label.l", "label.l span", "label.fl", "summary span"]), { color: t.labelColor, opacity: op, "font-weight": t.labelWeight }],
    [sel(["div.note", "div.ibox", "div.hint", "div.help", "div.sub", "div.desc", "div.tip", "p:not(.wpage *)"]), { color: t.descColor, opacity: op, "font-weight": t.descWeight }],
    [sel(["button.ib.ib.ib", "button.ib.ib.ib:hover", "button.ib.ib.ib.on"]), { width: "22px", "min-width": "22px", "max-width": "22px", height: "22px", "min-height": "22px", "box-sizing": "border-box", "aspect-ratio": "1 / 1", flex: "none", "border-radius": "999px", padding: "0", color: t.infoFg, "background-color": t.infoBg, "background-image": t.infoBg ? "none" : null, "border-color": t.infoBorder, "text-shadow": t.infoBg ? "none" : null, "font-weight": t.infoBg ? 700 : null }],
    ...Object.entries(t.groupFix || {}).flatMap(([g, v]) => [
      [sel([`.ly.grp[style*="--g:${g}"]`]), { "--g": v.hue }],
      [sel([`.ly.grp[style*="--g:${g}"] .gtag`]), { color: v.fg }]
    ]),
    ...(t.scroll ? ((S) => [
      [`${S}, ${S} *`, { "scrollbar-color": `${t.scroll.thumb} ${t.scroll.track}` }],
      [`${S} ::-webkit-scrollbar, ${S}::-webkit-scrollbar`, { width: "12px", height: "12px", background: t.scroll.track }],
      [`${S} ::-webkit-scrollbar-track, ${S}::-webkit-scrollbar-track`, { background: t.scroll.track }],
      [`${S} ::-webkit-scrollbar-thumb, ${S}::-webkit-scrollbar-thumb`, { background: t.scroll.thumb, "border-radius": "8px", border: `2px solid ${t.scroll.track}` }],
      [`${S} ::-webkit-scrollbar-thumb:hover, ${S}::-webkit-scrollbar-thumb:hover`, { background: t.scroll.hover || t.scroll.thumb }],
      [`${S} ::-webkit-scrollbar-button, ${S}::-webkit-scrollbar-button`, { display: "none" }]
    ])(`:is(${R.slice(4, -1)},[id^="cca-"],.cca-select-menu)`) : []),
    ...(t.layerSel ? [[sel([".ly.sel"]), { background: t.layerSel.bg, "border-color": t.layerSel.border, color: t.layerSel.fg }]] : []),
    ...(t.check ? [[sel(["input[type=checkbox]", "input[type=radio]"]), { "accent-color": t.check, "color-scheme": "light" }]] : []),
    ...(t.spin ? [[sel(["input[type=number]::-webkit-inner-spin-button"]), spinDecl(t.spin)]] : []),
    ...(t.boxGrad ? [[sel([".lcrop", "[class*=\"lcrop\"]"]), { "background-image": `linear-gradient(135deg, ${t.boxGrad.light} 0%, ${t.boxGrad.dark} 100%)`, "border": `1px solid ${t.boxGrad.border}`, "border-radius": "10px", "padding": "8px 10px", "margin": "6px 0", "box-shadow": "0 2px 6px rgba(42,29,20,0.14), inset 0 1px 0 rgba(255,255,255,0.8)" }]] : []),
    ['[id^="cca-"] button.on.on.on:not([data-c="snap"]):not([data-c="follow"]), [class*="cca-"] button.on.on.on:not([data-c="snap"]):not([data-c="follow"]), #cca-hbox button.on.on.on', { color: t.selFg }]
  ];
  return rules.map(([sl, o]) => [sl, typeof o === "string" ? o : decl(o)]).filter(([, d]) => d).map(([sl, d]) => `${sl}{${d}}`).join("\n");
}
function applyDeco() {
  let st = document.getElementById("cca-theme-deco");
  if (!st) { st = document.createElement("style"); st.id = "cca-theme-deco"; document.head.appendChild(st); }
  st.textContent = decoCss(cur);
}
export function setTheme(id) {
  try { localStorage.setItem(KEY, id); } catch { }
  cur = themeOf(id);
  syncFont();
  all();
  promptCss();
  applyDeco();
  refreshOnFg();
  refreshCustomSelects();
}
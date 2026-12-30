import { T } from "./cca_i18n.js";
import { askText } from "./cca_shapes.js";

export const HL = { yellow: "#ffff00", green: "#00ff00", cyan: "#00ffff", magenta: "#ff00ff", blue: "#0000ff", red: "#ff0000", darkBlue: "#000080", darkCyan: "#008080", darkGreen: "#008000", darkMagenta: "#800080", darkRed: "#800000", darkYellow: "#808000", darkGray: "#808080", lightGray: "#c0c0c0", black: "#000000" };
const HL_NAMES = { yellow: "黄", green: "明るい緑", cyan: "水色", magenta: "ピンク", blue: "青", red: "赤", darkBlue: "濃い青", darkCyan: "青緑", darkGreen: "緑", darkMagenta: "紫", darkRed: "濃い赤", darkYellow: "濃い黄", darkGray: "濃い灰色", lightGray: "薄い灰色", black: "黒" };
export const defWf = () => ({ page: "A4", land: false, vertical: false, mt: 35, mb: 30, ml: 30, mr: 30, size: 10.5, pitch: 1.75, bold: 0.08, font: "", cols: 1, header: "", pageNo: true, bind: 0, bindSide: "left" });
export const WPAGES = { A3: [297, 420], A4: [210, 297], A5: [148, 210], B4: [257, 364], B5: [182, 257], B6: [128, 182], レター: [215.9, 279.4], "文庫(A6)": [105, 148], 新書: [103, 182], 四六判: [127, 188] };
// default margins in mm [top, bottom, left, right]: Word (Japanese) standard, and common book layouts for the small sizes
const MARGINS = { A5: [15, 20, 15, 15], B6: [14, 11, 12, 12], "文庫(A6)": [15, 12, 15, 15], 新書: [16, 14, 15, 15], 四六判: [14, 11, 12, 12] };
export const defMargins = (page) => { const [mt, mb, ml, mr] = MARGINS[page] || [35, 30, 30, 30]; return { mt, mb, ml, mr }; };
// とじしろ。本文の幅から引く量(mm)。bindWrap は原稿モードだけの切り替え(オフなら幅はそのままで位置だけずらす)
export const bindTake = (f) => (f.bindWrap === false ? 0 : +f.bind || 0);
// 文章モードで左の余白に足す量(mm)。奇数ページはとじる側、偶数ページは反対側
export const bindShift = (wf, i) => ((i % 2 === 0) === (wf.bindSide !== "right") ? +wf.bind || 0 : 0);
export const pageMm = (wf) => { const [w, h] = WPAGES[wf.page] || WPAGES.A4; return wf.land ? [h, w] : [w, h]; };

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const BLOCKS = new Set(["P", "H1", "H2", "H3", "LI", "TD", "TH", "PRE", "DIV", "BLOCKQUOTE"]);
const KEEP = new Set(["P", "H1", "H2", "H3", "UL", "OL", "LI", "TABLE", "TBODY", "THEAD", "TR", "TD", "TH", "COLGROUP", "COL", "BLOCKQUOTE", "PRE", "HR", "BR", "DIV", "SPAN", "B", "STRONG", "I", "EM", "U", "S", "STRIKE", "DEL", "SUB", "SUP", "A", "MARK", "IMG", "RUBY", "RT", "FONT"]);
const DROP = new Set(["SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "LINK", "META", "TITLE", "TEMPLATE", "NOSCRIPT", "RP", "SVG", "MATH"]);
const CSS_OK = ["color", "font-size", "font-family", "font-weight", "font-style", "text-decoration", "text-align", "text-align-last", "background-color", "width", "line-height", "margin-inline-start"];
const hex = (v) => {
  const s = String(v || "").trim();
  if (/^#[0-9a-f]{6}$/i.test(s)) return s.toLowerCase();
  const m = /^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?/i.exec(s);
  if (!m || (m[4] !== undefined && +m[4] === 0)) return "";
  return "#" + [m[1], m[2], m[3]].map((x) => (+x).toString(16).padStart(2, "0")).join("");
};

export function cleanHtml(html) {
  const doc = new DOMParser().parseFromString(String(html || ""), "text/html");
  const walk = (node) => {
    for (const el of [...node.childNodes]) {
      if (el.nodeType === 3) continue;
      if (el.nodeType !== 1 || DROP.has(el.tagName.toUpperCase())) { el.remove(); continue; }
      walk(el);
      if (!KEEP.has(el.tagName)) { el.replaceWith(...el.childNodes); continue; }
      const style = CSS_OK.map((k) => [k, el.style.getPropertyValue(k)]).filter(([, v]) => v && !/url\(|expression|var\(/i.test(v));
      const a = {};
      const take = (n, ok) => { const v = el.getAttribute(n); if (v != null && ok(v)) a[n] = v; };
      if (el.tagName === "A") take("href", (v) => /^(https?:|mailto:|#)/i.test(v));
      if (el.tagName === "IMG") { take("src", (v) => /^data:image\/(png|jpeg|gif);base64,/i.test(v)); take("alt", () => true); }
      // 原稿のフリーページの印(文章モードと原稿を行き来しても、フリーページに戻せるように)
      if (el.tagName === "IMG" || el.tagName === "P") take("data-free", (v) => /^[\w-]{1,40}$/.test(v));
      if (el.tagName === "TD" || el.tagName === "TH") { take("colspan", (v) => /^\d+$/.test(v)); take("rowspan", (v) => /^\d+$/.test(v)); }
      if (el.tagName === "MARK") take("data-hl", (v) => Object.hasOwn(HL, v));
      if (el.tagName === "SPAN") take("data-cid", (v) => /^\d+$/.test(v));
      if (el.tagName === "EM" && el.classList.contains("sesame")) a.class = "sesame";
      if (el.tagName === "HR" && el.classList.contains("pb")) a.class = "pb";
      if (el.tagName === "FONT") { const c = hex(el.getAttribute("color")); if (c) style.push(["color", c]); }
      for (const x of [...el.attributes]) el.removeAttribute(x.name);
      for (const [k, v] of Object.entries(a)) el.setAttribute(k, v);
      for (const [k, v] of style) el.style.setProperty(k, v);
      if (el.tagName === "IMG" && !a.src) el.remove();
    }
  };
  walk(doc.body);
  normalizeRoot(doc.body);
  return doc.body.innerHTML;
}
function normalizeRoot(root) {
  const d = root.ownerDocument, isBlock = (n) => n.nodeType === 1 && /^(P|H1|H2|H3|UL|OL|TABLE|BLOCKQUOTE|PRE|HR|DIV)$/.test(n.tagName);
  let p = null;
  for (const n of [...root.childNodes]) {
    if (isBlock(n)) {
      p = null;
      if (n.tagName === "DIV") {
        if ([...n.childNodes].some(isBlock)) { normalizeRoot(n); n.replaceWith(...n.childNodes); }
        else { const np = d.createElement("p"); np.style.cssText = n.style.cssText; np.append(...n.childNodes); n.replaceWith(np); }
      }
      continue;
    }
    if (!p) { if (n.nodeType === 3 && !n.data.trim()) { n.remove(); continue; } p = d.createElement("p"); n.before(p); }
    p.appendChild(n);
  }
}

export function textMap(root) {
  let text = "";
  const segs = [];
  let first = true;
  const startBlock = (prefix) => { if (!first) text += "\n"; first = false; text += prefix; };
  const hasBlock = (el) => !!el.querySelector(":scope>p,:scope>div,:scope>ul,:scope>ol,:scope>table,:scope>h1,:scope>h2,:scope>h3,:scope>blockquote,:scope>pre");
  const inline = (n) => {
    if (n.nodeType === 3) { const t = n.data.replace(/​/g, "​"); segs.push({ node: n, start: text.length, len: t.length }); text += t; return; }
    if (n.nodeType !== 1 || n.tagName === "RT") return;
    if (n.tagName === "BR") { if (n.nextSibling) text += "\n"; return; }
    if (n.tagName === "UL" || n.tagName === "OL" || n.tagName === "TABLE" || BLOCKS.has(n.tagName)) { block(n); return; }
    for (const c of n.childNodes) inline(c);
  };
  const block = (el) => {
    if (el.nodeType !== 1) return inline(el);
    if (el.tagName === "HR") { if (el.classList.contains("pb")) startBlock(""); return; }
    if (BLOCKS.has(el.tagName) && !hasBlock(el)) {
      startBlock(el.tagName === "H1" ? "# " : el.tagName === "H2" ? "## " : "");
      for (const c of el.childNodes) inline(c);
      return;
    }
    for (const c of el.childNodes) { if (c.nodeType === 3) { if (c.data.trim()) { startBlock(""); inline(c); } } else if (c.nodeType === 1) { if (BLOCKS.has(c.tagName) || /^(UL|OL|TABLE|TBODY|THEAD|TR|HR|COLGROUP)$/.test(c.tagName)) block(c); else { startBlock(""); inline(c); } } }
  };
  for (const c of root.childNodes) { if (c.nodeType === 1) block(c); else if (c.nodeType === 3 && c.data.trim()) { startBlock(""); inline(c); } }
  return { text, segs };
}

// 原稿 → 文章モード。原稿で 1 ページを使う画像・フリーページは、前後に改ページを入れて 1 ページにする
// (フリーページは印 data-free を付け、原稿に戻すときに [[フリーページ:番号]] に戻す)
export function fromText(text, images = {}, free = {}) {
  const inline = (s) => {
    let h = esc(s);
    h = h.replace(/[|｜]([^《》\n]+)《([^》\n]+)》/g, "<ruby>$1<rt>$2</rt></ruby>").replace(/([一-鿿々〆]+)《([^》\n]+)》/g, "<ruby>$1<rt>$2</rt></ruby>").replace(/《《([^》\n]+)》》/g, '<em class="sesame">$1</em>');
    return h.replace(/\[\[((?:大|小|太|斜|下|消|\d{2,3}%)+):([^\]\n]+)\]\]/g, (m, k, t) => {
      let r = t;
      if (k.includes("太")) r = `<b>${r}</b>`;
      if (k.includes("斜")) r = `<i>${r}</i>`;
      if (k.includes("下")) r = `<u>${r}</u>`;
      if (k.includes("消")) r = `<s>${r}</s>`;
      const z = /大|小|\d{2,3}%/.exec(k);
      if (z) r = `<span style="font-size:${z[0] === "大" ? 150 : z[0] === "小" ? 70 : parseInt(z[0], 10)}%">${r}</span>`;
      return r;
    });
  };
  const out = [], PB = '<hr class="pb">';
  const page = (h) => { if (out.length && out[out.length - 1] !== PB) out.push(PB); out.push(h, PB); };
  for (const raw of String(text || "").replace(/\r\n?/g, "\n").split("\n")) {
    const t = raw.replace(/\s+$/, "");
    let m;
    if (/^\[\[(改ページ|pb)\]\]$/.test(t)) { if (out[out.length - 1] !== PB) out.push(PB); }
    else if ((m = /^!\[\[img:([^|\]]+)(?:\|(\d+))?\]\]$/.exec(t)) && /^data:image\/(png|jpeg|gif);/.test(images[m[1]] || "")) page(`<p><img src="${images[m[1]]}" style="width:${m[2] || 100}%"></p>`);
    else if ((m = /^\[\[(?:フリーページ|free):([^\]]+)\]\]$/.exec(t))) {
      const fr = free[m[1]] || {}, id = esc(m[1]);
      page(fr.kind === "img" && /^data:image\/(png|jpeg|gif);/.test(fr.src || "") ? `<p><img src="${fr.src}" style="width:100%" data-free="${id}"></p>` : `<p data-free="${id}">${esc(T("［フリーページ {0}］", m[1]))}</p>`);
    }
    else if (/^\[\[(?:目次|toc)\]\]$/.test(t)) continue;
    else if ((m = /^(#{1,3})\s*(.*)$/.exec(t))) out.push(`<h${m[1].length}>${inline(m[2]) || "<br>"}</h${m[1].length}>`);
    else out.push(`<p>${inline(t) || "<br>"}</p>`);
  }
  return out.join("") || "<p><br></p>";
}

export function toNotation(html, md) {
  const root = new DOMParser().parseFromString(html || "", "text/html").body, images = {};
  const inline = (n) => {
    if (n.nodeType === 3) return n.data.replace(/​/g, "");
    if (n.nodeType !== 1 || n.tagName === "RT") return "";
    if (n.tagName === "BR") return n.nextSibling ? "\n" : "";
    if (n.tagName === "IMG") {
      if (n.dataset.free && !md) return `\n[[フリーページ:${n.dataset.free}]]\n`;
      const id = String(Object.keys(images).length + 1);
      images[id] = n.getAttribute("src");
      return md ? `![${n.getAttribute("alt") || ""}](${images[id]})` : `\n![[img:${id}|${parseInt(n.style.width, 10) || 90}]]\n`;
    }
    let s = [...n.childNodes].map(inline).join("");
    if (!s) return "";
    if (n.tagName === "RUBY") return `｜${s}《${n.querySelector("rt")?.textContent || ""}》`;
    if (n.tagName === "EM" && n.classList.contains("sesame")) return md ? s : `《《${s}》》`;
    const wrap = (a, z, k) => (s.includes("\n") ? s : md ? a + s + z : `[[${k}:${s}]]`);
    if (/^(B|STRONG)$/.test(n.tagName)) return wrap("**", "**", "太");
    if (/^(I|EM)$/.test(n.tagName)) return wrap("*", "*", "斜");
    if (/^(S|STRIKE|DEL)$/.test(n.tagName)) return wrap("~~", "~~", "消");
    if (n.tagName === "U") return md ? `<u>${s}</u>` : wrap("", "", "下");
    if (n.tagName === "A" && md) return `[${s}](${n.getAttribute("href")})`;
    return s;
  };
  const out = [];
  const block = (el) => {
    if (el.nodeType === 3) { if (el.data.trim()) out.push(el.data); return; }
    const tag = el.tagName;
    if (tag === "P" && el.dataset.free) { if (!md) out.push(`[[フリーページ:${el.dataset.free}]]`); return; }
    if (tag === "HR") out.push(el.classList.contains("pb") ? (md ? "---" : "[[改ページ]]") : md ? "---" : "");
    else if (/^H[123]$/.test(tag)) out.push("#".repeat(md ? +tag[1] : Math.min(2, +tag[1])) + " " + inline(el));
    else if (tag === "UL" || tag === "OL") [...el.children].forEach((li, i) => out.push((tag === "OL" ? `${i + 1}. ` : md ? "- " : "・") + inline(li)));
    else if (tag === "TABLE") {
      const rows = [...el.rows].map((r) => [...r.cells].flatMap((c) => [inline(c).replace(/\n+/g, " ").trim(), ...Array(md ? c.colSpan - 1 : 0).fill("")]));
      if (md && rows.length) out.push([`| ${rows[0].join(" | ")} |`, `| ${rows[0].map(() => "---").join(" | ")} |`, ...rows.slice(1).map((r) => `| ${r.join(" | ")} |`)].join("\n"));
      else out.push(...rows.map((r) => r.join("　")));
    } else if (tag === "BLOCKQUOTE" && md) out.push("> " + inline(el));
    else out.push(inline(el).replace(/^\n+|\n+$/g, ""));
  };
  for (const c of root.childNodes) block(c);
  let lines = out.join(md ? "\n\n" : "\n").split("\n");
  if (!md) {
    // 画像・フリーページは原稿ではそれだけで 1 ページなので、前後の改ページは要らない
    const solo = (l) => /^(!\[\[img:|\[\[(フリーページ|free):)/.test(l || "");
    lines = lines.filter((l, i) => !(/^\[\[(改ページ|pb)\]\]$/.test(l) && (solo(lines[i - 1]) || solo(lines[i + 1]))));
  }
  return { text: lines.join("\n"), images };
}

async function readImage(file) {
  const url = await new Promise((ok, ng) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = ng; r.readAsDataURL(file); });
  return toWordImage(url, file.name);
}
export async function toWordImage(url, name = "") {
  const img = new Image();
  await new Promise((ok, ng) => { img.onload = ok; img.onerror = () => ng(new Error(`${T("この画像は読み込めませんでした")}: ${name}`)); img.src = url; });
  const w = img.naturalWidth || 800, h = img.naturalHeight || 600;
  if (/^data:image\/(png|jpeg|gif);base64,/i.test(url)) return url;
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  c.getContext("2d").drawImage(img, 0, 0, w, h);
  return c.toDataURL("image/png");
}

export const wordCss = `
#cca-ms.word [data-tab="fmt"]:not([data-word]),#cca-ms:not(.word) [data-word],#cca-ms.word [data-t="cover"],#cca-ms.word [data-t="ill"],#cca-ms.word [data-tab="cover"],#cca-ms.word [data-tab="ill"],#cca-ms.word [data-tab="out"]:not([data-word]),#cca-ms.word [data-k="mdins"],#cca-ms.word [data-k="msins"],#cca-ms.word [data-k="mdins"]+*,#cca-ms.word [data-k="msdoc"],#cca-ms.word [data-c="ms-latest"]{display:none!important}
#cca-ms.word .main{grid-template-columns:var(--lw,330px) minmax(0,1fr)}
#cca-ms.word .main>.col:not(.l):not(.m),#cca-ms.word .col.m>:not(.wd),#cca-ms:not(.word) .col.m>.wd{display:none!important}
#cca-ms.word .main>.cca-split:nth-of-type(2){display:none}
#cca-ms .wd{flex:1;display:flex;flex-direction:column;min-height:0;min-width:0;gap:6px}
#cca-ms .wtb{display:flex;flex-wrap:wrap;gap:4px;align-items:center}
#cca-ms .wtb button,#cca-ms .wtb select{min-height:26px;padding:2px 8px;font-size:13px;width:auto}
#cca-ms .wtb input[type=color]{width:34px;height:26px;padding:0}
#cca-ms .wtb input[type=number]{width:64px}
#cca-ms .wtb .sep{width:1px;align-self:stretch;background:var(--border,#3a4250);margin:0 2px}
#cca-ms .wbody{flex:1;display:flex;gap:8px;min-height:0}
#cca-ms .wscroll{flex:1;overflow:auto;--wgap:color-mix(in srgb,var(--bg,#1a1e25) 60%,#8a8f98);background:var(--wgap);padding:14px;min-width:0;position:relative}
#cca-ms .wcm{width:230px;flex:none;overflow:auto;display:flex;flex-direction:column;gap:6px}
#cca-ms .wcm:empty{display:none}
#cca-ms .wc1{border:1px solid var(--border,#3a4250);border-radius:6px;padding:6px;font-size:12.5px;cursor:pointer}
#cca-ms .wc1.cur{border-color:#d99a00}
#cca-ms .wc1 q{display:block;color:var(--muted,#9fb0c2);overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
#cca-ms .wc1 textarea{width:100%;box-sizing:border-box;min-height:48px;margin:4px 0}
`;

// paper rules: kept out of the theme's automatic color conversion; colors come from --paper / --paper-fg
export const wordPaperCss = `
#cca-ms .wpage :is(b,strong,summary,small,label){color:inherit!important}
#cca-ms .wpage{background:var(--paper,white);color:var(--paper-fg,black);box-sizing:border-box;margin:0 auto;box-shadow:0 2px 10px #0008;outline:none;overflow-wrap:anywhere;text-align:left;caret-color:var(--paper-fg,black)}
#cca-ms .wpage.v{writing-mode:vertical-rl;margin:0 0 0 auto}
#cca-ms .wpage p,#cca-ms .wpage h1,#cca-ms .wpage h2,#cca-ms .wpage h3{margin:0;color:inherit;white-space:pre-wrap}
#cca-ms .wpage h1{font-size:160%;font-weight:700}#cca-ms .wpage h2{font-size:135%;font-weight:700}#cca-ms .wpage h3{font-size:115%;font-weight:700}
#cca-ms .wpage ul,#cca-ms .wpage ol{margin:0;padding-inline-start:2em}
#cca-ms .wpage blockquote{margin:0;margin-inline-start:2em}
#cca-ms .wpage pre{margin:0;font-family:monospace;white-space:pre-wrap}
#cca-ms .wpage table{border-collapse:collapse;inline-size:100%;table-layout:fixed}
#cca-ms .wpage td,#cca-ms .wpage th{border:1px solid var(--paper-fg,black);padding:2px 6px;vertical-align:top;color:var(--paper-fg,black);background:var(--paper,white)}
#cca-ms .wpage th{background:color-mix(in srgb,var(--paper-fg,black) 10%,var(--paper,white));font-weight:700}
#cca-ms .wpage img{max-width:100%;height:auto;cursor:pointer;vertical-align:bottom}
#cca-ms .wpage img.sel{outline:3px solid #3db4a6}
#cca-ms .wimgbox{position:absolute;pointer-events:none;border:1px solid var(--accent,#3db4a6);box-sizing:border-box;z-index:4}
#cca-ms .wimgbox[hidden]{display:none}
#cca-ms .wimgbox i{position:absolute;width:11px;height:11px;box-sizing:border-box;background:var(--paper,white);border:2px solid var(--accent,#3db4a6);pointer-events:auto;touch-action:none}
#cca-ms .wimgbox [data-h=nw]{left:-6px;top:-6px;cursor:nwse-resize}#cca-ms .wimgbox [data-h=ne]{right:-6px;top:-6px;cursor:nesw-resize}
#cca-ms .wimgbox [data-h=sw]{left:-6px;bottom:-6px;cursor:nesw-resize}#cca-ms .wimgbox [data-h=se]{right:-6px;bottom:-6px;cursor:nwse-resize}
#cca-ms .wimgbox u,#cca-ms .wimgbox b{position:absolute;inset:0;text-decoration:none}
#cca-ms .wimgbox b{display:none;overflow:hidden}#cca-ms .wimgbox s{position:absolute;box-shadow:0 0 0 9999px #0009}
#cca-ms .wimgbox [data-h=n],#cca-ms .wimgbox [data-h=s],#cca-ms .wimgbox [data-h=w],#cca-ms .wimgbox [data-h=e]{display:none}
#cca-ms .wimgbox.crop b{display:block}
#cca-ms .wimgbox.crop i{display:block}
#cca-ms .wimgbox [data-h=n]{left:calc(50% - 6px);top:-6px;cursor:ns-resize}#cca-ms .wimgbox [data-h=s]{left:calc(50% - 6px);bottom:-6px;cursor:ns-resize}
#cca-ms .wimgbox [data-h=w]{top:calc(50% - 6px);left:-6px;cursor:ew-resize}#cca-ms .wimgbox [data-h=e]{top:calc(50% - 6px);right:-6px;cursor:ew-resize}
#cca-ms .wpage mark{color:inherit;background:transparent}
#cca-ms .wpage :is(b,strong,span[style*="font-weight: bold"],span[style*="font-weight:bold"],span[style*="font-weight: 600"],span[style*="font-weight: 700"],span[style*="font-weight: 800"],span[style*="font-weight: 900"]){font-weight:700;-webkit-text-stroke:var(--cca-bw,.08em) currentColor}
#cca-ms .wpage [style*="text-align: justify"],[style*="text-align:justify"]{text-justify:inter-character}
${Object.entries(HL).map(([k, v]) => `#cca-ms .wpage mark[data-hl="${k}"]{background:${v};${/^(blue|darkBlue|darkRed|darkMagenta|darkGreen|black|darkCyan)$/.test(k) ? "color:#fff;" : ""}}`).join("")}
#cca-ms .wpage [data-cid]{background:color-mix(in srgb,orange 22%,var(--paper,white));border-block-end:2px solid orange}
#cca-ms .wpage [data-cid].cur{background:color-mix(in srgb,orange 55%,var(--paper,white))}
#cca-ms .wpage em.sesame{font-style:normal;text-emphasis:filled sesame;-webkit-text-emphasis:filled sesame}
#cca-ms .wpage hr.pb{border:0;border-block-start:2px dashed gray;margin-block:12px;cursor:default}
#cca-ms .wpage{position:relative}
#cca-ms .wpage.paged hr.pb{border:0;margin:0;height:0}
#cca-ms .wpage .wgap{display:block;pointer-events:none;user-select:none;background:linear-gradient(to bottom,var(--paper,white) var(--a),var(--wgap,gray) var(--a),var(--wgap,gray) var(--b),var(--paper,white) var(--b))}
#cca-ms .wpage .wgap.wfl{background:none}
#cca-ms .wpage.alt table{inline-size:calc(100% - 2 * var(--bind))!important}
#cca-ms .wpage.alt img{max-width:calc(100% - var(--bind))}
#cca-ms .wdrop{position:absolute;pointer-events:none;background:var(--accent,#3db4a6);z-index:5}
#cca-ms .wdrop[hidden]{display:none}
#cca-ms .wdrop::before,#cca-ms .wdrop::after{content:"";position:absolute;left:-4px;border:5px solid transparent}
#cca-ms .wdrop::before{top:0;border-top-color:var(--accent,#3db4a6)}
#cca-ms .wdrop::after{bottom:0;border-bottom-color:var(--accent,#3db4a6)}
#cca-ms .wdrop.v::before,#cca-ms .wdrop.v::after{top:-4px;bottom:auto}
#cca-ms .wdrop.v::before{left:0;border-color:transparent transparent transparent var(--accent,#3db4a6)}
#cca-ms .wdrop.v::after{left:auto;right:0;border-color:transparent var(--accent,#3db4a6) transparent transparent}
#cca-ms .wpage a{color:var(--paper-link,color-mix(in srgb,royalblue 80%,var(--paper-fg,black)));text-decoration:underline}
::highlight(cca-w-issue){background-color:#ff8a8a}
::highlight(cca-w-find){background-color:#8fe3d8}
::highlight(cca-w-cur){background-color:#ffb347}
`;

export function createWordEditor(host, api) {
  host.innerHTML = "";
  const opt = (v, l) => `<option value="${v}">${esc(l)}</option>`;
  const btn = (c, label, title, key) => `<button type="button" data-w="${c}" title="${esc(T(title || label) + (key ? ` (${key})` : ""))}">${T(label)}</button>`;
  host.innerHTML = `<div class="wtb">
    ${btn("undo", "↶", "元に戻す", "Ctrl+Z")}${btn("redo", "↷", "やり直す", "Ctrl+Y")}<span class="sep"></span>
    <select data-ws="block" title="${esc(T("段落の種類"))}">${opt("P", T("本文"))}${opt("H1", T("見出し 1"))}${opt("H2", T("見出し 2"))}${opt("H3", T("見出し 3"))}${opt("BLOCKQUOTE", T("引用"))}</select>
    <select data-ws="size" title="${esc(T("文字の大きさ(pt)"))}">${opt("", T("大きさ"))}${[8, 9, 10, 10.5, 11, 12, 14, 16, 18, 20, 24, 28, 36, 48, 72].map((n) => opt(n, n + "pt")).join("")}</select>
    ${btn("bold", "<b>B</b>", "太字", "Ctrl+B")}${btn("italic", "<i>I</i>", "斜体", "Ctrl+I")}${btn("underline", "<u>U</u>", "下線", "Ctrl+U")}${btn("strikeThrough", "<s>S</s>", "取り消し線")}${btn("superscript", "x²", "上付き", "Ctrl+Shift+=")}${btn("subscript", "x₂", "下付き", "Ctrl+=")}
    <input type="color" data-ws="color" value="#ff0000" title="${esc(T("文字の色"))}">
    <span class="sep"></span>
    <select data-ws="hl" title="${esc(T("マーカー"))}">${opt("", "🖍 " + T("マーカー"))}${Object.keys(HL).map((k) => opt(k, T(HL_NAMES[k]))).join("")}${opt("none", T("マーカーを消す"))}</select>
    ${btn("comment", "💬 コメント", "選んだ文字にコメントを付ける", "Ctrl+Alt+M")}${btn("ruby", "ルビ")}${btn("sesame", "傍点")}
    <span class="sep"></span>
    ${btn("justifyLeft", "左揃え", "", "Ctrl+L")}${btn("justifyCenter", "中央揃え", "", "Ctrl+E")}${btn("justifyRight", "右揃え", "", "Ctrl+R")}${btn("justifyFull", "両端揃え", "", "Ctrl+J")}
    ${btn("insertUnorderedList", "・箇条書き", "箇条書き", "Ctrl+Shift+L")}${btn("insertOrderedList", "1. 番号", "番号付き")}
    ${btn("outdent", "⇤", "インデントを減らす")}${btn("indent", "⇥", "インデントを増やす")}
    <select data-ws="line" title="${esc(T("行間"))}">${opt("", T("行間"))}${[1, 1.15, 1.5, 1.75, 2, 2.5, 3].map((n) => opt(n, n)).join("")}</select>
    ${btn("link", "リンク", "", "Ctrl+K")}
    <span class="sep"></span>
    ${btn("image", "＋ 画像をアップロード", "パソコンの画像を選んで入れます(ドラッグ&ドロップや貼り付けでも入ります)")}<input type="file" hidden multiple accept="image/*,.bmp,.webp,.avif,.svg" data-ws="file">
    <select data-ws="pick" title="${esc(T("ライブラリの画像を選んで、カーソルの所に入れます"))}"></select>
    <select data-ws="table" title="${esc(T("表"))}">${opt("", "▦ " + T("表"))}${opt("new", T("表を入れる"))}${opt("ra", T("上に行を追加"))}${opt("rb", T("下に行を追加"))}${opt("ca", T("左に列を追加"))}${opt("cb", T("右に列を追加"))}${opt("mr", T("右のセルと結合"))}${opt("md", T("下のセルと結合"))}${opt("sp", T("セルの結合を解除"))}${opt("th", T("見出しセルの切り替え"))}${opt("dr", T("行を削除"))}${opt("dc", T("列を削除"))}${opt("dt", T("表を削除"))}</select>
    ${btn("pb", "改ページ", "", "Ctrl+Enter")}${btn("removeFormat", "書式を消す", "", "Ctrl+Space")}
    <label class="note" data-ws="imgbox" hidden>${esc(T("画像の幅(%)"))} <input type="number" data-ws="imgw" min="5" max="100" step="5"></label>
    ${btn("crop", "トリミング")}
  </div><div class="wbody"><div class="wscroll"><div class="wpage" data-no-theme contenteditable="true" spellcheck="false"></div></div><div class="wcm"></div></div>`;
  const q = (s) => host.querySelector(s);
  const page = q(".wpage"), cm = q(".wcm");
  let comments = {}, saved = null, selImg = null, curCid = "";
  let undo = [], redo = [], last = "", timer = 0;

  const offsetsOf = () => {
    const s = getSelection();
    if (!s.rangeCount || !page.contains(s.anchorNode)) return null;
    const r = s.getRangeAt(0), len = (n, o) => { const x = document.createRange(); x.selectNodeContents(page); x.setEnd(n, o); return x.toString().length; };
    return [len(r.startContainer, r.startOffset), len(r.endContainer, r.endOffset)];
  };
  const setOffsets = (o) => {
    if (!o) return;
    const w = document.createTreeWalker(page, NodeFilter.SHOW_TEXT), r = document.createRange();
    let n, at = 0, s = false;
    r.selectNodeContents(page); r.collapse(false);
    while ((n = w.nextNode())) {
      const e = at + n.length;
      if (!s && o[0] <= e) { r.setStart(n, Math.max(0, o[0] - at)); s = true; }
      if (s && o[1] <= e) { r.setEnd(n, Math.max(0, o[1] - at)); break; }
      at = e;
    }
    const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
  };
  const pureHtml = () => { if (!page.querySelector(".wgap")) return page.innerHTML; const c = page.cloneNode(true); for (const g of c.querySelectorAll(".wgap")) g.remove(); c.normalize(); return c.innerHTML; };
  const state = () => ({ html: pureHtml(), comments: JSON.stringify(comments), sel: offsetsOf() });
  const commit = () => {
    clearTimeout(timer); timer = 0;
    const s = state(), key = s.html + s.comments;
    if (key === last) return;
    undo.push(s); if (undo.length > 100) undo.shift(); redo = []; last = key;
  };
  const changed = (now) => {
    clearTimeout(timer);
    if (now) commit(); else timer = setTimeout(commit, 600);
    pageLater();
    api.onChange();
  };
  const restore = (s) => { cropEnd(false); page.innerHTML = s.html; comments = JSON.parse(s.comments); last = s.html + s.comments; paginate(); setOffsets(s.sel); pickImg(null); drawComments(); api.onChange(); };
  const doUndo = () => { if (timer) commit(); if (undo.length < 2) return; redo.push(undo.pop()); restore(undo[undo.length - 1]); };
  const doRedo = () => { const s = redo.pop(); if (!s) return; undo.push(s); restore(s); };

  // page view: fills the rest of each page with a spacer so the pages are shown apart, as in a word processor
  let geo = null, pgRaf = 0;
  const unpage = () => { const gs = page.querySelectorAll(".wgap"); if (!gs.length) return; const ps = new Set(); for (const g of gs) { ps.add(g.parentNode); g.remove(); } for (const p of ps) p.normalize(); };
  const lineBoxes = (el) => {
    const r = document.createRange(); r.selectNodeContents(el);
    const out = [];
    for (const b of [...r.getClientRects()].filter((x) => x.height > 0).sort((a, c) => a.top - c.top)) {
      const l = out[out.length - 1];
      if (l && b.top < l.b - 2) l.b = Math.max(l.b, b.bottom); else out.push({ t: b.top, b: b.bottom });
    }
    return out;
  };
  const lineStart = (el, top) => {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, { acceptNode: (n) => (n.nodeType === 3 ? (n.length && !n.parentElement.closest("rt") ? 1 : 3) : n.tagName === "IMG" ? 1 : 3) });
    const x = document.createRange(), mid = (n, i) => { x.setStart(n, i); x.setEnd(n, i + 1); const b = x.getBoundingClientRect(); return b.height ? (b.top + b.bottom) / 2 : -Infinity; };
    let n, at = null;
    while ((n = w.nextNode())) {
      if (n.nodeType === 1) { const b = n.getBoundingClientRect(); if ((b.top + b.bottom) / 2 > top) { at = document.createRange(); at.setStartBefore(n); break; } continue; }
      if (mid(n, n.length - 1) <= top) continue;
      let lo = 0, hi = n.length - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (mid(n, m) > top) hi = m; else lo = m + 1; }
      at = document.createRange(); at.setStart(n, lo); break;
    }
    const rb = at && (at.startContainer.nodeType === 1 ? at.startContainer : at.startContainer.parentElement).closest("ruby");
    if (rb && el.contains(rb)) { at = document.createRange(); at.setStartBefore(rb); }
    return at;
  };
  const blocksOf = (el, out = []) => {
    for (const c of el.children) {
      if (c.classList.contains("wgap")) continue;
      if (c.tagName === "UL" || c.tagName === "OL" || (c.tagName === "BLOCKQUOTE" && c.querySelector(":scope > :is(p,h1,h2,h3,ul,ol,table,pre,blockquote)"))) blocksOf(c, out);
      else out.push(c);
    }
    return out;
  };
  const paginate = () => {
    cancelAnimationFrame(pgRaf); pgRaf = 0;
    unpage();
    const on = !!geo && !geo.v && geo.cols < 2;
    page.classList.toggle("paged", on);
    // とじしろ: 紙は中央のまま、ページごとに文字を左右にずらす(左右の回り込みで行の幅を作る。保存する内容には入らない)
    const alt = on && geo.bind > 0;
    page.classList.toggle("alt", alt);
    if (alt) page.style.setProperty("--bind", geo.bind + "px");
    if (geo && !geo.v) { page.style.paddingLeft = (alt ? geo.ml : geo.pl) + "px"; page.style.paddingRight = (alt ? geo.mr : geo.pr) + "px"; }
    const sides = [];
    const shape = (n) => sides.forEach((el, s) => {
      const { H, G, mt, bind, first } = geo, x0 = s ? bind : 0, x1 = s ? 0 : bind, pts = [`${x0}px 0px`];
      for (let i = 0; i < n; i++) if ((i % 2 === 0) === (first !== !!s)) { const a = Math.max(0, i * (H + G) - mt), b = i * (H + G) + H - mt; pts.push(`${x0}px ${a}px`, `${x1}px ${a}px`, `${x1}px ${b}px`, `${x0}px ${b}px`); }
      el.style.height = Math.max(0, n * (H + G) - G - mt - geo.mb) + "px";
      el.style.shapeOutside = `polygon(${pts.join(",")})`;
    });
    if (alt) {
      for (const s of ["left", "right"]) { const el = document.createElement("span"); el.className = "wgap wfl"; el.contentEditable = "false"; el.setAttribute("aria-hidden", "true"); el.style.cssText = `float:${s};width:${geo.bind}px`; sides.push(el); }
      page.prepend(...sides);
      shape(Math.ceil(page.scrollHeight / (geo.H + geo.G)) + 2);
    }
    if (!geo) return;
    if (!on) { page.style.minHeight = geo.minH; return; }
    const { H, G, mt, mb } = geo, pr = page.getBoundingClientRect(), sc = pr.height / (page.offsetHeight || 1) || 1;
    const plan = [];
    let shift = 0, k = 0, force = false, lastB = mt;
    const step = (u) => {
      const t = (u.t - pr.top) / sc + shift, b = (u.b - pr.top) / sc + shift;
      if (b < t) return;
      while (t >= (k + 1) * (H + G)) k++;
      if (force || (b > k * (H + G) + H - mb + 0.5 && t > k * (H + G) + mt + 0.5)) {
        let at;
        if (u.line == null) { at = document.createRange(); at.setStartBefore(u.el); } else at = lineStart(u.el, u.line);
        if (at) { const h = (k + 1) * (H + G) + mt - t; plan.push({ at, h, a: Math.max(0, h - mt - G), b: h - mt }); shift += h; k++; force = false; lastB = b + h; }
        else lastB = b;
      } else lastB = b;
      if (u.pb) force = true;
    };
    for (const el of blocksOf(page)) {
      const rc = el.getBoundingClientRect(), pb = el.tagName === "HR" && el.classList.contains("pb");
      const crosses = (rc.bottom - pr.top) / sc + shift > (Math.floor(((rc.top - pr.top) / sc + shift) / (H + G)) * (H + G)) + H - mb + 0.5;
      if (!crosses || /^(TABLE|HR|IMG)$/.test(el.tagName)) { step({ el, t: rc.top, b: rc.bottom, pb }); continue; }
      const ls = lineBoxes(el);
      if (ls.length < 2) { step({ el, t: rc.top, b: rc.bottom }); continue; }
      ls.forEach((l, i) => step({ el, t: i ? l.t : rc.top, b: i === ls.length - 1 ? Math.max(l.b, rc.bottom) : l.b, line: i ? l.t : null }));
    }
    if (force) { const at = document.createRange(); at.selectNodeContents(page); at.collapse(false); const h = (k + 1) * (H + G) + mt - lastB; plan.push({ at, h, a: Math.max(0, h - mt - G), b: h - mt }); k++; }
    const gaps = [];
    for (let i = plan.length - 1; i >= 0; i--) {
      const p = plan[i], g = document.createElement("span");
      g.className = "wgap"; g.contentEditable = "false"; g.setAttribute("aria-hidden", "true");
      g.style.cssText = `height:${p.h}px;--a:${p.a}px;--b:${p.b}px`;
      p.at.insertNode(g); gaps.push(g);
    }
    const lefts = gaps.map((g) => g.getBoundingClientRect().left);
    gaps.forEach((g, i) => { g.style.marginLeft = (pr.left - lefts[i]) / sc + "px"; g.style.width = page.offsetWidth + "px"; });
    page.style.minHeight = (k + 1) * (H + G) - G + "px";
    if (alt) shape(k + 1);
  };
  const pageLater = () => { if (!pgRaf) pgRaf = requestAnimationFrame(() => { paginate(); placeBox(); }); };

  const range = () => {
    const s = getSelection();
    if (s.rangeCount && page.contains(s.anchorNode) && page.contains(s.focusNode)) return s.getRangeAt(0);
    return saved && page.contains(saved.startContainer) ? saved : null;
  };
  const focusSel = () => { const r = range(); page.focus({ preventScroll: true }); if (r) { const s = getSelection(); s.removeAllRanges(); s.addRange(r); } return range(); };
  const closest = (sel, node) => { const n = node || range()?.startContainer; const el = n?.nodeType === 3 ? n.parentElement : n; const hit = el?.closest?.(sel); return hit && hit !== page && page.contains(hit) ? hit : null; };
  const textsIn = (r) => {
    const out = [], w = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = w.nextNode())) {
      if (!r.intersectsNode(n) || n.parentElement.closest("rt")) continue;
      let a = n === r.startContainer ? r.startOffset : 0, b = n === r.endContainer ? r.endOffset : n.length;
      if (b > a) out.push([n, a, b]);
    }
    return out.map(([n, a, b]) => { if (b < n.length) n.splitText(b); return a > 0 ? n.splitText(a) : n; });
  };
  const reselect = (nodes) => { if (!nodes.length) return; const r = document.createRange(); r.setStart(nodes[0], 0); r.setEnd(nodes[nodes.length - 1], nodes[nodes.length - 1].length); const s = getSelection(); s.removeAllRanges(); s.addRange(r); saved = r.cloneRange(); };
  const unwrapAround = (node, sel) => {
    let el;
    while ((el = node.parentElement.closest(sel)) && page.contains(el) && el !== page) {
      const before = document.createRange(); before.setStart(el, 0); before.setEndBefore(node);
      const after = document.createRange(); after.setStartAfter(node); after.setEnd(el, el.childNodes.length);
      const a = before.extractContents(), b = after.extractContents();
      if (a.textContent) { const c = el.cloneNode(false); c.appendChild(a); el.before(c); }
      if (b.textContent) { const c = el.cloneNode(false); c.appendChild(b); el.after(c); }
      el.replaceWith(...el.childNodes);
    }
  };
  const wrapSelection = (make, strip) => {
    const r = focusSel();
    if (!r || r.collapsed) { api.msg(T("文字を選んでから使ってください")); return null; }
    commit();
    const nodes = textsIn(r);
    for (const n of nodes) {
      if (strip) unwrapAround(n, strip);
      const el = make?.();
      if (el) { n.before(el); el.appendChild(n); }
    }
    reselect(nodes); changed(true);
    return nodes;
  };

  const marker = (name) => wrapSelection(name === "none" ? null : () => { const m = document.createElement("mark"); m.dataset.hl = name; return m; }, "mark");
  const styleSpan = (prop, val) => wrapSelection(() => { const s = document.createElement("span"); s.style.setProperty(prop, val); return s; });
  const addComment = () => {
    const id = String(Math.max(0, ...Object.keys(comments).map(Number)) + 1);
    const nodes = wrapSelection(() => { const s = document.createElement("span"); s.dataset.cid = id; return s; });
    if (!nodes?.length) return;
    comments[id] = { author: api.author(), text: "", date: new Date().toISOString().slice(0, 19) + "Z" };
    curCid = id; changed(true); drawComments(); cm.querySelector(`[data-c="${id}"] textarea`)?.focus();
  };
  const removeComment = (id) => {
    commit();
    for (const el of page.querySelectorAll(`[data-cid="${id}"]`)) el.replaceWith(...el.childNodes);
    delete comments[id]; changed(true); drawComments();
  };
  const drawComments = () => {
    const ids = [], seen = new Set();
    for (const el of page.querySelectorAll("[data-cid]")) { const id = el.dataset.cid; if (comments[id] && !seen.has(id)) { seen.add(id); ids.push(id); } }
    cm.innerHTML = ids.map((id) => `<div class="wc1${id === curCid ? " cur" : ""}" data-c="${id}"><b>${esc(comments[id].author || T("コメント"))}</b><q>${esc([...page.querySelectorAll(`[data-cid="${id}"]`)].map((e) => e.textContent).join(""))}</q><textarea>${esc(comments[id].text)}</textarea><button type="button">${esc(T("削除"))}</button></div>`).join("");
    for (const box of cm.children) {
      const id = box.dataset.c;
      box.querySelector("textarea").oninput = (e) => { comments[id].text = e.target.value; changed(); };
      box.querySelector("button").onclick = (e) => { e.stopPropagation(); removeComment(id); };
      box.onclick = (e) => { if (e.target.tagName !== "TEXTAREA") page.querySelector(`[data-cid="${id}"]`)?.scrollIntoView({ block: "center", inline: "center" }); setCur(id); };
    }
  };
  const setCur = (id) => {
    curCid = id;
    for (const el of page.querySelectorAll("[data-cid]")) el.classList.toggle("cur", el.dataset.cid === id);
    for (const el of cm.children) el.classList.toggle("cur", el.dataset.c === id);
  };

  const insertNodes = (nodes) => {
    const r = focusSel() || (() => { const x = document.createRange(); x.selectNodeContents(page.lastElementChild || page); x.collapse(false); return x; })();
    r.deleteContents();
    for (const n of nodes) { r.insertNode(n); r.setStartAfter(n); r.collapse(true); }
    const s = getSelection(); s.removeAllRanges(); s.addRange(r); saved = r.cloneRange();
  };
  const insertBlock = (el) => {
    let at = closest("p,h1,h2,h3,ul,ol,table,blockquote,pre");
    while (at && at.parentElement !== page && !/^(TD|TH)$/.test(at.parentElement.tagName)) at = at.parentElement;
    const p = document.createElement("p"); p.innerHTML = "<br>";
    if (at) { at.after(el); if (!at.textContent && !at.querySelector("img,table") && at.tagName === "P") at.remove(); } else page.appendChild(el);
    el.after(p);
    const r = document.createRange(); r.setStart(el.tagName === "TABLE" ? el.rows[0].cells[0] : p, 0); r.collapse(true);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r); saved = r.cloneRange();
  };
  // splits the paragraph at the caret, so the text after it starts on the next page
  const pageBreak = () => {
    if (!focusSel()) { const x = document.createRange(); x.selectNodeContents(page.lastElementChild || page); x.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(x); }
    commit(); unpage();
    const r = getSelection().getRangeAt(0);
    r.deleteContents();
    const rb = closest("ruby", r.startContainer);
    if (rb) { r.setStartBefore(rb); r.collapse(true); }
    let top = r.startContainer;
    while (top !== page && top.parentNode !== page) top = top.parentNode;
    if (top === page) { top = page.childNodes[r.startOffset - 1] || page.firstChild; r.setStartAfter(top); r.collapse(true); }
    const hr = document.createElement("hr"); hr.className = "pb";
    const empty = (el) => !el.textContent && !el.querySelector("img,table,hr");
    const fill = (el) => { if (empty(el)) (el.querySelector("li:last-child") || el).replaceChildren(document.createElement("br")); };
    let next;
    if (top.nodeType !== 1 || /^(TABLE|HR|IMG)$/.test(top.tagName) || !top.contains(r.startContainer)) {
      next = top.nextElementSibling;
      top.after(hr);
      if (!next) { next = document.createElement("p"); next.innerHTML = "<br>"; hr.after(next); }
    } else {
      const tail = document.createRange(); tail.setStart(r.startContainer, r.startOffset); tail.setEndAfter(top);
      next = tail.extractContents().firstElementChild;
      top.after(hr, next);
      if (/^H[1-6]$/.test(next.tagName) && empty(next)) { const p = document.createElement("p"); next.replaceWith(p); next = p; }
      fill(next);
      if (empty(top) && top.previousElementSibling) top.remove(); else fill(top);
    }
    const c = document.createRange(); c.setStart(next.querySelector("li") || next, 0); c.collapse(true);
    const s = getSelection(); s.removeAllRanges(); s.addRange(c); saved = c.cloneRange();
    changed(true);
  };
  const addImages = async (files, urls = []) => {
    const out = [];
    for (const f of files) { try { out.push(await readImage(f)); } catch (e) { api.msg(e.message, "error"); } }
    for (const u of urls) { try { out.push(await toWordImage(u)); } catch (e) { api.msg(e.message, "error"); } }
    if (!out.length) return;
    commit();
    insertNodes(out.map((src) => { const im = document.createElement("img"); im.src = src; return im; }));
    changed(true);
  };
  let crop = null; // { l, t, r, b }: part cut off from each side (0-1)
  const showCrop = () => {
    const c = crop || { l: 0, t: 0, r: 0, b: 0 }, pc = (n) => n * 100 + "%";
    for (const el of [imgBox.querySelector("u"), imgBox.querySelector("s")]) Object.assign(el.style, { left: pc(c.l), top: pc(c.t), right: pc(c.r), bottom: pc(c.b) });
    imgBox.classList.toggle("crop", !!crop);
    q('[data-w="crop"]').classList.toggle("on", !!crop);
  };
  const cropKey = (e) => {
    if (!page.isConnected || (e.key !== "Enter" && e.key !== "Escape")) return;
    e.preventDefault(); e.stopPropagation(); cropEnd(e.key === "Enter");
  };
  const cropStart = () => {
    if (!selImg) return;
    crop = { l: 0, t: 0, r: 0, b: 0 }; window.addEventListener("keydown", cropKey, true); showCrop(); placeBox();
  };
  const cropEnd = (apply) => {
    const c = crop, im = selImg;
    if (!c) return;
    crop = null; window.removeEventListener("keydown", cropKey, true); showCrop();
    if (!apply || !im || !page.contains(im) || !(c.l || c.t || c.r || c.b) || !im.naturalWidth) return;
    const W = im.naturalWidth, H = im.naturalHeight, cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.round(W * (1 - c.l - c.r))); cv.height = Math.max(1, Math.round(H * (1 - c.t - c.b)));
    cv.getContext("2d").drawImage(im, Math.round(W * c.l), Math.round(H * c.t), cv.width, cv.height, 0, 0, cv.width, cv.height);
    // keep the on-screen scale of the picture
    const shown = im.offsetWidth * (1 - c.l - c.r), base = Math.max(1, im.parentElement.clientWidth), v = page.classList.contains("v");
    commit();
    im.src = cv.toDataURL(/^data:image\/jpeg/i.test(im.src) ? "image/jpeg" : "image/png", 0.92);
    im.style.height = "";
    im.style.width = v ? Math.round(shown) + "px" : Math.max(1, Math.min(100, Math.round((shown / base) * 1000) / 10)) + "%";
    if (!v) q('[data-ws="imgw"]').value = Math.round(parseFloat(im.style.width));
    changed(true);
  };
  const pickImg = (im) => {
    if (crop && im !== selImg) cropEnd(true);
    selImg?.classList.remove("sel"); if (selImg && !selImg.getAttribute("class")) selImg.removeAttribute("class");
    selImg = im; q('[data-ws="imgbox"]').hidden = !im; q('[data-w="crop"]').style.display = im ? "" : "none";
    if (im) { im.classList.add("sel"); q('[data-ws="imgw"]').value = parseInt(im.style.width, 10) || Math.min(100, Math.round((im.offsetWidth / Math.max(1, im.parentElement.clientWidth)) * 100)); }
    placeBox();
  };
  // resize handles around the selected picture (aspect ratio is kept)
  const imgBox = document.createElement("div");
  imgBox.className = "wimgbox"; imgBox.hidden = true;
  imgBox.innerHTML = `<b><s></s></b><u>${["nw", "n", "ne", "w", "e", "sw", "s", "se"].map((h) => `<i data-h="${h}"></i>`).join("")}</u>`;
  q(".wscroll").appendChild(imgBox);
  const placeBox = () => {
    if (!selImg || !page.contains(selImg)) { imgBox.hidden = true; return; }
    const sc = q(".wscroll"), sr = sc.getBoundingClientRect(), b = selImg.getBoundingClientRect();
    imgBox.style.cssText = `left:${b.left - sr.left + sc.scrollLeft}px;top:${b.top - sr.top + sc.scrollTop}px;width:${b.width}px;height:${b.height}px`;
    imgBox.hidden = false;
  };
  imgBox.addEventListener("pointerdown", (e) => {
    const h = e.target.dataset.h, im = selImg;
    if (!h || !im || e.button) return;
    e.preventDefault();
    if (crop) {
      const handle = e.target, b = im.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY, from = { ...crop };
      const cl = (n, other) => Math.max(0, Math.min(0.95 - other, n));
      const move = (ev) => {
        const dx = (ev.clientX - x0) / Math.max(1, b.width), dy = (ev.clientY - y0) / Math.max(1, b.height);
        if (h.includes("w")) crop.l = cl(from.l + dx, crop.r);
        if (h.includes("e")) crop.r = cl(from.r - dx, crop.l);
        if (h[0] === "n") crop.t = cl(from.t + dy, crop.b);
        if (h[0] === "s") crop.b = cl(from.b - dy, crop.t);
        showCrop();
      };
      const end = () => { for (const t of ["pointerup", "pointercancel"]) handle.removeEventListener(t, end); handle.removeEventListener("pointermove", move); };
      handle.setPointerCapture(e.pointerId);
      handle.addEventListener("pointermove", move); handle.addEventListener("pointerup", end); handle.addEventListener("pointercancel", end);
      return;
    }
    commit();
    e.target.setPointerCapture(e.pointerId);
    const handle = e.target, b = im.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY, ratio = b.width / Math.max(1, b.height);
    const base = Math.max(1, im.parentElement.clientWidth), v = page.classList.contains("v"), before = im.getAttribute("style");
    const move = (ev) => {
      const dx = (ev.clientX - x0) * (h.includes("w") ? -1 : 1), dy = (ev.clientY - y0) * (h[0] === "n" ? -1 : 1);
      const w = Math.max(16, b.width + (Math.abs(dx) > Math.abs(dy * ratio) ? dx : dy * ratio));
      im.style.height = "";
      im.style.width = v ? Math.round(w) + "px" : Math.max(5, Math.min(100, Math.round((w / base) * 100))) + "%";
      if (!v) q('[data-ws="imgw"]').value = parseInt(im.style.width, 10);
      placeBox();
    };
    const end = (ev) => {
      handle.removeEventListener("pointermove", move); handle.removeEventListener("pointerup", end); handle.removeEventListener("pointercancel", end);
      if (ev.type === "pointercancel") { if (before === null) im.removeAttribute("style"); else im.setAttribute("style", before); placeBox(); return; }
      changed(true);
    };
    handle.addEventListener("pointermove", move); handle.addEventListener("pointerup", end); handle.addEventListener("pointercancel", end);
  });

  const grid = (table) => {
    const g = [];
    [...table.rows].forEach((row, y) => {
      g[y] = g[y] || [];
      let x = 0;
      for (const c of row.cells) {
        while (g[y][x]) x++;
        for (let j = 0; j < c.rowSpan; j++) { g[y + j] = g[y + j] || []; for (let i = 0; i < c.colSpan; i++) g[y + j][x + i] = c; }
        x += c.colSpan;
      }
    });
    return g;
  };
  const newCell = (tag = "TD") => { const c = document.createElement(tag); c.innerHTML = "<br>"; return c; };
  const posIn = (g, cell) => { for (let y = 0; y < g.length; y++) { const x = g[y].indexOf(cell); if (x >= 0) return [x, y]; } return [0, 0]; };
  const cellBefore = (g, row, x, y) => { for (let i = x; i < g[y].length; i++) if (g[y][i] && g[y][i].parentElement === row) return g[y][i]; return null; };
  const tableOp = async (op) => {
    focusSel(); commit();
    if (op === "new") {
      const spec = await askText(T("行と列の数(例: 3x4)"), "3x3", { T });
      const m = /^\s*(\d+)\s*[x×*,]\s*(\d+)\s*$/i.exec(spec || "");
      if (!m) return;
      const t = document.createElement("table"), b = t.createTBody();
      for (let y = 0; y < Math.min(200, +m[1] || 1); y++) { const r = b.insertRow(); for (let x = 0; x < Math.min(30, +m[2] || 1); x++) r.appendChild(newCell()); }
      focusSel(); insertBlock(t); changed(true); return;
    }
    const cell = closest("td,th"), table = cell?.closest("table");
    if (!table) { api.msg(T("表の中にカーソルを置いてから使ってください")); return; }
    let g = grid(table);
    const [x, y] = posIn(g, cell);
    if (op === "dt") table.remove();
    else if (op === "ra" || op === "rb") {
      const at = op === "ra" ? y : y + cell.rowSpan, tr = document.createElement("tr");
      for (let i = 0; i < g[0].length; i++) {
        const c = g[at]?.[i];
        if (c && at > 0 && g[at - 1][i] === c) { if (g[at][i - 1] !== c) c.rowSpan++; } else tr.appendChild(newCell());
      }
      if (at < table.rows.length) table.rows[at].before(tr); else table.rows[table.rows.length - 1].after(tr);
    } else if (op === "ca" || op === "cb") {
      const at = op === "ca" ? x : x + cell.colSpan;
      for (let j = 0; j < table.rows.length; j++) {
        const c = g[j][at];
        if (c && at > 0 && g[j][at - 1] === c) { if (g[j - 1]?.[at] !== c) c.colSpan++; }
        else table.rows[j].insertBefore(newCell(), cellBefore(g, table.rows[j], at, j));
      }
    } else if (op === "dr") {
      for (let i = 0; i < g[y].length; i++) {
        const c = g[y][i];
        if (!c || c.rowSpan < 2 || g[y][i - 1] === c) continue;
        if (c.parentElement === table.rows[y]) { c.rowSpan--; const next = table.rows[y + 1]; next.insertBefore(c, cellBefore(g, next, i + c.colSpan, y + 1)); } else c.rowSpan--;
      }
      table.rows[y].remove(); if (!table.rows.length) table.remove();
    } else if (op === "dc") {
      for (const c of new Set(g.map((row) => row[x]).filter(Boolean))) { if (c.colSpan > 1) c.colSpan--; else c.remove(); }
      if (![...table.rows].some((r) => r.cells.length)) table.remove();
    } else if (op === "mr" || op === "md") {
      const o = op === "mr" ? g[y][x + cell.colSpan] : g[y + cell.rowSpan]?.[x];
      const [ox, oy] = o ? posIn(g, o) : [0, 0];
      if (!o || (op === "mr" ? oy !== y || o.rowSpan !== cell.rowSpan : ox !== x || o.colSpan !== cell.colSpan)) { api.msg(T("結合できるセルがありません")); return; }
      if (o.textContent.trim() || o.querySelector("img")) { if (!cell.textContent.trim() && !cell.querySelector("img")) cell.innerHTML = ""; else cell.appendChild(document.createElement("br")); cell.append(...o.childNodes); }
      if (op === "mr") cell.colSpan += o.colSpan; else cell.rowSpan += o.rowSpan;
      o.remove();
    } else if (op === "sp") {
      const w = cell.colSpan, h = cell.rowSpan;
      cell.removeAttribute("colspan"); cell.removeAttribute("rowspan");
      for (let j = y; j < y + h; j++) {
        const ref = j === y ? cell.nextSibling : cellBefore(g, table.rows[j], x + w, j);
        for (let i = j === y ? 1 : 0; i < w; i++) table.rows[j].insertBefore(newCell(), ref);
      }
    } else if (op === "th") {
      const n = document.createElement(cell.tagName === "TH" ? "td" : "th");
      for (const a of cell.attributes) n.setAttribute(a.name, a.value);
      n.append(...cell.childNodes); cell.replaceWith(n);
      const r = document.createRange(); r.setStart(n, 0); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    }
    changed(true);
  };

  const selBlocks = () => {
    const r = focusSel(); if (!r) return [];
    return [...page.querySelectorAll("p,h1,h2,h3,pre,li,div")].filter((b) => r.intersectsNode(b) && !b.querySelector("p,h1,h2,h3,pre,li,div"));
  };
  const setBlocks = (fn) => { commit(); unpage(); const list = selBlocks(); if (!list.length) return; list.forEach(fn); changed(true); };
  const indent = (d) => {
    if (closest("li")) return exec(d > 0 ? "indent" : "outdent");
    setBlocks((b) => { const n = Math.max(0, Math.min(20, (parseFloat(b.style.marginInlineStart) || 0) + d * 2)); if (n) b.style.marginInlineStart = n + "em"; else b.style.removeProperty("margin-inline-start"); });
  };
  const link = async () => {
    const old = closest("a"), keep = focusSel()?.cloneRange();
    if (!old && (!keep || keep.collapsed)) return api.msg(T("文字を選んでから使ってください"));
    const url = await askText(T("リンク先のURL(空にすると解除)"), old?.getAttribute("href") || "https://", { T });
    if (url === null || url === undefined) return;
    const v = url.trim();
    if (v && v !== "https://" && !/^(https?:|mailto:|#)/i.test(v)) return api.msg(T("http、https、mailto で始まるURLを入力してください"));
    if (keep) { saved = keep; const sel = getSelection(); sel.removeAllRanges(); sel.addRange(keep); }
    commit(); unpage();
    if (old) { if (v && v !== "https://") old.setAttribute("href", v); else old.replaceWith(...old.childNodes); return changed(true); }
    if (v && v !== "https://") wrapSelection(() => { const a = document.createElement("a"); a.setAttribute("href", v); return a; }, "a");
  };
  const exec = (c, v) => { focusSel(); commit(); document.execCommand("styleWithCSS", false, false); document.execCommand(c, false, v); changed(true); };
  // set the alignment on the paragraphs themselves (execCommand nests <p> inside <p> here)
  const ALIGN = { justifyLeft: "left", justifyCenter: "center", justifyRight: "right", justifyFull: "justify" };
  // lines that end with a line break are stretched to the full width as well; only the last line of the paragraph stays as it is.
  // The text after the last break moves to its own paragraph, so that the lines before it can be stretched with text-align-last.
  const justLines = (el) => {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT), brk = [];
    let n;
    while ((n = w.nextNode())) {
      if (n.nodeType === 1) { if (n.tagName === "BR") brk.push({ n, o: -1 }); continue; }
      if (n.parentElement.closest("rt")) continue;
      for (let i = n.data.indexOf("\n"); i >= 0; i = n.data.indexOf("\n", i + 1)) brk.push({ n, o: i });
    }
    const after = (b) => { const r = document.createRange(); if (b.o < 0) r.setStartAfter(b.n); else r.setStart(b.n, b.o + 1); r.setEnd(el, el.childNodes.length); return r; };
    for (let i = brk.length - 1; i >= 0; i--) {
      const r = after(brk[i]);
      if (!r.toString().trim() && !r.cloneContents().querySelector("img")) continue;
      const before = document.createRange(); before.setStart(el, 0); before.setEnd(r.startContainer, r.startOffset);
      if (!before.toString().replace(/\n/g, "").trim()) return;
      const rest = r.extractContents(), p2 = el.cloneNode(false);
      p2.appendChild(rest); p2.style.textAlignLast = "";
      if (brk[i].o < 0) brk[i].n.remove(); else brk[i].n.data = brk[i].n.data.slice(0, brk[i].o);
      el.style.textAlignLast = "justify"; el.after(p2);
      return;
    }
  };
  const align = (c) => {
    // no cursor or selection has been placed in the page yet: the whole text is meant
    const none = !range();
    focusSel(); commit();
    const r = range(), Q = "p,h1,h2,h3,li,td,th,blockquote,pre,div:not(.wgap)";
    const list = r || none ? [...page.querySelectorAll(Q)].filter((el) => !el.closest(".wgap") && !el.querySelector(Q) && (none || r.intersectsNode(el))) : [];
    // a selection that only touches the start of the next paragraph does not include it
    if (!none && list.length > 1 && !r.collapsed) { const x = document.createRange(); x.setStart(list.at(-1), 0); x.setEnd(r.endContainer, r.endOffset); if (!x.toString()) list.pop(); }
    if (!list.length) return exec(c);
    unpage();
    const picked = !none && !r.collapsed;
    const oneLine = (el) => { const x = document.createRange(); x.selectNodeContents(el); return new Set([...x.getClientRects()].filter((b) => b.width > 0).map((b) => Math.round(b.top))).size <= 1; };
    for (const el of list) {
      el.style.textAlign = ALIGN[c];
      el.style.textAlignLast = "";
      if (c === "justifyFull" && /^(P|DIV)$/.test(el.tagName)) {
        justLines(el);
        // a selected paragraph of one line is stretched to the full width as well
        if (picked && !el.style.textAlignLast && el.textContent.trim() && oneLine(el)) el.style.textAlignLast = "justify";
      }
      if (!el.getAttribute("style")) el.removeAttribute("style");
    }
    changed(true);
  };
  const run = async (c) => {
    if (ALIGN[c]) return align(c);
    if (c === "undo") return doUndo();
    if (c === "redo") return doRedo();
    if (c === "comment") return addComment();
    if (c === "image") return q('[data-ws="file"]').click();
    if (c === "sesame") { const on = closest("em.sesame"); return wrapSelection(on ? null : () => { const e = document.createElement("em"); e.className = "sesame"; return e; }, "em.sesame"); }
    if (c === "ruby") {
      const old = closest("ruby");
      if (old) { commit(); old.querySelector("rt")?.remove(); old.replaceWith(...old.childNodes); return changed(true); }
      let r = focusSel();
      if (!r || r.collapsed || r.startContainer !== r.endContainer) return api.msg(T("ルビを付ける文字を、1 つの段落の中で選んでください"));
      const rt = await askText(T("ルビ(ふりがな)"), "", { T });
      r = focusSel();
      if (!rt || !r || r.collapsed) return;
      commit();
      const ruby = document.createElement("ruby"), e = document.createElement("rt");
      e.textContent = rt; ruby.append(r.extractContents().textContent, e); r.insertNode(ruby);
      return changed(true);
    }
    if (c === "pb") return pageBreak();
    if (c === "crop") return crop ? cropEnd(true) : cropStart();
    if (c === "indent" || c === "outdent") return indent(c === "indent" ? 1 : -1);
    if (c === "link") return link();
    exec(c);
  };
  q('[data-w="crop"]').style.display = "none";
  for (const b of host.querySelectorAll("button[data-w]")) { b.onmousedown = (e) => e.preventDefault(); b.onclick = () => run(b.dataset.w); }
  const pickList = () => { q('[data-ws="pick"]').innerHTML = opt("", T("(ライブラリから挿入)")) + (api.images() || []).map((v) => opt(esc(v), v)).join(""); };
  const sel = (k, fn) => { q(`[data-ws="${k}"]`).onchange = (e) => { const v = e.target.value; e.target.value = ""; if (v) fn(v); }; };
  sel("block", (v) => exec("formatBlock", v));
  sel("size", (v) => styleSpan("font-size", v + "pt"));
  sel("hl", marker);
  sel("line", (v) => setBlocks((b) => { b.style.lineHeight = v; }));
  sel("table", tableOp);
  if (api.images) sel("pick", (v) => addImages([], [api.imageUrl(v)]));
  if (api.images) { q('[data-ws="pick"]').onfocus = pickList; pickList(); } else q('[data-ws="pick"]').remove();
  q('[data-ws="color"]').onchange = (e) => styleSpan("color", e.target.value);
  q('[data-ws="file"]').onchange = (e) => { addImages([...e.target.files]); e.target.value = ""; };
  q('[data-ws="imgw"]').onchange = (e) => { if (!selImg) return; commit(); selImg.style.height = ""; selImg.style.width = Math.max(5, Math.min(100, +e.target.value || 100)) + "%"; changed(true); };

  document.addEventListener("selectionchange", () => { const s = getSelection(); if (s.rangeCount && page.contains(s.anchorNode) && page.contains(s.focusNode)) saved = s.getRangeAt(0).cloneRange(); });
  page.addEventListener("beforeinput", (e) => { cropEnd(false); if (/^delete/.test(e.inputType)) unpage(); });
  page.addEventListener("load", pageLater, true);
  document.fonts?.addEventListener?.("loadingdone", pageLater);
  page.addEventListener("input", () => { if (!page.firstElementChild) { page.innerHTML = "<p><br></p>"; } changed(); drawCommentsLater(); });
  let cmTimer = 0;
  const drawCommentsLater = () => { clearTimeout(cmTimer); cmTimer = setTimeout(() => { if (!cm.contains(document.activeElement)) drawComments(); }, 700); };
  page.addEventListener("focus", () => document.execCommand("defaultParagraphSeparator", false, "p"));
  page.addEventListener("click", (e) => { pickImg(e.target.tagName === "IMG" ? e.target : null); const c = e.target.closest("[data-cid]"); setCur(c ? c.dataset.cid : ""); const a = e.target.closest("a"); if (a) e.preventDefault(); });
  page.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
    if (mod && (k === "z" || k === "y") && !e.altKey) { e.preventDefault(); e.stopPropagation(); if (k === "y" || e.shiftKey) doRedo(); else doUndo(); return; }
    if (mod && !e.isComposing) {
      const sizes = [8, 9, 10, 10.5, 11, 12, 14, 16, 18, 20, 24, 28, 36, 48, 72];
      const curPt = () => { const n = range()?.startContainer, el = n?.nodeType === 3 ? n.parentElement : n; return Math.round((parseFloat(getComputedStyle(el || page).fontSize) || 16) * 7.5) / 10; };
      let f = null;
      if (e.altKey) f = { 1: () => exec("formatBlock", "H1"), 2: () => exec("formatBlock", "H2"), 3: () => exec("formatBlock", "H3"), m: () => addComment() }[k];
      else if (e.shiftKey) f = { enter: () => run("pb"), l: () => exec("insertUnorderedList"), n: () => exec("formatBlock", "P"), "+": () => exec("superscript"), ">": () => { const c = curPt(); styleSpan("font-size", (sizes.find((x) => x > c) || c + 1) + "pt"); }, "<": () => { const c = curPt(); styleSpan("font-size", ([...sizes].reverse().find((x) => x < c) || Math.max(1, c - 1)) + "pt"); } }[k];
      else f = { k: () => link(), enter: () => run("pb"), b: () => exec("bold"), i: () => exec("italic"), u: () => exec("underline"), e: () => align("justifyCenter"), l: () => align("justifyLeft"), r: () => align("justifyRight"), j: () => align("justifyFull"), "=": () => exec("subscript"), "+": () => exec("superscript"), " ": () => exec("removeFormat"), "]": () => styleSpan("font-size", curPt() + 1 + "pt"), "[": () => styleSpan("font-size", Math.max(1, curPt() - 1) + "pt") }[k];
      if (!f && e.shiftKey && k === "=") f = () => exec("superscript");
      if (f) { e.preventDefault(); e.stopPropagation(); f(); return; }
    }
    if (selImg && (k === "delete" || k === "backspace")) { e.preventDefault(); commit(); selImg.remove(); pickImg(null); changed(true); return; }
    if (k === "tab") {
      e.preventDefault();
      const cell = closest("td,th");
      if (!cell) { if (closest("li")) exec(e.shiftKey ? "outdent" : "indent"); else document.execCommand("insertText", false, "\t"); return; }
      const all = [...cell.closest("table").querySelectorAll("td,th")];
      let next = all[all.indexOf(cell) + (e.shiftKey ? -1 : 1)];
      if (!next && !e.shiftKey) { tableOp("rb"); next = [...closest("table", cell).querySelectorAll("td,th")][all.length]; }
      if (next) { const r = document.createRange(); r.selectNodeContents(next); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
    }
  });
  const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes("Files");
  const pointAt = (e) => document.caretRangeFromPoint?.(e.clientX, e.clientY) || (() => { const p = document.caretPositionFromPoint?.(e.clientX, e.clientY); if (!p) return null; const x = document.createRange(); x.setStart(p.offsetNode, p.offset); x.collapse(true); return x; })();
  let dragImg = null, dragRange = null;
  page.addEventListener("pointerdown", (e) => { if (e.target.tagName === "IMG") e.target.draggable = true; });
  page.addEventListener("dragstart", (e) => {
    dragImg = null; dragRange = null;
    if (e.target.tagName === "IMG") dragImg = e.target;
    else { const s = getSelection(); if (s.rangeCount && !s.isCollapsed && page.contains(s.anchorNode) && page.contains(s.focusNode)) dragRange = s.getRangeAt(0).cloneRange(); }
    if (dragImg || dragRange) { e.dataTransfer.effectAllowed = "move"; try { e.dataTransfer.setData("text/plain", dragImg ? " " : dragRange.toString()); } catch { } }
  });
  const scroller = q(".wscroll"), dropMark = document.createElement("div");
  dropMark.className = "wdrop"; dropMark.hidden = true; scroller.appendChild(dropMark);
  const hideDrop = () => { dropMark.hidden = true; };
  const showDrop = (e) => {
    const r = pointAt(e);
    if (!r || !page.contains(r.startContainer) || (dragRange && dragRange.isPointInRange(r.startContainer, r.startOffset)) || (dragImg && (r.startContainer === dragImg || dragImg.contains(r.startContainer)))) return hideDrop();
    let b = [...r.getClientRects()].find((x) => x.height || x.width);
    if (!b) {
      const c = r.startContainer, el = c.nodeType === 1 ? c.childNodes[r.startOffset] || c.childNodes[r.startOffset - 1] || c : c.parentElement;
      const eb = (el.nodeType === 1 ? el : el.parentElement).getBoundingClientRect(), after = c.nodeType === 1 && !c.childNodes[r.startOffset];
      b = { left: after ? eb.right : eb.left, top: eb.top, width: eb.width, height: eb.height };
    }
    const sr = scroller.getBoundingClientRect(), x = b.left - sr.left + scroller.scrollLeft, y = b.top - sr.top + scroller.scrollTop;
    dropMark.style.cssText = page.classList.contains("v") ? `left:${x}px;top:${y - 1}px;width:${b.width || 16}px;height:2px` : `left:${x - 1}px;top:${y}px;width:2px;height:${b.height || 16}px`;
    dropMark.classList.toggle("v", page.classList.contains("v"));
    dropMark.hidden = false;
  };
  page.addEventListener("dragend", () => { dragImg = null; dragRange = null; hideDrop(); });
  page.addEventListener("dragleave", (e) => { if (!page.contains(e.relatedTarget)) hideDrop(); });
  page.addEventListener("dragover", (e) => { if (hasFiles(e)) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; showDrop(e); } else if (dragImg || dragRange) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; showDrop(e); } });
  const fillEmpty = (el) => { const b = el?.closest?.("p,h1,h2,h3,li,td,th,blockquote,div"); if (b && b !== page && !b.textContent && !b.querySelector("img,br,table,hr")) b.append(document.createElement("br")); };
  page.addEventListener("drop", (e) => {
    hideDrop();
    if (!hasFiles(e) && (dragImg || dragRange)) {
      e.preventDefault(); e.stopPropagation();
      const at = pointAt(e), img = dragImg, rng = dragRange;
      dragImg = null; dragRange = null;
      if (!at || !page.contains(at.startContainer)) return;
      if (img) {
        if (img === at.startContainer || img.contains(at.startContainer)) return;
        const from = img.parentElement;
        commit(); at.insertNode(img); fillEmpty(from); pickImg(img); changed(true); return;
      }
      if (rng.comparePoint(at.startContainer, at.startOffset) === 0) return;
      const from = rng.startContainer.nodeType === 1 ? rng.startContainer : rng.startContainer.parentElement;
      commit();
      const frag = rng.extractContents();
      at.insertNode(frag);
      fillEmpty(from);
      const s = getSelection(); s.removeAllRanges(); s.addRange(at);
      page.normalize(); changed(true); return;
    }
    if (!hasFiles(e)) { setTimeout(() => { page.innerHTML = cleanHtml(page.innerHTML); changed(true); }, 0); return; }
    e.preventDefault(); e.stopPropagation();
    const r = pointAt(e);
    if (r && page.contains(r.startContainer)) { saved = r; const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
    addImages([...e.dataTransfer.files].filter((f) => f.type.startsWith("image/") || /\.(png|jpe?g|gif|bmp|webp|avif|svg|ico)$/i.test(f.name)));
  });
  page.addEventListener("paste", (e) => {
    const d = e.clipboardData, files = [...(d?.files || [])].filter((f) => f.type.startsWith("image/")), html = d?.getData("text/html");
    e.preventDefault();
    if (files.length && !html) { addImages(files); return; }
    commit();
    if (html) document.execCommand("insertHTML", false, cleanHtml(html).replace(/ data-cid="\d+"/g, ""));
    else document.execCommand("insertText", false, d.getData("text/plain"));
    changed(true);
  });

  const toRange = (map, a, b) => {
    const find = (at, end) => map.segs.find((s) => (end ? at > s.start && at <= s.start + s.len : at >= s.start && at < s.start + s.len));
    const s = find(a, false) || map.segs.find((x) => x.start >= a), t = find(b, true) || find(a, false) || s;
    if (!s || !t) return null;
    const r = document.createRange();
    r.setStart(s.node, Math.max(0, Math.min(s.len, a - s.start))); r.setEnd(t.node, Math.max(0, Math.min(t.len, b - t.start)));
    return r;
  };

  return {
    refreshPick: () => { if (api.images && q('[data-ws="pick"]')) pickList(); },
    page,
    load(html, c) {
      comments = JSON.parse(JSON.stringify(c || {}));
      page.innerHTML = cleanHtml(html) || "<p><br></p>";
      undo = []; redo = []; last = ""; saved = null; curCid = ""; pickImg(null); commit(); drawComments(); pageLater();
    },
    get() {
      const c = page.cloneNode(true);
      for (const g of c.querySelectorAll(".wgap")) g.remove();
      c.normalize();
      for (const el of c.querySelectorAll(".sel,.cur")) { el.classList.remove("sel", "cur"); if (!el.getAttribute("class")) el.removeAttribute("class"); }
      for (const el of c.querySelectorAll("[draggable]")) el.removeAttribute("draggable");
      const used = new Set([...c.querySelectorAll("[data-cid]")].map((e) => e.dataset.cid));
      return { html: c.innerHTML, comments: Object.fromEntries(Object.entries(comments).filter(([k]) => used.has(k))) };
    },
    text: () => textMap(page).text,
    apply(wf, family) {
      const [w, h] = pageMm(wf);
      page.classList.toggle("v", !!wf.vertical);
      page.style.cssText = `${wf.vertical ? `height:${h}mm;min-width:${w}mm;width:max-content` : `width:${w}mm;min-height:${h}mm`};padding:${wf.mt}mm ${+wf.mr + (+wf.bind || 0) - bindShift(wf, 0)}mm ${wf.mb}mm ${+wf.ml + bindShift(wf, 0)}mm;font-family:${family};font-size:${wf.size}pt;line-height:${wf.pitch};${wf.cols > 1 ? `column-count:${wf.cols};column-gap:8mm;` : ""}`;
      const fitW = () => { page.style.zoom = ""; const av = Math.min(page.parentElement?.clientWidth || 0, window.innerWidth) - 28, ww = page.offsetWidth; if (window.innerWidth > 760) return; const z = (av > 100 && ww > av ? av / ww : 1) * (+page.closest("#cca-ms")?.dataset.wz || 1); if (z !== 1) page.style.zoom = String(z); }; page._fitW = fitW; fitW(); if (!page._fit) { page._fit = 1; let lw = 0; new ResizeObserver(() => { const w = page.parentElement.clientWidth; if (w === lw) return; lw = w; page._fitW(); paginate(); }).observe(page.parentElement); }
      const px = 96 / 25.4;
      geo = { H: h * px, G: 16, mt: wf.mt * px, mb: wf.mb * px, bind: (+wf.bind || 0) * px, first: wf.bindSide !== "right", ml: +wf.ml * px, mr: +wf.mr * px, pl: (+wf.ml + bindShift(wf, 0)) * px, pr: (+wf.mr + (+wf.bind || 0) - bindShift(wf, 0)) * px, v: !!wf.vertical, cols: +wf.cols || 1, minH: page.style.minHeight };
      paginate();
    },
    highlight(issues, marks) {
      if (!window.CSS?.highlights) return;
      const map = textMap(page), set = (name, list) => { const r = list.map((x) => toRange(map, x[0], x[1])).filter(Boolean); if (r.length) CSS.highlights.set(name, new Highlight(...r)); else CSS.highlights.delete(name); };
      set("cca-w-issue", issues.map((x) => [x.start, x.end]));
      set("cca-w-find", marks.filter((m) => !m.cur).map((m) => [m.s, m.e]));
      set("cca-w-cur", marks.filter((m) => m.cur).map((m) => [m.s, m.e]));
    },
    select(a, b, focus) {
      const map = textMap(page), r = toRange(map, a, b ?? a);
      if (!r) return;
      r.startContainer.parentElement.scrollIntoView({ block: "center", inline: "center" });
      if (!focus) return;
      page.focus({ preventScroll: true });
      const s = getSelection(); s.removeAllRanges(); s.addRange(r); saved = r.cloneRange();
    },
    selection() {
      const r = range(); if (!r) return [0, 0];
      const map = textMap(page);
      const off = (n, o) => { const s = map.segs.find((x) => x.node === n); if (s) return s.start + o; const x = document.createRange(); x.setStart(n, o); const t = map.segs.find((v) => x.comparePoint(v.node, 0) >= 0); return t ? t.start : map.text.length; };
      return [off(r.startContainer, r.startOffset), off(r.endContainer, r.endOffset)];
    },
    replace(edits) {
      commit();
      const map = textMap(page);
      for (const x of [...edits].sort((a, b) => b.start - a.start)) {
        const r = toRange(map, x.start, x.end);
        if (!r) continue;
        if (r.startContainer === r.endContainer) { const n = r.startContainer; n.replaceData(r.startOffset, r.endOffset - r.startOffset, x.text); }
        else { r.deleteContents(); r.insertNode(document.createTextNode(x.text)); }
      }
      changed(true); drawComments();
    },
    undo: doUndo, redo: doRedo,
  };
}

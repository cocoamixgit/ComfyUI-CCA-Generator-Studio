import { T } from "./cca_i18n.js";
import { HL, defWf, WPAGES, pageMm, textMap, cleanHtml, toWordImage } from "./cca_word.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const NS = `xmlns:w="${W}" xmlns:r="${R}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"`;
const XD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const x = (s) => String(s ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿​]/g, "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const tw = (mm) => Math.round((mm * 1440) / 25.4);
const colorHex = (v) => {
  const s = String(v || "").trim();
  if (/^#[0-9a-f]{6}$/i.test(s)) return s.slice(1).toUpperCase();
  const m = /^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i.exec(s);
  return m ? [m[1], m[2], m[3]].map((n) => (+n).toString(16).padStart(2, "0")).join("").toUpperCase() : "";
};
const family = (f) => String(f || "").split(",")[0].trim().replace(/^["']|["']$/g, "");
const halfPt = (v, base) => {
  const m = /^([\d.]+)(pt|px|%|em)$/.exec(String(v || "").trim());
  if (!m) return base;
  const n = +m[1];
  return Math.max(2, Math.round((m[2] === "pt" ? n : m[2] === "px" ? n * 0.75 : m[2] === "%" ? (base / 2) * n / 100 : (base / 2) * n) * 2));
};
const b64Bytes = (url) => Uint8Array.from(atob(url.slice(url.indexOf(",") + 1)), (c) => c.charCodeAt(0));
const loadImg = (src) => new Promise((ok, ng) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ng(new Error(T("画像を読み込めませんでした"))); i.src = src; });

export async function docxParts({ html, comments, wf, title, author, defaultFont }) {
  const root = new DOMParser().parseFromString(cleanHtml(html), "text/html").body;
  const base = Math.round(wf.size * 2);
  const [pw, ph] = pageMm(wf);
  const textW = pw - wf.ml - wf.mr - (+wf.bind || 0), textH = ph - wf.mt - wf.mb;
  const bodyW = ((wf.vertical ? textH : textW) - (wf.cols - 1) * 8) / wf.cols;
  const media = [], rels = [], nums = [];
  let relId = 10, drawId = 1;
  const rel = (type, target, external) => { const id = `rId${++relId}`; rels.push(`<Relationship Id="${id}" Type="${R}/${type}" Target="${x(target)}"${external ? ' TargetMode="External"' : ""}/>`); return id; };

  const sizes = new Map();
  for (const im of root.querySelectorAll("img")) {
    const src = im.getAttribute("src");
    if (!sizes.has(src)) { const i = await loadImg(src); sizes.set(src, [i.naturalWidth || 1, i.naturalHeight || 1]); }
  }
  const cids = Object.keys(comments || {});
  const first = new Map(), lastLeaf = new Map();
  for (const el of root.querySelectorAll("[data-cid]")) {
    const cid = el.dataset.cid;
    if (!cids.includes(cid)) continue;
    const w = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let n;
    while ((n = w.nextNode())) {
      if (!((n.nodeType === 3 && n.data && !n.parentElement.closest("rt")) || n.nodeName === "IMG")) continue;
      if (!first.has(cid)) first.set(cid, n);
      lastLeaf.set(cid, n);
    }
  }
  const around = (node, xml) => {
    let pre = "", post = "";
    for (const [cid, n] of first) if (n === node) pre += `<w:commentRangeStart w:id="${cid}"/>`;
    for (const [cid, n] of lastLeaf) if (n === node) post += `<w:commentRangeEnd w:id="${cid}"/><w:r><w:rPr><w:rStyle w:val="CommentReference"/></w:rPr><w:commentReference w:id="${cid}"/></w:r>`;
    return pre + xml + post;
  };

  const rPr = (o) => {
    let s = "";
    if (o.link) s += '<w:rStyle w:val="Hyperlink"/>';
    if (o.font) s += `<w:rFonts w:ascii="${x(o.font)}" w:eastAsia="${x(o.font)}" w:hAnsi="${x(o.font)}"/>`;
    if (o.b) s += "<w:b/><w:bCs/>";
    if (o.i) s += "<w:i/><w:iCs/>";
    if (o.s) s += "<w:strike/>";
    if (o.color) s += `<w:color w:val="${o.color}"/>`;
    if (o.sz) s += `<w:sz w:val="${o.sz}"/><w:szCs w:val="${o.sz}"/>`;
    if (o.hl) s += `<w:highlight w:val="${o.hl}"/>`;
    if (o.u) s += '<w:u w:val="single"/>';
    if (o.fill) s += `<w:shd w:val="clear" w:color="auto" w:fill="${o.fill}"/>`;
    if (o.va) s += `<w:vertAlign w:val="${o.va}"/>`;
    if (o.em) s += '<w:em w:val="comma"/>';
    return s ? `<w:rPr>${s}</w:rPr>` : "";
  };
  const styleOf = (el, o) => {
    const t = el.tagName, n = { ...o }, st = el.style;
    if (t === "B" || t === "STRONG" || /^(bold|[6-9]00)$/.test(st.fontWeight)) n.b = true;
    if (t === "I" || (t === "EM" && !el.classList.contains("sesame")) || st.fontStyle === "italic") n.i = true;
    if (t === "EM" && el.classList.contains("sesame")) n.em = true;
    const deco = `${st.textDecorationLine} ${st.textDecoration}`;
    if (t === "U" || /underline/.test(deco)) n.u = true;
    if (t === "S" || t === "STRIKE" || t === "DEL" || /line-through/.test(deco)) n.s = true;
    if (t === "SUP") n.va = "superscript";
    if (t === "SUB") n.va = "subscript";
    if (st.color) n.color = colorHex(st.color) || n.color;
    if (st.backgroundColor) n.fill = colorHex(st.backgroundColor) || n.fill;
    if (st.fontSize) n.sz = halfPt(st.fontSize, n.sz || o.base || base);
    if (st.fontFamily) n.font = family(st.fontFamily);
    if (t === "MARK" && el.dataset.hl) n.hl = el.dataset.hl;
    return n;
  };
  const textRun = (t, o) => `<w:r>${rPr(o)}${t.split("\t").map((s) => (s ? `<w:t xml:space="preserve">${x(s)}</w:t>` : "")).join("<w:tab/>")}</w:r>`;
  const drawing = (img, maxMm) => {
    const src = img.getAttribute("src"), [nw, nh] = sizes.get(src);
    const pct = parseFloat(img.style.width);
    let wmm = pct && img.style.width.endsWith("%") ? (maxMm * pct) / 100 : Math.min(maxMm, (nw * 25.4) / 96);
    let hmm = (wmm * nh) / nw;
    const maxH = (wf.vertical ? textW : textH) * 0.95;
    if (hmm > maxH) { wmm = (wmm * maxH) / hmm; hmm = maxH; }
    const cx = Math.round(wmm * 36000), cy = Math.round(hmm * 36000), id = drawId++;
    const ext = /^data:image\/(png|jpeg|gif)/.exec(src)[1];
    let m = media.find((v) => v.src === src);
    if (!m) { m = { src, name: `image${media.length + 1}.${ext}`, data: b64Bytes(src) }; m.rid = rel("image", `media/${m.name}`); media.push(m); }
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Picture ${id}" descr="${x(img.getAttribute("alt") || "")}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="${m.name}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${m.rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  };
  const inline = (node, o, maxMm) => {
    if (node.nodeType === 3) { const t = node.data.replace(/​/g, ""); return t ? around(node, textRun(t, o)) : ""; }
    if (node.nodeType !== 1 || node.tagName === "RT") return "";
    if (node.tagName === "BR") return node.nextSibling ? "<w:r><w:br/></w:r>" : "";
    if (node.tagName === "IMG") return around(node, drawing(node, maxMm));
    const n = styleOf(node, o);
    if (node.tagName === "RUBY") {
      const rt = node.querySelector("rt")?.textContent || "", sz = n.sz || n.base || base;
      const plain = node.ownerDocument.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      let t, text = "", pre = "", post = "";
      while ((t = plain.nextNode())) {
        if (t.parentElement.closest("rt")) continue;
        text += t.data;
        for (const [cid, v] of first) if (v === t) pre += `<w:commentRangeStart w:id="${cid}"/>`;
        for (const [cid, v] of lastLeaf) if (v === t) post += `<w:commentRangeEnd w:id="${cid}"/><w:r><w:commentReference w:id="${cid}"/></w:r>`;
      }
      return `${pre}<w:r><w:ruby><w:rubyPr><w:rubyAlign w:val="distributeSpace"/><w:hps w:val="${Math.round(sz / 2)}"/><w:hpsRaise w:val="${sz - 2}"/><w:hpsBaseText w:val="${sz}"/><w:lid w:val="ja-JP"/></w:rubyPr><w:rt>${textRun(rt, { ...n, sz: Math.round(sz / 2) })}</w:rt><w:rubyBase>${textRun(text, n)}</w:rubyBase></w:ruby></w:r>${post}`;
    }
    if (node.tagName === "A" && node.getAttribute("href") && !node.getAttribute("href").startsWith("#")) {
      const rid = rel("hyperlink", node.getAttribute("href"), true);
      return `<w:hyperlink r:id="${rid}">${[...node.childNodes].map((c) => inline(c, { ...n, link: true }, maxMm)).join("")}</w:hyperlink>`;
    }
    return [...node.childNodes].map((c) => inline(c, n, maxMm)).join("");
  };
  const para = (nodes, el, extra = {}, maxMm = bodyW, o = {}) => {
    let p = "";
    if (extra.style) p += `<w:pStyle w:val="${extra.style}"/>`;
    if (extra.num) p += `<w:numPr><w:ilvl w:val="${extra.level}"/><w:numId w:val="${extra.num}"/></w:numPr>`;
    if (extra.border) p += '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="auto"/></w:pBdr>';
    if (extra.indent) p += `<w:ind w:left="${extra.indent}"/>`;
    const ml = parseFloat(el?.style?.marginInlineStart) || 0, lh = parseFloat(el?.style?.lineHeight) || 0;
    if (lh) p += `<w:spacing w:line="${Math.round(lh * 240)}" w:lineRule="auto"/>`;
    if (ml && !extra.indent && !extra.num) p += `<w:ind w:left="${Math.round(ml * 210)}"/>`;
    const al = el?.style?.textAlign;
    if (al) p += `<w:jc w:val="${({ left: "left", start: "left", center: "center", right: "right", end: "right", justify: "both" })[al] || "left"}"/>`;
    const own = el?.style ? styleOf(el, o) : o;
    return `<w:p>${p ? `<w:pPr>${p}</w:pPr>` : ""}${nodes.map((c) => inline(c, own, maxMm)).join("")}</w:p>`;
  };
  const isBlock = (n) => n.nodeType === 1 && /^(P|H1|H2|H3|UL|OL|TABLE|BLOCKQUOTE|PRE|HR|DIV)$/.test(n.tagName);
  const flow = (kids, extra, maxMm, o) => {
    let out = "", run = [];
    const flush = () => { if (run.length) { out += para(run, null, extra, maxMm, o); run = []; } };
    for (const c of kids) { if (isBlock(c)) { flush(); out += block(c, extra, maxMm, o); } else run.push(c); }
    flush();
    return out;
  };
  const list = (el, level, num, maxMm, o) => {
    let out = "";
    const ordered = el.tagName === "OL";
    const id = num && num.ordered === ordered ? num.id : (nums.push(ordered), nums.length);
    for (const li of el.children) {
      if (li.tagName === "UL" || li.tagName === "OL") { out += list(li, level + 1, { id, ordered }, maxMm, o); continue; }
      const inl = [...li.childNodes].filter((c) => !(c.nodeType === 1 && /^(UL|OL)$/.test(c.tagName)));
      const only = inl.length === 1 && inl[0].nodeType === 1 && inl[0].tagName === "P" ? inl[0] : null;
      out += para(only ? [...only.childNodes] : inl, only || li, { num: id, level }, maxMm, o);
      for (const c of li.children) if (c.tagName === "UL" || c.tagName === "OL") out += list(c, level + 1, { id, ordered }, maxMm, o);
    }
    return out;
  };
  const table = (el, maxMm, o) => {
    const rows = [...el.rows], g = [];
    rows.forEach((row, y) => {
      g[y] = g[y] || [];
      let i = 0;
      for (const c of row.cells) {
        while (g[y][i]) i++;
        for (let j = 0; j < c.rowSpan && y + j < rows.length; j++) { g[y + j] = g[y + j] || []; for (let k = 0; k < c.colSpan; k++) g[y + j][i + k] = { c, top: j === 0, left: k === 0 }; }
        i += c.colSpan;
      }
    });
    const cols = Math.max(1, ...g.map((r) => r.length)), cw = Math.floor(tw(maxMm) / cols), cellMm = maxMm / cols;
    const border = ["top", "left", "bottom", "right", "insideH", "insideV"].map((s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="000000"/>`).join("");
    const body = g.map((r) => {
      let tr = "";
      for (let i = 0; i < cols; i++) {
        const k = r[i];
        if (!k) { tr += `<w:tc><w:tcPr><w:tcW w:w="${cw}" w:type="dxa"/></w:tcPr><w:p/></w:tc>`; continue; }
        if (!k.left) continue;
        const { c, top } = k, th = c.tagName === "TH";
        const pr = `<w:tcW w:w="${cw * c.colSpan}" w:type="dxa"/>${c.colSpan > 1 ? `<w:gridSpan w:val="${c.colSpan}"/>` : ""}${c.rowSpan > 1 ? `<w:vMerge${top ? ' w:val="restart"' : ""}/>` : ""}${th ? '<w:shd w:val="clear" w:color="auto" w:fill="E7E6E6"/>' : ""}`;
        let inner = top ? flow([...c.childNodes], {}, Math.max(5, cellMm * c.colSpan - 4), th ? { ...o, b: true } : o) : "<w:p/>";
        if (!inner || inner.endsWith("</w:tbl>")) inner += "<w:p/>";
        tr += `<w:tc><w:tcPr>${pr}</w:tcPr>${inner}</w:tc>`;
      }
      return `<w:tr>${tr}</w:tr>`;
    }).join("");
    return `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${border}</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${`<w:gridCol w:w="${cw}"/>`.repeat(cols)}</w:tblGrid>${body}</w:tbl>`;
  };
  const block = (el, extra = {}, maxMm = bodyW, o = {}) => {
    const t = el.tagName;
    if (/^H[123]$/.test(t)) return para([...el.childNodes], el, { style: `Heading${t[1]}` }, maxMm, { ...o, base: Math.round(base * [1.6, 1.35, 1.15][t[1] - 1]) });
    if (t === "UL" || t === "OL") return list(el, 0, null, maxMm, o);
    if (t === "TABLE") return table(el, maxMm, o) + (el.nextElementSibling?.tagName === "P" ? "" : "<w:p/>");
    if (t === "BLOCKQUOTE") return flow([...el.childNodes], { ...extra, indent: 720 }, maxMm, o);
    if (t === "HR") return el.classList.contains("pb") ? '<w:p><w:r><w:br w:type="page"/></w:r></w:p>' : para([], el, { border: true }, maxMm, o);
    if (t === "PRE") return para([...el.childNodes], el, extra, maxMm, { ...o, font: "MS Gothic" });
    if (t === "DIV") return flow([...el.childNodes], extra, maxMm, o);
    return para([...el.childNodes], el, extra, maxMm, o);
  };

  const body = flow([...root.childNodes], {}, bodyW, {}) || "<w:p/>";
  const font = wf.font || defaultFont;
  const fonts = `<w:rFonts w:ascii="${x(font)}" w:eastAsia="${x(font)}" w:hAnsi="${x(font)}" w:cs="${x(font)}"/>`;
  const line = Math.round((240 * wf.pitch) / 1.3);
  const heading = (n, k) => `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:outlineLvl w:val="${n - 1}"/></w:pPr><w:rPr><w:b/><w:bCs/><w:sz w:val="${Math.round(base * k)}"/><w:szCs w:val="${Math.round(base * k)}"/></w:rPr></w:style>`;
  const styles = `${XD}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr>${fonts}<w:sz w:val="${base}"/><w:szCs w:val="${base}"/><w:lang w:val="en-US" w:eastAsia="ja-JP"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="${line}" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${heading(1, 1.6)}${heading(2, 1.35)}${heading(3, 1.15)}<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr></w:style><w:style w:type="character" w:styleId="CommentReference"><w:name w:val="annotation reference"/><w:rPr><w:sz w:val="16"/></w:rPr></w:style></w:styles>`;
  const levels = (ordered) => Array.from({ length: 9 }, (_, i) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${ordered ? "decimal" : "bullet"}"/><w:lvlText w:val="${ordered ? `%${i + 1}.` : ["●", "○", "■"][i % 3]}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${420 * (i + 1)}" w:hanging="420"/></w:pPr></w:lvl>`).join("");
  const numbering = `${XD}<w:numbering ${NS}><w:abstractNum w:abstractNumId="0">${levels(false)}</w:abstractNum><w:abstractNum w:abstractNumId="1">${levels(true)}</w:abstractNum>${nums.map((o, i) => `<w:num w:numId="${i + 1}"><w:abstractNumId w:val="${o ? 1 : 0}"/>${o ? '<w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride>' : ""}</w:num>`).join("")}</w:numbering>`;
  const used = [...first.keys()];
  const commentsXml = `${XD}<w:comments ${NS}>${used.map((id) => { const c = comments[id]; return `<w:comment w:id="${id}" w:author="${x(c.author)}" w:date="${x(c.date)}" w:initials="${x([...String(c.author || "")].slice(0, 2).join(""))}">${String(c.text || "").split("\n").map((l) => `<w:p><w:r><w:t xml:space="preserve">${x(l)}</w:t></w:r></w:p>`).join("")}</w:comment>`; }).join("")}</w:comments>`;
  let refs = "";
  const extraParts = [];
  if (wf.header) {
    refs += `<w:headerReference w:type="default" r:id="${rel("header", "header1.xml")}"/>`;
    extraParts.push(["word/header1.xml", `${XD}<w:hdr ${NS}><w:p><w:pPr><w:jc w:val="center"/></w:pPr>${textRun(wf.header, {})}</w:p></w:hdr>`, "header"]);
  }
  if (wf.pageNo) {
    refs += `<w:footerReference w:type="default" r:id="${rel("footer", "footer1.xml")}"/>`;
    extraParts.push(["word/footer1.xml", `${XD}<w:ftr ${NS}><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:fldSimple w:instr=" PAGE "><w:r><w:t>1</w:t></w:r></w:fldSimple></w:p></w:ftr>`, "footer"]);
  }
  rel("styles", "styles.xml"); rel("numbering", "numbering.xml");
  if (used.length) rel("comments", "comments.xml");
  // とじしろを奇数・偶数ページで左右入れ替える(見開きページの設定)
  if (+wf.bind) { rel("settings", "settings.xml"); extraParts.push(["word/settings.xml", `${XD}<w:settings ${NS}><w:mirrorMargins/></w:settings>`, "settings"]); }
  const [inside, outside] = +wf.bind && wf.bindSide === "right" ? [+wf.mr, +wf.ml] : [+wf.ml, +wf.mr];
  const sect = `<w:sectPr>${refs}<w:pgSz w:w="${tw(pw)}" w:h="${tw(ph)}"${pw > ph ? ' w:orient="landscape"' : ""}/><w:pgMar w:top="${tw(wf.mt)}" w:right="${tw(outside)}" w:bottom="${tw(wf.mb)}" w:left="${tw(inside)}" w:header="720" w:footer="720" w:gutter="${tw(wf.bind || 0)}"/><w:cols w:num="${wf.cols}" w:space="${tw(8)}"/>${wf.vertical ? '<w:textDirection w:val="tbRl"/>' : ""}${+wf.bind && wf.bindSide === "right" ? "<w:rtlGutter/>" : ""}</w:sectPr>`;
  const WM = "application/vnd.openxmlformats-officedocument.wordprocessingml.";
  const override = (p, t) => `<Override PartName="/${p}" ContentType="${WM}${t}+xml"/>`;
  const types = `${XD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="gif" ContentType="image/gif"/>${override("word/document.xml", "document.main")}${override("word/styles.xml", "styles")}${override("word/numbering.xml", "numbering")}${used.length ? override("word/comments.xml", "comments") : ""}${extraParts.map(([p, , t]) => override(p, t)).join("")}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`;
  const enc = new TextEncoder();
  const parts = [
    ["[Content_Types].xml", types],
    ["_rels/.rels", `${XD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`],
    ["docProps/core.xml", `${XD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${x(title)}</dc:title><dc:creator>${x(author)}</dc:creator></cp:coreProperties>`],
    ["word/document.xml", `${XD}<w:document ${NS}><w:body>${body}${sect}</w:body></w:document>`],
    ["word/styles.xml", styles],
    ["word/numbering.xml", numbering],
    ["word/_rels/document.xml.rels", `${XD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join("")}</Relationships>`],
    ...(used.length ? [["word/comments.xml", commentsXml]] : []),
    ...extraParts,
  ].map(([name, s]) => ({ name, data: enc.encode(s) }));
  return [...parts, ...media.map((m) => ({ name: `word/media/${m.name}`, data: m.data }))];
}

async function unzip(buf) {
  const u = new Uint8Array(buf), d = new DataView(buf);
  let e = u.length - 22;
  while (e >= 0 && d.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error(T("docx を開けませんでした"));
  const n = d.getUint16(e + 10, true), files = new Map(), dec = new TextDecoder();
  let p = d.getUint32(e + 16, true), total = 0;
  for (let i = 0; i < n; i++) {
    const method = d.getUint16(p + 10, true), size = d.getUint32(p + 20, true), usize = d.getUint32(p + 24, true), nl = d.getUint16(p + 28, true), off = d.getUint32(p + 42, true);
    const name = dec.decode(u.subarray(p + 46, p + 46 + nl));
    const at = off + 30 + d.getUint16(off + 26, true) + d.getUint16(off + 28, true);
    total += usize;
    if (total > 400 * 1024 * 1024) throw new Error(T("ファイルが大きすぎます"));
    files.set(name, { method, data: u.subarray(at, at + size) });
    p += 46 + nl + d.getUint16(p + 30, true) + d.getUint16(p + 32, true);
  }
  return async (name) => {
    const f = files.get(name);
    if (!f) return null;
    if (f.method === 0) return f.data;
    const s = new Blob([f.data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(s).arrayBuffer());
  };
}

const kids = (el, name) => (el ? [...el.children].filter((c) => c.localName === name) : []);
const kid = (el, name) => (el ? [...el.children].find((c) => c.localName === name) || null : null);
const val = (el, name = "val") => (el ? el.getAttributeNS(W, name) ?? el.getAttribute(`w:${name}`) : null);
const rattr = (el, name) => (el ? el.getAttributeNS(R, name) || el.getAttribute(`r:${name}`) : "");
const on = (el) => !!el && !["0", "false", "none", "off"].includes(val(el) || "");
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

export async function readDocx(buf) {
  const get = await unzip(buf);
  const xml = async (name) => { const b = await get(name); return b ? new DOMParser().parseFromString(new TextDecoder().decode(b), "application/xml") : null; };
  const doc = await xml("word/document.xml");
  if (!doc) throw new Error(T("docx を開けませんでした"));
  const relDoc = await xml("word/_rels/document.xml.rels"), rels = {};
  for (const r of relDoc ? relDoc.getElementsByTagName("Relationship") : []) rels[r.getAttribute("Id")] = r.getAttribute("Target");
  const partName = (t) => (t.startsWith("/") ? t.slice(1) : `word/${t}`).replace(/[^/]+\/\.\.\//g, "");

  const stylesDoc = await xml("word/styles.xml"), styles = {};
  for (const s of stylesDoc ? stylesDoc.getElementsByTagNameNS(W, "style") : []) styles[val(s, "styleId")] = { name: val(kid(s, "name")) || "", based: val(kid(s, "basedOn")), rPr: kid(s, "rPr"), pPr: kid(s, "pPr") };
  const chain = (id) => { const out = []; for (let s = styles[id], i = 0; s && i < 12; s = styles[s.based], i++) out.push(s); return out; };

  const numDoc = await xml("word/numbering.xml"), abstracts = {}, numMap = {};
  for (const a of numDoc ? numDoc.getElementsByTagNameNS(W, "abstractNum") : []) { const lv = {}; for (const l of kids(a, "lvl")) lv[val(l, "ilvl")] = val(kid(l, "numFmt")) || "bullet"; abstracts[val(a, "abstractNumId")] = lv; }
  for (const n of numDoc ? numDoc.getElementsByTagNameNS(W, "num") : []) numMap[val(n, "numId")] = abstracts[val(kid(n, "abstractNumId"))] || {};

  const comments = {}, cidMap = {};
  const cmDoc = await xml("word/comments.xml");
  let cn = 0;
  for (const c of cmDoc ? cmDoc.getElementsByTagNameNS(W, "comment") : []) {
    const id = String(++cn);
    cidMap[val(c, "id")] = id;
    comments[id] = { author: val(c, "author") || "", date: val(c, "date") || "", text: [...c.getElementsByTagNameNS(W, "p")].map((p) => [...p.getElementsByTagNameNS(W, "t")].map((t) => t.textContent).join("")).join("\n") };
  }

  const images = new Map();
  const image = async (rid) => {
    if (images.has(rid)) return images.get(rid);
    let url = "";
    const t = rels[rid], bytes = t ? await get(partName(t)) : null;
    const ext = (t || "").split(".").pop().toLowerCase();
    const mime = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", bmp: "image/bmp", webp: "image/webp", svg: "image/svg+xml" }[ext];
    if (bytes && mime) {
      const raw = await new Promise((ok) => { const f = new FileReader(); f.onload = () => ok(f.result); f.readAsDataURL(new Blob([bytes], { type: mime })); });
      try { url = await toWordImage(raw); } catch { url = ""; }
    }
    images.set(rid, url);
    return url;
  };

  const sect = doc.getElementsByTagNameNS(W, "sectPr");
  const wf = defWf();
  const sec = sect[sect.length - 1];
  const mm = (tww) => Math.round((+tww * 25.4 * 10) / 1440) / 10;
  if (sec) {
    const sz = kid(sec, "pgSz"), mar = kid(sec, "pgMar"), cols = kid(sec, "cols"), dir = val(kid(sec, "textDirection"));
    if (sz) {
      const w = mm(val(sz, "w")), h = mm(val(sz, "h"));
      const hit = Object.entries(WPAGES).find(([, [a, b]]) => Math.abs(a - Math.min(w, h)) < 2 && Math.abs(b - Math.max(w, h)) < 2);
      if (hit) { wf.page = hit[0]; wf.land = w > h; }
    }
    if (mar) for (const [k, n] of [["mt", "top"], ["mb", "bottom"], ["ml", "left"], ["mr", "right"]]) if (val(mar, n) != null) wf[k] = Math.max(0, mm(val(mar, n)));
    if (mar && val(mar, "gutter") != null) { wf.bind = Math.max(0, mm(val(mar, "gutter"))); wf.bindSide = kid(sec, "rtlGutter") ? "right" : "left"; }
    // 右とじの「見開きページ」は 左=内側 なので、左右の余白を戻す
    if (mar && wf.bind && wf.bindSide === "right" && (await xml("word/settings.xml"))?.getElementsByTagNameNS(W, "mirrorMargins").length) [wf.ml, wf.mr] = [wf.mr, wf.ml];
    if (cols && +val(cols, "num") > 1) wf.cols = Math.min(3, +val(cols, "num"));
    wf.vertical = /^(tbRl|tbRlV)$/.test(dir || "");
    for (const ref of kids(sec, "footerReference")) { const f = await xml(partName(rels[rattr(ref, "id")] || "")); if (f) wf.pageNo = /PAGE/.test(new XMLSerializer().serializeToString(f)); }
    if (!kids(sec, "footerReference").length) wf.pageNo = false;
    for (const ref of kids(sec, "headerReference")) { const h = await xml(partName(rels[rattr(ref, "id")] || "")); const t = h ? [...h.getElementsByTagNameNS(W, "t")].map((v) => v.textContent).join("") : ""; if (t) wf.header = t; }
  }
  const defaults = stylesDoc?.getElementsByTagNameNS(W, "rPrDefault")[0];
  const dsz = val(kid(kid(defaults, "rPr"), "sz")) || val(kid(chain("Normal")[0]?.rPr, "sz"));
  if (dsz) wf.size = +dsz / 2;
  const dfont = kid(kid(defaults, "rPr"), "rFonts");
  if (dfont) wf.font = dfont.getAttributeNS(W, "eastAsia") || dfont.getAttributeNS(W, "ascii") || "";

  const open = new Set();
  const wrapRun = (inner, props, inHeading) => {
    const p = (n) => { for (const set of props) { const e = kid(set, n); if (e) return e; } return null; };
    let h = inner;
    const va = val(p("vertAlign"));
    if (va === "superscript") h = `<sup>${h}</sup>`;
    if (va === "subscript") h = `<sub>${h}</sub>`;
    if (p("em") && val(p("em")) !== "none") h = `<em class="sesame">${h}</em>`;
    if (on(p("strike")) || on(p("dstrike"))) h = `<s>${h}</s>`;
    if (on(p("u"))) h = `<u>${h}</u>`;
    if (on(p("i"))) h = `<i>${h}</i>`;
    if (on(p("b")) && !inHeading) h = `<b>${h}</b>`;
    const css = [];
    const color = val(p("color"));
    if (/^[0-9a-f]{6}$/i.test(color || "") && color !== "000000") css.push(`color:#${color}`);
    const sz = +val(p("sz"));
    if (sz && sz / 2 !== wf.size && !inHeading) css.push(`font-size:${sz / 2}pt`);
    const fill = val(p("shd"), "fill");
    if (/^[0-9a-f]{6}$/i.test(fill || "") && fill.toUpperCase() !== "FFFFFF") css.push(`background-color:#${fill}`);
    const f = p("rFonts"), face = f && (f.getAttributeNS(W, "eastAsia") || f.getAttributeNS(W, "ascii"));
    if (face && face !== wf.font) css.push(`font-family:'${face.replace(/['";\\]/g, "")}'`);
    if (css.length) h = `<span style="${esc(css.join(";"))}">${h}</span>`;
    const hl = val(p("highlight"));
    if (hl && Object.hasOwn(HL, hl)) h = `<mark data-hl="${hl}">${h}</mark>`;
    return h;
  };
  const textOf = (el) => [...el.getElementsByTagNameNS(W, "t")].map((t) => t.textContent).join("");
  const run = async (r, st, ctx) => {
    const own = kid(r, "rPr"), rstyle = val(kid(own, "rStyle"));
    const props = [own, ...chain(rstyle).map((s) => s.rPr), ...st.rPr].filter(Boolean);
    let out = "", brk = false;
    for (let c of r.children) {
      if (c.localName === "AlternateContent") { const ch = kid(c, "Choice") || kid(c, "Fallback"); c = ch?.firstElementChild || c; }
      const n = c.localName;
      if (n === "fldChar") { const t = val(c, "fldCharType"); if (t === "begin") ctx.field++; else if (t === "separate" || t === "end") ctx.field = Math.max(0, ctx.field - 1); continue; }
      if (n === "instrText") continue;
      if (n === "t") out += esc(c.textContent);
      else if (n === "tab") out += "\t";
      else if (n === "noBreakHyphen") out += "‑";
      else if (n === "br") { if (val(c, "type") === "page") brk = true; else out += "<br>"; }
      else if (n === "cr") out += "<br>";
      else if (n === "sym") { const code = parseInt(val(c, "char") || "", 16); if (code && code < 0xf000) out += esc(String.fromCharCode(code)); }
      else if (n === "ruby") { const base = textOf(kid(c, "rubyBase") || c), rt = textOf(kid(c, "rt") || c); const br = kid(kid(c, "rubyBase"), "r"), h2 = `<ruby>${esc(base)}<rt>${esc(rt)}</rt></ruby>`; out += br ? wrapRun(h2, [kid(br, "rPr")].filter(Boolean), st.heading) : h2; }
      else if (n === "drawing" || n === "pict" || n === "object") {
        const blip = c.getElementsByTagNameNS("*", "blip")[0], vml = c.getElementsByTagNameNS("*", "imagedata")[0];
        const rid = rattr(blip, "embed") || rattr(vml, "id");
        if (!rid) continue;
        const src = await image(rid);
        if (!src) { out += esc(T("[画像: 読み込めない形式]")); continue; }
        const ext = c.getElementsByTagNameNS("*", "extent")[0], cx = +ext?.getAttribute("cx") || 0;
        const [pw] = pageMm(wf), [, ph] = pageMm(wf), room = ((wf.vertical ? ph - wf.mt - wf.mb : pw - wf.ml - wf.mr - (+wf.bind || 0)) - (wf.cols - 1) * 8) / wf.cols;
        const pct = cx ? Math.max(5, Math.min(100, Math.round((cx / 36000 / room) * 100))) : 0;
        out += `<img src="${src}"${pct ? ` style="width:${pct}%"` : ""}>`;
      }
    }
    let h = out ? wrapRun(out, props, st.heading) : "";
    for (const id of [...open].reverse()) if (h) h = `<span data-cid="${id}">${h}</span>`;
    return { h, brk };
  };
  const inline = async (el, st, ctx, parts) => {
    for (const c of el.children) {
      const n = c.localName;
      if (n === "r") { const { h, brk } = await run(c, st, ctx); parts.push(h); if (brk) parts.push(null); }
      else if (n === "commentRangeStart") { const id = cidMap[val(c, "id")]; if (id) open.add(id); }
      else if (n === "commentRangeEnd") open.delete(cidMap[val(c, "id")]);
      else if (n === "hyperlink") {
        const sub = [], href = rels[rattr(c, "id")] || "";
        await inline(c, st, ctx, sub);
        const h = sub.filter(Boolean).join("");
        parts.push(/^(https?:|mailto:)/i.test(href) ? `<a href="${esc(href)}">${h}</a>` : h);
      } else if (n === "ins" || n === "moveTo" || n === "smartTag" || n === "fldSimple" || n === "customXml" || n === "dir" || n === "bdo") await inline(c, st, ctx, parts);
      else if (n === "sdt") { const s = kid(c, "sdtContent"); if (s) await inline(s, st, ctx, parts); }
    }
  };
  const paragraph = async (p, ctx) => {
    const pPr = kid(p, "pPr"), sid = val(kid(pPr, "pStyle")), ch = chain(sid || "Normal");
    const pp = (n) => { for (const set of [pPr, ...ch.map((s) => s.pPr)]) { const e = kid(set, n); if (e) return e; } return null; };
    const outline = val(pp("outlineLvl"));
    const named = ch.map((s) => /^(?:heading|見出し)\s*([1-9])/i.exec(s.name)).find(Boolean);
    const level = named ? Math.min(3, +named[1]) : outline != null && +outline < 3 ? +outline + 1 : 0;
    const st = { heading: level > 0, rPr: level ? [] : ch.map((s) => s.rPr) };
    const parts = [];
    await inline(p, st, ctx, parts);
    const jc = val(pp("jc"));
    const al = { center: "center", right: "right", end: "right", both: "justify" }[jc];
    const style = al ? ` style="text-align:${al}"` : "";
    const numPr = pp("numPr"), numId = val(kid(numPr, "numId")), ilvl = +val(kid(numPr, "ilvl")) || 0;
    const list = !level && numId && numId !== "0" ? { id: numId, level: ilvl, tag: (numMap[numId]?.[ilvl] || "bullet") === "bullet" ? "ul" : "ol" } : null;
    const tag = level ? `h${level}` : "p";
    const out = [];
    if (on(pp("pageBreakBefore"))) out.push({ html: '<hr class="pb">' });
    const chunks = [[]];
    for (const x2 of parts) { if (x2 === null) chunks.push([]); else chunks[chunks.length - 1].push(x2); }
    chunks.forEach((c, i) => {
      if (i) out.push({ html: '<hr class="pb">' });
      const h = c.join("");
      if (!h && chunks.length > 1) return;
      if (list) out.push({ list, html: `${h || "<br>"}`, style });
      else out.push({ html: `<${tag}${style}>${h || "<br>"}</${tag}>` });
    });
    return out;
  };
  const table = async (tbl, ctx) => {
    const rows = [];
    for (const tr of kids(tbl, "tr")) {
      const cells = [];
      let col = 0;
      for (const tc of kids(tr, "tc")) {
        const pr = kid(tc, "tcPr"), span = +val(kid(pr, "gridSpan")) || 1, vm = kid(pr, "vMerge"), fill = val(kid(pr, "shd"), "fill");
        cells.push({ col, span, merge: vm ? val(vm) || "continue" : "", tc, head: /^(E7E6E6|D9D9D9)$/i.test(fill || ""), rows: 1 });
        col += span;
      }
      rows.push(cells);
    }
    rows.forEach((cells, y) => cells.forEach((c) => {
      if (c.merge !== "restart") return;
      for (let j = y + 1; j < rows.length; j++) { if (rows[j].some((v) => v.col === c.col && v.merge === "continue")) c.rows++; else break; }
    }));
    let h = "<table><tbody>";
    for (const cells of rows) {
      h += "<tr>";
      for (const c of cells) {
        if (c.merge === "continue") continue;
        const tag = c.head ? "th" : "td";
        h += `<${tag}${c.span > 1 ? ` colspan="${c.span}"` : ""}${c.rows > 1 ? ` rowspan="${c.rows}"` : ""}>${(await blocks(c.tc, ctx)) || "<br>"}</${tag}>`;
      }
      h += "</tr>";
    }
    return h + "</tbody></table>";
  };
  const blocks = async (el, ctx) => {
    const items = [];
    const walk = async (parent) => {
      for (const c of parent.children) {
        if (c.localName === "p") items.push(...(await paragraph(c, ctx)));
        else if (c.localName === "tbl") items.push({ html: await table(c, ctx) });
        else if (c.localName === "sdt") { const s = kid(c, "sdtContent"); if (s) await walk(s); }
        else if (c.localName === "customXml" || c.localName === "ins") await walk(c);
      }
    };
    await walk(el);
    let h = "";
    const stack = [];
    const closeTo = (n) => { while (stack.length > n) h += `</li></${stack.pop()}>`; };
    for (const it of items) {
      if (!it.list) { closeTo(0); h += it.html; continue; }
      const { level, tag } = it.list;
      closeTo(level + 1);
      if (stack.length === level + 1 && stack[level] !== tag) closeTo(level);
      if (stack.length === level + 1) h += "</li>";
      while (stack.length < level + 1) { h += `<${tag}>`; stack.push(tag); if (stack.length < level + 1) h += "<li>"; }
      h += `<li${it.style}>${it.html}`;
    }
    closeTo(0);
    return h;
  };
  const html = await blocks(doc.getElementsByTagNameNS(W, "body")[0], { field: 0 });
  return { html: cleanHtml(html), comments, wf };
}

export async function office(blob, name, to) {
  const { api } = await import("../../scripts/api.js");
  const fd = new FormData(); fd.append("file", blob, name);
  const r = await api.fetchApi(`/cca_story/office?to=${to}`, { method: "POST", body: fd });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `HTTP ${r.status}`);
  return r.blob();
}
export const plainText = (html) => textMap(new DOMParser().parseFromString(html, "text/html").body).text;

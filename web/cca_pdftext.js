// 文字を文字のまま入れる PDF。使った字だけのフォントを PDF の中に埋め込むので、開く側の端末にフォントがなくても同じ形で出る
import { api } from "../../scripts/api.js";
import { pdfImage } from "./cca_pdf.js";

const n3 = (v) => { const r = Math.round(v * 1000) / 1000; return Object.is(r, -0) ? "0" : String(r); };
const n5 = (v) => { const r = Math.round(v * 1e5) / 1e5; return Object.is(r, -0) ? "0" : String(r); };
const hex4 = (v) => v.toString(16).toUpperCase().padStart(4, "0");
const utf16 = (ch) => { let h = ""; for (let i = 0; i < ch.length; i++) h += hex4(ch.charCodeAt(i)); return h; };
// 前後の字と組み合わさって形が変わる字・色つきの字は、1 字ずつ並べると形が変わるので扱わない
const SHAPED = /[\u0300-\u036f\u0590-\u08ff\u0900-\u0dff\u0e00-\u0fff\u1000-\u109f\u1100-\u11ff\u1780-\u17ff\u200c-\u200f\u202a-\u202e\u20d0-\u20ff\u3099\u309a\ufe00-\ufe0f\ufe20-\ufe2f]|[\u{1f000}-\u{1faff}]|[\u{e0000}-\u{e01ff}]/u;
export const plainText = (s) => !SHAPED.test(String(s ?? ""));

// ---- TrueType のフォントから、使う字だけを残す
function ttfSubset(buf, text) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf), tag = dv.getUint32(0);
  if (tag !== 0x00010000 && tag !== 0x74727565) throw new Error("font format");
  const T = new Map();
  for (let i = 0, n = dv.getUint16(4); i < n; i++) {
    const p = 12 + i * 16;
    T.set(String.fromCharCode(...u8.subarray(p, p + 4)), { at: dv.getUint32(p + 8), len: dv.getUint32(p + 12) });
  }
  for (const k of ["head", "hhea", "maxp", "hmtx", "cmap", "loca", "glyf"]) if (!T.has(k)) throw new Error(`font table ${k}`);
  if (T.has("fvar")) throw new Error("variable font");
  const os2 = T.get("OS/2")?.at;
  if (os2 != null && (dv.getUint16(os2 + 8) & 0x000f) === 2) throw new Error("embedding");
  const head = T.get("head").at, upem = dv.getUint16(head + 18), long = dv.getInt16(head + 50) === 1;
  const hhea = T.get("hhea").at, nh = dv.getUint16(hhea + 34), ng = dv.getUint16(T.get("maxp").at + 4), hm = T.get("hmtx").at;
  const loca = T.get("loca").at, glyf = T.get("glyf").at;
  const off = (g) => (long ? dv.getUint32(loca + g * 4) : dv.getUint16(loca + g * 2) * 2);
  // 文字コード → 字の番号
  const cm = T.get("cmap").at;
  let f4 = 0, f12 = 0;
  for (let i = 0, n = dv.getUint16(cm + 2); i < n; i++) {
    const p = cm + 4 + i * 8, pid = dv.getUint16(p), eid = dv.getUint16(p + 2), at = cm + dv.getUint32(p + 4), fmt = dv.getUint16(at);
    if (fmt === 12 && (pid === 0 || (pid === 3 && eid === 10))) f12 = at;
    if (fmt === 4 && (pid === 0 || (pid === 3 && eid === 1))) f4 = at;
  }
  const gidOf = (c) => {
    if (f12) {
      for (let i = 0, n = dv.getUint32(f12 + 12); i < n; i++) {
        const p = f12 + 16 + i * 12, s = dv.getUint32(p), e = dv.getUint32(p + 4);
        if (c < s) break;
        if (c <= e) return dv.getUint32(p + 8) + c - s;
      }
    }
    if (f4 && c < 0x10000) {
      const sc = dv.getUint16(f4 + 6) / 2, E0 = f4 + 14, S0 = E0 + sc * 2 + 2, D0 = S0 + sc * 2, R0 = D0 + sc * 2;
      for (let i = 0; i < sc; i++) {
        if (c > dv.getUint16(E0 + i * 2)) continue;
        const s = dv.getUint16(S0 + i * 2);
        if (c < s) return 0;
        const d = dv.getInt16(D0 + i * 2), r = dv.getUint16(R0 + i * 2);
        if (!r) return (c + d) & 0xffff;
        const g = dv.getUint16(R0 + i * 2 + r + (c - s) * 2);
        return g ? (g + d) & 0xffff : 0;
      }
    }
    return 0;
  };
  const adv = (g) => dv.getUint16(hm + Math.min(g, nh - 1) * 4), sc = 1000 / upem;
  const cids = {}, keep = new Set([0]);
  for (const ch of new Set(text)) {
    const g = gidOf(ch.codePointAt(0));
    if (!g) continue;
    cids[ch] = [g, adv(g) * sc];
    keep.add(g);
  }
  // 部品を組み合わせた字は、部品の字も残す
  for (const g of keep) {
    const a = off(g), b = off(g + 1);
    if (b - a < 10 || dv.getInt16(glyf + a) >= 0) continue;
    for (let p = glyf + a + 10; ;) {
      const fl = dv.getUint16(p); keep.add(dv.getUint16(p + 2));
      p += 4 + (fl & 1 ? 4 : 2) + (fl & 8 ? 2 : fl & 0x40 ? 4 : fl & 0x80 ? 8 : 0);
      if (!(fl & 0x20)) break;
    }
  }
  const gl = [], lo = new DataView(new ArrayBuffer((ng + 1) * 4));
  let at = 0;
  for (let g = 0; g < ng; g++) {
    lo.setUint32(g * 4, at);
    if (!keep.has(g)) continue;
    const a = off(g), b = off(g + 1);
    if (b > a) { gl.push([at, u8.subarray(glyf + a, glyf + b)]); at += (b - a + 3) & ~3; }
  }
  lo.setUint32(ng * 4, at);
  const gd = new Uint8Array(at);
  for (const [p, d] of gl) gd.set(d, p);
  const cut = (k) => u8.slice(T.get(k).at, T.get(k).at + T.get(k).len);
  const hd = cut("head"); new DataView(hd.buffer).setInt16(50, 1); new DataView(hd.buffer).setUint32(8, 0);
  const out = [["head", hd], ["hhea", cut("hhea")], ["maxp", cut("maxp")], ["hmtx", cut("hmtx")], ["loca", new Uint8Array(lo.buffer)], ["glyf", gd]];
  for (const k of ["cvt ", "fpgm", "prep"]) if (T.has(k)) out.push([k, cut(k)]);
  out.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const size = out.reduce((a, [, d]) => a + ((d.length + 3) & ~3), 12 + out.length * 16), R = new Uint8Array(size), rv = new DataView(R.buffer);
  const sum = (a, n) => { let s = 0; for (let i = a; i < a + ((n + 3) & ~3); i += 4) s = (s + rv.getUint32(i)) >>> 0; return s; };
  const lg = Math.floor(Math.log2(out.length));
  rv.setUint32(0, 0x00010000); rv.setUint16(4, out.length); rv.setUint16(6, 16 << lg); rv.setUint16(8, lg); rv.setUint16(10, out.length * 16 - (16 << lg));
  let q = 12 + out.length * 16, headAt = 0;
  out.forEach(([k, d], i) => {
    const p = 12 + i * 16;
    for (let j = 0; j < 4; j++) R[p + j] = k.charCodeAt(j);
    R.set(d, q);
    rv.setUint32(p + 4, sum(q, d.length)); rv.setUint32(p + 8, q); rv.setUint32(p + 12, d.length);
    if (k === "head") headAt = q;
    q += (d.length + 3) & ~3;
  });
  rv.setUint32(headAt + 8, (0xb1b0afba - sum(0, size)) >>> 0);
  const S = (o) => Math.round(dv.getInt16(o) * sc);
  return { data: R, cff: false, cids, asc: S(hhea + 4), desc: S(hhea + 6), bbox: [S(head + 36), S(head + 38), S(head + 40), S(head + 42)] };
}

const files = new Map();
// entry: フォントの一覧の 1 件。返り値: 使う字だけのフォント(入れられないときは null)
export async function pdfFont(entry, text) {
  try {
    if (entry.css) {
      const u = new URLSearchParams({ family: entry.family, weight: String(entry.weight || 400) }), k = String(u);
      if (!files.has(k)) files.set(k, api.fetchApi(`/cca_generator/videoedit/gfont_file?${u}`).then(async (r) => { if (!r.ok) throw new Error(`${r.status}`); return r.arrayBuffer(); }));
      let b;
      try { b = await files.get(k); } catch (e) { files.delete(k); throw e; }
      return { ...ttfSubset(b, text), name: entry.family };
    }
    const r = await api.fetchApi("/cca_story/pdf_font", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: entry.key, text }) });
    const j = await r.json();
    if (!r.ok || !j.ok) throw new Error(j.error || `${r.status}`);
    return { ...j, data: Uint8Array.from(atob(j.b64), (c) => c.charCodeAt(0)), name: entry.family };
  } catch (e) { console.warn("[CCA Generator] pdf font", entry.family, e); return null; }
}

// ---- 文字の描き方(座標は、左上が原点で下が + の画素)
const rgbOf = (h) => { const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(h || "") || [0, "00", "00", "00"]; return [1, 2, 3].map((i) => n3(parseInt(m[i], 16) / 255)).join(" "); };
function roundRect(x, y, w, h, r) {
  const k = r * 0.5523, L = (...p) => `${p.map(n3).join(" ")} `;
  if (r < 0.01) return `${L(x, y, w, h)}re f\n`;
  return `${L(x + r, y)}m ${L(x + w - r, y)}l ${L(x + w - r + k, y, x + w, y + r - k, x + w, y + r)}c ${L(x + w, y + h - r)}l ${L(x + w, y + h - r + k, x + w - r + k, y + h, x + w - r, y + h)}c ${L(x + r, y + h)}l ${L(x + r - k, y + h, x, y + h - r + k, x, y + h - r)}c ${L(x, y + r)}l ${L(x, y + r - k, x + r - k, y, x + r, y)}c h f\n`;
}
// runs: [{ c, x, y, a(傾き・ラジアン) }]  mode: 0 塗り・1 線
function show(runs, font, px, mode, dx = 0, dy = 0) {
  let s = `BT /${font.id} ${n3(px)} Tf ${mode} Tr\n`;
  for (const r of runs) {
    const g = font.cids[r.c];
    if (!g) continue;
    const c = Math.cos(r.a || 0), d = Math.sin(r.a || 0);
    s += `${n5(c)} ${n5(d)} ${n5(d)} ${n5(-c)} ${n3(r.x + dx)} ${n3(r.y + dy)} Tm <${hex4(g[0])}> Tj\n`;
  }
  return `${s}ET\n`;
}

// parts: 後ろから順に { x, y, w, h, W, H(画素), split(分けて描く), draw(g, dx, dy) }(絵) か { text }(文字)。W, H: 紙の大きさ(96 dpi の画素)。bg: 背景の色。attach: 中に入れるファイル { name, data }
export async function buildPdf({ W, H, bg, parts, quality, step = null, attach = null }) {
  let pics = 0;
  const enc = new TextEncoder(), objs = [null], add = (head, stream) => { objs.push([head, stream]); return objs.length - 1; };
  const deflate = async (u) => new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
  const pack = async (dict, u) => { const d = await deflate(typeof u === "string" ? enc.encode(u) : u); return add(`<< ${dict} /Filter /FlateDecode /Length ${d.length} >>`, d); };
  const X = [], GS = new Map(), MS = [], fonts = new Map();
  const gs = (a) => { const k = n3(a); if (!GS.has(k)) GS.set(k, `G${GS.size + 1}`); return `/${GS.get(k)} gs `; };
  let body = `0.75 0 0 -0.75 0 ${n3(H * 0.75)} cm\n`;
  if (bg) body += `${rgbOf(bg)} rg 0 0 ${n3(W)} ${n3(H)} re f\n`;
  const forms = [];
  // 絵を入れる。1 枚で作れない大きさは、分けて描いて並べる。縮めて見てもつなぎ目に線が出ないように、隣と重ねる。
  // 透けた絵は、重ねた所が濃くならないように、色の絵(不透明)と、透け具合の絵(白黒)を別に並べて、組にする
  const TILE = 4096, LAP = 128, tiles = (p) => (p.split ? Math.ceil(p.W / TILE) * Math.ceil(p.H / TILE) : 0), all = parts.reduce((a, p) => a + (p.draw ? tiles(p) : 0), 0);
  let made = 0;
  const image = (im, space, filter, data, more = "") => add(`<< /Type /XObject /Subtype /Image /Width ${im.W} /Height ${im.H} /ColorSpace /${space} /BitsPerComponent 8 /Filter ${filter}${more} /Length ${data.length} >>`, data);
  const group = (space, list, s) => pack(`/Type /XObject /Subtype /Form /BBox [0 0 ${n3(W)} ${n3(H)}] /Group << /S /Transparency /I true /CS /${space} >> /Resources << /XObject << ${list.map(([k, o]) => `/${k} ${o} 0 R`).join(" ")} >> >>`, s);
  const picture = async (p) => {
    const sx = p.split ? TILE : p.W, sy = p.split ? TILE : p.H, kx = p.w / p.W, ky = p.h / p.H, col = [], al = [];
    let cs = "", as = "", clear = false;
    for (let y = 0; y < p.H; y += sy) for (let x = 0; x < p.W; x += sx) {
      const cv = document.createElement("canvas");
      cv.width = Math.min(sx + LAP, p.W - x); cv.height = Math.min(sy + LAP, p.H - y);
      p.draw(cv.getContext("2d"), x, y);
      const im = await pdfImage(cv, quality);
      cv.width = cv.height = 0;
      if (p.split) { step?.(made++, all); await new Promise((r) => setTimeout(r)); }
      const id = `I${++pics}`, x0 = p.x + x * kx, y0 = p.y + y * ky, w = im.W * kx, h = im.H * ky, put = `q ${n5(w)} 0 0 ${n5(-h)} ${n5(x0)} ${n5(y0 + h)} cm /${id} Do Q\n`;
      const mask = im.mask && (p.split || !im.empty) ? image(im, "DeviceGray", "/FlateDecode", im.mask) : 0;
      if (!p.split) {
        if (!im.empty) { X.push([id, image(im, "DeviceRGB", im.filter, im.img, mask ? ` /SMask ${mask} 0 R` : "")]); cs = put; }
        return cs;
      }
      if (mask) { clear = true; al.push([id, mask]); as += put; } else as += `1 g ${n5(x0)} ${n5(y0)} ${n5(w)} ${n5(h)} re f\n`;
      col.push([id, image(im, "DeviceRGB", im.filter, im.img)]); cs += put;
    }
    if (!clear) { X.push(...col); return cs; }
    const id = `I${++pics}`, m = `M${pics}`;
    X.push([id, await group("DeviceRGB", col, cs)]);
    MS.push(`/${m} << /Type /ExtGState /SMask << /Type /Mask /S /Luminosity /G ${await group("DeviceGray", al, as)} 0 R >> >>`);
    return `q /${m} gs /${id} Do Q\n`;
  };
  for (const p of parts) {
    if (p.draw) { body += await picture(p); continue; }
    const t = p.text, F = t.font;
    if (!fonts.has(F)) { F.id = `F${fonts.size + 1}`; fonts.set(F, 0); }
    const c = Math.cos(t.rot), d = Math.sin(t.rot), op = t.opacity, line = rgbOf(t.stroke), fill = rgbOf(t.color);
    body += `q ${n5(c)} ${n5(d)} ${n5(-d)} ${n5(c)} ${n3(t.x)} ${n3(t.y)} cm 1 j 0 J\n`;
    if (t.box) body += `${gs(op * t.box.a)}${rgbOf(t.box.color)} rg ${roundRect(t.box.x, t.box.y, t.box.w, t.box.h, t.box.r)}`;
    const fat = (dx, dy) => `${t.sw > 0 ? `${line} RG ${n3(t.sw * 2)} w ${show(t.runs, F, t.px, 1, dx, dy)}` : ""}${line} rg ${show(t.runs, F, t.px, 0, dx, dy)}`;
    if (t.group) {
      // 縁・影は 1 つにまとめてから、まとめて薄くする
      const e = t.ext, id = `X${X.length + 1}`;
      forms.push({ id, s: fat(t.sdx, t.sdy), e });
      X.push([id, 0]);
      body += `${gs(op * t.sa)}/${id} Do\n`;
    } else if (t.sw > 0) body += `${gs(op)}${fat(0, 0)}`;
    body += `${gs(op)}${fill} rg ${show(t.runs, F, t.px, 0)}Q\n`;
  }
  let fi = 0;
  for (const F of fonts.keys()) {
    const base = `${String.fromCharCode(65 + (fi % 26))}CCAPD+${String(F.name || "Font").replace(/[^A-Za-z0-9]/g, "").slice(0, 24) || "Font"}`; fi++;
    const ff = await pack(F.cff ? "/Subtype /OpenType" : `/Length1 ${F.data.length}`, F.data);
    const ds = add(`<< /Type /FontDescriptor /FontName /${base} /Flags 4 /FontBBox [${F.bbox.join(" ")}] /ItalicAngle 0 /Ascent ${F.asc} /Descent ${F.desc} /CapHeight ${F.asc} /StemV 80 /FontFile${F.cff ? 3 : 2} ${ff} 0 R >>`);
    const list = Object.entries(F.cids).sort((a, b) => a[1][0] - b[1][0]);
    const cf = add(`<< /Type /Font /Subtype /CIDFontType${F.cff ? 0 : 2} /BaseFont /${base} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${ds} 0 R /DW 1000 /W [${list.map(([, [g, a]]) => `${g} [${Math.round(a)}]`).join(" ")}]${F.cff ? "" : " /CIDToGIDMap /Identity"} >>`);
    const maps = [];
    for (let i = 0; i < list.length; i += 100) { const q = list.slice(i, i + 100); maps.push(`${q.length} beginbfchar\n${q.map(([ch, [g]]) => `<${hex4(g)}> <${utf16(ch)}>`).join("\n")}\nendbfchar`); }
    const tu = await pack("", `/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def /CMapName /Adobe-Identity-UCS def /CMapType 2 def\n1 begincodespacerange <0000> <FFFF> endcodespacerange\n${maps.join("\n")}\nendcmap CMapName currentdict /CMap defineresource pop end end`);
    fonts.set(F, add(`<< /Type /Font /Subtype /Type0 /BaseFont /${base}${F.cff ? "-Identity-H" : ""} /Encoding /Identity-H /DescendantFonts [${cf} 0 R] /ToUnicode ${tu} 0 R >>`));
  }
  const fres = `/Font << ${[...fonts].map(([F, o]) => `/${F.id} ${o} 0 R`).join(" ")} >>`;
  for (const f of forms) X.find((x) => x[0] === f.id)[1] = await pack(`/Type /XObject /Subtype /Form /BBox [${f.e.map(n3).join(" ")}] /Group << /S /Transparency >> /Resources << ${fres} >>`, `1 j 0 J\n${f.s}`);
  const ct = await pack("", body);
  const pg = add("");
  const pages = add(`<< /Type /Pages /Kids [${pg} 0 R] /Count 1 >>`);
  objs[pg][0] = `<< /Type /Page /Parent ${pages} 0 R /MediaBox [0 0 ${+(W * 0.75).toFixed(2)} ${+(H * 0.75).toFixed(2)}] /Group << /S /Transparency /CS /DeviceRGB >> /Resources << ${fres} /XObject << ${X.map(([k, o]) => `/${k} ${o} 0 R`).join(" ")} >> /ExtGState << ${[...GS].map(([a, k]) => `/${k} << /ca ${a} /CA ${a} >>`).join(" ")} ${MS.join(" ")} >> >> /Contents ${ct} 0 R >>`;
  let names = "";
  if (attach) {
    const ef = add(`<< /Type /EmbeddedFile /Length ${attach.data.length} >>`, attach.data), fs = add(`<< /Type /Filespec /F (${attach.name}) /UF (${attach.name}) /EF << /F ${ef} 0 R >> >>`);
    names = ` /Names << /EmbeddedFiles << /Names [(${attach.name}) ${fs} 0 R] >> >>`;
  }
  const root = add(`<< /Type /Catalog /Pages ${pages} 0 R${names} >>`);
  const out = [], pos = [];
  let len = 0;
  const push = (x) => { const u = typeof x === "string" ? enc.encode(x) : x; out.push(u); len += u.length; };
  push("%PDF-1.6\n%\xE2\xE3\xCF\xD3\n");
  for (let i = 1; i < objs.length; i++) { pos.push(len); push(`${i} 0 obj\n${objs[i][0]}\n`); if (objs[i][1]) { push("stream\n"); push(objs[i][1]); push("\nendstream\n"); } push("endobj\n"); }
  const x = len;
  push(`xref\n0 ${objs.length}\n0000000000 65535 f \n${pos.map((p) => `${String(p).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objs.length} /Root ${root} 0 R >>\nstartxref\n${x}\n%%EOF\n`);
  if (all) step?.(all, all);
  return new Blob(out, { type: "application/pdf" });
}

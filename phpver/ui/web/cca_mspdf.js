const R2 = (n) => Math.round(n * 100) / 100;
const rgb = (s) => {
  const m = /rgba?\(([^)]+)\)/.exec(s || "");
  if (!m) {
    const c = /color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\)/.exec(s || "");
    return c ? { c: "#" + [c[1], c[2], c[3]].map((v) => Math.max(0, Math.min(255, Math.round(+v * 255))).toString(16).padStart(2, "0")).join(""), a: c[4] != null ? +c[4] : 1 } : null;
  }
  const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
  return { c: "#" + [p[0], p[1], p[2]].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join(""), a: p.length > 3 ? p[3] : 1 };
};

function boxes(pg, base, out) {
  const all = [pg, ...pg.querySelectorAll("*")];
  for (const el of all) {
    const cs = getComputedStyle(el), r = el.getBoundingClientRect();
    if (!r.width && !r.height) continue;
    const x = r.left - base.left, y = r.top - base.top;
    if (el !== pg) {
      const bg = rgb(cs.backgroundColor);
      if (bg && bg.a > 0) out.push({ k: "r", x: R2(x), y: R2(y), w: R2(r.width), h: R2(r.height), c: bg.c, a: bg.a });
    }
    const side = (nm, bx, by, bw, bh, ln) => {
      const wd = parseFloat(cs["border" + nm + "Width"]), st = cs["border" + nm + "Style"], col = rgb(cs["border" + nm + "Color"]);
      if (!(wd > 0) || st === "none" || st === "hidden" || !col || col.a <= 0) return;
      if (st === "dotted" || st === "dashed") out.push({ k: "l", x1: R2(ln[0]), y1: R2(ln[1]), x2: R2(ln[2]), y2: R2(ln[3]), w: R2(wd), c: col.c, d: st === "dotted" ? 1 : 3 });
      else out.push({ k: "r", x: R2(bx), y: R2(by), w: R2(bw), h: R2(bh), c: col.c, a: col.a });
    };
    const wT = parseFloat(cs.borderTopWidth) || 0, wB = parseFloat(cs.borderBottomWidth) || 0, wL = parseFloat(cs.borderLeftWidth) || 0, wR = parseFloat(cs.borderRightWidth) || 0;
    side("Top", x, y, r.width, wT, [x, y + wT / 2, x + r.width, y + wT / 2]);
    side("Bottom", x, y + r.height - wB, r.width, wB, [x, y + r.height - wB / 2, x + r.width, y + r.height - wB / 2]);
    side("Left", x, y, wL, r.height, [x + wL / 2, y, x + wL / 2, y + r.height]);
    side("Right", x + r.width - wR, y, wR, r.height, [x + r.width - wR / 2, y, x + r.width - wR / 2, y + r.height]);
  }
}

function genko(pg, base, out) {
  const v = pg.classList.contains("v");
  for (const ln of pg.querySelectorAll(".ln")) {
    const r = ln.getBoundingClientRect(), fs = parseFloat(getComputedStyle(ln).fontSize) || 12;
    const x = r.left - base.left, y = r.top - base.top;
    out.push({ k: "s", x: R2(x), y: R2(y), w: R2(r.width), h: R2(r.height), c: "#cc6666", lw: 1 });
    if (v) for (let t = fs; t < r.height - 0.5; t += fs) out.push({ k: "l", x1: R2(x), y1: R2(y + t), x2: R2(x + r.width), y2: R2(y + t), w: 1, c: "#cc6666", d: 0 });
    else for (let t = fs; t < r.width - 0.5; t += fs) out.push({ k: "l", x1: R2(x + t), y1: R2(y), x2: R2(x + t), y2: R2(y + r.height), w: 1, c: "#cc6666", d: 0 });
  }
}

async function images(pg, base, out, dataUrlOf) {
  for (const im of pg.querySelectorAll("img")) {
    const r = im.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    let src = im.currentSrc || im.getAttribute("src");
    try { src = await dataUrlOf(src); } catch { continue; }
    const cs = getComputedStyle(im), nw = im.naturalWidth || r.width, nh = im.naturalHeight || r.height;
    let w = r.width, h = r.height, ox = 0, oy = 0;
    const fit = cs.objectFit;
    if (fit === "cover" || fit === "contain") {
      const k = fit === "cover" ? Math.max(r.width / nw, r.height / nh) : Math.min(r.width / nw, r.height / nh);
      w = nw * k; h = nh * k; ox = (r.width - w) / 2; oy = (r.height - h) / 2;
    }
    out.push({ k: "i", x: R2(r.left - base.left + ox), y: R2(r.top - base.top + oy), w: R2(w), h: R2(h), cx: R2(r.left - base.left), cy: R2(r.top - base.top), cw: R2(r.width), ch: R2(r.height), src });
  }
}

function texts(pg, base, out) {
  const walker = document.createTreeWalker(pg, NodeFilter.SHOW_TEXT);
  const rg = document.createRange();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const s = n.nodeValue;
    if (!s || !s.trim()) continue;
    const el = n.parentElement, cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || cs.display === "none") continue;
    const fs = parseFloat(cs.fontSize) || 12, col = rgb(cs.color) || { c: "#000000", a: 1 }, bold = (parseInt(cs.fontWeight, 10) || 400) >= 600;
    const vert = /^vertical/.test(cs.writingMode), emph = cs.textEmphasisStyle && cs.textEmphasisStyle !== "none";
    const flags = (vert ? 1 : 0) | (bold ? 2 : 0) | (/italic|oblique/.test(cs.fontStyle) ? 4 : 0) | (vert && cs.textOrientation === "sideways" ? 8 : 0) | (parseFloat(cs.webkitTextStrokeWidth) > 0 ? 16 : 0);
    let i = 0;
    for (const ch of s) {
      const len = ch.length;
      if (ch.trim()) {
        rg.setStart(n, i); rg.setEnd(n, i + len);
        const r = [...rg.getClientRects()].find((q) => q.width > 0 && q.height > 0);
        if (r) {
          out.push({ k: "t", c: ch, x: R2(r.left - base.left), y: R2(r.top - base.top), w: R2(r.width), h: R2(r.height), s: R2(fs), col: col ? col.c : "#111111", f: flags, a: col ? col.a : 1, ff: cs.fontFamily });
          const dec = cs.textDecorationLine || "", lw = Math.max(0.7, fs * 0.06);
          if (/underline/.test(dec)) out.push(vert ? { k: "r", x: R2(r.right - base.left - lw), y: R2(r.top - base.top), w: R2(lw), h: R2(r.height), c: col ? col.c : "#111111", a: col ? col.a : 1 } : { k: "r", x: R2(r.left - base.left), y: R2(r.bottom - base.top - lw * 1.5), w: R2(r.width), h: R2(lw), c: col ? col.c : "#111111", a: col ? col.a : 1 });
          if (/line-through/.test(dec)) out.push(vert ? { k: "r", x: R2(r.left - base.left + r.width / 2 - lw / 2), y: R2(r.top - base.top), w: R2(lw), h: R2(r.height), c: col ? col.c : "#111111", a: col ? col.a : 1 } : { k: "r", x: R2(r.left - base.left), y: R2(r.top - base.top + r.height / 2 - lw / 2), w: R2(r.width), h: R2(lw), c: col ? col.c : "#111111", a: col ? col.a : 1 });
          if (emph) {
            const rr = fs * 0.12;
            out.push(vert ? { k: "o", x: R2(r.right - base.left + fs * 0.15), y: R2(r.top - base.top + r.height / 2), r: R2(rr), c: col ? col.c : "#111111" }
              : { k: "o", x: R2(r.left - base.left + r.width / 2), y: R2(r.top - base.top - fs * 0.15), r: R2(rr), c: col ? col.c : "#111111" });
          }
        }
      }
      i += len;
    }
  }
}

const SHIFT = { r: ["x"], s: ["x"], o: ["x"], t: ["x"], i: ["x", "cx"], l: ["x1", "x2"] };
export function spreadPages(pages, groups, vertical) {
  return groups.map((grp) => {
    if (grp.length < 2) return pages[grp[0]];
    const ps = grp.map((i) => pages[i]), items = [];
    let x = 0;
    for (const j of vertical ? [...ps.keys()].reverse() : [...ps.keys()]) {
      for (const it of ps[j].items) { const c = { ...it }; for (const k of SHIFT[it.k] || []) c[k] = R2(c[k] + x); items.push(c); }
      x += ps[j].w;
    }
    return { w: R2(x), h: Math.max(...ps.map((p) => p.h)), items };
  });
}

export async function collectPages(work, { dataUrlOf }) {
  const pages = [];
  for (const pg of work.querySelectorAll(".pg")) {
    const base = pg.getBoundingClientRect(), items = [];
    boxes(pg, base, items);
    if (pg.classList.contains("genko")) genko(pg, base, items);
    await images(pg, base, items, dataUrlOf);
    texts(pg, base, items);
    pages.push({ w: R2(base.width), h: R2(base.height), items });
    if (pages.length % 10 === 0) await new Promise((r) => setTimeout(r, 0));
  }
  return pages;
}

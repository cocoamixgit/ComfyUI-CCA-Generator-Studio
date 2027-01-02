// PDF の 1 ページを、画像・図形・文字のレイヤーに分ける(pdf.js を使う)
import { fontApi } from "./cca_fontslist.js";
const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
const at = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
const box = (pts) => { const x = pts.map((p) => p[0]), y = pts.map((p) => p[1]); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; };
const cut = (a, b) => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
const rgb = (a) => (typeof a[0] === "string" ? a[0] : "#" + [0, 1, 2].map((i) => Math.round(a[i]).toString(16).padStart(2, "0")).join(""));

function pathOf(ops, args, O) {
  const p = new Path2D(), pts = [];
  let i = 0, cur = [0, 0];
  const take = (n) => { const a = args.slice(i, i + n); i += n; for (let k = 0; k < n; k += 2) pts.push([a[k], a[k + 1]]); return a; };
  for (const op of ops) {
    if (op === O.moveTo) { cur = take(2); p.moveTo(...cur); }
    else if (op === O.lineTo) { cur = take(2); p.lineTo(...cur); }
    else if (op === O.curveTo) { const a = take(6); p.bezierCurveTo(...a); cur = a.slice(4); }
    else if (op === O.curveTo2) { const a = take(4); p.bezierCurveTo(...cur, ...a); cur = a.slice(2); }
    else if (op === O.curveTo3) { const a = take(4); p.bezierCurveTo(a[0], a[1], a[2], a[3], a[2], a[3]); cur = a.slice(2); }
    else if (op === O.closePath) p.closePath();
    else if (op === O.rectangle) { const [x, y, w, h] = args.slice(i, i + 4); i += 4; p.rect(x, y, w, h); pts.push([x, y], [x + w, y], [x + w, y + h], [x, y + h]); }
  }
  return { p, pts };
}

const getObj = (page, id) => new Promise((res) => (id.startsWith("g_") ? page.commonObjs : page.objs).get(id, res));
function imageCanvas(o) {
  const c = canvas(o.width, o.height), g = c.getContext("2d");
  if (o.bitmap) { g.drawImage(o.bitmap, 0, 0); return c; }
  const d = g.createImageData(o.width, o.height), s = o.data, n = o.width * o.height;
  if (o.kind === 3) d.data.set(s);
  else if (o.kind === 2) for (let i = 0; i < n; i++) d.data.set([s[i * 3], s[i * 3 + 1], s[i * 3 + 2], 255], i * 4);
  else { const row = (o.width + 7) >> 3; for (let y = 0; y < o.height; y++) for (let x = 0; x < o.width; x++) { const v = s[y * row + (x >> 3)] & (128 >> (x & 7)) ? 255 : 0; d.data.set([v, v, v, 255], (y * o.width + x) * 4); } }
  g.putImageData(d, 0, 0);
  return c;
}

async function fontKey(name) {
  const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const want = norm(name.replace(/^[A-Z]{6}\+/, ""));
  await fontApi.load().catch(() => {});
  const el = document.createElement("select");
  el.innerHTML = fontApi.options("");
  let best = null;
  for (const o of el.options) {
    const t = norm(o.textContent);
    if (!o.value || !t) continue;
    if (t === want) return o.value;
    if (want.startsWith(t) && t.length > (best?.n || 3)) best = { v: o.value, n: t.length };
  }
  return best?.v || "";
}

export async function splitPage(P, page, dpi) {
  const O = P.OPS, v1 = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: Math.min(dpi / 72, 8192 / Math.max(v1.width, v1.height)) }), W = Math.round(vp.width), H = Math.round(vp.height);
  const list = await page.getOperatorList();
  const items = [], runs = [], stack = [];
  let s = { m: vp.transform, fill: "#000000", stroke: "#000000", lw: 1, dash: [], ca: 1, CA: 1, clip: [0, 0, W, H], font: null, fs: 1, cs: 0, ws: 0, hs: 1, rise: 0, lead: 0, tr: 0 };
  let tm = [1, 0, 0, 1, 0, 0], x = 0, y = 0, lx = 0, ly = 0, path = null, clipNext = false, skipped = 0, group = null;
  const move = (dx, dy) => { lx += dx; ly += dy; x = lx; y = ly; };
  const paint = (fill, stroke, even) => {
    if (!path) return;
    const k = Math.sqrt(Math.abs(s.m[0] * s.m[3] - s.m[1] * s.m[2]));
    const pad = stroke ? (s.lw * k) / 2 + 1 : 0;
    const b0 = box(path.pts.map((p) => at(s.m, ...p)));
    const b = cut([b0[0] - pad, b0[1] - pad, b0[2] + pad, b0[3] + pad], s.clip);
    if (b[2] > b[0] && b[3] > b[1]) {
      const part = { b, path: path.p, m: s.m, fill: fill && s.fill, stroke: stroke && s.stroke, lw: s.lw, dash: s.dash, ca: s.ca, CA: s.CA, even, clip: s.clip };
      // 続けて描かれて重なる図形は、1 つのレイヤーにまとめる
      const near = group && b[0] <= group.b[2] + 3 && b[2] >= group.b[0] - 3 && b[1] <= group.b[3] + 3 && b[3] >= group.b[1] - 3 && (group.b[2] - group.b[0]) < W * 0.95;
      if (near) { group.parts.push(part); group.b = [Math.min(group.b[0], b[0]), Math.min(group.b[1], b[1]), Math.max(group.b[2], b[2]), Math.max(group.b[3], b[3])]; }
      else items.push(group = { type: "shape", b: [...b], parts: [part] });
    }
  };
  for (let n = 0; n < list.fnArray.length; n++) {
    const f = list.fnArray[n], a = list.argsArray[n];
    if (f === O.save) stack.push({ ...s });
    else if (f === O.restore) s = stack.pop() || s;
    else if (f === O.transform) s.m = mul(s.m, a);
    else if (f === O.paintFormXObjectBegin) { stack.push({ ...s }); if (a?.[0]) s.m = mul(s.m, a[0]); }
    else if (f === O.paintFormXObjectEnd) s = stack.pop() || s;
    else if (f === O.setFillRGBColor) s.fill = rgb(a);
    else if (f === O.setStrokeRGBColor) s.stroke = rgb(a);
    else if (f === O.setLineWidth) s.lw = a[0];
    else if (f === O.setDash) s.dash = a[0];
    else if (f === O.setGState) for (const [k, v] of a[0]) { if (k === "ca") s.ca = v; else if (k === "CA") s.CA = v; else if (k === "LW") s.lw = v; }
    else if (f === O.constructPath) path = pathOf(a[0], a[1], O);
    else if (f === O.clip || f === O.eoClip) clipNext = true;
    else if (f === O.fill) paint(true, false, false);
    else if (f === O.eoFill) paint(true, false, true);
    else if (f === O.stroke || f === O.closeStroke) paint(false, true, false);
    else if (f === O.fillStroke || f === O.closeFillStroke) paint(true, true, false);
    else if (f === O.eoFillStroke || f === O.closeEOFillStroke) paint(true, true, true);
    else if (f === O.shadingFill) skipped++;
    else if (f === O.paintImageXObject || f === O.paintInlineImageXObject) {
      const o = f === O.paintImageXObject ? await getObj(page, a[0]) : a[0];
      const m = s.m, q = [at(m, 0, 0), at(m, 1, 0), at(m, 1, 1), at(m, 0, 1)];
      if (o) items.push({ type: "image", o, m, b: box(q), clip: s.clip, ca: s.ca });
      group = null;
    } else if (f === O.beginText) { tm = [1, 0, 0, 1, 0, 0]; x = y = lx = ly = 0; }
    else if (f === O.setCharSpacing) s.cs = a[0];
    else if (f === O.setWordSpacing) s.ws = a[0];
    else if (f === O.setHScale) s.hs = a[0] / 100;
    else if (f === O.setLeading) s.lead = -a[0];
    else if (f === O.setTextRise) s.rise = a[0];
    else if (f === O.setTextRenderingMode) s.tr = a[0];
    else if (f === O.setFont) { s.font = await getObj(page, a[0]).catch(() => null) || page.commonObjs.get(a[0]); s.fs = a[1]; }
    else if (f === O.setTextMatrix) { tm = a.length === 1 ? Array.from(a[0]) : Array.from(a); x = y = lx = ly = 0; }
    else if (f === O.moveText) move(a[0], a[1]);
    else if (f === O.setLeadingMoveText) { s.lead = a[1]; move(a[0], a[1]); }
    else if (f === O.nextLine) move(0, s.lead);
    else if (f === O.showText) {
      const unit = s.font?.fontMatrix?.[0] ?? 0.001, dir = s.fs < 0 ? -1 : 1;
      let str = "", adv = 0;
      for (const g of a[0]) {
        if (typeof g === "number") { adv -= (g * s.fs / 1000) * s.hs; if (g < -180) str += " "; continue; }
        str += g.unicode;
        adv += (g.width * s.fs * unit + s.cs + (g.isSpace ? s.ws : 0)) * s.hs;
      }
      const m = mul(s.m, mul(tm, [1, 0, 0, 1, x, y + s.rise]));
      x += adv;
      if (s.tr === 3 || !str.trim()) continue;
      const p0 = at(m, 0, 0), p1 = at(m, adv, 0), px = Math.abs(s.fs) * Math.hypot(m[2], m[3]);
      const ang = Math.atan2(m[1] * dir, m[0] * dir) * 180 / Math.PI;
      const r = { type: "text", str, p0, p1, px, ang, color: s.tr === 1 ? s.stroke : s.fill, name: s.font?.name || "", ca: s.ca };
      items.push(r); runs.push(r);
      group = null;
    }
    if (f === O.endPath || f === O.fill || f === O.eoFill || f === O.stroke || f === O.fillStroke) {
      if (clipNext && path) s.clip = cut(s.clip, box(path.pts.map((p) => at(s.m, ...p))));
      clipNext = false; path = null;
    }
  }

  // 文字をまとめる: 同じ行はつなぎ、少しずつ傾く文字の並びは曲げた文字にする
  const texts = [];
  const mid = (r) => [(r.p0[0] + r.p1[0]) / 2, (r.p0[1] + r.p1[1]) / 2];
  const same = (a, b) => a.name === b.name && a.color === b.color && Math.abs(a.px - b.px) < a.px * 0.08;
  for (const r of items) {
    if (r.type !== "text") continue;
    const t = texts.at(-1), last = t?.parts.at(-1);
    if (t && (same(last, r) || (last.color === r.color && Math.abs(r.ang - last.ang) >= 0.5 && Math.abs(last.px - r.px) < last.px * 0.12))) {
      const da = r.ang - last.ang, gap = Math.hypot(r.p0[0] - last.p1[0], r.p0[1] - last.p1[1]);
      const rad = last.ang * Math.PI / 180, off = Math.abs(-(r.p0[0] - last.p0[0]) * Math.sin(rad) + (r.p0[1] - last.p0[1]) * Math.cos(rad));
      const straight = Math.abs(da) < 0.5 && off < r.px * 0.25 && gap < r.px * 0.9;
      const curved = Math.abs(da) >= 0.5 && Math.abs(da) < 25 && gap < r.px * 0.9 && (t.turn === 0 || Math.sign(da) === t.turn);
      if (straight || curved) {
        if (curved) t.turn = Math.sign(da);
        if (gap > r.px * 0.22 && !curved) t.str += " ";
        t.str += r.str; t.parts.push(r); r.merged = true;
        continue;
      }
    }
    texts.push(r.group = { str: r.str, parts: [r], turn: 0 });
  }

  const layers = [], keys = new Map(), measure = canvas(1, 1).getContext("2d"), missing = new Set();
  const image = (cv, name, b, extra = {}) => layers.push({ kind: "image", name, cv, cx: (b[0] + b[2]) / 2, cy: (b[1] + b[3]) / 2, w: b[2] - b[0], h: b[3] - b[1], rot: 0, opacity: 1, ...extra });
  for (const it of items) {
    if (it.type === "shape") {
      const b = [Math.floor(it.b[0]), Math.floor(it.b[1]), Math.ceil(it.b[2]), Math.ceil(it.b[3])];
      const cv = canvas(b[2] - b[0], b[3] - b[1]), g = cv.getContext("2d");
      for (const p of it.parts) {
        g.save();
        g.beginPath(); g.rect(p.clip[0] - b[0], p.clip[1] - b[1], p.clip[2] - p.clip[0], p.clip[3] - p.clip[1]); g.clip();
        g.setTransform(...mul([1, 0, 0, 1, -b[0], -b[1]], p.m));
        if (p.fill) { g.globalAlpha = p.ca; g.fillStyle = p.fill; g.fill(p.path, p.even ? "evenodd" : "nonzero"); }
        if (p.stroke) { g.globalAlpha = p.CA; g.strokeStyle = p.stroke; g.lineWidth = p.lw; g.setLineDash(p.dash); g.stroke(p.path); }
        g.restore();
      }
      image(cv, "図形", b);
    } else if (it.type === "image") {
      const src = imageCanvas(it.o), m = it.m;
      const rot = Math.atan2(m[1], m[0]) * 180 / Math.PI, w = Math.hypot(m[0], m[1]), h = Math.hypot(m[2], m[3]);
      if (Math.abs(rot) < 0.1) {
        const b = cut(it.b, it.clip);
        if (b[2] - b[0] < 1 || b[3] - b[1] < 1) continue;
        const bw = it.b[2] - it.b[0], bh = it.b[3] - it.b[1];
        const sx = (b[0] - it.b[0]) / bw * src.width, sy = (b[1] - it.b[1]) / bh * src.height;
        const sw = (b[2] - b[0]) / bw * src.width, sh = (b[3] - b[1]) / bh * src.height;
        const cv = canvas(sw, sh), g = cv.getContext("2d");
        g.translate(m[0] < 0 ? cv.width : 0, m[3] > 0 ? cv.height : 0); g.scale(m[0] < 0 ? -1 : 1, m[3] > 0 ? -1 : 1);
        g.drawImage(src, sx, sy, sw, sh, 0, 0, cv.width, cv.height);
        image(cv, "画像", b, { opacity: it.ca });
      } else {
        const c = at(m, 0.5, 0.5);
        image(src, "画像", [c[0] - w / 2, c[1] - h / 2, c[0] + w / 2, c[1] + h / 2], { rot, opacity: it.ca });
      }
    } else if (it.group) {
      const t = it.group, a = t.parts[0], z = t.parts.at(-1), str = t.str.trim();
      if (!keys.has(a.name)) keys.set(a.name, await fontKey(a.name));
      const key = keys.get(a.name);
      if (!key) missing.add(a.name.replace(/^[A-Z]{6}\+/, ""));
      const curve = t.turn ? (z.ang - a.ang) * (t.parts.length / (t.parts.length - 1)) : 0;
      const ang = t.turn ? (a.ang + z.ang) / 2 : a.ang, rad = ang * Math.PI / 180;
      const len = t.parts.reduce((v, r) => v + Math.hypot(r.p1[0] - r.p0[0], r.p1[1] - r.p0[1]), 0);
      let [cx, cy] = [(a.p0[0] + z.p1[0]) / 2, (a.p0[1] + z.p1[1]) / 2];
      if (t.turn) { const c = mid(t.parts[t.parts.length >> 1]); cx = (cx + c[0]) / 2; cy = (cy + c[1]) / 2; }
      // 基準線から、文字の中央の高さへ寄せる
      cx += Math.sin(rad) * a.px * 0.34; cy -= Math.cos(rad) * a.px * 0.34;
      let px = a.px;
      if (!key && !t.turn) { measure.font = `700 ${px}px sans-serif`; const w = measure.measureText(str).width; if (w > len * 1.05) px *= len / w; }
      layers.push({ kind: "text", text: str, x: cx / W, y: cy / H, size: px / H, color: a.color, ...(key ? { font: key } : {}), stroke: "#000000", strokeWidth: 0, bg: "#000000", bgAlpha: 0, rot: ang, opacity: a.ca, wrap: 0, align: "center", ...(curve ? { curve: Math.max(-180, Math.min(180, Math.round(curve * 10) / 10)) } : {}) });
    }
  }
  let flat = null;
  const solid = (l) => {
    if (l.kind !== "image" || l.w < W * 0.99 || l.h < H * 0.99 || l.opacity < 1) return null;
    const t = canvas(16, 16), g = t.getContext("2d");
    g.drawImage(l.cv, 0, 0, 16, 16);
    const d = g.getImageData(0, 0, 16, 16).data, c = d.slice(0, 4).join();
    for (let i = 4; i < d.length; i += 4) if (d.slice(i, i + 4).join() !== c) return null;
    return c;
  };
  const kept = layers.filter((l) => { const c = solid(l); if (c === null) { flat = null; return true; } if (c === flat) return false; flat = c; return true; });
  layers.length = 0; layers.push(...kept);
  return { W, H, layers, missing: [...missing], skipped };
}

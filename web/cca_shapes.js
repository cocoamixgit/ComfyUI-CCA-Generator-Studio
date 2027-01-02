import "./cca_dbg.js";
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const SHAPES = [["rect", "四角"], ["rrect", "角丸の四角"], ["ellipse", "丸"], ["tri", "三角"], ["diamond", "ひし形"], ["pent", "五角形"],
  ["hex", "六角形"], ["oct", "八角形"], ["rtri", "正三角形"], ["rpent", "正五角形"], ["rhex", "正六角形"], ["roct", "正八角形"], ["star", "星"], ["spark", "きらめき"], ["heart", "ハート"], ["flower", "花"], ["drop", "しずく"], ["bubble", "吹き出し"],
  ["tile", "タイル"], ["dots", "水玉"]];
export const SHAPE_KEYS = new Set(SHAPES.map(([v]) => v));
const REGULAR = { rtri: "tri", rpent: "pent", rhex: "hex", roct: "oct" };
const CENTERED = new Set(["tri", "pent", "hex", "oct", "star", "flower", "spark", "diamond"]);

export const PATTERNS = new Set(["tile", "dots"]);
export function rulesHtml(rules, input, del, add, tr = (x) => x) {
  const R = Array.isArray(rules) ? rules : [];
  const row = (r, i) => `<div class="prule" style="display:flex;flex-wrap:wrap;gap:4px;align-items:center;font-size:12px;margin:4px 0">
    ${tr("段")} ${input(i, 0, r[0] ?? 1, 46)} ${tr("番目から")} ${input(i, 1, r[1] ?? 1, 46)} ${tr("段おき")}・${tr("横")} ${input(i, 2, r[2] ?? 1, 46)} ${tr("番目から")}
    ${input(i, 3, r[3] ?? 1, 46)} ${tr("つおき")}・${tr("大きさ")} ${input(i, 4, Math.round((r[4] ?? 1) * 100), 56)}% ${del(i)}</div>`;
  return `<div class="prules" style="margin-top:6px"><div style="font-size:12px;opacity:.85">${tr("大きさを変える条件")}</div>${R.map(row).join("")}<div class="row" style="margin-top:4px">${add}</div></div>`;
}
export function setRule(rules, i, f, value) {
  const R = (Array.isArray(rules) ? rules : []).map((r) => [...r]);
  if (!R[i]) return R;
  const n = Number(value);
  if (!Number.isFinite(n)) return R;
  R[i][f] = f === 4 ? clamp(n, 0, 300) / 100 : f === 0 || f === 2 ? Math.max(1, Math.round(n)) : Math.max(0, Math.round(n));
  return R;
}
export function addRule(rules) {
  const R = (Array.isArray(rules) ? rules : []).map((r) => [...r]), last = R.at(-1);
  R.push(last ? [last[0] + 1, last[1], last[2] + 1, last[3], last[4]] : [1, 1, 1, 1, 0.5]);
  return R;
}
export const PAT_DEF = { pitch: 0.25, pitchY: 0, offX: 0, offY: 0, gap: 0.15, odd: 1, even: 1, rodd: 1, reven: 1, stagger: false, round: 0, alt: "col", rules: [] };
export const PAT_KEYS = Object.keys(PAT_DEF);
const numv = (v, d) => (v !== null && v !== "" && Number.isFinite(Number(v)) ? Number(v) : d);
const patPitch = (c) => Math.max(2, clamp(numv(c.pitch, PAT_DEF.pitch), 0.005, 1) * Math.min(c.w, c.h));
const patPitchY = (c) => (numv(c.pitchY, 0) > 0 ? Math.max(2, clamp(numv(c.pitchY, 0), 0.0025, 1) * Math.min(c.w, c.h)) : patPitch(c));
const patBase = (c) => patPitch(c) * (1 - clamp(numv(c.gap, PAT_DEF.gap), -1, 0.95));
export function patSizeSpace(c) {
  const p = clamp(numv(c.pitch, PAT_DEF.pitch), 0.005, 1), s = p * (1 - clamp(numv(c.gap, PAT_DEF.gap), -1, 0.95));
  const py = numv(c.pitchY, 0) > 0 ? clamp(numv(c.pitchY, 0), 0.0025, 1) : p;
  return [s, p - s, py - s];
}
export function patFromSizeSpace(s, e, ey = e) {
  s = clamp(s, 0.001, 1);
  const r5 = (v) => Math.round(v * 1e5) / 1e5;
  const p = clamp(s + Math.max(e, -s / 2), 0.005, 1), py = clamp(s + Math.max(ey, -s / 2), 0.0025, 1);
  return { pitch: r5(p), gap: r5(clamp(1 - s / p, -1, 0.95)), pitchY: Math.abs(py - p) < 1e-6 ? 0 : r5(py) };
}
export function patternItems(c) {
  const p = patPitch(c), py = patPitchY(c), base = patBase(c);
  let so = clamp(numv(c.odd, 1), 0, 2), se = clamp(numv(c.even, 1), 0, 2), ro = clamp(numv(c.rodd, 1), 0, 2), re = clamp(numv(c.reven, 1), 0, 2);
  const rules = (Array.isArray(c.rules) ? c.rules : []).filter(Array.isArray).map((R) => [Math.round(numv(R[0], 1)) - 1, Math.max(0, Math.round(numv(R[1], 0))) + 1,
    Math.round(numv(R[2], 1)) - 1, Math.max(0, Math.round(numv(R[3], 0))) + 1, clamp(numv(R[4], 1), 0, 3)]);
  const md = (a, n) => ((a % n) + n) % n;
  if (c.alt === "row" && c.rodd == null && c.reven == null) { ro = so; re = se; so = se = 1; }
  const nq = Math.max(1, Math.round(c.w / p)), nr = Math.max(1, Math.round(c.h / py));
  const mx = c.x + c.w / 2 + clamp(numv(c.offX, 0), -1, 1) * p, my = c.y + c.h / 2 + clamp(numv(c.offY, 0), -1, 1) * py, out = [];
  for (let r = -2; r <= nr + 1; r++) {
    const y = my + (r - (nr - 1) / 2) * py, sx = c.stagger && r & 1 ? p / 2 : 0;
    for (let q = -3; q <= nq + 1; q++) {
      const x = mx + (q - (nq - 1) / 2) * p + sx;
      let s = c.alt === "check" ? base * ((q + r) & 1 ? se : so) : base * (q & 1 ? se : so) * (r & 1 ? re : ro);
      for (const [r0, rs, q0, qs, k] of rules) if (md(r - r0, rs) === 0 && md(q - q0, qs) === 0) s = base * k;
      if (s < 0.5 || x + s / 2 <= c.x || x - s / 2 >= c.x + c.w || y + s / 2 <= c.y || y - s / 2 >= c.y + c.h) continue;
      out.push([x, y, s]);
    }
  }
  return out;
}
export const featherBase = (c) => (PATTERNS.has(c.shape) ? patBase(c) : Math.min(c.w, c.h));

function polyRing(n, a0, inner = 0) {
  const m = inner ? n * 2 : n;
  return Array.from({ length: m }, (_, i) => { const a = a0 + (i * Math.PI * 2) / m, r = inner && i % 2 ? inner : 1; return [Math.cos(a) * r, Math.sin(a) * r]; });
}
function rrectPts(x0, y0, x1, y1, r, tail = null) {
  const pts = [], arc = (cx, cy, a0) => { for (let i = 0; i <= 8; i++) { const a = a0 + (i / 8) * (Math.PI / 2); pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } };
  arc(x1 - r, y0 + r, -Math.PI / 2);
  arc(x1 - r, y1 - r, 0);
  if (tail) pts.push(...tail);
  arc(x0 + r, y1 - r, Math.PI / 2);
  arc(x0 + r, y0 + r, Math.PI);
  return pts;
}
const ptsCache = new Map(), rawCache = new Map();
export function shapePts(shape, points) {
  const key = `${shape}|${points ?? 5}`;
  if (ptsCache.has(key)) return ptsCache.get(key);
  let pts = rawPts(shape, points);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  pts = pts.map(([x, y]) => [(x - x0) / (x1 - x0) - 0.5, (y - y0) / (y1 - y0) - 0.5]);
  ptsCache.set(key, pts);
  return pts;
}
function rawPts(shape, points) {
  shape = REGULAR[shape] || shape;
  const key = `${shape}|${points ?? 5}`;
  if (rawCache.has(key)) return rawCache.get(key);
  const N = 240, samp = (fn) => Array.from({ length: N }, (_, i) => fn((i / N) * Math.PI * 2));
  const pw = (v, p) => Math.sign(v) * Math.abs(v) ** p;
  let pts;
  if (shape === "tri") pts = polyRing(3, -Math.PI / 2);
  else if (shape === "diamond") pts = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  else if (shape === "pent") pts = polyRing(5, -Math.PI / 2);
  else if (shape === "hex") pts = polyRing(6, 0);
  else if (shape === "oct") pts = polyRing(8, Math.PI / 8);
  else if (shape === "star") { const n = clamp(Math.round(points ?? 5), 3, 12); pts = polyRing(n, -Math.PI / 2, clamp(0.27 + n * 0.03, 0.3, 0.65)); }
  else if (shape === "spark") pts = samp((t) => [pw(Math.cos(t), 3), pw(Math.sin(t), 3)]);
  else if (shape === "heart") pts = samp((t) => [16 * Math.sin(t) ** 3, -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))]);
  else if (shape === "flower") pts = samp((t) => { const r = 0.6 + 0.4 * Math.abs(Math.cos(3 * t)); return [Math.cos(t - Math.PI / 2) * r, Math.sin(t - Math.PI / 2) * r]; });
  else if (shape === "drop") pts = samp((t) => [Math.sin(t) * Math.sin(t / 2), -Math.cos(t)]);
  else if (shape === "bubble") pts = rrectPts(-1, -1, 1, 0.5, 0.3, [[-0.1, 0.5], [-0.62, 1.05], [-0.42, 0.5]]);
  else pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  rawCache.set(key, pts);
  return pts;
}
export function placePts(c) {
  const { x, y, w, h } = c, cx = x + w / 2, cy = y + h / 2, base = REGULAR[c.shape] || c.shape;
  const uni = !!REGULAR[c.shape] || !!c.uniform, center = !!c.center && CENTERED.has(base);
  if (!uni && !center) return shapePts(base, c.points).map(([px, py]) => [cx + px * w, cy + py * h]);
  const raw = rawPts(base, c.points);
  if (center) {
    let ax = 1e-9, ay = 1e-9;
    for (const [px, py] of raw) { ax = Math.max(ax, Math.abs(px)); ay = Math.max(ay, Math.abs(py)); }
    let kx = w / 2 / ax, ky = h / 2 / ay;
    if (uni) kx = ky = Math.min(kx, ky);
    return raw.map(([px, py]) => [cx + px * kx, cy + py * ky]);
  }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [px, py] of raw) { x0 = Math.min(x0, px); y0 = Math.min(y0, py); x1 = Math.max(x1, px); y1 = Math.max(y1, py); }
  const k = Math.min(w / (x1 - x0), h / (y1 - y0)), mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  return raw.map(([px, py]) => [cx + (px - mx) * k, cy + (py - my) * k]);
}
export function shapePath(g, c) {
  const { x, y, w, h } = c, cx = x + w / 2, cy = y + h / 2, s = c.shape || "rect";
  g.beginPath();
  if (s === "rect") g.rect(x, y, w, h);
  else if (s === "rrect") { const r = (clamp(Number(c.radius ?? 0.25), 0, 1) * Math.min(w, h)) / 2; if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); }
  else if (s === "ellipse") g.ellipse(cx, cy, w / 2, h / 2, 0, 0, Math.PI * 2);
  else if (s === "path") tracePath(g, decodePath(c.pts, x, y, w, h), c.closed !== false);
  else if (PATTERNS.has(s)) {
    const rr = clamp(numv(c.round, 0), 0, 1), ik = clamp(numv(c.itemK, 1), 0, 10), ia = (numv(c.itemRot, 0) * Math.PI) / 180;
    for (const [px, py, sz0] of patternItems(c)) {
      const sz = sz0 * ik, h2 = sz / 2;
      if (sz < 0.5) continue;
      if (s === "dots") { g.moveTo(px + h2, py); g.arc(px, py, h2, 0, Math.PI * 2); continue; }
      g.save();
      g.translate(px, py);
      if (ia) g.rotate(ia);
      if (rr > 0 && g.roundRect) g.roundRect(-h2, -h2, sz, sz, rr * h2); else g.rect(-h2, -h2, sz, sz);
      g.restore();
    }
  }
  else { placePts(c).forEach(([px, py], i) => { if (i) g.lineTo(px, py); else g.moveTo(px, py); }); g.closePath(); }
}
function boxBlur(a, w, h, r) {
  const t = new Float32Array(a.length), o = new Float32Array(a.length);
  const pass = (src, dst, n, m, stride, step) => {
    for (let l = 0; l < m; l++) {
      const base = l * step;
      let s = 0;
      for (let i = -r; i <= r; i++) s += src[base + Math.min(n - 1, Math.max(0, i)) * stride];
      for (let i = 0; i < n; i++) {
        dst[base + i * stride] = s / (2 * r + 1);
        s += src[base + Math.min(n - 1, i + r + 1) * stride] - src[base + Math.max(0, i - r) * stride];
      }
    }
  };
  pass(a, t, w, h, 1, w);
  pass(t, o, h, w, w, 1);
  return o;
}
const BLUR_EDGE = 0.4772;
export function shapeMaskCanvas(sh, w, h) {
  w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
  const f = clamp(Number(sh.feather) || 0, 0, 0.5) * featherBase({ ...sh, w, h });
  const sd = f / 2, pad = f >= 1 ? Math.ceil(sd * 3) + 2 : 0;
  const cw = w + pad * 2, ch = h + pad * 2;
  const cv = document.createElement("canvas");
  cv.width = cw; cv.height = ch;
  const g = cv.getContext("2d", { willReadFrequently: true });
  shapePath(g, { ...sh, x: pad, y: pad, w, h });
  g.fillStyle = "#fff";
  g.fill();
  if (sh.shape === "path") for (const m of sh.more || []) { tracePath(g, decodePath(m, pad, pad, w, h), sh.closed !== false); g.fill(); }
  if (pad) {
    const img = g.getImageData(0, 0, cw, ch), d = img.data;
    let a = new Float32Array(cw * ch);
    for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3] / 255;
    const r = Math.max(1, Math.round(sd - 0.5));
    for (let i = 0; i < 3; i++) a = boxBlur(a, cw, ch, r);
    for (let i = 0; i < a.length; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255; d[i * 4 + 3] = Math.round(clamp((a[i] - 0.5) / BLUR_EDGE, 0, 1) * 255); }
    g.putImageData(img, 0, 0);
  }
  if (!pad) return cv;
  const out = document.createElement("canvas");
  out.width = w; out.height = h;
  out.getContext("2d").drawImage(cv, -pad, -pad);
  return out;
}

export const MASK_DEF = { fit: "square", size: 1, x: 0, y: 0, rot: 0, radius: 0.25, points: 5, feather: 0, spinSpeed: 0.25, swing: 20, pulseSpeed: 0.5, pulseAmt: 0.2, ...PAT_DEF };
const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
export function maskBox(mk, w, h, t) {
  const size = clamp(num(mk.size, 1), 0.05, 3);
  let bw = mk.fit === "fill" ? w * size : Math.min(w, h) * size, bh = mk.fit === "fill" ? h * size : bw;
  let ang = num(mk.rot, 0);
  const sp = num(mk.spinSpeed, MASK_DEF.spinSpeed);
  if (mk.spin === "spin") ang += 360 * sp * t;
  else if (mk.spin === "swing") ang += clamp(num(mk.swing, MASK_DEF.swing), 0, 180) * Math.sin(2 * Math.PI * sp * t);
  let k = 1;
  if (mk.pulse === "pulse") k = Math.max(0.01, 1 + clamp(num(mk.pulseAmt, MASK_DEF.pulseAmt), 0, 0.9) * Math.sin(2 * Math.PI * num(mk.pulseSpeed, MASK_DEF.pulseSpeed) * t));
  const cx = w / 2 + clamp(num(mk.x, 0), -1, 1) * w, cy = h / 2 + clamp(num(mk.y, 0), -1, 1) * h;
  if (PATTERNS.has(mk.shape)) return { cx, cy, bw, bh, ang: 0, itemRot: ang, itemK: k };
  return { cx, cy, bw: bw * k, bh: bh * k, ang, itemRot: 0, itemK: 1 };
}
const maskCache = new Map();
function baseMask(mk, bw, bh, b = {}) {
  const asp = Math.round((bw / Math.max(1e-6, bh)) * 100) / 100, L = Math.min(1024, Math.max(64, Math.ceil(Math.max(bw, bh) / 128) * 128));
  const w = asp >= 1 ? L : Math.max(1, Math.round(L * asp)), h = asp >= 1 ? Math.max(1, Math.round(L / asp)) : L;
  const ir = Math.round(num(b.itemRot, 0) * 10) / 10, ik = Math.round(num(b.itemK, 1) * 1000) / 1000;
  const key = JSON.stringify([mk.shape, mk.radius, mk.points, mk.feather, mk.fit, mk.pts, mk.more, mk.closed, ...PAT_KEYS.map((k) => mk[k]), w, h, ir, ik]);
  let cv = maskCache.get(key);
  if (!cv) {
    cv = shapeMaskCanvas({ ...mk, itemRot: ir, itemK: ik, center: true, uniform: mk.fit !== "fill" }, w, h);
    maskCache.set(key, cv);
    if (maskCache.size > 24) maskCache.delete(maskCache.keys().next().value);
  }
  return cv;
}
const maskFull = document.createElement("canvas");
export function applyShapeMask(cv, mk, t) {
  if (!mk || !(SHAPE_KEYS.has(mk.shape) || (mk.shape === "path" && mk.pts?.length > 2))) return;
  const w = cv.width, h = cv.height, b = maskBox(mk, w, h, t);
  if (b.bw < 0.5 || b.bh < 0.5) { cv.getContext("2d").clearRect(0, 0, w, h); return; }
  if (maskFull.width !== w || maskFull.height !== h) { maskFull.width = w; maskFull.height = h; }
  const mg = maskFull.getContext("2d");
  mg.setTransform(1, 0, 0, 1, 0, 0);
  mg.clearRect(0, 0, w, h);
  mg.translate(b.cx, b.cy);
  mg.rotate((b.ang * Math.PI) / 180);
  mg.drawImage(baseMask(mk, b.bw, b.bh, b), -b.bw / 2, -b.bh / 2, b.bw, b.bh);
  const g = cv.getContext("2d");
  g.save();
  g.globalCompositeOperation = mk.invert ? "destination-out" : "destination-in";
  g.drawImage(maskFull, 0, 0);
  g.restore();
}

export function decodePath(pts, x0, y0, w, h) {
  return (pts || []).map((q) => {
    const o = { x: x0 + q[0] * w, y: y0 + q[1] * h };
    if (q[2] != null) o.hi = [q[2] * w, q[3] * h];
    if (q[4] != null) o.ho = [q[4] * w, q[5] * h];
    return o;
  });
}
export function tracePath(g, P, closed) {
  g.beginPath();
  const n = P.length;
  if (!n) return;
  g.moveTo(P[0].x, P[0].y);
  const seg = (a, b) => {
    if (a.ho || b.hi) g.bezierCurveTo(a.x + (a.ho?.[0] || 0), a.y + (a.ho?.[1] || 0), b.x + (b.hi?.[0] || 0), b.y + (b.hi?.[1] || 0), b.x, b.y);
    else g.lineTo(b.x, b.y);
  };
  for (let i = 1; i < n; i++) seg(P[i - 1], P[i]);
  if (closed && n > 1) { seg(P[n - 1], P[0]); g.closePath(); }
}
export function toggleCurvePoint(P, i, closed) {
  const q = P[i], n = P.length;
  if (q.hi || q.ho) { delete q.hi; delete q.ho; return; }
  const prev = P[i - 1] || (closed ? P[n - 1] : null), next = P[i + 1] || (closed ? P[0] : null);
  const [dx, dy] = prev && next ? [next.x - prev.x, next.y - prev.y] : next ? [next.x - q.x, next.y - q.y] : prev ? [q.x - prev.x, q.y - prev.y] : [1, 0];
  const len = Math.hypot(dx, dy) || 1;
  const dist = Math.min(prev ? Math.hypot(q.x - prev.x, q.y - prev.y) : Infinity, next ? Math.hypot(next.x - q.x, next.y - q.y) : Infinity);
  const L = (Number.isFinite(dist) ? dist : 120) / 3;
  q.ho = [Math.round((dx / len) * L * 10) / 10, Math.round((dy / len) * L * 10) / 10];
  q.hi = [-q.ho[0], -q.ho[1]];
}

const FAR = 1e20;
function edtPass(f, n, off, stride, d, v, z, wg = 1) {
  let k = 0;
  v[0] = 0; z[0] = -FAR; z[1] = FAR;
  for (let q = 1; q < n; q++) {
    const fq = f[off + q * stride] + wg * q * q;
    let s;
    for (;;) {
      const p = v[k];
      s = (fq - (f[off + p * stride] + wg * p * p)) / (2 * wg * (q - p));
      if (s > z[k] || k === 0) break;
      k--;
    }
    k++; v[k] = q; z[k] = s; z[k + 1] = FAR;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const dq = q - v[k];
    d[q] = wg * dq * dq + f[off + v[k] * stride];
  }
  for (let q = 0; q < n; q++) f[off + q * stride] = d[q];
}
function edt2(f, W, H, wx = 1, wy = 1) {
  const n = Math.max(W, H), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  for (let x = 0; x < W; x++) edtPass(f, H, x, W, d, v, z, wy);
  for (let y = 0; y < H; y++) edtPass(f, W, y * W, 1, d, v, z, wx);
}
export function outlineSides(ol, scale = 1, max = Infinity) {
  const w = Number(ol?.w ?? 0) || 0;
  const g = (k) => clamp((Number(ol?.[k] ?? w) || 0) * scale, 0, max);
  return { t: g("t"), b: g("b"), l: g("l"), r: g("r") };
}
const hexRgb = (hex) => { const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(hex || "") || [0, "ff", "ff", "ff"]; return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)]; };
export function outlineCanvas(src, t, blur, color, alpha = 1, edgeF = 0) {
  const w = src.width, h = src.height;
  const sd0 = typeof t === "object" && t ? t : { t, b: t, l: t, r: t };
  const st = Math.max(0, Number(sd0.t) || 0), sb = Math.max(0, Number(sd0.b) || 0), sl = Math.max(0, Number(sd0.l) || 0), sr = Math.max(0, Number(sd0.r) || 0);
  const tm = Math.max(st, sb, sl, sr);
  blur = Math.max(0, Number(blur) || 0);
  if (w < 1 || h < 1 || tm < 0.05 || !(alpha > 0)) return null;
  const ax = Math.max(0.5, (sl + sr) / 2), ay = Math.max(0.5, (st + sb) / 2), ox = Math.round((sr - sl) / 2), oy = Math.round((sb - st) / 2), sm = Math.min(ax, ay);
  const pad = Math.ceil(tm + blur * 3) + 2, W = w + pad * 2, H = h + pad * 2;
  let sd;
  try { sd = src.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, w, h).data; } catch { return null; }
  const fg = new Uint8Array(W * H), f = new Float64Array(W * H).fill(FAR);
  const em = (i, n) => (edgeF >= 1 ? clamp(Math.min(i + 0.5, n - i - 0.5) / edgeF, 0, 1) : 1);
  let any = false;
  for (let y = 0; y < h; y++) {
    const my = em(y, h);
    for (let x = 0; x < w; x++) {
      const a = (sd[(y * w + x) * 4 + 3] / 255) * my * em(x, w), i = (y + pad) * W + x + pad;
      if (a >= 0.5) { f[i] = 0; fg[i] = 1; any = true; }
    }
  }
  if (!any) return null;
  edt2(f, W, H, 1 / (ax * ax), 1 / (ay * ay));
  let B = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const inner = fg[i] && fg[i - 1] && fg[i + 1] && fg[i - W] && fg[i + W] && fg[i - W - 1] && fg[i - W + 1] && fg[i + W - 1] && fg[i + W + 1];
      const xs = x - ox, ys = y - oy;
      const dn = xs >= 0 && xs < W && ys >= 0 && ys < H ? Math.sqrt(f[ys * W + xs]) : 1e10;
      B[i] = inner ? 0 : clamp((1 - dn) * sm + 0.5, 0, 1);
    }
  }
  if (blur > 0.3) { const r = Math.max(1, Math.round((Math.sqrt(1 + 4 * blur * blur) - 1) / 2)); for (let i = 0; i < 3; i++) B = boxBlur(B, W, H, r); }
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const g = cv.getContext("2d"), img = g.createImageData(W, H), d = img.data, [cr, cg, cb] = hexRgb(color), al = clamp(Number(alpha), 0, 1);
  for (let i = 0; i < B.length; i++) { d[i * 4] = cr; d[i * 4 + 1] = cg; d[i * 4 + 2] = cb; d[i * 4 + 3] = Math.round(B[i] * al * 255); }
  g.putImageData(img, 0, 0);
  return { cv, pad };
}

export function innerOutlineCanvas(src, t, blur, color, alpha = 1) {
  const w = src.width, h = src.height;
  t = Math.max(0, Number(t) || 0); blur = Math.max(0, Number(blur) || 0);
  if (w < 1 || h < 1 || t < 0.05 || !(alpha > 0)) return null;
  const W = w + 2, H = h + 2;
  let sd;
  try { sd = src.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, w, h).data; } catch { return null; }
  const f = new Float64Array(W * H).fill(0), A = new Float32Array(w * h);
  let any = false;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = sd[(y * w + x) * 4 + 3] / 255;
    A[y * w + x] = a;
    if (a >= 0.5) { f[(y + 1) * W + x + 1] = FAR; any = true; }
  }
  if (!any) return null;
  edt2(f, W, H);
  let B = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = Math.sqrt(f[(y + 1) * W + x + 1]);
    B[y * w + x] = clamp(t + 1 - d, 0, 1) * A[y * w + x];
  }
  if (blur > 0.3) { const r = Math.max(1, Math.round((Math.sqrt(1 + 4 * blur * blur) - 1) / 2)); for (let i = 0; i < 3; i++) B = boxBlur(B, w, h, r); for (let i = 0; i < B.length; i++) B[i] *= A[i]; }
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  const g = cv.getContext("2d"), img = g.createImageData(w, h), d = img.data, [cr, cg, cb] = hexRgb(color), al = clamp(Number(alpha), 0, 1);
  for (let i = 0; i < B.length; i++) { d[i * 4] = cr; d[i * 4 + 1] = cg; d[i * 4 + 2] = cb; d[i * 4 + 3] = Math.round(B[i] * al * 255); }
  g.putImageData(img, 0, 0);
  return cv;
}

export function nearPathLine(pts, closed, x, y, tol) {
  const n = pts?.length || 0;
  if (n < 2) return false;
  const seg = (ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L)) : 0; return Math.hypot(ax + dx * t - x, ay + dy * t - y); };
  for (let s = 0; s < (closed ? n : n - 1); s++) {
    const a = pts[s], b = pts[(s + 1) % n];
    const c1 = a.ho ? [a.x + a.ho[0], a.y + a.ho[1]] : [a.x, a.y], c2 = b.hi ? [b.x + b.hi[0], b.y + b.hi[1]] : [b.x, b.y];
    let px = a.x, py = a.y;
    for (let k = 1; k <= 24; k++) {
      const t = k / 24, u = 1 - t;
      const qx = u * u * u * a.x + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * b.x, qy = u * u * u * a.y + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * b.y;
      if (seg(px, py, qx, qy) <= tol) return true;
      px = qx; py = qy;
    }
  }
  return false;
}
// 確認の窓を、つかんで動かせるようにする
function winMove(win) {
  let ox = 0, oy = 0;
  win.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || e.target.closest("button, input")) return;
    const x0 = e.clientX - ox, y0 = e.clientY - oy, r = win.getBoundingClientRect(), bx = r.left - ox, by = r.top - oy; win.classList.add("mv"); e.preventDefault();
    const mv = (m) => { ox = Math.max(-bx, Math.min(innerWidth - r.width - bx, m.clientX - x0)); oy = Math.max(-by, Math.min(innerHeight - r.height - by, m.clientY - y0)); win.style.transform = `translate(${ox}px,${oy}px)`; };
    const up = () => { removeEventListener("pointermove", mv, true); removeEventListener("pointerup", up, true); removeEventListener("pointercancel", up, true); win.classList.remove("mv"); };
    addEventListener("pointermove", mv, true); addEventListener("pointerup", up, true); addEventListener("pointercancel", up, true);
  });
}
export function askClose(message, T = (x) => x) {
  return new Promise((res) => {
    const bg = document.createElement("div");
    bg.className = "cca-askclose";
    bg.innerHTML = `<style>.cca-askclose{position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center}
.cca-askclose>div{background:#1b1f26;color:#e6e9ee;border:1px solid #39424f;border-radius:10px;padding:18px 20px;max-width:min(480px,92vw);font-size:14px}
.cca-askclose>div{cursor:grab;touch-action:none}.cca-askclose>div.mv{cursor:grabbing;user-select:none}.cca-askclose p{margin:0 0 14px;line-height:1.6}.cca-askclose .r{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap}
.cca-askclose button{padding:6px 14px;border-radius:6px;border:1px solid #4a5463;background:#262c35;color:#e6e9ee;cursor:pointer}
.cca-askclose button.pri{background:#2b8f84;border-color:#3db4a6;color:#fff}</style>
<div role="dialog"><p></p><div class="r"><button data-k="keep" class="pri"></button><button data-k="discard"></button><button data-k="back"></button></div></div>`;
    bg.querySelector("p").textContent = message;
    const lab = { keep: ["一時保存", "今の内容を 🕘 履歴に残して閉じます(あとで開き直せます)"], discard: ["保存しない", "今の内容を残さずに閉じます"], back: ["編集に戻る", "閉じずに編集を続けます(Esc)"] };
    for (const b of bg.querySelectorAll("button")) { b.textContent = T(lab[b.dataset.k][0]); b.title = T(lab[b.dataset.k][1]); }
    const done = (k) => { bg.remove(); document.removeEventListener("keydown", key, true); res(k); };
    const key = (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); done("back"); } };
    bg.addEventListener("click", (e) => { const k = e.target.closest("button")?.dataset.k; if (k) done(k); else if (e.target === bg) done("back"); });
    document.addEventListener("keydown", key, true);
    document.body.appendChild(bg); winMove(bg.querySelector(":scope > div"));
    bg.querySelector("button.pri").focus();
  });
}

export function askDialog(message, { buttons, input = null, cancel = "cancel", T = (x) => x } = {}) {
  return new Promise((res) => {
    const bg = document.createElement("div");
    bg.className = "cca-askclose";
    bg.innerHTML = `<style>.cca-askclose{position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center}
.cca-askclose>div{background:#1b1f26;color:#e6e9ee;border:1px solid #39424f;border-radius:10px;padding:18px 20px;max-width:min(480px,92vw);font-size:14px}
.cca-askclose>div{cursor:grab;touch-action:none}.cca-askclose>div.mv{cursor:grabbing;user-select:none}.cca-askclose p{margin:0 0 14px;line-height:1.6;white-space:pre-line}.cca-askclose .r{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap}
.cca-askclose input{width:100%;box-sizing:border-box;margin:0 0 14px;padding:6px 8px;border-radius:6px;border:1px solid #4a5463;background:#262c35;color:#e6e9ee}
.cca-askclose button{padding:6px 14px;border-radius:6px;border:1px solid #4a5463;background:#262c35;color:#e6e9ee;cursor:pointer}
.cca-askclose button.pri{background:#2b8f84;border-color:#3db4a6;color:#fff}</style>
<div role="dialog" aria-modal="true"><p></p>${input ? '<input type="text">' : ""}<div class="r"></div></div>`;
    bg.querySelector("p").textContent = message;
    const row = bg.querySelector(".r"), inp = bg.querySelector("input");
    if (inp) inp.value = input.value ?? "";
    for (const b of buttons) { const e = document.createElement("button"); e.type = "button"; e.dataset.k = b.k; e.textContent = T(b.label); if (b.pri) e.className = "pri"; row.appendChild(e); }
    const pri = (buttons.find((b) => b.pri) || buttons[0]).k;
    const done = (k) => { bg.remove(); document.removeEventListener("keydown", key, true); res(input ? { k, value: inp.value } : k); };
    const key = (e) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); done(cancel); }
      else if (e.key === "Enter" && inp && e.target === inp) { e.preventDefault(); e.stopImmediatePropagation(); done(pri); }
    };
    bg.addEventListener("click", (e) => { const k = e.target.closest("button")?.dataset.k; if (k) done(k); else if (e.target === bg) done(cancel); });
    document.addEventListener("keydown", key, true);
    document.body.appendChild(bg); winMove(bg.querySelector(":scope > div"));
    (inp || bg.querySelector("button.pri") || bg.querySelector("button")).focus();
    if (inp) inp.select();
  });
}
export async function askYesNo(message, { T = (x) => x, ok = "OK", cancel = "キャンセル" } = {}) {
  return (await askDialog(message, { T, buttons: [{ k: "ok", label: ok, pri: true }, { k: "cancel", label: cancel }] })) === "ok";
}
export async function askText(message, def = "", { T = (x) => x, ok = "OK", cancel = "キャンセル" } = {}) {
  const r = await askDialog(message, { T, input: { value: def }, buttons: [{ k: "ok", label: ok, pri: true }, { k: "cancel", label: cancel }] });
  return r.k === "ok" ? r.value : null;
}
export const askNotice = (message, { T = (x) => x, ok = "OK" } = {}) => askDialog(message, { T, buttons: [{ k: "ok", label: ok, pri: true }], cancel: "ok" });

export function sideSplitter(main, key, side, { gap = 0, minSide = 240, minMain = 320, host = null, left = false, varName = "--sidew" } = {}) {
  if (!main || !side || main.querySelector(`:scope > .cca-split[data-sk="${key}"]`)) return null;
  if (!document.getElementById("cca-split-css")) {
    const st = document.createElement("style");
    st.id = "cca-split-css";
    st.textContent = `.cca-split{position:absolute;top:0;bottom:0;width:8px;margin-left:-4px;cursor:col-resize;z-index:5;background:transparent}
.cca-split:hover,.cca-split.on{background:#3db4a655}`;
    document.head.appendChild(st);
  }
  const LS = `cca_generator.sidew.${key}`, atLeft = () => left || main.classList.contains("sidel");
  const bar = document.createElement("div");
  bar.className = "cca-split";
  bar.dataset.sk = key;
  const name = () => { bar.title = atLeft() ? "ドラッグで左の欄の幅を変えます(ダブルクリックで元の幅)" : "ドラッグで右の欄の幅を変えます(ダブルクリックで元の幅)"; };
  name();
  if (getComputedStyle(main).position === "static") main.style.position = "relative";
  main.appendChild(bar);
  const place = () => { bar.style.left = `${atLeft() ? side.offsetLeft + side.offsetWidth + gap / 2 : side.offsetLeft - gap / 2}px`; };
  const mS = () => (typeof minSide === "function" ? minSide() : minSide), mM = () => (typeof minMain === "function" ? minMain() : minMain);
  const fit = (w) => Math.max(mS(), Math.min(w, (main.clientWidth || 4000) - mM()));
  const H = host || main;
  const set = (w) => { H.style.setProperty(varName, `${Math.round(w)}px`); requestAnimationFrame(place); };
  const savedW = () => {
    let px = 0, r = 0;
    try { px = Number(localStorage.getItem(LS)) || 0; r = Number(localStorage.getItem(`${LS}.r`)) || 0; } catch { }
    return r > 0 && main.clientWidth > 0 ? r * main.clientWidth : px;
  };
  const w0 = savedW();
  if (w0) set(fit(w0));
  const refit = () => {
    if (!side.offsetParent || !main.offsetParent || getComputedStyle(bar).display === "none") return;
    const want = parseFloat(H.style.getPropertyValue(varName)) || side.getBoundingClientRect().width;
    const f = fit(savedW() || want);
    if (Math.abs(f - side.getBoundingClientRect().width) > 1) set(f);
  };
  new ResizeObserver(() => { place(); requestAnimationFrame(refit); }).observe(main);
  new ResizeObserver(place).observe(side);
  window.addEventListener("resize", () => requestAnimationFrame(() => { place(); refit(); }));
  main.addEventListener("cca-side", () => { name(); place(); });
  bar.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    bar.setPointerCapture(e.pointerId);
    bar.classList.add("on");
    const move = (ev) => {
      const r = main.getBoundingClientRect(), pr = parseFloat(getComputedStyle(main).paddingRight) || 0;
      set(fit(atLeft() ? ev.clientX - r.left - (parseFloat(getComputedStyle(main).paddingLeft) || 0) - gap / 2 : r.right - pr - ev.clientX - gap / 2));
    };
    const up = () => {
      bar.classList.remove("on");
      bar.removeEventListener("pointermove", move); bar.removeEventListener("pointerup", up);
      try {
        const w = parseFloat(H.style.getPropertyValue(varName));
        localStorage.setItem(LS, String(w));
        if (main.clientWidth > 0) localStorage.setItem(`${LS}.r`, String(Math.round((w / main.clientWidth) * 10000) / 10000));
      } catch { }
      window.dispatchEvent(new Event("resize"));
      window.dispatchEvent(new CustomEvent("cca-layout-change", { detail: { key: key } }));
    };
    bar.addEventListener("pointermove", move);
    bar.addEventListener("pointerup", up);
  });
  bar.addEventListener("dblclick", () => {
    H.style.removeProperty(varName);
    try { localStorage.removeItem(LS); localStorage.removeItem(`${LS}.r`); } catch { }
    requestAnimationFrame(place);
    window.dispatchEvent(new Event("resize"));
    window.dispatchEvent(new CustomEvent("cca-layout-change", { detail: { key: key } }));
  });
  return bar;
}

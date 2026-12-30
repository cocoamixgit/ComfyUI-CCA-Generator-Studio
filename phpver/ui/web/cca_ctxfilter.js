// Browsers without canvas "filter" (iPhone and iPad): draws blur() by hand.
function boxPass(src, dst, w, h, r) {
  const n = 2 * r + 1;
  for (let y = 0; y < h; y++) for (let c = 0; c < 4; c++) {
    let sum = 0;
    const o = y * w * 4 + c;
    for (let x = -r; x <= r; x++) if (x >= 0 && x < w) sum += src[o + x * 4];
    for (let x = 0; x < w; x++) {
      dst[(x * h + y) * 4 + c] = sum / n;
      const a = x - r, b = x + r + 1;
      if (a >= 0) sum -= src[o + a * 4];
      if (b < w) sum += src[o + b * 4];
    }
  }
}
export function blurData(im, sigma) {
  const { width: w, height: h, data: d } = im;
  let a = new Float32Array(w * h * 4), b = new Float32Array(w * h * 4);
  for (let i = 0; i < d.length; i += 4) { const k = d[i + 3] / 255; a[i] = d[i] * k; a[i + 1] = d[i + 1] * k; a[i + 2] = d[i + 2] * k; a[i + 3] = d[i + 3]; }
  const ideal = Math.sqrt((12 * sigma * sigma) / 3 + 1);
  let lo = Math.floor(ideal); if (lo % 2 === 0) lo--;
  const m = Math.round((12 * sigma * sigma - 3 * lo * lo - 12 * lo - 9) / (-4 * lo - 4));
  for (let p = 0; p < 3; p++) {
    const r = ((p < m ? lo : lo + 2) - 1) / 2;
    if (r < 1) continue;
    boxPass(a, b, w, h, r); boxPass(b, a, h, w, r);
  }
  for (let i = 0; i < d.length; i += 4) { const k = a[i + 3] > 0.01 ? 255 / a[i + 3] : 0; d[i] = a[i] * k; d[i + 1] = a[i + 1] * k; d[i + 2] = a[i + 2] * k; d[i + 3] = a[i + 3]; }
}
const P = CanvasRenderingContext2D.prototype;
if (!("filter" in P)) {
  const F = new WeakMap(), S = new WeakMap(), raw = {};
  const sigmaOf = (f) => Number(/blur\(([\d.]+)px\)/.exec(f || "")?.[1] || 0);
  Object.defineProperty(P, "filter", { configurable: true, get() { return F.get(this) || "none"; }, set(v) { F.set(this, String(v || "none")); } });
  const save = P.save, restore = P.restore;
  P.save = function () { let s = S.get(this); if (!s) S.set(this, (s = [])); s.push(this.filter); return save.call(this); };
  P.restore = function () { const s = S.get(this); if (s?.length) this.filter = s.pop(); return restore.call(this); };
  const KEEP = ["fillStyle", "strokeStyle", "lineWidth", "lineJoin", "lineCap", "font", "textAlign", "textBaseline", "imageSmoothingEnabled", "imageSmoothingQuality"];
  for (const k of ["drawImage", "fillText", "strokeText", "fillRect", "fill", "stroke"]) {
    raw[k] = P[k];
    P[k] = function (...a) {
      const s = sigmaOf(this.filter);
      if (s < 0.3 || ((k === "fill" || k === "stroke") && !(a[0] instanceof Path2D))) return raw[k].apply(this, a);
      const f = Math.max(1, s / 3), pad = Math.ceil(s * 3), W = this.canvas.width + pad * 2, H = this.canvas.height + pad * 2;
      const c = document.createElement("canvas"); c.width = Math.max(1, Math.ceil(W / f)); c.height = Math.max(1, Math.ceil(H / f));
      const g = c.getContext("2d", { willReadFrequently: true }), m = this.getTransform();
      for (const q of KEEP) g[q] = this[q];
      g.setTransform(new DOMMatrix([1 / f, 0, 0, 1 / f, pad / f, pad / f]).multiply(m));
      raw[k].apply(g, a);
      const im = g.getImageData(0, 0, c.width, c.height);
      blurData(im, s / f);
      g.putImageData(im, 0, 0);
      save.call(this);
      this.setTransform(1, 0, 0, 1, 0, 0);
      raw.drawImage.call(this, c, -pad, -pad, c.width * f, c.height * f);
      restore.call(this);
    };
  }
}

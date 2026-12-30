// Animated GIF (256 colors a frame). add(rgba) for every frame, then end() gives the bytes.
const key = (r, g, b) => ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
function palette(px, skip) {
  const n = new Uint32Array(32768), sr = new Float64Array(32768), sg = new Float64Array(32768), sb = new Float64Array(32768);
  for (let i = 0; i < px.length; i += 4) { if (skip(i)) continue; const k = key(px[i], px[i + 1], px[i + 2]); n[k]++; sr[k] += px[i]; sg[k] += px[i + 1]; sb[k] += px[i + 2]; }
  const all = [];
  for (let k = 0; k < 32768; k++) if (n[k]) all.push({ k, n: n[k], c: [sr[k] / n[k], sg[k] / n[k], sb[k] / n[k]] });
  const span = (list) => {
    let best = 0, ax = 0, cnt = 0;
    for (let a = 0; a < 3; a++) { let lo = 255, hi = 0; for (const e of list) { if (e.c[a] < lo) lo = e.c[a]; if (e.c[a] > hi) hi = e.c[a]; } if (hi - lo > best) { best = hi - lo; ax = a; } }
    for (const e of list) cnt += e.n;
    return { list, ax, score: list.length > 1 ? best * Math.sqrt(cnt) : -1 };
  };
  const boxes = all.length ? [span(all)] : [];
  while (boxes.length < 255) {
    let b = 0;
    for (let i = 1; i < boxes.length; i++) if (boxes[i].score > boxes[b].score) b = i;
    if (!boxes.length || boxes[b].score <= 0) break;
    const { list, ax } = boxes[b];
    list.sort((p, q) => p.c[ax] - q.c[ax]);
    let half = 0, sum = 0, cut = 1;
    for (const e of list) half += e.n;
    for (let i = 0; i < list.length - 1; i++) { sum += list[i].n; cut = i + 1; if (sum >= half / 2) break; }
    boxes.splice(b, 1, span(list.slice(0, cut)), span(list.slice(cut)));
  }
  const map = new Uint8Array(32768), pal = new Uint8Array(768);
  boxes.forEach(({ list }, i) => {
    let w = 0; const c = [0, 0, 0];
    for (const e of list) { w += e.n; for (let a = 0; a < 3; a++) c[a] += e.c[a] * e.n; map[e.k] = i; }
    for (let a = 0; a < 3; a++) pal[i * 3 + a] = Math.round(c[a] / w);
  });
  return { map, pal };
}
class Bytes {
  constructor() { this.b = new Uint8Array(1 << 20); this.n = 0; }
  need(k) { if (this.n + k > this.b.length) { const c = new Uint8Array(Math.max(this.b.length * 2, this.n + k)); c.set(this.b.subarray(0, this.n)); this.b = c; } }
  u8(...v) { this.need(v.length); for (const x of v) this.b[this.n++] = x; }
  u16(v) { this.u8(v & 255, (v >> 8) & 255); }
  put(a) { this.need(a.length); this.b.set(a, this.n); this.n += a.length; }
}
function lzw(out, ix) {
  out.u8(8);
  const H = 1 << 14, hk = new Int32Array(H), hv = new Uint16Array(H), blk = new Uint8Array(255);
  let bn = 0, bits = 0, nb = 0, size = 9, next = 258;
  const flush = () => { if (bn) { out.u8(bn); out.put(blk.subarray(0, bn)); bn = 0; } };
  const code = (c) => { bits |= c << nb; nb += size; while (nb >= 8) { blk[bn++] = bits & 255; bits >>>= 8; nb -= 8; if (bn === 255) flush(); } };
  hk.fill(-1); code(256);
  let cur = ix[0];
  for (let i = 1; i < ix.length; i++) {
    const c = ix[i], k = (cur << 8) | c;
    let h = (k * 40503) & (H - 1);
    while (hk[h] !== -1 && hk[h] !== k) h = (h + 1) & (H - 1);
    if (hk[h] === k) { cur = hv[h]; continue; }
    code(cur);
    if (next < 4096) { hk[h] = k; hv[h] = next++; if (next - 1 === 1 << size && size < 12) size++; }
    else { code(256); hk.fill(-1); size = 9; next = 258; }
    cur = c;
  }
  code(cur); code(257);
  if (nb > 0) blk[bn++] = bits & 255;
  flush(); out.u8(0);
}
export class GifWriter {
  constructor(W, H, fps, loop, clear) {
    this.W = W; this.H = H; this.clear = clear; this.prev = null; this.fps = fps; this.t = 0; this.cs = 0;
    const o = (this.out = new Bytes());
    for (const c of "GIF89a") o.u8(c.charCodeAt(0));
    o.u16(W); o.u16(H); o.u8(0x70, 0, 0);
    o.u8(0x21, 0xff, 11); for (const c of "NETSCAPE2.0") o.u8(c.charCodeAt(0)); o.u8(3, 1); o.u16(loop); o.u8(0);
  }
  add(px) {
    const { W, H, out, prev } = this, n = W * H, ix = new Uint8Array(n);
    const same = this.clear ? (i) => px[i + 3] < 128 : prev ? (i) => px[i] === prev[i] && px[i + 1] === prev[i + 1] && px[i + 2] === prev[i + 2] : () => false;
    const { map, pal } = palette(px, same);
    for (let p = 0, i = 0; p < n; p++, i += 4) ix[p] = same(i) ? 255 : map[key(px[i], px[i + 1], px[i + 2])];
    this.t += 100 / this.fps;
    const d = Math.max(2, Math.round(this.t - this.cs)); this.cs += d;
    out.u8(0x21, 0xf9, 4, ((this.clear ? 2 : 1) << 2) | 1); out.u16(d); out.u8(255, 0);
    out.u8(0x2c); out.u16(0); out.u16(0); out.u16(W); out.u16(H); out.u8(0x87); out.put(pal);
    lzw(out, ix);
    this.prev = px;
  }
  end() { this.out.u8(0x3b); return this.out.b.slice(0, this.out.n); }
}

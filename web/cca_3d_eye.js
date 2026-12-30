// 瞳孔と瞳のハイライト: 形・色・大きさ・位置を変える、画像を貼る(CCA 独自)。
// 瞳の絵とハイライトの絵を、設定に合わせて描き直して貼る。瞳の色もここで絵に入れるので、瞳孔の色は瞳の色に影響されず、VRM で保存した形も同じになる
const N = 512, BOX = 1.15; // 読み込んだ画像・編集する画像は N x N で、黒目の BOX 倍の範囲
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), num = (v, d, a, b) => { const x = +(v ?? d); return clamp(Number.isFinite(x) ? x : d, a, b); };
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4), srgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const LIN = Float32Array.from({ length: 256 }, (_, i) => lin(i / 255));
let MARKS = [];
export const initEyeMarks = (L) => { MARKS = L; };
const cvOf = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };

// ---- 貼る画像(data URL)。読み込めたら知らせて、描き直す
const IMG = new Map();
function imgOf(url) {
  if (typeof url !== "string" || !url.startsWith("data:image/")) return null;
  let e = IMG.get(url);
  if (!e) {
    IMG.set(url, (e = { im: new Image(), ok: false })); if (IMG.size > 24) IMG.delete(IMG.keys().next().value);
    e.im.onload = () => {
      const c = cvOf(N, N), g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(e.im, 0, 0, N, N); const a = g.getImageData(0, 0, N, N).data; let x0 = N, y0 = N, x1 = -1, y1 = -1;
      for (let i = 3, k = 0; i < a.length; i += 4, k++) if (a[i] > 12) { const x = k % N, y = (k / N) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      e.c = x1 < 0 ? [N / 2, N / 2] : [(x0 + x1 + 1) / 2, (y0 + y1 + 1) / 2]; e.ok = true; dispatchEvent(new CustomEvent("cca3d-eyeimg"));
    };
    e.im.src = url;
  }
  return e.ok ? e : null;
}
// ---- 設定の読み方。w: "p" 瞳孔 / "h" ハイライト
export const eyeKind = (spec, w) => (w === "p" ? spec.eyeMark || "" : spec.hlMark || "");
const dark = (hex) => { const n = parseInt(String(hex).slice(1), 16) || 0, k = 0.3; return "#" + [16, 8, 0].map((s) => Math.round(((n >> s) & 255) * k).toString(16).padStart(2, "0")).join(""); };
export function eyeMarkColor(spec, w) {
  if (w === "h") return spec.hlC || "#ffffff";
  const k = eyeKind(spec, w); return spec.pupilC || (/^(dot|slit)$/.test(k) && spec.eyeC ? dark(spec.eyeC) : MARKS.find((x) => x.id === k)?.color || "#1b2350");
}
const optOf = (spec, w) => { const f = spec.face || {}; return w === "p" ? { k: eyeKind(spec, w), c: eyeMarkColor(spec, w), s: num(f.pupil, 1, 0.2, 2.5), w: num(f.pupW, 0, -0.7, 1.5), r: num(f.pupR, 0, -180, 180), x: num(f.pupX, 0, -1, 1), y: num(f.pupY, 0, -1, 1), a: 1, im: spec.eyeImg?.p } : { k: eyeKind(spec, w), c: spec.hlC || "", s: num(f.hlS, 1, 0, 3), s2: num(f.hlS2, 1, 0, 4), w: num(f.hlW, 0, -0.7, 1.5), r: num(f.hlR, 0, -180, 180), a: num(f.hlA, 1, 0, 1), im: spec.eyeImg?.h }; };
export const eyeOn = (spec, w) => { if (eyeKind(spec, w)) return true; if (w === "p") return false; const o = optOf(spec, w); return !!o.c || o.s !== 1 || o.s2 !== 1 || !!o.w || !!o.r || o.a !== 1; };

// 形を 1 つ描く。(cx, cy) が中心、R は黒目の半径、sx・sy は絵の向き(形の左右・上下が逆なら -1)
function mark(g, o, cx, cy, R, sx = 1, sy = 1) {
  const D = MARKS.find((x) => x.id === o.k); if (!D) return;
  g.save(); g.translate(cx, cy); g.scale(sx, sy); g.rotate((o.r * Math.PI) / 180); g.scale(1 + o.w, 1); g.globalAlpha = o.a; g.fillStyle = o.c || "#ffffff"; g.shadowColor = o.c || "#ffffff"; g.shadowBlur = R * 0.05;
  g.beginPath(); D.draw(g, 0, 0, R); g.closePath(); g.fill(); g.restore();
}
// 画像を 1 枚重ねる: 黒目の BOX 倍の範囲に合わせ、画像の中の描いてある所のまん中を中心に、大きさ・向きを変える
function sheet(g, o, e, cx, cy, Rx, Ry, sx, sy) {
  const W = 2 * Rx * BOX, H = 2 * Ry * BOX, px = (e.c[0] / N - 0.5) * W, py = (e.c[1] / N - 0.5) * H;
  g.save(); g.translate(cx, cy); g.scale(sx, sy); g.translate(px, py); g.rotate((o.r * Math.PI) / 180); g.scale(o.s * (1 + o.w), o.s); g.globalAlpha = o.a; g.drawImage(e.im, -W / 2 - px, -H / 2 - py, W, H); g.restore();
}
// 左右の目が、絵のどこにあるか(中心・半径・向き)
function frames(m, w, h, flipY) {
  const P = m.geometry.attributes.position, U = m.userData.uv0 || m.geometry.attributes.uv.array, n = P.count, E = [0, 1].map(() => ({ n: 0, b: [9, 9, -9, -9], s: [0, 0, 0, 0, 0, 0] }));
  for (let i = 0; i < n; i++) { const e = E[P.getX(i) < 0 ? 0 : 1], u = U[i * 2], v = flipY ? 1 - U[i * 2 + 1] : U[i * 2 + 1], x = P.getX(i), y = P.getY(i), b = e.b, s = e.s; e.n++; b[0] = Math.min(b[0], u); b[1] = Math.min(b[1], v); b[2] = Math.max(b[2], u); b[3] = Math.max(b[3], v); s[0] += x; s[1] += y; s[2] += u; s[3] += v; s[4] += x * u; s[5] += y * v; }
  return E.map((e, k) => (e.n ? { k, x0: e.b[0] * w, y0: e.b[1] * h, x1: e.b[2] * w, y1: e.b[3] * h, sx: Math.sign(e.s[4] - (e.s[0] * e.s[2]) / e.n) || 1, sy: Math.sign(e.s[5] - (e.s[1] * e.s[3]) / e.n) > 0 ? -1 : 1 } : null)).filter(Boolean);
}
// 黒目の範囲: 絵の不透明な所。絵に透明な所が無いときは、面の範囲の 3/4
function irisOf(a, w, h, F) {
  let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1; const X0 = Math.max(0, Math.floor(F.x0)), X1 = Math.min(w - 1, Math.ceil(F.x1)), Y0 = Math.max(0, Math.floor(F.y0)), Y1 = Math.min(h - 1, Math.ceil(F.y1));
  for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) if (a[(y * w + x) * 4 + 3] > 140) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const cx = (F.x0 + F.x1) / 2, cy = (F.y0 + F.y1) / 2, rx = (F.x1 - F.x0) / 2, ry = (F.y1 - F.y0) / 2;
  if (x1 < 0 || x1 - x0 > rx * 1.9 || x1 - x0 < rx * 0.4) return { cx, cy, rx: rx * 0.75, ry: ry * 0.8 };
  return { cx: (x0 + x1 + 1) / 2, cy: (y0 + y1 + 1) / 2, rx: (x1 - x0 + 1) / 2, ry: (y1 - y0 + 1) / 2 };
}
// 絵の中の元の瞳孔を消す: 瞳孔のまわりの色を、上下左右からなめらかにつなぐ
function erase(a, w, h, I) {
  const cx = I.cx, cy = I.cy + I.ry * 0.045, rx = I.rx * 0.4, ry = I.ry * 0.4, src = a.slice(), at = (x, y) => (clamp(Math.round(y), 0, h - 1) * w + clamp(Math.round(x), 0, w - 1)) * 4;
  for (let y = Math.ceil(cy - ry); y <= cy + ry; y++) for (let x = Math.ceil(cx - rx); x <= cx + rx; x++) {
    const dx = (x - cx) / rx, dy = (y - cy) / ry, d = dx * dx + dy * dy; if (d >= 1) continue;
    const ex = rx * Math.sqrt(1 - dy * dy), ey = ry * Math.sqrt(1 - dx * dx), q = [[at(cx - ex, y), x - cx + ex], [at(cx + ex, y), cx + ex - x], [at(x, cy - ey), y - cy + ey], [at(x, cy + ey), cy + ey - y]], k = at(x, y); let W = 0, r = 0, g = 0, b = 0;
    for (const [j, l] of q) { const v = 1 / Math.max(0.5, l); W += v; r += src[j] * v; g += src[j + 1] * v; b += src[j + 2] * v; }
    a[k] = r / W; a[k + 1] = g / W; a[k + 2] = b / W; a[k + 3] = 255;
  }
}
// 瞳の色を絵に入れる(画面の塗りと同じ計算)。目ごとに色を変えられる
function tintTo(a, w, F, hex, avg) {
  const n = parseInt(hex.slice(1), 16), T = [LIN[(n >> 16) & 255], LIN[(n >> 8) & 255], LIN[n & 255]], X0 = Math.max(0, Math.floor(F.x0)), X1 = Math.min(w - 1, Math.ceil(F.x1)), Y0 = Math.max(0, Math.floor(F.y0)), Y1 = Math.min(a.length / 4 / w - 1, Math.ceil(F.y1)), out = [0, 0, 0];
  for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) {
    const i = (y * w + x) * 4, r = LIN[a[i]], g = LIN[a[i + 1]], b = LIN[a[i + 2]], v = Math.max(0.2126 * r + 0.7152 * g + 0.0722 * b, Math.max(r, g, b) * 0.35) / avg; let mx = 1;
    for (let c = 0; c < 3; c++) { out[c] = T[c] * v; mx = Math.max(mx, out[c]); }
    let k = clamp((Math.min(r, g, b) - 0.86) / 0.1, 0, 1); k = k * k * (3 - 2 * k); const O = [r, g, b];
    for (let c = 0; c < 3; c++) a[i + c] = Math.round(clamp(srgb((out[c] / mx) * (1 - k) + O[c] * k), 0, 1) * 255);
  }
}
// ハイライトの絵の中の、光の 1 つ 1 つ(大きい順)。[x0, y0, x1, y1, 面積]
const BLOB = new WeakMap();
function blobs(img, w, h, FR) {
  if (BLOB.has(img)) return BLOB.get(img);
  const c = cvOf(w, h), g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(img, 0, 0, w, h); const a = g.getImageData(0, 0, w, h).data, seen = new Uint8Array(w * h), out = FR.map(() => []), st = [];
  FR.forEach((F, fi) => {
    const X0 = Math.max(0, Math.floor(F.x0)), X1 = Math.min(w - 1, Math.ceil(F.x1)), Y0 = Math.max(0, Math.floor(F.y0)), Y1 = Math.min(h - 1, Math.ceil(F.y1));
    for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) {
      const k = y * w + x; if (seen[k] || a[k * 4 + 3] < 40) continue; const b = [x, y, x, y, 0]; st.push(k); seen[k] = 1;
      while (st.length) { const q = st.pop(), qx = q % w, qy = (q / w) | 0; b[4]++; b[0] = Math.min(b[0], qx); b[1] = Math.min(b[1], qy); b[2] = Math.max(b[2], qx); b[3] = Math.max(b[3], qy); for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) { const nx = qx + u, ny = qy + v; if (nx < X0 || nx > X1 || ny < Y0 || ny > Y1) continue; const j = ny * w + nx; if (!seen[j] && a[j * 4 + 3] >= 40) { seen[j] = 1; st.push(j); } } }
      if (b[4] >= 24) out[fi].push(b);
    }
    out[fi].sort((p, q) => q[4] - p[4]);
  });
  BLOB.set(img, out); return out;
}
// ---- 絵を作る
function drawIris(cv, img, FR, o, T) {
  const w = cv.width, h = cv.height, g = cv.getContext("2d", { willReadFrequently: true }); g.clearRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
  const id = g.getImageData(0, 0, w, h), a = id.data, I = FR.map((F) => irisOf(a, w, h, F));
  FR.forEach((F, i) => { if (o.k) erase(a, w, h, I[i]); const c = T && (F.k === T.left && T.cl ? T.cl : T.c); if (c) tintTo(a, w, F, c, T.avg); });
  g.putImageData(id, 0, 0);
  const e = o.k === "img" ? imgOf(o.im) : null;
  FR.forEach((F, i) => { const q = I[i], cx = q.cx + F.sx * o.x * 0.5 * q.rx, cy = q.cy + (o.k === "img" ? 0 : q.ry * 0.045) - F.sy * o.y * 0.5 * q.ry; if (e) sheet(g, o, e, cx, cy, q.rx, q.ry, F.sx, F.sy); else mark(g, o, cx, cy, q.rx * 0.92 * o.s, F.sx, F.sy); });
  return I;
}
function drawLight(cv, img, FR, o) {
  const w = cv.width, h = cv.height, g = cv.getContext("2d"); g.clearRect(0, 0, w, h); if (o.k === "none") return;
  const e = o.k === "img" ? imgOf(o.im) : null, B = blobs(img, w, h, FR);
  FR.forEach((F, i) => {
    const cx = (F.x0 + F.x1) / 2, cy = (F.y0 + F.y1) / 2, rx = ((F.x1 - F.x0) / 2) * 0.75, ry = ((F.y1 - F.y0) / 2) * 0.8;
    if (o.k === "img") { if (e) sheet(g, o, e, cx, cy, rx, ry, F.sx, F.sy); return; }
    const L = B[i].length ? B[i] : [[cx - rx * 0.05, cy - ry * 0.75, cx + rx * 0.35, cy - ry * 0.4, 1]];
    L.forEach((b, j) => {
      const s = o.s * (j ? o.s2 : 1), bx = (b[0] + b[2] + 1) / 2, by = (b[1] + b[3] + 1) / 2, hw = (b[2] - b[0] + 1) / 2, hh = (b[3] - b[1] + 1) / 2; if (s <= 0) return;
      if (o.k) { if (j > 1) return; const r = Math.sqrt(hw * hh); mark(g, o, bx, by, (r / (o.k === "dot" ? 0.37 : 0.42)) * s, F.sx, F.sy); return; }
      g.save(); g.globalAlpha = o.a; g.translate(bx, by); g.rotate((o.r * Math.PI) / 180); g.scale(s * (1 + o.w), s); const p = 2, X = b[0] - p, Y = b[1] - p, W = b[2] - b[0] + 1 + p * 2, H = b[3] - b[1] + 1 + p * 2;
      let src = img, qx = X, qy = Y; if (o.c) { src = cvOf(W, H); const q = src.getContext("2d"); q.drawImage(img, (X / w) * img.width, (Y / h) * img.height, (W / w) * img.width, (H / h) * img.height, 0, 0, W, H); q.globalCompositeOperation = "source-in"; q.fillStyle = o.c; q.fillRect(0, 0, W, H); qx = qy = 0; }
      if (o.c) g.drawImage(src, qx, qy, W, H, X - bx, Y - by, W, H); else g.drawImage(src, (X / w) * img.width, (Y / h) * img.height, (W / w) * img.width, (H / h) * img.height, X - bx, Y - by, W, H);
      g.restore();
    });
  });
}
// 材質の絵を、設定に合わせて貼り替える。設定が無ければ元の絵に戻す。w: "p" 瞳 / "h" ハイライト。T: 瞳の色 { c, cl, left, avg }
export function eyeLook(THREE, m, x, spec, w, T) {
  if (!x || x.isOutline) return false; const u = x.userData, on = eyeOn(spec, w);
  if (!on) { if (u.eye0) { x.map = u.eye0.map; if ("shadeMultiplyTexture" in x) x.shadeMultiplyTexture = u.eye0.shade; if (u.eye0.em) x.emissiveMap = u.eye0.em; u.eyeTex?.dispose(); delete u.eye0; delete u.eyeTex; delete u.eyeSig; } return false; }
  const t0 = u.eye0?.map || x.map, img = t0?.image; if (!img) return false;
  u.eye0 ||= { map: x.map, shade: x.shadeMultiplyTexture, em: x.emissiveMap || null };
  const o = optOf(spec, w), sig = JSON.stringify([o, T || 0, o.k === "img" && !!imgOf(o.im), t0.uuid]);
  if (u.eyeSig !== sig || !u.eyeTex) {
    const iw = img.width || img.naturalWidth, ih = img.height || img.naturalHeight, k = Math.min(1, 1024 / Math.max(iw, ih)), W = Math.round(iw * k), H = Math.round(ih * k);
    // 絵は使い回さない(別の人物や、戻す・やり直すの前の材質と混ざらないように)
    const cv = cvOf(W, H), FR = frames(m, W, H, t0.flipY), tx = new THREE.CanvasTexture(cv); if (w === "p") drawIris(cv, img, FR, o, T); else drawLight(cv, img, FR, o);
    tx.flipY = t0.flipY; tx.colorSpace = t0.colorSpace; tx.wrapS = t0.wrapS; tx.wrapT = t0.wrapT; tx.anisotropy = t0.anisotropy; tx.name = t0.name; u.eyeTex?.dispose(); u.eyeTex = tx; u.eyeSig = sig;
  }
  x.map = u.eyeTex; if ("shadeMultiplyTexture" in x) x.shadeMultiplyTexture = u.eyeTex; if (u.eye0.em) x.emissiveMap = u.eyeTex; return true;
}
// 瞳孔だけの部品(ちびキャラ)の絵: 320 x 360、黒目の中心は (160, 180)
const PT = new Map();
export function pupilTex(THREE, spec) {
  const o = optOf(spec, "p"), e = o.k === "img" ? imgOf(o.im) : null, key = JSON.stringify([o, !!e]); if (PT.has(key)) return PT.get(key);
  const cv = cvOf(320, 360), g = cv.getContext("2d"), cx = 160 + o.x * 45, cy = 180 - o.y * 48; if (e) sheet(g, o, e, cx, cy, 89, 95, 1, 1); else mark(g, o, cx, cy, 92 * o.s);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; PT.set(key, t); if (PT.size > 40) { const k = PT.keys().next().value; PT.delete(k); } return t;
}
// ---- 画像編集へ渡す絵(N x N)。cv: 今の瞳孔・ハイライトだけの絵、guide: 下に敷く瞳の絵
export function eyeSheet(M, spec, w) {
  const of = (re) => { const i = M.T.meshPart.findIndex((k) => re.test(k || "")); return i < 0 ? null : { m: M.C.meshes[i], x: [].concat(M.C.meshes[i].userData.toon || M.C.meshes[i].material).find((q) => q && !q.isOutline && q.map?.image) }; };
  const cut = (img, w0, h0, q) => { const c = cvOf(N, N); c.getContext("2d").drawImage(img, q.cx - q.rx * BOX, q.cy - q.ry * BOX, 2 * q.rx * BOX, 2 * q.ry * BOX, 0, 0, N, N); return c; };
  const o = optOf(spec, w), cv = cvOf(N, N), g = cv.getContext("2d"), R = N / 2 / BOX, ir = of(/_EyeIris_/i), hl = of(/_EyeHighlight_/i); let guide = null;
  if (ir?.x) {
    const im = ir.x.userData.eye0?.map?.image || ir.x.map.image, W = im.width, H = im.height, c = cvOf(W, H), FR = frames(ir.m, W, H, ir.x.map.flipY), U = ir.x.uniforms || {}, T = spec.eyeC || spec.eyeCL ? { c: spec.eyeC || null, cl: null, left: -1, avg: U.ccaAvg?.value || 1 } : null;
    const I = drawIris(c, im, FR, w === "p" ? { ...o, k: "none" } : { ...optOf(spec, "p"), im: spec.eyeImg?.p }, T); guide = cut(c, W, H, I[0]).toDataURL("image/png");
  }
  if (w === "p") { if (o.k === "img") { const e = imgOf(o.im); if (e) g.drawImage(e.im, 0, 0, N, N); } else mark(g, o.k ? { ...o, k: o.k } : { ...o, k: "dot", c: spec.eyeC ? dark(spec.eyeC) : "#1b2350" }, N / 2 + o.x * 0.5 * R, N / 2 + (0.045 - o.y * 0.5) * R, R * 0.92 * o.s); }
  else if (o.k === "img") { const e = imgOf(o.im); if (e) g.drawImage(e.im, 0, 0, N, N); }
  else if (hl?.x) { const im = hl.x.userData.eye0?.map?.image || hl.x.map.image, W = im.width, H = im.height, c = cvOf(W, H), FR = frames(hl.m, W, H, hl.x.map.flipY), F = FR[0]; drawLight(c, im, FR, o); const f = spec.face || {}; // 横・縦の位置(絵の写し方をずらしている分)も、描く絵に入れる
    g.drawImage(cut(c, W, H, { cx: (F.x0 + F.x1) / 2 - F.sx * num(f.hlX, 0, -1, 1) * 0.12 * W, cy: (F.y0 + F.y1) / 2 + F.sy * num(f.hlY, 0, -1, 1) * 0.12 * H, rx: ((F.x1 - F.x0) / 2) * 0.75, ry: ((F.y1 - F.y0) / 2) * 0.8 }), 0, 0); }
  return { cv, guide };
}
// 読み込んだ画像を N x N に入れる。k: 黒目に対する大きさ(ファイルを読み込んだときは小さめに置く。編集した絵はそのまま)
export function eyeFit(im, k = 1) {
  const w = im.width || im.naturalWidth, h = im.height || im.naturalHeight, c = cvOf(N, N), s = (N * k) / Math.max(w, h); c.getContext("2d").drawImage(im, (N - w * s) / 2, (N - h * s) / 2, w * s, h * s); return c.toDataURL("image/png");
}

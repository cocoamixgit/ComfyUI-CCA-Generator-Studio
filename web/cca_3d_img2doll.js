// CCA Generator Studio - 2D の絵から、髪の色・長さ・結び方と瞳の色をおおまかに読み取る
// SPDX-License-Identifier: GPL-3.0-or-later
// 背景 → 顔 → 髪 → 瞳の順に、色と形から読み取る。顔と髪は cca_3d_head.js、ケモ耳の種類は cca_3d_ears.js(小さな判別器。通信はしない)
import { readEars } from "./cca_3d_ears.js";
import { readHead } from "./cca_3d_head.js";
import { look, lab } from "./cca_3d_look.js";
const hex = (c) => "#" + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
function hsv(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, mx ? d / mx : 0, mx];
}
// 肌: 明るく、黄みから赤みの薄い色(ピンクや金の髪は色相や彩度で外す)
function isSkin(r, g, b) {
  const [h, s, v] = hsv(r, g, b);
  return v > 140 && s > 0.07 && s < 0.36 && (h <= 42 || h >= 356) && r >= g && g - b < 48 && r - b > 8;
}
// いちばん多い色(4 ビットずつに丸めて数え、近い色を平均する)
function dominant(px, wt) {
  if (!px.length) return null;
  const bins = new Map();
  px.forEach((c, i) => { const k = (c[0] >> 4) * 256 + (c[1] >> 4) * 16 + (c[2] >> 4); bins.set(k, (bins.get(k) || 0) + (wt ? wt[i] : 1)); });
  let best = -1, bk = 0;
  for (const [k, n] of bins) if (n > best) { best = n; bk = k; }
  const ctr = [((bk >> 8) << 4) + 8, (((bk >> 4) & 15) << 4) + 8, ((bk & 15) << 4) + 8], sum = [0, 0, 0];
  let n = 0;
  px.forEach((c, i) => { if (dist(c, ctr) < 34) { const w = wt ? wt[i] : 1; sum[0] += c[0] * w; sum[1] += c[1] * w; sum[2] += c[2] * w; n += w; } });
  return n ? { c: sum.map((v) => v / n), n } : { c: ctr, n: best };
}

// 絵の色をそのまま 3D の色にすると明るすぎるので、明るい色は少し落とす(色みはそのまま)
function soft(c) { const [h, s, v] = hsv(...c), k = 1 - 0.2 * s * Math.max(0, (v - 120) / 135); return c.map((x) => x * k); } // 鮮やかで明るい色ほど少し落とす(白や暗い色はそのまま)
// img: ImageData(長い辺 400px 程度に縮めたもの)
export function analyzeChar(img, opt = {}) {
  const { width: W, height: H, data } = img, N = W * H, P = (i) => [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]];
  // 背景: 外周の色がそろっていれば、その色に近いところを背景にする
  const border = [];
  for (let x = 0; x < W; x++) border.push(x, (H - 1) * W + x);
  for (let y = 0; y < H; y++) border.push(y * W, y * W + W - 1);
  const bgd = dominant(border.filter((i) => data[i * 4 + 3] > 128).map(P));
  const bg = bgd && bgd.n > border.length * 0.45 ? bgd.c : null;
  const fg = new Uint8Array(N), skin = new Uint8Array(N);
  // 背景は外周からつながっているところだけ(肌に近い色の背景でも顔を消さない)
  fg.fill(1);
  const isBg = (i) => data[i * 4 + 3] <= 128 || (bg && dist(P(i), bg) <= 36);
  const st0 = border.filter((i) => isBg(i));
  const st0n = st0.length; st0.forEach((i) => { fg[i] = 0; });
  while (st0.length) {
    const j = st0.pop(), x = j % W, y = (j / W) | 0;
    for (const k of [x > 0 ? j - 1 : -1, x < W - 1 ? j + 1 : -1, y > 0 ? j - W : -1, y < H - 1 ? j + W : -1]) if (k >= 0 && fg[k] && isBg(k)) { fg[k] = 0; st0.push(k); }
  }
  for (let i = 0; i < N; i++) { const c = P(i); skin[i] = fg[i] && isSkin(c[0], c[1], c[2]) ? 1 : 0; }
  // 肌のかたまり: 大きくて上の方にあり、縦横の比が顔らしいものを顔にする
  const lab = new Int32Array(N).fill(-1), comps = [];
  for (let i = 0; i < N; i++) {
    if (!skin[i] || lab[i] >= 0) continue;
    const id = comps.length, st = [i], c = { n: 0, x0: W, y0: H, x1: 0, y1: 0, sy: 0 };
    lab[i] = id;
    while (st.length) {
      const j = st.pop(), x = j % W, y = (j / W) | 0;
      c.n++; c.sy += y; if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x; if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
      for (const k of [x > 0 ? j - 1 : -1, x < W - 1 ? j + 1 : -1, y > 0 ? j - W : -1, y < H - 1 ? j + W : -1]) if (k >= 0 && skin[k] && lab[k] < 0) { lab[k] = id; st.push(k); }
    }
    comps.push(c);
  }
  let face = null, fs = 0;
  // 小さすぎるかたまり(猫耳の内側など)は顔にしない: 絵の上 6 割にある、いちばん大きい肌のかたまりの 1/4 以上だけ
  const big = comps.reduce((m, c) => (c.sy / c.n < H * 0.6 ? Math.max(m, c.n) : m), 0);
  for (const c of comps) {
    if (c.n < N * 0.0008 || c.n < big * 0.25) continue;
    const w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1, ar = w / h, cy = c.sy / c.n / H;
    const s = c.n * Math.pow(1.05 - cy, 3) * (ar > 0.55 && ar < 1.9 ? 1 : 0.2) * (c.n / (w * h) > 0.35 ? 1 : 0.5) * (c.x0 === 0 || c.y0 === 0 || c.x1 === W - 1 || c.y1 === H - 1 ? 0.1 : 1);
    if (s > fs) { fs = s; face = c; }
  }
  // 目や線で顔の肌が分かれていることがあるので、すぐ近くの小さなかたまりをまとめる
  if (face) {
    // 目や線で顔の肌が分かれていることがあるので、すぐ近くのかたまりをまとめる(元の顔の大きさを基準に)
    const o = face, w = o.x1 - o.x0 + 1, h = o.y1 - o.y0 + 1, f = { ...o }, used = new Set([o]);
    for (let more = true; more;) {
      more = false;
      for (const c of comps) {
        if (used.has(c) || c.n < o.n * 0.2 || c.n > o.n * 3 || c.x0 === 0 || c.y0 === 0 || c.x1 === W - 1 || c.y1 === H - 1) continue;
        if (c.x0 < f.x0 - 0.9 * w || c.x1 > f.x1 + 0.9 * w || c.y0 < f.y0 - 0.9 * h || c.y1 > f.y1 + 0.9 * h) continue;
        const nx0 = Math.min(f.x0, c.x0), nx1 = Math.max(f.x1, c.x1), ny0 = Math.min(f.y0, c.y0), ny1 = Math.max(f.y1, c.y1);
        if (nx1 - nx0 > 3 * w || ny1 - ny0 > 3 * h) continue;
        used.add(c); more = true;
        f.n += c.n; f.sy += c.sy; f.x0 = nx0; f.x1 = nx1; f.y0 = ny0; f.y1 = ny1;
      }
    }
    // 首: 顔の肌は首とつながっていることが多い。いちばん幅の広い行より下で、幅が 6 割を切った所をあごにする
    { const id = comps.indexOf(o), rw = new Int32Array(H);
      for (let y = o.y0; y <= o.y1; y++) { let a = -1, b = -1; for (let x = o.x0; x <= o.x1; x++) if (lab[y * W + x] === id) { if (a < 0) a = x; b = x; } rw[y] = a < 0 ? 0 : b - a + 1; } // 行の肌の左右のはしの幅(目で肌が切れても幅は変わらない)
      let wy = o.y0; for (let y = o.y0; y <= o.y1; y++) if (rw[y] > rw[wy]) wy = y;
      for (let y = wy; y <= o.y1; y++) if (rw[y] < rw[wy] * 0.6 && y - o.y0 > Math.max((wy - o.y0) * 1.2, (o.x1 - o.x0) * 0.45)) { if (f.y1 > y) f.y1 = y; break; } }
    face = f;
  }
  // 顔・髪の色・耳は、背景がごちゃごちゃした絵でも読める読み取りを先に使う(取れなかったときだけ、上の読み取りの顔を使う)
  const R0 = readHead(img); if (R0) face = { x0: Math.round(R0.face.x0), x1: Math.round(R0.face.x1), y0: Math.round(R0.face.y0), y1: Math.round(R0.chin) };
  // 色が少しずつ変わる背景(空など)も、背景として外す
  if (R0?.BG && !bg) for (let i = 0; i < N; i++) if (R0.BG[i]) { fg[i] = 0; skin[i] = 0; }
  if (!R0 && face && (face.x1 - face.x0 > W * 0.66 || face.y1 - face.y0 > H * 0.7)) face = null; // 絵のほとんどが肌色なら、顔ではない(風景など)
  if (!face) return { err: "顔(肌の色)が見つかりませんでした。顔がはっきり写った絵を選んでください" };
  const fx0 = face.x0, fx1 = face.x1, fy0 = face.y0, fy1 = face.y1, fw = fx1 - fx0 + 1, fh = fy1 - fy0 + 1, fcx = (fx0 + fx1) / 2;
  const box = (x0, y0, x1, y1, f) => { const out = []; for (let y = Math.max(0, Math.round(y0)); y <= Math.min(H - 1, Math.round(y1)); y++) for (let x = Math.max(0, Math.round(x0)); x <= Math.min(W - 1, Math.round(x1)); x++) { const i = y * W + x; if (f(i, x, y)) out.push(i); } return out; };
  // 髪: 顔の上とまわりで、肌でも背景でもない、いちばん多い色
  const hp = box(fx0 - 0.5 * fw, fy0 - 0.9 * fh, fx1 + 0.5 * fw, fy0 + 0.3 * fh, (i) => fg[i] && !skin[i] && hsv(...P(i))[2] > 18).map(P);
  const hd = dominant(hp);
  if (!R0 && (!hd || hd.n < fw * 2)) return { err: "髪の色が読み取れませんでした。頭の上まで写った絵を選んでください" };
  // 光の当たった明るい所に引っぱられないよう、同じ色みの髪の点の、明るさの真ん中あたりを髪の色にする
  const hair = R0 ? R0.main : (() => { const [h0, s0] = hsv(...hd.c); if (s0 < 0.18) return hd.c;
    const q = hp.filter((c) => { const [h, sa, v] = hsv(...c), dh = Math.min(Math.abs(h - h0), 360 - Math.abs(h - h0)); return dh < 22 && sa > 0.2 && v > 40; }).sort((a, b) => hsv(...a)[2] - hsv(...b)[2]);
    if (q.length < 20) return hd.c; const m = q.slice(Math.round(q.length * 0.35), Math.round(q.length * 0.65)), sum = [0, 0, 0]; m.forEach((c) => { sum[0] += c[0]; sum[1] += c[1]; sum[2] += c[2]; }); return sum.map((v) => v / m.length); })();
  const isHair = (i) => fg[i] && !skin[i] && (dist(P(i), hair) < 58 || (R0 ? R0.nearH(P(i)) : dist(P(i), hd.c) < 58));
  // 髪の長さ: 顔の横の帯で、髪の色がどこまで下に続くか(途切れたら止める)
  let bot = fy0, gap = 0;
  for (let y = fy0; y < H; y++) {
    let n = 0;
    for (let x = Math.max(0, Math.round(fx0 - 0.9 * fw)); x <= Math.min(W - 1, Math.round(fx0 + 0.12 * fw)); x++) n += isHair(y * W + x);
    for (let x = Math.max(0, Math.round(fx1 - 0.12 * fw)); x <= Math.min(W - 1, Math.round(fx1 + 0.9 * fw)); x++) n += isHair(y * W + x);
    if (n >= Math.max(2, fw * 0.08)) { bot = y; gap = 0; } else if (++gap > fh * 0.18) break;
  }
  const L = (bot - fy1) / fh, len = L < -0.3 ? "short" : L < 0.7 ? "bob" : "long";
  // 二つ結び: 頭の高さで、顔から離れた左右の両方に髪のかたまりがある
  const far = (s) => { const x0 = s < 0 ? fx0 - 1.6 * fw : fx1 + 0.4 * fw, x1 = s < 0 ? fx0 - 0.4 * fw : fx1 + 1.6 * fw, y0 = fy0 - 0.3 * fh, y1 = fy1 + 0.6 * fh;
    const all = box(x0, y0, x1, y1, () => true), hs = all.filter(isHair);
    return { r: all.length ? hs.length / all.length : 0, cy: hs.length ? hs.reduce((a, i) => a + ((i / W) | 0), 0) / hs.length : 0 }; };
  const fl = far(-1), fr = far(1),
    // 結んだ髪は、首やほおとの間にすき間(髪でも肌でもない所)がある。まっすぐ下ろした長い髪は、顔からすき間なく続く
    gapOf = (s) => { let n = 0, k = 0; for (let y = Math.round(fy0 + 0.35 * fh); y < Math.min(H, fy1 + 0.7 * fh); y++) { k++; let g = 0, o = 0; for (let d = 0.38 * fw; d < 1.7 * fw; d++) { const x = Math.round(s < 0 ? fcx - d : fcx + d); if (x < 0 || x >= W) break; const i = y * W + x; if (isHair(i)) { if (g >= 0.05 * fw) o++; } else if (!fg[i] || !skin[i]) { if (!o) g++; } } if (g >= 0.05 * fw && o >= 0.1 * fw) n++; } return k ? n / k : 0; };
  const clear = !!bg || !!R0?.BG || st0n > border.length * 0.3; // 背景が分からない絵では、髪のすき間が見分けられないので、二つ結びにしない
  const gl = gapOf(-1), gr = gapOf(1), twin = !clear ? "" : (fl.r > 0.13 && fr.r > 0.13 && Math.min(gl, gr) > 0.3) || (Math.min(fl.r, fr.r) > 0.095 && Math.max(fl.r, fr.r) > 0.3 && Math.max(gl, gr) > 0.7 && Math.min(gl, gr) > 0.25) /* 少し横を向いた絵 */ ? ((fl.cy + fr.cy) / 2 < fy0 + 0.75 * fh ? "twinhigh" : "twin") : "";
  // 瞳: 顔の上側で、肌・髪・白目・線でない色。鮮やかな色ほど重く数える。絵の左が人物の右目
  const eye = (s) => {
    const ids = box(s < 0 ? fx0 + 0.06 * fw : fcx + 0.02 * fw, fy0, s < 0 ? fcx - 0.02 * fw : fx1 - 0.06 * fw, fy0 + 0.66 * fh, (i) => {
      if (!fg[i] || skin[i]) return false;
      const c = P(i), [h, sa, v] = hsv(...c);
      if (v < 22 || (v > 215 && sa < 0.16) || dist(c, hair) < 62) return false;
      return !((h <= 25 || h >= 340) && v > 190 && sa < 0.5); // 頬の赤みは外す
    });
    const px = ids.map(P);
    return { d: dominant(px, px.map((c) => hsv(...c)[1] + 0.08)), n: px.length };
  };
  const er = eye(-1), el = eye(1), eR = er.d?.c || el.d?.c, eL = el.d?.c || er.d?.c;
  const out = { twinQ: [fl.r, fr.r, gl, gr].map((v) => +v.toFixed(2)), hairC: hex(soft(R0?.lit || hair)), hairRGB: hair, skinRGB: R0?.sk, len, twin, face: [fx0 / W, fy0 / H, fw / W, fh / H] };
  const cl = (v, a, z) => Math.max(a, Math.min(z, v)), V = (i) => hsv(...P(i))[2];
  const blob = (x0, y0, x1, y1, f) => {
    x0 = Math.max(0, Math.round(x0)); y0 = Math.max(0, Math.round(y0)); x1 = Math.min(W - 1, Math.round(x1)); y1 = Math.min(H - 1, Math.round(y1));
    const seen = new Set(); let best = null;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * W + x; if (seen.has(i) || !f(i)) continue;
      const st = [i], c = { n: 0, x0: x, x1: x, y0: y, y1: y, px: [] }; seen.add(i);
      while (st.length) { const j = st.pop(), jx = j % W, jy = (j / W) | 0; c.n++; c.px.push(j); if (jx < c.x0) c.x0 = jx; if (jx > c.x1) c.x1 = jx; if (jy < c.y0) c.y0 = jy; if (jy > c.y1) c.y1 = jy;
        for (const k of [jx > x0 ? j - 1 : -1, jx < x1 ? j + 1 : -1, jy > y0 ? j - W : -1, jy < y1 ? j + W : -1]) if (k >= 0 && !seen.has(k) && f(k)) { seen.add(k); st.push(k); } }
      if (!best || c.n > best.n) best = c;
    }
    return best;
  };
  // ---- 頭の上の輪郭(列ごとの、いちばん上の絵の点)。耳・アホ毛・ぼさぼさを読む
  const tx0 = Math.max(0, Math.round(fx0 - 1.2 * fw)), tx1 = Math.min(W - 1, Math.round(fx1 + 1.2 * fw)), ty0 = Math.max(0, Math.round(fy0 - 2.2 * fh)), top = [];
  for (let x = tx0; x <= tx1; x++) { let t = -1; for (let y = ty0; y <= fy0; y++) if (fg[y * W + x]) { t = y; break; } top.push(t); }
  const topAt = (x) => top[Math.round(x) - tx0] ?? -1, cut = top.some((t) => t === 0 && ty0 === 0);
  const med = (a) => { const b = a.filter((v) => v >= 0).sort((p, q) => p - q); return b.length ? b[b.length >> 1] : -1; };
  const zone = (a, b) => { const r = []; for (let x = Math.round(a); x <= Math.round(b); x++) r.push(topAt(x)); return r; };
  const cTop = med(zone(fcx - 0.12 * fw, fcx + 0.12 * fw)), headH = Math.max(fh, fy1 - cTop);
  // 輪郭の山: いちばん高い所から両側へ、どれだけ下がるか(飾りのフリルなどより高くなくてよい)。幅は半分の高さでの幅
  const peakIn = (a, b, reach) => {
    a = Math.max(tx0, Math.round(a)); b = Math.min(tx1, Math.round(b));
    let mx = -1, mn = 1e9; for (let x = a; x <= b; x++) { const t = topAt(x); if (t >= 0 && t < mn) { mn = t; mx = x; } }
    if (mx < 0) return null;
    const lowSide = (dir) => { let lo = mn; for (let x = mx; Math.abs(x - mx) <= reach; x += dir) { const t = topAt(x); if (t < 0 || x < tx0 || x > tx1) return fy0; lo = Math.max(lo, t); } return lo; };
    const prom = Math.min(lowSide(-1), lowSide(1)) - mn, half = mn + prom * 0.5;
    let w = 0; for (let x = mx; x >= tx0 && topAt(x) >= 0 && topAt(x) <= half; x--) w++; for (let x = mx + 1; x <= tx1 && topAt(x) >= 0 && topAt(x) <= half; x++) w++;
    return { prom: prom / fh, w: w / fw, x: mx };
  };
  // ケモ耳: 頭の左右の上に、まわりより高く、先のとがった山が 2 つ
  // 頭のてっぺん(アホ毛の位置)は耳の探す範囲から外し、ある程度の幅がある山だけを耳にする(細い毛は耳にしない)
  const isEar = (q) => q && q.prom > 0.11 && q.w >= 0.08 && q.w < Math.max(0.55, q.prom * fh / fw * 2.2) && Math.abs(q.x - fcx) > 0.25 * fw;
  const earL = peakIn(fcx - 1.15 * fw, fcx - 0.25 * fw, 0.55 * fw), earR = peakIn(fcx + 0.25 * fw, fcx + 1.15 * fw, 0.55 * fw);
  // 左右の耳は、ほぼ同じ高さ・同じ位置に出る(片方だけ高いものは結び髪や飾り)
  const earPair = isEar(earL) && isEar(earR) && earL.prom / earR.prom > 0.38 && earL.prom / earR.prom < 2.6 && Math.abs(fcx - earL.x) / Math.abs(earR.x - fcx) > 0.42 && Math.abs(fcx - earL.x) / Math.abs(earR.x - fcx) < 2.4;
  out.ears = [earL, earR].map((q) => q && [+q.prom.toFixed(2), +q.w.toFixed(2)]);
  // 耳の形が絵の上で切れていたり、髪と続いていて山にならないこともあるので、耳の内側(髪の色でも背景でもない所)が、
  // 顔の上の左右に、髪に囲まれてあるかも見る
  const inner = (sg) => {
    const x0 = sg < 0 ? fx0 - 0.9 * fw : fcx + 0.2 * fw, x1 = sg < 0 ? fcx - 0.2 * fw : fx1 + 0.9 * fw, y0 = Math.max(0, fy0 - 1.6 * fh), y1 = fy0 - 0.02 * fh;
    // 耳の内側は赤み・ピンクの色み(髪のつやの明るい所を拾わないように、色みで見る)
    const warm = (i) => { if (!fg[i] || isHair(i)) return false; const [h, sa, v] = hsv(...P(i)); return v > 70 && sa > 0.12 && (h <= 40 || h >= 300); };
    const b0 = blob(x0, y0, x1, y1, (i) => fg[i] && !isHair(i) && V(i) > 70), bw0 = blob(x0, y0, x1, y1, warm);
    const b = b0 && b0.n <= fw * fw * 0.25 ? b0 : bw0;
    if (!b || b.n < fw * fw * 0.006 || b.n > fw * fw * 0.25) return 0;
    let hr = 0, nr = 0; const bw = b.x1 - b.x0 + 1, bh = b.y1 - b.y0 + 1, pad = Math.max(2, Math.round(Math.min(bw, bh) * 0.25));
    for (let y = b.y0 - pad; y <= b.y1 + pad; y++) for (let x = b.x0 - pad; x <= b.x1 + pad; x++) {
      if (x < 0 || y < 0 || x >= W || y >= H || (x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1)) continue;
      if (b === bw0 && (!fg[y * W + x] || (() => { const [, sa, v] = hsv(...P(y * W + x)); return v > 190 && sa < 0.18; })())) continue; // 色みで見つけた内側は、まわりの白い毛・背景を数えない
      nr++; if (isHair(y * W + x)) hr++; }
    // 色み(ピンク)で見つけた内側は、ツヤ・影の髪が髪の色から外れて数えられないので、少しゆるく見る
    return nr ? (hr / nr) * (b === bw0 ? 1.25 : 1) : 0;
  };
  // ヘッドドレス(白いフリルなど): 頭の上から顔の上のはしまでの帯に、髪でない白っぽい所が横に広くある
  { const y0 = cTop >= 0 ? cTop : Math.max(0, fy0 - 0.9 * fh), ids = box(fx0 - 0.3 * fw, y0, fx1 + 0.3 * fw, fy0, (i) => fg[i]), wh = ids.filter((i) => { const [, sa, v] = hsv(...P(i)); return !isHair(i) && v > 200 && sa < 0.15; });
    const xs = new Set(wh.map((i) => i % W)); out.hdress = ids.length > 0 && wh.length > ids.length * 0.12 && xs.size > fw * 0.8; }
  out.earIn = [+inner(-1).toFixed(2), +inner(1).toFixed(2)];
  // 耳の色: 耳のある所の、背景・肌・耳の内側(赤み)・線でない、いちばん多い色。髪の色とほとんど同じなら、髪の色のまま
  const earColor = (sp) => {
    const px = []; for (const q of sp) for (const i of box(q.x0, q.y0, q.x1, Math.min(q.y1, fy0), (i) => fg[i] && !skin[i])) { const c = P(i), [h, sa, v] = hsv(...c); if (v < 30 || (sa > 0.12 && v > 120 && (h <= 18 || h >= 320))) continue; if (bg || R0.hairish(c)) px.push(c); }
    const d = dominant(px); return d && d.n > fw * fw * 0.01 && dist(d.c, hair) > 60 ? d.c : null;
  };
  // 輪郭の山がペアで出ているか、髪と輪郭が続いていても耳の内側の色(髪に囲まれている)が左右にある場合をケモ耳と判定する
  // 顔が取れた絵は、判別器で なし・猫・犬・うさぎ に分ける(R.ear)。取れなかった絵だけ、上の見方で決める
  if (R0) { const E = readEars(img, { cx: (R0.face.x0 + R0.face.x1) / 2, chin: R0.chin, fw: R0.fw }); out.ear = E.id; out.earP = E.p; out.kemo = !!E.id; if (E.id) { const c = earColor(E.spots); if (c) out.earC = hex(soft(c)); } }
  else out.kemo = (earPair || (!out.hdress && out.earIn[0] > 0.45 && out.earIn[1] > 0.45)) && !/^twinhigh$/.test(twin);
  // アホ毛: 頭のてっぺんの近くに、細く(幅がせまく)飛び出した毛
  { const q = peakIn(fcx - 0.3 * fw, fcx + 0.3 * fw, 0.15 * fw); out.ahoge = !!q && q.prom > 0.1 && q.w < 0.1;
    // 絵の上で切れていると山にならないので、頭のいちばん上の何行かに、背景をはさんで細い毛だけが飛び出していないかも見る
    if (!out.ahoge) { const xa = Math.max(0, Math.round(fcx - 0.6 * fw)), xb = Math.min(W - 1, Math.round(fcx + 0.6 * fw));
      let y0 = -1; for (let y = 0; y < fy0 && y0 < 0; y++) for (let x = xa; x <= xb; x++) if (fg[y * W + x]) { y0 = y; break; }
      const [hh0] = hsv(...hair), hairish = (i) => { if (!fg[i]) return false; if (isHair(i)) return true; const [h, sa] = hsv(...P(i)); return hsv(...hair)[1] > 0.2 && sa > 0.2 && Math.min(Math.abs(h - hh0), 360 - Math.abs(h - hh0)) < 30; };
      let hit = 0;
      for (let y = Math.max(0, y0); y0 >= 0 && y < Math.min(fy0, y0 + 0.12 * fh); y++) {
        // 絵の点のつながり。細いつながり(髪の色が 6 割以上。飾りやフリルは数えない)が、背景をはさんで太いつながりの横にある
        const runs = []; let st = -1; for (let x = xa; x <= xb + 1; x++) { const on = x <= xb && fg[y * W + x]; if (on && st < 0) st = x; if (!on && st >= 0) { runs.push([st, x - st]); st = -1; } }
        const sep = (a, b) => { for (let x = a[0] + a[1]; x < b[0]; x++) if (fg[y * W + x]) return false; return true; };
        let ok = false; for (let k = 0; k + 1 < runs.length; k++) { const a = runs[k], b = runs[k + 1], n = Math.min(a[1], b[1]), m = Math.max(a[1], b[1]); const nr = a[1] < b[1] ? a : b; let hc = 0; for (let x = nr[0]; x < nr[0] + nr[1]; x++) hc += hairish(y * W + x);
          if (n < 0.15 * fw && m > n * 2 && sep(a, b) && hc >= nr[1] * 0.6) ok = true; }
        if (ok) hit++; else if (hit) break;
      }
      out.ahoge = hit >= (y0 === 0 ? 1 : Math.max(2, 0.03 * fh)); } } // 絵の上のはしで切れているときは、見えている行が少ない
  if (!bg && st0n <= border.length * 0.3) out.ahoge = false; // 背景が 1 色でも透明でもない絵では、輪郭がぶれて、細い毛とまちがえる
  // ぼさぼさ: 髪の輪郭(上と、顔の横から下)のぎざぎざの量
  const rough = (a) => { let s0 = 0, n = 0; for (let i = 1; i + 1 < a.length; i++) if (a[i - 1] >= 0 && a[i] >= 0 && a[i + 1] >= 0) { s0 += Math.min(Math.abs(a[i - 1] - 2 * a[i] + a[i + 1]), fh * 0.3); n++; } return n ? s0 / n / fh : 0; };
  const side = (sgn) => { const r = []; for (let y = Math.round(fy0); y <= Math.min(H - 1, bot); y++) { let e = -1; if (sgn < 0) { for (let x = Math.max(0, Math.round(fx0 - 1.2 * fw)); x < fx0; x++) if (isHair(y * W + x)) { e = x; break; } } else { for (let x = Math.min(W - 1, Math.round(fx1 + 1.2 * fw)); x > fx1; x--) if (isHair(y * W + x)) { e = x; break; } } r.push(e); } return r; };
  const rg0 = (rough(zone(fcx - 0.7 * fw, fcx - 0.25 * fw)) + rough(zone(fcx + 0.25 * fw, fcx + 0.7 * fw))) / 2, rg1 = (rough(side(-1)) + rough(side(1))) / 2;
  // 頭の上は飾り(フリル・耳)でもぎざぎざになるので、髪の横の輪郭を主に見る
  out.rough = [+rg0.toFixed(3), +rg1.toFixed(3)];
  out.messy = +cl((rg1 * 0.8 + rg0 * 0.2 - 0.06) / 0.1, 0, 1).toFixed(2);
  // ---- ちびか等身大か: 足元まで写っていれば頭身、切れていれば肩の幅(ちびは肩が顔とほぼ同じ幅)
  { let bb = fy1; for (let y = fy1; y < H; y++) { let any = false; for (let x = Math.max(0, Math.round(fx0 - 1.5 * fw)); x <= Math.min(W - 1, Math.round(fx1 + 1.5 * fw)); x += 2) if (fg[y * W + x]) { any = true; break; } if (any) bb = y; }
    const yS = Math.min(H - 1, Math.round(fy1 + 0.45 * fh)); let l = Math.round(fcx), r = Math.round(fcx);
    // 真ん中が絵でなければ(首と体のすき間など)、近くの絵の点から測る
    for (let d = 0; d < fw && !fg[yS * W + l]; d++) { if (fg[yS * W + Math.max(0, Math.round(fcx) - d)]) { l = r = Math.max(0, Math.round(fcx) - d); break; } if (fg[yS * W + Math.min(W - 1, Math.round(fcx) + d)]) { l = r = Math.min(W - 1, Math.round(fcx) + d); break; } }
    while (l > 0 && fg[yS * W + l - 1]) l--; while (r < W - 1 && fg[yS * W + r + 1]) r++;
    const heads = (bb - (cTop >= 0 ? cTop : fy0 - 0.4 * fh)) / headH, shoulder = (r - l + 1) / fw;
    out.heads = +heads.toFixed(2); out.shoulder = +shoulder.toFixed(2);
    out.cut = bb >= H - 2; out.chibi = !out.cut && heads < 3.3; if (opt.chibi != null) out.chibi = !!opt.chibi; } // 体が絵の下で切れている(顔のアップ・バストアップ)ときは、頭身が分からないので等身大にする
  // ---- 髪の色が 1 色か何色か: 髪のいちばん多い色と離れた色が多ければ、2 色目(毛先・インナー)
  { const sx = (s0) => box(s0 < 0 ? fx0 - 1.0 * fw : fx1, fy0, s0 < 0 ? fx0 : fx1 + 1.0 * fw, Math.min(H - 1, bot), (i) => fg[i] && !skin[i] && V(i) > 40);
    const all = [...box(fx0 - 0.5 * fw, fy0 - 0.9 * fh, fx1 + 0.5 * fw, fy0 + 0.3 * fh, (i) => fg[i] && !skin[i] && V(i) > 40), ...sx(-1), ...sx(1)];
    const main = all.filter((i) => dist(P(i), hair) < 58), oth = all.filter((i) => { const c = P(i), [h0, sa] = hsv(...c); return dist(c, hair) > 75 && sa > 0.12 && !isSkin(...c) && !(R0 && (dist(c, R0.sk) < 70 || dist(c, R0.sk.map((v) => v * 0.75)) < 40)); }); // 首や肩の肌(影の所も)は髪の 2 色目にしない
    const d2 = dominant(oth.map(P));
    const hueD = (a, b) => { const [h1, s1] = hsv(...a), [h2, s2] = hsv(...b); if (s1 < 0.15 || s2 < 0.15) return Math.abs(s1 - s2) > 0.25 ? 99 : 0; return Math.min(Math.abs(h1 - h2), 360 - Math.abs(h1 - h2)); };
    if (clear && d2 && d2.n > main.length * 0.18 && hueD(d2.c, hair) > 28) { // 同じ色みの濃い・薄い(影や光)は 1 色
      const yo = oth.filter((i) => dist(P(i), d2.c) < 40), ym = (a) => a.reduce((t, i) => t + ((i / W) | 0), 0) / (a.length || 1);
      out.hairC2 = hex(soft(d2.c)); out.hair2At = ym(yo) > ym(main) + 0.35 * fh ? "tip" : "inner";
      // 2 色目のほうが上にあるときは、頭のてっぺんの色が髪の色で、顔の横の色が毛先の色
      if (ym(yo) < ym(main) - 0.35 * fh && d2.n > main.length * (out.ear ? 0.6 : 0.25)) { const t = out.hairC; out.hairC = out.hairC2; out.hairC2 = t; out.hair2At = "tip"; }
    } }
  // ---- 前髪: 顔の上のはしの高さ(列ごと)がそろっていれば、そろった前髪
  { const ys = []; for (let x = Math.round(fx0 + 0.18 * fw); x <= Math.round(fx1 - 0.18 * fw); x++) { for (let y = Math.max(0, Math.round(fy0 - 0.3 * fh)); y < fy0 + 0.6 * fh && y < H; y++) if (skin[y * W + x]) { ys.push(y); break; } }
    if (ys.length > 4) {
      const m = ys.reduce((a, b) => a + b, 0) / ys.length, sd = Math.sqrt(ys.reduce((a, b) => a + (b - m) ** 2, 0) / ys.length) / fh; out.bangSd = +sd.toFixed(3); out.bangs = sd < 0.05 ? "even" : "uneven";
      // センター分け: 真ん中の列だけ、肌が上の方から見える(前髪が左右に分かれている)
      const n5 = Math.max(1, Math.round(ys.length * 0.2)), mid = ys.slice((ys.length - n5) >> 1, ((ys.length - n5) >> 1) + n5), sideM = [...ys.slice(0, n5), ...ys.slice(-n5)];
      const av = (a) => a.reduce((x, y) => x + y, 0) / a.length;
      out.midQ = +((av(sideM) - av(mid)) / fh).toFixed(2); 
      // 真ん中で分けた前髪は、いちばん高い所が顔の真ん中にあり、左右の高さもそろう(首をかしげた絵の、片側のすき間と分ける)
      const hi = ys.indexOf(Math.min(...ys)) / (ys.length - 1), lr = Math.abs(av(ys.slice(0, n5 * 2)) - av(ys.slice(-n5 * 2))) / fh; out.midAt = [+hi.toFixed(2), +lr.toFixed(2)];
      if (out.midQ > 0.18 && Math.abs(hi - 0.5) < 0.16 && lr < 0.16) out.bangS = "center";
      else if (out.bangs === "even") {
        // 姫カット: 顔のすぐ横の毛束が、あごの高さで終わり、その外の髪はもっと下まで続く
        const lockBot = (x0, x1) => { let b = -1; for (let x = Math.max(0, Math.round(x0)); x <= Math.min(W - 1, Math.round(x1)); x++) { let y = Math.round(fy0); while (y < H - 1 && isHair(y * W + x)) y++; b = Math.max(b, y); } return b; };
        const lb = (lockBot(fx0 - 0.18 * fw, fx0 - 0.02 * fw) + lockBot(fx1 + 0.02 * fw, fx1 + 0.18 * fw)) / 2;
        out.lockBot = +((lb - fy1) / fh).toFixed(2);
        out.bangS = Math.abs(lb - fy1) < 0.3 * fh && len === "long" && bot > fy1 + 0.8 * fh ? "hime" : "blunt";
      }
    } }
  // ---- 目・眉・口: 顔の中の、肌でも髪でもないかたまり
  const notFace = (i) => fg[i] && !skin[i] && !(dist(P(i), hair) < 50 && V(i) > 60);
  const eyeOf = (sgn) => blob(sgn < 0 ? fx0 + 0.04 * fw : fcx + 0.04 * fw, fy0, sgn < 0 ? fcx - 0.04 * fw : fx1 - 0.04 * fw, fy0 + 0.72 * fh, notFace);
  const eyes = [eyeOf(-1), eyeOf(1)].filter((e) => e && e.n > fw * fw * 0.004);
  if (eyes.length) {
    let rt = 0, sl = 0, bA = 0, nb = 0, irR = 0, irN = 0;
    for (const e of eyes) {
      const ew = e.x1 - e.x0 + 1, eh = e.y1 - e.y0 + 1, inner = (e.x0 + e.x1) / 2 < fcx ? 1 : -1; // 絵の左の目は、右はしが内側
      // 目の開き: 枠の高さだと、目にかかった前髪の筋やまつ毛の先まで入るので、真ん中あたりの列ごとの高さの、まん中の値で見る
      const colH = []; { const cols = new Map(); for (const j of e.px) { const x = j % W, y = (j / W) | 0; if (x < e.x0 + ew * 0.25 || x > e.x1 - ew * 0.25) continue; const c = cols.get(x); if (c) { c[0] = Math.min(c[0], y); c[1] = Math.max(c[1], y); } else cols.set(x, [y, y]); } for (const [a, b] of cols.values()) colH.push(b - a + 1); colH.sort((a, b) => a - b); }
      rt += (colH.length ? colH[colH.length >> 1] : eh) / ew;
      // 瞳(色の濃い所)の縦横: アニメの瞳は縦長なので、上まぶたで上が切れて横長に近いほど、細い(眠そうな)目
      { let ix0 = 1e9, ix1 = -1, iy0 = 1e9, iy1 = -1; for (let y = e.y0; y <= e.y1; y++) for (let x = e.x0; x <= e.x1; x++) { const i = y * W + x; if (!fg[i] || skin[i]) continue; const [, sa, v] = hsv(...P(i)); if (sa < 0.3 || v < 50) continue; ix0 = Math.min(ix0, x); ix1 = Math.max(ix1, x); iy0 = Math.min(iy0, y); iy1 = Math.max(iy1, y); }
        if (ix1 > ix0) { irR += (iy1 - iy0 + 1) / (ix1 - ix0 + 1); irN++; } }
      // 目じりと目がしら: はしの列の、上と下のふちのまん中の高さ。目頭より目尻が高ければつり目
      const cy = (xa, xb) => { const ys = e.px.filter((j) => { const x = j % W; return x >= xa && x <= xb; }).map((j) => (j / W) | 0); return ys.length ? (Math.max(...ys) + Math.min(...ys)) / 2 : null; };
      const k = Math.max(1, Math.round(ew * 0.06)), yl = cy(e.x0, e.x0 + k), yr = cy(e.x1 - k, e.x1), yIn = inner > 0 ? yr : yl, yOut = inner > 0 ? yl : yr;
      if (yIn != null && yOut != null) sl += (yOut - yIn) / ew;
      // 眉: 目の上の、上下を肌にはさまれた細い線
      const bx0 = Math.max(0, e.x0 - ew * 0.15), bx1 = Math.min(W - 1, e.x1 + ew * 0.15), by0 = Math.max(0, e.y0 - eh * 1.1 - fh * 0.05), by1 = e.y0 - 2, pts = [];
      for (let y = Math.round(by0); y <= by1; y++) for (let x = Math.round(bx0); x <= Math.round(bx1); x++) {
        const i = y * W + x; if (!fg[i] || skin[i] || V(i) > 200) continue;
        let up = false, dn = false; for (let d = 1; d <= Math.max(3, fh * 0.06); d++) { if (y - d >= 0 && skin[(y - d) * W + x]) up = true; if (y + d < H && skin[(y + d) * W + x]) dn = true; }
        if (up && dn) pts.push([x, y]);
      }
      if (pts.length > ew * 0.4) {
        const mx = pts.reduce((a, q) => a + q[0], 0) / pts.length, my = pts.reduce((a, q) => a + q[1], 0) / pts.length;
        let sxy = 0, sxx = 0; for (const [x, y] of pts) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; }
        const b = sxx ? sxy / sxx : 0; bA += b * -inner; nb++; // 外へ行くほど下がる(プラス)= 困り眉
      }
    }
    rt /= eyes.length; sl /= eyes.length;
    out.eyeRatio = +rt.toFixed(2); out.eyeH = +cl((rt - 0.85) * 0.6, -0.3, 0.45).toFixed(2);
    // 絵(縦長の目の描き方)では、目の枠の縦横ではなく瞳で見る: 開いた目の瞳は縦長。上まぶたがかぶって瞳の上が切れていれば細い目
    if (rt > 0.9 && irN) out.eyeH = +cl((irR / irN - 1.6) * 0.8, -0.3, 0.3).toFixed(2); out.eyeT = +cl(sl * 1.5, -0.35, 0.35).toFixed(2);
    if (nb) out.brow = +cl((bA / nb) * 2.5, -1, 1).toFixed(2);
  }
  // 口: 顔の下の方の、肌でないかたまりの高さ
  // (頬の赤み=明るいピンクは外す。口の中は暗い色か濃い赤)
  { const m = blob(fcx - 0.16 * fw, fy0 + 0.6 * fh, fcx + 0.16 * fw, fy1 - 0.02 * fh, (i) => { if (!fg[i] || skin[i]) return false; const [h0, sa, v] = hsv(...P(i)); return v < 150 || (sa > 0.45 && v < 215); });
    const hh = m ? (m.y1 - m.y0 + 1) / fh : 0; out.mouthH = +hh.toFixed(3); out.mouth = +cl((hh - 0.035) * 9, 0, 1).toFixed(2); }
  // ---- 服の色: 顔より下で、肌・髪・線でない色。胸のあたり(上)と、その下(下)
  // (髪と同じような色の服もあるので、髪の色は体の横(髪が垂れる所)だけ外す。影になった肌も外す)
  { const skinish = (c) => { const [h0, sa, v] = hsv(...c); return (h0 <= 45 || h0 >= 350) && sa > 0.08 && sa < 0.6 && v > 90 && c[0] >= c[1] && c[1] >= c[2] * 0.9; };
    const ok = (i) => { if (!fg[i] || skin[i] || V(i) <= 28) return false; const x = i % W; if (isHair(i) && Math.abs(x - fcx) > 0.55 * fw) return false; return !skinish(P(i)); };
    // 胸のあたりと、その下(スカート・ズボン)の高さ: ちびは体が短い
    const [u0, u1, l0, l1] = out.chibi ? [0.2, 1.0, 1.1, 1.9] : [0.7, 2.6, 3.2, 5.2];
    const up = box(fx0 - 0.6 * fw, fy1 + u0 * fh, fx1 + 0.6 * fw, fy1 + u1 * fh, ok).map(P), lo = box(fx0 - 1.0 * fw, fy1 + l0 * fh, fx1 + 1.0 * fw, fy1 + l1 * fh, ok).map(P);
    const c1 = dominant(up), c2l = dominant(lo);
    let c2 = c2l && c2l.n > 30 ? c2l : null;
    if (c1 && (!c2 || dist(c2.c, c1.c) < 50)) { const d2 = dominant(up.filter((c) => dist(c, c1.c) > 60)); c2 = d2 && d2.n > c1.n * 0.15 ? d2 : c2; }
    if (c1 && c1.n > 30) out.cloth = [hex(c1.c), ...(c2 && dist(c2.c, c1.c) > 40 ? [hex(c2.c)] : [])];
    // パーカー: 上の服と同じ色が、頭の上・横(かぶったフード)か、首の後ろから両肩にかけて厚く(下ろしたフード)広がっている
    if (c1 && c1.n > 30) {
      const same = (i) => fg[i] && !skin[i] && dist(P(i), c1.c) < 45 && !isHair(i);
      const frac = (x0, y0, x1, y1) => { let n = 0, k = 0; for (let y = Math.max(0, Math.round(y0)); y <= Math.min(H - 1, Math.round(y1)); y++) for (let x = Math.max(0, Math.round(x0)); x <= Math.min(W - 1, Math.round(x1)); x++) { const i = y * W + x; if (!fg[i]) continue; k++; if (same(i)) n++; } return k > 20 ? n / k : 0; };
      const up = frac(fx0 - 0.15 * fw, fy0 - 0.45 * fh, fx1 + 0.15 * fw, fy0 - 0.05 * fh), sideL = frac(fx0 - 0.45 * fw, fy0 + 0.2 * fh, fx0 - 0.08 * fw, fy1), sideR = frac(fx1 + 0.08 * fw, fy0 + 0.2 * fh, fx1 + 0.45 * fw, fy1);
      const neckL = frac(fx0 - 0.4 * fw, fy1 + 0.02 * fh, fcx - 0.22 * fw, fy1 + 0.35 * fh), neckR = frac(fcx + 0.22 * fw, fy1 + 0.02 * fh, fx1 + 0.4 * fw, fy1 + 0.35 * fh);
      // 下ろしたフード: 首の横〜肩に、服の色(暗い服は影で色がぶれるので広め、裏地の2色目も)が厚く盛り上がる。髪の所は数えない
      const c2c = c2 && dist(c2.c, c1.c) > 40 ? c2.c : null, dk = hsv(...c1.c)[2] < 90;
      const same2 = (i) => !skin[i] && (dist(P(i), c1.c) < (dk ? 70 : 45) || (c2c && dist(P(i), c2c) < 40));
      const frac2 = (x0, y0, x1, y1) => { let n = 0, k = 0; for (let y = Math.max(0, Math.round(y0)); y <= Math.min(H - 1, Math.round(y1)); y++) for (let x = Math.max(0, Math.round(x0)); x <= Math.min(W - 1, Math.round(x1)); x++) { const i = y * W + x; if (!fg[i] || isHair(i)) continue; k++; if (same2(i)) n++; } return k > 20 ? n / k : 0; };
      const shL = frac2(fx0 - 0.5 * fw, fy1 + 0.1 * fh, fx0 + 0.05 * fw, fy1 + 0.45 * fh), shR = frac2(fx1 - 0.05 * fw, fy1 + 0.1 * fh, fx1 + 0.5 * fw, fy1 + 0.45 * fh);
      out.hoodUp = up > 0.35 && Math.min(sideL, sideR) > 0.3;
      out.hood = out.hoodUp || (Math.min(neckL, neckR) > 0.3 && neckL + neckR > 0.75) || (!out.chibi && Math.max(shL, shR) > 0.6); // ちびは首が短く、肩の服がこの高さに来るので外す
    } }
  if (eR) { const wk = wink(er.n, el.n); out.eyeC = hex(wk > 0 ? eL : eR); if (!wk && er.n > 3 && el.n > 3 && oddEye(eR, eL)) out.eyeCL = hex(eL); }
  return out;
}
// 瞳の色を、元の絵から顔の所だけを大きく切り出して読み直す(縮めた絵では瞳が数ピクセルしかなく、色が合わない)
// img: 顔の上 3/4 を切り出した ImageData。hair: 髪の色
// 左右の瞳が違う色か(オッドアイ): 色の差が大きい、または、どちらも色があって色相が 35 度以上ちがう
// 片目つぶり: 瞳の色の点が、片方の目にだけほとんど無い。1 = 絵の左の目をつぶっている、-1 = 右、0 = 両目とも開いている
const wink = (a, b) => (a < b * 0.4 ? 1 : b < a * 0.4 ? -1 : 0);
function oddEye(a, b) {
  if (dist(a, b) > 70) return true;
  const [h1, s1, v1] = hsv(...a), [h2, s2, v2] = hsv(...b), dh = Math.min(Math.abs(h1 - h2), 360 - Math.abs(h1 - h2));
  return s1 > 0.2 && s2 > 0.2 && v1 > 50 && v2 > 50 && dh > 35;
}
// チョーカー(首輪): 元の絵から、あごの下の首を大きく切り出して読む(縮めた絵では首が数ピクセルしかない)
// img: 顔の下半分〜首を切り出した ImageData。cy: 切り出しの中での、あごの高さ(0〜1)。fh: 顔の高さ(ピクセル)
export function analyzeNeck(img, cy, fh) {
  const { width: W, height: H, data } = img, P = (i) => [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]];
  const x0 = Math.round(W * 0.4), x1 = Math.round(W * 0.6), rows = [];
  for (let y = 0; y < H; y++) {
    let sk = 0, k = 0;
    for (let x = x0; x <= x1; x++) { const i = y * W + x; if (data[i * 4 + 3] < 128) continue; k++; const [h, sa, v] = hsv(...P(i)); if ((h <= 50 || h >= 335) && sa > 0.06 && sa < 0.8 && v > 70) sk++; } // 影になった首も肌の色みとして数える
    rows.push(k ? sk / k : 0);
  }
  // あごより下で、上も下も肌にはさまれた、肌でない横の帯(あごの線より厚く、服のえりより上)
  const y0 = Math.round(H * cy + fh * 0.05);
  for (let a = Math.max(1, y0); a < H; a++) {
    // 首輪のふちは影でぼけるので、少し上(顔の高さの 8%)までに肌があればよい
    let above = 0; for (let y = Math.max(0, a - Math.round(fh * 0.08) - 1); y < a; y++) above = Math.max(above, rows[y]);
    if (rows[a] > 0.4 || above < 0.6) continue;
    let b = a; while (b + 1 < H && rows[b + 1] <= 0.4) b++;
    const th = (b - a + 1) / fh;
    let below = 0; for (let y = b + 1; y < Math.min(H, b + 1 + fh * 0.1 + 2); y++) below = Math.max(below, rows[y]);
    if (th >= 0.03 && th <= 0.2 && below >= 0.6) return true;
    if (th > 0.2) return false; // 服が始まった
    a = b;
  }
  return false;
}
export function analyzeEyes(img, hair, skin = null) {
  const { width: W, height: H, data } = img, P = (i) => [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]];
  const side = (s) => {
    const x0 = Math.round(s < 0 ? W * 0.06 : W * 0.52), x1 = Math.round(s < 0 ? W * 0.48 : W * 0.94), px = [], wt = [];
    for (let y = Math.round(H * 0.15); y < H; y++) for (let x = x0; x < x1; x++) {
      const i = y * W + x, c = P(i), [h, sa, v] = hsv(...c);
      if (data[i * 4 + 3] < 128 || isSkin(...c)) continue;
      if (v < 45 || (v > 205 && sa < 0.18)) continue; // 線・瞳孔・白目・光
      if (dist(c, hair) < 62) continue; // 前髪
      if ((h <= 25 || h >= 340) && v > 190 && sa < 0.5) continue; // 頬の赤み
      px.push(c); wt.push(0.15 + sa * (v < 235 ? 1 : 0.4)); // 鮮やかな所を重く。白に近い光の所は軽く
    }
    // いちばん多い色と同じ色み(色相 ±30 度)の所をまとめて平均する(上が暗く下が明るい瞳のグラデーションの、真ん中あたりの色になる)
    const d = dominant(px, wt);
    if (!d) return { d, n: px.length };
    const h0 = hsv(...d.c)[0], sum = [0, 0, 0];
    let n = 0;
    // 同じ色みで、ある程度鮮やかな所を、鮮やかさ×明るさの順に並べ、上の方(4.5〜8 割)を平均する(ふちの暗い所や線に引っぱられない)
    const cand = px.filter((c) => { const [h, sa] = hsv(...c), dh = Math.min(Math.abs(h - h0), 360 - Math.abs(h - h0)); return dh < 30 && sa > 0.25; }).sort((a, b) => { const p = hsv(...a), q = hsv(...b); return p[1] * p[2] - q[1] * q[2]; });
    if (cand.length >= 8) { const m = cand.slice(Math.round(cand.length * 0.45), Math.round(cand.length * 0.8)); m.forEach((c) => { sum[0] += c[0]; sum[1] += c[1]; sum[2] += c[2]; }); n = m.length; }
    return { d: n ? { c: sum.map((v) => v / n), n } : d, n: px.length, k: cand.length };
  };
  const r = side(-1), l = side(1), eR = r.d?.c || l.d?.c, eL = l.d?.c || r.d?.c;
  if (!eR || r.n + l.n < 30) return null;
  // 閉じた目・前髪に隠れた目は、肌・髪・線の間の色しか読めない(瞳の色ではない)。もう片方がはっきりした色なら、そちらを瞳の色にする
  const line = (c, a, b) => { const d = a.map((v, i) => b[i] - v), t = Math.max(0, Math.min(1, d.reduce((q, v, i) => q + v * (c[i] - a[i]), 0) / (d.reduce((q, v) => q + v * v, 0) || 1))); return dist(c, a.map((v, i) => v + d[i] * t)); }, dull = (c) => !!skin && Math.min(line(c, skin, hair), line(c, hair, [30, 22, 22]), line(c, skin, [30, 22, 22])) < 46;
  const dr = r.d && dull(eR), dl = l.d && dull(eL), wk = dr !== dl && dist(eR, eL) > 45 ? (dr ? 1 : -1) : wink(r.k ?? 0, l.k ?? 0); // 片目をつぶった絵を、左右で色のちがう目にしない
  return { eyeC: hex(wk > 0 ? eL : eR), eyeCL: !wk && r.n > 15 && l.n > 15 && oddEye(eR, eL) ? hex(eL) : undefined };
}

// 測った値を、人物の調整の値にする
function finish(R) {
  R.eyeH = undefined; if (R.eyeH0) R.eyeH = cl2((R.eyeH0 - 0.5) * 0.9, -0.12, 0.2);
  R.shape = balance(R); R.messy = R.messy || 0; R.hood = !!R.hood; R.look = true; return R;
}
// 顔と体のバランス。両目の間を 1 とした、等身大の人物(標準のモデル)の値: あご 1.07・顔の幅 1.7・目の高さ 0.53・頭の高さ 3.45・肩 3.2 との差を、調整の値にする
function balance(R) {
  const t = cl2((1.07 - R.chin) / 0.22, 0, 1), o = { round: cl2(0.2 * t, 0, 0.2), headY: 1, /* 頭を縦に縮めると、目も顔もつぶれて見えるので、縮めない */ eyeY: cl2(-0.2 * t, -0.2, 0), head: cl2(1 + 0.06 * t, 1, 1.1), eyeX: cl2(0.3 * t, 0, 0.3), hairH: R.hat || !R.headH ? 1 - 0.1 * t : cl2(1 - (3.45 - R.headH) * 0.16, 0.86, 1), eye: cl2(((R.eyeH0 || 0.53) / R.fw / 0.312 - 1) * 0.9, 0, 0.22) };
  // 肩の幅を頭の高さと比べる。マントやポーズで広く見える絵(3.9 より上)は使わない
  let q = 1 - 0.12 * t; /* 肩が測れない絵は、顔の幼さ(あごの短さ)で決める */ if (R.shoulder > 1.2 && R.shoulder < 3.9) q = R.hat ? R.shoulder / 3.2 : R.shoulder / R.headH / 1.05; if (!R.cut && R.heads > 3) q = R.heads / 6.2; o.build = q = cl2(q, 0.8, 1.25); return o;
}
// 体つき: build が 1 より大きいほど、頭が小さく手足が長い
export function bodyOf(R) {
  const q = R.build === "tall" ? 1.2 : R.build === "small" ? 0.85 : R.build === "average" ? Math.max(0.95, Math.min(1.05, R.shape.build)) : R.shape.build, k = q - 1;
  return { head: +(R.shape.head * (1 - k * 0.3)).toFixed(3), headY: R.shape.headY, round: R.shape.round, legLen: +(1 + k * 0.35).toFixed(3), armLen: +(1 + k * 0.15).toFixed(3), torso: +(1 + k * 0.1).toFixed(3), shoulder: +(1 + k * 0.25).toFixed(3), ...(R.bust ? { bust: { flat: 0.6, small: 0.85, medium: 1.1, large: 1.5 }[R.bust] } : {}) }; // 胸: 絵ではっきり見えたときだけ。見えないときは、元のモデルのまま
}
const cl2 = (v, a, b) => +Math.max(a, Math.min(b, v)).toFixed(2);
// 色の名前(画像認識の答え)と、実際の色の対応
const NAMED = { black: "#26242a", "dark brown": "#4a3028", brown: "#7a5238", "light brown": "#b08a68", blonde: "#ecd487", orange: "#ec8a3c", red: "#c02c30", pink: "#f5a3ba", purple: "#9068c8", violet: "#9068c8", navy: "#2a3e7c", blue: "#3f7fe0", "light blue": "#8cc4e4", aqua: "#5cd0d8", green: "#5cae68", white: "#f1eff4", silver: "#d2d0d8", gray: "#96949c", grey: "#96949c", "gray brown": "#a4968e", yellow: "#f0d040", gold: "#e0b848", beige: "#e4d2b8", teal: "#2f8f94" };
const rgbOf = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), gapOf2 = (h, n) => { const a = lab(rgbOf(h)), b = lab(rgbOf(NAMED[n])); return Math.hypot((a[0] - b[0]) * 0.7, a[1] - b[1], a[2] - b[2]); };
// 2 つの色の、見た目の差
export const hexGap = (a, b) => { const p = lab(rgbOf(a)), q = lab(rgbOf(b)); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
// 画像認識の答え A を、絵から測った R に重ねる。形や種類は A、色と長さは絵の画素から測った物を使う
export function mergeTags(R, A) {
  const o = { ...R }, g = R.dbg || {}, areas = (g.ear || []).filter(Boolean).reduce((a, e) => a + e[0], 0);
  // 耳: 塗り分けで広く見えているのに「無い」と答えたときは、見えているほうを信じる
  if (A.ear) { const up = /^(cat|fox)ears$/, rb = /^(lop|bunny)ears$/; if (!(up.test(A.ear) && up.test(R.ear)) && !(rb.test(A.ear) && rb.test(R.ear))) o.ear = A.ear; /* 猫と狐・立ち耳と垂れ耳の違いは、形を測ったほうを使う */ o.kemo = true; } else if (A.ear === "" && areas < 0.9) { o.ear = ""; o.kemo = false; delete o.earC; }
  // 帽子・カチューシャ
  if (A.headwear !== undefined) { const w = A.headwear, c = o.hat?.c || (A.hatN && NAMED[A.hatN]) || "#f2efe8"; if (w === "hdress" || w === "band") { o.hdress = w === "hdress"; o.band = true; o.bandC ||= (A.hatN && NAMED[A.hatN]) || "#f6f4f2"; if (!(g.hatA > 1.2)) delete o.hat; } else if (w) o.hat = { ...(o.hat || {}), id: w, c }; else if (!(g.hatA > 1.2)) { delete o.hat; if (!(g.band > 0.3)) { o.hdress = false; o.band = false; } } }
  for (const k of ["bangS", "ahoge", "hood"]) if (A[k] !== undefined && !(k === "bangS" && /^(hide|veil)/.test(R.bangS || ""))) o[k] = A[k]; // 片目隠れは、目を探した結果のほうを使う
  if (A.twin !== undefined) o.twin = A.twin && R.twin ? R.twin : A.twin;
  // 肩の前へ垂れた横の髪を、毛先の近くで結んでいるとき: 髪全体を結ぶ二つ結びとは分ける
  if (A.locks?.k) { o.sideTie = A.locks.k; if (NAMED[A.locks.c]) o.sideTieC = NAMED[A.locks.c]; if (/^(twin|twinhigh|braids|pig)$/.test(o.twin)) o.twin = ""; /* 結んだ横の髪を、二つ結びや三つ編みと答えることがある */ }
  // 低い位置の二つ結び: 髪の輪郭の形と、首の横の結び目の答えの、両方がそろったとき。毛先は肩より下まである
  if (!o.sideTie && !o.twin && R.lowTwin && (A.knots?.length !== 2 || A.knots.every(Boolean))) { o.twin = "pig"; o.low = true; if (A.knotN && NAMED[A.knotN]) o.tieC = NAMED[A.knotN]; }
  // 長さ: 毛先が絵の中に見えていれば測った長さ、切れていれば答えのほう
  if (A.len && (R.cutHair || !R.len)) o.len = A.len; else if (A.len === "long" && R.len === "short") o.len = "bob"; else if (A.len === "short" && R.len === "long" && R.hairLen < 1.6) o.len = "bob";
  // 髪の長さ専用の答えが「肩より長い」ときは、画素の計測(寝ている姿勢や水・小物で途中で切れる)より優先する
  if (A.lenTo) { o.len = "long"; o.ownLong = true; }
  if (o.low) o.len = "long";
  if (A.texture) { o.wave = A.texture === "wavy" && o.len === "long"; if (A.texture === "messy") o.messy = Math.max(o.messy || 0, 0.45); }
  // 毛先の向き: 「はっきりしない」なら、形を測ったほうを使う
  if (A.curl && A.curl !== "maybe") o.curl = A.curl === "none" ? "" : A.curl;
  // 髪の色: 答えた色の名前と、測った色がかけ離れているときだけ、名前に近い 2 番目以降の色に替える
  if (A.hairN && gapOf2(o.hairC, A.hairN) > 46) { const q = (g.hair || []).filter((h) => h[1] > 0.06).sort((a, b) => gapOf2(a[0], A.hairN) - gapOf2(b[0], A.hairN))[0]; if (q && gapOf2(q[0], A.hairN) < 34) o.hairC = q[0]; }
  if (A.hair2N && A.hair2At && !o.hairC2) { const q = [...(g.low || []), ...(g.hair || [])].filter((h) => h[1] > 0.04).sort((a, b) => gapOf2(a[0], A.hair2N) - gapOf2(b[0], A.hair2N))[0]; if (q && gapOf2(q[0], A.hair2N) < 34 && q[0] !== o.hairC) { o.hairC2 = q[0]; o.hair2At = A.hair2At === "tips" ? "tip" : "inner"; } }
  if (A.neck !== undefined) { o.choker = !!A.neck; o.bell = A.neck === "chokerbell"; }
  if (A.neck && !o.chokerC && R.neckC) o.chokerC = R.neckC;
  if (A.heart) { o.ahoge = true; o.ahogeK = "heart"; }
  if (A.ornament !== undefined) { if (!A.ornament) delete o.pin; else o.pin = { side: "R", v: -0.7, ...(o.pin || {}), kind: A.ornament }; }
  // 左右を分けて聞いた飾り: 絵の中で見つかった飾りの種類を、その側の答えにする。両側ともリボンと答えて、絵の中で見つからないときは、左右に付ける
  if (A.sides) { const kd = (p) => A.sides[p.side === "R" ? 0 : 1]; for (const p of [o.pin, o.pin2, ...(o.pins || [])]) if (p && kd(p)) { p.kind = kd(p); if (p.kind === "ribbon" && p.cs) { const h = lab(rgbOf(o.hairC)), c = p.cs.find((x) => { const l = lab(rgbOf(x)); return Math.hypot(l[0] - h[0], l[1] - h[1], l[2] - h[2]) > 32; }); if (c) p.c = c; } /* リボンの色は、髪とはっきり違う色のうち、いちばん広い色 */ } if (A.rib) { const L = [o.pin, o.pin2, ...(o.pins || [])].filter((p) => p?.c2 && A.rib[p.side === "R" ? 0 : 1]); if (L[0]) o.pins = [...(o.pins || []), { ...L[0], c: L[0].c2, kind: "ribbon", u: L[0].u * 1.05, v: L[0].v - 0.35 }]; } if (!o.pin && !o.hat && A.sides[0] === "ribbon" && A.sides[1] === "ribbon") { const c = o.earC || o.bandC || "#f3a9c0"; o.pin = { kind: "ribbon", side: "R", u: -1.15, v: -1.35, c }; o.pin2 = { kind: "ribbon", side: "L", u: 1.15, v: -1.35, c }; } }
  if (A.rings) o.twin = "rings";
  // 前髪の色の違う束: はっきり答えたときだけ、答えに合わせる。色は絵の画素の色のうち、答えた名前に近い物を使う
  if (A.bangLock === false) delete o.hairSk;
  else if (A.bangLock) { const n = A.bangLockN, near = (h) => NAMED[n] && gapOf2(h, n) < 40, c = o.hairSk && near(o.hairSk.c) ? o.hairSk.c : [...(g.hair || []), ...(g.low || [])].filter((h) => h[1] > 0.02 && near(h[0])).sort((a, b) => gapOf2(a[0], n) - gapOf2(b[0], n))[0]?.[0]; if (c && hexGap(c, o.hairC) > 25) o.hairSk = { s: "", u: 0.1, w: 0.45, ...(o.hairSk || {}), c, ...(A.bangPart != null ? { s: A.bangPart } : {}) }; }
  if (A.ahogeShape && o.ahoge) o.ahogeK = A.ahogeShape === "circle" ? "" : A.ahogeShape;
  if (A.ahogeTip && o.ahoge && o.ahogeK !== "heart") { if (A.ahogeTip === "left") o.ahogeFx = true; else delete o.ahogeFx; }
  if (/^(flat|small|medium|large)$/.test(A.bust || "") && !R.chibi) o.bust = A.bust; // 見えない・はっきりしないときは入らない
  if (A.mouth) o.mouth = A.mouth === "open" ? Math.max(o.mouth || 0, 0.5) : 0;
  if (A.body) { if (A.body === "chibi") { if (R.chibi || !(R.shoulder > 2.4)) o.chibi = true; } else if (!R.chibi) o.chibi = false; o.build = A.body; }
  return o;
}
// 頭のまわりだけを、まっすぐに起こして大きく切り出す(画像認識に渡す)
export function headCrop(bmp, R, size = 640) {
  if (!R?.eyes) return null; const cv = document.createElement("canvas"); cv.width = cv.height = size; const x = cv.getContext("2d"), w = bmp.width, h = bmp.height, mx = ((R.eyes[0][0] + R.eyes[1][0]) / 2) * w, my = ((R.eyes[0][1] + R.eyes[1][1]) / 2) * h, d = R.d * Math.max(w, h), k = size / (5.6 * d), a = (R.tilt * Math.PI) / 180;
  x.fillStyle = "#fff"; x.fillRect(0, 0, size, size); x.imageSmoothingQuality = "high"; x.translate(size / 2, size / 2 + 0.4 * d * k); x.rotate(-a); x.scale(k, k); x.drawImage(bmp, -mx, -my); return cv;
}

// File や Blob を読んで解析する(長い辺を 400px に縮める)
export async function analyzeFile(file, opt = {}) {
  const bmp = await createImageBitmap(file), k = Math.min(1, 400 / Math.max(bmp.width, bmp.height));
  const cv = document.createElement("canvas");
  // 部位の塗り分けで読む。両目が見つからない絵だけ、下の色と形の読み取りにする
  { const z = Math.min(1, 1400 / Math.max(bmp.width, bmp.height)); cv.width = Math.max(1, Math.round(bmp.width * z)); cv.height = Math.max(1, Math.round(bmp.height * z)); const c = cv.getContext("2d", { willReadFrequently: true }); c.imageSmoothingQuality = "high"; c.drawImage(bmp, 0, 0, cv.width, cv.height);
    let R = null; try { R = look(c.getImageData(0, 0, cv.width, cv.height), opt); } catch (e) { console.warn("[CCA 3D] look", e); }
    if (R) { bmp.close?.(); return finish(R); } }
  cv.width = Math.max(1, Math.round(bmp.width * k)); cv.height = Math.max(1, Math.round(bmp.height * k));
  const cx = cv.getContext("2d", { willReadFrequently: true });
  cx.drawImage(bmp, 0, 0, cv.width, cv.height);
  const R = analyzeChar(cx.getImageData(0, 0, cv.width, cv.height), opt);
  // 顔の上 3/4 を、元の大きさから幅 360px 程度に切り出して、瞳の色を読み直す
  if (!R.err && R.face) {
    try {
      const [fx, fy, fw, fh] = R.face, sx = fx * bmp.width, sy = fy * bmp.height, sw = fw * bmp.width, sh = fh * bmp.height * 0.75;
      const z = 360 / sw, c2 = document.createElement("canvas");
      c2.width = 360; c2.height = Math.max(1, Math.round(sh * z));
      const x2 = c2.getContext("2d", { willReadFrequently: true });
      x2.imageSmoothingQuality = "high";
      x2.drawImage(bmp, sx, sy, sw, sh, 0, 0, c2.width, c2.height);
      const E = analyzeEyes(x2.getImageData(0, 0, c2.width, c2.height), R.hairRGB, R.skinRGB);
      if (E) { R.eyeC = E.eyeC; if (E.eyeCL) R.eyeCL = E.eyeCL; else delete R.eyeCL; }
    } catch (e) { console.warn("[CCA 3D] eyes", e); }
    try {
      const [fx, fy, fw, fh] = R.face, sw = fw * bmp.width * 1.2, sx = fx * bmp.width - fw * bmp.width * 0.1, sy = (fy + fh * 0.5) * bmp.height, sh = fh * bmp.height * 1.3;
      const z = 240 / sw, c3 = document.createElement("canvas");
      c3.width = 240; c3.height = Math.max(1, Math.round(Math.min(sh, bmp.height - sy) * z));
      const x3 = c3.getContext("2d", { willReadFrequently: true });
      x3.imageSmoothingQuality = "high";
      x3.drawImage(bmp, sx, sy, sw, c3.height / z, 0, 0, c3.width, c3.height);
      R.choker = analyzeNeck(x3.getImageData(0, 0, c3.width, c3.height), (fh * 0.5 * bmp.height * z) / c3.height, fh * bmp.height * z);
    } catch (e) { console.warn("[CCA 3D] neck", e); }
  }
  bmp.close?.();
  return R;
}

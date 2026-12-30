// っぽい子3D: 背景がごちゃごちゃした絵でも、顔・髪の色・ケモ耳・瞳を見つける。cca_3d_img2doll.js から呼びます。
//  1. 顔: 肌色のまとまりのうち、中に目(暗い線と濃い色)があり、まわりに髪がある所
//  2. 髪: 顔のすぐ上と横で、肌に接している色(白いヘッドドレスは、肌との間に髪があるので選ばれない)
//  3. ケモ耳: 顔のまわりを 64×64 に切り出して、小さな判別器(cca_3d_ears.js)で なし・猫・犬・うさぎ に分ける
const TOP = 0.6, hyp = Math.hypot, cl = (v, a, b) => Math.max(a, Math.min(b, v));
const hsv = (r, g, b) => { const v = Math.max(r, g, b), d = v - Math.min(r, g, b); let h = 0; if (d) h = v === r ? ((g - b) / d) % 6 : v === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; return [h < 0 ? h + 360 : h, v ? d / v : 0, v]; };
const dist = (a, b) => hyp(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const skinLike = (r, g, b) => { const [h, s, v] = hsv(r, g, b); return v > 150 && s > 0.05 && s < 0.42 && (h <= 38 || h >= 345) && r >= g && r - b > 10 && !(s > 0.3 && v < 200); };

// 色の種類(多い順)。px: [r, g, b, 重み]
function palette(px, n = 5, lim = 34) { const P = []; for (const [r, g, b, w] of px) { let q = null, d = lim; for (const p of P) { const e = dist(p.c, [r, g, b]); if (e < d) { d = e; q = p; } } if (q) { q.n += w; const k = w / q.n; q.c = [q.c[0] + (r - q.c[0]) * k, q.c[1] + (g - q.c[1]) * k, q.c[2] + (b - q.c[2]) * k]; } else if (P.length < 60) P.push({ c: [r, g, b], n: w }); } const t = P.reduce((a, p) => a + p.n, 0) || 1; return P.sort((a, b) => b.n - a.n).slice(0, n).map((p) => ({ c: p.c, f: p.n / t })); }

// 日焼けした肌・濃い肌
const tanLike = (r, g, b) => { const [h, s, v] = hsv(r, g, b); return v > 105 && v < 235 && s > 0.25 && s < 0.62 && h >= 8 && h <= 34 && r > g && g > b; };
// 顔が見つからない、または見つけた所に目が無いときは、濃い肌も肌とみなして探し直す
export function readHead(img) { const a = readAt(img, skinLike); if (a && a.eye > 0.5) return a; const b = readAt(img, (r, g, b) => skinLike(r, g, b) || tanLike(r, g, b)); return b && (!a || b.eye > a.eye + 0.1) ? b : a; }
function readAt(img, isSkin) {
  const { width: W, height: H, data } = img, N = W * H, at = (x, y) => { const i = (cl(Math.round(y), 0, H - 1) * W + cl(Math.round(x), 0, W - 1)) * 4; return [data[i], data[i + 1], data[i + 2], data[i + 3]]; };
  const S = new Uint8Array(N), V = new Float32Array(N); for (let i = 0; i < N; i++) { const a = data[i * 4 + 3] > 128; V[i] = a ? Math.max(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]) : 255; S[i] = a && isSkin(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]) ? 1 : 0; }
  // 背景が 1 色で、肌に近い色のとき: ふちからつながった、その色とほとんど同じ所は肌にしない
  { const e = []; for (let x = 0; x < W; x++) e.push(x, (H - 1) * W + x); for (let y = 0; y < H; y++) e.push(y * W, y * W + W - 1); const o = e.filter((i) => data[i * 4 + 3] > 128), m = palette(o.map((i) => [data[i * 4], data[i * 4 + 1], data[i * 4 + 2], 1]), 1, 14)[0];
    if (m && m.f * o.length > e.length * 0.4 && isSkin(...m.c)) { const Q = new Uint8Array(N), q = [], go = (i) => { if (!Q[i] && Math.abs(data[i * 4] - m.c[0]) + Math.abs(data[i * 4 + 1] - m.c[1]) + Math.abs(data[i * 4 + 2] - m.c[2]) < 16) { Q[i] = 1; S[i] = 0; q.push(i); } }; e.forEach(go); while (q.length) { const c = q.pop(), x = c % W; if (x > 0) go(c - 1); if (x < W - 1) go(c + 1); if (c >= W) go(c - W); if (c < N - W) go(c + W); } } }
  // 背景: 絵のふちから、色がなだらかにつながっている所。広く取れたときだけ使う(店の中など、ごちゃごちゃした背景では使わない)
  const BG = new Uint8Array(N); { const q = [], pu = (i) => { if (!BG[i]) { BG[i] = 1; q.push(i); } }; for (let x = 0; x < W; x++) pu(x); for (let y = 0; y < H * 0.75; y++) { pu(y * W); pu(y * W + W - 1); } for (let i = 0; i < q.length; i++) { const c = q[i], x = c % W, a = data[c * 4 + 3] <= 128; for (const e of [x > 0 ? c - 1 : -1, x < W - 1 ? c + 1 : -1, c - W, c + W]) if (e >= 0 && e < N && !BG[e]) { const b = data[e * 4 + 3] <= 128; if (b || (!a && Math.abs(data[c * 4] - data[e * 4]) + Math.abs(data[c * 4 + 1] - data[e * 4 + 1]) + Math.abs(data[c * 4 + 2] - data[e * 4 + 2]) < 7)) { BG[e] = 1; q.push(e); } } } }
  // 細いつながりを切ってから、肌のまとまりに分ける
  const er = (M, n) => { let m = M; for (let k = 0; k < n; k++) { const o = new Uint8Array(N); for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; if (m[i] && m[i - 1] && m[i + 1] && m[i - W] && m[i + W]) o[i] = 1; } m = o; } return m; };
  const E = er(S, 1), id = new Int32Array(N).fill(-1), C = []; for (let k = 0; k < N; k++) { if (!E[k] || id[k] >= 0) continue; const q = [k]; id[k] = C.length; let x0 = W, x1 = 0, y0 = H, y1 = 0; for (let i = 0; i < q.length; i++) { const c = q[i], x = c % W, y = (c / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; for (const e of [c - 1, c + 1, c - W, c + W]) if (e >= 0 && e < N && E[e] && id[e] < 0) { id[e] = C.length; q.push(e); } } C.push({ q, x0, x1, y0, y1, n: q.length }); }
  const mx = C.reduce((a, c) => Math.max(a, c.n), 0); if (!mx) return null; let F = null;
  for (const c of C) {
    if (c.n < Math.max(N * 0.0012, mx * 0.08)) continue; const w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1, ar = w / h; if (ar < 0.45 || ar > 2.4 || w > W * 0.8) continue;
    // 目らしさ: 範囲の上から 2/3 に、とても暗い線と、色の濃い所(瞳)がある。左右どちらにも暗い線がある
    let dl = 0, dr = 0, ir = 0, hl = 0, tot = 0; const cx = (c.x0 + c.x1) / 2, low = new Int32Array(w).fill(-1); for (const i of c.q) { const x = (i % W) - c.x0, y = (i / W) | 0; if (y > low[x]) low[x] = y; }
    // 目の下には、ほおの肌がある
    for (let y = c.y0; y < c.y0 + h * 0.8; y++) for (let x = c.x0; x <= c.x1; x++) { const i = y * W + x; tot++; if (S[i] || low[x - c.x0] <= y) continue; const [hh, s, v] = hsv(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]); if (v < 95) { if (x < cx) dl++; else dr++; } else if (s > 0.32) ir++; else if (v > 235) hl++; void hh; }
    const d = Math.min(dl, dr) / (tot / 2 || 1), eye = cl(d / 0.04, 0, 1) * 0.6 + cl(ir / tot / 0.03, 0, 1) * 0.3 + cl(hl / tot / 0.004, 0, 1) * 0.1, fill = c.n / (w * h), edge = (c.x0 <= 1 ? 1 : 0) + (c.x1 >= W - 2 ? 1 : 0) + (c.y1 >= H - 2 ? 1 : 0);
    // 肌の色のそろい方: アニメの顔は、明るい同じ色の面が広い
    const pal = palette(c.q.filter((_, i) => i % 7 === 0).map((i) => [data[i * 4], data[i * 4 + 1], data[i * 4 + 2], 1]), 1, 26), flat = pal[0]?.f || 0, br = pal[0] ? Math.max(...pal[0].c) / 255 : 0;
    const sc = Math.sqrt(c.n) * (0.04 + eye) * (0.3 + flat) * br ** 2 * (1.25 - (c.y0 + h / 2) / H) * (fill > 0.3 ? 1 : 0.5) * (edge ? 0.5 : 1) * (ar > 0.6 && ar < 1.8 ? 1 : 0.6); c.sc = sc; c.eye = eye; c.sk = pal[0]?.c; if (!F || sc > F.sc) F = c;
  }
  if (!F) return null; const sk = F.sk;
  // 顔の範囲: 選んだまとまりと、目や前髪で分かれた、すぐ近くの同じ色の肌
  const f = { x0: F.x0, x1: F.x1, y0: F.y0, y1: F.y1 }, w0 = F.x1 - F.x0, h0 = F.y1 - F.y0; for (const c of C) { if (c === F || c.n < F.n * 0.04 || c.n > F.n || !c.q.length) continue; const m = (c.x0 + c.x1) / 2, n = (c.y0 + c.y1) / 2, k = c.q[c.q.length >> 1] * 4; if (dist([data[k], data[k + 1], data[k + 2]], sk) > 45) continue; if (m > F.x0 - w0 * 0.25 && m < F.x1 + w0 * 0.25 && n > F.y0 - h0 * 0.35 && n < F.y1 && c.y1 <= F.y1 + h0 * 0.05 && c.x0 > F.x0 - w0 * 0.45 && c.x1 < F.x1 + w0 * 0.45) { f.x0 = Math.min(f.x0, c.x0); f.x1 = Math.max(f.x1, c.x1); f.y0 = Math.min(f.y0, c.y0); } }
  // 首や、はみ出した所を落とす: 行ごとの肌の幅が、いちばん広い所の 45% を切ったら、そこがあご
  { const rw = []; for (let y = f.y0; y <= f.y1; y++) { let a = -1, b = -1; for (let x = f.x0; x <= f.x1; x++) if (S[y * W + x] && dist([data[(y * W + x) * 4], data[(y * W + x) * 4 + 1], data[(y * W + x) * 4 + 2]], sk) < 60) { if (a < 0) a = x; b = x; } rw.push(a < 0 ? [0, 0] : [a, b]); } let wy = 0; rw.forEach((r, i) => { if (r[1] - r[0] > rw[wy][1] - rw[wy][0]) wy = i; }); const mw = rw[wy][1] - rw[wy][0]; for (let i = wy; i < rw.length; i++) if (rw[i][1] - rw[i][0] < mw * 0.45 && i > mw * 0.35) { f.y1 = f.y0 + i; break; } if (f.y1 - f.y0 > mw * 1.25) f.y1 = Math.round(f.y0 + mw * 1.25); f.x0 = Math.max(f.x0, rw[wy][0]); f.x1 = Math.min(f.x1, rw[wy][1]); }
  const fw = f.x1 - f.x0 + 1, fcx = (f.x0 + f.x1) / 2, chin = f.y1;
  // 髪: 顔の肌のふちから外へ進み、肌でなくなった先の色。暗い線を 1 本越えた先まで見る。上と横を数える
  const nb = BG.reduce((a, v) => a + v, 0) > N * 0.2, pb = []; let px = []; for (let a = -110; a <= 110; a += 4) { const t = ((a - 90) * Math.PI) / 180, ux = Math.cos(t), uy = Math.sin(t), cy = chin - fw * 0.42; let r = fw * 0.25; const isS = (R) => { const x = Math.round(fcx + ux * R), y = Math.round(cy + uy * R); return x >= 0 && y >= 0 && x < W && y < H && S[y * W + x]; }; let last = r; for (let R = r; R < fw * 0.72; R += 1) if (isS(R)) last = R; r = last; for (let R = r + fw * 0.05; R < r + fw * 0.32; R += 1.5) { const x = fcx + ux * R, y = cy + uy * R; if (x < 0 || y < 0 || x >= W || y >= H) break; const c = at(x, y); if (c[3] < 128 || isSkin(c[0], c[1], c[2])) continue; const e = (R - r) / (fw * 0.32); (nb && BG[Math.round(y) * W + Math.round(x)] ? pb : px).push([c[0], c[1], c[2], (1 - e * 0.6) * (Math.abs(a) < 80 ? 1 : 0.5)]); } }
  if (px.length < 40) px = px.concat(pb); // 背景と同じ色の髪(白い背景の白い髪など)
  const pal = palette(px, 6), hair = pal.filter((p) => p.f > 0.07), main = hair[0]?.c || null; if (!main) return null;
  // 頭のてっぺんのほうの毛の色(毛先と根元で色がちがう髪・白い耳のため)
  const up = []; for (let a = -70; a <= 70; a += 5) { const t = ((a - 90) * Math.PI) / 180, ux = Math.cos(t), uy = Math.sin(t), cy = chin - fw * 0.55; let ok = 0; for (let R = fw * 0.35; R < fw * 1.15; R += 2) { const x = Math.round(fcx + ux * R), y = Math.round(cy + uy * R); if (x < 0 || y < 0 || x >= W || y >= H || BG[y * W + x]) break; const c = at(x, y); if (isSkin(c[0], c[1], c[2])) continue; const d = hair.some((p) => dist(p.c, c) < 70); if (d) ok = 0; else if (++ok > 4) break; if (d) up.push([c[0], c[1], c[2], 1]); } } const top = palette(up, 6).filter((p) => p.f > 0.06);
  const nearH = (c, d = 46) => hair.some((p) => dist(p.c, c) < d) || top.some((p) => dist(p.c, c) < Math.min(d, 36));
  const [hh, hs, hv] = hsv(...main);
  // 同じ色みの、明るい所・影の所も髪とみなす
  const hairish = (c) => { if (nearH(c)) return true; const [h, s, v] = hsv(c[0], c[1], c[2]), dh = Math.min(Math.abs(h - hh), 360 - Math.abs(h - hh)); return hs > 0.16 ? dh < 20 && s > hs * 0.45 && s < hs * 1.9 + 0.1 && v > hv * 0.45 && v < hv * 1.9 + 20 : s < 0.2 && Math.abs(v - hv) < 60; };
  const warm = (c) => { const [h, s, v] = hsv(c[0], c[1], c[2]); return v > 90 && s > 0.1 && s < 0.75 && (h <= 35 || h >= 310); }, furW = (c) => { const [, s, v] = hsv(c[0], c[1], c[2]); return v > 205 && s < 0.16; };
  // 頭の傾き: 目の暗い線の左右の高さの差
  let tilt = 0; { const m = [[0, 0, 0], [0, 0, 0]]; for (let y = Math.max(0, chin - fw * 0.85); y < chin - fw * 0.25; y++) for (let x = f.x0; x <= f.x1; x++) { const i = Math.round(y) * W + x; if (V[i] < 85 && !nearH(at(x, y), 30)) { const k = m[x < fcx ? 0 : 1]; k[0] += x; k[1] += y; k[2]++; } } if (m[0][2] > fw * 0.3 && m[1][2] > fw * 0.3) { const a = m.map((k) => [k[0] / k[2], k[1] / k[2]]); tilt = cl(Math.atan2(a[1][1] - a[0][1], a[1][0] - a[0][0]), -0.45, 0.45); } }
  // 光の当たっている所の髪の色: 顔のすぐそばは影で暗いので、同じ色みの髪の、明るいほう(6〜9 割)の平均にする
  const lit = (() => { const q = []; for (let y = Math.max(0, Math.round(chin - fw * 1.7)); y < Math.min(H, chin + fw * 0.5); y += 2) for (let x = Math.max(0, Math.round(fcx - fw)); x < Math.min(W, fcx + fw); x += 2) { const i = y * W + x; if (S[i] || (nb && BG[i])) continue; const c = at(x, y), [h, s, v] = hsv(c[0], c[1], c[2]), dh = Math.min(Math.abs(h - hh), 360 - Math.abs(h - hh)); if (c[3] < 128 || v < hv * 0.6 || v > hv * 1.6 + 15) continue; if (hs > 0.14 ? dh < 14 && s > hs * 0.6 && s < hs * 1.5 + 0.05 : s < 0.16) q.push([v, c]); } if (q.length < 60) return main; q.sort((a, b) => a[0] - b[0]); const m = q.slice(Math.round(q.length * TOP), Math.round(q.length * 0.9)); return [0, 1, 2].map((k) => m.reduce((a, t) => a + t[1][k], 0) / m.length); })();
  return { face: f, fw, chin, sk, lit, BG: BG.reduce((a, v) => a + v, 0) > N * 0.2 ? BG : null, eye: F.eye, hair, main, tilt, hairish, nearH, comps: C.length };
}

// 1 枚に並んだ 4 面図(設定画)を、向きごとの画像に切り分けます。生成パネルの 3D 作成と、3D 編集の「画像を投影」で使います。
const mk = (w, h) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
// 左から並んだ向き。f = 正面、l = 左側面(顔が画像の左を向く)、b = 背面、r = 右側面
export const SHEET_ORDERS = [["flbr", "正面・左側面・背面・右側面"], ["frbl", "正面・右側面・背面・左側面"], ["fblr", "正面・背面・左側面・右側面"], ["fbrl", "正面・背面・右側面・左側面"], ["flrb", "正面・左側面・右側面・背面"], ["frlb", "正面・右側面・左側面・背面"]];
export const VIEW_NAME = { f: "正面", l: "左側面", b: "背面", r: "右側面" };

// 背景でない所(0/1)。透明な所があれば透明さで、無ければふちの色とのちがいで決める
export function subjectMask(cv, tol = 0) {
  const w = cv.width, h = cv.height, d = cv.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, w, h).data, n = w * h, m = new Uint8Array(n); let tr = 0; for (let i = 3; i < n * 4; i += 4) if (d[i] < 16) tr++;
  if (tr > n * 0.03) { for (let i = 0; i < n; i++) m[i] = d[i * 4 + 3] > 40 ? 1 : 0; return m; }
  const R = [], G = [], B = [], add = (x, y) => { const k = (y * w + x) * 4; R.push(d[k]); G.push(d[k + 1]); B.push(d[k + 2]); }; for (let x = 0; x < w; x += 2) { add(x, 0); add(x, h - 1); } for (let y = 0; y < h; y += 2) { add(0, y); add(w - 1, y); } const md = (a) => a.sort((p, q) => p - q)[a.length >> 1], r0 = md(R), g0 = md(G), b0 = md(B);
  // 背景のむらの大きさに合わせて、背景とみなす幅を決める(むらが無ければ狭くして、白い耳や服を欠けさせない)
  if (!tol) { const v = R.map((_, i) => Math.max(Math.abs(R[i] - r0), Math.abs(G[i] - g0), Math.abs(B[i] - b0))).sort((p, q) => p - q); tol = Math.max(9, Math.min(22, v[Math.floor(v.length * 0.8)] * 2 + 7)); }
  // 足元の影: 下のほうの、色のうすい、少しずつ変わる所は、背景の続きとみなす
  const yb = h * 0.8, soft = (i, f) => { if (f < 0 || i < yb * w) return false; const a = i * 4, b = f * 4, mx = Math.max(d[a], d[a + 1], d[a + 2]), mn = Math.min(d[a], d[a + 1], d[a + 2]); return mx - mn < 24 && r0 - d[a] < 70 && g0 - d[a + 1] < 70 && b0 - d[a + 2] < 70 && Math.max(Math.abs(d[a] - d[b]), Math.abs(d[a + 1] - d[b + 1]), Math.abs(d[a + 2] - d[b + 2])) <= 4; };
  // 外側からつながった、背景に近い色だけを背景にする(白い服や白目を背景と間違えない)
  const near = (i) => Math.abs(d[i * 4] - r0) <= tol && Math.abs(d[i * 4 + 1] - g0) <= tol && Math.abs(d[i * 4 + 2] - b0) <= tol; m.fill(1); const st = []; const push = (i, f = -1) => { if (m[i] && (near(i) || soft(i, f))) { m[i] = 0; st.push(i); } }; for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); } for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (st.length) { const i = st.pop(), x = i % w; if (x > 0) push(i - 1, i); if (x < w - 1) push(i + 1, i); if (i >= w) push(i - w, i); if (i < n - w) push(i + w, i); } return m;
}
// 帯(中身のある区間)を求める
function runs(cnt, min) { const out = []; let s = -1; for (let i = 0; i <= cnt.length; i++) { const on = i < cnt.length && cnt[i] > min; if (on && s < 0) s = i; else if (!on && s >= 0) { out.push([s, i]); s = -1; } } return out; }
function cutTo(R, cnt, n, len) {
  // 小さなごみ(点・線)は数えない
  const mass = R.map(([a, b]) => { let s = 0; for (let i = a; i < b; i++) s += cnt[i]; return s; }), top = Math.max(...mass, 1); let L = R.filter((_, i) => mass[i] > top * 0.04); if (!L.length) return [];
  while (L.length > n) { let k = 0, g = 1e9; for (let i = 0; i + 1 < L.length; i++) if (L[i + 1][0] - L[i][1] < g) { g = L[i + 1][0] - L[i][1]; k = i; } L.splice(k, 2, [L[k][0], L[k + 1][1]]); }
  // くっついている所は、いちばん細い所で分ける
  while (L.length < n) { let k = 0; L.forEach((r, i) => { if (r[1] - r[0] > L[k][1] - L[k][0]) k = i; }); const [a, b] = L[k], w = b - a; if (w < len * 0.06) break; const parts = Math.max(2, Math.min(n - L.length + 1, Math.round(w / (len / n)))), c = a + w / parts; let best = Math.round(c), v = 1e9; for (let i = Math.round(c - w * 0.12); i <= c + w * 0.12; i++) if (cnt[i] < v) { v = cnt[i]; best = i; } L.splice(k, 1, [a, best], [best, b]); }
  return L;
}
// 並んでいる人物の数(1〜4)。2 段に並んだ物・見分けられない物は 4 とみなす
export function countFigures(img) {
  const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height, k = Math.min(1, 1000 / Math.max(W, H)), s = mk(W * k, H * k); s.getContext("2d", { willReadFrequently: true }).drawImage(img, 0, 0, s.width, s.height); const w = s.width, h = s.height, m = subjectMask(s), rows = new Int32Array(h), cnt = new Int32Array(w); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x]) { rows[y]++; cnt[x]++; }
  const r = runs(rows, w * 0.002).filter(([a, b]) => b - a > h * 0.22); if (r.length === 2 && r[1][0] - r[0][1] > h * 0.01) return 4;
  const L = runs(cnt, Math.max(1, h * 0.003)), mass = L.map(([a, b]) => { let t = 0; for (let i = a; i < b; i++) t += cnt[i]; return t; }), top = Math.max(...mass, 1), y0 = rows.findIndex((v) => v > 0), fh = h - y0 - [...rows].reverse().findIndex((v) => v > 0); let n = 0;
  // くっついて並んだ人物は、細くくびれた所で分けて数える(横へのばした腕だけの所は数えない)
  L.forEach(([a, b], i) => { if (mass[i] < top * 0.15) return; let mx = 0; for (let x = a; x < b; x++) mx = Math.max(mx, cnt[x]); let c = 0, st = -1, pk = 0; for (let x = a; x <= b; x++) { if (x < b && cnt[x] >= mx * 0.3) { if (st < 0) st = x; pk = Math.max(pk, cnt[x]); } else if (st >= 0) { if (pk >= mx * 0.6 && x - st >= fh * 0.05) c++; st = -1; pk = 0; } } n += Math.max(1, c); });
  return n >= 1 && n <= 3 ? n : 4;
}
// 切り分ける。返り値: 左から(2 段なら上の段から)[{ cv: 切り抜いた画像, box: [x, y, w, h](元の画像の中) }]
const bgOf = (d, w, h) => { const R = [[], [], []]; for (let x = 0; x < w; x += 2) for (const y of [0, h - 1]) for (let c = 0; c < 3; c++) R[c].push(d[(y * w + x) * 4 + c]); return R.map((a) => a.sort((p, q) => p - q)[a.length >> 1]); };
// 離れた固まりごとの番号(0 = 背景)と、大きさ・範囲
function blobs(m, w, h) {
  const id = new Int32Array(w * h), S = [null]; for (let k = 0; k < w * h; k++) { if (!m[k] || id[k]) continue; const n = S.length, q = [k], b = { n: 0, x0: w, y0: h, x1: 0, y1: 0, q }; id[k] = n; for (let i = 0; i < q.length; i++) { const c = q[i], x = c % w, y = (c - x) / w; b.n++; if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const X = x + u, Y = y + v, e = Y * w + X; if (X >= 0 && Y >= 0 && X < w && Y < h && m[e] && !id[e]) { id[e] = n; q.push(e); } } } S.push(b); } return { id, S };
}
// 人物の印から、体の外に離れた小さなごみ(文字・となりの絵の切れ端)を取る
export function cleanMask(m, w, h) {
  const { S } = blobs(m, w, h); let M = null; for (const b of S) if (b && (!M || b.n > M.n)) M = b; if (!M) return m; const g = (M.y1 - M.y0) * 0.02;
  for (const b of S) if (b && b !== M && b.n < M.n * 0.03 && (b.x1 < M.x0 + g || b.x0 > M.x1 - g || b.y1 < M.y0 + g || b.y0 > M.y1 - g)) for (const e of b.q) m[e] = 0; return m;
}
// 並んだ人物ごとの持ち場(1〜n。255 = 消すごみ)。布などが横に重なっていても、つながっている方の人物に入れる
function owners(m, w, h, y0, y1, L) {
  const mm = m.slice(); for (let i = 0; i < w * h; i++) { const y = (i / w) | 0; if (y < y0 || y >= y1) mm[i] = 0; } const { S } = blobs(mm, w, h), own = new Uint8Array(w * h), Q = [], mid = L.map(([a, c]) => { let s = 0, t = 0; for (let y = y0; y < y1; y++) for (let x = a; x < c; x++) if (mm[y * w + x]) { s += x; t++; } return t ? s / t : (a + c) / 2; }), near = (x) => { let k = 0; mid.forEach((v, i) => { if (Math.abs(v - x) < Math.abs(mid[k] - x)) k = i; }); return k; };
  // 体の芯(まん中の近く)から、つながった所を同じ速さで広げていく
  const top = L.map(() => 0); L.forEach(([a, c], f) => { const r = (c - a) * 0.12; for (let y = y0; y < y1; y++) for (let x = Math.max(a, Math.round(mid[f] - r)); x < Math.min(c, mid[f] + r); x++) { const e = y * w + x; if (mm[e]) { own[e] = f + 1; Q.push(e); } } });
  for (let i = 0; i < Q.length; i++) { const e = Q[i], x = e % w; top[own[e] - 1]++; for (const q of [x > 0 ? e - 1 : -1, x < w - 1 ? e + 1 : -1, e - w, e + w]) if (q >= 0 && q < w * h && mm[q] && !own[q]) { own[q] = own[e]; Q.push(q); } }
  const box = L.map(() => [w, h, 0, 0]); for (let i = 0; i < w * h; i++) if (own[i]) { const b = box[own[i] - 1], x = i % w, y = (i / w) | 0; if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y; }
  // 離れた固まり: 体の範囲の中か、大きい物は、その人物の物。外にある小さい物は、ごみ
  for (const b of S) { if (!b || own[b.q[0]]) continue; const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2; let f = -1; box.forEach((B, i) => { if (cx > B[0] && cx < B[2] && cy > B[1] && cy < B[3] && (f < 0 || Math.abs(mid[i] - cx) < Math.abs(mid[f] - cx))) f = i; }); if (f < 0 && b.n > Math.max(...top) * 0.03) f = near(cx); for (const e of b.q) own[e] = f < 0 ? 255 : f + 1; }
  // 境目のぼけた画素も、となりの物として消せるように、背景へ 2 画素だけ広げる
  for (let r = 0; r < 2; r++) { const p = own.slice(); for (let i = 0; i < w * h; i++) if (!p[i]) { const x = i % w; own[i] = (x > 0 && p[i - 1]) || (x < w - 1 && p[i + 1]) || (i >= w && p[i - w]) || (i < w * (h - 1) && p[i + w]) || 0; } }
  return own;
}
export function splitSheet(img, n = 4) {
  const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height, k = Math.min(1, 1600 / Math.max(W, H)), s = mk(W * k, H * k), x = s.getContext("2d", { willReadFrequently: true }); x.drawImage(img, 0, 0, s.width, s.height); const w = s.width, h = s.height, m = subjectMask(s);
  const rows = new Int32Array(h); for (let y = 0; y < h; y++) for (let z = 0; z < w; z++) rows[y] += m[y * w + z]; let bands = [[0, h]];
  if (n === 4) { const r = runs(rows, w * 0.002).filter(([a, b]) => b - a > h * 0.22); if (r.length === 2 && r[1][0] - r[0][1] > h * 0.01) bands = r; }
  const per = n / bands.length, out = [];
  for (const [y0, y1] of bands) {
    const cnt = new Int32Array(w); for (let y = y0; y < y1; y++) for (let z = 0; z < w; z++) cnt[z] += m[y * w + z]; const L = cutTo(runs(cnt, Math.max(1, (y1 - y0) * 0.003)), cnt, per, w); let t = 1e9, b = -1; for (const [a, c] of L) for (let y = y0; y < y1; y++) for (let z = a; z < c; z++) if (m[y * w + z]) { if (y < t) t = y; if (y > b) b = y; } if (b < 0) continue;
    const own = owners(m, w, h, y0, y1, L), step = 1 / k, d0 = x.getImageData(0, 0, w, h).data, hole = d0.some((v, i) => i % 4 === 3 && v < 16), bg = bgOf(d0, w, h);
    for (let f = 0; f < L.length; f++) {
      let a = w, c = 0, t1 = h, b1 = 0; for (let y = y0; y < y1; y++) for (let z = 0; z < w; z++) if (own[y * w + z] === f + 1) { if (z < a) a = z; if (z >= c) c = z + 1; if (y < t1) t1 = y; if (y >= b1) b1 = y + 1; } if (c <= a) continue;
      // 上下は、並んだ人物どうしでそろえる(大きさの比を変えない)
      const pad = Math.max(4, (b - t) * 0.03), bx = Math.max(0, a - pad) / k, by = Math.max(0, t - pad) / k, bw = Math.min(W, (c + pad) / k) - bx, bh = Math.min(H, (b + 1 + pad) / k) - by, cv = mk(bw, bh), q = cv.getContext("2d", { willReadFrequently: true }); q.drawImage(img, bx, by, bw, bh, 0, 0, cv.width, cv.height);
      // となりの人物と、離れた小さなごみ(文字など)を消す
      const im = q.getImageData(0, 0, cv.width, cv.height), D = im.data, o2 = own; for (let y = 0; y < cv.height; y++) { const Y = Math.min(h - 1, Math.floor((by + y + 0.5) / step)); for (let z = 0; z < cv.width; z++) { const e = o2[Y * w + Math.min(w - 1, Math.floor((bx + z + 0.5) / step))]; if (e === f + 1 || e === 0) continue; const g = (y * cv.width + z) * 4; if (hole) D[g + 3] = 0; else { D[g] = bg[0]; D[g + 1] = bg[1]; D[g + 2] = bg[2]; } } } q.putImageData(im, 0, 0);
      out.push({ cv, box: [bx, by, bw, bh] });
    }
  }
  return out;
}

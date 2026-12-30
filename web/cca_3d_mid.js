// 体の真ん中(左右の境目)を見つける: 形を鏡に写して元の形と重ね、いちばんよく重なる面を選ぶ
export function midPlane(P, stride = 3) {
  const n = P.length / stride | 0; if (n < 60) return null;
  let a = [1/0,1/0,1/0], b = [-1/0,-1/0,-1/0];
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { const v = P[i*stride+c]; if (v < a[c]) a[c] = v; if (v > b[c]) b[c] = v; }
  const S = a.map((v, c) => b[c] - v), big = Math.max(...S); if (!(big > 0)) return null;
  const h = big / 150, pad = 6, N = S.map((s) => Math.ceil(s / h) + 1 + pad * 2), [X, Y, Z] = N, G = new Uint8Array(X * Y * Z).fill(15), o = a.map((v) => v - pad * h);
  const id = (x, y, z) => (z * Y + y) * X + x;
  const seen = new Map(), pts = [];
  for (let i = 0; i < n; i++) { const x = Math.round((P[i*stride]-o[0])/h), y = Math.round((P[i*stride+1]-o[1])/h), z = Math.round((P[i*stride+2]-o[2])/h), k = id(x,y,z); if (G[k]) { G[k] = 0; pts.push(P[i*stride], P[i*stride+1], P[i*stride+2]); } }
  // 表面からの近さ(3-4-5 の距離)
  for (const d of [1, -1]) { const nb = []; for (let z=-1;z<=1;z++) for (let y=-1;y<=1;y++) for (let x=-1;x<=1;x++) { const k = id(x,y,z); if (k*d < 0) nb.push([k, 2 + Math.abs(x)+Math.abs(y)+Math.abs(z)]); }
    const one = (x,y,z) => { const k = id(x,y,z); let m = G[k]; if (!m) return; for (const [q,w] of nb) { const v = G[k+q]+w; if (v < m) m = v; } G[k] = m; };
    if (d > 0) for (let z=1;z<Z-1;z++) for (let y=1;y<Y-1;y++) for (let x=1;x<X-1;x++) one(x,y,z); else for (let z=Z-2;z>0;z--) for (let y=Y-2;y>0;y--) for (let x=X-2;x>0;x--) one(x,y,z); }
  const near = (x,y,z) => { x=(x-o[0])/h; y=(y-o[1])/h; z=(z-o[2])/h; const i=Math.floor(x), j=Math.floor(y), k=Math.floor(z); if (i<0||j<0||k<0||i>=X-1||j>=Y-1||k>=Z-1) return 15; x-=i;y-=j;z-=k; let s=0; for (let q=0;q<8;q++) { const u=q&1,v=q>>1&1,w=q>>2; s+=G[id(i+u,j+v,k+w)]*(u?x:1-x)*(v?y:1-y)*(w?z:1-z); } return s; };
  const c = a.map((v, q) => (v + b[q]) / 2), m = pts.length / 3;
  const score = (d, yaw, roll, st) => { const nx = Math.cos(yaw)*Math.cos(roll), ny = Math.sin(roll), nz = Math.sin(yaw)*Math.cos(roll); let s = 0, t = 0; for (let i = 0; i < m; i += st) { const x=pts[i*3],y=pts[i*3+1],z=pts[i*3+2], e = 2*((x-c[0])*nx+(y-c[1])*ny+(z-c[2])*nz-d); const v = near(x-e*nx,y-e*ny,z-e*nz); s += Math.min(v, 12); t++; } return s / t; };
  // 大まかに探してから、細かく合わせる。答えは 0 = 面の向き・位置 d0(原点から)
  const R = Math.PI / 180, z0 = score(-c[0], 0, 0, 1), few = Math.max(1, Math.ceil(m / 4000)); let best = [score(-c[0], 0, 0, few), -c[0], 0, 0];
  for (let d = -0.12; d <= 0.121; d += 0.01) for (let y = -12; y <= 12; y += 4) for (let r = -6; r <= 6; r += 3) { const v = score(d * S[0], y * R, r * R, few); if (v < best[0]) best = [v, d * S[0], y * R, r * R]; }
  best[0] = score(best[1], best[2], best[3], 1);
  for (let st = [S[0] * 0.005, 2 * R, 1.5 * R], k = 0; k < 6; k++) { for (let go = 0, up = true; up && go < 6; go++) { up = false; for (let q = 0; q < 3; q++) for (const g of [1, -1]) { const t = best.slice(); t[q + 1] += g * st[q]; t[0] = score(t[1], t[2], t[3], 1); if (t[0] < best[0]) { best = t; up = true; } } } st = st.map((v) => v / 2); }
  if (best[0] > 7 || z0 - best[0] < 0.25) return null; // 左右が似ていない形・もともと真ん中にある形は、x = 0 のまま
  const [, d, yaw, roll] = best, nn = [Math.cos(yaw) * Math.cos(roll), Math.sin(roll), Math.sin(yaw) * Math.cos(roll)];
  return { n: nn, d: d + c[0] * nn[0] + c[1] * nn[1] + c[2] * nn[2], score: best[0], zero: z0, yaw: yaw / R, roll: roll / R };
}
// 脚を前後にずらして立っている形は、片方の足が真ん中をまたいでいて、そのまま真ん中で切ると足が半分になる。
// 左右の脚を見分けて、真ん中をまたいでいる分だけ、それぞれの脚を外側へずらす量を返す(またいでいなければ null)
//  P: 点(同じ場所はまとめた物)、start / list: 点のつながり、mid: 真ん中の面、side: 残す側(+1 / -1)
export function legShift(P, start, list, mid) {
  const n = P.length / 3; let y0 = 1 / 0, y1 = -1 / 0; for (let i = 0; i < n; i++) { const y = P[i * 3 + 1]; if (y < y0) y0 = y; if (y > y1) y1 = y; } const H = y1 - y0; if (!(H > 0)) return null;
  const X = new Float32Array(n); for (let i = 0; i < n; i++) X[i] = P[i * 3] * mid.n[0] + P[i * 3 + 1] * mid.n[1] + P[i * 3 + 2] * mid.n[2] - mid.d;
  const Y = (i) => (P[i * 3 + 1] - y0) / H, id = new Int32Array(n);
  const below = (top) => { id.fill(-1); const C = []; for (let i = 0; i < n; i++) { if (id[i] >= 0 || Y(i) > top) continue; const q = [i], c = { q, x: 0, lo: 9, hi: -9 }; id[i] = C.length; for (let k = 0; k < q.length; k++) { const v = q[k], y = Y(v); c.x += X[v]; if (y < c.lo) c.lo = y; if (y > c.hi) c.hi = y; for (let j = start[v]; j < start[v + 1]; j++) { const e = list[j]; if (id[e] < 0 && Y(e) <= top) { id[e] = C.length; q.push(e); } } } c.x /= q.length; C.push(c); } return C; };
  let split = 0, L = null, R = null, C = null; for (let t = 0.48; t > 0.06; t -= 0.02) { C = below(t); const g = C.filter((c) => c.lo < 0.06 && c.hi > t - 0.03 && c.q.length > 40).sort((a, b) => b.q.length - a.q.length); if (g.length !== 2 || g[1].q.length < g[0].q.length * 0.4) continue; split = t; [L, R] = g[0].x > g[1].x ? g : [g[1], g[0]]; break; }
  if (!split) return null;
  const lab = new Int8Array(n); for (const v of L.q) lab[v] = 1; for (const v of R.q) lab[v] = -1;
  // 靴の飾りなど、つながっていない小さな物は、近い方の脚と一緒に動かす
  { const cs = 0.012 * H, key = (a, b, c) => `${a},${b},${c}`, cl = (v, k) => Math.floor(P[v * 3 + k] / cs), G = new Map(); for (const [q, s] of [[L.q, 1], [R.q, -1]]) for (const v of q) { const k = key(cl(v, 0), cl(v, 1), cl(v, 2)); G.set(k, (G.get(k) || 0) + s); } for (const c of C) { if (c === L || c === R || c.hi > split - 0.03) continue; let s = 0; for (const v of c.q) { const a = cl(v, 0), b = cl(v, 1), d = cl(v, 2); for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) s += Math.sign(G.get(key(a + x, b + y, d + z)) || 0); } if (s) for (const v of c.q) lab[v] = Math.sign(s); } }
  // 分かれている所より上は、面づたいに近い方の脚とみなす
  const FADE = 0.12; { let Q = []; for (let i = 0; i < n; i++) if (lab[i]) Q.push(i); while (Q.length) { const nx = []; for (const v of Q) for (let j = start[v]; j < start[v + 1]; j++) { const e = list[j]; if (lab[e] || Y(e) > split + FADE || Y(e) <= split) continue; lab[e] = lab[v]; nx.push(e); } Q = nx; } }
  const B = 100, need = [new Float32Array(B + 1), new Float32Array(B + 1)]; for (let i = 0; i < n; i++) if (lab[i]) { const w = need[lab[i] > 0 ? 0 : 1], b = Math.floor(Y(i) * B), o = -X[i] * lab[i]; if (o > w[b]) w[b] = o; }
  if (Math.max(...need[0], ...need[1]) < 0.002 * H) return null;
  const S = need.map((w) => { let a = Float32Array.from(w, (_, i) => { let m = 0; for (let k = -3; k <= 3; k++) m = Math.max(m, w[i + k] || 0); return m; }); for (let r = 0; r < 3; r++) a = Float32Array.from(a, (v, i) => ((a[i - 1] ?? v) + v * 2 + (a[i + 1] ?? v)) / 4); return a; });
  const out = new Float32Array(n); for (let i = 0; i < n; i++) if (lab[i]) { const y = Y(i), b = y * B, k = Math.min(B - 1, Math.floor(b)), a = S[lab[i] > 0 ? 0 : 1], u = Math.min(1, Math.max(0, (split + FADE - y) / FADE)); out[i] = lab[i] * (a[k] + (a[k + 1] - a[k]) * (b - k)) * u * u * (3 - 2 * u); }
  return out;
}

// 3D の形の計算の続き: 面を減らす・作り直す・絵の展開・元の形から色を焼き写す。cca_3d_worker.js から呼びます。
import { boxOf, close, compact, diagOf, edgesOf, faceN, open, partsOfMesh, ringsOf, srgb, vertexN, weldIds } from "./cca_3d_mesh.js";
import { cast } from "./cca_3d_parts.js";
const hyp = Math.hypot;

// ---------------------------------------------------------------- 面を減らす(meshoptimizer。MIT License; third_party/meshoptimizer)
// keepUV: 絵の位置を保ったまま減らす(false なら形だけで減らす。あとで焼き直す)
// 部品ごとの面の数: 広い部品ほど多く。小さくても、目に見える大きさの部品には最低限の面を残す
// 立った人の形なら、頭のあたり(上から 17%)の、前を向いた所。顔は少しの崩れでも目立つので、面を多く残す。0〜1
export function headOf(X) {
  const b = boxOf(X), H = b[4] - b[1]; if (!(H > (b[5] - b[2]) * 1.3 && H > (b[3] - b[0]) * 0.75)) return null;
  const y0 = b[4] - H * 0.17; let x = 0, z = 0, n = 0; for (let i = 0; i < X.length; i += 3) if (X[i + 1] > y0) { x += X[i]; z += X[i + 2]; n++; } if (!n) return null; x /= n; z /= n; const R = H * 0.085;
  { let k = 0; for (let i = 0; i < X.length; i += 3) if (X[i + 1] > y0 && Math.abs(X[i] - x) < R * 2 && Math.abs(X[i + 2] - z) < R * 2.6) k++; if (k < n * 0.7) return null; } // 上の方が大きく広がっている物(木など)は、人の頭ではない
  // 重みは、どの向きにもなだらかに消す(急に切れると、その線がそのまま折れ目になる)
  const ss = (p, q, v) => { const t = Math.min(1, Math.max(0, (v - p) / (q - p))); return t * t * (3 - 2 * t); }, f = (px, py, pz) => ss(y0, y0 + H * 0.035, py) * (1 - ss(b[4] - H * 0.085, b[4] - H * 0.01, py)) * (1 - ss(R * 0.7, R * 1.7, Math.abs(px - x))) * (1 - ss(R * 1.1, R * 2.3, Math.abs(pz - z)));
  f.top = (py) => py > b[4] - H * 0.06; return f; // top = 頭のてっぺん(髪がここで無くなると、頭が切れて見える)
}
function shareOut(m, L, target, hd = null) {
  const by = new Map(), F = m.T.length / 3; for (let f = 0; f < F; f++) { let q = by.get(L[f]); if (!q) by.set(L[f], (q = { fs: [], a: 0, b: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity] })); q.fs.push(f); if (hd && hd(m.X[m.T[f * 3] * 3], m.X[m.T[f * 3] * 3 + 1], m.X[m.T[f * 3] * 3 + 2]) > 0.3) q.hn = (q.hn || 0) + 1; if (hd?.top(m.X[m.T[f * 3] * 3 + 1])) q.tn = (q.tn || 0) + 1; const [i, j, k] = [m.T[f * 3] * 3, m.T[f * 3 + 1] * 3, m.T[f * 3 + 2] * 3], X = m.X, u = [X[j] - X[i], X[j + 1] - X[i + 1], X[j + 2] - X[i + 2]], v = [X[k] - X[i], X[k + 1] - X[i + 1], X[k + 2] - X[i + 2]]; q.a += hyp(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2; for (let c = 0; c < 3; c++) for (const p of [i, j, k]) { if (X[p + c] < q.b[c]) q.b[c] = X[p + c]; if (X[p + c] > q.b[c + 3]) q.b[c + 3] = X[p + c]; } }
  let A = [...by.values()]; const D = A.reduce((d, q) => Math.max(d, hyp(q.b[3] - q.b[0], q.b[4] - q.b[1], q.b[5] - q.b[2])), 0), big = A.filter((q) => hyp(q.b[3] - q.b[0], q.b[4] - q.b[1], q.b[5] - q.b[2]) > D * 0.006); if (big.length) A = big;
  const w = (q) => q.a ** 0.65 * q.fs.length ** 0.15 * (1 + 4 * ((q.hn || 0) / q.fs.length) ** 2) * (1 + 2.5 * ((q.tn || 0) / q.fs.length) ** 0.5), low = Math.max(2, Math.min(24, Math.floor((target * 0.45) / A.length))); let left = target, open = A.slice(); for (const q of A) q.n = 0;
  // 毛や葉のような細かい切れはしは、決まった数だけ残して、分け前の計算から外す(切れはしが面を使い切ると、体や顔が角ばる)
  { const bit = A.filter((q) => q.fs.length <= 24); if (bit.length * low > target * 0.3 && bit.length < A.length) { for (const q of bit) q.n = Math.min(q.fs.length, low); left = Math.max(target * 0.7, target - bit.length * low); open = A.filter((q) => q.fs.length > 24); } }
  for (let r = 0; r < 6 && open.length && left > 0; r++) { const t = open.reduce((s, q) => s + w(q), 0) || 1, give = left; for (const q of open) { const n = Math.min(q.fs.length, Math.max(q.n ? 0 : low, q.n + Math.floor((give * w(q)) / t))); left -= n - q.n; q.n = n; } open = open.filter((q) => q.n < q.fs.length); } return A;
}
// 部品 1 つを減らした形(P1, T1)に、元の形(P0, T0)のどれだけが残っていないか(広さの割合)。元の面から lim より離れたら「欠けた」
function lost(P0, T0, P1, T1, lim) {
  const F = T0.length / 3, A = new Float64Array(F); let sum = 0; for (let f = 0; f < F; f++) { const [i, j, k] = [T0[f * 3] * 3, T0[f * 3 + 1] * 3, T0[f * 3 + 2] * 3], u = [P0[j] - P0[i], P0[j + 1] - P0[i + 1], P0[j + 2] - P0[i + 2]], v = [P0[k] - P0[i], P0[k + 1] - P0[i + 1], P0[k + 2] - P0[i + 2]]; sum += A[f] = hyp(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]); }
  if (!(sum > 0)) return 0; if (!T1.length) return 1; const t = tree(P1, T1), n = Math.min(1200, 60 + F * 2), step = sum / n; let run = 0, at = step / 2, bad = 0, all = 0;
  for (let f = 0; f < F; f++) for (run += A[f]; at < run; at += step) { let u = (all * 0.618 + 0.31) % 1, v = (all * 0.755 + 0.27) % 1; if (u + v > 1) { u = 1 - u; v = 1 - v; } const w = 1 - u - v, i = T0[f * 3] * 3, j = T0[f * 3 + 1] * 3, k = T0[f * 3 + 2] * 3; all++; if (nearest(t, P0[i] * w + P0[j] * u + P0[k] * v, P0[i + 1] * w + P0[j + 1] * u + P0[k + 1] * v, P0[i + 2] * w + P0[j + 2] * u + P0[k + 2] * v, 0, 0, 0, null, -1, lim * lim).f < 0) bad++; }
  return all ? bad / all : 0;
}
// 顔に貼った板(口・まゆ・まつ毛・目の光など): 広い部品のすぐ上に浮いている、うすい部品を探す。返り値 部品の番号 → { base: 下の部品, gap: 浮いている高さ }
function decals(m, L, Q, sheet) {
  const out = new Map(), D = diagOf(m.X); if (!sheet) return out; const c3 = (f) => [0, 1, 2].map((c) => (m.X[m.T[f * 3] * 3 + c] + m.X[m.T[f * 3 + 1] * 3 + c] + m.X[m.T[f * 3 + 2] * 3 + c]) / 3);
  const cand = Q.filter((q) => sheet[L[q.fs[0]]] && q.fs.length >= 24 && hyp(q.b[3] - q.b[0], q.b[4] - q.b[1], q.b[5] - q.b[2]) < D * 0.2); if (!cand.length || cand.length > 400) return out; const area = new Map(Q.map((q) => [L[q.fs[0]], q.a])), small = new Set(cand.map((q) => L[q.fs[0]])), t = tree(Float32Array.from(m.X), m.T);
  for (const q of cand) { const k = L[q.fs[0]], n = Math.min(40, q.fs.length), hit = new Map(); let all = 0; for (let i = 0; i < n; i++) { const p = c3(q.fs[Math.floor(((i + 0.5) * q.fs.length) / n)]), r = nearest(t, p[0], p[1], p[2], 0, 0, 0, null, -1, (D * 0.006) ** 2, (g) => small.has(L[g])); all++; if (r.f < 0) continue; const e = hit.get(L[r.f]) || { n: 0, s: 0 }; e.n++; e.s += Math.sqrt(r.d); hit.set(L[r.f], e); } let b = null; for (const [l, e] of hit) if (!b || e.n > b.n) b = { l, ...e }; if (b && b.n > all * 0.7 && area.get(b.l) > q.a * 1.5) out.set(k, { base: b.l, gap: Math.max(D * 2e-4, Math.min(D * 0.002, b.s / b.n)) }); }
  return out;
}
// 重なった部品(服の重ね着・白目と瞳など)の、すき間の広さ。返り値 部品の番号 → すき間。せまいほど、減らしたときに下の面が突き抜けやすい
function layers(m, L, Q, lim) {
  const out = new Map(), B = Q.filter((q) => q.fs.length >= 24); if (B.length < 2 || B.length > 2500) return out; const t = tree(Float32Array.from(m.X), m.T), D = diagOf(m.X), e = D * 2e-5;
  for (const q of B) { const k = L[q.fs[0]], n = Math.min(80, q.fs.length), ds = []; for (let i = 0; i < n; i++) { const f = q.fs[Math.floor(((i + 0.5) * q.fs.length) / n)], p = [0, 1, 2].map((c) => (m.X[m.T[f * 3] * 3 + c] + m.X[m.T[f * 3 + 1] * 3 + c] + m.X[m.T[f * 3 + 2] * 3 + c]) / 3), r = nearest(t, p[0], p[1], p[2], 0, 0, 0, null, -1, (lim * 1.5) ** 2, (g) => L[g] === k); if (r.f >= 0 && r.d > e * e) ds.push(Math.sqrt(r.d)); } if (ds.length > n * 0.15) out.set(k, ds.sort((a, b) => a - b)[ds.length >> 1]); }
  return out;
}
// 貼った板が、減らした下の面に沈まないように、元の高さまで持ち上げる
function lift(P, I, B, gap) {
  const t = tree(P, B), h = gap; const up = (x, y, z) => { const r = nearest(t, x, y, z, 0, 0, 0, null, -1, (gap * 40) ** 2); if (r.f < 0) return null; const a = B[r.f * 3] * 3, b = B[r.f * 3 + 1] * 3, c = B[r.f * 3 + 2] * 3, u = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], v = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = hyp(...n) || 1, e = (x - P[a]) * n[0] / l + (y - P[a + 1]) * n[1] / l + (z - P[a + 2]) * n[2] / l; return { n: n.map((q) => q / l), need: h - e }; };
  const V = [...new Set(I)]; for (const v of V) for (let k = 0; k < 2; k++) { const r = up(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); if (r && r.need > 0) for (let c = 0; c < 3; c++) P[v * 3 + c] += r.n[c] * r.need; }
  // 下の面の角が、板の真ん中から突き出ている所も持ち上げる
  for (let it = 0; it < 5; it++) { const M = new Map(); for (let f = 0; f < I.length; f += 3) for (let i = 0; i <= 5; i++) for (let j = 0; j <= 5 - i; j++) { const u = i / 5, v = j / 5, w = 1 - u - v, [a, b, d] = [I[f] * 3, I[f + 1] * 3, I[f + 2] * 3], r = up(P[a] * w + P[b] * u + P[d] * v, P[a + 1] * w + P[b + 1] * u + P[d + 1] * v, P[a + 2] * w + P[b + 2] * u + P[d + 2] * v); if (!r || r.need <= h * 0.4) continue; for (const [k, z] of [[I[f], w], [I[f + 1], u], [I[f + 2], v]]) if (z > 0.15) { const e = M.get(k); if (!e || e.need < r.need) M.set(k, r); } } if (!M.size) break; for (const [k, r] of M) for (let c = 0; c < 3; c++) P[k * 3 + c] += r.n[c] * r.need; }
}
export function simplify(m, S, target, o = {}) {
  const F = m.T.length / 3; if (!(target < F)) return m;
  const err = o.err > 0 ? o.err : 1, fl = ["Prune", ...(o.border ? ["LockBorder"] : [])];
  if (!o.keepUV) {
    const P = Float32Array.from(m.X), N = new Float32Array(P.length), cn = vertexN(m); for (let i = 0; i < m.T.length; i++) for (let c = 0; c < 3; c++) N[m.T[i] * 3 + c] = cn[i * 3 + c]; if (o.NV) N.set(o.NV); // NV: 仕上げに使う向き(元の面から写す向き)。平らに見えても、向きの細かい模様がある所には面を残す
    const nw = o.detail ?? 0.5, hd = headOf(m.X); let I = m.T.slice(), cnt = 0;
    if (hd) for (let i = 0; i < N.length; i += 3) { const k = 1 + 3 * hd(P[i], P[i + 1], P[i + 2]); N[i] *= k; N[i + 1] *= k; N[i + 2] *= k; } // 向きの変わり方を重く数えるほど、面が多く残る
    // 部品ごとに面の数を割りふる。全体でまとめて減らすと、靴やボタンのような小さな部品が丸ごと消えてしまう
    // 小さな部品(板・棒など)は、面を取りすぎると形が無くなる。部品が多い物は、目標より多めに残す(2.5 倍まで)
    const Q = o.L ? shareOut(m, o.L, target, hd) : null; if (Q && Q.length > 1) {
      const dc = decals(m, o.L, Q, o.S), key = (q) => (dc.has(o.L[q.fs[0]]) ? 2e9 : [...dc.values()].some((d) => d.base === o.L[q.fs[0]]) ? 1e9 : 0) + q.a; Q.sort((a, b) => key(b) - key(a)); const lay = layers(m, o.L, Q, (0.5 / Math.sqrt(target)) * diagOf(m.X)), done = new Map(), face = new Set([...dc.values()].map((d) => d.base)); let used = 0; for (const q of Q) used += q.n; let room = Math.max(target * 2.5 - used, target); const lim = (0.5 / Math.sqrt(target)) * diagOf(m.X);
      const to = new Int32Array(P.length / 3).fill(-1), pick = (fs) => { const J = new Uint32Array(fs.length * 3), id = []; let v = 0; fs.forEach((f, i) => { for (let c = 0; c < 3; c++) { const a = m.T[f * 3 + c]; if (to[a] < 0) { to[a] = v++; id.push(a); } J[i * 3 + c] = to[a]; } }); for (const a of id) to[a] = -1; const p = new Float32Array(v * 3), q = new Float32Array(v * 3); id.forEach((a, i) => { for (let c = 0; c < 3; c++) { p[i * 3 + c] = P[a * 3 + c]; q[i * 3 + c] = N[a * 3 + c]; } }); return { J, p, q }; };
      // 面の配り方: どの部品も「同じだけのずれ」に収まる数にする。広さで配ると、まっすぐな髪の束が面を使い切って、丸い体が角ばる
      { const G = Q.filter((q) => q.fs.length > 24).map((part) => ({ part, ...pick(part.fs) })), D = diagOf(m.X), count = (e) => { let t = 0; for (const g of G) { const [k] = S.simplifyWithAttributes(g.J, g.p, 3, g.q, 3, [nw, nw, nw], null, 0, e * D, ["ErrorAbsolute", ...(o.border ? ["LockBorder"] : [])]); g.k = Math.max(4, k.length / 3); t += g.k; } return t; }; const rest = Q.reduce((t, q) => t + (q.fs.length > 24 ? 0 : Math.min(q.n, q.fs.length)), 0), want = Math.max(target * 0.5, target - rest);
        if (G.length) { let lo = 1e-6, hi = 0.05; for (let i = 0; i < 9; i++) { const e = Math.sqrt(lo * hi); if (count(e) > want) lo = e; else hi = e; } count(hi); for (const g of G) g.part.n = Math.min(g.part.fs.length, hi > 0.012 ? Math.max(g.k, g.part.n * 1.6) | 0 : g.k); } } // 部品が何千もあって面が足りないときは、細かいレースなどに取られて髪や体が角ばるので、広さで配った数を下回らないようにする
      const out = []; for (const { fs, n: n1, b: bx } of Q) {
        let n = n1; if (fs.length <= 24 && n < fs.length && room >= fs.length - n) { room -= fs.length - n; n = fs.length; }
        const lab = o.L[fs[0]], thin = Math.min(bx[3] - bx[0], bx[4] - bx[1], bx[5] - bx[2]), le = Math.min(lay.has(lab) ? Math.max(lim * 0.1, lay.get(lab) * 0.5) : lim, dc.has(lab) ? Math.max(dc.get(lab).gap * 0.6, lim * 0.05) : face.has(lab) ? lim * 0.3 : thin > lim * 0.02 ? Math.max(lim * 0.06, Math.min(lim, thin * 0.35)) : lim); // 細い線・うすい板は、太さに合わせて厳しく見る(下の面に沈んで見えなくならないように)
        // その部品が使う点だけを詰めて渡す(部品が多いモデルで、毎回全部の点を写すと何分もかかる)
        let J = new Uint32Array(fs.length * 3), v = 0; const id = []; fs.forEach((f, i) => { for (let c = 0; c < 3; c++) { const a = m.T[f * 3 + c]; if (to[a] < 0) { to[a] = v++; id.push(a); } J[i * 3 + c] = to[a]; } }); for (const a of id) to[a] = -1;
        if (n < fs.length) { const J0 = J; for (let g = n, z = 0; ; z++) { const p = new Float32Array(v * 3), q = new Float32Array(v * 3), p0 = new Float32Array(v * 3); id.forEach((a, i) => { for (let c = 0; c < 3; c++) { p0[i * 3 + c] = p[i * 3 + c] = P[a * 3 + c]; q[i * 3 + c] = N[a * 3 + c]; } }); J = J0.slice(); const [k] = S.simplifyWithUpdate(J, p, 3, q, 3, [nw, nw, nw], null, g * 3, err, o.border ? ["LockBorder"] : []); J = J.slice(0, k); const g2 = Math.min(fs.length, Math.ceil(g * 1.7)); if (z < 5 && g2 > g && room >= g2 - g && lost(p0, J0, p, J, le) > (face.has(lab) || dc.has(lab) ? 0.01 : 0.04)) { room -= g2 - g; g = g2; if (g >= fs.length) { J = J0; break; } continue; } id.forEach((a, i) => { for (let c = 0; c < 3; c++) { P[a * 3 + c] = p[i * 3 + c]; N[a * 3 + c] = q[i * 3 + c]; } }); break; } }
        out.push(J.map((a) => id[a])); done.set(lab, out[out.length - 1]);
      }
      for (const [k, d] of dc) if (done.has(k) && done.has(d.base)) lift(P, done.get(k), done.get(d.base), d.gap); Q.dc = new Set(dc.keys());
      I = new Uint32Array(out.reduce((a, r) => a + r.length, 0)); for (const r of out) { I.set(r, cnt); cnt += r.length; }
    } else {
      // 葉のしげった木のように、ほとんどが細かいデコボコの物では、面が全部そこへ取られて、なめらかな幹や枝が 1 本の線までつぶれる。デコボコの所を軽く、なめらかな所を重く数える
      const n = P.length / 3, rg = ringsOf(n, edgesOf(m.T)), ln = (v) => hyp(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]) || 1; let R = new Float32Array(n); for (let v = 0; v < n; v++) { let s = 0, c = 0; const a = v * 3; for (let j = rg.start[v]; j < rg.start[v + 1]; j++) { const b = rg.list[j] * 3; s += 1 - (N[a] * N[b] + N[a + 1] * N[b + 1] + N[a + 2] * N[b + 2]) / (ln(v) * ln(rg.list[j])); c++; } R[v] = c ? s / c : 0; }
      for (let r = 0; r < 8; r++) { const T = new Float32Array(n); for (let v = 0; v < n; v++) { let s = R[v], c = 1; for (let j = rg.start[v]; j < rg.start[v + 1]; j++) { s += R[rg.list[j]]; c++; } T[v] = s / c; } R = T; }
      const md = Float32Array.from(R).sort()[n >> 1]; if (md > 0.04) for (let v = 0; v < n; v++) { const k = Math.max(0.4, Math.min(4, (md * 0.5) / (R[v] + 1e-3))); N[v * 3] *= k; N[v * 3 + 1] *= k; N[v * 3 + 2] *= k; }
      [cnt] = S.simplifyWithUpdate(I, P, 3, N, 3, [nw, nw, nw], null, target * 3, err, fl);
    }
    // L: 元のどの部品の面か(焼き写すときに、別の部品の色を拾わない)
    const pt = o.L ? new Int32Array(m.X.length / 3) : null; if (pt) for (let i = 0; i < m.T.length; i++) pt[m.T[i]] = o.L[(i / 3) | 0]; const T = I.slice(0, cnt); return compact({ X: Float64Array.from(P), T, K: T.slice(), UV: null, C: null, M: new Uint16Array(cnt / 3), L: pt ? Int32Array.from({ length: cnt / 3 }, (_, f) => pt[T[f * 3]]) : null, DC: Q?.dc || null });
  }
  // 材質ごとに、割合をそろえて減らす
  const g = close(m, o.N ? { N: o.N } : {}), out = [], M = []; const at = new Float32Array(g.P.length / 3 * 5), n = g.P.length / 3; for (let i = 0; i < n; i++) { at[i * 5] = g.N[i * 3]; at[i * 5 + 1] = g.N[i * 3 + 1]; at[i * 5 + 2] = g.N[i * 3 + 2]; if (g.UV) { at[i * 5 + 3] = g.UV[i * 2]; at[i * 5 + 4] = g.UV[i * 2 + 1]; } }
  const nw = o.detail ?? 0.5, k = target / F;
  for (const [s, c, mt] of g.G) {
    const I = g.I.slice(s, s + c), tg = Math.max(12, Math.round((c / 3) * k)) * 3; let [r] = S.simplifyWithAttributes(I, g.P, 3, at, 5, [nw, nw, nw, 1, 1], null, tg, err, fl); if (r.length > tg * 1.15) [r] = S.simplifyWithAttributes(I, g.P, 3, at, 5, [nw, nw, nw, 1, 1], null, tg, err, [...fl, "Permissive"]);
    out.push(r); for (let i = 0; i < r.length; i += 3) M.push(mt);
  }
  const I = new Uint32Array(out.reduce((a, r) => a + r.length, 0)); let p = 0; for (const r of out) { I.set(r, p); p += r.length; }
  // 点は元の物だけを使うので、陰影の向きも元のまま
  const r = open({ P: g.P, UV: g.UV, C: g.C, I, M: Uint16Array.from(M) }); if (o.N) { r.CN = new Float32Array(I.length * 3); for (let i = 0; i < I.length; i++) for (let c = 0; c < 3; c++) r.CN[i * 3 + c] = g.N[I[i] * 3 + c]; } return r;
}
// ---------------------------------------------------------------- 展開: 正面・背面・左右・上下のどれに近いかで面を分け、その向きから見た形のまま並べる
// 向き: [法線, 絵の右, 絵の上]
const AX = [[[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]], [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]]];
const D3 = (N, f, a) => N[f * 3] * a[0] + N[f * 3 + 1] * a[1] + N[f * 3 + 2] * a[2];
function frameOf(n) { const l = hyp(...n) || 1, z = n.map((v) => v / l), up = Math.abs(z[1]) > 0.9 ? [0, 0, z[1] > 0 ? -1 : 1] : [0, 1, 0], x = [up[1] * z[2] - up[2] * z[1], up[2] * z[0] - up[0] * z[2], up[0] * z[1] - up[1] * z[0]], q = hyp(...x) || 1; for (let i = 0; i < 3; i++) x[i] /= q; return [z, x, [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]]]; }
export function charts(m, o = {}) {
  const T = m.T, X = m.X, F = T.length / 3, { N, A } = faceN(m), ed = edgesOf(T), nb = new Int32Array(F * 3).fill(-1);
  for (let h = 0; h < T.length; h++) { const e = ed.he[h]; if (ed.cnt[e] === 2) nb[h] = ((ed.one[e] === h ? ed.nx[h] : ed.one[e]) / 3) | 0; }
  let B = N; for (let k = 0; k < 6; k++) { const G = new Float32Array(F * 3); for (let f = 0; f < F; f++) { let x = B[f * 3] * A[f], y = B[f * 3 + 1] * A[f], z = B[f * 3 + 2] * A[f]; for (let c = 0; c < 3; c++) { const g = nb[f * 3 + c]; if (g >= 0) { x += B[g * 3] * A[g]; y += B[g * 3 + 1] * A[g]; z += B[g * 3 + 2] * A[g]; } } const l = hyp(x, y, z) || 1; G[f * 3] = x / l; G[f * 3 + 1] = y / l; G[f * 3 + 2] = z / l; } B = G; }
  // lab: 面ごとの部位(髪・顔・胴など)。あるときは、部位ごとに前と後ろの 2 枚に開く
  const LB = o.lab || null, L = new Int8Array(F), bias = LB ? [1, 1, 0, 0, 0, 0] : [1.15, 1.1, 1, 1, 0.9, 0.9], low = LB ? -0.35 : 0.08, sm = LB ? 40 : 6; for (let f = 0; f < F; f++) { let b = -9; for (let i = 0; i < (LB ? 2 : 6); i++) { const v = D3(B, f, AX[i][0]) * bias[i]; if (v > b) { b = v; L[f] = i; } } }
  const ok = (f, i) => D3(N, f, AX[i][0]) > (LB ? -0.35 : 0.25);
  for (let k = 0; k < sm; k++) for (let f = 0; f < F; f++) { const a = nb[f * 3] >= 0 ? L[nb[f * 3]] : -1, b = nb[f * 3 + 1] >= 0 ? L[nb[f * 3 + 1]] : -1, c = nb[f * 3 + 2] >= 0 ? L[nb[f * 3 + 2]] : -1, v = a >= 0 && (a === b || a === c) ? a : b >= 0 && b === c ? b : -1; if (v >= 0 && v !== L[f] && ok(f, v)) L[f] = v; }
  // 小さなまとまりは、となりのまとまりに入れる
  const tot = A.reduce((s, v) => s + v, 0), Q = new Int32Array(F); const comp = (fn) => { const seen = new Uint8Array(F); for (let s = 0; s < F; s++) { if (seen[s]) continue; let h = 0, t = 0; Q[t++] = s; seen[s] = 1; while (h < t) { const f = Q[h++]; for (let c = 0; c < 3; c++) { const g = nb[f * 3 + c]; if (g >= 0 && !seen[g] && L[g] === L[s] && (!LB || LB[g] === LB[s])) { seen[g] = 1; Q[t++] = g; } } } fn(Q.subarray(0, t)); } };
  for (let k = 0; k < 3; k++) comp((q) => { let a = 0; for (const f of q) a += A[f]; if (a > tot * 0.0015) return; const w = new Float64Array(6); for (const f of q) for (let c = 0; c < 3; c++) { const g = nb[f * 3 + c]; if (g >= 0 && L[g] !== L[f]) w[L[g]] += Math.sqrt(A[f]); } let b = -1; for (let i = 0; i < 6; i++) if (w[i] > 0 && (b < 0 || w[i] > w[b])) b = i; if (b < 0) return; let bad = 0; for (const f of q) if (D3(N, f, AX[b][0]) < (LB ? -0.3 : 0.12)) bad += A[f]; if (bad < a * (LB ? 0.3 : 0.08)) { const to = b; for (const f of q) L[f] = to; } });
  // まとまりごとに、重なる面・裏向きの面を別のまとまりへ分ける
  const out = [], rest = []; const D = diagOf(X), cell = D / (o.grid || 900), P2 = (v, fr) => [X[v * 3] * fr[1][0] + X[v * 3 + 1] * fr[1][1] + X[v * 3 + 2] * fr[1][2], X[v * 3] * fr[2][0] + X[v * 3 + 1] * fr[2][1] + X[v * 3 + 2] * fr[2][2]];
  const grow = (list, fr) => {
    // となりへ広げながら置いていく。もう別の離れた面が置いてある所なら、次の回へ回す
    const inn = new Map(); for (const f of list) inn.set(f, 0); const later = [];
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; const uv = new Map(); for (const f of list) for (let c = 0; c < 3; c++) { const v = T[f * 3 + c]; if (!uv.has(v)) { const p = P2(v, fr); uv.set(v, p); if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; } }
    const w = Math.ceil((x1 - x0) / cell) + 2, h = Math.ceil((y1 - y0) / cell) + 2, own = new Int32Array(w * h).fill(-1), dep = new Float32Array(w * h), slo = (f) => { const c = Math.max(0.08, D3(N, f, fr[0])); return Math.min(8, Math.sqrt(1 - Math.min(1, c * c)) / c); }, touch = (f, g) => { for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) if (T[f * 3 + a] === T[g * 3 + b]) return true; return false; }, dz = (f, a, b) => { let s = 0; for (let c = 0; c < 3; c++) { const v = T[f * 3 + c]; s += (X[v * 3] * fr[0][0] + X[v * 3 + 1] * fr[0][1] + X[v * 3 + 2] * fr[0][2]) / 3; } return s; };
    const put = (f) => {
      if (D3(N, f, fr[0]) < low) return false; const p = [0, 1, 2].map((c) => uv.get(T[f * 3 + c])), d = dz(f), sf = slo(f); const cs = [];
      const ax = Math.floor((Math.min(p[0][0], p[1][0], p[2][0]) - x0) / cell), bx = Math.floor((Math.max(p[0][0], p[1][0], p[2][0]) - x0) / cell), ay = Math.floor((Math.min(p[0][1], p[1][1], p[2][1]) - y0) / cell), by = Math.floor((Math.max(p[0][1], p[1][1], p[2][1]) - y0) / cell);
      const den = (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[2][0] - p[0][0]) * (p[1][1] - p[0][1]);
      for (let y = ay; y <= by; y++) for (let x = ax; x <= bx; x++) { if (bx > ax || by > ay) { const qx = x0 + (x + 0.5) * cell, qy = y0 + (y + 0.5) * cell, u = ((qx - p[0][0]) * (p[2][1] - p[0][1]) - (p[2][0] - p[0][0]) * (qy - p[0][1])) / den, v = ((p[1][0] - p[0][0]) * (qy - p[0][1]) - (qx - p[0][0]) * (p[1][1] - p[0][1])) / den; if (u < -1e-6 || v < -1e-6 || u + v > 1.000001) continue; } const i = y * w + x; if (own[i] >= 0 && !touch(f, own[i]) && Math.abs(dep[i] - d) > cell * (0.8 + 0.9 * (sf + slo(own[i]))) + Math.sqrt(A[f]) * 0.8 * sf) return false; cs.push(i); }
      for (const i of cs) { own[i] = f; dep[i] = d; } return true;
    };
    const res = [];
    for (const s of list) { if (inn.get(s)) continue; const q = [s], got = []; inn.set(s, 1); for (let i = 0; i < q.length; i++) { const f = q[i]; if (!put(f)) { later.push(f); continue; } got.push(f); for (let c = 0; c < 3; c++) { const g = nb[f * 3 + c]; if (g >= 0 && inn.get(g) === 0) { inn.set(g, 1); q.push(g); } } } if (got.length) res.push(got); }
    return { res, later, uv };
  };
  const byL = [[], [], [], [], [], []]; for (let f = 0; f < F; f++) byL[L[f]].push(f);
  comp((q) => { let fr = AX[L[q[0]]], list = Array.from(q).sort((a, b) => D3(N, b, fr[0]) - D3(N, a, fr[0])); list = [list[0], ...Array.from(q)]; list = [...new Set(list)]; const r = grow(list, fr); for (const g of r.res) out.push({ f: g, fr }); for (const f of r.later) rest.push(f); });
  // 部位ごとに開くとき: 重なって残った面のうち、小さな物は、となりのまとまりに入れる。大きな物(重なった布など)だけを、別の 1 枚にする
  if (LB) {
    const own = new Int32Array(F).fill(-1), put = (i, q) => { for (const f of q) own[f] = i; }; out.forEach((c, i) => put(i, c.f));
    const small = (lim) => { const w = new Float64Array(out.length); let ch = 0; const od = out.map((c, i) => [c.f.reduce((a, f) => a + A[f], 0), i]).sort((a, b) => a[0] - b[0]); for (const [a, i] of od) { if (a > tot * lim) break; if (!out[i].f.length) continue; const n = new Map(); for (const f of out[i].f) for (let c = 0; c < 3; c++) { const g = nb[f * 3 + c], j = g >= 0 ? own[g] : -1; if (j >= 0 && j !== i) n.set(j, (n.get(j) || 0) + (LB[g] === LB[f] ? 1 : 0.2) * Math.sqrt(A[f])); } if (!n.size) continue; const j = [...n].sort((x, y) => y[1] - x[1])[0][0]; put(j, out[i].f); out[j].f = out[j].f.concat(out[i].f); out[i].f = []; ch++; } void w; return ch; };
    for (let k = 0; k < 6 && rest.length; k++) {
      const list = rest.splice(0), set = new Set(list), seen = new Set(); for (const s of list) { if (seen.has(s)) continue; const q = [s], n = [0, 0, 0]; let a = 0; seen.add(s); for (let i = 0; i < q.length; i++) { const f = q[i]; a += A[f]; for (let c = 0; c < 3; c++) { n[c] += N[f * 3 + c] * A[f]; const g = nb[f * 3 + c]; if (g >= 0 && set.has(g) && !seen.has(g) && LB[g] === LB[f]) { seen.add(g); q.push(g); } } } const fr = Math.abs(n[2]) > 0.3 * hyp(...n) ? AX[n[2] >= 0 ? 0 : 1] : frameOf(hyp(...n) > 0 ? n : [N[s * 3], N[s * 3 + 1], N[s * 3 + 2]]); if (a < tot * 0.0006 || k === 5) { put(out.length, q); out.push({ f: q, fr }); continue; } const r = grow(q, fr); for (const g of r.res) { put(out.length, g); out.push({ f: g, fr }); } for (const f of r.later) rest.push(f); }
    }
    for (let k = 0; k < 12 && small(0.0012); k++); const keep = out.filter((c) => c.f.length); out.length = 0; out.push(...keep);
  }
  for (let k = 0; k < 40 && rest.length; k++) {
    const list = rest.splice(0), set = new Set(list), seen = new Set(); for (const s of list) { if (seen.has(s)) continue; const q = [s]; seen.add(s); const n = [0, 0, 0]; for (let i = 0; i < q.length; i++) { const f = q[i]; for (let c = 0; c < 3; c++) { n[c] += N[f * 3 + c] * A[f]; const g = nb[f * 3 + c]; if (g >= 0 && set.has(g) && !seen.has(g) && (N[g * 3] * n[0] + N[g * 3 + 1] * n[1] + N[g * 3 + 2] * n[2]) > 0.35 * hyp(...n)) { seen.add(g); q.push(g); } } } const fr = frameOf(hyp(...n) > 0 ? n : [N[s * 3], N[s * 3 + 1], N[s * 3 + 2]]); if (k >= 38 || q.length === 1) { out.push({ f: q, fr }); continue; } const r = grow(q, fr); for (const g of r.res) out.push({ f: g, fr }); for (const f of r.later) rest.push(f); }
  }
  if (LB) for (const c of out) c.P = relax(m, c, P2, LB); return { list: out, P2 };
}
// 横を向いた面は、まっすぐ写すと細くつぶれるので、辺の長さが元の形と同じになるように、外へ広げる
function relax(m, c, P2, LB) {
  const { X, T } = m, id = new Map(), U = [], vs = []; for (const f of c.f) for (let k = 0; k < 3; k++) { const v = T[f * 3 + k]; if (!id.has(v)) { id.set(v, vs.length); vs.push(v); const p = P2(v, c.fr); U.push(p[0], p[1]); } }
  const n = vs.length, P = Float64Array.from(U), es = new Map(), a = [], b = [], l = [], tr = new Int32Array(c.f.length * 3), ta = new Float64Array(c.f.length); c.f.forEach((f, j) => { const q = [0, 1, 2].map((k) => id.get(T[f * 3 + k])); tr.set(q, j * 3); const e = [1, 2].map((k) => [0, 1, 2].map((d) => X[T[f * 3 + k] * 3 + d] - X[T[f * 3] * 3 + d])); ta[j] = hyp(e[0][1] * e[1][2] - e[0][2] * e[1][1], e[0][2] * e[1][0] - e[0][0] * e[1][2], e[0][0] * e[1][1] - e[0][1] * e[1][0]) / 2; for (let k = 0; k < 3; k++) { const x = Math.min(q[k], q[(k + 1) % 3]), y = Math.max(q[k], q[(k + 1) % 3]), key = x * n + y; if (es.has(key)) continue; es.set(key, 1); a.push(x); b.push(y); l.push(hyp(X[vs[x] * 3] - X[vs[y] * 3], X[vs[x] * 3 + 1] - X[vs[y] * 3 + 1], X[vs[x] * 3 + 2] - X[vs[y] * 3 + 2])); } });
  if (n > 3) { const E = a.length, W = new Float64Array(n), G = new Float64Array(n * 2), it = Math.min(400, 40 + Math.round(Math.sqrt(n) * 2)); for (let k = 0; k < it; k++) {
    W.fill(0); G.fill(0); for (let e = 0; e < E; e++) { const i = a[e] * 2, j = b[e] * 2, x = P[j] - P[i], y = P[j + 1] - P[i + 1], d = hyp(x, y) || 1e-12, s = ((d - l[e]) / d) * 0.5; G[i] += x * s; G[i + 1] += y * s; G[j] -= x * s; G[j + 1] -= y * s; W[a[e]]++; W[b[e]]++; }
    // 裏返った面を、表に戻す
    for (let j = 0; j < ta.length; j++) { const p = tr[j * 3] * 2, q = tr[j * 3 + 1] * 2, r = tr[j * 3 + 2] * 2, ar = ((P[q] - P[p]) * (P[r + 1] - P[p + 1]) - (P[r] - P[p]) * (P[q + 1] - P[p + 1])) / 2; if (ar > ta[j] * 0.1) continue; const g = [P[q + 1] - P[r + 1], P[r] - P[q], P[r + 1] - P[p + 1], P[p] - P[r], P[p + 1] - P[q + 1], P[q] - P[p]], s2 = g.reduce((s, v) => s + v * v, 0) / 4 || 1e-12, z = Math.min(1, (ta[j] * 0.1 - ar) / s2) * 0.5 * 2; [p, q, r].forEach((o, h) => { G[o] += g[h * 2] * z; G[o + 1] += g[h * 2 + 1] * z; W[o / 2]++; }); }
    for (let v = 0; v < n; v++) { const w = 1.6 / (W[v] || 1); P[v * 2] += G[v * 2] * w; P[v * 2 + 1] += G[v * 2 + 1] * w; } } }
  const M = new Map(); vs.forEach((v, i) => M.set(v, [P[i * 2], P[i * 2 + 1]])); return M;
}
// 並べる: まとまりの形(升目)どうしが重ならないように、下から詰める。size = 絵の大きさ、pad = すき間(画素)
export function pack(m, ch, size, pad = 4, big = null) {
  const T = m.T, cell = Math.max(2, Math.round(size / 512)), G = Math.floor(size / cell), pd0 = Math.ceil(pad / 2 / cell + 0.01), C = ch.list.map(({ f, fr, P: MP }) => {
    const id = new Map(), U = []; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, ar = 0; for (const g of f) { const q = []; for (let c = 0; c < 3; c++) { const v = T[g * 3 + c]; if (!id.has(v)) { id.set(v, U.length / 2); const p = MP ? MP.get(v) : ch.P2(v, fr); U.push(p[0], p[1]); if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; } q.push(id.get(v)); } ar += Math.abs((U[q[1] * 2] - U[q[0] * 2]) * (U[q[2] * 2 + 1] - U[q[0] * 2 + 1]) - (U[q[2] * 2] - U[q[0] * 2]) * (U[q[1] * 2 + 1] - U[q[0] * 2 + 1])) / 2; } return { f, id, U, x0, y0, w: x1 - x0, h: y1 - y0, ar };
  });
  // 細かく描いてある所(顔・髪など)は、大きく取る
  if (big) for (const c of C) { let a = 0, w = 0; const { A } = (pack.fa ||= faceN(m)); for (const g of c.f) { a += A[g]; w += A[g] * big[g]; } const k = a > 0 ? w / a : 1; for (let i = 0; i < c.U.length; i++) c.U[i] *= k; c.x0 *= k; c.y0 *= k; c.w *= k; c.h *= k; c.ar *= k * k; } pack.fa = null;
  const tot = C.reduce((s, c) => s + c.ar, 0) || 1; C.sort((a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h)); let k = Math.min(Math.sqrt((size * size * 0.8) / tot), (size - pad * 2) / C.reduce((a, c) => Math.max(a, c.w, c.h), 1e-9));
  const W = Math.ceil(G / 32) + 1; let pd = pd0, done = false;
  // まとまりを升目にする(rot: 横向き)
  const mask = (c, rot) => {
    const w = Math.ceil((c.w * k) / cell) + 1 + pd * 2, h = Math.ceil((c.h * k) / cell) + 1 + pd * 2, mw = rot ? h : w, mh = rot ? w : h, ww = Math.ceil(mw / 32), R = new Uint32Array(ww * mh), set = (x, y) => { for (let dy = -pd; dy <= pd; dy++) for (let dx = -pd; dx <= pd; dx++) { const a = rot ? y + dy : x + dx, b = rot ? x + dx : y + dy; if (a >= 0 && b >= 0 && a < mw && b < mh) R[b * ww + (a >> 5)] |= 1 << (a & 31); } };
    const s = k / cell; for (const g of c.f) {
      const p = [0, 1, 2].map((q) => { const i = c.id.get(T[g * 3 + q]); return [(c.U[i * 2] - c.x0) * s + pd, (c.h - (c.U[i * 2 + 1] - c.y0)) * s + pd]; }), ay = Math.floor(Math.min(p[0][1], p[1][1], p[2][1])), by = Math.floor(Math.max(p[0][1], p[1][1], p[2][1]));
      for (let y = ay; y <= by; y++) { let l = Infinity, r = -Infinity; for (let e = 0; e < 3; e++) { const a = p[e], b = p[(e + 1) % 3]; if (a[1] >= y && a[1] <= y + 1) { l = Math.min(l, a[0]); r = Math.max(r, a[0]); } for (const t of [y, y + 1]) if ((a[1] - t) * (b[1] - t) < 0) { const x = a[0] + ((b[0] - a[0]) * (t - a[1])) / (b[1] - a[1]); l = Math.min(l, x); r = Math.max(r, x); } } for (let x = Math.floor(l); x <= Math.floor(r); x++) set(x, y); }
    }
    return { R, ww, w: mw, h: mh };
  };
  // 細かい部品がとても多くて入りきらないときは、すき間をせまくして入れる
  for (let tr = 0; tr < 160; tr++, k *= 0.955) {
    if (tr === 40) pd = Math.min(pd, 1); if (tr === 70) pd = 0;
    const O = new Uint32Array(W * G), hint = new Map(); let fail = false;
    for (const c of C) {
      const ms = [mask(c, false)]; if (Math.abs(ms[0].w - ms[0].h) > 1) ms.push(mask(c, true)); let best = null;
      ms.forEach((q, rot) => {
        if (q.w > G || q.h > G) return; const hk = `${Math.ceil(Math.log2(q.w) * 2)},${Math.ceil(Math.log2(q.h) * 2)}`, y0 = hint.get(hk) || 0;
        for (let y = y0; y + q.h <= G && (!best || y + q.h < best.y + best.q.h); y++) { let hit = false; for (let x = 0; x + q.w <= G; x++) { const sh = x & 31, wx = x >> 5; let bad = false; for (let r = 0; r < q.h && !bad; r++) { const o0 = (y + r) * W + wx; for (let i = 0; i < q.ww; i++) { const v = q.R[r * q.ww + i]; if (!v) continue; if (O[o0 + i] & (v << sh) || (sh && O[o0 + i + 1] & (v >>> (32 - sh)))) { bad = true; break; } } } if (!bad) { best = { q, rot, x, y }; hit = true; break; } } if (hit) { if (y > y0 + 6) hint.set(hk, y - 6); break; } }
      });
      if (!best) { fail = true; break; }
      const { q, x, y } = best, sh = x & 31, wx = x >> 5; for (let r = 0; r < q.h; r++) for (let i = 0; i < q.ww; i++) { const v = q.R[r * q.ww + i], o0 = (y + r) * W + wx + i; O[o0] |= v << sh; if (sh) O[o0 + 1] |= v >>> (32 - sh); } c.at = best;
    }
    if (!fail) { done = true; break; }
  }
  if (!done) throw new Error("部品が多すぎて、絵に並べられませんでした。絵の大きさを大きくしてください");
  // 面の角ごとの絵の位置
  const uv = [], K = new Uint32Array(T.length); let n = 0;
  for (const c of C) { const { x, y, rot } = c.at, n0 = n; for (let i = 0; i < c.U.length / 2; i++) { const a = (c.U[i * 2] - c.x0) * k + pd * cell, b = (c.h - (c.U[i * 2 + 1] - c.y0)) * k + pd * cell; uv.push((x * cell + (rot ? b : a)) / size, (y * cell + (rot ? a : b)) / size); n++; } for (const g of c.f) for (let q = 0; q < 3; q++) K[g * 3 + q] = n0 + c.id.get(T[g * 3 + q]); }
  return { UV: Float32Array.from(uv), K, scale: k, n: C.length };
}
export function unwrap(m, size, o = {}) {
  let ch = charts(m, o), r = pack(m, ch, size, o.pad ?? 6, o.big);
  // 顔に貼った板(口・まつ毛など)は線が細いので、元の絵と同じ細かさになるまで大きく取り直す(粗いと、線そのものが消える)
  if (m.DC?.size && m.L && o.big?.den) for (let k = 0; k < 2; k++) { let ch2 = false; for (let f = 0; f < o.big.length; f++) if (m.DC.has(m.L[f])) { const w = Math.min(12, (o.big.den[f] * 1.7) / r.scale); if (w > o.big[f] * 1.1) { o.big[f] = w; ch2 = true; } } if (!ch2) break; ch = charts(m, o); r = pack(m, ch, size, o.pad ?? 6, o.big); }
  m.UV = r.UV; m.K = r.K; m.C = null; m.M = new Uint16Array(m.T.length / 3); return r; }

// ---------------------------------------------------------------- いちばん近い面を探す(箱の木)
export function tree(P, I) {
  const F = I.length / 3, ix = new Uint32Array(F), C = new Float32Array(F * 3), B = new Float32Array(F * 6); for (let f = 0; f < F; f++) { ix[f] = f; for (let c = 0; c < 3; c++) { const a = P[I[f * 3] * 3 + c], b = P[I[f * 3 + 1] * 3 + c], d = P[I[f * 3 + 2] * 3 + c]; B[f * 6 + c] = Math.min(a, b, d); B[f * 6 + 3 + c] = Math.max(a, b, d); C[f * 3 + c] = (B[f * 6 + c] + B[f * 6 + 3 + c]) / 2; } }
  const cap = Math.max(1, F * 2), box = new Float32Array(cap * 6), lo = new Uint32Array(cap), ct = new Uint32Array(cap), kid = new Uint32Array(cap); let n = 1; lo[0] = 0; ct[0] = F; const st = [0];
  while (st.length) {
    const q = st.pop(), s = lo[q], e = s + ct[q], b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], cb = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (let i = s; i < e; i++) { const f = ix[i]; for (let c = 0; c < 3; c++) { if (B[f * 6 + c] < b[c]) b[c] = B[f * 6 + c]; if (B[f * 6 + 3 + c] > b[c + 3]) b[c + 3] = B[f * 6 + 3 + c]; const v = C[f * 3 + c]; if (v < cb[c]) cb[c] = v; if (v > cb[c + 3]) cb[c + 3] = v; } } box.set(b, q * 6);
    if (e - s <= 4) continue; let ax = 0; for (let c = 1; c < 3; c++) if (cb[c + 3] - cb[c] > cb[ax + 3] - cb[ax]) ax = c; const mid = (cb[ax] + cb[ax + 3]) / 2; let i = s, j = e - 1; while (i <= j) { if (C[ix[i] * 3 + ax] < mid) i++; else { const t = ix[i]; ix[i] = ix[j]; ix[j--] = t; } }
    if (i === s || i === e) i = (s + e) >> 1; const k = n; n += 2; kid[q] = k; ct[q] = 0; lo[k] = s; ct[k] = i - s; lo[k + 1] = i; ct[k + 1] = e - i; st.push(k, k + 1);
  }
  return { P, I, ix, box, lo, ct, kid };
}
const R0 = { f: -1, d: 0, u: 0, v: 0, w: 0 };
// 点 (x,y,z) にいちばん近い面。nx..: 向き(逆を向いた面は選びにくくする)、hint: はじめに調べる面
export function nearest(t, x, y, z, nx, ny, nz, NF, hint = -1, far = Infinity, skip = null) {
  const { P, I, ix, box, lo, ct, kid } = t, r = R0; r.f = -1; r.d = far;
  const tri = (f) => {
    if (skip && skip(f)) return; let pen = 1; if (NF) { const d = NF[f * 3] * nx + NF[f * 3 + 1] * ny + NF[f * 3 + 2] * nz; if (d < 0.1) pen = d < -0.3 ? 60 : 8; }
    const a = I[f * 3] * 3, b = I[f * 3 + 1] * 3, c = I[f * 3 + 2] * 3, ax = P[a], ay = P[a + 1], az = P[a + 2], e0 = P[b] - ax, e1 = P[b + 1] - ay, e2 = P[b + 2] - az, g0 = P[c] - ax, g1 = P[c + 1] - ay, g2 = P[c + 2] - az, p0 = x - ax, p1 = y - ay, p2 = z - az;
    const d1 = e0 * p0 + e1 * p1 + e2 * p2, d2 = g0 * p0 + g1 * p1 + g2 * p2, A = e0 * e0 + e1 * e1 + e2 * e2, H = e0 * g0 + e1 * g1 + e2 * g2, Cc = g0 * g0 + g1 * g1 + g2 * g2, d3 = d1 - A, d4 = d2 - H, d5 = d1 - H, d6 = d2 - Cc; let u, v;
    if (d1 <= 0 && d2 <= 0) { u = 0; v = 0; } else if (d3 >= 0 && d4 <= d3) { u = 1; v = 0; } else if (d6 >= 0 && d5 <= d6) { u = 0; v = 1; }
    else { const vc = d1 * d4 - d3 * d2, vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4; if (vc <= 0 && d1 >= 0 && d3 <= 0) { u = d1 / (d1 - d3); v = 0; } else if (vb <= 0 && d2 >= 0 && d6 <= 0) { u = 0; v = d2 / (d2 - d6); } else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { v = (d4 - d3) / (d4 - d3 + (d5 - d6)); u = 1 - v; } else { const dn = 1 / (va + vb + vc); u = vb * dn; v = vc * dn; } }
    if (!(u >= 0) || !(v >= 0)) return; const q0 = p0 - e0 * u - g0 * v, q1 = p1 - e1 * u - g1 * v, q2 = p2 - e2 * u - g2 * v, d = (q0 * q0 + q1 * q1 + q2 * q2) * pen + (pen > 1 ? 1e-9 : 0); if (d < r.d) { r.d = d; r.f = f; r.u = u; r.v = v; r.w = 1 - u - v; }
  };
  const bd = (q) => { const i = q * 6; let s = 0, d; d = box[i] - x; if (d > 0) s += d * d; else { d = x - box[i + 3]; if (d > 0) s += d * d; } d = box[i + 1] - y; if (d > 0) s += d * d; else { d = y - box[i + 4]; if (d > 0) s += d * d; } d = box[i + 2] - z; if (d > 0) s += d * d; else { d = z - box[i + 5]; if (d > 0) s += d * d; } return s; };
  if (hint >= 0) tri(hint); let sp = 0; ST[sp++] = 0; SD[0] = bd(0);
  while (sp) { const q = ST[--sp]; if (SD[sp] >= r.d) continue; if (ct[q]) { for (let i = lo[q], e = i + ct[q]; i < e; i++) tri(ix[i]); continue; } const a = kid[q], da = bd(a), db = bd(a + 1); if (da < db) { if (db < r.d) { ST[sp] = a + 1; SD[sp++] = db; } if (da < r.d) { ST[sp] = a; SD[sp++] = da; } } else { if (da < r.d) { ST[sp] = a; SD[sp++] = da; } if (db < r.d) { ST[sp] = a + 1; SD[sp++] = db; } } }
  return r;
}
const ST = new Uint32Array(256), SD = new Float64Array(256);

// ---------------------------------------------------------------- 離れて浮いた小さなかけら。目・ボタン・飾りのように、体にくっついた部品と、自分だけの材質を持つ部品は残す
// pct = かけらとみなす大きさ(全体の %)。keep: 面ごとに残す = 1、n: かけらの数、min: 残した小さな部品のうち、いちばん小さい物の大きさ(%)
export function strays(m, pct) {
  const { X, T } = m, F = T.length / 3, keep = new Uint8Array(F).fill(1), p = partsOfMesh(m), N = p.N, res = { keep, n: 0, min: Infinity }; if (!(pct > 0) || N < 2) return res;
  const D = diagOf(X), lim = (pct / 100) * D, near = D * 0.002, tiny = D * 0.003, B = new Float64Array(N * 6), sz = new Float64Array(N); for (let i = 0; i < N * 6; i++) B[i] = i % 6 < 3 ? Infinity : -Infinity;
  for (let i = 0; i < T.length; i++) { const k = p.of[(i / 3) | 0] * 6, v = T[i] * 3; for (let c = 0; c < 3; c++) { const x = X[v + c]; if (x < B[k + c]) B[k + c] = x; if (x > B[k + c + 3]) B[k + c + 3] = x; } }
  let big = 0; for (let i = 0; i < N; i++) { sz[i] = hyp(B[i * 6 + 3] - B[i * 6], B[i * 6 + 4] - B[i * 6 + 1], B[i * 6 + 5] - B[i * 6 + 2]); if (sz[i] > sz[big]) big = i; }
  // 1 = 残す、2 = くっついているか調べる、0 = かけら
  const st = new Uint8Array(N), used = new Set(); for (let i = 0; i < N; i++) st[i] = i === big || sz[i] >= lim ? 1 : sz[i] >= tiny ? 2 : 0; for (let f = 0; f < F; f++) if (st[p.of[f]] === 1) used.add(m.M[f]); const own = new Uint8Array(N); for (let f = 0; f < F; f++) if (!used.has(m.M[f])) own[p.of[f]] = 1; for (let i = 0; i < N; i++) if (own[i]) st[i] = 1;
  let ask = []; const fs = new Map(); for (let f = 0; f < F; f++) { const k = p.of[f]; if (st[k] !== 2) continue; let a = fs.get(k); if (!a) { fs.set(k, (a = [])); ask.push(k); } a.push(f); }
  if (ask.length) {
    const P = Float32Array.from(X), idx = (L) => { const I = new Uint32Array(L.length * 3); L.forEach((f, i) => { for (let c = 0; c < 3; c++) I[i * 3 + c] = T[f * 3 + c]; }); return I; };
    const touch = (t, L) => { for (const f of L) { const a = T[f * 3] * 3, b = T[f * 3 + 1] * 3, c = T[f * 3 + 2] * 3, l = Math.max(hyp(X[a] - X[b], X[a + 1] - X[b + 1], X[a + 2] - X[b + 2]), hyp(X[b] - X[c], X[b + 1] - X[c + 1], X[b + 2] - X[c + 2]), hyp(X[c] - X[a], X[c + 1] - X[a + 1], X[c + 2] - X[a + 2])), n = Math.max(1, Math.min(24, Math.ceil(l / near))); for (let i = 0; i <= n; i++) for (let q = 0; q <= n - i; q++) { const u = i / n, v = q / n, w = 1 - u - v; if (nearest(t, X[a] * w + X[b] * u + X[c] * v, X[a + 1] * w + X[b + 1] * u + X[c + 1] * v, X[a + 2] * w + X[b + 2] * u + X[c + 2] * v, 0, 0, 0, null, -1, near * near).f >= 0) return true; } } return false; };
    // くっついた部品に、さらにくっついた部品もたどる
    let base = []; for (let f = 0; f < F; f++) if (st[p.of[f]] === 1) base.push(f);
    while (ask.length && base.length) { const t = tree(P, idx(base)), rest = []; base = []; for (const k of ask) if (touch(t, fs.get(k))) { st[k] = 1; for (const f of fs.get(k)) base.push(f); } else rest.push(k); ask = rest; }
  }
  for (let i = 0; i < N; i++) if (st[i] !== 1) res.n++; else if (i !== big && sz[i] < lim) res.min = Math.min(res.min, (sz[i] / D) * 100);
  for (let f = 0; f < F; f++) keep[f] = st[p.of[f]] === 1 ? 1 : 0; return res;
}

// ---------------------------------------------------------------- 絵の画素を順に回る: fn(画素の番号, 面, u, v, w)。面のふちの半画素も含める
export function eachTexel(UV, I, w, h, fn, from = 0, to = I.length / 3) {
  for (let f = from; f < to; f++) {
    const a = I[f * 3] * 2, b = I[f * 3 + 1] * 2, c = I[f * 3 + 2] * 2, ax = UV[a] * w - 0.5, ay = UV[a + 1] * h - 0.5, bx = UV[b] * w - 0.5, by = UV[b + 1] * h - 0.5, cx = UV[c] * w - 0.5, cy = UV[c + 1] * h - 0.5, den = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay); if (!(Math.abs(den) > 1e-9)) continue;
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), x1 = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx) + 0.5)), y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), y1 = Math.min(h - 1, Math.floor(Math.max(ay, by, cy) + 0.5)), dux = (cy - ay) / den, duy = -(cx - ax) / den, dvx = -(by - ay) / den, dvy = (bx - ax) / den, tu = 0.5 * (Math.abs(dux) + Math.abs(duy)), tv = 0.5 * (Math.abs(dvx) + Math.abs(dvy)), tw = 0.5 * (Math.abs(dux + dvx) + Math.abs(duy + dvy));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { let u = (x - ax) * dux + (y - ay) * duy, v = (x - ax) * dvx + (y - ay) * dvy, t = 1 - u - v; if (u < -tu || v < -tv || t < -tw) continue; const inn = u >= 0 && v >= 0 && t >= 0; if (!inn) { u = Math.max(0, u); v = Math.max(0, v); t = Math.max(0, t); const s = u + v + t; u /= s; v /= s; t /= s; } fn(y * w + x, f, u, v, t, inn); }
  }
}
// 塗られていない画素を、近くの色で埋める(継ぎ目に下地が見えないように)。cov: 1 = 塗った画素
export function gutter(D, cov, w, h, n = 4, steps = 24) {
  let front = []; const put = (i, j) => { for (let c = 0; c < n; c++) D[i * n + c] = D[j * n + c]; cov[i] = 2; };
  for (let i = 0; i < w * h; i++) if (cov[i] === 1) { const x = i % w; if ((x > 0 && !cov[i - 1]) || (x < w - 1 && !cov[i + 1]) || (i >= w && !cov[i - w]) || (i < w * (h - 1) && !cov[i + w])) front.push(i); }
  for (let s = 0; s < steps && front.length; s++) { const nx = []; for (const i of front) { const x = i % w; for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i >= w ? i - w : -1, i < w * (h - 1) ? i + w : -1]) if (j >= 0 && !cov[j]) { put(j, i); nx.push(j); } } front = nx; }
  // 残りは、小さくした絵の色で薄く埋める(縮めて表示したときに、ふちが黒くならない)
  let sum = [0, 0, 0, 0], c = 0; for (let i = 0; i < w * h; i += 7) if (cov[i] === 1) { for (let k = 0; k < n; k++) sum[k] += D[i * n + k]; c++; } if (c) for (let i = 0; i < w * h; i++) if (!cov[i]) for (let k = 0; k < n; k++) D[i * n + k] = sum[k] / c;
}
// 絵から色を取る(なめらかに)。im = { w, h, d(RGBA) }。はみ出しは繰り返し
export function sampleTo(im, u, v, out) {
  const { w, h, d } = im; u = (u - Math.floor(u)) * w - 0.5; v = (v - Math.floor(v)) * h - 0.5; const x = Math.floor(u), y = Math.floor(v), fx = u - x, fy = v - y, x0 = (x + w) % w, x1 = (x + 1) % w, y0 = ((y + h) % h) * w, y1 = ((y + 1) % h) * w, a = (y0 + x0) * 4, b = (y0 + x1) * 4, c = (y1 + x0) * 4, e = (y1 + x1) * 4, k0 = (1 - fx) * (1 - fy), k1 = fx * (1 - fy), k2 = (1 - fx) * fy, k3 = fx * fy;
  for (let i = 0; i < 4; i++) out[i] = d[a + i] * k0 + d[b + i] * k1 + d[c + i] * k2 + d[e + i] * k3;
}
// 透けている絵から色を取る: 見えない画素の色はまぜない
function sampleA(im, u, v, out) {
  const { w, h, d } = im; u = (u - Math.floor(u)) * w - 0.5; v = (v - Math.floor(v)) * h - 0.5; const x = Math.floor(u), y = Math.floor(v), fx = u - x, fy = v - y; let r = 0, g = 0, b = 0, a = 0;
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const q = (((y + j + h) % h) * w + ((x + i + w) % w)) * 4, k = (i ? fx : 1 - fx) * (j ? fy : 1 - fy) * d[q + 3]; r += d[q] * k; g += d[q + 1] * k; b += d[q + 2] * k; a += k; }
  if (a > 0) { out[0] = r / a; out[1] = g / a; out[2] = b / a; } else out[0] = out[1] = out[2] = 0; out[3] = a;
}
const half = (im, al) => { const w = Math.max(1, im.w >> 1), h = Math.max(1, im.h >> 1), d = new Uint8ClampedArray(w * h * 4), r = im.w > 1 ? 4 : 0, b = im.h > 1 ? im.w * 4 : 0, D = im.d; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = (y * 2 * im.w + x * 2) * 4, o = (y * w + x) * 4, L = [a, a + r, a + b, a + b + r], t = al ? L.reduce((s, q) => s + D[q + 3], 0) : 0; for (let c = 0; c < 4; c++) d[o + c] = t && c < 3 ? L.reduce((s, q) => s + D[q + c] * D[q + 3], 0) / t : (D[L[0] + c] + D[L[1] + c] + D[L[2] + c] + D[L[3] + c]) / 4; } return { w, h, d }; };
// 透けている材質(al: 1 = 抜き・2 = 半透明)の、その画素の透け具合(0〜1)。抜きは、境目を 0.5 にそろえる
function clearAt(mt, su, sv, a, px) {
  a = (a / 255) * mt.op; if (mt.am) { sampleTo(mt.am, su, sv, px); a *= px[1] / 255; } const c = mt.cut; if (mt.al === 2) return a < c ? 0 : a; return a < c ? (a / c) * 0.5 : 0.5 + (0.5 * (a - c)) / Math.max(1e-3, 1 - c);
}
// 面ごとの、見えている広さの割合(0〜1)。透けた絵の板(まつ毛・レースなど)の、何も描かれていない面を見分ける
export function shownOf(d, mats) {
  const F = d.I.length / 3, out = new Float32Array(F).fill(1); if (!d.UV || !mats.some((q) => q.al)) return out; const px = [0, 0, 0, 0], q2 = [0, 0, 0, 0], n = 6;
  for (let f = 0; f < F; f++) { const m = mats[d.M ? d.M[f] : 0]; if (!m?.al || !m.map) continue; const a = d.I[f * 3] * 2, b = d.I[f * 3 + 1] * 2, c = d.I[f * 3 + 2] * 2; let k = 0, t = 0; for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) { const u = i / n, v = j / n, w = 1 - u - v; sampleTo(m.map, d.UV[a] * w + d.UV[b] * u + d.UV[c] * v, d.UV[a + 1] * w + d.UV[b + 1] * u + d.UV[c + 1] * v, px); if (clearAt(m, 0, 0, px[3], q2) >= 0.5) k++; t++; } out[f] = k / t; }
  return out;
}
// 絵の透明で形を切り抜いている面(レース・波形のすそなど)を、透明の境目で本当に切る。step = いちばん細かい辺の長さ
export function cutClear(m, mats, step) {
  if (!m.UV || !mats.some((q) => q?.al && q.map)) return 0; const px = [0, 0, 0, 0], q2 = [0, 0, 0, 0], F = m.T.length / 3, X = Array.from(m.X), UV = Array.from(m.UV), T = [], K = [], M = [], sh = shownOf({ UV: m.UV, I: m.K, M: m.M }, mats); let cut = 0;
  const op = (mt, u, v) => { sampleTo(mt.map, u, v, px); return clearAt(mt, 0, 0, px[3], q2) - 0.5; }, mid = (a, b, t) => { const r = new Array(6); for (let i = 0; i < 5; i++) r[i] = a[i] + (b[i] - a[i]) * t; r[5] = -1; r[6] = -1; return r; };
  for (let f = 0; f < F; f++) {
    const mt = mats[m.M[f]], P = [0, 1, 2].map((c) => { const x = m.T[f * 3 + c], k = m.K[f * 3 + c]; return [X[x * 3], X[x * 3 + 1], X[x * 3 + 2], UV[k * 2], UV[k * 2 + 1], x, k]; });
    const put = (a, b, c) => { for (const p of [a, b, c]) { if (p[5] < 0) { p[5] = X.length / 3; X.push(p[0], p[1], p[2]); p[6] = UV.length / 2; UV.push(p[3], p[4]); } T.push(p[5]); K.push(p[6]); } M.push(m.M[f]); };
    if (!mt?.al || !mt.map || sh[f] >= 1) { put(...P); continue; }
    const len = (a, b) => hyp(a[0] - b[0], a[1] - b[1], a[2] - b[2]), L = Math.max(len(P[0], P[1]), len(P[1], P[2]), len(P[2], P[0])), n = Math.max(1, Math.min(96, Math.ceil(L / step))); cut++;
    // 面を n 分割した格子にして、角の透け具合が 0.5 の線で切る
    const G = [], A = []; for (let i = 0; i <= n; i++) { G.push([]); A.push([]); for (let j = 0; j <= n - i; j++) { const u = i / n, v = j / n, w = 1 - u - v, p = i === n ? P[1] : j === n ? P[2] : i + j === 0 ? P[0] : [0, 1, 2, 3, 4].map((q) => P[0][q] * w + P[1][q] * u + P[2][q] * v).concat([-1, -1]); G[i].push(p); A[i].push(op(mt, p[3], p[4])); } }
    const E = new Map(), on = (i, j, k, l) => { const a = i * 1000 + j, b = k * 1000 + l, y = a < b ? a * 1e6 + b : b * 1e6 + a; let r = E.get(y); if (!r) { const s = A[i][j], t = A[k][l]; E.set(y, (r = mid(G[i][j], G[k][l], Math.max(0.02, Math.min(0.98, s / (s - t)))))); } return r; };
    const one = (...Q) => { const s = Q.map(([i, j]) => A[i][j] >= 0), c = s.filter(Boolean).length; if (!c) return; if (c === 3) { put(...Q.map(([i, j]) => G[i][j])); return; }
      const k = c === 1 ? s.indexOf(true) : s.indexOf(false), a = Q[k], b = Q[(k + 1) % 3], e = Q[(k + 2) % 3], ab = on(...a, ...b), ae = on(...a, ...e); if (c === 1) put(G[a[0]][a[1]], ab, ae); else { const B = G[b[0]][b[1]], C = G[e[0]][e[1]]; put(ab, B, C); put(ab, C, ae); } };
    for (let i = 0; i < n; i++) for (let j = 0; j < n - i; j++) { one([i, j], [i + 1, j], [i, j + 1]); if (i + j < n - 1) one([i + 1, j], [i + 1, j + 1], [i, j + 1]); }
  }
  if (!cut) return 0; m.X = Float64Array.from(X); m.UV = Float32Array.from(UV); m.T = Uint32Array.from(T); m.K = Uint32Array.from(K); m.M = Uint16Array.from(M); return cut;
}
// 面ごとの、絵の中での大きさの倍率: 元の絵の細かさ(平均との比)と、立った形なら上の方(顔)を大きめにする
export function texelsOf(m, src, mats) {
  const F = m.T.length / 3, out = new Float32Array(F).fill(1), den = (out.den = new Float32Array(F)), X = m.X, b = boxOf(X), H = b[4] - b[1], up = H > (b[3] - b[0]) * 0.8 && H > (b[5] - b[2]) * 1.5, n = src.I.length / 3, d = new Float32Array(n); let s = 0, w = 0;
  if (src.UV) for (let f = 0; f < n; f++) { const im = mats[src.M ? src.M[f] : 0]?.map; if (!im) continue; const a = src.I[f * 3], c = src.I[f * 3 + 1], e = src.I[f * 3 + 2], P = src.P, U = src.UV, x = [0, 1, 2].map((i) => P[c * 3 + i] - P[a * 3 + i]), y = [0, 1, 2].map((i) => P[e * 3 + i] - P[a * 3 + i]), A = hyp(x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]), t = Math.abs((U[c * 2] - U[a * 2]) * (U[e * 2 + 1] - U[a * 2 + 1]) - (U[e * 2] - U[a * 2]) * (U[c * 2 + 1] - U[a * 2 + 1])) * im.w * im.h; if (!(A > 0)) continue; d[f] = Math.sqrt(t / A); s += d[f] * A; w += A; }
  const av = w ? s / w : 0, t0 = av ? tree(src.P, src.I) : null; let last = -1; for (let f = 0; f < F; f++) { const c = [0, 1, 2].map((i) => (X[m.T[f * 3] * 3 + i] + X[m.T[f * 3 + 1] * 3 + i] + X[m.T[f * 3 + 2] * 3 + i]) / 3); if (t0) { const r = nearest(t0, c[0], c[1], c[2], 0, 0, 0, null, last); last = r.f; if (r.f >= 0) den[f] = d[r.f]; if (r.f >= 0 && d[r.f] > 0) out[f] = Math.max(0.75, Math.min(1.6, d[r.f] / av)); } if (up && c[1] > b[1] + H * 0.8) out[f] = Math.min(2, out[f] * 1.4); } return out;
}
// 面 f の (u, v) が透けて見えないか
export function thruOf(m, mats) { if (!m.UV || !mats.some((q) => q?.al && q.map)) return null; const px = [0, 0, 0, 0], q2 = [0, 0, 0, 0]; return (f, u, v) => { const mt = mats[m.M[f]]; if (!mt?.al || !mt.map) return false; const a = m.K[f * 3] * 2, b = m.K[f * 3 + 1] * 2, c = m.K[f * 3 + 2] * 2, t = 1 - u - v; sampleTo(mt.map, m.UV[a] * t + m.UV[b] * u + m.UV[c] * v, m.UV[a + 1] * t + m.UV[b + 1] * u + m.UV[c + 1] * v, px); return clearAt(mt, 0, 0, px[3], q2) < 0.5; }; }
// 元の形(src)の色を、新しい形(dst)の絵へ写す。src.mats[i] = { map, color:[r,g,b], orm, r, k, al, op, cut, am }。kinds: 写す種類("map"・"orm"・"nor")。cls: 面ごとの透け方
// 同じ部品どうし(dst.L・src.L の番号)だけで写す。o.reach > 0(作り直した形)なら、外側から光線を当てて、はじめに見える色を重ね順どおりに取る
export function bake(dst, src, size, o = {}, prog) {
  const t0 = tree(src.P, src.I), F = src.I.length / 3, NF = new Float32Array(F * 3), SA = new Float32Array(F); for (let f = 0; f < F; f++) { const a = src.I[f * 3] * 3, b = src.I[f * 3 + 1] * 3, c = src.I[f * 3 + 2] * 3, P = src.P, x = (P[b + 1] - P[a + 1]) * (P[c + 2] - P[a + 2]) - (P[b + 2] - P[a + 2]) * (P[c + 1] - P[a + 1]), y = (P[b + 2] - P[a + 2]) * (P[c] - P[a]) - (P[b] - P[a]) * (P[c + 2] - P[a + 2]), z = (P[b] - P[a]) * (P[c + 1] - P[a + 1]) - (P[b + 1] - P[a + 1]) * (P[c] - P[a]), l = hyp(x, y, z) || 1; NF[f * 3] = x / l; NF[f * 3 + 1] = y / l; NF[f * 3 + 2] = z / l; SA[f] = l; }
  const w = size, h = size, cov = new Uint8Array(w * h), out = {}, n = dst.I.length / 3, mats = src.mats, kinds = ["map", ...(mats.some((q) => q.orm) ? ["orm"] : []), ...(o.nor ? ["nor"] : [])]; for (const k of kinds) out[k] = new Uint8ClampedArray(w * h * 4);
  // 縮めて写すときに細かい模様がちらつかないように、半分ずつ小さくした絵を用意する
  const pyr = mats.map((q) => { const r = {}; for (const k of ["map", "orm", "am"]) if (q[k]) { const L = (r[k] = [q[k]]); while (Math.max(L[L.length - 1].w, L[L.length - 1].h) > 32 && L.length < 7) L.push(half(L[L.length - 1], k === "map" && q.al)); } return r; });
  // 元の面の 1 画素の広さ(長さの 2 乗)
  const ST = new Float32Array(F); if (src.UV) for (let f = 0; f < F; f++) { const m = mats[src.M ? src.M[f] : 0], im = m?.map; if (!im) continue; const a = src.I[f * 3] * 2, b = src.I[f * 3 + 1] * 2, c = src.I[f * 3 + 2] * 2, U = src.UV, e = Math.abs((U[b] - U[a]) * (U[c + 1] - U[a + 1]) - (U[c] - U[a]) * (U[b + 1] - U[a + 1])) * im.w * im.h; ST[f] = e > 0 ? SA[f] / e : 0; }
  const px = [0, 0, 0, 0], see = !o.reach && mats.some((q) => q.al), vote = see ? new Uint32Array(n * 3) : null, P = dst.P, N = dst.N, I = dst.I, step = Math.max(1, Math.ceil(n / 60)), LB = dst.L && src.L ? src.L : null;
  // 光線の向きは、となりの面とならした向きにする(面ごとの向きのままだと、角の両側に同じ絵が 2 回写ったり、抜けたりする)
  const area = (f) => { const a = I[f * 3] * 3, b = I[f * 3 + 1] * 3, c = I[f * 3 + 2] * 3, x = P[b] - P[a], y = P[b + 1] - P[a + 1], z = P[b + 2] - P[a + 2], u = P[c] - P[a], v = P[c + 1] - P[a + 1], t = P[c + 2] - P[a + 2]; return hyp(y * t - z * v, z * u - x * t, x * v - y * u); }, K = o.reach ? new Int32Array(I.length) : null, G0 = new Float32Array(n * 3), RN = o.reach ? new Float32Array(I.length * 3) : null; if (RN) { const at = new Map(), use = [], G = new Float32Array(n * 3), W = new Float32Array(n * 3); for (let i = 0; i < I.length; i++) { const p = I[i] * 3, k = `${P[p]},${P[p + 1]},${P[p + 2]}`; let q = at.get(k); if (q === undefined) { at.set(k, (q = use.length)); use.push([]); } K[i] = q; use[q].push(i); } for (let f = 0; f < n; f++) { const e = (i, j) => { const q = [0, 1, 2].map((c) => P[I[f * 3 + j] * 3 + c] - P[I[f * 3 + i] * 3 + c]), l = hyp(...q) || 1; return q.map((x) => x / l); }, a = e(0, 1), b = e(0, 2), x = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], l = hyp(...x); if (!(l > 1e-9)) continue; for (let k = 0; k < 3; k++) { const p = e(k, (k + 1) % 3), r = e(k, (k + 2) % 3); G[f * 3 + k] = x[k] / l; W[f * 3 + k] = Math.acos(Math.max(-1, Math.min(1, p[0] * r[0] + p[1] * r[1] + p[2] * r[2]))) * (o.wide ? area(f) : 1); } } // 面の少ない形では、広い面の向きを重く数える(壁の写す向きが、窓わくの細い斜めの面に引っぱられると、写した絵がゆがむ)
    G0.set(G);
    for (let i = 0; i < I.length; i++) { const f = ((i / 3) | 0) * 3; let x = 0, y = 0, z = 0; for (const j of use[K[i]]) { const g = ((j / 3) | 0) * 3; if (G[f] * G[g] + G[f + 1] * G[g + 1] + G[f + 2] * G[g + 2] < 0.15) continue; /* 窓わくのような、直角の角はならさない */ x += G[g] * W[j]; y += G[g + 1] * W[j]; z += G[g + 2] * W[j]; } const l = hyp(x, y, z); RN[i * 3] = l > 1e-6 ? x / l : N[I[i] * 3]; RN[i * 3 + 1] = l > 1e-6 ? y / l : N[I[i] * 3 + 1]; RN[i * 3 + 2] = l > 1e-6 ? z / l : N[I[i] * 3 + 2]; }
    // 作り直した形の細かい段で、写す向きがばらばらに傾かないように、まわりの向きともならす(急な角は越えない)
    const FA = new Float32Array(n * 3); for (let r = 0; r < (o.even ?? 0); r++) {
      for (let f = 0; f < n; f++) { const a = f * 9; let x = 0, y = 0, z = 0; for (let k = 0; k < 9; k += 3) { x += RN[a + k]; y += RN[a + k + 1]; z += RN[a + k + 2]; } const l = hyp(x, y, z) || 1; FA[f * 3] = x / l; FA[f * 3 + 1] = y / l; FA[f * 3 + 2] = z / l; }
      const R2 = new Float32Array(RN.length); for (let i = 0; i < I.length; i++) { const u = RN[i * 3], v = RN[i * 3 + 1], t = RN[i * 3 + 2]; let x = u * 0.5, y = v * 0.5, z = t * 0.5; for (const j of use[K[i]]) { const g = ((j / 3) | 0) * 3, d = FA[g] * u + FA[g + 1] * v + FA[g + 2] * t; if (d < 0.45) continue; const e = W[j] * d; x += FA[g] * e; y += FA[g + 1] * e; z += FA[g + 2] * e; } const l = hyp(x, y, z) || 1; R2[i * 3] = x / l; R2[i * 3 + 1] = y / l; R2[i * 3 + 2] = z / l; } RN.set(R2);
    } }
  // 家や箱のように、同じ向きの広い面がある物は、写す向きをその面の向きにそろえる(窓わくの斜めの面のところで、写した絵が曲がらないように)
  if (RN && o.wide) { const by = new Map(); let S = 0; for (let f = 0; f < F; f++) { S += SA[f]; const k = [0, 1, 2].map((c) => Math.round(NF[f * 3 + c] * 20)).join(); let q = by.get(k); if (!q) by.set(k, (q = [0, 0, 0, 0])); q[0] += SA[f]; for (let c = 0; c < 3; c++) q[c + 1] += NF[f * 3 + c] * SA[f]; } const D = [...by.values()].filter((q) => q[0] > S * 0.03).sort((a, b) => b[0] - a[0]).slice(0, 24).map((q) => { const l = hyp(q[1], q[2], q[3]) || 1; return [q[1] / l, q[2] / l, q[3] / l]; });
    if (D.length) for (let i = 0; i < RN.length; i += 3) { let b = null, bd = 0.88; for (const d of D) { const e = d[0] * RN[i] + d[1] * RN[i + 1] + d[2] * RN[i + 2]; if (e > bd) { bd = e; b = d; } } if (!b) continue; let t = Math.min(1, (bd - 0.88) / 0.06); t = t * t * (3 - 2 * t); const x = RN[i] * (1 - t) + b[0] * t, y = RN[i + 1] * (1 - t) + b[1] * t, z = RN[i + 2] * (1 - t) + b[2] * t, l = hyp(x, y, z) || 1; RN[i] = x / l; RN[i + 1] = y / l; RN[i + 2] = z / l; }
    // ほとんどが平らな面でできた物(家・箱など)では、主な向きのどれかから見て、手前に何も無い面(屋根のふちの細い板など)は、その向きからまっすぐ写す。となりの広い面に引っぱられて、色がにじまないように。窓わくの内側のように隠れる面は、まわりの面といっしょに写す
    let SD = 0; for (const q of by.values()) if (q[0] > S * 0.03) SD += q[0]; if (SD > S * 0.5) { const t1 = tree(P, I), own = new Array(n).fill(null), at = new Map(), up1 = new Int32Array(n), ar = new Float32Array(n), root = (f) => { while (up1[f] !== f) f = up1[f] = up1[up1[f]]; return f; }; let A = 0; for (let f = 0; f < n; f++) { up1[f] = f; A += area(f); let b = null, bd = 0.62; for (const d of D) { const e = d[0] * G0[f * 3] + d[1] * G0[f * 3 + 1] + d[2] * G0[f * 3 + 2]; if (e > bd) { bd = e; b = d; } } if (!b) continue; const m = [0, 1, 2].map((c) => (P[I[f * 3] * 3 + c] + P[I[f * 3 + 1] * 3 + c] + P[I[f * 3 + 2] * 3 + c]) / 3), up = o.reach * 0.05; if (cast(t1, m[0] + b[0] * up, m[1] + b[1] * up, m[2] + b[2] * up, b[0], b[1], b[2], 1e9, (q) => q !== f, true)) continue; own[f] = b; }
      // つながった広さがごく小さい物(窓の桟の角など)は外す
      for (let f = 0; f < n; f++) if (own[f]) for (let c = 0; c < 3; c++) { const g = K[f * 3 + c], k = g + "|" + D.indexOf(own[f]), e = at.get(k); if (e === undefined) at.set(k, f); else up1[root(f)] = root(e); } for (let f = 0; f < n; f++) if (own[f]) ar[root(f)] += area(f);
      for (let f = 0; f < n; f++) if (own[f] && ar[root(f)] > A * 0.0006) { const b = own[f]; for (let k = 0; k < 9; k += 3) { RN[f * 9 + k] = b[0]; RN[f * 9 + k + 1] = b[1]; RN[f * 9 + k + 2] = b[2]; } } } }
  let last = -1, lab = -1, lod = 0; const other = LB ? (f) => LB[f] !== lab : null, col = [0, 0, 0, 0], one = [0, 0, 0, 0];
  const uvAt = (g, u, v) => { if (!src.UV) return [0, 0]; const a = src.I[g * 3] * 2, b = src.I[g * 3 + 1] * 2, c = src.I[g * 3 + 2] * 2, t = 1 - u - v, U = src.UV; return [U[a] * t + U[b] * u + U[c] * v, U[a + 1] * t + U[b + 1] * u + U[c + 1] * v]; };
  // 元の面 g の (u, v) の色と透け具合
  let rawA = 1; const inkAt = (g, u, v, o2, ta) => { const mi = src.M ? src.M[g] : 0, mt = mats[mi] || mats[0], q = uvAt(g, u, v); lod = 0; if (mt.map) { const L = pyr[mi].map; lod = ST[g] > 0 && ta > 0 ? Math.max(0, Math.min(L.length - 1, Math.round(0.5 * Math.log2(ta / ST[g]) - 0.15))) : 0; (mt.al ? sampleA : sampleTo)(L[lod], q[0], q[1], o2); } else o2[0] = o2[1] = o2[2] = o2[3] = 255; const cl = mt.color || [1, 1, 1], ia = src.I[g * 3], ib = src.I[g * 3 + 1], ic = src.I[g * 3 + 2], t = 1 - u - v; for (let k = 0; k < 3; k++) { o2[k] *= cl[k]; if (src.C) o2[k] *= srgb(src.C[ia * 3 + k] * t + src.C[ib * 3 + k] * u + src.C[ic * 3 + k] * v); } rawA = o2[3] / 255; o2[3] = mt.al ? clearAt(mt, q[0], q[1], o2[3], px) : 1; return mt; };
  // 外側から光線を当てて、はじめに見える色を col へ入れる。どの面のどこに当たったかは rg へ
  // 髪とそれ以外を別々に作った形では、顔・体の面に髪の色を写さない。髪の面には、毛先のすき間から見える肌の色も写す(毛先の形が残る)
  let gf = -1; const GS = dst.G2 && src.G2, not = GS ? (q) => !gf && GS[q] === 1 : null;
  const rg = { g: -1, u: 0, v: 0, mt: null }, ray = (X, Y, Z, nx, ny, nz, ta) => {
    let g = -1, gu = 0, gv = 0, mt = null;
        // 外側から内へ。透けている所は、奥の色と重ねる
        // 面を大きく減らすと、新しい面が元の面より中へ沈む(閉じたまぶたの下など)。上に外向きの元の面があれば、その上から光線を当てる
        let R = o.reach; if (o.sink > R) { let at = R * 0.5; for (let k = 0; k < 6; k++) { const u2 = cast(t0, X + nx * at, Y + ny * at, Z + nz * at, nx, ny, nz, o.sink - at, not ? (q) => !not(q) : null); if (!u2) break; const d = NF[u2.f * 3] * nx + NF[u2.f * 3 + 1] * ny + NF[u2.f * 3 + 2] * nz; if (d < 0.15) break; at += u2.t + R * 0.05; R = Math.max(R, at); } }
        const deep = R + Math.max(R * 1.4, o.sink || 0, o.deep || 0); /* 減らした面が元の面より外へ出ている所(あごの先など)は、その分だけ奥まで見る */ let r0 = 0, g3 = 0, b3 = 0, left = 1, held = null; let from = 0; for (let k = 0; k < 24 && left > 0.02; k++) { const c2 = cast(t0, X + nx * (R - from), Y + ny * (R - from), Z + nz * (R - from), -nx, -ny, -nz, deep - from, (q) => (q !== g || from === 0) && !not?.(q)); if (!c2 || (from + c2.t > R * 2.4 && NF[c2.f * 3] * nx + NF[c2.f * 3 + 1] * ny + NF[c2.f * 3 + 2] * nz < 0.3)) break; g = c2.f; gu = c2.u; gv = c2.v; from += c2.t + R * 1e-4; if (o.seen && o.seen[g] !== 1) { if ((o.seen[g] === 2 || R === o.reach) && !held && left === 1) { mt = inkAt(g, gu, gv, one, ta); if (one[3] >= 0.5) held = { g, u: gu, v: gv, mt, at: from, c: one.slice() }; } continue; } /* 外から見えない面(口の中・まぶたの下)は飛ばす。ただし、見えている髪の束の一部なら、ずっと奥の肌より、その束の色を取る */ if (held && from - held.at > o.reach * 0.6) { r0 = held.c[0]; g3 = held.c[1]; b3 = held.c[2]; left = 0; g = held.g; gu = held.u; gv = held.v; mt = held.mt; break; } mt = inkAt(g, gu, gv, one, ta); const e = mt.al === 1 ? (lod > 0 && !mt.am ? rawA : one[3] >= 0.5 ? 1 : 0) : one[3]; /* 1 画素より細い線(口・まつ毛など)は、画素の中に占める広さだけ色を混ぜる */ r0 += one[0] * e * left; g3 += one[1] * e * left; b3 += one[2] * e * left; left *= 1 - e; }
        if (left < 0.5) { const e = 1 / (1 - left); col[0] = r0 * e; col[1] = g3 * e; col[2] = b3 * e; col[3] = 1; } else { const past = new Set(), hid = o.seen ? (q) => past.has(q) || o.seen[q] !== 1 : null; mt = null; let r = null; for (let k = 0; k < 24; k++) { r = nearest(t0, X, Y, Z, nx, ny, nz, NF, -1, Infinity, not ? (q) => not(q) || (hid ? hid(q) : past.has(q)) : hid || (past.size ? (q) => past.has(q) : null)); if (r.f < 0) break; g = r.f; gu = r.u; gv = r.v; mt = inkAt(g, gu, gv, col, ta); if (col[3] >= 0.5) break; past.add(g);
          // いちばん近い所が、透けた絵の板(口・まゆなど)の何も描かれていない所なら、その奥にある面の色にする
          const ga = src.I[g * 3] * 3, gb = src.I[g * 3 + 1] * 3, gc = src.I[g * 3 + 2] * 3, gt = 1 - gu - gv, S = src.P, qx = S[ga] * gt + S[gb] * gu + S[gc] * gv, qy = S[ga + 1] * gt + S[gb + 1] * gu + S[gc + 1] * gv, qz = S[ga + 2] * gt + S[gb + 2] * gu + S[gc + 2] * gv, sg = NF[g * 3] * nx + NF[g * 3 + 1] * ny + NF[g * 3 + 2] * nz < 0 ? 1 : -1, dx = NF[g * 3] * sg, dy = NF[g * 3 + 1] * sg, dz = NF[g * 3 + 2] * sg, len = Math.max(o.reach * 2, o.sink || 0); let go = o.reach * 1e-3, hit = false, was = g;
          for (let j = 0; j < 12 && go < len; j++) { const c2 = cast(t0, qx + dx * go, qy + dy * go, qz + dz * go, dx, dy, dz, len - go, (q) => q !== was && !not?.(q)); if (!c2) break; was = c2.f; go += c2.t + o.reach * 1e-4; if (hid?.(was)) continue; const m2 = inkAt(was, c2.u, c2.v, one, ta); if (one[3] >= 0.5) { g = was; gu = c2.u; gv = c2.v; mt = m2; for (let c = 0; c < 4; c++) col[c] = one[c]; hit = true; break; } } if (hit) break; } if (!mt) return false; col[3] = 1; }
        rg.g = g; rg.u = gu; rg.v = gv; rg.mt = mt; return true;
  };
  const fid = o.reach ? new Int32Array(w * h) : null, tas = new Map();
  for (let s = 0; s < n; s += step) {
    let cf = -1, ta = 0; eachTexel(dst.UV, I, w, h, (i, f, u, v, tt, inn) => {
      if (cov[i] === 1 || (cov[i] === 3 && !inn)) return; const a = I[f * 3] * 3, b = I[f * 3 + 1] * 3, c = I[f * 3 + 2] * 3; const V = RN || N, h0 = RN ? f * 9 : a, h1 = RN ? f * 9 + 3 : b, h2 = RN ? f * 9 + 6 : c; let nx = V[h0] * tt + V[h1] * u + V[h2] * v, ny = V[h0 + 1] * tt + V[h1 + 1] * u + V[h2 + 1] * v, nz = V[h0 + 2] * tt + V[h1 + 2] * u + V[h2 + 2] * v; const l = hyp(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      if (f !== cf) { cf = f; if (LB) lab = dst.L[f]; if (GS) gf = dst.G2[f]; const U = dst.UV, p = I[f * 3] * 2, q = I[f * 3 + 1] * 2, r = I[f * 3 + 2] * 2, e = Math.abs((U[q] - U[p]) * (U[r + 1] - U[p + 1]) - (U[r] - U[p]) * (U[q + 1] - U[p + 1])) * w * h, e0 = P[b] - P[a], e1 = P[b + 1] - P[a + 1], e2 = P[b + 2] - P[a + 2], g0 = P[c] - P[a], g1 = P[c + 1] - P[a + 1], g2 = P[c + 2] - P[a + 2]; ta = e > 0 ? hyp(e1 * g2 - e2 * g1, e2 * g0 - e0 * g2, e0 * g1 - e1 * g0) / e : 0; }
      const X = P[a] * tt + P[b] * u + P[c] * v, Y = P[a + 1] * tt + P[b + 1] * u + P[c + 1] * v, Z = P[a + 2] * tt + P[b + 2] * u + P[c + 2] * v; let g = -1, gu = 0, gv = 0, mt = null;
      if (o.reach) { if (!ray(X, Y, Z, nx, ny, nz, ta)) return; g = rg.g; gu = rg.u; gv = rg.v; mt = rg.mt; if (fid) { fid[i] = f + 1; tas.set(f, ta); }
      } else { let r = nearest(t0, X, Y, Z, nx, ny, nz, NF, last >= 0 && (!LB || LB[last] === lab) ? last : -1, Infinity, other); if (r.f < 0) r = nearest(t0, X, Y, Z, nx, ny, nz, NF); if (r.f < 0) return; last = g = r.f; gu = r.u; gv = r.v; mt = inkAt(g, gu, gv, col, ta);
        // 外から見えない所は、いちばん近い、見えている面の色にする(減らして突き抜けても、下の色が出ない)
        if (o.seen && !o.seen[g] && col[3] >= 0.5) { const r2 = nearest(t0, X, Y, Z, 0, 0, 0, null, -1, o.near * o.near, (f2) => !o.seen[f2]); if (r2.f >= 0) { inkAt(r2.f, r2.u, r2.v, one, ta); if (one[3] >= 0.5) { col[0] = one[0]; col[1] = one[1]; col[2] = one[2]; } } } }
      cov[i] = inn ? 1 : 3; const ia = src.I[g * 3], ib = src.I[g * 3 + 1], ic = src.I[g * 3 + 2], r = { u: gu, v: gv, w: 1 - gu - gv }, M = out.map, q = i * 4; M[q] = col[0]; M[q + 1] = col[1]; M[q + 2] = col[2]; M[q + 3] = 255 * col[3]; if (vote) vote[f * 3 + (mt.al || 0)]++;
      if (out.orm) { if (mt.orm) { const e = uvAt(g, gu, gv), L = pyr[src.M ? src.M[g] : 0].orm; sampleTo(L[Math.min(lod, L.length - 1)], e[0], e[1], px); } else px[0] = px[1] = px[2] = 255; out.orm.set([px[0], px[1] * (mt.r ?? 1), px[2] * (mt.k ?? 1), 255], q); }
      if (out.nor) { if (o.reach) { nx = N[a] * tt + N[b] * u + N[c] * v; ny = N[a + 1] * tt + N[b + 1] * u + N[c + 1] * v; nz = N[a + 2] * tt + N[b + 2] * u + N[c + 2] * v; const l2 = hyp(nx, ny, nz) || 1; nx /= l2; ny /= l2; nz /= l2; }
        // 元の形の向きを、新しい面の絵の向き(右・上)で表す
        const S = src.N, m0 = S ? [0, 1, 2].map((k) => S[ia * 3 + k] * r.w + S[ib * 3 + k] * r.u + S[ic * 3 + k] * r.v) : [NF[g * 3], NF[g * 3 + 1], NF[g * 3 + 2]], ua = dst.UV[I[f * 3] * 2], va = dst.UV[I[f * 3] * 2 + 1], du1 = dst.UV[I[f * 3 + 1] * 2] - ua, dv1 = dst.UV[I[f * 3 + 1] * 2 + 1] - va, du2 = dst.UV[I[f * 3 + 2] * 2] - ua, dv2 = dst.UV[I[f * 3 + 2] * 2 + 1] - va, de = du1 * dv2 - du2 * dv1 || 1e-12;
        const T = [0, 1, 2].map((k) => ((P[b + k] - P[a + k]) * dv2 - (P[c + k] - P[a + k]) * dv1) / de), B = [0, 1, 2].map((k) => -((P[c + k] - P[a + k]) * du1 - (P[b + k] - P[a + k]) * du2) / de), nn = [nx, ny, nz], ort = (x) => { const d = x[0] * nx + x[1] * ny + x[2] * nz, y = x.map((e, k) => e - nn[k] * d), e = hyp(...y) || 1; return y.map((q2) => q2 / e); }, t1 = ort(T), b1 = ort(B), ml = hyp(...m0) || 1, d3 = (x) => (x[0] * m0[0] + x[1] * m0[1] + x[2] * m0[2]) / ml; const z = Math.max(0.05, d3(nn)); out.nor.set([(d3(t1) * 0.5 + 0.5) * 255, (d3(b1) * 0.5 + 0.5) * 255, (z * 0.5 + 0.5) * 255, 255], q);
      }
    }, s, Math.min(n, s + step)); if (prog) prog(Math.min(1, (s + step) / n));
  }
  // 作り直した形の点の向き: 元の面の向きを写す(埋めた段や、升目の細かいデコボコが、影にならない)
  if (o.turn && RN) { const A = new Float32Array(N.length), DD = new Float32Array(N.length / 3).fill(-1), S = o.turn.N, SI = o.turn.I; for (let i = 0; i < I.length; i++) { const p = I[i] * 3; A[p] += RN[i * 3]; A[p + 1] += RN[i * 3 + 1]; A[p + 2] += RN[i * 3 + 2]; }
    for (let p = 0; p < N.length; p += 3) { const l = hyp(A[p], A[p + 1], A[p + 2]); if (!(l > 1e-6)) continue; const x = A[p] / l, y = A[p + 1] / l, z = A[p + 2] / l; if (!ray(P[p], P[p + 1], P[p + 2], x, y, z, 0)) continue; const g = rg.g, t = 1 - rg.u - rg.v, a = SI[g * 3] * 3, b = SI[g * 3 + 1] * 3, c = SI[g * 3 + 2] * 3; let q = S ? [0, 1, 2].map((k) => S[a + k] * t + S[b + k] * rg.u + S[c + k] * rg.v) : [NF[g * 3], NF[g * 3 + 1], NF[g * 3 + 2]]; let m = hyp(...q) || 1, d = (q[0] * x + q[1] * y + q[2] * z) / m; if (d < 0) { m = -m; d = -d; } DD[p / 3] = d; const w = Math.min(1, d / 0.35) * 0.9; /* 向きが合わない所(毛先の横の面など)は、作った形の向きを残す */ q = [0, 1, 2].map((k) => (q[k] / m) * w + N[p + k] * (1 - w)); m = hyp(...q) || 1; N[p] = q[0] / m; N[p + 1] = q[1] / m; N[p + 2] = q[2] / m; }
    //  重なった髪の束の段差は、元の形には無い「壁」になる。壁だけが光を受けて白い筋に見えるので、両側の面の向きがそろっている所は、その向きを使う(毛先の横のように、両側が表と裏の所は、壁の向きのまま)
    { const w3 = weldIds(P, diagOf(P) * 1e-6), G = w3.W, V = new Float32Array(G * 3), K = new Float32Array(G), un = new Uint8Array(G).fill(1); for (let v = 0; v < DD.length; v++) if (DD[v] > 0.6) { const g = w3.gid[v]; un[g] = 0; K[g] = 1; for (let c = 0; c < 3; c++) V[g * 3 + c] = N[v * 3 + c]; }
      const T = Uint32Array.from(I, (i) => w3.gid[i]), nb = Array.from({ length: G }, (_, g) => (un[g] ? new Set() : null)); for (let i = 0; i < T.length; i++) { const a = T[i], b = T[i % 3 === 2 ? i - 2 : i + 1]; if (a === b) continue; if (un[a]) nb[a].add(b); if (un[b]) nb[b].add(a); } const U = []; for (let g = 0; g < G; g++) if (un[g] && nb[g].size) U.push([g, ...nb[g]]);
      for (let r = 0; r < 24; r++) for (const L of U) { const g = L[0]; let x = 0, y = 0, z = 0, k = 0; for (let j = 1; j < L.length; j++) { const e = L[j]; x += V[e * 3]; y += V[e * 3 + 1]; z += V[e * 3 + 2]; k += K[e]; } const n = L.length - 1; V[g * 3] = x / n; V[g * 3 + 1] = y / n; V[g * 3 + 2] = z / n; K[g] = k / n; }
      for (let v = 0; v < DD.length; v++) { const g = w3.gid[v], q = g * 3; if (!un[g] || K[g] < 0.02) continue; const l = hyp(V[q], V[q + 1], V[q + 2]); let t = (l / K[g] - 0.7) / 0.2; if (!(t > 0)) continue; t = Math.min(1, t); const p = v * 3, x = N[p] * (1 - t) + (V[q] / l) * t, y = N[p + 1] * (1 - t) + (V[q + 1] / l) * t, z = N[p + 2] * (1 - t) + (V[q + 2] / l) * t, m = hyp(x, y, z) || 1; N[p] = x / m; N[p + 1] = y / m; N[p + 2] = z / m; } }
    //  元のみぞが新しい面の点の間隔より細かい所(本のページの重なりなど)は、点ごとに向きがばらばらになって、かすれた影が出る。となりの点と向きが合わない所は、作った形の向きに戻す
    const e1 = new Float32Array(N.length / 3), ec = new Float32Array(N.length / 3); for (let i = 0; i < I.length; i++) { const a = I[i], b = I[i % 3 === 2 ? i - 2 : i + 1], p = a * 3, q = b * 3, la = hyp(A[p], A[p + 1], A[p + 2]) || 1, lb = hyp(A[q], A[q + 1], A[q + 2]) || 1, d = Math.max(0, (A[p] * A[q] + A[p + 1] * A[q + 1] + A[p + 2] * A[q + 2]) / (la * lb) - (N[p] * N[q] + N[p + 1] * N[q + 1] + N[p + 2] * N[q + 2])); e1[a] += d; e1[b] += d; ec[a]++; ec[b]++; }
    for (let v = 0; v < e1.length; v++) { let t = ((ec[v] ? e1[v] / ec[v] : 0) - 0.12) / 0.23; if (!(t > 0)) continue; t = Math.min(1, t); t = t * t * (3 - 2 * t); const p = v * 3, l = hyp(A[p], A[p + 1], A[p + 2]) || 1, x = N[p] * (1 - t) + (A[p] / l) * t, y = N[p + 1] * (1 - t) + (A[p + 1] / l) * t, z = N[p + 2] * (1 - t) + (A[p + 2] / l) * t, m = hyp(x, y, z) || 1; N[p] = x / m; N[p + 1] = y / m; N[p + 2] = z / m; } }
  // となりと色が大きくちがう画素(瞳のふち・髪の境目など)だけ、画素の中の 4 か所で取り直して平均する(ぎざぎざにならない)
  if (fid) { const M = out.map, todo = []; let lv = 60; const dif = (a, b) => cov[b] && Math.abs(M[a * 4] - M[b * 4]) + Math.abs(M[a * 4 + 1] - M[b * 4 + 1]) + Math.abs(M[a * 4 + 2] - M[b * 4 + 2]) > lv; for (let z = 0; z < 6; z++, lv *= 1.5) { /* 毛皮のように全部が境目の物は、とくに差の大きい所だけにする(時間がかかりすぎる) */ todo.length = 0; for (let i = 0; i < fid.length; i++) if (fid[i]) { const x = i % w; if ((x > 0 && dif(i, i - 1)) || (x < w - 1 && dif(i, i + 1)) || (i >= w && dif(i, i - w)) || (i + w < fid.length && dif(i, i + w))) todo.push(i); } if (todo.length < 8e4) break; }
    const cols = new Uint8ClampedArray(todo.length * 3); todo.forEach((i, z) => { const f = fid[i] - 1; if (GS) gf = dst.G2[f]; const a = I[f * 3], b = I[f * 3 + 1], c = I[f * 3 + 2], U = dst.UV, ax = U[a * 2] * w, ay = U[a * 2 + 1] * h, bx = U[b * 2] * w - ax, by = U[b * 2 + 1] * h - ay, cx = U[c * 2] * w - ax, cy = U[c * 2 + 1] * h - ay, de = bx * cy - by * cx, sm = [0, 0, 0]; let k = 0; if (Math.abs(de) > 1e-9) for (const [ox, oy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) { const px2 = (i % w) + ox - ax, py2 = Math.floor(i / w) + oy - ay; let u = (px2 * cy - py2 * cx) / de, v = (bx * py2 - by * px2) / de; u = Math.max(0, Math.min(1, u)); v = Math.max(0, Math.min(1 - u, v)); const t = 1 - u - v, V = RN, h0 = f * 9, q = [0, 1, 2].map((e) => V[h0 + e] * t + V[h0 + 3 + e] * u + V[h0 + 6 + e] * v), l = hyp(...q) || 1, at = [0, 1, 2].map((e) => P[a * 3 + e] * t + P[b * 3 + e] * u + P[c * 3 + e] * v); if (!ray(at[0], at[1], at[2], q[0] / l, q[1] / l, q[2] / l, (tas.get(f) || 0) / 4)) continue; for (let e = 0; e < 3; e++) sm[e] += col[e]; k++; } for (let e = 0; e < 3; e++) cols[z * 3 + e] = k ? sm[e] / k : M[i * 4 + e]; }); todo.forEach((i, z) => { for (let e = 0; e < 3; e++) M[i * 4 + e] = cols[z * 3 + e]; }); }
  for (let i = 0; i < cov.length; i++) if (cov[i]) cov[i] = 1; for (const k of kinds) gutter(out[k], cov.slice(), w, h, 4, Math.max(8, size / 128)); if (!see) return out;
  // 見えない画素にも、となりの色を入れておく(透けている所のふちが黒ずまない)
  const D = out.map, A = new Uint8Array(w * h), c2 = new Uint8Array(w * h), soft = mats.some((q) => q.al === 2); for (let i = 0; i < A.length; i++) { A[i] = D[i * 4 + 3]; c2[i] = A[i] >= 16 ? 1 : 0; } gutter(D, c2, w, h, 4, soft ? 3 : 16); for (let i = 0; i < A.length; i++) D[i * 4 + 3] = c2[i] === 2 ? Math.max(A[i], soft ? 4 : 24) : A[i];
  // 面ごとに、どの透け方の材質へ入れるか
  const cls = (out.cls = new Uint8Array(n)); for (let f = 0; f < n; f++) {
    const v0 = vote[f * 3], v1 = vote[f * 3 + 1], v2 = vote[f * 3 + 2], t = v0 + v1 + v2; if (t) { cls[f] = v2 * 10 > t ? 2 : v1 * 10 > t ? 1 : 0; continue; }
    const a = I[f * 3] * 3, b = I[f * 3 + 1] * 3, c = I[f * 3 + 2] * 3, r = nearest(t0, (P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3, N[a] + N[b] + N[c], N[a + 1] + N[b + 1] + N[c + 1], N[a + 2] + N[b + 2] + N[c + 2], NF); cls[f] = r.f < 0 ? 0 : mats[src.M ? src.M[r.f] : 0]?.al || 0;
  }
  return out;
}

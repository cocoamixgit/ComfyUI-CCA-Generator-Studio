// 3D の形の重い計算を、画面とは別の所で動かします(cca_3d_mesh.js・cca_3d_atlas.js)。ComfyUI は web の中の js を全部読み込むので、別の所で動いているときだけ働きます。
import { boxOf, clean, close, compact, diagOf, edgesOf, faceN, facesOnly, fillHoles, loopsOf, open, orient, partsOfMesh, ringsOf, smooth, stitch, vertexN, weldIds } from "./cca_3d_mesh.js";
import { bake, cutClear, headOf, nearest, sampleTo, shownOf, simplify, strays, texelsOf, thruOf, tree, unwrap } from "./cca_3d_atlas.js";
import { margin, holeTest, kinds, rebuild, rough, seen, thickness } from "./cca_3d_parts.js";
import { autoMesh, facePts, guessYaw, guessTurn, ortho, project, setup, shade } from "./cca_3d_proj.js";
import { bind, detect, guessFront, hairFaces, template, turned } from "./cca_3d_rig.js";
import { bodyLabs, segParts } from "./cca_3d_texpart.js";
const inWorker = typeof WorkerGlobalScope !== "undefined" && self instanceof WorkerGlobalScope;
let S = null, K = null; // K: 投影で何度も使う形と絵(cca_3d_projui.js が送る)
const lib = async (u) => (S ||= import(u).then(async (m) => { await m.MeshoptSimplifier.ready; return m.MeshoptSimplifier; }));

// テクスチャの画面: 塗る絵の面を、パーツに分ける(人物は、体の部位で分けてから、その中を色と折れ目で分ける)
function texParts(d, o, say) {
  const { P: P0, I, U, D, W, H } = d, nt = I.length / 3, F = { T: I, U, nt, nv: P0.length / 3, W, H }; let P = P0, J = o.J, lab = null, turn = 0;
  if (o.cat === "hair") lab = new Uint8Array(nt).fill(1);
  else if (J) { const b = boxOf(P0); lab = bodyLabs(P0, I, J, null, o.H || b[4] - b[1]); }
  else if (!o.obj) {
    say?.(0.1); const VC = new Float32Array(P0.length); for (let v = 0; v < P0.length / 3; v++) { const x = ((Math.floor(U[v * 2]) % W) + W) % W, y = ((Math.floor(U[v * 2 + 1]) % H) + H) % H, i = (y * W + x) * 4; for (let c = 0; c < 3; c++) VC[v * 3 + c] = D[i + c]; }
    const hair = hairFaces(P0, I, VC); say?.(0.6); if (hair) { turn = guessFront(P0, I, VC); J = detect(P0, I, { turn, VC }).J; P = turned(P0, turn); const b = boxOf(P); lab = bodyLabs(P, I, J, hair, b[4] - b[1]); }
  }
  const R = segParts(F, P, D, { fine: o.fine, lab, neck: !o.J && J ? J.neck : null, only: d.only || null, max: o.max || 40 }), id = new Uint16Array(nt); R.list.forEach((e, i) => { for (const t of e.f) id[t] = i + 1; });
  return { id, turn, body: !!J, box: R.box, list: R.list.map((e) => ({ n: e.f.length, a: e.a, m: e.m, N: e.n, c: e.c, lo: e.lo, hi: e.hi, lab: e.lab })) };
}
// 形の様子(面・穴・かけらの数)
function look(d) {
  const m = open(d), ed = edgesOf(m.T), p = partsOfMesh(m); let holes = 0; const ok = holeTest(m); for (const l of loopsOf(m, ed)) if (l.v.length >= 3 && ok(l)) holes++;
  return { faces: m.T.length / 3, points: m.X.length / 3, holes, bits: strays(m, 3).n, parts: p.N };
}
// 面を、透け方(0 = 透けない・1 = 抜き・2 = 半透明)ごとに分けて並べ直す
function split(g, cls) { const I = new Uint32Array(g.I.length), G = []; let n = 0; for (let k = 0; k < 3; k++) { const s = n; for (let f = 0; f < cls.length; f++) if (cls[f] === k) { for (let c = 0; c < 3; c++) I[n + c] = g.I[f * 3 + c]; n += 3; } if (n > s) G.push([s, n - s, k]); } g.I = I; g.G = G; }
// 角ごとの、元の陰影の向き。作者の付けた向き(髪など、面とちがう向きのこともある)を、そのまま使う。整えるときに裏返した面だけ、向きも裏返す
const spin = (a, b, c) => (a < b && a < c ? `${a},${b},${c}` : b < c ? `${b},${c},${a}` : `${c},${a},${b}`);
function authored(m, N, I0) { const o = vertexN(m), was = new Set(); for (let i = 0; i < I0.length; i += 3) was.add(spin(I0[i], I0[i + 1], I0[i + 2])); for (let f = 0; f < m.K.length; f += 3) { const a = m.K[f], b = m.K[f + 1], c = m.K[f + 2], s = !was.has(spin(a, b, c)) && was.has(spin(a, c, b)) ? -1 : 1; for (let i = 0; i < 3; i++) { const k = m.K[f + i] * 3; if (Math.hypot(N[k], N[k + 1], N[k + 2]) > 0.5) for (let q = 0; q < 3; q++) o[(f + i) * 3 + q] = N[k + q] * s; } } return o; }
// ならした部品の陰影の向き: 元の向きが形のでこぼこをそのまま写した物なら、ならした後の形から求め直す。作者がなめらかに付けた向きなら、そのまま使う
function relit(N, A, B, m, K, moved) { const d = new Float64Array(K.n), w = new Float64Array(K.n); for (let i = 0; i < m.T.length; i++) { const k = K.of[(i / 3) | 0], c = N[i * 3] * A[i * 3] + N[i * 3 + 1] * A[i * 3 + 1] + N[i * 3 + 2] * A[i * 3 + 2]; d[k] += Math.acos(Math.max(-1, Math.min(1, c))); w[k]++; } for (let i = 0; i < m.T.length; i++) { const k = K.of[(i / 3) | 0]; if (moved[k] && d[k] / w[k] < 0.12) for (let c = 0; c < 3; c++) N[i * 3 + c] = B[i * 3 + c]; } }
// 面を減らした形へ、元の陰影の向きを移す: 同じ部品(r.L・m.L の番号)で、同じ側を向いた、いちばん近い面から受け取る
function carry(m, r) { const o = vertexN(m), fn = faceN(m).N, NF = faceN({ X: r.P, T: r.I }).N, t = tree(r.P, r.I); let last = -1, lab = -1; const other = m.L && r.L ? (f) => r.L[f] !== lab : null; for (let i = 0; i < m.T.length; i++) { const v = m.T[i] * 3, g = Math.floor(i / 3), f = g * 3; if (other && lab !== m.L[g]) { lab = m.L[g]; last = -1; } const c = [0, 1, 2].map((k) => (m.X[m.T[f] * 3 + k] + m.X[m.T[f + 1] * 3 + k] + m.X[m.T[f + 2] * 3 + k]) / 3), q = nearest(t, m.X[v] * 0.98 + c[0] * 0.02, m.X[v + 1] * 0.98 + c[1] * 0.02, m.X[v + 2] * 0.98 + c[2] * 0.02, fn[f], fn[f + 1], fn[f + 2], NF, last, Infinity, other); if (q.f < 0) continue; last = q.f; const a = r.I[q.f * 3] * 3, b = r.I[q.f * 3 + 1] * 3, e = r.I[q.f * 3 + 2] * 3, s = NF[q.f * 3] * fn[f] + NF[q.f * 3 + 1] * fn[f + 1] + NF[q.f * 3 + 2] * fn[f + 2] < -0.3 ? -1 : 1, p = [0, 1, 2].map((k) => r.N[a + k] * q.w + r.N[b + k] * q.u + r.N[e + k] * q.v), l = Math.hypot(...p); if (!(l > 0.2)) continue; for (let k = 0; k < 3; k++) o[i * 3 + k] = (s * p[k]) / l; } return knit(m, o); }
// 作り直した形の点ごとに、いちばん近い元の面の向きをもらう
function lean(m, r) { const n = m.X.length / 3, o = vertexN(m), G = new Float32Array(n * 3), NF = faceN({ X: r.P, T: r.I }).N, t = tree(r.P, r.I); for (let i = 0; i < m.T.length; i++) for (let c = 0; c < 3; c++) G[m.T[i] * 3 + c] = o[i * 3 + c]; let last = -1; const seen = new Uint8Array(n); for (let i = 0; i < m.T.length; i++) { const v = m.T[i], p = v * 3; if (seen[v]) continue; seen[v] = 1; const q = nearest(t, m.X[p], m.X[p + 1], m.X[p + 2], G[p], G[p + 1], G[p + 2], NF, last); if (q.f < 0) continue; last = q.f; const a = r.I[q.f * 3] * 3, b = r.I[q.f * 3 + 1] * 3, e = r.I[q.f * 3 + 2] * 3, k = [0, 1, 2].map((c) => r.N[a + c] * q.w + r.N[b + c] * q.u + r.N[e + c] * q.v); let l = Math.hypot(...k) || 1, d = (k[0] * G[p] + k[1] * G[p + 1] + k[2] * G[p + 2]) / l; if (d < 0) { l = -l; d = -d; } const w = Math.min(1, d / 0.35) * 0.9, z = k.map((x, c) => (x / l) * w + G[p + c] * (1 - w)), y = Math.hypot(...z) || 1; for (let c = 0; c < 3; c++) G[p + c] = z[c] / y; } return G; }
// 同じ点の、ほとんど同じ向きを 1 つにそろえる(頂点が無駄に増えないように)
function knit(m, N) { const V = m.X.length / 3, at = new Int32Array(V).fill(-1), nx = new Int32Array(m.T.length); for (let i = 0; i < m.T.length; i++) { nx[i] = at[m.T[i]]; at[m.T[i]] = i; } const G = []; for (let v = 0; v < V; v++) { G.length = 0; for (let i = at[v]; i >= 0; i = nx[i]) { const a = [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]]; let g = null; for (const q of G) { const l = Math.hypot(q[0], q[1], q[2]) || 1; if ((a[0] * q[0] + a[1] * q[1] + a[2] * q[2]) / l > 0.94) { g = q; break; } } if (g) { g[0] += a[0]; g[1] += a[1]; g[2] += a[2]; g[3].push(i); } else G.push([a[0], a[1], a[2], [i]]); } for (const q of G) { const l = Math.hypot(q[0], q[1], q[2]) || 1; for (const i of q[3]) { N[i * 3] = q[0] / l; N[i * 3 + 1] = q[1] / l; N[i * 3 + 2] = q[2] / l; } } } return N; }
const ROUGH = 0.025; // これより整っている部品は、ならさない
// 面がとても細かい部品(AI で作った 3D など)か: となりどうしの点だけを見ても、広いでこぼこは分からないので、いつもならす
function fineOf(m, K, w) { const s = new Float64Array(K.n), c = new Uint32Array(K.n), { X, T } = m; for (let i = 0; i < T.length; i++) { const k = K.of[(i / 3) | 0], a = T[i] * 3, b = T[i % 3 === 2 ? i - 2 : i + 1] * 3; s[k] += Math.hypot(X[a] - X[b], X[a + 1] - X[b + 1], X[a + 2] - X[b + 2]); c[k]++; } return Uint8Array.from(s, (v, k) => (c[k] > 6000 && v / c[k] < w / 4 ? 1 : 0)); }
// 人物のとき: 面ごとの部位(髪・顔・胴・腕・脚など)。絵を、部位ごとの大きなまとまりに開くために使う
function partsFor(m, src, mats, say) {
  const nt = m.T.length / 3, nv = m.X.length / 3; if (!src || nt < 3000) return null; try {
    say(0.51, "部位を調べています"); const P = Float32Array.from(m.X), T = Uint32Array.from(m.T), cn = vertexN(m), NV = new Float32Array(nv * 3), VC = new Float32Array(nv * 3).fill(255), t = tree(src.P, src.I), NF = faceN({ X: src.P, T: src.I }).N, px = [0, 0, 0, 0]; for (let i = 0; i < T.length; i++) for (let c = 0; c < 3; c++) NV[T[i] * 3 + c] = cn[i * 3 + c]; let last = -1;
    for (let v = 0; v < nv; v++) { const q = nearest(t, P[v * 3], P[v * 3 + 1], P[v * 3 + 2], NV[v * 3], NV[v * 3 + 1], NV[v * 3 + 2], NF, last); if (q.f < 0) continue; last = q.f; const a = src.I[q.f * 3], b = src.I[q.f * 3 + 1], c = src.I[q.f * 3 + 2], mt = mats[src.M ? src.M[q.f] : 0] || {}; if (mt.map && src.UV) sampleTo(mt.map, src.UV[a * 2] * q.w + src.UV[b * 2] * q.u + src.UV[c * 2] * q.v, src.UV[a * 2 + 1] * q.w + src.UV[b * 2 + 1] * q.u + src.UV[c * 2 + 1] * q.v, px); else px[0] = px[1] = px[2] = 255; for (let k = 0; k < 3; k++) VC[v * 3 + k] = px[k] * (mt.color?.[k] ?? 1) * (src.C ? src.C[a * 3 + k] : 1); }
    const hair = hairFaces(P, T, VC); if (!hair) return null; const turn = guessFront(P, T, VC), J = detect(P, T, { turn, VC }).J, Q = turned(P, turn), b = boxOf(Q), lab = bodyLabs(Q, T, J, hair, b[4] - b[1]), R = segParts({ T, nt, nv, VC, U: null, W: 1, H: 1 }, Q, null, { fine: 0.5, lab, neck: J.neck, max: 40 }), id = new Uint8Array(nt); R.list.forEach((e) => { for (const f of e.f) id[f] = e.lab || 12; }); id.turn = turn; return id;
  } catch (e) { console.warn("[CCA 3D] parts", e); return null; }
}
// まとめて整える。o の中の項目が無い・false の作業はしない
async function fix(d, mats, o, say) {
  say(0, "読んでいます"); let m = open(d); stitch(m, ((o.weld || 0) / 100) * diagOf(d.P)); const r = { from: m.T.length / 3 }, uv0 = !!d.UV;
  let least = Infinity; if (o.clean) { say(0.03, "ごみを取っています"); Object.assign(r, clean(m, { bits: 0 })); const q = strays(m, o.bits); facesOnly(m, q.keep); compact(m); r.bits = q.n; least = q.min; }
  if (o.orient) orient(m);
  // 焼き写しの元: 今の形と、面ごとの部品の番号
  let src = null, bk = false; const keep = () => { const c = close(m, { shade: "smooth" }); src = { P: c.P, N: c.N, UV: c.UV, C: c.C, I: c.I, M: Uint16Array.from(c.G.flatMap(([, n, k]) => new Array(n / 3).fill(k))), L: m.L ? Int32Array.from(c.F, (f) => m.L[f]) : null }; if (o.simp) { const v = seen(m, thruOf(m, mats), 0); { const Z = new Uint8Array(m.X.length / 3), FL = v.length, K = m.L || kinds(m).of, a = new Map(); for (let f = 0; f < FL; f++) { const e = a.get(K[f]) || [0, 0]; e[v[f]]++; a.set(K[f], e); if (v[f]) for (let c = 0; c < 3; c++) Z[m.T[f * 3 + c]] = 1; } for (let f = 0; f < FL; f++) if (!v[f] && Z[m.T[f * 3]] + Z[m.T[f * 3 + 1]] + Z[m.T[f * 3 + 2]] > 1) { const e = a.get(K[f]); if (e[1] > e[0]) v[f] = 1; } for (let f = 0; f < FL; f++) if (!v[f]) { const e = a.get(K[f]); if (e[1] > e[0]) v[f] = 2; } } /* 髪の束の中の、たまたま隠れた小さな面だけが抜けて、奥の肌が点々と写らないようにする */ /* 外から見える面の色だけを写す(閉じた目の下の瞳など、隠れた面の絵を拾わない) */ src.seen = Uint8Array.from(c.F, (f) => v[f]); } };
  const Sx = o.simp ? await lib(o.lib) : null;
  if (o.fill) { say(0.08, "穴をふさいでいます"); const h = fillHoles(m, { max: o.hole, round: o.round, test: holeTest }, (p) => say(0.08 + p * 0.1)); r.filled = h.filled; r.left = h.left; }
  const keepN = d.N && !o.rebuild && o.shade === "smooth" ? authored(m, d.N, d.I) : null;
  if (o.smooth) {
    say(0.18, "でこぼこをならしています"); const K = kinds(m), R = rough(m, K), only = new Uint8Array(m.X.length / 3), dense = fineOf(m, K, ((o.size || 0) / 100) * diagOf(m.X)), moved = Uint8Array.from(R, (v, k) => (!K.sheet[k] && (v >= ROUGH || dense[k]) ? 1 : 0)), g0 = keepN ? vertexN(m) : null; r.fine = moved.length - moved.reduce((t, v) => t + v, 0); for (let i = 0; i < m.T.length; i++) if (moved[K.of[(i / 3) | 0]]) only[m.T[i]] = 1;
    if (r.fine < K.n) { smooth(m, { only, size: o.size, how: o.how, move: o.move, top: o.top, topK: o.topK / 100, angle: o.edge, thick: thickness(m) }, (p) => say(0.18 + p * 0.06)); if (keepN) relit(keepN, g0, vertexN(m), m, K, moved); }
  }
  // 焼き写しの元は、穴をふさいで、ならした後の形
  if (o.rebuild && o.tex !== "none") keep();
  // 作り直した形に、元の面の向き(なめらかさ)を渡すための控え
  const soft = o.rebuild && d.N && o.shade === "smooth" ? authored(m, d.N, d.I) : null, R0 = soft ? close(m, { N: soft }) : null;
  // 作り直すときは、絵が透けて見えていない所を形に入れない(レース・波形のすそは、透明の境目で切る)
  if (o.rebuild && uv0) { const b = boxOf(m.X), at = Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / Math.min(512, o.res || 256); if (cutClear(m, mats, at * 0.7)) compact(m); const sh = shownOf({ UV: m.UV, I: m.K, M: m.M }, mats); if (sh.some((v) => v < 0.35)) { facesOnly(m, Uint8Array.from(sh, (v) => (v < 0.35 ? 0 : 1))); compact(m); } }
  let two = false, hairOf = null; // 髪とそれ以外を別々に作ったか・元の面ごとの髪の印(色で見分けたとき)
  // 穴をふさいでから作り直す(穴が開いたままだと、中の面も形になって二重になる)
  if (o.rebuild) { say(0.18, "作り直しています"); const m0 = m; let rs = o.res || 256, gp = o.gap ?? 0; 
    // 面の少ない形では、髪とそれ以外(顔・体)を別々に作り直す。いっしょに作ると、ほおの面がもみあげとくっついて、顔が横へ張り出す
    let HM = null; if (o.simp && o.target <= 20000 && mats.some((q) => q.hair)) { let a = 0; for (const k of m0.M) if (mats[k]?.hair) a++; if (a > 20 && a < m0.M.length - 20) HM = Uint8Array.from(m0.M, (k) => (mats[k]?.hair ? 1 : 0)); }
    // 材質が 1 つの人物は、色と折れ目で髪を見分けて切り分ける。切った所の穴は、顔・体の側だけふさぐ
    let cutBy = false; if (!HM && o.simp && o.target <= 20000 && headOf(m0.X) && new Set(m0.M).size === 1) { const c = close(m0, { shade: "smooth" }), H = hairFaces(c.P, c.I, colorsOf({ ...c, M: new Uint16Array(c.I.length / 3).fill(m0.M[0]) }, mats)); if (H) { HM = new Uint8Array(H.length); H.forEach((v, i) => { HM[c.F[i]] = v; }); cutBy = true; } }
    const size = (q) => { const b = boxOf(q.X); return Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2]) || 1; }, S0 = size(m0), one = (h) => { const q = { ...m0 }; facesOnly(q, HM.map((v) => (v === h ? 1 : 0))); compact(q); if (cutBy && !h) fillHoles(q, { max: 45, round: 0.6 }); const e = rebuild(q, { res: Math.max(24, Math.round((rs * size(q)) / S0)), gap: gp }); e.M = new Uint16Array(e.T.length / 3).fill(h); return e; };
    const make = (say2) => { if (!HM) return rebuild(m0, { res: rs, gap: gp }, say2); const a = one(0), b = one(1), n = a.X.length / 3, cat = (A, B, C, d = 0) => { const r = new C(A.length + B.length); r.set(A); for (let i = 0; i < B.length; i++) r[A.length + i] = B[i] + d; return r; }, T = cat(a.T, b.T, Uint32Array, n); return { ...a, X: cat(a.X, b.X, Float64Array), T, K: T.slice(), M: cat(a.M, b.M, Uint16Array), UV: null, C: null, cell: Math.max(a.cell, b.cell) }; };
    m = make((p) => say(0.18 + p * 0.1));
    // 葉や花びらのように、ばらばらの小さなかたまりが多すぎて目標の面数に入らないときは、まとまりになるまで粗く作り直す
    if (o.simp && o.target) for (let k = 0; k < 4 && rs > 48 && kinds(m).n * 24 > o.target * 0.6; k++) { rs = Math.round(rs * 0.68); gp = Math.min(8, gp + 1); m = make(); }
    const cell = m.cell; if (o.clean) clean(m, { bits: Math.min(o.bits, least * 0.8) }); bk = o.tex !== "none"; r.built = cell; two = !!HM; if (cutBy && src && src.I.length === m0.T.length) hairOf = HM; }
  let CN = keepN; let ref = null; if (!r.built && (o.simp || o.tex === "bake")) { const K = kinds(m); m.L = K.of; m.S = K.sheet; if (CN) { const c = close(m, { N: CN }); ref = { P: c.P, N: c.N, I: c.I, L: Int32Array.from(c.F, (f) => K.of[f]) }; } }
  if (o.inside) { say(0.4, "見えない面を消しています"); const see = seen(m, thruOf(m, mats)); if (o.simp && o.target < m.T.length / 3) margin(m, see, (1 / Math.sqrt(o.target)) * diagOf(m.X)); if (CN) { const A = []; for (let f = 0; f < see.length; f++) if (see[f]) A.push(CN.subarray(f * 9, f * 9 + 9)); const B = new Float32Array(A.length * 9); A.forEach((a, i) => B.set(a, i * 9)); CN = B; } if (m.L) m.L = m.L.filter((_, f) => see[f]); r.inside = facesOnly(m, see); compact(m); }
  const F = m.T.length / 3, cutF = o.simp && o.target < F;
  if (o.simp && o.target < F) {
    say(0.45, "面を減らしています"); const re = o.tex === "bake" || o.rebuild || (o.tex === "auto" && uv0 && o.target < F * 0.5);
    if (re && !src && o.tex !== "none") keep();
    bk = bk || (re && o.tex !== "none"); const NV = r.built && o.shade === "smooth" && src ? lean(m, R0 && R0.I.length === src.I.length ? R0 : src) : null; const KL = r.built ? kinds(m).of : null, side = two ? new Map(Array.from(KL, (k, f) => [k, m.M[f]])) : null; m = simplify(m, Sx, o.target, { NV, keepUV: !re && (uv0 || !!d.C), detail: o.detail / 100, border: o.border, L: m.L || KL, S: m.L ? m.S : null, N: CN }); if (side && m.L) m.G = Uint8Array.from(m.L, (k) => side.get(k) || 0); if (r.built) m.L = null; // 作り直した形も、離れたかたまりごとに面を割りふる(葉が多い木の、幹が消えないように)
  } else if (o.tex === "bake" && !src) { keep(); bk = true; }
  let maps = null;
  // 面を減らしたときは、いちばん近い元の面(同じ部品の中)から向きをもらう
  if (R0 && r.built) CN = carry(m, { P: R0.P, N: R0.N, I: R0.I }); else if (cutF) CN = m.CN || (ref ? carry(m, ref) : null);
  if (bk) { say(0.5, "展開しています"); const big = src ? texelsOf(m, src, mats) : null, lab = partsFor(m, src, mats, say); if (lab && big) for (let f = 0; f < big.length; f++) if (lab[f] === 2) big[f] *= 1.4; const u = unwrap(m, o.ts, { pad: o.pad, big, lab }); r.charts = u.n; }
  const g = close(m, { shade: o.shade, angle: o.angle, N: CN, face: o.shade === "flat" ? headOf(m.X) : null });
  if (bk) { say(0.6, "色を焼き写しています"); if (m.L && !r.built) g.L = m.L; if (m.G) { g.G2 = Uint8Array.from(g.F, (f) => m.G[f]); src.G2 = hairOf || Uint8Array.from(src.M, (k) => (mats[k]?.hair ? 1 : 0)); } maps = bake(g, { ...src, mats }, o.ts, { nor: o.nor, reach: r.built ? r.built * 2 : 0, even: r.built ? (m.T.length / 3 > 30000 ? 6 : 3) : 0, deep: r.built ? r.built * 9 : 0, wide: m.T.length / 3 <= 30000, turn: !r.built || o.shade === "flat" ? null : R0 && R0.I.length === src.I.length ? R0 : src, sink: r.built && cutF ? Math.min(0.035, 1.3 / Math.sqrt(Math.max(200, m.T.length / 3))) * diagOf(m.X) : 0, seen: src.seen, near: diagOf(m.X) * 0.02 }, (p) => say(0.6 + p * 0.38)); if (maps.cls) { split(g, maps.cls); delete maps.cls; } }
  r.to = m.T.length / 3; return { g, maps, size: o.ts, r, built: !!r.built, two: r.two || [] };
}
// アニメ調の陰影に使う向き: 近くの向きどうしでならす。size = ならす幅(%)、ball = 上の方(頭)を丸い玉の向きに寄せる強さ(%)、top = 頭の高さ(%)
function softN(d, o) {
  const m = open(d), n = m.X.length / 3, ed = edgesOf(m.T), rg = ringsOf(n, ed), cn = vertexN(m), D = diagOf(m.X); let N = new Float32Array(n * 3); for (let i = 0; i < m.T.length; i++) for (let c = 0; c < 3; c++) N[m.T[i] * 3 + c] = cn[i * 3 + c];
  let el = 0, k = 0; for (let e = 0; e < ed.E; e += Math.max(1, (ed.E / 20000) | 0)) { el += Math.hypot(m.X[ed.a[e] * 3] - m.X[ed.b[e] * 3], m.X[ed.a[e] * 3 + 1] - m.X[ed.b[e] * 3 + 1], m.X[ed.a[e] * 3 + 2] - m.X[ed.b[e] * 3 + 2]); k++; } el /= k || 1;
  const w = ((o.size || 0) / 100) * D, it = w > 0 ? Math.max(1, Math.min(300, Math.round(2 * (w / el) * (w / el)))) : 0;
  for (let q = 0; q < it; q++) { const G = new Float32Array(n * 3); for (let v = 0; v < n; v++) { let x = N[v * 3], y = N[v * 3 + 1], z = N[v * 3 + 2]; for (let j = rg.start[v]; j < rg.start[v + 1]; j++) { const u = rg.list[j] * 3; x += N[u]; y += N[u + 1]; z += N[u + 2]; } const l = Math.hypot(x, y, z) || 1; G[v * 3] = x / l; G[v * 3 + 1] = y / l; G[v * 3 + 2] = z / l; } N = G; }
  if (o.ball > 0) {
    const b = boxOf(m.X), H = b[4] - b[1], h = ((o.top || 15) / 100) * H, y0 = b[4] - h; let cx = 0, cy = 0, cz = 0, c = 0; for (let v = 0; v < n; v++) if (m.X[v * 3 + 1] > y0) { cx += m.X[v * 3]; cy += m.X[v * 3 + 1]; cz += m.X[v * 3 + 2]; c++; } if (c) { cx /= c; cy = b[4] - h * 0.55; cz /= c; }
    for (let v = 0; v < n && c; v++) { const t = Math.max(0, Math.min(1, (m.X[v * 3 + 1] - y0) / (h * 0.25))) * (o.ball / 100); if (!(t > 0)) continue; const x = m.X[v * 3] - cx, y = (m.X[v * 3 + 1] - cy) * 0.6, z = m.X[v * 3 + 2] - cz, l = Math.hypot(x, y, z) || 1, p = [N[v * 3] * (1 - t) + (x / l) * t, N[v * 3 + 1] * (1 - t) + (y / l) * t, N[v * 3 + 2] * (1 - t) + (z / l) * t], q = Math.hypot(...p) || 1; for (let i = 0; i < 3; i++) N[v * 3 + i] = p[i] / q; }
  }
  const w1 = weldIds(d.P, D * 1e-6), out = new Float32Array(d.P.length); for (let i = 0; i < out.length / 3; i++) for (let c = 0; c < 3; c++) out[i * 3 + c] = N[w1.gid[i] * 3 + c]; return out;
}
// 点ごとの色(顔・手・髪を見分けて、骨の場所を決めるのに使う)
function colorsOf(d, mats) {
  const n = d.P.length / 3, C = new Float32Array(n * 3).fill(255), px = [0, 0, 0, 0], mk = new Uint16Array(n); if (d.M) for (let i = 0; i < d.I.length; i++) mk[d.I[i]] = d.M[(i / 3) | 0]; for (let i = 0; i < n; i++) { const m = mats?.[mk[i]] || {}; if (m.map && d.UV) sampleTo(m.map, d.UV[i * 2], d.UV[i * 2 + 1], px); else px[0] = px[1] = px[2] = 255; for (let c = 0; c < 3; c++) C[i * 3 + c] = px[c] * (m.color?.[c] ?? 1) * (d.C ? d.C[i * 3 + c] : 1); } return C;
}
if (inWorker) self.onmessage = async (e) => {
  const { id, op, d, mats, o } = e.data; let last = 0; const say = (p, t) => { const n = performance.now(); if (t || n - last > 120) { last = n; self.postMessage({ id, p, t }); } };
  try {
    if (op === "look") self.postMessage({ id, ok: look(d) });
    else if (op === "softN") { const N = softN(d, o); self.postMessage({ id, ok: N }, [N.buffer]); }
    else if (op === "hold") { K = { d, mats, ims: d.ims }; self.postMessage({ id, ok: 1 }); }
    else if (op === "ims") { Object.assign(K.ims, d.ims); for (const k of o.del) delete K.ims[k]; self.postMessage({ id, ok: 1 }); } // 絵だけ入れ替える(3D の形は送り直さない)
    else if (op === "side") { const t = o.turn === "auto" ? guessTurn(d, mats, d.ims[0]).turn : +o.turn || 0, S = guessTurn(d, mats, d.ims[1]).S, at = (a) => S[((t + a) % 360) / 90]; self.postMessage({ id, ok: { l: at(90), b: at(180), r: at(270) } }); }
    else if (op === "yaw") self.postMessage({ id, ok: guessYaw(K.d, K.mats, o.k, K.ims[o.k], o.turn || 0) });
    else if (op === "turn") self.postMessage({ id, ok: guessTurn(K.d, K.mats, K.ims.f) });
    else if (op === "view") {
      // 確かめる絵: 3D の陰影と、その上に重ねる(ずれを合わせた後の)絵
      // まわりに mg 画素の余白を付けて、3D からはみ出した絵も見えるようにする
      const s = setup(K.d, K.mats, o.k, { im: K.ims[o.k], adj: o.adj }, { ...o, look: o.raw }, o.vr || 512), { w, h } = s.ov, mg = Math.round(h * 0.14), w2 = w + mg * 2, h2 = h + mg * 2, im = K.ims[o.k], out = new Uint8ClampedArray(w2 * h2 * 4), s0 = (s.ov.sh ||= shade(K.d, s.ov, K.mats, "sh")), sh = new Uint8ClampedArray(w2 * h2 * 4); let a = 0, u = 0; for (let y = 0; y < h; y++) sh.set(s0.subarray(y * w * 4, (y + 1) * w * 4), ((y + mg) * w2 + mg) * 4);
      for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) { const x1 = x - mg, y1 = y - mg, p = s.at(x1 + 0.5, y1 + 0.5), X = Math.floor(p[0]), Y = Math.floor(p[1]), i = (y * w2 + x) * 4, q = X >= 0 && Y >= 0 && X < im.w && Y < im.h && im.m[Y * im.w + X] ? 1 : 0, f = x1 >= 0 && y1 >= 0 && x1 < w && y1 < h && s.ov.F[y1 * w + x1] >= 0; if (q && f) a++; if (q || f) u++; if (!q) continue; const j = (Y * im.w + X) * 4; out[i] = im.d[j]; out[i + 1] = im.d[j + 1]; out[i + 2] = im.d[j + 2]; out[i + 3] = 255; }
      self.postMessage({ id, ok: { w: w2, h: h2, mg, pad: s.ov.pad, H: h - s.ov.pad * 2, ar: (w - s.ov.pad * 2) / (h - s.ov.pad * 2), sh, im: out, iou: u ? a / u : 0 } }, [sh.buffer, out.buffer]);
    } else if (op === "mesh") { const { mesh, ...adj } = o.adj; void mesh; self.postMessage({ id, ok: (() => { const s = setup(K.d, K.mats, o.k, { im: K.ims[o.k], adj }, { ...o, raw: true }, 512); return autoMesh(s, K.ims[o.k], { pat: (o.pat ?? 100) / 100, cells: o.cells, form: s.col ? null : shade(K.d, s.ov, K.mats, "nm") }); })() });
    } else if (op === "proj") {
      const vs = {}; for (const [k, v] of Object.entries(o.views)) vs[k] = { ...v, im: K.ims[k] }; const r = project(K.d, K.mats, vs, o, o.size, say), t = []; for (const q of r.res) if (q) { t.push(q.d.buffer); for (const e of q.each || []) t.push(e.d.buffer); } self.postMessage({ id, ok: r }, t);
    } else if (op === "rigFind") { const VC = colorsOf(d, mats), turn = o.turn === "auto" ? guessFront(d.P, d.I, VC) : +o.turn || 0; let r; if (o.kind === "auto") { try { r = detect(d.P, d.I, { turn, VC }); } catch { r = template(d.P, d.I, { turn, kind: "adult" }); r.note.push("fail"); } } else r = template(d.P, d.I, { turn, kind: o.kind }); self.postMessage({ id, ok: r }); }
    else if (op === "texParts") { const r = texParts(d, o, say); self.postMessage({ id, ok: r }, [r.id.buffer]); }
    else if (op === "skinTo") { // 新しい形の点に、元の形のいちばん近い面から、骨の重みを写す
      const t = tree(d.P, d.I), NF = faceN({ X: d.P, T: d.I }).N, n = o.P.length / 3, JI = new Uint8Array(n * 4), WT = new Float32Array(n * 4); let last = -1; for (let i = 0; i < n; i++) { const q = nearest(t, o.P[i * 3], o.P[i * 3 + 1], o.P[i * 3 + 2], o.N[i * 3], o.N[i * 3 + 1], o.N[i * 3 + 2], NF, last), w = new Map(); if (q.f >= 0) { last = q.f; for (const [c, k] of [[0, q.w], [1, q.u], [2, q.v]]) { const v = d.I[q.f * 3 + c]; for (let j = 0; j < 4; j++) { const z = d.WT[v * 4 + j] * k; if (z > 0) w.set(d.JI[v * 4 + j], (w.get(d.JI[v * 4 + j]) || 0) + z); } } } const L = [...w].sort((a, b) => b[1] - a[1]).slice(0, 4), s = L.reduce((a, b) => a + b[1], 0); if (!s) { WT[i * 4] = 1; continue; } L.forEach(([b, z], j) => { JI[i * 4 + j] = b; WT[i * 4 + j] = z / s; }); }
      // T ポーズで腕と髪が重なっている所などで、となりの部品の重みを拾った小さな島は、同じ面でつながっているまわりの重みに合わせる
      const wd = weldIds(o.P, 1e-7), g = wd.gid, W = wd.W, rp = wd.rep, T = Uint32Array.from(o.I, (i) => g[i]), rg = ringsOf(W, edgesOf(T)), far = (a, b) => { a = rp[a] * 4; b = rp[b] * 4; let s = 0; for (let i = 0; i < 4; i++) { const w = WT[a + i]; if (!w) continue; let m = 0; for (let j = 0; j < 4; j++) if (WT[b + j] && JI[b + j] === JI[a + i]) m = WT[b + j]; s += Math.min(w, m); } return s < 0.55; };
      const cp = new Int32Array(W).fill(-1), C = []; for (let v = 0; v < W; v++) { if (cp[v] >= 0) continue; const q = [v]; cp[v] = C.length; for (let k = 0; k < q.length; k++) for (let j = rg.start[q[k]]; j < rg.start[q[k] + 1]; j++) { const e = rg.list[j]; if (cp[e] < 0 && !far(q[k], e)) { cp[e] = C.length; q.push(e); } } C.push(q); }
      const from = new Int32Array(W).map((_, i) => i), size = C.map((q) => q.length); for (const c of C.map((_, i) => i).sort((a, b) => size[a] - size[b])) { const L = C[c]; if (L.length > W * 0.03) break; const vote = new Map(), rim = []; for (const v of L) for (let j = rg.start[v]; j < rg.start[v + 1]; j++) { const e = rg.list[j]; if (cp[e] !== c) { vote.set(cp[e], (vote.get(cp[e]) || 0) + 1); rim.push([v, e]); } } if (!vote.size) continue; const to = [...vote].sort((a, b) => b[1] - a[1] || size[b[0]] - size[a[0]])[0][0]; if (size[to] < L.length) continue;
        const done = new Set(); let q = []; for (const [v, e] of rim) if (cp[e] === to && !done.has(v)) { done.add(v); from[v] = from[e]; q.push(v); } for (let k = 0; k < q.length; k++) for (let j = rg.start[q[k]]; j < rg.start[q[k] + 1]; j++) { const e = rg.list[j]; if (cp[e] === c && !done.has(e)) { done.add(e); from[e] = from[q[k]]; q.push(e); } } for (const v of L) cp[v] = to; size[to] += L.length; C[to] = C[to].concat(L); C[c] = []; }
      { const J0 = JI.slice(), W0 = WT.slice(); for (let i = 0; i < n; i++) { const v = g[i], s = from[v]; if (s === v) continue; const a = rp[s] * 4; for (let j = 0; j < 4; j++) { JI[i * 4 + j] = J0[a + j]; WT[i * 4 + j] = W0[a + j]; } } }
      self.postMessage({ id, ok: { JI, WT } }, [JI.buffer, WT.buffer]);
    }
    else if (op === "rig") {
      d.VC = colorsOf(d, mats);
      try { const hr = hairFaces(d.P, d.I, d.VC), Q = turned(d.P, o.turn), b = boxOf(Q); if (hr) d.LG = bodyLabs(Q, d.I, o.J, hr, b[4] - b[1]); } catch (e) { console.warn("[CCA 3D] legs", e); }
      let fp = null; try { fp = facePts(d, mats, o.turn || 0); } catch (e) { console.warn("[CCA 3D] face", e); }
      const r = bind(d, o.J, o, say); if (fp) r.face = Object.fromEntries(Object.entries(fp).map(([k, v]) => [k, [r.P[v * 3], r.P[v * 3 + 1], r.P[v * 3 + 2]]])); if (o.soften) r.N = softN({ P: r.P, I: r.I }, o.soften); self.postMessage({ id, ok: r }, [r.P.buffer, r.N.buffer, r.JI.buffer, r.WT.buffer]);
    } else if (op === "dollAtlas") {
      say(0.02, "UV を展開しています");
      const m = { X: Float64Array.from(d.P), T: Uint32Array.from(d.I), K: Uint32Array.from(d.I), UV: d.UV || null, C: null, M: d.M || new Uint16Array(d.I.length / 3) };
      unwrap(m, o.ts || 2048, { pad: o.pad ?? 6 });
      const g = close(m, { shade: "smooth", sourceMap: true });
      say(0.35, "テクスチャを焼き写しています");
      const maps = bake(g, { P: d.P, N: d.N, UV: d.UV, C: d.C, I: d.I, M: d.M, mats }, o.ts || 2048, { nor: false, wide: false }, (p) => say(0.35 + p * 0.64));
      const transfer = [g.P, g.N, g.UV, g.I, g.F, g.V, maps.map, maps.orm, maps.nor].filter((a) => a?.buffer).map((a) => a.buffer);
      self.postMessage({ id, ok: { g, maps, size: o.ts || 2048 } }, [...new Set(transfer)]);
    } else if (op === "fix") { const r = await fix(d, mats, o, say), t = [r.g.P, r.g.N, r.g.UV, r.g.C, r.g.I, ...Object.values(r.maps || {})].filter(Boolean).map((a) => a.buffer); self.postMessage({ id, ok: r }, t); }
  } catch (err) { self.postMessage({ id, err: String(err?.message || err) }); }
};

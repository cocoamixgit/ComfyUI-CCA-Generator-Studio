// 前髪の形: モデルの前髪の毛束を 1 本ずつ動かして、形を整える。
//  形は「両目の間を 1 とした単位」で決める(u 横・v 縦。目の高さが 0、下がプラス)。絵から読んだ髪の輪郭・前髪の下の線を、そのまま使える
import { rnd, clamp, mix, ss } from "./cca_3d_tie.js";
import { BANG_TRACE } from "./cca_3d_bangs.js";
const mirL = (F) => F.map(([L, R]) => [R, L].map((q) => q.map((x, i) => (i % 2 ? x : -x)))).reverse(); // 左右を逆にした形
// センター分け: 分け目から左右へ分かれ、額の丸みに沿って開き、ほお骨の横へ流れる
const HALF = [[[2, -168, 3, -140, 8, -118, 20, -95, 36, -72, 52, -50, 66, -25, 77, 2, 84, 30], [8, -169, 22, -150, 40, -120, 56, -92, 69, -62, 79, -30, 86, 0, 88, 18, 84, 30]], [[8, -169, 22, -150, 40, -120, 56, -92, 69, -62, 78, -30, 83, 5, 82, 35, 74, 62], [12, -172, 35, -162, 60, -132, 77, -95, 87, -55, 93, -15, 94, 20, 88, 45, 74, 62]]];
const FORMS = { center: [...mirL(HALF), ...HALF], ...BANG_TRACE, sideL: mirL(BANG_TRACE.side), veilL: mirL(BANG_TRACE.veilR) }; Object.assign(FORMS, { blunt: FORMS.comb, hime: FORMS.comb, hideR: FORMS.veilR, hideL: FORMS.veilL });
{ const SR = BANG_TRACE[""][BANG_TRACE[""].length - 2], SL = BANG_TRACE[""][BANG_TRACE[""].length - 1]; for (const k of ["comb", "side", "sideL"]) FORMS[k] = [...FORMS[k], SR, SL]; /* ほおの横へ流れる束は、どの絵にもある */ FORMS.veilR = [...BANG_TRACE.veilR, SR]; FORMS.veilL = mirL(FORMS.veilR); FORMS.hideR = FORMS.veilR; FORMS.hideL = FORMS.veilL; }
// ちびの「目の間に垂れる前髪」: まん中の束が目と目の間へ細く下り、左右は目の上を外へ流れる(毛先の高さは、このまま使う)
{ const l = [[-12, -172, -40, -162, -66, -132, -84, -95, -94, -60, -99, -34], [-6, -170, -20, -152, -32, -126, -42, -100, -64, -62, -88, -36]], c = [-3, -170, -15, -152, -27, -126, -32, -96, -27, -56, -5, -6]; FORMS.cbBetween = [l, [c, c.map((x, i) => (i % 2 ? x : -x))], ...mirL([l])]; }
export const bangForm = (st) => FORMS[st] || FORMS[""];
// 束の下のふち(横 u の所で、いちばん下まで髪がある高さ)
const lowOf = (F) => { const D = {}; for (const [L, R] of F) for (let i = 0; i + 1 < L.length; i += 2) { const a = Math.round(L[i] / 6), b = Math.round(R[i] / 6), v = Math.max(L[i + 1], R[i + 1]); for (let k = Math.min(a, b); k <= Math.max(a, b); k++) D[k] = Math.max(D[k] ?? -999, v); } return (u) => (D[Math.round((u * 100) / 6)] ?? -90) / 100; };
// 絵から読んだ前髪の下の線に、いちばん近い形を選ぶ
export function pickBang(P, st) {
  const n = P.length, L = st === "between" ? ["between", ""] : st === "blunt" ? ["comb"] : ["", "between", "comb", "side", "sideL"]; let best = L[0], e0 = 1e9;
  for (const k of L) { const lo = lowOf(FORMS[k]); let e = 0; for (let i = 0; i < n; i++) { const u = -0.85 + (1.68 * i) / (n - 1); if (Math.abs(u) < 0.6) e += Math.min(0.5, Math.abs(clamp(lo(u), -1.1, 0.2) - clamp(P[i], -1.1, 0.2))); } if (e < e0) { e0 = e; best = k; } }
  return best;
}
// 絵から読んだ「前髪のすき間の線」(列ごとの、最初に肌が見える高さ)をなぞって、毛束の左右のふちの線にする。
//  すき間のいちばん高い所が毛束の境目。境目と境目の間が 1 つの毛束で、左のふち・右のふちは、読んだ線そのもの
//  返す値: { F 毛束の線(FORMS と同じ形), low(u) その列の毛先の高さ }。線があまり読めていないときは null
export function traceBang(T) {
  if (!Array.isArray(T) || T.length < 41) return null; const n = T.length, U = (i) => -1 + (2 * i) / (n - 1), up = (i) => Math.abs(U(i)); let ok = 0, all = 0;
  let q = T.map((v, i) => { if (up(i) < 0.75) { all++; if (v != null && v < 0.06) ok++; } return v != null && (v < 0.06 || up(i) > 0.8) ? Math.max(-1.12, v) : null; }); if (ok < all * 0.55) return null;
  // 読めなかった列: 両側が近ければつなぐ。広くあいている所(髪が目にかかっている所・横の髪)は、目の上まで髪があるとみなす
  q = q.map((v, i) => { if (v != null) return v; let a = i, b = i; while (a >= 0 && q[a] == null) a--; while (b < n && q[b] == null) b++; if (a >= 0 && b < n && b - a < 7) return mix(q[a], q[b], (i - a) / (b - a)); return mix(-0.16, 0.12, ss(0.6, 0.85, up(i))); });
  q = q.map((v, i) => { const w = [q[Math.max(0, i - 1)], v, q[Math.min(n - 1, i + 1)]].sort((x, y) => x - y); return w[1]; });
  for (let g = 0; g < 2; g++) q = q.map((v, i) => (q[Math.max(0, i - 1)] + 2 * v + q[Math.min(n - 1, i + 1)]) / 4);
  q = q.map((v, i) => Math.min(v, mix(0.03, -0.15, ss(0.16, 0.3, up(i)) * (1 - ss(0.76, 0.86, up(i)))))); // 目の上のまぶたの線より下へは、下ろさない
  // 境目: まわりの毛先より 0.16 以上高い、すき間のてっぺん
  const pk = []; let hi = -9, lo = 9, li = 0, look = true; for (let i = 0; i < n; i++) { if (q[i] > hi) hi = q[i]; if (q[i] < lo) { lo = q[i]; li = i; } if (look) { if (q[i] > lo + 0.16) { if (li > 0) pk.push(li); hi = q[i]; look = false; } } else if (q[i] < hi - 0.16) { lo = q[i]; li = i; look = true; } }
  const P = pk.filter((i) => up(i) < 0.9).map((i) => [i, Math.min(q[i], -0.3)]); if (!P.length) return null;
  const ext = (v) => { const K = [[-1.75, 0.2], [-1.6, 0.55], [-1.4, 0.76], [-1.15, 0.9], [-0.9, 0.95], [-0.5, 0.985], [0.5, 1]]; let i = 1; while (i < K.length - 1 && K[i][0] < v) i++; return mix(K[i - 1][1], K[i][1], clamp((v - K[i - 1][0]) / (K[i][0] - K[i - 1][0]), 0, 1)); };
  const ends = [[-1, -9, -1.04], ...P.map(([i, v]) => [i, v, U(i)]), [n, -9, 1.04]], F = [];
  for (let k = 0; k + 1 < ends.length; k++) {
    const [i0, v0, x0] = ends[k], [i1, v1, x1] = ends[k + 1], S = []; for (let i = Math.max(0, i0); i <= Math.min(n - 1, i1); i++) if (up(i) < 0.78 || i1 - i0 < 6) S.push(q[i]); const s = (S.length ? S : [-0.2]).sort((a, b) => a - b), vb = clamp(Math.max(s[Math.floor((s.length - 1) * 0.92)] - 0.12, v0 + 0.06, v1 + 0.06), -0.9, -0.1), A = [], B = [], out0 = i0 < 0, out1 = i1 >= n;
    for (let j = 0; j < 15; j++) { const v = mix(-1.72, vb, j / 14); let l, r;
      if (out0 || v <= v0) l = x0 * (out0 ? ext(v) : ext(v) / ext(v0)); else { let i = i0; while (i < i1 && q[i] < v) i++; l = U(i); }
      if (out1 || v <= v1) r = x1 * (out1 ? ext(v) : ext(v) / ext(v1)); else { let i = i1; while (i > i0 && q[i] < v) i--; r = U(i); }
      if (l > r - 0.015) { const m = (l + r) / 2; l = m - 0.01; r = m + 0.01; } A.push(Math.round(l * 100), Math.round(v * 100)); B.push(Math.round(r * 100), Math.round(v * 100)); }
    F.push([A, B]);
  }
  return { F: [...F, FORMS.comb[FORMS.comb.length - 2], FORMS.comb[FORMS.comb.length - 1]], low: (u) => { const x = clamp(((u + 1) / 2) * (n - 1), 0, n - 1), i = Math.min(n - 2, Math.floor(x)); return mix(q[i], q[i + 1], x - i); } };
}
// もみあげ: 横の髪のうち、耳より前の毛束を、後ろの髪とは別の 1 つの束にまとめる(つむじ → こめかみ → ほおの横 → 鎖骨)
//  前のふち・後ろのふちの線 [高さ, 前のふちの横, 前後, 後ろのふちの横, 前後]。前のふちは、ほおの線に沿って内側へ入る
const LOCK = [[-0.35, 1.02, 0.58, 1.23, 0.21], [0, 0.98, 0.68, 1.22, 0.23], [0.3, 0.92, 0.76, 1.2, 0.27], [0.5, 0.88, 0.8, 1.18, 0.3], [0.8, 0.85, 0.83, 1.15, 0.36], [1.3, 0.81, 0.85, 1.1, 0.46], [1.8, 0.77, 0.88, 1.04, 0.58], [2.4, 0.7, 0.93, 0.97, 0.71], [3, 0.64, 0.98, 0.9, 0.82]];
const lockAt = (v) => { let i = 1; while (i < LOCK.length - 1 && LOCK[i][0] < v) i++; const a = LOCK[i - 1], b = LOCK[i], t = clamp((v - a[0]) / (b[0] - a[0]), 0, 1); return a.map((x, k) => mix(x, b[k], t)); };
//  B 片側の毛束の一覧。o: { a 束にまとめる割合 0〜1, inn さらに内側へ寄せる量, h 髪の長さの設定, lt もみあげの長さの設定, ci 毛先の巻き(プラスで内・マイナスで外), cut 切りそろえる高さ(姫カット), edge(v) 絵から読んだ前のふち, front(u, v) そこで顔の面より前に出るのに要る前後の位置 }
//    tie: { v 結ぶ高さ, len 結んだ先の長さ, body(u, v) 胸・肩の面 } 横の髪を下で結ぶ。結ぶ所へ集めて丸く束ね、その先は体の前へ垂らす(遊び毛は結ばずに残す)
//  毛先は 3 つの房に分かれ、長さをずらして、それぞれ細くとがる。モデルにある細い毛束は、房から少し離れて流れる遊び毛にする(太いままだと、うどんのように見える)
export function sideLock(B, o) {
  const zs = B.map((b) => b.z0), z1 = Math.max(...zs), z0 = Math.min(...zs), h = o.h || 0, lt = o.lt || 0, dv = (v) => (v < 0.7 ? v : 0.7 + (v - 0.7) * (1 + h)), TIP = [2.95, 2.35, 2.65], MID = [0.08, 0.5, 0.92], BEND = [-0.07, 0.02, 0.05], fine = B.filter((b) => b.w < 0.09).sort((x, y) => y.z0 - x.z0), FLY = [[2.05, -0.1, 0.05, 0.02], [3.2, 0.1, 0.05, 0.5], [2.3, -0.02, 0.1, 0.3]]; // 遊び毛 [毛先の高さ, 横へ離れる量, 前へ離れる量, 束の中の位置]
  // 前のふちの前後の位置: 顔の面より前に出し、ほお骨の所から、なだらかに下げる
  const zF = Array.from({ length: 121 }, (_, j) => { const v = -2 + j * 0.05, L = lockAt(v); return Math.max(L[2], v > -0.75 && v < 1.35 && o.front ? o.front(((o.edge && o.edge(v)) ?? L[1] - o.inn) + 0.1, v) : -9); });
  for (let j = 1; j < 121; j++) zF[j] = Math.max(zF[j], zF[j - 1] - 0.35 * 0.05); for (let j = 119; j >= 0; j--) zF[j] = Math.max(zF[j], zF[j + 1] - (j > 62 ? 1.7 : 0.55) * 0.05); for (let g = 0; g < 10; g++) for (let j = 62; j < 120; j++) zF[j] = Math.max(zF[j], (zF[j - 1] + zF[j + 1]) / 2); // あごより下は、まっすぐ下ろしてから、鎖骨・胸の面に沿わせる
  const zAt = (v) => { const x = clamp((v + 2) / 0.05, 0, 119.999), i = Math.floor(x); return mix(zF[i], zF[i + 1], x - i); };
  const vM = Math.max(...B.map((b) => dv(b.c[b.c.length - 1][1]))), T = o.cut == null ? o.tie : null; const FLT = T && [[T.v - 0.34, -0.05, 0.03, 0.02], [T.v - 0.12, 0.03, 0.03, 0.12], [T.v - 0.22, -0.01, 0.04, 0.07]]; /* 結んだときの遊び毛: 結び目の前を横切らず、その上で終わる */
  // 結ぶ所の真ん中(横・前後)と、その上下の道。結ぶ所は耳の真下(あごの角より後ろ・首の横)。その先は、肩の前を越えて、胸の面に沿って垂れる
  const tB = T && T.body(0.9, T.v), tK = T && { u: 0.92, z: Math.max(0.13, tB > -8 ? tB + 0.17 : -9) }, tU = (s) => tK.u - 0.16 * ss(0.2, 1.8, s), tZ = T && Array.from({ length: 121 }, (_, j) => { const q = T.body(tU(j * 0.05), T.v + j * 0.05); return Math.max(tK.z, q > -8 ? q + 0.13 : -9); });
  if (T) { for (let j = 119; j > 0; j--) tZ[j] = Math.max(tZ[j], tZ[j + 1] - 0.95 * 0.05); for (let j = 1; j < 121; j++) tZ[j] = Math.max(tZ[j], tZ[j - 1] - 0.1 * 0.05); for (let g = 0; g < 6; g++) for (let j = 1; j < 120; j++) tZ[j] = Math.max(tZ[j], (tZ[j - 1] + tZ[j + 1]) / 2); tZ[0] = tK.z; }
  const tC = (v, mu, mz) => { if (v < T.v) { const a = ss(T.v - 0.75, T.v, v); return [mix(mu, tK.u, a) + 0.09 * Math.sin(Math.PI * Math.min(1, a * 1.02)), mix(mz, tK.z, a)]; /* 結ぶ所のすぐ上は、ふっくらさせてから、急に絞る */ } const x = clamp((v - T.v) / 0.05, 0, 119.99), i = Math.floor(x); return [tU(v - T.v), mix(tZ[i], tZ[i + 1], x - i)]; };
  return B.map((b) => {
    const sg = Math.sign(b.c[b.c.length - 1][0]), t = z1 > z0 ? (z1 - b.z0) / (z1 - z0) : 0.5, g = Math.min(2, Math.floor(t * 3)), fy = o.cut != null ? null : (T ? FLT : FLY)[fine.indexOf(b) % 3], ve = dv(b.c[b.c.length - 1][1]), vt = T && fy ? fy[0] : T ? T.v + T.len * [1, 0.86, 0.93][g] * (0.95 + 0.1 * t) : o.cut != null ? o.cut + 0.03 : ((x) => (lt > 0 ? x : Math.min(ve, x)))(0.7 + ((fy ? fy[0] : TIP[g]) - 0.7) * (1 + h * 0.6) * (1 + lt));
    const hb = o.cut != null ? 0.7 : Math.min(0.7, vt * 0.4); // ここから下の長さだけを変える(短いときも、毛先が細くなる長さを残す)
    // その毛束の、高さ v での元の場所
    const at = (v) => { let i = 1; while (i < b.c.length - 1 && b.c[i][1] < v) i++; const p = b.c[i - 1], q = b.c[i], f = clamp((v - p[1]) / Math.max(1e-6, q[1] - p[1]), 0, 1); return p.map((x, k) => mix(x, q[k], f)); };
    // 巻きの向き: 毛束の中ほどが少し外へふくらんでから、毛先が顔のほうへ巻き込む(cu 内 +・外 −、cz 手前 +・後ろ −)。動かした先で、ほおや胸の面に入らないようにする
    const VT = o.cut != null || (T && !fy) ? vt : ((x) => (lt > 0 ? x : Math.min(vM, x)))(0.7 + (TIP[0] - 0.7) * (1 + h * 0.6) * (1 + lt)), vs = T && !fy ? Math.max(T.v + 0.35, VT - 1.2) : Math.max(Math.min(0.7, VT * 0.4) * 0.6, VT - 1.9), LC = VT - vs, /* どの毛束も、いちばん長い毛束と同じ曲がりに沿わせる(1 本ずつ別の所から曲げると、くしのように割れる) */ roll = (p, v, sg) => { const s = clamp((v - vs) / (LC + 0.05), 0, 1), cu = (o.cu || 0) * (T ? (fy ? 0.12 : 0.45) : 1), cz = (o.cz || 0) * (T ? (fy ? 0.12 : 0.45) : 1); if (!s || !(cu || cz)) return p; const u = p.u - cu * LC * (0.36 * s ** 2.2 - (cu > 0 ? 0.1 : 0.04) * Math.sin(Math.PI * Math.min(1, s * 1.15))), z = p.z + (cz < 0 ? cz * LC * 0.34 * s ** 1.4 : 0), f = o.front && v > 0.2 ? o.front(u, v) : -9; const t0 = sg > 0 ? 0 : Math.PI, dw = Math.atan2(Math.sin(t0 - p.w), Math.cos(t0 - p.w)); /* 巻いた所は、毛束の平らな面を正面へ向ける(細い線に見えないように) */ return { ...p, u, z: Math.max(z, mix(z, f + 0.02, ss(0, 0.25, s))) + Math.max(0, cz) * LC * 0.26 * s ** 1.8 * (1 - 0.9 * ss(1.2, 1.9, v)), w: p.w + dw * 0.75 * Math.abs(cu) * ss(0.1, 0.7, s), fat: 1 + 0.9 * Math.abs(cu) * ss(0.3, 0.8, s) }; };
    const goal = (v, t0) => roll(T && !fy ? bind(goal0(v, t0), v, t0) : goal0(v, t0), v, sg);
    // 結ぶ所で丸く束ね、その先は少し広がってから、毛先へ細くなる
    const bind = (p, v, q) => { const L = lockAt(v), mu = (((o.edge && o.edge(v)) ?? L[1] - o.inn) + 0.1 + L[3]) / 2, mz = (zAt(v) + L[4]) / 2, [cu, cz] = tC(v, mu, mz), k = ss(T.v - 0.55, T.v - 0.02, v), dn = ss(T.v + 0.02, T.v + 0.5, v), sp = v < T.v ? 1 - k : 0, a = (q * 1.94 + 0.03) * Math.PI * 2, R = (0.07 + 0.13 * dn * (1 - 0.85 * ss(T.v + 0.7, vt, v))) * k, r = R * (0.5 + 0.5 * ((q * 7.3) % 1)), wt = sg > 0 ? a + Math.PI / 2 : Math.PI / 2 - a, dw = wt - p.w - Math.PI * Math.round((wt - p.w) / Math.PI); /* 平らな面は、近いほうへだけ回す(くるくるねじれないように) */ return { ...p, u: cu + (p.u - mu) * sp + Math.cos(a) * r, z: cz + (p.z - mz) * sp + Math.sin(a) * r * 0.8, w: p.w + dw * k * 0.85, tk: k }; };
    const goal0 = (v, t0) => { const L = lockAt(v), e = o.edge && o.edge(v), uF = (e ?? L[1] - o.inn) + 0.1, c = o.cut != null ? 0 : 0.85 * ss(Math.min(0.9, vt * 0.5), vt, v), q = mix(t0, fy ? fy[3] : MID[g], c), f1 = fy ? ss(0.1, 1.2, v) * (0.75 + 0.35 * Math.sin((v - 0.2) * 2.3)) : 0, fz = zAt(T && fy ? Math.min(v, -0.05) : v), du = L[3] - uF, dz = L[4] - fz, n = Math.hypot(du, dz) || 1, out = 0.11 * n * Math.sin(Math.PI * q) * (1 - c * 0.5), bd = o.cut != null ? 0 : fy ? fy[1] * f1 : BEND[g] * ss(Math.max(vt - 0.9, vt * 0.4), vt, v), cl = o.cut != null ? 0 : (o.ci || 0) * 0.3 * ss(vt - 0.75, vt + 0.05, v) ** 1.5; return { u: uF + du * q + (-dz / n) * out + bd - cl, n, z: fz + dz * q + (du / n) * out + (fy ? fy[2] * f1 * (1 - ss(1.2, 1.9, v)) : 0), w: Math.atan2(dz, sg * du) + sg * 0.42 * (1 - q) }; };
    const top = goal(-0.35, t), oT = at(-0.35), c = [], k = [], tw = [], hv = [];
    // その毛束の点を置く高さ。結ぶときは、いちばん近い点を結ぶ高さにぴったり合わせる(くびれが、点と点の間に落ちないように)
    const VV = b.c.map((p) => { const v0 = p[1], d0 = dv(v0); return v0 < hb ? v0 : o.cut != null ? (d0 < o.cut ? d0 : o.cut + (0.03 * (d0 - o.cut)) / Math.max(0.1, ve - o.cut)) : hb + ((d0 - hb) * (vt - hb)) / Math.max(0.05, ve - hb); });
    if (T && !fy) { let jk = 0; VV.forEach((v, j) => { if (j > 8 && Math.abs(v - T.v) < Math.abs(VV[jk] - T.v)) jk = j; }); const dl = T.v - VV[jk]; for (let j = 0; j < VV.length; j++) VV[j] += dl * Math.max(0, 1 - Math.abs(j - jk) / 5); }
    for (const [j0, p] of b.c.entries()) {
      const v0 = p[1], d0 = dv(v0), v = VV[j0], w = ss(-1.5, -0.35, v) * o.a, G = v < -0.35 ? top : goal(v, t), O = v < -0.35 ? oT : at(v0), y = mix(d0, v, o.a);
      c.push([p[0] + (sg * G.u - O[0]) * w, y + (v0 - d0), p[2] + (G.z - O[2]) * w]);
      k.push(mix(1, o.cut != null ? 1.05 : fy ? (T ? mix(0.62, 0.08, ss(vt - 0.75, vt, v)) : 0.85) : mix(clamp((0.38 * G.n) / b.w, 1.05, 2.4), 0.22, ss(Math.max(vt - 1.7, vt * 0.3), vt - 0.05, v)), ss(-0.9, -0.2, v) * o.a) * (G.fat || 1)); if (G.tk) { const kT = 0.1 / b.w, k0 = k[k.length - 1]; k[k.length - 1] = v > T.v + 1e-6 ? mix(kT, k0 * 1.6, ss(T.v, T.v + 0.55, v)) : mix(k0, kT, G.tk); } tw.push((G.w - Math.atan2(-0.427, sg * 0.11)) * w); hv.push(y);
    }
    // 髪の絵の縦の位置: 同じ高さの、短くしていない髪と同じ色になる所
    const uv = b.c.map((p, j) => { const y = hv[j]; let i = 1; while (i < b.c.length - 1 && dv(b.c[i][1]) < y) i++; const y0 = dv(b.c[i - 1][1]), y1 = dv(b.c[i][1]); return y1 > y0 && p[1] > 0 ? mix(b.v[i - 1], b.v[i], clamp((y - y0) / (y1 - y0), 0, 1)) : b.v[j]; });
    return { c, k, tw, uv, y: hv, lk: clamp((vt - hb) / Math.max(0.05, ve - hb), 0.05, 1) };
  });
}
// 内巻きの遊び毛: 耳の前から生えるもみあげの 1 束が、横の髪の前のふちからほどけて、ほおのふちに沿って下り、細くなりながら顔のほうへ巻く。毛先は針のようにとがり、口より上で終わる。
//  太い 1 本と、その下に沿う細い 1 本で、1 束に見せる。値: [横, 縦, 幅] の列(両目の間 = 1)。はじめの点は、そのときの横の髪の前のふちにつなぐ
export const CURL_IN = [
  [[1.08, -0.2, 0.17], [1.075, 0, 0.175], [1.045, 0.14, 0.165], [0.985, 0.265, 0.142], [0.91, 0.365, 0.115], [0.83, 0.435, 0.086], [0.755, 0.473, 0.056], [0.69, 0.487, 0.032], [0.635, 0.483, 0.015], [0.58, 0.465, 0.002]],
  [[1.12, -0.2, 0.05], [1.12, 0.05, 0.055], [1.09, 0.22, 0.05], [1.03, 0.365, 0.044], [0.955, 0.475, 0.036], [0.875, 0.545, 0.027], [0.8, 0.578, 0.017], [0.73, 0.575, 0.002]],
];
// 耳より後ろの横の髪: 耳の下から、肩の後ろへ流す(肩の中へ突き刺さらないように・もみあげの後ろに、まっすぐな壁ができないように)
//  o: { a 流す割合, h 髪の長さの設定, back(u, v) その高さまでの、肩・腕の背中側の面の前後の位置 }。肩に届かない短い髪は、そのまま
export function sweepBack(B, o) {
  const zs = B.map((b) => b.z0), z1 = Math.max(...zs), z0 = Math.min(...zs), h = o.h || 0, dv = (v) => (v < 0.7 ? v : 0.7 + (v - 0.7) * (1 + h));
  return B.map((b, i) => {
    const e = b.c[b.c.length - 1], sg = Math.sign(e[0]), r = z1 > z0 ? (b.z0 - z0) / (z1 - z0) : 0.5, ve = dv(e[1]), dep = ss(1.5, 2, ve) * o.a, zg = Math.min(b.z0, o.back(Math.abs(e[0]) - 0.1, Math.min(ve, 2.7)) - 0.07 - 0.1 * (1 - r) - (i % 3) * 0.012), v0 = mix(0.75, 0.35, r);
    const f = b.c.map((p) => ss(v0, 1.75, dv(p[1])) * dep);
    return { c: b.c.map((p, j) => [p[0] - sg * 0.12 * (1 - r) * f[j], p[1], mix(p[2], Math.min(p[2], zg), f[j])]), k: b.c.map((p) => mix(1, b.w < 0.14 ? 1.9 : 1.15, ss(-1.9, -1.3, p[1])) /* 細い毛束の所は、隣とのすき間から肌が線のように見えるので、少し広げる */), tw: b.c.map((p, j) => -sg * 0.9 * (0.4 + 0.6 * r) * f[j]) };
  });
}
// モデルの前髪の毛束を、選んだ形へ動かす。毛束の数・根元・頭に沿う所はそのままで、額から下の流れだけを、形の線に沿わせる
//  B 毛束の一覧 [{ c: 根元から毛先への芯の点 [横, 縦, 前後](両目の間 = 1、両目の真ん中が 0、縦は下がプラス), w: 太さ }]
//  返す値: 毛束ごとの { c 動かした芯の点, k 太さの倍率(芯の点ごと), a 束の中の位置, g 束の番号 }
// つむじの点をふさぐ: 前髪の根元だけを、後ろの髪の根元の下へ少し入れる
// ちびの前髪: 束ごとの道 [横, 高さ, 幅](単位は両目の間。目の高さが 0、上がマイナス。横のプラスは画面の右)。広い束・細い束の順
const mirS = (L) => L.map((a) => a.map(([u, v, w]) => [-u, v, w]));
const CB = (() => {
  const twoS = [[[0.62, -0.95, 0.5], [0.75, -0.55, 0.42], [0.88, -0.2, 0.3], [0.96, 0.1, 0.17], [0.98, 0.36, 0.03]], [[0.9, -0.95, 0.5], [1.0, -0.5, 0.45], [1.04, -0.1, 0.34], [1.02, 0.3, 0.05]]], twoN = [[[0.5, -1, 0.22], [0.62, -0.55, 0.2], [0.8, -0.2, 0.14], [0.94, 0.1, 0.03]]];
  const two = { w: [...twoS, ...mirS(twoS), [[-0.24, -0.95, 0.46], [-0.2, -0.5, 0.32], [-0.13, -0.2, 0.26], [-0.17, 0.05, 0.18], [-0.28, 0.24, 0.02]], [[0.24, -0.95, 0.46], [0.19, -0.5, 0.32], [0.15, -0.2, 0.24], [0.23, 0, 0.16], [0.35, 0.15, 0.02]], [[0, -0.95, 0.5], [0, -0.5, 0.4], [-0.02, -0.2, 0.24], [-0.05, -0.02, 0.02]], [[0.05, -0.95, 0.4], [0.05, -0.5, 0.3], [0.06, -0.2, 0.16], [0.07, -0.06, 0.02]]],
    n: [...twoN, ...mirS(twoN), [[-0.36, -0.95, 0.2], [-0.29, -0.5, 0.16], [-0.21, -0.15, 0.11], [-0.27, 0.2, 0.02]], [[0.36, -0.95, 0.2], [0.28, -0.5, 0.15], [0.24, -0.15, 0.1], [0.34, 0.13, 0.02]], [[-0.12, -0.95, 0.2], [-0.09, -0.5, 0.15], [-0.08, -0.15, 0.1], [-0.16, 0.1, 0.02]], [[0.12, -0.95, 0.2], [0.1, -0.5, 0.15], [0.13, -0.15, 0.1], [0.22, 0.06, 0.02]]] };
  const cR = [[[0.16, -1.15, 0.32], [0.32, -0.76, 0.34], [0.6, -0.42, 0.28], [0.86, -0.14, 0.15], [0.95, 0.1, 0.03]], [[0.42, -1.25, 0.36], [0.7, -0.82, 0.4], [0.93, -0.36, 0.3], [1, 0.08, 0.16], [0.98, 0.32, 0.03]], [[0.28, -1.2, 0.34], [0.5, -0.8, 0.36], [0.78, -0.4, 0.28], [0.95, -0.02, 0.14], [0.97, 0.2, 0.03]], [[0.74, -1.2, 0.52], [0.96, -0.7, 0.42], [1.03, -0.2, 0.3], [1.02, 0.25, 0.04]]];
  const cN = [[[0.09, -1, 0.14], [0.2, -0.74, 0.15], [0.48, -0.42, 0.13], [0.82, -0.14, 0.02]], [[0.3, -1.1, 0.15], [0.5, -0.76, 0.15], [0.78, -0.4, 0.12], [0.95, 0, 0.02]], [[0.5, -1.15, 0.15], [0.75, -0.75, 0.15], [0.95, -0.3, 0.12], [1, 0.12, 0.02]]];
  const seven = { w: [[[0.12, -1.1, 0.3], [-0.05, -0.75, 0.36], [-0.4, -0.47, 0.3], [-0.75, -0.3, 0.2], [-0.92, -0.18, 0.03]], [[0.02, -1.2, 0.3], [-0.2, -0.8, 0.36], [-0.55, -0.5, 0.32], [-0.85, -0.22, 0.2], [-0.96, 0.02, 0.03]], [[-0.18, -1.3, 0.42], [-0.48, -0.88, 0.44], [-0.7, -0.5, 0.34], [-0.93, -0.12, 0.2], [-0.98, 0.18, 0.03]], [[-0.62, -1.25, 0.54], [-0.92, -0.8, 0.48], [-1.02, -0.4, 0.36], [-1.02, 0, 0.24], [-1, 0.35, 0.03]],
    [[0.34, -1.15, 0.3], [0.5, -0.8, 0.32], [0.7, -0.45, 0.26], [0.88, -0.12, 0.15], [0.95, 0.12, 0.03]], [[0.5, -1.25, 0.36], [0.78, -0.8, 0.38], [0.95, -0.35, 0.3], [1, 0.1, 0.16], [0.98, 0.34, 0.03]], [[0.42, -1.2, 0.32], [0.65, -0.8, 0.34], [0.84, -0.4, 0.26], [0.96, 0, 0.13], [0.97, 0.22, 0.03]], [[0.74, -1.2, 0.52], [0.96, -0.7, 0.42], [1.03, -0.2, 0.3], [1.02, 0.25, 0.04]]],
    n: [[[0.17, -0.98, 0.13], [0.07, -0.68, 0.13], [-0.2, -0.44, 0.12], [-0.5, -0.33, 0.09], [-0.74, -0.27, 0.02]], [[0.05, -1.1, 0.14], [-0.15, -0.76, 0.15], [-0.48, -0.46, 0.13], [-0.84, -0.24, 0.02]], [[-0.1, -1.2, 0.16], [-0.4, -0.78, 0.16], [-0.72, -0.46, 0.13], [-0.94, -0.12, 0.02]], [[-0.2, -1.3, 0.16], [-0.55, -0.85, 0.16], [-0.85, -0.45, 0.13], [-0.98, 0.04, 0.02]], [[0.27, -1, 0.14], [0.4, -0.74, 0.14], [0.6, -0.42, 0.12], [0.86, -0.08, 0.02]], [[0.45, -1.1, 0.14], [0.65, -0.75, 0.15], [0.84, -0.38, 0.12], [0.95, 0.04, 0.02]]] };
  return { between: two, center: { w: [...cR, ...mirS(cR)], n: [...cN, ...mirS(cN)] }, seven };
})();
export const BANG_PLAY = [
  [[-26, -150, -47, -110, -61, -84, -64, -62, -59, -43, -47, -29, -29, -17], [-22, -150, -41, -112, -53, -86, -56, -64, -51, -46, -41, -32, -29, -17], { z: 0.06, play: 1 }],
  [[44, -150, 56, -110, 60, -84, 59, -62, 53, -43, 45, -29, 33, -15], [50, -150, 66, -110, 73, -84, 72, -62, 64, -43, 52, -28, 33, -15], { z: 0.06, play: 1 }],
  [[2, -160, 3, -130, 0, -96, -9, -74, -25, -56, -52, -46], [10, -160, 12, -130, 9, -96, -1, -70, -19, -51, -52, -46], { z: 0.09, play: 1 }],
  [[10, -160, 12, -130, 10, -92, 1, -66, -14, -44, -43, -27], [18, -160, 21, -130, 19, -92, 10, -62, -6, -39, -43, -27], { z: 0.1, play: 1 }]];
export const isCB = (st) => !!CB[st];
// 等身大の前髪も、同じ見本の線から作る: 束の道の左右のふち
const edgesOf = (F) => [...F.w, ...F.n].filter((a) => a[a.length - 1][1] < 0.3).map((a) => [-1, 1].map((q) => [[a[0][0] * 0.3, -1.72, a[0][2] * 0.35], [a[0][0] * 0.7, -1.45, a[0][2] * 0.8], ...a].flatMap(([u, v, w]) => [Math.round((u + (q * w) / 2) * 100), Math.round(v * 100)])));
FORMS.seven = edgesOf(CB.seven);
{ const lobe = [[30, -145, 44, -95, 55, -60, 72, -28, 86, -4, 95, 12], [60, -150, 85, -95, 100, -50, 105, -10, 103, 8, 97, 14]];
  FORMS.two = [lobe, ...mirL([lobe]), /* まん中の 2 束は、目と目の間で交差する: 左から来た束は右下へ、右から来た束はその手前を通って左下へ流れ、毛先が X の形に重なる */
    [[-30, -145, -46, -90, -38, -60, -27, -34, -14, -8, -5, 13, 6, 36], [0, -145, 0, -90, 3, -50, 9, -22, 12, 0, 11, 18, 6, 36], { z: 0 }], [[0, -145, 0, -90, -2, -50, -5, -20, -8, 0, -15, 16, -24, 31], [30, -145, 45, -90, 36, -60, 24, -36, 11, -12, -4, 11, -24, 31], { z: 0.05 }]]; }
export function chibiBang(B, st, o = {}) {
  const F = CB[st], at = (c, v) => { let i = 1; while (i < c.length - 1 && c[i][1] < v) i++; const p = c[i - 1], q = c[i], f = clamp((v - p[1]) / (q[1] - p[1] || 1), 0, 1); return mix(p[2], q[2], f); }, mid = B.filter((b) => Math.abs(b.c[b.c.length - 1][0]) < 0.4), out = [...B].sort((a, b) => Math.abs(b.c[b.c.length - 1][0]) - Math.abs(a.c[a.c.length - 1][0]))[0];
  const front = (v) => mid.reduce((s, b) => s + at(b.c, Math.min(v, -0.42)), 0) / mid.length, p0 = out.c[out.c.length - 1], zf = front(p0[1]), zc = (zf * zf - p0[0] * p0[0] - p0[2] * p0[2]) / (2 * (zf - p0[2]) || 1);
  const rad = (v) => Math.max(1.12 * ss(-1.6, -1, v), front(v) - zc), depth = (u, v) => { const r = rad(v); return zc + Math.sqrt(Math.max(r * r * 0.02, r * r - u * u)); };
  const spl = (A, x) => { const n = A.length, i = Math.min(n - 2, Math.floor(x)), f = x - i, g = (j) => A[clamp(j, 0, n - 1)]; return [0, 1, 2].map((m) => 0.5 * (2 * g(i)[m] + (g(i + 1)[m] - g(i - 1)[m]) * f + (2 * g(i - 1)[m] - 5 * g(i)[m] + 4 * g(i + 1)[m] - g(i + 2)[m]) * f * f + (3 * g(i)[m] - g(i - 1)[m] - 3 * g(i + 1)[m] + g(i + 2)[m]) * f * f * f)); };
  const wide = B.map((b, i) => i).filter((i) => B[i].w > 0.7).sort((p, q) => B[p].c[B[p].c.length - 1][0] - B[q].c[B[q].c.length - 1][0]), thin = B.map((b, i) => i).filter((i) => B[i].w <= 0.7).sort((p, q) => B[p].c[B[p].c.length - 1][0] - B[q].c[B[q].c.length - 1][0]), res = [];
  for (const [ids, T, dz] of [[wide, F.w, 0], [thin, F.n, 0.035]]) {
    const L = T.map((a, i) => [a, i]).sort((p, q) => p[0][1][0] - q[0][1][0]);
    ids.forEach((i, q) => {
      const b = B[i], [a, ti] = L[q % L.length], [u1, v1, w1] = a[0], n = b.c.length, tipV = a[a.length - 1][1], sv = (v) => { const e = ss(-0.9, tipV, v); return v + e * ((o.dv || 0) + (o.even || 0) * (-0.24 - tipV)); };
      const far = Math.abs(u1) > 0.6 ? 1 : 0, pts = [[u1 * (far ? 0.25 : 0.12), -1.8, w1 * (far ? 0.5 : 0.25)], [u1 * (far ? 0.68 : 0.42), v1 - (1.8 + v1) * 0.62, w1 * (far ? 1 : 0.7)], [u1 * (far ? 0.92 : 0.78), v1 - (1.8 + v1) * 0.28, w1 * (far ? 1.05 : 0.95)], ...a.map(([u, v, w]) => [u * mix(1, o.pw || 1, ss(-1.6, -0.8, v)), sv(v), w])], K = 120, S = [], len = [0];
      for (let k = 0; k <= K; k++) { const r = spl(pts, (k / K) * (pts.length - 1)), q = rad(r[1]) * 0.96; r[0] = clamp(r[0], -q, q); S.push([r[0], r[1], depth(r[0], r[1]) + dz * ss(-1.5, -1, r[1]) + 0.012 * (ti % 3), Math.max(0.01, r[2])]); if (k) len.push(len[k - 1] + Math.hypot(S[k][0] - S[k - 1][0], S[k][1] - S[k - 1][1], S[k][2] - S[k - 1][2])); }
      const l0 = [0]; for (let j = 1; j < n; j++) l0.push(l0[j - 1] + Math.hypot(...[0, 1, 2].map((m) => b.c[j][m] - b.c[j - 1][m])));
      const c = [], k = []; for (let j = 0; j < n; j++) { const x = (l0[j] / l0[n - 1]) * len[K]; let e = 1; while (e < K && len[e] < x) e++; const f = clamp((x - len[e - 1]) / Math.max(1e-9, len[e] - len[e - 1]), 0, 1), p = S[e - 1].map((v, m) => mix(v, S[e][m], f)), t = ss(0.02, 0.2, l0[j] / l0[n - 1]); c.push([0, 1, 2].map((m) => mix(b.c[j][m], p[m], t))); k.push(mix(1, clamp((p[3] * 1.12) / Math.max(0.04, o.rowW(b, j)), 0.05, 1.6), t)); }
      res[i] = { c, k };
    });
  }
  return res;
}
export const tuckRoot = (c) => c.map((p, j) => (j < 6 ? [p[0], p[1] - 0.012 * (1 - j / 6), p[2] - 0.13 * (1 - j / 6) ** 2] : p));
export function moveBangs(B, F, o = {}) {
  const line = (A) => { const n = A.length / 2; return (t) => { const x = clamp(t, 0, 1) * (n - 1), i = Math.min(n - 2, Math.floor(x)), f = x - i, g = (j, m) => A[clamp(j, 0, n - 1) * 2 + m] / 100; return [0, 1].map((m) => 0.5 * (2 * g(i, m) + (g(i + 1, m) - g(i - 1, m)) * f + (2 * g(i - 1, m) - 5 * g(i, m) + 4 * g(i + 1, m) - g(i + 2, m)) * f * f + (3 * g(i, m) - g(i - 1, m) - 3 * g(i + 1, m) + g(i + 2, m)) * f * f * f)); }; };
  const atV = (l, v) => { let a = 0, b = 1; for (let k = 0; k < 24; k++) { const m = (a + b) / 2; if (l(m)[1] < v) a = m; else b = m; } return a; }, vA = -1.15, vB = -1;
  // 形の束を左から並べ、額の高さでの幅に合わせて、モデルの毛束を割り当てる(並びの順は変えない)
  // ちびは目が大きいので、ほおへ流れる束は使わず、毛先を目の上で止める
  const F1 = o.cb && !o.eye ? F.filter(([a, b]) => Math.max(a[a.length - 1], b[b.length - 1]) <= 45) : F, G = F1.map(([a, b, x]) => { const L = line(a), R = line(b), tl = atV(L, vB), tr = atV(R, vB); return { L, R, u0: L(tl)[0], u1: R(tr)[0], tip: Math.min(x ? 0.19 : 9, Math.max(a[a.length - 1], b[b.length - 1]) / 100), x }; }).sort((p, q) => p.u0 + p.u1 - q.u0 - q.u1);
  const at = (c, v) => { let i = 1; while (i < c.length - 1 && c[i][1] < v) i++; const p = c[i - 1], q = c[i], f = clamp((v - p[1]) / (q[1] - p[1] || 1), 0, 1); return [mix(p[0], q[0], f), v, mix(p[2], q[2], f)]; };
  // こめかみから横へ下りる毛束は動かさない(動かすと、横の髪との間に肌が出る)
  const side = (b) => Math.abs(b.c[b.c.length - 1][0]) > 0.98, out = B.map((b) => (side(b) ? { c: b.c, k: b.c.map(() => 1), rest: true } : null)), id = B.map((_, i) => i).filter((i) => !out[i]).sort((p, q) => at(B[p].c, vB)[0] - at(B[q].c, vB)[0]), W = G.map((g) => Math.max(0.05, g.u1 - g.u0)), sum = W.reduce((a, b) => a + b, 0), cnt = W.map((w, i) => Math.max(G[i].tip > 0.2 ? 3 : 2, Math.round((w / sum) * id.length)));
  for (let d = id.length - cnt.reduce((a, b) => a + b, 0), k = 0; d; k++) { const i = cnt.indexOf(d > 0 ? Math.min(...cnt) : Math.max(...cnt)); cnt[i] += Math.sign(d); d -= Math.sign(d); if (k > 99) break; }
  // 前後の位置: モデルの前髪の並びが作っている丸みを、そのまま使う
  const depth = (u, v) => { let s = 0, n = 0; for (const b of B) { const q = at(b.c, clamp(v, -9, -0.3)), w = Math.exp(-(((q[0] - u) / 0.11) ** 2)) + 1e-9; s += q[2] * w; n += w; } return s / n; };
  let k0 = 0;
  // 隣の束とのすき間(同じ高さで比べる)。すき間のある側だけ、束を線の内側に収める。くっついている所は、隣と重ねる
  const edge = (l, v) => { const y1 = l(1)[1]; return v > y1 - 0.02 ? null : l(atV(l, v))[0]; }, open = (gi, q, u, v) => { let k = gi + q; while (G[k]?.x?.play) k += q; const n = G[gi].x?.play ? null : G[k]; /* 遊び毛は、隣の束の幅に影響しない */ if (G[gi].x?.play) return 1; if (!n || (v < -0.3 && (n.tip > 0.2 || G[gi].tip > 0.2))) return 0; /* ほおへ下りる束の上のほうは、隣とくっつけて、髪の中に肌の穴をあけない */ const e = edge(q < 0 ? n.R : n.L, v); return e == null ? 1 : ss(0.01, 0.07, q < 0 ? u - e : e - u); };
  G.forEach((g, gi) => {
    const L = id.slice(k0, k0 + cnt[gi]); k0 += cnt[gi]; const n = L.length, wm = L.reduce((a, i) => a + B[i].w, 0), low = g.tip > 0.2, um = (g.u0 + g.u1) / 2, hid = (o.cb || o.full) && o.eye && um * o.eye > 0 && um * o.eye < 0.95, dv = (hid ? 0 : o.dv || 0) + (hid ? (o.cb ? 0.46 : 0.4) - g.tip : o.cb && !o.raw ? -0.24 - Math.max(0, g.tip + 0.1) : 0) /* ちび: 目が大きいので、隠す側だけ目の下まで伸ばし、ほかは目の上で止める */ + (low ? 0 : (-0.2 - g.tip) * (o.even || 0));
    L.forEach((i, q) => {
      const { c, w } = B[i], play = g.x?.play, a = play ? mix(0.38, 0.62, n > 1 ? q / (n - 1) : 0.5) : clamp((q + 0.5) / n, 0.1, 0.9), len = [0]; for (let j = 1; j < c.length; j++) len.push(len[j - 1] + (c[j][1] > vA ? Math.hypot(c[j][0] - c[j - 1][0], c[j][1] - c[j - 1][1]) : 0));
      const tot = len[c.length - 1] || 1, e = o.cut ? 1 : 0.9 + 0.1 * rnd(i * 1.7) - (w < 0.1 ? 0.06 * rnd(i + 5) : 0), tl = atV(g.L, vA), tr = atV(g.R, vA), sc = o.cb ? clamp((W[gi] * 1.9) / wm, 0.55, 1.15) : clamp((W[gi] * 1.8) / wm, low ? 1.6 : 1, low ? 2.4 : 1.8), rk = Math.min(k0 - n + q, id.length - 1 - (k0 - n + q)), keep = [1, 0.75, 0.45, 0.2][rk] || 0; // いちばん外の束は、横の髪とつながったままにする
      const uE = (g.L(1)[0] + (g.R(1)[0] - g.L(1)[0]) * a), vE = mix(g.L(1)[1], g.R(1)[1], a), vs = o.low && !low ? clamp((o.low(uE) + 0.04 - vA) / (vE - vA), 0.3, 1.7) : 1; // その列の毛先の高さまで
      const fit = c.map(() => 1), gws = c.map(() => 0), path = c.map((p, j) => {
        const f = len[j] / tot; if (!f) return [...p]; let x, y;
        if (o.cut) { x = p[0]; const fc = 0.72, vc = (o.cutV ?? -0.22) + 0.03 * (rnd(i * 2.3) - 0.5); y = f < fc ? mix(vA, vc, f / fc) : vc + (0.015 * (f - fc)) / (1 - fc); } /* 細くなる前の所で切りそろえる */
        else { const l = g.L(mix(tl, 1, f * e)), r = g.R(mix(tr, 1, f * e)), gw = Math.max(0.03, r[0] - l[0]), _g = (gws[j] = r[0] - l[0]), oL = open(gi, -1, l[0], l[1]), oR = open(gi, 1, r[0], r[1]), ww = w * mix(1, sc, ss(0, 0.3, f)), hw = Math.min(0.5, ww / gw / 2), a2 = mix(hw * oL, 1 - hw * oR, a); fit[j] = mix(1, Math.min(1, (gw * 0.95 + 0.02) / ww), Math.max(oL, oR)); x = mix(l[0], r[0], a2); y = vA + (mix(l[1], r[1], a2) - vA) * vs + dv * ss(0.25, 1, f); }
        if (hid) x += (o.eye * 0.56 - um) * (o.cb ? 0.75 : 0.55) * ss(0.15, 0.8, f); /* 隠す目の前へ寄せる */ const m = o.map ? o.map(x, y) : [x, y], b = ss(0, 0.4, f) * (o.cut ? 1 : 1 - keep * (1 - ss(low ? 0.45 : 0.6, 1, f))), u = mix(p[0], m[0], b), v = mix(p[1], m[1], b); return [u, v, depth(u, v) + (p[2] - depth(p[0], p[1])) - (low ? 0.2 * ss(-0.25, 0.4, v) : 0) + (low ? 0.05 : 0.05 * ss(0.8, 0, Math.abs(g.u0 + g.u1) / 2) + (q % 2) * 0.012) * b + (g.x ? g.x.z * ss(-0.6, -0.1, v) : 0)];
      });
      if (g.x && !o.cut) for (let z = 0; z < 6; z++) { const p0 = path.map((p) => [...p]); for (let j = 1; j < path.length - 1; j++) if (c[j][1] > vA) for (const m of [0, 1, 2]) path[j][m] = p0[j][m] * 0.5 + (p0[j - 1][m] + p0[j + 1][m]) * 0.25; } // 交差する束は横へ大きく流れるので、角が出ないように道をならす
      out[i] = { c: path, k: c.map((_, j) => (o.cb && !o.cut ? mix(1, hid ? 0.5 : 0.22, ss(0.5, 1, len[j] / tot)) : 1) /* ちびの毛束は毛先まで太いので、細くする */ * (low && !o.cb && !o.cut ? mix(1, 0.26, ss(0.5, 1, len[j] / tot)) : 1) /* ほおへ下りる束は、毛先へ向かって細くする */ * (g.x && !o.cut ? mix(1, 0.42, ss(0.45, 0.9, len[j] / tot)) : 1) * mix(1, sc, ss(0, 0.3, len[j] / tot)) * mix(1, fit[j], ss(0.05, 0.4, len[j] / tot))), a, g: gi };
      if (play && !o.cut) out[i].k = c.map((_, j) => mix(1, clamp((gws[j] * 1.15 + 0.012) / w, 0.05, 3), ss(0.02, 0.2, len[j] / tot))); // 遊び毛は、見本の線の幅いっぱいの 1 つの束にする
    });
  });
  return out;
}

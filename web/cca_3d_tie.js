// 結んだ髪(ツインテール・ポニーテール・お団子・三つ編みなど)の形を作る。
//  1. 髪の生え際から結び目へ集まる「まとめた髪」(頭の丸みに沿う面。毛の流れは生え際 → 結び目)
//  2. 結び目でいったん細くなり、そのあと少しふくらんでから、重さで垂れる「毛束」(大きい房 → 細い房の順に重ねる)
//  3. 結び目の飾り(ゴム・リボン・シュシュ・巻いた髪)
//  座標は頭の関節から見た位置(右 = +x、上 = +y、顔の前 = +z)。S = 頭の寸法(hc 中心・ha 横・hb 縦・hd 前後・skinR 肌の面までの距離)
import { flowerGeo } from "./cca_3d_flower.js";
export const D2 = Math.PI / 180, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const rnd = (q) => { const x = Math.sin(q * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
export const V = { add: (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len: (a) => Math.hypot(a[0], a[1], a[2]), cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]] };
V.nor = (a) => { const l = V.len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const dirOf = (az, el) => [Math.sin(az * D2) * Math.cos(el * D2), Math.sin(el * D2), Math.cos(az * D2) * Math.cos(el * D2)];
export const slerp = (a, b, t) => { const o = Math.acos(clamp(V.dot(a, b), -1, 1)); if (o < 1e-4) return a; const s = Math.sin(o); return V.add(V.mul(a, Math.sin((1 - t) * o) / s), b, Math.sin(t * o) / s); };

// 結び方ごとの初めの値: az・el 結び目の向き(顔の前 0・横 90・後ろ 180/高さ)、two 左右 2 つ、kind 毛束の種類、half 後ろ髪を残して上だけまとめる、out 毛束が出る向き(外へ・上へ)
export const TIE_KINDS = {
  twinhigh: { az: 120, el: 33, two: 1, kind: "tail", up: 0.35, out: 1 },
  twin: { az: 118, el: 10, two: 1, kind: "tail", up: 0.1, out: 0.85 },
  pig: { az: 132, el: -24, two: 1, kind: "tail", up: -0.35, out: 0.55 },
  drill: { az: 120, el: 28, two: 1, kind: "drill", up: 0.15, out: 0.8 },
  ponyhigh: { az: 180, el: 48, kind: "tail", up: 0.45, out: 1 },
  pony: { az: 180, el: 14, kind: "tail", up: 0.15, out: 0.9 },
  ponylow: { az: 180, el: -22, kind: "tail", up: -0.5, out: 0.5 },
  sidelow: { az: 118, el: -24, kind: "tail", up: -0.4, out: 0.45, front: 1 },
  ponyside: { az: 118, el: 44, kind: "tail", up: 0.5, out: 1.1, sw: 1.8 },
  braidside: { az: 98, el: -26, kind: "braid", up: -0.4, out: 0.45, front: 1 },
  braids: { az: 126, el: -20, two: 1, kind: "braid", up: -0.4, out: 0.5 },
  braid1: { az: 180, el: -18, kind: "braid", up: -0.4, out: 0.5 },
  halfup: { az: 180, el: 24, kind: "tail", half: 1, up: 0, out: 0.55 },
  // リングヘアー: 結んだ毛束の先を結び目へ戻して留めた輪。残りの髪は下ろしたまま。結び目は、ケモ耳の真下(耳の少し後ろ)
  rings: { az: 102, el: 14, two: 1, kind: "ring", half: 1 }, ring1: { az: 180, el: 30, kind: "ring", half: 1 },
  ringlow: { az: 94, el: -16, two: 1, kind: "loop" },
  bun: { az: 180, el: 52, kind: "bun" }, bunlow: { az: 180, el: -14, kind: "bun" }, buns: { az: 122, el: 42, two: 1, kind: "bun" },
};
// 生え際(向き・高さ)。顔のまん中 → こめかみ → 耳の上 → 耳の後ろ → 襟足のまん中
const LINE = [[0, 60], [18, 57], [36, 46], [52, 27], [64, 8], [76, -9], [90, -14], [104, -20], [120, -31], [140, -40], [160, -44], [180, -46]];
const LINE_C = [[0, 60], [18, 57], [36, 46], [52, 24], [64, 2], [76, -18], [90, -28], [104, -38], [120, -50], [140, -58], [160, -62], [180, -64]]; // ちび(頭が下まで丸い)
// 上だけまとめるとき(後ろ髪を残す)の下の線
const LINE_H = [[0, 62], [18, 60], [36, 52], [54, 40], [68, 29], [82, 23], [100, 20], [120, 17], [140, 14], [160, 11], [180, 10]];
const lineAt = (L, u) => { const x = clamp(u, 0, 1) * (L.length - 1), i = Math.min(L.length - 2, Math.floor(x)), t = x - i; return [mix(L[i][0], L[i + 1][0], t), mix(L[i][1], L[i + 1][1], t)]; };

export const newG = () => ({ p: [], n: [], uv: [], hr: [], rg: [], tp: [], t: [], ix: [], on: [] });
// 面 1 枚(格子)。fn(i, j) → { p 点, uv, hr, rg, tp, t }
export function grid(G, nI, nJ, fn, flip) {
  const b = G.p.length / 3;
  for (let i = 0; i <= nI; i++) for (let j = 0; j <= nJ; j++) { const q = fn(i / nI, j / nJ, i, j); G.p.push(...q.p); G.uv.push(...q.uv); G.hr.push(...(q.hr || [0, 0, 0, 1])); G.rg.push(...(q.rg || [-1, 0])); G.tp.push(q.tp ?? 1); G.t.push(q.t ?? 0); G.on.push(...(q.on || [0, 0, 0])); }
  for (let i = 0; i < nI; i++) for (let j = 0; j < nJ; j++) { const a = b + i * (nJ + 1) + j, c = a + nJ + 1; if (flip) G.ix.push(a, a + 1, c, a + 1, c + 1, c); else G.ix.push(a, c, a + 1, a + 1, c, c + 1); }
}
export function toGeo(THREE, G, soft = 0) {
  const g = new THREE.BufferGeometry(), A = (n, a, k) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k));
  A("position", G.p, 3); A("uv", G.uv, 2); A("ccaHR", G.hr, 4); A("ccaRg", G.rg, 2); A("ccaTip", G.tp, 1); g.setIndex(G.ix); g.computeVertexNormals();
  // 同じ場所の点(面の継ぎ目)の向きをそろえる
  const N = g.attributes.normal, m = new Map(); for (let i = 0; i < G.p.length / 3; i++) { const k = `${G.p[i * 3].toFixed(5)},${G.p[i * 3 + 1].toFixed(5)},${G.p[i * 3 + 2].toFixed(5)}`; (m.get(k) || m.set(k, []).get(k)).push(i); }
  for (const L of m.values()) { if (L.length < 2) continue; let s = [0, 0, 0]; for (const i of L) s = V.add(s, [N.getX(i), N.getY(i), N.getZ(i)]); if (V.len(s) < 0.2 * L.length) continue; s = V.nor(s); for (const i of L) N.setXYZ(i, ...s); }
  if (soft && G.on) for (let i = 0; i < G.p.length / 3; i++) { const o = [G.on[i * 3], G.on[i * 3 + 1], G.on[i * 3 + 2]]; if (!V.len(o)) continue; const v = V.nor(V.add(V.mul([N.getX(i), N.getY(i), N.getZ(i)], 1 - soft), o, soft)); N.setXYZ(i, ...v); }
  return g;
}
// 房 1 本: 線 pts に沿って、外側が丸く内側が平たい断面を流す。w(t) 幅・h(t) 厚み・nm 外向き。v0・v1 は髪の絵の縦の範囲
const SEC = [[-1, 0, 0], [-0.72, 0.62, 0.17], [-0.3, 0.95, 0.36], [0.05, 1, 0.52], [0.4, 0.88, 0.68], [0.78, 0.55, 0.86], [1, 0, 1], [0.6, -0.42, 0.8], [0, -0.55, 0.5], [-0.6, -0.42, 0.2], [-1, 0, 0]];
export function lock(G, pts, nm, w, h, o = {}) {
  const n = pts.length - 1, T = pts.map((_, i) => V.nor(V.sub(pts[Math.min(n, i + 1)], pts[Math.max(0, i - 1)])));
  grid(G, n, SEC.length - 1, (t, _, i, j) => {
    let N = V.sub(nm[i], V.mul(T[i], V.dot(nm[i], T[i]))); N = V.nor(N); let B = V.cross(T[i], N); if (o.lean) { const c = Math.cos(o.lean), s = Math.sin(o.lean), n2 = V.add(V.mul(N, c), B, s); B = V.add(V.mul(B, c), N, -s); N = n2; } const [x, y, u] = SEC[j];
    return { p: V.add(V.add(pts[i], B, (x * w(t)) / 2), N, (y * h(t)) / 2), uv: [(o.u0 || 0) + u * (o.uw ?? 0.5), mix(o.v0 ?? 0.2, o.v1 ?? 1, t)], hr: [o.inn ? 1 : y < 0 ? 0.6 : 0, 0, o.side || 0, o.id ?? 0.5], tp: 1 + mix(o.c0 ?? 0.12, 1, t), t, on: y >= 0 && o.on !== 0 ? N : [0, 0, 0] };
  }, !o.flip);
}

// 結んだ髪をまるごと作る。返す値: { cap 面, tails: [{ G, line }], knots: [{ p, d, r }] }
export function buildTie(S, st, P) {
  const K = TIE_KINDS[st]; if (!K || !S?.skinR) return null;
  const hc = S.hc, ha = S.ha, hb = S.hb, ex = P.ex || ha * 0.95, chibi = !!P.chibi, half = !!K.half || !!P.loose;
  const hairR = P.hairR, sides = K.two ? [1, -1] : [K.az > 170 ? 0 : 1], sc = (!hairR && P.scale) || [1, 1, 1];
  const th = ex * (half ? 0.2 : 0.1) * (1 + (P.vol || 0) * 1.2), G = newG(), tails = [], knots = [];
  // 頭の面から外への持ち上げ: 前髪の下になる前側は薄く、つむじから後ろは前髪の根元を覆う厚み。後ろへ向けてふくらませる
  const lift = (d) => th + ex * (half ? 0.06 : 0.17) * ss(0.12, -0.35, d[2]) * ss(-0.75, 0.2, d[1]) + ex * (P.vol || 0) * 0.3 * ss(0.1, -0.5, d[2]) * ss(-0.8, 0.3, d[1]);
  const rOf = (d) => S.skinR(Math.atan2(d[0], d[2]) / D2, Math.asin(clamp(d[1], -1, 1)) / D2);
  const at = (d, r) => [hc[0] + d[0] * r * sc[0], hc[1] + d[1] * r * sc[1], hc[2] + d[2] * r * sc[2]];
  const L0 = half ? (K.az > 170 ? LINE_H.map(([a, e]) => [a, a < 130 ? e : mix(e, K.el - 1, ss(110, 170, a))]) : LINE_H) : chibi ? LINE_C : LINE, S1 = P.thick, rn = ha * 0.15 * Math.sqrt(S1);
  for (const sx of sides) {
    const az = K.two ? clamp(K.az - P.z * 40, 62, 172) : K.az > 170 ? 180 - P.x * 80 : clamp(K.az - P.z * 40, 62, 178), el = clamp(K.el + P.y * 45, -42, 84);
    const D = dirOf(K.two ? az * sx : az, el), out = ha * (0.1 + (K.two ? Math.max(-0.05, P.x) * 0.35 : 0)) * (K.kind === "bun" ? 0.4 : 1), rT = hairR ? hairR(D) - ha * (K.kind === "bun" ? 0.12 : 0.03) + (K.two ? Math.max(-0.05, P.x) * ha * 0.35 : 0) : rOf(D) + lift(D) + out;
    // --- まとめた髪: 生え際の輪(1 つ結びは頭の全周、2 つ結びは分け目までの半分)から結び目へ
    const nU = K.two || half ? 120 : 168, nT = 26, nL = Math.round((K.two ? 13 : 20) * (half ? 0.8 : 1)), mid = K.two;
    const loop = (u) => {
      if (!mid) { const a = u * 2 - 1, [z, e] = lineAt(L0, 1 - Math.abs(a)); return dirOf(z * (a < 0 ? -1 : 1), e); } // 顔のまん中 → 襟足 → 顔のまん中
      // 半分: 顔のまん中 → 襟足(生え際)→ 後ろの分け目を上って、つむじ → 顔のまん中
      const a = 0.62; if (u <= a) { const [z, e] = lineAt(L0, u / a); return dirOf(z * sx, e); }
      const q = (u - a) / (1 - a), e0 = L0[L0.length - 1][1], e1 = 180 - L0[0][1], e = mix(e0, e1, q); return [0, Math.sin(e * D2), -Math.cos(e * D2)];
    };
    // 横で 1 つに結ぶとき、反対側の髪は、顔の前ではなく頭の後ろを回って結び目へ行く
    const via = K.two ? 0 : ss(0.15, 0.6, Math.abs(D[0])), way = (d0, t) => { if (!via) return slerp(d0, D, t); const w = via * ss(0.7, -0.5, V.dot(d0, D)); if (w < 1e-3) return slerp(d0, D, t); const g = slerp(d0, D, 0.5), M = V.nor(V.add(V.mul(g, 1 - w), [D[0] * 0.1, mix(d0[1], D[1], 0.6), -0.95], w)); return slerp(slerp(d0, M, t), slerp(M, D, t), t); };
    const edge = (u) => (mid && u > 0.62 ? 1 : 0), th0 = (d) => Math.acos(clamp(V.dot(d, D), -1, 1));
    if (!hairR) {
    // 結び目のまわりの向きの軸(輪の端が結び目を丸く囲むように、近づいてきた向きのまま細い輪に入れる)
    grid(G, nU, nT, (u, t) => {
      let d0 = loop(u); const t1 = t, fl = u * nL, k = fl - Math.floor(fl), rid = Math.pow(Math.sin(Math.PI * k), 0.6); if (half && !edge(u)) { const q = Math.asin(clamp(d0[1], -1, 1)) / D2, a = Math.atan2(d0[0], d0[2]) / D2; if (Math.abs(a) > 60) d0 = dirOf(a, q - (2 + 2 * rnd(Math.floor(fl) + 9)) * Math.sin(Math.PI * k) * ss(60, 90, Math.abs(a)) * (K.az > 170 ? ss(150, 125, Math.abs(a)) : 1)); }
      if (!half && !edge(u)) { /* 襟足: 毛の先がふぞろいに少し下がる */ const q = Math.asin(clamp(d0[1], -1, 1)) / D2, a = Math.atan2(d0[0], d0[2]) / D2, f2 = fl * 2.3, k2 = f2 - Math.floor(f2), z = ss(92, 112, Math.abs(a)); if (z > 0) d0 = dirOf(a, q - (1.5 + 5.5 * rnd(Math.floor(f2) + 5 + sx)) * (1 - Math.abs(2 * k2 - 1)) * z); }
      const fr = ss(0, half ? (edge(u) ? 0.42 : mix(0.42, 0.14, ss(20, 45, Math.abs(Math.atan2(d0[0], d0[2]) / D2)))) : 0.16, t), d = V.nor(way(d0, Math.min(0.9999, t1))), o = th0(d);
      const near = ss(0.5, 0.06, o), wob = (rnd(Math.floor(fl) + sx * 7) - 0.5) * 0.35;
      const lf = lift(d) * mix(half ? -0.1 : 0.1, 1, fr), le = edge(u) ? mix(lift(d) * mix(half ? 0.985 : mix(0.6, 0.95, ss(-0.1, 0.7, d0[1])), 1, ss(0, 0.12, t)), lf, ss(-0.05, 0.38, d0[2])) /* 前のふちは、前髪の上に浮かせない */ : lf;
      let r = mix(rOf(d) + le, rT, near) + ex * (0.026 * (rid - 0.4) + 0.02 * wob) * fr * (1 - near * 0.4);
      let p = at(d, r);
      // 結び目の手前で、細い首にする(円すいの先を、太さ rn の輪で止める)
      const ax = at(D, 1), lat = V.sub(p, V.add(hc, V.sub(ax, hc), V.dot(V.sub(p, hc), D))), l = V.len(lat), nk = rn * (0.86 + 0.2 * rid); if (l < nk && l > 1e-7) p = V.add(p, lat, nk / l - 1); else if (l <= 1e-7) { const q = V.nor(V.sub(d0, V.mul(D, V.dot(d0, D)))); p = V.add(p, q, nk); }
      const dd = V.nor(V.sub(p, hc));
      return { p, uv: [0.04 + 0.92 * k, 0.12 + 0.26 * t], hr: [0, 0, p[0] > hc[0] ? 1 : 0, rnd(Math.floor(fl) + 3)], rg: [Math.asin(clamp(dd[1], -1, 1)) / (Math.PI / 2), (Math.atan2(dd[0], dd[2]) + Math.PI) / (Math.PI * 2)], tp: 1 + 0.12 * t };
    }, mid ? sx < 0 : true);
    // 上だけまとめるとき: まとめた髪のふちに、分け目から結び目まで続く毛束を重ねる。短い毛先が下ろした髪の上に 1 本ずつ並んで、板の段のように見えるのを防ぐ(ふちの毛は、ふちに沿って流れて結び目へ入る)
    if (half) {
      const azK = K.two || K.az < 170 ? az : 180, runs = K.two ? [[sx, 24, Math.min(azK - 4, 80)], [sx, 180, azK + 12]] : K.az > 170 ? [[1, 24, 168], [-1, 24, 168]] : [[1, 24, azK - 4], [-1, 24, 176]];
      const bord = (a) => { const b = Math.min(180, a); let i = 0; while (i < L0.length - 2 && L0[i + 1][0] < b) i++; return mix(L0[i][1], L0[i + 1][1], clamp((b - L0[i][0]) / (L0[i + 1][0] - L0[i][0]), 0, 1)); };
      runs.forEach(([q, a0, a1], ri) => { const back = a0 > 100; [[8.5, 0.2], [5.5, 0.21], [2.5, 0.22], [-0.5, 0.21], [-3, 0.17]].forEach(([de, wd], li) => { if (li < (back ? 2 : K.two ? 3 : 0)) return;
        const s0 = K.two ? 0 : 0.05 * ((li * 2) % 5), n = 34, id = rnd(ri * 5 + li * 3 + sx + 2), pts = [], nm = []; for (let i = 0; i <= n; i++) { const t = mix(s0, 0.97, i / n), a = mix(a0, a1, t), d0 = dirOf(a * q, bord(a) + de), d = V.nor(slerp(d0, D, ss(back ? 0.2 : 0.4, 1, t) ** 1.2)), nr = ss(0.5, 0.06, th0(d)), up = back ? 0.97 : mix(-0.4, 0.94, ss(0, 0.35, i / n)); /* 後ろは、真ん中で左右の束がそのままつながる */ pts.push(at(d, mix(rOf(d) + lift(d) * up, rT, nr) + ex * 0.004 * (li % 2))); nm.push(d); }
        const T2 = pts.map((_, i) => V.nor(V.sub(pts[Math.min(n, i + 1)], pts[Math.max(0, i - 1)]))), W = (t) => ex * wd * mix(back ? 1 : 0.02, 1, ss(0, 0.42, t)) * mix(1, 0.4, ss(0.7, 1, t)), Hh = ex * 0.045;
        grid(G, n, SEC.length - 1, (t, _, i, j) => { const N = V.nor(V.sub(nm[i], V.mul(T2[i], V.dot(nm[i], T2[i])))), B = V.cross(T2[i], N), [x, y, u] = SEC[j], p = V.add(V.add(pts[i], B, (x * W(t)) / 2), N, (y * Hh) / 2 - x * x * ex * 0.012), dd = V.nor(V.sub(p, hc));
          return { p, uv: [0.06 + 0.88 * u, 0.12 + 0.26 * t], hr: [0, 0, p[0] > hc[0] ? 1 : 0, id], rg: [Math.asin(clamp(dd[1], -1, 1)) / (Math.PI / 2), (Math.atan2(dd[0], dd[2]) + Math.PI) / (Math.PI * 2)], tp: 1 + 0.12 * t }; }, true);
      }); });
    }
    }
    const Pk = at(D, rT);
    knots.push({ p: Pk, d: D, r: rn * (K.kind === "braid" ? 0.86 : 1), sx, ...(K.kind === "bun" ? { br: ha * (hairR ? 0.5 : 0.4) * S1 } : {}) });
    if (K.kind === "bun") { const F = newG(); bun(F, Pk, D, ha * (hairR ? 0.5 : 0.4) * S1, P, sx); tails.push({ G: F, sx, bun: 1 }); continue; }
    if (K.kind === "loop") { const F = newG(); loopG(F, Pk, D, hb * 1.05 * P.len / 1.6, ha * 0.38 * S1, P, sx); tails.push({ G: F, sx, bun: 1 }); continue; }
    if (K.kind === "ring") { const F = newG(); ringG(F, Pk, D, hb * 0.95 * P.len / 1.6, ha * 0.24 * S1, P, sx); tails.push({ G: F, sx, bun: 1 }); continue; }
    // --- 毛束の芯の線: 結び目から外へ出て、重さで下へ曲がる
    const hor = V.nor([D[0], 0, D[2]]), open = P.open || 0, D0 = V.nor([hor[0] * K.out * (1 + open * 0.6), K.up + open * 0.5, hor[2] * K.out * (1 + open * 0.6)]);
    const len = hb * 2.6 * P.len * (half && K.half ? 0.72 : 1) * (chibi ? 0.62 : 1), N = 30, seg = len / N, kb = hb * (K.sw || 1) * (0.42 + 0.3 * Math.max(0, open)) * Math.min(1.3, 0.5 + P.len * 0.4);
    const G0 = V.nor([K.front ? sx * 0.02 : K.two ? sx * (0.1 + open * 0.35) : 0, -1, K.front ? 0.42 : K.two ? -0.1 : -0.05]), line = [V.add(Pk, D, -ha * 0.06)];
    const R0 = ha * (hairR ? 0.4 : 0.34) * S1 * (K.kind === "braid" ? (hairR ? 0.72 : 0.62) : 1) * (K.half ? 0.8 : 1);
    for (let i = 1; i <= N; i++) {
      const s = i * seg, w = 1 - Math.exp(-Math.pow(s / kb, 1.5)), w0 = Math.exp(-Math.pow(s / (ha * 0.16), 2)), q = V.nor(V.add(V.mul(V.add(V.mul(D0, 1 - w), G0, w), 1 - w0), D, w0)); let p = V.add(line[i - 1], q, seg);
      // 頭・首・肩へ入らないよう、頭の面から毛束の太さ分だけ離す(頭より下は、頭の横幅の線より内へ入れない)
      const R = R0 * 0.8 * Math.min(1, s / (hb * 0.5)), y = (p[1] - hc[1]) / hb;
      if (y > (hairR ? -1.5 : -1)) { const v = V.sub(p, hc), l = V.len(v), rr = (hairR ? hairR(V.nor(v)) : rOf(V.nor(v)) + th) + R; if (l < rr) p = V.add(hc, v, rr / l); }
      // 首の横から肩・胸・背中の面より外へ出す(P.body: 肩の高さ・胸の幅と厚み)
      const B = P.body; if (B && p[1] < B.y + B.r * (K.front ? 1.7 : 1) + R) { const z0 = B.z, a = (B.w + R), c = (B.d + R) * (K.front ? 1.55 : 1), x = p[0] / a; if (Math.abs(x) < 1) { const zc = c * Math.sqrt(Math.max(0, 1 - x * x * 0.6)) * ss(B.y + B.r * (K.front ? 1.7 : 1) + R, B.y - B.r * (K.front ? 0 : 0.5), p[1]); if (K.front) p[2] = Math.max(p[2], z0 + zc); else if (!K.two || p[2] < z0) p[2] = Math.min(p[2], z0 - zc); } }
      line.push(p);
    }
    for (let g = 0; g < 6; g++) for (let i = 2; i < N; i++) for (let m = 0; m < 3; m++) line[i][m] += ((line[i - 1][m] + line[i + 1][m]) / 2 - line[i][m]) * 0.5;
    // 線のまわりの 2 つの向き(ねじれないように、前の向きを運ぶ)
    const Tn = line.map((_, i) => V.nor(V.sub(line[Math.min(N, i + 1)], line[Math.max(0, i - 1)]))), E1 = [], E2 = [];
    let e = V.cross(Tn[0], [0, 1, 0]); if (V.len(e) < 1e-3) e = [1, 0, 0]; e = V.nor(e);
    for (let i = 0; i <= N; i++) { e = V.nor(V.sub(e, V.mul(Tn[i], V.dot(e, Tn[i])))); E1.push(e); E2.push(V.nor(V.cross(Tn[i], e))); }
    const smp = (A, t) => { const x = clamp(t, 0, 1) * N, i = Math.min(N - 1, Math.floor(x)), f = x - i; return V.add(V.mul(A[i], 1 - f), A[i + 1], f); };
    const F = newG(), cu = P.curl || 0, wv = P.wave || 0, wp = P.root, tipW = P.tip, side = sx > 0 ? 1 : 0;
    // 太さ: 首(結び目)で細く → 1/4 あたりで一番太い → 毛先へ細く。根元の太さ・毛先の太さで変えられる
    const rad = (t) => { const a = rn / R0 * 0.8, b = mix(a, wp, ss(0, 0.2, t)); return R0 * mix(b, 1, ss(0.1, 0.34, t)) * mix(1, mix(0.42, 1.15, clamp(tipW, 0, 1)), ss(0.35, 1, t)); };
    // 線からずらした点。a 角度・q 半径の割合。毛先の巻き(内・外)と、うねり
    const off = (t, a, q, ph = 0) => { const c = smp(line, t), e1 = smp(E1, t), e2 = smp(E2, t), r = rad(t) * q; let p = V.add(V.add(c, e1, Math.cos(a) * r * 1.12), e2, Math.sin(a) * r * 0.92); const o = V.nor([hor[0], 0, hor[2]]);
      if (cu) { const s = Math.max(0, (t - 0.55) / 0.45), k = len * 0.2 * cu; p = V.add(p, o, k * s * s); p[1] += Math.abs(k) * 0.55 * s * s * s; }
      if (wv) { const s = ss(0.08, 0.35, t), k = len * 0.035 * wv * s, x = t * len / (hb * 1.05) * Math.PI * 1.35 + ph; p = V.add(V.add(p, e1, Math.sin(x) * k), e2, Math.cos(x) * k * 0.7); }
      return p; };
    const strand = (a0, q, w, h, e, o) => { const n = 26, pts = [], nm = []; for (let i = 0; i <= n; i++) { const t = (i / n) * e, a = a0 + (o.tw || 0) * t, p = off(t, a, q * (o.sp ? mix(1, o.sp, ss(0.5, 1, t)) : 1), o.ph); pts.push(p); const c = smp(line, t); nm.push(V.nor(V.add(V.add([0, 0, 0], smp(E1, t), Math.cos(a)), smp(E2, t), Math.sin(a)))); } const rt = (t) => rad(t * e) / R0, tp = (t) => Math.pow(Math.max(0, 1 - Math.pow(t, o.pw || 2.6)), 0.75) + 0.004; lock(F, pts, nm, (t) => w * R0 * rt(t) * tp(t), (t) => h * R0 * rt(t) * tp(t), { ...o, side, v0: 0.36, v1: mix(0.62, 1, clamp((P.len * e) / 1.3, 0, 1)) }); };
    if (K.kind === "braid") {
      const turns = Math.max(3, Math.round(len / (R0 * 2.6)));
      const e1 = 0.86, n = turns * 14; for (let i = 0; i < 3; i++) { const o = (i * Math.PI * 2) / 3, pts = [], nm = []; for (let j = 0; j <= n; j++) { const t = (j / n) * e1, ph = t * Math.PI * turns + o, c = off(t, 0, 0), A = smp(E1, t), B = smp(E2, t), r = rad(t) * mix(1, 0.72, t); pts.push(V.add(V.add(c, A, Math.sin(ph) * r * 0.78), B, Math.sin(2 * ph) * r * 0.42)); nm.push(V.nor(V.add(V.mul(B, Math.sin(2 * ph) >= 0 ? 1 : 1), A, Math.sin(ph) * 0.35))); }
        lock(F, pts, nm, (t) => rad(t * e1) * 1.25 * mix(1, 0.72, t) * Math.min(1, (1 - t) * 14 + 0.25), (t) => rad(t * e1) * 1.05 * mix(1, 0.72, t) * Math.min(1, (1 - t) * 14 + 0.25), { side, id: rnd(i + 2), v0: 0.36, v1: 0.92, u0: 0.1 + i * 0.12 }); }
      // 三つ編みの先の房と、留めたゴムの位置
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2, pts = [], nm = []; for (let j = 0; j <= 10; j++) { const t = mix(e1 - 0.02, 1, j / 10), c = off(t, a, 0), A = smp(E1, t), B = smp(E2, t), r = R0 * 0.34 * Math.sin(Math.PI * Math.min(1, 0.18 + (j / 10) * 0.6)); pts.push(V.add(V.add(c, A, Math.cos(a) * r), B, Math.sin(a) * r)); nm.push(V.nor(V.add(V.mul(A, Math.cos(a)), B, Math.sin(a)))); } lock(F, pts, nm, (t) => R0 * 0.55 * (Math.pow(1 - t, 0.7) + 0.01), (t) => R0 * 0.3 * (Math.pow(1 - t, 0.7) + 0.01), { side, id: rnd(i + 5), v0: 0.9, v1: 1 }); }
      knots.push({ p: off(e1, 0, 0), d: smp(Tn, e1), r: R0 * 0.42, sx, end: 1, line, t: e1 });
    } else if (K.kind === "drill") {
      // 縦ロール: 幅の広い房を、すき間なくらせんに巻く。先へ行くほど細い
      const pitch = R0 * 1.5, TN = Math.max(3, len / pitch), R = (t) => R0 * 0.92 * mix(rn / R0, 1, ss(0, 0.1, t)) * mix(1, mix(0.32, 1, clamp(tipW, 0, 1)), ss(0.15, 1, t)) * mix(1, 0.35, ss(0.88, 1, t)), n = Math.round(TN * 22), pts = [], nm = [];
      for (let i = 0; i <= n; i++) { const t = i / n, ph = t * TN * Math.PI * 2 * sx + (sx > 0 ? 0 : Math.PI), c = off(t, 0, 0), A = smp(E1, t), B = smp(E2, t), o = V.add(V.mul(A, Math.cos(ph)), B, Math.sin(ph)); pts.push(V.add(c, o, R(t))); nm.push(o); }
      lock(F, pts, nm, (t) => pitch * 1.22 * Math.min(1, 0.3 + t * 8) * Math.min(1, (1 - t) * 6 + 0.02), (t) => R(t) * 0.55 * Math.min(1, (1 - t) * 6 + 0.02), { side, id: 0.4, v0: 0.36, v1: 1, uw: 0.5, flip: false });
      const cp = [], cn = []; for (let i = 0; i <= 30; i++) { cp.push(off((i / 30) * 0.9, 0, 0)); cn.push(smp(E2, i / 30)); } lock(F, cp, cn, (t) => R(t) * 1.7 * Math.min(1, (1 - t) * 5 + 0.02), (t) => R(t) * 1.7 * Math.min(1, (1 - t) * 5 + 0.02), { side, inn: 1, id: 0.4, v0: 0.36, v1: 1 });
    } else {
      // 芯(すき間から向こうが見えないように)→ 大きい房 → 間の中くらいの房 → 細い後れ毛
      const m = P.locks, ds = P.loosen || 0;
      const cp = [], cn = []; for (let i = 0; i <= 26; i++) { const t = (i / 26) * 0.86; cp.push(off(t, 0, 0)); cn.push(smp(E2, t)); } lock(F, cp, cn, (t) => rad(t * 0.86) * 1.75 * (Math.pow(1 - t * t * t, 0.7) + 0.004), (t) => rad(t * 0.86) * 1.7 * (Math.pow(1 - t * t * t, 0.7) + 0.004), { side, inn: 1, id: 0.3, v0: 0.36, v1: 0.92 });
      for (let i = 0; i < m; i++) { const a = ((i + (rnd(i + 11 * sx) - 0.5) * 0.35) / m) * Math.PI * 2, z = rnd(i * 3.7 + sx * 5); strand(a, 0.66, ((Math.PI * 2) / m) * (1.2 + 0.25 * rnd(i + 21)), 0.85, 0.84 + 0.16 * z, { id: rnd(i + 31), tw: (rnd(i + 41) - 0.5) * (0.5 + ds), ph: ds * rnd(i) * 1.5, sp: 1 - 0.25 * z + ds * 0.7 * rnd(i + 5), pw: 2.2 + rnd(i + 8) * 1.4, u0: rnd(i + 3) * 0.5 }); }
      const m2 = Math.round(m * 0.9); for (let i = 0; i < m2; i++) { const a = ((i + 0.5 + (rnd(i + 17 * sx) - 0.5) * 0.4) / m2) * Math.PI * 2; strand(a, 0.98, ((Math.PI * 2) / m2) * (0.42 + 0.22 * rnd(i + 51)), 0.42, 0.78 + 0.26 * rnd(i * 1.9 + sx), { id: rnd(i + 61), tw: (rnd(i + 71) - 0.5) * (0.6 + ds), ph: ds * rnd(i + 2) * 2, sp: 1 + (ds * 0.9 + 0.12) * (rnd(i + 81) - 0.2), pw: 1.8 + rnd(i + 9), u0: rnd(i + 13) * 0.6, uw: 0.35 }); }
    }
    tails.push({ G: F, line, sx });
  }
  return { cap: hairR ? null : G, tails, knots, kind: K.kind, half };
}
// 下で結ぶ輪: 結び目から外へふくらんで下り、下で返って結び目へ戻る、しずく形の束。大きさの違う 3 本を、前後に少しずらして重ねる
//  H 輪の縦の長さ・w 束の太さ・P.open 輪の横の開き・P.turn 輪の向き
function loopG(G, Pk, D, H, w, P, sx) {
  const s0 = sx || 1, a0 = ((P.turn ?? 0.6) - 0.6) * s0 - 0.25 * s0, U = [Math.cos(a0) * s0, 0, Math.sin(a0) * (s0 > 0 ? 1 : -1)], up = [0, 1, 0], F = V.nor(V.cross(U, up)), F1 = F[2] < 0 ? V.mul(F, -1) : F, W = H * (0.34 + 0.2 * (P.open || 0)), side = s0 > 0 ? 1 : 0, ds = P.loosen || 0, N = 48;
  [[1, 1, 0, 1], [0.8, 0.76, 0.34, 0.86], [0.62, 0.9, -0.36, 0.8]].forEach(([kw, kh, dz, kt], i) => {
    const pt = (t) => { const a = t * Math.PI * 2, dn = (1 - Math.cos(a)) / 2, x = (Math.sin(a) * Math.pow(dn, 0.35) + 0.42 * dn) * W * kw, tw = Math.sin(Math.PI * t); return V.add(V.add(V.add(Pk, U, x), up, -H * kh * (dn - 0.06 * tw)), F1, w * (dz + (t - 0.5) * 0.5) * tw + (rnd(i + 4) - 0.5) * ds * w * 0.4 * tw); };
    const pts = [], nm = [], c = V.add(V.add(Pk, U, 0.42 * W * kw), up, -H * kh * 0.6); for (let j = 0; j <= N; j++) pts.push(pt(mix(0.02, 0.98, j / N)));
    for (let j = 0; j <= N; j++) { const T = V.nor(V.sub(pts[Math.min(N, j + 1)], pts[Math.max(0, j - 1)])), v = V.nor(V.cross(T, F1)); nm.push(j ? (V.dot(v, nm[j - 1]) < 0 ? V.mul(v, -1) : v) : V.dot(v, V.sub(pts[0], c)) < 0 ? V.mul(v, -1) : v); }
    const f = (t) => mix(0.42, 1, Math.pow(Math.sin(Math.PI * t), 0.7)); lock(G, pts, nm, (t) => w * kt * f(t), (t) => w * 0.7 * kt * f(t), { side, id: rnd(i + 5), v0: 0.36, v1: 0.8, u0: i * 0.17 });
  });
  for (let i = 0; i < 3; i++) { const q = i - 1, L = H * (0.62 + 0.3 * rnd(i + 11 + s0)), pts = [], nm = []; for (let j = 0; j <= 18; j++) { const t = j / 18; pts.push(V.add(V.add(V.add(Pk, up, -L * t), U, W * (0.35 * Math.sin(t * 2) + q * 0.3 * t)), F1, -w * 0.55)); nm.push(F1); } lock(G, pts, nm, (t) => w * 0.6 * (Math.pow(1 - t, 0.6) + 0.01), (t) => w * 0.3 * (Math.pow(1 - t, 0.6) + 0.01), { side, id: rnd(i + 31), v0: 0.4, v1: 1 }); }
}
// リングヘアーの輪: 結び目から外へ下り、下で折り返して結び目へ戻る幅の広い帯。輪の口は前の少し上・外を向き、外の側では帯の内側の面、下と頭の側では外側の面が見える
//  H 輪の縦の長さ・w 帯の太さ・P.open 輪の横の開き・P.turn 輪の向き(0.6 が元の向き)
function ringG(G, Pk, D, H, w, P, sx) {
  const s0 = sx || 1, out0 = sx ? V.nor([D[0], 0, D[2] * 0.25]) : [1, 0, 0], tn = (P.turn ?? 0.6) - 0.6, ds = P.loosen || 0, side = s0 > 0 ? 1 : 0, Wd = H * (0.4 + 0.3 * (P.open || 0)), up = [0, 1, 0], c0 = Math.cos(tn * s0), z0 = Math.sin(tn * s0), ry = (v) => [v[0] * c0 + v[2] * z0, v[1], v[2] * c0 - v[0] * z0];
  const U = ry(out0), F = ry(sx ? [0, 0, 1] : [0, 0, -1]), A = V.nor(V.add(V.mul(F, 0.76), V.nor(V.add(V.mul(U, sx ? 0.6 : 0), up, 0.8)), 0.65)); // A 帯の幅の向き
  // 輪の芯の線: t 0〜1 で 1 周。上が細く、下がふくらんだしずく形。外へ下りて、下で返り、頭の側を通って結び目へ戻る
  const line = (t, r, k = 1) => { const a = t * Math.PI * 2, dn = (1 - Math.cos(a)) / 2; return V.add(V.add(Pk, U, ((sx ? Wd * 0.62 * dn : 0) + Math.sin(a) * Wd * (0.35 + 0.65 * Math.pow(dn, 0.7))) * k * (1 + r)), up, -H * dn * k * (1 + r * 0.6)); };
  const band = (n, W, r, k, wl, o = {}) => { for (let i = 0; i < n; i++) {
    const q = n > 1 ? i / (n - 1) - 0.5 : 0, N = 44, r0 = r + (rnd(i * 2.3 + 3 + s0 + W * 99) - 0.5) * (0.035 + ds * 0.3), pts = [];
    for (let j = 0; j <= N; j++) { const t = mix(0.012, 0.988, j / N), f = Math.pow(Math.sin(Math.PI * t), 0.75), lo = ss(0.25, 0.62, t) * (1 - ss(0.8, 1, t)); pts.push(V.add(line(t, r0 * f, k), A, (q + (o.q || 0)) * W * (0.25 + 0.6 * f + 0.35 * lo))); }
    const c = V.add(V.add(Pk, U, sx ? Wd * 0.4 * k : 0), up, -H * 0.55 * k), nm = pts.map((p, j) => { const T = V.sub(pts[Math.min(N, j + 1)], pts[Math.max(0, j - 1)]), v = V.nor(V.cross(T, A)); return V.dot(v, V.sub(p, c)) < 0 ? V.mul(v, -1) : v; });
    for (let j = 1; j <= N; j++) if (V.dot(nm[j], nm[j - 1]) < 0) nm[j] = V.mul(nm[j], -1);
    lock(G, pts, nm, (t) => wl * (0.5 + 0.5 * Math.pow(Math.sin(Math.PI * t), 0.6)), (t) => Math.min(w * 0.2, wl * 0.5) * (0.6 + 0.4 * Math.sin(Math.PI * t)), { side, id: rnd(i + 5 + n), v0: 0.36, v1: 0.8, u0: i % 2 ? 0.5 : 0 });
  } };
  const n = clamp(Math.round(P.locks * 0.45), 4, 7), W = w * 1.65; band(n, W, 0, 1, (W / n) * 3.4); // 幅の広い帯
  band(2, w * 1.1, 0.2 + ds * 0.2, 1, w * 0.34, { q: 0.45 }); // 外側の細い毛
  // 下に小さく返る、2 つめの輪
  { const Hs = 0.3, pts = [], nm = [], N = 24, b0 = V.add(line(0.62, 0), A, -W * 0.3); for (let j = 0; j <= N; j++) { const a = (j / N) * Math.PI * 2; pts.push(V.add(V.add(b0, U, (Math.cos(a) * 0.5 + 0.1) * Wd * 0.62), up, (Math.sin(a) * 0.5 - 0.32) * H * Hs)); nm.push(V.nor(V.add(V.mul(U, Math.cos(a)), up, Math.sin(a)))); } lock(G, pts, nm, () => w * 0.34, () => w * 0.14, { side, id: 0.3, v0: 0.4, v1: 0.75 }); }
}
//  根元 → 毛先。単位は両目の間 = 1、原点は根元、縦は上がプラス。k0・k1 = 毛が折れて裏の面に変わる所(外のふち・内のふちの番号)
const AHO = {
  moon: { s: 292, o: [457, 149], a: [457, 149, 443, 142, 430, 130, 415, 115, 400, 96, 388, 74, 382, 58, 381, 48, 384, 38, 392, 26, 402, 15, 415, 6, 432, -2, 450, -7, 472, -10, 495, -7, 512, 0, 526, 13, 534, 28, 537, 42, 534, 54, 528, 62, 520, 66, 515, 67],
    b: [457, 149, 450, 138, 445, 125, 441, 110, 437, 95, 434, 78, 433, 64, 433, 54, 434, 46, 437, 39, 440, 33, 444, 28, 450, 22, 460, 17, 472, 14, 482, 13.5, 494, 16, 505, 22, 514, 31, 521, 41, 525, 50, 524, 58, 521, 63, 515, 67], back: [[12.6, 99]] },
  heart: { s: 270, o: [447, 169], a: [447, 169, 430, 160, 410, 148, 390, 135, 370, 121, 352, 104, 340, 87, 333, 70, 332, 55, 337, 43, 346, 29, 357, 13, 366, 5, 378, 2, 392, 4, 406, 11, 419, 21, 430, 32, 434, 18, 442, 8, 453, 0, 466, -4, 480, -2, 492, 5, 501, 17, 505, 30, 506, 42, 502, 55, 496, 65, 488, 74, 479, 81, 467, 87],
    b: [447, 169, 437, 157, 425, 145, 412, 133, 398, 118, 384, 104, 373, 88, 366, 72, 361, 56, 360, 46, 361, 41, 363, 36, 369, 31, 380, 27, 390, 26, 400, 28, 412, 33, 430, 47, 436, 37, 444, 28, 454, 21, 464, 18, 472, 18, 479, 21, 485, 29, 489, 38, 490, 48, 489, 58, 486, 66, 482, 74, 477, 81, 467, 87], back: [[11.4, 17], [23.6, 99]], v: 17 },
};
export function ahogeShape(THREE, k, o, ex, fx = 1) {
  const S = AHO[k] || AHO.moon, n = S.a.length / 2, NS = 5, F = [newG(), newG()], N = (n - 1) * NS;
  // ふちの線をなめらかにつなぐ(ハートのまん中の谷 S.v だけは、とがったまま)
  const E = (L, t) => { const i = Math.min(n - 2, Math.floor(t)), f = t - i, g = (j) => { let q = clamp(j, 0, n - 1); if (S.v != null) { if (i >= S.v && q < S.v) q = S.v; if (i < S.v && q > S.v) q = S.v; } return [L[q * 2], L[q * 2 + 1]]; }, [p0, p1, p2, p3] = [g(i - 1), g(i), g(i + 1), g(i + 2)]; return [0, 1].map((m) => 0.5 * (2 * p1[m] + (p2[m] - p0[m]) * f + (2 * p0[m] - 5 * p1[m] + 4 * p2[m] - p3[m]) * f * f + (3 * p1[m] - p0[m] - 3 * p2[m] + p3[m]) * f * f * f)); };
  const isB = (t) => S.back.some(([a, b]) => t >= a && t < b), W = 5;
  // 奥行き: 根元はつむじの上に立ち、少し後ろへ倒れる。折れた所から先は、裏へ回って少し後ろを通る
  const turn = (t) => S.back.reduce((s, [a, b]) => s + ss(a - 1.6, a + 1.6, t) * (b < n ? 1 - ss(b - 1.6, b + 1.6, t) : 1), 0);
  const at = (t, u) => { const A = E(S.a, t), B = E(S.b, t), x = mix(A[0], B[0], u), y = mix(A[1], B[1], u), w = Math.hypot(A[0] - B[0], A[1] - B[1]) / S.s, q = turn(t), h = (S.o[1] - y) / S.s; return [o[0] + (fx * (x - S.o[0]) / S.s) * ex, o[1] + h * ex, o[2] + (-0.22 * h - 0.1 * q + (u - 0.5) * w * 0.7 * (1 - 2 * q)) * ex, w]; };
  for (const sd of [1, -1]) for (let i = 0; i < N; i++) {
    const G = F[(isB((i + 0.5) / NS) ? 1 : 0) ^ (sd < 0 ? 1 : 0)];
    grid(G, 1, W, (a, u) => { const p = at((i + a) / NS, u), bulge = Math.sin(Math.PI * u) * Math.min(0.03, p[3] * 0.16) * ex * sd; return { p: [p[0], p[1], p[2] + bulge], uv: [0.1 + 0.4 * u, mix(0.2, 0.9, (i + a) / N)] }; }, (sd * fx) > 0);
  }
  return F.map((G) => toGeo(THREE, G));
}
// お団子: 結び目を芯にして、髪の束をねじりながら根元からてっぺんへ巻き上げた玉。根元には、巻き終わりの束をぐるりと 1 周させる
//  R 玉の半径・P.locks 束の数・P.loosen ゆるさ(束のふくらみと、飛び出す短い毛)・P.turn 巻きの強さ・P.flat 平たさ
function bun(G, Pk, D, R, P, sx) {
  const up = Math.abs(D[1]) < 0.94 ? [0, 1, 0] : [0, 0, 1], A = V.nor(V.cross(up, D)), B = V.cross(D, A), ds = P.loosen || 0, n = clamp(Math.round(P.locks * 0.6), 3, 10), H = R * mix(1.08, 0.62, P.flat || 0), sg = sx < 0 ? -1 : 1;
  const C = V.add(Pk, D, H * 0.42), pt = (th, ph, k) => { const c = Math.cos(th) * R * k, h = Math.sin(th) * H * k; return V.add(V.add(V.add(C, A, Math.cos(ph) * c), B, Math.sin(ph) * c), D, h); };
  const nmAt = (p) => V.nor(V.add(V.sub(p, C), D, V.dot(V.sub(p, C), D) * (R / H - 1))), side = sx > 0 ? 1 : 0, T0 = -0.95, T1 = Math.PI / 2 - 0.06, turn = Math.PI * 2 * (0.3 + 0.75 * (P.turn ?? 0.6)) * sg;
  // 芯(すき間から地肌が見えないように)
  grid(G, 14, 36, (a, b) => { const p = pt(mix(T0, Math.PI / 2, a), b * Math.PI * 2, mix(0.9, 1.0, ss(0.6, 1, a))), v = nmAt(p); return { p, uv: [b, 0.5], hr: [0.7, 0, side, 0.3], tp: 1.4, on: v }; }, false);
  for (let i = 0; i < n; i++) {
    const ph0 = (i / n) * Math.PI * 2 + (rnd(i + 3) - 0.5) * 0.25 * (1 + ds), pts = [], nm = [], N = 34, q = 0.94 + 0.07 * (rnd(i + 17) - 0.5) + ds * 0.08 * rnd(i + 5);
    for (let j = 0; j <= N; j++) { const t = j / N, th = mix(T0, T1, Math.pow(t, 0.92)), p = pt(th, ph0 + turn * Math.pow(t, 1.25), q); pts.push(p); nm.push(nmAt(p)); }
    // 幅は、その高さの輪を束の数で分けた分(少し重ねる)。てっぺんでは中へ巻き込んで細くする
    const wd = (t) => { const th = mix(T0, T1, Math.pow(t, 0.92)); return ((Math.PI * 2 * R) / n) * (Math.cos(th) * 1.3 + 0.1) * 0.92; };
    lock(G, pts, nm, wd, (t) => R * (0.34 + 0.1 * ds) * mix(1, 0.16, ss(0.42, 0.97, t)) * Math.min(1, 0.4 + t * 6), { side, id: rnd(i + 23), v0: 0.36, v1: 0.8, u0: rnd(i + 2) * 0.5, tw: 0 });
  }
  // 根元をぐるりと巻く束(2 本を少しずらす)
  for (let i = 0; i < 2; i++) { const pts = [], nm = [], N = 44, a0 = i * Math.PI + 0.6; for (let j = 0; j <= N; j++) { const t = j / N, p = pt(-0.52 + 0.2 * t + i * 0.1, a0 + t * Math.PI * 2 * 0.86 * sg, 1.04 + 0.03 * Math.sin(t * 9 + i)); pts.push(p); nm.push(nmAt(p)); } lock(G, pts, nm, (t) => R * 0.42 * Math.pow(Math.sin(Math.PI * clamp(t * 0.96 + 0.02, 0, 1)), 0.5), (t) => R * 0.3 * Math.pow(Math.sin(Math.PI * clamp(t * 0.96 + 0.02, 0, 1)), 0.5), { side, id: rnd(i + 40), v0: 0.4, v1: 0.75, u0: 0.2 + i * 0.3 }); }
  // ゆるさ: 玉から飛び出す短い毛先
  const m = Math.round(ds * 9); for (let i = 0; i < m; i++) { const th = mix(-0.2, 1.1, rnd(i + 60)), ph = rnd(i + 70) * Math.PI * 2, pts = [], nm = [], l = R * (0.45 + 0.5 * rnd(i + 80)); for (let j = 0; j <= 10; j++) { const t = j / 10, p = V.add(pt(th + t * 0.5, ph + t * 0.6 * sg, 1.02 + 0.45 * t * t * (l / R)), [0, -1, 0], l * 0.25 * t * t); pts.push(p); nm.push(nmAt(p)); } lock(G, pts, nm, (t) => R * 0.13 * (Math.pow(1 - t, 0.8) + 0.02), (t) => R * 0.06 * (Math.pow(1 - t, 0.8) + 0.02), { side, id: rnd(i + 90), v0: 0.6, v1: 0.95 }); }
}
// 結び目の飾りの形: 種類 k = gom ゴム・shu シュシュ・flo 花・rib リボン・hair 巻いた髪・none
export function knotGeo(THREE, kn, k, size = 1, out = null) {
  const r = kn.r * 1.08, L = [], q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...kn.d)), put = (g, y = 0) => { g.translate(0, 0, y); g.applyQuaternion(q); g.translate(...kn.p); L.push(g); };
  if (k === "gom") for (const y of [-1, 1]) put(new THREE.TorusGeometry(r, r * 0.24 * size, 8, 28), y * r * 0.2);
  // 花: 結び目をゴムで留め、毛束に隠れない側(上・前・外)に、花をのせる。花の向きは、毛束の向きに直角な、その側の向き
  if (k === "flo") {
    put(new THREE.TorusGeometry(r, r * 0.24, 8, 28)); const d = new THREE.Vector3(...kn.d).normalize(), h = Math.hypot(kn.p[0], kn.p[2]) || 1, w = new THREE.Vector3((kn.p[0] / h) * 0.7, 1, (kn.p[2] / h) * 0.7 + (Math.abs(kn.p[0]) > Math.abs(kn.p[2]) ? 0.8 : 0)); w.addScaledVector(d, -w.dot(d)).normalize();
    // 花びらの先が、まとめた髪に入らなくなるまで、毛束の側へ傾ける(out: 髪の面からの高さ)
    const w0 = w.clone(), p0 = new THREE.Vector3(...kn.p).addScaledVector(w, kn.br ? kn.br * 0.84 - r : 0).addScaledVector(d, kn.br ? kn.br * 0.3 : 0), /* お団子は、玉の横 */ Rf = r * 2.6 * size, e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), q = new THREE.Vector3(); for (let t = 0.42; ; t += 0.12) { w.copy(w0).addScaledVector(d, t).normalize(); if (kn.n) { w.copy(kn.n); break; } if (!out || t > 2.4) break; e1.set(0, 0, 1).cross(w).normalize(); e2.copy(w).cross(e1); let low = 9; for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; q.copy(p0).addScaledVector(w, r * 1.6 + Rf * 0.1).addScaledVector(e1, Math.cos(a) * Rf * 0.95).addScaledVector(e2, Math.sin(a) * Rf * 0.95); low = Math.min(low, out(q.x, q.y, q.z)); } if (low > r * 0.1) break; }
    const F = flowerGeo(THREE, Rf, { a: 0.3 }), qf = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), w); for (const [g, q] of [[F.petal, 0], [F.core, 1], [F.bead, 2]]) { g.userData.k = q; g.translate(0, 0, r * (kn.n ? 1.1 : 1.6)); g.applyQuaternion(qf); g.translate(p0.x, p0.y, p0.z); L.push(g); }
  }
  if (k === "shu") { const g = new THREE.TorusGeometry(r * 1.3, r * 0.75 * size, 14, 64), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), a = Math.atan2(y, x), l = Math.hypot(x, y) - r * 1.3, s = 1 + 0.2 * Math.sin(a * 13) + 0.08 * Math.sin(a * 23 + 1), R = r * 1.3 + l * s; P.setXYZ(i, Math.cos(a) * R, Math.sin(a) * R, P.getZ(i) * s); } g.computeVertexNormals(); put(g); }
  return L;
}

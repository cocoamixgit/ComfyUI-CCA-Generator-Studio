// 3D 編集: テクスチャの作業画面の計算。面と絵の対応・画面からの投影・隠れているかの判定を CPU で行う
//  投影で塗る考え方: 画面の上でなぞった線を、線の下にある面ごとに絵の画素へ写す。
//  絵の画素 1 つずつについて「画面のどこに見えているか」を求めて色を取るので、絵の継ぎ目で線がずれず、伸びた所でも太さが変わらない

// 髪の束のように、たくさんの面が絵の同じ所を使い回しているとき: 面の中の 7 点がもう済んでいれば飛ばす
const BP = [[0.34, 0.33, 0.33], [0.92, 0.04, 0.04], [0.04, 0.92, 0.04], [0.04, 0.04, 0.92], [0.48, 0.48, 0.04], [0.04, 0.48, 0.48], [0.48, 0.04, 0.48]];
function covered(U, a, b, c, W, H, M) { for (const [i, j, k] of BP) { const x = U[a] * i + U[b] * j + U[c] * k, y = U[a + 1] * i + U[b + 1] * j + U[c + 1] * k; if (x < 0 || y < 0 || x >= W || y >= H) continue; if (!M[Math.floor(y) * W + Math.floor(x)]) return false; } return true; }
// 塗る絵 1 枚ぶんの面の表。posed = D.posedMeshes の結果、names = 材質の名前
export function buildFaces(posed, name, W, H, flip) {
  const list = []; let nv = 0, nt = 0;
  posed.forEach((e, k) => {
    const uv = e.m.geometry.attributes.uv; if (!uv) return;
    for (const [mt, st, en] of e.G) if (mt.name === name) { let q = list.find((x) => x.k === k); if (!q) { q = { k, off: nv, n: uv.count, uv, I: e.m.geometry.index?.array || null, r: [] }; nv += uv.count; list.push(q); } q.r.push([st, en, mt.side]); nt += Math.floor((en - st) / 3); }
  });
  const T = new Uint32Array(nt * 3), U = new Float32Array(nv * 2), two = new Int8Array(nt); let t = 0;
  for (const q of list) {
    for (let i = 0; i < q.n; i++) { let u = q.uv.getX(i), v = q.uv.getY(i); U[(q.off + i) * 2] = u * W; U[(q.off + i) * 2 + 1] = (flip ? 1 - v : v) * H; }
    for (const [st, en, side] of q.r) for (let i = st; i + 2 < en; i += 3) { T[t * 3] = q.off + (q.I ? q.I[i] : i); T[t * 3 + 1] = q.off + (q.I ? q.I[i + 1] : i + 1); T[t * 3 + 2] = q.off + (q.I ? q.I[i + 2] : i + 2); two[t] = side === 2 ? 2 : side === 1 ? 1 : 0; t++; }
  }
  // 面のある所(すき間へはみ出して塗るときに、となりの面の絵を汚さないため)
  const ins = new Uint8Array(W * H); let area = 0; for (let i = 0; i < t; i++) { const a = T[i * 3] * 2, b = T[i * 3 + 1] * 2, d = T[i * 3 + 2] * 2; area += Math.abs((U[b] - U[a]) * (U[d + 1] - U[a + 1]) - (U[d] - U[a]) * (U[b + 1] - U[a + 1])) / 2; } const many = area > W * H * 1.5;
  for (let i = 0; i < t; i++) {
    const a = T[i * 3] * 2, b = T[i * 3 + 1] * 2, d = T[i * 3 + 2] * 2, x0 = U[a], y0 = U[a + 1], x1 = U[b], y1 = U[b + 1], x2 = U[d], y2 = U[d + 1], ar = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0); if (Math.abs(ar) < 1e-7 || (many && covered(U, a, b, d, W, H, ins))) continue;
    const g = 1 / ar, bx0 = Math.max(0, Math.floor(Math.min(x0, x1, x2))), bx1 = Math.min(W - 1, Math.ceil(Math.max(x0, x1, x2))), by0 = Math.max(0, Math.floor(Math.min(y0, y1, y2))), by1 = Math.min(H - 1, Math.ceil(Math.max(y0, y1, y2))), d1 = (y2 - y0) * g, d2 = -(y1 - y0) * g;
    for (let y = by0; y <= by1; y++) { const py = y + 0.5 - y0, px = bx0 + 0.5 - x0; let w1 = (px * (y2 - y0) - (x2 - x0) * py) * g, w2 = ((x1 - x0) * py - px * (y1 - y0)) * g; for (let x = bx0, o = y * W + bx0; x <= bx1; x++, o++, w1 += d1, w2 += d2) if (w1 >= -1e-5 && w2 >= -1e-5 && w1 + w2 <= 1.00001) ins[o] = 1; }
  }
  const F = { many, list, T, U, two, nt: t, nv, W, H, ins, isl: null, edge: null, pad: Math.max(2, Math.round(Math.max(W, H) / 400)), rim: null };
  F.rim = rimOf(F); return F;
}
// つながった面のふちに触れている面(すき間へはみ出して塗るのは、ここだけでよい)
function rimOf(F) {
  const { T, U, nt, W, H, ins } = F, out = new Uint8Array(nt), at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : ins[Math.floor(y) * W + Math.floor(x)]);
  for (let t = 0; t < nt; t++) {
    const P = [T[t * 3] * 2, T[t * 3 + 1] * 2, T[t * 3 + 2] * 2], cx = (U[P[0]] + U[P[1]] + U[P[2]]) / 3, cy = (U[P[0] + 1] + U[P[1] + 1] + U[P[2] + 1]) / 3;
    for (let q = 0; q < 3 && !out[t]; q++) { const a = P[q], b = P[(q + 1) % 3]; for (const k of [0, 0.25, 0.5, 0.75]) { const x = U[a] + (U[b] - U[a]) * k, y = U[a + 1] + (U[b + 1] - U[a + 1]) * k, l = Math.hypot(x - cx, y - cy) || 1; if (!at(x + ((x - cx) / l) * 1.6, y + ((y - cy) / l) * 1.6)) { out[t] = 1; break; } } }
  }
  return out;
}
// 頂点の位置をまとめ、なめらかな向き(法線)を求める
export function facePoints(F, Ps) {
  const V = new Float32Array(F.nv * 3); for (const q of F.list) V.set(Ps[q.k].subarray(0, q.n * 3), q.off * 3);
  return V;
}
export function faceNormals(F, V) {
  const N = new Float32Array(F.nv * 3);
  for (let t = 0; t < F.nt; t++) {
    const a = F.T[t * 3] * 3, b = F.T[t * 3 + 1] * 3, c = F.T[t * 3 + 2] * 3, x1 = V[b] - V[a], y1 = V[b + 1] - V[a + 1], z1 = V[b + 2] - V[a + 2], x2 = V[c] - V[a], y2 = V[c + 1] - V[a + 1], z2 = V[c + 2] - V[a + 2];
    const nx = y1 * z2 - z1 * y2, ny = z1 * x2 - x1 * z2, nz = x1 * y2 - y1 * x2; for (const k of [a, b, c]) { N[k] += nx; N[k + 1] += ny; N[k + 2] += nz; }
  }
  for (let i = 0; i < F.nv * 3; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; }
  return N;
}
// カメラから見た位置。M = 投影×視点の行列(要素)、eye = カメラの位置
export function projectPts(V, M, w, h) {
  const n = V.length / 3, X = new Float32Array(n), Y = new Float32Array(n), C = new Float32Array(n), w2 = w / 2, h2 = h / 2;
  for (let i = 0; i < n; i++) {
    const x = V[i * 3], y = V[i * 3 + 1], z = V[i * 3 + 2], c = M[3] * x + M[7] * y + M[11] * z + M[15]; C[i] = c;
    if (c <= 1e-5) { X[i] = Y[i] = NaN; continue; }
    X[i] = ((M[0] * x + M[4] * y + M[8] * z + M[12]) / c + 1) * w2; Y[i] = (1 - (M[1] * x + M[5] * y + M[9] * z + M[13]) / c) * h2;
  }
  return { X, Y, C };
}
// 見えている面までの距離(1/距離 で持つ)。透けている絵(髪の先・レースなど)は、透明な所を素通りさせる
export function depthMap(posed, M, eye, w, h, alphaOf) {
  const Z = new Float32Array(w * h);
  for (const { m, P, G } of posed) {
    const { X, Y, C } = projectPts(P, M, w, h), I = m.geometry.index?.array || null, uv = m.geometry.attributes.uv;
    for (const [mt, st, en] of G) {
      if (mt.colorWrite === false || (mt.opacity ?? 1) < 0.05) continue;
      const A = uv ? alphaOf(mt) : null, side = mt.side;
      for (let i = st; i + 2 < en; i += 3) {
        const a = I ? I[i] : i, b = I ? I[i + 1] : i + 1, c = I ? I[i + 2] : i + 2, x0 = X[a], y0 = Y[a], x1 = X[b], y1 = Y[b], x2 = X[c], y2 = Y[c]; if (!(C[a] > 0 && C[b] > 0 && C[c] > 0)) continue;
        const ar = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0); if (side === 0 ? ar >= 0 : side === 1 ? ar <= 0 : ar === 0) continue; if (ar === 0) continue;
        const bx0 = Math.max(0, Math.ceil(Math.min(x0, x1, x2) - 0.5)), bx1 = Math.min(w - 1, Math.floor(Math.max(x0, x1, x2) - 0.5)), by0 = Math.max(0, Math.ceil(Math.min(y0, y1, y2) - 0.5)), by1 = Math.min(h - 1, Math.floor(Math.max(y0, y1, y2) - 0.5));
        if (bx0 > bx1 || by0 > by1) continue;
        const f = 1 / ar, za = 1 / C[a], zb = 1 / C[b], zc = 1 / C[c], dx1 = (y2 - y0) * f, dx2 = -(y1 - y0) * f, zx = (zb - za) * dx1 + (zc - za) * dx2;
        for (let y = by0; y <= by1; y++) {
          const py = y + 0.5, px = bx0 + 0.5; let w1 = ((px - x0) * (y2 - y0) - (x2 - x0) * (py - y0)) * f, w2 = ((x1 - x0) * (py - y0) - (px - x0) * (y1 - y0)) * f, z = za + (zb - za) * w1 + (zc - za) * w2;
          for (let x = bx0, o = y * w + bx0; x <= bx1; x++, o++, w1 += dx1, w2 += dx2, z += zx) {
            if (w1 < 0 || w2 < 0 || w1 + w2 > 1 || z <= Z[o]) continue;
            if (A) { const k0 = (1 - w1 - w2) * za / z, k1 = w1 * zb / z, k2 = w2 * zc / z; let u = uv.getX(a) * k0 + uv.getX(b) * k1 + uv.getX(c) * k2, v = uv.getY(a) * k0 + uv.getY(b) * k1 + uv.getY(c) * k2; if (A.flip) v = 1 - v; u -= Math.floor(u); v -= Math.floor(v); if (A.a[Math.min(A.h - 1, (v * A.h) | 0) * A.w + Math.min(A.w - 1, (u * A.w) | 0)] < 110) continue; }
            Z[o] = z;
          }
        }
      }
    }
  }
  return Z;
}
// まわり 3×3 のいちばん奥(ふちで塗り残しが出ないように)
export function depthFar(Z, w, h) {
  const A = new Float32Array(w * h), B = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0, o = y * w; x < w; x++, o++) { let v = Z[o]; if (x > 0 && Z[o - 1] < v) v = Z[o - 1]; if (x < w - 1 && Z[o + 1] < v) v = Z[o + 1]; A[o] = v; }
  for (let y = 0; y < h; y++) for (let x = 0, o = y * w; x < w; x++, o++) { let v = A[o]; if (y > 0 && A[o - w] < v) v = A[o - w]; if (y < h - 1 && A[o + w] < v) v = A[o + w]; B[o] = v; }
  return B;
}
// 面の向き: 見る人の方を向いているほど 1(横を向いた面は、線がうすく伸びないように弱くする)
export function facing(F, V, N, eye, sign = 1) {
  const n = F.nv, out = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = eye[0] - V[i * 3], y = eye[1] - V[i * 3 + 1], z = eye[2] - V[i * 3 + 2], l = Math.hypot(x, y, z) || 1; out[i] = sign * (N[i * 3] * x + N[i * 3 + 1] * y + N[i * 3 + 2] * z) / l; }
  return out;
}
// 画面 → 絵: rect(画面の画素)の下にある絵の画素を cb(絵の番号, 画面 x, 画面 y, 重み, 面, b0, b1, b2) に渡す
//  v = { X, Y, C, f, w, h, Zf, eps }, o = { buf: 塗った濃さ(0 の所は飛ばす), through: 裏・隠れた所も, soft: 横向きの面を弱く }
export function scatter(F, v, rect, o, cb) {
  const { T, U, W, H, ins, two, rim } = F, { X, Y, C, f, w, h, Zf } = v, [rx0, ry0, rx1, ry1] = rect, buf = o.buf, thr = o.through, ep = v.eps || 0.0015, fl = v.flipFace, seen = thr && !buf && F.many ? new Uint8Array(W * H) : null;
  for (let t = 0; t < F.nt; t++) {
    const a = T[t * 3], b = T[t * 3 + 1], c = T[t * 3 + 2], ca = C[a], cb1 = C[b], cc = C[c]; if (!(ca > 1e-5 && cb1 > 1e-5 && cc > 1e-5)) continue;
    const xa = X[a], xb = X[b], xc = X[c]; if ((xa < rx0 && xb < rx0 && xc < rx0) || (xa > rx1 && xb > rx1 && xc > rx1)) continue;
    const ya = Y[a], yb = Y[b], yc = Y[c]; if ((ya < ry0 && yb < ry0 && yc < ry0) || (ya > ry1 && yb > ry1 && yc > ry1)) continue;
    let back = (xb - xa) * (yc - ya) - (xc - xa) * (yb - ya) >= 0; if (fl) back = !back; const s = two[t];
    if (!thr && (s === 0 ? back : s === 1 ? !back : false)) continue;
    const pad = rim[t] ? F.pad : 0, ua = U[a * 2], va = U[a * 2 + 1], ub = U[b * 2], vb = U[b * 2 + 1], uc = U[c * 2], vc = U[c * 2 + 1], ar = (ub - ua) * (vc - va) - (uc - ua) * (vb - va); if (Math.abs(ar) < 1e-7 || (seen && covered(U, a * 2, b * 2, c * 2, W, H, seen))) continue;
    const g = 1 / ar; let bx0 = Math.max(0, Math.floor(Math.min(ua, ub, uc) - pad)), bx1 = Math.min(W - 1, Math.ceil(Math.max(ua, ub, uc) + pad)), by0 = Math.max(0, Math.floor(Math.min(va, vb, vc) - pad)), by1 = Math.min(H - 1, Math.ceil(Math.max(va, vb, vc) + pad));
    // 大きな面は、画面の四角に当たる所だけを見る(面の中の対応をまっすぐとみなし、遠近の分だけ広げる)
    if ((bx1 - bx0) * (by1 - by0) > 300) { const sa = (xb - xa) * (yc - ya) - (xc - xa) * (yb - ya); if (Math.abs(sa) > 0.5) { const pr = Math.max(ca, cb1, cc) / Math.min(ca, cb1, cc) - 1, mu = pad + 3 + (bx1 - bx0) * pr * 1.5, mw = pad + 3 + (by1 - by0) * pr * 1.5; let u0 = 1e9, u1 = -1e9, w0 = 1e9, w1 = -1e9; for (let q = 0; q < 4; q++) { const X0 = (q & 1 ? rx1 : rx0) - xa, Y0 = (q & 2 ? ry1 : ry0) - ya, s1 = (X0 * (yc - ya) - (xc - xa) * Y0) / sa, s2 = ((xb - xa) * Y0 - X0 * (yb - ya)) / sa, u = ua + (ub - ua) * s1 + (uc - ua) * s2, z = va + (vb - va) * s1 + (vc - va) * s2; if (u < u0) u0 = u; if (u > u1) u1 = u; if (z < w0) w0 = z; if (z > w1) w1 = z; } bx0 = Math.max(bx0, Math.floor(u0 - mu)); bx1 = Math.min(bx1, Math.ceil(u1 + mu)); by0 = Math.max(by0, Math.floor(w0 - mw)); by1 = Math.min(by1, Math.ceil(w1 + mw)); if (bx0 > bx1 || by0 > by1) continue; } }
    const A = Math.abs(ar), h0 = A / (Math.hypot(uc - ub, vc - vb) || 1e-6), h1 = A / (Math.hypot(uc - ua, vc - va) || 1e-6), h2 = A / (Math.hypot(ub - ua, vb - va) || 1e-6), m0 = -pad / h0 - 1e-5, m1 = -pad / h1 - 1e-5, m2 = -pad / h2 - 1e-5;
    const d1 = (vc - va) * g, d2 = -(vb - va) * g, xaw = xa * ca, xbw = xb * cb1, xcw = xc * cc, yaw = ya * ca, ybw = yb * cb1, ycw = yc * cc, fa = f ? f[a] : 1, fb = f ? f[b] : 1, fc = f ? f[c] : 1;
    for (let y = by0; y <= by1; y++) {
      const py = y + 0.5 - va, px = bx0 + 0.5 - ua; let w1 = (px * (vc - va) - (uc - ua) * py) * g, w2 = ((ub - ua) * py - px * (vb - va)) * g;
      for (let x = bx0, i = y * W + bx0; x <= bx1; x++, i++, w1 += d1, w2 += d2) {
        const w0 = 1 - w1 - w2; if (w0 < m0 || w1 < m1 || w2 < m2) continue;
        let k0 = w0, k1 = w1, k2 = w2;
        if (w0 < 0 || w1 < 0 || w2 < 0) { if (w0 < -1e-5 || w1 < -1e-5 || w2 < -1e-5) { if (ins[i]) continue; } k0 = k0 < 0 ? 0 : k0; k1 = k1 < 0 ? 0 : k1; k2 = k2 < 0 ? 0 : k2; const q = 1 / (k0 + k1 + k2); k0 *= q; k1 *= q; k2 *= q; }
        const cw = k0 * ca + k1 * cb1 + k2 * cc, sx = (k0 * xaw + k1 * xbw + k2 * xcw) / cw, sy = (k0 * yaw + k1 * ybw + k2 * ycw) / cw;
        if (sx < rx0 || sx > rx1 || sy < ry0 || sy > ry1) continue;
        const ix = sx | 0, iy = sy | 0, j = iy * w + ix; if (ix < 0 || iy < 0 || ix >= w || iy >= h) { if (!thr || buf) continue; }
        if (buf && buf[j] <= 0 && !(buf[j + 1] > 0) && !(buf[j - 1] > 0) && !(buf[j + w] > 0) && !(buf[j - w] > 0)) continue;
        let wt = 1;
        if (!thr) { if (cw > 1 / Zf[j] + ep) continue; if (o.soft) { const q = Math.abs(k0 * fa + k1 * fb + k2 * fc); if (q < 0.22) { const z = q <= 0.04 ? 0 : (q - 0.04) / 0.18; wt = z * z * (3 - 2 * z); if (wt <= 0) continue; } } }
        if (seen) seen[i] = 1; cb(i, sx, sy, wt, t, k0, k1, k2);
      }
    }
  }
}
// 絵の全部の画素(すき間を含む)を cb(絵の番号, 面, b0, b1, b2) に渡す
export function eachTexel(F, cb, only = null) {
  const { T, U, W, H, ins, rim } = F, seen = F.many ? new Uint8Array(W * H) : null;
  for (let t = 0; t < F.nt; t++) {
    if (only && !only(t)) continue;
    const pad = rim[t] ? F.pad : 0, a = T[t * 3] * 2, b = T[t * 3 + 1] * 2, c = T[t * 3 + 2] * 2, ua = U[a], va = U[a + 1], ub = U[b], vb = U[b + 1], uc = U[c], vc = U[c + 1], ar = (ub - ua) * (vc - va) - (uc - ua) * (vb - va); if (Math.abs(ar) < 1e-7 || (seen && covered(U, a, b, c, W, H, seen))) continue;
    const g = 1 / ar, A = Math.abs(ar), m0 = -pad * Math.hypot(uc - ub, vc - vb) / A - 1e-5, m1 = -pad * Math.hypot(uc - ua, vc - va) / A - 1e-5, m2 = -pad * Math.hypot(ub - ua, vb - va) / A - 1e-5;
    const bx0 = Math.max(0, Math.floor(Math.min(ua, ub, uc) - pad)), bx1 = Math.min(W - 1, Math.ceil(Math.max(ua, ub, uc) + pad)), by0 = Math.max(0, Math.floor(Math.min(va, vb, vc) - pad)), by1 = Math.min(H - 1, Math.ceil(Math.max(va, vb, vc) + pad)), d1 = (vc - va) * g, d2 = -(vb - va) * g;
    for (let y = by0; y <= by1; y++) {
      const py = y + 0.5 - va, px = bx0 + 0.5 - ua; let w1 = (px * (vc - va) - (uc - ua) * py) * g, w2 = ((ub - ua) * py - px * (vb - va)) * g;
      for (let x = bx0, i = y * W + bx0; x <= bx1; x++, i++, w1 += d1, w2 += d2) {
        const w0 = 1 - w1 - w2; if (w0 < m0 || w1 < m1 || w2 < m2) continue;
        if (w0 >= -1e-5 && w1 >= -1e-5 && w2 >= -1e-5) { if (seen) seen[i] = 1; cb(i, t, w0, w1, w2); continue; } if (ins[i]) continue;
        const k0 = Math.max(0, w0), k1 = Math.max(0, w1), k2 = Math.max(0, w2), q = 1 / (k0 + k1 + k2); cb(i, t, k0 * q, k1 * q, k2 * q);
      }
    }
  }
}
// 絵 → 画面: rect の中の見えている面に、絵の色(掛け算済みでない RGBA)を写し取る。out = Float32(RGBA は透け具合を掛けた値・5 つ目は面があるか)
export function gather(F, v, rect, img, out) {
  const { T, U, W, H, two } = F, { X, Y, C, w, h, Zf } = v, [rx0, ry0, rx1, ry1] = rect;
  for (let t = 0; t < F.nt; t++) {
    const a = T[t * 3], b = T[t * 3 + 1], c = T[t * 3 + 2]; if (!(C[a] > 1e-5 && C[b] > 1e-5 && C[c] > 1e-5)) continue;
    const x0 = X[a], y0 = Y[a], x1 = X[b], y1 = Y[b], x2 = X[c], y2 = Y[c], ar = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0); if (ar === 0 || (two[t] === 0 ? ar > 0 : two[t] === 1 ? ar < 0 : false)) continue;
    const bx0 = Math.max(rx0, Math.ceil(Math.min(x0, x1, x2) - 0.5)), bx1 = Math.min(rx1 - 1, Math.floor(Math.max(x0, x1, x2) - 0.5)), by0 = Math.max(ry0, Math.ceil(Math.min(y0, y1, y2) - 0.5)), by1 = Math.min(ry1 - 1, Math.floor(Math.max(y0, y1, y2) - 0.5)); if (bx0 > bx1 || by0 > by1) continue;
    const f = 1 / ar, za = 1 / C[a], zb = 1 / C[b], zc = 1 / C[c];
    for (let y = by0; y <= by1; y++) for (let x = bx0; x <= bx1; x++) {
      const px = x + 0.5 - x0, py = y + 0.5 - y0, w1 = (px * (y2 - y0) - (x2 - x0) * py) * f, w2 = ((x1 - x0) * py - px * (y1 - y0)) * f, w0 = 1 - w1 - w2; if (w0 < 0 || w1 < 0 || w2 < 0) continue;
      const z = za * w0 + zb * w1 + zc * w2, j = y * w + x; if (1 / z > 1 / Zf[j] + 0.0015) continue;
      const k0 = w0 * za / z, k1 = w1 * zb / z, k2 = w2 * zc / z, tu = U[a * 2] * k0 + U[b * 2] * k1 + U[c * 2] * k2 - 0.5, tv = U[a * 2 + 1] * k0 + U[b * 2 + 1] * k1 + U[c * 2 + 1] * k2 - 0.5;
      sampleTo(img, W, H, tu, tv, out, j * 5); out[j * 5 + 4] = 1;
    }
  }
}
export function sampleTo(img, W, H, x, y, out, o) {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, xa = x0 < 0 ? 0 : x0 >= W ? W - 1 : x0, xb = x0 + 1 < 0 ? 0 : x0 + 1 >= W ? W - 1 : x0 + 1, ya = (y0 < 0 ? 0 : y0 >= H ? H - 1 : y0) * W, yb = (y0 + 1 < 0 ? 0 : y0 + 1 >= H ? H - 1 : y0 + 1) * W;
  let i = (ya + xa) * 4, k = (img[i + 3] * (1 - fx) * (1 - fy)) / 255, r = img[i] * k, g = img[i + 1] * k, b = img[i + 2] * k, a = k;
  i = (ya + xb) * 4; k = (img[i + 3] * fx * (1 - fy)) / 255; r += img[i] * k; g += img[i + 1] * k; b += img[i + 2] * k; a += k;
  i = (yb + xa) * 4; k = (img[i + 3] * (1 - fx) * fy) / 255; r += img[i] * k; g += img[i + 1] * k; b += img[i + 2] * k; a += k;
  i = (yb + xb) * 4; k = (img[i + 3] * fx * fy) / 255; r += img[i] * k; g += img[i + 1] * k; b += img[i + 2] * k; a += k;
  out[o] = r; out[o + 1] = g; out[o + 2] = b; out[o + 3] = a;
}
// つながった面(つながった面のまとまり)と、継ぎ目の向こう側の対応
export function islands(F) {
  if (F.isl) return F.isl; const { T, nt, nv, U } = F, p = new Int32Array(nv).map((_, i) => i), fd = (i) => { while (p[i] !== i) { p[i] = p[p[i]]; i = p[i]; } return i; };
  const by = new Map(); for (let i = 0; i < nv; i++) { const k = Math.round(U[i * 2] * 8) + "," + Math.round(U[i * 2 + 1] * 8), e = by.get(k); if (e == null) by.set(k, i); else p[fd(i)] = fd(e); }
  for (let t = 0; t < nt; t++) { const a = fd(T[t * 3]); p[fd(T[t * 3 + 1])] = a; p[fd(T[t * 3 + 2])] = a; }
  const out = new Int32Array(nt); for (let t = 0; t < nt; t++) out[t] = fd(T[t * 3]); return (F.isl = out);
}
export function seams(F, V) {
  if (F.edge) return F.edge; const E = new Map(), { T, nt, U } = F, pk = (i) => Math.round(V[i * 3] * 5e3) + "," + Math.round(V[i * 3 + 1] * 5e3) + "," + Math.round(V[i * 3 + 2] * 5e3), K = new Array(F.nv);
  for (let t = 0; t < nt; t++) for (let q = 0; q < 3; q++) { const i = T[t * 3 + q]; K[i] ||= pk(i); }
  for (let t = 0; t < nt; t++) for (let q = 0; q < 3; q++) { const a = T[t * 3 + q], b = T[t * 3 + ((q + 1) % 3)], c = T[t * 3 + ((q + 2) % 3)], sw = K[a] > K[b], k = sw ? K[b] + "|" + K[a] : K[a] + "|" + K[b]; if (!E.has(k)) E.set(k, []); E.get(k).push(sw ? [b, a, c] : [a, b, c]); }
  const out = [], far = (i, j) => Math.hypot(U[i * 2] - U[j * 2], U[i * 2 + 1] - U[j * 2 + 1]) > 1.5;
  for (const L of E.values()) for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) if (far(L[i][0], L[j][0]) || far(L[i][1], L[j][1])) out.push([L[i], L[j]]);
  return (F.edge = out);
}
// ぼかし(箱を 3 回): 5 つ組(RGBA+あるか)の rect の中だけ。面のない所は混ぜない
export function blur5(src, w, h, rect, r) {
  const x0 = Math.max(0, rect[0] - r * 3), y0 = Math.max(0, rect[1] - r * 3), x1 = Math.min(w, rect[2] + r * 3), y1 = Math.min(h, rect[3] + r * 3), cw = x1 - x0, ch = y1 - y0; let a = new Float32Array(cw * ch * 5), b = new Float32Array(cw * ch * 5);
  for (let y = 0; y < ch; y++) a.set(src.subarray(((y + y0) * w + x0) * 5, ((y + y0) * w + x1) * 5), y * cw * 5);
  const k = 1 / (2 * r + 1), S = new Float64Array(5);
  for (let ps = 0; ps < 3; ps++) {
    for (let y = 0; y < ch; y++) { S.fill(0); const o = y * cw * 5; for (let i = -r; i <= r; i++) { const p = o + Math.min(cw - 1, Math.max(0, i)) * 5; for (let q = 0; q < 5; q++) S[q] += a[p + q]; } for (let x = 0; x < cw; x++) { const p = o + x * 5, n = o + Math.min(cw - 1, x + r + 1) * 5, m = o + Math.max(0, x - r) * 5; for (let q = 0; q < 5; q++) { b[p + q] = S[q] * k; S[q] += a[n + q] - a[m + q]; } } }
    for (let x = 0; x < cw; x++) { S.fill(0); const o = x * 5, st = cw * 5; for (let i = -r; i <= r; i++) { const p = o + Math.min(ch - 1, Math.max(0, i)) * st; for (let q = 0; q < 5; q++) S[q] += b[p + q]; } for (let y = 0; y < ch; y++) { const p = o + y * st, n = o + Math.min(ch - 1, y + r + 1) * st, m = o + Math.max(0, y - r) * st; for (let q = 0; q < 5; q++) { a[p + q] = S[q] * k; S[q] += b[n + q] - b[m + q]; } } }
  }
  return { d: a, x0, y0, w: cw, h: ch };
}
// 選んだ範囲のふち(点線を出すための線)。s = 間引き
// use: 面が使っている画素。面の無いすき間とのさかいには線を引かない(細かく分かれた絵で、かけら 1 つずつのふちに線が出ないように)
export function selEdges(a, W, H, s, use = null) {
  const P = new Path2D(), w = Math.ceil(W / s), h = Math.ceil(H / s), ix = (x, y) => Math.min(H - 1, y * s + (s >> 1)) * W + Math.min(W - 1, x * s + (s >> 1)), at0 = (x, y) => (x >= 0 && y >= 0 && x < w && y < h && a[ix(x, y)] > 127 ? 1 : 0), on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && use[ix(x, y)], cut = (x, y, u, v) => at0(x, y) !== at0(u, v) && (!use || (on(x, y) && on(u, v)));
  for (let y = 0; y <= h; y++) { let st = -1; for (let x = 0; x <= w; x++) { const e = x < w && cut(x, y, x, y - 1); if (e && st < 0) st = x; else if (!e && st >= 0) { P.moveTo(st * s, y * s); P.lineTo(x * s, y * s); st = -1; } } }
  for (let x = 0; x <= w; x++) { let st = -1; for (let y = 0; y <= h; y++) { const e = y < h && cut(x, y, x - 1, y); if (e && st < 0) st = y; else if (!e && st >= 0) { P.moveTo(x * s, st * s); P.lineTo(x * s, y * s); st = -1; } } }
  return P;
}

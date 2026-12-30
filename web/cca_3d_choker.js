// チョーカー(CCA 独自): 首(襟の高い服なら、その上)の形に沿う革の帯。ふちの縫い目・前の金具と丸カン・後ろの留め具。鈴の付いた物は、丸カンに鈴を下げる
const cl = (v, a, b) => Math.min(b, Math.max(a, v));
// 首のまわりの、いま見えている面までの距離。首の骨から見た高さ ys ごとに、NA 方向ぶん(0 が前、右回り)
// ell: 首の横・前後の半径。これより大きく離れた面(あご・肩)は数えない
function around(T, M, neck, c, ys, NA, ell) {
  const lim = Math.max(...ell) * 1.35, near = (x, z) => 1.34 / Math.hypot(Math.sin(Math.atan2(x, z)) / ell[0], Math.cos(Math.atan2(x, z)) / ell[1]);
  const L = []; M.C.meshes.forEach((m, i) => { const pk = M.T.meshPart[i] || "", cat = M.T.partMap?.get(pk)?.cat; if (m.visible && !["hair", "face", "eye"].includes(cat) && !/_Tail_|_HAIR|_EYE|_Face|CatEar/i.test(pk)) L.push(m); });
  for (const X of [M.bodyX, ...(M.borrows || [])]) for (const m of X?.C2?.meshes || []) if (m.visible && !/hair|tail/i.test([].concat(m.material)[0]?.name || "")) L.push(m); L.push(...(M.tplMeshes || []));
  const inv = new T.Matrix4().copy(neck.matrixWorld).invert(), w = new T.Matrix4(), v = new T.Vector3(), R = ys.map(() => new Float32Array(NA)), y0 = Math.min(...ys), y1 = Math.max(...ys);
  for (const m of L) {
    let on = true; for (let q = m; q && q !== M.top; q = q.parent) if (!q.visible) on = false; if (!on) continue;
    m.skeleton?.update(); w.multiplyMatrices(inv, m.matrixWorld); const P = m.geometry.attributes.position, I = m.geometry.index, n = I ? I.count : P.count, X = new Float32Array(P.count * 3), ok = new Uint8Array(P.count);
    for (let i = 0; i < P.count; i++) { m.getVertexPosition(i, v); v.applyMatrix4(w); X[i * 3] = v.x - c[0]; X[i * 3 + 1] = v.y; X[i * 3 + 2] = v.z - c[1]; ok[i] = Math.hypot(X[i * 3], X[i * 3 + 2]) < lim * 1.6 ? 1 : 0; }
    for (let t = 0; t + 2 < n; t += 3) { const [a, b, d] = [0, 1, 2].map((k) => (I ? I.getX(t + k) : t + k)); if (!ok[a] && !ok[b] && !ok[d]) continue; const lo = Math.min(X[a * 3 + 1], X[b * 3 + 1], X[d * 3 + 1]), hi = Math.max(X[a * 3 + 1], X[b * 3 + 1], X[d * 3 + 1]); if (hi < y0 || lo > y1) continue;
      ys.forEach((y, yi) => { if (y < lo || y > hi) return; const q = []; for (const [p, r] of [[a, b], [b, d], [d, a]]) { const u = X[p * 3 + 1] - y, z = X[r * 3 + 1] - y; if (u * z > 0 || u === z) continue; const f = u / (u - z); q.push([X[p * 3] + (X[r * 3] - X[p * 3]) * f, X[p * 3 + 2] + (X[r * 3 + 2] - X[p * 3 + 2]) * f]); } if (q.length < 2) return;
        for (let s = 0; s <= 4; s++) { const x = q[0][0] + (q[1][0] - q[0][0]) * s / 4, z = q[0][1] + (q[1][1] - q[0][1]) * s / 4, d2 = Math.hypot(x, z); if (d2 > near(x, z)) continue; const k = Math.round((Math.atan2(x, z) / (Math.PI * 2)) * NA + NA) % NA; R[yi][k] = Math.max(R[yi][k], d2); } }); }
  }
  // 抜けた所を埋めて、内側へくぼまないようにならす(帯は、くぼみの上をまっすぐ渡る)
  for (const r of R) { const got = [...r].filter((x) => x > 0), av = got.length ? got.reduce((a, b) => a + b, 0) / got.length : 0; if (!av) return null; for (let k = 0; k < NA; k++) if (!r[k]) { let a = 1, b = 1; while (a < NA && !r[(k - a + NA) % NA]) a++; while (b < NA && !r[(k + b) % NA]) b++; r[k] = (r[(k - a + NA) % NA] * b + r[(k + b) % NA] * a) / (a + b) || av; }
    for (let q = 0; q < 24; q++) { const o = r.slice(); for (let k = 0; k < NA; k++) { const m = (o[(k + NA - 1) % NA] + o[(k + 1) % NA]) / 2; r[k] = q < 18 ? Math.max(o[k], m) : (o[k] * 2 + m * 2) / 4; } } }
  return R;
}
// 帯を置く高さ: 首の、襟とあごの間にすき間があればそこ(肌の上)、せまければ襟の上
function place(T, M, neck, c, ell, H, y0) {
  const inv = new T.Matrix4().copy(neck.matrixWorld).invert(), w = new T.Matrix4(), v = new T.Vector3(); let top = -Infinity, chin = Infinity;
  M.C.meshes.forEach((m, i) => { const pk = M.T.meshPart[i] || "", cat = M.T.partMap?.get(pk)?.cat, face = /_Face_\d*_?SKIN|_Face_/i.test(pk) && cat === "skin"; if (!m.visible || (!face && cat !== "cloth") || /_Tail_|CatEar|_inner/i.test(pk)) return;
    m.skeleton?.update(); w.multiplyMatrices(inv, m.matrixWorld); const P = m.geometry.attributes.position; for (let k = 0; k < P.count; k++) { m.getVertexPosition(k, v); v.applyMatrix4(w); const x = v.x - c[0], z = v.z - c[1]; if (face) { if (z > ell[1] * 1.35 && Math.abs(x) < ell[0] * 0.5) chin = Math.min(chin, v.y); } else if (z > Math.abs(x) && Math.hypot(x / ell[0], z / ell[1]) < 1.34) top = Math.max(top, v.y); } });
  if (!Number.isFinite(top) || top < y0 - H * 1.2) return y0; // 襟が低い
  return !Number.isFinite(chin) || chin - top > H * 2.05 ? top + H * 1.12 : top - H * 1.25;
}
const TEX = new Map();
// 革の絵(横 = 首のまわり、縦 = 帯の幅): 細かいしわと、上下のふちの縫い目
function leather(T, hex) {
  if (TEX.has(hex)) return TEX.get(hex);
  const W = 1024, H = 64, cv = document.createElement("canvas"); cv.width = W; cv.height = H; const g = cv.getContext("2d"), c = new T.Color(hex), lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; let s = 9; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  g.fillStyle = hex; g.fillRect(0, 0, W, H); const hi = c.clone().lerp(new T.Color("#ffffff"), lum < 0.08 ? 0.09 : 0.2), lo = c.clone().multiplyScalar(0.6), st = (q) => "#" + q.getHexString();
  const G = g.createLinearGradient(0, 0, 0, H); G.addColorStop(0, "rgba(0,0,0,.38)"); G.addColorStop(0.1, "rgba(0,0,0,0)"); G.addColorStop(0.42, "rgba(255,255,255,.1)"); G.addColorStop(0.62, "rgba(255,255,255,.02)"); G.addColorStop(0.9, "rgba(0,0,0,0)"); G.addColorStop(1, "rgba(0,0,0,.42)"); g.fillStyle = G; g.fillRect(0, 0, W, H);
  g.lineWidth = 0.8; for (let i = 0; i < 900; i++) { g.strokeStyle = st(r() < 0.5 ? hi : lo); g.globalAlpha = 0.1 + r() * 0.2; const x = r() * W, y = r() * H; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 7, y + (r() - 0.5) * 5); g.stroke(); } g.globalAlpha = 1;
  g.lineCap = "round"; for (const y of [10, H - 10]) { g.strokeStyle = "rgba(0,0,0,.45)"; g.lineWidth = 3.4; for (let x = 4; x < W; x += 12.8) { g.beginPath(); g.moveTo(x, y + 1); g.lineTo(x + 7, y + 1); g.stroke(); } g.strokeStyle = st(c.clone().lerp(new T.Color(lum < 0.35 ? "#ffffff" : "#000000"), 0.42)); g.lineWidth = 2; for (let x = 4; x < W; x += 12.8) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + 7, y); g.stroke(); } }
  const t = new T.CanvasTexture(cv); t.wrapS = T.RepeatWrapping; t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; t.name = "チョーカーの革"; TEX.set(hex, t); if (TEX.size > 24) TEX.delete(TEX.keys().next().value); return t;
}
// 断面が角の丸い四角の帯。at(k, h): まわりの k 番目・高さ h(-1〜1)の [外向きの距離, 高さ]
function band(T, NA, at, cx, cz, th, k0 = 0, k1 = NA) {
  const S = [], p = [], uv = [], ix = [], n = 5; // 断面: 外側の面 → 上の角 → 内側 → 下の角
  for (let i = 0; i <= 8; i++) S.push([-1 + i / 4, 1, i / 8]); for (let i = 1; i < n; i++) S.push([1 + 0.06 * Math.sin((i / n) * Math.PI), 1 - i / n, 1]); S.push([1, 0, 1], [-1, 0, 0]); for (let i = 1; i < n; i++) S.push([-1 - 0.06 * Math.sin((i / n) * Math.PI), i / n, 0]); S.push([-1, 1, 0]);
  const close = k1 - k0 >= NA;
  for (let k = k0; k <= k1; k++) { const a = (k / NA) * Math.PI * 2; for (const [h, o, v] of S) { const [r, y] = at(((k % NA) + NA) % NA, cl(h, -1, 1)), e = 1 - 0.16 * h * h, R = r + th * (o * e), yy = y + (Math.abs(h) > 1 ? Math.sign(h) * (Math.abs(h) - 1) * th * 6 : 0); p.push(cx + Math.sin(a) * R, yy, cz + Math.cos(a) * R); uv.push((k / NA) * 3, v); } }
  const m = S.length; for (let k = 0; k < k1 - k0; k++) for (let i = 0; i + 1 < m; i++) { const a = k * m + i, b = a + 1, c = a + m, d = c + 1; ix.push(a, c, b, b, c, d); }
  if (!close) for (const [e, f] of [[0, false], [(k1 - k0) * m, true]]) for (let i = 1; i + 2 < m; i++) f ? ix.push(e, e + i, e + i + 1) : ix.push(e, e + i + 1, e + i);
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(p, 3)); g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals();
  if (close) { const N = g.attributes.normal, q = NA * m; for (let i = 0; i < m; i++) { const v = new T.Vector3(N.getX(i) + N.getX(q + i), N.getY(i) + N.getY(q + i), N.getZ(i) + N.getZ(q + i)).normalize(); N.setXYZ(i, v.x, v.y, v.z); N.setXYZ(q + i, v.x, v.y, v.z); } }
  return g;
}
/** k: 部品作りの道具、d: 体の寸法、m: 元の材質(色)、a: 小物の設定(bh 帯の太さ)、env: { M, neck }、bell: 鈴を付ける */
export function makeChoker(k, d, m, a, env, bell) {
  const T = k.THREE, NA = 96, nk = d.nk || [d.neR, d.neR, 0], u = d.neR, H = u * 0.17 * cl(+a?.bh || 1, 0.4, 3), G = new T.Group(), V = (x, y, z) => new T.Vector3(x, y, z);
  const nr = [nk[0], nk[1]]; let y = d.neck * 0.46; if (env?.M && env.neck) try { y = place(T, env.M, env.neck, [0, nk[2]], nr, H, y); } catch (e) { console.warn("[CCA 3D] choker", e); } const ys = [-1, -0.33, 0.33, 1]; let R = null; if (env?.M && env.neck) R = around(T, env.M, env.neck, [0, nk[2]], ys.map((h) => y + h * H), NA, nr);
  const base = (h) => (kk) => { if (!R) { const s = (kk / NA) * Math.PI * 2; return 1 / Math.hypot(Math.sin(s) / nk[0], Math.cos(s) / nk[1]); } const f = (cl(h, -1, 1) + 1) * 1.5, i = Math.min(2, Math.floor(f)), w = f - i; return R[i][kk] + (R[i + 1][kk] - R[i][kk]) * w; };
  // 帯はまっすぐな革なので、上下のふちを直線でつなぐ
  const lean = (kk, h) => { let lo = base(-1)(kk), hi = base(1)(kk); const q = H * 0.5; if (lo > hi + q) { lo = Math.min(lo, hi + q + (lo - hi - q) * 0.35); hi = Math.max(hi, lo - q); } else if (hi > lo + q) lo = hi - q; /* 傾きすぎない */ const mid = Math.max(base(-0.33)(kk), base(0.33)(kk)), ex = Math.max(0, mid - (lo + hi) / 2); return lo + (hi - lo) * (h + 1) / 2 + ex; };
  const th = u * 0.055, gap = u * 0.012, mt = m.clone(); mt.name = m.name; mt.color.set("#ffffff"); mt.userData.toonMap = true; mt.map = leather(T, "#" + m.color.getHexString()); mt.side = T.DoubleSide;
  G.add(new T.Mesh(band(T, NA, (kk, h) => [lean(kk, h) + gap, y + h * H], 0, nk[2], th), mt));
  // 後ろの重なり(帯の端)と、それを押さえる輪・留め具
  const B = NA / 2, metal = k.M("#dfe2e8", "金具", { m: 0.42, r: 0.26 }), tail = band(T, NA, (kk, h) => { const q = cl((kk - (B - 13)) / 5, 0, 1); return [lean(kk, h) + gap + th * 1.02, y + h * H * (0.86 * Math.sqrt(1 - (1 - q) ** 2) + 0.02)]; }, 0, nk[2], th * 0.8, B - 13, B + 7); G.add(new T.Mesh(tail, mt));
  const put = (kk, off, h = 0) => { const s = (kk / NA) * Math.PI * 2, r = lean(((Math.round(kk) % NA) + NA) % NA, h) + gap + off, g = new T.Group(); g.position.set(Math.sin(s) * r, y + h * H, nk[2] + Math.cos(s) * r); g.rotation.order = "YXZ"; g.rotation.y = s; const kr = ((Math.round(kk) % NA) + NA) % NA; g.rotation.x = Math.atan2(lean(kr, 1) - lean(kr, -1), 2 * H); G.add(g); return g; };
  const frame = (w, h, r, mat) => { const c = new T.CatmullRomCurve3([[-w, -h * 0.7], [-w * 0.8, -h], [w * 0.8, -h], [w, -h * 0.7], [w, h * 0.7], [w * 0.8, h], [-w * 0.8, h], [-w, h * 0.7]].map(([x, yy]) => V(x, yy, 0)), true, "centripetal"); return new T.Mesh(new T.TubeGeometry(c, 64, r, 10, true), mat); };
  { const g = put(B + 5, th * 1.9), f = frame(H * 0.95, H * 1.2, u * 0.028, metal); g.add(f); const pin = new T.Mesh(new T.CapsuleGeometry(u * 0.02, H * 1.7, 4, 10), metal); pin.rotation.z = Math.PI / 2; pin.position.set(-H * 0.05, 0, u * 0.025); g.add(pin); }
  { const g = put(B - 4, th * 1.95), l = new T.Mesh(new T.BoxGeometry(H * 0.55, H * 2.12, th * 0.7, 1, 1, 1), mt); g.add(l); }
  for (let i = 0; i < 3; i++) { const g = put(B - 7 - i * 1.9, th * 1.86), e = new T.Mesh(new T.TorusGeometry(u * 0.026, u * 0.009, 8, 18), metal); g.add(e); const o = new T.Mesh(new T.CircleGeometry(u * 0.022, 16), k.M("#0c0c0e", "穴", { m: 0, r: 0.9 })); o.position.z = u * 0.004; g.add(o); }
  // 前: 帯を巻く革の留め帯と、下げた丸カン(または鈴)
  const F = put(0, th * 1.02), wr = new T.Mesh(new T.BoxGeometry(H * 0.95, H * 2.1, th * 0.5, 6, 1, 1), mt); { const P = wr.geometry.attributes.position; for (let i = 0; i < P.count; i++) P.setZ(i, P.getZ(i) - (P.getX(i) ** 2) / (2 * Math.max(nk[1], 1e-3)) ); wr.geometry.computeVertexNormals(); } F.add(wr);
  for (const s of [1, -1]) { const st = new T.Mesh(new T.SphereGeometry(u * 0.045, 18, 12), metal); st.scale.z = 0.5; st.position.set(0, s * H * 0.62, th * 0.3); F.add(st); }
  const rr = bell ? u * 0.1 : Math.max(u * 0.17, H * 0.62), O = new T.Mesh(new T.TorusGeometry(rr, u * (bell ? 0.022 : 0.032), 12, 40), metal); O.position.set(0, -H * 0.75 - rr * 0.55, th * 0.9 + u * 0.02); O.rotation.x = -0.12; F.add(O);
  const D = frame(u * 0.09, u * 0.05, u * 0.02, metal); D.position.set(0, -H * 0.72, th * 0.6); D.rotation.x = Math.PI / 2; F.add(D);
  if (bell) {
    const r = u * 0.25, gold = k.M(a?.c2 || "#ffd34d", "鈴", { m: 0.36, r: 0.26 }), g = new T.Group(); g.position.set(0, O.position.y - rr * 0.9 - r * 1.12, O.position.z + r * 0.25); F.add(g);
    g.add(new T.Mesh(new T.SphereGeometry(r, 40, 28), gold)); // 本体
    for (const [yy, q] of [[0.045, 1], [-0.045, 1]]) { const b = new T.Mesh(new T.TorusGeometry(r * Math.sqrt(1 - yy * yy) * q * 1.004, r * 0.032, 10, 56), gold); b.rotation.x = Math.PI / 2; b.position.y = yy * r * 1.6; g.add(b); } // 真ん中の合わせ目
    const lp = new T.Mesh(new T.TorusGeometry(r * 0.22, r * 0.06, 10, 28), gold); lp.position.y = r * 1.14; lp.rotation.y = Math.PI / 2; g.add(lp); const cap = new T.Mesh(new T.CylinderGeometry(r * 0.2, r * 0.3, r * 0.1, 24), gold); cap.position.y = r * 0.97; g.add(cap);
    const dk = k.M("#120d05", "鈴の穴", { m: 0, r: 0.95 }), on = (x, yy, z) => V(x, yy, z).normalize().multiplyScalar(r * 1.004), slot = []; for (let i = 0; i <= 24; i++) { const s = -1.02 + (i / 24) * 2.04; slot.push(on(Math.sin(s) * 0.92, -Math.cos(s) * 0.78 - 0.12, 0.42)); } // 下側の割れ目と、両端の丸い穴
    g.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(slot), 40, r * 0.04, 8, false), dk)); for (const p of [slot[0], slot[24]]) { const h = new T.Mesh(new T.SphereGeometry(r * 0.11, 18, 14), dk); h.position.copy(p).multiplyScalar(0.965); g.add(h); }
  }
  return G;
}

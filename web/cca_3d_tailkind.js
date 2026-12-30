// しっぽの形を作る(CCA 独自)。中心の線は「付け根の向き」と、3 か所の「曲がる場所・角度」から作る。
// 向きを少しずつ足しながら進む線なので、どんな角度にしても、折れずになめらかに曲がる。
const cl = (v, a, b) => Math.min(b, Math.max(a, v)), st = (x) => { x = cl(x, 0, 1); return x * x * (3 - 2 * x); }, D2 = Math.PI / 180;
// 長さ・太さの単位は身長の 0.13 倍。y0: 付け根の向き(度。0 で真後ろ、プラスで上)、b: 曲がる場所(0 付け根〜1 先)と角度(度。プラスで上へ巻く)
const K = {
  cat: { n: "猫", L: 3.9, y0: -42, b: [[0.26, 70], [0.56, 48], [0.86, -50]], r: (t) => 0.125 * (1 - 0.42 * t) * (t > 0.95 ? Math.sqrt(Math.max(0, 1 - ((t - 0.95) / 0.05) ** 2)) : 1), c: "#3b2a24" },
  fox: { n: "狐", L: 3.7, y0: -38, b: [[0.25, 34], [0.55, 40], [0.85, 24]], r: (t) => 0.09 + 0.29 * Math.pow(Math.sin(Math.PI * Math.pow(cl(t * 1.01, 0, 1), 1.25)), 0.9) * (1 - 0.15 * t), c: "#e08a3c", fur: { rows: 26, len: 0.42, w: 0.06, up: 0.1 }, tip: 0.74 },
  dog: { n: "犬", L: 2.85, y0: -8, b: [[0.22, 64], [0.54, 86], [0.86, 52]], r: (t) => 0.085 + 0.2 * Math.pow(Math.sin(Math.PI * Math.pow(Math.min(1, t * 1.02), 0.85)), 0.8) * (1 - 0.25 * t), c: "#b98a55", fur: { rows: 22, len: 0.32, w: 0.058, up: 0.1 }, belly: true },
  bunny: { n: "うさぎ", L: 0.62, y0: 22, b: [], r: (t) => 0.31 * Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)), c: "#f2f2f2", fur: { rows: 13, len: 0.16, w: 0.05, up: 0.09 }, ball: true },
  devil: { n: "悪魔", L: 3.9, y0: -52, b: [[0.28, 58], [0.6, 62], [0.88, -46]], r: (t) => 0.06 * (1 - 0.35 * t), c: "#2b1d2e", spade: true },
};
export const TAIL_KINDS = Object.entries(K).map(([k, v]) => [k, v.n]);
export const tailBends = (k) => !!K[k]?.b.length;
/** 設定の値。決めていない項目は、その種類の初めの形の値 */
export function tailVal(o, key) {
  const d = K[o?.k]; if (!d) return 0; if (o[key] != null && Number.isFinite(+o[key])) return +o[key];
  if (key === "y0") return d.y0; const m = /^([pa])([123])$/.exec(key); return m && d.b[m[2] - 1] ? d.b[m[2] - 1][m[1] === "p" ? 0 : 1] : 0;
}
export const tailColor = (o) => o?.c || K[o?.k]?.c || "#3b2a24";
export const tailTip = (o) => o?.c2 || (K[o?.k]?.tip ? "#fff8ec" : "");
// 中心の線: 道のりで等分した点・向き・横の向き
function line(T, o) {
  const N = 160, V = (x, y, z) => new T.Vector3(x, y, z), v = (k) => tailVal(o, k), L = K[o.k].L * (1 + cl(v("ln"), -0.8, 2)), P = [V(0, 0, 0)], G = [], X = [], w = 0.3;
  const dir = (t) => { let a = v("y0"), s = v("x0"); for (let i = 1; i <= 3; i++) { const f = st((t - cl(v("p" + i), 0, 1)) / w + 0.5); a += v("a" + i) * f; s += v("s" + i) * f; } a *= D2; s *= D2; return V(Math.sin(s) * Math.cos(a), Math.sin(a), -Math.cos(s) * Math.cos(a)).normalize(); };
  // 横へ曲げる分は、進む向きに合わせて回す(上へ巻いた所でも横へ曲がる)
  let x = V(1, 0, 0), q = new T.Quaternion(), g0 = dir(0); for (let i = 0; i <= N; i++) { const g = dir(i / N); q.setFromUnitVectors(g0, g); x = x.clone().applyQuaternion(q).addScaledVector(g, 0); x.addScaledVector(g, -x.dot(g)).normalize(); g0 = g; G.push(g); X.push(x); if (i) P.push(P[i - 1].clone().addScaledVector(G[i - 1], L / N / 2).addScaledVector(g, L / N / 2)); }
  const at = (t, a) => { const u = cl(t, 0, 1) * N, i = Math.min(N - 1, Math.floor(u)), f = u - i, g = G[i].clone().lerp(G[i + 1], f).normalize(), xx = X[i].clone().lerp(X[i + 1], f), up = V(0, 0, 0).crossVectors(xx, g).normalize(); xx.crossVectors(g, up); return { p: P[i].clone().lerp(P[i + 1], f), g, x: xx, up, n: up.clone().multiplyScalar(-Math.cos(a)).addScaledVector(xx, Math.sin(a)) }; }; // a = 0 が巻きの外側(下)
  return { L, at };
}
const TEX = new Map();
// 毛の絵(横 = まわりの角度、縦 = 根元から先)
function furTex(T, k, main, tip) {
  const key = [k, main, tip].join("|"); if (TEX.has(key)) return TEX.get(key);
  const d = K[k], c = new T.Color(main), dark = c.clone().multiplyScalar(0.72), pale = tip ? new T.Color(tip) : c.clone().lerp(new T.Color("#fff8ec"), 0.75), col = new T.Color(), cv = document.createElement("canvas"); cv.width = 256; cv.height = 512; const cx = cv.getContext("2d"), im = cx.createImageData(256, 512);
  let q0 = 5; const r0 = () => ((q0 = (q0 * 16807) % 2147483647) / 2147483647), J = Array.from({ length: 33 }, () => r0()); J[32] = J[0];
  const has = d.tip || tip, t1 = d.tip || 0.82;
  for (let x = 0; x < 256; x++) { const j = Math.floor(x / 8), f = (x % 8) / 8, z = (J[j] + (J[j + 1] - J[j]) * f - 0.5) * 0.09, o = Math.cos((x / 256) * Math.PI * 2);
    for (let y = 0; y < 512; y++) { const t = y / 511, w = has ? st((t - t1 - z) / 0.045) : d.belly ? st((o + 0.3 + 0.7 * st((t - 0.5) / 0.5) - 0.9 * (1 - st(t / 0.35))) / 1.1) : 0; col.copy(c).lerp(dark, d.belly || d.tip ? 0.45 * st(-o) : 0).lerp(pale, w).convertLinearToSRGB(); im.data.set([col.r * 255, col.g * 255, col.b * 255, 255], (y * 256 + x) * 4); } }
  cx.putImageData(im, 0, 0); cx.lineCap = "round";
  const lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b, hi = lum < 0.12 ? 0.07 : 0.14; // 毛のすじ
  for (let i = 0; i < 2200; i++) { const x = r0() * 256, y = r0() * 540 - 40, l = 26 + r0() * 46, w = (r0() - 0.5) * 14; cx.strokeStyle = r0() < 0.55 ? `rgba(60,45,40,${0.03 + r0() * 0.08})` : `rgba(255,252,246,${0.04 + r0() * hi})`; cx.lineWidth = 0.7 + r0() * 1.6; for (const ox of [0, x < 20 ? 256 : x > 236 ? -256 : null]) { if (ox === null) continue; cx.beginPath(); cx.moveTo(x + ox, y); cx.quadraticCurveTo(x + ox + w * 0.2, y + l * 0.6, x + ox + w, y + l); cx.stroke(); } }
  const t = new T.CanvasTexture(cv); t.wrapS = T.RepeatWrapping; t.flipY = false; t.colorSpace = T.SRGBColorSpace; t.name = "しっぽの毛"; TEX.set(key, t); if (TEX.size > 24) TEX.delete(TEX.keys().next().value); return t;
}
/** しっぽを作る。o: spec.tail、u: 長さの単位(m)、m: 元になる材質。付け根が原点、後ろが -z */
export function makeTail(T, o, u, m) {
  const d = K[o?.k]; if (!d) return null;
  const th = 1 + cl(tailVal(o, "th"), -0.8, 2), { L, at } = line(T, o), R = (t) => Math.max(0, d.r(t)) * th, V = () => new T.Vector3();
  const mt = m.clone(); mt.name = "しっぽ"; mt.color.set("#ffffff"); mt.userData.toonMap = true; mt.map = furTex(T, o.k, tailColor(o), tailTip(o));
  const B = { p: [], n: [], uv: [], i: [], u: [] }, add = (p, n, a, t) => { B.p.push(p.x * u, p.y * u, p.z * u); B.n.push(n.x, n.y, n.z); B.uv.push(a / (Math.PI * 2), t); B.u.push(cl(t, 0, 1)); return B.u.length - 1; };
  const NS = d.ball ? 24 : 84, NR = 28, e = 1e-3;
  for (let i = 0; i <= NS; i++) { const t = d.ball ? (1 - Math.cos((i / NS) * Math.PI)) / 2 : i / NS < 0.9 ? (i / NS) * 1.02 : 0.918 + (1 - 0.918) * Math.sin(((i / NS - 0.9) / 0.1) * Math.PI / 2), r = Math.max(R(t), 0.0015), k = (R(Math.min(1, t + e)) - R(Math.max(0, t - e))) / ((Math.min(1, t + e) - Math.max(0, t - e)) * L);
    for (let j = 0; j <= NR; j++) { const a = (j / NR) * Math.PI * 2, q = at(t, a); add(q.p.clone().addScaledVector(q.n, r), q.n.clone().addScaledVector(q.g, -cl(k, -6, 6)).normalize(), a, t); } }
  for (let i = 0; i < NS; i++) for (let j = 0; j < NR; j++) { const p = i * (NR + 1) + j, r = p + NR + 1; B.i.push(p, r, p + 1, p + 1, r, r + 1); }
  if (d.fur) { // 毛の束: 面から先のほうへ寝かせ、先だけ少し外へ立てる
    let sd = 11; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647), F = d.fur, W = Math.sqrt(th);
    const tuft = (t0, a, LL, w, up) => { const S = 6, row = [];
      for (let i = 0; i <= S; i++) { const f = i / S, tt = t0 + (LL * f) / L, q = at(Math.min(1, tt), a), over = Math.max(0, tt - 1) * L, p = q.p.clone().addScaledVector(q.g, over).addScaledVector(q.n, (over > 0 ? 0.02 : R(Math.min(1, tt)) * 0.97) + up * f * f + 0.012 * Math.sin(Math.PI * f)), ww = w * Math.pow(Math.sin(Math.PI * Math.min(1, 0.2 + f * 0.8)), 0.85) * (f === 1 ? 0 : 1), sf = V().crossVectors(q.g, q.n).normalize(), n = q.n, tu = Math.min(1, tt + 0.04 * f);
        row.push([add(p.clone().addScaledVector(sf, -ww), n.clone().addScaledVector(sf, -0.12).normalize(), a, tu), add(p.clone().addScaledVector(n, ww * 0.42), n.clone(), a, tu), add(p.clone().addScaledVector(sf, ww), n.clone().addScaledVector(sf, 0.12).normalize(), a, tu)]); }
      for (let i = 0; i < S; i++) for (let j = 0; j < 2; j++) { const [p, q2, r, s] = [row[i][j], row[i][j + 1], row[i + 1][j], row[i + 1][j + 1]]; B.i.push(p, q2, r, q2, s, r); } };
    for (let i = 0; i < F.rows; i++) { const t = d.ball ? 0.08 + (i / (F.rows - 1)) * 0.78 : 0.05 + (i / (F.rows - 1)) * 0.93, n = Math.max(6, Math.round((R(t) / W) * (d.ball ? 74 : 64))); for (let j = 0; j < n; j++) { const a = ((j + (i % 2) * 0.5 + (rnd() - 0.5) * 0.35) / n) * Math.PI * 2, o2 = d.ball ? 0.5 : Math.max(0, Math.cos(a)); tuft(t + (rnd() - 0.5) * 0.02, a, F.len * (0.8 + 0.4 * rnd()) * W * (d.ball ? 1 : 0.75 + 0.5 * R(t) / (0.28 * th)), F.w * (0.9 + 0.3 * rnd()) * W, F.up * (0.6 + 1.1 * o2 * (0.6 + 0.4 * rnd())) * W * Math.min(1, t * 3)); } }
  }
  if (d.spade) { // 先の、平たい矢じり
    const q = at(1, 0), S = 0.42 * Math.sqrt(th), out = [[0, 0], [0.16, -0.16], [0.4, -0.3], [0.5, -0.24], [0.42, 0.08], [0.2, 0.55], [0, 1]], pr = (x, y, z) => q.p.clone().addScaledVector(q.x, x * S).addScaledVector(q.g, y * S).addScaledVector(q.up, z * S), rim = [], M = 5;
    const C = new T.CatmullRomCurve3(out.map(([x, y]) => new T.Vector3(x, y, 0)), false, "centripetal").getPoints(28);
    for (const s of [1, -1]) for (const c of s > 0 ? C : [...C].reverse().slice(1, -1)) rim.push([c.x * s, c.y]);
    for (const s of [1, -1]) { let last = null; for (let k = 0; k <= M; k++) { const f = 1 - k / M, row = rim.map(([x, y]) => { const cy = 0.12, z = 0.11 * Math.sqrt(Math.max(0, 1 - f * f)) * s, n = q.up.clone().multiplyScalar(s).addScaledVector(q.x, x * f * 0.9).addScaledVector(q.g, (y - cy) * f * 0.5).normalize(); return add(pr(x * f, cy + (y - cy) * f, z), n, 0.5, 0.9); });
        if (last) for (let i = 0; i < row.length; i++) { const j = (i + 1) % row.length, [a, b, c, e2] = [last[i], last[j], row[i], row[j]]; if (s > 0) B.i.push(a, b, c, b, e2, c); else B.i.push(a, c, b, b, c, e2); } last = row; } }
    for (let i = B.u.length - rim.length * (M + 1) * 2; i < B.u.length; i++) B.u[i] = 1;
  }
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(B.p, 3)); g.setAttribute("normal", new T.Float32BufferAttribute(B.n, 3)); g.setAttribute("uv", new T.Float32BufferAttribute(B.uv, 2)); g.setIndex(B.i);
  const mesh = new T.Mesh(g, mt); // 体をよけるときに使う、中心の線と太さ(cca_3d_tail.js)
  if (!d.ball) Object.defineProperty(mesh.userData, "tailLine", { value: { c: (n) => Array.from({ length: n }, (_, i) => at(i / (n - 1), 0).p.multiplyScalar(u)), r: (n) => Array.from({ length: n }, (_, i) => Math.max(0.004, R(i / (n - 1)) * u)), u: B.u }, enumerable: false });
  return mesh;
}

// 花の形(髪飾り・花束・結び目の花で使う)
//  花びらは、付け根が細く、先のほうで一番広い 1 枚の薄い面。まん中に浅い折り目があり、少し受け皿のように立ち上がって、先はわずかに反る。
//  となりの花びらと少し重なるように、片側のふちを持ち上げる。まん中は、低く丸いしべの台と、そのまわりの細かい粒
//  向き: +z が花の正面。R は花の半径。返す値 { petal 花びら, vein 花びらの付け根の濃い所, core しべの台, bead しべの粒 }
export function flowerGeo(THREE, R, o = {}) {
  const n = o.n || 5, NU = o.lo ? 4 : 8, NV = o.lo ? 6 : 11, r0 = 0.07 * R, rnd = (q) => { const x = Math.sin(q * 91.7 + 13.3) * 43758.5; return x - Math.floor(x); };
  const wm = (o.w ?? 1.13) * 0.64 * Math.sin(Math.PI / n) * R, ss = (t) => t * t * (3 - 2 * t), half = (v) => (v > 0.6 ? wm * Math.sqrt(Math.max(0, 1 - ((v - 0.6) / 0.4) ** 2)) : wm * (0.2 + 0.8 * ss(v / 0.6))); // 付け根は細く、6 割の所で一番広く、先は丸い
  const at = (i, u, v, up = 0) => {
    const len = R * (1 + (rnd(i + 1) - 0.5) * 0.07), x = u * half(v), y = r0 + (len - r0) * v * (1 - 0.03 * u * u), z = R * (0.05 + 0.2 * v ** 1.25 - 0.26 * Math.max(0, v - 0.62) ** 1.5 + 0.075 * u * u * (0.35 + v) + 0.055 * u * Math.sin(Math.PI * v)) + up;
    const a = (i / n) * Math.PI * 2 + (rnd(i + 5) - 0.5) * 0.09 + (o.a || 0), c = Math.cos(a), s = Math.sin(a); return [x * c - y * s, x * s + y * c, z]; };
  const sheet = (fn, nu, nv) => { const p = [], uv = [], ix = []; for (let i = 0; i < n; i++) { const b = p.length / 3; for (let j = 0; j <= nv; j++) for (let k = 0; k <= nu; k++) { p.push(...fn(i, Math.sin((k / nu - 0.5) * Math.PI), 1 - (1 - j / nv) ** 1.7)); uv.push(k / nu, j / nv); } for (let j = 0; j < nv; j++) for (let k = 0; k < nu; k++) { const q = b + j * (nu + 1) + k, w = q + nu + 1; ix.push(q, q + 1, w, q + 1, w + 1, w); } }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); return g; };
  const petal = sheet((i, u, v) => at(i, u, v), NU, NV), vein = sheet((i, u, v) => { const t = 0.05 + 0.5 * v; return at(i, u * 0.36 * (1 - v) ** 0.9, t, 0.007 * R); }, 4, o.lo ? 3 : 6);
  const cr = (o.core ?? 0.19) * R, core = new THREE.SphereGeometry(cr, o.lo ? 10 : 18, o.lo ? 6 : 10); core.scale(1, 1, 0.5); core.translate(0, 0, 0.09 * R);
  const nb = o.lo ? 6 : 13, bp = [], bi = [], bn = []; for (let i = 0; i < nb; i++) { const s = new THREE.SphereGeometry(0.03 * R * (0.85 + rnd(i) * 0.4), 6, 5), a = (i / nb) * Math.PI * 2, q = cr * (1.02 + 0.16 * rnd(i + 9)), b = bp.length / 3; s.translate(Math.cos(a) * q, Math.sin(a) * q, R * (0.12 + 0.03 * rnd(i + 3))); bp.push(...s.attributes.position.array); bn.push(...s.attributes.normal.array); for (const x of s.index.array) bi.push(x + b); }
  const bead = new THREE.BufferGeometry(); bead.setAttribute("position", new THREE.Float32BufferAttribute(bp, 3)); bead.setAttribute("normal", new THREE.Float32BufferAttribute(bn, 3)); bead.setIndex(bi);
  return { petal, vein, core, bead };
}
// 花びらの付け根の色: 花びらの色を、少し濃く・あざやかに
export function veinColor(THREE, c) { const q = new THREE.Color(c), h = {}; q.getHSL(h); return h.s < 0.12 && h.l > 0.75 ? q.multiply(new THREE.Color(0.88, 0.9, 0.95)) : q.setHSL(h.h, Math.min(1, h.s * 1.05), h.l * 0.88); }
// 花 1 つ(部品の集まり)。m 花びらの材質、o.c2 しべの色
export function flowerObj(k, R, m, o = {}) {
  const T = k.THREE, F = flowerGeo(T, R, o), g = k.G(), c2 = o.c2 || "#f2c040", v = m.clone(); v.color = veinColor(T, m.color); v.name = "花びらの付け根"; m.side = v.side = T.DoubleSide;
  g.add(new T.Mesh(F.petal, m), new T.Mesh(F.vein, v), new T.Mesh(F.core, k.M(c2, "しべ")), new T.Mesh(F.bead, k.M("#" + new T.Color(c2).multiplyScalar(0.72).getHexString(), "しべの粒"))); return g;
}

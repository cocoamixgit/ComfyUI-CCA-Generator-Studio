// つば広帽子: 丸い山と、少し波打って垂れる広いつば。リボンの色は a.c2
export default () => ["sunhat", "head", "つば広帽子", "head", "#f6f3ec", (k, d, m, a) => {
  const T = k.THREE, g = k.G(), A = d.ha * 1.1, th = d.hb * 0.02;
  // 断面: [外への幅, 高さ](頭の幅・高さの倍率)。山の上から、つばの先まで
  const P = [[0, 0.98], [0.3, 0.97], [0.6, 0.91], [0.82, 0.78], [0.95, 0.55], [1.0, 0.28], [1.02, 0.08], [1.08, 0.02], [1.3, -0.02], [1.65, -0.07], [2.05, -0.15], [2.4, -0.27]], S = 72, pos = [], ix = [], n = P.length;
  for (const side of [0, 1]) for (let j = 0; j < n; j++) for (let i = 0; i <= S; i++) {
    const t = (i / S) * Math.PI * 2, [r, y] = P[j], w = Math.max(0, (r - 1.1) / 1.3), wave = w * w * (0.09 * Math.sin(t * 5 + 0.6) + 0.05 * Math.sin(t * 3)), in0 = side ? th : 0;
    pos.push(Math.sin(t) * (r * A - (r < 1.05 ? in0 : 0)), y * d.hb * 0.86 + wave * d.hb - in0, Math.cos(t) * (r * (r < 1.05 ? d.hd * 1.1 : d.hd * 1.1 + (r - 1.05) * (A - d.hd * 1.1) / 1.35) - (r < 1.05 ? in0 : 0)));
  }
  const at = (s, j, i) => s * n * (S + 1) + j * (S + 1) + i, quad = (a1, b1, c1, d1, f) => (f ? ix.push(a1, c1, b1, b1, c1, d1) : ix.push(a1, b1, c1, b1, d1, c1));
  for (const s of [0, 1]) for (let j = 0; j + 1 < n; j++) for (let i = 0; i < S; i++) quad(at(s, j, i), at(s, j, i + 1), at(s, j + 1, i), at(s, j + 1, i + 1), s === 0);
  for (let i = 0; i < S; i++) quad(at(0, n - 1, i), at(0, n - 1, i + 1), at(1, n - 1, i), at(1, n - 1, i + 1), true);
  const q = new T.BufferGeometry(); q.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); q.setIndex(ix); q.computeVertexNormals(); g.add(k.mesh(q, m));
  const rb = new T.CylinderGeometry(1.012, 1.035, 0.2, 64, 1, true); const R = k.mesh(rb, k.M(a?.c2 || "#4a4344", "リボン")); R.scale.set(A, d.hb * 0.86, d.hd * 1.1); R.position.y = d.hb * 0.16; g.add(R);
  g.position.set(d.hc[0], d.hc[1] + d.hb * 0.34, d.hc[2] - d.hd * 0.06); g.rotation.x = -0.2; return g;
}];

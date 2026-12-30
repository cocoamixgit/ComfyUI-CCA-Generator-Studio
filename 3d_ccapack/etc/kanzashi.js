// かんざし: 花びら 8 枚を 2 段に重ねた花と、下がり(玉の飾り)。棒は花のうらから髪の中へ刺す(形は cca_3d_flower.js)
export default ({ onHead, flowerObj }) => ["kanzashi", "head", "かんざし", "head", "#c0392b", (k, d, m, a) => {
  const h = d.hb, gold = k.M("#e6c34d", "金具", { m: 0.7, r: 0.35 }), bead = k.M("#f6f6f6", "玉", { r: 0.3 }), R = h * 0.115, L = h * 0.62, A = 1.2, t = 0.42;
  const s = [Math.sin(A) * Math.cos(t), -Math.cos(A) * Math.cos(t), -Math.sin(t)], stick = k.C(h * 0.012, h * 0.008, L, gold, 0, 0, 0, 10), T = k.THREE; stick.position.set(s[0] * L * 0.5, s[1] * L * 0.5, s[2] * L * 0.5); stick.quaternion.setFromUnitVectors(new T.Vector3(0, -1, 0), new T.Vector3(...s)); stick.userData.pierce = true;
  const inner = flowerObj(k, R * 0.62, k.M("#fff1f1", "花びら(内)"), { n: 8, w: 1.05, core: 0.24, a: Math.PI / 8, c2: "#e6c34d" }), outer = flowerObj(k, R, m, { n: 8, w: 1.05, core: 0.1 }); inner.position.z = R * 0.09;
  const g = k.G(stick, outer, inner);
  for (let c = -1; c <= 1; c++) {
    const x0 = c * h * 0.03, y0 = -R * 0.8, n = 5 + (c === 0 ? 1 : 0);
    for (let i = 0; i < n; i++) g.add(k.S(h * 0.007, i % 2 ? bead : gold, x0, y0 - i * h * 0.026, h * 0.008, 1, 1, 1, 10));
    g.add(k.C(h * 0.016, h * 0.016, h * 0.003, gold, x0, y0 - n * h * 0.026 - h * 0.008, h * 0.008, 16, Math.PI / 2));
  }
  return onHead(k, d, g, a?.az ?? 125, a?.el ?? 38);
}];

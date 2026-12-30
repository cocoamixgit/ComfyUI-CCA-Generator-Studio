// 制帽: ふくらんだ山、帯、黒いつば、金の線と徽章。帯の色は a.c2
export default () => ["stationcap", "head", "制帽", "head", "#b0202a", (k, d, m, a) => {
  const T = k.THREE, g = k.G(), A = d.ha * 1.1, D = d.hd * 1.1, H = d.hb, lathe = (P, mt, seg = 64) => { const c = k.mesh(new T.LatheGeometry(P.map(([x, y]) => new T.Vector2(x, y)), seg), mt); c.scale.set(A, H, D); return c; };
  // 山は前が高く、後ろへ下がる
  const top = lathe([[1.0, 0.18], [1.08, 0.24], [1.24, 0.36], [1.34, 0.48], [1.34, 0.56], [1.22, 0.64], [0.95, 0.7], [0.5, 0.72], [0.001, 0.72]], m), p = top.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y > 0.3) p.setY(i, y + (y - 0.3) * 0.45 * p.getZ(i)); } top.geometry.computeVertexNormals(); g.add(top);
  g.add(lathe([[0.99, -0.06], [1.02, -0.05], [1.02, 0.19], [1.0, 0.2]], a?.c2 ? k.M(a.c2, "帯") : m)); const gold = k.M("#d9b24c", "線", { m: 0.5, r: 0.4 }), wh = k.M("#f2efe8", "白い線");
  for (const [y, h, mt] of [[-0.03, 0.03, gold], [0.05, 0.055, wh], [0.135, 0.03, gold]]) g.add(lathe([[1.022, y], [1.036, y + h * 0.2], [1.036, y + h * 0.8], [1.022, y + h]], mt));
  // つば: 前だけの、下へ丸く垂れる板
  const S = 40, R = 8, pos = [], ix = []; for (const s of [0, 1]) for (let j = 0; j <= R; j++) for (let i = 0; i <= S; i++) { const t = (i / S - 0.5) * 2, an = t * 1.22, w = Math.sqrt(Math.max(0, 1 - Math.abs(t) ** 2.4)), r = 1.01 + (j / R) * 0.56 * w, q = j / R; pos.push(Math.sin(an) * r * A, -0.05 * H - q * w * 0.2 * H - q * q * w * 0.07 * H - s * 0.018 * H, Math.cos(an) * r * D); }
  const at = (s, j, i) => s * (R + 1) * (S + 1) + j * (S + 1) + i; for (const s of [0, 1]) for (let j = 0; j < R; j++) for (let i = 0; i < S; i++) { const a1 = at(s, j, i), b1 = at(s, j, i + 1), c1 = at(s, j + 1, i), d1 = at(s, j + 1, i + 1); s ? ix.push(a1, b1, c1, b1, d1, c1) : ix.push(a1, c1, b1, b1, c1, d1); } for (let i = 0; i < S; i++) ix.push(at(0, R, i), at(1, R, i), at(0, R, i + 1), at(0, R, i + 1), at(1, R, i), at(1, R, i + 1));
  const v = new T.BufferGeometry(); v.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); v.setIndex(ix); v.computeVertexNormals(); g.add(k.mesh(v, k.M("#17161b", "帽子のつば", { r: 0.25 })));
  const bd = k.S(H * 0.17, k.M("#e8e6ea", "徽章", { m: 0.4, r: 0.4 }), 0, H * 0.42, D * 1.33, 0.85, 1, 0.22); bd.rotation.x = 0.35; g.add(bd);
  g.position.set(d.hc[0], d.hc[1] + H * 0.36, d.hc[2] - D * 0.04); g.rotation.x = -0.16; return g;
}];

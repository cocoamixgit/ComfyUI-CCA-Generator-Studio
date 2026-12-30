// a.up: 両方の耳を立てる(素材は片方が垂れているので、立っているほうの耳を左右の両方に付ける)
const both = (cut, k, d, a) => {
  const one = cut(k, d, a?.c || null, "vrm/goki4.vrm", /^J_Opt_L_RabbitEar/), g = k.G(); if (!one) return null; if (!one.children.length) return one;
  const T = k.THREE, b = new T.Box3().setFromObject(one), sg = b.min.x + b.max.x < 0 ? -1 : 1;
  for (const s of [1, -1]) for (const n of one.children) {
    const q = n.geometry.clone(), p = q.attributes.position, nr = q.attributes.normal;
    if (sg !== s) { for (let i = 0; i < p.count; i++) { p.setX(i, -p.getX(i)); if (nr) nr.setX(i, -nr.getX(i)); } for (let i = 0; i < p.count; i += 3) for (const at of Object.values(q.attributes)) for (let c = 0; c < at.itemSize; c++) { const v = at.getComponent(i + 1, c); at.setComponent(i + 1, c, at.getComponent(i + 2, c)); at.setComponent(i + 2, c, v); } }
    g.add(new T.Mesh(q, n.material));
  }
  return g;
};
export default ({ vrmBoneCut }) => ["bunnyears", "head", "うさ耳", "head", "#f2f2f2", (k, d, m, a) => (a?.up && !a.fold && both(vrmBoneCut, k, d, a)) || (!a?.fold && vrmBoneCut(k, d, a?.c || null, "vrm/goki4.vrm", /^J_Opt_[LR]_RabbitEar/)) || k.G(...[-1, 1].map((s) => {
  const r = d.hb * 0.13, b = d.hp(s * 32, 62, 0.97), tilt = -s * 0.15, E = k.G();
  E.position.set(b[0], b[1], b[2]); E.rotation.z = tilt;
  if (a?.fold && s < 0) {
    E.add(k.S(r, m, 0, r * 2.1, 0, 1, 2.3, 0.4));
    const P = k.G(); P.position.set(0, r * 4.2, 0); P.rotation.x = 1.9; P.rotation.z = s * 0.25;
    P.add(k.S(r, m, 0, r * 2.0, 0, 1, 2.2, 0.4), k.S(r * 0.42, m, 0, 0, 0, 1, 1, 0.9));
    E.add(P);
  } else E.add(k.S(r, m, 0, r * 4.2, 0, 1, 4.5, 0.4));
  return E;
}))];

// 垂れうさ耳: うさ耳の、垂れている方の耳を左右の両方に付ける。太さは a.sw、長さは a.sh と同じ扱い
export default ({ vrmBoneCut }) => ["lopears", "head", "垂れうさ耳", "head", "#f2f2f2", (k, d, m, a) => {
  const one = vrmBoneCut(k, d, a?.c || null, "vrm/goki4.vrm", /^J_Opt_R_RabbitEar/), g = k.G(); if (!one) return g; if (!one.children.length) return one;
  const T = k.THREE, b = new T.Box3().setFromObject(one), left = b.min.x + b.max.x < 0, sg = left ? -1 : 1;
  for (const s of [1, -1]) for (const n of one.children) {
    const q = n.geometry.clone(), p = q.attributes.position, nr = q.attributes.normal; if (sg !== s) { for (let i = 0; i < p.count; i++) { p.setX(i, -p.getX(i)); if (nr) nr.setX(i, -nr.getX(i)); } for (let i = 0; i < p.count; i += 3) for (const at of Object.values(q.attributes)) for (let c = 0; c < at.itemSize; c++) { const v = at.getComponent(i + 1, c); at.setComponent(i + 1, c, at.getComponent(i + 2, c)); at.setComponent(i + 2, c, v); } }
    g.add(new T.Mesh(q, n.material));
  }
  return g;
}];

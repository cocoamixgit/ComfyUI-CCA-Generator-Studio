// ニット帽(編み目): 追加データの 3D モデル(3d_ccapack/other/knit_beanie.glb)を頭の大きさに合わせてかぶせる
// 追加データが無いときは、ふつうのニット帽の形で出す。色は白で元の色のまま
export default (H) => ["knitbeanie", "head", "ニット帽(編み目)", "head", "#ffffff", (k, d, m) => {
  const g = k.G(), T = k.THREE, src = H.otherGlb("knit_beanie");
  g.position.set(...d.hc); g.rotation.x = -0.15;
  if (src === null) return g;
  if (!src) { const c = k.mesh(new T.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.55), m); c.scale.set(d.ha * 1.14, d.hb * 1.12, d.hd * 1.14); g.add(c, k.S(d.hb * 0.15, m, 0, d.hb * 1.12, 0)); return g; }
  const o = H.LD.SU.clone(src), b = new T.Box3().setFromObject(o), sz = b.getSize(new T.Vector3()), s = (Math.max(d.ha, d.hd) * 2.28) / (Math.max(sz.x, sz.z) || 1);
  o.scale.setScalar(s);
  o.position.set(-(b.min.x + b.max.x) / 2 * s, -b.min.y * s - d.hb * 0.17, -(b.min.z + b.max.z) / 2 * s);
  o.traverse((n) => { if (!n.isMesh) return; n.frustumCulled = false; n.material = Array.isArray(n.material) ? n.material.map((x) => { const y = x.clone(); y.color?.multiply(m.color); return y; }) : (() => { const y = n.material.clone(); y.color?.multiply(m.color); return y; })(); });
  g.add(o); return g;
}];

// うさぎのしっぽ: 丸くふわふわの短いしっぽ。付け根を腰の後ろに置く
export default ({ vrmBoneCut }) => ["bunnytail", "body", "うさぎのしっぽ", "hips", "#f2f2f2", (k, d, m, a) => {
  const g = vrmBoneCut(k, d, a?.c || "#f8f8f8", "vrm/sample1.vrm", { mat: /RabbitTail/, front: true, tint: true, org: (T, B) => (B.find((b) => /^J_Opt_C_RabbitTail1/.test(b.name)) || B[0]).getWorldPosition(new T.Vector3()) });
  const S = (d.H || 1.62) * 0.13 * ((d.hh || 0) > (d.H || 1.62) * 0.4 ? 1.7 : 1); /* 頭の大きいちびは、しっぽも大きめ */ if (!g) return k.S(S * 0.28, m, 0, 0, -S * 0.25);
  // 体に合う大きさにして、丸の前の端を 0(付け根)に置く
  const b = new k.THREE.Box3().setFromObject(g); if (b.isEmpty()) return k.G(g); const f = (S * 0.57) / (b.max.x - b.min.x);
  g.scale.setScalar(f); g.position.set((-(b.min.x + b.max.x) / 2) * f, (-(b.min.y + b.max.y) / 2) * f + S * 0.12, -b.max.z * f); return k.G(g);
}];

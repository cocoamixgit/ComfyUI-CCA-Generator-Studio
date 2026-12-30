export default (H) => {
  const { plushDoll } = H;
  return ["plush", "hand", "ちび人形", "chest", "#b08a6a", (k, d) => { const g = k.G(), sc = plushDoll(); if (!sc) return g;
    const T = k.THREE, c = H.LD.SU.clone(sc);
    // 腕を下ろす(T ポーズのままだと横に広がる)
    // ちびの 1 つのファイルには髪型・耳・口などの差し替え部品が全部入っているので、いつもの見た目(長い髪・猫耳・ドレス)の部品だけを出す
    const KEEP = /^(body|hair|hairback|catear|tail|dress|dressprint|ribbon|skirtribbon|headribbon|shoes|shoeribbon|tights|handl|handr|eyehighlight|eyeiris|eyelid|eyepupil|faceeyelash|faceeyeline|facemouth)$/;
    c.traverse((n) => { if (!n.isMesh) return; const nm = (n.name && !/^(Mesh|Node)?_?\d*$/.test(n.name) ? n.name : n.parent?.name || "").toLowerCase().replace(/_\d+$/, ""); if (!KEEP.test(nm)) n.visible = false; });
    c.traverse((n) => { if (n.isMesh) n.frustumCulled = false; if (n.name === "leftUpperArm") n.rotation.z = -1.25; if (n.name === "rightUpperArm") n.rotation.z = 1.25; });
    c.updateMatrixWorld(true);
    const b = new T.Box3(); c.traverse((n) => { if (n.isMesh && !/hair/i.test(n.name)) b.expandByObject(n); }); if (b.isEmpty()) b.setFromObject(c);
    const hh = b.max.y - b.min.y || 1, s = (d.H || 1.6) * 0.17 / hh;
    // 抱く人の方を向かせる(元のモデルは前が +Z なので、180 度回す)
    c.rotation.y = Math.PI; c.scale.setScalar(s);
    c.position.set((b.min.x + b.max.x) / 2 * s, d.chest * 0.1 - b.min.y * s - (d.H || 1.6) * 0.06, d.chD + (d.H || 1.6) * 0.022 + (b.min.z + b.max.z) / 2 * s);
    g.add(c); return g; }];
};

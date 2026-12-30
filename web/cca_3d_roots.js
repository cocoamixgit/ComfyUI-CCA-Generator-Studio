// 頭頂のすき間ふさぎ: 毛束が頭の表面へ出てくる場所を、つむじの 1 点に集める。
// 太さと長さの作りは変えず、根元の近くの位置だけを寄せる。作り直すときは rootsBack で元に戻す。
export function rootsBack(M) {
  for (const g of M?.rootG || []) {
    const u = g.userData, a = g.attributes.position, S = u.rootSrc;
    if (S && a && a.version === S.ver) { const bob = u.bobVer === a.version; a.array.set(S.arr); a.needsUpdate = true; if (bob) u.bobVer = a.version; }
    delete u.rootSrc;
  }
  if (M) M.rootG = [];
}
export function closeRoots(M) {
  if (!/^cca_std/.test(M.key || "")) return 0;
  // 軽量版は、毛束がもともとつむじまで届いている。1 点に集めると、根元が頭の上へ細く飛び出す
  if (M.key === "cca_std_lite") return 0;
  const list = [...M.C.meshes.filter((m, i) => /_HAIR/.test(M.T.meshPart[i] || "")), ...(M.hairX?.userData.C2?.meshes || []).filter((m) => m.userData.part === "hair")];
  const L = [], done = new Set();
  for (const m of list) {
    const g = m.geometry, P = g.attributes.position, U = g.attributes.uv; if (!P || !U || done.has(g) || !m.visible || /^(Bangs_|Sideburns_)/.test(m.name)) continue; done.add(g);
    const R = new Map(); for (let k = 0; k < P.count; k++) { const v = Math.round(U.getY(k) * 1e4); (R.get(v) || R.set(v, []).get(v)).push(k); }
    const rows = [...R.keys()].sort((a, b) => a - b).map((k) => R.get(k)); if (rows.length < 20) continue;
    const c = rows.map((r) => [0, 1, 2].map((q) => r.reduce((s, k) => s + P.getComponent(k, q), 0) / r.length));
    const arc = [0]; for (let j = 1; j < c.length; j++) arc.push(arc[j - 1] + Math.hypot(c[j][0] - c[j - 1][0], c[j][1] - c[j - 1][1], c[j][2] - c[j - 1][2]));
    L.push({ g, P, rows, c, arc });
  }
  if (!L.length) return 0;
  // 0 段目は頭の中に隠れた根元。毛束が頭の表面へ出るのは 1 段目
  const top = Math.max(...L.map((s) => s.c[1][1])), T = L.filter((s) => s.c[1][1] >= top - 0.035);
  const at = [T.reduce((a, s) => a + s.c[1][0], 0) / T.length, top, T.reduce((a, s) => a + s.c[1][2], 0) / T.length];
  M.rootG = [];
  const mix = (a, b, t) => a.map((v, q) => v + (b[q] - v) * t);
  for (const { g, P, rows, c, arc } of T) {
    // 1〜K 段目を「つむじ → 元の出口 → 元の通り道」に並べ直す。K 段目から先と、元に通っていた所はそのまま
    let K = arc.findIndex((s) => s - arc[1] > 0.05); if (K < 3) continue;
    const mid = mix(at, c[1], 0.5); mid[1] += Math.hypot(at[0] - c[1][0], at[2] - c[1][2]) * 0.15; // 頭の丸みに沿わせる
    const way = [at, mid, ...c.slice(1, K + 1)], len = [0];
    for (let i = 1; i < way.length; i++) len.push(len[i - 1] + Math.hypot(...way[i].map((v, q) => v - way[i - 1][q])));
    const arr = P.array.slice(), off = rows.slice(0, K + 1).map((r, j) => r.map((i) => [0, 1, 2].map((q) => P.getComponent(i, q) - c[j][q])));
    for (let j = 1; j < K; j++) {
      const x = (len[len.length - 1] * (j - 1)) / (K - 1); let e = 1; while (e < way.length - 1 && len[e] < x) e++;
      const n = mix(way[e - 1], way[e], (x - len[e - 1]) / Math.max(1e-9, len[e] - len[e - 1]));
      rows[j].forEach((i, k) => { const o = off[j][k] || [0, 0, 0]; P.setXYZ(i, n[0] + o[0], n[1] + o[1], n[2] + o[2]); });
    }
    for (const i of rows[0]) for (let q = 0; q < 3; q++) P.setComponent(i, q, P.getComponent(i, q) + at[q] - c[1][q]); // 頭の中の根元も中心の下へ
    P.needsUpdate = true;
    if (g.userData.bobVer === P.version - 1) g.userData.bobVer = P.version;
    g.userData.rootSrc = { arr, ver: P.version }; M.rootG.push(g);
  }
  return M.rootG.length;
}

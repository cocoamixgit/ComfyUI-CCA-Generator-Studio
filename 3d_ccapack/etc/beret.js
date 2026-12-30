// ベレー帽: かぶり口の帯が頭に沿い、その上に、頭の丸みに合わせてふっくらした布が乗る。布は帯の外へ少し張り出し、片側と後ろへ、やわらかく垂れる
//  帯の色は a.c2。a.tl は後ろへ倒してかぶる角度(度)。頭の中心を軸に倒すので、倒しても頭から離れない
//  寸法は、頭(髪も入れた丸み)を半径 1 の球とした割合
export default () => ["beret", "head", "ベレー帽", "head", "#b3343f", (k, d, m, a) => {
  const T = k.THREE, g = k.G(), A = d.ha * 1.04, D = d.hd * 1.06, H = d.hb * 1.02, NU = 96;
  // 布の縦の線 [横, 高さ]: 帯のすぐ上 → 外へ張り出す → 上へ回り込む → 頭の丸みに沿って、てっぺんへ
  const P = [[0.905, 0.44], [0.95, 0.445], [1.04, 0.47], [1.13, 0.53], [1.18, 0.62], [1.165, 0.72], [1.09, 0.82], [0.95, 0.91], [0.75, 0.99], [0.5, 1.05], [0.25, 1.08], [0.001, 1.09]].map(([x, y]) => new T.Vector2(x, y)), c = new T.SplineCurve(P).getPoints(44), N = c.length;
  const pos = [], uv = [], ix = []; for (let j = 0; j < N; j++) for (let i = 0; i <= NU; i++) {
    const t = (i / NU) * Math.PI * 2, r0 = c[j].x, y0 = c[j].y, f = j / (N - 1), out = Math.max(0, Math.min(1, (r0 - 0.92) / 0.24)), sx = Math.sin(t), sz = Math.cos(t), dr = 0.75 * sx - 0.66 * sz /* 垂れる側: 横と後ろ */;
    // 垂れる側は張り出しが大きく低い。反対側は、頭へ寄せて少し立てる。帯の近くには、布を寄せたゆるいしわ
    let r = r0 + out * (0.085 * dr) + out * 0.014 * Math.sin(t * 7 + 0.6) * (1 - f), y = y0 - out * 0.13 * Math.max(-0.45, dr) + 0.02 * Math.sin(t * 3 + 1) * Math.sin(Math.PI * Math.min(1, f * 1.3)) + 0.012 * Math.sin(t * 5 - 0.8) * out;
    // 頭の丸みより内側へは入れない
    const l = Math.hypot(r, y), lm = 1.045; if (f > 0.12 && l < lm) { r *= lm / l; y *= lm / l; }
    pos.push(r * sx * A, y * H, r * sz * D); uv.push(i / NU, f); if (j < N - 1 && i < NU) { const q = j * (NU + 1) + i, w = q + NU + 1; ix.push(q, q + 1, w, q + 1, w + 1, w); } }
  const b = new T.BufferGeometry(); b.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); b.setAttribute("uv", new T.Float32BufferAttribute(uv, 2)); b.setIndex(ix); b.computeVertexNormals();
  { const n = b.attributes.normal; for (let j = 0; j < N; j++) { const p = j * (NU + 1), q = p + NU, s = [0, 1, 2].map((e) => n.getComponent(p, e) + n.getComponent(q, e)), l = Math.hypot(...s) || 1; for (const o of [p, q]) n.setXYZ(o, s[0] / l, s[1] / l, s[2] / l); } }
  m.side = T.DoubleSide; g.add(new T.Mesh(b, m));
  // かぶり口の帯
  const e = new T.Mesh(new T.LatheGeometry([[0.95, 0.33], [0.975, 0.345], [0.97, 0.4], [0.945, 0.465], [0.905, 0.475]].map(([x, y]) => new T.Vector2(x, y)), NU), k.M(a?.c2 || "#2b2a33", "帯")); e.scale.set(A, H, D); e.material.side = T.DoubleSide; g.add(e);
  g.add(k.C(H * 0.018, H * 0.024, H * 0.09, m, 0, H * 1.12, 0, 12));
  g.position.set(...d.hc); g.rotation.set(-0.26 - ((+a?.tl || 0) * Math.PI) / 180, 0, a?.tl ? 0 : -0.16); return g;
}];

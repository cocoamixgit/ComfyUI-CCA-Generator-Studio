// 犬のしっぽ: 付け根から上へ立ち、背中のほうへくるんと巻く、毛の多いしっぽ(柴犬・秋田犬の巻き尾)。
// 芯の管の上に、毛の束を根元から先へ重ねる。巻きの外側(裏)の毛は明るい色
export default () => ["dogtail", "body", "犬のしっぽ", "hips", "#b98a55", (k, d, m) => {
  const T = k.THREE, u = (d.H || 1.62) * 0.13, V = (x, y, z) => new T.Vector3(x, y, z);
  const c = new T.CatmullRomCurve3([[0, 0, 0], [0, 0.04, -0.32], [0, 0.22, -0.6], [0, 0.56, -0.75], [0, 0.92, -0.63], [0, 1.06, -0.36], [0.03, 0.9, -0.14], [0.06, 0.72, -0.22]].map((p) => V(...p)), false, "centripetal");
  const mt = m.clone(); mt.name = "しっぽ"; mt.color.set("#ffffff"); mt.userData.toonMap = true;
  const main = m.color.clone(), dark = main.clone().multiplyScalar(0.72), pale = main.clone().lerp(new T.Color("#fff8ec"), 0.75), col = new T.Color(), st = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
  // 太さ: 付け根は細く、まん中がいちばん太く、先へ細くなる
  const R = (t) => 0.085 + 0.2 * Math.sin(Math.PI * Math.pow(Math.min(1, t * 1.02), 0.85)) ** 0.8 * (1 - 0.25 * t);
  const X = V(1, 0, 0), at = (t, a) => { const p = c.getPointAt(t), g = c.getTangentAt(t), o = V().crossVectors(g, X).normalize(), n = o.multiplyScalar(-Math.cos(a)).addScaledVector(X, Math.sin(a)); return { p, g, n }; };
  // 巻きの外側が a = 0 になるように、向きを確かめる
  const s0 = (() => { const q = at(0.5, 0), cc = V(0, 0.56, -0.4); return q.n.dot(q.p.clone().sub(cc)) > 0 ? 0 : Math.PI; })();
  const B = { p: [], n: [], uv: [], i: [] };
  const add = (p, n, a, t) => { B.p.push(p.x * u, p.y * u, p.z * u); B.n.push(n.x, n.y, n.z); B.uv.push(a / (Math.PI * 2), t); return B.p.length / 3 - 1; };
  // 色の絵(横 = まわりの角度、縦 = 根元から先): 巻きの内側は濃く、外側(裏)と先へ向かって明るい色へなめらかに変わる。その上に短い毛の絵を重ねる
  const cv = document.createElement("canvas"); cv.width = 256; cv.height = 512; const cx = cv.getContext("2d"), im = cx.createImageData(256, 512);
  for (let y = 0; y < 512; y++) for (let x = 0; x < 256; x++) { const o = Math.cos((x / 256) * Math.PI * 2), t = y / 511, w = st((o + 0.3 + 0.7 * st((t - 0.5) / 0.5) - 0.9 * (1 - st(t / 0.35))) / 1.1); col.copy(main).lerp(dark, 0.6 * st(-o)).lerp(pale, w).convertLinearToSRGB(); im.data.set([col.r * 255, col.g * 255, col.b * 255, 255], (y * 256 + x) * 4); }
  cx.putImageData(im, 0, 0);
  // 根元から先へ流れる毛のすじ
  let q0 = 5; const r0 = () => ((q0 = (q0 * 16807) % 2147483647) / 2147483647); cx.lineCap = "round";
  for (let i = 0; i < 2600; i++) { const x = r0() * 256, y = r0() * 540 - 40, l = 26 + r0() * 46, w = (r0() - 0.5) * 14; cx.strokeStyle = r0() < 0.55 ? `rgba(70,45,25,${0.04 + r0() * 0.1})` : `rgba(255,252,244,${0.06 + r0() * 0.16})`; cx.lineWidth = 0.7 + r0() * 1.6; for (const ox of [0, x < 20 ? 256 : x > 236 ? -256 : null]) { if (ox === null) continue; cx.beginPath(); cx.moveTo(x + ox, y); cx.quadraticCurveTo(x + ox + w * 0.2, y + l * 0.6, x + ox + w, y + l); cx.stroke(); } }
  mt.map = new T.CanvasTexture(cv); mt.map.wrapS = T.RepeatWrapping; mt.map.flipY = false; mt.map.needsUpdate = true; mt.map.colorSpace = T.SRGBColorSpace; mt.map.name = "しっぽの毛";
  // 芯
  const NS = 48, NR = 28;
  for (let i = 0; i <= NS; i++) for (let j = 0; j <= NR; j++) { const t = i / NS, a = (j / NR) * Math.PI * 2, q = at(t, a + s0), r = i === NS ? 0.004 : R(t); add(q.p.clone().addScaledVector(q.n, r), q.n, a, t); }
  for (let i = 0; i < NS; i++) for (let j = 0; j < NR; j++) { const p = i * (NR + 1) + j, r = p + NR + 1; B.i.push(p, r, p + 1, p + 1, r, r + 1); }
  // 毛の束: 芯の面から先のほうへ寝かせ、先だけ少し外へ立てる
  let sd = 11; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  const tuft = (t0, a, L, w, up) => {
    const S = 7, row = [];
    for (let i = 0; i <= S; i++) {
      const f = i / S, tt = t0 + (L * f) / c.getLength(), e = at(Math.min(1, tt), a + s0), over = Math.max(0, tt - 1) * c.getLength();
      const p = e.p.clone().addScaledVector(e.g, over).addScaledVector(e.n, (over > 0 ? 0.02 : R(Math.min(1, tt)) * 0.97) + up * f * f + 0.012 * Math.sin(Math.PI * f)), ww = w * Math.pow(Math.sin(Math.PI * Math.min(1, 0.2 + f * 0.8)), 0.85) * (f === 1 ? 0 : 1), hh = ww * 0.42;
      const sf = V().crossVectors(e.g, e.n).normalize(), n = e.n;
      row.push([add(p.clone().addScaledVector(sf, -ww), n.clone().addScaledVector(sf, -0.12).normalize(), a, Math.min(1, tt + 0.04 * f)), add(p.clone().addScaledVector(n, hh), n.clone(), a, Math.min(1, tt + 0.04 * f)), add(p.clone().addScaledVector(sf, ww), n.clone().addScaledVector(sf, 0.12).normalize(), a, Math.min(1, tt + 0.04 * f))]);
    }
    for (let i = 0; i < S; i++) for (let j = 0; j < 2; j++) { const [p, q2, r, s] = [row[i][j], row[i][j + 1], row[i + 1][j], row[i + 1][j + 1]]; B.i.push(p, q2, r, q2, s, r); }
  };
  const NT = 22; for (let i = 0; i < NT; i++) { const t = 0.05 + (i / (NT - 1)) * 0.93, n = Math.max(6, Math.round(R(t) * 64)); for (let j = 0; j < n; j++) { const a = ((j + (i % 2) * 0.5 + (rnd() - 0.5) * 0.35) / n) * Math.PI * 2, o = Math.max(0, Math.cos(a)); tuft(t + (rnd() - 0.5) * 0.02, a, (0.26 + 0.12 * rnd()) * (0.75 + 0.5 * R(t) / 0.28) + 0.06 * o, 0.05 + 0.018 * rnd(), 0.07 + 0.12 * o * (0.6 + 0.4 * rnd()) * Math.min(1, t * 3)); } }
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(B.p, 3)); g.setAttribute("normal", new T.Float32BufferAttribute(B.n, 3)); g.setAttribute("uv", new T.Float32BufferAttribute(B.uv, 2)); g.setIndex(B.i);
  return k.G(new T.Mesh(g, mt));
}];

export default ({ bowShape }) => ["hairdeco", "drawn", "髪の飾り", "head", "#c0392b", (k, d, m, a) => { const T = k.THREE, r = +a.z || 0.012, sh = +a.sh || 1; let o;
    const ext = (pts) => { const S = new T.Shape(pts.map(([x, y]) => new T.Vector2(x * r, y * r))); const g = new T.ExtrudeGeometry(S, { depth: r * 0.35, bevelEnabled: true, bevelThickness: r * 0.12, bevelSize: r * 0.1, bevelSegments: 2 }); g.center(); return new T.Mesh(g, m); };
    if (sh === 1) o = bowShape(k, m, r * 1.6);
    else if (sh === 2) o = new T.Mesh(new T.SphereGeometry(r * 0.8, 20, 14), m);
    else if (sh === 3) o = ext(Array.from({ length: 10 }, (_, i) => { const t = (i / 10) * Math.PI * 2 + Math.PI / 2, rr = i % 2 ? 0.45 : 1; return [Math.cos(t) * rr, Math.sin(t) * rr]; }));
    else if (sh === 4) o = ext(Array.from({ length: 40 }, (_, i) => { const t = (i / 40) * Math.PI * 2; return [0.06 * (16 * Math.sin(t) ** 3), 0.06 * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))]; }));
    else { o = new T.Group(); for (let i = 0; i < 5; i++) { const t = (i / 5) * Math.PI * 2, b = new T.Mesh(new T.SphereGeometry(r * 0.42, 14, 10), m); b.position.set(Math.cos(t) * r * 0.55, Math.sin(t) * r * 0.55, 0); b.scale.z = 0.5; o.add(b); } const c = new T.Mesh(new T.SphereGeometry(r * 0.3, 12, 8), new T.MeshStandardMaterial({ color: "#f4d35e", roughness: 0.5 })); c.position.z = r * 0.12; o.add(c); }
    // 頭の外向き(結び目の向き)に正面を向ける
    const n = new T.Vector3(...(a.n || [0, 0, 1])).normalize(); o.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), n);
    // 結び目は髪の表面より少し外(毛束の厚みの分)に出す
    o.position.set(...(a.p || [0, 0, 0])).addScaledVector(n, r * 1.1); return o; }];

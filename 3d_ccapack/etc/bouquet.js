// 花束: 紙で包んだ、7 つの花と葉。まん中の 1 つを高く、まわりの 6 つは外へ少し倒して重ねる
export default ({ inHand, flowerObj }) => ["bouquet", "hand", "花束", "hand*", "#ff8fb1", (k, d, m) => {
  const h = d.hand, T = k.THREE, F = []; const lf = k.M("#6fa65a", "葉"); lf.side = T.DoubleSide;
  for (let i = 0; i < 7; i++) { const a = (i / 6) * Math.PI * 2, c = i === 6, o = flowerObj(k, h * 0.27, m, { lo: true, a: i }); o.position.set(c ? 0 : Math.cos(a) * h * 0.3, h * (c ? 1.3 : 1.16), c ? 0 : Math.sin(a) * h * 0.3); o.lookAt(o.position.x * 2.2, h * 2.1, o.position.z * 2.2); F.push(o); }
  for (let i = 0; i < 6; i++) { const a = ((i + 0.5) / 6) * Math.PI * 2, l = k.S(h * 0.2, lf, Math.cos(a) * h * 0.42, h * 1.06, Math.sin(a) * h * 0.42, 0.45, 1, 0.12); l.rotation.set(Math.PI / 2 - 0.7, 0, 0); const g = k.G(l); l.position.set(0, h * 1.08, h * 0.42); g.rotation.y = a; F.push(g); }
  return inHand(k, d, k.G(k.K(h * 0.4, h * 1.3, k.M("#f4f1ea", "紙"), 0, h * 0.4, 0, 12, Math.PI), ...F), "y");
}, { lr: 1 }];

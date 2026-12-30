export default ({ inHand }) => ["phone", "hand", "スマホ", "hand*", "#1d1d1d", (k, d, m) => inHand(k, d, k.B(d.hand * 0.42, d.hand * 0.04, d.hand * 0.85, m, 0, -d.hand * 0.02, 0)), { lr: 1 }];

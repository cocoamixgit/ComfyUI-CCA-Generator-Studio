export default ({ inHand, FOOD }) => ["lollipop", "hand", "棒付きキャンディ", "hand*", "#f06292", (k, d, m) => inHand(k, d, FOOD.lollipop(k, d.hand, m), "y"), { lr: 1, o0: 0.1 }];

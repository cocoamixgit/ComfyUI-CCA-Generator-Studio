export default ({ inHand, FOOD }) => ["banana", "hand", "バナナ", "hand*", "#f7d84a", (k, d, m) => inHand(k, d, FOOD.banana(k, d.hand, m), "y"), { lr: 1, o0: 0.1 }];

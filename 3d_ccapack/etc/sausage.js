export default ({ inHand, FOOD }) => ["sausage", "hand", "フランクフルト", "hand*", "#b5532c", (k, d, m) => inHand(k, d, FOOD.sausage(k, d.hand, m), "y"), { lr: 1 }];

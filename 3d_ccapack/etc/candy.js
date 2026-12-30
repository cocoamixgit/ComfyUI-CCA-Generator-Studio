export default ({ inHand, FOOD }) => ["candy", "hand", "包み飴", "hand*", "#ff8fb1", (k, d, m) => inHand(k, d, FOOD.candy(k, d.hand, m), "y"), { lr: 1 }];

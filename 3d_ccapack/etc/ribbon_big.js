export default ({ onHead, ribbonBow }) => ["ribbon_big", "head", "大きいリボン", "head", "#d9475f", (k, d, m) => onHead(k, d, ribbonBow(k, m, d.hb * 0.35, 0.8), 150, 50)];

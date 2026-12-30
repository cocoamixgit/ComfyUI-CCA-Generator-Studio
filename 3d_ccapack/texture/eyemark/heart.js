export default {
  id: "heart", name: "ハート", color: "#ffd9ec",
  draw: (g, cx, cy, R) => {
    const s2 = R * 0.5;
    g.moveTo(cx, cy + s2 * 0.75);
    g.bezierCurveTo(cx - s2 * 1.1, cy + s2 * 0.05, cx - s2 * 0.65, cy - s2 * 0.85, cx, cy - s2 * 0.3);
    g.bezierCurveTo(cx + s2 * 0.65, cy - s2 * 0.85, cx + s2 * 1.1, cy + s2 * 0.05, cx, cy + s2 * 0.75);
  },
};

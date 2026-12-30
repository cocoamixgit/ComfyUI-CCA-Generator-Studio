// クロス(十字)を複製して、45 度回して重ねた形
export default {
  id: "dplus", name: "ダブルクロス", color: "#f2ffe8",
  draw: (g, cx, cy, R) => {
    const L = R * 0.62, w = R * 0.13;
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4, ux = Math.cos(a), uy = Math.sin(a), vx = -uy, vy = ux;
      g.moveTo(cx + vx * w, cy + vy * w);
      g.quadraticCurveTo(cx + ux * L * 0.45 + vx * w * 0.45, cy + uy * L * 0.45 + vy * w * 0.45, cx + ux * L, cy + uy * L);
      g.quadraticCurveTo(cx + ux * L * 0.45 - vx * w * 0.45, cy + uy * L * 0.45 - vy * w * 0.45, cx - vx * w, cy - vy * w);
      g.closePath();
    }
    g.moveTo(cx + w * 1.1, cy); g.arc(cx, cy, w * 1.1, 0, Math.PI * 2);
  },
};

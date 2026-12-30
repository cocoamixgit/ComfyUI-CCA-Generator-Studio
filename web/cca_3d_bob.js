// 短いボブの形(実物の切りそろえたボブに合わせる): 目の高さより下は、横と後ろの毛束が 1 つの丸い面に沿ってまっすぐ落ち、
// 毛先は少し内へ入って、線がそろう。目より上(頭の丸み)と、おでこの前髪は変えない。
const cl = (v, a, b) => Math.max(a, Math.min(b, v)), ss = (a, b, x) => { const t = cl((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export function bobShape(root, f) {
  const M = [], head = root.userData.dj?.head; if (!head) return;
  root.traverse((o) => { if (o.isSkinnedMesh && /_HAIR/.test([].concat(o.material)[0]?.name || "") && o.geometry.attributes.position.count < 2000) M.push(o); });
  for (const m of M) { const g = m.geometry, a = g.attributes.position; if (g.userData.bobSrc && g.userData.bobVer === a.version) { a.array.set(g.userData.bobSrc); a.needsUpdate = true; g.userData.bobSrc = null; const n = g.attributes.normal; if (n && g.userData.bobNrm) { n.array.set(g.userData.bobNrm); n.needsUpdate = true; } } }
  if (!(+(f?.hairL ?? 0) <= -0.5) || M.length < 20) return;
  const S = M.map((m) => {
    const g = m.geometry, a = g.attributes.position, P = new Float32Array(a.count * 3), mo = g.morphAttributes.position || [], I = m.morphTargetInfluences || [];
    for (let i = 0; i < a.count; i++) for (let q = 0; q < 3; q++) { let v = a.getComponent(i, q); for (let j = 0; j < mo.length; j++) if (I[j]) v += (g.morphTargetsRelative ? mo[j].getComponent(i, q) : mo[j].getComponent(i, q) - a.getComponent(i, q)) * I[j]; P[i * 3 + q] = v; }
    let top = -1e9, low = 1e9; for (let i = 0; i < a.count; i++) { top = Math.max(top, P[i * 3 + 1]); low = Math.min(low, P[i * 3 + 1]); }
    return { m, g, a, P, top, low };
  });
  const top = Math.max(...S.map((s) => s.top)), tips = S.map((s) => s.low).sort((a, b) => a - b), hem = tips[Math.floor(tips.length * 0.3)];
  const y0 = hem + (top - hem) * 0.5, H = y0 - hem; if (!(H > 0.02)) return;
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const s of S) for (let i = 0; i < s.a.count; i++) if (Math.abs(s.P[i * 3 + 1] - y0) < H * 0.15) { const x = s.P[i * 3], z = s.P[i * 3 + 2]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, NA = 72, bin = (t) => ((Math.round((t / (Math.PI * 2)) * NA) % NA) + NA) % NA, B = Array.from({ length: NA }, () => []), T = [];
  for (const s of S) {
    if (s.low > y0 - H * 0.2) continue;
    let x = 0, z = 0, n = 0; for (let i = 0; i < s.a.count; i++) if (Math.abs(s.P[i * 3 + 1] - y0) < H * 0.25) { x += s.P[i * 3] - cx; z += s.P[i * 3 + 2] - cz; n++; }
    if (!n) continue; x /= n; z /= n; s.an = Math.atan2(x, z); s.r = Math.hypot(x, z);
    if (Math.abs(s.an) < 0.7 && s.low > hem + H * 0.3) continue; // おでこの前髪
    B[bin(s.an)].push(s.r); T.push(s);
  }
  const yw = y0 + H * 0.35;
  for (const b of B) b.length = 0;
  for (const s of T) { let r = 0, n = 0; for (let i = 0; i < s.a.count; i++) if (Math.abs(s.P[i * 3 + 1] - yw) < H * 0.12) { r += Math.hypot(s.P[i * 3] - cx, s.P[i * 3 + 2] - cz); n++; } if (n) B[bin(s.an)].push(r / n); }
  const env = B.map((_, i) => { const q = []; for (let d = -5; d <= 5; d++) q.push(...B[(i + d + NA) % NA]); q.sort((a, b) => a - b); return q.length ? q[Math.floor((q.length - 1) * 0.65)] : 0; });
  // 毛束は 6 頂点で 1 段。段の中心と、段の中の幅を、根元から毛先まで滑らかにしてから並べ直す(元の波打ちを残さない)
  const smooth = (v, n) => { for (let g = 0; g < n; g++) { const o = v.slice(); for (let i = 1; i < v.length - 1; i++) v[i] = (o[i - 1] + 2 * o[i] + o[i + 1]) / 4; } return v; };
  T.forEach((s, si) => {
    const W = 6, N = s.a.count / W; if (!Number.isInteger(N) || N < 4) return;
    const sn = Math.sin(s.an), cs = Math.cos(s.an), end = hem + H * 0.07 * (((si * 0.618) % 1) - 0.5), R = env[bin(s.an)] + ((si % 3) - 1) * H * 0.006 + H * 0.05 * ss(0.5, 0.9, Math.abs(s.an)) * (1 - ss(1.3, 1.8, Math.abs(s.an)));
    const C = [0, 1, 2].map((q) => Array.from({ length: N }, (_, k) => { let v = 0; for (let j = 0; j < W; j++) v += s.P[(k * W + j) * 3 + q] / W; return v; }));
    const along = Array.from({ length: W }, (_, j) => smooth(Array.from({ length: N }, (_, k) => (s.P[(k * W + j) * 3] - C[0][k]) * cs - (s.P[(k * W + j) * 3 + 2] - C[2][k]) * sn), 40));
    const S0 = C.map((c) => smooth(c.slice(), 60)), low = Math.min(...S0[1]);
    s.g.userData.bobSrc = s.a.array.slice(); const nr = s.g.attributes.normal; if (nr) s.g.userData.bobNrm = nr.array.slice();
    for (let k = 0; k < N; k++) {
      // 頭の上(目より少し上から)は元の形のまま。下へ行くほど滑らかな形に移す(頭の丸みを削らない)
      // 目の高さより上は、頭頂へ向かう 1 つの丸い曲線(角や段を作らない)。頭頂の近くは元の形のまま
      const u = cl((C[1][k] - y0) / Math.max(1e-6, top - y0), 0, 1), g = ss(0, 0.4, 1 - u); if (!g) continue;
      const y = C[1][k] + (S0[1][k] - C[1][k]) * g * (1 - u), d = cl((y0 - y) / Math.max(1e-6, y0 - low), 0, 1);
      const r = y > y0 ? R * Math.pow(Math.max(0, 1 - Math.pow(cl((y - y0) / (top - y0), 0, 1), 2.3)), 1 / 2.3) : R * (1 - 0.1 * d * d * d);
      const x = cx + sn * r, z = cz + cs * r, ny = y > y0 ? y : y0 - d * (y0 - end);
      for (let j = 0; j < W; j++) {
        const i = k * W + j, w = along[j][k] * (1.2 - 0.5 * d ** 4), flat = [x + cs * w, ny, z - sn * w], to = flat.map((v, q) => s.P[i * 3 + q] + (v - s.P[i * 3 + q]) * g);
        for (let q = 0; q < 3; q++) s.a.setComponent(i, q, s.a.getComponent(i, q) + to[q] - s.P[i * 3 + q]);
        if (nr) { const vx = to[0] - cx, vy = Math.max(0, ny - y0), vz = to[2] - cz, m = Math.hypot(vx, vy, vz) || 1; const o = [nr.getX(i), nr.getY(i), nr.getZ(i)], v = [vx / m, vy / m, vz / m].map((t, q) => o[q] + (t - o[q]) * g), l = Math.hypot(...v) || 1; nr.setXYZ(i, v[0] / l, v[1] / l, v[2] / l); }
      }
    }
    s.a.needsUpdate = true; if (nr) nr.needsUpdate = true; s.g.userData.bobVer = s.a.version;
  });
  return T.length;
}

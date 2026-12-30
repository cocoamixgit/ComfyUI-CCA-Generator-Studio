// CCA 3D アクション: 人物をキーボード・マウス・ゲームパッドで動かす(ComfyUI なしで動くゲームで使う)
// 動きを記録したもの(モーション)は { kind: "cca-motion", v: 1, fps, ry0, frames: [{ p: [x, y, z], ry, raw }] }。p と ry は記録を始めた所からの差、ry0 は始めの向き
// (C) CCA Generator Studio / GPL-3.0
// キー(e.code)とゲームパッドのボタン(標準の並び 0〜15)の割り当て。初めはよくある 3 人称のゲームと同じ並びで、ゲームの「⚙ 操作の設定」で変えられる
// kbd / pad: その操作をキー・パッドに割り当てられるか。rec(記録)と cursor(カーソルを出す)はキーだけ
export const ACTIONS = [
  ["up", "前へ", ["KeyW", "ArrowUp"], [12]], ["down", "後ろへ", ["KeyS", "ArrowDown"], [13]], ["left", "左へ", ["KeyA", "ArrowLeft"], [14]], ["right", "右へ", ["KeyD", "ArrowRight"], [15]],
  ["jump", "ジャンプ", ["Space"], [0]], ["run", "走る(押している間)", ["ShiftLeft", "ShiftRight"], [4]], ["sprint", "走る(止まるまで)", [], [10]],
  ["crouch", "しゃがむ", ["ControlLeft", "KeyC"], [6, 1]], ["use", "拾う・置く・投げる", ["KeyE"], [2]], ["wave", "手を振る", ["KeyG"], [3]], ["next", "人物を替える", ["KeyQ"], [8]],
  ["click", "クリック(近くの物をつかむ・ないときはランダムな動き)", ["Mouse0"], [5]],
  ["rec", "記録", ["KeyR"], null], ["cursor", "カーソルを出す", ["AltLeft", "AltRight"], null],
].map(([id, name, keys, pad]) => ({ id, name, keys, pad }));
export const defaultBinds = () => ({ keys: Object.fromEntries(ACTIONS.map((a) => [a.id, [...a.keys]])), pad: Object.fromEntries(ACTIONS.filter((a) => a.pad).map((a) => [a.id, [...a.pad]])), sens: 1, invY: false });
// 今の割り当て: ACT_KEYS はキー → 操作、ACT_PAD はボタン番号 → 操作、ACT_OPT はカメラの感度・上下反転
export const ACT_KEYS = {};
export const ACT_PAD = [];
export const ACT_OPT = { sens: 1, invY: false };
export function setBinds(b) {
  const d = defaultBinds(); b = { ...d, ...(b || {}) };
  for (const k of Object.keys(ACT_KEYS)) delete ACT_KEYS[k];
  ACT_PAD.length = 0;
  for (const a of ACTIONS) {
    for (const c of (b.keys?.[a.id] ?? d.keys[a.id]) || []) if (c) ACT_KEYS[c] = a.id;
    if (a.pad) for (const i of (b.pad?.[a.id] ?? d.pad[a.id]) || []) if (Number.isInteger(i) && i >= 0 && i < 32) ACT_PAD[i] = a.id;
  }
  ACT_OPT.sens = Math.min(3, Math.max(0.2, +b.sens || 1)); ACT_OPT.invY = !!b.invY;
  return b;
}
setBinds();
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export function actPoses(D) {
  const P = new Map(D.POSES1.map(([id, , p]) => [id, p]));
  const sw = (p) => { const o = { ...p }; for (const [a, b] of [["lL", "lR"], ["kL", "kR"], ["fL", "fR"], ["aL", "aR"], ["eL", "eR"], ["hL", "hR"]]) { o[a] = p[b]; o[b] = p[a]; } return o; };
  // 立った形(ポーズの「立つ」と同じ腕・脚)の上に、それぞれのポーズを重ねる(足りない関節が T ポーズにならないように)
  const BASE = { aL: [-80, 5, 0], aR: [-80, 5, 0], eL: 8, eR: 8, lL: [0, 3, 0], lR: [0, 3, 0], hL: "relax", hR: "relax" };
  const R = (p) => D.poseToRaw({ ...BASE, ...(p || {}) });
  // クリックのランダムな動き(手・上半身だけの動き。歩くと元に戻る)
  const EMO = ["wave", "peace", "heart", "hands_chest", "cheer", "think", "bow", "salute", "stretch", "point", "clap", "shy"].filter((id) => P.has(id));
  return { stand: R(P.get("stand")), walkA: R(P.get("walk")), walkB: R(sw(P.get("walk") || {})), runA: R(P.get("run")), runB: R(sw(P.get("run") || {})), jump: R(P.get("jump")), crouch: R(P.get("crouch")), wave: R(P.get("wave")), emo: EMO.map((id) => R(P.get(id))) };
}
// ポーズ(関節ごとの角度)を混ぜる
export function mixRaw(a, b, u) {
  if (u <= 0) return a; if (u >= 1) return b;
  const out = { ...a };
  for (const [n, rb] of Object.entries(b)) { if (!Array.isArray(rb)) continue; const ra = Array.isArray(a[n]) ? a[n] : [0, 0, 0]; out[n] = ra.map((v, i) => v + ((rb[i] ?? 0) - v) * u); }
  return out;
}
// 押されているボタン(キーボードの down + ゲームパッド)と、左右のスティック
// look: マウスで動かした分 { x, y, zoom }(読んだら 0 にする)
export function actInput(down, look) {
  const on = new Set(down);
  let lx = 0, ly = 0, rx = 0, ry = 0;
  const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : [];
  for (const gp of pads) {
    gp.buttons.forEach((b, i) => { if (b.pressed && ACT_PAD[i]) on.add(ACT_PAD[i]); });
    const dz = (v) => (Math.abs(v) < 0.18 ? 0 : v);
    lx += dz(gp.axes[0] || 0); ly += dz(gp.axes[1] || 0); rx += dz(gp.axes[2] || 0) * ACT_OPT.sens; ry += dz(gp.axes[3] || 0) * ACT_OPT.sens * (ACT_OPT.invY ? -1 : 1);
  }
  if (on.has("left")) lx -= 1; if (on.has("right")) lx += 1; if (on.has("up")) ly -= 1; if (on.has("down")) ly += 1;
  const l = Math.hypot(lx, ly); if (l > 1) { lx /= l; ly /= l; }
  const mx = look?.x || 0, my = look?.y || 0, zoom = look?.zoom || 0;
  if (look) look.x = look.y = look.zoom = 0;
  return { on, lx, ly, rx, ry, mx, my, zoom };
}
export const newActState = (D) => ({ ph: 0, vy: 0, jy: 0, mv: 0, poses: actPoses(D), prev: new Set() });
// 1 コマ進める。A: newActState の状態、n: 人物、base: 立つ高さ、cam / tgt: カメラの位置と見る所(Vector3、書きかえる)
// 戻り値: next(人物を替える)/ use(拾う・置く)が押されたか
export function actStep(THREE, D, A, n, base, cam, tgt, inp, dt) {
  const { on, lx, ly, rx, ry, mx = 0, my = 0, zoom = 0 } = inp, prev = A.prev || new Set();
  const hit = (b) => on.has(b) && !prev.has(b);
  A.prev = on;
  if (hit("next")) return { next: true };
  const use = hit("use"), click = hit("click");
  const H = n.userData.dm?.H || 1.6;
  // カメラ: マウス / 右スティックで回す(上下は反転しない)、ホイールで近づく・離れる
  const off = cam.clone().sub(tgt);
  const rot = rx * 2.4 * dt + mx;
  if (rot) off.applyAxisAngle(new THREE.Vector3(0, 1, 0), -rot);
  const pit = ry * 1.6 * dt + my;
  if (pit) { const r = off.length(), el = clamp(Math.asin(off.y / r) + pit, -0.2, 1.3), az = Math.atan2(off.x, off.z); off.set(Math.sin(az) * Math.cos(el) * r, Math.sin(el) * r, Math.cos(az) * Math.cos(el) * r); }
  if (zoom) off.setLength(clamp(off.length() * (1 + zoom), H * 0.6, H * 12));
  // 移動: カメラから見た向きで(上 = 奥へ)
  const fw = new THREE.Vector3().subVectors(tgt, cam).setY(0); if (fw.lengthSq() < 1e-8) fw.set(0, 0, -1); fw.normalize();
  const rt = new THREE.Vector3(-fw.z, 0, fw.x), mv = rt.multiplyScalar(lx).addScaledVector(fw, -ly);
  const amt = Math.min(1, mv.length());
  // 走る: Shift は押している間、左スティック押しこみは止まるまで
  if (hit("sprint")) A.sprint = true; if (amt < 0.1) A.sprint = false;
  const run = on.has("run") || !!A.sprint, crouch = on.has("crouch") && A.jy <= 0;
  A.run = run;
  const speed = H * (run ? 1.6 : 0.75) * (crouch ? 0.4 : 1);
  if (amt > 0.01) {
    const step = mv.normalize().multiplyScalar(speed * amt * dt);
    if (!A.block || !A.block(n.position.clone().add(step), H)) n.position.add(step);
    const want = Math.atan2(mv.x, mv.z); let d = want - n.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d));
    n.rotation.y += d * Math.min(1, dt * 10);
  }
  A.mv += (amt - A.mv) * Math.min(1, dt * 8);
  // ジャンプ: 地面にいるときだけ
  if (hit("jump") && A.jy <= 0) A.vy = Math.sqrt(2 * 9.8 * H * 0.22);
  if (A.vy || A.jy > 0) { A.vy -= 9.8 * dt; A.jy = Math.max(0, A.jy + A.vy * dt); if (A.jy <= 0) A.vy = 0; }
  n.position.y = base + A.jy;
  // ポーズ: 立つ → 歩く・走る(足を交互に) → ジャンプ・しゃがむ・手を振る
  const P = A.poses;
  A.ph += dt * (run ? 9 : 6) * A.mv;
  const sw = 0.5 + 0.5 * Math.sin(A.ph);
  let raw = mixRaw(P.stand, run ? mixRaw(P.runA, P.runB, sw) : mixRaw(P.walkA, P.walkB, sw), A.mv);
  if (A.jy > 0) raw = mixRaw(raw, P.jump, Math.min(1, A.jy / (H * 0.05)));
  else if (crouch) raw = mixRaw(raw, P.crouch, 1);
  if (on.has("wave")) { const w = { ...raw }; for (const k of ["armR", "foreR", "handR"]) if (P.wave[k]) w[k] = P.wave[k]; if (P.wave.armR) w.armR = P.wave.armR.map((v, i) => v + (i === 2 ? 15 * Math.sin(performance.now() / 160) : 0)); raw = w; }
  // クリックのランダムな動き: 少しの間その形になり、動くと消える
  if (A.emote) {
    A.emote.t += dt;
    const E = A.emote, u = Math.min(1, E.t / 0.25, Math.max(0, (E.len - E.t) / 0.35)) * (1 - A.mv);
    if (E.t >= E.len || A.mv > 0.6) A.emote = null; else raw = mixRaw(raw, E.raw, u);
  }
  if (A.over) raw = A.over(raw); // 物を持っているときの腕・指など
  D.setRaw(n, raw);
  n.updateMatrixWorld(true);
  // 動きの記録: A.rec = { fps, frames, t, p0, ry0 }
  if (A.rec) {
    const R = A.rec; R.t = (R.t || 0) + dt;
    if (!R.p0) { R.p0 = n.position.toArray(); R.ry0 = n.rotation.y; R.t = 1 / R.fps; }
    while (R.t >= 1 / R.fps) { R.t -= 1 / R.fps; R.frames.push({ p: n.position.toArray().map((v, i) => +(v - R.p0[i]).toFixed(4)), ry: +(n.rotation.y - R.ry0).toFixed(4), raw: D.getRaw(n) }); }
  }
  // カメラは人物について行く
  tgt.copy(n.position); tgt.y = base + H * 0.55 + A.jy * 0.5;
  cam.copy(tgt).add(off);
  return use ? { use: true } : click ? { click: true } : {};
}
export const motionOf = (rec) => ({ kind: "cca-motion", v: 1, fps: rec.fps, ry0: rec.ry0 || 0, frames: rec.frames });

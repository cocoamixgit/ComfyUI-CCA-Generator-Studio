// 動画編集の「入る・出る(トランジション)」と「ずっと動かす(ループ)」の計算。プレビューとブラウザーの書き出しが使う。ComfyUI の書き出し(cca/videoedit.py)も同じ式
//  2 つ目からの効果は、1 つ目の more に並べる: tin = { type, dur, ..., more: [{ type, dur, ... }] }
import { clipShape } from "./cca_text.js";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const TAU = 2 * Math.PI;
// 変化の方法: smooth = なめらか(始めと終わりがゆっくり)、linear = 等倍、in = 次第に早く、out = 次第に遅く
export const EASES = ["smooth", "linear", "in", "out"];
export const easeF = (p, mode = "smooth") => { p = clamp(p, 0, 1); return mode === "linear" ? p : mode === "in" ? p * p : mode === "out" ? 1 - (1 - p) * (1 - p) : p * p * (3 - 2 * p); };
// 自分の動き方(弾む・点滅など)を持つ効果は、選ばなければ等倍
const OWN = new Set(["pop", "boing", "drop", "bungee", "swing", "flicker", "typing"]);
export const easeDef = (which, x) => (which === "loop" ? "linear" : OWN.has(x?.type) ? "linear" : "smooth");
// 出るときは、時刻と逆に(1 → 0 へ)計算するので、早く・遅くを入れ替える
const outward = (tr) => (tr.ease === "in" || tr.ease === "out" ? { ...tr, ease: tr.ease === "in" ? "out" : "in" } : tr);
export const MOTION_IN = ["pop", "boing", "drop", "bungee", "rise", "tumble", "drift", "stagger", "flicker", "typing", "swing"];
export const PER_CHAR = ["fade", "zoom", "spin", "pop", "boing", "drop", "bungee", "rise", "tumble", "drift", "stagger", "flicker", "swing",
  "slide_h", "slide_v", "blur", "wipe_h", "wipe_v", "split_h", "split_v", "iris_circle", "iris_box", "iris_diamond", "clock"];
export const CLIP_TYPES = new Set(["wipe_h", "wipe_v", "split_h", "split_v", "iris_circle", "iris_box", "iris_diamond", "clock"]);
export const TRANS = ["fade", "dip_black", "dip_white", "wipe_h", "wipe_v", "slide_h", "slide_v", "split_h", "split_v", "iris_circle", "iris_box", "iris_diamond", "clock", "zoom", "spin", ...MOTION_IN, "blur"];
export const MOTION_DIR = { drop: "top", bungee: "top", rise: "bottom", tumble: "left", drift: "left", stagger: "left" };
export const DIR_VEC = { top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0] };
export const LOOPS = ["sway", "pendulum", "hop", "float", "shake", "jiggle", "spin", "wave", "beat", "pulse", "breathe", "blink", "flicker", "breeze", "focus"];
const BLUR_TRANS = 0.04, BLUR_LOOP = 0.03;
const LOOP_PIN = { sway: "b", pendulum: "t", breeze: "b" };
const PIN_VEC = { c: [0, 0], t: [0, -0.5], b: [0, 0.5], l: [-0.5, 0], r: [0.5, 0] };

export const fxList = (a, types) => (a ? [a, ...(Array.isArray(a.more) ? a.more : [])].filter((x) => x && types.includes(x.type)) : []);
export const trList = (a) => fxList(a, TRANS);
export const loopList = (a) => fxList(a, LOOPS);
export const pcOn = (tr, key) => key === "text" && !!tr?.perChar && PER_CHAR.includes(tr.type);
const charLoops = (o) => (o?.kind === "text" ? loopList(o.loop).filter((x) => x.perChar) : []);
export const pcLoop = (o) => charLoops(o).length > 0;

// ---- 強さの設定。[名前, 初めの値(元の動きと同じ), 最小, 最大, 刻み, 単位(1 = そのまま, 100 = %)]
const SZ = ["始めの大きさ(%)", 1, 0, 5, 5, 100], ANG = ["始めの傾き(度)", 0, -3600, 3600, 5, 1], OP = ["始めの濃さ(%)", 1, 0, 1, 5, 100], OP0 = ["始めの濃さ(%)", 0, 0, 1, 5, 100];
const DST = ["動く距離(%)", 1, 0, 5, 5, 100], BNC = ["弾みの強さ(%)", 1, 0, 3, 10, 100], RV = ["始めから見える量(%)", 0, 0, 1, 5, 100], BL = ["ぼかしの強さ(%)", 1, 0, 5, 10, 100];
const TURN = (d) => ["回る角度(度)", d, -3600, 3600, 15, 1], CNT = (n, d) => [n, d, 1, 60, 1, 1];
const TP = {
  fade: { op0: OP0, sz: SZ, ang: ANG }, dip_black: { dens: ["色の濃さ(%)", 1, 0, 1, 5, 100], sz: SZ, ang: ANG }, dip_white: { dens: ["色の濃さ(%)", 1, 0, 1, 5, 100], sz: SZ, ang: ANG },
  slide_h: { dst: DST, sz: SZ, ang: ANG, op0: OP }, slide_v: { dst: DST, sz: SZ, ang: ANG, op0: OP },
  zoom: { sz: ["始めの大きさ(%)", 0, 0, 10, 5, 100], ang: ANG, op0: OP }, spin: { ang: TURN(360), sz: ["始めの大きさ(%)", 0, 0, 10, 5, 100], op0: OP },
  pop: { bnc: BNC, sz: ["始めの大きさ(%)", 0, 0, 5, 5, 100], ang: ANG, op0: OP0 }, boing: { bnc: BNC, sz: ["始めの大きさ(%)", 0, 0, 5, 5, 100], ang: ANG, op0: OP0 },
  drop: { dst: DST, bnc: BNC, sz: SZ, ang: ANG, op0: OP }, bungee: { dst: DST, bnc: BNC, sz: SZ, ang: ANG, op0: OP },
  rise: { dst: DST, sz: SZ, ang: ANG, op0: OP0 }, drift: { dst: DST, sz: SZ, ang: ANG, op0: OP0 },
  tumble: { dst: DST, ang: TURN(360), sz: SZ, op0: OP }, stagger: { dst: DST, ang: ["左右の揺れ(度)", 18, 0, 180, 1, 1], cnt: CNT("揺れる回数", 2), sz: SZ, op0: OP0 },
  flicker: { cnt: CNT("点滅の細かさ", 14), op0: ["暗いときの濃さ(%)", 0.05, 0, 1, 5, 100], sz: SZ, ang: ANG }, typing: { sz: SZ, ang: ANG },
  blur: { bl: BL, op0: OP, sz: SZ, ang: ANG }, swing: { ang: ["傾き(度)", 28, 0, 360, 1, 1], bnc: BNC, sz: SZ, op0: OP0 },
};
for (const t of CLIP_TYPES) TP[t] = { rv: RV, op0: OP, sz: SZ, ang: ANG };
/** その効果で使える強さの設定(向きや一文字ずつで、初めの値が変わるもの込み) */
export function transFields(tr, pc = false) {
  const f = { ...(TP[tr?.type] || {}) };
  if (tr?.rev && (tr.type === "zoom" || tr.type === "spin")) { f.sz = ["始めの大きさ(%)", 3, 0, 10, 5, 100]; f.op0 = OP0; }
  if (pc && (tr.type === "slide_h" || tr.type === "slide_v")) f.op0 = OP0;
  if (tr?.blur && !f.bl) f.bl = BL;
  return f;
}
const A = (n, d) => [n, d, -360, 360, 1, 1], M = (n, d) => [n, d, -3, 3, 1, 100], S = (d) => ["大きさの変化(%)", d, -0.9, 5, 1, 100], O = (d) => ["薄くなる量(%)", d, 0, 1, 5, 100];
const LA = (d) => A("傾きの揺れ(度)", d), LX = (d) => M("横の揺れ(%)", d), LY = (d) => M("縦の揺れ(%)", d);
const LP = {
  sway: { ang: LA(10), mx: LX(0), my: LY(0), sz: S(0) }, pendulum: { ang: LA(28), mx: LX(0), my: LY(0), sz: S(0) },
  hop: { my: M("跳ねる高さ(%)", 0.18), mx: LX(0), ang: LA(0), sz: S(0) }, float: { my: LY(0.08), mx: LX(0.03), ang: LA(0), sz: S(0) },
  shake: { mx: LX(0.03), my: LY(0.03), ang: LA(0), sz: S(0) }, jiggle: { ang: LA(4), sz: S(0.02), mx: LX(0), my: LY(0) },
  spin: { mx: M("円を描く幅(%)", 0), my: M("円を描く高さ(%)", 0), sz: S(0) }, wave: { my: LY(0.15), ang: LA(7), mx: LX(0), sz: S(0) },
  beat: { sz: S(0.12), b2: ["2 回目の強さ(%)", 0.6, 0, 3, 5, 100], ang: LA(0), my: M("跳ねる高さ(%)", 0), op: O(0) },
  pulse: { sz: S(0.2), len: ["1 回の長さ(拍の %)", 0.5, 0.05, 1, 5, 100], ang: LA(0), my: M("跳ねる高さ(%)", 0), op: O(0) },
  breathe: { sz: S(0.06), ang: A("揺れの度合い(傾き・度)", 0), mx: M("揺れの度合い(横・%)", 0), my: M("揺れの度合い(縦・%)", 0), op: O(0) },
  blink: { op: O(0.65), sz: S(0) }, flicker: { rate: ["消える割合(%)", 0.22, 0, 1, 2, 100], op: O(0.9), sz: S(0) },
  breeze: { ang: LA(5), mx: LX(0.02), my: LY(0), sz: S(0) }, focus: { bl: BL, op: O(0), sz: S(0) },
};
export const loopFields = (lp) => LP[lp?.type] || {};
const val = (o, f, k) => { const d = f[k]; if (!d) return undefined; const v = Number(o[k]); return o[k] == null || o[k] === "" || !Number.isFinite(v) ? d[1] : clamp(v, d[2], d[3]); };
/** 画面の欄に出す値(k = "sz" など。設定が無ければ undefined) */
export const fxValue = (obj, which, k, pc = false) => { const f = which === "loop" ? loopFields(obj) : transFields(obj, pc); return f[k] ? val(obj, f, k) : undefined; };

const outBack = (q) => 1 + 2.70158 * (q - 1) ** 3 + 1.70158 * (q - 1) ** 2;
const outElastic = (q) => (q <= 0 ? 0 : q >= 1 ? 1 : 2 ** (-10 * q) * Math.sin((10 * q - 0.75) * (2 * Math.PI / 3)) + 1);
function outBounce(q) {
  const n1 = 7.5625, d1 = 2.75;
  if (q < 1 / d1) return n1 * q * q;
  if (q < 2 / d1) { q -= 1.5 / d1; return n1 * q * q + 0.75; }
  if (q < 2.5 / d1) { q -= 2.25 / d1; return n1 * q * q + 0.9375; }
  q -= 2.625 / d1;
  return n1 * q * q + 0.984375;
}
// 弾みの強さ k: 1 で元のまま、0 で弾まずに止まる
const bounced = (fn, q, k) => { if (k === 1) return fn(q); const b = 1 - (1 - clamp(q, 0, 1)) ** 3; return b + (fn(q) - b) * k; };
export const hash01 = (n) => ((Math.floor(n) * 1103515245 + 12345) & 0x7fffffff) / 2147483647;
export const randRank = (n) => { const idx = [...Array(n).keys()].sort((a, b) => hash01(a * 7919 + 13) - hash01(b * 7919 + 13) || a - b); const r = []; idx.forEach((i, k) => { r[i] = k; }); return r; };
const trDir = (tr) => (DIR_VEC[tr.dir] ? tr.dir : MOTION_DIR[tr.type] || "left");

/** 1 つの効果の、時刻 p(0〜1)での大きさ・傾き・濃さ・残りの距離 */
function trans1(tr, p, pc, seed = 0) {
  const f = transFields(tr, pc), v = (k) => val(tr, f, k), t = tr.type, q = easeF(p, tr.ease), d = trDir(tr), [vx, vy] = DIR_VEC[d], k = v("bnc") ?? 1;
  if (EASES.includes(tr.ease)) p = q;
  const g = t === "pop" ? bounced(outBack, p, k) : t === "boing" ? bounced(outElastic, p, k) : q, sz = v("sz") ?? 1, a = v("ang") ?? 0;
  const sc = sz === 1 ? 1 : Math.max(0.001, sz + (1 - sz) * g);
  const rot = t === "tumble" ? (vx < 0 || vy < 0 ? -a : a) * (1 - q) : t === "stagger" ? Math.sin(p * TAU * v("cnt")) * (1 - p) * a
    : t === "swing" ? a * (1 - bounced(outBack, p, k)) * (d === "right" ? 1 : -1) : (1 - q) * a * (t === "spin" && tr.flipH ? -1 : 1);
  const r = t === "pop" || t === "stagger" ? Math.min(1, p * 3) : t === "boing" ? Math.min(1, p * 4) : t === "swing" ? Math.min(1, p * 2) : pc && (t === "slide_h" || t === "slide_v") ? Math.min(1, p * 2.5) : q;
  const o = v("op0") ?? 1, op = t === "flicker" ? (p >= 1 || hash01(Math.floor(p * v("cnt")) + 1 + seed) < 0.2 + 0.8 * p ? 1 : o) : o === 1 ? 1 : o + (1 - o) * r;
  const e = t === "drop" ? bounced(outBounce, p, k) : t === "bungee" ? bounced(outElastic, p, k) : q;
  return { q, sc, rot, op, far: (1 - e) * (v("dst") ?? 1), bl: v("bl") ?? 1, dens: v("dens") ?? 1, vx, vy };
}

/** 入る・出るの効果を全部当てる。戻り値: dip = 色をかぶせる { amt, color }、trs = 今動いている効果 [{ tr, p, which }] */
export function transAt(stt, it, tl, len, key) {
  const trs = [], sk = key === "clip" ? ["s"] : key === "text" ? ["size"] : ["w", "h"], sign = { tin: tl, tout: len - tl };
  let dip = null;
  for (const which of ["tin", "tout"]) for (const tr0 of trList(it[which])) {
    const tr = which === "tout" ? outward(tr0) : tr0;
    const p = clamp(sign[which] / Math.max(0.01, Number(tr.dur) || 0.5), 0, 1);
    if (p >= 1) continue;
    trs.push({ tr, p, which });
    const t = tr.type, pc = pcOn(tr, key), x = trans1(tr, p, pc);
    if ((t === "blur" && !pc) || tr.blur) stt.blur = (stt.blur || 0) + (1 - x.q) * BLUR_TRANS * x.bl;
    if (pc) { (stt._pc ||= []).push([tr, p, which]); continue; }
    for (const k of sk) stt[k] *= x.sc;
    stt.rot += x.rot; stt.opacity *= x.op;
    if (t === "slide_h" || t === "slide_v") (stt._slide ||= []).push([t, x.far, t === "slide_h" ? !!tr.flipH : !!tr.flipV]);
    else if (t === "dip_black" || t === "dip_white") {
      const c = t === "dip_black" ? 0 : 255, a = (1 - x.q) * x.dens;
      if (!dip) dip = { amt: a, c }; else { const m = 1 - (1 - dip.amt) * (1 - a); dip = { amt: m, c: m > 0 ? (c * a + dip.c * dip.amt * (1 - a)) / m : c }; }
    } else if (t === "typing") { const u = EASES.includes(tr.ease) ? x.q : p; if (key === "text") stt._reveal = Math.min(stt._reveal ?? 1, u); else stt.opacity *= u; }
    else if (["drop", "bungee", "tumble", "rise", "drift", "stagger"].includes(t)) (stt._mo ||= []).push([t, x.far, x.vx, x.vy]);
  }
  return { dip: dip && { amt: dip.amt, tone: dip.c / 255, color: `rgb(${Math.round(dip.c)},${Math.round(dip.c)},${Math.round(dip.c)})` }, trs };
}
export function slidePos(stt, cx, cy, w, h, W, H) {
  for (const [t, far, flip] of stt._slide || []) {
    if (t === "slide_h") cx += ((flip ? W + w / 2 : -w / 2) - cx) * far;
    else cy += ((flip ? H + h / 2 : -h / 2) - cy) * far;
  }
  return [cx, cy];
}
export function applyMotion(stt, cx, cy, w, h, W, H) {
  for (const [t, far, vx, vy] of stt._mo || []) {
    if (t === "drop" || t === "bungee" || t === "tumble") {
      const [ox, oy] = vx < 0 ? [-(cx + w / 2), 0] : vx > 0 ? [W + w / 2 - cx, 0] : vy < 0 ? [0, -(cy + h / 2)] : [0, H + h / 2 - cy];
      cx += ox * far; cy += oy * far;
    } else {
      const dist = t === "rise" ? (vy ? h : w) * 0.8 : (t === "drift" ? 0.12 : 0.25) * (vx ? W : H);
      cx += vx * dist * far; cy += vy * dist * far;
    }
  }
  return [cx, cy, w, h];
}
/** 一文字ずつの動き。o は文字のレイヤー(一文字ずつのループを使う) */
export function charFx(pcs, i, n, px, it = null, o = null, t = 0) {
  let dx = 0, dy = 0, rot = 0, sc = 1, op = 1, blur = 0;
  const clips = [];
  for (const [tr, p, which] of pcs) {
    const s = tr.order === "sync" ? 0 : clamp(Number(tr.stagger ?? 0.7), 0, 0.95);
    let k = tr.order === "rev" ? n - 1 - i : tr.order === "rand" ? randRank(n)[i] : i;
    if (which === "tout") k = n - 1 - k;
    const q0 = n > 1 ? clamp((p - (s * k) / (n - 1)) / (1 - s), 0, 1) : p;
    if (q0 >= 1) continue;
    const ty = tr.type, x = trans1(tr, q0, true, i * 7);
    sc *= x.sc; rot += x.rot; op *= x.op;
    if (ty === "drop" || ty === "bungee" || ty === "tumble") { dx += x.vx * 1.5 * px * x.far; dy += x.vy * 1.5 * px * x.far; }
    else if (ty === "rise" || ty === "drift" || ty === "stagger") { const dist = (ty === "stagger" ? 1.2 : 0.8) * px; dx += x.vx * dist * x.far; dy += x.vy * dist * x.far; }
    else if (ty === "slide_h") dx += (tr.flipH ? 1 : -1) * 2 * px * x.far;
    else if (ty === "slide_v") dy += (tr.flipV ? 1 : -1) * 2 * px * x.far;
    else if (ty === "blur") blur += (1 - x.q) * 0.5 * px * x.bl;
    else if (CLIP_TYPES.has(ty)) clips.push([tr, q0]);
  }
  if (it && o.kind === "text") for (const [n1, lp] of loopList(o.loop).entries()) {
    if (!lp.perChar) continue;
    const tw = loopT(o, t, lp, n1); if (tw == null) continue;
    const k = lp.order === "rev" ? n - 1 - i : lp.order === "rand" ? randRank(n)[i] : i;
    const v = loopVals(lp, tw - (lp.order === "sync" ? 0 : k * clamp(Number(lp.lag ?? 0.1), 0, 2)), it.w, it.h, (Number(o.start) || 0) + t - tw);
    const rx = v.pin[0] * it.w, ry = v.pin[1] * it.h, th = (v.rot * Math.PI) / 180;
    const qx = (rx * Math.cos(th) - ry * Math.sin(th)) * v.sc, qy = (rx * Math.sin(th) + ry * Math.cos(th)) * v.sc;
    dx += rx - qx + v.dx; dy += ry - qy + v.dy; rot += v.rot; sc *= v.sc; op *= v.op; blur += v.focus * 0.4 * px;
  }
  return { dx, dy, sc, rot, op, blur, clips };
}
// start: レイヤーの始まり。ビートは動画全体の時刻で打つので、別々に置いた物どうしもそろう
function loopVals(lp, t, w, h, start = 0) {
  const ty = lp.type, F = LP[ty], v = (k) => val(lp, F, k) ?? 0, f = clamp(Number(lp.speed) || 1, 0.05, 10), a = clamp(Number(lp.amt ?? 1), 0, 3), sin = Math.sin, cos = Math.cos;
  let ph = 0, r0 = 0, X = 0, Y = 0, R = 0, Z = 0, D = null, focus = 0;
  // c: 1 秒に c 回くり返すときの、何回目のどこか。変化の方法は、1 回の動きの中の速さに効く
  // e: 1 回のうち、動きが元に戻ってくる所(その後ろは止まっている)。変化の方法は、そこまでの動きに効かせる
  const cyc = (c, x = f * t, e = 1) => { const b = c * x, n = Math.floor(b), u = b - n; return EASES.includes(lp.ease) && u < e ? n + easeF(u / e, lp.ease) * e : b; };
  if (ty === "sway" || ty === "pendulum") { ph = TAU * cyc(ty === "sway" ? 0.8 : 0.6); R = X = sin(ph); Y = sin(2 * ph); Z = 0.5 - 0.5 * cos(ph); }
  else if (ty === "hop") { ph = Math.PI * cyc(1.6); X = R = sin(ph); Z = Math.abs(X); Y = -Z; }
  else if (ty === "float") { ph = TAU * cyc(0.5); Y = sin(ph); X = sin(ph / 2); R = sin(ph / 2 + 1); Z = 0.5 - 0.5 * cos(ph); }
  else if (ty === "shake") { const n = Math.floor(t * 24 * f), c = (m) => hash01(n * 2 + m) * 2 - 1; X = c(1); Y = c(2); R = c(100001); Z = hash01(n * 2 + 200003); }
  else if (ty === "jiggle") { ph = TAU * cyc(3); R = sin(ph); Z = sin(2 * ph); X = sin(ph + 1); Y = sin(2 * ph + 2); }
  else if (ty === "spin") { r0 = 360 * cyc(0.5) * (lp.dir === "ccw" ? -1 : 1); ph = (r0 * Math.PI) / 180; X = cos(ph); Y = sin(ph); Z = 0.5 - 0.5 * cos(ph); }
  else if (ty === "wave") { ph = TAU * cyc(0.7); Y = sin(ph); R = cos(ph); X = sin(ph / 2); Z = 0.5 - 0.5 * cos(ph); }
  else if (ty === "beat") { const b = cyc(0.9, f * t, 0.5), n = Math.floor(b), u = b - n; Z = Math.exp(-(((u - 0.1) / 0.06) ** 2)) + v("b2") * Math.exp(-(((u - 0.3) / 0.06) ** 2)); R = Z * (n % 2 ? -1 : 1); Y = -Z; D = Math.min(1, Z); }
  else if (ty === "pulse") {
    const b = cyc(clamp(Number(lp.bpm) || 120, 10, 400) / 60, t + start - (Number(lp.ofs) || 0), Math.min(1, v("len"))), n = Math.floor(b), x = (b - n) / v("len");
    Z = x < 0.25 ? sin((Math.PI / 2) * (x / 0.25)) : x < 1 ? cos((Math.PI / 2) * ((x - 0.25) / 0.75)) ** 2 : 0; R = Z * (n % 2 ? -1 : 1); Y = -Z; D = Z;
  } else if (ty === "breathe") { ph = TAU * cyc(0.3); Z = 0.5 - 0.5 * cos(ph); R = X = sin(ph); Y = -Z; D = Z; }
  else if (ty === "blink") { D = Z = 0.5 - 0.5 * cos(TAU * cyc(1.2)); }
  else if (ty === "flicker") { D = Z = hash01(Math.floor(t * 12 * f) + 3) < v("rate") * a ? 1 : 0; }
  else if (ty === "breeze") { ph = TAU * cyc(0.9); R = sin(ph); X = sin(ph + 1); Y = sin(2 * ph); Z = 0.5 - 0.5 * cos(ph); }
  else if (ty === "focus") { D = Z = 0.5 - 0.5 * cos(TAU * cyc(0.5)); focus = a * v("bl") * Z; }
  const op = D == null ? 1 : 1 - Math.min(1, v("op") * (ty === "flicker" ? 1 : a)) * D;
  return { rot: r0 + R * v("ang") * a, sc: Math.max(0.01, 1 + Z * v("sz") * a), dx: X * v("mx") * w * a, dy: Y * v("my") * h * a, op, focus, pin: PIN_VEC[lp.pin || LOOP_PIN[ty] || "c"] || [0, 0] };
}
// キーフレーム k に付いた、このループの始まり・終わりの印("on" / "off")。1 つ目のループは k.lp、追加したループは自分の番号(id)ごとの k.lpm
export const loopMark = (k, lp) => (lp?.id ? k.lpm?.[lp.id] : k.lp);
// ループが動いている所か: 動き始めてからの秒数(止まっている所は null)。始まりと終わりは、ループごとに、キーフレームの印で決める。n: 何番目のループか
// lp.io = [[始まり, 終わり(null = 次の始まりまで。無ければ最後まで)], …](レイヤーの頭からの秒)があるときは、そちらで決める
export const loopIo = (lp) => (Array.isArray(lp?.io) && lp.io.length ? [...lp.io].sort((a, b) => a[0] - b[0]) : null);
export function loopT(o, t, lp = o?.loop, n = 0) {
  const io = loopIo(lp); if (io) { const q = io.filter((x) => x[0] <= t + 1e-6).pop(); return q && (q[1] == null || t < q[1] - 1e-6) ? t - q[0] : null; }
  const L = n && !lp?.id ? [] : (o?.kf || []).filter((k) => loopMark(k, lp)).sort((a, b) => a.t - b.t); if (!L.length) return t;
  let on = loopMark(L[0], lp) === "off" ? 0 : null;
  for (const k of L) if (k.t <= t + 1e-6) on = loopMark(k, lp) === "on" ? k.t : null;
  return on == null ? null : t - on;
}
/** レイヤー o のループを全部当てる(一文字ずつの物は charFx で) */
export function applyLoop(stt, o, t, cx, cy, w, h) {
  for (const [n, lp] of loopList(o?.loop).entries()) {
    if (o.kind === "text" && lp.perChar) continue;
    const tw = loopT(o, t, lp, n); if (tw == null) continue;
    const { rot, sc, dx, dy, op, focus, pin } = loopVals(lp, tw, w, h, (Number(o.start) || 0) + t - tw);
    if (focus) stt.blur = (stt.blur || 0) + BLUR_LOOP * focus;
    const rx = pin[0] * w, ry = pin[1] * h, b = (stt.rot * Math.PI) / 180;
    const rwx = rx * Math.cos(b) - ry * Math.sin(b), rwy = rx * Math.sin(b) + ry * Math.cos(b), th = (rot * Math.PI) / 180;
    const qx = (rwx * Math.cos(th) - rwy * Math.sin(th)) * sc, qy = (rwx * Math.sin(th) + rwy * Math.cos(th)) * sc;
    stt.rot += rot; stt.opacity *= op;
    cx += rwx - qx + dx; cy += rwy - qy + dy; w *= sc; h *= sc;
  }
  return [cx, cy, w, h];
}

// ---- 形で見せる効果(プレビュー)。2 つ以上は、重なった所だけを見せる
function shapePath(tr, p, w, h) {
  let d = "", open = false;
  const n = (v) => +v.toFixed(3), c = {
    beginPath() {}, closePath() { d += "Z"; open = false; }, moveTo(x, y) { d += `M${n(x)} ${n(y)}`; open = true; }, lineTo(x, y) { d += `${open ? "L" : "M"}${n(x)} ${n(y)}`; open = true; },
    rect(x, y, a, b) { d += `M${n(x)} ${n(y)}h${n(a)}v${n(b)}h${n(-a)}Z`; open = false; },
    arc(x, y, r, a0, a1) { const m = Math.max(2, Math.ceil(Math.abs(a1 - a0) * 16)); for (let i = 0; i <= m; i++) { const a = a0 + ((a1 - a0) * i) / m; this.lineTo(x + r * Math.cos(a), y + r * Math.sin(a)); } },
  };
  return { rule: clipShape(c, tr, p, 0, 0, w, h) || "nonzero", d: d || "M0 0" };
}
let clipSvg = null, clipNo = 0;
export function clipCss(trs, key, w, h, el) {
  const L = trs.filter(({ tr }) => CLIP_TYPES.has(tr.type) && !pcOn(tr, key));
  if (!L.length) return "";
  if (L.length === 1) { const { rule, d } = shapePath(L[0].tr, L[0].p, w, h); return `path(${rule}, "${d}")`; }
  if (!clipSvg?.isConnected) {
    clipSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    clipSvg.setAttribute("style", "position:absolute;width:0;height:0;overflow:hidden"); clipSvg.setAttribute("aria-hidden", "true"); document.body.appendChild(clipSvg);
  }
  let g = el._clp;
  if (!g || g.parentNode !== clipSvg) { g = el._clp = document.createElementNS("http://www.w3.org/2000/svg", "g"); clipSvg.appendChild(g); }
  const id = `cca-clp${clipNo = (clipNo + 1) % 1e6}`; // 毎回名前を変えて、必ず描き直させる
  g.innerHTML = L.map(({ tr, p }, i) => { const { rule, d } = shapePath(tr, p, w, h); return `<clipPath id="${id}_${i}"${i ? ` clip-path="url(#${id}_${i - 1})"` : ""}><path d="${d}" clip-rule="${rule}"/></clipPath>`; }).join("");
  return `url("#${id}_${L.length - 1}")`;
}

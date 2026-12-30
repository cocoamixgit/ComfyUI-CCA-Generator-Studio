// Unity の素材(.unitypackage・.anim・.controller)を読む。
// - .unitypackage は gzip で固めた tar。中は <guid>/asset・<guid>/pathname の組
// - .anim は Unity の YAML。人型(Humanoid)の筋肉の値の曲線を、人物のポーズ(poseToRaw の値)に直して、動き(cca-motion)にする
// - .controller は、状態の名前と使う .anim の対応だけ読む(動きの名前に使う)
// 筋肉の範囲は Unity の HumanTrait の既定値。値 0 の姿勢(T ポーズではない)からの角度として直す。
import { poseToRaw, fingerName } from "./cca_3d_doll.js";

const td = new TextDecoder();

// ---------------------------------------------------------------- .unitypackage
export async function readUnityPackage(file) {
  const buf = new Uint8Array(await new Response(file.stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
  const g = new Map(), str = (a, b) => td.decode(buf.subarray(a, b)).replace(/\0.*$/s, "");
  let pos = 0, longName = null;
  while (pos + 512 <= buf.length) {
    if (buf[pos] === 0) break;
    let name = str(pos, pos + 100);
    const size = parseInt(str(pos + 124, pos + 136).trim() || "0", 8) || 0, type = String.fromCharCode(buf[pos + 156] || 48);
    const prefix = str(pos + 345, pos + 500);
    if (prefix) name = prefix + "/" + name;
    const data = buf.subarray(pos + 512, pos + 512 + size);
    pos += 512 + Math.ceil(size / 512) * 512;
    if (type === "L") { longName = td.decode(data).replace(/\0.*$/s, ""); continue; }
    if (type === "x" || type === "g") { const m = /\d+ path=([^\n]*)\n/.exec(td.decode(data)); if (m) longName = m[1]; continue; }
    if (longName) { name = longName; longName = null; }
    if (type !== "0" && type !== "\0" && type !== "7") continue;
    const m = /^(?:\.\/)?([0-9a-f]{32})\/(asset|pathname|asset\.meta)$/.exec(name);
    if (!m) continue;
    if (!g.has(m[1])) g.set(m[1], { guid: m[1] });
    g.get(m[1])[m[2] === "asset.meta" ? "meta" : m[2]] = m[2] === "pathname" ? td.decode(data).split("\n")[0].trim() : data;
  }
  return [...g.values()].filter((e) => e.pathname && e.asset).map((e) => ({ guid: e.guid, path: e.pathname, name: e.pathname.split("/").pop(), data: e.asset, meta: e.meta ? td.decode(e.meta) : "" }));
}

// ---------------------------------------------------------------- .anim
const num = (s) => (/^-?inf/i.test(s) ? (s[0] === "-" ? -Infinity : Infinity) : parseFloat(s));
const unq = (s) => { s = s.trim(); if (s.startsWith('"')) { try { return JSON.parse(s); } catch { return s.slice(1, -1); } } return s.replace(/^'|'$/g, ""); };
export function parseAnim(text) {
  const name = unq(/\n  m_Name: (.*)/.exec(text)?.[1] || "clip");
  const rate = parseFloat(/\n  m_SampleRate: (.*)/.exec(text)?.[1]) || 60;
  const stop = parseFloat(/\n    m_StopTime: (.*)/.exec(text)?.[1]);
  const loop = /\n    m_LoopTime: 1/.test(text);
  const curves = new Map();
  const i = text.indexOf("\n  m_FloatCurves:");
  if (i >= 0) {
    const j = text.indexOf("\n  m_PPtrCurves:", i);
    const blocks = text.slice(i, j < 0 ? undefined : j).split(/\n  - (?:serializedVersion: 2\n    )?curve:/).slice(1);
    for (const b of blocks) {
      const attr = /\n    attribute: (.*)/.exec(b), path = /\n    path: (.*)/.exec(b);
      if (!attr) continue;
      const keys = [];
      for (const k of b.split(/\n      - (?:serializedVersion: \d+\n        )?time: /).slice(1)) {
        const t = num(k), v = /\n        value: (.*)/.exec(k), a = /\n        inSlope: (.*)/.exec(k), o = /\n        outSlope: (.*)/.exec(k);
        if (!v) continue;
        keys.push({ t, v: num(v[1]), i: a ? num(a[1]) : 0, o: o ? num(o[1]) : 0 });
      }
      if (keys.length) curves.set(`${unq(path?.[1] || "")}|${unq(attr[1])}`, keys);
    }
  }
  let len = isFinite(stop) ? stop : 0;
  for (const k of curves.values()) len = Math.max(len, k[k.length - 1].t);
  // 骨の向き・位置(m_EulerCurves・m_PositionCurves)。キーの間はまっすぐつなぐ
  const vec = new Map();
  for (const [sec, kind] of [["m_EulerCurves", "rot"], ["m_PositionCurves", "pos"]]) {
    const a = text.indexOf(`\n  ${sec}:`);
    if (a < 0) continue;
    const b = text.indexOf("\n  m_", a + 5);
    for (const blk of text.slice(a, b < 0 ? undefined : b).split(/\n  - curve:/).slice(1)) {
      const path = /\n    path: (.*)/.exec(blk);
      const keys = [...blk.matchAll(/\n\s+time: ([-\d.eE]+)\n\s+value: \{x: ([-\d.eE]+), y: ([-\d.eE]+), z: ([-\d.eE]+)\}/g)].map((m) => ({ t: +m[1], v: [+m[2], +m[3], +m[4]] }));
      if (path && keys.length) vec.set(`${kind}|${unq(path[1])}`, keys);
    }
  }
  for (const k of vec.values()) len = Math.max(len, k[k.length - 1].t);
  return { name, rate, len, loop, curves, vec };
}
// Unity の曲線と同じ Hermite でつなぐ。傾きが無限大の所は段差(次のキーまで値を保つ)
export function evalCurve(keys, t) {
  if (t <= keys[0].t) return keys[0].v;
  const n = keys.length;
  if (t >= keys[n - 1].t) return keys[n - 1].v;
  let a = 0;
  while (a < n - 2 && keys[a + 1].t <= t) a++;
  const k0 = keys[a], k1 = keys[a + 1], dt = k1.t - k0.t;
  if (dt <= 0 || !isFinite(k0.o) || !isFinite(k1.i)) return k0.v;
  const s = (t - k0.t) / dt, s2 = s * s, s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * k0.v + (s3 - 2 * s2 + s) * k0.o * dt + (-2 * s3 + 3 * s2) * k1.v + (s3 - s2) * k1.i * dt;
}

// ---------------------------------------------------------------- 人型の筋肉 → ポーズ
const MUSCLE_RE = /^(Spine|Chest|UpperChest|Neck|Head|Left|Right|Jaw|RootT|RootQ|LeftHand\.|RightHand\.)/;
export const isHumanoid = (anim) => [...anim.curves.keys()].some((k) => /^\|(Left Arm Down-Up|Right Arm Down-Up|Spine Front-Back|Left Upper Leg Front-Back|LeftHand\.Index\.1 Stretched)$/.test(k));
const rng = (v, lo, hi) => (v < 0 ? v * lo : v * hi); // 値 -1 → -lo 度, +1 → hi 度(lo・hi は大きさ)
const FING = ["Thumb", "Index", "Middle", "Ring", "Little"];
// 値 0 のときの指の曲がり(度)と、1 あたりの角度。Stretched は 1 でまっすぐ、マイナスで曲がる
const F0 = [[10, 10, 10], [50, 45, 45], [50, 45, 45], [50, 45, 45], [50, 45, 45]];
const FR = [[20, 37, 37], [50, 45, 45], [50, 45, 45], [50, 45, 45], [50, 45, 45]];
const SPR = [25, 20, 7.5, 7.5, 20];
function frameParams(get) {
  const p = {}, has = (...ns) => ns.some((n) => get(n) != null), g0 = (n) => get(n) ?? 0;
  for (const [k, nm] of [["sp", "Spine"], ["ch", "Chest"], ["nk", "Neck"], ["hd", "Head"]]) {
    const fb = k === "nk" || k === "hd" ? `${nm} Nod Down-Up` : `${nm} Front-Back`, lr = k === "nk" || k === "hd" ? `${nm} Tilt Left-Right` : `${nm} Left-Right`, tw = k === "nk" || k === "hd" ? `${nm} Turn Left-Right` : `${nm} Twist Left-Right`;
    if (!has(fb, lr, tw) && !(k === "ch" && has("UpperChest Front-Back", "UpperChest Left-Right", "UpperChest Twist Left-Right"))) continue;
    let b = -g0(fb) * 40, s = g0(lr) * 40, t = g0(tw) * 40;
    if (k === "ch") { b -= g0("UpperChest Front-Back") * 20; s += g0("UpperChest Left-Right") * 20; t += g0("UpperChest Twist Left-Right") * 20; }
    p[k] = [b, s, t];
  }
  for (const [S, L] of [["Left", "L"], ["Right", "R"]]) {
    if (has(`${S} Shoulder Down-Up`, `${S} Shoulder Front-Back`)) p["c" + L] = [rng(g0(`${S} Shoulder Down-Up`), 15, 30) + 15, g0(`${S} Shoulder Front-Back`) * 15];
    if (has(`${S} Arm Down-Up`, `${S} Arm Front-Back`, `${S} Arm Twist In-Out`)) p["a" + L] = [-40 + rng(g0(`${S} Arm Down-Up`), 60, 100), -g0(`${S} Arm Front-Back`) * 100 + 22, g0(`${S} Arm Twist In-Out`) * 90];
    if (has(`${S} Forearm Stretch`)) p["e" + L] = Math.max(0, 80 * (1 - g0(`${S} Forearm Stretch`)));
    if (has(`${S} Hand Down-Up`, `${S} Hand In-Out`, `${S} Forearm Twist In-Out`)) p["w" + L] = [-g0(`${S} Hand Down-Up`) * 80, g0(`${S} Hand In-Out`) * 40, g0(`${S} Forearm Twist In-Out`) * 90];
    if (has(`${S} Upper Leg Front-Back`, `${S} Upper Leg In-Out`, `${S} Upper Leg Twist In-Out`)) p["l" + L] = [30 - rng(g0(`${S} Upper Leg Front-Back`), 90, 50), -g0(`${S} Upper Leg In-Out`) * 60 + 3, g0(`${S} Upper Leg Twist In-Out`) * 60];
    if (has(`${S} Lower Leg Stretch`)) p["k" + L] = Math.max(0, 80 * (1 - g0(`${S} Lower Leg Stretch`)));
    if (has(`${S} Foot Up-Down`, `${S} Foot Twist In-Out`)) p["f" + L] = [g0(`${S} Foot Up-Down`) * 50, g0(`${S} Foot Twist In-Out`) * 30];
  }
  return p;
}
// 指は poseToRaw の手の形ではなく、関節ごとの値で入れる([0, 開き, -曲げ]。右は鏡)
function fingerRaw(get) {
  const out = {};
  for (const [S, L] of [["Left", "L"], ["Right", "R"]]) for (let i = 0; i < 5; i++) {
    const nm = `${S}Hand.${FING[i]}`;
    if (![1, 2, 3].some((j) => get(`${nm}.${j} Stretched`) != null) && get(`${nm}.Spread`) == null) continue;
    const sp = get(`${nm}.Spread`) ?? 0, sgn = i <= 2 ? -1 : 1;
    for (let j = 1; j <= 3; j++) {
      const v = get(`${nm}.${j} Stretched`) ?? 0;
      const curl = i === 0 ? F0[0][j - 1] - rng(v, FR[0][j - 1], FR[0][j - 1]) * (j === 1 ? 0.6 : 1) : F0[i][j - 1] - v * FR[i][j - 1];
      const r = [0, j === 1 ? sgn * (sp + 0.5) * SPR[i] : 0, -curl];
      out[fingerName(i, j, L)] = L === "R" ? [r[0], -r[1], -r[2]] : r;
    }
  }
  return out;
}
// Unity は左手系(x を反転すると three.js と同じ向き)。四元数 (x, -y, -z, w)
function quatToEuler(x, y, z, w) {
  [y, z] = [-y, -z];
  const d = Math.hypot(x, y, z, w) || 1; x /= d; y /= d; z /= d; w /= d;
  // XYZ の順(three.js の既定)
  const m11 = 1 - 2 * (y * y + z * z), m12 = 2 * (x * y - z * w), m13 = 2 * (x * z + y * w);
  const m22 = 1 - 2 * (x * x + z * z), m23 = 2 * (y * z - x * w), m32 = 2 * (y * z + x * w), m33 = 1 - 2 * (x * x + y * y);
  const ey = Math.asin(Math.max(-1, Math.min(1, m13)));
  let ex, ez;
  if (Math.abs(m13) < 0.9999999) { ex = Math.atan2(-m23, m33); ez = Math.atan2(-m12, m11); } else { ex = Math.atan2(m32, m22); ez = 0; }
  const R = 180 / Math.PI;
  return [ex * R, ey * R, ez * R];
}
// 動き(cca-motion)を作る。base は人物の今のポーズ(筋肉の無い所はこのまま)
// height: 人物の腰の高さ(m)。RootT は腰の高さを 1 とした値なので、これを掛けて位置にする
export function animToMotion(anim, { fps = 30, base = {}, height = 0.9 } = {}) {
  const C = new Map();
  for (const [k, keys] of anim.curves) { const [path, attr] = k.split("|"); if (!path && MUSCLE_RE.test(attr)) C.set(attr, keys); }
  const n = Math.max(1, Math.round(anim.len * fps) + 1), frames = [];
  const hasT = C.has("RootT.y"), hasQ = C.has("RootQ.w");
  let x0 = 0, z0 = 0;
  for (let f = 0; f < n; f++) {
    const t = f / fps, get = (nm) => { const k = C.get(nm); return k ? evalCurve(k, t) : null; };
    const p = frameParams(get);
    if (hasQ) p.b = quatToEuler(get("RootQ.x") ?? 0, get("RootQ.y") ?? 0, get("RootQ.z") ?? 0, get("RootQ.w") ?? 1);
    const raw = { ...base, ...poseToRaw(p), ...fingerRaw(get) };
    delete raw._hp;
    let pos = [0, 0, 0];
    if (hasT) {
      const X = -(get("RootT.x") ?? 0) * height, Z = (get("RootT.z") ?? 0) * height;
      if (f === 0) { x0 = X; z0 = Z; }
      pos = [X - x0, 0, Z - z0];
    }
    frames.push({ raw, p: pos, ry: 0, ...(hasT ? { rootY: (get("RootT.y") ?? 1) } : {}) });
  }
  return { kind: "cca-motion", v: 1, fps, ry0: 0, name: anim.name, loop: anim.loop, frames };
}

// ---------------------------------------------------------------- .controller
// 状態の名前と、その状態が使う .anim の guid
export function parseController(text) {
  const name = unq(/\n  m_Name: (.*)/.exec(text)?.[1] || "");
  const states = [];
  for (const doc of text.split(/\n--- !u!/)) {
    if (!/^1102 /.test(doc)) continue;
    const nm = /\n  m_Name: (.*)/.exec(doc), mo = /\n  m_Motion: \{fileID: (-?\d+), guid: ([0-9a-f]{32})/.exec(doc);
    if (nm && mo) states.push({ state: unq(nm[1]), guid: mo[2] });
  }
  return { name, states };
}

// ---------------------------------------------------------------- .mat と FBX の .meta
// Unity のマテリアルの名前・色・主な模様(_MainTex)の guid
export function parseMat(text) {
  const name = unq(/\n  m_Name: (.*)/.exec(text)?.[1] || "");
  const tex = /\n    - _MainTex:\n        m_Texture: \{fileID: \d+, guid: ([0-9a-f]{32})/.exec(text)?.[1] || /\n    - _BaseMap:\n        m_Texture: \{fileID: \d+, guid: ([0-9a-f]{32})/.exec(text)?.[1] || "";
  const c = /\n    - _Color: \{r: ([-\d.e]+), g: ([-\d.e]+), b: ([-\d.e]+), a: ([-\d.e]+)\}/.exec(text);
  return { name, tex, color: c ? [+c[1], +c[2], +c[3]] : null };
}
// FBX の .meta の externalObjects(FBX の中のマテリアル名 → Unity のマテリアルの guid)
export function fbxRemap(meta) {
  const out = new Map();
  for (const m of meta.matchAll(/- first:\n\s+type: UnityEngine:Material\n\s+assembly: [^\n]*\n\s+name: ([^\n]*)\n\s+second: \{fileID: \d+, guid: ([0-9a-f]{32})/g)) out.set(unq(m[1]), m[2]);
  return out;
}

// ---------------------------------------------------------------- 人型でない動き(表情・服の出し入れ・耳の骨など)
// そのモデル専用の値(どのメッシュの・どのブレンドシェイプか、どの物を出すか、どの骨をどう向けるか)
export function animState(anim, t = anim.len) {
  const out = { morph: [], vis: [], rot: [], pos: [] };
  for (const [k, keys] of anim.curves) {
    const [path, attr] = k.split("|");
    if (attr.startsWith("blendShape.")) out.morph.push([path, attr.slice(11), evalCurve(keys, t)]);
    else if (attr === "m_IsActive") out.vis.push([path, evalCurve(keys, t) > 0.5]);
  }
  const at = (keys) => { let i = 0; while (i < keys.length - 1 && keys[i + 1].t <= t) i++; const k0 = keys[i], k1 = keys[Math.min(i + 1, keys.length - 1)], d = k1.t - k0.t, u = d > 0 ? Math.min(1, Math.max(0, (t - k0.t) / d)) : 0; return k0.v.map((x, j) => x + (k1.v[j] - x) * u); };
  for (const [k, keys] of anim.vec || []) { const [kind, path] = [k.slice(0, 3), k.slice(4)]; out[kind].push([path, at(keys)]); }
  return out;
}
export const isModelAnim = (anim) => { const s = animState(anim); return s.morph.length + s.vis.length + s.rot.length > 0; };
// Unity の骨の向き(左手系・度・ZXY の順)を three.js の四元数 [x, y, z, w] に
export function unityEulerQuat([ex, ey, ez]) {
  const R = Math.PI / 360, cx = Math.cos(ex * R), sx = Math.sin(ex * R), cy = Math.cos(ey * R), sy = Math.sin(ey * R), cz = Math.cos(ez * R), sz = Math.sin(ez * R);
  // q = qY * qX * qZ
  const x = cy * sx * cz + sy * cx * sz, y = sy * cx * cz - cy * sx * sz, z = cy * cx * sz - sy * sx * cz, w = cy * cx * cz + sy * sx * sz;
  return [x, -y, -z, w];
}
const FACE_RULES = [
  [/heart|melt|うっとり/i, "relaxed", 1], [/smile|joy|笑|><|star|ikisugi|hachu_maru/i, "happy", 1], [/eye_close|にこ/i, "happy", 0.8],
  [/anger|angry|怒|jito|narrow|kyoro|ジト/i, "angry", 0.6], [/pien|sorrow|sad|困|悲|upset|sick|泣/i, "sad", 1],
  [/rod|white|surprise|驚|big|びっくり|hachu/i, "surprised", 0.8], [/relax|穏/i, "relaxed", 1],
];
const MOUTH_RULES = [[/^(a|あ|aa|mouth_a)$/i, "aa"], [/^(i|い|ih)$/i, "ih"], [/^(u|う|ou)$/i, "ou"], [/^(e|え|ee)$/i, "ee"], [/^(o|お|oh)$/i, "oh"], [/□|口開|open|tooth/i, "aa"], [/▲|△|o_big/i, "oh"], [/∧|ω|~|〜/i, "ou"], [/grin|歯/i, "ee"]];
export function faceFromAnim(anim) {
  const st = animState(anim), sc = {}, mo = {};
  let close = 0, cl = 0, cr = 0, any = false;
  for (const [, n, w0] of st.morph) {
    const w = Math.max(0, Math.min(1, w0 / 100));
    if (w < 0.05 || /shadow|highlight|^all_|breast|_off$|off$/i.test(n)) continue;
    const mr = MOUTH_RULES.find(([re]) => re.test(n)), fr = !mr || /smile/i.test(n) ? FACE_RULES.find(([re]) => re.test(n)) : null;
    if (!mr && !fr && !/blink|まばたき|wink|ウィンク|eye_close/i.test(n)) continue;
    any = true;
    if (/^(blink|まばたき|eye_close)$/i.test(n)) close = Math.max(close, w);
    if (/(smile|wink|close|ウィンク).*(\.l|_l|左)$/i.test(n)) cl = Math.max(cl, w);
    else if (/(smile|wink|close|ウィンク).*(\.r|_r|右)$/i.test(n)) cr = Math.max(cr, w);
    if (fr && !/^eyebrows/i.test(n)) sc[fr[1]] = Math.max(sc[fr[1]] || 0, w * fr[2]);
    else if (fr) sc[fr[1]] = Math.max(sc[fr[1]] || 0, w * fr[2] * 0.6);
    if (mr) mo[mr[1]] = Math.max(mo[mr[1]] || 0, w);
  }
  if (!any) return null;
  const top = Object.entries(sc).sort((a, b) => b[1] - a[1])[0], mt = Object.entries(mo).sort((a, b) => b[1] - a[1])[0];
  const eyes = cl > 0.5 && cr < 0.5 ? "blinkLeft" : cr > 0.5 && cl < 0.5 ? "blinkRight" : close > 0.5 && !top ? "blink" : "open";
  // ウインクは、笑顔にすると両目が閉じてしまうので、表情はふつうのまま片目だけ閉じる。口は人物の口の形のほうが大きく開くので控えめに
  if (eyes === "blinkLeft" || eyes === "blinkRight") return { exp: "neutral", amt: 1, eyes, mouth: mt ? mt[0] : "", mAmt: mt ? Math.round(Math.max(0.15, mt[1] * 0.55) * 100) / 100 : 0.5 };
  return { exp: top ? top[0] : "neutral", amt: top ? Math.round(Math.min(1, Math.max(0.4, top[1])) * 100) / 100 : 1, eyes, mouth: mt ? mt[0] : "", mAmt: mt ? Math.round(Math.max(0.15, mt[1] * 0.55) * 100) / 100 : 0.5 };
}

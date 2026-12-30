// 首まわりの共通の処理。首まわりに関わるものは、この neck フォルダの中だけで完結します。
//   ・形ごとの数値(名前・深さ d・幅 w・後ろの深さ b・追加の数値 extra)は、3d_ccapack/pattern/neck/ の 1 形 1 ファイル
//   ・形を切り取る処理(切り込みの深さ・肩を出す形・肩ひも・肩の穴・斜めの線)は、このファイル
// web/cca_3d_doll.js の tplTop は、ここの NECK_KINDS と makeNeck を呼ぶだけです。
let NECKS = [];
try { NECKS = (await import(new URL("../../../../cca_generator/3d_ccapack/pattern/neck/index.js", import.meta.url).href)).default || []; } catch (e) { console.warn("[CCA 3D] neck patterns", e); }
if (!NECKS.length) NECKS = [{ id: "round", name: "ラウンドネック", d: 0.13, w: 0.36, b: 0.04 }];

const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// 画面の「首まわり」の選択肢 [id, 名前]。並びは index.js の並びです
export const NECK_KINDS = NECKS.map((x) => [x.id, x.name]);
// 形ごとの数値。d: 前の切り込みの深さ(首の付け根から、胴の長さに対する割合) w: 幅(肩幅に対する割合) b: 後ろの深さ。そのほかは各形の extra
export const NECK_DEF = Object.fromEntries(NECKS.map((x) => [x.id, { d: x.d, w: x.w, b: x.b, ...(x.extra || {}) }]));

// it: 服の設定(nk: 形 nd: 深さの倍率 nw: 幅の倍率)  dfNk: 服の種類ごとの初めの形  env: { D: 胴の長さ, nkY: 首の付け根の高さ }
// 返す値: neckBody: 首の骨の重みを服の範囲に入れる量  cut(u, y, front, wA, tA): 首まわりで切る線の値(> 0 の側を残す)
//        armOff(wA, sl): 袖なしのとき腕の点を落とすか
export function makeNeck(it, dfNk, env) {
  const { D, nkY } = env;
  const kind = NECK_DEF[it.nk || dfNk] ? it.nk || dfNk : "round", K = NECK_DEF[kind];
  const nd = K.d * (+(it.nd ?? 1)), nw = K.w * (+(it.nw ?? 1)), nb = K.b * (+(it.nd ?? 1));
  const strap = kind === "cami" ? 0.07 : kind === "halter" ? 0.09 : 0, bare = /^(tube|off|cami|halter|one|heart|slant)$/.test(kind);
  const y0 = nkY - D * 0.03;
  // 前の切り込みの深さ(u: 体の中心からの横の位置を肩幅で割ったもの)
  const depth = (u, front) => {
    const a = Math.abs(u), w = Math.max(0.05, nw);
    if (!front) return kind === "high" ? nb * D : a < w ? nb * D * Math.sqrt(Math.max(0, 1 - (a / w) ** 2)) : 0;
    switch (kind) {
      case "v": case "deepv": return nd * D * Math.max(0, 1 - a / w);
      case "square": return nd * D * (1 - ss(w - 0.06, w, a));
      case "heart": return nd * D * (0.55 + 0.45 * Math.abs(Math.cos(Math.PI * Math.min(1, a / w)))) * (1 - ss(w - 0.08, w, a)) * (a < 0.05 ? 1 + (0.05 - a) * 6 : 1);
      case "boat": return nd * D * (1 - ss(w - 0.15, w, a));
      // クイーンアン: まっすぐなVと、丸い皿の形の真ん中の形。真ん中が深く、肩に向かってなだらかに上がる
      case "queen": return nd * D * (0.5 * Math.max(0, 1 - a / w) + 0.5 * (1 - ss(0, w, a)));
      // カシュクール: Vの先を、真ん中から tip だけ横にずらす(左右で斜面の長さが変わる)。重なりそのものは作れない
      case "cross": { const tp = K.tip ?? 0.2; return nd * D * Math.max(0, u > tp ? 1 - (u - tp) / Math.max(0.05, w - tp) : 1 - (tp - u) / (w + tp)); }
      case "high": return nd * D;
      default: return a < w ? nd * D * Math.sqrt(Math.max(0, 1 - (a / w) ** 2)) : 0;
    }
  };
  const cut = (u, y, front, wA, tA) => {
    // 首まわりの線より上を切る
    let yc = y0 - depth(u, front);
    if (kind === "high") yc = nkY + D * 0.1;
    // 肩を出す形: 前も後ろも同じ高さの線(ハートカットは胸の上で山になり、真ん中で下がる。斜めえりは左右で高さが変わる)
    if (bare) {
      const a = Math.abs(u), w = Math.max(0.1, nw);
      yc = y0 - D * (kind === "off" ? 0.14 : kind === "slant" ? (K.s0 ?? 0.14) + (K.s1 ?? 0.12) * Math.max(-1, Math.min(1, u)) : 0.26) - (nd - K.d) * D * 0.5;
      if (kind === "heart" && front) yc += D * (0.08 * Math.sin(Math.PI * Math.min(1, a / (w * 0.9))) - 0.06 * Math.max(0, 1 - a / 0.12));
    }
    if (kind === "one" && u > 0.1) yc = Math.max(yc, y0 + D * 0.05);
    let fN = yc - y;
    // 腕は線の高さではなく、付け根からの長さで切る(オフショルダーは袖を残す。ほかの肩を出す形は腕を出す)
    if (bare && wA > 0.3) fN = kind === "off" ? (tA - 0.1) * D * 0.6 : -D;
    // コールドショルダー: 肩の上を楕円に抜く(hu: 中心の横の位置 hw: 横の半径 hr: 縦の半径)。腕の下側と袖は残る
    if (kind === "cold") { const e = Math.hypot((Math.abs(u) - (K.hu ?? 0.85)) / (K.hw ?? 0.45), (y - (y0 - D * 0.05)) / (D * (K.hr ?? 0.1))); fN = Math.min(fN, (e - 1) * D * 0.06); }
    // 肩ひも(キャミソール・ホルター)
    if (strap > 0) { const sx = kind === "halter" ? 0.18 + ((y0 - y) / D) * 0.6 : 0.42, du = Math.abs(Math.abs(u) - sx); if (y > yc - D * 0.02 && wA < 0.3 && (kind === "halter" || y < y0 + D * 0.08)) fN = Math.max(fN, (strap - du) * D * 0.5); }
    return fN;
  };
  return { kind, neckBody: kind === "high" ? 1 : 0, cut, armOff: (wA, sl) => wA > 0.3 && sl <= 0.01 && kind !== "off" };
}

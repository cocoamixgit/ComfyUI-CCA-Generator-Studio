// 服のパターン: 雪の衣装
// 3D 編集の「服のセット」で使う服の定義です。
//   t: "own"  人物の VRM に入っている服の部品(CCA(標準サイズ)と CCA(ちび)に入っています)。このセットを選んだときだけ出します
//   g: 部品の名前(VRM の材質の名前 <頭>_<g>_<番号>_CLOTH の g)  n: 一覧に出す名前  c: 色  hk: 付けたときに隠す、人物の同じ種類の部品
export default {
  id: "snow",
  name: "雪の衣装",
  parts: [
    { t: "own", g: "SnowKnitTop", n: "ニットのトップス", hk: ["topL", "dressdeco"] },
    { t: "own", g: "SnowCapelet", n: "ケープ" },
    { t: "own", g: "SnowUnderskirt", n: "アンダースカート", hk: ["skirt"] },
    { t: "own", g: "SnowPetticoat", n: "ペチコート" },
    { t: "own", g: "SnowOverskirt", n: "オーバースカート" },
    { t: "own", g: "SnowWaistRibbon", n: "腰のリボン" },
    { t: "own", g: "SnowLegwear", n: "タイツ", hk: ["tights", "socks"] },
    { t: "own", g: "SnowBoots", n: "ブーツ", hk: ["shoes", "shoedeco"] },
    { t: "own", g: "SnowHeadwear", n: "ヘッドドレス", hk: ["headdress"] },
    { t: "own", g: "SnowCatEars", n: "猫耳", hk: ["catears"] },
    { t: "own", g: "SnowTail", n: "しっぽ", hk: ["tail"] },
  ],
};

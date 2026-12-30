// Irodori-TTS v5 の「タグ一覧」。押すと、プロンプトのカーソルの位置にタグを入れる。
//  言葉は、配布元の docs/tags.csv(学習データに多かった言い方の一覧)・docs/tag_examples.md・docs/inference.md から選んだ物(https://github.com/Aratako/Irodori-TTS)
//  v5 のタグは英語だけ。日本語のタグは読み上げられることがあり、絵文字は使えない
const SAY = "say", SOUND = "sound", WRAP = "wrap";
export const TTS_TAGS = [
  ["気持ち", SAY, [["落ち着いて", "calm"], ["明るく", "cheerful"], ["元気いっぱい", "cheerful and energetic"], ["うれしそうに", "delighted"], ["わくわくして", "excited"], ["楽しげに", "playful"], ["やさしく", "gentle"], ["あたたかく", "warm"],
    ["安心させるように", "reassuring"], ["はげまして", "encouraging"], ["ほっとして", "relieved"], ["感心して", "impressed"], ["得意げに", "smug"], ["からかって", "teasing"], ["甘えて", "coaxing"], ["照れて", "shy"], ["恥ずかしそうに", "embarrassed"],
    ["あたふたして", "flustered"], ["ためらいがちに", "hesitant"], ["心配そうに", "worried"], ["不安そうに", "anxious"], ["こわがって", "fearful"], ["あわてて", "panicked"], ["驚いて", "startled"], ["戸惑って", "confused"], ["疑って", "suspicious"],
    ["悲しそうに", "sorrowful"], ["涙声で", "tearful"], ["なつかしそうに", "wistful"], ["お願いするように", "pleading"], ["申し訳なさそうに", "apologetic"], ["あきらめて", "resigned"], ["疲れて", "weary"], ["眠そうに", "sleepy"], ["すねて", "sulky"],
    ["あきれて", "exasperated"], ["いらいらして", "irritated"], ["怒って", "angry"], ["激しく怒って", "furious"], ["冷たく", "cold"], ["見下して", "contemptuous"], ["おどすように", "menacing"], ["真剣に", "serious"], ["自信たっぷりに", "confident"],
    ["決意をこめて", "determined"], ["考えながら", "thoughtful"]]],
  ["声・話し方", SAY, [["ふだんの会話", "conversational"], ["くだけて", "casual"], ["ていねいに", "polite"], ["淡々と", "matter-of-fact"], ["にこやかに", "smiling tone"], ["笑いながら話す", "laughing through speech"], ["息まじり", "breathy"], ["息を切らして", "breathless"],
    ["ひそひそ声", "hushed"], ["静かに", "quiet"], ["大声で", "shouting"], ["泣き叫んで", "crying out"], ["低い声", "low"], ["高い声", "high-pitched"], ["震え声", "trembling"], ["かすれ声", "raspy"], ["しぼり出す声", "strained"], ["こもった声", "muffled"],
    ["ぼそぼそ", "mumbled"], ["どもって", "stammering"], ["早口で", "rapid"], ["のばして", "drawn-out"], ["ろれつが回らない", "slurred"], ["命令口調", "commanding"], ["芝居がかって", "theatrical"], ["感情を出さずに", "deadpan"]]],
  ["朗読・ナレーション", SAY, [["落ち着いた朗読", "calm, measured narration"], ["やさしい読み聞かせ", "gentle narrative tone"], ["真面目な朗読", "serious narration"], ["劇的な朗読", "dramatic narration"], ["緊張感のある朗読", "tense narration"], ["ひっそりした朗読", "hushed narration"],
    ["重く暗い朗読", "somber narration"], ["思い出を語る", "reflective narration"], ["ニュース", "composed, professional newsreading tone"]]],
  ["間", SOUND, [["短い間", "brief pause"], ["間", "pause"], ["長い間", "long pause"], ["ためる間", "dramatic pause"], ["言いよどむ", "brief hesitation"]]],
  ["息・ため息", SOUND, [["息を吸う", "soft inhale"], ["鋭く息を吸う", "sharp inhale"], ["震えて息を吸う", "shaky inhale"], ["息を吐く", "soft exhale"], ["長く息を吐く", "long breathy exhale"], ["はっと息をのむ", "sharp gasp"], ["小さく息をのむ", "soft gasp"], ["息切れ", "panting"],
    ["小さなため息", "soft sigh"], ["ため息", "breathy sigh"], ["長いため息", "long breathy sigh"], ["疲れたため息", "weary sigh"], ["安心のため息", "long breathy sigh of relief"]]],
  ["笑い・泣き・声", SOUND, [["くすくす笑う", "soft breathy giggle"], ["ふっと笑う", "soft breathy chuckle"], ["声を出して笑う", "laughing"], ["鼻をすする", "sniffle"], ["しゃくり上げる", "sobbing gasp"], ["声をつまらせて泣く", "choked sob"], ["うーんと考える", "soft thinking hum"],
    ["ふんふんと声を出す", "soft closed-mouth hum"], ["悲鳴", "high-pitched shriek"], ["うめき声", "strained groan"], ["力む声", "short strained grunt"]]],
  ["吐息・色っぽい声", SOUND, [["恥じらって息まじり", "shy, breathy", SAY], ["お願いするように息まじり", "breathy, pleading", SAY], ["息を切らして震える", "breathless, trembling", SAY], ["親密に", "intimate", SAY], ["色っぽく", "seductive", SAY], ["切なく求めて", "yearning", SAY],
    ["やわらかいあえぎ", "soft breathy moan"], ["あえぎ", "breathy moan"], ["高いあえぎ", "high-pitched breathy moan"], ["震えるあえぎ", "trembling breathy moan"], ["長くのびるあえぎ", "drawn-out breathy moan"], ["声にならない声", "soft breathy whimper"], ["荒い息", "rapid breathy panting"],
    ["震える吐息", "shaky breathy sigh"], ["長い吐息", "long trembling sigh"]]],
  ["口の音(後ろの物ほど効きにくい)", SOUND, [["唇を鳴らす", "lip smack"], ["ぬれた唇の音", "wet lip smack"], ["キスの音", "kissing sound"], ["ぬれたキスの音", "wet kissing sound"], ["ぬれた口の音", "wet mouth sound"], ["口と舌のぬれた音", "wet mouth and tongue sounds"], ["ぬれた口の音と吐息", "wet mouth sound and breathy sigh"], ["やわらかいキスの音", "soft kissing sound"], ["つばを飲む", "audible gulp"], ["飲み込む", "audible swallow"], ["舌打ち", "sharp tongue click"], ["いらだった舌打ち", "irritated tongue click"], ["口をカチッと鳴らす", "soft mouth click"]]],
  ["効きにくいことがある音", SOUND, [["せき", "coughing"], ["せきばらい", "throat clear"], ["あくび", "yawning"], ["鼻で笑う", "breathy scoff"]]],
  ["囲んだ所だけ変える", WRAP, [["やわらかく", "soft"], ["ささやく", "whisper"], ["ゆっくり", "slow"], ["速く", "fast"], ["力強く", "forceful"], ["強調する", "emphasis"], ["1 語だけ強く", "stress"]]],
];
const SAYS = new Set(TTS_TAGS.filter((g) => g[1] === SAY).flatMap((g) => g[2].flatMap((x) => x[1].split(", ")))).add("intimate").add("seductive").add("yearning");

/** タグを入れたあとの文とカーソルの位置 */
export function putTag(text, start, end, kind, tag) {
  const a = text.slice(0, start), b = text.slice(end), sel = text.slice(start, end);
  if (kind === WRAP) { const o = a + `<${tag}>`; return { text: `${o}${sel}</${tag}>${b}`, pos: sel ? o.length + sel.length + tag.length + 3 : o.length }; }
  // 話し方を続けて押したときは、1 つの [ ] にまとめる
  const m = kind === SAY && !sel && a.match(/\[([^[\]]+)\]$/), had = m ? m[1].split(/,\s*/) : [];
  if (m && had.every((x) => SAYS.has(x))) {
    const add = tag.split(", ").filter((x) => !had.includes(x)), o = `${a.slice(0, m.index)}[${[...had, ...add].join(", ")}]`;
    return { text: o + b, pos: o.length };
  }
  const o = `${a}[${tag}]`;
  return { text: o + sel + b, pos: o.length };
}

export const ttsTagsHtml = () => `
        <div class="words foldbox hide" id="cca-ttstags"><div class="hint">押すと、プロンプトのカーソルの位置に入ります。話し方のタグは文の頭に、音のタグは鳴らしたい所(「、」「。」「…」のあと)に入れます。話し方を続けて押すと、1 つの [ ] にまとまります(2〜3 個まで)。10 秒の文で、朗読や会話は 1〜2 個、演技は 3〜4 個が目安です。</div>
          <div id="cca-ttstags-box"></div>
          <div class="hint">「囲んだ所だけ変える」は、文字を選んでから押します。タグは英語で書きます(日本語のタグは、読み上げられることがあります。絵文字は効きません)。</div></div>`;

export function initTtsTags({ root, T, esc, caretOf, value, putText }) {
  const btn = root.querySelector("#cca-ttstags-btn"), pane = root.querySelector("#cca-ttstags"), box = root.querySelector("#cca-ttstags-box"), wc = root.querySelector("#cca-wc-btn");
  // ワイルドカードの一覧と、同時には開かない
  wc.addEventListener("click", () => { if (!pane.classList.contains("hide")) close(root); });
  btn.onclick = () => {
    const on = pane.classList.contains("hide");
    if (on && !root.querySelector("#cca-wc").classList.contains("hide")) wc.click();
    if (on && !box.childElementCount) {
      box.innerHTML = TTS_TAGS.map(([title, kind, list]) => `<h5>${esc(T(title))}</h5><div class="chips">${list.map(([ja, tag, own]) => {
        const say = T(ja), t = kind === WRAP ? `<${tag}>` : `[${tag}]`;
        return `<button class="chip" data-kind="${own || kind}" data-tag="${esc(tag)}" title="${esc(t)}">${esc(say === tag ? t : say)}</button>`;
      }).join("")}</div>`).join("");
      for (const b of box.querySelectorAll("[data-tag]")) {
        b.onmousedown = (e) => e.preventDefault();
        b.onclick = async () => { const cur = value(), r = putTag(cur, ...caretOf("positive", cur), b.dataset.kind, b.dataset.tag); await putText("positive", r.text, r.pos); };
      }
    }
    if (!on) return close(root);
    pane.classList.remove("hide"); btn.classList.add("on"); btn.setAttribute("aria-expanded", "true");
  };
}
function close(root) {
  root.querySelector("#cca-ttstags").classList.add("hide");
  const btn = root.querySelector("#cca-ttstags-btn"); btn.classList.remove("on"); btn.setAttribute("aria-expanded", "false");
}
export function showTtsTags(root, on) {
  const btn = root.querySelector("#cca-ttstags-btn"); if (!btn) return;
  btn.classList.toggle("hide", !on);
  if (!on) close(root);
}

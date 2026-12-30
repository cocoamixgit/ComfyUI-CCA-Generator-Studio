// Music and video: the player bar, playlists (repeat / one track / shuffle), lyrics and the visualizer.
import { $, $$, esc, T, jget, fileUrl, thumbUrl, fmtTime, setting, saveSetting, clamp, toast, autoHide, dragMoveWindow } from "./vw_util.js";
import { startShader, isShaderViz, vizOptions, vizCfg } from "./vw_viz.js";

const REPEAT = [["off", "🔁", "繰り返さない"], ["all", "🔁", "全部を繰り返す"], ["one", "🔂", "1 曲を繰り返す"]];
export { vizOptions };

// ---------------------------------------------------------------- lyrics (.lrc next to the file, a .txt with the same name, or the tag)
export function parseLrc(text) {
  const out = [];
  for (const line of String(text || "").split(/\r?\n/)) {
    const tags = [...line.matchAll(/\[(\d+):(\d+(?:[.:]\d+)?)\]/g)];
    if (!tags.length) continue;
    const words = line.replace(/\[[^\]]*\]/g, "").trim();
    for (const m of tags) out.push({ t: +m[1] * 60 + parseFloat(m[2].replace(":", ".")), text: words });
  }
  return out.sort((a, b) => a.t - b.t);
}
const lyricsCache = new Map();
export function lyricsOf(path) {
  if (!lyricsCache.has(path)) lyricsCache.set(path, jget(`/viewer/lyrics?path=${encodeURIComponent(path)}`).catch(() => ({ text: "" })));
  return lyricsCache.get(path);
}


// ---------------------------------------------------------------- the shared sound graph, the equalizer and resuming
let ctxShared = null;
export function audioCtx() {
  if (!ctxShared) ctxShared = new (window.AudioContext || window.webkitAudioContext)();
  if (ctxShared.state === "suspended") ctxShared.resume().catch(() => { });
  return ctxShared;
}
export const EQ_FREQ = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
export const EQ_PRESETS = [
  ["flat", "フラット", [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]], ["bass", "低音を強く", [7, 6, 5, 3, 1, 0, 0, 0, 0, 0]],
  ["treble", "高音を強く", [0, 0, 0, 0, 0, 1, 3, 5, 6, 7]], ["vocal", "声を聞きやすく", [-3, -2, -1, 1, 3, 4, 4, 2, 0, -1]],
  ["loud", "ドンシャリ", [6, 5, 3, 0, -2, -2, 0, 3, 5, 6]], ["soft", "やわらかく", [2, 2, 1, 0, 0, -1, -2, -3, -4, -5]],
];
const eqCfg = () => { const e = setting("eq", {}); return { on: !!e.on, preset: e.preset || "flat", gains: Array.isArray(e.gains) && e.gains.length === 10 ? e.gains.map(Number) : EQ_PRESETS[0][2].slice(), custom: Array.isArray(e.custom) && e.custom.length === 10 ? e.custom.map(Number) : e.preset === "custom" && Array.isArray(e.gains) ? e.gains.map(Number) : null }; };
const eqChains = new Set();
export function makeEq(ctx) {
  const f = EQ_FREQ.map((hz, i) => {
    const b = ctx.createBiquadFilter();
    b.type = i === 0 ? "lowshelf" : i === EQ_FREQ.length - 1 ? "highshelf" : "peaking";
    b.frequency.value = hz; b.Q.value = 1.1;
    return b;
  });
  for (let i = 0; i < f.length - 1; i++) f[i].connect(f[i + 1]);
  const c = { input: f[0], output: f[f.length - 1], apply() { const e = eqCfg(); f.forEach((b, i) => { b.gain.value = e.on ? clamp(e.gains[i], -12, 12) : 0; }); } };
  c.apply();
  eqChains.add(c);
  return c;
}
export async function eqDialog() {
  const { dialog } = await import("./vw_util.js");
  const e = eqCfg();
  const box = document.createElement("div");
  box.innerHTML = `<div class="row"><label><input type="checkbox" data-e="on" ${e.on ? "checked" : ""}> ${esc(T("イコライザーを使う"))}</label>
      <label class="f">${esc(T("プリセット"))}<select data-e="preset">${EQ_PRESETS.map(([k, n]) => `<option value="${k}" ${e.preset === k ? "selected" : ""}>${esc(T(n))}</option>`).join("")}<option value="custom" ${e.preset === "custom" ? "selected" : ""}>${esc(T("自分で調整"))}</option></select></label></div>
    <div class="eqs" style="display:flex;gap:6px;justify-content:space-between;align-items:flex-end;height:180px;margin-top:8px">${EQ_FREQ.map((hz, i) => `<label style="display:flex;flex-direction:column;align-items:center;gap:4px;font-size:11px">
      <span data-ev="${i}">${e.gains[i] > 0 ? "+" : ""}${e.gains[i]}</span><input type="range" data-g="${i}" min="-12" max="12" step="1" value="${e.gains[i]}" style="writing-mode:vertical-lr;direction:rtl;height:120px;width:22px">
      <span>${hz >= 1000 ? hz / 1000 + "k" : hz}</span></label>`).join("")}</div>
    <p class="note">${esc(T("音楽と動画の両方に使います(dB)。"))}</p>`;
  const save = (patch) => { saveSetting("eq", { ...eqCfg(), ...patch }); for (const c of eqChains) c.apply(); };
  box.addEventListener("input", (ev) => {
    const g = ev.target.dataset.g;
    if (g != null) {
      const gains = eqCfg().gains; gains[+g] = +ev.target.value;
      box.querySelector(`[data-ev="${g}"]`).textContent = `${gains[+g] > 0 ? "+" : ""}${gains[+g]}`;
      box.querySelector("[data-e=preset]").value = "custom";
      save({ gains, custom: gains.slice(), preset: "custom", on: true });
      box.querySelector("[data-e=on]").checked = true;
    }
  });
  box.addEventListener("change", (ev) => {
    const k = ev.target.dataset.e;
    if (k === "on") save({ on: ev.target.checked });
    else if (k === "preset") {
      const p = EQ_PRESETS.find((x) => x[0] === ev.target.value);
      const c = p ? p[2] : eqCfg().custom;
      if (!c) return save({ preset: "custom" });
      save({ preset: ev.target.value, gains: c.slice(), on: true });
      box.querySelector("[data-e=on]").checked = true;
      c.forEach((v, i) => { box.querySelector(`[data-g="${i}"]`).value = v; box.querySelector(`[data-ev="${i}"]`).textContent = `${v > 0 ? "+" : ""}${v}`; });
    }
  });
  await dialog({ title: T("イコライザー"), body: box, float: true, buttons: [{ k: "ok", label: T("閉じる"), primary: true }] });
}

// resuming: videos, and sounds of 10 minutes or longer, start where they were stopped
let posTimer = 0;
export function resumeAt(path, dur, isVideo) {
  if (!setting("resume", true) || !(dur > 0) || (!isVideo && dur < 600)) return 0;
  const t = +(setting("mediaPos", {})[path] || 0);
  return t > 5 && t < dur - 5 ? t : 0;
}
export function rememberPos(path, t, dur, now = false) {
  if (!path || !(dur > 0)) return;
  const write = () => {
    const all = { ...setting("mediaPos", {}) };
    delete all[path];
    if (t > 5 && t < dur - 5) all[path] = Math.round(t);
    const ks = Object.keys(all);
    for (const k of ks.slice(0, Math.max(0, ks.length - 300))) delete all[k];
    saveSetting("mediaPos", all);
  };
  clearTimeout(posTimer);
  if (now) write(); else posTimer = setTimeout(write, 3000);
}

// ---------------------------------------------------------------- the player
const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];
class Player {
  constructor() {
    this.audio = new Audio();
    this.audio.preload = "auto";
    this.list = [];
    this.i = -1;
    this.bar = null;
    this.listeners = new Set();
    this.ctx = null;
    this.analyser = null;
    this.ab = [];
    this.audio.addEventListener("ended", () => this.ended());
    this.audio.addEventListener("timeupdate", () => {
      if (this.ab.length === 2 && this.audio.currentTime >= this.ab[1]) this.audio.currentTime = this.ab[0];
      if (this.cur) rememberPos(this.cur.path, this.audio.currentTime, this.audio.duration);
    });
    this.audio.addEventListener("loadedmetadata", () => {
      const r = this.cur ? resumeAt(this.cur.path, this.audio.duration, false) : 0;
      if (r) { this.audio.currentTime = r; toast(T("続きから再生します({0})", fmtTime(r)), "info", 6000, { label: T("はじめから"), run: () => { this.audio.currentTime = 0; } }); }
    });
    for (const ev of ["play", "pause", "timeupdate", "loadedmetadata", "volumechange"]) this.audio.addEventListener(ev, () => this.emit(ev));
  }
  get cur() { return this.list[this.i] || null; }
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(ev) { this.paint(ev); for (const fn of this.listeners) { try { fn(ev); } catch (e) { console.error(e); } } }
  ensureGraph() {
    if (this.ctx) { if (this.ctx.state === "suspended") this.ctx.resume(); return; }
    try {
      this.ctx = audioCtx();
      const src = this.ctx.createMediaElementSource(this.audio);
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 2048;
      this.analyser.smoothingTimeConstant = 0.8;
      this.eq = makeEq(this.ctx);
      src.connect(this.eq.input);
      this.eq.output.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
    } catch (e) { console.warn("[viewer] audio graph", e); }
  }
  playList(list, i = 0) {
    this.list = list.slice();
    this.play(clamp(i, 0, list.length - 1));
  }
  play(i) {
    if (!this.list.length) return;
    this.i = i;
    this.ab = [];
    this.audio.src = fileUrl(this.cur.path);
    this.audio.volume = setting("volume", 0.8);
    this.audio.playbackRate = setting("audioSpeed", 1);
    this.ensureGraph();
    this.audio.play().catch((e) => toast(e.message, "error"));
    this.emit("track");
  }
  toggle() {
    if (!this.cur) return;
    this.ensureGraph();
    if (this.audio.paused) this.audio.play(); else this.audio.pause();
  }
  nextIndex(d = 1) {
    const n = this.list.length;
    if (!n) return -1;
    if (setting("shuffle", false) && n > 1) {
      let j;
      do j = Math.floor(Math.random() * n); while (j === this.i);
      return j;
    }
    const j = this.i + d;
    if (j >= n || j < 0) return setting("repeat", "all") === "all" ? (j + n) % n : -1;
    return j;
  }
  next() { const j = this.nextIndex(1); if (j >= 0) this.play(j); }
  prev() {
    if (this.audio.currentTime > 3) { this.audio.currentTime = 0; return; }
    const j = this.nextIndex(-1); if (j >= 0) this.play(j);
  }
  ended() {
    if (setting("repeat", "all") === "one") { this.audio.currentTime = 0; this.audio.play(); return; }
    const j = this.nextIndex(1);
    if (j >= 0) this.play(j); else this.emit("stop");
  }
  mountBar(el) {
    this.bar = el;
    el.innerHTML = `<button data-p="prev" title="前の曲">⏮</button><button data-p="toggle" title="再生・一時停止(Space)">▶</button><button data-p="next" title="次の曲">⏭</button>
      <span class="tt" data-p-title></span><input class="seek" type="range" min="0" max="1000" value="0" data-p="seek" title="再生位置"><span class="note" data-p-time>0:00</span>
      <button data-p="back" title="戻る">⏪</button><button data-p="fwd" title="進む">⏩</button>
      <select data-p="speed" title="再生の速さ">${SPEEDS.map((s) => `<option value="${s}">${s}x</option>`).join("")}</select>
      <button data-p="ab" title="区間リピート(1 回目で始まり、2 回目で終わりを決め、3 回目で解除)">A-B</button>
      <button data-p="repeat"></button><button data-p="shuffle" title="ランダムに再生">🔀</button><button data-p="eq">${esc(T("イコライザー"))}</button>
      <input type="range" min="0" max="1" step="0.02" data-p="vol" style="width:80px" title="音量">
      <button data-p="list" title="再生リスト">≡</button><button data-p="viz" title="歌詞・ビジュアライザーを大きく表示">〰 ${esc(T("大きく表示"))}</button><button data-p="close" title="止めて閉じる">✕</button>`;
    el.addEventListener("click", (e) => {
      const k = e.target.closest("[data-p]")?.dataset.p;
      if (k === "prev") this.prev();
      else if (k === "next") this.next();
      else if (k === "toggle") this.toggle();
      else if (k === "repeat") { const r = setting("repeat", "all"); saveSetting("repeat", REPEAT[(REPEAT.findIndex((x) => x[0] === r) + 1) % 3][0]); this.paint(); }
      else if (k === "shuffle") { saveSetting("shuffle", !setting("shuffle", false)); this.paint(); }
      else if (k === "list") this.listMenu(e.target.closest("button"));
      else if (k === "back") this.audio.currentTime = Math.max(0, this.audio.currentTime - setting("skipSec", 10));
      else if (k === "fwd") this.audio.currentTime = Math.min(this.audio.duration || 0, this.audio.currentTime + setting("skipSec", 10));
      else if (k === "ab") { const t = this.audio.currentTime; this.ab = this.ab.length === 0 ? [t] : this.ab.length === 1 ? (t > this.ab[0] ? [this.ab[0], t] : [t, this.ab[0]]) : []; this.paint(); }
      else if (k === "eq") { this.ensureGraph(); eqDialog(); }
      else if (k === "viz") openVizView();
      else if (k === "close") { this.audio.pause(); this.audio.removeAttribute("src"); this.list = []; this.i = -1; this.emit("stop"); }
    });
    el.addEventListener("input", (e) => {
      const k = e.target.dataset.p;
      if (k === "seek" && this.audio.duration) this.audio.currentTime = (+e.target.value / 1000) * this.audio.duration;
      else if (k === "vol") { this.audio.volume = +e.target.value; saveSetting("volume", +e.target.value); }
    });
    el.addEventListener("change", (e) => { if (e.target.dataset.p === "speed") { this.audio.playbackRate = +e.target.value; saveSetting("audioSpeed", +e.target.value); } });
    this.paint();
  }
  paint() {
    const el = this.bar;
    if (!el) return;
    el.classList.toggle("hide", !this.cur);
    if (!this.cur) return;
    $("[data-p=toggle]", el).textContent = this.audio.paused ? "▶" : "⏸";
    $("[data-p-title]", el).textContent = this.cur.name;
    $("[data-p-title]", el).title = this.cur.path;
    const d = this.audio.duration || 0, t = this.audio.currentTime || 0;
    if (document.activeElement !== $("[data-p=seek]", el)) $("[data-p=seek]", el).value = d ? Math.round((t / d) * 1000) : 0;
    $("[data-p-time]", el).textContent = `${fmtTime(t)} / ${fmtTime(d)}`;
    const r = REPEAT.find((x) => x[0] === setting("repeat", "all"));
    const rb = $("[data-p=repeat]", el);
    rb.textContent = r[1]; rb.title = T(r[2]); rb.classList.toggle("on", r[0] !== "off");
    $("[data-p=shuffle]", el).classList.toggle("on", !!setting("shuffle", false));
    $("[data-p=vol]", el).value = this.audio.volume;
    $("[data-p=speed]", el).value = String(this.audio.playbackRate);
    const ab = $("[data-p=ab]", el);
    ab.classList.toggle("on", this.ab.length > 0);
    ab.textContent = this.ab.length === 1 ? `A ${fmtTime(this.ab[0])}-` : this.ab.length === 2 ? `${fmtTime(this.ab[0])}-${fmtTime(this.ab[1])}` : "A-B";
  }
  listMenu(anchor) {
    document.getElementById("cca-vw-pop")?.remove();
    const pop = document.createElement("div");
    pop.id = "cca-vw-pop";
    pop.style.maxHeight = "60vh";
    pop.style.overflow = "auto";
    pop.innerHTML = this.list.map((x, i) => `<label data-i="${i}" style="${i === this.i ? "color:#3db4a6;font-weight:700" : ""}">${i + 1}. ${esc(x.name)}</label>`).join("");
    document.body.appendChild(pop);
    const r = anchor.getBoundingClientRect();
    pop.style.left = clamp(r.right - pop.offsetWidth, 4, innerWidth - pop.offsetWidth - 4) + "px";
    pop.style.top = Math.max(4, r.top - pop.offsetHeight - 6) + "px";
    pop.onclick = (e) => { const l = e.target.closest("[data-i]"); if (l) { this.play(+l.dataset.i); pop.remove(); } };
    const off = (e) => { if (!pop.contains(e.target)) { pop.remove(); removeEventListener("pointerdown", off, true); } };
    setTimeout(() => addEventListener("pointerdown", off, true));
  }
}
export const player = new Player();

// ---------------------------------------------------------------- the sound for the visualizer: the viewer's player, or the PC sound
const ext = { stream: null, an: null, src: null, label: "" };
const extListeners = new Set();
export const onExtSound = (fn) => { extListeners.add(fn); return () => extListeners.delete(fn); };
export const extSound = () => ext.label;
let srcOverride = null;
export function setAnalyserSource(fn) { srcOverride = fn; }
export function vizAnalyser() {
  if (ext.an) return ext.an;
  if (srcOverride) { const a = srcOverride(); if (a) return a; }
  player.ensureGraph();
  return player.analyser;
}
function useStream(s, label) {
  stopExtSound(true);
  const ctx = audioCtx(), src = ctx.createMediaStreamSource(s), an = ctx.createAnalyser();
  an.fftSize = 2048; an.smoothingTimeConstant = 0.8;
  src.connect(an); // not to the speakers: the sound is only listened to
  Object.assign(ext, { stream: s, an, src, label });
  for (const t of s.getAudioTracks()) t.addEventListener("ended", () => stopExtSound());
  for (const fn of extListeners) fn();
}
export function stopExtSound(quiet = false) {
  if (!ext.stream) return;
  for (const t of ext.stream.getTracks()) t.stop();
  try { ext.src.disconnect(); } catch { /* already gone */ }
  Object.assign(ext, { stream: null, an: null, src: null, label: "" });
  if (!quiet) for (const fn of extListeners) fn();
}
// the sound of the whole PC, by sharing the screen with its sound (Chrome / Edge ask which screen and whether to share the sound)
export async function startPcSound() {
  const s = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    systemAudio: "include", selfBrowserSurface: "exclude" });
  if (!s.getAudioTracks().length) {
    for (const t of s.getTracks()) t.stop();
    throw new Error(T("音声が共有されていません。共有の画面で「画面全体」を選び、「システムの音声も共有する」をオンにしてください。"));
  }
  for (const t of s.getVideoTracks()) t.enabled = false;
  useStream(s, T("PC の音"));
}
export async function startDeviceSound(deviceId, label) {
  const s = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: deviceId ? { exact: deviceId } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  useStream(s, label || T("入力の機器"));
}

// the settings of the visualizers (sound, colors, light, pictures of the image mix)
export async function vizSettingsDialog(onChange) {
  const { dialog } = await import("./vw_util.js");
  const c = vizCfg();
  let favs = [];
  try { favs = (await jget("/viewer/favs")).lists; } catch { favs = []; }
  let devs = [];
  try { devs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "audioinput"); } catch { devs = []; }
  const box = document.createElement("div");
  const rng = (k, label, min, max, step) => `<label class="f">${esc(T(label))} <span class="note" data-zv="${k}">${c[k]}</span><input type="range" data-z="${k}" min="${min}" max="${max}" step="${step}" value="${c[k]}"></label>`;
  box.innerHTML = `<fieldset><legend>${esc(T("音の入力"))}</legend>
      <div class="row"><span>${esc(T("今の入力"))}: <b data-src></b></span></div>
      <div class="row"><button data-pc>${esc(T("PC の音を取り込む"))}</button>
        <select data-dev><option value="">${esc(T("入力の機器から選ぶ…"))}</option>${devs.map((d, i) => `<option value="${esc(d.deviceId)}">${esc(d.label || `${T("入力の機器")} ${i + 1}`)}</option>`).join("")}</select>
        <button data-stopsrc>${esc(T("ビューアーの再生に戻す"))}</button></div>
      <p class="note">${esc(T("PC の音を使うときは、共有の画面で「画面全体」を選び、「システムの音声も共有する」をオンにします(Windows の Chrome・Edge)。ステレオミキサーや仮想の音声ケーブルがあるときは、入力の機器からも選べます。音は聞くだけで、録音・保存はしません。"))}</p></fieldset>
    <fieldset><legend>${esc(T("色"))}</legend>
      <div class="row"><label><input type="checkbox" data-z="own" ${c.own ? "checked" : ""}> ${esc(T("ゲーミング・画像ミックスも自分の色にする(オフは種類ごとのおすすめの色)"))}</label></div>
      <div class="row"><label class="f">${esc(T("メインの色"))}<input type="color" data-z="c1" value="${esc(c.c1)}"></label><label class="f">${esc(T("2 つ目の色"))}<input type="color" data-z="c2" value="${esc(c.c2)}"></label>
        <label class="f">${esc(T("背景の色"))}<input type="color" data-z="bg" value="${esc(c.bg)}"></label></div>
      <div class="row"><label><input type="checkbox" data-z="cycle" ${c.cycle ? "checked" : ""}> ${esc(T("色をゆっくり変える"))}</label></div>
      <div class="row">${rng("glow", "光の強さ", 0.2, 3, 0.1)}${rng("gain", "音への反応の強さ", 0.5, 3, 0.1)}</div></fieldset>
    <fieldset><legend>${esc(T("動き"))}</legend>
      <div class="row">${rng("speed", "動きの速さ", 0.1, 2, 0.05)}${rng("motion", "動きの激しさ", 0, 2, 0.05)}</div>
      <p class="note">${esc(T("回転や広がりが速すぎるときは「動きの速さ」を、音で大きく揺れすぎるときは「動きの激しさ」を下げます。"))}</p></fieldset>
    <fieldset><legend>${esc(T("画像ミックス"))}</legend>
      <div class="row"><label class="f">${esc(T("写真に使うお気に入りのリスト"))}<select data-z="fav"><option value="">${esc(T("(使わない)"))}</option>${favs.map((f) => `<option value="${esc(f.id)}" ${c.fav === f.id ? "selected" : ""}>${esc(f.name)}</option>`).join("")}</select></label></div>
      <div class="row"><label class="f">${esc(T("写真の色"))}<input type="color" data-z="tint" value="${esc(c.tint)}"></label>
        <label class="f">${esc(T("写真を替える間隔(秒)"))}<input type="number" data-z="imgSec" min="3" max="600" value="${c.imgSec}"></label></div>
      <p class="note">${esc(T("写真はひとつの色の濃淡にして、音の大きさで明るさや動きが変わります。"))}</p>
      <div class="row"><label><input type="checkbox" data-z="bgOn" ${c.bgOn ? "checked" : ""}> ${esc(T("ほかの種類でも、後ろに写真を出す"))}</label>
        <label><input type="checkbox" data-z="bgTint" ${c.bgTint ? "checked" : ""}> ${esc(T("後ろの写真もひとつの色にする"))}</label></div>
      <div class="row">${rng("bgOp", "後ろの写真の濃さ", 0.05, 1, 0.05)}</div></fieldset>`;
  const paintSrc = () => { box.querySelector("[data-src]").textContent = extSound() || T("ビューアーの再生"); };
  paintSrc();
  const off = onExtSound(() => { paintSrc(); onChange?.(); });
  const save = (e) => {
    const k = e.target.dataset.z;
    if (!k) return;
    const v = e.target.type === "checkbox" ? e.target.checked : e.target.type === "range" || e.target.type === "number" ? +e.target.value : e.target.value;
    saveSetting("viz", { ...vizCfg(), [k]: v });
    const zv = box.querySelector(`[data-zv="${k}"]`);
    if (zv) zv.textContent = String(v);
    onChange?.();
  };
  box.addEventListener("input", save);
  box.addEventListener("change", async (e) => {
    if (e.target.dataset.dev == null) return;
    const id = e.target.value;
    if (!id) return;
    try { await startDeviceSound(id, e.target.selectedOptions[0].textContent); } catch (er) { toast(er.message, "error"); }
  });
  box.addEventListener("click", async (e) => {
    if (e.target.closest("[data-pc]")) { try { await startPcSound(); } catch (er) { if (er.name !== "NotAllowedError") toast(er.message, "error"); } }
    else if (e.target.closest("[data-stopsrc]")) stopExtSound();
  });
  await dialog({ title: T("ビジュアライザーの設定"), body: box, wide: true, float: true, buttons: [{ k: "ok", label: T("閉じる"), primary: true }] });
  off();
}


// the next video after one ends (repeat / one / shuffle use the same settings as the music)
export function videoEnded(v, ctxFn) {
  const r = setting("repeat", "all");
  if (r === "one") { v.currentTime = 0; v.play(); return; }
  const { list, i, go } = ctxFn();
  if (!list.length) return;
  let j;
  if (setting("shuffle", false) && list.length > 1) { do j = Math.floor(Math.random() * list.length); while (j === i); }
  else { j = i + 1; if (j >= list.length) { if (r !== "all") return; j = 0; } }
  go(list[j]);
}

// ---------------------------------------------------------------- the music view in the preview frame
export function mountAudioView(st, item, onPlay) {
  st.style.flexDirection = "column";
  st.innerHTML = `<div class="au">
      <div class="cv"><img data-cover src="${thumbUrl(item.path, 256)}" alt=""></div>
      <div style="min-width:0;flex:1"><div class="tt">${esc(item.name)}</div>
        <div style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap"><button data-a="play" class="on">▶ ${esc(T("再生"))}</button>
        <select data-a="viz" title="ビジュアライザーの種類">${vizOptions(setting("vizMode", "bars"), T, esc)}</select><button data-a="vizset" title="ビジュアライザーの設定(音の入力・色・光)">⚙</button></div></div></div>
    <div class="lyrbox"><canvas data-viz style="position:absolute;inset:0;width:100%;height:100%"></canvas><div data-lyr class="lyr"></div></div>`;
  const img = $("[data-cover]", st);
  img.onerror = () => { img.replaceWith(Object.assign(document.createElement("span"), { textContent: "🎵" })); };
  $("[data-a=play]", st).onclick = () => { if (player.cur?.path === item.path) player.toggle(); else onPlay(); };
  $("[data-a=viz]", st).onchange = (e) => { saveSetting("vizMode", e.target.value); restart(); };
  $("[data-a=vizset]", st).onclick = () => vizSettingsDialog(() => restart());
  let stopViz = null, stopLyr = null;
  const restart = () => {
    stopViz?.(); stopLyr?.();
    stopViz = stopLyr = null;
    const mine = player.cur?.path === item.path;
    $("[data-a=play]", st).textContent = mine && !player.audio.paused ? `⏸ ${T("一時停止")}` : `▶ ${T("再生")}`;
    if (mine || extSound()) stopViz = startViz($("[data-viz]", st), setting("vizMode", "bars"));
    if (mine) {
      stopLyr = startLyrics($("[data-lyr]", st), item.path);
    } else {
      lyricsOf(item.path).then((l) => { const box = $("[data-lyr]", st); if (box && l.text) box.innerHTML = linesHtml(l.lrc ? parseLrc(l.text).map((x) => x.text) : l.text.split(/\r?\n/)); });
    }
  };
  restart();
  const off = player.on((ev) => {
    if (!st.isConnected) { off(); stopViz?.(); stopLyr?.(); return; }
    if (ev === "track" || ev === "stop" || ev === "play" || ev === "pause") restart();
  });
}

function linesHtml(lines) { return lines.map((l, i) => `<div data-l="${i}">${esc(l) || "&nbsp;"}</div>`).join(""); }

function startLyrics(box, path) {
  let lines = [], timer = 0, last = -1, alive = true;
  lyricsOf(path).then((l) => {
    if (!alive) return;
    if (!l.text) { box.innerHTML = ""; return; }
    if (l.lrc) {
      lines = parseLrc(l.text);
      box.innerHTML = linesHtml(lines.map((x) => x.text));
      timer = setInterval(() => {
        const t = player.audio.currentTime;
        let i = -1;
        for (let k = 0; k < lines.length; k++) if (lines[k].t <= t + 0.15) i = k; else break;
        if (i === last) return;
        last = i;
        for (const d of $$("[data-l]", box)) d.classList.toggle("on", +d.dataset.l === i);
        const el = box.querySelector(`[data-l="${i}"]`);
        if (el) box.scrollTo({ top: el.offsetTop - box.clientHeight / 2 + el.offsetHeight / 2, behavior: "smooth" });
      }, 200);
    } else box.innerHTML = linesHtml(l.text.split(/\r?\n/));
  });
  return () => { alive = false; clearInterval(timer); };
}

// ---------------------------------------------------------------- visualizer (2D on a canvas, 3D with three.js)
let threeP = null;
function three() {
  threeP ||= import("/cca_generator/third_party/three/three.module.min.mjs");
  return threeP;
}

export function startViz(canvas, mode) {
  const an = vizAnalyser();
  if (!an || !canvas) return () => { };
  if (isShaderViz(mode)) {
    // a canvas of its own (a canvas that once drew in 2D cannot draw with WebGL)
    const cv = document.createElement("canvas");
    Object.assign(cv.style, { position: "absolute", inset: "0", width: "100%", height: "100%" });
    canvas.style.visibility = "hidden";
    canvas.parentElement.insertBefore(cv, canvas.nextSibling);
    const stop = startShader(cv, mode, vizAnalyser);
    return () => { stop(); cv.remove(); canvas.style.visibility = ""; };
  }
  if (["bars3d", "sphere", "tunnel"].includes(mode)) return start3d(canvas, mode, an);
  const g = canvas.getContext("2d");
  const freq = new Uint8Array(an.frequencyBinCount), wave = new Uint8Array(an.fftSize);
  let raf = 0;
  const draw = () => {
    raf = requestAnimationFrame(draw);
    const dpr = devicePixelRatio || 1, W = canvas.clientWidth * dpr, H = canvas.clientHeight * dpr;
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    const vc = vizCfg();
    g.fillStyle = vc.bg; g.fillRect(0, 0, W, H);
    const col = g.createLinearGradient(0, H, 0, 0); col.addColorStop(0, vc.c1); col.addColorStop(1, vc.c2);
    if (mode === "wave") {
      an.getByteTimeDomainData(wave);
      g.lineWidth = 2 * dpr; g.strokeStyle = col; g.beginPath();
      for (let i = 0; i < wave.length; i++) { const x = (i / (wave.length - 1)) * W, y = (wave[i] / 255) * H; if (i) g.lineTo(x, y); else g.moveTo(x, y); }
      g.stroke();
      return;
    }
    an.getByteFrequencyData(freq);
    const n = 96, use = Math.floor(freq.length * 0.7);
    if (mode === "circle") {
      const cx = W / 2, cy = H / 2, r0 = Math.min(W, H) * 0.22;
      g.strokeStyle = col; g.lineWidth = Math.max(2, (Math.PI * 2 * r0) / n * 0.55);
      for (let i = 0; i < n; i++) {
        const v = freq[Math.floor((i / n) * use)] / 255, a = (i / n) * Math.PI * 2 - Math.PI / 2, len = r0 * 0.15 + v * r0 * 1.1;
        g.globalAlpha = 0.35 + v * 0.65;
        g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); g.lineTo(cx + Math.cos(a) * (r0 + len), cy + Math.sin(a) * (r0 + len)); g.stroke();
      }
      g.globalAlpha = 1;
      return;
    }
    const bw = W / n;
    for (let i = 0; i < n; i++) {
      const v = freq[Math.floor(Math.pow(i / n, 1.6) * use)] / 255, h = v * H * 0.9;
      g.fillStyle = col; g.globalAlpha = 0.3 + v * 0.7;
      g.fillRect(i * bw + bw * 0.15, H - h, bw * 0.7, h);
    }
    g.globalAlpha = 1;
  };
  draw();
  return () => { cancelAnimationFrame(raf); g.clearRect(0, 0, canvas.width, canvas.height); };
}

function start3d(canvas, mode, an) {
  let stop = false, raf = 0, renderer = null;
  const host = canvas.parentElement;
  canvas.style.visibility = "hidden";
  three().then((THREE) => {
    if (stop) return;
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    Object.assign(renderer.domElement.style, { position: "absolute", inset: "0", width: "100%", height: "100%" });
    host.insertBefore(renderer.domElement, canvas.nextSibling);
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(55, 1, 0.1, 200);
    const color = new THREE.Color(vizCfg().c1);
    renderer.setClearColor(new THREE.Color(vizCfg().bg), 1);
    const freq = new Uint8Array(an.frequencyBinCount);
    let update;
    if (mode === "bars3d") {
      const N = 16, geo = new THREE.BoxGeometry(0.8, 1, 0.8), bars = [];
      for (let x = 0; x < N; x++) for (let z = 0; z < N; z++) {
        const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.2 }));
        m.position.set(x - N / 2, 0, z - N / 2); scene.add(m); bars.push(m);
      }
      scene.add(new THREE.AmbientLight(0xffffff, 0.5));
      const dl = new THREE.DirectionalLight(0xffffff, 1.1); dl.position.set(6, 12, 8); scene.add(dl);
      cam.position.set(0, 12, 17); cam.lookAt(0, 0, 0);
      update = (t) => {
        an.getByteFrequencyData(freq);
        bars.forEach((m, k) => {
          const x = Math.floor(k / N), z = k % N, d = Math.hypot(x - N / 2, z - N / 2) / (N * 0.72);
          const v = freq[Math.floor(Math.min(0.99, d) * freq.length * 0.6)] / 255;
          m.scale.y = 0.1 + v * 8; m.position.y = m.scale.y / 2;
          m.material.emissive = color.clone().multiplyScalar(v * 0.35);
        });
        scene.rotation.y = t * 0.00012;
      };
    } else if (mode === "sphere") {
      const N = 2400, pos = new Float32Array(N * 3), base = [];
      for (let i = 0; i < N; i++) {
        const y = 1 - (i / (N - 1)) * 2, r = Math.sqrt(1 - y * y), a = i * 2.39996;
        base.push([Math.cos(a) * r, y, Math.sin(a) * r]);
      }
      const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color, size: 0.06, transparent: true, opacity: 0.9 }));
      scene.add(pts); cam.position.set(0, 0, 5.5);
      update = (t) => {
        an.getByteFrequencyData(freq);
        for (let i = 0; i < N; i++) {
          const v = freq[Math.floor((i / N) * freq.length * 0.5)] / 255, s = 1.6 + v * 1.2;
          pos[i * 3] = base[i][0] * s; pos[i * 3 + 1] = base[i][1] * s; pos[i * 3 + 2] = base[i][2] * s;
        }
        geo.attributes.position.needsUpdate = true;
        pts.rotation.y = t * 0.0003; pts.rotation.x = t * 0.00011;
      };
    } else {
      const rings = [];
      for (let i = 0; i < 40; i++) {
        const m = new THREE.Mesh(new THREE.TorusGeometry(2, 0.03, 8, 64), new THREE.MeshBasicMaterial({ color, transparent: true }));
        m.position.z = -i * 1.2; scene.add(m); rings.push(m);
      }
      cam.position.set(0, 0, 3);
      update = (t) => {
        an.getByteFrequencyData(freq);
        const bass = freq.slice(0, 24).reduce((a, b) => a + b, 0) / (24 * 255);
        rings.forEach((m, i) => {
          m.position.z += 0.05 + bass * 0.25;
          if (m.position.z > 3) m.position.z -= 48;
          const v = freq[Math.floor((i / rings.length) * freq.length * 0.5)] / 255;
          m.scale.setScalar(1 + v * 0.8);
          m.material.opacity = 0.25 + v * 0.75;
          m.rotation.z = t * 0.0004 + i * 0.1;
        });
      };
    }
    const loop = (t) => {
      if (stop) return;
      raf = requestAnimationFrame(loop);
      const w = host.clientWidth, h = host.clientHeight;
      if (w && h && (renderer.domElement.width !== Math.floor(w * renderer.getPixelRatio()) || renderer.domElement.height !== Math.floor(h * renderer.getPixelRatio()))) {
        renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
      }
      update(t);
      renderer.render(scene, cam);
    };
    raf = requestAnimationFrame(loop);
  }).catch((e) => toast(e.message, "error"));
  return () => {
    stop = true; cancelAnimationFrame(raf);
    canvas.style.visibility = "";
    if (renderer) { renderer.dispose(); renderer.domElement.remove(); }
  };
}

// ---------------------------------------------------------------- the large view (lyrics over the visualizer)
// the main window lends its sound to the visualizer window
if (new URLSearchParams(location.search).get("viz") !== "1") {
  window.__ccavAnalyser = () => (ext.an || (player.cur ? (player.ensureGraph(), player.analyser) : null));
  window.__ccavNow = () => player.cur?.name || ext.label || "";
}
export function openVizView({ ownWindow = false } = {}) {
  document.getElementById("cca-vw-viz")?.remove();
  const box = document.createElement("div");
  box.id = "cca-vw-viz";
  box.dataset.vwviz = "1";
  box.dataset.noTheme = "1"; // a fixed dark screen (visualizer), not recolored by the theme
  box.innerHTML = `<canvas data-viz style="position:absolute;inset:0;width:100%;height:100%"></canvas>
    <div data-lyr class="lyr"></div>
    <div class="vb"><b data-title></b>
      <select data-mode>${vizOptions(setting("vizMode", "bars"), T, esc)}</select><button data-k="set" title="ビジュアライザーの設定(音の入力・色・光)">⚙</button>
      ${ownWindow ? "" : `<label style="display:flex;gap:4px;align-items:center"><input type="checkbox" data-showlyr ${setting("vizLyrics", true) ? "checked" : ""}> ${esc(T("歌詞"))}</label>
      <button data-k="win" title="${esc(T("ビジュアライザーだけを別のウィンドウで開く(画面をドラッグで移動できます)"))}">${esc(T("別のウィンドウ"))}</button>`}
      <button data-k="fs" title="${esc(T("全画面"))}">⛶</button><button data-k="x" title="${esc(T("閉じる(Esc)"))}">✕</button></div>`;
  document.body.appendChild(box);
  let stopV = null, stopL = null;
  const run = () => {
    stopV?.(); stopL?.();
    let now = player.cur?.name || extSound();
    if (ownWindow) { try { now = extSound() || window.opener?.__ccavNow?.() || ""; } catch { now = extSound(); } }
    box.querySelector("[data-title]").textContent = now || T("音がありません。⚙ から PC の音を取り込めます。");
    stopV = startViz(box.querySelector("[data-viz]"), setting("vizMode", "bars"));
    const ly = box.querySelector("[data-lyr]");
    ly.innerHTML = "";
    ly.style.display = setting("vizLyrics", true) && !ownWindow ? "" : "none";
    stopL = player.cur && !ownWindow ? startLyrics(ly, player.cur.path) : null;
  };
  run();
  // the menu slides up when the mouse rests; the window of its own moves by dragging the picture
  autoHide(box);
  if (ownWindow) {
    dragMoveWindow(box, (e) => !e.target.closest(".vb,#cca-vw-dlg"));
    const tick = setInterval(() => { if (!box.isConnected) return clearInterval(tick); let n = ""; try { n = extSound() || window.opener?.__ccavNow?.() || ""; } catch { n = extSound(); } const t = box.querySelector("[data-title]"); if (n && t.textContent !== n) run(); }, 2000);
  }
  const off = player.on((ev) => { if (ev === "track") run(); if (ev === "stop" && !extSound()) close(); });
  const offExt = onExtSound(() => run());
  const close = () => { off(); offExt(); stopV?.(); stopL?.(); box.remove(); if (document.fullscreenElement) document.exitFullscreen().catch(() => { }); removeEventListener("keydown", key, true); if (ownWindow) window.close(); };
  const key = (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); } else if (e.key === " ") { e.preventDefault(); player.toggle(); } };
  addEventListener("keydown", key, true);
  box.querySelector("[data-mode]").onchange = (e) => { saveSetting("vizMode", e.target.value); run(); };
  const showLyr = box.querySelector("[data-showlyr]"); // not in the window of its own
  if (showLyr) showLyr.onchange = (e) => { saveSetting("vizLyrics", e.target.checked); run(); };
  box.onclick = (e) => {
    const k = e.target.closest("[data-k]")?.dataset.k;
    if (k === "x") close();
    else if (k === "set") vizSettingsDialog(() => run());
    else if (k === "win") { if (window.open("/?viz=1", "cca_vw_viz", "popup,width=1000,height=620")) close(); else toast("別のウィンドウを開けませんでした(ポップアップがブロックされています)", "error"); }
    else if (k === "fs") { if (document.fullscreenElement) document.exitFullscreen(); else box.requestFullscreen?.(); }
  };
}

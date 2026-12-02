// The video player: play / stop / skip, speed, loop and A-B repeat, resume, subtitles, audio tracks,
// picture adjustments (aspect, zoom, rotation, brightness, night mode), the equalizer, screenshots,
// and a playable copy (made by the viewer with PyAV) for formats the browser cannot play.
import { $, esc, T, jget, jpost, fileUrl, setting, saveSetting, toast, fmtTime, dialog, clamp } from "./vw_util.js";
import { audioCtx, makeEq, eqDialog, resumeAt, rememberPos } from "./vw_media.js";

const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 3, 4];
const ASPECTS = [["fit", "元の比率"], ["cover", "画面いっぱい(はみ出す所は切る)"], ["fill", "枠に合わせて引き伸ばす"], ["16:9", "16:9"], ["4:3", "4:3"], ["21:9", "21:9"], ["1:1", "1:1"]];
const LOOK_DEF = { aspect: "fit", zoom: 100, rot: 0, flip: false, bright: 100, contrast: 100, sat: 100, night: false };
const lookCfg = () => ({ ...LOOK_DEF, ...setting("videoLook", {}) });
const PLAYABLE = /\.(mp4|webm|mov|m4v|ogv|mkv)$/i;
const live = new Set(); // mounted players (the picture settings are applied to all)
const lastResume = { path: "", at: 0 };

export function mountVideo(st, x, { full = false, onEnded = null, onWindow = null } = {}) {
  st.style.flexDirection = "column";
  st.innerHTML = `<div class="vp" data-vp><video playsinline preload="metadata"></video><div class="vmsg" hidden></div></div>
    <div class="vbar">
      <input type="range" class="vseek" min="0" max="1000" value="0" data-v="seek" title="${esc(T("再生位置"))}">
      <div class="vrow">
        <button data-v="play" title="${esc(T("再生・一時停止(Space)"))}">▶</button><button data-v="stop">${esc(T("停止"))}</button>
        <button data-v="back" title="${esc(T("戻る"))}"></button><button data-v="fwd" title="${esc(T("進む"))}"></button>
        <span class="note" data-v="time">0:00 / 0:00</span><span class="sp"></span>
        <label class="vl">${esc(T("速さ"))}<select data-v="speed" title="${esc(T("再生の速さ"))}">${SPEEDS.map((s) => `<option value="${s}">${s}x</option>`).join("")}</select></label>
        <button data-v="loop" title="${esc(T("この動画を繰り返す"))}">${esc(T("繰り返し"))}</button>
        <button data-v="ab" title="${esc(T("区間リピート(1 回目で始まり、2 回目で終わりを決め、3 回目で解除)"))}">A-B</button>
        <label class="vl" hidden>${esc(T("字幕"))}<select data-v="sub"></select></label><label class="vl" hidden>${esc(T("音声"))}<select data-v="atrack"></select></label>
        <button data-v="look" title="${esc(T("画面の調整(比率・拡大・回転・明るさ・ナイトモード)"))}">${esc(T("画面"))}</button>
        <button data-v="eq">${esc(T("イコライザー"))}</button>
        <button data-v="shot" title="${esc(T("今の画面を画像で保存"))}">${esc(T("スナップショット"))}</button>
        <button data-v="mute"></button><input type="range" data-v="vol" min="0" max="1" step="0.02" style="width:70px" title="${esc(T("音量"))}">
        <button data-v="fs">${esc(T("全画面"))}</button>${onWindow ? `<button data-v="win" title="${esc(T("この動画を別のウィンドウで開く"))}">${esc(T("別のウィンドウ"))}</button>` : ""}
      </div></div>`;
  const v = $("video", st), vp = $("[data-vp]", st), bar = $(".vbar", st), msg = $(".vmsg", st);
  const P = { v, x, ab: [], eq: null, fit: () => fit(P), st };
  live.add(P);
  v.volume = setting("videoVolume", 0.9);
  v.playbackRate = setting("videoSpeed", 1);
  $("[data-v=speed]", bar).value = String(v.playbackRate);
  $("[data-v=vol]", bar).value = v.volume;

  const useSrc = (url) => { v.src = url; if (full || setting("autoVideo", false)) v.play().catch(() => { }); };
  const offerConvert = async () => {
    v.removeAttribute("src");
    msg.hidden = false;
    let s = {};
    try { s = await jget(`/viewer/convert?path=${encodeURIComponent(x.path)}`); } catch { /* not available */ }
    if (s.state === "done") {
      if (P.conv) { msg.textContent = T("変換したファイルも再生できませんでした。"); return; }
      P.conv = true; msg.hidden = true; useSrc(`/api/viewer/converted?path=${encodeURIComponent(x.path)}`); return;
    }
    if (s.state === "noav") { msg.innerHTML = esc(T("この形式はブラウザーで再生できません。PyAV を入れると、再生できる形に変換できます(「⚙ 設定」の「必要なもの」)。")); return; }
    if (s.state === "running") { msg.textContent = T("再生できる形に変換しています… {0}%", Math.round((s.progress || 0) * 100)); setTimeout(() => st.isConnected && offerConvert(), 1000); return; }
    msg.innerHTML = `${esc(T("この形式はブラウザーでそのまま再生できません。"))}${s.state === "error" ? `<br>${esc(s.error || "")}` : ""}
      <br><button data-v="convert">${esc(T("再生できる形に変換して再生"))}</button><div class="note">${esc(T("変換したものはビューアーのキャッシュに置きます。元のファイルは変わりません。"))}</div>`;
  };
  v.addEventListener("error", () => { if (v.error && (v.error.code === 3 || v.error.code === 4)) offerConvert(); });
  if (PLAYABLE.test(x.path)) useSrc(fileUrl(x.path)); else offerConvert();

  // subtitles: files next to the video and subtitles inside it
  jget(`/viewer/subs?path=${encodeURIComponent(x.path)}`).then((j) => {
    const sel = $("[data-v=sub]", bar);
    if (!j.items?.length || !st.isConnected) return;
    sel.parentElement.hidden = false;
    sel.innerHTML = `<option value="">${esc(T("字幕なし"))}</option>` + j.items.map((it) => `<option value="${esc(it.id)}">${esc(it.label)}</option>`).join("");
    sel.value = setting("subOn", true) ? j.items[0].id : "";
    setSub(v, x.path, sel.value);
  }).catch(() => { });
  v.addEventListener("loadedmetadata", () => {
    const at = v.audioTracks;
    if (at && at.length > 1) {
      const sel = $("[data-v=atrack]", bar);
      sel.parentElement.hidden = false;
      sel.innerHTML = [...at].map((t, i) => `<option value="${i}">${esc(t.label || t.language || `#${i + 1}`)}</option>`).join("");
      sel.value = String([...at].findIndex((t) => t.enabled));
    }
    const r = resumeAt(x.path, v.duration, true);
    if (r) {
      v.currentTime = r;
      // one message, also when the same video is shown again right away (preview and full view)
      if (lastResume.path === x.path && Date.now() - lastResume.at < 4000) return fit(P);
      Object.assign(lastResume, { path: x.path, at: Date.now() });
      toast(T("続きから再生します({0})", fmtTime(r)), "info", 6000, { label: T("はじめから"), run: () => { v.currentTime = 0; } });
    }
    fit(P);
  });
  const paint = () => {
    const d = v.duration || 0, t = v.currentTime || 0;
    if (document.activeElement !== $("[data-v=seek]", bar)) $("[data-v=seek]", bar).value = d ? Math.round((t / d) * 1000) : 0;
    $("[data-v=time]", bar).textContent = `${fmtTime(t)} / ${fmtTime(d)}`;
    $("[data-v=play]", bar).textContent = v.paused ? "▶" : "❚❚";
    $("[data-v=mute]", bar).textContent = v.muted ? T("消音を解除") : T("消音");
    $("[data-v=back]", bar).textContent = `−${setting("skipSec", 10)}${T("秒")}`;
    $("[data-v=fwd]", bar).textContent = `+${setting("skipSec", 10)}${T("秒")}`;
    $("[data-v=loop]", bar).classList.toggle("on", v.loop);
    const ab = $("[data-v=ab]", bar);
    ab.classList.toggle("on", P.ab.length > 0);
    ab.textContent = P.ab.length === 1 ? `A ${fmtTime(P.ab[0])}-` : P.ab.length === 2 ? `${fmtTime(P.ab[0])}-${fmtTime(P.ab[1])}` : "A-B";
  };
  for (const ev of ["play", "pause", "timeupdate", "durationchange", "volumechange", "ratechange"]) v.addEventListener(ev, paint);
  v.addEventListener("timeupdate", () => {
    if (P.ab.length === 2 && v.currentTime >= P.ab[1]) v.currentTime = P.ab[0];
    rememberPos(x.path, v.currentTime, v.duration);
  });
  v.addEventListener("pause", () => rememberPos(x.path, v.currentTime, v.duration, true));
  v.addEventListener("ended", () => { rememberPos(x.path, 0, v.duration, true); if (!v.loop) onEnded?.(v); });
  v.addEventListener("play", () => {
    // the equalizer: the sound goes through the audio graph from the first play
    if (!P.eq) { try { const ctx = audioCtx(); const src = ctx.createMediaElementSource(v); P.eq = makeEq(ctx); src.connect(P.eq.input); P.eq.output.connect(ctx.destination); } catch (e) { console.warn("[viewer] video eq", e); } }
  });
  // a click on the picture: play / pause, or (setting) the left part goes back and the right part goes on a little
  v.addEventListener("click", (e) => {
    if (setting("vClick", "halves") === "halves") {
      const r = v.getBoundingClientRect(), f = (e.clientX - r.left) / r.width;
      if (f < 1 / 3) { v.currentTime = Math.max(0, v.currentTime - setting("smallSec", 5)); return; }
      if (f > 2 / 3) { v.currentTime = Math.min(v.duration || 0, v.currentTime + setting("smallSec", 5)); return; }
    }
    if (v.paused) v.play().catch(() => { }); else v.pause();
  });
  v.addEventListener("dblclick", (e) => { e.stopPropagation(); if (onWindow && !full) onWindow(); else if (document.fullscreenElement) document.exitFullscreen().catch(() => { }); else st.requestFullscreen?.().catch(() => { }); });
  st.__ccavVideo = v;
  bar.addEventListener("input", (e) => {
    const k = e.target.dataset.v;
    if (k === "seek" && v.duration) v.currentTime = (+e.target.value / 1000) * v.duration;
    else if (k === "vol") { v.volume = +e.target.value; v.muted = false; saveSetting("videoVolume", v.volume); }
  });
  bar.addEventListener("change", (e) => {
    const k = e.target.dataset.v;
    if (k === "speed") { v.playbackRate = +e.target.value; saveSetting("videoSpeed", v.playbackRate); }
    else if (k === "sub") { saveSetting("subOn", !!e.target.value); setSub(v, x.path, e.target.value); }
    else if (k === "atrack") [...(v.audioTracks || [])].forEach((t, i) => { t.enabled = i === +e.target.value; });
  });
  bar.addEventListener("click", (e) => {
    const k = e.target.closest("[data-v]")?.dataset.v;
    const skip = setting("skipSec", 10);
    if (k === "play") { if (v.paused) v.play().catch(() => { }); else v.pause(); }
    else if (k === "stop") { v.pause(); v.currentTime = 0; }
    else if (k === "back") v.currentTime = Math.max(0, v.currentTime - skip);
    else if (k === "fwd") v.currentTime = Math.min(v.duration || 0, v.currentTime + skip);
    else if (k === "loop") { v.loop = !v.loop; paint(); }
    else if (k === "ab") { if (P.ab.length === 0) P.ab = [v.currentTime]; else if (P.ab.length === 1) { const t = v.currentTime; P.ab = t > P.ab[0] ? [P.ab[0], t] : [t, P.ab[0]]; } else P.ab = []; paint(); }
    else if (k === "look") lookDialog();
    else if (k === "eq") eqDialog();
    else if (k === "shot") screenshot(v, x);
    else if (k === "mute") v.muted = !v.muted;
    else if (k === "fs") { if (document.fullscreenElement) document.exitFullscreen().catch(() => { }); else st.requestFullscreen?.().catch(() => { }); }
    else if (k === "win") { v.pause(); onWindow?.(); }
  });
  st.addEventListener("click", (e) => { if (e.target.closest("[data-v=convert]")) jpost("/viewer/convert", { path: x.path }).then(() => offerConvert()).catch((er) => toast(er.message, "error")); });
  new ResizeObserver(() => fit(P)).observe(vp);
  const obs = new MutationObserver(() => { if (!st.isConnected) { live.delete(P); obs.disconnect(); rememberPos(x.path, v.currentTime, v.duration, true); } });
  obs.observe(document.body, { childList: true, subtree: true });
  paint();
  return v;
}

function setSub(v, path, id) {
  for (const t of [...v.querySelectorAll("track")]) t.remove();
  if (!id) return;
  const tr = document.createElement("track");
  tr.kind = "subtitles"; tr.default = true; tr.label = id;
  tr.src = `/api/viewer/sub?path=${encodeURIComponent(path)}&id=${encodeURIComponent(id)}`;
  v.appendChild(tr);
  tr.addEventListener("load", () => { tr.track.mode = "showing"; });
  tr.track.mode = "showing";
}

// the size, aspect, zoom, rotation and filters of the picture
function fit(P) {
  const { v } = P, box = v.parentElement, c = lookCfg();
  const W = box.clientWidth, H = box.clientHeight, vw = v.videoWidth || 16, vh = v.videoHeight || 9;
  if (!W || !H) return;
  const side = c.rot % 180 !== 0;
  const ar = c.aspect.includes(":") ? (() => { const [a, b] = c.aspect.split(":").map(Number); return a / b; })() : vw / vh;
  const BW = side ? H : W, BH = side ? W : H; // the box as seen by the turned picture
  let w, h;
  if (c.aspect === "fill") { w = BW; h = BH; }
  else if (c.aspect === "cover") { const k = Math.max(BW / vw, BH / vh); w = vw * k; h = vh * k; }
  else { if (BW / BH > ar) { h = BH; w = BH * ar; } else { w = BW; h = BW / ar; } }
  Object.assign(v.style, {
    position: "absolute", left: `${(W - w) / 2}px`, top: `${(H - h) / 2}px`, width: `${w}px`, height: `${h}px`, objectFit: "fill", maxWidth: "none", maxHeight: "none",
    transform: `rotate(${c.rot}deg) scale(${(c.zoom / 100) * (c.flip ? -1 : 1)}, ${c.zoom / 100})`,
    filter: `brightness(${(c.bright / 100) * (c.night ? 0.75 : 1)}) contrast(${c.contrast / 100}) saturate(${(c.sat / 100) * (c.night ? 0.85 : 1)})${c.night ? " sepia(0.3)" : ""}`,
  });
}

async function lookDialog() {
  const c = lookCfg();
  const box = document.createElement("div");
  const rng = (k, label, min, max, step = 1) => `<label class="f">${esc(T(label))} <span class="note" data-lv="${k}">${c[k]}</span><input type="range" data-l="${k}" min="${min}" max="${max}" step="${step}" value="${c[k]}"></label>`;
  box.innerHTML = `<div class="row"><label class="f">${esc(T("画面の比率"))}<select data-l="aspect">${ASPECTS.map(([k, n]) => `<option value="${k}" ${c.aspect === k ? "selected" : ""}>${esc(T(n))}</option>`).join("")}</select></label>
      <label class="f">${esc(T("回転"))}<select data-l="rot">${[0, 90, 180, 270].map((r) => `<option value="${r}" ${c.rot === r ? "selected" : ""}>${r}°</option>`).join("")}</select></label></div>
    <div class="row">${rng("zoom", "拡大(%)", 50, 300, 5)}<label><input type="checkbox" data-l="flip" ${c.flip ? "checked" : ""}> ${esc(T("左右反転"))}</label></div>
    <div class="row">${rng("bright", "明るさ(%)", 30, 200)}${rng("contrast", "コントラスト(%)", 30, 200)}${rng("sat", "彩度(%)", 0, 200)}</div>
    <div class="row"><label><input type="checkbox" data-l="night" ${c.night ? "checked" : ""}> ${esc(T("ナイトモード(暗く・暖かい色にして目にやさしく)"))}</label></div>
    <div class="row"><button data-reset>${esc(T("元に戻す"))}</button></div>`;
  const apply = () => { for (const P of live) fit(P); };
  const read = (e) => {
    const k = e.target.dataset.l;
    if (!k) return;
    const val = e.target.type === "checkbox" ? e.target.checked : ["aspect"].includes(k) ? e.target.value : +e.target.value;
    saveSetting("videoLook", { ...lookCfg(), [k]: val });
    const lv = box.querySelector(`[data-lv="${k}"]`);
    if (lv) lv.textContent = String(val);
    apply();
  };
  box.addEventListener("input", read);
  box.addEventListener("change", read);
  box.querySelector("[data-reset]").onclick = () => { saveSetting("videoLook", {}); apply(); box.closest("#cca-vw-dlg")?.querySelector(".ft [data-k=ok]")?.click(); };
  await dialog({ title: T("画面の調整"), body: box, float: true, buttons: [{ k: "ok", label: T("閉じる"), primary: true }] });
}

async function screenshot(v, x) {
  if (!v.videoWidth) return toast("まだ画面がありません");
  const c = document.createElement("canvas");
  c.width = v.videoWidth; c.height = v.videoHeight;
  c.getContext("2d").drawImage(v, 0, 0);
  const blob = await new Promise((res) => c.toBlob(res, "image/png"));
  const dir = x.path.replace(/[\\/][^\\/]*$/, "");
  const stem = x.path.split(/[\\/]/).pop().replace(/\.[^.]+$/, "");
  const name = `${stem}_${fmtTime(v.currentTime).replace(/:/g, "-")}.png`;
  try {
    const r = await fetch(`/api/viewer/save_file?dir=${encodeURIComponent(dir)}&name=${encodeURIComponent(name)}`, { method: "POST", body: blob });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(T(j.error || String(r.status)));
    toast(T("保存しました: {0}", j.path.split(/[\\/]/).pop()));
  } catch (e) { toast(e.message, "error"); }
}

// keys while a video is shown large (full view or its own window): ← → a little, ↑ ↓ volume, Space / K play, J / L skip, M mute, F full screen
export function videoKey(e, v) {
  if (!v) return false;
  const k = e.key, small = setting("smallSec", 5), skip = setting("skipSec", 10);
  if ((k === "ArrowLeft" || k === "ArrowRight") && setting("vArrows", "seek") === "seek") v.currentTime = clamp(v.currentTime + (k === "ArrowRight" ? small : -small), 0, v.duration || 0);
  else if (k === "ArrowUp" || k === "ArrowDown") { v.volume = clamp(v.volume + (k === "ArrowUp" ? 0.05 : -0.05), 0, 1); saveSetting("videoVolume", v.volume); }
  else if (k === " " || k === "k" || k === "K") { if (v.paused) v.play().catch(() => { }); else v.pause(); }
  else if (k === "j" || k === "J") v.currentTime = Math.max(0, v.currentTime - skip);
  else if (k === "l" || k === "L") v.currentTime = Math.min(v.duration || 0, v.currentTime + skip);
  else if (k === "m" || k === "M") v.muted = !v.muted;
  else return false;
  e.preventDefault();
  return true;
}

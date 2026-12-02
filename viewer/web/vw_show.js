// Slideshow and clock (photo frame): full screen on a chosen display, switching effects, background effects and the clock.
import { $, $$, esc, T, fileUrl, thumbUrl, setting, saveSetting, dialog, toast, clamp, fontList, useFont, fontOptions } from "./vw_util.js";
import { POST, OVER, TRANS, TRANS_FRAG, postFrag, defaults } from "./vw_fx.js";

export const SHOW_DEF = { order: "name", interval: 8, dur: 1.2, trans: ["fade"], fit: "contain", bg: "#000000", screen: "", caption: false, clock: false };
export const CLOCK_DEF = { photos: true, h12: false, sec: true, date: "ymdw", font: "", color: "#ffffff", ocolor: "#000000", ow: 0, shadow: 12, size: 14,
  pos: "br", dx: 4, dy: 5, anim: "up", op: 1, plate: 0, ampm: "after", dw: 0, sw: 0, secSize: 100, secColon: true };
const FX_DEF = { post: "", over: "", params: {} };
const POS = [["tl", "左上"], ["tc", "上の中央"], ["tr", "右上"], ["ml", "左の中央"], ["mc", "中央"], ["mr", "右の中央"], ["bl", "左下"], ["bc", "下の中央"], ["br", "右下"]];
const ANIM = [["none", "なし"], ...TRANS];
const OLD_ANIM = { up: "pushU", down: "pushD", flip: "rotate", zoom: "zoomIn" }; // names saved by earlier versions
const DATE = [["none", "出さない"], ["ymd", "年月日"], ["mdw", "月日と曜日"], ["ymdw", "年月日と曜日"]];
const ORDER = [["name", "一覧の順"], ["random", "ランダム"], ["new", "新しい順"], ["old", "古い順"]];
const AMPM = [["after", "数字の後(10:30 PM)"], ["before", "数字の前(PM 10:30)"]];

const showCfg = () => ({ ...SHOW_DEF, ...setting("show", {}) });
const clockCfg = () => { const c = { ...CLOCK_DEF, ...setting("clock", {}) }; c.anim = OLD_ANIM[c.anim] || c.anim; return c; };
const fxCfg = () => ({ ...FX_DEF, ...setting("fx", {}), params: { ...(setting("fx", {}).params || {}) } });
function fxParams(def) { return { ...defaults(def), ...(fxCfg().params[def.id] || {}) }; }
// how the photos change (the slideshow settings, also in the clock mode)
function photoCfg() { return showCfg(); }

let stage = null;

// ---------------------------------------------------------------- WebGL
const VS = "attribute vec2 a; varying vec2 v_uv; void main(){ v_uv=vec2(a.x*0.5+0.5, 0.5-a.y*0.5); gl_Position=vec4(a,0.,1.); }";
class Renderer {
  constructor(canvas) {
    const gl = canvas.getContext("webgl", { premultipliedAlpha: false, antialias: false });
    if (!gl) throw new Error("WebGL");
    this.gl = gl; this.canvas = canvas;
    this.buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.trans = this.program(TRANS_FRAG);
    this.post = null;
    this.postId = null;
    this.blank = this.texFrom(null);
    this.fbW = 0;
  }
  program(fs) {
    const gl = this.gl;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    p.loc = {};
    return p;
  }
  u(p, name) { const gl = this.gl; if (!(name in p.loc)) p.loc[name] = gl.getUniformLocation(p, name); return p.loc[name]; }
  texFrom(src) {
    const gl = this.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    if (src) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    return t;
  }
  setPost(def) {
    const id = def?.id || "";
    if (id === this.postId && this.post) return;
    try { this.post = this.program(postFrag(def?.glsl)); this.postId = id; }
    catch (e) { console.error("[viewer] effect", id, e); this.post = this.program(postFrag("")); this.postId = ""; }
  }
  resize(W, H) {
    const gl = this.gl;
    if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }
    if (this.fbW === W && this.fbH === H) return;
    if (this.fb) { gl.deleteFramebuffer(this.fb); gl.deleteTexture(this.fbTex); }
    this.fbTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.fbTex);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    this.fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.fbTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.fbW = W; this.fbH = H;
  }
  quad(p) {
    const gl = this.gl, loc = gl.getAttribLocation(p, "a");
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  draw({ A, B, prog, type, fit, bg, t, postP, postC, drops }) {
    const gl = this.gl, W = this.canvas.width, H = this.canvas.height;
    let p = this.trans;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.viewport(0, 0, W, H);
    gl.useProgram(p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, A?.tex || this.blank); gl.uniform1i(this.u(p, "u_a"), 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, B?.tex || this.blank); gl.uniform1i(this.u(p, "u_b"), 1);
    gl.uniform2f(this.u(p, "u_sa"), A?.w || 1, A?.h || 1); gl.uniform2f(this.u(p, "u_sb"), B?.w || 1, B?.h || 1);
    gl.uniform2f(this.u(p, "u_res"), W, H);
    gl.uniform1f(this.u(p, "u_prog"), prog); gl.uniform1f(this.u(p, "u_ha"), A ? 1 : 0); gl.uniform1f(this.u(p, "u_hb"), B ? 1 : 0);
    gl.uniform1i(this.u(p, "u_type"), type); gl.uniform1i(this.u(p, "u_fit"), fit); gl.uniform3fv(this.u(p, "u_bg"), bg);
    this.quad(p);
    p = this.post;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.useProgram(p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.fbTex); gl.uniform1i(this.u(p, "u_scene"), 0);
    gl.uniform2f(this.u(p, "u_res"), W, H); gl.uniform1f(this.u(p, "u_t"), t);
    gl.uniform1fv(this.u(p, "u_p"), postP); gl.uniform3fv(this.u(p, "u_c"), postC); gl.uniform3fv(this.u(p, "u_drops"), drops);
    this.quad(p);
  }
  dispose() { this.gl.getExtension("WEBGL_lose_context")?.loseContext(); }
}

const hex3 = (h) => { const n = parseInt(String(h || "#000000").replace("#", "").slice(0, 6), 16) || 0; return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };

async function loadPic(item, maxSide) {
  const img = new Image();
  img.decoding = "async";
  img.src = item.load ? await item.load(maxSide) : /\.(tiff?|tga|psd)$/i.test(item.path) ? thumbUrl(item.path, 2048) : fileUrl(item.path);
  await img.decode();
  let src = img, w = img.naturalWidth, h = img.naturalHeight;
  if (Math.max(w, h) > maxSide) {
    const k = maxSide / Math.max(w, h), c = document.createElement("canvas");
    c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    src = c; w = c.width; h = c.height;
  }
  return { src, w, h };
}

// ---------------------------------------------------------------- the clock
// the characters of the clock with their kind (digit, ":", seconds, AM/PM), so the seconds can have their own size
function clockParts(cfg, d) {
  const p = (n) => String(n).padStart(2, "0");
  let h = d.getHours();
  let ap = "";
  if (cfg.h12) { ap = h < 12 ? "AM" : "PM"; h = h % 12 || 12; }
  const out = [];
  const add = (str, cls) => { for (const c of str) out.push({ c, cls }); };
  if (ap && cfg.ampm === "before") add(`${ap} `, "ap");
  add(cfg.h12 ? String(h) : p(h), "d"); add(":", "s"); add(p(d.getMinutes()), "d");
  if (cfg.sec) { if (cfg.secColon !== false) add(":", "s sec"); else add(" ", "gap sec"); add(p(d.getSeconds()), "d sec"); }
  if (ap && cfg.ampm !== "before") add(` ${ap}`, "ap");
  return out;
}
function clockText(cfg, d) { return clockParts(cfg, d).map((x) => x.c).join(""); }
function dateText(cfg, d) {
  if (cfg.date === "none") return "";
  const lang = document.documentElement.dataset.ccaLang || "ja";
  const o = { ymd: { year: "numeric", month: "long", day: "numeric" }, mdw: { month: "long", day: "numeric", weekday: "short" },
    ymdw: { year: "numeric", month: "long", day: "numeric", weekday: "short" } }[cfg.date];
  try { return new Intl.DateTimeFormat(lang, o).format(d); } catch { return d.toDateString(); }
}
async function styleClock(el, cfg) {
  const fam = await useFont(cfg.font);
  const pos = cfg.pos || "br", v = pos[0], hz = pos[1];
  Object.assign(el.style, {
    left: hz === "l" ? `${cfg.dx}vw` : hz === "c" ? "50%" : "", right: hz === "r" ? `${cfg.dx}vw` : "",
    top: v === "t" ? `${cfg.dy}vh` : v === "m" ? "50%" : "", bottom: v === "b" ? `${cfg.dy}vh` : "",
    transform: `translate(${hz === "c" ? "-50%" : "0"},${v === "m" ? "-50%" : "0"})`,
    alignItems: hz === "l" ? "flex-start" : hz === "r" ? "flex-end" : "center",
    color: cfg.color, opacity: cfg.op, fontFamily: fam || "",
    textShadow: cfg.shadow ? `0 2px ${cfg.shadow}px rgba(0,0,0,.65)` : "none",
    webkitTextStroke: cfg.ow ? `${cfg.ow}px ${cfg.ocolor}` : "0",
    background: cfg.plate ? `rgba(0,0,0,${cfg.plate})` : "transparent",
    padding: cfg.plate ? "0.25em 0.45em" : "0", borderRadius: "0.3em",
  });
  el.style.setProperty("--cs", `${cfg.size}vh`);
  el.style.setProperty("--ssz", String(clamp(+cfg.secSize || 100, 20, 100) / 100));
  // fixed widths, so the clock does not move when the digits change (0 = as the font draws them)
  el.style.setProperty("--dw", `${cfg.dw}em`);
  el.style.setProperty("--sw", `${cfg.sw}em`);
  el.classList.toggle("fw", +cfg.dw > 0);
  el.classList.toggle("fs", +cfg.sw > 0);
}
function tickClock(el, cfg) {
  const d = new Date();
  const parts = clockParts(cfg, d), s = parts.map((x) => x.c).join("");
  const cls = (i) => `ch ${parts[i].cls}`;
  let tm = el.querySelector(".tm");
  if (!tm) { el.innerHTML = `<div class="tm"></div><div class="dt"></div>`; tm = el.querySelector(".tm"); }
  const old = tm.dataset.v || "";
  if (old.length !== s.length || tm.dataset.k !== parts.map((x) => x.cls).join("|")) { tm.innerHTML = parts.map((x, i) => `<span class="${cls(i)}"><span class="n">${esc(x.c)}</span></span>`).join(""); tm.dataset.k = parts.map((x) => x.cls).join("|"); }
  else if (old !== s) {
    [...s].forEach((c, i) => {
      if (c === old[i]) return;
      const ch = tm.children[i];
      ch.className = cls(i);
      if (cfg.anim === "none") { ch.innerHTML = `<span class="n">${esc(c)}</span>`; return; }
      ch.innerHTML = `<span class="o a-${cfg.anim}">${esc(old[i])}</span><span class="n a-${cfg.anim}">${esc(c)}</span>`;
      setTimeout(() => ch.querySelector(".o")?.remove(), 700);
    });
  }
  tm.dataset.v = s;
  const dt = el.querySelector(".dt"), ds = dateText(cfg, d);
  if (dt.textContent !== ds) dt.textContent = ds;
  dt.style.display = ds ? "" : "none";
}

// ---------------------------------------------------------------- the stage
function stageCss() {
  if (document.getElementById("cca-vw-stage-style")) return;
  const st = document.createElement("style");
  st.id = "cca-vw-stage-style";
  st.textContent = `
[data-vwstage]{position:fixed;inset:0;z-index:2800;background:#000;overflow:hidden;color:#fff;font:14px system-ui,sans-serif;outline:none}
[data-vwstage].idle{cursor:none}
[data-vwstage] canvas{position:absolute;inset:0;width:100%;height:100%}
[data-vwstage] .fallback{position:absolute;inset:0}
[data-vwstage] .fallback img{position:absolute;inset:0;width:100%;height:100%;transition:opacity 1s}
[data-vwstage] .clk{position:absolute;display:flex;flex-direction:column;gap:.08em;line-height:1.05;pointer-events:none;font-variant-numeric:tabular-nums;z-index:3}
[data-vwstage] .clk .tm{font-size:var(--cs);white-space:nowrap;font-weight:600}
[data-vwstage] .clk .dt{font-size:calc(var(--cs) * .28);white-space:nowrap}
[data-vwstage] .clk .ch{display:inline-block;position:relative}
[data-vwstage] .clk .ch .o{position:absolute;left:0;top:0;width:100%}
[data-vwstage] .clk.fw .ch.d{width:var(--dw);text-align:center}
[data-vwstage] .clk.fs .ch.s{width:var(--sw);text-align:center}
[data-vwstage] .clk .ch.sec{font-size:calc(var(--ssz, 1) * 1em)}
[data-vwstage] .clk .ch.gap{width:.25em}
[data-vwstage] .clk .o{animation-duration:.5s;animation-fill-mode:forwards}[data-vwstage] .clk .n{animation-duration:.5s;animation-fill-mode:both}
[data-vwstage] .clk .a-fade.o{animation-name:ccavFo}[data-vwstage] .clk .a-fade.n{animation-name:ccavFi}
[data-vwstage] .clk .a-pushL.o{animation-name:ccavLo}[data-vwstage] .clk .a-pushL.n{animation-name:ccavLi}
[data-vwstage] .clk .a-pushR.o{animation-name:ccavRo}[data-vwstage] .clk .a-pushR.n{animation-name:ccavRi}
[data-vwstage] .clk .a-pushU.o{animation-name:ccavUo}[data-vwstage] .clk .a-pushU.n{animation-name:ccavUi}
[data-vwstage] .clk .a-pushD.o{animation-name:ccavDo}[data-vwstage] .clk .a-pushD.n{animation-name:ccavDi}
[data-vwstage] .clk .a-zoomIn.o{animation-name:ccavZo}[data-vwstage] .clk .a-zoomIn.n{animation-name:ccavZi}
[data-vwstage] .clk .a-zoomOut.o{animation-name:ccavZo2}[data-vwstage] .clk .a-zoomOut.n{animation-name:ccavZi2}
[data-vwstage] .clk .a-wipeX.o{animation-name:ccavWXo}[data-vwstage] .clk .a-wipeX.n{animation-name:ccavWXi}
[data-vwstage] .clk .a-wipeY.o{animation-name:ccavWYo}[data-vwstage] .clk .a-wipeY.n{animation-name:ccavWYi}
[data-vwstage] .clk .a-circle.o{animation-name:ccavFo}[data-vwstage] .clk .a-circle.n{animation-name:ccavCi}
[data-vwstage] .clk .a-blur.o{animation-name:ccavBo}[data-vwstage] .clk .a-blur.n{animation-name:ccavBi}
[data-vwstage] .clk .a-pixel.o{animation-name:ccavBo;animation-timing-function:steps(4)}[data-vwstage] .clk .a-pixel.n{animation-name:ccavBi;animation-timing-function:steps(4)}
[data-vwstage] .clk .a-dissolve.o{animation-name:ccavFo;animation-timing-function:steps(6)}[data-vwstage] .clk .a-dissolve.n{animation-name:ccavFi;animation-timing-function:steps(6)}
[data-vwstage] .clk .a-rotate.o{animation-name:ccavTo}[data-vwstage] .clk .a-rotate.n{animation-name:ccavTi}
[data-vwstage] .clk .a-diamond.o{animation-name:ccavFo}[data-vwstage] .clk .a-diamond.n{animation-name:ccavKi}
[data-vwstage] .clk .a-curtain.o{animation-name:ccavFo}[data-vwstage] .clk .a-curtain.n{animation-name:ccavOi}
@keyframes ccavFo{to{opacity:0}}@keyframes ccavFi{from{opacity:0}}
@keyframes ccavLo{to{transform:translateX(-60%);opacity:0}}@keyframes ccavLi{from{transform:translateX(60%);opacity:0}}
@keyframes ccavRo{to{transform:translateX(60%);opacity:0}}@keyframes ccavRi{from{transform:translateX(-60%);opacity:0}}
@keyframes ccavUo{to{transform:translateY(-60%);opacity:0}}@keyframes ccavUi{from{transform:translateY(60%);opacity:0}}
@keyframes ccavDo{to{transform:translateY(60%);opacity:0}}@keyframes ccavDi{from{transform:translateY(-60%);opacity:0}}
@keyframes ccavZo{to{transform:scale(1.6);opacity:0}}@keyframes ccavZi{from{transform:scale(.4);opacity:0}}
@keyframes ccavZo2{to{transform:scale(.4);opacity:0}}@keyframes ccavZi2{from{transform:scale(1.6);opacity:0}}
@keyframes ccavWXo{from{clip-path:inset(-50% -50% -50% -50%)}to{clip-path:inset(-50% -50% -50% 100%)}}@keyframes ccavWXi{from{clip-path:inset(-50% 100% -50% -50%)}to{clip-path:inset(-50% -50% -50% -50%)}}
@keyframes ccavWYo{from{clip-path:inset(-50% -50% -50% -50%)}to{clip-path:inset(100% -50% -50% -50%)}}@keyframes ccavWYi{from{clip-path:inset(-50% -50% 100% -50%)}to{clip-path:inset(-50% -50% -50% -50%)}}
@keyframes ccavCi{from{clip-path:circle(0% at 50% 50%)}to{clip-path:circle(150% at 50% 50%)}}
@keyframes ccavBo{to{filter:blur(8px);opacity:0}}@keyframes ccavBi{from{filter:blur(8px);opacity:0}}
@keyframes ccavTo{to{transform:rotate(90deg) scale(.5);opacity:0}}@keyframes ccavTi{from{transform:rotate(-90deg) scale(.5);opacity:0}}
@keyframes ccavKi{from{clip-path:polygon(50% 50%,50% 50%,50% 50%,50% 50%)}to{clip-path:polygon(50% -150%,250% 50%,50% 250%,-150% 50%)}}
@keyframes ccavOi{from{clip-path:inset(-50% 50% -50% 50%)}to{clip-path:inset(-50% -50% -50% -50%)}}
[data-vwstage] .cap{position:absolute;left:16px;bottom:12px;z-index:3;font-size:13px;text-shadow:0 1px 4px #000;opacity:.85}
[data-vwstage] .hud{position:absolute;left:50%;top:14px;transform:translateX(-50%);z-index:4;display:flex;gap:6px;padding:6px;border-radius:10px;background:#000a;transition:opacity .3s}
[data-vwstage].idle .hud{opacity:0;pointer-events:none}
[data-vwstage] .hud button{background:#20252e;color:#e4e7eb;border:1px solid #3a4250;border-radius:6px;padding:4px 10px;cursor:pointer;font:inherit}
[data-vwstage] .hud .nm{align-self:center;max-width:40vw;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:0 6px;color:#ffffff}
`;
  document.head.appendChild(st);
}

function ordered(list, order) {
  const a = list.slice();
  if (order === "random") for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  else if (order === "new") a.sort((x, y) => (y.mtime || 0) - (x.mtime || 0));
  else if (order === "old") a.sort((x, y) => (x.mtime || 0) - (y.mtime || 0));
  return a;
}

async function pickScreen(label) {
  if (!label || !("getScreenDetails" in window)) return null;
  try { const d = await window.getScreenDetails(); return d.screens.find((s) => s.label === label) || null; } catch { return null; }
}

export async function openShow(list, { mode = "slides", start = "", windowed = false, onClose = null } = {}) {
  if (stage) stage.close();
  const cfg = photoCfg(mode), ccfg = clockCfg();
  if (mode === "slides" && !list.length) { toast("スライドショーにできる画像がありません"); return; }
  stageCss();
  const el = document.createElement("div");
  el.id = "cca-vw-stage";
  el.tabIndex = -1;
  el.dataset.noTheme = "1"; // the background and clock colors are the user's own choice
  el.dataset.vwstage = "1"; // its own fixed look (not recolored by the theme)
  el.innerHTML = `<canvas class="gl"></canvas><canvas class="ov"></canvas><div class="clk"></div><div class="cap"></div>
    <div class="hud"><button data-s="prev" title="前へ(←)">◀</button><button data-s="pause" title="一時停止(Space)">⏸</button><button data-s="next" title="次へ(→)">▶</button>
      <span class="nm"></span><button data-s="clock" title="時計を出す・隠す">🕒</button><button data-s="fs" title="全画面とウィンドウを切り替える">⛶</button><button data-s="set" title="設定">⚙</button><button data-s="x" title="閉じる(Esc)">✕</button></div>`;
  document.body.appendChild(el);
  const s = {
    el, mode, list: [], i: 0, A: null, B: null, transAt: 0, transType: 0, playing: true, nextAt: 0, raf: 0, gl: null, t0: performance.now(),
    over: null, overState: { ps: [] }, overId: "", drops: new Float32Array(24), dropI: 0, lastT: performance.now(), clockOn: mode === "clock" || cfg.clock, clockTimer: 0,
    idleTimer: 0, loading: false, cache: new Map(),
  };
  stage = s;
  const photos = mode === "slides" || ccfg.photos;
  s.list = photos ? ordered(list, cfg.order) : [];
  if (cfg.order === "name" && start) s.i = Math.max(0, s.list.findIndex((x) => x.path === start));
  window.__ccavShow = s;
  try { s.gl = new Renderer(el.querySelector("canvas.gl")); }
  catch (e) { console.warn("[viewer] WebGL is not available; showing without the picture effects", e); el.querySelector("canvas.gl").remove(); el.insertAdjacentHTML("afterbegin", `<div class="fallback"></div>`); }
  s.apply = () => applyCfg(s);
  s.close = () => { closeShow(s); onClose?.(); };
  applyCfg(s);

  if (!windowed) {
    const scr = await pickScreen(cfg.screen);
    try { await el.requestFullscreen(scr ? { screen: scr } : undefined); } catch { /* the window size is used instead */ }
  }
  el.focus();
  el.addEventListener("click", (e) => {
    if (e.target.closest("#cca-vw-dlg")) return;
    const k = e.target.closest("[data-s]")?.dataset.s;
    // a click on the picture: the left half goes back, the right half goes on
    if (!k && !e.target.closest(".hud") && s.list.length) { const r = el.getBoundingClientRect(); go(s, e.clientX - r.left < r.width / 2 ? -1 : 1); return; }
    if (k === "prev") go(s, -1);
    else if (k === "next") go(s, 1);
    else if (k === "pause") { s.playing = !s.playing; e.target.textContent = s.playing ? "⏸" : "▶"; s.nextAt = performance.now() + photoCfg(s.mode).interval * 1000; }
    else if (k === "fs") { if (document.fullscreenElement) document.exitFullscreen().catch(() => { }); else el.requestFullscreen?.().catch(() => { }); }
    else if (k === "clock") { s.clockOn = !s.clockOn; applyCfg(s); }
    else if (k === "set") showSettingsDialog(() => applyCfg(s));
    else if (k === "x") s.close();
  });
  const wake = () => { el.classList.remove("idle"); clearTimeout(s.idleTimer); s.idleTimer = setTimeout(() => el.classList.add("idle"), 2500); };
  el.addEventListener("pointermove", wake);
  wake();
  s.key = (e) => {
    if (document.getElementById("cca-vw-dlg")) return;
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); s.close(); }
    else if (e.key === "ArrowRight") { e.preventDefault(); go(s, 1); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); go(s, -1); }
    else if (e.key === " ") { e.preventDefault(); el.querySelector("[data-s=pause]").click(); }
  };
  addEventListener("keydown", s.key, true);
  if (s.list.length) await show(s, s.i, true);
  s.nextAt = performance.now() + cfg.interval * 1000;
  s.raf = requestAnimationFrame((t) => frame(s, t));
}

function applyCfg(s) {
  const cfg = photoCfg(s.mode), ccfg = clockCfg(), fx = fxCfg();
  const clk = s.el.querySelector(".clk");
  clk.style.display = s.clockOn ? "" : "none";
  clearInterval(s.clockTimer);
  if (s.clockOn) { styleClock(clk, ccfg); tickClock(clk, ccfg); s.clockTimer = setInterval(() => tickClock(clk, clockCfg()), 250); }
  s.post = POST.find((x) => x.id === fx.post) || null;
  s.postP = new Float32Array(6); s.postC = [1, 1, 1];
  if (s.post) {
    const P = fxParams(s.post);
    s.post.p.filter((x) => x.type === "range").slice(0, 6).forEach((x, i) => { s.postP[i] = +P[x.k]; });
    const col = s.post.p.find((x) => x.type === "color");
    if (col) s.postC = hex3(P[col.k]);
  }
  if (s.gl) s.gl.setPost(s.post);
  const over = OVER.find((x) => x.id === fx.over) || null;
  if ((over?.id || "") !== s.overId) { s.overState = { ps: [] }; s.overId = over?.id || ""; }
  s.over = over;
  s.overP = over ? fxParams(over) : null;
  s.bg = hex3(cfg.bg);
  s.el.style.background = cfg.bg;
  s.el.querySelector(".cap").style.display = cfg.caption ? "" : "none";
}

async function show(s, i, first = false) {
  if (!s.list.length || s.loading) return;
  s.loading = true;
  const n = s.list.length;
  s.i = ((i % n) + n) % n;
  const item = s.list[s.i];
  s.el.querySelector(".hud .nm").textContent = item.name;
  s.el.querySelector(".cap").textContent = item.name;
  try {
    const maxSide = Math.min(4096, Math.max(screen.width, screen.height) * (devicePixelRatio || 1) * 1.25);
    const pic = await loadPic(item, maxSide);
    if (s.gl) {
      const tex = s.gl.texFrom(pic.src);
      const next = { tex, w: pic.w, h: pic.h };
      if (first || !s.A) { s.A = next; s.B = null; }
      else {
        if (s.B) { s.gl.gl.deleteTexture(s.A.tex); s.A = s.B; }
        s.B = next;
        const sel = (photoCfg(s.mode).trans || []).filter((k) => TRANS.some((x) => x[0] === k));
        const k = sel.length ? sel[Math.floor(Math.random() * sel.length)] : "fade";
        s.transType = Math.max(0, TRANS.findIndex((x) => x[0] === k));
        s.transAt = performance.now();
      }
    } else {
      const fb = s.el.querySelector(".fallback");
      const img = document.createElement("img");
      img.src = pic.src instanceof HTMLCanvasElement ? pic.src.toDataURL() : pic.src.src;
      img.style.objectFit = photoCfg(s.mode).fit === "cover" ? "cover" : "contain";
      img.style.opacity = "0";
      fb.appendChild(img);
      requestAnimationFrame(() => { img.style.opacity = "1"; });
      while (fb.children.length > 2) fb.firstElementChild.remove();
    }
  } catch (e) {
    console.warn("[viewer] could not show", item.path, e);
  } finally { s.loading = false; }
  if (s.list.length > 1 && photoCfg(s.mode).order === "random" && s.i === s.list.length - 1) { /* a new order after one round */ s.reshuffle = true; }
}

function go(s, d) {
  if (s.reshuffle && d > 0 && s.i === s.list.length - 1) { s.list = ordered(s.list, "random"); s.reshuffle = false; show(s, 0); }
  else show(s, s.i + d);
  s.nextAt = performance.now() + photoCfg(s.mode).interval * 1000;
}

function frame(s, now) {
  if (!s.el.isConnected) return;
  s.raf = requestAnimationFrame((t) => frame(s, t));
  const cfg = photoCfg(s.mode);
  const dt = Math.min(0.1, (now - s.lastT) / 1000);
  s.lastT = now;
  const t = (now - s.t0) / 1000;
  if (s.playing && s.list.length > 1 && now >= s.nextAt && !s.loading) go(s, 1);
  const dpr = Math.min(2, devicePixelRatio || 1), W = Math.round(s.el.clientWidth * dpr), H = Math.round(s.el.clientHeight * dpr);
  if (s.gl && W && H) {
    s.gl.resize(W, H);
    let prog = 1;
    if (s.B) {
      prog = (now - s.transAt) / (Math.max(0.05, cfg.dur) * 1000);
      if (prog >= 1) { s.gl.gl.deleteTexture(s.A.tex); s.A = s.B; s.B = null; prog = 1; }
    }
    if (s.post?.id === "drops" && Math.random() < (s.postP[0] || 0.6) * dt) {
      const k = (s.dropI++ % 8) * 3;
      s.drops[k] = Math.random(); s.drops[k + 1] = Math.random(); s.drops[k + 2] = t;
    }
    s.gl.draw({ A: s.A, B: s.B, prog: s.B ? prog : 0, type: s.transType, fit: cfg.fit === "cover" ? 1 : 0, bg: s.bg, t, postP: s.postP, postC: s.postC, drops: s.drops });
  }
  const ov = s.el.querySelector("canvas.ov");
  const g = ov.getContext("2d");
  const cw = s.el.clientWidth, ch = s.el.clientHeight;
  if (ov.width !== Math.round(cw * dpr) || ov.height !== Math.round(ch * dpr)) { ov.width = Math.round(cw * dpr); ov.height = Math.round(ch * dpr); }
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, cw, ch);
  if (s.over) { try { s.over.draw(g, s.overState, s.overP, cw, ch, dt, t); } catch (e) { console.error("[viewer] effect", s.over.id, e); s.over = null; } }
}

function closeShow(s) {
  cancelAnimationFrame(s.raf);
  clearInterval(s.clockTimer);
  clearTimeout(s.idleTimer);
  removeEventListener("keydown", s.key, true);
  if (document.fullscreenElement) document.exitFullscreen().catch(() => { });
  s.gl?.dispose();
  s.el.remove();
  if (stage === s) stage = null;
}

// ---------------------------------------------------------------- settings (slideshow / clock / background effects)
function paramRows(def, P) {
  return def.p.map((x) => x.type === "color"
    ? `<label class="f" style="min-width:120px;flex:0 1 140px">${esc(T(x.n))}<input type="color" data-fp="${x.k}" value="${esc(P[x.k])}"></label>`
    : `<label class="f">${esc(T(x.n))} <span class="note" data-fv="${x.k}">${P[x.k]}</span><input type="range" data-fp="${x.k}" min="${x.min}" max="${x.max}" step="${x.step}" value="${P[x.k]}"></label>`).join("");
}

export async function showSettingsDialog(onChange) {
  const cfg = showCfg(), cc = clockCfg(), fx = fxCfg();
  const fl = await fontList();
  let screens = [];
  const box = document.createElement("div");
  const opt = (arr, cur) => arr.map(([k, n]) => `<option value="${k}" ${String(cur) === String(k) ? "selected" : ""}>${esc(T(n))}</option>`).join("");
  const tabsHtml = (cur) => [["show", "スライドショー"], ["clock", "時計"], ["fx", "背景効果"]].map(([k, n]) => `<button data-tab="${k}" class="${k === cur ? "pri" : ""}">${esc(T(n))}</button>`).join("");
  box.innerHTML = `<div class="tabs">${tabsHtml("show")}</div>
  <div data-pg="show">
    <div class="row"><label class="f">${esc(T("順番"))}<select data-c="show.order">${opt(ORDER, cfg.order)}</select></label>
      <label class="f">${esc(T("切り替える間隔(秒)"))}<input type="number" data-c="show.interval" min="1" max="3600" step="1" value="${cfg.interval}"></label>
      <label class="f">${esc(T("切り替えにかける時間(秒)"))}<input type="number" data-c="show.dur" min="0.1" max="10" step="0.1" value="${cfg.dur}"></label></div>
    <div class="row"><label class="f">${esc(T("画像の合わせ方"))}<select data-c="show.fit">${opt([["contain", "全体を表示"], ["cover", "画面を埋める(はみ出た所は切る)"]], cfg.fit)}</select></label>
      <label class="f" style="flex:0 1 120px">${esc(T("背景の色"))}<input type="color" data-c="show.bg" value="${esc(cfg.bg)}"></label>
      <label class="f">${esc(T("表示するディスプレイ"))}<select data-c="show.screen"><option value="">${esc(T("今のディスプレイ"))}</option>${cfg.screen ? `<option value="${esc(cfg.screen)}" selected>${esc(cfg.screen)}</option>` : ""}</select></label></div>
    <div class="row"><button data-screens>${esc(T("ディスプレイの一覧を読む"))}</button><span class="note">${esc(T("別のディスプレイを選ぶには、ブラウザーの「ウィンドウの管理」の許可が要ります(Chrome・Edge)。"))}</span></div>
    <div class="row"><label><input type="checkbox" data-c="show.caption" ${cfg.caption ? "checked" : ""}> ${esc(T("ファイル名を出す"))}</label>
      <label><input type="checkbox" data-c="show.clock" ${cfg.clock ? "checked" : ""}> ${esc(T("スライドショーでも時計を出す"))}</label></div>
    <fieldset><legend>${esc(T("切り替え効果(選んだものから毎回ランダム)"))}</legend>
      <div class="row"><button data-allt="1">${esc(T("すべて選ぶ"))}</button><button data-allt="0">${esc(T("すべて外す"))}</button></div>
      <div class="chk">${TRANS.map(([k, n]) => `<label><input type="checkbox" data-tr="${k}" ${cfg.trans.includes(k) ? "checked" : ""}> ${esc(T(n))}</label>`).join("")}</div></fieldset>
  </div>
  <div data-pg="clock" hidden>
    <div class="row"><label><input type="checkbox" data-c="clock.photos" ${cc.photos ? "checked" : ""}> ${esc(T("時計の後ろに写真を出す(フォトフレーム)"))}</label>
      <label><input type="checkbox" data-c="clock.h12" ${cc.h12 ? "checked" : ""}> ${esc(T("12 時間表示"))}</label>
      <label><input type="checkbox" data-c="clock.sec" ${cc.sec ? "checked" : ""}> ${esc(T("秒を出す"))}</label>
      <label><input type="checkbox" data-c="clock.secColon" ${cc.secColon !== false ? "checked" : ""}> ${esc(T("秒の前の「:」を出す"))}</label>
      <label class="f" style="flex:0 1 220px">${esc(T("秒の大きさ(%)"))} <span class="note" data-cv="clock.secSize">${cc.secSize}</span><input type="range" data-c="clock.secSize" min="20" max="100" step="5" value="${cc.secSize}"></label>
      <label class="f" style="flex:0 1 220px">${esc(T("AM・PM の位置(12 時間表示)"))}<select data-c="clock.ampm">${opt(AMPM, cc.ampm)}</select></label></div>
    <div class="row"><label class="f">${esc(T("日付"))}<select data-c="clock.date">${opt(DATE, cc.date)}</select></label>
      <label class="f">${esc(T("フォント"))}<select data-c="clock.font">${fontOptions(fl.fonts || [], cc.font)}</select></label>
      <label class="f">${esc(T("数字が変わるときの効果"))}<select data-c="clock.anim">${opt(ANIM, cc.anim)}</select></label></div>
    <div class="row"><label class="f" style="flex:0 1 110px">${esc(T("文字の色"))}<input type="color" data-c="clock.color" value="${esc(cc.color)}"></label>
      <label class="f" style="flex:0 1 110px">${esc(T("縁取りの色"))}<input type="color" data-c="clock.ocolor" value="${esc(cc.ocolor)}"></label>
      <label class="f">${esc(T("縁取りの太さ"))} <span class="note" data-cv="clock.ow">${cc.ow}</span><input type="range" data-c="clock.ow" min="0" max="8" step="0.5" value="${cc.ow}"></label>
      <label class="f">${esc(T("影の強さ"))} <span class="note" data-cv="clock.shadow">${cc.shadow}</span><input type="range" data-c="clock.shadow" min="0" max="40" step="1" value="${cc.shadow}"></label></div>
    <div class="row"><label class="f">${esc(T("大きさ(画面の高さに対する %)"))} <span class="note" data-cv="clock.size">${cc.size}</span><input type="range" data-c="clock.size" min="3" max="40" step="0.5" value="${cc.size}"></label>
      <label class="f">${esc(T("不透明度"))} <span class="note" data-cv="clock.op">${cc.op}</span><input type="range" data-c="clock.op" min="0.1" max="1" step="0.05" value="${cc.op}"></label>
      <label class="f">${esc(T("下地の濃さ"))} <span class="note" data-cv="clock.plate">${cc.plate}</span><input type="range" data-c="clock.plate" min="0" max="0.9" step="0.05" value="${cc.plate}"></label></div>
    <div class="row"><label class="f">${esc(T("位置"))}<select data-c="clock.pos">${opt(POS, cc.pos)}</select></label>
      <label class="f">${esc(T("横の余白(%)"))} <span class="note" data-cv="clock.dx">${cc.dx}</span><input type="range" data-c="clock.dx" min="0" max="40" step="0.5" value="${cc.dx}"></label>
      <label class="f">${esc(T("縦の余白(%)"))} <span class="note" data-cv="clock.dy">${cc.dy}</span><input type="range" data-c="clock.dy" min="0" max="40" step="0.5" value="${cc.dy}"></label></div>
    <div class="row"><label class="f">${esc(T("数字 1 文字の幅(em・0 でフォントのまま)"))} <span class="note" data-cv="clock.dw">${cc.dw}</span><input type="range" data-c="clock.dw" min="0" max="1.2" step="0.01" value="${cc.dw}"></label>
      <label class="f">${esc(T("「:」の幅(em・0 でフォントのまま)"))} <span class="note" data-cv="clock.sw">${cc.sw}</span><input type="range" data-c="clock.sw" min="0" max="1" step="0.01" value="${cc.sw}"></label></div>
    <p class="note">${esc(T("数字の幅がフォントによってそろわず、時計が毎秒ずれるときは、数字 1 文字の幅を決めてください(0.6 前後から合わせます)。"))}</p>
    <p class="note">${esc(T("フォントは CCA Generator と同じものを使えます。追加は「⚙ 設定」の「フォントを追加」からできます。"))}</p>
  </div>
  <div data-pg="fx" hidden>
    <p class="note">${esc(T("スライドショーと時計の背景に掛ける効果です。「画像の効果」と「重ねる効果」を 1 つずつ組み合わせられます。"))}</p>
    <fieldset><legend>${esc(T("画像の効果"))}</legend><div class="row"><select data-fx="post" style="flex:1"><option value="">${esc(T("なし"))}</option>${POST.map((x) => `<option value="${x.id}" ${fx.post === x.id ? "selected" : ""}>${esc(T(x.name))}</option>`).join("")}</select>
      <button data-fxreset="post">${esc(T("設定を元に戻す"))}</button></div><div class="row" data-fxp="post"></div></fieldset>
    <fieldset><legend>${esc(T("重ねる効果"))}</legend><div class="row"><select data-fx="over" style="flex:1"><option value="">${esc(T("なし"))}</option>${OVER.map((x) => `<option value="${x.id}" ${fx.over === x.id ? "selected" : ""}>${esc(T(x.name))}</option>`).join("")}</select>
      <button data-fxreset="over">${esc(T("設定を元に戻す"))}</button></div><div class="row" data-fxp="over"></div></fieldset>
  </div>`;
  const paint = (slot) => {
    const id = box.querySelector(`[data-fx="${slot}"]`).value, def = (slot === "post" ? POST : OVER).find((x) => x.id === id);
    box.querySelector(`[data-fxp="${slot}"]`).innerHTML = def ? paramRows(def, fxParams(def)) : "";
  };
  paint("post"); paint("over");
  const save = (group, k, v) => { saveSetting(group, { ...setting(group, {}), [k]: v }); onChange?.(); };
  box.addEventListener("click", async (e) => {
    const tab = e.target.closest("[data-tab]");
    if (tab) { const k = tab.dataset.tab; box.querySelector(".tabs").innerHTML = tabsHtml(k); for (const pg of $$("[data-pg]", box)) pg.hidden = pg.dataset.pg !== k; return; }
    const at = e.target.closest("[data-allt]");
    if (at) { for (const c of $$("[data-tr]", box)) c.checked = at.dataset.allt === "1"; saveTrans(); return; }
    const rs = e.target.closest("[data-fxreset]");
    if (rs) {
      const slot = rs.dataset.fxreset, id = box.querySelector(`[data-fx="${slot}"]`).value;
      if (!id) return;
      const f = fxCfg(); delete f.params[id]; saveSetting("fx", f); paint(slot); onChange?.(); return;
    }
    if (e.target.closest("[data-screens]")) {
      if (!("getScreenDetails" in window)) { toast("このブラウザーではディスプレイを選べません(Chrome・Edge で使えます)", "error"); return; }
      try {
        const d = await window.getScreenDetails();
        screens = d.screens;
        const sel = box.querySelector('[data-c="show.screen"]');
        sel.innerHTML = `<option value="">${esc(T("今のディスプレイ"))}</option>` + screens.map((sc, i) => `<option value="${esc(sc.label)}" ${sc.label === showCfg().screen ? "selected" : ""}>${esc(sc.label || T("ディスプレイ {0}", i + 1))} (${sc.width}×${sc.height}${sc.isPrimary ? " ・" + T("メイン") : ""})</option>`).join("");
      } catch (err) { toast(T("ディスプレイの一覧を読めませんでした: {0}", err.message), "error"); }
    }
  });
  const saveTrans = () => { const tr = $$("[data-tr]", box).filter((c) => c.checked).map((c) => c.dataset.tr); save("show", "trans", tr.length ? tr : ["fade"]); };
  const onInput = (e) => {
    const c = e.target.dataset.c;
    if (c) {
      const [group, k] = c.split(".");
      let v = e.target.type === "checkbox" ? e.target.checked : e.target.type === "number" || e.target.type === "range" ? +e.target.value : e.target.value;
      if (k === "interval") v = clamp(v || 8, 1, 3600);
      if (k === "dur") v = clamp(v || 1.2, 0.1, 10);
      const cv = box.querySelector(`[data-cv="${c}"]`); if (cv) cv.textContent = v;
      save(group, k, v);
      return;
    }
    if (e.target.dataset.tr) { saveTrans(); return; }
    const slot = e.target.dataset.fx;
    if (slot) { save("fx", slot, e.target.value); paint(slot); return; }
    const fp = e.target.dataset.fp;
    if (fp) {
      const slotEl = e.target.closest("[data-fxp]"), slot2 = slotEl.dataset.fxp, id = box.querySelector(`[data-fx="${slot2}"]`).value;
      const f = fxCfg();
      f.params[id] = { ...(f.params[id] || {}), [fp]: e.target.type === "color" ? e.target.value : +e.target.value };
      saveSetting("fx", f);
      const fv = slotEl.querySelector(`[data-fv="${fp}"]`); if (fv) fv.textContent = e.target.value;
      onChange?.();
    }
  };
  box.addEventListener("input", onInput);
  box.addEventListener("change", onInput);
  await dialog({ title: T("スライドショー・時計・背景効果の設定"), body: box, float: true, buttons: [{ k: "ok", label: T("閉じる"), primary: true }] });
}

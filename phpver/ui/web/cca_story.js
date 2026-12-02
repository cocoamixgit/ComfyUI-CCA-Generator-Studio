import "./cca_dbg.js";
import { T, lang } from "./cca_i18n.js";
import { api } from "../../scripts/api.js";
import { cardCss, PALETTE } from "./cca_sections.js";
import { enhanceNotes, fieldInfo, sectionCss } from "./cca_text.js";
import { mountShelf, shelfHtml, shelfCurrent, setShelfCurrent } from "./cca_shelf.js";
import { hoverText } from "./cca_hoverpv.js";
import { askYesNo, askNotice } from "./cca_shapes.js";

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const RETRY_OK = /\/(job_status|fetch_status|cancel|info|list|load)(\?|$)/;
async function netRetry(path, fn) {
  const n = RETRY_OK.test(path) ? 4 : 1; let last;
  for (let i = 0; i < n; i++) {
    try { return await fn(); } catch (e) {
      if (e?.http) throw e;
      last = e; if (i < n - 1) await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
    }
  }
  throw new Error(T("サーバーが処理中で、応答がありません。しばらく待ってから、もう一度お試しください。") + (last?.message ? ` (${last.message})` : ""));
}
const httpErr = (m) => Object.assign(new Error(m), { http: true });
async function rawPost(path, body) {
  const r = await netRetry(path, () => api.fetchApi(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.ok === false) throw httpErr(j.error || `HTTP ${r.status}`);
  return j;
}
const liveJobs = new Set(); let startingJobs = 0, pendingCancel = false;
const JOB_OPS = { "/cca_story/generate": "generate", "/cca_story/proofread": "proofread", "/cca_generator/hf_download": "hf_download" };
const JOB_LABEL = { write: "本文を書いています", ideas: "案を考えています", seed: "書き出しを作っています", protagonist: "主人公を作っています", title: "題名を作っています", synopsis: "あらすじを作っています", illust: "挿絵のプロンプトを作っています", proofread: "校正しています", hf_download: "ダウンロードしています" };
const DUR_KEY = "cca_op_dur";
const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));
const fmtSec = (n) => { n = Math.max(0, Math.round(n)); return n < 60 ? T("{0} 秒", n) : T("{0} 分 {1} 秒", Math.floor(n / 60), n % 60); };
const JOB_POS_KEY = "cca_jobs_pos";
const jobClamp = (box, x, y) => ({ x: Math.max(0, Math.min(innerWidth - 120, x)), y: Math.max(0, Math.min(innerHeight - Math.max(40, box.offsetHeight), y)) });
const jobPut = (box, p) => Object.assign(box.style, { left: p.x + "px", top: p.y + "px", right: "auto", bottom: "auto" });
function jobPlace(box) {
  const p = lsGet(JOB_POS_KEY, null);
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) { Object.assign(box.style, { left: "", top: "", right: "16px", bottom: "16px" }); return; }
  jobPut(box, jobClamp(box, p.x, p.y));
}
function jobBox() {
  let box = document.getElementById("cca-jobs");
  if (!box) {
    const st = document.createElement("style");
    st.textContent = `#cca-jobs{position:fixed;right:16px;bottom:16px;z-index:100000;display:flex;flex-direction:column;gap:8px;width:min(360px,calc(100vw - 32px))}
#cca-jobs .j{background:var(--card,#161a20);color:var(--text,#e4e7eb);border:1px solid var(--border,#3a4250);border-radius:8px;padding:10px 12px;font-size:13px;line-height:1.5;box-shadow:0 4px 16px rgba(0,0,0,.35)}
#cca-jobs .g{display:flex;align-items:center;gap:6px;cursor:grab;user-select:none;touch-action:none;background:var(--card,#161a20);color:var(--text,#e4e7eb);border:1px solid var(--border,#3a4250);border-radius:8px;padding:4px 10px;font-size:12px;line-height:1.5;box-shadow:0 4px 16px rgba(0,0,0,.35)}
#cca-jobs .g:active{cursor:grabbing}
#cca-jobs:not(:has(.j)) .g{display:none}
#cca-jobs .j b{font-weight:600}
#cca-jobs .j .t{display:flex;justify-content:space-between;align-items:center;gap:8px}
#cca-jobs .j .bar{height:8px;margin:6px 0;background:var(--card2,#0e1115);border:1px solid var(--border,#3a4250);border-radius:999px;overflow:hidden}
#cca-jobs .j .bar>i{display:block;height:100%;width:0;background:var(--accent,#3db4a6);transition:width .4s}
#cca-jobs .j .bar>i.ind{width:35%;animation:ccajob 1.1s ease-in-out infinite alternate}
#cca-jobs .j .s{color:var(--text,#e4e7eb);opacity:.85;font-size:12px}
#cca-jobs .j button{background:var(--card2,#20252e);color:var(--text,#e4e7eb);border:1px solid var(--border,#3a4250);border-radius:6px;padding:2px 8px;cursor:pointer;font:inherit;font-size:12px}
@keyframes ccajob{from{margin-left:0}to{margin-left:65%}}`;
    document.head.appendChild(st);
    box = document.createElement("div"); box.id = "cca-jobs"; document.body.appendChild(box);
    const g = document.createElement("div"); g.className = "g"; g.title = T("ドラッグで動かせます。ダブルクリックで元の場所に戻ります");
    g.textContent = "⠿ " + T("ドラッグで移動");
    box.appendChild(g);
    g.addEventListener("pointerdown", (e) => {
      if (e.button) return;
      const r = box.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
      try { g.setPointerCapture(e.pointerId); } catch { }
      const mv = (ev) => { box._p = jobClamp(box, ev.clientX - dx, ev.clientY - dy); jobPut(box, box._p); };
      const up = () => { g.removeEventListener("pointermove", mv); g.removeEventListener("pointerup", up); g.removeEventListener("pointercancel", up); if (box._p) lsSet(JOB_POS_KEY, box._p); };
      g.addEventListener("pointermove", mv); g.addEventListener("pointerup", up); g.addEventListener("pointercancel", up);
      e.preventDefault();
    });
    g.addEventListener("dblclick", () => { lsSet(JOB_POS_KEY, null); jobPlace(box); });
    window.addEventListener("resize", () => jobPlace(box));
  }
  jobPlace(box);
  const src = [...document.querySelectorAll("#cca-story,#cca-ui,#cca-ms,#cca-manuscript")].find((e) => e.offsetParent !== null) || document.body;
  const cs = getComputedStyle(src);
  for (const v of ["--card", "--card2", "--text", "--accent", "--border"]) { const x = cs.getPropertyValue(v); if (x && x.trim()) box.style.setProperty(v, x); }
  return box;
}
function jobItem(label, est, cancellable) {
  const el = document.createElement("div"); el.className = "j";
  el.innerHTML = `<div class="t"><b></b>${cancellable ? `<button type="button"></button>` : ""}</div><div class="bar"><i class="ind"></i></div><div class="s"></div>`;
  el.querySelector("b").textContent = label;
  let abort; const aborted = new Promise((r) => { abort = r; });
  const cb = el.querySelector("button"); if (cb) { cb.textContent = T("中止"); cb.onclick = () => { cb.disabled = true; cb.textContent = T("中止しています…"); el.querySelector("b").textContent = T("中止しています…"); post("/cca_story/cancel", {}).catch(() => {}); abort(); }; }
  jobBox().appendChild(el);
  const bar = el.querySelector(".bar>i"), sub = el.querySelector(".s"), E = { load: 0, gen: 0 };
  const show = (sec, e, txtEst, txtNone) => { sub.textContent = e ? txtEst(fmtSec(sec), fmtSec(e)) : txtNone(fmtSec(sec)); if (e) { bar.classList.remove("ind"); bar.style.width = `${Math.min(95, (100 * sec) / e)}%`; } else { bar.classList.add("ind"); bar.style.width = ""; } };
  return {
    E, aborted,
    tick(sec, ph) {
      if (el._dl) return;
      if (ph?.k === "load" && ph.total) { bar.classList.remove("ind"); bar.style.width = `${Math.min(100, (100 * ph.done) / ph.total)}%`; sub.textContent = T("モデルを読み込み中 {0} / {1}({2}%)・経過 {3}", ph.done, ph.total, Math.round((100 * ph.done) / ph.total), fmtSec(ph.el)); return; }
      if (ph?.k === "load") return show(ph.el, E.load, (a, b) => T("モデルを読み込み中 {0} / 目安 約 {1}(前回までの読み込み時間から)", a, b), (a) => T("モデルを読み込み中 {0}(初回は数分かかることがあります。進み具合は ComfyUI のコンソールの Loading weights に出ます)", a));
      if (ph?.k === "gen" && sec > 1) return show(ph.el, E.gen, (a, b) => T("文章を作成中 {0} / 目安 約 {1}(前回までの所要時間から)", a, b), (a) => T("文章を作成中 {0}(目安は、1 回終わると次から表示します)", a));
      sub.textContent = est ? T("経過 {0} / 目安 約 {1}(前回までの所要時間から)", fmtSec(sec), fmtSec(est)) : T("経過 {0}(初回は目安がありません。終わると、次から目安を表示します)", fmtSec(sec));
      if (est) { bar.classList.remove("ind"); bar.style.width = `${Math.min(95, (100 * sec) / est)}%`; }
    },
    set(pct, text) { el._dl = true; bar.classList.remove("ind"); bar.style.width = `${pct}%`; sub.textContent = text; },
    remove() { el.remove(); },
  };
}
const jobKey = (op, body) => `${op}:${body?.op || (body?.engines ? [...body.engines].sort().join("+") : "")}`;
export function jobEstimate(path, body) {
  const op = JOB_OPS[path], hist = (lsGet(DUR_KEY, {})[jobKey(op, body)] || []).slice().sort((a, b) => a - b);
  return hist.length ? hist[Math.floor(hist.length / 2)] : 0;
}
export const fmtDuration = (n) => fmtSec(n);
const durMed = (k) => { const h = (lsGet(DUR_KEY, {})[k] || []).slice().sort((a, b) => a - b); return h.length ? h[Math.floor(h.length / 2)] : 0; };
const durAdd = (k, v) => { if (!(v > 1)) return; const all = lsGet(DUR_KEY, {}); all[k] = [...(all[k] || []), Math.round(v)].slice(-5); lsSet(DUR_KEY, all); };
const loadKey = (body) => `load:${body?.llm?.choice || body?.llm?.model || ""}`;
export function estimateLines(llmCfg) {
  const g = durMed("gen:generate:write"), l = durMed(loadKey({ llm: llmCfg }));
  return [g ? T("所要時間の目安: 文章の作成 約 {0}", fmtSec(g)) : T("所要時間の目安: まだありません(終わると、次から表示します)"),
    l ? T("モデルの読み込み(最初の 1 回だけ): 約 {0}", fmtSec(l)) : T("モデルの読み込み(最初の 1 回だけ): 目安なし。初回は数分かかることがあります")];
}
export async function postJob(path, body, opt = {}) {
  const op = JOB_OPS[path];
  const key = jobKey(op, body);
  const label = opt.label || T(JOB_LABEL[body?.op] || JOB_LABEL[op] || "処理しています");
  const hist = (lsGet(DUR_KEY, {})[key] || []).slice().sort((a, b) => a - b);
  const est = hist.length ? hist[Math.floor(hist.length / 2)] : 0;
  const item = jobItem(label, est, true); item.aborted.then(() => { item.cancelled = true; });
  item.E.load = durMed(loadKey(body)); item.E.gen = durMed(`gen:${key}`);
  let lAt = null, gAt = null, lDur = 0;
  let onDl = null, id;
  if (op === "hf_download") {
    onDl = (e) => { const d = e.detail || {}; if (!d.total) return; const gb = (b) => (b / 1e9).toFixed(1), pct = Math.min(100, Math.round((100 * d.done) / d.total)); item.set(pct, T("{0} / {1} GB({2}%)・ファイル {3} / {4}", gb(d.done), gb(d.total), pct, d.index || 0, d.count || 0)); };
    api.addEventListener("cca_generator.download", onDl);
  }
  try {
    startingJobs++;
    try { ({ id } = await rawPost("/cca_story/job_start", { op, body })); } catch (e) { pendingCancel = false; throw e; } finally { startingJobs--; }
    liveJobs.add(id);
    if (pendingCancel) { pendingCancel = false; rawPost("/cca_story/cancel", { ids: [id] }).catch(() => {}); item.cancelled = true; }
    let fails = 0;
    for (;;) {
      await Promise.race([sleepMs(1000), item.aborted]);
      if (item.cancelled) throw new Error(T("中止しました。"));
      let s;
      try { s = await rawPost("/cca_story/job_status", { id }); fails = 0; } catch (e) { if (++fails > 60) throw e; continue; }
      if (s.phase === "load" && lAt === null) lAt = s.elapsed - (s.phase_el || 0);
      if (s.phase === "gen" && gAt === null) { gAt = s.elapsed - (s.phase_el || 0); if (lAt !== null) lDur = gAt - lAt; }
      item.tick(s.elapsed, s.phase ? { k: s.phase, el: s.phase_el || 0, done: s.done || 0, total: s.total || 0 } : null);
      if (s.state === "run") continue;
      if (s.state === "error") throw new Error(s.error || "error");
      if (s.elapsed > 1 && op !== "hf_download") { const all = lsGet(DUR_KEY, {}); all[key] = [...(all[key] || []), Math.round(s.elapsed)].slice(-5); lsSet(DUR_KEY, all); }
      if (op !== "hf_download") { durAdd(loadKey(body), lDur); if (gAt !== null) durAdd(`gen:${key}`, s.elapsed - gAt); }
      return s.result || {};
    }
  } finally { if (onDl) api.removeEventListener("cca_generator.download", onDl); item.remove(); if (id) liveJobs.delete(id); }
}
export async function post(path, body) {
  if (JOB_OPS[path]) return postJob(path, body);
  if (path === "/cca_story/cancel" && !body?.ids) {
    if (!liveJobs.size && startingJobs) pendingCancel = true;
    if (!liveJobs.size && !startingJobs) return { ok: true };
    return rawPost(path, { ids: [...liveJobs] });
  }
  return rawPost(path, body);
}
export async function get(path) {
  const r = await netRetry(path, () => api.fetchApi(path, { cache: "no-store" }));
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.ok === false) throw httpErr(j.error || `HTTP ${r.status}`);
  return j;
}
const pvCache = new Map();
export const pvClear = () => pvCache.clear();
export const previewLoader = (kind) => (id) => {
  const k = `${kind}/${id}`;
  if (!pvCache.has(k)) pvCache.set(k, get(`/cca_story/load?kind=${kind}&id=${encodeURIComponent(id)}`).then((j) => ({ title: j.data?.title || "", text: String(j.data?.text || "") })).catch(() => { pvCache.delete(k); return null; }));
  return pvCache.get(k);
};
export const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
export const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } };

export const PARTY_TESTED = "v1.5.0 (commit 3790b26)";
export function baseCss(id) {
  if (document.getElementById(id + "-style")) return;
  const s = document.createElement("style");
  s.id = id + "-style";
  s.textContent = `
#${id}{position:fixed;inset:0;z-index:1001;background:#000c;display:none;align-items:center;justify-content:center;font:14px/1.5 system-ui,"Segoe UI","Hiragino Sans","Yu Gothic UI",Meiryo,sans-serif;color:var(--text,#e4e7eb)}
#${id}.open{display:flex}
#${id} [hidden]{display:none!important}
#${id} .box{background:var(--bg,#1a1e25);border:1px solid var(--border,#303744);border-radius:10px;width:calc(100vw - 32px);height:calc(100vh - 32px);display:flex;flex-direction:column}
#${id} .hd{display:flex;gap:8px;align-items:center;padding:8px 12px;border-bottom:1px solid var(--border,#303744);flex-wrap:wrap}
#${id} .hd b{font-size:16px}
#${id} .main{flex:1;min-height:0;display:grid;grid-template-columns:300px minmax(0,1fr) 320px}
#${id} .col{overflow-y:auto;padding:8px 10px;display:flex;flex-direction:column;gap:8px;min-width:0}
#${id} .col.l{border-right:1px solid var(--border,#303744)}#${id} .col.r{border-left:1px solid var(--border,#303744)}
#${id} section{border:1px solid var(--border,#303744);border-radius:8px;padding:8px 10px;background:var(--card,#161a20)}
#${id} section>h4{margin:0 0 6px;font-size:14px;cursor:pointer}
#${id} .row{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:4px}
#${id} button{background:var(--card2,#20252e);color:var(--text,#e4e7eb);border:1px solid var(--border,#3a4250);border-radius:6px;padding:4px 9px;cursor:pointer;font:inherit;font-size:13px}
#${id} button:hover{border-color:var(--accent,#3db4a6)}
#${id} button.on,#${id} button.pri{background:var(--accent,#2b8f84);border-color:var(--accent,#3db4a6);color:var(--accent-fg,#fff)}
#${id} button:disabled{opacity:.5;cursor:default}
#${id} select,#${id} input[type=text],#${id} input[type=number],#${id} textarea{background:var(--sel-bg,var(--card,#0e1115));color:var(--sel-fg,var(--text,#e4e7eb));border:1px solid var(--sel-border,var(--border,#3a4250));border-radius:6px;padding:4px 7px;font:inherit;font-size:13px;min-width:0;max-width:100%;box-sizing:border-box}
#${id} input[type=text],#${id} textarea{width:100%}
#${id} select{flex:1}
#${id} textarea{resize:vertical;min-height:54px}
#${id} label.f{display:block;font-size:12px;color:var(--muted,#9fb0c2);margin-top:6px}
#${id} .note,#${id} .hint{font-size:13px;line-height:1.6;color:color-mix(in srgb,var(--text,#e4e7eb) 82%,transparent);margin-top:4px}
#${id} .warn{font-size:13px;line-height:1.6;color:var(--text,#e4e7eb);background:color-mix(in srgb,var(--warn,#d4a017) 16%,var(--card,#161a20));border:1px solid color-mix(in srgb,var(--warn,#d4a017) 60%,transparent);border-radius:6px;padding:6px 10px;margin-top:6px}
#${id} .warn:empty,#${id} .hint:empty,#${id} .note:empty{display:none}
#${id} .ok{color:var(--accent,#3db4a6)}
#${id} summary{cursor:pointer;font-size:12px;color:var(--muted,#9fb0c2);margin-top:8px}
#${id} details>div{margin-top:4px}
#${id} .bar{height:8px;background:var(--card,#0e1115);border-radius:999px;overflow:hidden;border:1px solid var(--border,#3a4250)}
#${id} .bar>i{display:block;height:100%;width:0;background:var(--accent,#3db4a6);transition:width .2s}
`;
  document.head.appendChild(s);
}

const hint = (t) => `<div class="hint note">${esc(T(t))}</div>`;
const illFmt = (t) => { const k = String(t || "").toLowerCase().replace(/ /g, ""); return !k ? "natural" : /illustrious|noob|pony/.test(k) ? "danbooru" : /sd1/.test(k) ? "tags_sd" : /sdxl/.test(k) ? "tags_sdxl" : /flux|qwenimage|krea|sensenova/.test(k) ? "natural_en" : "natural"; };
const ILL_FMT_LABEL = { natural: "英語の自然な文章", natural_en: "英語の自然な文章", tags_sd: "単語形式", tags_sdxl: "単語形式", danbooru: "タグ形式" };
const ILL_FMT_NOTE = { natural: "英語の自然な文章のプロンプトです。", natural_en: "英語の自然な文章のプロンプトです。", tags_sd: "SD1.5 向けの単語形式です。", tags_sdxl: "SDXL 向けの単語形式です。", danbooru: "Illustrious 向けのタグ形式です。" };
const MODEL_SRC = {
  qwen35_9b: [{ kind: "source", label: "Hugging Face: Qwen/Qwen3.5-9B", url: "https://huggingface.co/Qwen/Qwen3.5-9B" }],
  swallow_32b: [{ kind: "source", label: "Hugging Face: tokyotech-llm/Qwen3-Swallow-32B-RL-v0.2", url: "https://huggingface.co/tokyotech-llm/Qwen3-Swallow-32B-RL-v0.2" }, { kind: "search", label: "GGUF 版(有志の変換)を探す", url: "https://huggingface.co/models?search=Qwen3-Swallow%20GGUF" }],
  swallow_30b: [{ kind: "source", label: "Hugging Face: tokyotech-llm/Qwen3-Swallow-30B-A3B-RL-v0.2", url: "https://huggingface.co/tokyotech-llm/Qwen3-Swallow-30B-A3B-RL-v0.2" }, { kind: "search", label: "GGUF 版(有志の変換)を探す", url: "https://huggingface.co/models?search=Qwen3-Swallow%20GGUF" }],
  party_local: [{ kind: "source", label: "GitHub: comfyui_LLM_party", url: "https://github.com/heshengtao/comfyui_LLM_party" }],
};
const PARAM_DEF = { st: { t: 0.85, p: 0.92, k: 40 }, pf: { t: 0.5, p: 0.8, k: 20 } };
const paramsInner = (k) => `
      <details class="sub" data-k="lparams"><summary>${esc(T("文章の出し方(任意)"))}</summary>
        ${hint(k === "pf" ? "校正では、空欄のまま(おすすめの値)で使えます。変えたいときだけ入れます。" : "空欄のまま(おすすめの値)で使えます。変えたいときだけ入れます。")}
        <div class="f"><label class="l">${esc(T("温度(ばらつき)"))}</label><input type="number" min="0" max="2" step="0.05" data-l="${k}_temp" placeholder="${PARAM_DEF[k].t}">
          ${hint(k === "pf" ? "大きいほど言い回しがばらけ、小さいほど決まった言い方になります。0.1 のように下げすぎると、かえって悪くなる報告があります。" : "大きいほど言い回しがばらけ、小さいほど決まった言い方になります。")}</div>
        <div class="f"><label class="l">${esc(T("言葉の選び方(top_p)"))}</label><input type="number" min="0" max="1" step="0.05" data-l="${k}_top_p" placeholder="${PARAM_DEF[k].p}">
          ${hint("0〜1 の値です。小さいほど、無難な言葉だけを選びます。")}</div>
        <div class="f"><label class="l">${esc(T("候補の数(top_k)"))}</label><input type="number" min="1" max="200" step="1" data-l="${k}_top_k" placeholder="${PARAM_DEF[k].k}">
          ${hint("次の言葉の候補を、いくつまで考えるかです。小さいほど無難になります。")}</div>
        <label class="row" style="margin-top:8px"><input type="checkbox" data-l="${k}_think"> <span>${esc(T("考え込ませる"))}</span></label>
        ${hint(k === "pf" ? "入れると遅くなります。校正では切ったままをおすすめします。" : "入れると遅くなります。切ったままで使えます。")}
        <div class="row" style="margin-top:6px"><button data-c="lparams-reset" data-kind="${k}">${esc(T("おすすめの値に戻す"))}</button></div>
      </details>`;
const vramInner = (kind = "st") => `
      <div class="f" data-k="lmode"><label class="l">${esc(T("VRAM の分け方"))}</label>
        <select data-l="vram_mode"><option value="">${esc(T("自動(ComfyUI の設定のまま)"))}</option><option value="full">${esc(T("高スペック PC 用(VRAM がとても多い。すべて GPU に置く・いちばん速い)"))}</option><option value="fast">${esc(T("やや高スペック PC 用(GPU の約 9 割まで使う・速い)"))}</option><option value="balanced">${esc(T("標準的な PC 用(GPU の約 7 割まで使う)"))}</option><option value="low">${esc(T("低スペック PC 用(GPU の約 4.5 割まで使う・いちばん遅い。画像生成と同時に使うとき)"))}</option></select>
        ${hint("モデルのうち、GPU の VRAM に置く量を決めます。置ききれない分は、パソコンのメモリに置きます(そのぶん遅くなります)。「高スペック」はモデル全部を VRAM に置くので、VRAM が足りないとエラーになります。下の段ほど VRAM を空けて、画像生成と同時に使いやすくなります。迷ったら「自動」のままにします。")}
         <label class="row" style="margin-top:8px"><input type="checkbox" data-l="vram_manual"> <span>${esc(T("使う量を自分で決める(任意)"))}</span></label>
         <div data-k="lmanual" hidden>
           <div class="f"><label class="l">${esc(T("GPU ごとの使う量(GB)"))}</label><input type="text" data-l="gpu_gb_txt" placeholder="${esc(T("例: 10, 8"))}">
             ${hint("GPU が複数あるときは、0 番・1 番の順にカンマで区切ります。空なら自動です。0 を入れた GPU は使いません。")}<div class="hint" data-k="gpuinfo"></div></div>
           <div class="f"><label class="l">${esc(T("パソコンのメモリに置く量(GB)"))}</label><input type="number" min="0" step="1" data-l="cpu_gb">
             ${hint("GPU に置ききれない分の上限です。空なら自動です。")}</div>
         </div></div>
      <label class="row" style="margin-top:8px"><input type="checkbox" data-l="keep_loaded"> <span>${esc(T("使い終わっても読み込んだままにする"))}</span></label>
      ${hint("次の生成が速くなります。そのかわり、VRAM を使い続けます。画像を作るときに足りなくなったら、「VRAM から外す」を押してください。")}
      <details class="sub" data-k="ldetail"><summary>${esc(T("詳しい設定"))}</summary>
        <label class="row" style="margin-top:8px" data-k="lvram"><input type="checkbox" data-l="cpu_spill"> <span>${esc(T("足りない分をパソコンのメモリに置く"))}</span></label>
        ${hint("切ると、GPU に載らないモデルは読み込めず、エラーになります。")}
        <label class="row" style="margin-top:8px" data-k="lvram"><input type="checkbox" data-l="load_4bit"> <span>${esc(T("4bit に圧縮して読み込む"))}</span></label>
        ${hint("モデルを小さくして読み込みます。VRAM は約 4 分の 1 になり、精度は少し下がります。")}
        <div class="f" data-k="lgguf" style="margin-top:8px"><label class="l">${esc(T("一度に読める文章の長さ"))}</label>
          <select data-l="n_ctx"><option value="4096">${esc(T("短め(低スペック PC 向け)"))}</option><option value="8192">${esc(T("ふつう"))}</option><option value="16384">${esc(T("長め(高スペック PC 向け)"))}</option><option value="32768">${esc(T("とても長い(さらに高スペックな PC 向け)"))}</option></select>
          ${hint("長くすると、前の文章をたくさん覚えて書けます。そのぶんメモリを使います。")}</div>
        <div data-k="lparty" style="margin-top:8px">
          <div class="f"><label class="l">${esc(T("モデルを読み込む LLM Party の部品"))}</label><select data-l="party_loader"></select>
            ${hint("LLM Party のノードが見つかると、一覧に出ます。決まった部品を使いたいときだけ選びます。")}</div>
          <div class="f" style="margin-top:8px"><label class="l">${esc(T("文章を作る LLM Party の部品"))}</label><select data-l="party_chat"></select>
            ${hint("LLM Party のノードが見つかると、一覧に出ます。決まった部品を使いたいときだけ選びます。")}</div></div>
        <div class="f" data-k="lpmodel" style="margin-top:8px"><label class="l">${esc(T("読み込むモデル"))}</label><select data-l="model"></select>
          ${hint("LLM Party が見つけたモデルから選びます。")}</div>
      </details>
      <div class="row" style="margin-top:10px"><button data-c="unload">${esc(T("VRAM から外す"))}</button><span data-k="phelp"><button data-c="party-help">${esc(T("LLM Party の入れ方を見る"))}</button></span></div>
      ${hint("読み込んだモデルを VRAM から降ろして、メモリを空けます。")}
      ${paramsInner(kind)}`;
export function llmHtml(title, slim = false, kind = "st", bare = false) {
  const inner = `
      <div data-k="lchoicebox"${slim ? " hidden" : ""} style="margin-top:4px"><div class="row"><select data-l="choice" class="grow"></select><button data-c="lrefresh" title="${esc(T("モデルの一覧を読み直す"))}">🔄</button></div>
        <div class="row"><button data-c="lguide">${esc(T("📋 モデルの選び方・ライセンス"))}</button></div></div>
      <div class="hint" data-k="lchoice" style="margin:6px 0 8px"></div>
      ${vramInner(kind)}
      <div class="warn" data-k="lnote" style="margin-top:8px"></div>`;
  return bare ? inner : `    <section class="card"><h3>${title}</h3>${inner}</section>`;
}

const GENRES = ["ファンタジー", "SF", "現代ドラマ", "恋愛", "ミステリー", "ホラー", "歴史", "日常", "冒険", "学園"];
const THEMES = ["成長", "友情", "復讐", "謎解き", "再会", "旅", "喪失と再生", "サバイバル", "コメディ"];
const LLM_KEY = "cca_story_llm";
const FREE = "__free__";
const FREE_OPT = `<option value="${FREE}">${esc(T("自由入力"))}</option>`;
const freeInput = (label, ph) => `<input type="text" data-sf hidden aria-label="${esc(T(label))}" placeholder="${esc(T(ph))}" style="margin-top:6px">`;
const blank = () => ({
  title: "無題の物語", text: "", note: "", summary: "", series_ctx: "",
  setting: { genre: "", genreFree: "", theme: "", world: "", style: "novel3", styleFree: "", rules: "", protagonist: { mode: "you", name: "", first: "私", gender: "", desc: "" } },
  lorebook: [],
});
let ui = null, ctx = null, info = null;
const DRAFT_KEY = "cca_story_draft";
const mergeS = (d) => { const b = blank(); return { ...b, ...d, setting: { ...b.setting, ...(d?.setting || {}), _free: { ...(d?.setting?._free || {}) }, protagonist: { ...b.setting.protagonist, ...(d?.setting?.protagonist || {}) } }, lorebook: JSON.parse(JSON.stringify(d?.lorebook || [])) }; };
let draftTimer = 0;
const draftLater = () => { clearTimeout(draftTimer); draftTimer = setTimeout(() => { syncTab(); lsSet(TABS_KEY, { cur, items: tabs }); lsSet(DRAFT_KEY, { pid, S: { ...S, llm: undefined } }); }, 500); };
let S = blank(), pid = "";
let tabs = [], cur = 0;
const TABS_KEY = "cca_story_tabs";
let undo = [], redo = [], gen = null; // gen: { base, outs[], idx }
let llm = { choice: "", vram_mode: "", backend: "transformers", model: "", model_server: "", url: "http://127.0.0.1:8080/v1", gpu_gb: [], cpu_gb: "", gpu_gb_txt: "", vram_manual: false, cpu_spill: true, n_gpu_layers: -1, n_ctx: 8192, load_4bit: true, keep_loaded: false, ...lsGet(LLM_KEY, {}) };
Object.assign(llm, { n_gpu_layers: -1 });
if (!llm._kl) { llm.keep_loaded = true; llm._kl = 1; lsSet(LLM_KEY, llm); }

const $ = (s) => ui.querySelector(s);
const msg = (t, kind = "info") => ctx?.notify ? ctx.notify(t, kind, null, { toast: true }) : askNotice(t, { T });

function storyCss() {
  if (document.getElementById("cca-story-style")) return;
  const st = document.createElement("style");
  st.id = "cca-story-style";
  st.textContent = sectionCss("#cca-story") + `#cca-story .mdesc{margin-top:8px;font-size:13px;line-height:1.6}#cca-story .mdesc .lt{font-weight:600}
#cca-story .ibox{background:color-mix(in srgb,var(--text,#d5dbe2) 7%,var(--card,#20252e));border:1px solid var(--border,#303744);font-weight:400}#cca-story .hint.note{margin:2px 0 8px}
${cardCss("#cca-ui .area", "> .card[data-sec]", { "st-model": "blue", "st-shelf": "cyan", "st-prompt": "teal", "st-world": "purple", "st-chara": "pink", "st-style": "cyan", "st-lore": "lime", "st-ideas": "yellow", "st-img": "orange", "st-ill": "red", "st-vram": "gray" })}
#cca-story .viewer{align-items:stretch}
#cca-story .viewer textarea{height:var(--resh,62vh);border:0;border-radius:0;background:transparent;resize:none;line-height:1.9;padding:12px 14px;font-size:15px}
#cca-story .lore{border-top:1px solid var(--line);margin-top:8px;padding-top:6px;display:flex;flex-direction:column;gap:6px}
#cca-story .bar>i.busy{width:35%;animation:ccastbar 1.1s ease-in-out infinite alternate}
@keyframes ccastbar{from{margin-left:0}to{margin-left:65%}}
#cca-story details.card>div{margin-top:0}
#cca-story .warn{font-size:13px;line-height:1.6;color:var(--text);background:color-mix(in srgb,var(--warn,#d4a017) 16%,var(--card,#161a20));border:1px solid color-mix(in srgb,var(--warn,#d4a017) 60%,transparent);border-radius:6px;padding:6px 10px}
#cca-story .warn:empty,#cca-story .hint:empty{display:none}
#cca-story .hint{font-size:13px;line-height:1.6;color:color-mix(in srgb,var(--text) 82%,transparent)}
#cca-story details.sub{margin-top:8px}#cca-story details.sub>summary{cursor:pointer;margin-bottom:6px}
#cca-story .tabs{display:flex;gap:4px;flex-wrap:wrap;margin-bottom:8px}#cca-story .tabs button{flex:0 1 auto;max-width:14em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#cca-story .tabs button[data-st]:has(> .tt){display:inline-flex;align-items:center;min-width:0}#cca-story .tabs button > .tt{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#cca-story .tabs button > span[data-sx]{flex:none;opacity:.7;margin-left:4px}
#cca-story select{max-width:100%}#cca-story select[data-k="project"]{min-width:11em}#cca-story .resrow,#cca-story .row{flex-wrap:wrap}
`;
  document.head.appendChild(st);
}

function build(host) {
  storyCss();
  ui = document.createElement("div");
  ui.id = "cca-story";
  ui.className = "mid";
  const opts = (a) => a.map((x) => `<option value="${esc(x)}">${esc(x)}</option>`).join("");
  ui.innerHTML = `
    <div class="col area">
      <section class="card" data-sec="st-model">
        <h3>利用モデルの種類 <span class="sp"></span><button class="icon" data-c="lrefresh" title="モデルの一覧を読み直す">🔄</button></h3>
        <div class="typesel"><div class="f"><select data-tw="model_type"></select></div>
          <button data-c="mguide" title="文章を書く AI の種類・大きさ・ライセンス">📋 モデルの選び方・ライセンス</button></div>
        <div class="row tasksel" style="margin-top:10px"><div class="seg" data-k="modes">
          <button data-m="start">新しく始める</button><button data-m="continue" class="on">続きを書く</button><button data-m="do">行動</button><button data-m="say">セリフ</button><button data-m="img">画像から始める</button></div></div>
        <div class="ibox mdesc" data-k="mdesc" aria-live="polite"></div>
        <div data-k="imgbox" hidden style="margin-top:8px">
          <div class="row"><select data-k="img" class="grow"></select><button data-c="img-up">画像を選ぶ</button></div><input type="file" accept="image/*" data-k="file" hidden>
          <div class="row" style="margin-top:6px"><button class="pri" data-c="img-seed">画像から読み取る</button></div><div class="hint" data-k="imgnote" style="margin-top:6px"></div>
        </div>
        <div class="hint" data-k="lchoice" style="margin-top:8px"></div>
        <div class="warn" data-k="lnote" style="margin-top:6px"></div>
      </section>

      <section class="card" data-sec="st-shelf">
        <h3>本棚(シリーズ・話)</h3>
        ${shelfHtml("story")}
      </section>

      <section class="card" data-sec="st-prompt">
        <h3>続きの指示</h3>
        <div class="grid">
          <div class="f"><label class="l" data-k="inlabel">続きの方向(任意)</label><input type="text" data-k="input" placeholder="例: ここで敵が現れる"><div class="hint note" data-k="inhint" style="margin-top:4px"></div></div>
          <div class="f"><label class="l">長さ</label><select data-k="length"><option value="short">短め</option><option value="medium" selected>ふつう</option><option value="long">長め</option></select> ${hint("1回の生成で書く長さの目安です。短め 約 250 字 / ふつう 約 500 字 / 長め 約 900 字。")}</div></div>
        <div class="f" style="margin-top:8px"><label class="l">著者の注釈</label><input type="text" data-k="note" placeholder="例: 今は緊迫した戦闘シーン / 少しコミカルに"> ${hint("今の場面の雰囲気や、直前の指示です。次の文章が、毎回この方向に寄ります。場面が変わったら書き換えます。")}</div>
      </section>

      <section class="card" data-sec="st-world">
        <h3>世界観・ジャンル・テーマ</h3>
        <div class="grid">
          <div class="f"><label class="l">ジャンル</label><select data-s="genre" data-free><option value="">(選ばない)</option>${FREE_OPT}${opts(GENRES)}</select>${freeInput("ジャンルを入力", "例: 蒸気機関の島")} ${hint("AI が毎回読む設定です。選ばないと、AI が自由に決めます。一覧にないときは「自由入力」を選ぶと、入力欄が出ます。")}</div>
          <div class="f"><label class="l">テーマ</label><select data-s="theme" data-free><option value="">(選ばない)</option>${FREE_OPT}${opts(THEMES)}</select>${freeInput("テーマを入力", "例: 約束を守ること")} ${hint("物語全体で描きたいことです。選ばなくても使えます。一覧にないときは「自由入力」を選びます。")}</div></div>
        <div class="f" style="margin-top:8px"><label class="l">世界観・舞台の説明</label><textarea data-s="world" rows="4" placeholder="時代・場所・決まりごとなど"></textarea> ${hint("時代・場所・魔法や技術の決まりなど。AI は毎回これを読むので、長くなりすぎないようにします。")}</div>
      </section>

      <section class="card" data-sec="st-chara">
        <h3>主人公</h3>
        <div class="seg"><button data-pm="set">決める</button><button data-pm="you">決めない(あなた)</button><button data-pm="random" title="押すと、名前・一人称・性格を AI が自動で作ります">自動で作る</button></div>
        <div data-k="pset" style="margin-top:10px">
          <div class="grid"><div class="f"><label class="l">名前</label><input type="text" data-p="name"></div>
            <div class="f"><label class="l">一人称</label><select data-p="first" data-free>${FREE_OPT}<option>私</option><option>俺</option><option>僕</option><option>わたし</option><option>あたし</option><option>自分</option></select>${freeInput("一人称を入力", "例: 妾(わらわ)")} ${hint("一人称の文体や、主人公のセリフで使われます。一覧にないときは「自由入力」を選びます。")}</div>
            <div class="f"><label class="l">性別</label><select data-p="gender" data-free><option value="">(未指定)</option>${FREE_OPT}<option>女性</option><option>男性</option><option>その他</option></select>${freeInput("性別を入力", "例: 性別のない存在")}</div></div>
          <div class="f" style="margin-top:8px"><label class="l">性格・立場</label><textarea data-p="desc" rows="3"></textarea> ${hint("例: 無口な剣士 / 王都の見習い薬師。短くて構いません。")}</div>
          </div>
        <div class="hint" data-k="pnote" style="margin-top:6px"></div>
        <div class="warn" data-k="pwarn" style="margin-top:6px"></div>
      </section>

      <section class="card" data-sec="st-style">
        <h3>文体・視点</h3>
        <div class="f"><label class="l">文体・視点</label><select data-s="style"><option value="novel3">小説風(三人称)</option><option value="ln1">ライトノベル風(一人称)</option><option value="gamebook">TRPG・ゲームブック風(行動選択式)</option></select> ${hint("最初に決めておくと、書き方が安定します。ゲームブック風は、毎回の終わりに次の行動の選択肢を出します。")}</div>
        <div class="f" data-k="stylefree" style="margin-top:8px"><label class="l">文体・視点の追加指定</label><textarea data-s="styleFree" rows="2" placeholder="例: 一人称は「わたし」。やわらかい語り口で、情景を細かく書く"></textarea> ${hint("選んだ文体に付け足す指示です。空欄でも使えます。食い違うときは、こちらを優先します。")}</div>
        <div class="f" style="margin-top:8px"><label class="l">守ってほしいルール</label><textarea data-s="rules" rows="3" placeholder="例: 暴力描写は控えめに"></textarea> ${hint("毎回必ず守らせたいことです(例: 暴力描写は控えめに / 地の文は現在形)。")}</div>
      </section>

      <details class="card" data-sec="st-lore">
        <summary>ロアブック(登場人物・地名・用語)</summary>
        <div class="hint" style="margin-top:8px">本文に「キーワード」が出てきたときだけ、その設定を AI に読ませます。</div>
        <div class="lore" data-k="lore"></div>
        <div class="row" style="margin-top:8px"><button data-c="lore-add">追加</button><button data-c="lore-ai">AI に人物案を出させる</button></div>
      </details>

      <details class="card" data-sec="st-ideas">
        <summary>アイデア・行き詰まり解消</summary>
        <div class="row" style="margin:8px 0"><button data-i="stuck">次の展開案</button><button data-i="idea">アイデア出し</button><button data-i="world">世界観を深める</button><button data-i="chara">人物案</button><button data-i="summary">あらすじ</button></div>
        <textarea data-k="ideas" rows="6" placeholder="結果がここに出ます"></textarea>
        <div class="row" style="margin-top:8px"><button data-c="ideas-add">本文の最後に入れる</button><button data-c="ideas-note">注釈にする</button></div>
      </details>

      <details class="card" data-sec="st-ill">
        <summary>挿絵のプロンプト</summary>
        <div class="grid" style="margin-top:8px">
          <div class="f"><label class="l">使う画像モデル</label><select data-k="mtype"></select> ${hint("選ぶと、そのモデルに合う書き方でプロンプトを作ります。選ばないときは自然な文章で作ります。")}<div class="hint" data-k="mtypenote" style="margin:2px 0 4px"></div></div>
          <div class="f"><label class="l">場面</label><select data-k="scene"><option value="sel">選んだ範囲(なければ最後の部分)</option><option value="all">最後の 1000 字</option></select> ${hint("どの部分の挿絵のプロンプトを作るか選びます。")}</div></div>
        <div class="row" style="margin:8px 0"><button data-c="ill" class="pri">プロンプトを作る</button><button data-c="ill-copy">コピー</button><button data-c="ill-mark">挿絵の印を本文に入れる</button><button data-c="ill-use" title="選んだ画像モデルに切り替えて、このプロンプトを生成ページに入れます">この内容で画像を作る</button></div>
        <textarea data-k="ill" rows="5"></textarea><div class="hint" data-k="illnote" style="margin-top:6px"></div>
      </details>

      <details class="card" data-sec="st-vram">
        <summary>VRAM の分け方・詳しい設定</summary>
        <div style="margin-top:8px">${vramInner("st")}</div>
      </details>
    </div>

    <div class="col area">
      <section class="card" data-sec="st-gen">
        <div class="gen"><button class="pri go" data-c="gen" title="Ctrl+Enter">生成</button><button data-c="stop" title="実行中の生成を中断">中断</button></div>
        <div style="margin-top:10px" class="bar"><i data-k="bar"></i></div>
        <div class="status"><span data-k="status">待機中</span><span data-k="count"></span></div>
        <div class="hint" data-k="gest" style="margin-top:6px"></div>
      </section>
      <section class="card" data-sec="st-result">
        <div class="tabs" data-k="stabs"></div>
        <div class="row" style="margin-bottom:8px"><input type="text" data-k="title" class="grow" placeholder="題名"><button data-c="title-ai" title="本文から題名を作ります">題名を作る</button><select data-k="project" class="grow"></select></div>
        <div class="viewer"><textarea data-k="text" placeholder="ここに本文が入ります。自由に書き換えられます(AI は書き換えた文章を自分が書いたものとして続きを書きます)。"></textarea></div>
        <div class="row resrow" style="margin-top:8px">
          <button data-c="retry" title="最後に書いた部分を、別の案で書き直します">再生成</button><button data-c="alt-prev" title="前の案" hidden>◀</button><span class="hint" data-k="alt" hidden></span><button data-c="alt-next" title="次の案" hidden>▶</button><span class="sp"></span>
          <button data-c="undo" title="元に戻す" disabled>↶ 元に戻す</button><button data-c="redo" title="やり直す" disabled>↷ やり直す</button></div>
        <div class="row resrow" style="margin-top:8px">
          <button data-c="shelf-save" class="pri" title="いまの本文と設定を、本棚(シリーズ・話)に保存します。シリーズを選んでいないときは「シリーズに入れていない話」に入ります">本棚に保存</button><button data-c="new" title="今の設定(世界観・主人公・文体・ロアブック)を引き継いで、本文が白紙の新しいタブを開きます">新規(設定を引き継ぐ)</button><button data-c="save" title="このページの中だけの一時保存です。本棚には入りません">一時保存</button><button data-c="del" title="表示している本文を消します。本棚や保存したファイルは消えません(「元に戻す」で戻せます)">削除</button><span class="sp"></span>
          <button data-c="toms" class="pri" title="書いた文章を本の形に整える画面を開きます">📝 文章編集へ送る</button></div>
      </section>
    </div>`;
  (host || document.body).appendChild(ui);
  ui.addEventListener("keydown", (e) => e.stopPropagation());
  bind();
}

function pnoteUi() {
  if (!ui) return;

    const m = S.setting.protagonist.mode, c = choiceList().find((x) => x.id === llm.choice), miss = !!c && !c.ready;
    $('[data-k="pnote"]').textContent = m === "you" ? T("名前を出さず、「あなた」で進めます。") : m === "random" ? T("名前・一人称・性格を、文章を書く AI が自動で作っています。") : T("「自動で作る」を押すと、名前・一人称・性格を AI が自動で作ります。押すたびに作り直します。");
    const w = $('[data-k="pwarn"]');
    w.textContent = (m === "random" || m === "set") && miss ? T("{0} がまだ使えないため、AI に決めさせることはできません。上の「利用モデルの種類」の案内を見て、先にモデルを入れてください。", c.label) : "";
    for (const b of ui.querySelectorAll('[data-c="rand-p"]')) b.disabled = miss;
}
function toUi() {
  draftLater();
  $('[data-k="title"]').value = S.title;
  $('[data-k="text"]').value = S.text;
  $('[data-k="note"]').value = S.note || "";
  if (S.setting.style === "free") S.setting.style = "novel3";
  for (const el of ui.querySelectorAll("[data-s]")) el.value = S.setting[el.dataset.s] ?? "";
  for (const el of ui.querySelectorAll("[data-p]")) el.value = S.setting.protagonist[el.dataset.p] ?? "";
  for (const b of ui.querySelectorAll("[data-pm]")) b.classList.toggle("on", b.dataset.pm === S.setting.protagonist.mode);
  if (S.setting.genreFree && !S.setting.genre) S.setting.genre = S.setting.genreFree;
  S.setting.genreFree = "";
  freeUi(true);
  $('[data-k="pset"]').hidden = S.setting.protagonist.mode === "you";
  pnoteUi();
  renderLore(); count(); resUi();
}
function fromUi() {
  draftLater();
  S.title = $('[data-k="title"]').value; S.text = $('[data-k="text"]').value; S.note = $('[data-k="note"]').value;
  for (const el of ui.querySelectorAll("[data-s]")) S.setting[el.dataset.s] = el.value;
  for (const el of ui.querySelectorAll("[data-p]")) S.setting.protagonist[el.dataset.p] = el.value;
  freeUi(false);
}
function freeUi(fromS) {
  S.setting._free = S.setting._free || {};
  for (const el of ui.querySelectorAll("select[data-free]")) {
    const isP = el.dataset.p != null, k = el.dataset.p ?? el.dataset.s, obj = isP ? S.setting.protagonist : S.setting, fk = (isP ? "p_" : "") + k;
    const inp = el.closest(".f")?.querySelector("[data-sf]");
    if (!inp) continue;
    if (fromS) {
      const v = String(obj[k] ?? ""), inList = [...el.options].some((o) => o.value === v && o.value !== FREE);
      const free = !inList && (v !== "" || S.setting._free[fk]);
      el.value = free ? FREE : v; inp.hidden = !free; inp.value = free ? v : "";
    } else {
      const free = el.value === FREE;
      S.setting._free[fk] = free; inp.hidden = !free;
      if (free) obj[k] = inp.value.trim();
    }
  }
}
const count = () => { $('[data-k="count"]').textContent = T("{0} 字", [...S.text].length); };
function renderLore() {
  const box = $('[data-k="lore"]');
  const BARS = ["teal", "blue", "orange", "purple", "pink", "yellow", "cyan", "lime", "red"];
  box.innerHTML = S.lorebook.map((e, i) => `<div class="f" data-i="${i}" style="border-left:4px solid ${PALETTE[BARS[i % BARS.length]][0]};padding-left:8px">
    <input type="text" data-le="name" value="${esc(e.name)}" placeholder="名前">
    <input type="text" data-le="keys" value="${esc(e.keys)}" placeholder="キーワード(, 区切り)">
    <textarea data-le="body" rows="3" placeholder="設定">${esc(e.body)}</textarea>
    <div class="row"><label class="row"><input type="checkbox" data-le="always" ${e.always ? "checked" : ""}> <span>常に読ませる</span></label><span class="sp"></span><button data-ld="${i}">削除</button></div></div>`).join("");
  for (const el of box.querySelectorAll("[data-le]")) el.oninput = () => { const e = S.lorebook[+el.closest("[data-i]").dataset.i]; e[el.dataset.le] = el.type === "checkbox" ? el.checked : el.value; };
  for (const b of box.querySelectorAll("[data-ld]")) b.onclick = () => { S.lorebook.splice(+b.dataset.ld, 1); renderLore(); };
}

const choiceList = () => info?.choices || [];
function applyChoice(id) {
  const c = choiceList().find((x) => x.id === id) || choiceList()[0];
  if (!c) return null;
  llm.choice = c.id;
  Object.assign(llm, c.cfg);
  return c;
}
function guessChoice(list) {
  if (llm.backend === "party") return list.some((c) => c.id === "party_local") ? "party_local" : "";
  const hit = list.find((c) => c.cfg?.model && c.cfg.model === llm.model);
  return hit ? hit.id : (list[0]?.id || "");
}
function fillChoices(root) {
  const el = root.querySelector('[data-l="choice"]');
  if (el) el.innerHTML = choiceList().map((c) => `<option value="${esc(c.id)}">${esc(c.label)}${c.ready ? "" : esc(T("(利用不可)"))}</option>`).join("");
  const pm = root.querySelector('[data-l="model"]');
  if (pm) pm.innerHTML = `<option value="">${esc(T("(選んでください)"))}</option>` + (info?.models || []).map((m) => `<option value="${esc(m.path)}">${esc(m.path.split(/[\\/]/).pop())}</option>`).join("");
}
const dl = { active: false, pct: 0, text: "" };
export const dlRepaint = () => dlPaint();
function dlPaint() {
  for (const el of document.querySelectorAll('[data-k="dlmsg"]')) {
    el.hidden = !dl.active;
    const i = el.querySelector("i"); if (i) i.style.width = `${dl.pct}%`;
    const t = el.querySelector(".hint"); if (t) t.textContent = dl.text;
  }
  for (const b of document.querySelectorAll('[data-c="lfetch"]')) { b.disabled = dl.active; b.textContent = dl.active ? `${T("ダウンロード中")} ${dl.pct}%` : T("ダウンロードする"); }
}
export function llmToUi(root = ui) {
  const pa = info?.party || {}, h = info?.have || {};
  const c = choiceList().find((x) => x.id === llm.choice);
  for (const k of ["party_loader", "party_chat"]) {
    const el = root.querySelector(`[data-l="${k}"]`);
    if (el) el.innerHTML = `<option value="">${esc(T("(自動で選ぶ)"))}</option>` + (pa[k === "party_loader" ? "loaders" : "chats"] || []).map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join("");
  }
  for (const el of root.querySelectorAll("[data-l]")) { const k = el.dataset.l; if (el.type === "checkbox") el.checked = !!llm[k]; else el.value = llm[k] ?? ""; }
  const b = llm.backend, party = b === "party";
  const q = (k) => root.querySelectorAll(`[data-k="${k}"]`);
  const show = (k, v) => { for (const e of q(k)) e.hidden = !v; };
  show("lpmodel", party); show("lparty", party); show("phelp", party);
  show("lvram", b === "transformers" || b === "gguf" || party); show("lgguf", b === "gguf" || party); show("lmode", b === "transformers" || b === "gguf");
  show("ldetail", b !== "server"); show("lmanual", !!llm.vram_manual);
  for (const e of q("gpuinfo")) e.textContent = (info?.gpus || []).length ? T("見つかった GPU") + ": " + info.gpus.map((g) => `${g.index}: ${g.total_gb} GB`).join(" / ") : "";
  const cx = root._getCtx?.() || ctx, dirs = info?.llm_dirs || [];
  for (const e of q("lchoice")) {
    if (!c || (c.ready && !c.fetch)) { e.className = ""; e.innerHTML = ""; e.hidden = true; continue; }
    const isParty = c.id === "party_local", missing = !!c.fetch || !c.cfg?.model || (isParty && !info?.party?.installed);
    e.hidden = false;
    if (!cx?.guideBox) {
      e.className = "cca-help"; e.innerHTML = `<div><b>${esc(T(missing ? "⚠ 見つかりません" : "⚠ 使えません"))}</b> ${esc(T("利用モデル"))}: ${esc(c.label)}</div><div class="hint">${esc(c.note || "")}</div><details open><summary>${esc(T("ダウンロード・入れる場所"))}</summary><div><div class="hint">${esc(T("入れたら 🔄 を押してください。"))}</div></div></details>`;
    } else cx.guideBox(e, { head: missing ? "⚠ 見つかりません" : "⚠ 使えません", label: T("利用モデル"), name: c.label, why: c.note || "",
      links: MODEL_SRC[c.id] || [], folderLabel: isParty ? "custom_nodes" : "models/LLM",
      folders: isParty ? (info?.party_dir ? [{ path: info.party_dir }] : []) : dirs,
      hint: T(isParty ? "入れたら ComfyUI を再起動して、🔄 を押してください。" : "入れたら 🔄 を押してください。") });
    if (c.fetch) {
      const row = document.createElement("div"); row.className = "ln";
      row.innerHTML = `<button data-c="lfetch"${dl.active ? " disabled" : ""}>${esc(dl.active ? `${T("ダウンロード中")} ${dl.pct}%` : T("ダウンロードする"))}</button>${/^swallow/.test(c.id) ? `<span>${esc(T("約 60GB 以上の大きなファイルです。"))}</span>` : ""}`;
      const box = e.querySelector("details > div");
      const msgEl = document.createElement("div"); msgEl.dataset.k = "dlmsg"; msgEl.hidden = !dl.active;
      msgEl.innerHTML = `<div class="bar" style="margin-top:6px"><i style="width:${dl.pct}%"></i></div><div class="hint">${esc(dl.text)}</div>`;
      box?.insertBefore(row, box.querySelector(".hint")); box?.insertBefore(msgEl, box.querySelector(".hint"));
    }
  }
  const w = [];
  if (b === "transformers" && llm.load_4bit && !h.bitsandbytes) w.push(T("4bit に圧縮する部品(bitsandbytes)が入っていないため、圧縮せずに読み込みます。VRAM を多く使います。"));
  if (party) {
    w.push(T("LLM Party は、使う人が ComfyUI Manager などで入れてください。"));
    w.push(T("LLM Party は更新でノード名や入力が変わり、動かなくなることがあります。動作を確かめた版かコミットを控えて、その版に固定してください。"));
    w.push(T("このパネルで対応を確かめた LLM Party の版: {0}", PARTY_TESTED));
  }
  for (const e of q("lnote")) { e.innerHTML = w.map(esc).join("<br>"); e.hidden = !w.length; }
  try { onLlm?.(); } catch { }
  try { document.dispatchEvent(new CustomEvent("cca-llm-changed")); } catch { }
}

let onLlm = null;
export const llmOnChange = (fn) => { onLlm = fn; };
let dlBound = false;
export function llmBind(root, getCtx) {
  root._getCtx = getCtx;
  for (const el of root.querySelectorAll("[data-l]")) el.oninput = el.onchange = () => {
    const k = el.dataset.l;
    if (k === "choice") applyChoice(el.value);
    else llm[k] = el.type === "checkbox" ? el.checked : el.type === "number" ? (el.value === "" ? "" : +el.value) : el.value;
    lsSet(LLM_KEY, llm); llmToUi(root);
  };
  if (!root._ccaFetchBound) {
    root._ccaFetchBound = true;
    root.addEventListener("click", async (ev) => {
      const btn = ev.target.closest?.('[data-c="lfetch"]');
      if (!btn) return;
      const c = choiceList().find((x) => x.id === llm.choice);
      if (!c?.fetch || btn.disabled) return;
      if (!(await askYesNo(T("{0} を Hugging Face からダウンロードします。大きなファイルです。空き容量を確かめてから始めてください。始めますか?", c.fetch), { T, ok: "ダウンロードする" }))) return;
      dl.active = true; dl.pct = 0; dl.text = T("ダウンロードを始めています…"); dlPaint();
      try {
        await post("/cca_story/fetch_model", { repo: c.fetch });
        for (;;) {
          await new Promise((r) => setTimeout(r, 2000));
          let s; try { s = await post("/cca_story/fetch_status", { repo: c.fetch }); } catch { continue; }
          if (s.active) continue;
          if (s.error) throw new Error(s.error);
          break;
        }
        dl.pct = 100; dl.text = T("ダウンロードが終わりました。"); dlPaint(); dl.active = false; await llmLoadInfo(root);
      }
      catch (e) { dl.active = false; dlPaint(); askNotice(e.message + (/timeout|timed out/i.test(e.message) ? "\n\n" + T("通信が途中で切れました。もう一度「ダウンロードする」を押すと、入っている分は捨てずに続きから取得します。") : ""), { T }); await llmLoadInfo(root).catch(() => {}); llmToUi(root); }
    });
  }
  if (!dlBound) {
    dlBound = true;
    api.addEventListener("cca_generator.download", (e) => {
      const d = e.detail || {};
      if (!d.total || !dl.active) return;
      const gb = (b) => (b / 1e9).toFixed(1);
      dl.pct = Math.min(100, Math.round((100 * d.done) / d.total));
      dl.text = T("{0} / {1} GB({2}%)・ファイル {3} / {4}", gb(d.done), gb(d.total), dl.pct, d.index || 0, d.count || 0);
      dlPaint();
    });
  }
  for (const rs of root.querySelectorAll('[data-c="lparams-reset"]')) rs.onclick = () => { const k = rs.dataset.kind; for (const s of ["temp", "top_p", "top_k"]) llm[`${k}_${s}`] = ""; llm[`${k}_think`] = false; lsSet(LLM_KEY, llm); llmToUi(root); };
  for (const un of root.querySelectorAll('[data-c="unload"]')) un.onclick = () => post("/cca_story/unload", {}).then(() => askNotice(T("VRAM から外しました"), { T })).catch((e) => askNotice(e.message, { T }));
  for (const ph of root.querySelectorAll('[data-c="party-help"]')) ph.onclick = () => (getCtx?.() || ctx)?.openAddon?.("comfyui_LLM_party");
  for (const rf of root.querySelectorAll('[data-c="lrefresh"]')) rf.onclick = () => llmLoadInfo(root);
  for (const g of root.querySelectorAll('[data-c="lguide"]')) g.onclick = () => (getCtx?.() || ctx)?.openGuide?.();
}
export const llmConfig = (kind = "story") => {
  const c = { ...llm };
  const pre = kind === "proof" ? "pf" : "st", num = (v) => (v === "" || v == null || !Number.isFinite(+v) ? null : +v), pr = {};
  if (num(c[pre + "_temp"]) != null) pr.temperature = num(c[pre + "_temp"]);
  if (num(c[pre + "_top_p"]) != null) pr.top_p = num(c[pre + "_top_p"]);
  if (num(c[pre + "_top_k"]) != null) pr.top_k = Math.round(num(c[pre + "_top_k"]));
  if (c[pre + "_think"]) pr.thinking = true;
  c.params = pr;
  if (c.vram_manual) c.gpu_gb = String(c.gpu_gb_txt || "").split(/[,、\s]+/).filter(Boolean).map(Number).filter((n) => Number.isFinite(n) && n >= 0);
  else { c.gpu_gb = []; c.cpu_gb = ""; }
  if (c.backend === "server" || (c.backend === "party" && c.party_kind !== "local")) c.model = c.model_server || "";
  return c;
};
export const llmInfo = () => info;
export function storySelect(id) {
  if (id) { llm.choice = id; if (info) applyChoice(id); }
  if (ui) {
    fillChoices(ui);
    llmToUi(ui);
    const ch = ui.querySelector('[data-l="choice"]'); if (ch) ch.value = llm.choice;
  }
  lsSet(LLM_KEY, llm);
}
export async function llmLoadInfo(root) {
  try { info = await get("/cca_story/info?fresh=1"); } catch { info = info || { presets: [], choices: [], models: [], gpus: [], have: {}, party: {} }; }
  const list = choiceList();
  if (!llm.choice || !list.some((c) => c.id === llm.choice)) llm.choice = guessChoice(list);
  applyChoice(llm.choice);
  lsSet(LLM_KEY, llm);
  fillChoices(root);
  llmToUi(root);
  const ch = root.querySelector('[data-l="choice"]'); if (ch) ch.value = llm.choice;
}

let mode = "continue", busy = false;
const MODES = {
  start: { label: "始めたい内容(任意)", ph: "例: 雨の日、古い図書館で不思議な本を見つける", hint: "新しく物語を始めます。始めたい内容を入れると、設定に沿った最初の場面を書きます。空欄なら、設定から自由に書き出します。いまの本文があるときは、設定を引き継いだ新しいタブで書きます。" },
  continue: { label: "続きの方向(任意)", ph: "例: ここで敵が現れる", hint: "空欄のまま生成すると、そのまま続きを書きます。方向を入れると、その流れで続きを書きます。" },
  do: { label: "主人公の行動", ph: "例: ドアを開ける", hint: "主人公のすることを入れると、その行動の結果を書きます。" },
  say: { label: "主人公のセリフ", ph: "例: 誰だ!", hint: "主人公の言うことを入れると、その言葉を使った続きを書きます。" },
  img: { label: "始めたい内容(任意)", ph: "例: 雨の日、古い図書館で不思議な本を見つける", hint: "画像を選んで読み取ると、画像の内容から世界観・主人公・文体・ロアブックを入れて、「新しく始める」に切り替えます。" },
};
const MODE_ROWS = [
  ["start", "新しく始める", "始めたい内容(例: 雨の日、古い図書館で不思議な本を見つける)。空欄でも書けます", "設定に沿った最初の場面。題名が未設定なら、自動で付きます"],
  ["continue", "続きを書く", "空欄、または方向(例: ここで敵が現れる)", "そのまま続きの文章"],
  ["do", "行動", "主人公のすること(例: ドアを開ける)", "その行動の結果"],
  ["say", "セリフ", "主人公の言うこと(例: 誰だ!)", "その言葉を使った続き"],
  ["img", "画像から始める", "画像(このすぐ下で選ぶ)", "画像の内容から入れた世界観・主人公・文体・ロアブック。そのあと「新しく始める」で書き出しを作ります"],
];
function mdescUi() {
  const box = $('[data-k="mdesc"]'); if (!box) return;
  const r = MODE_ROWS.find((x) => x[0] === mode) || MODE_ROWS[1];
  box.innerHTML = `<div>${esc(T(MODES[mode]?.hint || ""))}</div><div style="margin-top:4px"><span class="lt">${esc(T("入れるもの"))}</span>: ${esc(T(r[2]))}</div><div><span class="lt">${esc(T("書かれるもの"))}</span>: ${esc(T(r[3]))}</div>`;
}
function estUi() { const el = $('[data-k="gest"]'); if (el) el.innerHTML = estimateLines(llmConfig()).map((x) => `<div>${esc(x)}</div>`).join(""); }
function modeUi() {
  mdescUi(); estUi();
  const m = MODES[mode] || MODES.continue;
  for (const b of ui.querySelectorAll("[data-m]")) { b.classList.toggle("on", b.dataset.m === mode); b.title = T(MODES[b.dataset.m]?.hint || ""); }
  $('[data-k="inlabel"]').textContent = T(m.label);
  $('[data-k="input"]').placeholder = T(m.ph);
  $('[data-k="inhint"]').textContent = T(m.hint);
  const ib = $('[data-k="imgbox"]'); if (ib) ib.hidden = mode !== "img";
}
const snap = () => { undo.push({ text: S.text, note: S.note }); if (undo.length > 100) undo.shift(); redo = []; resUi(); };
function resUi() {
  if (!ui) return;
  const n = gen?.outs?.length || 0, alt = $('[data-k="alt"]');
  for (const k of ["alt-prev", "alt-next"]) $(`[data-c="${k}"]`).hidden = n < 2;
  alt.hidden = n < 2; alt.textContent = n > 1 ? `${gen.idx + 1} / ${n}` : "";
  $('[data-c="alt-prev"]').disabled = !n || gen.idx <= 0;
  $('[data-c="alt-next"]').disabled = !n || gen.idx >= n - 1;
  $('[data-c="undo"]').disabled = !undo.length;
  $('[data-c="redo"]').disabled = !redo.length;
}
const status = (t) => { $('[data-k="status"]').textContent = t || T("待機中"); };
function setBusy(b) {
  busy = b;
  for (const k of ["gen", "retry"]) $(`[data-c="${k}"]`).disabled = b;
  $('[data-k="bar"]').classList.toggle("busy", b);
  status(b ? T("書いています…") : "");
  if (!b) estUi();
}
function baseParams(extra) { fromUi(); return { setting: S.setting, lorebook: S.lorebook, text: S.text, note: S.note, summary: S.summary, series_ctx: S.series_ctx || "", llm: llmConfig(), ...extra }; }
const joiner = (b) => (!b || b.endsWith("\n") ? "" : /[。！？」』）]$/.test(b) ? "\n" : "");

function showGen() {
  if (!gen) { resUi(); return; }
  const out = gen.outs[gen.idx], pre = gen.pre || "";
  S.text = gen.base + joiner(gen.base) + pre + out;
  $('[data-k="text"]').value = S.text; count();
  resUi();
  const ta = $('[data-k="text"]'); ta.scrollTop = ta.scrollHeight;
}
async function runGen(retry) {
  if (busy) return;
  if (mode === "img") return seedFromImage();
  fromUi();
  if (mode === "start" && !retry && S.text.trim()) {
    if (!(await askYesNo(T("いまの本文は残したまま、設定を引き継いだ新しいタブで書き出しを作ります。よろしいですか?"), { T }))) return;
    newTab(true); fromUi();
  }
  if (!retry || !gen) { snap(); gen = { base: S.text, outs: [], idx: -1, pre: "" }; }
  const inp = $('[data-k="input"]').value.trim();
  gen.pre = mode === "say" && inp ? `「${inp}」\n` : "";
  setBusy(true);
  try {
    const j = await post("/cca_story/generate", { ...baseParams({ op: "write", mode, input: inp, length: $('[data-k="length"]').value }), text: gen.base });
    const out = String(j.text || "").trim();
    if (!out) throw new Error(T("文章が返ってきませんでした"));
    gen.outs.push(out); gen.idx = gen.outs.length - 1; showGen();
    if (isDefaultTitle(S.title)) await autoTitle(true);
  } catch (e) { if (!gen.outs.length) { undo.pop(); gen = null; } msg(e.message, "error"); }
  setBusy(false);
}
async function runIdeas(kind) {
  const box = $('[data-k="ideas"]'); box.value = T("考えています…");
  try { box.value = (await post("/cca_story/generate", baseParams({ op: "ideas", kind }))).text || ""; }
  catch (e) { box.value = ""; msg(e.message, "error"); }
}
async function runCharacters(btn) {
  if (btn) btn.disabled = true;
  status(T("人物案を作っています…"));
  try {
    const j = await post("/cca_story/generate", baseParams({ op: "characters" }));
    const list = Array.isArray(j.data) ? j.data : [];
    if (!list.length) throw new Error(T("人物案を読み取れませんでした。もう一度試してください。"));
    for (const x of list) S.lorebook.push({ name: x.name, keys: x.keys, body: x.body, always: false });
    renderLore(); draftLater();
    msg(T("{0} 人の人物案を、ロアブックに入れました。内容を確かめてください。", list.length), "info");
  } catch (e) { msg(e.message, "error"); }
  status("");
  if (btn) btn.disabled = false;
}
const isDefaultTitle = (t) => !String(t || "").trim() || [T("無題の物語"), "無題の物語"].includes(String(t).trim());
async function autoTitle(quiet) {
  fromUi();
  if (!S.text.trim()) { if (!quiet) msg(T("本文がありません。"), "error"); return; }
  const b = $('[data-c="title-ai"]'); if (b) b.disabled = true;
  if (!quiet) status(T("題名を作っています…"));
  try {
    const j = await post("/cca_story/generate", { ...baseParams({ op: "title" }), text: S.text });
    const t = String(j.text || "").trim();
    if (t) { S.title = t; $('[data-k="title"]').value = t; paintTabs(); draftLater(); }
  } catch (e) { if (!quiet) msg(e.message, "error"); else if (!/中止|cancel/i.test(e.message || "")) msg(T("題名を自動で作れませんでした。「題名を作る」を押すと、もう一度作ります。") + " (" + (e.message || "") + ")", "error"); }
  if (b) b.disabled = false;
  if (!quiet) status("");
}
async function randProtagonist() {
  try {
    const j = await post("/cca_story/generate", baseParams({ op: "protagonist" }));
    if (!j.data || !Object.keys(j.data).length) throw new Error(T("主人公を読み取れませんでした。もう一度試してください。"));
    S.setting.protagonist = { ...S.setting.protagonist, mode: "set", name: j.data.name || "", first: j.data.first || S.setting.protagonist.first, gender: j.data.gender || "", desc: j.data.desc || "" };
    toUi();
  } catch (e) { msg(e.message, "error"); }
}
async function seedFromImage() {
  const v = $('[data-k="img"]').value;
  if (!v) return msg(T("画像を選んでください"), "error");
  if (busy) return;
  fromUi();
  const st = S.setting, filled = st.genre || st.theme || st.world || st.protagonist?.name || st.protagonist?.desc || st.styleFree || S.lorebook.length;
  if (filled && !(await askYesNo(T("いまの世界観・主人公・文体・ロアブックを、画像から読み取った内容に置き換えます。よろしいですか?"), { T }))) return;
  const note = $('[data-k="imgnote"]'); note.textContent = T("画像を読み取っています…");
  setBusy(true);
  try {
    const desc = await ctx.describeImage(v);
    note.textContent = T("世界観・主人公・文体・ロアブックを作っています…");
    const d = (await post("/cca_story/generate", baseParams({ op: "from_image", image_desc: desc }))).data || {};
    if (!d.world && !d.protagonist && !(d.lorebook || []).length) throw new Error(T("画像から読み取れませんでした。もう一度試すか、別の画像を選んでください。"));
    for (const k of ["genre", "theme", "world", "styleFree"]) S.setting[k] = d[k] || "";
    if (["novel3", "ln1", "gamebook"].includes(d.style)) S.setting.style = d.style;
    if (d.protagonist) S.setting.protagonist = { ...S.setting.protagonist, mode: "set", name: d.protagonist.name || "", first: d.protagonist.first || "", gender: d.protagonist.gender || "", desc: d.protagonist.desc || "" };
    S.lorebook = (d.lorebook || []).map((e) => ({ name: e.name, keys: e.keys, body: e.body, always: false }));
    toUi(); paintTabs();
    mode = "start"; modeUi();
    note.textContent = "";
    msg(T("画像から読み取った内容を入れました。「生成」を押すと、書き出しを作ります。"), "info");
  } catch (e) { note.textContent = ""; msg(e.message, "error"); }
  finally { setBusy(false); }
}
async function makeIllust() {
  const ta = $('[data-k="text"]');
  let scene = ta.selectionEnd > ta.selectionStart && $('[data-k="scene"]').value === "sel" ? ta.value.slice(ta.selectionStart, ta.selectionEnd) : ta.value.slice(-1000);
  if (!scene.trim()) return msg(T("本文がありません"), "error");
  $('[data-k="illnote"]').textContent = T("作っています…");
  try {
    const j = await post("/cca_story/generate", baseParams({ op: "illust", scene, model_type: $('[data-k="mtype"]').value, lang: lang() === "ja" ? "ja" : "en" }));
    $('[data-k="ill"]').value = j.text || "";
    $('[data-k="illnote"]').textContent = ILL_FMT_NOTE[j.style] ? T(ILL_FMT_NOTE[j.style]) : "";
  } catch (e) { $('[data-k="illnote"]').textContent = ""; msg(e.message, "error"); }
}

const syncTab = () => { tabs[cur] = { pid, S: { ...S, llm: undefined }, sh: shelfCurrent() }; };
// the shelf renamed or moved a work / series: the tabs that point at it follow
window.addEventListener("cca-shelf-moved", (e) => {
  const { from, to } = e.detail || {};
  if (!from || !to) return;
  for (const t of tabs) {
    const h = t?.sh;
    if (h && h.sid === from.sid && (!from.wid || h.wid === from.wid)) t.sh = { sid: to.sid, wid: from.wid ? to.wid : h.wid };
  }
  if (tabs.length) draftLater();
});
function paintTabs() {
  const box = $('[data-k="stabs"]'); if (!box) return;
  syncTab();
  box.innerHTML = tabs.map((x, i) => `<button data-st="${i}" class="${i === cur ? "on" : ""}" ><span class="tt">${esc(x.S.title || T("無題の物語"))}</span><span data-sx="${i}">×</span></button>`).join("")
    + `<button data-st="+" title="${esc(T("白紙の物語を、新しいタブで開きます"))}">＋</button>`
    + (tabs.length > 1 ? `<button data-st="all" title="${esc(T("開いているタブをすべて閉じて、白紙の 1 つにします"))}">${esc(T("すべて閉じる"))}</button>` : "");
  if (!box._pvT) { box._pvT = 1; hoverText(box, "button[data-st]", (b) => { const x = tabs[Number(b.dataset.st)]; return x ? { title: x.S.title || T("無題の物語"), text: x.S.text } : null; }); }
}
function loadTab(shelf = true) {
  const x = tabs[cur];
  S = mergeS(x.S); pid = x.pid || ""; undo = []; redo = []; gen = null;
  setShelfCurrent(x.sh?.sid, x.sh?.wid);
  toUi(); refreshList(); paintTabs(); draftLater();
  if (shelf) shelfApi?.refresh();
}
function switchTab(i) { if (i === cur || !tabs[i]) return; fromUi(); syncTab(); cur = i; loadTab(); }
function newTab(keep) {
  fromUi(); syncTab();
  const b = blank();
  if (keep) { b.setting = JSON.parse(JSON.stringify(S.setting)); b.lorebook = JSON.parse(JSON.stringify(S.lorebook)); }
  tabs.push({ pid: "", S: b }); cur = tabs.length - 1; loadTab();
}
async function closeTab(i) {
  if (!tabs[i]) return;
  fromUi(); syncTab();
  if (tabs[i].S.text && !(await askYesNo(T("このタブを閉じます。保存していない内容は消えます。よろしいですか?"), { T, ok: "閉じる" }))) return;
  if (!tabs[i]) return;
  tabs.splice(i, 1);
  if (!tabs.length) tabs.push({ pid: "", S: blank() });
  cur = Math.max(0, Math.min(i < cur ? cur - 1 : cur, tabs.length - 1)); loadTab();
}

async function closeAllTabs() {
  fromUi(); syncTab();
  if (tabs.some((x) => x.S.text) && !(await askYesNo(T("開いているタブをすべて閉じます。保存していない内容は消えます。よろしいですか?"), { T, ok: "閉じる" }))) return;
  tabs = [{ pid: "", S: blank() }]; cur = 0; loadTab();
}

let shelfApi = null;
const clone = (v) => JSON.parse(JSON.stringify(v ?? null));
function pushTab(b) { tabs.push({ pid: "", S: b }); cur = tabs.length - 1; loadTab(false); }
const shelfHost = {
  kind: "story",
  collect() {
    fromUi();
    return { title: S.title, text: S.text, author: msAuthor, genre: S.setting.genre, theme: S.setting.theme, world: S.setting.world,
      characters: S.lorebook.map((e) => e.name).filter(Boolean).join("、"), setting: clone(S.setting), lorebook: clone(S.lorebook), data: { ...S, llm: undefined } };
  },
  setTitle(t) { fromUi(); S.title = t; toUi(); syncTab(); paintTabs(); draftLater(); },
  apply(w, ctxStr, sr) {
    fromUi();
    const src = w.story ? mergeS(w.story) : mergeS({ setting: sr?.setting || {}, lorebook: sr?.lorebook || [] });
    S.setting = src.setting; S.lorebook = src.lorebook; S.series_ctx = ctxStr || "";
    toUi(); syncTab();
  },
  fresh(sr, ctxStr, next) {
    fromUi(); syncTab();
    const b = blank();
    b.setting = sr.setting ? mergeS({ setting: sr.setting }).setting : clone(S.setting);
    if (sr.world && !b.setting.world) b.setting.world = sr.world;
    b.lorebook = sr.lorebook?.length ? clone(sr.lorebook) : clone(S.lorebook);
    b.title = T("第{0}話", next.no); b.note = next.note || ""; b.series_ctx = ctxStr || "";
    pushTab(b);
  },
  llm: () => llmConfig(),
  notify: (t, kind) => msg(t, kind),
};

async function refreshList() {
  const j = await get("/cca_story/list?kind=story").catch(() => ({ items: [] }));
  const sel = $('[data-k="project"]');
  pvClear(); sel._ccaPvText = previewLoader("story");
  sel.innerHTML = `<option value="">${esc(T("(保存した物語)"))}</option>` + j.items.map((x) => `<option value="${esc(x.id)}" data-pvt>${esc(x.title)}</option>`).join("");
  sel.value = pid;
}
async function save() {
  fromUi();
  try { pid = (await post("/cca_story/save", { kind: "story", id: pid, data: { ...S, llm: undefined } })).id; await refreshList(); msg(T("一時保存しました"), "info"); }
  catch (e) { msg(e.message, "error"); }
}
function fillImages() {
  const el = $('[data-k="img"]');
  el.innerHTML = `<option value="">${esc(T("(画像を選ぶ)"))}</option>` + (ctx?.images?.() || []).map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join("");
}

function bind() {
  const on = (sel, fn) => { for (const el of ui.querySelectorAll(sel)) el.onclick = fn; };
  for (const el of ui.querySelectorAll("[data-s],[data-p],[data-sf],[data-k=title],[data-k=note]")) el.oninput = el.onchange = () => { fromUi(); paintTabs(); if (el.matches("select[data-free]")) { const i = el.closest(".f")?.querySelector("[data-sf]"); if (el.value === FREE) i?.focus(); } };
  $('[data-k="text"]').oninput = () => { S.text = $('[data-k="text"]').value; draftLater(); gen = null; resUi(); count(); };
  ui.addEventListener("keydown", (e) => { if (e.ctrlKey && e.key === "Enter") { e.preventDefault(); runGen(false); } });
  on("[data-pm]", (e) => { fromUi(); const m = e.currentTarget.dataset.pm; S.setting.protagonist.mode = m; toUi(); if (m === "random" && choiceList().find((x) => x.id === llm.choice)?.ready) randProtagonist(); });
  on("[data-m]", (e) => { mode = e.currentTarget.dataset.m; modeUi(); });
  modeUi();
  on("[data-i]", (e) => runIdeas(e.currentTarget.dataset.i));
  const c = (k, fn) => { const b = ui.querySelector(`[data-c="${k}"]`); if (b) b.onclick = fn; };
  c("mguide", () => ctx?.openGuide?.());
  c("new", () => newTab(true));
  $('[data-k="stabs"]').onclick = (e) => {
    const x = e.target.closest("[data-sx]"); if (x) return closeTab(+x.dataset.sx);
    const b = e.target.closest("[data-st]"); if (!b) return;
    if (b.dataset.st === "+") newTab(false); else if (b.dataset.st === "all") closeAllTabs(); else switchTab(+b.dataset.st);
  };
  c("save", save);
  c("shelf-save", async (e) => { const b = e.currentTarget; if (b.disabled) return; b.disabled = true; try { fromUi(); await shelfApi?.saveHere(); } finally { b.disabled = false; } });
  c("title-ai", () => autoTitle(false));
  c("del", () => { fromUi(); if (!S.text) return; snap(); S.text = ""; gen = null; toUi(); draftLater(); });
  c("toms", async (e) => { const b = e.currentTarget; if (b.disabled) return; b.disabled = true; try { fromUi(); await save(); await shelfApi?.saveHere(true); const m = await import("./cca_manuscript.js"); m.openManuscript(ctx, { title: S.title, text: S.text }); } finally { b.disabled = false; } });
  c("gen", () => runGen(false));
  c("retry", () => runGen(true));
  c("stop", () => post("/cca_story/cancel", {}).catch(() => {}));
  c("alt-prev", () => { if (gen && gen.idx > 0) { gen.idx--; showGen(); } });
  c("alt-next", () => { if (gen && gen.idx < gen.outs.length - 1) { gen.idx++; showGen(); } });
  c("undo", () => { if (!undo.length) return; redo.push({ text: S.text, note: S.note }); const u = undo.pop(); S.text = u.text; S.note = u.note; gen = null; toUi(); });
  c("redo", () => { if (!redo.length) return; undo.push({ text: S.text, note: S.note }); const u = redo.pop(); S.text = u.text; S.note = u.note; gen = null; toUi(); });
    c("lore-add", () => { S.lorebook.push({ name: "", keys: "", body: "", always: false }); renderLore(); });
  c("lore-ai", (e) => runCharacters(e.currentTarget));
  c("ideas-add", () => { const v = $('[data-k="ideas"]').value.trim(); if (!v) return msg(T("案の欄が空です。先に、上のボタンで案を出してください。"), "error"); fromUi(); snap(); S.text += (S.text && !S.text.endsWith("\n") ? "\n" : "") + v; toUi(); msg(T("本文の最後に入れました。"), "info"); });
  c("ideas-note", () => { const v = $('[data-k="ideas"]').value.trim(); if (!v) return msg(T("案の欄が空です。先に、上のボタンで案を出してください。"), "error"); fromUi(); S.note = v.slice(0, 300); toUi(); msg(T("「著者の注釈」に入れました(300 字まで)。次の生成から、この方向に寄ります。"), "info"); $('[data-k="note"]').scrollIntoView({ block: "center" }); });
  c("img-up", () => $('[data-k="file"]').click());
  $('[data-k="file"]').onchange = async (e) => {
    const f = e.target.files?.[0]; e.target.value = "";
    if (!f) return;
    try { const v = await ctx.upload(f); fillImages(); $('[data-k="img"]').value = v; if ($('[data-k="img"]').value !== v) { const o = document.createElement("option"); o.value = v; o.textContent = v; $('[data-k="img"]').appendChild(o); $('[data-k="img"]').value = v; } }
    catch (er) { msg(er.message, "error"); }
  };
  c("img-seed", seedFromImage);
  c("ill", makeIllust);
  c("ill-use", () => { const v = $('[data-k="ill"]').value.trim(); if (!v) return msg(T("先に「プロンプトを作る」を押してください"), "error"); ctx?.useIllust?.($('[data-k="mtype"]').value, v); });
  c("ill-copy", () => { const v = $('[data-k="ill"]').value; if (v) navigator.clipboard?.writeText(v).then(() => msg(T("コピーしました"), "info")).catch(() => {}); });
  c("ill-mark", () => { const v = $('[data-k="ill"]').value.trim(); if (!v) return; const ta = $('[data-k="text"]'), p = ta.selectionEnd ?? ta.value.length; snap(); S.text = ta.value.slice(0, p) + (p && ta.value[p - 1] !== "\n" ? "\n" : "") + `［挿絵: ${v.replace(/\n/g, " ")}］\n` + ta.value.slice(p); toUi(); });
  $('[data-k="project"]').onchange = async (e) => {
    if (!e.target.value) return;
    try { const j = await get(`/cca_story/load?kind=story&id=${encodeURIComponent(e.target.value)}`); S = { ...blank(), ...j.data, setting: { ...blank().setting, ...(j.data.setting || {}), protagonist: { ...blank().setting.protagonist, ...(j.data.setting?.protagonist || {}) } } }; pid = e.target.value; undo = []; redo = []; gen = null; toUi(); paintTabs(); draftLater(); }
    catch (er) { msg(er.message, "error"); }
  };
  llmBind(ui, () => ctx);
  llmOnChange(pnoteUi);
}

let msAuthor = "";
export async function mountStory(host, c) {
  get("/cca_generator/ms_data?part=prefs").then((j) => { msAuthor = String(j.prefs?.author || ""); }).catch(() => {});
  ctx = c;
  if (ui && ui.parentNode !== host) host.appendChild(ui);
  if (!ui) {
    build(host);
    await llmLoadInfo(ui);
    $('[data-k="mtype"]').innerHTML = `<option value="">${esc(T("標準(自然な文章)"))}</option>` + (ctx.imageTypes?.() || []).map((t) => `<option value="${esc(t)}">${esc(t)}(${esc(T(ILL_FMT_LABEL[illFmt(t)]))})</option>`).join("");
    const mtn = () => { const n = $('[data-k="mtypenote"]'); if (n) n.textContent = T(ILL_FMT_NOTE[illFmt($('[data-k="mtype"]').value)]); };
    $('[data-k="mtype"]').addEventListener("change", mtn); mtn();
    const tb = lsGet(TABS_KEY, null), dr = lsGet(DRAFT_KEY, null);
    if (tb?.items?.length) { tabs = tb.items.map((x) => ({ pid: x.pid || "", S: mergeS(x.S), sh: x.sh || null })); cur = Math.max(0, Math.min(+tb.cur || 0, tabs.length - 1)); S = tabs[cur].S; pid = tabs[cur].pid; if (tabs[cur].sh) setShelfCurrent(tabs[cur].sh.sid, tabs[cur].sh.wid); else setShelfCurrent("", ""); }
    else if (dr?.S) { S = mergeS(dr.S); pid = dr.pid || ""; tabs = [{ pid, S }]; }
    else tabs = [{ pid, S }];
    toUi(); paintTabs(); fillImages(); refreshList();
    shelfApi = mountShelf(ui.querySelector('[data-sec="st-shelf"]'), shelfHost);
  }
  if (ui && !ui._enh) { ui._enh = 1; try { fieldInfo(ui); enhanceNotes(ui, { each: true }); } catch { } }
  return ui;
}

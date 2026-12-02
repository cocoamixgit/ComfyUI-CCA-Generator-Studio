import "./cca_dbg.js";
import { T } from "./cca_i18n.js";
import { askDialog, askYesNo, askText } from "./cca_shapes.js";
import { api } from "../../scripts/api.js";
import { hoverText } from "./cca_hoverpv.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
async function req(path, body) {
  const r = body === undefined ? await api.fetchApi(path, { cache: "no-store" })
    : await api.fetchApi(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.ok === false) throw new Error(j.error || `HTTP ${r.status}`);
  return j;
}
const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } };
const CUR_KEY = "cca_shelf_cur";
const LOOSE = "_loose";
const note = (t) => `<div class="hint note">${esc(T(t))}</div>`;

export const shelfCurrent = () => ({ sid: "", wid: "", ...lsGet(CUR_KEY, {}) });
const setCurrent = (sid, wid) => lsSet(CUR_KEY, { sid: sid || "", wid: wid || "" });
export const setShelfCurrent = (sid, wid) => setCurrent(sid, wid);

const chipFg = (hex) => { const n = parseInt(String(hex || "#888888").slice(1), 16) || 0; return 0.299 * (n >> 16 & 255) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255) > 150 ? "#111111" : "#ffffff"; };
const tagStyle = (t, pressed) => { const on = t.on || t.color, tof = t.onfg || chipFg(on);
  const vars = `--tc:${esc(t.color)};--tf:${esc(t.fg || chipFg(t.color))};--to:${esc(on)};--tof:${esc(tof)}`;
  const own = `border-color:${esc(t.color)} !important;background-image:none !important;` + (pressed ? `background-color:${esc(on)} !important;color:${esc(tof)} !important` : `background-color:transparent !important;${t.fg ? `color:${esc(t.fg)} !important` : ""}`);
  return `${vars};${own}`; };
const chipOn = (t) => `<span class="cca-tag on" data-no-theme style="${tagStyle(t, true)}">${esc(t.name)}</span>`;
function shelfCss() {
  if (document.getElementById("cca-shelf-css")) return;
  const st = document.createElement("style"); st.id = "cca-shelf-css";
  st.textContent = `.cca-tags{display:flex;flex-wrap:wrap;gap:4px;margin:4px 0}
.cca-tag{display:inline-flex;align-items:center;box-sizing:border-box;height:20px;padding:0 7px;border-radius:4px;font:inherit;font-size:11.5px;line-height:18px;border:1px solid var(--tc,#888);background:transparent;color:var(--tx,inherit);white-space:nowrap}
:is(#cca-story,#cca-ms,.cca-sv) button.cca-tag.cca-tag.cca-tag{cursor:pointer;height:20px!important;min-height:20px!important;width:auto!important;flex:none!important;padding:0 7px!important;font-size:11.5px!important;line-height:18px!important;border-radius:4px!important;border-width:1px!important;border-style:solid!important;box-shadow:none!important;text-shadow:none!important;font-weight:400!important}
.cca-tag.on{background:var(--to,var(--tc,#888));color:var(--tof,var(--tf,#fff))}
.cca-tv,.cca-tv ul{list-style:none;margin:0;padding:0}
.cca-tv{font-size:13px;border:1px solid var(--border,#3a4250);border-radius:6px;padding:4px;margin:6px 0 4px}
.cca-tv ul{margin-left:9px;padding-left:9px;border-left:1px solid color-mix(in srgb,var(--muted,#9fb0c2) 50%,transparent)}
.cca-tv li{padding:0;min-width:0}
.cca-tr{display:flex;align-items:center;gap:0;height:24px;min-width:0;flex-wrap:nowrap;margin:0;padding:0 4px 0 0;border-radius:4px}
.cca-tr:hover{background:color-mix(in srgb,var(--accent,#3db4a6) 12%,transparent)}
.cca-tr:has(>button.cca-wt.pri){background:color-mix(in srgb,var(--accent,#3db4a6) 26%,transparent)}
:is(#cca-story,#cca-ms,.cca-sv) .cca-tv.cca-tv .cca-tr.cca-tr>button{height:24px!important;min-height:24px!important;width:auto!important;flex:none!important;margin:0!important;padding:0 4px!important;font-size:13px!important;line-height:24px!important;font-weight:400!important;white-space:nowrap!important;background:none!important;background-image:none!important;border:0!important;border-radius:0!important;box-shadow:none!important;text-shadow:none!important;color:var(--text,inherit)!important}
:is(#cca-story,#cca-ms,.cca-sv) .cca-tv.cca-tv .cca-tr.cca-tr>button.cca-wt{flex:1 1 0!important;min-width:0!important;max-width:100%!important;text-align:left!important;justify-content:flex-start!important;overflow:hidden!important;text-overflow:ellipsis!important}
:is(#cca-story,#cca-ms,.cca-sv) .cca-tv.cca-tv .cca-tr.cca-tr>button.cca-wt.pri{font-weight:700!important}
:is(#cca-story,#cca-ms,.cca-sv) .cca-tv.cca-tv .cca-tr.cca-tr>button.cca-fold{width:22px!important;min-width:22px!important;padding:0!important;font-size:15px!important;color:var(--muted,#9fb0c2)!important;justify-content:center!important}
.cca-tr>span.cca-fold{flex:none;width:22px}
.cca-tr[draggable=true]{cursor:grab}
.cca-tr.dd-src{opacity:.4}
.cca-tr.dd-in{background:color-mix(in srgb,var(--accent,#3db4a6) 28%,transparent);outline:1px dashed var(--accent,#3db4a6)}
.cca-tr.dd-before{box-shadow:0 -2px 0 0 var(--accent,#3db4a6)}
.cca-tr.dd-after{box-shadow:0 2px 0 0 var(--accent,#3db4a6)}
.cca-wbar{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:6px}
.cca-wbar .cca-wn{flex:1 1 100%;font-size:12px;color:var(--muted,#9fb0c2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cca-tr.dim>button.cca-wt{opacity:.55}
.cca-tr .cca-dots{display:flex;gap:3px;flex:none;margin-left:4px}
.cca-tr .cca-dot{width:8px;height:8px;border-radius:50%;background:var(--tc,#888)}
.cca-tr .cca-n{flex:none;font-size:11px;color:var(--muted,#9fb0c2);margin-left:6px}
.cca-sv{position:fixed;inset:0;z-index:100001;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;font:14px/1.5 system-ui,"Segoe UI","Hiragino Sans","Yu Gothic UI",Meiryo,sans-serif}
.cca-sv .box{background:var(--card,#161a20);color:var(--text,#e4e7eb);border:1px solid var(--border,#3a4250);border-radius:10px;width:min(560px,94vw);max-height:88vh;display:flex;flex-direction:column;gap:8px;padding:14px 16px;box-shadow:0 8px 32px rgba(0,0,0,.45)}
.cca-sv h4{margin:0;font-size:15px}
.cca-sv .hint{font-size:12px;opacity:.85;color:var(--text,#e4e7eb)}
.cca-sv .tree{overflow:auto;min-height:160px;max-height:46vh;background:var(--card2,#0e1115);border:1px solid var(--border,#3a4250);border-radius:8px;padding:6px 8px}
.cca-sv .tree .cca-tr>button.cca-wt.pri{color:var(--text,#e4e7eb)!important}
.cca-sv .tree input[type=text]{width:100%;box-sizing:border-box;margin:2px 0 4px}
.cca-sv .dest{word-break:break-all;font-size:12px}
.cca-sv .btns{display:flex;justify-content:flex-end;gap:8px}`;
  document.head.appendChild(st);
}

export function shelfHtml(kind = "") {
  return `
    <div class="f"><label class="l">話の一覧(つながり)</label>
      ${note("同じ物語の続きものをまとめる単位です。登場人物・世界観・あらすじは、シリーズの中の全部の話で共通に使います。")}
      ${note("線でつながった話は、その上の話の続きです。▾ ▸ で閉じたり開いたりできます。話をドラッグして、別の話の上に落とすと続きになり、上の端・下の端に落とすと並びが変わります。ほかのシリーズのフォルダに落とすと、そのシリーズへ移ります。つながりは、下の「この話の情報」の「続きの元の話」で変えられます。")}
      <div data-sh="tagfilter" class="cca-tags" style="margin-top:6px"></div>
      <details data-sh="tagedit"><summary>タグの編集(色分け)</summary>
      <div data-sh="tagrows" style="margin-top:8px"></div>
      <div class="row" style="margin-top:8px"><button data-sh="tagadd">タグを追加</button><button data-sh="tagdefaults">初期のタグを追加</button><button data-sh="tagsave" class="pri">タグを保存</button></div>
      ${note("色の欄は、左から「背景の色」「文字の色」「押したときの色」「押したときの文字の色」です。")}
      ${note("メインストーリー・番外編などの分類に使います。タグを消しても、話やシリーズは消えません。")}</details>
      <div data-sh="works"></div><div class="hint" data-sh="empty"></div></div>
    <details data-sh="sinfo" style="margin-top:8px"><summary>シリーズの情報</summary>
      <div class="f" style="margin-top:8px"><label class="l">シリーズの題名</label><input type="text" data-ss="title"></div>
      <div class="f" style="margin-top:8px"><label class="l">著者</label><input type="text" data-ss="author">${note("新しい話を作るときや書き出すときに、この著者名を使います。")}</div>
      <div class="f" style="margin-top:8px"><label class="l">ジャンル</label><input type="text" data-ss="genre"></div>
      <div class="f" style="margin-top:8px"><label class="l">テーマ</label><input type="text" data-ss="theme"></div>
      <div class="f" style="margin-top:8px"><label class="l">タグ</label><div data-sh="stags" class="cca-tags"></div>${note("このシリーズの分類です。「タグの編集」で、名前と色を変えられます。")}</div>
      <div class="f" style="margin-top:8px"><label class="l">世界観・舞台</label><textarea data-ss="world" rows="3"></textarea></div>
      <div class="f" style="margin-top:8px"><label class="l">全体のあらすじ</label><textarea data-ss="summary" rows="3"></textarea>${note("これまでの話をまとめたものです。次の話を書くとき、AI がこれを読みます。")}</div>
      <div class="f" style="margin-top:8px"><label class="l">登場人物</label><textarea data-ss="characters" rows="3" placeholder="例: アリ(剣士・無口)"></textarea></div>
      <div class="f" style="margin-top:8px"><label class="l">シリーズの今後の予定</label><textarea data-ss="next" rows="2"></textarea>${note("シリーズ全体で、この先どう続ける予定かを書いておきます。")}</div>
      <div class="row" style="margin-top:8px"><button data-sh="ssave">シリーズの情報を保存</button><button data-sh="sset" hidden>物語の設定をシリーズに登録</button><button data-sh="sdel">シリーズを削除</button></div>
      ${kind === "story" ? note("上の欄(題名・著者・あらすじなど)に書いた内容を、シリーズに保存します。「物語の設定をシリーズに登録」は、いま作っている物語の世界観・主人公・文体の設定をシリーズに保存します(次の話に引き継がれます)。") : note("上の欄(題名・著者・あらすじなど)に書いた内容を、シリーズに保存します。")}
    </details>
    <details data-sh="winfo" style="margin-top:8px"><summary>この話の情報</summary>
      <div class="f" style="margin-top:8px"><label class="l">続きの元の話</label><select data-sm="parent" class="grow"></select>${note("この話が、どの話の続きかを選びます。一覧で線でつながります。番外編は、元にした話を選んでください。")}</div>
      <div class="f" style="margin-top:8px"><label class="l">タグ</label><div data-sh="wtags" class="cca-tags"></div></div>
      <div class="f" style="margin-top:8px"><label class="l">この話のあらすじ</label><textarea data-sm="summary" rows="3"></textarea>${note("この話で何が起きたかです。次の話を書くとき、AI がこれを読みます。")}
        <div class="row" style="margin-top:6px"><button data-sh="ai">AI であらすじを作る</button></div></div>
      <div class="f" style="margin-top:8px"><label class="l">この話に出る人物</label><input type="text" data-sm="characters"></div>
      <div class="f" style="margin-top:8px"><label class="l">次の話の予定</label><textarea data-sm="next" rows="2"></textarea>${note("次の話を作るとき、「著者の注釈」に入ります。")}</div>
    </details>
    <div class="f" style="margin-top:8px"><label class="l">保存先フォルダ</label>
      ${note("シリーズと話のファイルを入れるフォルダです。選ぶと、この中にシリーズごとのフォルダが作られます。別のパソコンへ移すときは、このフォルダごと移します。")}
      <div class="row"><input type="text" data-sh="root" class="grow" readonly><button data-sh="pick">フォルダを選ぶ</button><button data-sh="rootreset">標準に戻す</button></div></div>
    <div class="row" style="margin-top:10px"><button data-sh="save" class="pri grow">この話を本棚に保存</button></div>
    <div class="row" style="margin-top:6px"><button data-sh="next" class="grow">次の話を作る</button></div>
    <div class="hint" data-sh="dest" style="margin-top:6px;word-break:break-all"></div>
    <div class="hint" data-sh="msg" style="margin-top:6px"></div>`;
}

export function mountShelf(root, host) {
  const q = (s) => root.querySelector(s), qa = (s) => [...root.querySelectorAll(s)];
  shelfCss();
  const closed = new Set();
  // series shown open in the tree: several at once, like a file explorer (kept on this device)
  const OPEN_KEY = `cca_shelf_open_${host.kind || "x"}`;
  const opened = new Set(lsGet(OPEN_KEY, []));
  const saveOpen = () => lsSet(OPEN_KEY, [...opened]);
  const cache = {};
  const loading = new Set();
  let working = false;
  let mine = { sid: "", wid: "" }, picked = { sid: "", wid: "" };
  let list = null, series = null, tags = [], filter = "", wTags = [], sTags = [], pend = null;
  const tagOf = (id) => tags.find((t) => t.id === id);
  const say = (t, kind = "info") => { const m = q('[data-sh="msg"]'); if (m) m.textContent = t || ""; if (t && host.notify) host.notify(t, kind); };
  const fail = (e) => say(e?.message || String(e), "error");

  function ctxText(s, no) {
    if (!s) return "";
    const out = [];
    if (s.summary) out.push(T("全体のあらすじ: ") + s.summary);
    if (s.characters) out.push(T("登場人物: ") + s.characters);
    const prev = (s.works || []).filter((w) => (w.no || 0) < no);
    for (const w of prev) if (w.summary) out.push(T("第{0}話 {1}: {2}", w.no, w.title, w.summary));
    const last = prev[prev.length - 1];
    if (last?.next) out.push(T("前の話のあとの予定: ") + last.next);
    else if (s.next) out.push(T("今後の予定: ") + s.next);
    return out.join("\n");
  }

  // a work or a series got a new place: keep the current selection and the other screens (story tabs) pointing at it
  function moved(fs, fw, ts, tw) {
    const fix = (o) => (o.sid === fs && (!fw || o.wid === fw) ? { sid: ts, wid: fw ? tw : o.wid } : o);
    const c = shelfCurrent(), nc = fix(c);
    if (nc !== c) setCurrent(nc.sid, nc.wid);
    mine = fix(mine); picked = fix(picked);
    window.dispatchEvent(new CustomEvent("cca-shelf-moved", { detail: { from: { sid: fs, wid: fw }, to: { sid: ts, wid: tw } } }));
  }

  async function moveWork(wid, to, from = series.id) {
    const r = await req("/cca_shelf/work_move", { sid: from, id: wid, to });
    moved(from, wid, r.sid, r.id);
    await loadList(true); await loadSeries(series?.id || from);
    say(T("「{0}」へ移しました。", (list.series.find((x) => x.id === r.sid)?.title) || T("(シリーズに入れていない話)")));
  }

  async function askSeries(message, here) {
    const sers = (list?.series || []).some((x) => x.id === LOOSE) ? list.series : [...(list?.series || []), { id: LOOSE, title: T("(シリーズに入れていない話)") }];
    const cands = sers.filter((x) => x.id !== here);
    return await new Promise((done) => {
      const ov = document.createElement("div"); ov.className = "cca-sv"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true");
      (root.closest("#cca-story,#cca-ms,#cca-ui") || document.body).appendChild(ov);
      let sel = "";
      const finish = (v) => { document.removeEventListener("keydown", onKey, true); ov.remove(); done(v); };
      const onKey = (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); finish(null); } };
      document.addEventListener("keydown", onKey, true);
      const paint = () => {
        ov.innerHTML = `<div class="box"><h4>${esc(message)}</h4>
          <div class="tree"><ul class="cca-tv" role="tree">${cands.map((x) => `<li><div class="cca-tr"><span class="cca-fold"></span><button type="button" class="cca-wt${sel === x.id ? " pri" : ""}" data-d="s" data-sid="${esc(x.id)}">📁 ${esc(x.title || x.id)}</button></div></li>`).join("")}</ul></div>
          <div class="btns"><button type="button" data-d="cancel">${esc(T("キャンセル"))}</button><button type="button" class="pri" data-d="ok"${sel ? "" : " disabled"}>${esc(T("移す"))}</button></div></div>`;
      };
      ov.addEventListener("click", (e) => {
        const b = e.target.closest("[data-d]"); if (!b || b.tagName !== "BUTTON" || b.disabled) return;
        if (b.dataset.d === "cancel") return finish(null);
        if (b.dataset.d === "s") { sel = b.dataset.sid; return paint(); }
        if (b.dataset.d === "ok" && sel) return finish(sel);
      });
      paint();
    });
  }

  const sFields = () => ({ ...Object.fromEntries(qa("[data-ss]").map((e) => [e.dataset.ss, e.value])), tags: sTags });
  const mFields = () => Object.fromEntries(qa("[data-sm]").map((e) => [e.dataset.sm, e.value]));

  // works of an open series that is not the selected one
  async function fetchOpen(sid) {
    if (loading.has(sid)) return;
    loading.add(sid);
    try {
      const r = await getQuick("s:" + sid, `/cca_shelf/series?id=${encodeURIComponent(sid)}`, (f) => { if (f.series) { cache[sid] = f.series; paintWorks(); } });
      if (r.series) cache[sid] = r.series;
    } catch { opened.delete(sid); saveOpen(); }
    finally { loading.delete(sid); }
    paintWorks();
  }

  // a server with a cache (the PHP edition) answers first from it ("cached": true); the latest answer then replaces it when it differs
  const quick = { list: 0, series: 0 };
  const sigQ = (r) => JSON.stringify({ ...r, cached: undefined });
  async function getQuick(kind, path, apply) {
    const tick = (quick[kind] = (quick[kind] || 0) + 1);
    const r = await req(path + (path.includes("?") ? "&" : "?") + "cache=1");
    if (r.cached) req(path).then((f) => { if (tick === quick[kind] && sigQ(f) !== sigQ(r)) apply(f); }).catch(() => { });
    return r;
  }

  async function loadList(keep) {
    for (const k of Object.keys(cache)) delete cache[k];
    list = await getQuick("list", "/cca_shelf/list", (f) => {
      list = f; tags = f.tags || []; paintTags();
      q('[data-sh="root"]').value = list.root; q('[data-sh="root"]').title = list.root;
      paintWorks(); destPaint();
    });
    tags = list.tags || [];
    paintTags();
    q('[data-sh="root"]').value = list.root;
    q('[data-sh="root"]').title = list.root;
    const cur = shelfCurrent();
    if (!keep) await loadSeries(list.series.some((s) => s.id === cur.sid) ? cur.sid : "");
    destPaint();
  }

  async function loadSeries(sid) {
    series = null;
    if (sid) {
      try {
        series = (await getQuick("series", `/cca_shelf/series?id=${encodeURIComponent(sid)}`, (f) => {
          const old = series, nw = f.series;
          if (!old || !nw || old.id !== nw.id) return;
          for (const e of qa("[data-ss]")) if (e !== document.activeElement && e.value === String(old[e.dataset.ss] ?? "")) e.value = nw[e.dataset.ss] ?? "";
          series = nw; cache[nw.id] = nw; paintWorks(); destPaint();
        })).series;
      } catch (e) { fail(e); }
    }
    if (series?.id) { cache[series.id] = series; if (!opened.has(series.id)) { opened.add(series.id); saveOpen(); } }
    for (const e of qa("[data-ss]")) e.value = series?.[e.dataset.ss] ?? "";
    sTags = [...(series?.tags || [])];
    q('[data-sh="sset"]').hidden = host.kind !== "story";
    paintWorks();
    destPaint();
  }

  function pickRow(sel, on) { return tags.map((t) => `<button type="button" data-no-theme data-sh="tagpick" data-tag="${esc(t.id)}" data-sc="${sel}" class="cca-tag${on.includes(t.id) ? " on" : ""}" style="${tagStyle(t, on.includes(t.id))}" aria-pressed="${on.includes(t.id)}">${esc(t.name)}</button>`).join("") || `<span class="hint">${esc(T("タグがありません。「タグの編集」で作れます。"))}</span>`; }
  const tagRowHtml = (t) => `<div class="row" data-ti="${esc(t.id)}" style="margin-top:4px"><input type="color" data-tc value="${esc(t.color)}" title="${esc(T("背景の色"))}" style="width:3em" data-no-dropper><input type="color" data-tf value="${esc(t.fg || chipFg(t.color))}" title="${esc(T("文字の色"))}" style="width:3em"${t.fg ? ' data-set="1"' : ""} data-no-dropper><input type="color" data-to value="${esc(t.on || t.color)}" title="${esc(T("押したときの色"))}"${t.on ? ' data-set="1"' : ""} style="width:3em" data-no-dropper><input type="color" data-tof value="${esc(t.onfg || chipFg(t.on || t.color))}" title="${esc(T("押したときの文字の色"))}"${t.onfg ? ' data-set="1"' : ""} style="width:3em" data-no-dropper><input type="text" data-tn class="grow" value="${esc(t.name)}" placeholder="${esc(T("タグの名前"))}" maxlength="30" style="flex:1 1 7em;width:auto"><button data-sh="tagdel">${esc(T("削除"))}</button></div>`;
  function paintTags() {
    const f = q('[data-sh="tagfilter"]');
    if (f) f.innerHTML = tags.length ? `<button type="button" data-no-theme data-sh="tagfilter1" data-tag="" class="cca-tag${filter ? "" : " on"}" style="${tagStyle({ color: "var(--accent,#3db4a6)", fg: "var(--text,inherit)", on: "var(--accent,#3db4a6)", onfg: "var(--accent-fg,#fff)" }, !filter)}">${esc(T("すべて"))}</button>` + tags.map((t) => `<button type="button" data-no-theme data-sh="tagfilter1" data-tag="${esc(t.id)}" class="cca-tag${filter === t.id ? " on" : ""}" style="${tagStyle(t, filter === t.id)}">${esc(t.name)}</button>`).join("") : "";
    const st = q('[data-sh="stags"]'); if (st) st.innerHTML = pickRow("s", sTags);
    const wt = q('[data-sh="wtags"]'); if (wt) wt.innerHTML = pickRow("w", wTags);
    const rows = q('[data-sh="tagrows"]');
    if (rows && !rows.contains(document.activeElement)) rows.innerHTML = tags.map(tagRowHtml).join("");
  }

  function paintWorks() {
    const box = q('[data-sh="works"]'), cur = shelfCurrent();
    const ws = series?.works || [];
    const curIn = (sid) => (w) => (w.id === cur.wid && sid === cur.sid) || (host.kind === "story" && !cur.wid && w.id === picked.wid && sid === picked.sid);
    // the works of one series as tree rows (several series can be open at once)
    const worksHtml = (sd) => {
      const list = sd?.works || [], sid = sd?.id || "", isCur = curIn(sid);
      const ids = new Set(list.map((w) => w.id)), kids = {}, tops = [];
      for (const w of list) { const p = w.parent && ids.has(w.parent) && w.parent !== w.id ? w.parent : ""; (p ? (kids[p] ||= []) : tops).push(w); }
      const has = (w, seen = new Set()) => { if (!filter) return true; if (seen.has(w.id)) return false; seen.add(w.id); return (w.tags || []).includes(filter) || (kids[w.id] || []).some((k) => has(k, seen)); };
      const seen = new Set();
      const walk = (w) => {
        if (seen.has(w.id) || !has(w)) return ""; seen.add(w.id);
        const i = list.indexOf(w), hit = !filter || (w.tags || []).includes(filter);
        const sub = (kids[w.id] || []).map(walk).join(""), fold = !!sub, shut = fold && closed.has(`w:${sid}/${w.id}`);
        const dots = (w.tags || []).map(tagOf).filter(Boolean).map((t) => `<i class="cca-dot" data-no-theme style="--tc:${esc(t.color)}" title="${esc(t.name)}"></i>`).join("");
        const label = `${T("第{0}話", w.no || i + 1)} ${w.title}`;
        return `<li role="treeitem"${fold ? ` aria-expanded="${!shut}"` : ""}><div class="cca-tr${hit ? "" : " dim"}" data-w="${esc(w.id)}" data-ws="${esc(sid)}" draggable="true">`
          + (fold ? `<button type="button" data-sh="fold" class="cca-fold" title="${esc(shut ? T("開く") : T("閉じる"))}" aria-label="${esc(shut ? T("開く") : T("閉じる"))}">${shut ? "▸" : "▾"}</button>` : `<span class="cca-fold"></span>`)
          + `<button type="button" data-sh="open" class="cca-wt${isCur(w) ? " pri" : ""}" title="${esc(label)}(${esc(T("{0} 字", w.chars || 0))}${w.has_story ? " ・" + esc(T("生成")) : ""}${w.has_ms ? " ・" + esc(T("原稿")) : ""})">📄 ${esc(label)}</button>`
          + (dots ? `<span class="cca-dots">${dots}</span>` : "")
          + `</div>`
          + (fold && !shut ? `<ul role="group">${sub}</ul>` : "") + `</li>`;
      };
      return [tops.map(walk).join(""), list.map(walk).join("")].join("");
    };
    const out = series ? worksHtml(series) : "";
    const cw = ws.find(curIn(series?.id || "")), ci = cw ? ws.indexOf(cw) : -1;
    const want = [];
    const sRow = (s) => {
      const on = series?.id === s.id, open = opened.has(s.id), ttl = esc(open ? T("閉じる") : T("開く"));
      const sd = on ? series : cache[s.id];
      if (open && !sd) want.push(s.id);
      const n = sd ? (filter ? sd.works.filter((w) => (w.tags || []).includes(filter)).length : sd.works.length) : filter ? null : s.count, lab = s.title;
      const inner = !open ? "" : sd ? worksHtml(sd) : `<li class="hint note">${esc(T("読み込み中…"))}</li>`;
      return `<li role="treeitem" aria-expanded="${open}"><div class="cca-tr" data-s="${esc(s.id)}"><button type="button" data-sh="sfold" class="cca-fold" title="${ttl}" aria-label="${ttl}">${open ? "▾" : "▸"}</button>`
        + `<button type="button" data-sh="sopen" class="cca-wt${on ? " pri" : ""}" title="${esc(lab)}">📁 ${esc(lab)}</button>${n == null ? "" : `<span class="cca-n">${esc(T("{0} 話", n))}</span>`}</div>${inner ? `<ul role="group">${inner}</ul>` : ""}</li>`;
    };
    const tree = (list?.series || []).map(sRow).join("");
    const sBar = series && series.id !== LOOSE ? `<div class="cca-wbar" data-s="${esc(series.id)}"><div class="cca-wn">${esc(T("選んでいるシリーズ"))}: ${esc(series.title || series.id)}</div>`
      + `<button type="button" data-sh="sren">${esc(T("名前を変更"))}</button></div>` : "";
    box.innerHTML = (tree ? `<ul class="cca-tv" role="tree">${tree}</ul>` : "") + sBar + (!out ? "" : (cw ? `<div class="cca-wbar" data-w="${esc(cw.id)}"><div class="cca-wn">${esc(T("選んでいる話"))}: ${esc(T("第{0}話", cw.no || ci + 1))} ${esc(cw.title)}</div>`
        + `<button type="button" data-sh="up"${ci === 0 ? " disabled" : ""}>▲ ${esc(T("前へ"))}</button><button type="button" data-sh="down"${ci === ws.length - 1 ? " disabled" : ""}>▼ ${esc(T("後ろへ"))}</button>`
        + `<button type="button" data-sh="wren">${esc(T("名前を変更"))}</button><button type="button" data-sh="wmove">${esc(T("別のシリーズへ移す"))}</button><button type="button" data-sh="wcopy">${esc(T("複製"))}</button>`
        + `<button type="button" data-sh="wdel">${esc(T("削除"))}</button></div>` : `<div class="hint note">${esc(T("話を選ぶと、前へ・後ろへ・名前の変更・別のシリーズへの移動・複製・削除が使えます。"))}</div>`)) + `<div class="row" style="margin-top:6px"><button type="button" data-sh="snew" class="grow">${esc(T("新しいシリーズを追加する"))}</button></div>`;
    for (const sid of want) fetchOpen(sid);
    if (!box._dd) {
      box._dd = true;
      let src = "", srcS = "";
      const worksOf = (sid) => ((sid === series?.id ? series : cache[sid])?.works || []);
      const rowOf = (e) => e.target.closest?.(".cca-tr[data-w]");
      // where a dragged work would go when it is not its own series: a series row, or a work row of another series
      const destOf = (e) => {
        const sr = e.target.closest?.(".cca-tr[data-s]");
        if (sr) return sr.dataset.s !== srcS ? sr.dataset.s : "";
        const wr = rowOf(e);
        return wr && wr.dataset.ws && wr.dataset.ws !== srcS ? wr.dataset.ws : "";
      };
      const zoneOf = (e, row) => { const r = row.getBoundingClientRect(), y = (e.clientY - r.top) / r.height; return y < 0.25 ? "before" : y > 0.75 ? "after" : "in"; };
      const clear = () => { for (const r of box.querySelectorAll(".dd-in,.dd-before,.dd-after,.dd-src")) r.classList.remove("dd-in", "dd-before", "dd-after", "dd-src"); };
      const under = (id, anc) => { const by = Object.fromEntries(worksOf(srcS).map((w) => [w.id, w])); for (let i = 0, c = id; c && i < 999; i++, c = by[c]?.parent) if (c === anc) return true; return false; };
      const mark = () => box.querySelector(`.cca-tr[data-w="${CSS.escape(src)}"][data-ws="${CSS.escape(srcS)}"]`)?.classList.add("dd-src");
      box.addEventListener("dragstart", (e) => { const r = rowOf(e); if (!r) return; src = r.dataset.w; srcS = r.dataset.ws || series?.id || ""; e.dataTransfer.effectAllowed = "move"; try { e.dataTransfer.setData("text/plain", src); } catch { } r.classList.add("dd-src"); });
      box.addEventListener("dragover", (e) => {
        if (!src) return;
        const to = destOf(e);
        if (to) { clear(); mark(); e.preventDefault(); e.dataTransfer.dropEffect = "move"; box.querySelector(`.cca-tr[data-s="${CSS.escape(to)}"]`)?.classList.add("dd-in"); return; }
        const r = rowOf(e); if (!r || r.dataset.ws !== srcS) return;
        const ok = r.dataset.w !== src && !under(r.dataset.w, src); clear(); mark();
        if (!ok) return; e.preventDefault(); e.dataTransfer.dropEffect = "move"; r.classList.add("dd-" + zoneOf(e, r));
      });
      box.addEventListener("dragleave", (e) => { if (!box.contains(e.relatedTarget)) clear(); });
      box.addEventListener("dragend", () => { src = ""; clear(); });
      box.addEventListener("drop", async (e) => {
        const to = src ? destOf(e) : "", id = src, from = srcS;
        if (to) {
          src = ""; clear(); e.preventDefault();
          if (working) return say(T("処理中です。終わるまでお待ちください。"));
          working = true;
          try { await moveWork(id, to, from); } catch (er) { fail(er); } finally { working = false; }
          return;
        }
        const r = rowOf(e); src = ""; clear();
        if (!id || !r || r.dataset.ws !== from) return; e.preventDefault();
        if (from !== series?.id) await loadSeries(from);
        if (!series?.id) return;
        const tgt = r.dataset.w; if (tgt === id || under(tgt, id)) return;
        const zone = zoneOf(e, r), ws = series.works, by = Object.fromEntries(ws.map((w) => [w.id, w]));
        const parent = zone === "in" ? tgt : (by[by[tgt].parent] ? by[tgt].parent : "");
        const ids = ws.map((w) => w.id).filter((x) => x !== id);
        const lastOf = (t) => Math.max(...ids.map((x, i) => (x === t || under(x, t) ? i : -1)));
        ids.splice(zone === "before" ? ids.indexOf(tgt) : lastOf(tgt) + 1, 0, id);
        try {
          if ((by[id].parent || "") !== parent) await req("/cca_shelf/work_meta", { sid: series.id, id, meta: { parent } });
          if (ids.join() !== ws.map((w) => w.id).join()) await req("/cca_shelf/reorder", { sid: series.id, order: ids });
          await loadSeries(series.id);
          say(zone === "in" ? T("「{0}」を、「{1}」の続きにしました。", by[id].title, by[tgt].title) : T("話を動かしました。"));
        } catch (er) { fail(er); }
      });
    }
    if (!box._pvT) {
      box._pvT = {};
      hoverText(box, ".cca-tr[data-w]", (row) => {
        const wid = row.dataset.w, sid = row.dataset.ws || series?.id, w = ((sid === series?.id ? series : cache[sid])?.works || []).find((x) => x.id === wid), k = `${sid}/${wid}/${w?.updated || 0}`;
        const done = (t) => ({ title: w ? `${T("第{0}話", w.no || 0)} ${w.title}` : "", text: t || w?.summary || "" });
        if (k in box._pvT) return done(box._pvT[k]);
        return req(`/cca_shelf/work?sid=${encodeURIComponent(sid)}&id=${encodeURIComponent(wid)}`).then((j) => {
          const st = String(j.work?.story?.text || ""), ms = String(j.work?.manuscript?.text || ""), t = w?.last === "manuscript" ? (ms || st) : (st || ms);
          box._pvT[k] = t; return done(t);
        });
      });
    }
    q('[data-sh="empty"]').textContent = !series ? T("シリーズを選ぶか、新しいシリーズを作ってください。") : !ws.length ? T("まだ話がありません。書いたあとで「この話を本棚に保存」を押すと、ここに入ります。") : !out ? T("このタグの話はありません。") : "";
    const w = cw;
    for (const e of qa("[data-sm]")) if (e.dataset.sm !== "parent") e.value = w?.[e.dataset.sm] ?? "";
    const ps = q('[data-sm="parent"]');
    if (ps) { ps.innerHTML = `<option value="">${esc(T("(なし・最初の話)"))}</option>` + ws.filter((x) => !w || x.id !== w.id).map((x) => `<option value="${esc(x.id)}">${esc(T("第{0}話", x.no || 0))} ${esc(x.title)}</option>`).join(""); ps.value = w ? (w.parent || "") : (pend?.parent || ""); }
    wTags = w ? [...(w.tags || [])] : [...(pend?.tags || [])];
    paintTags();
    if (w) fillMeta(w.id);
  }

  async function fillMeta(wid) {
    try {
      const w = (await req(`/cca_shelf/work?sid=${encodeURIComponent(series.id)}&id=${encodeURIComponent(wid)}`)).work;
      for (const e of qa("[data-sm]")) if (e.dataset.sm !== "parent") e.value = w.meta?.[e.dataset.sm] ?? "";
    } catch { }
  }

  function destPaint() {
    const el = q('[data-sh="dest"]'); if (!el || !list) return;
    const sep = /\\/.test(list.root) && !/\//.test(list.root) ? "\\" : "/", join = (...a) => a.join(sep);
    const cur = shelfCurrent(), sid = series?.id || cur.sid || LOOSE, folder = join(list.root, sid);
    const w = cur.wid && cur.sid === sid ? (series?.works || []).find((x) => x.id === cur.wid) : null;
    el.textContent = w ? T("保存先: {0}(この話を上書きします)", join(folder, w.id + ".json")) : T("保存先: {0}(新しいファイルを作ります)", folder + sep);
  }

  async function ensureSeries(askTitle, force) {
    if (series?.id && !force) return series.id;
    if (!askTitle) return "";
    const c = host.collect();
    const title = await askText(T("新しいシリーズの題名を入れてください。"), c.title && c.title !== T("無題の物語") && c.title !== T("無題の原稿") ? c.title : "", { T });
    if (!title) return "";
    const data = { title, author: c.author || "", genre: c.genre || "", theme: c.theme || "", world: c.world || "" };
    if (host.kind === "story") { data.setting = c.setting || null; data.lorebook = c.lorebook || []; }
    const sid = (await req("/cca_shelf/series_save", { id: "", data })).id;
    setCurrent(sid, "");
    await loadList();
    return sid;
  }

  async function saveWork(opt) {
    const c = host.collect();
    let sid = opt?.sid ?? series?.id;
    if (!sid) {
      sid = await ensureSeries(false);
      if (!sid) sid = LOOSE;
    }
    const cur = shelfCurrent();
    const wid = opt && opt.wid !== undefined ? opt.wid : (cur.sid === sid ? cur.wid : "");
    const shown = sid === series?.id && (wid ? wid === cur.wid && cur.sid === sid : true);
    const meta = shown ? { ...mFields(), tags: wTags } : {};
    if (!meta.characters && c.characters && (shown || !wid)) meta.characters = c.characters;
    const saved = await req("/cca_shelf/work_save", { sid, id: wid, part: host.kind, payload: { title: c.title, chars: [...(c.text || "")].length, meta, data: c.data } });
    const id = saved.id;
    setCurrent(sid, id); mine = { sid, wid: id }; baseSig = sigOf(c); if (shown) pend = null;
    if (series?.id === sid && !series.author && c.author) await req("/cca_shelf/series_save", { id: sid, data: { author: c.author } });
    await loadList();
    return { sid, id, path: saved.path || "", isNew: !wid };
  }

  async function askDest() {
    list = await req("/cca_shelf/list"); tags = list.tags || [];
    const cur = shelfCurrent(), NEW = "__new";
    const sep = /\\/.test(list.root) && !/\//.test(list.root) ? "\\" : "/", join = (...a) => a.join(sep);
    const sers = list.series.some((x) => x.id === LOOSE) ? list.series : [...list.series, { id: LOOSE, title: T("(シリーズに入れていない話)"), count: 0, loose: true }];
    const works = {};
    const open = new Set();
    let sel = { sid: series?.id || (sers.some((x) => x.id === cur.sid) ? cur.sid : LOOSE), wid: "" };
    if (sel.sid === cur.sid) sel.wid = cur.wid || "";
    open.add(sel.sid);
    const load = async (sid) => { if (!(sid in works)) works[sid] = (await req(`/cca_shelf/series?id=${encodeURIComponent(sid)}`).catch(() => ({ series: { works: [] } }))).series?.works || []; };
    await load(sel.sid);
    return await new Promise((done) => {
      const ov = document.createElement("div"); ov.className = "cca-sv"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true");
      (root.closest("#cca-story,#cca-ms,#cca-ui") || document.body).appendChild(ov);
      let newName = "";
      const finish = (v) => { document.removeEventListener("keydown", onKey, true); ov.remove(); done(v); };
      const onKey = (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); finish(null); } };
      document.addEventListener("keydown", onKey, true);
      const paint = () => {
        const rows = sers.map((x) => {
          const isOpen = open.has(x.id), here = sel.sid === x.id, ws = works[x.id] || [];
          const kids = isOpen ? `<ul role="group">${ws.length ? ws.map((w) => `<li><div class="cca-tr"><span class="cca-fold"></span><button type="button" class="cca-wt${here && sel.wid === w.id ? " pri" : ""}" data-d="w" data-sid="${esc(x.id)}" data-wid="${esc(w.id)}" title="${esc(w.id)}.json">📄 ${esc(T("第{0}話", w.no || 0))} ${esc(w.title)}</button></div></li>`).join("") : `<li><div class="cca-tr"><span class="cca-fold"></span><span class="hint">${esc(T("まだ話がありません。"))}</span></div></li>`}</ul>` : "";
          return `<li><div class="cca-tr"><button type="button" class="cca-fold" data-d="fold" data-sid="${esc(x.id)}" aria-label="${esc(isOpen ? T("閉じる") : T("開く"))}">${isOpen ? "▾" : "▸"}</button><button type="button" class="cca-wt${here && !sel.wid ? " pri" : ""}" data-d="s" data-sid="${esc(x.id)}" title="${esc(join(list.root, x.id))}">📁 ${esc(x.title)}(${esc(T("{0} 話", x.count))})</button></div>${kids}</li>`;
        }).join("");
        const isNew = sel.sid === NEW;
        const mk = `<li><div class="cca-tr"><span class="cca-fold"></span><button type="button" class="cca-wt${isNew ? " pri" : ""}" data-d="new">📁 ＋ ${esc(T("新しいシリーズを作る"))}</button></div>${isNew ? `<ul role="group"><li><input type="text" data-d="newname" maxlength="60" placeholder="${esc(T("新しいシリーズの題名"))}" value="${esc(newName)}"></li></ul>` : ""}</li>`;
        const dest = isNew ? join(list.root, newName.trim() || T("新しいシリーズ")) + sep : sel.wid ? join(list.root, sel.sid, sel.wid + ".json") : join(list.root, sel.sid) + sep;
        ov.innerHTML = `<div class="box"><h4>${esc(T("本棚に保存する場所を選んでください"))}</h4>
          <div class="hint">${esc(T("フォルダを選ぶと、そこに新しいファイルを作ります。話を選ぶと、その話を上書きします。"))}</div>
          <div class="tree"><ul class="cca-tv" role="tree"><li><div class="cca-tr"><span class="cca-fold"></span><button type="button" class="cca-wt" data-d="root" title="${esc(list.root)}" tabindex="-1">📁 ${esc(list.root)}</button></div><ul role="group">${rows}${mk}</ul></li></ul></div>
          <div class="dest">${esc(sel.wid ? T("保存先: {0}(この話を上書きします)", dest) : T("保存先: {0}(新しいファイルを作ります)", dest))}</div>
          <div class="btns"><button type="button" data-d="cancel">${esc(T("キャンセル"))}</button><button type="button" class="pri" data-d="ok">${esc(T("保存"))}</button></div></div>`;
        const inp = ov.querySelector("[data-d=newname]"); if (inp) { inp.oninput = () => { newName = inp.value; ov.querySelector(".dest").textContent = T("保存先: {0}(新しいファイルを作ります)", join(list.root, newName.trim() || T("新しいシリーズ")) + sep); }; if (document.activeElement === document.body || !ov.contains(document.activeElement)) inp.focus(); }
      };
      ov.addEventListener("click", async (e) => {
        const b = e.target.closest("[data-d]"); if (!b || b.tagName !== "BUTTON") return;
        const k = b.dataset.d, sid = b.dataset.sid;
        if (k === "cancel") return finish(null);
        if (k === "fold") { if (open.has(sid)) open.delete(sid); else { open.add(sid); await load(sid); } return paint(); }
        if (k === "s") { sel = { sid, wid: "" }; if (!open.has(sid)) { open.add(sid); await load(sid); } return paint(); }
        if (k === "w") { sel = { sid, wid: b.dataset.wid }; return paint(); }
        if (k === "new") { sel = { sid: NEW, wid: "" }; return paint(); }
        if (k === "ok") {
          if (sel.sid === NEW) { if (!newName.trim()) { const i = ov.querySelector("[data-d=newname]"); i?.focus(); return; } return finish({ sid: NEW, wid: "", title: newName.trim() }); }
          return finish({ sid: sel.sid, wid: sel.wid });
        }
      });
      paint();
    });
  }

  async function saveAndSay(quiet) {
    const cur = shelfCurrent();
    let opt;
    if (!(quiet && cur.sid && cur.wid)) {
      const d = await askDest();
      if (!d) return null;
      if (d.sid === "__new") {
        const c = host.collect();
        const data = { title: d.title, author: c.author || "", genre: c.genre || "", theme: c.theme || "", world: c.world || "" };
        if (host.kind === "story") { data.setting = c.setting || null; data.lorebook = c.lorebook || []; }
        d.sid = (await req("/cca_shelf/series_save", { id: "", data })).id;
        setCurrent(d.sid, "");
      }
      opt = { sid: d.sid, wid: d.wid };
    }
    const r = await saveWork(opt);
    say((r.sid === LOOSE ? T("「シリーズに入れていない話」に保存しました。") : r.isNew ? T("本棚に新しく保存しました。") : T("本棚に上書き保存しました。")) + (r.path ? " " + r.path : ""));
    return r;
  }

  const sigOf = (c) => `${c.title}\u0001${c.text}\u0001${c.author || ""}`;
  let baseSig = "";
  async function askSaveFirst(title) {
    const k = await askDialog(`${T("編集中のものを保存しますか?")}\n${T("「{0}」を編集中です。別の話を開く前に、保存するか選んでください。", title || T("(題名なし)"))}`, { T, buttons: [{ k: "save", label: "編集中のものを保存する", pri: true }, { k: "no", label: "保存しない" }] });
    return k === "save" ? "save" : k === "no" ? "no" : null;
  }
  async function gateOpen(wid) {
    const w = (series?.works || []).find((x) => x.id === wid), name = w?.title || T("(題名なし)");
    if (host.kind === "story") return (await askYesNo(T("「{0}」の設定を読み込みますか?", name), { T, ok: "設定を読み込む" })) ? "go" : null;
    const c0 = host.collect(), cur0 = shelfCurrent(), same = mine.sid === series?.id && mine.wid === wid && cur0.sid === series?.id && cur0.wid === wid;
    const dirty = !!(c0.text || "").trim() && sigOf(c0) !== baseSig;
    if (same && !dirty) { say(T("「{0}」はすでに開いています。", name)); return null; }
    if (!(await askYesNo(T("「{0}」を編集しますか?", name), { T, ok: "編集する" }))) return null;
    if (dirty && !same) { const a = await askSaveFirst(c0.title); return a === null ? null : a === "save" ? "save" : "go"; }
    return "go";
  }

  async function openWork(wid) {
    const w = (await req(`/cca_shelf/work?sid=${encodeURIComponent(series.id)}&id=${encodeURIComponent(wid)}`)).work;
    if (host.kind === "story") {
      const no = w.no || 1, body = String(w.story?.text || w.manuscript?.text || "").trim();
      const tail = body ? T("第{0}話の終わりの部分: ", no) + body.slice(-1000) : "";
      let head = ctxText(series, no + 1);
      if (head.length > 2900 - tail.length) head = head.slice(-(2900 - tail.length));
      host.apply(w, [head, tail].filter(Boolean).join("\n"), series);
      setCurrent(series.id, ""); mine = { sid: series.id, wid: "" }; picked = { sid: series.id, wid };
      paintWorks();
      say(T("「{0}」の設定を読み込みました。", w.title));
      return;
    }
    host.apply(w, ctxText(series, w.no || 1), series);
    baseSig = sigOf(host.collect());
    setCurrent(series.id, wid); mine = { sid: series.id, wid };
    paintWorks();
    say(T("「{0}」を開きました。", w.title));
  }

  async function nextWork() {
    const sid = await ensureSeries(true);
    if (!sid) return;
    const c = host.collect();
    const cur = shelfCurrent();
    if (cur.sid === sid && cur.wid) await saveWork();
    else if ((c.text || "").trim() && !(await askYesNo(T("いまの内容は、本棚に保存されていません。保存しないで、次の話を始めますか?"), { T }))) return;
    const prevWid = cur.sid === sid ? cur.wid : "", prevTags = [...wTags];
    await loadSeries(sid);
    const no = Math.max(0, ...(series.works || []).map((w) => w.no || 0)) + 1;
    const last = (series.works || []).find((w) => w.no === no - 1);
    host.fresh(series, ctxText(series, no), { no, note: last?.next || series.next || "" });
    baseSig = sigOf(host.collect());
    setCurrent(sid, ""); mine = { sid, wid: "" }; pend = { parent: prevWid, tags: prevTags };
    paintWorks();
    say(T("第{0}話を始めました。書いたあとで「この話を本棚に保存」を押してください。", no));
  }

  root.addEventListener("click", async (ev) => {
    const b = ev.target.closest?.("[data-sh]");
    if (!b || b.tagName !== "BUTTON" || b.disabled) return;
    const k = b.dataset.sh, wid = b.closest("[data-w]")?.dataset.w;
    const rowSid = b.closest("[data-ws]")?.dataset.ws;
    if (rowSid && rowSid !== series?.id && (k === "open" || k === "fold")) { if (working) return say(T("処理中です。終わるまでお待ちください。")); await loadSeries(rowSid); }
    let gate = "go";
    if (k === "open") { if (working) return say(T("処理中です。終わるまでお待ちください。")); gate = await gateOpen(wid); if (!gate) return; }
    const light = ["fold", "sfold", "tagfilter1", "tagadd", "tagdel"].includes(k);
    if (!light) { if (working) return say(T("処理中です。終わるまでお待ちください。")); working = true; b.disabled = true; }
    try {
      if (k === "fold") {
        const key = `w:${series?.id}/${wid}`;
        if (closed.has(key)) closed.delete(key); else closed.add(key);
        paintWorks();
      } else if (k === "sfold") {
        const sid = b.closest("[data-s]")?.dataset.s;
        if (opened.has(sid)) opened.delete(sid); else opened.add(sid);
        saveOpen(); paintWorks();
      } else if (k === "sopen") {
        const sid = b.closest("[data-s]")?.dataset.s;
        if (!opened.has(sid)) { opened.add(sid); saveOpen(); }
        if (series?.id === sid) paintWorks();
        else { setCurrent(sid, ""); await loadSeries(sid); }
      } else if (k === "tagpick") {
        const id = b.dataset.tag, arr = b.dataset.sc === "s" ? sTags : wTags;
        if (arr.includes(id)) arr.splice(arr.indexOf(id), 1); else arr.push(id);
        paintTags(); if (b.dataset.sc === "w") pend = { ...(pend || {}), tags: wTags };
        if (b.dataset.sc === "w" && series?.id && shelfCurrent().wid && shelfCurrent().sid === series.id) { await req("/cca_shelf/work_meta", { sid: series.id, id: shelfCurrent().wid, meta: { tags: wTags } }); await loadSeries(series.id); }
        else if (b.dataset.sc === "s" && series?.id) { await req("/cca_shelf/series_save", { id: series.id, data: { tags: sTags } }); await loadList(true); }
      } else if (k === "tagfilter1") {
        filter = b.dataset.tag || ""; paintTags(); paintWorks();
      } else if (k === "tagadd") {
        const rows = q('[data-sh="tagrows"]'); const d = document.createElement("div"); d.className = "row"; d.dataset.ti = ""; d.style.marginTop = "4px";
        d.innerHTML = tagRowHtml({ id: "", name: "", color: "#3db4a6", fg: "", on: "", onfg: "" }).replace(/^<div[^>]*>|<\/div>$/g, ""); rows.appendChild(d); d.querySelector("[data-tn]").focus();
      } else if (k === "tagdefaults") {
        const have = new Set(tags.map((t) => t.id)), names = new Set(tags.map((t) => t.name));
        const add = (list?.default_tags || []).filter((t) => !have.has(t.id) && !names.has(t.name));
        if (!add.length) return say(T("初期のタグは、すべて入っています。"));
        const j = await req("/cca_shelf/tags_save", { tags: [...tags, ...add] }); tags = j.tags;
        q('[data-sh="tagrows"]').innerHTML = ""; paintTags(); paintWorks(); say(T("{0} 個のタグを追加しました。", add.length));
      } else if (k === "tagdel") {
        b.closest("[data-ti]")?.remove();
      } else if (k === "tagsave") {
        const rows = qa("[data-ti]").map((r) => ({ id: r.dataset.ti, name: r.querySelector("[data-tn]").value, color: r.querySelector("[data-tc]").value, fg: r.querySelector("[data-tf]").dataset.set ? r.querySelector("[data-tf]").value : "", on: r.querySelector("[data-to]").dataset.set ? r.querySelector("[data-to]").value : "", onfg: r.querySelector("[data-tof]").dataset.set ? r.querySelector("[data-tof]").value : "" }));
        const j = await req("/cca_shelf/tags_save", { tags: rows }); tags = j.tags; if (filter && !tagOf(filter)) filter = "";
        q('[data-sh="tagrows"]').innerHTML = ""; paintTags(); paintWorks(); say(T("タグを保存しました。"));
      } else if (k === "pick") {
        const j = await req("/cca_generator/pick_folder", { initial: list?.root || "", title: T("本棚の保存先フォルダを選んでください") });
        if (!j.path) return;
        await req("/cca_shelf/set_root", { path: j.path }); setCurrent("", ""); await loadList(); say(T("保存先を変えました。"));
      } else if (k === "rootreset") {
        await req("/cca_shelf/set_root", { path: "" }); setCurrent("", ""); await loadList(); say(T("保存先を標準の場所に戻しました。"));
      } else if (k === "snew") {
        const sid = await ensureSeries(true, true); if (sid) { await loadSeries(sid); q('[data-sh="sinfo"]').open = true; }
      } else if (k === "ssave") {
        const sid = series?.id || (await ensureSeries(true)); if (!sid) return;
        await req("/cca_shelf/series_save", { id: sid, data: sFields() }); await loadList(); say(T("シリーズを保存しました。"));
      } else if (k === "sset") {
        const sid = series?.id; if (!sid) return say(T("先にシリーズを選んでください。"), "error");
        const c = host.collect(); await req("/cca_shelf/series_save", { id: sid, data: { setting: c.setting, lorebook: c.lorebook } }); await loadSeries(sid); say(T("いまの世界観・主人公・文体・ロアブックを、シリーズに登録しました。次の話に引き継がれます。"));
      } else if (k === "sdel") {
        if (!series?.id || !(await askYesNo(T("このシリーズを削除します。よろしいですか?(話が残っているシリーズは消せません)"), { T, ok: "削除" }))) return;
        await req("/cca_shelf/series_delete", { id: series.id }); setCurrent("", ""); await loadList(); say(T("シリーズを削除しました。"));
      } else if (k === "open") {
        if (gate === "save") { const r = await (mine.sid && mine.wid ? saveWork({ sid: mine.sid, wid: mine.wid }) : saveAndSay()); if (!r) return; }
        await openWork(wid);
      } else if (k === "up" || k === "down") {
        const ids = series.works.map((w) => w.id), i = ids.indexOf(wid), j = i + (k === "up" ? -1 : 1);
        if (j < 0 || j >= ids.length) return;
        [ids[i], ids[j]] = [ids[j], ids[i]];
        await req("/cca_shelf/reorder", { sid: series.id, order: ids }); await loadSeries(series.id);
      } else if (k === "wren") {
        const w = series.works.find((x) => x.id === wid);
        const t = (await askText(T("新しい名前を入れてください。"), w?.title || "", { T }))?.trim();
        if (!t || t === w?.title) return;
        const r = await req("/cca_shelf/work_rename", { sid: series.id, id: wid, title: t });
        if (mine.sid === series.id && mine.wid === wid && host.setTitle) {
          const clean = sigOf(host.collect()) === baseSig;
          host.setTitle(t);
          if (clean) baseSig = sigOf(host.collect());
        }
        moved(series.id, wid, series.id, r.id);
        await loadSeries(series.id); say(T("名前を変更しました。"));
      } else if (k === "wmove") {
        const to = await askSeries(T("移す先のシリーズを選んでください"), series.id);
        if (to) await moveWork(wid, to);
      } else if (k === "wcopy") {
        await req("/cca_shelf/work_copy", { sid: series.id, id: wid });
        await loadList(true); await loadSeries(series.id); say(T("複製しました。"));
      } else if (k === "sren") {
        if (!series?.id || series.id === LOOSE) return;
        const t = (await askText(T("新しい名前を入れてください。"), series.title || "", { T }))?.trim();
        if (!t || t === series.title) return;
        const from = series.id, r = await req("/cca_shelf/series_rename", { id: from, title: t });
        moved(from, "", r.id, "");
        if (opened.has(from)) { opened.delete(from); opened.add(r.id); saveOpen(); }
        await loadList(true); await loadSeries(r.id); say(T("名前を変更しました。"));
      } else if (k === "wdel") {
        if (!(await askYesNo(T("この話のファイルを削除します。元に戻せません。よろしいですか?"), { T, ok: "削除" }))) return;
        await req("/cca_shelf/work_delete", { sid: series.id, id: wid });
        if (shelfCurrent().wid === wid) setCurrent(series.id, "");
        if (mine.wid === wid) mine = { sid: series.id, wid: "" };
        await loadSeries(series.id); say(T("話を削除しました。"));
      } else if (k === "save") {
        await saveAndSay();
      } else if (k === "next") {
        await nextWork();
      } else if (k === "ai") {
        const c = host.collect();
        if (!(c.text || "").trim()) return say(T("本文がありません。"), "error");
        b.disabled = true; say(T("あらすじを作っています…"));
        try {
          const j = await req("/cca_story/generate", { op: "synopsis", text: c.text, llm: host.llm(), setting: c.setting || {}, lorebook: [] });
          q('[data-sm="summary"]').value = String(j.text || "").trim(); say(T("あらすじを作りました。内容を確かめて、「この話を本棚に保存」を押してください。"));
        } finally { b.disabled = false; }
      }
    } catch (e) { fail(e); }
    finally { if (!light) { working = false; b.disabled = false; } }
  });
  root.addEventListener("input", (ev) => {
    const r = ev.target.closest?.("[data-ti]"); if (!r) return;
    const bg = r.querySelector("[data-tc]"), fg = r.querySelector("[data-tf]"), on = r.querySelector("[data-to]"), of = r.querySelector("[data-tof]");
    if (!bg || !fg || !on || !of) return;
    if (ev.target === fg) fg.dataset.set = "1";
    else if (ev.target === of) of.dataset.set = "1";
    else if (ev.target === on) on.dataset.set = "1";
    else if (ev.target === bg) { if (!fg.dataset.set) fg.value = chipFg(bg.value); if (!on.dataset.set) on.value = bg.value; }
    if (!of.dataset.set) of.value = chipFg(on.value);
  });
  root.addEventListener("change", async (ev) => {
    if (ev.target.dataset?.sm === "parent") {
      const cur = shelfCurrent();
      if (series?.id && cur.wid && cur.sid === series.id) { try { await req("/cca_shelf/work_meta", { sid: series.id, id: cur.wid, meta: { parent: ev.target.value } }); await loadSeries(series.id); say(T("つながりを変えました。")); } catch (e) { fail(e); await loadSeries(series.id); } }
      else pend = { ...(pend || {}), parent: ev.target.value, tags: wTags };
      return;
    }
  });

  loadList().catch(fail);
  return { refresh: () => loadList().catch(fail),
    openById: async (sid, wid) => {
      await loadList();
      await loadSeries(sid);
      const gate = await gateOpen(wid);
      if (!gate) return;
      if (gate === "save") { const r = await (mine.sid && mine.wid ? saveWork({ sid: mine.sid, wid: mine.wid }) : saveAndSay()); if (!r) return; }
      await openWork(wid);
    },
    adopt: () => { const c = shelfCurrent(); mine = { sid: c.sid, wid: c.wid }; baseSig = sigOf(host.collect()); },
    saveCurrent: async () => { if (shelfCurrent().sid) return saveWork(); return null; },
    saveHere: async (quiet) => { if (working) { say(T("処理中です。終わるまでお待ちください。")); return null; } working = true; try { return await saveAndSay(quiet); } catch (e) { fail(e); return null; } finally { working = false; } } };
}

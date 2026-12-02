import { api } from "../../scripts/api.js";
import { T } from "./cca_i18n.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const CSS = `
#cca-firstrun{position:fixed;inset:0;z-index:1100;background:#000a;display:flex;align-items:center;justify-content:center;font:14px/1.6 system-ui,sans-serif;color:#e4e7eb}
#cca-firstrun .bx{background:#1a1e25;border:1px solid #303744;border-radius:10px;width:min(560px,calc(100vw - 32px));max-height:calc(100vh - 40px);overflow:auto;padding:16px 18px;box-sizing:border-box}
#cca-firstrun h3{margin:0 0 6px;font-size:17px}
#cca-firstrun .note{font-size:12px;color:#959eab;margin:0 0 4px}
#cca-firstrun .sec{border:1px solid var(--border,#303744);border-radius:10px;padding:10px 12px;margin:10px 0;background:var(--sec-a,#171b21)}
#cca-firstrun .prefs{display:grid;grid-template-columns:auto minmax(0,1fr);gap:8px 12px;align-items:center}
#cca-firstrun select{background:#12151a;color:#e4e7eb;border:1px solid #303744;border-radius:6px;padding:4px 8px;min-width:0;width:100%;box-sizing:border-box}
#cca-firstrun .row{display:flex;gap:8px;justify-content:flex-end;margin-top:12px}
#cca-firstrun button{background:#20252e;color:#e4e7eb;border:1px solid #3a4250;border-radius:6px;padding:6px 14px;cursor:pointer;font:inherit}
#cca-firstrun button.pri{background:#2b8f84;border-color:#3db4a6;color:#fff;font-weight:700}
`;

export async function firstRun(c) {
  const r = await api.fetchApi("/cca_generator/first_run", { cache: "no-store" });
  const info = await r.json();
  if (!r.ok || !info.show) return false;
  if (!document.getElementById("cca-firstrun-css")) {
    const st = document.createElement("style"); st.id = "cca-firstrun-css"; st.textContent = CSS; document.head.appendChild(st);
  }
  const ui = document.createElement("div");
  ui.id = "cca-firstrun";
  ui.setAttribute("role", "dialog");
  ui.setAttribute("aria-modal", "true");
  ui.addEventListener("keydown", (e) => e.stopPropagation());
  const opts = (list, cur) => list.map(([v, l]) => `<option value="${esc(v)}" ${v === cur ? "selected" : ""}>${esc(l)}</option>`).join("");
  const paint = () => {
    ui.innerHTML = `<div class="bx">
      <h3>${esc(T("初回設定"))} <small style="font-weight:400;color:#959eab">v${esc(info.version)}</small></h3>
      <div class="note">${esc(T("言語・レイアウト・テーマを選んでください。あとから「⚙ 設定」と、項目の並べ替えで変えられます。"))}</div>
      ${info.debug ? `<div class="note">${esc(T("デバッグモードです(debug ファイルがあります)。初回設定を毎回表示します。"))}</div>` : ""}
      <div class="sec"><div class="prefs">
        <span>🌐 ${esc(T("言語"))}</span><select data-fr="lang" data-no-i18n>${opts(c.langs(), c.lang())}</select>
        <span>${esc(T("レイアウト"))}</span><select data-fr="layout">${opts([["cca", "CCA"], ["forge", T("Forge風")], ["custom", T("カスタム")]], c.layout())}</select>
        <span>${esc(T("テーマカラー"))}</span><select data-fr="theme" data-no-i18n>${opts(c.themes(), c.theme())}</select>
      </div></div>
      <div class="row"><button class="pri" data-fr="ok">${esc(T("決定"))}</button></div></div>`;
    const q = (k) => ui.querySelector(`[data-fr="${k}"]`);
    q("lang").onchange = async (e) => {
      const sel = e.currentTarget; sel.disabled = true;
      let ask = null;
      try { ask = await c.setLang(sel.value); } catch (err) { c.notify?.(`${T("言語を切り替えられませんでした")}: ${err.message}`, "error", sel); }
      paint();
      if (typeof ask === "function") await ask();
    };
    q("layout").onchange = (e) => c.setLayout(e.currentTarget.value);
    q("theme").onchange = (e) => c.setTheme(e.currentTarget.value);
    q("ok").onclick = async (e) => {
      const b = e.currentTarget; b.disabled = true;
      try {
        const s = await api.fetchApi("/cca_generator/first_run", { method: "POST", body: "{}" });
        if (!s.ok) throw new Error((await s.json().catch(() => ({}))).error || `${s.status}`);
        ui.remove();
      } catch (err) { b.disabled = false; c.notify?.(`${T("保存できませんでした")}: ${err.message}`, "error", b); }
    };
  };
  paint();
  document.body.appendChild(ui);
  return true;
}

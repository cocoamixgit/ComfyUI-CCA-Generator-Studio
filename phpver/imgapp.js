import { startTheme } from "./ui/web/cca_theme.js";
import { T } from "./ui/web/cca_i18n.js";
import { openImageEditorHere } from "./imgctx.js";

// messages: the same box as the text editor page
const st = document.createElement("style");
st.textContent = `
#ed-toast{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:100002;display:flex;flex-direction:column;gap:6px;max-width:min(420px,calc(100vw - 16px))}
#ed-toast:empty{display:none}
#ed-toast .ed-msg{background:var(--card,#1f2a33);color:var(--text,#fff);border:1px solid var(--border,#3a4250);border-radius:8px;padding:8px 12px;box-shadow:0 4px 14px rgba(0,0,0,.35);font:14px/1.5 system-ui,sans-serif}
#ed-toast .ed-msg.err{border-color:var(--err,#e2625f)}
`;
document.head.appendChild(st);
function toast(msg, kind) {
  let box = document.getElementById("ed-toast");
  if (!box) { box = document.createElement("div"); box.id = "ed-toast"; document.body.appendChild(box); }
  const t = document.createElement("div");
  t.className = `ed-msg${kind === "error" ? " err" : ""}`;
  t.textContent = msg;
  box.appendChild(t);
  setTimeout(() => t.remove(), kind === "error" ? 9000 : 4000);
}
window.ccaOnAuthLost = () => toast(T("ログインの期限が切れたため、保存できませんでした。開いている内容は消えていません。「ログインし直す」で新しいタブにログイン画面を開き、ログインしたらこのタブに戻って、もう一度保存してください。"), "error");

await startTheme();
await openImageEditorHere({ notify: (m, k) => toast(String(m), k) });
// closing the editor goes back to the menu
const ed = document.getElementById("cca-imged");
const cl = ed?.querySelector('[data-c="close"]');
if (cl) { const label = () => { cl.textContent = T(ed.classList.contains("mob") ? "メニューに戻る" : "閉じる"); }; label(); new MutationObserver(label).observe(ed, { attributes: true, attributeFilter: ["class"] }); }
if (ed) new MutationObserver(() => { if (!ed.classList.contains("open")) location.href = "./"; }).observe(ed, { attributes: true, attributeFilter: ["class"] });

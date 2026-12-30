<?php
declare(strict_types=1);
require __DIR__ . '/lib/boot.php';

$u = require_login();
if (!empty($u['guest'])) {
    header('Location: ' . base_path());
    exit;
}
$app = cfg('app_name', 'CCA Generator');

if (cfg('storage') !== 'local' && empty($u['folder_id'])) {
    header('Location: folder.php');
    exit;
}
$head = '<meta name="cca-token" content="' . h(csrf_token()) . '"><style>'
    . '#cca-site .lib{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px;margin-top:8px}'
    . '#cca-site .lib .it{border:1px solid #303744;border-radius:8px;padding:6px;display:flex;flex-direction:column;gap:6px;min-width:0}'
    . '#cca-site .lib img{width:100%;height:130px;object-fit:contain;background:repeating-conic-gradient(#c9c9c9 0% 25%,#ffffff 0% 50%) 0 0/12px 12px;border-radius:4px}'
    . '#cca-site .lib video{width:100%;height:130px;object-fit:contain;background:#8883;border-radius:4px}#cca-site .lib audio{width:100%}'
    . '#cca-site .lib .nm{overflow-wrap:anywhere;font-size:13px}'
    . '#cca-site .lib .row{gap:4px}#cca-site .lib button{padding:4px 8px;font-size:13px}'
    . '</style>';
echo page_head($app, $head);
?>
<div class="row"><h3>ライブラリ</h3><span style="flex:1"></span><button type="button" onclick="location.href='./'">メニュー</button></div>
<div class="sec">
  <h4>作成した画像</h4>
  <div class="note">画像編集で保存した画像です(<span data-k="folder"></span>)。</div>
  <div class="lib" data-k="output"></div>
</div>
<div class="sec">
  <h4>アップロードした画像・動画・音声</h4>
  <div class="note">画像編集・文章編集・動画編集で、端末から読み込んだファイルです。ここで消すまで残ります。</div>
  <div class="lib" data-k="input"></div>
</div>
<div class="msg" data-k="msg" hidden></div>
<script type="module">
import { api } from "./scripts/api.js";
import { T, confirm, prompt } from "./ui/web/cca_i18n.js";
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const say = (t, err) => { const m = $('[data-k="msg"]'); m.hidden = !t; m.textContent = t || ""; m.classList.toggle("err", !!err); };
async function call(route, body) {
  const r = await api.fetchApi(route, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(j.error || `${r.status}`);
  return j;
}
// the list shows small thumbnails (made on the server), so that it does not download every image at full size
const thumb = (it) => api.apiURL(`/view?${new URLSearchParams({ filename: it.name, subfolder: "", type: it.type, thumb: "1" })}`);
const full = (it) => api.apiURL(`/view?${new URLSearchParams({ filename: it.name, subfolder: "", type: it.type })}`);
const show = (it) => /\.(mp4|m4v|mov|webm|mkv)$/i.test(it.name) ? `<video controls playsinline preload="metadata" src="${esc(full(it))}#t=0.1"></video>`
  : /\.(mp3|wav|m4a|aac|ogg|oga|opus|flac)$/i.test(it.name) ? `<audio controls preload="none" src="${esc(full(it))}"></audio>` : `<img loading="lazy" src="${esc(thumb(it))}" alt="">`;
async function load() {
  try {
    const j = await call("/cca_editor/library");
    $('[data-k="folder"]').textContent = j.folder || "";
    for (const type of ["output", "input"]) {
      const list = j.items.filter((x) => x.type === type);
      $(`[data-k="${type}"]`).innerHTML = list.length ? list.map((it) => `<div class="it" data-n="${esc(it.name)}" data-t="${type}">${show(it)}<div class="nm">${esc(it.name)}</div>
        <div class="row"><button type="button" data-a="ren">${esc(T("名前を変える"))}</button><button type="button" data-a="del">${esc(T("削除"))}</button></div></div>`).join("")
        : `<div class="note">${esc(T(type === "input" ? "まだありません。" : "画像はありません。"))}</div>`;
    }
  } catch (e) { say(e.message, true); }
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest("button[data-a]"), it = b?.closest(".it");
  if (!it) return;
  const name = it.dataset.n, type = it.dataset.t;
  try {
    if (b.dataset.a === "ren") {
      const to = ((await prompt("新しい名前", name)) || "").trim();
      if (!to || to === name) return;
      await call("/cca_editor/library/rename", { type, name, to });
      say(T("名前を変えました。"));
    } else {
      if (!(await confirm(T(type === "output" ? "「{0}」を削除しますか?(Google ドライブではゴミ箱に入ります)" : "「{0}」を削除しますか?", name)))) return;
      await call("/cca_editor/library/delete", { type, name });
      say(T("削除しました。"));
    }
    await load();
  } catch (er) { say(er.message, true); }
});
load();
</script>
<?= page_foot() ?>

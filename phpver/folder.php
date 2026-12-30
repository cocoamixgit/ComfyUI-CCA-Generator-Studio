<?php
declare(strict_types=1);
require __DIR__ . '/lib/boot.php';

$u = require_login();
if (!empty($u['guest'])) {
    header('Location: ' . base_path());
    exit;
}
$app = cfg('app_name', 'CCA Generator');
header('Content-Type: text/html; charset=utf-8');
// same tree look as CCA Generator's shelf (web/cca_shelf.js)
$tree = <<<'CSS'
<style>
#cca-site .cca-tv,#cca-site .cca-tv ul{list-style:none;margin:0;padding:0}
#cca-site .cca-tv{font-size:13px;border:1px solid var(--border,#3a4250);border-radius:6px;padding:4px;margin:6px 0 4px;max-height:50vh;overflow:auto}
#cca-site .cca-tr{display:flex;align-items:center;height:24px;min-width:0;padding:0 4px 0 0;border-radius:4px}
#cca-site .cca-tr:hover{background:color-mix(in srgb,var(--accent,#3db4a6) 12%,transparent)}
#cca-site .cca-tv.cca-tv .cca-tr.cca-tr>button{height:24px!important;min-height:24px!important;width:auto!important;flex:1 1 0!important;margin:0!important;padding:0 6px!important;font-size:13px!important;line-height:24px!important;font-weight:400!important;text-align:left!important;justify-content:flex-start!important;white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important;background:none!important;background-image:none!important;border:0!important;border-radius:0!important;box-shadow:none!important;text-shadow:none!important;color:var(--text,inherit)!important}
#cca-site .cca-path{display:flex;flex-wrap:wrap;gap:4px;align-items:center}
#cca-site .cca-empty{padding:6px 8px;color:#959eab}
</style>
CSS;
echo page_head('保存先フォルダ - ' . $app, $tree);
?>
<meta name="cca-token" content="<?= h(csrf_token()) ?>">
<div class="row"><h3>保存先フォルダ</h3><span style="flex:1"></span><?php if (!empty($u['folder_id'])): ?><button type="button" onclick="location.href='./'">メニューに戻る</button><?php endif; ?></div>
<div class="sec">
  <h4>現在のフォルダ</h4>
  <div><?= h(($u['folder_name'] ?? '') ?: '(未選択)') ?></div>
</div>
<div class="sec">
  <h4>フォルダの選択</h4>
  <div class="note" style="margin-top:0">フォルダを開いて「このフォルダを使う」を押します。文章は中の novel フォルダ、画像は image フォルダに保存します(ない場合は作成します)。</div>
  <div class="cca-path" id="path" style="margin-top:8px"></div>
  <ul class="cca-tv" id="list" role="tree"><li class="cca-empty">読み込み中…</li></ul>
  <div class="row"><button class="pri" id="use" type="button">このフォルダを使う</button><button id="mk" type="button">新しいフォルダを作る</button></div>
  <div class="msg err" id="err" hidden></div>
</div>
<script type="module">
import { api } from "./scripts/api.js";
import { T } from "./ui/web/cca_i18n.js";
import { askText } from "./ui/web/cca_shapes.js";
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
let cur = { id: "root", name: "マイドライブ" }, trail = [];
const fail = (m) => { $("#err").textContent = m; $("#err").hidden = !m; };
async function open(f, keepTrail) {
  fail("");
  $("#list").innerHTML = '<li class="cca-empty">読み込み中…</li>';
  const j = await (await api.fetchApi(`/cca_editor/folders?id=${encodeURIComponent(f.id)}`)).json();
  if (!j.ok) { fail(j.error); $("#list").innerHTML = ""; return; }
  cur = { id: j.folder.id, name: j.folder.name };
  if (!keepTrail) trail.push(cur);
  $("#path").innerHTML = trail.map((t, i) => `<button type="button" data-i="${i}">${esc(i ? t.name : "マイドライブ")}</button>`).join(" / ");
  $("#list").innerHTML = j.folders.length
    ? j.folders.map((x) => `<li role="treeitem"><div class="cca-tr"><button type="button" data-id="${esc(x.id)}" data-name="${esc(x.name)}">📁 ${esc(x.name)}</button></div></li>`).join("")
    : '<li class="cca-empty">この中にフォルダはありません。</li>';
}
$("#list").onclick = (e) => { const b = e.target.closest("button[data-id]"); if (b) open({ id: b.dataset.id, name: b.dataset.name }); };
$("#path").onclick = (e) => { const b = e.target.closest("button[data-i]"); if (!b) return; trail = trail.slice(0, +b.dataset.i + 1); open(trail[trail.length - 1], true); };
$("#use").onclick = async () => {
  $("#use").disabled = true;
  const j = await (await api.fetchApi("/cca_editor/set_folder", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: cur.id }) })).json();
  if (!j.ok) { $("#use").disabled = false; fail(j.error); return; }
  location.href = "./";
};
$("#mk").onclick = async () => {
  const name = (await askText(T("新しいフォルダの名前を入れてください。"), "", { T }))?.trim();
  if (!name) return;
  $("#mk").disabled = true;
  try {
    const j = await (await api.fetchApi("/cca_editor/mkdir", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ parent: cur.id, name }) })).json();
    if (!j.ok) { fail(j.error); return; }
    await open({ id: j.id, name: j.name });
  } finally { $("#mk").disabled = false; }
};
open(cur);
</script>
<?= page_foot() ?>

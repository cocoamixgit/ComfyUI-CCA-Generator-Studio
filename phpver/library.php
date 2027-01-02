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
echo page_head($app, '<meta name="cca-token" content="' . h(csrf_token()) . '"><style>#cca-site .bx{width:min(1200px,100%)}</style>');
?>
<div class="row"><h3>ライブラリ</h3><span style="flex:1"></span><button type="button" onclick="location.href='./'">メニュー</button></div>
<div class="sec">
  <div class="note" style="margin:0 0 8px">編集画面で保存したファイル(<span data-k="folder"></span>)と、端末から読み込んだファイルです。ここで消すまで残ります。</div>
  <div data-k="list"></div>
</div>
<div class="msg" data-k="msg" hidden></div>
<script type="module">
import { api } from "./scripts/api.js";
import { libraryView } from "./scripts/library.js";
import { T, ready, confirm, prompt } from "./ui/web/cca_i18n.js";
const $ = (s) => document.querySelector(s);
const say = (t, err) => { const m = $('[data-k="msg"]'); m.hidden = !t; m.textContent = t || ""; m.classList.toggle("err", !!err); };
async function call(route, body) {
  const r = await api.fetchApi(route, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(j.error || `${r.status}`);
}
await ready;
const view = libraryView($('[data-k="list"]'), {
  root: "#cca-site",
  actions: [["ren", "名前を変える"], ["del", "削除"]],
  load: async () => { const L = await api.library.list(); $('[data-k="folder"]').textContent = L.folder; return L; },
  onAction: async (k, { name, type }) => {
    try {
      if (k === "ren") {
        const to = ((await prompt("新しい名前", name)) || "").trim();
        if (!to || to === name) return;
        await call("/cca_editor/library/rename", { type, name, to });
        say(T("名前を変えました。"));
      } else {
        if (!(await confirm(T(type === "output" ? "「{0}」を削除しますか?(Google ドライブではゴミ箱に入ります)" : "「{0}」を削除しますか?", name)))) return;
        await call("/cca_editor/library/delete", { type, name });
        say(T("削除しました。"));
      }
      await view.reload();
    } catch (er) { say(er.message, true); }
  },
});
view.reload();
</script>
<?= page_foot() ?>

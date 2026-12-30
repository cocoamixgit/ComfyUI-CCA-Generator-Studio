<?php
declare(strict_types=1);
require __DIR__ . '/lib/boot.php';

$u = require_login();
if (($u['role'] ?? '') !== 'admin') {
    http_response_code(403);
    header('Content-Type: text/html; charset=utf-8');
    echo page_head('403 - ' . cfg('app_name', 'CCA Generator'))
        . '<div class="row"><h3>ユーザー管理</h3></div><div class="msg err">このページは管理者のみ利用できます。</div>'
        . '<div class="row" style="margin-top:10px"><button type="button" onclick="location.href=\'./\'">メニューに戻る</button></div>' . page_foot();
    exit;
}
$msg = '';
$err = '';
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') {
    if (!hash_equals(csrf_token(), (string)($_POST['t'] ?? ''))) {
        $err = '画面を読み込み直してから、もう一度操作してください。';
    } else {
        try {
            $email = strtolower(trim((string)($_POST['email'] ?? '')));
            if (($_POST['act'] ?? '') === 'add') {
                if (user_load($email)) {
                    throw new RuntimeException('このメールアドレスは登録済みです。');
                }
                $role = ($_POST['role'] ?? '') === 'admin' ? 'admin' : 'user';
                user_save(['email' => $email, 'role' => $role, 'created' => time()]);
                $msg = 'ユーザーを登録しました。';
            } elseif (($_POST['act'] ?? '') === 'del') {
                if ($email === strtolower($u['email'])) {
                    throw new RuntimeException('自分自身は削除できません。');
                }
                $f = user_file($email);
                if (is_file($f)) {
                    unlink($f);
                }
                $msg = 'ユーザーの登録を削除しました。';
            }
        } catch (Throwable $e) {
            $err = $e->getMessage();
        }
    }
}
$t = h(csrf_token());
header('Content-Type: text/html; charset=utf-8');
echo page_head('ユーザー管理 - ' . cfg('app_name', 'CCA Generator'));
?>
<div class="row"><h3>ユーザー管理</h3><span style="flex:1"></span><button type="button" onclick="location.href='./'">メニューに戻る</button></div>
<?php if ($msg): ?><div class="msg"><?= h($msg) ?></div><?php endif; ?>
<?php if ($err): ?><div class="msg err"><?= h($err) ?></div><?php endif; ?>
<div class="sec">
  <h4>ユーザーの追加</h4>
  <form method="post" class="row" style="display:flex">
    <input type="hidden" name="t" value="<?= $t ?>"><input type="hidden" name="act" value="add">
    <input type="email" name="email" required placeholder="name@example.com" style="flex:1;min-width:220px">
    <select name="role"><option value="user">一般</option><option value="admin">管理者</option></select>
    <button class="pri" type="submit">追加</button>
  </form>
  <div class="note">Google アカウントのメールアドレスを登録します。OAuth 同意画面が「テスト中」の場合は、Google Cloud のテストユーザーにも同じアドレスを追加してください。</div>
</div>
<div class="sec">
  <h4>登録済みのユーザー</h4>
  <table>
    <tr><th>メールアドレス</th><th>権限</th><th>最終ログイン</th><th></th></tr>
    <?php foreach (users_all() as $x): ?>
    <tr>
      <td><span data-no-i18n><?= h($x['email']) ?></span><?= !empty($x['name']) ? '<div class="note" style="margin:0" data-no-i18n>' . h($x['name']) . '</div>' : '' ?></td>
      <td><span class="lb">権限</span><?= ($x['role'] ?? '') === 'admin' ? '管理者' : '一般' ?></td>
      <td class="note"><span class="lb">最終ログイン</span><?= !empty($x['last_login']) ? h(date('Y-m-d H:i', (int)$x['last_login'])) : '-' ?></td>
      <td style="text-align:right"><?php if (strtolower($x['email']) !== strtolower($u['email'])): ?>
        <form method="post" data-q="このユーザーの登録を削除しますか?"><input type="hidden" name="t" value="<?= $t ?>"><input type="hidden" name="act" value="del"><input type="hidden" name="email" value="<?= h($x['email']) ?>"><button type="submit">削除</button></form>
      <?php endif; ?></td>
    </tr>
    <?php endforeach; ?>
  </table>
</div>
<script type="module">
// 削除の確認は、ブラウザのダイアログではなく画面の中のダイアログで出す(ブラウザで「ダイアログを表示しない」にされても使えるように)
import { ready, confirm } from "./ui/web/cca_i18n.js";
await ready;
document.querySelectorAll("form[data-q]").forEach((f) => {
  f.addEventListener("submit", async (e) => {
    if (f.dataset.ok) return;
    e.preventDefault();
    if (await confirm(f.dataset.q)) { f.dataset.ok = "1"; f.requestSubmit ? f.requestSubmit() : f.submit(); }
  });
});
</script>
<?= page_foot() ?>

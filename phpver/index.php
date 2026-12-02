<?php
declare(strict_types=1);
require __DIR__ . '/lib/boot.php';

start_session();
$u = current_user();
$app = cfg('app_name', 'CCA Generator');
header('Content-Type: text/html; charset=utf-8');

if (!$u) {
    $err = $_SESSION['login_error'] ?? '';
    unset($_SESSION['login_error']);
    echo page_head($app);
    ?>
    <img class="logo" src="img/logo.png" alt="<?= h($app) ?>" onerror="this.remove()">
    <div class="row"><h3><?= h($app) ?></h3></div>
    <?php if ($err !== ''): ?><div class="msg err"><?= h($err) ?></div><?php endif; ?>
    <div class="sec">
      <h4>ログイン</h4>
      <form method="get" action="oauth/oauth.php"><input type="hidden" name="start" value="1"><button class="pri" type="submit">Google でログイン</button></form>
    </div>
    <div class="note"><a href="privacy.php">プライバシーポリシー</a> · <a href="terms.php">利用規約</a></div>
    <?php
    echo page_foot();
    exit;
}

if (cfg('storage') !== 'local' && empty($u['folder_id'])) {
    header('Location: folder.php');
    exit;
}
$admin = ($u['role'] ?? '') === 'admin';
$t = h(csrf_token());
echo page_head($app);
?>
<img class="logo" src="img/logo.png" alt="<?= h($app) ?>" onerror="this.remove()">
<div class="row"><h3><?= h($app) ?></h3><span style="flex:1"></span><span class="note" style="margin:0"><?= h(($u['name'] ?? '') ?: $u['email']) ?></span>
  <form method="post" action="logout.php"><input type="hidden" name="t" value="<?= $t ?>"><button type="submit">ログアウト</button></form></div>
<div class="sec">
  <h4>メニュー</h4>
  <div class="row">
    <button class="pri" type="button" onclick="location.href='text.php'">📝 文章修正</button>
  </div>
</div>
<?php if (cfg('storage') !== 'local' || $admin): ?>
<div class="sec">
  <h4>設定</h4>
  <div class="row">
    <?php if (cfg('storage') !== 'local'): ?><button type="button" onclick="location.href='folder.php'">📁 保存先フォルダ</button><span class="note" style="margin:0"><?= h(($u['folder_name'] ?? '') ?: '(未選択)') ?></span><?php endif; ?>
    <?php if ($admin): ?><button type="button" onclick="location.href='admin.php'">👥 ユーザー管理</button><?php endif; ?>
  </div>
</div>
<?php endif; ?>
<div class="note"><a href="privacy.php">プライバシーポリシー</a> · <a href="terms.php">利用規約</a></div>
<?= page_foot() ?>

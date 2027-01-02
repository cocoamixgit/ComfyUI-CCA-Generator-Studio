<?php
declare(strict_types=1);
require __DIR__ . '/lib/boot.php';

start_session();
$u = current_user();
$app = cfg('app_name', 'CCA Generator');
header('Content-Type: text/html; charset=utf-8');

// first visit: choose the language (the link at the bottom opens this again)
$lang = $u ? (string)($u['lang'] ?? 'auto') : (string)($_SESSION['guest_lang'] ?? 'auto');
if (!in_array($lang, ['ja', 'en'], true) || isset($_GET['lang'])) {
    echo page_head($app);
    ?>
    <img class="logo" src="img/logo.png" alt="<?= h($app) ?>" onerror="this.remove()">
    <div class="row"><h3><?= h($app) ?></h3></div>
    <form method="post" action="lang.php" class="sec langs" data-no-i18n>
      <h4>言語を選んでください / Choose your language</h4>
      <input type="hidden" name="t" value="<?= h(csrf_token()) ?>">
      <button type="submit" name="lang" value="ja">日本語</button>
      <button type="submit" name="lang" value="en">English</button>
    </form>
    <?php
    echo page_foot();
    exit;
}
$langLink = '<a href="?lang" data-no-i18n>言語 / Language</a>';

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
      <form method="post" action="guest.php"><button type="submit">ゲストで使う</button></form>
      <div class="note">ゲストの一時保存は、お使いのブラウザに残ります。ブラウザのデータを消すと、一時保存も無くなります。</div>
      <div class="note">ゲストで使う場合は、画像編集で開いた画像は、サーバーにアップロードされません。画像の処理は、すべてお使いのブラウザの中(ローカル)で行います。</div><div class="note">※文章編集では編集処理で必要なため一時的にサーバーに送りますが、保存はしません。</div>
    </div>
    <div class="note"><a href="privacy.php">プライバシーポリシー</a> · <a href="terms.php">利用規約</a> · <?= $langLink ?></div>
    <?php
    echo page_foot();
    exit;
}

$guest = !empty($u['guest']);
if (!$guest && cfg('storage') !== 'local' && empty($u['folder_id'])) {
    header('Location: folder.php');
    exit;
}
$admin = ($u['role'] ?? '') === 'admin';
$t = h(csrf_token());
echo page_head($app);
?>
<img class="logo" src="img/logo.png" alt="<?= h($app) ?>" onerror="this.remove()">
<div class="row"><h3><?= h($app) ?></h3><span style="flex:1"></span><span class="note" style="margin:0"><?= h(($u['name'] ?? '') ?: $u['email']) ?></span>
  <?php if (!guest_only()): ?><form method="post" action="logout.php"><input type="hidden" name="t" value="<?= $t ?>"><button type="submit"><?= $guest ? 'ゲストを終了' : 'ログアウト' ?></button></form><?php endif; ?></div>
<?php if ($guest): ?><p class="lead"><?= guest_only() ? 'ゲストモードのみの公開です。※ゲストの一時保存は、お使いのブラウザに残ります。ブラウザのデータを消すと、一時保存も無くなります。' : '※ゲストの一時保存は、お使いのブラウザに残ります。ブラウザのデータを消すと、一時保存も無くなります。' ?></p><?php endif; ?>
<div class="sec">
  <h4>メニュー</h4>
  <div class="mi">
    <button type="button" onclick="location.href='text.php'">📝 文章編集</button>
    <p>小説などの文章を書いて、本の形のプレビューを見ながら整えます。</p>
    <?php if ($guest): ?><p>※編集処理で必要なため一時的にサーバーに送りますが、保存はしません。</p><?php endif; ?>
  </div>
  <div class="mi">
    <button type="button" onclick="location.href='image.php'">🖼 画像編集</button>
    <p>画像の切り抜き・文字入れ・色の補正・レイヤーの合成などができます。</p>
    <?php if ($guest): ?><p>※開いた画像は、サーバーにアップロードされません。画像の処理は、すべてお使いのブラウザの中(ローカル)で行います。</p><?php endif; ?>
  </div>
  <div class="mi">
    <button type="button" onclick="location.href='video.php'">🎬 動画編集</button>
    <p>動画の切り取り・つなぎ合わせ・文字や画像の追加・モザイクなどをして、MP4 や GIF に書き出せます。</p>
    <p>※開いた動画は、サーバーにアップロードされません。編集も書き出しも、すべてお使いのブラウザの中(ローカル)で行います。</p>
    <p>※書き出しは、iPhone・iPad は iOS 26 以降、Android は Chrome で使えます。</p>
  </div>
  <?php if (!$guest): ?><div class="mi">
    <button type="button" onclick="location.href='library.php'">🗂 ライブラリを開く</button>
    <p>アップロードした画像と、画像編集で保存した画像を一覧で見て、名前の変更や削除ができます。</p>
  </div><?php endif; ?>
</div>
<?php if (!$guest && (cfg('storage') !== 'local' || $admin)): ?>
<div class="sec">
  <h4>設定</h4>
  <div class="row">
    <?php if (cfg('storage') !== 'local'): ?><button type="button" onclick="location.href='folder.php'">📁 保存先フォルダ</button><span class="note" style="margin:0"><?= h(($u['folder_name'] ?? '') ?: '(未選択)') ?></span><?php endif; ?>
    <?php if ($admin): ?><button type="button" onclick="location.href='admin.php'">👥 ユーザー管理</button><?php endif; ?>
  </div>
</div>
<?php endif; ?>
<div class="note"><?php if (!guest_only()): ?><a href="privacy.php">プライバシーポリシー</a> · <?php endif; ?><a href="terms.php">利用規約</a> · <?= $langLink ?></div>
<?= page_foot() ?>

<?php
declare(strict_types=1);
require __DIR__ . '/lib/boot.php';

$u = require_login();
$app = cfg('app_name', 'CCA Generator');

if (empty($u['guest']) && cfg('storage') !== 'local' && empty($u['folder_id'])) {
    header('Location: folder.php');
    exit;
}

$me = ['email' => $u['email'], 'name' => $u['name'] ?? '', 'admin' => ($u['role'] ?? '') === 'admin', 'drive' => cfg('storage') !== 'local',
    'folder' => cfg('storage') === 'local' ? '' : (string)($u['folder_name'] ?? '')];
header('Content-Type: text/html; charset=utf-8');
?><!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="cca-token" content="<?= h(csrf_token()) ?>">
<?php if (!empty($u['guest'])): ?><meta name="cca-guest" content="1"><?php endif; ?>
<title><?= h($app) ?></title>
<?= favicon_tags() ?>
<?= js_map() ?>
<style>html,body{margin:0;background:#12151a;color:#e4e7eb}#cca-ms{display:flex !important}</style>
<script type="application/json" id="cca-me"><?= json_encode($me, JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP) ?></script>
</head>
<body>
<script type="module" src="<?= js_src('app.js') ?>"></script>
</body>
</html>

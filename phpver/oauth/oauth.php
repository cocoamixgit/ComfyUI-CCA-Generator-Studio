<?php
declare(strict_types=1);
require __DIR__ . '/../lib/boot.php';
require __DIR__ . '/../lib/google.php';

start_session();
$base = base_path();

function fail(string $msg): void
{
    $_SESSION['login_error'] = $msg;
    header('Location: ' . base_path());
    exit;
}

// start: send the user to Google
if (isset($_GET['start'])) {
    if (!cfg('google_client_id') || !cfg('google_client_secret')) {
        fail('設定ファイル(sc/config.php)に、Google のクライアント ID とクライアント シークレットを書いてください。');
    }
    $state = bin2hex(random_bytes(16));
    $_SESSION['oauth_state'] = $state;
    $consent = ($_GET['start'] ?? '') === 'consent';
    header('Location: ' . g_auth_url($state, $consent));
    exit;
}

// callback from Google
$state = (string)($_GET['state'] ?? '');
if ($state === '' || !hash_equals((string)($_SESSION['oauth_state'] ?? ''), $state)) {
    fail('ログインをやり直してください(確認用の情報が一致しませんでした)。');
}
unset($_SESSION['oauth_state']);
if (!empty($_GET['error'])) {
    fail('Google でのログインが取り消されました。');
}
try {
    $tok = g_exchange((string)($_GET['code'] ?? ''));
    $c = g_id_claims($tok['id_token']);
} catch (Throwable $e) {
    fail($e->getMessage());
}
$email = strtolower($c['email']);
$u = user_load($email);
if (!$u && $email === strtolower(trim((string)cfg('admin_email', '')))) {
    $u = ['email' => $email, 'role' => 'admin', 'created' => time()];
}
if (!$u) {
    fail('このアカウントは登録されていません。管理者に登録を依頼してください。');
}
$u['name'] = (string)($c['name'] ?? ($u['name'] ?? ''));
$u['sub'] = (string)$c['sub'];
$u['last_login'] = time();
if (!empty($tok['refresh_token'])) {
    $u['refresh_token'] = $tok['refresh_token'];
}
$scopes = explode(' ', (string)($tok['scope'] ?? ''));
if (empty($u['refresh_token']) || !in_array('https://www.googleapis.com/auth/drive', $scopes, true)) {
    if (($_SESSION['consent_tried'] ?? 0) < 1) {
        user_save($u);
        $_SESSION['consent_tried'] = 1;
        header('Location: ' . $base . 'oauth/oauth.php?start=consent');
        exit;
    }
    unset($_SESSION['consent_tried']);
    fail('Google ドライブを使う許可がありません。ログインのときに、Google ドライブへのアクセスを許可してください。');
}
unset($_SESSION['consent_tried']);
user_save($u);
session_regenerate_id(true);
$_SESSION['email'] = $email;
g_token_save($u, $tok['access_token'], (int)($tok['expires_in'] ?? 3000));
header('Location: ' . $base . (empty($u['folder_id']) && cfg('storage') !== 'local' ? 'folder.php' : ''));

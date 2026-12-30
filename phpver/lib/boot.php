<?php
declare(strict_types=1);

const SC_DIR = __DIR__ . '/../sc';

function cfg(string $k, $d = null)
{
    static $c = null;
    if ($c === null) {
        $c = is_file(SC_DIR . '/config.php') ? (require SC_DIR . '/config.php') : [];
    }
    return $c[$k] ?? $d;
}

function is_https(): bool
{
    return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
}

function start_session(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }
    // sign-in is kept for 30 days in this site's own session folder (the server's default deletes idle sessions after about 24 minutes)
    $keep = 30 * 86400;
    $dir = SC_DIR . '/sessions';
    if (!is_dir($dir)) {
        @mkdir($dir, 0700, true);
    }
    if (is_dir($dir) && is_writable($dir)) {
        session_save_path($dir);
    }
    ini_set('session.gc_maxlifetime', (string)$keep);
    session_name('ccaed');
    session_set_cookie_params(['lifetime' => $keep, 'path' => base_path(), 'secure' => is_https(), 'httponly' => true, 'samesite' => 'Lax']);
    ini_set('session.use_strict_mode', '1');
    session_start();
}

function base_path(): string
{
    $s = str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/'));
    $root = realpath(__DIR__ . '/..');
    $here = realpath(dirname($_SERVER['SCRIPT_FILENAME'] ?? __FILE__));
    if ($root && $here && $here !== $root && strpos($here, $root) === 0) {
        $depth = substr_count(substr($here, strlen($root)), DIRECTORY_SEPARATOR);
        for ($i = 0; $i < $depth; $i++) {
            $s = dirname($s);
        }
    }
    return rtrim($s, '/') . '/';
}

function h($s): string
{
    return htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8');
}

function csrf_token(): string
{
    start_session();
    if (empty($_SESSION['csrf'])) {
        $_SESSION['csrf'] = bin2hex(random_bytes(16));
    }
    return $_SESSION['csrf'];
}

function json_out($data, int $code = 200): void
{
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

// ---- users: sc/<email>.user (JSON)
function user_file(string $email): string
{
    $e = strtolower(trim($email));
    if (!preg_match('/^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/', $e)) {
        throw new InvalidArgumentException('メールアドレスが正しくありません');
    }
    return SC_DIR . '/' . $e . '.user';
}

function user_load(string $email): ?array
{
    try {
        $p = user_file($email);
    } catch (InvalidArgumentException $e) {
        return null;
    }
    if (!is_file($p)) {
        return null;
    }
    $d = json_decode((string)file_get_contents($p), true);
    return is_array($d) ? $d : null;
}

function user_save(array $u): void
{
    $p = user_file($u['email']);
    $tmp = $p . '.tmp';
    file_put_contents($tmp, json_encode($u, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT), LOCK_EX);
    rename($tmp, $p);
    @chmod($p, 0600);
}

function users_all(): array
{
    $out = [];
    foreach (glob(SC_DIR . '/*.user') ?: [] as $f) {
        $d = json_decode((string)file_get_contents($f), true);
        if (is_array($d) && !empty($d['email'])) {
            $out[] = $d;
        }
    }
    usort($out, fn($a, $b) => strcmp($a['email'], $b['email']));
    return $out;
}

// without a Google client ID the site is published in guest mode only
function guest_only(): bool
{
    return trim((string)cfg('google_client_id', '')) === '';
}

function current_user(): ?array
{
    start_session();
    $e = guest_only() ? '' : ($_SESSION['email'] ?? '');
    if ($e) {
        return user_load($e);
    }
    if (guest_only() || !empty($_SESSION['guest'])) {
        return ['email' => '', 'name' => 'ゲスト', 'role' => 'guest', 'guest' => true, 'lang' => $_SESSION['guest_lang'] ?? 'auto'];
    }
    return null;
}

function require_login(bool $api = false): array
{
    $u = current_user();
    if (!$u) {
        if ($api) {
            json_out(['ok' => false, 'error' => 'ログインしてください'], 401);
        }
        header('Location: ' . base_path());
        exit;
    }
    return $u;
}

// per-user data folder (settings, temporary saves)
function user_data_dir(array $u, string $sub = ''): string
{
    if (!empty($u['guest'])) {
        throw new RuntimeException('ゲストは保存できません。ダウンロードしてください。');
    }
    $d = SC_DIR . '/data/' . strtolower($u['email']) . ($sub !== '' ? '/' . $sub : '');
    if (!is_dir($d)) {
        mkdir($d, 0700, true);
    }
    return $d;
}

// タブのアイコン(全部の画面で使う)。画像を差し替えたら新しい方がすぐ出るよう、更新日時を付ける
// 画面のファイル(js)の住所に、更新した時刻を付ける。ブラウザーが前の版を覚えていても、入れ替えたら必ず新しい物を読む(iPad・iPhone で古い画面が残っていたため)
function js_src(string $f): string
{
    $p = dirname(__DIR__) . '/' . $f;
    return h($f . (is_file($p) ? '?v=' . (int)filemtime($p) : ''));
}

function js_map(): string
{
    $root = dirname(__DIR__);
    $m = [];
    foreach (['*.js', 'scripts/*.js', 'ui/web/*.js', 'ui/web/themes/*.js'] as $g) {
        foreach (glob($root . '/' . $g) ?: [] as $f) {
            $k = './' . substr($f, strlen($root) + 1);
            $m[$k] = $k . '?v=' . (int)filemtime($f);
        }
    }
    return '<script type="importmap">' . json_encode(['imports' => (object)$m], JSON_UNESCAPED_SLASHES | JSON_HEX_TAG) . '</script>';
}

function favicon_tags(): string
{
    $d = dirname(__DIR__) . '/img/';
    $t = '';
    foreach ([['favicon.ico', 'rel="icon" sizes="16x16 32x32 48x48"'], ['favicon-16.png', 'rel="icon" type="image/png" sizes="16x16"'], ['favicon-32.png', 'rel="icon" type="image/png" sizes="32x32"'], ['favicon-48.png', 'rel="icon" type="image/png" sizes="48x48"']] as [$f, $a]) {
        if (is_file($d . $f)) {
            $t .= '<link ' . $a . ' href="img/' . $f . '?v=' . (int)filemtime($d . $f) . '">';
        }
    }
    return $t;
}

// Shared page frame. Uses the same parts and CSS as CCA Generator's settings dialog,
// and CCA's theme engine (ui/web/cca_theme.js) colors it with the chosen theme.
function page_head(string $title, string $extraHead = ''): string
{
    $css = <<<'CSS'
html,body{margin:0;background:#12151a}
#cca-site{min-height:100vh;box-sizing:border-box;display:flex;align-items:flex-start;justify-content:center;padding:32px 16px;background:#000a;font:14px/1.6 system-ui,sans-serif;color:#e4e7eb}
#cca-site .bx{background:#1a1e25;border:1px solid #303744;border-radius:10px;width:min(860px,100%);box-sizing:border-box;padding:16px 18px}
#cca-site h3{margin:0 0 10px;font-size:17px}
#cca-site .row > h3{margin:0}
#cca-site .bx > .row:has(> h3){margin-bottom:10px;min-height:32px}
#cca-site .sec{border:1px solid var(--border,#303744);border-radius:10px;padding:10px 12px;margin:10px 0;background:var(--sec-a,#171b21)}
#cca-site .sec[data-alt="1"]{background:var(--sec-b,#232932)}
#cca-site .sec > h4:first-child{margin-top:0}
#cca-site h4{margin:14px 0 6px;font-size:14px;color:#cfd5dc}
#cca-site button{background:#20252e;color:#e4e7eb;border:1px solid #3a4250;border-radius:6px;padding:6px 12px;cursor:pointer;font:inherit}
#cca-site button.pri{background:#2b8f84;border-color:#3db4a6;color:#fff;font-weight:700}
#cca-site button:disabled{opacity:.5;cursor:default}
#cca-site [hidden]{display:none !important}
#cca-site .row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
#cca-site .note{color:#959eab;font-size:12px;margin-top:6px}
#cca-site .msg{margin-top:10px;padding:6px 10px;border-radius:6px;background:#13161b;white-space:pre-wrap}
#cca-site .msg.err{background:#3a1d1d;color:#ffb4b4}
#cca-site input,#cca-site select{background:#12151a;color:#e4e7eb;border:1px solid #303744;border-radius:6px;padding:4px 8px;font:inherit}
#cca-site form{margin:0;display:inline}
#cca-site a{color:#3db4a6}
#cca-site table{width:100%;border-collapse:collapse}
#cca-site td,#cca-site th{border-bottom:1px solid #303744;padding:6px 4px;text-align:left;vertical-align:middle}
#cca-site .logo{display:block;max-width:min(360px,80%);height:auto;margin:4px auto 12px}
#cca-site .legal p,#cca-site .legal li{line-height:1.8}
#cca-site .lb{display:none}
#cca-site .lead{margin:6px 0 0}
#cca-site .mi{padding:12px 0}
#cca-site .mi + .mi{border-top:1px solid var(--border,#303744)}
#cca-site .mi > button,#cca-site .langs button{display:block;width:100%;padding:12px 14px;font-size:16px;text-align:left}
#cca-site .langs button{text-align:center;margin-top:10px}
#cca-site form.langs{display:block}
#cca-site .mi p{margin:6px 2px 0}
@media (max-width:600px){
#cca-site{padding:0}
#cca-site .bx{border:0;border-radius:0;min-height:100vh;min-height:100dvh;padding:12px}
#cca-site table,#cca-site tbody{display:block}
#cca-site tr:first-child{display:none}
#cca-site tr{display:grid;grid-template-columns:minmax(0,1fr) auto;column-gap:8px;border-bottom:1px solid #303744;padding:6px 0}
#cca-site td{border:0;padding:0 4px;overflow-wrap:anywhere}
#cca-site td:nth-child(-n+3){grid-column:1}
#cca-site td:nth-child(4){grid-column:2;grid-row:1/span 3;align-self:center}
#cca-site .lb{display:inline;margin-right:6px;color:#959eab;font-size:12px}
}
CSS;
    return '<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' . h($title) . '</title>' . favicon_tags() . js_map()
        . '<style>' . $css . '</style>' . $extraHead . '</head><body><div id="cca-site"><div class="bx">';
}

function page_foot(): string
{
    return '</div></div><script type="module">import "./ui/web/cca_i18n.js";import { startTheme } from "./ui/web/cca_theme.js";'
        . 'startTheme();document.querySelectorAll("#cca-site .sec").forEach((el, i) => { el.dataset.alt = String(i % 2); });</script></body></html>';
}

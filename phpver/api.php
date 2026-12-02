<?php
declare(strict_types=1);
require __DIR__ . '/lib/boot.php';
require __DIR__ . '/lib/google.php';
require __DIR__ . '/lib/store.php';
require __DIR__ . '/lib/shelf.php';
require __DIR__ . '/lib/features.php';

$route = (string)($_GET['r'] ?? '');
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

// theme and language: also used by the sign-in and policy pages
if ($method === 'GET') {
    switch ($route) {
        case '/cca_generator/i18n':
            json_out(lang_info(current_user() ?? []));
        case '/cca_generator/themes':
            $files = [];
            foreach (glob(__DIR__ . '/ui/web/themes/*.js') ?: [] as $f) {
                if (basename($f)[0] !== '_') {
                    $files[] = basename($f);
                }
            }
            json_out(['files' => $files, 'user' => [], 'fonts' => (object)[]]);
        case '/settings/Comfy.Locale':
            json_out(null);
    }
}

$u = require_login(true);
if ($method === 'POST' && !hash_equals(csrf_token(), (string)($_SERVER['HTTP_X_CCA_TOKEN'] ?? ''))) {
    json_out(['ok' => false, 'error' => '画面を読み込み直してください'], 403);
}
session_write_close();

function body(): array
{
    static $b = null;
    if ($b === null) {
        $b = json_decode((string)file_get_contents('php://input'), true);
        $b = is_array($b) ? $b : [];
    }
    return $b;
}

function ok(array $d = []): void
{
    json_out(['ok' => true] + $d);
}

function shelf_of(array $u): Shelf
{
    return new Shelf(shelf_store($u));
}

// Shelf lists are slow on Google Drive. The last answer is kept per user; with ?cache=1 it is returned at once
// ("cached": true) and the screen then asks for the latest one. Any change to the shelf clears it.
function shelf_cache_file(array $u): string
{
    return user_data_dir($u, 'cache') . '/shelf.json';
}

function shelf_cache_key(array $u): string
{
    return (string)cfg('storage') . ':' . (string)($u['folder_id'] ?? '');
}

function shelf_cache_get(array $u, string $key)
{
    $c = json_decode((string)@file_get_contents(shelf_cache_file($u)), true);
    return is_array($c) && ($c['for'] ?? '') === shelf_cache_key($u) ? ($c['items'][$key] ?? null) : null;
}

function shelf_cache_put(array $u, string $key, $val): void
{
    $p = shelf_cache_file($u);
    $c = json_decode((string)@file_get_contents($p), true);
    if (!is_array($c) || ($c['for'] ?? '') !== shelf_cache_key($u)) {
        $c = ['for' => shelf_cache_key($u), 'items' => []];
    }
    $c['items'][$key] = $val;
    file_put_contents($p . '.tmp', json_encode($c, JSON_UNESCAPED_UNICODE), LOCK_EX);
    rename($p . '.tmp', $p);
}

function shelf_cache_clear(array $u): void
{
    @unlink(shelf_cache_file($u));
}

if ($method === 'POST' && (str_starts_with($route, '/cca_shelf/') || $route === '/cca_editor/set_folder')) {
    shelf_cache_clear($u);
}

try {
    switch ($route) {
        // ---- shelf
        case '/cca_shelf/list':
            if (!empty($_GET['cache']) && is_array($c = shelf_cache_get($u, 'list'))) {
                ok(['cached' => true] + $c);
            }
            $r = shelf_of($u)->listAll();
            shelf_cache_put($u, 'list', $r);
            ok($r);
        case '/cca_shelf/series':
            $k = 'series:' . (string)($_GET['id'] ?? '');
            if (!empty($_GET['cache']) && is_array($c = shelf_cache_get($u, $k))) {
                ok(['cached' => true, 'series' => $c]);
            }
            $r = shelf_of($u)->getSeries($_GET['id'] ?? '');
            shelf_cache_put($u, $k, $r);
            ok(['series' => $r]);
        case '/cca_shelf/series_save':
            ok(['id' => shelf_of($u)->saveSeries(body()['id'] ?? '', body()['data'] ?? [])]);
        case '/cca_shelf/series_delete':
            ok(['deleted' => shelf_of($u)->deleteSeries(body()['id'] ?? '')]);
        case '/cca_shelf/work':
            ok(['work' => shelf_of($u)->loadWork($_GET['sid'] ?? '', $_GET['id'] ?? '')]);
        case '/cca_shelf/work_save':
            $b = body();
            $wid = shelf_of($u)->saveWork($b['sid'] ?? '', $b['id'] ?? '', $b['part'] ?? '', $b['payload'] ?? []);
            ok(['id' => $wid, 'path' => '']);
        case '/cca_shelf/work_delete':
            ok(['deleted' => shelf_of($u)->deleteWork(body()['sid'] ?? '', body()['id'] ?? '')]);
        case '/cca_shelf/tags':
            ok(['tags' => shelf_of($u)->loadTags()]);
        case '/cca_shelf/tags_save':
            ok(['tags' => shelf_of($u)->saveTags(body()['tags'] ?? [])]);
        case '/cca_shelf/work_meta':
            ok(['done' => shelf_of($u)->setMeta(body()['sid'] ?? '', body()['id'] ?? '', body()['meta'] ?? [])]);
        case '/cca_shelf/series_rename':
            ok(['id' => shelf_of($u)->renameSeries(body()['id'] ?? '', body()['title'] ?? '')]);
        case '/cca_shelf/work_rename':
            ok(['id' => shelf_of($u)->renameWork(body()['sid'] ?? '', body()['id'] ?? '', body()['title'] ?? '')]);
        case '/cca_shelf/work_move':
            [$to, $nw] = shelf_of($u)->moveWork(body()['sid'] ?? '', body()['id'] ?? '', body()['to'] ?? '');
            ok(['sid' => $to, 'id' => $nw]);
        case '/cca_shelf/work_copy':
            ok(['id' => shelf_of($u)->copyWork(body()['sid'] ?? '', body()['id'] ?? '')]);
        case '/cca_shelf/reorder':
            ok(['works' => shelf_of($u)->reorder(body()['sid'] ?? '', body()['order'] ?? [])]);
        case '/cca_shelf/set_root':
            throw new RuntimeException('保存先フォルダは、メニューの「保存先フォルダ」で変更してください。');

        // ---- editor settings, temporary saves
        case '/cca_generator/ms_data':
            if ($method === 'POST') {
                $cur = ujson_read($u, 'ms_data.json', []);
                foreach (['prefs', 'presets', 'ignored'] as $k) {
                    if (array_key_exists($k, body())) {
                        $cur[$k] = body()[$k];
                    }
                }
                ujson_write($u, 'ms_data.json', $cur);
                ok();
            }
            $d = ujson_read($u, 'ms_data.json', []);
            ok(['prefs' => (object)($d['prefs'] ?? []), 'presets' => (object)($d['presets'] ?? []), 'ignored' => $d['ignored'] ?? []]);
        case '/cca_story/list':
            ok(['items' => ($_GET['kind'] ?? '') === 'manuscript' ? ms_items($u) : []]);
        case '/cca_story/load':
            $p = user_data_dir($u, 'manuscript') . '/' . safe_id($_GET['id'] ?? '') . '.json';
            if (!is_file($p)) {
                json_out(['ok' => false, 'error' => '見つかりません'], 404);
            }
            ok(['data' => json_decode((string)file_get_contents($p), true)]);
        case '/cca_story/save':
            $b = body();
            $id = safe_id(($b['id'] ?? '') ?: ($b['data']['title'] ?? ''));
            file_put_contents(user_data_dir($u, 'manuscript') . "/$id.json", json_encode($b['data'] ?? [], JSON_UNESCAPED_UNICODE), LOCK_EX);
            ok(['id' => $id]);
        case '/cca_story/delete':
            $p = user_data_dir($u, 'manuscript') . '/' . safe_id(body()['id'] ?? '') . '.json';
            ok(['deleted' => is_file($p) && unlink($p)]);
        case '/cca_generator/history':
            json_out(['items' => hist_list($u), 'max_auto' => HIST_MAX_AUTO, 'dir' => '']);
        case '/cca_generator/history/save':
            ok(['item' => hist_save($u, $_POST, $_FILES)]);
        case '/cca_generator/history/get':
            $d = hist_dir($u, (string)($_GET['id'] ?? ''));
            $e = is_dir($d) ? hist_entry($d) : null;
            if (!$e) {
                throw new RuntimeException('一時保存が見つかりません');
            }
            ok($e + ['data' => json_decode((string)file_get_contents("$d/data.json"), true)]);
        case '/cca_generator/history/file':
            $p = hist_dir($u, (string)($_GET['id'] ?? '')) . '/thumb.jpg';
            if (!is_file($p)) {
                http_response_code(404);
                exit;
            }
            header('Content-Type: image/jpeg');
            header('Cache-Control: no-store');
            readfile($p);
            exit;
        case '/cca_generator/history/rename':
            $d = hist_dir($u, (string)(body()['id'] ?? ''));
            $m = json_decode((string)@file_get_contents("$d/meta.json"), true);
            if (!is_array($m)) {
                throw new RuntimeException('一時保存が見つかりません');
            }
            $m['name'] = mb_substr(trim((string)(body()['name'] ?? '')), 0, 80);
            $m['auto'] = false;
            file_put_contents("$d/meta.json", json_encode($m, JSON_UNESCAPED_UNICODE));
            ok(['item' => hist_entry($d)]);
        case '/cca_generator/history/delete':
            $d = hist_dir($u, (string)(body()['id'] ?? ''));
            if (is_dir($d)) {
                rrmdir($d);
            }
            ok();
        case '/cca_generator/history/open':
            throw new RuntimeException('この画面では、フォルダは開けません。');

        // ---- proofreading (built-in rules only), import, EPUB
        case '/cca_story/proofread':
            ok(['issues' => proofread((string)(body()['text'] ?? ''))]);
        case '/cca_story/job_start':
            // jobs run right away here (only the built-in proofreading rules); the result is kept until it is read
            if ((body()['op'] ?? '') !== 'proofread') {
                throw new RuntimeException('この機能は使えません');
            }
            $t0 = microtime(true);
            $res = ['issues' => proofread((string)(body()['body']['text'] ?? ''))];
            $jid = bin2hex(random_bytes(12));
            ujson_write($u, "job_$jid.json", ['result' => $res, 'elapsed' => round(microtime(true) - $t0, 1)]);
            ok(['id' => $jid]);
        case '/cca_story/job_status':
            $jid = preg_replace('/[^0-9a-f]/', '', (string)(body()['id'] ?? ''));
            $p = user_data_dir($u) . "/job_$jid.json";
            if ($jid === '' || !is_file($p)) {
                ok(['state' => 'error', 'error' => '処理の記録が見つかりません。', 'elapsed' => 0]);
            }
            $j = json_decode((string)file_get_contents($p), true);
            unlink($p);
            ok(['state' => 'done', 'elapsed' => $j['elapsed'] ?? 0, 'result' => $j['result'] ?? null]);
        case '/cca_story/cancel':
            ok();
        case '/cca_story/info':
            ok(['presets' => [], 'choices' => [], 'models' => [], 'gpus' => [], 'have' => (object)[], 'party' => (object)[]]);
        case '/cca_story/import':
            $f = $_FILES['file'] ?? null;
            if (!$f || !is_uploaded_file($f['tmp_name'])) {
                throw new RuntimeException('ファイルがありません');
            }
            ok(['text' => import_file((string)$f['name'], (string)file_get_contents($f['tmp_name']))]);
        case '/cca_story/epub':
            $b = body();
            $data = to_epub((string)(($b['title'] ?? '') ?: 'book'), (string)($b['author'] ?? ''), (array)($b['paras'] ?? []), (bool)($b['vertical'] ?? true), (array)($b['images'] ?? []));
            header('Content-Type: application/epub+zip');
            header('Content-Disposition: attachment; filename=book.epub');
            echo $data;
            exit;

        // ---- language, themes, fonts
        case '/cca_generator/i18n':
            if ($method === 'POST') {
                $choice = (string)(body()['choice'] ?? 'auto');
                $info = lang_info($u, $choice);
                $u2 = user_load($u['email']);
                $u2['lang'] = $info['choice'];
                user_save($u2);
                json_out($info);
            }
            json_out(lang_info($u));
        case '/cca_generator/themes/font':
            ok(['fonts' => (object)[]]);
        case '/cca_generator/videoedit/fonts':
            json_out(['fonts' => [], 'default' => null]);

        // ---- folder selection (Google Drive)
        case '/cca_editor/folders':
            $d = new Drive($u);
            $id = (string)($_GET['id'] ?? 'root');
            $list = array_map(fn($f) => ['id' => $f['id'], 'name' => $f['name']], $d->children($id, true));
            $me = $id === 'root' ? ['id' => 'root', 'name' => 'マイドライブ', 'parents' => []] : $d->info($id);
            ok(['folder' => ['id' => $me['id'], 'name' => $me['name'], 'parent' => $me['parents'][0] ?? ''], 'folders' => $list]);
        case '/cca_editor/mkdir':
            $name = trim((string)(body()['name'] ?? ''));
            if ($name === '' || mb_strlen($name) > 100 || preg_match('/[\x00-\x1f\x7f]/', $name)) {
                throw new RuntimeException('フォルダの名前が正しくありません');
            }
            $d = new Drive($u);
            ok(['id' => $d->mkdir((string)(body()['parent'] ?? 'root') ?: 'root', $name), 'name' => $name]);
        case '/cca_editor/set_folder':
            $id = (string)(body()['id'] ?? '');
            $d = new Drive($u);
            $info = $id === 'root' ? ['id' => 'root', 'name' => 'マイドライブ', 'mimeType' => 'application/vnd.google-apps.folder'] : $d->info($id);
            if (($info['mimeType'] ?? '') !== 'application/vnd.google-apps.folder') {
                throw new RuntimeException('フォルダを選んでください');
            }
            $novel = $d->mkdir($info['id'], DIR_NOVEL);
            $d->mkdir($info['id'], DIR_IMAGE);
            $u2 = user_load($u['email']);
            $u2['folder_id'] = $info['id'];
            $u2['folder_name'] = $info['name'];
            $u2['novel_id'] = $novel;
            $u2['novel_for'] = $info['id'];
            user_save($u2);
            ok(['name' => $info['name']]);
    }
    json_out(['ok' => false, 'error' => 'この機能は使えません'], 404);
} catch (AuthExpired $e) {
    json_out(['ok' => false, 'error' => $e->getMessage(), 'relogin' => true], 401);
} catch (Throwable $e) {
    json_out(['ok' => false, 'error' => $e->getMessage()], 400);
}

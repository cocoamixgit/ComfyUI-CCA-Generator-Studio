<?php
declare(strict_types=1);
require __DIR__ . '/lib/boot.php';
require __DIR__ . '/lib/google.php';
require __DIR__ . '/lib/store.php';
require __DIR__ . '/lib/shelf.php';
require __DIR__ . '/lib/features.php';
require __DIR__ . '/lib/guest.php';

$route = (string)($_GET['r'] ?? '');
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

// theme and language: also used by the sign-in and policy pages
if ($method === 'GET') {
    switch ($route) {
        case '/cca_generator/i18n':
            json_out(lang_info(current_user() ?? ['lang' => $_SESSION['guest_lang'] ?? 'auto']));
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
if (!empty($u['guest'])) {
    guest_api($route, $method);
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

// ---- Google Fonts(ComfyUI 版の cca/videoedit.py と同じ一覧の作り方)
const GF_META = 'https://fonts.google.com/metadata/fonts';
const GF_FALLBACK = ['Noto Sans JP', 'Noto Serif JP', 'M PLUS Rounded 1c', 'M PLUS 1p', 'Zen Maru Gothic', 'Zen Kaku Gothic New',
    'Kosugi Maru', 'Sawarabi Gothic', 'Sawarabi Mincho', 'Shippori Mincho', 'BIZ UDPGothic', 'BIZ UDPMincho',
    'Kiwi Maru', 'Klee One', 'Dela Gothic One', 'RocknRoll One', 'Reggae One', 'Rampart One', 'Train One',
    'Mochiy Pop One', 'Hachi Maru Pop', 'Yusei Magic', 'Yomogi', 'DotGothic16', 'Potta One', 'Stick',
    'Kaisei Decol', 'Yuji Syuku', 'Zen Kurenaido', 'Roboto', 'Montserrat', 'Oswald', 'Bebas Neue', 'Anton',
    'Lobster', 'Pacifico', 'Playfair Display', 'Permanent Marker', 'Bangers'];

function gfont_families(bool $refresh): array
{
    $cp = SC_DIR . '/gfonts_meta.json';
    $data = null;
    if (!$refresh && is_file($cp) && time() - filemtime($cp) < 7 * 86400) {
        $data = json_decode((string)file_get_contents($cp), true);
    }
    if (!is_array($data)) {
        try {
            [$code, $raw] = http_req('GET', GF_META, ['User-Agent: Wget/1.21']);
            $i = strpos($raw, '{');
            $meta = $code === 200 && $i !== false ? json_decode(substr($raw, $i), true) : null;
            if (!is_array($meta) || empty($meta['familyMetadataList'])) {
                throw new RuntimeException('bad metadata');
            }
            $data = [];
            foreach ($meta['familyMetadataList'] as $f) {
                $ws = [];
                foreach (array_keys($f['fonts'] ?? []) as $k) {
                    if (preg_match('/^\d+$/', (string)$k)) $ws[(int)$k] = true;
                }
                $ws = array_keys($ws); sort($ws);
                $data[] = ['family' => $f['family'], 'category' => $f['category'] ?? '', 'ja' => in_array('japanese', $f['subsets'] ?? [], true),
                    'weights' => $ws ?: [400], 'popularity' => $f['popularity'] ?? 99999];
            }
            file_put_contents($cp, json_encode($data, JSON_UNESCAPED_UNICODE), LOCK_EX);
        } catch (Throwable $e) {
            $out = [];
            foreach (GF_FALLBACK as $i => $f) $out[] = ['family' => $f, 'category' => '', 'ja' => $i < 29, 'weights' => [400, 700], 'popularity' => $i];
            return ['ok' => false, 'families' => $out];
        }
    }
    usort($data, fn($a, $b) => [!$a['ja'], $a['popularity']] <=> [!$b['ja'], $b['popularity']]);
    return ['ok' => true, 'families' => $data];
}

// ユーザーが入れた Google Fonts を、フォントの一覧の形にする(ふつうの太さと太字。css はブラウザが読む Google Fonts の CSS)
function gfont_entries(array $u): array
{
    $out = [];
    foreach ($u['gfonts'] ?? [] as $g) {
        $fam = (string)($g['family'] ?? '');
        if ($fam === '') continue;
        $ws = array_map('intval', $g['weights'] ?? [400, 700]);
        $use = array_values(array_intersect([400, 700], $ws)) ?: [min($ws ?: [400])];
        foreach ($use as $w) {
            $out[] = ['key' => 'google:' . $fam . ':' . $w, 'family' => $fam, 'style' => $w >= 700 ? 'Bold' : 'Regular', 'weight' => $w,
                'source' => 'google', 'ja' => (bool)($g['ja'] ?? false),
                'css' => 'https://fonts.googleapis.com/css2?family=' . str_replace('%20', '+', rawurlencode($fam)) . ':wght@' . $w . '&display=swap'];
        }
    }
    return $out;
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

// Images shown from the image folder (Google Drive): keep a copy here for a short time, so that showing the same image again
// (lists, library, previews) does not download it from Drive every time. Thumbnails for the library are made from it.
const VIEW_TTL = 600;
function view_cache_file(array $u, string $name, string $kind): string
{
    return user_data_dir($u, 'viewcache') . '/' . sha1($kind . '|' . $name) . ($kind === 'output' ? '.full' : '.bin');
}
// called when the image is saved, renamed or deleted from this site
function view_cache_drop(array $u, string $name): void
{
    foreach (['output', 'input', 'thumb:output', 'thumb:input'] as $k) {
        @unlink(view_cache_file($u, $name, $k));
    }
}
function view_is_image(string $name): bool
{
    return (bool)preg_match('/\.(png|jpe?g|webp|gif|bmp|svg)$/i', $name);
}
// small pictures are made here for these. For PDF files and videos the browser makes them and sends them (/cca_editor/library/thumb)
function view_has_thumb(string $name): bool
{
    return view_is_image($name);
}
// copies of whole files are kept for a day
function view_cache_sweep(array $u): void
{
    foreach (glob(user_data_dir($u, 'viewcache') . '/*.full*') ?: [] as $f) {
        if (filectime($f) < time() - 86400) {
            @unlink($f);
        }
    }
}
function view_thumb(string $data, int $max): ?string
{
    if (!function_exists('imagecreatefromstring')) {
        return null;
    }
    $im = @imagecreatefromstring($data);
    if (!$im) {
        return null;
    }
    $w = imagesx($im); $h = imagesy($im);
    $k = min(1, $max / max($w, $h));
    $tw = max(1, (int)round($w * $k)); $th = max(1, (int)round($h * $k));
    $t = imagecreatetruecolor($tw, $th);
    imagealphablending($t, false); imagesavealpha($t, true);
    imagefill($t, 0, 0, imagecolorallocatealpha($t, 0, 0, 0, 127));
    imagecopyresampled($t, $im, 0, 0, 0, 0, $tw, $th, $w, $h);
    ob_start(); imagepng($t, null, 6); $out = (string)ob_get_clean();
    imagedestroy($im); imagedestroy($t);
    return $out;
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
            json_out(['items' => hist_list($u, hist_kind($_GET['kind'] ?? '')), 'max_auto' => HIST_MAX_AUTO, 'dir' => '']);
        case '/cca_generator/history/save':
            ok(['item' => hist_save($u, $_POST, $_FILES)]);
        case '/cca_generator/history/get':
            $hk = hist_kind($_GET['kind'] ?? '');
            $d = hist_dir($u, (string)($_GET['id'] ?? ''), $hk);
            $e = is_dir($d) ? hist_entry($d, $hk) : null;
            if (!$e) {
                throw new RuntimeException('一時保存が見つかりません');
            }
            ok($e + ['data' => json_decode((string)file_get_contents("$d/data.json"), true)] + ($hk === 'image' ? ['files' => hist_files($d)] : []));
        case '/cca_generator/history/file':
            try {
                $p = hist_file_path($u, hist_kind($_GET['kind'] ?? ''), (string)($_GET['id'] ?? ''), (string)(($_GET['f'] ?? '') ?: 'thumb.jpg'));
            } catch (RuntimeException $e) {
                http_response_code(404);
                exit;
            }
            header('Content-Type: ' . (str_ends_with($p, '.jpg') ? 'image/jpeg' : 'image/png'));
            header('Cache-Control: no-store');
            header('X-Content-Type-Options: nosniff');
            readfile($p);
            exit;
        case '/cca_generator/history/rename':
            $hk = hist_kind(body()['kind'] ?? '');
            $d = hist_dir($u, (string)(body()['id'] ?? ''), $hk);
            $m = json_decode((string)@file_get_contents("$d/meta.json"), true);
            if (!is_array($m)) {
                throw new RuntimeException('一時保存が見つかりません');
            }
            $m['name'] = mb_substr(trim((string)(body()['name'] ?? '')), 0, 80);
            $m['auto'] = false;
            file_put_contents("$d/meta.json", json_encode($m, JSON_UNESCAPED_UNICODE));
            ok(['item' => hist_entry($d, $hk)]);
        case '/cca_generator/history/delete':
            $d = hist_dir($u, (string)(body()['id'] ?? ''), hist_kind(body()['kind'] ?? ''));
            if (is_dir($d)) {
                rrmdir($d);
            }
            ok();
        case '/cca_generator/history/open':
            throw new RuntimeException('この画面では、フォルダは開けません。');

        // ---- image editor: pictures opened from this device, saved pictures (the "image" folder), text templates, watermarks
        case '/upload/image':
            $f = $_FILES['image'] ?? null;
            if (!$f || is_array($f['tmp_name'] ?? null) || ($f['error'] ?? 1) !== UPLOAD_ERR_OK || !is_uploaded_file($f['tmp_name'])) {
                throw new RuntimeException('画像を送れませんでした(大きすぎるときは、サーバーの upload_max_filesize と post_max_size を増やしてください)');
            }
            $data = (string)file_get_contents($f['tmp_name']);
            $kind = image_kind($data);
            if ($kind === '' || $kind === 'pdf') {
                throw new RuntimeException('画像として読めませんでした');
            }
            // uploaded images stay in the library (they are deleted from the library page)
            $dir = user_data_dir($u, 'uploads');
            $stem = pathinfo(clean_file_name((string)($f['name'] ?? '')), PATHINFO_FILENAME) ?: 'image';
            $name = "$stem.$kind";
            for ($n = 1; is_file("$dir/$name") && ($_POST['overwrite'] ?? '') !== 'true'; $n++) {
                $name = "{$stem}_$n.$kind";
            }
            file_put_contents("$dir/$name", $data, LOCK_EX);
            view_cache_drop($u, $name);
            json_out(['name' => $name, 'subfolder' => '', 'type' => 'input']);
        // 動画編集: 動画・音声・画像を、小さく分けて受け取り、ライブラリ(uploads)に入れる
        case '/cca_editor/media/chunk':
            media_chunk($u);
        case '/view':
            $type = (string)($_GET['type'] ?? 'input');
            $name = clean_file_name((string)($_GET['filename'] ?? ''));
            $thumb = !empty($_GET['thumb']);
            // v: the date of the file in the list. While it is the same, the copies made before are used
            $v = (int)($_GET['v'] ?? 0);
            $fresh = fn(string $p) => is_file($p) && ($v > 0 ? filemtime($p) === $v : filemtime($p) >= time() - VIEW_TTL);
            $put = function (string $p, string $d) use ($v): void {
                file_put_contents($p, $d, LOCK_EX);
                if ($v > 0) {
                    touch($p, $v);
                }
            };
            $data = null;
            if ($name !== '' && in_array($type, ['input', 'output'], true)) {
                $up = user_data_dir($u, 'uploads') . '/' . $name;
                $tf = view_cache_file($u, $name, "thumb:$type");
                if ($thumb && ($type === 'input' && !$v ? is_file($tf) && is_file($up) && filemtime($tf) >= filemtime($up) : $fresh($tf))) {
                    $data = (string)file_get_contents($tf);
                } elseif (!$thumb || view_has_thumb($name)) {
                    $cf = view_cache_file($u, $name, 'output');
                    $p = $type === 'input' ? (is_file($up) ? $up : null) : ($fresh($cf) ? $cf : image_store($u)->pathOf('', $name, $cf));
                    if ($p === $cf && $v > 0) {
                        touch($cf, $v);
                    }
                    if ($p !== null && !$thumb && !view_is_image($name)) {
                        media_stream($p, $name);
                    }
                    if ($p !== null) {
                        $data = (string)file_get_contents($p);
                        if ($thumb && ($t = view_thumb($data, 256)) !== null) {
                            $put($tf, $t);
                            $data = $t;
                        }
                    }
                }
            }
            if ($data === null) {
                http_response_code(404);
                exit;
            }
            $etag = '"' . md5($data) . '"';
            header('ETag: ' . $etag);
            header('Cache-Control: private, max-age=' . ($v > 0 ? 604800 : 60));
            header('X-Content-Type-Options: nosniff');
            if (trim((string)($_SERVER['HTTP_IF_NONE_MATCH'] ?? '')) === $etag) {
                http_response_code(304);
                exit;
            }
            header('Content-Type: ' . ($thumb && strncmp($data, "\x89PNG", 4) === 0 ? 'image/png' : file_mime($name)));
            header("Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; img-src data:");
            echo $data;
            exit;
        case '/cca_generator/imgedit/save':
            $f = $_FILES['image'] ?? null;
            if (!$f || is_array($f['tmp_name'] ?? null) || ($f['error'] ?? 1) !== UPLOAD_ERR_OK || !is_uploaded_file($f['tmp_name'])) {
                throw new RuntimeException('画像を送れませんでした(大きすぎるときは、サーバーの upload_max_filesize と post_max_size を増やしてください)');
            }
            $data = (string)file_get_contents($f['tmp_name']);
            $kind = image_kind($data);
            $want = str_replace('jpeg', 'jpg', strtolower((string)($_POST['ext'] ?? '')));
            if (!in_array($kind, ['png', 'jpg', 'webp', 'pdf', 'svg'], true) || ($want !== '' && $want !== $kind)) {
                throw new RuntimeException(($want ?: 'png') === 'png' ? 'PNG の画像ではありません' : '画像の形式が合いません');
            }
            $store = image_store($u);
            $have = array_flip($store->files(''));
            $custom = preg_replace('/\.(png|jpe?g|webp|pdf|svg)$/i', '', clean_file_name((string)($_POST['name'] ?? '')));
            if ($custom !== '') {
                $stem = $custom;
                $fname = "$stem.$kind";
                for ($n = 1; isset($have[$fname]); $n++) {
                    $fname = "{$stem}_$n.$kind";
                }
            } else {
                $src = preg_replace('/\s*\[(input|output|temp)\]$/', '', (string)($_POST['source'] ?? ''));
                $stem = preg_replace('/_edit(?:_\d+)?$/', '', pathinfo(clean_file_name($src), PATHINFO_FILENAME)) ?: 'image';
                $fname = "{$stem}_edit.$kind";
                for ($n = 1; isset($have[$fname]); $n++) {
                    $fname = "{$stem}_edit_$n.$kind";
                }
            }
            $store->write('', $fname, $data);
            view_cache_drop($u, $fname);
            ok(['filename' => $fname, 'subfolder' => '', 'type' => 'output', 'path' => $store->label() . '/' . $fname, 'value' => "$fname [output]"]);
        case '/cca_editor/images':
            // the library: images saved by the image editor (the "image" folder) and uploaded images
            $vals = [];
            foreach (image_store($u)->files('') as $n) {
                if (preg_match('/\.(png|jpe?g|webp|gif|bmp)$/i', $n)) {
                    $vals[] = "$n [output]";
                }
            }
            $ud = user_data_dir($u, 'uploads');
            foreach (scandir($ud) ?: [] as $n) {
                if ($n[0] !== '.' && is_file("$ud/$n") && preg_match('/\.(png|jpe?g|webp|gif|bmp)$/i', $n)) {
                    $vals[] = "$n [input]";
                }
            }
            ok(['images' => $vals]);
        // ---- image library: uploaded images (uploads) and images saved by the image editor (the "image" folder)
        case '/cca_editor/library':
            view_cache_sweep($u);
            $st = image_store($u);
            $items = [];
            foreach (['output' => $st, 'input' => new LocalStore(user_data_dir($u, 'uploads'))] as $type => $from) {
                foreach ($from->listing('') as $it) {
                    $tf = view_cache_file($u, $it['name'], "thumb:$type");
                    $items[] = ['type' => $type, 'thumb' => view_has_thumb($it['name']) || (is_file($tf) && filemtime($tf) === $it['mtime'])] + $it;
                }
            }
            ok(['items' => $items, 'folder' => $st->label()]);
        // the small picture of a PDF file or a video, made in the browser
        case '/cca_editor/library/thumb':
            $f = $_FILES['image'] ?? null;
            $type = (string)($_POST['type'] ?? '');
            $name = clean_file_name((string)($_POST['name'] ?? ''));
            $v = (int)($_POST['v'] ?? 0);
            if (!$f || is_array($f['tmp_name'] ?? null) || ($f['error'] ?? 1) !== UPLOAD_ERR_OK || !is_uploaded_file($f['tmp_name']) || (int)$f['size'] > 2097152
                || $name === '' || $v < 1 || !in_array($type, ['input', 'output'], true)) {
                throw new RuntimeException('画像を送れませんでした');
            }
            $t = view_thumb((string)file_get_contents($f['tmp_name']), 256);
            if ($t === null) {
                throw new RuntimeException('画像として読めませんでした');
            }
            $tf = view_cache_file($u, $name, "thumb:$type");
            file_put_contents($tf, $t, LOCK_EX);
            touch($tf, $v);
            ok();
        case '/cca_editor/library/rename':
            $type = (string)(body()['type'] ?? '');
            $name = clean_file_name((string)(body()['name'] ?? ''));
            $to = clean_file_name((string)(body()['to'] ?? ''));
            $ext = strtolower(pathinfo($name, PATHINFO_EXTENSION));
            if ($to !== '' && strtolower(pathinfo($to, PATHINFO_EXTENSION)) !== $ext) {
                $to .= '.' . $ext;  // the kind of the file stays the same
            }
            if ($name === '' || $to === '' || $to === $name) {
                throw new RuntimeException('名前が正しくありません');
            }
            if ($type === 'output') {
                $st = image_store($u);
                $have = $st->files('');
                if (!in_array($name, $have, true)) {
                    throw new RuntimeException('画像が見つかりません');
                }
                if (in_array($to, $have, true)) {
                    throw new RuntimeException('同じ名前の画像があります');
                }
                $st->move('', $name, '', $to);
                view_cache_drop($u, $name); view_cache_drop($u, $to);
            } elseif ($type === 'input') {
                $ud = user_data_dir($u, 'uploads');
                if (!is_file("$ud/$name")) {
                    throw new RuntimeException('画像が見つかりません');
                }
                if (file_exists("$ud/$to")) {
                    throw new RuntimeException('同じ名前の画像があります');
                }
                rename("$ud/$name", "$ud/$to");
                view_cache_drop($u, $name); view_cache_drop($u, $to);
            } else {
                throw new RuntimeException('この機能は使えません');
            }
            ok(['name' => $to]);
        case '/cca_editor/library/delete':
            $type = (string)(body()['type'] ?? '');
            $name = clean_file_name((string)(body()['name'] ?? ''));
            if ($name === '') {
                throw new RuntimeException('画像が見つかりません');
            }
            view_cache_drop($u, $name);
            if ($type === 'output') {
                image_store($u)->delete('', $name);  // Google Drive: to the trash (can be restored)
            } elseif ($type === 'input') {
                $p = user_data_dir($u, 'uploads') . '/' . $name;
                if (is_file($p)) {
                    unlink($p);
                }
            } else {
                throw new RuntimeException('この機能は使えません');
            }
            ok();
        case '/cca_generator/temp_cleanup':
            ok(['removed' => 0]);
        case '/cca_generator/videoedit/styles':
            $sd = ujson_read($u, 'text_styles.json', []);
            $user = is_array($sd['user'] ?? null) ? $sd['user'] : [];
            $hidden = array_values(array_filter((array)($sd['hidden'] ?? []), 'is_string'));
            if ($method === 'POST') {
                $b = body();
                $nm = mb_substr(trim((string)($b['name'] ?? '')), 0, 80);
                switch ((string)($b['action'] ?? '')) {
                    case 'save':
                        if ($nm === '') {
                            throw new RuntimeException('テンプレートの名前が空です');
                        }
                        if (!isset($user[$nm]) && count($user) >= 500) {
                            throw new RuntimeException('テンプレートの数の上限です');
                        }
                        $clean = [];
                        foreach ((array)($b['style'] ?? []) as $k => $v) {
                            if (!preg_match('/^[A-Za-z0-9_]{1,40}$/', (string)$k) || count($clean) >= 80) {
                                continue;
                            }
                            if (in_array($k, ['font', 'color', 'stroke', 'bg'], true)) {
                                $clean[$k] = mb_substr((string)$v, 0, 512);
                            } elseif (is_bool($v)) {
                                $clean[$k] = $v;
                            } elseif (is_numeric($v)) {
                                $clean[$k] = (float)$v;
                            }
                        }
                        $user[$nm] = $clean;
                        break;
                    case 'delete':
                        unset($user[$nm]);
                        break;
                    case 'hide':
                        if ($nm !== '' && !in_array($nm, $hidden, true)) {
                            $hidden[] = $nm;
                        }
                        break;
                    case 'unhide':
                        $hidden = $nm !== '' ? array_values(array_filter($hidden, fn($x) => $x !== $nm)) : [];
                        break;
                    default:
                        throw new RuntimeException('action が不正です');
                }
                ujson_write($u, 'text_styles.json', ['user' => (object)$user, 'hidden' => $hidden]);
            }
            $builtin = [];
            foreach (text_styles_builtin() as [$n, $st]) {
                if (!in_array($n, $hidden, true)) {
                    $builtin[] = ['name' => $n, 'style' => $st];
                }
            }
            $ul = [];
            foreach ($user as $n => $st) {
                $ul[] = ['name' => (string)$n, 'style' => (object)$st];
            }
            json_out(['ok' => true, 'builtin' => $builtin, 'user' => $ul, 'hidden' => $hidden]);
        case '/cca_generator/watermarks':
            $wd = user_data_dir($u, 'watermarks');
            if ($method === 'POST') {
                $f = $_FILES['image'] ?? null;
                if (!$f || is_array($f['tmp_name'] ?? null) || ($f['error'] ?? 1) !== UPLOAD_ERR_OK || !is_uploaded_file($f['tmp_name'])) {
                    throw new RuntimeException('画像がありません');
                }
                $data = (string)file_get_contents($f['tmp_name']);
                $kind = image_kind($data);
                if ($kind !== 'png') {
                    // the other kinds are made PNG when GD is there
                    $im = function_exists('imagecreatefromstring') && in_array($kind, ['jpg', 'webp', 'gif', 'bmp'], true) ? @imagecreatefromstring($data) : false;
                    if (!$im) {
                        throw new RuntimeException('画像として読めませんでした(PNG にしてから追加してください)');
                    }
                    imagesavealpha($im, true);
                    ob_start();
                    imagepng($im);
                    $data = (string)ob_get_clean();
                }
                $stem = pathinfo(clean_file_name((string)($f['name'] ?? '')), PATHINFO_FILENAME) ?: 'watermark';
                $name = "$stem.png";
                for ($n = 1; is_file("$wd/$name"); $n++) {
                    $name = "{$stem}_$n.png";
                }
                file_put_contents("$wd/$name", $data, LOCK_EX);
                ok(['item' => ['name' => $name, 'value' => "$name [cca_wm]"], 'items' => wm_list($wd)]);
            }
            json_out(['items' => wm_list($wd)]);
        case '/cca_generator/watermarks/file':
            $p = user_data_dir($u, 'watermarks') . '/' . clean_file_name((string)($_GET['name'] ?? ''));
            if (!is_file($p)) {
                http_response_code(404);
                exit;
            }
            header('Content-Type: image/png');
            header('Cache-Control: no-cache');
            header('X-Content-Type-Options: nosniff');
            readfile($p);
            exit;
        case '/cca_generator/watermarks/delete':
            $wd = user_data_dir($u, 'watermarks');
            $p = $wd . '/' . clean_file_name((string)(body()['name'] ?? ''));
            if (!is_file($p)) {
                throw new RuntimeException('透かしが見つかりません: ' . (string)(body()['name'] ?? ''));
            }
            unlink($p);
            ok(['items' => wm_list($wd)]);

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
        case '/cca_story/office_info':
            ok(['available' => false]);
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
            json_out(['fonts' => gfont_entries(user_load($u['email']) ?? $u), 'default' => null]);
        // ---- Google Fonts: 一覧(1 週間ためておく)と、使うフォントの追加(名前だけをユーザーのデータに入れ、ブラウザが Google Fonts の CSS から読む)
        case '/cca_generator/videoedit/gfonts':
            json_out(gfont_families(($_GET['refresh'] ?? '') === '1'));
        // PDF に入れるフォントのファイル(ブラウザに送るだけで、サーバーには残さない)
        case '/cca_generator/videoedit/gfont_file':
            $fam = trim((string)($_GET['family'] ?? ''));
            $w = (int)($_GET['weight'] ?? 400);
            if (!preg_match('/^[A-Za-z0-9][A-Za-z0-9 \-]{0,63}$/', $fam) || $w < 1 || $w > 1000) {
                throw new RuntimeException('フォントの名前が正しくありません: ' . $fam);
            }
            [$code, $css] = http_req('GET', 'https://fonts.googleapis.com/css2?family=' . str_replace('%20', '+', rawurlencode($fam)) . ':wght@' . $w, ['User-Agent: Wget/1.21']);
            if ($code !== 200 || !preg_match('~url\((https://fonts\.gstatic\.com/[^)\s]+\.ttf)\)~', $css, $m)) {
                throw new RuntimeException('Google Fonts に見つかりません: ' . $fam);
            }
            [$code, $ttf] = http_req('GET', $m[1]);
            if ($code !== 200) {
                throw new RuntimeException('Google Fonts に見つかりません: ' . $fam);
            }
            header('Content-Type: font/ttf');
            header('Content-Length: ' . strlen($ttf));
            header('Cache-Control: private, max-age=86400');
            echo $ttf;
            exit;
        case '/cca_generator/videoedit/gfont':
            $fam = trim((string)(body()['family'] ?? ''));
            if (!preg_match('/^[A-Za-z0-9][A-Za-z0-9 \-]{0,63}$/', $fam)) {
                throw new RuntimeException('フォントの名前が正しくありません: ' . $fam);
            }
            $meta = null;
            foreach (gfont_families(false)['families'] as $f) {
                if (strcasecmp($f['family'], $fam) === 0) { $meta = $f; break; }
            }
            if ($meta === null) {
                throw new RuntimeException('Google Fonts に見つかりません: ' . $fam);
            }
            $u2 = user_load($u['email']) ?? $u;
            $list = array_values(array_filter($u2['gfonts'] ?? [], fn($g) => strcasecmp($g['family'] ?? '', $meta['family']) !== 0));
            $list[] = ['family' => $meta['family'], 'ja' => (bool)$meta['ja'], 'weights' => $meta['weights']];
            $u2['gfonts'] = $list;
            user_save($u2);
            ok(['fonts' => gfont_entries(['gfonts' => [end($list)]])]);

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

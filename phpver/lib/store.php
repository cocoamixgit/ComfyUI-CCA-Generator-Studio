<?php
declare(strict_types=1);

interface ShelfStore
{
    public function dirs(): array;               // folder names directly under the shelf root
    public function files(string $dir): array;   // file names in a folder ('' = root)
    public function listing(string $dir): array; // [['name' => , 'size' => , 'mtime' => ], ...]
    public function read(string $dir, string $name): ?string;
    public function pathOf(string $dir, string $name, string $tmp): ?string; // a readable file on this server ($tmp: where a copy may be made)
    public function write(string $dir, string $name, string $data): void;
    public function delete(string $dir, string $name): void;
    public function isDir(string $dir): bool;
    public function rmdir(string $dir): void;
    public function label(): string;
    // moves (or copies) a file, also between folders; renames when the folder is the same
    public function move(string $fromDir, string $from, string $toDir, string $to, bool $copy = false): void;
    public function renameDir(string $from, string $to): void;
}

class LocalStore implements ShelfStore
{
    private string $root;

    public function __construct(string $root)
    {
        $this->root = rtrim($root, '/\\');
        if (!is_dir($this->root)) {
            mkdir($this->root, 0775, true);
        }
    }

    private function p(string $dir, string $name = ''): string
    {
        return $this->root . ($dir !== '' ? '/' . $dir : '') . ($name !== '' ? '/' . $name : '');
    }

    public function dirs(): array
    {
        $o = [];
        foreach (scandir($this->root) ?: [] as $n) {
            if ($n[0] !== '.' && is_dir($this->p($n))) {
                $o[] = $n;
            }
        }
        sort($o);
        return $o;
    }

    public function files(string $dir): array
    {
        $d = $this->p($dir);
        $o = [];
        foreach (is_dir($d) ? (scandir($d) ?: []) : [] as $n) {
            if ($n[0] !== '.' && is_file($d . '/' . $n)) {
                $o[] = $n;
            }
        }
        sort($o);
        return $o;
    }

    public function listing(string $dir): array
    {
        return array_map(fn($n) => ['name' => $n, 'size' => (int)filesize($this->p($dir, $n)), 'mtime' => (int)filemtime($this->p($dir, $n))], $this->files($dir));
    }

    public function pathOf(string $dir, string $name, string $tmp): ?string
    {
        $p = $this->p($dir, $name);
        return is_file($p) ? $p : null;
    }

    public function read(string $dir, string $name): ?string
    {
        $p = $this->p($dir, $name);
        return is_file($p) ? (string)file_get_contents($p) : null;
    }

    public function write(string $dir, string $name, string $data): void
    {
        $d = $this->p($dir);
        if (!is_dir($d)) {
            mkdir($d, 0775, true);
        }
        $p = $d . '/' . $name;
        file_put_contents($p . '.tmp', $data, LOCK_EX);
        rename($p . '.tmp', $p);
    }

    public function delete(string $dir, string $name): void
    {
        $p = $this->p($dir, $name);
        if (is_file($p)) {
            unlink($p);
        }
    }

    public function isDir(string $dir): bool
    {
        return is_dir($this->p($dir));
    }

    public function rmdir(string $dir): void
    {
        @rmdir($this->p($dir));
    }

    public function label(): string
    {
        return $this->root;
    }

    public function move(string $fromDir, string $from, string $toDir, string $to, bool $copy = false): void
    {
        $src = $this->p($fromDir, $from);
        if (!is_file($src)) {
            return;
        }
        $d = $this->p($toDir);
        if (!is_dir($d)) {
            mkdir($d, 0775, true);
        }
        $copy ? copy($src, $d . '/' . $to) : rename($src, $d . '/' . $to);
    }

    public function renameDir(string $from, string $to): void
    {
        rename($this->p($from), $this->p($to));
    }
}

class DriveStore implements ShelfStore
{
    private Drive $d;
    private string $root;
    private string $name;
    private array $dirIds = [];

    public function __construct(Drive $d, string $rootId, string $name)
    {
        $this->d = $d;
        $this->root = $rootId;
        $this->name = $name;
    }

    private function dirId(string $dir, bool $make = false): ?string
    {
        if ($dir === '') {
            return $this->root;
        }
        if (isset($this->dirIds[$dir])) {
            return $this->dirIds[$dir];
        }
        $f = $this->d->find($this->root, $dir);
        if ($f && $f['mimeType'] === 'application/vnd.google-apps.folder') {
            return $this->dirIds[$dir] = $f['id'];
        }
        return $make ? ($this->dirIds[$dir] = $this->d->mkdir($this->root, $dir)) : null;
    }

    public function dirs(): array
    {
        $o = [];
        foreach ($this->d->children($this->root, true) as $f) {
            if ($f['name'][0] !== '.') {
                $this->dirIds[$f['name']] = $f['id'];
                $o[] = $f['name'];
            }
        }
        sort($o);
        return $o;
    }

    public function files(string $dir): array
    {
        $id = $this->dirId($dir);
        if (!$id) {
            return [];
        }
        $o = [];
        foreach ($this->d->children($id) as $f) {
            if ($f['mimeType'] !== 'application/vnd.google-apps.folder') {
                $o[] = $f['name'];
            }
        }
        sort($o);
        return $o;
    }

    public function listing(string $dir): array
    {
        $id = $this->dirId($dir);
        $o = [];
        foreach ($id ? $this->d->children($id) : [] as $f) {
            if (!str_starts_with($f['mimeType'], 'application/vnd.google-apps.')) {
                $o[] = ['name' => $f['name'], 'size' => (int)($f['size'] ?? 0), 'mtime' => (int)strtotime((string)($f['modifiedTime'] ?? ''))];
            }
        }
        return $o;
    }

    public function pathOf(string $dir, string $name, string $tmp): ?string
    {
        $id = $this->dirId($dir);
        $f = $id ? $this->d->find($id, $name) : null;
        if (!$f || !$this->d->save($f['id'], $tmp . '.tmp')) {
            return null;
        }
        rename($tmp . '.tmp', $tmp);
        return $tmp;
    }

    public function read(string $dir, string $name): ?string
    {
        $id = $this->dirId($dir);
        $f = $id ? $this->d->find($id, $name) : null;
        return $f ? $this->d->read($f['id']) : null;
    }

    public function write(string $dir, string $name, string $data): void
    {
        $mime = file_mime($name);
        $this->d->write($this->dirId($dir, true), $name, $data, $mime);
    }

    public function delete(string $dir, string $name): void
    {
        $id = $this->dirId($dir);
        $f = $id ? $this->d->find($id, $name) : null;
        if ($f) {
            $this->d->trash($f['id']);
        }
    }

    public function isDir(string $dir): bool
    {
        return $this->dirId($dir) !== null;
    }

    public function rmdir(string $dir): void
    {
        $id = $this->dirId($dir);
        if ($id && !$this->d->children($id)) {
            $this->d->trash($id);
            unset($this->dirIds[$dir]);
        }
    }

    public function label(): string
    {
        return 'Google ドライブ: ' . $this->name;
    }

    public function move(string $fromDir, string $from, string $toDir, string $to, bool $copy = false): void
    {
        $src = $this->dirId($fromDir);
        $f = $src ? $this->d->find($src, $from) : null;
        if (!$f) {
            return;
        }
        $dst = $this->dirId($toDir, true);
        if ($copy) {
            $this->d->copy($f['id'], $to, $dst);
        } else {
            $this->d->moveFile($f['id'], $src, $from, $dst, $to);
        }
    }

    public function renameDir(string $from, string $to): void
    {
        $id = $this->dirId($from);
        if (!$id) {
            throw new RuntimeException('フォルダが見つかりません');
        }
        $this->d->moveFile($id, $this->root, $from, $this->root, $to);
        unset($this->dirIds[$from]);
        $this->dirIds[$to] = $id;
    }
}

// Folders inside the folder the user chose (created when missing)
const DIR_NOVEL = 'novel';  // shelf (text)
const DIR_IMAGE = 'image';  // images

function shelf_store(array $u): ShelfStore
{
    if (cfg('storage') === 'local') {
        return new LocalStore(rtrim((string)cfg('local_root'), '/\\') . '/' . DIR_NOVEL);
    }
    if (empty($u['folder_id'])) {
        throw new RuntimeException('保存先フォルダを選んでください。');
    }
    $d = new Drive($u);
    $name = trim((string)($u['folder_name'] ?? '') . '/' . DIR_NOVEL, '/');
    if (!empty($u['novel_id']) && ($u['novel_for'] ?? '') === $u['folder_id']) {
        return new DriveStore($d, (string)$u['novel_id'], $name);
    }
    $id = $d->mkdir($u['folder_id'], DIR_NOVEL);
    $u2 = user_load($u['email']);
    if ($u2) {
        $u2['novel_id'] = $id;
        $u2['novel_for'] = $u['folder_id'];
        user_save($u2);
    }
    return new DriveStore($d, $id, $name);
}

// the type of a file from its name (for Google Drive and for showing it)
// ライブラリに入れられる動画・音声
const MEDIA_TYPES = ['mp4' => 'video/mp4', 'm4v' => 'video/mp4', 'mov' => 'video/quicktime', 'webm' => 'video/webm', 'mkv' => 'video/x-matroska',
    'mp3' => 'audio/mpeg', 'wav' => 'audio/wav', 'm4a' => 'audio/mp4', 'aac' => 'audio/aac', 'ogg' => 'audio/ogg', 'oga' => 'audio/ogg', 'opus' => 'audio/ogg', 'flac' => 'audio/flac'];

// 'video'・'audio'。どちらでもなければ ''
function media_type(string $name): string
{
    return explode('/', MEDIA_TYPES[strtolower(pathinfo($name, PATHINFO_EXTENSION))] ?? '')[0];
}

// php.ini の「8M」のような書き方を、バイト数にする
function ini_bytes(string $k): int
{
    $v = trim((string)ini_get($k));
    $n = (int)$v;
    return $n * (['k' => 1024, 'm' => 1048576, 'g' => 1073741824][strtolower(substr($v, -1))] ?? 1);
}

// 分けて送られてきたファイルを、順番につなげる。最後まで届いたら、中身を確かめてライブラリに置く
function media_chunk(array $u): void
{
    $id = (string)($_POST['id'] ?? '');
    $at = (int)($_POST['at'] ?? -1);
    $size = (int)($_POST['size'] ?? 0);
    if (!preg_match('/^[a-z0-9]{8,40}$/', $id) || $at < 0 || $size < 1) {
        throw new RuntimeException('ファイルを送れませんでした');
    }
    $max = (int)cfg('media_max_mb', 2048) * 1048576;
    if ($size > $max) {
        throw new RuntimeException('ファイルが大きすぎます(' . (int)cfg('media_max_mb', 2048) . 'MB まで)');
    }
    $f = $_FILES['part'] ?? null;
    if (!$f || is_array($f['tmp_name'] ?? null) || ($f['error'] ?? 1) !== UPLOAD_ERR_OK || !is_uploaded_file($f['tmp_name'])) {
        throw new RuntimeException('ファイルを送れませんでした(サーバーの upload_max_filesize と post_max_size を確かめてください)');
    }
    $tmp = user_data_dir($u, 'uploads_part');
    foreach (glob("$tmp/*.part") ?: [] as $old) {
        if (filemtime($old) < time() - 86400) {
            @unlink($old);  // 途中で止まったまま 1 日たった物
        }
    }
    $p = "$tmp/$id.part";
    $have = is_file($p) ? (int)filesize($p) : 0;
    if ($at !== $have) {
        json_out(['ok' => true, 'have' => $have]);  // もう届いている所・抜けている所は、続きの場所を返す
    }
    $in = fopen($f['tmp_name'], 'rb');
    $out = fopen($p, 'ab');
    $n = $in && $out ? stream_copy_to_stream($in, $out) : false;
    if ($in) fclose($in);
    if ($out) fclose($out);
    if ($n === false || $n !== (int)$f['size']) {
        @unlink($p);
        throw new RuntimeException('サーバーに保存できませんでした(空き容量を確かめてください)');
    }
    $have += $n;
    $lim = array_filter([ini_bytes('upload_max_filesize'), ini_bytes('post_max_size')], fn($x) => $x > 0);
    $chunk = max(262144, min(8388608, (int)(min($lim ?: [8388608]) * 0.9)));
    if ($have < $size) {
        json_out(['ok' => true, 'have' => $have, 'chunk' => $chunk]);
    }
    $want = clean_file_name((string)($_POST['name'] ?? ''));
    $ext = strtolower(pathinfo($want, PATHINFO_EXTENSION));
    $head = (string)file_get_contents($p, false, null, 0, 4096);
    $kind = image_kind($head);
    $real = function_exists('mime_content_type') ? (string)@mime_content_type($p) : '';
    if ($kind !== '' && $kind !== 'pdf' && $kind !== 'svg') {
        $ext = $kind;
    } elseif (media_type($want) === '' || preg_match('#^(text/|application/(x-httpd|x-php|pdf|zip|x-executable|x-sharedlib|javascript|json|xml))#', $real)) {
        @unlink($p);
        throw new RuntimeException('動画・音声・画像として読めませんでした');
    }
    $dir = user_data_dir($u, 'uploads');
    $stem = pathinfo($want, PATHINFO_FILENAME) ?: 'media';
    $name = "$stem.$ext";
    for ($i = 1; is_file("$dir/$name"); $i++) {
        // 同じ中身の物がもうあれば、増やさずにそれを使う
        if ((int)filesize("$dir/$name") === $size && hash_file('xxh128', "$dir/$name") === hash_file('xxh128', $p)) {
            @unlink($p);
            json_out(['ok' => true, 'have' => $size, 'name' => $name]);
        }
        $name = "{$stem}_$i.$ext";
    }
    rename($p, "$dir/$name");
    json_out(['ok' => true, 'have' => $size, 'name' => $name]);
}

// 動画・音声を返す。途中から読む(シーク)ための Range に対応する
function media_stream(string $path, string $name): void
{
    $size = (int)filesize($path);
    $a = 0;
    $b = $size - 1;
    header('Content-Type: ' . file_mime($name));
    header('X-Content-Type-Options: nosniff');
    if (file_mime($name) !== 'application/pdf') {
        header("Content-Security-Policy: default-src 'none'; media-src 'self'");
    }
    header('Cache-Control: private, max-age=' . ((int)($_GET['v'] ?? 0) > 0 ? 604800 : 60));
    header('Accept-Ranges: bytes');
    if (preg_match('/^bytes=(\d*)-(\d*)$/', trim((string)($_SERVER['HTTP_RANGE'] ?? '')), $m) && ($m[1] !== '' || $m[2] !== '')) {
        if ($m[1] === '') {
            $a = max(0, $size - (int)$m[2]);
        } else {
            $a = (int)$m[1];
            $b = $m[2] === '' ? $b : min($b, (int)$m[2]);
        }
        if ($a > $b) {
            http_response_code(416);
            header("Content-Range: bytes */$size");
            exit;
        }
        http_response_code(206);
        header("Content-Range: bytes $a-$b/$size");
    }
    header('Content-Length: ' . ($b - $a + 1));
    while (ob_get_level() > 0) {
        ob_end_clean();
    }
    $h = fopen($path, 'rb');
    fseek($h, $a);
    $left = $b - $a + 1;
    while ($left > 0 && !feof($h) && !connection_aborted()) {
        $d = (string)fread($h, min(262144, $left));
        if ($d === '') {
            break;
        }
        $left -= strlen($d);
        echo $d;
        flush();
    }
    fclose($h);
    exit;
}

function file_mime(string $name): string
{
    $m = ['json' => 'application/json', 'png' => 'image/png', 'jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'webp' => 'image/webp', 'gif' => 'image/gif',
        'bmp' => 'image/bmp', 'svg' => 'image/svg+xml', 'pdf' => 'application/pdf'] + MEDIA_TYPES;
    return $m[strtolower(pathinfo($name, PATHINFO_EXTENSION))] ?? 'text/plain';
}

// the image folder (images saved by the image editor)
function image_store(array $u): ShelfStore
{
    if (cfg('storage') === 'local') {
        return new LocalStore(rtrim((string)cfg('local_root'), '/\\') . '/' . DIR_IMAGE);
    }
    if (empty($u['folder_id'])) {
        throw new RuntimeException('保存先フォルダを選んでください。');
    }
    $d = new Drive($u);
    $name = trim((string)($u['folder_name'] ?? '') . '/' . DIR_IMAGE, '/');
    if (!empty($u['image_id']) && ($u['image_for'] ?? '') === $u['folder_id']) {
        return new DriveStore($d, (string)$u['image_id'], $name);
    }
    $id = $d->mkdir($u['folder_id'], DIR_IMAGE);
    $u2 = user_load($u['email']);
    if ($u2) {
        $u2['image_id'] = $id;
        $u2['image_for'] = $u['folder_id'];
        user_save($u2);
    }
    return new DriveStore($d, $id, $name);
}

// the kind of an image from its first bytes (png, jpg, webp, gif, bmp, pdf, svg), or ''
function image_kind(string $data): string
{
    if (str_starts_with($data, "\x89PNG")) {
        return 'png';
    }
    if (str_starts_with($data, "\xff\xd8\xff")) {
        return 'jpg';
    }
    if (substr($data, 0, 4) === 'RIFF' && substr($data, 8, 4) === 'WEBP') {
        return 'webp';
    }
    if (str_starts_with($data, 'GIF8')) {
        return 'gif';
    }
    if (str_starts_with($data, 'BM')) {
        return 'bmp';
    }
    if (str_starts_with($data, '%PDF-')) {
        return 'pdf';
    }
    $head = strtolower(ltrim(substr($data, 0, 4096), "\xef\xbb\xbf \t\r\n"));
    if (str_starts_with($head, '<svg') || (str_starts_with($head, '<?xml') && str_contains($head, '<svg'))) {
        return 'svg';
    }
    return '';
}

// a file name that is safe on every system (folders and control characters are removed)
function clean_file_name(string $s): string
{
    $s = preg_replace('/[\\\\\/:*?"<>|\x00-\x1f]/u', '_', basename(str_replace('\\', '/', $s)));
    return mb_substr(trim($s, " ."), 0, 120);
}

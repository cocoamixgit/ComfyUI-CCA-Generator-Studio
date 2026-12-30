<?php
declare(strict_types=1);

// ---- built-in proofreading rules (same rules as CCA Generator's story.py builtin_issues)
function proof_builtin(string $text): array
{
    $out = [];
    $cp = function (int $byte) use ($text): int { return mb_strlen(substr($text, 0, $byte), 'UTF-8'); };
    $put = function (int $st, int $en, string $why, string $fixed = '') use (&$out, $text) {
        $out[] = ['start' => $st, 'end' => $en, 'original' => mb_substr($text, $st, $en - $st, 'UTF-8'), 'fixed' => $fixed, 'reason' => $why, 'source' => 'rule'];
    };
    $rx = function (string $re, string $why, $fix = null) use ($text, $cp, $put) {
        if (preg_match_all($re, $text, $m, PREG_OFFSET_CAPTURE | PREG_SET_ORDER)) {
            foreach ($m as $g) {
                $st = $cp($g[0][1]);
                $put($st, $st + mb_strlen($g[0][0], 'UTF-8'), $why, is_callable($fix) ? $fix($g[0][0]) : (string)($fix ?? ''));
            }
        }
    };
    $k = '\x{3041}-\x{3093}\x{30a1}-\x{30f6}\x{4e00}-\x{9fff}';
    $rx('/([、。])\1+/u', '句読点の重なり');
    $rx('/^[ \t\x{3000}]+$/mu', 'スペースだけの行があります。');
    $rx("/([$k])  +([$k])/u", '不要な空白');
    $rx('/[！？](?=[^！？\n」』）])/u', '感嘆符・疑問符の後に空白がない');
    $rx('/([\x{3041}-\x{3093}]{1,3}[はがをにで])\1/u', '同じ助詞の重なり');
    $rx('/[^、。！？\n「」『』（）\s]{0,20}(?:(?![実又或])[一-鿿々ァ-ヶーA-Za-z0-9０-９]|こと|もの|これ|それ|あれ|ここ|そこ|ところ|とき|ほう|わけ|ため|さん|くん|ちゃん|たち|の)は、[^、。！？\n「」『』]{0,30}?(?:(?![実又或])[一-鿿々ァ-ヶーA-Za-z0-9０-９]|こと|もの|これ|それ|あれ|ここ|そこ|ところ|とき|ほう|わけ|ため|さん|くん|ちゃん|たち|の)は(?!ず|じ|っ|しゃ|るか|やく)/u', '「は」が一文の中で続いています。');
    $rx('/[^、。！？\n「」『』（）\s]{0,20}(けれども|けれど|けど|ので|のに|から|が)、[^、。！？\n「」『』]{1,40}\1、/u', '同じつなぎ方が続いています(〜が、〜が、など)。');
    $rx('/(?:[一-鿿々ァ-ヶーA-Za-z0-9０-９]{1,12}の){3,}/u', '「の」が 3 回以上続いています。');
    $rx('/[０-９]+[0-9]|[0-9]+[０-９]/u', '全角・半角の数字の混在');
    $rx('/(?:見|食べ|来|出|着|寝|起き|考え|覚え|信じ|助け|捨て|続け|避け|逃げ|別れ)れ(?:る|ない|た|ます|なかった)/u', 'ら抜き言葉です。',
        fn($s) => preg_replace('/れ/u', 'られ', $s, 1));
    if (preg_match_all('/[^。！？\n]+[。！？]?/u', $text, $m, PREG_OFFSET_CAPTURE)) {
        foreach ($m[0] as [$sen, $off]) {
            $st = $cp($off);
            $n = mb_strlen($sen, 'UTF-8');
            if ($n > 100) {
                $put($st, $st + $n, '一文が長すぎます(100 字を超えています)。');
            } elseif (mb_substr_count($sen, '、', 'UTF-8') >= 5) {
                $put($st, $st + $n, '読点(、)が多すぎます。');
            }
        }
    }
    $pos = 0;
    foreach (explode("\n", $text) as $line) {
        $chars = preg_split('//u', $line, -1, PREG_SPLIT_NO_EMPTY);
        foreach ([['「', '」'], ['『', '』']] as [$o, $c]) {
            $stack = [];
            foreach ($chars as $i => $ch) {
                if ($ch === $o) {
                    $stack[] = $i;
                } elseif ($ch === $c) {
                    if ($stack) {
                        array_pop($stack);
                    } else {
                        $put($pos + $i, $pos + $i + 1, 'カギ括弧が閉じられていません(対応する開きがありません)。');
                    }
                }
            }
            foreach ($stack as $i) {
                $put($pos + $i, $pos + $i + 1, 'カギ括弧が閉じられていません。');
            }
        }
        $pos += count($chars) + 1;
    }
    $rx('/\.{3,}|・{3,}|．{3,}/u', '三点リーダーは「…」を使います。', '……');
    $rx('/(?<!…)…(?!…)/u', '「…」は 2 つ重ねて「……」と書くのが一般的です。', '……');
    return $out;
}

function proofread(string $text): array
{
    $plain = preg_replace_callback('/^(?:!?\[\[[^\]\n]*\]\]|［挿絵[:：][^］\n]*］)$/mu', fn($m) => str_repeat('x', mb_strlen($m[0], 'UTF-8')), $text);
    $issues = proof_builtin($plain);
    usort($issues, fn($a, $b) => [$a['start'], -$a['end']] <=> [$b['start'], -$b['end']]);
    $out = [];
    $last = -1;
    foreach ($issues as $it) {
        if ($it['start'] >= $last) {
            $out[] = $it;
            $last = $it['end'];
        }
    }
    return $out;
}

// ---- import (txt / md / docx)
function import_file(string $name, string $raw): string
{
    $ext = strtolower(pathinfo($name, PATHINFO_EXTENSION));
    if (in_array($ext, ['txt', 'md', 'markdown', 'text'], true)) {
        if (substr($raw, 0, 3) === "\xEF\xBB\xBF") {
            $raw = substr($raw, 3);
        }
        if (mb_check_encoding($raw, 'UTF-8')) {
            return $raw;
        }
        foreach (['SJIS-win', 'UTF-16'] as $enc) {
            $t = @mb_convert_encoding($raw, 'UTF-8', $enc);
            if ($t !== false && mb_check_encoding($t, 'UTF-8')) {
                return $t;
            }
        }
        return mb_convert_encoding($raw, 'UTF-8', 'UTF-8');
    }
    if ($ext === 'docx') {
        $tmp = tempnam(sys_get_temp_dir(), 'ccad');
        file_put_contents($tmp, $raw);
        $z = new ZipArchive();
        if ($z->open($tmp) !== true) {
            unlink($tmp);
            throw new RuntimeException('docx を開けませんでした');
        }
        $xml = (string)$z->getFromName('word/document.xml');
        $z->close();
        unlink($tmp);
        $doc = new DOMDocument();
        $doc->loadXML($xml, LIBXML_NONET);
        $ns = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
        $paras = [];
        foreach ($doc->getElementsByTagNameNS($ns, 'p') as $p) {
            $t = '';
            foreach ($p->getElementsByTagNameNS($ns, 't') as $n) {
                $t .= $n->textContent;
            }
            $paras[] = $t;
        }
        return implode("\n", $paras);
    }
    if ($ext === 'pdf') {
        throw new RuntimeException('PDF の読み込みには対応していません。txt・md・docx を使ってください。');
    }
    throw new RuntimeException('読み込めるのは txt・md・docx です。');
}

// ---- EPUB (same layout as CCA Generator's story.py to_epub)
function x($s): string
{
    return htmlspecialchars((string)$s, ENT_XML1 | ENT_QUOTES, 'UTF-8');
}

function ruby_html(string $s): string
{
    $s = x($s);
    $s = preg_replace('/[|｜]([^《]+)《([^》]+)》/u', '<ruby>$1<rt>$2</rt></ruby>', $s);
    $s = preg_replace('/([\x{4e00}-\x{9fff}々]+)《([^》]+)》/u', '<ruby>$1<rt>$2</rt></ruby>', $s);
    $s = preg_replace('/《《([^》]+)》》/u', '<em class="sesame">$1</em>', $s);
    return preg_replace_callback('/\[\[((?:大|小|太|斜|下|消|\d{2,3}%)+):([^\]\n]+)\]\]/u', function ($m) {
        $k = $m[1];
        $st = [];
        if (preg_match('/大|小|\d{2,3}%/u', $k, $z)) {
            $v = $z[0] === '大' ? 1.5 : ($z[0] === '小' ? 0.7 : min(4, max(0.3, ((int)$z[0]) / 100)));
            $st[] = 'font-size:' . $v . 'em';
        }
        if (mb_strpos($k, '太') !== false) {
            $st[] = 'font-weight:bold';
        }
        if (mb_strpos($k, '斜') !== false) {
            $st[] = 'font-style:italic';
        }
        $ln = [];
        if (mb_strpos($k, '下') !== false) {
            $ln[] = 'underline';
        }
        if (mb_strpos($k, '消') !== false) {
            $ln[] = 'line-through';
        }
        if ($ln) {
            $st[] = 'text-decoration:' . implode(' ', $ln);
        }
        return '<span style="' . implode(';', $st) . '">' . $m[2] . '</span>';
    }, $s);
}

function to_epub(string $title, string $author, array $paras, bool $vertical, array $images): string
{
    $uid = 'cca-' . gmdate('YmdHis');
    $body = [];
    $toc = [];
    foreach ($paras as $i => $p) {
        $t = $p['type'] ?? 'p';
        $tx = (string)($p['text'] ?? '');
        if ($t === 'h1' || $t === 'h2') {
            $toc[] = ["h$i", $tx];
            $body[] = "<$t id=\"h$i\">" . ruby_html($tx) . "</$t>";
        } elseif ($t === 'img' && !empty($images[$tx])) {
            $body[] = '<p class="img"><img src="images/' . x($tx) . '" alt=""/></p>';
        } elseif ($t === 'br') {
            $body[] = '<p class="br">&#160;</p>';
        } else {
            $body[] = '<p>' . ruby_html($tx) . '</p>';
        }
    }
    $css = 'html{' . ($vertical ? 'writing-mode:vertical-rl;-epub-writing-mode:vertical-rl' : '') . '}body{line-height:1.8}p{margin:0;text-indent:1em}h1,h2{font-weight:bold;text-indent:0;margin:1.5em 0}'
        . 'p.br{height:1em}p.img{text-indent:0;text-align:center}img{max-width:100%;max-height:100%}ruby rt{font-size:.5em}em.sesame{font-style:normal;text-emphasis:filled sesame}';
    $xhtml = '<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="ja">'
        . '<head><title>' . x($title) . '</title><link rel="stylesheet" href="style.css" type="text/css"/></head><body>' . implode("\n", $body) . '</body></html>';
    $tocs = $toc ?: [['', $title]];
    $nav = '<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>toc</title></head><body><nav epub:type="toc"><ol>'
        . implode('', array_map(fn($a) => '<li><a href="book.xhtml#' . $a[0] . '">' . x($a[1]) . '</a></li>', $tocs)) . '</ol></nav></body></html>';
    $man = '';
    $i = 0;
    foreach ($images as $n => $_) {
        $man .= '<item id="im' . $i++ . '" href="images/' . x($n) . '" media-type="' . (str_ends_with((string)$n, 'png') ? 'image/png' : 'image/jpeg') . '"/>';
    }
    $opf = '<?xml version="1.0" encoding="UTF-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid" xml:lang="ja">'
        . '<metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="uid">' . $uid . '</dc:identifier><dc:title>' . x($title) . '</dc:title>'
        . '<dc:creator>' . x($author) . '</dc:creator><dc:language>ja</dc:language><meta property="dcterms:modified">' . gmdate('Y-m-d\TH:i:s\Z') . '</meta></metadata>'
        . '<manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="css" href="style.css" media-type="text/css"/>'
        . '<item id="book" href="book.xhtml" media-type="application/xhtml+xml"/>' . $man . '</manifest>'
        . '<spine page-progression-direction="' . ($vertical ? 'rtl' : 'ltr') . '"><itemref idref="book"/></spine></package>';
    $cont = '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles>'
        . '<rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>';
    $tmp = tempnam(sys_get_temp_dir(), 'ccae');
    $z = new ZipArchive();
    $z->open($tmp, ZipArchive::OVERWRITE);
    $z->addFromString('mimetype', 'application/epub+zip');
    $z->setCompressionName('mimetype', ZipArchive::CM_STORE);
    $z->addFromString('META-INF/container.xml', $cont);
    $z->addFromString('OEBPS/content.opf', $opf);
    $z->addFromString('OEBPS/nav.xhtml', $nav);
    $z->addFromString('OEBPS/book.xhtml', $xhtml);
    $z->addFromString('OEBPS/style.css', $css);
    foreach ($images as $n => $d) {
        $parts = explode(',', (string)$d, 2);
        $z->addFromString('OEBPS/images/' . $n, (string)base64_decode(end($parts)));
    }
    $z->close();
    $data = (string)file_get_contents($tmp);
    unlink($tmp);
    return $data;
}

// ---- per-user JSON storage
function ujson_read(array $u, string $name, $def)
{
    $p = user_data_dir($u) . '/' . $name;
    $d = is_file($p) ? json_decode((string)file_get_contents($p), true) : null;
    return $d ?? $def;
}

function ujson_write(array $u, string $name, $data): void
{
    $p = user_data_dir($u) . '/' . $name;
    file_put_contents($p . '.tmp', json_encode($data, JSON_UNESCAPED_UNICODE), LOCK_EX);
    rename($p . '.tmp', $p);
}

function safe_id($s): string
{
    $s = mb_substr(preg_replace('/[^0-9A-Za-z_\-\x{3040}-\x{30ff}\x{3400}-\x{9fff}]/u', '_', trim((string)$s)), 0, 64);
    return $s !== '' ? $s : ('p' . date('Ymd_His'));
}

// ---- temporary saves of the text editor (kind = manuscript)
function ms_items(array $u): array
{
    $d = user_data_dir($u, 'manuscript');
    $out = [];
    foreach (glob($d . '/*.json') ?: [] as $p) {
        $j = json_decode((string)file_get_contents($p), true);
        $out[] = ['id' => basename($p, '.json'), 'title' => $j['title'] ?? basename($p, '.json'), 'mtime' => filemtime($p)];
    }
    usort($out, fn($a, $b) => $b['mtime'] <=> $a['mtime']);
    return $out;
}

// ---- edit history (kind = manuscript / image)
const HIST_MAX_AUTO = 30;
const HIST_KINDS = ['manuscript', 'image'];
const HIST_FILES = ['thumb.jpg', 'img.png', 'orig.png'];
const HIST_LAYER_RE = '/^L\d{1,9}(_o)?\.png$/';
const HIST_MAX_LAYERS = 400;

function hist_kind($k): string
{
    $k = (string)($k ?? '');
    if ($k === '') {
        return 'manuscript';
    }
    if (!in_array($k, HIST_KINDS, true)) {
        throw new RuntimeException('この機能は使えません');
    }
    return $k;
}

// the text editor keeps its old folder; the other kinds have their own folders
function hist_root(array $u, string $kind = 'manuscript'): string
{
    return user_data_dir($u, $kind === 'manuscript' ? 'edit_history' : 'edit_history_' . $kind);
}

function hist_dir(array $u, string $id, string $kind = 'manuscript'): string
{
    if (!preg_match('/^[0-9A-Za-z_-]{6,64}$/', $id)) {
        throw new RuntimeException('一時保存が見つかりません');
    }
    return hist_root($u, $kind) . '/' . $id;
}

function hist_entry(string $d, string $kind = 'manuscript'): ?array
{
    $m = is_file("$d/meta.json") ? json_decode((string)file_get_contents("$d/meta.json"), true) : null;
    if (!is_array($m)) {
        return null;
    }
    $bytes = 0;
    foreach (glob("$d/*") ?: [] as $f) {
        $bytes += filesize($f);
    }
    return ['id' => basename($d), 'kind' => $kind, 'name' => (string)($m['name'] ?? ''), 'auto' => !empty($m['auto']), 'title' => (string)($m['title'] ?? ''),
        'info' => is_array($m['info'] ?? null) ? $m['info'] : (object)[], 'created' => (float)($m['created'] ?? 0), 'updated' => (float)($m['updated'] ?? 0),
        'thumb' => is_file("$d/thumb.jpg"), 'bytes' => $bytes];
}

function hist_list(array $u, string $kind = 'manuscript'): array
{
    $out = [];
    foreach (glob(hist_root($u, $kind) . '/*', GLOB_ONLYDIR) ?: [] as $d) {
        $e = hist_entry($d, $kind);
        if ($e) {
            $out[] = $e;
        }
    }
    usort($out, fn($a, $b) => $b['updated'] <=> $a['updated']);
    return $out;
}

// files of an image entry: the picture (img.png, orig.png) and the layers (L<id>.png, L<id>_o.png)
function hist_files(string $d): array
{
    $out = [];
    foreach (['img.png', 'orig.png'] as $n) {
        if (is_file("$d/$n")) {
            $out[] = $n;
        }
    }
    $layers = [];
    foreach (scandir($d) ?: [] as $n) {
        if (preg_match(HIST_LAYER_RE, $n)) {
            $layers[] = $n;
        }
    }
    sort($layers);
    return array_merge($out, $layers);
}

function hist_file_path(array $u, string $kind, string $id, string $name): string
{
    if (!in_array($name, HIST_FILES, true) && !preg_match(HIST_LAYER_RE, $name)) {
        throw new RuntimeException('ファイルが見つかりません');
    }
    $p = hist_dir($u, $id, $kind) . '/' . $name;
    if (!is_file($p)) {
        throw new RuntimeException('ファイルが見つかりません');
    }
    return $p;
}

function rrmdir(string $d): void
{
    foreach (glob("$d/*") ?: [] as $f) {
        is_dir($f) ? rrmdir($f) : unlink($f);
    }
    @rmdir($d);
}

function is_png_file(string $p): bool
{
    $h = @file_get_contents($p, false, null, 0, 8);
    return $h === "\x89PNG\r\n\x1a\n";
}

function hist_save(array $u, array $f, array $files): array
{
    $kind = hist_kind($f['kind'] ?? '');
    $text = (string)($f['data'] ?? '{}');
    if (strlen($text) > 64 * 1024 * 1024 || json_decode($text) === null) {
        throw new RuntimeException('一時保存の中身が正しくありません');
    }
    // the layers of the image editor (sent as file:L<id>.png); PHP drops files over max_file_uploads, so that is checked here
    $layers = [];
    foreach ($files as $k => $fl) {
        if (!is_array($fl) || !isset($fl['tmp_name']) || is_array($fl['tmp_name'])) {
            continue;
        }
        if (!str_starts_with((string)$k, 'file:')) {
            continue;
        }
        $n = basename((string)($fl['name'] ?? ''));
        if ($kind !== 'image' || !preg_match(HIST_LAYER_RE, $n) || ($fl['error'] ?? 1) !== UPLOAD_ERR_OK || !is_uploaded_file($fl['tmp_name']) || !is_png_file($fl['tmp_name'])) {
            throw new RuntimeException('PNG の画像ではありません');
        }
        $layers[$n] = $fl['tmp_name'];
    }
    if ($kind === 'image') {
        // every image layer of the data must have arrived (PHP drops the files over max_file_uploads without an error)
        $dj = json_decode($text, true);
        $want = 0;
        foreach ((array)($dj['layers'] ?? []) as $l) {
            if (is_array($l) && ($l['kind'] ?? '') === 'image') {
                $want++;
            }
        }
        $got = count(array_filter(array_keys($layers), fn($n) => !str_ends_with($n, '_o.png')));
        if ($got < $want) {
            $maxUp = (int)ini_get('max_file_uploads');
            throw new RuntimeException("レイヤーの画像が一部届きませんでした。サーバーの php.ini の max_file_uploads(今は $maxUp)と post_max_size・upload_max_filesize を増やしてください。");
        }
    }
    if (count($layers) > HIST_MAX_LAYERS) {
        throw new RuntimeException('PNG の画像ではありません');
    }
    $up = function (string $k) use ($files): ?string {
        $fl = $files[$k] ?? null;
        return is_array($fl) && !empty($fl['tmp_name']) && !is_array($fl['tmp_name']) && ($fl['error'] ?? 1) === UPLOAD_ERR_OK && is_uploaded_file($fl['tmp_name']) ? $fl['tmp_name'] : null;
    };
    $img = $up('img');
    $orig = $up('orig');
    if ($kind === 'image') {
        if (!$layers && !($img && is_png_file($img))) {
            throw new RuntimeException('PNG の画像ではありません');
        }
        if ($orig && !is_png_file($orig)) {
            throw new RuntimeException('PNG の画像ではありません');
        }
    } else {
        $img = $orig = null;
    }
    $auto = ($f['auto'] ?? '') === '1';
    $id = (string)($f['id'] ?? '');
    $old = null;
    $root = hist_root($u, $kind);
    if ($auto && $id && preg_match('/^[0-9A-Za-z_-]{6,64}$/', $id) && is_dir("$root/$id")) {
        $old = json_decode((string)@file_get_contents("$root/$id/meta.json"), true);
        if (!is_array($old) || empty($old['auto'])) {
            $old = null;
            $id = '';
        }
    } else {
        $id = '';
    }
    if (!$id) {
        $id = date('Ymd-His') . '-' . bin2hex(random_bytes(3));
    }
    $d = "$root/$id";
    if (!is_dir($d)) {
        mkdir($d, 0700, true);
    }
    file_put_contents("$d/data.json", $text);
    if ($t = $up('thumb')) {
        move_uploaded_file($t, "$d/thumb.jpg");
    }
    if ($img) {
        move_uploaded_file($img, "$d/img.png");
    }
    if ($orig) {
        move_uploaded_file($orig, "$d/orig.png");
    }
    if ($layers) {
        foreach (scandir($d) ?: [] as $n) {
            if (preg_match(HIST_LAYER_RE, $n) && !isset($layers[$n])) {
                unlink("$d/$n");
            }
        }
        foreach ($layers as $n => $tmp) {
            move_uploaded_file($tmp, "$d/$n");
        }
    }
    $info = json_decode((string)($f['info'] ?? '{}'), true);
    $now = microtime(true);
    $meta = ['name' => mb_substr(trim((string)($f['name'] ?? '')), 0, 80) ?: ($old['name'] ?? ''), 'auto' => $auto, 'title' => mb_substr((string)($f['title'] ?? ''), 0, 200),
        'info' => is_array($info) ? $info : [], 'created' => $old['created'] ?? $now, 'updated' => $now];
    file_put_contents("$d/meta.json", json_encode($meta, JSON_UNESCAPED_UNICODE));
    if ($auto) {
        $autos = array_values(array_filter(hist_list($u, $kind), fn($e) => $e['auto']));
        foreach (array_slice($autos, HIST_MAX_AUTO) as $e) {
            rrmdir("$root/" . $e['id']);
        }
    }
    return hist_entry($d, $kind);
}

// ---- image editor: the recommended text templates (the same as CCA Generator) and the watermark list
function text_styles_builtin(): array
{
    return [
        ['白文字・黒縁(標準)', ['color' => '#ffffff', 'stroke' => '#000000', 'strokeWidth' => 0.08, 'strokeDx' => 0, 'strokeDy' => 0, 'strokeAlpha' => 1, 'bgAlpha' => 0]],
        ['黄色・黒縁(バラエティ)', ['color' => '#ffe600', 'stroke' => '#000000', 'strokeWidth' => 0.12, 'strokeDx' => 0, 'strokeDy' => 0, 'strokeAlpha' => 1, 'bgAlpha' => 0]],
        ['白文字・右下に影', ['color' => '#ffffff', 'stroke' => '#000000', 'strokeWidth' => 0.05, 'strokeDx' => 0.06, 'strokeDy' => 0.06, 'strokeAlpha' => 0.6, 'strokeBlur' => 0.04, 'bgAlpha' => 0]],
        ['黒文字・白縁', ['color' => '#111111', 'stroke' => '#ffffff', 'strokeWidth' => 0.1, 'strokeDx' => 0, 'strokeDy' => 0, 'strokeAlpha' => 1, 'bgAlpha' => 0]],
        ['字幕(半透明の黒帯)', ['color' => '#ffffff', 'stroke' => '#000000', 'strokeWidth' => 0, 'bg' => '#000000', 'bgAlpha' => 0.55, 'bgPadX' => 0.5, 'bgPadY' => 0.2, 'bgOffX' => 0, 'bgOffY' => 0, 'bgRadius' => 0.35]],
        ['ニュース風(青帯)', ['color' => '#ffffff', 'stroke' => '#000000', 'strokeWidth' => 0, 'bg' => '#1450a0', 'bgAlpha' => 0.9, 'bgPadX' => 0.6, 'bgPadY' => 0.25, 'bgOffX' => 0, 'bgOffY' => 0]],
        ['強調(赤・白縁)', ['color' => '#ff2a2a', 'stroke' => '#ffffff', 'strokeWidth' => 0.12, 'strokeDx' => 0, 'strokeDy' => 0, 'strokeAlpha' => 1, 'bgAlpha' => 0]],
        ['かわいい(白・ピンク縁)', ['color' => '#ffffff', 'stroke' => '#ff6fb5', 'strokeWidth' => 0.14, 'strokeDx' => 0, 'strokeDy' => 0, 'strokeAlpha' => 1, 'bgAlpha' => 0]],
        ['ネオン(水色・青い光)', ['color' => '#e6ffff', 'stroke' => '#0a6cff', 'strokeWidth' => 0.15, 'strokeDx' => 0, 'strokeDy' => 0, 'strokeAlpha' => 1, 'strokeBlur' => 0.07, 'bgAlpha' => 0]],
        ['映画字幕(薄い黄・細い縁)', ['color' => '#fff4b0', 'stroke' => '#000000', 'strokeWidth' => 0.04, 'strokeDx' => 0, 'strokeDy' => 0, 'strokeAlpha' => 1, 'bgAlpha' => 0]],
        ['見出し(白・大きな影)', ['color' => '#ffffff', 'stroke' => '#000000', 'strokeWidth' => 0.1, 'strokeDx' => 0.05, 'strokeDy' => 0.08, 'strokeAlpha' => 0.85, 'strokeBlur' => 0.05, 'bgAlpha' => 0, 'size' => 0.12]],
        ['テロップ(黒帯・黄色文字)', ['color' => '#ffd800', 'stroke' => '#000000', 'strokeWidth' => 0, 'bg' => '#000000', 'bgAlpha' => 0.8, 'bgPadX' => 0.6, 'bgPadY' => 0.25, 'bgOffX' => 0, 'bgOffY' => 0, 'bgRadius' => 1]],
    ];
}

function wm_list(string $dir): array
{
    $items = [];
    foreach (glob($dir . '/*.png') ?: [] as $p) {
        $items[] = [filemtime($p), basename($p)];
    }
    usort($items, fn($a, $b) => $b[0] <=> $a[0]);
    return array_map(fn($x) => ['name' => $x[1], 'value' => $x[1] . ' [cca_wm]'], $items);
}

// ---- language
function lang_info(array $u, ?string $choice = null): array
{
    $packs = [['code' => 'ja', 'name' => '日本語']];
    $loc = __DIR__ . '/../ui/locales';
    foreach (glob($loc . '/*/cca_panel.json') ?: [] as $p) {
        $code = basename(dirname($p));
        if ($code === 'ja') {
            continue;
        }
        $j = json_decode((string)file_get_contents($p), true);
        $packs[] = ['code' => $code, 'name' => (string)($j['_meta']['name'] ?? $code)];
    }
    $codes = array_column($packs, 'code');
    if ($choice === null) {
        $choice = (string)($u['lang'] ?? 'auto');
    }
    $lang = 'ja';
    if ($choice !== 'auto' && in_array($choice, $codes, true)) {
        $lang = $choice;
    } elseif ($choice === 'auto') {
        $al = strtolower(substr((string)($_SERVER['HTTP_ACCEPT_LANGUAGE'] ?? 'ja'), 0, 2));
        $lang = in_array($al, $codes, true) ? $al : ($al === 'ja' ? 'ja' : (in_array('en', $codes, true) ? 'en' : 'ja'));
    }
    $strings = [];
    if ($lang !== 'ja' && is_file("$loc/$lang/cca_panel.json")) {
        $strings = json_decode((string)file_get_contents("$loc/$lang/cca_panel.json"), true)['strings'] ?? [];
    }
    return ['choice' => $choice, 'lang' => $lang, 'packs' => $packs, 'strings' => (object)$strings];
}

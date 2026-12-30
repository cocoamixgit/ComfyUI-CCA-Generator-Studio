<?php
declare(strict_types=1);

// Same file layout as CCA Generator's shelf (cca/shelf.py):
//   <series>/_series.json, <series>/<work>.json (settings), <work>.txt (text editor), <work>.ai.txt (story generator), _tags.json at the root.
class Shelf
{
    const SERIES = '_series.json';
    const LOOSE = '_loose';
    const TAGS = '_tags.json';
    const META_KEYS = ['summary', 'characters', 'next', 'theme', 'genre', 'status', 'tags', 'parent'];
    const DEFAULT_TAGS = [['id' => 'main', 'name' => 'メインストーリー', 'color' => '#2f6fdb'], ['id' => 'side', 'name' => '番外編', 'color' => '#d9822b'],
        ['id' => 'draft', 'name' => '下書き', 'color' => '#7b8794'], ['id' => 'writing', 'name' => '執筆中', 'color' => '#e0b400'],
        ['id' => 'revise', 'name' => '手直し中', 'color' => '#8a5cf6'], ['id' => 'done', 'name' => '完成', 'color' => '#2f9e5b'],
        ['id' => 'published', 'name' => '公開済み', 'color' => '#1aa6b7'], ['id' => 'hold', 'name' => '保留・没案', 'color' => '#d64550']];

    private ShelfStore $s;

    public function __construct(ShelfStore $s)
    {
        $this->s = $s;
    }

    public static function safe($name, string $fallback = 'untitled'): string
    {
        $s = preg_replace('/[<>:"\/\\\\|?*\x00-\x1f]/u', '_', trim((string)$name));
        $s = trim(mb_substr(trim((string)$s, ' .'), 0, 60), ' .');
        return $s !== '' ? $s : $fallback;
    }

    private static function sid($sid): string
    {
        return self::safe($sid, self::LOOSE);
    }

    private function readJson(string $dir, string $name)
    {
        $t = $this->s->read($dir, $name);
        if ($t === null) {
            return null;
        }
        $d = json_decode($t, true);
        if (!is_array($d)) {
            throw new RuntimeException("読み込めないファイルです: $dir/$name");
        }
        return $d;
    }

    private function writeJson(string $dir, string $name, $data, bool $pretty = false): void
    {
        $f = JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | ($pretty ? JSON_PRETTY_PRINT : 0);
        $this->s->write($dir, $name, json_encode($data, $f));
    }

    private static function txtName(string $wid, string $part): string
    {
        return $part === 'story' ? "$wid.ai.txt" : "$wid.txt";
    }

    private function writeWork(string $sid, string $wid, array $w): void
    {
        $out = $w;
        foreach (['story', 'manuscript'] as $part) {
            $d = $out[$part] ?? null;
            if (!is_array($d) || !array_key_exists('text', $d)) {
                continue;
            }
            $name = self::txtName($wid, $part);
            $this->s->write($sid, $name, (string)($d['text'] ?? ''));
            $this->s->delete($sid, "$wid.$part.txt");
            unset($d['text']);
            $d['text_file'] = $name;
            $out[$part] = $d;
        }
        $this->writeJson($sid, "$wid.json", $out, true);
    }

    private function withText(string $sid, array $w): array
    {
        foreach (['story', 'manuscript'] as $part) {
            $d = $w[$part] ?? null;
            if (is_array($d) && !array_key_exists('text', $d) && !empty($d['text_file'])) {
                $t = $this->s->read($sid, basename((string)$d['text_file']));
                $w[$part]['text'] = $t === null ? '' : str_replace(["\r\n", "\r"], "\n", $t);
            }
        }
        return $w;
    }

    private static function seriesDefault(string $title = ''): array
    {
        return ['cca_shelf' => 1, 'title' => $title, 'author' => '', 'genre' => '', 'theme' => '', 'world' => '', 'summary' => '', 'characters' => '', 'next' => '',
            'setting' => null, 'lorebook' => [], 'created' => microtime(true), 'works' => []];
    }

    private function loadSeries(string $sid): array
    {
        $d = self::seriesDefault();
        $x = $this->readJson($sid, self::SERIES);
        if (is_array($x)) {
            $d = array_merge($d, $x);
        } elseif ($sid === self::LOOSE) {
            $d['title'] = '';
        }
        return $d;
    }

    private static function entry(string $wid, array $w): array
    {
        $m = $w['meta'] ?? [];
        return ['id' => $wid, 'title' => $w['title'] ?? $wid, 'no' => (int)($w['no'] ?? 0), 'summary' => $m['summary'] ?? '', 'next' => $m['next'] ?? '',
            'chars' => (int)($m['chars'] ?? 0), 'updated' => (float)($m['updated'] ?? 0), 'last' => (string)($m['last'] ?? ''), 'has_story' => !empty($w['story']),
            'has_ms' => !empty($w['manuscript']), 'tags' => array_values(array_map('strval', array_filter($m['tags'] ?? []))), 'parent' => (string)($m['parent'] ?? '')];
    }

    private static function sortWorks(array &$ents): void
    {
        usort($ents, fn($a, $b) => [($a['no'] ?? 0), $a['id']] <=> [($b['no'] ?? 0), $b['id']]);
    }

    private function sync(string $sid): array
    {
        $d = $this->loadSeries($sid);
        $have = [];
        foreach ($d['works'] ?? [] as $e) {
            if (is_array($e) && !empty($e['id'])) {
                $have[$e['id']] = $e;
            }
        }
        $out = [];
        $changed = false;
        $names = [];
        foreach ($this->s->files($sid) as $f) {
            if (str_ends_with($f, '.json') && $f !== self::SERIES) {
                $names[] = substr($f, 0, -5);
            }
        }
        sort($names);
        foreach ($names as $wid) {
            if (isset($have[$wid])) {
                $out[] = $have[$wid];
                continue;
            }
            try {
                $w = $this->readJson($sid, "$wid.json");
                if (is_array($w)) {
                    $out[] = self::entry($wid, $w);
                    $changed = true;
                }
            } catch (Throwable $e) {
            }
        }
        if (count($out) !== count($have)) {
            $changed = true;
        }
        self::sortWorks($out);
        $d['works'] = $out;
        if ($changed && $this->s->isDir($sid)) {
            $this->writeJson($sid, self::SERIES, $d);
        }
        return $d;
    }

    public function listAll(): array
    {
        $series = [];
        foreach ($this->s->dirs() as $name) {
            $d = $this->sync($name);
            $series[] = ['id' => $name, 'title' => ($d['title'] ?? '') ?: ($name === self::LOOSE ? '(シリーズに入れていない話)' : $name), 'author' => $d['author'] ?? '',
                'count' => count($d['works']), 'loose' => $name === self::LOOSE, 'tags' => $d['tags'] ?? []];
        }
        return ['root' => $this->s->label(), 'default' => $this->s->label(), 'exists' => true, 'series' => $series, 'tags' => $this->loadTags(), 'default_tags' => self::DEFAULT_TAGS];
    }

    public function getSeries($sid): array
    {
        $sid = self::sid($sid);
        $d = $this->sync($sid);
        $d['id'] = $sid;
        return $d;
    }

    public function saveSeries($sid, $data): string
    {
        $data = is_array($data) ? $data : [];
        if (!$sid) {
            $base = self::safe($data['title'] ?? '', '新しいシリーズ');
            $sid = $base;
            $n = 2;
            while ($this->s->isDir($sid)) {
                $sid = $base . '_' . $n++;
            }
        }
        $sid = self::sid($sid);
        $d = $this->loadSeries($sid);
        foreach (['title', 'author', 'genre', 'theme', 'world', 'summary', 'characters', 'next'] as $k) {
            if (array_key_exists($k, $data)) {
                $d[$k] = (string)($data[$k] ?? '');
            }
        }
        if (isset($data['tags']) && is_array($data['tags'])) {
            $d['tags'] = array_values(array_map('strval', array_filter($data['tags'])));
        }
        if (array_key_exists('setting', $data)) {
            $d['setting'] = $data['setting'];
        }
        if (isset($data['lorebook']) && is_array($data['lorebook'])) {
            $d['lorebook'] = $data['lorebook'];
        }
        $d['updated'] = microtime(true);
        $this->writeJson($sid, self::SERIES, $d);
        return $sid;
    }

    public function deleteSeries($sid): bool
    {
        $sid = self::sid($sid);
        $d = $this->sync($sid);
        if ($d['works']) {
            throw new RuntimeException('話が残っているシリーズは消せません。先に、中の話を削除するか、別のシリーズへ移してください。');
        }
        $this->s->delete($sid, self::SERIES);
        $this->s->rmdir($sid);
        return true;
    }

    public function loadWork($sid, $wid): array
    {
        $sid = self::sid($sid);
        $w = $this->readJson($sid, self::safe($wid) . '.json');
        if (!is_array($w)) {
            throw new RuntimeException('話が見つかりません');
        }
        return $this->withText($sid, $w);
    }

    public function saveWork($sid, $wid, $part, $payload): string
    {
        if (!in_array($part, ['story', 'manuscript'], true)) {
            throw new RuntimeException('part');
        }
        $payload = is_array($payload) ? $payload : [];
        $sid = self::sid($sid);
        $s = $this->sync($sid);
        $w = null;
        if ($wid) {
            $wid = self::safe($wid);
            try {
                $w = $this->loadWork($sid, $wid);
            } catch (Throwable $e) {
                $w = null;
            }
        }
        if ($w === null) {
            $nos = array_map(fn($e) => (int)($e['no'] ?? 0), $s['works']);
            $no = (int)($payload['no'] ?? 0) ?: ((int)max($nos ?: [0]) + 1);
            $title = (string)(($payload['title'] ?? '') ?: '無題の話');
            $have = array_flip($this->s->files($sid));
            $wid = sprintf('%02d_%s', $no, self::safe($title, 'work'));
            $n = 2;
            while (isset($have["$wid.json"])) {
                $wid = sprintf('%02d_%s_%d', $no, self::safe($title, 'work'), $n++);
            }
            $w = ['cca_shelf' => 1, 'title' => $title, 'no' => $no, 'meta' => [], 'story' => null, 'manuscript' => null];
        }
        if (!empty($payload['title'])) {
            $w['title'] = (string)$payload['title'];
        }
        $meta = is_array($w['meta'] ?? null) ? $w['meta'] : [];
        foreach (self::META_KEYS as $k) {
            if (is_array($payload['meta'] ?? null) && array_key_exists($k, $payload['meta'])) {
                $meta[$k] = $payload['meta'][$k];
            }
        }
        if (array_key_exists('chars', $payload) && $payload['chars'] !== null) {
            $meta['chars'] = (int)$payload['chars'];
        }
        $meta['updated'] = microtime(true);
        $meta['last'] = $part;
        $w['meta'] = $meta;
        $w[$part] = $payload['data'] ?? null;
        $this->writeWork($sid, $wid, $w);
        $ser = $this->loadSeries($sid);
        $ents = array_values(array_filter($ser['works'] ?? [], fn($e) => ($e['id'] ?? '') !== $wid));
        $ents[] = self::entry($wid, $w);
        self::sortWorks($ents);
        $ser['works'] = $ents;
        $this->writeJson($sid, self::SERIES, $ser);
        return $wid;
    }

    private static function hex6($v): string
    {
        $v = (string)$v;
        return preg_match('/^#[0-9a-fA-F]{6}$/', $v) ? $v : '';
    }

    public function loadTags(): array
    {
        try {
            $t = $this->readJson('', self::TAGS);
            if (!is_array($t)) {
                return self::DEFAULT_TAGS;
            }
            $out = [];
            foreach ($t as $x) {
                if (is_array($x) && !empty($x['id'])) {
                    $out[] = ['id' => (string)$x['id'], 'name' => (string)($x['name'] ?? ''), 'color' => (string)($x['color'] ?? '#888888'),
                        'fg' => self::hex6($x['fg'] ?? ''), 'on' => self::hex6($x['on'] ?? ''), 'onfg' => self::hex6($x['onfg'] ?? '')];
                }
            }
            return $out;
        } catch (Throwable $e) {
            return self::DEFAULT_TAGS;
        }
    }

    public function saveTags($tags): array
    {
        $out = [];
        $seen = [];
        foreach (is_array($tags) ? $tags : [] as $i => $x) {
            if (!is_array($x) || trim((string)($x['name'] ?? '')) === '') {
                continue;
            }
            $tid = trim((string)($x['id'] ?? '')) ?: ('t' . (int)(microtime(true) * 1000) . count($out));
            $tid = self::safe($tid, 'tag');
            while (isset($seen[$tid])) {
                $tid .= '_';
            }
            $seen[$tid] = 1;
            $col = (string)($x['color'] ?? '');
            $out[] = ['id' => $tid, 'name' => mb_substr(trim((string)$x['name']), 0, 30), 'color' => preg_match('/^#[0-9a-fA-F]{6}$/', $col) ? $col : '#888888',
                'fg' => self::hex6($x['fg'] ?? ''), 'on' => self::hex6($x['on'] ?? ''), 'onfg' => self::hex6($x['onfg'] ?? '')];
        }
        $this->writeJson('', self::TAGS, $out);
        return $out;
    }

    public function setMeta($sid, $wid, $meta): bool
    {
        $sid = self::sid($sid);
        $wid = self::safe($wid);
        $w = $this->readJson($sid, "$wid.json");
        if (!is_array($w)) {
            throw new RuntimeException('話が見つかりません');
        }
        $m = is_array($w['meta'] ?? null) ? $w['meta'] : [];
        $meta = is_array($meta) ? $meta : [];
        if (array_key_exists('parent', $meta)) {
            $par = (string)($meta['parent'] ?? '');
            if ($par !== '') {
                if ($par === $wid) {
                    throw new RuntimeException('自分自身を元の話にはできません。');
                }
                $ents = [];
                foreach ($this->sync($sid)['works'] as $e) {
                    $ents[$e['id']] = $e;
                }
                $cur = $par;
                for ($i = 0; $i < 200 && $cur !== ''; $i++) {
                    if ($cur === $wid) {
                        throw new RuntimeException('つながりがぐるぐる回ってしまうため、その話は元にできません。');
                    }
                    $cur = (string)($ents[$cur]['parent'] ?? '');
                }
            }
            $m['parent'] = $par;
        }
        if (isset($meta['tags']) && is_array($meta['tags'])) {
            $m['tags'] = array_values(array_map('strval', array_filter($meta['tags'])));
        }
        foreach (['summary', 'characters', 'next', 'theme', 'genre', 'status'] as $k) {
            if (array_key_exists($k, $meta)) {
                $m[$k] = $meta[$k];
            }
        }
        $m['updated'] = microtime(true);
        $w['meta'] = $m;
        $this->writeJson($sid, "$wid.json", $w, true);
        $s = $this->loadSeries($sid);
        $ents = array_values(array_filter($s['works'] ?? [], fn($e) => ($e['id'] ?? '') !== $wid));
        $ents[] = self::entry($wid, $w);
        self::sortWorks($ents);
        $s['works'] = $ents;
        $this->writeJson($sid, self::SERIES, $s);
        return true;
    }

    public function deleteWork($sid, $wid): bool
    {
        $sid = self::sid($sid);
        $wid = self::safe($wid);
        foreach (["$wid.json", "$wid.txt", "$wid.ai.txt", "$wid.story.txt", "$wid.manuscript.txt"] as $n) {
            $this->s->delete($sid, $n);
        }
        $this->sync($sid);
        return true;
    }

    private function uniqWid(string $sid, $no, string $title, string $keep = ''): string
    {
        $have = array_flip($this->s->files($sid));
        $base = sprintf('%02d_%s', (int)$no, self::safe($title, 'work'));
        $wid = $base;
        $n = 2;
        while ($wid !== $keep && isset($have["$wid.json"])) {
            $wid = $base . '_' . $n++;
        }
        return $wid;
    }

    // moves (or copies) a work and its text files to $dst/$nwid; the file names follow the new id
    private function relocate(string $src, string $wid, string $dst, string $nwid, array $w, bool $copy = false): void
    {
        foreach (['story', 'manuscript'] as $part) {
            if (!is_array($w[$part] ?? null)) {
                continue;
            }
            $old = basename((string)($w[$part]['text_file'] ?? ''));
            if ($old !== '' && ($src !== $dst || $old !== self::txtName($nwid, $part))) {
                $this->s->move($src, $old, $dst, self::txtName($nwid, $part), $copy);
                $w[$part]['text_file'] = self::txtName($nwid, $part);
            }
        }
        if (!$copy && ($src !== $dst || $wid !== $nwid)) {
            $this->s->move($src, "$wid.json", $dst, "$nwid.json");
        }
        $this->writeJson($dst, "$nwid.json", $w, true);
    }

    private function setParents(string $sid, string $old, string $new): void
    {
        foreach ($this->s->files($sid) as $f) {
            if (!str_ends_with($f, '.json') || $f === self::SERIES) {
                continue;
            }
            $w = $this->readJson($sid, $f);
            if (is_array($w) && (string)($w['meta']['parent'] ?? '') === $old) {
                $w['meta']['parent'] = $new;
                $this->writeJson($sid, $f, $w, true);
            }
        }
    }

    private function resync(string $sid): array
    {
        $s = $this->loadSeries($sid);
        $s['works'] = [];
        $this->writeJson($sid, self::SERIES, $s);
        return $this->sync($sid);
    }

    private static function newName($title): string
    {
        $t = trim((string)$title);
        if ($t === '') {
            throw new RuntimeException('名前を入れてください。');
        }
        return $t;
    }

    private function rawWork(string $sid, string $wid): array
    {
        $w = $this->readJson($sid, "$wid.json");
        if (!is_array($w)) {
            throw new RuntimeException('話が見つかりません');
        }
        return $w;
    }

    public function renameSeries($sid, $title): string
    {
        $sid = self::sid($sid);
        $title = self::newName($title);
        if ($sid === self::LOOSE) {
            throw new RuntimeException('「シリーズに入れていない話」は、名前を変えられません。');
        }
        if (!$this->s->isDir($sid)) {
            throw new RuntimeException('シリーズが見つかりません');
        }
        $d = $this->loadSeries($sid);
        $d['title'] = $title;
        $d['updated'] = microtime(true);
        $base = self::safe($title, '新しいシリーズ');
        $nsid = $base;
        $n = 2;
        while ($nsid !== $sid && $this->s->isDir($nsid)) {
            $nsid = $base . '_' . $n++;
        }
        if ($nsid !== $sid) {
            $this->s->renameDir($sid, $nsid);
        }
        $this->writeJson($nsid, self::SERIES, $d);
        return $nsid;
    }

    public function renameWork($sid, $wid, $title): string
    {
        $sid = self::sid($sid);
        $wid = self::safe($wid);
        $title = self::newName($title);
        $w = $this->rawWork($sid, $wid);
        $w['title'] = $title;
        $w['meta'] = is_array($w['meta'] ?? null) ? $w['meta'] : [];
        $w['meta']['updated'] = microtime(true);
        $nwid = $this->uniqWid($sid, $w['no'] ?? 0, $title, $wid);
        $this->relocate($sid, $wid, $sid, $nwid, $w);
        if ($nwid !== $wid) {
            $this->setParents($sid, $wid, $nwid);
        }
        $this->resync($sid);
        return $nwid;
    }

    public function moveWork($sid, $wid, $to): array
    {
        $sid = self::sid($sid);
        $wid = self::safe($wid);
        $to = self::sid($to);
        if ($to === $sid) {
            return [$sid, $wid];
        }
        if ($to !== self::LOOSE && !$this->s->isDir($to)) {
            throw new RuntimeException('シリーズが見つかりません');
        }
        $w = $this->rawWork($sid, $wid);
        $w['meta'] = is_array($w['meta'] ?? null) ? $w['meta'] : [];
        $up = (string)($w['meta']['parent'] ?? '');
        $w['meta']['parent'] = '';
        $w['meta']['updated'] = microtime(true);
        $nos = $this->s->isDir($to) ? array_map(fn($e) => (int)($e['no'] ?? 0), $this->sync($to)['works']) : [];
        $w['no'] = (int)max($nos ?: [0]) + 1;
        $nwid = $this->uniqWid($to, $w['no'], (string)(($w['title'] ?? '') ?: $wid));
        $this->relocate($sid, $wid, $to, $nwid, $w);
        $this->setParents($sid, $wid, $up);
        $this->resync($sid);
        $this->resync($to);
        return [$to, $nwid];
    }

    public function copyWork($sid, $wid): string
    {
        $sid = self::sid($sid);
        $wid = self::safe($wid);
        $w = $this->rawWork($sid, $wid);
        $w['title'] = ((string)(($w['title'] ?? '') ?: $wid)) . 'のコピー';
        $w['no'] = (int)max(array_map(fn($e) => (int)($e['no'] ?? 0), $this->sync($sid)['works']) ?: [0]) + 1;
        $w['meta'] = is_array($w['meta'] ?? null) ? $w['meta'] : [];
        $w['meta']['updated'] = microtime(true);
        $nwid = $this->uniqWid($sid, $w['no'], $w['title']);
        $this->relocate($sid, $wid, $sid, $nwid, $w, true);
        $this->resync($sid);
        return $nwid;
    }

    public function reorder($sid, $order): array
    {
        $sid = self::sid($sid);
        $i = 0;
        foreach (is_array($order) ? $order : [] as $wid) {
            $i++;
            $wid = self::safe($wid);
            $w = $this->readJson($sid, "$wid.json");
            if (is_array($w) && ($w['no'] ?? null) !== $i) {
                $w['no'] = $i;
                $this->writeJson($sid, "$wid.json", $w, true);
            }
        }
        $s = $this->loadSeries($sid);
        $s['works'] = [];
        $this->writeJson($sid, self::SERIES, $s);
        return $this->sync($sid)['works'];
    }
}

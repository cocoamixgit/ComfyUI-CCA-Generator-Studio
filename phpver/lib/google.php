<?php
declare(strict_types=1);

const G_AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const G_TOKEN = 'https://oauth2.googleapis.com/token';
const G_DRIVE = 'https://www.googleapis.com/drive/v3';
const G_UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const G_SCOPES = 'openid email profile https://www.googleapis.com/auth/drive';

class AuthExpired extends RuntimeException {}

function http_req(string $method, string $url, array $headers = [], ?string $body = null): array
{
    $ch = curl_init($url);
    curl_setopt_array($ch, [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_RETURNTRANSFER => true, CURLOPT_HTTPHEADER => $headers, CURLOPT_TIMEOUT => 60]);
    if ($body !== null) {
        curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
    }
    $res = curl_exec($ch);
    $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $err = curl_error($ch);
    curl_close($ch);
    if ($res === false) {
        throw new RuntimeException('通信できませんでした: ' . $err);
    }
    return [$code, (string)$res];
}

function g_auth_url(string $state, bool $consent): string
{
    $q = ['client_id' => cfg('google_client_id'), 'redirect_uri' => cfg('redirect_uri'), 'response_type' => 'code', 'scope' => G_SCOPES,
        'state' => $state, 'access_type' => 'offline', 'include_granted_scopes' => 'true', 'prompt' => $consent ? 'consent select_account' : 'select_account'];
    return G_AUTH . '?' . http_build_query($q);
}

function g_exchange(string $code): array
{
    [$c, $r] = http_req('POST', G_TOKEN, ['Content-Type: application/x-www-form-urlencoded'], http_build_query([
        'code' => $code, 'client_id' => cfg('google_client_id'), 'client_secret' => cfg('google_client_secret'),
        'redirect_uri' => cfg('redirect_uri'), 'grant_type' => 'authorization_code']));
    $j = json_decode($r, true);
    if ($c !== 200 || !is_array($j) || empty($j['id_token'])) {
        throw new RuntimeException('Google での確認に失敗しました');
    }
    return $j;
}

// The ID token comes straight from Google's token endpoint over TLS, so its signature check can be skipped;
// the claims are still checked.
function g_id_claims(string $idToken): array
{
    $p = explode('.', $idToken);
    $c = json_decode((string)base64_decode(strtr($p[1] ?? '', '-_', '+/')), true);
    if (!is_array($c) || ($c['aud'] ?? '') !== cfg('google_client_id') || !in_array($c['iss'] ?? '', ['accounts.google.com', 'https://accounts.google.com'], true)
        || (int)($c['exp'] ?? 0) < time() || empty($c['email']) || ($c['email_verified'] ?? false) !== true) {
        throw new RuntimeException('Google のアカウントを確認できませんでした');
    }
    return $c;
}

// The access token is kept in the user's data folder, not in the session: requests then never wait for the session lock.
function g_token_file(array $u): string
{
    return user_data_dir($u) . '/gtok.json';
}

function g_token_save(array $u, string $tok, int $sec): void
{
    $f = g_token_file($u);
    file_put_contents($f . '.tmp', json_encode(['tok' => $tok, 'exp' => time() + $sec, 'for' => hash('sha256', (string)($u['refresh_token'] ?? ''))]), LOCK_EX);
    @chmod($f . '.tmp', 0600);
    rename($f . '.tmp', $f);
}

function g_access_token(array &$u, bool $fresh = false): string
{
    $t = $fresh ? null : json_decode((string)@file_get_contents(g_token_file($u)), true);
    if (is_array($t) && ($t['exp'] ?? 0) > time() + 60 && ($t['for'] ?? '') === hash('sha256', (string)($u['refresh_token'] ?? ''))) {
        return (string)$t['tok'];
    }
    if (empty($u['refresh_token'])) {
        throw new AuthExpired('Google ドライブへの許可がありません');
    }
    [$c, $r] = http_req('POST', G_TOKEN, ['Content-Type: application/x-www-form-urlencoded'], http_build_query([
        'client_id' => cfg('google_client_id'), 'client_secret' => cfg('google_client_secret'),
        'refresh_token' => $u['refresh_token'], 'grant_type' => 'refresh_token']));
    $j = json_decode($r, true);
    if ($c !== 200 || empty($j['access_token'])) {
        throw new AuthExpired('Google ドライブへの許可が切れました。もう一度ログインしてください。');
    }
    g_token_save($u, $j['access_token'], (int)($j['expires_in'] ?? 3000));
    return $j['access_token'];
}

class Drive
{
    private array $u;
    private array $ids = [];

    public function __construct(array $u)
    {
        $this->u = $u;
    }

    private function call(string $method, string $url, ?string $body = null, string $ctype = 'application/json'): array
    {
        // a 401 first gets a new access token and one more try; only then the user has to sign in again
        for ($try = 0; $try < 2; $try++) {
            $h = ['Authorization: Bearer ' . g_access_token($this->u, $try > 0)];
            if ($body !== null) {
                $h[] = 'Content-Type: ' . $ctype;
            }
            [$c, $r] = http_req($method, $url, $h, $body);
            if ($c !== 401) {
                break;
            }
        }
        if ($c === 401) {
            @unlink(g_token_file($this->u));
            throw new AuthExpired('Google ドライブへの許可が切れました。もう一度ログインしてください。');
        }
        if ($c >= 400) {
            $j = json_decode($r, true);
            throw new RuntimeException('Google ドライブ: ' . ($j['error']['message'] ?? ('HTTP ' . $c)));
        }
        return [$c, $r];
    }

    private static function q(string $s): string
    {
        return str_replace(["\\", "'"], ["\\\\", "\\'"], $s);
    }

    public function children(string $parent, bool $foldersOnly = false): array
    {
        $out = [];
        $tok = '';
        do {
            $q = "'" . self::q($parent) . "' in parents and trashed = false" . ($foldersOnly ? " and mimeType = 'application/vnd.google-apps.folder'" : '');
            $url = G_DRIVE . '/files?' . http_build_query(['q' => $q, 'fields' => 'nextPageToken,files(id,name,mimeType,modifiedTime,size)', 'pageSize' => 1000,
                'orderBy' => 'name', 'supportsAllDrives' => 'true', 'includeItemsFromAllDrives' => 'true', 'pageToken' => $tok]);
            $j = json_decode($this->call('GET', $url)[1], true);
            foreach ($j['files'] ?? [] as $f) {
                $out[] = $f;
            }
            $tok = $j['nextPageToken'] ?? '';
        } while ($tok);
        return $out;
    }

    public function info(string $id): array
    {
        return json_decode($this->call('GET', G_DRIVE . '/files/' . rawurlencode($id) . '?fields=id,name,mimeType,parents&supportsAllDrives=true')[1], true);
    }

    public function find(string $parent, string $name): ?array
    {
        $k = $parent . '/' . $name;
        if (array_key_exists($k, $this->ids)) {
            return $this->ids[$k];
        }
        $q = "'" . self::q($parent) . "' in parents and name = '" . self::q($name) . "' and trashed = false";
        $j = json_decode($this->call('GET', G_DRIVE . '/files?' . http_build_query(['q' => $q, 'fields' => 'files(id,name,mimeType)', 'pageSize' => 10,
            'supportsAllDrives' => 'true', 'includeItemsFromAllDrives' => 'true']))[1], true);
        return $this->ids[$k] = ($j['files'][0] ?? null);
    }

    // writes the file to a path on this server without keeping it in memory (large videos and PDF files)
    public function save(string $id, string $path): bool
    {
        for ($try = 0; $try < 2; $try++) {
            $out = fopen($path, 'wb');
            if (!$out) {
                return false;
            }
            $ch = curl_init(G_DRIVE . '/files/' . rawurlencode($id) . '?alt=media&supportsAllDrives=true');
            curl_setopt_array($ch, [CURLOPT_FILE => $out, CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . g_access_token($this->u, $try > 0)], CURLOPT_FAILONERROR => true,
                CURLOPT_CONNECTTIMEOUT => 20, CURLOPT_LOW_SPEED_LIMIT => 1, CURLOPT_LOW_SPEED_TIME => 60]);
            $ok = curl_exec($ch);
            $c = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
            curl_close($ch);
            fclose($out);
            if ($ok && $c === 200) {
                return true;
            }
            @unlink($path);
            if ($c !== 401) {
                return false;
            }
        }
        throw new AuthExpired('Google ドライブへの許可が切れました。もう一度ログインしてください。');
    }

    public function read(string $id): string
    {
        return $this->call('GET', G_DRIVE . '/files/' . rawurlencode($id) . '?alt=media&supportsAllDrives=true')[1];
    }

    public function write(string $parent, string $name, string $data, string $mime): string
    {
        $f = $this->find($parent, $name);
        if ($f) {
            $this->call('PATCH', G_UPLOAD . '/files/' . rawurlencode($f['id']) . '?uploadType=media&supportsAllDrives=true', $data, $mime);
            return $f['id'];
        }
        $b = 'ccab' . bin2hex(random_bytes(8));
        $meta = json_encode(['name' => $name, 'parents' => [$parent]], JSON_UNESCAPED_UNICODE);
        $body = "--$b\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n$meta\r\n--$b\r\nContent-Type: $mime\r\n\r\n$data\r\n--$b--";
        $j = json_decode($this->call('POST', G_UPLOAD . '/files?uploadType=multipart&supportsAllDrives=true&fields=id,name,mimeType', $body, 'multipart/related; boundary=' . $b)[1], true);
        $this->ids[$parent . '/' . $name] = $j;
        return $j['id'];
    }

    public function mkdir(string $parent, string $name): string
    {
        $f = $this->find($parent, $name);
        if ($f && ($f['mimeType'] ?? '') === 'application/vnd.google-apps.folder') {
            return $f['id'];
        }
        $j = json_decode($this->call('POST', G_DRIVE . '/files?supportsAllDrives=true&fields=id,name,mimeType',
            json_encode(['name' => $name, 'parents' => [$parent], 'mimeType' => 'application/vnd.google-apps.folder'], JSON_UNESCAPED_UNICODE))[1], true);
        $this->ids[$parent . '/' . $name] = $j;
        return $j['id'];
    }

    // renames and/or moves a file or folder to another parent folder
    public function moveFile(string $id, string $fromParent, string $fromName, string $toParent, string $toName): void
    {
        $q = ['supportsAllDrives' => 'true', 'fields' => 'id,name,mimeType'];
        if ($fromParent !== $toParent) {
            $q['addParents'] = $toParent;
            $q['removeParents'] = $fromParent;
        }
        $j = json_decode($this->call('PATCH', G_DRIVE . '/files/' . rawurlencode($id) . '?' . http_build_query($q),
            json_encode(['name' => $toName], JSON_UNESCAPED_UNICODE))[1], true);
        $this->ids[$fromParent . '/' . $fromName] = null;
        $this->ids[$toParent . '/' . $toName] = $j;
    }

    public function copy(string $id, string $name, string $parent): void
    {
        $j = json_decode($this->call('POST', G_DRIVE . '/files/' . rawurlencode($id) . '/copy?supportsAllDrives=true&fields=id,name,mimeType',
            json_encode(['name' => $name, 'parents' => [$parent]], JSON_UNESCAPED_UNICODE))[1], true);
        $this->ids[$parent . '/' . $name] = $j;
    }

    // moves to the trash (can be restored from Google Drive)
    public function trash(string $id): void
    {
        $this->call('PATCH', G_DRIVE . '/files/' . rawurlencode($id) . '?supportsAllDrives=true', json_encode(['trashed' => true]));
        foreach ($this->ids as $k => $v) {
            if ($v && ($v['id'] ?? '') === $id) {
                $this->ids[$k] = null;
            }
        }
    }
}

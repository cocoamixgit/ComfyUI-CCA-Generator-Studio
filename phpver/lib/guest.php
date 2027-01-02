<?php
declare(strict_types=1);

// Guests cannot save anything on the server. Only the routes listed here work; every other route is refused.
function guest_api(string $route, string $method): void
{
    $get = $method === 'GET';
    switch ($route) {
        // these only read or convert what was sent, and go on to the normal handling
        case '/cca_story/proofread':
        case '/cca_story/import':
        case '/cca_story/epub':
        case '/cca_story/pdf_text':
        case '/cca_story/cancel':
        case '/cca_story/info':
        case '/cca_story/office_info':
        case '/cca_generator/temp_cleanup':
        case '/cca_generator/themes/font':
        case '/cca_generator/videoedit/fonts':
        case '/cca_generator/videoedit/gfonts':
        case '/cca_generator/videoedit/gfont_file':
            return;
        case '/cca_shelf/list':
            ok(['root' => '', 'default' => '', 'exists' => true, 'series' => [], 'tags' => Shelf::DEFAULT_TAGS, 'default_tags' => Shelf::DEFAULT_TAGS]);
        case '/cca_shelf/tags':
            ok(['tags' => Shelf::DEFAULT_TAGS]);
        case '/cca_generator/ms_data':
            ok($get ? ['prefs' => (object)[], 'presets' => (object)[], 'ignored' => []] : []);
        case '/cca_story/list':
        case '/cca_editor/images':
            ok(['items' => [], 'images' => []]);
        case '/cca_generator/history':
            json_out(['items' => [], 'max_auto' => HIST_MAX_AUTO, 'dir' => '']);
        case '/cca_generator/watermarks':
            if ($get) {
                json_out(['items' => []]);
            }
            break;
        case '/cca_generator/videoedit/styles':
            if ($get) {
                $builtin = array_map(fn($x) => ['name' => $x[0], 'style' => $x[1]], text_styles_builtin());
                json_out(['ok' => true, 'builtin' => $builtin, 'user' => [], 'hidden' => []]);
            }
            break;
        case '/cca_generator/i18n':
            $info = lang_info(current_user(), (string)(body()['choice'] ?? 'auto'));
            $_SESSION['guest_lang'] = $info['choice'];
            json_out($info);
        case '/cca_story/job_start':
            if ((body()['op'] ?? '') !== 'proofread') {
                break;
            }
            $jid = bin2hex(random_bytes(12));
            $_SESSION['guest_job'] = ['id' => $jid, 'result' => ['issues' => proofread((string)(body()['body']['text'] ?? ''))]];
            ok(['id' => $jid]);
        case '/cca_story/job_status':
            $j = $_SESSION['guest_job'] ?? null;
            if (!$j || $j['id'] !== (string)(body()['id'] ?? '')) {
                ok(['state' => 'error', 'error' => '処理の記録が見つかりません。', 'elapsed' => 0]);
            }
            unset($_SESSION['guest_job']);
            ok(['state' => 'done', 'elapsed' => 0, 'result' => $j['result']]);
    }
    json_out(['ok' => false, 'error' => 'ゲストは保存できません。ダウンロードしてください。'], 403);
}

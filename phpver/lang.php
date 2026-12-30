<?php
declare(strict_types=1);
require __DIR__ . '/lib/boot.php';

// The language chosen on the first page (or with "言語 / Language")
start_session();
$l = (string)($_POST['lang'] ?? '');
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'POST' && hash_equals(csrf_token(), (string)($_POST['t'] ?? '')) && in_array($l, ['ja', 'en'], true)) {
    $_SESSION['guest_lang'] = $l;
    $u = current_user();
    if ($u && empty($u['guest'])) {
        $u['lang'] = $l;
        user_save($u);
    }
}
header('Location: ' . base_path());

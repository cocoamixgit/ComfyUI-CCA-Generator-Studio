<?php
declare(strict_types=1);
require __DIR__ . '/lib/boot.php';

start_session();
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'POST' && hash_equals(csrf_token(), (string)($_POST['t'] ?? ''))) {
    $_SESSION = array_intersect_key($_SESSION, ['guest_lang' => 1]);
    if ($u = current_user()) {
        @unlink(user_data_dir($u) . '/gtok.json');
    }
    session_destroy();
}
header('Location: ' . base_path());

<?php
declare(strict_types=1);
require __DIR__ . '/lib/boot.php';

start_session();
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'POST' && !current_user()) {
    session_regenerate_id(true);
    $_SESSION = ['guest' => true] + array_intersect_key($_SESSION, ['guest_lang' => 1]);
}
header('Location: ' . base_path());

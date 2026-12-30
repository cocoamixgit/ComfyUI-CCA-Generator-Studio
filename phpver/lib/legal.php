<?php
declare(strict_types=1);

// Shared frame for the public pages (privacy policy, terms). Only the Japanese text is shown.
function legal_page(string $titleJa, string $titleEn, string $ja, string $en): void
{
    $app = cfg('app_name', 'CCA Generator');
    header('Content-Type: text/html; charset=utf-8');
    echo page_head("$titleJa - $app", '<style>#cca-site .legal h4{margin:16px 0 4px}#cca-site .legal p,#cca-site .legal li{line-height:1.8}#cca-site .legal ul{margin:4px 0;padding-left:1.4em}</style>');
    echo '<div class="row" data-no-i18n><h3>' . h($titleJa) . '</h3><span style="flex:1"></span>'
        . '<button type="button" onclick="location.href=\'./\'">' . h($app) . '</button></div>'
        . '<div class="note" style="margin:0" data-no-i18n>' . h($app) . ' · 2026-12-01</div>'
        . '<div class="sec legal" data-no-i18n>' . $ja . '</div>'
        . '<div class="note" data-no-i18n><a href="terms.php">利用規約</a></div>';
    echo page_foot();
}

// A link to a site or an email address, whichever the value is
function contact_link(string $v): string
{
    $v = trim($v);
    if ($v === '') {
        return '';
    }
    if (!preg_match('#^https?://#i', $v)) {
        $mail = (string)preg_replace('#^mailto:#i', '', $v);
        if (preg_match('#^[^\s/@]+@[^\s/@]+$#', $mail)) {
            return '<a href="mailto:' . h($mail) . '">' . h($mail) . '</a>';
        }
        if (!preg_match('#^[^\s/@:]+\.[^\s/@:]+(:\d+)?([/?\#]\S*)?$#', $v)) {
            return h($v);
        }
        $v = 'https://' . $v;
    }
    return '<a href="' . h($v) . '" target="_blank" rel="noopener">' . h($v) . '</a>';
}

function operator_line(bool $en): string
{
    $name = trim((string)cfg('operator_name', ''));
    $n = $name !== '' ? h($name) : ($en ? 'the operator of this site' : 'このサイトの運営者');
    $c = array_unique(array_filter([contact_link((string)cfg('contact_url', '')), contact_link((string)cfg('contact_email', ''))]));
    $m = $c ? implode(' / ', $c) : ($en ? '(not set)' : '(未設定)');
    return $en ? "Operator: $n / Contact: $m" : "運営者: $n / 連絡先: $m";
}

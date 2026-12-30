<?php
// Settings for the CCA text editor. Fill in the values below.
return [
    // Google Cloud > APIs & Services > Credentials > OAuth client ID (type: Web application)
    'google_client_id' => '',
    'google_client_secret' => '',
    // Must be the same as "Authorized redirect URIs" of the OAuth client
    'redirect_uri' => '',
    // The first administrator. This Google account can sign in even before any user is registered.
    'admin_email' => '',
    // Shown on the privacy policy and terms pages
    'app_name' => 'CCA web',
    'operator_name' => '',
    // Contact: a site (https://...), an email address, or both
    'contact_url' => '',
    'contact_email' => '',
    // 'gdrive': each user's shelf is a Google Drive folder chosen by the user.
    // 'local': a folder on this server (for testing).
    'storage' => 'gdrive',
    'local_root' => __DIR__ . '/local_shelf',
];

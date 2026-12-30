<?php
declare(strict_types=1);
require __DIR__ . '/lib/boot.php';
require __DIR__ . '/lib/legal.php';

$app = h(cfg('app_name', 'CCA Generator'));
$gp = 'https://developers.google.com/terms/api-services-user-data-policy';
$perm = 'https://myaccount.google.com/permissions';

$ja = '<p>' . $app . '(以下「本サービス」)における利用者の情報の取り扱いについて、以下のとおり定めます。</p>
<h4>1. 取得する情報と利用目的</h4>
<ul>
<li>Google アカウントのメールアドレス・名前・識別子: 利用者の本人確認(ログイン)に使用します。</li>
<li>Google ドライブへのアクセス: 利用者が指定したフォルダ内のファイルの読み込み・保存・削除(ゴミ箱への移動)に使用します。フォルダの選択画面では、フォルダ名の一覧を表示します。これ以外の目的には使用しません。</li>
</ul>
<p>本サービスによる Google API から受け取った情報の使用および他のアプリへの転送は、<a href="' . $gp . '" target="_blank" rel="noopener">Google API サービスのユーザーデータに関するポリシー</a>(Limited Use の要件を含む)に準拠します。取得した情報を広告に使用したり、第三者に販売・提供したりすることはありません。人が情報を閲覧するのは、利用者の同意がある場合、セキュリティ上必要な場合、法令に基づく場合に限ります。</p>
<h4>2. サーバーに保存する情報</h4>
<ul>
<li>登録情報(メールアドレス、名前、権限、指定したフォルダの識別子と名前、表示言語)</li>
<li>Google ドライブにアクセスするための更新トークン</li>
<li>画面の設定と、編集中のデータの一時保存</li>
<li>ログインして読み込んだ画像・動画・音声(ライブラリに表示され、利用者がいつでも削除できます)</li>
</ul>
<p>利用者が作成したファイルは、利用者の Google ドライブに保存されます。</p>
<h4>3. Cookie と外部への送信</h4>
<p>ログイン状態またはゲストの利用状態を保持するための Cookie のみを使用します。この Cookie はトップページを開いたときに設定され、最長30日間保存されます。アクセス解析や広告を目的とした Cookie は使用しません。表示の設定(テーマなど)は、利用者のブラウザに保存します。</p>
<p>Google Fonts のフォントを一覧で表示するときや使用するときは、利用者のブラウザが Google のサーバーに直接接続し、IP アドレスやブラウザの種類などが Google に送信されます。フォントの表示のためだけに使用します。</p>
<h4>4. 情報の削除</h4>
<ul>
<li>サーバーに保存した情報は、下記の連絡先へのご依頼により削除します。</li>
<li>Google ドライブへのアクセス許可は、<a href="' . $perm . '" target="_blank" rel="noopener">Google アカウントのサードパーティ アクセスの設定</a>からいつでも取り消せます。</li>
</ul>
<h4>5. 安全管理</h4>
<p>通信は HTTPS で暗号化します。登録情報と更新トークンは、外部から閲覧できない場所に保存します。</p>
<h4>6. 本ポリシーの変更</h4>
<p>本ポリシーを変更した場合は、このページでお知らせします。</p>
<h4>7. お問い合わせ</h4>
<p>' . operator_line(false) . '</p>';

$en = '<p>This policy explains how ' . $app . ' (the "Service") handles user information.</p>
<h4>1. Information collected and how it is used</h4>
<ul>
<li>Google account email address, name and identifier: used to verify the user (sign-in).</li>
<li>Access to Google Drive: used to read, save and delete (move to trash) files in the folder the user specifies. The folder selection screen lists folder names. It is not used for any other purpose.</li>
</ul>
<p>The Service\'s use and transfer to any other app of information received from Google APIs will adhere to the <a href="' . $gp . '" target="_blank" rel="noopener">Google API Services User Data Policy</a>, including the Limited Use requirements. The information is never used for advertising and is never sold or provided to third parties. People view the information only with the user\'s consent, when needed for security, or when required by law.</p>
<h4>2. Information stored on the server</h4>
<ul>
<li>Registration (email address, name, role, identifier and name of the specified folder, display language)</li>
<li>A refresh token for accessing Google Drive</li>
<li>Screen settings and temporary saves of data being edited</li>
</ul>
<p>Files created by the user are stored in the user\'s Google Drive.</p>
<h4>3. Cookies and external connections</h4>
<p>Only one cookie is used, to keep you signed in or to keep your guest session. It is set when you open the top page and is kept for up to 30 days. No cookies are used for analytics or advertising. Display settings (such as the theme) are stored in your browser.</p>
<p>When fonts from Google Fonts are listed or used, your browser connects directly to Google\'s servers, and your IP address, browser type and similar information are sent to Google. This is done only to display the fonts.</p>
<h4>4. Deleting information</h4>
<ul>
<li>Information stored on the server will be deleted on request to the contact below.</li>
<li>You can revoke access to Google Drive at any time in <a href="' . $perm . '" target="_blank" rel="noopener">your Google Account\'s third-party access settings</a>.</li>
</ul>
<h4>5. Security</h4>
<p>Communication is encrypted with HTTPS. Registration information and refresh tokens are stored where they cannot be accessed from outside.</p>
<h4>6. Changes to this policy</h4>
<p>Changes to this policy will be announced on this page.</p>
<h4>7. Contact</h4>
<p>' . operator_line(true) . '</p>';

legal_page('プライバシーポリシー', 'Privacy Policy', $ja, $en);

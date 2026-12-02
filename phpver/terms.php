<?php
declare(strict_types=1);
require __DIR__ . '/lib/boot.php';
require __DIR__ . '/lib/legal.php';

$app = h(cfg('app_name', 'CCA Generator'));

$ja = '<p>この利用規約(以下「本規約」)は、' . $app . '(以下「本サービス」)の利用条件を定めるものです。</p>
<h4>1. 適用</h4>
<p>本規約は、本サービスの利用に関わる一切の関係に適用されます。利用者は、本サービスを利用した時点で本規約に同意したものとみなします。</p>
<h4>2. 利用登録</h4>
<p>本サービスは、運営者が登録した Google アカウントでのみ利用できます。</p>
<h4>3. アカウントの管理</h4>
<p>利用者は、自己の責任で Google アカウントを管理し、第三者に利用させてはなりません。</p>
<h4>4. 禁止事項</h4>
<ul>
<li>法令または公序良俗に違反する行為</li>
<li>本サービスのサーバーやネットワークに過度な負荷をかける行為、不正アクセス</li>
<li>他の利用者または第三者の権利を侵害する行為</li>
<li>本サービスの運営を妨げる行為</li>
</ul>
<h4>5. 本サービスの提供の停止等</h4>
<p>運営者は、保守や障害その他の理由により、事前の通知なく本サービスの全部または一部の提供を停止または中断することがあります。</p>
<h4>6. 権利の帰属</h4>
<p>利用者が作成したコンテンツの権利は、利用者に帰属します。本サービスは、利用者の操作に従って、利用者が指定したフォルダ内のファイルを読み込み・保存します。</p>
<h4>7. 免責事項</h4>
<p>本サービスは現状のまま提供され、運営者は、本サービスに中断や誤りがないことを保証しません。重要なファイルは、利用者自身でバックアップしてください(本サービスで削除したファイルは、Google ドライブのゴミ箱に移動されます)。運営者の故意または重過失による場合を除き、運営者は本サービスの利用により生じた損害について責任を負いません。</p>
<h4>8. サービス内容の変更等</h4>
<p>運営者は、本サービスの内容を変更し、または提供を終了することがあります。本規約に違反した利用者の登録は、抹消することがあります。</p>
<h4>9. 本規約の変更</h4>
<p>本規約を変更した場合は、このページでお知らせします。変更後に本サービスを利用した場合は、変更後の本規約に同意したものとみなします。</p>
<h4>10. 準拠法</h4>
<p>本規約の解釈には、日本法を準拠法とします。</p>
<h4>11. お問い合わせ</h4>
<p>' . operator_line(false) . '</p>';

$en = '<p>These terms of service (the "Terms") set out the conditions for using ' . $app . ' (the "Service").</p>
<h4>1. Application</h4>
<p>These Terms apply to all matters relating to the use of the Service. By using the Service, you are deemed to agree to these Terms.</p>
<h4>2. Registration</h4>
<p>The Service can be used only with Google accounts registered by the operator.</p>
<h4>3. Account management</h4>
<p>You are responsible for managing your Google account and must not let any third party use it.</p>
<h4>4. Prohibited conduct</h4>
<ul>
<li>Acts that violate laws or public order and morals</li>
<li>Placing excessive load on the Service\'s servers or network, or unauthorized access</li>
<li>Infringing the rights of other users or third parties</li>
<li>Interfering with the operation of the Service</li>
</ul>
<h4>5. Suspension of the Service</h4>
<p>The operator may stop or suspend all or part of the Service without notice for maintenance, failures or other reasons.</p>
<h4>6. Ownership of content</h4>
<p>You retain the rights to content you create. The Service reads and saves files in the folder you specify, following your actions.</p>
<h4>7. Disclaimer</h4>
<p>The Service is provided as is, and the operator does not guarantee that it will be free of interruptions or errors. Please back up important files yourself (files deleted in the Service are moved to the Google Drive trash). Except in cases of intent or gross negligence by the operator, the operator is not liable for any damage arising from the use of the Service.</p>
<h4>8. Changes to the Service</h4>
<p>The operator may change the Service or end it. The registration of users who violate these Terms may be removed.</p>
<h4>9. Changes to these Terms</h4>
<p>Changes to these Terms will be announced on this page. Using the Service after a change means you agree to the changed Terms.</p>
<h4>10. Governing law</h4>
<p>These Terms are governed by the laws of Japan.</p>
<h4>11. Contact</h4>
<p>' . operator_line(true) . '</p>';

legal_page('利用規約', 'Terms of Service', $ja, $en);

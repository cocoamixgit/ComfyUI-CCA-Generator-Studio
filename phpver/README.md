# CCA Generator (PHP)

CCA Generator Studio の「文章編集」と同じ画面で、Google ドライブの本棚(文章ファイル)を編集する Web 版です。AI の機能はありません。
A web version of CCA Generator Studio's text editor that edits the shelf (text files) in Google Drive. It has no AI features.

## 必要なもの / Requirements

- PHP 8.1 以上(curl・openssl・zip・mbstring・dom・session) / PHP 8.1+ with curl, openssl, zip, mbstring, dom, session
- HTTPS で公開できるサーバー / A server reachable over HTTPS

## 設置 / Setup

1. このフォルダ(`cca`)を、サイトの `/cca/` に置きます(例: `https://www.farusaria.com/cca/`)。
   Put this folder at `/cca/` on the site.
2. `sc/` フォルダに、PHP が書き込めるようにします(ユーザー情報と各ユーザーの設定が入ります)。
   Make `sc/` writable by PHP (user files and per-user settings are stored there).
3. `sc/config.php` を開いて、次を書きます。 / Fill in `sc/config.php`:
   - `google_client_id` / `google_client_secret`: Google Cloud の OAuth クライアント(ウェブ アプリケーション)
   - `redirect_uri`: `https://www.farusaria.com/cca/oauth/oauth.php`(OAuth クライアントの「承認済みのリダイレクト URI」と同じ)
   - `admin_email`: 最初の管理者の Google アカウント
   - `operator_name`: プライバシーポリシーと利用規約に出す運営者名
   - `contact_url` / `contact_email`: 同じページに出す連絡先(サイトの URL かメールアドレス。どちらか片方だけでも可)
4. Google Cloud で **Google Drive API** を有効にします。 / Enable the Google Drive API:
   https://console.cloud.google.com/apis/library/drive.googleapis.com
5. OAuth 同意画面に次を入れます。 / On the OAuth consent screen:
   - アプリのホームページ: `https://www.farusaria.com/cca/`
   - プライバシーポリシー: `https://www.farusaria.com/cca/privacy.php`
   - 利用規約: `https://www.farusaria.com/cca/terms.php`
   - 「テスト中」のときは、使う人を「テストユーザー」にも登録します(最大 100 人)。
     While the app is in "Testing", also add each user as a test user (up to 100).

## 使い方 / Usage

1. `https://www.farusaria.com/cca/` を開き、「Google でログイン」を押します。最初は `admin_email` のアカウントでログインします。
2. 初めてのときは、保存先にする Google ドライブのフォルダを選びます。文章(本棚)は中の `novel` フォルダ、画像は `image` フォルダに保存します(ない場合は作成します)。ComfyUI の CCA Generator の本棚の保存先を、Google ドライブ(パソコン版)のこの `novel` フォルダにしておくと、同じ文章を両方で編集できます。
   On first use, choose a Google Drive folder. Text (the shelf) is saved in its `novel` folder and images in its `image` folder (created when missing).
3. 管理者は「ユーザー管理」で、使う人のメールアドレスを登録します。登録されていないアカウントはログインできません。
4. ログインするとメイン画面(メニュー)が出ます。「文章編集」で、本棚から始まる編集画面が開きます。
   After signing in, the main menu appears. "文章編集" (Edit text) opens the editor, starting from the shelf.
   「画像編集」で画像編集の画面が開きます。「💾 保存」は `image` フォルダに保存します。文章修正の「フリーページ」の「画像編集で作る」も使えます。
   "画像編集" (Edit images) opens the image editor. "💾 Save" saves to the `image` folder. "Make with the image editor" in the free pages of the text editor also works.
   「動画編集」で動画編集の画面が開きます。編集と書き出しはブラウザの中で行います。ログインしているときは、挿入した動画・音声・画像をサーバーのライブラリにも保存し、次からは一覧から選べます(ゲストのファイルは送りません)(iPhone・iPad は iOS 26 以降、Android は Chrome)。
   "動画編集" (Edit video) opens the video editor. Editing and exporting are done inside the browser. While signed in, inserted videos, audio and images are also saved in your library on the server and can be chosen from the list next time (guests' files are not sent) (iOS 26 or later on iPhone and iPad, Chrome on Android).
   「ライブラリを開く」で、アップロードしたファイルと、画像編集で保存したファイルの一覧が開きます。画像・動画・音声・PDF・SVG は、押すとその場で見られます。ファイル名・場所・種類・形式・日付で絞り込めます(カレンダーに、ファイルのある日と数が出ます)。名前の変更と削除もできます(Google ドライブのファイルは、削除するとゴミ箱に入ります)。
   "ライブラリを開く" (Open the library) lists the uploaded files and the files saved by the image editor. Press an image, video, sound, PDF or SVG to view it there. Filter by file name, place, kind, format and date (the calendar shows the days that have files and how many). Files can also be renamed and deleted (deleted Google Drive files go to the trash).
5. スマホなど幅の狭い画面では、編集画面の下の「ツール・本文・プレビュー」で表示を切り替えます。題名の横の「⋯」で、ほかの操作(新規・一時保存・履歴など)を表示します。 動画編集は、下の「ツール・タイムライン」で切り替えます。
   On narrow screens such as phones, switch between Tools, Text and Preview with the bar at the bottom of the editor. "⋯" next to the title shows the other actions (New, Save temporarily, History and so on). In the video editor, switch between "ツール" (Tools) and "タイムライン" (Timeline) at the bottom.

## ロゴ / Logo

`img/logo.png` を置くと、ログイン画面とメイン画面の上に表示されます(無いときは表示しません)。
Put `img/logo.png` to show it at the top of the sign-in page and the main menu.

## 安全のために / Security notes

- `sc/` と `lib/` は `.htaccess` で外から見られないようにしています(Apache)。**nginx の場合は**、サーバーの設定に次を足してください。
  `sc/` and `lib/` are protected by `.htaccess` (Apache). **With nginx**, add:
  ```
  location ^~ /cca/sc/ { deny all; }
  location ^~ /cca/lib/ { deny all; }
  ```
- 「テスト中」のときは、Google ドライブへの許可が 7 日で切れます。切れたときはログイン画面に戻るので、もう一度ログインしてください。
  While in "Testing", Google Drive access expires after 7 days; you are sent back to the sign-in page to sign in again.

## CCA Generator との違い / Differences from CCA Generator

- AI の機能(AI での校正・あらすじ作り、画像編集の背景を自動で消す・オブジェクト除去 など)、textlint、PDF の「文字を文字のまま入れる」、特殊フォントの追加、PDF の読み込み(文章修正)はありません。校正は組み込みのルールで行います。PDF は 300dpi・600dpi で書き出せます。
- No AI features (AI proofreading and summaries, automatic background removal and object removal in the image editor and so on), no textlint, no "text as text" PDF, no extra font files and no PDF import in the text editor. Proofreading uses the built-in rules. PDFs are exported at 300 or 600 dpi.

## 画像編集のための PHP の設定 / PHP settings for the image editor

画像編集の一時保存は、レイヤーごとに画像を送ります。レイヤーが多い・画像が大きいときは、php.ini の次の値を増やしてください(足りないときは、画面にその旨が出ます)。
The image editor's temporary save sends one image per layer. With many layers or large images, raise these php.ini values (a message tells you when they are too small).
```
max_file_uploads = 100
upload_max_filesize = 64M
post_max_size = 256M
```

## ライセンス / License

GPL-3.0(`LICENSE`)。CCA Generator Studio の画面のコード(`ui/web`)を含みます。`third_party` の中の、他の人が書いたものは元のライセンスのままで、ライセンスの文を同じフォルダに入れています。
- pdf.js(`third_party/pdfjs`): Apache License 2.0(`LICENSE`)。文字の対応表(`cmaps`)は BSD-3-Clause、標準フォント(`standard_fonts`)は BSD-3-Clause と SIL Open Font License 1.1
- mediabunny(`third_party/mediabunny`): Mozilla Public License 2.0(`LICENSE`)。ソースコード: https://github.com/Vanilagy/mediabunny (1.66.8)

GPL-3.0 (`LICENSE`). Includes CCA Generator Studio's screen code (`ui/web`). Third-party files in `third_party` keep their own licenses, and the license texts are in the same folders.
- pdf.js (`third_party/pdfjs`): Apache License 2.0 (`LICENSE`). The character maps (`cmaps`) are BSD-3-Clause; the standard fonts (`standard_fonts`) are BSD-3-Clause and SIL Open Font License 1.1
- mediabunny (`third_party/mediabunny`): Mozilla Public License 2.0 (`LICENSE`). Source code: https://github.com/Vanilagy/mediabunny (1.66.8)

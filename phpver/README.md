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
   - `operator_name` / `contact_email`: プライバシーポリシーと利用規約に出す運営者名と連絡先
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
4. ログインするとメイン画面(メニュー)が出ます。「文章修正」で、本棚から始まる編集画面が開きます。
   After signing in, the main menu appears. "文章修正" (Edit text) opens the editor, starting from the shelf.
5. スマホなど幅の狭い画面では、編集画面の下の「ツール・本文・プレビュー」で表示を切り替えます。題名の横の「⋯」で、ほかの操作(新規・一時保存・履歴など)を表示します。
   On narrow screens such as phones, switch between Tools, Text and Preview with the bar at the bottom of the editor. "⋯" next to the title shows the other actions (New, Save temporarily, History and so on).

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

- AI の機能(AI での校正・あらすじ作り など)、textlint、PDF の「文字を文字のまま入れる」、特殊フォントの追加、画像編集で作るフリーページ、PDF の読み込みはありません。校正は組み込みのルールで行います。PDF は 300dpi・600dpi で書き出せます。
- No AI features, no textlint, no "text as text" PDF, no extra font files, no free pages made with the image editor and no PDF import. Proofreading uses the built-in rules. PDFs are exported at 300 or 600 dpi.

## ライセンス / License

GPL-3.0(`LICENSE`)。CCA Generator Studio の画面のコード(`ui/web`)を含みます。`ui/web/lib` の中の、他の人が書いたものは元のライセンスのままで、ライセンスの文を同じフォルダに入れています。
- pdf.js(`ui/web/lib/pdfjs`): Apache License 2.0(`LICENSE`)。文字の対応表(`cmaps`)は BSD-3-Clause、標準フォント(`standard_fonts`)は BSD-3-Clause と SIL Open Font License 1.1
- three.js(`ui/web/lib/three`): MIT License(`LICENSE`)

GPL-3.0 (`LICENSE`). Includes CCA Generator Studio's screen code (`ui/web`). Third-party files in `ui/web/lib` keep their own licenses, and the license texts are in the same folders.
- pdf.js (`ui/web/lib/pdfjs`): Apache License 2.0 (`LICENSE`). The character maps (`cmaps`) are BSD-3-Clause; the standard fonts (`standard_fonts`) are BSD-3-Clause and SIL Open Font License 1.1
- three.js (`ui/web/lib/three`): MIT License (`LICENSE`)

# 同梱しているもの・使っているもののライセンス

このパネル(cca_generator)全体は **GNU General Public License v3.0**(`LICENSE`)で配布します。
下の表の、他の人が書いたもの(MIT・Apache-2.0・BSD-3-Clause・SIL Open Font License)は、元の著作権表示とライセンスの文を残したまま同梱しています
(どれも GPL-3.0 のプログラムと一緒に配れます)。そのファイルは、元のライセンスの条件でも使えます。

## このフォルダに同梱しているもの(他の人が書いたもの)

| 同梱しているもの | 元 | ライセンス | ライセンスの文 |
|---|---|---|---|
| `third_party/rvc/`(RVC の変換の部分) | [RVC-Project/Retrieval-based-Voice-Conversion-WebUI](https://github.com/RVC-Project/Retrieval-based-Voice-Conversion-WebUI) | MIT | `third_party/rvc/LICENSE` |
| `third_party/rvc/models.py`・`attentions.py`・`commons.py`・`modules.py`・`transforms.py` のもと | [jaywalnut310/vits](https://github.com/jaywalnut310/vits) | MIT | `third_party/rvc/LICENSE-VITS` |
| `third_party/rvc/models.py`・`modules.py` の音にする部分のもと | [jik876/hifi-gan](https://github.com/jik876/hifi-gan) | MIT | `third_party/rvc/LICENSE-HiFi-GAN` |
| `third_party/rvc/rmvpe.py` のネットワークの部分のもと | [Dream-High/RMVPE](https://github.com/Dream-High/RMVPE) | Apache-2.0 | `third_party/rvc/LICENSE-RMVPE` |
| `cca/extra_models.py` の SenseNova-U1.6 の自己修正(`_sn_self_correct`)と、`cca/panel.py` の VRAM モード(`_sn_vram_kw`)のもと。配布元の `examples/interleave/self_correction.py` の手順と、`local_pipeline.py` の `vram_mode`(full / fast / balanced / low)の仕様に合わせて、このパネル用に書き直しています | [OpenSenseNova/ComfyUI-SenseNova-U1](https://github.com/OpenSenseNova/ComfyUI-SenseNova-U1)・[OpenSenseNova/SenseNova-U1](https://github.com/OpenSenseNova/SenseNova-U1) | Apache-2.0 | `LICENSE-SenseNova-U1` |
| `third_party/irodori_tts/`(Irodori-TTS の読み上げ。commit 786221b。変更点: Python 3.10・3.11 でも動くように `src/modules/vendor/irodori_v5/config.py` の `merge_dataclass_overrides` の型の書き方を変えています。モデルのダウンロードの進み具合をパネルに出すため、`src/modules/models.py`・`model_storage.py` のダウンロードを、このパネルのダウンロードの処理に変えています。左右の両方から聞こえるように、`src/nodes/generate.py` で 1 チャンネルの音声を 2 チャンネルにしています。TorchCodec が入っていない環境でも音声を読めるように、`src/modules/vendor/irodori_v5/audio_io.py`・`irodori_tts/inference_runtime.py`・`irodori_tts/codec.py` で torchaudio が使えないときは soundfile で読み書きしています / Irodori-TTS speech. Changes: the type syntax of `merge_dataclass_overrides` in `src/modules/vendor/irodori_v5/config.py` so it also runs on Python 3.10 and 3.11; downloads in `src/modules/models.py` and `model_storage.py` use this panel's downloader so the progress is shown in the panel; `src/nodes/generate.py` turns 1-channel audio into 2 channels so it plays in both ears; the audio read/write in `src/modules/vendor/irodori_v5/audio_io.py`, `irodori_tts/inference_runtime.py` and `irodori_tts/codec.py` falls back to soundfile when torchaudio can't be used, so it works without TorchCodec) | [hybskgks28275/ComfyUI-IrodoriTTS](https://github.com/hybskgks28275/ComfyUI-IrodoriTTS)・[Aratako/Irodori-TTS](https://github.com/Aratako/Irodori-TTS) | MIT | `third_party/irodori_tts/LICENSE`・`third_party/irodori_tts/src/modules/vendor/IRODORI_LICENSE` |
| `third_party/ipadapter_plus/`(Illustrious・SDXL の参照画像。追加ノードが入っていないときに使う。commit a0f451a。変更点: `__init__.py` の飾りの文字だけを外しています / Reference images for Illustrious and SDXL, used only when the add-on is not installed. Change: banner removed from `__init__.py`) | [cubiq/ComfyUI_IPAdapter_plus](https://github.com/cubiq/ComfyUI_IPAdapter_plus) | GPL-3.0 | `third_party/ipadapter_plus/LICENSE` |
| `third_party/anima_ref/`(Anima の参照画像。commit f02d54d。変更点: `__init__.py` から自動ダウンロード・Web の経路・画面の拡張を外しています / Reference images for Anima. Changes: automatic download, web route and frontend extension removed from `__init__.py`) | [ArcAnima/ComfyUI-Anima-Ref-Adapter](https://github.com/ArcAnima/ComfyUI-Anima-Ref-Adapter) | Apache-2.0 | `third_party/anima_ref/LICENSE` |
| `third_party/pdfjs/pdf.min.mjs`・`pdf.worker.min.mjs`(PDF を画像にして取り込む。pdfjs-dist 4.10.38) | [mozilla/pdf.js](https://github.com/mozilla/pdf.js) | Apache-2.0 | `third_party/pdfjs/LICENSE` |
| `third_party/pdfjs/cmaps/`(PDF の文字の対応表) | [mozilla/pdf.js](https://github.com/mozilla/pdf.js)(Adobe の CMap) | BSD-3-Clause | `third_party/pdfjs/cmaps/LICENSE` |
| `third_party/pdfjs/standard_fonts/`(PDF に入っていない標準フォントの代わり) | [mozilla/pdf.js](https://github.com/mozilla/pdf.js)(Foxit・Liberation) | BSD-3-Clause・SIL Open Font License 1.1 | `third_party/pdfjs/standard_fonts/LICENSE_FOXIT`・`LICENSE_LIBERATION` |
| `phpver/third_party/mediabunny/mediabunny.min.js`(PHP 版の動画編集で、動画の読み込みと書き出しに使う。mediabunny 1.66.8) | [Vanilagy/mediabunny](https://github.com/Vanilagy/mediabunny) | MPL-2.0 | `phpver/third_party/mediabunny/LICENSE` |
| `third_party/three/`(生成した 3D モデルを表示する。three.js 0.170.0 の three.module.min.mjs・GLTFLoader・OrbitControls・BufferGeometryUtils・TransformControls・GLTFExporter・OBJExporter・STLExporter・OBJLoader・STLLoader・SkeletonUtils・FBXLoader・TGALoader・NURBSCurve・NURBSUtils・LineSegments2・LineSegmentsGeometry・LineMaterial / Shows generated 3D models and the 3D editor; FBX for Unity assets) | [mrdoob/three.js](https://github.com/mrdoob/three.js) | MIT | `third_party/three/LICENSE` |
| `third_party/three/fflate.module.mjs`(FBX の中の圧縮を戻す。fflate 0.8.2。three.js 0.170.0 に同梱の物 / Decompresses data inside FBX files; the copy bundled with three.js 0.170.0) | [101arrowz/fflate](https://github.com/101arrowz/fflate) | MIT | ファイルの先頭 / Header of the file |
| `third_party/meshoptimizer/meshopt_simplifier.mjs`(3D 編集の「3D を整える」で、面を減らす。meshoptimizer 1.3.0 の meshopt_simplifier.js / Reduces the number of faces in the 3D editor) | [zeux/meshoptimizer](https://github.com/zeux/meshoptimizer) | MIT | `third_party/meshoptimizer/LICENSE` |
| `third_party/three-vrm/three-vrm.module.min.mjs`(3D 編集の人物に VRM を読み込んで表示する。@pixiv/three-vrm 3.6.1 / Loads and shows VRM people in the 3D editor) | [pixiv/three-vrm](https://github.com/pixiv/three-vrm) | MIT | `third_party/three-vrm/LICENSE` |
| `cca/voicefx.py`・`web/cca_voice.js`・`phpver/ui/web/cca_voice.js`(動画編集の「声の高さ・トーン」。声の形の測り方を参考にした / The way the voice envelope is measured) | [Signalsmith Stretch](https://github.com/Signalsmith-Audio/signalsmith-stretch) | MIT | Copyright (c) 2022 Geraint Luff / Signalsmith Audio Ltd. |
| `3d_addpack/vrm/`(3D 編集の人物のモデル。Sendagaya Shino・Sendagaya Shibu・Vita・Sakurada Fumiriya・HairSample_Male / Bundled VRM people) | VRoid Studio(ベータ版)のサンプルモデル(pixiv Inc. / VRoid Project)。[madjin/vrm-samples](https://github.com/madjin/vrm-samples) から入手 | CC0(各ファイルの VRM のライセンス欄) | `3d_addpack/vrm/LICENSE.txt` |
| `3d_ccapack/character/sotai_f_skin.webp`(素体の肌の絵 / Bare-body skin texture) | VRoid Studio(ベータ版)のサンプルモデル HairSample_Female(pixiv Inc. / VRoid Project)の体の絵から、描かれた下着の部分を周りの肌でうめたもの / The body texture of the VRoid Studio (beta) sample model HairSample_Female, with the painted underwear filled in with the surrounding skin. [madjin/vrm-samples](https://github.com/madjin/vrm-samples) から入手 | CC0(VRM のライセンス欄) | - |
| `web/cca_3d_ear.js`(標準の人の人耳の形 / Human ear shape of the standard person) | VRoid Studio(ベータ版)のサンプルモデル Sendagaya Shibu(pixiv Inc. / VRoid Project)の耳の部分 / The ears of the VRoid Studio (beta) sample model Sendagaya Shibu. [madjin/vrm-samples](https://github.com/madjin/vrm-samples) から入手 | CC0(VRM のライセンス欄) | - |

- `3d_addpack/vrm/` のモデルは、同梱のために小さくしています(使っていないサムネイル画像を外し、法線マップを半分の大きさにしました。形・骨・表情・揺れ物の設定はそのままです)。
- `third_party/rvc/rmvpe.py` と `third_party/rvc/infer.py` は、元のファイルから推論に使う部分だけを取り出して変更しています(各ファイルの先頭に書いています)。
- `cca/dwpose.py`(3D 編集の「画像から」)の前処理・後処理は、[IDEA-Research/DWPose](https://github.com/IDEA-Research/DWPose)(Apache-2.0)と [Megvii-BaseDetection/YOLOX](https://github.com/Megvii-BaseDetection/YOLOX)(Apache-2.0)の推論の手順に合わせて書き直したものです(OpenCV を使わない形に変更。ファイルの先頭に書いています)。
- SenseNova-U1.6 の追加ノード本体(ComfyUI-SenseNova-U1)と sensenova-u1 パッケージは同梱していません。上の行は、その仕様に合わせて書いた部分(Apache-2.0 §4 に従い、ライセンスの文を `LICENSE-SenseNova-U1` に同梱し、変更したことを該当ファイルの先頭に書いています)です。
- ほかのファイル(パネル・画像編集・動画編集・書き出し・おすすめのプロンプト・使い方の文など)は、このパネルのために書いたものです。

## 同梱していないもの(使う人が入れる・自動でダウンロードする)

モデルのファイルは同梱していません。各モデルのライセンスは、パネルの「📋 モデルの選び方・ライセンス」に出ます。

| もの | 入れ方 | ライセンス |
|---|---|---|
| HuBERT(`hubert_base`)・RMVPE(`rmvpe.pt`) | RVC を初めて使うときに [lj1995/VoiceConversionWebUI](https://huggingface.co/lj1995/VoiceConversionWebUI) から自動でダウンロード | MIT |
| RVC の声のモデル(`.pth`・`.index`) | 使う人が用意 | モデルごと |
| DWPose のモデル(`yolox_l.onnx`・`dw-ll_ucoco_384.onnx`。3D 編集の「画像から」で使う) | **同梱しません**。3D 編集の「画像から」で「ダウンロードする」を押して確認したときだけ [yzd-v/DWPose](https://huggingface.co/yzd-v/DWPose) から `models/dwpose` にダウンロード(手で入れてもよい) | Apache-2.0 |
| 3D 編集で読み込む VRM(「VRM を読み込む」・input / output フォルダの `.vrm`) | 使う人が用意 | モデルごと(「人物」の「体格」にモデルの作者・ライセンスが出ます) |
| onnxruntime(DWPose の読み取りに使う。OpenCV が入っていればそちらでも動きます) | 使う人が入れる(任意) | MIT |
| 追加ノード(ComfyUI-QwenTTS・ComfyUI-LatentSyncWrapper・ComfyUI_FL-HeartMuLa・kandinsky6・ComfyUI-SenseNova-U1 など) | 使う人がインストール | 追加ノードごと(ComfyUI-QwenTTS は GPL-3.0、ComfyUI-SenseNova-U1 は Apache-2.0 など) |
| ComfyUI 本体と、そこに入っているライブラリ(PyTorch・torchaudio・transformers・scipy・Pillow・PyAV など) | ComfyUI に入っているものを使う | 各ライブラリのライセンス(ComfyUI は GPL-3.0) |
| Google Fonts のフォント | 動画編集で使う人がダウンロード | フォントごと(多くは SIL Open Font License) |
| `.index` を使うときの faiss | 使う人が入れる(任意) | MIT |
| 文章を書く AI のモデル(Qwen3.5-9B・Qwen3 Swallow など。`.gguf`・Hugging Face の形式) | 使う人が用意(配布元のライセンスに従う) | モデルごと |
| anima_ref_adapter_v2_r64(Anima の参照画像) | **同梱しません**。使う人がボタンを押してダウンロードするか、手で入れる([ElectronGirl/anima-ref-adapter](https://huggingface.co/ElectronGirl/anima-ref-adapter)) | CircleStone Non-Commercial License |
| moss_image_edit_charref_v2(MOSS の参照画像) | **同梱しません**。使う人がボタンを押してダウンロードするか、手で入れる([pleiades7/moss-image-edit-charref-v2](https://huggingface.co/pleiades7/moss-image-edit-charref-v2))。画像の位置の決め方と参照の強め方は、同じ配布元のノード(`custom_nodes/moss_image_charref`)の式に合わせています / Not bundled. The reference layout and guidance follow the node from the same repository | MIT |
| krea2_identity_edit_v1_2・v2 / krea2_general_edit_v2(通常・r128・r64。Krea2 の参照画像。v2 は非商用だけ無料: Krea 2 Identity Edit V2 License) | **同梱しません**。使う人がボタンを押してダウンロードするか、手で入れる([conradlocke/krea2-identity-edit](https://huggingface.co/conradlocke/krea2-identity-edit))。渡し方は [lbouaraba/comfyui-krea2edit](https://github.com/lbouaraba/comfyui-krea2edit)(Apache-2.0)に合わせています / Not bundled. The conditioning follows comfyui-krea2edit | Krea 2 Community License |
| noobIPAMARK1_mark1(Illustrious の参照画像) | **同梱しません**。使う人がボタンを押してダウンロードするか、手で入れる([subby2006/noob-ipa](https://huggingface.co/subby2006/noob-ipa)) | Fair AI Public License 1.0-SD |
| ip-adapter-plus_sdxl_vit-h・CLIP-ViT-bigG-14・CLIP-ViT-H-14(Illustrious・SDXL の参照画像) | **同梱しません**。使う人がボタンを押してダウンロードするか、手で入れる([h94/IP-Adapter](https://huggingface.co/h94/IP-Adapter)) | Apache-2.0 |
| Qwen3-VL-2B-Instruct(3D 編集の画像認識) | 使う人がボタンを押してダウンロード(任意。同梱しません) | Apache-2.0 |
| transformers・bitsandbytes・llama-cpp-python | 使う人が入れる(任意。transformers は ComfyUI に入っているものを使う) | Apache-2.0・MIT・MIT |
| textlint と、そのルール | **同梱しません**。使う人が Node.js と npm で入れる(任意) | MIT(ルールごとに別) |
| pypdf(PDF の読み込み) | 使う人が入れる(任意) | BSD-3-Clause |
<!-- | comfyui_LLM_party | **同梱していません**。使う場合は、使う人が ComfyUI Manager などで入れます(入れ方はパネルに出ます)。使う版を固定してください(このパネルで対応を確かめた版: v1.5.0・コミット 3790b26 / Tested version: v1.5.0, commit 3790b26) | AGPL-3.0(部品ごとに別のライセンスが重なります) | -->

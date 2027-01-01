
NONE = "(none)"
TASKS_ALL = ["T2I", "I2I", "T2V", "I2V", "R2V", "TTS", "TTD", "TTC", "T2M", "VC", "LIP", "I23D"]
TASK_LABELS = {
    "T2I": "テキスト → 画像",
    "I2I": "画像 → 画像",
    "T2V": "テキスト → 動画",
    "I2V": "画像 → 動画",
    "R2V": "参照画像 → 動画",
    "TTS": "テキスト読み上げ(プリセットの声)",
    "TTD": "テキスト読み上げ(声を文章で指定)",
    "TTC": "テキスト読み上げ(ボイスクローン)",
    "T2M": "テキスト → 音楽",
    "VC": "ボイスチェンジ(音声 → 音声)",
    "LIP": "リップシンク(動画 + 音声)",
    # 3D
    "I23D": "画像 → 3D",
}
ROUTE_COUNT = 29
MAX_IMAGE_SLOTS = 10
IMAGE_WIDGETS = ["image"] + [f"image_{i}" for i in range(2, MAX_IMAGE_SLOTS + 1)]

EDIT_FORMATS = ["ai-toolkit", "ai-toolkit (kv_cache off)", "Moss-Image-Edit"]
EDIT_FORMAT_AUTO = "自動"
REF_SIZE_AUTO = "自動(Edit LoRA に合わせる)"
REF_SIZE_SAME = "出力と同じ"
REF_SIZES = {REF_SIZE_AUTO: -1, REF_SIZE_SAME: 0, "長辺 512": 512, "長辺 768": 768, "長辺 1024": 1024}
REF_SIZE_OLD = {"出力と同じ(推奨)": REF_SIZE_SAME, "長辺 512(背景・場面を変えるとき)": "長辺 512",
                "長辺 768(メモリが足りないとき)": "長辺 768"}
VRAM_AUTO = "自動"
VRAM_FULL = "full"
VRAM_FAST = "fast"
VRAM_BALANCED = "balanced"
VRAM_LOW = "low"
VRAM_MODES = [VRAM_AUTO, VRAM_FULL, VRAM_FAST, VRAM_BALANCED, VRAM_LOW]
SIZE_MODE_KEEP = "サイズ指定"
SIZE_MODE_SCALE = "倍率指定"
SIZE_MODES = [SIZE_MODE_KEEP, SIZE_MODE_SCALE]
RESIZE_KEEP = "画像1のサイズ"
RESIZE_JUST = "そのまま拡大縮小"
RESIZE_CROP = "切り抜いて拡大縮小"
RESIZE_FILL = "余白を埋めて拡大縮小"
RESIZE_MODES = [RESIZE_KEEP, RESIZE_JUST, RESIZE_CROP, RESIZE_FILL]
HIRES_METHODS = {"Lanczos": "lanczos", "Bicubic": "bicubic", "Bilinear": "bilinear",
                 "Nearest": "nearest-exact", "Area": "area"}

BASES = {
    "MOSS": dict(
        loader="unet", kind="image", tasks=["T2I", "I2I"],
        routes={"T2I": 0, "I2I": 1}, negative=True, turbo=True,
        layout={"T2I": "moss"},
        max_images={"I2I": 1}, mask={"I2I": True}, hires=True,
        ref_max_edge={"I2I": True},
        image_names={"I2I": ("Picture 1", "Picture 2")},
        image_roles={"I2I": ("編集する画像", "")},
    ),
    "SD1.5": dict(
        loader="ckpt", kind="image", tasks=["T2I", "I2I"],
        routes={"T2I": 2, "I2I": 3}, negative=True, turbo=False, hires=True, max_images={"I2I": 1},
        mask={"I2I": True}, full_mask_if_empty={"I2I": True},
    ),
    "SDXL": dict(
        loader="ckpt", kind="image", tasks=["T2I", "I2I"],
        routes={"T2I": 4, "I2I": 5}, negative=True, turbo=False, hires=True, max_images={"I2I": 1},
        mask={"I2I": True}, full_mask_if_empty={"I2I": True},
    ),
    "Illustrious": dict(
        loader="ckpt", kind="image", tasks=["T2I", "I2I"],
        routes={"T2I": 6, "I2I": 7}, negative=True, turbo=False, hires=True, max_images={"I2I": 1},
        mask={"I2I": True}, full_mask_if_empty={"I2I": True},
    ),
    "Anima": dict(
        loader="unet", kind="image", tasks=["T2I", "I2I"],
        routes={"T2I": 8, "I2I": 21}, negative=True, turbo=False, hires=True, max_images={"I2I": 1},
        mask={"I2I": True}, full_mask_if_empty={"I2I": True},
    ),
    "Krea2": dict(
        loader="unet", kind="image", tasks=["T2I", "I2I"],
        routes={"T2I": 9, "I2I": 22}, negative=False, turbo=False, hires=True, max_images={"I2I": 1},
        mask={"I2I": True}, full_mask_if_empty={"I2I": True},
    ),
    "Qwen Image": dict(
        loader="unet", kind="image", tasks=["T2I", "I2I"],
        routes={"T2I": 10, "I2I": 11}, negative=True, turbo=True, max_images={"I2I": 2}, hires=True,
        mask={"I2I": True}, full_mask_if_empty={"I2I": True},
        image_names={"I2I": ("first image", "second image")},
        image_roles={"I2I": ("編集する画像", "取り入れたい物・服など(任意)")},
        task_scoped=["unet_name", "turbo_lora_name", "loras"],
    ),
    **{name: dict(
        loader="unet", kind="image", tasks=["T2I", "I2I"], family="FLUX.2 Klein",
        routes={"T2I": 23, "I2I": 23}, negative=True, turbo=False, max_images={"I2I": 4}, denoise=False,
        mask={"I2I": True},
        image_names={"I2I": ("image 1", "image 2", "image 3", "image 4")},
        image_roles={"I2I": ("編集する画像", "参照画像(任意)", "参照画像(任意)", "参照画像(任意)")},
    ) for name in ("FLUX.2 Klein 4B", "FLUX.2 Klein 4B Base", "FLUX.2 Klein 9B", "FLUX.2 Klein 9B Base")},
    **{name: dict(
        loader="unet", kind="image", tasks=["T2I", "I2I"], family="FLUX.3 Klein",
        routes={"T2I": 24, "I2I": 24}, negative=True, turbo=False, max_images={"I2I": 10}, denoise=False,
        mask={"I2I": True},
        layout={"T2I": "flux3", "I2I": "flux3"},
        image_names={"I2I": tuple(f"<ref_image_{i}>" for i in range(10))},
        image_roles={"I2I": ("編集する画像",) + ("参照画像(任意)",) * 9},
    ) for name in ("FLUX.3 Klein", "FLUX.3 Klein Distilled")},
    "SenseNova-U1.6": dict(
        loader="sn", kind="image", tasks=["T2I", "I2I"], needs_node="SenseNovaU1ModelLoader",
        routes={"T2I": 27, "I2I": 27}, negative=False, turbo=True, sampler=False, denoise=False, max_images={"I2I": 10},
        image_roles={"I2I": ("編集する画像",) + ("参照画像(任意)",) * 9},
        lists={"unet_name": "sn_models"}, labels={"*": {"unet_name": "モデル"}},
    ),
    "MiniMax-H3-Image": dict(
        loader="unet", kind="image", tasks=["T2I", "I2I"], hidden=True,
        routes={"T2I": 12, "I2I": 13}, negative=False, turbo=True, max_images={"I2I": 2},
        mask={"I2I": True},
        auto_size_i2i=True,
        image_names={"I2I": ("<Picture 1>", "<Picture 2>")},
        image_roles={"I2I": ("編集する画像", "参照画像(任意)")},
    ),
    "Wan2.2 14B": dict(
        loader="wan14", kind="video", tasks=["T2V", "I2V"],
        routes={"T2V": 14, "I2V": 15}, negative=True, turbo=True, max_images={"I2V": 2},
        denoise=False, task_scoped=["turbo_lora_name", "turbo_lora_low_name", "loras"],
        image_roles={"I2V": ("最初のフレーム", "最後のフレーム(任意)")},
    ),
    "Wan2.2 5B": dict(
        loader="unet", kind="video", tasks=["T2V", "I2V"],
        routes={"T2V": 16, "I2V": 17}, negative=True, turbo=True, max_images={"I2V": 1},
        image_roles={"I2V": ("最初のフレーム", "")},
    ),
    "LTX-2.5": dict(
        loader="unet", kind="video", tasks=["T2V", "I2V"],
        routes={"T2V": 25, "I2V": 25}, negative=False, turbo=False, max_images={"I2V": 2},
        audio_vae=True, cfg=False, steps=False, sampler=False, latent_upscale=True, denoise=False, audio=True,
        image_roles={"I2V": ("最初のフレーム", "最後のフレーム(任意)")},
    ),
    "Kandinsky 6": dict(
        loader="k6", kind="video", tasks=["T2V", "I2V"], needs_node="Kandinsky6Sampler",
        routes={"T2V": 26, "I2V": 26}, negative=True, turbo=False, max_images={"I2V": 1}, denoise=False, audio=True,
        image_roles={"I2V": ("最初のフレーム",)},
    ),
    "Prism-T8": dict(
        loader="prism", kind="video", tasks=["T2V", "I2V"], needs_node="PrismNativeSampler",
        labels={"*": {"unet_name": "映像のモデル(High-Noise)", "wan_low_unet": "映像のモデル(Low-Noise)"}},
        routes={"T2V": 28, "I2V": 28}, negative=True, turbo=True, max_images={"I2V": 1}, denoise=False, audio=True,
        audio_vae=True, sampler=False,
        image_roles={"I2V": ("最初のフレーム",)},
    ),
    "MiniMax H3": dict(
        loader="unet", kind="video", tasks=["T2V", "I2V", "R2V"], hidden=True,
        routes={"T2V": 18, "I2V": 19, "R2V": 20}, negative=False, turbo=True, mid_frame=True, fixed_fps=True, audio=True,
        max_images={"I2V": 3, "R2V": 2}, audio_vae=True,
        cfg=False,
        task_scoped=["turbo_lora_name"],
        image_names={"R2V": ("<Picture 1>", "<Picture 2>")},
        image_roles={"I2V": ("最初のフレーム", "途中のフレーム(任意)", "最後のフレーム(任意)"),
                     "R2V": ("参照画像", "参照画像(任意)")},
    ),
    "Irodori-TTS": dict(
        loader="audio", kind="audio", tasks=["TTS", "TTD", "TTC"], gen="irodori", needs_node="IrodoriTTSGenerate",
        negative=False, turbo=False, steps=False, cfg=False, sampler=False, denoise=False,
        labels={"TTS": {"positive": "読み上げるテキスト", "positive_ph": "読み上げる日本語を書きます。[whisper] のような英語のタグや <whisper>…</whisper> で話し方を指定できます"},
                "TTD": {"positive": "読み上げるテキスト", "negative": "声の説明", "positive_ph": "読み上げる日本語を書きます。[whisper] のような英語のタグで話し方を指定できます",
                        "negative_ph": "どんな声か。例: 落ち着いた低めの声の大人の男性"},
                "TTC": {"positive": "読み上げるテキスト", "positive_ph": "参照音声の声で読み上げる日本語を書きます"}},
    ),
    "HeartMuLa": dict(
        loader="audio", kind="audio", tasks=["T2M"], gen="heartmula", needs_node="FL_HeartMuLa_Sampler",
        negative=False, turbo=False, steps=False, cfg=True, sampler=False, denoise=False,
        labels={"*": {"positive": "スタイル(タグ)", "negative": "歌詞", "cfg": "CFG(スタイル・歌詞への近さ)",
                      "positive_ph": "ジャンル・声・雰囲気・楽器をカンマで区切って。例: j-pop, female vocal, bright, piano",
                      "negative_ph": "[Verse] [Chorus] などで区切って書きます"}},
    ),
    "ACE-Step 1.5": dict(
        loader="ace", kind="audio", tasks=["T2M"], gen="ace", needs_node="TextEncodeAceStepAudio1.5",
        negative=False, turbo=False, steps=True, cfg=True, sampler=True, denoise=False,
        labels={"*": {"positive": "曲の説明(キャプション)", "negative": "歌詞", "clip_name": "テキストエンコーダー(0.6B)",
                      "clip_name_2": "言語モデル(LM)", "positive_ph": "曲の雰囲気・ジャンル・楽器・声など。タグでも文でも",
                      "negative_ph": "[Verse] [Chorus] などで区切って書きます(歌なしは下の「歌なし」)"}},
    ),
    "Qwen3-TTS": dict(
        loader="audio", kind="audio", tasks=["TTS", "TTD", "TTC"], gen="qwen_tts", needs_node="AILab_Qwen3TTSCustomVoice",
        negative=False, turbo=False, steps=False, cfg=False, sampler=False, denoise=False,
        labels={"TTS": {"positive": "読み上げるテキスト", "negative": "話し方の指示(任意)", "positive_ph": "読み上げるテキストを書きます",
                        "negative_ph": "例: Speak gently and calmly.(空なら指示なし)"},
                "TTD": {"positive": "読み上げるテキスト", "negative": "声の説明", "positive_ph": "読み上げるテキストを書きます",
                        "negative_ph": "どんな声か。例: A calm, deep adult male voice."},
                "TTC": {"positive": "読み上げるテキスト", "positive_ph": "参照音声の声で読み上げるテキストを書きます"}},
    ),
    "RVC": dict(
        loader="audio", kind="audio", tasks=["VC"], gen="rvc", needs_node="CCARVCConvert",
        negative=False, turbo=False, steps=False, cfg=False, sampler=False, denoise=False,
    ),
    "LatentSync 1.6": dict(
        loader="audio", kind="audio", tasks=["LIP"], gen="latentsync", needs_node="LatentSyncNode", output="video",
        negative=False, turbo=False, steps=True, cfg=True, sampler=False, denoise=False,
        labels={"*": {"steps": "ステップ数", "cfg": "リップシンクの強さ"}},
    ),
    "Poiko3D_cocoamix": dict(
        loader="3d", kind="3d", tasks=["I23D"], gen="chara3d", label="っぽい子3D(CCAオリジナル)", needs_node=None, output="3d",
        negative=False, turbo=False, steps=False, cfg=False, sampler=False, denoise=False, max_images={"I23D": 1},
        image_roles={"I23D": ("キャラクターの絵",)},
    ),
    "TRELLIS.2": dict(
        loader="3d", kind="3d", tasks=["I23D"], gen="trellis2", needs_node="Trellis2Conditioning", output="3d",
        negative=False, turbo=False, steps=False, cfg=False, sampler=False, denoise=False, max_images={"I23D": 8},
        image_roles={"I23D": ("3D にする画像(正面)", "左側面(任意)", "背面(任意)", "右側面(任意)") + ("ほかの向き(任意)",) * 4},
        lists={"clip_name": "clip_visions", "clip_name_2": "bg_models"},
        labels={"*": {"unet_name": "モデル", "vae_name": "形の VAE", "audio_vae_name": "色の VAE",
                      "clip_name": "画像エンコーダー", "clip_name_2": "背景除去モデル"}},
    ),
    "Unlimited-SVG": dict(
        loader="svg", kind="image", tasks=["I2I"], gen="usvg", needs_node="UnlimitedSVG_ImageToSVG", output="image",
        negative=False, turbo=False, steps=False, cfg=False, sampler=False, denoise=False, max_images={"I2I": 1},
        image_roles={"I2I": ("SVG にする画像",)}, labels={"*": {"clip_name": "モデル"}},
    ),
}

BASE_DEFAULT_FLAGS = dict(
    auto_size_i2i=False, denoise=True, audio_vae=False, cfg=True,
    mask={}, image_roles={}, task_scoped=[], full_mask_if_empty={}, ref_max_edge={},
    image_names={}, hires=False,
    hidden=False, steps=True, sampler=True, latent_upscale=False, needs_node=None,
    mid_frame=False, fixed_fps=False, family=None,
    layout={}, audio=False,
    gen=None, labels={}, output="audio", max_images={}, routes={},
    lists={},
)

TYPE_NOTES = {
    "MOSS": "自然な文章で書く・画像の編集もできる",
    "SD1.5": "軽い・タグで書く",
    "SDXL": "タグでも文章でも書ける",
    "Illustrious": "アニメ絵・タグで書く",
    "Anima": "アニメ絵・タグで書く",
    "Krea2": "写実的・8 ステップで速い",
    "Qwen Image": "文字に強い・2 枚の画像で編集できる",
    "FLUX.2 Klein 4B": "おすすめ。蒸留版でとても速い(4 ステップ)・軽い",
    "FLUX.2 Klein 4B Base": "非蒸留版。遅い(20 ステップ)が CFG・ネガティブが効く",
    "FLUX.2 Klein 9B": "蒸留版で速い(4 ステップ)。4B より細かいが重い",
    "FLUX.2 Klein 9B Base": "非蒸留版。遅い(20 ステップ)が CFG・ネガティブが効く・重い",
    "FLUX.3 Klein": "通常版。じっくり作る(50 ステップ)・CFG・ネガティブが効く",
    "FLUX.3 Klein Distilled": "蒸留版。速い(16 ステップ)・CFG は 1 固定",
    "Wan2.2 14B": "高品質・遅い(High / Low の 2 モデル)",
    "Wan2.2 5B": "軽い(1 モデル)",
    "LTX-2.5": "音声も一緒に作る・蒸留版で速い",
    "Kandinsky 6": "音声も一緒に作る・追加ノード kandinsky6 が必要",
    "Prism-T8": "音声も一緒に作る・追加ノード Comfyui-Prism-T8 が必要・NVIDIA の GPU 専用",
    "Prism-T8 Turbo": "Prism-T8 を 8 ステップで速く(FreeVideo の加速・蒸留 LoRA 2 つが必要)",
    "HeartMuLa": "スタイルと歌詞から歌入りの曲を作る(最長 4 分)",
    "ACE-Step 1.5": "曲の説明と歌詞から曲を作る・速い(Turbo は 8 ステップ)",
    "Qwen3-TTS": "テキスト読み上げ・声を文章で指定・ボイスクローン(10 言語)",
    "Irodori-TTS": "日本語の読み上げ・声を文章で指定・ボイスクローン(タグで話し方を指定。最長 60 秒)",
    "RVC": "ボイスチェンジ: 音声の声を、RVC で学習した声に変える(Qwen3-TTS の結果にも使える)",
    "LatentSync 1.6": "リップシンク: 動画の人物の口の動きを音声に合わせて作り直す",
    "SenseNova-U1.6": "文章で細かく書く・参照画像 10 枚までで編集・追加ノード ComfyUI-SenseNova-U1 が必要",
    "Poiko3D_cocoamix": "これはAIモデルではなく、画像を識別して作成するものです",
    "TRELLIS.2": "画像 1 枚(4 面図なら 4 枚)から、色付きの 3D モデル(GLB)を作る",
    "Unlimited-SVG": "画像を SVG(線と面のデータ)にする・i2i 専用・追加ノード ComfyUI-UnlimitedSVG が必要",
}
TURBO_NOTE = "{base} を少ないステップで速く(Turbo LoRA が必要)"


def _build_types():
    types, order = {}, []
    for base, b in BASES.items():
        info = dict(BASE_DEFAULT_FLAGS)
        info.update(b)
        info.update(base=base, name=base, is_turbo=False)
        info["family"] = b.get("family") or base
        types[base] = info
        order.append(base)
        if b.get("turbo"):
            t = dict(info)
            t.update(name=base + " Turbo", is_turbo=True)
            types[t["name"]] = t
            order.append(t["name"])
    return types, order


TYPE_INFO, MODEL_TYPES = _build_types()
for _t, _i in TYPE_INFO.items():
    _i["note"] = TYPE_NOTES.get(_t) or (TURBO_NOTE.format(base=_i["base"]) if _i["is_turbo"] else "")


def layout_kind(model_type, task):
    info = TYPE_INFO.get(model_type)
    native = (info or {}).get("layout", {}).get(task) if info else None
    if native:
        return native
    from .regional import adv_supported
    return "region" if adv_supported(model_type, task) else None
VISIBLE_TYPES = [t for t in MODEL_TYPES if not TYPE_INFO[t]["hidden"]]



class Hint:
    def __init__(self, *all_tokens, exclude=(), fallback=None, path=False):
        self.all = [t.lower() for t in all_tokens]
        self.exclude = [t.lower() for t in exclude]
        self.fallback = fallback
        self.path = path

    def match(self, filename):
        f = filename.replace("\\", "/").lower()
        b = f if self.path else f.rsplit("/", 1)[-1]
        return all(t in b for t in self.all) and not any(t in b for t in self.exclude)


UMT5 = "umt5_xxl_fp8_e4m3fn_scaled"
QWEN_VAE = "qwen_image_vae"
MINIMAX_H3_TURBO = Hint("minimax_h3", "fl2v", "turbo", "8step", "comfyui",
                        fallback="minimax_h3_fl2v_turbo_8step_v1.2_768p_comfyui_bf16")
MINIMAX_H3_REF_TURBO = Hint("minimax_h3", "ref2v", "turbo", "8step", "comfyui",
                            fallback="minimax_h3_ref2v_turbo_8step_v1.1_768p_comfyui_bf16")
MINIMAX_IMAGE_TURBO = Hint("minimax_h3", "pdmd", fallback="minimax_h3_pdmd_2nfe_comfyui")

TYPE_DEFAULTS = {
    "MOSS": dict(
        unet_name="moss_image_sft_int8_convrot", clip_name="qwen3.5_9b_w4a8_gptq",
        clip_type="moss_image", vae_name="flux2-vae_small",
    ),
    "MOSS Turbo": dict(
        unet_name="moss_image_sft_int8_convrot", clip_name="qwen3.5_9b_w4a8_gptq",
        clip_type="moss_image", vae_name="flux2-vae_small",
        turbo_lora_name="8-steps-dmd-lora", turbo_lora_strength=1.0,
    ),
    "SD1.5": dict(ckpt_name=NONE),
    "SDXL": dict(ckpt_name=NONE),
    "Illustrious": dict(ckpt_name="CMAnimaZ2"),
    "Anima": dict(
        unet_name=Hint("anima", exclude=("lora", "vae")), clip_name="qwen_3_06b_base",
        clip_type="stable_diffusion", vae_name=QWEN_VAE,
    ),
    "Krea2": dict(
        unet_name="Krea2cocoamix3", clip_name="qwen3vl_4b_fp8_scaled",
        clip_type="krea2", vae_name=QWEN_VAE,
    ),
    "Qwen Image": dict(
        clip_name="qwen_2.5_vl_7b_fp8_scaled", clip_type="qwen_image", vae_name=QWEN_VAE,
    ),
    "Qwen Image Turbo": dict(
        clip_name="qwen_2.5_vl_7b_fp8_scaled", clip_type="qwen_image", vae_name=QWEN_VAE,
    ),
    "FLUX.2 Klein 4B": dict(
        unet_name="flux-2-klein-4b-fp8", clip_name="qwen_3_4b", clip_type="flux2", vae_name="flux2-vae"),
    "FLUX.2 Klein 4B Base": dict(
        unet_name="flux-2-klein-base-4b-fp8", clip_name="qwen_3_4b", clip_type="flux2", vae_name="flux2-vae"),
    "FLUX.2 Klein 9B": dict(
        unet_name="flux-2-klein-9b-fp8", clip_name="qwen_3_8b_fp8mixed", clip_type="flux2", vae_name="flux2-vae"),
    "FLUX.2 Klein 9B Base": dict(
        unet_name="flux-2-klein-base-9b-fp8", clip_name="qwen_3_8b_fp8mixed", clip_type="flux2", vae_name="flux2-vae"),
    "FLUX.3 Klein": dict(
        unet_name="flux3-image-klein-base-int8-convrot", clip_name="qwen3vl_4b_int8_convrot",
        clip_type="flux3", vae_name="flux2-vae"),
    "FLUX.3 Klein Distilled": dict(
        unet_name="flux3-image-klein-int8-convrot", clip_name="qwen3vl_4b_int8_convrot",
        clip_type="flux3", vae_name="flux2-vae"),
    "LTX-2.5": dict(
        unet_name="ltx-2.5-22b-distilled-transformer-comfy-int8-convrot",
        clip_name="gemma4-12b-with-proj-ltx-2.5-comfy-int8-convrot", clip_type="ltxv",
        vae_name="ltx-2.5-video-vae-bf16", audio_vae_name="ltx-2.5-audio-vae-bf16",
        latent_upscale_name="ltx-2.5-latent-spatial-upscaler-x2-bf16-1.0"),
    "Kandinsky 6": dict(
        unet_name=Hint("kandinsky-6", "distill", exclude=("lite",), path=True,
                       fallback="Kandinsky-6.0-Pro-distill-5s-Diffusers/transformer/diffusion_pytorch_model"),
        clip_name="qwen_2.5_vl_7b", clip_name_2="clip_l", vae_name="hunyuan_video_vae_bf16"),
    "Prism-T8": dict(
        unet_name="prism_alpha_video_dit_int8_convrot", clip_name="prism_alpha_text_encoder_int8_convrot",
        vae_name="prism_alpha_video_vae_bf16", audio_vae_name="prism_alpha_audio_vae_bf16",
        prism_audio_unet="prism_alpha_audio_dit_int8_convrot", prism_bridge_unet="prism_alpha_dual_tower_bridge_int8_convrot"),
    "Prism-T8 Turbo": dict(
        unet_name="prism_alpha_video_dit_int8_convrot", clip_name="prism_alpha_text_encoder_int8_convrot",
        vae_name="prism_alpha_video_vae_bf16", audio_vae_name="prism_alpha_audio_vae_bf16",
        prism_audio_unet="prism_alpha_audio_dit_int8_convrot", prism_bridge_unet="prism_alpha_dual_tower_bridge_int8_convrot",
        turbo_lora_name=Hint("lightx2v", "260412", "high", fallback="Wan_2_2_I2V_A14B_HIGH_lightx2v_4step_lora_260412_rank_256_fp16"),
        turbo_lora_low_name=Hint("lightx2v", "260412", "low", fallback="Wan_2_2_I2V_A14B_LOW_lightx2v_4step_lora_260412_rank_256_fp16")),
    "MiniMax-H3-Image": dict(
        unet_name=Hint("minimax", "h3", "image", exclude=("vae", "lora", "pdmd")),
        clip_name="qwen3vl_32b_minimax_h3_int8_convrot", clip_type="minimax",
        vae_name="minimax_h3_image_vae_fp16",
    ),
    "MiniMax-H3-Image Turbo": dict(
        unet_name=Hint("minimax", "h3", "image", exclude=("vae", "lora", "pdmd")),
        clip_name="qwen3vl_32b_minimax_h3_int8_convrot", clip_type="minimax",
        vae_name="minimax_h3_image_vae_fp16",
        turbo_lora_name=MINIMAX_IMAGE_TURBO, turbo_lora_strength=1.0,
    ),
    "Wan2.2 14B": dict(clip_name=UMT5, clip_type="wan", vae_name="wan_2.1_vae"),
    "Wan2.2 14B Turbo": dict(clip_name=UMT5, clip_type="wan", vae_name="wan_2.1_vae"),
    "Wan2.2 5B": dict(
        unet_name=Hint("wan2.2", "5b", exclude=("lora", "vae")),
        clip_name=UMT5, clip_type="wan", vae_name="wan2.2_vae",
    ),
    "Wan2.2 5B Turbo": dict(
        unet_name=Hint("wan2.2", "5b", exclude=("lora", "vae")),
        clip_name=UMT5, clip_type="wan", vae_name="wan2.2_vae",
        turbo_lora_name=Hint("fastwan", "5b", exclude=("vae",), fallback="Wan2_2_5B_FastWanFullAttn_lora_rank_128_bf16"),
    ),
    "MiniMax H3": dict(
        unet_name=Hint("minimax", "h3", exclude=("image", "vae", "lora", "audio")),
        clip_name="qwen3vl_32b_minimax_h3_nvfp4_awq", clip_type="minimax",
        vae_name="minimax_h3_video_vae_int8_convrot", audio_vae_name="minimax_h3_audio_vae_fp32",
    ),
    "MiniMax H3 Turbo": dict(
        unet_name=Hint("minimax", "h3", exclude=("image", "vae", "lora", "audio")),
        clip_name="qwen3vl_32b_minimax_h3_nvfp4_awq", clip_type="minimax",
        vae_name="minimax_h3_video_vae_int8_convrot", audio_vae_name="minimax_h3_audio_vae_fp32",
    ),
}


def _p(steps, cfg, sampler, scheduler, denoise, width, height, **extra):
    d = dict(steps=steps, cfg=cfg, sampler_name=sampler, scheduler=scheduler,
             denoise=denoise, width=width, height=height)
    d.update(extra)
    return d


MOSS_EDIT_LORA = "moss_image_edit_lora_rank_64_bf16"
WAN14_UNETS = {
    "T2V": dict(wan_high_unet="wan2.2_t2v_high_noise_14B_fp8_scaled",
                wan_low_unet="wan2.2_t2v_low_noise_14B_fp8_scaled"),
    "I2V": dict(wan_high_unet="wan2.2_i2v_high_noise_14B_fp8_scaled",
                wan_low_unet="wan2.2_i2v_low_noise_14B_fp8_scaled"),
}
WAN14_TURBO_LORAS = {
    "T2V": dict(turbo_lora_name=Hint("wan2.2", "t2v", "4step", "high", fallback="wan2.2_t2v_lightx2v_4steps_lora_v1.1_high_noise"),
                turbo_lora_low_name=Hint("wan2.2", "t2v", "4step", "low", fallback="wan2.2_t2v_lightx2v_4steps_lora_v1.1_low_noise")),
    "I2V": dict(turbo_lora_name=Hint("wan2.2", "i2v", "4step", "high", fallback="wan2.2_i2v_lightx2v_4steps_lora_v1_high_noise"),
                turbo_lora_low_name=Hint("wan2.2", "i2v", "4step", "low", fallback="wan2.2_i2v_lightx2v_4steps_lora_v1_low_noise")),
}

TASK_DEFAULTS = {
    "MOSS": {
        "T2I": _p(50, 3.0, "euler", "simple", 1.0, 1024, 1024),
        "I2I": _p(30, 4.0, "euler", "normal", 1.0, 1024, 1024,
                  edit_lora_name=MOSS_EDIT_LORA, edit_lora_strength=1.0),
    },
    "MOSS Turbo": {
        "T2I": _p(8, 1.0, "er_sde", "simple", 1.0, 1024, 1024),
        "I2I": _p(8, 1.0, "er_sde", "simple", 1.0, 1024, 1024,
                  edit_lora_name=MOSS_EDIT_LORA, edit_lora_strength=1.0),
    },
    "SD1.5": {
        "T2I": _p(20, 7.0, "euler", "normal", 1.0, 512, 512),
        "I2I": _p(20, 7.0, "euler", "normal", 0.6, 512, 512),
    },
    "SDXL": {
        "T2I": _p(30, 7.0, "euler", "normal", 1.0, 1024, 1024),
        "I2I": _p(30, 7.0, "euler", "normal", 0.6, 1024, 1024),
    },
    "Illustrious": {
        "T2I": _p(28, 5.0, "euler_ancestral", "normal", 1.0, 1024, 1024),
        "I2I": _p(28, 5.0, "euler_ancestral", "normal", 0.6, 1024, 1024),
    },
    "Anima": {
        "T2I": _p(30, 4.0, "er_sde", "simple", 1.0, 1024, 1024),
        "I2I": _p(30, 4.0, "er_sde", "simple", 0.6, 1024, 1024),
    },
    "Krea2": {
        "T2I": _p(8, 1.0, "er_sde", "simple", 1.0, 1024, 1024),
        "I2I": _p(8, 1.0, "er_sde", "simple", 0.6, 1024, 1024),
    },
    "Qwen Image": {
        "T2I": _p(20, 2.5, "euler", "simple", 1.0, 1024, 1024,
                  unet_name=Hint("qwen_image", exclude=("edit", "vae", "lora", "vl"))),
        "I2I": _p(20, 2.5, "euler", "simple", 1.0, 1024, 1024,
                  unet_name=Hint("qwen_image_edit", exclude=("vae", "lora"))),
    },
    "Qwen Image Turbo": {
        "T2I": _p(8, 1.0, "euler", "simple", 1.0, 1024, 1024,
                  unet_name=Hint("qwen_image", exclude=("edit", "vae", "lora", "vl")),
                  turbo_lora_name=Hint("qwen", "image", "lightning", "8step", exclude=("edit",),
                                       fallback="Qwen-Image-Lightning-8steps-V1.1")),
        "I2I": _p(8, 1.0, "euler", "simple", 1.0, 1024, 1024,
                  unet_name=Hint("qwen_image_edit", exclude=("vae", "lora")),
                  turbo_lora_name=Hint("qwen", "edit", "lightning", "8step",
                                       fallback="Qwen-Image-Edit-Lightning-8steps-V1.0")),
    },
    **{name: {t: _p(steps, cfg, "euler", "simple", 1.0, 1024, 1024) for t in ("T2I", "I2I")}
       for name, steps, cfg in (("FLUX.2 Klein 4B", 4, 1.0), ("FLUX.2 Klein 4B Base", 20, 5.0),
                                ("FLUX.2 Klein 9B", 4, 1.0), ("FLUX.2 Klein 9B Base", 20, 5.0))},
    "FLUX.3 Klein": {
        "T2I": _p(50, 3.5, "euler", "simple", 1.0, 1024, 1024),
        "I2I": _p(50, 1.0, "euler", "simple", 1.0, 1024, 1024),
    },
    "FLUX.3 Klein Distilled": {t: _p(16, 1.0, "euler", "simple", 1.0, 1024, 1024) for t in ("T2I", "I2I")},
    "LTX-2.5": {t: _p(8, 1.0, "euler_ancestral", "simple", 1.0, 1280, 704) for t in ("T2V", "I2V")},
    "Kandinsky 6": {t: _p(10, 1.0, "euler", "simple", 1.0, 864, 480) for t in ("T2V", "I2V")},
    # Prism-T8: the distributor's reference settings (1280 x 720 / 205 frames / 24 fps / 50 steps / CFG 5)
    "Prism-T8": {t: _p(50, 5.0, "euler", "simple", 1.0, 1280, 720, wan_low_unet="prism_alpha_video_dit_2_int8_convrot") for t in ("T2V", "I2V")},
    # Prism-T8 Turbo: FreeVideo (High / Standard / Light: 8 steps, Max: 20 steps). The steps and CFG come from the chosen quality.
    "Prism-T8 Turbo": {t: _p(8, 1.0, "euler", "simple", 1.0, 1280, 720, wan_low_unet="prism_alpha_video_dit_2_int8_convrot") for t in ("T2V", "I2V")},
    # MiniMax-H3-Image: MEMO(6 steps / CFG 1 / Conditioning 3104 x 3104)
    "MiniMax-H3-Image": {
        "T2I": _p(6, 1.0, "euler", "simple", 1.0, 3104, 3104),
        "I2I": _p(6, 1.0, "euler", "simple", 1.0, 3104, 3104, auto_image_size=True),
    },
    "MiniMax-H3-Image Turbo": {
        "T2I": _p(2, 1.0, "euler", "simple", 1.0, 3104, 3104),
        "I2I": _p(2, 1.0, "euler", "simple", 1.0, 3104, 3104, auto_image_size=True),
    },
    "Wan2.2 14B": {
        t: _p(20, 3.5, "euler", "simple", 1.0, 1024, 1024, **WAN14_UNETS[t]) for t in ("T2V", "I2V")
    },
    "Wan2.2 14B Turbo": {
        t: _p(4, 1.0, "euler", "simple", 1.0, 1024, 1024, **WAN14_UNETS[t], **WAN14_TURBO_LORAS[t])
        for t in ("T2V", "I2V")
    },
    "Wan2.2 5B": {
        t: _p(20, 5.0, "uni_pc", "simple", 1.0, 1280, 704) for t in ("T2V", "I2V")
    },
    "Wan2.2 5B Turbo": {
        t: _p(6, 1.0, "euler", "simple", 1.0, 1280, 704) for t in ("T2V", "I2V")
    },
    "MiniMax H3": {
        "T2V": _p(20, 1.0, "res_multistep", "simple", 1.0, 1344, 768),
        "I2V": _p(20, 1.0, "res_multistep", "simple", 1.0, 1344, 768),
        "R2V": _p(25, 1.0, "res_multistep", "simple", 1.0, 1344, 768),
    },
    "MiniMax H3 Turbo": {
        t: _p(8, 1.0, "res_multistep", "simple", 1.0, 1344, 768,
              turbo_lora_name=MINIMAX_H3_REF_TURBO if t == "R2V" else MINIMAX_H3_TURBO)
        for t in ("T2V", "I2V", "R2V")
    },
}

SN_DEFAULT = "HF | sensenova/SenseNova-U1.6-8B-MoT"
SN_CORE_INT8 = "Core | sensenova_u1.6_8b_mot_int8_convrot.safetensors"
SN_PE_CLIP = "qwen3.5_9b_qwen_image_2.1_pe_t2i.int8_convrot"
SN_PE_CLIP_I2I = "qwen3.5_9b_qwen_image_2.1_pe_i2i.int8_convrot"
SN_LIGHT = [f"HF | sensenova/SenseNova-U1.6-8B-MoT-GGUF/SenseNova-U1.6-8B-MoT-{q}.gguf" for q in ("Q8_0", "Q6_K", "Q4_0")]
TYPE_DEFAULTS.update({
    "SenseNova-U1.6": dict(unet_name=SN_DEFAULT, clip_name=SN_PE_CLIP),
    "SenseNova-U1.6 Turbo": dict(unet_name=SN_CORE_INT8, clip_name=SN_PE_CLIP, turbo_lora_strength=1.0, sn_passes=2,
                                 turbo_lora_name=Hint("sensenova_u1.6", "8step", "lora", exclude=("comfyui",),
                                                      fallback="sensenova_u1.6_8b_mot_8step_lora_bf16")),
    "Unlimited-SVG": dict(clip_name="unlimited_svg_bf16"),
    "TRELLIS.2": dict(unet_name="trellis_2_int8_convrot", vae_name="trellis_2_shape_vae_bf16",
                      audio_vae_name="trellis_2_texture_vae_bf16", clip_name="dino_v3_L_naf_fp32", clip_name_2="birefnet"),
    "ACE-Step 1.5": dict(unet_name="acestep_v1.5_turbo", clip_name="qwen_0.6b_ace15", clip_name_2="qwen_4b_ace15",
                         clip_type="ace", vae_name="ace_1.5_vae"),
})
TASK_DEFAULTS.update({
    "Qwen3-TTS": {t: _p(1, 1.0, "euler", "simple", 1.0, 512, 512) for t in ("TTS", "TTD", "TTC")},
    "Irodori-TTS": {t: _p(1, 1.0, "euler", "simple", 1.0, 512, 512) for t in ("TTS", "TTD", "TTC")},
    "RVC": {"VC": _p(1, 1.0, "euler", "simple", 1.0, 512, 512)},
    "LatentSync 1.6": {"LIP": _p(20, 1.5, "euler", "simple", 1.0, 512, 512)},
    "HeartMuLa": {"T2M": _p(1, 1.5, "euler", "simple", 1.0, 512, 512)},
    "ACE-Step 1.5": {"T2M": _p(8, 1.0, "euler", "simple", 1.0, 512, 512)},
    "SenseNova-U1.6": {t: _p(50, 4.0, "euler", "simple", 1.0, 2048, 2048) for t in ("T2I", "I2I")},
    "SenseNova-U1.6 Turbo": {t: _p(8, 1.0, "euler", "simple", 1.0, 2048, 2048) for t in ("T2I", "I2I")},
    "Unlimited-SVG": {"I2I": _p(1, 1.0, "euler", "simple", 1.0, 2048, 2048)},
    "TRELLIS.2": {"I23D": _p(12, 7.5, "euler", "normal", 1.0, 1024, 1024)},
    "Poiko3D_cocoamix": {"I23D": _p(1, 1.0, "euler", "normal", 1.0, 1024, 1024)},
})

VIDEO_DEFAULTS = {"Wan2.2 14B": (81, 16), "Wan2.2 5B": (121, 24), "MiniMax H3": (124, 24),
                  "LTX-2.5": (121, 24), "Kandinsky 6": (121, 24), "Prism-T8": (205, 24)}
VIDEO_SHIFT = {"Wan2.2 14B": 8.0, "Wan2.2 14B Turbo": 5.0, "Wan2.2 5B": 8.0, "Wan2.2 5B Turbo": 8.0, "Prism-T8": 7.0}
for _name, _tasks in TASK_DEFAULTS.items():
    _base = _name[:-len(" Turbo")] if _name.endswith(" Turbo") else _name
    if _base in VIDEO_DEFAULTS:
        for _vals in _tasks.values():
            _vals.setdefault("video_length", VIDEO_DEFAULTS[_base][0])
            _vals.setdefault("video_fps", VIDEO_DEFAULTS[_base][1])
            if _name in VIDEO_SHIFT:
                _vals.setdefault("video_shift", VIDEO_SHIFT[_name])

COMMON_TYPE_DEFAULTS = dict(
    unet_name=NONE, unet_dtype=None, ckpt_name=NONE, clip_name=NONE, clip_type=None,
    clip_device=None, vae_name=NONE, audio_vae_name=NONE, clip_name_2=NONE, latent_upscale_name=NONE,
    loras=[],
    turbo_lora_name=NONE, turbo_lora_strength=1.0, turbo_lora_low_name=NONE,
    audio_opts="{}", sn_passes=0, sn_pe=False, vram_mode=VRAM_AUTO,
    prism_quality="High", gpu_gb=0.0, cpu_gb=0.0, prism_audio_unet=NONE, prism_bridge_unet=NONE,
)
COMMON_TASK_DEFAULTS = dict(
    wan_high_unet=NONE, wan_low_unet=NONE, edit_lora_name=NONE, edit_lora_strength=1.0,
    auto_image_size=False, edit_format=EDIT_FORMAT_AUTO, ref_size=REF_SIZE_AUTO, mid_frame_pos=50,
    size_mode=SIZE_MODE_KEEP, size_scale=1.0, video_length=81, video_fps=16, resize_mode=RESIZE_KEEP,
    video_shift=8.0, mask_detail=True,
    hires_enable=False, hires_upscaler="Lanczos", hires_scale=1.5, hires_steps=0,
    hires_denoise=0.45, hires_cfg=0.0,
)

TYPE_KEYS = [
    "unet_name", "unet_dtype", "ckpt_name", "clip_name", "clip_type", "clip_device",
    "vae_name", "audio_vae_name", "loras",
    "turbo_lora_name", "turbo_lora_strength", "turbo_lora_low_name",
    "clip_name_2", "latent_upscale_name",
    "audio_opts",
    "sn_passes", "sn_pe",
    "vram_mode",
    "prism_quality", "gpu_gb", "cpu_gb", "prism_audio_unet", "prism_bridge_unet",
]
TASK_KEYS = [
    "wan_high_unet", "wan_low_unet", "edit_lora_name", "edit_lora_strength",
    "steps", "cfg", "sampler_name", "scheduler", "denoise", "width", "height",
    "auto_image_size", "edit_format", "ref_size", "mid_frame_pos", "size_mode", "size_scale",
    "video_length", "video_fps", "resize_mode", "video_shift",
    "hires_enable", "hires_upscaler", "hires_scale", "hires_steps", "hires_denoise", "hires_cfg",
    "mask_detail",
]
ALL_WIDGETS = [
    "model_type", "task", "positive", "negative",
    "unet_name", "unet_dtype", "ckpt_name", "clip_name", "clip_type", "clip_device",
    "vae_name", "audio_vae_name", "wan_high_unet", "wan_low_unet",
    "loras",
    "turbo_lora_name", "turbo_lora_strength", "turbo_lora_low_name",
    "edit_lora_name", "edit_lora_strength", "edit_format", "ref_size",
    "seed", "steps", "cfg", "sampler_name", "scheduler", "denoise",
    "width", "height", "auto_image_size", "size_mode", "size_scale", "resize_mode", "video_length", "video_fps",
    "video_shift",
    "hires_enable", "hires_upscaler", "hires_scale", "hires_steps", "hires_denoise", "hires_cfg",
    "image", "image_2", "image_3", "mid_frame_pos", "image_output_prefix", "video_output_prefix",
    "clip_name_2", "latent_upscale_name",
] + IMAGE_WIDGETS[3:] + [
    "layout_boxes",
    "audio_opts", "audio_output_prefix",
    "negw_enable", "negw_strength", "regional_enable", "regional_mode", "regional_ratio",
    "regional_common", "regional_prompts", "regional_negatives", "regional_crop", "regional_switch", "layout_native",
    "negw_preset", "negw_method", "negw_turbo_gain", "regional_feather", "regional_margin", "regional_preset",
    "sn_passes", "sn_pe",
    "vram_mode",
    "prism_quality", "gpu_gb", "cpu_gb", "prism_audio_unet", "prism_bridge_unet",
    "refer_enable", "refer_image", "refer_use", "refer_subject", "refer_strength", "refer_image_2", "refer_use_2", "refer_subject_2", "refer_image_3", "refer_use_3", "refer_subject_3", "refer_pose", "refer_pose_strength", "refer_file", "refer_pose_file",
    "mask_detail", "refer_area", "refer_area_2", "refer_area_3", "regional_rate",
    "refer_start", "refer_end", "refer_weight_type", "refer_combine", "refer_scaling", "refer_correction", "refer_ref_size", "refer_guide",
    "regional_main_rate",
    "regional_main_first",
    "regional_main_start",
]

LABELS = {
    "model_type": "モデル種別", "task": "タスク",
    "positive": "プロンプト", "negative": "ネガティブプロンプト",
    "unet_name": "モデル (UNet)", "unet_dtype": "UNet 精度", "ckpt_name": "チェックポイント",
    "clip_name": "テキストエンコーダー", "clip_type": "エンコーダー種別",
    "clip_device": "エンコーダーの実行先", "vae_name": "VAE", "audio_vae_name": "音声 VAE",
    "wan_high_unet": "High-Noise モデル", "wan_low_unet": "Low-Noise モデル",
    "loras": "LoRA(複数可)",
    "turbo_lora_name": "Turbo LoRA ((none)でオフ)", "turbo_lora_strength": "Turbo LoRA 強度",
    "turbo_lora_low_name": "Turbo LoRA (Low-Noise)",
    "edit_lora_name": "Edit LoRA", "edit_lora_strength": "Edit LoRA 強度",
    "edit_format": "Edit 形式(Edit LoRA の学習形式)", "ref_size": "参照画像の大きさ",
    "hires_enable": "Hires. fix を使う", "hires_upscaler": "アップスケーラー", "hires_scale": "拡大率",
    "hires_steps": "Hires ステップ数(0=通常と同じ)", "hires_denoise": "Hires ノイズ除去強度",
    "hires_cfg": "Hires CFG(0=通常と同じ)",
    "seed": "シード", "steps": "ステップ数", "cfg": "CFG", "sampler_name": "サンプラー",
    "scheduler": "スケジューラー", "denoise": "ノイズ除去強度 (Denoise)",
    "width": "幅", "height": "高さ", "auto_image_size": "サイズを入力画像に合わせる",
    "size_mode": "出力サイズ", "size_scale": "倍率(画像1の大きさ × 倍率)", "resize_mode": "サイズの変え方",
    "video_length": "フレーム数(長さ)", "video_fps": "fps(1 秒のコマ数)", "video_shift": "シフト",
    "image": "入力画像1", "image_2": "入力画像2 (任意)", "image_3": "入力画像3 (任意)",
    **{f"image_{i}": f"入力画像{i} (任意)" for i in range(4, MAX_IMAGE_SLOTS + 1)},
    "clip_name_2": "テキストエンコーダー 2(CLIP-L)", "latent_upscale_name": "潜在アップスケーラー",
    "layout_boxes": "枠で配置を指定",
    "refer_area": "使う範囲", "refer_area_2": "使う範囲(2 枚目)", "refer_area_3": "使う範囲(3 枚目)", "refer_enable": "参照画像を使う", "refer_image": "参照画像", "refer_use": "使い方", "refer_subject": "何の画像か(英語)", "refer_strength": "参照の強さ",
    "refer_image_2": "参照画像2", "refer_use_2": "使い方(2 枚目)", "refer_subject_2": "何の画像か(英語・2 枚目)", "refer_image_3": "参照画像3", "refer_use_3": "使い方(3 枚目)", "refer_subject_3": "何の画像か(英語・3 枚目)",
    "refer_pose": "ポーズ(OpenPose の画像)", "refer_pose_strength": "ポーズの強さ", "refer_start": "参照の効き始め(%)", "refer_end": "参照の効き終わり(%)", "refer_weight_type": "参照の反映のしかた", "refer_combine": "複数の画像のまとめ方", "refer_scaling": "特徴の掛け方", "refer_correction": "色の崩れの補正", "refer_ref_size": "参照画像を読む大きさ(MP)", "refer_guide": "参照を強める量", "refer_file": "使うファイル", "refer_pose_file": "使うファイル(ポーズ)",
    "negw_enable": "マイナスプロンプトを使う", "negw_strength": "打ち消しの強さ",
    "regional_enable": "範囲別指定を使う", "regional_mode": "区切り方",
    "regional_ratio": "区切りの比率", "regional_common": "各場所のプロンプトの前に、メインのプロンプトを付ける",
    "regional_prompts": "場所ごとのプロンプト", "regional_negatives": "場所ごとのネガティブ",
    "regional_crop": "領域の描き方(使わない)", "regional_switch": "枠の中に収める強さ(%)", "regional_rate": "範囲別指定の適用率(%)", "regional_main_rate": "メインのプロンプトの適用率(使わない)", "regional_main_first": "メインプロンプトから範囲別指定の切り替え位置(%)", "regional_main_start": "範囲別指定からメインプロンプトの切り替え位置(%)", "layout_native": "枠を配置の指定として使う",
    "negw_preset": "おすすめ設定", "regional_preset": "おすすめ設定", "negw_method": "マイナスの処理方法", "negw_turbo_gain": "CFG が無いモデルでの倍率",
    "regional_feather": "範囲の縁のぼかし", "regional_margin": "範囲の外側の余白",
    "mid_frame_pos": "途中のフレームの位置(%)",
    "image_output_prefix": "画像の保存先", "video_output_prefix": "動画の保存先", "sn_passes": "自己修正(最大回数・0 で使わない)", "sn_pe": "テキストエンコーダーでプロンプトを書き直す(PE)", "vram_mode": "VRAM の補い方",
    "prism_quality": "加速の品質(FreeVideo)", "prism_audio_unet": "音声のモデル", "prism_bridge_unet": "映像と音声をつなぐモデル", "gpu_gb": "GPU の上限(GB・0 で自動)", "cpu_gb": "メモリの上限(GB・0 で自動)",
    "mask_detail": "詳細生成", "audio_opts": "音楽・音声の設定", "audio_output_prefix": "音声の保存先",
}


def keys_for(model_type):
    scoped = TYPE_INFO[model_type]["task_scoped"]
    type_keys = [k for k in TYPE_KEYS if k not in scoped]
    task_keys = TASK_KEYS + [k for k in TYPE_KEYS if k in scoped]
    return type_keys, task_keys


def max_images(model_type, task):
    return TYPE_INFO[model_type]["max_images"].get(task, 0)


def needs_image(task):
    return task in ("I2I", "I2V", "R2V", "I23D")


def image_roles(model_type, task):
    info = TYPE_INFO[model_type]
    if not needs_image(task):
        return ("", "", "")
    roles = tuple(info["image_roles"].get(task, ("入力画像", "")))
    return roles + ("",) * (MAX_IMAGE_SLOTS - len(roles))


def uses_mask(model_type, task):
    return bool(TYPE_INFO[model_type]["mask"].get(task))


def visible_widgets(model_type, task):
    info = TYPE_INFO[model_type]
    if info.get("gen") == "usvg":
        return ["model_type", "task", "image", "clip_name", "seed"]
    if info.get("gen") == "chara3d":
        return ["model_type", "task", "image"]
    if info["kind"] == "3d":
        return ["model_type", "task"] + ["image"] + [f"image_{i}" for i in range(2, info["max_images"].get("I23D", 1) + 1)] + [
            "unet_name", "vae_name", "audio_vae_name", "clip_name", "clip_name_2", "seed"]
    if info["kind"] == "audio":
        g = info["gen"]
        v = ["model_type", "task"]
        if g in ("qwen_tts", "irodori", "heartmula", "ace"):
            v.append("positive")
        if (g == "qwen_tts" and task in ("TTS", "TTD")) or (g == "irodori" and task == "TTD") or g in ("heartmula", "ace"):
            v.append("negative")
        if g == "ace":
            v += ["unet_name", "unet_dtype", "clip_name", "clip_name_2", "vae_name", "steps", "cfg", "sampler_name", "scheduler"]
        elif g == "latentsync":
            v += ["steps", "cfg"]
        elif g == "heartmula":
            v.append("cfg")
        v += ([] if g == "rvc" else ["seed"]) + ["audio_opts", "audio_output_prefix", "image_output_prefix", "video_output_prefix"]
        return v
    v = ["model_type", "task", "positive"]
    if info["negative"]:
        v.append("negative")

    loader = info["loader"]
    if loader == "ckpt":
        v += ["ckpt_name", "loras"]
    elif loader == "unet":
        v += ["unet_name", "unet_dtype", "clip_name", "clip_type", "clip_device",
              "vae_name", "loras"]
    elif loader == "k6":
        v += ["unet_name", "unet_dtype", "clip_name", "clip_name_2", "clip_device", "vae_name", "loras"]
    elif loader == "prism":
        v += ["unet_name", "wan_low_unet", "prism_audio_unet", "prism_bridge_unet", "clip_name", "vae_name"]
    elif loader == "sn":
        v += ["unet_name", "loras", "sn_passes"]
        v += ["sn_pe", "clip_name"]
    else:  # wan14
        v += ["wan_high_unet", "wan_low_unet", "unet_dtype", "clip_name", "clip_type",
              "clip_device", "vae_name", "loras"]
    v.append("vram_mode")
    if info["audio_vae"]:
        v.append("audio_vae_name")
    if info["latent_upscale"]:
        v.append("latent_upscale_name")
    if info["is_turbo"]:
        v += ["turbo_lora_name", "turbo_lora_strength"]
        if loader == "wan14":
            v.append("turbo_lora_low_name")
    if info["base"] == "MOSS" and task == "I2I":
        v += ["edit_lora_name", "edit_lora_strength", "edit_format", "ref_size"]

    v.append("seed")
    if info["steps"]:
        v.append("steps")
    if info["cfg"]:
        v.append("cfg")
    if info["sampler"]:
        v += ["sampler_name", "scheduler"]
    if info["denoise"]:
        v.append("denoise")

    uses_size = task != "I2I" or info["auto_size_i2i"]
    if uses_size:
        v += ["width", "height"]
    if task == "I2I" and info["auto_size_i2i"]:
        v.append("auto_image_size")
    if scale_supported(model_type, task):
        v += ["size_mode", "size_scale"]
    if resize_supported(model_type, task):
        v += ["resize_mode"] + [k for k in ("width", "height") if k not in v]
    if info["kind"] == "video":
        v.append("video_length")
        if not info["fixed_fps"]:
            v.append("video_fps")
        if info["base"].startswith("Wan2.2") or info["name"] == "Prism-T8":
            v.append("video_shift")
    if hires_supported(model_type, task):
        v += ["hires_enable", "hires_upscaler", "hires_scale", "hires_steps", "hires_denoise", "hires_cfg"]

    if task == "I2I" and uses_mask(model_type, task):
        v.append("mask_detail")
    if needs_image(task):
        v += IMAGE_WIDGETS[:max(1, max_images(model_type, task))]
    if info["mid_frame"] and max_images(model_type, task) >= 3:
        v.append("mid_frame_pos")
    if layout_kind(model_type, task):
        v.append("layout_boxes")
    if layout_kind(model_type, task) in ("moss", "flux3"):
        v.append("layout_native")
    from .regional import adv_supported
    if adv_supported(model_type, task):
        v += ["negw_preset", "negw_enable", "negw_method", "negw_strength", "negw_turbo_gain", "regional_enable", "regional_preset", "regional_common",
              "regional_switch", "regional_main_start", "regional_main_first", "regional_rate", "regional_feather", "regional_margin"]
    from .refer import refer_supported
    if refer_supported(model_type, task):
        v += ["refer_enable", "refer_image", "refer_use", "refer_subject", "refer_strength", "refer_image_2", "refer_use_2", "refer_subject_2", "refer_image_3", "refer_use_3", "refer_subject_3", "refer_pose", "refer_pose_strength", "refer_file", "refer_pose_file", "refer_area", "refer_area_2", "refer_area_3"]
    if refer_supported(model_type, task):  # 詳しい設定は、そのモデルの処理が使う物だけ
        from .refer import kind_of
        mt = str(model_type)
        v += {"ipa": ["refer_start", "refer_end", "refer_weight_type", "refer_combine", "refer_scaling"],
              "anima": ["refer_end", "refer_correction", "refer_ref_size"]}.get(kind_of(mt), ["refer_guide"] if mt.startswith("MOSS") else [])
    v += ["image_output_prefix", "video_output_prefix"]
    if loader == "prism" and info["is_turbo"]:
        # FreeVideo: the steps, CFG and shift come from the quality; the GPU / CPU memory is split by the two limits
        v = [k for k in v if k not in ("turbo_lora_strength", "steps", "cfg", "video_shift", "vram_mode")]
        v += ["turbo_lora_low_name", "prism_quality", "gpu_gb", "cpu_gb"]
    return v


def full_mask_if_empty(model_type, task):
    return bool(TYPE_INFO[model_type]["full_mask_if_empty"].get(task))


def ref_max_edge_enabled(model_type, task):
    return bool(TYPE_INFO[model_type]["ref_max_edge"].get(task))


def scale_supported(model_type, task):
    return task in ("I2I", "I2V") and max_images(model_type, task) >= 1


def resize_supported(model_type, task):
    return task == "I2I" and max_images(model_type, task) >= 1 and not TYPE_INFO[model_type]["auto_size_i2i"]


def size_step(model_type):
    info = TYPE_INFO[model_type]
    if info["base"] == "LTX-2.5":
        return 64
    if info["base"] in ("Kandinsky 6", "Prism-T8"):
        return 16
    if info["base"] == "SenseNova-U1.6":
        return 32
    return 32 if info["kind"] == "video" or info["base"].startswith("MiniMax") else 16


def hires_supported(model_type, task):
    return bool(TYPE_INFO[model_type]["hires"]) and task == "T2I"


def image_names(model_type, task):
    names = tuple(TYPE_INFO[model_type]["image_names"].get(task, ("入力画像1", "入力画像2")))
    return names + tuple(f"入力画像{i}" for i in range(len(names) + 1, MAX_IMAGE_SLOTS + 1))


NEG_ANIME = ("worst quality, low quality, lowres, bad anatomy, bad hands, extra fingers, missing fingers, "
             "jpeg artifacts, signature, watermark, text")
NEG_WAN = ("bright colors, overexposed, static, blurred details, subtitles, worst quality, low quality, "
           "JPEG artifacts, ugly, deformed, extra fingers, poorly drawn hands, poorly drawn face, "
           "still picture, cluttered background, walking backwards")
NEG_QUALITY = "worst quality, low quality, blurry"


def _set(bases, tasks, items, negative=""):
    out = []
    for it in items:
        out.append(dict(name=it[0], bases=bases, tasks=tasks, positive=it[1],
                        negative=it[2] if len(it) > 2 else negative))
    return out


TAG_SET = [
    ("高品質タグ", "masterpiece, best quality, very aesthetic, absurdres, ", NEG_ANIME),
    ("アニメ塗り", "anime coloring, clean lineart, vibrant colors, "),
    ("厚塗り", "thick painting, painterly, detailed shading, "),
    ("水彩", "watercolor (medium), soft colors, paper texture, "),
    ("写実寄り", "realistic, photorealistic, detailed skin, natural lighting, "),
    ("上半身", "upper body, looking at viewer, "),
    ("全身", "full body, standing, "),
    ("街の背景", "outdoors, city street, depth of field, "),
    ("夜・ネオン", "night, neon lights, cinematic lighting, "),
    ("逆光・夕方", "backlighting, rim light, sunset, golden hour, "),
    ("ちびキャラ", "chibi, super deformed, cute, simple background, "),
    ("和風", "japanese clothes, kimono, cherry blossoms, traditional architecture, "),
]
NATURAL_SET = [
    ("写真風", "A photo, soft natural daylight, shallow depth of field, 35mm film look."),
    ("ポートレート", "A close-up portrait, soft studio lighting, detailed skin texture, neutral background."),
    ("アニメイラスト", "An anime-style illustration, clean lineart, vibrant colors, detailed background."),
    ("風景", "A wide landscape photo, dramatic sky, sharp details, golden hour light."),
    ("映画のワンシーン", "A cinematic film still, moody lighting, anamorphic lens, rich color grading."),
    ("水彩画", "A watercolor painting, soft washes of color, paper texture, delicate details."),
    ("3DCG", "A 3D render, soft global illumination, clean materials, studio lighting."),
    ("商品写真", "A product photo on a clean white background, soft shadows, high detail."),
    ("夜の街", "A night city street, neon signs, reflections on wet pavement, cinematic lighting."),
    ("文字入りポスター", 'A poster with the text "TITLE" in bold letters, clean graphic design.'),
    ("ファンタジー", "A fantasy castle on a cliff above the clouds, magical light, epic scale, detailed matte painting."),
    ("ドット絵", "A pixel art scene of a cozy village at sunset, 16-bit retro game style, limited color palette."),
]
MOSS_EDIT_SET = [
    ("服の色を変える", "Change the color of the clothes to red. Keep everything else unchanged."),
    ("背景を変える", "Change the background to a sunny beach at golden hour, keeping the subject exactly the same."),
    ("笑顔にする", "Make the person smile naturally. Keep everything else unchanged."),
    ("照明を変える", "Relight the scene with warm golden-hour sunlight. Keep the composition unchanged."),
    ("夜にする", "Change the scene to night with soft city lights. Keep the person unchanged."),
    ("髪の色を変える", "Change the hair color to silver. Keep everything else unchanged."),
    ("オブジェクト除去", "Remove the object in the background. Keep everything else unchanged."),
    ("アニメ風にする", "Turn the image into an anime-style illustration. Keep the composition and pose."),
    ("冬にする", "Change the season to winter with light snow. Keep the person unchanged."),
    ("合成を馴染ませる", "Blend the pasted object naturally into the scene, matching the lighting and shadows. Keep everything else unchanged."),
    ("服に文字をプリント", 'Print the text "HELLO" on the center of the T-shirt. Keep the person, pose, lighting and background unchanged.'),
    ("服を着替える", "Change the outfit to a black leather jacket and blue jeans. Keep the face, pose and background unchanged."),
]
QWEN_EDIT_SET = [
    ("画像2の服に着替える", "Dress the person in the first image in the clothes from the second image. Keep the identity, pose and background."),
    ("画像2の物を持たせる", "The person in the first image is holding the object from the second image. Keep the person's face, clothes and the background."),
    ("画像2を服にプリント", "Print the second image on the clothes of the person in the first image. High quality."),
    ("画像2の場所に置く", "Place the person from the first image into the scene of the second image. Keep the identity and pose."),
    ("画像2の髪型にする", "Give the person in the first image the hairstyle from the second image. Keep everything else unchanged."),
    ("背景を変える", "Change the background to a sunny beach. Keep the person exactly the same."),
    ("服の色を変える", "Change the color of the clothes to red. Keep everything else unchanged."),
    ("笑顔にする", "Make the person smile naturally. Keep everything else unchanged."),
    ("照明を変える", "Relight the image with warm golden-hour sunlight. Keep the composition unchanged."),
    ("合成を馴染ませる", "Blend the pasted object naturally into the scene, matching the lighting and shadows. Keep everything else unchanged."),
    ("画像2を服の真ん中にプリント", "Print the second image on the center of the clothes of the person in the first image. Keep the person, pose, lighting and background unchanged."),
    ("画像2の柄の服にする", "Change the clothes of the person in the first image to clothes with the pattern from the second image. Keep the person, pose, lighting and background unchanged."),
]
MINIMAX_EDIT_SET = [
    ("画像2の服に着替える", "Edit <Picture 1>: dress the person in the clothes from <Picture 2>. Keep the identity, pose and background."),
    ("画像2の物を持たせる", "Edit <Picture 1>: the person is holding the object from <Picture 2>. Keep the person's face, clothes and the background."),
    ("画像2を服にプリント", "Edit <Picture 1>: print <Picture 2> on the person's clothes. High quality."),
    ("画像2の場所に置く", "Place the person from <Picture 1> into the scene of <Picture 2>. Keep the identity and pose."),
    ("画像2の髪型にする", "Edit <Picture 1>: give the person the hairstyle from <Picture 2>. Keep everything else unchanged."),
    ("背景を変える", "Edit <Picture 1>: change the background to a sunny beach. Keep the person exactly the same."),
    ("服の色を変える", "Edit <Picture 1>: change the color of the clothes to red. Keep everything else unchanged."),
    ("笑顔にする", "Edit <Picture 1>: make the person smile naturally. Keep everything else unchanged."),
    ("照明を変える", "Edit <Picture 1>: relight with warm golden-hour sunlight. Keep the composition unchanged."),
    ("合成を馴染ませる", "Edit <Picture 1>: blend the pasted object naturally into the scene, matching the lighting and shadows."),
]
T2V_SET = [
    ("動画の基本", "Smooth tracking shot, natural daylight, cinematic."),
    ("ゆっくり寄る", "The camera slowly pushes in, soft natural light, cinematic."),
    ("周りを回る", "The camera slowly orbits around the subject, smooth motion."),
    ("歩いてくる", "A person walks toward the camera along a city street, handheld camera, natural light."),
    ("風", "A gentle wind moves the hair and clothes, calm atmosphere."),
    ("振り向く", "A person turns around and smiles at the camera."),
    ("引いていく", "The camera slowly pulls back to reveal the wide scene."),
    ("夜景", "A night city scene with neon lights and light traffic, slow pan."),
    ("雨", "Rain falls softly, reflections on the wet ground, slow camera movement."),
    ("タイムラプス", "Time-lapse of clouds moving over the landscape, golden hour."),
    ("花火", "Fireworks burst over a river at night, reflections on the water, crowd silhouettes, slow pan."),
    ("湯気の立つ料理", "Close-up of steaming hot ramen being served on a wooden counter, steam rising, warm light."),
]
I2V_SET = [
    ("画像を動かす", "The subject moves naturally, a gentle wind, the camera slowly pushes in."),
    ("笑顔になる", "The person smiles and blinks naturally, with subtle head movement."),
    ("手を振る", "The person waves at the camera with a friendly smile."),
    ("振り向く", "The person turns their head toward the camera."),
    ("歩き出す", "The person starts walking forward, the camera follows smoothly."),
    ("髪がなびく", "A gentle breeze moves the hair and clothes, the person stays still."),
    ("カメラが回る", "The camera slowly orbits around the subject."),
    ("引いていく", "The camera slowly pulls back to reveal the surroundings."),
    ("背景だけ動く", "The background moves with light traffic and people, the subject stays still."),
    ("最後のフレームへ", "Smooth natural motion from the first frame to the last frame."),
    ("まばたきして話す", "The person blinks and talks naturally to the camera with subtle head movement."),
    ("光が変わる", "The lighting slowly changes from daylight to sunset while the subject moves slightly."),
]
H3_I2V_SET = I2V_SET[:9] + [
    ("最初→途中→最後", "Smooth natural motion from the first frame through the middle frame to the last frame, the camera slowly pushes in."),
]
R2V_SET = [
    ("画像1の人と画像2の物", "The person from <Picture 1> walks forward holding the object from <Picture 2>, natural daylight, handheld camera."),
    ("画像2の服を着る", "The person from <Picture 1> wears the clothes from <Picture 2> and turns around slowly."),
    ("画像2の場所に立つ", "The person from <Picture 1> stands in the place from <Picture 2>, the camera slowly pushes in."),
    ("手を振る", "The person from <Picture 1> smiles and waves at the camera, soft light."),
    ("2 人が話す", "The person from <Picture 1> and the person from <Picture 2> talk to each other, natural light."),
    ("物が回る", "The object from <Picture 2> rotates slowly on a table, studio lighting."),
    ("踊る", "The person from <Picture 1> dances happily, the camera orbits around."),
    ("画像2の中を歩く", "The person from <Picture 1> walks through the scene from <Picture 2>, cinematic."),
    ("アップで笑う", "Close-up of the person from <Picture 1>, blinking and smiling."),
    ("物を手に取る", "The person from <Picture 1> picks up the object from <Picture 2> and looks at it."),
]

FLUX_T2I_SET = [
    ("写真(自然光)", "A candid photo of a young woman reading in a sunlit cafe, soft window light, shallow depth of field, 35mm film look."),
    ("ポートレート", "A close-up portrait of an elderly fisherman with weathered skin and a knitted cap, soft overcast light, sharp focus on the eyes."),
    ("商品写真", "A product photo of a white ceramic mug on a light wooden table, soft studio lighting, gentle shadow, clean background."),
    ("文字入りポスター", 'A minimalist poster with the bold headline "SUMMER SALE" at the top, a single orange slice in the center, flat pastel background.'),
    ("アニメイラスト", "An anime-style illustration of a girl with a red scarf standing on a snowy train platform at night, clean lineart, glowing lights."),
    ("風景", "A wide landscape of misty mountains above a calm lake at sunrise, golden light on the peaks, mirror-like reflections."),
    ("映画のワンシーン", "A cinematic film still of a detective in a trench coat under a streetlight on a rainy night, teal and orange color grading."),
    ("料理", "A top-down photo of a bowl of ramen with a soft-boiled egg, green onions and chashu pork, steam rising, dark stone table."),
    ("3D キャラクター", "A cute 3D render of a small round robot with big glowing eyes waving, soft pastel colors, studio lighting."),
    ("建物・室内", "A cozy Scandinavian living room with a grey sofa, plants and large windows, warm afternoon light, interior design photo."),
    ("ロゴ・アイコン", "A flat vector logo of a fox head inside a circle, orange and white, clean lines, plain white background."),
    ("人物の全身写真", "A full-body fashion photo of a woman in a beige trench coat walking on a city street, morning light, 50mm lens."),
    ("夜の街(雨)", "A rainy night street in Tokyo with neon signs reflected on wet asphalt, a lone person with a transparent umbrella, cinematic mood."),
    ("水彩イラスト", "A soft watercolor illustration of a small cottage by a river in spring, pale washes of color, visible paper texture."),
    ("油絵", "An oil painting of a vase of sunflowers on a wooden table, thick brush strokes, warm impasto texture, rich colors."),
    ("動物の写真", "A wildlife photo of a red fox standing in tall grass at dawn, shallow depth of field, soft backlight, sharp eyes."),
    ("空撮", "An aerial photo of a winding turquoise river through a green valley, early morning light, crisp details, wide angle."),
    ("宇宙", "A realistic view of a ringed planet rising over a barren moon surface, a small rover in the foreground, deep black sky with stars."),
    ("雪の景色", "A quiet snowy village at dusk, warm light in the windows, snow falling softly, long exposure, calm blue tones."),
    ("和室", "A tidy Japanese tatami room with a low table and a window to a small garden, soft afternoon light, minimal interior photo."),
    ("ファッション", "A studio fashion photo of a model in a bright yellow coat against a gray backdrop, strong side light, sharp fabric detail."),
    ("マクロ写真", "A macro photo of a dewdrop on a green leaf, tiny reflection of a flower inside the drop, creamy background blur."),
    ("雑誌の表紙", 'A magazine cover with the title "MONDAY" in large letters, a smiling woman in a white shirt, clean layout with small headlines.'),
    ("レトロ写真", "A retro 1970s snapshot of a family at a picnic in a park, faded colors, film grain, slightly overexposed highlights."),
    ("ドット絵", "A pixel art scene of a small village with a river and a bridge, limited color palette, clean pixels, 16-bit game style."),
    ("手書きの看板", 'A hand-painted wooden sign reading "OPEN" in white paint, hanging on a brick wall of a small cafe, soft morning light.'),
    ("水中", "An underwater photo of a sea turtle swimming above a coral reef, sunbeams from the surface, clear blue water."),
    ("未来都市", "A futuristic city with tall glass towers and elevated trains at sunset, flying cars, warm orange sky, detailed concept art."),
    ("ペットの写真", "A close-up photo of a fluffy white cat sleeping on a knitted blanket by a window, soft light, shallow depth of field."),
    ("料理(俯瞰)", "A top-down photo of a bowl of ramen with a soft egg, green onions and nori on a dark table, steam rising, natural light."),
]
FLUX2_EDIT_SET = [
    ("服の色を変える", "Change the color of the clothes to red. Keep everything else unchanged."),
    ("背景を変える", "Replace the background with a quiet coastal cliff at sunset. Keep the subject's pose and framing unchanged."),
    ("オブジェクト除去", "Remove the object in the background. Fill the area naturally. Keep everything else unchanged."),
    ("画風を変える", "Turn image 1 into a soft watercolor illustration. Keep the composition and pose."),
    ("画像2の物を持たせる", "Let the person in image 1 hold the object from image 2 with both hands. Keep the person's face, clothes and the background."),
    ("画像2の服を着せる", "Dress the person in image 1 in the outfit from image 2. Keep the identity, pose and background."),
    ("画像2の柄・ロゴを付ける", "Stylize the object in image 1 with the colors and logo from image 2."),
    ("画像2の場所に置く", "Place the person from image 1 into the scene from image 2, matching the lighting. Keep the identity and pose."),
    ("3 枚を組み合わせる", "The person from image 1 wears the jacket from image 2 and holds the bag from image 3, standing on a sunny street."),
    ("4 人の集合写真", "A group photo of the people from image 1, image 2, image 3 and image 4 standing side by side in a park, natural light."),
    ("画像2を服の真ん中にプリント", "Print image 2 on the center of the clothes of the person in image 1. Keep the person, pose, lighting and background unchanged."),
    ("画像2の柄の服にする", "Change the clothes of the person in image 1 to clothes with the pattern from image 2. Keep the person, pose, lighting and background unchanged."),
]
FLUX3_EDIT_SET = [
    ("服の色を変える", "In <ref_image_0>, change the color of the dress to deep red silk. Keep the person, pose, lighting and background unchanged."),
    ("背景を変える", "In <ref_image_0>, replace the background with a quiet coastal cliff at overcast sunset, with soft matching light on the subject. Keep the person and pose unchanged."),
    ("オブジェクト除去", "In <ref_image_0>, remove the object in the background and fill the area with the surrounding scenery. Keep everything else unchanged."),
    ("画風を変える", "Convert the entire image <ref_image_0> into a watercolor illustration with soft washes and paper texture. Keep the composition."),
    ("画像2の服を着せる", "Create a photograph of the person from <ref_image_0> wearing the outfit from <ref_image_1>, in the same pose and background as <ref_image_0>. The person keeps their identity, face and hairstyle."),
    ("画像2の物を持たせる", "Create a photograph of the person from <ref_image_0> holding the object from <ref_image_1> with both hands, natural light. The person keeps their identity and clothes."),
    ("画像2の場所に置く", "Create a photograph of the person from <ref_image_0> standing in the place shown in <ref_image_1>, with lighting that matches the scene. The person keeps their identity and outfit."),
    ("3 枚を組み合わせる", "Create a photograph of the person from <ref_image_0> wearing the jacket from <ref_image_1> and holding the bag from <ref_image_2> on a sunny city street."),
    ("4 人の集合写真", "Create a group photograph of the people from <ref_image_0>, <ref_image_1>, <ref_image_2> and <ref_image_3> standing side by side in a park, natural light. Everyone keeps their identity and clothes."),
    ("商品を並べる", "Create a product photograph of the items from <ref_image_0>, <ref_image_1> and <ref_image_2> arranged neatly on a white table, soft studio light."),
    ("画像2を服の真ん中にプリント", "In <ref_image_0>, change the clothes to printed center of the <ref_image_1>. Keep the person, pose, lighting and background unchanged."),
    ("画像2の柄の服にする", "In <ref_image_0>, change the clothes to a design with the pattern from <ref_image_1>. Keep the person, pose, lighting and background unchanged."),
]
LTX_T2V_SET = [
    ("映画風の基本", "A cinematic shot of a woman walking along a seaside promenade at golden hour, the camera tracking beside her. Waves crash softly, gulls call in the distance."),
    ("ゆっくり寄る", "The camera slowly pushes in on an old man sitting on a park bench feeding pigeons, soft morning light. Pigeons coo and wings flutter."),
    ("話す人", 'A close-up of a young chef in a busy kitchen looking at the camera and saying, "Today we make fresh pasta." Pans sizzle in the background.'),
    ("街の夜", "A night city street with neon signs and light rain, cars passing with reflections on the wet road, slow pan. Rain patters, distant traffic hums."),
    ("自然・動物", "A red fox steps through fresh snow in a quiet forest, pausing to listen, steam from its breath. Snow crunches softly, a light wind blows."),
    ("スポーツ", "A skateboarder rolls down a sunny street and does a smooth kickflip, the camera follows low to the ground. Wheels roll on asphalt, the board snaps."),
    ("料理", "Close-up of hot oil as tempura shrimp are lowered in, bubbles rising, warm kitchen light. Loud sizzling and crackling."),
    ("ドローン", "An aerial drone shot flying slowly over green rice terraces at sunrise, mist in the valleys. Gentle wind and distant birdsong."),
    ("雨の窓", "Raindrops run down a window with blurred city lights behind, a cup of coffee steaming on the sill. Rain taps the glass, soft jazz plays."),
    ("SF", "A sleek spaceship glides over a desert planet with two suns, dust trailing behind, the camera follows from below. Deep engine rumble, wind howls."),
    ("インタビュー", 'A woman sits in a bright studio and says to the camera, "I started painting when I was six." Soft room tone, light echo.'),
    ("楽器の演奏", "A street musician plays a violin under a bridge at dusk, the camera circles slowly. Warm violin melody, distant traffic."),
]
LTX_I2V_SET = [
    ("画像を動かす", "Use the provided start image as the first frame. The subject moves naturally, a gentle wind blows, the camera slowly pushes in. Soft ambient sound."),
    ("話し出す", 'Use the provided start image as the first frame. The person looks at the camera and says, "Hello, nice to meet you," with a warm smile.'),
    ("笑顔になる", "Use the provided start image as the first frame. The person blinks, smiles naturally and tilts their head slightly. Quiet room tone."),
    ("振り向く", "Use the provided start image as the first frame. The person slowly turns their head toward the camera. Light footsteps and wind."),
    ("歩き出す", "Use the provided start image as the first frame. The person starts walking forward and the camera follows smoothly. Footsteps on pavement."),
    ("髪がなびく", "Use the provided start image as the first frame. A breeze moves the hair and clothes while the person stays still. Wind rustles softly."),
    ("カメラが回る", "Use the provided start image as the first frame. The camera slowly orbits around the subject, revealing the surroundings."),
    ("引いていく", "Use the provided start image as the first frame. The camera slowly pulls back to reveal the wide scene. Ambient sound of the place."),
    ("最初→最後", "Use the provided start image as the first frame and the provided end image as the final frame anchor. The scene changes smoothly and naturally from the first image to the last image."),
    ("変身する", "Use the provided start image as the first frame and the provided end image as the final frame anchor. The subject transforms gradually with sparkling light, a soft magical chime."),
    ("歌い出す", 'Use the provided start image as the first frame. The person starts singing softly, "la la la", swaying gently. Soft acoustic guitar.'),
    ("顔に寄る", "Use the provided start image as the first frame. The camera slowly pushes in toward the subject's face. Quiet ambient sound."),
]
K6_NEG = ("Static, 2D cartoon, cartoon, 2d animation, paintings, images, worst quality, low quality, ugly, "
          "deformed, walking backwards")
K6_T2V_SET = [
    ("鳥の森", "Two scarlet macaws perch on a mossy branch in a lush rainforest. One spreads its wings and flaps them, then both preen each other. Bright sunlight, vivid colors.\nAudio: loud macaw squawks, rustling feathers and leaves, lively rainforest ambience"),
    ("話す人", "A young woman in a cozy cafe looks at the camera and says <S>Good morning! Let's start the day.<E> with a bright smile.\nAudio: clear female voice, soft cafe chatter, cups clinking"),
    ("海辺", "Waves roll onto a sandy beach at sunset, a child runs along the shoreline, the camera follows slowly.\nAudio: waves crashing, distant gulls, a child laughing"),
    ("街の夜", "A neon-lit city street at night in light rain, people with umbrellas walk past, reflections on the wet road.\nAudio: rain, footsteps, distant traffic and city hum"),
    ("料理", "Close-up of a chef flipping vegetables in a hot wok, flames rising, steam swirling in warm light.\nAudio: loud sizzling, metal spatula scraping, roaring gas flame"),
    ("雪の森", "A red fox walks through fresh snow in a quiet forest, stops and looks around, snowflakes falling.\nAudio: soft crunch of snow, gentle wind, silence of the forest"),
    ("ライブ演奏", "A street musician plays an acoustic guitar in a small square at dusk, people stop to listen.\nAudio: acoustic guitar melody, light applause, murmuring crowd"),
    ("ドローン", "An aerial shot flying over green mountains and a winding river at sunrise, mist in the valleys.\nAudio: gentle wind, distant birds"),
    ("雨の窓", "Raindrops run down a window with blurred city lights behind, a cup of tea steaming on the sill.\nAudio: rain tapping on glass, quiet room tone"),
    ("ロボット", "A small cute robot rolls across a workshop table and waves its arm at the camera, warm lamp light.\nAudio: tiny servo whirs, cheerful beeps"),
    ("インタビュー", "A man sits in a bright studio and calmly says <S>I started painting when I was six.<E>\nAudio: clear male voice, quiet studio room tone"),
    ("花火", "Fireworks burst over a river at night with reflections on the water, people watching from the bank.\nAudio: loud firework bangs and crackles, distant cheering"),
]
K6_I2V_SET = [
    ("画像を動かす", "The subject moves naturally, a gentle wind blows, the camera slowly pushes in.\nAudio: soft ambient sound of the place"),
    ("話し出す", "The person looks at the camera and says <S>Hello, nice to meet you.<E> with a warm smile.\nAudio: clear natural voice, quiet room tone"),
    ("笑顔になる", "The person blinks, smiles naturally and tilts their head slightly.\nAudio: quiet room tone"),
    ("振り向く", "The person slowly turns toward the camera.\nAudio: light footsteps, soft wind"),
    ("歩き出す", "The person starts walking forward and the camera follows smoothly.\nAudio: footsteps on pavement, city ambience"),
    ("髪がなびく", "A breeze moves the hair and clothes while the person stays still.\nAudio: wind rustling"),
    ("カメラが回る", "The camera slowly orbits around the subject, revealing the surroundings.\nAudio: ambient sound of the place"),
    ("引いていく", "The camera slowly pulls back to reveal the wide scene.\nAudio: ambient sound of the place"),
    ("手を振る", "The person waves at the camera with a friendly smile.\nAudio: cheerful 'hi', light background chatter"),
    ("背景だけ動く", "The background moves with people and traffic while the subject stays still.\nAudio: busy street ambience"),
    ("歌い出す", "The person starts singing softly, swaying gently.\nAudio: soft singing voice, acoustic guitar"),
    ("驚く", "The person looks surprised and says <S>Wow, really?<E>\nAudio: surprised natural voice, quiet room tone"),
]

# Prism-T8: the sound is written in the prompt with <sfx> / <speech> / <music> (the distributor's examples)
PRISM_NEG = ("色调艳丽，过曝，静态，细节模糊不清，字幕，风格，作品，画作，画面，静止，"
             "整体发灰，最差质量，低质量，JPEG压缩残留，丑陋的，残缺的，多余的手指")
PRISM_T2V_SET = [
    ("海辺", "A wide view of turquoise ocean waves gently rolling onto a sandy beach in daylight. <sfx>Gentle surf and distant seabirds.</sfx>"),
    ("話す人", "A young woman in a cozy cafe looks at the camera and says <speech>Good morning! Let's start the day.</speech> with a bright smile. <sfx>Soft cafe chatter and cups clinking.</sfx>"),
    ("街の夜", "A neon-lit city street at night in light rain, people with umbrellas walk past, reflections on the wet road. <sfx>Rain, footsteps and distant traffic.</sfx>"),
    ("料理", "Close-up of a chef flipping vegetables in a hot wok, flames rising, steam swirling in warm light. <sfx>Loud sizzling and a roaring gas flame.</sfx>"),
    ("雪の森", "A red fox walks through fresh snow in a quiet forest, stops and looks around, snowflakes falling. <sfx>Soft crunch of snow and gentle wind.</sfx>"),
    ("ライブ演奏", "A street musician plays an acoustic guitar in a small square at dusk, people stop to listen. <music>A warm acoustic guitar melody.</music> <sfx>Light applause.</sfx>"),
    ("焚き火", "Friends sit around a campfire under the stars, sparks drifting upward. <sfx>Crackling fire, quiet laughter and crickets.</sfx>"),
    ("猫", "A kitten chases a feather toy across a sunny living room floor. <sfx>Tiny paws on wood and a soft meow.</sfx>"),
    ("雷雨", "Storm clouds roll over a wheat field, lightning flashes in the distance. <sfx>Rolling thunder, wind and heavy rain starting.</sfx>"),
    ("ニュース", "A news anchor at a desk looks at the camera and says <speech>Good evening, here is today's news.</speech> <sfx>Quiet studio room tone.</sfx>"),
    ("水中", "A sea turtle swims over a coral reef with sunlight rays from above. <sfx>Muffled underwater ambience and bubbles.</sfx>"),
    ("ステージ", "A singer performs on a stage under colorful lights while the crowd waves their hands. <music>Upbeat pop song with live drums.</music> <sfx>Cheering crowd.</sfx>"),
]
PRISM_I2V_SET = [
    ("画像を動かす", "The subject moves naturally, a gentle wind blows, the camera stays steady. <sfx>Soft ambient sound of the place.</sfx>"),
    ("話し出す", "The person looks at the camera and says <speech>Hello, nice to meet you.</speech> with a warm smile. <sfx>Quiet room tone.</sfx>"),
    ("笑顔になる", "The person blinks, smiles naturally and tilts their head slightly. <sfx>Quiet room tone.</sfx>"),
    ("振り向く", "The person slowly turns toward the camera. <sfx>Light footsteps and soft wind.</sfx>"),
    ("歩き出す", "The person starts walking forward and the camera follows smoothly. <sfx>Footsteps on pavement and city ambience.</sfx>"),
    ("髪がなびく", "A breeze moves the hair and clothes while the person stays still. <sfx>Wind rustling.</sfx>"),
    ("カメラが回る", "The camera slowly orbits around the subject, revealing the surroundings. <sfx>Ambient sound of the place.</sfx>"),
    ("手を振る", "The person waves at the camera and says <speech>Hi!</speech> with a friendly smile. <sfx>Light background chatter.</sfx>"),
    ("歌い出す", "The person starts singing softly, swaying gently. <music>Soft singing with an acoustic guitar.</music>"),
    ("ささやく", "The person leans in and whispers <speech>It's a secret.</speech> <sfx>Close and quiet room tone.</sfx>"),
    ("波が寄せる", "Waves roll onto the shore in the scene and the water sparkles. <sfx>Waves washing in and out.</sfx>"),
    ("炎がゆらめく", "The flames flicker and sparks rise slowly. <sfx>Crackling fire.</sfx>"),
]
PRISM_T2V_SET += [
    ("鳥の森", "Two scarlet macaws perch on a mossy branch in a lush rainforest. One spreads its wings and flaps them. Bright sunlight, vivid colors. <sfx>Loud macaw squawks and rustling leaves.</sfx>"),
    ("ドローン", "An aerial shot flying over green mountains and a winding river at sunrise, mist in the valleys. <sfx>Gentle wind and distant birds.</sfx>"),
    ("雨の窓", "Raindrops run down a window with blurred city lights behind, a cup of tea steaming on the sill. <sfx>Rain tapping on glass in a quiet room.</sfx>"),
    ("ロボット", "A small cute robot rolls across a workshop table and waves its arm at the camera, warm lamp light. <sfx>Tiny servo whirs and cheerful beeps.</sfx>"),
    ("インタビュー", "A man sits in a bright studio and calmly says <speech>I started painting when I was six.</speech> <sfx>Quiet studio room tone.</sfx>"),
    ("花火", "Fireworks burst over a river at night with reflections on the water, people watching from the bank. <sfx>Loud firework bangs, crackles and distant cheering.</sfx>"),
    ("森の朝", "Morning in a misty forest, sunbeams through tall trees, a deer raises its head. <sfx>Birdsong and soft wind in the leaves.</sfx>"),
    ("電車", "A local train passes a seaside station on a sunny day, the camera stays on the platform. <sfx>Train horn, clattering wheels and waves.</sfx>"),
    ("祭り", "A summer festival street with lanterns and food stalls at night, people in yukata walk by. <music>Festival drums and flute.</music> <sfx>Crowd chatter.</sfx>"),
    ("陶芸", "A potter shapes clay on a spinning wheel, wet hands smoothing the bowl. <sfx>Humming wheel and wet clay sounds.</sfx>"),
    ("子どもが笑う", "A little boy blows soap bubbles in a garden and laughs. <sfx>Child laughing and birds chirping.</sfx>"),
    ("宇宙", "An astronaut floats outside a space station with Earth below. <sfx>Steady breathing inside a helmet and radio beeps.</sfx>"),
    ("雪山", "Skiers glide down a snowy mountain slope under a clear blue sky. <sfx>Skis carving snow and wind.</sfx>"),
    ("図書館", "A quiet library with tall wooden shelves, a student turns the pages of an old book. <sfx>Pages turning and a soft clock ticking.</sfx>"),
    ("カフェ", "A barista pours latte art in a cozy cafe, steam rising from the cup. <sfx>Espresso machine hiss and soft chatter.</sfx> <music>Light jazz.</music>"),
    ("2 人の会話", "Two friends sit on a park bench. The woman says <speech>Did you see the sunset yesterday?</speech> and the man answers <speech>Yes, it was beautiful.</speech> <sfx>Park ambience.</sfx>"),
    ("アニメ風", "Anime style: a girl with a school bag runs along a riverside path at sunset, cherry petals in the air. <music>Bright piano melody.</music>"),
    ("滝", "A tall waterfall pours into a clear green pool surrounded by ferns. <sfx>Rushing water and splashing.</sfx>"),
]
PRISM_I2V_SET += [
    ("引いていく", "The camera slowly pulls back to reveal the wide scene. <sfx>Ambient sound of the place.</sfx>"),
    ("背景だけ動く", "The background moves with people and traffic while the subject stays still. <sfx>Busy street ambience.</sfx>"),
    ("驚く", "The person looks surprised and says <speech>Wow, really?</speech> <sfx>Quiet room tone.</sfx>"),
    ("うなずく", "The person nods slowly and smiles. <sfx>Quiet room tone.</sfx>"),
    ("笑い出す", "The person laughs naturally, shoulders shaking slightly. <sfx>Warm natural laughter.</sfx>"),
    ("あいさつする", "The person waves and says <speech>Hi, welcome back!</speech> <sfx>Quiet room tone.</sfx>"),
    ("ため息", "The person sighs and looks out the window. <sfx>A soft sigh and rain outside.</sfx>"),
    ("目を閉じる", "The person closes their eyes and breathes deeply. <sfx>Gentle wind and a calm ambience.</sfx>"),
    ("指さす", "The person points off-screen and looks toward it. <sfx>Distant city sounds.</sfx>"),
    ("座る", "The person sits down slowly on a chair. <sfx>A chair creaking softly.</sfx>"),
    ("踊り出す", "The person starts dancing to the beat. <music>Upbeat pop music.</music>"),
    ("拍手する", "The person claps their hands and smiles. <sfx>Clear applause.</sfx>"),
    ("雨が降り出す", "Rain begins to fall and the person looks up at the sky. <sfx>Rain pattering.</sfx>"),
    ("雪が降る", "Snowflakes fall slowly around the subject. <sfx>Quiet winter wind.</sfx>"),
    ("花びらが舞う", "Petals blow through the air around the subject. <sfx>A soft breeze and wind chimes.</sfx>"),
    ("動物が鳴く", "The animal looks around and makes a natural sound. <sfx>Its natural call and nature ambience.</sfx>"),
    ("乾杯する", "The person raises a glass and says <speech>Cheers!</speech> <sfx>Glasses clinking and restaurant ambience.</sfx>"),
    ("横に移動するカメラ", "The camera slides slowly to the side, revealing depth. <sfx>Ambient sound of the place.</sfx>"),
]

TTS_STYLE_SET = [
    ("やさしく落ち着いた話し方", "", "Speak gently and calmly, at a slow pace."),
    ("明るく元気な話し方", "", "Speak brightly and cheerfully, with clear articulation."),
    ("ニュースの読み上げ", "", "Read like a news anchor: calm, clear and precise."),
    ("ささやき声", "", "Whisper softly, close to the microphone."),
]
TTS_DESIGN_SET = [
    ("落ち着いた大人の男性", "", "A calm, deep adult male voice with a relaxed pace."),
    ("明るい若い女性", "", "A bright, energetic young female voice."),
    ("年配の語り手", "", "An elderly storyteller's voice, warm and slightly husky."),
    ("元気な子ども", "", "A cheerful child's voice, high-pitched and lively."),
]
LYRICS_FRAME = "[Intro]\n\n[Verse]\n\n[Chorus]\n\n[Verse]\n\n[Chorus]\n\n[Outro]"
MUSIC_SET = [
    ("J-POP・女性ボーカル", "j-pop, female vocal, bright, piano, synthesizer, upbeat", LYRICS_FRAME),
    ("ロック・男性ボーカル", "rock, male vocal, electric guitar, bass, drums, energetic", LYRICS_FRAME),
    ("バラード", "ballad, emotional, female vocal, piano, strings, slow tempo", LYRICS_FRAME),
    ("ダンス", "edm, dance, male vocal, synthesizer, heavy bass, four-on-the-floor", LYRICS_FRAME),
    ("歌詞の型だけ", "", LYRICS_FRAME),
]
ACE_ONLY_SET = [
    ("歌なし(インスト)・映画風", "instrumental, cinematic, orchestral, epic, strings, brass", "[Instrumental]"),
    ("歌なし(インスト)・ローファイ", "instrumental, lofi hip hop, mellow, jazzy piano, soft drums, relaxing", "[Instrumental]"),
]


TAG_SET += [
    ("油絵", "oil painting (medium), impasto, rich colors, "),
    ("線画", "lineart, monochrome, greyscale, clean lines, "),
    ("パステル", "pastel colors, soft lighting, dreamy, "),
    ("サイバーパンク", "cyberpunk, neon lights, futuristic city, hologram, "),
    ("ファンタジー", "fantasy, magic, glowing particles, castle, "),
    ("学校", "school uniform, classroom, window, sunlight, "),
    ("カフェ", "cafe, indoors, warm lighting, coffee cup, "),
    ("雨", "rain, wet, umbrella, puddle, reflection, "),
    ("雪", "snow, winter, scarf, visible breath, "),
    ("海・夏", "summer, beach, ocean, blue sky, clouds, "),
    ("桜・春", "spring, cherry blossoms, falling petals, "),
    ("紅葉・秋", "autumn, autumn leaves, maple leaf, warm colors, "),
    ("顔アップ", "close-up, portrait, detailed eyes, "),
    ("横顔", "profile, from side, looking away, "),
    ("見上げる構図", "from below, dynamic angle, sky, "),
    ("見下ろす構図", "from above, high angle, "),
    ("ドラマチックな光", "dramatic lighting, chiaroscuro, light rays, "),
    ("シンプルな背景", "simple background, white background, "),
]
NATURAL_SET += [
    ("フィルム写真", "An analog film photo, natural grain, slightly faded colors, a candid moment."),
    ("白黒写真", "A black-and-white photo, strong contrast, deep shadows, fine grain."),
    ("油絵", "An oil painting with visible brush strokes, rich colors, classical composition."),
    ("鉛筆スケッチ", "A detailed pencil sketch on white paper, fine hatching and soft shading."),
    ("絵本風", "A children's picture book illustration, soft colors, rounded shapes, warm mood."),
    ("サイバーパンク", "A cyberpunk city at night, holographic signs, rain, purple and teal neon light."),
    ("料理写真", "A top-down food photo on a wooden table, natural window light, fresh ingredients."),
    ("建築写真", "An architectural photo of a modern building, clean lines, blue sky, wide angle."),
    ("インテリア", "A cozy living room interior, warm lamps, green plants, soft morning light."),
    ("マクロ撮影", "A macro photo of dew drops on a leaf, extreme detail, soft bokeh background."),
    ("宇宙", "A colorful nebula and a distant ringed planet, deep space, sharp stars."),
    ("水中", "An underwater scene with sunbeams from the surface, a coral reef and colorful fish."),
    ("ローポリ", "A low-poly 3D illustration, flat shading, pastel colors, simple geometric shapes."),
    ("木版画風", "A woodblock print style picture, bold outlines, flat colors, waves and mountains."),
    ("ミニチュア風", "A tilt-shift photo of a busy town that looks like a miniature model, bright colors."),
    ("ロゴ", "A minimal flat logo of a mountain and the sun, simple shapes, two colors, white background."),
    ("アイコン", "A cute app icon of a cat, rounded square, soft gradient, simple flat design."),
    ("雨の日の窓", "A rainy window with water drops, blurred city lights behind, quiet and moody."),
]

EDIT_EXTRA = [
    ("高画質にする", "Enhance the photo: sharpen the details, reduce noise and correct the colors. Keep the content unchanged."),
    ("白黒をカラーにする", "Colorize the black-and-white photo with natural, realistic colors. Keep everything else unchanged."),
    ("古い写真を修復", "Repair the old photo: remove scratches, dust and creases. Keep the people and composition unchanged."),
    ("落ち着いた表情にする", "Change the facial expression to a calm, neutral look. Keep everything else unchanged."),
    ("目を開ける", "Open the person's eyes naturally. Keep the face, identity and everything else unchanged."),
    ("眼鏡をかける", "Add black round glasses to the person. Keep everything else unchanged."),
    ("帽子をかぶせる", "Put a beige knit beanie on the person's head. Keep everything else unchanged."),
    ("正面を向かせる", "Turn the person to face the camera directly. Keep the identity, clothes and background."),
    ("雨の日にする", "Change the weather to a rainy day with wet ground and soft gray light. Keep the subject unchanged."),
    ("桜の季節にする", "Change the scene to spring with cherry blossoms in full bloom. Keep the subject unchanged."),
    ("紅葉の季節にする", "Change the season to autumn with red and orange leaves. Keep the subject unchanged."),
    ("背景をぼかす", "Blur the background as if shot with a portrait lens. Keep the subject sharp and unchanged."),
    ("背景を白にする", "Replace the background with plain white, like a studio product photo. Keep the subject unchanged."),
    ("看板の文字を変える", 'Change the text on the sign to "OPEN". Keep the font style, colors and everything else unchanged.'),
    ("油絵風にする", "Turn the image into an oil painting with visible brush strokes. Keep the composition."),
    ("鉛筆画にする", "Turn the image into a pencil sketch on white paper. Keep the composition."),
    ("フィギュア風にする", "Turn the person into a collectible 3D figure on a display base, studio lighting. Keep the pose and outfit."),
    ("年齢を上げる", "Make the person look about ten years older with natural aging. Keep the identity and everything else unchanged."),
]
_low = lambda t: t[:1].lower() + t[1:]
MOSS_EDIT_SET += EDIT_EXTRA
QWEN_EDIT_SET += EDIT_EXTRA
FLUX2_EDIT_SET += EDIT_EXTRA
FLUX3_EDIT_SET += [(n, f"In <ref_image_0>, {_low(t)}") for n, t in EDIT_EXTRA]
MINIMAX_EDIT_SET += [(n, f"Edit <Picture 1>: {_low(t)}") for n, t in EDIT_EXTRA] + [
    ("画像2の背景にする", "Edit <Picture 1>: replace the background with the scene from <Picture 2>, matching the light. Keep the person unchanged."),
    ("画像2の画風にする", "Redraw <Picture 1> in the art style of <Picture 2>. Keep the composition and pose."),
]

T2V_SET += [
    ("ドローン空撮", "Aerial drone shot slowly flying over a rocky coastline at sunrise, waves rolling onto the rocks."),
    ("走る", "A runner jogs along a riverside path at dawn, the camera tracks beside them, warm light."),
    ("料理する手", "Close-up of hands chopping vegetables on a wooden board, soft kitchen light, shallow depth of field."),
    ("海の波", "Waves crash on a sandy beach in slow motion, spray glowing in the sunlight."),
    ("森の光", "Sunbeams shine through tall trees in a misty forest, the camera slowly moves forward."),
    ("雪", "Snow falls gently on a quiet village street at night, warm lights in the windows."),
    ("猫", "A cat stretches and yawns on a sunny windowsill, soft natural light."),
    ("犬が走る", "A dog runs happily across a grassy field toward the camera, low angle, sunny day."),
    ("ダンス", "A dancer spins on a rooftop at sunset, the camera circles slowly around her."),
    ("車の走行", "A car drives along a winding mountain road, aerial tracking shot, golden hour."),
    ("コーヒー", "Close-up of milk poured into a cup of coffee, swirling latte art, warm light."),
    ("キャンドル", "A candle flame flickers in a dark room, soft warm glow, slow push in."),
    ("桜", "Cherry blossom petals drift in the wind along a river, slow pan, soft spring light."),
    ("アニメ風", "Anime style, a girl runs through a summer field under a blue sky, wind in her hair."),
    ("ネオンの雨", "A cyberpunk street in the rain at night, neon reflections, people with umbrellas, slow dolly."),
    ("水中", "Underwater shot of a sea turtle swimming over a coral reef, sunlight rays from above."),
    ("星空", "Time-lapse of the starry night sky turning over a mountain lake."),
    ("スローモーション", "Slow motion of a water balloon bursting, droplets flying, bright backlight."),
]
I2V_EXTRA = [
    ("うなずく", "The person nods slowly and smiles, subtle natural movement."),
    ("目を閉じる", "The person slowly closes their eyes and takes a deep breath, calm mood."),
    ("笑い出す", "The person laughs naturally, shoulders moving slightly."),
    ("指さす", "The person points at something off-screen and looks toward it."),
    ("髪をかき上げる", "The person brushes their hair back with one hand, gentle movement."),
    ("座る", "The person sits down slowly on a chair, the camera stays still."),
    ("ジャンプ", "The person jumps up with joy and lands softly, the camera follows."),
    ("踊り出す", "The person starts dancing to a light rhythm, smooth natural motion."),
    ("雨が降り出す", "Rain begins to fall in the scene, drops hit the ground, the subject looks up."),
    ("雪が降る", "Snowflakes fall gently in the scene, the subject's breath is visible in the cold air."),
    ("花びらが舞う", "Petals blow through the air around the subject in a soft breeze."),
    ("水面がゆれる", "The water surface ripples and sparkles in the sunlight, gentle motion."),
    ("炎がゆらめく", "The flames flicker and sparks rise slowly, warm light changes on the subject."),
    ("雲が流れる", "Clouds move across the sky, light and shadows pass over the landscape."),
    ("横に移動するカメラ", "The camera slides slowly to the side, parallax between foreground and background."),
    ("見上げるカメラ", "The camera tilts up slowly from the ground to the subject."),
    ("ズームアウト", "The camera zooms out smoothly, showing the whole place."),
    ("動物が動く", "The animal blinks, moves its ears and looks around naturally."),
]
I2V_SET += I2V_EXTRA
H3_I2V_SET += I2V_EXTRA + [
    ("途中で振り向く", "Smooth motion through the middle frame, the person turns toward the camera and smiles in the last frame."),
    ("カメラ固定で最後へ", "The camera stays still. The subject moves naturally from the first frame to the last frame."),
]
R2V_SET += [
    ("ベンチで読書", "The person from <Picture 1> sits on a park bench and reads a book, soft afternoon light."),
    ("画像2の車に乗る", "The person from <Picture 1> gets into the car from <Picture 2> and closes the door."),
    ("画像2のペットと遊ぶ", "The person from <Picture 1> plays with the pet from <Picture 2> on the grass, sunny day."),
    ("画像2の料理を食べる", "The person from <Picture 1> tastes the dish from <Picture 2> at a table and smiles."),
    ("画像2の楽器を弾く", "The person from <Picture 1> plays the instrument from <Picture 2> on a small stage, warm spotlight."),
    ("2 人で歩く", "The person from <Picture 1> and the person from <Picture 2> walk side by side along a beach at sunset."),
    ("2 人で乾杯", "The person from <Picture 1> and the person from <Picture 2> raise their glasses in a cozy restaurant."),
    ("2 人で踊る", "The person from <Picture 1> and the person from <Picture 2> dance together in a ballroom, the camera circles."),
    ("握手する", "The person from <Picture 1> shakes hands with the person from <Picture 2> in a bright office."),
    ("画像2の服で回る", "The person from <Picture 1> wearing the outfit from <Picture 2> spins around slowly, studio light."),
    ("画像2の商品を見せる", "The person from <Picture 1> holds up the product from <Picture 2> and shows it to the camera."),
    ("画像2の場所を走る", "The person from <Picture 1> runs through the place from <Picture 2>, the camera follows from behind."),
    ("棚に置く", "The person from <Picture 1> places the object from <Picture 2> on a shelf and steps back."),
    ("箱を開ける", "The person from <Picture 1> opens the box from <Picture 2> and looks inside with a surprised face."),
    ("自撮り", "The person from <Picture 1> takes a selfie in front of the place from <Picture 2>, handheld camera."),
    ("傘をさして歩く", "The person from <Picture 1> walks in the rain with the umbrella from <Picture 2>, night city lights."),
    ("画像2の台所で料理", "The person from <Picture 1> cooks in the kitchen from <Picture 2>, steam rising, warm light."),
    ("車が走る", "The car from <Picture 2> drives along a coastal road, aerial tracking shot."),
    ("商品が回る", "The product from <Picture 1> rotates slowly on a white background, soft studio lighting."),
    ("見つめ合う", "Close-up of the person from <Picture 1> and the person from <Picture 2> looking at each other and smiling."),
]

LTX_T2V_SET += [
    ("森の朝", "A misty forest at dawn, sunbeams breaking through tall pines, the camera glides forward. Birds sing, leaves rustle softly."),
    ("海の波", "Waves crash against black rocks at sunset, spray glowing in the light, the camera holds steady. Deep roar of the waves, wind."),
    ("カフェ", "A barista pours steamed milk into a cup, drawing latte art, warm cafe light. The espresso machine hisses, quiet chatter."),
    ("子どもが笑う", "A little girl blows bubbles in a sunny garden and laughs, the camera follows the bubbles. Giggles, birds chirping."),
    ("ニュース", 'A news anchor at a desk looks into the camera and says, "Good evening, here are tonight\'s headlines." Quiet studio tone.'),
    ("雷雨", "Dark storm clouds over a wheat field, lightning flashes, the wheat bends in the wind. Thunder rumbles, heavy rain begins."),
    ("電車", "A train passes a small countryside station at dusk, its windows flickering by. Train horn, rhythmic clatter of wheels."),
    ("焚き火", "Friends sit around a campfire at night, sparks rising into the dark sky. The fire crackles, soft laughter, a guitar strums."),
    ("猫", "A kitten chases a ball of yarn across a wooden floor in window light. Tiny paws pattering, a soft meow."),
    ("祭り", "A summer festival street at night with paper lanterns and food stalls, people walking in yukata. Festival drums, crowd chatter."),
    ("ゲーム実況風", 'A young streamer at a desk with colorful lights reacts to a game and shouts, "No way, I did it!" Keyboard clicks, upbeat music.'),
    ("水中", "A sea turtle glides over a coral reef, light rays from the surface, the camera swims alongside. Muffled underwater ambience, bubbles."),
    ("工房", "A blacksmith hammers glowing metal on an anvil, sparks flying in a dark workshop. Loud metal clangs, a roaring furnace."),
    ("雪山", "A snowboarder carves down a powder slope, snow spraying, the camera follows from behind. Rushing wind, hissing snow."),
    ("図書館", "A quiet library with tall shelves, a student turns a page, dust floating in the light. Paper rustles, a clock ticks."),
    ("ステージ", "A singer on a stage under colored lights sings into a microphone, the crowd waves. Live vocals, cheering crowd."),
    ("宇宙", "An astronaut floats outside a space station above Earth, the camera slowly rotates. Breathing inside the helmet, radio beeps."),
    ("アニメ風", "Anime style, a boy rides a bicycle down a hill toward the sea in summer, the camera tracks beside him. Cicadas, wind, a bicycle bell."),
]
LTX_I2V_SET += [(n, "Use the provided start image as the first frame. " + t) for n, t in [
    ("うなずく", "The person nods slowly and smiles. Quiet room tone."),
    ("笑い出す", "The person laughs naturally, shoulders shaking slightly. Warm laughter."),
    ("あいさつする", 'The person waves and says, "Hi, welcome back!" A bright, friendly voice.'),
    ("ため息", "The person sighs and looks out the window. A soft sigh, rain outside."),
    ("目を閉じる", "The person closes their eyes and breathes deeply. Gentle wind, calm ambience."),
    ("指さす", "The person points off-screen and looks toward it. Distant city sounds."),
    ("座る", "The person sits down slowly on a chair. The chair creaks softly."),
    ("踊り出す", "The person starts dancing to the beat. Upbeat pop music."),
    ("拍手する", "The person claps their hands and smiles. Clear applause."),
    ("雨が降り出す", "Rain begins to fall and the person looks up. Rain patters softly."),
    ("雪が降る", "Snowflakes fall slowly around the subject. Quiet winter wind."),
    ("花びらが舞う", "Petals blow through the air in a soft breeze. Wind chimes ring."),
    ("炎がゆらめく", "The flames flicker and sparks rise. The fire crackles."),
    ("波が寄せる", "Waves roll onto the shore in the scene. Waves wash in and out."),
    ("動物が鳴く", "The animal looks around and makes its natural call. Nature ambience."),
    ("横に移動するカメラ", "The camera slides slowly to the side, revealing depth. Ambient sound of the place."),
    ("ささやく", 'The person leans in and whispers, "It\'s a secret." A soft, close whisper.'),
    ("乾杯する", 'The person raises a glass and says, "Cheers!" Glasses clink, restaurant ambience.'),
]]
K6_T2V_SET += [
    ("森の朝", "Morning in a misty forest, sunbeams through tall trees, a deer raises its head.\nAudio: birdsong, soft wind in the leaves"),
    ("電車", "A local train passes a seaside station on a sunny day, the camera stays on the platform.\nAudio: train horn, wheels clattering, waves"),
    ("焚き火", "Friends sit around a campfire under the stars, sparks drifting upward.\nAudio: crackling fire, quiet laughter, crickets"),
    ("猫", "A kitten chases a feather toy across a sunny living room floor.\nAudio: tiny paws on wood, a soft meow"),
    ("祭り", "A summer festival street with lanterns and food stalls at night, people in yukata walk by.\nAudio: festival drums, flute, crowd chatter"),
    ("雷雨", "Storm clouds roll over a wheat field, lightning flashes in the distance.\nAudio: rolling thunder, wind, heavy rain starting"),
    ("陶芸", "A potter shapes clay on a spinning wheel, wet hands smoothing the bowl.\nAudio: humming wheel, wet clay sounds, quiet studio"),
    ("ニュース", "A news anchor at a desk says <S>Good evening, here is today's news.<E> to the camera.\nAudio: clear voice, quiet studio tone"),
    ("子どもが笑う", "A little boy blows soap bubbles in a garden and laughs.\nAudio: child laughing, birds chirping"),
    ("ステージ", "A singer performs on a stage under colorful lights while the crowd waves their hands.\nAudio: live vocals, drums, cheering crowd"),
    ("宇宙", "An astronaut floats outside a space station with Earth below.\nAudio: steady breathing in a helmet, radio beeps"),
    ("水中", "A sea turtle swims over a coral reef with sunlight rays from above.\nAudio: muffled underwater ambience, bubbles"),
    ("雪山", "A snowboarder carves down a powder slope, snow spraying behind.\nAudio: rushing wind, hissing snow"),
    ("図書館", "A student turns pages in a quiet library, dust floating in the sunlight.\nAudio: paper rustling, a clock ticking"),
    ("カフェ", "A barista pours milk into an espresso, drawing latte art on the counter.\nAudio: espresso machine hiss, cups clinking, soft chatter"),
    ("2 人の会話", "Two friends sit on a park bench, one says <S>Let's go to the sea tomorrow.<E> and the other nods.\nAudio: clear voices, birds, distant traffic"),
    ("アニメ風", "Anime style, a girl rides a bicycle along a seaside road in summer, her hair blowing in the wind.\nAudio: cicadas, wind, bicycle bell"),
    ("滝", "A tall waterfall pours into a green pool, mist rising, the camera slowly tilts up.\nAudio: loud rushing water, birds"),
]
K6_I2V_SET += [
    ("うなずく", "The person nods slowly and smiles.\nAudio: quiet room tone"),
    ("笑い出す", "The person laughs naturally, shoulders shaking slightly.\nAudio: warm natural laughter"),
    ("あいさつする", "The person waves and says <S>Hi, welcome back!<E>\nAudio: bright friendly voice"),
    ("ため息", "The person sighs and looks out the window.\nAudio: soft sigh, rain outside"),
    ("目を閉じる", "The person closes their eyes and breathes deeply.\nAudio: gentle wind, calm ambience"),
    ("指さす", "The person points off-screen and looks toward it.\nAudio: distant city sounds"),
    ("座る", "The person sits down slowly on a chair.\nAudio: chair creaking softly"),
    ("踊り出す", "The person starts dancing to the beat.\nAudio: upbeat pop music"),
    ("拍手する", "The person claps their hands and smiles.\nAudio: clear applause"),
    ("雨が降り出す", "Rain begins to fall and the person looks up at the sky.\nAudio: rain pattering"),
    ("雪が降る", "Snowflakes fall slowly around the subject.\nAudio: quiet winter wind"),
    ("花びらが舞う", "Petals blow through the air around the subject.\nAudio: soft breeze, wind chimes"),
    ("炎がゆらめく", "The flames flicker and sparks rise slowly.\nAudio: crackling fire"),
    ("波が寄せる", "Waves roll onto the shore in the scene.\nAudio: waves washing in and out"),
    ("動物が鳴く", "The animal looks around and makes a natural sound.\nAudio: its natural call, nature ambience"),
    ("ささやく", "The person leans in and whispers <S>It's a secret.<E>\nAudio: soft whisper, close and quiet"),
    ("乾杯する", "The person raises a glass and says <S>Cheers!<E>\nAudio: glasses clinking, restaurant ambience"),
    ("横に移動するカメラ", "The camera slides slowly to the side, revealing depth.\nAudio: ambient sound of the place"),
]

TTS_STYLE_SET += [
    ("ゆっくりはっきり", "", "Speak slowly and clearly, pausing between sentences."),
    ("早口", "", "Speak quickly with excitement, as if in a hurry."),
    ("悲しそうに", "", "Speak in a sad, quiet voice, close to tears."),
    ("怒って", "", "Speak angrily, with a sharp and tense tone."),
    ("うれしそうに", "", "Speak happily, smiling while talking."),
    ("驚いて", "", "Speak with surprise, the pitch rising at the start."),
    ("眠そうに", "", "Speak sleepily, slow and a little mumbled."),
    ("自信たっぷりに", "", "Speak confidently with a firm, strong voice."),
    ("恥ずかしそうに", "", "Speak shyly, softly and hesitantly."),
    ("子どもに話しかける", "", "Speak warmly as if to a small child, gentle and kind."),
    ("ドキュメンタリーのナレーション", "", "Narrate like a nature documentary: calm, deep and steady."),
    ("CM のナレーション", "", "Speak like a TV commercial narrator: bright, energetic and persuasive."),
    ("ラジオ DJ", "", "Speak like a cheerful radio DJ, lively and smiling."),
    ("物語の朗読", "", "Read like an audiobook narrator, expressive and well-paced."),
    ("駅・空港のアナウンス", "", "Speak like a station announcement: polite, clear and even."),
    ("講義", "", "Speak like a teacher giving a lecture: clear, calm and explanatory."),
    ("ゲームのキャラクター", "", "Speak like an energetic game character, bold and dramatic."),
    ("ホラー", "", "Speak in a low, creepy whisper with slow pauses."),
    ("瞑想ガイド", "", "Speak very softly and slowly, like a meditation guide."),
    ("スポーツ実況", "", "Speak like a sports commentator: fast, loud and excited."),
    ("丁寧な接客", "", "Speak politely like a customer service agent: warm and calm."),
    ("真剣に", "", "Speak seriously with a low, steady tone."),
    ("笑いながら", "", "Speak while laughing lightly."),
    ("内緒話", "", "Speak in a hushed voice as if telling a secret."),
    ("遠くに呼びかける", "", "Call out loudly as if to someone far away."),
    ("歌うように", "", "Speak in a sing-song, playful rhythm."),
]
TTS_DESIGN_SET += [
    ("低い声の男性ナレーター", "", "A deep, resonant male narrator voice, slow and authoritative."),
    ("柔らかい女性ナレーター", "", "A soft, warm female narrator voice with a gentle pace."),
    ("元気な少年", "", "An energetic teenage boy's voice, bright and quick."),
    ("落ち着いた少女", "", "A calm teenage girl's voice, clear and slightly soft."),
    ("かすれ声の男性", "", "A husky, raspy middle-aged male voice."),
    ("上品な女性", "", "An elegant, refined adult female voice, calm and polite."),
    ("おじいさん", "", "An old man's voice, slow, slightly shaky and kind."),
    ("おばあさん", "", "An old woman's voice, gentle, warm and a little thin."),
    ("ロボット風", "", "A flat, mechanical robot-like voice with an even pitch."),
    ("アニメの元気な女の子", "", "A cute, high-pitched anime girl voice, cheerful and lively."),
    ("クールな青年", "", "A cool, low young male voice, calm and a little distant."),
    ("女性ニュースキャスター", "", "A professional female news anchor voice, clear and neutral."),
    ("男性ニュースキャスター", "", "A professional male news anchor voice, clear and steady."),
    ("ささやき声の女性", "", "A breathy, whispering female voice, very soft."),
    ("力強い男性", "", "A powerful, loud male voice, full of energy."),
    ("眠そうな青年", "", "A sleepy young man's voice, slow and relaxed."),
    ("優しい母親", "", "A warm, caring mother's voice, soft and patient."),
    ("厳しい先生", "", "A strict teacher's voice, firm and precise."),
    ("陽気なおじさん", "", "A cheerful middle-aged man's voice, friendly and loud."),
    ("ミステリアスな女性", "", "A mysterious, low female voice, slow and smooth."),
    ("男性ラジオ DJ", "", "A smooth male radio DJ voice, warm and upbeat."),
    ("悪役", "", "A dark, menacing villain voice, low and slow."),
    ("妖精", "", "A light, airy fairy-like voice, high and sparkling."),
    ("英国風の紳士", "", "A British-accented gentleman's voice, polite and calm."),
    ("早口の若い女性", "", "A fast-talking young woman's voice, bright and excited."),
    ("落ち着いた医師", "", "A calm, reassuring doctor's voice, clear and kind."),
]
IRODORI_TTS_SET = [
    ("吾輩は猫である(夏目漱石)", "吾輩は猫である。名前はまだ無い。[after a breath]どこで生れたかとんと見当がつかぬ。何でも薄暗いじめじめした所でニャーニャー泣いていた事だけは記憶している。", "落ち着いた男性の声で、少し偉そうに、ゆっくりと語る"),
    ("坊っちゃん(夏目漱石)", "親譲りの無鉄砲で小供の時から損ばかりしている。小学校に居る時分学校の二階から飛び降りて一週間ほど腰を抜かした事がある。[sigh]", "若い男性が、威勢よく早口で、少しぶっきらぼうに話す"),
    ("草枕(夏目漱石)", "山路を登りながら、こう考えた。<slow>智に働けば角が立つ。情に棹させば流される。意地を通せば窮屈だ。</slow>[sigh]とかくに人の世は住みにくい。", "物思いにふける男性の声で、静かに、ゆっくりと"),
    ("こころ(夏目漱石)", "私はその人を常に先生と呼んでいた。だからここでもただ先生と書くだけで本名は打ち明けない。[after a breath]これは世間を憚かる遠慮というよりも、その方が私にとって自然だからである。", "穏やかな青年の声で、思い出を語るように静かに"),
    ("夢十夜(夏目漱石)", "こんな夢を見た。腕組をして枕元に坐っていると、仰向に寝た女が、<whisper>静かな声でもう死にますと云う。</whisper>", "低く静かな声で、夢の中のように、ゆっくりと語る"),
    ("羅生門(芥川龍之介)", "ある日の暮方の事である。一人の下人が、羅生門の下で雨やみを待っていた。[after a breath]広い門の下には、この男のほかに誰もいない。", "落ち着いた男性のナレーション。低めの声で、重々しく"),
    ("蜘蛛の糸(芥川龍之介)", "ある日の事でございます。御釈迦様は極楽の蓮池のふちを、独りでぶらぶら御歩きになっていらっしゃいました。[gently]池の中に咲いている蓮の花は、みんな玉のようにまっ白で。", "やさしい女性の声で、子どもに読み聞かせるように、ゆっくりと"),
    ("杜子春(芥川龍之介)", "或春の日暮です。唐の都洛陽の西の門の下に、ぼんやり空を仰いでいる、一人の若者がありました。[listlessly]若者は名を杜子春といって、元は金持の息子でした。", "語り手の落ち着いた声で、少し物悲しく"),
    ("鼻(芥川龍之介)", "禅智内供の鼻と云えば、池の尾で知らない者はない。長さは五六寸あって上唇の上から顋の下まで下っている。[giggle]", "語り手が、少しおかしそうに、軽い調子で話す"),
    ("トロッコ(芥川龍之介)", "小田原熱海間に、軽便鉄道敷設の工事が始まったのは、良平の八つの年だった。<fast>良平は毎日村外れへ、その工事を見物に行った。</fast>", "懐かしむような男性の声で、穏やかに"),
    ("高瀬舟(森鴎外)", "高瀬舟は京都の高瀬川を上下する小舟である。徳川時代に京都の罪人が遠島を申し渡されると、本人の親類が牢屋敷へ呼び出されて、そこで暇乞をすることを許された。", "低く落ち着いた男性の声で、淡々と語る"),
    ("舞姫(森鴎外)", "石炭をば早や積み果てつ。中等室の卓のほとりはいと静にて、熾熱燈の光の晴れがましきも徒なり。[sigh]", "沈んだ青年の声で、静かに、ゆっくりと"),
    ("方丈記(鴨長明)", "ゆく河の流れは絶えずして、しかももとの水にあらず。よどみに浮かぶうたかたは、かつ消えかつ結びて、久しくとどまりたるためしなし。", "年配の男性の声で、静かに、しみじみと朗読する"),
    ("平家物語", "<slow>祇園精舎の鐘の声、諸行無常の響きあり。</slow>娑羅双樹の花の色、盛者必衰の理をあらはす。おごれる人も久しからず、ただ春の夜の夢のごとし。", "琵琶法師のように、低く重々しく、ゆっくりと語る"),
    ("枕草子(清少納言)", "春はあけぼの。やうやう白くなりゆく山ぎは、すこしあかりて、紫だちたる雲のほそくたなびきたる。[dreamily]夏は夜。月のころはさらなり。", "上品な女性の声で、うっとりと、やわらかく"),
    ("徒然草(吉田兼好)", "つれづれなるままに、日暮らし硯にむかひて、心にうつりゆくよしなしごとを、そこはかとなく書きつくれば、[giggle]あやしうこそものぐるほしけれ。", "落ち着いた男性の声で、少し自嘲気味に"),
    ("奥の細道(松尾芭蕉)", "月日は百代の過客にして、行きかふ年もまた旅人なり。舟の上に生涯をうかべ、馬の口とらへて老いをむかふる者は、日々旅にして旅をすみかとす。", "旅人のような男性の声で、遠くを見るように、ゆっくりと"),
    ("竹取物語", "今は昔、竹取の翁といふものありけり。野山にまじりて竹を取りつつ、よろづのことに使ひけり。[after a breath]その竹の中に、もと光る竹なむ一筋ありける。", "やさしい語り手の声で、昔話を聞かせるように"),
    ("桃太郎", "むかしむかし、あるところに、おじいさんとおばあさんがありました。おじいさんは山へしば刈りに、おばあさんは川へ洗濯に行きました。[energetically]すると、大きな桃が、どんぶらこ、どんぶらこと流れてきました。", "明るい女性の声で、子どもに読み聞かせるように、楽しそうに"),
    ("学問のすゝめ(福沢諭吉)", "<emphasis>天は人の上に人を造らず人の下に人を造らずと言えり。</emphasis>されば天より人を生ずるには、万人は万人みな同じ位にして、生まれながら貴賤上下の差別なく。", "演説する男性の声で、力強く、はっきりと"),
    ("こら、罪人ども(蜘蛛の糸)", "[shout]こら、罪人ども。この蜘蛛の糸は己のものだぞ。お前たちは一体誰に尋いて、のぼって来た。[forcefully]下りろ。下りろ。", "必死な男性の声で、荒々しく叫ぶ"),
    ("坂本龍馬の手紙", "日本を今一度せんたくいたし申候事ニいたすべくとの神願ニて候。[giggle]", "明るい青年の声で、意気込んで、少し楽しそうに"),
    ("寿限無(落語)", "[in a breathless rush]寿限無、寿限無、五劫のすりきれ、海砂利水魚の水行末、雲来末、風来末、食う寝るところに住むところ、やぶらこうじのぶらこうじ。", "落語家のように、テンポよく、一気にまくしたてる"),
    ("外郎売(歌舞伎)", "拙者親方と申すは、お立合の中に御存知のお方もござりましょうが、お江戸を発って二十里上方、相州小田原一色町をお過ぎなされて、青物町を登りへおいでなさるれば。", "張りのある男性の声で、口上のように朗々と"),
    ("ささやく(夢十夜)", "<whisper>百年待っていて下さい。百年、私の墓の傍に坐って待っていて下さい。きっと逢いに来ますから。</whisper>", "女性が、消え入りそうな声で、静かにささやく"),
    ("泣きながら(杜子春)", "[sobbing softly]お母さん。お父さん。[after a breath]杜子春は思わず、こう叫びました。", "感情のこもった若い男性の声で、震えながら"),
    ("叫ぶ(羅生門)", "[shout]何をしていた。云え。云わぬと、これだぞよ。", "怒った男性の声で、荒々しく、大きな声で"),
    ("冷たく(坊っちゃん)", "[coldly]おれは江戸っ子だ。生れ落ちてから嘘をついた事は一度もない。", "冷たく突き放すような若い男性の声で"),
    ("ためらいがちに(こころ)", "[hesitantly]先生、私は、[after a breath]あなたの過去が知りたいのです。", "遠慮がちな青年の声で、小さく、ためらいながら"),
    ("あくび(吾輩は猫である)", "[yawn]吾輩は人間と同居して彼等を観察すればするほど、彼等は我儘なものだと断言せざるを得ないようになった。", "眠そうな声で、だるそうに、ゆっくりと"),
]

IRODORI_TTS_SET_EN = [
    ("To be, or not to be (Hamlet)", "To be, or not to be, that is the question: <slow>whether 'tis nobler in the mind to suffer the slings and arrows of outrageous fortune,</slow> or to take arms against a sea of troubles, and by opposing end them.", "A thoughtful man speaking slowly and quietly, lost in thought."),
    ("Romeo, Romeo (Romeo and Juliet)", "[dreamily]O Romeo, Romeo, wherefore art thou Romeo? Deny thy father and refuse thy name; or, if thou wilt not, be but sworn my love, and I'll no longer be a Capulet.", "A young woman, soft and longing, speaking gently."),
    ("Tomorrow, and tomorrow (Macbeth)", "[listlessly]Tomorrow, and tomorrow, and tomorrow, creeps in this petty pace from day to day, to the last syllable of recorded time.", "A tired, weary man, speaking slowly and heavily."),
    ("Friends, Romans (Julius Caesar)", "<emphasis>Friends, Romans, countrymen, lend me your ears;</emphasis> I come to bury Caesar, not to praise him. The evil that men do lives after them.", "A powerful orator addressing a crowd, loud and clear."),
    ("Once more unto the breach (Henry V)", "[forcefully]Once more unto the breach, dear friends, once more; or close the wall up with our English dead!", "A commander rallying his soldiers, forceful and passionate."),
    ("All the world's a stage (As You Like It)", "All the world's a stage, and all the men and women merely players. They have their exits and their entrances, and one man in his time plays many parts.", "A calm older man, slightly amused, speaking slowly."),
    ("A horse! (Richard III)", "[shout]A horse! a horse! my kingdom for a horse!", "A desperate king in a panic, shouting."),
    ("Shall I compare thee (Sonnet 18)", "Shall I compare thee to a summer's day? Thou art more lovely and more temperate. Rough winds do shake the darling buds of May.", "A gentle man reciting poetry, warm and tender."),
    ("Gettysburg Address (Lincoln)", "Four score and seven years ago our fathers brought forth on this continent, a new nation, conceived in Liberty, and dedicated to the proposition that all men are created equal.", "A dignified man giving a solemn speech, slow and steady."),
    ("Give me liberty (Patrick Henry)", "Is life so dear, or peace so sweet, as to be purchased at the price of chains and slavery? <stress>I know not what course others may take; but as for me, give me liberty, or give me death!</stress>", "A passionate speaker, rising to a forceful climax."),
    ("A Tale of Two Cities (Dickens)", "It was the best of times, it was the worst of times, it was the age of wisdom, it was the age of foolishness, it was the epoch of belief, it was the epoch of incredulity.", "A calm narrator, clear and measured."),
    ("Bah! Humbug! (A Christmas Carol)", "[discontentedly]Bah! Humbug! If I could work my will, every idiot who goes about with Merry Christmas on his lips should be boiled with his own pudding.", "A grumpy old man, irritated and sharp."),
    ("God bless us (A Christmas Carol)", "[energetically]God bless us, every one! And so, as Tiny Tim observed, God bless Us, Every One!", "A cheerful child, bright and happy."),
    ("Please, sir (Oliver Twist)", "[hesitantly]Please, sir, I want some more.", "A small, timid boy speaking in a thin voice."),
    ("Pride and Prejudice (Austen)", "It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife. [giggle]", "A witty woman narrating with light amusement."),
    ("Call me Ishmael (Moby-Dick)", "Call me Ishmael. Some years ago, never mind how long precisely, having little or no money in my purse, and nothing particular to interest me on shore, I thought I would sail about a little and see the watery part of the world.", "A sailor telling a story, relaxed and conversational."),
    ("Curiouser and curiouser (Alice)", "[in a panic]Curiouser and curiouser! Now I'm opening out like the largest telescope that ever was! Goodbye, feet!", "A young girl, surprised and excited, speaking quickly."),
    ("Off with her head! (Alice)", "[shout]Off with her head! Off with his head! Off with all their heads!", "A furious queen, shouting angrily."),
    ("Jabberwocky (Lewis Carroll)", "'Twas brillig, and the slithy toves did gyre and gimble in the wabe: all mimsy were the borogoves, and the mome raths outgrabe.", "A playful storyteller, rhythmic and mysterious."),
    ("All children grow up (Peter Pan)", "All children, except one, grow up. [after a breath]They soon know that they will grow up.", "A gentle narrator, warm and a little wistful."),
    ("No place like home (The Wizard of Oz)", "[gently]No matter how dreary and gray our homes are, we people of flesh and blood would rather live there than in any other country, be it ever so beautiful. There is no place like home.", "A sincere young girl, soft and earnest."),
    ("Eliminate the impossible (Sherlock Holmes)", "How often have I said to you that when you have eliminated the impossible, whatever remains, however improbable, must be the truth?", "A confident detective, calm and slightly smug."),
    ("Children of the night (Dracula)", "<whisper>Listen to them, the children of the night. What music they make!</whisper>", "A sinister old count, low and eerie."),
    ("I am no bird (Jane Eyre)", "[with emphasis]I am no bird; and no net ensnares me: I am a free human being with an independent will.", "A determined young woman, firm and strong."),
    ("Reader, I married him (Jane Eyre)", "Reader, I married him. [giggle]A quiet wedding we had: he and I, the parson and clerk, were alone present.", "A happy woman, quietly joyful."),
    ("Mirror, mirror (Snow White)", "[coldly]Mirror, mirror, on the wall, who in this land is fairest of all?", "A proud, cold queen speaking slowly."),
    ("Little pig, let me come in", "[teasingly]Little pig, little pig, let me come in. [shout]Then I'll huff, and I'll puff, and I'll blow your house in!", "A sly wolf, teasing and then shouting."),
    ("What big eyes you have (Red Riding Hood)", "[hesitantly]Grandmother, what big eyes you have! [after a breath]All the better to see you with, my dear.", "A small girl, curious and a little scared."),
    ("Tom! (Tom Sawyer)", "[shout]Tom! [after a breath]No answer. [shout]Tom! [after a breath]No answer. What's gone with that boy, I wonder?", "An exasperated old woman calling out."),
    ("Boats against the current (The Great Gatsby)", "<slow>So we beat on, boats against the current, borne back ceaselessly into the past.</slow>", "A reflective man speaking softly and slowly."),
]


TTC_TEXT_SET = [
    ("自己紹介", "はじめまして。今日はよろしくお願いします。"),
    ("朝のあいさつ", "おはようございます。今日もいい一日になりますように。"),
    ("お礼", "本日はご来場いただき、誠にありがとうございました。"),
    ("開演のお知らせ", "まもなく開演です。お席にお戻りください。"),
    ("留守番電話", "ただいま電話に出ることができません。発信音のあとにメッセージをどうぞ。"),
    ("動画の始まり", "こんにちは。今日はちょっと面白いものを紹介します。"),
    ("動画の終わり", "最後まで見てくれてありがとう。また次の動画で会いましょう。"),
    ("商品紹介", "こちらは軽くて丈夫な新しい水筒です。毎日の通勤や通学にぴったりです。"),
    ("天気予報", "明日は全国的に晴れますが、夕方からは雲が増えるでしょう。"),
    ("昔話の始まり", "むかしむかし、ある山のふもとに、小さな村がありました。"),
    ("詩の朗読", "風の音を聞きながら、遠い海のことを思い出していました。"),
    ("ゲームのセリフ", "ここから先は危険だ。準備ができたら声をかけてくれ。"),
    ("励まし", "大丈夫。あなたなら、きっとできるよ。"),
    ("おわび", "ご迷惑をおかけして、誠に申し訳ございません。"),
    ("道案内", "次の角を右に曲がって、二つ目の信号を左です。"),
    ("料理の手順", "まず玉ねぎを薄切りにして、弱火でじっくり炒めます。"),
    ("講座の始まり", "それでは、今日の講座を始めます。資料の一ページ目を開いてください。"),
    ("誕生日のお祝い", "お誕生日おめでとう。素敵な一年になりますように。"),
    ("店内放送", "本日はご来店ありがとうございます。ただいまタイムセールを行っております。"),
    ("駅のアナウンス", "まもなく、一番線に電車がまいります。黄色い線の内側までお下がりください。"),
    ("旅のナレーション", "朝の市場には、とれたての魚と人々の声があふれていました。"),
    ("早口言葉", "生麦生米生卵。隣の客はよく柿食う客だ。"),
    ("英語: 自己紹介", "Hello, my name is Alex. Nice to meet you."),
    ("英語: 動画の終わり", "Thank you for watching. See you in the next video."),
    ("英語: ナレーション", "In a quiet village by the sea, a small light was always on."),
    ("英語: 商品紹介", "Meet our new headphones: light, comfortable, and made for long days."),
    ("中国語: あいさつ", "大家好，欢迎来到我的频道。"),
    ("韓国語: あいさつ", "안녕하세요. 만나서 반갑습니다."),
    ("長めの文(調整用)", "今日は少し長めの文章を読み上げます。句読点で間を取りながら、自然な速さで話せているかを確かめてください。"),
    ("数字と日付", "会議は三月十五日、午後二時三十分から、第二会議室で行います。"),
]
MUSIC_SET += [
    ("シティポップ", "city pop, female vocal, groovy bass, electric piano, 80s, nostalgic", LYRICS_FRAME),
    ("アニメソング", "anime song, female vocal, fast tempo, energetic, electric guitar, synthesizer", LYRICS_FRAME),
    ("アイドルポップ", "idol pop, female vocals, cute, bright synthesizer, upbeat", LYRICS_FRAME),
    ("ヒップホップ", "hip hop, male rap, boom bap drums, deep bass, vinyl crackle", LYRICS_FRAME),
    ("R&B", "r&b, smooth female vocal, soft keys, slow groove", LYRICS_FRAME),
    ("ジャズ・ボーカル", "jazz, male vocal, upright bass, brushed drums, piano, smoky bar", LYRICS_FRAME),
    ("ボサノバ", "bossa nova, soft female vocal, nylon guitar, light percussion, relaxing", LYRICS_FRAME),
    ("フォーク", "folk, male vocal, acoustic guitar, harmonica, warm", LYRICS_FRAME),
    ("カントリー", "country, male vocal, banjo, acoustic guitar, fiddle, upbeat", LYRICS_FRAME),
    ("演歌", "enka, male vocal, shamisen, strings, emotional, slow tempo", LYRICS_FRAME),
    ("K-POP", "k-pop, female vocals, punchy synthesizer, dance beat, catchy hook", LYRICS_FRAME),
    ("メタル", "heavy metal, male vocal, distorted guitar, double bass drums, powerful", LYRICS_FRAME),
    ("パンク", "punk rock, male vocal, fast drums, power chords, raw", LYRICS_FRAME),
    ("レゲエ", "reggae, male vocal, offbeat guitar, warm bass, laid-back", LYRICS_FRAME),
    ("ゴスペル", "gospel, choir, piano, organ, uplifting, hand claps", LYRICS_FRAME),
    ("ラテン", "latin pop, male vocal, reggaeton beat, guitar, summer", LYRICS_FRAME),
    ("ローファイ・歌入り", "lofi, soft female vocal, mellow, dusty drums, rainy night", LYRICS_FRAME),
    ("シンセウェーブ", "synthwave, male vocal, retro synthesizer, 80s drums, night drive", LYRICS_FRAME),
    ("子どもの歌", "children's song, cheerful, simple melody, ukulele, hand claps", LYRICS_FRAME),
    ("クリスマス", "christmas song, female vocal, sleigh bells, orchestra, warm", LYRICS_FRAME),
    ("夏の歌", "summer pop, male vocal, bright guitar, beach, upbeat", LYRICS_FRAME),
    ("卒業ソング", "graduation song, choir, piano, emotional, hopeful", LYRICS_FRAME),
    ("チップチューン・歌入り", "chiptune, female vocal, 8-bit synthesizer, upbeat, video game", LYRICS_FRAME),
    ("ロックバラード", "rock ballad, male vocal, electric guitar solo, strings, emotional", LYRICS_FRAME),
    ("アコースティック", "acoustic, female vocal, guitar, warm, intimate, coffee shop", LYRICS_FRAME),
]
ACE_ONLY_SET += [
    ("歌なし(インスト)・ピアノソロ", "instrumental, solo piano, calm, emotional, reverb", "[Instrumental]"),
    ("歌なし(インスト)・ジャズ", "instrumental, jazz trio, piano, upright bass, brushed drums, cafe", "[Instrumental]"),
    ("歌なし(インスト)・EDM", "instrumental, edm, festival, big drop, synth leads, 128 bpm", "[Instrumental]"),
    ("歌なし(インスト)・ゲーム", "instrumental, chiptune, 8-bit, upbeat, video game", "[Instrumental]"),
    ("歌なし(インスト)・和風", "instrumental, japanese traditional, koto, shakuhachi, taiko, calm", "[Instrumental]"),
    ("歌なし(インスト)・アコースティックギター", "instrumental, acoustic guitar, fingerstyle, warm, relaxing", "[Instrumental]"),
    ("歌なし(インスト)・ホラー", "instrumental, dark ambient, horror, drones, tension", "[Instrumental]"),
    ("歌なし(インスト)・ボサノバ", "instrumental, bossa nova, nylon guitar, light percussion, relaxing", "[Instrumental]"),
]


SENSENOVA_EDIT_SET = [
    ("服の色を変える", "Change the color of the clothes to deep red. Keep the person, pose, lighting and background unchanged."),
    ("背景を変える", "Replace the background with a quiet coastal cliff at sunset. Keep the person and the pose unchanged."),
    ("オブジェクト除去", "Remove the object in the background and fill the area naturally. Keep everything else unchanged."),
    ("画風を変える", "Turn the image into a soft watercolor illustration. Keep the composition and the pose."),
    ("笑顔にする", "Make the person smile gently. Keep the face identity, hairstyle and everything else unchanged."),
    ("照明を変える", "Change the lighting to warm golden hour light from the left. Keep the subject and the composition unchanged."),
    ("昼を夜にする", "Change the scene from day to night with lit windows and a dark blue sky. Keep the buildings and the layout unchanged."),
    ("季節を冬にする", "Change the season to winter with snow on the ground and the trees. Keep the composition unchanged."),
    ("髪の色を変える", "Change the hair color to silver. Keep the hairstyle, the face and the background unchanged."),
    ("眼鏡を掛ける", "Put round black glasses on the person. Keep the face and everything else unchanged."),
    ("帽子をかぶらせる", "Put a knitted beige beanie on the person. Keep the face, the clothes and the background unchanged."),
    ("文字を書き換える", 'Change the text on the sign to "OPEN". Keep the font style, the color and the rest of the image unchanged.'),
    ("文字を入れる", 'Add the title "SUMMER" in large white letters at the top. Keep everything else unchanged.'),
    ("白黒をカラーにする", "Colorize the black and white photo with natural colors. Keep the details and the composition unchanged."),
    ("写真をイラストにする", "Turn the photo into a clean anime-style illustration with clear lineart. Keep the composition and the pose."),
    ("イラストを写真にする", "Turn the illustration into a realistic photo. Keep the composition, the pose and the colors."),
    ("背景をぼかす", "Blur the background with a soft lens blur. Keep the subject sharp and unchanged."),
    ("背景を白にする", "Replace the background with plain white. Keep the subject and its edges clean."),
    ("人物を足す", "Add a small child standing next to the person, holding a balloon. Keep the rest unchanged."),
    ("空を変える", "Replace the sky with a dramatic sunset sky with orange clouds. Keep the ground and the buildings unchanged."),
    ("雨にする", "Make it a rainy day with wet ground and reflections. Keep the people and the layout unchanged."),
    ("表情を変える", "Change the expression to surprised with wide open eyes. Keep the identity and everything else unchanged."),
    ("髪型を変える", "Change the hairstyle to a short bob cut. Keep the face, the clothes and the background unchanged."),
    ("参照画像の服を着せる", "Dress the person in the first image in the outfit from the reference image. Keep the identity, the pose and the background."),
    ("参照画像の物を持たせる", "Let the person in the first image hold the object from the reference image. Keep the face, the clothes and the background."),
    ("参照画像の画風にする", "Redraw the first image in the art style of the reference image. Keep the composition and the pose."),
    ("参照画像の場所に置く", "Place the person from the first image into the scene of the reference image, with matching light and shadows."),
    ("画質を上げる", "Improve the image quality: sharper details, cleaner edges, less noise. Keep the content unchanged."),
    ("合成を馴染ませる", "Blend the pasted object naturally into the scene by matching the light, shadow and color. Keep the composition unchanged."),
    ("色味を整える", "Adjust the color grading to a soft, warm and slightly faded film look. Keep the content unchanged."),
]

# 2D のキャラクター画像から 3D を作る下ごしらえ(T ポーズ・4 面図)。{img} は、モデルごとの画像の呼び方に置き換える。
#  側面の左右は、キャラクターから見た左右(左側面 = 顔が画像の左を向く)
#  _KEEP3D: 服装は「clothes」の一語だと簡単にされたり変えられたりするので、入力画像をただ 1 つの手本と決めて、部位ごとに写させる
_KEEP3D = ("Use {img} as the only design reference and copy the outfit exactly, garment by garment, from the headwear down to the shoes: "
           "the same garments and accessories, the same shape, length and layering, the same colors, patterns, trim, buttons and ribbons. "
           "Do not redesign, simplify, recolor, add or leave out any part of the outfit, and keep one-sided details on the same side of the body. "
           "Also keep the same face, hairstyle, hair color, body proportions and art style.")
_VIEWS3D = "Every view shows the same outfit with every garment, accessory, color and pattern matching. Continue the clothes naturally on the parts that {img} does not show."
_SHOT3D = "Show the whole body from head to toe, centered, with a small margin on every side, camera at chest height, no perspective distortion. Flat even lighting, no cast shadows, plain white background, no extra objects, no text."
_TPOSE = "standing in a T-pose, both arms stretched straight out to the sides at shoulder height, palms facing down, fingers together, legs straight and slightly apart, feet pointing forward"
_APOSE = "standing in an A-pose, both arms straight and lowered about 45 degrees away from the body, palms facing the thighs, fingers slightly spread, legs straight and slightly apart, feet pointing forward"
CHARA3D_SET = [
    ("3D 用: T ポーズにする", f"Redraw the character of {{img}} as a full-body front view, {_TPOSE}, looking straight at the camera with a calm face and closed mouth. {_KEEP3D} Naturally complete any part that is not visible. {_SHOT3D}"),
    ("3D 用: A ポーズにする", f"Redraw the character of {{img}} as a full-body front view, {_APOSE}, looking straight at the camera with a calm face and closed mouth. {_KEEP3D} Naturally complete any part that is not visible. {_SHOT3D}"),
    ("3D 用: 4 面図を 1 枚に並べる", f"Create a character turnaround sheet of the character of {{img}}. {_KEEP3D} Draw exactly four full-body views in one row, evenly spaced and not overlapping, in this order from left to right: front view, left side view (exact 90-degree profile, face pointing to the left edge of the image), back view (seen from directly behind), right side view (exact 90-degree profile, face pointing to the right edge of the image). In every view the character is the same size, stands on the same ground line and is {_APOSE}. {_VIEWS3D} Orthographic views, no perspective. Flat even lighting, no cast shadows, plain white background, no text, no labels, no frames."),
    ("3D 用: 4 面図(T ポーズ)を 1 枚に並べる", f"Create a character turnaround sheet of the character of {{img}}. {_KEEP3D} Draw exactly four full-body views in one row, evenly spaced and not overlapping, in this order from left to right: front view, left side view (exact 90-degree profile, face pointing to the left edge of the image), back view (seen from directly behind), right side view (exact 90-degree profile, face pointing to the right edge of the image). In every view the character is the same size, stands on the same ground line and is {_TPOSE}; in the side views the arm points straight at the viewer. {_VIEWS3D} Orthographic views, no perspective. Flat even lighting, no cast shadows, plain white background, no text, no labels, no frames."),
    ("3D 用: 左側面を作る", f"Turn the character of {{img}} to show only the left side: a full-body side view, exact 90-degree profile, the face pointing to the left edge of the image. Keep exactly the same pose, size and height in the image. {_KEEP3D} {_SHOT3D}"),
    ("3D 用: 背面を作る", f"Turn the character of {{img}} to show only the back: a full-body view from directly behind, the face is not visible. Keep exactly the same pose, size and height in the image. {_KEEP3D} Draw the back of the hair and the clothes so that they match the front. {_SHOT3D}"),
    ("3D 用: 右側面を作る", f"Turn the character of {{img}} to show only the right side: a full-body side view, exact 90-degree profile, the face pointing to the right edge of the image. Keep exactly the same pose, size and height in the image. {_KEEP3D} {_SHOT3D}"),
    ("3D 用: 顔の 4 面図を 1 枚に並べる", f"Create a head turnaround sheet of the character of {{img}}. Use {{img}} as the only design reference and keep the same face, eyes, hairstyle, hair color, headwear, hair accessories, collar, colors and art style. Draw exactly four views of the head and neck in one row, evenly spaced, in this order from left to right: front view, left side view (profile facing the left edge of the image), back view, right side view (profile facing the right edge of the image). The head has the same size and height in every view, with a calm face and closed mouth. Orthographic views, no perspective. Flat even lighting, no cast shadows, plain white background, no text, no labels, no frames."),
    ("3D 用: 眼鏡・持ち物を外す", "Remove the glasses, the held items and any object that floats around the character of {img}. Naturally draw the parts that were hidden behind them. Keep the face, the hairstyle, the clothes, the pose, the colors and the art style unchanged."),
    ("3D 用: 影とつやを消して平らな色にする", "Remove all shading, cast shadows and highlights from the character of {img} and leave only flat base colors with clean line art. Keep the shapes, the colors, the pose and the framing unchanged. Plain white background."),
    ("3D の画面をイラストに描き直す", "Redraw the rough 3D render of {img} as a clean finished anime illustration with natural line art, soft shading and beautiful eyes. Fix broken fingers, jagged edges and holes. Keep the pose, the camera angle, the composition, the character design and the colors."),
]


# 3 面図(正面・横・背面)。3D 用とは別の、キャラクターの設定画。
_THREE = ("exactly three full-body views in one row, evenly spaced and not overlapping, in this order from left to right: "
          "front view, side view (exact 90-degree profile, face pointing to the left edge of the image), back view (seen from directly behind)")
_STAND = "the same size, on the same ground line, standing upright in a relaxed natural pose with the arms slightly away from the body so that the whole outfit is visible"
_PLAIN = "Shown from head to toe, eye-level camera, no perspective distortion, flat even lighting, plain white background, no text, no labels, no frames."
SHEET3_NAME = "3面図(正面・横・背面)"
SHEET3_EDIT = f"Create a character design sheet of the character of {{img}}. {_KEEP3D} Draw {_THREE}. In every view the character is {_STAND}. {_VIEWS3D} {_PLAIN}"
SHEET3_T2I = f"A character design sheet with {_THREE}. In every view it is the same character, {_STAND}. The face, the hairstyle and every garment, accessory, color and pattern match between the views. {_PLAIN}"
SHEET3_TAG = "character sheet, reference sheet, turnaround, multiple views, same character, front view, from side, profile, from behind, full body, standing, arms at sides, simple background, white background, "
SHEET3_KREA = (SHEET3_NAME + "(ノイズ 0.8〜0.95・服装は文でも書き足す)", SHEET3_T2I + " The same hairstyle, outfit and colors as the input image.")

# Qwen 用の T ポーズ。「T-pose」の一語だけだと腕が下がって A ポーズになるので、ポーズを先頭に置いて、腕の高さ・角度・全体の形を文で決める。
#  元の絵の腕の形を写さないこと、両手の先まで画面に入るように引くことも書く(縦長の絵では、腕を広げる場所が無くて下がりやすい)
_TPOSE_Q = ("a strict T-pose: both arms are raised to shoulder height and stretched straight out to the left and to the right, each arm is perfectly horizontal and makes a 90-degree angle with the torso, "
            "the shoulders, elbows, wrists and fingertips of both arms lie on one straight horizontal line, the elbows are fully straight, the palms face down with the fingers together, "
            "the hands are at the same height as the shoulders and far away from the hips, the legs are straight and slightly apart, the feet point forward, and the whole silhouette forms the capital letter T")
_NOPOSE_Q = "Take only the character design from {img}, not the pose: do not copy the arm position of {img}. Zoom out until both outstretched hands are completely inside the image, with empty white space beyond the fingertips."
QWEN_TPOSE = {
    "3D 用: T ポーズにする": f"Change the pose of the character of {{img}} to {_TPOSE_Q}. {_NOPOSE_Q} Full-body front view, looking straight at the camera with a calm face and closed mouth. {_KEEP3D} Naturally complete any part that is not visible. {_SHOT3D} Both arms are horizontal at shoulder height.",
    "3D 用: 4 面図(T ポーズ)を 1 枚に並べる": f"Create a character turnaround sheet of the character of {{img}} in a T-pose. In every view the character is in {_TPOSE_Q}. {_NOPOSE_Q} {_KEEP3D} Draw exactly four full-body views in one row, evenly spaced with enough room for the outstretched arms, the hands of neighboring views do not touch, in this order from left to right: front view, left side view (exact 90-degree profile, face pointing to the left edge of the image, the arm points straight at the viewer), back view (seen from directly behind), right side view (exact 90-degree profile, face pointing to the right edge of the image, the arm points straight at the viewer). In every view the character is the same size and stands on the same ground line. {_VIEWS3D} Orthographic views, no perspective. Flat even lighting, no cast shadows, plain white background, no text, no labels, no frames.",
}


def _chara3d(img, over=None):
    return [(n, (over or {}).get(n, t).replace("{img}", img)) for n, t in [(SHEET3_NAME, SHEET3_EDIT)] + CHARA3D_SET]


# MOSS の公式の編集 LoRA(Moss-Image-Edit 形式)では、文を読む側に画像が渡らない(画像は、写す側にだけ渡る)。
#  「Picture 1 の人物」と書いても通じないので、LoRA の学習と同じ「Change only … Keep …」の形で書き、髪型・服装は文でも伝える
#  {look}: 元の画像から読み取った髪型・服装の説明が入る所(読み取らないときは空になる)
_MOSS_KEEP = "Keep the same character, face, hairstyle, hair color, clothes, accessories, colors and art style unchanged.{look}"


def _moss_view(what):
    return f"Change only the viewing direction: show the same character {what}. Keep the same pose, size and height in the image. {_MOSS_KEEP} {_SHOT3D}"


def _moss_sheet(views, more):
    return f"Change only the layout: show the same character as a character turnaround sheet with exactly {views}. {_MOSS_KEEP} {more} The hair, every garment, every accessory and every color match between the views. {_PLAIN}"


_FOUR = ("four full-body views in one row, evenly spaced and not overlapping, in this order from left to right: front view, "
         "left side view (exact 90-degree profile, face pointing to the left edge of the image), back view (seen from directly behind), "
         "right side view (exact 90-degree profile, face pointing to the right edge of the image)")
_SAME = "Every view has the same size and the same ground line."
MOSS_CHARA3D_SET = [
    (SHEET3_NAME, _moss_sheet(_THREE[len("exactly "):], f"In every view the character is {_STAND}.")),
    ("3D 用: T ポーズにする", f"Change only the pose: the same character is now {_TPOSE}, full-body front view, looking straight at the camera. {_MOSS_KEEP} {_SHOT3D}"),
    ("3D 用: A ポーズにする", f"Change only the pose: the same character is now {_APOSE}, full-body front view, looking straight at the camera. {_MOSS_KEEP} {_SHOT3D}"),
    ("3D 用: 4 面図を 1 枚に並べる", _moss_sheet(_FOUR, f"{_SAME} In every view the character is {_APOSE}.")),
    ("3D 用: 4 面図(T ポーズ)を 1 枚に並べる", _moss_sheet(_FOUR, f"{_SAME} In every view the character is {_TPOSE}.")),
    ("3D 用: 左側面を作る", _moss_view("only from the left side, a full-body side view in exact 90-degree profile, the face pointing to the left edge of the image")),
    ("3D 用: 背面を作る", _moss_view("only from directly behind, a full-body back view, the face is not visible")),
    ("3D 用: 右側面を作る", _moss_view("only from the right side, a full-body side view in exact 90-degree profile, the face pointing to the right edge of the image")),
    ("3D 用: 顔の 4 面図を 1 枚に並べる", _moss_sheet(_FOUR.replace("full-body views", "views of the head and neck"), "Every view has the same size and the same eye level.").replace("Shown from head to toe, eye-level", "Eye-level")),
    ("3D 用: 眼鏡・持ち物を外す", "Remove only the glasses, the held items and any object that floats around the character. Draw the parts that were hidden behind them naturally. Keep the character, face, hairstyle, clothes, pose, colors and art style unchanged."),
    ("3D 用: 影とつやを消して平らな色にする", "Remove only the shading, the cast shadows and the highlights, and leave flat base colors with clean line art on a plain white background. Keep the character, the shapes, the colors, the pose and the framing unchanged."),
    ("3D の画面をイラストに描き直す", "Change only the rendering style: from a rough 3D render to a clean finished anime illustration with natural line art, soft shading and beautiful eyes. Fix broken fingers, jagged edges and holes. Keep the character, pose, camera angle, composition and colors unchanged."),
]


# Krea2 の画像→画像は、文を読んで描き直す方式(編集の指示ではない)なので、できあがりの絵を文で説明する。ノイズの強さは 0.75〜0.9 にする
KREA_CHARA3D_SET = [
    ("3D 用: T ポーズにする(ノイズ 0.75〜0.9)", f"A full-body front view of an anime character, {_TPOSE}, looking straight at the camera with a calm face, the same hairstyle, clothes and colors as the input image. {_SHOT3D}"),
    ("3D 用: 4 面図を 1 枚に並べる(ノイズ 0.8〜0.95)", f"A character turnaround sheet with exactly four full-body views of the same anime character in one row, from left to right: front view, left side view, back view, right side view. The same size and ground line in every view, {_APOSE}, the same hairstyle, outfit and colors as the input image, with every garment and accessory matching between the views. Orthographic views, flat even lighting, plain white background, no text."),
]


BUILTIN_PRESETS = (
    _set(["SD1.5", "SDXL", "Illustrious", "Anima"], [], TAG_SET)
    + _set(["SD1.5", "SDXL", "Illustrious", "Anima"], ["T2I"], [(SHEET3_NAME, SHEET3_TAG)])
    + _set(["MOSS", "Krea2", "Qwen Image", "MiniMax-H3-Image", "FLUX.2 Klein", "FLUX.3 Klein", "SenseNova-U1.6"], ["T2I"], [(SHEET3_NAME, SHEET3_T2I)])
    + _set(["MOSS", "Krea2", "Qwen Image", "MiniMax-H3-Image"], ["T2I"], NATURAL_SET)
    + _set(["Krea2"], ["I2I"], [SHEET3_KREA] + KREA_CHARA3D_SET + NATURAL_SET)
    + _set(["MOSS"], ["I2I"], MOSS_EDIT_SET + MOSS_CHARA3D_SET, NEG_QUALITY)
    + _set(["Qwen Image"], ["I2I"], QWEN_EDIT_SET + _chara3d("the first image", QWEN_TPOSE))
    + _set(["MiniMax-H3-Image"], ["I2I"], MINIMAX_EDIT_SET + _chara3d("<Picture 1>"))
    + _set(["Wan2.2 14B", "Wan2.2 5B"], ["T2V"], T2V_SET, NEG_WAN)
    + _set(["MiniMax H3"], ["T2V"], T2V_SET)
    + _set(["Wan2.2 14B"], ["I2V"], I2V_SET, NEG_WAN)
    + _set(["Wan2.2 5B"], ["I2V"], I2V_SET[:9] + I2V_SET[10:] + [("ゆっくり寄る", "The camera slowly pushes in, the subject moves slightly.")], NEG_WAN)
    + _set(["MiniMax H3"], ["I2V"], H3_I2V_SET)
    + _set(["MiniMax H3"], ["R2V"], R2V_SET)
    + _set(["FLUX.2 Klein", "FLUX.3 Klein"], ["T2I"], FLUX_T2I_SET)
    + _set(["FLUX.2 Klein"], ["I2I"], FLUX2_EDIT_SET + _chara3d("image 1"))
    + _set(["FLUX.3 Klein"], ["I2I"], FLUX3_EDIT_SET + _chara3d("<ref_image_0>"))
    + _set(["SenseNova-U1.6"], ["T2I"], NATURAL_SET)
    + _set(["SenseNova-U1.6"], ["I2I"], SENSENOVA_EDIT_SET + _chara3d("the image"))
    + _set(["LTX-2.5"], ["T2V"], LTX_T2V_SET)
    + _set(["LTX-2.5"], ["I2V"], LTX_I2V_SET)
    + _set(["Kandinsky 6"], ["T2V"], K6_T2V_SET, K6_NEG)
    + _set(["Kandinsky 6"], ["I2V"], K6_I2V_SET, K6_NEG)
    + _set(["Prism-T8"], ["T2V"], PRISM_T2V_SET, PRISM_NEG)
    + _set(["Prism-T8"], ["I2V"], PRISM_I2V_SET, PRISM_NEG)
    + _set(["Qwen3-TTS"], ["TTS"], TTS_STYLE_SET)
    + _set(["Qwen3-TTS"], ["TTD"], TTS_DESIGN_SET)
    + _set(["Qwen3-TTS"], ["TTC"], TTC_TEXT_SET)
    + [dict(name=n, bases=["Irodori-TTS"], tasks=["TTS"], positive=t, negative="", style=st, lang=lg)
       for lg, items in (("ja", IRODORI_TTS_SET), ("en", IRODORI_TTS_SET_EN)) for n, t, st in items]
    + _set(["Irodori-TTS"], ["TTD"], TTS_DESIGN_SET)
    + _set(["Irodori-TTS"], ["TTC"], TTC_TEXT_SET)
    + _set(["HeartMuLa", "ACE-Step 1.5"], ["T2M"], MUSIC_SET)
    + _set(["ACE-Step 1.5"], ["T2M"], ACE_ONLY_SET)
)


STANDARD_FILES = {
    "MOSS": {
        "unet_name": [("", "moss_image_sft_int8_convrot.safetensors", "標準(軽い)"), ("", "moss_image_sft_bf16.safetensors", "高精度・重い")],
        "clip_name": [("", "qwen3.5_9b_w4a8_gptq.safetensors", "標準(軽い)"), ("", "qwen3.5_9b_int8_convrot.safetensors", ""),
                      ("", "qwen3.5_9b_bf16.safetensors", "高精度・重い")],
        "vae_name": [("", "flux2-vae_small.safetensors", "標準"), ("", "flux2-vae.safetensors", "")],
        "edit_lora_name": [("I2I", "moss_image_edit_lora_rank_64_bf16.safetensors", "公式 rank64(Comfy-Org 配布・まずこれ)"),
                           ("I2I", "armV5-moss-edit-lora.safetensors", "HQ 版 armV5(物の追加に強い)")],
        "turbo_lora_name": [("", "8-steps-dmd-lora.safetensors", "lodestones/MOSS-Image-SFT-8-steps-dmd")],
    },
    "SD1.5": {"ckpt_name": [("", "v1-5-pruned-emaonly.safetensors", "公式")]},
    "SDXL": {"ckpt_name": [("", "sd_xl_base_1.0.safetensors", "公式")]},
    "Illustrious": {"ckpt_name": [("", "Illustrious-XL-v1.0.safetensors", "公式"), ("", "CMAnimaZ2.safetensors", "元のワークフローの値")]},
    "Anima": {
        "unet_name": [("", "anima-base-v1.0.safetensors", "標準"), ("", "anima-aesthetic-v1.1.safetensors", "見栄え重視"),
                      ("", "anima-turbo-v1.1.safetensors", "少ないステップ用")],
        "clip_name": [("", "qwen_3_06b_base.safetensors", "")],
        "vae_name": [("", "qwen_image_vae.safetensors", "")],
    },
    "Krea2": {
        "unet_name": [("", "krea2_turbo_fp8_scaled.safetensors", "公式(Comfy-Org/Krea-2)"), ("", "Krea2cocoamix3.safetensors", "元のワークフローの値")],
        "clip_name": [("", "qwen3vl_4b_fp8_scaled.safetensors", "")],
        "vae_name": [("", "qwen_image_vae.safetensors", "")],
    },
    "Qwen Image": {
        "unet_name": [("T2I", "qwen_image_fp8_e4m3fn.safetensors", "テキスト→画像の標準"), ("T2I", "qwen_image_2512_fp8_e4m3fn.safetensors", "新しい版"),
                      ("I2I", "qwen_image_edit_fp8_e4m3fn.safetensors", "画像→画像(編集)の標準"),
                      ("I2I", "qwen_image_edit_2509_fp8_e4m3fn.safetensors", "編集の新しい版"),
                      ("I2I", "qwen_image_edit_2511_fp8mixed.safetensors", "編集のさらに新しい版")],
        "clip_name": [("", "qwen_2.5_vl_7b_fp8_scaled.safetensors", "")],
        "vae_name": [("", "qwen_image_vae.safetensors", "")],
        "turbo_lora_name": [("T2I", "Qwen-Image-Lightning-8steps-V1.1.safetensors", "lightx2v/Qwen-Image-Lightning"),
                            ("I2I", "Qwen-Image-Edit-Lightning-8steps-V1.0.safetensors", "lightx2v/Qwen-Image-Lightning")],
    },
    "FLUX.2 Klein 4B": {
        "unet_name": [("", "flux-2-klein-4b-fp8.safetensors", "蒸留版(4 ステップ)")],
        "clip_name": [("", "qwen_3_4b.safetensors", "4B 用(9B 用とは別)")],
        "vae_name": [("", "flux2-vae.safetensors", "")],
    },
    "FLUX.2 Klein 4B Base": {
        "unet_name": [("", "flux-2-klein-base-4b-fp8.safetensors", "Base(非蒸留)")],
        "clip_name": [("", "qwen_3_4b.safetensors", "4B 用(9B 用とは別)")],
        "vae_name": [("", "flux2-vae.safetensors", "")],
    },
    "FLUX.2 Klein 9B": {
        "unet_name": [("", "flux-2-klein-9b-fp8.safetensors", "蒸留版(4 ステップ)")],
        "clip_name": [("", "qwen_3_8b_fp8mixed.safetensors", "9B 用(4B 用とは別)")],
        "vae_name": [("", "flux2-vae.safetensors", "")],
    },
    "FLUX.2 Klein 9B Base": {
        "unet_name": [("", "flux-2-klein-base-9b-fp8.safetensors", "Base(非蒸留)")],
        "clip_name": [("", "qwen_3_8b_fp8mixed.safetensors", "9B 用(4B 用とは別)")],
        "vae_name": [("", "flux2-vae.safetensors", "")],
    },
    "FLUX.3 Klein": {
        "unet_name": [("", "flux3-image-klein-base-int8-convrot.safetensors", "標準(テンプレートと同じ)"),
                      ("", "flux3-image-klein-base-bf16.safetensors", "高精度・重い(VRAM 24GB 超向け)")],
        "clip_name": [("", "qwen3vl_4b_int8_convrot.safetensors", "")],
        "vae_name": [("", "flux2-vae.safetensors", "FLUX.2 と同じ VAE")],
    },
    "FLUX.3 Klein Distilled": {
        "unet_name": [("", "flux3-image-klein-int8-convrot.safetensors", "蒸留版(4〜16 ステップ)"),
                      ("", "flux3-image-klein-bf16.safetensors", "高精度・重い(VRAM 24GB 超向け)")],
        "clip_name": [("", "qwen3vl_4b_int8_convrot.safetensors", "")],
        "vae_name": [("", "flux2-vae.safetensors", "FLUX.2 と同じ VAE")],
    },
    "LTX-2.5": {
        "unet_name": [("", "ltx-2.5-22b-distilled-transformer-comfy-int8-convrot.safetensors", "蒸留版(テンプレートと同じ)")],
        "clip_name": [("", "gemma4-12b-with-proj-ltx-2.5-comfy-int8-convrot.safetensors", "")],
        "vae_name": [("", "ltx-2.5-video-vae-bf16.safetensors", "映像用")],
        "audio_vae_name": [("", "ltx-2.5-audio-vae-bf16.safetensors", "音声用(VAE フォルダ)")],
        "latent_upscale_name": [("", "ltx-2.5-latent-spatial-upscaler-x2-bf16-1.0.safetensors", "2 倍に拡大する")],
    },
    "Kandinsky 6": {
        "unet_name": [("", "Kandinsky-6.0-Pro-distill-5s-Diffusers/transformer/diffusion_pytorch_model.safetensors",
                       "Pro distill(標準・10 ステップ)。フォルダごと置く"),
                      ("", "Kandinsky-6.0-Lite-distill-5s-Diffusers/transformer/diffusion_pytorch_model.safetensors",
                       "Lite distill(小さい)")],
        "clip_name": [("", "qwen_2.5_vl_7b.safetensors", "Qwen Image と同じもの(fp8 版でも可)")],
        "clip_name_2": [("", "clip_l.safetensors", "")],
        "vae_name": [("", "hunyuan_video_vae_bf16.safetensors", "")],
    },
    "Prism-T8": {
        "unet_name": [("", "prism_alpha_video_dit_int8_convrot.safetensors", "映像の High-Noise(最初の段階)")],
        "wan_low_unet": [("", "prism_alpha_video_dit_2_int8_convrot.safetensors", "映像の Low-Noise(後の段階)")],
        "prism_audio_unet": [("", "prism_alpha_audio_dit_int8_convrot.safetensors", "音を作るモデル")],
        "prism_bridge_unet": [("", "prism_alpha_dual_tower_bridge_int8_convrot.safetensors", "映像と音声を合わせるモデル")],
        "clip_name": [("", "prism_alpha_text_encoder_int8_convrot.safetensors", "UMT5")],
        "vae_name": [("", "prism_alpha_video_vae_bf16.safetensors", "映像用")],
        "audio_vae_name": [("", "prism_alpha_audio_vae_bf16.safetensors", "音声用(VAE フォルダ)")],
    },
    "Prism-T8 Turbo": {
        "unet_name": [("", "prism_alpha_video_dit_int8_convrot.safetensors", "映像の High-Noise(最初の段階)")],
        "wan_low_unet": [("", "prism_alpha_video_dit_2_int8_convrot.safetensors", "映像の Low-Noise(後の段階)")],
        "prism_audio_unet": [("", "prism_alpha_audio_dit_int8_convrot.safetensors", "音を作るモデル")],
        "prism_bridge_unet": [("", "prism_alpha_dual_tower_bridge_int8_convrot.safetensors", "映像と音声を合わせるモデル")],
        "clip_name": [("", "prism_alpha_text_encoder_int8_convrot.safetensors", "UMT5")],
        "vae_name": [("", "prism_alpha_video_vae_bf16.safetensors", "映像用")],
        "audio_vae_name": [("", "prism_alpha_audio_vae_bf16.safetensors", "音声用(VAE フォルダ)")],
        "turbo_lora_name": [("", "Wan_2_2_I2V_A14B_HIGH_lightx2v_4step_lora_260412_rank_256_fp16.safetensors", "LightX2V 260412(High)")],
        "turbo_lora_low_name": [("", "Wan_2_2_I2V_A14B_LOW_lightx2v_4step_lora_260412_rank_256_fp16.safetensors", "LightX2V 260412(Low)")],
    },
    "MiniMax-H3-Image": {
        "unet_name": [("", "minimax_h3_image_pruned_int8_convrot.safetensors", "標準"), ("", "minimax_h3_image_pruned_bf16.safetensors", "高精度・重い")],
        "clip_name": [("", "qwen3vl_32b_minimax_h3_int8_convrot.safetensors", "")],
        "vae_name": [("", "minimax_h3_image_vae_fp16.safetensors", "")],
        "turbo_lora_name": [("", "minimax_h3_pdmd_2nfe_comfyui.safetensors", "akhaliq/minimax-h3-image-pdmd-2step(2 ステップ・強度 1.0)")],
    },
    "Wan2.2 14B": {
        "wan_high_unet": [("T2V", "wan2.2_t2v_high_noise_14B_fp8_scaled.safetensors", "テキスト→動画"),
                          ("I2V", "wan2.2_i2v_high_noise_14B_fp8_scaled.safetensors", "画像→動画")],
        "wan_low_unet": [("T2V", "wan2.2_t2v_low_noise_14B_fp8_scaled.safetensors", "テキスト→動画"),
                         ("I2V", "wan2.2_i2v_low_noise_14B_fp8_scaled.safetensors", "画像→動画")],
        "clip_name": [("", "umt5_xxl_fp8_e4m3fn_scaled.safetensors", "")],
        "vae_name": [("", "wan_2.1_vae.safetensors", "14B は 2.1 の VAE")],
        "turbo_lora_name": [("T2V", "wan2.2_t2v_lightx2v_4steps_lora_v1.1_high_noise.safetensors", "High 用"),
                            ("I2V", "wan2.2_i2v_lightx2v_4steps_lora_v1_high_noise.safetensors", "High 用")],
        "turbo_lora_low_name": [("T2V", "wan2.2_t2v_lightx2v_4steps_lora_v1.1_low_noise.safetensors", "Low 用"),
                                ("I2V", "wan2.2_i2v_lightx2v_4steps_lora_v1_low_noise.safetensors", "Low 用")],
    },
    "Wan2.2 5B": {
        "unet_name": [("", "wan2.2_ti2v_5B_fp16.safetensors", "")],
        "clip_name": [("", "umt5_xxl_fp8_e4m3fn_scaled.safetensors", "")],
        "vae_name": [("", "wan2.2_vae.safetensors", "5B は 2.2 の VAE")],
        "turbo_lora_name": [("", "Wan2_2_5B_FastWanFullAttn_lora_rank_128_bf16.safetensors", "Kijai/WanVideo_comfy の FastWan")],
    },
    "MiniMax H3": {
        "unet_name": [("T2V", "minimax_h3_fl2va_pruned_fp8_scaled.safetensors", ""), ("I2V", "minimax_h3_fl2va_pruned_fp8_scaled.safetensors", ""),
                      ("R2V", "minimax_h3_ref2va_pruned_fp8_scaled.safetensors", "参照画像→動画用")],
        "clip_name": [("", "qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors", "軽い"), ("", "qwen3vl_32b_minimax_h3_int8_convrot.safetensors", "")],
        "vae_name": [("", "minimax_h3_video_vae_int8_convrot.safetensors", "")],
        "audio_vae_name": [("", "minimax_h3_audio_vae_fp32.safetensors", "")],
        "turbo_lora_name": [("T2V", "minimax_h3_fl2v_turbo_8step_v1.2_768p_comfyui_bf16.safetensors", "配布元のおすすめ(8 ステップ)"),
                            ("T2V", "minimax_h3_fl2v_turbo_8step_v1.0_comfyui_bf16.safetensors", "元のワークフローの版"),
                            ("I2V", "minimax_h3_fl2v_turbo_8step_v1.2_768p_comfyui_bf16.safetensors", "配布元のおすすめ(8 ステップ)"),
                            ("I2V", "minimax_h3_fl2v_turbo_8step_v1.0_comfyui_bf16.safetensors", "元のワークフローの版"),
                            ("R2V", "minimax_h3_ref2v_turbo_8step_v1.1_768p_comfyui_bf16.safetensors", "参照画像→動画用(8 ステップ)")],
    },
    "ACE-Step 1.5": {
        "unet_name": [("", "acestep_v1.5_turbo.safetensors", "標準(Turbo・8 ステップ)"), ("", "acestep_v1.5_base.safetensors", "Base(ステップを増やして使う)"),
                      ("", "acestep_v1.5_xl_turbo_bf16.safetensors", "XL Turbo(大きい・重い)")],
        "clip_name": [("", "qwen_0.6b_ace15.safetensors", "標準")],
        "clip_name_2": [("", "qwen_4b_ace15.safetensors", "標準(テンプレート)"), ("", "qwen_1.7b_ace15.safetensors", "軽い")],
        "vae_name": [("", "ace_1.5_vae.safetensors", "標準")],
    },
    "SenseNova-U1.6": {
        "unet_name": [("", SN_CORE_INT8, "標準(Turbo・自己修正。約 17.6 GB。models/checkpoints に入れる)"),
                      ("", "HF | sensenova/SenseNova-U1.6-8B-MoT", "ダウンロードが必要(約 35 GB)"),
                      ("", SN_LIGHT[2], "軽い版(約 12 GB)。ダウンロードが必要。LoRA・Turbo とは一緒に使えない"),
                      ("", "Local | SenseNova-U1.6-8B-MoT", "手で入れるとき。入れ方は「📋 モデルの選び方・ライセンス」")],
        "clip_name": [("", "qwen3.5_9b_qwen_image_2.1_pe_t2i.int8_convrot.safetensors", "テキスト→画像の PE 用(約 8.8 GB)"),
                      ("", "qwen3.5_9b_qwen_image_2.1_pe_i2i.int8_convrot.safetensors", "画像→画像の PE 用(約 8.8 GB)")],
        "turbo_lora_name": [("", "sensenova_u1.6_8b_mot_8step_lora_bf16.safetensors", "8 ステップ(標準・Core 用)"),
                            ("", "SenseNova-U1.6-8B-MoT-LoRA-8step-v1.0.safetensors", "8 ステップ(追加ノード用)"),
                            ("", "SenseNova-U1.6-8B-MoT-LoRA-4step-v1.0.safetensors", "4 ステップ(ステップ数を 4 に)")],
    },
    "Unlimited-SVG": {
        "clip_name": [("", "unlimited_svg_bf16.safetensors", "標準(models/text_encoders)")],
    },
    "TRELLIS.2": {
        "unet_name": [("", "trellis_2_int8_convrot.safetensors", "標準(テンプレートと同じ)")],
        "vae_name": [("", "trellis_2_shape_vae_bf16.safetensors", "形の VAE")],
        "audio_vae_name": [("", "trellis_2_texture_vae_bf16.safetensors", "色の VAE(VAE フォルダ)")],
        "clip_name": [("", "dino_v3_L_naf_fp32.safetensors", "models/clip_vision")],
        "clip_name_2": [("", "birefnet.safetensors", "models/background_removal")],
    },
}


def standard_files(model_type, task):
    base = TYPE_INFO[model_type]["base"]
    if base not in STANDARD_FILES:
        base = TYPE_INFO[model_type]["family"]
    out = {}
    for key, items in STANDARD_FILES.get(base, {}).items():
        rows = [(name, note) for t, name, note in items if not t or t == task]
        if rows:
            out[key] = rows
    return out


def builtin_presets(model_type, task):
    base = TYPE_INFO[model_type]["base"]
    family = TYPE_INFO[model_type]["family"]
    return [p for p in BUILTIN_PRESETS
            if (base in p["bases"] or family in p["bases"]) and (not p["tasks"] or task in p["tasks"])]

"""参照画像(別の画像に写っている人物・物を絵に出す)。モデルごとに、参照のために学習された仕組みを使う。

・Anima: 参照用の LoRA(third_party/anima_ref)
・Illustrious・SDXL: 画像参照用のファイル(models/ipadapter・models/clip_vision)。追加ノードが無いときは、同梱の物を使う
・Krea2: テキストエンコーダーに画像を読ませる。参照用の LoRA があれば付ける
・MOSS: テキストエンコーダーに画像を読ませる
・Qwen Image: 画像を読んで編集するモデルに切り替えて、新しい絵を描かせる

参照画像は 3 枚まで。ポーズは、OpenPose の画像(黒い背景に骨格を描いた物)で決める。
・Anima: ポーズ用の LoRA。骨格の画像を VAE で読み、モデルの入口に足す
・Illustrious・SDXL: OpenPose の ControlNet(models/controlnet)
・Krea2: ポーズ用の LoRA。骨格の画像を、テキストエンコーダーと参照用の潜在画像の両方で読ませる
・MOSS: ポーズ用の LoRA。骨格の画像を、テキストエンコーダーと参照用の潜在画像の両方で読ませる
・Qwen Image: 骨格の画像を、参照画像と一緒に読ませる
"""
import contextlib
import json
import re
import logging
import os
import threading

import torch

from .i18n import tr

KIND = {"Anima": "anima", "Illustrious": "ipa", "SDXL": "ipa", "Krea2": "krea2", "MOSS": "edit", "Qwen Image": "edit"}
KEYS = ("refer_enable", "refer_image", "refer_use", "refer_subject", "refer_strength", "refer_image_2", "refer_use_2", "refer_subject_2",
        "refer_image_3", "refer_use_3", "refer_subject_3", "refer_pose", "refer_pose_strength", "refer_file", "refer_pose_file", "refer_area", "refer_area_2", "refer_area_3",
        "refer_start", "refer_end", "refer_weight_type", "refer_combine", "refer_scaling", "refer_correction", "refer_ref_size", "refer_guide")
SLOTS = ("", "_2", "_3")
USES = ["抱っこさせる", "手に持たせる", "そばに置く", "身に着けさせる", "このキャラクターを描く", "画風をまねる"]
USE_KEYS = dict(zip(USES, ("hug", "hold", "beside", "wear", "chara", "style")))
SUBJECT_EMPTY = {"hug": "stuffed toy", "hold": "object", "beside": "object", "wear": "outfit", "chara": "", "style": ""}
# プロンプトに足す文。{s} = 参照画像に写っているもの
TAGS = {"hug": "{s}, hugging object, object hug, arms around object", "hold": "{s}, holding, holding object", "beside": "{s}, on side, beside",
        "wear": "{s}", "chara": "{s}", "style": "{s}"}
# 「この画像を描く」の指示(ポーズ・背景はプロンプトに従う)
KEEP = "keeping its appearance, colors and design. Follow the prompt for the pose and background."
TEXT = {"hug": "The character hugs the {s} from {img} with both arms, keeping its shape, colors and material.",
        "hold": "The character holds the {s} from {img} in the hands, keeping its shape, colors and material.",
        "beside": "The {s} from {img} sits right beside the character, keeping its shape, colors and material.",
        "wear": "The character wears the {s} from {img}, keeping its design, colors and material.",
        "chara": "Draw the subject of {img}, " + KEEP, "style": "in the exact art style of {img}"}
OLD_KEEP_CHARA = "Draw the subject of {img}, keeping the face, hair, clothes, colors and design. Follow the prompt for the pose and background."  # 前の版の文(MOSS で取り除く)
OLD_CHARA = "Draw a new picture of the character from {img} in this new scene and pose, keeping the face, hair, eyes and clothes."  # 前の版の文(MOSS で取り除く)
EDIT = {**TEXT,
        "style": "Draw a new picture in the same art style, line work and coloring as {img}."}
# 「何の画像か」が書いてあるとき。プロンプトにその物が出てきても、別の物をもう 1 つ描かせず、参照画像の物として描かせる
NAMED = {"edit": "Draw a completely new picture. The {s} in it is the one from {img}, with the same look, colors and material. Do not copy the pose, framing or background of {img}.",
         "krea2": "Draw the {s} from {img}, " + KEEP}
CHARAS = "Draw a new picture of {list} together in this new scene, keeping each one's face, hair, eyes and clothes."
POSE_TEXT = "Match the body pose of the stick-figure skeleton in {img} exactly. Do not draw the skeleton itself."
# このモデルで選べる使い方(参照用に学習された内容に合わせる)
KIND_USES = {"anima": ("chara", "style"), "ipa": ("chara", "style"), "krea2": tuple(TEXT), "edit": tuple(EDIT)}
FILES = {
    "anima": {"loras": [("anima_ref_adapter_v2_r64.safetensors", 183)], "repo": "ElectronGirl/anima-ref-adapter", "license": "CircleStone Non-Commercial License"},
    "moss": {"loras": [("moss_image_edit_charref_v2.safetensors", 297)], "repo": "pleiades7/moss-image-edit-charref-v2", "license": "MIT"},
    "krea2": {"loras": [("krea2_identity_edit_v1_2_r64.safetensors", 457)], "repo": "conradlocke/krea2-identity-edit", "license": "Krea 2 Community License"},
}
# 選べるファイル: (ファイル, 大きさ MB, 名前, ライセンス)。どれも同じ渡し方で使える。何も選ばないときは、入っている物を上から順に使う
_V2 = "Krea 2 Identity Edit V2 License"
CHOICES = {"krea2": [
    *((f"krea2_identity_edit_v1_2{x}.safetensors", mb, f"Identity Edit v1.2{n}", "Krea 2 Community License") for x, mb, n in (("_r64", 457, "(r64)"), ("_r128", 914, "(r128)"), ("", 1829, ""))),
    *((f"krea2_identity_edit_v2{x}.safetensors", mb, f"Identity Edit v2{n}", _V2) for x, mb, n in (("_r64", 457, "(r64)"), ("_r128", 914, "(r128)"), ("", 1829, ""))),
    *((f"krea2_general_edit_v2{x}.safetensors", mb, f"General Edit v2{n}", _V2) for x, mb, n in (("_r64", 457, "(r64)"), ("_r128", 914, "(r128)"), ("", 1829, "")))]}


def _want(raw, model_type):
    """選んだファイルは、モデルの種類ごとに覚える({種類: ファイル})。別のモデルに切り替えたとき、前のモデル用のファイルを使わないように"""
    try:
        return str((json.loads(raw or "{}") or {}).get(_choice_key(model_type)) or "")
    except (ValueError, AttributeError):
        return ""


def _choice_key(model_type):
    k = _pose_kind(model_type) or ""
    return "sdxl" if k == "ipa" and str(model_type).startswith("SDXL") else k


def _rec(kind, table):
    """おすすめのファイル: (ファイル, 大きさ MB, 名前, ライセンス)"""
    if table is not POSE_FILES and kind in CHOICES:
        return CHOICES[kind]
    i = (table or FILES)[kind]
    return [(n, mb, os.path.splitext(n)[0], i.get("license", "")) for n, mb in i["loras"]]


def _files(kind, table=None, want=""):
    """使うファイル [(名前, MB)]。選んだ物(自分で入れた物も選べる)、無ければ入っているおすすめ、それも無ければ標準の物"""
    L = _rec(kind, table)
    hit = next((c for c in L if c[0] == want), None) or ((want, 0) if want and _find(kind, "loras", want) else None) or next((c for c in L if _find(kind, "loras", c[0])), L[0])
    return [(hit[0], hit[1])]


def _choices(kind, table, want=""):
    """画面で選ぶ一覧: おすすめ(入っていない物も)と、入っているほかのファイル(名前にモデルの名前が入っている物が先)"""
    import folder_paths
    L = _rec(kind, table)
    known, key = {c[0].lower() for c in L}, {"krea2": "krea"}.get(kind, kind)
    mine = sorted((f for f in folder_paths.get_filename_list("loras") if os.path.basename(f).lower() not in known), key=lambda f: (key not in f.lower(), f.lower()))
    return {"now": _files(kind, table, want)[0][0], "choices": [{"file": f, "mb": mb, "name": nm, "have": bool(_find(kind, "loras", f)), "rec": True} for f, mb, nm, _ in L] + [{"file": f, "mb": 0, "name": f, "have": True, "rec": False} for f in mine]}


# (Hugging Face の場所, その中のファイル, 入れるフォルダ, 入れるときの名前, 大きさ MB)
EYES = {"bigg": ("h94/IP-Adapter", "sdxl_models/image_encoder/model.safetensors", "clip_vision", "CLIP-ViT-bigG-14-laion2B-39B-b160k.safetensors", 3690),
        "vit-h": ("h94/IP-Adapter", "models/image_encoder/model.safetensors", "clip_vision", "CLIP-ViT-H-14-laion2B-s32B-b79K.safetensors", 2530)}
IPA_GET = {"Illustrious": (("subby2006/noob-ipa", "noobIPAMARK1_mark1.safetensors", "ipadapter", "noobIPAMARK1_mark1.safetensors", 1410), "bigg"),
           "SDXL": (("h94/IP-Adapter", "sdxl_models/ip-adapter-plus_sdxl_vit-h.safetensors", "ipadapter", "ip-adapter-plus_sdxl_vit-h.safetensors", 848), "vit-h")}
# ポーズ(OpenPose)に使うファイル
POSE_FILES = {
    "anima": {"loras": [("anima_pose_preview2.safetensors", 72)], "repo": "Claquasse/Anima-Control-Pose", "license": "CircleStone Non-Commercial License"},
    "krea2": {"loras": [("krea2_turbo_openpose_controlnet.safetensors", 218)], "repo": "thedeoxen/Krea-2-pose-controlnet", "license": "Apache-2.0"},
    "moss": {"loras": [("moss_image_sft_pose_control_lora.safetensors", 290)], "repo": "thedeoxen/MOSS-Image-pose-controlnet", "license": "Apache-2.0"},
}
# SDXL 系の OpenPose の ControlNet を、名前で探す順(アニメ系のモデル用に学習した物が先)
POSE_NETS = (("noob", "pose"), ("illustrious", "pose"), ("openpose_s6000",), ("openpose_pre",), ("windsingai", "pose"), ("xinsir", "pose"), ("sdxl", "pose"), ("xl", "pose"), ("sdxl", "union"), ("xl", "union"))
IPA_NODES = ("IPAdapterModelLoader", "IPAdapterAdvanced", "CLIPVisionLoader")
# (画像参照用のファイル, 組になる画像エンコーダー)
IPA_PAIRS = (("noobipamark1", "bigg"), ("ip_adapter_noobtest", "vit-h"), ("noob_ipa", "vit-h"), ("ip-adapter-plus_sdxl_vit-h", "vit-h"), ("ip-adapter_sdxl_vit-h", "vit-h"))
_job = {"active": False, "error": ""}


def kind_of(model_type):
    mt = str(model_type or "")
    return next((k for b, k in KIND.items() if mt == b or mt.startswith(b + " ")), None)


def _pose_kind(model_type):
    return "moss" if str(model_type).startswith("MOSS") else kind_of(model_type)


def refer_supported(model_type, task):
    k = kind_of(model_type)
    return bool(k) and (task == "T2I" or (task == "I2I" and k != "edit"))


def _img(model_type, i=0):
    """i 枚目の画像の、文の中での呼び方"""
    return f"the {('first', 'second', 'third', 'fourth')[i]} image" if str(model_type).startswith("Qwen") else f"Picture {i + 1}"


SIDES = {1: ("",), 2: ("the left half of ", "the right half of "), 3: ("the left third of ", "the middle third of ", "the right third of "),
         4: ("the first panel from the left of ", "the second panel from the left of ", "the third panel from the left of ", "the rightmost panel of ")}


def _places(model_type, n, pose):
    """参照画像 n 枚とポーズの画像の、渡し方と呼び方: (まとめる組, 参照画像の呼び方, ポーズの画像の呼び方)"""
    if str(model_type).startswith("MOSS"):  # 骨格は、専用の LoRA へ別に渡す(参照画像の番号は変わらない)
        return [], [_img(model_type, i) for i in range(n)], ""
    if kind_of(model_type) != "edit":
        first = 1 if pose and kind_of(model_type) == "krea2" else 0
        return [], [_img(model_type, first + i) for i in range(n)], _img(model_type, 0)
    from .specs import max_images
    m, ids = max_images(model_type, "I2I"), list(range(n + bool(pose)))
    groups = [[i] for i in ids] if len(ids) <= m else [ids[:-1], ids[-1:]] if pose and m > 1 else [ids[:len(ids) - m + 1], *([i] for i in ids[len(ids) - m + 1:])]
    names = [SIDES[len(g)][j] + _img(model_type, k) for k, g in enumerate(groups) for j in range(len(g))]
    return groups, names[:n], names[-1] if pose else ""


def _named(model_type):
    """「何の画像か」が書いてあるときに使う文。Qwen Image は今の文のまま"""
    return "" if str(model_type).startswith("Qwen") else NAMED.get(kind_of(model_type), "")


def _texts(table, refs, names, named=""):
    """使い方ごとの文。描くキャラクターが 2 人以上のときは、1 つの文にまとめる"""
    who = [(r["subject"] if named else "") or "character" for r in refs if r["use"] == "chara"]
    many = [f"the {s} from {n}" for s, n in zip(who, (n for r, n in zip(refs, names) if r["use"] == "chara"))]
    out = [(named if named and r["use"] == "chara" and r["subject"] else table[r["use"]]).replace("{img}", n).replace("{s}", r["subject"] or SUBJECT_EMPTY[r["use"]] or "object")
           for r, n in zip(refs, names) if r["use"] != "chara" or len(who) < 2]
    return ([CHARAS.replace("{list}", " and ".join(many))] if len(who) > 1 else []) + out


# MOSS: 編集の指示の文は足さない。プロンプトの中のその物に、どの画像の物かだけを付ける。書いていないときだけ、短い語句を後ろに足す
MOSS_ADD = {"hug": "hugging the {s} from {img}", "hold": "holding the {s} from {img}", "beside": "the {s} from {img} beside", "wear": "wearing the {s} from {img}",
            "chara": "the {s} from {img} with the same appearance, colors and design", "style": "in the art style of {img}"}


# 生成時に自動で足すのは、この最低限の指定だけ(詳しい文は「プロンプトに追加」で入れる)
AUTO = {**MOSS_ADD, "chara": "the {s} from {img}"}


def auto_text(text, refs, names):
    """画像の呼び名(Picture 1 など)が文にないときだけ足す。「指定なし」は、どんなときも足さない"""
    add = [AUTO[r["use"]].replace("{img}", n).replace("{s}", r["subject"] or SUBJECT_EMPTY[r["use"]] or "subject")
           for r, n in zip(refs, names) if not r.get("none") and not re.search(re.escape(n) + r"(?!\d)", text, re.I)]
    return ", ".join(x for x in (text.strip().rstrip(","), *add) if x) if add else text


def _moss_clean(text):
    """前の版で自動で入った、編集の指示の文(MOSS では使わない)を取り除く"""
    for t in {NAMED["edit"], CHARAS, OLD_CHARA, OLD_KEEP_CHARA, *EDIT.values()}:
        rx = re.escape(t).replace(re.escape("{s}"), r"[^\n]{1,120}?").replace(re.escape("{img}"), r"(?:Picture|Image) \d+(?:(?:, | and )(?:Picture|Image) \d+)*").replace(re.escape("{list}"), r"[^\n]{1,300}?")
        text = re.sub(rx, "", text)
    text = re.sub(re.escape(POSE_TEXT).replace(re.escape("{img}"), r"(?:the [\w ]{3,40} of )?Picture \d+"), "", text)
    for side in SIDES.values():  # 前の版の「左半分」などの呼び方
        for i, n in enumerate(side):
            text = re.sub(re.escape(n) + r"Picture \d+", f"Picture {i + 1}", text) if n else text
    text = re.sub(r"[ ,]+(?=\n|$)", "", text)
    return re.sub(r"[ \t]+\n", "\n", re.sub(r"[ \t]{2,}", " ", text)).strip()


def moss_text(refs, names, text):
    more = []
    for r, n in zip(refs, names):
        s = str(r.get("subject") or "").strip()
        hit = re.search(r"(?<!\w)" + re.escape(s) + r"(?!\w)", text, re.I) if s else None
        if hit:
            if not text[hit.end():].lstrip().startswith("from " + n):
                text = f"{text[:hit.end()]} from {n}{text[hit.end():]}"
        else:
            more.append(MOSS_ADD[r["use"]].replace("{img}", n).replace("{s}", s or SUBJECT_EMPTY[r["use"]] or "object"))
    return ", ".join([x for x in (text.strip().rstrip(","), *more) if x])


def _on(v):
    return bool(v) and v != "(none)"


def _area(v):
    m = re.search(r"\d+", str(v or ""))
    return int(m[0]) if m else 0


def _boxes(inputs, refs):
    # 「使う範囲」で選んだ枠の形と位置
    if not any(r["area"] for r in refs):
        return []
    from .layout import parse_boxes
    boxes = parse_boxes(inputs.get("layout_boxes") or "")
    for r in refs:
        if r["area"] > len(boxes):
            raise ValueError(tr("参照画像の使う範囲に選んだ枠{n}がありません。", n=r["area"]))
    return boxes


def _refs(inputs):
    """入れた参照画像(前から順に): 画像・使い方・何の画像か。メインの画像は画像全体に、枠の画像はその枠だけに使う"""
    refs = []
    if inputs.get("refer_enable"):
        strength = _num(inputs, "refer_strength", 0.8, 2.0)
        refs = [{"image": inputs[f"refer_image{s}"], "use": USE_KEYS.get(inputs.get(f"refer_use{s}"), "chara"), "subject": str(inputs.get(f"refer_subject{s}") or "").strip(), "area": 0, "strength": strength, "none": inputs.get(f"refer_use{s}") == "指定なし"}
                for s in SLOTS if _on(inputs.get(f"refer_image{s}"))]
    if inputs.get("regional_enable"):
        from .layout import parse_boxes
        for i, b in enumerate(parse_boxes(inputs.get("layout_boxes") or "")):
            r = b.get("ref")
            if r and _on(r.get("image")):
                refs.append({"image": r["image"], "use": USE_KEYS.get(r.get("use"), "chara"), "subject": str(r.get("subject") or "").strip(), "area": i + 1, "strength": _num(r, "strength", 0.8, 2.0), "none": r.get("use") == "指定なし"})
    return [r for r in refs if r["strength"] > 0]


def _num(inputs, key, d, hi=1.0):
    try:
        return max(0.0, min(hi, float(inputs.get(key, d))))
    except (TypeError, ValueError):
        return d


def pose_net(want=""):
    """使う OpenPose の ControlNet(SDXL 系)。選んだ物、無ければ入っている物から名前で探す"""
    import folder_paths
    if want and want in folder_paths.get_filename_list("controlnet"):
        return want
    L = [(f, os.path.basename(f).lower().replace("-", "_")) for f in folder_paths.get_filename_list("controlnet")]
    L = [(f, b) for f, b in L if not any(x in b for x in ("sd15", "v11", "sd21", "flux", "krea", "qwen", "zimage", "lllite", "tile", "canny", "depth"))]
    return next((f for want in POSE_NETS for f, b in L if all(w in b for w in want)), None)


def templates(model_type):
    """画面に見せる文と、実際に送る文を同じ物にするための、書き方の一覧(使い方 → 文)"""
    k = kind_of(model_type)
    moss = str(model_type).startswith("MOSS")
    t = TAGS if k in ("anima", "ipa") else TEXT if k == "krea2" else MOSS_ADD if moss else EDIT
    return {n: {"inline": moss, "add": t[u], "named": _named(model_type) if u == "chara" and not moss else "", "empty": SUBJECT_EMPTY[u] or ("subject" if moss else ""), "at": {f"{c}{'P' if q else ''}": _places(model_type, c, q)[1:] for c in range(4) for q in (False, True)}, "many": CHARAS if k == "edit" and not moss else "", "pose": POSE_TEXT if k == "edit" and not moss else ""} for n, u in USE_KEYS.items() if u in KIND_USES[k]}


def _find(kind, folder, want):
    import folder_paths
    return next((f for f in folder_paths.get_filename_list(folder) if want and want in (f, f.replace("\\", "/"))), None) or next((f for f in folder_paths.get_filename_list(folder) if os.path.basename(f).lower() == want.lower()), None)


def _ipa_node(name):
    """画像参照用のノード。追加ノードが入っていればそれを、無ければ同梱の物を使う"""
    from .panel import find_node
    if all(find_node(n) for n in IPA_NODES):
        return find_node(name)
    from ..third_party.ipadapter_plus import NODE_CLASS_MAPPINGS
    return NODE_CLASS_MAPPINGS.get(name) or find_node(name)


def _eye_key(enc):
    return ("bigg", "vision_g") if enc == "bigg" else ("vit-h", "vit_h", "vith")


def _has_eye(enc):
    import folder_paths
    return next((f for f in folder_paths.get_filename_list("clip_vision") if any(x in os.path.basename(f).lower() for x in _eye_key(enc))), None)


def _own(folder, good=None):
    """選ぶ一覧: 入っているファイル全部(と、入っていなければおすすめの 1 つ)"""
    import folder_paths
    try:
        L = list(folder_paths.get_filename_list(folder))
    except Exception:  # noqa: BLE001
        L = []
    is_good = lambda f: bool(good) and os.path.basename(f).lower() == good[0].lower()  # noqa: E731
    out = [{"file": f, "mb": 0, "name": f, "have": True, "rec": is_good(f)} for f in sorted(L, key=lambda f: (not is_good(f), f.lower()))]
    return out if not good or any(o["rec"] for o in out) else [{"file": good[0], "mb": good[1], "name": good[0], "have": False, "rec": True}, *out]


def _eye_of(name):
    """画像参照用のファイルの中身の大きさから、組になる画像エンコーダーを見分ける"""
    import folder_paths
    try:
        from safetensors import safe_open
        with safe_open(folder_paths.get_full_path_or_raise("ipadapter", name), framework="pt") as f:
            for k in f.keys():
                if k.endswith(("image_proj.proj_in.weight", "image_proj.proj.weight")):
                    n = f.get_slice(k).get_shape()[1]
                    return "bigg" if n == (1664 if "proj_in" in k else 1280) else "vit-h"
    except Exception:  # noqa: BLE001
        pass
    return "vit-h"


def ipa_files(model_type="", any_eye=False, want=""):
    """入っている画像参照用のファイルと、正しい組の画像エンコーダー(SDXL は、SDXL 用の物を先に使う)。any_eye: 画像エンコーダーが無くても、(ファイル, 要る種類)を返す"""
    import folder_paths
    _ipa_node(IPA_NODES[0])  # models/ipadapter を使えるようにする
    try:
        files, vis = folder_paths.get_filename_list("ipadapter"), folder_paths.get_filename_list("clip_vision")
    except Exception:  # noqa: BLE001
        return None
    norm = lambda f: os.path.basename(f).lower()  # noqa: E731
    mine = next((f for f in files if want and want in (f, os.path.basename(f))), None)
    if mine:
        enc = next((e for w, e in IPA_PAIRS if w in norm(mine)), None) or _eye_of(mine)
        eye = next((f for f in vis if any(x in norm(f) for x in _eye_key(enc))), None)
        return (mine, enc) if any_eye else (mine, eye) if eye else None
    for want, enc in sorted(IPA_PAIRS, key=lambda p: "_sdxl" not in p[0]) if str(model_type).startswith("SDXL") else IPA_PAIRS:
        hit = next((f for f in files if want in norm(f)), None)
        if not hit:
            continue
        if any_eye:
            return hit, enc
        eye = next((f for f in vis if any(x in norm(f) for x in _eye_key(enc))), None)
        if eye:
            return hit, eye
    return None


def status(model_type, want="", pwant=""):
    """必要なファイルが入っているか(画面の案内に使う)"""
    want, pwant = _want(want, model_type), _want(pwant, model_type)
    k = kind_of(model_type)
    out = {"kind": k, "key": _choice_key(model_type), "ready": True, "missing": [], "active": _job["active"], "error": _job["error"]}
    fk = "moss" if str(model_type).startswith("MOSS") else k
    if fk in FILES:
        i = FILES[fk]
        out["missing"] = [{"file": n, "dir": "models/loras", "mb": mb} for n, mb in _files(fk, FILES, want) if not _find(k, "loras", n)]
        out["optional"] = bool(i.get("optional"))
        out.update(repo=i.get("repo", ""), page=i.get("page") or f"https://huggingface.co/{i['repo']}", license=i.get("license", ""), fetch=bool(i.get("repo")))
        out.update(_choices(fk, FILES, want))
        out["license"] = next((c[3] for c in _rec(fk, FILES) if c[0] == out["now"]), "")
    elif k == "ipa":
        out["missing"] = [{"file": save, "dir": f"models/{folder}", "mb": mb, "repo": repo} for repo, _, folder, save, mb in _wants(k, FILES, model_type, want)]
        out["fetch"] = True
        now = ipa_files(model_type, any_eye=True, want=want)
        good = IPA_GET["SDXL" if str(model_type).startswith("SDXL") else "Illustrious"][0]
        out.update(now=now[0] if now else good[3], choices=_own("ipadapter", (good[3], good[4])))
    elif k == "edit" and not str(model_type).startswith("MOSS") and not _edit_file(model_type):
        out["missing"] = [{"file": "Qwen-Image-Edit", "dir": "models/diffusion_models"}]
        out["page"] = "https://huggingface.co/Comfy-Org/Qwen-Image-Edit_ComfyUI/tree/main/split_files/diffusion_models"
    out["ready"] = not out["missing"]
    out["pose"] = pose = {"ready": True, "missing": []}
    if _pose_kind(model_type) in POSE_FILES:
        i = POSE_FILES[_pose_kind(model_type)]
        pose["missing"] = [{"file": n, "dir": "models/loras", "mb": mb} for n, mb in _files(_pose_kind(model_type), POSE_FILES, pwant) if not _find(k, "loras", n)]
        pose.update(_choices(_pose_kind(model_type), POSE_FILES, pwant))
        pose.update(repo=i["repo"], page=f"https://huggingface.co/{i['repo']}", license=i["license"], fetch=True)
    elif k == "ipa":
        now = pose_net(pwant)
        pose["missing"] = [] if now else [{"file": "controlnet-openpose-sdxl-1.0.safetensors", "dir": "models/controlnet"}]
        pose.update(now=now or "", choices=_own("controlnet"))
        pose.update(page="https://huggingface.co/xinsir/controlnet-openpose-sdxl-1.0", license="Apache-2.0")
    elif k == "edit":
        pose["missing"] = [] if out["ready"] else out["missing"]
        pose["page"] = out.get("page", "")
    pose["ready"] = not pose["missing"]
    return out


def _wants(kind, table, model_type="", want=""):
    """まだ入っていないファイル: (Hugging Face の場所, その中のファイル, 入れるフォルダ, 入れるときの名前, 大きさ MB)"""
    if kind == "ipa":
        if ipa_files(model_type, want=want):
            return []
        have = ipa_files(model_type, any_eye=True, want=want)
        file, enc = IPA_GET["SDXL" if str(model_type).startswith("SDXL") else "Illustrious"]
        enc = have[1] if have else enc
        return [*([] if have else [file]), *([] if _has_eye(enc) else [EYES[enc]])]
    i = table[kind]
    return [(i.get("repo", ""), n, "loras", n, mb) for n, mb in _files(kind, table, want) if not _find(kind, "loras", n)]


def _fetch_job(kind, table, model_type="", want=""):
    import folder_paths

    from . import hf_fetch
    try:
        for repo, name, folder, save, mb in _wants(kind, table, model_type, want):
            dest = folder_paths.get_folder_paths(folder)[0]
            try:
                files = [(f, s) for f, s in hf_fetch._files_of(tr("参照画像"), repo) if f == name]
            except ValueError:  # 一覧が取れないとき(混んでいるなど)も、落とすファイルは決まっているので、そのまま落としにいく
                files = [(name, int(mb * 1024 * 1024))]
            if not files:
                raise ValueError(tr("{repo} に必要なファイルが見つかりません。", repo=repo))
            hf_fetch._space(tr("参照画像"), repo, dest, sum(s for _, s in files))
            hf_fetch._download(tr("参照画像"), repo, files, dest, where=f"models/{folder}", local_dir=dest)
            if name != save:
                os.replace(os.path.join(dest, name), os.path.join(dest, save))
                try:
                    os.removedirs(os.path.dirname(os.path.join(dest, name)))
                except OSError:
                    pass
        _job.update(active=False, error="")
    except BaseException as e:  # noqa: BLE001
        _job.update(active=False, error=str(e))


def fetch(model_type, pose=False, want="", pwant=""):
    """「ダウンロードする」を押して確認したときだけ呼ばれる"""
    k = kind_of(model_type)
    table, k = (POSE_FILES, _pose_kind(model_type)) if pose else (FILES, "moss" if str(model_type).startswith("MOSS") else k)
    if k != "ipa" and not table.get(k, {}).get("repo") or (k == "ipa" and pose):
        raise ValueError(tr("このモデルの参照用のファイルは、配布元のページから手で入れてください。"))
    if not _job["active"]:
        _job.update(active=True, error="")
        threading.Thread(target=_fetch_job, args=(k, table, model_type, _want(pwant if pose else want, model_type)), daemon=True).start()
    return status(model_type, want, pwant)


def draw_prompt(inputs, text):
    """全体の参照画像の、最低限の指定を足す。タグで書くモデル(Anima・SDXL 系)には足さない"""
    mt = inputs.get("model_type")
    if kind_of(mt) not in ("krea2", "edit"):
        return text
    c = build_config(inputs, mt, inputs.get("task"))
    if not c:
        return text
    names = _places(mt, len(c["refs"]), bool(c["pose"]))[1]
    keep = [(r, n) for r, n in zip(c["refs"], names) if not r["area"]]
    return auto_text(text, [r for r, _ in keep], [n for _, n in keep])


def build_config(inputs, model_type, task, exists=None):
    if not refer_supported(model_type, task):
        return None
    refs = _refs(inputs)
    if kind_of(model_type) not in ("anima", "ipa", "krea2") and not str(model_type).startswith("MOSS"):
        refs = [r for r in refs if not r["area"]]
    strength = max((r["strength"] for r in refs), default=0.8)
    pose = None
    if inputs.get("refer_enable") and _on(inputs.get("refer_pose")) and _num(inputs, "refer_pose_strength", 1.0, 2.0) > 0:
        pose = {"image": inputs["refer_pose"], "strength": _num(inputs, "refer_pose_strength", 1.0, 2.0)}
    if not refs and not pose:
        return None
    k = kind_of(model_type)
    boxes = _boxes(inputs, refs)
    from .regional import adv_supported
    by_region = k == "ipa" and adv_supported(model_type, task)  # Illustrious・SDXL: 枠の参照画像は、その枠を描くときだけ使う
    if (k != "ipa" or by_region) and boxes:
        if not inputs.get("regional_enable"):
            raise ValueError(tr("このモデルで参照画像を枠だけに使うには、範囲別指定をオンにしてください。"))
        written = [i for i, b in enumerate(boxes) if b["desc"]]
        for r in refs:
            if r["area"] and r["area"] - 1 not in written:
                raise ValueError(tr("参照画像の使う範囲に選んだ枠{n}に、描きたいものを書いてください。", n=r["area"]))
    # 画面の「詳しい設定」
    opt = {"start": _num(inputs, "refer_start", 25, 100) / 100.0, "end": _num(inputs, "refer_end", 100, 100) / 100.0,
           "weight_type": inputs.get("refer_weight_type") or "おすすめ", "combine": inputs.get("refer_combine") or "おすすめ",
           "scaling": inputs.get("refer_scaling") or "V only", "correction": inputs.get("refer_correction") or "apg",
           "ref_size": max(0.25, _num(inputs, "refer_ref_size", 1.0, 4.0)), "guide": _num(inputs, "refer_guide", MOSS_GUIDE, 5.0)}
    return {"opt": opt, "common": bool(inputs.get("regional_common", False)), "boxes": boxes, "by_region": by_region, "kind": k, "refs": refs, "pose": pose, "strength": strength, "base": str(model_type), "cfg": _num(inputs, "cfg", 4.0, 100.0),
            "size": [int(inputs.get("width") or 1024), int(inputs.get("height") or 1024)], "clip": k == "krea2" or k == "ipa", "file": _want(inputs.get("refer_file"), model_type), "pose_file": _want(inputs.get("refer_pose_file"), model_type), "text": str(inputs.get("positive") or ""), "neg": str(inputs.get("negative") or "")}


def _pick(folder, *want, no=()):
    import folder_paths
    for f in folder_paths.get_filename_list(folder):
        b = os.path.basename(f).lower().replace("-", "_")
        if all(w in b for w in want) and not any(n in b for n in no):
            return f
    return None


def _edit_file(model_type):
    """画像を読んで描くのに必要なファイル(編集用のモデル)"""
    return _pick("diffusion_models", "qwen", "image", "edit", no=("vae", "lora"))


def as_edit(inputs):
    """Qwen Image の画像生成で参照画像を使うとき: 画像を読んで編集するモデルの入力に置き換える"""
    from .specs import RESIZE_FILL, SIZE_MODE_KEEP
    mt = inputs["model_type"]
    c = build_config(inputs, mt, inputs.get("task"))
    refs, pose = c["refs"], c["pose"]
    files = [r["image"] for r in refs] + ([pose["image"]] if pose else [])
    groups, names = _places(mt, len(refs), bool(pose))[:2]
    images = [files[g[0]] if len(g) == 1 else _joined([files[i] for i in g]) for g in groups]
    out = dict(inputs, task="I2I", **{f"image{'' if i == 0 else f'_{i + 1}'}": images[i] if i < len(images) else "(none)" for i in range(4)}, denoise=1.0, auto_image_size=False, size_mode=SIZE_MODE_KEEP, resize_mode=RESIZE_FILL)
    out["positive"] = auto_text(str(inputs.get("positive") or ""), refs, names)
    unet = _edit_file(mt)
    if not unet:
        raise ValueError(tr("参照画像を使うには、画像を編集できるモデル({name})が必要です。models/diffusion_models に入れてください。", name="Qwen-Image-Edit"))
    out["unet_name"] = unet
    if mt.endswith("Turbo"):
        lora = _pick("loras", "qwen", "edit", "lightning", "8step")
        if lora:
            out["turbo_lora_name"] = lora
    return out


def moss_see(inputs, cfg):
    """MOSS の参照画像: 画像を編集するやり方は使わない。文を読む側(テキストエンコーダー)に「Picture 1」として画像を見せ、絵はふつうの画像生成で描く。
    ポーズ(骨格)の画像は、参照画像と貼り合わせず、ポーズ用の LoRA へ別に渡す"""
    cfg = json.loads(cfg) if isinstance(cfg, str) else cfg
    if not cfg or not str(cfg["base"]).startswith("MOSS"):
        return None, inputs
    whole = [r for r in cfg["refs"] if not r.get("area")]
    text = _moss_clean(str(inputs.get("positive") or ""))  # プロンプトには何も足さない
    return {**cfg, "kind": "moss_see", "clip": True}, dict(inputs, positive=text)


# MOSS は、参照画像を見る学習をしていないモデル。キャラクター参照用の LoRA(配布元: pleiades7/moss-image-edit-charref-v2)を付けて、はじめて参照できる。
# 使い方は配布元のとおり: 参照画像は白い正方形 448px に収め、出力の「下」に並べた位置で渡す。ネガティブにも同じ画像を渡し、参照なしの計算との差を強める(参照の強さ)
MOSS_REF_PX, MOSS_GUIDE = 448, 1.5
MOSS_GAIN = 2.0  # 参照の強さの倍率。画面の 1 が、内部の 2 になる


MOSS_BONES, MOSS_REFS = "index_timestep_zero_isolated", "cca_refs_isolated"


def _moss_layout(model, rows):
    """参照画像の位置を、出力の 1 画面ぶん下へ移す。骨格は、出力と同じ位置のまま(参照画像は、いつも 448×448 = 28×28 で渡す)"""
    import comfy.ldm.flux.math as fm
    dit = model.get_model_object("diffusion_model")
    original = type(dit).rope.__get__(dit)

    def rope(h, w, text_len, device, transformer_options={}, ref_shapes=(), f_offset=0):
        pe = original(h, w, text_len, device, transformer_options, ref_shapes, f_offset)
        at = h * w + text_len
        for i, (rh, rw) in enumerate(ref_shapes):
            n, down = rh * rw, h or rows
            if (rh, rw) != (MOSS_REF_PX // 16,) * 2:
                return pe
            ids = torch.zeros(1, n, 4, device=device, dtype=torch.float32)
            ids[0, :, 0] = i + 1
            ids[0, :, 2] = (torch.arange(rh, device=device, dtype=torch.float32) - (rh - 1) / 2 + down).repeat_interleave(rw)
            ids[0, :, 3] = (torch.arange(rw, device=device, dtype=torch.float32) - (rw - 1) / 2).repeat(rh)
            pe[:, at:at + n] = torch.cat([fm.rope(ids[..., k], d, 10000) for k, d in enumerate(dit.rope_axes_dim)], dim=-3).unsqueeze(2).to(pe.dtype)
            at += n
        return pe
    model.add_object_patch("diffusion_model.rope", rope)


def _moss_guide(model, scale):
    """参照の強さ: 参照画像のあるネガティブと、無いネガティブの差を足す(配布元の reference guidance と同じ式)"""
    import comfy.conds
    import comfy.samplers

    def run(args):
        plain = []
        for c in args.get("uncond") or []:
            if c.get("cca_plain") is None:
                return args["denoised"]
            m = {k: v for k, v in c["model_conds"].items() if k not in ("ref_kv", "ref_latents", "ref_latents_method", "context_attention_bias")}
            plain.append({**c, "model_conds": {**m, "c_crossattn": comfy.conds.CONDRegular(c["cca_plain"].to(args["input"].device))}})
        if not plain or args.get("uncond_denoised") is None or args.get("cond_scale") == 1.0:
            return args["denoised"]
        no = comfy.samplers.calc_cond_batch(args["model"], [plain], args["input"], args["sigma"], args["model_options"])[0]
        return args["denoised"] + scale * (args["uncond_denoised"] - no)
    model.set_model_sampler_post_cfg_function(run)


def _moss_look(model, tokens, boost):
    """参照画像を見る強さ: 注意の計算で、参照画像の側へ log(boost) を足す(参照画像の印象を boost 倍の重みで見るのと同じ)。骨格の画像には効かせない"""
    import math
    dit = model.get_model_object("diffusion_model")

    def wrap(block):
        run = type(block).forward.__get__(block)

        def forward(x, mod, pe, transformer_options={}, ref=None, ref_kv=None, kv_out=None, mask=None):
            if ref_kv is not None and ref_kv.shape[2] in range((MOSS_REF_PX // 16) ** 2, tokens + 1, (MOSS_REF_PX // 16) ** 2):
                m = torch.zeros(1, 1, 1, x.shape[1] + tokens, device=x.device, dtype=x.dtype)
                m[..., x.shape[1]:] = math.log(boost)
                mask = m if mask is None else mask + m
            return run(x, mod, pe, transformer_options, ref, ref_kv, kv_out, mask)
        return forward
    for i, block in enumerate(dit.layers):
        model.add_object_patch(f"diffusion_model.layers.{i}.forward", wrap(block))


def _on_white(px):
    """参照する物だけを白い背景に置く(配布元の指定)。背景を消すモデルが入っていないときは、そのまま使う"""
    import folder_paths
    try:
        if not folder_paths.get_filename_list("background_removal"):
            return px
        from .videoedit import bg_model
        a = bg_model().encode_image(px).float().cpu()
        a = torch.nn.functional.interpolate(a.reshape(1, 1, *a.shape[-2:]), size=px.shape[1:3], mode="bilinear")[0, 0].clamp(0, 1)
        ys, xs = torch.where(a > 0.5)
        if len(ys) < a.numel() * 0.01:
            return px
        px = px * a[None, ..., None] + (1 - a[None, ..., None])
        m = round(max(px.shape[1:3]) * 0.03)
        return px[:, max(0, int(ys.min()) - m):int(ys.max()) + m + 1, max(0, int(xs.min()) - m):int(xs.max()) + m + 1]
    except Exception:  # noqa: BLE001
        return px


def _moss_see(model, clip, vae, refs, strength, c, pose=None):
    """参照画像と骨格を、それぞれの LoRA の配布元の渡し方(ai-toolkit 形式: 文を読む側と、参照用の潜在画像の両方)で渡す。
    骨格は、構図と姿勢が決まる前半の手順だけに見せる(最後まで見せると、骨格の線がそのまま絵に描かれる)"""
    import math

    import comfy.sd
    import comfy.utils
    import folder_paths
    import node_helpers

    def lora(table, weight):
        name = _need("moss", table, c.get("pose_file" if table is POSE_FILES else "file", ""))
        got = _simple_lora(model, comfy.utils.load_torch_file(folder_paths.get_full_path_or_raise("loras", name), safe_load=True), weight)
        if not got:
            raise ValueError(tr("{name} は、このモデルで使えるファイルではありません。", name=name))
        return got

    def small(px, n):
        k = min(1.0, math.sqrt(n * n / (px.shape[1] * px.shape[2])))
        return comfy.utils.common_upscale(px.movedim(-1, 1), max(1, round(px.shape[2] * k)), max(1, round(px.shape[1] * k)), "area", "disabled").movedim(1, -1)

    def square(px):
        k = MOSS_REF_PX / max(px.shape[1], px.shape[2])
        h, w = max(1, round(px.shape[1] * k)), max(1, round(px.shape[2] * k))
        out = torch.ones((1, MOSS_REF_PX, MOSS_REF_PX, 3), dtype=px.dtype)
        y, x = (MOSS_REF_PX - h) // 2, (MOSS_REF_PX - w) // 2
        out[:, y:y + h, x:x + w] = comfy.utils.common_upscale(px.movedim(-1, 1), w, h, "lanczos", "disabled").movedim(1, -1).clamp(0, 1)
        return out
    see, w, h = [square(r["px"][..., :3] if r.get("use") == "style" else _on_white(r["px"][..., :3])) for r in refs], *c["size"]
    model, lats, bone, end, stages = model.clone(), [vae.encode(p) for p in see], None, 0.0, {}
    # 骨格の LoRA と参照の LoRA は、別々に学習された物。前半は骨格だけ、後半は参照画像だけを渡し、LoRA も切り替える
    if see:
        stages[MOSS_REFS] = lora(FILES, 1.0)
        _moss_layout(model, max(1, h // 16))
        _moss_guide(model, c.get("opt", {}).get("guide", MOSS_GUIDE) * strength * MOSS_GAIN)
        if strength * MOSS_GAIN > 0.8:  # 内部の 0.8 が配布元の標準。それより上げた分だけ、参照画像を強く見る(画面の 1 で 4 倍)
            _moss_look(model, len(see) * (MOSS_REF_PX // 16) ** 2, 1.0 + 2.5 * (strength * MOSS_GAIN - 0.8))
    if pose:
        p = float(pose["strength"])
        # 配布元の強さは 1.0(弱めても 0.7 まで)。それより弱いと骨格の意味が伝わらず、線をそのまま描いてしまうため、弱めるときは見せる手順を短くする
        stages[MOSS_BONES] = lora(POSE_FILES, min(1.0, max(0.7, p)))
        end = min(0.75, 0.2 + 0.25 * p) if see else min(0.9, 0.3 + 0.35 * p)
        k = min(1.0, math.sqrt(1024 * 1024 / (w * h)))
        px = _fit(pose["px"], *(max(256, round(v * k / 16) * 16) for v in (w, h)), 0.0, 0.0)
        bone = (small(px, 384), vae.encode(px))
    within = _stage_loras(model, stages)
    dit = model.model.diffusion_model
    before = type(dit).preprocess_refs.__get__(dit)  # 前の生成で差し替えた物が残っていても、元の処理から作る

    def ahead(xs, *a, **k):  # 参照の前計算にも、その段階の LoRA を効かせる
        with within(MOSS_REFS if see and all(x.shape[-2:] == (MOSS_REF_PX // 16,) * 2 for x in xs) else MOSS_BONES):
            return before(xs, *a, **k)
    model.add_object_patch("diffusion_model.preprocess_refs", ahead)
    mark = "Picture {}: <|vision_start|><|image_pad|><|vision_end|>"
    new = _copy_clip(clip)
    plain, enc = new.tokenize, new.encode_from_tokens_scheduled

    def tokenize(text, return_word_ids=False, **kw):
        out = plain(text, return_word_ids, **kw)
        if not kw.get("images"):
            out["cca_text"] = str(text or "")
        return out

    def encode(tokens, *a, **k):
        tokens = dict(tokens)
        text = tokens.pop("cca_text", None)
        if text is None:
            return enc(tokens, *a, **k)

        def one(ims, lat, how=MOSS_REFS, text=text):
            if not ims:
                return enc(tokens, *a, **k)
            t = plain("".join(mark.format(i + 1) for i in range(len(ims))) + text, images=[small(i, 384) for i in ims])
            return node_helpers.conditioning_set_values(enc(t, *a, **k), {"reference_latents": lat, "reference_latents_method": how})
        base = one(see, lats)
        if see and not re.search(r"Picture \d", text):  # ネガティブ: 参照画像なしの分も持たせておく
            for x, y in zip(base, enc(tokens, *a, **k)):
                x[1]["cca_plain"] = y[0]
        if not bone:
            return base
        first = one([bone[0]], [bone[1]], MOSS_BONES, re.sub(r"(?i),?\s*\b(?:from|in|of) picture \d+", "", text))
        return [*node_helpers.conditioning_set_values(first, {"start_percent": 0.0, "end_percent": end}), *node_helpers.conditioning_set_values(base, {"start_percent": end, "end_percent": 1.0})]
    new.tokenize, new.encode_from_tokens_scheduled = tokenize, encode
    return model, new


def _load(name, back=(255, 255, 255)):
    """参照画像。透明な所は白にする(背景がまざらないように)"""
    import folder_paths
    import numpy as np
    from PIL import Image, ImageOps
    path = folder_paths.get_annotated_filepath(name)
    if not os.path.isfile(path):
        raise ValueError(tr("参照画像が見つかりません: {name}", name=name))
    im = ImageOps.exif_transpose(Image.open(path)).convert("RGBA")
    box = im.getchannel("A").point(lambda v: 255 if v > 8 else 0).getbbox()
    if back[0] and box and box != (0, 0, *im.size):  # 背景を消した画像は、写っているものの範囲だけにする
        im = im.crop(box)
    bg = Image.new("RGBA", im.size, (*back, 255))
    bg.alpha_composite(im)
    return torch.from_numpy(np.asarray(bg.convert("RGB")).astype("float32") / 255.0)[None]


def _joined(names):
    """受け取れる枚数より多い画像を、高さをそろえて左から順に並べた 1 枚にする(一時フォルダに置く)"""
    import hashlib

    import folder_paths
    import numpy as np
    from PIL import Image
    ps = [folder_paths.get_annotated_filepath(n) for n in names]
    f = "cca_refer_" + hashlib.sha256("|".join(f"{p}|{os.path.getmtime(p)}|{os.path.getsize(p)}" for p in ps if os.path.isfile(p)).encode()).hexdigest()[:16] + ".png"
    d = folder_paths.get_temp_directory()
    if not os.path.isfile(os.path.join(d, f)):
        os.makedirs(d, exist_ok=True)
        im = _side_by_side([_load(n) for n in names])[0]
        Image.fromarray((im.numpy() * 255).round().astype(np.uint8)).save(os.path.join(d, f))
    return f + " [temp]"


def _fit(image, w, h, pad=0.04, fill=1.0):
    """縦横比を保って、w×h の紙(白か黒)の真ん中に置く"""
    import comfy.utils
    ih, iw = image.shape[1:3]
    k = min(w * (1 - 2 * pad) / iw, h * (1 - 2 * pad) / ih)
    nw, nh = max(8, round(iw * k)), max(8, round(ih * k))
    s = comfy.utils.common_upscale(image.movedim(-1, 1), nw, nh, "lanczos" if k < 1 else "bicubic", "disabled").movedim(1, -1).clamp(0, 1)
    out = torch.full((1, h, w, 3), fill, dtype=torch.float32)
    y, x = (h - nh) // 2, (w - nw) // 2
    out[:, y:y + nh, x:x + nw] = s
    return out


KREA_TEMPLATE = (
    "<|im_start|>system\nDescribe the key features of the input image (color, shape, size, texture, objects, background), "
    "then explain how the user's text instruction should alter or modify the image. Generate a new image that meets the user's "
    "requirements while maintaining consistency with the original input where appropriate.<|im_end|>\n"
    "<|im_start|>user\n{}<|im_end|>\n<|im_start|>assistant\n")


class CCAGenRef:
    CATEGORY = "cca_generator/internal"
    FUNCTION = "run"
    DESCRIPTION = "参照画像をモデルに見せる内部ノード(キュー投入時に自動で使われます)。"
    RETURN_TYPES = ("MODEL", "CLIP")
    RETURN_NAMES = ("model", "clip")

    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"model": ("MODEL",), "vae": ("VAE",), "cfg": ("STRING", {"default": "{}"})}, "optional": {"clip": ("CLIP",)}}

    @classmethod
    def VALIDATE_INPUTS(cls, **kwargs):
        return True

    @classmethod
    def IS_CHANGED(cls, cfg="{}", **kwargs):
        try:
            import folder_paths
            c = json.loads(cfg)
            ps = [folder_paths.get_annotated_filepath(x["image"]) for x in [*c["refs"], *([c["pose"]] if c["pose"] else [])]]
            return "|".join([cfg, *(f"{os.path.getmtime(p)}|{os.path.getsize(p)}" for p in ps)])
        except Exception:  # noqa: BLE001
            return cfg

    def run(self, model, vae, cfg, clip=None):
        c = json.loads(cfg or "{}")
        if c.get("error"):
            raise ValueError(c["error"])
        refs, pose, strength = [{**r, "px": _load(r["image"])} for r in c.get("refs", [])], c.get("pose"), float(c.get("strength", 0.8))
        if pose:
            pose = {**pose, "px": _load(pose["image"], (0, 0, 0))}
        if c["kind"] in ("moss_see", "krea2") and any(r.get("area") for r in refs):
            return _by_area(_moss_see if c["kind"] == "moss_see" else _krea2, model, clip, vae, refs, strength, c, pose)
        if c["kind"] == "moss_see":
            return _moss_see(model, clip, vae, refs, strength, c, pose)
        if c["kind"] == "krea2":
            return _krea2(model, clip, vae, refs, strength, c, pose)
        # 骨格を先に付ける(Anima の参照画像の処理は、自分より後に付けた処理を呼ばないため)
        if pose:
            model, clip = {"anima": _anima_pose, "ipa": _ipa_pose}[c["kind"]](model, clip, vae, pose, c)
        if refs:
            model, clip = {"anima": _anima, "ipa": _ipa}[c["kind"]](model, clip, vae, refs, strength, c)
        return model, clip


def _by_area(make, model, clip, vae, refs, strength, c, pose):
    # 枠ごとの参照画像(Krea2・MOSS): 枠ごとに、その枠の画像を読ませた条件を作っておく
    whole = [r for r in refs if not r["area"]]

    def cond(group, text):
        got = make(model, clip, vae, group, strength, c, None)[1]
        out = got.encode_from_tokens_scheduled(got.tokenize(text))
        return next(([x[0], x[1]] for x in out if x[1].get("reference_latents")), None)
    boxes, bare = {}, {}
    main = ""
    if c.get("common"):  # 「各場所のプロンプトの前に、メインのプロンプトを付ける」を、参照画像を使うときの枠の条件にも効かせる
        from .regional import extract_negw
        main = extract_negw(c.get("text", ""))[0]
        if make is _moss_see:
            main = _moss_clean(main)

    def full(desc):
        return ", ".join(s for s in (main, desc) if s)
    for a in sorted({r["area"] for r in refs if r["area"]}):
        index = sum(1 for b in c["boxes"][:a - 1] if b["desc"])
        own = [r for r in refs if r["area"] == a]
        # この枠の参照画像の呼び名が枠の文になければ、最低限の指定を足す
        desc = auto_text(c["boxes"][a - 1]["desc"], own, [f"Picture {len(whole) + i + 1}" for i in range(len(own))])
        boxes[index] = cond(whole + own, full(desc))
        bare[index] = cond(whole, full(c["boxes"][a - 1]["desc"])) if whole else None  # この枠の参照画像を外した条件(適用率で使う)
    rest = {i: cond(whole, full(b["desc"])) if whole else None for i, b in enumerate(b for b in c["boxes"] if b["desc"]) if i not in boxes}
    base_clip = make(model, clip, vae, whole, strength, c, pose)[1] if whole or pose else clip
    m = make(model, clip, vae, refs, strength, c, pose)[0]
    to = m.model_options["transformer_options"] = dict(m.model_options["transformer_options"])
    to["cca_area_conds"] = {**rest, **boxes}
    to["cca_area_noref"] = bare
    if make is _krea2:  # 枠ごとの参照の強さ: 参照画像の効き目に掛ける倍率(0.8 で 1 倍、0.4 で半分、2 で 1.6 倍)
        own_strength = {}
        for r in (r for r in refs if r["area"]):
            i = sum(1 for b in c["boxes"][:r["area"] - 1] if b["desc"])
            own_strength[i] = max(own_strength.get(i, 0.0), r["strength"])
        to["cca_area_strength"] = {i: v / 0.8 if v <= 0.8 else 1.0 + (v - 0.8) * 0.5 for i, v in own_strength.items()}
    if make is _moss_see and not whole:
        _area_guide(m, c.get("opt", {}).get("guide", MOSS_GUIDE) * strength * MOSS_GAIN)
    return m, base_clip


def _area_guide(model, scale):
    """枠だけに参照画像があるときの参照の強さ: ネガティブを、枠の参照画像ありと無しで計算して、差を足す"""
    import comfy.samplers

    def run(args):
        unc = args.get("uncond")
        if not unc or args.get("uncond_denoised") is None or args.get("cond_scale") == 1.0:
            return args["denoised"]
        to = {k: v for k, v in args["model_options"].get("transformer_options", {}).items() if k != "cca_area_conds"}
        opts = {**args["model_options"], "transformer_options": to}
        no = comfy.samplers.calc_cond_batch(args["model"], [unc], args["input"], args["sigma"], opts)[0]
        return args["denoised"] + scale * (args["uncond_denoised"] - no)
    model.set_model_sampler_post_cfg_function(run)


def _need(kind, table=None, want=""):
    n = _files(kind, table, want)[0][0]
    f = _find(kind, "loras", n)
    if not f:
        raise ValueError(tr("参照画像を使うには {name} が必要です。生成パネルの「参照画像」にある案内のとおりに、models/loras に入れてください。", name=n))
    return f


def _side_by_side(images):
    """高さをそろえて、左から順に 1 枚に並べる"""
    import comfy.utils
    if len(images) == 1:
        return images[0]
    h = max(i.shape[1] for i in images)
    return torch.cat([comfy.utils.common_upscale(i.movedim(-1, 1), max(8, round(i.shape[2] * h / i.shape[1])), h, "lanczos", "disabled").movedim(1, -1).clamp(0, 1) for i in images], dim=2)


def _anima(model, clip, vae, refs, strength, c):
    if not any(r["area"] for r in refs):
        return _anima_one(model, clip, vae, refs, strength, c)
    from ..third_party.anima_ref import OPTIONS_REF_KEY

    def latents(group):
        if not group:
            return []
        got = _anima_one(model, clip, vae, group, strength, c)[0].model_options["transformer_options"]
        if OPTIONS_REF_KEY not in got:
            raise ValueError(tr("この Anima の参照用ファイルは、枠ごとの指定に対応していません。anima_ref_adapter_v2 を使ってください。"))
        return got[OPTIONS_REF_KEY]
    whole = [r for r in refs if not r["area"]]
    boxes = {sum(1 for b in c["boxes"][:a - 1] if b["desc"]): latents(whole + [r for r in refs if r["area"] == a]) for a in sorted({r["area"] for r in refs if r["area"]})}
    base = latents(whole)
    m = _anima_one(model, clip, vae, whole or refs, strength, c)[0]
    to = m.model_options["transformer_options"] = dict(m.model_options["transformer_options"])
    to[OPTIONS_REF_KEY] = base
    to["cca_area_refs"] = {"whole": base, "boxes": boxes}
    if not whole:  # 枠だけに参照画像があるとき: 参照の強さと色の補正は、その枠の中だけに掛ける
        rects = [(b["x"], b["y"], b["x"] + b["w"], b["y"] + b["h"]) for b in (c["boxes"][a - 1] for a in sorted({r["area"] for r in refs if r["area"]}))]
        post = list(m.model_options.get("sampler_post_cfg_function", []))
        m.model_options["sampler_post_cfg_function"] = post[:-1] + [_anima_area_guide(rects, _anima_guidance(refs, strength, c), c)]
    return m, clip


def _anima_area_guide(rects, scale, c):
    import math
    from ..third_party.anima_ref import NO_REF_KEY, _correct, _in_window
    correction, end = c.get("opt", {}).get("correction", "apg"), c.get("opt", {}).get("end", 1.0)

    def run(args):
        import comfy.samplers
        out, pos = args["denoised"].clone(), args["cond_denoised"]
        guided = args["denoised"]
        if scale != 1.0 and _in_window(args["model"].model_sampling, args["sigma"], 0.0, end):
            cond, ref = (args["uncond"], args["uncond_denoised"]) if args["uncond"] is not None else (args["cond"], pos)
            options = args["model_options"].copy()
            options["transformer_options"] = {**options["transformer_options"], NO_REF_KEY: True}
            (base,) = comfy.samplers.calc_cond_batch(args["model"], [cond], args["input"], args["sigma"], options)
            guided = guided + (scale - 1.0) * (ref - base)
        H, W = out.shape[-2], out.shape[-1]
        for x0, y0, x1, y1 in rects:
            box = (..., slice(max(0, int(y0 * H)), min(H, math.ceil(y1 * H))), slice(max(0, int(x0 * W)), min(W, math.ceil(x1 * W))))
            out[box] = _correct(guided[box], pos[box], correction, 0.5)
        return out

    return run


def _anima_guidance(refs, strength, c):
    # 強さ 0.8 で配布元の標準になるようにする。通常は ref_guidance 4.5、手順の少ないターボ(cfg 1)は 1(4.5 のままだと色が焼ける)。
    # 画風をまねるときも 1 にする(強いと、プロンプトの人物より、参照画像の人物がそのまま出るため)
    if float(c.get("cfg", 4)) <= 1.01 or all(r["use"] == "style" for r in refs):
        return strength * 1.25 if strength <= 0.8 else 1.0 + (strength - 0.8) * 5.0
    return 1.0 + strength * 4.375


def _anima_one(model, clip, vae, refs, strength, c):
    image = _side_by_side([r["px"] for r in refs])
    name = _need("anima", None, c.get("file", ""))
    from ..third_party.anima_ref import AnimaRefAdapter
    g = _anima_guidance(refs, strength, c)
    return AnimaRefAdapter().apply(model, vae, image, name, ref_guidance=g, correction=c.get("opt", {}).get("correction", "apg"),
                                    ref_end=c.get("opt", {}).get("end", 1.0), ref_megapixels=c.get("opt", {}).get("ref_size", 1.0))[0], clip


POSE_UNTIL = 0.45  # 参照画像と一緒のとき、骨格を効かせる手順の割合(姿勢は前半で決まる)


def _anima_pose(model, clip, vae, pose, c):
    """骨格の画像の潜在画像を、モデルの入口(絵を小さな区画に分けた所)に足す。LoRA も同じ強さで付ける。
    参照画像と一緒に使うときは、構図と姿勢が決まる前半の手順だけに効かせ、後半は参照画像だけで仕上げる(どちらも、もう一方と一緒に使う学習はされていない。
    最後まで両方を効かせると、細かい所を描く後半で、横線や、はしのごみが出る)。参照画像を読むときの計算には、骨格の LoRA を入れない"""
    import comfy.patcher_extension
    import comfy.sd
    import comfy.utils
    import folder_paths
    sd = comfy.utils.load_torch_file(folder_paths.get_full_path_or_raise("loras", _need("anima", POSE_FILES, c.get("pose_file", ""))), safe_load=True)
    key, s = "control_embedder.proj.", float(pose["strength"])
    emb = {k.split(key, 1)[1]: v.float() for k, v in sd.items() if key in k}
    if "weight" not in emb:
        raise ValueError(tr("{name} は、ポーズ用のファイルではありません。", name=POSE_FILES["anima"]["loras"][0][0]))
    lora, both = {k: v for k, v in sd.items() if key not in k}, bool(c.get("refs"))
    parts = _simple_lora(model, lora, s) if both else None
    model = model.clone() if parts else comfy.sd.load_lora_for_models(model, None, lora, s, 0.0)[0].clone()
    until = model.get_model_object("model_sampling").percent_to_sigma(POSE_UNTIL) if both else -1.0
    warm = {}
    w, h = (max(256, round(v / 16) * 16) for v in c["size"])
    lat = vae.encode(_fit(pose["px"], w, h, 0.0, 0.0)).float()
    lat = lat[:, :, :1] if lat.ndim == 5 else lat.unsqueeze(2)
    done = {}

    def tokens(hw, like):
        q = (hw, like.device, like.dtype)
        if q not in done:
            x = lat if tuple(lat.shape[-2:]) == hw else torch.nn.functional.interpolate(lat[:, :, 0], size=hw, mode="bilinear").unsqueeze(2)
            b, ch, t, hh, ww = x.shape
            x = x.reshape(b, ch, t, hh // 2, 2, ww // 2, 2).permute(0, 2, 3, 5, 1, 4, 6).reshape(b, t, hh // 2, ww // 2, ch * 4)
            done.clear()
            done[q] = (torch.nn.functional.linear(x, emb["weight"], emb.get("bias")) * s).to(like.device, like.dtype)
        return done[q]

    def wrapper(executor, x, *args, **kwargs):
        dm = executor.class_obj

        def add(_m, inp, out):
            v = inp[0]
            hw = tuple(v.shape[-2:])
            n, a, b = x.shape[1], min(hw[0], x.shape[-2]), min(hw[1], x.shape[-1])
            if v.shape[1] < n or v.shape[0] != x.shape[0] or not torch.equal(v[:, :n, 0, :a, :b].to(x.dtype), (x[:, :, 0] if x.ndim == 5 else x)[..., :a, :b]):
                return out  # 参照画像のほう
            out = out.clone()
            out[:, :1] = out[:, :1] + tokens(hw, out)
            return out
        sg = (kwargs.get("transformer_options") or {}).get("sigmas")
        if sg is not None and float(sg.flatten()[0]) < until:
            return executor(x, *args, **kwargs)

        def low(name, down, up, k):
            def hook(_m, inp, out):
                if reading:
                    return out
                v = inp[0]
                if warm.get(name, (None,))[0] != (v.device, v.dtype):
                    warm[name] = ((v.device, v.dtype), down.to(v.device, v.dtype), up.to(v.device, v.dtype))
                _, d, u = warm[name]
                return out + (torch.nn.functional.linear(torch.nn.functional.linear(v, d), u) * k).to(out.dtype)
            return hook
        from ..third_party.anima_ref import ENCODING as reading
        hooks = [dm.x_embedder.register_forward_hook(add)]
        try:
            hooks += [dm.get_submodule(n).register_forward_hook(low(n, *w)) for n, w in (parts or {}).items()]
            return executor(x, *args, **kwargs)
        finally:
            for h in hooks:
                h.remove()
    model.add_wrapper_with_key(comfy.patcher_extension.WrappersMP.DIFFUSION_MODEL, "cca_refer_pose", wrapper)
    return model, clip


def _copy_clip(clip):
    """読み込み側の複製。ComfyUI の複製は、前に付け足した処理(ポーズの骨格など)を落とすので、引き継ぐ"""
    new = clip.clone()
    for k in ("tokenize", "encode_from_tokens_scheduled"):
        if k in getattr(clip, "__dict__", {}):
            setattr(new, k, clip.__dict__[k])
    return new


def _on_cond(clip, values):
    """テキストエンコーダーの出す条件に、値を付け足す"""
    import node_helpers
    new = _copy_clip(clip)
    plain = new.encode_from_tokens_scheduled
    new.encode_from_tokens_scheduled = lambda *a, **k: node_helpers.conditioning_set_values(plain(*a, **k), values)
    return new


BONE_COL = [(255, 0, 0), (255, 85, 0), (255, 170, 0), (255, 255, 0), (170, 255, 0), (85, 255, 0), (0, 255, 0), (0, 255, 85), (0, 255, 170), (0, 255, 255),
            (0, 170, 255), (0, 85, 255), (0, 0, 255), (85, 0, 255), (170, 0, 255), (255, 0, 255), (255, 0, 170), (255, 0, 85)]
BONE_ENDS = [(1, 2), (1, 5), (2, 3), (3, 4), (5, 6), (6, 7), (1, 8), (8, 9), (9, 10), (1, 11), (11, 12), (12, 13), (1, 0), (0, 14), (14, 16), (0, 15), (15, 17)]


def _thick_bones(px, w, h):
    """体の線を、骨格の ControlNet が学習したときと同じ太さで描き直す(配布元の案内。細い線のままだと、姿勢が効かないことがある)。手の指と顔の点は、学習に入っていないので描かない。
    体の線が見つからない画像は None"""
    import math
    import numpy as np
    from PIL import Image, ImageDraw
    from scipy import ndimage
    a = (px[0, ..., :3].clamp(0, 1) * 255).round().to(torch.int32).cpu().numpy()
    H, W = a.shape[:2]

    def line(yx):
        """点の集まりを 1 本の線とみて、(両端, 長さ, 太さ)"""
        m = yx.mean(0)
        d = np.linalg.svd(yx - m, full_matrices=False)[2] if len(yx) > 2 else np.eye(2)
        q = (yx - m) @ d.T
        lo, hi = q[:, 0].min(), q[:, 0].max()
        return m + d[0] * lo, m + d[0] * hi, hi - lo + 1, len(yx) / (hi - lo + 1)
    # 指の線は明るい色で描かれている。指の線のふち(暗くなった所)を、体の線と間違えない
    near = ndimage.binary_dilation((a.max(-1) > 200) & (a.max(-1) - a.min(-1) > 120), np.ones((3, 3)))
    limb = np.stack([np.abs(a - np.array(c) * 0.6).max(-1) <= 22 for c in BONE_COL[:17]])
    found = []
    for i in range(len(BONE_ENDS)):
        lab, n = ndimage.label(limb[i], np.ones((3, 3)))
        parts = sorted((np.argwhere(lab[o] == j + 1) + [o[0].start, o[1].start] for j, o in enumerate(ndimage.find_objects(lab)) if (lab[o] == j + 1).sum() >= 8), key=len, reverse=True)
        found += [[i, yx, line(yx)] for yx in parts[:40] if near[yx[:, 0], yx[:, 1]].mean() < 0.4]
    big = sorted((f[2][3] for f in found if f[2][2] > 0.06 * max(H, W)), reverse=True)
    if len(big) < 3:
        return None
    width = big[len(big) // 2]
    keep = []
    for i, yx, l in found:
        if l[3] < 0.45 * width or l[2] < 1.2 * width:  # 指の線のふちなど
            continue
        for k in keep:  # ほかの線で切れている物は、1 本に戻す
            if k[0] == i:
                both = np.concatenate([k[1], yx])
                m = line(both)
                if m[2] < k[2][2] + l[2] + 6 * width and np.abs((both - m[0]) @ np.array([-(m[1] - m[0])[1], (m[1] - m[0])[0]]) / max(1e-6, m[2])).max() < width:
                    k[1], k[2] = both, m
                    break
        else:
            keep.append([i, yx, l])
    # 線の先は細く、関節の点にも隠れているので、点の中心まで伸ばす
    def reach(i, e, d):
        y, x = e
        for n in range(1, round(4 * width) + 2):
            v, u = round(e[0] + d[0] * n), round(e[1] + d[1] * n)
            if not (0 <= v < H and 0 <= u < W) or a[v, u].max() < 60 or limb[:, v, u].any() and not limb[i, v, u]:
                break
            y, x = e[0] + d[0] * n, e[1] + d[1] * n
        n = min(math.hypot(y - e[0], x - e[1]), width / 2)
        return np.array([y - d[0] * n, x - d[1] * n])

    def votes(e, c):
        R = max(2, round(width))
        o = a[max(0, round(e[0]) - R):max(0, round(e[0]) + R + 1), max(0, round(e[1]) - R):max(0, round(e[1]) + R + 1)]
        return int((np.abs(o - np.array(BONE_COL[c])).max(-1) <= 40).sum())
    k = min(w / W, h / H)
    r = 4 * (1 if max(w, h) < 500 else 2 if max(w, h) < 1000 else min(7, max(w, h) // 1000 + 2))
    im = Image.new("RGB", (max(1, round(W * k)), max(1, round(H * k))))
    dr = ImageDraw.Draw(im)
    joints = []
    for i, _, (p, q, _, _) in keep:
        d = (q - p) / max(1e-6, np.linalg.norm(q - p))
        p, q = reach(i, p, -d), reach(i, q, d)
        s, e = BONE_ENDS[i]
        if votes(p, e) + votes(q, s) > votes(p, s) + votes(q, e):
            s, e = e, s
        if not all(votes(z, c) > width * 0.8 or not (width < z[0] < H - 1 - width and width < z[1] < W - 1 - width) for z, c in ((p, s), (q, e))):  # 両端に、その関節の色の点が無い線は、体の線ではない
            continue
        (y1, x1), (y2, x2) = p * k, q * k
        cx, cy, L, t = (x1 + x2) / 2, (y1 + y2) / 2, math.hypot(x2 - x1, y2 - y1) / 2, math.atan2(y2 - y1, x2 - x1)
        dr.polygon([(cx + L * math.cos(u) * math.cos(t) - r * math.sin(u) * math.sin(t), cy + L * math.cos(u) * math.sin(t) + r * math.sin(u) * math.cos(t)) for u in (j * math.pi / 36 for j in range(72))],
                   fill=tuple(int(c * 0.6) for c in BONE_COL[i]))
        joints += [(x1, y1, s), (x2, y2, e)]
    if len(joints) < max(6, len(keep)):  # 小さすぎる・ぼけている画像で、線を読み取れなかったとき
        return None
    for x, y, c in joints:
        dr.ellipse((x - r, y - r, x + r, y + r), fill=BONE_COL[c])
    return torch.from_numpy(np.asarray(im).astype("float32") / 255.0)[None]


def _bones_only(net, px, strength, vae=None):
    """骨格の画像の、骨格だけを効かせる。骨格を描いていない真っ黒な画像の効きを差し引く
    (そのまま渡すと、黒い背景まで絵に効いて、強さを上げるほど絵が暗くなる)"""
    main, black = (net.copy().set_cond_hint(x, strength, (0.0, 1.0), vae=vae) for x in (px, torch.zeros_like(px)))
    black.extra_args = dict(net.extra_args)
    run, start, end = main.get_control, main.pre_run, main.cleanup

    def get_control(*a, **k):
        out = run(*a, **k)
        no = black.get_control(*a, **k) if out else None
        for key, v in (no or {}).items():
            out[key] = [x if y is None or x is None else x - y.to(x) for x, y in zip(out[key], v)]
        return out

    def pre_run(*a, **k):
        start(*a, **k)
        black.pre_run(*a, **k)

    def cleanup():
        end()
        black.cleanup()
    main.get_control, main.pre_run, main.cleanup = get_control, pre_run, cleanup
    return main


def _ipa_pose(model, clip, vae, pose, c):
    import comfy.controlnet
    import folder_paths
    if clip is None:
        raise ValueError(tr("参照画像を読むテキストエンコーダーがありません"))
    name = pose_net(c.get("pose_file", ""))
    if not name:
        raise ValueError(tr("ポーズを使うには、OpenPose の ControlNet が必要です。生成パネルの「参照画像」にある案内のとおりに、models/controlnet に入れてください。"))
    net = comfy.controlnet.load_controlnet(folder_paths.get_full_path_or_raise("controlnet", name))
    if net is None:
        raise ValueError(tr("{name} は、ポーズ用のファイルではありません。", name=name))
    if "union" in name.lower():
        net.set_extra_arg("control_type", [0])
    w, h = (max(256, round(v / 8) * 8) for v in c["size"])
    px = _thick_bones(pose["px"], w, h)
    net = _bones_only(net, _fit(pose["px"] if px is None else px, w, h, 0.0, 0.0).movedim(-1, 1), float(pose["strength"]), vae)
    return model, _on_cond(clip, {"control": net, "control_apply_to_uncond": False})


PERSON = r"(?<![\w-])(?:\d\+?(?:girl|boy)s?|girls?|boys?|wom[ae]n|m[ae]n|lady|ladies|person|people|child|children|female|male|multiple girls|multiple boys)(?![\w-])"
IPA_FREE = 0.08  # はじめの手順では、参照画像を見せない(どこに何を描くかは、プロンプトだけで決める)


class _Where:
    """参照画像の物を描いている場所。絵を描いている途中の「その言葉をどこに描いているか」(クロスアテンション)から、手順ごとに求める"""

    def __init__(self, start):
        self.start, self.ids, self.sum, self.last, self.map, self.mask = start, {}, {}, None, None, None

    def step(self, sigma, shape):
        if self.last is not None and sigma > self.last + 1e-6:
            self.sum, self.map, self.mask = {}, None, None
        if self.last != sigma:
            self.last = sigma
            if self.sum:
                self.look()
        if not self.ids:
            return torch.ones(1, 32, 32)
        return torch.zeros(1, 32, 32) if self.mask is None or sigma > self.start else self.mask

    def look(self):
        import torch.nn.functional as F
        a, b = (F.avg_pool2d(F.pad(self.sum[k] / self.sum[k].mean().clamp_min(1e-9), (1, 1, 1, 1), mode="replicate"), 3, 1) for k in ("it", "who"))
        self.sum = {}
        m = (a - b)[0, 0]
        self.map = m if self.map is None or self.map.shape != m.shape else self.map * 0.5 + m * 0.5
        lo, hi = torch.quantile(self.map.flatten(), 0.5), torch.quantile(self.map.flatten(), 0.98)
        x = ((self.map - lo) / (hi - lo).clamp_min(1e-6)).clamp(0, 1)
        m = ((x - 0.18) / 0.22).clamp(0, 1)[None]
        # あとの手順で、離れた場所(人物の耳など)へ飛ばないように、前の手順の場所のまわりだけにする
        self.mask = m if self.mask is None or self.mask.shape != m.shape else torch.minimum(m, F.max_pool2d(self.mask[None], 5, 1, 2)[0])

    def add(self, q, k, o):
        import math
        ids, n, h = self.ids.get(k.shape[1]), o["n_heads"], o["original_shape"]
        if not ids or o["block"][0] != "output" or o["block"][1] > 2 or o.get("sigmas") is None:
            return
        parts = q.shape[0] // len(o["cond_or_uncond"])
        rows = [i * parts for i, c in enumerate(o["cond_or_uncond"]) if c == 0]
        if not rows:
            return
        qq, kk = (t[rows[0]:rows[0] + 1].float().unflatten(-1, (n, -1)).transpose(1, 2) for t in (q, k))
        p = (qq @ kk.transpose(-1, -2) / math.sqrt(qq.shape[-1])).softmax(-1).mean(1)[0]
        y = round(math.sqrt(p.shape[0] * h[2] / h[3]))
        if y < 2 or p.shape[0] % y:
            return
        for name, at in ids.items():
            m = p[:, at].mean(-1).view(1, 1, y, -1).cpu()
            self.sum[name] = self.sum.get(name, 0) + m


class _Masked:
    """画像参照の処理を、その場所だけに効かせる"""

    def __init__(self, inner, where):
        self.inner, self.where = inner, where

    def __getattr__(self, k):
        return getattr(self.__dict__["inner"], k)

    def to(self, *a, **k):
        got = self.inner.to(*a, **k) if hasattr(self.inner, "to") else self.inner
        return self if got is self.inner else _Masked(got, self.where)

    def __call__(self, q, k, v, o):
        m = self.where.step(float(o["sigmas"].flatten()[0]) if "sigmas" in o else 0.0, o["original_shape"]).to(q.device, q.dtype)
        for kw in [*self.inner.kwargs, *(x for d in getattr(self.inner, "multigpu_kwargs", {}).values() for x in d)]:
            kw["mask"] = m
        self.where.add(q, k, o)
        return self.inner(q, k, v, o)


def _find_tokens(tokens, words, clip):
    """文の中で、その言葉が何番目のトークンか(77 個ずつに分かれた文をつないだときの番号)"""
    key = next((k for k in tokens if k == "l"), next(iter(tokens)))
    flat = [t[0] if isinstance(t[0], int) else -1 for chunk in tokens[key] for t in chunk]
    out = []
    for w in words:
        ids = [t[0] for t in clip.tokenize(w)[key][0][1:] if isinstance(t[0], int)]
        ids = ids[:next((i for i, t in enumerate(ids) if t in (49407, 0)), len(ids))]
        for i in range(len(flat) - len(ids) + 1):
            if ids and flat[i:i + len(ids)] == ids:
                out += range(i, i + len(ids))
    return sorted(set(out)), len(flat)


def _said(subject, text):
    """「何の画像か」の言葉のうち、プロンプトにも書いてある部分(後ろの言葉を優先)。無ければ空"""
    w = str(subject or "").strip().split()
    for i in range(len(w)):
        t = " ".join(w[i:])
        if len(t) > 2 and re.search(r"(?<!\w)" + re.escape(t) + r"(?!\w)", text, re.I):
            return t
    m = re.search(r"(?<!\w)(stuffed (?:toy|animal)|plush(?:ie|y| toy)?|toy|doll|mascot)(?!\w)", text, re.I) if re.search(r"toy|plush|stuffed|doll|mascot", str(subject or ""), re.I) else None
    return m[0] if m else ""


def _place_only(model, clip, words):
    """参照画像の効き目を、プロンプトのその言葉(words)を描いている所だけにする。人物も描く絵で、参照画像の見た目が人物に混ざらないように"""
    where = _Where(float(model.get_model_object("model_sampling").percent_to_sigma(IPA_FREE)))
    model = model.clone()
    to = model.model_options["transformer_options"] = dict(model.model_options["transformer_options"])
    to["patches_replace"] = {**to["patches_replace"], "attn2": {k: _Masked(v, where) for k, v in to["patches_replace"]["attn2"].items()}}
    new = _copy_clip(clip)
    plain = new.tokenize

    def tokenize(text, return_word_ids=False, **kw):
        out = plain(text, return_word_ids, **kw)
        who = re.findall(PERSON, str(text or ""), re.I)
        if who and not return_word_ids:
            (a, n), (b, _) = _find_tokens(out, words, clip), _find_tokens(out, sorted(set(who)), clip)
            if a and b:
                where.ids[n] = {"it": a, "who": b}
        return out
    new.tokenize = tokenize
    return model, new


class _InArea:
    """枠の参照画像を、その枠を描く回だけ効かせる(全体を描く回と、ほかの枠を描く回には効かせない)"""

    def __init__(self, inner):
        self.inner = inner

    def __getattr__(self, k):
        return getattr(self.__dict__["inner"], k)

    def to(self, *a, **k):
        got = self.inner.to(*a, **k) if hasattr(self.inner, "to") else self.inner
        return self if got is self.inner else _InArea(got)

    def __call__(self, q, k, v, o):
        for kw in [*self.inner.kwargs, *(x for d in getattr(self.inner, "multigpu_kwargs", {}).values() for x in d)]:
            if "cca_area" in kw:
                if o.get("cca_area") != kw["cca_area"]:
                    kw["mask"] = torch.zeros(1, 32, 32).to(q.device, q.dtype)
                elif o.get("cca_area_crop"):  # 枠の範囲だけを切り出して描くときは、切り出した全体に効かせる
                    kw["mask"] = torch.ones(1, 32, 32).to(q.device, q.dtype)
                else:
                    kw["mask"] = kw["cca_mask"].to(q.device, q.dtype)
        return self.inner(q, k, v, o)


def _area_mask(c, area):
    if not area:
        return None
    from .regional import _make_mask
    b, (w, h) = c["boxes"][area - 1], c["size"]
    blank = torch.zeros((1, 1, h, w))
    return _make_mask((b["x"], b["y"], b["x"] + b["w"], b["y"] + b["h"]), blank, blank, b, 16.0)[0]


def _ipa(model, clip, vae, refs, strength, c):
    def _call(name, **kw):
        cls = _ipa_node(name)
        got = getattr(cls(), cls.FUNCTION)(**kw)
        return getattr(got, "result", got)
    o = c.get("opt", {})
    found = ipa_files(c.get("base", ""), want=c.get("file", ""))
    if not found:
        raise ValueError(tr("参照画像用のファイルか、それと組になる画像エンコーダーがありません。生成パネルの「参照画像」にある案内を見てください。"))
    ip, eye = _call("IPAdapterModelLoader", ipadapter_file=found[0])[0], _call("CLIPVisionLoader", clip_name=found[1])[0]
    # 人物も描く絵で、参照画像が人物ではない物(ぬいぐるみなど)のときは、その物を描いている所だけに効かせる
    words = [_said(r.get("subject"), c.get("text") or "") for r in refs]
    only = clip is not None and all(r["use"] != "style" and w and not re.search(PERSON, w, re.I) for r, w in zip(refs, words)) and re.search(PERSON, c.get("text") or "", re.I)
    only = only and not any(r["area"] for r in refs)
    if only:
        strength = 0.6 + 0.85 * strength
    in_areas = set()
    # 同じ使い方の画像は、特徴を 1 つにまとめる。使い方が違う画像は、順に重ねる
    for style, area in [(s, a) for s in (False, True) for a in sorted({r["area"] for r in refs})]:
        px = [_fit(r["px"], 768, 768, 0.0) for r in refs if (r["use"] == "style") == style and r["area"] == area]
        if px:
            mask = _area_mask(c, area)
            model = _call("IPAdapterAdvanced", model=model, ipadapter=ip, image=torch.cat(px), clip_vision=eye, weight=max(r.get("strength", strength) for r in refs if r["area"] == area) if area else strength, weight_type=o.get("weight_type") if o.get("weight_type") not in (None, "おすすめ") else "style transfer" if style else "linear",
                          combine_embeds=o.get("combine") if o.get("combine") not in (None, "おすすめ") else "concat" if len(px) == 1 else "average",
                          start_at=o.get("start", 0.25), end_at=o.get("end", 1.0), embeds_scaling=o.get("scaling", "V only"), **({} if mask is None else {"attn_mask": mask}))[0]
            if area and c.get("by_region"):
                index = sum(1 for b in c["boxes"][:area - 1] if b["desc"])  # 範囲別指定の処理での枠の番号
                for p in model.model_options["transformer_options"]["patches_replace"]["attn2"].values():
                    for kw in [p.kwargs[-1], *(d[-1] for d in getattr(p, "multigpu_kwargs", {}).values())]:
                        kw.update(cca_area=index, cca_mask=mask)
                in_areas.add(index)
    if in_areas:
        model = model.clone()
        to = model.model_options["transformer_options"] = dict(model.model_options["transformer_options"])
        to["patches_replace"] = {**to["patches_replace"], "attn2": {k: _InArea(v) for k, v in to["patches_replace"]["attn2"].items()}}
        to["cca_area_ipa"] = in_areas
    elif any(r["area"] for r in refs):
        model = model.clone()
        model.model_options["transformer_options"] = {**model.model_options["transformer_options"], "cca_no_crop": True}
    return _place_only(model, clip, words) if only else (model, clip)


# Krea2: 骨格の LoRA は「骨格だけを渡す」形、参照の LoRA は「参照画像だけを渡す」形で学習されていて、同時に使う物ではない(配布元の説明)。
# 前半は骨格の LoRA と骨格だけ、後半は参照の LoRA と参照画像だけにして、LoRA も手順の途中で切り替える
KREA_EDIT = ("<|im_start|>system\nDescribe the image by detailing the color, shape, size, texture, quantity, text, spatial relationships of the objects and background:"
             "<|im_end|>\n<|im_start|>user\n{img}{}<|im_end|>\n<|im_start|>assistant\n")
BONES, REFS = "index_timestep_zero", "index"  # 参照の渡し方の名前(段階の見分けにも使う)


def _simple_lora(model, sd, weight):
    """LoRA を {部品の名前: (down, up)} にする。ふつうの形でないものが 1 つでもあれば None"""
    import comfy.lora
    import comfy.lora_convert
    keys = comfy.lora.model_lora_keys_unet(model.model, {})
    out = {}
    for key, ad in comfy.lora.load_lora(comfy.lora_convert.convert_lora(sd), keys, log_missing=False).items():
        w = getattr(ad, "weights", None)
        # q・k・v が 1 つにまとまったモデルでは、key が (部品の名前, (向き, 始まり, 長さ)) になる。その部品の、決まった範囲にだけ足す
        name, part = (key, None) if isinstance(key, str) else (key[0], key[1] if len(key) == 2 else 0)
        if part == 0 or (part is not None and part[0] != 0) or not name.endswith(".weight") or not w or any(x is not None for x in w[3:]) or w[0].ndim != 2:
            return None
        up, down, alpha = w[:3]
        out.setdefault(name[:-7].removeprefix("diffusion_model."), []).append((down, up, weight * (alpha / down.shape[0] if alpha is not None else 1.0), part and part[1]))
    # 同じ部品に足す物(q・k・v)は、1 組にまとめる: 縮める側を縦に重ね、広げる側を、それぞれの範囲に置く
    size = lambda name: model.model.diffusion_model.get_submodule(name).weight.shape[0]
    done = {}
    for name, L in out.items():
        if len(L) == 1 and L[0][3] is None:
            done[name] = L[0][:3]
            continue
        rows, ranks = size(name), sum(d.shape[0] for d, _, _, _ in L)
        down, up, r = torch.cat([d.float() for d, _, _, _ in L]), torch.zeros(rows, ranks), 0
        for d, u, k, at in L:
            at = at or 0
            up[at:at + u.shape[0], r:r + d.shape[0]] = u.float() * k
            r += d.shape[0]
        done[name] = (down, up, 1.0)
    return done


def _stage_loras(model, stages):
    """渡し方(ref_latents_method)ごとに、別の LoRA を効かせる。重みは書き換えず、その段階の計算にだけ足す"""
    dit, hot, busy = model.model.diffusion_model, {}, []
    before = model.model_options.get("model_function_wrapper")

    def on(name, down, up, k):
        def hook(_, args, out):
            x = args[0]
            if hot.get(name, (None,))[0] != (x.device, x.dtype):
                hot[name] = ((x.device, x.dtype), down.to(x.device, x.dtype), up.to(x.device, x.dtype))
            _, d, u = hot[name]
            return out + torch.nn.functional.linear(torch.nn.functional.linear(x, d), u).to(out.dtype) * k
        return hook

    @contextlib.contextmanager
    def within(how):
        if busy or not stages.get(how):  # もう効かせている中からの呼び出しと、足す LoRA が無い段階は素通し
            yield
            return
        put = []
        if hot.get("") != how:
            hot.clear()
            hot[""] = how
        busy.append(how)
        try:
            for name, (down, up, k) in (stages.get(how) or {}).items():
                m = dit.get_submodule(name)
                m.comfy_force_forward = True  # まとめて計算する近道を通さず、LoRA を足せるようにする
                put.append((m, m.register_forward_hook(on(name, down, up, k))))
            yield
        finally:
            for m, h in put:
                h.remove()
                m.__dict__.pop("comfy_force_forward", None)
            busy.clear()

    def run(apply_model, args):
        c = args["c"]
        with within(getattr(c.get("ref_latents_method"), "cond", c.get("ref_latents_method"))):
            return before(apply_model, args) if before else apply_model(args["input"], args["timestep"], **c)
    model.set_model_unet_function_wrapper(run)
    # 枠ごとの参照画像は、範囲別指定の処理の中で参照の潜在画像が足される。その内側でも LoRA を選び直す
    from comfy.patcher_extension import WrappersMP

    def inner(executor, *a, **k):
        v = k.get("ref_latents_method")
        with within(getattr(v, "cond", v)):
            return executor(*a, **k)
    model.add_wrapper_with_key(WrappersMP.APPLY_MODEL, "cca_ref_lora", inner)
    return within


def _krea_beside(model, boost):
    """参照画像を、絵の右隣の位置に置く(同じ位置に重ねると、参照画像の構図まで写るため)。boost: 参照画像を見る強さ"""
    import math

    def place(a):
        n, ids = (a["transformer_options"].get("reference_image_num_tokens") or []), a["img_ids"]
        if not n or a["transformer_options"].get("cca_bones"):
            return a
        ids, at = ids.clone(), ids.shape[1] - sum(n)
        h, x = ids[0, :at, 1].max() + 1, ids[0, :at, 2].max() + 1
        for m in n:
            q = ids[:, at:at + m]
            q[..., 1] += ((h - (q[0, :, 1].max() + 1)) / 2).round()
            q[..., 2] += x
            x, at = q[0, :, 2].max() + 1, at + m
        return {**a, "img_ids": ids}

    def look(q, k, v, pe=None, attn_mask=None, extra_options=None):
        n = extra_options.get("reference_image_num_tokens") or []
        if n and boost != 1.0 and not extra_options.get("cca_bones") and attn_mask is None:
            L = q.shape[2]
            m = torch.zeros(1, 1, 1, L, device=q.device, dtype=q.dtype)
            m[..., L - sum(n):] = math.log(boost)
            attn_mask = m.expand(1, 1, L, L)
        return {"q": q, "k": k, "v": v, "pe": pe, "attn_mask": attn_mask}
    model.set_model_post_input_patch(place)
    model.set_model_attn1_patch(look)
    before = model.model_options.get("model_function_wrapper")

    def run(apply_model, args):
        c = args["c"]
        how = getattr(c.get("ref_latents_method"), "cond", c.get("ref_latents_method"))
        c = {**c, "transformer_options": {**c.get("transformer_options", {}), "cca_bones": how != REFS}}
        args = {**args, "c": c}
        return before(apply_model, args) if before else apply_model(args["input"], args["timestep"], **c)
    model.set_model_unet_function_wrapper(run)


def _krea2(model, clip, vae, refs, strength, c, pose=None):
    import comfy.utils
    import folder_paths
    import node_helpers
    if clip is None:
        raise ValueError(tr("参照画像を読むテキストエンコーダーがありません"))
    model, W, H = model.clone(), *(max(256, round(v / 16) * 16) for v in c["size"])

    def lora(table, weight):
        name = _need("krea2", table, c.get("pose_file" if table is POSE_FILES else "file", ""))
        got = _simple_lora(model, comfy.utils.load_torch_file(folder_paths.get_full_path_or_raise("loras", name), safe_load=True), weight)
        if not got:
            raise ValueError(tr("{name} は、このモデルで使えるファイルではありません。", name=name))
        return got

    def small(px, k):
        s = px.movedim(-1, 1)
        k = min(1.0, k)
        return comfy.utils.common_upscale(s, max(16, round(s.shape[3] * k)), max(16, round(s.shape[2] * k)), "area", "disabled").movedim(1, -1)[..., :3]
    stages, bones, blat, eyes, lats, end = {}, None, None, [], [], 0.0
    if pose:
        p = float(pose["strength"])
        # 配布元の強さは 0.8〜1.0(弱めても 0.6 まで)。弱めるときは、骨格を見せる手順も短くする
        stages[BONES] = lora(POSE_FILES, min(1.0, max(0.6, p)))
        k = min(1.0, 1024 / (W * H) ** 0.5)
        w, h = (max(256, round(v * k / 16) * 16) for v in (W, H))
        px = _fit(pose["px"], w, h, 0.0, 0.0)
        bones, blat, end = small(px, 384 / (w * h) ** 0.5), vae.encode(px), min(0.75, 0.2 + 0.25 * p) if refs else min(0.85, 0.3 + 0.3 * p)
    if refs:
        stages[REFS] = lora(FILES, 1.0)
        for x in refs:
            px = x["px"][..., :3] if x.get("use") == "style" else _on_white(x["px"][..., :3])
            k = min(W / px.shape[2], H / px.shape[1], 768 / max(px.shape[1:3]))
            w, h = (max(16, int(v * k) // 16 * 16) for v in (px.shape[2], px.shape[1]))
            eyes.append(small(px, 768 / max(px.shape[1:3])))
            lats.append(vae.encode(comfy.utils.common_upscale(px.movedim(-1, 1), w, h, "bicubic", "center").movedim(1, -1).clamp(0, 1)))
    _stage_loras(model, stages)
    if refs:
        _krea_beside(model, 1.0 + strength)
    # 参照を弱くするほど、はじめに文だけで描く手順を増やす
    begin = max(end, 0.6 * (1.0 - strength)) if refs else 1.0
    first = 1 if pose else 0
    names = [f"Picture {first + i + 1}" for i in range(len(refs))]
    called = ["the reference image"] if len(refs) == 1 else [f"the {x} reference image" for x in ("first", "second", "third")]
    new = _copy_clip(clip)
    plain, enc = new.tokenize, new.encode_from_tokens_scheduled

    def tokenize(text, return_word_ids=False, **kw):
        out = plain(text, return_word_ids, **kw)
        if not kw.get("images"):
            out = dict(out)
            out["cca_text"] = str(text or "").strip()
        return out

    def encode(tokens, *a, **k):
        tokens = dict(tokens)
        t = tokens.pop("cca_text", None)
        if t is None:
            return enc(tokens, *a, **k)
        neg = not t or t == str(c.get("neg") or "").strip()
        no = re.sub(r"(?i),?\s*\b(?:from|in|of) picture \d+", "", t)
        out = []

        def add(cond, start, stop, lat=None, how=None):
            v = {"start_percent": start, "end_percent": stop} if (start, stop) != (0.0, 1.0) else {}
            if lat:
                v.update(reference_latents=lat, reference_latents_method=how)
            out.extend(node_helpers.conditioning_set_values(cond, v) if v else cond)
        see = lambda x, im, tpl: enc(plain(x, images=im, llama_template=tpl), *a, **k)  # noqa: E731
        if pose:
            add(see("Picture 1: <|vision_start|><|image_pad|><|vision_end|>" + no, [bones], KREA_TEMPLATE), 0.0, end, [blat], BONES)
        if min(begin, 1.0) > end:
            add(enc(plain(no), *a, **k), end, min(begin, 1.0))
        if refs and begin < 1.0:
            x = "" if neg else t if any(n.lower() in t.lower() for n in names) else ", ".join([t, *(f"from {n}" for n in names[:len(refs)])])
            for n, w in zip(names, called):
                x = re.sub(rf"(?i)\b{n}\b", w, x)
            add(see(x, eyes, KREA_EDIT.replace("{img}", "<|vision_start|><|image_pad|><|vision_end|>" * len(eyes))), begin, 1.0, lats, REFS)
        return out
    new.tokenize, new.encode_from_tokens_scheduled = tokenize, encode
    return model, new


NODES = {"CCAGenRef": (CCAGenRef, "CCA Generator (内部: 参照画像)")}

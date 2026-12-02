import json
import os
import subprocess
import sys
import threading

import folder_paths

from .i18n import tr
from .store import _base_dir

FILE = "model_dirs.json"
KINDS = {
    "checkpoints": "チェックポイント",
    "diffusion_models": "拡散モデル",
    "text_encoders": "テキストエンコーダー",
    "vae": "VAE",
    "loras": "LoRA",
    "upscale_models": "拡大モデル(Hires. fix 用)",
    "model_patches": "Edit LoRA(別の置き場所)",
    "background_removal": "背景を消すモデル",
    "inpaint": "オブジェクト除去モデル(LaMa)",
    "rvc": "RVC の声のモデル",
    "latent_upscale_models": "潜在アップスケーラー(LTX-2.5)",
    "LLM": "文章を書く AI のモデル",
}
KIND_HELP = {
    "checkpoints": "SD1.5・SDXL・Illustrious のモデルファイルを入れます。",
    "diffusion_models": "MOSS・Qwen Image・Anima・Krea2・FLUX.2/3 Klein・Wan2.2・LTX-2.5・Kandinsky 6・Prism-T8 のモデル本体を入れます。"
                        "Kandinsky 6 はフォルダごと(Kandinsky-6.0-…/transformer/…)入れます。",
    "text_encoders": "プロンプトを読み取るモデル(qwen3.5、umt5 など)を入れます。",
    "vae": "VAE のファイル(flux2-vae、qwen_image_vae、wan の vae など)を入れます。",
    "loras": "LoRA・Turbo LoRA・MOSS の Edit LoRA を入れます。",
    "upscale_models": "Hires. fix の「アップスケーラー」で、拡大モデル(4x-UltraSharp など)を使うときだけ入れます。"
                      "Lanczos などで拡大するなら使いません。",
    "model_patches": "MOSS の Edit LoRA は、LoRA のフォルダの代わりにここへ入れても選べます。"
                     "LoRA のフォルダに入れているなら使いません。",
    "background_removal": "画像の合成で「背景を自動で消す」に使うモデル(birefnet.safetensors)を入れます。",
    "inpaint": "画像編集の「オブジェクト除去」の軽い方法(LaMa)に使うモデル(big-lama.pt)を入れます。"
               "ComfyUI の inpaint 系の追加ノードと同じ場所です。",
    "rvc": "RVC(ボイスチェンジ)の声のモデル(.pth)と、あれば .index を入れます。HuBERT・RMVPE は初めて使うときに自動でここへダウンロードされます。",
    "latent_upscale_models": "LTX-2.5 の動画を 2 倍にするモデル(ltx-2.5-latent-spatial-upscaler-x2)を入れます。"
                             "LTX-2.5 を使わないなら要りません。",
    "LLM": "物語を書く・文章を直すための AI のモデル(Qwen3.5-9B・Qwen3 Swallow など)を入れます。フォルダごと、または .gguf のファイルを入れると、ストーリーメイカーと文章編集の一覧に出ます。",
}
PAIR = ("checkpoints", "diffusion_models")
PAIR_LABEL = "チェックポイント・拡散モデル"
PAIR_HELP = ("SD1.5・SDXL・Illustrious のチェックポイントと、MOSS・Qwen Image・Anima・Krea2・FLUX.2/3 Klein・Wan2.2・LTX-2.5・Kandinsky 6・Prism-T8 などの拡散モデルを入れます。"
             "同じフォルダに一緒に入れてかまいません。追加したフォルダは、チェックポイントと拡散モデルの両方の選択肢に出ます"
             "(使わないほうの選択肢にも並びます)。Kandinsky 6 はフォルダごと(Kandinsky-6.0-…/transformer/…)入れます。")
MODEL_EXTS = (".safetensors", ".ckpt", ".pt", ".pth", ".bin", ".gguf", ".sft")
COUNT_LIMIT = 20000
SM_NAMES = {
    "checkpoints": ["StableDiffusion", "Checkpoints"],
    "loras": ["Lora", "Loras", "LyCORIS"],
    "vae": ["VAE"],
    "text_encoders": ["TextEncoders", "CLIP"],
    "diffusion_models": ["DiffusionModels", "Unet"],
    "upscale_models": ["ESRGAN", "RealESRGAN", "SwinIR", "UpscaleModels"],
    "model_patches": ["ModelPatches"],
}
_lock = threading.Lock()


def _ensure_extra_kinds():
    if "inpaint" not in folder_paths.folder_names_and_paths:
        folder_paths.folder_names_and_paths["inpaint"] = (
            [os.path.join(folder_paths.models_dir, "inpaint")], set(folder_paths.supported_pt_extensions))
    if "LLM" not in folder_paths.folder_names_and_paths:
        folder_paths.folder_names_and_paths["LLM"] = (
            [os.path.join(folder_paths.models_dir, "LLM")], {".gguf", ".safetensors", ".bin", ".json"})


_ensure_extra_kinds()


def _path():
    return os.path.join(_base_dir(), FILE)


def load():
    try:
        with open(_path(), "r", encoding="utf-8") as f:
            data = json.load(f)
    except Exception:
        data = {}
    if not isinstance(data, dict):
        data = {}
    out = {k: [p for p in data.get(k, []) if isinstance(p, str)] for k in KINDS}
    both = []
    for k in PAIR:
        both += [p for p in out[k] if p not in both]
    for k in PAIR:
        out[k] = list(both)
    return out


def _save(data):
    tmp = _path() + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    os.replace(tmp, _path())


def _invalidate(kind):
    try:
        folder_paths.filename_list_cache.pop(kind, None)
    except Exception:
        pass


def invalidate_all():
    for kind in list(KINDS) + ["unet", "clip"]:
        _invalidate(folder_paths.map_legacy(kind) if hasattr(folder_paths, "map_legacy") else kind)


def normalize(path):
    p = str(path or "").strip().strip('"').strip("'")
    if not p:
        raise ValueError(tr('フォルダのパスが空です'))
    return os.path.normpath(os.path.abspath(os.path.expanduser(p)))


def apply_all():
    for kind, paths in load().items():
        for p in paths:
            if os.path.isdir(p):
                folder_paths.add_model_folder_path(kind, p)
        _invalidate(kind)


def add(kind, path):
    if kind not in KINDS:
        raise ValueError(tr('種類が不正です'))
    p = normalize(path)
    if not os.path.isdir(p):
        raise ValueError(tr('フォルダが見つかりません: {p}', p=p))
    group = PAIR if kind in PAIR else (kind,)
    with _lock:
        data = load()
        for k in group:
            if p not in data[k]:
                data[k].append(p)
        _save(data)
    for k in group:
        folder_paths.add_model_folder_path(k, p)
        _invalidate(k)
    return p


def remove(kind, path):
    if kind not in KINDS:
        raise ValueError(tr('種類が不正です'))
    p = normalize(path)
    with _lock:
        data = load()
        if p not in data[kind]:
            raise ValueError(tr('このパネルで追加したフォルダだけ外せます'))
        for k in (PAIR if kind in PAIR else (kind,)):
            if p in data[k]:
                data[k].remove(p)
        _save(data)
    for k in (PAIR if kind in PAIR else (kind,)):
        try:
            paths = folder_paths.folder_names_and_paths[k][0]
            if p in paths:
                paths.remove(p)
        except Exception:
            pass
        _invalidate(k)


def _source(path, custom_paths):
    if path in custom_paths:
        return "custom"
    base = os.path.normcase(os.path.normpath(getattr(folder_paths, "base_path", "") or ""))
    p = os.path.normcase(os.path.normpath(path))
    if base and (p == base or p.startswith(base + os.sep)):
        return "default"
    return "extra"


def scan_models(path, limit=COUNT_LIMIT):
    n = direct = seen = 0
    skipped, more = {}, False
    top = os.path.normcase(os.path.normpath(path))
    try:
        for root, _dirs, files in os.walk(path, followlinks=True):
            here = os.path.normcase(os.path.normpath(root)) == top
            for f in files:
                seen += 1
                if f.lower().endswith(MODEL_EXTS):
                    n += 1
                    direct += here
                else:
                    ext = os.path.splitext(f)[1].lower()
                    skipped[ext] = skipped.get(ext, 0) + 1
                if seen >= limit:
                    more = True
                    break
            if more:
                break
    except Exception:
        pass
    return {"count": n, "direct": direct, "more": more,
            "skipped": sorted(([e, c] for e, c in skipped.items()), key=lambda x: -x[1])[:6]}


def count_models(path, limit=COUNT_LIMIT):
    d = scan_models(path, limit)
    return d["count"], d["more"]


def info(counts=True):
    custom = load()
    out = {}
    for kind, label in KINDS.items():
        try:
            paths = folder_paths.get_folder_paths(kind)
        except Exception:
            paths = []
        items, seen = [], {}
        for p in paths:
            if not os.path.isdir(p):
                continue
            real = os.path.realpath(p)
            key = os.path.normcase(real)
            if key in seen:
                it = seen[key]
                it["custom"] = it["custom"] or p in custom[kind]
                if p in custom[kind]:
                    it["registered"] = p
                continue
            it = {"path": real, "registered": p, "custom": p in custom[kind], "source": _source(p, custom[kind]),
                  "real": real if os.path.normcase(real) != os.path.normcase(os.path.abspath(p)) else ""}
            if counts:
                d = scan_models(real)
                it.update(count=d["count"], more=d["more"], direct=d["direct"], skipped=d["skipped"])
            seen[key] = it
            items.append(it)
        if counts:
            items.sort(key=lambda x: -x.get("count", 0))
        out[kind] = {"label": label, "help": KIND_HELP.get(kind, ""), "paths": items}
    return out


def info_merged(counts=True):
    d = info(counts)
    seen, paths = {}, []
    for kind in PAIR:
        for it in d[kind]["paths"]:
            key = os.path.normcase(it["path"])
            if key in seen:
                seen[key]["kinds"].append(kind)
                seen[key]["custom"] = seen[key]["custom"] or it["custom"]
                continue
            seen[key] = dict(it, kinds=[kind])
            paths.append(seen[key])
    if counts:
        paths.sort(key=lambda x: -x.get("count", 0))
    d[PAIR[0]] = {"label": PAIR_LABEL, "help": PAIR_HELP, "paths": paths}
    del d[PAIR[1]]
    return d


def _read_json(path):
    try:
        with open(path, "r", encoding="utf-8-sig") as f:
            data = json.load(f)
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def _sm_data_dir():
    here = os.path.abspath(getattr(folder_paths, "base_path", "") or os.getcwd())
    for _ in range(6):
        parent = os.path.dirname(here)
        if parent == here:
            break
        here = parent
        if os.path.isdir(os.path.join(here, "Packages")) and (
                os.path.isfile(os.path.join(here, "settings.json")) or os.path.isdir(os.path.join(here, "Models"))):
            return here
    return None


def _yaml_roots():
    path = os.path.join(os.path.abspath(getattr(folder_paths, "base_path", "") or os.getcwd()), "extra_model_paths.yaml")
    out = {}
    if not os.path.isfile(path):
        return out, None
    try:
        import yaml
        with open(path, "r", encoding="utf-8") as f:
            conf = yaml.safe_load(f) or {}
    except Exception:
        return out, path
    for key, sec in (conf.items() if isinstance(conf, dict) else []):
        if isinstance(sec, dict) and sec.get("base_path"):
            bp = os.path.expandvars(os.path.expanduser(str(sec["base_path"])))
            if not os.path.isabs(bp):
                bp = os.path.join(os.path.dirname(path), bp)
            out[str(key)] = os.path.normpath(bp)
    return out, path


def _same(a, b):
    try:
        return os.path.normcase(os.path.realpath(a)) == os.path.normcase(os.path.realpath(b))
    except Exception:
        return False


def _scan_sm_root(models):
    try:
        subdirs = {d.lower(): d for d in os.listdir(models) if os.path.isdir(os.path.join(models, d))}
    except Exception:
        subdirs = {}
    registered = {}
    for k in SM_NAMES:
        try:
            registered[k] = {os.path.normcase(os.path.realpath(p)) for p in folder_paths.get_folder_paths(k)}
        except Exception:
            registered[k] = set()
    found, missing = {}, {}
    for kind, names in SM_NAMES.items():
        for n in names:
            d = subdirs.get(n.lower())
            if not d:
                continue
            full = os.path.join(models, d)
            found.setdefault(kind, []).append(full)
            if os.path.normcase(os.path.realpath(full)) not in registered[kind]:
                missing.setdefault(kind, []).append(full)
    return found, missing


def _registered_sm_roots():
    names = {n.lower() for ns in SM_NAMES.values() for n in ns}
    comfy_models = os.path.join(getattr(folder_paths, "base_path", "") or os.getcwd(), "models")
    roots = []
    for kind in SM_NAMES:
        try:
            paths = folder_paths.get_folder_paths(kind)
        except Exception:
            paths = []
        for p in paths:
            if not os.path.isdir(p):
                continue
            real = os.path.realpath(p)
            if os.path.basename(os.path.normpath(real)).lower() in names:
                parent = os.path.dirname(os.path.normpath(real))
                if _same(parent, comfy_models):
                    continue
                if not any(_same(parent, r) for r in roots):
                    roots.append(parent)
    return roots


def find_stability_matrix():
    data_dir = _sm_data_dir()
    yaml_roots, yaml_file = _yaml_roots()
    override = None
    settings_file = None
    if data_dir:
        settings_file = os.path.join(data_dir, "settings.json")
        override = _read_json(settings_file).get("ModelDirectoryOverride") or None
    linked = _registered_sm_roots()
    if not data_dir and "stability_matrix" not in yaml_roots and not linked:
        return None
    candidates = []
    if "stability_matrix" in yaml_roots:
        candidates.append((yaml_roots["stability_matrix"], "yaml"))
    if override:
        candidates.append((os.path.normpath(override), "settings"))
    if data_dir:
        candidates.append((os.path.join(data_dir, "Models"), "default"))
    for r in linked:
        candidates.append((r, "linked"))
    roots = []
    for path, source in candidates:
        if any(_same(path, r["root"]) for r in roots):
            continue
        exists = os.path.isdir(path)
        found, missing = _scan_sm_root(path) if exists else ({}, {})
        real = os.path.realpath(path) if exists else path
        roots.append({"root": path, "real": real, "source": source, "exists": exists, "found": found,
                      "missing": missing,
                      "missing_detail": [{"kind": k, "label": KINDS.get(k, k), "path": os.path.realpath(x),
                                          "count": count_models(x)[0]}
                                         for k, xs in missing.items() for x in xs]})
    in_use = roots[0]["root"] if roots else None
    for r in roots:
        r["in_use"] = _same(r["root"], in_use) if in_use else False
        r["unused_default"] = r["source"] == "default" and bool(override) and not _same(r["root"], override)
    mismatch = bool(override and "stability_matrix" in yaml_roots and not _same(override, yaml_roots["stability_matrix"]))
    first = next((r for r in roots if r["exists"] and not r["unused_default"]), roots[0] if roots else None)
    return {
        "data_dir": data_dir, "settings_file": settings_file if settings_file and os.path.isfile(settings_file) else None,
        "settings_override": override, "yaml_file": yaml_file, "yaml_root": yaml_roots.get("stability_matrix"),
        "mismatch": mismatch, "roots": roots,
        "root": first["root"] if first else None, "found": first["found"] if first else {},
        "missing": first["missing"] if first else {},
    }


def add_stability_matrix(root=None):
    sm = find_stability_matrix()
    if not sm:
        raise ValueError(tr('StabilityMatrix のモデルフォルダが見つかりませんでした'))
    targets = [r for r in sm["roots"] if r["exists"] and (root is None and not r["unused_default"] or root is not None and _same(r["root"], root))]
    if root is None:
        targets = targets[:1]
    if not targets:
        raise ValueError(tr('そのフォルダは StabilityMatrix のモデルフォルダとして見つかりませんでした'))
    added = []
    for r in targets:
        for kind, paths in r["missing"].items():
            for p in paths:
                added.append(add(kind, p))
    return added


def known_folder(path):
    p = normalize(path)
    allowed = set()
    for kind in KINDS:
        try:
            for x in folder_paths.get_folder_paths(kind):
                allowed.add(os.path.normcase(os.path.normpath(x)))
                allowed.add(os.path.normcase(os.path.realpath(x)))
        except Exception:
            pass
    try:
        from . import media_dirs
        for x in media_dirs.all_paths():
            allowed.update({os.path.normcase(os.path.normpath(x)), os.path.normcase(os.path.realpath(x))})
    except Exception:
        pass
    inp = folder_paths.get_input_directory()
    allowed.update({os.path.normcase(os.path.normpath(inp)), os.path.normcase(os.path.realpath(inp))})
    try:
        for x in folder_paths.get_folder_paths("custom_nodes"):
            allowed.update({os.path.normcase(os.path.normpath(x)), os.path.normcase(os.path.realpath(x))})
    except Exception:
        pass
    fd = _font_dir()
    if fd:
        allowed.update({os.path.normcase(os.path.normpath(fd)), os.path.normcase(os.path.realpath(fd))})
    return p if os.path.normcase(p) in allowed else None


def _font_dir():
    try:
        from .videoedit import user_font_dir
        return user_font_dir()
    except Exception:
        return ""


def _under(a, b):
    a = os.path.normcase(os.path.realpath(a))
    b = os.path.normcase(os.path.realpath(b))
    return a == b or a.startswith(b.rstrip(os.sep) + os.sep)


def _launch(target):
    if sys.platform.startswith("win"):
        try:
            os.startfile(os.path.normpath(target))  # noqa: S606
        except OSError as e:
            raise ValueError(tr('エクスプローラーで開けませんでした({err}): {target}', err=e.strerror or e, target=target)) from e
    elif sys.platform == "darwin":
        subprocess.Popen(["open", target])
    else:
        subprocess.Popen(["xdg-open", target], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def open_folder(path, follow_links=True):
    p = known_folder(path)
    if not p:
        raise ValueError(tr('このフォルダは開けません'))
    real = os.path.realpath(p)
    target = real if follow_links and os.path.isdir(real) else p
    if not os.path.isdir(target):
        if _under(target, os.path.join(getattr(folder_paths, "base_path", "") or os.getcwd(), "models")) \
                or (_font_dir() and _under(target, _font_dir())):
            os.makedirs(target, exist_ok=True)
        else:
            raise ValueError(tr('フォルダがありません: {target}', target=target))
    _launch(target)
    return target

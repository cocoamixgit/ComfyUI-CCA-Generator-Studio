import hashlib
import json
import math
import os
import re
import struct

import torch

import comfy.lora
import comfy.lora_convert
import comfy.samplers
import comfy.utils
import folder_paths
import nodes as comfy_nodes

from .i18n import tr
from .prefix import expand_prefix
from .refer import USES as REFER_USES
from .specs import (
    ALL_WIDGETS, IMAGE_WIDGETS, LABELS, MODEL_TYPES, NONE, ROUTE_COUNT, TASKS_ALL, TYPE_INFO,
    VRAM_AUTO, VRAM_BALANCED, VRAM_FAST, VRAM_FULL, VRAM_LOW, VRAM_MODES,
    EDIT_FORMAT_AUTO, EDIT_FORMATS, HIRES_METHODS, REF_SIZE_AUTO, REF_SIZE_OLD, REF_SIZE_SAME, REF_SIZES,
    SIZE_MODE_KEEP, SIZE_MODE_SCALE, SIZE_MODES, RESIZE_CROP, RESIZE_FILL, RESIZE_JUST, RESIZE_KEEP, RESIZE_MODES,
    full_mask_if_empty, hires_supported, max_images, needs_image, ref_max_edge_enabled, resize_supported,
    scale_supported, size_step, uses_mask,
)

SAMPLERS = comfy.samplers.KSampler.SAMPLERS
SCHEDULERS = comfy.samplers.KSampler.SCHEDULERS
CATEGORY = "cca_generator"
INTERNAL_CATEGORY = "cca_generator/internal"


def _files(folder):
    try:
        return list(folder_paths.get_filename_list(folder))
    except Exception:
        return []


def _opts(spec, fallback):
    try:
        head = spec[0]
        if isinstance(head, (list, tuple)):
            return list(head)
        if head == "COMBO" and len(spec) > 1 and "options" in spec[1]:
            return list(spec[1]["options"])
    except Exception:
        pass
    return list(fallback)


def _core_combo(node_name, key, fallback, section="required"):
    try:
        types = comfy_nodes.NODE_CLASS_MAPPINGS[node_name].INPUT_TYPES()
        return _opts(types[section][key], fallback)
    except Exception:
        return list(fallback)


def _image_files():
    out = []
    try:
        from . import media_dirs
        if media_dirs.shows("images", "output"):
            d = folder_paths.get_output_directory()
            out += [f"{n} [output]" for n in media_dirs._scan(d, "images")]
        out += [f for f in media_dirs.list_images() if f not in out]
    except Exception:
        pass
    return out


SN_CORE_PREFIX = "Core | "


class SNCore:

    def __init__(self, model, clip, vae):
        self.model, self.clip, self.vae = model, clip, vae
        self._cca_sn_passes = 0


_SN_CORE_CACHE = {}


def _sn_keep_loras(u1, loras):
    try:
        setattr(u1, "_cca_sn_loras", list(loras))
    except Exception:  # noqa: BLE001
        pass


def sn_core_from_handle(u1):
    cks = [f for f in _sn_core_files() if "sensenova" in f.lower()]
    if not cks:
        return None
    loras = []
    have = set(_files("loras"))
    for l in getattr(u1, "_cca_sn_loras", None) or []:
        name = l["name"]
        if name not in have:
            name = "sensenova_u1.6_8b_mot_8step_lora_bf16.safetensors" if "8step" in name and "sensenova_u1.6_8b_mot_8step_lora_bf16.safetensors" in have else name
        loras.append((name, float(l["strength"])))
    key = (cks[0], tuple(loras))
    core = _SN_CORE_CACHE.get(key)
    if core is None:
        _SN_CORE_CACHE.clear()
        model, clip, vae = _sn_load_ckpt(cks[0], "SenseNova-U1.6")
        for name, st in loras:
            if name not in have:
                raise ValueError(tr("[SenseNova-U1.6] 自己修正(公式の方式)に使う LoRA {name} が models/loras にありません。"
                                    "Comfy-Org/SenseNova-U1(https://huggingface.co/Comfy-Org/SenseNova-U1/tree/main)の sensenova_u1.6_8b_mot_8step_lora_bf16.safetensors を models/loras に入れてください。", name=name))
            model = _call("LoraLoaderModelOnly", model=model, lora_name=name, strength_model=st)[0]
        core = _SN_CORE_CACHE[key] = SNCore(model, clip, vae)
    core._cca_sn_passes = int(getattr(u1, "_cca_sn_passes", 0) or 0)
    core._cca_ckpt = cks[0]
    return core


def _sn_load_ckpt(ckpt, mt):
    if ckpt in _files("checkpoints"):
        return _call("CheckpointLoaderSimple", ckpt_name=ckpt)[:3]
    _require_file(ckpt, "diffusion_models", LABELS["unet_name"], mt)
    import comfy.sd
    path = folder_paths.get_full_path("diffusion_models", ckpt)
    out = comfy.sd.load_checkpoint_guess_config(path, output_vae=True, output_clip=True,
                                                embedding_directory=folder_paths.get_folder_paths("embeddings"))
    return out[0], out[1], out[2]


def _load_sn_core(model_type, info, p, ckpt):
    mt = info["name"]
    model, clip, vae = _sn_load_ckpt(ckpt, mt)
    loras = _active_loras(p.get("loras"))
    if info["is_turbo"]:
        have = set(_files("loras"))
        name = p.get("turbo_lora_name")
        if name not in have:
            name = next((n for n in ("sensenova_u1.6_8b_mot_8step_lora_bf16.safetensors",) if n in have), name)
        _require_file(name, "loras", LABELS["turbo_lora_name"], mt, field="turbo_lora_name")
        loras = loras + [{"name": name, "strength": p["turbo_lora_strength"]}]
    for i, l in enumerate(loras, 1):
        _require_file(l["name"], "loras", f"LoRA {i}", mt)
        model = _call("LoraLoaderModelOnly", model=model, lora_name=l["name"], strength_model=float(l["strength"]))[0]
    core = SNCore(model, clip, vae)
    _sn_passes(core, p)
    return core, core, None, None, None


def _sn_core_files():
    fs = list(dict.fromkeys(list(_files("checkpoints")) + list(_files("diffusion_models"))))
    return sorted(fs, key=lambda f: (not re.search(r"sensenova", f.lower()), "int8" not in f.lower(), f))


def _sn_models():
    from .specs import SN_DEFAULT, SN_LIGHT
    vals = _core_combo("SenseNovaU1ModelLoader", "model_weights", [])
    out = [SN_DEFAULT] + SN_LIGHT
    try:
        from . import hf_fetch
        local = hf_fetch.folder_models()
    except Exception:  # noqa: BLE001
        local = []
    for v in list(vals) + local + [SN_CORE_PREFIX + f for f in sorted(_sn_core_files())]:
        if v not in out:
            out.append(v)
    return out


def choice_lists():
    vaes = _core_combo("VAELoader", "vae_name", _files("vae"))
    return dict(
        unets=[NONE] + _files("diffusion_models"),
        ckpts=[NONE] + _files("checkpoints"),
        clips=[NONE] + _files("text_encoders"),
        vaes=[NONE] + vaes,
        loras=[NONE] + _files("loras"),
        edit_loras=[NONE] + _files("loras") + [f for f in _files("model_patches")
                                               if f.lower().endswith(".safetensors") and f not in _files("loras")],
        upscalers=list(HIRES_METHODS) + _files("upscale_models"),
        latent_upscalers=[NONE] + _files("latent_upscale_models"),
        bg_models=_files("background_removal"),
        clip_visions=[NONE] + _files("clip_vision"),
        sn_models=_sn_models(),
        inpaint_models=_files("inpaint"),
        images=[NONE] + _image_files(),
        clip_types=_core_combo("CLIPLoader", "type", ["stable_diffusion"]),
        clip_devices=_core_combo("CLIPLoader", "device", ["default", "cpu"], section="optional"),
        dtypes=_core_combo("UNETLoader", "weight_dtype", ["default"]),
    )


def _call(node_name, **kwargs):
    cls = comfy_nodes.NODE_CLASS_MAPPINGS[node_name]
    inst = cls()
    result = getattr(inst, cls.FUNCTION)(**kwargs)
    if hasattr(result, "result"):
        result = result.result
    return result


def _on(name):
    return bool(name) and name != NONE


FOLDER_LABEL = {
    "checkpoints": "models/checkpoints", "diffusion_models": "models/diffusion_models",
    "text_encoders": "models/text_encoders", "vae": "models/vae", "loras": "models/loras",
    "latent_upscale_models": "models/latent_upscale_models",
    "clip_vision": "models/clip_vision", "background_removal": "models/background_removal",
}

NODE_INSTALL_HELP = {
    "Kandinsky6Sampler": (
        "Kandinsky 6 を使うには追加ノード「kandinsky6」が必要です。\n"
        "ComfyUI Manager の「Custom Nodes Manager」で kandinsky6(作者 kandinskylab)を検索してインストールし、"
        "ComfyUI を再起動してください。"),
    "PrismNativeSampler": (
        "Prism-T8 を使うには追加ノード「Comfyui-Prism-T8」(作者 T8mars)が必要です。\n"
        "ComfyUI Manager の検索には出ないことがあるので、パネルの ⚠ の「入れ方を見る」にある「手で入れる」の手順で入れ、"
        "ComfyUI を再起動してください。NVIDIA の GPU(CUDA)が必要です。"),
    "SenseNovaU1ModelLoader": (
        "SenseNova-U1.6 を使うには追加ノード「ComfyUI-SenseNova-U1」(作者 OpenSenseNova)が必要です。\n"
        "ComfyUI Manager の「Custom Nodes Manager」で ComfyUI-SenseNova-U1 を検索してインストールし、ComfyUI を再起動してください。"
        "モデルは初めて使うときに自動でダウンロードされます。"),
    "UnlimitedSVG_ImageToSVG": (
        'Unlimited-SVG を使うには追加ノード「ComfyUI-UnlimitedSVG」(作者 Nynxz)が必要です。\nComfyUI Manager の「Custom Nodes Manager」で ComfyUI-UnlimitedSVG を検索してインストールし、ComfyUI を再起動してください。モデル unlimited_svg_bf16.safetensors は models/text_encoders に入れます。'),
    "Trellis2Conditioning": (
        "TRELLIS.2 は ComfyUI 本体のノードを使います。ComfyUI を新しい版に更新してください。"),
    "IrodoriTTSGenerate": (
        "Irodori-TTS を使うには、必要な部品を入れる必要があります。\n"
        "モデル種別の下の「入れ方を見る」のコマンドを実行し、ComfyUI を再起動してください。"
        "モデルは初めて使うときに自動でダウンロードされます。"),
    "AILab_Qwen3TTSCustomVoice": (
        "Qwen3-TTS を使うには追加ノード「ComfyUI-QwenTTS」(作者 1038lab)が必要です。\n"
        "ComfyUI Manager の「Custom Nodes Manager」で ComfyUI-QwenTTS を検索してインストールし、ComfyUI を再起動してください。"
        "モデルは初めて使うときに自動でダウンロードされます。"),
    "LatentSyncNode": (
        "LatentSync 1.6 を使うには追加ノード「ComfyUI-LatentSyncWrapper」(作者 ShmuelRonen)が必要です。\n"
        "ComfyUI Manager の「Custom Nodes Manager」で LatentSyncWrapper を検索してインストールし、ComfyUI を再起動してください。"
        "モデル(ByteDance/LatentSync-1.6)は初めて使うときに自動でダウンロードされます。"),
    "FL_HeartMuLa_Sampler": (
        "HeartMuLa を使うには追加ノード「ComfyUI_FL-HeartMuLa」(作者 filliptm)が必要です。\n"
        "ComfyUI Manager の「Custom Nodes Manager」で FL-HeartMuLa を検索してインストールし、ComfyUI を再起動してください。"
        "モデルは初めて使うときに自動でダウンロードされます(models/heartmula)。"),
    "TextEncodeAceStepAudio1.5": (
        "ACE-Step 1.5 は ComfyUI 本体のノードを使います。この ComfyUI には無いので、ComfyUI を新しくしてください"
        "(ComfyUI Manager の「Update ComfyUI」など)。"),
}


def find_node(name):
    return comfy_nodes.NODE_CLASS_MAPPINGS.get(name) if name else None


NODE_ALIASES = {"SenseNovaU1ModelLoader": ("SenseNovaU1LocalLoader",)}


def node_installed(node_name):
    return not node_name or any(find_node(n) is not None for n in (node_name, *NODE_ALIASES.get(node_name, ())))


def call_node(name, **vals):
    import inspect
    cls = find_node(name)
    if cls is None:
        raise ValueError(tr("追加ノード {need} が必要です。", need=name))
    params = inspect.signature(cls.execute).parameters
    kw = {}
    try:
        types = cls.INPUT_TYPES()
    except Exception:  # noqa: BLE001
        types = {}
    for sec in ("required", "optional"):
        for k, spec in (types.get(sec) or {}).items():
            if k not in params or k in vals:
                continue
            opt = spec[1] if isinstance(spec, (list, tuple)) and len(spec) > 1 and isinstance(spec[1], dict) else {}
            if "default" in opt:
                kw[k] = opt["default"]
            elif isinstance(spec, (list, tuple)) and spec and isinstance(spec[0], (list, tuple)) and spec[0]:
                kw[k] = spec[0][0]
            elif opt.get("options"):
                kw[k] = opt["options"][0]
    kw.update({k: v for k, v in vals.items() if k in params})
    r = cls.execute(**kw)
    return r.result if hasattr(r, "result") else r


def missing_node_text(need):
    text = tr(NODE_INSTALL_HELP.get(need) or "追加ノード {need} が必要です。", need=need)
    try:
        from .addons import ADDONS
        folder = (ADDONS.get(need) or {}).get("folder")
        found = [os.path.join(d, n) for d in folder_paths.get_folder_paths("custom_nodes") if os.path.isdir(d)
                 for n in os.listdir(d) if folder and n.lower() == folder.lower()]
        from .addons import clone_cmd, core_ready, core_update_cmd
        if not found and clone_cmd(need):
            # the command with the real place of this ComfyUI (the same command as in "How to install")
            text += "\n" + tr('入れるときは、コマンドプロンプト(ターミナル)で次を実行し、ComfyUI を再起動してください。\n{cmd}', cmd=clone_cmd(need))
        elif found and (ADDONS.get(need) or {}).get("core") and not core_ready(need):
            text = tr('追加ノードのフォルダはありますが({path})、ComfyUI が古いため読み込めていません(この追加ノードは新しい ComfyUI の機能を使います)。ComfyUI を止めて、コマンドプロンプト(ターミナル)で次を実行し、ComfyUI を最新にしてから起動し直してください(StabilityMatrix で入れたときは、ComfyUI のカードの更新ボタンで更新します)。\n{cmd}', path=found[0], cmd=core_update_cmd())
        elif found:
            text = tr("追加ノードのフォルダはありますが({path})、ノード {need} を読み込めていません。"
                      "ComfyUI の起動ログで、このフォルダの行とその前後に出ている警告・エラーを確かめてください"
                      "(追加ノードが使うパッケージが足りないと、こうなります)。", path=found[0], need=need)
    except Exception:  # noqa: BLE001
        pass
    return text


def require_node(model_type):
    need = TYPE_INFO[model_type].get("needs_node")
    if need and not node_installed(need):
        raise ValueError(f"[{model_type}] " + missing_node_text(need))


def _guide_text(model_type, field):
    try:
        from . import model_guide
        t = model_guide.missing_help(model_type, TYPE_INFO.get(model_type), field, tr)
    except Exception:
        t = ""
    return ("\n\n" + t) if t else ""


def _require_file(name, folder, label, model_type, field=None):
    label = label.replace("((none)でオフ)", "").strip()
    if not _on(name):
        raise ValueError(tr('[{model_type}] {label} が未選択です。パネルでファイルを選んでください。', model_type=model_type, label=tr(label)))
    if folder == "vae" and name in _core_combo("VAELoader", "vae_name", []):
        return
    if folder_paths.get_full_path(folder, name) is None:
        try:
            where = "\n".join("  " + d for d in folder_paths.get_folder_paths(folder))
        except Exception:
            where = "  ComfyUI/" + FOLDER_LABEL.get(folder, folder)
        try:
            from . import model_dirs
            ps = (model_dirs.info().get(folder) or {}).get("paths") or []
            if ps:
                where = "\n".join(f"  {x['path']}" + (f"  ({tr('{n} 個', n=x['count'])})" if x.get("count") is not None else "") for x in ps)
        except Exception:
            pass
        where += "\n" + tr("入れたら一番上の 🔄 を押してください。")
        raise ValueError(
            tr('[{model_type}] {label} のファイルが見つかりません: {name}\n入れる場所({label}):\n{where}', model_type=model_type, label=tr(label), name=name, where=where) + _guide_text(model_type, field))
    check_not_broken(name, folder_paths.get_full_path(folder, name), label, model_type)


KNOWN_BROKEN = {
    "flux-object-remove-lora.safetensors": "kDEkt5q7tDLKOpQJIVMPx_pytorch_lora_weights_comfy_converted.safetensors",
}
_problem_cache = {}


def file_problem(path):
    if not path or not str(path).lower().endswith(".safetensors"):
        return None
    try:
        st = os.stat(path)
    except OSError:
        return None
    key = (str(path), st.st_size, st.st_mtime_ns)
    if key in _problem_cache:
        return _problem_cache[key]
    res = None
    try:
        with open(path, "rb") as f:
            head = f.read(8)
            n = struct.unpack("<Q", head)[0] if len(head) == 8 else 0
            if n < 2 or 8 + n > st.st_size:
                res = {"size": st.st_size, "need": None}
            else:
                hdr = json.loads(f.read(n).decode("utf-8"))
                end = max((int(v["data_offsets"][1]) for k, v in hdr.items()
                           if k != "__metadata__" and isinstance(v, dict) and "data_offsets" in v), default=0)
                if 8 + n + end > st.st_size:
                    res = {"size": st.st_size, "need": 8 + n + end}
    except OSError:
        res = None
    except (ValueError, KeyError, TypeError, IndexError, UnicodeDecodeError):
        res = {"size": st.st_size, "need": None}
    _problem_cache[key] = res
    return res


def _mb(n):
    return f"{n / 1048576:.1f} MB"


def broken_message(name, path, prob, label, model_type):
    base = os.path.basename(str(name).replace("\\", "/"))
    if prob.get("need"):
        msg = tr('[{model_type}] {label} のファイルが壊れています(途中で切れています): {name}\n大きさ {size}(本来は {need})。ダウンロードかコピーが途中で止まった可能性があります。もう一度ダウンロードしてください。\n{path}',
                 model_type=model_type, label=tr(label), name=name, size=_mb(prob["size"]), need=_mb(prob["need"]), path=path)
    else:
        msg = tr('[{model_type}] {label} のファイルが壊れています(中身が読めません): {name}\nもう一度ダウンロードしてください。\n{path}',
                 model_type=model_type, label=tr(label), name=name, path=path)
    better = KNOWN_BROKEN.get(base.lower())
    if better:
        msg += "\n" + tr('このファイルは配布元の時点で途中までしか入っていません。同じ配布ページの {better} を入れて、そちらを選んでください。', better=better)
    return msg


def check_not_broken(name, path, label, model_type):
    prob = file_problem(path)
    if prob:
        raise ValueError(broken_message(name, path, prob, label.replace("((none)でオフ)", "").strip(), model_type))


def _lora_path(name, folders):
    for folder in folders:
        try:
            path = folder_paths.get_full_path(folder, name)
        except Exception:
            path = None
        if path:
            return path
    return None


def _read_lora(path):
    try:
        sd, meta = comfy.utils.load_torch_file(path, safe_load=True, return_metadata=True)
    except TypeError:
        sd, meta = comfy.utils.load_torch_file(path, safe_load=True), None
    return sd, (meta or {})


def _moss_edit_patch_to_lora(sd, meta):
    try:
        cfg = json.loads(meta.get("adapter_config", "{}"))
    except Exception:
        return None
    if cfg.get("format") != "moss-edit-lora":
        return None
    lora = {}
    for target, spec in cfg.get("modules", {}).items():
        prefix = "diffusion_model." + target
        if target + ".lora_A" not in sd or target + ".lora_B" not in sd:
            raise ValueError(tr('MOSS Edit パッチの中身が設定と一致しません: {target}', target=target))
        lora[prefix + ".lora_A.weight"] = sd[target + ".lora_A"]
        lora[prefix + ".lora_B.weight"] = sd[target + ".lora_B"]
        lora[prefix + ".alpha"] = torch.tensor(float(spec["alpha"]))
    return lora


def lora_format(name, folders=("loras",)):
    return lora_format_info(name, folders)[0]


def lora_format_info(name, folders=("loras",)):
    path = _lora_path(name, folders) if _on(name) else None
    if not path:
        return None, "ファイルが見つかりません"
    meta = {}
    try:
        from safetensors import safe_open
        with safe_open(path, framework="pt", device="cpu") as f:
            meta = f.metadata() or {}
    except Exception:
        meta = {}
    base = os.path.basename(str(name)).lower()
    hq = bool(re.search(r"arm_?v\d|edit[_-]?hq|hq[_-]?edit|moss[_-]?image[_-]?edit[_-]?hq", base))
    try:
        packed = json.loads(meta.get("adapter_config", "{}") or "{}").get("format") == "moss-edit-lora"
    except Exception:
        packed = False
    if packed and hq:
        return "ai-toolkit-packed", "MOSS-Image-Edit-HQ を chinoll 形式に詰め直したファイル。学習は ai-toolkit なので ai-toolkit で読みます"
    if packed:
        return "moss-edit", "chinoll 版の配布形式(adapter_config)"
    if any("ai-toolkit" in str(v).lower() or "ai_toolkit" in str(v).lower() for v in meta.values()):
        return "ai-toolkit", "ai-toolkit で学習(ファイル内の記録)"
    if hq:
        return "ai-toolkit", "MOSS-Image-Edit-HQ 系(armV3・V5・V7 など)のファイル名"
    if re.search(r"chinoll|moss[_-]?image[_-]?edit[_-]?lora|^moss[_-]?image[_-]?edit\.safetensors$|adapter_model", base):
        return "chinoll", "chinoll 版(公式 rank64 など)のファイル名"
    return "standard", "形式の記録なし"


def apply_lora(model, clip, name, strength_model, strength_clip, label, model_type,
               folders=("loras",)):
    strength_model = float(strength_model)
    strength_clip = float(strength_clip) if clip is not None else 0.0
    if not _on(name) or (strength_model == 0.0 and strength_clip == 0.0):
        return model, clip
    path = _lora_path(name, folders)
    if path is None:
        _require_file(name, folders[0], label, model_type)
    check_not_broken(name, path, label, model_type)
    sd, meta = _read_lora(path)
    converted = _moss_edit_patch_to_lora(sd, meta)
    if converted is not None:
        sd = converted
        clip, strength_clip = None, 0.0
    key_map = comfy.lora.model_lora_keys_unet(model.model, {})
    if clip is not None:
        key_map = comfy.lora.model_lora_keys_clip(clip.cond_stage_model, key_map)
    sd = comfy.lora_convert.convert_lora(sd)
    loaded = comfy.lora.load_lora(sd, key_map, log_missing=False)
    new_model, new_clip = model, clip
    applied = set()
    if strength_model != 0.0:
        new_model = model.clone()
        applied |= set(new_model.add_patches(loaded, strength_model))
    if clip is not None and strength_clip != 0.0:
        new_clip = clip.clone()
        applied |= set(new_clip.add_patches(loaded, strength_clip))
    if not applied:
        raise ValueError(
            tr('[{model_type}] {label}「{name}」をこのモデルに掛けられませんでした(一致する重みが 0 個)。\nモデルの種類と LoRA が合っていないか、ComfyUI の LoRA ローダーが読めない形式です。', model_type=model_type, label=tr(label), name=name))
    if converted is not None and len(applied) < len(loaded):
        raise ValueError(tr('[{model_type}] {label}「{name}」の一部の重みを掛けられませんでした。ComfyUI を更新してください。', model_type=model_type, label=tr(label), name=name))
    return new_model, new_clip


def _lora_only(model, name, strength, label, model_type, folders=("loras",)):
    return apply_lora(model, None, name, strength, 0.0, label, model_type, folders)[0]


def parse_loras(value):
    if isinstance(value, list):
        items = value
    else:
        text = str(value or "").strip()
        if not text:
            return []
        try:
            items = json.loads(text)
        except Exception as e:
            raise ValueError(tr('LoRA 一覧の形式が正しくありません: {e}', e=e)) from e
    if not isinstance(items, list):
        raise ValueError(tr('LoRA 一覧の形式が正しくありません(リストではありません)'))
    out = []
    for it in items:
        if not isinstance(it, dict):
            continue
        name = str(it.get("name") or NONE)
        try:
            strength = float(it.get("strength", 1.0))
            clip = float(it.get("clip", strength))
        except (TypeError, ValueError):
            strength, clip = 1.0, 1.0
        target = it.get("target") if it.get("target") in ("both", "high", "low") else "both"
        out.append(dict(name=name, strength=strength, clip=clip, target=target,
                        on=bool(it.get("on", True))))
    return out


def _active_loras(value):
    return [l for l in parse_loras(value) if l["on"] and _on(l["name"])]


def _type_info(model_type, task):
    info = TYPE_INFO.get(model_type)
    if info is None:
        raise ValueError(tr('未対応のモデル種別です: {model_type}', model_type=model_type))
    if task not in info["tasks"]:
        raise ValueError(
            tr('[{model_type}] はタスク {task} に対応していません(対応: {tasks})。', model_type=model_type, task=task, tasks=', '.join(info['tasks'])))
    return info


SN_PKG = "sensenova-u1 @ https://github.com/OpenSenseNova/SenseNova-U1/archive/refs/tags/comfyui-v0.3.0.tar.gz"
SN_DEPS = {"accelerate": "accelerate>=1.1,<2", "sentencepiece": "sentencepiece", "httpx": "httpx>=0.27,<1",
           "safetensors": "safetensors>=0.4.3,<1", "huggingface_hub": "huggingface-hub>=0.34,<2"}
PIP_NAMES = {"PIL": "pillow", "cv2": "opencv-python", "yaml": "pyyaml", "sklearn": "scikit-learn", "huggingface_hub": "huggingface-hub"}


def _ver(name):
    try:
        from importlib.metadata import version
        return tuple(int(x) for x in re.findall(r"\d+", version(name))[:3])
    except Exception:  # noqa: BLE001
        return None


def sn_pe_clip_for(name, task):
    name = str(name or "")
    want, other = ("pe_i2i", "pe_t2i") if task == "I2I" else ("pe_t2i", "pe_i2i")
    if other in name:
        alt = name.replace(other, want)
        if alt in set(_files("text_encoders")):
            return alt
    return name


def _sn_passes(u1, p):
    try:
        n = max(0, min(5, int(p.get("sn_passes") or 0)))
    except (TypeError, ValueError):
        n = 0
    try:
        setattr(u1, "_cca_sn_passes", n)
    except Exception:  # noqa: BLE001
        pass
    pe = None
    if p.get("sn_pe"):
        mt = p.get("model_type")
        name = sn_pe_clip_for(p.get("clip_name"), p.get("task"))
        _require_file(name, "text_encoders", LABELS["clip_name"], mt, field="clip_name")
        pe = str(name)
    try:
        setattr(u1, "_cca_sn_pe", pe)
    except Exception:  # noqa: BLE001
        pass


def _sn_pkg():
    import inspect
    try:
        cls = find_node("SenseNovaU1ModelLoader") or find_node("SenseNovaU1LocalLoader")
        req = os.path.join(os.path.dirname(inspect.getfile(cls)), "requirements.txt")
        for line in open(req, encoding="utf-8"):
            line = line.strip()
            if line.lower().startswith("sensenova-u1"):
                return line
    except Exception:  # noqa: BLE001
        pass
    return SN_PKG


def _sn_ready(model_type, gguf):
    import importlib
    import importlib.util
    from . import addons
    if os.environ.get("SENSENOVA_U1_SRC"):
        return
    py = addons._q(addons.environment()["python"])
    head = tr("[{model_type}] 追加ノード ComfyUI-SenseNova-U1 が使うパッケージが足りません。"
              "ComfyUI を止めてから、次のコマンドで入れて、ComfyUI を起動し直してください(torch などは今のまま変わりません):",
              model_type=model_type)
    cmds = []
    if importlib.util.find_spec("sensenova_u1") is None:
        cmds.append(f'{py} -m pip install --no-deps "{_sn_pkg()}"')
    deps = [spec for mod, spec in SN_DEPS.items() if importlib.util.find_spec(mod) is None]
    tv, torch_v = _ver("transformers"), _ver("torch") or (0,)
    tf_spec = "transformers>=4.57.1,<6" if torch_v >= (2, 10) else "transformers>=4.57.1,<5"
    if tv is None or tv < (4, 57, 1):
        deps.append(tf_spec)
    if gguf:
        deps += [spec for mod, spec in (("gguf", "gguf>=0.10.0"), ("diffusers", "diffusers>=0.30.0")) if importlib.util.find_spec(mod) is None]
    if deps:
        cmds.append(f"{py} -m pip install " + " ".join(f'"{d}"' for d in deps))
    if cmds:
        raise ValueError(head + "\n" + "\n".join(cmds))
    try:
        for m in ("sensenova_u1", "sensenova_u1.utils", "sensenova_u1.models.neo_unify.utils"):
            importlib.import_module(m)
    except Exception as e:  # noqa: BLE001
        miss = (getattr(e, "name", "") or "").split(".")[0] if isinstance(e, ModuleNotFoundError) else ""
        if miss:
            raise ValueError(head + "\n" + f"{py} -m pip install {PIP_NAMES.get(miss, miss)}") from e
        pkg = ""
        try:
            import traceback
            for fr in reversed(traceback.extract_tb(e.__traceback__)):
                f = fr.filename.replace("\\", "/")
                if "site-packages/" in f:
                    name = f.split("site-packages/", 1)[1].split("/", 1)[0]
                    if name not in ("torch", "importlib"):
                        pkg = name
                        break
        except Exception:  # noqa: BLE001
            pass
        tver = ".".join(map(str, torch_v))
        fix = {"torchao": f"{py} -m pip install torchao==0.15.0 --no-deps",
               "transformers": f'{py} -m pip install "{tf_spec}"'}.get(pkg)
        if fix:
            raise ValueError(tr("[{model_type}] 今の torch({torch})に合わない版の {pkg} が入っているため、sensenova-u1 を読み込めません: {err}\n"
                                "ComfyUI を止めてから、次のコマンドで torch に合う版にして、ComfyUI を起動し直してください:\n{cmd}",
                                model_type=model_type, pkg=pkg, torch=tver, err=f"{type(e).__name__}: {e}", cmd=fix)) from e
        if pkg:
            raise ValueError(tr("[{model_type}] {pkg} が今の torch({torch})に合わないため、sensenova-u1 を読み込めません: {err}\n"
                                "{pkg} を今の torch に合う版にしてください(ほかの追加ノードが新しい版を入れた可能性があります)。",
                                model_type=model_type, pkg=pkg, torch=tver, err=f"{type(e).__name__}: {e}")) from e
        raise ValueError(tr("[{model_type}] 追加ノード ComfyUI-SenseNova-U1 が使うパッケージ sensenova-u1 を読み込めませんでした: {err}",
                            model_type=model_type, err=f"{type(e).__name__}: {e}")) from e
    if find_node("SenseNovaU1ModelLoader") is not None:
        try:
            import inspect
            from sensenova_u1.utils import load_model_and_tokenizer
            ok = "model_resources" in inspect.signature(load_model_and_tokenizer).parameters
        except Exception:  # noqa: BLE001
            ok = True
        if not ok:
            raise ValueError(tr("[{model_type}] 入っている sensenova-u1 が古く、追加ノード ComfyUI-SenseNova-U1 に合いません。"
                                "ComfyUI を止めてから、次のコマンドで追加ノードに合う版にして、ComfyUI を起動し直してください(torch などは今のまま変わりません):\n{cmd}",
                                model_type=model_type, cmd=f'{py} -m pip install --no-deps --force-reinstall "{_sn_pkg()}"'))


_VRAM_BASE = {}


def apply_vram_mode(mode):
    try:
        import comfy.model_management as mm
    except Exception:  # noqa: BLE001
        return
    if not _VRAM_BASE:
        _VRAM_BASE.update(state=getattr(mm, "vram_state", None), streams=getattr(mm, "NUM_STREAMS", None),
                          reserve=getattr(mm, "EXTRA_RESERVED_VRAM", None))
    st = getattr(mm, "VRAMState", None)
    base = _VRAM_BASE
    state, streams, reserve = base.get("state"), base.get("streams"), base.get("reserve")
    gb = 1024 * 1024 * 1024
    if mode == VRAM_FULL and st:
        state = st.HIGH_VRAM
    elif mode == VRAM_FAST and st:
        state, streams = st.NORMAL_VRAM, max(1, streams or 0)
    elif mode == VRAM_BALANCED and st:
        state, streams, reserve = st.LOW_VRAM, max(1, streams or 0), max(reserve or 0, gb)
    elif mode == VRAM_LOW and st:
        state, streams, reserve = st.LOW_VRAM, 0, max(reserve or 0, 2 * gb)
    for k, v in (("vram_state", state), ("NUM_STREAMS", streams), ("EXTRA_RESERVED_VRAM", reserve)):
        if v is not None and hasattr(mm, k):
            setattr(mm, k, v)
    if base.get("last", VRAM_AUTO) != mode:
        base["last"] = mode
        try:
            mm.unload_all_models()
        except Exception:  # noqa: BLE001
            pass


# NOTICE (Apache-2.0 §4): The VRAM mode handling below follows vram_mode in local_pipeline.py of
# OpenSenseNova/ComfyUI-SenseNova-U1 (Apache-2.0, see LICENSE-SenseNova-U1). Modified.
SN_VRAM_MODES = (VRAM_FULL, VRAM_FAST, VRAM_BALANCED, VRAM_LOW)


def _sn_vram_kw(node_name, p):
    mode = str(p.get("vram_mode") or VRAM_AUTO)
    if mode not in SN_VRAM_MODES:
        return {}
    try:
        spec = ((find_node(node_name).INPUT_TYPES().get("required") or {}).get("vram_mode"))
        opts = spec[0] if isinstance(spec, (list, tuple)) and spec and isinstance(spec[0], (list, tuple)) else None
        if opts is None and isinstance(spec, (list, tuple)) and len(spec) > 1 and isinstance(spec[1], dict):
            opts = spec[1].get("options")
        if opts is not None and mode not in opts:
            print(f"[CCA Generator] 追加ノードの vram_mode に「{mode}」が無いため、既定のままにします(選べる値: {list(opts)})")
            return {}
        if spec is None and "vram_mode" not in ((find_node(node_name).INPUT_TYPES().get("optional")) or {}):
            return {}
    except Exception:  # noqa: BLE001
        pass
    print(f"[CCA Generator] SenseNova-U1.6 の VRAM モード: {mode}")
    return {"vram_mode": mode}


def load_models(model_type, task, p):
    """(model, model_low, clip, vae, audio_vae)"""
    info = _type_info(model_type, task)
    if info["loader"] != "sn" or str(p.get("unet_name") or "").startswith(SN_CORE_PREFIX):
        apply_vram_mode(p.get("vram_mode") or VRAM_AUTO)
    mt = info["name"]
    loader = info["loader"]

    if loader == "sn" and str(p.get("unet_name") or "").startswith(SN_CORE_PREFIX):
        return _load_sn_core(model_type, info, p, str(p["unet_name"])[len(SN_CORE_PREFIX):].strip())

    if loader == "sn":
        loras = _active_loras(p.get("loras"))
        n_loras = len(loras) + (1 if info["is_turbo"] else 0)
        if n_loras and (n_loras > 1 or str(p["unet_name"]).lower().endswith(".gguf")):
            ck = next((f for f in _sn_core_files() if "sensenova" in f.lower()), None)
            if ck:
                print(f"[CCA Generator] SenseNova-U1.6: 追加ノードでは読めない LoRA の組み合わせなので、Core 方式(models/checkpoints/{ck})で読み込みます")
                return _load_sn_core(model_type, info, p, ck)
        require_node(model_type)
        if info["is_turbo"]:
            _require_file(p["turbo_lora_name"], "loras", LABELS["turbo_lora_name"], mt, field="turbo_lora_name")
            loras = [{"name": p["turbo_lora_name"], "strength": p["turbo_lora_strength"]}] + loras
        for i, l in enumerate(loras, 1):
            _require_file(l["name"], "loras", f"LoRA {i}", mt)
        kw = {"lora_name": loras[0]["name"], "lora_strength": float(loras[0]["strength"])} if loras else {}
        from . import hf_fetch
        weights = hf_fetch.link_folder(str(p["unet_name"]))
        gguf = weights.lower().endswith(".gguf")
        from . import hf_fetch
        if find_node("SenseNovaU1ModelLoader") is None:
            local = weights.startswith(hf_fetch.LOCAL_PREFIX)
            path = os.path.join(hf_fetch.sensenova_dir(), weights[len(hf_fetch.LOCAL_PREFIX):].strip()) if local else ""
            what = ("Turbo(8 ステップの LoRA)" if info["is_turbo"] else "LoRA") if loras else "GGUF の版" if gguf else \
                "このモデル" if (local and not os.path.isdir(path)) or (not local and weights.count("/") > 1) else ""
            if what:
                raise ValueError(tr('[{model_type}] {what}は、追加ノード ComfyUI-SenseNova-U1 の 0.3.0 以降で使えます(今入っているのは古い版です)。ComfyUI Manager などで追加ノードを更新して、ComfyUI を起動し直してください。', model_type=mt, what=tr(what)))
            _sn_ready(mt, False)
            if local:
                model_path = path
            else:
                hf_fetch.prepare(weights, mt)
                model_path = weights[len(hf_fetch.HF_PREFIX):].strip()
            u1 = call_node("SenseNovaU1LocalLoader", model_path=model_path, gguf_checkpoint="", **_sn_vram_kw("SenseNovaU1LocalLoader", p))[0]
            _sn_passes(u1, p)
            _sn_keep_loras(u1, loras)
            return u1, u1, None, None, None
        _sn_ready(mt, gguf)
        weights = hf_fetch.prepare(weights, mt)
        u1 = call_node("SenseNovaU1ModelLoader", model_weights=weights, **kw, **_sn_vram_kw("SenseNovaU1ModelLoader", p))[0]
        _sn_passes(u1, p)
        _sn_keep_loras(u1, loras)
        return u1, u1, None, None, None

    if loader == "prism":
        return _load_prism(mt, p)

    if loader == "ckpt":
        _require_file(p["ckpt_name"], "checkpoints", LABELS["ckpt_name"], mt, field="ckpt_name")
        loras = _active_loras(p.get("loras"))
        for i, l in enumerate(loras, 1):
            _require_file(l["name"], "loras", f"LoRA {i}", mt)
        model, clip, vae = _call("CheckpointLoaderSimple", ckpt_name=p["ckpt_name"])[:3]
        for i, l in enumerate(loras, 1):
            model, clip = apply_lora(model, clip, l["name"], l["strength"], l["clip"], f"LoRA {i}", mt)
        return model, model, clip, vae, vae

    require_node(model_type)
    _require_file(p["clip_name"], "text_encoders", LABELS["clip_name"], mt, field="clip_name")
    if loader == "k6":
        _require_file(p.get("clip_name_2"), "text_encoders", LABELS["clip_name_2"], mt, field="clip_name_2")
    _require_file(p["vae_name"], "vae", LABELS["vae_name"], mt, field="vae_name")
    if info["loader"] == "wan14":
        _require_file(p["wan_high_unet"], "diffusion_models", LABELS["wan_high_unet"], mt, field="wan_high_unet")
        _require_file(p["wan_low_unet"], "diffusion_models", LABELS["wan_low_unet"], mt, field="wan_low_unet")
    else:
        _require_file(p["unet_name"], "diffusion_models", LABELS["unet_name"], mt, field="unet_name")
    if info["audio_vae"]:
        _require_file(p["audio_vae_name"], "vae", LABELS["audio_vae_name"], mt, field="audio_vae_name")
    loras = _active_loras(p.get("loras"))
    for i, l in enumerate(loras, 1):
        _require_file(l["name"], "loras", f"LoRA {i}", mt)

    if loader == "k6":
        clip = _call("DualCLIPLoader", clip_name1=p["clip_name"], clip_name2=p["clip_name_2"],
                     type="kandinsky5", device=p["clip_device"])[0]
    else:
        clip = _call("CLIPLoader", clip_name=p["clip_name"], type=p["clip_type"],
                     device=p["clip_device"])[0]
    vae = _call("VAELoader", vae_name=p["vae_name"])[0]
    if loader == "k6":
        audio_vae = k6_audio_vae(mt, p["unet_name"])
    else:
        audio_vae = _call("VAELoader", vae_name=p["audio_vae_name"])[0] if info["audio_vae"] else vae

    if loader == "wan14":
        high = _call("UNETLoader", unet_name=p["wan_high_unet"], weight_dtype=p["unet_dtype"])[0]
        low = _call("UNETLoader", unet_name=p["wan_low_unet"], weight_dtype=p["unet_dtype"])[0]
        if info["is_turbo"]:
            high = _lora_only(high, p["turbo_lora_name"], p["turbo_lora_strength"],
                              LABELS["turbo_lora_name"], mt)
            low = _lora_only(low, p["turbo_lora_low_name"], p["turbo_lora_strength"],
                             LABELS["turbo_lora_low_name"], mt)
        for i, l in enumerate(loras, 1):
            if l["target"] in ("both", "high"):
                high = _lora_only(high, l["name"], l["strength"], f"LoRA {i}", mt)
            if l["target"] in ("both", "low"):
                low = _lora_only(low, l["name"], l["strength"], f"LoRA {i}", mt)
        return high, low, clip, vae, audio_vae

    model = _call("UNETLoader", unet_name=p["unet_name"], weight_dtype=p["unet_dtype"])[0]
    if info["is_turbo"]:
        model = _lora_only(model, p["turbo_lora_name"], p["turbo_lora_strength"],
                           LABELS["turbo_lora_name"], mt)
    for i, l in enumerate(loras, 1):
        model = _lora_only(model, l["name"], l["strength"], f"LoRA {i}", mt)
    if info["base"] == "MOSS" and task == "I2I":
        model = _lora_only(model, p["edit_lora_name"], p["edit_lora_strength"],
                           LABELS["edit_lora_name"], mt, folders=("loras", "model_patches"))
    if info["base"] == "MiniMax-H3-Image" and info["is_turbo"]:
        model = minimax_image_turbo_shift(model)
    return model, model, clip, vae, audio_vae


class PrismBundle:
    """Prism-T8 の部品一式(追加ノード Comfyui-Prism-T8 のパイプライン)と、VRAM の補い方。accel は Turbo(FreeVideo)の設定"""

    def __init__(self, pipeline, offload="block", tiling=False, accel=None):
        self.pipeline, self.offload, self.tiling, self.accel = pipeline, offload, tiling, accel


PRISM_QUALITIES = ("High", "Standard", "Light", "Max")


def _prism_budget(p):
    """Turbo の GPU / パソコンのメモリの上限(GiB)。0 は自動: GPU は全体の 3/4、パソコンのメモリは空きの 6 割"""
    gpu, cpu = float(p.get("gpu_gb") or 0), float(p.get("cpu_gb") or 0)
    if gpu <= 0:
        try:
            gpu = torch.cuda.mem_get_info()[1] / 2 ** 30 * 0.75
        except Exception:  # noqa: BLE001
            gpu = 18.0
    if cpu <= 0:
        try:
            import psutil
            cpu = psutil.virtual_memory().available / 2 ** 30 * 0.6
        except Exception:  # noqa: BLE001
            cpu = 20.0
    return min(192.0, max(4.0, round(gpu * 2) / 2)), min(512.0, max(8.0, float(round(cpu))))


# 映像の High-Noise のファイル名から、同じ組のほかのファイル名を作る(prism_alpha_video_dit_… → prism_alpha_audio_dit_… など)
PRISM_SIBLINGS = (("video_dit_2", "PrismLowNoiseDiTLoader", "映像の Low-Noise"),
                  ("audio_dit", "PrismAudioDiTLoader", "音声"),
                  ("dual_tower_bridge", "PrismBridgeLoader", "映像と音声のつなぎ"))
# VRAM の補い方 → 追加ノードの offload(block: 少しずつ GPU に載せる / cpu: 文字と VAE を CPU に置く / none: すべて GPU)
PRISM_OFFLOAD = {VRAM_FULL: ("none", False), VRAM_FAST: ("cpu", False), VRAM_BALANCED: ("block", False),
                 VRAM_LOW: ("block", True)}


def _prism_sibling(main, token, label, model_type):
    rel = str(main).replace("\\", "/")
    d, b = (rel.rsplit("/", 1) if "/" in rel else ("", rel))
    if "video_dit" not in b or "video_dit_2" in b:
        raise ValueError(tr("[{model_type}] 「{field}」には、映像の High-Noise のファイル(名前に video_dit が入り、video_dit_2 ではないもの。"
                            "例: prism_alpha_video_dit_int8_convrot.safetensors)を選んでください。",
                            model_type=model_type, field=tr(LABELS["unet_name"])))
    want = b.replace("video_dit", token, 1)
    names = [n for n in folder_paths.get_filename_list("diffusion_models")]
    hit = next((n for n in names if n.replace("\\", "/") == (f"{d}/{want}" if d else want)), None) or next(
        (n for n in names if n.replace("\\", "/").rsplit("/", 1)[-1] == want), None)
    if not hit:
        raise ValueError(tr("[{model_type}] Prism-T8 の「{part}」のファイル {name} が見つかりません。"
                            "Prism-T8 は 7 つのファイルを同じ組でそろえて使います。{name} を {folder} に置いてください"
                            "(t8star/Prism-Comfy で配布されています)。", model_type=model_type, part=tr(label), name=want,
                            folder=FOLDER_LABEL["diffusion_models"]) + _guide_text(model_type, "unet_name"))
    return hit


def _load_prism(model_type, p):
    require_node(model_type)
    _require_file(p["unet_name"], "diffusion_models", LABELS["unet_name"], model_type, field="unet_name")
    _require_file(p["clip_name"], "text_encoders", LABELS["clip_name"], model_type, field="clip_name")
    _require_file(p["vae_name"], "vae", LABELS["vae_name"], model_type, field="vae_name")
    _require_file(p["audio_vae_name"], "vae", LABELS["audio_vae_name"], model_type, field="audio_vae_name")
    parts = {"video_dit": _call("PrismVideoDiTLoader", model_name=p["unet_name"])[0]}
    for (token, node, label), key in zip(PRISM_SIBLINGS, ("wan_low_unet", "prism_audio_unet", "prism_bridge_unet")):
        name = p.get(key)
        if _on(name):
            _require_file(name, "diffusion_models", LABELS[key], model_type, field=key)
        else:  # not chosen: the file of the same set next to the video model
            name = _prism_sibling(p["unet_name"], token, label, model_type)
        parts[token] = _call(node, model_name=name)[0]
    parts["text_encoder"] = _call("PrismTextEncoderLoader", model_name=p["clip_name"])[0]
    parts["video_vae"] = _call("PrismVideoVAELoader", model_name=p["vae_name"])[0]
    parts["audio_vae"] = _call("PrismAudioVAELoader", model_name=p["audio_vae_name"])[0]
    pipe = _call("PrismNativePipeline", **parts)[0]
    offload, tiling = PRISM_OFFLOAD.get(str(p.get("vram_mode") or VRAM_AUTO), ("block", False))
    accel = _prism_accel(model_type, p) if TYPE_INFO[model_type]["is_turbo"] else None
    bundle = PrismBundle(pipe, offload, tiling, accel)
    return bundle, bundle, None, None, None


def _triton_command():
    """The command that installs Triton for this Python (Windows: triton-windows of the version that matches torch)."""
    import sys
    py = f'"{sys.executable}" -m pip install -U'
    if sys.platform != "win32":
        return f"{py} triton"
    m = re.match(r"(\d+)\.(\d+)", str(torch.__version__))
    if m and int(m.group(1)) == 2 and int(m.group(2)) >= 6:
        return f'{py} "triton-windows<3.{int(m.group(2)) - 3}"'  # torch 2.N works with Triton 3.(N-4)
    return f"{py} triton-windows"


def _prism_accel(model_type, p):
    import importlib.util
    if importlib.util.find_spec("triton") is None:
        # the accelerated sampler runs a worker that needs Triton; without it, it stops after loading everything
        raise ValueError(tr("[{model_type}] Turbo(加速・FreeVideo)には Triton が必要ですが、この ComfyUI の Python に入っていません。ComfyUI を止めて、コマンドプロンプト(ターミナル)で次のコマンドを実行し、ComfyUI を起動し直してください。\n{cmd}\nTriton を入れないときは、種別を「Prism-T8」(Turbo なし)にすると使えます。", model_type=model_type, cmd=_triton_command()))
    if not node_installed("PrismAcceleratedSampler"):
        raise ValueError(tr("[{model_type}] この Comfyui-Prism-T8 には加速(FreeVideo)のノードがありません。"
                            "追加ノードを新しい版に更新してから、ComfyUI を再起動してください。", model_type=model_type))
    quality = str(p.get("prism_quality") or "High")
    if quality not in PRISM_QUALITIES:
        quality = "High"
    loras = None
    if quality != "Max":
        for k in ("turbo_lora_name", "turbo_lora_low_name"):
            if not _on(p.get(k)):
                raise ValueError(tr("[{model_type}] 加速の品質 {quality} には、蒸留 LoRA が 2 つ(High と Low)必要です。"
                                    "Turbo LoRA を 2 つとも選ぶか、品質を Max(LoRA なし・20 ステップ)にしてください。",
                                    model_type=model_type, quality=quality) + _guide_text(model_type, k))
            _require_file(p[k], "loras", LABELS[k], model_type, field=k)
        loras = _call("PrismDistillLoRALoader", high_noise_lora=p["turbo_lora_name"], low_noise_lora=p["turbo_lora_low_name"])[0]
    gpu, cpu = _prism_budget(p)
    print(f"[CCA Generator] Prism-T8 Turbo: 品質 {quality}・GPU の上限 {gpu} GB・パソコンのメモリの上限 {cpu} GB")
    return {"quality": quality, "loras": loras, "gpu": gpu, "cpu": cpu}


def k6_audio_vae(model_type, unet_name=""):
    cls = comfy_nodes.NODE_CLASS_MAPPINGS["Kandinsky6AudioVAELoader"]
    req = cls.INPUT_TYPES()["required"]
    tods = [t for t in _opts(req["tod_vae"], []) if t]
    dirs = [d for d in _opts(req["bigvgan_dir"], []) if d]
    tod = next((t for t in tods if "v1-44" in t.lower()), tods[0] if tods else None)
    big = next((d for d in dirs if "bigvgan" in d.lower()), dirs[0] if dirs else None)
    audio_dir = os.path.join(folder_paths.models_dir, "audio_vae")
    tod_path = (folder_paths.get_full_path("kandinsky6_audio_vae", tod) if tod else None) or (
        os.path.join(audio_dir, tod) if tod else "")
    big_path = os.path.join(audio_dir, big) if big else ""
    if not tod or not big or not os.path.isfile(tod_path) or not os.path.isdir(big_path):
        raise ValueError(
            tr('[{model_type}] Kandinsky 6 の音声 VAE が見つかりません。ComfyUI/models/audio_vae に次の 2 つを置いてください:\n  v1-44.pth(hkchengrex/MMAudio の ext_weights)\n  bigvgan_vocoder/bigvgan_generator.pt と config.json(nvidia/bigvgan_v2_44khz_128band_512x)\nkandinsky6 のワークフローの「Download models」でもまとめて入れられます。', model_type=model_type))
    mode = _opts(req["mode"], ["44k"])[0]
    scaling = 0.417 if "distill" in str(unet_name).lower() else 0.5302
    return _call("Kandinsky6AudioVAELoader", tod_vae=tod, bigvgan_dir=big, mode=mode, scaling_factor=scaling)[0]


def load_latent_upscale(model_type, task, p):
    info = _type_info(model_type, task)
    if not info["latent_upscale"]:
        return None
    name = p.get("latent_upscale_name")
    _require_file(name, "latent_upscale_models", LABELS["latent_upscale_name"], info["name"])
    return _call("LatentUpscaleModelLoader", model_name=name)[0]


def minimax_image_turbo_shift(model):
    from comfy_extras.nodes_minimax_h3 import MiniMaxH3SigmaShift
    out = MiniMaxH3SigmaShift.execute(model=model, shift_video=12.0, shift_audio=3.0)
    return out.result[0] if hasattr(out, "result") else out[0]


def resolve_edit_format(edit_format, edit_lora_name):
    return edit_format_info(edit_format, edit_lora_name)["format"]


def edit_format_info(edit_format, edit_lora_name):
    if edit_format in EDIT_FORMATS:
        return {"format": edit_format, "auto": False, "reason": "手動で指定"}
    kind, reason = lora_format_info(edit_lora_name, ("loras", "model_patches"))
    fmt = "Moss-Image-Edit" if kind in ("moss-edit", "chinoll") else "ai-toolkit"
    if kind in (None, "standard"):
        reason += " → ai-toolkit とみなしました(違う場合は手動で選んでください)"
    return {"format": fmt, "auto": True, "reason": reason, "kind": kind}


def _blank_image():
    return (torch.zeros((1, 64, 64, 3), dtype=torch.float32),
            torch.zeros((1, 64, 64), dtype=torch.float32))


def _image_exists(name):
    try:
        return os.path.isfile(folder_paths.get_annotated_filepath(name))
    except Exception:
        return False


def ref_edge(ref_size, edit_format=None):
    ref_size = REF_SIZE_OLD.get(ref_size, ref_size)
    if ref_size in REF_SIZES:
        v = REF_SIZES[ref_size]
    else:
        try:
            v = max(0, int(ref_size))
        except (TypeError, ValueError):
            v = -1
    if v < 0:
        return 0
    return v


def image_size(name):
    if not _on(name) or not _image_exists(name):
        return None
    try:
        from PIL import Image, ImageOps
        with Image.open(folder_paths.get_annotated_filepath(name)) as im:
            im = ImageOps.exif_transpose(im)
            return int(im.size[0]), int(im.size[1])
    except Exception:
        return None


def scaled_size(model_type, w, h, scale):
    step = size_step(model_type)
    s = max(0.01, float(scale))
    return (max(step, round(w * s / step) * step), max(step, round(h * s / step) * step))


def by_scale(model_type, task, size_mode):
    return size_mode == SIZE_MODE_SCALE and scale_supported(model_type, task)


def by_resize(model_type, task, size_mode, resize_mode):
    return (not by_scale(model_type, task, size_mode) and resize_supported(model_type, task)
            and resize_mode in RESIZE_MODES and resize_mode != RESIZE_KEEP)


def fit_size(model_type, width, height):
    step = size_step(model_type)
    return max(step, round(int(width) / step) * step), max(step, round(int(height) / step) * step)


def resize_by_mode(image, mask, w, h, mode):
    if mode == RESIZE_JUST:
        return _resize(image, w, h), _resize_mask(mask, w, h)
    if mode == RESIZE_CROP:
        img = comfy.utils.common_upscale(image.movedim(-1, 1), w, h, "lanczos", "center").movedim(1, -1)
        m = comfy.utils.common_upscale(mask.unsqueeze(1), w, h, "bilinear", "center").squeeze(1)
        return img, m
    ih, iw = image.shape[1], image.shape[2]
    s = min(w / iw, h / ih)
    fw, fh = max(1, min(w, round(iw * s))), max(1, min(h, round(ih * s)))
    img = _resize(image, fw, fh).movedim(-1, 1)
    m = _resize_mask(mask, fw, fh).unsqueeze(1)
    left, top = (w - fw) // 2, (h - fh) // 2
    pad = (left, w - fw - left, top, h - fh - top)
    img = torch.nn.functional.pad(img, pad, mode="replicate").movedim(1, -1)
    m = torch.nn.functional.pad(m, pad, mode="constant", value=1.0).squeeze(1)
    return img, m


def _resize(image, w, h):
    if (image.shape[1], image.shape[2]) == (h, w):
        return image
    return comfy.utils.common_upscale(image.movedim(-1, 1), int(w), int(h), "lanczos", "disabled").movedim(1, -1)


def _resize_mask(mask, w, h):
    if (mask.shape[1], mask.shape[2]) == (h, w):
        return mask
    return comfy.utils.common_upscale(mask.unsqueeze(1), int(w), int(h), "bilinear", "disabled").squeeze(1)


_PASTE = {"img": None, "mask": None, "model_type": None, "box": None}

DETAIL_PADDING = 64  # 詳細生成で、マスクの周りに含める余白の最小値(元の画像の px)
DETAIL_CONTEXT = 0.5  # 余白は、塗った範囲の長い辺にこの割合を掛けた大きさ(四方それぞれ)


def detail_plan(model_type, task, image, auto_image_size=False, size_mode=SIZE_MODE_KEEP, width=None, height=None,
                resize_mode=RESIZE_KEEP):
    """詳細生成で切り抜く範囲と、生成する大きさ。塗ったマスクが無ければ None。"""
    if task != "I2I" or not uses_mask(model_type, task) or not _on(image) or not _image_exists(image):
        return None
    mask = _call("LoadImage", image=image)[1]
    if not (0.0 < float(mask.max()) and float(mask.min()) < 1.0):
        return None
    ys, xs = torch.nonzero(mask[0] > 0.01, as_tuple=True)
    if not len(xs):
        return None
    ih, iw = mask.shape[1], mask.shape[2]
    x0, y0, x1, y1 = int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1
    pad = max(DETAIL_PADDING, round(max(x1 - x0, y1 - y0) * DETAIL_CONTEXT))
    box = (max(0, x0 - pad), max(0, y0 - pad), min(iw, x1 + pad), min(ih, y1 + pad))
    info = TYPE_INFO[model_type]
    area = (512 * 512) if info["base"] == "SD1.5" else 1024 * 1024
    uses_wh = by_resize(model_type, task, size_mode, resize_mode) or (info["auto_size_i2i"] and not auto_image_size)
    if not by_scale(model_type, task, size_mode) and uses_wh and width and height:
        area = int(width) * int(height)
    cw, ch = box[2] - box[0], box[3] - box[1]
    s = (area / (cw * ch)) ** 0.5
    return box, fit_size(model_type, cw * s, ch * s)


def _spread(d, w):
    """重み w のある所の値 d(1, C, H, W)を、まわりへなめらかに広げる(縮小しながら平均して、戻しながら埋める)。"""
    levels = [(d * w, w)]
    while max(levels[-1][1].shape[-2:]) > 1:
        a, b = levels[-1]
        levels.append(tuple(torch.nn.functional.avg_pool2d(t, 2, ceil_mode=True) for t in (a, b)))
    a, b = levels[-1]
    v = a / b.clamp(min=1e-8)
    for a, b in reversed(levels[:-1]):
        v = torch.nn.functional.interpolate(v, size=a.shape[-2:], mode="bilinear", align_corners=False)
        t = (b * 4).clamp(0, 1)
        v = a / b.clamp(min=1e-8) * t + v * (1 - t)
    return v


def _match_edge(patch, org, hard):
    """塗った所の内側の縁で元の画像との色の差を測り、塗った所全体からその差を引く。
    縁で大きく違う画素(描き変えた物)は、差の計算に使わない。"""
    pool = torch.nn.functional.max_pool2d
    m = hard[None, None]
    bw = max(4, round(max(hard.shape) * 0.05))
    band = m * pool(1 - m, 2 * bw + 1, stride=1, padding=bw)
    diff = (org - patch).movedim(-1, 1)
    w = band * (diff.abs().amax(dim=1, keepdim=True) < 0.12).to(diff.dtype)
    if float(w.sum()) < 16:
        return patch
    gate = torch.nn.functional.avg_pool2d(m, 5, stride=1, padding=2, count_include_pad=False)
    return (patch + (_spread(diff, w) * gate).movedim(1, -1)).clamp(0, 1)


def _paste_detail(out, p, k):
    """詳細生成の結果を、元の画像の切り抜いた場所へ戻す。k は Hires. fix の拡大率。"""
    full = p["img"][:1, :, :, :3]
    fh, fw = full.shape[1], full.shape[2]
    w, h = max(1, round(fw * k)), max(1, round(fh * k))
    base = _resize(full, w, h).to(out.device, out.dtype)
    m = _resize_mask(p["mask"][:1], w, h).to(out.device, out.dtype).unsqueeze(1)
    x0, y0, x1, y1 = (round(v * k) for v in p["box"])
    # 塗った所は全部置き換え、その外側へ向かって少しずつ元の画像に戻す
    r = min(max(4, round(max(x1 - x0, y1 - y0) * 0.025)), max(4, round(48 * k)))
    m = torch.nn.functional.max_pool2d(m, 2 * r + 1, stride=1, padding=r)
    b = max(1, r // 2)
    for _ in range(2):
        m = torch.nn.functional.avg_pool2d(torch.nn.functional.pad(m, (b, b, b, b), mode="replicate"), 2 * b + 1, stride=1)
    a = m.clamp(0, 1)[0, 0, y0:y1, x0:x1].unsqueeze(0).unsqueeze(-1)
    patch = _resize(out[:, :, :, :3], x1 - x0, y1 - y0).clamp(0, 1)
    org = base[:, y0:y1, x0:x1, :]
    hard = (_resize_mask(p["mask"][:1], w, h)[0, y0:y1, x0:x1] > 0.5).to(out.device, out.dtype)
    res = base.expand(out.shape[0], -1, -1, -1).clone()
    for i in range(out.shape[0]):
        fixed = _match_edge(patch[i:i + 1], org, hard)
        res[i:i + 1, y0:y1, x0:x1, :] = fixed * a + org * (1 - a)
    return res


def _paste_back(out, model_type, task, scale=1.0):
    p = _PASTE
    if p["img"] is None or task != "I2I" or p["model_type"] != model_type or not uses_mask(model_type, task):
        return out
    if p["box"] is not None:
        return _paste_detail(out, p, scale)
    h, w = out.shape[1], out.shape[2]
    org = _resize(p["img"][:, :, :, :3], w, h).to(out.device, out.dtype)
    m = _resize_mask(p["mask"], w, h).to(out.device, out.dtype).unsqueeze(1)
    r = max(1, int(round(min(w, h) * 0.006)))
    m = torch.nn.functional.max_pool2d(m, 2 * r + 1, stride=1, padding=r)
    k = 2 * r + 1
    m = torch.nn.functional.avg_pool2d(torch.nn.functional.pad(m, (r, r, r, r), mode="replicate"), k, stride=1)
    m = m.clamp(0, 1).squeeze(1).unsqueeze(-1)
    if org.shape[0] != out.shape[0]:
        org = org[:1].expand(out.shape[0], -1, -1, -1)
    return out[:, :, :, :3] * m + org * (1 - m)


def load_images(model_type, task, image, image_2, ref_size=REF_SIZE_AUTO, edit_format=None,
                size_mode=SIZE_MODE_KEEP, size_scale=1.0, width=None, height=None, resize_mode=RESIZE_KEEP,
                auto_image_size=False, mask_detail=False):
    _type_info(model_type, task)
    img1, mask1 = _blank_image()
    img2 = None
    plan, full = None, None
    if needs_image(task):
        if not _on(image):
            raise ValueError(tr('[{model_type}] {task} には入力画像1が必要です。パネルで画像を選んでください。', model_type=model_type, task=task))
        if not _image_exists(image):
            raise ValueError(tr('[{model_type}] 入力画像1が見つかりません: {image}', model_type=model_type, image=image))
        img1, mask1 = _call("LoadImage", image=image)[:2]
        painted = uses_mask(model_type, task) and 0.0 < float(mask1.max()) and float(mask1.min()) < 1.0
        if full_mask_if_empty(model_type, task) and float(mask1.max()) <= 0.0:
            mask1 = torch.ones((1, img1.shape[1], img1.shape[2]), dtype=torch.float32)
        if max_images(model_type, task) >= 2 and _on(image_2):
            if not _image_exists(image_2):
                raise ValueError(tr('[{model_type}] 入力画像2が見つかりません: {image_2}', model_type=model_type, image_2=image_2))
            img2 = _call("LoadImage", image=image_2)[0]
        if mask_detail and painted:
            plan = detail_plan(model_type, task, image, auto_image_size, size_mode, width, height, resize_mode)
        if plan:
            (x0, y0, x1, y1), (w, h) = plan
            full = (img1, mask1)
            img1, mask1 = _resize(img1[:, y0:y1, x0:x1], w, h), _resize_mask(mask1[:, y0:y1, x0:x1], w, h)
        elif task == "I2I" and by_scale(model_type, task, size_mode):
            w, h = scaled_size(model_type, img1.shape[2], img1.shape[1], size_scale)
            img1, mask1 = _resize(img1, w, h), _resize_mask(mask1, w, h)
        elif by_resize(model_type, task, size_mode, resize_mode) and width and height:
            w, h = fit_size(model_type, width, height)
            img1, mask1 = resize_by_mode(img1, mask1, w, h, resize_mode)
    if needs_image(task):
        src, src_mask = full or (img1, mask1)
        _PASTE.update(img=src if painted else None, mask=src_mask if painted else None, model_type=model_type,
                      box=plan[0] if plan else None)
    else:
        _PASTE.update(img=None, mask=None, model_type=None, box=None)
    scaled = task == "I2I" and (bool(plan) or by_scale(model_type, task, size_mode)
                                or (by_resize(model_type, task, size_mode, resize_mode) and bool(width and height)))
    ref1 = img1
    if ref_max_edge_enabled(model_type, task):
        if edit_format not in EDIT_FORMATS:
            edit_format = None
        edge = ref_edge(ref_size, edit_format)
        if edge > 0:
            ref1 = _limit_edge(img1, edge)
            if img2 is not None:
                img2 = _limit_edge(img2, edge)
        else:
            mp = (img1.shape[1] * img1.shape[2]) / (1024 * 1024) if scaled else 1.0
            ref1 = img1 if scaled else _total_pixels(img1)
            if img2 is not None:
                img2 = _total_pixels(img2, megapixels=mp)
    return img1, mask1, img2, ref1


def load_image_3(model_type, task, image_3):
    if max_images(model_type, task) < 3 or not _on(image_3):
        return None
    if not _image_exists(image_3):
        raise ValueError(tr('[{model_type}] 入力画像3が見つかりません: {image_3}', model_type=model_type, image_3=image_3))
    return _call("LoadImage", image=image_3)[0]


REF_LIST_FAMILIES = ("FLUX.2 Klein", "FLUX.3 Klein", "LTX-2.5", "Kandinsky 6", "Prism-T8", "SenseNova-U1.6")


def load_ref_images(model_type, task, img1, names):
    info = _type_info(model_type, task)
    if info["family"] not in REF_LIST_FAMILIES or not needs_image(task):
        return []
    refs = [img1]
    for k, name in enumerate(names[1:max_images(model_type, task)], 2):
        if not _on(name):
            continue
        if not _image_exists(name):
            raise ValueError(tr('[{model_type}] 入力画像{k}が見つかりません: {name}', model_type=model_type, k=k, name=name))
        refs.append(_call("LoadImage", image=name)[0])
    return refs


def _total_pixels(image, megapixels=1.0, steps=16):
    h, w = image.shape[1], image.shape[2]
    scale = math.sqrt(megapixels * 1024 * 1024 / (w * h))
    nw = round(w * scale / steps) * steps
    nh = round(h * scale / steps) * steps
    if (nh, nw) == (h, w):
        return image
    return comfy.utils.common_upscale(image.movedim(-1, 1), int(nw), int(nh), "lanczos", "disabled").movedim(1, -1)


def _limit_edge(image, max_edge, steps=16):
    h, w = image.shape[1], image.shape[2]
    scale = min(1.0, max_edge / max(h, w))
    nh = max(steps, round(h * scale / steps) * steps)
    nw = max(steps, round(w * scale / steps) * steps)
    if (nh, nw) == (h, w):
        return image
    return comfy.utils.common_upscale(image.movedim(-1, 1), nw, nh, "lanczos", "disabled").movedim(1, -1)


def _hash_images(*names):
    m = hashlib.sha256()
    for name in names:
        if _on(name):
            try:
                with open(folder_paths.get_annotated_filepath(name), "rb") as f:
                    m.update(f.read())
            except Exception:
                m.update(str(name).encode("utf-8"))
    return m.hexdigest()


def sampling_values(model_type, task, steps, cfg, sampler_name, scheduler, denoise, width,
                    height, auto_image_size, size_mode=SIZE_MODE_KEEP, size_scale=1.0, image=None,
                    video_length=81, video_fps=16.0, resize_mode=RESIZE_KEEP, video_shift=8.0, mask_detail=False):
    _type_info(model_type, task)
    steps = int(steps)
    scaled = False
    plan = detail_plan(model_type, task, image, auto_image_size, size_mode, width, height,
                       resize_mode) if mask_detail else None
    if plan:
        width, height = plan[1]
        auto_image_size = False
        scaled = True
    elif by_scale(model_type, task, size_mode):
        size = image_size(image)
        if size is None:
            raise ValueError(tr('[{model_type}] 倍率指定には入力画像1が必要です。画像を選ぶか「サイズ指定」に切り替えてください。', model_type=model_type))
        width, height = scaled_size(model_type, size[0], size[1], size_scale)
        auto_image_size = False
        scaled = True
    elif by_resize(model_type, task, size_mode, resize_mode):
        width, height = fit_size(model_type, width, height)
        scaled = True
    return (int(width), int(height), steps, float(cfg), sampler_name, scheduler, float(denoise),
            bool(auto_image_size), max(1, steps // 2), scaled, max(1, int(video_length)),
            max(1.0, float(video_fps)), max(0.01, float(video_shift)))


def route_of(model_type, task):
    info = _type_info(model_type, task)
    if info["kind"] in ("audio", "3d") or info.get("gen") == "usvg":
        raise ValueError(f"{model_type} は生成パネルの「生成」ボタンで作ります(ComfyUI のキューのボタンでは作れません)")
    return int(info["routes"][task])


OUTPUTS = [
    ("positive", "STRING"), ("negative", "STRING"), ("width", "INT"), ("height", "INT"),
    ("image_1", "IMAGE"), ("mask_1", "MASK"), ("image_2", "IMAGE"),
    ("seed", "INT"), ("steps", "INT"), ("cfg", "FLOAT"),
    ("sampler_name", SAMPLERS), ("scheduler", SCHEDULERS), ("denoise", "FLOAT"),
    ("model", "MODEL"), ("model_low", "MODEL"), ("clip", "CLIP"), ("vae", "VAE"),
    ("audio_vae", "VAE"), ("auto_image_size", "BOOLEAN"), ("image_prefix", "STRING"),
    ("video_prefix", "STRING"), ("split_step", "INT"), ("route", "INT"),
    ("ref_image_1", "IMAGE"), ("edit_format", list(EDIT_FORMATS)), ("hires", "CCA_HIRES"),
    ("image_3", "IMAGE"), ("mid_frame_pos", "INT"), ("size_by_scale", "BOOLEAN"),
    ("video_length", "INT"), ("video_fps", "FLOAT"),
    ("video_shift", "FLOAT"),
    ("ref_images", "CCA_IMAGES"), ("latent_upscale", "LATENT_UPSCALE_MODEL"),
]
OUTPUT_TYPE = {n: t for n, t in OUTPUTS}

MODEL_KEYS = [
    "model_type", "task", "unet_name", "unet_dtype", "ckpt_name", "clip_name", "clip_type",
    "clip_device", "vae_name", "audio_vae_name", "wan_high_unet", "wan_low_unet",
    "loras", "turbo_lora_name",
    "turbo_lora_strength", "turbo_lora_low_name", "edit_lora_name", "edit_lora_strength",
    "edit_format", "clip_name_2", "latent_upscale_name", "sn_passes", "sn_pe", "vram_mode",
    "prism_quality", "gpu_gb", "cpu_gb", "prism_audio_unet", "prism_bridge_unet",
]
HIRES_KEYS = ["hires_enable", "hires_upscaler", "hires_scale", "hires_steps", "hires_denoise",
              "hires_cfg"]
SAMPLING_KEYS = ["model_type", "task", "steps", "cfg", "sampler_name", "scheduler", "denoise",
                 "width", "height", "auto_image_size", "size_mode", "size_scale", "image",
                 "video_length", "video_fps", "resize_mode", "video_shift", "mask_detail"]
IMAGE_KEYS = ["model_type", "task", "image", "image_2", "image_3", "ref_size", "edit_format",
              "edit_lora_name", "size_mode", "size_scale", "mid_frame_pos", "width", "height", "resize_mode",
              "auto_image_size", "mask_detail"] + IMAGE_WIDGETS[3:]

INPUT_KIND = {
    "turbo_lora_strength": "FLOAT",
    "edit_lora_strength": "FLOAT", "cfg": "FLOAT", "denoise": "FLOAT",
    "seed": "INT", "steps": "INT", "width": "INT", "height": "INT", "sn_passes": "INT", "sn_pe": "BOOLEAN",
    "gpu_gb": "FLOAT", "cpu_gb": "FLOAT",
    "auto_image_size": "BOOLEAN", "mask_detail": "BOOLEAN", "ref_size": "STRING", "size_scale": "FLOAT", "mid_frame_pos": "INT",
    "video_length": "INT", "video_fps": "FLOAT", "video_shift": "FLOAT",
    "hires_enable": "BOOLEAN", "hires_scale": "FLOAT", "hires_steps": "INT",
    "hires_denoise": "FLOAT", "hires_cfg": "FLOAT",
}


class _Part:
    CATEGORY = INTERNAL_CATEGORY
    FUNCTION = "run"
    DESCRIPTION = "CCA Generator Panel の内部ノード(キュー投入時に自動で使われます)。"
    PART_INPUTS = []
    PART_OUTPUTS = []

    @classmethod
    def INPUT_TYPES(cls):
        t = {"required": {k: (INPUT_KIND.get(k, "STRING"), {}) for k in cls.PART_INPUTS if k != "mask_detail"}}
        if "mask_detail" in cls.PART_INPUTS:
            t["optional"] = {"mask_detail": ("BOOLEAN", {})}
        return t

    @classmethod
    def VALIDATE_INPUTS(cls, **kwargs):
        return True


def _part(name, inputs, outputs):
    def deco(cls):
        cls.PART_NAME = name
        cls.PART_INPUTS = inputs
        cls.PART_OUTPUTS = outputs
        cls.RETURN_TYPES = tuple(OUTPUT_TYPE[o] for o in outputs)
        cls.RETURN_NAMES = tuple(outputs)
        return cls
    return deco


@_part("models", MODEL_KEYS, ["model", "model_low", "clip", "vae", "audio_vae", "edit_format", "latent_upscale"])
class CCAGenModels(_Part):
    def run(self, model_type, task, **p):
        return (*load_models(model_type, task, p),
                resolve_edit_format(p.get("edit_format"), p.get("edit_lora_name")),
                load_latent_upscale(model_type, task, p))


@_part("prompt", ["positive", "negative"], ["positive", "negative"])
class CCAGenPrompt(_Part):
    @classmethod
    def INPUT_TYPES(cls):
        t = super().INPUT_TYPES()
        t["optional"] = {"positive_text": ("STRING", {}), "layout_boxes": ("STRING", {}),
                         "wildcard_template": ("STRING", {}), "negw_settings": ("STRING", {}), "regional_settings": ("STRING", {}),
                         "refer_settings": ("STRING", {})}
        return t

    def run(self, positive, negative, positive_text=None, layout_boxes=None, wildcard_template=None, negw_settings=None,
            regional_settings=None, refer_settings=None):
        return (positive, negative)


@_part("seed", ["seed"], ["seed"])
class CCAGenSeed(_Part):
    def run(self, seed):
        return (int(seed),)


@_part("sampling", SAMPLING_KEYS,
       ["width", "height", "steps", "cfg", "sampler_name", "scheduler", "denoise",
        "auto_image_size", "split_step", "size_by_scale", "video_length", "video_fps", "video_shift"])
class CCAGenSampling(_Part):
    def run(self, **kw):
        return sampling_values(**kw)


@_part("route", ["model_type", "task"], ["route"])
class CCAGenRoute(_Part):
    def run(self, model_type, task):
        return (route_of(model_type, task),)


def image_values(model_type, task, image, image_2, image_3=NONE, ref_size=REF_SIZE_AUTO,
                 edit_format=EDIT_FORMAT_AUTO, edit_lora_name=NONE, size_mode=SIZE_MODE_KEEP,
                 size_scale=1.0, mid_frame_pos=50, width=None, height=None, resize_mode=RESIZE_KEEP,
                 auto_image_size=False, mask_detail=False, **more):
    fmt = None
    if ref_max_edge_enabled(model_type, task):
        fmt = resolve_edit_format(edit_format, edit_lora_name)
    img1, mask1, img2, ref1 = load_images(model_type, task, image, image_2, ref_size, fmt,
                                          size_mode, size_scale, width, height, resize_mode,
                                          auto_image_size, mask_detail)
    names = [image, image_2, image_3] + [more.get(k, NONE) for k in IMAGE_WIDGETS[3:]]
    refs = load_ref_images(model_type, task, img1, names)
    return (img1, mask1, img2, ref1, load_image_3(model_type, task, image_3),
            max(0, min(100, int(mid_frame_pos))), refs)


@_part("images", IMAGE_KEYS, ["image_1", "mask_1", "image_2", "ref_image_1", "image_3", "mid_frame_pos",
                              "ref_images"])
class CCAGenImages(_Part):
    @classmethod
    def IS_CHANGED(cls, image=None, image_2=None, image_3=None, **kwargs):
        if kwargs.get("task") == "I2I" and _on(image) and (kwargs.get("mask_detail")
                                                          or "cca_masks/" in str(image).replace("\\", "/")):
            return float("nan")
        return _hash_images(image, image_2, image_3, *[kwargs.get(k) for k in IMAGE_WIDGETS[3:]])

    def run(self, **kw):
        return image_values(**kw)


def hires_values(model_type, task, hires_enable, hires_upscaler, hires_scale, hires_steps,
                 hires_denoise, hires_cfg):
    on = bool(hires_enable) and hires_supported(model_type, task)
    return {"enabled": on, "model_type": model_type, "task": task, "upscaler": str(hires_upscaler),
            "scale": float(hires_scale), "steps": int(hires_steps), "denoise": float(hires_denoise),
            "cfg": float(hires_cfg)}


@_part("hires", ["model_type", "task"] + HIRES_KEYS, ["hires"])
class CCAGenHires(_Part):
    def run(self, **kw):
        return (hires_values(**kw),)


@_part("output", ["image_output_prefix", "video_output_prefix"], ["image_prefix", "video_prefix"])
class CCAGenOutput(_Part):
    @classmethod
    def IS_CHANGED(cls, image_output_prefix="", video_output_prefix="", **kwargs):
        return expand_prefix(image_output_prefix) + "|" + expand_prefix(video_output_prefix)

    def run(self, image_output_prefix, video_output_prefix):
        return (expand_prefix(image_output_prefix), expand_prefix(video_output_prefix))


PARTS = [CCAGenModels, CCAGenPrompt, CCAGenSeed, CCAGenSampling, CCAGenRoute, CCAGenImages,
         CCAGenOutput, CCAGenHires]
OUTPUT_MAP = {}
for _i, (_name, _t) in enumerate(OUTPUTS):
    for _cls in PARTS:
        if _name in _cls.PART_OUTPUTS:
            OUTPUT_MAP[_i] = (_cls, _cls.PART_OUTPUTS.index(_name))
            break
assert len(OUTPUT_MAP) == len(OUTPUTS), "パネルの出力に分割先が無いものがあります"


class CCAGeneratorPanel:
    CATEGORY = CATEGORY
    FUNCTION = "run"
    DESCRIPTION = ("モデル種別を選ぶだけで、対応する処理(サブグラフ)に必要なモデル・設定・画像を"
                   "まとめて渡す操作パネル。")
    RETURN_TYPES = tuple(t for _, t in OUTPUTS)
    RETURN_NAMES = tuple(n for n, _ in OUTPUTS)

    @classmethod
    def INPUT_TYPES(cls):
        c = choice_lists()
        lora_strength = ("FLOAT", {"default": 1.0, "min": -100.0, "max": 100.0, "step": 0.01})
        return {
            "required": {
                "model_type": (MODEL_TYPES, {"default": MODEL_TYPES[0]}),
                "task": (TASKS_ALL, {"default": "T2I"}),
                "positive": ("STRING", {"multiline": True, "default": "", "dynamicPrompts": True}),
                "negative": ("STRING", {"multiline": True, "default": "", "dynamicPrompts": True}),
                "unet_name": (c["unets"], {"default": NONE}),
                "unet_dtype": (c["dtypes"], {"default": c["dtypes"][0]}),
                "ckpt_name": (c["ckpts"], {"default": NONE}),
                "clip_name": (c["clips"], {"default": NONE}),
                "clip_type": (c["clip_types"], {"default": c["clip_types"][0]}),
                "clip_device": (c["clip_devices"], {"default": c["clip_devices"][0]}),
                "vae_name": (c["vaes"], {"default": NONE}),
                "audio_vae_name": (c["vaes"], {"default": NONE}),
                "wan_high_unet": (c["unets"], {"default": NONE}),
                "wan_low_unet": (c["unets"], {"default": NONE}),
                "loras": ("STRING", {"default": "[]", "multiline": False}),
                "turbo_lora_name": (c["loras"], {"default": NONE}),
                "turbo_lora_strength": lora_strength,
                "turbo_lora_low_name": (c["loras"], {"default": NONE}),
                "edit_lora_name": (c["edit_loras"], {"default": NONE}),
                "edit_lora_strength": lora_strength,
                "edit_format": ([EDIT_FORMAT_AUTO] + list(EDIT_FORMATS), {"default": EDIT_FORMAT_AUTO}),
                "ref_size": (list(REF_SIZES), {"default": REF_SIZE_AUTO}),
                "seed": ("INT", {"default": 0, "min": 0, "max": 0xFFFFFFFFFFFFFFFF,
                                 "control_after_generate": True}),
                "steps": ("INT", {"default": 20, "min": 1, "max": 10000}),
                "cfg": ("FLOAT", {"default": 5.0, "min": 0.0, "max": 100.0,
                                  "step": 0.1, "round": 0.01}),
                "sampler_name": (SAMPLERS, {"default": "euler"}),
                "scheduler": (SCHEDULERS, {"default": "simple"}),
                "denoise": ("FLOAT", {"default": 1.0, "min": 0.0, "max": 1.0, "step": 0.01}),
                "width": ("INT", {"default": 1024, "min": 16, "max": 16384, "step": 8}),
                "height": ("INT", {"default": 1024, "min": 16, "max": 16384, "step": 8}),
                "auto_image_size": ("BOOLEAN", {"default": True}),
                "size_mode": (SIZE_MODES, {"default": SIZE_MODE_KEEP}),
                "size_scale": ("FLOAT", {"default": 1.0, "min": 0.05, "max": 8.0, "step": 0.05}),
                "resize_mode": (RESIZE_MODES, {"default": RESIZE_KEEP}),
                "video_length": ("INT", {"default": 81, "min": 1, "max": 3600}),
                "video_fps": ("FLOAT", {"default": 16.0, "min": 1.0, "max": 120.0, "step": 1.0}),
                "video_shift": ("FLOAT", {"default": 8.0, "min": 0.1, "max": 100.0, "step": 0.1}),
                "hires_enable": ("BOOLEAN", {"default": False}),
                "hires_upscaler": (c["upscalers"], {"default": c["upscalers"][0]}),
                "hires_scale": ("FLOAT", {"default": 1.5, "min": 1.0, "max": 4.0, "step": 0.05}),
                "hires_steps": ("INT", {"default": 0, "min": 0, "max": 1000}),
                "hires_denoise": ("FLOAT", {"default": 0.45, "min": 0.0, "max": 1.0, "step": 0.01}),
                "hires_cfg": ("FLOAT", {"default": 0.0, "min": 0.0, "max": 100.0, "step": 0.1}),
                "image": (c["images"], {"default": NONE, "image_upload": True}),
                "image_2": (c["images"], {"default": NONE}),
                "image_3": (c["images"], {"default": NONE}),
                "mid_frame_pos": ("INT", {"default": 50, "min": 0, "max": 100}),
                "image_output_prefix": ("STRING", {
                    "default": "comfyui/%date:yyyy%-%date:M%-%date:d%/image"}),
                "video_output_prefix": ("STRING", {
                    "default": "comfyui/%date:yyyy%-%date:M%-%date:d%/video"}),
                "clip_name_2": (c["clips"], {"default": NONE}),
                "latent_upscale_name": (c["latent_upscalers"], {"default": NONE}),
                **{k: (c["images"], {"default": NONE}) for k in IMAGE_WIDGETS[3:]},
                "layout_boxes": ("STRING", {"default": "", "multiline": False}),
                "audio_opts": ("STRING", {"default": "{}", "multiline": False}),
                "audio_output_prefix": ("STRING", {"default": "comfyui/%date:yyyy%-%date:M%-%date:d%/audio"}),
                "negw_enable": ("BOOLEAN", {"default": True}),
                "negw_strength": ("FLOAT", {"default": 1.0, "min": 0.0, "max": 3.0, "step": 0.05}),
                "regional_enable": ("BOOLEAN", {"default": False}),
                "regional_mode": (["横分割", "縦分割", "グリッド", "枠で指定"], {"default": "横分割"}),
                "regional_ratio": ("STRING", {"default": "1,1", "multiline": False}),
                "regional_common": ("BOOLEAN", {"default": False}),
                "regional_prompts": ("STRING", {"default": "", "multiline": True}),
                "regional_negatives": ("STRING", {"default": "", "multiline": True}),
                "regional_crop": (["領域の範囲だけを見て描く", "前半は領域の範囲だけ、後半は全体を見て描く", "画像全体を見て描き、領域でつなぐ"], {"default": "領域の範囲だけを見て描く"}),
                "regional_switch": ("INT", {"default": 0, "min": 0, "max": 100, "step": 1}),
                "layout_native": ("BOOLEAN", {"default": False}),
                "negw_preset": (["おすすめ", "自分の設定"], {"default": "おすすめ"}),
                "negw_method": (["自動(モデルに合わせる)", "Value に負の重みを掛ける(UNet 系だけ)", "予測の差を引く"],
                                {"default": "自動(モデルに合わせる)"}),
                "negw_turbo_gain": ("FLOAT", {"default": 3.0, "min": 0.0, "max": 10.0, "step": 0.1}),
                "regional_feather": ("FLOAT", {"default": 3.0, "min": 0.5, "max": 32.0, "step": 0.5}),
                "regional_margin": ("INT", {"default": 8, "min": 0, "max": 64, "step": 1}),
                "regional_preset": (["おすすめ", "自分の設定"], {"default": "おすすめ"}),
                "sn_passes": ("INT", {"default": 0, "min": 0, "max": 5, "step": 1}),
                "sn_pe": ("BOOLEAN", {"default": False}),
                "vram_mode": (list(VRAM_MODES), {"default": VRAM_AUTO}),
                "prism_quality": (list(PRISM_QUALITIES), {"default": "High"}),
                "prism_audio_unet": (c["unets"], {"default": NONE}),
                "prism_bridge_unet": (c["unets"], {"default": NONE}),
                "gpu_gb": ("FLOAT", {"default": 0.0, "min": 0.0, "max": 192.0, "step": 0.5}),
                "cpu_gb": ("FLOAT", {"default": 0.0, "min": 0.0, "max": 512.0, "step": 1.0}),
                "refer_enable": ("BOOLEAN", {"default": False}),
                "refer_image": (c["images"], {"default": NONE}),
                "refer_use": (["指定なし", *REFER_USES], {"default": "このキャラクターを描く"}),
                "refer_subject": ("STRING", {"default": "", "multiline": False}),
                "refer_strength": ("FLOAT", {"default": 0.8, "min": 0.0, "max": 2.0, "step": 0.05}),
                "refer_image_2": (c["images"], {"default": NONE}),
                "refer_use_2": (["指定なし", *REFER_USES], {"default": "このキャラクターを描く"}),
                "refer_subject_2": ("STRING", {"default": "", "multiline": False}),
                "refer_image_3": (c["images"], {"default": NONE}),
                "refer_use_3": (["指定なし", *REFER_USES], {"default": "このキャラクターを描く"}),
                "refer_subject_3": ("STRING", {"default": "", "multiline": False}),
                "refer_pose": (c["images"], {"default": NONE}),
                "refer_pose_strength": ("FLOAT", {"default": 1.0, "min": 0.0, "max": 2.0, "step": 0.05}),
                "refer_file": ("STRING", {"default": "", "multiline": False}),
                "refer_pose_file": ("STRING", {"default": "", "multiline": False}),
                "mask_detail": ("BOOLEAN", {"default": True}),
                **{k: (["全体"] + [f"枠{i}" for i in range(1, 9)], {"default": "全体"}) for k in ("refer_area", "refer_area_2", "refer_area_3")},
                # 後から足した項目は、保存済みのワークフローの値がずれないように最後に置く
                "regional_rate": ("INT", {"default": 100, "min": 0, "max": 100, "step": 1}),
                "refer_start": ("INT", {"default": 25, "min": 0, "max": 100, "step": 1}),
                "refer_end": ("INT", {"default": 100, "min": 0, "max": 100, "step": 1}),
                "refer_weight_type": (["おすすめ", "linear", "ease in", "ease out", "ease in-out", "reverse in-out", "weak input", "weak output", "weak middle", "strong middle",
                                       "style transfer", "composition", "strong style transfer", "style and composition", "style transfer precise", "composition precise"], {"default": "おすすめ"}),
                "refer_combine": (["おすすめ", "concat", "add", "subtract", "average", "norm average"], {"default": "おすすめ"}),
                "refer_scaling": (["V only", "K+V", "K+V w/ C penalty", "K+mean(V) w/ C penalty"], {"default": "V only"}),
                "refer_correction": (["apg", "rescale", "none"], {"default": "apg"}),
                "refer_ref_size": ("FLOAT", {"default": 1.0, "min": 0.25, "max": 4.0, "step": 0.05}),
                "refer_guide": ("FLOAT", {"default": 1.5, "min": 0.0, "max": 5.0, "step": 0.05}),
                "regional_main_rate": ("INT", {"default": 100, "min": 0, "max": 100, "step": 1}),
                "regional_main_first": ("INT", {"default": 0, "min": 0, "max": 100, "step": 1}),
                "regional_main_start": ("INT", {"default": 0, "min": 0, "max": 100, "step": 1}),
            }
        }

    @classmethod
    def VALIDATE_INPUTS(cls, unet_name, ckpt_name, clip_name, vae_name, audio_vae_name,
                        wan_high_unet, wan_low_unet, turbo_lora_name,
                        turbo_lora_low_name, edit_lora_name, image, image_2, hires_upscaler,
                        image_3=None, ref_size=None, clip_name_2=None, latent_upscale_name=None,
                        image_4=None, image_5=None, image_6=None, image_7=None, image_8=None,
                        image_9=None, image_10=None, **_adv):
        return True

    @classmethod
    def IS_CHANGED(cls, image=None, image_2=None, image_output_prefix="",
                   video_output_prefix="", image_3=None, **kwargs):
        return (_hash_images(image, image_2, image_3, *[kwargs.get(k) for k in IMAGE_WIDGETS[3:]])
                + expand_prefix(image_output_prefix) + expand_prefix(video_output_prefix))

    def run(self, **kw):
        mt, task = kw["model_type"], kw["task"]
        model, model_low, clip, vae, audio_vae = load_models(
            mt, task, {k: kw[k] for k in MODEL_KEYS if k not in ("model_type", "task")})
        img1, mask1, img2, ref1, img3, mid, refs = image_values(**{k: kw[k] for k in IMAGE_KEYS if k in kw})
        width, height, steps, cfg, sampler, scheduler, denoise, auto, split, scaled, vlen, vfps, vshift = sampling_values(
            **{k: kw[k] for k in SAMPLING_KEYS if k in kw})
        from .layout import apply_layout, boxes_in_prompt
        positive = apply_layout(mt, task, kw["positive"], kw.get("layout_boxes", "") if boxes_in_prompt(dict(kw, model_type=mt, task=task)) else "", width, height)
        return (
            positive, kw["negative"], width, height, img1, mask1, img2,
            int(kw["seed"]), steps, cfg, sampler, scheduler, denoise,
            model, model_low, clip, vae, audio_vae, auto,
            expand_prefix(kw["image_output_prefix"]), expand_prefix(kw["video_output_prefix"]),
            split, route_of(mt, task),
            ref1, resolve_edit_format(kw.get("edit_format"), kw.get("edit_lora_name")),
            hires_values(mt, task, **{k: kw[k] for k in HIRES_KEYS}),
            img3, mid, scaled, vlen, vfps, vshift,
            refs, load_latent_upscale(mt, task, kw),
        )


class CCAHiresFix:
    CATEGORY = CATEGORY
    FUNCTION = "run"
    DESCRIPTION = "パネルの Hires. fix 設定が有効なときだけ、画像を拡大して 2 回目のサンプリングを行います。無効なら素通し。"
    RETURN_TYPES = ("IMAGE",)
    RETURN_NAMES = ("image",)

    @classmethod
    def INPUT_TYPES(cls):
        lazy = {"lazy": True, "forceInput": True}
        return {"required": {
            "image": ("IMAGE",),
            "hires": ("CCA_HIRES",),
            "model": ("MODEL", {"lazy": True}),
            "clip": ("CLIP", {"lazy": True}),
            "vae": ("VAE", {"lazy": True}),
            "positive": ("STRING", lazy),
            "negative": ("STRING", lazy),
            "seed": ("INT", lazy),
            "steps": ("INT", lazy),
            "cfg": ("FLOAT", lazy),
            "sampler_name": (SAMPLERS, lazy),
            "scheduler": (SCHEDULERS, lazy),
        }}

    def check_lazy_status(self, image, hires, **kw):
        if not (hires or {}).get("enabled"):
            return []
        return [k for k in ("model", "clip", "vae", "positive", "negative", "seed", "steps", "cfg",
                            "sampler_name", "scheduler") if kw.get(k) is None]

    def run(self, image, hires, model=None, clip=None, vae=None, positive="", negative="", seed=0,
            steps=20, cfg=1.0, sampler_name="euler", scheduler="simple"):
        mt, tk = (hires or {}).get("model_type"), (hires or {}).get("task")
        if not (hires or {}).get("enabled"):
            return (_paste_back(image, mt, tk),)
        return (_paste_back(self._hires(image, hires, model, clip, vae, positive, negative, seed, steps, cfg, sampler_name, scheduler), mt, tk,
                            max(1.0, float(hires["scale"]))),)

    def _hires(self, image, hires, model, clip, vae, positive, negative, seed, steps, cfg, sampler_name, scheduler):
        info = TYPE_INFO[hires["model_type"]]
        h, w = image.shape[1], image.shape[2]
        scale = max(1.0, float(hires["scale"]))
        tw = max(16, round(w * scale / 16) * 16)
        th = max(16, round(h * scale / 16) * 16)
        up = hires["upscaler"]
        if up in HIRES_METHODS:
            img = comfy.utils.common_upscale(image.movedim(-1, 1), tw, th, HIRES_METHODS[up], "disabled").movedim(1, -1)
        else:
            if folder_paths.get_full_path("upscale_models", up) is None:
                raise ValueError(tr('Hires. fix のアップスケーラーが見つかりません: {up}(models/upscale_models)', up=up))
            um = _call("UpscaleModelLoader", model_name=up)[0]
            img = _call("ImageUpscaleWithModel", upscale_model=um, image=image)[0]
            img = comfy.utils.common_upscale(img.movedim(-1, 1), tw, th, "lanczos", "disabled").movedim(1, -1)
        latent = _call("VAEEncode", pixels=img[:, :, :, :3], vae=vae)[0]
        pos = _call("CLIPTextEncode", clip=clip, text=positive)[0]
        if info["negative"] and str(negative or "").strip():
            neg = _call("CLIPTextEncode", clip=clip, text=negative)[0]
        else:
            neg = _call("ConditioningZeroOut", conditioning=pos)[0]
        m = model
        if info["base"] == "Qwen Image":
            m = _call("ModelSamplingAuraFlow", model=m, shift=3.1)[0]
        steps_h = int(hires["steps"]) or int(steps)
        cfg_h = float(hires["cfg"]) or float(cfg)
        out = comfy_nodes.common_ksampler(m, int(seed), steps_h, cfg_h, sampler_name, scheduler, pos, neg,
                                          latent, denoise=float(hires["denoise"]))[0]
        img = _call("VAEDecode", samples=out, vae=vae)[0]
        # 動画系の VAE は (B, T, H, W, C) で返すので、画像の並び (B, H, W, C) にそろえる
        return img.reshape(-1, *img.shape[-3:]) if img.ndim == 5 else img


class CCAEditLatent:
    CATEGORY = CATEGORY
    FUNCTION = "run"
    DESCRIPTION = ("MOSS の画像→画像: マスクが無ければ元の画像をそのまま潜在にし(全体を編集)、"
                   "マスクがあれば塗った所だけ作り直す(VAE Encode (for Inpainting) と同じ)。")
    RETURN_TYPES = ("LATENT",)

    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"pixels": ("IMAGE",), "vae": ("VAE",), "mask": ("MASK",),
                             "grow_mask_by": ("INT", {"default": 6, "min": 0, "max": 64, "step": 1})}}

    def run(self, pixels, vae, mask, grow_mask_by=6):
        if mask is None or float(mask.max()) <= 0.0:
            return ({"samples": vae.encode(pixels[:, :, :, :3])},)
        return _call("VAEEncodeForInpaint", vae=vae, pixels=pixels, mask=mask, grow_mask_by=grow_mask_by)


class CCASizeSelect:
    CATEGORY = CATEGORY
    FUNCTION = "run"
    DESCRIPTION = "パネルで「倍率指定」のときだけ、画像1 × 倍率の画像に差し替えます。「サイズ指定」なら素通し。"
    RETURN_TYPES = ("IMAGE",)
    RETURN_NAMES = ("image",)

    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {
            "image": ("IMAGE",),
            "by_scale_image": ("IMAGE",),
            "size_by_scale": ("BOOLEAN", {"default": False, "forceInput": True}),
        }}

    def run(self, image, by_scale_image, size_by_scale):
        return (by_scale_image if size_by_scale else image,)


class CCAMidFrameGuide:
    CATEGORY = CATEGORY
    FUNCTION = "run"
    DESCRIPTION = "入力画像3を、動画の指定した位置(%)のフレームとして固定します(MiniMax H3)。画像が無ければ何もしません。"
    RETURN_TYPES = ("CONDITIONING",)
    RETURN_NAMES = ("positive",)

    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {
            "positive": ("CONDITIONING",),
            "latent": ("LATENT",),
            "vae": ("VAE",),
            "position": ("INT", {"default": 50, "min": 0, "max": 100}),
        }, "optional": {"image": ("IMAGE",)}}

    def run(self, positive, latent, vae, position, image=None):
        if image is None:
            return (positive,)
        from comfy_extras import nodes_minimax_h3 as h3
        video = latent["samples"].tensors[0]
        frames = sum(h3.FRAME_PER_TOKEN[k % 5] for k in range(video.shape[2]))
        idx = max(0, min(frames - 1, round((frames - 1) * int(position) / 100)))
        out = h3.MiniMaxH3AddGuide.execute(positive=positive, latent=latent, frame_idx=idx, vae=vae,
                                          image=image[:1])
        return (out.result[0] if hasattr(out, "result") else out[0],)


class CCAGeneratorRoutes:
    CATEGORY = CATEGORY
    FUNCTION = "run"
    DESCRIPTION = "パネルの route 番号を、各処理のスイッチ用の ON/OFF に変換します。"
    RETURN_TYPES = ("BOOLEAN",) * ROUTE_COUNT
    RETURN_NAMES = tuple(f"route_{i:02d}" for i in range(ROUTE_COUNT))

    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"route": ("INT", {"default": 0, "min": 0, "max": ROUTE_COUNT - 1,
                                               "forceInput": True})},
                "hidden": {"prompt": "PROMPT", "unique_id": "UNIQUE_ID"}}

    def run(self, route, prompt=None, unique_id=None):
        r = int(route)
        if isinstance(prompt, dict) and unique_id is not None and not _route_used(prompt, str(unique_id), r):
            raise ValueError(tr("このワークフローには、選んだ種別の処理(ルート {route})がありません。前の版で保存したワークフローです。"
                                "同梱の cca_generator_workflow_jp.json を開き直してください(パネルの設定・プリセットはそのまま残ります)。", route=r))
        return tuple(i == r for i in range(ROUTE_COUNT))


def _route_used(prompt, uid, route):
    for node in prompt.values():
        for v in (node.get("inputs") or {}).values():
            if isinstance(v, list) and len(v) == 2 and str(v[0]) == uid and str(v[1]) == str(route):
                return True
    return False


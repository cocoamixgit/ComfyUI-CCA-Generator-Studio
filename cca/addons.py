import importlib.util
import os
import subprocess
import sys

import folder_paths

from .i18n import tr
from . import model_dirs

ADDONS = {
    "Kandinsky6Sampler": {
        "name": "kandinsky6", "author": "kandinskylab", "title": "Kandinsky 6",
        "repo": "https://github.com/kandinskylab/kandinsky-6",
        "zip": "https://github.com/kandinskylab/kandinsky-6/archive/refs/heads/main.zip",
        "zip_folder": "kandinsky-6-main/comfyui", "folder": "kandinsky6",
        "readme": "https://github.com/kandinskylab/kandinsky-6/tree/main/comfyui",
    },
    "PrismNativeSampler": {
        "name": "Comfyui-Prism-T8", "author": "T8mars", "title": "Prism-T8",
        "repo": "https://github.com/T8mars/Comfyui-Prism-T8",
        "zip": "https://github.com/T8mars/Comfyui-Prism-T8/archive/refs/heads/main.zip",
        "zip_folder": "Comfyui-Prism-T8-main", "folder": "Comfyui-Prism-T8",
        "readme": "https://github.com/T8mars/Comfyui-Prism-T8", "no_manager": True,
        "note": "ComfyUI Manager の一覧には出ないことがあります(似た名前の「ComfyUI-PrismPro-lite」は別のものです)。下の「手で入れる」の方法で入れてください。"
                "Prism-T8 の追加ノードは、diffusers と transformers の版を指定して入れます(diffusers 0.38 未満・transformers 5 未満)。"
                "ほかの追加ノードと合わなくなることがあるので、入れる前に ComfyUI のバックアップを勧めます。"
                "NVIDIA の GPU(CUDA・BF16 対応)が必要です。",
    },
    "SenseNovaU1ModelLoader": {
        "name": "ComfyUI-SenseNova-U1", "author": "OpenSenseNova", "title": "SenseNova-U1.6",
        "repo": "https://github.com/OpenSenseNova/ComfyUI-SenseNova-U1",
        "zip": "https://github.com/OpenSenseNova/ComfyUI-SenseNova-U1/archive/refs/heads/main.zip",
        "zip_folder": "ComfyUI-SenseNova-U1-main", "folder": "ComfyUI-SenseNova-U1",
        "readme": "https://github.com/OpenSenseNova/ComfyUI-SenseNova-U1",
    },
    "comfyui_LLM_party": {
        "name": "comfyui_LLM_party", "author": "heshengtao", "title": "LLM Party", "whole": True, "detect": "party",
        "repo": "https://github.com/heshengtao/comfyui_LLM_party",
        "zip": "https://github.com/heshengtao/comfyui_LLM_party/archive/refs/tags/v1.5.0.zip",
        "zip_folder": "comfyui_LLM_party-1.5.0", "folder": "comfyui_LLM_party",
        "readme": "https://github.com/heshengtao/comfyui_LLM_party",
        "note": "LLM Party は音声・画像・ほかの AI の部品も含む大きな拡張で、必要な部品が多くあります。入れる前に ComfyUI のバックアップを勧めます。"
                "配布元が更新するとノードの名前や入力が変わることがあるので、うまく動いた版を控えておき、動かなくなったらその版に戻してください。"
                "このパネルで対応を確かめた版は v1.5.0(コミット 3790b26)です。"
                "この拡張は別のライセンス(AGPL-3.0・部品ごとに別)で配られており、CCA Generator には含まれません。",
    },
    "IrodoriTTSGenerate": {
        "name": "ComfyUI-IrodoriTTS", "author": "hybskgks28275", "title": "Irodori-TTS", "bundled": "third_party/irodori_tts",
        "repo": "https://github.com/hybskgks28275/ComfyUI-IrodoriTTS",
        "zip": "https://github.com/hybskgks28275/ComfyUI-IrodoriTTS/archive/refs/heads/main.zip",
        "zip_folder": "ComfyUI-IrodoriTTS-main", "folder": "ComfyUI-IrodoriTTS",
        "readme": "https://github.com/hybskgks28275/ComfyUI-IrodoriTTS",
    },
    "AILab_Qwen3TTSCustomVoice": {
        "name": "ComfyUI-QwenTTS", "author": "1038lab", "title": "Qwen3-TTS", "extra_pkgs": "qwen-tts",
        "repo": "https://github.com/1038lab/ComfyUI-QwenTTS",
        "zip": "https://github.com/1038lab/ComfyUI-QwenTTS/archive/refs/heads/main.zip",
        "zip_folder": "ComfyUI-QwenTTS-main", "folder": "ComfyUI-QwenTTS",
        "readme": "https://github.com/1038lab/ComfyUI-QwenTTS",
    },
    "LatentSyncNode": {
        "name": "ComfyUI-LatentSyncWrapper", "author": "ShmuelRonen", "title": "LatentSync 1.6",
        "repo": "https://github.com/ShmuelRonen/ComfyUI-LatentSyncWrapper",
        "zip": "https://github.com/ShmuelRonen/ComfyUI-LatentSyncWrapper/archive/refs/heads/main.zip",
        "zip_folder": "ComfyUI-LatentSyncWrapper-main", "folder": "ComfyUI-LatentSyncWrapper",
        "readme": "https://github.com/ShmuelRonen/ComfyUI-LatentSyncWrapper",
    },
    "UnlimitedSVG_ImageToSVG": {
        "name": "ComfyUI-UnlimitedSVG", "author": "Nynxz", "title": "Unlimited-SVG", "no_req": True, "core": True,
        "repo": "https://github.com/Nynxz/ComfyUI-UnlimitedSVG",
        "zip": "https://github.com/Nynxz/ComfyUI-UnlimitedSVG/archive/refs/heads/main.zip",
        "zip_folder": "ComfyUI-UnlimitedSVG-main", "folder": "ComfyUI-UnlimitedSVG",
        "readme": "https://github.com/Nynxz/ComfyUI-UnlimitedSVG",
        "note": 'Unlimited-SVG の追加ノードは、新しい ComfyUI の機能(MoE の処理・SVG の型)を使います。入れたのに「必要です」と出るときは、ComfyUI が古くて読み込めていないので、ComfyUI を最新に更新してください。',
    },
    "FL_HeartMuLa_Sampler": {
        "name": "ComfyUI_FL-HeartMuLa", "author": "filliptm", "title": "HeartMuLa",
        "repo": "https://github.com/filliptm/ComfyUI_FL-HeartMuLa",
        "zip": "https://github.com/filliptm/ComfyUI_FL-HeartMuLa/archive/refs/heads/master.zip",
        "zip_folder": "ComfyUI_FL-HeartMuLa-master", "folder": "ComfyUI_FL-HeartMuLa",
        "readme": "https://github.com/filliptm/ComfyUI_FL-HeartMuLa",
    },
}


def _comfy_dir():
    return os.path.dirname(os.path.abspath(folder_paths.__file__))


def _custom_nodes_dir():
    try:
        return folder_paths.get_folder_paths("custom_nodes")[0]
    except Exception:  # noqa: BLE001
        return os.path.join(_comfy_dir(), "custom_nodes")


def _manager_state():
    legacy = False
    for d in folder_paths.get_folder_paths("custom_nodes"):
        try:
            legacy = legacy or any("comfyui-manager" in n.lower() and os.path.isdir(os.path.join(d, n))
                                   for n in os.listdir(d))
        except OSError:
            pass
    try:
        from comfy.cli_args import args
        enabled = bool(getattr(args, "enable_manager", False))
    except Exception:  # noqa: BLE001
        enabled = False
    pkg = importlib.util.find_spec("comfyui_manager") is not None
    if legacy or (enabled and pkg):
        return "on"
    return "off" if pkg else "none"


def _q(p):
    return f'"{p}"' if " " in str(p) or sys.platform.startswith("win") else str(p)


def party_dir():
    try:
        for d in folder_paths.get_folder_paths("custom_nodes"):
            for n in os.listdir(d):
                if n.lower() == "comfyui_llm_party" and os.path.isdir(os.path.join(d, n)):
                    return os.path.join(d, n)
    except OSError:
        pass
    return ""


def environment():
    comfy = _comfy_dir()
    low = comfy.replace("\\", "/").lower()
    parent = os.path.dirname(comfy)
    bats = [b for b in ("run_nvidia_gpu.bat", "run_cpu.bat", "run_amd_gpu.bat") if os.path.isfile(os.path.join(parent, b))]
    req = os.path.join(comfy, "manager_requirements.txt")
    py = os.path.normpath(sys.executable)
    return {
        "manager": _manager_state(),
        "stability_matrix": "stabilitymatrix" in low or "/data/packages/" in low,
        "portable": "python_embeded" in py.lower() or bool(bats),
        "launch_bats": [os.path.join(parent, b) for b in bats],
        "python": py, "comfy_dir": comfy, "custom_nodes": _custom_nodes_dir(),
        "manager_pip": f"{_q(py)} -m pip install -r {_q(req)}" if os.path.isfile(req) else "",
    }


def clone_cmd(node_name):
    """git clone of the custom node straight into this ComfyUI's custom_nodes ("" when the zip holds it in a sub folder)."""
    a = ADDONS.get(node_name) or {}
    if not a.get("repo") or "/" in str(a.get("zip_folder") or ""):
        return ""
    tag = (a.get("zip") or "").rsplit("/refs/tags/", 1)
    branch = f"--depth 1 --branch {tag[1][:-4]} " if len(tag) == 2 and tag[1].endswith(".zip") else ""
    return f'git clone {branch}{a["repo"]} {_q(os.path.join(_custom_nodes_dir(), a["folder"]))}'


def core_update_cmd():
    """The command that updates ComfyUI itself (git pull, then its requirements), for custom nodes that need a recent ComfyUI."""
    env = environment()
    cd = f'cd /d {_q(env["comfy_dir"])}' if os.name == "nt" else f'cd {_q(env["comfy_dir"])}'
    return f'{cd} && git pull && {_q(env["python"])} -m pip install -r requirements.txt'


def core_ready(node_name):
    """False when ComfyUI lacks what the custom node imports (so it cannot load there)."""
    if node_name != "UnlimitedSVG_ImageToSVG":
        return True
    try:
        from comfy.text_encoders.llama import moe_experts_forward  # noqa: F401
        from comfy_api.latest import IO
        return hasattr(IO, "SVG")
    except Exception:  # noqa: BLE001
        return False


def addon_help(node_name):
    a = ADDONS.get(node_name)
    if not a:
        raise ValueError(tr('案内の無い追加ノードです'))
    env = environment()
    folder = os.path.join(env["custom_nodes"], a["folder"])
    installed = bool(party_dir()) if a.get("detect") == "party" else node_name in __import__("nodes").NODE_CLASS_MAPPINGS
    return {**a, "note": tr(a["note"]) if a.get("note") else "", "env": env, "installed": installed,
            "target": folder,
            "pip": "" if a.get("no_req") else f'{_q(env["python"])} -m pip install -r {_q(os.path.join((os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), *a["bundled"].split("/")) if a.get("bundled") else None) or folder, "requirements.txt"))}',
            "core_update": core_update_cmd(), "core_ready": core_ready(node_name),
            "separate": next((d for d in (os.path.join(env["custom_nodes"], n) for n in (a["folder"], a.get("zip_folder", ""))) if a.get("bundled") and os.path.isdir(d)), ""),
            "pip_extra": f'{_q(env["python"])} -m pip install {a["extra_pkgs"]}' if a.get("extra_pkgs") else ""}


def output_file(filename, subfolder="", type_="output"):
    if type_ not in ("output", "temp", "input"):
        raise ValueError(tr('種類が不正です'))
    base = folder_paths.get_directory_by_type(type_)
    if not base or not filename or os.path.basename(filename) != filename:
        raise ValueError(tr('ファイル名が不正です'))
    path = os.path.abspath(os.path.join(base, subfolder or "", filename))
    real_base = os.path.realpath(base)
    if os.path.commonpath([os.path.realpath(path), real_base]) != real_base:
        raise ValueError(tr('このファイルの場所は開けません'))
    if not os.path.isfile(path):
        raise ValueError(tr('ファイルが見つかりません(移動・削除された可能性があります): {path}', path=path))
    return path


def _reveal(path):
    if sys.platform.startswith("win"):
        subprocess.Popen(["explorer", "/select,", os.path.normpath(path)])  # noqa: S603,S607
    elif sys.platform == "darwin":
        subprocess.Popen(["open", "-R", path])  # noqa: S603,S607
    else:
        model_dirs._launch(os.path.dirname(path))


def open_output(filename, subfolder="", type_="output"):
    path = output_file(filename, subfolder, type_)
    _reveal(path)
    return path

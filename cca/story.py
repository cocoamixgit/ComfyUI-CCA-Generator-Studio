import asyncio
import json
import os
import re
import threading
import time
import uuid
import zipfile
import io
import shutil
import subprocess
import urllib.request
import xml.etree.ElementTree as ET
from xml.sax.saxutils import escape as xesc

import folder_paths

from .i18n import tr
from .store import _base_dir
from . import addons

_lock = threading.Lock()
_cancel = threading.Event()
_RUN = threading.RLock()
_engine = {"key": None, "obj": None, "kind": None, "tok": None}
PHASE = {"k": "", "t": 0.0, "done": 0, "total": 0}
_EPOCH = [0]


class _Cancelled(Exception):
    pass


def _drop_frames(e):
    try:
        import traceback
        traceback.clear_frames(e.__traceback__)
        e.__traceback__ = None
    except Exception:  # noqa: BLE001
        pass


def _hook_progress(ep):
    try:
        from tqdm import std
    except Exception:  # noqa: BLE001
        return lambda: None
    orig_display, orig_update = std.tqdm.display, std.tqdm.update
    mine_of = lambda bar: re.match(r"\s*load", str(getattr(bar, "desc", "") or ""), re.I) is not None  # noqa: E731

    def disp(self, *a, **k):  # noqa: ANN001
        try:
            if mine_of(self) and getattr(self, "total", 0):
                PHASE.update(done=int(self.n), total=int(self.total))
        except Exception:  # noqa: BLE001
            pass
        return orig_display(self, *a, **k)

    def upd(self, *a, **k):  # noqa: ANN001
        try:
            stop = _EPOCH[0] != ep and mine_of(self)
        except Exception:  # noqa: BLE001
            stop = False
        if stop:
            raise _Cancelled()
        return orig_update(self, *a, **k)

    std.tqdm.display = disp
    std.tqdm.update = upd

    def undo():
        std.tqdm.display = orig_display
        std.tqdm.update = orig_update
    return undo

PROOF_PARAMS = {"temperature": 0.5, "top_p": 0.8, "top_k": 20, "thinking": False}
STORY_PARAMS = {"temperature": 0.85, "top_p": 0.92, "top_k": 40, "thinking": False}

MODEL_PRESETS = [
    {"id": "qwen35_9b", "label": "Qwen3.5-9B", "model": "Qwen/Qwen3.5-9B", "backend": "transformers"},
    {"id": "swallow_32b", "label": "Qwen3 Swallow 32B RL", "model": "", "backend": "gguf"},
    {"id": "swallow_30b", "label": "Qwen3 Swallow 30B-A3B", "model": "", "backend": "gguf"},
]

ILLUST_STYLES = {
    "natural": "英語の自然な文章で、情景・人物・服装・光・構図を 2〜4 文で書く。",
    "tags_sd": "SD1.5 向け。英語の一般的な単語をカンマで区切る(例: 1girl, long hair, school uniform, standing, classroom, soft light)。先頭に masterpiece, best quality を付ける。文章にしない。",
    "tags_sdxl": "SDXL 向け。英語の単語をカンマで区切り、被写体 → 服装 → 背景 → 光 → 構図の順に並べる。短い句を混ぜてよい。",
    "natural_en": "英語の自然な文章で、被写体 → 服装・表情 → 背景 → 光 → 構図の順に、3〜5 文で具体的に書く。タグや単語の羅列にしない。",
    "danbooru": "Illustrious 向け。Danbooru のタグ(英語・小文字・アンダースコアは空白に)をカンマで区切る。人数(1girl など)を先頭に、次にキャラ・服装・表情・ポーズ・背景・構図の順。先頭に masterpiece, best quality を付ける。",
}


def style_for(model_type):
    t = str(model_type or "").lower().replace(" ", "")
    if not t or t in ("standard", "default"):
        return "natural"
    if "illustrious" in t or "noob" in t or "pony" in t:
        return "danbooru"
    if "sd1.5" in t or "sd1" in t:
        return "tags_sd"
    if "sdxl" in t:
        return "tags_sdxl"
    if any(k in t for k in ("flux", "qwenimage", "krea", "sensenova")):
        return "natural_en"
    return "natural"


def _dir(kind):
    d = os.path.join(_base_dir(), kind)
    os.makedirs(d, exist_ok=True)
    return d


def _safe_id(s):
    s = re.sub(r"[^0-9A-Za-z_\-぀-ヿ㐀-鿿]", "_", str(s or "").strip())[:64]
    return s or ("p" + time.strftime("%Y%m%d_%H%M%S"))


def list_items(kind):
    out = []
    for f in sorted(os.listdir(_dir(kind))):
        if f.endswith(".json"):
            p = os.path.join(_dir(kind), f)
            try:
                with open(p, "r", encoding="utf-8") as fh:
                    d = json.load(fh)
                out.append({"id": f[:-5], "title": d.get("title") or f[:-5], "mtime": os.path.getmtime(p)})
            except Exception:  # noqa: BLE001
                continue
    return sorted(out, key=lambda x: -x["mtime"])


def load_item(kind, pid):
    with open(os.path.join(_dir(kind), _safe_id(pid) + ".json"), "r", encoding="utf-8") as fh:
        return json.load(fh)


def save_item(kind, pid, data):
    pid = _safe_id(pid or data.get("title"))
    p = os.path.join(_dir(kind), pid + ".json")
    with _lock, open(p + ".tmp", "w", encoding="utf-8") as fh:
        json.dump(data, fh, ensure_ascii=False)
    os.replace(p + ".tmp", p)
    return pid


def delete_item(kind, pid):
    p = os.path.join(_dir(kind), _safe_id(pid) + ".json")
    if os.path.exists(p):
        os.remove(p)
        return True
    return False


def gpus():
    try:
        import torch
        return [{"index": i, "name": torch.cuda.get_device_name(i),
                 "total_gb": round(torch.cuda.get_device_properties(i).total_memory / 1024 ** 3, 1)}
                for i in range(torch.cuda.device_count())]
    except Exception:  # noqa: BLE001
        return []


def _llm_roots():
    base = getattr(folder_paths, "models_dir", "")
    roots = [os.path.join(base, sub) for sub in ("LLM", "llm", "gguf", "text_encoders")]
    try:
        roots += list(folder_paths.get_folder_paths("LLM"))
    except Exception:  # noqa: BLE001
        pass
    seen, out = set(), []
    for d in roots:
        k = os.path.normcase(os.path.realpath(d))
        if k not in seen and os.path.isdir(d):
            seen.add(k)
            out.append(d)
    return out


def local_models():
    found = []
    for d in _llm_roots():
        for root, dirs, files in os.walk(d):
            if root[len(d):].count(os.sep) > 2:
                dirs[:] = []
                continue
            for f in files:
                if f.lower().endswith(".gguf"):
                    found.append({"path": os.path.join(root, f), "kind": "gguf"})
            if "config.json" in files:
                found.append({"path": root, "kind": "transformers"})
                dirs[:] = []
    return found


def _have(mod):
    try:
        return __import__("importlib.util").util.find_spec(mod) is not None
    except Exception:  # noqa: BLE001
        return False


def _textlint_dir():
    d = os.path.join(_base_dir(), "textlint")
    os.makedirs(d, exist_ok=True)
    return d


def _textlint_cmd():
    d = _textlint_dir()
    exe = os.path.join(d, "node_modules", ".bin", "textlint.cmd" if os.name == "nt" else "textlint")
    if os.path.isfile(exe):
        return [exe], d
    p = shutil.which("textlint")
    return ([p] if p else None), d


def _label_of(path):
    b = os.path.basename(str(path).rstrip("/\\"))
    return re.sub(r"\.gguf$", "", b, flags=re.I)


def _find_local(models, *words):
    for m in models:
        low = m["path"].lower().replace("_", "-")
        if all(w in low for w in words):
            return m
    return None


def _cached(repo):
    try:
        from . import hf_fetch
        path = hf_fetch._cached(repo)
        return bool(path) and hf_fetch.has_tokenizer(path)
    except Exception:  # noqa: BLE001
        return False


def choices(models=None, pi=None):
    models = local_models() if models is None else models
    pi = party_info() if pi is None else pi
    tf, ll = _have("transformers"), _have("llama_cpp")
    out = []

    def add(cid, label, cfg, ready, note, fetch=""):
        out.append({"id": cid, "group": "", "label": label, "cfg": cfg, "ready": bool(ready), "note": note, "fetch": fetch})

    no_tf = tr("transformers が入っていません。")
    q = _find_local(models, "qwen3.5", "9b")
    if q:
        ok = tf if q["kind"] == "transformers" else ll
        add("qwen35_9b", "Qwen3.5-9B", {"backend": q["kind"], "model": q["path"], "load_4bit": q["kind"] == "transformers"}, ok,
            tr("使えます。") if ok else no_tf)
    else:
        have = _cached("Qwen/Qwen3.5-9B") if tf else False
        add("qwen35_9b", "Qwen3.5-9B", {"backend": "transformers", "model": "Qwen/Qwen3.5-9B", "load_4bit": True}, tf and have,
            (tr("使えます。") if have else tr("まだダウンロードされていません。")) if tf else no_tf, "" if have or not tf else "Qwen/Qwen3.5-9B")

    for cid, label, words, repo in (("swallow_32b", "Qwen3 Swallow 32B RL", ("swallow", "32b"), "tokyotech-llm/Qwen3-Swallow-32B-RL-v0.2"),
                                    ("swallow_30b", "Qwen3 Swallow 30B-A3B RL", ("swallow", "30b"), "tokyotech-llm/Qwen3-Swallow-30B-A3B-RL-v0.2")):
        f = _find_local(models, *words)
        if f:
            ok = tf if f["kind"] == "transformers" else ll
            add(cid, label, {"backend": f["kind"], "model": f["path"], "load_4bit": f["kind"] == "transformers"}, ok, tr("使えます。") if ok else no_tf)
        elif tf:
            have = _cached(repo)
            add(cid, label, {"backend": "transformers", "model": repo, "load_4bit": True}, have,
                tr("使えます。") if have else tr("まだダウンロードされていません。"), "" if have else repo)
        else:
            add(cid, label, {"backend": "gguf", "model": ""}, False, no_tf)

    # LLM Party: taken out of the choices for now (to bring back, remove the "# " of the lines below)
    # if not pi.get("installed"):
    #     pnote = tr("LLM Party が入っていません。")
    # elif not pi.get("ready"):
    #     pnote = tr("LLM Party は入っていますが、まだ使えません。ComfyUI を再起動してください。")
    # elif pi.get("changed"):
    #     pnote = tr("動作を確かめた版({v})と違います。", v=pi.get("last_ok"))
    # else:
    #     pnote = tr("使えます。") + (" " + tr("動作を確かめた版: {v}", v=pi.get("last_ok")) if pi.get("last_ok") else "")
    # add("party_local", "LLM Party", {"backend": "party", "party_kind": "local"}, pi.get("ready"), pnote)
    return out


def llm_dirs(models):
    base = getattr(folder_paths, "models_dir", "")
    dirs = [os.path.join(base, "LLM")] + _llm_roots()
    seen, out = set(), []
    for d in dirs:
        k = os.path.normcase(os.path.realpath(d))
        if k in seen:
            continue
        seen.add(k)
        n = sum(1 for m in models if os.path.normcase(os.path.realpath(str(m.get("path", "")))).startswith(k))
        out.append({"path": d, "count": n})
    return out


def _custom_nodes_dir():
    try:
        return list(folder_paths.get_folder_paths("custom_nodes"))[0]
    except Exception:  # noqa: BLE001
        return os.path.join(os.path.dirname(getattr(folder_paths, "models_dir", "")), "custom_nodes")


def info():
    pi = party_info()
    models = local_models()
    return {
        "llm_dirs": llm_dirs(models), "party_dir": _custom_nodes_dir(),
        "gpus": gpus(), "models": models, "presets": MODEL_PRESETS, "choices": choices(models, pi),
        "have": {"transformers": _have("transformers"), "bitsandbytes": _have("bitsandbytes"), "llama_cpp": _have("llama_cpp"),
                 "textlint": _textlint_cmd()[0] is not None, "npm": shutil.which("npm") is not None,
                 "pypdf": _have("pypdf") or _have("PyPDF2"), "llm_party": pi["ready"]},
        "party": pi, "proof_params": PROOF_PARAMS, "story_params": STORY_PARAMS,
        "styles": list(ILLUST_STYLES), "textlint_dir": _textlint_dir(),
    }


def _party_nodes():
    try:
        import inspect
        import nodes
    except Exception:  # noqa: BLE001
        return {}
    out = {}
    for k, v in nodes.NODE_CLASS_MAPPINGS.items():
        mod = str(getattr(v, "__module__", "")).lower()
        try:
            src = (inspect.getsourcefile(v) or "").replace("\\", "/").lower()
        except Exception:  # noqa: BLE001
            src = ""
        if "llm_party" in mod or "comfyui_llm_party" in src:
            out[k] = v
    return out


def _node_inputs(cls):
    try:
        spec = cls.INPUT_TYPES()
    except Exception:  # noqa: BLE001
        return {}
    return {**(spec.get("required") or {}), **(spec.get("optional") or {})}


def _party_split():
    loaders, chats = [], []
    for k, v in _party_nodes().items():
        ins = _node_inputs(v)
        if "user_prompt" in ins and "model" in ins:
            chats.append(k)
        elif "loader" in k.lower():
            loaders.append(k)
    return sorted(loaders), sorted(chats)


def _git_head(d):
    try:
        with open(os.path.join(d, ".git", "HEAD"), "r", encoding="utf-8") as fh:
            h = fh.read().strip()
        if h.startswith("ref:"):
            ref = h[4:].strip()
            rp = os.path.join(d, ".git", *ref.split("/"))
            if os.path.isfile(rp):
                with open(rp, "r", encoding="utf-8") as fh:
                    return fh.read().strip()
            with open(os.path.join(d, ".git", "packed-refs"), "r", encoding="utf-8") as fh:
                for ln in fh:
                    if ln.strip().endswith(" " + ref):
                        return ln.split()[0]
            return ""
        return h
    except Exception:  # noqa: BLE001
        return ""


def _party_pin_path():
    return os.path.join(_base_dir(), "party_pin.json")


def party_info():
    d = addons.party_dir()
    ver = ""
    if d:
        try:
            with open(os.path.join(d, "pyproject.toml"), "r", encoding="utf-8") as fh:
                m = re.search(r'(?m)^version\s*=\s*"([^"]+)"', fh.read())
            ver = m.group(1) if m else ""
        except Exception:  # noqa: BLE001
            pass
    commit = _git_head(d) if d else ""
    ident = commit[:7] or ver
    try:
        with open(_party_pin_path(), "r", encoding="utf-8") as fh:
            last = json.load(fh).get("id", "")
    except Exception:  # noqa: BLE001
        last = ""
    loaders, chats = _party_split()
    return {"installed": bool(d), "ready": bool(loaders and chats), "version": ver, "commit": commit[:7], "id": ident,
            "last_ok": last, "changed": bool(last and ident and last != ident), "loaders": loaders, "chats": chats}


def _party_mark_ok():
    pi = party_info()
    if pi["id"]:
        try:
            with open(_party_pin_path(), "w", encoding="utf-8") as fh:
                json.dump({"id": pi["id"], "version": pi["version"], "commit": pi["commit"]}, fh)
        except Exception:  # noqa: BLE001
            pass


def _party_pick(cfg, loaders, chats):
    local = cfg.get("party_kind") == "local"
    model = str(cfg.get("model") or "").lower()
    ld = str(cfg.get("party_loader") or "")
    if ld not in loaders:
        c = [k for k in loaders if ("local" in k.lower()) == local]
        if local:
            c.sort(key=lambda k: ("gguf" in k.lower()) != model.endswith(".gguf"))
        else:
            c.sort(key=lambda k: "api" not in k.lower())
        ld = c[0] if c else (loaders[0] if loaders else "")
    ch = str(cfg.get("party_chat") or "")
    if ch not in chats:
        c = [k for k in chats if ("local" in k.lower()) == local and "vlm" not in k.lower()]
        c.sort(key=lambda k: k.lower() not in ("llm", "llm_local"))
        ch = c[0] if c else (chats[0] if chats else "")
    return ld, ch


def _coerce(t, opt, val):
    if isinstance(t, (list, tuple)):
        if val in t:
            return val
        return opt.get("default", t[0] if t else None)
    if t == "BOOLEAN":
        return str(val).lower() not in ("disable", "false", "0", "none", "")
    if t == "INT":
        v = int(float(val))
    elif t == "FLOAT":
        v = float(val)
    else:
        return val if val is not None else opt.get("default", "")
    if "min" in opt:
        v = max(opt["min"], v)
    if "max" in opt:
        v = min(opt["max"], v)
    return v


def _call_node(name, values):
    cls = _party_nodes().get(name)
    if cls is None:
        raise RuntimeError(tr("LLM Party のノード「{n}」が見つかりません。LLM Party の版が変わった可能性があります。", n=name))
    kw = {}
    for k, spec in _node_inputs(cls).items():
        t = spec[0] if isinstance(spec, (list, tuple)) and spec else spec
        opt = spec[1] if isinstance(spec, (list, tuple)) and len(spec) > 1 and isinstance(spec[1], dict) else {}
        if k in values:
            kw[k] = _coerce(t, opt, values[k])
        elif isinstance(t, (list, tuple)):
            kw[k] = opt.get("default", t[0] if t else None)
        elif "default" in opt:
            kw[k] = opt["default"]
        elif t == "STRING":
            kw[k] = ""
        elif t in ("INT", "FLOAT"):
            kw[k] = 0 if t == "INT" else 0.0
        elif t == "BOOLEAN":
            kw[k] = False
    obj = cls()
    r = getattr(obj, cls.FUNCTION)(**kw)
    if asyncio.iscoroutine(r):
        async def _w():
            return await r
        r = asyncio.run(_w())
    if isinstance(r, dict):
        r = r.get("result", r)
    return r


def _party_device(cfg, loader):
    ins = _node_inputs(_party_nodes().get(loader)) if loader else {}
    spec = ins.get("device")
    opts = spec[0] if spec and isinstance(spec[0], (list, tuple)) else []
    use = [i for i, g in enumerate(cfg.get("gpu_gb") or []) if g not in (None, "") and float(g) > 0]
    if len(use) == 1 and f"cuda:{use[0]}" in opts:
        return f"cuda:{use[0]}"
    return "auto"


def _party_load(cfg, loaders, chats):
    ld, _ = _party_pick(cfg, loaders, chats)
    model = str(cfg.get("model") or "").strip()
    local = cfg.get("party_kind") == "local"
    if local and not model:
        raise ValueError(tr("文章を書く AI のモデルが見つかりません。生成ページの「利用モデルの種類」で文章のモデルを選び、モデルを入れたあとは「モデルの一覧を読み直す」を押してください。"))
    vals = {"base_url": str(cfg.get("url") or "http://127.0.0.1:8080/v1"), "api_key": cfg.get("api_key") or "sk-none",
            "model_name": model, "model_name_or_path": model, "model_path": model, "ckpt_path": model,
            "device": _party_device(cfg, ld), "n_gpu_layers": cfg.get("n_gpu_layers", -1), "n_ctx": cfg.get("n_ctx") or 8192,
            "is_locked": "disable"}
    r = _call_node(ld, vals)
    return r[0] if isinstance(r, (list, tuple)) and r else r


def _party_chat(cfg, messages, p, max_new, chats, loaders):
    _, ch = _party_pick(cfg, loaders, chats)
    system = "\n\n".join(m["content"] for m in messages if m["role"] == "system")
    user = "\n\n".join(m["content"] for m in messages if m["role"] != "system")
    vals = {"model": _engine["obj"], "system_prompt": system, "user_prompt": user, "temperature": p["temperature"], "top_p": p["top_p"],
            "top_k": p["top_k"], "max_length": max_new, "max_tokens": max_new, "max_new_tokens": max_new,
            "is_memory": "disable", "is_locked": "disable", "is_tools_in_sys_prompt": "disable"}
    r = _call_node(ch, vals)
    out = next((x for x in (r if isinstance(r, (list, tuple)) else [r]) if isinstance(x, str) and x.strip()), "")
    if not out:
        raise RuntimeError(tr("LLM Party から文章が返ってきませんでした。ノードの選び方と LLM の設定を確かめてください。"))
    _party_mark_ok()
    return _clean(out)


def _free_comfy():
    try:
        import comfy.model_management as mm
        mm.unload_all_models()
        mm.soft_empty_cache()
    except Exception:  # noqa: BLE001
        pass


def unload():
    with _lock:
        _engine.update(key=None, obj=None, kind=None, tok=None)
    try:
        import gc
        gc.collect()
        import torch
        torch.cuda.empty_cache()
    except Exception:  # noqa: BLE001
        pass


def _free_ram_gb():
    try:
        import psutil
        return psutil.virtual_memory().available / 1024 ** 3
    except Exception:  # noqa: BLE001
        return None


def _free_vram_gb():
    out = {}
    try:
        import torch
        for i in range(torch.cuda.device_count()):
            free, _total = torch.cuda.mem_get_info(i)
            out[i] = free / 1024 ** 3
    except Exception:  # noqa: BLE001
        pass
    return out


def _max_memory(cfg, auto_ratio=0.85):
    mm = {}
    vals = []
    for i, g in enumerate(cfg.get("gpu_gb") or []):
        try:
            vals.append((i, float(g)))
        except (TypeError, ValueError):
            continue
    if any(g > 0 for _, g in vals):
        mm = {i: f"{g:g}GiB" for i, g in vals}
    else:
        ratio = {"full": 0.95, "fast": 0.9, "balanced": 0.7, "low": 0.45}.get(str(cfg.get("vram_mode") or ""))
        if ratio:
            mm = {g["index"]: f"{max(1, int(g['total_gb'] * ratio))}GiB" for g in gpus()}
            if cfg.get("vram_mode") == "full" and mm and not cfg.get("cpu_gb"):
                mm["cpu"] = "0GiB"
            elif mm and not cfg.get("cpu_gb"):
                free = _free_ram_gb()
                if free:
                    mm["cpu"] = f"{max(1, int(free * 0.8))}GiB"
    if not mm and not cfg.get("vram_mode"):
        free = _free_vram_gb()
        if free:
            mm = {i: f"{max(1, int(g * auto_ratio))}GiB" for i, g in free.items()}
            if not cfg.get("cpu_gb") and cfg.get("cpu_spill") is not False:
                ram = _free_ram_gb()
                if ram:
                    mm["cpu"] = f"{max(1, int(ram * 0.8))}GiB"
    if cfg.get("cpu_gb"):
        mm["cpu"] = f"{float(cfg['cpu_gb']):g}GiB"
    elif cfg.get("cpu_spill") is False:
        if not mm:
            mm = {g["index"]: f"{max(1, int(g['total_gb'] * 0.9))}GiB" for g in gpus()}
        if mm:
            mm["cpu"] = "0GiB"
    return mm or None


def _gguf_layers(model, cfg):
    ratio = {"fast": 0.9, "balanced": 0.7, "low": 0.45}.get(str(cfg.get("vram_mode") or ""))
    if cfg.get("n_gpu_layers") not in (None, "", -1) or not ratio:
        return int(cfg.get("n_gpu_layers") if cfg.get("n_gpu_layers") not in (None, "") else -1)
    try:
        from llama_cpp import Llama
        meta = Llama(model_path=model, vocab_only=True, verbose=False).metadata
        n = next((int(v) for k, v in meta.items() if str(k).endswith(".block_count")), 0)
        return max(1, int(n * ratio)) if n else -1
    except Exception:  # noqa: BLE001
        return -1


def _load_tokenizer(model):
    from transformers import AutoTokenizer
    try:
        return AutoTokenizer.from_pretrained(model, trust_remote_code=False, local_files_only=True)
    except Exception as first:  # noqa: BLE001
        msg = str(first)
        if not any(w in msg for w in ("vocab", "merges", "backend tokenizer", "sentencepiece", "tiktoken")):
            raise
        path = model
        if not os.path.isdir(path):
            from huggingface_hub import snapshot_download
            path = snapshot_download(model, local_files_only=True)
        from transformers import PreTrainedTokenizerFast
        kw = {}
        for name in ("chat_template.jinja", "chat_template.json"):
            f = os.path.join(path, name)
            if os.path.isfile(f):
                t = open(f, encoding="utf-8").read()
                if name.endswith(".json"):
                    t = json.loads(t).get("chat_template", "")
                kw["chat_template"] = t
                break
        try:
            cfg = json.load(open(os.path.join(path, "tokenizer_config.json"), encoding="utf-8"))
            if cfg.get("chat_template") and "chat_template" not in kw:
                kw["chat_template"] = cfg["chat_template"]
            for k in ("eos_token", "pad_token", "bos_token"):
                v = cfg.get(k)
                v = v.get("content") if isinstance(v, dict) else v
                if isinstance(v, str):
                    kw[k] = v
        except Exception:  # noqa: BLE001
            pass
        kw = {k: v for k, v in kw.items() if v}
        tj = os.path.join(path, "tokenizer.json")
        tries = []
        if os.path.isfile(tj):
            tries.append(lambda: PreTrainedTokenizerFast(tokenizer_file=tj, **kw))
            tries.append(lambda: PreTrainedTokenizerFast(tokenizer_object=__import__("tokenizers").Tokenizer.from_file(tj), **kw))
        vj, mt = os.path.join(path, "vocab.json"), os.path.join(path, "merges.txt")
        if os.path.isfile(vj) and os.path.isfile(mt):
            def _bpe():
                from tokenizers import Tokenizer, decoders, pre_tokenizers
                from tokenizers.models import BPE
                vocab = json.load(open(vj, encoding="utf-8"))
                merges = []
                for line in open(mt, encoding="utf-8").read().splitlines():
                    if line and not line.startswith("#version"):
                        a_b = line.split(" ")
                        if len(a_b) == 2:
                            merges.append((a_b[0], a_b[1]))
                tk = Tokenizer(BPE(vocab=vocab, merges=merges))
                tk.pre_tokenizer = pre_tokenizers.ByteLevel(add_prefix_space=False)
                tk.decoder = decoders.ByteLevel()
                return PreTrainedTokenizerFast(tokenizer_object=tk, **kw)
            tries.append(_bpe)
        tries.insert(0, lambda: PreTrainedTokenizerFast.from_pretrained(path, local_files_only=True))
        last = first
        for t in tries:
            try:
                return t()
            except Exception as e:  # noqa: BLE001
                last = e
        have_tok = os.path.isfile(tj) or (os.path.isfile(vj) and os.path.isfile(mt)) or os.path.isfile(os.path.join(path, "tokenizer.model"))
        if not have_tok:
            raise RuntimeError(tr("モデルのフォルダに、トークナイザーのファイル(tokenizer.json など)がありません。ダウンロードが途中で止まっている可能性があります。モデルの欄の「ダウンロードする」を押すと、足りないファイルだけ続きから取得します。\nフォルダ: {path}", path=path)) from first
        raise RuntimeError(tr("文章のモデルのトークナイザーを読めませんでした: {err}\nモデルのフォルダに tokenizer.json(または vocab.json と merges.txt)があるか確かめてください。transformers を更新すると直ることがあります。", err=f"{type(last).__name__}: {last}")) from first


def _load(cfg, ep=None):
    kind = cfg.get("backend") or "transformers"
    key = json.dumps([kind, cfg.get("model"), cfg.get("gpu_gb"), cfg.get("cpu_gb"), cfg.get("n_gpu_layers"), cfg.get("n_ctx"), cfg.get("load_4bit"), cfg.get("cpu_spill"), cfg.get("vram_mode"),
                      cfg.get("party_kind"), cfg.get("party_loader"), cfg.get("party_chat"), cfg.get("url")], sort_keys=True)
    if _engine["key"] == key and _engine["obj"] is not None:
        return
    PHASE.update(k="load", t=time.time())
    unload()
    model = str(cfg.get("model") or "").strip()
    if kind == "party":
        loaders, chats = _party_split()
        if not loaders or not chats:
            raise RuntimeError(tr("LLM Party が見つかりません。ComfyUI Manager などで入れて、ComfyUI を再起動してください(入れ方は「入れ方を見る」から)。"))
        if cfg.get("party_kind") == "local":
            _free_comfy()
        obj = _party_load(cfg, loaders, chats)
        _engine.update(key=key, obj=obj, kind=kind)
        return
    _free_comfy()
    if kind == "server":
        _engine.update(key=key, obj=model, kind=kind)
        return
    if not model:
        raise ValueError(tr("文章を書く AI のモデルが見つかりません。生成ページの「利用モデルの種類」で文章のモデルを選び、モデルを入れたあとは「モデルの一覧を読み直す」を押してください。"))
    if kind == "gguf":
        if not _have("llama_cpp"):
            raise RuntimeError(tr("llama-cpp-python が入っていません。入れるか、transformers / server を選んでください。"))
        from llama_cpp import Llama
        ts = [float(x) if x not in (None, "") else 0.0 for x in (cfg.get("gpu_gb") or [])]
        ts = ts if sum(ts) > 0 else []
        if not ts and len(gpus()) > 1:
            ts = [g["total_gb"] for g in gpus()]
        obj = Llama(model_path=model, n_ctx=int(cfg.get("n_ctx") or 8192), n_gpu_layers=_gguf_layers(model, cfg),
                    tensor_split=ts if len(ts) > 1 else None, verbose=False)
        _engine.update(key=key, obj=obj, kind=kind)
        return
    if not _have("transformers"):
        raise RuntimeError(tr("transformers が入っていません。"))
    import torch
    from transformers import AutoModelForCausalLM
    _quiet_transformers()
    kw = {"device_map": "auto", "torch_dtype": "auto"}
    mem = _max_memory(cfg)
    if mem:
        kw["max_memory"] = mem
    if cfg.get("load_4bit") and _have("bitsandbytes"):
        from transformers import BitsAndBytesConfig
        kw["quantization_config"] = BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_compute_dtype=torch.bfloat16,
                                                       llm_int8_enable_fp32_cpu_offload=cfg.get("cpu_spill") is not False)
    if not os.path.exists(model) and not _cached(model):
        raise ValueError(tr("モデル {model} がまだダウンロードされていません。モデルの欄の「ダウンロードする」を押してください。", model=model))
    tok = _load_tokenizer(model)
    try:
        import folder_paths
        kw["offload_folder"] = os.path.join(folder_paths.get_temp_directory(), "cca_llm_offload")
    except Exception:  # noqa: BLE001
        pass

    def _open(args):
        try:
            return AutoModelForCausalLM.from_pretrained(model, local_files_only=True, **args)
        except (ValueError, KeyError, OSError):
            import transformers
            loader = getattr(transformers, "AutoModelForImageTextToText", None) or getattr(transformers, "AutoModelForVision2Seq")
            return loader.from_pretrained(model, local_files_only=True, **args)

    def _reset():
        import gc
        gc.collect()
        if torch.cuda.is_available():
            torch.cuda.empty_cache()

    def _open_with_retry(args):
        manual = any(g not in (None, "", 0, "0") for g in (cfg.get("gpu_gb") or [])) or cfg.get("vram_mode") or cfg.get("cpu_gb")
        if manual or "max_memory" not in args:
            return _open(args)
        last = None
        for ratio in (0.85, 0.6, 0.4):
            a = dict(args)
            m = _max_memory(cfg, ratio)
            if m:
                a["max_memory"] = m
            try:
                return _open(a)
            except Exception as e:  # noqa: BLE001
                last = e
                if not any(w in str(e).lower() for w in ("meta tensor", "out of memory", "offload", "cuda")):
                    raise
                _reset()
        raise last

    undo = _hook_progress(_EPOCH[0] if ep is None else ep)
    try:
        try:
            obj = _open_with_retry(kw)
        except _Cancelled:
            raise
        except Exception as first:  # noqa: BLE001
            if "meta tensor" not in str(first).lower():
                raise
            _reset()
            kw2 = {k: v for k, v in kw.items() if k not in ("max_memory", "offload_folder")}
            if torch.cuda.is_available():
                kw2["device_map"] = {"": 0}
                if "quantization_config" in kw2:
                    from transformers import BitsAndBytesConfig
                    kw2["quantization_config"] = BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_compute_dtype=torch.bfloat16)
            else:
                kw2.pop("device_map", None)
            obj = _open(kw2)
    except _Cancelled as e:
        _drop_frames(e)
        raise
    except Exception as e:  # noqa: BLE001
        _reset()
        hint = tr("VRAM が足りない可能性があります。「VRAM の分け方」を低スペック PC 用にするか、「4bit に圧縮して読み込む」を入れてください(4bit にするには bitsandbytes が必要です)。") if any(w in str(e).lower() for w in ("meta tensor", "out of memory", "offload")) else tr("transformers の版が古い可能性があります。ComfyUI の環境で transformers を更新してください。")
        raise RuntimeError(tr("モデルを読み込めませんでした: {err}", err=f"{type(e).__name__}: {e}") + "\n" + hint) from e
    finally:
        undo()
    obj.eval()
    _engine.update(key=key, obj=obj, kind=kind, tok=tok)


def _quiet_transformers():
    import logging

    class _F(logging.Filter):
        def filter(self, record):  # noqa: A003
            m = record.getMessage()
            return not ("falling back to its reference PyTorch implementation" in m)

    seen = set()
    for lg in (logging.getLogger("transformers"), logging.getLogger()):
        for h in list(lg.handlers):
            if id(h) not in seen:
                seen.add(id(h))
                h.addFilter(_F())
        lg.addFilter(_F())


def _clean(text):
    text = re.sub(r"<think>[\s\S]*?</think>", "", text or "")
    text = re.sub(r"^[\s\S]*?</think>", "", text) if "</think>" in text else text
    return text.strip()


def _generate(cfg, messages, params, max_new, ep=None):
    ep = _EPOCH[0] if ep is None else ep
    if not _RUN.acquire(blocking=False):
        PHASE.update(k="wait", t=time.time(), done=0, total=0)
        while not _RUN.acquire(timeout=0.5):
            if _EPOCH[0] != ep:
                raise RuntimeError(tr("中止しました。"))
    try:
        return _generate_run(cfg, messages, params, max_new, ep)
    finally:
        _RUN.release()


def _generate_run(cfg, messages, params, max_new, ep):
    p = {**STORY_PARAMS, **(params or {})}
    kind = cfg.get("backend") or "transformers"
    PHASE.update(k="gen", t=time.time(), done=0, total=0)
    stop = lambda: _EPOCH[0] != ep  # noqa: E731
    if stop():
        raise RuntimeError(tr("中止しました。"))
    cancelled = False
    try:
        _load(cfg, ep)
    except _Cancelled as e:
        _drop_frames(e)
        cancelled = True
    finally:
        PHASE.update(k="gen", t=time.time(), done=0, total=0)
    if cancelled:
        unload()
        raise RuntimeError(tr("中止しました。"))
    if stop():
        if not cfg.get("keep_loaded") and kind != "server":
            unload()
        raise RuntimeError(tr("中止しました。"))
    try:
        if kind == "party":
            loaders, chats = _party_split()
            return _party_chat(cfg, messages, p, max_new, chats, loaders)
        if kind == "server":
            url = str(cfg.get("url") or "http://127.0.0.1:8080/v1").rstrip("/") + "/chat/completions"
            body = {"model": _engine["obj"] or "local", "messages": messages, "max_tokens": max_new, "temperature": p["temperature"],
                    "top_p": p["top_p"], "top_k": p["top_k"], "chat_template_kwargs": {"enable_thinking": bool(p.get("thinking"))}}
            req = urllib.request.Request(url, data=json.dumps(body).encode("utf-8"), headers={"Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=600) as r:
                return _clean(json.loads(r.read().decode("utf-8"))["choices"][0]["message"]["content"])
        if kind == "gguf":
            out = []
            for ch in _engine["obj"].create_chat_completion(messages=messages, max_tokens=max_new, temperature=p["temperature"],
                                                            top_p=p["top_p"], top_k=int(p["top_k"]), stream=True):
                if stop():
                    break
                out.append(ch["choices"][0]["delta"].get("content") or "")
            return _clean("".join(out))
        import torch
        from transformers import StoppingCriteria, StoppingCriteriaList
        tok, mdl = _engine["tok"], _engine["obj"]
        try:
            prompt = tok.apply_chat_template(messages, tokenize=False, add_generation_prompt=True, enable_thinking=bool(p.get("thinking")))
        except TypeError:
            prompt = tok.apply_chat_template(messages, tokenize=False, add_generation_prompt=True)
        ids = tok(prompt, return_tensors="pt").to(mdl.device)

        class _Stop(StoppingCriteria):
            def __call__(self, input_ids, scores, **kw):  # noqa: ANN001
                return torch.full((input_ids.shape[0],), stop(), dtype=torch.bool, device=input_ids.device)

        with torch.no_grad():
            out = mdl.generate(**ids, max_new_tokens=max_new, do_sample=True, temperature=p["temperature"], top_p=p["top_p"],
                               top_k=int(p["top_k"]), stopping_criteria=StoppingCriteriaList([_Stop()]))
        return _clean(tok.decode(out[0][ids["input_ids"].shape[1]:], skip_special_tokens=True))
    finally:
        if not cfg.get("keep_loaded") and kind != "server" and not (kind == "party" and cfg.get("party_kind") != "local"):
            unload()


async def generate(cfg, messages, params=None, max_new=600):
    params = {**(cfg.get("params") or {}), **(params or {})}
    return await asyncio.get_running_loop().run_in_executor(None, _generate, cfg, messages, params, max_new, _EPOCH[0])


def cancel():
    _EPOCH[0] += 1
    _cancel.set()
    try:
        from . import hf_fetch
        hf_fetch.CANCEL.set()
    except Exception:  # noqa: BLE001
        pass


STYLE_RULES = {
    "novel3": "三人称の小説の文体で書く。地の文は過去形を基本にし、情景と心の動きを丁寧に描く。",
    "ln1": "一人称の読みやすい小説の文体で書く。語り手の感じたことを、会話を多めにして軽快に書く。",
    "gamebook": "ゲームブックの文体で、「あなた」を主語にして書く。場面の終わりに、選べる行動を 2〜3 個示す。",
}
LENGTH = {"short": 250, "medium": 500, "long": 900}


def build_story_messages(p):
    """p: {setting, protagonist, style, lorebook, text, note, mode, input, length}"""
    st = p.get("setting") or {}
    pr = st.get("protagonist") or {}
    sys_parts = [tr("あなたは小説の共同執筆者です。指定された設定と文体を守り、物語の続きを書きます。説明や前置きは書かず、本文だけを出力します。")]
    if st.get("genre") or st.get("world") or st.get("theme"):
        sys_parts.append(tr("【世界観・ジャンル・テーマ】") + "\n" + " / ".join(tr(str(x)) for x in (st.get("genre"), st.get("theme")) if x) + ("\n" + st["world"] if st.get("world") else ""))
    if pr.get("mode") == "set":
        sys_parts.append(tr("【主人公】名前: {n} / 一人称: {f} / 性別: {g}\n{d}", n=pr.get("name") or "-", f=pr.get("first") or "-", g=pr.get("gender") or "-", d=pr.get("desc") or ""))
    elif pr.get("mode") == "you":
        sys_parts.append(tr("【主人公】名前を出さず、二人称「あなた」で進める。"))
    free = str(st.get("styleFree") or "").strip()
    if st.get("style") == "free":
        if free:
            sys_parts.append(tr("【文体・視点の指定】") + "\n" + free)
    else:
        sys_parts.append(tr("【文体】") + tr(STYLE_RULES.get(st.get("style") or "novel3", STYLE_RULES["novel3"])))
        if free:
            sys_parts.append(tr("【文体・視点の指定(上の文体より優先する)】") + "\n" + free)
    if st.get("rules"):
        sys_parts.append(tr("【守るルール】") + "\n" + st["rules"])
    text = p.get("text") or ""
    hit = []
    tail = text[-4000:] + " " + (p.get("input") or "")
    for e in p.get("lorebook") or []:
        keys = [k.strip() for k in re.split(r"[,、\n]", str(e.get("keys") or "")) if k.strip()]
        if e.get("always") or p.get("lore_all") or any(k in tail for k in keys):
            hit.append(f"・{e.get('name') or (keys[0] if keys else '')}: {e.get('body') or ''}")
    if hit:
        sys_parts.append(tr("【登場人物・用語の設定(関係する分だけ)】") + "\n" + "\n".join(hit[:12]))
    if str(p.get("series_ctx") or "").strip():
        sys_parts.append(tr("【これまでの話(続きとして書く)】") + "\n" + str(p["series_ctx"]).strip()[:3000])
    budget = int(p.get("context_chars") or 6000)
    ctx = text[-budget:] if len(text) > budget else text
    if len(text) > budget and p.get("summary"):
        ctx = tr("【ここまでのあらすじ】") + p["summary"] + "\n" + tr("【直近の本文】") + "\n" + ctx
    mode, inp = p.get("mode") or "continue", (p.get("input") or "").strip()
    if mode == "start":
        ctx = ""
    if mode == "do" and inp:
        ask = tr("主人公は次の行動をとる: {inp}\nその行動の結果と周りの様子を、続きとして書いてください。", inp=inp)
    elif mode == "say" and inp:
        ask = tr("主人公は次のように言う: 「{inp}」\nそれに対する周りの反応と続きを書いてください。", inp=inp)
    else:
        if ctx:
            ask = tr("続きを書いてください。") + (" " + tr("方向の指示: {inp}", inp=inp) if inp else "")
        else:
            ask = tr("上の設定に沿って、物語の書き出し(冒頭の場面)を書いてください。") + (" " + (tr("始めたい内容: {inp}", inp=inp) if mode == "start" else tr("方向の指示: {inp}", inp=inp)) if inp else "")
    note = (p.get("note") or "").strip()
    user = (ctx + "\n\n" if ctx else "") + (tr("【著者の注釈(今の場面の指示)】") + note + "\n" if note else "") + ask
    return [{"role": "system", "content": "\n\n".join(sys_parts)}, {"role": "user", "content": user}], LENGTH.get(p.get("length") or "medium", 500)


IDEA_KINDS = {
    "stuck": "物語が行き詰まっています。次の展開の案を、方向性の違うものを 5 つ、1 つ 2 文で出してください。",
    "idea": "この設定から広げられる物語のアイデアを 5 つ、1 つ 2 文で出してください。",
    "world": "この世界観を深める設定(場所・組織・決まりごと)を 5 つ出してください。",
    "chara": "物語に加えられる登場人物の案を 4 人、名前・役割・性格を 1 行ずつで出してください。",
    "summary": "ここまでの本文を、200 字以内のあらすじにまとめてください。",
}


def build_idea_messages(p):
    msgs, _ = build_story_messages({**p, "mode": "continue", "input": "", "lore_all": True})
    msgs[-1]["content"] = (p.get("text") or "")[-5000:] + "\n\n" + tr(IDEA_KINDS.get(p.get("kind") or "idea", IDEA_KINDS["idea"])) + " " + tr("番号付きで書き、本文は書かない。")
    return msgs


def build_character_messages(p):
    msgs, _ = build_story_messages({**p, "mode": "continue", "input": "", "lore_all": True})
    msgs[-1]["content"] = (p.get("text") or "")[-5000:] + "\n\n" + (
        tr("物語に加えられる登場人物の案を、すでにいる人物とは別に 4 人、JSON の配列だけで出力してください。"
        "各要素のキーは name(名前)、keys(本文にその人物が出てきたとき、設定を読ませるための呼び名。, 区切り)、body(役割・性格・見た目などの設定を 2 文)。本文は書かない。"))
    return msgs


def parse_characters(text):
    data = parse_json(text)
    if isinstance(data, dict):
        data = data.get("characters") or data.get("people") or [data]
    out = []
    for x in data if isinstance(data, list) else []:
        if not isinstance(x, dict):
            continue
        name = str(x.get("name") or "").strip()
        if not name:
            continue
        keys = x.get("keys")
        keys = ", ".join(str(k).strip() for k in keys if str(k).strip()) if isinstance(keys, list) else str(keys or "").strip()
        out.append({"name": name[:60], "keys": keys[:200] or name[:60], "body": str(x.get("body") or x.get("desc") or "").strip()[:600]})
    return out[:8]


def build_title_messages(p):
    text = str(p.get("text") or "")[:3000]
    return [{"role": "system", "content": tr("あなたは小説の編集者です。説明や前置きは書かず、題名だけを出力します。")},
            {"role": "user", "content": text + "\n\n" + tr("上の文章にふさわしい題名を、20 字以内で 1 つだけ書いてください。かぎかっこ・説明・番号は付けない。")}]


def clean_title(t):
    t = _clean(t).strip().splitlines()[0] if _clean(t).strip() else ""
    t = re.sub(r'^[\s「『"\'#*\d.、)）]+|[\s」』"\']+$', "", t)
    return t[:40 if re.search("[ぁ-んァ-ヶ一-龥]", t) else 80]


def build_synopsis_messages(p):
    text = str(p.get("text") or "")
    if len(text) > 9000:
        text = text[:3000] + "\n……\n" + text[-6000:]
    return [{"role": "system", "content": tr("あなたは小説の編集者です。説明や前置きは書かず、あらすじだけを出力します。")},
            {"role": "user", "content": text + "\n\n" + tr("上の文章のあらすじを、200 字以内の 1 つの段落で書いてください。見出し・番号・箇条書きは使わない。")}]


STYLE_NAMES = {"novel3": "小説風(三人称)", "ln1": "ライトノベル風(一人称)", "gamebook": "TRPG・ゲームブック風"}


def setting_brief(p, scene=""):
    st = p.get("setting") or {}
    pr = st.get("protagonist") or {}
    out = []
    w = " / ".join(tr(str(x)) for x in (st.get("genre"), st.get("theme")) if x)
    if w or st.get("world"):
        out.append(tr("【世界観】") + w + ("\n" + str(st["world"])[:600] if st.get("world") else ""))
    if pr.get("mode") == "set" and (pr.get("name") or pr.get("desc")):
        out.append(tr("【主人公】{n} / {g}\n{d}", n=pr.get("name") or "-", g=pr.get("gender") or "-", d=str(pr.get("desc") or "")[:300]))
    sty = STYLE_NAMES.get(st.get("style") or "", "")
    if sty or str(st.get("styleFree") or "").strip():
        out.append(tr("【文体・雰囲気】") + tr(sty) + (" " + str(st.get("styleFree")).strip()[:200] if str(st.get("styleFree") or "").strip() else ""))
    lore = []
    for e in p.get("lorebook") or []:
        keys = [k.strip() for k in re.split(r"[,、\n]", str(e.get("keys") or "")) if k.strip()] + ([str(e.get("name"))] if e.get("name") else [])
        if e.get("always") or any(k and k in scene for k in keys):
            lore.append(f"・{e.get('name') or (keys[0] if keys else '')}: {str(e.get('body') or '')[:300]}")
    if lore:
        out.append(tr("【登場人物・用語】") + "\n" + "\n".join(lore[:10]))
    return "\n".join(out)


def build_illust_messages(p):
    style = style_for(p.get("model_type"))
    scene = (p.get("scene") or p.get("text") or "")[-2500:]
    chars = setting_brief(p, scene)
    sysm = tr("あなたは挿絵用の画像生成プロンプトを作る係です。出力はプロンプト 1 本だけ(説明・見出し・引用符なし)。\n書き方: ") + tr(ILLUST_STYLES[style])
    sysm += "\n" + tr("出力は必ず英語。日本語の文字(ひらがな・カタカナ・漢字)は 1 文字も使わない。人物の名前は書かず、髪・目・服装などの見た目で書く。")
    sysm += "\n" + tr("世界観・主人公・文体・登場人物の設定が渡されたときは、それに合う見た目・服装・舞台・雰囲気で書く。")
    return [{"role": "system", "content": sysm}, {"role": "user", "content": (tr("物語の設定:") + f"\n{chars}\n\n" if chars else "") + tr("挿絵にする場面:") + "\n" + scene}], style


def build_seed_messages(p):
    st = p.get("setting") or {}
    desc = p.get("image_desc") or ""
    return [{"role": "system", "content": tr("あなたは小説の書き出しを作る係です。本文だけを出力します。") + "\n" + tr(STYLE_RULES.get(st.get("style") or "novel3", STYLE_RULES["novel3"])) + (("\n" + str(st.get("styleFree")).strip()) if str(st.get("styleFree") or "").strip() else "")},
            {"role": "user", "content": tr("次の画像の説明から、物語の書き出し(300 字ほど)を書いてください。") + f"\n{desc}\n" + (tr("世界観: ") + st.get("world", "") if st.get("world") else "")}]


def build_from_image_messages(p):
    desc = str(p.get("image_desc") or "")[:3000]
    return [{"role": "system", "content": tr("JSON だけを出力する。説明や前置きは書かない。")},
            {"role": "user", "content": tr("次の画像の説明から、この画像を物語の始まりにする設定を作り、JSON のオブジェクト 1 つで出力してください。\n"
             "キー: genre(ジャンル。短く), theme(テーマ。短く), world(世界観・舞台の説明を 3 文ほど), "
             "protagonist(主人公。{name, first(一人称), gender, desc(性格・立場・見た目を 2 文)}), "
             "style(文体。novel3 = 小説風(三人称) / ln1 = ライトノベル風(一人称) / gamebook = ゲームブック風 のどれか), "
             "styleFree(文体の追加の指定を 1 文), lorebook(画像に出てくる人物・場所・物の設定。[{name, keys(呼び名を , 区切り), body(2 文)}] を 3 つまで)。\n") + tr("画像の説明:") + "\n" + desc}]


def parse_from_image(text):
    d = parse_json(text)
    if not isinstance(d, dict):
        return {}
    s = lambda v, n: str(v or "").strip()[:n]  # noqa: E731
    pr = d.get("protagonist") if isinstance(d.get("protagonist"), dict) else {}
    lore = []
    for x in d.get("lorebook") if isinstance(d.get("lorebook"), list) else []:
        if isinstance(x, dict) and s(x.get("name"), 60):
            keys = x.get("keys")
            keys = ", ".join(str(k).strip() for k in keys if str(k).strip()) if isinstance(keys, list) else s(keys, 200)
            lore.append({"name": s(x.get("name"), 60), "keys": keys[:200] or s(x.get("name"), 60), "body": s(x.get("body"), 600)})
    return {"genre": s(d.get("genre"), 60), "theme": s(d.get("theme"), 60), "world": s(d.get("world"), 1200),
            "protagonist": {"name": s(pr.get("name"), 60), "first": s(pr.get("first"), 20), "gender": s(pr.get("gender"), 20), "desc": s(pr.get("desc"), 600)} if pr else None,
            "style": s(d.get("style"), 20), "styleFree": s(d.get("styleFree"), 300), "lorebook": lore[:5]}


def random_protagonist_messages(p):
    st = p.get("setting") or {}
    return [{"role": "system", "content": tr("JSON だけを出力する。")},
            {"role": "user", "content": tr("次の世界観に合う主人公を 1 人作り、JSON で出力してください。キーは name, first(一人称), gender, desc(性格・立場を 2 文)。\n世界観: ") + " ".join(tr(str(st.get(k) or "")) for k in ("genre", "theme", "world"))}]


def parse_json(text):
    m = re.search(r"[\[{][\s\S]*[\]}]", text or "")
    if not m:
        return None
    try:
        return json.loads(m.group(0))
    except Exception:  # noqa: BLE001
        return None


PROOF_SYSTEM = (
    "あなたは日本語の校正者です。誤字・脱字・変換ミス・助詞の誤り・表記ゆれ・重複・不自然な言い回しだけを見つけます。\n"
    "守ること: 文章の意味を変えない。書き換え(リライト)をしない。文体・言葉づかいは直さない。修正が必要な箇所だけを出力する。\n"
    "出力は JSON の配列だけ。各要素は {\"original\": 原文のままの該当部分(短く), \"fixed\": 直した形, \"reason\": 理由(15 字以内), "
    "\"context\": original を含む一文(原文のまま、変えずに写す)}。"
    "問題が無いときは [] だけを出力する。\n"
    "《》で囲んだ読み(ルビ)・[[ ]] で囲んだ記号・行頭の # は書き方の決まりなので、直さない。"
)


_RANUKI = re.compile(r"(?:見|食べ|来|出|着|寝|起き|考え|覚え|信じ|助け|捨て|続け|避け|逃げ|別れ)れ(?:る|ない|た|ます|なかった)")


def _sentences(text):
    return [(m.start(), m.group(0)) for m in re.finditer(r"[^。！？\n]+[。！？]?", text)]


def builtin_issues(text):
    out = []

    def put(st, en, why, fixed=""):
        out.append({"start": st, "end": en, "original": text[st:en], "fixed": fixed, "reason": tr(why), "source": "rule"})

    rules = [
        (r"([、。])\1+", "句読点の重なり"), (r"([ぁ-んァ-ヶ一-鿿])  +([ぁ-んァ-ヶ一-鿿])", "不要な空白"),
        (r"[！？](?=[^！？\n」』）])", "感嘆符・疑問符の後に空白がない"), (r"([ぁ-ん]{1,3}[はがをにで])\1", "同じ助詞の重なり"),
        (r"[０-９]+[0-9]|[0-9]+[０-９]", "全角・半角の数字の混在"),
        (r"[^、。！？\n「」『』（）\s]{0,20}(?:(?![実又或])[一-鿿々ァ-ヶーA-Za-z0-9０-９]|こと|もの|これ|それ|あれ|ここ|そこ|ところ|とき|ほう|わけ|ため|さん|くん|ちゃん|たち|の)は、[^、。！？\n「」『』]{0,30}?(?:(?![実又或])[一-鿿々ァ-ヶーA-Za-z0-9０-９]|こと|もの|これ|それ|あれ|ここ|そこ|ところ|とき|ほう|わけ|ため|さん|くん|ちゃん|たち|の)は(?!ず|じ|っ|しゃ|るか|やく)", "「は」が一文の中で続いています。"),
        (r"[^、。！？\n「」『』（）\s]{0,20}(けれども|けれど|けど|ので|のに|から|が)、[^、。！？\n「」『』]{1,40}\1、", "同じつなぎ方が続いています(〜が、〜が、など)。"),
        (r"(?:[一-鿿々ァ-ヶーA-Za-z0-9０-９]{1,12}の){3,}", "「の」が 3 回以上続いています。"),
    ]
    for rx, why in rules:
        for m in re.finditer(rx, text):
            put(m.start(), m.end(), why)
    for m in re.finditer(r"(?m)^[ \t\u3000]+$", text):
        put(m.start(), m.end(), "スペースだけの行があります。")
    for m in _RANUKI.finditer(text):
        put(m.start(), m.end(), "ら抜き言葉です。", m.group(0).replace("れ", "られ", 1))
    for st, sen in _sentences(text):
        if len(sen) > 100:
            put(st, st + len(sen), "一文が長すぎます(100 字を超えています)。")
        elif sen.count("、") >= 5:
            put(st, st + len(sen), "読点(、)が多すぎます。")
    pos = 0
    for line in text.split("\n"):
        for o, c in (("「", "」"), ("『", "』")):
            stack = []
            for i, ch in enumerate(line):
                if ch == o:
                    stack.append(i)
                elif ch == c:
                    if stack:
                        stack.pop()
                    else:
                        put(pos + i, pos + i + 1, "カギ括弧が閉じられていません(対応する開きがありません)。")
            for i in stack:
                put(pos + i, pos + i + 1, "カギ括弧が閉じられていません。")
        pos += len(line) + 1
    for m in re.finditer(r"\.{3,}|・{3,}|．{3,}", text):
        put(m.start(), m.end(), "三点リーダーは「…」を使います。", "……")
    for m in re.finditer(r"(?<!…)…(?!…)", text):
        put(m.start(), m.end(), "「…」は 2 つ重ねて「……」と書くのが一般的です。", "……")
    return out


def textlint_install():
    npm = shutil.which("npm")
    if not npm:
        raise RuntimeError(tr("Node.js が見つかりません。入れなくても、組み込みのルールで調べられます。"))
    d = _textlint_dir()
    pj = os.path.join(d, "package.json")
    if not os.path.isfile(pj):
        with open(pj, "w", encoding="utf-8") as fh:
            json.dump({"name": "cca-textlint", "private": True}, fh)
    r = subprocess.run([npm, "install", "--no-audit", "--no-fund", "textlint", "textlint-rule-preset-japanese"],
                       cwd=d, capture_output=True, text=True, timeout=900, encoding="utf-8")
    if r.returncode != 0:
        raise RuntimeError(tr("textlint を入れられませんでした。") + (r.stderr or "")[-200:])
    with open(os.path.join(d, ".textlintrc.json"), "w", encoding="utf-8") as fh:
        json.dump({"rules": {"preset-japanese": True}}, fh)
    return True


def textlint_issues(text):
    cmd, wd = _textlint_cmd()
    if not cmd:
        raise RuntimeError(tr("textlint が見つかりません。文章編集の「校正」にある説明のとおりに入れてください。"))
    rc = os.path.join(wd, ".textlintrc.json")
    if not os.path.isfile(rc) and os.path.isdir(os.path.join(wd, "node_modules", "textlint-rule-preset-japanese")):
        with open(rc, "w", encoding="utf-8") as fh:
            json.dump({"rules": {"preset-japanese": True}}, fh)
    r = subprocess.run(cmd + ["--stdin", "--stdin-filename", "a.txt", "--format", "json"], input=text, capture_output=True, text=True, timeout=120, encoding="utf-8", cwd=wd)
    try:
        data = json.loads(r.stdout or "[]")
    except Exception:  # noqa: BLE001
        raise RuntimeError(tr("textlint の結果を読めませんでした。") + (r.stderr or "")[:200])
    back, u = {}, 0
    for i, ch in enumerate(text):
        back[u] = i
        u += 2 if ord(ch) > 0xFFFF else 1
    back[u] = len(text)
    n16 = u

    def cp(x, end=False):
        x = max(0, min(int(x), n16))
        if x in back:
            return back[x]
        i = back.get(x - 1, len(text))
        return min(i + 1, len(text)) if end else i

    offs, a = [], 0
    for ln in text.split("\n"):
        offs.append(a)
        a += sum(2 if ord(c) > 0xFFFF else 1 for c in ln) + 1
    out = []
    for f in data:
        for m in f.get("messages", []):
            ln = max(1, int(m.get("line", 1))) - 1
            col = max(1, int(m.get("column", 1))) - 1
            s16 = (offs[ln] if ln < len(offs) else 0) + col
            fx = m.get("fix") or {}
            rng = fx.get("range") or [s16, s16 + 1]
            st, en = cp(rng[0]), cp(rng[1], True)
            out.append({"start": st, "end": en, "original": text[st:en],
                        "fixed": fx.get("text", "") if fx else "", "reason": str(m.get("message", ""))[:80], "source": "textlint"})
    return out


def _chunks(text, size=1200):
    paras, cur, a, start = text.split("\n"), "", 0, 0
    out = []
    for ln in paras:
        if cur and len(cur) + len(ln) > size:
            out.append((start, cur))
            cur, start = "", a
        cur += ln + "\n"
        a += len(ln) + 1
    if cur:
        out.append((start, cur))
    return out


def _proof_chunk(cfg, offset, chunk, extra):
    sysm = PROOF_SYSTEM + (("\n追加の指示: " + extra) if extra else "")
    out = _generate(cfg, [{"role": "system", "content": sysm}, {"role": "user", "content": chunk}], {**PROOF_PARAMS, **(cfg.get("params") or {})}, 1500)
    arr = parse_json(out)
    res, used = [], 0
    for e in arr if isinstance(arr, list) else []:
        o = str(e.get("original") or "")
        if not o or o == str(e.get("fixed") or ""):
            continue
        i, ctx = -1, str(e.get("context") or "")
        if ctx and o in ctx:
            c = chunk.find(ctx, used)
            if c < 0:
                c = chunk.find(ctx)
            if c >= 0:
                i = c + ctx.find(o)
        if i < 0:
            i = chunk.find(o, used)
        if i < 0:
            i = chunk.find(o)
        if i < 0:
            continue
        used = i + len(o)
        res.append({"start": offset + i, "end": offset + i + len(o), "original": o, "fixed": str(e.get("fixed") or ""), "reason": str(e.get("reason") or ""), "source": "llm"})
    return res


def _mask_marks(text):
    return re.sub(r"(?m)^(?:!?\[\[[^\]\n]*\]\]|［挿絵[:：][^］\n]*］)$", lambda m: "x" * len(m.group(0)), text)


def _proof_all(cfg, text, engines, extra, ep=None):
    ep = _EPOCH[0] if ep is None else ep
    issues = []
    plain = _mask_marks(text)
    if "rule" in engines:
        issues += builtin_issues(plain)
    if "textlint" in engines:
        if _textlint_cmd()[0] is not None:
            issues += textlint_issues(plain)
        elif "rule" not in engines:
            issues += builtin_issues(plain)
    if "llm" in engines:
        keep = cfg.get("keep_loaded")
        cfg = {**cfg, "keep_loaded": True}
        try:
            for off, ch in _chunks(plain):
                if _EPOCH[0] != ep:
                    break
                issues += _proof_chunk(cfg, off, ch, extra)
        finally:
            if not keep and cfg.get("backend") != "server" and not (cfg.get("backend") == "party" and cfg.get("party_kind") != "local"):
                with _RUN:
                    unload()
    issues.sort(key=lambda x: (x["start"], -x["end"]))
    out, last = [], -1
    for it in issues:
        if it["start"] >= last:
            out.append(it)
            last = it["end"]
    return out


async def proofread(cfg, text, engines, extra=""):
    return await asyncio.get_running_loop().run_in_executor(None, _proof_all, cfg, text, engines, extra, _EPOCH[0])


def import_file(name, raw):
    ext = os.path.splitext(name)[1].lower()
    if ext in (".txt", ".md", ".markdown", ".text"):
        for enc in ("utf-8-sig", "cp932", "utf-16"):
            try:
                return raw.decode(enc)
            except Exception:  # noqa: BLE001
                continue
        return raw.decode("utf-8", "replace")
    if ext == ".docx":
        ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
        with zipfile.ZipFile(io.BytesIO(raw)) as z:
            root = ET.fromstring(z.read("word/document.xml"))
        paras = []
        for p in root.iter("{%s}p" % ns["w"]):
            paras.append("".join((t.text or "") for t in p.iter("{%s}t" % ns["w"])))
        return "\n".join(paras)
    if ext == ".pdf":
        try:
            from pypdf import PdfReader
        except Exception:  # noqa: BLE001
            try:
                from PyPDF2 import PdfReader  # type: ignore
            except Exception:  # noqa: BLE001
                raise RuntimeError(tr("PDF の読み込みには pypdf が必要です(pip install pypdf)。"))
        rd = PdfReader(io.BytesIO(raw))
        return "\n\n".join((pg.extract_text() or "") for pg in rd.pages)
    raise ValueError(tr("読み込めるのは txt・md・docx・pdf です。"))


def _ruby_html(s, vertical=True):
    s = xesc(s)
    s = re.sub(r"[|｜]([^《]+)《([^》]+)》", r"<ruby>\1<rt>\2</rt></ruby>", s)
    s = re.sub(r"([一-鿿々]+)《([^》]+)》", r"<ruby>\1<rt>\2</rt></ruby>", s)
    s = re.sub(r"《《([^》]+)》》", r'<em class="sesame">\1</em>', s)
    sz = {"大": 1.5, "小": 0.7}

    def deco(m):
        k, tx = m.group(1), m.group(2)
        st = []
        z = re.search(r"大|小|\d{2,3}%", k)
        if z:
            st.append("font-size:%gem" % (sz.get(z.group(0)) or min(4, max(0.3, int(z.group(0)[:-1]) / 100))))
        if "太" in k:
            st.append("font-weight:bold")
        if "斜" in k:
            st.append("font-style:italic")
        ln = [n for c, n in (("下", "underline"), ("消", "line-through")) if c in k]
        if ln:
            st.append("text-decoration:" + " ".join(ln))
        return '<span style="%s">%s</span>' % (";".join(st), tx)

    s = re.sub(r"\[\[((?:大|小|太|斜|下|消|\d{2,3}%)+):([^\]\n]+)\]\]", deco, s)
    return s


def to_epub(title, author, paras, vertical=True, images=None):
    uid = "cca-" + time.strftime("%Y%m%d%H%M%S")
    body, toc = [], []
    for i, p in enumerate(paras):
        t, tx = p.get("type", "p"), p.get("text", "")
        if t in ("h1", "h2"):
            toc.append((f"h{i}", tx))
            body.append(f'<{t} id="h{i}">{_ruby_html(tx)}</{t}>')
        elif t == "img" and (images or {}).get(tx):
            body.append(f'<p class="img"><img src="images/{xesc(tx)}" alt=""/></p>')
        elif t == "br":
            body.append('<p class="br">&#160;</p>')
        else:
            body.append(f"<p>{_ruby_html(tx)}</p>")
    css = ("html{%s}body{line-height:1.8}p{margin:0;text-indent:1em}h1,h2{font-weight:bold;text-indent:0;margin:1.5em 0}"
           "p.br{height:1em}p.img{text-indent:0;text-align:center}img{max-width:100%%;max-height:100%%}ruby rt{font-size:.5em}em.sesame{font-style:normal;text-emphasis:filled sesame}"
           % ("writing-mode:vertical-rl;-epub-writing-mode:vertical-rl" if vertical else "")) 
    xhtml = ('<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="ja">'
             f'<head><title>{xesc(title)}</title><link rel="stylesheet" href="style.css" type="text/css"/></head><body>' + "\n".join(body) + "</body></html>")
    nav = ('<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>toc</title></head><body>'
           '<nav epub:type="toc"><ol>' + "".join(f'<li><a href="book.xhtml#{a}">{xesc(b)}</a></li>' for a, b in toc or [("", title)]) + "</ol></nav></body></html>")
    imgs = list((images or {}).items())
    man = "".join(f'<item id="im{i}" href="images/{xesc(n)}" media-type="{"image/png" if n.endswith("png") else "image/jpeg"}"/>' for i, (n, _) in enumerate(imgs))
    opf = ('<?xml version="1.0" encoding="UTF-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid" xml:lang="ja">'
           f'<metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="uid">{uid}</dc:identifier><dc:title>{xesc(title)}</dc:title>'
           f'<dc:creator>{xesc(author or "")}</dc:creator><dc:language>ja</dc:language><meta property="dcterms:modified">{time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}</meta></metadata>'
           '<manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="css" href="style.css" media-type="text/css"/>'
           f'<item id="book" href="book.xhtml" media-type="application/xhtml+xml"/>{man}</manifest>'
           f'<spine page-progression-direction="{"rtl" if vertical else "ltr"}"><itemref idref="book"/></spine></package>')
    cont = ('<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles>'
            '<rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>')
    buf = io.BytesIO()
    import base64
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("mimetype", "application/epub+zip", compress_type=zipfile.ZIP_STORED)
        z.writestr("META-INF/container.xml", cont)
        z.writestr("OEBPS/content.opf", opf)
        z.writestr("OEBPS/nav.xhtml", nav)
        z.writestr("OEBPS/book.xhtml", xhtml)
        z.writestr("OEBPS/style.css", css)
        for n, d in imgs:
            z.writestr("OEBPS/images/" + n, base64.b64decode(str(d).split(",", 1)[-1]))
    return buf.getvalue()


def register(routes, web):
    def ok(**kw):
        return web.json_response({"ok": True, **kw})

    def bad(e, code=400):
        return web.json_response({"ok": False, "error": str(e)}, status=code)

    _INFO = {"t": 0.0, "v": None}

    @routes.get("/cca_story/info")
    async def _info(request):
        import asyncio
        import time as _t
        try:
            fresh = request.query.get("fresh") == "1"
            if fresh or _INFO["v"] is None or _t.time() - _INFO["t"] > 5:
                _INFO["v"] = await asyncio.get_running_loop().run_in_executor(None, info)
                _INFO["t"] = _t.time()
            return ok(**_INFO["v"])
        except Exception as e:  # noqa: BLE001
            return bad(e, 500)

    @routes.get("/cca_story/list")
    async def _list(request):
        kind = "manuscript" if request.query.get("kind") == "manuscript" else "story"
        return ok(items=list_items(kind))

    @routes.get("/cca_story/load")
    async def _load_item(request):
        try:
            kind = "manuscript" if request.query.get("kind") == "manuscript" else "story"
            return ok(data=load_item(kind, request.query.get("id")))
        except Exception as e:  # noqa: BLE001
            return bad(e, 404)

    @routes.post("/cca_story/save")
    async def _save(request):
        try:
            d = await request.json()
            kind = "manuscript" if d.get("kind") == "manuscript" else "story"
            return ok(id=save_item(kind, d.get("id"), d.get("data") or {}))
        except Exception as e:  # noqa: BLE001
            return bad(e)

    @routes.post("/cca_story/delete")
    async def _delete(request):
        d = await request.json()
        return ok(deleted=delete_item("manuscript" if d.get("kind") == "manuscript" else "story", d.get("id")))

    _FETCH = {}

    def _fetch_job(repo):
        from . import hf_fetch
        try:
            hf_fetch._ensure_repo(repo, tr("文章"), tokenizer=True)
            _FETCH[repo] = {"active": False, "error": ""}
        except BaseException as e:  # noqa: BLE001
            _FETCH[repo] = {"active": False, "error": str(e)}

    @routes.post("/cca_story/fetch_model")
    async def _fetch_model(request):
        try:
            repo = str((await request.json()).get("repo") or "").strip()
            if repo not in {c["cfg"].get("model") for c in choices() if c.get("fetch")}:
                raise ValueError(tr("ダウンロードできるモデルではありません。"))
            if not _FETCH.get(repo, {}).get("active"):
                _FETCH[repo] = {"active": True, "error": ""}
                threading.Thread(target=_fetch_job, args=(repo,), daemon=True).start()
            return ok(active=True)
        except Exception as e:  # noqa: BLE001
            return bad(e)

    @routes.post("/cca_story/fetch_status")
    async def _fetch_status(request):
        repo = str((await request.json()).get("repo") or "").strip()
        s = _FETCH.get(repo) or {"active": False, "error": ""}
        return ok(active=bool(s["active"]), error=s["error"])

    @routes.post("/cca_generator/hf_download")
    async def _hf_download(request):
        try:
            choice = str((await request.json()).get("choice") or "").strip()
            from . import hf_fetch
            if not choice.startswith(hf_fetch.HF_PREFIX):
                raise ValueError(tr("ダウンロードできるモデルではありません。"))
            hf_fetch.allow(choice)
            try:
                await asyncio.to_thread(hf_fetch.prepare, choice, "SenseNova")
            finally:
                hf_fetch.disallow(choice)
            return ok()
        except Exception as e:  # noqa: BLE001
            return bad(e)

    @routes.post("/cca_story/cancel")
    async def _cancel_route(request):
        try:
            ids = (await request.json()).get("ids")
        except Exception:  # noqa: BLE001
            ids = None
        if isinstance(ids, list):
            run = [i for i in ids if (_JOBS.get(str(i)) or {}).get("state") == "run"]
            if not run:
                return ok()
            ids = {str(i) for i in run}
        else:
            ids = None
        cancel()
        now = time.time()
        for jid, j in list(_JOBS.items()):
            if ids is not None and jid not in ids:
                continue
            if j.get("state") == "run":
                j.update(state="error", error=tr("中止しました。"), end=now)
                if j.get("task"):
                    j["task"].cancel()
        return ok()

    @routes.post("/cca_story/unload")
    async def _unload(request):
        unload()
        return ok()

    async def _gen_do(d):
        op = d.get("op") or "write"
        cfg = d.get("llm") or {}
        if op == "write":
            msgs, n = build_story_messages(d)
            return {"text": await generate(cfg, msgs, d.get("params"), n)}
        if op == "ideas":
            return {"text": await generate(cfg, build_idea_messages(d), d.get("params"), 700)}
        if op == "characters":
            t = await generate(cfg, build_character_messages(d), {"temperature": 0.9}, 900)
            return {"data": parse_characters(t), "text": t}
        if op == "seed":
            return {"text": await generate(cfg, build_seed_messages(d), d.get("params"), 600)}
        if op == "from_image":
            t = await generate(cfg, build_from_image_messages(d), {"temperature": 0.7}, 1200)
            return {"data": parse_from_image(t), "text": t}
        if op == "protagonist":
            t = await generate(cfg, random_protagonist_messages(d), {"temperature": 0.9}, 300)
            return {"data": parse_json(t) or {}, "text": t}
        if op == "title":
            return {"text": clean_title(await generate(cfg, build_title_messages(d), d.get("params"), 60))}
        if op == "synopsis":
            return {"text": (await generate(cfg, build_synopsis_messages(d), d.get("params"), 400)).strip()}
        if op == "illust":
            msgs, style = build_illust_messages(d)
            t = await generate(cfg, msgs, {"temperature": 0.7}, 300)
            return {"text": t.strip().strip('"'), "style": style}
        raise ValueError("op")

    @routes.post("/cca_story/generate")
    async def _gen(request):
        try:
            return ok(**await _gen_do(await request.json()))
        except Exception as e:  # noqa: BLE001
            return bad(e, 500)

    async def _proof_do(d):
        iss = await proofread(d.get("llm") or {}, str(d.get("text") or ""), d.get("engines") or ["rule"], str(d.get("extra") or ""))
        return {"issues": iss}

    @routes.post("/cca_story/proofread")
    async def _proof(request):
        try:
            return ok(**await _proof_do(await request.json()))
        except Exception as e:  # noqa: BLE001
            return bad(e, 500)

    async def _hf_do(d):
        choice = str(d.get("choice") or "").strip()
        from . import hf_fetch
        if not choice.startswith(hf_fetch.HF_PREFIX):
            raise ValueError(tr("ダウンロードできるモデルではありません。"))
        hf_fetch.allow(choice)
        try:
            await asyncio.to_thread(hf_fetch.prepare, choice, "SenseNova")
        finally:
            hf_fetch.disallow(choice)
        return {}

    _JOBS = {}
    _JOB_OPS = {"generate": _gen_do, "proofread": _proof_do, "hf_download": _hf_do}

    @routes.post("/cca_story/job_start")
    async def _job_start(request):
        try:
            d = await request.json()
            fn = _JOB_OPS.get(d.get("op"))
            if not fn:
                raise ValueError("op")
            now = time.time()
            for k in [k for k, j in _JOBS.items() if j.get("end") and now - j["end"] > 3600]:
                _JOBS.pop(k, None)
            grp = "llm" if d.get("op") in ("generate", "proofread") else d.get("op")
            if any(j.get("state") == "run" and j.get("grp") == grp for j in _JOBS.values()):
                raise ValueError(tr("ほかの処理を実行中です。終わるか、中止してから、もう一度押してください。"))
            jid = uuid.uuid4().hex
            job = {"state": "run", "start": now, "end": 0, "result": None, "error": "", "grp": grp}
            _JOBS[jid] = job

            async def _run():
                try:
                    job["result"] = await fn(d.get("body") or {})
                    job["state"] = "done"
                except asyncio.CancelledError:
                    job["state"], job["error"] = "error", tr("中止しました。")
                except BaseException as e:  # noqa: BLE001
                    job["state"], job["error"] = "error", str(e) or type(e).__name__
                job["end"] = time.time()
            job["task"] = asyncio.get_running_loop().create_task(_run())
            return ok(id=jid)
        except Exception as e:  # noqa: BLE001
            return bad(e)

    @routes.post("/cca_story/job_status")
    async def _job_status(request):
        jid = str((await request.json()).get("id") or "")
        j = _JOBS.get(jid)
        if not j:
            return ok(state="error", error=tr("処理の記録が見つかりません。ComfyUI を再起動した可能性があります。"), elapsed=0)
        el = round((j["end"] or time.time()) - j["start"], 1)
        if j["state"] == "done":
            return ok(state="done", elapsed=el, result=j["result"])
        return ok(state=j["state"], elapsed=el, error=j["error"], phase=PHASE["k"] if j["state"] == "run" else "", phase_el=round(time.time() - PHASE["t"], 1),
                  done=PHASE.get("done", 0) if j["state"] == "run" else 0, total=PHASE.get("total", 0) if j["state"] == "run" else 0)

    @routes.post("/cca_story/textlint_install")
    async def _tl_install(request):
        try:
            await asyncio.get_running_loop().run_in_executor(None, textlint_install)
            return ok(have=_textlint_cmd()[0] is not None)
        except Exception as e:  # noqa: BLE001
            return bad(e, 500)

    @routes.post("/cca_story/import")
    async def _import(request):
        try:
            reader = await request.multipart()
            f = await reader.next()
            raw = await f.read(decode=False)
            return ok(text=import_file(f.filename or "a.txt", bytes(raw)))
        except Exception as e:  # noqa: BLE001
            return bad(e)

    @routes.post("/cca_story/epub")
    async def _epub(request):
        try:
            d = await request.json()
            data = to_epub(d.get("title") or "book", d.get("author") or "", d.get("paras") or [], bool(d.get("vertical", True)), d.get("images") or {})
            return web.Response(body=data, content_type="application/epub+zip",
                                headers={"Content-Disposition": "attachment; filename=book.epub"})
        except Exception as e:  # noqa: BLE001
            return bad(e, 500)

    @routes.post("/cca_story/pdf_text")
    async def _pdf_text(request):
        try:
            from . import mspdf
            d = await request.json()
            loop = asyncio.get_running_loop()
            data = await loop.run_in_executor(None, lambda: mspdf.build(d.get("pages") or [], d.get("title") or "", d.get("author") or "", d.get("families") or [], d.get("font_key") or "", d.get("fontmap") or {}, d.get("images") or {}))
            return web.Response(body=data, content_type="application/pdf", headers={"Content-Disposition": "attachment; filename=book.pdf"})
        except Exception as e:  # noqa: BLE001
            return bad(e, 500)

    @routes.post("/cca_story/pdf_font")
    async def _pdf_font(request):
        try:
            import base64
            from . import mspdf
            d = await request.json()
            loop = asyncio.get_running_loop()
            r = await loop.run_in_executor(None, lambda: mspdf.pdf_font(d.get("key") or "", str(d.get("text") or "")))
            data = r.pop("data")
            return web.json_response({"ok": True, "b64": base64.b64encode(data).decode("ascii"), **r})
        except Exception as e:  # noqa: BLE001
            return bad(e, 500)

    @routes.post("/cca_story/font_subset")
    async def _font_subset(request):
        try:
            import base64
            from . import mspdf
            d = await request.json()
            loop = asyncio.get_running_loop()
            data = await loop.run_in_executor(None, lambda: mspdf.subset_font(d.get("key") or "", str(d.get("text") or "")))
            return web.json_response({"ok": True, "b64": base64.b64encode(data).decode("ascii")})
        except Exception as e:  # noqa: BLE001
            return bad(e, 500)

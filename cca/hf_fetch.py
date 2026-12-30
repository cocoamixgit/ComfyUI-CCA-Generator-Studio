import ctypes
import json
import os
import shutil
import threading
import time
from pathlib import Path

from .i18n import tr

os.environ.setdefault("HF_HUB_DOWNLOAD_TIMEOUT", "120")
os.environ.setdefault("HF_HUB_ETAG_TIMEOUT", "60")

try:
    from huggingface_hub import constants as _hc
    for _k, _v in (("HF_HUB_DOWNLOAD_TIMEOUT", 120), ("HF_HUB_ETAG_TIMEOUT", 60)):
        if os.environ.get(_k) == str(_v) and getattr(_hc, _k, _v) < _v:
            setattr(_hc, _k, _v)
except Exception:  # noqa: BLE001
    pass

RETRIES = 6

EVENT = "cca_generator.download"
HF_PREFIX = "HF | "
LOCAL_PREFIX = "Local | "
FOLDER_PREFIX = "Folder | "
WEIGHT_EXTS = (".gguf", ".safetensors", ".sft", ".bin", ".pt", ".pth", ".ckpt", ".h5", ".msgpack", ".onnx")


def _send(data):
    try:
        from server import PromptServer
        PromptServer.instance.send_sync(EVENT, data)
    except Exception:  # noqa: BLE001
        pass


def _complete(folder):
    p = Path(folder)
    idx = p / "model.safetensors.index.json"
    if idx.is_file():
        try:
            names = set(json.loads(idx.read_text(encoding="utf-8"))["weight_map"].values())
        except Exception:  # noqa: BLE001
            return False
        return bool(names) and all((p / n).is_file() for n in names)
    if (p / "model.safetensors").is_file():
        return True
    return (p / "config.json").is_file() and any(p.glob("*.safetensors"))


def _cached(repo):
    try:
        from huggingface_hub import snapshot_download
        path = snapshot_download(repo, local_files_only=True)
        if _complete(path):
            return path
    except Exception:  # noqa: BLE001
        pass
    try:
        base = _hub_cache() / ("models--" + repo.replace("/", "--"))
        ref = (base / "refs" / "main").read_text(encoding="utf-8").strip()
        snap = base / "snapshots" / ref
        return str(snap) if _complete(snap) else None
    except Exception:  # noqa: BLE001
        return None


def _busy(err):
    """Hugging Face が混んでいて断られたか(時間をおけば通る)"""
    code = getattr(getattr(err, "response", None), "status_code", 0) or 0
    return code == 429 or 500 <= code < 600


def _fail(model_type, repo, err, where=""):
    if where or _busy(err):
        return tr("[{model_type}] Hugging Face から {repo} をダウンロードできませんでした: {err}", model_type=model_type, repo=repo, err=f"{type(err).__name__}: {err}") + "\n" + (
            tr("Hugging Face が混んでいて、断られました。何回かやり直しましたが、通りませんでした。少し時間をおいて、もう一度「ダウンロードする」を押してください(途中まで入ったファイルは続きから入ります)。") if _busy(err)
            else tr("ネットにつながっているかを確かめて、もう一度「ダウンロードする」を押してください(途中まで入ったファイルは続きから入ります)。")) + (
            tr("手で入れるときは、https://huggingface.co/{repo} からファイルを落として、{where} に入れます。", repo=repo, where=where) if where else "")
    return tr("[{model_type}] Hugging Face から {repo} をダウンロードできませんでした: {err}\n"
              "ネットにつながっているかを確かめて、もう一度生成してください(途中まで入ったファイルは続きから入ります)。"
              "手でダウンロードするときは「📋 モデルの選び方・ライセンス」の手順で models/sensenova に入れ、「Local | …」を選びます。",
              model_type=model_type, repo=repo, err=f"{type(err).__name__}: {err}")


def _space(model_type, repo, where, need):
    try:
        Path(where).mkdir(parents=True, exist_ok=True)
        free = shutil.disk_usage(where).free
    except OSError:
        return
    if free < need:
        raise ValueError(tr("[{model_type}] 空き容量が足りません。{repo} にはあと {need} GB 必要ですが、空きは {free} GB です({where})。",
                            model_type=model_type, repo=repo, need=round(need / 1e9, 1), free=round(free / 1e9, 1), where=str(where)))


CANCEL = threading.Event()


def _stop_thread(t):
    try:
        if t.ident:
            ctypes.pythonapi.PyThreadState_SetAsyncExc(ctypes.c_ulong(t.ident), ctypes.py_object(KeyboardInterrupt))
    except Exception:  # noqa: BLE001
        pass
    t.join(3)


def _direct(repo, name, dest, box):
    """配布元から直接、少しずつ受け取って書き込む。書いた分がそのまま進み具合になり、止まったら続きからやり直す。
    (hf_hub_download は、別の受け取り方(xet)に回されると、0% のまま動かなくなったり、進み具合が分からなかったりするため)"""
    import requests
    from huggingface_hub import hf_hub_url
    from huggingface_hub.utils import build_hf_headers
    out = Path(dest) / name
    part = out.with_name(out.name + ".part")
    out.parent.mkdir(parents=True, exist_ok=True)
    have = part.stat().st_size if part.is_file() else 0
    head = {**build_hf_headers(), "Accept-Encoding": "identity", **({"Range": f"bytes={have}-"} if have else {})}
    with requests.get(hf_hub_url(repo, name), headers=head, stream=True, timeout=(15, 30), allow_redirects=True) as res:
        if have and res.status_code == 416:  # もう全部入っている・大きさが合わない: はじめからやり直す
            part.unlink(missing_ok=True)
        res.raise_for_status()
        if have and res.status_code != 206:
            have = 0
        total = have + int(res.headers.get("Content-Length") or 0)
        box["size"] = total
        with open(part, "ab" if have else "wb") as f:
            for chunk in res.iter_content(1 << 20):
                if box.get("stop") or CANCEL.is_set():
                    return None
                f.write(chunk)
                have += len(chunk)
                box["got"] = have
    if total and have != total:
        raise OSError(f"{name}: {have} / {total}")
    os.replace(part, out)
    return str(out)


def _download(model_type, repo, files, watch, where="", **kw):
    from huggingface_hub import hf_hub_download
    import comfy.model_management as mm
    total = sum(s for _, s in files) or 1
    done = 0
    CANCEL.clear()
    for i, (name, size) in enumerate(files):
        box = {}

        def run(name=name):
            err = None
            for attempt in range(RETRIES):
                try:
                    box["path"] = _direct(repo, name, kw["local_dir"], box) if kw.get("local_dir") else hf_hub_download(repo, name, **kw)
                    return
                except BaseException as e:  # noqa: BLE001
                    err = e
                    if attempt + 1 < RETRIES and not box.get("stop"):
                        time.sleep(min(60, 10 * (attempt + 1)) if _busy(e) else min(30, 3 * (attempt + 1)))
            box["err"] = err
        t = threading.Thread(target=run, daemon=True)
        t.start()
        last = 0.0
        while t.is_alive():
            t.join(0.5)
            part = 0
            try:
                inc = sorted(Path(watch).rglob("*.incomplete"), key=lambda f: f.stat().st_mtime) if Path(watch).is_dir() else []
                part = min(size, inc[-1].stat().st_size) if inc else 0
                part = min(size, box["got"]) if "got" in box else part
            except OSError:
                pass
            now = time.time()
            if now - last >= 0.5:
                last = now
                _send({"repo": repo, "file": name, "index": i + 1, "count": len(files), "done": done + part, "total": total})
            if CANCEL.is_set():
                box["stop"] = True
                _stop_thread(t)
                raise ValueError(tr("ダウンロードを中止しました。もう一度「ダウンロードする」を押すと、続きから入ります。"))
            try:
                mm.throw_exception_if_processing_interrupted()
            except BaseException:
                box["stop"] = True
                raise
        if "err" in box:
            raise ValueError(_fail(model_type, repo, box["err"], where)) from box["err"]
        done += size
    _send({"repo": repo, "done": total, "total": total, "count": len(files), "finished": True})


def _files_of(model_type, repo):
    from huggingface_hub import HfApi
    for attempt in range(4):
        try:
            info = HfApi().model_info(repo, files_metadata=True)
            break
        except Exception as e:  # noqa: BLE001
            if attempt == 3 or not _busy(e):
                raise ValueError(_fail(model_type, repo, e)) from e
            time.sleep(5 * (attempt + 1))
    return [(s.rfilename, int(getattr(s, "size", 0) or 0)) for s in (info.siblings or []) if s.rfilename != ".gitattributes"]


def has_tokenizer(path):
    p = Path(path)
    return any((p / n).is_file() for n in ("tokenizer.json", "tokenizer.model")) or ((p / "vocab.json").is_file() and (p / "merges.txt").is_file())


def _ensure_repo(repo, model_type, tokenizer=False):
    c = _cached(repo)
    if c and (not tokenizer or has_tokenizer(c)):
        return
    from huggingface_hub import constants
    files = _files_of(model_type, repo)
    blobs = Path(constants.HF_HUB_CACHE) / ("models--" + repo.replace("/", "--")) / "blobs"
    have = sum(f.stat().st_size for f in blobs.iterdir() if f.is_file()) if blobs.is_dir() else 0
    _space(model_type, repo, constants.HF_HUB_CACHE, sum(s for _, s in files) - have)
    _download(model_type, repo, files, blobs)
    if not _cached(repo) or (tokenizer and not has_tokenizer(_cached(repo))):
        raise ValueError(tr("[{model_type}] {repo} のダウンロードは終わりましたが、必要なファイルがそろっていません。もう一度「ダウンロードする」を押してください(続きから入ります)。", model_type=model_type, repo=repo))


def sensenova_dir():
    try:
        import folder_paths
        paths = folder_paths.get_folder_paths("sensenova")
        if paths:
            return paths[0]
        return os.path.join(folder_paths.models_dir, "sensenova")
    except Exception:  # noqa: BLE001
        return os.path.join("models", "sensenova")


def _ensure_one(repo, pick, model_type):
    name = repo.split("/")[-1]
    dest = Path(sensenova_dir()) / name
    if (dest / pick).is_file() and (dest / "config.json").is_file():
        return f"{name}/{pick}"
    files = [(f, s) for f, s in _files_of(model_type, repo) if f == pick or not f.lower().endswith(WEIGHT_EXTS)]
    if not any(f == pick for f, _ in files):
        raise ValueError(tr("[{model_type}] {repo} に {file} がありません。", model_type=model_type, repo=repo, file=pick))
    need = sum(s for f, s in files if not (dest / f).is_file())
    _space(model_type, repo, dest, need)
    _download(model_type, repo, [(f, s) for f, s in files if not (dest / f).is_file()], dest, local_dir=str(dest))
    return f"{name}/{pick}"


def _hub_cache():
    for k in ("HF_HUB_CACHE", "HUGGINGFACE_HUB_CACHE"):
        if os.environ.get(k):
            return Path(os.environ[k])
    home = os.environ.get("HF_HOME") or os.path.join(os.environ.get("XDG_CACHE_HOME") or os.path.join(os.path.expanduser("~"), ".cache"), "huggingface")
    return Path(home) / "hub"


def downloaded(choice):
    choice = str(choice or "").strip()
    if not choice.startswith(HF_PREFIX):
        return None
    parts = choice[len(HF_PREFIX):].strip().split("/")
    if len(parts) > 2:
        dest = Path(sensenova_dir()) / parts[1]
        return (dest / "/".join(parts[2:])).is_file() and (dest / "config.json").is_file()
    repo = _hub_cache() / ("models--" + "--".join(parts))
    try:
        ref = (repo / "refs" / "main").read_text(encoding="utf-8").strip()
    except OSError:
        return False
    return _complete(repo / "snapshots" / ref)


_ALLOWED = set()


def allow(choice):
    _ALLOWED.add(str(choice or "").strip())


def disallow(choice):
    _ALLOWED.discard(str(choice or "").strip())


def prepare(choice, model_type):
    choice = str(choice or "").strip()
    if not choice.startswith(HF_PREFIX):
        return choice
    if downloaded(choice) is False and choice not in _ALLOWED:
        raise ValueError(tr("[{model_type}] モデルがまだダウンロードされていません: {choice}\n「📋 モデルの選び方・ライセンス」を開き、この行の「ダウンロードする」を押してください。",
                            model_type=model_type, choice=choice))
    parts = choice[len(HF_PREFIX):].strip().split("/")
    if len(parts) > 2:
        return LOCAL_PREFIX + _ensure_one("/".join(parts[:2]), "/".join(parts[2:]), model_type)
    _ensure_repo("/".join(parts), model_type)
    return choice


def folder_models():
    out = []
    try:
        from . import model_dirs
        d = model_dirs.load()
        roots = list(dict.fromkeys(d.get("checkpoints", []) + d.get("diffusion_models", [])))
    except Exception:  # noqa: BLE001
        return out
    for root in roots:
        n = 0
        for dp, _dirs, files in os.walk(root, followlinks=True):
            for f in files:
                n += 1
                full = os.path.join(dp, f)
                if f.lower().endswith(".gguf") and "sensenova" in full.lower():
                    out.append(FOLDER_PREFIX + full)
            if n > 20000:
                break
    return out


def link_folder(choice):
    choice = str(choice or "").strip()
    if not choice.startswith(FOLDER_PREFIX):
        return choice
    path = choice[len(FOLDER_PREFIX):]
    src = os.path.dirname(path)
    name = "cca_" + os.path.basename(src)
    root = Path(sensenova_dir())
    root.mkdir(parents=True, exist_ok=True)
    link = root / name
    if not link.exists():
        try:
            os.symlink(src, link, target_is_directory=True)
        except OSError:
            if os.name != "nt":
                raise
            import subprocess
            subprocess.run(["cmd", "/c", "mklink", "/J", str(link), src], check=True, capture_output=True)
    return f"{LOCAL_PREFIX}{name}/{os.path.basename(path)}"

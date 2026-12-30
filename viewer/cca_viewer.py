"""CCA media viewer: a small local web server and a browser window.

Runs by itself (python cca_viewer.py) or is started from the CCA Generator panel. It does not need ComfyUI:
only the Python standard library is required (Pillow and PyAV are used for thumbnails and media details when present).
The server listens on 127.0.0.1 only and stops a few seconds after its main window is closed.
"""
import argparse
import hashlib
from fractions import Fraction
from html import unescape
import xml.etree.ElementTree as ET
import posixpath
import zipfile
import http.server
import importlib
import importlib.util
import io
import json
import mimetypes
import os
import re
import secrets
import shutil
import socket
import string
import subprocess
import sys
import threading
import time
import urllib.parse
import urllib.request
import http.client
import webbrowser

HERE = os.path.dirname(os.path.abspath(__file__))
CCA_ROOT = os.path.dirname(HERE)
CCA_WEB = os.path.join(CCA_ROOT, "web")
LOCALES = os.path.join(CCA_ROOT, "locales")
VIEWER_WEB = os.path.join(HERE, "web")
LAST_LAUNCH = os.path.join(HERE, "last_launch.json")
PREFERRED_PORT = 47821

THEME_PRESETS = frozenset({
    "aqua.js", "aqua_horizon.js", "bluedia.js", "cca03.js", "cca10.js", "classic.js", "colorful.js",
    "dandy.js", "dream.js", "flame.js", "ocean.js", "power.js", "purple.js", "spring.js",
})
KINDS = {
    "image": (".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".avif", ".tif", ".tiff", ".svg", ".ico", ".tga", ".psd"),
    "video": (".mp4", ".webm", ".mov", ".mkv", ".m4v", ".ogv", ".avi", ".wmv", ".flv", ".mpg", ".mpeg", ".ts", ".m2ts", ".mts", ".3gp"),
    "audio": (".mp3", ".wav", ".m4a", ".aac", ".ogg", ".oga", ".flac", ".opus"),
    "model": (".glb", ".gltf"),
    "text": (".txt", ".md"),
    "book": (".pdf", ".epub", ".cbz"),
}
EXT_KIND = {e: k for k, es in KINDS.items() for e in es}
FONT_EXTS = (".ttf", ".ttc", ".otf")
BROWSER_IMAGE = (".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".avif", ".svg", ".ico")
MIME = {".mp4": "video/mp4", ".m4v": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime", ".mkv": "video/x-matroska",
        ".ogv": "video/ogg", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".m4a": "audio/mp4", ".aac": "audio/aac", ".ogg": "audio/ogg",
        ".oga": "audio/ogg", ".flac": "audio/flac", ".opus": "audio/ogg", ".glb": "model/gltf-binary", ".gltf": "model/gltf+json",
        ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".html": "text/html", ".json": "application/json",
        ".svg": "image/svg+xml", ".avif": "image/avif", ".webp": "image/webp", ".ttf": "font/ttf", ".otf": "font/otf",
        ".ttc": "font/collection", ".ico": "image/x-icon", ".pdf": "application/pdf", ".txt": "text/plain", ".md": "text/plain", ".lrc": "text/plain", ".wasm": "application/wasm"}

try:
    from PIL import Image, ImageOps  # noqa: F401
    HAVE_PIL = True
except Exception:  # noqa: BLE001
    HAVE_PIL = False
try:
    import av  # noqa: F401
    HAVE_AV = True
except Exception:  # noqa: BLE001
    HAVE_AV = False


# what the viewer can use when present: (pip package, name, module, what it is for)
DEPS = [("pillow", "Pillow", "PIL", "サムネイル・画像の詳しい情報・フォントの名前"),
        ("av", "PyAV", "av", "動画・音楽のサムネイルと詳しい情報・歌詞のタグ")]
_job = {"id": "", "running": False, "log": [], "ok": None}
_job_lock = threading.Lock()


def refresh_deps():
    """Loads Pillow / PyAV again after an install, so they work without restarting the viewer."""
    global HAVE_PIL, HAVE_AV, Image, ImageOps, av
    importlib.invalidate_caches()
    try:
        from PIL import Image as _im, ImageOps as _ops
        Image, ImageOps, HAVE_PIL = _im, _ops, True
    except Exception:  # noqa: BLE001
        HAVE_PIL = False
    try:
        import av as _av
        av, HAVE_AV = _av, True
    except Exception:  # noqa: BLE001
        HAVE_AV = False


def dep_status():
    importlib.invalidate_caches()
    items = []
    for pkg, name, mod, use in DEPS:
        ok, ver = False, ""
        try:
            m = importlib.import_module(mod)
            ok, ver = True, str(getattr(m, "__version__", "") or "")
        except Exception:  # noqa: BLE001
            pass
        items.append({"id": pkg, "name": name, "ok": ok, "version": ver, "use": use})
    with _job_lock:
        job = {**_job, "log": _job["log"][-200:]}
    return {"python": sys.version.split()[0], "exe": sys.executable, "pip": importlib.util.find_spec("pip") is not None,
            "items": items, "browser": find_browser(), "job": job}


def start_install(pkg):
    if pkg not in {d[0] for d in DEPS}:
        raise ValueError("入れられないパッケージです")
    if importlib.util.find_spec("pip") is None:
        raise ValueError("この Python には pip がありません")
    with _job_lock:
        if _job["running"]:
            raise ValueError("ほかのインストールが終わるまで待ってください")
        _job.update(id=pkg, running=True, log=[], ok=None)

    def run():
        ok = False
        try:
            kw = {"creationflags": 0x08000000} if sys.platform.startswith("win") else {}
            p = subprocess.Popen([sys.executable, "-m", "pip", "install", pkg], stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                 stdin=subprocess.DEVNULL, text=True, encoding="utf-8", errors="replace", **kw)
            for line in p.stdout:
                with _job_lock:
                    _job["log"].append(line.rstrip())
                    del _job["log"][:-400]
            ok = p.wait() == 0
        except Exception as e:  # noqa: BLE001
            with _job_lock:
                _job["log"].append(str(e))
        refresh_deps()
        with _job_lock:
            _job.update(running=False, ok=ok)
        log("pip install", pkg, "->", "ok" if ok else "failed")
    threading.Thread(target=run, daemon=True).start()


def log(*a):
    print("[CCA Viewer]", *a, flush=True)


def norm(p):
    return os.path.normcase(os.path.normpath(os.path.abspath(p)))


def read_json(path, default):
    try:
        with open(path, "r", encoding="utf-8") as f:
            d = json.load(f)
        return d if isinstance(d, type(default)) else default
    except Exception:  # noqa: BLE001
        return default


def write_json(path, data, indent=1):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=indent)
    os.replace(tmp, path)


# ---------------------------------------------------------------- where things are
def guess_config():
    """Without a launch from ComfyUI: use the paths of the last launch, or the usual ComfyUI layout."""
    last = read_json(LAST_LAUNCH, {})
    if last.get("user_dir") and os.path.isdir(last["user_dir"]):
        return last
    comfy = os.path.dirname(os.path.dirname(CCA_ROOT))  # ComfyUI/custom_nodes/<this> -> ComfyUI
    user = os.path.join(comfy, "user")
    if os.path.isdir(os.path.join(comfy, "custom_nodes")) and os.path.isdir(user):
        return {"user_dir": os.path.join(user, "default", "cca_generator"), "output": os.path.join(comfy, "output"),
                "input": os.path.join(comfy, "input")}
    return {"user_dir": os.path.join(os.path.expanduser("~"), ".cca_viewer"), "output": "", "input": ""}


class Conf:
    def __init__(self, cfg):
        self.cfg = dict(cfg)
        self.user_dir = os.path.abspath(cfg.get("user_dir") or os.path.join(os.path.expanduser("~"), ".cca_viewer"))
        self.data = os.path.join(self.user_dir, "viewer")
        self.cache = os.path.join(self.data, "cache")
        self.favs = os.path.join(self.data, "favorites")
        for d in (self.data, self.cache, self.favs):
            os.makedirs(d, exist_ok=True)
        self.lock = threading.Lock()

    # settings of the viewer itself
    @property
    def settings_path(self):
        return os.path.join(self.data, "settings.json")

    def settings(self):
        return read_json(self.settings_path, {})

    def save_settings(self, patch):
        with self.lock:
            s = self.settings()
            s.update(patch if isinstance(patch, dict) else {})
            write_json(self.settings_path, s)
            return s

    # shared with the generator
    def font_dir(self):
        return os.path.join(self.user_dir, "fonts")

    def theme_dir(self):
        return os.path.join(self.user_dir, "themes")

    def shelf_root(self):
        p = read_json(os.path.join(self.user_dir, "shelf_dir.json"), {}).get("root")
        return os.path.normpath(p) if isinstance(p, str) and p.strip() else os.path.join(self.user_dir, "shelf")

    def media_dirs(self):
        return read_json(os.path.join(self.user_dir, "media_dirs.json"), {})

    def roots(self):
        out, seen = [], set()

        def add(rid, label, path, source):
            if not path:
                return
            k = norm(path)
            if k in seen:
                return
            seen.add(k)
            out.append({"id": rid, "label": label, "path": os.path.normpath(path), "source": source, "exists": os.path.isdir(path)})

        md = self.media_dirs()
        hidden = md.get("hidden") if isinstance(md.get("hidden"), dict) else {}
        for key, label in (("output", "出力(output)"), ("input", "入力(input)")):
            p = self.cfg.get(key)
            if not p:
                continue
            hid = [norm(h) for kind in ("images", "videos") for h in (hidden.get(kind) or []) if isinstance(h, str)]
            if hid.count(norm(p)) >= 2:
                continue
            add(key, label, p, "cca")
        for kind in ("images", "videos"):
            for p in md.get(kind) or []:
                if isinstance(p, str):
                    add("cca:" + hashlib.sha1(norm(p).encode()).hexdigest()[:10], os.path.basename(os.path.normpath(p)) or p, p, "cca")
        for p in self.settings().get("folders") or []:
            if isinstance(p, str):
                add("v:" + hashlib.sha1(norm(p).encode()).hexdigest()[:10], os.path.basename(os.path.normpath(p)) or p, p, "viewer")
        return out

    def allowed(self, path, extra=()):
        """Only files under the folders the viewer shows (and the shared font folder) are served."""
        p = norm(path)
        bases = [r["path"] for r in self.roots()] + [self.shelf_root(), self.font_dir()] + list(extra)
        for b in bases:
            b = norm(b)
            try:
                if os.path.commonpath([p, b]) == b:
                    return True
            except ValueError:
                continue
        return False


# ---------------------------------------------------------------- media details
def kind_of(name):
    return EXT_KIND.get(os.path.splitext(name)[1].lower(), "")


def list_dir(path):
    dirs, files = [], []
    try:
        with os.scandir(path) as it:
            for e in it:
                if e.name.startswith("."):
                    continue
                try:
                    if e.is_dir():
                        dirs.append({"name": e.name, "path": e.path, "mtime": e.stat().st_mtime})
                        continue
                    k = kind_of(e.name)
                    if not k:
                        continue
                    st = e.stat()
                    files.append({"name": e.name, "path": e.path, "kind": k, "size": st.st_size, "mtime": st.st_mtime})
                except OSError:
                    continue
    except OSError as e:
        raise ValueError(str(e)) from e
    key = lambda x: natural(x["name"])  # noqa: E731
    return sorted(dirs, key=key), sorted(files, key=key)


def natural(s):
    return [int(t) if t.isdigit() else t.lower() for t in re.split(r"(\d+)", s)]


def has_subdirs(path):
    try:
        with os.scandir(path) as it:
            return any(e.is_dir() and not e.name.startswith(".") for e in it)
    except OSError:
        return False


def thumb(conf, path, size):
    st = os.stat(path)
    key = hashlib.sha1(f"{norm(path)}|{st.st_mtime_ns}|{st.st_size}|{size}".encode()).hexdigest()
    sub = os.path.join(conf.cache, "thumbs", key[:2])
    for ext, ctype in ((".jpg", "image/jpeg"), (".png", "image/png")):
        p = os.path.join(sub, key + ext)
        if os.path.isfile(p):
            return p, ctype
    if not HAVE_PIL or path.lower().endswith(".svg"):
        return None, None
    k = kind_of(path)
    if k == "book":
        return book_thumb(conf, path, "", size) if not path.lower().endswith(".pdf") else (None, None)
    im = None
    try:
        if k == "image":
            im = Image.open(path)
            im.draft("RGB", (size * 2, size * 2))
            im = ImageOps.exif_transpose(im)
        elif k in ("video", "audio") and HAVE_AV:
            im = av_frame(path)
        if im is None:
            return None, None
        im.thumbnail((size, size))
        alpha = im.mode in ("RGBA", "LA") or (im.mode == "P" and "transparency" in im.info)
        os.makedirs(sub, exist_ok=True)
        if alpha:
            out = os.path.join(sub, key + ".png")
            im.convert("RGBA").save(out + ".tmp", "PNG", optimize=True)
            ctype = "image/png"
        else:
            out = os.path.join(sub, key + ".jpg")
            im.convert("RGB").save(out + ".tmp", "JPEG", quality=86)
            ctype = "image/jpeg"
        os.replace(out + ".tmp", out)
        return out, ctype
    except Exception as e:  # noqa: BLE001
        log("thumbnail failed:", path, e)
        return None, None


def av_frame(path):
    with av.open(path) as c:
        vs = [s for s in c.streams if s.type == "video"]
        if not vs:
            return None
        s = vs[0]
        if kind_of(path) == "video" and c.duration:
            try:
                c.seek(int(c.duration * 0.1), any_frame=False)
            except Exception:  # noqa: BLE001
                pass
        for fr in c.decode(s):
            return fr.to_image()
    return None


def media_info(path):
    st = os.stat(path)
    out = {"name": os.path.basename(path), "path": path, "folder": os.path.dirname(path), "size": st.st_size,
           "mtime": st.st_mtime, "kind": kind_of(path)}
    k = out["kind"]
    if k == "image" and HAVE_PIL and not path.lower().endswith(".svg"):
        try:
            with Image.open(path) as im:
                out.update(width=im.width, height=im.height, format=im.format, mode=im.mode)
                meta = {}
                for key, v in (im.info or {}).items():
                    if isinstance(v, (str, bytes)) and key.lower() not in ("icc_profile", "exif", "xmp", "transparency"):
                        s = v.decode("utf-8", "replace") if isinstance(v, bytes) else v
                        meta[str(key)] = s[:20000]
                if meta:
                    out["meta"] = meta
        except Exception as e:  # noqa: BLE001
            out["error"] = str(e)
    elif k == "book" and not path.lower().endswith(".pdf"):
        try:
            b = book_info(path)
            out.update(title=b.get("title") or "", author=b.get("author") or "",
                       pages=len(b.get("pages") or b.get("items") or []), book_type=b["type"])
        except (ValueError, OSError) as e:
            out["error"] = str(e)
    elif k in ("video", "audio") and HAVE_AV:
        try:
            with av.open(path) as c:
                if c.duration:
                    out["duration"] = c.duration / 1_000_000
                tags = {str(a): str(b)[:20000] for a, b in (c.metadata or {}).items()}
                for s in c.streams:
                    if s.type == "video" and "width" not in out and not (k == "audio"):
                        out.update(width=s.codec_context.width, height=s.codec_context.height, vcodec=s.codec_context.name)
                        if s.average_rate:
                            out["fps"] = float(s.average_rate)
                    elif s.type == "audio" and "acodec" not in out:
                        out.update(acodec=s.codec_context.name, sample_rate=s.codec_context.sample_rate, channels=s.codec_context.channels)
                    tags.update({str(a): str(b)[:20000] for a, b in (s.metadata or {}).items() if str(a) not in tags})
                if tags:
                    out["meta"] = tags
        except Exception as e:  # noqa: BLE001
            out["error"] = str(e)
    return out


# ---------------------------------------------------------------- "edit this file in CCA Generator"
# Only when ComfyUI is running with CCA Generator and its first setup is done. The file is uploaded with the usual
# upload of ComfyUI (input folder, "cca_viewer"), then the CCA panel opens the editor for it.
_CCA_STATE = {"t": 0.0, "v": None}


def comfy_url(conf):
    u = str(read_json(os.path.join(conf.data, "launch.json"), {}).get("comfy_url") or conf.cfg.get("comfy_url") or "http://127.0.0.1:8188")
    p = urllib.parse.urlsplit(u)
    if p.scheme not in ("http", "https") or not p.hostname:
        return "http://127.0.0.1:8188"
    return f"{p.scheme}://{p.netloc}"


def _comfy_req(base, route, data=None, timeout=3.0):
    body = None if data is None else json.dumps(data, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(base + route, data=body, method="GET" if body is None else "POST",
                                 headers={"Content-Type": "application/json"} if body is not None else {})
    with urllib.request.urlopen(req, timeout=timeout) as r:  # noqa: S310 (the local ComfyUI)
        return json.loads(r.read().decode("utf-8") or "{}")


def cca_status(conf, fresh=False):
    now = time.time()
    if not fresh and _CCA_STATE["v"] is not None and now - _CCA_STATE["t"] < 10:
        return _CCA_STATE["v"]
    base = comfy_url(conf)
    try:
        j = _comfy_req(base, "/cca_generator/first_run", timeout=1.5)
        v = {"ok": bool(j.get("done")), "url": base, "reason": "" if j.get("done") else "first_run"}
    except Exception:  # noqa: BLE001
        v = {"ok": False, "url": base, "reason": "offline"}
    _CCA_STATE.update(t=now, v=v)
    return v


EDIT_TARGET = {"image": "image", "video": "video", "audio": "video", "text": "text"}


def _upload_to_comfy(base, name, path=None, data=None):
    boundary = "----ccaviewer" + secrets.token_hex(12)
    ascii_name = re.sub(r"[^A-Za-z0-9._-]", "_", name) or "file"
    head = (f'--{boundary}\r\nContent-Disposition: form-data; name="subfolder"\r\n\r\ncca_viewer\r\n'
            f'--{boundary}\r\nContent-Disposition: form-data; name="type"\r\n\r\ninput\r\n'
            f'--{boundary}\r\nContent-Disposition: form-data; name="image"; filename="{ascii_name}"; '
            f"filename*=UTF-8''{urllib.parse.quote(name)}\r\nContent-Type: application/octet-stream\r\n\r\n").encode("utf-8")
    tail = f"\r\n--{boundary}--\r\n".encode("ascii")
    size = len(data) if data is not None else os.path.getsize(path)
    u = urllib.parse.urlsplit(base)
    cls = http.client.HTTPSConnection if u.scheme == "https" else http.client.HTTPConnection
    conn = cls(u.hostname, u.port or (443 if u.scheme == "https" else 80), timeout=300)
    try:
        conn.putrequest("POST", "/upload/image")
        conn.putheader("Content-Type", f"multipart/form-data; boundary={boundary}")
        conn.putheader("Content-Length", str(len(head) + size + len(tail)))
        conn.endheaders()
        conn.send(head)
        if data is not None:
            conn.send(data)
        else:
            with open(path, "rb") as f:
                while True:
                    chunk = f.read(1 << 20)
                    if not chunk:
                        break
                    conn.send(chunk)
        conn.send(tail)
        r = conn.getresponse()
        body = r.read()
        if r.status != 200:
            log("upload to ComfyUI failed:", r.status, body[:300])
            raise ValueError("ComfyUI に送れませんでした")
        j = json.loads(body.decode("utf-8") or "{}")
    finally:
        conn.close()
    sub = str(j.get("subfolder") or "")
    return (sub + "/" if sub else "") + str(j.get("name") or name)


def cca_edit(conf, path="", sid="", wid=""):
    st = cca_status(conf, fresh=True)
    if not st["ok"]:
        raise ValueError("CCA Generator が使えません。ComfyUI を起動して、CCA Generator の最初の設定を済ませてください。")
    base = st["url"]
    if sid and wid:
        req = {"target": "work", "sid": sid, "wid": wid, "title": ""}
    else:
        k = kind_of(path)
        name = os.path.basename(path)
        if k == "book" and path.lower().endswith(".pdf"):
            req = {"target": "image", "pdf": True, "value": _upload_to_comfy(base, name, path=path), "title": name}
        elif k == "text":
            with open(path, "r", encoding="utf-8", errors="replace") as f:
                text = f.read(20_000_000)
            req = {"target": "text", "text": text, "title": os.path.splitext(name)[0]}
        elif k in EDIT_TARGET:
            if k == "image" and not path.lower().endswith(BROWSER_IMAGE):
                # pictures the browser cannot show (TIFF, TGA, PSD) are sent as PNG
                if not HAVE_PIL:
                    raise ValueError("この形式の画像を送るには Pillow が必要です(「⚙ 設定」の「必要なもの」から入れられます)")
                with Image.open(path) as im:
                    buf = io.BytesIO()
                    ImageOps.exif_transpose(im).convert("RGBA").save(buf, "PNG")
                name = os.path.splitext(name)[0] + ".png"
                value = _upload_to_comfy(base, name, data=buf.getvalue())
            else:
                value = _upload_to_comfy(base, name, path=path)
            req = {"target": EDIT_TARGET[k], "value": value, "title": name}
        else:
            raise ValueError("このファイルは CCA Generator で編集できません")
    j = _comfy_req(base, "/cca_viewer/open_request", req, timeout=10)
    if j.get("error"):
        raise ValueError(str(j["error"]))
    return {"ok": True, "clients": int(j.get("clients") or 0), "url": base}


# ---------------------------------------------------------------- subtitles and videos the browser cannot play
SUB_EXTS = (".srt", ".vtt", ".ass", ".ssa")
BROWSER_VIDEO = (".mp4", ".webm", ".mov", ".m4v", ".ogv", ".mkv")


def _ts(sec):
    sec = max(0.0, float(sec))
    h, rem = divmod(sec, 3600)
    m, s = divmod(rem, 60)
    return f"{int(h):02}:{int(m):02}:{s:06.3f}"


def _clean_ass(text):
    text = re.sub(r"\{[^}]*\}", "", str(text))
    return text.replace("\\N", "\n").replace("\\n", "\n").replace("\\h", " ").strip()


def srt_to_vtt(text):
    text = text.replace("\r\n", "\n").replace("\r", "\n").lstrip("\ufeff")
    text = re.sub(r"(\d\d:\d\d:\d\d),(\d\d\d)", r"\1.\2", text)
    return "WEBVTT\n\n" + text


def ass_to_vtt(text):
    out, fmt = [], None
    for line in text.replace("\r", "").split("\n"):
        if line.startswith("Format:") and fmt is None and "Text" in line:
            fmt = [x.strip() for x in line[7:].split(",")]
        elif line.startswith("Dialogue:") and fmt:
            parts = line[9:].split(",", len(fmt) - 1)
            d = dict(zip(fmt, [p.strip() for p in parts]))

            def sec(t):
                h, m, s = t.split(":")
                return int(h) * 3600 + int(m) * 60 + float(s)
            try:
                out.append((sec(d["Start"]), sec(d["End"]), _clean_ass(d.get("Text", ""))))
            except (KeyError, ValueError):
                continue
    out.sort()
    return "WEBVTT\n\n" + "".join(f"{_ts(a)} --> {_ts(b)}\n{t}\n\n" for a, b, t in out if t)


def subtitle_list(path):
    """Subtitle files next to the video (name.srt, name.ja.srt ...) and text subtitles inside the video."""
    d, base = os.path.dirname(path), os.path.splitext(os.path.basename(path))[0]
    items = []
    try:
        for n in sorted(os.listdir(d)):
            stem, ext = os.path.splitext(n)
            if ext.lower() in SUB_EXTS and (stem == base or stem.startswith(base + ".")):
                items.append({"id": "f:" + n, "label": (stem[len(base) + 1:] or ext[1:]).upper() + " (" + ext[1:] + ")"})
    except OSError:
        pass
    if HAVE_AV:
        try:
            with av.open(path) as c:
                for s in c.streams:
                    if s.type == "subtitle":
                        md = s.metadata or {}
                        lab = " ".join(x for x in (md.get("language", ""), md.get("title", "")) if x) or f"#{s.index}"
                        items.append({"id": f"s:{s.index}", "label": lab})
        except Exception:  # noqa: BLE001
            pass
    return items


def subtitle_vtt(path, sid):
    if sid.startswith("f:"):
        name = os.path.basename(sid[2:])
        p = os.path.join(os.path.dirname(path), name)
        if os.path.splitext(name)[1].lower() not in SUB_EXTS or not os.path.isfile(p):
            raise ValueError("字幕が見つかりません")
        raw = open(p, "rb").read(20_000_000)
        for enc in ("utf-8-sig", "cp932", "latin-1"):
            try:
                text = raw.decode(enc)
                break
            except UnicodeDecodeError:
                continue
        ext = os.path.splitext(name)[1].lower()
        return text if ext == ".vtt" else ass_to_vtt(text) if ext in (".ass", ".ssa") else srt_to_vtt(text)
    if not sid.startswith("s:") or not HAVE_AV:
        raise ValueError("字幕が見つかりません")
    idx, cues = int(sid[2:]), []
    with av.open(path) as c:
        st = next(s for s in c.streams if s.index == idx)
        for pkt in c.demux(st):
            if pkt.pts is None:
                continue
            t0 = float(pkt.pts * st.time_base)
            dur = float(pkt.duration * st.time_base) if pkt.duration else 0.0
            for sub in pkt.decode():
                a = t0 + getattr(sub, "start_display_time", 0) / 1000
                e = getattr(sub, "end_display_time", 0)
                b = t0 + e / 1000 if e else t0 + (dur or 3.0)
                for r in getattr(sub, "rects", []) or [sub]:
                    txt = getattr(r, "text", None) or ""
                    if not txt and getattr(r, "ass", None):
                        raw = r.ass.decode("utf-8", "replace") if isinstance(r.ass, bytes) else str(r.ass)
                        txt = raw.split(",", 8)[-1] if raw.count(",") >= 8 else raw
                    txt = _clean_ass(txt.decode("utf-8", "replace") if isinstance(txt, bytes) else txt)
                    if txt:
                        cues.append((a, b, txt))
    cues.sort()
    return "WEBVTT\n\n" + "".join(f"{_ts(a)} --> {_ts(b)}\n{t}\n\n" for a, b, t in cues)


class Converter:
    """Makes a copy the browser can play (VP8 + Opus in WebM, or H.264 + AAC in MP4) in the cache."""

    def __init__(self, conf):
        self.conf, self.lock, self.jobs = conf, threading.Lock(), {}

    def out_path(self, path):
        st = os.stat(path)
        key = hashlib.sha1(f"{norm(path)}|{st.st_mtime_ns}|{st.st_size}".encode()).hexdigest()
        ext = ".webm" if "libvpx" in av.codecs_available else ".mp4"  # WebM plays in every browser
        return os.path.join(self.conf.cache, "converted", key + ext)

    def state(self, path):
        if not HAVE_AV:
            return {"state": "noav"}
        out = self.out_path(path)
        if os.path.isfile(out):
            return {"state": "done"}
        with self.lock:
            j = self.jobs.get(out)
        return dict(j) if j else {"state": "none"}

    def start(self, path):
        if not HAVE_AV:
            raise ValueError("変換には PyAV が必要です(「⚙ 設定」の「必要なもの」から入れられます)")
        out = self.out_path(path)
        with self.lock:
            if os.path.isfile(out) or (self.jobs.get(out) or {}).get("state") == "running":
                return
            self.jobs[out] = {"state": "running", "progress": 0.0}
        threading.Thread(target=self._run, args=(path, out), daemon=True).start()

    def _run(self, path, out):
        tmp = out + ".part"
        try:
            os.makedirs(os.path.dirname(out), exist_ok=True)
            mp4 = out.endswith(".mp4")
            with av.open(path) as inp, av.open(tmp, "w", format="mp4" if mp4 else "webm") as o:
                vin = next(iter(inp.streams.video), None)
                ain = next(iter(inp.streams.audio), None)
                if vin is None:
                    raise ValueError("映像がありません")
                fps = vin.average_rate or vin.guessed_rate or 30
                fps = Fraction(fps).limit_denominator(1001) if fps else Fraction(30)
                w, h = vin.codec_context.width, vin.codec_context.height
                k = min(1.0, 1920 / max(w, 1), 1080 / max(h, 1))
                w, h = max(2, int(w * k) // 2 * 2), max(2, int(h * k) // 2 * 2)
                vs = o.add_stream("libx264" if mp4 else "libvpx", rate=fps)
                vs.width, vs.height, vs.pix_fmt = w, h, "yuv420p"
                vs.options = {"preset": "veryfast", "crf": "22"} if mp4 else {"deadline": "realtime", "cpu-used": "8", "crf": "10", "b": "3M"}
                aenc = "aac" if mp4 else ("libopus" if "libopus" in av.codecs_available else "libvorbis")
                aus = o.add_stream(aenc, rate=48000) if ain is not None else None
                if aus is not None:
                    aus.layout = "stereo"
                    res = av.AudioResampler(format=aus.codec_context.format.name if aus.codec_context.format else "fltp", layout="stereo", rate=48000)
                total = float(inp.duration / 1_000_000) if inp.duration else 0.0
                n = 0
                streams = [vin] + ([ain] if ain is not None else [])
                for pkt in inp.demux(*streams):
                    for fr in pkt.decode():
                        if pkt.stream is vin:
                            nf = fr.reformat(width=w, height=h, format="yuv420p")
                            nf.pts = n
                            nf.time_base = Fraction(1, 1) / fps
                            n += 1
                            for p in vs.encode(nf):
                                o.mux(p)
                            if total:
                                with self.lock:
                                    self.jobs[out]["progress"] = min(0.99, n / fps / total)
                        elif aus is not None:
                            fr.pts = None
                            for rf in res.resample(fr) or []:
                                for p in aus.encode(rf):
                                    o.mux(p)
                for p in vs.encode(None):
                    o.mux(p)
                if aus is not None:
                    for p in aus.encode(None):
                        o.mux(p)
            os.replace(tmp, out)
            with self.lock:
                self.jobs[out] = {"state": "done", "progress": 1.0}
        except Exception as e:  # noqa: BLE001
            log("conversion failed:", path, e)
            try:
                os.remove(tmp)
            except OSError:
                pass
            with self.lock:
                self.jobs[out] = {"state": "error", "error": str(e)}


# ---------------------------------------------------------------- books (PDF, EPUB, CBZ)
# A PDF is drawn by pdf.js in the browser. EPUB and CBZ are zip files: their pages and files are served from the zip.
ZIP_IMAGE = (".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".avif")
BOOK_MIME = {".xhtml": "application/xhtml+xml", ".xht": "application/xhtml+xml", ".html": "text/html", ".htm": "text/html",
             ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
             ".gif": "image/gif", ".webp": "image/webp", ".bmp": "image/bmp", ".avif": "image/avif", ".ttf": "font/ttf",
             ".otf": "font/otf", ".woff": "font/woff", ".woff2": "font/woff2", ".xml": "application/xml", ".ncx": "application/xml",
             ".opf": "application/xml", ".mp3": "audio/mpeg", ".mp4": "video/mp4", ".m4a": "audio/mp4"}
BOOK_IDS = {}       # id in the address -> the book file (only books opened in this run of the viewer)
_BOOK_CACHE = {}    # (path, mtime, size) -> details
MAX_PART = 64 << 20


def book_id(path):
    return hashlib.sha1(norm(path).encode("utf-8")).hexdigest()[:16]


def _local(tag):
    return tag.rsplit("}", 1)[-1] if isinstance(tag, str) else ""


def _zread(z, name, limit=MAX_PART):
    zi = z.getinfo(name)
    if zi.file_size > limit:
        raise ValueError("ファイルが大きすぎます")
    return z.read(zi)


def _zjoin(base, href):
    href = urllib.parse.unquote(str(href or "").split("#", 1)[0])
    return posixpath.normpath(posixpath.join(base, href)) if href else ""


def _strip_text(html):
    body = re.search(r"<body[^>]*>(.*)</body>", html, re.S | re.I)
    t = re.sub(r"<[^>]+>", " ", body.group(1) if body else html)
    return re.sub(r"\s+", "", unescape(t))


def book_info(path):
    bid = book_id(path)
    BOOK_IDS[bid] = path
    st = os.stat(path)
    key = (norm(path), st.st_mtime_ns, st.st_size)
    if key in _BOOK_CACHE:
        return _BOOK_CACHE[key]
    ext = os.path.splitext(path)[1].lower()
    if ext == ".pdf":
        info = {"type": "pdf", "dir": ""}
    else:
        try:
            with zipfile.ZipFile(path) as z:
                info = _cbz_info(z) if ext == ".cbz" else _epub_info(z)
        except (zipfile.BadZipFile, KeyError, ET.ParseError) as e:
            log("book could not be opened:", path, e)
            raise ValueError("本を開けませんでした") from e
    info.update(id=bid, name=os.path.basename(path), format=ext[1:].upper())
    if len(_BOOK_CACHE) > 64:
        _BOOK_CACHE.clear()
    _BOOK_CACHE[key] = info
    return info


def _cbz_info(z):
    names = [n for n in z.namelist() if n.lower().endswith(ZIP_IMAGE) and "__MACOSX/" not in n and not posixpath.basename(n).startswith(".")]
    names.sort(key=natural)
    title, direction = "", ""
    ci = next((n for n in z.namelist() if posixpath.basename(n).lower() == "comicinfo.xml"), None)
    if ci:
        try:
            r = ET.fromstring(_zread(z, ci, 1 << 20))
            title = (r.findtext("Title") or r.findtext("Series") or "").strip()
            if (r.findtext("Manga") or "").strip().lower() == "yesandrighttoleft":
                direction = "rtl"
        except (ET.ParseError, ValueError):
            pass
    return {"type": "images", "pages": names, "dir": direction, "title": title, "author": "", "cover": names[0] if names else ""}


def _epub_info(z):
    names = set(z.namelist())
    opf = ""
    try:
        c = ET.fromstring(_zread(z, "META-INF/container.xml", 1 << 20))
        opf = next((el.get("full-path") for el in c.iter() if _local(el.tag) == "rootfile" and el.get("full-path")), "")
    except (KeyError, ET.ParseError):
        pass
    if opf not in names:
        opf = next((n for n in sorted(names) if n.lower().endswith(".opf")), "")
    if not opf:
        raise ValueError("EPUB の目次(.opf)が見つかりません")
    base = posixpath.dirname(opf)
    r = ET.fromstring(_zread(z, opf, 8 << 20))
    man, title, author, cover_id, fixed, direction, spine = {}, "", "", "", False, "", []
    for el in r.iter():
        t = _local(el.tag)
        if t == "item" and el.get("id"):
            man[el.get("id")] = {"href": _zjoin(base, el.get("href")), "type": el.get("media-type") or "", "props": el.get("properties") or ""}
        elif t == "title" and not title:
            title = (el.text or "").strip()
        elif t == "creator" and not author:
            author = (el.text or "").strip()
        elif t == "meta":
            if el.get("name") == "cover":
                cover_id = el.get("content") or ""
            if el.get("property") == "rendition:layout" and (el.text or "").strip() == "pre-paginated":
                fixed = True
        elif t == "spine":
            direction = el.get("page-progression-direction") or ""
        elif t == "itemref" and el.get("idref"):
            spine.append(el.get("idref"))
    docs = [man[i]["href"] for i in spine if i in man and man[i]["href"] in names]
    cover = next((m["href"] for m in man.values() if "cover-image" in m["props"].split()), "") or (man.get(cover_id) or {}).get("href", "")
    # chapter titles from the table of contents (EPUB 3 nav or EPUB 2 ncx)
    toc = {}
    for m in man.values():
        if m["href"] not in names:
            continue
        if "nav" in m["props"].split() or m["type"] == "application/x-dtbncx+xml":
            try:
                src = _zread(z, m["href"], 4 << 20).decode("utf-8", "replace")
            except ValueError:
                continue
            nb = posixpath.dirname(m["href"])
            if m["type"] == "application/x-dtbncx+xml":
                pairs = re.findall(r"<navLabel>\s*<text>(.*?)</text>.*?<content[^>]*src=\"([^\"]+)\"", src, re.S)
            else:
                pairs = [(b, a) for a, b in re.findall(r"<a[^>]*href=\"([^\"]+)\"[^>]*>(.*?)</a>", src, re.S)]
            for label, href in pairs:
                toc.setdefault(_zjoin(nb, href), re.sub(r"\s+", " ", unescape(re.sub(r"<[^>]+>", "", label))).strip())
    # a book made of one picture per page is shown like a folder of pictures
    pages = []
    for d in docs:
        try:
            src = _zread(z, d, 4 << 20).decode("utf-8", "replace")
        except ValueError:
            pages = None
            break
        imgs = re.findall(r"<img[^>]*\ssrc=\"([^\"]+)\"", src, re.I) + re.findall(r"<image[^>]*href=\"([^\"]+)\"", src, re.I)
        imgs = [p for p in (_zjoin(posixpath.dirname(d), h) for h in imgs) if p in names]
        if len(imgs) == 1 and (fixed or len(_strip_text(src)) < 40):
            pages.append(imgs[0])
        else:
            pages = None
            break
    if pages:
        return {"type": "images", "pages": pages, "dir": direction, "title": title, "author": author, "cover": cover or pages[0]}
    items = [{"entry": d, "title": toc.get(d, "")} for d in docs]
    if not items:
        raise ValueError("EPUB に本文がありません")
    return {"type": "html", "items": items, "dir": direction, "title": title, "author": author, "cover": cover if cover in names else ""}


def book_part(bid, entry):
    path = BOOK_IDS.get(bid)
    if not path or not os.path.isfile(path):
        return None, None
    with zipfile.ZipFile(path) as z:
        try:
            data = _zread(z, entry)
        except KeyError:
            return None, None
    ext = posixpath.splitext(entry)[1].lower()
    return data, BOOK_MIME.get(ext) or mimetypes.guess_type(entry)[0] or "application/octet-stream"


def book_thumb(conf, path, entry, size):
    """A small picture of a page of an EPUB / CBZ (entry = "" for the cover)."""
    if not HAVE_PIL:
        return None, None
    st = os.stat(path)
    if not entry:
        info = book_info(path)
        entry = info.get("cover") or (info.get("pages") or [""])[0]
        if not entry:
            return None, None
    key = hashlib.sha1(f"{norm(path)}|{entry}|{st.st_mtime_ns}|{st.st_size}|{size}".encode()).hexdigest()
    sub = os.path.join(conf.cache, "thumbs", key[:2])
    out = os.path.join(sub, key + ".jpg")
    if os.path.isfile(out):
        return out, "image/jpeg"
    try:
        with zipfile.ZipFile(path) as z:
            data = _zread(z, entry)
        with Image.open(io.BytesIO(data)) as im:
            im.draft("RGB", (size * 2, size * 2))
            im = ImageOps.exif_transpose(im)
            im.thumbnail((size, size))
            os.makedirs(sub, exist_ok=True)
            im.convert("RGB").save(out + ".tmp", "JPEG", quality=86)
        os.replace(out + ".tmp", out)
        return out, "image/jpeg"
    except Exception as e:  # noqa: BLE001
        log("thumbnail failed:", path, entry, e)
        return None, None


def lyrics_of(path):
    stem = os.path.splitext(path)[0]
    for ext in (".lrc", ".LRC", ".txt", ".TXT"):
        p = stem + ext
        if os.path.isfile(p) and norm(p) != norm(path):
            for enc in ("utf-8-sig", "cp932", "latin-1"):
                try:
                    with open(p, "r", encoding=enc) as f:
                        return {"text": f.read()[:200000], "source": os.path.basename(p), "lrc": ext.lower() == ".lrc"}
                except UnicodeDecodeError:
                    continue
                except OSError:
                    break
    if HAVE_AV:
        try:
            with av.open(path) as c:
                tags = dict(c.metadata or {})
                for s in c.streams:
                    tags.update(s.metadata or {})
            for k, v in tags.items():
                if "lyric" in str(k).lower() and str(v).strip():
                    t = str(v)
                    return {"text": t[:200000], "source": "tag", "lrc": bool(re.search(r"^\[\d+:\d+", t, re.M))}
        except Exception:  # noqa: BLE001
            pass
    return {"text": "", "source": "", "lrc": False}


# ---------------------------------------------------------------- fonts (shared with the generator)
def system_font_dirs():
    if sys.platform.startswith("win"):
        dirs = [os.path.join(os.environ.get("WINDIR", r"C:\Windows"), "Fonts")]
        if os.environ.get("LOCALAPPDATA"):
            dirs.append(os.path.join(os.environ["LOCALAPPDATA"], "Microsoft", "Windows", "Fonts"))
    elif sys.platform == "darwin":
        dirs = ["/System/Library/Fonts", "/System/Library/Fonts/Supplemental", "/Library/Fonts", os.path.expanduser("~/Library/Fonts")]
    else:
        dirs = ["/usr/share/fonts", "/usr/local/share/fonts", os.path.expanduser("~/.fonts"), os.path.expanduser("~/.local/share/fonts")]
    return [d for d in dirs if os.path.isdir(d)]


_font_lock = threading.Lock()


def font_list(conf, refresh=False):
    files = []
    for src, d in [("user", conf.font_dir())] + [("system", x) for x in system_font_dirs()]:
        if not os.path.isdir(d):
            continue
        for root, _, names in os.walk(d):
            for n in names:
                if n.lower().endswith(FONT_EXTS):
                    p = os.path.join(root, n)
                    try:
                        files.append((src, p, os.path.getmtime(p)))
                    except OSError:
                        pass
    sig = hashlib.sha1(json.dumps(sorted((p, m) for _, p, m in files)).encode()).hexdigest()
    cpath = os.path.join(conf.cache, "fonts.json")
    with _font_lock:
        c = read_json(cpath, {})
        if not refresh and c.get("sig") == sig:
            return c.get("list") or []
        old = {f["key"]: f for f in c.get("list") or []}
        out = []
        for src, p, _ in files:
            n = 16 if p.lower().endswith(".ttc") else 1
            for idx in range(n):
                key = f"{p}#{idx}" if idx else p
                if key in old and old[key].get("source") == src:
                    out.append(old[key])
                    continue
                fam, style = os.path.splitext(os.path.basename(p))[0], "Regular"
                if HAVE_PIL:
                    try:
                        from PIL import ImageFont
                        f = ImageFont.truetype(p, 24, index=idx)
                        fam, style = f.getname()
                    except Exception:  # noqa: BLE001
                        if idx:
                            break
                elif idx:
                    break
                out.append({"key": key, "family": fam, "style": style or "Regular", "file": os.path.basename(p), "source": src})
        order = {"user": 0, "system": 1}
        out.sort(key=lambda x: (order.get(x["source"], 2), x["family"].lower(), x["style"]))
        write_json(cpath, {"sig": sig, "list": out}, indent=None)
        return out


# ---------------------------------------------------------------- shelf (read only)
def shelf_series(conf):
    r = conf.shelf_root()
    out = []
    if os.path.isdir(r):
        for name in sorted(os.listdir(r), key=natural):
            d = os.path.join(r, name)
            if os.path.isdir(d) and not name.startswith("."):
                meta = read_json(os.path.join(d, "_series.json"), {})
                out.append({"id": name, "title": meta.get("title") or ("(シリーズに入れていない話)" if name == "_loose" else name),
                            "author": meta.get("author", ""), "loose": name == "_loose"})
    return {"root": r, "series": out}


def shelf_works(conf, sid):
    d = os.path.join(conf.shelf_root(), os.path.basename(sid))
    if not os.path.isdir(d):
        raise ValueError("シリーズが見つかりません")
    meta = read_json(os.path.join(d, "_series.json"), {})
    order = {e.get("id"): i for i, e in enumerate(meta.get("works") or []) if isinstance(e, dict)}
    works = []
    for f in os.listdir(d):
        if f.endswith(".json") and f != "_series.json":
            w = read_json(os.path.join(d, f), {})
            wid = f[:-5]
            m = w.get("meta") or {}
            works.append({"id": wid, "title": w.get("title") or wid, "no": int(w.get("no") or 0),
                          "chars": int(m.get("chars") or 0), "updated": float(m.get("updated") or os.path.getmtime(os.path.join(d, f))),
                          "has_ms": bool(w.get("manuscript")), "has_story": bool(w.get("story"))})
    works.sort(key=lambda e: (order.get(e["id"], 1e9), e["no"], natural(e["id"])))
    return {"id": sid, "title": meta.get("title") or sid, "author": meta.get("author", ""), "summary": meta.get("summary", ""), "works": works}


def shelf_work(conf, sid, wid):
    d = os.path.join(conf.shelf_root(), os.path.basename(sid))
    w = read_json(os.path.join(d, os.path.basename(wid) + ".json"), {})
    if not w:
        raise ValueError("話が見つかりません")
    texts = {}
    for part, fallback in (("manuscript", f"{wid}.txt"), ("story", f"{wid}.ai.txt")):
        p = w.get(part) if isinstance(w.get(part), dict) else {}
        if "text" in p:
            texts[part] = str(p.get("text") or "")
            continue
        name = os.path.basename(str(p.get("text_file") or fallback))
        fp = os.path.join(d, name)
        if os.path.isfile(fp):
            with open(fp, "r", encoding="utf-8", errors="replace") as f:
                texts[part] = f.read()
    return {"id": wid, "title": w.get("title") or wid, "texts": texts, "path": os.path.join(d, os.path.basename(wid) + ".json")}


# ---------------------------------------------------------------- favorites (one file per list)
def fav_lists(conf):
    out = []
    for f in sorted(os.listdir(conf.favs)):
        if f.endswith(".json"):
            d = read_json(os.path.join(conf.favs, f), {})
            out.append({"id": f[:-5], "name": str(d.get("name") or f[:-5]), "items": [x for x in d.get("items") or [] if isinstance(x, str)],
                        "updated": d.get("updated") or 0, "order": d.get("order", 0)})
    out.sort(key=lambda x: (x["order"], x["name"].lower()))
    return out


def fav_save(conf, data):
    fid = str(data.get("id") or "")
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", fid):
        fid = time.strftime("%Y%m%d%H%M%S") + secrets.token_hex(2)
    items, seen = [], set()
    for x in data.get("items") or []:
        if isinstance(x, str) and x and x not in seen:
            seen.add(x)
            items.append(x)
    d = {"name": str(data.get("name") or "お気に入り")[:200], "items": items, "updated": time.time(), "order": int(data.get("order") or 0)}
    write_json(os.path.join(conf.favs, fid + ".json"), d)
    return {"id": fid, **d}


# ---------------------------------------------------------------- the CCA language and theme files
def i18n_info(conf, choice=None, comfy=None):
    saved = read_json(os.path.join(conf.user_dir, "language.json"), {})
    packs = [{"code": "ja", "name": "日本語"}]
    if os.path.isdir(LOCALES):
        for code in sorted(os.listdir(LOCALES)):
            pf = os.path.join(LOCALES, code, "cca_panel.json")
            if code != "ja" and os.path.isfile(pf):
                packs.append({"code": code, "name": str((read_json(pf, {}).get("_meta") or {}).get("name") or code)})
    codes = [p["code"] for p in packs]
    if choice is None:
        choice = saved.get("choice", "auto")
    if comfy is None:
        comfy = saved.get("comfy") or conf.cfg.get("comfy_locale") or ""
    if choice != "auto" and choice in codes:
        lang = choice
    else:
        loc = str(comfy or "").replace("_", "-")
        lang = next((c for c in (loc, loc.split("-")[0].lower()) if c in codes), None)
        if not lang:
            lang = "ja" if (loc.split("-")[0].lower() == "ja" or not loc) else ("en" if "en" in codes else "ja")
    if (saved.get("choice"), saved.get("lang"), saved.get("comfy")) != (choice, lang, comfy):
        try:
            write_json(os.path.join(conf.user_dir, "language.json"), {"choice": choice, "lang": lang, "comfy": comfy}, indent=2)
        except OSError:
            pass
    strings = {}
    if lang != "ja":
        strings = (read_json(os.path.join(LOCALES, lang, "cca_panel.json"), {}).get("strings")) or {}
    return {"choice": choice, "lang": lang, "packs": packs, "strings": strings}


DEBUG_MODULE = ("export const DEBUG = false;\n"
                "export const storageKeys = () => { const o = []; try { for (let i = 0; i < localStorage.length; i++) o.push(localStorage.key(i)); } catch { } return o; };\n")


# ---------------------------------------------------------------- windows (the server stops when the main window closes)
class Windows:
    """The main window keeps the server running. When it closes (or stops answering), the detached windows are told
    to close and the server stops a few seconds later. A reload of the main window says hello again within that time."""
    GRACE = 6.0
    STALE = 150.0
    FIRST_WAIT = 180.0

    def __init__(self):
        self.lock = threading.Lock()
        self.win = {}  # id -> {"main": bool, "seen": t}
        self.started = time.time()
        self.ever = False
        self.quit_at = None

    def hello(self, wid, main):
        with self.lock:
            self.win[wid] = {"main": bool(main), "seen": time.time()}
            self.ever = True
            if main:
                self.quit_at = None

    def beat(self, wid):
        with self.lock:
            if wid in self.win:
                self.win[wid]["seen"] = time.time()
            return self.quit_at is not None

    def _gone(self, wid, now):
        w = self.win.pop(wid, None)
        if w and w["main"] and not any(x["main"] for x in self.win.values()) and self.quit_at is None:
            self.quit_at = now

    def bye(self, wid):
        with self.lock:
            self._gone(wid, time.time())

    def should_stop(self):
        now = time.time()
        with self.lock:
            for k in [k for k, v in self.win.items() if now - v["seen"] > self.STALE]:
                self._gone(k, now)
            if self.quit_at is not None:
                return now - self.quit_at > self.GRACE
            if not self.ever:
                return now - self.started > self.FIRST_WAIT
            return not self.win


# ---------------------------------------------------------------- HTTP
class App:
    def __init__(self, conf, port, token):
        self.conf, self.port, self.token = conf, port, token
        self.windows = Windows()
        self.conv = Converter(conf)
        self.cookie = f"ccav{port}"


def make_handler(app):
    conf = app.conf

    class H(http.server.BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"
        server_version = "CCAViewer"

        def log_message(self, fmt, *args):  # quiet
            pass

        # -------- helpers
        def _host_ok(self):
            h = (self.headers.get("Host") or "").lower()
            return h in (f"127.0.0.1:{app.port}", f"localhost:{app.port}", f"[::1]:{app.port}")

        def _authed(self):
            c = self.headers.get("Cookie") or ""
            return any(p.strip() == f"{app.cookie}={app.token}" for p in c.split(";"))

        def _send(self, code, body=b"", ctype="application/json; charset=utf-8", headers=None):
            if isinstance(body, str):
                body = body.encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("X-Content-Type-Options", "nosniff")
            for k, v in (headers or {}).items():
                self.send_header(k, v)
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(body)

        def _json(self, data, code=200):
            self._send(code, json.dumps(data, ensure_ascii=False), headers={"Cache-Control": "no-store"})

        def _err(self, msg, code=400):
            self._json({"ok": False, "error": str(msg)}, code)

        def _body(self, limit=64 * 1024 * 1024):
            n = int(self.headers.get("Content-Length") or 0)
            if n > limit:
                raise ValueError("too large")
            return self.rfile.read(n) if n else b""

        def _jbody(self):
            b = self._body()
            return json.loads(b.decode("utf-8") or "{}") if b else {}

        def _file(self, path, ctype=None, cache="no-cache"):
            ext = os.path.splitext(path)[1].lower()
            ctype = ctype or MIME.get(ext) or mimetypes.guess_type(path)[0] or "application/octet-stream"
            size = os.path.getsize(path)
            rng = self.headers.get("Range")
            start, end = 0, size - 1
            code = 200
            if rng:
                m = re.match(r"bytes=(\d*)-(\d*)", rng)
                if m:
                    if m.group(1):
                        start = int(m.group(1))
                        end = int(m.group(2)) if m.group(2) else size - 1
                    elif m.group(2):
                        start = max(0, size - int(m.group(2)))
                    end = min(end, size - 1)
                    if start > end or start >= size:
                        self._send(416, b"", headers={"Content-Range": f"bytes */{size}"})
                        return
                    code = 206
            length = end - start + 1
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Accept-Ranges", "bytes")
            self.send_header("Content-Length", str(length))
            self.send_header("Cache-Control", cache)
            self.send_header("X-Content-Type-Options", "nosniff")
            if code == 206:
                self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
            self.end_headers()
            if self.command == "HEAD":
                return
            with open(path, "rb") as f:
                f.seek(start)
                left = length
                while left > 0:
                    chunk = f.read(min(1 << 20, left))
                    if not chunk:
                        break
                    try:
                        self.wfile.write(chunk)
                    except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
                        return
                    left -= len(chunk)

        def _static(self, base, rel):
            p = os.path.normpath(os.path.join(base, rel))
            if os.path.commonpath([norm(p), norm(base)]) != norm(base) or not os.path.isfile(p):
                return self._send(404, "not found", "text/plain")
            self._file(p)

        def _q(self):
            u = urllib.parse.urlsplit(self.path)
            return u.path, {k: v[-1] for k, v in urllib.parse.parse_qs(u.query, keep_blank_values=True).items()}

        def _path_arg(self, q, key="path"):
            p = q.get(key) or ""
            if not p or not os.path.isabs(p):
                raise ValueError("パスが正しくありません")
            if not conf.allowed(p):
                raise PermissionError("このフォルダはビューアーに登録されていません")
            return os.path.normpath(p)

        # -------- routes
        def do_HEAD(self):
            self.do_GET()

        def do_GET(self):
            if not self._host_ok():
                return self._send(403, "forbidden", "text/plain")
            path, q = self._q()
            if path in ("/", "/index.html"):
                if q.get("t") == app.token:
                    # the link from the launcher sets the key of this session, then the address is cleaned up
                    self.send_response(302)
                    self.send_header("Set-Cookie", f"{app.cookie}={app.token}; Path=/; HttpOnly; SameSite=Strict")
                    rest = {k: v for k, v in q.items() if k != "t"}
                    self.send_header("Location", "/" + (("?" + urllib.parse.urlencode(rest)) if rest else ""))
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                    return
                if not self._authed():
                    return self._send(403, "<p>Open the viewer from its launcher.</p>", "text/html; charset=utf-8")
                return self._static(VIEWER_WEB, "index.html")
            if not self._authed():
                return self._send(403, "forbidden", "text/plain")
            try:
                if path.startswith("/viewer/"):
                    return self._static(VIEWER_WEB, urllib.parse.unquote(path[len("/viewer/"):]))
                for pk in ("3d_addpack", "3d_ccapack", "third_party"):  # ほかから持ってきた部品と 3D のデータ(CCA Generator のルートのフォルダ)
                    if path.startswith(f"/cca_generator/{pk}/"):
                        return self._static(os.path.join(CCA_ROOT, pk), urllib.parse.unquote(path[len(f"/cca_generator/{pk}/"):]))
                if path.startswith("/extensions/cca/"):
                    return self._static(CCA_WEB, urllib.parse.unquote(path[len("/extensions/cca/"):]))
                if path == "/scripts/api.js":
                    return self._static(VIEWER_WEB, "api_shim.js")
                if path == "/api/cca_generator/debug.js":
                    return self._send(200, DEBUG_MODULE, "text/javascript; charset=utf-8")
                if path == "/api/settings/Comfy.Locale":
                    saved = read_json(os.path.join(conf.user_dir, "language.json"), {})
                    return self._json(saved.get("comfy") or conf.cfg.get("comfy_locale") or "")
                if path == "/api/cca_generator/i18n":
                    return self._json(i18n_info(conf, comfy=q.get("comfy") or None))
                if path == "/api/cca_generator/themes":
                    try:
                        files = sorted(f for f in os.listdir(os.path.join(CCA_WEB, "themes")) if f in THEME_PRESETS)
                    except OSError:
                        files = []
                    td = conf.theme_dir()
                    user = sorted(f for f in os.listdir(td) if f.endswith(".js") and not f.startswith(("_", "."))) if os.path.isdir(td) else []
                    return self._json({"files": files, "user": user, "fonts": read_json(os.path.join(td, "theme_fonts.json"), {})})
                if path.startswith("/api/cca_generator/themes/user/"):
                    name = urllib.parse.unquote(path.rsplit("/", 1)[1])
                    if name != os.path.basename(name) or not name.endswith(".js") or name.startswith((".", "_")):
                        return self._send(404, "", "text/plain")
                    return self._static(conf.theme_dir(), name)
                return self._get_viewer(path, q)
            except PermissionError as e:
                return self._err(e, 403)
            except (ValueError, OSError) as e:
                return self._err(e, 400)

        def _get_viewer(self, path, q):
            if path == "/api/viewer/boot":
                s = conf.settings()
                if conf.cfg.get("from_cca"):
                    # opened from the generator: its theme (the newest launch, also when the viewer was already running)
                    theme = read_json(os.path.join(conf.data, "launch.json"), {}).get("theme") or conf.cfg.get("theme") or s.get("theme") or ""
                else:
                    theme = s.get("theme") or conf.cfg.get("theme") or ""
                return self._json({"version": cca_version(), "theme": theme, "settings": s,
                                   "roots": conf.roots(), "shelf": conf.shelf_root(), "from_cca": bool(conf.cfg.get("from_cca")),
                                   "pil": HAVE_PIL, "av": HAVE_AV, "user_dir": conf.user_dir, "sep": os.sep, "platform": sys.platform})
            if path == "/api/viewer/list":
                p = self._path_arg(q)
                dirs, files = list_dir(p)
                for d in dirs:
                    d["sub"] = has_subdirs(d["path"])
                return self._json({"path": p, "dirs": dirs, "files": files})
            if path == "/api/viewer/file":
                p = self._path_arg(q)
                if not os.path.isfile(p):
                    return self._err("ファイルが見つかりません", 404)
                return self._file(p)
            if path == "/api/viewer/thumb":
                p = self._path_arg(q)
                size = max(64, min(1024, int(q.get("s") or 256)))
                if q.get("entry"):
                    t, ctype = book_thumb(conf, p, q["entry"], size)
                    if not t:
                        data, ctype = book_part(book_info(p)["id"], q["entry"])
                        if data is None:
                            return self._err("ファイルが見つかりません", 404)
                        return self._send(200, data, ctype, headers={"Cache-Control": "no-store"})
                    return self._file(t, ctype, cache="max-age=86400")
                t, ctype = thumb(conf, p, size) if os.path.isfile(p) else (None, None)
                if not t:
                    if kind_of(p) == "image" and p.lower().endswith(BROWSER_IMAGE):
                        return self._file(p, cache="no-store")  # the picture itself until Pillow can make a thumbnail
                    return self._send(204, b"", "text/plain", headers={"Cache-Control": "no-store"})
                return self._file(t, ctype, cache="max-age=86400")
            if path == "/api/viewer/subs":
                return self._json({"items": subtitle_list(self._path_arg(q))})
            if path == "/api/viewer/sub":
                return self._send(200, subtitle_vtt(self._path_arg(q), str(q.get("id") or "")), "text/vtt; charset=utf-8")
            if path == "/api/viewer/convert":
                p = self._path_arg(q)
                return self._json(app.conv.state(p))
            if path == "/api/viewer/converted":
                p = self._path_arg(q)
                out = app.conv.out_path(p) if HAVE_AV else ""
                if not out or not os.path.isfile(out):
                    return self._err("変換したファイルがありません", 404)
                return self._file(out, cache="max-age=3600")
            if path == "/api/viewer/cca":
                return self._json(cca_status(conf))
            if path == "/api/viewer/book/info":
                p = self._path_arg(q)
                if kind_of(p) != "book":
                    return self._err("本のファイルではありません")
                return self._json(book_info(p))
            if path.startswith("/api/viewer/bookz/"):
                bid, _, entry = path[len("/api/viewer/bookz/"):].partition("/")
                data, ctype = book_part(bid, urllib.parse.unquote(entry))
                if data is None:
                    return self._send(404, "not found", "text/plain")
                # pages of a book are shown without running any script in them
                return self._send(200, data, ctype, headers={
                    "Cache-Control": "max-age=3600",
                    "Content-Security-Policy": "default-src 'self' data: blob:; script-src 'none'; object-src 'none'; style-src 'self' 'unsafe-inline' data:"})
            if path == "/api/viewer/info":
                return self._json(media_info(self._path_arg(q)))
            if path == "/api/viewer/lyrics":
                return self._json(lyrics_of(self._path_arg(q)))
            if path == "/api/viewer/text":
                p = self._path_arg(q)
                with open(p, "r", encoding="utf-8", errors="replace") as f:
                    return self._json({"text": f.read(2_000_000)})
            if path == "/api/viewer/favs":
                return self._json({"lists": fav_lists(conf)})
            if path == "/api/viewer/fonts":
                return self._json({"fonts": font_list(conf, q.get("refresh") == "1"), "dir": conf.font_dir()})
            if path == "/api/viewer/font":
                key = q.get("key") or ""
                f = next((x for x in font_list(conf) if x["key"] == key), None)
                if not f:
                    return self._err("フォントが見つかりません", 404)
                return self._file(key.partition("#")[0], cache="max-age=3600")
            if path == "/api/viewer/shelf":
                return self._json(shelf_series(conf))
            if path == "/api/viewer/shelf/series":
                return self._json(shelf_works(conf, q.get("id") or ""))
            if path == "/api/viewer/shelf/work":
                return self._json(shelf_work(conf, q.get("sid") or "", q.get("wid") or ""))
            if path == "/api/viewer/browse":
                return self._json(browse(q.get("path") or ""))
            if path == "/api/viewer/deps":
                return self._json(dep_status())
            return self._send(404, "not found", "text/plain")

        def do_POST(self):
            if not self._host_ok() or not self._authed():
                return self._send(403, "forbidden", "text/plain")
            path, q = self._q()
            try:
                if path == "/api/viewer/bye":
                    app.windows.bye(self._body(4096).decode("utf-8", "replace").strip())
                    return self._send(204)
                if path == "/api/viewer/convert":
                    d = self._jbody()
                    app.conv.start(self._path_arg(d))
                    return self._json({"ok": True})
                if path == "/api/viewer/cca_edit":
                    d = self._jbody()
                    sid, wid = str(d.get("sid") or ""), str(d.get("wid") or "")
                    p = "" if sid and wid else self._path_arg(d)
                    return self._json(cca_edit(conf, p, sid, wid))
                if path == "/api/viewer/save_file":
                    # a picture made in the viewer (tile image) is saved as a new file; a file that is already there is never replaced
                    folder = self._path_arg(q, "dir")
                    if not os.path.isdir(folder):
                        return self._err("フォルダが見つかりません")
                    name = re.sub(r'[\\/:*?"<>|\x00-\x1f]+', "_", os.path.basename(urllib.parse.unquote(q.get("name") or ""))).strip(" .")[:180]
                    stem, ext = os.path.splitext(name)
                    if ext.lower() not in (".jpg", ".png", ".pdf") or not stem:
                        return self._err("ファイル名が正しくありません")
                    data = self._body(1024 * 1024 * 1024)
                    for i in range(1, 10000):
                        dst = os.path.join(folder, stem + ext if i == 1 else f"{stem}_{i}{ext}")
                        try:
                            with open(dst, "xb") as f:
                                f.write(data)
                            break
                        except FileExistsError:
                            continue
                    else:
                        return self._err("同じ名前のファイルが多すぎます")
                    return self._json({"ok": True, "path": dst})
                if path == "/api/viewer/fonts/add":
                    name = os.path.basename(urllib.parse.unquote(q.get("name") or ""))
                    if not name.lower().endswith(FONT_EXTS):
                        return self._err("フォントのファイル(.ttf・.otf・.ttc)を選んでください")
                    data = self._body(80 * 1024 * 1024)
                    os.makedirs(conf.font_dir(), exist_ok=True)
                    dst = os.path.join(conf.font_dir(), name)
                    with open(dst + ".tmp", "wb") as f:
                        f.write(data)
                    os.replace(dst + ".tmp", dst)
                    return self._json({"ok": True, "fonts": font_list(conf, True)})
                d = self._jbody()
                if path == "/api/viewer/hello":
                    app.windows.hello(str(d.get("id") or ""), bool(d.get("main")))
                    return self._json({"ok": True})
                if path == "/api/viewer/beat":
                    return self._json({"quit": app.windows.beat(str(d.get("id") or ""))})
                if path == "/api/viewer/settings":
                    return self._json({"ok": True, "settings": conf.save_settings(d.get("settings") or {})})
                if path == "/api/viewer/folders/add":
                    p = os.path.normpath(os.path.abspath(os.path.expanduser(str(d.get("path") or "").strip().strip('"'))))
                    if not os.path.isdir(p):
                        return self._err("フォルダが見つかりません")
                    s = conf.settings()
                    folders = [x for x in s.get("folders") or [] if isinstance(x, str)]
                    if not any(norm(x) == norm(p) for x in folders):
                        folders.append(p)
                    conf.save_settings({"folders": folders})
                    return self._json({"ok": True, "roots": conf.roots()})
                if path == "/api/viewer/folders/remove":
                    p = str(d.get("path") or "")
                    s = conf.settings()
                    conf.save_settings({"folders": [x for x in s.get("folders") or [] if isinstance(x, str) and norm(x) != norm(p)]})
                    return self._json({"ok": True, "roots": conf.roots()})
                if path == "/api/viewer/open_window":
                    return self._json({"ok": open_window(f"http://127.0.0.1:{app.port}/?t={app.token}", app_only=True)})
                if path == "/api/viewer/deps/install":
                    start_install(str(d.get("id") or ""))
                    return self._json({"ok": True})
                if path == "/api/viewer/exists":
                    paths = [p for p in d.get("paths") or [] if isinstance(p, str)]
                    return self._json({"missing": [p for p in paths if not os.path.exists(p)]})
                if path == "/api/viewer/favs/save":
                    return self._json({"ok": True, "list": fav_save(conf, d)})
                if path == "/api/viewer/favs/delete":
                    fid = str(d.get("id") or "")
                    if re.fullmatch(r"[A-Za-z0-9_-]{1,64}", fid):
                        p = os.path.join(conf.favs, fid + ".json")
                        if os.path.isfile(p):
                            os.remove(p)
                    return self._json({"ok": True})
                if path == "/api/cca_generator/i18n":
                    choice = str(d.get("choice") or "auto")
                    return self._json(i18n_info(conf, choice=choice, comfy=str(d.get("comfy") or "") or None))
                if path == "/api/cca_generator/themes/font":
                    tid = str(d.get("id") or "")
                    if not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", tid):
                        return self._err("テーマの id が正しくありません")
                    fp = os.path.join(conf.theme_dir(), "theme_fonts.json")
                    fonts = read_json(fp, {})
                    font = str(d.get("font") or "")[:1024]
                    size = max(50, min(200, int(d.get("size") or 100)))
                    prompt = max(0, min(64, int(d.get("prompt") or 0)))
                    if not font and size == 100 and not prompt:
                        fonts.pop(tid, None)
                    else:
                        fonts[tid] = {"font": font, "size": size, "prompt": prompt}
                    write_json(fp, fonts)
                    return self._json({"ok": True, "fonts": fonts})
                return self._send(404, "not found", "text/plain")
            except PermissionError as e:
                return self._err(e, 403)
            except (ValueError, OSError, TypeError) as e:
                return self._err(e, 400)

    return H


def browse(path):
    """Folder picker: lists sub folders only (names, no files)."""
    if not path:
        items = [{"name": "~ " + os.path.expanduser("~"), "path": os.path.expanduser("~")}]
        if sys.platform.startswith("win"):
            items += [{"name": f"{c}:\\", "path": f"{c}:\\"} for c in string.ascii_uppercase if os.path.isdir(f"{c}:\\")]
        else:
            items.append({"name": "/", "path": "/"})
            if sys.platform == "darwin" and os.path.isdir("/Volumes"):
                items.append({"name": "/Volumes", "path": "/Volumes"})
        return {"path": "", "parent": "", "dirs": items}
    p = os.path.normpath(os.path.abspath(path))
    dirs = []
    try:
        with os.scandir(p) as it:
            for e in it:
                try:
                    if e.is_dir() and not e.name.startswith("."):
                        dirs.append({"name": e.name, "path": e.path})
                except OSError:
                    continue
    except OSError as e:
        raise ValueError(str(e)) from e
    parent = os.path.dirname(p)
    return {"path": p, "parent": "" if parent == p else parent, "dirs": sorted(dirs, key=lambda x: natural(x["name"]))}


def cca_version():
    try:
        with open(os.path.join(CCA_ROOT, "pyproject.toml"), encoding="utf-8") as f:
            m = re.search(r'^version\s*=\s*"([^"]+)"', f.read(), re.M)
        return m.group(1) if m else ""
    except OSError:
        return ""


# ---------------------------------------------------------------- start
def free_port(preferred):
    for port in (preferred, 0):
        s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        try:
            if not sys.platform.startswith("win"):
                s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)  # a port just closed by the last run is free again
            s.bind(("127.0.0.1", port))
            return s.getsockname()[1]
        except OSError:
            continue
        finally:
            s.close()
    raise RuntimeError("no free port")


def find_browser():
    """Chrome / Edge (for a window of its own), or an empty string."""
    cands = []
    if sys.platform.startswith("win"):
        for base in (os.environ.get("PROGRAMFILES", r"C:\Program Files"), os.environ.get("PROGRAMFILES(X86)", r"C:\Program Files (x86)"),
                     os.environ.get("LOCALAPPDATA", "")):
            cands += [os.path.join(base, "Google", "Chrome", "Application", "chrome.exe"),
                      os.path.join(base, "Microsoft", "Edge", "Application", "msedge.exe")]
    elif sys.platform == "darwin":
        cands += ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
                  "/Applications/Chromium.app/Contents/MacOS/Chromium"]
    else:
        cands += [shutil.which(n) or "" for n in ("google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge")]
    return next((c for c in cands if c and os.path.isfile(c)), "")


CONF = None  # the settings of this run (for the size and place of the window)


def window_args():
    """--window-size / --window-position from the last size and place of the main window."""
    try:
        b = (CONF.settings() if CONF else {}).get("winBounds") or {}
        w, h, x, y = (int(b.get(k)) for k in ("w", "h", "x", "y"))
    except (TypeError, ValueError):
        return []
    if w < 400 or h < 300 or w > 10000 or h > 10000 or abs(x) > 20000 or abs(y) > 20000:
        return []
    return [f"--window-size={w},{h}", f"--window-position={x},{y}"]


def open_window(url, app_only=False):
    """A window of its own (no address bar) when Chrome / Edge is found, otherwise the default browser."""
    exe = find_browser()
    if exe:
        try:
            kw = {"creationflags": 0x00000008 | 0x00000200} if sys.platform.startswith("win") else {"start_new_session": True}
            subprocess.Popen([exe, f"--app={url}", "--new-window", *window_args()], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                             stdin=subprocess.DEVNULL, **kw)
            return True
        except OSError as e:
            log("could not open", exe, e)
    if app_only:
        return False
    webbrowser.open_new(url)
    return True


def running_info(conf):
    r = read_json(os.path.join(conf.data, "running.json"), {})
    if not r.get("port") or not r.get("token"):
        return None
    try:
        with socket.create_connection(("127.0.0.1", int(r["port"])), timeout=0.5):
            return r
    except OSError:
        return None


def main(argv=None):
    ap = argparse.ArgumentParser(description="CCA media viewer")
    ap.add_argument("--config", help="launch settings (JSON) written by the CCA Generator panel")
    ap.add_argument("--no-browser", action="store_true", help="do not open a window (the panel opens it)")
    ap.add_argument("--app-window", action="store_true", help="open a Chrome / Edge window of its own only (no address bar)")
    ap.add_argument("--log", help="write messages to this file")
    ap.add_argument("--port", type=int, default=PREFERRED_PORT)
    a = ap.parse_args(argv)
    if a.log:
        try:
            f = open(a.log, "a", encoding="utf-8", buffering=1)
            sys.stdout = sys.stderr = f
        except OSError:
            pass
    cfg = read_json(a.config, {}) if a.config else guess_config()
    if a.config and cfg.get("user_dir"):
        try:
            write_json(LAST_LAUNCH, {k: cfg.get(k) for k in ("user_dir", "output", "input", "comfy_locale", "theme")}, indent=2)
        except OSError:
            pass
    conf = Conf(cfg)
    global CONF
    CONF = conf
    other = running_info(conf)
    if other:
        url = f"http://127.0.0.1:{other['port']}/?t={other['token']}"
        log("already running:", url)
        if a.app_window:
            open_window(url, app_only=True)
        elif not a.no_browser:
            open_window(url)
        return 0
    port = free_port(a.port)
    token = secrets.token_urlsafe(24)
    app = App(conf, port, token)
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", port), make_handler(app))
    srv.daemon_threads = True
    write_json(os.path.join(conf.data, "running.json"), {"port": port, "token": token, "pid": os.getpid(), "started": time.time()})
    url = f"http://127.0.0.1:{port}/?t={token}"
    log("listening on", f"http://127.0.0.1:{port}/", "| data:", conf.data)
    th = threading.Thread(target=srv.serve_forever, daemon=True)
    th.start()

    def _term(*_):
        raise KeyboardInterrupt
    try:
        import signal
        signal.signal(signal.SIGTERM, _term)
    except (ValueError, OSError, AttributeError):
        pass
    if a.app_window:
        open_window(url, app_only=True)
    elif not a.no_browser:
        open_window(url)
    try:
        while not app.windows.should_stop():
            time.sleep(1.0)
    except KeyboardInterrupt:
        pass
    log("all windows are closed; stopping")
    srv.shutdown()
    try:
        r = read_json(os.path.join(conf.data, "running.json"), {})
        if r.get("token") == token:
            os.remove(os.path.join(conf.data, "running.json"))
    except OSError:
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main())

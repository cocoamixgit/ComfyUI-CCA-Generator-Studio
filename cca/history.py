import json
import os
import re
import shutil
import threading
import time
import uuid

from .i18n import tr
from .store import _base_dir

KINDS = ("video", "image", "manuscript", "model3d", "chara")
FILES = ("thumb.jpg", "img.png", "orig.png")
LAYER_RE = re.compile(r"^L\d{1,9}(_o)?\.png$")
GLB_FILE = "scene.glb"
# 3D 編集の「モデルも保存する」で一緒に入れるモデル
MODEL_RE = re.compile(r"^m\d{1,3}\.(vrm|glb|gltf|fbx)$")
MAX_LAYER_FILES = 400
MAX_AUTO = 10
MAX_NAME = 80
# 絵や形のデータを多く持った編集でも保存できる大きさ(壊れたデータで止まらないための上限)
MAX_DATA = 1024 * 1024 * 1024
PART_RE = re.compile(r"^[0-9a-zA-Z_.-]{1,40}$")
ID_RE = re.compile(r"^[0-9A-Za-z_-]{6,64}$")
_lock = threading.Lock()


def root(kind):
    if kind not in KINDS:
        raise ValueError(tr("一時保存の種類が不正です"))
    d = os.path.join(_base_dir(), "edit_history", kind)
    os.makedirs(d, exist_ok=True)
    return d


def _dir(kind, hid):
    if not ID_RE.match(str(hid or "")):
        raise ValueError(tr("一時保存が見つかりません"))
    return os.path.join(root(kind), hid)


def new_id():
    return time.strftime("%Y%m%d-%H%M%S") + "-" + uuid.uuid4().hex[:6]


def _read_meta(d):
    try:
        with open(os.path.join(d, "meta.json"), "r", encoding="utf-8") as f:
            m = json.load(f)
        return m if isinstance(m, dict) else None
    except Exception:
        return None


def _write_json(path, data):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)
    os.replace(tmp, path)


def _write_bytes(path, data):
    tmp = path + ".tmp"
    with open(tmp, "wb") as f:
        f.write(data)
    os.replace(tmp, path)


def _size(d):
    n = 0
    for name in os.listdir(d):
        try:
            n += os.path.getsize(os.path.join(d, name))
        except OSError:
            pass
    return n


def _entry(kind, d):
    m = _read_meta(d)
    if not m:
        return None
    hid = os.path.basename(d)
    return {"id": hid, "kind": kind, "name": str(m.get("name") or ""), "auto": bool(m.get("auto")),
            "title": str(m.get("title") or ""), "info": m.get("info") if isinstance(m.get("info"), dict) else {},
            "created": float(m.get("created") or 0), "updated": float(m.get("updated") or 0),
            "thumb": os.path.isfile(os.path.join(d, "thumb.jpg")), "bytes": _size(d)}


def list_entries(kind):
    base = root(kind)
    out = []
    for name in os.listdir(base):
        d = os.path.join(base, name)
        if ID_RE.match(name) and os.path.isdir(d):
            e = _entry(kind, d)
            if e:
                out.append(e)
    out.sort(key=lambda e: e["updated"], reverse=True)
    return out


def _prune(kind):
    autos = [e for e in list_entries(kind) if e["auto"]]
    for e in autos[MAX_AUTO:]:
        shutil.rmtree(os.path.join(root(kind), e["id"]), ignore_errors=True)


def _parts():
    d = os.path.join(_base_dir(), "edit_history", "_part")
    os.makedirs(d, exist_ok=True)
    return d


def _part_path(up, key):
    if not ID_RE.match(str(up or "")) or not PART_RE.match(str(key or "")) or str(key).startswith("."):
        raise ValueError(tr("一時保存が見つかりません"))
    return os.path.join(_parts(), up, key)


def add_part(up, key, pos, blob):
    """大きな保存を分けて受け取る(1 回で送れる大きさには ComfyUI の上限があるため)。pos = ここまでに送った大きさ"""
    p = _part_path(up, key)
    for n in os.listdir(_parts()):  # 途中でやめた物を片付ける
        q = os.path.join(_parts(), n)
        if time.time() - os.path.getmtime(q) > 86400:
            shutil.rmtree(q, ignore_errors=True)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    if (os.path.getsize(p) if os.path.isfile(p) else 0) != int(pos):
        raise ValueError(tr("保存の途中で、データが抜けました。もう一度保存してください"))
    with open(p, "ab") as f:
        f.write(blob or b"")


def read_part(up, key):
    p = _part_path(up, key)
    if not os.path.isfile(p):
        return None
    with open(p, "rb") as f:
        return f.read()


def drop_parts(up):
    if ID_RE.match(str(up or "")):
        shutil.rmtree(os.path.join(_parts(), up), ignore_errors=True)


def _is_png(b):
    return isinstance(b, (bytes, bytearray)) and b[:8] == b"\x89PNG\r\n\x1a\n"


def _is_jpg(b):
    return isinstance(b, (bytes, bytearray)) and b[:3] == b"\xff\xd8\xff"


def save(kind, data, name="", auto=False, hid="", title="", info=None, thumb=None, img=None, orig=None, files=None):
    text = data if isinstance(data, str) else json.dumps(data, ensure_ascii=False)
    if len(text.encode("utf-8")) > MAX_DATA:
        raise ValueError(tr("一時保存の中身が大きすぎます"))
    json.loads(text)
    files = {k: v for k, v in (files or {}).items() if v is not None}
    glb = files.pop(GLB_FILE, None) if kind == "model3d" else None
    if glb is not None and glb[:4] != b"glTF":
        raise ValueError(tr("ファイルの形式が合いません"))
    models = {k: files.pop(k) for k in [k for k in files if MODEL_RE.match(k)]} if kind == "model3d" else {}
    if len(files) > MAX_LAYER_FILES or any(not LAYER_RE.match(k) or not _is_png(v) for k, v in files.items()):
        raise ValueError(tr("PNG の画像ではありません"))
    if kind == "image":
        if not files and not _is_png(img):
            raise ValueError(tr("PNG の画像ではありません"))
        if orig is not None and not _is_png(orig):
            raise ValueError(tr("PNG の画像ではありません"))
    if thumb is not None and not (_is_jpg(thumb) or _is_png(thumb)):
        thumb = None
    now = time.time()
    with _lock:
        base = root(kind)
        old = None
        if auto and hid and ID_RE.match(hid):
            d = os.path.join(base, hid)
            old = _read_meta(d) if os.path.isdir(d) else None
            if old is not None and not old.get("auto"):
                old, hid = None, ""
        if not hid or not ID_RE.match(hid) or (not auto):
            hid = new_id()
            old = None
        d = os.path.join(base, hid)
        os.makedirs(d, exist_ok=True)
        _write_json(os.path.join(d, "data.json"), json.loads(text))
        if thumb is not None:
            _write_bytes(os.path.join(d, "thumb.jpg"), thumb)
        if img is not None:
            _write_bytes(os.path.join(d, "img.png"), img)
        if orig is not None:
            _write_bytes(os.path.join(d, "orig.png"), orig)
        if kind == "model3d":
            gp = os.path.join(d, GLB_FILE)
            if glb is not None:
                _write_bytes(gp, glb)
            elif os.path.isfile(gp):
                os.remove(gp)
            for f in os.listdir(d):
                if MODEL_RE.match(f) and f not in models:
                    os.remove(os.path.join(d, f))
            for k, v in models.items():
                _write_bytes(os.path.join(d, k), v)
        if files:
            for f in os.listdir(d):
                if LAYER_RE.match(f) and f not in files:
                    os.remove(os.path.join(d, f))
            for k, v in files.items():
                _write_bytes(os.path.join(d, k), v)
        nm = str(name or "").strip()[:MAX_NAME]
        meta = {"name": nm or (old or {}).get("name") or "", "auto": bool(auto), "title": str(title or "")[:200],
                "info": info if isinstance(info, dict) else {}, "created": (old or {}).get("created") or now, "updated": now}
        _write_json(os.path.join(d, "meta.json"), meta)
        if auto:
            _prune(kind)
        return _entry(kind, d)


def _missing_files(p):
    from .videoedit import full_path
    vals = [c.get("src") for c in (p.get("clips") or [])]
    vals += [o.get("src") for o in (p.get("overlays") or []) if o.get("kind") in ("image", "video")]
    vals += [a.get("src") for a in (p.get("audios") or [])]
    out = []
    for v in vals:
        if not v or v in out:
            continue
        try:
            full_path(v)
        except Exception:
            out.append(v)
    return out


def get(kind, hid):
    d = _dir(kind, hid)
    e = _entry(kind, d) if os.path.isdir(d) else None
    if not e:
        raise ValueError(tr("一時保存が見つかりません"))
    with open(os.path.join(d, "data.json"), "r", encoding="utf-8") as f:
        data = json.load(f)
    out = {**e, "data": data}
    if kind == "video" and isinstance(data, dict):
        out["missing"] = _missing_files(data)
    if kind == "model3d":
        out["files"] = ([GLB_FILE] if os.path.isfile(os.path.join(d, GLB_FILE)) else []) + sorted(n for n in os.listdir(d) if MODEL_RE.match(n))
    if kind == "image":
        out["files"] = [n for n in ("img.png", "orig.png") if os.path.isfile(os.path.join(d, n))] \
            + sorted(n for n in os.listdir(d) if LAYER_RE.match(n))
    return out


def file_path(kind, hid, name):
    if name not in FILES and not LAYER_RE.match(str(name or "")) and not (kind == "model3d" and (name == GLB_FILE or MODEL_RE.match(str(name or "")))):
        raise ValueError(tr("一時保存が見つかりません"))
    path = os.path.join(_dir(kind, hid), name)
    if not os.path.isfile(path):
        raise ValueError(tr("一時保存が見つかりません"))
    return path


def rename(kind, hid, name):
    d = _dir(kind, hid)
    with _lock:
        m = _read_meta(d)
        if m is None:
            raise ValueError(tr("一時保存が見つかりません"))
        m["name"] = str(name or "").strip()[:MAX_NAME]
        m["auto"] = False
        _write_json(os.path.join(d, "meta.json"), m)
    return _entry(kind, d)


def open_dir(kind):
    from .model_dirs import _launch
    d = root(kind)
    _launch(d)
    return d


def delete(kind, hid):
    d = _dir(kind, hid)
    with _lock:
        if not os.path.isdir(d):
            return False
        shutil.rmtree(d, ignore_errors=True)
    return True

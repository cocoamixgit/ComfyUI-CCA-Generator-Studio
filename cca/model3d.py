# 3D 編集: 3D ファイルの一覧・保存・パソコンから読み込んだファイルの置き場所
import os
import re
import threading
import time

import folder_paths

from .i18n import tr
from .prefix import prefix_folder

LOAD_EXTS = (".glb", ".gltf", ".obj", ".stl", ".vrm", ".fbx")
SAVE_EXTS = ("glb", "obj", "stl", "webm", "mp4", "vrm")
MAX_LIST = 400
MAX_SCAN = 200000
MAX_BYTES = 1024 * 1024 * 1024
UPLOAD_SUB = "3d"
_lock = threading.Lock()
_BAD = re.compile(r"[\\/:*?\"<>|\x00-\x1f]")


def open_import_dir():
    """取り込んだデータの置き場所(input/3d)をエクスプローラー等で開く。なければ作る。"""
    from .model_dirs import _launch
    folder = os.path.join(folder_paths.get_input_directory(), UPLOAD_SUB)
    os.makedirs(folder, exist_ok=True)
    _launch(folder)
    return folder


def _looks(data, ext):
    if not data:
        return False
    if ext in ("glb", "vrm"):
        return data[:4] == b"glTF"
    if ext == "mp4":
        return data[4:8] == b"ftyp"
    if ext == "webm":
        return data[:4] == b"\x1a\x45\xdf\xa3"
    if ext == "gltf":
        return data.lstrip(b"\xef\xbb\xbf \t\r\n")[:1] == b"{"
    if ext == "stl":
        if data.lstrip()[:5].lower() == b"solid":
            return True
        return len(data) >= 84 and len(data) == 84 + int.from_bytes(data[80:84], "little") * 50
    if ext == "fbx":
        # バイナリの FBX は "Kaydara FBX Binary"、文字の FBX は "; FBX" や "FBXHeaderExtension" で始まる
        return data[:18] == b"Kaydara FBX Binary" or b"FBXHeaderExtension" in data[:4096]
    if ext == "obj":
        head = data[:65536]
        return b"\x00" not in head and re.search(rb"(?m)^\s*v\s+[-+0-9.]", head) is not None
    return False


def _clean(name):
    s = _BAD.sub("_", os.path.basename(str(name or ""))).strip(" .")
    return s[:120]


def _unique(folder, stem, ext):
    fname, n = f"{stem}.{ext}", 1
    while os.path.exists(os.path.join(folder, fname)):
        fname = f"{stem}_{n}.{ext}"
        n += 1
    return fname


def list_models():
    out, seen = [], 0
    for typ in ("output", "input"):
        base = folder_paths.get_directory_by_type(typ)
        if not base or not os.path.isdir(base):
            continue
        for dirpath, dirs, files in os.walk(base):
            dirs[:] = [d for d in dirs if not d.startswith(".")]
            for f in files:
                seen += 1
                if seen > MAX_SCAN:
                    break
                if not f.lower().endswith(LOAD_EXTS):
                    continue
                p = os.path.join(dirpath, f)
                try:
                    stt = os.stat(p)
                except OSError:
                    continue
                sub = os.path.relpath(dirpath, base).replace("\\", "/")
                sub = "" if sub == "." else sub
                out.append({"value": f"{sub + '/' if sub else ''}{f} [{typ}]", "filename": f, "subfolder": sub, "type": typ,
                            "mtime": stt.st_mtime, "size": stt.st_size})
    out.sort(key=lambda x: x["mtime"], reverse=True)
    return out[:MAX_LIST]


def save(data, ext, prefix=None, name=None):
    ext = str(ext or "").lower()
    if ext not in SAVE_EXTS or not _looks(data, ext):
        raise ValueError(tr("ファイルの形式が合いません"))
    if len(data) > MAX_BYTES:
        raise ValueError(tr("ファイルが大きすぎます"))
    base = folder_paths.get_output_directory()
    sub = prefix_folder(prefix) if prefix is not None else UPLOAD_SUB
    folder = os.path.abspath(os.path.join(base, sub))
    if os.path.commonpath([folder, os.path.abspath(base)]) != os.path.abspath(base):
        raise ValueError(tr("保存先のフォルダが不正です"))
    stem = re.sub(r"\.(glb|obj|stl|webm|mp4|png|vrm)$", "", _clean(name), flags=re.I) or time.strftime("3d_%Y%m%d_%H%M%S")
    with _lock:
        os.makedirs(folder, exist_ok=True)
        fname = _unique(folder, stem, ext)
        path = os.path.join(folder, fname)
        with open(path, "wb") as f:
            f.write(data)
    sub = os.path.relpath(folder, base).replace("\\", "/")
    sub = "" if sub == "." else sub
    return {"filename": fname, "subfolder": sub, "type": "output", "path": path, "value": f"{sub + '/' if sub else ''}{fname} [output]"}


def save_part(data, uid, index, last, ext, prefix=None, name=None):
    """大きなファイルは分けて受け取る(ComfyUI が 1 回に受け取れる大きさの上限をこえるため)。最後の分が来たら保存する"""
    if not re.fullmatch(r"[0-9a-f]{16,40}", str(uid or "")) or not data:
        raise ValueError(tr("ファイルの形式が合いません"))
    tmp = folder_paths.get_temp_directory()
    os.makedirs(tmp, exist_ok=True)
    path = os.path.join(tmp, f"cca3d_{uid}.part")
    index = int(index)
    if index == 0 and os.path.exists(path):
        os.remove(path)
    have = os.path.getsize(path) if os.path.exists(path) else 0
    if (index > 0 and not have) or have + len(data) > MAX_BYTES:
        if have:
            os.remove(path)
        raise ValueError(tr("ファイルが大きすぎます"))
    with open(path, "ab") as f:
        f.write(data)
    if not last:
        return {"part": index}
    try:
        with open(path, "rb") as f:
            return save(f.read(), ext, prefix, name)
    finally:
        os.remove(path)


def upload(data, filename):
    name = _clean(filename) or "model.glb"
    stem, ext = os.path.splitext(name)
    ext = ext.lower().lstrip(".")
    if f".{ext}" not in LOAD_EXTS + (".bin", ".png", ".jpg", ".jpeg", ".webp", ".mtl", ".tga") or not data:
        raise ValueError(tr("読み込めない形式です: {name}", name=name))
    if f".{ext}" in LOAD_EXTS and not _looks(data, ext):
        raise ValueError(tr("ファイルの形式が合いません"))
    if len(data) > MAX_BYTES:
        raise ValueError(tr("ファイルが大きすぎます"))
    base = folder_paths.get_input_directory()
    folder = os.path.join(base, UPLOAD_SUB)
    with _lock:
        os.makedirs(folder, exist_ok=True)
        path = os.path.join(folder, name)
        if os.path.exists(path):
            with open(path, "rb") as f:
                same = f.read() == data
            if not same:
                name = _unique(folder, stem or "model", ext)
                path = os.path.join(folder, name)
        if not os.path.exists(path):
            with open(path + ".part", "wb") as f:
                f.write(data)
            os.replace(path + ".part", path)
    return {"filename": name, "subfolder": UPLOAD_SUB, "type": "input", "value": f"{UPLOAD_SUB}/{name} [input]"}


def save_loop(frames, fps, times, prefix=None, name=None):
    """1 回分のコマ(JPEG)を times 回くり返して、mp4 にして output に保存する"""
    import io
    from fractions import Fraction

    import av
    from PIL import Image
    if not 2 <= len(frames) <= 1200:
        raise ValueError("frames")
    rate = min(120, max(1, int(float(fps or 30))))
    pics = [Image.open(io.BytesIO(b)).convert("RGB") for b in frames]
    w, h = pics[0].size
    buf = io.BytesIO()
    with av.open(buf, mode="w", format="mp4") as out:
        vs = out.add_stream("libx264", rate=rate)
        vs.width, vs.height, vs.pix_fmt = w - w % 2, h - h % 2, "yuv420p"
        vs.options = {"crf": "16", "preset": "medium"}
        vs.time_base = Fraction(1, rate)
        i = 0
        for _ in range(min(100, max(1, int(float(times or 1))))):
            for im in pics:
                fr = av.VideoFrame.from_image(im)
                fr.pts, fr.time_base, i = i, Fraction(1, rate), i + 1
                for pkt in vs.encode(fr):
                    out.mux(pkt)
        for pkt in vs.encode():
            out.mux(pkt)
    return save(buf.getvalue(), "mp4", prefix, name)

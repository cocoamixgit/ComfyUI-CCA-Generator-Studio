# CCA Generator Studio - 3D の追加のモデルを、GitHub のリリースから入れる
# SPDX-License-Identifier: GPL-3.0-or-later
# 3D 編集の「ダウンロード」のボタンを押して確認したときだけ動く(自動ではダウンロードしない)。
#  addpack : 3d_addpack.zip(中に 3d_addpack/)           → 3d_addpack       ほかの人物(サンプルの人物など)と 3D の素材
#  ccaother: 3d_ccapack_other.zip(中に 3d_ccapack/other/) → 3d_ccapack/other  CCA で作ったシーン用の物
#  ccachar : 3d_ccapack_character.zip(中に 3d_ccapack/character/) → 3d_ccapack/character  CCA の標準とちび
import os
import shutil
import threading
import urllib.request
import zipfile

from .i18n import tr

REPO = "cocoamixgit/ComfyUI-CCA-Generator-Studio"
TAG = "3dmodels"  # 3D の追加のモデルを置いたリリース(本体のリリースを出しても、ここは変わらない)
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UA = {"User-Agent": "ComfyUI-CCA-Generator-Studio"}
# zip の中のフォルダ名は、いくつかの書き方を受け付ける(前から順に、zip の中にあるものを使う)
PACKS = {
    "addpack": {"asset": "3d_addpack.zip", "dir": "3d_addpack", "inzip": ("3d_addpack/",)},
    "ccaother": {"asset": "3d_ccapack_other.zip", "dir": os.path.join("3d_ccapack", "other"), "inzip": ("3d_ccapack/other/", "other/", "")},
    "ccachar": {"asset": "3d_ccapack_character.zip", "dir": os.path.join("3d_ccapack", "character"), "inzip": ("3d_ccapack/character/", "character/", "")},
}
_job = {"active": False, "error": "", "done": 0, "total": 0, "phase": "", "pack": ""}
_cancel = threading.Event()


def _url(p):
    return f"https://github.com/{REPO}/releases/download/{TAG}/{PACKS[p]['asset']}"


def _dir(p):
    return os.path.join(ROOT, PACKS[p]["dir"])


def installed(p):
    d = _dir(p)
    if p == "addpack":
        return os.path.isfile(os.path.join(d, "assets3d", "catalog.json")) and os.path.isdir(os.path.join(d, "vrm"))
    if p == "ccachar":
        return all(os.path.isfile(os.path.join(d, n)) for n in ("cca_std.vrm", "cca_chibi.vrm"))
    return os.path.isdir(d) and any(n.lower().endswith(".glb") for n in os.listdir(d))


def _have():
    """人物のフォルダの中にある VRM(ルートからの相対パス)。人物の一覧は、この中身を見て出す。"""
    out = []
    for sub in (("3d_addpack", "vrm"), ("3d_ccapack", "character")):
        try:
            for n in os.listdir(os.path.join(ROOT, *sub)):
                if n.lower().endswith(".vrm"):
                    out.append("/".join(sub + (n,)))
        except OSError:
            pass
    # 素材の中の VRM(素材の一覧に載っていても、消してあれば人物の一覧に出さない)
    base = os.path.join(ROOT, "3d_addpack", "assets3d")
    for dirpath, _dirs, files in os.walk(base):
        for n in files:
            if n.lower().endswith(".vrm"):
                out.append(os.path.relpath(os.path.join(dirpath, n), ROOT).replace(os.sep, "/"))
    return sorted(out)


def status():
    return {"packs": {p: {"installed": installed(p), "url": _url(p), "dir": _dir(p)} for p in PACKS}, "have": _have(), **_job}


def _size(p):
    try:
        with urllib.request.urlopen(urllib.request.Request(_url(p), method="HEAD", headers=UA), timeout=30) as r:
            return int(r.headers.get("Content-Length") or 0)
    except Exception:  # noqa: BLE001
        return 0


def info():
    """ダウンロードの前に、大きさと保存先を見せるため(まだ何もダウンロードしない)。"""
    s = status()
    for p, v in s["packs"].items():
        if not v["installed"]:
            v["size"] = _size(p)
    return s


def _one(p):
    part = os.path.join(ROOT, PACKS[p]["asset"] + ".part")
    try:
        _job.update(phase="download", done=0, total=0, pack=p)
        with urllib.request.urlopen(urllib.request.Request(_url(p), headers=UA), timeout=60) as r:
            total = int(r.headers.get("Content-Length") or 0)
            _job["total"] = total
            free = shutil.disk_usage(ROOT).free
            if total and free < total * 3:
                raise ValueError(tr("空き容量が足りません(必要: 約 {need} MB、空き: {free} MB)。", need=total * 3 // 1048576, free=free // 1048576))
            with open(part, "wb") as f:
                while True:
                    if _cancel.is_set():
                        raise ValueError(tr("ダウンロードをやめました。"))
                    b = r.read(1 << 20)
                    if not b:
                        break
                    f.write(b)
                    _job["done"] += len(b)
        if total and _job["done"] != total:
            raise ValueError(tr("ダウンロードが途中で切れました。もう一度ダウンロードのボタンを押してください。"))
        _job["phase"] = "extract"
        base = os.path.realpath(_dir(p))
        with zipfile.ZipFile(part) as z:
            all_n = [n.replace("\\", "/") for n in z.namelist()]
            pre = next((x for x in PACKS[p]["inzip"] if x == "" or any(x in n for n in all_n)), None)
            names = [n for n in all_n if (pre == "" or pre in n) and not n.endswith("/")]
            if pre is None or not names:
                raise ValueError(tr("ダウンロードしたファイルの中に、入れるフォルダがありません。"))
            for n in names:
                if _cancel.is_set():
                    raise ValueError(tr("ダウンロードをやめました。"))
                rel = n.split(pre, 1)[1] if pre else n
                if not rel:
                    continue
                dst = os.path.realpath(os.path.join(base, rel))
                if os.path.commonpath([dst, base]) != base:
                    continue  # フォルダの外へ出る名前は入れない
                os.makedirs(os.path.dirname(dst), exist_ok=True)
                with z.open(n) as src, open(dst + ".tmp", "wb") as out:
                    shutil.copyfileobj(src, out, 1 << 20)
                os.replace(dst + ".tmp", dst)
        if not installed(p):
            raise ValueError(tr("展開は終わりましたが、中身がそろっていません。"))
    finally:
        try:
            os.remove(part)  # ダウンロードの途中のファイルだけを消す
        except OSError:
            pass


def _job_run(packs):
    try:
        for p in packs:
            if not installed(p):
                _one(p)
        _job.update(active=False, phase="", error="", pack="")
    except BaseException as e:  # noqa: BLE001
        _job.update(active=False, phase="", error=str(e), pack="")


def fetch(packs):
    """ユーザーがダウンロードのボタンを押して確認したときだけ呼ばれる。"""
    packs = [p for p in packs if p in PACKS]
    if packs and not _job["active"]:
        _cancel.clear()
        _job.update(active=True, error="", done=0, total=0, phase="download", pack=packs[0])
        threading.Thread(target=_job_run, args=(packs,), daemon=True).start()
    return status()


def cancel():
    _cancel.set()
    return status()

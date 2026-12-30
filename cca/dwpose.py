# 3D 編集: 画像から人の姿勢(体・足・顔・手の 133 点)を読み取る
# NOTICE (Apache-2.0 §4): The pre/post-processing below follows IDEA-Research/DWPose (onnxdet.py, onnxpose.py, Apache-2.0)
# and Megvii-BaseDetection/YOLOX (demo/ONNXRuntime, Apache-2.0). Rewritten to run without OpenCV. Modified.
# The model files (yzd-v/DWPose: yolox_l.onnx, dw-ll_ucoco_384.onnx, Apache-2.0) are not included;
# they are downloaded only when the user presses "Download" and confirms.
import glob
import io
import os
import sys
import threading

import numpy as np

import folder_paths

from .i18n import tr

REPO = "yzd-v/DWPose"
DET = "yolox_l.onnx"
POSE = "dw-ll_ucoco_384.onnx"
FILES = (DET, POSE)
SIZE_MB = 350
MAX_SIDE = 2048
_lock = threading.Lock()
_job = {"active": False, "error": ""}
_sess = {}


def model_dir():
    try:
        paths = folder_paths.get_folder_paths("dwpose")
        if paths:
            return paths[0]
    except Exception:  # noqa: BLE001
        pass
    return os.path.join(folder_paths.models_dir, "dwpose")


def _hub_cache():
    from .hf_fetch import _hub_cache as hc
    return str(hc())


def _find(name):
    """すでにあるファイルを使う(同じものを二重にダウンロードしない)。"""
    bases = [model_dir(), os.path.join(folder_paths.models_dir, "dwpose", "yzd-v", "DWPose"),
             os.path.join(folder_paths.models_dir, "annotator", "yzd-v", "DWPose")]
    for b in bases:
        p = os.path.join(b, name)
        if os.path.isfile(p) and os.path.getsize(p) > 1_000_000:
            return p
    pats = []
    try:
        for cn in folder_paths.get_folder_paths("custom_nodes"):
            pats += [os.path.join(cn, "*", "ckpts", "yzd-v", "DWPose", name), os.path.join(cn, "*", "ckpts", name)]
    except Exception:  # noqa: BLE001
        pass
    try:
        pats.append(os.path.join(_hub_cache(), "models--yzd-v--DWPose", "snapshots", "*", name))
    except Exception:  # noqa: BLE001
        pass
    for pat in pats:
        for p in sorted(glob.glob(pat)):
            if os.path.isfile(p) and os.path.getsize(p) > 1_000_000:
                return p
    return None


def runtime():
    try:
        import onnxruntime  # noqa: F401
        return "onnxruntime"
    except Exception:  # noqa: BLE001
        pass
    try:
        import cv2
        if hasattr(cv2, "dnn"):
            return "opencv"
    except Exception:  # noqa: BLE001
        pass
    return None


GPU_EP = (("CUDAExecutionProvider", "CUDA"), ("DmlExecutionProvider", "DirectML"), ("ROCMExecutionProvider", "ROCm"), ("CoreMLExecutionProvider", "CoreML"))


def gpu_name():
    """読み取りに使える GPU の名前(なければ空)。"""
    rt = runtime()
    if rt == "onnxruntime":
        try:
            import onnxruntime as ort
            have = set(ort.get_available_providers())
            for ep, name in GPU_EP:
                if ep in have:
                    return name
        except Exception:  # noqa: BLE001
            pass
    if rt == "opencv":
        try:
            import cv2
            if cv2.cuda.getCudaEnabledDeviceCount() > 0:
                return "CUDA"
        except Exception:  # noqa: BLE001
            pass
    return ""


def _pip_gpu():
    py = f'"{sys.executable}" -m pip install'
    try:
        import torch
        if torch.cuda.is_available():
            return f"{py} onnxruntime-gpu"
    except Exception:  # noqa: BLE001
        pass
    return f"{py} onnxruntime-directml" if os.name == "nt" else f"{py} onnxruntime-gpu"


def status():
    found = {n: _find(n) for n in FILES}
    return {"ready": all(found.values()) and runtime() is not None, "have": all(found.values()), "files": found,
            "runtime": runtime(), "gpu": gpu_name(), "dir": model_dir(), "repo": REPO, "names": list(FILES), "size_mb": SIZE_MB,
            "pip": f'"{sys.executable}" -m pip install onnxruntime', "pip_gpu": _pip_gpu(),
            "active": _job["active"], "error": _job["error"]}


def _fetch_job():
    from . import hf_fetch
    try:
        dest = model_dir()
        names = [n for n in FILES if not _find(n)]
        if names:
            files = [(f, s) for f, s in hf_fetch._files_of("DWPose", REPO) if f in names]
            if len(files) != len(names):
                raise ValueError(tr("[DWPose] {repo} に必要なファイルが見つかりません。", repo=REPO))
            hf_fetch._space("DWPose", REPO, dest, sum(s for _, s in files))
            hf_fetch._download("DWPose", REPO, files, dest, local_dir=dest)
        if not all(_find(n) for n in FILES):
            raise ValueError(tr("[DWPose] ダウンロードは終わりましたが、ファイルがそろっていません。もう一度「ダウンロードする」を押してください(続きから入ります)。"))
        _job.update(active=False, error="")
    except BaseException as e:  # noqa: BLE001
        _job.update(active=False, error=str(e))


def fetch():
    """ユーザーが「ダウンロードする」を押して確認したときだけ呼ばれる。"""
    if not _job["active"]:
        _job.update(active=True, error="")
        threading.Thread(target=_fetch_job, daemon=True).start()
    return status()


def cancel():
    from . import hf_fetch
    hf_fetch.CANCEL.set()


# ---------------------------------------------------------------- 推論
class _Net:
    def __init__(self, path):
        self.kind = runtime()
        if self.kind == "onnxruntime":
            import onnxruntime as ort
            so = ort.SessionOptions()
            so.log_severity_level = 3
            have = set(ort.get_available_providers())
            gpu = [ep for ep, _ in GPU_EP if ep in have]
            self.s = None
            for eps in ([gpu[0], "CPUExecutionProvider"] if gpu else []), ["CPUExecutionProvider"]:
                if not eps:
                    continue
                try:
                    opts = [{"arena_extend_strategy": "kSameAsRequested"} if e == "CUDAExecutionProvider" else {} for e in eps]
                    self.s = ort.InferenceSession(path, sess_options=so, providers=eps, provider_options=opts)
                    break
                except Exception as e:  # noqa: BLE001
                    print(f"[CCA Generator] DWPose: {eps[0]} を使えませんでした。CPU に切り替えます: {e}")
            self.inp = self.s.get_inputs()[0]
            self.shape = self.inp.shape
        elif self.kind == "opencv":
            import cv2
            self.s = cv2.dnn.readNetFromONNX(path)
            try:
                if cv2.cuda.getCudaEnabledDeviceCount() > 0:
                    self.s.setPreferableBackend(cv2.dnn.DNN_BACKEND_CUDA)
                    self.s.setPreferableTarget(cv2.dnn.DNN_TARGET_CUDA)
            except Exception:  # noqa: BLE001
                pass
            self.shape = None
        else:
            raise ValueError(tr("[DWPose] 読み取りに使う onnxruntime が入っていません。ComfyUI の Python で次を実行してから、ComfyUI を再起動してください:\n{cmd}",
                                cmd=status()["pip"]))

    def run(self, x):
        if self.kind == "onnxruntime":
            try:
                return self.s.run(None, {self.inp.name: x})
            except Exception:  # noqa: BLE001
                # GPU で失敗したとき(メモリ不足など)は CPU でやり直す
                if self.s.get_providers()[0] == "CPUExecutionProvider":
                    raise
                import onnxruntime as ort
                self.s = ort.InferenceSession(self.s._model_path, providers=["CPUExecutionProvider"])
                return self.s.run(None, {self.inp.name: x})
        self.s.setInput(x)
        names = self.s.getUnconnectedOutLayersNames()
        return list(self.s.forward(names))


def _net(name):
    path = _find(name)
    if not path:
        raise ValueError(tr("[DWPose] モデルがまだダウンロードされていません。「画像から」の「ダウンロードする」を押してください。"))
    key = (name, path, runtime())
    if key not in _sess:
        _sess[key] = _Net(path)
    return _sess[key]


def _nms(boxes, scores, thr):
    x1, y1, x2, y2 = boxes.T
    areas = (x2 - x1 + 1) * (y2 - y1 + 1)
    order = scores.argsort()[::-1]
    keep = []
    while order.size > 0:
        i = order[0]
        keep.append(i)
        xx1 = np.maximum(x1[i], x1[order[1:]])
        yy1 = np.maximum(y1[i], y1[order[1:]])
        xx2 = np.minimum(x2[i], x2[order[1:]])
        yy2 = np.minimum(y2[i], y2[order[1:]])
        inter = np.maximum(0.0, xx2 - xx1 + 1) * np.maximum(0.0, yy2 - yy1 + 1)
        ovr = inter / (areas[i] + areas[order[1:]] - inter)
        order = order[np.where(ovr <= thr)[0] + 1]
    return keep


def _detect(img):
    from PIL import Image
    net = _net(DET)
    H, W = 640, 640
    w, h = img.size
    r = min(H / h, W / w)
    pad = Image.new("RGB", (W, H), (114, 114, 114))
    pad.paste(img.resize((max(1, int(w * r)), max(1, int(h * r))), Image.BILINEAR), (0, 0))
    x = np.asarray(pad, dtype=np.float32)[:, :, ::-1].transpose(2, 0, 1)[None].copy()  # BGR
    out = net.run(x)[0]
    out = out.reshape(1, -1, out.shape[-1])[0].astype(np.float32)
    grids, strides = [], []
    for s in (8, 16, 32):
        hs, ws = H // s, W // s
        xv, yv = np.meshgrid(np.arange(ws), np.arange(hs))
        grids.append(np.stack((xv, yv), 2).reshape(-1, 2))
        strides.append(np.full((hs * ws, 1), s))
    grids, strides = np.concatenate(grids), np.concatenate(strides)
    out[:, :2] = (out[:, :2] + grids) * strides
    out[:, 2:4] = np.exp(out[:, 2:4]) * strides
    sc = out[:, 4] * out[:, 5]  # 人(class 0)
    b = np.stack([out[:, 0] - out[:, 2] / 2, out[:, 1] - out[:, 3] / 2, out[:, 0] + out[:, 2] / 2, out[:, 1] + out[:, 3] / 2], 1) / r
    m = sc > 0.1
    b, sc = b[m], sc[m]
    if not len(sc):
        return []
    keep = [i for i in _nms(b, sc, 0.45) if sc[i] > 0.3]
    b = b[keep]
    b[:, [0, 2]] = b[:, [0, 2]].clip(0, w)
    b[:, [1, 3]] = b[:, [1, 3]].clip(0, h)
    return [(bb.tolist(), float(sc[k])) for bb, k in zip(b, keep)]


def _pose(img, box):
    from PIL import Image
    net = _net(POSE)
    ih, iw = (int(net.shape[2]), int(net.shape[3])) if net.shape and isinstance(net.shape[2], int) else (384, 288)
    x0, y0, x1, y1 = box
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    sw, sh = (x1 - x0) * 1.25, (y1 - y0) * 1.25
    ar = iw / ih
    if sw > sh * ar:
        sh = sw / ar
    else:
        sw = sh * ar
    crop = img.transform((iw, ih), Image.AFFINE, (sw / iw, 0, cx - sw / 2, 0, sh / ih, cy - sh / 2), resample=Image.BILINEAR)
    x = (np.asarray(crop, dtype=np.float32) - np.array([123.675, 116.28, 103.53], np.float32)) / np.array([58.395, 57.12, 57.375], np.float32)
    outs = net.run(x.transpose(2, 0, 1)[None].copy())
    outs = sorted(outs, key=lambda a: a.shape[-1])  # simcc_x (幅×2)、simcc_y (高さ×2)
    sx, sy = outs[0][0], outs[1][0]
    kx, ky = sx.argmax(1).astype(np.float32), sy.argmax(1).astype(np.float32)
    vx, vy = sx.max(1), sy.max(1)
    score = np.minimum(vx, vy)
    kx, ky = kx / 2.0, ky / 2.0
    px = kx / iw * sw + cx - sw / 2
    py = ky / ih * sh + cy - sh / 2
    return [[round(float(a), 2), round(float(b), 2), round(float(max(0.0, c)), 3)] for a, b, c in zip(px, py, score)]


def detect(data):
    from PIL import Image, ImageOps
    try:
        img = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert("RGB")
    except Exception as e:  # noqa: BLE001
        raise ValueError(tr("画像を読み込めませんでした: {err}", err=e)) from e
    k = MAX_SIDE / max(img.size)
    if k < 1:
        img = img.resize((max(1, round(img.width * k)), max(1, round(img.height * k))), Image.LANCZOS)
    with _lock:
        boxes = _detect(img)
        boxes.sort(key=lambda t: (t[0][2] - t[0][0]) * (t[0][3] - t[0][1]), reverse=True)
        people = [{"box": [round(v, 1) for v in bb], "score": round(s, 3), "kp": _pose(img, bb)} for bb, s in boxes[:8]]
    return {"w": img.width, "h": img.height, "people": people}

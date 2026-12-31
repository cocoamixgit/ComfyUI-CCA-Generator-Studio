import json
import math
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from fractions import Fraction

import av
import numpy as np
from PIL import Image, ImageChops, ImageColor, ImageDraw, ImageFilter, ImageFont

import folder_paths

from .adjust import adj_at, adj_kf_on, adj_on, adjust_image, sel_mask, sel_on
from .i18n import tr
from .imgedit import EDIT_SUFFIX, parse_value
from .prefix import prefix_folder
from .voicefx import shift_voice

AUDIO_RATE = 48000
MAX_SIDE = 4096
VIDEO_EXTS = (".mp4", ".webm", ".mov", ".mkv", ".m4v", ".avi", ".gif")
IMAGE_EXTS = (".png", ".jpg", ".jpeg", ".webp", ".bmp")
AUDIO_EXTS = (".mp3", ".wav", ".m4a", ".aac", ".ogg", ".flac", ".opus")

FONT_CANDIDATES = [
    r"C:\Windows\Fonts\meiryob.ttc", r"C:\Windows\Fonts\meiryo.ttc", r"C:\Windows\Fonts\YuGothB.ttc",
    r"C:\Windows\Fonts\YuGothM.ttc", r"C:\Windows\Fonts\BIZ-UDGothicB.ttc", r"C:\Windows\Fonts\msgothic.ttc",
    "/System/Library/Fonts/ヒラギノ角ゴシック W6.ttc", "/System/Library/Fonts/ヒラギノ角ゴシック W4.ttc",
    "/System/Library/Fonts/Hiragino Sans GB.ttc", "/Library/Fonts/Arial Unicode.ttf",
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc", "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/noto-cjk/NotoSansCJK-Regular.ttc", "/usr/share/fonts/google-noto-cjk/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/opentype/ipafont-gothic/ipag.ttf", "/usr/share/fonts/truetype/fonts-japanese-gothic.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
]


def user_font_dir():
    try:
        base = folder_paths.get_user_directory()
    except Exception:  # noqa: BLE001
        base = os.path.join(getattr(folder_paths, "base_path", os.getcwd()), "user")
    from . import debugmode
    return os.path.join(debugmode.user_dir(base), "fonts")


def find_font():
    d = user_font_dir()
    if os.path.isdir(d):
        for f in sorted(os.listdir(d)):
            if f.lower().endswith(FONT_EXTS) and os.path.isfile(os.path.join(d, f)):
                return os.path.join(d, f)
    for p in FONT_CANDIDATES:
        if os.path.isfile(p):
            return p
    g = os.path.join(d, GOOGLE_DIR)
    if os.path.isdir(g):
        for f in sorted(os.listdir(g)):
            p = os.path.join(g, f)
            if f.lower().endswith(FONT_EXTS) and os.path.isfile(p):
                try:
                    if _has_ja(ImageFont.truetype(p, 24)):
                        return p
                except Exception:  # noqa: BLE001
                    pass
    return None


FONT_EXTS = (".ttf", ".ttc", ".otf")
GOOGLE_DIR = "google"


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


def _font_files():
    out = []
    for src, d in [("user", user_font_dir())] + [("system", x) for x in system_font_dirs()]:
        if not os.path.isdir(d):
            continue
        for root, _, files in os.walk(d):
            for f in files:
                if f.lower().endswith(FONT_EXTS):
                    p = os.path.join(root, f)
                    try:
                        out.append((src, p, os.path.getmtime(p)))
                    except OSError:
                        pass
    return out


def _glyph(font, ch):
    im = Image.new("L", (56, 56))
    ImageDraw.Draw(im).text((4, 4), ch, font=font, fill=255)
    return im.tobytes()


def _has_ja(font):
    try:
        a = _glyph(font, "あ")
        return any(a) and a != _glyph(font, "\U0010FFFD")
    except Exception:  # noqa: BLE001
        return False


_WEIGHTS = [("thin", 100), ("hairline", 100), ("extralight", 200), ("ultralight", 200), ("light", 300), ("medium", 500),
            ("semibold", 600), ("demibold", 600), ("extrabold", 800), ("ultrabold", 800), ("heavy", 900), ("black", 900), ("bold", 700)]


def _weight(style):
    s = re.sub(r"[\s_-]", "", str(style or "").lower())
    for k, w in _WEIGHTS:
        if k in s:
            return w
    return 400


_fonts = {"sig": None, "list": []}


def font_list(refresh=False):
    files = _font_files()
    sig = tuple((p, m) for _, p, m in files)
    if not refresh and _fonts["sig"] == sig:
        return _fonts["list"]
    gdir = os.path.join(user_font_dir(), GOOGLE_DIR)
    out = []
    for src, p, _ in files:
        n = 16 if p.lower().endswith(".ttc") else 1
        for idx in range(n):
            try:
                f = ImageFont.truetype(p, 24, index=idx)
                fam, style = f.getname()
            except Exception:  # noqa: BLE001
                break
            source = "google" if src == "user" and os.path.commonpath([os.path.abspath(p), os.path.abspath(gdir)]) == os.path.abspath(gdir) else src
            out.append({"key": f"{p}#{idx}" if idx else p, "family": fam or os.path.splitext(os.path.basename(p))[0],
                        "style": style or "Regular", "weight": _weight(style), "italic": bool(re.search(r"italic|oblique", str(style), re.I)),
                        "file": os.path.basename(p), "source": source, "ja": _has_ja(f)})
    order = {"user": 0, "google": 1, "system": 2}
    out.sort(key=lambda x: (order[x["source"]], not x["ja"], x["family"].lower(), x["weight"], x["style"]))
    _fonts["sig"], _fonts["list"] = sig, out
    return out


def font_entry(key):
    if not key:
        return None
    return next((f for f in font_list() if f["key"] == key), None)


def font_path_index(key):
    p, _, i = str(key).partition("#")
    return p, int(i or 0)


def load_font(key, px, default_path):
    if key and font_entry(key):
        p, idx = font_path_index(key)
        try:
            return ImageFont.truetype(p, px, index=idx)
        except Exception:  # noqa: BLE001
            pass
    try:
        return ImageFont.truetype(default_path, px) if default_path else ImageFont.load_default(px)
    except Exception:  # noqa: BLE001
        return ImageFont.load_default()


GF_UA = "Wget/1.21"
GF_META = "https://fonts.google.com/metadata/fonts"
GF_FALLBACK = ["Noto Sans JP", "Noto Serif JP", "M PLUS Rounded 1c", "M PLUS 1p", "Zen Maru Gothic", "Zen Kaku Gothic New",
               "Kosugi Maru", "Sawarabi Gothic", "Sawarabi Mincho", "Shippori Mincho", "BIZ UDPGothic", "BIZ UDPMincho",
               "Kiwi Maru", "Klee One", "Dela Gothic One", "RocknRoll One", "Reggae One", "Rampart One", "Train One",
               "Mochiy Pop One", "Hachi Maru Pop", "Yusei Magic", "Yomogi", "DotGothic16", "Potta One", "Stick",
               "Kaisei Decol", "Yuji Syuku", "Zen Kurenaido", "Roboto", "Montserrat", "Oswald", "Bebas Neue", "Anton",
               "Lobster", "Pacifico", "Playfair Display", "Permanent Marker", "Bangers"]


def _http(url, timeout=30):
    req = urllib.request.Request(url, headers={"User-Agent": GF_UA})
    with urllib.request.urlopen(req, timeout=timeout) as r:  # noqa: S310
        return r.read()


def _meta_cache_path():
    return os.path.join(os.path.dirname(user_font_dir()), "google_fonts.json")


def google_font_families(refresh=False):
    cp = _meta_cache_path()
    data = None
    if not refresh and os.path.isfile(cp) and time.time() - os.path.getmtime(cp) < 7 * 86400:
        try:
            data = json.load(open(cp, encoding="utf-8"))
        except Exception:  # noqa: BLE001
            data = None
    if data is None:
        try:
            raw = _http(GF_META).decode("utf-8")
            meta = json.loads(raw[raw.index("{"):])
            data = []
            for f in meta.get("familyMetadataList", []):
                ws = sorted({int(re.match(r"\d+", k).group()) for k in (f.get("fonts") or {}) if re.match(r"\d+$", k)})
                data.append({"family": f["family"], "category": f.get("category") or "", "ja": "japanese" in (f.get("subsets") or []),
                             "weights": ws or [400], "popularity": f.get("popularity") or 99999})
            os.makedirs(os.path.dirname(cp), exist_ok=True)
            with open(cp, "w", encoding="utf-8") as fh:
                json.dump(data, fh, ensure_ascii=False)
        except Exception:  # noqa: BLE001
            jp = set(GF_FALLBACK[:29])
            return {"ok": False, "families": [{"family": f, "category": "", "ja": f in jp, "weights": [400, 700], "popularity": i}
                                              for i, f in enumerate(GF_FALLBACK)]}
    data.sort(key=lambda f: (not f["ja"], f["popularity"]))
    return {"ok": True, "families": data}


def _safe_name(s):
    return re.sub(r"[^A-Za-z0-9_-]+", "", str(s).replace(" ", "")) or "font"


def google_font_download(family, weights=(400, 700)):
    fam = str(family or "").strip()
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9 \-]{0,63}", fam):
        raise ValueError(tr("フォントの名前が正しくありません: {name}", name=fam))
    q = urllib.parse.quote_plus(fam)
    found = {}
    for w in sorted({int(x) for x in weights}):
        try:
            css = _http(f"https://fonts.googleapis.com/css2?family={q}:wght@{w}").decode("utf-8")
        except urllib.error.HTTPError:
            continue
        for m in re.finditer(r"font-weight:\s*(\d+);.*?src:\s*url\((https://fonts\.gstatic\.com/[^)]+)\)", css, re.S):
            found.setdefault(int(m.group(1)), m.group(2))
    if not found:
        try:
            css = _http(f"https://fonts.googleapis.com/css2?family={q}").decode("utf-8")
        except urllib.error.HTTPError as e:
            raise ValueError(tr("Google Fonts に「{name}」が見つかりません", name=fam)) from e
        except OSError as e:
            raise ValueError(tr("Google Fonts につながりません: {error}", error=e)) from e
        for m in re.finditer(r"font-weight:\s*(\d+);.*?src:\s*url\((https://fonts\.gstatic\.com/[^)]+)\)", css, re.S):
            found.setdefault(int(m.group(1)), m.group(2))
    if not found:
        raise ValueError(tr("Google Fonts に「{name}」が見つかりません", name=fam))
    d = os.path.join(user_font_dir(), GOOGLE_DIR)
    os.makedirs(d, exist_ok=True)
    saved = []
    for w, url in sorted(found.items()):
        ext = os.path.splitext(urllib.parse.urlparse(url).path)[1].lower()
        if ext not in FONT_EXTS:
            ext = ".ttf"
        path = os.path.join(d, f"{_safe_name(fam)}-{w}{ext}")
        data = _http(url, timeout=120)
        tmp = path + ".part"
        with open(tmp, "wb") as fh:
            fh.write(data)
        os.replace(tmp, path)
        saved.append(path)
    lst = font_list(refresh=True)
    return [f for f in lst if font_path_index(f["key"])[0] in saved]


def full_path(value):
    v = str(value or "").strip()
    if v.endswith(f" [{WM_TAG}]"):
        return _watermark_path(v[: -len(WM_TAG) - 3])
    typ, sub, name = parse_value(value)
    if typ == "input" and sub == WATERMARK_DIR and not os.path.isfile(os.path.join(folder_paths.get_input_directory(), sub, name)):
        return _watermark_path(name)
    base = folder_paths.get_directory_by_type(typ)
    if not base or not name:
        raise ValueError(tr("ファイルが見つかりません: {name}", name=value))
    path = os.path.abspath(os.path.join(base, sub, name))
    if os.path.commonpath([path, os.path.abspath(base)]) != os.path.abspath(base) or not os.path.isfile(path):
        raise ValueError(tr("ファイルが見つかりません: {name}", name=value))
    return path


def probe(value):
    path = full_path(value)
    with av.open(path) as c:
        vs = next((s for s in c.streams.video), None)
        has_audio = any(True for _ in c.streams.audio)
        if vs is None:
            if not has_audio:
                raise ValueError(tr("動画ではありません: {name}", name=value))
            dur = c.duration / av.time_base if c.duration else 0.0
            if not dur:
                a = c.streams.audio[0]
                n = 0
                for f in c.decode(a):
                    n += f.samples
                dur = n / float(a.rate or AUDIO_RATE)
            return {"duration": round(float(dur), 4), "fps": 0, "width": 0, "height": 0, "audio": True, "video": False, "alpha": False}
        fps = float(vs.average_rate or vs.guessed_rate or 24)
        dur = None
        if vs.duration is not None and vs.time_base:
            dur = float(vs.duration * vs.time_base)
        if not dur and c.duration:
            dur = c.duration / av.time_base
        if not dur:
            n = 0
            for _ in c.decode(vs):
                n += 1
            dur = n / fps
        pf = vs.codec_context.pix_fmt or ""
        alpha = _has_alpha_tag(vs) or bool(re.search(r"^(yuva|rgba|argb|bgra|abgr|gbrap|ya)", pf))
        return {"duration": round(float(dur), 4), "fps": round(fps, 4), "width": vs.codec_context.width,
                "height": vs.codec_context.height, "audio": has_audio, "video": True, "alpha": alpha}


def media_list(limit=1000):
    out = {"videos": [], "images": [], "audios": []}
    seen = set()

    def walk(typ, exts, key, cap):
        base = folder_paths.get_directory_by_type(typ)
        if not base or not os.path.isdir(base):
            return
        items = []
        try:
            from . import media_dirs as _md
            deep = _md.options()["recursive"]
        except Exception:  # noqa: BLE001
            deep = False
        for root, dirs, files in os.walk(base):
            if not deep:
                dirs[:] = []
            for f in files:
                if f.lower().endswith(exts):
                    p = os.path.join(root, f)
                    rel = os.path.relpath(p, base).replace("\\", "/")
                    try:
                        items.append((os.path.getmtime(p), f"{rel} [{typ}]"))
                    except OSError:
                        pass
        for _, v in sorted(items, reverse=True)[:cap]:
            if v not in seen:
                seen.add(v)
                out[key].append(v)

    try:
        from . import media_dirs
        shows = media_dirs.shows
    except Exception:  # noqa: BLE001
        def shows(kind, which):
            return True
    if shows("videos", "output"):
        walk("output", VIDEO_EXTS, "videos", limit)
    if shows("videos", "input"):
        walk("input", VIDEO_EXTS, "videos", limit)
    if shows("images", "output"):
        walk("output", IMAGE_EXTS, "images", limit)
    walk("input", AUDIO_EXTS, "audios", limit)
    walk("output", AUDIO_EXTS, "audios", limit)
    try:
        from . import media_dirs
        for key in ("videos", "images"):
            for v in media_dirs.list_files(key, " [input]"):
                if v not in seen:
                    seen.add(v)
                    out[key].append(v)
    except Exception:  # noqa: BLE001
        pass
    return out


def target_for(value, ext=".mp4", prefix=None):
    typ, sub, name = parse_value(value)
    if prefix is not None:
        sub = prefix_folder(prefix)
    elif typ == "input":
        sub = ""
    typ = "output"
    base = folder_paths.get_directory_by_type(typ) or folder_paths.get_output_directory()
    folder = os.path.abspath(os.path.join(base, sub))
    if os.path.commonpath([folder, os.path.abspath(base)]) != os.path.abspath(base):
        raise ValueError(tr("保存先のフォルダが不正です"))
    stem = os.path.splitext(os.path.basename(name or ""))[0] or "video"
    stem = re.sub(r"[\\/:*?\"<>|]", "_", EDIT_SUFFIX.sub("", stem)) or "video"
    os.makedirs(folder, exist_ok=True)
    fname = f"{stem}_edit{ext}"
    n = 1
    while os.path.exists(os.path.join(folder, fname)):
        fname = f"{stem}_edit_{n}{ext}"
        n += 1
    return folder, fname, typ, sub


class FrameReader:

    def __init__(self, path, start=0.0, alpha=False):
        self.c = av.open(path)
        self.vs = self.c.streams.video[0]
        self.vs.thread_type = "AUTO"
        self.fmt = "rgba" if alpha else "rgb24"
        self.tb = float(self.vs.time_base or 1 / 1000)
        self.origin = max(0.0, (self.c.start_time or 0) / av.time_base)
        self.dec = None
        name = self.vs.codec_context.name
        if alpha and name in ("vp9", "vp8") and _has_alpha_tag(self.vs):
            try:
                self.dec = av.codec.CodecContext.create("libvpx-vp9" if name == "vp9" else "libvpx", "r")
            except Exception:  # noqa: BLE001
                self.dec = None
        if start > 0.05:
            try:
                self.c.seek(int((max(0.0, start - 0.5) + self.origin) / self.tb), stream=self.vs, any_frame=False, backward=True)
            except Exception:  # noqa: BLE001
                pass
        self.it = self._frames()
        self.cur = None
        self.nxt = None
        self.done = False

    def _frames(self):
        if self.dec is None:
            yield from self.c.decode(self.vs)
            return
        for pkt in self.c.demux(self.vs):
            if pkt.size == 0 and pkt.pts is None:
                continue
            for f in self.dec.decode(pkt):
                if f.pts is None:
                    f.pts = pkt.pts
                yield f
        for f in self.dec.decode(None):
            yield f

    def _pull(self):
        if self.done:
            return None
        try:
            f = next(self.it)
        except (StopIteration, av.error.EOFError):
            self.done = True
            return None
        if self.dec is not None:
            t = f.pts * self.tb if f.pts is not None else (self.cur[0] + 1 / 24 if self.cur else 0.0)
        else:
            t = float(f.time) if f.time is not None else (self.cur[0] + 1 / 24 if self.cur else 0.0)
        return (t - self.origin, f.to_ndarray(format=self.fmt))

    def at(self, t):
        if self.nxt is None and not self.done:
            self.nxt = self._pull()
        while self.nxt is not None and self.nxt[0] <= t + 1e-4:
            self.cur = self.nxt
            self.nxt = self._pull()
        if self.cur is None:
            self.cur = self.nxt
        return None if self.cur is None else self.cur[1]

    def close(self):
        try:
            self.c.close()
        except Exception:  # noqa: BLE001
            pass


def _has_alpha_tag(vs):
    md = {str(k).lower(): str(v) for k, v in (vs.metadata or {}).items()}
    return md.get("alpha_mode") == "1"


def video_has_alpha(path):
    try:
        with av.open(path) as c:
            vs = c.streams.video[0]
            pf = vs.codec_context.pix_fmt or ""
            return _has_alpha_tag(vs) or bool(re.search(r"^(yuva|rgba|argb|bgra|abgr|gbrap|ya)", pf))
    except Exception:  # noqa: BLE001
        return False


def _decode_audio(path, upto=None, layout="stereo", rate=None):
    """頭から順に読む(途中への seek は mp3 などで位置がずれるので使わない)。0 秒はブラウザーの再生位置と同じ。"""
    rate = rate or AUDIO_RATE
    ch = 2 if layout == "stereo" else 1
    empty = np.zeros((ch, 0), dtype=np.float32)
    try:
        c = av.open(path)
    except Exception:  # noqa: BLE001
        return empty
    try:
        if not c.streams.audio:
            return empty
        a = c.streams.audio[0]
        origin = max(0.0, (c.start_time or 0) / av.time_base)
        rs = av.AudioResampler(format="fltp", layout=layout, rate=rate)
        chunks, size, lead = [], 0, None
        for f in c.decode(a):
            if lead is None:
                lead = int(round(((float(f.time) if f.time is not None else origin) - origin) * rate))
            # 音が途切れている所は無音で埋める(詰めると、後ろの位置がずれる)
            if f.time is not None:
                gap = int(round((float(f.time) - origin) * rate)) - lead - size
                if gap > rate // 20:
                    chunks.append(np.zeros((ch, gap), dtype=np.float32))
                    size += gap
            for g in rs.resample(f):
                chunks.append(g.to_ndarray())
                size += chunks[-1].shape[1]
            if upto is not None and lead + size >= upto * rate:
                break
        for g in rs.resample(None):
            chunks.append(g.to_ndarray())
        if not chunks:
            return empty
        data = np.concatenate(chunks, axis=1).astype(np.float32)
        if lead > 0:
            return np.concatenate([np.zeros((data.shape[0], lead), dtype=np.float32), data], axis=1)
        return data[:, -lead:]
    finally:
        c.close()


def read_audio(path, start, dur, volume=1.0, data=None):
    n = max(0, int(round(dur * AUDIO_RATE)))
    out = np.zeros((2, n), dtype=np.float32)
    if n == 0:
        return out
    if data is None:
        data = _decode_audio(path, start + dur + 0.2)
    off = max(0, int(round(start * AUDIO_RATE)))
    seg = data[:2, off:off + n]
    out[:, :seg.shape[1]] = seg * float(volume)
    return out


PEAK_RATE = 200
_peaks_cache = {}


def audio_peaks(value):
    path = full_path(value)
    st = os.stat(path)
    key = (path, st.st_size, int(st.st_mtime))
    if key in _peaks_cache:
        return _peaks_cache[key]
    rate = 16000
    bin_n = rate // PEAK_RATE
    buf = np.abs(_decode_audio(path, None, "stereo", rate)).max(axis=0)  # 左右の大きい方(混ぜると打ち消し合って 0 になることがある)
    k = buf.size // bin_n
    blk = buf[:k * bin_n].reshape(k, bin_n)
    peak = np.abs(blk).max(axis=1).tolist()
    rms = np.sqrt((blk * blk).mean(axis=1)).tolist()
    rest = buf[k * bin_n:]
    if rest.size:
        peak.append(float(np.abs(rest).max()))
        rms.append(float(np.sqrt((rest * rest).mean())))
    res = {"rate": PEAK_RATE, "dur": round(len(peak) / PEAK_RATE, 3),
           "peak": [round(min(1.0, x), 3) for x in peak], "rms": [round(min(1.0, x), 3) for x in rms]}
    if len(_peaks_cache) > 64:
        _peaks_cache.clear()
    _peaks_cache[key] = res
    return res


def _run_filters(arr, filters):
    g = av.filter.Graph()
    src = g.add_abuffer(format="fltp", sample_rate=AUDIO_RATE, layout="stereo", time_base=Fraction(1, AUDIO_RATE))
    last = src
    for name, args in filters:
        node = g.add(name, args)
        last.link_to(node)
        last = node
    fmt = g.add("aformat", f"sample_fmts=fltp:sample_rates={AUDIO_RATE}:channel_layouts=stereo")
    last.link_to(fmt)
    sink = g.add("abuffersink")
    fmt.link_to(sink)
    g.configure()
    chunks = []

    def drain():
        while True:
            try:
                chunks.append(g.pull().to_ndarray())
            except (av.error.BlockingIOError, av.error.EOFError):
                break
    for i in range(0, arr.shape[1], 4096):
        fr = av.AudioFrame.from_ndarray(np.ascontiguousarray(arr[:, i:i + 4096]), format="fltp", layout="stereo")
        fr.sample_rate, fr.pts, fr.time_base = AUDIO_RATE, i, Fraction(1, AUDIO_RATE)
        g.push(fr)
        drain()
    g.push(None)
    drain()
    return np.concatenate(chunks, axis=1)[:2].astype(np.float32) if chunks else np.zeros((2, 0), np.float32)


# 音の効果。プレビュー(web/cca_videoedit.js の auFx)と同じ計算にする。web/cca_voice.js の renderFx も同じ(片方を直したら、もう片方も直す)
_FX_EQ = (31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000)
_reverb_ir = None


def fx_on(fx):
    return bool(fx) and any(fx.get(k) for k in ("reverb", "echo", "bass", "treble", "tone", "pitch", "formant") + tuple(f"eq{i}" for i in range(10)))


def fx_tail(fx):
    # 効果で後ろに残る音の長さ(秒)
    if not fx_on(fx):
        return 0.0
    return max(0.05, 2.2 if _f(fx.get("reverb"), 0) > 0 else 0.0, 3.5 if _f(fx.get("echo"), 0) > 0 else 0.0)


def _biquad(kind, f0, gain=0.0, q=1.0):
    # Web Audio の BiquadFilterNode と同じ係数
    w = 2 * math.pi * min(f0, AUDIO_RATE / 2) / AUDIO_RATE
    cs, sn = math.cos(w), math.sin(w)
    amp = 10 ** (gain / 40)
    if kind in ("lowpass", "highpass"):
        al = sn / (2 * 10 ** (q / 20))
        k = 1 - cs if kind == "lowpass" else 1 + cs
        b = (k / 2, k if kind == "lowpass" else -k, k / 2)
        a = (1 + al, -2 * cs, 1 - al)
    elif kind == "peaking":
        al = sn / (2 * q)
        b = (1 + al * amp, -2 * cs, 1 - al * amp)
        a = (1 + al / amp, -2 * cs, 1 - al / amp)
    else:
        d = -1 if kind == "highshelf" else 1
        r = 2 * math.sqrt(amp) * sn / 2 * math.sqrt(2)
        p, m = amp + 1, amp - 1
        b = (amp * (p - d * m * cs + r), d * 2 * amp * (m - d * p * cs), amp * (p - d * m * cs - r))
        a = (p + d * m * cs + r, -d * 2 * (m + d * p * cs), p + d * m * cs - r)
    args = ":".join(f"{n}={v:.15f}" for n, v in zip(("b0", "b1", "b2", "a0", "a1", "a2"), b + a))
    return ("biquad", args + ":precision=f64")


def reverb_ir():
    # web/cca_voice.js の reverbIr と同じ波形
    global _reverb_ir
    if _reverb_ir is None:
        n = round(AUDIO_RATE * 2.2)
        s, vals = 1, np.empty(2 * n, np.float64)
        for i in range(2 * n):
            s = (s * 1664525 + 1013904223) & 0xffffffff
            vals[i] = s / 4294967296 * 2 - 1
        ir = (vals.reshape(2, n) * (1 - np.arange(n) / n) ** 3).astype(np.float32).astype(np.float64)
        k = 0.00125 / max(0.000125, math.sqrt(float((ir * ir).sum()) / (2 * n))) * 44100 / AUDIO_RATE
        _reverb_ir = ir * k
    return _reverb_ir


def _convolve(x, h):
    size = 1 << (x.size + h.size - 1).bit_length()
    return np.fft.irfft(np.fft.rfft(x, size) * np.fft.rfft(h, size), size)[:x.size]


def _robot(arr):
    size, hop = 512, 128
    win = 0.5 - 0.5 * np.cos(2 * np.pi * np.arange(size) / size)
    n = arr.shape[1]
    out = np.zeros_like(arr)
    for c in range(arr.shape[0]):
        x = np.concatenate([np.zeros(size - hop), arr[c], np.zeros(size)])
        y = np.zeros(x.size)
        for p in range(0, n + size - hop, hop):
            mag = np.abs(np.fft.fft(x[p:p + size] * win))
            y[p:p + size] += np.fft.fft(mag).real / size * win / 1.5
        out[c] = y[size - hop:size - hop + n]
    return out


def audio_fx(arr, fx, gain=None):
    # gain は効果の前にかける音量。戻り値は元の長さ + fx_tail(fx) 秒
    if not fx or arr.shape[1] == 0:
        return arr if gain is None else arr * gain[None, :]
    pitch, formant = max(-24.0, min(24.0, _f(fx.get("pitch"), 0))), max(-12.0, min(12.0, _f(fx.get("formant"), 0)))
    if abs(pitch) >= 0.01 or abs(formant) >= 0.01:
        arr = shift_voice(arr, AUDIO_RATE, pitch, formant, fx.get("vkeep") is not False)
    if gain is not None:
        arr = arr * gain[None, :]
    if not fx_on(fx):
        return arr.astype(np.float32)
    tone = fx.get("tone") or ""
    if tone == "robot":
        arr = _robot(arr)
    tail = int(round(fx_tail(fx) * AUDIO_RATE))
    arr = np.concatenate([arr, np.zeros((2, tail))], axis=1).astype(np.float32)
    n = arr.shape[1]
    flt = []
    for i, hz in enumerate(_FX_EQ):
        g = max(-12.0, min(12.0, _f(fx.get(f"eq{i}"), 0)))
        if g:
            flt.append(_biquad("lowshelf" if i == 0 else "highshelf" if i == 9 else "peaking", hz, g, 1.1))
    if _f(fx.get("bass"), 0):
        flt.append(_biquad("lowshelf", 200, _f(fx.get("bass"), 0)))
    if _f(fx.get("treble"), 0):
        flt.append(_biquad("highshelf", 3000, _f(fx.get("treble"), 0)))
    flt.append(_biquad("highpass", 400 if tone == "phone" else 250 if tone == "radio" else 10))
    flt.append(_biquad("lowpass", 3200 if tone == "phone" else 5000 if tone == "radio" else 700 if tone == "muffle" else 22000))
    base = _run_filters(arr, flt)[:, :n].astype(np.float64)
    if base.shape[1] < n:
        base = np.concatenate([base, np.zeros((2, n - base.shape[1]))], axis=1)
    out = base.copy()
    echo = max(0.0, _f(fx.get("echo"), 0)) / 100
    if echo > 0:
        step = int(round(0.35 * AUDIO_RATE))
        late = np.zeros_like(base)
        for p in range(step, n, step):
            m = min(step, n - p)
            late[:, p:p + m] = base[:, p - step:p - step + m]
            # 繰り返しの分は、ブラウザ(Web Audio)と同じく 128 サンプル余分に遅れる
            q = max(p, step + 128)
            if p + m > q:
                late[:, q:p + m] += echo * 0.45 * late[:, q - step - 128:p + m - step - 128]
        out += echo * 0.6 * late
    rev = max(0.0, _f(fx.get("reverb"), 0)) / 100
    if rev > 0:
        ir = reverb_ir()
        for c in range(2):
            out[c] += rev * 0.8 * _convolve(base[c], ir[c])
    return out.astype(np.float32)


def write_audio(path, fmt, mix, kbps=192):
    c = av.open(path, "w")
    try:
        if fmt == "mp3":
            stv = c.add_stream("libmp3lame" if "libmp3lame" in av.codecs_available else "mp3", rate=AUDIO_RATE)
            stv.bit_rate = int(kbps) * 1000
            sfmt = "fltp"
        else:
            stv = c.add_stream("pcm_s16le", rate=AUDIO_RATE)
            sfmt = "s16"
        stv.layout = "stereo"
        step = stv.codec_context.frame_size or 1152
        data = np.clip(mix, -1.0, 1.0).astype(np.float32)
        for i in range(0, data.shape[1], step):
            chunk = data[:, i:i + step]
            if sfmt == "s16":
                fr = av.AudioFrame.from_ndarray(np.ascontiguousarray((chunk.T * 32767).astype(np.int16).reshape(1, -1)), format="s16", layout="stereo")
            else:
                fr = av.AudioFrame.from_ndarray(np.ascontiguousarray(chunk), format="fltp", layout="stereo")
            fr.sample_rate, fr.pts, fr.time_base = AUDIO_RATE, i, Fraction(1, AUDIO_RATE)
            for pk in stv.encode(fr):
                c.mux(pk)
        for pk in stv.encode(None):
            c.mux(pk)
    finally:
        c.close()


def stretch_audio(arr, speed, keep_pitch=True):
    speed = float(speed)
    if abs(speed - 1.0) < 1e-3 or arr.shape[1] == 0:
        return arr
    n_out = max(1, int(round(arr.shape[1] / speed)))
    if not keep_pitch:
        xs = np.linspace(0, arr.shape[1] - 1, n_out)
        return np.stack([np.interp(xs, np.arange(arr.shape[1]), ch) for ch in arr]).astype(np.float32)
    factors, s = [], speed
    while s > 2.0:
        factors.append(2.0)
        s /= 2.0
    while s < 0.5:
        factors.append(0.5)
        s /= 0.5
    factors.append(s)
    g = av.filter.Graph()
    src = g.add_abuffer(format="fltp", sample_rate=AUDIO_RATE, layout="stereo", time_base=Fraction(1, AUDIO_RATE))
    last = src
    for f in factors:
        node = g.add("atempo", f"{f:.6f}")
        last.link_to(node)
        last = node
    fmt = g.add("aformat", "sample_fmts=fltp:channel_layouts=stereo")
    last.link_to(fmt)
    sink = g.add("abuffersink")
    fmt.link_to(sink)
    g.configure()
    chunks = []
    step = 4096
    for i in range(0, arr.shape[1], step):
        fr = av.AudioFrame.from_ndarray(np.ascontiguousarray(arr[:, i:i + step]), format="fltp", layout="stereo")
        fr.sample_rate, fr.pts, fr.time_base = AUDIO_RATE, i, Fraction(1, AUDIO_RATE)
        g.push(fr)
        while True:
            try:
                chunks.append(g.pull().to_ndarray())
            except (av.error.BlockingIOError, av.error.EOFError):
                break
    g.push(None)
    while True:
        try:
            chunks.append(g.pull().to_ndarray())
        except (av.error.BlockingIOError, av.error.EOFError):
            break
    out = np.concatenate(chunks, axis=1) if chunks else np.zeros((2, 0), np.float32)
    if out.shape[1] < n_out:
        out = np.concatenate([out, np.zeros((2, n_out - out.shape[1]), np.float32)], axis=1)
    return out[:2, :n_out].astype(np.float32)


DEFAULTS = {"x": 0.5, "y": 0.5, "s": 1.0, "w": 0.3, "h": 0.3, "size": 0.08, "rot": 0.0, "opacity": 1.0}
ANIM_KEYS = {"clip": ("x", "y", "s", "rot", "opacity"), "text": ("x", "y", "size", "rot", "opacity"),
             "media": ("x", "y", "w", "h", "rot", "opacity")}
MOTION_IN = ("pop", "boing", "drop", "bungee", "rise", "tumble", "drift", "stagger", "flicker", "typing", "swing")
TRANSITIONS = ("fade", "dip_black", "dip_white", "wipe_h", "wipe_v", "slide_h", "slide_v", "split_h", "split_v",
               "iris_circle", "iris_box", "iris_diamond", "clock", "zoom", "spin") + MOTION_IN + ("blur",)
BLUR_TRANS = 0.04
BLUR_LOOP = 0.03
PER_CHAR = ("fade", "zoom", "spin", "pop", "boing", "drop", "bungee", "rise", "tumble", "drift", "stagger", "flicker", "swing",
            "slide_h", "slide_v", "blur", "wipe_h", "wipe_v", "split_h", "split_v", "iris_circle", "iris_box", "iris_diamond", "clock")
CLIP_TYPES = ("wipe_h", "wipe_v", "split_h", "split_v", "iris_circle", "iris_box", "iris_diamond", "clock")


def pc_on(tr, key):
    return key == "text" and isinstance(tr, dict) and bool(tr.get("perChar")) and tr.get("type") in PER_CHAR


def fx_list(a, types):
    """1 つ目の効果と、more に並べた 2 つ目からの効果"""
    if not isinstance(a, dict):
        return []
    more = a.get("more") if isinstance(a.get("more"), list) else []
    return [x for x in [a, *more] if isinstance(x, dict) and x.get("type") in types]


def char_loops(o):
    return [x for x in fx_list(o.get("loop"), LOOPS) if x.get("perChar")] if o.get("kind") == "text" else []


def pc_loop(o):
    return bool(char_loops(o))


MOTION_DIR = {"drop": "top", "bungee": "top", "rise": "bottom", "tumble": "left", "drift": "left", "stagger": "left"}
DIR_VEC = {"top": (0, -1), "bottom": (0, 1), "left": (-1, 0), "right": (1, 0)}
LOOPS = ("sway", "pendulum", "hop", "float", "shake", "jiggle", "spin", "wave", "beat", "pulse", "breathe", "blink", "flicker", "breeze", "focus")
LOOP_PIN = {"sway": "b", "pendulum": "t", "breeze": "b"}
PIN_VEC = {"c": (0.0, 0.0), "t": (0.0, -0.5), "b": (0.0, 0.5), "l": (-0.5, 0.0), "r": (0.5, 0.0)}


def _f(v, d):
    try:
        return float(v)
    except (TypeError, ValueError):
        return d


def ease(p, mode="smooth"):
    p = min(1.0, max(0.0, p))
    return p if mode == "linear" else p * p if mode == "in" else 1 - (1 - p) ** 2 if mode == "out" else p * p * (3 - 2 * p)


# 変化の方法: smooth = なめらか、linear = 等倍、in = 次第に早く、out = 次第に遅く
EASES = ("smooth", "linear", "in", "out")


def out_back(q):
    return 1 + 2.70158 * (q - 1) ** 3 + 1.70158 * (q - 1) ** 2


def out_elastic(q):
    if q <= 0:
        return 0.0
    if q >= 1:
        return 1.0
    return 2 ** (-10 * q) * math.sin((10 * q - 0.75) * (2 * math.pi / 3)) + 1


def out_bounce(q):
    n1, d1 = 7.5625, 2.75
    if q < 1 / d1:
        return n1 * q * q
    if q < 2 / d1:
        q -= 1.5 / d1
        return n1 * q * q + 0.75
    if q < 2.5 / d1:
        q -= 2.25 / d1
        return n1 * q * q + 0.9375
    q -= 2.625 / d1
    return n1 * q * q + 0.984375


def hash01(n):
    n = int(n)
    return ((n * 1103515245 + 12345) & 0x7FFFFFFF) / 2147483647.0


def anim_state(item, keys, t_local):
    st = {k: _f(item.get(k), DEFAULTS[k]) for k in keys}
    kf = sorted([k for k in (item.get("kf") or []) if isinstance(k, dict)], key=lambda k: _f(k.get("t"), 0))
    if not kf:
        return st
    mode = item.get("kfEase") or "smooth"
    if t_local <= _f(kf[0].get("t"), 0):
        a = b = kf[0]
        p = 0.0
    elif t_local >= _f(kf[-1].get("t"), 0):
        a = b = kf[-1]
        p = 0.0
    else:
        i = max(j for j in range(len(kf)) if _f(kf[j].get("t"), 0) <= t_local)
        a, b = kf[i], kf[i + 1]
        t0, t1 = _f(a.get("t"), 0), _f(b.get("t"), 0)
        p = ease((t_local - t0) / max(1e-6, t1 - t0), mode)
    for k in keys:
        va, vb = _f(a.get(k), st[k]), _f(b.get(k), st[k])
        st[k] = va + (vb - va) * p
    return st


# 強さの設定: 名前 → (初めの値, 最小, 最大)。web/cca_vmotion.js の TP・LP と同じ
_G = {"sz": (1, 0, 5), "ang": (0, -3600, 3600), "op0": (1, 0, 1), "dst": (1, 0, 5), "bnc": (1, 0, 3), "cnt": (14, 1, 60), "dens": (1, 0, 1), "rv": (0, 0, 1), "bl": (1, 0, 5)}
_T0 = {"fade": {"op0": 0}, "zoom": {"sz": 0}, "spin": {"ang": 360, "sz": 0}, "pop": {"sz": 0, "op0": 0}, "boing": {"sz": 0, "op0": 0}, "rise": {"op0": 0}, "drift": {"op0": 0},
       "tumble": {"ang": 360}, "stagger": {"ang": 18, "cnt": 2, "op0": 0}, "flicker": {"op0": 0.05}, "swing": {"ang": 28, "op0": 0}}


def _tv(tr, k, pc=False):
    t, (d, lo, hi) = tr.get("type"), _G[k]
    d = _T0.get(t, {}).get(k, d)
    if t in ("zoom", "spin"):
        if k == "sz":
            hi = 10
            d = 3 if tr.get("rev") else d
        if k == "op0" and tr.get("rev"):
            d = 0
    if pc and k == "op0" and t in ("slide_h", "slide_v"):
        d = 0
    if t == "stagger" and k == "ang":
        lo, hi = 0, 180
    if t == "swing" and k == "ang":
        lo, hi = 0, 360
    v = tr.get(k)
    return float(d) if v is None or v == "" else min(hi, max(lo, _f(v, d)))


def _bounced(fn, q, k):
    if k == 1:
        return fn(q)
    b = 1 - (1 - min(1.0, max(0.0, q))) ** 3
    return b + (fn(q) - b) * k


def _trans1(tr, p, pc, seed=0):
    """1 つの効果の、時刻 p(0〜1)での大きさ・傾き・濃さ・残りの距離"""
    t, q = tr.get("type"), ease(p, tr.get("ease"))
    if tr.get("ease") in EASES:
        p = q
    d = tr.get("dir") if tr.get("dir") in DIR_VEC else MOTION_DIR.get(t, "left")
    vx, vy = DIR_VEC[d]
    k = _tv(tr, "bnc")
    g = _bounced(out_back, p, k) if t == "pop" else _bounced(out_elastic, p, k) if t == "boing" else q
    sz, a = _tv(tr, "sz", pc), _tv(tr, "ang", pc)
    sc = 1.0 if sz == 1 else max(0.001, sz + (1 - sz) * g)
    if t == "tumble":
        rot = (-a if (vx < 0 or vy < 0) else a) * (1 - q)
    elif t == "stagger":
        rot = math.sin(p * 2 * math.pi * _tv(tr, "cnt")) * (1 - p) * a
    elif t == "swing":
        rot = a * (1 - _bounced(out_back, p, k)) * (1 if d == "right" else -1)
    else:
        rot = (1 - q) * a * (-1 if t == "spin" and tr.get("flipH") else 1)
    r = min(1.0, p * 3) if t in ("pop", "stagger") else min(1.0, p * 4) if t == "boing" else min(1.0, p * 2) if t == "swing" else min(1.0, p * 2.5) if pc and t in ("slide_h", "slide_v") else q
    o = _tv(tr, "op0", pc)
    if t == "flicker":
        op = 1.0 if p >= 1 or hash01(math.floor(p * _tv(tr, "cnt")) + 1 + seed) < 0.2 + 0.8 * p else o
    else:
        op = 1.0 if o == 1 else o + (1 - o) * r
    e = _bounced(out_bounce, p, k) if t == "drop" else _bounced(out_elastic, p, k) if t == "bungee" else q
    return {"q": q, "sc": sc, "rot": rot, "op": op, "far": (1 - e) * _tv(tr, "dst"), "vx": vx, "vy": vy}


def trans_at(st, it, t_local, length, key="clip"):
    """入る・出るの効果を全部当てる。戻り値: (かぶせる色, 今動いている効果 [(tr, p, which)])"""
    sk = ("s",) if key == "clip" else ("size",) if key == "text" else ("w", "h")
    trs, dip = [], None
    for which, v in (("tin", t_local), ("tout", length - t_local)):
        for tr in fx_list(it.get(which), TRANSITIONS):
            p = min(1.0, max(0.0, v / max(0.01, _f(tr.get("dur"), 0.5) or 0.5)))
            if p >= 1.0:
                continue
            if which == "tout" and tr.get("ease") in ("in", "out"):  # 出るときは時刻と逆に計算するので、早く・遅くを入れ替える
                tr = {**tr, "ease": "out" if tr["ease"] == "in" else "in"}
            trs.append((tr, p, which))
            t, pc = tr["type"], pc_on(tr, key)
            x = _trans1(tr, p, pc)
            if (t == "blur" and not pc) or tr.get("blur"):
                st["blur"] = st.get("blur", 0.0) + (1 - x["q"]) * BLUR_TRANS * _tv(tr, "bl")
            if pc:
                st.setdefault("_pc", []).append((tr, p, which))
                continue
            for k in sk:
                st[k] *= x["sc"]
            st["rot"] += x["rot"]
            st["opacity"] *= x["op"]
            if t in ("slide_h", "slide_v"):
                st.setdefault("_slide", []).append((t, 1 - x["far"], bool(tr.get("flipH" if t == "slide_h" else "flipV"))))
            elif t in ("dip_black", "dip_white"):
                c, a = 0.0 if t == "dip_black" else 255.0, (1 - x["q"]) * _tv(tr, "dens")
                if dip is None:
                    dip = (a, c)
                else:
                    m = 1 - (1 - dip[0]) * (1 - a)
                    dip = (m, (c * a + dip[1] * dip[0] * (1 - a)) / m if m > 0 else c)
            elif t == "typing":
                u = x["q"] if tr.get("ease") in EASES else p
                if key == "text":
                    st["_reveal"] = min(st.get("_reveal", 1.0), u)
                else:
                    st["opacity"] *= u
            elif t in ("drop", "bungee", "tumble", "rise", "drift", "stagger"):
                st.setdefault("_mo", []).append((t, x["far"], x["vx"], x["vy"]))
    return (dip and (dip[0], (round(dip[1]),) * 3)), trs


def apply_motion(st, cx, cy, w, h, W, H):
    for t, far, vx, vy in st.get("_mo", ()):
        if t in ("drop", "bungee", "tumble"):
            ox, oy = (-(cx + w / 2), 0.0) if vx < 0 else (W + w / 2 - cx, 0.0) if vx > 0 else (0.0, -(cy + h / 2)) if vy < 0 else (0.0, H + h / 2 - cy)
            cx, cy = cx + ox * far, cy + oy * far
        else:
            dist = (h if vy else w) * 0.8 if t == "rise" else (0.12 if t == "drift" else 0.25) * (W if vx else H)
            cx, cy = cx + vx * dist * far, cy + vy * dist * far
    return cx, cy, w, h


def _rand_rank(n):
    idx = sorted(range(n), key=lambda i: (hash01(i * 7919 + 13), i))
    rank = [0] * n
    for r, i in enumerate(idx):
        rank[i] = r
    return rank


def char_fx(pcs, i, n, px, it=None, o=None, t=0.0):
    dx = dy = rot = blur = 0.0
    sc = op = 1.0
    clips = []
    for tr, p, which in pcs:
        order = tr.get("order")
        s = 0.0 if order == "sync" else min(0.95, max(0.0, _f(tr.get("stagger"), 0.7)))
        k = n - 1 - i if order == "rev" else _rand_rank(n)[i] if order == "rand" else i
        if which == "tout":
            k = n - 1 - k
        q0 = min(1.0, max(0.0, (p - s * k / (n - 1)) / (1 - s))) if n > 1 else p
        if q0 >= 1:
            continue
        ty = tr.get("type")
        x = _trans1(tr, q0, True, i * 7)
        sc *= x["sc"]
        rot += x["rot"]
        op *= x["op"]
        if ty in ("drop", "bungee", "tumble", "rise", "drift", "stagger"):
            dist = (1.5 if ty in ("drop", "bungee", "tumble") else 1.2 if ty == "stagger" else 0.8) * px
            dx += x["vx"] * dist * x["far"]
            dy += x["vy"] * dist * x["far"]
        elif ty == "slide_h":
            dx += (1 if tr.get("flipH") else -1) * 2 * px * x["far"]
        elif ty == "slide_v":
            dy += (1 if tr.get("flipV") else -1) * 2 * px * x["far"]
        elif ty == "blur":
            blur += (1 - x["q"]) * 0.5 * px * _tv(tr, "bl")
        elif ty in CLIP_TYPES:
            clips.append((tr, q0))
    for n1, lp in enumerate(fx_list(o.get("loop"), LOOPS) if o and it and o.get("kind") == "text" else ()):
        tw = loop_t(o, t, lp, n1) if lp.get("perChar") else None
        if tw is None:
            continue
        lag = 0.0 if lp.get("order") == "sync" else min(2.0, max(0.0, _f(lp.get("lag"), 0.1)))
        k = n - 1 - i if lp.get("order") == "rev" else _rand_rank(n)[i] if lp.get("order") == "rand" else i
        lr, ls, ldx, ldy, lop, lfocus, (pnx, pny) = loop_vals(lp, tw - k * lag, it["w"], it["h"], _f(o.get("start"), 0.0) + t - tw)
        rx, ry, th = pnx * it["w"], pny * it["h"], math.radians(lr)
        qx, qy = (rx * math.cos(th) - ry * math.sin(th)) * ls, (rx * math.sin(th) + ry * math.cos(th)) * ls
        dx += rx - qx + ldx
        dy += ry - qy + ldy
        rot += lr
        sc *= ls
        op *= lop
        blur += lfocus * 0.4 * px
    return {"dx": dx, "dy": dy, "sc": sc, "rot": rot, "op": op, "blur": blur, "clips": clips}


_LG = {"ang": (0, -360, 360), "mx": (0, -3, 3), "my": (0, -3, 3), "sz": (0, -0.9, 5), "op": (0, 0, 1), "b2": (0.6, 0, 3), "len": (0.5, 0.05, 1), "rate": (0.22, 0, 1), "bl": (1, 0, 5)}
_L0 = {"sway": {"ang": 10}, "pendulum": {"ang": 28}, "hop": {"my": 0.18}, "float": {"my": 0.08, "mx": 0.03}, "shake": {"mx": 0.03, "my": 0.03}, "jiggle": {"ang": 4, "sz": 0.02},
       "wave": {"my": 0.15, "ang": 7}, "beat": {"sz": 0.12}, "pulse": {"sz": 0.2}, "breathe": {"sz": 0.06}, "blink": {"op": 0.65}, "flicker": {"op": 0.9}, "breeze": {"ang": 5, "mx": 0.02}}


def loop_vals(lp, t, w, h, start=0.0):
    """start: レイヤーの始まり。ビートは動画全体の時刻で打つので、別々に置いた物どうしもそろう"""
    typ, tau = lp["type"], 2 * math.pi
    f = min(10.0, max(0.05, _f(lp.get("speed"), 1.0) or 1.0))
    a = min(3.0, max(0.0, _f(lp.get("amt"), 1.0)))

    def v(k):
        d, lo, hi = _LG[k]
        d, x = _L0.get(typ, {}).get(k, d), lp.get(k)
        return float(d) if x is None or x == "" else min(hi, max(lo, _f(x, d)))
    r0 = X = Y = R = Z = focus = 0.0
    D = None

    def cyc(c, x=None, e=1.0):  # 1 秒に c 回くり返すときの、何回目のどこか。e: 動きが元に戻ってくる所(その後ろは止まっている)。変化の方法は、そこまでの動きに効く
        b = c * (f * t if x is None else x)
        n = math.floor(b)
        return n + ease((b - n) / e, lp["ease"]) * e if lp.get("ease") in EASES and b - n < e else b
    if typ in ("sway", "pendulum"):
        ph = tau * cyc(0.8 if typ == "sway" else 0.6)
        R = X = math.sin(ph)
        Y, Z = math.sin(2 * ph), 0.5 - 0.5 * math.cos(ph)
    elif typ == "hop":
        X = R = math.sin(math.pi * cyc(1.6))
        Z = abs(X)
        Y = -Z
    elif typ == "float":
        ph = tau * cyc(0.5)
        Y, X, R, Z = math.sin(ph), math.sin(ph / 2), math.sin(ph / 2 + 1), 0.5 - 0.5 * math.cos(ph)
    elif typ == "shake":
        n = math.floor(t * 24 * f)
        X, Y, R, Z = hash01(n * 2 + 1) * 2 - 1, hash01(n * 2 + 2) * 2 - 1, hash01(n * 2 + 100001) * 2 - 1, hash01(n * 2 + 200003)
    elif typ == "jiggle":
        ph = tau * cyc(3)
        R, Z, X, Y = math.sin(ph), math.sin(2 * ph), math.sin(ph + 1), math.sin(2 * ph + 2)
    elif typ == "spin":
        r0 = 360 * cyc(0.5) * (-1 if lp.get("dir") == "ccw" else 1)
        ph = math.radians(r0)
        X, Y, Z = math.cos(ph), math.sin(ph), 0.5 - 0.5 * math.cos(ph)
    elif typ == "wave":
        ph = tau * cyc(0.7)
        Y, R, X, Z = math.sin(ph), math.cos(ph), math.sin(ph / 2), 0.5 - 0.5 * math.cos(ph)
    elif typ == "beat":
        b = cyc(0.9, None, 0.5)
        u = b - math.floor(b)
        Z = math.exp(-((u - 0.1) / 0.06) ** 2) + v("b2") * math.exp(-((u - 0.3) / 0.06) ** 2)
        R, Y, D = Z * (-1 if math.floor(b) % 2 else 1), -Z, min(1.0, Z)
    elif typ == "pulse":
        b = cyc(min(400.0, max(10.0, _f(lp.get("bpm"), 120.0) or 120.0)) / 60, t + start - _f(lp.get("ofs"), 0.0), min(1.0, v("len")))
        n = math.floor(b)
        x = (b - n) / v("len")
        Z = math.sin(math.pi / 2 * (x / 0.25)) if x < 0.25 else math.cos(math.pi / 2 * ((x - 0.25) / 0.75)) ** 2 if x < 1 else 0.0
        R, Y, D = Z * (-1 if n % 2 else 1), -Z, Z
    elif typ == "breathe":
        ph = tau * cyc(0.3)
        Z = D = 0.5 - 0.5 * math.cos(ph)
        R = X = math.sin(ph)
        Y = -Z
    elif typ == "blink":
        D = Z = 0.5 - 0.5 * math.cos(tau * cyc(1.2))
    elif typ == "flicker":
        D = Z = 1.0 if hash01(math.floor(t * 12 * f) + 3) < v("rate") * a else 0.0
    elif typ == "breeze":
        ph = tau * cyc(0.9)
        R, X, Y, Z = math.sin(ph), math.sin(ph + 1), math.sin(2 * ph), 0.5 - 0.5 * math.cos(ph)
    elif typ == "focus":
        D = Z = 0.5 - 0.5 * math.cos(tau * cyc(0.5))
        focus = a * v("bl") * Z
    op = 1.0 if D is None else 1 - min(1.0, v("op") * (1 if typ == "flicker" else a)) * D
    return (r0 + R * v("ang") * a, max(0.01, 1 + Z * v("sz") * a), X * v("mx") * w * a, Y * v("my") * h * a, op, focus,
            PIN_VEC.get(lp.get("pin") or LOOP_PIN.get(typ, "c"), (0.0, 0.0)))


def loop_mark(k, lp):
    """キーフレーム k に付いた、このループの始まり・終わりの印。1 つ目のループは lp、追加したループは自分の番号(id)ごとの lpm"""
    if isinstance(lp, dict) and lp.get("id"):
        m = k.get("lpm")
        return m.get(lp["id"]) if isinstance(m, dict) else None
    return k.get("lp")


def loop_t(o, t, lp=None, n=0):
    """ループが動いている所か: 動き始めてからの秒数(止まっている所は None)。始まりと終わりは、ループごとに、キーフレームの印("on" / "off")で決める"""
    io = lp.get("io") if isinstance(lp, dict) else None
    if isinstance(io, list) and io:  # [[始まり, 終わり(None = 次の始まりまで)], …]
        q = [x for x in sorted((x for x in io if isinstance(x, list) and len(x) == 2), key=lambda x: _f(x[0], 0)) if _f(x[0], 0) <= t + 1e-6]
        return t - _f(q[-1][0], 0) if q and (q[-1][1] is None or t < _f(q[-1][1], 0) - 1e-6) else None
    if n and not lp.get("id"):
        return t
    ks = sorted((k for k in (o.get("kf") or []) if isinstance(k, dict) and loop_mark(k, lp) in ("on", "off")), key=lambda k: _f(k.get("t"), 0))
    if not ks:
        return t
    on = 0.0 if loop_mark(ks[0], lp) == "off" else None
    for k in ks:
        if _f(k.get("t"), 0) <= t + 1e-6:
            on = _f(k.get("t"), 0) if loop_mark(k, lp) == "on" else None
    return None if on is None else t - on


def apply_loop(st, o, t, cx, cy, w, h):
    """レイヤー o のループを全部当てる(一文字ずつの物は char_fx で)"""
    for n, lp in enumerate(fx_list(o.get("loop"), LOOPS)):
        if o.get("kind") == "text" and lp.get("perChar"):
            continue
        tw = loop_t(o, t, lp, n)
        if tw is None:
            continue
        rot, sc, dx, dy, op, focus, (px, py) = loop_vals(lp, tw, w, h, _f(o.get("start"), 0.0) + t - tw)
        if focus:
            st["blur"] = st.get("blur", 0.0) + BLUR_LOOP * focus
        rx, ry = px * w, py * h
        b, th = math.radians(st["rot"]), math.radians(rot)
        rwx, rwy = rx * math.cos(b) - ry * math.sin(b), rx * math.sin(b) + ry * math.cos(b)
        qx, qy = (rwx * math.cos(th) - rwy * math.sin(th)) * sc, (rwx * math.sin(th) + rwy * math.cos(th)) * sc
        st["rot"] += rot
        st["opacity"] *= op
        cx, cy, w, h = cx + rwx - qx + dx, cy + rwy - qy + dy, w * sc, h * sc
    return cx, cy, w, h


def trans_mask(tr, p, w, h):
    if p is None or p >= 1.0 or not isinstance(tr, dict):
        return None
    t = tr.get("type")
    if t not in ("wipe_h", "wipe_v", "split_h", "split_v", "iris_circle", "iris_box", "iris_diamond", "clock"):
        return None
    flip_h, flip_v, rev = bool(tr.get("flipH")), bool(tr.get("flipV")), bool(tr.get("rev"))
    u = (np.arange(w, dtype=np.float32) + 0.5) / max(1, w)
    v = (np.arange(h, dtype=np.float32) + 0.5) / max(1, h)
    U, V = np.meshgrid(u, v)
    rv = _tv(tr, "rv")
    q = rv + (1 - rv) * ease(p, tr.get("ease"))
    soft = 2.0 / max(8, min(w, h))

    def ramp(d, edge):
        return np.clip((edge - d) / soft + 0.5, 0.0, 1.0)

    if t == "wipe_h":
        d = (1 - U) if flip_h else U
        m = ramp(d, q)
    elif t == "wipe_v":
        d = (1 - V) if flip_v else V
        m = ramp(d, q)
    elif t in ("split_h", "split_v"):
        d = np.abs((U if t == "split_h" else V) - 0.5) * 2
        m = (1 - ramp(d, 1 - q)) if rev else ramp(d, q)
    elif t == "clock":
        ang = (np.arctan2(U - 0.5, -(V - 0.5)) / (2 * np.pi)) % 1.0
        d = (1 - ang) if flip_h else ang
        m = ramp(d, q)
    else:
        if t == "iris_circle":
            d = np.sqrt(((U - 0.5) * w) ** 2 + ((V - 0.5) * h) ** 2) / (0.5 * np.hypot(w, h))
        elif t == "iris_box":
            d = np.maximum(np.abs(U - 0.5), np.abs(V - 0.5)) * 2
        else:
            d = np.abs(U - 0.5) + np.abs(V - 0.5)
        m = (1 - ramp(d, 1 - q)) if rev else ramp(d, q)
    return m.astype(np.float32)


_bg_model = {"name": None, "model": None}


def bg_model():
    names = list(folder_paths.get_filename_list("background_removal") or [])
    if not names:
        raise ValueError(tr("背景を AI で消すには、背景を消すモデル(birefnet.safetensors)が必要です。画像編集の「背景を自動で消す」と同じファイルです。"))
    name = next((n for n in names if "birefnet" in n.lower()), names[0])
    if _bg_model["name"] != name:
        from comfy.bg_removal_model import load
        _bg_model["model"] = load(folder_paths.get_full_path("background_removal", name))
        _bg_model["name"] = name
    return _bg_model["model"]


def key_alpha(rgb, key):
    mode = (key or {}).get("mode")
    if mode == "chroma":
        kc = np.array(_rgb(key.get("color"), (0, 255, 0)), dtype=np.float32)
        d = np.linalg.norm(rgb.astype(np.float32) - kc, axis=-1) / 441.7
        tol, soft = _f(key.get("tol"), 0.3), max(0.001, _f(key.get("soft"), 0.1))
        return np.clip((d - tol) / soft, 0.0, 1.0)
    if mode == "ai":
        import torch
        with torch.inference_mode():
            m = bg_model().encode_image(torch.from_numpy(rgb.astype(np.float32) / 255.0)[None])
        a = m[0].float().cpu().numpy() if hasattr(m, "cpu") else np.asarray(m)[0]
        if a.shape != rgb.shape[:2]:
            a = np.asarray(Image.fromarray((a * 255).astype(np.uint8)).resize((rgb.shape[1], rgb.shape[0]), Image.BILINEAR)) / 255.0
        thr = _f(key.get("thr"), 0.0)
        if thr > 0:
            a = np.clip((a - thr) / max(1e-3, 1 - thr), 0, 1)
        return a.astype(np.float32)
    return None


def despill(rgb, alpha, key):
    kc = _rgb(key.get("color"), (0, 255, 0))
    ch = int(np.argmax(kc))
    if kc[ch] < 128:
        return rgb
    out = rgb.astype(np.float32)
    others = [i for i in range(3) if i != ch]
    lim = np.maximum(out[..., others[0]], out[..., others[1]])
    edge = alpha < 0.999
    out[..., ch] = np.where(edge, np.minimum(out[..., ch], lim), out[..., ch])
    return out.astype(np.uint8)


def to_rgba(frame, key=None, use_alpha=False, sel=None):
    if not (key and key.get("mode") in ("chroma", "ai")):
        if frame.shape[2] == 4 and use_alpha:
            return Image.fromarray(np.ascontiguousarray(frame), "RGBA")
        return Image.fromarray(np.ascontiguousarray(frame[:, :, :3]), "RGB").convert("RGBA")
    rgb = np.ascontiguousarray(frame[:, :, :3])
    a = key_alpha(rgb, key)
    if key.get("area") and sel_on(sel):
        src = frame if frame.shape[2] == 4 else np.dstack([rgb, np.full(rgb.shape[:2], 255, np.uint8)])
        a = 1.0 - sel_mask(Image.fromarray(np.ascontiguousarray(src), "RGBA"), sel) * (1.0 - a)
    if key.get("mode") == "chroma" and key.get("despill", True):
        rgb = despill(rgb, a, key)
    if frame.shape[2] == 4 and use_alpha:
        a = a * (frame[:, :, 3].astype(np.float32) / 255.0)
    return Image.fromarray(np.dstack([rgb, (a * 255).astype(np.uint8)]), "RGBA")


def _rgb(c, default=(255, 255, 255)):
    try:
        return ImageColor.getrgb(str(c))[:3]
    except Exception:  # noqa: BLE001
        return default


def crop_arr(arr, crop):
    if not crop:
        return arr
    h, w = arr.shape[:2]
    x, y, cw, ch = [int(round(v)) for v in crop]
    x, y = max(0, min(w - 1, x)), max(0, min(h - 1, y))
    cw, ch = max(1, min(w - x, cw)), max(1, min(h - y, ch))
    return arr[y:y + ch, x:x + cw]


def fit_into(arr, W, H, crop=None):
    arr = crop_arr(arr, crop)
    h, w = arr.shape[:2]
    s = min(W / w, H / h)
    nw, nh = max(1, int(round(w * s))), max(1, int(round(h * s)))
    im = Image.fromarray(np.ascontiguousarray(arr[:, :, :3]))
    if (nw, nh) != (w, h):
        im = im.resize((nw, nh), Image.BILINEAR)
    canvas = Image.new("RGB", (W, H), (0, 0, 0))
    canvas.paste(im, ((W - nw) // 2, (H - nh) // 2))
    return canvas


def _box(o, W, H):
    w, h = max(1, int(round(float(o.get("w", 0.3)) * W))), max(1, int(round(float(o.get("h", 0.3)) * H)))
    x = int(round(float(o.get("x", 0.5)) * W - w / 2))
    y = int(round(float(o.get("y", 0.5)) * H - h / 2))
    return x, y, w, h


def _alpha(im, opacity):
    if opacity >= 0.999:
        return im
    a = im.getchannel("A").point(lambda v: int(v * opacity))
    im = im.copy()
    im.putalpha(a)
    return im


def _paste_clip(canvas, im, x, y, blend=None):
    W, H = canvas.size
    l, t = max(0, x), max(0, y)
    r, b = min(W, x + im.width), min(H, y + im.height)
    if r <= l or b <= t:
        return
    part = im.crop((l - x, t - y, r - x, b - y))
    if blend in BLEND_MODES:
        canvas.paste(blend_rgba(canvas.crop((l, t, r, b)), part, blend), (l, t))
        return
    canvas.alpha_composite(part, (l, t))


BLEND_MODES = ("multiply", "screen", "overlay", "soft-light", "hard-light", "darken", "lighten", "color-dodge", "color-burn", "lighter",
               "difference", "exclusion", "hue", "saturation", "color", "luminosity")


def _lum(c):
    return c[..., 0:1] * 0.3 + c[..., 1:2] * 0.59 + c[..., 2:3] * 0.11


def _clip_color(c):
    lu = _lum(c)
    n = c.min(axis=-1, keepdims=True)
    x = c.max(axis=-1, keepdims=True)
    c = np.where(n < 0, lu + (c - lu) * lu / np.maximum(lu - n, 1e-6), c)
    c = np.where(x > 1, lu + (c - lu) * (1 - lu) / np.maximum(x - lu, 1e-6), c)
    return c


def _set_lum(c, lu):
    return _clip_color(c + (lu - _lum(c)))


def _sat(c):
    return c.max(axis=-1, keepdims=True) - c.min(axis=-1, keepdims=True)


def _set_sat(c, s):
    mx = c.max(axis=-1, keepdims=True)
    mn = c.min(axis=-1, keepdims=True)
    rng = mx - mn
    out = np.where(rng > 1e-6, (c - mn) * s / np.maximum(rng, 1e-6), 0.0)
    return out


def blend_rgb(cb, cs, mode):
    if mode == "multiply":
        return cb * cs
    if mode == "screen":
        return cb + cs - cb * cs
    if mode in ("hard-light", "overlay"):
        a, b = (cb, cs) if mode == "hard-light" else (cs, cb)
        return np.where(b <= 0.5, a * 2 * b, a + (2 * b - 1) - a * (2 * b - 1))
    if mode == "soft-light":
        d = np.where(cb <= 0.25, ((16 * cb - 12) * cb + 4) * cb, np.sqrt(np.maximum(cb, 0)))
        return np.where(cs <= 0.5, cb - (1 - 2 * cs) * cb * (1 - cb), cb + (2 * cs - 1) * (d - cb))
    if mode == "darken":
        return np.minimum(cb, cs)
    if mode == "lighten":
        return np.maximum(cb, cs)
    if mode == "color-dodge":
        return np.where(cb <= 0, 0.0, np.where(cs >= 1, 1.0, np.minimum(1.0, cb / np.maximum(1 - cs, 1e-6))))
    if mode == "color-burn":
        return np.where(cb >= 1, 1.0, np.where(cs <= 0, 0.0, 1 - np.minimum(1.0, (1 - cb) / np.maximum(cs, 1e-6))))
    if mode == "lighter":
        return np.minimum(1.0, cb + cs)
    if mode == "difference":
        return np.abs(cb - cs)
    if mode == "exclusion":
        return cb + cs - 2 * cb * cs
    if mode == "hue":
        return _set_lum(_set_sat(cs, _sat(cb)), _lum(cb))
    if mode == "saturation":
        return _set_lum(_set_sat(cb, _sat(cs)), _lum(cb))
    if mode == "color":
        return _set_lum(cs, _lum(cb))
    if mode == "luminosity":
        return _set_lum(cb, _lum(cs))
    return cs


def blend_rgba(back, top, mode):
    b = np.asarray(back.convert("RGBA"), dtype=np.float32) / 255.0
    f = np.asarray(top.convert("RGBA"), dtype=np.float32) / 255.0
    cb, ab = b[..., :3], b[..., 3:4]
    cs, as_ = f[..., :3], f[..., 3:4]
    mix = (1 - ab) * cs + ab * np.clip(blend_rgb(cb, cs, mode), 0, 1)
    ao = as_ + ab * (1 - as_)
    co = (as_ * mix + (1 - as_) * ab * cb) / np.maximum(ao, 1e-6)
    out = np.concatenate([co, ao], axis=-1)
    return Image.fromarray(np.clip(out * 255 + 0.5, 0, 255).astype(np.uint8), "RGBA")


def slide_pos(st, cx, cy, w, h, W, H):
    for t, q, flip in st.get("_slide", ()):
        if t == "slide_h":
            s0 = (W + w / 2) if flip else -w / 2
            cx = s0 + (cx - s0) * q
        else:
            s0 = (H + h / 2) if flip else -h / 2
            cy = s0 + (cy - s0) * q
    return cx, cy


def edge_mask(w, h, f):
    x = np.arange(w, dtype=np.float32) + 0.5
    y = np.arange(h, dtype=np.float32) + 0.5
    mx = np.clip(np.minimum(x, w - x) / f, 0, 1)
    my = np.clip(np.minimum(y, h - y) / f, 0, 1)
    return np.outer(my, mx)


def apply_edge(im, edge):
    if not isinstance(edge, dict) or edge.get("mode") not in ("feather", "blur"):
        return im
    w, h = im.size
    size = min(0.5, max(0.0, _f(edge.get("size"), 0.15)))
    if size <= 0 or w < 2 or h < 2:
        return im
    m = edge_mask(w, h, max(1.0, size * min(w, h)))
    a = np.asarray(im, dtype=np.float32).copy()
    if edge["mode"] == "feather":
        a[..., 3] *= m
    else:
        r = edge_blur_px(edge, w, h)
        b = np.asarray(im.filter(ImageFilter.GaussianBlur(r)), dtype=np.float32)
        e = (1 - m)[..., None]
        a = a * (1 - e) + b * e
    return Image.fromarray(np.clip(a + 0.5, 0, 255).astype(np.uint8), "RGBA")


REGULAR = {"rtri": "tri", "rpent": "pent", "rhex": "hex", "roct": "oct"}
CENTERED = ("tri", "pent", "hex", "oct", "star", "flower", "spark", "diamond")
SHAPE_KEYS = ("rect", "rrect", "ellipse", "tri", "diamond", "pent", "hex", "oct", "rtri", "rpent", "rhex", "roct", "star", "spark", "heart", "flower", "drop", "bubble", "tile", "dots")
MASK_DEF = {"fit": "square", "size": 1.0, "x": 0.0, "y": 0.0, "rot": 0.0, "radius": 0.25, "points": 5, "feather": 0.0,
            "spinSpeed": 0.25, "swing": 20.0, "pulseSpeed": 0.5, "pulseAmt": 0.2,
            "pitch": 0.25, "gap": 0.15, "odd": 1.0, "even": 1.0, "rodd": 1.0, "reven": 1.0, "stagger": False, "round": 0.0}
_BLUR_EDGE = 0.4772


def _cl(v, a, b):
    return max(a, min(b, v))


def _iround(v):
    return int(math.floor(v + 0.5))


def _poly_ring(n, a0, inner=0.0):
    m = n * 2 if inner else n
    out = []
    for i in range(m):
        a = a0 + i * math.pi * 2 / m
        r = inner if inner and i % 2 else 1.0
        out.append((math.cos(a) * r, math.sin(a) * r))
    return out


def _rrect_pts(x0, y0, x1, y1, r, tail=None):
    pts = []

    def arc(cx, cy, a0):
        for i in range(9):
            a = a0 + (i / 8) * (math.pi / 2)
            pts.append((cx + math.cos(a) * r, cy + math.sin(a) * r))
    arc(x1 - r, y0 + r, -math.pi / 2)
    arc(x1 - r, y1 - r, 0)
    if tail:
        pts.extend(tail)
    arc(x0 + r, y1 - r, math.pi / 2)
    arc(x0 + r, y0 + r, math.pi)
    return pts


PATTERNS = ("tile", "dots")
PAT_DEF = {"pitch": 0.25, "pitchY": 0.0, "offX": 0.0, "offY": 0.0, "gap": 0.15, "odd": 1.0, "even": 1.0, "rodd": 1.0, "reven": 1.0, "stagger": False, "round": 0.0, "alt": "col", "rules": []}


def _pat_pitch(c):
    return max(2.0, _cl(_f(c.get("pitch"), PAT_DEF["pitch"]), 0.005, 1.0) * min(c["w"], c["h"]))


def _pat_pitch_y(c):
    v = _f(c.get("pitchY"), 0.0)
    return max(2.0, _cl(v, 0.0025, 1.0) * min(c["w"], c["h"])) if v > 0 else _pat_pitch(c)


def _pat_base(c):
    return _pat_pitch(c) * (1 - _cl(_f(c.get("gap"), PAT_DEF["gap"]), -1.0, 0.95))


def pattern_items(c):
    w, h = c["w"], c["h"]
    p, py, base = _pat_pitch(c), _pat_pitch_y(c), _pat_base(c)
    so, se = _cl(_f(c.get("odd"), 1.0), 0.0, 2.0), _cl(_f(c.get("even"), 1.0), 0.0, 2.0)
    ro, re_ = _cl(_f(c.get("rodd"), 1.0), 0.0, 2.0), _cl(_f(c.get("reven"), 1.0), 0.0, 2.0)
    if c.get("alt") == "row" and c.get("rodd") is None and c.get("reven") is None:
        ro, re_, so, se = so, se, 1.0, 1.0
    rules = []
    for R in (c.get("rules") or []):
        if isinstance(R, (list, tuple)) and len(R) >= 5:
            rules.append((_iround(_f(R[0], 1)) - 1, max(0, _iround(_f(R[1], 0))) + 1, _iround(_f(R[2], 1)) - 1, max(0, _iround(_f(R[3], 0))) + 1,
                          _cl(_f(R[4], 1.0), 0.0, 3.0)))
    nq, nr = max(1, _iround(w / p)), max(1, _iround(h / py))
    mx, my = c["x"] + w / 2 + _cl(_f(c.get("offX"), 0.0), -1.0, 1.0) * p, c["y"] + h / 2 + _cl(_f(c.get("offY"), 0.0), -1.0, 1.0) * py
    out = []
    for r in range(-2, nr + 2):
        y = my + (r - (nr - 1) / 2) * py
        sx = p / 2 if c.get("stagger") and r & 1 else 0.0
        for q in range(-3, nq + 2):
            x = mx + (q - (nq - 1) / 2) * p + sx
            s = base * (se if (q + r) & 1 else so) if c.get("alt") == "check" else base * (se if q & 1 else so) * (re_ if r & 1 else ro)
            for r0, rs, q0, qs, k in rules:
                if (r - r0) % rs == 0 and (q - q0) % qs == 0:
                    s = base * k
            if s < 0.5 or x + s / 2 <= c["x"] or x - s / 2 >= c["x"] + w or y + s / 2 <= c["y"] or y - s / 2 >= c["y"] + h:
                continue
            out.append((x, y, s))
    return out


def feather_base(c):
    return _pat_base(c) if c.get("shape") in PATTERNS else min(c["w"], c["h"])


_SHAPE_PTS = {}


def shape_pts(shape, points=5):
    key = (shape, points)
    if key in _SHAPE_PTS:
        return _SHAPE_PTS[key]
    pts = _raw_pts(shape, points)
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
    pts = [((x - x0) / (x1 - x0) - 0.5, (y - y0) / (y1 - y0) - 0.5) for x, y in pts]
    _SHAPE_PTS[key] = pts
    return pts


_RAW_PTS = {}


def _raw_pts(shape, points=5):
    shape = REGULAR.get(shape, shape)
    key = (shape, points)
    if key in _RAW_PTS:
        return _RAW_PTS[key]
    N = 240
    ts = [i / N * math.pi * 2 for i in range(N)]

    def pw(v, p):
        return math.copysign(abs(v) ** p, v)
    if shape == "tri":
        pts = _poly_ring(3, -math.pi / 2)
    elif shape == "diamond":
        pts = [(0, -1), (1, 0), (0, 1), (-1, 0)]
    elif shape == "pent":
        pts = _poly_ring(5, -math.pi / 2)
    elif shape == "hex":
        pts = _poly_ring(6, 0)
    elif shape == "oct":
        pts = _poly_ring(8, math.pi / 8)
    elif shape == "star":
        n = int(_cl(_iround(_f(points, 5)), 3, 12))
        pts = _poly_ring(n, -math.pi / 2, _cl(0.27 + n * 0.03, 0.3, 0.65))
    elif shape == "spark":
        pts = [(pw(math.cos(t), 3), pw(math.sin(t), 3)) for t in ts]
    elif shape == "heart":
        pts = [(16 * math.sin(t) ** 3, -(13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t))) for t in ts]
    elif shape == "flower":
        pts = [(math.cos(t - math.pi / 2) * (0.6 + 0.4 * abs(math.cos(3 * t))), math.sin(t - math.pi / 2) * (0.6 + 0.4 * abs(math.cos(3 * t)))) for t in ts]
    elif shape == "drop":
        pts = [(math.sin(t) * math.sin(t / 2), -math.cos(t)) for t in ts]
    elif shape == "bubble":
        pts = _rrect_pts(-1, -1, 1, 0.5, 0.3, [(-0.1, 0.5), (-0.62, 1.05), (-0.42, 0.5)])
    else:
        pts = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    _RAW_PTS[key] = pts
    return pts


def place_pts(sh, x0, y0, bw, bh):
    shape = sh.get("shape")
    base = REGULAR.get(shape, shape)
    cx, cy = x0 + bw / 2, y0 + bh / 2
    uni = shape in REGULAR or bool(sh.get("uniform"))
    center = bool(sh.get("center")) and base in CENTERED
    if not uni and not center:
        return [(cx + px * bw, cy + py * bh) for px, py in shape_pts(base, sh.get("points", 5))]
    raw = _raw_pts(base, sh.get("points", 5))
    if center:
        ax = max(1e-9, max(abs(p[0]) for p in raw))
        ay = max(1e-9, max(abs(p[1]) for p in raw))
        kx, ky = bw / 2 / ax, bh / 2 / ay
        if uni:
            kx = ky = min(kx, ky)
        return [(cx + px * kx, cy + py * ky) for px, py in raw]
    xs, ys = [p[0] for p in raw], [p[1] for p in raw]
    k = min(bw / (max(xs) - min(xs)), bh / (max(ys) - min(ys)))
    mx, my = (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2
    return [(cx + (px - mx) * k, cy + (py - my) * k) for px, py in raw]


def shape_mask_img(sh, w, h):
    w, h = max(1, int(round(w))), max(1, int(round(h)))
    f = _cl(_f(sh.get("feather"), 0.0), 0.0, 0.5) * feather_base(dict(sh, w=w, h=h))
    sd = f / 2
    pad = int(math.ceil(sd * 3)) + 2 if f >= 1 else 0
    cw, ch = w + pad * 2, h + pad * 2
    ss = 4 if max(cw, ch) <= 512 else 2 if max(cw, ch) <= 1536 else 1
    big = Image.new("L", (cw * ss, ch * ss), 0)
    d = ImageDraw.Draw(big)
    x0, y0, bw, bh = pad * ss, pad * ss, w * ss, h * ss
    shape = sh.get("shape")
    if shape == "rect":
        d.rectangle([x0, y0, x0 + bw - 1, y0 + bh - 1], fill=255)
    elif shape == "rrect":
        r = _cl(_f(sh.get("radius"), 0.25), 0.0, 1.0) * min(bw, bh) / 2
        d.rounded_rectangle([x0, y0, x0 + bw - 1, y0 + bh - 1], radius=r, fill=255)
    elif shape == "ellipse":
        d.ellipse([x0, y0, x0 + bw - 1, y0 + bh - 1], fill=255)
    elif shape == "path":
        for pp in [sh.get("pts"), *(sh.get("more") or [])]:
            poly = path_points(pp, bw, bh, sh.get("closed") is not False)
            if len(poly) >= 3:
                d.polygon([(x0 + px, y0 + py) for px, py in poly], fill=255)
    elif shape in PATTERNS:
        rr = _cl(_f(sh.get("round"), 0.0), 0.0, 1.0)
        ik = _cl(_f(sh.get("itemK"), 1.0), 0.0, 10.0)
        ia = math.radians(_f(sh.get("itemRot"), 0.0))
        for px, py, sz in pattern_items(dict(sh, x=x0, y=y0, w=bw, h=bh)):
            sz *= ik
            h2 = sz / 2
            if sz < 0.5:
                continue
            box = [px - h2, py - h2, px + h2 - 1, py + h2 - 1]
            if shape == "dots":
                d.ellipse(box, fill=255)
            elif abs(ia) > 1e-6:
                ring = _rrect_pts(-h2, -h2, h2, h2, rr * h2) if rr > 0 else [(-h2, -h2), (h2, -h2), (h2, h2), (-h2, h2)]
                ca, sa = math.cos(ia), math.sin(ia)
                d.polygon([(px + x * ca - y * sa, py + x * sa + y * ca) for x, y in ring], fill=255)
            elif rr > 0:
                d.rounded_rectangle(box, radius=rr * h2, fill=255)
            else:
                d.rectangle(box, fill=255)
    else:
        d.polygon(place_pts(sh, x0, y0, bw, bh), fill=255)
    m = big.resize((cw, ch), Image.BOX) if ss > 1 else big
    if pad:
        m = m.filter(ImageFilter.GaussianBlur(sd))
        a = np.clip((np.asarray(m, dtype=np.float32) / 255 - 0.5) / _BLUR_EDGE, 0, 1)
        m = Image.fromarray((a * 255 + 0.5).astype(np.uint8), "L").crop((pad, pad, pad + w, pad + h))
    return m


def mask_box(mk, w, h, t):
    size = _cl(_f(mk.get("size"), 1.0), 0.05, 3.0)
    if mk.get("fit") == "fill":
        bw, bh = w * size, h * size
    else:
        bw = bh = min(w, h) * size
    ang = _f(mk.get("rot"), 0.0)
    sp = _f(mk.get("spinSpeed"), MASK_DEF["spinSpeed"])
    if mk.get("spin") == "spin":
        ang += 360 * sp * t
    elif mk.get("spin") == "swing":
        ang += _cl(_f(mk.get("swing"), MASK_DEF["swing"]), 0.0, 180.0) * math.sin(2 * math.pi * sp * t)
    k = 1.0
    if mk.get("pulse") == "pulse":
        k = max(0.01, 1 + _cl(_f(mk.get("pulseAmt"), MASK_DEF["pulseAmt"]), 0.0, 0.9) * math.sin(2 * math.pi * _f(mk.get("pulseSpeed"), MASK_DEF["pulseSpeed"]) * t))
    cx, cy = w / 2 + _cl(_f(mk.get("x"), 0.0), -1.0, 1.0) * w, h / 2 + _cl(_f(mk.get("y"), 0.0), -1.0, 1.0) * h
    if mk.get("shape") in PATTERNS:
        return cx, cy, bw, bh, 0.0, ang, k
    return cx, cy, bw * k, bh * k, ang, 0.0, 1.0


_MASK_CACHE = {}


def _base_mask(mk, bw, bh, item_rot=0.0, item_k=1.0):
    asp = round(bw / max(1e-6, bh), 2)
    L = min(2048, max(64, int(math.ceil(max(bw, bh) / 128)) * 128))
    w, h = (L, max(1, _iround(L / asp))) if asp >= 1 else (max(1, _iround(L * asp)), L)
    ir, ik = round(item_rot, 1), round(item_k, 3)
    key = (mk.get("shape"), _f(mk.get("radius"), 0.25), _f(mk.get("points"), 5), _f(mk.get("feather"), 0.0), mk.get("fit"),
           str(mk.get("pts")), str(mk.get("more")), mk.get("closed"), tuple(str(mk.get(k)) for k in PAT_DEF), w, h, ir, ik)
    m = _MASK_CACHE.get(key)
    if m is None:
        m = shape_mask_img(dict(mk, points=mk.get("points", 5), itemRot=ir, itemK=ik, center=True, uniform=mk.get("fit") != "fill"), w, h)
        if len(_MASK_CACHE) > 24:
            _MASK_CACHE.pop(next(iter(_MASK_CACHE)))
        _MASK_CACHE[key] = m
    return m


def shape_mask(mk, w, h, t):
    if not isinstance(mk, dict) or not (mk.get("shape") in SHAPE_KEYS or (mk.get("shape") == "path" and len(mk.get("pts") or []) > 2)):
        return None
    w, h = int(round(w)), int(round(h))
    if w < 1 or h < 1:
        return None
    cx, cy, bw, bh, ang, item_rot, item_k = mask_box(mk, w, h, t)
    out = Image.new("L", (w, h), 0)
    if bw >= 0.5 and bh >= 0.5:
        im = _base_mask(mk, bw, bh, item_rot, item_k).resize((max(1, _iround(bw)), max(1, _iround(bh))), Image.BILINEAR)
        if abs(ang) > 0.01:
            im = im.rotate(-ang, resample=Image.BICUBIC, expand=True)
        out.paste(im, (_iround(cx - im.width / 2), _iround(cy - im.height / 2)))
    a = np.asarray(out, dtype=np.float32) / 255
    return 1 - a if mk.get("invert") else a


def path_points(pts, w, h, closed, steps=16):
    P = []
    for q in pts or []:
        q = list(q) + [None] * (6 - len(q))
        hi = (_f(q[2], 0) * w, _f(q[3], 0) * h) if q[2] is not None else None
        ho = (_f(q[4], 0) * w, _f(q[5], 0) * h) if q[4] is not None else None
        P.append((_f(q[0], 0) * w, _f(q[1], 0) * h, hi, ho))
    if not P:
        return []
    out = [(P[0][0], P[0][1])]

    def seg(a, b):
        if a[3] or b[2]:
            x0, y0 = a[0], a[1]
            x1, y1 = a[0] + (a[3] or (0, 0))[0], a[1] + (a[3] or (0, 0))[1]
            x2, y2 = b[0] + (b[2] or (0, 0))[0], b[1] + (b[2] or (0, 0))[1]
            for i in range(1, steps + 1):
                t = i / steps
                u = 1 - t
                out.append((u ** 3 * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t ** 3 * b[0],
                            u ** 3 * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t ** 3 * b[1]))
        else:
            out.append((b[0], b[1]))
    for i in range(1, len(P)):
        seg(P[i - 1], P[i])
    if closed and len(P) > 1:
        seg(P[-1], P[0])
    return out


def shape_image(o, w, h, H):
    w, h = max(1, _iround(w)), max(1, _iround(h))
    rgb = _rgb(o.get("fill") or "#ffffff")
    fa = _cl(_f(o.get("fillA"), 1.0), 0.0, 1.0)
    if o.get("shape") == "path":
        ss = 4 if max(w, h) <= 512 else 2 if max(w, h) <= 1536 else 1
        m = Image.new("L", (w * ss, h * ss), 0)
        d = ImageDraw.Draw(m)
        closed = o.get("closed") is not False
        poly = path_points(o.get("pts"), w * ss, h * ss, closed)
        if closed and not o.get("noFill") and len(poly) >= 3:
            d.polygon(poly, fill=255)
        sw = _cl(_f(o.get("strokeW"), 0.0), 0.0, 0.2) * H * ss
        if sw >= 0.5 * ss and len(poly) >= 2:
            d.line(poly + ([poly[0]] if closed else []), fill=255, width=max(1, _iround(sw)), joint="curve")
        a = m.resize((w, h), Image.BOX) if ss > 1 else m
    else:
        sh = {k: o.get(k) for k in ("shape", "radius", "points", *PAT_DEF)}
        sh["feather"] = 0
        sh["center"] = True
        a = shape_mask_img(sh, w, h)
    out = Image.new("RGBA", (w, h), tuple(rgb) + (0,))
    out.putalpha(a.point(lambda v: int(v * fa + 0.5)))
    return out


def clip_bases(vis):
    bases, hide, last = {}, set(), None
    for o in vis:
        k = o.get("kind")
        if o.get("clip") in ("in", "out") and k in ("image", "video", "shape"):
            if last is not None:
                bases[id(o)] = last
                if o.get("clipHide") or o.get("clip") == "out":
                    hide.add(id(last))
            continue
        if k in ("image", "video", "text", "shape"):
            last = o
    return bases, hide


def clip_composite(canvas, layer, base_alpha, mode):
    a = np.asarray(layer, dtype=np.float32).copy()
    m = base_alpha if base_alpha is not None else np.zeros(a.shape[:2], dtype=np.float32)
    a[..., 3] *= (1 - m) if mode == "out" else m
    canvas.alpha_composite(Image.fromarray(np.clip(a + 0.5, 0, 255).astype(np.uint8), "RGBA"))


def _edt(bg, rmax, ax=1.0, ay=1.0):
    try:
        from scipy.ndimage import distance_transform_edt
        return distance_transform_edt(bg, sampling=(1.0 / ay, 1.0 / ax))
    except ImportError:
        fg = ~bg
        out = np.where(fg, 0.0, np.inf).astype(np.float32)
        R = int(math.ceil(rmax)) + 1
        H, W = fg.shape
        for dy in range(-R, R + 1):
            for dx in range(-R, R + 1):
                d = math.hypot(dx / ax, dy / ay)
                if d == 0 or d > R:
                    continue
                sh = np.zeros_like(fg)
                sh[max(0, dy):H + min(0, dy), max(0, dx):W + min(0, dx)] = fg[max(0, -dy):H + min(0, -dy), max(0, -dx):W + min(0, -dx)]
                out = np.where(sh, np.minimum(out, d), out)
        return out


def outline_alpha(a, t, blur):
    st, sb, sl, sr = (t, t, t, t) if isinstance(t, (int, float)) else (float(x) for x in t)
    st, sb, sl, sr = max(0.0, st), max(0.0, sb), max(0.0, sl), max(0.0, sr)
    tm = max(st, sb, sl, sr)
    ax, ay = max(0.5, (sl + sr) / 2), max(0.5, (st + sb) / 2)
    ox, oy, sm = _iround((sr - sl) / 2), _iround((sb - st) / 2), min(ax, ay)
    return _outline_alpha(a, tm, blur, ax, ay, ox, oy, sm)


def _outline_alpha(a, t, blur, ax, ay, ox, oy, sm):
    pad = int(math.ceil(t + blur * 3)) + 2
    A = np.pad(a.astype(np.float32), pad)
    fg = A >= 0.5
    if t < 0.05 or not fg.any():
        return None, pad
    inner = fg.copy()
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            inner[1:-1, 1:-1] &= fg[1 + dy:fg.shape[0] - 1 + dy, 1 + dx:fg.shape[1] - 1 + dx]
    dn = _edt(~fg, t + 1, ax, ay)
    sh = np.full(dn.shape, 1e10, dtype=np.float64)
    Hh, Ww = dn.shape
    ys0, ys1, xs0, xs1 = max(0, oy), Hh + min(0, oy), max(0, ox), Ww + min(0, ox)
    sh[ys0:ys1, xs0:xs1] = dn[ys0 - oy:ys1 - oy, xs0 - ox:xs1 - ox]
    B = np.where(inner, 0.0, np.clip((1 - sh) * sm + 0.5, 0, 1))
    if blur > 0.3:
        B = np.asarray(Image.fromarray((B * 255 + 0.5).astype(np.uint8), "L").filter(ImageFilter.GaussianBlur(blur)), dtype=np.float32) / 255
    return B.astype(np.float32), pad


def inner_alpha(a, t, blur):
    if t < 0.05:
        return None
    obj = np.pad(a >= 0.5, 1, constant_values=False)
    if not obj.any():
        return None
    try:
        from scipy.ndimage import distance_transform_edt
        d = distance_transform_edt(obj)[1:-1, 1:-1]
        B = np.clip(t + 1 - d, 0.0, 1.0) * a
    except Exception:  # noqa: BLE001
        er = Image.fromarray((obj[1:-1, 1:-1] * 255).astype(np.uint8), "L").filter(ImageFilter.MinFilter(2 * int(math.ceil(t)) + 1))
        B = np.clip(a - np.asarray(er, dtype=np.float32) / 255.0, 0.0, 1.0)
    if blur > 0.3:
        B = np.asarray(Image.fromarray(np.clip(B * 255, 0, 255).astype(np.uint8), "L").filter(ImageFilter.GaussianBlur(blur)), dtype=np.float32) / 255.0 * a
    return B.astype(np.float32)


def with_outline(im, t, blur, rgb, alpha, inner=None):
    if inner:
        Bi = inner_alpha(np.asarray(im.getchannel("A"), dtype=np.float32) / 255, inner[0], inner[1])
        if Bi is not None:
            lay = np.zeros(Bi.shape + (4,), dtype=np.uint8)
            lay[..., 0], lay[..., 1], lay[..., 2] = inner[2]
            lay[..., 3] = np.clip(Bi * inner[3] * 255 + 0.5, 0, 255).astype(np.uint8)
            im = im.copy()
            im.alpha_composite(Image.fromarray(lay, "RGBA"))
    B, pad = outline_alpha(np.asarray(im.getchannel("A"), dtype=np.float32) / 255, t, blur) if max(t) >= 0.05 else (None, 0)
    if B is None:
        return im
    out = np.zeros(B.shape + (4,), dtype=np.uint8)
    out[..., 0], out[..., 1], out[..., 2] = rgb
    out[..., 3] = np.clip(B * alpha * 255 + 0.5, 0, 255).astype(np.uint8)
    o = Image.fromarray(out, "RGBA")
    o.alpha_composite(im, (pad, pad))
    return o


def outline_of(o, H):
    ol = o.get("ol")
    if o.get("kind") not in ("image", "video", "shape") or not isinstance(ol, dict) or not ol.get("on"):
        return None
    w = _f(ol.get("w"), 0.01)
    sides = tuple(_cl(_f(ol.get(k), w), 0.0, 0.2) * H for k in ("t", "b", "l", "r"))
    iw = _cl(_f(ol.get("iw"), 0.0), 0.0, 0.2) * H
    inner = (iw, _cl(_f(ol.get("ib"), 0.0), 0.0, 0.1) * H, _rgb(ol.get("ic") or "#ffffff"), _cl(_f(ol.get("ia"), 1.0), 0.0, 1.0)) if iw >= 0.05 else None
    if max(sides) < 0.05 and not inner:
        return None
    return sides, _cl(_f(ol.get("blur"), 0.0), 0.0, 0.1) * H, _rgb(ol.get("color") or "#ffffff"), _cl(_f(ol.get("alpha"), 1.0), 0.0, 1.0), inner


def edge_blur_px(edge, w, h):
    return max(0.5, min(3.0, max(0.0, _f(edge.get("amt"), 1.0))) * 0.025 * min(w, h))


def vis_rect(cx, cy, w, h, tr):
    def v(k):
        return _cl(_f(tr.get(k), 0.5), -0.5, 5.0)
    x0, y0 = cx - w / 2 - v("visL") * w, cy - h / 2 - v("visT") * h
    x1, y1 = max(x0, cx + w / 2 + v("visR") * w), max(y0, cy + h / 2 + v("visB") * h)
    return x0, y0, x1, y1, min(_cl(_f(tr.get("visF"), 0.0), 0.0, 1.0) * min(w, h), (x1 - x0) / 2, (y1 - y0) / 2)


def _vis_alpha(vis, x, y, w, h):
    x0, y0, x1, y1, f = vis
    X = np.arange(x, x + w, dtype=np.float32) + 0.5
    Y = np.arange(y, y + h, dtype=np.float32) + 0.5
    if f > 0.5:
        mx = np.clip((X - x0) / f, 0, 1) * np.clip((x1 - X) / f, 0, 1)
        my = np.clip((Y - y0) / f, 0, 1) * np.clip((y1 - Y) / f, 0, 1)
    else:
        mx = ((X >= x0) & (X < x1)).astype(np.float32)
        my = ((Y >= y0) & (Y < y1)).astype(np.float32)
    return my[:, None] * mx[None, :]


def draw_item(canvas, img, cx, cy, w, h, rot=0.0, opacity=1.0, masks=(), dip=None, edge=None, blur=0.0, outline=None, blend=None, vis=None):
    w, h = int(round(w)), int(round(h))
    if w < 1 or h < 1 or opacity <= 0.001:
        return
    im = img if img.size == (w, h) else img.resize((w, h), Image.BILINEAR)
    if edge:
        im = apply_edge(im if im.mode == "RGBA" else im.convert("RGBA"), edge)
    ms = [m for m in masks if m is not None]
    if ms or dip:
        a = np.asarray(im, dtype=np.float32).copy()
        for m in ms:
            a[..., 3] *= m
        if dip:
            amt, col = dip
            a[..., :3] = a[..., :3] * (1 - amt) + np.array(col, dtype=np.float32) * amt
        im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), "RGBA")
    if outline:
        im = with_outline(im if im.mode == "RGBA" else im.convert("RGBA"), *outline)
    im = _alpha(im if im.mode == "RGBA" else im.convert("RGBA"), opacity)
    if blur > 0.3:
        pad = int(math.ceil(blur * 3))
        big = Image.new("RGBA", (im.width + 2 * pad, im.height + 2 * pad), (0, 0, 0, 0))
        big.paste(im, (pad, pad))
        im = big.filter(ImageFilter.GaussianBlur(blur))
    if abs(rot) > 0.01:
        im = im.rotate(-rot, resample=Image.BICUBIC, expand=True)
    px, py = int(round(cx - im.width / 2)), int(round(cy - im.height / 2))
    if vis is not None:
        a = np.asarray(im, dtype=np.float32).copy()
        a[..., 3] *= _vis_alpha(vis, px, py, im.width, im.height)
        im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), "RGBA")
    _paste_clip(canvas, im, px, py, blend)


_WRAP_TOKEN = re.compile(r"[ \t]+|[A-Za-z0-9'’\-.,:;!?%&@#/_()\[\]]+|.")


def wrap_lines(text, font, max_w):
    out = []
    for para in str(text).split("\n"):
        if max_w <= 0:
            out.append(para)
            continue
        line = ""
        for tk in _WRAP_TOKEN.findall(para):
            if tk.isspace():
                if line:
                    line += tk
                continue
            if font.getlength(line + tk) <= max_w or not line.strip():
                if font.getlength(tk) > max_w:
                    for ch in tk:
                        if line.strip() and font.getlength(line + ch) > max_w:
                            out.append(line.rstrip())
                            line = ""
                        line += ch
                else:
                    line += tk
            else:
                out.append(line.rstrip())
                line = tk
                if font.getlength(tk) > max_w:
                    line = ""
                    for ch in tk:
                        if line and font.getlength(line + ch) > max_w:
                            out.append(line)
                            line = ""
                        line += ch
        out.append(line.rstrip())
    return out


def text_lines(o, font, W):
    raw = str(o.get("text") or "")
    wrap = _f(o.get("wrap"), 0)
    if wrap > 0:
        wr = o.get("wrapped")
        if isinstance(wr, str) and wr.replace("\n", "").replace(" ", "") == raw.replace("\n", "").replace(" ", ""):
            return wr.split("\n")
        if W:
            return wrap_lines(raw, font, wrap * W)
    return raw.split("\n")


def _erode(a, r):
    if r <= 0:
        return a
    try:
        from scipy.ndimage import distance_transform_edt
        d = distance_transform_edt(a >= 0.5)
        return np.minimum(np.clip(d - r, 0.0, 1.0), a).astype(np.float32)
    except Exception:  # noqa: BLE001
        im = Image.fromarray(np.clip(a * 255, 0, 255).astype(np.uint8), "L").filter(ImageFilter.MinFilter(2 * int(math.ceil(r)) + 1))
        return np.asarray(im, dtype=np.float32) / 255.0


def _tf_mask(m, it, sx, sy):
    tf = it.get("tf")
    if not tf:
        return m
    sc = max(1e-3, _f(tf.get("sc"), 1.0))
    th = math.radians(_f(tf.get("rot"), 0.0))
    c, sn = math.cos(th), math.sin(th)
    cx, cy = it["cx"] + sx, it["cy"] + sy
    tx, ty = cx + _f(tf.get("dx"), 0.0), cy + _f(tf.get("dy"), 0.0)
    a, b, d, e = c / sc, sn / sc, -sn / sc, c / sc
    return m.transform(m.size, Image.AFFINE, (a, b, cx - a * tx - b * ty, d, e, cy - d * tx - e * ty), resample=Image.BILINEAR)


def _text_masks(size, font, items, r, sx=0.0, sy=0.0, erode=0.0, alpha=True, only=None):
    IW, IH = size
    if not any(it.get("tf") for it in items) and not erode and only is None:
        m = Image.new("L", (IW, IH), 0)
        d = ImageDraw.Draw(m)
        for it in items:
            d.text((it["x"] + sx, it["y"] + sy), it["s"], font=font, fill=255, anchor="ls", stroke_width=int(r), stroke_fill=255)
        return np.asarray(m, dtype=np.float32) / 255.0
    keep = np.ones((IH, IW), np.float32)
    for it in items:
        op = min(1.0, max(0.0, _f((it.get("tf") or {}).get("op"), 1.0)))
        if op <= 0.001 or (only is not None and not only(it)):
            continue
        m = Image.new("L", (IW, IH), 0)
        ImageDraw.Draw(m).text((it["x"] + sx, it["y"] + sy), it["s"], font=font, fill=255, anchor="ls", stroke_width=int(r), stroke_fill=255)
        if erode:
            m = Image.fromarray(np.clip(_erode(np.asarray(m, dtype=np.float32) / 255.0, erode) * 255, 0, 255).astype(np.uint8), "L")
        tf = it.get("tf") or {}
        if tf.get("clips"):
            bx, by, bw, bh = it["box"]
            x0, y0, w0, h0 = int(round(bx + sx)), int(round(by + sy)), max(1, int(round(bw))), max(1, int(round(bh)))
            keep_box = np.zeros((IH, IW), np.float32)
            mk = np.ones((h0, w0), np.float32)
            for tr, q in tf["clips"]:
                cm = trans_mask(tr, q, w0, h0)
                if cm is not None:
                    mk *= cm
            ax0, ay0, ax1, ay1 = max(0, x0), max(0, y0), min(IW, x0 + w0), min(IH, y0 + h0)
            if ax1 > ax0 and ay1 > ay0:
                keep_box[ay0:ay1, ax0:ax1] = mk[ay0 - y0:ay1 - y0, ax0 - x0:ax1 - x0]
            m = Image.fromarray(np.clip(np.asarray(m, dtype=np.float32) * keep_box, 0, 255).astype(np.uint8), "L")
        m = _tf_mask(m, it, sx, sy)
        if _f(tf.get("blur"), 0.0) > 0.3:
            m = m.filter(ImageFilter.GaussianBlur(_f(tf.get("blur"), 0.0)))
        keep *= 1.0 - (op if alpha else 1.0) * (np.asarray(m, dtype=np.float32) / 255.0)
    return 1.0 - keep


def text_image(o, H, font_path, size=None, reveal=None, W=None, fx=None):
    text = str(o.get("text") or "")
    if not text.strip():
        return None
    px = max(6, int(round(_f(size if size is not None else o.get("size"), 0.08) * H)))
    font = load_font(o.get("font"), px, font_path)
    sw = max(0, int(round(_f(o.get("strokeWidth"), 0.08) * px)))
    sdx, sdy = _f(o.get("strokeDx"), 0) * px, _f(o.get("strokeDy"), 0) * px
    sa = min(1.0, max(0.0, _f(o.get("strokeAlpha"), 1.0)))
    sb = max(0.0, _f(o.get("strokeBlur"), 0)) * px
    gap = int(round(min(1.0, max(-1.0, _f(o.get("strokeGap"), 0))) * px)) if sw > 0 else 0
    front = sw > 0 and bool(o.get("strokeFront"))
    fa = min(1.0, max(0.0, _f(o.get("colorA"), 1.0)))
    ow = max(0, sw + gap)
    inner = gap - sw if front else gap
    in_front = front or gap < 0
    spacing = int(px * 0.2)
    lines = text_lines(o, font, W)
    try:
        asc, desc = font.getmetrics()
    except Exception:  # noqa: BLE001
        asc, desc = int(px * 0.88), int(px * 0.24)
    line_h = asc + desc + spacing
    widths = [font.getlength(l) for l in lines]
    align = str(o.get("align") or "center")
    # 折り返しの幅を決めた文字は、その幅の箱のまま置く(プレビューと同じ場所にする)
    box_w = _f(o.get("wrap"), 0) * W * px / max(1.0, _f(o.get("size"), 0.08) * H) if _f(o.get("wrap"), 0) > 0 and W else 0.0
    tw = max(widths + [1.0, box_w]) + 2 * ow
    th = len(lines) * line_h - spacing + 2 * ow
    ba = _f(o.get("bgAlpha"), 0)
    padx, pady = _f(o.get("bgPadX"), 0.3) * px, _f(o.get("bgPadY"), 0.3) * px
    bgx, bgy = _f(o.get("bgOffX"), 0) * px, _f(o.get("bgOffY"), 0) * px
    ex = tw / 2 + abs(sdx) + 2 + sb * 3
    ey = th / 2 + abs(sdy) + 2 + sb * 3
    if ba > 0:
        ex = max(ex, tw / 2 + padx + abs(bgx) + 2)
        ey = max(ey, th / 2 + pady + abs(bgy) + 2)
    if fx is not None:
        ex, ey = ex + 2 * px, ey + 2 * px
    IW, IH = int(np.ceil(ex * 2)), int(np.ceil(ey * 2))
    cx, cy = IW / 2, IH / 2
    layer = Image.new("RGBA", (IW, IH), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    if ba > 0:
        box = (cx - tw / 2 - padx + bgx, cy - th / 2 - pady + bgy, cx + tw / 2 + padx + bgx, cy + th / 2 + pady + bgy)
        rad = min(1.0, max(0.0, _f(o.get("bgRadius"), 0))) * min(box[2] - box[0], box[3] - box[1]) / 2
        col = (*_rgb(o.get("bg"), (0, 0, 0)), int(255 * min(1, ba)))
        if rad >= 1:
            d.rounded_rectangle(box, radius=rad, fill=col)
        else:
            d.rectangle(box, fill=col)
    total = sum(len(l) for l in lines)
    k = total if reveal is None else int(math.floor(min(1.0, max(0.0, reveal)) * total + 1e-9))
    top = cy - th / 2 + ow
    shown = []
    for i, l in enumerate(lines):
        n = max(0, min(len(l), k))
        k -= len(l)
        if align == "left":
            lx = cx - tw / 2 + ow
        elif align == "right":
            lx = cx + tw / 2 - ow - widths[i]
        else:
            lx = cx - widths[i] / 2
        shown.append((lx, top + i * line_h + asc, l[:n]))
    fill = (*_rgb(o.get("color")), 255)
    stroke = _rgb(o.get("stroke"), (0, 0, 0))
    shadow = abs(sdx) > 0.5 or abs(sdy) > 0.5 or sb > 0.3
    if gap != 0 or front or fx is not None or fa < 0.999:
        items = []
        for x, y, l in shown:
            if not l:
                continue
            if fx is None:
                items.append({"s": l, "x": x, "y": y})
                continue
            pre = ""
            for ch in l:
                if not ch.isspace():
                    xx, cw = x + font.getlength(pre), font.getlength(ch)
                    items.append({"s": ch, "x": xx, "y": y, "w": cw, "h": asc + desc, "cx": xx + cw / 2, "cy": y + (desc - asc) / 2,
                                  "box": (xx - ow, y - asc - ow, cw + 2 * ow, asc + desc + 2 * ow)})
                pre += ch
        if fx is not None:
            for i, it in enumerate(items):
                it["tf"] = fx(i, len(items), it)
        size_ = (IW, IH)
        fa_ = _text_masks(size_, font, items, 0)
        if sw > 0 or shadow:
            shape = lambda r: _text_masks(size_, font, items, r, sdx, sdy) if r >= 0 else _text_masks(size_, font, items, 0, sdx, sdy, erode=-r)  # noqa: E731
            sa_ = shape(sw + gap)
            if in_front or gap > 0 or fa < 0.999:
                sa_ *= 1.0 - shape(inner)
            elif fx is not None:
                sa_ *= 1.0 - _text_masks(size_, font, items, 0, alpha=False, only=lambda it: _f((it.get("tf") or {}).get("op"), 1.0) < 0.999)
            sl = Image.new("RGBA", size_, (*stroke, 0))
            sl.putalpha(Image.fromarray(np.clip(sa_ * 255, 0, 255).astype(np.uint8), "L"))
            if sb > 0.3:
                sl = sl.filter(ImageFilter.GaussianBlur(sb))
            sl = _alpha(sl, sa)
        else:
            sl = None
        fl = Image.new("RGBA", size_, fill[:3] + (0,))
        fl.putalpha(Image.fromarray(np.clip(fa_ * fa * 255, 0, 255).astype(np.uint8), "L"))
        if sl is not None and not in_front:
            layer.alpha_composite(sl)
        layer.alpha_composite(fl)
        if sl is not None and in_front:
            layer.alpha_composite(sl)
        return layer
    if (sw > 0 or shadow) and (shadow or sa < 0.999):
        sl = Image.new("RGBA", (IW, IH), (0, 0, 0, 0))
        sd = ImageDraw.Draw(sl)
        for x, y, l in shown:
            if l:
                sd.text((x + sdx, y + sdy), l, font=font, fill=(*stroke, 255), anchor="ls", stroke_width=sw, stroke_fill=(*stroke, 255))
        if sb > 0.3:
            sl = sl.filter(ImageFilter.GaussianBlur(sb))
        layer.alpha_composite(_alpha(sl, sa))
        for x, y, l in shown:
            if l:
                d.text((x, y), l, font=font, fill=fill, anchor="ls")
    else:
        for x, y, l in shown:
            if l:
                d.text((x, y), l, font=font, fill=fill, anchor="ls", stroke_width=sw, stroke_fill=(*stroke, 255))
    return layer


def draw_text(canvas, o, W, H, font_path):
    im = text_image(o, H, font_path)
    if im is not None:
        draw_item(canvas, im, _f(o.get("x"), 0.5) * W, _f(o.get("y"), 0.85) * H, im.width, im.height, 0, _f(o.get("opacity"), 1))


def paste_rgba(canvas, img, o, W, H):
    x, y, w, h = _box(o, W, H)
    draw_item(canvas, img.convert("RGBA"), x + w / 2, y + h / 2, w, h, 0, _f(o.get("opacity"), 1))


BUILTIN_TEXT_STYLES = [
    ("白文字・黒縁(標準)", {"color": "#ffffff", "stroke": "#000000", "strokeWidth": 0.08, "strokeDx": 0, "strokeDy": 0, "strokeAlpha": 1, "bgAlpha": 0}),
    ("黄色・黒縁(バラエティ)", {"color": "#ffe600", "stroke": "#000000", "strokeWidth": 0.12, "strokeDx": 0, "strokeDy": 0, "strokeAlpha": 1, "bgAlpha": 0}),
    ("白文字・右下に影", {"color": "#ffffff", "stroke": "#000000", "strokeWidth": 0.05, "strokeDx": 0.06, "strokeDy": 0.06, "strokeAlpha": 0.6, "strokeBlur": 0.04, "bgAlpha": 0}),
    ("黒文字・白縁", {"color": "#111111", "stroke": "#ffffff", "strokeWidth": 0.1, "strokeDx": 0, "strokeDy": 0, "strokeAlpha": 1, "bgAlpha": 0}),
    ("字幕(半透明の黒帯)", {"color": "#ffffff", "stroke": "#000000", "strokeWidth": 0, "bg": "#000000", "bgAlpha": 0.55,
                     "bgPadX": 0.5, "bgPadY": 0.2, "bgOffX": 0, "bgOffY": 0, "bgRadius": 0.35}),
    ("ニュース風(青帯)", {"color": "#ffffff", "stroke": "#000000", "strokeWidth": 0, "bg": "#1450a0", "bgAlpha": 0.9,
                    "bgPadX": 0.6, "bgPadY": 0.25, "bgOffX": 0, "bgOffY": 0}),
    ("強調(赤・白縁)", {"color": "#ff2a2a", "stroke": "#ffffff", "strokeWidth": 0.12, "strokeDx": 0, "strokeDy": 0, "strokeAlpha": 1, "bgAlpha": 0}),
    ("かわいい(白・ピンク縁)", {"color": "#ffffff", "stroke": "#ff6fb5", "strokeWidth": 0.14, "strokeDx": 0, "strokeDy": 0, "strokeAlpha": 1, "bgAlpha": 0}),
    ("ネオン(水色・青い光)", {"color": "#e6ffff", "stroke": "#0a6cff", "strokeWidth": 0.15, "strokeDx": 0, "strokeDy": 0, "strokeAlpha": 1,
                       "strokeBlur": 0.07, "bgAlpha": 0}),
    ("映画字幕(薄い黄・細い縁)", {"color": "#fff4b0", "stroke": "#000000", "strokeWidth": 0.04, "strokeDx": 0, "strokeDy": 0, "strokeAlpha": 1, "bgAlpha": 0}),
    ("見出し(白・大きな影)", {"color": "#ffffff", "stroke": "#000000", "strokeWidth": 0.1, "strokeDx": 0.05, "strokeDy": 0.08, "strokeAlpha": 0.85, "strokeBlur": 0.05,
                      "bgAlpha": 0, "size": 0.12}),
    ("テロップ(黒帯・黄色文字)", {"color": "#ffd800", "stroke": "#000000", "strokeWidth": 0, "bg": "#000000", "bgAlpha": 0.8,
                       "bgPadX": 0.6, "bgPadY": 0.25, "bgOffX": 0, "bgOffY": 0, "bgRadius": 1}),
]


def text_style_list():
    from . import store
    user, hidden = store.text_styles()
    return {"builtin": [{"name": n, "style": st} for n, st in BUILTIN_TEXT_STYLES if n not in hidden],
            "user": [{"name": n, "style": st} for n, st in user.items()], "hidden": hidden}


WATERMARK_DIR = "cca_watermarks"
WM_TAG = "cca_wm"


def watermark_dir():
    d = os.path.join(os.path.dirname(user_font_dir()), "watermarks")
    os.makedirs(d, exist_ok=True)
    old = os.path.join(folder_paths.get_input_directory(), WATERMARK_DIR)
    if os.path.isdir(old):
        import shutil
        for f in os.listdir(old):
            src, dst = os.path.join(old, f), os.path.join(d, f)
            if os.path.isfile(src) and not os.path.exists(dst):
                try:
                    shutil.move(src, dst)
                except OSError:
                    pass
        try:
            os.rmdir(old)
        except OSError:
            pass
    return d


def _watermark_path(name):
    d = watermark_dir()
    p = os.path.abspath(os.path.join(d, os.path.basename(str(name or "").replace("\\", "/"))))
    if os.path.dirname(p) != os.path.abspath(d) or not os.path.isfile(p):
        raise ValueError(tr("ファイルが見つかりません: {name}", name=name))
    return p


def watermark_value(name):
    return f"{name} [{WM_TAG}]"


def watermark_list():
    d = watermark_dir()
    items = []
    for f in os.listdir(d):
        if f.lower().endswith(IMAGE_EXTS) and os.path.isfile(os.path.join(d, f)):
            items.append((os.path.getmtime(os.path.join(d, f)), f))
    return [{"name": f, "value": watermark_value(f)} for _, f in sorted(items, reverse=True)]


def watermark_save(data, filename):
    import io
    try:
        im = Image.open(io.BytesIO(data))
        im.load()
    except Exception as e:  # noqa: BLE001
        raise ValueError(tr("画像として読めませんでした: {error}", error=e)) from e
    stem = re.sub(r"[\\/:*?\"<>|]", "_", os.path.splitext(os.path.basename(filename or "watermark"))[0]).strip() or "watermark"
    d = watermark_dir()
    name, n = f"{stem}.png", 1
    while os.path.exists(os.path.join(d, name)):
        name = f"{stem}_{n}.png"
        n += 1
    im.convert("RGBA").save(os.path.join(d, name), "PNG")
    return {"name": name, "value": watermark_value(name)}


def watermark_delete(name):
    d = watermark_dir()
    p = os.path.abspath(os.path.join(d, os.path.basename(str(name or ""))))
    if os.path.dirname(p) != os.path.abspath(d) or not os.path.isfile(p):
        raise ValueError(tr("透かしが見つかりません: {name}", name=name))
    os.remove(p)
    return True


BG_COLORS = {"black": (0, 0, 0, 255), "white": (255, 255, 255, 255), "transparent": (0, 0, 0, 0)}
FORMATS = {"mp4": ".mp4", "webm": ".webm", "webp": ".webp", "gif": ".gif", "mp3": ".mp3", "wav": ".wav"}
AUDIO_ONLY = ("mp3", "wav")


def clip_len(c):
    return (c["out"] - c["in"]) / max(0.01, _f(c.get("speed"), 1.0))


def check_project(p):
    clips = [c for c in (p.get("clips") or []) if c.get("src")]
    overlays = [o for o in (p.get("overlays") or []) if _f(o.get("end"), 0) > _f(o.get("start"), 0)]
    if not clips and not overlays and not any(a.get("src") for a in (p.get("audios") or []) if isinstance(a, dict)):
        raise ValueError(tr("つなげる動画がありません"))
    for c in clips:
        c["in"] = max(0.0, float(c.get("in", 0)))
        c["out"] = float(c.get("out", c["in"] + 1))
        c["speed"] = min(16.0, max(0.05, _f(c.get("speed"), 1.0)))
        if c["out"] - c["in"] < 0.002:
            raise ValueError(tr("短すぎる動画があります(0.04 秒以上にしてください)"))
    W, H = [int(v) for v in (p.get("size") or [0, 0])]
    W, H = max(16, min(MAX_SIDE, W - W % 2)), max(16, min(MAX_SIDE, H - H % 2))
    fps = max(1.0, min(120.0, float(p.get("fps") or 24)))
    return clips, W, H, fps


def audio_items(p, clips, starts, overlays):
    out = []
    if isinstance(p.get("audios"), list):
        for a in p["audios"]:
            if not a.get("src") or a.get("mute") or _f(a.get("volume"), 1) <= 0:
                continue
            a_in, a_out = max(0.0, _f(a.get("in"), 0)), _f(a.get("out"), 0)
            if a_out - a_in < 0.01:
                continue
            out.append((full_path(a["src"]), a_in, a_out - a_in, max(0.0, _f(a.get("start"), 0)),
                        min(16.0, max(0.05, _f(a.get("speed"), 1))), _f(a.get("volume"), 1), a.get("keepPitch", True) is not False,
                        max(0.0, _f(a.get("fadeIn"), 0)), max(0.0, _f(a.get("fadeOut"), 0)), volume_keys(a.get("vkf"), a.get("vkEase")), a.get("fx") if isinstance(a.get("fx"), dict) else None))
    else:
        for c, s in zip(clips, starts):
            if _f(c.get("volume"), 1) > 0:
                out.append((full_path(c["src"]), c["in"], c["out"] - c["in"], s, c.get("speed", 1.0), _f(c.get("volume"), 1), True, 0, 0, None, None))
    for o in overlays:
        if o.get("kind") == "video" and o.get("audio") and _f(o.get("volume"), 1) > 0:
            sp = min(16.0, max(0.05, _f(o.get("speed"), 1)))
            d = (_f(o.get("end"), 0) - _f(o.get("start"), 0)) * sp
            out.append((full_path(o["src"]), _f(o.get("in"), 0), d, _f(o.get("start"), 0), sp, _f(o.get("volume"), 1), True, 0, 0, None, None))
    return out


def volume_keys(vkf, ease=None):
    if not isinstance(vkf, list):
        return None
    ks = sorted((max(0.0, _f(k.get("t"), 0)), min(4.0, max(0.0, _f(k.get("v"), 1)))) for k in vkf if isinstance(k, dict))
    return (ks, ease or "smooth") if ks else None


def volume_env(ts, keys):
    ks, mode = keys
    kt = np.array([k[0] for k in ks], dtype=np.float64)
    kv = np.array([k[1] for k in ks], dtype=np.float64)
    if len(ks) == 1:
        return np.full(ts.shape, kv[0], dtype=np.float32)
    i = np.clip(np.searchsorted(kt, ts, side="right") - 1, 0, len(ks) - 2)
    t0, t1 = kt[i], kt[i + 1]
    q = np.clip((ts - t0) / np.maximum(t1 - t0, 1e-6), 0.0, 1.0)
    q = q if mode == "linear" else q * q if mode == "in" else 1 - (1 - q) ** 2 if mode == "out" else q * q * (3 - 2 * q)
    return (kv[i] + (kv[i + 1] - kv[i]) * q).astype(np.float32)


def mix_audio(items, total):
    n = int(round(total * AUDIO_RATE))
    mix = np.zeros((2, n), dtype=np.float32)
    ends = {}
    for path, a_in, a_len, *_ in items:
        ends[path] = max(ends.get(path, 0.0), a_in + a_len + 0.2)
    decoded = {}
    for path, a_in, a_len, start, speed, vol, keep, fin, fout, keys, fx in items:
        if path not in decoded:
            decoded[path] = _decode_audio(path, ends[path])
        a = read_audio(path, a_in, a_len, 1.0, decoded[path])
        a = stretch_audio(a, speed, keep)
        m = a.shape[1]
        env = volume_env(np.arange(m, dtype=np.float64) / AUDIO_RATE, keys) if keys and m else np.full(m, vol, dtype=np.float32)
        if fin > 0:
            k = min(m, int(fin * AUDIO_RATE))
            env[:k] *= np.linspace(0, 1, k, dtype=np.float32)
        if fout > 0:
            k = min(m, int(fout * AUDIO_RATE))
            env[m - k:] *= np.linspace(1, 0, k, dtype=np.float32)
        if fx and m and (fx_on(fx) or fx.get("norm")):
            # プレビューと同じ順番: 音量(1倍まで) → 効果 → 1倍を超える分
            level = 1.0
            if fx.get("norm"):
                ref = audio_fx(a, fx)
                pk = float(np.max(np.abs(ref))) if ref.size else 0.0
                level = 0.95 / pk if pk > 1e-4 else 1.0
            a = audio_fx(a, fx, np.minimum(env, 1.0))
            boost = np.maximum(env, 1.0)
            boost = np.concatenate([boost, np.full(a.shape[1] - m, boost[-1], dtype=np.float32)])
            a = a * (boost * level)[None, :].astype(np.float32)
        else:
            a = a * env[None, :]
        m = a.shape[1]
        o0 = int(round(start * AUDIO_RATE))
        if o0 >= n:
            continue
        seg = a[:, :n - o0]
        mix[:, o0:o0 + seg.shape[1]] += seg
    np.clip(mix, -1.0, 1.0, out=mix)
    return mix


def _webp_alpha_flag(path):
    try:
        with open(path, "rb") as f:
            data = bytearray(f.read())
    except OSError:
        return
    if data[:4] != b"RIFF" or data[8:12] != b"WEBP" or data[12:16] != b"VP8X":
        return
    if b"ALPH" in data:
        data[20] |= 0x10
    pos = 12
    while pos + 8 <= len(data):
        tag = bytes(data[pos:pos + 4])
        size = int.from_bytes(data[pos + 4:pos + 8], "little")
        body = pos + 8
        if tag == b"ANIM" and size >= 6:
            data[body:body + 4] = b"\x00\x00\x00\x00"
        elif tag == b"ANMF" and size >= 16:
            data[body + 15] |= 0x03
        pos = body + size + (size & 1)
    try:
        with open(path, "wb") as f:
            f.write(bytes(data))
    except OSError:
        pass


class _Writer:

    def __init__(self, path, fmt, W, H, fps, audio, opts):
        self.fmt, self.W, self.H, self.path = fmt, W, H, path
        self.rate = Fraction(int(round(fps))) if abs(fps - round(fps)) < 1e-3 else Fraction(int(round(fps * 1000)), 1000)
        self.gif = []
        self.fps = fps
        self.opts = opts
        self.out = None
        self.as_ = None
        if fmt == "gif":
            return
        if fmt == "webp":
            self.out = av.open(path, mode="w", format="webp", options={"loop": str(int(opts.get("loop", 0)))})
            self.vs = self.out.add_stream("libwebp", rate=self.rate)
            lossless = bool(opts.get("lossless"))
            self.vs.pix_fmt = "bgra" if lossless else "yuva420p"
            self.vs.options = {"lossless": "1" if lossless else "0", "quality": str(int(opts.get("quality", 85)))}
        elif fmt == "webm":
            self.out = av.open(path, mode="w")
            self.vs = self.out.add_stream("libvpx-vp9", rate=self.rate)
            self.vs.pix_fmt = "yuva420p"
            self.vs.options = {"crf": "30", "b:v": "0", "auto-alt-ref": "0", "deadline": "good", "cpu-used": "4"}
            if audio is not None:
                self.as_ = self.out.add_stream("libopus", rate=AUDIO_RATE)
                self.as_.layout = "stereo"
        else:
            self.out = av.open(path, mode="w")
            self.vs = self.out.add_stream("libx264", rate=self.rate)
            self.vs.pix_fmt = "yuv420p"
            self.vs.options = {"crf": "18", "preset": "medium"}
            if audio is not None:
                self.as_ = self.out.add_stream("aac", rate=AUDIO_RATE)
                self.as_.layout = "stereo"
        self.vs.width, self.vs.height = W, H

    def frame(self, n, canvas):
        if self.fmt == "gif":
            a = np.asarray(canvas)
            rgb = Image.fromarray(np.ascontiguousarray(a[:, :, :3]), "RGB")
            p = rgb.quantize(colors=255, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
            idx = np.asarray(p).copy()
            idx[a[:, :, 3] < 128] = 255
            pal = (p.getpalette() or [])[:765]
            pal += [0] * (768 - len(pal))
            q = Image.fromarray(idx.astype(np.uint8), "P")
            q.putpalette(pal)
            q.info["transparency"] = 255
            self.gif.append(q)
            return
        if self.fmt == "mp4":
            vf = av.VideoFrame.from_ndarray(np.asarray(canvas.convert("RGB")), format="rgb24")
        else:
            vf = av.VideoFrame.from_ndarray(np.asarray(canvas), format="rgba").reformat(format=self.vs.pix_fmt)
        vf.pts, vf.time_base = n, 1 / self.rate
        for pkt in self.vs.encode(vf):
            self.out.mux(pkt)

    def finish(self, mix):
        if self.fmt == "gif":
            if self.gif:
                ms = max(20, int(round(1000 / self.fps / 10)) * 10)
                self.gif[0].save(self.path, format="GIF", save_all=True, append_images=self.gif[1:], duration=ms,
                                 loop=int(self.opts.get("loop", 0)), disposal=2, transparency=255, optimize=False)
            return
        for pkt in self.vs.encode():
            self.out.mux(pkt)
        if self.as_ is not None and mix is not None:
            step = 960 if self.fmt == "webm" else 1024
            for i in range(0, mix.shape[1], step):
                chunk = np.ascontiguousarray(mix[:, i:i + step])
                if chunk.shape[1] < step and self.fmt == "webm":
                    chunk = np.concatenate([chunk, np.zeros((2, step - chunk.shape[1]), np.float32)], axis=1)
                af = av.AudioFrame.from_ndarray(chunk, format="fltp", layout="stereo")
                af.sample_rate = AUDIO_RATE
                af.pts, af.time_base = i, Fraction(1, AUDIO_RATE)
                for pkt in self.as_.encode(af):
                    self.out.mux(pkt)
            for pkt in self.as_.encode():
                self.out.mux(pkt)
        self.out.close()
        if self.fmt == "webp":
            _webp_alpha_flag(self.path)

    def abort(self):
        try:
            if self.out is not None:
                self.out.close()
        except Exception:  # noqa: BLE001
            pass


def render(project, progress=None, interrupted=None):
    p = json.loads(project) if isinstance(project, str) else dict(project)
    clips, W, H, fps = check_project(p)
    overlays = [o for o in (p.get("overlays") or []) if _f(o.get("end"), 0) > _f(o.get("start"), 0)]
    overlays.sort(key=lambda o: _f(o.get("row"), 0))
    all_overlays = overlays
    overlays = [o for o in overlays if not o.get("hidden")]
    fmt = p.get("format") if p.get("format") in FORMATS else "mp4"
    bg = BG_COLORS.get(p.get("bg"), BG_COLORS["black"])
    if fmt == "mp4" and bg[3] == 0:
        bg = BG_COLORS["black"]
    opts = p.get("export") or {}
    out_fps = _f(opts.get("fps"), 0) or fps
    out_fps = max(1.0, min(fps if fmt != "gif" else min(fps, 50.0), out_fps))
    starts, t = [], 0.0
    for c in clips:
        starts.append(t)
        t += clip_len(c)
    total = t if clips else max([_f(o.get("end"), 0) for o in all_overlays] or [0.0])
    a_all = audio_items(p, clips, starts, overlays)
    if fmt in AUDIO_ONLY or (not clips and not all_overlays):
        total = max([total] + [st + a_len / max(0.05, sp) for _, _, a_len, st, sp, *_ in a_all])
    if fmt in AUDIO_ONLY:
        if not a_all:
            raise ValueError(tr("書き出す音がありません"))
        first = next((a.get("src") for a in (p.get("audios") or []) if a.get("src")), None) or (clips[0]["src"] if clips else "audio.mp3 [output]")
        folder, fname, typ, sub = target_for(first, FORMATS[fmt], p.get("out_prefix"))
        path = os.path.join(folder, fname)
        mix = mix_audio(a_all, total)
        if progress:
            progress(1, 2)
        try:
            write_audio(path, fmt, mix, _f(opts.get("kbps"), 192) or 192)
        except BaseException:
            try:
                os.remove(path)
            except OSError:
                pass
            raise
        if progress:
            progress(2, 2)
        rel = f"{sub}/{fname}" if sub else fname
        return {"filename": fname, "subfolder": sub, "type": typ, "path": path, "value": f"{rel} [{typ}]",
                "duration": round(total, 3), "width": 0, "height": 0, "format": fmt, "audio": True}
    nframes = max(1, int(round(total * out_fps)))
    first = clips[0]["src"] if clips else next((o["src"] for o in all_overlays if o.get("src")), "video.png [output]")
    folder, fname, typ, sub = target_for(first, FORMATS[fmt], p.get("out_prefix"))
    path = os.path.join(folder, fname)
    font = find_font()
    imgs = {}
    for o in overlays:
        if o.get("kind") == "image":
            im = Image.open(full_path(o["src"]))
            arr = np.asarray(im.convert("RGBA"))
            imgs[id(o)] = to_rgba(arr, o.get("key"), use_alpha=True, sel=None if o.get("adjOff") else o.get("asel")) if (o.get("key") or {}).get("mode") in ("chroma", "ai") \
                else Image.fromarray(np.ascontiguousarray(arr), "RGBA")
            osel = None if o.get("adjOff") else o.get("asel")
            if not o.get("adjOff") and (adj_on(o.get("adj")) or sel_on(osel)) and not adj_kf_on(o):
                imgs[id(o)] = adjust_image(imgs[id(o)], o.get("adj"), osel)
    alpha_src = {}
    for it in clips + [o for o in overlays if o.get("kind") == "video"]:
        alpha_src[id(it)] = (it.get("key") or {}).get("mode") == "alpha" or ((it.get("key") or {}).get("mode") is None and video_has_alpha(full_path(it["src"])))
    mix = None
    a_items = a_all if fmt in ("mp4", "webm") else []
    if a_items:
        mix = mix_audio(a_items, nframes / out_fps)
        if not np.any(mix):
            mix = None
    wr = _Writer(path, fmt, W, H, out_fps, mix, opts)
    readers, ov_readers = {}, {}
    try:
        ci = 0
        for n in range(nframes):
            if interrupted:
                interrupted()
            tt = (n + 0.5) / out_fps
            canvas = Image.new("RGBA", (W, H), bg)
            if clips:
                while ci < len(clips) - 1 and tt >= starts[ci + 1]:
                    if ci in readers:
                        readers.pop(ci).close()
                    ci += 1
                c = clips[ci]
                local = tt - starts[ci]
                if ci not in readers:
                    readers[ci] = FrameReader(full_path(c["src"]), c["in"], alpha=alpha_src[id(c)])
                frame = readers[ci].at(c["in"] + local * c["speed"])
                if frame is not None:
                    draw_clip(canvas, c, frame, local, clip_len(c), alpha_src[id(c)])
            vis = []
            for o in overlays:
                s0, s1 = _f(o.get("start"), 0), _f(o.get("end"), 0)
                if not (s0 <= tt < s1):
                    if o.get("kind") == "video" and id(o) in ov_readers and tt >= s1:
                        ov_readers.pop(id(o)).close()
                    continue
                vis.append(o)
            bases, hide = clip_bases(vis)
            need = {id(b) for b in bases.values()}
            alphas = {}
            for o in vis:
                s0, s1 = _f(o.get("start"), 0), _f(o.get("end"), 0)
                local = tt - s0
                b = bases.get(id(o))
                target = canvas if b is None and id(o) not in need else Image.new("RGBA", (W, H), (0, 0, 0, 0))
                k = o.get("kind")
                if k in ("text", "mosaic", "shape"):
                    draw_overlay(target, o, None, local, s1 - s0, font)
                elif k == "image":
                    im_o = adjust_image(imgs[id(o)], adj_at(o, local), None if o.get("adjOff") else o.get("asel")) if adj_kf_on(o) else imgs[id(o)]
                    draw_overlay(target, o, im_o, local, s1 - s0, font)
                elif k == "video":
                    if id(o) not in ov_readers:
                        ov_readers[id(o)] = FrameReader(full_path(o["src"]), _f(o.get("in"), 0), alpha=True)
                    sp = min(16.0, max(0.05, _f(o.get("speed"), 1)))
                    f = ov_readers[id(o)].at(_f(o.get("in"), 0) + local * sp)
                    if f is not None:
                        draw_overlay(target, o, adjust_image(to_rgba(crop_arr(f, o.get("crop")), o.get("key"), use_alpha=alpha_src[id(o)], sel=None if o.get("adjOff") else o.get("asel")), adj_at(o, local), None if o.get("adjOff") else o.get("asel")), local, s1 - s0, font)
                if b is not None:
                    clip_composite(canvas, target, alphas.get(id(b)), o.get("clip"))
                elif id(o) in need:
                    alphas[id(o)] = np.asarray(target.getchannel("A"), dtype=np.float32) / 255
                    if id(o) not in hide:
                        canvas.alpha_composite(target)
            wr.frame(n, canvas)
            if progress:
                progress(n + 1, nframes)
        wr.finish(mix)
    except BaseException:
        wr.abort()
        for r in list(readers.values()) + list(ov_readers.values()):
            r.close()
        try:
            os.remove(path)
        except OSError:
            pass
        raise
    for r in list(readers.values()) + list(ov_readers.values()):
        r.close()
    rel = f"{sub}/{fname}" if sub else fname
    return {"filename": fname, "subfolder": sub, "type": typ, "path": path, "value": f"{rel} [{typ}]",
            "duration": round(nframes / out_fps, 3), "width": W, "height": H, "format": fmt, "audio": mix is not None}


def _masks(trs, key, w, h):
    return tuple(trans_mask(tr, p, int(round(w)), int(round(h))) for tr, p, _ in trs if not pc_on(tr, key))


def draw_clip(canvas, c, frame, local, length, use_alpha):
    W, H = canvas.size
    arr = crop_arr(frame, c.get("crop"))
    im = adjust_image(to_rgba(arr, c.get("key"), use_alpha, sel=None if c.get("adjOff") else c.get("asel")), adj_at(c, local), None if c.get("adjOff") else c.get("asel"))
    st = anim_state(c, ANIM_KEYS["clip"], local)
    dip, trs = trans_at(st, c, local, length, "clip")
    fit = min(W / im.width, H / im.height)
    w, h = im.width * fit * st["s"], im.height * fit * st["s"]
    cx, cy = slide_pos(st, st["x"] * W, st["y"] * H, w, h, W, H)
    cx, cy, w, h = apply_motion(st, cx, cy, w, h, W, H)
    cx, cy, w, h = apply_loop(st, c, local, cx, cy, w, h)
    masks = _masks(trs, "clip", w, h)
    draw_item(canvas, im, cx, cy, w, h, st["rot"], st["opacity"], masks, dip, edge=c.get("edge"), blur=st.get("blur", 0.0) * H)


MOSAIC_MODES = ("pixel", "blur", "fill")


def mosaic_block_px(o, W, H):
    return max(2, int(round(min(0.2, max(0.005, _f(o.get("block"), 0.03))) * min(W, H))))


def mosaic_image(canvas, o, cx, cy, w, h, rot):
    W, H = canvas.size
    w, h = max(1, int(round(w))), max(1, int(round(h)))
    mode = o.get("mosaic") if o.get("mosaic") in MOSAIC_MODES else "pixel"
    if mode == "fill":
        img = Image.new("RGBA", (w, h), (*_rgb(o.get("color"), (0, 0, 0)), 255))
    else:
        blk = mosaic_block_px(o, W, H)
        if mode == "pixel":
            sw, sh = max(1, math.ceil(w / blk)), max(1, math.ceil(h / blk))
            rw, rh, m = sw * blk, sh * blk, 0
        else:
            m = int(math.ceil(blk * 3))
            rw, rh = w + 2 * m, h + 2 * m
        th = math.radians(rot)
        c, sn = math.cos(th), math.sin(th)
        ex = abs(c) * rw / 2 + abs(sn) * rh / 2
        ey = abs(sn) * rw / 2 + abs(c) * rh / 2
        mcx, mcy = cx + (c * (rw - w) - sn * (rh - h)) / 2 - c * m + sn * m, cy + (sn * (rw - w) + c * (rh - h)) / 2 - sn * m - c * m
        over = max(0.0, ex - mcx, mcx + ex - W, ey - mcy, mcy + ey - H)
        src = canvas if canvas.mode == "RGBA" else canvas.convert("RGBA")
        pad = 0
        if over > 0:
            pad = int(min(math.ceil(over) + 2, max(W, H)))
            src = Image.fromarray(np.pad(np.asarray(src), ((pad, pad), (pad, pad), (0, 0)), mode="edge"), "RGBA")
        ox, oy = w / 2 + m, h / 2 + m
        data = (c, -sn, cx + pad - ox * c + oy * sn, sn, c, cy + pad - ox * sn - oy * c)
        region = src.transform((rw, rh), Image.AFFINE, data, resample=Image.BILINEAR).convert("RGBa")
        if mode == "pixel":
            img = region.resize((sw, sh), Image.BOX).resize((rw, rh), Image.NEAREST).crop((0, 0, w, h))
        else:
            img = region.filter(ImageFilter.GaussianBlur(blk)).crop((m, m, m + w, m + h))
        img = img.convert("RGBA")
    if o.get("shape") == "ellipse":
        mk = Image.new("L", (w, h), 0)
        ImageDraw.Draw(mk).ellipse((0, 0, w - 1, h - 1), fill=255)
        img.putalpha(ImageChops.multiply(img.getchannel("A"), mk))
    return img


def draw_overlay(canvas, o, img, local, length, font):
    W, H = canvas.size
    if o.get("kind") == "text":
        st = anim_state(o, ANIM_KEYS["text"], local)
        st.setdefault("size", _f(o.get("size"), 0.08))
    else:
        st = anim_state(o, ANIM_KEYS["media"], local)
    key = "text" if o.get("kind") == "text" else "media"
    dip, trs = trans_at(st, o, local, length, key)
    if o.get("kind") == "text":
        fx = None
        if st.get("_pc") or pc_loop(o):
            px = max(6, int(round(_f(st["size"], 0.08) * H)))
            pcs = st.get("_pc") or []
            fx = lambda i, n, it: char_fx(pcs, i, n, px, it, o, local)  # noqa: E731
        img = text_image(o, H, font, size=st["size"], reveal=st.get("_reveal"), W=W, fx=fx)
        if img is None:
            return
        w, h = img.width, img.height
        bw, bh = (w - 4 * px, h - 4 * px) if fx is not None else (w, h)
    else:
        w, h = st["w"] * W, st["h"] * H
        bw, bh = w, h
    vtr = next((tr for tr, _, _ in trs if tr.get("vis")), None)
    vis = vis_rect(st["x"] * W, st["y"] * H, bw, bh, vtr) if vtr else None
    cx, cy = slide_pos(st, st["x"] * W, st["y"] * H, w, h, W, H)
    cx, cy, w, h = apply_motion(st, cx, cy, w, h, W, H)
    cx, cy, w, h = apply_loop(st, o, local, cx, cy, w, h)
    masks = _masks(trs, key, w, h)
    if o.get("kind") in ("image", "video", "mosaic"):
        masks += (shape_mask(o.get("mask"), w, h, local),)
    if o.get("kind") == "shape":
        img = shape_image(o, w, h, H)
    edge = o.get("edge") if o.get("kind") != "text" else None
    if o.get("kind") == "mosaic":
        img = mosaic_image(canvas, o, cx, cy, w, h, st["rot"])
        if isinstance(edge, dict) and edge.get("mode") != "feather":
            edge = None
    draw_item(canvas, img, cx, cy, w, h, st["rot"], st["opacity"], masks, dip, edge=edge, blur=st.get("blur", 0.0) * H, outline=outline_of(o, H),
              blend=o.get("blend") if o.get("blend") in BLEND_MODES else None, vis=vis)


class CCAVideoEdit:
    CATEGORY = "CCA Generator"
    FUNCTION = "run"
    OUTPUT_NODE = True
    DESCRIPTION = ("動画編集の書き出し。つなげる・切り取る(時間・画面)・文字・画像・動画を重ねる・動き・トランジション・速さ・"
                   "背景を透明にする・音声の段。MP4 / WebM / WebP / GIF(PyAV と Pillow だけで処理)。")
    RETURN_TYPES = ()

    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"project": ("STRING", {"multiline": True, "default": "{}"})}}

    @classmethod
    def IS_CHANGED(cls, **kwargs):
        return float("nan")

    def run(self, project):
        import comfy.model_management as mm
        import comfy.utils
        pbar = [None]

        def progress(i, n):
            if pbar[0] is None:
                pbar[0] = comfy.utils.ProgressBar(n)
            pbar[0].update_absolute(i, n)

        info = render(project, progress=progress, interrupted=mm.throw_exception_if_processing_interrupted)
        return {"ui": {"cca_video": [info]}}


NODES = {"CCAVideoEdit": (CCAVideoEdit, "CCA 動画編集の書き出し")}

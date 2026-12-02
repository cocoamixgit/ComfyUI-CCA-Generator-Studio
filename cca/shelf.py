import json
import os
import re
import shutil
import threading
import time

from .i18n import tr
from .store import _base_dir

CONF = "shelf_dir.json"
SERIES = "_series.json"
LOOSE = "_loose"
_lock = threading.Lock()
META_KEYS = ("summary", "characters", "next", "theme", "genre", "status", "tags", "parent")
TAGS = "_tags.json"
DEFAULT_TAGS = [{"id": "main", "name": "メインストーリー", "color": "#2f6fdb"}, {"id": "side", "name": "番外編", "color": "#d9822b"},
                {"id": "draft", "name": "下書き", "color": "#7b8794"}, {"id": "writing", "name": "執筆中", "color": "#e0b400"},
                {"id": "revise", "name": "手直し中", "color": "#8a5cf6"}, {"id": "done", "name": "完成", "color": "#2f9e5b"},
                {"id": "published", "name": "公開済み", "color": "#1aa6b7"}, {"id": "hold", "name": "保留・没案", "color": "#d64550"}]


def _conf_path():
    return os.path.join(_base_dir(), CONF)


def default_root():
    return os.path.join(_base_dir(), "shelf")


def root():
    try:
        with open(_conf_path(), "r", encoding="utf-8") as f:
            p = json.load(f).get("root")
        if isinstance(p, str) and p.strip():
            return os.path.normpath(p)
    except Exception:  # noqa: BLE001
        pass
    return default_root()


def set_root(path):
    p = os.path.normpath(os.path.abspath(os.path.expanduser(str(path or "").strip().strip('"').strip("'"))))
    if not str(path or "").strip():
        with _lock:
            if os.path.exists(_conf_path()):
                os.remove(_conf_path())
        return default_root()
    if not os.path.isdir(p):
        raise ValueError(tr("フォルダが見つかりません: {p}", p=p))
    probe = os.path.join(p, ".cca_write_test")
    try:
        with open(probe, "w", encoding="utf-8") as f:
            f.write("x")
        os.remove(probe)
    except OSError as e:
        raise ValueError(tr("このフォルダには書き込めません: {p}", p=p)) from e
    with _lock, open(_conf_path() + ".tmp", "w", encoding="utf-8") as f:
        json.dump({"root": p}, f, ensure_ascii=False, indent=2)
    os.replace(_conf_path() + ".tmp", _conf_path())
    return p


def _safe(name, fallback="untitled"):
    s = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", str(name or "").strip()).strip(" .")[:60]
    return s or fallback


def _sdir(sid):
    sid = _safe(sid, LOOSE)
    return os.path.join(root(), sid)


def _read(p):
    with open(p, "r", encoding="utf-8") as f:
        return json.load(f)


def _write(p, data, indent=None):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with _lock:
        with open(p + ".tmp", "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=indent)
        os.replace(p + ".tmp", p)


PARTS = ("story", "manuscript")


def _txt_name(wid, part):
    return f"{wid}.ai.txt" if part == "story" else f"{wid}.txt"


def _old_txt_names(wid, part):
    return [f"{wid}.{part}.txt"]


def _write_work(folder, wid, w):
    out = dict(w)
    for part in PARTS:
        d = out.get(part)
        if not isinstance(d, dict) or "text" not in d:
            continue
        name = _txt_name(wid, part)
        tp = os.path.join(folder, name)
        with _lock:
            with open(tp + ".tmp", "w", encoding="utf-8", newline="") as f:
                f.write(str(d.get("text") or ""))
            os.replace(tp + ".tmp", tp)
            for old in _old_txt_names(wid, part):
                if os.path.isfile(os.path.join(folder, old)):
                    os.remove(os.path.join(folder, old))
        d = {k: v for k, v in d.items() if k != "text"}
        d["text_file"] = name
        out[part] = d
    _write(os.path.join(folder, wid + ".json"), out, indent=1)


def _with_text(folder, w):
    for part in PARTS:
        d = w.get(part)
        if isinstance(d, dict) and "text" not in d and d.get("text_file"):
            try:
                with open(os.path.join(folder, os.path.basename(str(d["text_file"]))), "r", encoding="utf-8") as f:
                    d["text"] = f.read()
            except OSError:
                d["text"] = ""
    return w


def _series_default(title=""):
    return {"cca_shelf": 1, "title": title, "author": "", "genre": "", "theme": "", "world": "", "summary": "", "characters": "", "next": "",
            "setting": None, "lorebook": [], "created": time.time(), "works": []}


def _load_series(sid):
    p = os.path.join(_sdir(sid), SERIES)
    d = _series_default()
    if os.path.isfile(p):
        d.update(_read(p))
    elif sid == LOOSE:
        d["title"] = ""
    return d


def _entry(wid, w):
    m = w.get("meta") or {}
    return {"id": wid, "title": w.get("title") or wid, "no": int(w.get("no") or 0), "summary": m.get("summary", ""), "next": m.get("next", ""),
            "chars": int(m.get("chars") or 0), "updated": float(m.get("updated") or 0), "last": str(m.get("last") or ""), "has_story": bool(w.get("story")), "has_ms": bool(w.get("manuscript")),
            "tags": [str(x) for x in (m.get("tags") or []) if x], "parent": str(m.get("parent") or "")}


def _sync(sid):
    d = _load_series(sid)
    folder = _sdir(sid)
    have = {e["id"]: e for e in d.get("works", []) if isinstance(e, dict) and e.get("id")}
    out, changed = [], False
    names = sorted(f[:-5] for f in os.listdir(folder) if f.endswith(".json") and f != SERIES) if os.path.isdir(folder) else []
    for wid in names:
        if wid in have:
            out.append(have[wid])
            continue
        try:
            out.append(_entry(wid, _read(os.path.join(folder, wid + ".json"))))
            changed = True
        except Exception:  # noqa: BLE001
            continue
    if len(out) != len(have):
        changed = True
    out.sort(key=lambda e: (e.get("no") or 0, e["id"]))
    d["works"] = out
    if changed and os.path.isdir(folder):
        _write(os.path.join(folder, SERIES), d)
    return d


def list_all():
    r = root()
    series = []
    if os.path.isdir(r):
        for name in sorted(os.listdir(r)):
            if os.path.isdir(os.path.join(r, name)) and not name.startswith("."):
                d = _sync(name)
                series.append({"id": name, "title": d.get("title") or (tr("(シリーズに入れていない話)") if name == LOOSE else name), "author": d.get("author", ""),
                               "count": len(d["works"]), "loose": name == LOOSE, "tags": d.get("tags") or []})
    return {"root": r, "default": default_root(), "exists": os.path.isdir(r), "series": series, "tags": load_tags(), "default_tags": [dict(x, name=tr(x["name"])) for x in DEFAULT_TAGS]}


def get_series(sid):
    d = _sync(sid)
    d["id"] = _safe(sid, LOOSE)
    return d


def save_series(sid, data):
    data = data or {}
    if not sid:
        base = _safe(data.get("title"), tr("新しいシリーズ"))
        sid, n = base, 2
        while os.path.exists(_sdir(sid)):
            sid, n = f"{base}_{n}", n + 1
    sid = _safe(sid, LOOSE)
    d = _load_series(sid)
    for k in ("title", "author", "genre", "theme", "world", "summary", "characters", "next"):
        if k in data:
            d[k] = str(data[k] or "")
    if isinstance(data.get("tags"), list):
        d["tags"] = [str(x) for x in data["tags"] if x]
    if "setting" in data:
        d["setting"] = data["setting"]
    if "lorebook" in data and isinstance(data["lorebook"], list):
        d["lorebook"] = data["lorebook"]
    d["updated"] = time.time()
    _write(os.path.join(_sdir(sid), SERIES), d)
    return sid


def delete_series(sid):
    d = _sync(sid)
    if d["works"]:
        raise ValueError(tr("話が残っているシリーズは消せません。先に、中の話を削除するか、別のシリーズへ移してください。"))
    p = os.path.join(_sdir(sid), SERIES)
    if os.path.isfile(p):
        os.remove(p)
    try:
        os.rmdir(_sdir(sid))
    except OSError:
        pass
    return True


def load_work(sid, wid):
    folder = _sdir(sid)
    return _with_text(folder, _read(os.path.join(folder, _safe(wid) + ".json")))


def save_work(sid, wid, part, payload):
    if part not in ("story", "manuscript"):
        raise ValueError("part")
    payload = payload or {}
    sid = _safe(sid, LOOSE)
    folder = _sdir(sid)
    os.makedirs(folder, exist_ok=True)
    s = _sync(sid)
    w = None
    if wid:
        wid = _safe(wid)
        try:
            w = load_work(sid, wid)
        except Exception:  # noqa: BLE001
            w = None
    if w is None:
        no = int(payload.get("no") or 0) or (max([e.get("no") or 0 for e in s["works"]] or [0]) + 1)
        title = str(payload.get("title") or tr("無題の話"))
        wid, n = f"{no:02d}_{_safe(title, 'work')}", 2
        while os.path.exists(os.path.join(folder, wid + ".json")):
            wid, n = f"{no:02d}_{_safe(title, 'work')}_{n}", n + 1
        w = {"cca_shelf": 1, "title": title, "no": no, "meta": {}, "story": None, "manuscript": None}
    if payload.get("title"):
        w["title"] = str(payload["title"])
    meta = w.setdefault("meta", {})
    for k in META_KEYS:
        if k in (payload.get("meta") or {}):
            meta[k] = payload["meta"][k]
    if payload.get("chars") is not None:
        meta["chars"] = int(payload["chars"] or 0)
    meta["updated"] = time.time()
    meta["last"] = part
    w[part] = payload.get("data")
    _write_work(folder, wid, w)
    s = _load_series(sid)
    ents = [e for e in s.get("works", []) if e.get("id") != wid] + [_entry(wid, w)]
    ents.sort(key=lambda e: (e.get("no") or 0, e["id"]))
    s["works"] = ents
    _write(os.path.join(folder, SERIES), s)
    return wid


def _hex6(v):
    v = str(v or "")
    return v if re.fullmatch(r"#[0-9a-fA-F]{6}", v) else ""


def load_tags():
    try:
        t = _read(os.path.join(root(), TAGS))
        out = [{"id": str(x["id"]), "name": str(x.get("name") or ""), "color": str(x.get("color") or "#888888"), "fg": _hex6(x.get("fg")), "on": _hex6(x.get("on")), "onfg": _hex6(x.get("onfg"))} for x in t if isinstance(x, dict) and x.get("id")]
        for x in out:
            if x["id"] == "revise" and x["name"] == "推敲中":
                x["name"] = "手直し中"
        return out
    except Exception:  # noqa: BLE001
        return [dict(x, name=tr(x["name"])) for x in DEFAULT_TAGS]


def save_tags(tags):
    out, seen = [], set()
    for x in tags or []:
        if not isinstance(x, dict) or not str(x.get("name") or "").strip():
            continue
        tid = str(x.get("id") or "").strip() or f"t{int(time.time() * 1000)}{len(out)}"
        tid = _safe(tid, "tag")
        while tid in seen:
            tid += "_"
        seen.add(tid)
        col = str(x.get("color") or "")
        out.append({"id": tid, "name": str(x["name"]).strip()[:30], "color": col if re.fullmatch(r"#[0-9a-fA-F]{6}", col) else "#888888", "fg": _hex6(x.get("fg")), "on": _hex6(x.get("on")), "onfg": _hex6(x.get("onfg"))})
    os.makedirs(root(), exist_ok=True)
    _write(os.path.join(root(), TAGS), out)
    return out


def set_meta(sid, wid, meta):
    sid = _safe(sid, LOOSE)
    wid = _safe(wid)
    p = os.path.join(_sdir(sid), wid + ".json")
    w = _read(p)
    m = w.setdefault("meta", {})
    meta = meta or {}
    if "parent" in meta:
        par = str(meta.get("parent") or "")
        if par:
            if par == wid:
                raise ValueError(tr("自分自身を元の話にはできません。"))
            ents = {e["id"]: e for e in _sync(sid).get("works", [])}
            cur = par
            for _ in range(200):
                if cur == wid:
                    raise ValueError(tr("つながりがぐるぐる回ってしまうため、その話は元にできません。"))
                cur = (ents.get(cur) or {}).get("parent") or ""
                if not cur:
                    break
        m["parent"] = par
    if isinstance(meta.get("tags"), list):
        m["tags"] = [str(x) for x in meta["tags"] if x]
    for k in ("summary", "characters", "next", "theme", "genre", "status"):
        if k in meta:
            m[k] = meta[k]
    m["updated"] = time.time()
    _write(p, w, indent=1)
    s = _load_series(sid)
    s["works"] = [e for e in s.get("works", []) if e.get("id") != wid] + [_entry(wid, w)]
    s["works"].sort(key=lambda e: (e.get("no") or 0, e["id"]))
    _write(os.path.join(_sdir(sid), SERIES), s)
    return True


def delete_work(sid, wid):
    folder, wid = _sdir(sid), _safe(wid)
    for name in [wid + ".json"] + [n for part in PARTS for n in [_txt_name(wid, part), *_old_txt_names(wid, part)]]:
        if os.path.isfile(os.path.join(folder, name)):
            os.remove(os.path.join(folder, name))
    _sync(sid)
    return True


def reorder(sid, order):
    folder = _sdir(sid)
    for i, wid in enumerate([_safe(x) for x in order or []], 1):
        p = os.path.join(folder, wid + ".json")
        if os.path.isfile(p):
            w = _read(p)
            if w.get("no") != i:
                w["no"] = i
                _write(p, w, indent=1)
    s = _load_series(sid)
    s["works"] = []
    _write(os.path.join(folder, SERIES), s)
    return _sync(sid)["works"]


def _uniq_wid(folder, no, title, keep=""):
    base = f"{int(no or 0):02d}_{_safe(title, 'work')}"
    wid, n = base, 2
    while wid != keep and os.path.exists(os.path.join(folder, wid + ".json")):
        wid, n = f"{base}_{n}", n + 1
    return wid


def _relocate(src, wid, dst, nwid, w, copy=False):
    # moves (or copies) a work and its text files to dst/nwid, with the file names following the new id
    os.makedirs(dst, exist_ok=True)
    with _lock:
        for part in PARTS:
            d = w.get(part)
            if not isinstance(d, dict):
                continue
            old = os.path.basename(str(d.get("text_file") or ""))
            if old and os.path.isfile(os.path.join(src, old)):
                new = _txt_name(nwid, part)
                (shutil.copy2 if copy else os.replace)(os.path.join(src, old), os.path.join(dst, new))
                d["text_file"] = new
    _write(os.path.join(dst, nwid + ".json"), w, indent=1)
    if not copy and (os.path.normcase(src), wid) != (os.path.normcase(dst), nwid):
        os.remove(os.path.join(src, wid + ".json"))


def _set_parents(folder, old, new):
    for f in os.listdir(folder) if os.path.isdir(folder) else []:
        if not f.endswith(".json") or f == SERIES:
            continue
        p = os.path.join(folder, f)
        try:
            w = _read(p)
        except Exception:  # noqa: BLE001
            continue
        m = w.get("meta") or {}
        if str(m.get("parent") or "") == old:
            m["parent"] = new
            w["meta"] = m
            _write(p, w, indent=1)


def _resync(sid):
    s = _load_series(sid)
    s["works"] = []
    _write(os.path.join(_sdir(sid), SERIES), s)
    return _sync(sid)


def _name(title):
    title = str(title or "").strip()
    if not title:
        raise ValueError(tr("名前を入れてください。"))
    return title


def rename_series(sid, title):
    sid, title = _safe(sid, LOOSE), _name(title)
    if sid == LOOSE:
        raise ValueError(tr("「シリーズに入れていない話」は、名前を変えられません。"))
    if not os.path.isdir(_sdir(sid)):
        raise ValueError(tr("シリーズが見つかりません"))
    d = _load_series(sid)
    d["title"] = title
    d["updated"] = time.time()
    base = _safe(title, tr("新しいシリーズ"))
    nsid, n = base, 2
    while nsid != sid and os.path.normcase(nsid) != os.path.normcase(sid) and os.path.exists(_sdir(nsid)):
        nsid, n = f"{base}_{n}", n + 1
    if nsid != sid:
        if os.path.normcase(nsid) == os.path.normcase(sid):
            tmp = _sdir(sid) + ".renaming"
            os.replace(_sdir(sid), tmp)
            os.replace(tmp, _sdir(nsid))
        else:
            os.replace(_sdir(sid), _sdir(nsid))
    _write(os.path.join(_sdir(nsid), SERIES), d)
    return nsid


def rename_work(sid, wid, title):
    sid, wid, title = _safe(sid, LOOSE), _safe(wid), _name(title)
    folder = _sdir(sid)
    w = _read(os.path.join(folder, wid + ".json"))
    w["title"] = title
    w.setdefault("meta", {})["updated"] = time.time()
    nwid = _uniq_wid(folder, w.get("no"), title, keep=wid)
    _relocate(folder, wid, folder, nwid, w)
    if nwid != wid:
        _set_parents(folder, wid, nwid)
    _resync(sid)
    return nwid


def move_work(sid, wid, to):
    sid, wid, to = _safe(sid, LOOSE), _safe(wid), _safe(to, LOOSE)
    if to == sid:
        return sid, wid
    src, dst = _sdir(sid), _sdir(to)
    if to != LOOSE and not os.path.isdir(dst):
        raise ValueError(tr("シリーズが見つかりません"))
    w = _read(os.path.join(src, wid + ".json"))
    m = w.setdefault("meta", {})
    up = str(m.get("parent") or "")
    m["parent"] = ""
    m["updated"] = time.time()
    no = max([e.get("no") or 0 for e in _sync(to)["works"]] or [0]) + 1 if os.path.isdir(dst) else 1
    w["no"] = no
    nwid = _uniq_wid(dst, no, w.get("title") or wid)
    _relocate(src, wid, dst, nwid, w)
    _set_parents(src, wid, up)
    _resync(sid)
    _resync(to)
    return to, nwid


def copy_work(sid, wid):
    sid, wid = _safe(sid, LOOSE), _safe(wid)
    folder = _sdir(sid)
    w = _read(os.path.join(folder, wid + ".json"))
    w["title"] = tr("{t}のコピー", t=w.get("title") or wid)
    w["no"] = max([e.get("no") or 0 for e in _sync(sid)["works"]] or [0]) + 1
    w.setdefault("meta", {})["updated"] = time.time()
    nwid = _uniq_wid(folder, w["no"], w["title"])
    _relocate(folder, wid, folder, nwid, w, copy=True)
    _resync(sid)
    return nwid


def register(routes, web):
    def ok(**kw):
        return web.json_response({"ok": True, **kw})

    def bad(e, code=400):
        return web.json_response({"ok": False, "error": str(e)}, status=code)

    @routes.get("/cca_shelf/list")
    async def _list(request):
        try:
            return ok(**list_all())
        except Exception as e:  # noqa: BLE001
            return bad(e, 500)

    @routes.post("/cca_shelf/set_root")
    async def _set_root(request):
        try:
            return ok(root=set_root((await request.json()).get("path")))
        except Exception as e:  # noqa: BLE001
            return bad(e)

    @routes.get("/cca_shelf/series")
    async def _series(request):
        try:
            return ok(series=get_series(request.query.get("id")))
        except Exception as e:  # noqa: BLE001
            return bad(e, 404)

    @routes.post("/cca_shelf/series_save")
    async def _series_save(request):
        try:
            d = await request.json()
            return ok(id=save_series(d.get("id"), d.get("data")))
        except Exception as e:  # noqa: BLE001
            return bad(e)

    @routes.post("/cca_shelf/series_delete")
    async def _series_delete(request):
        try:
            return ok(deleted=delete_series((await request.json()).get("id")))
        except Exception as e:  # noqa: BLE001
            return bad(e)

    @routes.get("/cca_shelf/work")
    async def _work(request):
        try:
            return ok(work=load_work(request.query.get("sid"), request.query.get("id")))
        except Exception as e:  # noqa: BLE001
            return bad(e, 404)

    @routes.post("/cca_shelf/work_save")
    async def _work_save(request):
        try:
            d = await request.json()
            wid = save_work(d.get("sid"), d.get("id"), d.get("part"), d.get("payload"))
            return ok(id=wid, path=os.path.join(_sdir(d.get("sid")), _safe(wid) + ".json"))
        except Exception as e:  # noqa: BLE001
            return bad(e)

    @routes.post("/cca_shelf/work_delete")
    async def _work_delete(request):
        try:
            d = await request.json()
            return ok(deleted=delete_work(d.get("sid"), d.get("id")))
        except Exception as e:  # noqa: BLE001
            return bad(e)

    @routes.get("/cca_shelf/tags")
    async def _tags(request):
        try:
            return ok(tags=load_tags())
        except Exception as e:  # noqa: BLE001
            return bad(e, 500)

    @routes.post("/cca_shelf/tags_save")
    async def _tags_save(request):
        try:
            return ok(tags=save_tags((await request.json()).get("tags")))
        except Exception as e:  # noqa: BLE001
            return bad(e)

    @routes.post("/cca_shelf/work_meta")
    async def _work_meta(request):
        try:
            d = await request.json()
            return ok(done=set_meta(d.get("sid"), d.get("id"), d.get("meta")))
        except Exception as e:  # noqa: BLE001
            return bad(e)

    @routes.post("/cca_shelf/series_rename")
    async def _series_rename(request):
        try:
            d = await request.json()
            return ok(id=rename_series(d.get("id"), d.get("title")))
        except Exception as e:  # noqa: BLE001
            return bad(e)

    @routes.post("/cca_shelf/work_rename")
    async def _work_rename(request):
        try:
            d = await request.json()
            return ok(id=rename_work(d.get("sid"), d.get("id"), d.get("title")))
        except Exception as e:  # noqa: BLE001
            return bad(e)

    @routes.post("/cca_shelf/work_move")
    async def _work_move(request):
        try:
            d = await request.json()
            to, wid = move_work(d.get("sid"), d.get("id"), d.get("to"))
            return ok(sid=to, id=wid)
        except Exception as e:  # noqa: BLE001
            return bad(e)

    @routes.post("/cca_shelf/work_copy")
    async def _work_copy(request):
        try:
            d = await request.json()
            return ok(id=copy_work(d.get("sid"), d.get("id")))
        except Exception as e:  # noqa: BLE001
            return bad(e)

    @routes.post("/cca_shelf/reorder")
    async def _reorder(request):
        try:
            d = await request.json()
            return ok(works=reorder(d.get("sid"), d.get("order")))
        except Exception as e:  # noqa: BLE001
            return bad(e)

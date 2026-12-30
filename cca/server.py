import asyncio
import json
import mimetypes
import os
import re
import shutil
import time
import secrets

import folder_paths

from .i18n import tr
from . import addons, addpack, audiogen, civitai, dwpose, history, i18n, imgedit, lorameta, media_dirs, model3d, model_dirs, model_guide, store, tile, uploads, videoedit, wildcards
from .downloads import links_for
from . import refer
from .refer import refer_supported
from .refer import templates as refer_templates
from .regional import PRESET_KEYS, adv_presets
from .panel import NODE_INSTALL_HELP, choice_lists, edit_format_info, missing_node_text, node_installed, parse_loras
from .specs import (
    ALL_WIDGETS, COMMON_TASK_DEFAULTS, COMMON_TYPE_DEFAULTS, IMAGE_WIDGETS, LABELS, MODEL_TYPES, NONE,
    SIZE_MODES, VISIBLE_TYPES,
    size_step,
    TASK_DEFAULTS, TASK_LABELS, TASKS_ALL, TYPE_DEFAULTS, TYPE_INFO, Hint, builtin_presets,
    image_names, image_roles, keys_for, layout_kind, standard_files, uses_mask, visible_widgets,
)

mimetypes.add_type("text/javascript", ".mjs")

FILE_KEYS = {
    "unet_name": "unets", "wan_high_unet": "unets", "wan_low_unet": "unets",
    "ckpt_name": "ckpts", "clip_name": "clips", "vae_name": "vaes", "audio_vae_name": "vaes",
    "turbo_lora_name": "loras", "turbo_lora_low_name": "loras",
    "edit_lora_name": "edit_loras",
    "clip_name_2": "clips", "latent_upscale_name": "latent_upscalers",
    "prism_audio_unet": "unets", "prism_bridge_unet": "unets",
}
LIST_KEYS = {**FILE_KEYS, "hires_upscaler": "upscalers"}
LIST_KIND = {"unets": "diffusion_models", "ckpts": "checkpoints", "clips": "text_encoders",
             "vaes": "vae", "loras": "loras", "edit_loras": "loras", "upscalers": "upscale_models",
             "latent_upscalers": "latent_upscale_models", "clip_visions": "clip_vision", "bg_models": "background_removal"}
SIZE_PRESETS = [
    [512, 512], [512, 768], [768, 512], [1024, 1024], [896, 1152], [1152, 896],
    [832, 1216], [1216, 832], [768, 1344], [1344, 768], [704, 1280], [1280, 704],
    [1328, 1328], [2048, 2048], [3104, 3104], [864, 480], [480, 864], [1280, 704], [704, 1280],
]


MODEL_EXTS = (".safetensors", ".ckpt", ".pt", ".pth", ".bin", ".gguf", ".sft")


def _base(f):
    return f.replace("\\", "/").rsplit("/", 1)[-1]


def resolve_file(spec, files):
    if spec is None or spec == NONE:
        return NONE
    if isinstance(spec, Hint):
        for f in sorted(files, key=lambda x: (len(_base(x)), x.lower())):
            if spec.match(f):
                return f
        if not spec.fallback:
            return NONE
        spec = spec.fallback
    s = str(spec).lower()
    for f in files:
        p = f.replace("\\", "/").lower()
        if p == s or (p.endswith(MODEL_EXTS) and os.path.splitext(p)[0] == s):
            return f
    for f in files:
        if _base(f).lower() == s:
            return f
    for f in files:
        b = _base(f).lower()
        if b.endswith(MODEL_EXTS) and os.path.splitext(b)[0] == s:
            return f
    for f in files:
        if _base(f).lower().startswith(s):
            return f
    return spec if s.endswith(MODEL_EXTS) else spec + ".safetensors"


def _resolved_defaults(name, task, c):
    vals = dict(COMMON_TYPE_DEFAULTS)
    vals.update(COMMON_TASK_DEFAULTS)
    vals.update(TYPE_DEFAULTS.get(name, {}))
    vals.update(TASK_DEFAULTS[name][task])
    if vals.get("unet_dtype") is None:
        vals["unet_dtype"] = c["dtypes"][0]
    if vals.get("clip_device") is None:
        vals["clip_device"] = c["clip_devices"][0]
    if vals.get("clip_type") not in c["clip_types"]:
        vals["clip_type"] = ("stable_diffusion" if "stable_diffusion" in c["clip_types"]
                             else c["clip_types"][0])
    lists = TYPE_INFO[name].get("lists") or {}
    for k, folder in FILE_KEYS.items():
        lst = lists.get(k)
        if lst == "sn_models":
            vals[k] = vals.get(k) or c[lst][0]
        elif lst:
            vals[k] = resolve_file(vals.get(k), [f for f in c[lst] if f != NONE])
        else:
            vals[k] = resolve_file(vals.get(k), c[folder][1:])
    loras = []
    for l in vals.get("loras") or []:
        l = dict(l)
        l["name"] = resolve_file(l.get("name"), c["loras"][1:])
        loras.append(l)
    vals["loras"] = json.dumps(parse_loras(loras), ensure_ascii=False)
    vals.setdefault("auto_image_size", False)
    return vals


def _missing(need):
    try:
        return missing_node_text(need) if need and not node_installed(need) else ""
    except Exception:  # noqa: BLE001
        return ""


def _downloaded(c, info):
    try:
        from . import hf_fetch
    except Exception:  # noqa: BLE001
        return {}
    out = {}
    for l_ in (info.get("lists") or {}).values():
        for v in c.get(l_) or []:
            if str(v).startswith(hf_fetch.HF_PREFIX) and v not in out:
                try:
                    out[v] = bool(hf_fetch.downloaded(v))
                except Exception:  # noqa: BLE001
                    out[v] = False
    return out


def build_spec():
    c = choice_lists()
    types_info, visible, defaults, keys, roles, mask = {}, {}, {}, {}, {}, {}
    names, presets, std = {}, {}, {}
    for name in MODEL_TYPES:
        info = TYPE_INFO[name]
        type_keys, task_keys = keys_for(name)
        keys[name] = {"type": type_keys, "task": task_keys}
        first = _resolved_defaults(name, info["tasks"][0], c)
        defaults[name] = {"type": {k: first[k] for k in type_keys}, "tasks": {}}
        for task in info["tasks"]:
            vals = _resolved_defaults(name, task, c)
            defaults[name]["tasks"][task] = {k: vals[k] for k in task_keys if k in vals}
            visible[f"{name}::{task}"] = visible_widgets(name, task)
            roles[f"{name}::{task}"] = list(image_roles(name, task))
            names[f"{name}::{task}"] = list(image_names(name, task))
            presets[f"{name}::{task}"] = [
                {"name": p["name"], "positive": p["positive"].replace("{look}", ""), **({"look": p["positive"]} if "{look}" in p["positive"] else {}), "negative": p["negative"], **{k: p[k] for k in ("lang", "style") if p.get(k)}}
                for p in builtin_presets(name, task)]
            mask[f"{name}::{task}"] = uses_mask(name, task)
            std[f"{name}::{task}"] = standard_files(name, task)
        need = info.get("needs_node")
        types_info[name] = {
            "base": info["base"], "family": info["family"], "is_turbo": info["is_turbo"], "loader": info["loader"],
            "kind": info["kind"], "tasks": list(info["tasks"]),
            "max_images": dict(info["max_images"]), "negative": info["negative"],
            "cfg": info["cfg"], "size_step": size_step(name), "hidden": info["hidden"],
            "note": info.get("note", ""), "label": info.get("label", ""), "layout": {t_: layout_kind(name, t_) for t_ in info["tasks"] if layout_kind(name, t_)}, "audio": bool(info.get("audio")),
            "needs_node": need or "",
            "guide": model_guide.guide_key(info) or "", "license": model_guide.type_license(name, info),
            "missing_node": _missing(need),
            "gen": info.get("gen") or "", "labels": info.get("labels") or {}, "output": info.get("output") or "",
            "addon": bool(need and need in addons.ADDONS),
            "lists": {k: list(c.get(l_) or []) for k, l_ in (info.get("lists") or {}).items()},
            "downloaded": _downloaded(c, info),
            "list_names": dict(info.get("lists") or {}),
        }
    return {
        "version": 9, "size_modes": SIZE_MODES, "guides": guides(),
        "types": list(VISIBLE_TYPES), "all_types": list(MODEL_TYPES),
        "image_widgets": list(IMAGE_WIDGETS),
        "model_guide": {"guides": model_guide.GUIDES, "licenses": model_guide.LICENSES,
                        "glossary": model_guide.GLOSSARY, "checked": model_guide.CHECKED,
                        "text": model_guide.TEXT_GUIDES},
        "tasks_all": list(TASKS_ALL), "task_labels": TASK_LABELS,
        "types_info": types_info, "visible": visible, "defaults": defaults, "keys": keys,
        "image_roles": roles, "image_names": names, "builtin_presets": presets,
        "adv_presets": adv_presets(), "adv_keys": {k: list(v) for k, v in PRESET_KEYS.items()},
        "refer": {t_: refer_templates(t_) for t_ in MODEL_TYPES if refer_supported(t_, "T2I")},
        "mask": mask, "labels": LABELS, "widgets": list(ALL_WIDGETS), "standard_files": std,
        "file_keys": FILE_KEYS, "list_keys": LIST_KEYS, "list_kind": LIST_KIND, "size_presets": SIZE_PRESETS,
        "preset_file": os.path.join(store._base_dir(), store.PRESET_FILE),
        "audio_preset_file": os.path.join(store._base_dir(), store.AUDIO_PRESET_FILE),
        "audio": audiogen.spec(),
        "choices": c,
    }


def guides():
    try:
        import importlib.util
        path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "tools", "notes.py")
        spec = importlib.util.spec_from_file_location("cca_notes_runtime", path)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return {"usage": mod.USAGE, "types": {t: md for t, md in mod.GUIDES}}
    except Exception as e:  # noqa: BLE001
        return {"usage": f"使い方を読み込めませんでした: {e}", "types": {}}


_LORA_PREVIEW_EXT = (".preview.png", ".preview.jpg", ".preview.jpeg", ".preview.webp", ".png", ".jpg", ".jpeg", ".webp")


def _lora_names():
    return list(folder_paths.get_filename_list("loras") or [])


def _lora_preview_path(name):
    full = folder_paths.get_full_path("loras", name)
    if not full:
        return None
    stem = os.path.splitext(full)[0]
    for ext in _LORA_PREVIEW_EXT:
        if os.path.isfile(stem + ext):
            return stem + ext
    return None


THEME_PRESETS = frozenset({
    "aqua.js", "aqua_horizon.js", "bluedia.js", "cca03.js", "cca10.js", "classic.js", "colorful.js",
    "dandy.js", "dream.js", "flame.js", "ocean.js", "power.js", "purple.js", "spring.js",
})
THEME_FONTS_FILE = "theme_fonts.json"
FIRST_RUN_FILE = "first_run.json"
_OPEN_REQ = {"item": None}  # a file the media viewer asked to open in an editor


def debug_mode():
    from . import debugmode
    return debugmode.ON


def _first_run_done():
    try:
        with open(os.path.join(store._base_dir(), FIRST_RUN_FILE), "r", encoding="utf-8") as f:
            data = json.load(f)
        return str(data.get("version") or "") if isinstance(data, dict) else ""
    except (OSError, ValueError):
        return ""
_themes_moved = False
_THEMES_WITHDRAWN = frozenset({
    "amber.js", "coral_reef.js", "forest_path.js", "gunjo_gold.js", "lavender_field.js",
    "matcha_latte.js", "mint_choco.js", "snowfield.js", "sunset_cloud.js", "yozakura.js",
})


def _theme_preset_dir():
    return os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "web", "themes")


def _theme_user_dir():
    d = os.path.join(store._base_dir(), "themes")
    os.makedirs(d, exist_ok=True)
    return d


def _move_user_themes():
    global _themes_moved
    if _themes_moved:
        return
    _themes_moved = True
    src = _theme_preset_dir()
    try:
        names = os.listdir(src)
    except OSError:
        return
    dst = _theme_user_dir()
    for n in _THEMES_WITHDRAWN:
        for d in (src, dst):
            f = os.path.join(d, n)
            try:
                if os.path.isfile(f) and "export default" in open(f, encoding="utf-8").read(200):
                    os.remove(f)
            except OSError:
                pass
    names = [n for n in names if n not in _THEMES_WITHDRAWN]
    for n in names:
        if not n.endswith(".js") or n.startswith("_") or n in THEME_PRESETS:
            continue
        if os.path.exists(os.path.join(dst, n)):
            continue
        try:
            shutil.move(os.path.join(src, n), os.path.join(dst, n))
            print(f"[CCA Generator] Moved theme {n} to {dst}")
        except OSError as e:
            print(f"[CCA Generator] Could not move theme {n}: {e}")


def _theme_fonts():
    try:
        with open(os.path.join(_theme_user_dir(), THEME_FONTS_FILE), "r", encoding="utf-8") as f:
            data = json.load(f)
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def register_routes():
    try:
        from aiohttp import web
        from server import PromptServer
    except Exception:
        return False
    instance = getattr(PromptServer, "instance", None)
    if instance is None:
        return False
    routes = instance.routes

    def _bad(msg):
        return web.json_response({"ok": False, "error": str(msg)}, status=400)

    @routes.get("/cca_generator/spec")
    async def cca_generator_spec(request):
        try:
            from .version import VERSION, VERSION_SHORT
            return web.json_response({**build_spec(), "version": VERSION, "version_short": VERSION_SHORT})
        except Exception as e:  # noqa: BLE001
            return web.json_response({"ok": False, "error": str(e)}, status=500)

    # ほかから持ってきた部品(ルートの third_party)と 3D のデータ(3d_addpack・3d_ccapack)。ComfyUI が配るのは web だけなので、ここで配る
    # Third-party parts (root folder "third_party") and 3D data (3d_addpack / 3d_ccapack); ComfyUI serves only "web", so they are served here
    _root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    _pack_mime = {".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".wasm": "application/wasm"}

    def _pack_route(name):
        base = os.path.realpath(os.path.join(_root, name))

        async def handler(request):
            rel = request.match_info.get("rel", "")
            p = os.path.realpath(os.path.join(base, rel))
            if os.path.commonpath([p, base]) != base or not os.path.isfile(p):
                return web.Response(status=404)
            ct = _pack_mime.get(os.path.splitext(p)[1].lower())
            return web.FileResponse(p, headers={"Cache-Control": "no-cache", **({"Content-Type": ct} if ct else {})})
        routes.get(f"/cca_generator/{name}/{{rel:.+}}")(handler)

    for _n in ("3d_addpack", "3d_ccapack", "third_party"):
        _pack_route(_n)

    # 3D 編集のアイコン(人物・物・ポーズの小さな画像)を、ユーザーのフォルダに保存しておく(次から作り直さない)。
    # モデルのファイル(.vrm)が変わったときは、そのモデルのアイコンだけ作り直す(画面が名前にファイルの版を入れる)。
    # アイコンの見た目を変えたときは THUMB_REV を上げる。
    THUMB_REV = "2"
    def _thumb_dir():
        d = os.path.join(store._base_dir(), "thumbs3d")
        os.makedirs(d, exist_ok=True)
        return d

    def _thumb_stamp():
        # モデルのファイルの版(更新日時と大きさ)は、画面がアイコンの名前(k)に入れる。ここではアイコンの見た目の版だけ
        return THUMB_REV

    @routes.get("/cca_generator/thumb3d")
    async def cca_generator_thumb3d_get(request):
        k = request.query.get("k", "")
        if not re.fullmatch(r"[0-9a-f]{16}", k):
            return web.Response(status=400)
        p = os.path.join(_thumb_dir(), f"{k}_{_thumb_stamp()}.png")
        if not os.path.isfile(p):
            return web.Response(status=404)
        return web.FileResponse(p, headers={"Cache-Control": "no-store"})

    @routes.post("/cca_generator/thumb3d")
    async def cca_generator_thumb3d_post(request):
        data = await request.post()
        k, f = str(data.get("k", "")), data.get("file")
        if not re.fullmatch(r"[0-9a-f]{16}", k) or f is None or not hasattr(f, "file"):
            return web.json_response({"ok": False}, status=400)
        b = f.file.read(2 * 1024 * 1024 + 1)
        if len(b) > 2 * 1024 * 1024 or not b.startswith(b"\x89PNG"):
            return web.json_response({"ok": False}, status=400)
        d, stamp = _thumb_dir(), _thumb_stamp()
        for old in os.listdir(d):
            if old.startswith(k + "_") and old != f"{k}_{stamp}.png":
                try:
                    os.remove(os.path.join(d, old))
                except OSError:
                    pass
        with open(os.path.join(d, f"{k}_{stamp}.png"), "wb") as fh:
            fh.write(b)
        return web.json_response({"ok": True})

    # 3D 編集の人物の一覧の「サムネイルを更新」: 作ってあったアイコンを消して、作り直してもらう(押したときだけ)
    @routes.post("/cca_generator/thumb3d/clear")
    async def cca_generator_thumb3d_clear(request):
        n = 0
        d = _thumb_dir()
        for old in os.listdir(d):
            if old.endswith(".png"):
                try:
                    os.remove(os.path.join(d, old))
                    n += 1
                except OSError:
                    pass
        return web.json_response({"ok": True, "removed": n})

    @routes.get("/cca_generator/themes")
    async def cca_generator_themes(request):
        _move_user_themes()
        try:
            files = sorted(f for f in os.listdir(_theme_preset_dir()) if f in THEME_PRESETS)
        except OSError:
            files = []
        try:
            user = sorted(f for f in os.listdir(_theme_user_dir()) if f.endswith(".js") and not f.startswith(("_", ".")))
        except OSError:
            user = []
        return web.json_response({"files": files, "user": user, "fonts": _theme_fonts()})

    @routes.get("/cca_generator/debug.js")
    async def cca_generator_debug_js(request):
        from . import debugmode
        return web.Response(text=debugmode.browser_module(), content_type="text/javascript", headers={"Cache-Control": "no-store"})

    @routes.get("/cca_generator/first_run")
    async def cca_generator_first_run(request):
        from .version import VERSION
        done, dbg = _first_run_done(), debug_mode()
        return web.json_response({"version": VERSION, "done": done, "debug": dbg, "show": dbg or done != VERSION})

    @routes.post("/cca_generator/first_run")
    async def cca_generator_first_run_done(request):
        try:
            from .version import VERSION
            path = os.path.join(store._base_dir(), FIRST_RUN_FILE)
            with open(path + ".tmp", "w", encoding="utf-8") as f:
                json.dump({"version": VERSION}, f, ensure_ascii=False)
            os.replace(path + ".tmp", path)
            return web.json_response({"ok": True, "version": VERSION})
        except Exception as e:  # noqa: BLE001
            return web.json_response({"error": str(e)}, status=500)

    @routes.get("/cca_generator/themes/user/{name}")
    async def cca_generator_theme_user(request):
        name = request.match_info.get("name", "")
        if name != os.path.basename(name) or not name.endswith(".js") or name.startswith((".", "_")):
            return web.Response(status=404)
        path = os.path.join(_theme_user_dir(), name)
        if not os.path.isfile(path):
            return web.Response(status=404)
        with open(path, "r", encoding="utf-8") as f:
            text = f.read()
        return web.Response(text=text, content_type="text/javascript", headers={"Cache-Control": "no-store"})

    @routes.post("/cca_generator/themes/font")
    async def cca_generator_theme_font(request):
        try:
            data = await request.json()
            tid = str(data.get("id") or "")
            if not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", tid):
                return _bad(tr("テーマの id が正しくありません"))
            font = str(data.get("font") or "")[:1024]
            size = max(50, min(200, int(data.get("size") or 100)))
            prompt = max(0, min(64, int(data.get("prompt") or 0)))
            fonts = _theme_fonts()
            if not font and size == 100 and not prompt:
                fonts.pop(tid, None)
            else:
                fonts[tid] = {"font": font, "size": size, "prompt": prompt}
            path = os.path.join(_theme_user_dir(), THEME_FONTS_FILE)
            tmp = path + ".tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(fonts, f, ensure_ascii=False, indent=1)
            os.replace(tmp, path)
            return web.json_response({"ok": True, "fonts": fonts})
        except (TypeError, ValueError) as e:
            return _bad(e)
        except Exception as e:  # noqa: BLE001
            return web.json_response({"error": str(e)}, status=500)

    @routes.post("/cca_generator/themes/import")
    async def cca_generator_themes_import(request):
        try:
            data = await request.json()
            tid = str(data.get("id") or "")
            theme = data.get("theme")
            if not re.fullmatch(r"[a-z0-9_-]{1,64}", tid) or tid.startswith("_"):
                return web.json_response({"error": "id は英小文字・数字・_・- で書いてください(_ で始まる名前は使えません)"}, status=400)
            if not isinstance(theme, dict) or str(theme.get("id")) != tid:
                return web.json_response({"error": "テーマの形が正しくありません"}, status=400)
            _move_user_themes()
            d = _theme_user_dir()
            path = os.path.join(d, f"{tid}.js")
            taken = os.path.exists(path) or f"{tid}.js" in THEME_PRESETS
            if taken and not data.get("overwrite"):
                return web.json_response({"error": "exists", "exists": True}, status=409)
            text = "export default " + json.dumps(theme, ensure_ascii=False, indent=2) + ";\n"
            with open(path, "w", encoding="utf-8") as f:
                f.write(text)
            return web.json_response({"ok": True, "file": f"{tid}.js"})
        except Exception as e:  # noqa: BLE001
            return web.json_response({"error": str(e)}, status=500)

    # The media viewer asks to open one of its files in an editor of CCA Generator. The file itself was already
    # uploaded to the input folder by the viewer (the usual upload of ComfyUI); text comes in the request.
    # One request waits here (10 minutes) until a CCA panel takes it, so it also works when the page is opened later.
    @routes.post("/cca_viewer/open_request")
    async def cca_viewer_open_request(request):
        try:
            data = await request.json()
            target = str(data.get("target") or "")
            if target not in ("image", "video", "text", "work"):
                raise ValueError(tr("開く画面の種類が正しくありません"))
            item = {"id": secrets.token_hex(8), "ts": time.time(), "target": target,
                    "value": str(data.get("value") or "")[:2048], "title": str(data.get("title") or "")[:300],
                    "pdf": bool(data.get("pdf")), "sid": str(data.get("sid") or "")[:200], "wid": str(data.get("wid") or "")[:200],
                    "text": str(data.get("text") or "")[:20_000_000] if target == "text" else ""}
            _OPEN_REQ["item"] = item
            from server import PromptServer
            ps = PromptServer.instance
            clients = len(getattr(ps, "sockets", {}) or {})
            ps.send_sync("cca_generator.open_request", {"id": item["id"]})
            return web.json_response({"ok": True, "clients": clients})
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.post("/cca_viewer/open_request/claim")
    async def cca_viewer_open_request_claim(request):
        try:
            data = await request.json()
        except Exception:  # noqa: BLE001
            data = {}
        it = _OPEN_REQ.get("item")
        if not it or time.time() - it["ts"] > 600:
            _OPEN_REQ["item"] = None
            return web.json_response({"item": None})
        want = str(data.get("id") or "")
        if want and want != it["id"]:
            return web.json_response({"item": None})
        _OPEN_REQ["item"] = None  # only one page opens it
        return web.json_response({"item": it})

    @routes.post("/cca_viewer/launch")
    async def cca_viewer_launch(request):
        try:
            from . import viewer_launch
            data = await request.json()
            loop = asyncio.get_running_loop()
            return web.json_response(await loop.run_in_executor(None, lambda: viewer_launch.launch(data)))
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.post("/cca_game/launch")
    async def cca_game_launch(request):
        try:
            from . import game_launch
            data = await request.json()
            loop = asyncio.get_running_loop()
            return web.json_response(await loop.run_in_executor(None, lambda: game_launch.launch(data)))
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.get("/cca_generator/i18n")
    async def cca_generator_i18n(request):
        try:
            return web.json_response(i18n.info(comfy=request.query.get("comfy")))
        except Exception as e:  # noqa: BLE001
            return web.json_response({"ok": False, "error": str(e)}, status=500)

    @routes.post("/cca_generator/i18n")
    async def cca_generator_set_lang(request):
        try:
            body = await request.json()
            choice = str(body.get("choice") or "auto")
            if choice != "auto" and choice not in [p["code"] for p in i18n.packs()]:
                return _bad(i18n.tr("その言語の言語パックがありません: {code}", code=choice))
            comfy = body.get("comfy")
            return web.json_response(i18n.info(comfy=str(comfy) if comfy else None, choice=choice))
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.post("/cca_generator/imgedit/save")
    async def cca_generator_imgedit_save(request):
        try:
            form = await request.post()
            f = form.get("image")
            data = f.file.read() if hasattr(f, "file") else None
            return web.json_response({"ok": True, **imgedit.save_edit(data, form.get("source", ""), form.get("prefix"),
                                                                      form.get("name"), form.get("ext"))})
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.get("/cca_generator/model3d/list")
    async def cca_generator_model3d_list(request):
        try:
            loop = asyncio.get_running_loop()
            return web.json_response({"ok": True, "items": await loop.run_in_executor(None, model3d.list_models)})
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.post("/cca_generator/model3d/open_dir")
    async def cca_generator_model3d_open_dir(request):
        try:
            path = model3d.open_import_dir()
        except Exception as e:  # noqa: BLE001
            return _bad(e)
        return web.json_response({"ok": True, "path": path})

    @routes.post("/cca_generator/model3d/save")
    async def cca_generator_model3d_save(request):
        try:
            form = await request.post()
            f = form.get("file")
            data = f.file.read() if hasattr(f, "file") else None
            loop = asyncio.get_running_loop()
            if form.get("uid"):
                info = await loop.run_in_executor(None, lambda: model3d.save_part(data, form.get("uid"), form.get("part", "0"), form.get("last") == "1", form.get("ext", ""), form.get("prefix"), form.get("name")))
            else:
                info = await loop.run_in_executor(None, lambda: model3d.save(data, form.get("ext", ""), form.get("prefix"), form.get("name")))
            return web.json_response({"ok": True, **info})
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    # 玩具箱の「体操」: 1 回分のコマを受け取り、くり返して mp4 にする
    @routes.post("/cca_generator/model3d/loop_mp4")
    async def cca_generator_model3d_loop_mp4(request):
        try:
            form = await request.post()
            frames = [f.file.read() for f in form.getall("frame", []) if hasattr(f, "file")]
            loop = asyncio.get_running_loop()
            info = await loop.run_in_executor(None, lambda: model3d.save_loop(frames, form.get("fps"), form.get("times"), form.get("prefix"), form.get("name")))
            return web.json_response({"ok": True, **info})
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.post("/cca_generator/model3d/upload")
    async def cca_generator_model3d_upload(request):
        try:
            form = await request.post()
            f = form.get("file")
            if f is None or not hasattr(f, "file"):
                return _bad(tr("ファイルがありません"))
            data = f.file.read()
            loop = asyncio.get_running_loop()
            info = await loop.run_in_executor(None, lambda: model3d.upload(data, getattr(f, "filename", "") or "model.glb"))
            return web.json_response({"ok": True, **info})
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    # 3D の追加の素材(3d_addpack)。ダウンロードは、画面で「ダウンロードする」を押して確認したときだけ
    @routes.get("/cca_generator/addpack")
    async def cca_generator_addpack_status(request):
        try:
            loop = asyncio.get_running_loop()
            fn = addpack.info if request.query.get("size") == "1" else addpack.status
            return web.json_response({"ok": True, **await loop.run_in_executor(None, fn)})
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.post("/cca_generator/addpack/fetch")
    async def cca_generator_addpack_fetch(request):
        try:
            body = await request.json() if request.can_read_body else {}
            return web.json_response({"ok": True, **addpack.fetch(list(body.get("packs") or ["addpack"]))})
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.post("/cca_generator/addpack/cancel")
    async def cca_generator_addpack_cancel(request):
        return web.json_response({"ok": True, **addpack.cancel()})

    @routes.get("/cca_generator/refer")
    async def cca_generator_refer_status(request):
        try:
            return web.json_response({"ok": True, **refer.status(request.query.get("type", ""), request.query.get("file", ""), request.query.get("pfile", ""))})
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.post("/cca_generator/refer/fetch")
    async def cca_generator_refer_fetch(request):
        try:
            return web.json_response({"ok": True, **refer.fetch(request.query.get("type", ""), request.query.get("pose") == "1", request.query.get("file", ""), request.query.get("pfile", ""))})
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.get("/cca_generator/model3d/dwpose")
    async def cca_generator_dwpose_status(request):
        try:
            loop = asyncio.get_running_loop()
            return web.json_response({"ok": True, **await loop.run_in_executor(None, dwpose.status)})
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.post("/cca_generator/model3d/dwpose/fetch")
    async def cca_generator_dwpose_fetch(request):
        try:
            return web.json_response({"ok": True, **dwpose.fetch()})
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.post("/cca_generator/model3d/dwpose/cancel")
    async def cca_generator_dwpose_cancel(request):
        dwpose.cancel()
        return web.json_response({"ok": True})

    @routes.post("/cca_generator/model3d/dwpose/detect")
    async def cca_generator_dwpose_detect(request):
        try:
            form = await request.post()
            f = form.get("image")
            if f is None or not hasattr(f, "file"):
                return _bad(tr("ファイルがありません"))
            data = f.file.read()
            loop = asyncio.get_running_loop()
            return web.json_response({"ok": True, **await loop.run_in_executor(None, dwpose.detect, data)})
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.post("/cca_generator/upload")
    async def cca_generator_upload(request):
        try:
            form = await request.post()
            f = form.get("file")
            if f is None or not hasattr(f, "file"):
                return _bad(tr("ファイルがありません"))
            data = f.file.read()
            loop = asyncio.get_running_loop()
            info = await loop.run_in_executor(None, lambda: uploads.save_upload(
                data, getattr(f, "filename", "") or "image.png", form.get("prefix") or "", form.get("sub") or ""))
            return web.json_response({"ok": True, **info})
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.post("/cca_generator/remember_image")
    async def cca_generator_remember_image(request):
        try:
            data = await request.json()
            uploads.remember(str(data.get("value") or ""))
            return web.json_response({"ok": True})
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.post("/cca_generator/temp_cleanup")
    async def cca_generator_temp_cleanup(request):
        try:
            data = await request.json()
            return web.json_response({"ok": True, "removed": imgedit.temp_cleanup(data.get("files") or [])})
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.get("/cca_generator/history")
    async def cca_generator_history_list(request):
        try:
            kind = request.query.get("kind", "")
            return web.json_response({"items": history.list_entries(kind), "max_auto": history.MAX_AUTO, "dir": history.root(kind)})
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.post("/cca_generator/history/part")
    async def cca_generator_history_part(request):
        try:
            blob, q = await request.read(), request.query
            await asyncio.get_running_loop().run_in_executor(None, lambda: history.add_part(q.get("up", ""), q.get("key", ""), q.get("pos", "0"), blob))
            return web.json_response({"ok": True})
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.post("/cca_generator/history/save")
    async def cca_generator_history_save(request):
        try:
            form = await request.post()

            def blob(k):
                f = form.get(k)
                return f.file.read() if hasattr(f, "file") else None
            try:
                info = json.loads(form.get("info") or "{}")
            except ValueError:
                info = {}
            loop = asyncio.get_running_loop()
            up, sent = form.get("up", ""), [k for k in str(form.get("parts") or "").split("|") if k]

            def run():
                try:
                    got = {k: history.read_part(up, k) for k in sent}  # 先に分けて送られた物
                    files = {k[5:]: blob(k) for k in form.keys() if k.startswith("file:")}
                    files.update({k[5:]: v for k, v in got.items() if k.startswith("file_")})
                    data = got["data"].decode("utf-8") if got.get("data") else form.get("data") or "{}"
                    return history.save(
                        form.get("kind", ""), data, name=form.get("name", ""), auto=form.get("auto") == "1",
                        hid=form.get("id", ""), title=form.get("title", ""), info=info,
                        thumb=blob("thumb"), img=got.get("img") or blob("img"), orig=got.get("orig") or blob("orig"), files=files)
                finally:
                    if up:
                        history.drop_parts(up)
            item = await loop.run_in_executor(None, run)
            return web.json_response({"ok": True, "item": item})
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.get("/cca_generator/history/get")
    async def cca_generator_history_get(request):
        try:
            return web.json_response({"ok": True, **history.get(request.query.get("kind", ""), request.query.get("id", ""))})
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.get("/cca_generator/history/file")
    async def cca_generator_history_file(request):
        try:
            path = history.file_path(request.query.get("kind", ""), request.query.get("id", ""), request.query.get("f", ""))
        except Exception as e:  # noqa: BLE001
            return _bad(e)
        ctype = "image/jpeg" if path.endswith(".jpg") else "model/gltf-binary" if path.endswith((".glb", ".vrm")) else "application/octet-stream" if path.endswith((".fbx", ".gltf")) else "image/png"
        return web.FileResponse(path, headers={"Content-Type": ctype, "Cache-Control": "no-store"})

    @routes.get("/cca_generator/settings/export")
    async def cca_generator_settings_export(request):
        try:
            from . import settings_io
            return web.json_response({"ok": True, "data": settings_io.export_all()})
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.get("/cca_generator/settings/api_key")
    async def cca_generator_api_key_status(request):
        return web.json_response({"ok": True, **store.api_key_status()})

    @routes.post("/cca_generator/settings/api_key")
    async def cca_generator_api_key_set(request):
        try:
            body = await request.json()
            act = body.get("action")
            if act == "generate":
                key = store.set_api_key()
            elif act == "set":
                key = store.set_api_key(str(body.get("key") or ""))
            elif act == "clear":
                store.clear_api_key()
                key = None
            else:
                raise ValueError("action")
        except Exception as e:  # noqa: BLE001
            return _bad(e)
        return web.json_response({"ok": True, "key": key, **store.api_key_status()})

    @routes.post("/cca_generator/settings/import")
    async def cca_generator_settings_import(request):
        try:
            from . import settings_io
            body = await request.json()
            cats = body.get("cats")
            res = settings_io.import_all(body.get("data"), body.get("mode", "merge"), cats if isinstance(cats, list) else None)
            return web.json_response({"ok": True, **res})
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.post("/cca_generator/settings/styles_csv")
    async def cca_generator_settings_styles_csv(request):
        try:
            from . import settings_io
            raw = await request.content.read(settings_io.STYLES_MAX_BYTES + 1)
            data, info = settings_io.styles_csv(raw)
            return web.json_response({"ok": True, "data": data, "info": info})
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.post("/cca_generator/history/rename")
    async def cca_generator_history_rename(request):
        try:
            data = await request.json()
            return web.json_response({"ok": True, "item": history.rename(data.get("kind", ""), data.get("id", ""), data.get("name", ""))})
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.post("/cca_generator/history/open")
    async def cca_generator_history_open(request):
        try:
            data = await request.json()
            return web.json_response({"ok": True, "path": history.open_dir(data.get("kind", ""))})
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.post("/cca_generator/history/delete")
    async def cca_generator_history_delete(request):
        try:
            data = await request.json()
            return web.json_response({"ok": history.delete(data.get("kind", ""), data.get("id", ""))})
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.get("/cca_generator/videoedit/media")
    async def cca_generator_videoedit_media(request):
        try:
            font = videoedit.find_font()
            return web.json_response({**videoedit.media_list(), "font": os.path.basename(font) if font else None,
                                      "font_dir": videoedit.user_font_dir()})
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.get("/cca_generator/videoedit/fonts")
    async def cca_generator_videoedit_fonts(request):
        try:
            refresh = request.query.get("refresh") == "1"
            loop = asyncio.get_running_loop()
            fonts = await loop.run_in_executor(None, lambda: videoedit.font_list(refresh))
            d = videoedit.find_font()
            dflt = next((f for f in fonts if f["key"] == d), None) if d else None
            return web.json_response({"fonts": fonts, "default": dflt or ({"key": d, "family": os.path.basename(d)} if d else None),
                                      "font_dir": videoedit.user_font_dir()})
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.get("/cca_generator/videoedit/font_file")
    async def cca_generator_videoedit_font_file(request):
        f = videoedit.font_entry(request.query.get("key", ""))
        if not f:
            return _bad("フォントが見つかりません")
        path, _ = videoedit.font_path_index(f["key"])
        ext = os.path.splitext(path)[1].lower()
        ctype = {".ttf": "font/ttf", ".otf": "font/otf", ".ttc": "font/collection"}.get(ext, "application/octet-stream")
        return web.FileResponse(path, headers={"Content-Type": ctype, "Cache-Control": "max-age=3600"})

    @routes.get("/cca_generator/videoedit/gfonts")
    async def cca_generator_videoedit_gfonts(request):
        try:
            refresh = request.query.get("refresh") == "1"
            loop = asyncio.get_running_loop()
            return web.json_response(await loop.run_in_executor(None, lambda: videoedit.google_font_families(refresh)))
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.post("/cca_generator/videoedit/gfont")
    async def cca_generator_videoedit_gfont(request):
        try:
            data = await request.json()
            loop = asyncio.get_running_loop()
            saved = await loop.run_in_executor(None, lambda: videoedit.google_font_download(data.get("family", ""), data.get("weights") or (400, 700)))
            return web.json_response({"ok": True, "fonts": saved})
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.get("/cca_generator/videoedit/styles")
    async def cca_generator_videoedit_styles(request):
        try:
            return web.json_response(videoedit.text_style_list())
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.post("/cca_generator/videoedit/styles")
    async def cca_generator_videoedit_styles_post(request):
        try:
            data = await request.json()
            act = data.get("action")
            if act == "save":
                store.save_text_style(data.get("name"), data.get("style") or {})
            elif act == "delete":
                store.delete_text_style(data.get("name"))
            elif act == "hide":
                store.hide_text_style(data.get("name"), True)
            elif act == "unhide":
                store.hide_text_style(data.get("name"), False)
            else:
                return _bad("action が不正です")
            return web.json_response({"ok": True, **videoedit.text_style_list()})
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.get("/cca_generator/watermarks")
    async def cca_generator_watermarks(request):
        try:
            return web.json_response({"items": videoedit.watermark_list()})
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.post("/cca_generator/watermarks")
    async def cca_generator_watermarks_add(request):
        try:
            form = await request.post()
            f = form.get("image")
            if f is None or not hasattr(f, "file"):
                return _bad("画像がありません")
            item = videoedit.watermark_save(f.file.read(), getattr(f, "filename", "watermark.png"))
            return web.json_response({"ok": True, "item": item, "items": videoedit.watermark_list()})
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.get("/cca_generator/watermarks/file")
    async def cca_generator_watermarks_file(request):
        try:
            path = videoedit._watermark_path(request.query.get("name", ""))
        except Exception as e:  # noqa: BLE001
            return _bad(e)
        return web.FileResponse(path, headers={"Content-Type": "image/png", "Cache-Control": "no-cache"})

    @routes.post("/cca_generator/watermarks/delete")
    async def cca_generator_watermarks_delete(request):
        try:
            data = await request.json()
            videoedit.watermark_delete(data.get("name"))
            return web.json_response({"ok": True, "items": videoedit.watermark_list()})
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.get("/cca_generator/videoedit/probe")
    async def cca_generator_videoedit_probe(request):
        try:
            return web.json_response(videoedit.probe(request.query.get("value", "")))
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.get("/cca_generator/videoedit/peaks")
    async def cca_generator_videoedit_peaks(request):
        try:
            import asyncio
            value = request.query.get("value", "")
            return web.json_response(await asyncio.get_running_loop().run_in_executor(None, videoedit.audio_peaks, value))
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.get("/cca_generator/state")
    async def cca_generator_state(request):
        return web.json_response(store.load_all())

    @routes.post("/cca_generator/state")
    async def cca_generator_save_state(request):
        try:
            store.save_state(await request.json())
        except Exception as e:  # noqa: BLE001
            return _bad(e)
        return web.json_response({"ok": True})

    @routes.post("/cca_generator/state/reset")
    async def cca_generator_reset_state(request):
        try:
            data = await request.json()
            store.reset_state((data or {}).get("model_type"))
        except Exception as e:  # noqa: BLE001
            return _bad(e)
        return web.json_response({"ok": True})

    async def _in_thread(fn, *args):
        return await asyncio.get_running_loop().run_in_executor(None, lambda: fn(*args))

    @routes.get("/cca_generator/loras")
    async def cca_generator_loras(request):
        try:
            return web.json_response({"ok": True, "items": [{"name": n, "preview": _lora_preview_path(n) is not None} for n in _lora_names()]})
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.get("/cca_generator/lora_preview")
    async def cca_generator_lora_preview(request):
        name = request.query.get("name", "")
        if name not in set(_lora_names()):
            return web.Response(status=404)
        path = _lora_preview_path(name)
        if not path:
            return web.Response(status=404)
        return web.FileResponse(path, headers={"Content-Type": mimetypes.guess_type(path)[0] or "image/png", "Cache-Control": "max-age=300"})

    @routes.get("/cca_generator/lora_info")
    async def cca_generator_lora_info(request):
        name = request.query.get("name", "")
        full = folder_paths.get_full_path("loras", name) if name in set(_lora_names()) else None
        if not full:
            return web.json_response({"ok": False, "error": "LoRA が見つかりません"}, status=404)
        try:
            return web.json_response({"ok": True, "name": name, "path": full, **await _in_thread(lorameta.info, full)})
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.post("/cca_generator/lora_delete")
    async def cca_generator_lora_delete(request):
        try:
            name = str((await request.json()).get("name") or "")
            full = folder_paths.get_full_path("loras", name) if name in set(_lora_names()) else None
            if not full:
                return web.json_response({"ok": False, "error": "LoRA が見つかりません"}, status=404)
            targets = [full, os.path.splitext(full)[0] + ".json", _lora_preview_path(name)]
            for t in targets:
                if t and os.path.isfile(t):
                    os.remove(t)
        except Exception as e:  # noqa: BLE001
            return _bad(e)
        return web.json_response({"ok": True})

    @routes.get("/cca_generator/civitai/status")
    async def cca_generator_civitai_status(request):
        return web.json_response({"ok": True, **civitai.status()})

    @routes.post("/cca_generator/civitai/login")
    async def cca_generator_civitai_login(request):
        try:
            body = await request.json()
            await _in_thread(civitai.login, body.get("key"))
        except Exception as e:  # noqa: BLE001
            return _bad(e)
        return web.json_response({"ok": True, **civitai.status()})

    @routes.post("/cca_generator/civitai/logout")
    async def cca_generator_civitai_logout(request):
        civitai.logout()
        return web.json_response({"ok": True, **civitai.status()})

    @routes.get("/cca_generator/civitai/search")
    async def cca_generator_civitai_search(request):
        try:
            q = request.query
            data = await _in_thread(civitai.search, q.get("q", "").strip()[:200], q.get("sort", ""), q.get("nsfw") == "1", q.get("cursor", "")[:500], [b[:60] for b in q.get("bases", "").split("|") if b][:6])
        except Exception as e:  # noqa: BLE001
            return _bad(e)
        return web.json_response({"ok": True, **data})

    @routes.post("/cca_generator/civitai/download")
    async def cca_generator_civitai_download(request):
        try:
            body = await request.json()
            job = civitai.start_download(body.get("versionId"), body.get("image"), body.get("words"), body.get("base"), body.get("title"))
        except Exception as e:  # noqa: BLE001
            return _bad(e)
        return web.json_response({"ok": True, "job": job})

    @routes.get("/cca_generator/civitai/progress")
    async def cca_generator_civitai_progress(request):
        try:
            return web.json_response({"ok": True, **civitai.progress(request.query.get("job", ""))})
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.get("/cca_generator/choices")
    async def cca_generator_choices(request):
        try:
            model_dirs.invalidate_all()
            return web.json_response(choice_lists())
        except Exception as e:  # noqa: BLE001
            return web.json_response({"ok": False, "error": str(e)}, status=500)

    @routes.get("/cca_generator/model_dirs")
    async def cca_generator_model_dirs(request):
        try:
            sm = model_dirs.find_stability_matrix()
        except Exception:  # noqa: BLE001
            sm = None
        return web.json_response({"kinds": model_dirs.info_merged(), "stability_matrix": sm})

    @routes.post("/cca_generator/model_dirs")
    async def cca_generator_model_dirs_edit(request):
        try:
            data = await request.json()
            if data.get("action") == "add":
                path = model_dirs.add(data.get("kind"), data.get("path"))
            elif data.get("action") == "add_sm":
                path = model_dirs.add_stability_matrix(data.get("path") or None)
            elif data.get("action") == "remove":
                model_dirs.remove(data.get("kind"), data.get("path"))
                path = data.get("path")
            else:
                raise ValueError(tr('action が不正です'))
        except Exception as e:  # noqa: BLE001
            return _bad(e)
        return web.json_response({"ok": True, "path": path})

    @routes.post("/cca_generator/open_folder")
    async def cca_generator_open_folder(request):
        try:
            data = await request.json()
            path = model_dirs.open_folder(data.get("path"), follow_links=not data.get("keep"))
        except Exception as e:  # noqa: BLE001
            return _bad(e)
        return web.json_response({"ok": True, "path": path})

    @routes.get("/cca_generator/addon_help")
    async def cca_generator_addon_help(request):
        try:
            return web.json_response(addons.addon_help(request.query.get("node", "")))
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.post("/cca_generator/open_output")
    async def cca_generator_open_output(request):
        try:
            data = await request.json()
            path = addons.open_output(data.get("filename", ""), data.get("subfolder", ""), data.get("type", "output"))
        except Exception as e:  # noqa: BLE001
            return _bad(e)
        return web.json_response({"ok": True, "path": path})

    @routes.get("/cca_generator/media_dirs")
    async def cca_generator_media_dirs(request):
        return web.json_response({"kinds": media_dirs.info(), "options": media_dirs.options()})

    @routes.post("/cca_generator/media_dirs")
    async def cca_generator_media_dirs_edit(request):
        try:
            data = await request.json()
            if data.get("action") == "add":
                path = media_dirs.add(data.get("kind"), data.get("path"))
            elif data.get("action") == "option":
                media_dirs.set_option(data.get("kind"), data.get("path"))
                path = ""
            elif data.get("action") == "remove":
                media_dirs.remove(data.get("kind"), data.get("path"))
                path = data.get("path")
            else:
                raise ValueError(tr("action が不正です"))
        except Exception as e:  # noqa: BLE001
            return _bad(e)
        return web.json_response({"ok": True, "path": path})

    @routes.post("/cca_generator/pick_folder")
    async def cca_generator_pick_folder(request):
        try:
            data = await request.json()
            path = await media_dirs.pick_folder(data.get("initial") or "", data.get("title") or "")
        except Exception as e:  # noqa: BLE001
            return _bad(e)
        return web.json_response({"ok": True, "path": path})

    @routes.get("/cca_generator/file_check")
    async def cca_generator_file_check(request):
        from .panel import KNOWN_BROKEN, file_problem
        kind = request.query.get("kind", "")
        name = request.query.get("name", "")
        if kind not in model_dirs.KINDS:
            return _bad("kind が不正です")
        try:
            path = folder_paths.get_full_path(kind, name) if name else None
        except Exception:
            path = None
        prob = file_problem(path) if path else None
        base = os.path.basename(name.replace("\\", "/")).lower()
        return web.json_response({"ok": True, "found": bool(path), "broken": bool(prob),
                                  "size": (prob or {}).get("size"), "need": (prob or {}).get("need"),
                                  "better": KNOWN_BROKEN.get(base) if prob else None, "path": path or ""})

    @routes.get("/cca_generator/file_help")
    async def cca_generator_file_help(request):
        kind = request.query.get("kind", "")
        name = request.query.get("name", "")
        if kind not in model_dirs.KINDS:
            return _bad("kind が不正です")
        info = model_dirs.info().get(kind)
        if not info["paths"]:
            try:
                first = folder_paths.get_folder_paths(kind)[0]
                info = {**info, "paths": [{"path": first, "registered": first, "custom": False,
                                            "source": "default", "real": "", "count": 0}]}
            except Exception:
                pass
        return web.json_response({"kind": kind, "label": info["label"], "folders": info["paths"],
                                  "links": links_for(name, kind)})

    @routes.get("/cca_generator/edit_format")
    async def cca_generator_edit_format(request):
        try:
            info = edit_format_info(request.query.get("format", ""), request.query.get("name", ""))
        except Exception as e:  # noqa: BLE001
            return _bad(str(e))
        return web.json_response(info)

    @routes.post("/cca_generator/preset")
    async def cca_generator_save_preset(request):
        try:
            data = await request.json()
            name = store.save_preset(data.get("name"), data.get("positive"), data.get("negative"), data.get("group") or "")
        except Exception as e:  # noqa: BLE001
            return _bad(e)
        return web.json_response({"ok": True, "name": name})

    @routes.post("/cca_generator/audio/prompt")
    async def cca_generator_audio_prompt(request):
        try:
            from .prefix import expand_prefix
            v = dict((await request.json()).get("values") or {})
            v["_aprefix"] = expand_prefix(v.get("audio_output_prefix") or "audio/CCA")
            v["_vprefix"] = expand_prefix(v.get("video_output_prefix") or "video/CCA")
            prompt, kind, used = audiogen.build_prompt(v)
            return web.json_response({"ok": True, "prompt": prompt, "kind": kind, "used": used})
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.post("/cca_generator/audio/transcribe")
    async def cca_generator_audio_transcribe(request):
        try:
            d = await request.json()
            return web.json_response({"ok": True, "prompt": audiogen.transcribe_prompt(d.get("value"), d.get("model"), d.get("lang"))})
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.post("/cca_generator/preset/hide")
    async def cca_generator_hide_preset(request):
        try:
            data = await request.json()
            store.hide_builtin(data.get("id"))
        except Exception as e:  # noqa: BLE001
            return _bad(e)
        return web.json_response({"ok": True})

    @routes.post("/cca_generator/preset/unhide")
    async def cca_generator_unhide_preset(request):
        try:
            data = await request.json()
            n = store.unhide_builtin(data.get("base"), data.get("task"))
        except Exception as e:  # noqa: BLE001
            return _bad(e)
        return web.json_response({"ok": True, "restored": n})

    @routes.get("/cca_generator/wildcards")
    async def cca_generator_wildcards(request):
        try:
            return web.json_response(wildcards.listing())
        except Exception as e:  # noqa: BLE001
            return _bad(e)

    @routes.post("/cca_generator/wildcards/save")
    async def cca_generator_wildcards_save(request):
        try:
            data = await request.json()
            name = wildcards.save(data.get("name"), data.get("lines"), data.get("old"))
        except Exception as e:  # noqa: BLE001
            return _bad(e)
        return web.json_response({"ok": True, "name": name})

    @routes.post("/cca_generator/wildcards/delete")
    async def cca_generator_wildcards_delete(request):
        try:
            data = await request.json()
            existed = wildcards.delete(data.get("name"), bool(data.get("revert")))
        except Exception as e:  # noqa: BLE001
            return _bad(e)
        return web.json_response({"ok": True, "deleted": existed})

    @routes.post("/cca_generator/wildcards/unhide")
    async def cca_generator_wildcards_unhide(request):
        try:
            n = wildcards.unhide()
        except Exception as e:  # noqa: BLE001
            return _bad(e)
        return web.json_response({"ok": True, "restored": n})

    @routes.post("/cca_generator/tile")
    async def cca_generator_tile(request):
        try:
            data = await request.json()
            res = await asyncio.to_thread(tile.make, data.get("images"), data.get("opts"))
        except Exception as e:  # noqa: BLE001
            return _bad(e)
        return web.json_response({"ok": True, **res})

    @routes.get("/cca_generator/videoedit_eq")
    async def cca_generator_videoedit_eq(request):
        return web.json_response({"ok": True, "custom": store.videoedit_eq()})

    @routes.post("/cca_generator/videoedit_eq")
    async def cca_generator_videoedit_eq_save(request):
        try:
            data = await request.json()
            store.save_videoedit_eq(data.get("custom"))
        except Exception as e:  # noqa: BLE001
            return _bad(e)
        return web.json_response({"ok": True})

    @routes.get("/cca_generator/tile_settings")
    async def cca_generator_tile_settings(request):
        return web.json_response({"ok": True, "values": store.tile_settings()})

    @routes.post("/cca_generator/tile_settings")
    async def cca_generator_tile_settings_save(request):
        try:
            data = await request.json()
            store.save_tile_settings(data.get("values"))
        except Exception as e:  # noqa: BLE001
            return _bad(e)
        return web.json_response({"ok": True})

    @routes.get("/cca_generator/ms_data")
    async def cca_generator_ms_data(request):
        return web.json_response({"ok": True, **store.ms_data(request.query.get("part") == "prefs")})

    @routes.post("/cca_generator/ms_data")
    async def cca_generator_ms_data_save(request):
        try:
            data = await request.json()
            store.save_ms_data(data)
        except Exception as e:  # noqa: BLE001
            return _bad(e)
        return web.json_response({"ok": True})

    @routes.post("/cca_generator/preset/delete")
    async def cca_generator_delete_preset(request):
        try:
            data = await request.json()
            existed = store.delete_preset(data.get("name"), data.get("group") or "")
        except Exception as e:  # noqa: BLE001
            return _bad(e)
        return web.json_response({"ok": True, "deleted": existed})

    try:
        from . import partrec
        partrec.register(routes, web)
    except Exception as e:  # noqa: BLE001
        print(f"[CCA Generator] 画像認識を登録できませんでした: {e}")
    try:
        from . import story
        story.register(routes, web)
        from . import shelf
        shelf.register(routes, web)
        from . import office
        office.register(routes, web)
    except Exception as e:  # noqa: BLE001
        print(f"[CCA Generator] ストーリーメイカーを登録できませんでした: {e}")
    try:
        from . import api
        api.register(routes, web)
    except Exception as e:  # noqa: BLE001
        print(f"[CCA Generator] API を登録できませんでした: {e}")
    return True


def register_prompt_hook():
    try:
        from server import PromptServer
    except Exception:
        return False
    instance = getattr(PromptServer, "instance", None)
    if instance is None or not hasattr(instance, "add_on_prompt_handler"):
        return False
    from .split import on_prompt
    instance.add_on_prompt_handler(on_prompt)
    return True

import hashlib
import hmac
import json
import os
import secrets
import threading

import folder_paths

from . import debugmode
from .i18n import tr
from .specs import MODEL_TYPES, TASK_KEYS, TASKS_ALL, TYPE_KEYS

_lock = threading.Lock()
STATE_FILE = "state_v2.json"
PRESET_FILE = "prompt_presets.json"
AUDIO_PRESET_FILE = "audio_presets.json"
HIDDEN_FILE = "prompt_presets_hidden.json"
MAX_PRESET_NAME = 80
MAX_PRESETS = 500
ALLOWED_KEYS = set(TYPE_KEYS) | set(TASK_KEYS)


def _base_dir():
    try:
        base = folder_paths.get_user_directory()
    except Exception:
        base = os.path.join(getattr(folder_paths, "base_path", os.getcwd()), "user")
    d = debugmode.user_dir(base)
    os.makedirs(d, exist_ok=True)
    return d


def _read(name, default):
    path = os.path.join(_base_dir(), name)
    try:
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
        return data if isinstance(data, type(default)) else default
    except FileNotFoundError:
        return default
    except Exception:
        try:
            os.replace(path, path + ".broken")
        except Exception:
            pass
        return default


def _write(name, data):
    path = os.path.join(_base_dir(), name)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    os.replace(tmp, path)


def _empty_state():
    return {"last": {}, "last_task": {}, "types": {}, "tasks": {}}


def _state():
    state = _read(STATE_FILE, _empty_state())
    for k, v in _empty_state().items():
        if not isinstance(state.get(k), dict):
            state[k] = v
    return state


def load_all():
    with _lock:
        return {"state": _state(), "presets": _read(PRESET_FILE, {}), "hidden": _hidden(),
                "audio_presets": _read(AUDIO_PRESET_FILE, {})}


def _hidden():
    data = _read(HIDDEN_FILE, {})
    return [x for x in data.get("hidden", []) if isinstance(x, str)]


def hide_builtin(preset_id):
    preset_id = str(preset_id or "").strip()
    if preset_id.count("|") < 2:
        raise ValueError(tr('プリセットの指定が不正です'))
    with _lock:
        hidden = _hidden()
        if preset_id not in hidden:
            hidden.append(preset_id)
            _write(HIDDEN_FILE, {"hidden": hidden})


def unhide_builtin(base, task):
    prefix = f"{base}|{task}|"
    with _lock:
        hidden = _hidden()
        keep = [x for x in hidden if not x.startswith(prefix)]
        if len(keep) != len(hidden):
            _write(HIDDEN_FILE, {"hidden": keep})
        return len(hidden) - len(keep)


def _pick(values):
    if not isinstance(values, dict):
        return {}
    return {k: v for k, v in values.items()
            if k in ALLOWED_KEYS and isinstance(v, (str, int, float, bool))}


def save_state(payload):
    mt, task = payload.get("model_type"), payload.get("task")
    if mt not in MODEL_TYPES or task not in TASKS_ALL:
        raise ValueError(tr('model_type / task が不正です'))
    with _lock:
        state = _state()
        state["types"][mt] = _pick(payload.get("type_values"))
        state["tasks"][f"{mt}::{task}"] = _pick(payload.get("task_values"))
        state["last_task"][mt] = task
        state["last"] = {"model_type": mt, "task": task}
        _write(STATE_FILE, state)


def reset_state(model_type=None):
    with _lock:
        state = _state()
        if model_type:
            state["types"].pop(model_type, None)
            for k in [k for k in state["tasks"] if k.startswith(model_type + "::")]:
                state["tasks"].pop(k)
        else:
            state = _empty_state()
        _write(STATE_FILE, state)


def _preset_file(group):
    return AUDIO_PRESET_FILE if group == "audio" else PRESET_FILE


def save_preset(name, positive, negative, group=""):
    name = (name or "").strip()[:MAX_PRESET_NAME]
    if not name:
        raise ValueError(tr('プリセット名が空です'))
    with _lock:
        presets = _read(_preset_file(group), {})
        if name not in presets and len(presets) >= MAX_PRESETS:
            raise ValueError(tr('プリセット数の上限です'))
        presets[name] = {"positive": str(positive or ""), "negative": str(negative or "")}
        _write(_preset_file(group), presets)
    return name


def delete_preset(name, group=""):
    with _lock:
        presets = _read(_preset_file(group), {})
        existed = presets.pop(name, None) is not None
        if existed:
            _write(_preset_file(group), presets)
    return existed


TILE_FILE = "tile_settings.json"
TILE_MAX_TEXT = 4000


def tile_settings():
    return _read(TILE_FILE, {})


def _clean_prefs(values, nest):
    out = {}
    for k, v in list(values.items())[:100]:
        if not isinstance(k, str) or len(k) > 40:
            continue
        if isinstance(v, bool) or isinstance(v, (int, float)):
            out[k] = v
        elif isinstance(v, str):
            out[k] = v[:TILE_MAX_TEXT]
        elif isinstance(v, dict) and nest:
            out[k] = _clean_prefs(v, False)
    return out


MS_PREFS_FILE = "ms_prefs.json"
MS_PRESET_FILE = "ms_presets.json"
MS_IGNORED_FILE = "ms_ignored.json"
MS_MAX_IGNORED = 300


MS_MAX_LOGOS = 24
MS_MAX_LOGO_BYTES = 12_000_000


def ms_data(prefs_only=False):
    out = {"prefs": _read(MS_PREFS_FILE, {})}
    if not prefs_only:
        out["presets"] = _read(MS_PRESET_FILE, {})
        out["ignored"] = [x for x in _read(MS_IGNORED_FILE, {}).get("hidden", []) if isinstance(x, str)]
    return out


def _clean_logos(values):
    out = []
    for o in (values if isinstance(values, list) else [])[:MS_MAX_LOGOS]:
        src = o.get("src") if isinstance(o, dict) else None
        if not (isinstance(src, str) and src.startswith("data:image/") and len(src) <= MS_MAX_LOGO_BYTES):
            continue
        item = {"src": src, "tone": o.get("tone") if o.get("tone") in ("gray", "bw") else ""}
        for k in ("id", "x", "y", "w", "thr"):
            try:
                item[k] = float(o.get(k))
            except (TypeError, ValueError):
                pass
        out.append(item)
    return out


def save_ms_data(data):
    if not isinstance(data, dict):
        raise ValueError(tr('設定の形が不正です'))
    with _lock:
        if isinstance(data.get("prefs"), dict):
            _write(MS_PREFS_FILE, _clean_prefs(data["prefs"], True))
        if isinstance(data.get("presets"), dict):
            out = {}
            for k, v in list(data["presets"].items())[:MAX_PRESETS]:
                if isinstance(k, str) and k.split("::", 1)[0] in ("fmt", "colo") and 0 < len(k) <= MAX_PRESET_NAME + 6 and isinstance(v, dict):
                    body = dict(v)
                    logos = body.pop("logos", None)
                    out[k] = _clean_prefs(body, True)
                    if logos is not None:
                        out[k]["logos"] = _clean_logos(logos)
            _write(MS_PRESET_FILE, out)
        if isinstance(data.get("ignored"), list):
            _write(MS_IGNORED_FILE, {"hidden": [str(x)[:400] for x in data["ignored"] if isinstance(x, str)][-MS_MAX_IGNORED:]})


def save_tile_settings(values):
    if not isinstance(values, dict):
        raise ValueError(tr('設定の形が不正です'))
    out = _clean_prefs(values, True)
    with _lock:
        _write(TILE_FILE, out)
    return out


EQ_FILE = "videoedit_eq.json"


def videoedit_eq():
    return _read(EQ_FILE, {}).get("custom")


def save_videoedit_eq(values):
    if not isinstance(values, list) or len(values) != 10:
        raise ValueError(tr('設定の形が不正です'))
    with _lock:
        _write(EQ_FILE, {"custom": [max(-12.0, min(12.0, float(v))) for v in values]})


STYLE_FILE = "text_styles.json"
# 画面の書式の項目(web/cca_text.js の STYLE_KEYS)と同じにする(足りないと、テンプレートで書式が戻らない)
STYLE_KEYS = ("font", "size", "color", "colorA", "stroke", "strokeWidth", "strokeGap", "strokeFront", "strokeDx", "strokeDy", "strokeAlpha",
              "bg", "bgAlpha", "bgPadX", "bgPadY", "bgOffX", "bgOffY", "bgRadius", "strokeBlur")


def _clean_style(style):
    out = {}
    for k in STYLE_KEYS:
        if k in (style or {}):
            v = style[k]
            if k in ("font", "color", "stroke", "bg"):
                out[k] = str(v)[:512]
            elif k == "strokeFront":
                out[k] = bool(v)
            else:
                try:
                    out[k] = float(v)
                except (TypeError, ValueError):
                    pass
    return out


def text_styles():
    data = _read(STYLE_FILE, {})
    user = data.get("user") if isinstance(data.get("user"), dict) else {}
    hidden = [str(x) for x in data.get("hidden", []) if isinstance(x, str)]
    return user, hidden


def save_text_style(name, style):
    name = (name or "").strip()[:MAX_PRESET_NAME]
    if not name:
        raise ValueError(tr('テンプレートの名前が空です'))
    with _lock:
        data = _read(STYLE_FILE, {})
        user = data.get("user") if isinstance(data.get("user"), dict) else {}
        if name not in user and len(user) >= MAX_PRESETS:
            raise ValueError(tr('テンプレートの数の上限です'))
        user[name] = _clean_style(style)
        data["user"] = user
        _write(STYLE_FILE, data)
    return name


def delete_text_style(name):
    with _lock:
        data = _read(STYLE_FILE, {})
        user = data.get("user") if isinstance(data.get("user"), dict) else {}
        existed = user.pop(name, None) is not None
        if existed:
            data["user"] = user
            _write(STYLE_FILE, data)
    return existed


def hide_text_style(name, hide=True):
    with _lock:
        data = _read(STYLE_FILE, {})
        hidden = [x for x in data.get("hidden", []) if isinstance(x, str)]
        if hide and name and name not in hidden:
            hidden.append(name)
        elif not hide:
            hidden = [x for x in hidden if name and x != name] if name else []
        data["hidden"] = hidden
        _write(STYLE_FILE, data)
    return hidden


API_AUTH_FILE = "api_auth.json"
API_KEY_ENV = "CCA_API_KEY"


def _key_hash(key):
    return hashlib.sha256(str(key).encode("utf-8")).hexdigest()


def api_key_status():
    env = bool(os.environ.get(API_KEY_ENV, "").strip())
    with _lock:
        saved = _read(API_AUTH_FILE, {})
    key = env or bool(saved.get("hash"))
    return {"state": "key" if key else "open" if saved.get("open") else "closed", "enabled": key, "env": env}


def api_key_check(candidate):
    env = os.environ.get(API_KEY_ENV, "").strip()
    with _lock:
        saved = _read(API_AUTH_FILE, {})
    if not env and not saved.get("hash"):
        return None if saved.get("open") else "closed"
    candidate = str(candidate or "")
    ok = False
    if env:
        ok = hmac.compare_digest(_key_hash(candidate), _key_hash(env))
    if saved.get("hash") and not ok:
        ok = hmac.compare_digest(_key_hash(candidate), saved["hash"])
    return ok


def set_api_key(key=None):
    if key is not None and not str(key).strip():
        with _lock:
            _write(API_AUTH_FILE, {"open": True})
        return None
    if key is None:
        key = "cca-" + secrets.token_urlsafe(32)
    key = str(key).strip()
    if len(key) < 8:
        raise ValueError(tr("キーは 8 文字以上にしてください"))
    with _lock:
        _write(API_AUTH_FILE, {"hash": _key_hash(key)})
    return key


def clear_api_key():
    with _lock:
        _write(API_AUTH_FILE, {})
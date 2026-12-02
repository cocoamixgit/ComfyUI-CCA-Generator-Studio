"""Unlimited-SVG (image -> SVG) with the custom node ComfyUI-UnlimitedSVG (Nynxz, Apache-2.0)."""
from .audiogen import _file, _num, _opts, _pick
from .specs import TYPE_INFO

DEFAULT_PROMPT = "<image> SVG:"
SIZES = (2048, 1280, 1024)


def build_prompt(v):
    from .panel import _require_file
    from .prefix import expand_prefix
    mt = v.get("model_type")
    info = TYPE_INFO.get(mt)
    if not info or info.get("gen") != "usvg":
        raise ValueError(f"SVG の種別ではありません: {mt}")
    image = _file(v.get("image"), "SVG にする画像")
    clip = str(v.get("clip_name") or "").strip()
    _require_file(clip, "text_encoders", "モデル", mt, field="clip_name")
    o = _opts(mt, v.get("audio_opts"))
    try:
        seed = max(0, int(v.get("seed") or 0)) % (2 ** 64)
    except (TypeError, ValueError):
        seed = 0
    temperature = _num(o["temperature"], 0.0, 0.0, 2.0)
    max_tokens = _num(o["max_tokens"], 30000, 64, 32768, int)
    size = int(_pick(_num(o["image_size"], 2048, cast=int), SIZES, 2048))
    p = {
        "img": {"class_type": "LoadImage", "inputs": {"image": image}},
        "clip": {"class_type": "CLIPLoader", "inputs": {"clip_name": clip, "type": "stable_diffusion", "device": "default"}},
        "svg": {"class_type": "UnlimitedSVG_ImageToSVG", "inputs": {
            "model": ["clip", 0], "image": ["img", 0], "temperature": temperature, "max_tokens": max_tokens, "seed": seed,
            "top_p": _num(o["top_p"], 1.0, 0.0, 1.0), "top_k": _num(o["top_k"], 0, 0, 1000, int),
            "repetition_penalty": _num(o["repetition_penalty"], 1.0, 0.5, 2.0),
            "no_repeat_ngram_size": _num(o["no_repeat_ngram_size"], 0, 0, 64, int), "image_size": size,
            "prompt": str(o.get("prompt") or "").strip() or DEFAULT_PROMPT,
            "auto_close_svg": bool(o.get("auto_close_svg", True)), "crop_to_aspect": bool(o.get("crop_to_aspect"))}},
        "out": {"class_type": "SaveSVGNode", "inputs": {"svg": ["svg", 0], "filename_prefix": expand_prefix("svg/CCA")}},
    }
    used = {"model_type": mt, "task": "I2I", "positive": "", "negative": "", "template": "", "seed": seed,
            "steps": None, "cfg": None, "model": clip,
            "opts": {"image": image, "temperature": temperature, "max_tokens": max_tokens, "image_size": size}}
    return p, "image", used

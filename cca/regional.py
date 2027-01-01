import json
import math
import logging
import re

import torch

import nodes as comfy_nodes

ADV_BASES = ("Anima", "MOSS", "Krea2", "Illustrious", "FLUX.3", "FLUX.2", "SDXL", "SD1.5")
UNET_BASES = ("Illustrious", "SDXL", "SD1.5")
TURBO_GAIN = 3.0
PRESET_REC, PRESET_CUSTOM = "おすすめ", "自分の設定"
METHOD_AUTO = "自動(モデルに合わせる)"
METHOD_VALUE = "Value に負の重みを掛ける(UNet 系だけ)"
METHOD_DIFF = "予測の差を引く"
FEATHER_DEFAULT, MARGIN_DEFAULT = 3.0, 8
NEGW_PRESET_KEYS = ("negw_method", "negw_strength", "negw_turbo_gain")
REGIONAL_PRESET_KEYS = ("regional_common", "regional_switch", "regional_feather", "regional_margin", "regional_rate", "regional_main_first", "regional_main_start")
PRESET_KEYS = {"negw": NEGW_PRESET_KEYS, "regional": REGIONAL_PRESET_KEYS}
NEGW_META_KEYS = ("negw_enable",) + NEGW_PRESET_KEYS
REGIONAL_META_KEYS = ("regional_enable", "layout_native") + REGIONAL_PRESET_KEYS


def _f(v, d):
    try:
        return float(v)
    except (TypeError, ValueError):
        return float(d)


def adv_presets():
    from .specs import TYPE_INFO
    return {mt: {"negw": {"negw_method": METHOD_VALUE if is_unet(mt) else METHOD_DIFF, "negw_strength": 1.0,
                          "negw_turbo_gain": TURBO_GAIN},
                 "regional": {"regional_common": False, "regional_switch": 0,
                              "regional_feather": FEATHER_DEFAULT, "regional_margin": MARGIN_DEFAULT,
                               "regional_rate": 100, "regional_main_first": 0, "regional_main_start": 0}}
            for mt in TYPE_INFO if adv_supported(mt, "T2I")}


_NEG = re.compile(r"\(([^()]*?):\s*(-\d+(?:\.\d+)?|-\.\d+)\s*\)")


def adv_supported(model_type, task):
    if task != "T2I":
        return False
    mt = str(model_type or "")
    return any(mt == b or mt.startswith(b + " ") for b in ADV_BASES)


def is_unet(model_type):
    mt = str(model_type or "")
    return any(mt == b for b in UNET_BASES)


def extract_negw(text):
    terms = []

    def take(m):
        word = m.group(1).strip()
        if word:
            terms.append((word, abs(float(m.group(2)))))
        return ""
    out = _NEG.sub(take, str(text or ""))
    out = re.sub(r"\s*,(\s*,)+", ",", out)
    out = re.sub(r"^\s*,\s*|\s*,\s*$", "", out)
    return out, terms


def strip_boxes(value):
    try:
        data = json.loads(value) if isinstance(value, str) and value.strip() else None
    except ValueError:
        return value, []
    if not isinstance(data, dict) or not isinstance(data.get("boxes"), list):
        return value, []
    terms = []
    for b in data["boxes"]:
        if isinstance(b, dict):
            for k in ("desc", "text"):
                if isinstance(b.get(k), str):
                    b[k], t = extract_negw(b[k])
                    terms += t
    return json.dumps(data, ensure_ascii=False), terms


def _build_config(inputs, model_type, task, positive, negative, boxes=""):
    if not adv_supported(model_type, task):
        return None, positive, boxes
    cfg, pos = {}, positive
    if inputs.get("negw_enable"):
        pos, terms = extract_negw(positive)
        boxes, bterms = strip_boxes(boxes)
        terms += bterms
        if terms:
            cfg["negw"] = {"text": ", ".join(t for t, _ in terms),
                             "weight": sum(w for _, w in terms) / len(terms) * float(inputs.get("negw_strength", 1.0)),
                             "base": pos, "neg": str(negative or ""),
                             "unet": is_unet(model_type) and str(inputs.get("negw_method") or "").strip() != METHOD_DIFF,
                             "gain": max(0.0, _f(inputs.get("negw_turbo_gain"), TURBO_GAIN))}
    from .layout import parse_boxes
    boxes_obj = [b for b in (parse_boxes(boxes) if boxes else []) if b["desc"]]
    from .layout import boxes_in_prompt
    if inputs.get("regional_enable"):
        if not boxes_obj:
            print("[CCA Generator] 範囲別指定: 何か書いた枠がありません"
                  "(「▭ 枠で配置を指定する」で範囲を描き、枠ごとに描きたいものを書いてください)")
        else:
            from .specs import layout_kind
            cfg["regional"] = {
                "rects": [(b["x"], b["y"], b["x"] + b["w"], b["y"] + b["h"]) for b in boxes_obj],
                "shapes": [{"shape": b["shape"], "fx": b["fx"], "fy": b["fy"], "rot": b.get("rot", 0)} for b in boxes_obj],
                "prompts": [b["desc"] for b in boxes_obj],
                "negatives": [],
                "switch": max(0.0, min(100.0, float(inputs.get("regional_switch", 0) or 0))) / 100.0,
                "feather": max(0.5, _f(inputs.get("regional_feather"), FEATHER_DEFAULT)),
                "margin": max(0, int(_f(inputs.get("regional_margin"), MARGIN_DEFAULT))),
                "common": bool(inputs.get("regional_common", False)),
                "rate": max(0.0, min(100.0, _f(inputs.get("regional_rate"), 100))) / 100.0,
                "main_start": max(0.0, min(100.0, _f(inputs.get("regional_main_start"), 0))) / 100.0,
                "main_first": max(0.0, min(100.0, _f(inputs.get("regional_main_first"), 0))) / 100.0,
                "pos": pos, "neg": str(negative or ""),
                # 枠の内容をメインに組み込んだときは、メインだけの区間は枠なしの文で描く
                "plain_main": boxes_in_prompt(dict(inputs, model_type=model_type, task=task)),
            }
    return (json.dumps(cfg) if cfg else None), pos, boxes


def _encode(clip, text):
    try:
        cls = comfy_nodes.NODE_CLASS_MAPPINGS["CLIPTextEncode"]
        res = getattr(cls(), cls.FUNCTION)(clip=clip, text=text)
        res = res.result if hasattr(res, "result") else res
        cond = res[0]
    except Exception:  # noqa: BLE001
        cond = clip.encode_from_tokens_scheduled(clip.tokenize(text))
    return cond[0][0], cond[0][1]


def _fit(t, length, zero):
    n = t.shape[1]
    if n == length:
        return t
    if n > length:
        return t[:, :length]
    if zero:
        pad = torch.zeros((t.shape[0], length - n, *t.shape[2:]), dtype=t.dtype, device=t.device)
        return torch.cat([t, pad], dim=1)
    reps = -(-length // n)
    return torch.cat([t] * reps, dim=1)[:, :length]


def _poly(shape, fx, fy):
    pts = {"tri1": [(0, 0), (1, 0), (0, 1)], "tri2": [(0, 1), (1, 1), (0.5, 0)],
           "tri3": [(0, 1), (0.75, 0), (1, 0.45)]}.get(shape)
    if not pts:
        return None
    return [((1 - px) if fx else px, (1 - py) if fy else py) for px, py in pts]


def _rot_bbox(rect, rot, h, w):
    rot = float(rot or 0)
    if not rot:
        return rect
    x0, y0, x1, y1 = rect
    cx, cy, hw, hh = (x0 + x1) / 2 * w, (y0 + y1) / 2 * h, (x1 - x0) / 2 * w, (y1 - y0) / 2 * h
    c, s = math.cos(math.radians(rot)), math.sin(math.radians(rot))
    xs = [cx + dx * c - dy * s for dx in (-hw, hw) for dy in (-hh, hh)]
    ys = [cy + dx * s + dy * c for dx in (-hw, hw) for dy in (-hh, hh)]
    return (max(0.0, min(xs) / w), max(0.0, min(ys) / h), min(1.0, max(xs) / w), min(1.0, max(ys) / h))


def _make_mask(rect, x, like, shape=None, feather=3.0):
    h, w = x.shape[-2], x.shape[-1]
    x0, y0, x1, y1 = rect
    kind = (shape or {}).get("shape", "rect")
    shp = (1, 1) + (1,) * (x.dim() - 4) + (h, w)
    rot = float((shape or {}).get("rot") or 0)
    if kind in ("circle", "tri1", "tri2", "tri3") or rot:
        ys = (torch.arange(h, dtype=torch.float32, device=like.device) + 0.5)[:, None].expand(h, w)
        xs = (torch.arange(w, dtype=torch.float32, device=like.device) + 0.5)[None, :].expand(h, w)
        bx0, bx1, by0, by1 = x0 * w, x1 * w, y0 * h, y1 * h
        if rot:
            c, s = math.cos(math.radians(rot)), math.sin(math.radians(rot))
            mx, my = (bx0 + bx1) / 2, (by0 + by1) / 2
            xs, ys = mx + (xs - mx) * c + (ys - my) * s, my - (xs - mx) * s + (ys - my) * c
        if kind == "rect":
            d = torch.minimum(torch.minimum(xs - bx0, bx1 - xs), torch.minimum(ys - by0, by1 - ys))
            return ((d + 0.5) / feather).clamp(0, 1).to(like.dtype).reshape(shp)
        if kind == "circle":
            rx, ry = max((bx1 - bx0) / 2, 0.5), max((by1 - by0) / 2, 0.5)
            d = (((xs - (bx0 + bx1) / 2) / rx) ** 2 + ((ys - (by0 + by1) / 2) / ry) ** 2).sqrt()
            m = ((1 - d) * min(rx, ry) / feather).clamp(0, 1)
        else:
            pts = [(bx0 + px * (bx1 - bx0), by0 + py * (by1 - by0))
                   for px, py in _poly(kind, bool(shape.get("fx")), bool(shape.get("fy")))]
            cx, cy = sum(p[0] for p in pts) / 3, sum(p[1] for p in pts) / 3
            m = torch.ones_like(xs)
            for i in range(3):
                (ax, ay), (bx, by) = pts[i], pts[(i + 1) % 3]
                if (ax == bx and ax in (0.0, float(w))) or (ay == by and ay in (0.0, float(h))):
                    continue
                ex, ey = bx - ax, by - ay
                ln = max((ex * ex + ey * ey) ** 0.5, 1e-6)
                sgn = 1.0 if ((cx - ax) * ey - (cy - ay) * ex) * (1.0) > 0 else -1.0
                dist = sgn * ((xs - ax) * ey - (ys - ay) * ex) / ln
                m = torch.minimum(m, ((dist + 0.5) / feather).clamp(0, 1))
        return m.to(like.dtype).reshape(shp)

    def axis(n, a, b):
        i = torch.arange(n, dtype=torch.float32, device=like.device) + 0.5
        lo = ((i - a) / feather).clamp(0, 1) if a > 0.5 else torch.ones_like(i)
        hi = ((b - i) / feather).clamp(0, 1) if b < n - 0.5 else torch.ones_like(i)
        return lo * hi
    m = axis(h, y0 * h, y1 * h)[:, None] * axis(w, x0 * w, x1 * w)[None, :]
    return m.to(like.dtype).reshape(shp)


def build_config(inputs, model_type, task, positive, negative, boxes=""):
    from .layout import boxes_used
    if not boxes_used(dict(inputs, model_type=model_type, task=task)):
        boxes = ""  # 使わない枠は、枠の中のマイナス指定も含めて生成に入れない
    cfg, pos, bx = _build_config(inputs, model_type, task, positive, negative, boxes)
    return cfg, pos, bx


def _crop_box(rect, h, w, mult=8, margin=8, minsz=16):
    def axis(a, b, total):
        lo, hi = int(a * total) - margin, -int(-b * total // 1) + margin
        lo, hi = max(0, lo // mult * mult), min(total, -(-hi // mult) * mult)
        if hi - lo < minsz:
            hi = min(total, lo + minsz)
            lo = max(0, hi - minsz)
        return lo, hi
    x0, x1 = axis(rect[0], rect[2], w)
    y0, y1 = axis(rect[1], rect[3], h)
    return y0, y1, x0, x1


TEXT_KEYS = ("c_crossattn", "y", "attention_mask", "t5xxl_ids", "t5xxl_weights")
FIT_KEYS = ("c_crossattn", "attention_mask", "t5xxl_ids", "t5xxl_weights")


def _text_conds(base, x, enc):
    emb, extra = enc
    params = dict(extra or {})
    params.update(cross_attn=emb, device=x.device, noise=x, prompt_type="positive")
    params.setdefault("width", x.shape[-1] * 8)
    params.setdefault("height", x.shape[-2] * 8)
    try:
        out = base.extra_conds(**params)
        res = {}
        for k in TEXT_KEYS:
            v = out.get(k) if hasattr(out, "get") else None
            t = getattr(v, "cond", v)
            if torch.is_tensor(t):
                res[k] = t
        if "c_crossattn" in res:
            return res
    except Exception:  # noqa: BLE001
        logging.exception("[CCA Generator] 文の条件をモデルの形に変換できませんでした(エンコーダーの出力をそのまま使います)")
    res = {"c_crossattn": emb}
    if "attention_mask" in (extra or {}):
        res["attention_mask"] = extra["attention_mask"]
    return res


def _take(t, like, n):
    return t.to(device=like.device, dtype=like.dtype).expand(n, *t.shape[1:])


def area_options(to, areas, index):
    # 枠ごとの参照画像(Anima): その枠を描くときだけ、その枠の参照画像に差し替える
    if areas is None:
        return None
    from ..third_party.anima_ref import NO_REF_KEY, OPTIONS_REF_KEY
    refs = areas["boxes"].get(index, areas["whole"])
    return {**to, OPTIONS_REF_KEY: refs, NO_REF_KEY: bool(to.get(NO_REF_KEY)) or not refs}


def area_latents(base, x, cc, enc):
    # その枠の参照画像の潜在画像に差し替える(参照の無い枠は、参照画像なしにする)
    out = {k: v for k, v in cc.items() if k not in ("ref_latents", "ref_latents_method")}
    if enc:
        params = dict(enc[1], cross_attn=enc[0], device=x.device, noise=x, prompt_type="positive")
        params.setdefault("width", x.shape[-1] * 8)
        params.setdefault("height", x.shape[-2] * 8)
        got = base.extra_conds(**params)
        for k in ("ref_latents", "ref_latents_method"):
            if k in got:
                v = getattr(got[k], "cond", got[k])
                out[k] = [t.to(x.device, x.dtype) for t in v] if isinstance(v, list) else v
    return out


class CCAGenAdv:
    CATEGORY = "cca_generator/internal"
    FUNCTION = "run"
    DESCRIPTION = "マイナス重み 相当 / 領域プロンプト 相当の処理をモデルに組み込む内部ノード(キュー投入時に自動で使われます)。"
    RETURN_TYPES = ("MODEL",)
    RETURN_NAMES = ("model",)

    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"model": ("MODEL",), "clip": ("CLIP",), "cfg": ("STRING", {"default": "{}"})}}

    @classmethod
    def VALIDATE_INPUTS(cls, **kwargs):
        return True

    def run(self, model, clip, cfg):
        c = json.loads(cfg or "{}")
        neg, reg = c.get("negw"), c.get("regional")
        if not neg and not reg:
            return (model,)
        m = model.clone()
        base = m.model
        state = {"failed": False, "mode": None}
        enc_neg = _encode(clip, neg["text"]) if neg else None
        w = float(neg["weight"]) if neg else 0.0
        gain_t = float(neg.get("gain", TURBO_GAIN)) if neg else TURBO_GAIN
        feather = float(reg.get("feather", FEATHER_DEFAULT)) if reg else FEATHER_DEFAULT
        margin = int(reg.get("margin", MARGIN_DEFAULT)) if reg else MARGIN_DEFAULT
        unet = bool(neg and neg["unet"])
        if unet:
            count = enc_neg[0].shape[1]

            def attn2(q, k, v, extra):
                cu = extra.get("cond_or_uncond")
                if not cu or v.shape[1] < count or v.shape[0] % len(cu):
                    return q, k, v
                v = v.clone()
                n = v.shape[0] // len(cu)
                for i, t in enumerate(cu):
                    v[i * n:(i + 1) * n, -count:] *= (-w if t == 0 else 0.0)
                return q, k, v
            m.set_model_attn2_patch(attn2)
            state["mode"] = "unet"
        elif neg:
            state["mode"] = "sub"
            enc_pc = _encode(clip, ", ".join(t for t in (neg.get("base", ""), neg["text"]) if t))
            enc_nu = _encode(clip, ", ".join(t for t in (neg.get("neg", ""), neg["text"]) if t))
        enc_main = enc_main_pc = None
        if reg and reg.get("plain_main") and reg.get("main_first", 0) > reg.get("main_start", 0):
            enc_main = _encode(clip, reg["pos"])
            if neg and not unet:
                enc_main_pc = _encode(clip, ", ".join(t for t in (reg["pos"], neg["text"]) if t))
        regions = []
        if reg:
            for i, rect in enumerate(reg["rects"]):
                seg = reg["prompts"][i] if i < len(reg["prompts"]) else ""
                text = ", ".join(s for s in ((reg["pos"] if reg["common"] else ""), seg) if s)
                if not text:
                    regions.append(None)
                    continue
                nseg = reg["negatives"][i] if i < len(reg["negatives"]) else ""
                ntext = ", ".join(s for s in (reg["neg"], nseg) if s) if nseg else None
                sub_neg = bool(neg) and not unet
                regions.append({"rect": rect, "shape": (reg.get("shapes") or [None] * (i + 1))[i],
                                "pos": _encode(clip, text), "index": i,
                                "neg": _encode(clip, ntext) if ntext else None,
                                "nu": _encode(clip, ", ".join(t for t in (reg["neg"], nseg, neg["text"]) if t)) if sub_neg else None,
                                "pc": _encode(clip, ", ".join(t for t in (text, neg["text"]) if t)) if sub_neg else None})
        rects = [r["rect"] for r in regions if r]
        overlap = any(a[0] < b[2] and b[0] < a[2] and a[1] < b[3] and b[1] < a[3] for i, a in enumerate(rects) for b in rects[i + 1:])
        area_rate = float((reg or {}).get("rate", 1.0))
        cache = {}
        pct_cfg = (reg or {}).get("switch", 1.0)
        try:
            pct_cfg = float(pct_cfg)
        except (TypeError, ValueError):
            pct_cfg = 1.0
        if pct_cfg > 1.0:
            pct_cfg /= 100.0
        pct_cfg = max(0.0, min(1.0, pct_cfg))

        def early_phase(t, to):
            if (to or {}).get("cca_no_crop"):
                return False
            if pct_cfg >= 1.0:
                return True
            if pct_cfg <= 0.0:
                return False
            ts = float(t.flatten()[0])
            thr = None
            sig = (to or {}).get("sample_sigmas")
            try:
                if sig is not None and len(sig) > 1:
                    n = max(len(sig) - 1, 1)
                    # 枠の中に収める強さは、メインだけで描く手順を除いた範囲別の手順に対する割合
                    m0 = int(round(main_start * n))
                    m1 = int(round(main_first * n)) if main_first > main_start else m0
                    k = int(round(pct_cfg * (n - (m1 - m0))))
                    idx = min((k if k <= m0 else k + (m1 - m0)) - 1, n - 1)
                    thr = None if idx < 0 else float(sig[idx])
                    if idx < 0:
                        return False
            except Exception:  # noqa: BLE001
                thr = None
            if thr is None:
                if "thr" not in state:
                    try:
                        state["thr"] = float(base.model_sampling.percent_to_sigma(pct_cfg))
                    except Exception:  # noqa: BLE001
                        state["thr"] = None
                        logging.warning("[CCA Generator] 枠の中に収める強さ: 切り替えの位置を取れないので、ずっと枠の範囲だけを見て描きます")
                thr = state["thr"]
                if thr is None:
                    return True
            return ts >= thr * (1.0 - 1e-4) - 1e-6

        main_first = float((reg or {}).get("main_first", 0.0))

        main_start = float((reg or {}).get("main_start", 0.0))

        def middle_phase(t, to):
            # 範囲別 → メイン → 範囲別 の真ん中: main_start から main_first の位置まで
            if main_first <= main_start or main_only(t, to, main_start):
                return False
            return main_only(t, to, main_first)

        def main_only(t, to, upto):
            # 手順の最初から upto の位置までに入っているか
            if upto <= 0.0 or t is None:
                return False
            if upto >= 1.0:
                return True
            sig = (to or {}).get("sample_sigmas")
            if sig is not None and len(sig) > 1:
                idx = int(round(upto * (len(sig) - 1))) - 1
                if idx < 0:
                    return False
                thr = float(sig[idx])
            else:
                thr = float(base.model_sampling.percent_to_sigma(upto))
            return float(t.flatten()[0]) >= thr * (1.0 - 1e-4) - 1e-6

        def conds(x, key, enc):
            if key not in cache:
                cache[key] = _text_conds(base, x, enc)
            return cache[key]

        def with_neg(cc, cu, n, x):
            ctx = cc["c_crossattn"]
            add = enc_neg[0].to(ctx.device, ctx.dtype).expand(ctx.shape[0], -1, -1)
            out = dict(cc)
            out["c_crossattn"] = torch.cat([ctx, add], 1)
            return out

        def swap(cc, cu, n, pos, negsrc):
            rc = dict(cc)
            for key in TEXT_KEYS:
                ref = cc.get(key)
                if ref is None or not torch.is_tensor(ref):
                    continue
                parts = []
                for i, tp in enumerate(cu):
                    src = pos if tp == 0 else negsrc
                    parts.append(_take(src[key], ref, n) if src is not None and key in src
                                 else ref[i * n:(i + 1) * n])
                if key in FIT_KEYS and parts[0].dim() >= 2:
                    length = max(p.shape[1] for p in parts)
                    zero = key != "c_crossattn" or cc.get("attention_mask") is not None
                    parts = [_fit(p, length, zero) for p in parts]
                rc[key] = torch.cat(parts, 0)
            return rc

        def place(r, x, to):
            # 左に参照画像を並べているときは、範囲を右側(描く絵)の中へ移す
            pad = (to or {}).get("cca_ref_pad")
            if not pad or x.shape[-1] != sum(pad):
                return r["rect"]
            pw, w = pad
            x0, y0, x1, y1 = r["rect"]
            return ((pw + x0 * w) / (pw + w), y0, (pw + x1 * w) / (pw + w), y1)

        def body(x, cc, cu, run, t, to, n, aug, tur):
            use_tok = state["mode"] == "unet"
            main_pos = conds(x, ("main",), enc_main) if enc_main and x.dim() >= 4 and middle_phase(t, to) else None
            if aug:
                out = run(swap(cc, cu, n, main_pos, conds(x, ("nu",), enc_nu)))
            else:
                c0 = swap(cc, cu, n, main_pos, None) if main_pos is not None else cc
                out = run(with_neg(c0, cu, n, x) if use_tok else c0)
            base_out = out.clone() if (any(regions) and state["mode"] == "sub") else out
            if any(regions) and x.dim() >= 4 and not middle_phase(t, to):
                H, W = x.shape[-2], x.shape[-1]
                early = early_phase(t, to) if t is not None else True
                areas = (to or {}).get("cca_area_refs")
                ipa = (to or {}).get("cca_area_ipa") or set()  # Illustrious・SDXL: 参照画像を持つ枠の番号
                main = out  # メインのプロンプトで画像全体を見た結果
                floor = main  # 適用率を下げたときに近づく結果。参照画像を持つ枠の中は、参照画像の効き目の分を足して残す
                for j, r in enumerate((r for r in regions if r)):
                    # 参照画像を持つ枠は、その枠の範囲だけを見て描く(参照画像が枠の外へ出ないように)
                    near = early or (((areas is not None and r["index"] in areas["boxes"]) or r["index"] in ipa) and not overlap)
                    near = near and not (ipa and cc.get("control") is not None)  # ポーズの ControlNet は画像全体の大きさなので、切り出さない
                    y0, y1, x0, x1 = _crop_box(_rot_bbox(place(r, x, to), (r.get("shape") or {}).get("rot", 0), H, W), H, W, margin=margin) if near else (0, H, 0, W)
                    xc = x[..., y0:y1, x0:x1]
                    if aug and r.get("nu"):
                        negsrc = conds(xc, ("na", j, near), r["nu"])
                    else:
                        negsrc = conds(xc, ("n", j, near), r["neg"]) if r["neg"] else None

                    own = (to or {}).get("cca_area_conds")
                    own = own if own and cc.get("ref_latents_method") != "index_timestep_zero" else None

                    def region_run(enc, key, noref=False):
                        # noref: この枠の参照画像だけを外して描く(参照画像の効き目を取り出すため)
                        table = (to or {}).get("cca_area_noref", {}) if noref else own
                        mine = table.get(r["index"]) if own else None
                        if mine and key == "p":
                            enc, key = mine, "own"
                        if noref:
                            key += "0"
                        sw = swap(cc, cu, n, conds(xc, (key, j, near), enc), negsrc)
                        if own:
                            sw = area_latents(base, xc, sw, mine)
                        rc = {k: (v[..., y0:y1, x0:x1] if torch.is_tensor(v) and v.dim() >= 4 and v.shape[-2:] == (H, W) else v)
                              for k, v in sw.items()}
                        opts = area_options(to, areas, None if noref else r["index"])
                        if ipa:
                            opts = {**to, "cca_area": None if noref else r["index"], "cca_area_crop": xc.shape[-2:] != (H, W)}
                        return run(with_neg(rc, cu, n, xc) if use_tok else rc, xc, opts)
                    def region_out(enc, key, neg_enc, neg_key, noref=False):
                        got = region_run(enc, key, noref)
                        if tur and neg_enc:
                            got2 = region_run(neg_enc, neg_key, noref)
                            for i, tp in enumerate(cu):
                                if tp == 0:
                                    sl = slice(i * n, (i + 1) * n)
                                    got[sl] = got[sl] - w * gain_t * (got2[sl] - got[sl])
                        return got

                    def paste(under, part):
                        full = under.clone()
                        full[..., y0:y1, x0:x1] = part
                        return under * (1 - mask) + full * mask
                    out_c = region_out(r["pos"], "p", r.get("pc"), "pr")
                    gain = (to or {}).get("cca_area_strength", {}).get(r["index"]) if own else None
                    if gain is not None and abs(gain - 1.0) > 1e-3:
                        # 参照ありと参照なしの差を、枠の参照の強さの分だけ強める・弱める
                        plain = region_out(r["pos"], "p", r.get("pc"), "pr", True)
                        out_c = plain + gain * (out_c - plain)
                    mask = _make_mask(place(r, x, to), x, out, r.get("shape"), feather)
                    out = paste(out, out_c)
                    if 0 < area_rate < 1:
                        # 適用率は枠の文章の効き目だけに掛ける。参照画像の効き目(参照あり - 参照なし)は、そのまま残す
                        if r["index"] in ipa or (areas is not None and r["index"] in areas["boxes"]) or (own is not None and r["index"] in (to or {}).get("cca_area_noref", {})):
                            bare = region_out(r["pos"], "p", r.get("pc"), "pr", True)
                            floor = paste(floor, main[..., y0:y1, x0:x1] + out_c - bare)
                        else:
                            floor = floor * (1 - mask) + main * mask
                if area_rate < 1:  # 範囲別指定の適用率: 100 は枠の指定のまま、0 は使わないのと同じ
                    out = (floor if area_rate > 0 else main) + area_rate * (out - (floor if area_rate > 0 else main))
            return out, base_out

        def compute(x, cc, cu, run, t=None, to=None):
            n = x.shape[0] // len(cu)
            sub = state["mode"] == "sub"
            if sub and 1 in cu and 0 in cu:
                out, _ = body(x, cc, cu, run, t, to, n, False, False)
                out_a, _ = body(x, cc, cu, run, t, to, n, True, False)
                for i, tp in enumerate(cu):
                    if tp == 1:
                        sl = slice(i * n, (i + 1) * n)
                        out[sl] = out[sl] + w * (out_a[sl] - out[sl])
                return out
            out, base_out = body(x, cc, cu, run, t, to, n, False, sub and 0 in cu)
            if sub and 0 in cu:
                if enc_main_pc and x.dim() >= 4 and middle_phase(t, to):
                    pc = conds(x, ("main_pc",), enc_main_pc)
                else:
                    pc = conds(x, ("pc",), enc_pc)
                out_pc = run(swap(cc, cu, n, pc, None))
                gain = gain_t
                mu = None
                if any(regions) and x.dim() >= 4 and not middle_phase(t, to):
                    mu = torch.zeros_like(out_pc[:1, :1])
                    for r in (r for r in regions if r):
                        mu = torch.maximum(mu, _make_mask(place(r, x, to), x, out, r.get("shape"), feather).to(mu.dtype))
                    mu = 1 - mu
                for i, tp in enumerate(cu):
                    if tp == 0:
                        sl = slice(i * n, (i + 1) * n)
                        d = w * gain * (out_pc[sl] - base_out[sl])
                        out[sl] = out[sl] - (d if mu is None else d * mu)
            return out

        def guarded(x, cc, cu, run, t=None, to=None):
            if state["failed"] or not cu or cc.get("c_crossattn") is None or x.shape[0] % len(cu):
                return run(cc)
            try:
                return compute(x, cc, cu, run, t, to)
            except Exception:  # noqa: BLE001
                state["failed"] = True
                logging.exception("[CCA Generator] マイナスプロンプト / 領域別 の処理に失敗したので、通常の生成にします")
                return run(cc)

        installed = None
        try:
            from comfy.patcher_extension import WrappersMP

            def apply_wrapper(executor, x, t, c_concat=None, c_crossattn=None, control=None,
                              transformer_options=None, *args, **kw):
                if args:
                    return executor(x, t, c_concat, c_crossattn, control, transformer_options, *args, **kw)
                cu = (transformer_options or {}).get("cond_or_uncond")
                cc = dict(kw, c_concat=c_concat, c_crossattn=c_crossattn, control=control)

                def run(c2, xx=None, options=None):
                    c2 = dict(c2)
                    return executor(x if xx is None else xx, t, c2.pop("c_concat", None), c2.pop("c_crossattn", None),
                                    c2.pop("control", None), options or transformer_options, **c2)
                return guarded(x, cc, cu, run, t, transformer_options)
            m.add_wrapper_with_key(WrappersMP.APPLY_MODEL, "cca_adv", apply_wrapper)
            installed = "APPLY_MODEL"
        except Exception:  # noqa: BLE001
            prev = m.model_options.get("model_function_wrapper")

            def wrapper(apply_model, args):
                x, t, cc, cu = args["input"], args["timestep"], dict(args["c"]), args["cond_or_uncond"]

                def run(c2, xx=None, options=None):
                    xi = x if xx is None else xx
                    if options is not None:
                        c2 = dict(c2, transformer_options=options)
                    if prev is not None:
                        return prev(apply_model, {"input": xi, "timestep": t, "c": c2, "cond_or_uncond": cu})
                    return apply_model(xi, t, **c2)
                return guarded(x, cc, cu, run, t, cc.get("transformer_options"))
            m.set_model_unet_function_wrapper(wrapper)
            installed = "model_function_wrapper"
        return (m,)

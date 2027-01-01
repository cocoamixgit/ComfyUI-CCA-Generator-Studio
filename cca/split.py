import copy
import json
import logging

from .layout import apply_layout, boxes_in_prompt, boxes_used
from .regional import NEGW_META_KEYS, REGIONAL_META_KEYS, adv_supported, build_config, extract_negw, strip_boxes
from .panel import OUTPUT_MAP, PARTS
from .refer import KEYS as REFER_KEYS
from .refer import as_edit, draw_prompt, kind_of, moss_see
from .refer import build_config as build_refer
from .wildcards import resolve as resolve_wildcards

PANEL_CLASS = "CCAGeneratorPanel"


def _part_id(panel_id, part_cls):
    return panel_id if part_cls.PART_NAME == "models" else f"{panel_id}.{part_cls.PART_NAME}"


def split_panels(prompt):
    if not isinstance(prompt, dict):
        return prompt
    panel_ids = [nid for nid, n in prompt.items()
                 if isinstance(n, dict) and n.get("class_type") == PANEL_CLASS]
    for pid in panel_ids:
        node = prompt[pid]
        inputs = node.get("inputs") or {}
        if any(isinstance(v, list) for v in inputs.values()):
            continue
        pid_s = str(pid)
        refer_error = ""
        refer_raw = json.dumps({k: inputs[k] for k in REFER_KEYS if k in inputs}, ensure_ascii=False)
        refer_edit = kind_of(inputs.get("model_type")) == "edit" and build_refer(inputs, inputs.get("model_type"), inputs.get("task"))
        refer_moss = None
        if refer_edit:
            try:
                refer_moss, inputs = moss_see(inputs, refer_edit)
                if not refer_moss:
                    inputs = as_edit(inputs)
            except Exception as e:  # noqa: BLE001
                refer_error = str(e)

        for nid, other in list(prompt.items()):
            if not isinstance(other, dict) or nid == pid:
                continue
            for k, v in (other.get("inputs") or {}).items():
                if isinstance(v, list) and len(v) == 2 and str(v[0]) == pid_s:
                    try:
                        part_cls, idx = OUTPUT_MAP[int(v[1])]
                    except (KeyError, ValueError):
                        continue
                    other["inputs"][k] = [_part_id(pid_s, part_cls), idx]

        title = (node.get("_meta") or {}).get("title") or "CCA Generator"
        del prompt[pid]
        for part_cls in PARTS:
            prompt[_part_id(pid_s, part_cls)] = {
                "class_type": part_cls.__name__,
                "inputs": {k: inputs[k] for k in part_cls.PART_INPUTS if k in inputs},
                "_meta": {"title": f"{title} ({part_cls.PART_NAME})"},
            }
        pp = prompt[f"{pid_s}.prompt"]["inputs"]
        text = inputs.get("positive", "")
        try:
            raw = text
            text, neg = resolve_wildcards(text, inputs.get("negative", ""), inputs.get("seed"))
            if text != raw or neg != inputs.get("negative", ""):
                pp["positive"], pp["negative"] = text, neg
                pp["wildcard_template"] = raw
        except Exception:  # noqa: BLE001
            logging.exception("[CCA Generator] ワイルドカードを置き換えられませんでした")
            text = inputs.get("positive", "")
        orig_text = text
        orig_boxes = inputs.get("layout_boxes", "") or ""
        try:
            adv, text, boxes_adv = build_config(inputs, inputs.get("model_type"), inputs.get("task"), text,
                                                pp.get("negative", inputs.get("negative", "")),
                                                inputs.get("layout_boxes", "") or "")
            inputs = dict(inputs, layout_boxes=boxes_adv)
            if adv:
                adv_id = f"{pid_s}.adv"
                for nid, other in prompt.items():
                    for k, v in (other.get("inputs") or {}).items():
                        if isinstance(v, list) and len(v) == 2 and str(v[0]) == pid_s and v[1] == 0:
                            other["inputs"][k] = [adv_id, 0]
                prompt[adv_id] = {"class_type": "CCAGenAdv",
                                  "inputs": {"model": [pid_s, 0], "clip": [pid_s, 2], "cfg": adv},
                                  "_meta": {"title": f"{title} (マイナスプロンプト/範囲別指定)"}}
        except Exception:  # noqa: BLE001
            logging.exception("[CCA Generator] マイナスプロンプト / 範囲別指定 を組み込めませんでした")
        try:
            if not refer_error:
                text = draw_prompt(inputs, text)
        except Exception:  # noqa: BLE001
            logging.exception("[CCA Generator] 参照画像の指定を足せませんでした")
        boxes = (inputs.get("layout_boxes", "") or "") if boxes_in_prompt(inputs) else ""
        try:
            pp["positive"] = apply_layout(inputs.get("model_type"), inputs.get("task"), text, boxes,
                                          inputs.get("width"), inputs.get("height"))
        except Exception:  # noqa: BLE001
            logging.exception("[CCA Generator] 枠(レイアウト)をプロンプトに組み込めませんでした")
        refer = None
        try:
            refer = {"error": refer_error} if refer_error else refer_moss if refer_edit else build_refer(inputs, inputs.get("model_type"), inputs.get("task"))
            if refer_edit:
                pp["refer_settings"] = refer_raw
            if refer:
                src = f"{pid_s}.adv" if f"{pid_s}.adv" in prompt else pid_s
                ref_id = f"{pid_s}.ref"
                for nid, other in prompt.items():
                    for k, v in (other.get("inputs") or {}).items():
                        if isinstance(v, list) and len(v) == 2 and str(v[0]) == src and v[1] == 0:
                            other["inputs"][k] = [ref_id, 0]
                        elif refer.get("clip") and isinstance(v, list) and len(v) == 2 and str(v[0]) == pid_s and v[1] == 2 and nid != f"{pid_s}.adv":
                            other["inputs"][k] = [ref_id, 1]
                prompt[ref_id] = {"class_type": "CCAGenRef",
                                  "inputs": {"model": [src, 0], "vae": [pid_s, 3], **({"clip": [pid_s, 2]} if refer.get("clip") else {}), "cfg": json.dumps(refer, ensure_ascii=False)},
                                  "_meta": {"title": f"{title} (参照画像)"}}
                pp["refer_settings"] = refer_raw
        except Exception:  # noqa: BLE001
            logging.exception("[CCA Generator] 参照画像を組み込めませんでした")
        supported = adv_supported(inputs.get("model_type"), inputs.get("task"))
        terms = []
        if supported and inputs.get("negw_enable"):
            terms = extract_negw(orig_text)[1] + (strip_boxes(orig_boxes)[1] if boxes_used(inputs) else [])
        rng_on = supported and bool(orig_boxes) and boxes_used(inputs)
        if not boxes_used(inputs):
            pp.pop("layout_boxes", None)  # 使わない枠は履歴・PNG の生成情報に残さない
        if pp["positive"] != orig_text or terms or rng_on:
            pp["positive_text"] = orig_text
            if boxes_used(inputs):
                pp["layout_boxes"] = orig_boxes
        if terms:
            pp["negw_settings"] = json.dumps({"terms": [[w, x] for w, x in terms],
                                              "settings": {k: inputs[k] for k in NEGW_META_KEYS if k in inputs}},
                                             ensure_ascii=False)
        if rng_on:
            pp["regional_settings"] = json.dumps({k: inputs[k] for k in REGIONAL_META_KEYS if k in inputs}, ensure_ascii=False)
    return prompt


def on_prompt(json_data):
    try:
        if isinstance(json_data, dict) and isinstance(json_data.get("prompt"), dict):
            prompt = copy.deepcopy(json_data["prompt"])
            json_data["prompt"] = split_panels(prompt)
    except Exception:  # noqa: BLE001
        logging.exception("[CCA Generator] パネルの分割に失敗しました(一括実行で続行します)")
    return json_data

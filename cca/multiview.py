"""TRELLIS.2 に、同じ物をいろいろな向きから写した画像(4 面図など)をまとめて見せるための条件づけ。

TRELLIS.2 は 1 枚の画像を見て形を作るので、写っていない側は想像になる。向きのちがう画像を足すと、見えている所が増えて形が安定する。
- average: 1 ステップごとに、画像ごとの予測を重みを付けて平均する(いちばん安定。画像の枚数だけ時間がかかる)
- turn:    ステップごとに見る画像を交代する(1 枚のときと同じ速さ)
- concat:  全部の画像の特徴を並べて、一度に見せる(少し遅い。細かい所を画像どうしで補い合う)
"""
import torch

MODES = ["average", "turn", "concat"]
MAX_VIEWS = 8


def _weights(text, n):
    out = []
    for i, t in enumerate(str(text or "").replace(";", ",").split(",")):
        try:
            out.append(max(0.0, float(t)))
        except ValueError:
            out.append(1.0)
    out = (out + [out[-1] if out else 1.0] * n)[:n]
    return out if sum(out) > 0 else [1.0] * n


def turn_order(weights, steps):
    """重みに合わせて、どのステップでどの画像を見るかを決める(重い画像ほど何度も出る。最初は 1 枚目)"""
    acc, total, order = [0.0] * len(weights), sum(weights), []
    acc[0] = total
    for _ in range(steps):
        i = max(range(len(weights)), key=lambda k: acc[k])
        order.append(i)
        acc = [a + w for a, w in zip(acc, weights)]
        acc[i] -= total
    return order


def merge(positives, negative, mode, weights, steps):
    views = [p for p in positives if p]
    if len(views) <= 1:
        return views[0], negative
    w = _weights(weights, len(views))
    if mode == "concat":
        entries = [v[0] for v, k in zip(views, w) if k > 0]
        t = torch.cat([e[0] for e in entries], dim=1)
        d = dict(entries[0][1])
        d["embeds"] = torch.cat([e[1]["embeds"].to(d["embeds"]) for e in entries], dim=1)
        neg = [[torch.zeros_like(t), {**(negative[0][1] if negative else {}), "embeds": torch.zeros_like(d["embeds"])}]]
        return [[t, d]], neg
    if mode == "turn":
        steps = max(int(steps), len(views))
        order, out, k = turn_order(w, steps), [], 0
        while k < steps:
            e = k
            while e + 1 < steps and order[e + 1] == order[k]:
                e += 1
            for t, d in views[order[k]]:
                out.append([t, {**d, "start_percent": k / steps, "end_percent": (e + 1) / steps}])
            k = e + 1
        return out, negative
    top = max(w)
    return [[t, {**d, "strength": k / top}] for v, k in zip(views, w) if k > 0 for t, d in v], negative


class CCAMultiViewCond:
    CATEGORY = "CCA Generator"
    FUNCTION = "run"
    RETURN_TYPES = ("CONDITIONING", "CONDITIONING")
    RETURN_NAMES = ("positive", "negative")
    DESCRIPTION = "TRELLIS.2 に、同じ物をいろいろな向きから写した画像(4 面図など)をまとめて見せる。Trellis2 Conditioning の positive を、画像の枚数だけつなぐ。"

    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"positive": ("CONDITIONING",), "negative": ("CONDITIONING",),
                             "mode": (MODES, {"default": "average"}),
                             "weights": ("STRING", {"default": "1.0, 0.7"}),
                             "steps": ("INT", {"default": 12, "min": 1, "max": 200})},
                "optional": {f"positive_{i}": ("CONDITIONING",) for i in range(2, MAX_VIEWS + 1)}}

    def run(self, positive, negative, mode, weights, steps, **kw):
        return merge([positive] + [kw.get(f"positive_{i}") for i in range(2, MAX_VIEWS + 1)], negative, mode, weights, steps)


NODES = {"CCAMultiViewCond": (CCAMultiViewCond, "CCA 複数の画像を条件にする(TRELLIS.2)")}

# CCA Generator Studio - 3D 編集: 画像認識モデルで、絵に合うパーツを判別する
# SPDX-License-Identifier: GPL-3.0-or-later
# モデルは利用者がボタンを押したときだけダウンロードする。判別のあとは VRAM を空ける
import asyncio
import base64
import gc
import io
import json
import re
import threading

from . import story
from .i18n import tr

REPO = "Qwen/Qwen3-VL-2B-Instruct"  # Apache-2.0
_FETCH = {"active": False, "error": ""}

# 聞き方: 頭を大きく切り出した絵で頭のことを、絵全体で髪の長さと体のことを、別々に聞く。
# 色は番号(#rrggbb)で答えさせると外れるので名前で聞き、実際の色は画面側で絵の画素から取る
# 部位は、選択肢から選ばせると「ちび」「真ん中分け」のような決まった答えに片寄るので、
# 1 項目ずつ「見えているか」を聞き、「はい」と「いいえ」の確率の差で決める
ASK = "Does this picture show {}? Answer yes or no."

# 頭の拡大に聞くこと
HEAD_ASK = {
    "ear": "animal ears on the head", "cat": "cat ears", "tri": "upright triangular cat ears",
    "fox": "tall pointed fox ears, much taller than wide", "dog": "short folded dog ears",
    "rabbit": "long rabbit ears standing up", "lop": "long rabbit ears hanging down on both sides of the head",
    "hat": "a hat or cap on the head", "beret": "a beret", "stationcap": "a uniform cap with a stiff visor",
    "sunhat": "a wide-brimmed sun hat", "knitbeanie": "a knit cap", "tophat": "a top hat", "witchhat": "a pointed witch hat",
    "hdress": "a white frilled maid headdress", "band": "a hairband",
    "blunt": "bangs cut in a straight horizontal line", "fringe": "straight-cut bangs covering the forehead",
    "parted": "hair parted in the middle with the whole forehead visible",
    "ahoge": "a loop or curl of hair on top of the head",
    "two": "hair in two clearly different colors", "inner": "a different hair color on the inner side of the hair",
    "tips": "hair tips dyed in a different color",
    "twin": "hair tied into two tails", "pony": "hair tied into one ponytail", "braid": "braided hair",
    "flower": "a flower in the hair", "ribbon": "a ribbon in the hair", "hairclip": "a hairclip",
    "mouth": "an open mouth", "neck": "a choker or collar around the neck", "bell": "a bell on the collar",
}
# 絵全体に聞くこと
BODY_ASK = {
    "short": "short hair that ends above the shoulders", "long": "long hair that goes past the shoulders",
    "wavy": "wavy hair", "straight": "straight hair", "messy": "messy hair",
    "mascot": "a tiny mascot-style character with a simplified body",
    "stubby": "a character with stubby arms and legs and a head bigger than the body",
    "child": "a little girl", "teen": "a teenage girl", "adult": "an adult woman",
    "hood": "clothes with a hood",
}

# 2 回目に、毛先の向きだけを聞く(1 回目の質問とは混ぜない)
CURL_ASK = {
    "in": "a bob haircut with the ends curled inward",
    "out": "hair ends sticking out to both sides away from the neck",
    "flip": "hair tips flipping outward",
}

# 3 回目に、絵全体で、輪に結んだ髪とハート形の毛束だけを聞く
WHOLE_ASK = {
    "rings": "hair tied into large loops, hair rings, at the sides of the head",
    "heart": "a heart-shaped lock of hair standing on top of the head",
}
# 4 回目に、頭の左側と右側を切り出した絵で、そちらに付いている飾りを聞く(左右を 1 枚で聞くと、片方しか答えない)
SIDE_ASK = {"flower": "a flower", "ribbon": "a ribbon", "hairclip": "a hairclip"}
# 5 回目に、首の横(左・右)を切り出した絵で、低い位置の結び目を聞く。頭の拡大で聞くと、横の髪に隠れた結び目は見落とす
KNOT_ASK = {"tie": "a scrunchie", "band": "a ruffled hair band around the hair"}
# 6 回目に、肩の前へ垂れた横の髪(左・右)を切り出した絵で、毛先の近くで結んであるかと、結んでいる物を聞く
LOCK_ASK = {"lock": "a lock of hair tied near its end", "orn": "a hair ornament that ties a bunch of hair"}
LOCK_KIND = {"rib": "hair tied with a ribbon", "flo": "hair tied with a flower ornament", "shu": "hair tied with a fluffy scrunchie"}
LOCK_COLOR = "What color is the ribbon or ornament that ties the lock of hair? Answer with one color name only."
KNOT_COLOR = "What color is the scrunchie or hair band that ties the hair? Answer with one color name only."
# 髪の長さだけを、絵全体で聞く(体の質問とは混ぜない)
LEN_ASK = {
    "chin": "hair that ends around the chin or the neck",
    "shoulder": "hair that ends at the shoulders",
    "chest": "long hair that reaches down to the chest or the upper back",
    "waist": "very long hair that reaches the waist or lower, or spreads out over the floor, bed or water",
}


def length(s):
    """肩より長いとはっきり分かるときは long と、どこまで届くかを返す"""
    near, far = max(s["chin"], s["shoulder"]), max(s["chest"], s["waist"])
    if far > 0 and far > near + 1:
        return {"len": "long", "lenTo": "waist" if s["waist"] > 0 and s["waist"] > s["chest"] - 1 else "chest"}
    if near > 0 and near > far + 3:
        return {"len": "short" if s["chin"] > s["shoulder"] else "bob"}
    return {}

# アホ毛の形だけを、頭のてっぺんの絵で聞く
AHOGE_SHAPE = {
    "circle": "a thin lock of hair on top of the head curled into a single round loop or curl",
    "heart": "a thin lock of hair on top of the head shaped like a heart with two rounded halves",
    "moon": "a single thin lock of hair on top of the head bent in a crescent arc, not forming a loop",
}


def ahoge_shape(s):
    """はっきり 1 つに決まるときだけ、形を返す"""
    a, b = sorted(s, key=lambda k: s[k], reverse=True)[:2]
    return {"ahogeShape": a} if s[a] > 0 and s[a] > s[b] + 1 else {}


# 色は名前で聞く(実際の色は、画素から測った物を使う)
HEAD_COLOR = """This is a close-up of one anime character's head. Answer with one JSON object only, using exactly these keys. Ignore shine and shadow.
"hair_color": the main hair color, one of "black", "dark brown", "brown", "light brown", "blonde", "orange", "red", "pink", "purple", "navy", "blue", "light blue", "aqua", "green", "white", "silver", "gray", "gray brown".
"second_hair_color": another hair color from the same list, or "none".
"left_eye": color of the eye on the LEFT side of the picture. "right_eye": color of the eye on the RIGHT side of the picture.
"headwear_color": color of the hat, headdress or hairband, or "none"."""
BODY_COLOR = """This picture shows one anime character. Answer with one JSON object only, using exactly these keys.
"top_color": main color of the clothes on the upper body. "bottom_color": main color of the skirt, trousers or lower part, or "none"."""

# 8 回目に、前髪だけを切り出した絵で、色の違う束と、束のどこが塗ってあるかを聞く。頭のてっぺんを切り出した絵で、アホ毛の先の向きを聞く
BANG_SEEN = {
    "lock": "bangs where one lock of hair has a clearly different color from the hair around it",
    "same": "bangs that are all one single color",
}
BANG_ASK = """This is a close-up of the bangs (front hair) of one anime character. Ignore shine and shadow.
One lock may have a different color from the rest. Answer with one JSON object only, using exactly these keys.
"lock_color": the color of that lock, one of "black", "dark brown", "brown", "light brown", "blonde", "orange", "red", "pink", "purple", "navy", "blue", "light blue", "aqua", "green", "white", "silver", "gray", or "unknown".
"painted_part": which part of that one lock has the different color: "whole", "left half", "right half", "middle", or "unknown".
Do not guess. If you cannot see it clearly, answer "unknown"."""
AHOGE_ASK = """This is the top of an anime character's head. A thin lock of hair stands up from it.
Which side of the picture does the thin tip of that lock point to? Answer with exactly one word: "left", "right" or "unknown". Do not guess."""


def bang_crop(head):
    """頭の切り出しから、前髪(両目の間を 1 として、横 -1.1〜1.1・目の上 1.8 から目の高さまで)を切り出す"""
    k, c = head.width / 5.6, head.width / 2
    return head.crop(tuple(int(q) for q in (c - 1.1 * k, c - 1.4 * k, c + 1.1 * k, c + 0.45 * k))).resize((448, 377))


def top_crop(head):
    """頭の切り出しから、頭のてっぺんより上(アホ毛)を切り出す"""
    k, c = head.width / 5.6, head.width / 2
    return head.crop(tuple(int(q) for q in (c - 1.2 * k, 0, c + 1.2 * k, c - 1.2 * k))).resize((448, 299))


def bang(s, text):
    """はっきり答えた項目だけを返す。違う色の束がはっきり無いときは lock を False にする"""
    out = {}
    if s["same"] > 3 and s["lock"] < -2:
        return {"bangLock": False}
    if s["lock"] > 1.5 and s["same"] < 1:
        d = read_pairs(text())
        if d.get("lock_color") in HAIR_NAMES:
            out["bangLock"], out["bangLockN"] = True, d["lock_color"]
            p = {"whole": "", "left half": "L", "right half": "R", "middle": "C"}.get(d.get("painted_part"))
            if p is not None:
                out["bangPart"] = p
    return out


# 7 回目に、胸の大きさを聞く。先に、はっきり見えているかを聞き、見えていないとき・迷うときは答えさせない(元のモデルのまま)
BUST_SEEN = {
    "seen": "the outline of the character's upper body, from the shoulders to the waist, clearly visible from the front or the side",
    "hid": "a character whose chest is hidden by arms, hair, an object, or loose clothes, or is outside the picture, or is seen from behind",
    "young": "a small child or a chibi character with a big head and a tiny body",
}
BUST_ASK = """Look only at what is actually drawn in this picture. How large is this character's chest compared with the waist?
Answer with exactly one word: "flat", "small", "medium", "large" or "unknown".
Answer "unknown" when the chest is outside the picture, seen from behind, covered by arms, hair, an object or loose clothes, or when you are not sure. Do not guess from the face, the hair, the age or the kind of clothes."""

HAIR_NAMES = ("black", "dark brown", "brown", "light brown", "blonde", "orange", "red", "pink", "purple", "navy", "blue", "light blue", "aqua", "green", "white", "silver", "gray", "gray brown")


def read_pairs(text):
    """答えの JSON を読む。途中で切れたり、余分な文が付いたりしていても、読めた項目だけ取る"""
    t = re.sub(r"```(?:json)?", "", text or "")
    m = re.search(r"\{.*\}", t, re.S)
    if m:
        try:
            d = json.loads(m.group(0))
            if isinstance(d, dict):
                return {str(k).lower(): (v.strip().lower() if isinstance(v, str) else v) for k, v in d.items()}
        except ValueError:
            pass
    return {k.lower(): v.strip().lower() for k, v in re.findall(r"\"(\w+)\"\s*:\s*\"?([^\",}\n]+)", t)}


def decide(h, b):
    """「はい」の確率が「いいえ」よりどれだけ高いか(対数の差)から、部位を決める。はっきりしない項目は入れず、塗り分けの結果に任せる"""
    out = {}

    def top(d, keys):
        return max(keys, key=lambda k: d[k])

    if h["ear"] < 0:
        out["ear"] = ""
    elif h["ear"] > 3:
        # 「猫耳」と聞いたときの差は、とがった耳(猫・狐)で 8 より上、うさ耳で 0 より下、犬の折れ耳でその間になる
        if h["cat"] > 8:
            out["ear"] = "foxears" if h["fox"] > h["tri"] + 2 else "catears"
        elif h["cat"] < 0 and max(h["rabbit"], h["lop"]) > h["tri"] + 3:
            out["ear"] = "lopears" if h["lop"] > h["rabbit"] - 1.2 else "bunnyears"
        elif h["dog"] > h["tri"]:
            out["ear"] = "dogears"
    k = top(h, ("beret", "stationcap", "sunhat", "knitbeanie", "tophat", "witchhat"))
    if h["hat"] > 5 and h[k] > 4:
        out["headwear"] = k
    elif h["hdress"] > 5 and h["hat"] > 0 and h["band"] > 2:  # 頭に何か付いているときだけ(服のフリルを見まちがえない)
        out["headwear"] = "hdress"
    elif h["band"] > 4:
        out["headwear"] = "band"
    elif h["hat"] < 0 and h["band"] < 0:
        out["headwear"] = ""
    if h["fringe"] > 0.5 and h["blunt"] > 1:
        out["bangS"] = "blunt"
    elif h["parted"] > 2 and h["fringe"] < -1:
        out["bangS"] = "center"
    if h["ahoge"] > 2.5 or h["ahoge"] < -2:
        out["ahoge"] = h["ahoge"] > 0
    if h["two"] > 0:
        out["hair2At"] = "tips" if h["tips"] > h["inner"] + 1 else "inner"
    k = top(h, ("twin", "pony", "braid"))
    if h[k] > 4:
        out["twin"] = {"twin": "twin", "pony": "ponyhigh", "braid": "braids"}[k]
    elif h[k] < -2:
        out["twin"] = ""
    k = top(h, ("flower", "ribbon", "hairclip"))
    if h[k] > 4:
        out["ornament"] = k
    elif h[k] < -3:
        out["ornament"] = ""
    if abs(h["mouth"]) > 1.5:
        out["mouth"] = "open" if h["mouth"] > 0 else "closed"
    if h["neck"] > 4:
        out["neck"] = "chokerbell" if h["bell"] > 6 else "choker"
    elif h["neck"] < -1:
        out["neck"] = ""
    d = b["long"] - b["short"]
    if abs(d) > 3:
        out["len"] = "long" if d > 0 else "short"
    d = b["wavy"] - b["straight"]
    if b["messy"] > 3:
        out["texture"] = "messy"
    elif d > 10:
        out["texture"] = "wavy"
    elif d < 2:
        out["texture"] = "straight"
    d = b["child"] - b["teen"]
    if b["mascot"] > 3 and b["stubby"] > -5:
        out["body"] = "chibi"
    elif b["mascot"] < 2:
        out["body"] = "small" if d > 5 else "tall" if d < -3 and b["adult"] > -4 else "average"
    if abs(b["hood"]) > 3:
        out["hood"] = b["hood"] > 0
    return out


def curl(c):
    """毛先の向き: out 外はね・in 内巻き・maybe はっきりしない(毛先の形を測ったほうに任せる)・none まっすぐ"""
    if c["out"] > 4.5 and c["flip"] > 0.5:
        return "out"
    d = c["in"] - c["out"]
    return "in" if d > -4.7 else "maybe" if d > -9 else "none"


def detail(w, sides):
    """輪の髪・ハートの毛束・左右の飾り(sides は絵の左・右の順)"""
    out, kind = {}, []
    for s in sides:
        k = max(s, key=lambda n: s[n])
        kind.append(("flower" if s["flower"] > 6 else k) if s[k] > 4.5 else "")
    if len(kind) == 2:
        out["sides"] = kind
        out["rib"] = [s["ribbon"] > 11 and s["flower"] > 6 for s in sides]  # 花といっしょに、リボンもはっきり付いている側
    if w["rings"] > 0.2 or (w["rings"] > -1 and len(kind) == 2 and all(kind)):
        out["rings"] = True
    if w["heart"] > 2:
        out["heart"] = True
    return out


def knots(sides):
    """首の横の左右に、結び目が見えるか(絵の左・右の順)"""
    return [max(s["tie"], s["band"]) > 0.5 for s in sides]


def knot_crops(head):
    """頭の切り出しから、首の横(両目の間を 1 として、横 0.65〜2・目の上 0.6 から下 0.8 まで)を切り出す"""
    k, c = head.width / 5.6, head.width / 2
    return [head.crop(tuple(int(q) for q in (c + a * k, c - 0.2 * k, c + b * k, c + 1.2 * k))).resize((420, 435)) for a, b in ((-2.0, -0.65), (0.65, 2.0))]


def locks(sides, kinds):
    """横の髪が、左右とも毛先の近くで結んであれば、結んでいる物の種類を返す"""
    if not all(s["lock"] > 2.5 and s["orn"] > 2 for s in sides):
        return ""
    k = {n: kinds[0][n] + kinds[1][n] for n in kinds[0]}
    return max(k, key=k.get)


def lock_crops(head):
    """頭の切り出しから、肩の前に垂れた横の髪(両目の間を 1 として、横 0.2〜1.7・目の下 0.3〜1.9)を切り出す"""
    k, c = head.width / 5.6, head.width / 2
    return [head.crop(tuple(int(q) for q in (c + a * k, c + 0.7 * k, c + b * k, c + 2.3 * k))).resize((330, 352)) for a, b in ((-1.7, -0.2), (0.2, 1.7))]


def side_crops(head):
    """頭の切り出し(両目の間の 5.6 倍が 1 辺・両目の真ん中が、中心から 0.4 下)から、左右の耳の下あたりを切り出す"""
    k, c = head.width / 5.6, head.width / 2
    return [head.crop(tuple(int(q) for q in (c + a * k, c + (0.4 - 2.0) * k, c + b * k, c + (0.4 + 0.2) * k))).resize((320, 414)) for a, b in ((-2.2, -0.5), (0.5, 2.2))]


def colors(head, body):
    h, b, out = read_pairs(head), read_pairs(body), {}
    for d, k, n in ((h, "hair_color", "hairN"), (h, "second_hair_color", "hair2N")):
        if d.get(k) in HAIR_NAMES:
            out[n] = d[k]
    if out.get("hair2N") == out.get("hairN"):
        out.pop("hair2N", None)
    for d, k, n in ((h, "headwear_color", "hatN"), (h, "left_eye", "eyeN"), (h, "right_eye", "eyeLN"), (b, "top_color", "topN"), (b, "bottom_color", "bottomN")):
        if isinstance(d.get(k), str) and re.fullmatch(r"[a-z ]{3,24}", d[k]) and d[k] != "none":
            out[n] = d[k]
    return out


def ready():
    return story._cached(REPO)


def _open(raw):
    from PIL import Image

    img = Image.open(io.BytesIO(raw)).convert("RGBA")
    img = Image.alpha_composite(Image.new("RGBA", img.size, "white"), img).convert("RGB")
    img.thumbnail((896, 896))
    return img


def recognize(raw, head=None):
    if not ready():
        raise ValueError(tr("画像認識モデルがまだダウンロードされていません。"))
    import torch
    from transformers import AutoModelForImageTextToText, AutoProcessor

    whole = _open(raw)
    face = _open(head) if head else whole
    with story._RUN:
        story.unload()
        story._free_comfy()
        model = None
        try:
            kw = {"torch_dtype": "auto"}
            if torch.cuda.is_available():
                free = torch.cuda.mem_get_info()[0] / 1024 ** 3
                # VRAM が足りない分はメモリに置く
                kw.update(device_map="auto", max_memory={0: f"{max(1.0, free - 1.2):.1f}GiB", "cpu": "32GiB"})
            proc = AutoProcessor.from_pretrained(REPO, local_files_only=True)
            model = AutoModelForImageTextToText.from_pretrained(REPO, local_files_only=True, **kw).eval()

            tok = proc.tokenizer
            tok.padding_side = "left"
            yes, no = ([tok.encode(w, add_special_tokens=False)[0] for w in q] for q in (("Yes", "yes"), ("No", "no")))

            def feed(img, texts):
                msgs = [[{"role": "user", "content": [{"type": "image", "image": img}, {"type": "text", "text": t}]}] for t in texts]
                return proc.apply_chat_template(msgs, tokenize=True, add_generation_prompt=True, return_dict=True, return_tensors="pt", padding=True).to(model.device)

            def score(img, table):
                ks, out, n = list(table), {}, 8 if torch.cuda.is_available() else 4
                for i in range(0, len(ks), n):
                    with torch.inference_mode():
                        res = model(**feed(img, [ASK.format(table[k]) for k in ks[i:i + n]]), logits_to_keep=1).logits[:, -1].float()
                    for k, v in zip(ks[i:i + n], res):
                        out[k] = float(torch.logsumexp(v[yes], 0) - torch.logsumexp(v[no], 0))
                return out

            def ask(img, text):
                inp = feed(img, [text])
                with torch.inference_mode():
                    ids = model.generate(**inp, max_new_tokens=160, do_sample=False)
                return proc.batch_decode(ids[:, inp["input_ids"].shape[1]:], skip_special_tokens=True)[0]

            small, wide = face.copy(), whole.copy()
            small.thumbnail((448, 448))
            wide.thumbnail((640, 640))
            res = {**decide(score(small, HEAD_ASK), score(wide, BODY_ASK)), **colors(ask(small, HEAD_COLOR), ask(wide, BODY_COLOR))}
            # 髪の長さ: 専用の質問の答えがはっきりしていれば、そちらを使う
            try:
                res.update(length(score(wide, LEN_ASK)))
            except Exception as e:  # noqa: BLE001
                print("[CCA 3D] partrec length:", e)
            # 2 回目: うまくいかなくても、1 回目の結果はそのまま使う
            try:
                res["curl"] = curl(score(small, CURL_ASK))
            except Exception as e:  # noqa: BLE001
                print("[CCA 3D] partrec curl:", e)
            # 3・4 回目: 細かい所は、項目と場所を分けて聞く
            try:
                res.update(detail(score(wide, WHOLE_ASK), [score(c, SIDE_ASK) for c in side_crops(face)] if head else []))
            except Exception as e:  # noqa: BLE001
                print("[CCA 3D] partrec detail:", e)
            # 5 回目: 低い位置の結び目
            try:
                if head and not res.get("twin"):
                    crops = knot_crops(face)
                    res["knots"] = knots([score(c, KNOT_ASK) for c in crops])
                    if all(res["knots"]):
                        w = re.findall(r"[a-z]+(?: blue| brown)?", ask(crops[1], KNOT_COLOR).lower())
                        if w:
                            res["knotN"] = w[0]
            except Exception as e:  # noqa: BLE001
                print("[CCA 3D] partrec knots:", e)
            # 6 回目: 肩の前で結んだ横の髪
            try:
                if head:
                    crops = lock_crops(face)
                    side = [score(c, LOCK_ASK) for c in crops]
                    if all(q["lock"] > 2.5 for q in side):
                        k = locks(side, [score(c, LOCK_KIND) for c in crops])
                        if k:
                            w = re.findall(r"[a-z]+(?: blue| brown)?", ask(crops[1], LOCK_COLOR).lower())
                            res["locks"] = {"k": k, "c": w[0] if w else ""}
            except Exception as e:  # noqa: BLE001
                print("[CCA 3D] partrec locks:", e)
            # 8 回目: 前髪の色の違う束・アホ毛の先の向き
            try:
                if head:
                    c = bang_crop(face)
                    res.update(bang(score(c, BANG_SEEN), lambda: ask(c, BANG_ASK)))
                    if res.get("ahoge"):
                        w = set(re.findall(r"left|right|unknown", ask(top_crop(face), AHOGE_ASK).lower()))
                        if len(w) == 1 and "unknown" not in w:
                            res["ahogeTip"] = w.pop()
            except Exception as e:  # noqa: BLE001
                print("[CCA 3D] partrec bangs:", e)
            # アホ毛の形: 専用の質問
            try:
                if head:
                    res.update(ahoge_shape(score(top_crop(face), AHOGE_SHAPE)))
            except Exception as e:  # noqa: BLE001
                print("[CCA 3D] partrec ahoge:", e)
            # 7 回目: 胸の大きさ
            try:
                q = score(wide, BUST_SEEN)
                if q["seen"] > 2 and q["hid"] < 0 and q["young"] < 0 and res.get("body") not in ("chibi", "small"):
                    w = re.findall(r"flat|small|medium|large|unknown", ask(wide, BUST_ASK).lower())
                    if len(set(w)) == 1 and w[0] != "unknown":
                        res["bust"] = w[0]
            except Exception as e:  # noqa: BLE001
                print("[CCA 3D] partrec bust:", e)
            return res
        finally:
            model = None
            gc.collect()
            if torch.cuda.is_available():
                torch.cuda.empty_cache()


def _fetch():
    from . import hf_fetch
    try:
        hf_fetch._ensure_repo(REPO, tr("画像認識"), tokenizer=True)
        _FETCH.update(active=False, error="")
    except BaseException as e:  # noqa: BLE001
        _FETCH.update(active=False, error=str(e))


def register(routes, web):
    def bad(e):
        return web.json_response({"ok": False, "error": str(e)}, status=400)

    @routes.get("/cca_3d/partrec")
    async def _status(request):
        return web.json_response({"ok": True, "ready": ready(), **_FETCH})

    @routes.post("/cca_3d/partrec/fetch")
    async def _start(request):
        if not _FETCH["active"]:
            _FETCH.update(active=True, error="")
            threading.Thread(target=_fetch, daemon=True).start()
        return web.json_response({"ok": True})

    @routes.post("/cca_3d/partrec/run")
    async def _run(request):
        try:
            body = await request.json()
            raw, head = (base64.b64decode(str(body.get(k) or "").split(",", 1)[-1]) for k in ("image", "head"))
            return web.json_response({"ok": True, "result": await asyncio.to_thread(recognize, raw, head or None)})
        except Exception as e:  # noqa: BLE001
            return bad(e)

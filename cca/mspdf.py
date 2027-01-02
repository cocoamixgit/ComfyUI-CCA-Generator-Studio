import base64
import hashlib
import io
import os
import re
import unicodedata
import zlib

from .i18n import tr

K = 0.75  # px → pt
VERT_ORIGIN = 0.88


class PdfError(RuntimeError):
    pass


def _fonttools():
    try:
        from fontTools import subset
        from fontTools.ttLib import TTFont
        return TTFont, subset
    except Exception as e:  # noqa: BLE001
        raise PdfError(tr("文字のまま保存するには fonttools(Python のライブラリ)が必要です。インストールするか、300dpi で保存してください")) from e


class Face:
    def __init__(self, entry, TTFont):
        from . import videoedit
        self.entry = entry
        path, idx = videoedit.font_path_index(entry["key"])
        self.tt = TTFont(path, fontNumber=idx, lazy=True)
        self.path, self.idx = path, idx
        self.upem = self.tt["head"].unitsPerEm
        self.cmap = self.tt.getBestCmap() or {}
        self.order = self.tt.getGlyphOrder()
        self.gid = {n: i for i, n in enumerate(self.order)}
        hh = self.tt["hhea"]
        self.asc, self.desc = hh.ascent, -hh.descent
        os2 = self.tt["OS/2"] if "OS/2" in self.tt else None
        if os2 is not None and (os2.fsSelection & 128) and os2.sTypoAscender:
            self.asc, self.desc = os2.sTypoAscender, -os2.sTypoDescender
        self.hmtx = self.tt["hmtx"]
        self.cff = "CFF " in self.tt
        self.cid_keyed = False
        if self.cff:
            try:
                self.cid_keyed = hasattr(self.tt["CFF "].cff.topDictIndex[0], "ROS")
            except Exception:  # noqa: BLE001
                self.cid_keyed = False
        self.vert = self._vert()
        self.used = {}

    def _vert(self):
        out = {}
        try:
            gsub = self.tt["GSUB"].table
            idx = set()
            for fr in gsub.FeatureList.FeatureRecord:
                if fr.FeatureTag in ("vert", "vrt2"):
                    idx.update(fr.Feature.LookupListIndex)
            for i in idx:
                lk = gsub.LookupList.Lookup[i]
                for st in lk.SubTable:
                    st = getattr(st, "ExtSubTable", st)
                    m = getattr(st, "mapping", None)
                    if m:
                        out.update(m)
        except Exception:  # noqa: BLE001
            pass
        return out

    def glyph_for(self, ch, vertical):
        g = self.cmap.get(ord(ch))
        if g is None:
            return None
        if vertical:
            g = self.vert.get(g, g)
        return g

    def cid(self, gname):
        if self.cid_keyed and gname.startswith("cid"):
            try:
                return int(gname[3:])
            except ValueError:
                pass
        return self.gid[gname]

    def adv(self, gname):
        try:
            return self.hmtx[gname][0] / self.upem
        except Exception:  # noqa: BLE001
            return 1.0


class Writer:
    def __init__(self):
        self.objs = []

    def add(self, body):
        self.objs.append(body)
        return len(self.objs)

    def reserve(self):
        self.objs.append(None)
        return len(self.objs)

    def set(self, num, body):
        self.objs[num - 1] = body

    def stream(self, d, data, compress=True):
        if compress:
            data = zlib.compress(data, 6)
            d += " /Filter /FlateDecode"
        return f"<< {d} /Length {len(data)} >>\nstream\n".encode() + data + b"\nendstream"

    def dump(self, root, info):
        out = io.BytesIO()
        out.write(b"%PDF-1.7\n%\xe2\xe3\xcf\xd3\n")
        pos = []
        for i, b in enumerate(self.objs, 1):
            pos.append(out.tell())
            out.write(f"{i} 0 obj\n".encode())
            out.write(b if isinstance(b, bytes) else b.encode())
            out.write(b"\nendobj\n")
        x = out.tell()
        out.write(f"xref\n0 {len(self.objs) + 1}\n0000000000 65535 f \n".encode())
        for p in pos:
            out.write(f"{p:010d} 00000 n \n".encode())
        out.write(f"trailer\n<< /Size {len(self.objs) + 1} /Root {root} 0 R /Info {info} 0 R >>\nstartxref\n{x}\n%%EOF\n".encode())
        return out.getvalue()


def _u16(s):
    return "<FEFF" + (s or "").encode("utf-16-be").hex().upper() + ">"


def _col(h):
    h = (h or "#000000").lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    try:
        return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))
    except ValueError:
        return (0, 0, 0)


def _f(n):
    s = f"{n:.3f}".rstrip("0").rstrip(".")
    return s if s not in ("", "-0") else "0"


def _fonts_for(families, font_key, TTFont):
    from . import videoedit
    lst = videoedit.font_list()
    seen, order = set(), []

    def add(e):
        if e and e["key"] not in seen:
            seen.add(e["key"])
            order.append(e)

    def by_family(fam, bold=False):
        w = 700 if bold else 400
        c = [e for e in lst if e["family"].lower() == fam.lower() and not e["italic"]]
        if not c:
            c = [e for e in lst if fam.lower() in e["family"].lower() and not e["italic"]]
        return min(c, key=lambda e: abs(e["weight"] - w)) if c else None

    for k in ([font_key] if isinstance(font_key, str) else list(font_key or [])):
        if k:
            add(videoedit.font_entry(k))
    for fam in families:
        add(by_family(fam))
    ja = [e for e in lst if e.get("ja") and not e["italic"]]
    serif = [e for e in ja if re.search(r"mincho|serif|明朝|ming|song", e["family"], re.I) and not re.search(r"sans", e["family"], re.I)]
    for e in sorted(serif, key=lambda e: abs(e["weight"] - 400)) + sorted(ja, key=lambda e: abs(e["weight"] - 400)):
        add(e)
    try:
        d = videoedit.find_font()
        add(videoedit.font_entry(d) if d else None)
    except Exception:  # noqa: BLE001
        pass
    if not order:
        raise PdfError(tr("日本語を表示できるフォントが見つかりません。特殊フォントを選ぶか、フォントを追加してください"))

    def sibling(e, bold):
        same = [x for x in lst if x["family"] == e["family"] and not x["italic"]]
        if not same:
            return e
        t = 700 if bold else e["weight"]
        return min(same, key=lambda x: abs(x["weight"] - t))
    return order, sibling


def _subset_bytes(face, cids_gids, subset):
    opt = subset.Options()
    opt.retain_gids = True
    opt.notdef_outline = True
    opt.glyph_names = True
    opt.hinting = False
    opt.desubroutinize = True
    opt.layout_features = []
    opt.name_IDs = [1, 2]
    opt.drop_tables = list(set(opt.drop_tables) | {"GSUB", "GPOS", "GDEF", "fvar", "gvar", "HVAR", "MVAR", "avar", "STAT", "cvar", "BASE", "vmtx", "vhea", "VORG", "kern", "DSIG"})
    s = subset.Subsetter(opt)
    s.populate(glyphs=[g for _, g in cids_gids])
    s.subset(face.tt)
    buf = io.BytesIO()
    face.tt.save(buf)
    return buf.getvalue()


def _embed(w, face, subset):
    used = face.used
    ws = " ".join(f"{c} [{int(round(face.adv(face.order[g]) * 1000))}]" for c, (g, _) in sorted(used.items()))
    head = face.tt["head"]
    sc = 1000 / face.upem
    bbox = f"[{int(head.xMin * sc)} {int(head.yMin * sc)} {int(head.xMax * sc)} {int(head.yMax * sc)}]"
    asc, dsc = int(face.asc * sc), int(-face.desc * sc)
    names = [face.order[g] for g, _ in used.values()]
    data = _subset_bytes(face, [(c, n) for c, n in zip(used.keys(), names)], subset)
    ff = w.add(w.stream("/Subtype /OpenType" if face.cff else f"/Length1 {len(data)}", data))
    base = "CCA" + hashlib.md5((face.path + str(face.idx)).encode()).hexdigest()[:6].upper() + "+" + re.sub(r"[^A-Za-z0-9]", "", face.entry["family"])[:20]
    desc = w.add(f"<< /Type /FontDescriptor /FontName /{base} /Flags 4 /FontBBox {bbox} /ItalicAngle 0 /Ascent {asc} /Descent {dsc} /CapHeight {asc} /StemV 80 "
                 f"/{'FontFile3' if face.cff else 'FontFile2'} {ff} 0 R >>")
    cid = w.add(f"<< /Type /Font /Subtype /{'CIDFontType0' if face.cff else 'CIDFontType2'} /BaseFont /{base} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> "
                f"/FontDescriptor {desc} 0 R /DW 1000 /W [{ws}]" + ("" if face.cff else " /CIDToGIDMap /Identity") + " >>")
    items = sorted(used.items())
    maps = []
    for i in range(0, len(items), 100):
        part = items[i:i + 100]
        maps.append(f"{len(part)} beginbfchar\n" + "\n".join(f"<{c:04X}> <{ch.encode('utf-16-be').hex().upper()}>" for c, (_, ch) in part) + "\nendbfchar")
    cm = ("/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def /CMapName /Adobe-Identity-UCS def /CMapType 2 def\n"
          "1 begincodespacerange <0000> <FFFF> endcodespacerange\n" + "\n".join(maps) + "\nendcmap CMapName currentdict /CMap defineresource pop end end")
    tu = w.add(w.stream("", cm.encode()))
    return w.add(f"<< /Type /Font /Subtype /Type0 /BaseFont /{base} /Encoding /Identity-H /DescendantFonts [{cid} 0 R] /ToUnicode {tu} 0 R >>")


def _image(w, src, cache):
    key = hashlib.md5(src.encode()).hexdigest()
    if key in cache:
        return cache[key]
    from PIL import Image
    raw = base64.b64decode(src.split(",", 1)[1])
    im = Image.open(io.BytesIO(raw))
    im.load()
    smask = ""
    if im.format == "JPEG" and im.mode in ("RGB", "L"):
        cs = "/DeviceRGB" if im.mode == "RGB" else "/DeviceGray"
        obj = w.add(f"<< /Type /XObject /Subtype /Image /Width {im.width} /Height {im.height} /ColorSpace {cs} /BitsPerComponent 8 /Filter /DCTDecode /Length {len(raw)} >>\nstream\n".encode() + raw + b"\nendstream")
    else:
        has_a = im.mode in ("RGBA", "LA") or (im.mode == "P" and "transparency" in im.info)
        if has_a:
            rgba = im.convert("RGBA")
            a = rgba.getchannel("A")
            if a.getextrema() != (255, 255):
                smask = " /SMask %d 0 R" % w.add(w.stream(f"/Type /XObject /Subtype /Image /Width {im.width} /Height {im.height} /ColorSpace /DeviceGray /BitsPerComponent 8", a.tobytes()))
            im = rgba.convert("RGB")
        gray = im.mode == "L"
        im = im if gray else im.convert("RGB")
        obj = w.add(w.stream(f"/Type /XObject /Subtype /Image /Width {im.width} /Height {im.height} /ColorSpace {'/DeviceGray' if gray else '/DeviceRGB'} /BitsPerComponent 8{smask}", im.tobytes()))
    cache[key] = obj
    return obj


def _circle(x, y, r):
    c = 0.5523 * r
    return (f"{_f(x + r)} {_f(y)} m {_f(x + r)} {_f(y + c)} {_f(x + c)} {_f(y + r)} {_f(x)} {_f(y + r)} c {_f(x - c)} {_f(y + r)} {_f(x - r)} {_f(y + c)} {_f(x - r)} {_f(y)} c "
            f"{_f(x - r)} {_f(y - c)} {_f(x - c)} {_f(y - r)} {_f(x)} {_f(y - r)} c {_f(x + c)} {_f(y - r)} {_f(x + r)} {_f(y - c)} {_f(x + r)} {_f(y)} c f\n")


def build(pages, title="", author="", families=None, font_key="", fontmap=None, images=None):
    TTFont, subset = _fonttools()
    base = _fonts_for(families or [], font_key, TTFont)
    fcache = {}
    faces = {}

    def fonts_of(ff):
        m = (fontmap or {}).get(ff) if ff else None
        if not m:
            return base
        if ff not in fcache:
            try:
                fcache[ff] = _fonts_for(m.get("families") or [], m.get("keys") or [], TTFont)
            except PdfError:
                fcache[ff] = base
        return fcache[ff]

    def face_of(e):
        if e["key"] not in faces:
            faces[e["key"]] = Face(e, TTFont)
        return faces[e["key"]]

    w = Writer()
    catalog, tree, res, info = w.reserve(), w.reserve(), w.reserve(), w.reserve()
    page_ids, img_cache, gstates, xobjs, fontnames = [], {}, {}, {}, {}

    def gs(a):
        k = f"{a:.2f}"
        if k not in gstates:
            gstates[k] = f"GS{len(gstates) + 1}"
        return gstates[k]

    def pick(ch, vertical, bold, fonts):
        order, sibling = fonts
        for e in order:
            fc = face_of(sibling(e, bold) if bold else e)
            g = fc.glyph_for(ch, vertical)
            if g is not None and g in fc.gid:
                real = (fc.entry["weight"] >= 600)
                return fc, g, bold and not real
        return None, None, False

    for pg in pages:
        W, H = pg["w"] * K, pg["h"] * K
        ops = [f"1 1 1 rg 0 0 {_f(W)} {_f(H)} re f\n"]
        its = pg.get("items") or []
        rank = {"i": 0, "r": 1, "s": 2, "l": 2, "o": 3, "t": 4}
        for it in sorted(its, key=lambda t: rank.get(t["k"], 9)):
            k = it["k"]
            if k == "i":
                try:
                    src = it["src"]
                    if src.startswith("ref:"):
                        src = (images or {}).get(src[4:], "")
                    obj = _image(w, src, img_cache)
                except Exception:  # noqa: BLE001
                    continue
                name = xobjs.setdefault(obj, f"Im{len(xobjs) + 1}")
                x, y, iw, ih = it["x"] * K, H - (it["y"] + it["h"]) * K, it["w"] * K, it["h"] * K
                cx, cy, cw, ch = it["cx"] * K, H - (it["cy"] + it["ch"]) * K, it["cw"] * K, it["ch"] * K
                ops.append(f"q {_f(cx)} {_f(cy)} {_f(cw)} {_f(ch)} re W n {_f(iw)} 0 0 {_f(ih)} {_f(x)} {_f(y)} cm /{name} Do Q\n")
            elif k == "r":
                r, g, b = _col(it["c"])
                a = float(it.get("a", 1))
                ops.append(f"q /{gs(a)} gs {_f(r)} {_f(g)} {_f(b)} rg {_f(it['x'] * K)} {_f(H - (it['y'] + it['h']) * K)} {_f(it['w'] * K)} {_f(it['h'] * K)} re f Q\n")
            elif k == "s":
                r, g, b = _col(it["c"])
                lw = it.get("lw", 1) * K
                ops.append(f"q {_f(r)} {_f(g)} {_f(b)} RG {_f(lw)} w {_f(it['x'] * K + lw / 2)} {_f(H - (it['y'] + it['h']) * K + lw / 2)} {_f(it['w'] * K - lw)} {_f(it['h'] * K - lw)} re S Q\n")
            elif k == "l":
                r, g, b = _col(it["c"])
                lw = max(it["w"] * K, 0.2)
                d = it.get("d", 0)
                dash = f"[{_f(lw)} {_f(lw * 2)}] 0 d 1 J " if d == 1 else (f"[{_f(lw * 3)} {_f(lw * 2)}] 0 d " if d else "")
                ops.append(f"q {_f(r)} {_f(g)} {_f(b)} RG {_f(lw)} w {dash}{_f(it['x1'] * K)} {_f(H - it['y1'] * K)} m {_f(it['x2'] * K)} {_f(H - it['y2'] * K)} l S Q\n")
            elif k == "o":
                r, g, b = _col(it["c"])
                ops.append(f"q {_f(r)} {_f(g)} {_f(b)} rg " + _circle(it["x"] * K, H - it["y"] * K, it["r"] * K) + "Q\n")
            elif k == "t":
                flags = int(it.get("f", 0))
                vertical, bold, ital, side = bool(flags & 1), bool(flags & 2), bool(flags & 4), bool(flags & 8)
                fc, gname, fake = pick(it["c"], vertical and not side, bold, fonts_of(it.get("ff") or ""))
                if fc is None:
                    continue
                cid = fc.cid(gname)
                fc.used[cid] = (fc.gid[gname], it["c"])
                fname = fontnames.setdefault(fc.entry["key"], f"F{len(fontnames) + 1}")
                fs = it["s"] * K
                adv = fc.adv(gname) * fs
                lead = 0.0
                if unicodedata.category(it["c"]) in ("Ps", "Pi"):
                    gap = adv - (it["h"] if vertical else it["w"]) * K
                    if gap > 0.3:
                        lead = gap
                if side:
                    # a horizontal glyph turned 90 degrees clockwise, running down the column
                    tot = fc.asc + fc.desc
                    x = (it["x"] + it["w"] * (fc.desc / tot if tot else 0.12)) * K
                    y = H - it["y"] * K
                elif vertical:
                    x = (it["x"] + it["w"] / 2) * K - adv / 2
                    y = H - (it["y"] * K - lead + VERT_ORIGIN * fs)
                else:
                    x = it["x"] * K - lead
                    tot = fc.asc + fc.desc
                    y = H - (it["y"] * K + it["h"] * K * (fc.asc / tot if tot else 0.88))
                r, g, b = _col(it.get("col"))
                a = float(it.get("a", 1))
                pre = f"/{gs(a)} gs " if a < 0.99 else ""
                lw = f"{_f(fs * 0.03)} w {_f(r)} {_f(g)} {_f(b)} RG 2 Tr " if fake or flags & 16 else ""
                mtx = "0 -1 1 0" if side else f"1 0 {'0.21' if ital else '0'} 1"
                ops.append(f"q {pre}{_f(r)} {_f(g)} {_f(b)} rg {lw}BT /{fname} {_f(fs)} Tf {mtx} {_f(x)} {_f(y)} Tm <{cid:04X}> Tj ET Q\n")
        content = w.add(w.stream("", "".join(ops).encode()))
        page_ids.append(w.add(f"<< /Type /Page /Parent {tree} 0 R /MediaBox [0 0 {_f(W)} {_f(H)}] /Resources {res} 0 R /Contents {content} 0 R >>"))

    fobjs = {}
    for key, name in fontnames.items():
        fobjs[name] = _embed(w, faces[key], subset)
    fd = " ".join(f"/{n} {o} 0 R" for n, o in fobjs.items())
    xd = " ".join(f"/{n} {o} 0 R" for o, n in xobjs.items())
    gd = " ".join(f"/{n} << /ca {k} /CA {k} >>" for k, n in gstates.items())
    w.set(res, f"<< /ProcSet [/PDF /Text /ImageB /ImageC] /Font << {fd} >> /XObject << {xd} >> /ExtGState << {gd} >> >>")
    w.set(tree, f"<< /Type /Pages /Kids [{' '.join(f'{p} 0 R' for p in page_ids)}] /Count {len(page_ids)} >>")
    w.set(catalog, f"<< /Type /Catalog /Pages {tree} 0 R >>")
    w.set(info, f"<< /Title {_u16(title)} /Author {_u16(author)} /Producer (CCA Generator) >>")
    return w.dump(catalog, info)


def pdf_font(key, text):
    """使う字だけのフォントと、字ごとの番号・幅を返す(画像編集の「文字のまま」の PDF 用)。"""
    from . import videoedit
    TTFont, subset = _fonttools()
    entry = videoedit.font_entry(key)
    if not entry:
        raise PdfError(tr("フォントが見つかりません"))
    face = Face(entry, TTFont)
    if "OS/2" in face.tt and (face.tt["OS/2"].fsType & 0x000F) == 2:
        raise PdfError(tr("このフォントは、埋め込みが許可されていません"))
    chars = {ch: face.cmap[ord(ch)] for ch in dict.fromkeys(text) if ord(ch) in face.cmap}
    if not chars:
        raise PdfError(tr("フォントが見つかりません"))
    if "fvar" in face.tt:
        # 太さなどを変えられるフォントは、画面と同じふつうの太さに固定する
        from fontTools.varLib import instancer
        opt = subset.Options()
        opt.retain_gids = True
        opt.hinting = False
        opt.layout_features = []
        opt.glyph_names = True
        s = subset.Subsetter(opt)
        s.populate(glyphs=list(chars.values()))
        s.subset(face.tt)
        buf = io.BytesIO()
        face.tt.save(buf)
        buf.seek(0)
        tt = TTFont(buf)
        loc = {a.axisTag: max(a.minValue, min(a.maxValue, 400)) if a.axisTag == "wght" else a.defaultValue for a in tt["fvar"].axes}
        face.tt = instancer.instantiateVariableFont(tt, loc)
        face.hmtx = face.tt["hmtx"]
    cids = {ch: [face.cid(g), round(face.adv(g) * 1000, 2)] for ch, g in chars.items()}
    head, sc = face.tt["head"], 1000 / face.upem
    bbox = [int(head.xMin * sc), int(head.yMin * sc), int(head.xMax * sc), int(head.yMax * sc)]
    asc, desc = int(face.asc * sc), int(-face.desc * sc)
    data = _subset_bytes(face, [(c[0], chars[ch]) for ch, c in cids.items()], subset)
    return {"data": data, "cff": face.cff, "cids": cids, "bbox": bbox, "asc": asc, "desc": desc}


def subset_font(key, text):
    import io
    from . import videoedit
    TTFont, subset = _fonttools()
    if not videoedit.font_entry(key):
        raise PdfError(tr("フォントが見つかりません"))
    path, idx = videoedit.font_path_index(key)
    tt = TTFont(path, fontNumber=idx, lazy=True)
    opt = subset.Options()
    opt.layout_features = ["*"]
    opt.hinting = False
    opt.notdef_outline = True
    opt.glyph_names = False
    opt.name_IDs = [1, 2, 3, 4, 6]
    opt.drop_tables += ["DSIG"]
    sb = subset.Subsetter(opt)
    sb.populate(text=text)
    sb.subset(tt)
    out = io.BytesIO()
    tt.save(out)
    return out.getvalue()

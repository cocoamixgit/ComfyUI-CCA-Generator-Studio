import asyncio
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

from .i18n import tr

TYPES = {"docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "doc": "application/msword", "pdf": "application/pdf"}
FILTERS = {"docx": "docx:MS Word 2007 XML", "doc": "doc:MS Word 97", "pdf": "pdf:writer_pdf_Export"}
MAX_BYTES = 200 * 1024 * 1024


def soffice():
    for name in ("soffice", "libreoffice"):
        p = shutil.which(name)
        if p:
            return p
    for p in (
        os.path.join(os.environ.get("ProgramFiles", r"C:\Program Files"), "LibreOffice", "program", "soffice.exe"),
        os.path.join(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)"), "LibreOffice", "program", "soffice.exe"),
        "/Applications/LibreOffice.app/Contents/MacOS/soffice",
    ):
        if os.path.isfile(p):
            return p
    return ""


def convert(raw, src, to):
    exe = soffice()
    if not exe:
        raise RuntimeError(tr("LibreOffice が見つかりません。"))
    if src not in ("doc", "docx") or to not in FILTERS:
        raise ValueError(tr("ファイルの形式が合いません"))
    with tempfile.TemporaryDirectory() as tmp:
        inp = os.path.join(tmp, "in." + src)
        Path(inp).write_bytes(raw)
        out = os.path.join(tmp, "out")
        profile = Path(tmp, "profile").as_uri()
        subprocess.run([exe, "-env:UserInstallation=" + profile, "--headless", "--norestore", "--convert-to", FILTERS[to], "--outdir", out, inp], check=False, capture_output=True, timeout=180)
        res = os.path.join(out, "in." + to)
        if not os.path.isfile(res):
            raise RuntimeError(tr("ファイルを変換できませんでした。"))
        return Path(res).read_bytes()


def register(routes, web):
    @routes.get("/cca_story/office_info")
    async def _office_info(request):
        return web.json_response({"ok": True, "available": bool(soffice())})

    @routes.post("/cca_story/office")
    async def _office(request):
        try:
            to = str(request.query.get("to") or "")
            reader = await request.multipart()
            part = await reader.next()
            if part is None or part.name != "file":
                raise ValueError(tr("ファイルがありません"))
            src = os.path.splitext(part.filename or "")[1].lower().lstrip(".")
            raw = bytearray()
            while True:
                chunk = await part.read_chunk(1 << 20)
                if not chunk:
                    break
                raw.extend(chunk)
                if len(raw) > MAX_BYTES:
                    raise ValueError(tr("ファイルが大きすぎます"))
            data = await asyncio.get_running_loop().run_in_executor(None, convert, bytes(raw), src, to)
            return web.Response(body=data, content_type=TYPES[to])
        except Exception as e:  # noqa: BLE001
            return web.json_response({"ok": False, "error": str(e)}, status=400)

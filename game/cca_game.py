"""CCA 3D game: move the people made in the 3D editor of CCA Generator with a gamepad or the keyboard.

Runs by itself (python cca_game.py) or is started from the 3D editor ("🎮 ゲーム"). It does not need ComfyUI:
only the Python standard library is required. The server listens on 127.0.0.1 only and stops a few seconds
after its window is closed.
(C) CCA Generator Studio / GPL-3.0
"""
import argparse
import http.server
import json
import mimetypes
import os
import posixpath
import secrets
import shutil
import socket
import subprocess
import sys
import threading
import time
import urllib.parse
import webbrowser

HERE = os.path.dirname(os.path.abspath(__file__))
CCA_ROOT = os.path.dirname(HERE)
CCA_WEB = os.path.join(CCA_ROOT, "web")
GAME_WEB = os.path.join(HERE, "web")
MIME = {".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".html": "text/html", ".css": "text/css",
        ".vrm": "model/gltf-binary", ".glb": "model/gltf-binary", ".gltf": "model/gltf+json", ".bin": "application/octet-stream",
        ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".wasm": "application/wasm"}
# web フォルダから出してよい物(3D の部品・絵・言葉)
WEB_OK = (".js", ".mjs", ".json", ".vrm", ".glb", ".gltf", ".bin", ".png", ".jpg", ".jpeg", ".webp", ".svg", ".wasm")
MODEL_OK = (".vrm", ".glb", ".gltf", ".bin", ".png", ".jpg", ".jpeg", ".webp")


def safe_join(root, rel):
    """root の中のファイルだけ(.. や絶対パスで外へ出ない)。"""
    rel = posixpath.normpath("/" + rel.replace("\\", "/")).lstrip("/")
    p = os.path.realpath(os.path.join(root, *rel.split("/")))
    r = os.path.realpath(root)
    return p if (p == r or p.startswith(r + os.sep)) and os.path.isfile(p) else None


def find_browser():
    """Chrome / Edge (for a window of its own), or an empty string."""
    cands = []
    if sys.platform.startswith("win"):
        for base in (os.environ.get("PROGRAMFILES", r"C:\Program Files"), os.environ.get("PROGRAMFILES(X86)", r"C:\Program Files (x86)"),
                     os.environ.get("LOCALAPPDATA", "")):
            cands += [os.path.join(base, "Google", "Chrome", "Application", "chrome.exe"),
                      os.path.join(base, "Microsoft", "Edge", "Application", "msedge.exe")]
    elif sys.platform == "darwin":
        cands += ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
                  "/Applications/Chromium.app/Contents/MacOS/Chromium"]
    else:
        cands += [shutil.which(n) or "" for n in ("google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge")]
    return next((c for c in cands if c and os.path.isfile(c)), "")


class Game:
    def __init__(self, cfg):
        self.cfg = cfg
        self.token = secrets.token_hex(12)
        self.last_ping = 0.0
        self.bye = 0.0
        self.scene_path = cfg.get("scene") or os.path.join(HERE, "scene.json")
        # 人物のモデルを探すフォルダ(ComfyUI の input / output。モデルの値は "名前 [input]" のような形)
        self.dirs = {k: v for k, v in (("input", cfg.get("input")), ("output", cfg.get("output")), ("temp", cfg.get("temp"))) if v and os.path.isdir(v)}

    def model_file(self, v):
        v = str(v or "")
        typ = "input"
        if v.endswith("]") and " [" in v:
            v, typ = v[:-1].rsplit(" [", 1)
        root = self.dirs.get(typ)
        if not root or not v.lower().endswith(MODEL_OK):
            return None
        return safe_join(root, v)


def make_handler(game):
    class H(http.server.BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, *a):  # noqa: D401
            pass

        def _send(self, code, body, ctype="application/json", extra=None):
            if isinstance(body, (dict, list)):
                body = json.dumps(body, ensure_ascii=False).encode("utf-8")
            elif isinstance(body, str):
                body = body.encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            for k, v in (extra or {}).items():
                self.send_header(k, v)
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(body)

        def _file(self, path):
            if not path:
                return self._send(404, {"error": "not found"})
            ext = os.path.splitext(path)[1].lower()
            ctype = MIME.get(ext) or mimetypes.guess_type(path)[0] or "application/octet-stream"
            with open(path, "rb") as f:
                data = f.read()
            self._send(200, data, ctype)

        def _authed(self):
            ck = self.headers.get("Cookie") or ""
            return f"ccag{game.token[:6]}={game.token}" in ck

        def do_GET(self):
            u = urllib.parse.urlsplit(self.path)
            q = urllib.parse.parse_qs(u.query)
            p = urllib.parse.unquote(u.path)
            if p in ("/", "/index.html"):
                if (q.get("t") or [""])[0] != game.token and not self._authed():
                    return self._send(403, "forbidden", "text/plain")
                with open(os.path.join(GAME_WEB, "index.html"), "rb") as f:
                    data = f.read()
                return self._send(200, data, "text/html", {"Set-Cookie": f"ccag{game.token[:6]}={game.token}; Path=/; SameSite=Strict; HttpOnly"})
            if not self._authed():
                return self._send(403, "forbidden", "text/plain")
            if p.startswith("/g/"):
                return self._file(safe_join(GAME_WEB, p[3:]))
            for pk in ("3d_addpack", "3d_ccapack", "third_party"):  # ほかから持ってきた部品と 3D のデータ(CCA Generator のルートのフォルダ)
                if p.startswith(f"/cca_generator/{pk}/"):
                    rel = p[len(f"/cca_generator/{pk}/"):]
                    return self._file(safe_join(os.path.join(CCA_ROOT, pk), rel) if rel.lower().endswith(WEB_OK) else None)
            if p.startswith("/w/"):
                rel = p[3:]
                return self._file(safe_join(CCA_WEB, rel) if rel.lower().endswith(WEB_OK) else None)
            if p == "/model":
                return self._file(game.model_file((q.get("v") or [""])[0]))
            if p == "/api/i18n":  # 言葉(CCA Generator の locales/<言語>/cca_panel.json の strings)
                code = (q.get("l") or [""])[0]
                if not code.replace("-", "").replace("_", "").isalnum() or len(code) > 12:
                    return self._send(200, {})
                for c in (code, code.split("-")[0].split("_")[0]):
                    try:
                        with open(os.path.join(CCA_ROOT, "locales", c, "cca_panel.json"), "r", encoding="utf-8") as f:
                            return self._send(200, (json.load(f) or {}).get("strings") or {})
                    except (OSError, ValueError):
                        continue
                return self._send(200, {})
            if p == "/api/config":
                return self._send(200, {"lang": str(game.cfg.get("lang") or "")})
            if p == "/api/scene":
                try:
                    with open(game.scene_path, "r", encoding="utf-8") as f:
                        return self._send(200, f.read())
                except OSError:
                    return self._send(200, {})
            return self._send(404, {"error": "not found"})

        def do_HEAD(self):
            self.do_GET()

        def do_POST(self):
            if not self._authed():
                return self._send(403, "forbidden", "text/plain")
            n = int(self.headers.get("Content-Length") or 0)
            body = self.rfile.read(n) if 0 < n < 64 * 1024 * 1024 else b""
            if self.path == "/api/ping":
                game.last_ping = time.time()
                return self._send(200, {"ok": True})
            if self.path == "/api/bye":  # 窓を閉じた: すぐ次の合図が来なければ終わる
                game.bye = time.time()
                return self._send(200, {"ok": True})
            return self._send(404, {"error": "not found"})

    return H


def free_port(pref):
    for p in (pref, 0):
        try:
            with socket.socket() as s:
                s.bind(("127.0.0.1", p))
                return s.getsockname()[1]
        except OSError:
            continue
    return 0


def main(argv=None):
    ap = argparse.ArgumentParser(description="CCA 3D game")
    ap.add_argument("--config", help="launch settings (JSON) written by CCA Generator")
    ap.add_argument("--scene", help="the scene (JSON) to play")
    ap.add_argument("--port", type=int, default=47841)
    ap.add_argument("--no-browser", action="store_true")
    a = ap.parse_args(argv)
    cfg = {}
    if a.config:
        try:
            with open(a.config, "r", encoding="utf-8") as f:
                cfg = json.load(f) or {}
        except (OSError, ValueError):
            cfg = {}
    if a.scene:
        cfg["scene"] = a.scene
    game = Game(cfg)
    port = free_port(a.port)
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", port), make_handler(game))
    srv.daemon_threads = True
    url = f"http://127.0.0.1:{port}/?t={game.token}"
    print(f"CCA 3D game: {url}", flush=True)
    if cfg.get("running"):
        try:
            with open(cfg["running"], "w", encoding="utf-8") as f:
                json.dump({"port": port, "token": game.token, "pid": os.getpid()}, f)
        except OSError:
            pass
    if not a.no_browser:
        exe = find_browser()
        try:
            if exe:
                prof = os.path.join(HERE, ".browser")
                subprocess.Popen([exe, f"--app={url}", f"--user-data-dir={prof}", "--window-size=1280,800"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            else:
                webbrowser.open(url)
        except OSError:
            webbrowser.open(url)

    # 窓を閉じたら(ページからの合図が止まったら)終わる
    def watch():
        start = time.time()
        while True:
            time.sleep(2)
            now = time.time()
            # 見えていない窓は合図が遅くなるので、長めに待つ
            if game.last_ping and now - game.last_ping > 90:
                break
            if game.bye and game.bye >= game.last_ping and now - game.bye > 5:
                break
            if not game.last_ping and now - start > 180:
                break
        srv.shutdown()

    threading.Thread(target=watch, daemon=True).start()
    try:
        srv.serve_forever()
    finally:
        srv.server_close()


if __name__ == "__main__":
    main()

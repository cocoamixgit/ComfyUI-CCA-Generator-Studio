"""Starts the media viewer (viewer/cca_viewer.py) as its own process, so it keeps running after ComfyUI stops.

On Windows, ComfyUI is often run inside a "job" (StabilityMatrix, the desktop app, some launchers) that ends every
program it started when ComfyUI stops. The viewer is started outside that job: first with the break-away flag,
then through WMI (Win32_Process.Create), which starts the program on its own.
"""
import importlib.util
import json
import os
import socket
import subprocess
import sys
import time
import urllib.request

from .i18n import tr
from .store import _base_dir

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VIEWER_DIR = os.path.join(ROOT, "viewer")
VIEWER = os.path.join(VIEWER_DIR, "cca_viewer.py")
WIN = sys.platform.startswith("win")
DETACHED_PROCESS, NEW_GROUP, BREAKAWAY, NO_WINDOW = 0x00000008, 0x00000200, 0x01000000, 0x08000000


def _read(path):
    try:
        with open(path, "r", encoding="utf-8") as f:
            d = json.load(f)
        return d if isinstance(d, dict) else {}
    except Exception:  # noqa: BLE001
        return {}


def _alive(info):
    try:
        with socket.create_connection(("127.0.0.1", int(info["port"])), timeout=0.5):
            return True
    except (OSError, KeyError, TypeError, ValueError):
        return False


def _python():
    """pythonw.exe on Windows (no console window), else the Python running ComfyUI."""
    exe = sys.executable
    if WIN:
        w = os.path.join(os.path.dirname(exe), "pythonw.exe")
        if os.path.isfile(w):
            return w
    return exe


def _psq(s):
    return "'" + str(s).replace("'", "''") + "'"


def _spawn(args, cwd):
    """Starts a program that does not end with ComfyUI. Returns how it was started."""
    if not WIN:
        subprocess.Popen(args, cwd=cwd, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                         start_new_session=True, close_fds=True)
        return "session"
    base = DETACHED_PROCESS | NEW_GROUP
    try:
        subprocess.Popen(args, cwd=cwd, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                         creationflags=base | BREAKAWAY, close_fds=True)
        return "breakaway"
    except OSError:
        pass  # the job does not allow breaking away
    try:
        cmd = subprocess.list2cmdline(args)
        ps = (f"$r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create "
              f"-Arguments @{{CommandLine={_psq(cmd)}; CurrentDirectory={_psq(cwd)}}}; exit [int]$r.ReturnValue")
        r = subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", ps],
                           capture_output=True, timeout=40, creationflags=NO_WINDOW)
        if r.returncode == 0:
            return "wmi"
    except (OSError, subprocess.SubprocessError):
        pass
    subprocess.Popen(args, cwd=cwd, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                     creationflags=base, close_fds=True)
    return "detached"


def _viewer_module():
    spec = importlib.util.spec_from_file_location("cca_media_viewer", VIEWER)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def write_launchers(python):
    """A file to start the viewer without ComfyUI (double-click), with the Python of this ComfyUI."""
    try:
        if WIN:
            path = os.path.join(VIEWER_DIR, "CCA_MediaViewer.bat")
            text = f'@echo off\r\nstart "" "{python}" "{VIEWER}"\r\n'
            with open(path, "w", encoding="mbcs", errors="replace", newline="") as f:  # cmd reads .bat in the system code page
                f.write(text)
        else:
            name = "CCA_MediaViewer.command" if sys.platform == "darwin" else "CCA_MediaViewer.sh"
            path = os.path.join(VIEWER_DIR, name)
            with open(path, "w", encoding="utf-8") as f:
                f.write(f'#!/bin/sh\nnohup "{python}" "{VIEWER}" >/dev/null 2>&1 &\n')
            os.chmod(path, 0o755)
        return path
    except Exception as e:  # noqa: BLE001
        print(f"[CCA Generator] could not write the viewer launcher: {e}")
        return ""


def _bounds(vdir):
    """The last size and place of the viewer window (saved by the viewer)."""
    b = (_read(os.path.join(vdir, "settings.json")) or {}).get("winBounds") or {}
    try:
        return {k: int(b[k]) for k in ("x", "y", "w", "h")}
    except (KeyError, TypeError, ValueError):
        return None


def launch(data):
    if not os.path.isfile(VIEWER):
        raise ValueError(tr("ビューアーが入っていません。ビューアーの ZIP を、このノードのフォルダ(viewer フォルダができる場所)に展開してください。"))
    import folder_paths
    user_dir = _base_dir()
    vdir = os.path.join(user_dir, "viewer")
    os.makedirs(vdir, exist_ok=True)
    cfg = {"user_dir": user_dir, "output": folder_paths.get_output_directory(), "input": folder_paths.get_input_directory(),
           "theme": str(data.get("theme") or "")[:64], "comfy_locale": str(data.get("comfy") or "")[:32], "from_cca": True,
           "comfy_url": str(data.get("origin") or "")[:200]}
    path = os.path.join(vdir, "launch.json")
    with open(path + ".tmp", "w", encoding="utf-8") as f:
        json.dump(cfg, f, ensure_ascii=False, indent=2)
    os.replace(path + ".tmp", path)
    python = _python()
    write_launchers(python)
    try:
        app = bool(data.get("app", True)) and bool(_viewer_module().find_browser())
    except Exception:  # noqa: BLE001
        app = False
    run = os.path.join(vdir, "running.json")
    info = _read(run)
    if info.get("port") and _alive(info):
        url = f"http://127.0.0.1:{info['port']}/?t={info['token']}"
        if app:
            try:  # the running viewer opens one more window (it is outside ComfyUI, so the window stays)
                req = urllib.request.Request(f"http://127.0.0.1:{info['port']}/api/viewer/open_window", data=b"{}", method="POST",
                                             headers={"Cookie": f"ccav{info['port']}={info['token']}", "Content-Type": "application/json"})
                urllib.request.urlopen(req, timeout=5).read()
            except Exception:  # noqa: BLE001
                app = False
        return {"url": url, "running": True, "opened": app, "bounds": _bounds(vdir)}
    try:
        os.remove(run)
    except OSError:
        pass
    args = [python, VIEWER, "--config", path, "--log", os.path.join(vdir, "viewer.log"), "--app-window" if app else "--no-browser"]
    how = _spawn(args, VIEWER_DIR)
    print(f"[CCA Generator] media viewer started ({how})")
    end = time.time() + 25
    while time.time() < end:
        info = _read(run)
        if info.get("port") and _alive(info):
            return {"url": f"http://127.0.0.1:{info['port']}/?t={info['token']}", "running": False, "opened": app, "bounds": _bounds(vdir)}
        time.sleep(0.2)
    raise ValueError(tr("ビューアーを起動できませんでした。{path} を確かめてください。", path=os.path.join(vdir, "viewer.log")))

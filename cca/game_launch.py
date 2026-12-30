"""Starts the 3D game (game/cca_game.py) as its own process with the scene sent from the 3D editor.

The game runs without ComfyUI; this only writes the scene and the folders to look in for models, then starts it
the same way as the media viewer (outside the ComfyUI job on Windows).
(C) CCA Generator Studio / GPL-3.0
"""
import importlib.util
import json
import os
import sys
import time

from .i18n import tr
from .store import _base_dir
from .viewer_launch import ROOT, WIN, _alive, _python, _read, _spawn

GAME_DIR = os.path.join(ROOT, "game")
GAME = os.path.join(GAME_DIR, "cca_game.py")


def write_launchers(python, cfg_path):
    """A file to start the game without ComfyUI (double-click). It plays the last scene sent from the 3D editor."""
    try:
        if WIN:
            path = os.path.join(GAME_DIR, "CCA_Game.bat")
            text = f'@echo off\r\nstart "" "{python}" "{GAME}" --config "{cfg_path}"\r\n'
            with open(path, "w", encoding="mbcs", errors="replace", newline="") as f:
                f.write(text)
        else:
            name = "CCA_Game.command" if sys.platform == "darwin" else "CCA_Game.sh"
            path = os.path.join(GAME_DIR, name)
            with open(path, "w", encoding="utf-8") as f:
                f.write(f'#!/bin/sh\nnohup "{python}" "{GAME}" --config "{cfg_path}" >/dev/null 2>&1 &\n')
            os.chmod(path, 0o755)
        return path
    except Exception as e:  # noqa: BLE001
        print(f"[CCA Generator] could not write the game launcher: {e}")
        return ""


def _write(path, data):
    with open(path + ".tmp", "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)
    os.replace(path + ".tmp", path)


def launch(data):
    if not os.path.isfile(GAME):
        raise ValueError(tr("ゲームが入っていません。このノードの game フォルダを確かめてください。"))
    import folder_paths
    gdir = os.path.join(_base_dir(), "game")
    os.makedirs(gdir, exist_ok=True)
    scene = data.get("scene")
    if not isinstance(scene, dict) or not isinstance(scene.get("objs"), list):
        raise ValueError(tr("シーンを送れませんでした"))
    scene_path = os.path.join(gdir, "scene.json")
    _write(scene_path, scene)
    run = os.path.join(gdir, "running.json")
    cfg = {"scene": scene_path, "input": folder_paths.get_input_directory(), "output": folder_paths.get_output_directory(),
           "temp": folder_paths.get_temp_directory(), "running": run,
           "lang": str(data.get("lang") or "")[:12]}
    cfg_path = os.path.join(gdir, "launch.json")
    _write(cfg_path, cfg)
    python = _python()
    write_launchers(python, cfg_path)
    try:
        os.remove(run)
    except OSError:
        pass
    try:  # Chrome / Edge があれば、ゲームが自分の窓を開く。なければ 3D 編集のページが開く
        spec = importlib.util.spec_from_file_location("cca_game_app", GAME)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        app = bool(data.get("app", True)) and bool(mod.find_browser())
    except Exception:  # noqa: BLE001
        app = False
    args = [python, GAME, "--config", cfg_path]
    if not app:
        args.append("--no-browser")
    how = _spawn(args, GAME_DIR)
    print(f"[CCA Generator] 3D game started ({how})")
    end = time.time() + 25
    while time.time() < end:
        info = _read(run)
        if info.get("port") and _alive(info):
            return {"url": f"http://127.0.0.1:{info['port']}/?t={info['token']}", "opened": app}
        time.sleep(0.2)
    raise ValueError(tr("ゲームを起動できませんでした"))

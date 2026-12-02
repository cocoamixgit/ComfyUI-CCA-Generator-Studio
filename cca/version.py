import os
import re

TOOL_NAME = "CCA Generator"


def _read_version():
    try:
        with open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "pyproject.toml"), encoding="utf-8") as f:
            m = re.search(r'^version\s*=\s*"([^"]+)"', f.read(), re.M)
        if m:
            return m.group(1)
    except OSError:
        pass
    return "0"


VERSION = _read_version()
VERSION_SHORT = ".".join(VERSION.split(".")[:2])

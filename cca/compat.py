import importlib
import importlib.abc
import importlib.util
import sys

MOVED = {
    "torchao.dtypes.nf4tensor": ("torchao.quantization.quantize_.workflows.nf4.nf4_tensor",),
}
HEARTCODEC_OLD = "HeartMuLa/HeartCodec-oss"
HEARTCODEC_NEW = "HeartMuLa/HeartCodec-oss-20260123"


class _MovedLoader(importlib.abc.Loader):
    def __init__(self, target):
        self.target = target

    def create_module(self, spec):
        return None

    def exec_module(self, module):
        sys.modules[module.__name__] = importlib.import_module(self.target)


class _MovedFinder(importlib.abc.MetaPathFinder):
    def find_spec(self, name, path=None, target=None):
        for new in MOVED.get(name, ()):
            try:
                if importlib.util.find_spec(new) is None:
                    continue
            except (ImportError, ValueError):
                continue
            return importlib.util.spec_from_loader(name, _MovedLoader(new))
        return None


def install():
    if not any(isinstance(f, _MovedFinder) for f in sys.meta_path):
        sys.meta_path.append(_MovedFinder())


def fix_heartmula_repos():
    n = 0
    for mod in list(sys.modules.values()):
        variants = getattr(mod, "MODEL_VARIANTS", None) if mod is not None else None
        if not isinstance(variants, dict):
            continue
        for info in variants.values():
            repos = info.get("hf_repos") if isinstance(info, dict) else None
            if isinstance(repos, dict) and repos.get("codec") == HEARTCODEC_OLD:
                repos["codec"] = HEARTCODEC_NEW
                n += 1
    return n

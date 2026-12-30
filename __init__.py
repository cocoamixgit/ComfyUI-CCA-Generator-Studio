from .cca import compat, model_dirs
from .cca.audiogen import NODES as AUDIO_NODES
from .cca.extra_models import EXTRA_NODES
from .cca.imgedit import NODES as IMGEDIT_NODES
from .cca.pnginfo import NODES as PNGINFO_NODES
from .cca.videoedit import NODES as VIDEOEDIT_NODES
from .cca.rvcnode import NODES as RVC_NODES
from .cca.multiview import NODES as MULTIVIEW_NODES
from .cca.panel import PARTS, CCAEditLatent, CCAGeneratorPanel, CCAGeneratorRoutes, CCAHiresFix, CCAMidFrameGuide, CCASizeSelect
from .cca.refer import NODES as REFER_NODES
from .cca.regional import CCAGenAdv
from .cca.server import register_prompt_hook, register_routes

NODE_CLASS_MAPPINGS = {
    "CCAGeneratorPanel": CCAGeneratorPanel,
    "CCAGeneratorRoutes": CCAGeneratorRoutes,
    "CCAHiresFix": CCAHiresFix,
    "CCASizeSelect": CCASizeSelect,
    "CCAMidFrameGuide": CCAMidFrameGuide,
    "CCAEditLatent": CCAEditLatent,
    "CCAGenAdv": CCAGenAdv,
}
NODE_DISPLAY_NAME_MAPPINGS = {
    "CCAGeneratorPanel": "CCA Generator Panel",
    "CCAGeneratorRoutes": "CCA Generator Routes",
    "CCAHiresFix": "CCA Hires. fix",
    "CCASizeSelect": "CCA 出力サイズの切り替え",
    "CCAMidFrameGuide": "CCA 途中のフレーム(MiniMax H3)",
    "CCAEditLatent": "CCA 編集の始まり(マスクが無ければ元の画像)",
    "CCAGenAdv": "CCA Generator (内部: マイナスプロンプト / 範囲別指定)",
}
for _name, (_cls, _label) in {**EXTRA_NODES, **IMGEDIT_NODES, **VIDEOEDIT_NODES, **PNGINFO_NODES, **AUDIO_NODES, **RVC_NODES, **MULTIVIEW_NODES, **REFER_NODES}.items():
    NODE_CLASS_MAPPINGS[_name] = _cls
    NODE_DISPLAY_NAME_MAPPINGS[_name] = _label
try:
    from .third_party.irodori_tts.src.nodes.audio_save import IrodoriTTSSaveAudio
    from .third_party.irodori_tts.src.nodes.generate import IrodoriTTSGenerate
    from .third_party.irodori_tts.src.nodes.reference_audio import IrodoriTTSLoadReferenceAudios
    for _cls in (IrodoriTTSGenerate, IrodoriTTSLoadReferenceAudios, IrodoriTTSSaveAudio):
        _sc = _cls.GET_SCHEMA()
        NODE_CLASS_MAPPINGS[_sc.node_id] = _cls
        if _sc.display_name:
            NODE_DISPLAY_NAME_MAPPINGS[_sc.node_id] = _sc.display_name
except Exception as _e:  # noqa: BLE001
    print(f"[CCA Generator] Irodori-TTS を読み込めませんでした(必要な部品が入っていません): {_e}")
for _cls in PARTS:
    NODE_CLASS_MAPPINGS[_cls.__name__] = _cls
    NODE_DISPLAY_NAME_MAPPINGS[_cls.__name__] = f"CCA Generator (内部: {_cls.PART_NAME})"

WEB_DIRECTORY = "./web"

try:
    compat.install()
except Exception as _e:  # noqa: BLE001
    print(f"[CCA Generator] 互換の設定に失敗: {_e}")

try:
    model_dirs.apply_all()
except Exception as _e:  # noqa: BLE001
    print(f"[CCA Generator] 追加フォルダの読み込みに失敗: {_e}")
register_routes()
register_prompt_hook()

__all__ = ["NODE_CLASS_MAPPINGS", "NODE_DISPLAY_NAME_MAPPINGS", "WEB_DIRECTORY"]

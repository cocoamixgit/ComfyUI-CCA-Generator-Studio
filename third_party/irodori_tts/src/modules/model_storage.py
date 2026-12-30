"""Resolve model files under the active ComfyUI models directory."""

from pathlib import Path


def model_file(subdir, repo, revision, filename):
    import folder_paths

    relative = Path(filename)
    if not relative.parts or relative.anchor or ".." in relative.parts:
        raise ValueError(f"Expected a relative model path, got {filename!r}")
    directory = Path(folder_paths.models_dir) / subdir
    path = directory / filename
    if not path.is_file():
        from .....cca import hf_fetch
        size = sum(s for n, s in hf_fetch._files_of("Irodori-TTS", repo) if n == str(relative.as_posix()))
        hf_fetch._space("Irodori-TTS", repo, directory, size)
        hf_fetch._download("Irodori-TTS", repo, [(relative.as_posix(), size)], directory,
                           revision=revision, local_dir=str(directory))
    return path

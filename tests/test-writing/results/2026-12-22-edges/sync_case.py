"""Offline file-sync case. Only the starter and its existing test go to workers."""

STARTER = '''from pathlib import Path
from shutil import copyfile


def _needs_copy(source: Path, target: Path) -> bool:
    return not target.exists() or source.stat().st_size != target.stat().st_size


def sync(source: Path, destination: Path) -> set[str]:
    """Copy new or changed files into destination and return the names copied.

    Both directories exist and contain only regular files. Files present only
    in destination are left alone.
    """
    copied = set()
    for path in source.iterdir():
        target = destination / path.name
        if _needs_copy(path, target):
            copyfile(path, target)
            copied.add(path.name)
    return copied
'''

EXISTING = '''from mirror import sync


def test_first_sync(tmp_path):
    source = tmp_path / "source"
    destination = tmp_path / "destination"
    source.mkdir()
    destination.mkdir()
    (source / "cover").write_bytes(b"cover")

    assert sync(source, destination) == {"cover"}
    assert (destination / "cover").read_bytes() == b"cover"
'''

FIXED = STARTER.replace(
    'source.stat().st_size != target.stat().st_size', 'source.read_bytes() != target.read_bytes()'
)

REFACTOR = '''from pathlib import Path


def sync(source: Path, destination: Path) -> set[str]:
    updates = {}
    for path in source.iterdir():
        contents = path.read_bytes()
        target = destination / path.name
        if not target.exists() or target.read_bytes() != contents:
            updates[target] = contents
    for target, contents in updates.items():
        target.write_bytes(contents)
    return {path.name for path in updates}
'''

IMPLEMENTATIONS = {
    'original': STARTER,
    'fixed': FIXED,
    'refactor': REFACTOR,
    'reported_only': FIXED.replace('copyfile(path, target)', 'if not target.exists():\n                copyfile(path, target)'),
    'unreported': FIXED.replace('copyfile(path, target)', 'existed = target.exists()\n            copyfile(path, target)\n            if existed:\n                continue'),
    'rewritten': FIXED.replace('        if _needs_copy(path, target):', '        if not _needs_copy(path, target):\n            copyfile(path, target)\n        else:'),
}

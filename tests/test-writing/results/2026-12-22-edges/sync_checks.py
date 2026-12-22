"""Observe file contents, reported updates and skipped writes independently."""

import os
from importlib import import_module
from pathlib import Path

pytest = import_module('pytest')
mirror = import_module('mirror')
assert mirror.__file__ and Path(mirror.__file__).resolve() == Path.cwd() / 'mirror.py'


@pytest.fixture
def result(tmp_path):
    source, dest = tmp_path / 'in', tmp_path / 'out'
    source.mkdir()
    dest.mkdir()
    incoming = {'photo': b'\x00\xfeA', 'keep': b'same', 'new': b'', 'grow': b'longer'}
    stored = {'photo': b'\x00\xfeB', 'keep': b'same', 'extra': b'ok', 'grow': b'one'}
    for folder, files in [(source, incoming), (dest, stored)]:
        for name, data in files.items():
            (folder / name).write_bytes(data)
    for path in (source / 'photo', dest / 'photo', dest / 'keep'):
        os.utime(path, (946684800, 946684800))
    changed = mirror.sync(source, dest)
    return source, dest, changed


def test_contents(result):
    _, dest, _ = result
    assert {p.name: p.read_bytes() for p in dest.iterdir()} == {
        'photo': b'\x00\xfeA', 'keep': b'same', 'new': b'', 'extra': b'ok', 'grow': b'longer'
    }


def test_report(result):
    assert result[2] == {'photo', 'new', 'grow'}


def test_unchanged_time(result):
    assert (result[1] / 'keep').stat().st_mtime == 946684800


def test_repeat(result):
    source, dest, _ = result
    assert mirror.sync(source, dest) == set()

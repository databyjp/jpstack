"""Replay the offline comparison with the Python client environment and local Git repo."""

import json
import re
import runpy
import sys
from pathlib import Path
from shutil import copytree
from subprocess import run
from tempfile import TemporaryDirectory

HERE = Path(__file__).resolve().parent
PRIOR = HERE.parent / '2026-12-18-tdd'
SDK = runpy.run_path(str(PRIOR / 'replay.py'))
SYNC = runpy.run_path(str(HERE / 'sync_case.py'))
CASES = json.loads((PRIOR / 'run.json').read_text())['frozen']['cases']
TESTS = {'vectors': ['vectors_selection', 'vectors_returned'], 'iterator': ['iterator']}


def sync_project(root):
    (root / 'test').mkdir(parents=True)
    (root / 'mirror.py').write_text(SYNC['STARTER'])
    (root / 'test/test_mirror.py').write_text(SYNC['EXISTING'])
    run(['git', 'init', '-q'], cwd=root, check=True)
    run(['git', 'add', '.'], cwd=root, check=True)


def variants(sdk, tmp, case):
    if case == 'sync':
        for name, text in SYNC['IMPLEMENTATIONS'].items():
            root = tmp / name
            sync_project(root)
            (root / 'mirror.py').write_text(text)
            yield name, root
        return
    yield from SDK['variants'](sdk, tmp, case, CASES[case])
    if case == 'iterator':
        # Preserve the public stop signal but make a redundant request after exhaustion.
        root = copytree(tmp / 'fixed', tmp / 'extra_fetch')
        path = root / SDK['ITERATOR']
        source = path.read_text()
        for prefix, stop in [('', 'StopIteration'), ('await ', 'StopAsyncIteration')]:
            start = source.index(f'{prefix}self.__query.fetch_objects(', source.index(f'raise {stop}'))
            fetch = source[start:source.index('\n            )', start) + len('\n            )')]
            guard = f'if self.__iter_object_exhausted:\n            raise {stop}'
            assert source.count(guard) == 1
            source = source.replace(guard, f'if self.__iter_object_exhausted:\n            {fetch}\n            raise {stop}')
        path.write_text(source)
        yield 'extra_fetch', root


def check(root, case):
    if case == 'sync':
        return SDK['pytest'](root, f'--rootdir={HERE}', str(HERE / 'sync_checks.py'))
    return SDK['pytest'](root, f'--rootdir={PRIOR}', *(f'{PRIOR}/checks.py::test_{t}' for t in TESTS[case]))


def suite(root, files):
    cmd = [sys.executable, '-B', '-m', 'pytest', '--rootdir=.', '-p', 'no:cacheprovider',
           '-o', 'addopts=', '-vv', '--tb=short', '--color=no', '--disable-warnings', *files]
    proc = run(cmd, cwd=root, text=True, capture_output=True, timeout=90)
    text = proc.stdout + proc.stderr
    failed = re.findall(r'^FAILED (.+)$', text, re.M)
    passed = len(re.findall(r' PASSED\b', text))
    count = re.search(r'collected (\d+) items?', text)
    if not count or int(count[1]) != passed + len(failed) or proc.returncode != int(bool(failed)):
        return {'unscored': text[-1500:].replace(str(root), '<snapshot>')}
    return {'passed': passed, 'failed': failed}


def score(patch, roots, case):
    files = re.findall(r'^\+\+\+ b/(test/(?:.*/)?test[^/]*\.py)$', patch.read_text(), re.M)
    if not files:
        return {'unscored': 'No offline test module'}
    scores = {}
    for name, source in [('own', roots['original']), *roots.items()]:
        with TemporaryDirectory() as d:
            root = copytree(source, Path(d) / 'candidate')
            flags = [] if name == 'own' else ['--include=test/*']
            run(['git', 'apply', *flags, str(patch)], cwd=root, check=True)
            if name == 'own':
                scores['checks'] = check(root, case)
            scores[name] = suite(root, files)
    return scores


def replay(sdk, controls_only=False):
    results = {'controls': {}, 'scores': {}}
    for case, prefix in [('vectors', 'V'), ('iterator', 'I'), ('sync', 'S')]:
        with TemporaryDirectory() as d:
            roots = dict(variants(sdk, Path(d), case))
            results['controls'][case] = {k: check(v, case) for k, v in roots.items()}
            if case == 'vectors':
                observer = SDK['VECTOR']
                traces = {k: observer['observe'](v) for k, v in roots.items()}
                traces['positional'] = traces.pop('refactor')
                observer['validate'](traces)
            if not controls_only:
                for patch in sorted((HERE / 'patches').glob(f'{prefix}*.patch')):
                    results['scores'][patch.stem] = score(patch, roots, case)
    return results


if __name__ == '__main__':
    print(json.dumps(replay(Path(sys.argv[1]).resolve(), '--controls-only' in sys.argv), indent=2))

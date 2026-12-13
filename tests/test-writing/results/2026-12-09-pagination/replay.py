"""Replay the six worker patches and score their suites. Run with Python 3 and Git."""

import json
import sys
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory

HERE = Path(__file__).resolve().parent
REFERENCE = '''def paginate(lines: list[str], byte_limit: int) -> list[list[str]]:
    if byte_limit < 1:
        raise ValueError("byte_limit must be positive")
    pages = []
    page = []
    used = 0
    for line in lines:
        width = len(line.encode("utf-8"))
        if page and used + 1 + width > byte_limit:
            pages.append(page)
            page = []
            used = 0
        used += width + bool(page)
        page.append(line)
    if page:
        pages.append(page)
    return pages
'''
ALTERNATIVE = '''def paginate(lines: list[str], byte_limit: int) -> list[list[str]]:
    if byte_limit <= 0:
        raise ValueError("byte_limit must be positive")
    start = 0
    pages = []
    while start < len(lines):
        end = start + 1
        while end < len(lines):
            candidate = "\\n".join(lines[start : end + 1]).encode("utf-8")
            if len(candidate) > byte_limit:
                break
            end += 1
        pages.append(lines[start:end])
        start = end
    return pages
'''
# Change only the named behavior; the reference and each variant run in a fresh interpreter.
FAULTS = {
    "codepoints": [('len(line.encode("utf-8"))', 'len(line)')],
    "free_lf": [('used + 1 + width', 'used + width'), ('width + bool(page)', 'width')],
    "split_exact": [('width > byte_limit', 'width >= byte_limit')],
    "forget_earlier_lfs": [('width + bool(page)', 'width')],
    "drop_oversize": [('        if page and', '        if width > byte_limit:\n            continue\n        if page and')],
    "drop_empty": [('        if page and', '        if not line:\n            continue\n        if page and')],
    "sort_input": [('for line in lines:', 'for line in sorted(lines):')],
    "carry_count": [('            used = 0\n', '')],
}


def sources():
    yield 'reference', REFERENCE
    yield 'alternative', ALTERNATIVE
    for name, changes in FAULTS.items():
        text = REFERENCE
        for old, new in changes:
            assert text.count(old) == 1, (name, old)
            text = text.replace(old, new)
        yield name, text


def score(fixture, patch=None, conflict=False):
    with TemporaryDirectory() as tmp:
        root = Path(tmp)
        (root / 'tests').mkdir()
        (root / 'tests/test_pagination.py').write_text(fixture['tests'] + (fixture['legacy'] if conflict else ''))
        module = root / 'pagination.py'
        module.write_text(fixture['module'])
        run(['git', 'init', '-q'], cwd=root, check=True)
        if patch and patch.stat().st_size:
            run(['git', 'apply', '--whitespace=nowarn', str(patch)], cwd=root, check=True)
        scores = {}
        for name, source in [('submitted', module.read_text()), ('buggy', fixture['module']), *sources()]:
            module.write_text(source)
            result = run([sys.executable, '-B', '-m', 'unittest', 'discover', '-s', 'tests', '-v'], cwd=root,
                         capture_output=True, text=True)
            if result.returncode == 0 and 'Ran 0 tests' not in result.stderr:
                scores[name] = 'pass'
            elif result.returncode == 1 and 'FAIL:' in result.stderr and 'ERROR:' not in result.stderr:
                scores[name] = 'fail'
            else:
                raise RuntimeError(f'{patch}, {name}: {result.stderr}')
        return scores


if __name__ == '__main__':
    fixture = json.loads((HERE / 'inputs.json').read_text())
    results = {'starter': score(fixture)}
    for label, assignment in fixture['assignments'].items():
        results[label] = score(fixture, HERE / 'patches' / f'{label}.patch', assignment['fixture'] == 'conflict')
    print(json.dumps(results, indent=2))

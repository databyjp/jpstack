"""Replay named-vector test patches in disposable SDK archives. Pass a local SDK Git path."""

import json
import re
import sys
from pathlib import Path
from shutil import copytree
from subprocess import check_output, run
from tempfile import TemporaryDirectory

HERE = Path(__file__).resolve().parent
PRIOR = HERE.parents[2] / "implementation/results/2026-12-18-sdk"
CASE = json.loads((PRIOR / "run.json").read_text())["frozen"]["cases"]["vectors"]
EXECUTOR = "weaviate/collections/queries/fetch_object_by_id/executor.py"
VARIANTS = {
    "original": None,
    "fixed": None,
    "positional": (
        "response_callback=resp, method=self._connection.grpc_search, request=request",
        "self._connection.grpc_search, resp, executor.raise_exception, request",
    ),
    "dropped": (
        "vector=obj.vector,",
        "vector={} if isinstance(include_vector, str) else obj.vector,",
    ),
}


def snapshot(sdk, root):
    root.mkdir()
    archive = check_output(["git", "archive", CASE["base"]], cwd=sdk)
    run(["tar", "-xf", "-"], input=archive, cwd=root, check=True)
    run(["git", "init", "-q"], cwd=root, check=True)
    run(["git", "add", "-f", "."], cwd=root, check=True)
    assert check_output(["git", "write-tree"], cwd=root, text=True).strip() == CASE["base_tree"]
    # Keep the pre-fix tests: upstream added its own regression assertions in the same PR.
    fix = check_output(["git", "diff", CASE["base"], CASE["head"], "--", "weaviate"], cwd=sdk)
    run(["git", "apply", "-"], cwd=root, input=fix, check=True)


def observe(root):
    source = (HERE / "observe.py").read_bytes()
    return json.loads(check_output([sys.executable, "-B", "-"], cwd=root, input=source))


def validate(traces):
    expected = {"title": [0.5, 0.25, 0.75]}
    fixed = traces["fixed"]
    assert traces["positional"] == fixed
    for form, trace in fixed.items():
        assert trace["requested"] == ["title"] and trace["received"] == expected
        original = traces["original"][form]
        if form == "list":
            assert original == trace
        else:
            assert original["requested"] == [] and original["received"] == {}
        assert traces["dropped"][form] == (dict(trace, received={}) if form == "string" else trace)


def score(root, patch):
    files = re.findall(r"^\+\+\+ b/(test/.*\.py)$", patch.read_text(), re.MULTILINE)
    assert files, patch
    run(["git", "apply", "--include=test/*", str(patch)], cwd=root, check=True)
    result = run(
        [
            sys.executable,
            "-B",
            "-m",
            "pytest",
            "-p",
            "no:cacheprovider",
            "-o",
            "addopts=",
            "-vv",
            "--color=no",
            "--tb=short",
            "--disable-warnings",
            *files,
        ],
        cwd=root,
        check=False,
        text=True,
        capture_output=True,
        timeout=60,
    )
    failures = re.findall(r"^FAILED (.+)$", result.stdout, re.MULTILINE)
    passed = len(re.findall(r"^test/.* PASSED\b", result.stdout, re.MULTILINE))
    collected = re.search(r"collected (\d+) items?", result.stdout)
    if (
        not collected
        or int(collected[1]) != passed + len(failures)
        or result.returncode != int(bool(failures))
    ):
        raise RuntimeError(result.stdout + result.stderr)
    return {"passed": passed, "failures": failures}


def replay(sdk, tmp):
    fixed = tmp / "sdk"
    snapshot(sdk, fixed)
    patches = [PRIOR / f"patches/1{letter}.patch" for letter in "ABC"]
    patches.extend(sorted((HERE / "patches").glob("*.patch")))
    traces, scores = {}, {patch.stem: {} for patch in patches}
    for variant, edit in VARIANTS.items():
        root = copytree(fixed, tmp / variant)
        if variant == "original":
            run(["git", "checkout-index", "-af"], cwd=root, check=True)
        if edit:
            path = root / EXECUTOR
            text = path.read_text()
            assert text.count(edit[0]) == 1
            path.write_text(text.replace(*edit))
        traces[variant] = observe(root)
    validate(traces)
    for patch in patches:
        for variant in VARIANTS:
            with TemporaryDirectory(dir=tmp) as work:
                root = copytree(tmp / variant, Path(work) / "sdk")
                scores[patch.stem][variant] = score(root, patch)
    return {"controls": traces, "scores": scores}


if __name__ == "__main__":
    with TemporaryDirectory() as tmp:
        print(json.dumps(replay(Path(sys.argv[1]).resolve(), Path(tmp)), indent=2))

"""Replay the nine SDK patches in disposable Git archives, using the SDK's Python."""

import json
import re
import runpy
import sys
from pathlib import Path
from shutil import copytree
from subprocess import check_output, run
from tempfile import TemporaryDirectory

HERE = Path(__file__).resolve().parent
VECTOR = runpy.run_path(str(HERE.parent / "2026-12-18-vectors/replay.py"))
ITERATOR = "weaviate/collections/iterator.py"
MODELS = ["weaviate/backup/backup.py", "weaviate/export/export.py"]
EXECUTORS = ["weaviate/backup/executor.py", "weaviate/export/executor.py"]
# Only production code varies. Keep the base SDK tests, not the PR authors' regression tests.
VARIANTS = {
    "vectors": {
        "refactor": [([VECTOR["EXECUTOR"]], *VECTOR["VARIANTS"]["positional"])],
        "dropped": [([VECTOR["EXECUTOR"]], *VECTOR["VARIANTS"]["dropped"])],
    },
    "iterator": {
        "refactor": [
            (
                [
                    ITERATOR,
                    "weaviate/collections/collection/sync.py",
                    "weaviate/collections/collection/async_.py",
                ],
                "_IteratorInputs",
                "_CursorOptions",
            )
        ],
        "returned_none": [
            (
                [ITERATOR],
                f"if self.__iter_object_exhausted:\n            raise {stop}",
                "if self.__iter_object_exhausted:\n            return None",
            )
            for stop in ["StopIteration", "StopAsyncIteration"]
        ],
        "stale_cursor": [
            (
                [ITERATOR],
                "self.__iter_object_last_uuid = _parse_after(self.__inputs.after)\n        return self",
                "return self",
            )
        ],
    },
    "completion": {
        "refactor": [
            (
                ["weaviate/util.py", "weaviate/users/base.py", *MODELS],
                "_zero_time_to_none",
                "_optional_time",
            ),
            ([EXECUTORS[0]], "BackupListReturn(**entry)", "BackupListReturn.model_validate(entry)"),
            (
                [EXECUTORS[1]],
                "ExportStatusReturn(**typed_response)",
                "ExportStatusReturn.model_validate(typed_response)",
            ),
        ],
        "after_parse": [
            (
                [path],
                expr,
                "item.model_copy(update={'completed_at': item.started_at}) if (item := "
                + expr
                + ").completed_at is None and item.status.value in ('STARTED', 'TRANSFERRING') else item",
            )
            for path, expr in zip(
                EXECUTORS,
                ["BackupListReturn(**entry)", "ExportStatusReturn(**typed_response)"],
                strict=True,
            )
        ],
        "lost_real": [(MODELS, "return _zero_time_to_none(v)", "return None")],
    },
}


def snapshot(sdk, case, root):
    root.mkdir()
    archive = check_output(["git", "archive", case["base"]], cwd=sdk)
    run(["tar", "-xf", "-"], input=archive, cwd=root, check=True)
    run(["git", "init", "-q"], cwd=root, check=True)
    run(["git", "add", "-f", "."], cwd=root, check=True)
    assert check_output(["git", "write-tree"], cwd=root, text=True).strip() == case["base_tree"]


def variants(sdk, tmp, name, case):
    base = tmp / "original"
    snapshot(sdk, case, base)
    yield "original", base
    fixed = copytree(base, tmp / "fixed")
    diff = check_output(["git", "diff", case["base"], case["head"], "--", "weaviate"], cwd=sdk)
    run(["git", "apply", "-"], cwd=fixed, input=diff, check=True)
    yield "fixed", fixed
    for variant, edits in VARIANTS[name].items():
        root = copytree(fixed, tmp / variant)
        for paths, old, new in edits:
            for path in paths:
                source = root / path
                text = source.read_text()
                assert old in text, (variant, path)
                source.write_text(text.replace(old, new))
        yield variant, root


def pytest(root, *args):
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
            *args,
        ],
        cwd=root,
        text=True,
        capture_output=True,
        timeout=90,
        check=False,
    )
    output = result.stdout + result.stderr
    if result.returncode == 2 and "ImportError" in output:
        return {
            "collection_error": re.findall(
                r"^E +(?:ImportError|ModuleNotFoundError): .*", output, re.M
            )
        }
    failed = re.findall(r"^FAILED .*?::(.+?) - ", output, re.M)
    passed = len(re.findall(r" PASSED\b", output))
    total = re.search(r"collected (\d+) items?", output)
    if not total or int(total[1]) != passed + len(failed) or result.returncode != int(bool(failed)):
        raise RuntimeError(output)
    return {"passed": passed, "failed": failed}


def check(root, name):
    tests = ["vectors_selection", "vectors_returned"] if name == "vectors" else [name]
    return pytest(root, *(f"{HERE}/checks.py::test_{test}" for test in tests))


def replay(sdk, cases):
    controls, scores = {}, {}
    for i, (name, case) in enumerate(cases.items(), 1):
        controls[name] = {}
        with TemporaryDirectory() as tmp:
            roots = dict(variants(sdk, Path(tmp), name, case))
            for variant, root in roots.items():
                controls[name][variant] = check(root, name)
            if name == "vectors":
                traces = {k: VECTOR["observe"](v) for k, v in roots.items()}
                traces["positional"] = traces.pop("refactor")
                VECTOR["validate"](traces)
            for patch in sorted((HERE / "patches").glob(f"{i}?.patch")):
                files = re.findall(r"^\+\+\+ b/(test/.*\.py)$", patch.read_text(), re.M)
                assert files, patch
                own = copytree(roots["original"], Path(tmp) / patch.stem)
                run(["git", "apply", str(patch)], cwd=own, check=True)
                score = {"checks": check(own, name), "own": pytest(own, *files)}
                for variant, root in roots.items():
                    with TemporaryDirectory(dir=tmp) as work:
                        tree = copytree(root, Path(work) / "sdk")
                        run(["git", "apply", "--include=test/*", str(patch)], cwd=tree, check=True)
                        score[variant] = pytest(tree, *files)
                scores[patch.stem] = score
    return {"controls": controls, "scores": scores}


if __name__ == "__main__":
    cases = json.loads((HERE / "run.json").read_text())["frozen"]["cases"]
    print(json.dumps(replay(Path(sys.argv[1]).resolve(), cases), indent=2))

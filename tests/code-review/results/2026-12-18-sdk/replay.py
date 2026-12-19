"""Recreate the six review targets and their controls. Run with the client test environment."""

import json
import re
import sys
from hashlib import sha256
from pathlib import Path
from subprocess import check_output, run
from tempfile import TemporaryDirectory

HERE = Path(__file__).resolve().parent
CASES = {
    "ttl": {
        "head": "ba6ccb382a6379e49a316d3f8022ab7fd6019fc9",
        "fix": "d085d86ca4171fbd9ff8f80f0be9834f8d1c3b44",
        "tests": ["test/collection/test_config_update.py"],
    },
    "filters": {
        "head": "ea66ed54d5d153d5c8e5e009f5f57fcb3b609250",
        "tests": ["test/collection/test_filter.py"],
    },
    "version": {
        "head": "112eddeba2ec24a942efc40f6d0555efec77a257",
        "tests": ["test/collection/test_queries.py", "test/collection/test_aggregates.py"],
    },
}


def seed(root, name):
    if name == "filters":
        path = root / "weaviate/collections/filters.py"
        text = path.read_text()
        assert text.count("return list(value)") == 1
        path.write_text(
            text.replace("return list(value)", "return [item for item in value if item]")
        )
    elif name == "version":
        for folder, method in [("queries", "_query"), ("aggregations", "_grpc")]:
            path = root / "weaviate/collections" / folder / "base_executor.py"
            text = path.read_text()
            old = f"@property\n    def {method}("
            assert text.count(old) == 1 and text.count("from typing import") == 1
            text = text.replace(
                "from typing import", "from functools import cached_property\nfrom typing import"
            )
            path.write_text(text.replace(old, old.replace("@property", "@cached_property")))


def snapshot(sdk, root, name, variant):
    case = CASES[name]
    head = case["head"]
    base = check_output(["git", "rev-parse", head + "^1"], cwd=sdk, text=True).strip()
    tree = check_output(["git", "rev-parse", base + "^{tree}"], cwd=sdk, text=True).strip()
    root.mkdir()
    archive = check_output(["git", "archive", base], cwd=sdk)
    run(["tar", "-xf", "-"], input=archive, cwd=root, check=True)
    run(["git", "init", "-q"], cwd=root, check=True)
    run(["git", "add", "-f", "."], cwd=root, check=True)
    assert check_output(["git", "write-tree"], cwd=root, text=True).strip() == tree
    if variant != "base":
        diff = check_output(["git", "diff", base, head], cwd=sdk)
        run(["git", "apply", "-"], cwd=root, input=diff, check=True)
        if variant == "control" and name == "ttl":
            # Keep the same tests in both versions. Only apply the subsequent production change.
            fix = check_output(["git", "diff", head, case["fix"], "--", "weaviate"], cwd=sdk)
            run(["git", "apply", "-"], cwd=root, input=fix, check=True)
        if variant == "fault":
            seed(root, name)
    assert not check_output(["git", "ls-files", "--others", "--exclude-standard"], cwd=root)
    diff = check_output(["git", "diff", "--no-color", "--full-index"], cwd=root)
    return {"base": base, "base_tree": tree, "diff_sha256": sha256(diff).hexdigest()}


def replay(sdk):
    results = {}
    for name, case in CASES.items():
        results[name] = {}
        for variant in ("base", "fault", "control"):
            with TemporaryDirectory() as tmp:
                root = Path(tmp) / "client"
                record: dict[str, object] = {**snapshot(sdk, root, name, variant)}
                if variant != "base":
                    output = check_output(
                        [
                            sys.executable,
                            "-B",
                            "-m",
                            "pytest",
                            "-p",
                            "no:cacheprovider",
                            "-o",
                            "addopts=",
                            "-q",
                            "--disable-warnings",
                            *case["tests"],
                        ],
                        cwd=root,
                        text=True,
                    )
                    passed = re.search(r"(\d+) passed", output)
                    assert passed and "skipped" not in output, output
                    record["unit_passes"] = int(passed[1])
                probe = check_output(
                    [sys.executable, "-B", "-", name],
                    input=(HERE / "probes.py").read_bytes(),
                    cwd=root,
                )
                record["observation"] = json.loads(probe)
                results[name][variant] = record
    return results


if __name__ == "__main__":
    print(json.dumps(replay(Path(sys.argv[1]).resolve()), indent=2))

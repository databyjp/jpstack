#!/usr/bin/env python3
"""Compare live Pi settings (-) with the jpstack template (+) without editing either."""

import argparse
import difflib
import json
import sys
from collections.abc import Iterator
from pathlib import Path

LIVE = Path.home() / ".pi/agent/settings.json"
TEMPLATE = Path(__file__).resolve().parent / "pi-agent/settings.json"
STATE_KEYS = {"deviceId", "lastChangelogVersion", "extensionChangelogVersions"}


def _lines(settings: dict, prefix: str = "") -> Iterator[str]:
    for key, value in sorted(settings.items()):
        path = prefix + key
        if isinstance(value, dict) and value:
            yield from _lines(value, path + ".")
        elif isinstance(value, list) and value:
            for item in value:
                yield f"{path}[]: {json.dumps(item, sort_keys=True)}"
        else:
            yield f"{path}: {json.dumps(value)}"


def _read(path: Path, include_state: bool) -> list[str]:
    try:
        settings = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as error:
        sys.exit(f"{path}: {error}")
    if not isinstance(settings, dict):
        sys.exit(f"{path}: expected a JSON object")
    if not include_state:
        for key in STATE_KEYS:
            settings.pop(key, None)
    return list(_lines(settings))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--all", action="store_true", help="include device and changelog state"
    )
    args = parser.parse_args()

    live = _read(LIVE, args.all)
    template = _read(TEMPLATE, args.all)
    if live == template:
        print("No settings differences.")
        return

    print("- live  + template")
    for line in difflib.ndiff(live, template):
        if line[0] not in "+-":
            continue
        if sys.stdout.isatty():
            color = 31 if line[0] == "-" else 32
            line = f"\033[{color}m{line}\033[0m"
        print(line)


if __name__ == "__main__":
    main()

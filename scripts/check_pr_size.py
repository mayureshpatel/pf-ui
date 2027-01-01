#!/usr/bin/env python3
import re
import subprocess
import sys

TARGET_LINES = 600
LIMIT_LINES = 1000
NOT_COUNTED = {
    "tests": re.compile(r"\.spec\.ts$|^e2e/|^src/test/|^src/app/testing/|^scripts/test_[^/]+\.py$"),
    "generated": re.compile(r"^src/app/generated/|(^|/)package-lock\.json$"),
}


def changed_files(numstat):
    for line in numstat.splitlines():
        added, removed, path = line.split("\t", 2)
        yield path, 0 if added == "-" else int(added) + int(removed)


def group(path):
    return next((name for name, pattern in NOT_COUNTED.items() if pattern.search(path)), "counted")


def totals(numstat):
    result = {"counted": 0, **{name: 0 for name in NOT_COUNTED}}
    for path, lines in changed_files(numstat):
        result[group(path)] += lines
    return result


def verdict(lines):
    if lines >= LIMIT_LINES:
        return 1, f"::error title=Change size::{lines} lines; it must be under {LIMIT_LINES}. Split this change."
    if lines > TARGET_LINES:
        return 0, f"::warning title=Change size::{lines} lines, above the {TARGET_LINES} target."
    return 0, f"{lines} lines, within the {TARGET_LINES} target."


def main(base, head):
    numstat = subprocess.run(
        ["git", "-c", "core.quotePath=false", "diff", "--no-renames", "--numstat", f"{base}...{head}"],
        capture_output=True, text=True, check=True,
    ).stdout
    sizes = totals(numstat)
    status, message = verdict(sizes["counted"])
    print(message)
    print(f"Not counted: {sizes['tests']} lines of tests, {sizes['generated']} generated lines.")
    for path, lines in sorted(changed_files(numstat), key=lambda item: -item[1]):
        print(f"{lines:>6}  {group(path):<9}  {path}")
    return status


if __name__ == "__main__":
    sys.exit(main(*(sys.argv[1:3] if len(sys.argv) > 2 else ("origin/main", "HEAD"))))

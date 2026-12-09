#!/usr/bin/env python3
"""Move aside tests that cannot run in this workspace, and say which.

Some tests import a third-party package — pglite for the database ones, the
Anthropic SDK for the route handlers. The workspace has no network, so those
packages are not installed and never can be here; only Vercel's build runs
them.

Reporting them as ordinary failures is worse than not running them. It leaves
the suite permanently red, and a suite that is always red for reasons nobody
can fix teaches everyone to read past failures — which is how a real one gets
ignored. So this names them as unavailable and holds them back, leaving the
runner's exit status to mean what it should: something is actually wrong.

Usage: hold-unavailable-tests.py <scratch-dir>
"""
import os
import re
import sys

BARE_IMPORT = re.compile(r"""from\s+["']([^."'][^"']*)["']""")
RELATIVE_IMPORT = re.compile(r"""from\s+["'](\.[^"']*)["']""")


def main() -> int:
    work = sys.argv[1]
    tests = os.path.join(work, "tests")
    held = []

    for name in sorted(os.listdir(tests)):
        if not name.endswith(".test.ts"):
            continue
        path = os.path.join(tests, name)
        # Follow relative imports as well. A test file rarely names the package
        # itself: these import a route handler, which imports the Anthropic SDK.
        # Scanning only the test file found one of the four.
        needed, seen, queue = set(), set(), [path]
        while queue:
            current = queue.pop()
            # Only TypeScript. Following a .json import and regexing its text
            # matched the word "from" inside lesson prose and reported a
            # sentence as a missing package.
            if current in seen or not os.path.isfile(current) or not current.endswith(".ts"):
                continue
            seen.add(current)
            text = open(current).read()
            for spec in BARE_IMPORT.findall(text):
                if not spec.startswith("node:"):
                    needed.add(spec)
            for spec in RELATIVE_IMPORT.findall(text):
                target = os.path.normpath(os.path.join(os.path.dirname(current), spec))
                for candidate in (target, target + ".ts", os.path.join(target, "index.ts")):
                    if os.path.isfile(candidate):
                        queue.append(candidate)
                        break
        # A scoped package lives two directories deep: @scope/name.
        missing = sorted(
            spec
            for spec in needed
            if not os.path.isdir(os.path.join(work, "node_modules", *spec.split("/")[:2]))
        )
        if missing:
            held.append((name, missing))
            os.rename(path, path + ".unavailable")

    for name, missing in held:
        print(
            f"holding {name}: needs {', '.join(missing)}, which cannot be "
            f"installed here — it runs in Vercel's build",
            file=sys.stderr,
        )
    if held:
        print(
            f"{len(held)} test file(s) held back, {len(os.listdir(tests))} to run",
            file=sys.stderr,
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())

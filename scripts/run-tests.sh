#!/usr/bin/env bash
# Run the pure-logic tests without node_modules.
#
# The workspace has no network, so `npm test` (tsx + pglite) cannot run here.
# Node can strip types on its own, but it needs explicit file extensions on
# relative imports, so this copies the files it needs to a scratch directory,
# rewrites the specifiers, and runs them there. Tests that need a database or
# JSX are skipped — those still have to go through Vercel's build.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

cp -r "$root/lib" "$work/lib"   # includes lib/exams/content
mkdir -p "$work/components/exam"
cp "$root/components/exam/annotations.ts" "$work/components/exam/"
mkdir -p "$work/tests"
# Several tests import route handlers and JSON fixtures, not just lib/. Without
# these they fail to load, which the runner reported as an ordinary test
# failure — indistinguishable from a real one, and four files' worth of
# coverage sat unexercised behind it.
cp -r "$root/app" "$work/app"
# components/ too: a test that reads a component to check a copy of its artwork
# has not drifted needs the original to be there.
cp -r "$root/components/." "$work/components/"   # contents: the dir already exists
cp -r "$root/tests/fixtures" "$work/tests/fixtures"
# A test that checks a referenced asset really exists resolves it against
# process.cwd(), which is this scratch directory. Symlinked rather than copied:
# public/ holds every lesson diagram and copying it is slow.
ln -s "$root/public" "$work/public"
if [ "$#" -eq 0 ]; then
  # A bare run used to copy nothing and report "0 tests, 0 fail" as success,
  # so anyone running this without arguments was told the suite was green
  # having executed none of it. Default to every test file instead.
  set -- $(cd "$root/tests" && ls *.test.ts)
  echo "no test named; running all: $*" >&2
fi
for name in "$@"; do cp "$root/tests/$name" "$work/tests/"; done

python3 - "$work" <<'PY'
import os, re, sys
work = sys.argv[1]
for base, _, files in os.walk(work):
    for name in files:
        if not name.endswith(".ts"):
            continue
        path = os.path.join(base, name)
        text = open(path).read()
        # The real build resolves these three things for us; bare node does not.
        # 1. "@/lib/x" is a tsconfig alias for the repo root.
        depth = os.path.relpath(work, os.path.dirname(path)).count("..")
        prefix = "../" * depth if depth else "./"
        text = re.sub(r'''(from\s+["'])@/''', lambda m: m.group(1) + prefix, text)
        # 2. relative specifiers need an explicit extension, and a specifier
        #    naming a directory needs its /index.ts, which bare node will not
        #    look for. lib/lesson-reviews is a directory of JSON plus an
        #    index.ts, and the resulting "cannot find module" read exactly like
        #    a missing source file.
        def extend(match):
            opener, spec, closer = match.group(1), match.group(2), match.group(3)
            # An explicit extension is already resolvable; appending .ts to
            # a .mjs import is how a shared plain-JS module went missing.
            if spec.endswith((".ts", ".json", ".mjs", ".js")):
                return opener + spec + closer
            # A sibling file wins over a directory of the same name, which is
            # how the bundler resolves it: lib/lesson-updates.ts and
            # lib/lesson-updates/ both exist.
            base = os.path.join(os.path.dirname(path), spec)
            if os.path.isfile(base + ".ts"):
                return opener + spec + ".ts" + closer
            if os.path.isdir(base):
                return opener + spec + "/index.ts" + closer
            return opener + spec + ".ts" + closer

        text = re.sub(
            r'''(from\s+["'])(\.[^"']*?)(["'])''',
            extend,
            text,
        )
        # 3. a JSON import needs an import attribute, which bundlers do not.
        text = re.sub(
            r'''(from\s+["'][^"']*?\.json["'])(\s*;)''',
            lambda m: m.group(1) + ' with { type: "json" }' + m.group(2),
            text,
        )
        open(path, "w").write(text)
PY

cd "$work"
python3 "$root/scripts/hold-unavailable-tests.py" "$work"
node --experimental-strip-types --test tests/*.test.ts

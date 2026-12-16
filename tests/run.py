import argparse
import re
import shutil
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

TESTS = Path(__file__).resolve().parent
ROOT = TESTS.parent
SUITES = ["parity", "modes", "consistency", "hidden", "flows", "settings", "health", "fixes", "realtime", "wizard", "compatibility"]


def run(name, console):
    started = time.monotonic()
    result = subprocess.run(
        [sys.executable, str(TESTS / f"{name}.py"), str(console)],
        capture_output=True, text=True, cwd=TESTS,
    )
    lines = result.stdout.strip().splitlines()
    failures = [line for line in lines if line.startswith("FAIL")]
    tail = lines[-1] if lines else "no output"
    counts = re.fullmatch(r"(\d+)(?:/| of )(\d+) passed", tail)
    ok = result.returncode == 0 and not failures and counts is not None and counts[1] == counts[2] != "0"
    if not ok and result.stderr:
        failures.extend(result.stderr.strip().splitlines()[-8:])
    return name, ok, tail, failures, time.monotonic() - started


def main():
    parser = argparse.ArgumentParser(description="Run the console's browser suites against demo data.")
    parser.add_argument("suites", nargs="*", default=SUITES, help="default: " + ", ".join(SUITES))
    parser.add_argument("-j", "--jobs", type=int, default=4, help="maximum parallel browsers (default: 4)")
    parser.add_argument("--console", type=Path, default=ROOT / "console", help="console directory to test")
    parser.add_argument("--minified", action="store_true", help="test a copy minified the way deploy ships it")
    args = parser.parse_args()
    if args.jobs < 1:
        parser.error("--jobs must be positive")
    for name in args.suites:
        if name not in SUITES:
            parser.error(f"unknown suite: {name}")
    if args.minified and not shutil.which("npx"):
        parser.error("--minified requires npx")
    console = args.console.resolve()
    with tempfile.TemporaryDirectory() as scratch:
        if args.minified:
            copy = Path(scratch) / "console"
            shutil.copytree(console, copy)
            subprocess.run([str(ROOT / "tools/minify"), str(copy)], check=True)
            console = copy
        started = time.monotonic()
        with ThreadPoolExecutor(max_workers=args.jobs) as pool:
            results = list(pool.map(lambda name: run(name, console), args.suites))
    for name, ok, tail, failures, seconds in results:
        print(f"{'ok  ' if ok else 'FAIL'} {name:<12} {seconds:5.0f}s  {tail}")
        for line in failures:
            print("       " + line)
    passed = all(ok for _, ok, *_ in results)
    print(f"{'passed' if passed else 'failed'} in {time.monotonic() - started:.0f}s")
    sys.exit(0 if passed else 1)


if __name__ == "__main__":
    main()

"""Package a Windows checkout for the existing on-router installer."""

import argparse
import io
import ipaddress
import subprocess
import sys
import tarfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCES = ("deploy", "router/rd08-ui-en", "router/ssh-lan-only", "console")


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT)


def build_bundle():
    # NTFS cannot tell us which files should be executable on the router.
    entries = git("ls-files", "--stage", "--eol", "-z", "--error-unmatch", "--", *SOURCES)
    output = io.BytesIO()
    with tarfile.open(fileobj=output, mode="w", format=tarfile.USTAR_FORMAT) as archive:
        for entry in entries.decode("utf-8").split("\0"):
            if not entry:
                continue
            metadata, endings, name = entry.split("\t", 2)
            mode, _, stage = metadata.split()
            source = ROOT / name
            if stage != "0" or mode not in ("100644", "100755") or source.is_symlink():
                raise ValueError(f"Expected a regular file without merge conflicts: {name}")
            data = source.read_bytes()
            if endings.startswith("i/lf ") or data.startswith(b"#!"):
                data = data.replace(b"\r\n", b"\n")

            target = name.removeprefix("router/")
            if name.startswith("console/"):
                target = "rd08-ui-en/web/static/rd08-design/" + name.removeprefix("console/")
            info = tarfile.TarInfo(target)
            info.mode = int(mode, 8) & 0o777
            info.mtime = int(source.stat().st_mtime)
            info.size = len(data)
            archive.addfile(info, io.BytesIO(data))
    return output.getvalue()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("router", type=ipaddress.IPv4Address, help="Router LAN IPv4 address")
    parser.add_argument("--experimental", action="store_true", help="Allow experimental MiWiFi 1.1.123 support")
    args = parser.parse_args()
    try:
        version = git("rev-parse", "--short", "HEAD").decode("ascii").strip()
        if git("status", "--porcelain", "--", *SOURCES):
            version += "+local"
        bundle = build_bundle()
        command = (
            'stage=$(mktemp -d /tmp/rd08-deploy.XXXXXX) && '
            'tar -x -f - -C "$stage" && '
            f'sh "$stage/deploy" --on-router "$stage" {version}'
        )
        if args.experimental:
            command += " --experimental"
        return subprocess.run(
            ["ssh", "-T", "-o", "StrictHostKeyChecking=yes", f"root@{args.router}", command],
            input=bundle,
        ).returncode
    except subprocess.CalledProcessError as error:
        print("Check that you are using a Git clone with all deployment files.", file=sys.stderr)
        return error.returncode
    except (OSError, ValueError, tarfile.TarError) as error:
        print(f"Deployment failed: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())

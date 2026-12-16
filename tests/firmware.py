"""Exercise the installer and startup checks without connecting to a router."""

import os
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
INSTALL = (ROOT / "deploy").read_text()
MOUNT = (ROOT / "router/rd08-ui-en/mount-ui").read_text()
ROUTER = """
id() { echo 0; }
uci() {
    case "$*" in
        *.HARDWARE) echo "$MODEL" ;;
        *.ROM) echo "$ROM" ;;
        '-q get luci.main.lang') echo en ;;
        '-q get luci.languages.en') echo English ;;
        '-q changes '*) ;;
        *) exit 2 ;;
    esac
}
mount() { echo "$5"; }
"""


class FirmwareTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.release = self.root / "v1"
        self.release.mkdir()
        self.marker = self.release / "firmware"
        (self.root / "mounts").touch()

    def invoke(self, script, rom, *args, model="RD08"):
        return subprocess.run(
            ["sh", "-c", ROUTER + script, "test", *args], cwd=self.root,
            env=dict(os.environ, MODEL=model, ROM=rom), capture_output=True, text=True,
        )

    def install(self, rom, *args, model="RD08"):
        # Stop before the first backup or change to the live system.
        preflight, boundary, _ = INSTALL.partition("backup=$(mktemp")
        self.assertTrue(boundary)
        (self.root / "stage/rd08-ui-en").mkdir(parents=True)
        return self.invoke(preflight + 'mv "$stage/rd08-ui-en/firmware" v1/\n',
                           rom, "--on-router", "stage", "test", *args, model=model)

    def startup(self, rom, model="RD08"):
        script = MOUNT.replace("root=/data/rd08-ui-en", "root=.").replace("/proc/mounts", "./mounts")
        result = self.invoke(script, rom, model=model)
        self.assertEqual(result.returncode, 0, result.stderr)
        return result.stdout.splitlines()

    def test_installed_version_survives_startup(self):
        for rom, flags in [("1.1.26", []), ("1.1.123", ["--experimental"])]:
            with self.subTest(rom=rom):
                result = self.install(rom, *flags)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertEqual(self.marker.read_text().strip(), rom)
                self.assertEqual(self.startup(rom), ["rd08-en-catalog", "rd08-en-static", "rd08-en-views"])
                self.assertEqual(self.startup(rom, "RN02"), [])
                for other in {"1.1.26", "1.1.123", "1.1.124", ""} - {rom}:
                    self.assertEqual(self.startup(other), [])

    def test_experimental_is_opt_in(self):
        result = self.install("1.1.123")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("--experimental", result.stderr)
        self.assertIn("-Experimental", result.stderr)
        self.assertFalse(self.marker.exists())
        self.assertEqual(self.startup("1.1.123"), [])

    def test_opt_in_never_allows_other_targets(self):
        for model, rom in [("RN02", "1.1.123"), ("RD08", "1.1.1230"), ("RD08", "")]:
            with self.subTest(model=model, rom=rom):
                result = self.install(rom, "--experimental", model=model)
                self.assertNotEqual(result.returncode, 0)
                self.assertFalse(self.marker.exists())


if __name__ == "__main__":
    unittest.main()

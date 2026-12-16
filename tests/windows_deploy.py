"""Offline Windows packaging tests. Only the temporary fixture goes into Git."""

import io
import subprocess
import sys
import tarfile
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import deploy_windows as deploy

BINARY = b"\x7fELF\x00\r\n\xff"


class WindowsDeployTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(prefix="rd08 test ")
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        root = patch.object(deploy, "ROOT", self.root)
        root.start()
        self.addCleanup(root.stop)
        deploy.git("init", "--quiet")
        deploy.git("config", "core.autocrlf", "true")
        deploy.git("config", "core.filemode", "false")
        for path, data in {
            "deploy": b"#!/bin/sh\r\nexit 0\r\n",
            "router/rd08-ui-en/live/rd08-live": BINARY,
            "router/rd08-ui-en/catalog/base.en.lmo": BINARY,
            "router/ssh-lan-only/disable-telnet": b"#!/bin/sh\r\nexit 0\r\n",
            "console/index.html": b"one\r\n",
            "other.txt": b"not part of the deployment",
        }.items():
            file = self.root / path
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_bytes(data)
        deploy.git("add", "--all")
        deploy.git("update-index", "--chmod=+x", "deploy", "router/rd08-ui-en/live/rd08-live",
                   "router/ssh-lan-only/disable-telnet")
        (self.root / "console/index.html").write_bytes(b"edited\r\n")
        (self.root / "console/untracked.txt").write_bytes(b"local only")

    def test_windows_checkout(self):
        with tarfile.open(fileobj=io.BytesIO(deploy.build_bundle())) as archive:
            files = {member.name: (member.mode, archive.extractfile(member).read()) for member in archive}
        self.assertEqual(files, {
            "deploy": (0o755, b"#!/bin/sh\nexit 0\n"),
            "rd08-ui-en/live/rd08-live": (0o755, BINARY),
            "rd08-ui-en/catalog/base.en.lmo": (0o644, BINARY),
            "ssh-lan-only/disable-telnet": (0o755, b"#!/bin/sh\nexit 0\n"),
            "rd08-ui-en/web/static/rd08-design/index.html": (0o644, b"edited\n"),
        })

    def test_missing_tracked_file_fails_before_upload(self):
        (self.root / "deploy").unlink()
        with self.assertRaises(FileNotFoundError):
            deploy.build_bundle()

    def test_transfer_preserves_bytes_and_exit_status(self):
        bundle = deploy.build_bundle()
        with patch.object(sys, "argv", ["deploy_windows.py", "192.0.2.1"]), \
                patch.object(deploy, "git", side_effect=[b"abcdef1\n", b"modified"]), \
                patch.object(deploy, "build_bundle", return_value=bundle), \
                patch.object(subprocess, "run") as run:
            run.return_value.returncode = 23
            self.assertEqual(deploy.main(), 23)
        run.assert_called_once()
        command = run.call_args.args[0]
        self.assertIn("root@192.0.2.1", command)
        self.assertIn("StrictHostKeyChecking=yes", command)
        self.assertIn('--on-router "$stage" abcdef1+local', command[-1])
        self.assertNotIn("--experimental", command[-1])
        self.assertEqual(run.call_args.kwargs["input"], bundle)

    def test_experimental_flag_reaches_router(self):
        with patch.object(sys, "argv", ["deploy_windows.py", "192.0.2.1", "--experimental"]), \
                patch.object(deploy, "git", side_effect=[b"abcdef1\n", b""]), \
                patch.object(deploy, "build_bundle", return_value=b"bundle"), \
                patch.object(subprocess, "run") as run:
            run.return_value.returncode = 0
            self.assertEqual(deploy.main(), 0)
        self.assertTrue(run.call_args.args[0][-1].endswith('--on-router "$stage" abcdef1 --experimental'))


if __name__ == "__main__":
    unittest.main()

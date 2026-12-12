"""Run the Telnet policy in a temporary filesystem with simulated router commands."""

import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "router/ssh-lan-only/disable-telnet"
LISTENER = "  0: 00000000:0017 00000000:0000 0A\n"


class TelnetTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        for directory in ("etc/init.d", "proc/net", "var/lock", "var/run"):
            (self.root / directory).mkdir(parents=True)
        self.write("flag", "0\n")
        self.write("proc/uptime", "16.48 2.00\n")
        self.write("proc/net/tcp", "")
        self.write("proc/net/tcp6", "")
        self.write("actions", "")
        self.write("etc/init.d/telnet", """#!/bin/sh
case "$1" in
    enabled) test -f enabled ;;
    disable) echo disable >> actions; rm -f enabled ;;
    stop) echo stop >> actions; rm -f running ;;
    *) exit 2 ;;
esac
""")
        (self.root / "etc/init.d/telnet").chmod(0o755)
        script = SCRIPT.read_text()
        for directory in ("etc", "proc", "var"):
            script = script.replace(f"/{directory}/", f"./{directory}/")
        self.write("policy", script)
        self.write("test", """
flock() { :; }
sleep() { :; }
pidof() { test "$1" = telnetd && test -f running; }
nvram() {
    case "$*" in
        'get telnet_en') cat flag ;;
        'set telnet_en=0') echo set >> actions; echo 0 > flag ;;
        commit) echo commit >> actions ;;
        *) exit 2 ;;
    esac
}
. ./policy
""")

    def write(self, name, content=""):
        (self.root / name).write_text(content)

    def invoke(self, *args, success=True):
        result = subprocess.run(["sh", "test", *args], cwd=self.root, capture_output=True, text=True)
        self.assertEqual(result.returncode == 0, success, result.stderr)
        return (self.root / "actions").read_text().splitlines()

    def test_install_commits_once(self):
        for file in ("enabled", "running"):
            self.write(file)
        self.write("flag", "1\n")
        expected = ["disable", "stop", "set", "commit"]
        self.assertEqual(self.invoke("--install"), expected)
        self.assertEqual(self.invoke("--install"), expected)
        self.assertEqual(self.invoke("--check"), expected)

    def test_boot_and_cron_correct_drift_without_commits(self):
        self.write("enabled")
        self.write("flag", "1\n")
        self.assertEqual(self.invoke(), ["disable", "set"])
        self.write("running")
        self.write("flag", "1\n")
        self.write("proc/uptime", "90.14 2.00\n")
        self.assertEqual(self.invoke("--cron"), ["disable", "set", "stop", "set"])
        self.assertEqual(self.invoke("--cron"), ["disable", "set", "stop", "set"])
        self.assertEqual((self.root / "var/run/rd08-telnet-off").read_text(), "firewall 16.48\n")

    def test_check_is_read_only(self):
        for file in ("enabled", "running"):
            self.write(file)
            self.assertEqual(self.invoke("--check", success=False), [])
            (self.root / file).unlink()
        self.write("flag", "1\n")
        self.assertEqual(self.invoke("--check", success=False), [])
        self.assertFalse((self.root / "var/run/rd08-telnet-off").exists())

    def test_unexpected_flag_is_never_written(self):
        self.write("flag", "unknown\n")
        self.assertEqual(self.invoke("--install", success=False), [])

    def test_listener_after_stop_fails_in_both_families(self):
        for table in ("proc/net/tcp", "proc/net/tcp6"):
            self.write(table, LISTENER)
            self.invoke("--check", success=False)
            self.invoke("--cron", success=False)
            self.write(table, "")
        self.assertFalse((self.root / "var/run/rd08-telnet-off").exists())

    def test_established_connection_and_unrelated_port_are_ignored(self):
        (self.root / "proc/net/tcp6").unlink()
        self.write("proc/net/tcp", LISTENER.replace("0017", "0016") + LISTENER.replace("0A", "01"))
        self.assertEqual(self.invoke("--check"), [])


if __name__ == "__main__":
    unittest.main()

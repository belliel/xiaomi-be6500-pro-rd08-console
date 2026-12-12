# Existing SSH access

[Install the console](../README.md#install) from a trusted network on a router you own. Deployment requires an existing root account reachable over SSH. The browser demo works without it.

## Confirm the target

Find the LAN address in your network settings. In access point or repeater mode, look in the main router’s list of connected devices. The address can change after a reboot.

Check the router’s host key against a trusted record before entering a password. Use the SSH account password when the terminal prompts you. The web admin password belongs in the browser.

On your computer, substitute the actual address and run

```sh
ssh root@192.168.31.1 'id -u && uname -a'
```

In a root shell on the router, read the hardware and firmware identifiers.

```sh
uci -q -c /usr/share/xiaoqiang get xiaoqiang_version.version.HARDWARE
uci -q -c /usr/share/xiaoqiang get xiaoqiang_version.version.ROM
```

Continue only if the UID is `0` and the identifiers are `RD08` and `1.1.26`. Return to your computer and run [deploy.ps1](../README.md#windows-powershell) on Windows or [deploy](../README.md#macos-and-linux) on macOS and Linux. The installer checks the same values before it writes the release.

## Windows (PowerShell)

Use the same Windows account and OpenSSH client for the first connection and for deployment. Windows OpenSSH stores its client configuration in `$HOME\.ssh\config` and verified host keys in `$HOME\.ssh\known_hosts`. Run these checks from the Git clone.

```powershell
Get-Command git, ssh
py -3 --version
py -3 -m pip --version
git rev-parse --show-toplevel
```

| Symptom | What to check |
| --- | --- |
| `ssh` is missing | Install **OpenSSH Client** under **Settings → Optional features** in Windows, then reopen PowerShell. |
| `py` is missing | Try `python --version` and `python -m pip --version`. The launcher also accepts `python` or `python3` on PATH. |
| Git cannot find a repository | Use [git clone](../README.md#windows-powershell) and open the directory that contains `deploy.ps1`. |
| PowerShell blocks the script | Check `Get-ExecutionPolicy -List`. If local scripts are allowed, review the checkout and use the session-only command below. Follow any policy set by your organization. |
| Host key verification failed | Run the [initial SSH check](#confirm-the-target) from this account and verify the fingerprint. If the key changed, confirm the router’s identity independently before updating the saved entry. |

If the local execution policy is the only issue and you trust this checkout, this command runs a single Windows PowerShell process with `RemoteSigned`. It leaves the user and machine settings unchanged.

```powershell
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\deploy.ps1 192.168.31.1
```

## Connection problems

| Symptom | What to check |
| --- | --- |
| Connection refused after boot | Wait for the LAN to come up and check the address again. After installation, the scheduled SSH job can take another minute to run. |
| Host key changed | Stop and verify the device and fingerprint independently. A reassigned LAN address may belong to a different device. |
| OpenSSH reports no matching host key type | This build of Dropbear can offer only an older RSA host key. If you have verified the key and accept the compatibility trade-off, scope the OpenSSH exception below to that router alone. |
| Permission denied | Confirm the account and credentials with the router administrator. The installer requires an existing, working connection. |
| Pending configuration changes | Review and finish the edits in LuCI, firewall or Dropbear settings before running the installer again. |

For a verified router with that specific OpenSSH compatibility error, a per-host entry in `~/.ssh/config` looks like this. Replace the example address with the one passed to `deploy`.

```sshconfig
Host 192.168.31.1
    HostKeyAlgorithms +ssh-rsa
```

## After installation

The installer sets Dropbear’s interface to `lan` and adds a firewall rule for TCP port 22 on IPv4 and IPv6. The rule permits traffic from the LAN bridge and loopback to continue through the firewall and drops traffic from other interfaces. The scheduled job checks the rule and service after boot.

Keep the current shell open until a second [SSH check](../README.md#checking-ssh-after-a-reboot) succeeds. Restoring the stock web panel leaves this SSH configuration in place. Keep credentials, backups and private keys out of the repository and issue reports.

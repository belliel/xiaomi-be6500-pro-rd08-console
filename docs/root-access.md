# Installation help

[Install the console](../README.md#install) · [Windows help](#windows-powershell) · [SSH errors](#connection-problems) · [Check Telnet](#after-installation)

Already installed? For demo data, a missing panel or an Ethernet disconnect, see [router troubleshooting](firmware-notes.md).

## Check your tools

| Computer | What you need to deploy |
| --- | --- |
| Windows | PowerShell 5.1 or 7, [Git for Windows](https://git-scm.com/download/win), [OpenSSH Client](https://learn.microsoft.com/windows-server/administration/openssh/openssh_install_firstuse) and [Python 3.11+](https://www.python.org/downloads/windows/) |
| macOS or Linux | Git, OpenSSH, `sh` and `tar` |

Both installers include the Rust binary and English catalog. Windows uses the Python standard library.

<details>
<summary>Check Python and pip</summary>

| PowerShell | macOS or Linux |
| --- | --- |
| `py -3 --version` | `python3 --version` |
| `py -3 -m pip --version` | `python3 -m pip --version` |

Only the [browser tests and screenshots](development.md#run-browser-tests) need the packages in `tests/requirements.txt`.

</details>

## Confirm the target

1. Find the router’s LAN address. For repeaters and access points, check the main router’s device list.
2. Verify the SSH fingerprint against a trusted record before accepting the host key.
3. Use the root password in the terminal and the web admin password in the browser.

<details>
<summary>Check the model and firmware from your computer</summary>

Replace the example address with your router’s LAN address.

```sh
ssh root@192.168.31.1 'uci -q -c /usr/share/xiaoqiang get xiaoqiang_version.version.HARDWARE && uci -q -c /usr/share/xiaoqiang get xiaoqiang_version.version.ROM'
```

Expect `RD08` and either `1.1.26` or `1.1.123`. For `1.1.123`, use the [experimental deploy command](../README.md#deploy). The installer rejects other models and versions.

</details>

## Windows (PowerShell)

Run the [SSH check](../README.md#check-ssh) and [deployment](../README.md#windows-powershell) with the same account and SSH client. Windows OpenSSH saves host keys in `$HOME\.ssh\known_hosts` by default.

| Problem | What to do |
| --- | --- |
| `ssh` is missing | Install **OpenSSH Client** under **Settings → Optional features**. Reopen PowerShell. |
| `py` is missing | Try `python --version`. The installer also recognizes `python` and `python3`. |
| Git cannot find a repository | Use [git clone](../README.md#preparation) and open the folder containing `deploy.ps1`. ZIP downloads lack Git’s file permissions. |
| PowerShell blocks the script | Check `Get-ExecutionPolicy -List`. Follow your organization’s policy. |

<details>
<summary>PowerShell blocks the script</summary>

If your organization allows local scripts and you trust this checkout, use `RemoteSigned` for one process. Your saved settings stay unchanged.

```powershell
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\deploy.ps1 192.168.31.1
```

</details>

## Connection problems

| Problem | What to do |
| --- | --- |
| Connection refused after reboot | Wait a minute after the LAN comes back. Check the router’s current IP address. |
| Host key verification failed | [Verify the router](#confirm-the-target). If the key changed, confirm the device’s identity independently before updating the saved entry. |
| Permission denied | Confirm the root account and password with the router administrator. |
| Pending configuration changes | Finish or discard the pending settings in LuCI, the firewall or Dropbear before deploying. |

### No matching host key type

Some units offer only an older RSA host key. For this error only, verify the fingerprint independently before allowing the older key type. Scope the exception to the router’s address in `~/.ssh/config` (`$HOME\.ssh\config` on Windows).

```sshconfig
Host 192.168.31.1
    HostKeyAlgorithms +ssh-rsa
```

## After installation

After a reboot, [check SSH](../README.md#checking-ssh-after-a-reboot). To check Telnet without changing settings, run

```sh
ssh root@192.168.31.1 '/data/ssh-lan-only/disable-telnet --check'
```

Look for **Telnet is disabled.** The check covers startup, `telnet_en`, the process and TCP port 23 on IPv4 and IPv6. [How it works](architecture.md#telnet)

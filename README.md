# RD08 Console

An English web interface for the **Xiaomi BE6500 Pro (RD08)** running **MiWiFi 1.1.26**. See which devices are using your connection, check whether latency rises under load, and change router settings from a phone or desktop. The console runs on the router alongside the stock firmware.

[Try the demo](#try-the-demo) · [Install](#install) · [Windows](#windows-powershell) · [User guide](docs/console.md) · [Build and test](docs/development.md)

![Network overview with Wi-Fi bands, connection status, traffic and devices](docs/images/overview.webp)

| Traffic monitor | Health check |
| --- | --- |
| [![Bandwidth and latency charts](docs/images/monitor.webp)](docs/images/monitor.webp) | [![Health check findings and suggested changes](docs/images/health.webp)](docs/images/health.webp) |

## Try the demo

Open [console/index.html](console/index.html) **from a local copy** in a recent browser. No router, server, build or credentials are required. Use the menu beside **Live demo data** to switch between seven networks. Try a repeater with a weak signal, then open Monitor to see how its connection changes.

- [Sign in](console/login.html) accepts a made-up password. Use `wrong` or `offline` to see the error states.
- [Setup](console/setup.html) walks through the three operating modes. Applying changes in the local demo leaves your network alone.
- [The console guide](docs/console.md) includes a [phone view](docs/images/phone.webp), Wi-Fi settings and the setup wizard.

## What works

| Area | Features |
| --- | --- |
| Overview | Follow the path from Wi-Fi or Ethernet to the internet, check connected devices and see the last hour of traffic. |
| Monitor | Compare live traffic with the last 24 hours, track latency and packet loss, and see per-device usage over 7, 30 or 90 days in router mode. |
| Settings | Manage Wi-Fi, internet, LAN, mesh, ports, devices, QoS, VPN, forwarding, security and system settings. Run a health check or customize the status light. |
| Setup | Configure a main router, wired access point or wireless repeater. **Start over** resets network settings and keeps the console installed. |

Tested on one RD08 in router and repeater modes. Access point mode has browser tests only. Of 43 settings cards, 40 have router integrations. **Mesh backhaul**, **Port triggering** and **New devices** are demo-only. Some settings also depend on the operating mode.

## Install

> [!WARNING]
> This independent project supports only the RD08 on MiWiFi 1.1.26. The similarly named BE6500 (RN02) is a different device. Back up your settings first. A factory reset removes the console, and a firmware update can remove both the console and SSH access. The stock admin panel uses HTTP. Manage the router only from a trusted LAN.

### Preparation

Install **Python 3** and **pip** on your computer for the project’s Python tools. On Windows, use [PowerShell](#windows-powershell) and the Python launcher.

```powershell
py -3 --version
py -3 -m pip --version
```

On macOS or Linux, check both with

```sh
python3 --version
python3 -m pip --version
```

For browser tests and screenshots, use Python 3.11 or newer and follow the [test dependency setup](docs/development.md#run-browser-tests).

- **Web admin password**

  Complete the initial router setup and set a password for the web admin panel.

  **IMPORTANT:** Disable automatic firmware updates (OTA) during setup.

- **Already have root SSH?** Skip the [SSH setup utility](tools/ssh-access/).
- **No root SSH yet?** The router administrator must configure root [SSH access](tools/ssh-access/) first. `./deploy` does not run the SSH setup utility.

  ```sh
  cd tools/ssh-access/
  python3 get-ssh.py --ip "192.168.31.1" --web-panel-password "web-panel-password" --root-password "root-password"
  cd ../..
  ```

In both cases, [check the connection and firmware version](docs/root-access.md) before deploying. Both installers use an existing SSH connection.

### Deploy

Start with **working root SSH** on a router you own. Review [what changes on the router](docs/architecture.md#deployment). The installer restricts SSH to the LAN, disables Telnet after confirming SSH is running and [keeps Telnet off across reboots](docs/architecture.md#telnet). It also schedules background tasks and disables Energy-Efficient Ethernet. A link using EEE can drop briefly during [renegotiation](docs/firmware-notes.md#energy-efficient-ethernet).

Both installers include the Rust binary and English catalog. Use the router’s actual LAN address in place of `192.168.31.1`.

#### Windows (PowerShell)

Use Windows PowerShell 5.1 or PowerShell 7 with [Git for Windows](https://git-scm.com/download/win), [Python 3.11 or newer](https://www.python.org/downloads/windows/) and the [OpenSSH Client](https://learn.microsoft.com/windows-server/administration/openssh/openssh_install_firstuse). The installer uses the Python standard library. You can run it without WSL, Bash, Node.js or a Rust toolchain.

Open a new PowerShell window. If you already have a Git clone, open its root directory and skip the clone step. The installer reads file permissions from Git, so a ZIP download will not work.

```powershell
git clone https://github.com/belliel/xiaomi-be6500-pro-rd08-console.git
Set-Location .\xiaomi-be6500-pro-rd08-console
```

First [verify the router’s host key](docs/root-access.md#confirm-the-target) with the same Windows account. The installer requires a known host key. Check the account, model and firmware in one command.

```powershell
ssh root@192.168.31.1 'id -u && uci -q -c /usr/share/xiaoqiang get xiaoqiang_version.version.HARDWARE && uci -q -c /usr/share/xiaoqiang get xiaoqiang_version.version.ROM'
```

If the three lines read `0`, `RD08` and `1.1.26`, run

```powershell
.\deploy.ps1 192.168.31.1
```

If PowerShell blocks the script, see [Windows troubleshooting](docs/root-access.md#windows-powershell).

#### macOS and Linux

Use a Git checkout with `sh`, `tar` and OpenSSH. When available, `npx` runs esbuild to shrink the web files. From the repository root, run

```sh
./deploy 192.168.31.1
```

#### After deployment

Wait for `Deployed`, then open the router’s LAN address in a browser and sign in with the **web admin password**. Look for **Live from this router** and check the firmware version in System. If the badge says **Live demo data**, follow the [troubleshooting guide](docs/firmware-notes.md#the-console-shows-demo-data).

To update, run the same command from the new checkout. Files inside the installed `v1/` directory that are absent from the new release are removed. Keep personal files elsewhere.

### Checking SSH after a reboot

Allow the router to finish booting and confirm its current LAN address. Both checks below work in PowerShell, macOS Terminal and Linux shells. From your computer, check the existing connection with

```sh
ssh root@192.168.31.1 'id -u && uname -a'
```

Expect `0` followed by the kernel information. A working web page alone tells you nothing about SSH. See [connection troubleshooting](docs/root-access.md#connection-problems) if the check fails.

After deploying the console, you can also verify Telnet without changing any settings.

```sh
ssh root@192.168.31.1 '/data/ssh-lan-only/disable-telnet --check'
```

The check requires `telnet_en=0`, disabled startup, no `telnetd` process and no listener on TCP port 23 over IPv4 or IPv6.

## Restore the stock panel

Run the following command **on the router** in an existing root session.

```sh
/data/rd08-ui-en/v1/restore
```

Wait for `Stock UI restored.`, then reload the browser. This removes the console mounts, web routes and console jobs, stops the listener and restores the original status light configuration. The installed files, saved usage data and LAN-only SSH configuration remain. Restoring the panel leaves Telnet disabled. [Compare restore, Start over and factory reset](docs/architecture.md#recovery).

## Documentation

| Guide | What you’ll find |
| --- | --- |
| [Console](docs/console.md) | Pages, modes, settings and demo scenarios |
| [Root access](docs/root-access.md) | Existing SSH access, compatibility checks and connection problems |
| [Architecture](docs/architecture.md) | Deployment, storage, startup and recovery |
| [rd08-live](docs/rd08-live.md) | Metrics, routes, sampling and the status light |
| [Firmware notes](docs/firmware-notes.md) | RD08-specific behavior, limitations and troubleshooting |
| [Development](docs/development.md) | Source map, browser tests, Rust build, translations and screenshots |

## License and credits

The original code, documentation and router photo are available under the [MIT License](LICENSE). See [third-party notices](THIRD_PARTY.md) for the font, icons, test fixture, vendored dependency and components of the Rust binary.

This project is independent of Xiaomi. Xiaomi, MiWiFi and their product names belong to their respective owners.

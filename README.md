# RD08 Console

An English web panel for the **Xiaomi BE6500 Pro (RD08)**. See who’s online, track latency and change Wi-Fi settings from your phone or computer.

We tested **MiWiFi 1.1.26** on a physical RD08. [Support for **MiWiFi 1.1.123**](docs/firmware-notes.md#experimental-support-for-11123) is experimental. So far, we’ve tested its web components in QEMU.

[**Live demo**](https://belliel.github.io/xiaomi-be6500-pro-rd08-console/) · [Install](#install) · [User guide](docs/console.md) · [Troubleshooting](docs/root-access.md)

![Network overview with Wi-Fi bands, traffic and connected devices](docs/images/overview.webp)

| Traffic monitor | Health check |
| --- | --- |
| [![Bandwidth and latency charts](docs/images/monitor.webp)](docs/images/monitor.webp) | [![Health check findings and suggested changes](docs/images/health.webp)](docs/images/health.webp) |

## Try the demo

[Open the demo](https://belliel.github.io/xiaomi-be6500-pro-rd08-console/) and choose one of seven networks beside **Live demo data**. Settings affect only the simulation. Use made-up passwords.

For offline use, open [console/index.html](console/index.html) from a local copy.

[Explore the demo](docs/console.md#demo-mode) · [Phone view](docs/images/phone.webp)

## Install

> [!WARNING]
> [Check your model and firmware](docs/root-access.md#confirm-the-target). The installer accepts only **RD08** running **1.1.26** or **1.1.123**. The BE6500 RN02 is a different model. **Back up your settings** and use a trusted LAN. The web panel uses HTTP.

### Preparation

1. Finish Xiaomi’s initial setup, set the **web admin password** and **turn off automatic firmware updates**. A firmware update can remove the console and SSH access.
2. Install Git and OpenSSH. The Windows installer also needs Python 3.11 or newer. [Check Python, pip and other tools](docs/root-access.md#check-your-tools)
3. If you don’t already have a Git clone, run this once.

```sh
git clone https://github.com/belliel/xiaomi-be6500-pro-rd08-console.git
```

Open PowerShell or a terminal in the `xiaomi-be6500-pro-rd08-console` folder. You’ll need **root SSH access** to your router.

<details>
<summary>SSH setup utility</summary>

- **Already have root SSH?** Skip the [SSH setup utility](tools/ssh-access/).
- **No root SSH yet?** The router administrator must configure root [SSH access](tools/ssh-access/) first. `./deploy` does not run the SSH setup utility.

  ```sh
  cd tools/ssh-access/
  python3 get-ssh.py --ip "192.168.31.1" --web-panel-password "web-panel-password" --root-password "root-password"
  cd ../..
  ```

</details>

### Check SSH

Replace `192.168.31.1` with your router’s LAN address throughout. On your first connection, [verify the host key](docs/root-access.md#confirm-the-target) before entering the SSH password.

```sh
ssh root@192.168.31.1 'id -u'
```

You should see `0`. If you don’t, [check the connection](docs/root-access.md#connection-problems) before continuing.

### Deploy

The installer keeps your current firmware, limits SSH to the LAN and disables Telnet. Ethernet may briefly disconnect. [What changes on the router](docs/architecture.md#deployment)

**On 1.1.123, include the experimental flag every time you install or update the console.** Sign-in, network settings and recovery still need testing on a physical RD08.

#### Windows (PowerShell)

| MiWiFi | PowerShell command |
| --- | --- |
| 1.1.26 | `.\deploy.ps1 192.168.31.1` |
| 1.1.123 experimental | `.\deploy.ps1 192.168.31.1 -Experimental` |

[PowerShell troubleshooting](docs/root-access.md#windows-powershell)

#### macOS and Linux

| MiWiFi | Terminal command |
| --- | --- |
| 1.1.26 | `./deploy 192.168.31.1` |
| 1.1.123 experimental | `./deploy 192.168.31.1 --experimental` |

#### After deployment

When you see `Deployed`, open [http://192.168.31.1](http://192.168.31.1) or your router’s LAN address. Sign in with the **web admin password**. The badge should say **Live from this router**. [Seeing demo data?](docs/firmware-notes.md#the-console-shows-demo-data)

On **1.1.123**, check that the device list and WAN status match your network before changing settings. [Known limits and how to report a problem](docs/firmware-notes.md#experimental-support-for-11123)

To update the console, run `git pull --ff-only` and repeat the deploy command for your firmware.

### Checking SSH after a reboot

Once the network is back, wait a minute and repeat the [SSH check](#check-ssh). You can also [verify that Telnet is off](docs/root-access.md#after-installation).

## Restore the stock panel

Run this in a root shell **on the router**.

```sh
/data/rd08-ui-en/v1/restore
```

When you see `Stock UI restored.`, reload the panel. Your network settings, usage history and LAN-only SSH stay in place. Telnet stays off. A factory reset removes the installation. [Compare recovery options](docs/architecture.md#recovery)

## Documentation

[Console guide](docs/console.md) · [Firmware notes](docs/firmware-notes.md) · [Architecture](docs/architecture.md) · [Live metrics](docs/rd08-live.md) · [Development](docs/development.md)

## License and credits

[MIT License](LICENSE) · [Third-party notices](THIRD_PARTY.md)

This project is independent of Xiaomi. Xiaomi, MiWiFi and their product names belong to their respective owners.

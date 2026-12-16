# How the console works

The console runs on the router. MiWiFi still handles sign-in and most settings. [rd08-live](rd08-live.md) measures traffic and latency. The firmware image stays intact.

[Installation steps](../README.md#install) · [What changes](#deployment) · [After a reboot](#startup) · [Recovery options](#recovery)

## Deployment

The [installer](../deploy) requires root access and an RD08 running MiWiFi 1.1.26 or 1.1.123. Version 1.1.123 requires [explicit opt-in](../README.md#deploy). Finish or discard pending changes in LuCI, the firewall and Dropbear before you deploy.

| Component | What changes |
| --- | --- |
| Files | Replaces the release under `/data/rd08-ui-en/v1/` and removes obsolete files. Keep personal files elsewhere. |
| Web panel | Mounts the English files, tests nginx and reloads it. |
| Network | Disables [Energy-Efficient Ethernet](firmware-notes.md#energy-efficient-ethernet). A link can briefly disconnect. |
| Remote access | Restricts SSH to the LAN, checks that the service is listening, then disables [Telnet](#telnet). |
| Background tasks | Installs four [scheduled jobs](#startup). The next run starts the updated listener. |

**If installation fails**, keep your terminal open and save the error. The installer keeps the two latest backups of the release, SSH scripts and crontab in `/tmp/rd08-backup-*`. They disappear on reboot. Check the backup before restarting. There’s no automatic rollback.

If the SSH check fails, cron retries every minute. Once [SSH works](../README.md#check-ssh), [deploy again](../README.md#deploy) to finish installing the Telnet policy.

<details>
<summary>How the files reach the router</summary>

Both launchers send one USTAR archive over SSH. The installer checks the copied release against MD5 hashes. This verifies the transfer but cannot authenticate the release.

- **macOS and Linux** stage the files in a temporary directory. If available, `npx` runs [tools/minify](../tools/minify) on the JavaScript, CSS and HTML.
- **Windows** uses [PowerShell](../deploy.ps1) and [Python](../tools/deploy_windows.py). Python packages tracked files with local edits, restores Git permissions and line endings, then passes the unminified archive directly to OpenSSH.

Dropbear binds to the LAN. IPv4 and IPv6 firewall rules drop incoming TCP port 22 traffic on all interfaces except the LAN bridge and loopback.

</details>

## Recovery

| Goal | Action | What stays |
| --- | --- | --- |
| Return to Xiaomi’s panel | [Restore the stock panel](../README.md#restore-the-stock-panel) | Network settings, saved data, console files, LAN-only SSH and the Telnet policy |
| Configure the router again | [Start over](#start-over-and-first-run-setup) | Console, root access and the Telnet policy |
| Erase the installation and settings | Factory reset | Stock firmware and setup wizard |

**Restore** returns LuCI to Chinese and restores the original status light. The [restore script](../router/rd08-ui-en/restore) removes the three console jobs, mounts and nginx routes, then stops the listener and clears its temporary data. Deploy again to re-enable the console.

## Start over and first-run setup

> [!WARNING]
> **Settings → System → Danger zone → Start over** clears network and web admin settings, saved device names and light rules. Back up first. The factory Wi-Fi network may be open.

After restart, join the network shown on screen. Open `192.168.31.1` and complete [setup](firmware-notes.md#setup-and-updates) in a trusted location. An access point or repeater can get a different address.

The [reset script](../router/rd08-ui-en/soft-reset) tries to recover the settings from RAM if the reset fails. It deletes that copy before the setup wizard opens.

## Startup

Allow a minute after the LAN comes back. MiWiFi rebuilds parts of `/etc/` at boot. The installer records the current firmware in `/data/rd08-ui-en/v1/firmware`. The mount script skips the panel if that file is missing or the version has changed.

Root’s crontab runs these jobs every minute.

| Job | Purpose |
| --- | --- |
| [mount-ui](../router/rd08-ui-en/mount-ui) | Restore the English panel and nginx routes on compatible firmware |
| [rd08-live record](rd08-live.md#traffic-history-and-usage) | Keep one listener running and update traffic history |
| [no-eee](../router/rd08-ui-en/no-eee) | Recheck Ethernet ports |
| SSH service check | Check LAN restrictions and SSH availability, then enforce the Telnet policy |

The first three jobs use the `rd08-ui-en` tag. The separate `rd08-ssh-lan` job survives panel restoration. [Verify SSH after a reboot](../README.md#checking-ssh-after-a-reboot)

### Telnet

MiWiFi recreates the Telnet startup link at boot. An older firewall script can also set `telnet_en=1`. On this firmware, `S19firewall` runs before `S50telnet`.

The `rd08_telnet_off` firewall hook runs [disable-telnet](../router/ssh-lan-only/disable-telnet) at startup and on reload. It removes the link, stops the service and clears the flag. Only the installer commits a flag change to NVRAM.

If firewall startup is skipped, Telnet may be available until the first successful scheduled SSH check. [Check Telnet now](root-access.md#after-installation). The first successful pass records its source and seconds since boot in `/var/run/rd08-telnet-off`.

## On the router

| Location | Contents |
| --- | --- |
| `/data/rd08-ui-en/` | Device names, usage, light settings, game server and the `v1/` release |
| `v1/web/static/rd08-design/` | [Console](../console/) served at `/static/rd08-design/` |
| `v1/views/sysauth.htm` | [Sign-in page](../router/rd08-ui-en/views/sysauth.htm), the only replaced stock template |
| `v1/catalog/base.en.lmo` | English labels and errors |
| `v1/live/` | Rust binary and nginx routes |
| `/data/ssh-lan-only/` | LAN access checks and Telnet policy |
| `/data/etc/` | MiWiFi settings |
| `/tmp/rd08-live/` | History, pending usage and latency data cleared on reboot |

## Web routes

```mermaid
flowchart LR
    browser[Browser] --> nginx[MiWiFi nginx]
    nginx -->|"/static/rd08-design/"| console[Console files]
    nginx -->|"Sign-in and settings"| luci[LuCI]
    nginx -->|"/rd08/"| cgi[rd08-live CGI]
    cgi --> listener[rd08-live listener]
    cgi -.->|"Fallback"| kernel[Linux and drivers]
    listener --> kernel
```

Read-only overlays cover `/www/static`, `/usr/lib/lua/luci/view/web` and `/usr/lib/lua/luci/i18n`. If nginx rejects a new [include](../router/rd08-ui-en/live/nginx.conf), the mount script removes it.

Before setup, `/init.html` opens the console wizard. The original wizard remains at `/xiaomi-setup.html`. After setup, `/cgi-bin/luci/web` opens sign-in. [Service routes](rd08-live.md#routes)

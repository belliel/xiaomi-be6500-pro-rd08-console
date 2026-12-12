# Architecture

The browser loads the console from the router. Most settings go through the existing LuCI API. A small Rust service supplies measurements that the stock API omits or reports incorrectly. The installation leaves the firmware image intact and uses read-only overlay mounts for the web files.

```mermaid
flowchart LR
    browser[Browser] --> nginx[Stock nginx]
    nginx -->|"/static/rd08-design/"| console[Console files]
    nginx -->|"/cgi-bin/luci/web"| signin[Sign-in template]
    nginx -->|"Settings"| luci[Stock LuCI API]
    nginx -->|"/rd08/"| cgi[rd08-live CGI]
    cgi -->|"Live sample"| listener[rd08-live listener]
    cgi -.->|"Fallback"| kernel
    listener --> kernel["Linux counters, drivers and UCI"]
```

## Deployment

Both launchers send a USTAR archive over one SSH connection and run the same [installer](../deploy) on the router. The archive places the console at `rd08-ui-en/web/static/rd08-design/`.

- On macOS and Linux, [deploy](../deploy) stages the router directories and console in a temporary directory. When `npx` is available, [tools/minify](../tools/minify) shrinks the JavaScript, CSS and HTML. The classic scripts share global names, so they stay separate.
- On Windows, [deploy.ps1](../deploy.ps1) runs a [Python helper](../tools/deploy_windows.py) that packages tracked files from the working tree, including local edits. It reads executable permissions and line endings from Git, keeps binary files intact and sends the unminified console directly to OpenSSH. PowerShell never processes the archive as text.

The router half performs these steps.

1. Check for UID 0, RD08 hardware, firmware 1.1.26 and no pending LuCI, firewall or Dropbear settings.
2. Copy the previous release, SSH support directory and crontab, when present, to `/tmp/rd08-backup-*`. Keep the two newest directories. These are temporary copies in RAM and disappear on reboot.
3. Replace files individually, prune stale files in `v1/` and verify the release against the staged files with MD5. This checks the copy. It does not authenticate the release.
4. Update the scheduled jobs, LAN-only SSH rule and Dropbear interface. See [root access](root-access.md#after-installation).
5. Remount the web files, test the nginx configuration and reload nginx. Run the [Ethernet workaround](firmware-notes.md#energy-efficient-ethernet), stop the old listener and check SSH. Cron starts the updated listener on its next run.
6. Once SSH is confirmed, disable Telnet startup, stop any running service and verify that TCP port 23 is closed. Register the [Telnet policy](#telnet) for future boots and firewall reloads.

If the SSH check fails, deployment stops before installing the firewall hook. Cron retries SSH every minute and enforces the Telnet policy once SSH is available. Repeat the [deployment command for your platform](../README.md#deploy) to finish installation.

If a step fails, keep the current terminal open and save the error message. The installer does not roll back the entire operation automatically. Inspect any backup it names before rebooting. A previous working checkout can be deployed again.

## On the router

| Location | Contents |
| --- | --- |
| `/data/rd08-ui-en/v1/` | Replaceable release from [router/rd08-ui-en/](../router/rd08-ui-en/) and [console/](../console/) |
| `v1/web/static/rd08-design/` | Browser files served at `/static/rd08-design/` |
| `v1/views/sysauth.htm` | English sign-in template |
| `v1/catalog/base.en.lmo` | Compiled LuCI labels and error messages |
| `v1/live/` | Rust binary and nginx routes |
| `/data/rd08-ui-en/` | Saved device names, usage, light rules, selected game server and stock light configuration |
| `/data/ssh-lan-only/` | LAN access policy, SSH service checks and Telnet shutdown |
| `/tmp/rd08-live/` | Volatile traffic history, pending usage, latency and reachability state |

The firmware also keeps its own configuration under `/data/etc/`. It rebuilds parts of `/etc/` at boot. A reboot clears temporary copies and mounts. The scheduled jobs survive and recreate the running configuration.

## Startup

Root’s crontab runs four tasks every minute. Three carry the `rd08-ui-en` tag and one carries the separate `rd08-ssh-lan` tag.

| Task | Purpose |
| --- | --- |
| [mount-ui](../router/rd08-ui-en/mount-ui) | Check compatibility, set English in LuCI, mount missing overlays and load the nginx routes |
| [rd08-live record](rd08-live.md#traffic-history-and-usage) | Sample traffic, update usage and ensure a single listener is running |
| [no-eee](../router/rd08-ui-en/no-eee) | Check the Ethernet ports after initialization |
| SSH service check | Check LAN restrictions and SSH availability, then enforce the Telnet policy |

The three overlays place the catalog above `/usr/lib/lua/luci/i18n`, the static files above `/www/static` and the template above `/usr/lib/lua/luci/view/web`. Only [sysauth.htm](../router/rd08-ui-en/views/sysauth.htm) overrides a stock template. Other pages come from the firmware. If the nginx test rejects a newly added include, the mount script removes that include.

### Telnet

MiWiFi rebuilds `/etc/rc.d` at boot, including the `S50telnet` startup link. An existing firewall script on some routers also sets `telnet_en=1`. Changing the saved flag alone cannot prevent either action.

On RD08 firmware 1.1.26, `S19firewall` runs before `S50telnet`. The installer appends a firewall include named `rd08_telnet_off`. It runs [disable-telnet](../router/ssh-lan-only/disable-telnet) after the existing scripts at firewall startup and on reload. The script removes the startup link, stops Telnet if needed and clears the runtime flag. Only the installer commits a change from `1` to `0` to NVRAM.

If the firmware skips firewall startup, the scheduled SSH job provides a fallback. Telnet may be available until the first successful SSH check in that case. The first successful pass records its source and seconds since boot in `/var/run/rd08-telnet-off`. Use the [read-only check](../README.md#checking-ssh-after-a-reboot) to verify the current state.

## Web routes

[nginx.conf](../router/rd08-ui-en/live/nginx.conf) sends the [seven service routes](rd08-live.md#routes) to the stock CGI bridge. The live path can use the listener’s cached configuration. A request can still collect a sample if the listener is busy or restarting.

For an unconfigured router, `/init.html` redirects to the console wizard. The stock wizard remains at `/xiaomi-setup.html`. Once setup finishes, the sign-in template opens the console or the requested stock panel. The firmware remains responsible for sign-in and the router session.

## Recovery

| Action | Network and admin settings | Console and SSH |
| --- | --- | --- |
| [Restore the stock panel](../README.md#restore-the-stock-panel) | Network settings stay in place. LuCI returns to Chinese. | Disables the console and restores the stock status light. Files and SSH configuration remain. |
| **Start over** | Returns to first-run setup and clears Wi-Fi and web admin settings. | Retains the console and root access. Removes saved device names and light rules. |
| **Factory reset** | Erases settings and returns to stock setup. | Removes the installation and its access configuration. |

The [restore script](../router/rd08-ui-en/restore) writes a disabled marker, removes the three console jobs, unmounts the overlays, removes the nginx include, stops the listener and clears its temporary state. The separate SSH job and Telnet policy remain in place through both panel restoration and **Start over**. Deploying again removes the marker.

## Start over and first-run setup

**Start over** is a destructive operation in **Settings → System → Danger zone**. Keep an independent backup of settings you need. The router can restart with an open factory Wi-Fi network. Complete setup promptly in a trusted location.

After confirmation, the console asks the service to run [soft-reset](../router/rd08-ui-en/soft-reset). The script archives the current configuration in RAM, restores the firmware defaults and keeps the files needed for the console and root access. It attempts to restore the saved settings on failure and removes its temporary copy on exit. This is a recovery measure during the operation, never a permanent backup.

On success the router restarts. Look for the factory network names shown by the console. The usual first-run address is `192.168.31.1`. See [setup and updates](firmware-notes.md#setup-and-updates) for the differences between router, access point and repeater setup.

# Console guide

Open the router’s LAN address and sign in with the **web admin password**. Check the badge before making changes. **Live from this router** means you’re connected. **Live demo data** means changes are simulated. [Help with demo data](firmware-notes.md#the-console-shows-demo-data)

| Task | Go to |
| --- | --- |
| See who’s online | [Overview](#overview) |
| Find out why a connection feels slow | [Monitor → Latency](#monitor) |
| Change the Wi-Fi name or password | [Settings → Wi-Fi](#settings) |
| Check the router or restart it | [Settings → System](#system) |
| Try a change safely | [Demo mode](#demo-mode) |

## Sign in and set up

| Sign in | First-run setup |
| --- | --- |
| [![Sign-in screen](images/sign-in.webp)](images/sign-in.webp) | [![Setup wizard](images/setup.webp)](images/setup.webp) |

On a new router, choose a [mode](#router-modes), time zone, internet connection, Wi-Fi credentials and admin password. Reconnect if the network changes. On a shared computer, sign out when done.

## Overview

| Desktop | Phone |
| --- | --- |
| [<img src="images/overview.webp" width="720" alt="Connection path, devices and traffic on desktop">](images/overview.webp) | [<img src="images/phone.webp" width="231" alt="Overview on a phone">](images/phone.webp) |

Follow the connection path to find a broken link. Filter devices by connection type or check the last hour of traffic. Device icons are guesses based on names. Check the network details to identify a device.

## Monitor

[![Bandwidth, latency and device usage](images/monitor.webp)](images/monitor.webp)

| Panel | How to read it |
| --- | --- |
| Bandwidth | **Live** covers two minutes. Choose **1h**, **6h** or **24h** for history. Hover over the chart or focus it and use the arrow keys. |
| Latency | Compare the gateway, 1.1.1.1 and an optional game server. [Under load](rd08-live.md#latency) needs both busy and quiet periods. |
| Game server | Enter an address or use **Detect** while playing in router mode. [How detection works](rd08-live.md#game-servers) |
| Top devices | See current activity. In router mode, check the first day counted for 7, 30 and 90-day totals. |
| System and Ethernet ports | Check CPU, memory, temperature, storage and all four Ethernet links. |

## Settings

To change your Wi-Fi name or password, open **Settings → Wi-Fi**, edit **Network name** or **Password** and select **Save changes**. Reconnect your devices with the new details.

| Wi-Fi | Health check |
| --- | --- |
| [![Wi-Fi settings and radio controls](images/settings.webp)](images/settings.webp) | [![Health report and suggested fixes](images/health.webp)](images/health.webp) |

### System

Open **Settings → System**.

| Task | Where to click |
| --- | --- |
| Find a problem | **Health check → Check now**. Select a finding to jump to the relevant setting. |
| Check internet access | **Diagnostics → Run check** |
| Save settings | **Backup and logs → Download**. The backup excludes the admin password. |
| Restore settings | **Backup and logs → Choose file**. This replaces settings and restarts the router. |
| Check for firmware updates | **Firmware → Check for updates**. [Check compatibility before updating](firmware-notes.md#setup-and-updates). |
| Restart now | **Time and restarts → Restart**. After you confirm, wait about two minutes, reconnect and sign in again. |
| Change the status light | **Lights**. See [rule priority](rd08-live.md#status-light). |

**Send** in **Backup and logs** uploads diagnostic logs to Xiaomi. **Start over** clears network and admin settings. [Compare recovery options](architecture.md#recovery) before using it.

**Backhaul**, **Port triggering** and **New devices** work only in the demo. The other 40 settings cards connect to the router.

<details>
<summary>All other settings by section</summary>

| Section | What you can change |
| --- | --- |
| Wi-Fi | Names, security, guest access, channels, signal strength, band steering, MLO, TWT, compatibility and NFC |
| Mesh | Add, remove and inspect nodes |
| Internet | Connection type, DNS, MTU, MAC address, IPv6, dynamic DNS, dual WAN, IPTV and operating mode |
| Local network | Router address, DHCP range and reservations |
| Ethernet ports | WAN port, aggregation of ports 3 and 4 and gaming port |
| Devices | Names, internet access, bands, limits, schedules and blocked sites |
| QoS | Line speed and priorities |
| VPN | L2TP, PPTP and routing by device or site |
| Port forwarding | Ports, ranges, UPnP and DMZ |
| Security | Admin password, firewall and Wi-Fi join rules |

Separate Wi-Fi names disable MLO. Guest Wi-Fi needs 2.4 GHz. Mesh can restrict radar channels. Dual WAN conflicts with QoS and VPN.

</details>

## Router modes

| Mode | What to expect |
| --- | --- |
| Main router | Controls DHCP, forwarding, traffic policy and per-device usage history. |
| Wired access point | Check the Ethernet uplink in Internet. Change this device’s address in Local network. |
| Wireless repeater | The uplink band follows the parent network’s channel. Use **Change network** to switch networks. |

Access points and repeaters hide controls managed by the main router. A device may appear unnamed until it reconnects.

We tested router and repeater modes on one RD08. Access point testing used the browser demo.

## Live mode

The router serves the console at `/static/rd08-design/`. The tab refreshes live data every two seconds while visible, reloads history on return and checks in with MiWiFi every ten minutes. Some stock pages still use Chinese. [Firmware notes](firmware-notes.md)

## Demo mode

Open the local [console](../console/index.html), [sign-in page](../console/login.html) or [setup wizard](../console/setup.html). Use a made-up password to sign in. Try `wrong` or `offline` to see error messages. Switch networks beside **Live demo data**.

To reproduce a scenario, open `index.html?demo=repeater-weak#overview`. Available values are `router`, `ap`, `ap-unplugged`, `repeater`, `repeater-weak`, `repeater-lost` and `repeater-offline`.

## Source files

See the [interface file map](development.md#edit-the-interface) and [browser tests](development.md#run-browser-tests).

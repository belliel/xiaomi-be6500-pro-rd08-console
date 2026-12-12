# Console guide

Use the badge at the top of the page to check which network you are looking at. **Live from this router** means the console is connected to the router. **Live demo data** means the numbers and settings are simulated. [Try the demo](../README.md#try-the-demo) before changing a real network.

## Sign in and set up

| Sign in | First-run setup |
| --- | --- |
| [![Sign-in screen](images/sign-in.webp)](images/sign-in.webp) | [![Setup wizard](images/setup.webp)](images/setup.webp) |

Sign in with the router’s web admin password. The browser keeps the session for the tab. Sign out when finished, especially on a shared computer. If the router has no configuration, the wizard opens first.

The wizard covers the time zone, operating mode, internet connection, Wi-Fi name and password, and admin password. Review the choices before applying them. Changing Wi-Fi can disconnect the device you are using. Rejoin the selected network before continuing. Read [Start over and first-run setup](architecture.md#start-over-and-first-run-setup) before resetting a working router.

## Overview

Start with the connection path. A main router shows the provider link, an access point shows the cable to the main router, and a repeater shows the network it extends, signal strength, channel and link rate. A broken hop helps narrow down where the connection stopped.

Check the device count on each band, filter the list by connection type or inspect the one-hour traffic chart. A device icon is a guess based on its name. For identification, compare the device’s network details. See [Overview on a phone](images/phone.webp).

## Monitor

[![Monitor with bandwidth, latency and device usage](images/monitor.webp)](images/monitor.webp)

- **Bandwidth** shows the last two minutes or a window of 1, 6 or 24 hours. Point at a graph or focus it and use the arrow keys to inspect a sample.
- **Latency** compares the gateway, Cloudflare’s 1.1.1.1 and an optional game server. The grade estimates how much latency rises while the link is busy. It needs actual traffic before it can show a result.
- **Game server** lets you select an address or detect candidates while playing in router mode. The router stores the current target. The last eight selections stay in the browser until forgotten or cleared.
- **Top devices** shows current activity and, in router mode, totals over 7, 30 and 90 days. Check the first day counted when reading a long window on a new installation.
- **System and ports** shows CPU, memory, temperature, storage and the four Ethernet links.

Monitor uses a dark theme. The other screens follow the system theme. See [how measurements work](rd08-live.md) for sampling intervals and data retention.

## Settings

[![Wi-Fi settings with network and radio controls](images/settings.webp)](images/settings.webp)

Each section has a direct link such as `#settings/lan`. Availability depends on firmware and operating mode. Of the 43 cards, 40 have integrations with the router. **Backhaul**, **Port triggering** and **New devices** are available only in the demo. The firmware does not record when a device first joined.

| Section | Controls |
| --- | --- |
| Wi-Fi | Names, security, guest access, channels, channel survey, signal strength, band steering, MLO, TWT, compatibility and NFC |
| Mesh | Discover, add or remove nodes and check their links |
| Internet | Automatic, PPPoE and static connections, DNS, MTU, MAC address, IPv6, dynamic DNS, dual WAN, IPTV and operating mode |
| Local network | Router address, DHCP range and reservations |
| Ethernet ports | WAN port, aggregation of ports 3 and 4 and the gaming port |
| Devices | Names, internet access, band preferences, speed limits, schedules and blocked sites |
| QoS | Line speed, priorities and speed tests |
| VPN | L2TP, PPTP and selective routing by device or site |
| Port forwarding | Single ports, ranges, UPnP and DMZ |
| Security | Admin password, firewall options and Wi-Fi join rules |
| System | Health check, firmware, diagnostics, backup, restore, log upload, time zone, restarts, status light and reset options |

Some settings affect each other. Separate Wi-Fi names disable MLO, guest Wi-Fi needs 2.4 GHz, and a mesh node restricts radar channels. Dual WAN conflicts with QoS and VPN. Check the confirmation dialog for changes that could drop your connection.

In **System**, choose **Check now** for a [health report](images/health.webp). Follow a finding to its related setting. Uploading diagnostics sends logs to Xiaomi. Read [firmware notes](firmware-notes.md) before changing firmware or automatic updates.

## Router modes

| Mode | What changes |
| --- | --- |
| Main router | Manages the internet connection, addressing, traffic policy, forwarding and per-device usage. |
| Wired access point | Uses the main router for routing and policy. Internet shows the wired uplink. Local network controls this device’s address. |
| Wireless repeater | Uses Wi-Fi for the uplink. The uplink band stays on and follows the parent network’s channel. Use **Change network** to extend another network. |

In access point and repeater modes, the main router controls DHCP, port forwarding and traffic policy. The console hides settings that belong there. In repeater mode, device names may appear only after devices reconnect. Per-device usage history is unavailable.

## Live mode

The router serves the console at `/static/rd08-design/`. Opening the router’s address starts the normal sign-in flow. The stock pages reachable through `?panel=` use Xiaomi’s own templates, so some text remains Chinese.

The console requests a live sample every two seconds while the tab is visible. It refreshes history when you return to the tab. A separate call to the stock API runs every ten minutes to keep the session active. If the connection drops, see [troubleshooting](firmware-notes.md#the-console-shows-demo-data).

## Demo mode

Use the menu beside the demo badge or add a query before the page fragment, for example `index.html?demo=repeater-weak#overview`. The available scenarios are `router`, `ap`, `ap-unplugged`, `repeater`, `repeater-weak`, `repeater-lost` and `repeater-offline`.

Graphs and devices change over time. Try switching to an unplugged access point or saving a Wi-Fi change. The demo simulates the confirmation and the result. Browser automation disables the automatic device arrivals and departures to keep checks repeatable.

## Source files

The console uses plain HTML, CSS and JavaScript. [Development](development.md) explains how to test changes.

| Files under [console/](../console/) | Responsibility |
| --- | --- |
| `login.html`, `login.js` | Local sign-in page and shared sign-in behavior. LuCI renders the [live template](../router/rd08-ui-en/views/sysauth.htm). |
| `setup.html`, `setup.js` | First-run wizard and mode changes |
| `index.html`, `console.js` | Overview, Monitor, scenarios and navigation |
| `settings.js` | Forms, validation and demo state |
| `router.js`, `live-*.js`, `zones.js` | Router integrations and time zones |
| `core.js`, `design.css` | Shared controls, API client, icons and visual styles |

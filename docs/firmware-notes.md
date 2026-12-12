# MiWiFi 1.1.26 on the RD08

These checks apply to the Chinese-market Xiaomi BE6500 Pro (RD08). Results come from one router.

| What you see | Check first |
| --- | --- |
| **Live demo data** or the stock sign-in screen | [Router address and startup](#the-console-shows-demo-data) |
| **Reconnecting to the router** | Rejoin Wi-Fi after a change, then open the current LAN address. |
| Ethernet drops during installation | [Ethernet negotiation](#energy-efficient-ethernet) |
| Missing clients or unusual readings | [Device counters](#wi-fi-clients-come-from-qualcomm-vendor-commands) and [stock readings](#the-stock-status-api-is-wrong) |
| SSH or installation errors | [Installation help](root-access.md) |

## The console shows demo data

1. Open the router’s LAN address and sign in. Local files and URLs with `?demo=` show sample data.
2. After a reboot, give the console a minute once the network returns, then refresh. For a repeater or access point, check its address on the main router.
3. Look for **Live from this router**. If the stock page persists, check the last installer message and [verify the model and firmware](root-access.md#confirm-the-target).

## Setup and updates

- The wizard disables automatic updates. Review this in **Settings → System**. Older firmware may lack security fixes. Check compatibility before updating.
- Main-router setup applies the time zone and MAC selection after initial configuration. Check the time zone after switching modes.
- Xiaomi’s original wizard remains at `/xiaomi-setup.html`. Stock pages can still show Chinese.

## Energy-Efficient Ethernet

The installer disables Energy-Efficient Ethernet (EEE) on all mapped ports. If both ends advertised EEE, the link renegotiates. Our WAN connection took about 20 seconds to return.

On the test unit, a 100 Mbps link dropped at intervals ranging from seconds to four minutes, with no CRC errors. With EEE off it stayed up for the 12-minute observation.

Cron runs [no-eee](../router/rd08-ui-en/no-eee) every minute because boot resets the switch. [Restoring the stock panel](../README.md#restore-the-stock-panel) removes the job. The change can last until reboot.

## The stock status API is wrong

On the test unit, MiWiFi reported zero CPU load and temperature, 256 MB of RAM and incomplete repeater data. Linux showed about 860 MB of usable memory. The firmware also advertised USB support even though the RD08 has no USB port.

The console uses [Linux and driver counters](rd08-live.md#live-answers). Graph gaps can follow a reboot, interface change or counter reset.

## Wi-Fi clients come from Qualcomm vendor commands

The standard station list was empty on this driver. The service uses Qualcomm’s nl80211 interface with `apstats` as a fallback. A wired device can inherit a port’s counters only when it’s the sole device on that port. Per-device usage history requires main router mode.

## Before sharing a report

Include firmware, mode, browser version, badge text and steps to reproduce. Prefer [demo screenshots](../README.md#try-the-demo). Remove names, IP and MAC addresses, session data and account details. Keep backups and diagnostic archives private.

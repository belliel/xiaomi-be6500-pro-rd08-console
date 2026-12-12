# MiWiFi 1.1.26 on the RD08

These notes describe one Chinese-market Xiaomi BE6500 Pro. The hardware identifier is `RD08`. Results from other BE6500 models or newer firmware need independent verification.

## The console shows demo data

Open the router’s LAN address and sign in through the web panel. A local file or a URL with `?demo=` deliberately loads sample data. The live console uses the router’s HTTP origin. On initial load it requests live data, and the sample view can appear while the service is unreachable. The badge is the best way to tell which data you are seeing.

After a reboot, allow a minute for the scheduled jobs once the network is up. Confirm that you’re still on the same router, especially in repeater or access point mode. If the stock sign-in page persists, check the [hardware and firmware](root-access.md#confirm-the-target) and the installer’s last message. A firmware change can prevent the console from mounting.

**Reconnecting to the router** means the console had a live connection and lost it. After changing Wi-Fi or the LAN address, reconnect to the new network and open the new address. A temporary break during an Ethernet link change can also be expected.

## Energy-Efficient Ethernet

On the test router, a 100 Mbit/s WAN link dropped every few seconds to four minutes. The switch reported that both ends advertised Energy-Efficient Ethernet (EEE). There were no CRC errors. With EEE disabled the link stayed up throughout a 12-minute observation. This is a workaround for the observed link behavior. Other switches may behave differently.

The [no-eee script](../router/rd08-ui-en/no-eee) clears EEE advertisement on **all mapped Ethernet ports**. It requests renegotiation when the port previously advertised EEE and the peer advertised it too. The provider link in the test took about 20 seconds to recover.

Deployment runs this once, and cron checks every minute because the switch resets the advertisement at boot. Restoring the stock UI removes that scheduled job. The current switch settings can persist until the next reboot.

## The stock status API is wrong

On this unit the stock status endpoint reported zero CPU load and temperature and 256 MB of RAM. Linux reported about 860 MB of usable memory. In repeater mode the endpoint also omitted devices and traffic.

[rd08-live](rd08-live.md#live-answers) reads Linux counters and the wireless driver directly. A blank sample after a reboot, counter reset or interface change is a gap in the measurement. Per-device usage history is available in main router mode only.

## Wi-Fi clients come from Qualcomm vendor commands

The standard station listing did not return clients on this driver. The service uses the Qualcomm nl80211 interface and falls back to the firmware’s `apstats` tool. A wired device can inherit port counters only when it is the sole device on that port. An external switch can make individual usage ambiguous.

## Setup and updates

- The stock setup flow restricts which settings can be changed before setup finishes. The console applies the time zone and MAC selection after main-router setup. An access point or repeater can receive a different LAN address. Find it on the main router and review the time zone in System.
- The first-run wizard turns off automatic firmware updates. Review that choice in System. Staying on an older firmware may leave security fixes unapplied. Check compatibility before updating.
- The original setup page remains at `/xiaomi-setup.html`. Stock pages use the firmware’s templates and can display Chinese. The console’s sign-in, setup and settings screens have their own English text.
- The firmware’s feature flags describe multiple models. For example, the RD08 has no USB port even when the status response advertises USB support.

## Before sharing a report

Include the firmware version, operating mode, browser version, badge text and the steps that reproduce the problem. Use the [local demo](../README.md#try-the-demo) for screenshots where possible. Remove network names, IP and MAC addresses, device names, session data and account details. Keep diagnostic archives and router backups private.

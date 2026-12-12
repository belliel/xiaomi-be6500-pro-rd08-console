# Live measurements

[rd08-live](../rd08-live/src/main.rs) runs on the router. A visible console tab refreshes every two seconds. Traffic recording, latency checks and the status light keep working when you close the tab.

| Question | Short answer |
| --- | --- |
| Why did the traffic chart reset? | [Minute history](#traffic-history-and-usage) lives in RAM and starts over on reboot. |
| Why is a device missing a name? | [Names](#device-names-and-privacy) may appear only after the device reconnects. |
| Why is the latency grade blank? | [Under load](#latency) needs quiet traffic and at least ten busy samples. |
| Why did the light ignore my rule? | The [night schedule and higher-priority rules](#status-light) can override it. |

## Traffic history and usage

| In Monitor | What the router keeps | After a reboot |
| --- | --- | --- |
| Bandwidth | Up to 24 hours of one-minute changes | Starts a new chart |
| Top devices | Daily totals for up to 90 days in main router mode | Saved totals remain. The current hour may be incomplete. |

Read the first day counted when comparing 7, 30 and 90-day totals. A new installation may have only a few days of data.

<details>
<summary>How the router counts traffic</summary>

- `/tmp/rd08-live/history` holds 1,441 readings for 1,440 intervals. The browser skips gaps, interface changes and counter resets to avoid false spikes.
- `record` takes the difference between successive per-device counters from MiWiFi’s `trafficd`. It accumulates usage in RAM, then writes totals by device and local calendar day to `/data/rd08-ui-en/usage` hourly.

</details>

## Latency

Monitor compares the gateway, Cloudflare’s `1.1.1.1` and an optional game server. Median latency and jitter cover the last minute. Packet loss covers five minutes. A reply still missing at the next ping counts as lost.

**Under load** measures how much median internet latency rises during busy periods. For example, 18 ms at idle and 55 ms during a download give a 37 ms increase and a **B**.

| Added latency | Under 5 ms | 5–29 ms | 30–59 ms | 60–199 ms | 200–399 ms | 400 ms or more |
| --- | --- | --- | --- | --- | --- | --- |
| Grade | A+ | A | B | C | D | F |

The listener samples about once per second and keeps up to 120 replies each for busy and quiet periods. A busy interval reaches at least half the observed peak in one direction and at least 5 Mbps down or 2 Mbps up in that direction.

### Game servers

In router mode, choose **Detect** while playing. It compares two UDP traffic samples two seconds apart. A steady flow of small packets suggests a possible server. Shared addresses and blocked pings can make results inconclusive.

The router saves the selected address in `/data/rd08-ui-en/game`. Clear the selection to stop pinging it. The browser remembers the last eight selections locally.

## Status light

Open **Settings → System → Lights**. The firmware’s off setting and night schedule take priority. During boot and mesh pairing, MiWiFi controls the light.

The first enabled rule that matches wins.

1. Installing firmware
2. Not connected
3. No internet
4. Weak signal
5. Device connects
6. Connected

In repeater mode, weak signal starts below −70 dBm and clears at −67 dBm or higher. Each device can trigger one connection flash per minute. Choose white, orange or both LEDs with steady, slow, fast, double-flash or traffic patterns.

[Restoring the stock panel](../README.md#restore-the-stock-panel) restores the original settings saved in `/data/rd08-ui-en/xqled.stock`.

## Device names and privacy

The listener learns names from DHCP on the LAN bridge. It saves up to 256 names in `/data/rd08-ui-en/names`. Keep names, addresses, usage totals, game targets and session details out of public reports.

The router separately checks internet access over TCP port 53. It tries `1.1.1.1`, `8.8.8.8` and `77.88.8.8` in order and caches the result for 30 seconds. A missed ping alone doesn’t prove the connection is down.

## Routes

[nginx](../router/rd08-ui-en/live/nginx.conf) serves seven routes. All return JSON except the line-based history.

| Route | Read | Write |
| --- | --- | --- |
| `/rd08/live` | System, ports, network, Wi-Fi and clients | — |
| `/rd08/history` | Minute, interface and byte counters | — |
| `/rd08/usage` | Per-device KiB totals and first day counted | — |
| `/rd08/scan` | Last radio survey started by the stock API | — |
| `/rd08/game` | Candidates and active target | Save or clear target |
| `/rd08/light` | Status and rules | Save or preview for five seconds |
| `/rd08/reset` | — | [Start over](architecture.md#start-over-and-first-run-setup) and restart |

### Authentication

All routes require a valid LuCI session. HTTP 401 sends you back to sign-in. Keep full request URLs private.

## Live answers

| Reading | Source |
| --- | --- |
| CPU and memory | Linux `/proc/stat` and `/proc/meminfo`. [Why stock readings differ](firmware-notes.md#the-stock-status-api-is-wrong) |
| Temperature | Hottest sensor. After the first full reading, one sensor updates per request. |
| Storage | `/data` filesystem, including firmware files |
| Ethernet | sysfs link and byte counters, plus `phyhelper` speed checks on link changes |
| Wi-Fi | [Qualcomm counters](firmware-notes.md#wi-fi-clients-come-from-qualcomm-vendor-commands) with `apstats` as a fallback |
| Wired clients | Bridge forwarding table. Only a sole device can inherit a port’s counters. |
| Uplink | Route, address and gateway. Repeaters also report parent network, channel, signal and rate. |

## Processes and sampling

The CGI process requests a sample from `listen` over the local `@rd08-live` socket. Concurrent requests can share a sample. If the listener is unavailable or takes over 200 ms, CGI samples directly.

<details>
<summary>Background jobs and performance</summary>

- `listen` reuses the driver socket, caches firmware information and reloads changed configuration. Kernel timestamps reduce scheduling error in latency measurements.
- `record` checks for a listener every minute and records traffic. `check` refreshes stale connectivity data. `led` responds to firmware light changes.
- Processes request nice 19. Background jobs request idle CPU and I/O scheduling. A sample took about 5.5 ms on the test unit, including CGI and excluding nginx, the network and browser.

</details>

## Building

The [AArch64 binary](../router/rd08-ui-en/live/rd08-live) ships with the console. [Build and compare it with Cargo](development.md#building-rd08-live).

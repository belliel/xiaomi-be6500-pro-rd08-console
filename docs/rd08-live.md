# rd08-live

[rd08-live](../rd08-live/src/main.rs) supplies traffic counters, latency, temperatures and status light controls to the console. It runs on the router as a static AArch64 Linux executable. The repository ships a [built copy](../router/rd08-ui-en/live/rd08-live) so ordinary installation needs no Rust toolchain.

## Processes and sampling

| Process | When it runs | Work |
| --- | --- | --- |
| CGI | Each request to a service route | Check the router session and return data or apply an action |
| `listen` | One background instance | Serve live samples, observe DHCP names, measure latency and manage the light |
| `record` | Every minute | Ensure a listener is running, append traffic history and tally usage |
| `check` | When a reachability sample is stale | Test connectivity and cache the result |
| `led` | On stock light state changes | Apply the appropriate light rule |

The program requests nice 19 for every process and idle CPU and I/O scheduling for background work. On the test unit a live request took about 5.5 ms, including the CGI process. This measurement excludes the browser, network and web server. The browser requests live samples every two seconds while visible. Traffic recording, latency checks and the status light keep running when the page is closed.

## Routes

The [nginx configuration](../router/rd08-ui-en/live/nginx.conf) exposes seven routes. Responses use JSON except for the line-oriented history. Treat all responses as private network data.

| Route | Read | Write |
| --- | --- | --- |
| `/rd08/live` | Current system, network, port, Wi-Fi and client measurements | — |
| `/rd08/history` | One row per minute with time, interface and receive/transmit counters | — |
| `/rd08/usage` | Per-device KiB totals for 7, 30 and 90 days and the first day counted | — |
| `/rd08/scan` | Last radio survey from the driver. The stock API starts the scan. | — |
| `/rd08/game` | Detected servers and current latency target | Save or clear the selected server |
| `/rd08/light` | Current light state and six rules | Save rules or preview a look for five seconds |
| `/rd08/reset` | — | Run [Start over](architecture.md#start-over-and-first-run-setup) and schedule a restart |

## Authentication

The browser uses the normal LuCI sign-in. Every service request requires a valid router session and returns HTTP 401 when the check fails. The console sends users back to sign-in when a session expires. Keep session details and complete request URLs out of logs and issue reports.

## Live answers

The CGI process requests a sample over the local Unix datagram socket `@rd08-live`. The listener can share one sample across requests that arrive together. It reuses the driver socket, caches the firmware version and reloads configuration when the underlying files change. If the listener is unavailable or takes longer than 200 ms to reply, the CGI process collects the sample directly.

| Measurement | Source and limitations |
| --- | --- |
| CPU and memory | Linux `/proc/stat` and `/proc/meminfo`. The [stock status API](firmware-notes.md#the-stock-status-api-is-wrong) reports inconsistent values. |
| Temperature | Hottest reading across the thermal sensors. After a full reading, the listener updates one sensor per request in rotation. |
| Storage | Filesystem statistics for `/data`, including space used by the firmware |
| Ethernet | Link and byte counters from sysfs. The service checks speed with `phyhelper` on link changes. |
| Wi-Fi | [Qualcomm station counters](firmware-notes.md#wi-fi-clients-come-from-qualcomm-vendor-commands), with `apstats` as a fallback |
| Wired clients | Bridge forwarding table. Port counters can be attributed to a device when it is alone on that port. |
| Uplink | Default route, address, gateway and, in repeater mode, the parent network, channel, signal and rate |
| Internet | A background TCP connection to port 53 on a public DNS server. Results are cached for 30 seconds. |

### Device names and privacy

The listener reads DHCP host names on the LAN bridge. Devices can appear without a name until they reconnect. The service keeps up to 256 names in `/data/rd08-ui-en/names`. Client measurements include MAC addresses, names and traffic counters. Uplink and latency data also include IP addresses. Network names, selected game targets and usage history can identify a household.

The router sends periodic pings to the gateway and 1.1.1.1, plus the optional game target. Connectivity checks try 1.1.1.1, 8.8.8.8 and 77.88.8.8 in order until one responds. An unanswered ping alone does not establish that the internet is down.

## Latency

The listener samples once per second. Kernel timestamps reduce the effect of scheduling delays. A reply still missing at the next ping counts as lost. Monitor reports the median and jitter over the last minute and packet loss over the last five minutes.

The **Under load** grade compares median internet latency during busy and quiet seconds. The listener tracks peak uplink rates and keeps up to 120 replies in each group. A busy second reaches at least half the observed peak and at least 5 Mbps down or 2 Mbps up. The display needs at least ten busy samples and a quiet baseline.

| Added latency | Under 5 ms | 5–29 ms | 30–59 ms | 60–199 ms | 200–399 ms | 400 ms or more |
| --- | --- | --- | --- | --- | --- | --- |
| Grade | A+ | A | B | C | D | F |

### Game servers

In router mode, **Detect** compares two snapshots of active UDP traffic two seconds apart. It looks for a steady stream of small packets and excludes common infrastructure and calling services. The results are candidates. A server may refuse pings or share an address with other services.

The router stores the current target in `/data/rd08-ui-en/game`. The browser retains the last eight selections locally. Clearing the router target stops its additional pings.

## Traffic history and usage

The minute history in `/tmp/rd08-live/history` keeps up to 1,441 readings, enough for 24 hours of differences. It starts over after a reboot. The browser skips gaps, interface changes and counter resets to avoid misleading spikes.

In router mode, `record` reads hardware-assisted device counters from the firmware’s `trafficd` service. The first reading establishes a baseline. Each later reading contributes the difference to the tally in RAM. The service writes usage to `/data/rd08-ui-en/usage` hourly, combines records by device and local calendar day, and keeps up to 90 days. A reboot can lose the current hour’s uncommitted usage.

## Status light

The light can use white, orange or both LEDs. The kernel handles steady, slow, fast, double-flash and traffic-driven patterns. The first enabled rule that applies wins, in this order.

1. Installing firmware
2. Not connected
3. No internet
4. Weak signal
5. Device connects
6. Connected

In repeater mode the weak-signal rule activates below −70 dBm and clears above −67 dBm. The gap prevents rapid switching around the threshold. A new connection can trigger a short flash at most once per minute for each device.

The listener saves the original light configuration in `/data/rd08-ui-en/xqled.stock`. Stock behavior remains in effect for states such as boot and mesh pairing. The firmware’s off setting and night schedule take precedence. [Restoring the stock panel](../README.md#restore-the-stock-panel) restores the saved light configuration.

## Building

Follow the [cross-compilation and comparison steps](development.md#building-rd08-live).

use std::collections::{HashMap, VecDeque};
use std::fmt::{Display, Write as _};
use std::fs;
use std::io::Write as _;
use std::net::{Ipv4Addr, TcpStream};
use std::os::fd::AsRawFd;
use std::os::unix::fs::MetadataExt;
use std::os::unix::process::CommandExt;
use std::path::Path;
use std::process::{Command, Stdio};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const STATE: &str = "/tmp/rd08-live";
const PATH: &str = "/usr/sbin:/usr/bin:/sbin:/bin";
const HISTORY: usize = 1441;
const NAMES: &str = "/data/rd08-ui-en/names";
const MAX_NAMES: usize = 256;
const XQLED: &str = "/etc/config/xqled";
const STOCK_XQLED: &str = "/data/rd08-ui-en/xqled.stock";
const LIGHTS: &str = "/data/rd08-ui-en/lights";
const SOFT_RESET: &str = "/data/rd08-ui-en/v1/soft-reset";
const USAGE: &str = "/data/rd08-ui-en/usage";
const USAGE_DAYS: u16 = 90;
const USAGE_RECORDS: usize = 32768;
const SPANS: [u16; 3] = [7, 30, 90];
const CLOCK_SET: u64 = 1_735_689_600;
const PING_TARGET: Ipv4Addr = Ipv4Addr::new(1, 1, 1, 1);
const GAME: &str = "/data/rd08-ui-en/game";
const CONNTRACK: &str = "/proc/net/nf_conntrack";
const QUIET_PORTS: [std::ops::RangeInclusive<u16>; 10] = [
    53..=53,
    67..=68,
    123..=123,
    137..=138,
    443..=443,
    853..=853,
    1900..=1900,
    3478..=3481,
    5353..=5355,
    19302..=19309,
];
const DETECT_SECONDS: f64 = 2.0;
const GAME_RATE: f64 = 4.0;
const GAME_PACKET: u64 = 700;
const PING_KEPT: usize = 300;
const PING_WINDOW: usize = 60;
const BLOAT_KEPT: usize = 120;
const LOST: u32 = u32::MAX;
const ICMP_FILTER: i32 = 1;
const SO_TIMESTAMPNS: i32 = 35;
const CONFIGS: [&str; 3] = [
    "/etc/config/xiaoqiang",
    "/etc/config/port_map",
    "/etc/config/wireless",
];
const SYS_STATES: [&str; 18] = [
    "sys_booting",
    "sys_init",
    "sys_ok",
    "sys_off",
    "sys_on",
    "sys_ota",
    "systest_ongo",
    "systest_fail",
    "factest_white",
    "factest_orange",
    "factest_off",
    "meshing",
    "mesh_join",
    "mesh_discovery",
    "mesh_finish",
    "link_down",
    "internet_fail",
    "internet_ok",
];
const OWNED: [&str; 5] = [
    "internet_ok",
    "mesh_finish",
    "internet_fail",
    "link_down",
    "sys_ota",
];
const EVENTS: [&str; 6] = [
    "firmware", "uplink", "internet", "signal", "device", "normal",
];
const WEAK: i32 = -70;
const LISTENER: &[u8] = b"\0rd08-live";
const NL80211_CMD_VENDOR: u8 = 103;
const NL80211_ATTR_IFINDEX: u16 = 3;
const NL80211_ATTR_VENDOR_ID: u16 = 195;
const NL80211_ATTR_VENDOR_SUBCMD: u16 = 196;
const NL80211_ATTR_VENDOR_DATA: u16 = 197;
const QCA_OUI: u32 = 0x1374;
const QCA_GENERIC: u32 = 74;
const QCA_ATTR_COMMAND: u16 = 17;
const QCA_ATTR_DATA: u16 = 19;
const QCA_ATTR_LENGTH: u16 = 20;
const QCA_ATTR_FLAGS: u16 = 21;
const QCA_LIST_STA: u32 = 214;
const QCA_STA_STATS: u32 = 224;
const QCA_LIST_ROOM: usize = 8192;
const QCA_STATS_SIZE: usize = 1568;
const QCA_STATS_ROOM: u32 = 3072;

fn read(path: &str) -> String {
    fs::read(path)
        .map(|bytes| String::from_utf8_lossy(&bytes).into_owned())
        .unwrap_or_default()
}

fn state(name: &str) -> String {
    format!("{STATE}/{name}")
}

fn save(name: &str, body: &str) {
    let temp = state(&format!("{name}.{}", std::process::id()));
    if fs::write(&temp, body).is_ok() {
        let _ = fs::rename(&temp, state(name));
    }
}

fn nanos(clock: libc::clockid_t) -> i64 {
    let mut time: libc::timespec = unsafe { std::mem::zeroed() };
    unsafe { libc::clock_gettime(clock, &mut time) };
    time.tv_sec * 1_000_000_000 + time.tv_nsec
}

fn uptime() -> f64 {
    nanos(libc::CLOCK_BOOTTIME) as f64 / 1e9
}

fn words(line: &str) -> Vec<String> {
    let bytes = line.as_bytes();
    let mut out = Vec::new();
    let mut at = 0;
    while at < bytes.len() {
        if bytes[at].is_ascii_whitespace() {
            at += 1;
            continue;
        }
        if bytes[at] == b'#' {
            break;
        }
        let mut word = String::new();
        while at < bytes.len() && !bytes[at].is_ascii_whitespace() {
            match bytes[at] {
                b'\'' => {
                    let end = line[at + 1..]
                        .find('\'')
                        .map_or(bytes.len(), |n| at + 1 + n);
                    word.push_str(&line[at + 1..end]);
                    at = end + 1;
                }
                b'"' => {
                    let start = at + 1;
                    at = bytes.len();
                    let mut chars = line[start..].char_indices();
                    while let Some((n, c)) = chars.next() {
                        match c {
                            '"' => {
                                at = start + n + 1;
                                break;
                            }
                            '\\' => word.extend(chars.next().map(|(_, c)| c)),
                            _ => word.push(c),
                        }
                    }
                }
                b'\\' => {
                    let next = line[at + 1..].chars().next();
                    word.extend(next);
                    at += 1 + next.map_or(0, char::len_utf8);
                }
                _ => {
                    let end = bytes[at..]
                        .iter()
                        .position(|b| b.is_ascii_whitespace() || matches!(b, b'\'' | b'"' | b'\\'))
                        .map_or(bytes.len(), |n| at + n);
                    word.push_str(&line[at..end]);
                    at = end;
                }
            }
        }
        out.push(word);
    }
    out
}

struct Section {
    kind: String,
    name: String,
    options: HashMap<String, String>,
}

impl Section {
    fn get(&self, key: &str) -> &str {
        self.options.get(key).map_or("", String::as_str)
    }
}

fn uci(path: &str) -> Vec<Section> {
    let mut sections: Vec<Section> = Vec::new();
    for line in read(path).lines() {
        let mut w = words(line).into_iter();
        match w.next().as_deref() {
            Some("config") => sections.push(Section {
                kind: w.next().unwrap_or_default(),
                name: w.next().unwrap_or_default(),
                options: HashMap::new(),
            }),
            Some("option") => {
                if let (Some(key), Some(value), Some(section)) =
                    (w.next(), w.next(), sections.last_mut())
                {
                    section.options.insert(key, value);
                }
            }
            _ => {}
        }
    }
    sections
}

fn is_iface(name: &str) -> bool {
    !name.is_empty()
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || "._-".contains(c))
        && Path::new(&format!("/sys/class/net/{name}")).exists()
}

fn sys(name: &str, file: &str) -> String {
    read(&format!("/sys/class/net/{name}/{file}"))
        .trim()
        .to_string()
}

fn counters(name: &str) -> Option<(u64, u64)> {
    let count = |file: &str| sys(name, &format!("statistics/{file}")).parse().ok();
    Some((count("rx_bytes")?, count("tx_bytes")?))
}

fn default_route() -> Option<(String, Ipv4Addr)> {
    read("/proc/net/route").lines().skip(1).find_map(|line| {
        let fields: Vec<&str> = line.split_whitespace().collect();
        if fields.get(1) != Some(&"00000000") {
            return None;
        }
        let gateway = u32::from_str_radix(fields.get(2)?, 16).ok()?;
        Some((fields[0].to_string(), Ipv4Addr::from(gateway.to_le_bytes())))
    })
}

struct Fdb {
    mac: [u8; 6],
    port: u16,
    local: bool,
}

fn fdb() -> Vec<Fdb> {
    fs::read("/sys/class/net/br-lan/brforward")
        .unwrap_or_default()
        .as_chunks::<16>()
        .0
        .iter()
        .map(|entry| Fdb {
            mac: entry[..6].try_into().unwrap(),
            port: u16::from(entry[12]) << 8 | u16::from(entry[6]),
            local: entry[7] != 0,
        })
        .collect()
}

fn bridge_ports() -> HashMap<String, u16> {
    fs::read_dir("/sys/class/net/br-lan/brif")
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|entry| {
            let name = entry.file_name().into_string().ok()?;
            let number = read(&format!("/sys/class/net/br-lan/brif/{name}/port_no"));
            Some((
                name,
                u16::from_str_radix(number.trim().trim_start_matches("0x"), 16).ok()?,
            ))
        })
        .collect()
}

fn mac_bytes(text: &str) -> Option<[u8; 6]> {
    let bytes: Vec<u8> = text
        .split(':')
        .filter_map(|part| u8::from_str_radix(part, 16).ok())
        .collect();
    bytes.try_into().ok()
}

fn mac_of(ip: Ipv4Addr) -> Option<[u8; 6]> {
    read("/proc/net/arp").lines().skip(1).find_map(|line| {
        let fields: Vec<&str> = line.split_whitespace().collect();
        if fields.first()? != &ip.to_string() {
            return None;
        }
        mac_bytes(fields.get(3)?)
    })
}

fn address(device: &str) -> Option<Ipv4Addr> {
    let socket = unsafe { libc::socket(libc::AF_INET, libc::SOCK_DGRAM | libc::SOCK_CLOEXEC, 0) };
    if socket < 0 {
        return None;
    }
    let data = ifreq_ioctl(socket, device, libc::SIOCGIFADDR as u32, [0; 16]);
    unsafe { libc::close(socket) };
    data.map(|data| Ipv4Addr::new(data[4], data[5], data[6], data[7]))
}

#[repr(C)]
struct IwRequest {
    name: [u8; 16],
    data: [u8; 16],
}

fn ifreq_ioctl(socket: i32, device: &str, request: u32, data: [u8; 16]) -> Option<[u8; 16]> {
    let mut query = IwRequest {
        name: [0; 16],
        data,
    };
    let length = device.len().min(15);
    query.name[..length].copy_from_slice(&device.as_bytes()[..length]);
    let status = unsafe { libc::ioctl(socket, request as _, &mut query) };
    (status >= 0).then_some(query.data)
}

#[derive(Default)]
struct Link {
    associated: bool,
    network: String,
    mhz: Option<u32>,
    rate: Option<u32>,
    signal: Option<i32>,
}

fn link(device: &str) -> Link {
    let mut out = Link::default();
    let socket = unsafe { libc::socket(libc::AF_INET, libc::SOCK_DGRAM, 0) };
    if socket < 0 {
        return out;
    }
    if let Some(data) = ifreq_ioctl(socket, device, 0x8B15, [0; 16]) {
        let mac = &data[2..8];
        out.associated = mac.iter().any(|&b| b != 0)
            && mac.iter().any(|&b| b != 0xff)
            && mac.iter().any(|&b| b != 0x44);
    }
    let mut essid = [0u8; 33];
    let mut point = [0u8; 16];
    point[..8].copy_from_slice(&(essid.as_mut_ptr() as u64).to_ne_bytes());
    point[8..10].copy_from_slice(&33u16.to_ne_bytes());
    if let Some(data) = ifreq_ioctl(socket, device, 0x8B1B, point) {
        let length = usize::from(u16::from_ne_bytes([data[8], data[9]])).min(32);
        out.network = String::from_utf8_lossy(&essid[..length])
            .trim_end_matches('\0')
            .to_string();
    }
    if let Some(data) = ifreq_ioctl(socket, device, 0x8B05, [0; 16]) {
        let mantissa = i32::from_ne_bytes(data[..4].try_into().unwrap());
        let exponent = i16::from_ne_bytes([data[4], data[5]]);
        let hz = f64::from(mantissa) * 10f64.powi(i32::from(exponent));
        if hz > 1e8 {
            out.mhz = Some((hz / 1e6).round() as u32);
        }
    }
    if let Some(data) = ifreq_ioctl(socket, device, 0x8B21, [0; 16]) {
        let value = f64::from(i32::from_ne_bytes(data[..4].try_into().unwrap()));
        // qcawifi reports kbit/s instead of the bit/s that wext specifies.
        let mbps = if value >= 1e8 {
            value / 1e6
        } else {
            value / 1e3
        };
        if value > 0.0 {
            out.rate = Some(mbps.round() as u32);
        }
    }
    unsafe { libc::close(socket) };
    out.signal = read("/proc/net/wireless").lines().find_map(|line| {
        let (name, rest) = line.split_once(':')?;
        if name.trim() != device {
            return None;
        }
        let level: f64 = rest
            .split_whitespace()
            .nth(2)?
            .trim_end_matches('.')
            .parse()
            .ok()?;
        let level = if level > 63.0 { level - 256.0 } else { level };
        (level < 0.0).then_some(level as i32)
    });
    out.associated &= out.signal.is_some();
    out
}

fn channel_of(mhz: u32) -> (u32, &'static str) {
    match mhz {
        2412..=2484 => (if mhz == 2484 { 14 } else { (mhz - 2407) / 5 }, "2.4 GHz"),
        5150..=5925 => ((mhz - 5000) / 5, "5 GHz"),
        5926..=7125 => ((mhz - 5950) / 5, "6 GHz"),
        _ => (0, ""),
    }
}

fn band_of(radio: Option<&Section>) -> &'static str {
    match radio.map(|section| section.get("hwmode")) {
        Some(mode) if mode.ends_with('a') => "5 GHz",
        Some(mode) if mode.ends_with('g') => "2.4 GHz",
        _ => "",
    }
}

fn fresh(text: &str, key: &str) -> Option<String> {
    let (stamp, body) = text.split_once('\n')?;
    (stamp == key).then(|| body.to_string())
}

fn run(program: &str, args: &[&str]) -> String {
    Command::new(program)
        .args(args)
        .env("PATH", PATH)
        .stderr(Stdio::null())
        .output()
        .map(|out| String::from_utf8_lossy(&out.stdout).into_owned())
        .unwrap_or_default()
}

fn speeds(signature: &str) -> HashMap<String, u32> {
    let body = fresh(&read(&state("speed")), signature).unwrap_or_else(|| {
        let body = run("/sbin/phyhelper", &["dump"]);
        save("speed", &format!("{signature}\n{body}"));
        body
    });
    body.lines()
        .filter_map(|line| {
            let mut fields = line.split_whitespace();
            let label = fields.next()?.trim_end_matches(':').to_string();
            let speed = fields
                .find_map(|field| field.strip_prefix("Speed:"))?
                .parse()
                .ok()?;
            Some((label, speed))
        })
        .collect()
}

fn is_mac(text: &str) -> bool {
    text.len() == 17
        && text
            .split(':')
            .all(|part| part.len() == 2 && part.bytes().all(|byte| byte.is_ascii_hexdigit()))
}

struct Station {
    mac: String,
    rx: u64,
    tx: u64,
}

struct Nl80211 {
    fd: i32,
    seq: u32,
    family: u16,
    buffer: Vec<u8>,
}

fn nl_attr(out: &mut Vec<u8>, kind: u16, data: &[u8]) {
    out.extend(((4 + data.len()) as u16).to_le_bytes());
    out.extend(kind.to_le_bytes());
    out.extend(data);
    out.resize(out.len().next_multiple_of(4), 0);
}

fn nl_find(mut data: &[u8], kind: u16) -> Option<&[u8]> {
    while data.len() >= 4 {
        let size = usize::from(u16::from_le_bytes([data[0], data[1]]));
        if size < 4 || size > data.len() {
            return None;
        }
        if u16::from_le_bytes([data[2], data[3]]) & 0x3fff == kind {
            return Some(&data[4..size]);
        }
        data = &data[size.next_multiple_of(4).min(data.len())..];
    }
    None
}

impl Nl80211 {
    fn open() -> Option<Nl80211> {
        let fd = unsafe {
            libc::socket(
                libc::AF_NETLINK,
                libc::SOCK_RAW | libc::SOCK_CLOEXEC,
                libc::NETLINK_GENERIC,
            )
        };
        if fd < 0 {
            return None;
        }
        let wait = libc::timeval {
            tv_sec: 1,
            tv_usec: 0,
        };
        unsafe {
            libc::setsockopt(
                fd,
                libc::SOL_SOCKET,
                libc::SO_RCVTIMEO,
                (&raw const wait).cast(),
                size_of::<libc::timeval>() as u32,
            );
        }
        let mut link = Nl80211 {
            fd,
            seq: 0,
            family: libc::GENL_ID_CTRL as u16,
            buffer: vec![0; 32768],
        };
        let mut name = Vec::new();
        nl_attr(&mut name, libc::CTRL_ATTR_FAMILY_NAME as u16, b"nl80211\0");
        let reply = link.ask(libc::CTRL_CMD_GETFAMILY as u8, 1, &name)?;
        let id = nl_find(reply, libc::CTRL_ATTR_FAMILY_ID as u16)?;
        link.family = u16::from_le_bytes(id.get(..2)?.try_into().ok()?);
        Some(link)
    }

    fn ask(&mut self, command: u8, version: u8, attrs: &[u8]) -> Option<&[u8]> {
        self.seq += 1;
        let mut message = Vec::with_capacity(20 + attrs.len());
        message.extend(((20 + attrs.len()) as u32).to_le_bytes());
        message.extend(self.family.to_le_bytes());
        message.extend((libc::NLM_F_REQUEST as u16).to_le_bytes());
        message.extend(self.seq.to_le_bytes());
        message.extend(0u32.to_le_bytes());
        message.extend([command, version, 0, 0]);
        message.extend(attrs);
        let sent = unsafe { libc::send(self.fd, message.as_ptr().cast(), message.len(), 0) };
        if sent != message.len() as isize {
            return None;
        }
        loop {
            let got = unsafe {
                libc::recv(
                    self.fd,
                    self.buffer.as_mut_ptr().cast(),
                    self.buffer.len(),
                    0,
                )
            };
            let got = usize::try_from(got).ok().filter(|&got| got >= 16)?;
            let header = &self.buffer[..16];
            let size = (u32::from_le_bytes(header[..4].try_into().ok()?) as usize).min(got);
            let kind = u16::from_le_bytes([header[4], header[5]]);
            if u32::from_le_bytes(header[8..12].try_into().ok()?) != self.seq {
                continue;
            }
            if i32::from(kind) == libc::NLMSG_ERROR || size < 20 {
                return None;
            }
            return Some(&self.buffer[20..size]);
        }
    }

    fn qca(&mut self, ifindex: u32, command: u32, data: &[u8], room: u32) -> Option<Vec<u8>> {
        let mut vendor = Vec::with_capacity(data.len() + 32);
        nl_attr(&mut vendor, QCA_ATTR_LENGTH, &room.to_le_bytes());
        nl_attr(&mut vendor, QCA_ATTR_COMMAND, &command.to_le_bytes());
        nl_attr(&mut vendor, QCA_ATTR_FLAGS, &0u32.to_le_bytes());
        nl_attr(&mut vendor, QCA_ATTR_DATA, data);
        let mut attrs = Vec::with_capacity(vendor.len() + 32);
        nl_attr(&mut attrs, NL80211_ATTR_VENDOR_ID, &QCA_OUI.to_le_bytes());
        nl_attr(
            &mut attrs,
            NL80211_ATTR_VENDOR_SUBCMD,
            &QCA_GENERIC.to_le_bytes(),
        );
        nl_attr(&mut attrs, NL80211_ATTR_IFINDEX, &ifindex.to_le_bytes());
        nl_attr(&mut attrs, NL80211_ATTR_VENDOR_DATA, &vendor);
        let reply = nl_find(
            self.ask(NL80211_CMD_VENDOR, 0, &attrs)?,
            NL80211_ATTR_VENDOR_DATA,
        )?;
        let body = nl_find(reply, 1)?;
        let length = nl_find(reply, 2)
            .and_then(|bytes| Some(u32::from_le_bytes(bytes.try_into().ok()?) as usize))
            .unwrap_or(body.len());
        Some(body[..length.min(body.len())].to_vec())
    }
}

impl Drop for Nl80211 {
    fn drop(&mut self) {
        unsafe { libc::close(self.fd) };
    }
}

fn qca_stations(link: &mut Nl80211, iface: &str) -> Option<Vec<Station>> {
    let name = std::ffi::CString::new(iface).ok()?;
    let ifindex = unsafe { libc::if_nametoindex(name.as_ptr()) };
    if ifindex == 0 {
        return None;
    }
    let list = link.qca(
        ifindex,
        QCA_LIST_STA,
        &[0; QCA_LIST_ROOM],
        QCA_LIST_ROOM as u32,
    )?;
    let mut found = Vec::new();
    let mut at = 0;
    while let Some(entry) = list.get(at..at + 51) {
        let size = usize::from(u16::from_le_bytes([entry[0], entry[1]]));
        if size < 51 {
            break;
        }
        let mac = &entry[45..51];
        let mut request = [0; QCA_STATS_SIZE];
        request[..6].copy_from_slice(mac);
        let stats = link.qca(ifindex, QCA_STA_STATS, &request, QCA_STATS_ROOM)?;
        let word = |at: usize| Some(u64::from_le_bytes(stats.get(at..at + 8)?.try_into().ok()?));
        if stats.get(..6)? != mac {
            return None;
        }
        found.push(Station {
            mac: mac_text(mac),
            rx: word(96)?,
            tx: word(256)?,
        });
        at += size;
    }
    Some(found)
}

fn stations(link: &mut Option<Nl80211>, iface: &str) -> Vec<Station> {
    if let Some(found) = link.as_mut().and_then(|link| qca_stations(link, iface)) {
        return found;
    }
    let mut found: Vec<Station> = Vec::new();
    for line in run("/usr/sbin/apstats", &["-v", "-i", iface, "-R"]).lines() {
        if let Some(rest) = line.strip_prefix("Node Level Stats: ") {
            let mac = rest.split_whitespace().next().unwrap_or("");
            if is_mac(mac) {
                found.push(Station {
                    mac: mac.to_uppercase(),
                    rx: 0,
                    tx: 0,
                });
            }
            continue;
        }
        let (Some(station), Some((key, value))) = (found.last_mut(), line.split_once('=')) else {
            continue;
        };
        let value = value.trim().parse().unwrap_or(0);
        match key.trim() {
            "Tx Data Bytes" => station.tx = value,
            "Rx Data Bytes" => station.rx = value,
            _ => {}
        }
    }
    found
}

fn mac_text(bytes: &[u8]) -> String {
    bytes
        .iter()
        .map(|byte| format!("{byte:02X}"))
        .collect::<Vec<_>>()
        .join(":")
}

fn names() -> HashMap<String, String> {
    read(NAMES)
        .lines()
        .filter_map(|line| {
            let (mac, name) = line.split_once(' ')?;
            Some((mac.to_string(), name.to_string()))
        })
        .collect()
}

fn remember(mac: &str, name: &str) {
    let text = read(NAMES);
    let line = format!("{mac} {name}");
    if text.lines().any(|known| known == line) {
        return;
    }
    let mut lines: Vec<&str> = text
        .lines()
        .filter(|known| known.split_once(' ').is_some_and(|(other, _)| other != mac))
        .collect();
    lines.push(&line);
    let start = lines.len().saturating_sub(MAX_NAMES);
    let temp = format!("{NAMES}.new");
    if fs::write(&temp, lines[start..].join("\n") + "\n").is_ok() {
        let _ = fs::rename(&temp, NAMES);
    }
}

fn host_name(raw: &[u8]) -> Option<String> {
    let name: String = String::from_utf8_lossy(raw)
        .chars()
        .filter(|c| !c.is_control())
        .take(63)
        .collect();
    let name = name.trim();
    (!name.is_empty()).then(|| name.to_string())
}

struct Dhcp {
    mac: String,
    name: Option<String>,
    joining: bool,
}

fn dhcp_request(frame: &[u8]) -> Option<Dhcp> {
    let ip = frame.get(14..)?;
    let bootp = ip.get(usize::from(ip.first()? & 0x0f) * 4 + 8..)?;
    if bootp.first() != Some(&1) || bootp.get(236..240)? != [99, 130, 83, 99].as_slice() {
        return None;
    }
    let mut request = Dhcp {
        mac: mac_text(bootp.get(28..34)?),
        name: None,
        joining: false,
    };
    let unaddressed = bootp.get(12..16)? == [0, 0, 0, 0].as_slice();
    let mut options = bootp.get(240..)?;
    while let [code, rest @ ..] = options {
        match code {
            0 => options = rest,
            255 => break,
            _ => {
                let (&length, rest) = rest.split_first()?;
                let value = rest.get(..usize::from(length))?;
                match code {
                    12 => request.name = host_name(value),
                    53 => request.joining = unaddressed && matches!(value.first(), Some(1 | 3)),
                    _ => {}
                }
                options = &rest[value.len()..];
            }
        }
    }
    Some(request)
}

fn keep(ring: &mut VecDeque<u32>, value: u32, size: usize) {
    if ring.len() == size {
        ring.pop_front();
    }
    ring.push_back(value);
}

fn median(values: impl Iterator<Item = u32>) -> Option<u32> {
    let mut sorted: Vec<u32> = values.collect();
    sorted.sort_unstable();
    sorted.get(sorted.len() / 2).copied()
}

#[derive(Default)]
struct Probe {
    target: Option<Ipv4Addr>,
    waiting: Option<u16>,
    rtts: VecDeque<u32>,
}

impl Probe {
    fn summary(&self) -> String {
        let window: Vec<u32> = self
            .rtts
            .iter()
            .skip(self.rtts.len().saturating_sub(PING_WINDOW))
            .copied()
            .collect();
        let swings: Vec<u64> = window
            .windows(2)
            .filter(|pair| !pair.contains(&LOST))
            .map(|pair| u64::from(pair[0].abs_diff(pair[1])))
            .collect();
        let jitter = (!swings.is_empty()).then(|| swings.iter().sum::<u64>() / swings.len() as u64);
        let lost = self.rtts.iter().filter(|&&rtt| rtt == LOST).count();
        format!(
            "{} {} {} {} {} {}",
            or_null(self.target),
            or_null(
                window
                    .iter()
                    .rev()
                    .take(2)
                    .filter(|&&rtt| rtt != LOST)
                    .max()
            ),
            or_null(median(window.iter().copied().filter(|&rtt| rtt != LOST))),
            or_null(jitter),
            lost * 1000 / self.rtts.len().max(1),
            self.rtts.len()
        )
    }
}

fn history_peak() -> (u64, u64) {
    let history = read(&state("history"));
    let rows: Vec<Vec<&str>> = history
        .lines()
        .map(|line| line.split(' ').collect())
        .collect();
    rows.windows(2)
        .fold((0, 0), |peak, pair| match (&pair[0][..], &pair[1][..]) {
            ([from, iface, rx0, tx0], [to, same, rx1, tx1]) if iface == same => {
                let seconds = number(to).saturating_sub(number(from));
                if !(1..=150).contains(&seconds) {
                    return peak;
                }
                let rate =
                    |was: &str, now: &str| number(now).saturating_sub(number(was)) * 8 / seconds;
                (peak.0.max(rate(rx0, rx1)), peak.1.max(rate(tx0, tx1)))
            }
            _ => peak,
        })
}

struct Pinger {
    socket: i32,
    id: u16,
    seq: u16,
    probes: [Probe; 3],
    calm: VecDeque<u32>,
    busy: VecDeque<u32>,
    load: Option<bool>,
    last: Option<(u64, u64, f64)>,
    peak: (u64, u64),
}

fn icmp_socket() -> Option<i32> {
    let socket = unsafe { libc::socket(libc::AF_INET, libc::SOCK_RAW, libc::IPPROTO_ICMP) };
    if socket < 0 {
        return None;
    }
    let only_replies: u32 = !1;
    let on: i32 = 1;
    unsafe {
        libc::setsockopt(
            socket,
            libc::SOL_RAW,
            ICMP_FILTER,
            (&raw const only_replies).cast(),
            4,
        );
        libc::setsockopt(
            socket,
            libc::SOL_SOCKET,
            SO_TIMESTAMPNS,
            (&raw const on).cast(),
            4,
        );
    }
    Some(socket)
}

fn echo(socket: i32, id: u16, seq: u16, target: Ipv4Addr) {
    let mut packet = [0u8; 16];
    packet[0] = 8;
    packet[4..6].copy_from_slice(&id.to_be_bytes());
    packet[6..8].copy_from_slice(&seq.to_be_bytes());
    packet[8..].copy_from_slice(&nanos(libc::CLOCK_REALTIME).to_ne_bytes());
    let sum: u32 = packet
        .chunks(2)
        .map(|pair| u32::from(u16::from_be_bytes([pair[0], pair[1]])))
        .sum();
    let sum = (sum & 0xffff) + (sum >> 16);
    let sum = !((sum & 0xffff) + (sum >> 16)) as u16;
    packet[2..4].copy_from_slice(&sum.to_be_bytes());
    let mut address: libc::sockaddr_in = unsafe { std::mem::zeroed() };
    address.sin_family = libc::AF_INET as u16;
    address.sin_addr.s_addr = u32::from(target).to_be();
    unsafe {
        libc::sendto(
            socket,
            packet.as_ptr().cast(),
            packet.len(),
            0,
            (&raw const address).cast(),
            size_of::<libc::sockaddr_in>() as u32,
        );
    }
}

fn replies(socket: i32, id: u16) -> Vec<(Ipv4Addr, u16, u32)> {
    let mut found = Vec::new();
    let mut packet = [0u8; 128];
    let mut control = [0u64; 8];
    loop {
        let mut from: libc::sockaddr_in = unsafe { std::mem::zeroed() };
        let mut part = libc::iovec {
            iov_base: packet.as_mut_ptr().cast(),
            iov_len: packet.len(),
        };
        let mut message: libc::msghdr = unsafe { std::mem::zeroed() };
        message.msg_name = (&raw mut from).cast();
        message.msg_namelen = size_of::<libc::sockaddr_in>() as u32;
        message.msg_iov = &raw mut part;
        message.msg_iovlen = 1;
        message.msg_control = control.as_mut_ptr().cast();
        message.msg_controllen = size_of_val(&control) as _;
        let size = unsafe { libc::recvmsg(socket, &mut message, libc::MSG_DONTWAIT) };
        if size <= 0 {
            return found;
        }
        let mut heard = nanos(libc::CLOCK_REALTIME);
        unsafe {
            let mut note = libc::CMSG_FIRSTHDR(&message);
            while !note.is_null() {
                if (*note).cmsg_level == libc::SOL_SOCKET && (*note).cmsg_type == SO_TIMESTAMPNS {
                    let time: libc::timespec =
                        std::ptr::read_unaligned(libc::CMSG_DATA(note).cast());
                    heard = time.tv_sec * 1_000_000_000 + time.tv_nsec;
                }
                note = libc::CMSG_NXTHDR(&message, note);
            }
        }
        let reply = &packet[..size as usize];
        let Some(icmp) = reply
            .get(usize::from(reply[0] & 0x0f) * 4..)
            .filter(|icmp| icmp.len() >= 16 && icmp[0] == 0 && icmp[4..6] == id.to_be_bytes())
        else {
            continue;
        };
        let sent = i64::from_ne_bytes(icmp[8..16].try_into().unwrap());
        if let Some(rtt) = u32::try_from((heard - sent) / 1000)
            .ok()
            .filter(|&rtt| rtt < 5_000_000)
        {
            found.push((
                Ipv4Addr::from(u32::from_be(from.sin_addr.s_addr)),
                u16::from_be_bytes([icmp[6], icmp[7]]),
                rtt,
            ));
        }
    }
}

impl Pinger {
    fn open() -> Option<Pinger> {
        Some(Pinger {
            socket: icmp_socket()?,
            id: std::process::id() as u16,
            seq: 0,
            probes: Default::default(),
            calm: VecDeque::new(),
            busy: VecDeque::new(),
            load: None,
            last: None,
            peak: history_peak(),
        })
    }

    fn tick(&mut self, gateway: Option<Ipv4Addr>, game: Option<Ipv4Addr>, uplink: &str) {
        self.measure(uplink);
        for (probe, target) in self
            .probes
            .iter_mut()
            .zip([gateway, Some(PING_TARGET), game])
        {
            if probe.target != target {
                *probe = Probe {
                    target,
                    ..Probe::default()
                };
            }
            if probe.waiting.take().is_some() {
                keep(&mut probe.rtts, LOST, PING_KEPT);
            }
            if let Some(target) = target {
                self.seq = self.seq.wrapping_add(1);
                echo(self.socket, self.id, self.seq, target);
                probe.waiting = Some(self.seq);
            }
        }
        let ring = |ring: &VecDeque<u32>| or_null(median(ring.iter().copied()));
        save(
            "ping",
            &format!(
                "gateway {}\ninternet {}\ngame {}\nbloat {} {} {}\n",
                self.probes[0].summary(),
                self.probes[1].summary(),
                self.probes[2].summary(),
                ring(&self.calm),
                ring(&self.busy),
                self.busy.len()
            ),
        );
    }

    fn measure(&mut self, uplink: &str) {
        let now = uptime();
        let bytes = (
            number(&sys(uplink, "statistics/rx_bytes")),
            number(&sys(uplink, "statistics/tx_bytes")),
        );
        self.load = None;
        if let Some((rx, tx, at)) = self.last.filter(|_| !uplink.is_empty()) {
            let seconds = now - at;
            if (0.5..3.0).contains(&seconds) && bytes.0 >= rx && bytes.1 >= tx {
                let rate = |delta: u64| (delta as f64 * 8.0 / seconds) as u64;
                let (down, up) = (rate(bytes.0 - rx), rate(bytes.1 - tx));
                self.peak = (self.peak.0.max(down), self.peak.1.max(up));
                let busy = down * 2 >= self.peak.0 && down >= 5_000_000
                    || up * 2 >= self.peak.1 && up >= 2_000_000;
                let calm = down * 10 < self.peak.0.max(10_000_000)
                    && up * 10 < self.peak.1.max(10_000_000);
                self.load = if busy {
                    Some(true)
                } else {
                    calm.then_some(false)
                };
            }
        }
        self.last = (!uplink.is_empty()).then_some((bytes.0, bytes.1, now));
    }

    fn receive(&mut self) {
        for (source, seq, rtt) in replies(self.socket, self.id) {
            let Some(at) = self
                .probes
                .iter()
                .position(|probe| probe.waiting == Some(seq) && probe.target == Some(source))
            else {
                continue;
            };
            self.probes[at].waiting = None;
            keep(&mut self.probes[at].rtts, rtt, PING_KEPT);
            match (at, self.load) {
                (1, Some(true)) => keep(&mut self.busy, rtt, BLOAT_KEPT),
                (1, Some(false)) => keep(&mut self.calm, rtt, BLOAT_KEPT),
                _ => {}
            }
        }
    }
}

fn listen() {
    let Ok(lock) = fs::File::create(state("listen.lock")) else {
        return;
    };
    let filter = [
        (0x28, 0, 0, 0x0c),
        (0x15, 0, 8, 0x0800),
        (0x30, 0, 0, 0x17),
        (0x15, 0, 6, 0x11),
        (0x28, 0, 0, 0x14),
        (0x45, 4, 0, 0x1fff),
        (0xb1, 0, 0, 0x0e),
        (0x48, 0, 0, 0x10),
        (0x15, 0, 1, 0x43),
        (0x06, 0, 0, 0x40000),
        (0x06, 0, 0, 0),
    ]
    .map(|(code, jt, jf, k)| libc::sock_filter { code, jt, jf, k });
    let program = libc::sock_fprog {
        len: filter.len() as u16,
        filter: filter.as_ptr().cast_mut(),
    };
    let mut frame = [0u8; 2048];
    unsafe {
        let index = libc::if_nametoindex(c"br-lan".as_ptr());
        if index == 0 || libc::flock(lock.as_raw_fd(), libc::LOCK_EX | libc::LOCK_NB) != 0 {
            return;
        }
        let mut address: libc::sockaddr_ll = std::mem::zeroed();
        address.sll_family = libc::AF_PACKET as u16;
        address.sll_protocol = (libc::ETH_P_IP as u16).to_be();
        address.sll_ifindex = index as i32;
        let socket = libc::socket(libc::AF_PACKET, libc::SOCK_RAW, 0);
        if socket < 0
            || libc::setsockopt(
                socket,
                libc::SOL_SOCKET,
                libc::SO_ATTACH_FILTER,
                (&raw const program).cast(),
                size_of::<libc::sock_fprog>() as u32,
            ) != 0
            || libc::bind(
                socket,
                (&raw const address).cast(),
                size_of::<libc::sockaddr_ll>() as u32,
            ) != 0
        {
            return;
        }
        install_hooks();
        let (address, length) = unix_address(LISTENER);
        let mut server = libc::socket(
            libc::AF_UNIX,
            libc::SOCK_DGRAM | libc::SOCK_CLOEXEC | libc::SOCK_NONBLOCK,
            0,
        );
        if server >= 0 && libc::bind(server, (&raw const address).cast(), length) != 0 {
            libc::close(server);
            server = -1;
        }
        let mut live = Live::default();
        let mut pinger = Pinger::open();
        let mut joined: HashMap<String, f64> = HashMap::new();
        let mut flash_until = 0.0;
        let mut next = 0.0;
        let mut pinged = f64::MIN;
        let mut seen = config_stamp();
        let mut router = Router::configured();
        let mut game = game_target();
        loop {
            use std::io::ErrorKind::{Interrupted, WouldBlock};
            let failed = || {
                !matches!(
                    std::io::Error::last_os_error().kind(),
                    Interrupted | WouldBlock
                )
            };
            let mut ready = [
                socket,
                pinger.as_ref().map_or(-1, |pinger| pinger.socket),
                server,
            ]
            .map(|fd| libc::pollfd {
                fd,
                events: libc::POLLIN,
                revents: 0,
            });
            let wait = ((next - uptime()) * 1000.0).clamp(0.0, 1000.0) as i32;
            if libc::poll(ready.as_mut_ptr(), ready.len() as libc::nfds_t, wait) < 0 && failed() {
                return;
            }
            if ready[1].revents != 0 {
                pinger.iter_mut().for_each(Pinger::receive);
            }
            if ready[2].revents != 0 {
                let mut client: libc::sockaddr_un = std::mem::zeroed();
                let mut size = size_of::<libc::sockaddr_un>() as u32;
                let mut byte = [0u8; 1];
                let mut body: Option<String> = None;
                while libc::recvfrom(
                    server,
                    byte.as_mut_ptr().cast(),
                    1,
                    libc::MSG_DONTWAIT,
                    (&raw mut client).cast(),
                    &mut size,
                ) >= 0
                {
                    let body = body.get_or_insert_with(|| {
                        if reload(&mut seen, &mut router, &mut game) || router.uplink.is_empty() {
                            router.follow(false);
                        }
                        router.attach();
                        if live.link.is_none() {
                            live.link = Nl80211::open();
                        }
                        live_json(&router, &mut live)
                    });
                    libc::sendto(
                        server,
                        body.as_ptr().cast(),
                        body.len(),
                        libc::MSG_DONTWAIT,
                        (&raw const client).cast(),
                        size,
                    );
                    size = size_of::<libc::sockaddr_un>() as u32;
                }
            }
            let size = if ready[0].revents == 0 {
                0
            } else {
                libc::recv(
                    socket,
                    frame.as_mut_ptr().cast(),
                    frame.len(),
                    libc::MSG_DONTWAIT,
                )
            };
            if size < 0 && failed() {
                return;
            }
            if let Some(request) = dhcp_request(&frame[..size.max(0) as usize]) {
                if let Some(name) = &request.name {
                    remember(&request.mac, name);
                }
                let now = uptime();
                joined.retain(|_, at| now - *at < 60.0);
                if request.joining && !joined.contains_key(&request.mac) && nearby(&request.mac) {
                    joined.insert(request.mac, now);
                    flash_until = now + 0.9;
                    next = 0.0;
                }
            }
            let now = uptime();
            if now >= next {
                while libc::waitpid(-1, std::ptr::null_mut(), libc::WNOHANG) > 0 {}
                reload(&mut seen, &mut router, &mut game);
                router.follow(false);
                if let Some(pinger) = pinger.as_mut().filter(|_| now - pinged >= 0.9) {
                    pinged = now;
                    let gateway = router.route.as_ref().map(|(_, gateway)| *gateway);
                    pinger.tick(
                        gateway.filter(|ip| !ip.is_unspecified()),
                        game,
                        &router.uplink,
                    );
                }
                refresh(&router, now < flash_until);
                next = now + 1.0;
            }
        }
    }
}

fn reload(
    seen: &mut Vec<(u64, u64, i64, i64)>,
    router: &mut Router,
    game: &mut Option<Ipv4Addr>,
) -> bool {
    let stamp = config_stamp();
    if stamp == *seen {
        return false;
    }
    *seen = stamp;
    *router = Router::configured();
    *game = game_target();
    true
}

fn internet() -> Option<bool> {
    let now = uptime() as u64;
    let cached = read(&state("internet"));
    let mut fields = cached.split_whitespace();
    let checked: u64 = fields
        .next()
        .and_then(|value| value.parse().ok())
        .unwrap_or(0);
    let reach = fields.next().and_then(|value| value.parse().ok());
    let age = now.saturating_sub(checked);
    if reach.is_none() || age >= 30 {
        if age >= 90 {
            let _ = fs::remove_dir(state("checking"));
        }
        if fs::create_dir(state("checking")).is_ok() {
            if let Ok(me) = std::env::current_exe() {
                let _ = Command::new(me)
                    .arg("check")
                    .stdin(Stdio::null())
                    .stdout(Stdio::null())
                    .stderr(Stdio::null())
                    .spawn();
            }
        }
    }
    reach
}

fn check() {
    let reach = ["1.1.1.1:53", "8.8.8.8:53", "77.88.8.8:53"]
        .iter()
        .any(|target| {
            TcpStream::connect_timeout(&target.parse().unwrap(), Duration::from_secs(2)).is_ok()
        });
    save("internet", &format!("{} {reach}", uptime() as u64));
    let _ = fs::remove_dir(state("checking"));
}

struct Router {
    mode: &'static str,
    lit: bool,
    wireless: Vec<Section>,
    ports: Vec<Section>,
    route: Option<(String, Ipv4Addr)>,
    bridge: HashMap<String, u16>,
    fdb: Vec<Fdb>,
    uplink: String,
}

fn config_stamp() -> Vec<(u64, u64, i64, i64)> {
    CONFIGS
        .iter()
        .chain([&GAME])
        .map(|path| {
            fs::metadata(path).map_or((0, 0, 0, 0), |meta| {
                (meta.ino(), meta.size(), meta.mtime(), meta.mtime_nsec())
            })
        })
        .collect()
}

impl Router {
    fn read() -> Router {
        let mut router = Router::configured();
        router.follow(true);
        router
    }

    fn configured() -> Router {
        let [xiaoqiang, port_map, wireless] = CONFIGS;
        let common = uci(xiaoqiang)
            .into_iter()
            .find(|section| section.name == "common");
        let setting = |key: &str| common.as_ref().map_or("", |section| section.get(key));
        let lit = setting("BLUE_LED") != "0";
        let mode = match setting("NETMODE") {
            "wifiapmode" => "repeater",
            "lanapmode" => "ap",
            _ => "router",
        };
        let port_map = uci(port_map);
        let order = port_map
            .iter()
            .find(|section| section.name == "settings")
            .map(|section| section.get("ports").to_string())
            .unwrap_or_default();
        let mut ports = Vec::new();
        let mut rest = port_map;
        for id in order.split_whitespace() {
            if let Some(at) = rest
                .iter()
                .position(|section| section.kind == "port" && section.name == id)
            {
                ports.push(rest.swap_remove(at));
            }
        }
        Router {
            mode,
            lit,
            wireless: uci(wireless),
            ports,
            route: None,
            bridge: HashMap::new(),
            fdb: Vec::new(),
            uplink: String::new(),
        }
    }

    fn attach(&mut self) {
        self.bridge = bridge_ports();
        self.fdb = fdb();
    }

    fn follow(&mut self, ports: bool) {
        self.route = default_route();
        if ports || self.mode == "ap" {
            self.attach();
        }
        self.uplink = self
            .find_uplink()
            .filter(|name| is_iface(name))
            .unwrap_or_default();
    }

    fn find_uplink(&self) -> Option<String> {
        match self.mode {
            "repeater" => {
                let stations: Vec<&str> = self
                    .wireless
                    .iter()
                    .filter(|s| {
                        s.kind == "wifi-iface"
                            && s.get("mode") == "sta"
                            && is_iface(s.get("ifname"))
                    })
                    .map(|s| s.get("ifname"))
                    .collect();
                stations
                    .iter()
                    .find(|name| sys(name, "operstate") == "up")
                    .or(stations.first())
                    .map(|name| name.to_string())
            }
            "router" => self.route.as_ref().map(|(device, _)| device.clone()),
            _ => {
                let mac = mac_of(self.route.as_ref()?.1)?;
                let port = self.fdb.iter().find(|entry| entry.mac == mac)?.port;
                self.bridge
                    .iter()
                    .find(|(_, &number)| number == port)
                    .map(|(name, _)| name.clone())
            }
        }
    }

    fn radio(&self, name: &str) -> Option<&Section> {
        radio(&self.wireless, name)
    }
}

fn uplink_link(router: &Router) -> (bool, Link) {
    let station = if router.mode == "repeater" && !router.uplink.is_empty() {
        link(&router.uplink)
    } else {
        Link::default()
    };
    let linked = !router.uplink.is_empty()
        && match router.mode {
            "repeater" => station.associated,
            "router" => true,
            _ => sys(&router.uplink, "carrier") == "1",
        };
    (linked, station)
}

fn nearby(mac: &str) -> bool {
    let router = Router::read();
    let uplink = router.bridge.get(&router.uplink).copied();
    router
        .fdb
        .iter()
        .any(|entry| !entry.local && mac_text(&entry.mac) == mac && Some(entry.port) != uplink)
}

fn radio<'a>(wireless: &'a [Section], name: &str) -> Option<&'a Section> {
    wireless
        .iter()
        .find(|section| section.kind == "wifi-device" && section.name == name)
}

fn access_points(wireless: &[Section]) -> Vec<&Section> {
    wireless
        .iter()
        .filter(|s| {
            s.kind == "wifi-iface"
                && s.get("mode") == "ap"
                && s.get("network") == "lan"
                && !s.name.starts_with("bh_")
        })
        .collect()
}

fn survey(report: &str) -> Vec<String> {
    report
        .lines()
        .take_while(|line| !line.contains("Channel Statistics"))
        .filter_map(|line| {
            let (frequency, rest) = line.split_once(')')?;
            let channel: u32 = frequency.split_once('(')?.1.trim().parse().ok()?;
            let fields: Vec<&str> = rest.split_whitespace().collect();
            let networks: u32 = fields.first()?.parse().ok()?;
            let load: u32 = fields.get(4)?.parse().ok()?;
            Some(format!("[{channel},{networks},{load}]"))
        })
        .collect()
}

fn scan() {
    let wireless = uci("/etc/config/wireless");
    let mut seen = Vec::new();
    let mut bands = Vec::new();
    for section in access_points(&wireless) {
        let name = section.get("ifname");
        let band = band_of(radio(&wireless, section.get("device")));
        if band.is_empty() || !is_iface(name) || seen.contains(&band) {
            continue;
        }
        seen.push(band);
        let state = run("/usr/sbin/iwpriv", &[name, "get_acs_state"]);
        let scanning = state
            .split_once(':')
            .is_some_and(|(_, value)| value.trim() != "0");
        bands.push(format!(
            "{{\"band\":{},\"scanning\":{scanning},\"channels\":[{}]}}",
            json(band),
            survey(&run("/usr/sbin/wifitool", &[name, "acsreport"])).join(",")
        ));
    }
    respond(
        "200 OK",
        "application/json",
        &format!("{{\"bands\":[{}]}}", bands.join(",")),
    );
}

fn json(text: &str) -> String {
    let mut out = String::from("\"");
    for c in text.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            c if u32::from(c) < 0x20 => {
                let _ = write!(out, "\\u{:04x}", u32::from(c));
            }
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

fn or_null<T: Display>(value: Option<T>) -> String {
    value.map_or_else(|| "null".to_string(), |value| value.to_string())
}

fn ping() -> Option<String> {
    let age = fs::metadata(state("ping"))
        .ok()?
        .modified()
        .ok()?
        .elapsed()
        .ok()?;
    if age.as_secs() >= 5 {
        return None;
    }
    let tenths = |value: &str, scale: f64| {
        value
            .parse::<f64>()
            .map_or("null".to_string(), |value| format!("{:.1}", value / scale))
    };
    let parts: Vec<String> = read(&state("ping"))
        .lines()
        .filter_map(|line| match line.split(' ').collect::<Vec<_>>()[..] {
            ["game", "null", ..] => Some("\"game\":null".to_string()),
            [name @ ("gateway" | "internet" | "game"), target, latest, middle, jitter, lost, count] => {
                Some(format!(
                    "{}:{{\"ip\":{},\"latest\":{},\"median\":{},\"jitter\":{},\"loss\":{},\"samples\":{}}}",
                    json(name),
                    target.parse::<Ipv4Addr>().map_or("null".to_string(), |ip| json(&ip.to_string())),
                    tenths(latest, 1000.0),
                    tenths(middle, 1000.0),
                    tenths(jitter, 1000.0),
                    tenths(lost, 10.0),
                    number(count)
                ))
            }
            ["bloat", calm, busy, count] => Some(format!(
                "\"bloat\":{{\"idle\":{},\"loaded\":{},\"samples\":{}}}",
                tenths(calm, 1000.0),
                tenths(busy, 1000.0),
                number(count)
            )),
            _ => None,
        })
        .collect();
    Some(format!("{{{}}}", parts.join(",")))
}

#[derive(Default)]
struct Live {
    link: Option<Nl80211>,
    firmware: Option<String>,
    sensors: Vec<(String, Option<i64>)>,
    turn: usize,
}

impl Live {
    fn temperature(&mut self) -> Option<i64> {
        if self.sensors.is_empty() {
            self.sensors = fs::read_dir("/sys/class/thermal")
                .into_iter()
                .flatten()
                .flatten()
                .map(|entry| (format!("{}/temp", entry.path().display()), None))
                .collect();
        }
        let stale = self.sensors.iter().any(|(_, value)| value.is_none());
        let count = self.sensors.len().max(1);
        self.turn += 1;
        for (at, (path, value)) in self.sensors.iter_mut().enumerate() {
            if stale || at == self.turn % count {
                *value = read(path).trim().parse().ok();
            }
        }
        self.sensors.iter().filter_map(|(_, value)| *value).max()
    }
}

fn live_json(router: &Router, live: &mut Live) -> String {
    let bytes = |name: &str| {
        counters(name).map_or_else(
            || "\"rx\":null,\"tx\":null".to_string(),
            |(rx, tx)| format!("\"rx\":{rx},\"tx\":{tx}"),
        )
    };
    let mut out = String::new();

    let _ = write!(
        out,
        "{{\"mode\":{},\"uptime\":{}",
        json(router.mode),
        uptime()
    );
    let firmware = live.firmware.get_or_insert_with(|| {
        uci("/usr/share/xiaoqiang/xiaoqiang_version")
            .into_iter()
            .find_map(|section| section.options.get("ROM").cloned())
            .unwrap_or_default()
    });
    let _ = write!(out, ",\"firmware\":{}", json(firmware));

    let cpu: Vec<u64> = read("/proc/stat")
        .lines()
        .next()
        .unwrap_or("")
        .split_whitespace()
        .skip(1)
        .take(8)
        .filter_map(|value| value.parse().ok())
        .collect();
    let _ = write!(
        out,
        ",\"cpu\":[{},{}]",
        cpu.iter().sum::<u64>(),
        cpu.get(3).unwrap_or(&0) + cpu.get(4).unwrap_or(&0)
    );

    let meminfo = read("/proc/meminfo");
    let memory = |key: &str| {
        meminfo.lines().find_map(|line| {
            line.strip_prefix(key)?
                .split_whitespace()
                .next()?
                .parse::<u64>()
                .ok()
        })
    };
    let _ = write!(
        out,
        ",\"memory\":[{},{}]",
        or_null(memory("MemTotal:")),
        or_null(memory("MemAvailable:"))
    );

    let hottest = live.temperature();
    let _ = write!(
        out,
        ",\"temp\":{}",
        or_null(hottest.map(|value| format!("{:.1}", value as f64 / 1000.0)))
    );

    let mut disk: libc::statvfs = unsafe { std::mem::zeroed() };
    let storage = (unsafe { libc::statvfs(c"/data".as_ptr(), &mut disk) } == 0).then(|| {
        let kb = |blocks: libc::fsblkcnt_t| blocks * disk.f_frsize / 1024;
        format!(
            "[{},{}]",
            kb(disk.f_blocks - disk.f_bfree),
            kb(disk.f_bavail)
        )
    });
    let _ = write!(out, ",\"storage\":{}", or_null(storage));
    let _ = write!(out, ",\"ping\":{}", or_null(ping()));

    let wan_port = router
        .ports
        .iter()
        .position(|port| port.get("service") == "wan")
        .map_or(0, |at| at + 1);
    let uplink_port = router
        .ports
        .iter()
        .position(|port| port.get("ifname") == router.uplink)
        .map_or(0, |at| at + 1);
    let (linked, station) = uplink_link(router);
    let (channel, band) = station.mhz.map_or((0, ""), channel_of);
    let sta_section = router
        .wireless
        .iter()
        .find(|section| section.kind == "wifi-iface" && section.get("ifname") == router.uplink);
    let network = if station.network.is_empty() {
        sta_section
            .map_or("", |section| section.get("ssid"))
            .to_string()
    } else {
        station.network.clone()
    };
    let band = if band.is_empty() {
        band_of(sta_section.and_then(|section| router.radio(section.get("device"))))
    } else {
        band
    };
    let route_device = router
        .route
        .as_ref()
        .map(|(device, _)| device.as_str())
        .unwrap_or("");
    let _ = write!(
        out,
        ",\"uplink\":{{\"iface\":{},\"up\":{linked},{},\"network\":{},\"channel\":{},\"band\":{},\"signal\":{},\"rate\":{},\"ip\":{},\"gateway\":{},\"port\":{}}}",
        json(&router.uplink),
        bytes(&router.uplink),
        json(&network),
        or_null((channel > 0).then_some(channel)),
        json(band),
        or_null(station.signal),
        or_null(station.rate),
        json(&address(route_device).map(|ip| ip.to_string()).unwrap_or_default()),
        json(&router.route.as_ref().map(|(_, gateway)| gateway.to_string()).unwrap_or_default()),
        if router.mode == "router" { wan_port } else { uplink_port }
    );
    let _ = write!(
        out,
        ",\"internet\":{}",
        or_null(if linked { internet() } else { Some(false) })
    );

    let signature: String = router
        .ports
        .iter()
        .map(|port| match sys(port.get("ifname"), "carrier").as_str() {
            "1" => '1',
            "0" => '0',
            _ => 'x',
        })
        .collect();
    let speed = speeds(&signature);
    let known = names();
    let label = |mac: &str| {
        known
            .get(mac)
            .map_or_else(|| "null".to_string(), |name| json(name))
    };
    let mut found = Vec::new();
    let ports: Vec<String> = router
        .ports
        .iter()
        .enumerate()
        .map(|(at, port)| {
            let name = port.get("ifname");
            let up = signature.as_bytes()[at] == b'1';
            let attached: Vec<&Fdb> = match router.bridge.get(name) {
                Some(&number) if up => router
                    .fdb
                    .iter()
                    .filter(|entry| !entry.local && entry.port == number)
                    .collect(),
                _ => Vec::new(),
            };
            let devices = attached.len();
            if at + 1 != wan_port && at + 1 != uplink_port {
                for entry in attached {
                    let mac = mac_text(&entry.mac);
                    found.push(format!(
                        "{{\"mac\":{},\"name\":{},\"link\":\"wired\",\"port\":{at}}}",
                        json(&mac),
                        label(&mac)
                    ));
                }
            }
            format!(
                "{{\"label\":{},\"link\":{up},\"devices\":{devices},\"speed\":{},{},\"wan\":{},\"uplink\":{}}}",
                json(port.get("label")),
                or_null(if up { speed.get(&format!("LAN{}", port.name)).copied().filter(|&value| value > 0) } else { None }),
                bytes(name),
                at + 1 == wan_port,
                at + 1 == uplink_port
            )
        })
        .collect();
    let _ = write!(out, ",\"ports\":[{}]", ports.join(","));

    let mut networks: Vec<(&'static str, String)> = access_points(&router.wireless)
        .iter()
        .map(|section| {
            let radio = router.radio(section.get("device"));
            let on = section.get("disabled") != "1"
                && radio.is_none_or(|radio| radio.get("disabled") != "1");
            let band = band_of(radio);
            let iface = section.get("ifname");
            let clients = if is_iface(iface) {
                stations(&mut live.link, iface)
            } else {
                Vec::new()
            };
            for station in &clients {
                found.push(format!(
                    "{{\"mac\":{},\"name\":{},\"link\":\"wifi\",\"band\":{},\"rx\":{},\"tx\":{}}}",
                    json(&station.mac),
                    label(&station.mac),
                    json(band),
                    station.rx,
                    station.tx
                ));
            }
            (
                band,
                format!(
                    "{{\"band\":{},\"name\":{},\"on\":{on},\"clients\":{}}}",
                    json(band),
                    json(section.get("ssid")),
                    clients.len()
                ),
            )
        })
        .collect();
    networks.sort_by_key(|(band, _)| *band != "2.4 GHz");
    let _ = write!(
        out,
        ",\"wifi\":[{}],\"devices\":[{}]}}",
        networks
            .into_iter()
            .map(|(_, body)| body)
            .collect::<Vec<_>>()
            .join(","),
        found.join(",")
    );

    out
}

fn unix_address(name: &[u8]) -> (libc::sockaddr_un, u32) {
    let mut address: libc::sockaddr_un = unsafe { std::mem::zeroed() };
    address.sun_family = libc::AF_UNIX as libc::sa_family_t;
    for (slot, byte) in address.sun_path.iter_mut().zip(name) {
        *slot = *byte as libc::c_char;
    }
    (
        address,
        (size_of::<libc::sa_family_t>() + name.len()) as u32,
    )
}

fn ask_listener() -> Option<String> {
    let socket = unsafe { libc::socket(libc::AF_UNIX, libc::SOCK_DGRAM | libc::SOCK_CLOEXEC, 0) };
    if socket < 0 {
        return None;
    }
    let (listener, length) = unix_address(LISTENER);
    let (own, own_length) = unix_address(b"");
    let wait = libc::timeval {
        tv_sec: 0,
        tv_usec: 200_000,
    };
    let mut buffer = vec![0u8; 1 << 16];
    let got = unsafe {
        libc::setsockopt(
            socket,
            libc::SOL_SOCKET,
            libc::SO_RCVTIMEO,
            (&raw const wait).cast(),
            size_of::<libc::timeval>() as u32,
        );
        let asked = libc::bind(socket, (&raw const own).cast(), own_length) == 0
            && libc::sendto(
                socket,
                [0u8].as_ptr().cast(),
                1,
                libc::MSG_DONTWAIT,
                (&raw const listener).cast(),
                length,
            ) == 1;
        let got = if asked {
            libc::recv(socket, buffer.as_mut_ptr().cast(), buffer.len(), 0)
        } else {
            -1
        };
        libc::close(socket);
        got
    };
    buffer.truncate(usize::try_from(got).ok().filter(|&got| got > 0)?);
    String::from_utf8(buffer).ok()
}

fn serve() {
    let body = ask_listener().unwrap_or_else(|| {
        live_json(
            &Router::read(),
            &mut Live {
                link: Nl80211::open(),
                ..Live::default()
            },
        )
    });
    respond("200 OK", "application/json", &body);
}

fn respond(status: &str, kind: &str, body: &str) {
    let mut stdout = std::io::stdout().lock();
    let _ = write!(
        stdout,
        "Status: {status}\r\nContent-Type: {kind}\r\nCache-Control: no-store\r\n\r\n{body}\n"
    );
}

fn signed_in() -> bool {
    let token = std::env::var("RD08_TOKEN").unwrap_or_default();
    if token.is_empty() || token.len() > 64 || !token.bytes().all(|b| b.is_ascii_alphanumeric()) {
        return false;
    }
    let luci = uci("/etc/config/luci");
    let sauth = luci.iter().find(|section| section.name == "sauth");
    let setting = |key: &str, fallback: &str| {
        sauth
            .map(|section| section.get(key))
            .filter(|value| !value.is_empty())
            .unwrap_or(fallback)
            .to_string()
    };
    let lifetime: u64 = setting("sessiontime", "3600").parse().unwrap_or(3600);
    let Ok(meta) = fs::metadata(format!(
        "{}/{token}",
        setting("sessionpath", "/tmp/luci-sessions")
    )) else {
        return false;
    };
    meta.is_file()
        && meta.uid() == 0
        && meta
            .modified()
            .ok()
            .and_then(|time| time.elapsed().ok())
            .is_some_and(|age| age.as_secs() < lifetime)
}

fn uci_batch(commands: &str) {
    let Ok(mut child) = Command::new("/sbin/uci")
        .arg("batch")
        .env("PATH", PATH)
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
    else {
        return;
    };
    if let Some(mut input) = child.stdin.take() {
        let _ = input.write_all(commands.as_bytes());
    }
    let _ = child.wait();
}

struct Rule {
    on: bool,
    color: String,
    rhythm: String,
}

fn fallback(event: &str) -> Rule {
    let (color, rhythm) = match event {
        "firmware" => ("orange", "fast"),
        "uplink" => ("orange", "steady"),
        "internet" => ("orange", "slow"),
        "signal" => ("both", "double"),
        "device" => ("white", "flash"),
        _ => ("white", "steady"),
    };
    Rule {
        on: true,
        color: color.to_string(),
        rhythm: rhythm.to_string(),
    }
}

fn valid(event: &str, color: &str, rhythm: &str) -> bool {
    ["white", "orange", "both"].contains(&color)
        && match event {
            "device" => rhythm == "flash",
            "signal" | "normal" => {
                ["steady", "slow", "fast", "double", "traffic"].contains(&rhythm)
            }
            _ => ["steady", "slow", "fast", "double"].contains(&rhythm),
        }
}

fn rules() -> Vec<(&'static str, Rule)> {
    let saved = read(LIGHTS);
    EVENTS
        .iter()
        .map(|&event| {
            let rule = saved.lines().find_map(|line| {
                let fields: Vec<&str> = line.split_whitespace().collect();
                let [name, on, color, rhythm] = fields[..] else {
                    return None;
                };
                (name == event && ["0", "1"].contains(&on) && valid(event, color, rhythm)).then(
                    || Rule {
                        on: on == "1",
                        color: color.to_string(),
                        rhythm: rhythm.to_string(),
                    },
                )
            });
            (event, rule.unwrap_or_else(|| fallback(event)))
        })
        .collect()
}

fn drive(led: &str, rhythm: &str, uplink: &str) {
    let write = |file: &str, value: &str| {
        let _ = fs::write(format!("/sys/class/leds/{led}/{file}"), value);
    };
    let blink = |on: &str, off: &str| {
        write("trigger", "timer");
        write("delay_on", on);
        write("delay_off", off);
    };
    let pattern = |repeat: &str, steps: &str| {
        write("trigger", "pattern");
        write("repeat", repeat);
        write("pattern", steps);
    };
    match rhythm {
        "slow" => blink("1000", "1000"),
        "fast" => blink("200", "200"),
        "double" => pattern("-1", "255 120 255 0 0 150 0 0 255 120 255 0 0 1100 0 0"),
        "flash" => pattern("3", "255 150 255 0 0 150 0 0"),
        "traffic" if is_iface(uplink) => {
            write("trigger", "netdev");
            write("device_name", uplink);
            for flag in ["link", "rx", "tx"] {
                write(flag, "1");
            }
        }
        "dark" => {
            write("trigger", "none");
            write("brightness", "0");
        }
        _ => {
            write("trigger", "none");
            write("brightness", "255");
        }
    }
}

fn paint(look: &str) {
    let Ok(lock) = fs::File::create(state("led.lock")) else {
        return;
    };
    unsafe { libc::flock(lock.as_raw_fd(), libc::LOCK_EX) };
    if read(&state("led-look")) == look {
        return;
    }
    let mut parts = look.split(' ');
    let color = parts.next().unwrap_or("");
    let rhythm = parts.next().unwrap_or("dark");
    let uplink = parts.next().unwrap_or("");
    for led in ["white", "orange"] {
        let lit = color == led || color == "both";
        drive(led, if lit { rhythm } else { "dark" }, uplink);
    }
    save("led-look", look);
}

fn weak(signal: Option<i32>) -> bool {
    let flag = state("led-weak");
    let was = Path::new(&flag).exists();
    let now = signal.is_some_and(|dbm| dbm < if was { WEAK + 3 } else { WEAK });
    if now && !was {
        save("led-weak", "");
    } else if !now && was {
        let _ = fs::remove_file(&flag);
    }
    now
}

fn decide(router: &Router, flash: bool) -> Option<(&'static str, String)> {
    let stock = read(&state("led-state"));
    let stock = stock.trim();
    if !router.lit || !(stock.is_empty() || OWNED.contains(&stock)) {
        return None;
    }
    let shape = |color: &str, rhythm: &str| {
        let uplink = if rhythm == "traffic" {
            router.uplink.as_str()
        } else {
            ""
        };
        format!("{color} {rhythm} {uplink}").trim_end().to_string()
    };
    let preview = read(&state("led-preview"));
    if let [until, color, rhythm] = preview.split_whitespace().collect::<Vec<_>>()[..] {
        if until.parse::<f64>().is_ok_and(|until| until > uptime()) {
            return Some(("preview", shape(color, rhythm)));
        }
    }
    let (linked, station) = uplink_link(router);
    let weak = weak(station.signal.filter(|_| linked));
    let active = |event: &str| match event {
        "firmware" => stock == "sys_ota",
        "uplink" => !linked,
        "internet" => internet() == Some(false),
        "signal" => weak,
        "device" => flash,
        _ => true,
    };
    rules()
        .into_iter()
        .find(|(event, rule)| *event == "normal" || rule.on && active(event))
        .map(|(event, rule)| {
            let look = if rule.on {
                shape(&rule.color, &rule.rhythm)
            } else {
                "dark".to_string()
            };
            (event, look)
        })
}

fn refresh(router: &Router, flash: bool) -> Option<&'static str> {
    let shown = decide(router, flash);
    match &shown {
        Some((_, look)) => paint(look),
        None => {
            let _ = fs::remove_file(state("led-look"));
        }
    }
    shown.map(|(event, _)| event)
}

fn led(stock: &str) {
    if !stock.is_empty() && stock.bytes().all(|b| b.is_ascii_lowercase() || b == b'_') {
        save("led-state", stock);
    }
    refresh(&Router::read(), false);
}

fn install_hooks() {
    if !Path::new(STOCK_XQLED).exists() && fs::copy(XQLED, STOCK_XQLED).is_err() {
        return;
    }
    let Ok(me) = std::env::current_exe() else {
        return;
    };
    let me = me.display();
    let current = uci(XQLED);
    let has = |name: &str, key: &str, value: &str| {
        current
            .iter()
            .any(|section| section.name == name && section.get(key) == value)
    };
    let mut batch = String::new();
    for func in uci(STOCK_XQLED) {
        let name = func.name.as_str();
        let stock = func.get("action");
        if !SYS_STATES.contains(&name) || stock.is_empty() {
            continue;
        }
        let hook = format!("rd08_{name}");
        let (command, action) = if OWNED.contains(&name) {
            (
                format!("{me} led {name} || for a in {stock}; do do_action $a; done"),
                hook.clone(),
            )
        } else {
            (format!("{me} led {name}"), format!("{hook} {stock}"))
        };
        if !has(&hook, "command", &command) {
            let _ = write!(
                batch,
                "set xqled.{hook}=action\nset xqled.{hook}.command='{command}'\n"
            );
        }
        if !has(name, "action", &action) {
            let _ = writeln!(batch, "set xqled.{name}.action='{action}'");
        }
    }
    for old in ["led_white_traffic", "led_orange_traffic"] {
        if current.iter().any(|section| section.name == old) {
            let _ = writeln!(batch, "delete xqled.{old}");
        }
    }
    if !batch.is_empty() {
        batch.push_str("commit xqled\n");
        uci_batch(&batch);
    }
}

fn light() {
    let post = std::env::var("REQUEST_METHOD").as_deref() == Ok("POST");
    if post {
        let query = std::env::var("QUERY_STRING").unwrap_or_default();
        let field = |key: &str| {
            query
                .split('&')
                .find_map(|pair| pair.strip_prefix(key)?.strip_prefix('='))
                .unwrap_or("")
        };
        let refuse = || respond("400 Bad Request", "application/json", "{\"code\":400}");
        let show = field("show");
        if show.is_empty() {
            let mut lines = String::new();
            for event in EVENTS {
                let mut parts = field(event).split('.');
                let on = parts.next().unwrap_or("");
                let color = parts.next().unwrap_or("");
                let rhythm = if event == "device" {
                    "flash"
                } else {
                    parts.next().unwrap_or("")
                };
                if !["0", "1"].contains(&on) || !valid(event, color, rhythm) {
                    return refuse();
                }
                let _ = writeln!(lines, "{event} {on} {color} {rhythm}");
            }
            let temp = format!("{LIGHTS}.{}", std::process::id());
            if fs::write(&temp, lines).is_err() || fs::rename(&temp, LIGHTS).is_err() {
                return respond(
                    "500 Internal Server Error",
                    "application/json",
                    "{\"code\":500}",
                );
            }
            install_hooks();
        } else {
            let color = field("color");
            let rhythm = if show == "device" {
                "flash"
            } else {
                field("rhythm")
            };
            if !EVENTS.contains(&show) || !valid(show, color, rhythm) {
                return refuse();
            }
            save(
                "led-preview",
                &format!("{:.1} {color} {rhythm}", uptime() + 5.0),
            );
        }
    }
    let router = Router::read();
    let now = if post {
        refresh(&router, false)
    } else {
        decide(&router, false).map(|(event, _)| event)
    };
    let rules: Vec<String> = rules()
        .iter()
        .map(|(event, rule)| {
            format!(
                "\"{event}\":{{\"on\":{},\"color\":{},\"rhythm\":{}}}",
                rule.on,
                json(&rule.color),
                json(&rule.rhythm)
            )
        })
        .collect();
    respond(
        "200 OK",
        "application/json",
        &format!(
            "{{\"rules\":{{{}}},\"now\":{}}}",
            rules.join(","),
            or_null(now.map(json))
        ),
    );
}

fn public(ip: Ipv4Addr) -> bool {
    let [first, second, ..] = ip.octets();
    !(ip.is_private()
        || ip.is_loopback()
        || ip.is_link_local()
        || ip.is_multicast()
        || ip.is_broadcast()
        || first == 0
        || first >= 240
        || first == 100 && second & 0xc0 == 64)
}

fn game_target() -> Option<Ipv4Addr> {
    read(GAME).trim().parse().ok().filter(|&ip| public(ip))
}

fn flows() -> HashMap<(Ipv4Addr, Ipv4Addr, u16), (u16, u64, u64)> {
    read(CONNTRACK)
        .lines()
        .filter(|line| line.starts_with("ipv4 ") && line.contains(" udp "))
        .filter_map(|line| {
            let (mut src, mut dst, mut sport, mut dport) = (None, None, None, None);
            let (mut packets, mut bytes) = (0, 0);
            for (key, value) in line.split(' ').filter_map(|field| field.split_once('=')) {
                match key {
                    "src" if src.is_none() => src = value.parse::<Ipv4Addr>().ok(),
                    "dst" if dst.is_none() => dst = value.parse::<Ipv4Addr>().ok(),
                    "sport" if sport.is_none() => sport = value.parse::<u16>().ok(),
                    "dport" if dport.is_none() => dport = value.parse::<u16>().ok(),
                    "packets" => packets += number(value),
                    "bytes" => bytes += number(value),
                    _ => {}
                }
            }
            let (device, server, port) = (src?, dst?, dport?);
            (device.is_private()
                && public(server)
                && !QUIET_PORTS.iter().any(|quiet| quiet.contains(&port)))
            .then(|| ((device, server, sport.unwrap_or(0)), (port, packets, bytes)))
        })
        .collect()
}

fn game() {
    if std::env::var("REQUEST_METHOD").as_deref() == Ok("POST") {
        let query = std::env::var("QUERY_STRING").unwrap_or_default();
        let value = query
            .split('&')
            .find_map(|pair| pair.strip_prefix("ip="))
            .unwrap_or("");
        let saved = if value.is_empty() {
            fs::remove_file(GAME).is_ok() || !Path::new(GAME).exists()
        } else {
            match value.parse::<Ipv4Addr>().ok().filter(|&ip| public(ip)) {
                Some(ip) => {
                    let temp = format!("{GAME}.{}", std::process::id());
                    fs::write(&temp, format!("{ip}\n")).is_ok() && fs::rename(&temp, GAME).is_ok()
                }
                None => {
                    return respond("400 Bad Request", "application/json", "{\"code\":400}");
                }
            }
        };
        if !saved {
            return respond(
                "500 Internal Server Error",
                "application/json",
                "{\"code\":500}",
            );
        }
        return respond(
            "200 OK",
            "application/json",
            &format!(
                "{{\"target\":{}}}",
                or_null(game_target().map(|ip| json(&ip.to_string())))
            ),
        );
    }
    let started = uptime();
    let before = flows();
    let socket = icmp_socket();
    let id = std::process::id() as u16;
    let mut servers: Vec<Ipv4Addr> = before.keys().map(|&(_, server, _)| server).collect();
    servers.sort_unstable();
    servers.dedup();
    servers.truncate(32);
    if let Some(socket) = socket {
        for (seq, &server) in servers.iter().enumerate() {
            echo(socket, id, seq as u16, server);
        }
    }
    let mut rtts: HashMap<Ipv4Addr, u32> = HashMap::new();
    loop {
        let left = DETECT_SECONDS - (uptime() - started);
        if left <= 0.0 {
            break;
        }
        let Some(socket) = socket else {
            std::thread::sleep(Duration::from_secs_f64(left));
            break;
        };
        let mut ready = libc::pollfd {
            fd: socket,
            events: libc::POLLIN,
            revents: 0,
        };
        unsafe { libc::poll(&mut ready, 1, (left * 1000.0).ceil() as i32) };
        for (source, seq, rtt) in replies(socket, id) {
            if servers.get(usize::from(seq)) == Some(&source) {
                rtts.entry(source).or_insert(rtt);
            }
        }
    }
    let seconds = uptime() - started;
    let arp = read("/proc/net/arp");
    let mac = |ip: Ipv4Addr| {
        arp.lines()
            .map(|line| line.split_whitespace().collect::<Vec<_>>())
            .find(|fields| fields.len() > 3 && fields[0] == ip.to_string())
            .map(|fields| fields[3].to_uppercase())
    };
    let mut found: Vec<(f64, u64, Ipv4Addr, u16, Ipv4Addr)> = flows()
        .into_iter()
        .filter_map(|(key, (port, packets, bytes))| {
            let (_, was_packets, was_bytes) = before.get(&key)?;
            let sent = packets.checked_sub(*was_packets).filter(|&sent| sent > 0)?;
            let size = bytes.saturating_sub(*was_bytes) / sent;
            let rate = sent as f64 / seconds;
            (rate >= GAME_RATE && size <= GAME_PACKET).then_some((rate, size, key.1, port, key.0))
        })
        .collect();
    found.sort_by(|a, b| b.0.total_cmp(&a.0));
    let mut listed: Vec<Ipv4Addr> = Vec::new();
    let rows: Vec<String> =
        found
            .into_iter()
            .filter(|row| {
                let fresh = !listed.contains(&row.2);
                listed.push(row.2);
                fresh
            })
            .take(5)
            .map(|(rate, size, server, port, device)| {
                format!(
                "{{\"ip\":{},\"port\":{port},\"mac\":{},\"rate\":{},\"size\":{size},\"rtt\":{}}}",
                json(&server.to_string()),
                or_null(mac(device).map(|mac| json(&mac))),
                rate.round(),
                or_null(rtts.get(&server).map(|rtt| format!("{:.1}", f64::from(*rtt) / 1000.0)))
            )
            })
            .collect();
    respond(
        "200 OK",
        "application/json",
        &format!(
            "{{\"target\":{},\"found\":[{}]}}",
            or_null(game_target().map(|ip| json(&ip.to_string()))),
            rows.join(",")
        ),
    );
}

fn reset() {
    if std::env::var("REQUEST_METHOD").as_deref() != Ok("POST") {
        return respond(
            "405 Method Not Allowed",
            "application/json",
            "{\"code\":405}",
        );
    }
    let output = match Command::new(SOFT_RESET)
        .env("PATH", PATH)
        .stdin(Stdio::null())
        .output()
    {
        Ok(output) if output.status.success() => output,
        Ok(output) => {
            let reason = String::from_utf8_lossy(&output.stderr);
            return respond(
                "500 Internal Server Error",
                "application/json",
                &format!("{{\"code\":500,\"msg\":{}}}", json(reason.trim())),
            );
        }
        Err(_) => {
            return respond(
                "500 Internal Server Error",
                "application/json",
                "{\"code\":500}",
            )
        }
    };
    let text = String::from_utf8_lossy(&output.stdout);
    let field = |key: &str| {
        text.lines()
            .find_map(|line| line.strip_prefix(key)?.strip_prefix('='))
            .unwrap_or("")
    };
    let _ = Command::new("/bin/sh")
        .args(["-c", "sleep 3; reboot"])
        .env("PATH", PATH)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .process_group(0)
        .spawn();
    respond(
        "200 OK",
        "application/json",
        &format!(
            "{{\"ssid\":{},\"ssid5\":{},\"ip\":{}}}",
            json(field("ssid")),
            json(field("ssid5")),
            json(field("ip"))
        ),
    );
}

fn record() {
    if let Ok(program) = std::env::current_exe() {
        let _ = Command::new(program)
            .arg("listen")
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .process_group(0)
            .spawn();
    }
    let mut router = Router::configured();
    router.follow(false);
    if router.mode == "router" {
        tally();
    }
    let Some((rx, tx)) = counters(&router.uplink) else {
        return;
    };
    let previous = read(&state("history"));
    let mut lines: Vec<&str> = previous.lines().collect();
    let line = format!("{} {} {rx} {tx}", epoch(), router.uplink);
    lines.push(&line);
    let start = lines.len().saturating_sub(HISTORY);
    save("history", &(lines[start..].join("\n") + "\n"));
}

fn epoch() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |time| time.as_secs())
}

fn local_time() -> Option<u64> {
    let now = epoch();
    if now < CLOCK_SET {
        return None;
    }
    std::env::set_var("TZ", read("/etc/TZ").trim());
    let mut local: libc::tm = unsafe { std::mem::zeroed() };
    unsafe { libc::localtime_r(&(now as i64), &mut local) };
    Some(now.saturating_add_signed(local.tm_gmtoff))
}

fn kib(bytes: u64) -> u32 {
    u32::try_from(bytes.div_ceil(1024)).unwrap_or(u32::MAX)
}

fn number(text: &str) -> u64 {
    text.parse().unwrap_or(0)
}

fn hosts() -> Vec<(String, String, u64, u64)> {
    let mut found: Vec<(String, String, u64, u64)> = Vec::new();
    let mut mac = String::new();
    for line in run("/bin/ubus", &["call", "trafficd", "hw"]).lines() {
        let Some((key, value)) = line.trim().split_once(": ") else {
            continue;
        };
        let value = value.trim_end_matches(',').trim_matches('"');
        let key = key.trim_matches('"');
        match key {
            "hw" if is_mac(value) => mac = value.to_uppercase(),
            "ip" if !mac.is_empty() => found.push((mac.clone(), value.to_string(), 0, 0)),
            "rx_bytes" | "tx_bytes" => {
                if let Some((_, _, rx, tx)) = found.last_mut() {
                    *if key == "rx_bytes" { rx } else { tx } = number(value);
                }
            }
            _ => {}
        }
    }
    found
}

fn pack(mac: &[u8; 6], day: u16, down: u32, up: u32) -> [u8; 16] {
    let mut out = [0; 16];
    out[..6].copy_from_slice(mac);
    out[6..8].copy_from_slice(&day.to_le_bytes());
    out[8..12].copy_from_slice(&down.to_le_bytes());
    out[12..].copy_from_slice(&up.to_le_bytes());
    out
}

fn unpack(record: &[u8; 16]) -> ([u8; 6], u16, u32, u32) {
    let word = |at: usize| u32::from_le_bytes(record[at..at + 4].try_into().unwrap());
    (
        record[..6].try_into().unwrap(),
        u16::from_le_bytes([record[6], record[7]]),
        word(8),
        word(12),
    )
}

fn append(records: &[u8]) -> bool {
    let Ok(mut file) = fs::OpenOptions::new().create(true).append(true).open(USAGE) else {
        return false;
    };
    let size = file.metadata().map_or(0, |meta| meta.len());
    if size % 16 != 0 {
        let _ = file.set_len(size - size % 16);
    }
    file.write_all(records).is_ok()
}

fn compact(today: u16) {
    let mut merged: HashMap<([u8; 6], u16), (u32, u32)> = HashMap::new();
    for record in fs::read(USAGE).unwrap_or_default().as_chunks::<16>().0 {
        let (mac, day, down, up) = unpack(record);
        if day <= today && today - day < USAGE_DAYS {
            let sum = merged.entry((mac, day)).or_default();
            *sum = (sum.0.saturating_add(down), sum.1.saturating_add(up));
        }
    }
    let mut rows: Vec<_> = merged.into_iter().collect();
    rows.sort_unstable_by_key(|&((mac, day), _)| (std::cmp::Reverse(day), mac));
    rows.truncate(USAGE_RECORDS);
    let body: Vec<u8> = rows
        .iter()
        .flat_map(|((mac, day), (down, up))| pack(mac, *day, *down, *up))
        .collect();
    let temp = format!("{USAGE}.new");
    if fs::write(&temp, body).is_ok() {
        let _ = fs::rename(&temp, USAGE);
    }
}

fn tally() {
    let Some(now) = local_time() else {
        return;
    };
    let hour = now / 3600;
    let saved = read(&state("usage"));
    let mut lines = saved.lines();
    let mut since = lines.next().map_or(hour, number);
    let mut pending: HashMap<String, (u64, u64)> = HashMap::new();
    let mut last: HashMap<String, (u64, u64, u64)> = HashMap::new();
    for line in lines {
        match line.split(' ').collect::<Vec<_>>()[..] {
            [mac, down, up] => {
                pending.insert(mac.to_string(), (number(down), number(up)));
            }
            [mac, ip, rx, tx, seen] if hour - number(seen).min(hour) < 24 => {
                last.insert(
                    format!("{mac} {ip}"),
                    (number(rx), number(tx), number(seen)),
                );
            }
            _ => {}
        }
    }
    for (mac, ip, rx, tx) in hosts() {
        let key = format!("{mac} {ip}");
        // A new entry may carry counters from before it was listed, so it only sets a baseline.
        let (down, up) = last.get(&key).map_or((0, 0), |&(was_rx, was_tx, _)| {
            (
                rx.checked_sub(was_rx).unwrap_or(rx),
                tx.checked_sub(was_tx).unwrap_or(tx),
            )
        });
        if down + up > 0 {
            let sum = pending.entry(mac).or_default();
            *sum = (sum.0 + down, sum.1 + up);
        }
        last.insert(key, (rx, tx, hour));
    }
    if hour != since {
        let day = (since / 24) as u16;
        let records: Vec<u8> = pending
            .iter()
            .filter_map(|(mac, &(down, up))| Some(pack(&mac_bytes(mac)?, day, kib(down), kib(up))))
            .flatten()
            .collect();
        if records.is_empty() || append(&records) {
            pending.clear();
            if hour / 24 != since / 24 {
                compact((hour / 24) as u16);
            }
            since = hour;
        }
    }
    let mut out = format!("{since}\n");
    for (mac, (down, up)) in &pending {
        let _ = writeln!(out, "{mac} {down} {up}");
    }
    for (key, (rx, tx, seen)) in &last {
        let _ = writeln!(out, "{key} {rx} {tx} {seen}");
    }
    save("usage", &out);
}

fn usage() {
    let today = (local_time().unwrap_or_else(epoch) / 86400) as u16;
    let mut sums: HashMap<[u8; 6], [u64; 6]> = HashMap::new();
    let mut first: Option<u16> = None;
    let mut add = |mac: [u8; 6], day: u16, down: u64, up: u64| {
        if day > today || today - day >= USAGE_DAYS {
            return;
        }
        first = Some(first.map_or(day, |first| first.min(day)));
        let row = sums.entry(mac).or_default();
        for (at, span) in SPANS.iter().enumerate() {
            if today - day < *span {
                row[at] += down;
                row[at + 3] += up;
            }
        }
    };
    for record in fs::read(USAGE).unwrap_or_default().as_chunks::<16>().0 {
        let (mac, day, down, up) = unpack(record);
        add(mac, day, down.into(), up.into());
    }
    let saved = read(&state("usage"));
    let mut lines = saved.lines();
    if let Some(hour) = lines.next().map(number) {
        for line in lines {
            if let [mac, down, up] = line.split(' ').collect::<Vec<_>>()[..] {
                if let Some(mac) = mac_bytes(mac) {
                    add(
                        mac,
                        (hour / 24) as u16,
                        kib(number(down)).into(),
                        kib(number(up)).into(),
                    );
                }
            }
        }
    }
    let known = names();
    let mut rows: Vec<_> = sums.into_iter().collect();
    rows.sort_unstable_by_key(|(_, row)| std::cmp::Reverse(row[2] + row[5]));
    let devices: Vec<String> = rows
        .iter()
        .map(|(mac, row)| {
            let mac = mac_text(mac);
            format!(
                "{{\"mac\":{},\"name\":{},\"down\":[{},{},{}],\"up\":[{},{},{}]}}",
                json(&mac),
                or_null(known.get(&mac).map(|name| json(name))),
                row[0],
                row[1],
                row[2],
                row[3],
                row[4],
                row[5]
            )
        })
        .collect();
    respond(
        "200 OK",
        "application/json",
        &format!(
            "{{\"today\":{today},\"since\":{},\"devices\":[{}]}}",
            or_null(first),
            devices.join(",")
        ),
    );
}

fn yield_cpu(background: bool) {
    unsafe {
        libc::setpriority(libc::PRIO_PROCESS, 0, 19);
        if background {
            // musl's sched_setscheduler() is a stub that returns ENOSYS.
            let idle: libc::sched_param = std::mem::zeroed();
            libc::syscall(
                libc::SYS_sched_setscheduler,
                0_i64,
                i64::from(libc::SCHED_IDLE),
                &raw const idle,
            );
            libc::syscall(libc::SYS_ioprio_set, 1_i64, 0_i64, 3_i64 << 13);
        }
    }
}

fn main() {
    let _ = fs::create_dir_all(STATE);
    let task = std::env::args().nth(1);
    yield_cpu(task.is_some());
    match task.as_deref() {
        Some("record") => record(),
        Some("listen") => listen(),
        Some("check") => check(),
        Some("led") => led(&std::env::args().nth(2).unwrap_or_default()),
        _ if !signed_in() => respond("401 Unauthorized", "application/json", "{\"code\":401}"),
        _ => match std::env::var("RD08_VIEW").as_deref() {
            Ok("scan") => scan(),
            Ok("history") => respond("200 OK", "text/plain", read(&state("history")).trim_end()),
            Ok("light") => light(),
            Ok("reset") => reset(),
            Ok("usage") => usage(),
            Ok("game") => game(),
            _ => serve(),
        },
    }
}

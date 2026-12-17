// Decodes raw Ethernet frames for the packet viewer. Pure functions; never throws on bad input.

const hex = (n, w = 2) => n.toString(16).padStart(w, "0");

function u8(f, i) {
  if (i < 0 || i >= f.length) throw new RangeError("short frame");
  return f[i];
}
const u16 = (f, i) => (u8(f, i) << 8) | u8(f, i + 1);
const u32 = (f, i) => u16(f, i) * 65536 + u16(f, i + 2);
const mac = (f, i) => Array.from({ length: 6 }, (_, k) => hex(u8(f, i + k))).join(":");
const ip4 = (f, i) => `${u8(f, i)}.${u8(f, i + 1)}.${u8(f, i + 2)}.${u8(f, i + 3)}`;

function ip6(f, i) {
  const g = Array.from({ length: 8 }, (_, k) => u16(f, i + 2 * k));
  let best = -1, bestLen = 0;
  for (let s = 0; s < 8;) {
    if (g[s]) { s++; continue; }
    let e = s;
    while (e < 8 && !g[e]) e++;
    if (e - s > bestLen) { best = s; bestLen = e - s; }
    s = e;
  }
  const h = (x) => x.toString(16);
  if (bestLen < 2) return g.map(h).join(":");
  return `${g.slice(0, best).map(h).join(":")}::${g.slice(best + bestLen).map(h).join(":")}`;
}

// Printable text of f[s, e); CR and LF are kept, everything else unprintable becomes ".".
function str(f, s, e, max = 400) {
  let out = "";
  for (let i = s; i < Math.min(e, f.length, s + max); i++) {
    const c = f[i];
    out += c === 10 || c === 13 || (c >= 32 && c < 127) ? String.fromCharCode(c) : ".";
  }
  return out;
}
const firstLine = (text) => text.split(/\r\n|\n|\r/)[0];

function add(p, f, name, fields, start, end) {
  p.layers.push({ name, fields: fields.map(([k, v]) => [k, String(v)]), start, end: Math.min(end, f.length) });
}
function truncated(p, name) {
  p.protocol = name;
  p.info = `[Truncated ${name}]`;
}

const ETHERTYPES = { 0x0800: "IPv4", 0x0806: "ARP", 0x86dd: "IPv6", 0x8100: "VLAN" };
const IP_PROTOCOLS = { 1: "ICMP", 2: "IGMP", 6: "TCP", 17: "UDP", 58: "ICMPv6" };

export function decode(frame) {
  const p = { protocol: "Ethernet", source: "", destination: "", info: "", layers: [], ports: [], addrs: [] };
  try {
    ethernet(frame instanceof Uint8Array ? frame : new Uint8Array(frame), p);
  } catch { /* keep what was decoded so far */ }
  if (!p.info) p.info = "[Malformed packet]";
  return p;
}

function ethernet(f, p) {
  if (f.length < 14) return truncated(p, "Ethernet");
  p.source = mac(f, 6);
  p.destination = mac(f, 0);
  let type = u16(f, 12), off = 14;
  const fields = [["Destination", p.destination], ["Source", p.source]];
  if (type === 0x8100 && f.length >= 18) {
    fields.push(["VLAN ID", u16(f, 14) & 0xfff]);
    type = u16(f, 16);
    off = 18;
  }
  fields.push(["Type", `${ETHERTYPES[type] || "Unknown"} (0x${hex(type, 4)})`]);
  add(p, f, "Ethernet", fields, 0, off);
  p.info = `Ethertype 0x${hex(type, 4)}`;
  if (type === 0x0806) arp(f, p, off);
  else if (type === 0x0800) ipv4(f, p, off);
  else if (type === 0x86dd) ipv6(f, p, off);
}

function arp(f, p, o) {
  p.protocol = "ARP";
  if (f.length - o < 28) return truncated(p, "ARP");
  const op = u16(f, o + 6);
  const standard = u8(f, o + 4) === 6 && u8(f, o + 5) === 4;
  p.info = `Opcode ${op}`;
  if (!standard) return add(p, f, "ARP", [["Opcode", op]], o, o + 8);
  const sha = mac(f, o + 8), spa = ip4(f, o + 14), tha = mac(f, o + 18), tpa = ip4(f, o + 24);
  p.addrs.push(spa, tpa);
  add(p, f, "ARP", [
    ["Hardware type", `0x${hex(u16(f, o), 4)}`], ["Protocol type", `0x${hex(u16(f, o + 2), 4)}`],
    ["Opcode", `${op === 1 ? "request" : op === 2 ? "reply" : "other"} (${op})`],
    ["Sender MAC", sha], ["Sender IP", spa], ["Target MAC", tha], ["Target IP", tpa],
  ], o, o + 28);
  if (op === 1) p.info = `Who has ${tpa}? Tell ${spa}`;
  else if (op === 2) p.info = `${spa} is at ${sha}`;
}

function ipv4(f, p, o) {
  p.protocol = "IPv4";
  if (f.length - o < 20) return truncated(p, "IPv4");
  const ihl = Math.max(20, (u8(f, o) & 15) * 4), total = u16(f, o + 2), proto = u8(f, o + 9);
  const ttl = u8(f, o + 8), flags = u8(f, o + 6) >> 5, frag = u16(f, o + 6) & 0x1fff;
  const src = ip4(f, o + 12), dst = ip4(f, o + 16);
  const end = total >= ihl ? Math.min(f.length, o + total) : f.length;
  p.source = src;
  p.destination = dst;
  p.addrs.push(src, dst);
  add(p, f, "IPv4", [
    ["Version", 4], ["Header length", `${ihl} bytes`], ["Total length", total],
    ["Identification", `0x${hex(u16(f, o + 4), 4)}`],
    ["Flags", [flags & 2 ? "Don't fragment" : "", flags & 1 ? "More fragments" : ""].filter(Boolean).join(", ") || "none"],
    ["Fragment offset", frag * 8], ["Time to live", ttl],
    ["Protocol", `${IP_PROTOCOLS[proto] || "Unknown"} (${proto})`], ["Source", src], ["Destination", dst],
  ], o, o + ihl);
  p.info = `${src} → ${dst}`;
  if (frag) { p.info = `Fragmented IP protocol (proto=${proto}, off=${frag * 8})`; return; }
  transport(f, p, proto, o + ihl, end, ttl, false);
}

function ipv6(f, p, o) {
  p.protocol = "IPv6";
  if (f.length - o < 40) return truncated(p, "IPv6");
  const word = u32(f, o), plen = u16(f, o + 4), hop = u8(f, o + 7);
  let nh = u8(f, o + 6);
  const src = ip6(f, o + 8), dst = ip6(f, o + 24);
  const end = plen ? Math.min(f.length, o + 40 + plen) : f.length;
  p.source = src;
  p.destination = dst;
  p.addrs.push(src, dst);
  add(p, f, "IPv6", [
    ["Version", 6], ["Traffic class", `0x${hex((word >>> 20) & 0xff)}`], ["Flow label", `0x${hex(word & 0xfffff, 5)}`],
    ["Payload length", plen], ["Next header", `${IP_PROTOCOLS[nh] || "Other"} (${nh})`], ["Hop limit", hop],
    ["Source", src], ["Destination", dst],
  ], o, o + 40);
  p.info = `${src} → ${dst}`;
  let t = o + 40;
  while ((nh === 0 || nh === 43 || nh === 60) && t + 8 <= end) {
    const next = u8(f, t);
    t += (u8(f, t + 1) + 1) * 8;
    nh = next;
  }
  transport(f, p, nh, t, end, hop, true);
}

function transport(f, p, proto, o, end, ttl, v6) {
  if (proto === 6) tcp(f, p, o, end);
  else if (proto === 17) udp(f, p, o, end);
  else if (proto === 1 && !v6) icmp(f, p, o, end, ttl);
  else if (proto === 58 && v6) icmpv6(f, p, o, end, ttl);
  else if (proto !== 59) p.info = `${IP_PROTOCOLS[proto] || `Protocol ${proto}`}: ${p.source} → ${p.destination}`;
}

const ICMP_UNREACHABLE = {
  0: "Network unreachable", 1: "Host unreachable", 2: "Protocol unreachable", 3: "Port unreachable",
  4: "Fragmentation needed", 13: "Communication administratively prohibited",
};

function icmp(f, p, o, end, ttl) {
  p.protocol = "ICMP";
  if (end - o < 4) return truncated(p, "ICMP");
  const type = u8(f, o), code = u8(f, o + 1);
  const fields = [["Type", type], ["Code", code], ["Checksum", `0x${hex(u16(f, o + 2), 4)}`]];
  p.info = `Type ${type} Code ${code}`;
  if ((type === 0 || type === 8) && end - o >= 8) {
    const id = u16(f, o + 4), seq = u16(f, o + 6);
    fields.push(["Identifier", `0x${hex(id, 4)}`], ["Sequence number", seq]);
    p.info = `Echo (ping) ${type === 8 ? "request" : "reply"} id=0x${hex(id, 4)} seq=${seq} ttl=${ttl}`;
  } else if (type === 3) {
    p.info = `Destination unreachable (${ICMP_UNREACHABLE[code] || `code ${code}`})`;
  } else if (type === 11) p.info = code === 0 ? "Time-to-live exceeded in transit" : "Fragment reassembly time exceeded";
  else if (type === 5) p.info = "Redirect";
  add(p, f, "ICMP", fields, o, end);
}

function icmpv6(f, p, o, end, hop) {
  p.protocol = "ICMPv6";
  if (end - o < 4) return truncated(p, "ICMPv6");
  const type = u8(f, o), code = u8(f, o + 1);
  const fields = [["Type", type], ["Code", code], ["Checksum", `0x${hex(u16(f, o + 2), 4)}`]];
  p.info = `Type ${type} Code ${code}`;
  if ((type === 128 || type === 129) && end - o >= 8) {
    const id = u16(f, o + 4), seq = u16(f, o + 6);
    fields.push(["Identifier", `0x${hex(id, 4)}`], ["Sequence number", seq]);
    p.info = `Echo (ping) ${type === 128 ? "request" : "reply"} id=0x${hex(id, 4)} seq=${seq} hlim=${hop}`;
  } else if ((type === 135 || type === 136) && end - o >= 24) {
    const target = ip6(f, o + 8);
    fields.push(["Target address", target]);
    if (type === 135) {
      const from = end - o >= 32 && f[o + 24] === 1 ? ` from ${mac(f, o + 26)}` : "";
      p.info = `Neighbor Solicitation for ${target}${from}`;
    } else {
      const flags = f[o + 4];
      const names = [flags & 0x80 && "rtr", flags & 0x40 && "sol", flags & 0x20 && "ovr"].filter(Boolean);
      p.info = `Neighbor Advertisement ${target}${names.length ? ` (${names.join(", ")})` : ""}`;
    }
  } else if (type === 133) p.info = "Router Solicitation";
  else if (type === 134) p.info = "Router Advertisement";
  else if (type === 130) p.info = "Multicast Listener Query";
  else if (type === 131) p.info = "Multicast Listener Report";
  else if (type === 143) p.info = "Multicast Listener Report Message v2";
  else if (type === 1) p.info = "Destination unreachable";
  else if (type === 3) p.info = "Time exceeded";
  add(p, f, "ICMPv6", fields, o, end);
}

const TCP_FLAGS = [[0x01, "FIN"], [0x02, "SYN"], [0x04, "RST"], [0x08, "PSH"], [0x10, "ACK"], [0x20, "URG"]];

function tcp(f, p, o, end) {
  p.protocol = "TCP";
  if (end - o < 20) return truncated(p, "TCP");
  const sp = u16(f, o), dp = u16(f, o + 2), seq = u32(f, o + 4), ack = u32(f, o + 8);
  const hl = Math.max(20, (u8(f, o + 12) >> 4) * 4), flags = u8(f, o + 13), win = u16(f, o + 14);
  const s = Math.min(o + hl, end), len = end - s;
  const names = TCP_FLAGS.filter(([bit]) => flags & bit).map(([, n]) => n).join(", ") || "<None>";
  p.ports.push(sp, dp);
  add(p, f, "TCP", [
    ["Source port", sp], ["Destination port", dp], ["Sequence number", seq], ["Acknowledgment number", ack],
    ["Header length", `${hl} bytes`], ["Flags", `0x${hex(flags, 3)} (${names})`], ["Window", win], ["Payload", `${len} bytes`],
  ], o, s);
  p.info = `${sp} → ${dp} [${names}] Seq=${seq}${flags & 0x10 ? ` Ack=${ack}` : ""} Win=${win} Len=${len}`;
  if (len > 0) tcpApplication(f, p, sp, dp, s, end);
}

function tcpApplication(f, p, sp, dp, s, e) {
  const head = str(f, s, Math.min(e, s + 16));
  const port = (n) => sp === n || dp === n;
  if (/^(GET|POST|PUT|DELETE|HEAD|OPTIONS|PATCH|CONNECT|TRACE) /.test(head) || head.startsWith("HTTP/1.")) http(f, p, s, e);
  else if (e - s >= 5 && f[s] >= 20 && f[s] <= 23 && f[s + 1] === 3 && f[s + 2] <= 4) tls(f, p, s, e);
  else if (head.startsWith("SSH-") || port(22)) ssh(f, p, s, e);
  else if (port(23)) telnet(f, p, s, e);
  else if (port(21)) ftp(f, p, sp, s, e);
}

function http(f, p, s, e) {
  const lines = str(f, s, e, 2000).split(/\r\n|\n|\r/);
  const blank = lines.indexOf("");
  const head = lines.slice(0, blank < 0 ? undefined : blank).slice(0, 14);
  const first = head[0];
  p.protocol = "HTTP";
  p.info = first.slice(0, 120);
  add(p, f, "HTTP", [[first.startsWith("HTTP/") ? "Status line" : "Request line", first], ...head.slice(1).map((l) => ["Header", l])], s, e);
}

const TLS_VERSIONS = { 0x0300: "SSL 3.0", 0x0301: "TLS 1.0", 0x0302: "TLS 1.1", 0x0303: "TLS 1.2", 0x0304: "TLS 1.3" };
const TLS_TYPES = { 20: "Change Cipher Spec", 21: "Alert", 22: "Handshake", 23: "Application Data" };
const TLS_HANDSHAKES = { 1: "Client Hello", 2: "Server Hello", 4: "New Session Ticket", 11: "Certificate", 12: "Server Key Exchange", 14: "Server Hello Done", 16: "Client Key Exchange", 20: "Finished" };

function tls(f, p, s, e) {
  const type = f[s], version = u16(f, s + 1), len = u16(f, s + 3);
  const fields = [["Content type", `${TLS_TYPES[type]} (${type})`], ["Version", TLS_VERSIONS[version] || `0x${hex(version, 4)}`], ["Length", len]];
  p.protocol = "TLS";
  p.info = TLS_TYPES[type];
  if (type === 22 && e - s > 5) {
    const hs = f[s + 5];
    p.info = TLS_HANDSHAKES[hs] || "Handshake";
    fields.push(["Handshake type", `${p.info} (${hs})`]);
  } else if (type === 23) p.info = `Application Data (${len} bytes)`;
  add(p, f, "TLS", fields, s, e);
}

function ssh(f, p, s, e) {
  const text = str(f, s, e, 100);
  p.protocol = "SSH";
  if (text.startsWith("SSH-")) {
    const banner = firstLine(text);
    p.info = `Protocol (${banner})`;
    add(p, f, "SSH", [["Banner", banner]], s, e);
  } else {
    p.info = `Encrypted packet (len=${e - s})`;
    add(p, f, "SSH", [["Encrypted packet", `${e - s} bytes`]], s, e);
  }
}

function telnet(f, p, s, e) {
  p.protocol = "Telnet";
  const text = str(f, s, e, 80).replace(/[\r\n]+/g, " ").trim();
  p.info = f[s] === 255 ? "Telnet Command (IAC)" : `Telnet Data: ${text}`;
  add(p, f, "Telnet", [["Data", f[s] === 255 ? "Command" : text]], s, e);
}

function ftp(f, p, sp, s, e) {
  const line = firstLine(str(f, s, e, 200));
  const kind = sp === 21 ? "Response" : "Request";
  p.protocol = "FTP";
  p.info = `${kind}: ${line}`;
  add(p, f, "FTP", [[kind, line]], s, e);
}

function udp(f, p, o, end) {
  p.protocol = "UDP";
  if (end - o < 8) return truncated(p, "UDP");
  const sp = u16(f, o), dp = u16(f, o + 2), len = u16(f, o + 4);
  const e = len >= 8 ? Math.min(end, o + len) : end;
  p.ports.push(sp, dp);
  add(p, f, "UDP", [["Source port", sp], ["Destination port", dp], ["Length", len]], o, o + 8);
  p.info = `${sp} → ${dp} Len=${Math.max(0, len - 8)}`;
  const ports = [sp, dp];
  if (ports.includes(53)) dns(f, p, o + 8, e);
  else if ((sp === 67 || sp === 68) && (dp === 67 || dp === 68)) dhcp(f, p, o + 8, e);
}

const DNS_TYPES = { 1: "A", 2: "NS", 5: "CNAME", 6: "SOA", 12: "PTR", 15: "MX", 16: "TXT", 28: "AAAA", 33: "SRV", 255: "ANY" };
const DNS_RCODES = { 1: "Format error", 2: "Server failure", 3: "No such name", 4: "Not implemented", 5: "Refused" };

function dnsName(f, base, start) {
  const labels = [];
  let o = start, next = -1, hops = 0;
  for (;;) {
    const n = u8(f, o);
    if (n === 0) { o++; break; }
    if ((n & 0xc0) === 0xc0) {
      if (next < 0) next = o + 2;
      if (++hops > 10) throw new RangeError("dns loop");
      o = base + (((n & 0x3f) << 8) | u8(f, o + 1));
      continue;
    }
    u8(f, o + n);
    labels.push(str(f, o + 1, o + 1 + n, 63));
    o += n + 1;
  }
  return [labels.join(".") || "<Root>", next < 0 ? o : next];
}

function dns(f, p, s, e) {
  if (e - s < 12) return;
  const id = u16(f, s), flags = u16(f, s + 2), qd = u16(f, s + 4), an = u16(f, s + 6);
  const response = Boolean(flags & 0x8000), rcode = flags & 15;
  const fields = [["Transaction ID", `0x${hex(id, 4)}`], ["Type", response ? "Response" : "Query"], ["Questions", qd], ["Answer RRs", an]];
  p.protocol = "DNS";
  p.info = response ? "Standard query response" : "Standard query";
  let question = "";
  const answers = [];
  try {
    let o = s + 12;
    if (qd) {
      const [name, next] = dnsName(f, s, o);
      const type = DNS_TYPES[u16(f, next)] || `type ${u16(f, next)}`;
      question = `${type} ${name}`;
      fields.push(["Query", question]);
      o = next + 4;
    }
    for (let i = 0; i < Math.min(an, 10); i++) {
      const [name, next] = dnsName(f, s, o);
      const type = u16(f, next), rdlen = u16(f, next + 8), data = next + 10;
      let value = "";
      if (type === 1 && rdlen === 4) value = ip4(f, data);
      else if (type === 28 && rdlen === 16) value = ip6(f, data);
      else if (type === 2 || type === 5 || type === 12) value = dnsName(f, s, data)[0];
      const text = `${DNS_TYPES[type] || `type ${type}`} ${value}`.trim();
      answers.push(text);
      fields.push(["Answer", `${name} ${text}`]);
      o = data + rdlen;
    }
  } catch { /* partial DNS message */ }
  const tail = rcode ? [DNS_RCODES[rcode] || `rcode ${rcode}`] : answers;
  p.info = `${p.info}${question ? ` ${question}` : ""}${tail.length ? ` ${tail.join(", ")}` : ""}`;
  add(p, f, "DNS", fields, s, e);
}

const DHCP_TYPES = { 1: "Discover", 2: "Offer", 3: "Request", 4: "Decline", 5: "ACK", 6: "NAK", 7: "Release", 8: "Inform" };

function dhcp(f, p, s, e) {
  if (e - s < 240) return;
  const xid = u32(f, s + 4);
  const fields = [
    ["Message type", u8(f, s) === 1 ? "Boot Request" : "Boot Reply"], ["Transaction ID", `0x${hex(xid, 8)}`],
    ["Client IP", ip4(f, s + 12)], ["Your IP", ip4(f, s + 16)], ["Server IP", ip4(f, s + 20)], ["Client MAC", mac(f, s + 28)],
  ];
  let type = 0;
  try {
    for (let o = s + 240; o < e && f[o] !== 255;) {
      if (f[o] === 0) { o++; continue; }
      const code = u8(f, o), len = u8(f, o + 1);
      if (code === 53) type = u8(f, o + 2);
      else if (code === 12) fields.push(["Hostname", str(f, o + 2, o + 2 + len, 63)]);
      else if (code === 50 && len === 4) fields.push(["Requested IP", ip4(f, o + 2)]);
      o += 2 + len;
    }
  } catch { /* partial options */ }
  if (type) fields.splice(1, 0, ["DHCP message", DHCP_TYPES[type] || type]);
  p.protocol = "DHCP";
  p.info = `DHCP ${DHCP_TYPES[type] || "message"} - Transaction ID 0x${hex(xid, 8)}`;
  add(p, f, "DHCP", fields, s, e);
}

const PROTOCOL_NAMES = new Set(["ethernet", "arp", "ip", "ipv4", "ipv6", "icmp", "icmpv6", "tcp", "udp", "dns", "dhcp", "http", "tls", "ssh", "telnet", "ftp"]);

export function matches(packet, filterText) {
  for (const term of String(filterText || "").toLowerCase().split(/\s+/)) {
    if (!term) continue;
    let ok;
    if (PROTOCOL_NAMES.has(term)) {
      const name = term === "ip" ? "ipv4" : term;
      ok = packet.layers.some((l) => l.name.toLowerCase() === name);
    } else if (term.startsWith("ip:")) {
      const ip = term.slice(3);
      ok = [packet.source, packet.destination, ...(packet.addrs || [])].some((a) => a.toLowerCase() === ip);
    } else if (term.startsWith("port:")) {
      ok = (packet.ports || []).includes(Number(term.slice(5)));
    } else {
      ok = [packet.source, packet.destination, packet.info].some((s) => s.toLowerCase().includes(term));
    }
    if (!ok) return false;
  }
  return true;
}

// Classic pcap, little-endian, Ethernet link type. packets: [{time (ms), frame}]
export function toPcap(packets) {
  const size = packets.reduce((n, { frame }) => n + 16 + frame.length, 24);
  const out = new Uint8Array(size);
  const v = new DataView(out.buffer);
  v.setUint32(0, 0xa1b2c3d4, true);
  v.setUint16(4, 2, true);
  v.setUint16(6, 4, true);
  v.setUint32(16, 65535, true);
  v.setUint32(20, 1, true);
  let o = 24;
  for (const { time, frame } of packets) {
    v.setUint32(o, Math.floor(time / 1000), true);
    v.setUint32(o + 4, Math.round((time % 1000) * 1000), true);
    v.setUint32(o + 8, frame.length, true);
    v.setUint32(o + 12, frame.length, true);
    out.set(frame, o + 16);
    o += 16 + frame.length;
  }
  return out;
}

import assert from "node:assert/strict";
import { decode, matches, toPcap } from "../site/js/packets.js";

const flat = (x) => [x].flat(Infinity);
const bytes = (...parts) => Uint8Array.from(flat(parts));
const be16 = (n) => [n >> 8, n & 255];
const be32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const text = (s) => [...Buffer.from(s, "latin1")];
const mac = (s) => s.split(":").map((x) => parseInt(x, 16));
const ip = (s) => s.split(".").map(Number);

const A = "52:54:00:00:00:0a", B = "52:54:00:00:00:14", BCAST = "ff:ff:ff:ff:ff:ff";
const eth = (dst, src, type, body) => bytes(mac(dst), mac(src), be16(type), body);
const ipv4 = (proto, src, dst, body, ttl = 64) =>
  eth(B, A, 0x0800, [0x45, 0, be16(20 + flat(body).length), be16(1), be16(0x4000), ttl, proto, 0, 0, ip(src), ip(dst), body]);
const tcp = (sp, dp, flags, payload = [], seq = 1000, ack = 0) =>
  [be16(sp), be16(dp), be32(seq), be32(ack), 0x50, flags, be16(64240), 0, 0, 0, 0, payload];
const udp = (sp, dp, payload) => [be16(sp), be16(dp), be16(8 + flat(payload).length), 0, 0, payload];
const name = (n) => [...n.split(".").flatMap((l) => [l.length, text(l)]), 0].flat();
const ipv6 = (nh, body, hop = 64) =>
  eth(B, A, 0x86dd, [0x60, 0, 0, 0, be16(flat(body).length), nh, hop, Array(15).fill(0), 1, 0xfe, 0x80, Array(13).fill(0), 2, body]);

const frames = {
  arp: eth(BCAST, A, 0x0806, [be16(1), be16(0x0800), 6, 4, be16(1), mac(A), ip("10.0.0.20"), Array(6).fill(0), ip("10.0.0.10")]),
  icmp: ipv4(1, "10.0.0.20", "10.0.0.10", [8, 0, 0, 0, be16(0x1234), be16(7), text("data")]),
  icmpv6: ipv6(58, [128, 0, 0, 0, be16(5), be16(9)]),
  ipv6: ipv6(59, []),
  tcp: ipv4(6, "10.0.0.20", "10.0.0.10", tcp(43210, 80, 0x02)),
  udp: ipv4(17, "10.0.0.20", "10.0.0.10", udp(5000, 5001, text("hi"))),
  dns: ipv4(17, "10.0.0.20", "10.0.0.1", udp(40000, 53, [be16(0xbeef), be16(0x0100), be16(1), be16(0), be16(0), be16(0), name("www.lab.test"), be16(1), be16(1)])),
  dnsReply: ipv4(17, "10.0.0.1", "10.0.0.20", udp(53, 40000, [be16(0xbeef), be16(0x8180), be16(1), be16(1), be16(0), be16(0), name("www.lab.test"), be16(1), be16(1), 0xc0, 12, be16(1), be16(1), be32(60), be16(4), ip("10.0.0.5")])),
  dhcp: ipv4(17, "0.0.0.0", "255.255.255.255", udp(68, 67, [1, 1, 6, 0, be32(0xdeadbeef), Array(4).fill(0), Array(16).fill(0), mac(A), Array(10).fill(0), Array(192).fill(0), be32(0x63825363), 53, 1, 1, 255])),
  http: ipv4(6, "10.0.0.20", "10.0.0.10", tcp(43210, 80, 0x18, text("GET / HTTP/1.1\r\nHost: www.lab.test\r\n\r\n"))),
  tls: ipv4(6, "10.0.0.20", "10.0.0.10", tcp(43210, 443, 0x18, [22, 3, 1, be16(4), 1, 0, 0, 0])),
  ssh: ipv4(6, "10.0.0.20", "10.0.0.10", tcp(43210, 22, 0x18, text("SSH-2.0-OpenSSH_9.2\r\n"))),
  telnet: ipv4(6, "10.0.0.20", "10.0.0.10", tcp(43210, 23, 0x18, text("l"))),
  ftp: ipv4(6, "10.0.0.10", "10.0.0.20", tcp(21, 43210, 0x18, text("220 Welcome\r\n"))),
};

const expect = {
  arp: ["ARP", "Who has 10.0.0.10? Tell 10.0.0.20", A, BCAST],
  icmp: ["ICMP", "Echo (ping) request id=0x1234 seq=7 ttl=64", "10.0.0.20", "10.0.0.10"],
  icmpv6: ["ICMPv6", "Echo (ping) request id=0x0005 seq=9 hlim=64", "::1", "fe80::2"],
  ipv6: ["IPv6", "::1 → fe80::2"],
  tcp: ["TCP", "43210 → 80 [SYN] Seq=1000 Win=64240 Len=0"],
  udp: ["UDP", "5000 → 5001 Len=2"],
  dns: ["DNS", "Standard query A www.lab.test"],
  dnsReply: ["DNS", "Standard query response A www.lab.test A 10.0.0.5"],
  dhcp: ["DHCP", "DHCP Discover - Transaction ID 0xdeadbeef"],
  http: ["HTTP", "GET / HTTP/1.1"],
  tls: ["TLS", "Client Hello"],
  ssh: ["SSH", "Protocol (SSH-2.0-OpenSSH_9.2)"],
  telnet: ["Telnet", "Telnet Data: l"],
  ftp: ["FTP", "Response: 220 Welcome"],
};

for (const [key, [protocol, info, source, destination]] of Object.entries(expect)) {
  const p = decode(frames[key]);
  assert.equal(p.protocol, protocol, `${key} protocol`);
  assert.equal(p.info, info, `${key} info`);
  if (source) assert.equal(p.source, source, `${key} source`);
  if (destination) assert.equal(p.destination, destination, `${key} destination`);
  for (const l of p.layers) {
    assert.ok(l.start >= 0 && l.start <= l.end && l.end <= frames[key].length, `${key} ${l.name} offsets`);
    for (const [label, value] of l.fields) assert.ok(typeof label === "string" && typeof value === "string");
  }
}
assert.deepEqual(decode(frames.http).layers.map((l) => l.name), ["Ethernet", "IPv4", "TCP", "HTTP"]);
assert.equal(decode(frames.tcp).layers[2].start, 34);

// truncation at every length, plus garbage
for (const [key, frame] of Object.entries(frames)) {
  for (let n = 0; n <= frame.length; n++) {
    const p = decode(frame.subarray(0, n));
    assert.ok(typeof p.protocol === "string" && typeof p.info === "string" && Array.isArray(p.layers), `${key}/${n}`);
  }
}
for (let i = 0; i < 300; i++) {
  const junk = Uint8Array.from({ length: i % 120 }, () => Math.floor(Math.random() * 256));
  decode(junk);
  const base = Uint8Array.from(frames[Object.keys(frames)[i % 14]]);
  base[Math.floor(Math.random() * base.length)] = Math.floor(Math.random() * 256);
  decode(base);
}
assert.doesNotThrow(() => decode(null));
assert.doesNotThrow(() => decode(new Uint8Array(0)));

// filter
const d = Object.fromEntries(Object.entries(frames).map(([k, f]) => [k, decode(f)]));
assert.ok(matches(d.http, ""));
assert.ok(matches(d.http, "tcp") && matches(d.http, "http") && matches(d.http, "TCP http"));
assert.ok(!matches(d.tcp, "http") && !matches(d.http, "udp"));
assert.ok(matches(d.http, "ip:10.0.0.10") && !matches(d.http, "ip:10.0.0.11"));
assert.ok(matches(d.arp, "ip:10.0.0.20") && matches(d.arp, "arp"));
assert.ok(matches(d.http, "port:80") && !matches(d.http, "port:443"));
assert.ok(matches(d.dns, "WWW.LAB") && !matches(d.dns, "nothing"));
assert.ok(matches(d.http, "tcp port:80 GET") && !matches(d.http, "tcp port:81"));
assert.ok(matches(d.icmp, "icmp") && !matches(d.icmp, "icmpv6") && matches(d.icmpv6, "icmpv6"));

// pcap
const pcap = toPcap([{ time: 1700000000123, frame: frames.arp }, { time: 1700000001000, frame: frames.tcp }]);
assert.deepEqual([...pcap.subarray(0, 24)], [0xd4, 0xc3, 0xb2, 0xa1, 2, 0, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0xff, 0xff, 0, 0, 1, 0, 0, 0]);
const v = new DataView(pcap.buffer);
assert.equal(v.getUint32(24, true), 1700000000);
assert.equal(v.getUint32(28, true), 123000);
assert.equal(v.getUint32(32, true), frames.arp.length);
assert.equal(pcap.length, 24 + 16 + frames.arp.length + 16 + frames.tcp.length);
assert.deepEqual([...pcap.subarray(40, 40 + frames.arp.length)], [...frames.arp]);
assert.equal(toPcap([]).length, 24);

console.log("all packet tests passed");

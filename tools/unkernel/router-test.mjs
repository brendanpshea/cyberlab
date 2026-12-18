// Three machines: a (net1) - r (net1 + net2, two cards) - b (net2). Frames from r carry a port byte.
import { createKernel, openDisk, bundledBoot, loadKernelModule, bundledKernelUrl } from "/home/user/pithings/unkernel/js/node.ts";
const distro = process.env.DISTRO ?? "/root/.cache/unkernel/v0.3.0-261211-8c60aa6/alpine.erofs";
const module = await loadKernelModule(bundledKernelUrl);
const base = bundledBoot(module).cmdline;
const nets = { n1: [], n2: [] }; let frames = 0;
// a card: { vm, port (null = untagged single card), net }
const deliver = (from, frame) => { frames++; for (const c of nets[from.net]) if (c !== from && c.dev.k) c.dev.k.receiveFrame(c.port === null ? frame : Uint8Array.from([c.port, ...frame])); };
const machine = async (img, mac, cards) => {
  const dev = { mac: Uint8Array.from(mac), k: null, attach(k) { this.k = k; }, send(f) { const tagged = cards.length > 1; const c = list[tagged ? f[0] : 0]; if (c) deliver(c, tagged ? f.slice(1) : f.slice()); } };
  const list = cards.map((net, i) => { const c = { dev, net, port: cards.length > 1 ? i : null }; nets[net].push(c); return c; });
  return createKernel({ distro, memoryMiB: 128, net: dev, disks: [await openDisk(img)], cmdline: base + (cards.length > 1 ? ` kwnet.ports=${cards.length}` : "") + (process.env.OFFLOAD0 ? " kwnet.offload=0" : "") });
};
const t0 = performance.now();
const [a, r, b] = await Promise.all([machine("a.img", [2,0,0,0,1,1], ["n1"]), machine("r.img", [2,0,0,0,2,1], ["n1", "n2"]), machine("b.img", [2,0,0,0,3,1], ["n2"])]);
console.log("three machines ready ms", Math.round(performance.now() - t0));
const sh = async (vm, n, cmd) => { const t = performance.now(); const x = await vm.exec("sh", ["-c", cmd], { user: "root" }); console.log(`[${n}] ${Math.round(performance.now() - t)} ms: ${cmd.slice(0, 90)}\n    ` + (x.stdout + x.stderr).trim().split("\n").slice(-(+process.env.LINES || 6)).join("\n    ")); };
for (const c of process.argv.slice(2)) { const [n, ...rest] = c.split(":"); await sh({ a, r, b }[n], n, rest.join(":")); }
console.log("frames", frames); process.exit(0);

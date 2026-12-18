// Boots the disk image once and saves the running machine, so labs start in seconds.
//   node tools/make-snapshot.mjs [NAME]      (after split-disk.mjs; NAME is alpine or debian)
import fs from "node:fs";
import zlib from "node:zlib";
import { nodeVm, imageDir } from "./node-vm.mjs";
import { Agent } from "../site/js/agent.js";

const name = process.argv[2] ?? "alpine";
const outPath = `${imageDir(name)}/state.zst`;
const started = Date.now();
let console0 = "";
let vm;
const agent = new Agent((bytes) => vm.serial(1, bytes));
let agentReady;
const booted = new Promise((resolve) => { agentReady = resolve; });

vm = nodeVm({ fresh: true, image: name }, (message) => {
  if (message.type === "ready") vm.run();
  if (message.type !== "serial") return;
  if (message.port === 0) { const t = Buffer.from(message.data).toString(); console0 += t; process.stdout.write(t); }
  if (message.port === 1) { if (Buffer.from(message.data).includes("ready")) agentReady(); agent.receive(message.data); }
});

const timer = setTimeout(() => { console.error("\nBoot timed out"); process.exit(1); }, 900000);
await booted;
console.log(`\n[agent up after ${((Date.now() - started) / 1000).toFixed(1)}s]`);

const step = async (script) => {
  const { code, output } = await agent.run(script, 180);
  console.log(output);
  if (code !== 0) { console.error(`Failed with exit code ${code}`); process.exit(1); }
};
// Run common programs once, so the snapshot already has them in its disk cache.
await step(`
set -e
for m in virtio_net 8021q nf_tables nft_ct nft_chain_nat nft_masq; do modprobe $m; done
echo 3 > /proc/sys/vm/drop_caches
sudo -u student bash -lc 'ip addr; ls -la; ps aux; ss -tlnp; sudo id; grep -r x /etc/hosts; sed -n 1p /etc/passwd; awk 1 /etc/hostname; find /etc -maxdepth 1; nft --version; tcpdump --version; nc -h; dig -v; curl -V; ssh -V; nano --version; less -V; stat /; id; date; stty -a' >/dev/null 2>&1 </dev/null || true
ping -c1 127.0.0.1 >/dev/null
${name === "debian" ? `
systemctl is-system-running --wait || true
systemctl status >/dev/null; systemctl list-units >/dev/null; systemctl list-timers >/dev/null; systemctl cat cron >/dev/null
journalctl -n 20 >/dev/null; journalctl -u cron -n 5 >/dev/null
apt-cache policy figlet >/dev/null; apt-get -s install figlet >/dev/null 2>&1; apt list --installed >/dev/null 2>&1; dpkg -l >/dev/null; dpkg -S /bin/ls >/dev/null
ufw status >/dev/null 2>&1 || true` : "python3 -c 'import http.server, json, subprocess'"}
man -w ls >/dev/null
cat /sys/block/sda/queue/read_ahead_kb; ip -br addr; free -m; df -h /; uname -a
sync`);
// Zero the free memory so that the snapshot compresses well, without pushing out the cache.
await step(`
free=$(awk '/MemFree/ {print $2}' /proc/meminfo)
mkdir /run/zero; mount -t tmpfs -o size=$((free - 6000))k none /run/zero
cat /dev/zero > /run/zero/fill 2>/dev/null || true
umount /run/zero; rmdir /run/zero; free -m`);
await new Promise((r) => setTimeout(r, 1500));
await vm.stop();
const state = Buffer.from(await vm.save());
fs.writeFileSync(outPath, zlib.zstdCompressSync(state, {
  params: { [zlib.constants.ZSTD_c_compressionLevel]: 19 }, pledgedSrcSize: state.length,
}));
const mb = (n) => (n / 1e6).toFixed(1);
console.log(`Saved ${outPath}: ${mb(state.length)} MB, ${mb(fs.statSync(outPath).size)} MB compressed`);
clearTimeout(timer);
process.exit(0);

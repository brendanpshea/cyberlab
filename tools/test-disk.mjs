// Checks the empty second disk (/dev/sdb): it can be used, and saved work keeps what is on it.
//   node tools/test-disk.mjs [NAME]      NAME is alpine (the default) or debian
import { createVm } from "../site/js/vm-core.js";
import { nodeVm, vmParts } from "./node-vm.mjs";
import { V86 } from "v86";
import { Agent } from "../site/js/agent.js";

const name = process.argv[2] ?? "alpine";
if (!vmParts(name).disk2) { console.error(`The ${name} image here was made without a second disk. Rebuild it first.`); process.exit(1); }
function start(make) {
  let vm, up;
  const ready = new Promise((resolve) => { up = resolve; });
  const agent = new Agent((bytes) => vm.serial(1, bytes));
  vm = make((message) => {
    if (message.type === "ready") vm.run().then?.(up) ?? up();
    if (message.type === "serial" && message.port === 1) agent.receive(message.data);
  });
  const run = async (script) => {
    await ready;
    const { code, output } = await agent.run(script, 120);
    console.log(output.trim());
    if (code !== 0) { console.error(`FAILED (exit ${code}): ${script}`); process.exit(1); }
  };
  return { vm, run };
}

const first = start((emit) => nodeVm({ image: name }, emit));
await first.run(`set -e
[ "$(cat /sys/block/sdb/size)" -gt 0 ] && echo "sdb: $(( $(cat /sys/block/sdb/size) / 2048 )) MB"
cmp -n 1048576 /dev/sdb /dev/zero && echo "starts empty"
mkfs.ext4 -q -F /dev/sdb && mkdir -p /mnt/data && mount /dev/sdb /mnt/data
echo kept > /mnt/data/note; dd if=/dev/urandom of=/mnt/data/random bs=1M count=3 2>/dev/null
md5sum /mnt/data/random | cut -d' ' -f1 > /root/sum; sync; df -h /mnt/data | tail -1`);
await first.vm.stop();
const state = await first.vm.save();
const used = first.vm.emulator.v86.cpu.devices.ide.primary.slave.buffer.blocks.size;
console.log(`saved state ${(state.byteLength / 1e6).toFixed(1)} MB; the disk holds ${used} blocks of 64 KB`);
first.vm.destroy();

const second = start((emit) => createVm(V86, { ...vmParts(name), state: { buffer: state } }, emit));
await second.run(`set -e
grep -q kept /mnt/data/note && echo "file survived the save"
[ "$(md5sum /mnt/data/random | cut -d' ' -f1)" = "$(cat /root/sum)" ] && echo "3 MB of data intact"
umount /mnt/data && mount /dev/sdb /mnt/data && grep -q kept /mnt/data/note && echo "mounts again"
umount /mnt/data; dd if=/dev/zero of=/dev/sdb bs=1M 2>/dev/null || true; sync; echo wiped`);
const left = second.vm.emulator.v86.cpu.devices.ide.primary.slave.buffer.blocks.size;
if (left) { console.error(`FAILED: ${left} blocks still in memory after wiping the disk`); process.exit(1); }
console.log("wiping the disk frees its memory\nall disk tests passed");
process.exit(0);

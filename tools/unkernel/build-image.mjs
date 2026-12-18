// Builds the lab machine image for the unkernel engine: Alpine for 64-bit ARM with the lab packages.
// The work happens inside an unkernel machine, so this runs anywhere Node 24.20+ runs (no Linux needed).
//
//   UNKERNEL=/path/to/unkernel node tools/unkernel/build-image.mjs build/unkernel/lab.img
//
// UNKERNEL is a checkout of https://github.com/pithings/unkernel with our kernel built
// (see tools/unkernel/README.md). Package downloads come from dl-cdn.alpinelinux.org.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const sdkDir = process.env.UNKERNEL;
if (!sdkDir || !process.argv[2]) { console.error("usage: UNKERNEL=<checkout> node tools/unkernel/build-image.mjs <out.img> [base.erofs]"); process.exit(2); }
const entry = ["js/node.ts", "dist/node.mjs", "node.mjs"].map((f) => path.join(sdkDir, f)).find((f) => fs.existsSync(f));
const sdk = await import(pathToFileURL(entry).href);
const out = path.resolve(process.argv[2]);
const base = process.argv[3] || process.env.UNKERNEL_BASE;
const alpine = "v3.24";

const module = await sdk.loadKernelModule(sdk.bundledKernelUrl);
const fresh = !fs.existsSync(out);
if (fresh) { fs.mkdirSync(path.dirname(out), { recursive: true }); await sdk.createImageFromKwsparse(out, sdk.bundledBoot(module).datadisk); }
const net = sdk.fetchRoutes(undefined, { "dl-cdn.alpinelinux.org": "https://dl-cdn.alpinelinux.org" });
const vm = await sdk.createKernel({ distro: base || "alpine", memoryMiB: 1024, net, disks: [await sdk.openDisk(out)] });

async function run(cmd, input) {
  const t = performance.now();
  const r = await vm.exec("sh", ["-c", "set -e\n" + cmd], { user: "root", timeout: 3600000, input });
  const text = (r.stdout + r.stderr).trim().split("\n").slice(-8).join("\n");
  console.log(`[${((performance.now() - t) / 1000).toFixed(1)} s] ${cmd.trim().split("\n")[0].slice(0, 90)}${text ? "\n" + text : ""}`);
  if (r.exitCode) { console.error("failed with exit code " + r.exitCode); process.exit(1); }
}
const put = (file, text, mode = "644") => run(`mkdir -p ${path.posix.dirname(file)}; cat > ${file}; chmod ${mode} ${file}`, text);
const list = (name) => fs.readFileSync(path.join(root, "image", name), "utf8").split(/\s+/).filter(Boolean);

// --- packages
const skip = ["linux-virt", "linux-firmware-none", "syslinux"]; // the kernel and boot loader are the engine's
await run(`printf 'http://dl-cdn.alpinelinux.org/alpine/${alpine}/main\\nhttp://dl-cdn.alpinelinux.org/alpine/${alpine}/community\\n' > /etc/apk/repositories; apk update -q`);
await run(`apk del -q doas-sudo-shim doas 2>/dev/null || true
apk add -q --no-progress ${list("packages.txt").filter((p) => !skip.includes(p)).join(" ")}
rm -rf /var/lib/suricata/rules /var/lib/suricata/update /var/lib/suricata/*.rules`);

// --- our own files (the same ones the v86 image gets)
const files = path.join(root, "image/files");
for (const f of fs.readdirSync(files, { recursive: true })) {
  const full = path.join(files, f);
  if (fs.statSync(full).isFile() && !f.endsWith(".c")) await put("/" + f.split(path.sep).join("/"), fs.readFileSync(full, "utf8"), /sbin|init\.d/.test(f) ? "755" : "644");
}
// labseed: stir the bytes on standard input into the kernel's random pool
await put("/usr/local/sbin/labseed", `#!/usr/bin/python3
import fcntl, struct, sys
d = sys.stdin.buffer.read(512)
with open("/dev/urandom", "wb") as f:
    fcntl.ioctl(f, 0x40085203, struct.pack("ii", len(d) * 8, len(d)) + d)  # RNDADDENTROPY
    try: fcntl.ioctl(f, 0x5207)  # RNDRESEEDCRNG
    except OSError: pass
`, "755");

// --- small local package repository, so "apk add" works with no internet
await run(`apk add -q --virtual .build abuild
mkdir -p /srv/apk/aarch64; cd /srv/apk/aarch64
apk fetch -q -R ${list("repo-packages.txt").join(" ")}
openssl genrsa -out /root/lab.rsa 2048 2>/dev/null
openssl rsa -in /root/lab.rsa -pubout -out /etc/apk/keys/lab.rsa.pub 2>/dev/null
apk index -q --rewrite-arch aarch64 -o APKINDEX.tar.gz ./*.apk
abuild-sign -q -k /root/lab.rsa -p lab.rsa.pub APKINDEX.tar.gz
rm /root/lab.rsa; cd /
apk del -q .build
echo /srv/apk > /etc/apk/repositories
rm -rf /var/cache/apk/* /var/lib/apk/lists/*
apk update -q`);
await run(`python3 -m compileall -q /usr/lib/python3* || true; makewhatis /usr/share/man`);

// --- accounts
await run(`deluser --remove-home user 2>/dev/null || true
id student >/dev/null 2>&1 || adduser -D -s /bin/bash -G users student
adduser student wheel
echo 'student:student' | chpasswd
echo 'root:toor' | chpasswd
sed -i 's#^root:\\(.*\\):/bin/[a-z]*sh$#root:\\1:/bin/bash#' /etc/passwd
printf '%%wheel ALL=(ALL:ALL) ALL\\nstudent ALL=(ALL:ALL) NOPASSWD: ALL\\n' > /etc/sudoers.d/lab
chmod 440 /etc/sudoers.d/lab
for h in /root /home/student; do echo '[ -f /etc/profile ] && . /etc/profile' > $h/.bash_profile; echo '. /etc/profile.d/lab.sh' > $h/.bashrc; done
chown student:users /home/student/.bash*
: > /etc/motd`);

// --- containers: the same set-up as the v86 image, plus what this engine needs
// The root file system is itself an overlay, which podman's overlay driver cannot sit on, so
// containers use "vfs" (whole copies; fine for the small base image). The packages arrive
// without their setuid bits here, and podman without sudo needs them on newuidmap and newgidmap.
await run(`mkdir -p /usr/share/lab /etc/containers
f=$(wget -qO- http://dl-cdn.alpinelinux.org/alpine/${alpine}/releases/aarch64/latest-releases.yaml | grep -o 'alpine-minirootfs-[0-9.]*-aarch64.tar.gz' | head -n 1)
wget -qO /usr/share/lab/alpine.tar.gz http://dl-cdn.alpinelinux.org/alpine/${alpine}/releases/aarch64/$f
printf '[storage]\\ndriver = "vfs"\\n' > /etc/containers/storage.conf
# Containers that root starts would get a control group, which needs BPF, and this kernel has none.
# Without one, "sudo podman run" works, but limits such as --pids-limit do not.
printf '[containers]\\ncgroups = "disabled"\\n' > /etc/containers/containers.conf
chmod u+s /usr/bin/newuidmap /usr/bin/newgidmap`);

// --- the second, empty disk: the engine calls it wdc; labs call it /dev/sdb, as on v86.
// inotifyd makes /dev/sdb, /dev/sdb1 ... next to each wdc node the kernel makes or removes.
await put("/usr/local/sbin/labdisk", `#!/bin/sh
# Run by inotifyd: $1 is the event (n: made, d: deleted), $3 the name in /dev.
case "$3" in wdc*) ;; *) exit 0 ;; esac
to=/dev/sdb\${3#wdc}
rm -f "$to"
[ "$1" = d ] && exit 0
dev=$(cat /sys/class/block/$3/dev 2>/dev/null) || exit 0
mknod -m 660 "$to" b \${dev%:*} \${dev#*:} && chgrp disk "$to"
`, "755");
await put("/etc/local.d/labdisk.start", `#!/bin/sh
for d in /sys/class/block/wdc*; do [ -e "$d" ] && /usr/local/sbin/labdisk n /dev \${d##*/}; done
inotifyd /usr/local/sbin/labdisk /dev:nd </dev/null >/dev/null 2>&1 &
`, "755");
// LVM only accepts disk drivers that it knows; this engine's is kwblk.
await run(`sed -i 's/^devices {$/devices {\\n\\ttypes = [ "kwblk", 16 ]/' /etc/lvm/lvm.conf; grep -q kwblk /etc/lvm/lvm.conf`);

// --- start-up: the engine's own early set-up, then OpenRC as on any Alpine machine.
// "kwbox tty serve" is how the page opens terminals and runs checks.
await put("/etc/inittab", `::sysinit:/usr/lib/kw/rc
::sysinit:/etc/kw-binfmt.sh
::sysinit:/sbin/openrc sysinit
::sysinit:/sbin/openrc boot
::wait:/sbin/openrc default
::respawn:/usr/bin/kwbox tty serve
::ctrlaltdel:/sbin/reboot
::shutdown:/sbin/openrc shutdown
::shutdown:/usr/lib/kw/shutdown
`);
await run(`for s in devfs dmesg; do rc-update -q add $s sysinit; done
for s in sysctl hostname bootmisc syslog localmount labnet networking; do rc-update -q add $s boot; done
rc-update -q add killprocs shutdown
rc-update -q add crond default
rc-update -q add cgroups boot
echo 'student:100000:65536' > /etc/subuid
echo 'student:100000:65536' > /etc/subgid
printf '#!/bin/sh\\n# podman without sudo expects this\\nmount --make-rshared /\\n' > /etc/local.d/shared-root.start
chmod 755 /etc/local.d/shared-root.start
rc-update -q add local default
echo alpine > /etc/hostname
printf 'auto lo\\niface lo inet loopback\\n' > /etc/network/interfaces
printf '127.0.0.1\\tlocalhost\\n::1\\tlocalhost\\n' > /etc/hosts
: > /etc/resolv.conf
: > /etc/fstab
rm -f /etc/ssh/ssh_host_*
grep -q '^key_types_to_generate' /etc/conf.d/sshd || echo 'key_types_to_generate="ed25519"' >> /etc/conf.d/sshd
echo 'HostKey /etc/ssh/ssh_host_ed25519_key' > /etc/ssh/sshd_config.d/lab.conf
sync
# give freed blocks back, so that the packed image does not carry deleted files
for m in $(awk '$3=="ext4"{print $2}' /proc/mounts); do fstrim $m 2>/dev/null || true; done
df -h / | tail -1; sync`);

await vm.sync();
vm.write("poweroff\n");
await vm.exited;
console.log("image written: " + out);
process.exit(0);

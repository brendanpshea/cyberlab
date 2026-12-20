// Builds the Debian lab image for the unkernel engine: the engine's own Debian 13 for 64-bit ARM,
// plus systemd as the first process, the lab packages and the lab accounts. The same recipe as
// image/debian/setup.sh, run inside an unkernel machine, so it needs no Linux.
//
//   UNKERNEL=/path/to/unkernel node tools/unkernel/build-debian.mjs build/unkernel/debian.img debian.erofs
//
// debian.erofs is the Debian base image of the unkernel release (its distros.json names it).
// Package downloads come from deb.debian.org.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const sdkDir = process.env.UNKERNEL;
const [out, base] = [process.argv[2] && path.resolve(process.argv[2]), process.argv[3]];
if (!sdkDir || !out || !base) { console.error("usage: UNKERNEL=<checkout> node tools/unkernel/build-debian.mjs <out.img> <debian.erofs>"); process.exit(2); }
const entry = ["js/node.ts", "dist/node.mjs", "node.mjs"].map((f) => path.join(sdkDir, f)).find((f) => fs.existsSync(f));
const sdk = await import(pathToFileURL(entry).href);

const module = await sdk.loadKernelModule(sdk.bundledKernelUrl);
if (fs.existsSync(out)) fs.rmSync(out);
fs.mkdirSync(path.dirname(out), { recursive: true });
await sdk.createImageFromKwsparse(out, sdk.bundledBoot(module).datadisk);
const net = sdk.fetchRoutes(undefined, { "deb.debian.org": "https://deb.debian.org" });
const vm = await sdk.createKernel({ distro: base, memoryMiB: 1024, net, disks: [await sdk.openDisk(out)] });

async function run(cmd, input) {
  const t = performance.now();
  const r = await vm.exec("bash", ["-c", "set -e\nexport DEBIAN_FRONTEND=noninteractive LC_ALL=C\n" + cmd], { user: "root", timeout: 3600000, input });
  const text = (r.stdout + r.stderr).trim().split("\n").slice(-6).join("\n");
  console.log(`[${((performance.now() - t) / 1000).toFixed(1)} s] ${cmd.trim().split("\n")[0].slice(0, 90)}${text ? "\n" + text : ""}`);
  if (r.exitCode) { console.error("failed with exit code " + r.exitCode); process.exit(1); }
}
const put = (file, text, mode = "644") => run(`mkdir -p ${path.posix.dirname(file)}; cat > ${file}; chmod ${mode} ${file}`, text);
const list = (name) => fs.readFileSync(path.join(root, "image/debian", name), "utf8").split(/\s+/).filter(Boolean);

// --- packages. The engine's Debian forbids systemd-sysv, because its own start-up is not systemd; ours is.
await run(`rm -f /etc/apt/preferences.d/kw-init
echo 'man-db man-db/auto-update boolean false' | debconf-set-selections
printf 'APT::Install-Recommends "false";\\nAPT::Install-Suggests "false";\\n' > /etc/apt/apt.conf.d/90lab
apt-get -q update 2>&1 | tail -1
apt-get -q -y install ${list("packages.txt").join(" ")} 2>&1 | tail -2`);

// --- our own files (the same ones the v86 images get)
const files = path.join(root, "image/files");
for (const f of fs.readdirSync(files, { recursive: true })) {
  const full = path.join(files, f);
  const name = "/" + f.split(path.sep).join("/");
  if (fs.statSync(full).isFile() && !name.startsWith("/etc/init.d/")) await put(name, fs.readFileSync(full, "utf8"), /sbin/.test(f) ? "755" : "644");
}
await run(`apt-get -q -y install gcc libc6-dev 2>&1 | tail -1
gcc -Os -s -o /usr/local/sbin/labseed /usr/local/src/labseed.c
rm /usr/local/src/labseed.c /usr/local/sbin/labagent
apt-get -q -y purge gcc libc6-dev 2>&1 | tail -1
apt-get -q -y autoremove --purge 2>&1 | tail -1`);

// --- small local package repository, so "apt install" works with no internet
await run(`mkdir -p /srv/apt
apt-get -q -y install --download-only ${list("repo-packages.txt").join(" ")} 2>&1 | tail -1
mv /var/cache/apt/archives/*.deb /srv/apt/
(cd /srv/apt && apt-ftparchive packages . > Packages && gzip -9k Packages && apt-ftparchive release . > Release)
apt-get clean
rm -f /etc/apt/sources.list.d/*
echo 'deb [trusted=yes] file:/srv/apt ./' > /etc/apt/sources.list
rm -rf /var/lib/apt/lists/*
apt-get -q update 2>&1 | tail -1
mandb -q 2>/dev/null || true
echo force-unsafe-io > /etc/dpkg/dpkg.cfg.d/lab
printf 'Acquire::Languages "none";\\nDPkg::Use-Pty "0";\\n' >> /etc/apt/apt.conf.d/90lab
rm -f /etc/apt/apt.conf.d/70debconf /etc/profile.d/kw-apt.sh /usr/local/sbin/kw-apt-install`);

// --- accounts (the engine's own account "user" goes)
await run(`pkill -KILL -u user 2>/dev/null || true; sleep 1
userdel -f -r user 2>/dev/null || true
! id user 2>/dev/null
rm -f /etc/sudoers.d/kw-user
useradd -m -s /bin/bash -g users -G sudo student
echo 'student:student' | chpasswd
echo 'root:toor' | chpasswd
echo 'student ALL=(ALL:ALL) NOPASSWD: ALL' > /etc/sudoers.d/lab
chmod 440 /etc/sudoers.d/lab
for h in /root /home/student; do echo '. /etc/profile.d/lab.sh' >> $h/.bashrc; done
: > /etc/motd; touch /home/student/.hushlogin /root/.hushlogin; chown student:users /home/student/.hushlogin`);

// --- services
await put("/etc/systemd/system/kw-serve.service", `[Unit]
Description=Lab control channel (terminals, setup and checks for the web page)
# The page takes the machine as started when this answers, so it comes last.
After=basic.target labnet.service networking.service systemd-logind.service systemd-user-sessions.service dbus.service cron.service
[Service]
ExecStart=/usr/bin/kwbox tty serve
Restart=always
RestartSec=1
KillMode=process
[Install]
WantedBy=multi-user.target
`);
await put("/etc/systemd/system/labnet.service", `[Unit]
Description=Create the lab network cards
DefaultDependencies=no
After=systemd-modules-load.service local-fs.target
Before=networking.service network-pre.target
Wants=network-pre.target
[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/usr/local/sbin/labnet
[Install]
WantedBy=sysinit.target
`);
await put("/etc/systemd/system/ssh-hostkey.service", `[Unit]
Description=Create this machine's own SSH host key
Before=ssh.service
ConditionPathExists=!/etc/ssh/ssh_host_ed25519_key
[Service]
Type=oneshot
ExecStart=/usr/bin/ssh-keygen -q -t ed25519 -N "" -f /etc/ssh/ssh_host_ed25519_key
[Install]
RequiredBy=ssh.service
`);
// The second, empty disk: the engine calls it wdc; labs call it /dev/sdb, as on v86.
await put("/etc/udev/rules.d/60-lab-disk.rules", `KERNEL=="wdc", SUBSYSTEM=="block", SYMLINK+="sdb"
KERNEL=="wdc[0-9]*", SUBSYSTEM=="block", SYMLINK+="sdb%n"
`);
// Start-up: the engine's early set-up, then systemd as on any Debian machine.
await put("/usr/local/sbin/kw-init.lab", `#!/bin/bash
# The first process of the lab's Debian: the engine's early set-up, then systemd.
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin
/usr/lib/kw/rc
exec /lib/systemd/systemd
`, "755");
// The engine wants its data disk left clean before the machine stops.
await put("/usr/lib/systemd/system-shutdown/kw-shutdown", `#!/bin/sh
[ -x /usr/lib/kw/shutdown ] && /usr/lib/kw/shutdown
exit 0
`, "755");
await run(`systemctl enable kw-serve labnet ssh-hostkey 2>&1 | tail -1
systemctl mask serial-getty@hvc0.service serial-getty@ttyS0.service getty@tty1.service console-getty.service proc-sys-fs-binfmt_misc.automount 2>&1 | tail -1
systemctl set-default multi-user.target 2>&1 | tail -1
systemctl disable ssh ufw nftables 2>/dev/null || true
# The kernel lacks the ip6tables rt and hl extensions, so ufw's IPv6 rules fail: IPv4 only.
sed -i 's/^IPV6=yes/IPV6=no/' /etc/default/ufw
systemctl mask apt-daily.timer apt-daily-upgrade.timer man-db.timer e2scrub_all.timer fstrim.timer \\
    systemd-pstore.service systemd-random-seed.service systemd-update-utmp.service e2scrub_reap.service 2>&1 | tail -1
mkdir -p /etc/systemd/journald.conf.d /etc/systemd/system.conf.d
printf '[Journal]\\nSystemMaxUse=16M\\nRuntimeMaxUse=8M\\n' > /etc/systemd/journald.conf.d/lab.conf
printf '[Manager]\\nDefaultTimeoutStartSec=60s\\nDefaultTimeoutStopSec=15s\\n' > /etc/systemd/system.conf.d/lab.conf
echo debian > /etc/hostname
printf 'auto lo\\niface lo inet loopback\\n' > /etc/network/interfaces
printf '127.0.0.1\\tlocalhost\\n::1\\tlocalhost\\n' > /etc/hosts
rm -f /etc/resolv.conf; : > /etc/resolv.conf
: > /etc/fstab
rm -f /etc/ssh/ssh_host_*
echo 'HostKey /etc/ssh/ssh_host_ed25519_key' > /etc/ssh/sshd_config.d/lab.conf
rm -rf /var/log/*.log /var/log/apt/* /var/cache/debconf/*-old /usr/share/doc/*/changelog* /tmp/*
# From here on the machine starts with systemd; the engine's own stop commands go, systemd's take over.
rm -f /usr/local/sbin/poweroff /usr/local/sbin/reboot /usr/local/sbin/halt /usr/sbin/runlevel.kw
mv /usr/local/sbin/kw-init.lab /usr/local/sbin/kw-init
sync
# The engine's disk keeps the contents of freed blocks, and the packer only leaves out pieces that
# are all zero. So fill the free space with zeros once (about a minute).
dd if=/dev/zero of=/data/.zero bs=1M 2>/dev/null || true; sync; rm -f /data/.zero
df -h / | tail -1; sync`);

await vm.sync();
await vm.stop();
console.log("image written: " + out);
process.exit(0);

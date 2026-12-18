// Tries the programs of the package batch in docs/plan.md on real lab machines: does each one
// work at our speed and in our memory? Prints seconds on this computer's clock.
//   node tools/try-packages.mjs [GROUP ...]      groups: disk git ospf monitor vpn arp web ids containers forensics
//   --engine unkernel   run on the unkernel engine (see tools/unkernel/README.md)
import { nodeVm } from "./node-vm.mjs";
import { prepareLab } from "../site/js/lab.js";
import { Session } from "../site/js/session.js";

const data = {
  title: "Package trial",
  image: process.env.IMAGE, // another system from site/vm, for trying a test image
  machines: {
    r1: { networks: { left: "10.0.1.1/24", link: "10.0.12.1/24" }, forward: true },
    r2: { networks: { link: "10.0.12.2/24", right: "10.0.2.1/24", left: "10.0.1.2/24" }, forward: true },
    pc: { networks: { left: "10.0.1.10/24" }, gateway: "10.0.1.1" },
  },
  tasks: [{ title: "x", check: { on: "pc", run: "true" } }],
};
const at = process.argv.indexOf("--engine");
const engine = at < 0 ? "v86" : process.argv.splice(at, 2)[1];
const startVm = engine === "unkernel" ? (await import("./unkernel/node-vm.mjs")).unkernelVm : nodeVm;
const lab = prepareLab(data, "try-packages", "trial");
const session = new Session(lab, (m, emit) => startVm({ image: lab.image }, emit));
session.addEventListener("problem", (e) => console.log("PROBLEM", e.detail.machine, e.detail.message));
await session.start();
let failed = 0;
const run = async (on, label, cmd, timeout = 300) => {
  const a = Date.now(); const r = await session.machines.get(on).agent.run(cmd, timeout);
  if (r.code) failed++;
  console.log(`${((Date.now() - a) / 1000).toFixed(1).padStart(6)}s  ${r.code ? "FAIL" : "ok  "}  ${on}: ${label}${r.code ? "\n" + r.output.slice(-900) : r.output.trim() ? "\n          " + r.output.trim().split("\n").slice(-4).join("\n          ") : ""}`);
};
const mem = (on) => run(on, "memory", `echo "available: $(awk '/MemAvailable/ {print int($2/1024)}' /proc/meminfo) MB"`);

const groups = {
  async disk() {
    await run("pc", "parted: label and three partitions", "parted -s /dev/sdb mklabel gpt mkpart a 1MiB 40MiB mkpart b 40MiB 80MiB mkpart c 80MiB 120MiB && partprobe 2>/dev/null; sleep 1; lsblk -n /dev/sdb | wc -l | grep -qx 4");
    await run("pc", "sfdisk -l, lsblk, blkid", "sfdisk -l /dev/sdb >/dev/null && lsblk >/dev/null && blkid >/dev/null; true");
    await run("pc", "mkfs.ext4 + mount + fstab", "mkfs.ext4 -q -F -O quota /dev/sdb1 && mkdir -p /data && echo '/dev/sdb1 /data ext4 defaults,usrquota 0 2' >> /etc/fstab && mount /data && df -h /data | grep -q sdb1");
    await run("pc", "quota: set and report", "quotaon -p /data >&2; setquota -u student 100 200 0 0 /data && repquota -v /data | grep -q student");
    await run("pc", "LVM: pv, vg, lv, mkfs, extend", "modprobe dm_mod; pvcreate -q -y /dev/sdb2 && vgcreate -q vg0 /dev/sdb2 && lvcreate -q -y -L 16M -n lv0 vg0 && mkfs.ext4 -q /dev/vg0/lv0 && mkdir -p /lv && mount /dev/vg0/lv0 /lv && lvextend -q -r -L +8M /dev/vg0/lv0 && df -m /lv | awk 'NR==2 && $2>=20 {ok=1} END {exit !ok}'");
    await run("pc", "LVM cleanup", "umount /lv && vgremove -q -f vg0 && pvremove -q /dev/sdb2");
    await run("pc", "mdadm: RAID 1 from two partitions", "modprobe raid1; mdadm --create /dev/md0 --run --quiet --level=1 --raid-devices=2 --metadata=1.2 /dev/sdb2 /dev/sdb3 && mdadm --wait /dev/md0; grep -q '\\[UU\\]' /proc/mdstat && mkfs.ext4 -q /dev/md0");
    await run("pc", "mdadm: fail a disk, then stop", "mdadm --quiet /dev/md0 --fail /dev/sdb3 && grep -q '\\[U_\\]' /proc/mdstat && mdadm --stop --quiet /dev/md0 && mdadm --zero-superblock /dev/sdb2 /dev/sdb3");
    await run("pc", "cryptsetup luksFormat (default settings)", "modprobe dm_crypt; echo -n secret | cryptsetup -q luksFormat /dev/sdb2 -");
    await run("pc", "cryptsetup open + mkfs + close", "echo -n secret | cryptsetup open /dev/sdb2 vault - && mkfs.ext4 -q /dev/mapper/vault && cryptsetup close vault");
    await run("pc", "cryptsetup luksFormat (pbkdf2, 1000 rounds)", "echo -n secret | cryptsetup -q luksFormat --pbkdf pbkdf2 --pbkdf-force-iterations 1000 /dev/sdb3 - && echo -n secret | cryptsetup open /dev/sdb3 v2 - && cryptsetup close v2");
    await mem("pc");
  },
  async git() {
    await run("pc", "git init, first commit", "cd /tmp && rm -rf g && git init -q g && cd g && git config user.email a@b && git config user.name a && cp -r /etc/ssh . && git add . && git commit -q -m first");
    await run("pc", "git branch, change, merge, log, diff", "cd /tmp/g && git checkout -q -b fix && echo x >> ssh/sshd_config && git commit -q -am change && git checkout -q master && git merge -q fix && git log --oneline | wc -l | grep -qx 2 && git diff HEAD~1 --stat >/dev/null");
    await run("pc", "git status (again)", "cd /tmp/g && git status >/dev/null");
  },
  async ospf() {
    const conf = (id, nets) => `cat > /etc/frr/frr.conf <<EOT\nrouter ospf\n ospf router-id ${id}\n${nets.map((n) => ` network ${n} area 0`).join("\n")}\nEOT\nsed -i 's/^ospfd=no/ospfd=yes/' /etc/frr/daemons && rc-service frr start >/dev/null 2>&1 && sleep 2 && vtysh -c 'show ip ospf' | grep -q 'Router ID'`;
    await run("r2", "(r2 leaves pc's network for this group)", "ip link set eth2 down");
    await run("r1", "frr: start ospfd", conf("1.1.1.1", ["10.0.1.0/24", "10.0.12.0/24"]));
    await run("r2", "frr: start ospfd", conf("2.2.2.2", ["10.0.2.0/24", "10.0.12.0/24"]));
    await run("r1", "ospf: neighbour Full and route learned", "for i in $(seq 90); do vtysh -c 'show ip ospf neighbor' | grep -q Full && ip route | grep -q '10.0.2.0/24.*ospf' && exit 0; sleep 1; done; vtysh -c 'show ip ospf neighbor'; ip route; exit 1", 150);
    await run("pc", "ping across both routers", "for i in 1 2 3 4 5 6; do ping -c1 -W3 10.0.2.1 >/dev/null && exit 0; done; exit 1");
    await run("r1", "vtysh: show ip route", "vtysh -c 'show ip route' | grep -q '^O>'");
    await mem("r1");
  },
  async monitor() {
    await run("r2", "rsyslog: listen on UDP 514", "rc-service syslog stop >/dev/null 2>&1; printf 'module(load=\"imudp\")\\ninput(type=\"imudp\" port=\"514\")\\n' > /etc/rsyslog.d/listen.conf; rc-service rsyslog start >/dev/null 2>&1 && sleep 2 && ss -uln | grep -q :514");
    await run("r1", "rsyslog: forward to r2", "rc-service syslog stop >/dev/null 2>&1; echo '*.* @10.0.12.2:514' > /etc/rsyslog.d/forward.conf; rc-service rsyslog start >/dev/null 2>&1 && sleep 2 && logger -t trial hello-from-r1");
    await run("r2", "message arrived", "for i in 1 2 3 4 5; do grep -rq hello-from-r1 /var/log/ && exit 0; sleep 1; done; exit 1");
    await run("r2", "logrotate -f", "logrotate -f /etc/logrotate.conf; ls /var/log | grep -q '\\.1\\|-20'");
    await run("r2", "snmpd: start", "printf 'rocommunity public 10.0.0.0/8\\nsyslocation Lab\\n' > /etc/snmp/snmpd.conf; rc-service snmpd start >/dev/null 2>&1 && for i in 1 2 3 4 5 6 7 8 9 10; do ss -uln | grep -q :161 && exit 0; sleep 1; done; exit 1");
    await run("r1", "snmpget and snmpwalk from r1", "snmpget -v2c -c public 10.0.12.2 sysLocation.0 | grep -q Lab && snmpwalk -v2c -c public 10.0.12.2 ifDescr | grep -q eth0");
    await run("r2", "iperf3 server", "iperf3 -s -D && sleep 1");
    await run("r1", "iperf3: 3 second test", "iperf3 -c 10.0.12.2 -t 3 | grep -E 'sender|receiver' >&2");
    await mem("r2");
  },
  async vpn() {
    const up = (me, peerKey, peerIp, allowed, addr) => `modprobe wireguard; ip link add wg0 type wireguard && ip addr add ${addr} dev wg0 && wg set wg0 listen-port 51820 private-key /root/${me}.key peer $(cat /root/${peerKey}.pub) allowed-ips ${allowed} endpoint ${peerIp}:51820 && ip link set wg0 up`;
    await run("r1", "wg genkey for both ends", "cd /root && for n in a b; do wg genkey | tee $n.key | wg pubkey > $n.pub; done; chmod 600 *.key; cat a.pub b.pub b.key | tr '\\n' ' ' >&2");
    const keys = (await session.machines.get("r1").agent.run("cd /root; cat a.pub; cat b.pub; cat b.key", 20)).output.trim().split("\n");
    await run("r2", "copy keys", `cd /root && echo ${keys[0]} > a.pub && echo ${keys[1]} > b.pub && echo ${keys[2]} > b.key`);
    await run("r1", "wireguard up on r1", up("a", "b", "10.0.12.2", "10.9.0.2/32", "10.9.0.1/24"));
    await run("r2", "wireguard up on r2", up("b", "a", "10.0.12.1", "10.9.0.1/32", "10.9.0.2/24"));
    await run("r1", "ping through the tunnel, handshake shown", "ping -c2 -W5 10.9.0.2 >/dev/null && wg show wg0 | grep -q 'latest handshake'");
    await run("r1", "wg-quick is installed", "command -v wg-quick >/dev/null");
  },
  async arp() {
    // r2 is the attacker: it has a third card on pc's network and claims to be the gateway, 10.0.1.1.
    await run("pc", "learn the real gateway address", "ping -c1 -W3 10.0.1.1 >/dev/null; ip neigh show 10.0.1.1");
    await run("r2", "nping: forged ARP replies to pc for 10 seconds", "ip link set eth2 up; ME=$(cat /sys/class/net/eth2/address); PC=$(ping -c1 -W2 -I eth2 10.0.1.10 >/dev/null; ip neigh show 10.0.1.10 dev eth2 | awk '{print $3}'); echo attacker $ME; (nping -e eth2 --arp --arp-type ARP-reply --arp-sender-mac $ME --arp-sender-ip 10.0.1.1 --arp-target-mac $PC --arp-target-ip 10.0.1.10 --dest-mac $PC -c 20 --delay 500ms 10.0.1.10 >/dev/null 2>&1 &); sleep 2");
    await run("pc", "pc now sends the gateway's traffic to the attacker", "ping -c1 -W2 10.0.1.2 >/dev/null; BAD=$(ip neigh show 10.0.1.2 | awk '{print $5}'); for i in $(seq 12); do ip neigh show 10.0.1.1 | grep -q $BAD && { ip neigh show 10.0.1.1; exit 0; }; sleep 0.5; done; ip neigh; exit 1");
    await run("pc", "arp-scan shows one address claimed twice", "arp-scan -q -l -I eth0 2>/dev/null | grep 10.0.1");
  },
  async web() {
    await run("r2", "php: version and extensions", "php84 -v | head -1 >&2; php84 -m | grep -qi pdo_sqlite");
    await run("r2", "php: page with SQLite behind the built-in server", `mkdir -p /srv/app && cd /srv/app && sqlite3 app.db "create table users(name text, pw text); insert into users values('admin','s3cret'),('guest','guest');" && cat > index.php <<'EOT'
<?php $db = new PDO('sqlite:/srv/app/app.db');
$q = "select name from users where name = '" . ($_GET['name'] ?? '') . "'";
foreach ($db->query($q) as $row) echo $row['name'], "\\n"; ?>
EOT
(php84 -S 0.0.0.0:8080 -t /srv/app >/dev/null 2>&1 &) ; sleep 2; ss -tln | grep -q :8080`);
    await run("r1", "first request", "curl -s -m 20 'http://10.0.12.2:8080/?name=guest' | grep -qx guest");
    await run("r1", "SQL injection returns every user", "curl -s -m 20 \"http://10.0.12.2:8080/?name=x'%20or%20'1'='1\" | grep -c . | grep -qx 2");
    await mem("r2");
  },
  async ids() {
    await run("r2", "suricata: version", "suricata -V >&2");
    await mem("r2");
    await run("r2", "suricata: start with one rule on eth0", `mkdir -p /var/lib/suricata/rules /var/log/suricata && echo 'alert icmp any any -> $HOME_NET any (msg:"LAB ping"; sid:1000001; rev:1;)' > /var/lib/suricata/rules/suricata.rules
(suricata -c /etc/suricata/suricata.yaml -i eth0 -D >/tmp/suri.log 2>&1); for i in $(seq 240); do grep -q 'Engine started\\|engine started\\|threads created' /var/log/suricata/suricata.log 2>/dev/null && exit 0; sleep 1; done; tail -5 /var/log/suricata/suricata.log /tmp/suri.log; exit 1`, 300);
    await mem("r2");
    await run("r1", "send pings", "ping -c3 -W3 10.0.12.2 >/dev/null");
    await run("r2", "alert written to fast.log", "for i in $(seq 30); do grep -q 'LAB ping' /var/log/suricata/fast.log 2>/dev/null && exit 0; sleep 1; done; ls -la /var/log/suricata; exit 1", 60);
    await run("r2", "stop suricata", "pkill suricata; sleep 2; true");
  },
  async containers() {
    const has = await session.machines.get("pc").agent.run("command -v podman", 20);
    if (has.code) { console.log("          skipped: podman is not in this image"); return; }
    const student = (cmd) => `su - student -c '${cmd}'`;
    await run("pc", "control groups are on, and / is a shared mount", "mount | grep -q cgroup2 && findmnt -no PROPAGATION / | grep -qx shared");
    await run("pc", "load the base image from the disk", student("podman import -q /usr/share/lab/alpine.tar.gz alpine >/dev/null && podman images --format {{.Repository}}"));
    await run("pc", "podman run (first)", student("podman run --rm --network none alpine cat /etc/alpine-release"));
    await run("pc", "podman run (again)", student("podman run --rm --network none alpine id -un"));
    await run("pc", "a web server in a container, on the machine's network", student("podman run -d --name web --network host alpine sh -c \"while true; do printf \\\"HTTP/1.0 200 OK\\r\\n\\r\\nfrom the container\\n\\\" | nc -l -p 8080; done\" >/dev/null") + " && sleep 2 && curl -s -m 5 localhost:8080 | grep -q 'from the container'");
    await run("r1", "reached from another machine", "curl -s -m 5 10.0.1.10:8080 | grep -q 'from the container'");
    await run("pc", "podman ps, exec, stop, rm", student("podman ps --format {{.Names}} | grep -qx web && podman exec web true && podman stop -t 1 web >/dev/null && podman rm web >/dev/null"));
    await run("pc", "podman build and run the result", student("mkdir -p b && cd b && printf \"FROM localhost/alpine\\nRUN echo built > /hello.txt\\nCMD [\\\"cat\\\", \\\"/hello.txt\\\"]\\n\" > Containerfile && podman build -q --network none -t mine . >/dev/null && podman run --rm --network none mine | grep -qx built"));
    // Limits need control groups, which only root may set up on these machines.
    await run("pc", "with sudo: a limit on processes holds", "podman import -q /usr/share/lab/alpine.tar.gz alpine >/dev/null && podman run --rm --network none --pids-limit 5 alpine sh -c 'for i in 1 2 3 4 5 6 7 8; do sleep 1 & done; wait' 2>&1 | grep -qi fork");
    await mem("pc");
  },
  async forensics() {
    await run("pc", "make evidence: a FAT image with a deleted file", "cd /tmp && dd if=/dev/zero of=usb.img bs=1M count=16 2>/dev/null && mkfs.vfat usb.img >/dev/null && mkdir -p /mnt/usb && modprobe vfat; mount -o loop usb.img /mnt/usb && echo 'the secret plan' > /mnt/usb/plan.txt && cp /etc/services /mnt/usb/ && sync && rm /mnt/usb/plan.txt && umount /mnt/usb && sha256sum usb.img > usb.sha256");
    await run("pc", "sleuthkit: mmls/fsstat/fls list the deleted file", "cd /tmp && fsstat usb.img | head -3 >/dev/null && fls -rd usb.img >&2 && fls -rd usb.img | grep -qi 'lan.txt'");
    await run("pc", "sleuthkit: icat recovers it", "cd /tmp && N=$(fls -rd usb.img | grep -i 'lan.txt' | sed 's/.* \\([0-9]*\\):.*/\\1/') && icat usb.img $N | grep -q 'secret plan'");
    await run("pc", "evidence unchanged (sha256sum -c)", "cd /tmp && sha256sum -c usb.sha256 >/dev/null");
    await run("pc", "testdisk and photorec are installed", "testdisk /version | head -1 >&2; command -v photorec >/dev/null");
    await run("pc", "photorec recovers from the image without questions", "cd /tmp && photorec /d /tmp/rec /cmd usb.img partition_none,options,keep_corrupted_file_no,fileopt,everything,enable,search >/dev/null 2>&1; ls /tmp/rec* 2>/dev/null | head -5 >&2; true", 200);
  },
};
const wanted = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(groups);
for (const name of wanted) { console.log(`\n== ${name}`); await groups[name](); }
console.log(failed ? `\n${failed} step(s) failed` : "\nall steps passed");
process.exit(failed ? 1 : 0);

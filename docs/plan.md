# Plan: CyberLab for intro Linux, networking and cybersecurity

Written December 17, 2026. Last updated December 18. The goal is enough labs for about one a week in each of three courses:
COMP 1010 Linux Operating System, COMP 1080 Networking Protocols and Analysis, and COMP 2048
Introduction to Cybersecurity.

## Summary

- **The platform can carry most of all three courses.** Sixteen labs are live. This plan lists 25
  more. 11 of them need nothing but writing.
- **The largest gap is mainstream Linux.** Our machines run Alpine, which has no `apt` and no
  systemd. Linux+ and most employers expect both, so COMP 1010 needs a second, Debian-based
  machine. A Debian 12 machine was tried on December 18 and met all four targets on a development
  computer. It still has to be timed on a classroom computer.
- **Debian covers 3 labs. The other 11 need small additions:** one batch of packages, a blank second
  disk, and written questions. The packages and the disk were built and tried on December 18, and
  everything works. They reach the site once a new image is built and published.
- **Some topics belong elsewhere:** Windows, Rocky Linux, Cisco IOS, Wi-Fi radio, cabling, and
  large security tools such as a full SIEM.
- **Where things stand:** steps 1, 2 and 4 of the [order of work](#order-of-work) are done except
  for the parts that need a person or the Windows computer. Next is
  [building and publishing the images](#next-on-the-windows-computer), then running one lab with a
  real class before writing the rest.

## Which exams to aim for

| Course | Exam | Status |
|---|---|---|
| COMP 1010 | Linux+ XK0-006 | Current. CompTIA estimates retirement in 2028. |
| COMP 1080 | Network+ N10-009 | Current. CompTIA estimates retirement in 2027. No successor appears on its page. |
| COMP 2048 | Security+ SY0-801 | Launched November 17, 2026. The older SY0-701 retires June 11, 2027 (English). |

The cyber labs below target SY0-801. They were matched to CompTIA's published domain summaries, not
to the full objective lists, and the courses' official outcomes still need to be checked against them.

## Labs

**Needs** says what must exist first:

- **Live**: on the site now, and passes the automated test. The nine labs added in step 1 of the
  [order of work](#order-of-work) have not yet been worked through by a person in a browser.
- **Nothing**: can be written today
- **Packages**, **Disk**, **Questions**, **Debian**: see [Infrastructure](#infrastructure)

### Linux (COMP 1010)

| # | Lab | Needs |
|---|---|---|
| L1 | Getting around: the shell, paths, finding files, reading the manual | Live |
| L2 | Text tools: pipes, `grep`, `sed`, `awk` on real logs | Live |
| L3 | Users, groups and file permissions | Live |
| L4 | Services, logs and scheduled jobs | Live |
| L5 | Shell scripts: variables, tests, loops, exit codes | Live |
| L6 | Backups: `tar`, `rsync`, a scheduled job, and a restore that is really tested | Nothing |
| L7 | Software with `apt`: repositories, versions, broken dependencies | Debian |
| L8 | systemd: units, timers and the journal | Debian |
| L9 | Disks: partitions, file systems, `/etc/fstab`, LVM, RAID | Packages, Disk |
| L10 | Harden a server: password rules, `sudo`, SSH, `ufw` | Debian |
| L11 | What a container is: build one from namespaces and a root folder | Nothing |
| L12 | Git: track, undo and merge configuration changes | Packages |
| L13 | Capstone: a server with several faults (full disk, dead service, wrong permissions, bad route) | Nothing |

L4 covers a lot for one session. It may work better split in two. "First network" (N1) can also
serve as the Linux networking lab.

### Networking (COMP 1080)

The chapter numbers are from the course notes.

| # | Lab | Chapter | Needs |
|---|---|---|---|
| N1 | Two machines, one network | 1 | Live |
| N2 | Follow one web request through the layers in the packet viewer | 1 | Live |
| N3 | How a switch learns, then VLANs and a trunk | 3 | Nothing |
| N4 | ARP: local and remote addresses, and what a wrong mask does | 4 | Live |
| N5 | Subnets and routing | 4, 5 | Live |
| N6 | NAT and port forwarding on an edge router | 5 | Nothing |
| N7 | OSPF: three routers, one failed link | 5 | Packages |
| N8 | DHCP and DNS | 6 | Live |
| N9 | TCP and UDP: handshake, refused or filtered ports, loss and delay | 6 | Live |
| N10 | IPv6: link-local addresses and SLAAC | 6 | Nothing |
| N11 | HTTPS: certificates, trust and common errors | 7 | Nothing |
| N12 | Monitoring: central syslog, SNMP and a performance baseline | 8 | Packages |
| N13 | Zones: build a screened subnet | 11 | Nothing |
| N14 | VPN with WireGuard, and an SSH jump host | 13 | Packages |
| N15 | Capstone: find the faults in a network that "just stopped working" | all | Nothing |

Chapters 2 (cabling) and 12 (wireless) stay with hands-on work or Packet Tracer. Chapters 9 and 10
are covered by the cyber labs S2, S5 and S9. Chapter 14 (cloud and data center) has no lab. A VXLAN
overlay is possible but is beyond an intro course.

### Cybersecurity (COMP 2048)

| # | Lab | SY0-801 domain | Needs |
|---|---|---|---|
| S1 | Scan your server, then lock it down | Operations | Live |
| S2 | Sniffing passwords, then switching to SSH | Threats | Live |
| S3 | Passwords: hashes, salts, guessing attacks and lockout | Threats | Live |
| S4 | Cryptography: hashes, signatures, and your own certificate authority | General concepts | Live |
| S5 | Least privilege: audit accounts and remove what is not needed | Operations | Nothing |
| S6 | Web flaws: SQL and command injection, then the fix | Threats | Packages |
| S7 | Incident response: rebuild a timeline from logs, contain, recover | Operations | Live |
| S8 | Intrusion detection: write a rule, trigger it, tune out a false alarm | Operations | Packages |
| S9 | On-path attack with ARP spoofing, and how to detect it | Threats | Packages |
| S10 | Forensics: recover deleted files from a disk image and protect the evidence | Operations | Packages |
| S11 | Ransomware drill: encrypted files, backups and encryption at rest | Architecture | Packages |
| S12 | Risk register: turn scan results into ranked risks and a short policy | Program management | Questions |
| S13 | Capstone: attack and defend a small company network | all | Nothing |

The 14% of the exam on governance and risk is mostly reading, writing and discussion. S12 is the only
lab for it. AI-related risks are also better handled outside the virtual machines.

## Infrastructure

### What already works

Tested inside a lab machine on December 17: VLAN-aware bridges with spanning tree, network
namespaces, WireGuard interfaces, bonding, GRE, VXLAN, NAT, simulated delay and loss, IPv6, file
systems on loop devices, and creating a certificate. The namespaces matter: one machine can hold
several light "virtual hosts", so N7 and S13 do not have to fit in four machines.

### What to build

Size is relative effort: S, M or L.

| | Item | Unlocks | Size |
|---|---|---|---|
| 1 | **Debian machine.** Trial passed; see below. Left to do: publish the image, time it in a classroom. | L7, L8, L10 | S |
| 2 | **Package batch.** Tried and added to the recipe; see below. Left to do: build and publish the image. | 10 labs | Done |
| 3 | **Blank second disk** on each machine, kept in saved work. Done: every machine made from a new image has an empty 128 MB disk, `/dev/sdb`. It uses the computer's memory only for what the student writes to it. `node tools/test-disk.mjs` checks it. | L9 | Done |
| 4 | **Written questions** in the lab panel: short answers and multiple choice, included in the report. Some can be checked automatically, others are read by the instructor. | S12, and "explain why" questions everywhere | M |
| 5 | **Course pages**: labs grouped by course and week. Done: the home page lists the courses, and each course page lists its labs in order. Week numbers are optional in `site/labs/index.yaml` and none are set yet. | All | Done |
| 6 | **Keep images out of git.** Done: images are stored as GitHub release files, so a rebuild no longer makes the repository bigger. | Frequent rebuilds | Done |
| 7 | **Unplug a cable**: a button to cut a link. The virtual switch can do it, but the page has no control for it. | N7, N15 | S |

### Debian trial

Debian 12 is the candidate. It is the last release with full 32-bit support, with security updates
until June 30, 2028. Debian 13 has no 32-bit kernel or installer. That gives this option about 18
months before we would need a 64-bit emulator or another plan. We would use our own kernel, so only
the programs come from Debian.

The trial ran on December 18, 2026, and passed. The recipe is in `image/debian/`. The targets were
set for Chrome on a typical classroom computer. These results are from headless Chrome on a
four-core cloud server, so **repeat the first three on a classroom computer** before writing labs.

| Target | Result |
|---|---|
| A lab with two Debian machines is ready within 30 seconds | 4 seconds after the download. The download is 32 MB, against 24 MB for Alpine. |
| `systemctl status` answers within about 3 seconds | 1.2 seconds |
| `apt install` of a small package from a repository on the disk finishes within a minute | 11 seconds for `figlet` |
| Two machines stay stable for a full class period | 50 minutes with a check every 30 seconds: no failures, free memory steady at 76 of 111 MB. This ran in Node, not in a browser. |

What else the trial showed:

- **It boots our kernel unchanged.** systemd 252 starts cleanly with no failed units. A lab chooses
  the system with `image: debian`, and the site and the lab tester load the right image.
- **Debian is slower than Alpine at the same job.** Installing `figlet` takes 11 seconds with `apt`
  and 5 with `apk`. Installing `nginx-light` takes 73 seconds, most of it in the package's own
  setup scripts. Turning on `ufw` with two rules takes 13 seconds, and `systemctl daemon-reload`
  takes 5. Labs must be planned around these waits.
- **Memory is enough.** A started machine uses about 30 MB of its 128.
- **Two changes made `apt` usable:** removing the step where `apt` asks packages their questions in
  advance (7 seconds on every install), and loading `apt` once before the snapshot is taken.
- **The disk image is bigger:** 300 MB compressed against 130 MB, loaded piece by piece as needed.
- **Not included:** a per-user systemd (`systemctl --user`), to save memory and sign-in time.

The Debian image is not published yet, so no lab can use it. To publish it, build it, run
`node tools/image.mjs publish debian` and commit `site/vm/debian.json` (see the README).
`node tools/debian-trial.mjs` repeats the measurements.

### Package batch

Every program in the batch was installed and tried on December 18, on lab machines at our speed and
in 128 MB of memory. All of them work. They are in `image/packages.txt` and add 115 MB to the disk,
which leaves 202 MB free. `node tools/try-packages.mjs` repeats the trial.

| For | Packages | MB | What was tried, and how long it took |
|---|---|---|---|
| L9, S11 | lvm2, mdadm, parted, sfdisk, cryptsetup, quota-tools, dosfstools | 5 | On `/dev/sdb`: three partitions, 13 s. LVM volume made, formatted and extended, 3 s. RAID 1 made, then one disk failed, 2 s. Quota set, under 1 s. Encrypted volume, see below. |
| L12 | git | 7 | First commit, branch and merge: about 1 s each |
| N7 | frr | 21 | Two routers become OSPF neighbours and exchange routes. Starting `frr` takes 12 s, and the routers need 40 s to agree, as on real equipment. Uses 15 MB of memory. |
| N12 | rsyslog, logrotate, net-snmp, iperf3 | 6 | Logs forwarded to a second machine, `snmpwalk` across the network, `iperf3` at 90 Mbit/s. Each service starts in about 4 s. |
| N14 | wireguard-tools | under 1 | Keys, a tunnel between two machines and a ping through it: 5 s in all |
| S6 | php84 with SQLite | 10 | A page with a SQL injection flaw, served by `php84 -S`. Starts in 2 s, answers in under 1 s. |
| S8 | suricata | 16 | Starts in 3 s with one rule and writes an alert for a ping. Uses 25 MB of memory. Only our own rule was loaded; a large public rule set was not tried. |
| S9 | nmap-nping | under 1 | `nping` sends forged ARP replies, and the victim then sends the gateway's traffic to the attacker. `arp-scan` shows the address claimed twice. |
| S10 | sleuthkit, testdisk | 41 | A deleted file on a FAT disk image listed with `fls` and recovered with `icat`, under 1 s. `photorec` recovers files in 2 s. |

Things a lab writer must know:

- **Encrypted volumes are slow with the default settings.** `cryptsetup luksFormat` takes 45 s and
  opening the volume 12 s. With `--pbkdf pbkdf2 --pbkdf-force-iterations 1000` both take about 4 s.
  S11 should tell students to use those options and explain why real systems do not.
- **Recovering deleted files works on FAT, not ext4.** `fls` did not list a deleted file on an ext4
  image, because ext4 clears more when it deletes. S10 should use a FAT image, like a USB stick.
- **Quotas need the file system's own quota feature:** `mkfs.ext4 -O quota`, then mount with `usrquota`.
- **The intrusion detection doubt is settled:** `suricata` fits, so S8 does not need the fallback.

A larger set of tools was ruled out: `john`, `hashcat`, `sqlmap`, `gobuster`, `metasploit` and
`zeek` are not packaged for 32-bit Alpine. S3 is designed around `hydra` and a small script instead.

A kernel rebuild (about 30 minutes) would be needed for `auditd`, AppArmor, or memory limits on
containers. No lab in this plan needs them.

## What this platform will not do

| Topic | Use instead |
|---|---|
| Rocky or Red Hat, `dnf`, SELinux: no 32-bit version exists | A conventional virtual machine for one session |
| Installing Ubuntu, Rocky or Kali | Same session |
| Windows and Active Directory | Conventional virtual machines |
| Cisco IOS commands | Packet Tracer or real equipment |
| Wi-Fi radio, cabling, connectors | Hands-on work |
| Full SIEM or EDR (Wazuh, Security Onion) | A server, in a later course |
| Anything that needs the internet | The lab machines are isolated on purpose |

Our machines are also roughly 35 to 55 times slower than a real computer. Labs must avoid heavy
computing: large scans, RSA key generation, password cracking at scale, and long Python programs.

## Before using it for grades

- **Try one lab with a whole class.** The site has only been tested on one computer. Watch memory on
  8 GB machines with three-machine labs, and the first download, about 30 MB per student.
- **Check the classroom computers**: browser version, web filtering, and whether saved work survives
  signing out.
- **Back up `solutions/`.** The answer keys exist on one computer only.
- **Decide how much a report counts.** Checks run on the student's computer, so a determined student
  could forge a report. For high stakes, have students finish in class.
- **Test accessibility** with a screen reader and keyboard only, above all the terminal.
- **Publish a short acceptable-use note** with the security labs: these tools are for lab machines only.

## Order of work

1. **Pilot set, no image changes.** Done on December 17, except for the browser pass: L1, L2, L5, N2,
   N4, N9, S3, S4 and S7 are written and pass the automated test, and the course pages are built.
   Each course now has five or six labs. A person still has to work through each new lab once in a
   browser.
2. **Debian trial.** Done on December 18: it passed on a development computer. Still to do: publish
   the image and repeat the timings in Chrome on a classroom computer.
3. **Classroom pilot** of one live lab. Fix what it shows before writing more.
4. **One image rebuild.** The recipe is ready as of December 18: packages and second disk were
   tried on a test image. Still to do, on the Windows computer: build both images, publish them, and
   commit `site/vm/image.json` and `site/vm/debian.json` (see the README).
5. **Labs that depend on it**, once the images are published: L7 to L10, L12, N7, N12, N14, S6, S8 to S11.
6. **The rest**: written questions with S12, then L6, L11, N3, N6, N10, N11, N13, S5, and the capstones
   L13, N15 and S13.

### Next, on the Windows computer

Nothing below could be done from the development server, which cannot upload release files.

1. **Build the Alpine image:** `powershell -ExecutionPolicy Bypass -File image/build-all.ps1`.
   The full build was not run after the packages were added. They were installed on top of a copy
   of the current image instead, so watch this first build for errors.
2. **Check it:** `node tools/test-disk.mjs`, `node tools/try-packages.mjs`, and
   `node tools/test-lab.mjs --all` with all the answer keys in `solutions/`. The seven older labs
   have not been run against the new image.
3. **Publish it:** `node tools/image.mjs publish`, then commit `site/vm/image.json`. Saved labs from
   the old image stop opening, so do it between classes.
4. **Build the Debian image**, after the Alpine one, because it copies the Alpine kernel:
   `powershell -ExecutionPolicy Bypass -File image/debian/build-all.ps1`. This script has never
   been run. The Linux steps it wraps (`image/debian/build.sh`) have.
5. **Check and publish Debian:** `node tools/debian-trial.mjs one`, `node tools/test-disk.mjs debian`,
   then `node tools/image.mjs publish debian` and commit `site/vm/debian.json`.
6. **Time Debian in Chrome on a classroom computer:** start a two-machine lab with `image: debian`
   and time `systemctl status` and `sudo apt install -y figlet` against the targets in
   [Debian trial](#debian-trial).
7. **Work through the nine pilot labs once in a browser.**

Every lab follows the same rule as today: the automated test must show each task failing at first and
passing once solved, and then a person works through it once in a browser.

## Decisions needed

1. **Does COMP 1010 have to include `apt` and systemd in CyberLab?** The trial shows it can, if
   the timings hold on classroom computers. Recommended: yes, with L7, L8 and L10 on Debian.
2. **Is one lab a week the right number**, and how long is a lab session? The live labs are planned for
   20 to 45 minutes.
3. **Which course comes first?** Networking is closest to complete and has full course notes to build on.
4. **Will any lab count enough to need supervised completion?**

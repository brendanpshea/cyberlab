# Plan: CyberLab for intro Linux, networking and cybersecurity

Written December 17, 2026. Last updated December 22. The goal is enough labs for about one a week in each of three courses:
COMP 1010 Linux Operating System, COMP 1080 Networking Protocols and Analysis, and COMP 2048
Introduction to Cybersecurity.

## Next: on the local computer

Steps 1 to 7 of the list written on December 22 were done the same day. The answer keys are now
public, in `solutions/` on `main`: students who want to cheat have easier ways, and public keys let
anyone test the labs. All 34 labs pass with their keys. One step is left, for a person:

- [ ] **Work through the changed labs in a browser,** first the ones with new tasks:
      `sniffing-and-ssh` (task 3), `cryptography` (tasks 3, 4 and 6), `passwords` (task 3) and `xss`
      (tasks 2 and 3). Check the times: `sniffing-and-ssh` is now set to 55 minutes and
      `cryptography` to 65, so `cryptography` may need two sessions.

After that, go on with [Still to do by hand](#still-to-do-by-hand).

## Summary

- **The platform can carry most of all three courses.** All 34 labs on the site are live. This plan lists
  13 more, and 12 of them need nothing but writing.
- **The largest gap is mainstream Linux.** Our machines run Alpine, which has no `apt` and no
  systemd. Linux+ and most employers expect both, so COMP 1010 needs a second, Debian-based
  machine. A Debian 12 machine was tried on December 18 and met all four targets on a development
  computer. It still has to be timed on a classroom computer.
- **Debian covers 3 labs. The other 11 need small additions:** one batch of packages, a blank second
  disk, and written questions. The packages and the disk were built and tried on December 18, and
  everything works. Both are in the image published that day.
- **Some topics belong elsewhere:** Windows, Rocky Linux, Cisco IOS, Wi-Fi radio, cabling, and
  large security tools such as a full SIEM.
- **Next for relevance:** the labs teach administration by hand on one server. A short strand on
  automation, containers and detection would bring them closer to
  [how the work is done now](#closer-to-modern-work).
- **A faster engine is now the default.** On [unkernel](#unkernel-trial) typical lab commands run
  3 to 20 times faster and a lab is ready in about 5 seconds instead of 15. Since December 18
  every Alpine lab uses it. Since December 20 the [Debian labs use it too](#order-of-work). On December 22 the v86
  fallback was removed from the site; a browser that is too old shows a note. Text below about v86 on
  the site is history.
- **Where things stand:** steps 1, 2 and 4 of the [order of work](#order-of-work) are done, and
  all three images (Alpine, Debian, unkernel) were published on December 18. What is left of them
  [needs a person](#still-to-do-by-hand): timing Debian on a classroom computer and working through
  the pilot labs in a browser. Then run one lab with a real class before writing the rest.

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
  [order of work](#order-of-work), L12, N11 and S5 from step 7, and the twelve from step 5 have not
  yet been worked through by a person in a browser.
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
| L7 | Software with `apt`: repositories, versions, broken dependencies | Live |
| L8 | systemd: units, timers and the journal | Live |
| L9 | Disks: partitions, file systems, `/etc/fstab`, LVM, RAID | Live |
| L10 | Harden a server: password rules, `sudo`, SSH, `ufw` | Live |
| L11 | What a container is: build one from namespaces and a root folder | Nothing |
| L12 | Git: configuration as code. Clone, read history, revert a bad commit, branch and merge, then let a web server pull and apply its own configuration. See [configuration as code](#configuration-as-code). | Live |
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
| N7 | OSPF: three routers, one failed link | 5 | Live |
| N8 | DHCP and DNS | 6 | Live |
| N9 | TCP and UDP: handshake, refused or filtered ports, loss and delay | 6 | Live |
| N10 | IPv6: link-local addresses and SLAAC | 6 | Nothing |
| N11 | HTTPS: trust a CA, read a certificate, diagnose the three common errors, renew automatically | 7 | Live |
| N12 | Monitoring: central syslog, SNMP and a performance baseline | 8 | Live |
| N13 | Zones: build a screened subnet | 11 | Nothing |
| N14 | VPN with WireGuard, and an SSH jump host | 13 | Live |
| N15 | Capstone: find the faults in a network that "just stopped working" | all | Nothing |

Chapters 2 (cabling) and 12 (wireless) stay with hands-on work or Packet Tracer. Chapters 9 and 10
are covered by the cyber labs S2, S5 and S9. Chapter 14 (cloud and data center) has no lab. A VXLAN
overlay is possible but is beyond an intro course.

### Cybersecurity (COMP 2048)

| # | Lab | SY0-801 domain | Needs |
|---|---|---|---|
| S1 | Scan your server, then lock it down | Operations | Live |
| S2 | Sniffing passwords, then switching to SSH and seeing what a sniffer still gets | Threats | Live |
| S3 | Passwords: hashes, salts, guessing attacks and lockout | Threats | Live |
| S4 | Cryptography: hashes, encryption, key exchange, signatures, and your own certificate authority | General concepts | Live |
| S5 | Least privilege: audit accounts, sudo rules and file rights, switch to SSH keys, find secrets left in files and in Git history | Operations | Live |
| S6 | Web flaws: SQL and command injection, then the fix | Threats | Live |
| S7 | Incident response: rebuild a timeline from logs, contain, recover | Operations | Live |
| S8 | Intrusion detection: write a rule, trigger it, tune out a false alarm | Operations | Live |
| S9 | On-path attack with ARP spoofing, and how to detect it | Threats | Live |
| S10 | Forensics: recover deleted files from a disk image and protect the evidence | Operations | Live |
| S11 | Ransomware drill: encrypted files, backups and encryption at rest | Architecture | Live |
| S12 | Risk register: turn scan results into ranked risks and a short policy | Program management | Questions |
| S13 | Capstone: attack and defend a small company network | all | Nothing |

The 14% of the exam on governance and risk is mostly reading, writing and discussion. S12 is the only
lab for it. AI-related risks are also better handled outside the virtual machines.

### Computing Concepts (Tech+ FC0-U71)

Added December 21. [Computing Concepts](https://github.com/brendanpshea/tech_plus) is the intro
course for students with no technical background. Its lectures do not depend on CyberLab: each
has its own widgets and games on the slides. These three labs are optional homework that goes
further, linked from the reading page of the lecture they follow. They would be a fourth course
in `site/labs/index.yaml`.

| # | Lab | After lecture | Tech+ objective | Needs |
|---|---|---|---|---|
| C1 | `cc-files-and-processes`: move around folders, read a file's extension and permissions, find and stop a runaway process | 8 Files, Processes, and the Command Line | 3.1 | Nothing |
| C2 | `cc-find-your-address`: on a Windows-style machine, read `ipconfig /all`, ping a neighbor, open its web page, and find the port and protocol in the traffic | 10 How Networks Communicate | 2.8 | Nothing |
| C3 | `cc-padlock`: visit one site over HTTP, one with a good certificate and one with a faulty one, and read the certificate and the warning | 12 The Web and Your Browser | 3.4, 6.2 | Nothing |

These differ from the other courses' labs:

- **Shorter:** 10 to 15 minutes and three or four tasks. These students have never used a command
  line, so every command is taught in the task that needs it.
- **Proof of completion:** Computing Concepts games end with a short completion code that the
  student hands in. A downloaded report is heavy for optional homework. To decide: add a
  completion code to CyberLab, or accept the report.
- **Phones and Chromebooks:** some of these students have no laptop. The labs need a keyboard
  and a 24 MB download, which is another reason the lectures do not depend on them.

The lectures can also use text captured from these machines (for example the `ipconfig /all`
output in lecture 10), since that course shows no operating-system screenshots.

Lectures 7, 9, 11, 13 and 14 have no lab: licensing, cabling, internet service types and Wi-Fi
radio are outside what CyberLab does (see [What this platform will not do](#what-this-platform-will-not-do)).
The lecture plans are in that repository under `lectures/plans/`.

## Closer to modern work

Added December 18. The labs above match the exams, but they teach administration the way it was
done by hand on one server. These additions would bring them closer to entry-level work today.
They are in order of value. Item 1 is written (L12), and items 3 and 5 are partly done in S5 and N11.

| | Addition | Where it goes | Needs |
|---|---|---|---|
| 1 | **Configuration as code**: change a file in Git and let a script apply it, instead of typing on the server | L12, see below | Nothing new |
| 2 | **Real containers**: `podman run`, images and a build file, after L11 has shown what a container is made of | A new lab after L11 | The next image build. Podman is in the recipe; the [trial](#podman-trial) passed, without port publishing or memory limits. |
| 3 | **SSH keys and secrets**: key-based sign-in, an agent, and finding a password left in a script or in Git history | L10 and S5 | Nothing new |
| 4 | **Detection as a workflow**: central logs, an alert fires, the student triages it and writes the ticket | Links N12, S7 and S8 | Written questions |
| 5 | **Web and name failures**: certificates issued automatically by a local authority, and DNS as the cause of an outage | N11 and N8 | Nothing new |
| 6 | **Scripting against an API**: `curl` and `jq` against a small local JSON service, to read and change something | A new lab, or part of L5 | Nothing new |

Not worth chasing here: cloud consoles, Kubernetes and full SIEM products. They do not fit the
emulator, and items 1, 2, 4 and 6 teach the ideas underneath them.

### Configuration as code

Ansible is the usual tool, but it is written in Python and starts Python on both machines for every
task. On our machines that is likely about a minute per run. It has not been tried. The same ideas
can be taught with tools already in the image, in about a second per run:

- **The design for L12:** a repository holds the configuration files and one `apply.sh`. The script
  copies the files into place, checks them (`nginx -t`, `sshd -t`) and reloads a service only if
  something changed. Students change a file, commit, apply it to two servers, break something, and
  undo it with `git revert`. That covers desired state, repeatable runs, review and rollback.
- **Last task: pull instead of push.** Each server runs `git pull && ./apply.sh` on a timer, so a
  commit is the change and nobody signs in to the server. This is how GitOps works.
- **Options not chosen:** `make` as the engine (small to add, and gives "only what changed" for
  free); shell-based tools shaped like Ansible, which are not packaged for Alpine as far as we know;
  and Ansible itself on Debian, worth a trial only if the name matters for the syllabus.

**Where the repository lives: on a lab machine.** The lab has a small "git server" machine with the
central copy, and two servers configured from it. Students clone, commit and push over SSH on the
lab network, which already works.

- It matches real work, where the repository is on a server such as GitHub and reached over the network.
- It needs no new site code, and stays offline with no student accounts.
- The repository is ordinary files on a machine, so saving and the automated checks work as they do
  now. A check can read the commit history.
- The cost: no web page for history and differences. Students use `git log` and `git diff`.

A real GitHub account and a pull request with review cannot be done here. Plan one short session
for that outside CyberLab, after L12.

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
| 1 | **Debian machine.** Trial passed; see below. Published. Left to do: time it in a classroom. | L7, L8, L10 | S |
| 2 | **Package batch.** Tried and published; see below. | 10 labs | Done |
| 3 | **Blank second disk** on each machine, kept in saved work. Done: every machine made from a new image has an empty 128 MB disk, `/dev/sdb`. It uses the computer's memory only for what the student writes to it. `node tools/test-disk.mjs` checks it. | L9 | Done |
| 4 | **Written questions** in the lab panel. Done on December 18: a task can have `questions:` with multiple choice and short answers checked automatically, and written answers that the report reader shows to the teacher. See `docs/writing-labs.md`. | S12, and "explain why" questions everywhere | Done |
| 5 | **Course pages**: labs grouped by course and week. Done: the home page lists the courses, and each course page lists its labs in order. Week numbers are optional in `site/labs/index.yaml` and none are set yet. | All | Done |
| 6 | **Keep images out of git.** Done: images are stored as GitHub release files, so a rebuild no longer makes the repository bigger. | Frequent rebuilds | Done |
| 7 | **Unplug a cable.** Done on December 18: a lab with `cables: true` shows a Cables button with a box per network card, and answer keys can unplug cables too. | N7, N15 | Done |
| 8 | **Podman trial.** Done on December 18: it works, with limits; see below. In the Alpine image published on December 18 (`f34ff663ee63`). Left to do: write the lab. | A real-containers lab after L11 | S |
| 9 | **File editor in the page.** Done on December 18: the “File editor” button opens a panel above the terminal to browse folders, and open, edit and save a text file on the current machine. It works as `student`, and “Use sudo” uses the student's own sudo, so it can do no more than the student could in a terminal. It warns when the file was changed in the terminal meanwhile. Files up to 48 KB. `node tools/test-files.mjs` checks it. Not done: edits made there do not appear in the report's command list. | Every lab that edits files | Done |

### Podman trial

Tried on December 18 on a copy of the Alpine image with `podman` 6.2 added. No kernel rebuild was
needed. **Verdict: a real-containers lab is possible**, if it is written around the limits below.

| What | Result |
|---|---|
| Size and memory | 66 MB on disk. A running container costs about 10 MB of the machine's memory. |
| First `podman` command after start | 9 to 38 s. Loading `podman` once before the snapshot is taken should remove most of this, as it did for `apt`; that was not tried. |
| `podman run`, later times | 4 to 6 s |
| `podman ps`, `images`, `exec`, `logs`, `stop`, `rm` | 1 to 3 s each |
| `podman build` with a five-line build file | 27 s |
| A web server in a container, reached with `curl` | Works with `--network host` |
| A limit on the number of processes (`--pids-limit`) | Works |
| As `student` without `sudo` (rootless) | Works after one-time setup of `/etc/subuid` and `/etc/subgid` |

The limits:

- **No container network of its own, so no `-p 8080:80`.** The program that sets up Podman's default
  network fails on 32-bit systems. Containers must use `--network host` or `--network none`. A lab
  can still show isolation of files, processes and users, but not port publishing.
- **No memory limits** (`--memory`): our kernel is built without them. That needs the 30-minute
  kernel rebuild.
- **No registry.** The machines are offline, so the base image must be on the disk and loaded with
  `podman import` or `podman load`. A 3.5 MB Alpine base image was used.
- **Docker itself was not tried.** Podman's commands are the same as Docker's for everything above.

**In the published image since December 18 (`f34ff663ee63`).** The disk grew from 800 to 1024 MB, because the build ran out of room. `image/packages.txt` has
`podman`, the base image is on the disk as `/usr/share/lab/alpine.tar.gz`, control groups start at
boot, and `student` can run containers without `sudo`. The next image build picks it up, and
`node tools/try-packages.mjs containers` checks it. Tried on a test image with the same changes:

- **Podman is not loaded before the snapshot**, so other labs pay nothing for it. A containers lab
  should load the base image in its setup, which takes 30 to 40 s the first time:
  `su - student -c 'podman import -q /usr/share/lab/alpine.tar.gz alpine'`.
- **After that:** `podman run` 7 s, a small `podman build` 17 s, as `student`.
- **Limits such as `--pids-limit` need `sudo podman`.** Without `sudo` they fail with a permission
  error, because only root may set up control groups on these machines. Root and `student` each
  have their own image store, so the base image must be loaded for each.
- **`podman info` prints one warning** about a helper program (`pasta`) that crashes on 32-bit
  systems. It is the cause of the missing container network, and is harmless otherwise.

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

The Debian image was built on Windows and published on December 18 (version `069fb0796d3f`), so a
lab can use it with `image: debian`. On that build `node tools/debian-trial.mjs one` gave a machine
ready in 6.9 seconds, `systemctl status` in 2.0 and `apt install figlet` in 7.0, and
`node tools/test-disk.mjs debian` passed. `node tools/debian-trial.mjs` repeats the measurements.

### Package batch

Every program in the batch was installed and tried on December 18, on lab machines at our speed and
in 128 MB of memory. All of them work. They are in `image/packages.txt` and add 115 MB to the disk.
The full build needs more room than that while it compiles, so the disk grew from 640 to 800 MB, and
the published image has 359 MB free. Installing suricata downloads the public rule set of about
70,000 rules; the build deletes it, because labs bring their own few rules. `node tools/try-packages.mjs`
repeats the trial, and passed again on the published image on December 18.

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

### unkernel trial

Tried on December 18. [unkernel](https://github.com/pithings/unkernel) (version 0.3.0, MIT and
GPL-2.0) is a different kind of engine. v86 emulates a whole PC, so the Linux kernel itself runs
emulated. unkernel compiles the Linux kernel to WebAssembly, so the kernel runs at full speed, and
only the programs are emulated. The programs are 64-bit ARM, not 32-bit x86.

**Verdict: it works, and the labs now run on it [side by side with v86](#running-the-labs-on-it).**
Lab work feels 3 to 20 times faster. As published, the kernel lacks features that labs need; a
[kernel we build ourselves](#our-own-kernel) has them.

All timings are from the same cloud computer, both engines in Node, one machine with 128 MB,
programs installed from Alpine 3.24. The v86 numbers are for our published image, started from its
snapshot.

| Task | v86 | unkernel | |
|---|---|---|---|
| Run a command that does nothing | 0.31 s | 0.02 s | 17 times faster |
| Start 300 small programs | 2.6 s | 0.4 s | 6 times faster |
| Log in with `ssh` | 1.3 s | 0.5 s | 3 times faster |
| `nmap`, 1,000 ports | 3.8 s | 1.1 s | 3 times faster |
| `iptables -A` | 1.2 s | 0.03 s | 37 times faster |
| `openssl passwd -6` | 1.5 s | 0.3 s | 6 times faster |
| Make an EC key and a certificate | 2.9 s | 0.6 s | 5 times faster |
| `ssh-keygen -t rsa -b 2048` | 12.6 s | 0.6 s | 20 times faster |
| Host keys and `sshd` start | 36.8 s | 6.7 s | 5 times faster |
| Python, a loop of 200,000 steps | 3.6 s | 0.9 s | 4 times faster |
| `bash` loop, 2,000 turns with a pipe each | 38.3 s | 6.6 s | 6 times faster |
| SHA-256 of 16 MB | 2.9 s | 0.4 s | 7 times faster |
| `seq 250000 \| gzip \| gunzip` | 2.1 s | 3.4 s | 1.6 times slower |
| `awk`, 300,000 multiplications | 2.1 s | 5.9 s | 3 times slower |
| `seq 100000 \| sort -r` | 0.9 s | 5.1 s | 6 times slower |

The pattern: anything that starts programs, reads files or uses the network is much faster. Long
calculations inside one program are slower, except where the processor's built-in cryptography is
used. Labs are mostly the first kind.

What worked:

- **Start.** A machine without a network card is ready 0.4 s after a cold start, with no snapshot.
  With a network card a cold start takes 4 s. Saving a running machine took 0.05 s and restoring it
  0.13 s; the saved state was 23 MB before compression.
- **Two and three machines in the browser**, each in its own worker, joined by a switch written in
  JavaScript, as CyberLab does now. Headless Chromium 158, no special server headers. `ping`, an
  `nmap` scan (2.4 s), `tcpdump`, and blocking a port with `iptables` all worked between machines.
  The page sees every Ethernet frame, so the packet viewer could be kept.
- **Running commands without our agent.** The engine has its own way to run a command in a machine
  and get the output and exit code. It would replace `labagent` and the second serial port.
- **Installing software is fast.** `apk add` of 56 packages (94 MB) from Alpine's server took 7 s.
  On Debian 13, `apt install figlet` took 9 s with the download.
- **More packages exist.** 64-bit ARM is a main platform for Alpine and Debian. `john`, missing on
  32-bit Alpine, is there. `hashcat`, `sqlmap`, `gobuster`, `metasploit` and `zeek` are still not
  in Alpine 3.24.
- **Size.** The engine is 13 MB (5 MB compressed) and its Alpine base image is 4 MB.

What did not work, or is missing:

| Gap | Effect on labs |
|---|---|
| One network card per machine | No routers or firewalls between two networks: `subnets-and-routing` and `arp` today, and N6, N7, N13 and the capstone N15 in this plan. Fixed in [our own kernel](#our-own-kernel). |
| No VLAN, WireGuard, RAID, LVM or disk encryption support in the kernel; no IPv6; no quotas | L9, N3, N14 and S11 cannot run. The kernel loads no modules, so each feature needs a kernel build. Fixed in [our own kernel](#our-own-kernel). |
| `iptables` matches `limit`, `multiport`, `LOG` and `REJECT` failed in the published version | The firewall labs need them. Fixed in [our own kernel](#our-own-kernel). |
| The shipped Debian image does not run systemd | The project reports that systemd boots on Ubuntu. Not tried here. |
| `nginx` failed to start with its default settings (it expects IPv6) | A one-line setting change. |
| Packets leave a machine without checksums and in pieces of up to 64 KB | Other machines accept them, but the packet viewer would show bad checksums. A setting may turn this off; not tried. |
| Needs Chrome or Edge 137, Firefox 153 or Safari 27 | Older classroom browsers show an error instead of the lab. v86 runs on older ones. |
| A fault in the kernel ends the machine | The page would have to offer a restart. |
| Version 0.3.0, mostly one author, changing daily | Formats and behaviour may change under us. |

Not tried: systemd, Podman or Docker, our own image, a long run for stability, a real classroom
computer, and memory use with three machines.

#### Our own kernel

Later on December 18 the kernel was built from source with two changes, kept in
[tools/unkernel](../tools/unkernel/README.md): a change to the network driver so that a
machine can have up to 8 network cards, and 42 more kernel settings. The first build took 30
minutes on a 4-core cloud computer, and a rebuild after a change about 7 minutes. The engine grew
from 10.7 MB to 12.1 MB. Speed did not change.

| Tried on the new kernel | Result |
|---|---|
| A router with two cards between two networks | Works: `ping` and `traceroute` show two hops, `curl` and an `nmap` scan pass through, NAT rule accepted |
| VLAN on a trunk between two machines | Works |
| WireGuard tunnel between two machines | Works, once checksum offload is off on every machine (a setting we added) |
| IPv6 | Works on one machine; not tried between machines |
| RAID 1, then LVM on top, then ext4 | Works |
| Disk encryption | Works with `--pbkdf pbkdf2`. The default setting runs out of memory at 128 MB. |
| Quotas (`mkfs.ext4 -O quota`, mount with `usrquota`) | Mounts; limits not tried |
| `iptables` with `multiport`, `state`, `limit`, `mac`, `LOG`, `REJECT`; `nft` with `log`, `reject`, `limit` | Work |

The driver change is ours to maintain unless the project accepts it.

#### Running the labs on it

Built on December 18, next to v86, so nothing that works today changes. How to build and publish
it is in [tools/unkernel/README.md](../tools/unkernel/README.md).

- **The image** is Alpine 3.24 for 64-bit ARM with the same package list, accounts, OpenRC services
  and helper scripts as the v86 image. A script builds it inside an unkernel machine, so it needs
  no Linux. Packed for the web it is 183 MB (the v86 Alpine image: 171 MB), fetched piece by piece.
- **The machine layer** (`site/js/unkernel-core.js`) has the same interface as the v86 one, so the
  lab page, the switch, the checks, the file editor and the traffic view are unchanged. Checks run
  through the engine's own command channel, and the two terminals are real terminals that follow
  the window size. Machines with several cards use the same VLAN design as on v86, so the
  eight-card driver change turned out not to be needed.
- **No lab or check had to change.** Three more things were needed in the kernel: changing a
  card's address while it is up, slow-link simulation (`tc netem`), and turning off the audit
  thread, which blocked saving.

| | v86 | unkernel |
|---|---|---|
| Labs that set up and show every task as not done | 19 of 19 | 19 of 19 |
| Labs with an answer key that pass the automated test | 12 of 12 | 12 of 12 |
| Lab ready, in the automated test (1 to 4 machines) | 18 to 33 s | 3 to 9 s |
| Whole automated test: `arp` / `git-config` / `incident-response` | 73 / 94 / 111 s | 23 / 23 / 87 s |
| Lab ready in a browser (headless Chromium, 2 machines) | 15 s | 5 s (10 s with 4 machines) |
| Save a lab with 3 machines | not measured here | 0.4 s, 35 MB a machine before packing |
| Resume a saved lab | not measured here | about 1 s |

In headless Chromium a two-machine lab was solved by typing in its terminals (3 of 3 points), a
machine was restarted, the lab was saved, the page reloaded and the saved lab continued.

**unkernel became the default on December 18**, at the course owner's decision, for every Alpine
lab: in the page when the browser can run it, and in the lab tester when Node is 24.20 or newer.
On the published image (`uk-3175b319743b`) all 29 Alpine labs set up and show every task as not
done, and the 12 with an answer key here pass. One lab needed a change: `passwords` failed two
runs in three, because newer OpenSSH refuses an address for a while after many failed logins, and
on the faster engine the attacker's own login came inside that time. The lab's server now turns
that off (the lab teaches its own limit in the last task). It would have hit students too.

**What a student downloads** (measured on December 19 in headless Chromium, file sizes as
stored): a one-machine lab fetches about 32 MB the first time: the kernel 12.7 MB (4.7 MB if the
web server compresses it, as GitHub Pages should; not checked), about 100 disk pieces 7.8 MB, the
started state 4.7 MB, the base system 4.0 MB and the engine's code 1.7 MB. Each machine of a lab
used to ask for the base system and its disk pieces again, so a four-machine lab asked for 72 MB.
Since December 19 the page keeps these files in the browser's own storage (`site/js/keep.js`):
every machine shares one download (four machines: 37 MB), and a later visit to any lab fetches
only the pieces it has not seen (second visit: none). Files of older image versions are deleted.

What was open before the switch, and where it stands:

1. **Publish the image.** Done on December 18 (version `uk-0c2a0f887c43`), from the temporary
   branch `unkernel-image`. The `arp` lab passed its automated test on it on the Windows computer.
2. **A person works through the labs in a real browser**, on a classroom computer, including
   Firefox and Safari. Still open: only headless Chromium was tried.
3. **The seven labs without an answer key** only got as far as setup here.
4. **Second disk and Podman: done on December 18** (image `uk-3175b319743b`). Every machine has
   the empty 128 MB disk as `/dev/sdb`, and the storage lab passes on it in 12 s (40 s on v86).
   Podman works without `sudo`, about four times faster than on v86; with `sudo` it works but
   without limits such as `--pids-limit`, which need a kernel with BPF (details in
   [tools/unkernel/README.md](../tools/unkernel/README.md#known-differences-from-the-v86-machines)).
   A Debian image with systemd was built on December 19 (step 13 of the
   [order of work](#order-of-work)). **Not tried yet:** a long session for stability, memory use with four
   machines on a small laptop, and what an old browser shows (the page says the browser is too old).
5. **Browser age:** it needs Chrome or Edge 137, Firefox 153 or Safari 27. An older browser gets
   v86 automatically. Work saved on one engine cannot be continued on the other: the page says the
   machines were updated and offers "Start over".

To see it yourself: open [unkernel.dev](https://unkernel.dev/) in Chrome, or run `npx unkernel` with
Node 24.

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
- **Decide how much a report counts.** Checks run on the student's computer, so a determined student
  could forge a report. For high stakes, have students finish in class.
- **Test accessibility** with a screen reader and keyboard only, above all the terminal.
- **Publish a short acceptable-use note** with the security labs: these tools are for lab machines only.

## Order of work

1. **Pilot set, no image changes.** Done on December 17, except for the browser pass: L1, L2, L5, N2,
   N4, N9, S3, S4 and S7 are written and pass the automated test, and the course pages are built.
   Each course now has five or six labs. A person still has to work through each new lab once in a
   browser.
2. **Debian trial.** Done on December 18: it passed, and the image is published. Still to do:
   repeat the timings in Chrome on a classroom computer.
3. **Classroom pilot** of one live lab. Fix what it shows before writing more.
4. **One image rebuild.** The Alpine image with the packages and the second disk was built and
   published on December 18 (version `be35e0367969`), and all 16 labs pass on it. The Debian image
   was published the same day.
5. **Labs that depend on it.** Done on December 18: L7 to L10, N7, N12, N14, S6 and S8 to S11 are
   written and pass the automated test (L12 was done earlier). They use the new written questions,
   and N7 uses the Cables button. Each still needs a person to work through it in a browser.
6. **The rest**: written questions with S12, then L6, L11, N3, N6, N10, N11, N13, S5, and the capstones
   L13, N15 and S13.
7. **[Closer to modern work](#closer-to-modern-work).** Started on December 18. Done: L12
   (configuration as code), S5 (with SSH keys and secrets) and N11 (with automatic renewal) are
   written and pass the automated test; the Podman trial passed with limits; the file editor is
   built. Left: work through the three labs in a browser, add SSH keys to L10 and a DNS outage to
   N8 or N15, the API lab, the detection workflow (needs written questions), and the
   real-containers lab (needs an image build: Podman is in the recipe).
8. **[A faster engine](#unkernel-trial).** unkernel runs lab work 3 to 20 times faster. The image,
   the machine layer and our own kernel are built, every lab runs on it next to v86, and the image
   is published. **Default since December 18.** Left: work through the labs in real browsers,
   including Firefox and Safari ([list](#running-the-labs-on-it)).

9. **A web browser in the lab page.** Built on December 18: labs with `browser: true` get a
   **Web browser** button whose pages are fetched by the lab machine itself
   ([how it works and its limits](writing-labs.md)). It is switched on in N11
   (`https-certificates`) and S7 (`web-flaws`), and was tested in headless Chromium on both engines.
   Since December 19 a page's scripts can also make requests through the machine (for cookie
   theft in a cross-site scripting lab).
   Left: try it in a real browser, and decide which other labs should use it (a cross-site
   scripting lab and a cookies-and-sessions lab would now be possible).

   On December 19 two labs were written for it and pass the automated test: `web-sessions`
   (cookies and sessions) and `xss` (cross-site scripting, with cookie theft from the victim's
   browser to the attacker's listener, tried in headless Chromium).
10. **Windows-style network commands.** Built on December 19: a machine with `windows: true`
    gives the student `ipconfig`, `ping`, `tracert`, `nslookup`, `arp`, `netstat`, `route`,
    `getmac` and `netsh`, which print the machine's real state in the Windows layout
    ([details](writing-labs.md)). The lab `windows-commands` (Networking, after subnets and routing) uses them and passes the
    automated test: read the configuration, ping, trace, look up names, read the ARP table, then
    find and repair a broken laptop with `netsh`.
11. **Review of the twelve labs added on December 18.** Done on December 19 for directions only
    (teach every command, lists and code blocks); checks and setup were not changed, except that
    the `ospf` checks now answer at once when OSPF is not started (the whole not-done run took
    210 s, now 120 s; the cable task still waits up to 110 s by design). Faults the review found
    and did not fix, because there is no answer key here to test a change (on December 22 the
    `disks` checks were changed to accept both names, and the network of `arp-spoofing` became a switch):
    - `disks`: on unkernel, `lsblk` and `/proc/mdstat` call the practice disk `wdc`, not `sdb`,
      and the `/dev/sdbN` names appear a few seconds after `parted` makes a partition, so a
      student who checks at once is told the partition is missing. `parted` also prints a
      "You found a bug" notice. The text now warns about all three; the real fix is in the image
      (`labdisk` in `tools/unkernel/build-image.mjs`) or a short wait in the check.
    - `arp-spoofing`: the forged replies last 15 seconds, so tasks 2 to 4 depend on timing; and
      the network is a hub, so the attacker would see the victim's traffic even without spoofing.
    - `monitoring`: starting `snmpd` on web starts the BusyBox log service again next to rsyslog.
    - `harden-server`: `sudo passwd` only warns about a short password; the text now says so.

12. **Accessibility pass.** Done on December 19 as far as a program can check: the axe checker
    finds no problem on the home page, a course page, the start form, the lab page (also with the
    file editor, browser and traffic open) and the grading page. Fixed: a main landmark and
    heading levels, contrast of one hint, the divider and the machine tabs now work with arrow
    keys, **F6 moves out of a terminal** (Tab belongs to the shell) and Shift+F6 moves to the
    instructions, and the start form has "I use a screen reader", which makes the terminals read
    out what they print. Not done: a pass by a person with a real screen reader (NVDA or
    VoiceOver), above all for the terminal.

13. **Debian on the fast engine.** Built and tested on December 19, **published on December 20**
    (version `uk-cfe6d8edd9d6`): the site now runs the three Debian labs on unkernel. Debian 13 for ARM with systemd 257 runs on the same kernel
    as the Alpine image, in 128 MB (about 30 MB used after start). Measured here, same labs:

    | | v86 (Debian 12) | unkernel (Debian 13) |
    |---|---|---|
    | Lab ready after the download | 19 to 22 s | 2 to 5 s |
    | `sudo apt install figlet` | 11 s | 1.9 s |
    | `sudo apt install nginx-light` | 73 s | 12 s |
    | `sudo ufw enable` | 13 s | 2 s |
    | `sudo systemctl daemon-reload` | 5 s | 1.4 s |
    | Download for one machine | 32 MB | 43 MB |

    Checked: `systemd`, `software-apt` and `harden-server` set up and report every task as not
    done (their answer keys are not here, so the solved path was not run); in a headless Chrome
    the terminal works, saved work continues after a reload, `sudo reboot` comes back in about
    20 s with files and enabled services kept, and **Restart machine** takes 3 s. With the new
    image absent, the page uses the v86 Debian as before. The three labs no longer say "this
    machine is slow".

    On December 20, before publishing, the three labs were run with their answer keys on this
    image: every task fails at first and passes once solved (`systemd` 31 s, `software-apt` 29 s,
    `harden-server` 48 s, against 132, 89 and 208 s on v86). One fault was found and fixed:
    `sudo ufw enable` printed `ERROR: problem running ufw-init`, because this kernel lacks the
    ip6tables `rt` and `hl` extensions. `harden-server` now sets `IPV6=no` in `/etc/default/ufw`,
    and so will the next build. The test needs Node 24.20 or newer; with an older Node it quietly
    uses v86. To do: try one Debian lab in a real browser. The labs now get Debian 13 instead of 12; the texts name no version.
    **Size of the site:** about 375 MB since the two v86 images were dropped on December 22 (the
    limit of GitHub Pages is 1 GB).

14. **Export and import of a student's work.** Done on December 20
    ([how it works](../README.md#moving-work-to-another-computer)): one file per lab with
    progress and machines, and a small backup of the progress of all labs. Tested in a headless
    Chrome with three separate browser profiles: a lab exported in one continued in the second
    in 2 s with its files and finished task, a wrong name, a changed file and another lab's file
    were refused, the report and the grading page show the import, and a backup restored in the
    third gave "Keep my progress, start new machines". Not tried: a real browser, a four-machine
    lab (the file will be several times bigger), and the old engine.
    **For a backend later** (Firebase or similar): the file's header is one record (lab, student,
    image, progress) and the machines are files of a few MB each, so the record fits a database
    and the machines need file storage. `transfer.js` is the only place that would change.
    Sign-in would replace the typed name. Checks still run in the student's browser, so a
    backend records results and does not prove them.

15. **Review and repair of the whole project.** Done on December 22.
    - **Site:** bugs fixed, the v86 fallback removed, and a note for browsers that are too old.
    - **Checks:** those that accepted wrong work, or refused right work, were fixed in `arp-spoofing`,
      `disks`, `git-config`, `harden-server`, `https-certificates`, `incident-response`,
      `least-privilege`, `monitoring`, `ospf`, `passwords`, `systemd`, `web-sessions` and `xss`.
    - **New tasks:** capture an SSH session (`sniffing-and-ssh`); encoding or encryption, encrypt with a
      passphrase, and key exchange (`cryptography`); crack a salted hash (`passwords`, in place of
      "Add a salt").
    - **Questions and commands:** 21 multiple-choice questions now ask students to apply an idea, not to
      repeat the text. Commands that could be pasted without thinking now have to be adapted (`xss`,
      `arp-spoofing`, `intrusion-detection`). Keep to this in new labs.
    - **Course order:** `git-config` now follows `shell-scripts` in the Linux course.
    - **Tests:** the 22 labs that changed have new answer keys. All 34 labs pass from start to finish.
      Writing keys for the other 12 showed two checks that could refuse right work, now fixed: test
      listeners left open for 20 seconds (`scan-and-firewall`), and a missing `traceroute` answer
      (`subnets-and-routing`).
    - **Faster starts** (25 Mbit/s and 40 ms delay, `first-network`, from the click to ready):

      | | Before | Now |
      |---|---|---|
      | First visit, clicking at once | 13.9 s | 8.2 s |
      | Later visit, clicking at once | 3.6 s | 1.0 s |
      | Later visit, or after the course page, with 5 s on the lab's first page | 2.3 s or more | 0.1 s |

      What does it: the page sets up the machines while its form is still open, if the browser knows
      the student's name and has no saved machines (`startEarly` in `lab-page.js`; thrown away after
      10 minutes or for another name). A course page downloads the machine image. The first addresses
      are set with one `ip -batch` instead of `ifup`, and the random seed with Perl instead of Python.
      The page fetches the disk pieces that every lab needs together (`tools/first-pieces.mjs`: run
      it after a new image). Debian labs gain only from the early start, because most of their time
      goes into their own setup scripts.

16. **Medical devices: first lab done on December 22.** `infusion-pump` (Security): isolate an old pump
    without stopping its readings, alarms or drug library updates. It brought the panel for device screens
    and machines without a terminal (see [Writing labs](writing-labs.md)), which can also show a
    monitor, a thermostat or a door lock.
    - **Checked against public sources, but only through search summaries:** pumps talk to a pump
      server, not to a nurse's station; servers also open connections to pumps; IHE sends alarms
      as a separate message; scanning has upset medical devices. Known simplifications are
      listed in the lab. Still wanted: someone who works with these devices reads it.
    - **Ideas for next labs:** read a patient message (HL7), tampered readings, access to devices,
      an incident on the ward. With two easy opening labs they could be a course of their own.

17. **A simpler lab page.** Built on December 23, after two rounds of review by simulated students
    (not real ones) on a mock-up: one terminal with machine tabs, a **Second view** for another
    machine or a second terminal, the editor and browser beside the terminal, a **More** menu for
    what is rarely needed, and one part at a time on phones and zoomed screens
    ([how it works](writing-labs.md#the-lab-page)). Labs were reworded to match.
    Left: watch two or three real students use it.

18. **Accounts.** Built on December 23: optional sign-in with Google keeps finished tasks and answers
    in Firestore ([how it works, setup, rules](accounts.md)). Only for the student; a view for
    teachers is not built. It would need a way to say who teaches whom, and rules for that.

19. **Catching up in long labs.** On trial in `https-certificates` since December 23: new machines
    start with the student's finished tasks done on them ([how](writing-labs.md)). If students miss
    their own files, the next step is to save changed files in the account. If the trial goes well,
    add the steps to the other long labs.

### Still to do by hand

All three images were published from the Windows computer on December 18. These need a person:

0. **Open a Debian lab in a browser** (for example `systemd`) now that it runs on unkernel.
1. **Time Debian in Chrome on a classroom computer:** start a two-machine lab with `image: debian`
   and time `systemctl status` and `sudo apt install -y figlet` against the targets in
   [Debian trial](#debian-trial).
2. **Work through the nine pilot labs once in a browser**, and the three from step 7: L12, N11 and S5.

To rebuild an image later, see the README. On Windows, `tools/*.mjs` scripts that start machines
may end with a Node assertion (`UV_HANDLE_CLOSING`) after printing their results. The results
are still good.

Every lab follows the same rule as today: the automated test must show each task failing at first and
passing once solved, and then a person works through it once in a browser.

## Decisions needed

1. **Does COMP 1010 have to include `apt` and systemd in CyberLab?** The trial shows it can, if
   the timings hold on classroom computers. Recommended: yes, with L7, L8 and L10 on Debian.
2. **Is one lab a week the right number**, and how long is a lab session? The live labs are planned for
   20 to 45 minutes.
3. **Which course comes first?** Networking is closest to complete and has full course notes to build on.
4. **Will any lab count enough to need supervised completion?**

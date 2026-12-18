#!/bin/sh
# Runs inside the new Debian system (chroot) during image/debian/build.sh.
set -eu
export DEBIAN_FRONTEND=noninteractive LC_ALL=C
# Rebuilding the manual index after every install takes minutes in the emulator.
echo 'man-db man-db/auto-update boolean false' | debconf-set-selections
printf 'APT::Install-Recommends "false";\nAPT::Install-Suggests "false";\n' > /etc/apt/apt.conf.d/90lab
apt-get -q update
apt-get -q -y install $(cat /root/packages.txt)

# --- helper that reseeds the RNG after a snapshot is restored
apt-get -q -y install gcc libc6-dev
gcc -Os -s -o /usr/local/sbin/labseed /usr/local/src/labseed.c
rm /usr/local/src/labseed.c
apt-get -q -y purge gcc libc6-dev
apt-get -q -y autoremove --purge

# --- small local package repository, so "apt install" works with no internet
mkdir -p /srv/apt
apt-get -q -y install --download-only $(cat /root/repo-packages.txt)
mv /var/cache/apt/archives/*.deb /srv/apt/
(cd /srv/apt && apt-ftparchive packages . > Packages && gzip -9k Packages && apt-ftparchive release . > Release)
apt-get clean
echo 'deb [trusted=yes] file:/srv/apt ./' > /etc/apt/sources.list
rm -rf /var/lib/apt/lists/*
apt-get -q update
mandb -q
# Installing is slow in the emulator: do not wait for the disk after every file, and skip
# the downloads of translations that the repository does not have.
echo force-unsafe-io > /etc/dpkg/dpkg.cfg.d/lab
printf 'Acquire::Languages "none";\nDPkg::Use-Pty "0";\n' >> /etc/apt/apt.conf.d/90lab
# apt asks every package its questions before installing, with a Perl program that takes 7 seconds here.
rm -f /etc/apt/apt.conf.d/70debconf

# --- accounts
useradd -m -s /bin/bash -g users -G sudo student
echo 'student:student' | chpasswd
echo 'root:toor' | chpasswd
echo 'student ALL=(ALL:ALL) NOPASSWD: ALL' > /etc/sudoers.d/lab
chmod 440 /etc/sudoers.d/lab
for h in /root /home/student; do echo '. /etc/profile.d/lab.sh' >> $h/.bashrc; done
: > /etc/motd; touch /home/student/.hushlogin /root/.hushlogin; chown student:users /home/student/.hushlogin

# --- terminals: two for the student, one for the check agent
cat > /etc/systemd/system/lab-tty@.service <<'EOT'
[Unit]
Description=Student terminal on %I
After=systemd-user-sessions.service
[Service]
ExecStart=-/sbin/agetty --autologin student --noclear --noissue -L 115200 %I xterm-256color
Restart=always
RestartSec=0
TTYPath=/dev/%I
TTYReset=yes
TTYVHangup=yes
KillMode=process
IgnoreSIGPIPE=no
SendSIGHUP=yes
[Install]
WantedBy=multi-user.target
EOT
cat > /etc/systemd/system/labagent.service <<'EOT'
[Unit]
Description=Runs lab setup and checks for the web page
[Service]
ExecStart=/usr/local/sbin/labagent
Restart=always
RestartSec=0
KillMode=process
[Install]
WantedBy=multi-user.target
EOT
cat > /etc/systemd/system/labnet.service <<'EOT'
[Unit]
Description=Create the lab network cards
DefaultDependencies=no
After=systemd-modules-load.service local-fs.target
Before=networking.service network-pre.target
Wants=network-pre.target
[Service]
Type=oneshot
RemainAfterExit=yes
# The default read-ahead of 8 MB makes every small file read very slow in the emulator.
ExecStart=/bin/sh -c 'echo 128 > /sys/block/sda/queue/read_ahead_kb; exec /usr/local/sbin/labnet'
[Install]
WantedBy=sysinit.target
EOT
cat > /etc/systemd/system/ssh-hostkey.service <<'EOT'
[Unit]
Description=Create this machine's own SSH host key
Before=ssh.service
ConditionPathExists=!/etc/ssh/ssh_host_ed25519_key
[Service]
Type=oneshot
ExecStart=/usr/bin/ssh-keygen -q -t ed25519 -N "" -f /etc/ssh/ssh_host_ed25519_key
[Install]
RequiredBy=ssh.service
EOT
systemctl enable lab-tty@ttyS0 lab-tty@ttyS2 labagent labnet ssh-hostkey
systemctl mask serial-getty@ttyS0.service getty@tty1.service console-getty.service
systemctl set-default multi-user.target

# --- services: only what a lab needs, so the machine is quiet and quick
systemctl disable ssh ufw nftables 2>/dev/null || true
systemctl mask apt-daily.timer apt-daily-upgrade.timer man-db.timer e2scrub_all.timer fstrim.timer \
    systemd-pstore.service systemd-random-seed.service systemd-update-utmp.service e2scrub_reap.service
mkdir -p /etc/systemd/journald.conf.d /etc/systemd/system.conf.d
printf '[Journal]\nSystemMaxUse=16M\nRuntimeMaxUse=8M\n' > /etc/systemd/journald.conf.d/lab.conf
printf '[Manager]\nDefaultTimeoutStartSec=60s\nDefaultTimeoutStopSec=15s\n' > /etc/systemd/system.conf.d/lab.conf
echo debian > /etc/hostname
printf 'auto lo\niface lo inet loopback\n' > /etc/network/interfaces
printf '127.0.0.1\tlocalhost\n::1\tlocalhost\n' > /etc/hosts
rm -f /etc/resolv.conf; : > /etc/resolv.conf
echo 'LABEL=root / ext4 rw,relatime 0 1' > /etc/fstab
echo virtio_net > /etc/modules-load.d/lab.conf
# Only ed25519 host keys: generating RSA keys takes far too long in an emulator.
rm -f /etc/ssh/ssh_host_*
echo 'HostKey /etc/ssh/ssh_host_ed25519_key' > /etc/ssh/sshd_config.d/lab.conf
depmod "$(ls /lib/modules)"
rm -rf /var/log/*.log /var/log/apt/* /var/cache/debconf/*-old /usr/share/doc/*/changelog* /tmp/*

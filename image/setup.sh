#!/bin/sh
# Runs inside the new system (chroot) during image/build.sh.
set -eu
apk update -q
apk add -q --no-progress $(cat /root/packages.txt)
# Installing suricata downloads the full public rule set (about 70,000 rules). Labs bring their own
# few rules, and the full set would not fit in a lab machine's memory or the disk.
rm -rf /var/lib/suricata/rules /var/lib/suricata/update /var/lib/suricata/*.rules
df -h / | tail -1

# --- helper that reseeds the RNG after a snapshot is restored
apk add -q --virtual .build build-base linux-headers abuild
gcc -Os -s -o /usr/local/sbin/labseed /usr/local/src/labseed.c
rm -r /usr/local/src/labseed.c

# --- small local package repository, so "apk add" works with no internet
mkdir -p /srv/apk/x86
cd /srv/apk/x86
apk fetch -q -R $(cat /root/repo-packages.txt)
openssl genrsa -out /root/lab.rsa 2048 2>/dev/null
openssl rsa -in /root/lab.rsa -pubout -out /etc/apk/keys/lab.rsa.pub 2>/dev/null
apk index -q --rewrite-arch x86 -o APKINDEX.tar.gz ./*.apk
abuild-sign -q -k /root/lab.rsa -p lab.rsa.pub APKINDEX.tar.gz
rm /root/lab.rsa
cd /
apk del -q .build
echo /srv/apk > /etc/apk/repositories
rm -rf /var/cache/apk/* /var/lib/apk/lists/*
apk update -q

# --- precompile Python (very slow to do in the emulator) and index the manual pages
python3 -m compileall -q /usr/lib/python3* || true
makewhatis /usr/share/man

# --- accounts
adduser -D -s /bin/bash -G users student
adduser student wheel
echo 'student:student' | chpasswd
echo 'root:toor' | chpasswd
sed -i 's#^root:\(.*\):/bin/[a-z]*sh$#root:\1:/bin/bash#' /etc/passwd
printf '%%wheel ALL=(ALL:ALL) ALL\nstudent ALL=(ALL:ALL) NOPASSWD: ALL\n' > /etc/sudoers.d/lab
chmod 440 /etc/sudoers.d/lab
for h in /root /home/student; do echo '[ -f /etc/profile ] && . /etc/profile' > $h/.bash_profile; echo '. /etc/profile.d/lab.sh' > $h/.bashrc; done
chown student:users /home/student/.bash*

# --- terminals: two for the student, one for the check agent
cat > /etc/inittab <<'EOT'
::sysinit:/sbin/openrc sysinit
::sysinit:/sbin/openrc boot
::wait:/sbin/openrc default
ttyS0::respawn:/sbin/agetty --autologin student --noclear --noissue -L 115200 ttyS0 xterm-256color
ttyS1::respawn:/usr/local/sbin/labagent
ttyS2::respawn:/sbin/agetty --autologin student --noclear --noissue -L 115200 ttyS2 xterm-256color
::ctrlaltdel:/sbin/reboot
::shutdown:/sbin/openrc shutdown
EOT
: > /etc/motd

# --- services
for s in devfs dmesg mdev hwdrivers; do rc-update -q add $s sysinit; done
for s in modules sysctl hostname bootmisc syslog localmount root labnet networking; do rc-update -q add $s boot; done
for s in killprocs mount-ro; do rc-update -q add $s shutdown; done
rc-update -q add crond default

# --- containers (podman): control groups, and a range of user IDs so student needs no sudo
rc-update -q add cgroups boot
echo 'student:100000:65536' > /etc/subuid
echo 'student:100000:65536' > /etc/subgid
printf '#!/bin/sh\n# podman without sudo expects this\nmount --make-rshared /\n' > /etc/local.d/shared-root.start
chmod 755 /etc/local.d/shared-root.start
rc-update -q add local default
echo alpine > /etc/hostname
printf 'auto lo\niface lo inet loopback\n' > /etc/network/interfaces
printf '127.0.0.1\tlocalhost\n::1\tlocalhost\n' > /etc/hosts
: > /etc/resolv.conf
echo 'LABEL=root / ext4 rw,relatime 0 0' > /etc/fstab
printf 'virtio_net\n' >> /etc/modules
# Only ed25519 host keys: generating RSA keys takes far too long in an emulator.
rm -f /etc/ssh/ssh_host_*
echo 'key_types_to_generate="ed25519"' >> /etc/conf.d/sshd
echo 'HostKey /etc/ssh/ssh_host_ed25519_key' > /etc/ssh/sshd_config.d/lab.conf

# --- our own kernel and core tools, if they were built (see image/kernel.sh)
if [ -d /root/kernel ]; then
    apk add -q mkinitfs kmod
    apk del -q linux-virt
    rm -rf /lib/modules/* /boot/vmlinuz* /boot/initramfs* /boot/System.map* /boot/config*
    cp /root/kernel/vmlinuz /boot/vmlinuz-virt
    cp /root/kernel/config /boot/config
    cp -r /root/kernel/lib/modules/. /lib/modules/
    depmod "$(ls /lib/modules)"
    cp /root/kernel/coreutils /usr/bin/coreutils.new
    chmod 755 /usr/bin/coreutils.new
    mv /usr/bin/coreutils.new "$(readlink -f /bin/true)"
fi

# --- boot loader, so "reboot" really reboots
echo 'features="base ext4 ata scsi"' > /etc/mkinitfs/mkinitfs.conf
mkinitfs -o /boot/initramfs-virt "$(ls /lib/modules)"
rm -f /boot/extlinux.conf /boot/*.c32
mkdir -p /boot/extlinux
cat > /boot/extlinux/extlinux.conf <<'EOT'
DEFAULT alpine
PROMPT 0
TIMEOUT 1
LABEL alpine
  LINUX /boot/vmlinuz-virt
  INITRD /boot/initramfs-virt
  APPEND root=LABEL=root modules=ext4 rootfstype=ext4 console=ttyS0 quiet loglevel=3 mitigations=off init_on_alloc=0 nowatchdog audit=0
EOT
cp /usr/share/syslinux/*.c32 /boot/extlinux/ 2>/dev/null || true
extlinux --install /boot/extlinux
ls -la /boot

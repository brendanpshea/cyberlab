#!/usr/bin/env bash
# Builds the Debian disk image for the labs that need apt and systemd. Needs root on Linux.
#   sudo image/debian/build.sh OUTPUT_DIR ALPINE_DISK
# ALPINE_DISK is the finished Alpine disk image (build/disk.img, or put back together with
# tools/join-disk.mjs). The kernel, its modules and the boot files are copied from it, so both
# systems run the same kernel and only the programs come from Debian.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
OUT=$(mkdir -p "$1" && cd "$1" && pwd)
ALPINE=$(readlink -f "$2")
SUITE=bookworm
MIRROR=https://deb.debian.org/debian
SIZE_MB=1024
WORK=$(mktemp -d /var/tmp/cyberlab-debian.XXXXXX)
R=$WORK/root
A=$WORK/alpine
cleanup() { for m in "$R/proc" "$R/sys" "$R/dev" "$R" "$A"; do mountpoint -q "$m" && umount "$m"; done
            rm -rf --one-file-system "$WORK"; }
trap cleanup EXIT

# syslinux only understands older ext4 features; no journal keeps snapshots small.
truncate -s ${SIZE_MB}M "$OUT/disk.img"
mke2fs -q -F -t ext4 -L root -m 0 -O ^64bit,^metadata_csum,^has_journal,^orphan_file "$OUT/disk.img"
mkdir "$R" "$A"
mount -o loop "$OUT/disk.img" "$R"
mount -o loop,ro "$ALPINE" "$A"

debootstrap --arch=i386 --variant=minbase "$SUITE" "$R" "$MIRROR"
echo "deb $MIRROR $SUITE main" > "$R/etc/apt/sources.list"
echo "deb $MIRROR-security $SUITE-security main" >> "$R/etc/apt/sources.list"
cp -L /etc/resolv.conf "$R/etc/resolv.conf"
printf '#!/bin/sh\nexit 101\n' > "$R/usr/sbin/policy-rc.d"; chmod 755 "$R/usr/sbin/policy-rc.d"
# Behind a proxy that inspects HTTPS, apt inside the new system needs the proxy and its certificate.
if [ -n "${HTTPS_PROXY:-}" ]; then
    echo "Acquire::https::Proxy \"$HTTPS_PROXY\";" > "$R/etc/apt/apt.conf.d/99build"
    if [ -n "${SSL_CERT_FILE:-}" ]; then install -m 644 "$SSL_CERT_FILE" "$R/etc/ssl/build-ca.crt"; echo 'Acquire::https::CAInfo "/etc/ssl/build-ca.crt";' >> "$R/etc/apt/apt.conf.d/99build"; fi
fi
mount -t proc proc "$R/proc"; mount -t sysfs sys "$R/sys"; mount --bind /dev "$R/dev"

cp -r "$HERE/../files/usr/local/." "$R/usr/local/"
cp "$HERE/../files/etc/profile.d/lab.sh" "$R/etc/profile.d/"
find "$R/usr/local/sbin" -type f -exec sed -i 's/\r$//' {} + -exec chmod 755 {} +
cp "$HERE/packages.txt" "$HERE/repo-packages.txt" "$HERE/setup.sh" "$R/root/"
mkdir -p "$R/lib/modules"
cp -r "$A/lib/modules/." "$R/lib/modules/"
# Debian's module tools cannot read gzip-compressed modules.
find "$R/lib/modules" -name '*.ko.gz' -exec gunzip {} +
env -i PATH=/usr/sbin:/usr/bin:/sbin:/bin linux32 chroot "$R" /bin/sh /root/setup.sh
rm -f "$R/root/"{packages.txt,repo-packages.txt,setup.sh} "$R/usr/sbin/policy-rc.d" "$R/etc/apt/apt.conf.d/99build" "$R/etc/ssl/build-ca.crt"

# --- boot loader, kernel and first-stage boot files, as on the Alpine image
mkdir -p "$R/boot/extlinux"
cp "$A/boot/vmlinuz-virt" "$A/boot/initramfs-virt" "$A/boot/config" "$R/boot/"
cp "$A"/boot/extlinux/*.c32 "$R/boot/extlinux/"
cat > "$R/boot/extlinux/extlinux.conf" <<'EOT'
DEFAULT debian
PROMPT 0
TIMEOUT 1
LABEL debian
  LINUX /boot/vmlinuz-virt
  INITRD /boot/initramfs-virt
  APPEND root=LABEL=root modules=ext4 rootfstype=ext4 init=/lib/systemd/systemd net.ifnames=0 console=ttyS0 quiet loglevel=3 mitigations=off init_on_alloc=0 nowatchdog audit=0 systemd.show_status=0
EOT
extlinux --install "$R/boot/extlinux"

df -h "$R" | tail -1
umount "$R/dev" "$R/sys" "$R/proc" "$A"
fstrim "$R" 2>/dev/null || true
umount "$R"
sync
echo "Built $OUT/disk.img"

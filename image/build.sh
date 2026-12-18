#!/usr/bin/env bash
# Builds the Alpine disk image. Needs root on Linux (WSL or a GitHub Actions runner).
#   sudo image/build.sh OUTPUT_DIR [KERNEL_DIR]      (KERNEL_DIR is made by image/kernel.sh)
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
OUT=$(mkdir -p "$1" && cd "$1" && pwd)
KERNEL=${2:-}
ALPINE=3.25.1
MIRROR=https://dl-cdn.alpinelinux.org/alpine
SIZE_MB=1024
WORK=$(mktemp -d /var/tmp/cyberlab.XXXXXX)
R=$WORK/root
cleanup() { mountpoint -q "$R/proc" && umount "$R/proc"; mountpoint -q "$R/dev" && umount "$R/dev"
            mountpoint -q "$R" && umount "$R"; rm -rf --one-file-system "$WORK"; }
trap cleanup EXIT

TGZ=alpine-minirootfs-$ALPINE-x86.tar.gz
curl -fsSL "$MIRROR/v${ALPINE%.*}/releases/x86/$TGZ" -o "$WORK/$TGZ"
(cd "$WORK" && curl -fsSL "$MIRROR/v${ALPINE%.*}/releases/x86/$TGZ.sha256" | sha256sum -c)

# syslinux only understands older ext4 features; no journal keeps snapshots small.
truncate -s ${SIZE_MB}M "$OUT/disk.img"
mke2fs -q -F -t ext4 -L root -m 0 -O ^64bit,^metadata_csum,^has_journal,^orphan_file "$OUT/disk.img"
mkdir "$R"
mount -o loop "$OUT/disk.img" "$R"
tar xzf "$WORK/$TGZ" -C "$R"
cp -L /etc/resolv.conf "$R/etc/resolv.conf"
mount -t proc proc "$R/proc"
mount -t tmpfs tmpfs "$R/dev"
mknod -m 666 "$R/dev/null" c 1 3; mknod -m 666 "$R/dev/zero" c 1 5; mknod -m 666 "$R/dev/urandom" c 1 9
ln -s /proc/self/fd "$R/dev/fd"
# extlinux has to find the block device behind the mounted image
LOOP=$(findmnt -no SOURCE "$R"); cp -a "$LOOP" "$R$LOOP"

cp -r "$HERE/files/." "$R/"
# The base image for containers: the machines are offline, so podman loads it from this file.
mkdir -p "$R/usr/share/lab" && cp "$WORK/$TGZ" "$R/usr/share/lab/alpine.tar.gz"
find "$R/usr/local/sbin" "$R/etc/init.d/labnet" -type f -exec sed -i 's/\r$//' {} + -exec chmod 755 {} +
cp "$HERE/packages.txt" "$HERE/repo-packages.txt" "$HERE/setup.sh" "$R/root/"
sed -i 's/\r$//' "$R/root/"*
if [ -n "$KERNEL" ]; then mkdir "$R/root/kernel"; cp -r "$KERNEL/." "$R/root/kernel/"; fi
# Behind a proxy that inspects HTTPS, apk must trust the proxy's certificate while building.
if [ -n "${SSL_CERT_FILE:-}" ]; then cp "$SSL_CERT_FILE" "$R/root/build-ca.crt"; CA=/root/build-ca.crt; fi
SSL_CERT_FILE=${CA:-} linux32 chroot "$R" /bin/sh /root/setup.sh
rm -f "$R/root/build-ca.crt"
rm -rf "$R/root/kernel"
rm -f "$R/root/"{packages.txt,repo-packages.txt,setup.sh}

df -h "$R" | tail -1
umount "$R/dev" "$R/proc"
fstrim "$R" 2>/dev/null || true
umount "$R"
sync
echo "Built $OUT/disk.img"

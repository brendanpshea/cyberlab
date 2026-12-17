#!/usr/bin/env bash
# Builds a small, fast kernel and a static set of the GNU core tools for the emulated
# machines. Needs root on Linux. Slow, but only needed when a version or setting changes.
#   sudo image/kernel.sh OUTPUT_DIR
# Stock kernels spend about a quarter of the emulator's time on a 1000 Hz clock, and stock
# coreutils loads five libraries for every small command.
set -euo pipefail
ALPINE=3.25.1
LINUX=7.3.9
COREUTILS=9.7
HERE=$(cd "$(dirname "$0")" && pwd)
OUT=$(mkdir -p "$1" && cd "$1" && pwd)
WORK=$(mktemp -d /var/tmp/cyberlab-kernel.XXXXXX)
R=$WORK/root
cleanup() { umount "$R/proc" "$R/dev" 2>/dev/null || true; rm -rf --one-file-system "$WORK"; }
trap cleanup EXIT

mkdir "$R"
curl -fsSL "https://dl-cdn.alpinelinux.org/alpine/v${ALPINE%.*}/releases/x86/alpine-minirootfs-$ALPINE-x86.tar.gz" | tar xz -C "$R"
cp -L /etc/resolv.conf "$R/etc/resolv.conf"
mount -t proc proc "$R/proc"
mount --bind /dev "$R/dev"
sed 's/\r$//' "$HERE/kernel-setup.sh" > "$R/setup.sh"
linux32 chroot "$R" /bin/sh /setup.sh "$LINUX" "$COREUTILS"
rm -rf "${OUT:?}"/*
cp -r "$R/out/." "$OUT/"
echo "Built $OUT"

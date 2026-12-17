#!/bin/sh
# Runs inside a temporary Alpine system (chroot) during image/kernel.sh.
#   kernel-setup.sh LINUX_VERSION COREUTILS_VERSION
set -eu
KV=$1
CV=$2
apk add -q build-base linux-headers bash bc bison flex perl elfutils-dev openssl-dev openssl-libs-static gmp-dev mpc1-dev mpfr-dev xz zstd diffutils findutils kmod python3 curl linux-virt coreutils gawk rsync
mkdir -p /src /out; cd /src
curl -fsSL https://cdn.kernel.org/pub/linux/kernel/v7.x/linux-$KV.tar.xz | tar xJ
cd linux-$KV; cp /boot/config-* .config
c="./scripts/config"
$c -d HZ_1000 -e HZ_100 --set-val HZ 100 -d SMP -d PREEMPT_LAZY -d PREEMPT_DYNAMIC -e PREEMPT_NONE -d IRQ_TIME_ACCOUNTING -d PARAVIRT_TIME_ACCOUNTING -e TICK_CPU_ACCOUNTING
$c -d FTRACE -d KPROBES -d DEBUG_INFO -d DEBUG_INFO_BTF -e DEBUG_INFO_NONE -d DEBUG_LIST -d DEBUG_SHIRQ -d DEBUG_STACKOVERFLOW -d DEBUG_KERNEL -d DEBUG_MISC -d LIST_HARDENED -d HARDENED_USERCOPY -d INIT_ON_ALLOC_DEFAULT_ON
$c -d STACKPROTECTOR -d STACKPROTECTOR_STRONG -d RANDOMIZE_BASE -d RANDOMIZE_KSTACK_OFFSET -d RANDOMIZE_KSTACK_OFFSET_DEFAULT -d CPU_MITIGATIONS -d X86_GENERIC -d SLAB_FREELIST_RANDOM -d SHUFFLE_PAGE_ALLOCATOR
$c -d SECURITY_APPARMOR -d SECURITY_LOCKDOWN_LSM -d SECURITY_LANDLOCK -d SECURITY_YAMA -d AUDIT -d MEMCG -d BPF_LSM --set-str LSM "" -d PARAVIRT_SPINLOCKS -d MODULE_SIG -d MODVERSIONS --set-str LOCALVERSION "-cyberlab" -d WERROR
for x in DRM SOUND USB_SUPPORT WLAN XEN KVM VIRTUALIZATION HYPERV INFINIBAND BTRFS_FS XFS_FS GFS2_FS OCFS2_FS CEPH_FS NFSD SCSI_LOWLEVEL MD_RAID456 DLM AFS_FS CIFS F2FS_FS JFS_FS NILFS2_FS OPENVSWITCH IP_VS TIPC IP_SCTP RDS MEDIA_SUPPORT HID ETHERNET MPTCP MPLS BATMAN_ADV; do $c -d $x; done
make ARCH=i386 olddefconfig >/dev/null; grep -E "^CONFIG_(HZ|SMP|PREEMPT.*|ATA_PIIX|VIRTIO_NET|VLAN_8021Q|NF_TABLES|EXT4_FS|PACKET)=" .config
make ARCH=i386 -j12 bzImage modules 2>&1 | grep -E "error|Error|Kernel:" | tail -20
rm -rf /out/*; make ARCH=i386 INSTALL_MOD_PATH=/out INSTALL_MOD_STRIP=1 modules_install >/dev/null; cp arch/x86/boot/bzImage /out/vmlinuz; cp .config /out/config
cd /src; curl -fsSL https://ftp.gnu.org/gnu/coreutils/coreutils-$CV.tar.xz | tar xJ; cd coreutils-$CV
FORCE_UNSAFE_CONFIGURE=1 LDFLAGS=-static ./configure -q --prefix=/usr --enable-single-binary=symlinks --without-openssl --disable-acl --disable-xattr --disable-nls --enable-no-install-program=kill,uptime >/dev/null 2>&1; make -j12 >/dev/null 2>&1; strip src/coreutils; cp src/coreutils /out/

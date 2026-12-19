# The unkernel engine

[unkernel](https://github.com/pithings/unkernel) is Linux compiled to WebAssembly. Programs inside
it are 64-bit ARM programs. It runs the labs several times faster than v86. Since December 18 it
is the default for every Alpine lab, on the site and in `tools/test-lab.mjs`. A Debian image for it
was built on December 19 and is [waiting to be published](#debian); until then Debian labs run on
v86. v86 also remains for browsers too old for unkernel, and for comparing: add `&engine=v86` to a lab's
address, or `--engine v86` to the tester. The history of this work is in
[docs/plan.md](../../docs/plan.md#unkernel-trial).

It needs a browser from mid-2025 or later (Chrome or Edge 137, Firefox 153, Safari 27) and, for the
tools here, Node 24.20 or newer.

| File | What it is |
|---|---|
| `kwnet.patch` | Our change to unkernel's network driver (`drivers/net/kwnet.c`, GPL-2.0): a card's address can be changed while it is up, checksum offload can be turned off (`kwnet.offload=0`), and a machine can have up to 8 cards (`kwnet.ports=N`, not used by the labs). |
| `kernel-options.config` | Lines added to unkernel's kernel settings (`arch/wasm/configs/kw_defconfig`): VLAN, WireGuard, IPv6, RAID, LVM, disk encryption, quotas, slow-link simulation and firewall matches. |
| `build-image.mjs` | Builds the lab disk: Alpine for ARM with `image/packages.txt`, the lab accounts and OpenRC. The same recipe as `image/setup.sh`, run inside an unkernel machine, so it needs no Linux. |
| `build-debian.mjs` | Builds the Debian lab disk: the engine's Debian 13 for ARM, with systemd as the first process, `image/debian/packages.txt` and the lab accounts. The same recipe as `image/debian/setup.sh`. |
| `pack.mjs` | Puts the engine, the disk (in pieces) and a just-started machine state into `site/vm/uk-…/`, and writes `site/vm/unkernel.json` (Alpine) or `site/vm/unkernel-NAME.json` (another system, given as the third argument). |
| `node-vm.mjs` | Lab machines in Node, for `node tools/test-lab.mjs --engine unkernel LAB`. |
| `router-test.mjs` | From the first trial: three machines, the middle one with two real cards (`kwnet.ports=2`). Paths inside it point at the trial's folders. |

In the site, `site/js/unkernel-core.js` is the machine (the same interface as `vm-core.js`),
`unkernel-disk.js` reads the disk pieces, and `unkernel-worker.js` runs one machine per worker.

## How a machine with several network cards works

The same way as on v86: the machine has one real card, `labnet` makes one VLAN card per network on
it, and the page's switch adds and removes the tags. The engine needs nothing special for it.

## Building everything

On Linux, with clang 21 or newer, Zig 0.16, Node 24.20, `flex` and `zstd`. Built from unkernel
commit `580e63d`.

1. In the unkernel checkout: `KW_SMP=0 KW_VK=0 KW_VA=0 kernel/build.sh toolchain`, then `binaryen`,
   `kernel`, `datadisk` and `base`. The first run takes about 30 minutes on 4 cores.
2. In `vendor/src/linux-wasm-kernel`: apply `kwnet.patch` and append `kernel-options.config` to
   `arch/wasm/configs/kw_defconfig`. Then `kernel/build.sh kernel` and `kernel/build.sh datadisk`
   again (about 7 minutes). The result is `vendor/build/bundle/unkernel.wasm`.
3. The engine's web module: `npm install --no-save obuild typescript`, then `npx obuild`. It asks
   for the graphics files, which the labs do not use: point `UNKERNEL_GL` and `UNKERNEL_VK` at the
   ones in the published `unkernel` npm package.
4. The disk (about 10 minutes, downloads packages from Alpine):
   `UNKERNEL=<checkout> node tools/unkernel/build-image.mjs build/unkernel/lab.img <alpine.erofs>`.
   `alpine.erofs` is the Alpine base image of the unkernel release.
5. Pack: `UNKERNEL=<checkout> node tools/unkernel/pack.mjs build/unkernel/lab.img <alpine.erofs>`.
6. Test: `UNKERNEL=<checkout> node tools/test-lab.mjs --engine unkernel --all`, then `npm start`
   and open a lab with `&engine=unkernel`.
7. Publish, when it is to go live: `node tools/image.mjs publish unkernel`, then commit
   `site/vm/unkernel.json`. Do not commit that file before the image is published: the site's
   deploy downloads every image that a `site/vm/*.json` names.

## Debian

The same kernel and engine run Debian 13 with systemd. The site and the tester use this image for
`image: debian` labs as soon as `site/vm/unkernel-debian.json` exists; without that file they use
the v86 Debian image.

1. Build (about 3 minutes, downloads packages from deb.debian.org):
   `UNKERNEL=<checkout> node tools/unkernel/build-debian.mjs build/unkernel/debian.img <debian.erofs>`.
   `debian.erofs` is the Debian base image of the unkernel release.
2. Pack: `UNKERNEL=<checkout> node tools/unkernel/pack.mjs build/unkernel/debian.img <debian.erofs> debian`.
   The base system is 78 MB, so it is stored in pieces (`base/N.bin`) and a machine fetches only
   the pieces it reads.
3. Test: `node tools/test-lab.mjs systemd`, then a Debian lab in the browser.
4. Publish: `node tools/image.mjs publish unkernel-debian`, then commit
   `site/vm/unkernel-debian.json`.

The image built on December 19 (`uk-cfe6d8edd9d6`, 178 MB) is on the temporary branch
`unkernel-debian-image`, together with its `site/vm/unkernel-debian.json`. To publish it, on a
signed-in computer (`gh auth login` once), in the repository folder:

```
git pull
git fetch origin unkernel-debian-image
git archive -o build/debian-image.tar origin/unkernel-debian-image site/vm/uk-cfe6d8edd9d6 site/vm/unkernel-debian.json
tar -xf build/debian-image.tar
node tools/image.mjs publish unkernel-debian
git add site/vm/unkernel-debian.json
git commit -m "Publish the Debian image for unkernel"
git push
git push origin --delete unkernel-debian-image
```

(Make the `build` folder first if it is not there.) From then on Debian labs use the fast engine.

How it differs from the Alpine image:

- systemd is process 1. The engine's start script (`kw-init`) prepares the disks and then hands
  over to systemd; the engine's helper that runs commands and terminals is the unit `kw-serve`.
- Terminals start with `su -l student`, because Debian's `login` hangs up the terminal it is given.
- The practice disk is `/dev/sdb` through a udev rule.
- `sudo reboot` takes about 20 seconds (systemd stops everything first). **Restart machine** in
  the page takes 3.
- After the build the free space is filled with zeros once: the engine's disk keeps the contents
  of freed blocks, and that doubled the download.

The kernel is GPL-2.0. Its source is unkernel's kernel tree at the commit above plus the two files
here, which is what the licence asks us to offer with the published image.

## Publishing the image that was built in the cloud

Done on December 18: `uk-0c2a0f887c43` is published and named in `site/vm/unkernel.json`. These
notes are for the next image built in the cloud. Commit `site/vm/unkernel.json` to the branch with
the image: the December 18 branch lacked it, and it had to be written by hand as
`{"engine":"unkernel","version":"uk-…","files":N}`, where N is the length of `present` in the
image's `disk.json`.

The image built on December 18 (`uk-0c2a0f887c43`) was on the temporary branch `unkernel-image`,
because it is too big for `main` and release files have to be uploaded from a signed-in computer.
On that computer, in the repository folder (needs `gh auth login` once):

```
git pull
git fetch origin unkernel-image
git archive -o build/unkernel-image.tar origin/unkernel-image site/vm
tar -xf build/unkernel-image.tar
node tools/image.mjs publish unkernel
git add site/vm/unkernel.json
git commit -m "Publish the unkernel image"
git push
git push origin --delete unkernel-image
```

(Make the `build` folder first if it is not there.) After that the site's deploy downloads the
image like the others, and any lab opens on it with `&engine=unkernel`. To check before
publishing: `npm start`, then open a lab and add `&engine=unkernel` to its address.

The branch also has `unkernel-engine/`: the built engine and the Alpine base image, for the next
section.

## Without Linux

Only steps 1 to 3 need Linux. Their result is the engine: the `dist` folder of the checkout. Put
it in a folder together with `alpine.erofs` (the `unkernel-engine` folder from the December 18
branch, now deleted, was exactly that; a copy is in `build/unkernel-engine` on the Windows computer,
outside git) and use that folder as `UNKERNEL` for steps 4 to 7, on any computer with
Node 24.20 (Node 24.13 also works with `node --experimental-wasm-jspi`):

```
set UNKERNEL=C:\path\to\unkernel-engine
node tools/unkernel/build-image.mjs build/unkernel/lab.img %UNKERNEL%\alpine.erofs
node tools/unkernel/pack.mjs build/unkernel/lab.img %UNKERNEL%\alpine.erofs
node tools/test-lab.mjs --engine unkernel --all
node tools/try-packages.mjs --engine unkernel disk containers
```

## Known differences from the v86 machines

- Terminals are `/dev/pts/0` and `/dev/pts/1`, not `ttyS0` and `ttyS2`.
- Disks are `/dev/wda` (the base system), `/dev/wdb` (the lab disk) and `/dev/wdc` (the empty
  128 MB second disk), not `/dev/sda`. `/usr/local/sbin/labdisk`, run by `inotifyd`, makes
  `/dev/sdb`, `/dev/sdb1` … next to `wdc`, `wdc1` …, so labs can use the same names as on v86.
  Programs that print kernel names (`lsblk`, `/proc/mdstat`, `/sys/block`) still say `wdc`, so a
  check should look at `/dev/sdb…` or compare device numbers, as `site/labs/disks.yaml` does.
  LVM is told about the disk driver (`kwblk`) in `/etc/lvm/lvm.conf`.
- Podman stores containers with the `vfs` driver, because the root file system is already an
  overlay. Containers that root starts get no control group (`/etc/containers/containers.conf`):
  making one needs BPF, which the kernel lacks. So `sudo podman run` works, but `--pids-limit` and
  other limits do not; that needs a kernel rebuild with `CONFIG_BPF_SYSCALL` and `CONFIG_CGROUP_BPF`.
  Without `sudo`, Podman works as on v86. As on v86, use `--network host` or `--network none`.
- `uname -m` says `aarch64`. Packages come from Alpine's ARM repository.
- There are no kernel modules: everything is built in, so `lsmod` is empty and `modprobe` does nothing.
- Starting a machine again (Restart machine, or `reboot`) keeps the disk and does a full start-up.

# unkernel trial files

Files from the trial of the [unkernel](https://github.com/pithings/unkernel) engine on
December 18. The results are in [docs/plan.md](../../docs/plan.md#unkernel-trial). Nothing on the
site uses these files.

| File | What it is |
|---|---|
| `kwnet-ports.patch` | A change to unkernel's network driver (`drivers/net/kwnet.c`, GPL-2.0) that gives a machine up to 8 network cards. |
| `kernel-options.config` | Lines added to unkernel's kernel settings (`arch/wasm/configs/kw_defconfig`): VLAN, WireGuard, IPv6, RAID, LVM, disk encryption, quotas, audit and firewall matches. |
| `router-test.mjs` | A Node 24 test: three machines, the middle one a router with two cards. Paths inside it point at the trial's folders; change them before use. |

## How the cards work

Start the kernel with `kwnet.ports=N` on its command line. The machine then has `eth0` to
`eth(N-1)`. Every frame between the kernel and JavaScript starts with one extra byte: the number of
the card. With one card (the default) nothing changes. `kwnet.offload=0` makes a machine send
complete frames with checksums; use it on every machine that talks to other machines.

## How the kernel was built

Built from unkernel commit `580e63d` on Linux. It needs clang 21 or newer, Zig 0.16, Node 24,
`flex` and `zstd`.

1. `KW_SMP=0 KW_VK=0 KW_VA=0 kernel/build.sh toolchain`, then `binaryen`, `kernel`, `datadisk`
   and `base`. The first run takes about 30 minutes on 4 cores; most of it builds a linker.
2. In `vendor/src/linux-wasm-kernel`: apply `kwnet-ports.patch` and append
   `kernel-options.config` to `arch/wasm/configs/kw_defconfig`.
3. `kernel/build.sh kernel` again (about 7 minutes). The result is
   `vendor/build/bundle/unkernel.wasm`.

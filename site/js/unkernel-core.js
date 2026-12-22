// One lab machine on the unkernel engine, with the same interface as tools/v86/vm-core.js, so that
// session.js can drive either engine. Used by the web page (in a worker) and by Node.
//   sdk: the unkernel module.   parts: { distro, disk(), disk2, memoryMiB, kernel, saved }
//   disk2: size in bytes of an empty second disk (the machine's /dev/sdb), if the image has one
//   saved: bytes from an earlier save(), to carry on from there
//   state: bytes of a machine that has just started (made by tools/unkernel/pack.mjs); starting
//          from it takes a second instead of a full start-up
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const base64 = (bytes) => { let s = ""; for (const b of bytes) s += String.fromCharCode(b); return btoa(s); };
const PATH = "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin";
// The same contract as image/files/usr/local/sbin/labagent: a root bash script, no input, one combined output.
const RUN = `export PATH=${PATH} HOME=/root LC_ALL=C.UTF-8; cd /root; d=$(mktemp -d /run/lab.XXXXXX); cat > $d/cmd
timeout "$0" bash $d/cmd </dev/null >$d/out 2>&1; rc=$?; tail -c 65536 $d/out; rm -rf $d; exit $rc`;

export function createVm(sdk, parts, emit) {
  let vm = null, stopped = false, agentText = "";
  const terminals = new Map(); // port -> pty
  const sizes = new Map();     // port -> [cols, rows]
  const mac = crypto.getRandomValues(new Uint8Array(6));
  mac[0] = (mac[0] & 0xfc) | 2;
  // Kept across restarts, like real disks. The empty one only uses memory for what is written to it.
  const blank = () => Object.assign(new sdk.ZeroBase(parts.disk2), { identity: `blank-${parts.disk2}` }); // a saved machine checks it on restore
  const disks = [parts.disk(), ...(parts.disk2 ? [new sdk.CowDisk(blank())] : [])];
  const net = { mac, send: (frame) => emit({ type: "frame", data: frame.slice() }) };

  // offload=0: machines must fill in checksums, because frames go to other machines, not to a host.
  // audit=0: the audit thread would stop the machine from being saved.
  const cmdline = `${sdk.bundledBoot(parts.kernel).cmdline} kwnet.offload=0 audit=0`;
  async function boot(saved) {
    const restore = saved ? sdk.decodeSnapshot(new Uint8Array(saved)) : undefined;
    const savedMac = restore?.devices?.network?.mac;
    if (savedMac) mac.set(savedMac); // the saved machine keeps the card it had
    vm = await sdk.createKernel({ kernel: parts.kernel, distro: parts.distro, memoryMiB: parts.memoryMiB ?? 128, cmdline, net, disks, worker: false, restore });
    const mine = vm;
    mine.exited.then((exit) => {
      if (stopped || vm !== mine) return;
      terminals.clear();
      // "reboot" inside the machine: start it again on the same disk
      if (exit.kind === "halt" && exit.code === 2) boot().then(() => login(), fail);
      else emit({ type: "off" });
    });
    await vm.exec("true", [], { user: "root", timeout: 60000 });
  }
  const fail = (e) => emit({ type: "error", message: String(e?.message ?? e) });

  // A shell that ends at once would be started again without pause (a broken .bashrc, or a login
  // shell that refuses). So wait before the next one, longer each time.
  const quickEnds = new Map(); // port -> how many shells in a row ended within 2 seconds
  async function open(port) {
    const mine = vm, born = Date.now();
    const [cols, rows] = sizes.get(port) ?? [80, 24];
    // Debian's login program hangs up its terminal as it starts, which cuts the terminal off
    // from the page, so there the session is started with "su -l" instead.
    const pty = await mine.spawn("/bin/sh", ["-c", "if login --version 2>&1 | grep -q util-linux; then exec su -l student; else exec login -f student; fi"], { user: "root", cols, rows });
    terminals.set(port, pty);
    (async () => {
      const reader = pty.output.getReader();
      for (;;) {
        const { value, done } = await reader.read().catch(() => ({ done: true }));
        if (done) break;
        emit({ type: "serial", port, data: value });
      }
      // The shell ended (exit, or a fresh login was asked for): start a new one, as getty would.
      const quick = Date.now() - born < 2000 ? (quickEnds.get(port) ?? 0) + 1 : 0;
      quickEnds.set(port, quick);
      if (quick) await new Promise((resolve) => setTimeout(resolve, Math.min(500 * 2 ** (quick - 1), 15000)));
      if (!stopped && vm === mine && terminals.get(port) === pty) open(port).catch(() => {});
    })();
  }
  async function login() {
    for (const port of [0, 2]) {
      const old = terminals.get(port);
      terminals.delete(port);
      old?.kill("SIGKILL");
      await open(port);
    }
  }

  async function agent(line) {
    const [id, timeout, data] = line.trim().split(" ");
    if (!data) return;
    let code = 124, output = "";
    try {
      const script = decoder.decode(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)));
      const r = await vm.exec("bash", ["-c", RUN, timeout], { user: "root", input: script, encoding: "buffer", timeout: (Number(timeout) + 5) * 1000 });
      code = r.exitCode ?? 124;
      output = base64(r.stdout);
    } catch { /* the machine is off or restarting: answer as a timeout */ }
    emit({ type: "serial", port: 1, data: encoder.encode(`\x1e${id} ${code} ${output}\n`) });
  }

  // A saved machine has no terminal sessions any more (they end with the page), so it gets new ones.
  const started = boot(parts.saved ?? parts.state).then(() => (parts.saved ? login() : null)).then(() => emit({ type: "ready" }), fail);

  return {
    run: async () => {},
    stop: async () => {},
    serial(port, data) {
      if (port !== 1) return terminals.get(port)?.write(data);
      agentText += decoder.decode(data);
      let end;
      while ((end = agentText.indexOf("\n")) >= 0) {
        const line = agentText.slice(0, end);
        agentText = agentText.slice(end + 1);
        if (line.trim()) agent(line);
      }
    },
    frame(data) { vm?.kernel.receiveFrame(data); },
    // New terminal sessions, so the student's shells see the lab's hostname, groups and files.
    login,
    resize(port, rows, cols) { sizes.set(port, [cols, rows]); terminals.get(port)?.resize(cols, rows); },
    restart: async () => { const old = vm; vm = null; terminals.clear(); quickEnds.clear(); try { await old?.stop(); } catch { /* it was already off */ } await boot(); await login(); },
    // The machine's memory and everything written to its disk, as one ArrayBuffer. It keeps running.
    save: async () => {
      const bytes = sdk.encodeSnapshot(await vm.snapshot({ forkDisks: true, dropCaches: true }));
      return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    },
    destroy() { stopped = true; started.then(() => vm?.stop()); },
  };
}

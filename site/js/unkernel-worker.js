// One unkernel machine in its own worker.
import { createVm } from "./unkernel-core.js";
import { chunkedBase } from "./unkernel-disk.js";
import { kept } from "./keep.js";

let vm;
let created = Promise.resolve();
const transferable = (data) => (data instanceof Uint8Array ? [data.buffer] : []);
self.onmessage = ({ data: message }) => {
  if (message.type === "create") created = handle(message);
  else created.then(() => handle(message)); // messages that come early wait until there is a machine
};
async function handle(message) {
  try {
    if (message.type === "create") {
      const { base, version, disk, kernel, state, saved } = message;
      const [sdk, distro] = await Promise.all([
        import(`${base}engine/web.mjs`),
        message.distro ? message.distro.arrayBuffer().then((b) => new Uint8Array(b)) : null,
      ]);
      const baseName = disk.base ?? "alpine.erofs";
      const unpack = async (i, folder = "disk") => {
        const response = await kept(version, `${base}${folder}/${i}.bin`).catch((error) => { self.postMessage({ type: "download-failed" }); throw error; });
        return new Uint8Array(await new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
      };
      vm = createVm(sdk, {
        kernel,
        saved, state,
        distro: distro
          ? new sdk.BaseDisk({ size: distro.length, identity: baseName, read: (off, len) => distro.subarray(off, off + len) })
          : new sdk.BaseDisk({ ...chunkedBase({ ...disk.basePieces, identity: baseName }, (i) => unpack(i, "base")), identity: baseName }),
        disk: () => new sdk.CowDisk(chunkedBase(disk, unpack)),
        disk2: disk.disk2,
      }, (out) => self.postMessage(out, transferable(out.data)));
    } else if (!vm) {
      if (message.id) throw new Error("This machine could not start.");
    } else if (message.type === "serial") vm.serial(message.port, message.data);
    else if (message.type === "frame") vm.frame(message.data);
    else if (message.type === "resize") vm.resize(message.port, message.rows, message.cols);
    else {
      const value = await vm[message.type](); // run, stop, restart, save, login
      self.postMessage({ type: "done", id: message.id, value }, value instanceof ArrayBuffer ? [value] : []);
    }
  } catch (error) {
    if (message.id) self.postMessage({ type: "done", id: message.id, error: String(error?.message ?? error) });
    else self.postMessage({ type: "error", message: String(error?.message ?? error) });
  }
}
self.addEventListener("unhandledrejection", (e) => self.postMessage({ type: "error", message: String(e.reason?.message ?? e.reason) }));

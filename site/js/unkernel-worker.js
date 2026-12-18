// One unkernel machine in its own worker (the same messages as vm-worker.js).
import { createVm } from "./unkernel-core.js";
import { chunkedBase } from "./unkernel-disk.js";

let vm;
const transferable = (data) => (data instanceof Uint8Array ? [data.buffer] : []);
const bytes = async (url) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not download ${url} (${response.status})`);
  return response;
};

self.onmessage = async ({ data: message }) => {
  try {
    if (message.type === "create") {
      const { base, disk, kernel, state, saved } = message;
      const [sdk, distro] = await Promise.all([
        import(`${base}engine/web.mjs`),
        bytes(`${base}alpine.erofs`).then((r) => r.arrayBuffer()).then((b) => new Uint8Array(b)),
      ]);
      const unpack = async (i) => {
        const response = await bytes(`${base}disk/${i}.bin`).catch((error) => { self.postMessage({ type: "download-failed" }); throw error; });
        return new Uint8Array(await new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
      };
      vm = createVm(sdk, {
        kernel,
        saved, state,
        distro: new sdk.BaseDisk({ size: distro.length, identity: "alpine.erofs", read: (off, len) => distro.subarray(off, off + len) }),
        disk: () => new sdk.CowDisk(chunkedBase(disk, unpack)),
        disk2: disk.disk2,
      }, (out) => self.postMessage(out, transferable(out.data)));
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
};
self.addEventListener("unhandledrejection", (e) => self.postMessage({ type: "error", message: String(e.reason?.message ?? e.reason) }));

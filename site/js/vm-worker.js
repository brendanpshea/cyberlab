// Each machine runs in its own worker, so it gets its own processor core.
import { V86 } from "../vendor/libv86.mjs";
import { createVm, diskOptions } from "./vm-core.js";

// v86 only logs failed downloads. Tell the page, so that a stuck machine has an explanation.
const logError = console.error;
console.error = (...args) => {
  logError(...args);
  if (String(args[0]).startsWith("Loading the image")) self.postMessage({ type: "download-failed" });
};

let vm;
const transferable = (data) => (data instanceof Uint8Array ? [data.buffer] : []);

self.onmessage = async ({ data: message }) => {
  try {
    if (message.type === "create") {
      const { base, disk, state } = message;
      const vendor = new URL("../vendor/", import.meta.url).href;
      vm = createVm(V86, {
        wasm: { wasm_path: `${vendor}v86.wasm` },
        bios: { url: `${vendor}seabios.bin` },
        vgaBios: { url: `${vendor}vgabios.bin` },
        disk: diskOptions(base, disk.size, disk.chunk),
        disk2: disk.disk2,
        state: { buffer: state },
      }, (out) => self.postMessage(out, transferable(out.data)));
    } else if (message.type === "serial") vm.serial(message.port, message.data);
    else if (message.type === "frame") vm.frame(message.data);
    else {
      const value = await vm[message.type](); // run, stop, restart, save
      self.postMessage({ type: "done", id: message.id, value }, value instanceof ArrayBuffer ? [value] : []);
    }
  } catch (error) {
    self.postMessage({ type: "error", message: String(error?.message ?? error) });
  }
};
self.addEventListener("unhandledrejection", (e) => self.postMessage({ type: "error", message: String(e.reason?.message ?? e.reason) }));

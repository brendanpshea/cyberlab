// One emulated machine. Runs in a browser worker or directly in Node.
import { BlankDisk } from "./blank-disk.js";

export const MEMORY_MB = 128;
// Size of the empty second disk (/dev/sdb) that new images are made with.
export const SECOND_DISK = 128 * 1024 * 1024;

// The shape must be identical when making and restoring a snapshot.
// disk2: size in bytes of the empty second disk, if the image was made with one
export function vmOptions({ wasm, bios, vgaBios, disk, disk2, state }) {
  return {
    ...wasm,
    memory_size: MEMORY_MB * 1024 * 1024,
    vga_memory_size: 1024 * 1024,
    bios, vga_bios: vgaBios,
    hda: disk,
    ...(disk2 ? { hdb: new BlankDisk(disk2) } : {}),
    net_device: { type: "virtio" },
    preserve_mac_from_state_image: true,
    uart1: true, uart2: true,
    disable_keyboard: true, disable_mouse: true, disable_speaker: true,
    initial_state: state,
    autostart: false,
  };
}

export function diskOptions(base, size, chunk) {
  // Keep two extensions: with only one, v86 cuts the address at an earlier dot, as in "github.io".
  return { url: `${base}disk.img.zst`, size, async: true, use_parts: true, fixed_chunk_size: chunk };
}

// v86 prints this for every frame sent to a card that is switched off.
const log = console.log;
console.log = (...args) => { if (args[0] !== "No buffer to write into!") log(...args); };

const PORTS = [0, 1, 2];

// emit(message): {type:"serial", port, data} | {type:"frame", data} | {type:"ready"}
export function createVm(V86, parts, emit) {
  const emulator = new V86(vmOptions(parts));
  const pending = PORTS.map(() => []);
  let flushing = false;
  const flush = () => {
    flushing = false;
    for (const port of PORTS) {
      if (!pending[port].length) continue;
      emit({ type: "serial", port, data: Uint8Array.from(pending[port]) });
      pending[port] = [];
    }
  };
  for (const port of PORTS) {
    emulator.add_listener(`serial${port}-output-byte`, (byte) => {
      pending[port].push(byte);
      if (!flushing) { flushing = true; setTimeout(flush, 4); }
    });
  }
  emulator.add_listener("net0-send", (frame) => emit({ type: "frame", data: frame.slice() }));
  emulator.add_listener("emulator-loaded", () => emit({ type: "ready" }));
  return {
    emulator,
    run: () => emulator.run(),
    stop: () => emulator.stop(),
    serial: (port, data) => emulator.serial_send_bytes(port, data),
    frame: (data) => emulator.bus.send("net0-receive", data),
    restart: () => emulator.restart(),
    save: () => emulator.save_state(),
    destroy: () => emulator.destroy(),
  };
}

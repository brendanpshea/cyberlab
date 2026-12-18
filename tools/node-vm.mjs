// Runs the same machines as the web page, inside Node.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { V86 } from "v86";
import { createVm, diskOptions } from "../site/js/vm-core.js";

export const ROOT = path.resolve(import.meta.dirname, "..");
const buffer = (file) => { const b = fs.readFileSync(file); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
// v86 unpacks disk pieces in a browser Worker; Node has its own zstd.
V86.prototype.zstd_decompress_worker = async (size, data) => new Uint8Array(zlib.zstdDecompressSync(data)).buffer;

const cache = new Map();
const cached = (file) => { if (!cache.has(file)) cache.set(file, buffer(file)); return cache.get(file); };

// "alpine" is described by site/vm/image.json, any other system by site/vm/NAME.json.
export const imageFile = (name = "alpine") => path.join(ROOT, "site/vm", name === "alpine" ? "image.json" : `${name}.json`);
const image = (name) => JSON.parse(fs.readFileSync(imageFile(name), "utf8"));
export const imageDir = (name) => path.join(ROOT, "site/vm", image(name).version);

// Everything a machine is made of, except its starting state.
export function vmParts(name = "alpine") {
  const { size, chunk, disk2 } = image(name);
  return {
    wasm: { wasm_path: path.join(ROOT, "node_modules/v86/build/v86.wasm") },
    bios: { buffer: cached(path.join(ROOT, "image/bios/seabios.bin")) },
    vgaBios: { buffer: cached(path.join(ROOT, "image/bios/vgabios.bin")) },
    disk: diskOptions(`${imageDir(name)}/`, size, chunk),
    disk2,
  };
}

// fresh: boot from the disk instead of starting from the snapshot. image: which system to run
export function nodeVm({ fresh = false, image: name = "alpine" }, emit) {
  const state = fresh ? undefined : { buffer: cached(path.join(imageDir(name), "state.zst")).slice(0) };
  return createVm(V86, { ...vmParts(name), state }, emit);
}

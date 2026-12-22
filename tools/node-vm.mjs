// The older v86 machines, inside Node. The site no longer uses them (it runs on unkernel only);
// they are kept for comparing the two engines and for building the v86 images.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { V86 } from "v86";
import { createVm, diskOptions } from "./v86/vm-core.js";

export const ROOT = path.resolve(import.meta.dirname, "..");
const buffer = (file) => { const b = fs.readFileSync(file); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
// v86 unpacks disk pieces in a browser Worker; Node has its own zstd.
V86.prototype.zstd_decompress_worker = async (size, data) => new Uint8Array(zlib.zstdDecompressSync(data)).buffer;

const cache = new Map();
const cached = (file) => { if (!cache.has(file)) cache.set(file, buffer(file)); return cache.get(file); };

// Each system NAME (alpine, debian) is described by tools/v86/NAME.json; the image is in build/v86.
export const IMAGES = path.join(ROOT, "build/v86");
export const imageFile = (name = "alpine") => path.join(ROOT, "tools/v86", `${name}.json`);
const image = (name) => JSON.parse(fs.readFileSync(imageFile(name), "utf8"));
export const imageDir = (name) => path.join(IMAGES, image(name).version);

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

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

const image = () => JSON.parse(fs.readFileSync(path.join(ROOT, "site/vm/image.json"), "utf8"));
export const imageDir = () => path.join(ROOT, "site/vm", image().version);

// fresh: boot from the disk instead of starting from the snapshot
export function nodeVm({ fresh = false }, emit) {
  const { size, chunk } = image();
  const dir = imageDir();
  return createVm(V86, {
    wasm: { wasm_path: path.join(ROOT, "node_modules/v86/build/v86.wasm") },
    bios: { buffer: cached(path.join(ROOT, "image/bios/seabios.bin")) },
    vgaBios: { buffer: cached(path.join(ROOT, "image/bios/vgabios.bin")) },
    disk: diskOptions(`${dir}/`, size, chunk),
    state: fresh ? undefined : { buffer: cached(path.join(dir, "state.zst")).slice(0) },
  }, emit);
}

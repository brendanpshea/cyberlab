// Splits a disk image into small compressed pieces that the browser downloads on demand.
//   node tools/split-disk.mjs DISK.img
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import zlib from "node:zlib";

const CHUNK = 256 * 1024;
const image = process.argv[2];
const vm = path.resolve(import.meta.dirname, "../site/vm");
const fd = fs.openSync(image);
const size = fs.fstatSync(fd).size;
const chunk = Buffer.alloc(CHUNK);
const read = (at) => { chunk.fill(0); fs.readSync(fd, chunk, 0, CHUNK, at); return chunk; };

// Each build gets its own folder, so browsers never mix cached pieces of two images.
const hash = crypto.createHash("sha256");
for (let at = 0; at < size; at += CHUNK) hash.update(read(at));
const version = hash.digest("hex").slice(0, 12);
fs.rmSync(vm, { recursive: true, force: true, maxRetries: 5 });
const out = path.join(vm, version);
fs.mkdirSync(out, { recursive: true });

let total = 0;
for (let at = 0; at < size; at += CHUNK) {
  const packed = zlib.zstdCompressSync(read(at), {
    params: { [zlib.constants.ZSTD_c_compressionLevel]: 17 }, pledgedSrcSize: CHUNK,
  });
  total += packed.length;
  fs.writeFileSync(path.join(out, `disk-${at}-${at + CHUNK}.img.zst`), packed);
}
fs.closeSync(fd);
fs.writeFileSync(path.join(vm, "image.json"), JSON.stringify({ version, size, chunk: CHUNK }) + "\n");
console.log(`${size / CHUNK} pieces, ${(total / 1e6).toFixed(1)} MB compressed`);

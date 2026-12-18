// Puts a downloaded machine image back together as one disk file, the opposite of split-disk.mjs.
//   node tools/join-disk.mjs OUTPUT.img [NAME]      NAME is alpine (the default) or debian
// image/debian/build.sh uses the Alpine disk to copy the kernel from.
import fs from "node:fs";
import zlib from "node:zlib";
import { imageDir, imageFile } from "./node-vm.mjs";

const [output, name = "alpine"] = process.argv.slice(2);
if (!output) { console.error("Usage: node tools/join-disk.mjs OUTPUT.img [NAME]"); process.exit(2); }
const { size, chunk } = JSON.parse(fs.readFileSync(imageFile(name), "utf8"));
const fd = fs.openSync(output, "w");
fs.ftruncateSync(fd, size);
for (let at = 0; at < size; at += chunk) {
  const piece = zlib.zstdDecompressSync(fs.readFileSync(`${imageDir(name)}/disk-${at}-${at + chunk}.img.zst`));
  if (piece.some((byte) => byte)) fs.writeSync(fd, piece, 0, piece.length, at); // leave empty pieces as holes
}
fs.closeSync(fd);
console.log(`Wrote ${output}`);

// Puts the unkernel engine and the lab disk into site/vm, in the form the web page loads.
//   UNKERNEL=/path/to/unkernel node tools/unkernel/pack.mjs build/unkernel/lab.img alpine.erofs
//   UNKERNEL=/path/to/unkernel node tools/unkernel/pack.mjs build/unkernel/debian.img debian.erofs debian
// Needs "dist" in the unkernel checkout (see tools/unkernel/README.md). Writes site/vm/VERSION/
// (not in git) and site/vm/unkernel.json, or site/vm/unkernel-SYSTEM.json for another system.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";

const root = path.resolve(import.meta.dirname, "../..");
const [image, erofs, system = "alpine"] = process.argv.slice(2);
const dist = [path.join(process.env.UNKERNEL ?? "", "dist"), process.env.UNKERNEL ?? ""].find((d) => fs.existsSync(path.join(d, "web.mjs"))) ?? "";
if (!image || !erofs || !fs.existsSync(path.join(dist, "web.mjs"))) { console.error("usage: UNKERNEL=<checkout with dist> node tools/unkernel/pack.mjs <lab.img> <alpine.erofs>"); process.exit(2); }

const chunk = 256 * 1024;
const work = path.join(root, "build/unkernel/pack");
fs.rmSync(work, { recursive: true, force: true });
fs.mkdirSync(path.join(work, "disk"), { recursive: true });
const hash = crypto.createHash("sha256");

// --- a disk image as pieces in `folder`: only the pieces that hold data
let packed = 0;
function pieces(file, folder) {
  fs.mkdirSync(path.join(work, folder), { recursive: true });
  const fd = fs.openSync(file, "r");
  const size = fs.fstatSync(fd).size;
  const present = [];
  const buffer = Buffer.alloc(chunk);
  for (let i = 0; i * chunk < size; i++) {
    const n = fs.readSync(fd, buffer, 0, chunk, i * chunk);
    if (n < chunk) buffer.fill(0, n);
    if (buffer.every((b) => b === 0)) continue;
    const z = zlib.gzipSync(buffer, { level: 9 });
    fs.writeFileSync(path.join(work, folder, `${i}.bin`), z);
    hash.update(z);
    packed += z.length;
    present.push(i);
  }
  fs.closeSync(fd);
  return { size, chunk, present };
}
const { size, present } = pieces(image, "disk");
// A base system over 16 MB (Debian) is stored in pieces too, so a machine fetches only what it reads.
const baseName = path.basename(erofs);
const basePieces = fs.statSync(erofs).size > 16 * 1024 * 1024 ? pieces(erofs, "base") : undefined;
const { SECOND_DISK } = await import("./node-vm.mjs");
fs.writeFileSync(path.join(work, "disk.json"), JSON.stringify({ size, chunk, present, disk2: SECOND_DISK, base: baseName, basePieces }));

// --- the engine: its web module, the kernel, and the base system
fs.mkdirSync(path.join(work, "engine/_chunks"), { recursive: true });
const copy = (from, to) => { const data = fs.readFileSync(from); hash.update(data); fs.writeFileSync(path.join(work, to), data); return data.length; };
let engine = copy(path.join(dist, "web.mjs"), "engine/web.mjs") + copy(path.join(dist, "unkernel.wasm"), "engine/unkernel.wasm");
for (const f of fs.readdirSync(path.join(dist, "_chunks"))) {
  if (f.endsWith(".mjs") && !/^(node|cli)/.test(f)) engine += copy(path.join(dist, "_chunks", f), `engine/_chunks/${f}`);
}
if (!basePieces) engine += copy(erofs, baseName);

const version = "uk-" + hash.digest("hex").slice(0, 12);

// --- a machine that has just started, so that lab machines need not start up one by one
const { sdk, packedParts } = await import("./node-vm.mjs");
const { createVm } = await import("../../site/js/unkernel-core.js");
const parts = await packedParts(work, version);
const state = await new Promise((resolve, reject) => {
  const vm = createVm(sdk, { ...parts, distro: parts.distro() }, async (message) => {
    if (message.type === "error") reject(new Error(message.message));
    if (message.type !== "ready") return;
    await new Promise((r) => setTimeout(r, 3000)); // let the start-up settle
    const bytes = new Uint8Array(await vm.save());
    vm.destroy();
    resolve(bytes);
  });
});
fs.writeFileSync(path.join(work, "state.bin"), zlib.gzipSync(state, { level: 9 }));
engine += fs.statSync(path.join(work, "state.bin")).size;

const target = path.join(root, "site/vm", version);
fs.rmSync(target, { recursive: true, force: true });
fs.renameSync(work, target);
fs.writeFileSync(path.join(root, "site/vm", system === "alpine" ? "unkernel.json" : `unkernel-${system}.json`), JSON.stringify({ engine: "unkernel", version, files: present.length }) + "\n");
const mb = (n) => (n / 1048576).toFixed(0) + " MB";
process.exitCode = 0;
setTimeout(() => process.exit(0), 500);
console.log(`${version}: disk ${present.length} pieces, ${mb(packed)} packed (${mb(present.length * chunk)} of data); engine, base system and start state ${mb(engine)}`);

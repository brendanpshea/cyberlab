// Lab machines on the unkernel engine, inside Node 24.20 or newer.
// By default the machines are the ones the web page gets: the packed image that
// site/vm/unkernel.json names (from "npm run image", or made by tools/unkernel/pack.mjs), run by
// the engine inside that image. Nothing needs to be set.
//   UNKERNEL        use this engine instead: a checkout of https://github.com/pithings/unkernel
//                   with our kernel built, or a folder that holds the built engine (dist)
// To try an image before packing it (needs UNKERNEL):
//   UNKERNEL_IMAGE  a disk made by tools/unkernel/build-image.mjs
//   UNKERNEL_BASE   the Alpine base image of the engine
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { pathToFileURL } from "node:url";
import { createVm } from "../../site/js/unkernel-core.js";
import { chunkedBase } from "../../site/js/unkernel-disk.js";

const ROOT = path.resolve(import.meta.dirname, "../..");
export const SECOND_DISK = 128 * 1024 * 1024; // the same size as on v86
// The packed image of each system: Alpine is named in site/vm/unkernel.json, another system NAME
// in site/vm/unkernel-NAME.json.
const infoFile = (image) => path.join(ROOT, "site/vm", image === "alpine" ? "unkernel.json" : `unkernel-${image}.json`);
function packedDir(image) {
  if (!fs.existsSync(infoFile(image))) return null;
  const { version } = JSON.parse(fs.readFileSync(infoFile(image), "utf8"));
  const dir = path.join(ROOT, "site/vm", version);
  return fs.existsSync(dir) ? { dir, version } : null;
}
// To try an image before packing it: UNKERNEL_IMAGE and UNKERNEL_BASE, for the system UNKERNEL_SYSTEM.
const trial = process.env.UNKERNEL_IMAGE ? (process.env.UNKERNEL_SYSTEM ?? "alpine") : null;
// A checkout has the source (js/node.ts); a folder with only the built engine has dist/node.mjs.
// Without UNKERNEL, the engine is the web module inside a packed image: it runs in Node too.
const anyPacked = packedDir("alpine") ?? packedDir("debian");
const entry = process.env.UNKERNEL
  ? ["js/node.ts", "dist/node.mjs", "node.mjs"].map((f) => path.join(process.env.UNKERNEL, f)).find((f) => fs.existsSync(f))
  : anyPacked && path.join(anyPacked.dir, "engine/web.mjs");
if (!entry) throw new Error(process.env.UNKERNEL ? `No unkernel engine found in ${process.env.UNKERNEL}` : "The unkernel image is not here yet. Run: npm run image");
export const sdk = await import(pathToFileURL(entry).href);

// The pieces that machines have read so far, for tools/first-pieces.mjs.
export const piecesRead = { disk: new Set(), base: new Set() };

// The packed image in `dir`, opened the same way as in the web page.
export async function packedParts(dir, version) {
  const info = { ...JSON.parse(fs.readFileSync(path.join(dir, "disk.json"), "utf8")), identity: version };
  const baseName = info.base ?? "alpine.erofs";
  const piece = (folder) => async (i) => { piecesRead[folder].add(i); return new Uint8Array(zlib.gunzipSync(fs.readFileSync(path.join(dir, folder, `${i}.bin`)))); };
  // A big base system is stored in pieces, like the disk; a small one as one file.
  let distro;
  if (info.basePieces) distro = () => new sdk.BaseDisk({ ...chunkedBase({ ...info.basePieces, identity: baseName }, piece("base")), identity: baseName });
  else { const bytes = fs.readFileSync(path.join(dir, baseName)); distro = () => new sdk.BaseDisk({ size: bytes.length, identity: baseName, read: (off, len) => bytes.subarray(off, off + len) }); }
  const stateFile = path.join(dir, "state.bin");
  return {
    kernel: await WebAssembly.compile(fs.readFileSync(path.join(dir, "engine/unkernel.wasm"))),
    distro,
    disk: () => new sdk.CowDisk(chunkedBase(info, piece("disk"))),
    disk2: info.disk2,
    state: fs.existsSync(stateFile) ? new Uint8Array(zlib.gunzipSync(fs.readFileSync(stateFile))) : undefined,
  };
}

// Is there an unkernel image of this system here?
export const unkernelHas = (image = "alpine") => trial === image || !!packedDir(image);

const loaded = new Map(); // system -> parts
async function partsFor(image) {
  if (!loaded.has(image)) {
    if (trial === image) {
      const file = path.resolve(process.env.UNKERNEL_IMAGE);
      loaded.set(image, {
        kernel: await sdk.loadKernelModule(sdk.bundledKernelUrl),
        distro: () => process.env.UNKERNEL_BASE ?? "alpine",
        // Each machine writes to its own copy in memory; the image file is never changed.
        disk: () => new sdk.CowDisk(new sdk.FileBase(file)),
        disk2: SECOND_DISK,
      });
    } else {
      const packed = packedDir(image);
      if (!packed) throw new Error(`There is no unkernel image of ${image} here: run "npm run image", or set UNKERNEL_IMAGE.`);
      loaded.set(image, await packedParts(packed.dir, packed.version));
    }
  }
  return loaded.get(image);
}

// image: the system. fresh: do a full start-up instead of starting from the packed state.
// saved: bytes from save(). The machine is ready when it emits {type: "ready"}.
export function unkernelVm({ image = "alpine", fresh = false, saved } = {}, emit) {
  let vm, queue = [];
  const ready = partsFor(image).then((parts) => {
    vm = createVm(sdk, { ...parts, distro: parts.distro(), state: fresh ? undefined : parts.state, saved }, emit);
    for (const [name, args] of queue) vm[name](...args);
    queue = null;
  }, (error) => emit({ type: "error", message: String(error?.message ?? error) }));
  // The image loads in the background; calls made before that wait for it.
  const later = (name) => (...args) => (vm ? vm[name](...args) : ready.then(() => vm?.[name](...args)));
  return Object.fromEntries(["run", "stop", "serial", "frame", "login", "resize", "restart", "save", "destroy"].map((n) => [n, later(n)]));
}

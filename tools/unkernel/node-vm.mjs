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
const infoFile = path.join(ROOT, "site/vm/unkernel.json");
const version = fs.existsSync(infoFile) ? JSON.parse(fs.readFileSync(infoFile, "utf8")).version : null;
const packed = version && fs.existsSync(path.join(ROOT, "site/vm", version)) ? path.join(ROOT, "site/vm", version) : null;
// A checkout has the source (js/node.ts); a folder with only the built engine has dist/node.mjs.
// Without UNKERNEL, the engine is the web module inside the packed image: it runs in Node too.
const entry = process.env.UNKERNEL
  ? ["js/node.ts", "dist/node.mjs", "node.mjs"].map((f) => path.join(process.env.UNKERNEL, f)).find((f) => fs.existsSync(f))
  : packed && path.join(packed, "engine/web.mjs");
if (!entry) throw new Error(process.env.UNKERNEL ? `No unkernel engine found in ${process.env.UNKERNEL}` : "The unkernel image is not here yet. Run: npm run image");
export const sdk = await import(pathToFileURL(entry).href);

// The packed image in `dir`, opened the same way as in the web page.
export async function packedParts(dir, version) {
  const info = { ...JSON.parse(fs.readFileSync(path.join(dir, "disk.json"), "utf8")), identity: version };
  const distro = fs.readFileSync(path.join(dir, "alpine.erofs"));
  const stateFile = path.join(dir, "state.bin");
  return {
    kernel: await WebAssembly.compile(fs.readFileSync(path.join(dir, "engine/unkernel.wasm"))),
    distro: () => new sdk.BaseDisk({ size: distro.length, identity: "alpine.erofs", read: (off, len) => distro.subarray(off, off + len) }),
    disk: () => new sdk.CowDisk(chunkedBase(info, async (i) => new Uint8Array(zlib.gunzipSync(fs.readFileSync(path.join(dir, "disk", `${i}.bin`)))))),
    disk2: info.disk2,
    state: fs.existsSync(stateFile) ? new Uint8Array(zlib.gunzipSync(fs.readFileSync(stateFile))) : undefined,
  };
}

let parts;
if (process.env.UNKERNEL_IMAGE) {
  const image = path.resolve(process.env.UNKERNEL_IMAGE);
  parts = {
    kernel: await sdk.loadKernelModule(sdk.bundledKernelUrl),
    distro: () => process.env.UNKERNEL_BASE ?? "alpine",
    // Each machine writes to its own copy in memory; the image file is never changed.
    disk: () => new sdk.CowDisk(new sdk.FileBase(image)),
    disk2: SECOND_DISK,
  };
} else if (packed) parts = await packedParts(packed, version);

// fresh: do a full start-up instead of starting from the packed state. saved: bytes from save()
export function unkernelVm({ fresh = false, saved } = {}, emit) {
  if (!parts) throw new Error("There is no packed image yet: run tools/unkernel/pack.mjs, or set UNKERNEL_IMAGE.");
  return createVm(sdk, { ...parts, distro: parts.distro(), state: fresh ? undefined : parts.state, saved }, emit);
}

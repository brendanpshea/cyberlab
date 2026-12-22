// Starts machines in workers. The snapshot is downloaded once and shared by all of them.
import { forgetOthers, kept } from "./keep.js";

const files = new Map();

async function download(url, onProgress) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not download ${url} (${response.status})`);
  // A compressed answer gives its packed size, which says nothing about the bytes counted here.
  const total = response.headers.get("Content-Encoding") ? 0 : Number(response.headers.get("Content-Length")) || 0;
  onProgress?.(0, total);
  const chunks = [];
  let loaded = 0;
  for (const reader = response.body.getReader(); ;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.length;
    onProgress?.(loaded, total);
  }
  return new Blob(chunks).arrayBuffer();
}

// The engine needs a browser that can pause WebAssembly (JSPI). TOO_OLD is what to tell a student
// whose browser cannot, or null.
export const TOO_OLD = typeof WebAssembly.Suspending === "function" && typeof DecompressionStream === "function" ? null
  : "This browser is too old to run the lab machines. Update it, or use a current one: Chrome or Edge 137, Firefox 153, Safari 27, or newer.";

// What an image consists of: {version, base, disk, big, pieces}. big: the files that every machine
// needs. pieces: those of the disk that every lab reads as it starts (tools/first-pieces.mjs).
async function contents(name) {
  const response = await fetch(new URL(`../vm/${name === "alpine" ? "unkernel" : `unkernel-${name}`}.json`, import.meta.url), { cache: "no-cache" });
  if (!response.ok) throw new Error(`The ${name} machine image is missing (site/vm).`);
  const { version, first = {} } = await response.json();
  const base = new URL(`../vm/${version}/`, import.meta.url).href;
  const disk = await fetch(`${base}disk.json`).then((r) => { if (!r.ok) throw new Error(`Could not download the machine image (${r.status})`); return r.json(); });
  return {
    version, base, disk,
    // A small base system is one file, shared by all machines; a big one is read in pieces.
    big: ["engine/unkernel.wasm", "state.bin", ...(disk.basePieces ? [] : [disk.base ?? "alpine.erofs"])],
    pieces: Object.entries(first).flatMap(([folder, list]) => list.map((i) => `${folder}/${i}.bin`)),
  };
}

// Stores files of an image, a few at a time. A failure does not matter: they are fetched again when needed.
function storeFiles({ version, base }, list, workers) {
  const queue = [...list];
  const work = async () => { for (let file; (file = queue.shift());) await kept(version, base + file); };
  return Promise.all(Array.from({ length: workers }, () => work().catch(() => {})));
}

// Downloads an image into the browser's store without opening it, for a lab that may be opened soon.
export async function fetchImage(name) {
  if (TOO_OLD || !globalThis.caches || navigator.connection?.saveData) return;
  const image = await contents(name);
  await storeFiles(image, [...image.big, ...image.pieces], 6);
}

// name: "alpine" (site/vm/unkernel.json) or another system (site/vm/unkernel-NAME.json).
// onProgress(bytesLoaded, bytesTotal or 0)
export function loadImage(name = "alpine", onProgress) {
  if (!files.has(name)) files.set(name, (async () => {
    if (TOO_OLD) throw new Error(TOO_OLD);
    const image = await contents(name);
    const { version, base, disk } = image;
    // Each file is downloaded once and kept by the browser (keep.js), also for the next visit.
    // The progress is that of all the files together; the total is 0 while one is unknown.
    const parts = new Map(); // address -> [loaded, total]
    const withProgress = async (url) => new Response(await download(url, (loaded, total) => {
      parts.set(url, [loaded, total]);
      const all = [...parts.values()];
      onProgress?.(all.reduce((sum, p) => sum + p[0], 0), all.every((p) => p[1]) ? all.reduce((sum, p) => sum + p[1], 0) : 0);
    }));
    const get = (file) => kept(version, base + file, withProgress);
    // A machine asks for one piece at a time, so fetch the first ones together before it does. A machine
    // that needs one sooner shares the download.
    storeFiles(image, image.pieces, 8);
    const [kernel, state, distro] = await Promise.all([
      // The kernel is compiled once and shared by every machine; the disk is fetched piece by piece.
      get("engine/unkernel.wasm").then((r) => r.arrayBuffer()).then((b) => WebAssembly.compile(b)),
      get("state.bin").then((r) => new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()),
      image.big[2] ? get(image.big[2]).then((r) => r.blob()) : null,
    ]);
    // One current version per system is kept; files of older versions are forgotten.
    let current = {};
    try { current = JSON.parse(localStorage.getItem("cyberlab/images")) ?? {}; } catch {}
    current[name] = version;
    try { localStorage.setItem("cyberlab/images", JSON.stringify(current)); } catch {}
    forgetOthers(Object.values(current));
    return { version, base, kernel, disk: { ...disk, identity: version }, state, distro };
  })()
    .catch((error) => { files.delete(name); throw error; }));
  return files.get(name);
}

// image: the result of loadImage(). saved: ArrayBuffer from an earlier save(), if resuming.
export function browserVm(image, saved, emit) {
  const worker = new Worker(new URL("./unkernel-worker.js", import.meta.url), { type: "module" });
  const calls = new Map();
  let next = 1;
  worker.onmessage = ({ data: message }) => {
    if (message.type === "done") { calls.get(message.id)?.(message); calls.delete(message.id); }
    else emit(message);
  };
  worker.onerror = (e) => emit({ type: "error", message: e.message || "The machine could not start." });
  worker.postMessage({ type: "create", base: image.base, version: image.version, disk: image.disk, distro: image.distro, kernel: image.kernel, state: saved ? undefined : image.state, saved }, saved ? [saved] : []);
  const call = (type) => new Promise((resolve, reject) => {
    const id = next++;
    calls.set(id, (answer) => (answer.error ? reject(new Error(answer.error)) : resolve(answer.value)));
    worker.postMessage({ type, id });
  });
  return {
    login: () => call("login"),
    resize: (port, rows, cols) => worker.postMessage({ type: "resize", port, rows, cols }),
    run: () => call("run"),
    stop: () => call("stop"),
    restart: () => call("restart"),
    save: () => call("save"),
    serial: (port, data) => worker.postMessage({ type: "serial", port, data }),
    frame: (data) => worker.postMessage({ type: "frame", data }, [data.buffer]),
    destroy: () => worker.terminate(),
  };
}

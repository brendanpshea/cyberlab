// Starts machines in workers. The snapshot is downloaded once and shared by all of them.
import { forgetOthers, kept } from "./keep.js";

const files = new Map();

async function download(url, onProgress) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not download ${url} (${response.status})`);
  const total = Number(response.headers.get("Content-Length")) || 0;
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

// name: "alpine" (site/vm/image.json) or another system (site/vm/NAME.json).
// onProgress(bytesLoaded, bytesTotal or 0)
// Alpine labs run on the unkernel engine. A browser that is too old for it gets the v86 engine,
// and so does a page with ?engine=v86 in its address (for comparing the two).
const canRunUnkernel = typeof WebAssembly.Suspending === "function" && typeof DecompressionStream === "function";
export function loadImage(name = "alpine", onProgress) {
  const fast = canRunUnkernel && new URLSearchParams(location.search).get("engine") !== "v86";
  if (!files.has(name)) files.set(name, (async () => {
    const info = (file) => fetch(new URL(`../vm/${file}.json`, import.meta.url), { cache: "no-cache" });
    // The unkernel image of a system is named in unkernel.json (Alpine) or unkernel-NAME.json.
    // A system that has none yet runs on v86.
    let response = fast ? await info(name === "alpine" ? "unkernel" : `unkernel-${name}`) : null;
    if (!response?.ok) response = await info(name === "alpine" ? "image" : name);
    if (!response.ok) throw new Error(`The ${name} machine image is missing (site/vm).`);
    const { version, size, chunk, disk2, engine } = await response.json();
    const base = new URL(`../vm/${version}/`, import.meta.url).href;
    if (engine === "unkernel") {
      if (typeof WebAssembly.Suspending !== "function") throw new Error("This browser is too old for the new machine engine. Use a current Chrome, Edge, Firefox or Safari.");
      // The kernel is compiled once and shared by every machine; the disk is fetched piece by piece.
      const unzip = async (r) => new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
      // Each file is downloaded once and kept by the browser (keep.js), also for the next visit.
      const withProgress = async (url) => new Response(await download(url, onProgress));
      const [kernel, disk, state, distro] = await Promise.all([
        kept(version, `${base}engine/unkernel.wasm`, withProgress).then((r) => r.arrayBuffer()).then((b) => WebAssembly.compile(b)),
        fetch(`${base}disk.json`).then((r) => r.json()),
        kept(version, `${base}state.bin`).then(unzip),
        // A small base system is one file, shared by all machines; a big one is read in pieces.
        fetch(`${base}disk.json`).then((r) => r.json()).then((d) => (d.basePieces ? null : kept(version, `${base}${d.base ?? "alpine.erofs"}`).then((r) => r.blob()))),
      ]);
      // One current version per system is kept; files of older versions are forgotten.
      let current = {};
      try { current = JSON.parse(localStorage.getItem("cyberlab/images")) ?? {}; } catch {}
      current[name] = version;
      try { localStorage.setItem("cyberlab/images", JSON.stringify(current)); } catch {}
      forgetOthers(Object.values(current));
      return { version, base, engine, kernel, disk: { ...disk, identity: version }, state, distro };
    }
    return { version, base, disk: { size, chunk, disk2 }, state: await download(`${base}state.zst`, onProgress) };
  })()
    .catch((error) => { files.delete(name); throw error; }));
  return files.get(name);
}

// image: the result of loadImage(). saved: ArrayBuffer from an earlier save(), if resuming.
export function browserVm(image, saved, emit) {
  const unkernel = image.engine === "unkernel";
  const worker = new Worker(new URL(unkernel ? "./unkernel-worker.js" : "./vm-worker.js", import.meta.url), { type: "module" });
  const calls = new Map();
  let next = 1;
  worker.onmessage = ({ data: message }) => {
    if (message.type === "done") { calls.get(message.id)?.(message); calls.delete(message.id); }
    else emit(message);
  };
  worker.onerror = (e) => emit({ type: "error", message: e.message || "The machine could not start." });
  if (unkernel) worker.postMessage({ type: "create", base: image.base, version: image.version, disk: image.disk, distro: image.distro, kernel: image.kernel, state: saved ? undefined : image.state, saved }, saved ? [saved] : []);
  else {
    const state = saved ?? image.state.slice(0);
    worker.postMessage({ type: "create", base: image.base, disk: image.disk, state }, [state]);
  }
  const call = (type) => new Promise((resolve, reject) => {
    const id = next++;
    calls.set(id, (answer) => (answer.error ? reject(new Error(answer.error)) : resolve(answer.value)));
    worker.postMessage({ type, id });
  });
  return {
    ...(unkernel && {
      login: () => call("login"),
      resize: (port, rows, cols) => worker.postMessage({ type: "resize", port, rows, cols }),
    }),
    run: () => call("run"),
    stop: () => call("stop"),
    restart: () => call("restart"),
    save: () => call("save"),
    serial: (port, data) => worker.postMessage({ type: "serial", port, data }),
    frame: (data) => worker.postMessage({ type: "frame", data }, [data.buffer]),
    destroy: () => worker.terminate(),
  };
}

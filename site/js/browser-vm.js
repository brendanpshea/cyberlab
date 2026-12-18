// Starts machines in workers. The snapshot is downloaded once and shared by all of them.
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
export function loadImage(name = "alpine", onProgress) {
  if (!files.has(name)) files.set(name, (async () => {
    const response = await fetch(new URL(`../vm/${name === "alpine" ? "image" : name}.json`, import.meta.url), { cache: "no-cache" });
    if (!response.ok) throw new Error(`The ${name} machine image is missing (site/vm).`);
    const { version, size, chunk, disk2 } = await response.json();
    const base = new URL(`../vm/${version}/`, import.meta.url).href;
    return { version, base, disk: { size, chunk, disk2 }, state: await download(`${base}state.zst`, onProgress) };
  })()
    .catch((error) => { files.delete(name); throw error; }));
  return files.get(name);
}

// image: the result of loadImage(). saved: ArrayBuffer from an earlier save(), if resuming.
export function browserVm(image, saved, emit) {
  const worker = new Worker(new URL("./vm-worker.js", import.meta.url), { type: "module" });
  const calls = new Map();
  let next = 1;
  worker.onmessage = ({ data: message }) => {
    if (message.type === "done") { calls.get(message.id)?.(message.value); calls.delete(message.id); }
    else emit(message);
  };
  worker.onerror = (e) => emit({ type: "error", message: e.message || "The machine could not start." });
  const state = saved ?? image.state.slice(0);
  worker.postMessage({ type: "create", base: image.base, disk: image.disk, state }, [state]);
  const call = (type) => new Promise((resolve) => { const id = next++; calls.set(id, resolve); worker.postMessage({ type, id }); });
  return {
    run: () => call("run"),
    stop: () => call("stop"),
    restart: () => call("restart"),
    save: () => call("save"),
    serial: (port, data) => worker.postMessage({ type: "serial", port, data }),
    frame: (data) => worker.postMessage({ type: "frame", data }, [data.buffer]),
    destroy: () => worker.terminate(),
  };
}

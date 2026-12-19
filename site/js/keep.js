// Machine image files never change under their address (the folder name is the version), so the
// browser keeps them: every machine of a lab, and every later visit, uses one download.
// Works in the page and in workers. Without the storage (private windows, old browsers) it just fetches.
const PREFIX = "cyberlab-vm-";

async function fetchOk(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not download ${url} (${response.status})`);
  return response;
}

const open = (version) => (globalThis.caches ? caches.open(PREFIX + version).catch(() => null) : Promise.resolve(null));
const alone = (name, work) => (globalThis.navigator?.locks ? navigator.locks.request(name, work) : work());

// Resolves to a Response for url, from the store if it is there. version: the image version.
// download(url): how to fetch on a miss (default: fetch); it resolves to a Response.
export async function kept(version, url, download = fetchOk) {
  const store = await open(version);
  if (!store) return download(url);
  // One fetch per address at a time, across the page and its workers: the others wait and reuse it.
  return alone(`cyberlab:${url}`, async () => {
    const hit = await store.match(url).catch(() => null);
    if (hit) return hit;
    const response = await download(url);
    await store.put(url, response.clone()).catch(() => {}); // a full disk only costs a later download
    return response;
  });
}

// Forgets the files of image versions that are no longer current.
export async function forgetOthers(current) {
  if (!globalThis.caches) return;
  for (const name of await caches.keys().catch(() => [])) {
    if (name.startsWith(PREFIX) && !current.includes(name.slice(PREFIX.length))) await caches.delete(name).catch(() => {});
  }
}

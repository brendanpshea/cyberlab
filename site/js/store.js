// What the browser remembers: the student's name, progress, and saved machines.
export const studentKey = (name) => name.trim().toLowerCase().replace(/\s+/g, " ");
const progressKey = (lab, name) => `cyberlab/progress/${lab}/${studentKey(name)}`;

export const getStudent = () => localStorage.getItem("cyberlab/student") ?? "";
export const setStudent = (name) => localStorage.setItem("cyberlab/student", name.trim());

export function loadProgress(lab, name) {
  try { return JSON.parse(localStorage.getItem(progressKey(lab, name))); } catch { return null; }
}
export const saveProgress = (lab, name, progress) => localStorage.setItem(progressKey(lab, name), JSON.stringify(progress));
export const clearProgress = (lab, name) => localStorage.removeItem(progressKey(lab, name));
// {lab: progress} for every lab this student has started in this browser.
export function allProgress(name) {
  const labs = {};
  for (let i = 0; i < localStorage.length; i++) {
    const [, lab, who] = localStorage.key(i).match(/^cyberlab\/progress\/([\w-]+)\/(.*)$/) ?? [];
    if (lab && who === studentKey(name) && loadProgress(lab, name)) labs[lab] = loadProgress(lab, name);
  }
  return labs;
}

function store(mode, action) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("cyberlab", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("machines");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const transaction = open.result.transaction("machines", mode);
      const request = action(transaction.objectStore("machines"));
      transaction.oncomplete = () => { open.result.close(); resolve(request.result); };
      transaction.onerror = transaction.onabort = () => { open.result.close(); reject(transaction.error); };
    };
  });
}

const through = (data, stream) => new Response(new Blob([data]).stream().pipeThrough(stream));

// states: {machine name: ArrayBuffer}. Mostly zeros, so compression shrinks them a lot.
export async function saveMachines(lab, name, version, states) {
  const packed = {};
  for (const [machine, state] of Object.entries(states)) packed[machine] = await through(state, new CompressionStream("gzip")).blob();
  await store("readwrite", (s) => s.put({ version, time: Date.now(), states: packed }, progressKey(lab, name)));
}
// saved: {version, time, states: {machine name: gzip Blob}}, as findMachines returns it.
export const putMachines = (lab, name, saved) => store("readwrite", (s) => s.put(saved, progressKey(lab, name)));
export const findMachines = (lab, name) => store("readonly", (s) => s.get(progressKey(lab, name)));
export const clearMachines = (lab, name) => store("readwrite", (s) => s.delete(progressKey(lab, name)));
export async function unpackMachines(saved) {
  const out = {};
  for (const [machine, blob] of Object.entries(saved.states)) out[machine] = await through(blob, new DecompressionStream("gzip")).arrayBuffer();
  return out;
}

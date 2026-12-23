// What the browser remembers: the student's name, progress, and saved machines.
export const studentKey = (name) => name.trim().toLowerCase().replace(/\s+/g, " ");
const progressKey = (lab, name) => `cyberlab/progress/${lab}/${studentKey(name)}`;

export const getStudent = () => localStorage.getItem("cyberlab/student") ?? "";
export const setStudent = (name) => localStorage.setItem("cyberlab/student", name.trim());

export function loadProgress(lab, name) {
  try { return JSON.parse(localStorage.getItem(progressKey(lab, name))); } catch { return null; }
}
export const putProgress = (lab, name, progress) => localStorage.setItem(progressKey(lab, name), JSON.stringify(progress));
let tell = null;
// told(lab, name) is called after each save. The student's account uses it (sync.js).
export const whenSaved = (told) => { tell = told; };
export function saveProgress(lab, name, progress) {
  progress.changed = Date.now();
  putProgress(lab, name, progress);
  tell?.(lab, name);
}

// Runs of a lab that the student replaced with "Start over", so that a copy in the account does
// not bring them back.
const replacedKey = (lab, name) => `cyberlab/replaced/${lab}/${studentKey(name)}`;
export function replacedRuns(lab, name) {
  try { return JSON.parse(localStorage.getItem(replacedKey(lab, name))) ?? []; } catch { return []; }
}
export function clearProgress(lab, name) {
  const old = loadProgress(lab, name);
  if (old?.session) localStorage.setItem(replacedKey(lab, name), JSON.stringify([...replacedRuns(lab, name), old.session].slice(-20)));
  localStorage.removeItem(progressKey(lab, name));
}
export const newProgress = (lab, name) => ({ session: crypto.randomUUID(), started: Date.now(), replaced: replacedRuns(lab, name), tasks: [] });
// Tells apart the browsers in which a student's tasks were passed.
export function deviceId() {
  const key = "cyberlab/device";
  if (!localStorage.getItem(key)) localStorage.setItem(key, crypto.randomUUID().slice(0, 8));
  return localStorage.getItem(key);
}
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
// Removes all of a student's work from this browser.
export async function removeStudent(name) {
  const mine = new RegExp(`^cyberlab/(progress|replaced)/[\\w-]+/`);
  const isMine = (key) => mine.test(key) && key.replace(mine, "") === studentKey(name);
  for (const key of Object.keys(localStorage)) if (isMine(key)) localStorage.removeItem(key);
  for (const key of await store("readonly", (s) => s.getAllKeys())) if (isMine(key)) await store("readwrite", (s) => s.delete(key));
}
export async function unpackMachines(saved) {
  const out = {};
  for (const [machine, blob] of Object.entries(saved.states)) out[machine] = await through(blob, new DecompressionStream("gzip")).arrayBuffer();
  return out;
}

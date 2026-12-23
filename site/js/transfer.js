// Moving a student's work to another computer, as a file.
//   One lab (.cyberlab): the progress and the saved machines, so the lab continues where it stopped.
//   All labs (.json): the progress only, as a backup. It is small.
// A file is signed like a report (report.js): that catches edits, but it is not proof.
// Students who sign in have their progress in their account as well (sync.js), but not the machines.
import { sign } from "./report.js";
import * as store from "./store.js";

const MAGIC = "CYBERLAB-SAVE-1 ";
const sameStudent = (a, b) => store.studentKey(a) === store.studentKey(b);
const hex = (buffer) => Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, "0")).join("");
const digest = async (blob) => hex(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()));
const fileName = (text) => text.replace(/[^\p{L}\p{N} -]/gu, "");

export function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// --- one lab

// Resolves to {blob, name}, or null when the student has not started this lab.
export async function exportLab(lab, student) {
  const progress = store.loadProgress(lab, student);
  if (!progress) return null;
  const saved = await store.findMachines(lab, student).catch(() => null);
  const blobs = Object.entries(saved?.states ?? {});
  const machines = [];
  for (const [name, blob] of blobs) machines.push({ name, size: blob.size, sha256: await digest(blob) });
  const body = { lab, student: student.trim(), exported: Date.now(), saved: saved?.time ?? null, image: saved?.version ?? null, progress, machines };
  const header = new TextEncoder().encode(JSON.stringify({ body, signature: await sign({ save: body }) }));
  return {
    blob: new Blob([MAGIC, String(header.length).padStart(10, "0"), "\n", header, ...blobs.map(([, blob]) => blob)], { type: "application/octet-stream" }),
    name: `${lab} - ${fileName(student)}.cyberlab`,
  };
}

async function readLabFile(file) {
  const start = MAGIC.length + 11;
  const head = await file.slice(0, start).text();
  const length = Number(head.slice(MAGIC.length, -1));
  if (!head.startsWith(MAGIC) || !Number.isInteger(length) || length < 2 || start + length > file.size) throw new Error("This is not a saved CyberLab lab.");
  let parsed;
  try { parsed = JSON.parse(await file.slice(start, start + length).text()); } catch { throw new Error("This is not a saved CyberLab lab."); }
  const { body, signature } = parsed;
  if (!body?.lab || !body.progress || !Array.isArray(body.machines)) throw new Error("This is not a saved CyberLab lab.");
  const changed = new Error("This file was changed after it was made, so it cannot be used.");
  if (signature !== await sign({ save: body })) throw changed;
  const states = {};
  let at = start + length;
  for (const m of body.machines) {
    states[m.name] = file.slice(at, at + m.size);
    if (states[m.name].size !== m.size || await digest(states[m.name]) !== m.sha256) throw changed;
    at += m.size;
  }
  return { body, states };
}

// Puts the file's work into this browser. student may be empty: then the file's name is used.
// mayReplace({student, here, file}) is asked first when this browser already has work on the lab;
// here and file are {done: finished tasks, saved: when the machines were saved, or null}.
// Resolves to {student, machines: were saved machines in the file, saved: when}, or to null when
// the student chose to keep the work that is here.
export async function importLab(file, lab, student, mayReplace) {
  const { body, states } = await readLabFile(file);
  if (body.lab !== lab) throw new Error(`This file is from another lab (${body.lab}). Open that lab and import it there.`);
  if (student.trim() && !sameStudent(student, body.student)) throw new Error(`This file belongs to ${body.student}. A lab can only be continued under the same name.`);
  const here = { done: passed(store.loadProgress(lab, body.student)), saved: (await store.findMachines(lab, body.student).catch(() => null))?.time ?? null };
  if ((here.done || here.saved) && !await mayReplace({ student: body.student, here, file: { done: passed(body.progress), saved: body.saved } })) return null;
  // The file takes the place of the work here, in the student's account too.
  const old = store.loadProgress(lab, body.student);
  const replaced = [...(body.progress.replaced ?? []), ...(old && old.session !== body.progress.session ? [old.session] : [])];
  store.saveProgress(lab, body.student, { ...body.progress, replaced, imported: Date.now() });
  if (body.machines.length) {
    // Copied, so that the stored machines do not depend on the chosen file staying where it is.
    for (const name of Object.keys(states)) states[name] = new Blob([await states[name].arrayBuffer()]);
    await store.putMachines(lab, body.student, { version: body.image, time: body.saved ?? body.exported, states });
  } else await store.clearMachines(lab, body.student);
  return { student: body.student, machines: body.machines.length > 0, saved: body.saved ?? body.exported };
}

// --- all labs, progress only

const passed = (progress) => progress?.tasks?.filter((t) => t.passed).length ?? 0;

export async function exportProgress(student) {
  const labs = store.allProgress(student);
  if (!Object.keys(labs).length) return null;
  const body = { student: student.trim(), exported: Date.now(), labs };
  const text = JSON.stringify({ body, signature: await sign({ backup: body }) });
  return { blob: new Blob([text], { type: "application/json" }), name: `CyberLab progress - ${fileName(student)}.json` };
}

// For each lab the copy with more tasks done wins; the browser's copy wins a tie.
// Resolves to {student, labs: how many labs were taken from the file}.
export async function importProgress(file, student) {
  let parsed;
  try { parsed = JSON.parse(await file.text()); } catch { parsed = null; }
  const { body, signature } = parsed ?? {};
  if (!body?.student || typeof body.labs !== "object") throw new Error("This is not a CyberLab progress backup.");
  if (signature !== await sign({ backup: body })) throw new Error("This file was changed after it was made, so it cannot be used.");
  if (student.trim() && !sameStudent(student, body.student)) throw new Error(`This backup belongs to ${body.student}.`);
  let labs = 0;
  for (const [lab, progress] of Object.entries(body.labs)) {
    if (!/^[\w-]+$/.test(lab) || !Array.isArray(progress?.tasks)) continue;
    if (passed(progress) <= passed(store.loadProgress(lab, body.student))) continue;
    store.saveProgress(lab, body.student, { ...progress, imported: Date.now() });
    // Machines saved here belong to the older progress.
    await store.clearMachines(lab, body.student).catch(() => {});
    labs++;
  }
  return { student: body.student, labs };
}

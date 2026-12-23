// Keeps finished tasks and answers in the student's account (Firestore) as well as in the browser.
// The browser's copy is the one the lab works with, so a lab goes on without a connection. The
// machines are not stored: one save is 5 to 30 MB. See docs/accounts.md.
import * as store from "./store.js";

const ACCOUNT = "cyberlab/account";
// {uid, name} of the signed-in student, known at once and without loading Firebase; or null.
export function getAccount() {
  try { return JSON.parse(localStorage.getItem(ACCOUNT)); } catch { return null; }
}
export function setAccount(account) {
  localStorage.setItem(ACCOUNT, JSON.stringify(account));
  store.setStudent(account.name);
}
export function forgetAccount() {
  localStorage.removeItem(ACCOUNT);
  store.setStudent("");
}

const passed = (progress) => progress?.tasks?.filter((t) => t.passed).length ?? 0;
const filled = (answers) => answers?.some((a) => a?.length);

// Joins two copies of one lab's progress. A finished task is never lost, unless the student chose
// "Start over": the new run lists the runs it replaced. For the rest the newest copy counts.
export function merge(a, b) {
  if (!a || !b) return a ?? b ?? null;
  if (a.session !== b.session) {
    if (a.replaced?.includes(b.session)) return a;
    if (b.replaced?.includes(a.session)) return b;
  }
  const [base, other] = (a.changed ?? 0) >= (b.changed ?? 0) ? [a, b] : [b, a];
  if (!base.tasks?.length) return { ...base, tasks: other.tasks ?? [] };
  const sameLength = base.tasks.length === other.tasks?.length;
  const tasks = base.tasks.map((task, i) => {
    // By title; by place when only a title was changed
    const twin = other.tasks?.find((t) => t.title === task.title) ?? (sameLength && !base.tasks.some((t) => t.title === other.tasks[i].title) ? other.tasks[i] : null);
    if (!twin) return task;
    const joined = { ...task, attempts: Math.max(task.attempts ?? 0, twin.attempts ?? 0), hint: !!(task.hint || twin.hint) };
    if (!task.passed && twin.passed) Object.assign(joined, { passed: twin.passed, device: twin.device });
    if (!filled(task.answers) && filled(twin.answers)) joined.answers = twin.answers;
    return joined;
  });
  const replaced = [...new Set([...(base.replaced ?? []), ...(other.replaced ?? [])])].slice(-20);
  return { ...base, tasks, ...(replaced.length && { replaced }) };
}

const sorted = (_, value) => (value && typeof value === "object" && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort(([x], [y]) => (x < y ? -1 : 1))) : value);
export const same = (a, b) => JSON.stringify(a, sorted) === JSON.stringify(b, sorted);

function read(snapshot) {
  try {
    const progress = JSON.parse(snapshot.data().progress);
    return Array.isArray(progress?.tasks) ? progress : null;
  } catch { return null; }
}

// Brings the account and this browser up to date with each other: one lab, or all of them.
// Resolves to {changed: something new came to this browser, signedOut}.
export async function sync(lab) {
  const account = getAccount();
  if (!account) return { changed: false, signedOut: true };
  const [{ collection, doc, getDoc, getDocs }, { currentUser, db }] = await Promise.all([import("../vendor/firebase.mjs"), import("./firebase.js")]);
  const user = await currentUser();
  if (user?.uid !== account.uid) { // signed out elsewhere, or the account was deleted
    forgetAccount();
    return { changed: true, signedOut: true };
  }
  const found = lab ? [await getDoc(doc(db, "users", user.uid, "labs", lab))] : (await getDocs(collection(db, "users", user.uid, "labs"))).docs;
  const there = Object.fromEntries(found.filter((d) => d.exists()).map((d) => [d.id, read(d)]));
  const here = lab ? { [lab]: store.loadProgress(lab, account.name) } : store.allProgress(account.name);
  let changed = false;
  await Promise.all([...new Set([...Object.keys(here), ...Object.keys(there)])].map(async (id) => {
    const mine = here[id] ?? null, theirs = there[id] ?? null;
    // The student chose "Start over" here and has not begun again yet.
    if (!mine && store.replacedRuns(id, account.name).includes(theirs?.session)) return;
    const joined = merge(mine, theirs);
    if (!joined) return;
    if (!same(joined, mine)) { store.putProgress(id, account.name, joined); changed = true; }
    if (!same(joined, theirs)) await push(id, account);
  }));
  return { changed, signedOut: false };
}

// Writes this browser's copy of one lab to the account, joined with what is there by now.
async function push(lab, account) {
  const [{ doc, runTransaction, serverTimestamp }, { currentUser, db }] = await Promise.all([import("../vendor/firebase.mjs"), import("./firebase.js")]);
  if ((await currentUser())?.uid !== account.uid) throw new Error("You are signed out.");
  const place = doc(db, "users", account.uid, "labs", lab);
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(place);
    const theirs = snapshot.exists() ? read(snapshot) : null;
    const joined = merge(store.loadProgress(lab, account.name), theirs);
    if (joined && !same(joined, theirs)) transaction.set(place, { progress: JSON.stringify(joined), done: passed(joined), updated: serverTimestamp() });
  });
}

// While a lab is open: sends each change to the account, but at most once in 10 seconds.
// onTrouble() is called when that starts to fail, onBack() when it works again.
export function follow(lab, { onTrouble, onBack }) {
  const account = getAccount();
  if (!account) return;
  let timer = null, busy = false, waiting = false, failed = false;
  const send = async () => {
    clearTimeout(timer);
    timer = null;
    if (busy) { waiting = true; return; }
    busy = true;
    try {
      await push(lab, account);
      if (failed) { failed = false; onBack(); }
    } catch (error) {
      console.error(error);
      if (!failed) { failed = true; onTrouble(); }
      waiting = true;
    }
    busy = false;
    if (waiting) { waiting = false; later(failed ? 60000 : 10000); }
  };
  const later = (delay = 10000) => { timer ??= setTimeout(send, delay); };
  store.whenSaved((id, name) => { if (id === lab && store.studentKey(name) === store.studentKey(account.name)) later(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden && timer) send(); });
  later(0);
}

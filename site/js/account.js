// The account page: sign in with Google, choose the name for the labs, sign out, delete the account.
import {
  browserPopupRedirectResolver, collection, deleteDoc, deleteUser, doc, getDoc, getDocs, GoogleAuthProvider,
  reauthenticateWithPopup, serverTimestamp, setDoc, signInWithPopup, signOut,
} from "../vendor/firebase.mjs";
import { h } from "./dom.js";
import { auth, currentUser, db, explain } from "./firebase.js";
import * as store from "./store.js";
import { forgetAccount, getAccount, setAccount, sync } from "./sync.js";

const main = document.getElementById("account");
// The page the student came from: only a course or lab of this site
const from = new URLSearchParams(location.search).get("back") ?? "";
const back = /^\?(course|lab)=[\w-]+(&lab=[\w-]+)?$/.test(from) ? from : "";
const message = h("p.message", { role: "status" });
const say = (text) => { message.textContent = text; };
const show = (title, ...children) => main.replaceChildren(
  h("a", { href: `./${back}` }, back.includes("lab=") ? "← Back to the lab" : back ? "← Back to the course" : "← All courses"),
  h("h1", {}, title), ...children.flat().filter(Boolean), message);

const provider = () => {
  const google = new GoogleAuthProvider();
  google.setCustomParameters({ prompt: "select_account" }); // on a shared computer, never just take the last one
  return google;
};
// Runs what a button does, with the buttons off, and says what went wrong.
async function act(work) {
  const buttons = [...main.querySelectorAll("button")];
  for (const b of buttons) b.disabled = true;
  try { await work(); } catch (error) {
    console.error(error);
    say(explain(error));
  }
  for (const b of buttons) b.disabled = false;
}

// Google's own logo and button colours, as its branding rules for sign-in buttons ask. Do not restyle.
function googleLogo() {
  const box = h("span.googlelogo", { "aria-hidden": "true" });
  box.innerHTML = '<svg viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
  return box;
}

const stored = () => h("p.muted", {}, "Your account keeps the name you choose here, which tasks you finished, and your written answers, so that you can go on at another computer. It does not keep the lab machines: to move those, use Export inside a lab. Other students cannot see any of it; Brendan Shea, who runs this site, can. Google also gives this site your name and email address. You can delete the account at any time. ", h("a", { href: "privacy.html" }, "Privacy"));

function showSignedOut() {
  show("Sign in",
    h("p", {}, "Sign in with Google to keep your progress in all labs, on every computer you use. You can also do every lab without an account: then your progress stays in this browser."),
    h("p", {}, h("button.google", { type: "button", onclick: () => act(async () => {
      say("Choose your account in the Google window.");
      const { user } = await signInWithPopup(auth, provider(), browserPopupRedirectResolver);
      say("");
      await arrive(user);
    }) }, googleLogo(), "Sign in with Google")),
    stored());
}

// Signed in: go on with the account's name, or ask for one the first time.
async function arrive(user) {
  const profile = await getDoc(doc(db, "users", user.uid));
  if (!profile.exists()) return showName(user);
  setAccount({ uid: user.uid, name: profile.data().name });
  await showAccount(user);
}

function showName(user) {
  const here = store.getStudent();
  const work = here && Object.keys(store.allProgress(here)).length;
  const name = h("input", { id: "name", required: true, maxLength: 80, autocomplete: "name", value: (user.displayName ?? "").slice(0, 80) });
  show("Choose your name", h("form", {
    onsubmit: (event) => {
      event.preventDefault();
      const chosen = name.value.trim();
      if (!chosen) return;
      act(async () => {
        await setDoc(doc(db, "users", user.uid), { name: chosen, updated: serverTimestamp() });
        setAccount({ uid: user.uid, name: chosen });
        await showAccount(user);
      });
    },
  },
    h("label", { htmlFor: "name" }, "Your name"), name,
    h("p.muted", {}, "It goes on your lab reports, and some values in the labs depend on it. You cannot change it later."),
    work ? h("p", {}, `This browser has work by “${here}”. If that is you, use the same name to keep it. `, h("button", { type: "button", onclick: () => { name.value = here; name.focus(); } }, `Use “${here}”`)) : null,
    h("p", {}, h("button.primary.big", { type: "submit" }, "Use this name"))));
}

async function showAccount(user) {
  const { name } = getAccount();
  const state = h("p", { role: "status" }, "Bringing your progress up to date…");
  const clear = h("input", { type: "checkbox" }), clearToo = h("input", { type: "checkbox" });
  const leave = async () => {
    if (clear.checked) await store.removeStudent(name);
    forgetAccount();
    await signOut(auth);
    showSignedOut();
    say("You are signed out.");
  };
  show(`Signed in as ${name}`, h("p.muted", {}, user.email ?? ""), state,
    h("p", {}, h("a.go", { href: `./${back}` }, back.includes("lab=") ? "Go to the lab →" : "Go to the labs →")),
    h("section", {}, h("h2", {}, "Sign out"),
      h("label.option", {}, clear, " Also remove my work from this browser. Choose this on a shared computer. It erases saved machines too; finished tasks stay in your account."),
      h("p", {}, h("button", { type: "button", onclick: () => act(async () => {
        // Work done without a connection may not be in the account yet.
        try { await sync(); } catch (error) {
          console.error(error);
          if (!confirm(`Your newest work could not be saved to your account. ${explain(error)}\n\nSign out anyway?`)) return;
        }
        await leave();
      }) }, "Sign out"))),
    h("section", { id: "delete" }, h("h2", {}, "Delete the account"),
      h("p.muted", {}, "This erases your name, finished tasks, answers and sign-in from this site. Your Google account is not touched, and you can still do every lab without signing in."),
      h("label.option", {}, clearToo, " Also remove my work from this browser, with the saved machines."),
      h("p", {}, h("button", { type: "button", onclick: () => {
        if (!confirm("Delete your CyberLab account and everything stored in it? This cannot be undone.")) return;
        act(async () => {
          // Google must confirm who this is before an account can be deleted.
          // It accepts a sign-in of the last 5 minutes.
          if (Date.now() - Date.parse(user.metadata.lastSignInTime) > 4 * 60000) {
            say("Choose your account once more in the Google window, to confirm.");
            await reauthenticateWithPopup(user, provider(), browserPopupRedirectResolver);
          }
          say("Deleting…");
          for (const lab of (await getDocs(collection(db, "users", user.uid, "labs"))).docs) await deleteDoc(lab.ref);
          await deleteDoc(doc(db, "users", user.uid));
          await deleteUser(user);
          if (clearToo.checked) await store.removeStudent(name);
          forgetAccount();
          showSignedOut();
          say("Your account was deleted.");
        });
      } }, "Delete my account"))),
    stored());
  if (location.hash === "#delete") document.getElementById("delete").scrollIntoView();
  try {
    const { signedOut } = await sync();
    if (signedOut) return showSignedOut();
    const labs = Object.values(store.allProgress(name));
    const done = labs.reduce((sum, p) => sum + p.tasks.filter((t) => t.passed).length, 0);
    state.textContent = labs.length ? `Your progress is up to date: ${done} task${done === 1 ? "" : "s"} done in ${labs.length} lab${labs.length === 1 ? "" : "s"}.` : "You have not started a lab yet.";
  } catch (error) {
    console.error(error);
    state.textContent = `Your progress could not be brought up to date. ${explain(error)}`;
  }
}

try {
  const user = await currentUser();
  if (user) await arrive(user);
  else {
    if (getAccount()) forgetAccount();
    showSignedOut();
  }
} catch (error) {
  console.error(error);
  showSignedOut();
  say(explain(error));
}

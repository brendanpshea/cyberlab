// The file editor: open, change and save a text file on one machine without a terminal editor.
import { h } from "./dom.js";
import * as files from "./files.js";

export function createEditor(session, machine) {
  const agent = () => session.machines.get(machine).agent;
  let file = null;      // {path, version} of the file in the text box; version is null for a new file
  let saved = "";       // the text as it is on the machine
  let busy = false;
  let leaving = false;  // Esc was pressed, so the next Tab moves on instead of indenting

  const path = h("input", { type: "text", spellcheck: false, autocomplete: "off", placeholder: "/etc/hosts", "aria-label": `File or folder on ${machine}` });
  const sudo = h("input", { type: "checkbox" });
  const openButton = h("button", { type: "submit" }, "Open");
  const saveButton = h("button.primary", { type: "button", disabled: true, onclick: () => save() }, "Save");
  // Back to the folder the open file is in, to choose another file.
  const closeButton = h("button", { type: "button", hidden: true, title: "Close this file and show its folder",
    onclick: () => open(file.path.replace(/\/[^/]*$/, "") || "/") }, "Show folder");
  const status = h("span.note", { role: "status" });
  const text = h("textarea", { spellcheck: false, wrap: "soft", hidden: true, "aria-label": "File contents" });
  const list = h("ul.entries", { hidden: true });
  const where = h("span.where");

  const dirty = () => file !== null && text.value !== saved;
  const say = (message, bad) => { status.textContent = message; status.classList.toggle("bad", !!bad); };
  const mark = () => { closeButton.hidden = !file; saveButton.disabled = !file || busy; saveButton.textContent = dirty() ? "Save •" : "Save"; };
  const position = () => {
    const before = text.value.slice(0, text.selectionStart).split("\n");
    where.textContent = file ? `Line ${before.length}, column ${before.at(-1).length + 1}` : "";
  };

  async function open(target) {
    if (busy) return;
    if (dirty() && !confirm("Open something else? The changes you have not saved will be lost.")) return;
    if (session.machines.get(machine).status !== "ready") return say("This machine is not ready yet.", true);
    busy = true; mark(); say("Opening…");
    const result = await files.open(agent(), target || "~", sudo.checked);
    busy = false;
    if (result.kind === "error") { mark(); return say(result.message, true); }
    path.value = result.path;
    file = null; saved = "";
    text.hidden = result.kind === "folder";
    list.hidden = !text.hidden;
    if (result.kind === "folder") {
      const base = result.path === "/" ? "" : result.path;
      const entry = (label, to) => h("li", {}, h("button", { type: "button", className: label.endsWith("/") ? "folder" : "", onclick: () => open(to) }, label));
      list.replaceChildren(...(base ? [entry("../", base.replace(/\/[^/]*$/, "") || "/")] : []), ...result.entries.map((name) => entry(name, `${base}/${name.replace(/\/$/, "")}`)));
      say(result.entries.length ? "Choose a file, or type a path." : "This folder is empty. Type a file name after the path to make a new file.");
      list.querySelector("button")?.focus();
    } else {
      file = { path: result.path, version: result.kind === "file" ? result.version : null };
      text.value = saved = result.kind === "file" ? result.text : "";
      text.readOnly = false;
      say(result.kind === "new" ? "This file does not exist yet. Save to create it."
        : result.writable ? `Opened. Owner ${result.owner}, mode ${result.mode}.`
        : `Opened. Owner ${result.owner}, mode ${result.mode}: student cannot change it without sudo.`);
      text.focus(); text.setSelectionRange(0, 0); text.scrollTop = 0;
    }
    mark(); position();
  }

  async function save(version = file?.version) {
    if (!file || busy) return;
    busy = true; mark(); say("Saving…");
    const content = text.value;
    const result = await files.save(agent(), file.path, content, version, sudo.checked);
    busy = false;
    if (result.kind === "saved") {
      file.version = result.version;
      saved = content;
      say(`Saved at ${new Date().toLocaleTimeString([], { timeStyle: "short" })}.`);
    } else if (result.kind === "changed") {
      mark();
      if (confirm("This file was changed on the machine after you opened it. Save your version over it?")) return save("any");
      say("Not saved. Open the file again to see what is on the machine.", true);
    } else say(result.message, true);
    mark();
  }

  text.addEventListener("input", mark);
  for (const type of ["keyup", "click", "input"]) text.addEventListener(type, position);
  text.addEventListener("keydown", (event) => {
    if (event.key === "Escape") { leaving = true; say("Tab now moves to the next control."); return; }
    if (event.key === "Tab" && !leaving && !event.ctrlKey && !event.altKey && !event.metaKey) {
      event.preventDefault();
      text.setRangeText("\t", text.selectionStart, text.selectionEnd, "end");
      text.dispatchEvent(new Event("input"));
    }
    if (event.key !== "Shift") leaving = false;
  });
  const element = h("form.editor", {
    onsubmit: (event) => { event.preventDefault(); open(path.value); },
    onkeydown: (event) => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") { event.preventDefault(); save(); } },
  },
    h("div.editbar", {}, h("span.on", {}, machine), path, openButton,
      h("label.sudo", { title: "Open and save as the administrator, using student's sudo" }, sudo, " Use sudo"), saveButton, closeButton),
    list, text,
    h("div.editfoot", {}, status, h("span.space"), where, h("span.keys", {}, "Ctrl+S saves · Tab indents · Esc, then Tab, moves on")));

  let started = false;
  return {
    element, dirty,
    // Call when the editor becomes visible.
    show() { if (!started) { started = true; open("~"); } else (text.hidden ? path : text).focus(); },
  };
}

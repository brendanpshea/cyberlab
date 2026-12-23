import { h, markdown } from "./dom.js";
import { isMultiple, matchProgress, prepareLab } from "./lab.js";
import { Session } from "./session.js";
import { browserVm, loadImage, TOO_OLD } from "./browser-vm.js";
import { createTerminal, PORTS } from "./terminals.js";
import { createPacketViewer } from "./packet-viewer.js";
import { createEditor } from "./editor.js";
import { createBrowser } from "./browser.js";
import { createPanel } from "./panel.js";
import { commandBoxes } from "./commands.js";
import { historyScript, makeReport, parseHistory } from "./report.js";
import * as store from "./store.js";
import * as transfer from "./transfer.js";

const clock = (time) => new Date(time).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

// Labs opened from a course page lead back to it.
function backLink() {
  const course = new URLSearchParams(location.search).get("course");
  return /^[\w-]+$/.test(course ?? "") ? h("a", { href: `?course=${course}` }, "← Back to the course") : h("a", { href: "./" }, "← All courses");
}

export async function showLab(app, id, data) {
  document.title = `${data.title} · CyberLab`;
  // A download now means less waiting later. Errors show up when the lab starts.
  const progressText = h("span");
  loadImage(data.image, (loaded, total) => {
    progressText.textContent = total ? `${Math.round((100 * loaded) / total)}%` : `${(loaded / 1e6).toFixed(0)} MB`;
  }).catch(() => {});

  const preview = prepareLab(data, id, store.getStudent());
  const name = h("input", { id: "student", value: store.getStudent(), required: true, autocomplete: "name", maxLength: 80 });
  const choices = h("div.choices");
  const reader = h("input", { type: "checkbox", checked: localStorage.getItem("cyberlab/screen-reader") === "1",
    onchange: () => localStorage.setItem("cyberlab/screen-reader", reader.checked ? "1" : "0") });
  const message = h("p.message", { role: "status" });

  // If this browser knows the student's name, and there are no saved machines to continue, new
  // machines are set up while the form is still open. runLab takes them over, or they are thrown away.
  let early = null; // {student, lab, session, use(), born, timer}
  const EARLY_LIFE = 10 * 60 * 1000; // waiting machines still cost memory
  function dropEarly() {
    early?.session.destroy();
    clearTimeout(early?.timer);
    early = null;
  }
  async function startEarly(student, stillWanted) {
    const image = await loadImage(data.image).catch(() => null);
    if (!image || early || !stillWanted()) return;
    const lab = prepareLab(data, id, student);
    const session = new Session(lab, (machine, emit) => browserVm(image, undefined, emit));
    let use;
    const wanted = new Promise((resolve) => { use = resolve; });
    early = { student, lab, session, use, born: Date.now(), timer: setTimeout(dropEarly, EARLY_LIFE) };
    session.start({ wanted });
  }
  // The early machines, if they are this student's and nothing went wrong with them.
  function takeEarly(student) {
    if (early && (early.student !== student || early.session.problems.length || Date.now() - early.born > EARLY_LIFE)) dropEarly();
    const taken = early;
    clearTimeout(taken?.timer);
    early = null;
    return taken;
  }

  // stale: the saved machines are from an older image, so only the progress can be kept.
  let stale = false;
  let refreshes = 0, submitted = false;
  const refresh = async () => {
    const mine = ++refreshes;
    const saved = !stale && name.value.trim() && await store.findMachines(id, name.value).catch(() => null);
    const done = name.value.trim() ? store.loadProgress(id, name.value)?.tasks.filter((t) => t.passed).length ?? 0 : 0;
    if (mine !== refreshes) return; // the name changed meanwhile
    const startOver = h("button", { type: "submit", value: "new", className: saved || done ? "" : "primary", disabled: !!TOO_OLD }, saved || done ? "Start over" : "Start lab");
    choices.replaceChildren(...(saved
      ? [h("button.primary", { type: "submit", value: "resume", disabled: !!TOO_OLD }, "Continue saved lab"), startOver, h("span.muted", {}, `Saved ${clock(saved.time)}`)]
      : done
        ? [h("button.primary", { type: "submit", value: "keep", disabled: !!TOO_OLD }, "Keep my progress, start new machines"), startOver,
          h("span.muted", {}, `${done} task${done === 1 ? "" : "s"} done. The machines start fresh, so work inside them is gone.`)]
        : [startOver]));
    const student = name.value.trim();
    if (early && (saved || early.student !== student)) dropEarly();
    if (student && !saved && student === store.getStudent()) startEarly(student, () => mine === refreshes && !submitted);
  };
  name.oninput = () => { stale = false; refresh(); };

  // Work exported on another computer (transfer.js).
  const file = h("input", { type: "file", accept: ".cyberlab", hidden: true,
    onchange: async () => {
      const chosen = file.files[0];
      file.value = "";
      if (!chosen) return;
      message.textContent = "Reading the file…";
      try {
        const got = await transfer.importLab(chosen, id, name.value, ({ student, here, file: other }) => {
          const work = (w) => `${w.done} task${w.done === 1 ? "" : "s"} done, ${w.saved ? `machines saved ${clock(w.saved)}` : "no saved machines"}`;
          return confirm(`This browser already has work by ${student} on this lab.\n\nHere: ${work(here)}.\nIn the file: ${work(other)}.\n\nReplace the work here with the file?`);
        });
        if (!got) { message.textContent = "Nothing was imported. The work in this browser is unchanged."; return; }
        name.value = got.student;
        stale = false;
        await refresh();
        message.textContent = got.machines
          ? `Imported the lab saved ${clock(got.saved)}. Choose “Continue saved lab”.`
          : "Imported your progress. This file has no saved machines.";
      } catch (error) {
        console.error(error);
        message.textContent = error.message;
      }
    } });

  const form = h("form", {
    onsubmit: async (event) => {
      event.preventDefault();
      const resume = event.submitter?.value === "resume", keep = event.submitter?.value === "keep";
      if (TOO_OLD) return;
      if (!resume && !keep) {
        // Looked up again here: the buttons may still be those for a name typed a moment ago.
        const old = store.loadProgress(id, name.value);
        const begun = old?.tasks?.some((t) => t.passed || t.answers?.some((a) => a?.length)) || await store.findMachines(id, name.value).catch(() => null);
        if (begun && !confirm(`Start over? This erases the saved machines and the progress of ${name.value.trim()} in this lab.`)) return refresh();
      }
      store.setStudent(name.value);
      submitted = true;
      for (const b of choices.querySelectorAll("button")) b.disabled = true;
      try {
        message.replaceChildren("Downloading the machine image… ", progressText);
        const image = await loadImage(data.image);
        let saved = null;
        if (resume) {
          message.textContent = "Opening your saved machines…";
          saved = await store.findMachines(id, name.value);
          if (!saved) { await refresh(); throw new Error("There is no saved lab under this name."); }
          if (saved.version !== image.version) {
            stale = true;
            await refresh();
            throw new Error("The saved machines cannot be opened here: this lab's machines were updated since, or the lab was saved in a different kind of browser. You can keep your finished tasks and start new machines.");
          }
          saved = await store.unpackMachines(saved);
        } else if (keep) {
          await store.clearMachines(id, name.value);
        } else {
          await store.clearMachines(id, name.value);
          store.clearProgress(id, name.value);
        }
        if (resume) dropEarly();
        const ready = takeEarly(name.value.trim());
        runLab(app, ready?.lab ?? prepareLab(data, id, name.value), name.value.trim(), image, saved, ready);
      } catch (error) {
        console.error(error);
        submitted = false;
        message.textContent = error.message;
        for (const b of choices.querySelectorAll("button")) b.disabled = false;
        if (stale) message.textContent = error.message; // refresh made new buttons
      }
    },
  },
    h("label", { htmlFor: "student" }, "Your name"), name,
    h("p.muted", {}, "It goes on your lab report, and some values in the lab depend on it. Use the same name each time."),
    h("label.option", {}, reader, " I use a screen reader: make the terminals read out what they print"),
    TOO_OLD && h("p.oldbrowser", { role: "alert" }, TOO_OLD),
    choices, message,
    h("p.muted.move", {}, "Started this lab on another computer? ",
      h("button.link", { type: "button", onclick: () => file.click() }, "Import the file you exported there"), ".", file));

  app.replaceChildren(h("main.home.start", {},
    backLink(),
    h("h1", {}, preview.title), markdown(preview.summary),
    h("p.facts", {}, `${preview.level ?? ""} · ${preview.minutes ?? "?"} min · ${preview.tasks.length} tasks · ${preview.machines.length} machine${preview.machines.length === 1 ? "" : "s"}`),
    form));
  await refresh();
}

// early: machines that showLab has already started for this student
function runLab(app, lab, student, image, saved, early) {
  const progress = matchProgress(lab, store.loadProgress(lab.id, student) ?? { session: crypto.randomUUID(), started: Date.now(), tasks: [] });
  store.saveProgress(lab.id, student, progress);
  const session = early?.session ?? new Session(lab, (machine, emit) => browserVm(image, saved?.[machine.name], emit));
  window.cyberlab = session; // handy in the browser console

  const status = h("span.muted", { role: "status" });
  let statusTimer;
  const say = (text, lasting) => {
    clearTimeout(statusTimer);
    status.textContent = text;
    if (!lasting) statusTimer = setTimeout(() => { status.textContent = ""; }, 6000);
  };

  // --- machines
  const panes = h("div.panes");
  const tabs = h("div.tabs", { role: "tablist", "aria-label": "Machines" });
  const layouts = h("div.layouts", { role: "group", "aria-label": "Terminals shown" });
  const views = new Map();
  let current;

  for (const machine of session.machines.values()) {
    if (!machine.terminal) continue; // a device: students see it in the panel only
    const terminals = PORTS.map((port) => createTerminal(session, machine.name, port));
    const cover = h("div.cover", { role: "status" }, "Starting…");
    const pane = h("div.pane", { hidden: true }, h("div.pair", {}, terminals.map((t) => t.element)), cover);
    const tab = h("button.tab", { role: "tab", onclick: () => show(machine.name) }, h("span.dot"), machine.label);
    views.set(machine.name, { terminals, pane, tab, cover, layout: "1" });
    tab.onkeydown = (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      const all = [...tabs.children], next = all[(all.indexOf(tab) + (event.key === "ArrowLeft" ? -1 : 1) + all.length) % all.length];
      show([...views.keys()][all.indexOf(next)], false);
      next.focus();
    };
    tabs.append(tab);
    panes.append(pane);
  }
  const layoutButtons = [["1", "Terminal 1"], ["2", "Terminal 2"], ["both", "Both"]].map(([value, label]) =>
    h("button", { value, onclick: () => { views.get(current).layout = value; show(current); } }, label));
  layouts.append(...layoutButtons);

  // focus: put the cursor in the machine's terminal
  function show(name, focus = true) {
    current = name;
    for (const [other, v] of views) {
      v.pane.hidden = other !== name;
      v.tab.setAttribute("aria-selected", other === name);
    }
    const view = views.get(name);
    if (!editorElement.hidden) showEditor();
    if (!browserElement.hidden) showBrowser();
    for (const b of layoutButtons) b.setAttribute("aria-pressed", b.value === view.layout);
    view.terminals.forEach((t, i) => { t.element.hidden = view.layout !== "both" && view.layout !== String(i + 1); });
    requestAnimationFrame(() => {
      const visible = view.terminals.filter((t) => !t.element.hidden);
      visible.forEach((t) => t.fit());
      if (focus) visible[0].focus();
    });
  }

  session.addEventListener("terminal", ({ detail }) => views.get(detail.machine)?.terminals[PORTS.indexOf(detail.port)].write(detail.data));
  const showStatus = (detail) => {
    const view = views.get(detail.machine);
    if (!view) return showReady();
    view.tab.dataset.status = detail.status;
    showReady();
    view.cover.textContent = { configuring: "Setting up the lab…", restarting: "Restarting…", off: "This machine is turned off. Choose Restart machine to turn it on.", failed: "This machine stopped working. Choose Start over to try again." }[detail.status] ?? "Starting…";
    view.cover.hidden = detail.status === "ready";
    if (detail.status !== "ready") return;
    if (saved && !view.resumed) view.terminals.forEach((t) => t.write("\x1b[2mYour saved machine is running again. Press Enter.\x1b[0m\r\n"));
    view.resumed = true;
    // Do not take the cursor away from someone who is reading or typing an answer.
    if (detail.machine === current) show(current, [document.body, null].includes(document.activeElement));
  };
  session.addEventListener("status", ({ detail }) => showStatus(detail));
  const showProblem = (detail) => {
    console.error(detail);
    problems.hidden = false;
    problems.append(h("p", {}, `${detail.machine}: ${detail.message}`));
  };
  session.addEventListener("problem", ({ detail }) => showProblem(detail));

  session.addEventListener("download-failed", () => say("Part of a machine could not be downloaded, so it may be stuck. Trying again… Check your internet connection."));

  // --- file editor: one for each machine, made when first used
  const editorElement = h("div.editing", { hidden: true });
  function showEditor() {
    const view = views.get(current);
    view.editor ??= createEditor(session, current);
    editorElement.replaceChildren(view.editor.element);
    view.editor.show();
  }
  const editorButton = h("button", {
    onclick: () => {
      editorElement.hidden = !editorElement.hidden;
      editorButton.setAttribute("aria-pressed", !editorElement.hidden);
      if (editorElement.hidden) show(current); else showEditor();
    },
  }, "File editor");
  editorButton.setAttribute("aria-pressed", false);

  // --- web browser: labs with "browser: true" get a window that shows pages as a user of the
  // current machine would see them. One for each machine, made when first used.
  const browserElement = h("div.browsing", { hidden: true });
  function showBrowser() {
    const view = views.get(current);
    view.browser ??= createBrowser(session, current);
    browserElement.replaceChildren(view.browser.element);
    view.browser.show();
  }
  const browserButton = lab.browser && h("button", {
    onclick: () => {
      browserElement.hidden = !browserElement.hidden;
      browserButton.setAttribute("aria-pressed", !browserElement.hidden);
      if (browserElement.hidden) show(current); else showBrowser();
    },
  }, "Web browser");
  if (browserButton) browserButton.setAttribute("aria-pressed", false);

  // --- devices: labs with a "panel" show the screens of their devices
  const panel = lab.panel && createPanel(session, lab.panel);
  const panelButton = panel && h("button", {
    onclick: () => {
      panel.element.hidden = !panel.element.hidden;
      panelButton.setAttribute("aria-pressed", !panel.element.hidden);
      show(current);
    },
  }, "Devices");
  if (panelButton) panelButton.setAttribute("aria-pressed", true);

  // --- network traffic
  const trafficElement = h("div.traffic", { hidden: true });
  const viewerElement = h("div");
  trafficElement.append(viewerElement);
  const viewer = createPacketViewer(viewerElement);
  viewer.setNetworks(lab.networks);
  viewer.hide();
  session.switch.tap((event) => viewer.add(event));
  const trafficButton = h("button", {
    onclick: () => {
      trafficElement.hidden = !trafficElement.hidden;
      trafficButton.setAttribute("aria-pressed", !trafficElement.hidden);
      trafficElement.hidden ? viewer.hide() : viewer.show();
    },
  }, "Network traffic");
  trafficButton.setAttribute("aria-pressed", false);

  // --- cables: labs with "cables: true" let the student unplug a machine's network card
  progress.links ??= {};
  const cablesElement = h("div.cables", { hidden: true, role: "group", "aria-label": "Cables" });
  const cablesButton = lab.cables && h("button", {
    onclick: () => {
      cablesElement.hidden = !cablesElement.hidden;
      cablesButton.setAttribute("aria-pressed", !cablesElement.hidden);
    },
  }, "Cables");
  if (lab.cables) {
    cablesButton.setAttribute("aria-pressed", false);
    cablesElement.append(h("span.muted", {}, "Untick a card to unplug its cable. The machine is not told; traffic just stops."),
      ...lab.machines.flatMap((m) => m.nics.map((n) => {
        const box = h("input", {
          type: "checkbox", id: `cable-${m.name}-${n.name}`, checked: progress.links[`${m.name} ${n.name}`] !== false,
          onchange: () => {
            session.setLink(m.name, n.name, box.checked);
            progress.links = { ...session.links };
            store.saveProgress(lab.id, student, progress);
            say(`${m.label} ${n.name} ${box.checked ? "plugged in" : "unplugged"}.`);
          },
        });
        return h("label.cable", { htmlFor: box.id }, box, " ", h("b", {}, m.label), ` ${n.name}`, lab.networks.length > 1 ? h("span.muted", {}, ` (${n.network})`) : null);
      })));
    for (const key of Object.keys(progress.links)) session.setLink(...key.split(" "), false);
  }

  // --- tasks
  const problems = h("div.problems", { hidden: true, role: "alert" });
  const score = h("span.score");
  const cards = lab.tasks.map((task, i) => {
    const state = progress.tasks[i];
    const feedback = h("p.feedback", { role: "status" });
    const check = h("button.check", { onclick: () => checkTask(i) }, task.check.length ? "Check" : "Check answers");
    const hint = task.hint && h("details", {
      ontoggle: () => { if (!state.hint) { state.hint = true; store.saveProgress(lab.id, student, progress); } },
    }, h("summary", {}, "Hint"), markdown(task.hint));
    const questions = task.questions.length ? questionsOf(task, i, state) : null;
    const card = h("li.task", {}, h("h3", {}, task.title), markdown(task.text), questions, hint, h("div.row", {}, check, feedback));
    return { card, check, feedback };
  });

  // Written questions: answers are kept as they are typed, and go into the report.
  function questionsOf(task, i, state) {
    state.answers ??= [];
    const keep = () => store.saveProgress(lab.id, student, progress);
    return h("ol.questions", {}, task.questions.map((q, j) => {
      const id = `q${i}-${j}`;
      const ask = markdown(q.ask);
      ask.id = `${id}-ask`;
      let field;
      if (q.choices) {
        const many = isMultiple(q);
        field = h("div.options", { role: many ? "group" : "radiogroup", "aria-labelledby": ask.id }, q.choices.map((choice, k) => {
          const value = String(choice);
          const input = h("input", {
            type: many ? "checkbox" : "radio", name: id, id: `${id}-${k}`, value,
            checked: many ? (state.answers[j] ?? []).includes(value) : state.answers[j] === value,
            onchange: () => {
              state.answers[j] = many ? [...field.querySelectorAll("input:checked")].map((x) => x.value) : value;
              keep();
            },
          });
          return h("label.choice", { htmlFor: input.id }, input, " ", value);
        }));
      } else {
        const lines = q.lines ?? (q.answer !== undefined || q.match !== undefined ? 1 : 3);
        field = h(lines > 1 ? "textarea" : "input", { value: state.answers[j] ?? "", rows: lines, maxLength: 4000, oninput: () => { state.answers[j] = field.value; keep(); } });
        field.setAttribute("aria-labelledby", ask.id);
      }
      return h("li.question", {}, ask, field);
    }));
  }

  // A check needs its machines to be running and set up.
  const isReady = (name) => session.machines.get(name).status === "ready";
  function showReady() {
    lab.tasks.forEach((task, i) => {
      const { check } = cards[i];
      check.disabled = !!check.dataset.busy || !task.check.every((c) => isReady(c.on));
      check.title = check.disabled && !check.dataset.busy ? "Wait until the machines are ready" : "";
    });
    const starting = [...session.machines.values()].some((m) => ["starting", "configuring", "restarting"].includes(m.status));
    reportButton.disabled = exportButton.disabled = saveButton.disabled = starting;
  }

  function showProgress() {
    const total = lab.tasks.reduce((sum, t) => sum + t.points, 0);
    const earned = lab.tasks.reduce((sum, t, i) => sum + (progress.tasks[i].passed ? t.points : 0), 0);
    score.textContent = `${earned} of ${total} points`;
    cards.forEach(({ card }, i) => card.classList.toggle("passed", !!progress.tasks[i].passed));
  }

  async function checkTask(i) {
    const { check, feedback } = cards[i];
    check.dataset.busy = "1";
    showReady();
    feedback.className = "feedback";
    feedback.textContent = "Checking…";
    const result = await session.checkTask(i, progress.tasks[i].answers);
    const state = progress.tasks[i];
    if (!state.passed) state.attempts++;
    const isNew = result.passed && !state.passed;
    if (isNew) state.passed = Date.now();
    store.saveProgress(lab.id, student, progress);
    feedback.classList.add(result.passed ? "good" : "bad");
    feedback.textContent = result.passed ? "Done." : (result.message || "Not yet.") + (state.passed ? " (You already earned these points.)" : "");
    delete check.dataset.busy;
    showReady();
    showProgress();
    if (isNew) save();
  }

  // --- saving, reports, starting over
  // Resolves to true when the machines, as they were when this was called, are saved.
  let saving = null, next = null;
  function save() {
    // A save that is already running may have missed the newest work, so one more follows it.
    if (saving) return next ??= saving.then(() => { next = null; return save(); });
    return saving = saveNow().finally(() => { saving = null; });
  }
  async function saveNow() {
    if ([...session.machines.values()].some((m) => m.status !== "ready")) {
      say("The machines were not saved: all of them must be running.", true);
      return false;
    }
    say("Saving…", true);
    try {
      await store.saveMachines(lab.id, student, image.version, await session.save());
      say(`Saved at ${new Date().toLocaleTimeString([], { timeStyle: "short" })}`);
      return true;
    } catch (error) {
      console.error(error);
      say("Could not save. This browser may be out of storage space.", true);
      return false;
    }
  }

  async function report() {
    say("Making your report…", true);
    const commands = [];
    for (const m of session.machines.values()) {
      if (m.status !== "ready") continue;
      const { code, output } = await m.agent.run(historyScript);
      if (code === 0) commands.push(...parseHistory(m.name, output));
    }
    commands.sort((a, b) => (a.time ?? 0) - (b.time ?? 0));
    const text = JSON.stringify(await makeReport({ student, lab, progress, commands }), null, 1);
    const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    h("a", { href: url, download: `${lab.id} - ${student.replace(/[^\p{L}\p{N} -]/gu, "")}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    say("Report downloaded. Turn that file in to your teacher.");
  }

  // One file with the progress and the machines, to continue on another computer (transfer.js).
  async function exportLab() {
    const fresh = await save();
    try {
      const made = await transfer.exportLab(lab.id, student);
      transfer.download(made.blob, made.name);
      say(fresh ? "Exported. Open this lab on the other computer and import the file on its first page."
        : "Exported, but the machines could not be saved just now: the file has your finished tasks and the machines as last saved, if they were.", true);
    } catch (error) {
      console.error(error);
      say("The export failed. Try again.", true);
    }
  }

  const leaving = (event) => event.preventDefault();
  window.addEventListener("beforeunload", leaving);
  async function startOver() {
    if (!confirm("Start over? This erases the machines and your progress in this lab.")) return;
    window.removeEventListener("beforeunload", leaving);
    session.destroy();
    store.clearProgress(lab.id, student);
    await store.clearMachines(lab.id, student);
    location.reload();
  }
  async function powerCycle() {
    if (!confirm(`Turn ${current} off and on again?`)) return;
    await session.restart(current);
  }

  const divider = h("div.divider", { role: "separator", tabIndex: 0, "aria-orientation": "vertical", "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": 30, "aria-label": "Width of the instructions. Left and Right arrow keys change it." });
  divider.onkeydown = (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const now = divider.previousElementSibling.getBoundingClientRect().width + (event.key === "ArrowLeft" ? -40 : 40);
    const width = Math.min(Math.max(now, 260), innerWidth - 400);
    page.style.setProperty("--guide", `${width}px`);
    divider.setAttribute("aria-valuenow", Math.round(width / innerWidth * 100));
    for (const t of views.get(current).terminals) t.fit();
  };
  const saveButton = h("button", { onclick: save }, "Save");
  const exportButton = h("button", { onclick: exportLab, title: "Save to a file, to continue on another computer" }, "Export");
  const reportButton = h("button.primary", { onclick: report }, "Download report");
  const page = h("main.lab", {},
    h("header.bar", {}, h("a", { href: "./" }, "CyberLab"), h("h1", {}, lab.title), score, status, h("span.space"),
      saveButton, exportButton, h("button", { onclick: startOver }, "Start over"), reportButton),
    h("section.guide", { "aria-label": "Instructions" }, problems, markdown(lab.intro),
      h("details.map", {}, h("summary", {}, "Machines and addresses at the start"),
        h("table", {}, lab.machines.flatMap((m) => m.nics.map((n) =>
          h("tr", {}, h("th", {}, m.label), h("td", {}, n.name), h("td", {}, n.address === "none" ? "no address" : n.address), lab.networks.length > 1 && h("td", {}, n.network)))))),
      h("h2.sr", {}, "Tasks"), h("ol.tasks", {}, cards.map((c) => c.card))),
    divider,
    h("section.work", { "aria-label": "Machines" },
      h("div.workbar", {}, tabs, h("span.space"), layouts, panelButton, editorButton, browserButton, cablesButton, trafficButton, h("button", { onclick: powerCycle }, "Restart machine")),
      panel?.element, cablesElement, editorElement, browserElement, panes, trafficElement));

  divider.onpointerdown = (event) => {
    divider.setPointerCapture(event.pointerId);
    divider.onpointermove = (e) => page.style.setProperty("--guide", `${Math.min(Math.max(e.clientX, 260), innerWidth - 400)}px`);
    divider.onpointerup = () => { divider.onpointermove = null; };
  };

  app.replaceChildren(page);
  commandBoxes(page.querySelector(".guide"), {
    say,
    focusTerminal: () => views.get(current).terminals.find((t) => !t.element.hidden)?.focus(),
  });
  showProgress();
  showReady();
  show([...views.keys()][0]);
  panel?.start();
  if (early) {
    // What happened before this page listened
    for (const m of session.machines.values()) showStatus({ machine: m.name, status: m.status });
    session.problems.forEach(showProblem);
    early.use();
  } else session.start({ resumed: !!saved });
}

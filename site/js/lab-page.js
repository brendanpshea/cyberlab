import { h, markdown } from "./dom.js";
import { catchUpSteps, isMultiple, matchProgress, prepareLab } from "./lab.js";
import { Session } from "./session.js";
import { browserVm, loadImage, TOO_OLD } from "./browser-vm.js";
import { createWorkspace } from "./workspace.js";
import { commandBoxes } from "./commands.js";
import { historyScript, makeReport, parseHistory } from "./report.js";
import * as store from "./store.js";
import * as transfer from "./transfer.js";
import { follow, getAccount, sync } from "./sync.js";

const clock = (time) => new Date(time).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

// Labs opened from a course page lead back to it.
function backLink() {
  const course = new URLSearchParams(location.search).get("course");
  return /^[\w-]+$/.test(course ?? "") ? h("a", { href: `?course=${course}` }, "← Back to the course") : h("a", { href: "./" }, "← All courses");
}

export async function showLab(app, id, data, readYaml) {
  document.title = `${data.title} · CyberLab`;
  // A download now means less waiting later. Errors show up when the lab starts.
  const progressText = h("span");
  loadImage(data.image, (loaded, total) => {
    progressText.textContent = total ? `${Math.round((100 * loaded) / total)}%` : `${(loaded / 1e6).toFixed(0)} MB`;
  }).catch(() => {});

  const preview = prepareLab(data, id, store.getStudent());
  const account = getAccount();
  const name = h("input", { id: "student", value: store.getStudent(), readOnly: !!account, required: true, autocomplete: "name", maxLength: 80 });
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

  // The tasks this student has passed, with the steps that do them again on new machines.
  async function finishedTasks(student) {
    const { tasks } = matchProgress(preview, store.loadProgress(id, student) ?? store.newProgress(id, student));
    if (!tasks.some((t) => t.passed)) return [];
    const steps = catchUpSteps(await readYaml(id, "solutions"), prepareLab(data, id, student));
    return steps.map((list, task) => ({ task, steps: list })).filter(({ task }) => tasks[task].passed);
  }

  // stale: the saved machines are from an older image, so only the progress can be kept.
  let stale = false;
  let refreshes = 0, submitted = false;
  const refresh = async () => {
    const mine = ++refreshes;
    const saved = !stale && name.value.trim() && await store.findMachines(id, name.value).catch(() => null);
    const old = name.value.trim() ? store.loadProgress(id, name.value) : null;
    const tasks = old ? matchProgress(preview, old).tasks : [];
    const done = tasks.filter((t) => t.passed).length;
    const next = tasks.findIndex((t) => !t.passed) + 1;
    const goOn = next ? `Continue at task ${next} on new machines` : "Open the finished lab on new machines";
    const redone = `Your ${done === 1 ? "finished task is" : `${done} finished tasks are`} done again for you on the new machines, with our example answers. Other files you made are not there.`;
    if (mine !== refreshes) return; // the name changed meanwhile
    const startOver = h("button", { type: "submit", value: "new", className: saved || done ? "" : "primary", disabled: !!TOO_OLD }, saved || done ? "Start over" : "Start lab");
    choices.replaceChildren(...(saved
      ? [h("button.primary", { type: "submit", value: "resume", disabled: !!TOO_OLD }, "Continue saved lab"),
        done ? h("button", { type: "submit", value: "keep", disabled: !!TOO_OLD }, goOn) : null, startOver,
        h("span.muted", {}, `Saved ${clock(saved.time)}.`, done ? ` Is something broken? With new machines, ${redone[0].toLowerCase()}${redone.slice(1)}` : "")].filter(Boolean)
      : done
        ? [h("button.primary", { type: "submit", value: "keep", disabled: !!TOO_OLD }, goOn), startOver,
          h("span.muted", {}, redone)]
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

  // A student with an account may have done tasks on another computer.
  const accountLink = `account.html?back=${encodeURIComponent(`?${new URLSearchParams([...new URLSearchParams(location.search)].filter(([key]) => key === "course" || key === "lab"))}`)}`;
  const accountNote = h("p.muted", {}, ...(account
    ? ["Signed in: your progress is kept in ", h("a", { href: accountLink }, "your account"), "."]
    : [h("a", { href: accountLink }, "Sign in with Google"), " to keep your progress on every computer you use. You do not have to. ", h("a", { href: "privacy.html" }, "Privacy")]));
  let syncing = null;
  if (account) {
    syncing = Promise.race([sync(id), new Promise((_, reject) => setTimeout(() => reject(new Error("The account did not answer.")), 8000))])
      .then(async ({ changed, signedOut }) => {
        if (signedOut) {
          name.readOnly = false;
          accountNote.replaceChildren("You were signed out. ", h("a", { href: accountLink }, "Sign in again"), " to keep your progress in your account.");
        } else if (changed && !submitted) await refresh();
        return changed;
      })
      .catch((error) => {
        console.error(error);
        accountNote.replaceChildren("Your ", h("a", { href: accountLink }, "account"), " cannot be reached now. You can still work: your progress is kept in this browser and sent later.");
        return false;
      })
      .finally(() => { syncing = null; });
  }

  const form = h("form", {
    onsubmit: async (event) => {
      event.preventDefault();
      const resume = event.submitter?.value === "resume", keep = event.submitter?.value === "keep";
      if (TOO_OLD) return;
      if (syncing) {
        message.textContent = "Getting your progress from your account…";
        const changed = await syncing;
        message.textContent = "";
        // The buttons are other ones now.
        if (changed) { message.textContent = "Your account had newer progress. Choose how to go on."; return; }
      }
      if (!resume && !keep) {
        // Looked up again here: the buttons may still be those for a name typed a moment ago.
        const old = store.loadProgress(id, name.value);
        const begun = old?.tasks?.some((t) => t.passed || t.answers?.some((a) => a?.length)) || await store.findMachines(id, name.value).catch(() => null);
        if (begun && !confirm(`Start over? This erases the saved machines and the progress of ${name.value.trim()} in this lab.`)) return refresh();
      }
      if (keep && !stale && await store.findMachines(id, name.value).catch(() => null)
        && !confirm("Start new machines? This erases your saved machines and the files on them. Your finished tasks stay.")) return;
      store.setStudent(name.value);
      submitted = true;
      for (const b of choices.querySelectorAll("button")) b.disabled = true;
      try {
        message.replaceChildren("Downloading the machine image… ", progressText);
        const image = await loadImage(data.image);
        let saved = null, redo = [];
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
          message.textContent = "Getting the steps of your finished tasks…";
          redo = await finishedTasks(name.value);
          await store.clearMachines(id, name.value);
        } else {
          await store.clearMachines(id, name.value);
          store.clearProgress(id, name.value);
        }
        if (resume) dropEarly();
        const ready = takeEarly(name.value.trim());
        runLab(app, ready?.lab ?? prepareLab(data, id, name.value), name.value.trim(), image, saved, ready, redo);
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
    accountNote,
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
// redo: finished tasks to do again on new machines, [{task, steps}]
function runLab(app, lab, student, image, saved, early, redo) {
  const progress = matchProgress(lab, store.loadProgress(lab.id, student) ?? store.newProgress(lab.id, student));
  if (redo.length) {
    progress.caughtUp = { time: Date.now(), tasks: redo.map(({ task }) => task + 1) };
    progress.links = {}; // the steps plug and unplug the cables themselves
  }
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

  const showProblem = (detail) => {
    console.error(detail);
    problems.hidden = false;
    problems.append(h("p", {}, `${detail.machine}: ${detail.message}`));
  };
  session.addEventListener("status", ({ detail }) => { workspace.showStatus(detail.machine); showReady(); });
  session.addEventListener("problem", ({ detail }) => showProblem(detail));

  session.addEventListener("download-failed", () => say("Part of a machine could not be downloaded, so it may be stuck. Trying again… Check your internet connection."));

  follow(lab.id, {
    onTrouble: () => say("Your account cannot be reached. Your work is still kept in this browser."),
    onBack: () => say("Your account is up to date again."),
  });

  // --- cables: labs with "cables: true" let the student unplug a machine's network card
  progress.links ??= {};
  const cablesElement = lab.cables ? h("div.cables", { hidden: true, role: "group", "aria-label": "Cables" }) : null;
  if (lab.cables) {
    cablesElement.append(h("span.muted", {}, "Untick a card to unplug its cable. The machine is not told; traffic just stops."),
      ...lab.machines.flatMap((m) => m.nics.map((n) => {
        const box = h("input", {
          type: "checkbox", id: `cable-${m.name}-${n.name}`, checked: progress.links[`${m.name} ${n.name}`] !== false,
          onchange: () => {
            session.setLink(m.name, n.name, box.checked);
            say(`${m.label} ${n.name} ${box.checked ? "plugged in" : "unplugged"}.`);
          },
        });
        return h("label.cable", { htmlFor: box.id }, box, " ", h("b", {}, m.label), ` ${n.name}`, lab.networks.length > 1 ? h("span.muted", {}, ` (${n.network})`) : null);
      })));
    for (const key of Object.keys(progress.links)) session.setLink(...key.split(" "), false);
    // Catching up may leave a cable unplugged.
    session.addEventListener("link", ({ detail }) => {
      cablesElement.querySelector(`#cable-${detail.machine}-${detail.nic}`).checked = detail.up;
      progress.links = { ...session.links };
      store.saveProgress(lab.id, student, progress);
    });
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
    const starting = [...session.machines.values()].some((m) => ["starting", "configuring", "catching-up", "restarting"].includes(m.status));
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
    if (isNew) Object.assign(state, { passed: Date.now(), device: store.deviceId() });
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
  const divider = h("div.divider", { role: "separator", tabIndex: 0, "aria-orientation": "vertical", "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": 30, "aria-label": "Width of the instructions. Left and Right arrow keys change it." });
  divider.onkeydown = (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const now = divider.previousElementSibling.getBoundingClientRect().width + (event.key === "ArrowLeft" ? -40 : 40);
    const width = Math.min(Math.max(now, 260), innerWidth - 400);
    page.style.setProperty("--guide", `${width}px`);
    divider.setAttribute("aria-valuenow", Math.round(width / innerWidth * 100));
    workspace.fit();
  };
  const saveButton = h("button", { onclick: save }, "Save");
  const exportButton = h("button", { onclick: exportLab, title: "Save to a file, to continue on another computer" }, "Export to a file");
  const reportButton = h("button.primary", { onclick: report }, "Download report");
  // Back to the first page of the lab, which offers new machines with the finished tasks done.
  const catchUpButton = h("button", {
    title: "New machines, with your finished tasks done on them",
    onclick: () => {
      if (!progress.tasks.some((t) => t.passed)) return say("You have no finished tasks yet. To begin again, choose Start over.");
      if (!confirm("Leave this page to start new machines? Your finished tasks will be done on them for you. Work you have not saved is lost.")) return;
      window.removeEventListener("beforeunload", leaving);
      location.reload();
    },
  }, "Catch me up…");
  const startOverButton = h("button", { onclick: startOver }, "Start over");
  const guide = h("section.guide", { "aria-label": "Instructions" }, problems, markdown(lab.intro),
    h("details.map", {}, h("summary", {}, "Machines and addresses at the start"),
      h("table", {}, lab.machines.flatMap((m) => m.nics.map((n) =>
        h("tr", {}, h("th", {}, m.label), h("td", {}, n.name), h("td", {}, n.address === "none" ? "no address" : n.address), lab.networks.length > 1 && h("td", {}, n.network)))))),
    h("h2.sr", {}, "Tasks"), h("ol.tasks", {}, cards.map((c) => c.card)));
  const page = h("main.lab");
  const workspace = createWorkspace(session, lab, {
    page, guide, cables: cablesElement, resumed: !!saved, say,
    buttons: { save: saveButton, report: reportButton, others: [exportButton, catchUpButton, startOverButton] },
  });
  const tools = workspace.buttons;
  // Small windows keep Save and Download report in the More menu; the page puts them back when it grows.
  const own = h("div.own", {}, saveButton, reportButton);
  matchMedia("(max-width: 860px)").addEventListener("change", ({ matches }) => { if (!matches) own.append(saveButton, reportButton); });
  page.append(
    h("header.bar", {}, h("a", { href: "./" }, "CyberLab"), h("h1", {}, lab.title), score, status, h("span.space"),
      h("div.views", {}, tools.second, tools.traffic, tools.cables), tools.more, h("div.views", {}, tools.guide), own),
    workspace.partTabs, guide, divider, workspace.element);

  divider.onpointerdown = (event) => {
    divider.setPointerCapture(event.pointerId);
    divider.onpointermove = (e) => page.style.setProperty("--guide", `${Math.min(Math.max(e.clientX, 260), innerWidth - 400)}px`);
    divider.onpointerup = () => { divider.onpointermove = null; };
  };

  app.replaceChildren(page);
  commandBoxes(guide, { say, focusTerminal: workspace.focusTerminal });
  showProgress();
  showReady();
  workspace.start();
  if (early) {
    // What happened before this page listened
    for (const m of session.machines.values()) workspace.showStatus(m.name);
    session.problems.forEach(showProblem);
    early.use(redo);
  } else session.start({ resumed: !!saved, wanted: Promise.resolve(redo) });
}

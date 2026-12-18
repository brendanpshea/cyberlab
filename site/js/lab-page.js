import { h, markdown } from "./dom.js";
import { prepareLab } from "./lab.js";
import { Session } from "./session.js";
import { browserVm, loadImage } from "./browser-vm.js";
import { createTerminal, PORTS } from "./terminals.js";
import { createPacketViewer } from "./packet-viewer.js";
import { createEditor } from "./editor.js";
import { historyScript, makeReport, parseHistory } from "./report.js";
import * as store from "./store.js";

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
  const message = h("p.message", { role: "status" });

  const refresh = async () => {
    const saved = name.value.trim() && await store.findMachines(id, name.value).catch(() => null);
    const startOver = h("button", { type: "submit", value: "new", className: saved ? "" : "primary" }, saved ? "Start over" : "Start lab");
    choices.replaceChildren(...(saved
      ? [h("button.primary", { type: "submit", value: "resume" }, "Continue saved lab"), startOver, h("span.muted", {}, `Saved ${clock(saved.time)}`)]
      : [startOver]));
  };
  name.oninput = refresh;

  const form = h("form", {
    onsubmit: async (event) => {
      event.preventDefault();
      const resume = event.submitter?.value === "resume";
      store.setStudent(name.value);
      for (const b of choices.querySelectorAll("button")) b.disabled = true;
      try {
        message.replaceChildren("Downloading the machine image… ", progressText);
        const image = await loadImage(data.image);
        let saved = null;
        if (resume) {
          message.textContent = "Opening your saved machines…";
          saved = await store.findMachines(id, name.value);
          if (saved.version !== image.version) throw new Error("This lab's machines were updated after you saved, so the saved copy cannot be opened. Choose “Start over”.");
          saved = await store.unpackMachines(saved);
        } else {
          await store.clearMachines(id, name.value);
          store.clearProgress(id, name.value);
        }
        runLab(app, prepareLab(data, id, name.value), name.value.trim(), image, saved);
      } catch (error) {
        console.error(error);
        message.textContent = error.message;
        for (const b of choices.querySelectorAll("button")) b.disabled = false;
      }
    },
  },
    h("label", { htmlFor: "student" }, "Your name"), name,
    h("p.muted", {}, "It goes on your lab report, and some values in the lab depend on it. Use the same name each time."),
    choices, message);

  app.replaceChildren(h("main.home.start", {},
    backLink(),
    h("h1", {}, preview.title), markdown(preview.summary),
    h("p.facts", {}, `${preview.level ?? ""} · ${preview.minutes ?? "?"} min · ${preview.tasks.length} tasks · ${preview.machines.length} machine${preview.machines.length === 1 ? "" : "s"}`),
    form));
  await refresh();
}

function runLab(app, lab, student, image, saved) {
  const progress = store.loadProgress(lab.id, student) ??
    { session: crypto.randomUUID(), started: Date.now(), tasks: lab.tasks.map(() => ({ attempts: 0, hint: false, passed: null })) };
  store.saveProgress(lab.id, student, progress);
  const session = new Session(lab, (machine, emit) => browserVm(image, saved?.[machine.name], emit));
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
    const terminals = PORTS.map((port) => createTerminal(session, machine.name, port));
    const cover = h("div.cover", { role: "status" }, "Starting…");
    const pane = h("div.pane", { hidden: true }, h("div.pair", {}, terminals.map((t) => t.element)), cover);
    const tab = h("button.tab", { role: "tab", onclick: () => show(machine.name) }, h("span.dot"), machine.label);
    views.set(machine.name, { terminals, pane, tab, cover, layout: "1" });
    tabs.append(tab);
    panes.append(pane);
  }
  const layoutButtons = [["1", "Terminal 1"], ["2", "Terminal 2"], ["both", "Both"]].map(([value, label]) =>
    h("button", { value, onclick: () => { views.get(current).layout = value; show(current); } }, label));
  layouts.append(...layoutButtons);

  function show(name) {
    current = name;
    for (const [other, v] of views) {
      v.pane.hidden = other !== name;
      v.tab.setAttribute("aria-selected", other === name);
    }
    const view = views.get(name);
    if (!editorElement.hidden) showEditor();
    for (const b of layoutButtons) b.setAttribute("aria-pressed", b.value === view.layout);
    view.terminals.forEach((t, i) => { t.element.hidden = view.layout !== "both" && view.layout !== String(i + 1); });
    requestAnimationFrame(() => {
      const visible = view.terminals.filter((t) => !t.element.hidden);
      visible.forEach((t) => t.fit());
      visible[0].focus();
    });
  }

  session.addEventListener("terminal", ({ detail }) => views.get(detail.machine).terminals[PORTS.indexOf(detail.port)].write(detail.data));
  session.addEventListener("status", ({ detail }) => {
    const view = views.get(detail.machine);
    view.tab.dataset.status = detail.status;
    view.cover.textContent = { configuring: "Setting up the lab…", failed: "This machine stopped working. Choose Start over to try again." }[detail.status] ?? "Starting…";
    view.cover.hidden = detail.status === "ready";
    if (detail.status !== "ready") return;
    if (saved) view.terminals.forEach((t) => t.write("\x1b[2mYour saved machine is running again. Press Enter.\x1b[0m\r\n"));
    if (detail.machine === current) show(current);
  });
  session.addEventListener("problem", ({ detail }) => {
    console.error(detail);
    problems.hidden = false;
    problems.append(h("p", {}, `${detail.machine}: ${detail.message}`));
  });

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

  // --- tasks
  const problems = h("div.problems", { hidden: true, role: "alert" });
  const score = h("span.score");
  const cards = lab.tasks.map((task, i) => {
    const state = progress.tasks[i];
    const feedback = h("p.feedback", { role: "status" });
    const check = h("button.check", { onclick: () => checkTask(i) }, "Check");
    const hint = task.hint && h("details", {
      ontoggle: () => { if (!state.hint) { state.hint = true; store.saveProgress(lab.id, student, progress); } },
    }, h("summary", {}, "Hint"), markdown(task.hint));
    const card = h("li.task", {}, h("h3", {}, task.title), markdown(task.text), hint, h("div.row", {}, check, feedback));
    return { card, check, feedback };
  });

  function showProgress() {
    const total = lab.tasks.reduce((sum, t) => sum + t.points, 0);
    const earned = lab.tasks.reduce((sum, t, i) => sum + (progress.tasks[i].passed ? t.points : 0), 0);
    score.textContent = `${earned} of ${total} points`;
    cards.forEach(({ card }, i) => card.classList.toggle("passed", !!progress.tasks[i].passed));
  }

  async function checkTask(i) {
    const { check, feedback } = cards[i];
    check.disabled = true;
    feedback.className = "feedback";
    feedback.textContent = "Checking…";
    const result = await session.checkTask(i);
    const state = progress.tasks[i];
    if (!state.passed) state.attempts++;
    const isNew = result.passed && !state.passed;
    if (isNew) state.passed = Date.now();
    store.saveProgress(lab.id, student, progress);
    feedback.classList.add(result.passed ? "good" : "bad");
    feedback.textContent = result.passed ? "Done." : (result.message || "Not yet.") + (state.passed ? " (You already earned these points.)" : "");
    check.disabled = false;
    showProgress();
    if (isNew) save();
  }

  // --- saving, reports, starting over
  let saving = false;
  async function save() {
    if (saving || [...session.machines.values()].some((m) => m.status !== "ready")) return;
    saving = true;
    say("Saving…", true);
    try {
      await store.saveMachines(lab.id, student, image.version, await session.save());
      say(`Saved at ${new Date().toLocaleTimeString([], { timeStyle: "short" })}`);
    } catch (error) {
      console.error(error);
      say("Could not save. This browser may be out of storage space.", true);
    }
    saving = false;
  }

  async function report() {
    say("Making your report…", true);
    const commands = [];
    for (const m of session.machines.values()) {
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
    if (!confirm(`Turn ${current} off and on again? Starting up can take a few minutes.`)) return;
    await session.machines.get(current).vm.restart();
    views.get(current).terminals[0].focus();
  }

  const divider = h("div.divider", { role: "separator", "aria-label": "Resize instructions" });
  const page = h("div.lab", {},
    h("header.bar", {}, h("a", { href: "./" }, "CyberLab"), h("h1", {}, lab.title), score, status, h("span.space"),
      h("button", { onclick: save }, "Save"), h("button", { onclick: startOver }, "Start over"), h("button.primary", { onclick: report }, "Download report")),
    h("section.guide", { "aria-label": "Instructions" }, problems, markdown(lab.intro),
      h("details.map", {}, h("summary", {}, "Machines and addresses at the start"),
        h("table", {}, lab.machines.flatMap((m) => m.nics.map((n) =>
          h("tr", {}, h("th", {}, m.label), h("td", {}, n.name), h("td", {}, n.address === "none" ? "no address" : n.address), lab.networks.length > 1 && h("td", {}, n.network)))))),
      h("ol.tasks", {}, cards.map((c) => c.card))),
    divider,
    h("section.work", { "aria-label": "Machines" },
      h("div.workbar", {}, tabs, h("span.space"), layouts, editorButton, trafficButton, h("button", { onclick: powerCycle }, "Restart machine")),
      editorElement, panes, trafficElement));

  divider.onpointerdown = (event) => {
    divider.setPointerCapture(event.pointerId);
    divider.onpointermove = (e) => page.style.setProperty("--guide", `${Math.min(Math.max(e.clientX, 260), innerWidth - 400)}px`);
    divider.onpointerup = () => { divider.onpointermove = null; };
  };

  app.replaceChildren(page);
  showProgress();
  show(lab.machines[0].name);
  session.start({ resumed: !!saved });
}

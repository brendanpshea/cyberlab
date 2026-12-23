// The right side of a lab page: one or two "sides", each with a terminal, the file editor or the web
// browser of one machine, and around them the device screens, the network traffic and the More menu.
// Small windows show one part of the lab at a time, with tabs.
import { h } from "./dom.js";
import { createTerminal, PORTS } from "./terminals.js";
import { createPacketViewer } from "./packet-viewer.js";
import { createEditor } from "./editor.js";
import { createBrowser } from "./browser.js";
import { createPanel } from "./panel.js";
import { copied } from "./commands.js";
import { decode } from "./packets.js";

const COLORS = ["#5cc8a5", "#7db3ff", "#f0b35b", "#d99bff"];
const TERMINALS = ["t1", "t2"];
const NAMES = { t1: "Terminal 1", t2: "Terminal 2" };
const isTerminal = (side) => TERMINALS.includes(side.view);
const COVER = {
  configuring: "Setting up the lab…", restarting: "Restarting…",
  failed: "This machine stopped working. Choose Start over in the More menu to try again.",
};

// page: the element that gets the class "small". guide: the instructions. cables: an element or null.
// buttons: {save, report, others}, the page's own buttons; some of them live in the More menu.
export function createWorkspace(session, lab, { page, guide, cables, buttons, resumed, say }) {
  const small = matchMedia("(max-width: 860px)");
  const machines = [...session.machines.values()].filter((m) => m.terminal).map((m, i) => ({
    name: m.name, label: m.label, color: COLORS[i % COLORS.length], last: "t1", views: {}, greeted: false,
  }));
  const machineOf = (name) => machines.find((m) => m.name === name);
  const status = (name) => session.machines.get(name).status;

  // What is on screen. before: the terminal that an editor or browser took the place of.
  let sides = [{ machine: machines[0].name, view: "t1" }];
  let active = 0;
  let mate = null;                  // the machine that was last shown beside the first one
  let part = "guide";               // small windows: guide, work, screens or traffic
  let guideHidden = false, folded = false, trafficOpen = false, cablesOpen = false;

  // --- views. They are never moved in the page, only shown in another place: moving a web page
  // would load it again.
  const stage = h("div.stage");
  for (const m of machines) {
    TERMINALS.forEach((view, i) => {
      const terminal = createTerminal(session, m.name, PORTS[i], m.color, () => marksSoon());
      m.views[view] = { element: terminal.element, focus: terminal.focus, terminal };
    });
  }
  function viewOf(side) {
    const m = machineOf(side.machine);
    if (!m.views[side.view]) {
      const made = (side.view === "edit" ? createEditor : createBrowser)(session, m.name);
      m.views[side.view] = { element: h("div.tool", {}, made.element), focus: made.show };
      stage.append(m.views[side.view].element);
    }
    return m.views[side.view];
  }
  const allViews = () => machines.flatMap((m) => Object.values(m.views));

  const heads = [0, 1].map((i) => h("div.head", { "data-side": i }));
  const covers = [0, 1].map((i) => h("div.cover", { "data-side": i, role: "status" }));
  const frames = [0, 1].map((i) => h("div.frame", { "data-side": i }));
  stage.append(...heads, ...allViews().map((v) => v.element), ...covers, ...frames);

  // --- choosing what a side shows
  // The machine's terminal for a side: the one used last, unless the other side shows it already.
  function terminalFor(i, name) {
    const other = sides[1 - i];
    let view = machineOf(name).last;
    if (other?.machine === name && other.view === view) view = view === "t1" ? "t2" : "t1";
    return { machine: name, view };
  }
  function chooseMachine(i, name, focus = true) {
    const kind = sides[i].view;
    // Two sides: an editor stays an editor. One side: the tabs lead to a terminal.
    sides[i] = sides.length > 1 && !isTerminal(sides[i]) ? { machine: name, view: kind, before: sides[i].before } : terminalFor(i, name);
    active = i;
    draw(focus);
  }
  // The editor and the browser open beside the terminal they belong to.
  function openTool(i, view) {
    const { machine } = sides[i];
    if (small.matches) sides[i] = { machine, view, before: sides[i] };
    else {
      const other = sides[1 - i];
      if (!(other?.machine === machine && other.view === view)) sides[1 - i] = { machine, view, before: other ? (isTerminal(other) ? other : other.before) : null };
      active = 1 - i;
    }
    draw(true);
  }
  function closeTool(i) {
    const { machine, before } = sides[i];
    if (before) {
      const other = sides[1 - i];
      sides[i] = other?.machine === before.machine && other.view === before.view ? terminalFor(i, before.machine) : before;
      active = i;
    } else if (sides.length > 1) { sides = [sides[1 - i]]; active = 0; }
    else sides[i] = terminalFor(i, machine);
    draw(true);
  }
  function hideSide(i) {
    const gone = sides[i];
    if (sides[1].machine !== sides[0].machine) mate = sides[1].machine;
    sides = [sides[1 - i]];
    active = 0;
    draw(true);
    if (isTerminal(gone) && isBusy(gone.machine, gone.view)) say(`The program on ${machineOf(gone.machine).label} is still running.`);
  }
  const hasSecond = () => sides.length > 1 && sides.every((s) => isTerminal(s) || s.before);
  function toggleSecond() {
    if (hasSecond()) return hideSide(1);
    const extra = sides.findIndex((s) => !isTerminal(s) && !s.before);
    if (sides.length > 1) sides.splice(extra, 1); // an editor was open: the second terminal takes its place
    if (!isTerminal(sides[0])) sides[0] = sides[0].before ?? terminalFor(0, sides[0].machine);
    const { machine, view } = sides[0], at = machines.findIndex((m) => m.name === machine);
    const next = mate && mate !== machine ? mate : machines[(at + 1) % machines.length].name;
    sides[1] = next === machine ? { machine, view: view === "t1" ? "t2" : "t1" } : terminalFor(1, next);
    active = 1;
    draw(true);
  }

  // --- a mark on terminals that are out of sight and still run a program
  const isBusy = (name, view) => machineOf(name).views[view].terminal.isBusy();
  const inSight = (name, view) => sides.some((s) => s.machine === name && s.view === view);
  let markTimer;
  const marksSoon = () => { clearTimeout(markTimer); markTimer = setTimeout(marks, 300); };
  function marks() {
    for (const e of stage.querySelectorAll("[data-busy-of]")) {
      const [name, view] = e.dataset.busyOf.split(" ");
      const busy = (view ? [view] : TERMINALS).some((v) => !inSight(name, v) && isBusy(name, v));
      if (e.tagName === "OPTION") e.textContent = `${machineOf(name).label}${busy ? " •" : "\u2002\u2002"}`;
      else {
        e.classList.toggle("busy", busy);
        e.title = busy ? "A program is still running here" : "";
      }
    }
  }

  // --- the bar above each side
  const button = (label, onclick, props = {}) => h("button", { type: "button", onclick, ...props }, label);
  let byKeyboard = false; // someone who moves through the list with the arrow keys must stay in it
  addEventListener("keydown", () => { byKeyboard = true; }, true);
  addEventListener("pointerdown", () => { byKeyboard = false; }, true);

  function fillHead(i, moving) {
    const side = sides[i], m = machineOf(side.machine), two = sides.length > 1, terminal = isTerminal(side);
    const items = [];
    if (machines.length === 1) items.push(h("b.only", {}, m.label));
    else if (two) {
      const list = h("select", { "aria-label": `Machine on side ${i + 1}`, onchange: () => chooseMachine(i, list.value, !byKeyboard) },
        machines.map((x) => h("option", { value: x.name, selected: x === m, "data-busy-of": x.name }, x.label)));
      items.push(list);
    } else {
      const tabs = h("div.tabs", { role: "tablist", "aria-label": "Machines" }, machines.map((x) => {
        const tab = h("button.tab", { type: "button", role: "tab", "aria-selected": x === m, tabIndex: x === m ? 0 : -1, "data-busy-of": x.name, "data-status": status(x.name), onclick: () => chooseMachine(0, x.name) }, h("span.dot"), x.label);
        tab.style.setProperty("--machine", x.color);
        return tab;
      }));
      tabs.onkeydown = (event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        const step = event.key === "ArrowLeft" ? -1 : 1;
        chooseMachine(0, machines[(machines.indexOf(m) + step + machines.length) % machines.length].name, false);
        heads[0].querySelector('[aria-selected="true"]').focus();
      };
      items.push(tabs);
    }
    if (terminal) {
      if (small.matches) items.push(h("div.tabs", { role: "group", "aria-label": "Terminals" }, TERMINALS.map((view) => button(NAMES[view], () => { sides[i] = { machine: m.name, view }; draw(true); }, { "aria-pressed": side.view === view, "data-busy-of": `${m.name} ${view}` }))));
      else if (side.view === "t2" || (two && sides[1 - i].machine === m.name && isTerminal(sides[1 - i]))) items.push(h("span.which", {}, NAMES[side.view]));
    }
    items.push(h("span.space"));
    if (terminal) {
      items.push(button("Edit file", () => openTool(i, "edit"), { title: `Open and change files on ${m.label}` }));
      if (lab.browser) items.push(button("Web browser", () => openTool(i, "web"), { title: `Open web pages from ${m.label}` }));
      if (two) items.push(button("Hide this side", () => hideSide(i), { title: "Programs keep running" }));
    } else items.push(button(side.view === "edit" ? "Close editor" : "Close browser", () => closeTool(i)));
    // The bar is drawn anew: someone in its list or on one of its buttons stays there.
    const old = moving ? null : document.activeElement, label = old && heads[i].contains(old) && old.tagName === "BUTTON" ? old.textContent : null;
    const inList = old?.tagName === "SELECT" && heads[i].contains(old);
    heads[i].replaceChildren(...items);
    if (inList) heads[i].querySelector("select")?.focus();
    else if (label) [...heads[i].querySelectorAll("button")].find((b) => b.textContent === label)?.focus();
  }

  // --- devices, cables, network traffic
  const summary = h("span.summary");
  const panel = lab.panel && createPanel(session, lab.panel, (worst) => {
    summary.textContent = worst.headline;
    for (const e of [summary, partTabs.querySelector('[data-part="screens"]')]) if (e) e.dataset.level = worst.level;
  });
  const screensName = lab.screens ?? "Device screens";
  const foldButton = button("", () => { folded = !folded; draw(); });
  const fold = panel && h("div.strip", {}, h("b", {}, screensName), summary, h("span.space"), panel.sound, foldButton);

  const trafficBox = h("div.packets");
  const traffic = h("section.traffic", { "aria-label": "Network traffic" },
    h("div.strip", {}, h("b", {}, "Network traffic"), h("span", {}, "on every cable of this lab"), h("span.space"), button("Close traffic", () => showTraffic(false))), trafficBox);
  const viewer = createPacketViewer(trafficBox);
  viewer.setNetworks(lab.networks);
  viewer.hide();
  // Small windows: the newest packets under the terminal, so that they can be seen while typing
  const ticker = h("div.ticker", { "aria-hidden": "true" });
  let newest = [], tickerTimer = null;
  session.switch.tap((event) => {
    viewer.add(event);
    if (ticker.hidden) return;
    newest = [...newest, { ...event, frame: event.frame.slice() }].slice(-2);
    tickerTimer ??= setTimeout(() => {
      tickerTimer = null;
      ticker.replaceChildren(...newest.map((e) => { const p = decode(e.frame); return h("div", {}, `${p.source} → ${p.destination}  ${p.protocol}  ${p.info}`); }));
    }, 400);
  });
  function showTraffic(open) {
    trafficOpen = open;
    if (small.matches) part = open ? "traffic" : "work";
    draw(!open);
  }

  // --- buttons for the bar of the page
  const secondButton = button("Second view", toggleSecond);
  const trafficButton = lab.traffic && button("Network traffic", () => showTraffic(!trafficOpen));
  const cablesButton = cables && button("Cables", () => { cablesOpen = !cablesOpen; if (small.matches) part = "work"; closeMenu(); draw(); });
  const guideButton = button("", () => { guideHidden = !guideHidden; draw(); });
  const moreButton = button("More ▾", () => (menu.hidden ? openMenu() : closeMenu()), { "aria-haspopup": "true", "aria-expanded": false });
  const menu = h("div.menu", { hidden: true });
  const more = h("div.more", {}, moreButton, menu);

  const divided = (items) => (items.length ? [h("hr"), ...items] : []);
  function openMenu() {
    const act = (label, does) => button(label, () => { closeMenu(); does(); });
    menu.replaceChildren(
      ...(trafficButton && !small.matches ? [] : [act(trafficOpen ? "Close network traffic" : "Network traffic", () => showTraffic(!trafficOpen))]),
      ...(small.matches && cablesButton ? [cablesButton] : []),
      ...machines.map((m) => button(`Restart ${m.label}…`, () => askRestart(m), { disabled: !["ready", "off"].includes(status(m.name)) })),
      ...divided([...(small.matches ? [buttons.save, buttons.report] : []), ...buttons.others]),
      ...(small.matches ? [] : [h("p.muted", {}, "Keys: F6 goes to the next part of the page", machines.length > 1 ? ", F8 to the next machine." : ".")]));
    menu.hidden = false;
    moreButton.setAttribute("aria-expanded", true);
    menu.querySelector("button").focus();
  }
  function closeMenu() {
    menu.hidden = true;
    moreButton.setAttribute("aria-expanded", false);
  }
  function askRestart(m) {
    const cancel = button("Cancel", () => { closeMenu(); moreButton.focus(); });
    menu.replaceChildren(h("p", {}, `Turn ${m.label} off and on again? Its running programs stop. Saved files stay.`), cancel, button(`Restart ${m.label}`, () => {
      closeMenu();
      if (small.matches) part = "work";
      if (!sides.some((s) => s.machine === m.name)) sides[active] = terminalFor(active, m.name);
      draw(true);
      session.restart(m.name);
    }));
    cancel.focus();
  }
  menu.addEventListener("click", (event) => { if (event.target.closest("button") && buttons.others.concat(buttons.save, buttons.report).includes(event.target.closest("button"))) closeMenu(); });
  document.addEventListener("pointerdown", (event) => { if (!menu.hidden && !more.contains(event.target)) closeMenu(); });

  // --- keys that phones do not have
  const press = (text) => { const s = sides[active]; if (isTerminal(s)) viewOf(s).terminal.press(text); };
  async function paste() {
    const text = copied || await navigator.clipboard?.readText().catch(() => "");
    if (text) press(text); else say("There is nothing to paste. Use a Copy button in the instructions first.");
  }
  const keys = h("div.keys", { role: "group", "aria-label": "Keys" }, [["Stop (Ctrl+C)", "\x03"], ["Paste", null], ["Tab", "\t"], ["↑", "\x1b[A"], ["↓", "\x1b[B"], ["/", "/"], ["-", "-"], ["~", "~"], ["|", "|"]].map(([label, text]) => h("button", {
    type: "button", onpointerdown: (event) => event.preventDefault(), // keeps the on-screen keyboard open
    onclick: async () => { if (text) press(text); else await paste(); viewOf(sides[active]).focus(); },
  }, label)));

  // --- drawing
  const partTabs = h("div.parts", { role: "tablist", "aria-label": "Parts of the lab" });
  const element = h("section.work", { "aria-label": "Machines" }, fold, panel?.element, cables, stage, keys, ticker, traffic);

  function drawParts() {
    const parts = [["guide", "Instructions"], ["work", "Terminal"], ...(panel ? [["screens", screensName]] : []), ...(trafficOpen ? [["traffic", "Traffic"]] : [])];
    if (!parts.some(([p]) => p === part)) part = "work";
    const focused = partTabs.contains(document.activeElement);
    partTabs.replaceChildren(...parts.map(([p, label]) => {
      const tab = h("button", { type: "button", role: "tab", "aria-selected": p === part, tabIndex: p === part ? 0 : -1, "data-part": p, onclick: () => { part = p; draw(p === "work" && !byKeyboard); } }, label);
      if (p === "screens") tab.dataset.level = summary.dataset.level ?? "ok";
      return tab;
    }));
    if (focused) partTabs.querySelector('[aria-selected="true"]').focus();
  }
  partTabs.onkeydown = (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const all = [...partTabs.children].map((t) => t.dataset.part);
    part = all[(all.indexOf(part) + (event.key === "ArrowLeft" ? -1 : 1) + all.length) % all.length];
    draw();
  };

  // focus: put the cursor in the active side
  function draw(focus) {
    const S = small.matches;
    if (S && sides.length > 1) { sides = [sides[active]]; active = 0; }
    page.classList.toggle("small", S);
    page.classList.toggle("noguide", !S && guideHidden);
    drawParts();
    guide.hidden = S ? part !== "guide" : guideHidden;
    element.hidden = S && part === "guide";
    const working = !S || part === "work";
    if (panel) {
      fold.hidden = S;
      panel.element.hidden = S ? part !== "screens" : folded;
      foldButton.textContent = folded ? "Show screens" : "Hide screens";
    }
    if (cables) { cables.hidden = !cablesOpen || !working; cablesButton.setAttribute("aria-pressed", cablesOpen); }
    traffic.hidden = !trafficOpen || (S && part !== "traffic");
    traffic.hidden ? viewer.hide() : viewer.show();
    ticker.hidden = !(S && trafficOpen && working);
    stage.hidden = !working;
    keys.hidden = !(S && working && isTerminal(sides[0]) && (innerWidth < 500 || matchMedia("(pointer: coarse)").matches));
    trafficButton?.setAttribute("aria-pressed", trafficOpen);
    guideButton.textContent = guideHidden ? "Show instructions" : "Hide instructions";
    secondButton.setAttribute("aria-pressed", hasSecond());
    secondButton.title = hasSecond() ? "Go back to one terminal" : machines.length > 1 ? "Show two machines at once" : "Show a second terminal";

    stage.classList.toggle("two", sides.length > 1);
    stage.classList.toggle("stacked", sides.length > 1 && stage.clientWidth < 760);
    const shown = sides.map(viewOf);
    for (const view of allViews()) {
      const i = shown.indexOf(view);
      view.element.hidden = i < 0;
      if (i >= 0) view.element.dataset.side = i;
    }
    for (const i of [0, 1]) {
      heads[i].hidden = frames[i].hidden = !sides[i];
      if (sides[i]) {
        if (isTerminal(sides[i])) machineOf(sides[i].machine).last = sides[i].view;
        for (const e of [heads[i], frames[i], shown[i].element]) e.style.setProperty("--machine", machineOf(sides[i].machine).color);
        fillHead(i, focus);
      }
    }
    drawCovers();
    drawActive();
    marks();
    if (focus && working) shown[active].focus();
    requestAnimationFrame(() => {
      for (const s of sides) if (isTerminal(s)) viewOf(s).terminal.fit();
      // A terminal can only take the cursor once it has been fitted for the first time.
      if (focus && working && isTerminal(sides[active])) viewOf(sides[active]).focus();
    });
  }
  function drawCovers() {
    for (const i of [0, 1]) {
      const side = sides[i], now = side && status(side.machine);
      covers[i].hidden = !side || !isTerminal(side) || now === "ready";
      if (!covers[i].hidden) covers[i].textContent = now === "off" ? `This machine is turned off. Choose Restart ${machineOf(side.machine).label} in the More menu to turn it on.`
        : now === "catching-up" ? `Doing your finished tasks again on these new machines… (${session.catchingUp.at} of ${session.catchingUp.of})` : COVER[now] ?? "Starting…";
    }
  }
  const drawActive = () => frames.forEach((f, i) => f.classList.toggle("on", i === active));
  stage.addEventListener("focusin", (event) => {
    const at = event.target.closest("[data-side]");
    if (at) { active = Number(at.dataset.side); drawActive(); }
  });

  // --- moving around without a mouse
  function nextPart(step) {
    const stops = [
      { in: guide, go: () => { part = "guide"; if (guide.hidden) draw(); guide.tabIndex = -1; guide.focus(); } },
      ...sides.map((_, i) => ({ in: { contains: (e) => stage.contains(e) && active === i }, go: () => { active = i; part = "work"; draw(true); } })),
      panel && { in: small.matches ? panel.element : { contains: (e) => fold.contains(e) || panel.element.contains(e) }, go: () => { part = "screens"; draw(); (small.matches ? panel.element.querySelector("button") ?? partTabs.querySelector('[aria-selected="true"]') : foldButton).focus(); } },
      trafficOpen && { in: traffic, go: () => { part = "traffic"; draw(); traffic.querySelector("button").focus(); } },
      { in: page.querySelector(".bar"), go: () => (small.matches ? moreButton : secondButton).focus() },
    ].filter((s) => s && !(s.in === guide && !small.matches && guideHidden));
    const at = stops.findIndex((s) => s.in.contains(document.activeElement));
    stops[at < 0 ? 0 : (at + step + stops.length) % stops.length].go();
  }
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !menu.hidden) { closeMenu(); moreButton.focus(); }
    if (event.key === "F6" && !event.ctrlKey && !event.altKey) { event.preventDefault(); nextPart(event.shiftKey ? -1 : 1); }
    if (event.key === "F8" && machines.length > 1 && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      if (small.matches) part = "work";
      const at = machines.findIndex((m) => m.name === sides[active].machine);
      chooseMachine(active, machines[(at + (event.shiftKey ? -1 : 1) + machines.length) % machines.length].name);
    }
  });

  small.addEventListener("change", () => draw());
  new ResizeObserver(() => {
    const stacked = sides.length > 1 && stage.clientWidth < 760;
    if (stage.clientWidth && stacked !== stage.classList.contains("stacked")) draw();
  }).observe(stage);

  // --- news from the machines
  session.addEventListener("terminal", ({ detail }) => machineOf(detail.machine)?.views[TERMINALS[PORTS.indexOf(detail.port)]].terminal.write(detail.data));
  function showStatus(name) {
    const m = machineOf(name);
    if (!m) return; // a device
    heads[0].querySelector(`.tab[data-busy-of="${name}"]`)?.setAttribute("data-status", status(name));
    drawCovers();
    if (status(name) !== "ready") return;
    if (resumed && !m.greeted) for (const v of TERMINALS) m.views[v].terminal.write("\x1b[2mYour saved machine is running again. Press Enter.\x1b[0m\r\n");
    m.greeted = true;
    // Do not take the cursor away from someone who is reading or typing an answer.
    if (sides.some((s) => s.machine === name)) draw(sides[active].machine === name && [document.body, null].includes(document.activeElement));
  }

  return {
    element, partTabs, showStatus,
    buttons: { second: secondButton, traffic: trafficButton, cables: cablesButton, more, guide: guideButton },
    // For a click on a command in the instructions: back to the terminal or the editor, whichever was
    // used last. Small windows stay on the instructions.
    focusTerminal() {
      if (small.matches) return;
      if (sides[active].view === "web") active = sides.findIndex(isTerminal);
      if (active < 0) { active = 0; return; }
      drawActive();
      viewOf(sides[active]).focus();
    },
    fit() { for (const s of sides) if (isTerminal(s)) viewOf(s).terminal.fit(); },
    start() { draw(true); panel?.start(); },
  };
}

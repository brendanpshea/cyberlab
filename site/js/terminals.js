import { Terminal } from "../vendor/xterm.mjs";
import { FitAddon } from "../vendor/addon-fit.mjs";
import { h } from "./dom.js";

// Each machine has two terminals, on serial ports 0 and 2.
export const PORTS = [0, 2];
const encoder = new TextEncoder();

export function createTerminal(session, machine, port) {
  const element = h("div.terminal", { role: "group", "aria-label": `Terminal ${PORTS.indexOf(port) + 1} on ${machine}. F6 moves out of the terminal, Shift+F6 moves back to the instructions.` });
  const term = new Terminal({
    fontFamily: "ui-monospace, 'Cascadia Mono', Consolas, Menlo, monospace", fontSize: 14, scrollback: 5000, cursorBlink: true,
    // Read by screen readers as it is written. Chosen on the start page of a lab: it costs some speed.
    screenReaderMode: localStorage.getItem("cyberlab/screen-reader") === "1",
    theme: { background: "#0f1419", foreground: "#d7dde4", cursor: "#5cc8a5", selectionBackground: "#35506a" },
  });
  const fit = new FitAddon();
  term.loadAddon(fit);
  let opened = false;
  let size = "";

  term.onData((text) => session.type(machine, port, encoder.encode(text)));
  term.attachCustomKeyEventHandler((event) => {
    // The terminal needs Tab for itself, so F6 is the way out for keyboard users.
    if (event.type === "keydown" && event.key === "F6") {
      event.preventDefault();
      const target = event.shiftKey ? document.querySelector(".guide") : document.querySelector(".bar button");
      if (target) { if (!target.matches("button")) target.tabIndex = -1; target.focus(); }
      return false;
    }
    if (event.type !== "keydown" || !event.ctrlKey || event.altKey) return true;
    const key = event.key.toLowerCase();
    if (key === "c" && term.hasSelection()) {
      navigator.clipboard.writeText(term.getSelection());
      term.clearSelection();
      event.preventDefault();
      return false;
    }
    return key !== "v"; // let the browser paste
  });

  const api = {
    element, term,
    write: (data) => term.write(data),
    focus: () => term.focus(),
    // Call when visible: matches the machine's idea of the window size to the real one.
    fit() {
      if (!element.clientWidth || !element.clientHeight) return;
      if (!opened) { term.open(element); opened = true; }
      fit.fit();
      const now = `${term.rows}x${term.cols}`;
      if (now === size || session.machines.get(machine).status !== "ready") return;
      size = now;
      session.resize(machine, port, term.rows, term.cols);
    },
  };
  let timer;
  new ResizeObserver(() => { clearTimeout(timer); timer = setTimeout(api.fit, 120); }).observe(element);
  return api;
}

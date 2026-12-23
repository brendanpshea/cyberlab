import { Terminal } from "../vendor/xterm.mjs";
import { FitAddon } from "../vendor/addon-fit.mjs";
import { h } from "./dom.js";

// Each machine has two terminals, on serial ports 0 and 2.
export const PORTS = [0, 2];
const encoder = new TextEncoder();

// color: of the cursor, the machine's own colour. onOutput: called after the terminal showed something new.
export function createTerminal(session, machine, port, color, onOutput) {
  const element = h("div.terminal", { role: "group", "aria-label": `Terminal ${PORTS.indexOf(port) + 1} on ${machine}. F6 moves to the next part of the page, Shift+F6 to the previous one, F8 to the next machine.` });
  const term = new Terminal({
    fontFamily: "ui-monospace, 'Cascadia Mono', Consolas, Menlo, monospace", fontSize: 14, scrollback: 5000, cursorBlink: true,
    // Read by screen readers as it is written. Chosen on the start page of a lab: it costs some speed.
    screenReaderMode: localStorage.getItem("cyberlab/screen-reader") === "1",
    theme: { background: "#0f1419", foreground: "#d7dde4", cursor: color, selectionBackground: "#35506a" },
  });
  const fit = new FitAddon();
  term.loadAddon(fit);
  let opened = false;
  let size = "";

  term.onWriteParsed(onOutput);
  term.onData((text) => session.type(machine, port, encoder.encode(text)));
  term.attachCustomKeyEventHandler((event) => {
    // The terminal needs Tab for itself, so other keys lead out of it. The page handles them (workspace.js).
    if (event.key === "F6" || event.key === "F8") return false;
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
    // Text or a key, as if it was typed
    press: (text) => (text.length > 1 && !text.startsWith("\x1b") ? term.paste(text) : session.type(machine, port, encoder.encode(text))),
    // Is a program running? There is no prompt on the line with the cursor then.
    isBusy() {
      const buffer = term.buffer.active;
      if (buffer.type === "alternate") return true; // nano, less, top
      let at = buffer.baseY + buffer.cursorY;
      while (at > 0 && buffer.getLine(at)?.isWrapped) at--;
      const line = buffer.getLine(at)?.translateToString(true) ?? "";
      return !/^\S+@\S+:.*[$#]/.test(line) && !(line === "" && at === 0) && !line.startsWith("Your saved machine");
    },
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

// The device panel: the screens of devices in a lab, such as a pump or a monitor. Each screen is
// what a program on that machine prints, so it shows only what the machine itself knows. The page
// reads it over its own line to the machine, never over the lab network. See docs/writing-labs.md.
import { h } from "./dom.js";

const LEVELS = ["ok", "warning", "alarm", "off"];
const text = (value, most) => String(value ?? "").slice(0, most);

// The student may have changed the program or its files, so nothing in the answer is trusted: it is
// only ever shown as text. Returns null for something that is not a screen.
export function parseScreen(output) {
  let screen;
  try { screen = JSON.parse(output); } catch { return null; }
  if (!screen || typeof screen !== "object") return null;
  return {
    level: LEVELS.includes(screen.level) ? screen.level : "ok",
    headline: text(screen.headline, 80),
    fields: (Array.isArray(screen.fields) ? screen.fields : []).filter(Array.isArray).slice(0, 12).map(([name, value]) => [text(name, 40), text(value, 80)]),
    note: text(screen.note, 200),
    quiet: screen.quiet === true, // an alarm that makes no sound, because it was silenced
  };
}

// onChange({level, headline}): the most serious screen, for when the panel is folded
export function createPanel(session, screens, onChange) {
  const cards = screens.map((spec) => {
    const headline = h("p.headline", { role: "status" });
    const fields = h("dl");
    const note = h("p.devicenote");
    const message = h("p.devicenote", { role: "status" });
    const buttons = (spec.buttons ?? []).map((b) => h("button", {
      type: "button", disabled: true,
      onclick: async () => {
        message.textContent = "";
        const result = await session.poll(spec.on, b.run);
        if (result && result.code !== 0) message.textContent = result.output.trim().split("\n").pop() || "That did not work.";
        update(card);
      },
    }, b.label));
    const element = h("section.device", { "aria-label": spec.title }, h("h2", {}, spec.title), headline, buttons.length ? h("div.row", {}, buttons) : null, message, fields, note);
    const card = { spec, element, headline, fields, note, buttons, last: "", sounding: false };
    return card;
  });

  function draw(card, screen) {
    for (const b of card.buttons) b.disabled = screen.level === "off";
    const now = JSON.stringify(screen);
    if (now === card.last) return;
    card.last = now;
    card.sounding = screen.level === "alarm" && !screen.quiet;
    card.element.dataset.level = card.level = screen.level;
    card.title = screen.headline;
    const worst = ["alarm", "warning", "off", "ok"].map((l) => cards.find((c) => c.level === l)).find(Boolean);
    onChange({ level: worst.level, headline: worst.title });
    // Only a changed headline is written, so that a screen reader reads it out once.
    if (card.headline.textContent !== screen.headline) card.headline.textContent = screen.headline;
    card.fields.replaceChildren(...screen.fields.map(([name, value]) => h("div", {}, h("dt", {}, name), h("dd", {}, value))));
    card.note.textContent = screen.note;
  }

  const blank = (headline) => ({ level: "off", headline, fields: [], note: "" });
  async function update(card) {
    const { status } = session.machines.get(card.spec.on);
    if (status !== "ready") return draw(card, blank(status === "off" ? "Turned off" : status === "failed" ? "Stopped working" : "Starting…"));
    const result = await session.poll(card.spec.on, card.spec.read);
    if (!result || result.noReply) return; // the machine is being saved or restarted: keep what is shown
    draw(card, (result.code === 0 && parseScreen(result.output)) || blank("The screen is blank"));
  }

  // One request at a time for each screen, and none while the page is in the background.
  async function follow(card) {
    for (;;) {
      if (!document.hidden) await update(card).catch(console.error);
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }

  let audio = null;
  const sound = h("input", { type: "checkbox", onchange: () => { audio ??= new AudioContext(); if (sound.checked) audio.resume(); } });
  function beep() {
    if (!sound.checked || !cards.some((c) => c.sounding)) return;
    const tone = audio.createOscillator(), volume = audio.createGain();
    tone.frequency.value = 660;
    volume.gain.value = 0.06;
    tone.connect(volume).connect(audio.destination);
    tone.start();
    tone.stop(audio.currentTime + 0.18);
  }

  const element = h("div.devices", { role: "group", "aria-label": "Device screens" }, h("div.screens", {}, cards.map((c) => c.element)));
  return { element, sound: h("label.option", {}, sound, " Sound for alarms"), start() { cards.forEach(follow); setInterval(beep, 1500); } };
}

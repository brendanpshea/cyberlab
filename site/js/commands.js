// The command boxes in the instructions. Beginners click them and expect something to happen, so
// each box has a Copy button, and a click on a command puts the cursor back where the student types. A
// command is never typed or run for the student.
import { h } from "./dom.js";

// The last text copied here, for the Paste button on phones: it then needs no permission.
export let copied = "";

export function commandBoxes(guide, { focusTerminal, say }) {
  for (const box of guide.querySelectorAll(".markdown pre")) {
    if (box.querySelector(".language-text")) continue; // a drawing, or what a program prints
    const button = h("button.copy", {
      type: "button", title: "Copy this text",
      onclick: async () => {
        const text = box.textContent.trimEnd();
        try {
          await navigator.clipboard.writeText(text);
          copied = text;
          button.textContent = "Copied";
          say(matchMedia("(pointer: coarse)").matches ? "Copied. Press Paste under the terminal." : "Copied. Paste it with Ctrl+V.");
          setTimeout(() => { button.textContent = "Copy"; }, 2000);
        } catch {
          say("The browser did not allow copying. Select the text and copy it yourself.");
        }
        focusTerminal();
      },
    }, "Copy");
    const frame = h("div.command");
    box.replaceWith(frame);
    frame.append(box, button);
  }
  guide.addEventListener("click", (event) => {
    // Someone who selects text wants to keep the selection.
    if (event.target.closest("code, pre") && !event.target.closest("label, summary, a, button") && !String(getSelection())) focusTerminal();
  });
}

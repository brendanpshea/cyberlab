import { marked } from "../vendor/marked.mjs";

// h("button.primary", {onclick}, "Start") builds an element. Text is never read as HTML.
export function h(spec, props = {}, ...children) {
  const [tag, ...classes] = spec.split(".");
  const element = document.createElement(tag || "div");
  if (classes.length) element.className = classes.join(" ");
  for (const [name, value] of Object.entries(props)) {
    if (name in element) element[name] = value;
    else element.setAttribute(name, value);
  }
  element.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return element;
}

// Only for text from lab files, which are part of the site.
export function markdown(text) {
  const element = h("div.markdown");
  element.innerHTML = marked.parse(text ?? "");
  return element;
}

import * as yaml from "../vendor/js-yaml.mjs";
import { h } from "./dom.js";
import { getStudent, loadProgress } from "./store.js";

const app = document.getElementById("app");
export const readYaml = async (name) => {
  let response;
  for (const wait of [1000, 3000, 0]) { // the host is sometimes unavailable for a moment
    response = await fetch(`labs/${name}.yaml`, { cache: "no-cache" });
    if (response.status < 500 || !wait) break;
    await new Promise((resolve) => setTimeout(resolve, wait));
  }
  if (response.status === 404) throw new Error(`There is no lab called "${name}".`);
  if (!response.ok) throw new Error("The site is not responding right now. Wait a minute, then reload this page.");
  return yaml.load(await response.text());
};

async function showHome() {
  const names = await readYaml("index");
  const labs = await Promise.all(names.map(async (id) => ({ id, ...(await readYaml(id)) })));
  const courses = [...new Set(labs.map((l) => l.course ?? "General"))];
  const student = getStudent();

  const card = (lab) => {
    const done = student ? loadProgress(lab.id, student)?.tasks.filter((t) => t.passed).length : 0;
    const machines = Object.keys(lab.machines).length;
    return h("a.card", { href: `?lab=${encodeURIComponent(lab.id)}` },
      h("h3", {}, lab.title),
      h("p", {}, lab.summary ?? ""),
      h("p.facts", {}, `${lab.level ?? "Any level"} · ${lab.minutes ?? "?"} min · ${machines} machine${machines === 1 ? "" : "s"}`,
        done ? h("span.done", {}, done === lab.tasks.length ? "Complete" : `${done} of ${lab.tasks.length} tasks done`) : null));
  };
  app.replaceChildren(h("main.home", {},
    h("header", {}, h("h1", {}, "CyberLab"),
      h("p", {}, "Practice on real Linux machines and networks. Everything runs inside this browser tab, cut off from the internet, so nothing you do here can harm a real computer.")),
    courses.map((course) => h("section", {}, h("h2", {}, course),
      h("div.cards", {}, labs.filter((l) => (l.course ?? "General") === course).map(card)))),
    h("footer", {}, h("a", { href: "grade.html" }, "For teachers: read lab reports"))));
}

try {
  const lab = new URLSearchParams(location.search).get("lab");
  if (lab && /^[\w-]+$/.test(lab)) {
    const { showLab } = await import("./lab-page.js");
    await showLab(app, lab, await readYaml(lab));
  } else await showHome();
} catch (error) {
  console.error(error);
  app.replaceChildren(h("main.home", {}, h("h1", {}, "Something went wrong"), h("p", {}, error.message), h("p", {}, h("a", { href: "./" }, "Back to all labs"))));
}

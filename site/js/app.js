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

// index.yaml lists the courses. A lab entry is a name, or {lab: name, week: 3}.
const entry = (item) => (typeof item === "string" ? { lab: item } : item);
const labHref = (course, id) => `?course=${encodeURIComponent(course)}&lab=${encodeURIComponent(id)}`;
const tasksDone = (id, student) => (student ? loadProgress(id, student)?.tasks.filter((t) => t.passed).length ?? 0 : 0);
const page = (...children) => app.replaceChildren(h("main.home", {}, children));
const footer = () => h("footer", {}, h("a", { href: "grade.html" }, "For teachers: read lab reports"));

async function showHome() {
  const courses = await readYaml("index");
  const student = getStudent();
  const card = (course) => {
    const started = course.labs.filter((item) => tasksDone(entry(item).lab, student)).length;
    return h("a.card", { href: `?course=${encodeURIComponent(course.id)}` },
      h("p.code", {}, course.code ?? ""),
      h("h2", {}, course.title),
      h("p", {}, course.about ?? ""),
      h("p.facts", {}, `${course.labs.length} lab${course.labs.length === 1 ? "" : "s"}`,
        started ? h("span.done", {}, `${started} started`) : null));
  };
  page(
    h("header", {}, h("h1", {}, "CyberLab"),
      h("p", {}, "Practice on real Linux machines and networks. Everything runs inside this browser tab, cut off from the internet, so nothing you do here can harm a real computer.")),
    h("section", {}, h("div.cards", {}, courses.map(card))),
    footer());
}

async function showCourse(id) {
  const course = (await readYaml("index")).find((c) => c.id === id);
  if (!course) throw new Error(`There is no course called "${id}".`);
  const student = getStudent();
  const labs = await Promise.all(course.labs.map(entry).map(async (item) => ({ ...item, id: item.lab, ...(await readYaml(item.lab)) })));
  const row = (lab) => {
    const done = tasksDone(lab.id, student);
    const machines = Object.keys(lab.machines).length;
    return h("li", {}, h("a.card", { href: labHref(course.id, lab.id) },
      lab.week ? h("p.code", {}, `Week ${lab.week}`) : null,
      h("h3", {}, lab.title),
      h("p", {}, lab.summary ?? ""),
      h("p.facts", {}, `${lab.level ?? "Any level"} · ${lab.minutes ?? "?"} min · ${machines} machine${machines === 1 ? "" : "s"}`,
        done ? h("span.done", {}, done === lab.tasks.length ? "Complete" : `${done} of ${lab.tasks.length} tasks done`) : null)));
  };
  document.title = `${course.title} · CyberLab`;
  page(
    h("header", {}, h("a", { href: "./" }, "← All courses"),
      h("p.code", {}, course.code ?? ""), h("h1", {}, course.title), h("p", {}, course.about ?? "")),
    h("ol.labs", {}, labs.map(row)),
    footer());
}

try {
  const query = new URLSearchParams(location.search);
  const lab = query.get("lab"), course = query.get("course");
  if (lab && /^[\w-]+$/.test(lab)) {
    const { showLab } = await import("./lab-page.js");
    await showLab(app, lab, await readYaml(lab));
  } else if (course) await showCourse(course);
  else await showHome();
} catch (error) {
  console.error(error);
  app.replaceChildren(h("main.home", {}, h("h1", {}, "Something went wrong"), h("p", {}, error.message), h("p", {}, h("a", { href: "./" }, "Back to the courses"))));
}

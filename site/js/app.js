import * as yaml from "../vendor/js-yaml.mjs";
import { h } from "./dom.js";
import { fetchImage, TOO_OLD } from "./browser-vm.js";
import { getStudent, loadProgress, setStudent } from "./store.js";
import { getAccount, sync } from "./sync.js";

const app = document.getElementById("app");
export const readYaml = async (name, folder = "labs") => {
  let response;
  for (const wait of [1000, 3000, 0]) { // the host is sometimes unavailable for a moment
    response = await fetch(`${folder}/${name}.yaml`, { cache: "no-cache" });
    if (response.status < 500 || !wait) break;
    await new Promise((resolve) => setTimeout(resolve, wait));
  }
  if (response.status === 404) throw new Error(folder === "labs" ? `There is no lab called "${name}".` : "The steps of your finished tasks could not be found, so nothing was changed. Try again later, or choose Start over.");
  if (!response.ok) throw new Error("The site is not responding right now. Wait a minute, then reload this page.");
  return yaml.load(await response.text());
};

// index.yaml lists the courses. A lab entry is a name, or {lab: name, week: 3}.
const entry = (item) => (typeof item === "string" ? { lab: item } : item);
const labHref = (course, id) => `?course=${encodeURIComponent(course)}&lab=${encodeURIComponent(id)}`;
const tasksDone = (id, student) => (student ? loadProgress(id, student)?.tasks.filter((t) => t.passed).length ?? 0 : 0);
const page = (...children) => app.replaceChildren(h("main.home", {}, children));
const footer = () => h("footer", {}, h("a", { href: "grade.html" }, "For teachers: read lab reports"), " · ", h("a", { href: "privacy.html" }, "Privacy"),
  h("p", {}, "CyberLab is made and maintained by Brendan Shea."));

// Drawings are fixed text from this file, never from a lab or a student.
const DRAWINGS = {
  linux: '<path d="M5 8l5 4-5 4M12 17h7"/>',
  networking: '<circle cx="12" cy="5" r="2.2"/><circle cx="5" cy="18" r="2.2"/><circle cx="19" cy="18" r="2.2"/><path d="M11 7l-5 9M13 7l5 9M7.5 18h9"/>',
  security: '<path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/><path d="M9 12l2.2 2.2L15.5 10"/>',
  other: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4 9h16"/>',
};
function drawing(name) {
  const box = h("span.drawing", { "aria-hidden": "true" });
  box.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${DRAWINGS[name] ?? DRAWINGS.other}</svg>`;
  return box;
}

// A picture of a lab, so a new visitor sees at once what they will be doing.
function terminalPicture() {
  const line = (prompt, text) => h("div", {}, prompt ? h("span.who", {}, "student@client") : null, prompt ? h("span.dim", {}, ":~$ ") : null, text);
  return h("div.screen", { "aria-hidden": "true" },
    h("div.screenbar", {}, h("span.tab.on", {}, h("i"), "client"), h("span.tab", {}, h("i"), "server")),
    h("div.screentext", {},
      line(true, "ping -c 2 server"),
      line(false, h("span.dim", {}, "64 bytes from 10.0.0.10: seq=1 ttl=64")),
      line(false, h("span.dim", {}, "64 bytes from 10.0.0.10: seq=2 ttl=64")),
      line(true, "curl http://server:8080"),
      line(false, h("span.dim", {}, "<h1>hello</h1>")),
      line(true, h("span.cursor"))),
    h("div.screenpass", {}, "✓ Task 2: Reach the server"));
}

const accountLink = () => h("a.signin", { href: `account.html${location.search ? `?back=${encodeURIComponent(location.search)}` : ""}` }, getAccount() ? `Signed in as ${getAccount().name}` : "Sign in");

// A small file with the progress of every lab: a backup, and a way to another computer.
function backup() {
  const message = h("span.muted", { role: "status" });
  const file = h("input", { type: "file", accept: ".json,application/json", hidden: true,
    onchange: async () => {
      const chosen = file.files[0];
      file.value = "";
      if (!chosen) return;
      try {
        const { importProgress } = await import("./transfer.js");
        const got = await importProgress(chosen, getStudent());
        setStudent(got.student);
        message.textContent = got.labs ? `Restored ${got.labs} lab${got.labs === 1 ? "" : "s"} for ${got.student}. Reload the page to see them.` : "Nothing to restore: this browser already has as much progress as the file.";
      } catch (error) {
        console.error(error);
        message.textContent = error.message;
      }
    } });
  const save = async () => {
    const { exportProgress, download } = await import("./transfer.js");
    const made = getStudent() && await exportProgress(getStudent());
    if (!made) { message.textContent = "There is no progress in this browser yet."; return; }
    download(made.blob, made.name);
    message.textContent = "Backup downloaded.";
  };
  return h("section.backup", { "aria-label": "Your progress" }, h("h2.label", {}, "Your progress"),
    h("p", {}, getAccount() ? "Your progress is kept in your account and in this browser." : ["Your progress is kept in this browser only. ", h("a", { href: "account.html" }, "Sign in with Google"), " to have it on every computer you use."], " A backup file holds which tasks you finished in every lab. To move the machines of one lab as well, use Export inside that lab."),
    h("p", {}, h("button", { onclick: save }, "Back up my progress"), " ", h("button", { onclick: () => file.click() }, "Restore from a backup"), file, " ", message));
}

async function showHome() {
  const courses = await readYaml("index");
  const student = getStudent();
  const labCount = new Set(courses.flatMap((c) => c.labs.map((item) => entry(item).lab))).size;
  const card = (course) => {
    const started = course.labs.filter((item) => tasksDone(entry(item).lab, student)).length;
    const share = Math.round((started / course.labs.length) * 100);
    return h(`a.card.course.${DRAWINGS[course.id] ? course.id : "other"}`, { href: `?course=${encodeURIComponent(course.id)}` },
      drawing(course.id),
      h("h2", {}, course.title),
      h("p", {}, course.about ?? ""),
      started ? h("div.meter", { role: "img", "aria-label": `${started} of ${course.labs.length} labs started` }, h("i", { style: `width:${share}%` })) : null,
      h("p.facts", {}, `${course.labs.length} lab${course.labs.length === 1 ? "" : "s"}${started ? ` · ${started} started` : ""}`,
        h("span.go", {}, "Open course →")));
  };
  const step = (number, title, text) => h("li", {}, h("span.number", {}, number), h("h3", {}, title), h("p", {}, text));
  app.replaceChildren(h("main.front", {},
    h("header.hero", {}, accountLink(), h("div.inner", {},
      h("div.pitch", {},
        h("p.brand", {}, "CyberLab"),
        h("h1", {}, "Learn Linux, networks and security on real machines."),
        h("p", {}, "Every lab starts real Linux machines inside this browser tab. They are cut off from the internet, so nothing you do here can harm a real computer."),
        h("ul.points", {},
          h("li", {}, h("b", {}, String(labCount)), " labs"),
          h("li", {}, h("b", {}, String(courses.length)), " courses"),
          h("li", {}, h("b", {}, "0"), " things to install"))),
      terminalPicture())),
    h("div.home", {},
      TOO_OLD && h("p.oldbrowser", { role: "alert" }, TOO_OLD),
      h("section", { "aria-label": "Courses" }, h("h2.label", {}, "Choose your course"), h("div.cards", {}, courses.map(card))),
      h("section", { "aria-label": "How a lab works" }, h("h2.label", {}, "How a lab works"),
        h("ol.steps", {},
          step("1", "Start the machines", "Type your name and the lab starts one to four Linux machines, joined by their own small network."),
          step("2", "Do the tasks", "Work in the terminals as you would on a real server. A viewer shows the traffic between the machines."),
          step("3", "Check and hand in", "Press Check to test your work inside the machines, then download your report."))),
      backup(),
      footer())));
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
      lab.week ? h("p.week", {}, `Week ${lab.week}`) : null,
      h("h3", {}, lab.title),
      h("p", {}, lab.summary ?? ""),
      h("p.facts", {}, `${lab.level ?? "Any level"} · ${lab.minutes ?? "?"} min · ${machines} machine${machines === 1 ? "" : "s"}`,
        done ? h("span.done", {}, done === lab.tasks.length ? "Complete" : `${done} of ${lab.tasks.length} tasks done`) : null)));
  };
  document.title = `${course.title} · CyberLab`;
  const started = labs.filter((l) => tasksDone(l.id, student)).length;
  const finished = labs.filter((l) => tasksDone(l.id, student) === l.tasks.length).length;
  const minutes = labs.reduce((sum, l) => sum + (Number(l.minutes) || 0), 0);
  const tone = DRAWINGS[course.id] ? course.id : "other";
  app.replaceChildren(h(`main.front.coursepage.${tone}`, {},
    h("header.coursehead", {}, accountLink(), h("div.inner", {},
      h("a.back", { href: "./" }, "← All courses"),
      h("div.titlerow", {}, drawing(course.id),
        h("div", {}, h("h1", {}, course.title), h("p.about", {}, course.about ?? ""))),
      h("ul.points", {},
        h("li", {}, h("b", {}, String(labs.length)), " labs"),
        minutes ? h("li", {}, h("b", {}, `about ${Math.round(minutes / 60)}`), " hours in all") : null,
        h("li", {}, h("b", {}, String(finished)), " finished"),
        started > finished ? h("li", {}, h("b", {}, String(started - finished)), " in progress" ) : null),
      started ? h("div.meter", { role: "img", "aria-label": `${finished} of ${labs.length} labs finished, ${started} started` }, h("i", { style: `width:${Math.round((started / labs.length) * 100)}%` })) : null)),
    h("div.home", {},
      course.outcomes?.length ? h("section.outcomes", { "aria-labelledby": "outcomes" },
        h("h2.label", { id: "outcomes" }, "What you will be able to do"),
        h("ul", {}, course.outcomes.map((text) => h("li", {}, text)))) : null,
      h("section", { "aria-labelledby": "lablist" }, h("h2.label", { id: "lablist" }, "The labs"), h("ol.labs", {}, labs.map(row))),
      footer())));
  // Someone who opens a course is likely to open a lab, so get the machines most of its labs use.
  const uses = (image) => labs.filter((l) => (l.image ?? "alpine") === image).length;
  const [likely] = [...new Set(labs.map((l) => l.image ?? "alpine"))].sort((a, b) => uses(b) - uses(a));
  if (likely) fetchImage(likely).catch(() => {});
}

try {
  const query = new URLSearchParams(location.search);
  const lab = query.get("lab"), course = query.get("course");
  if (lab && /^[\w-]+$/.test(lab)) {
    const { showLab } = await import("./lab-page.js");
    await showLab(app, lab, await readYaml(lab), readYaml);
  } else {
    const show = () => (course ? showCourse(course) : showHome());
    await show();
    // Shown at once with what this browser knows, and again if the account knows more.
    if (getAccount()) sync().then(({ changed }) => changed && show()).catch(console.error);
  }
} catch (error) {
  console.error(error);
  app.replaceChildren(h("main.home", {}, h("h1", {}, "Something went wrong"), h("p", {}, error.message), h("p", {}, h("a", { href: "./" }, "Back to the courses"))));
}

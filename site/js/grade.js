import { h } from "./dom.js";
import { readReport } from "./report.js";

const reports = [];
const results = document.getElementById("results");
const drop = document.getElementById("drop");

// Time spent, up to the last finished task: the time between things the student did (commands typed,
// tasks finished). A pause of more than 30 minutes counts as time away.
const PAUSE = 30 * 60000;
const minutes = (r) => {
  const last = Math.max(0, ...r.tasks.map((t) => t.passed ?? 0));
  if (!last) return null;
  const times = [r.started, last, ...r.tasks.map((t) => t.passed), ...r.commands.map((c) => c.time)].filter((t) => t >= r.started && t <= last).sort((a, b) => a - b);
  const active = times.reduce((sum, t, i) => { const gap = i ? t - times[i - 1] : 0; return sum + (gap > PAUSE ? 0 : gap); }, 0);
  return Math.max(1, Math.round(active / 60000));
};

function notes(r) {
  if (r.error) return [r.error];
  const list = [];
  if (!r.intact) list.push("The file was changed after it was downloaded.");
  const twins = reports.filter((o) => o !== r && o.session === r.session);
  if (twins.some((o) => o.student.toLowerCase() !== r.student.toLowerCase())) list.push(`Same lab session as ${twins.map((o) => o.student).join(", ")}.`);
  else if (twins.length) list.push("Another report from the same session was added.");
  if (r.browsers > 1) list.push(`Tasks were passed in ${r.browsers} different browsers. The commands are only those from the last one.`);
  if (r.caughtUp) list.push(`Went on with new machines on ${new Date(r.caughtUp.time).toLocaleDateString()}. The site did task${r.caughtUp.tasks.length === 1 ? "" : "s"} ${r.caughtUp.tasks.join(", ")} again there, so the student's own commands for ${r.caughtUp.tasks.length === 1 ? "it" : "them"} are not in the list.`);
  if (r.imported) list.push(`Continued from a file on ${new Date(r.imported).toLocaleDateString()} (work moved from another computer).`);
  if (r.earned && !r.commands.length) list.push("No commands were recorded.");
  const toRead = r.tasks.flatMap((t) => t.questions ?? []).filter((q) => q.read && q.answer).length;
  if (toRead) list.push(`${toRead} written answer${toRead === 1 ? "" : "s"} to read.`);
  if (r.earned === r.total && minutes(r) < 2) list.push("Finished in under 2 minutes.");
  return list;
}

function show() {
  reports.sort((a, b) => (a.title ?? "").localeCompare(b.title ?? "") || (a.student ?? "").localeCompare(b.student ?? ""));
  results.replaceChildren(
    h("p", {}, h("button.primary", { onclick: downloadCsv }, "Download as CSV"), " ", h("button", { onclick: () => { reports.length = 0; results.replaceChildren(); } }, "Clear")),
    h("table.reports", {},
      h("thead", {}, h("tr", {}, ["Student", "Lab", "Points", "Active minutes", "Checks used", "Hints", "Notes"].map((t) => h("th", { title: t === "Active minutes" ? "Pauses of more than 30 minutes are left out" : "" }, t)))),
      h("tbody", {}, reports.map((r) => r.error
        ? h("tr", {}, h("td", { colSpan: 6 }, r.file), h("td.warn", {}, r.error))
        : h("tr", {},
          h("td", {}, h("details", {}, h("summary", {}, r.student),
            h("ol", {}, r.tasks.map((t) => h("li", {}, `${t.title}: ${t.passed ? new Date(t.passed).toLocaleString() : "not done"}`,
              t.questions && h("dl.answers", {}, t.questions.flatMap((q) => [
                h("dt", {}, q.ask.trim(), q.read ? h("span.warn", {}, " (read this)") : null),
                h("dd", {}, [q.answer ?? "(no answer)"].flat().join(", "))]))))),
            h("div.commands", {}, r.commands.map((c) => `${c.time ? new Date(c.time).toLocaleTimeString() : ""} ${c.user}@${c.machine}: ${c.command}`).join("\n") || "No commands recorded."))),
          h("td", {}, r.title), h("td", {}, `${r.earned} / ${r.total}`), h("td", {}, minutes(r) ?? "–"),
          h("td", {}, r.tasks.reduce((n, t) => n + t.attempts, 0)), h("td", {}, r.tasks.filter((t) => t.hint).length),
          h("td.warn", {}, notes(r).join(" ")))))));
}

function downloadCsv() {
  // A leading quote stops spreadsheets from running a student-supplied formula.
  const cell = (v) => `"${String(v ?? "").replace(/^([=+\-@\t\r])/, "'$1").replaceAll('"', '""')}"`;
  const rows = [["Student", "Lab", "Points", "Possible", "Active minutes", "Checks used", "Hints", "Finished", "Notes"],
    ...reports.filter((r) => !r.error).map((r) => [r.student, r.title, r.earned, r.total, minutes(r), r.tasks.reduce((n, t) => n + t.attempts, 0),
      r.tasks.filter((t) => t.hint).length, new Date(r.finished).toISOString(), notes(r).join(" ")])];
  const url = URL.createObjectURL(new Blob(["\ufeff" + rows.map((r) => r.map(cell).join(",")).join("\r\n")], { type: "text/csv" }));
  h("a", { href: url, download: "cyberlab-reports.csv" }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

async function add(files) {
  for (const file of files) {
    try { reports.push({ file: file.name, ...(await readReport(await file.text())) }); }
    catch { reports.push({ file: file.name, error: "This is not a CyberLab report." }); }
  }
  show();
}

document.getElementById("files").onchange = (e) => { add([...e.target.files]); e.target.value = ""; };
drop.ondragover = (e) => { e.preventDefault(); drop.classList.add("over"); };
drop.ondragleave = () => drop.classList.remove("over");
drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove("over"); add([...e.dataTransfer.files]); };

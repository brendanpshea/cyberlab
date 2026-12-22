// Runs a lab without a browser: every task must fail at first and pass once solved.
//   node tools/test-lab.mjs LAB_NAME [LAB_NAME...]   (or --all)
//   --seed NAME   use another student's values      --shell MACHINE "COMMAND"   run one command and stop
//   --engine v86   run on the old v86 engine (the default is unkernel, as on the site)
import fs from "node:fs";
import path from "node:path";
import * as yaml from "js-yaml";
import { chooseEngine } from "./engine.mjs";
import { fill, prepareLab } from "../site/js/lab.js";
import { Session } from "../site/js/session.js";
import { parseScreen } from "../site/js/panel.js";

const ROOT = path.resolve(import.meta.dirname, "..");
const args = process.argv.slice(2);
const option = (name, count) => { const i = args.indexOf(name); return i < 0 ? null : args.splice(i, count + 1).slice(1); };
const seed = option("--seed", 1)?.[0] ?? "test student";
const shell = option("--shell", 2);
const startVm = await chooseEngine(args);
const read = (file) => yaml.load(fs.readFileSync(path.join(ROOT, file), "utf8"));
const everyLab = () => [...new Set(read("site/labs/index.yaml").flatMap((course) => course.labs.map((item) => item.lab ?? item)))];
const names = option("--all", 0) ? everyLab() : args;
if (!names.length) { console.error("Usage: node tools/test-lab.mjs LAB_NAME"); process.exit(2); }

// A step is a command ({on, run, as}), the answers to the task's questions ({answers: [...]}),
// or a cable ({unplug: "MACHINE eth1"} or {plug: "MACHINE eth1"}).
async function solve(session, steps, vars, answers) {
  for (const step of steps ?? []) {
    if (step.answers) { answers.push(...fill(step.answers, vars)); continue; }
    if (step.unplug || step.plug) { session.setLink(...(step.unplug ?? step.plug).split(" "), !step.unplug); continue; }
    const script = fill(step.run, vars);
    const user = step.as ?? "student";
    const r = await session.machines.get(step.on).agent.run(
      `cat > /tmp/.step <<'STEP_EOF'\n${script}\nSTEP_EOF\nchmod 644 /tmp/.step; su - ${user} -c 'bash -l /tmp/.step'; rc=$?; rm -f /tmp/.step; exit $rc`, step.timeout ?? 60);
    if (r.code !== 0) console.log(`    solution step on ${step.on} exited ${r.code}: ${r.output.trim()}`);
  }
}

// process.exit() can crash Node on Windows while files are still being read.
const finish = (code) => setTimeout(() => process.reallyExit(code), 200);

let failures = 0;
for (const name of names) {
  const t0 = Date.now();
  const seconds = () => `${((Date.now() - t0) / 1000).toFixed(1)}s`;
  const bad = (text) => { failures++; console.log(`  FAIL ${text}`); };
  console.log(`\n${name}`);
  const lab = prepareLab(read(`site/labs/${name}.yaml`), name, seed);
  const session = new Session(lab, startVm(lab));
  session.addEventListener("problem", (e) => bad(`${e.detail.machine}: ${e.detail.message}`));
  await session.start();
  console.log(`  ready after ${seconds()}, values ${JSON.stringify(lab.vars)}`);
  for (const s of lab.panel ?? []) {
    const r = await session.poll(s.on, s.read);
    if (r?.code !== 0 || !parseScreen(r.output)) bad(`the panel cannot show "${s.title}": ${r?.output.trim()}`);
  }
  if (shell) {
    const r = await session.machines.get(shell[0]).agent.run(shell[1], 60);
    console.log(r.output + `[exit ${r.code}]`);
    session.destroy();
    continue;
  }
  const solutionFile = `solutions/${name}.yaml`;
  const solution = fs.existsSync(path.join(ROOT, solutionFile)) ? read(solutionFile) : null;
  if (!solution) bad(`no ${solutionFile}`);
  if (solution && solution.length !== lab.tasks.length) bad(`${solutionFile} has ${solution.length} entries for ${lab.tasks.length} tasks`);

  for (const [i, task] of lab.tasks.entries()) {
    const r = await session.checkTask(i);
    if (r.passed) bad(`task ${i + 1} passes before the student does anything`);
    else console.log(`  task ${i + 1} not done yet, as expected: ${r.message || "(no message)"}`);
  }
  const answers = [];
  for (const [i, task] of lab.tasks.entries()) {
    if (!solution) break;
    answers[i] = [];
    await solve(session, solution[i], lab.vars, answers[i]);
    const at = Date.now();
    const r = await session.checkTask(i, answers[i]);
    if (r.passed) console.log(`  ok   task ${i + 1}: ${task.title} (check took ${((Date.now() - at) / 1000).toFixed(1)}s)`);
    else bad(`task ${i + 1} (${task.title}) still fails after its solution: ${r.message}`);
  }
  // Later steps must not undo earlier tasks.
  if (solution) for (const [i] of lab.tasks.entries()) {
    const r = await session.checkTask(i, answers[i]);
    if (!r.passed) bad(`task ${i + 1} no longer passes at the end: ${r.message}`);
  }
  console.log(`  finished in ${seconds()}`);
  session.destroy();
}
console.log(failures ? `\n${failures} problem(s)` : "\nAll good");
finish(failures ? 1 : 0);

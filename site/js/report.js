// Lab reports. The signature catches edited files, but anyone who reads this code could forge
// one: the checks run on the student's computer. Treat reports as evidence, not proof.
import { isAutomatic } from "./lab.js";

const KEY = "cyberlab-report-v1";

export async function sign(body) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(KEY), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(JSON.stringify(body))));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function makeReport({ student, lab, progress, commands }) {
  const body = {
    student, lab: lab.id, title: lab.title, session: progress.session, values: lab.vars,
    started: progress.started, finished: Date.now(),
    // In how many browsers tasks were passed: the commands are only those of this one.
    browsers: new Set(progress.tasks.map((t) => t.device).filter(Boolean)).size || 1,
    // The work went on with new machines, on which the site did these tasks again (session.js).
    ...(progress.caughtUp && { caughtUp: progress.caughtUp }),
    // Set when the progress came from a file made on another computer (transfer.js).
    ...(progress.imported && { imported: progress.imported }),
    tasks: lab.tasks.map((task, i) => ({
      title: task.title, points: task.points, attempts: 0, hint: false, passed: null, ...progress.tasks[i],
      // Written questions with what the student wrote; "read" ones are for the teacher to mark.
      ...(task.questions.length && {
        questions: task.questions.map((q, j) => ({ ask: q.ask, answer: progress.tasks[i].answers?.[j] ?? null, read: !isAutomatic(q) })),
      }),
    })),
    commands,
  };
  return { body, signature: await sign(body) };
}

export async function readReport(text) {
  const { body, signature } = JSON.parse(text);
  if (!body?.lab || !Array.isArray(body.tasks)) throw new Error("This is not a CyberLab report.");
  const total = body.tasks.reduce((sum, t) => sum + t.points, 0);
  const earned = body.tasks.reduce((sum, t) => sum + (t.passed ? t.points : 0), 0);
  return { ...body, total, earned, intact: signature === await sign(body) };
}

// Collects commands with their times from the shell history of one machine.
export const historyScript = `for u in student root; do
  f=$([ $u = root ] && echo /root/.bash_history || echo /home/$u/.bash_history)
  [ -f "$f" ] && awk -v u=$u '/^#[0-9]+$/ {t=substr($0,2); next} {print t "\\t" u "\\t" $0; t=""}' "$f"
done | tail -n 500; true`;

export function parseHistory(machine, output) {
  return output.split("\n").filter(Boolean).map((line) => {
    const [time, user, ...command] = line.split("\t");
    return { machine, user, time: Number(time) * 1000 || null, command: command.join("\t") };
  });
}

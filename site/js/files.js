// Reads and writes files on a machine for the file editor, through the agent that runs the checks.
// Everything is done as the student, or with the student's sudo when asked, so the editor can do
// no more than the student could do in a terminal.
import { toBase64 } from "./agent.js";

export const MAX_BYTES = 48000; // the agent returns at most 64 KB of output

// Runs a bash script as student, or as root through the student's sudo.
export function asStudent(agent, script, sudo, timeout = 30) {
  return agent.run(`f=$(mktemp /tmp/.edit.XXXXXX); chmod 644 "$f"
printf %s '${toBase64(script)}' | base64 -d > "$f"
su student -s /bin/bash -c "cd; ${sudo ? "sudo -n " : ""}bash $f" 2>&1; rc=$?; rm -f "$f"; exit $rc`, timeout);
}

const head = (path) => `p=$(printf %s '${toBase64(path.trim())}' | base64 -d)
case $p in "~"*) p=/home/student\${p#"~"};; /*) ;; *) p=/home/student/$p;; esac
sum() { md5sum < "$p" | cut -d' ' -f1; }
`;

// Resolves to one of:
//   {kind: "folder", path, entries: ["name", "folder/"]}
//   {kind: "file", path, text, version, owner, mode, writable}
//   {kind: "new", path}              the file does not exist yet, but its folder does
//   {kind: "error", message}
export async function open(agent, path, sudo = false) {
  const { code, output } = await asStudent(agent, `${head(path)}
if [ -d "$p" ]; then
  [ -r "$p" ] && [ -x "$p" ] || { echo "DENIED"; exit; }
  echo "FOLDER $(cd "$p" && pwd)"; ls -1Ap "$p" | head -400
elif [ -e "$p" ]; then
  [ -f "$p" ] || { echo "ERROR This is not an ordinary file, so it cannot be edited here."; exit; }
  [ -r "$p" ] || { echo "DENIED"; exit; }
  [ "$(stat -c %s "$p")" -le ${MAX_BYTES} ] || { echo "ERROR This file is too large to edit here. Use less, grep or nano in the terminal."; exit; }
  [ ! -s "$p" ] || grep -qI '' "$p" || { echo "ERROR This is not a text file."; exit; }
  echo "FILE $(sum) $(stat -c '%U %a' "$p") $([ -w "$p" ] && echo yes || echo no) $(readlink -f "$p")"
  cat "$p"
elif [ -d "$(dirname "$p")" ]; then echo "NEW $p"
else echo "ERROR The folder $(dirname "$p") does not exist."; fi`, sudo);
  const [first, ...rest] = output.split("\n");
  const [word, ...words] = first.split(" ");
  if (word === "FOLDER") return { kind: "folder", path: words.join(" "), entries: rest.filter(Boolean) };
  if (word === "FILE") {
    const [version, owner, mode, writable, ...name] = words;
    return { kind: "file", path: name.join(" "), text: rest.join("\n"), version, owner, mode, writable: writable === "yes" };
  }
  if (word === "NEW") return { kind: "new", path: words.join(" ") };
  return { kind: "error", message: failure(word, words, code, sudo, "open") };
}

// version: what open() or an earlier save() returned, null for a new file, or "any" to overwrite
// whatever is there. Resolves to {kind: "saved", version}, {kind: "changed"} when the file is no
// longer what was opened, or {kind: "error", message}.
export async function save(agent, path, text, version, sudo = false) {
  if (text && !text.endsWith("\n")) text += "\n";
  if (new TextEncoder().encode(text).length > MAX_BYTES) return { kind: "error", message: "This is too much text to save from here." };
  const { code, output } = await asStudent(agent, `${head(path)}
want='${version ?? ""}'
if [ -e "$p" ] && [ "$want" != any ] && [ "$(sum 2>/dev/null)" != "$want" ]; then echo CHANGED; exit; fi
if (base64 -d > "$p") 2>/dev/null <<'END_OF_FILE'
${toBase64(text)}
END_OF_FILE
then echo "SAVED $(sum)"; else echo DENIED; fi`, sudo);
  const [word, ...words] = output.split("\n")[0].split(" ");
  if (word === "SAVED") return { kind: "saved", version: words[0] };
  if (word === "CHANGED") return { kind: "changed" };
  return { kind: "error", message: failure(word, words, code, sudo, "change") };
}

function failure(word, words, code, sudo, verb) {
  if (word === "ERROR") return words.join(" ");
  if (word === "DENIED") return `Permission denied: student may not ${verb} this. Turn on “Use sudo” to do it as the administrator.`;
  if (code === 124) return "The machine did not answer.";
  if (sudo) return "sudo did not work for student on this machine.";
  return "That did not work. Is the machine running?";
}

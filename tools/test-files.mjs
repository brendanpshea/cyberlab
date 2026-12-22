// Checks the file editor's reading and writing on a real machine.
//   node tools/test-files.mjs [NAME] [--engine v86]      NAME is alpine (the default) or debian
import assert from "node:assert/strict";
import { chooseEngine } from "./engine.mjs";
import { Agent } from "../site/js/agent.js";
import { open, save, MAX_BYTES } from "../site/js/files.js";

const args = process.argv.slice(2);
const startVm = await chooseEngine(args);
let vm, up;
const ready = new Promise((resolve) => { up = resolve; });
const agent = new Agent((bytes) => vm.serial(1, bytes));
vm = startVm({ image: args[0] ?? "alpine" })({}, (message) => {
  if (message.type === "ready") vm.run().then?.(up) ?? up();
  if (message.type === "serial" && message.port === 1) agent.receive(message.data);
});
await ready;
const sh = async (script) => (await agent.run(script, 30)).output.trim();
const test = async (name, body) => { await body(); console.log(`ok   ${name}`); };

await test("a folder lists its entries", async () => {
  const r = await open(agent, "/etc");
  assert.equal(r.kind, "folder"); assert.equal(r.path, "/etc");
  assert(r.entries.includes("passwd") && r.entries.includes("ssh/"));
});
await test("a path without a slash is in student's home", async () => {
  assert.deepEqual(await open(agent, "notes.txt"), { kind: "new", path: "/home/student/notes.txt" });
  assert.equal((await open(agent, "~")).path, "/home/student");
});
await test("a new file is created as student, with a final newline", async () => {
  const text = "first line\n  indented, with 'quotes', \"more\", $HOME, `ticks` and ünïcödé ✓\nEND_OF_FILE\nlast";
  const saved = await save(agent, "notes.txt", text, null);
  assert.equal(saved.kind, "saved");
  assert.equal(await sh("stat -c %U /home/student/notes.txt"), "student");
  const again = await open(agent, "~/notes.txt");
  assert.equal(again.text, text + "\n"); assert.equal(again.version, saved.version); assert.equal(again.writable, true);
});
await test("saving keeps the owner and mode of an existing file", async () => {
  await sh("install -o student -g users -m 750 /dev/null /home/student/run.sh");
  assert.equal((await save(agent, "run.sh", "#!/bin/bash\necho hi\n", "any")).kind, "saved");
  assert.equal(await sh("stat -c '%U %a' /home/student/run.sh; su student -c /home/student/run.sh"), "student 750\nhi");
});
await test("a change made in the terminal is noticed", async () => {
  const opened = await open(agent, "notes.txt");
  await sh("echo extra >> /home/student/notes.txt");
  assert.equal((await save(agent, "notes.txt", "mine\n", opened.version)).kind, "changed");
  assert.equal((await save(agent, "notes.txt", "mine\n", "any")).kind, "saved");
  assert.equal(await sh("cat /home/student/notes.txt"), "mine");
});
await test("student cannot read or change root's files without sudo", async () => {
  assert.match((await open(agent, "/etc/shadow")).message, /Permission denied/);
  const hosts = await open(agent, "/etc/hosts");
  assert.equal(hosts.writable, false);
  assert.match((await save(agent, "/etc/hosts", hosts.text + "# x\n", hosts.version)).message, /Permission denied/);
  assert.match((await save(agent, "/etc/new.conf", "x\n", null)).message, /Permission denied/);
});
await test("with sudo it can, and the file stays root's", async () => {
  const hosts = await open(agent, "/etc/hosts", true);
  assert.equal(hosts.writable, true);
  assert.equal((await save(agent, "/etc/hosts", hosts.text + "10.9.9.9 added-by-editor\n", hosts.version, true)).kind, "saved");
  assert.equal(await sh("grep -c added-by-editor /etc/hosts; stat -c '%U %a' /etc/hosts"), "1\nroot 644");
  assert.equal((await open(agent, "/etc/shadow", true)).kind, "file");
});
await test("sudo that student does not have is reported", async () => {
  await sh("mv /etc/sudoers.d/lab /root/lab.sudo 2>/dev/null || mv /etc/sudoers.d/student /root/lab.sudo");
  assert.match((await open(agent, "/etc/shadow", true)).message, /sudo did not work/);
  await sh("mv /root/lab.sudo /etc/sudoers.d/lab");
});
await test("large, binary and special files are refused", async () => {
  assert.match((await open(agent, "/bin/bash")).message, /not a text file|too large/);
  assert.match((await open(agent, "/dev/null")).message, /not an ordinary file/);
  assert.match((await open(agent, "/nowhere/x")).message, /does not exist/);
  await sh("head -c 60000 /dev/zero | tr '\\0' a > /home/student/big.txt");
  assert.match((await open(agent, "big.txt")).message, /too large/);
});
await test("a file of the largest size goes both ways", async () => {
  const text = ("0123456789abcdef".repeat(4).slice(0, 63) + "\n").repeat(MAX_BYTES / 64);
  const started = Date.now();
  assert.equal((await save(agent, "max.txt", text, null)).kind, "saved");
  assert.equal((await open(agent, "max.txt")).text, text);
  console.log(`     ${text.length} bytes saved and read back in ${((Date.now() - started) / 1000).toFixed(1)} s`);
});
await test("an empty file and odd names work", async () => {
  assert.equal((await save(agent, "my file's (copy).txt", "", null)).kind, "saved");
  assert.deepEqual((await open(agent, "my file's (copy).txt")).text, "");
});
console.log("all file tests passed");
process.exit(0);

// Reads a lab definition and fills in per-student values. See docs/writing-labs.md.

import { studentKey } from "./store.js";

export function hashSeed(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h;
}

function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// vars: {port: {min: 8000, max: 8999}, user: {pick: [alice, bob]}, flag: {token: 8}, name: fixed}
export function pickVars(vars = {}, seedText = "") {
  const out = {};
  for (const [name, rule] of Object.entries(vars)) {
    const next = random(hashSeed(`${seedText}/${name}`)); next();
    if (rule?.pick) out[name] = rule.pick[Math.floor(next() * rule.pick.length)];
    else if (rule?.token) out[name] = Array.from({ length: rule.token }, () => Math.floor(next() * 16).toString(16)).join("");
    else if (rule?.max !== undefined) out[name] = rule.min + Math.floor(next() * (rule.max - rule.min + 1));
    else out[name] = rule;
  }
  return out;
}

// Replaces {{name}}, {{name+1}} and {{name-1}} in every string.
export function fill(value, vars) {
  if (typeof value === "string") {
    return value.replace(/\{\{\s*(\w+)\s*(?:([+-])\s*(\d+)\s*)?\}\}/g, (_, name, sign, amount) => {
      if (!(name in vars)) throw new Error(`Unknown value {{${name}}} in lab`);
      return sign ? vars[name] + Number(sign + amount) : vars[name];
    });
  }
  if (Array.isArray(value)) return value.map((v) => fill(v, vars));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fill(v, vars)]));
  return value;
}

// data: the parsed YAML. seed: the student's name, so each student gets stable values.
export function prepareLab(data, id, seed = "") {
  const vars = pickVars(data.vars, `${id}/${studentKey(seed)}`);
  const { vars: _, ...rest } = data;
  const lab = { id, course: "General", image: "alpine", hosts: true, hubs: [], ...fill(rest, vars), vars };
  if (!lab.title || !lab.machines || !lab.tasks?.length) throw new Error(`Lab ${id} needs title, machines and tasks`);

  const networks = [];
  let mac = 0;
  lab.machines = Object.entries(lab.machines).map(([name, m]) => {
    m = m ?? {};
    // networks: {lan: 10.0.1.1/24, wan: 10.0.2.1/24} gives eth0 and eth1 in that order
    const cards = Object.entries(m.networks ?? { [m.network ?? "lan"]: m.ip ?? "none" });
    const nics = cards.map(([network, address], i) => {
      if (!networks.includes(network)) networks.push(network);
      mac++;
      return {
        name: `eth${i}`, network, address: address ?? "none",
        mac: `02:00:00:00:00:${mac.toString(16).padStart(2, "0")}`,
        vlan: cards.length > 1 ? 101 + i : 0,
      };
    });
    return { name, label: m.label ?? name, gateway: m.gateway, dns: m.dns, forward: !!m.forward, windows: !!m.windows, terminal: m.terminal !== false, setup: m.setup ?? "", nics };
  });
  lab.networks = networks;
  const names = new Set(lab.machines.map((m) => m.name));
  if (lab.machines.every((m) => !m.terminal)) throw new Error(`Lab ${id} needs a machine with a terminal`);
  for (const s of lab.panel ?? []) {
    if (!names.has(s.on)) throw new Error(`The panel of ${id} shows unknown machine "${s.on}"`);
    if (!s.title || !s.read) throw new Error(`Each screen in the panel of ${id} needs a title and "read"`);
  }
  lab.tasks = lab.tasks.map((t, i) => {
    const checks = [t.check].flat().filter(Boolean);
    const questions = (t.questions ?? []).map((q) => (typeof q === "string" ? { ask: q } : q));
    if (!checks.length && !questions.length) throw new Error(`Task ${i + 1} of ${id} has no check and no questions`);
    for (const c of checks) if (!names.has(c.on)) throw new Error(`Task ${i + 1} of ${id} checks unknown machine "${c.on}"`);
    for (const q of questions) {
      if (!q.ask) throw new Error(`A question in task ${i + 1} of ${id} has no "ask"`);
      if (q.choices && q.answer === undefined) throw new Error(`A multiple-choice question in task ${i + 1} of ${id} has no answer`);
      if (q.choices) for (const a of [q.answer].flat()) if (!q.choices.map(String).includes(String(a))) throw new Error(`The answer "${a}" in task ${i + 1} of ${id} is not one of its choices`);
    }
    return { points: 1, ...t, check: checks, questions };
  });
  return lab;
}

// Catching up: new machines start with the student's finished tasks done on them, by the steps of
// the lab's answer key (solutions/NAME.yaml). key: the parsed file. Returns one list of steps for each task.
export function catchUpSteps(key, lab) {
  if (!Array.isArray(key) || key.length !== lab.tasks.length) throw new Error(`The answer key of ${lab.id} needs one entry for each of the ${lab.tasks.length} tasks`);
  return key.map((steps, i) => (steps ?? []).filter((s) => !s.answers && s.catchup !== false).map((step) => {
    step = fill(step, lab.vars);
    const [name, card] = step.on ? [step.on] : (step.plug ?? step.unplug ?? "").split(" ");
    const machine = lab.machines.find((m) => m.name === name);
    if (!machine || (card ? !machine.nics.some((n) => n.name === card) : !step.run)) throw new Error(`A step of task ${i + 1} in the answer key of ${lab.id} cannot be used`);
    return step;
  }));
}

// Fits saved progress to the lab as it is now: a lab may have gained, lost or moved tasks since the
// student started. Tasks are recognized by title. Progress from before titles were kept, and a task
// that only got a new title, are recognized by position.
export function matchProgress(lab, progress) {
  const old = [...(progress.tasks ?? [])];
  const found = lab.tasks.map((task) => {
    const at = old.findIndex((t) => t?.title === task.title);
    return at < 0 ? null : old.splice(at, 1, undefined)[0];
  });
  const sameLength = old.length === lab.tasks.length;
  progress.tasks = lab.tasks.map((task, i) => {
    const state = found[i] ?? (old[i] && (sameLength || !old[i].title) ? old[i] : { attempts: 0, hint: false, passed: null });
    return { ...state, title: task.title };
  });
  return progress;
}

// --- written questions
// {ask, choices, answer}: multiple choice; a list as answer means "choose all that apply"
// {ask, answer} or {ask, match}: a short answer, checked automatically
// {ask, lines}: a written answer, read by the teacher. It only has to be filled in.
export const isAutomatic = (q) => q.answer !== undefined || q.match !== undefined;
export const isMultiple = (q) => !!q.choices && Array.isArray(q.answer);
const plain = (v) => String(v ?? "").trim().toLowerCase().replace(/\s+/g, " ");

function questionRight(q, given) {
  if (q.choices) {
    const want = [q.answer].flat().map(plain).sort().join("\n");
    return [given ?? []].flat().map(plain).sort().join("\n") === want;
  }
  if (q.match !== undefined) return new RegExp(q.match, "i").test(String(given ?? "").trim());
  return [q.answer].flat().map(plain).includes(plain(given));
}

// Resolves to {passed, message}, like a check.
export function judgeAnswers(task, answers = []) {
  for (const [i, q] of task.questions.entries()) {
    const given = answers[i];
    const empty = given === undefined || given === null || (Array.isArray(given) ? !given.length : !String(given).trim());
    const which = task.questions.length > 1 ? `question ${i + 1}` : "the question";
    if (empty) return { passed: false, message: `Answer ${which}.` };
    if (isAutomatic(q) && !questionRight(q, given)) return { passed: false, message: `Your answer to ${which} is not right yet.` };
  }
  return { passed: true, message: "" };
}

// Brings the cards up with their first addresses, like "ifup -a", which needs most of a second on
// Alpine. It leaves the same addresses, routes and state file, so ifup and ifdown work afterwards.
// Debian's ifup is quick, and a card that asks a DHCP server needs the real one.
function bringUp(lab, machine) {
  if (lab.image !== "alpine" || machine.nics.some((n) => n.address === "dhcp")) return "ifup -a";
  const first = machine.nics.find((n) => n.address !== "none");
  const commands = machine.nics.flatMap((nic) => [
    `link set ${nic.name} up`,
    nic.address !== "none" && `addr add ${nic.address} dev ${nic.name}`,
    machine.gateway && nic === first && `route add default via ${machine.gateway} dev ${nic.name} metric 1 onlink`,
  ].filter(Boolean));
  return [
    `ip -batch - <<'LAB_EOF' || exit 1\n${commands.join("\n")}\nLAB_EOF`,
    ...machine.nics.map((nic) => `echo "${nic.name}=${nic.name} 1 explicit" >> /run/ifstate`),
  ].join("\n");
}

// Stirs new random bytes into a machine that was restored from the shared snapshot, so that no two
// make the same keys. The image's labseed does the same in Python, which
// takes ten times as long, so it is only for an image without perl.
const SEED = `if command -v perl >/dev/null; then perl -e 'read STDIN, $d, 512; open F, ">/dev/urandom" or die; ioctl(F, 0x40085203, pack("ii", 8 * length $d, length $d) . $d) or die; ioctl(F, 0x5207, 0)'; else labseed; fi`; // RNDADDENTROPY, RNDRESEEDCRNG

// The script that turns a freshly restored snapshot into one particular lab machine.
export function configureScript(lab, machine) {
  const entropy = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(64))));
  const interfaces = ["auto lo", "iface lo inet loopback", ""];
  for (const nic of machine.nics) {
    interfaces.push(`auto ${nic.name}`);
    if (nic.address === "none") interfaces.push(`iface ${nic.name} inet manual`);
    else if (nic.address === "dhcp") interfaces.push(`iface ${nic.name} inet dhcp`);
    else {
      interfaces.push(`iface ${nic.name} inet static`, `    address ${nic.address}`);
      // The gateway belongs on the first card with an address
      if (machine.gateway && nic === machine.nics.find((n) => n.address !== "none")) interfaces.push(`    gateway ${machine.gateway}`);
    }
    interfaces.push("");
  }
  const hosts = ["127.0.0.1\tlocalhost", "::1\tlocalhost", `127.0.1.1\t${machine.name}`];
  if (lab.hosts) {
    for (const m of lab.machines) {
      const ip = m.nics.map((n) => n.address).find((a) => a.includes("/"));
      if (ip && m !== machine) hosts.push(`${ip.split("/")[0]}\t${m.name}`);
    }
  }
  const file = (path, lines) => `cat > ${path} <<'LAB_EOF'\n${lines.join("\n")}\nLAB_EOF`;
  return [
    `date -s @${Math.floor(Date.now() / 1000)} >/dev/null`,
    `echo ${entropy} | base64 -d | { ${SEED}; } || exit 1`,
    `echo ${machine.name} > /etc/hostname; hostname ${machine.name}`,
    file("/etc/labnet.conf", machine.nics.map((n) => `${n.name} ${n.mac} ${n.vlan}`)),
    file("/etc/network/interfaces", interfaces),
    file("/etc/hosts", hosts),
    // Without a DNS server, give up on lookups quickly: many programs wait for them at startup.
    machine.dns ? `echo nameserver ${machine.dns} > /etc/resolv.conf` : "echo options timeout:1 attempts:1 > /etc/resolv.conf",
    machine.forward ? "echo net.ipv4.ip_forward=1 > /etc/sysctl.d/90-lab.conf; sysctl -qw net.ipv4.ip_forward=1" : "",
    "labnet",
    // The network programs wait until a new IPv6 address has proved to be unique, about a second
    // for each card. Addresses in a lab are unique by design, so skip that test.
    "for f in /proc/sys/net/ipv6/conf/*/dad_transmits; do [ ! -e $f ] || echo 0 > $f; done",
    bringUp(lab, machine),
  ].join("\n");
}

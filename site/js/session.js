// A running lab: its machines, the network between them, and the checks.
import { installWindowsTools } from "./windows-tools.js";
import { Agent } from "./agent.js";
import { Switch } from "./switch.js";
import { configureScript, judgeAnswers } from "./lab.js";

export class Session extends EventTarget {
  // startVm(machine, emit) must return {run, stop, serial, frame, save, restart, destroy}, and may have {login, resize}
  constructor(lab, startVm) {
    super();
    this.lab = lab;
    this.problems = []; // what went wrong while starting, also before the page listened
    this.switch = new Switch(lab.hubs);
    this.machines = new Map();
    this.links = {}; // "machine eth1": false for each unplugged cable
    for (const machine of lab.machines) {
      const m = { ...machine, status: "starting" };
      m.ready = new Promise((resolve) => { m.loaded = resolve; });
      m.vm = startVm(m, (message) => this.#receive(m, message));
      m.agent = new Agent((bytes) => m.vm.serial(1, bytes));
      this.machines.set(m.name, m);
      for (const nic of m.nics) {
        this.switch.connect({ machine: m.name, nic: nic.name, network: nic.network, vlan: nic.vlan, send: (f) => m.vm.frame(f) });
      }
    }
  }

  #emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }
  #trouble(detail) { this.problems.push(detail); this.#emit("problem", detail); }
  #status(m, status) { m.status = status; this.#emit("status", { machine: m.name, status }); }

  #receive(m, message) {
    if (message.type === "ready") m.loaded();
    else if (message.type === "error") { this.#status(m, "failed"); this.#trouble({ machine: m.name, message: message.message }); }
    else if (message.type === "off") this.#status(m, "off");
    else if (message.type === "download-failed") this.#emit("download-failed", { machine: m.name });
    else if (message.type === "frame") this.switch.receive(m.name, message.data);
    else if (message.type !== "serial") return;
    else if (message.port === 1) m.agent.receive(message.data);
    else if (m.status === "ready" || m.status === "restarting") this.#emit("terminal", { machine: m.name, port: message.port, data: message.data });
  }

  // resumed: the machines come from saved work, so leave their configuration alone
  // wanted: a promise. The machines are set up at once, but nobody can use them until it resolves.
  // It may resolve to a list of finished tasks, [{task: 0, steps}]: their steps are then run first.
  async start({ resumed = false, wanted } = {}) {
    await Promise.all([...this.machines.values()].map(async (m) => {
      await m.ready;
      await m.vm.run();
      this.#status(m, "configuring");
      if (resumed) {
        await m.agent.run(`date -s @${Math.floor(Date.now() / 1000)}`);
        this.#status(m, "ready");
        return;
      }
      const result = await m.agent.run(configureScript(this.lab, m), 60);
      if (result.code !== 0) this.#problem(m, "network setup", result);
    }));
    if (resumed) return;
    // Setup scripts run after every machine has its network, in the order listed.
    for (const m of this.machines.values()) {
      if (m.windows) {
        const result = await m.agent.run(`set -e\n${installWindowsTools}`, 60);
        if (result.code !== 0) this.#problem(m, "Windows commands", result);
      }
      if (m.setup) {
        const result = await m.agent.run(`set -e\n${m.setup}`, 120);
        if (result.code !== 0) this.#problem(m, "lab setup", result);
      }
    }
    const setUp = Date.now();
    const redo = (await wanted) ?? [];
    await Promise.all([...this.machines.values()].map(async (m) => {
      if (m.status === "failed" || m.status === "off") return;
      // A computer that slept meanwhile leaves the clock behind.
      if (Date.now() - setUp > 5000) await m.agent.run(`date -s @${Math.floor(Date.now() / 1000)}`);
    }));
    if (redo.length) await this.#catchUp(redo);
    await Promise.all([...this.machines.values()].map(async (m) => {
      if (m.status === "failed" || m.status === "off") return;
      this.#status(m, "ready");
      // Fresh logins pick up the new hostname, groups and files.
      if (m.vm.login) await m.vm.login();
      else await m.agent.run("pkill -KILL -t ttyS0; pkill -KILL -t ttyS2; true");
    }));
  }

  // tasks: [{task: 0, steps}], in order
  async #catchUp(tasks) {
    let doubt = tasks.some(({ task }, i) => task !== i); // a later task may build on one that is not done
    for (const [i, { steps }] of tasks.entries()) {
      this.catchingUp = { at: i + 1, of: tasks.length };
      for (const m of this.machines.values()) if (["configuring", "catching-up"].includes(m.status)) this.#status(m, "catching-up");
      for (const step of steps) {
        if (step.run) doubt = (await this.runStep(step)).code !== 0 || doubt;
        else this.setLink(...(step.unplug ?? step.plug).split(" "), !step.unplug);
      }
    }
    // Not every command that ends with an error did harm, so ask the checks.
    if (doubt) for (const { task } of tasks) {
      const { passed, message, on } = await this.#runChecks(task);
      if (!passed) this.#trouble({ machine: on, message: `Task ${task + 1} could not be done again here: ${message} You keep its points. If a later task needs it, do its steps again.` });
    }
  }

  // step: {on, run, as, timeout}. Runs as the student would in a new terminal.
  runStep({ on, run, as = "student", timeout = 60 }) {
    return this.machines.get(on).agent.run(
      `cat > /tmp/.step <<'STEP_EOF'\n${run}\nSTEP_EOF\nchmod 644 /tmp/.step; su - ${as} -c 'bash -l /tmp/.step'; rc=$?; rm -f /tmp/.step; exit $rc`, timeout);
  }

  #problem(m, step, { code, output }) {
    this.#trouble({ machine: m.name, message: `${step} failed (exit ${code}): ${output.trim()}` });
  }

  // Turns one machine off and on again. What is on its disk is kept.
  async restart(name) {
    const m = this.machines.get(name);
    if (m.status !== "ready" && m.status !== "off") return;
    this.#status(m, "restarting");
    try { await m.vm.restart(); } catch (error) {
      this.#status(m, "failed");
      this.#trouble({ machine: name, message: error.message });
      return;
    }
    this.#status(m, "ready");
  }

  type(machine, port, data) { this.machines.get(machine).vm.serial(port, data); }

  resize(machine, port, rows, cols) {
    const { vm } = this.machines.get(machine);
    if (vm.resize) return vm.resize(port, rows, cols);
    const size = `rows ${rows} cols ${cols}`;
    return this.machines.get(machine).agent.run(`echo ${size} > /run/winsize.ttyS${port}; chmod 644 /run/winsize.ttyS${port}; stty -F /dev/ttyS${port} ${size}`, 5);
  }

  // Unplug (up = false) or plug in the cable of one network card.
  setLink(machine, nic, up) {
    if (!this.machines.get(machine)?.nics.some((n) => n.name === nic)) throw new Error(`${machine} has no card ${nic}`);
    this.switch.setLink(machine, nic, up);
    if (up) delete this.links[`${machine} ${nic}`]; else this.links[`${machine} ${nic}`] = false;
    this.#emit("link", { machine, nic, up });
  }
  isPlugged(machine, nic) { return this.links[`${machine} ${nic}`] !== false; }

  // Resolves to {passed, message}. A failing check may print a line to guide the student.
  // answers: the student's answers to the task's written questions, if it has any.
  async checkTask(index, answers = []) {
    const result = await this.#runChecks(index);
    return result.passed ? judgeAnswers(this.lab.tasks[index], answers) : result;
  }

  async #runChecks(index) {
    for (const check of this.lab.tasks[index].check) {
      const result = await this.machines.get(check.on).agent.run(check.run, check.timeout ?? 20);
      if (result.code !== 0) {
        const message = result.code === 124
          ? (result.noReply ? result.output : "The check took too long.")
          : result.output.trim().split("\n").pop();
        return { passed: false, message, on: check.on };
      }
    }
    return { passed: true, message: "" };
  }

  // Looks at a machine for the device panel. Resolves to null while the machines are being saved,
  // so that no command is cut off half way in the saved copy.
  #polls = new Set();
  #saving = false;
  async poll(machine, script) {
    const m = this.machines.get(machine);
    if (this.#saving || m.status !== "ready") return null;
    const job = m.agent.run(script, 5);
    this.#polls.add(job);
    try { return await job; } finally { this.#polls.delete(job); }
  }

  async save() {
    const list = [...this.machines.values()];
    this.#saving = true;
    await Promise.all(this.#polls);
    await Promise.all(list.map((m) => m.vm.stop()));
    try {
      return Object.fromEntries(await Promise.all(list.map(async (m) => [m.name, await m.vm.save()])));
    } finally {
      this.#saving = false;
      await Promise.all(list.map((m) => m.vm.run()));
    }
  }

  destroy() { for (const m of this.machines.values()) m.vm.destroy(); }
}

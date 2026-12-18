// Measures the targets of the Debian trial in docs/plan.md, without a browser.
//   node tools/debian-trial.mjs one              one machine: time systemctl, apt and ufw
//   node tools/debian-trial.mjs two soak 50      two machines, then keep them busy for 50 minutes
// Times are seconds on this computer's clock. Node runs every machine on one processor core,
// so with two machines a browser, which gives each machine its own core, is faster.
import { nodeVm } from "./node-vm.mjs";
import { prepareLab } from "../site/js/lab.js";
import { Session } from "../site/js/session.js";

const data = {
  title: "Debian trial", image: "debian",
  machines: { server: { ip: "10.0.0.10/24" }, client: { ip: "10.0.0.20/24" } },
  tasks: [{ title: "Serve a page", check: { on: "client", run: "curl -s -m 8 http://10.0.0.10/ | grep -qi nginx" } }],
};
if (process.argv[2] === "one") { delete data.machines.client; data.tasks[0].check.on = "server"; }
const lab = prepareLab(data, "debian-trial", "trial");
const t0 = Date.now(); const s = () => ((Date.now() - t0) / 1000).toFixed(1);
const session = new Session(lab, (m, emit) => nodeVm({ image: lab.image }, emit));
session.addEventListener("problem", (e) => console.log("PROBLEM", e.detail.machine, e.detail.message));
await session.start();
console.log(`ready after ${s()}s with ${lab.machines.length} machine(s)`);
const run = async (on, label, cmd, timeout = 240) => {
  const a = Date.now(); const r = await session.machines.get(on).agent.run(cmd, timeout);
  console.log(`${((Date.now() - a) / 1000).toFixed(1).padStart(6)}s  exit ${r.code}  ${label}${process.env.V ? "\n" + r.output : (r.code ? "\n" + r.output.slice(-600) : "")}`);
  return r;
};
const steps = [
  ["server", "ip -br addr; hostname", "ip -br addr; hostname; ping -c1 -W3 10.0.0.20 >/dev/null 2>&1; true"],
  ["server", "systemctl status (first)", "systemctl status --no-pager | head -5"],
  ["server", "systemctl status (again)", "systemctl status --no-pager >/dev/null"],
  ["server", "systemctl status cron", "systemctl status cron --no-pager >/dev/null"],
  ["server", "systemctl is-system-running", "systemctl is-system-running; systemctl --failed --no-pager --no-legend"],
  ["server", "journalctl -n 20", "journalctl -n 20 --no-pager >/dev/null"],
  ["server", "systemctl start ssh", "systemctl start ssh && systemctl is-active ssh"],
  ["server", "journalctl -u ssh", "journalctl -u ssh --no-pager -n 5 >/dev/null"],
  ["server", "apt install figlet (small)", "apt-get install -y figlet >/tmp/apt1.log 2>&1 && figlet ok | head -2"],
  ["server", "apt install nginx-light", "apt-get install -y nginx-light >/tmp/apt2.log 2>&1 && systemctl is-active nginx"],
  ["server", "apt remove figlet", "apt-get remove -y figlet >/dev/null 2>&1"],
  ["server", "apt-cache search + policy", "apt-cache search htop >/dev/null && apt-cache policy htop >/dev/null"],
  ["server", "systemctl enable --now a timer", "printf '[Unit]\\nDescription=t\\n[Service]\\nType=oneshot\\nExecStart=/bin/date\\n' > /etc/systemd/system/t.service; printf '[Timer]\\nOnCalendar=*:*:0/10\\n[Install]\\nWantedBy=timers.target\\n' > /etc/systemd/system/t.timer; systemctl daemon-reload && systemctl enable --now t.timer >/dev/null 2>&1 && systemctl list-timers --no-pager | grep -c t.timer"],
  ["server", "ufw allow 22,80 + enable", "ufw allow 22/tcp >/dev/null && ufw allow 80/tcp >/dev/null && ufw --force enable >/dev/null && ufw status | head -3"],
  ["server", "ufw status (again)", "ufw status >/dev/null"],
  ["server", "sudo -u student sudo id", "sudo -u student sudo id"],
  ["server", "man ls | head", "man ls 2>/dev/null | head -3 >/dev/null"],
  ["server", "free -m", "free -m | sed -n 2p; df -h / | tail -1"],
];
for (const [on, label, cmd] of steps) await run(on, label, cmd);
if (lab.machines.length > 1) {
  await run("client", "curl server from client", "curl -s -m 8 http://10.0.0.10/ | grep -ci nginx");
  await run("client", "ssh to server (password)", "ssh-keyscan -T 8 10.0.0.10 2>/dev/null | wc -l");
  console.log("check:", JSON.stringify(await session.checkTask(0)));
}
if (process.argv[3] === "soak") {
  const minutes = Number(process.argv[4] ?? 50); let bad = 0, n = 0;
  const end = Date.now() + minutes * 60000;
  while (Date.now() < end) {
    await new Promise((r) => setTimeout(r, 30000)); n++;
    for (const m of lab.machines.map((x) => x.name)) {
      const other = m === "server" ? "10.0.0.20" : "10.0.0.10";
      const r = await session.machines.get(m).agent.run(`ping -c1 -W3 ${other} >/dev/null && systemctl is-system-running >/dev/null && ls /usr/bin | wc -l >/dev/null && awk '/MemAvailable/ {print $2}' /proc/meminfo`, 30);
      if (r.code !== 0) { bad++; console.log(`${s()}s FAIL on ${m}: exit ${r.code} ${r.output.trim().slice(-200)}`); }
      else if (n % 10 === 0) console.log(`${s()}s ${m} ok, ${Math.round(Number(r.output) / 1024)} MB available`);
    }
  }
  console.log(`soak: ${n} rounds over ${minutes} min, ${bad} failures`);
  for (const m of lab.machines.map((x) => x.name)) await run(m, `final state of ${m}`, "systemctl is-system-running; systemctl --failed --no-pager --no-legend; uptime; free -m | sed -n 2p");
}
session.destroy(); setTimeout(() => process.reallyExit(0), 200);

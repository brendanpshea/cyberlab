// Finds the pieces of the machine images that every lab reads as it starts, and writes them into
// site/vm/unkernel.json and site/vm/unkernel-debian.json. The page fetches them early
// (site/js/browser-vm.js), which saves a few seconds on a first visit. Run it after a new image:
//   node tools/first-pieces.mjs
// Without the list the site works, but a first visit is slower.
import fs from "node:fs";
import path from "node:path";
import { load } from "../site/vendor/js-yaml.mjs";
import { prepareLab } from "../site/js/lab.js";
import { Session } from "../site/js/session.js";
import { piecesRead, unkernelVm } from "./unkernel/node-vm.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
// A few labs that differ: what all of them read, every lab is likely to read.
const SYSTEMS = {
  "unkernel.json": ["first-network", "forensics", "passwords", "web-flaws"],
  "unkernel-debian.json": ["software-apt", "systemd", "harden-server"],
};

for (const [file, labs] of Object.entries(SYSTEMS)) {
  let common = null;
  for (const name of labs) {
    for (const set of Object.values(piecesRead)) set.clear();
    const lab = prepareLab(load(fs.readFileSync(path.join(ROOT, `site/labs/${name}.yaml`), "utf8")), name, "Ann");
    const session = new Session(lab, (m, emit) => unkernelVm({ image: lab.image }, emit));
    session.addEventListener("problem", (e) => { throw new Error(`${name}: ${e.detail.message}`); });
    await session.start();
    await new Promise((resolve) => setTimeout(resolve, 2000)); // the terminals sign in
    session.destroy();
    const read = Object.fromEntries(Object.entries(piecesRead).map(([folder, set]) => [folder, [...set]]));
    common = common ? Object.fromEntries(Object.entries(common).map(([folder, list]) => [folder, list.filter((i) => read[folder].includes(i))])) : read;
  }
  const first = Object.fromEntries(Object.entries(common).filter(([, list]) => list.length));
  const target = path.join(ROOT, "site/vm", file);
  const info = JSON.parse(fs.readFileSync(target, "utf8"));
  fs.writeFileSync(target, JSON.stringify({ ...info, first }) + "\n");
  console.log(`${file}: ${Object.entries(first).map(([folder, list]) => `${list.length} pieces of ${folder}`).join(", ")}`);
}
setTimeout(() => process.reallyExit(0), 200); // see finish() in test-lab.mjs

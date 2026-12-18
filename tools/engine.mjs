// Which engine runs a lab's machines in Node. Alpine labs run on unkernel, like on the site;
// other systems (image: debian) run on v86. "--engine v86" asks for v86 everywhere.
import fs from "node:fs";
import path from "node:path";
import { nodeVm, ROOT } from "./node-vm.mjs";

// args: the command line; "--engine NAME" is taken out of it. Resolves to startVm(lab) -> (machine, emit) => vm
export async function chooseEngine(args) {
  const at = args.indexOf("--engine");
  let engine = at < 0 ? "unkernel" : args.splice(at, 2)[1];
  if (engine === "unkernel") {
    const [major, minor] = process.versions.node.split(".").map(Number);
    const reason = major < 24 || (major === 24 && minor < 20) ? `Node ${process.versions.node} is too old for it (24.20 or newer is needed)`
      : !process.env.UNKERNEL && !fs.existsSync(path.join(ROOT, "site/vm/unkernel.json")) ? "its image is not here (npm run image)" : "";
    if (reason) {
      if (at >= 0) throw new Error(`Cannot use the unkernel engine: ${reason}.`);
      console.log(`Note: using the old v86 engine, because for unkernel ${reason}.`);
      engine = "v86";
    }
  }
  const unkernelVm = engine === "unkernel" ? (await import("./unkernel/node-vm.mjs")).unkernelVm : null;
  return (lab) => (unkernelVm && (lab.image ?? "alpine") === "alpine"
    ? (machine, emit) => unkernelVm({}, emit)
    : (machine, emit) => nodeVm({ image: lab.image }, emit));
}

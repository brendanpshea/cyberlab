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
      : !process.env.UNKERNEL && !["unkernel.json", "unkernel-debian.json"].some((f) => fs.existsSync(path.join(ROOT, "site/vm", f))) ? "its image is not here (npm run image)" : "";
    if (reason) {
      if (at >= 0) throw new Error(`Cannot use the unkernel engine: ${reason}.`);
      console.log(`Note: using the old v86 engine, because for unkernel ${reason}.`);
      engine = "v86";
    }
  }
  const unkernel = engine === "unkernel" ? await import("./unkernel/node-vm.mjs") : null;
  // A system without an unkernel image here (Debian, until its image is published) runs on v86.
  return (lab) => (unkernel?.unkernelHas(lab.image ?? "alpine")
    ? (machine, emit) => unkernel.unkernelVm({ image: lab.image ?? "alpine" }, emit)
    : (machine, emit) => nodeVm({ image: lab.image }, emit));
}

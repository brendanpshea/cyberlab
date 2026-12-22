// Which engine runs a lab's machines in Node: unkernel, like on the site. "--engine v86" asks for
// the older v86 engine, which the site no longer uses (first: node tools/image.mjs get v86).
// args: the command line; "--engine NAME" is taken out of it. Resolves to startVm(lab) -> (machine, emit) => vm
export async function chooseEngine(args) {
  const at = args.indexOf("--engine");
  const engine = at < 0 ? "unkernel" : args.splice(at, 2)[1];
  if (engine === "v86") {
    const { nodeVm } = await import("./node-vm.mjs");
    return (lab) => (machine, emit) => nodeVm({ image: lab.image }, emit);
  }
  if (engine !== "unkernel") throw new Error(`There is no engine called "${engine}": use unkernel or v86.`);
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major < 24 || (major === 24 && minor < 20)) throw new Error(`The lab machines need Node 24.20 or newer; this is ${process.versions.node}.`);
  const { unkernelVm } = await import("./unkernel/node-vm.mjs");
  return (lab) => (machine, emit) => unkernelVm({ image: lab.image ?? "alpine" }, emit);
}

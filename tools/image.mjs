// The machine image is too big for git, so it is stored as a file in a GitHub release.
// site/vm/unkernel.json (Alpine) and site/vm/unkernel-debian.json are in git and say which images
// belong to this version of the site. The older v86 images, which the site does not use, are named
// in tools/v86/alpine.json and tools/v86/debian.json, and are kept in build/v86.
//   node tools/image.mjs get              download the site's images, unless they are already here
//   node tools/image.mjs get v86          download the v86 images
//   node tools/image.mjs publish NAME     upload the image that was just built (needs: gh auth login);
//                                         NAME is unkernel, unkernel-debian, alpine or debian (the last two are v86)
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";

const root = path.resolve(import.meta.dirname, "..");
const site = path.join(root, "site/vm"), old = path.join(root, "tools/v86");
const repo = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).repository.replace("github:", "");
const names = (folder) => fs.readdirSync(folder).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5));
let infoFile, info, tag, vm; // vm: the folder the image is in
function choose(name) {
  const isOld = !fs.existsSync(path.join(site, `${name}.json`));
  infoFile = path.join(isOld ? old : site, `${name}.json`);
  vm = isOld ? path.join(root, "build/v86") : site;
  info = JSON.parse(fs.readFileSync(infoFile, "utf8"));
  tag = `vm-${info.version}`;
}
const work = path.join(root, "build/image");
const sha256 = (data) => crypto.createHash("sha256").update(data).digest("hex");
// Relative paths, because some versions of tar read "C:" as the name of a computer.
const tar = (...args) => execFileSync("tar", args, { cwd: work, stdio: "inherit" });

function checkFolder(dir) {
  if (info.engine === "unkernel") {
    const have = fs.existsSync(path.join(dir, "disk")) ? fs.readdirSync(path.join(dir, "disk")).length : 0;
    if (have !== info.files || !fs.existsSync(path.join(dir, "engine/unkernel.wasm")) || !fs.existsSync(path.join(dir, "state.bin"))) throw new Error(`${dir} is incomplete`);
    return;
  }
  const pieces = fs.readdirSync(dir).filter((f) => f.startsWith("disk-")).length;
  if (pieces !== info.size / info.chunk || !fs.existsSync(path.join(dir, "state.zst"))) throw new Error(`${dir} is incomplete`);
}

async function get() {
  const only = process.argv[3];
  if (only && only !== "v86") throw new Error("Usage: node tools/image.mjs get [v86]");
  for (const name of names(only ? old : site)) { choose(name); await getOne(); }
}

async function getOne() {
  const target = path.join(vm, info.version);
  if (fs.existsSync(target)) { checkFolder(target); console.log(`Image ${info.version} is already here.`); return; }
  const url = `https://github.com/${repo}/releases/download/${tag}/${tag}.tar`;
  console.log(`Downloading ${url}`);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Download failed: ${response.status}`);
  const data = Buffer.from(await response.arrayBuffer());
  if (sha256(data) !== info.sha256) throw new Error("The downloaded image does not match " + path.relative(root, infoFile));
  fs.writeFileSync(path.join(work, `${tag}.tar`), data);
  tar("-xf", `${tag}.tar`);
  checkFolder(path.join(work, info.version));
  fs.mkdirSync(vm, { recursive: true });
  fs.renameSync(path.join(work, info.version), target);
  console.log(`Image ${info.version} is ready.`);
}

function publish() {
  if (!process.argv[3]) throw new Error("Say which image: unkernel, unkernel-debian, alpine or debian (the last two are v86)");
  choose(process.argv[3]);
  checkFolder(path.join(vm, info.version));
  tar("-cf", `${tag}.tar`, "-C", path.relative(work, vm).replaceAll("\\", "/"), info.version);
  const file = path.join(work, `${tag}.tar`);
  info.sha256 = sha256(fs.readFileSync(file));
  execFileSync("gh", ["release", "create", tag, file, "--repo", repo, "--latest=false",
    "--title", `Machine image ${info.version}`,
    "--notes", `Keep it while ${path.relative(root, infoFile).replaceAll("\\", "/")} names this version.`], { stdio: "inherit" });
  fs.writeFileSync(infoFile, JSON.stringify(info) + "\n");
  console.log(`Published. Now commit ${path.relative(root, infoFile)}.`);
}

const command = { get, publish }[process.argv[2]];
if (!command) { console.error("Usage: node tools/image.mjs get | publish [NAME]"); process.exit(2); }
fs.rmSync(work, { recursive: true, force: true });
fs.mkdirSync(work, { recursive: true });
await command();
fs.rmSync(work, { recursive: true, force: true });

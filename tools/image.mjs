// The machine image is too big for git, so it is stored as a file in a GitHub release.
// site/vm/image.json (Alpine) and site/vm/NAME.json (any other system, such as debian) are in
// git and say which images belong to this version of the site.
//   node tools/image.mjs get              download those images, unless they are already here
//   node tools/image.mjs publish [NAME]   upload the image that was just built (needs: gh auth login)
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";

const root = path.resolve(import.meta.dirname, "..");
const vm = path.join(root, "site/vm");
const repo = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).repository.replace("github:", "");
const infoFileOf = (name) => path.join(vm, name === "alpine" ? "image.json" : `${name}.json`);
const names = () => fs.readdirSync(vm).filter((f) => f.endsWith(".json")).map((f) => (f === "image.json" ? "alpine" : f.slice(0, -5)));
let infoFile, info, tag;
function choose(name) {
  infoFile = infoFileOf(name);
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
  for (const name of names()) { choose(name); await getOne(); }
}

async function getOne() {
  const target = path.join(vm, info.version);
  if (fs.existsSync(target)) { checkFolder(target); console.log(`Image ${info.version} is already here.`); return; }
  const url = `https://github.com/${repo}/releases/download/${tag}/${tag}.tar`;
  console.log(`Downloading ${url}`);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Download failed: ${response.status}`);
  const data = Buffer.from(await response.arrayBuffer());
  if (sha256(data) !== info.sha256) throw new Error("The downloaded image does not match site/vm/image.json");
  fs.writeFileSync(path.join(work, `${tag}.tar`), data);
  tar("-xf", `${tag}.tar`);
  checkFolder(path.join(work, info.version));
  fs.renameSync(path.join(work, info.version), target);
  console.log(`Image ${info.version} is ready.`);
}

function publish() {
  choose(process.argv[3] ?? "alpine");
  checkFolder(path.join(vm, info.version));
  tar("-cf", `${tag}.tar`, "-C", "../../site/vm", info.version);
  const file = path.join(work, `${tag}.tar`);
  info.sha256 = sha256(fs.readFileSync(file));
  execFileSync("gh", ["release", "create", tag, file, "--repo", repo, "--latest=false",
    "--title", `Machine image ${info.version}`,
    "--notes", "Used by the site. Keep it while site/vm/image.json names this version."], { stdio: "inherit" });
  fs.writeFileSync(infoFile, JSON.stringify(info) + "\n");
  console.log(`Published. Now commit ${path.relative(root, infoFile)}.`);
}

const command = { get, publish }[process.argv[2]];
if (!command) { console.error("Usage: node tools/image.mjs get | publish [NAME]"); process.exit(2); }
fs.rmSync(work, { recursive: true, force: true });
fs.mkdirSync(work, { recursive: true });
await command();
fs.rmSync(work, { recursive: true, force: true });

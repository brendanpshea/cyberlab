// Copies browser libraries from node_modules into the site, which has no build step.
import fs from "node:fs";
import path from "node:path";
const root = path.resolve(import.meta.dirname, "..");
const files = {
  "node_modules/v86/build/libv86.mjs": "libv86.mjs",
  "node_modules/v86/build/v86.wasm": "v86.wasm",
  "node_modules/v86/LICENSE": "v86.LICENSE",
  "node_modules/@xterm/xterm/lib/xterm.mjs": "xterm.mjs",
  "node_modules/@xterm/xterm/css/xterm.css": "xterm.css",
  "node_modules/@xterm/xterm/LICENSE": "xterm.LICENSE",
  "node_modules/@xterm/addon-fit/lib/addon-fit.mjs": "addon-fit.mjs",
  "node_modules/js-yaml/dist/js-yaml.mjs": "js-yaml.mjs",
  "node_modules/js-yaml/LICENSE": "js-yaml.LICENSE",
  "node_modules/marked/lib/marked.esm.js": "marked.mjs",
  "node_modules/marked/LICENSE": "marked.LICENSE",
  "image/bios/seabios.bin": "seabios.bin",
  "image/bios/vgabios.bin": "vgabios.bin",
  "image/bios/COPYING.LESSER": "seabios.COPYING.LESSER",
};
fs.mkdirSync(path.join(root, "site/vendor"), { recursive: true });
for (const [from, to] of Object.entries(files)) {
  const target = path.join(root, "site/vendor", to);
  if (to.endsWith(".mjs")) fs.writeFileSync(target, fs.readFileSync(path.join(root, from), "utf8").replace(/\n?\/\/# sourceMappingURL=.*\s*$/, "\n"));
  else fs.copyFileSync(path.join(root, from), target);
}
console.log(`Copied ${Object.keys(files).length} files to site/vendor`);

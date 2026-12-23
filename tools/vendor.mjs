// Copies browser libraries from node_modules into the site, which has no build step.
import fs from "node:fs";
import path from "node:path";
const root = path.resolve(import.meta.dirname, "..");
const files = {
  "node_modules/@xterm/xterm/lib/xterm.mjs": "xterm.mjs",
  "node_modules/@xterm/xterm/css/xterm.css": "xterm.css",
  "node_modules/@xterm/xterm/LICENSE": "xterm.LICENSE",
  "node_modules/@xterm/addon-fit/lib/addon-fit.mjs": "addon-fit.mjs",
  "node_modules/js-yaml/dist/js-yaml.mjs": "js-yaml.mjs",
  "node_modules/js-yaml/LICENSE": "js-yaml.LICENSE",
  "node_modules/marked/lib/marked.esm.js": "marked.mjs",
  "node_modules/marked/LICENSE": "marked.LICENSE",
};
fs.mkdirSync(path.join(root, "site/vendor"), { recursive: true });
for (const [from, to] of Object.entries(files)) {
  const target = path.join(root, "site/vendor", to);
  if (to.endsWith(".mjs")) fs.writeFileSync(target, fs.readFileSync(path.join(root, from), "utf8").replace(/\n?\/\/# sourceMappingURL=.*\s*$/, "\n"));
  else fs.copyFileSync(path.join(root, from), target);
}
// Firebase comes as many modules, so it is bundled.
const { build } = await import("esbuild");
await build({ entryPoints: [path.join(root, "tools/firebase-entry.js")], bundle: true, minify: true, format: "esm", target: "es2022", legalComments: "none", outfile: path.join(root, "site/vendor/firebase.mjs") });
fs.writeFileSync(path.join(root, "site/vendor/firebase.LICENSE"), "Firebase JavaScript SDK, https://github.com/firebase/firebase-js-sdk\nCopyright Google LLC. Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0\n");
console.log(`Copied ${Object.keys(files).length} files to site/vendor`);

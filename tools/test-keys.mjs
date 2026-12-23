// Every lab needs an answer key that fits its tasks, because the site uses the keys to do a student's
// finished tasks again on new machines. This only reads the files; tools/test-lab.mjs runs them.
import fs from "node:fs";
import path from "node:path";
import * as yaml from "../site/vendor/js-yaml.mjs";
import { catchUpSteps, prepareLab } from "../site/js/lab.js";

const ROOT = path.resolve(import.meta.dirname, "..");
const read = (file) => yaml.load(fs.readFileSync(path.join(ROOT, file), "utf8"));
const names = [...new Set(read("site/labs/index.yaml").flatMap((course) => course.labs.map((item) => item.lab ?? item)))];
let bad = 0;
for (const name of names) {
  try { catchUpSteps(read(`solutions/${name}.yaml`), prepareLab(read(`site/labs/${name}.yaml`), name, "test student")); }
  catch (error) { bad++; console.log(`FAIL ${name}: ${error.message}`); }
}
console.log(bad ? `${bad} problem(s)` : `The answer keys of ${names.length} labs fit`);
process.exitCode = bad ? 1 : 0;

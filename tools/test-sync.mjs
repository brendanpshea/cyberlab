// Checks how two copies of a student's progress are joined (site/js/sync.js):  node tools/test-sync.mjs
import assert from "node:assert/strict";
import { merge, same } from "../site/js/sync.js";

const task = (title, passed = null, more = {}) => ({ title, attempts: passed ? 1 : 0, hint: false, passed, ...more });
const run = (session, changed, tasks, more = {}) => ({ session, started: 1, changed, tasks, ...more });
const done = (p) => p.tasks.filter((t) => t.passed).map((t) => t.title).join("");
const both = (a, b, check) => { check(merge(a, b)); check(merge(b, a)); };

const old = run("s1", 10, [task("A", 5, { device: "d1" }), task("B"), task("C")]);
assert.equal(merge(null, null), null);
assert.equal(merge(old, null), old);
assert.equal(merge(null, old), old);
both(old, run("s1", 20, [task("A"), task("B", 7), task("C")]), (p) => assert.equal(done(p), "AB"));
// Started again elsewhere without the account: nothing finished is lost
both(old, run("s2", 20, [task("A"), task("B"), task("C", 9)]), (p) => { assert.equal(done(p), "AC"); assert.equal(p.session, "s2"); });
// "Start over" wins with nothing done, also over a copy that changed later
both({ ...old, changed: 99 }, run("s2", 20, [task("A"), task("B"), task("C")], { replaced: ["s1"] }), (p) => { assert.equal(done(p), ""); assert.equal(p.session, "s2"); });
// Answers: the newest that are filled in
both(run("s1", 1, [task("A", null, { answers: ["old", ["x", "y"]] })]), run("s1", 2, [task("A", null, { answers: ["new"] })]), (p) => assert.deepEqual(p.tasks[0].answers, ["new"]));
both(run("s1", 1, [task("A", null, { answers: ["old"] })]), run("s1", 2, [task("A", null, { answers: ["", []] })]), (p) => assert.deepEqual(p.tasks[0].answers, ["old"]));
// Tasks that moved or got a new title
both(old, run("s1", 20, [task("C"), task("A"), task("B")]), (p) => assert.equal(done(p), "A"));
both(old, run("s1", 20, [task("A new"), task("B"), task("C")]), (p) => assert.equal(done(p), "A new"));
both(old, run("s1", 20, [task("New"), task("A"), task("B"), task("C")]), (p) => assert.equal(done(p), "A"));
// Joining again changes nothing, so two computers do not keep writing
const joined = merge(old, run("s1", 20, [task("A"), task("B", 7), task("C")]));
assert.ok(same(merge(joined, old), joined));
assert.ok(same(merge(old, joined), joined));
assert.ok(same({ a: 1, b: { c: 2, d: 3 } }, { b: { d: 3, c: 2 }, a: 1 }));
console.log("all sync tests passed");

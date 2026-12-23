// Checks firestore.rules against Google's emulator (needs Java and node; nothing real is touched):
//   npx firebase-tools emulators:exec --only firestore "node tools/test-rules.mjs"
const base = `http://${process.env.FIRESTORE_EMULATOR_HOST}/v1/projects/cyber-lab-open/databases/(default)/documents`;
const part = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
// The emulator accepts unsigned tokens.
const token = (uid, provider = "google.com") => `${part({ alg: "none", typ: "JWT" })}.${part({ iss: "https://securetoken.google.com/cyber-lab-open", aud: "cyber-lab-open", sub: uid, user_id: uid, iat: 1, exp: 4e9, auth_time: 1, firebase: { sign_in_provider: provider, identities: {} } })}.`;
const value = (v) => (Number.isInteger(v) ? { integerValue: String(v) } : typeof v === "string" ? { stringValue: v } : { booleanValue: v });

async function call(path, who, method, body) {
  const response = await fetch(`${base}${path}`, { method, headers: { ...(who && { Authorization: `Bearer ${who}` }), "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
  return response.status;
}
// updated: "now" is the server's time, as serverTimestamp() gives
function write(path, who, fields, { stamp = true } = {}) {
  const name = `projects/cyber-lab-open/databases/(default)/documents${path}`;
  return call(":commit", who, "POST", { writes: [{
    update: { name, fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, value(v)])) },
    ...(stamp && { updateTransforms: [{ fieldPath: "updated", setToServerValue: "REQUEST_TIME" }] }),
  }] });
}
let bad = 0;
async function expect(what, want, got) {
  const status = await got, ok = want ? status === 200 : status === 403;
  if (!ok) bad++;
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : ` (HTTP ${status})`}`);
}
const ann = token("ann"), bob = token("bob"), lab = { progress: "{}", done: 1 };
await expect("save own name", true, write("/users/ann", ann, { name: "Ann" }));
await expect("save own lab", true, write("/users/ann/labs/first-network", ann, lab));
await expect("save it again", true, write("/users/ann/labs/first-network", ann, lab));
await expect("read own name", true, call("/users/ann", ann, "GET"));
await expect("read own lab", true, call("/users/ann/labs/first-network", ann, "GET"));
await expect("list own labs", true, call("/users/ann/labs", ann, "GET"));
for (const [who, as] of [["someone else", bob], ["nobody", null], ["not signed in with Google", token("ann", "anonymous")]]) {
  await expect(`${who}: read the name`, false, call("/users/ann", as, "GET"));
  await expect(`${who}: list the labs`, false, call("/users/ann/labs", as, "GET"));
  await expect(`${who}: change the name`, false, write("/users/ann", as, { name: "X" }));
  await expect(`${who}: change a lab`, false, write("/users/ann/labs/first-network", as, lab));
  await expect(`${who}: delete a lab`, false, call("/users/ann/labs/first-network", as, "DELETE"));
}
await expect("list all students", false, call("/users", ann, "GET"));
await expect("another collection", false, write("/other/ann", ann, { name: "Ann" }));
await expect("an extra field", false, write("/users/ann", ann, { name: "Ann", teacher: true }));
await expect("an empty name", false, write("/users/ann", ann, { name: "" }));
await expect("a very long name", false, write("/users/ann", ann, { name: "x".repeat(81) }));
await expect("no server time", false, write("/users/ann", ann, { name: "Ann" }, { stamp: false }));
await expect("a lab with a strange name", false, write("/users/ann/labs/A_b", ann, lab));
await expect("too much text", false, write("/users/ann/labs/arp", ann, { progress: "x".repeat(200001), done: 1 }));
await expect("done is not a number", false, write("/users/ann/labs/arp", ann, { progress: "{}", done: "1" }));
await expect("delete own lab", true, call("/users/ann/labs/first-network", ann, "DELETE"));
await expect("delete own name", true, call("/users/ann", ann, "DELETE"));
console.log(bad ? `${bad} FAILED` : "all rule tests passed");
process.exit(bad ? 1 : 0);

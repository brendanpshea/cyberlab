// Deletes accounts that nobody has used for 12 months, as site/privacy.html promises, and data left
// behind by accounts that are gone. It only counts, unless you add --delete. See docs/accounts.md.
//   FIREBASE_SERVICE_ACCOUNT="$(cat key.json)" node tools/clean-accounts.mjs [--delete]
// It prints numbers only: the logs of this repository are public.
import { createSign } from "node:crypto";

const PROJECT = "cyber-lab-open";
const MONTHS = 12;
const reallyDelete = process.argv.includes("--delete");
const { FIREBASE_AUTH_EMULATOR_HOST: authHost, FIRESTORE_EMULATOR_HOST: dataHost } = process.env;
const AUTH = `${authHost ? `http://${authHost}/` : "https://"}identitytoolkit.googleapis.com/v1/projects/${PROJECT}`;
const DATA = `${dataHost ? `http://${dataHost}` : "https://firestore.googleapis.com"}/v1/projects/${PROJECT}/databases/(default)/documents`;

async function getToken() {
  if (authHost && dataHost) return "owner"; // the emulator's name for an administrator
  if (authHost || dataHost) throw new Error("Use both emulators or none.");
  if (!process.env.FIREBASE_SERVICE_ACCOUNT) throw new Error("Set FIREBASE_SERVICE_ACCOUNT to the contents of the key file.");
  const key = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
  if (key.project_id !== PROJECT) throw new Error(`This key is not for ${PROJECT}.`);
  const part = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const text = `${part({ alg: "RS256", typ: "JWT" })}.${part({
    iss: key.client_email, aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 600,
    scope: "https://www.googleapis.com/auth/identitytoolkit https://www.googleapis.com/auth/datastore",
  })}`;
  const assertion = `${text}.${createSign("RSA-SHA256").update(text).sign(key.private_key, "base64url")}`;
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  });
  if (!response.ok) throw new Error(`Google did not accept the key (status ${response.status}).`);
  return (await response.json()).access_token;
}

const token = await getToken();
// what: said in errors instead of the address, which has the account's ID in it
async function call(what, url, method = "GET", body) {
  const response = await fetch(url, { method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
  if (!response.ok) throw new Error(`Could not ${what} (status ${response.status}).`);
  return response.json();
}
async function every(what, url, list) {
  const all = [];
  let next = "";
  do {
    const page = await call(what, `${url}${next && `&${url.startsWith(AUTH) ? "nextPageToken" : "pageToken"}=${encodeURIComponent(next)}`}`);
    all.push(...(page[list] ?? []));
    next = page.nextPageToken;
  } while (next);
  return all;
}

// The data first: somebody who signs up meanwhile must not look like an account that is gone.
// showMissing: also people whose own document is gone while their labs are still there.
const people = (await every("list the data", `${DATA}/users?pageSize=300&showMissing=true&mask.fieldPaths=updated`, "documents")).map((d) => d.name.split("/").pop());
const accounts = await every("list the accounts", `${AUTH}/accounts:batchGet?maxResults=500`, "users");
if (people.length && !accounts.length) throw new Error("There is data but no accounts. That looks wrong, so nothing was deleted.");

const limit = new Date();
limit.setMonth(limit.getMonth() - MONTHS);
const lastUse = (a) => Math.max(Number(a.createdAt ?? 0), Number(a.lastLoginAt ?? 0), Date.parse(a.lastRefreshAt ?? 0) || 0);
const known = new Set(accounts.map((a) => a.localId));
// An account without any date is left alone.
const unused = accounts.filter((a) => lastUse(a) > 0 && lastUse(a) < limit).map((a) => a.localId);
const left = people.filter((id) => !known.has(id));
console.log(`${accounts.length} accounts, ${unused.length} not used for ${MONTHS} months, ${left.length} without a sign-in but with data`);

if (!reallyDelete) console.log("Nothing was deleted. Add --delete to do it.");
else {
  for (const id of [...unused, ...left]) {
    const labs = await every("list the labs", `${DATA}/users/${id}/labs?pageSize=300&mask.fieldPaths=updated`, "documents");
    for (const lab of labs) await call("delete a lab", `${DATA}/users/${id}/labs/${lab.name.split("/").pop()}`, "DELETE");
    await call("delete a person's data", `${DATA}/users/${id}`, "DELETE");
    // The sign-in last: if anything fails before, the next run finds the account again.
    if (known.has(id)) await call("delete a sign-in", `${AUTH}/accounts:delete`, "POST", { localId: id });
  }
  console.log(`Deleted ${unused.length + left.length}.`);
}

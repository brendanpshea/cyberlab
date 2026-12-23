# Accounts: sign in with Google

Signing in is optional. It keeps a student's finished tasks and written answers in their account,
so that they can go on at another computer. Without it, everything works as before and stays in the
browser. There is no view for teachers yet.

The Firebase project is `cyber-lab-open`. The values in `site/js/firebase.js` name the project and
are not secret; `firestore.rules` protects the data.

## Set up the project (once)

In the [Firebase console](https://console.firebase.google.com/project/cyber-lab-open):

1. **Authentication > Sign-in method:** turn on **Google**.
2. **Authentication > Settings > Authorized domains:** add `brendanpshea.github.io` (the name only,
   without `https://` or `/cyberlab`).
3. **Firestore Database:** create it if there is none (production mode).
4. **Firestore Database > Rules:** replace everything with the contents of `firestore.rules` and
   choose **Publish**. Do this again whenever that file changes. From a terminal it is
   `npx firebase-tools login`, then `npx firebase-tools deploy --only firestore:rules`.

To try sign-in on your own computer, run `npm start` and open `http://localhost:8000/`. The address
`127.0.0.1` is not an authorized domain.

## What is stored

| Place | Contents |
|---|---|
| `users/{uid}` | `name`: the name on reports. Lab values depend on it, so the site does not change it later. |
| `users/{uid}/labs/{lab}` | `progress`: the same JSON text as in the browser (tasks, tries, hints, answers). `done`: how many tasks are finished. |
| Firebase Authentication | The student's Google name and email address |

- Each student reads and writes only their own documents. **The owner of the project can read all of
  them** in the console, and the account page says so.
- Students can change their own documents with their own tools, as they can change a report. Treat
  what is stored as evidence, not proof.
- Lab machines are not stored: one save is 5 to 30 MB. It would need Cloud Storage and the paid
  plan. **Export** inside a lab moves them.
- Analytics is not used.
- **Delete my account** on the account page erases the documents and the sign-in.
- `site/privacy.html` tells students all this. Keep it true when you change what is stored.

## Deleting unused accounts

The privacy page promises that accounts nobody has used for 12 months are deleted.
`tools/clean-accounts.mjs` does it, and also removes data whose account is gone. The workflow
**Delete unused accounts** runs it on the 4th of each month, once it has a key:

1. In the [Google Cloud console](https://console.cloud.google.com/iam-admin/serviceaccounts?project=cyber-lab-open),
   create a service account called `clean-accounts` with only two roles: **Firebase Authentication
   Admin** and **Cloud Datastore User**.
2. Open it, choose **Keys > Add key > Create new key > JSON**. A file is downloaded.
3. In GitHub, open the repository's **Settings > Secrets and variables > Actions > New repository
   secret**. The name is `FIREBASE_SERVICE_ACCOUNT`, the value is everything in that file.
4. Delete the downloaded file. Whoever has it can read and erase every account.
5. In **Actions > Delete unused accounts**, choose **Run workflow** once to see that it works. It
   prints only numbers, because these logs are public.

GitHub turns off scheduled workflows after 60 days without a change in the repository, and sends an
email. Turn it on again in **Actions**.

## How it works

- `site/account.html` signs in. It is a page of its own because Google's sign-in needs a frame, and
  the lab page forbids frames to keep the pages in the **Web browser** panel off the internet.
- `site/js/sync.js` joins the copy in the browser with the one in the account. A finished task is
  never lost, unless the student chose **Start over**: a new run lists the runs it replaced. For
  the rest, the newest copy counts.
- The lab works with the browser's copy and sends changes at most every 10 seconds. Without a
  connection it says so, and the changes go out later.
- Firebase is only loaded for students who signed in.
- `site/vendor/firebase.mjs` is made by `npm run vendor` from `tools/firebase-entry.js`.

## Tests

```
node tools/test-sync.mjs
npx firebase-tools emulators:exec --only firestore "node tools/test-rules.mjs"
```

The second needs Java. It runs Google's emulator and does not touch the real project.

// The connection to Firebase. Only loaded for people who sign in; the site works without it.
// These values name the project and are not secret: firestore.rules decides who may do what.
import { getFirestore, indexedDBLocalPersistence, initializeApp, initializeAuth } from "../vendor/firebase.mjs";

const app = initializeApp({
  apiKey: "AIzaSyBxWA0IXyeAkD-doxA1hiS94-51E_3EhDc",
  authDomain: "cyber-lab-open.firebaseapp.com",
  projectId: "cyber-lab-open",
  storageBucket: "cyber-lab-open.firebasestorage.app",
  messagingSenderId: "190998186760",
  appId: "1:190998186760:web:959358e6f0e4119ff1babd",
});
// No popup support here: it needs a frame, which the lab page forbids. Only account.js signs in.
export const auth = initializeAuth(app, { persistence: indexedDBLocalPersistence });
export const db = getFirestore(app);

// Resolves to the signed-in user, or null.
export async function currentUser() {
  await auth.authStateReady();
  return auth.currentUser;
}

// What went wrong, for a student or for whoever sets up the project.
export function explain(error) {
  const messages = {
    "auth/popup-blocked": "The browser blocked the Google window. Allow pop-up windows for this site and try again.",
    "auth/popup-closed-by-user": "The Google window was closed before you were signed in.",
    "auth/cancelled-popup-request": "The Google window was closed before you were signed in.",
    "auth/network-request-failed": "Google could not be reached. Check your internet connection.",
    "auth/unauthorized-domain": `Sign-in is not set up for ${location.hostname} yet. (For the site's owner: add it under Authentication > Settings > Authorized domains.)`,
    "auth/operation-not-allowed": "Sign-in with Google is not turned on yet. (For the site's owner: Authentication > Sign-in method.)",
    "auth/configuration-not-found": "Sign-in is not turned on yet. (For the site's owner: open Authentication in the Firebase console and choose Get started.)",
    "permission-denied": "The database refused this. (For the site's owner: publish firestore.rules.)",
    "not-found": "The database does not exist yet. (For the site's owner: create it under Firestore Database.)",
    unavailable: "The database could not be reached. Check your internet connection.",
  };
  return messages[error.code] ?? `Something went wrong: ${error.message}`;
}

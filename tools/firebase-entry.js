// The parts of the Firebase SDK that the site uses. `npm run vendor` bundles them into
// site/vendor/firebase.mjs. The "lite" Firestore only reads and writes when asked, and is small.
export { initializeApp } from "firebase/app";
export {
  initializeAuth, indexedDBLocalPersistence, browserPopupRedirectResolver, GoogleAuthProvider,
  signInWithPopup, signInWithCredential, reauthenticateWithPopup, signOut, deleteUser,
} from "firebase/auth";
export { getFirestore, doc, collection, getDoc, getDocs, setDoc, deleteDoc, runTransaction, serverTimestamp } from "firebase/firestore/lite";

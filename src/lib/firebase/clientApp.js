import { firebaseConfig } from "@/lib/firebase/config";
import { getApp, getApps, initializeApp } from "firebase/app";
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  signInWithEmailAndPassword,
} from "firebase/auth";
import { connectFirestoreEmulator, getFirestore } from "firebase/firestore";

const firebaseApp =
  getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

const auth = getAuth(firebaseApp);
const db = getFirestore(firebaseApp);

// Desarrollo local contra los emuladores: NEXT_PUBLIC_USE_FIREBASE_EMULATORS=true
if (
  process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === "true" &&
  !globalThis.__necroporraEmulators
) {
  globalThis.__necroporraEmulators = true;
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  connectFirestoreEmulator(db, "127.0.0.1", 8080);

  // Solo con emuladores: login sin Google para pruebas automáticas
  if (typeof window !== "undefined") {
    window.__devSignIn = async (email, password = "password123") => {
      try {
        await signInWithEmailAndPassword(auth, email, password);
      } catch {
        await createUserWithEmailAndPassword(auth, email, password);
      }
    };
  }
}

export { auth, db, firebaseApp };

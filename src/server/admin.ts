// Inicialización de firebase-admin para las tareas del servidor.
// En Vercel: variable FIREBASE_SERVICE_ACCOUNT con el JSON de la cuenta de servicio.
import { applicationDefault, cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

function init() {
  if (getApps().length) return;
  const projectId =
    process.env.FIREBASE_PROJECT_ID ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
    "porra-cb71a";
  const sa = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (process.env.FIRESTORE_EMULATOR_HOST) {
    initializeApp({ projectId });
  } else if (sa) {
    let parsed: Record<string, string>;
    try {
      parsed = JSON.parse(sa);
    } catch {
      throw new Error(
        "FIREBASE_SERVICE_ACCOUNT no es un JSON válido: pega el contenido completo del archivo de la cuenta de servicio."
      );
    }
    initializeApp({ credential: cert(parsed), projectId: parsed.project_id || projectId });
  } else {
    initializeApp({ credential: applicationDefault(), projectId });
  }
}

export function adminDb() {
  init();
  return getFirestore();
}

export function adminAuth() {
  init();
  return getAuth();
}

export function serverConfigured() {
  return !!(
    process.env.FIRESTORE_EMULATOR_HOST ||
    process.env.FIREBASE_SERVICE_ACCOUNT ||
    process.env.GOOGLE_APPLICATION_CREDENTIALS
  );
}

// Utilidades comunes para los scripts de administración (firebase-admin).
import { applicationDefault, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

export const APPLY = process.argv.includes("--apply");

export function initDb() {
  const projectId = process.env.FIREBASE_PROJECT_ID || "porra-cb71a";
  initializeApp(
    process.env.FIRESTORE_EMULATOR_HOST
      ? { projectId }
      : { credential: applicationDefault(), projectId }
  );
  return getFirestore();
}

export function toDate(v) {
  if (!v) return null;
  if (v instanceof Date) return v;
  if (typeof v.toDate === "function") return v.toDate();
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d;
}

/** Acumula escrituras y las aplica en lotes solo con --apply. */
export function createWriter(db) {
  let batch = db.batch();
  let ops = 0;
  let total = 0;
  const commits = [];
  return {
    add(fn) {
      total += 1;
      if (!APPLY) return;
      fn(batch);
      ops += 1;
      if (ops >= 400) {
        commits.push(batch.commit());
        batch = db.batch();
        ops = 0;
      }
    },
    async flush() {
      if (APPLY && ops > 0) {
        commits.push(batch.commit());
        batch = db.batch();
        ops = 0;
      }
      await Promise.all(commits.splice(0));
      return total;
    },
  };
}

export function footer(total) {
  console.log(
    `\n${total} escrituras ${APPLY ? "aplicadas" : "pendientes (simulación; añade --apply para escribir)"}.`
  );
}

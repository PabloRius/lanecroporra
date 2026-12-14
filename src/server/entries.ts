/**
 * Origen de las entradas a la app.
 *
 * - entryStats/{YYYY-MM-DD}: contadores del día por origen
 *   { visit: {direct: 3, invite: 5}, signup: {...}, login: {...}, install: {...}, landing: {...} }
 *   (install: instalaciones de la app, anónimas)
 * - entries/{auto}: una fila por alta o vuelta de un usuario con sesión
 *   (uid, origen, campaña). Se borran con la cuenta.
 * - users/{uid}.signupSource: origen de su alta (solo la primera vez).
 *
 * Sin imports con alias: también lo usan tests y scripts con `node`.
 */
import { FieldValue, type Firestore } from "firebase-admin/firestore";

export type EntryKind = "visit" | "signup" | "login" | "install";

const key = (v: unknown, max = 40) => {
  const s = typeof v === "string" ? v.toLowerCase().replace(/[^a-z0-9_-]/g, "-").slice(0, max) : "";
  return s || "unknown";
};
const opt = (v: unknown, max = 60) => (typeof v === "string" && v ? v.slice(0, max) : null);

/** Día en Madrid (YYYY-MM-DD) */
export function madridDay(d: Date) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }).format(d);
}

export async function recordEntry(
  db: Firestore,
  input: { kind: EntryKind; uid: string | null; entry: unknown; now: Date }
) {
  const e = (input.entry ?? {}) as Record<string, unknown>;
  const source = key(e.source);
  const medium = key(e.medium, 20);
  // Las campañas de push llevan delante "push-" para no mezclarlas con las de email
  const campaign =
    typeof e.campaign === "string" ? key(source !== "email" && source !== "unknown" ? `${source}-${e.campaign}` : e.campaign) : null;
  const landing = key(e.landing, 20);
  const day = madridDay(input.now);

  // set + merge con objetos anidados (en set, "a.b" no es una ruta)
  const inc = FieldValue.increment(1);
  const counters: Record<string, unknown> = { day, [input.kind]: { [source]: inc } };
  if (campaign) counters.campaign = { [input.kind]: { [campaign]: inc } };
  if (input.kind === "visit") counters.landing = { [landing]: inc };
  await db.collection("entryStats").doc(day).set(counters, { merge: true });

  if (!input.uid) return;
  const row = { uid: input.uid, kind: input.kind, at: input.now, source, medium, campaign, landing, referrer: opt(e.referrer) };
  await db.collection("entries").add(row);
  if (input.kind === "signup") {
    const ref = db.collection("users").doc(input.uid);
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (snap.exists && !snap.data()?.signupSource) {
        tx.update(ref, { signupSource: { source, medium, campaign, landing, at: input.now } });
      }
    });
  }
}

export type EntryTotals = Record<EntryKind, Record<string, number>> & {
  campaign: Record<string, Record<string, number>>;
  landing: Record<string, number>;
};

/** Suma los contadores de [from, to) (días de Madrid). */
export async function entryTotals(db: Firestore, from: Date, to: Date): Promise<EntryTotals> {
  const totals: EntryTotals = { visit: {}, signup: {}, login: {}, install: {}, campaign: {}, landing: {} };
  const snap = await db
    .collection("entryStats")
    .where("day", ">=", madridDay(from))
    .where("day", "<", madridDay(to))
    .get();
  const add = (dst: Record<string, number>, src: unknown) => {
    for (const [k, v] of Object.entries((src ?? {}) as Record<string, number>)) dst[k] = (dst[k] ?? 0) + (v ?? 0);
  };
  for (const d of snap.docs) {
    const data = d.data();
    add(totals.visit, data.visit);
    add(totals.signup, data.signup);
    add(totals.login, data.login);
    add(totals.install, data.install);
    add(totals.landing, data.landing);
    for (const [k, v] of Object.entries((data.campaign ?? {}) as Record<string, Record<string, number>>)) {
      totals.campaign[k] ??= {};
      add(totals.campaign[k], v);
    }
  }
  return totals;
}

/** Tabla origen → visitas / altas / vueltas, ordenada por actividad. */
export function entryRows(t: EntryTotals) {
  const sources = new Set([...Object.keys(t.visit), ...Object.keys(t.signup), ...Object.keys(t.login)]);
  return [...sources]
    .map((s) => ({ source: s, visits: t.visit[s] ?? 0, signups: t.signup[s] ?? 0, logins: t.login[s] ?? 0 }))
    .sort((a, b) => b.signups + b.logins + b.visits / 10 - (a.signups + a.logins + a.visits / 10));
}

/** Borra las entradas de más de 24 meses (lo que dice la política de privacidad). */
export async function purgeOldEntries(db: Firestore, now: Date, months = 24) {
  const cutoff = new Date(now.getTime() - months * 30.5 * 86400_000);
  const old = await db.collection("entries").where("at", "<", cutoff).limit(400).get();
  if (old.empty) return 0;
  const batch = db.batch();
  old.docs.forEach((d) => batch.delete(d.ref));
  await batch.commit();
  return old.size;
}

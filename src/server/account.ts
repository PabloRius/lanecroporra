/**
 * Derechos RGPD sobre la propia cuenta: ver/exportar los datos, cambiar el
 * nombre y las preferencias, y borrar la cuenta entera.
 *
 * Al borrar:
 * - Grupos donde era el único miembro: se borran enteros.
 * - Grupos con más gente: se va del grupo (miembro y lista). Si era el único
 *   admin, pasa a serlo quien lleve más tiempo; si era el creador, también.
 * - Historial de otros (temporadas archivadas, esquelas, registro de
 *   actividad, ganadores): se anonimiza para no romper la partida de los demás.
 * - Perfil público, documento privado, entradas registradas, dispositivos
 *   con avisos push, marcas de revisión y la cuenta de Firebase Auth: se borran.
 *
 * Sin imports con alias: también lo usan los tests con `node`.
 */
import { FieldValue, type DocumentReference, type Firestore } from "firebase-admin/firestore";
import { sanitizePrefs, sanitizePushPrefs } from "../lib/email-prefs.ts";

export const DELETED_NAME = "Jugador eliminado";
export const DELETED_UID = "deleted";

export class AccountError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

/** Marcas antiguas review-record/{wid}/lists/{uid_gid} (necesita índice de grupo). */
async function reviewMarks(db: Firestore, uid: string) {
  try {
    return (await db.collectionGroup("lists").where("userId", "==", uid).get()).docs;
  } catch (err) {
    console.warn("[account] sin índice para review-record; se omiten", err);
    return [];
  }
}

function plain(v: unknown): unknown {
  if (v === null || v === undefined) return v ?? null;
  if (typeof (v as { toDate?: unknown }).toDate === "function") return (v as { toDate: () => Date }).toDate().toISOString();
  if (v instanceof Date) return v.toISOString();
  if (Array.isArray(v)) return v.map(plain);
  if (typeof v === "object") return Object.fromEntries(Object.entries(v as object).map(([k, x]) => [k, plain(x)]));
  return v;
}

/** Cambios que el propio usuario puede hacer en su cuenta. */
export async function updateAccount(
  db: Firestore,
  uid: string,
  input: { displayName?: unknown; emailPrefs?: unknown; emailOptOut?: unknown; pushPrefs?: unknown; pushOptOut?: unknown }
) {
  const userRef = db.collection("users").doc(uid);
  if (!(await userRef.get()).exists) throw new AccountError("La cuenta no existe.", 404);
  const update: Record<string, unknown> = {};

  if (input.displayName !== undefined) {
    const name = String(input.displayName ?? "").replace(/\s+/g, " ").trim();
    if (name.length < 2 || name.length > 40) throw new AccountError("El nombre tiene que tener entre 2 y 40 caracteres.");
    update.displayName = name;
    await db.collection("profiles").doc(uid).set({ displayName: name }, { merge: true });
  }
  if (input.emailPrefs !== undefined) {
    for (const [k, v] of Object.entries(sanitizePrefs(input.emailPrefs))) update[`emailPrefs.${k}`] = v;
  }
  if (typeof input.emailOptOut === "boolean") update.emailOptOut = input.emailOptOut;
  if (input.pushPrefs !== undefined) {
    for (const [k, v] of Object.entries(sanitizePushPrefs(input.pushPrefs))) update[`pushPrefs.${k}`] = v;
  }
  if (typeof input.pushOptOut === "boolean") update.pushOptOut = input.pushOptOut;
  if (Object.keys(update).length) await userRef.update(update);
}

/** Todos los datos de la persona, en JSON legible (portabilidad). */
export async function exportAccount(db: Firestore, uid: string) {
  const [user, profile, entries, reviews, groupsSnap, invites, pushSubs] = await Promise.all([
    db.collection("users").doc(uid).get(),
    db.collection("profiles").doc(uid).get(),
    db.collection("entries").where("uid", "==", uid).get(),
    reviewMarks(db, uid),
    db.collection("groups").get(),
    db.collection("invites").where("createdBy", "==", uid).get(),
    db.collection("pushSubs").where("uid", "==", uid).get(),
  ]);
  if (!user.exists) throw new AccountError("La cuenta no existe.", 404);

  const groups = [];
  for (const g of groupsSnap.docs) {
    const member = await g.ref.collection("members").doc(uid).get();
    const seasons = await g.ref.collection("seasons").get();
    const played = seasons.docs
      .map((s) => s.data())
      .filter((s) => (s.standings ?? []).some((r: { uid: string }) => r.uid === uid));
    if (!member.exists && !played.length) continue;
    const list = member.exists ? await g.ref.collection("lists").doc(uid).get() : null;
    const events = await g.ref.collection("events").get();
    groups.push({
      groupId: g.id,
      name: g.data().name,
      season: g.data().season,
      member: member.exists ? plain(member.data()) : null,
      list: list?.exists ? plain(list.data()) : null,
      pastSeasons: played.map((s) => ({
        season: s.season,
        mine: plain((s.standings ?? []).find((r: { uid: string }) => r.uid === uid)),
      })),
      candlesLit: events.docs.filter((e) => (e.data().candles ?? []).includes(uid)).map((e) => e.data().name),
    });
  }

  return {
    exportedAt: new Date().toISOString(),
    note: "Datos personales de tu cuenta en La Necroporra (lanecroporra.com).",
    account: plain(user.data()),
    publicProfile: profile.exists ? plain(profile.data()) : null,
    groups,
    invitesCreated: invites.docs.map((i) => plain({ id: i.id, ...i.data() })),
    entries: entries.docs.map((e) => plain(e.data())),
    pushDevices: pushSubs.docs.map((p) => plain({ device: p.data().device, createdAt: p.data().createdAt, lastOkAt: p.data().lastOkAt ?? null })),
    reviewMarks: reviews.map((r) => plain(r.data())),
  };
}

async function deleteDocs(db: Firestore, refs: DocumentReference[]) {
  for (let i = 0; i < refs.length; i += 400) {
    const b = db.batch();
    refs.slice(i, i + 400).forEach((r) => b.delete(r));
    await b.commit();
  }
}

/** Borra la cuenta. Devuelve un resumen de lo que ha hecho. */
export async function deleteAccount(
  db: Firestore,
  uid: string,
  opts: { deleteAuthUser?: (uid: string) => Promise<void>; now?: Date } = {}
) {
  const now = opts.now ?? new Date();
  const userRef = db.collection("users").doc(uid);
  const userSnap = await userRef.get();
  const profileSnap = await db.collection("profiles").doc(uid).get();
  const names = [userSnap.data()?.displayName, profileSnap.data()?.displayName].filter(
    (n): n is string => typeof n === "string" && n.trim().length > 1
  );
  const scrub = (msg: string) => names.reduce((m, n) => m.split(n).join(DELETED_NAME), msg);
  const result = { groupsDeleted: [] as string[], groupsLeft: [] as string[], adminTransfers: 0 };

  const groupsSnap = await db.collection("groups").get();
  for (const g of groupsSnap.docs) {
    const data = g.data();
    const [members, seasons, events] = await Promise.all([
      g.ref.collection("members").get(),
      g.ref.collection("seasons").get(),
      g.ref.collection("events").get(),
    ]);
    const isMember = members.docs.some((m) => m.id === uid);
    const inHistory = seasons.docs.some((s) => (s.data().standings ?? []).some((r: { uid: string }) => r.uid === uid));
    const inEvents = events.docs.some((e) => (e.data().owners ?? []).includes(uid) || (e.data().candles ?? []).includes(uid));
    const inGroupDoc = data.creatorId === uid || (data.winnerIds ?? []).includes(uid);
    if (!isMember && !inHistory && !inEvents && !inGroupDoc) continue;

    const others = members.docs.filter((m) => m.id !== uid);

    // Solo quedaba él: el grupo entero se va
    if (isMember && others.length === 0) {
      const subs = await Promise.all(
        ["members", "lists", "events", "seasons"].map((c) => g.ref.collection(c).get())
      );
      const refs = subs.flatMap((s) => s.docs.map((d) => d.ref));
      if (data.inviteLink) refs.push(db.collection("invites").doc(data.inviteLink));
      refs.push(g.ref);
      await deleteDocs(db, refs);
      result.groupsDeleted.push(data.name ?? g.id);
      continue;
    }

    const batch = db.batch();
    const groupUpdate: Record<string, unknown> = {};
    if (isMember) {
      batch.delete(g.ref.collection("members").doc(uid));
      batch.delete(g.ref.collection("lists").doc(uid));
      result.groupsLeft.push(data.name ?? g.id);

      // Si se queda sin admin, el miembro más antiguo pasa a serlo
      const me = members.docs.find((m) => m.id === uid)!;
      const otherAdmins = others.filter((m) => m.data().role === "admin");
      let heir: string | null = otherAdmins[0]?.id ?? null;
      if (me.data().role === "admin" && !otherAdmins.length) {
        const oldest = [...others].sort(
          (a, b) => (a.data().joinedAt?.toMillis?.() ?? 0) - (b.data().joinedAt?.toMillis?.() ?? 0)
        )[0];
        heir = oldest.id;
        batch.update(oldest.ref, { role: "admin" });
        result.adminTransfers += 1;
      }
      if (data.creatorId === uid) groupUpdate.creatorId = heir ?? others[0].id;
    } else if (data.creatorId === uid) {
      groupUpdate.creatorId = others.find((m) => m.data().role === "admin")?.id ?? others[0]?.id ?? DELETED_UID;
    }

    if ((data.winnerIds ?? []).includes(uid)) {
      groupUpdate.winnerIds = (data.winnerIds as string[]).map((w) => (w === uid ? DELETED_UID : w));
    }
    if (Array.isArray(data.activityLog) && names.length) {
      const scrubbed = data.activityLog.map((l: { message?: string }) => ({ ...l, message: scrub(l.message ?? "") }));
      if (JSON.stringify(scrubbed) !== JSON.stringify(data.activityLog)) groupUpdate.activityLog = scrubbed;
    }
    if (Object.keys(groupUpdate).length) batch.update(g.ref, groupUpdate);

    for (const s of seasons.docs) {
      const standings = (s.data().standings ?? []) as Array<{ uid: string; displayName?: string }>;
      if (!standings.some((r) => r.uid === uid)) continue;
      batch.update(s.ref, {
        standings: standings.map((r) => (r.uid === uid ? { ...r, uid: DELETED_UID, displayName: DELETED_NAME } : r)),
        winnerIds: ((s.data().winnerIds ?? []) as string[]).map((w) => (w === uid ? DELETED_UID : w)),
      });
    }
    for (const e of events.docs) {
      const owners = (e.data().owners ?? []) as string[];
      const candles = (e.data().candles ?? []) as string[];
      if (!owners.includes(uid) && !candles.includes(uid)) continue;
      batch.update(e.ref, {
        owners: owners.map((o) => (o === uid ? DELETED_UID : o)),
        candles: candles.filter((c) => c !== uid),
      });
    }
    await batch.commit();
  }

  // Enlaces de invitación que llevan su nombre
  const invites = await db.collection("invites").where("createdBy", "==", uid).get();
  for (const i of invites.docs) {
    await i.ref.update({ createdBy: DELETED_UID, createdByName: FieldValue.delete() });
  }

  // Lo que es solo suyo
  const [entries, reviews, pushSubs] = await Promise.all([
    db.collection("entries").where("uid", "==", uid).get(),
    reviewMarks(db, uid),
    db.collection("pushSubs").where("uid", "==", uid).get(),
  ]);
  await deleteDocs(db, [
    ...entries.docs.map((d) => d.ref),
    ...pushSubs.docs.map((d) => d.ref),
    ...reviews.map((d) => d.ref),
    db.collection("profiles").doc(uid),
    userRef,
  ]);

  if (opts.deleteAuthUser) await opts.deleteAuthUser(uid);
  console.log(`[account] cuenta borrada ${now.toISOString()}: ${result.groupsDeleted.length} grupos borrados, ${result.groupsLeft.length} abandonados`);
  return result;
}

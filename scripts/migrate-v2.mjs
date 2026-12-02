#!/usr/bin/env node
/**
 * Migración al modelo de datos v2 (reglas de seguridad nuevas).
 *
 * Qué hace:
 *  1. Crea profiles/{uid} (nombre y foto públicos) para cada usuario.
 *  2. Mueve groups/{g}/members/{uid}.list -> groups/{g}/lists/{uid} y deja en
 *     el miembro solo { role, joinedAt, points, betCount }.
 *  3. Recalcula users/{uid}.createdGroupsCount (antes nunca se incrementaba).
 *  4. Copia nombre/descripción del grupo en su invitación (vista previa pública)
 *     y borra invitaciones de grupos que ya no existen.
 *  5. Quita de users/{uid}.groups los grupos que ya no existen o de los que
 *     el usuario ya no es miembro.
 *
 * Uso (necesita una clave de cuenta de servicio de Firebase):
 *   GOOGLE_APPLICATION_CREDENTIALS=./service-account.json node scripts/migrate-v2.mjs          # simulación
 *   GOOGLE_APPLICATION_CREDENTIALS=./service-account.json node scripts/migrate-v2.mjs --apply  # escribe
 *
 * Es idempotente: se puede ejecutar varias veces sin problema.
 */
import { applicationDefault, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";

const APPLY = process.argv.includes("--apply");
const projectId = process.env.FIREBASE_PROJECT_ID || "porra-cb71a";

initializeApp(
  process.env.FIRESTORE_EMULATOR_HOST
    ? { projectId }
    : { credential: applicationDefault(), projectId }
);
const db = getFirestore();

let writes = 0;
const pending = [];
let batch = db.batch();
let ops = 0;

function write(fn, description) {
  writes += 1;
  console.log(`${APPLY ? "✏️ " : "🔍"} ${description}`);
  if (!APPLY) return;
  fn(batch);
  ops += 1;
  if (ops >= 400) {
    pending.push(batch.commit());
    batch = db.batch();
    ops = 0;
  }
}

async function flush() {
  if (APPLY && ops > 0) pending.push(batch.commit());
  await Promise.all(pending);
}

const usersSnap = await db.collection("users").get();
const groupsSnap = await db.collection("groups").get();
const existingGroups = new Map(groupsSnap.docs.map((g) => [g.id, g.data()]));
const membership = new Map(); // uid -> Set(groupId)

// 1) Perfiles públicos
for (const user of usersSnap.docs) {
  const data = user.data();
  const profileRef = db.collection("profiles").doc(user.id);
  const profile = await profileRef.get();
  const wanted = {
    displayName: String(data.displayName || data.email?.split("@")[0] || "Jugador").slice(0, 60),
    photoURL: data.photoURL ?? null,
  };
  if (
    !profile.exists ||
    profile.data().displayName !== wanted.displayName ||
    (profile.data().photoURL ?? null) !== wanted.photoURL
  ) {
    write((b) => b.set(profileRef, wanted), `perfil ${user.id} -> ${wanted.displayName}`);
  }
}

// 2) Listas fuera del documento de miembro
for (const group of groupsSnap.docs) {
  const members = await group.ref.collection("members").get();
  for (const member of members.docs) {
    const data = member.data();
    if (!membership.has(member.id)) membership.set(member.id, new Set());
    membership.get(member.id).add(group.id);

    const legacy = data.list;
    const listRef = group.ref.collection("lists").doc(member.id);
    const bets = Array.isArray(legacy?.bets) ? legacy.bets : [];

    if (legacy) {
      const listSnap = await listRef.get();
      if (!listSnap.exists) {
        write(
          (b) => b.set(listRef, { bets, updatedAt: new Date() }),
          `lista ${group.id}/${member.id} (${bets.length} apuestas)`
        );
      }
    }

    const update = {};
    if (typeof data.points !== "number") update.points = Number(legacy?.points) || 0;
    if (typeof data.betCount !== "number") update.betCount = bets.length;
    if (legacy !== undefined) update.list = FieldValue.delete();
    if (Object.keys(update).length) {
      write(
        (b) => b.update(member.ref, update),
        `miembro ${group.id}/${member.id}: ${Object.keys(update).join(", ")}`
      );
    }
  }
}

// 3) Contador de grupos creados y 5) grupos huérfanos en users.groups
for (const user of usersSnap.docs) {
  const data = user.data();
  const created = groupsSnap.docs.filter((g) => g.data().creatorId === user.id).length;
  const realGroups = [...(membership.get(user.id) ?? [])];
  const currentGroups = Array.isArray(data.groups) ? data.groups : [];
  const update = {};

  if (data.createdGroupsCount !== created) update.createdGroupsCount = created;
  const stale = currentGroups.filter((g) => !realGroups.includes(g));
  const missing = realGroups.filter((g) => !currentGroups.includes(g));
  if (stale.length || missing.length) update.groups = realGroups;

  if (Object.keys(update).length) {
    write(
      (b) => b.update(user.ref, update),
      `usuario ${user.id}: createdGroupsCount=${created}` +
        (update.groups ? `, grupos -${stale.length} +${missing.length}` : "")
    );
  }
}

// 4) Invitaciones
const invitesSnap = await db.collection("invites").get();
for (const invite of invitesSnap.docs) {
  const data = invite.data();
  const group = existingGroups.get(data.groupId);
  if (!group) {
    write((b) => b.delete(invite.ref), `borrar invitación huérfana ${invite.id}`);
    continue;
  }
  if (data.groupName !== group.name || data.groupDescription !== (group.description ?? "")) {
    write(
      (b) =>
        b.update(invite.ref, {
          groupName: group.name ?? "",
          groupDescription: group.description ?? "",
        }),
      `invitación ${invite.id} -> "${group.name}"`
    );
  }
}

await flush();
console.log(
  `\n${writes} cambios ${APPLY ? "aplicados" : "pendientes (simulación; usa --apply para escribir)"}.`
);

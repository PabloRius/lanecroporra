#!/usr/bin/env node
/**
 * Borra grupos que nunca se llegaron a usar:
 *   - grupos sin miembros, o
 *   - grupos creados hace más de N días (por defecto 30) en los que nadie ha
 *     guardado una lista, que no tienen historial de temporadas y que no están
 *     en periodo de listas abiertas (dic–feb).
 * Las cuentas de usuario no se tocan (solo se les quita el grupo de su lista).
 *
 *   GOOGLE_APPLICATION_CREDENTIALS=./service-account.json node scripts/cleanup-groups.mjs            # simulación
 *   GOOGLE_APPLICATION_CREDENTIALS=./service-account.json node scripts/cleanup-groups.mjs --apply
 *   ... --days=60
 */
import { FieldValue } from "firebase-admin/firestore";
import { APPLY, initDb, toDate } from "./lib/admin.mjs";
import { isAbandoned } from "../src/lib/abandoned.ts";
import { effectiveStatus, seasonFromDeadline } from "../src/lib/season.ts";

const daysArg = process.argv.find((a) => a.startsWith("--days="));
const DAYS = daysArg ? Number(daysArg.split("=")[1]) : 30;
const db = initDb();

const groupsSnap = await db.collection("groups").get();
const doomed = [];

for (const g of groupsSnap.docs) {
  const data = g.data();
  const [members, lists, seasons] = await Promise.all([
    g.ref.collection("members").get(),
    g.ref.collection("lists").get(),
    g.ref.collection("seasons").limit(1).get(),
  ]);
  const bets = lists.docs.reduce((n, l) => n + (l.data().bets?.length ?? 0), 0);
  const createdAt = toDate(data.createdAt);
  const deadline = toDate(data.deadline) ?? new Date();
  const season = typeof data.season === "number" ? data.season : seasonFromDeadline(deadline);
  const open = effectiveStatus({ status: data.status, deadline, season }) === "draft";

  let reason = null;
  if (members.empty) reason = "sin miembros";
  else if (isAbandoned({ members: members.size, bets, hasHistory: !seasons.empty, listsOpen: open, createdAt: createdAt ?? null }, new Date(), DAYS))
    reason = "sin ninguna apuesta";
  if (!reason) continue;

  doomed.push({ g, data, members, reason });
  console.log(
    `🗑️  ${data.name ?? "(sin nombre)"} [${g.id}] — ${reason}, ${members.size} miembros, creado ${
      createdAt ? createdAt.toISOString().slice(0, 10) : "?"
    }, estado ${data.status}`
  );
}

console.log(`\n${doomed.length} de ${groupsSnap.size} grupos se borrarían.`);
if (!APPLY) {
  console.log("Simulación: añade --apply para borrarlos.");
  process.exit(0);
}

for (const { g, data, members } of doomed) {
  // Quitar el grupo de la lista de cada miembro y ajustar el contador del creador
  for (const m of members.docs) {
    const update = { groups: FieldValue.arrayRemove(g.id) };
    if (m.id === data.creatorId) update.createdGroupsCount = FieldValue.increment(-1);
    await db.collection("users").doc(m.id).update(update).catch(() => {});
  }
  if (members.empty && data.creatorId) {
    await db.collection("users").doc(data.creatorId)
      .update({ groups: FieldValue.arrayRemove(g.id), createdGroupsCount: FieldValue.increment(-1) })
      .catch(() => {});
  }
  if (data.inviteLink) await db.collection("invites").doc(data.inviteLink).delete();
  await db.recursiveDelete(g.ref); // grupo + members + lists + seasons
  console.log(`   borrado ${g.id}`);
}

// Que ningún contador quede negativo
const users = await db.collection("users").where("createdGroupsCount", "<", 0).get();
for (const u of users.docs) await u.ref.update({ createdGroupsCount: 0 });

console.log(`\n${doomed.length} grupos borrados.`);

#!/usr/bin/env node
/**
 * Puesta al día de todos los grupos. Es lo que en el futuro hará una tarea
 * programada; de momento se lanza a mano.
 *
 *  1. Rellena `season` en grupos antiguos que no lo tienen.
 *  2. Cierra los grupos en draft cuyo plazo ya venció (closedAt = plazo).
 *  3. Consulta Wikidata para TODAS las apuestas de grupos no finalizados:
 *     marca fallecidos, guarda la fecha de muerte y recalcula los puntos
 *     (solo puntúan las muertes entre el cierre y el 31/12 de la temporada).
 *  4. Con --finalize, finaliza y archiva las temporadas ya terminadas.
 *
 * Uso:
 *   GOOGLE_APPLICATION_CREDENTIALS=./service-account.json node scripts/sync.mjs            # simulación
 *   GOOGLE_APPLICATION_CREDENTIALS=./service-account.json node scripts/sync.mjs --apply
 *   ... --apply --finalize
 */
import { FieldValue } from "firebase-admin/firestore";
import { computePoints } from "../src/lib/scoring.ts";
import {
  effectiveStatus,
  gameStart,
  seasonFromDeadline,
  seasonOver,
} from "../src/lib/season.ts";
import { getDeathStatuses } from "../src/lib/wikidata.ts";
import { APPLY, createWriter, footer, initDb, toDate } from "./lib/admin.mjs";

const FINALIZE = process.argv.includes("--finalize");
const db = initDb();
const w = createWriter(db);
const now = new Date();
const log = (m) => ({ message: m, timestamp: new Date() });

const groupsSnap = await db.collection("groups").get();
const groups = [];

for (const g of groupsSnap.docs) {
  const data = g.data();
  const deadline = toDate(data.deadline) ?? now;
  const group = {
    id: g.id,
    ref: g.ref,
    name: data.name,
    status: data.status,
    deadline,
    season: typeof data.season === "number" ? data.season : seasonFromDeadline(deadline),
    closedAt: toDate(data.closedAt),
    maxBets: data.settings?.maxBets ?? 0,
  };
  groups.push(group);

  const update = {};
  if (typeof data.season !== "number") update.season = group.season;
  if (group.status === "draft" && effectiveStatus(group, now) === "activo") {
    update.status = "activo";
    update.closedAt = deadline;
    update.activityLog = FieldValue.arrayUnion(log("Plazo cumplido: listas cerradas automáticamente."));
    group.status = "activo";
    group.closedAt = deadline;
  }
  if (Object.keys(update).length) {
    console.log(`📅 ${group.name} [${g.id}]: ${Object.keys(update).filter((k) => k !== "activityLog").map((k) => `${k}=${k === "closedAt" ? deadline.toISOString() : update[k]}`).join(", ")}`);
    w.add((b) => b.update(g.ref, update));
  }
}

// Apuestas de grupos que no están finalizados
const active = groups.filter((g) => g.status !== "finalizado");
const listsByGroup = new Map();
const membersByGroup = new Map();
const ids = new Set();
for (const g of active) {
  const [lists, members] = await Promise.all([
    g.ref.collection("lists").get(),
    g.ref.collection("members").get(),
  ]);
  listsByGroup.set(g.id, lists.docs);
  membersByGroup.set(g.id, new Map(members.docs.map((m) => [m.id, m])));
  lists.docs.forEach((l) => (l.data().bets ?? []).forEach((b) => ids.add(b.wikidataId)));
}

console.log(`\n🔎 Consultando ${ids.size} famosos en Wikidata...`);
const statuses = await getDeathStatuses([...ids]);
const deceasedIds = Object.entries(statuses).filter(([, s]) => s.deceased);
console.log(`   ${deceasedIds.length} fallecidos según Wikidata.\n`);

let pointChanges = 0;
for (const g of active) {
  const members = membersByGroup.get(g.id);
  const newDeaths = new Set();
  for (const list of listsByGroup.get(g.id)) {
    const member = members.get(list.id);
    if (!member) continue;
    const bets = list.data().bets ?? [];
    let changed = false;
    const newBets = bets.map((b) => {
      const s = statuses[b.wikidataId];
      if (!s?.deceased) return b;
      const diedAt = s.diedAt ?? b.diedAt ?? null;
      if (b.status === "deceased" && b.diedAt === diedAt) return b;
      if (b.status !== "deceased") newDeaths.add(b.name);
      changed = true;
      return { ...b, status: "deceased", diedAt };
    });
    if (changed) w.add((b) => b.update(list.ref, { bets: newBets, updatedAt: new Date() }));

    if (effectiveStatus(g, now) === "draft") continue;
    const points = computePoints(newBets, g);
    const old = member.data().points ?? 0;
    if (old !== points) {
      pointChanges += 1;
      console.log(`   ${g.name}: ${list.id} ${old} → ${points} pts`);
      w.add((b) => b.update(member.ref, { points }));
    }
  }
  if (newDeaths.size && effectiveStatus(g, now) !== "draft") {
    console.log(`💀 ${g.name}: ${[...newDeaths].join(", ")}`);
    w.add((b) =>
      b.update(g.ref, {
        activityLog: FieldValue.arrayUnion(...[...newDeaths].map((n) => log(`💀 ${n} ha fallecido`))),
      })
    );
  }
}

// Índice global
for (const [id, s] of deceasedIds) {
  w.add((b) =>
    b.set(db.collection("review-record").doc(id), { status: "deceased", diedAt: s.diedAt, updatedAt: new Date() }, { merge: true })
  );
}

// Finalizar temporadas terminadas
const toFinalize = active.filter((g) => g.status === "activo" && seasonOver(g, now));
if (toFinalize.length) {
  console.log(`\n🏁 Temporadas terminadas: ${toFinalize.map((g) => `${g.name} (${g.season})`).join(", ")}`);
  if (!FINALIZE) console.log("   Añade --finalize para cerrarlas y archivarlas.");
}
if (FINALIZE && APPLY) await w.flush(); // los puntos tienen que estar escritos antes
if (FINALIZE) {
  for (const g of toFinalize) {
    const [members, lists] = await Promise.all([g.ref.collection("members").get(), g.ref.collection("lists").get()]);
    const bets = new Map(lists.docs.map((l) => [l.id, l.data().bets ?? []]));
    const profiles = await Promise.all(members.docs.map((m) => db.collection("profiles").doc(m.id).get()));
    const standings = members.docs
      .map((m, i) => ({
        uid: m.id,
        displayName: profiles[i].data()?.displayName ?? "Jugador",
        points: computePoints(bets.get(m.id) ?? [], g),
        bets: bets.get(m.id) ?? [],
      }))
      .filter((s) => s.bets.length > 0)
      .sort((a, b) => b.points - a.points);
    const best = standings[0]?.points ?? 0;
    const winnerIds = best > 0 ? standings.filter((s) => s.points === best).map((s) => s.uid) : [];
    const names = standings.filter((s) => winnerIds.includes(s.uid)).map((s) => s.displayName);
    console.log(`   ${g.name}: ganador(es) ${names.join(", ") || "—"} con ${best}`);
    const finishedAt = new Date();
    w.add((b) =>
      b.set(g.ref.collection("seasons").doc(String(g.season)), {
        season: g.season, groupName: g.name, closedAt: gameStart(g), finishedAt,
        maxBets: g.maxBets, winnerIds, standings,
      })
    );
    w.add((b) =>
      b.update(g.ref, {
        status: "finalizado", finishedAt, winnerIds,
        activityLog: FieldValue.arrayUnion(
          log(winnerIds.length
            ? `🏆 Temporada ${g.season} terminada. ${winnerIds.length > 1 ? "Ganadores" : "Ganador"}: ${names.join(", ")} con ${best} ${best === 1 ? "punto" : "puntos"}`
            : `Temporada ${g.season} terminada sin puntos para nadie.`)
        ),
      })
    );
  }
}

console.log(`\n${pointChanges} puntuaciones cambian.`);
footer(await w.flush());

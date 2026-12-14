/**
 * Tarea diaria (Vercel Cron, o `npm run sync` a mano). Hace, por orden:
 *
 *  1. Rellena `season` en grupos antiguos y cierra los plazos vencidos.
 *     Al cerrar revisa las listas: rehace las edades con Wikidata y quita
 *     (como fantasmas) a los últimos que no cumplen las reglas del grupo.
 *  2. Busca fallecimientos en Wikidata. Uno nuevo queda PENDIENTE y solo se
 *     confirma si sigue ahí CONFIRM_HOURS después (protege del vandalismo).
 *  3. Aplica los confirmados: marca apuestas, recalcula puntos, crea la
 *     esquela del grupo (events) y apunta la novedad.
 *  4. Mantiene al día las temporadas archivadas de forma provisional (del
 *     1 al 31 de diciembre) y las cierra con ganador el 1 de enero.
 *  5. Finaliza temporadas terminadas y, desde el 1 de diciembre, pasa los
 *     grupos con jugadores a la temporada siguiente.
 *  6. Calcula la popularidad de cada famoso y el perfil público de cada jugador.
 *
 * Sin imports con alias: también se ejecuta con `node` (type stripping).
 */
import { FieldValue, type DocumentReference, type Firestore } from "firebase-admin/firestore";
import type { BetDoc } from "../models/Bet";
import { computeCareer, type SeasonInput } from "../lib/career.ts";
import { betScores, computePoints } from "../lib/scoring.ts";
import {
  effectiveStatus,
  gameStart,
  seasonDeadlineCap,
  seasonEarliestClose,
  seasonEnd,
  seasonFromDeadline,
  seasonListsOpenAt,
  type SeasonInfo,
} from "../lib/season.ts";
import { getDeathStatuses } from "../lib/wikidata.ts";
import { normalizeRuleSet, type RuleSet } from "../lib/age-rules.ts";
import type { GhostBet } from "../models/List";
import { fillBirthDates, trimLists, type ListNotice } from "./settings.ts";

/** Las listas se revisan al cerrar a partir de esta temporada */
export const RULES_FROM_SEASON = 2027;

export const CONFIRM_HOURS = 48;

export type DailyOptions = {
  now?: Date;
  dryRun?: boolean;
  log?: (msg: string) => void;
  /** para pruebas: sustituye la consulta de fechas de nacimiento a Wikidata */
  birthDates?: (ids: string[]) => Promise<Record<string, string | null>>;
};

export type DailySummary = {
  dryRun: boolean;
  groups: number;
  closed: string[];
  /** listas recortadas al cerrar: "Grupo: uid (-n)" */
  trimmed: string[];
  checked: number;
  pending: string[];
  confirmed: string[];
  rejected: string[];
  pointChanges: number;
  newEvents: number;
  finalized: string[];
  rolled: string[];
  profiles: number;
  writes: number;
  /** fallecimientos confirmados en esta ejecución (para los emails) */
  deathEvents: Array<{ groupId: string; groupName: string; season: number; name: string; age: number | null; diedAt: string | null; owners: string[] }>;
};

type Doc = { ref: DocumentReference; data: Record<string, unknown> };
type Player = { uid: string; points: number; bets: BetDoc[]; displayName?: string };

type Group = {
  id: string;
  ref: DocumentReference;
  name: string;
  status: "draft" | "activo" | "finalizado";
  season: number;
  deadline: Date;
  closedAt: Date | null;
  maxBets: number;
  settings: RuleSet;
  nextSettings: RuleSet | null;
  closeCheckedSeason: number | null;
  winnerIds: string[];
  members: Map<string, Doc>;
  lists: Map<string, { ref: DocumentReference; bets: BetDoc[]; ghosts: GhostBet[] }>;
  archives: Map<number, Doc>;
  events: Map<string, Doc>;
  dirty: Record<string, unknown>;
  log: string[];
};

function toDate(v: unknown): Date | null {
  if (!v) return null;
  if (v instanceof Date) return v;
  if (typeof (v as { toDate?: unknown }).toDate === "function") {
    return (v as { toDate: () => Date }).toDate();
  }
  const d = new Date(v as string);
  return isNaN(d.getTime()) ? null : d;
}

/** Escritor por lotes que no escribe nada en modo simulación. */
function makeWriter(db: Firestore, dryRun: boolean) {
  let batch = db.batch();
  let ops = 0;
  let total = 0;
  const commits: Promise<unknown>[] = [];
  return {
    set(ref: DocumentReference, data: Record<string, unknown>, merge = false) {
      total += 1;
      if (dryRun) return;
      batch.set(ref, data, { merge });
      bump();
    },
    update(ref: DocumentReference, data: Record<string, unknown>) {
      total += 1;
      if (dryRun) return;
      batch.update(ref, data);
      bump();
    },
    delete(ref: DocumentReference) {
      total += 1;
      if (dryRun) return;
      batch.delete(ref);
      bump();
    },
    async flush() {
      if (!dryRun && ops > 0) {
        commits.push(batch.commit());
        batch = db.batch();
        ops = 0;
      }
      await Promise.all(commits.splice(0));
      return total;
    },
  };
  function bump() {
    ops += 1;
    if (ops >= 400) {
      commits.push(batch.commit());
      batch = db.batch();
      ops = 0;
    }
  }
}

const logEntry = (message: string, now: Date) => ({ message, timestamp: now });

export async function runDaily(db: Firestore, opts: DailyOptions = {}): Promise<DailySummary> {
  const now = opts.now ?? new Date();
  const dryRun = !!opts.dryRun;
  const log = opts.log ?? (() => {});
  const w = makeWriter(db, dryRun);
  const summary: DailySummary = {
    dryRun, groups: 0, closed: [], trimmed: [], checked: 0, pending: [], confirmed: [], rejected: [],
    pointChanges: 0, newEvents: 0, finalized: [], rolled: [], profiles: 0, writes: 0, deathEvents: [],
  };

  // ------------------------------------------------------------------ carga
  const groupsSnap = await db.collection("groups").get();
  const groups: Group[] = await Promise.all(
    groupsSnap.docs.map(async (g) => {
      const d = g.data();
      const deadline = toDate(d.deadline) ?? now;
      const [members, lists, seasons, events] = await Promise.all([
        g.ref.collection("members").get(),
        g.ref.collection("lists").get(),
        g.ref.collection("seasons").get(),
        g.ref.collection("events").get(),
      ]);
      const group: Group = {
        id: g.id,
        ref: g.ref,
        name: (d.name as string) ?? "",
        status: d.status,
        season: typeof d.season === "number" ? d.season : seasonFromDeadline(deadline),
        deadline,
        closedAt: toDate(d.closedAt),
        maxBets: d.settings?.maxBets ?? 0,
        settings: normalizeRuleSet(d.settings),
        nextSettings: d.nextSettings ? normalizeRuleSet(d.nextSettings) : null,
        closeCheckedSeason: typeof d.closeCheckedSeason === "number" ? d.closeCheckedSeason : null,
        winnerIds: d.winnerIds ?? [],
        members: new Map(members.docs.map((m) => [m.id, { ref: m.ref, data: m.data() }])),
        lists: new Map(
          lists.docs.map((l) => [l.id, { ref: l.ref, bets: l.data().bets ?? [], ghosts: l.data().ghosts ?? [] }])
        ),
        archives: new Map(seasons.docs.map((s) => [Number(s.id), { ref: s.ref, data: s.data() }])),
        events: new Map(events.docs.map((e) => [e.id, { ref: e.ref, data: e.data() }])),
        dirty: {},
        log: [],
      };
      if (typeof d.season !== "number") group.dirty.season = group.season;
      return group;
    })
  );
  summary.groups = groups.length;
  const info = (g: Group): SeasonInfo => ({
    status: g.status, deadline: g.deadline, season: g.season, closedAt: g.closedAt,
  });
  const archiveInfo = (a: Doc, season: number): SeasonInfo => {
    const closedAt = toDate(a.data.closedAt);
    return {
      status: "activo",
      deadline: toDate(a.data.deadline) ?? closedAt ?? new Date(`${season}-01-01`),
      season,
      closedAt,
    };
  };
  const isFinal = (a: Doc) => a.data.final !== false;

  // ------------------------------------------------- 1. cierres por plazo
  for (const g of groups) {
    // Plazos fuera de la ventana (grupos creados antes de las reglas nuevas):
    // nadie puede cerrar antes del 1 de enero ni después del 1 de febrero.
    if (
      g.status === "draft" &&
      (g.deadline.getTime() < seasonEarliestClose(g.season).getTime() ||
        g.deadline.getTime() > seasonDeadlineCap(g.season).getTime())
    ) {
      const cap = seasonDeadlineCap(g.season);
      log(`📅 ${g.name}: plazo ${g.deadline.toISOString()} → ${cap.toISOString()}`);
      g.deadline = cap;
      g.dirty.deadline = cap;
      g.log.push("Cierre de listas ajustado al 1 de febrero.");
    }
    if (g.status === "draft" && effectiveStatus(info(g), now) === "activo") {
      g.status = "activo";
      g.closedAt = g.deadline;
      g.dirty.status = "activo";
      g.dirty.closedAt = g.deadline;
      g.log.push("Plazo cumplido: listas cerradas automáticamente.");
      summary.closed.push(g.name);
      log(`📅 ${g.name}: listas cerradas (plazo ${g.deadline.toISOString()})`);
    }
  }

  // ------------------------------- 1b. revisión de listas recién cerradas
  const toReview = groups.filter(
    (g) =>
      g.status === "activo" &&
      g.season >= RULES_FROM_SEASON &&
      g.closeCheckedSeason !== g.season &&
      effectiveStatus(info(g), now) === "activo"
  );
  if (toReview.length) {
    const rows = toReview.flatMap((g) =>
      [...g.lists.entries()]
        .filter(([uid]) => g.members.has(uid))
        .map(([uid, l]) => ({ g, uid, ref: l.ref, bets: l.bets, ghosts: l.ghosts, before: JSON.stringify(l.bets) }))
    );
    let fetched = true;
    try {
      // Edades sacadas de nuevo de Wikidata: no nos fiamos de lo que mandó el navegador
      await fillBirthDates(rows, { refresh: true, fetcher: opts.birthDates });
    } catch (err) {
      fetched = false;
      log(`⚠️  No se pudieron consultar las edades en Wikidata (${(err as Error).message}). Se reintenta mañana.`);
    }
    if (fetched) {
      for (const g of toReview) {
        const mine = rows.filter((r) => r.g === g);
        const changes = trimLists(mine, g.settings, g.season, "close", now);
        const byUid = new Map(changes.map((c) => [c.list.uid, c]));
        for (const r of mine) {
          const c = byUid.get(r.uid);
          const l = g.lists.get(r.uid)!;
          if (c) {
            l.bets = c.kept;
            l.ghosts = c.ghosts;
            w.update(r.ref, { bets: c.kept, ghosts: c.ghosts, updatedAt: now });
            const member = g.members.get(r.uid)!;
            member.data.betCount = c.kept.length;
            w.update(member.ref, { betCount: c.kept.length });
            const notice: ListNotice = {
              groupId: g.id, groupName: g.name, season: g.season, reason: "close",
              names: c.dropped.map((d) => d.name), at: now,
            };
            w.set(db.collection("users").doc(r.uid), { listNotices: FieldValue.arrayUnion(notice) }, true);
            summary.trimmed.push(`${g.name}: ${r.uid} (-${c.dropped.length})`);
            log(`✂️  ${g.name}: ${r.uid} pierde ${c.dropped.map((d) => d.name).join(", ")}`);
          } else if (JSON.stringify(r.bets) !== r.before) {
            l.bets = r.bets;
            w.update(r.ref, { bets: r.bets });
          }
        }
        if (changes.length) {
          g.log.push(
            `Revisión de listas: ${changes.length} ${changes.length === 1 ? "lista no cumplía" : "listas no cumplían"} las reglas y ${changes.length === 1 ? "ha perdido" : "han perdido"} a alguien.`
          );
        }
        g.closeCheckedSeason = g.season;
        g.dirty.closeCheckedSeason = g.season;
      }
    }
  }

  // --------------------------------------- 2. detección con confirmación
  const alive = new Set<string>();
  const names = new Map<string, string>();
  const collect = (bets: BetDoc[]) =>
    bets.forEach((b) => {
      names.set(b.wikidataId, b.name);
      if (b.status !== "deceased") alive.add(b.wikidataId);
    });
  for (const g of groups) {
    if (g.status === "finalizado") continue;
    g.lists.forEach((l) => collect(l.bets));
  }
  for (const g of groups) {
    g.archives.forEach((a) => {
      if (!isFinal(a)) ((a.data.standings as Player[]) ?? []).forEach((s) => collect(s.bets ?? []));
    });
  }

  const deathsSnap = await db.collection("deaths").get();
  const deaths = new Map(deathsSnap.docs.map((d) => [d.id, d.data()]));
  const toCheck = new Set([
    ...alive,
    ...[...deaths.entries()].filter(([, d]) => d.status === "pending").map(([id]) => id),
  ]);
  summary.checked = toCheck.size;
  log(`🔎 Consultando ${toCheck.size} famosos en Wikidata…`);
  const statuses = await getDeathStatuses([...toCheck]);

  for (const id of toCheck) {
    const st = statuses[id];
    const prev = deaths.get(id);
    const ref = db.collection("deaths").doc(id);
    const name = names.get(id) ?? (prev?.name as string) ?? id;
    if (st?.deceased) {
      if (!prev || prev.status === "rejected") {
        const d = { status: "pending", name, diedAt: st.diedAt, firstSeenAt: now };
        deaths.set(id, d);
        w.set(ref, d);
        summary.pending.push(name);
        log(`⏳ ${name}: fallecimiento detectado, pendiente de confirmar`);
      } else if (prev.status === "pending") {
        const since = toDate(prev.firstSeenAt) ?? now;
        if (now.getTime() - since.getTime() >= CONFIRM_HOURS * 3600_000) {
          const d = { ...prev, status: "confirmed", diedAt: st.diedAt ?? prev.diedAt ?? null, confirmedAt: now };
          deaths.set(id, d);
          w.set(ref, d);
          summary.confirmed.push(name);
          log(`† ${name}: confirmado`);
        }
      }
    } else if (st && prev?.status === "pending") {
      // Desapareció de Wikidata antes de confirmarse: falsa alarma
      const d = { ...prev, status: "rejected", rejectedAt: now };
      deaths.set(id, d);
      w.set(ref, d);
      summary.rejected.push(name);
      log(`✗ ${name}: retirado de Wikidata, descartado`);
    }
  }
  const confirmed = new Map(
    [...deaths.entries()]
      .filter(([, d]) => d.status === "confirmed")
      .map(([id, d]) => [id, (d.diedAt as string) ?? null])
  );

  // Marca las apuestas fallecidas confirmadas
  const applyDeaths = (bets: BetDoc[]) => {
    let changed = false;
    const out = bets.map((b) => {
      if (!confirmed.has(b.wikidataId)) return b;
      const diedAt = confirmed.get(b.wikidataId) ?? b.diedAt ?? null;
      if (b.status === "deceased" && (b.diedAt ?? null) === diedAt) return b;
      changed = true;
      return { ...b, status: "deceased" as const, diedAt };
    });
    return { bets: out, changed };
  };

  // Crea o actualiza la esquela de un grupo para una temporada
  const upsertEvents = (g: Group, season: number, players: Player[], si: SeasonInfo, isNew: Set<string>) => {
    const byWid = new Map<string, { bet: BetDoc; owners: string[] }>();
    for (const p of players) {
      for (const b of p.bets) {
        if (!betScores(b, si)) continue;
        const row = byWid.get(b.wikidataId) ?? { bet: b, owners: [] };
        row.owners.push(p.uid);
        byWid.set(b.wikidataId, row);
      }
    }
    for (const [wid, { bet, owners }] of byWid) {
      const id = `${season}_${wid}`;
      const existing = g.events.get(id);
      if (existing) {
        const prevOwners = ((existing.data.owners as string[]) ?? []).slice().sort().join(",");
        if (prevOwners !== owners.slice().sort().join(",")) {
          w.update(existing.ref, { owners });
          existing.data.owners = owners;
        }
        continue;
      }
      const fresh = isNew.has(wid);
      const data = {
        type: "death", season, wikidataId: wid, name: bet.name, snippet: bet.snippet ?? "",
        age: bet.age ?? null, diedAt: bet.diedAt ?? null, owners, candles: [],
        createdAt: fresh ? now : toDate(bet.diedAt) ?? now,
        backfilled: !fresh,
      };
      const ref = g.ref.collection("events").doc(id);
      g.events.set(id, { ref, data });
      w.set(ref, data);
      if (fresh) {
        summary.newEvents += 1;
        summary.deathEvents.push({
          groupId: g.id, groupName: g.name, season, name: bet.name,
          age: bet.age ?? null, diedAt: bet.diedAt ?? null, owners,
        });
        g.dirty.lastEventAt = now;
        g.log.push(`💀 ${bet.name} ha fallecido`);
        log(`💀 ${g.name} (${season}): ${bet.name} → +1 para ${owners.length} jugador(es)`);
      }
    }
  };

  // --------------------------------------- 3. listas de la temporada actual
  for (const g of groups) {
    if (g.status === "finalizado") continue;
    const si = info(g);
    const open = effectiveStatus(si, now) === "draft";
    const isNew = new Set<string>();
    for (const [uid, l] of g.lists) {
      const { bets, changed } = applyDeaths(l.bets);
      if (changed) {
        bets.forEach((b, i) => {
          if (b.status === "deceased" && l.bets[i].status !== "deceased") isNew.add(b.wikidataId);
        });
        l.bets = bets;
        w.update(l.ref, { bets, updatedAt: now });
      }
      const member = g.members.get(uid);
      if (!member || open) continue;
      const points = computePoints(bets, si);
      if ((member.data.points ?? 0) !== points) {
        summary.pointChanges += 1;
        log(`   ${g.name}: ${uid} ${member.data.points ?? 0} → ${points}`);
        member.data.points = points;
        w.update(member.ref, { points });
      }
    }
    if (!open) {
      const players = [...g.lists.entries()]
        .filter(([uid, l]) => g.members.has(uid) && l.bets.length)
        .map(([uid, l]) => ({ uid, points: (g.members.get(uid)!.data.points as number) ?? 0, bets: l.bets }));
      upsertEvents(g, g.season, players, si, isNew);
    }
  }

  // ------------------------- 4. temporadas archivadas aún en juego (diciembre)
  for (const g of groups) {
    for (const [season, a] of g.archives) {
      if (isFinal(a)) continue;
      const si = archiveInfo(a, season);
      const isNew = new Set<string>();
      let changed = false;
      const standings = ((a.data.standings as Player[]) ?? []).map((s) => {
        const r = applyDeaths(s.bets ?? []);
        r.bets.forEach((b, i) => {
          if (b.status === "deceased" && s.bets[i].status !== "deceased") isNew.add(b.wikidataId);
        });
        const points = computePoints(r.bets, si);
        if (r.changed || points !== s.points) changed = true;
        return { ...s, bets: r.bets, points };
      });
      standings.sort((x, y) => y.points - x.points);
      upsertEvents(g, season, standings, si, isNew);

      const over = now.getTime() >= seasonEnd(season).getTime();
      if (over) {
        const best = standings[0]?.points ?? 0;
        const winnerIds = best > 0 ? standings.filter((s) => s.points === best).map((s) => s.uid) : [];
        const winners = standings.filter((s) => winnerIds.includes(s.uid)).map((s) => s.displayName);
        a.data = { ...a.data, standings, final: true, winnerIds, finishedAt: now };
        w.update(a.ref, { standings, final: true, winnerIds, finishedAt: now });
        g.log.push(
          winnerIds.length
            ? `🏆 Temporada ${season} terminada. ${winnerIds.length > 1 ? "Ganadores" : "Ganador"}: ${winners.join(", ")} con ${best} ${best === 1 ? "punto" : "puntos"}`
            : `Temporada ${season} terminada sin puntos para nadie.`
        );
        summary.finalized.push(`${g.name} (${season})`);
        log(`🏁 ${g.name}: temporada ${season} cerrada`);
      } else if (changed) {
        a.data = { ...a.data, standings };
        w.update(a.ref, { standings });
      }
    }
  }

  // ------------------------------- 5a. finalizar temporadas en curso vencidas
  const profileNames = new Map<string, string>();
  const nameOf = async (uid: string) => {
    if (!profileNames.has(uid)) {
      const p = await db.collection("profiles").doc(uid).get();
      profileNames.set(uid, (p.data()?.displayName as string) ?? "Jugador");
    }
    return profileNames.get(uid)!;
  };
  const snapshotStandings = async (g: Group) => {
    const players = [...g.lists.entries()].filter(([uid, l]) => g.members.has(uid) && l.bets.length);
    const out = [];
    for (const [uid, l] of players) {
      out.push({
        uid,
        displayName: await nameOf(uid),
        points: computePoints(l.bets, info(g)),
        bets: l.bets,
      });
    }
    return out.sort((a, b) => b.points - a.points);
  };

  for (const g of groups) {
    if (g.status !== "activo" || now.getTime() < seasonEnd(g.season).getTime()) continue;
    const standings = await snapshotStandings(g);
    const best = standings[0]?.points ?? 0;
    const winnerIds = best > 0 ? standings.filter((s) => s.points === best).map((s) => s.uid) : [];
    const winners = standings.filter((s) => winnerIds.includes(s.uid)).map((s) => s.displayName);
    const data = {
      season: g.season, final: true, groupName: g.name, deadline: g.deadline,
      closedAt: gameStart(info(g)), finishedAt: now, maxBets: g.maxBets, rules: g.settings.rules,
      winnerIds, standings,
    };
    const ref = g.ref.collection("seasons").doc(String(g.season));
    g.archives.set(g.season, { ref, data });
    w.set(ref, data);
    g.status = "finalizado";
    g.winnerIds = winnerIds;
    Object.assign(g.dirty, { status: "finalizado", finishedAt: now, winnerIds });
    g.log.push(
      winnerIds.length
        ? `🏆 Temporada ${g.season} terminada. ${winnerIds.length > 1 ? "Ganadores" : "Ganador"}: ${winners.join(", ")} con ${best} ${best === 1 ? "punto" : "puntos"}`
        : `Temporada ${g.season} terminada sin puntos para nadie.`
    );
    summary.finalized.push(`${g.name} (${g.season})`);
    log(`🏁 ${g.name}: temporada ${g.season} finalizada`);
  }

  // ---------------------- 5b. desde el 1 de diciembre, temporada siguiente
  for (const g of groups) {
    if (g.status === "draft") continue;
    const next = g.season + 1;
    if (now.getTime() < seasonListsOpenAt(next).getTime()) continue;
    const players = [...g.lists.entries()].filter(([uid, l]) => g.members.has(uid) && l.bets.length);
    const hadPlayers = players.length > 0 || g.archives.has(g.season);
    if (!hadPlayers) continue; // grupos que nunca jugaron: los limpia cleanup

    if (g.status === "activo") {
      const standings = await snapshotStandings(g);
      const data = {
        season: g.season, final: false, groupName: g.name, deadline: g.deadline,
        closedAt: gameStart(info(g)), finishedAt: null, maxBets: g.maxBets, rules: g.settings.rules,
        winnerIds: [], standings,
      };
      const ref = g.ref.collection("seasons").doc(String(g.season));
      g.archives.set(g.season, { ref, data });
      w.set(ref, data);
    }
    for (const [, l] of g.lists) w.delete(l.ref);
    for (const [, m] of g.members) {
      if ((m.data.points ?? 0) !== 0 || (m.data.betCount ?? 0) !== 0) {
        w.update(m.ref, { points: 0, betCount: 0 });
      }
    }
    g.lists.clear();
    const was = g.season;
    g.season = Math.max(next, now.getTime() > seasonDeadlineCap(next).getTime() ? next + 1 : next);
    g.status = "draft";
    g.deadline = seasonDeadlineCap(g.season);
    g.closedAt = null;
    Object.assign(g.dirty, {
      season: g.season, status: "draft", deadline: g.deadline,
      closedAt: null, finishedAt: null, winnerIds: [],
    });
    if (g.nextSettings) {
      // Cambios de reglas guardados para esta temporada
      g.settings = g.nextSettings;
      g.maxBets = g.nextSettings.maxBets;
      g.nextSettings = null;
      g.dirty.settings = { maxBets: g.settings.maxBets, rules: g.settings.rules };
      g.dirty.nextSettings = FieldValue.delete();
    }
    g.log.push(
      `Arranca la temporada ${g.season}: listas abiertas hasta el 1 de febrero.` +
        (g.archives.get(was)?.data.final === false ? ` La ${was} sigue sumando puntos hasta el 31 de diciembre.` : "")
    );
    summary.rolled.push(`${g.name} (${was} → ${g.season})`);
    log(`↻ ${g.name}: temporada ${was} → ${g.season}`);
  }

  // Guardar cambios del documento del grupo
  for (const g of groups) {
    const update: Record<string, unknown> = { ...g.dirty };
    if (g.log.length) update.activityLog = FieldValue.arrayUnion(...g.log.map((m) => logEntry(m, now)));
    if (Object.keys(update).length) w.update(g.ref, update);
  }

  // --------------------------------------- 6a. popularidad de los famosos
  // Solo listas ya cerradas: nunca revela nada de listas secretas.
  const closedSeasons = new Map<number, Map<string, number>>();
  const countBets = (season: number, bets: BetDoc[]) => {
    const m = closedSeasons.get(season) ?? new Map<string, number>();
    bets.forEach((b) => m.set(b.wikidataId, (m.get(b.wikidataId) ?? 0) + 1));
    closedSeasons.set(season, m);
  };
  for (const g of groups) {
    if (g.status !== "draft") g.lists.forEach((l) => countBets(g.season, l.bets));
    g.archives.forEach((a, season) =>
      ((a.data.standings as Player[]) ?? []).forEach((s) => countBets(season, s.bets ?? []))
    );
  }
  if (closedSeasons.size) {
    const season = Math.max(...closedSeasons.keys());
    const counts = Object.fromEntries(closedSeasons.get(season)!);
    w.set(db.collection("stats").doc("popularity"), { season, counts, updatedAt: now });
  }

  // ---------------------------------------- 6b. perfiles públicos (carrera)
  const inputs: SeasonInput[] = [];
  const players = new Set<string>();
  for (const g of groups) {
    g.archives.forEach((a, season) => {
      const standings = ((a.data.standings as Player[]) ?? []).filter((s) => (s.bets ?? []).length);
      standings.forEach((s) => players.add(s.uid));
      const si = archiveInfo(a, season);
      inputs.push({
        groupId: g.id, groupName: (a.data.groupName as string) || g.name, season,
        deadline: si.deadline, closedAt: si.closedAt ?? null, final: isFinal(a), open: false,
        winnerIds: (a.data.winnerIds as string[]) ?? [],
        players: standings.map((s) => ({ uid: s.uid, points: s.points, bets: s.bets })),
      });
    });
    if (g.status !== "finalizado" && !g.archives.has(g.season)) {
      const open = effectiveStatus(info(g), now) === "draft";
      const ps = [...g.lists.entries()]
        .filter(([uid, l]) => g.members.has(uid) && l.bets.length)
        .map(([uid, l]) => ({ uid, points: (g.members.get(uid)!.data.points as number) ?? 0, bets: l.bets }));
      ps.forEach((p) => players.add(p.uid));
      inputs.push({
        groupId: g.id, groupName: g.name, season: g.season, deadline: g.deadline,
        closedAt: g.closedAt, final: false, open, winnerIds: [], players: ps,
      });
    }
  }
  for (const uid of players) {
    const c = computeCareer(uid, inputs);
    w.set(
      db.collection("profiles").doc(uid),
      {
        career: {
          totalPoints: c.totalPoints,
          wins: c.wins,
          seasonsPlayed: c.seasons.filter((s) => !s.live).length,
          achievements: c.achievements,
          seasons: c.seasons.map(({ groupId: _g, ...s }) => { void _g; return s; }),
          hits: c.hits.slice(0, 20),
          updatedAt: now,
        },
      },
      true
    );
    summary.profiles += 1;
  }

  summary.writes = await w.flush();
  return summary;
}

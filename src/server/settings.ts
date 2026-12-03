/**
 * Cambios de tamaño de lista y reglas de edad de un grupo.
 *
 * - Mientras las listas están abiertas y faltan más de LOCK_DAYS días para el
 *   cierre, el cambio se aplica YA: las listas que dejan de cumplir pierden a
 *   los últimos que sobran, que pasan a "fantasmas", y su dueño recibe un aviso.
 * - Si quedan menos de LOCK_DAYS días (y alguien tiene ya lista) o la
 *   temporada ya está cerrada, se guarda para la temporada siguiente.
 *
 * También aquí: la revisión de listas al cerrar (closeCheck), que rehace las
 * edades con Wikidata y quita lo que no cumple.
 *
 * Sin imports con alias: también se ejecuta con `node` (type stripping).
 */
import { FieldValue, type DocumentReference, type Firestore } from "firebase-admin/firestore";
import {
  normalizeRuleSet,
  sameRuleSet,
  trimList,
  trimReason,
  validateRuleSet,
  type GhostReason,
  type RuleSet,
} from "../lib/age-rules.ts";
import { effectiveStatus, seasonFromDeadline } from "../lib/season.ts";
import { getBirthDates } from "../lib/wikidata.ts";
import type { BetDoc } from "../models/Bet";
import type { GhostBet } from "../models/List";

export const LOCK_DAYS = 14;
const DAY = 86400_000;

/** Fecha a partir de la cual las reglas de la temporada ya no se pueden tocar. */
export function rulesLockAt(deadline: Date): Date {
  return new Date(deadline.getTime() - LOCK_DAYS * DAY);
}

export class SettingsError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

function toDate(v: unknown): Date | null {
  if (!v) return null;
  if (v instanceof Date) return v;
  if (typeof (v as { toDate?: unknown }).toDate === "function") return (v as { toDate: () => Date }).toDate();
  const d = new Date(v as string);
  return isNaN(d.getTime()) ? null : d;
}

export type ListNotice = {
  groupId: string;
  groupName: string;
  season: number;
  reason: GhostReason;
  names: string[];
  at: Date;
};

type ListRow = { uid: string; ref: DocumentReference; bets: BetDoc[]; ghosts: GhostBet[] };

/** Rellena birthDate en las apuestas que no la tienen (o en todas con `refresh`). */
export async function fillBirthDates(
  lists: ListRow[],
  { refresh = false, fetcher = getBirthDates } = {}
): Promise<number> {
  const ids = new Set<string>();
  for (const l of lists) for (const b of l.bets) if (refresh || b.birthDate === undefined) ids.add(b.wikidataId);
  if (!ids.size) return 0;
  const dates = await fetcher([...ids]);
  let changed = 0;
  for (const l of lists) {
    l.bets = l.bets.map((b) => {
      if (!(b.wikidataId in dates)) return b.birthDate === undefined ? { ...b, birthDate: null } : b;
      const birthDate = dates[b.wikidataId];
      if (b.birthDate === birthDate) return b;
      changed += 1;
      return { ...b, birthDate };
    });
  }
  return changed;
}

/**
 * Recorta cada lista con `set`. Devuelve qué cambió (no escribe nada).
 */
export function trimLists(lists: ListRow[], set: RuleSet, season: number, reason: GhostReason, now: Date) {
  const changes: Array<{ list: ListRow; kept: BetDoc[]; ghosts: GhostBet[]; dropped: BetDoc[] }> = [];
  for (const l of lists) {
    const { kept, dropped } = trimList(l.bets, set, season);
    if (!dropped.length) continue;
    const droppedIds = new Set(dropped.map((d) => d.wikidataId));
    const ghosts: GhostBet[] = [
      ...l.ghosts.filter((g) => !droppedIds.has(g.wikidataId)),
      ...dropped.map((d) => ({ ...d, reason, removedAt: now.toISOString() })),
    ];
    changes.push({ list: l, kept, ghosts, dropped });
  }
  return changes;
}

async function loadLists(groupRef: DocumentReference, members: Set<string>): Promise<ListRow[]> {
  const snap = await groupRef.collection("lists").get();
  return snap.docs
    .filter((d) => members.has(d.id))
    .map((d) => ({
      uid: d.id,
      ref: d.ref,
      bets: (d.data().bets as BetDoc[]) ?? [],
      ghosts: (d.data().ghosts as GhostBet[]) ?? [],
    }));
}

export type ApplyResult = {
  target: "current" | "next" | "none";
  season: number;
  /** listas que pierden a alguien */
  affectedLists: number;
  /** famosos que pasan a fantasma */
  removed: number;
  dryRun: boolean;
};

/**
 * Aplica un cambio de configuración pedido por `actorUid`.
 * `dryRun`: calcula el efecto sin escribir (para el aviso de confirmación).
 */
export async function applyGroupSettings(
  db: Firestore,
  input: {
    groupId: string;
    actorUid: string;
    settings: unknown;
    now?: Date;
    dryRun?: boolean;
    fetcher?: (ids: string[]) => Promise<Record<string, string | null>>;
  }
): Promise<ApplyResult> {
  const now = input.now ?? new Date();
  const dryRun = !!input.dryRun;
  const groupRef = db.collection("groups").doc(input.groupId);
  const [groupSnap, actorMember, actorUser] = await Promise.all([
    groupRef.get(),
    groupRef.collection("members").doc(input.actorUid).get(),
    db.collection("users").doc(input.actorUid).get(),
  ]);
  if (!groupSnap.exists) throw new SettingsError("El grupo no existe.", 404);
  const globalAdmin = ["admin", "creator"].includes(actorUser.data()?.role);
  if (actorMember.data()?.role !== "admin" && !globalAdmin) {
    throw new SettingsError("Solo los administradores del grupo pueden cambiar las reglas.", 403);
  }

  const set = normalizeRuleSet(input.settings as { maxBets?: unknown; rules?: unknown });
  const errors = validateRuleSet(set);
  if (errors.length) throw new SettingsError(errors[0].message);

  const g = groupSnap.data()!;
  const deadline = toDate(g.deadline) ?? now;
  const season = typeof g.season === "number" ? g.season : seasonFromDeadline(deadline);
  const current = normalizeRuleSet(g.settings);
  const open = effectiveStatus({ status: g.status, deadline, season, closedAt: toDate(g.closedAt) }, now) === "draft";

  const membersSnap = await groupRef.collection("members").get();
  const members = new Set(membersSnap.docs.map((m) => m.id));
  const lists = open ? await loadLists(groupRef, members) : [];
  const anyList = lists.some((l) => l.bets.length > 0);
  const locked = now.getTime() >= rulesLockAt(deadline).getTime();
  const target: ApplyResult["target"] = open && (!locked || !anyList) ? "current" : "next";
  const nextSeason = target === "current" ? season : season + 1;

  // ----- temporada siguiente: solo se guarda
  if (target === "next") {
    const pending = g.nextSettings ? normalizeRuleSet(g.nextSettings) : current;
    if (sameRuleSet(pending, set)) return { target: "none", season: nextSeason, affectedLists: 0, removed: 0, dryRun };
    if (!dryRun) {
      await groupRef.update({
        nextSettings: sameRuleSet(current, set) ? FieldValue.delete() : { maxBets: set.maxBets, rules: set.rules },
        activityLog: FieldValue.arrayUnion({
          message: `Reglas cambiadas para la temporada ${nextSeason}.`,
          timestamp: now,
        }),
      });
    }
    return { target: "next", season: nextSeason, affectedLists: 0, removed: 0, dryRun };
  }

  // ----- temporada actual
  if (sameRuleSet(current, set)) {
    if (g.nextSettings && !dryRun) await groupRef.update({ nextSettings: FieldValue.delete() });
    return { target: "none", season, affectedLists: 0, removed: 0, dryRun };
  }

  await fillBirthDates(lists, { fetcher: input.fetcher });
  const reason = trimReason(current, set);
  const changes = trimLists(lists, set, season, reason, now);
  const removed = changes.reduce((n, c) => n + c.dropped.length, 0);
  if (dryRun) return { target: "current", season, affectedLists: changes.length, removed, dryRun };

  const batch = db.batch();
  const byUid = new Map(changes.map((c) => [c.list.uid, c]));
  for (const l of lists) {
    const c = byUid.get(l.uid);
    // Las edades nuevas se guardan aunque no se quite a nadie
    batch.update(l.ref, c ? { bets: c.kept, ghosts: c.ghosts, updatedAt: now } : { bets: l.bets });
    if (c) {
      batch.update(groupRef.collection("members").doc(l.uid), { betCount: c.kept.length });
      const notice: ListNotice = {
        groupId: input.groupId,
        groupName: g.name ?? "",
        season,
        reason,
        names: c.dropped.map((d) => d.name),
        at: now,
      };
      batch.set(db.collection("users").doc(l.uid), { listNotices: FieldValue.arrayUnion(notice) }, { merge: true });
    }
  }
  batch.update(groupRef, {
    settings: { maxBets: set.maxBets, rules: set.rules },
    nextSettings: FieldValue.delete(),
    activityLog: FieldValue.arrayUnion({
      message: removed
        ? `Reglas cambiadas. ${changes.length} ${changes.length === 1 ? "lista ha perdido" : "listas han perdido"} a alguien.`
        : "Reglas cambiadas.",
      timestamp: now,
    }),
  });
  await batch.commit();
  return { target: "current", season, affectedLists: changes.length, removed, dryRun };
}

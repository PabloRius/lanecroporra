/**
 * Datos públicos y anónimos para las páginas del blog que se actualizan solas:
 * - famosos más elegidos de una temporada (cuántas listas los llevan)
 * - famosos de las listas que han muerto en un año
 *
 * Nunca sale quién lleva a quién. Mientras las listas están abiertas solo se
 * publica a quien está en al menos MIN_LISTS listas de MIN_GROUPS grupos
 * distintos, para que no se pueda deducir la lista secreta de nadie.
 *
 * Sin imports con alias: también lo usan los tests con `node`.
 */
import type { Firestore } from "firebase-admin/firestore";
import { ageOn } from "../lib/age-rules.ts";

export const MIN_LISTS = 3;
export const MIN_GROUPS = 2;

type RawBet = { wikidataId?: string; name?: string; birthDate?: string | null; age?: number | null; status?: string; diedAt?: string | null };

export type Pick = {
  wikidataId: string;
  name: string;
  lists: number;
  groups: number;
  age: number | null;
  birthDate: string | null;
  deceased: boolean;
  diedAt: string | null;
};

export type SeasonPicks = { season: number; lists: number; groups: number; picks: Pick[] };

/** Cuenta, para una temporada, en cuántas listas (y grupos) está cada famoso. */
export async function seasonPicks(db: Firestore, season: number): Promise<SeasonPicks> {
  const groupsSnap = await db.collection("groups").get();
  const byId = new Map<string, Pick & { groupSet: Set<string> }>();
  let lists = 0;
  const groupsWithLists = new Set<string>();

  for (const g of groupsSnap.docs) {
    const data = g.data();
    const archive = await g.ref.collection("seasons").doc(String(season)).get();
    let betLists: RawBet[][] = [];
    if (archive.exists) {
      betLists = ((archive.data()?.standings ?? []) as Array<{ bets?: RawBet[] }>).map((s) => s.bets ?? []);
    } else if (data.season === season) {
      betLists = (await g.ref.collection("lists").get()).docs.map((l) => (l.data().bets ?? []) as RawBet[]);
    }
    for (const bets of betLists) {
      if (!bets.length) continue;
      lists += 1;
      groupsWithLists.add(g.id);
      const seen = new Set<string>();
      for (const b of bets) {
        if (!b.wikidataId || seen.has(b.wikidataId)) continue;
        seen.add(b.wikidataId);
        const row =
          byId.get(b.wikidataId) ??
          {
            wikidataId: b.wikidataId,
            name: b.name ?? b.wikidataId,
            lists: 0,
            groups: 0,
            groupSet: new Set<string>(),
            age: ageOn(b.birthDate, season) ?? (typeof b.age === "number" ? b.age : null),
            birthDate: b.birthDate ?? null,
            deceased: false,
            diedAt: null,
          };
        row.lists += 1;
        row.groupSet.add(g.id);
        if (b.status === "deceased") {
          row.deceased = true;
          row.diedAt = b.diedAt ?? row.diedAt;
        }
        byId.set(b.wikidataId, row);
      }
    }
  }
  const picks = [...byId.values()]
    .map(({ groupSet, ...p }) => ({ ...p, groups: groupSet.size }))
    .sort((a, b) => b.lists - a.lists || a.name.localeCompare(b.name, "es"));
  return { season, lists, groups: groupsWithLists.size, picks };
}

/** Los más elegidos que se pueden publicar sin revelar listas secretas. */
export function publicTop(sp: SeasonPicks, limit = 25, min = { lists: MIN_LISTS, groups: MIN_GROUPS }) {
  return sp.picks.filter((p) => p.lists >= min.lists && p.groups >= min.groups).slice(0, limit);
}

export type Death = { wikidataId: string; name: string; diedAt: string; age: number | null; lists: number };

/** Famosos de las listas cuya muerte se ha confirmado en `year`, del más reciente al más antiguo. */
export async function deathsOfYear(db: Firestore, year: number, picks?: SeasonPicks): Promise<Death[]> {
  const snap = await db.collection("deaths").where("status", "==", "confirmed").get();
  const counts = new Map((picks?.picks ?? []).map((p) => [p.wikidataId, p]));
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as { name?: string; diedAt?: string | null; birthDate?: string | null }) }))
    .filter((d) => typeof d.diedAt === "string" && d.diedAt.startsWith(String(year)))
    .map((d) => {
      const p = counts.get(d.id);
      return {
        wikidataId: d.id,
        name: d.name ?? p?.name ?? d.id,
        diedAt: d.diedAt as string,
        age: ageAtDeath(p?.birthDate ?? null, d.diedAt as string) ?? p?.age ?? null,
        lists: p?.lists ?? 0,
      };
    })
    .sort((a, b) => b.diedAt.localeCompare(a.diedAt));
}

function ageAtDeath(birth: string | null, died: string): number | null {
  const b = birth?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const d = died.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!b || !d) return null;
  let age = Number(d[1]) - Number(b[1]);
  if (d[2] + d[3] < b[2] + b[3]) age -= 1;
  return age >= 0 && age < 130 ? age : null;
}

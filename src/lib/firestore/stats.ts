import { computeCareer, type Career, type SeasonInput } from "@/lib/career";
import { listsOpen } from "@/lib/season";
import { GroupDoc, SeasonArchive } from "@/models/Group";
import { getGroupById, getSeasonArchives } from "./groups";

export type { Career };

/**
 * Trayectoria completa de un jugador en todos sus grupos y temporadas, con
 * logros. Usa el mismo cálculo que el servidor para el perfil público.
 */
export async function getCareer(
  userId: string,
  groupIds: string[]
): Promise<Career & { groups: GroupDoc[] }> {
  const loaded = await Promise.all(
    groupIds.map(async (id) => {
      try {
        const group = await getGroupById(id, userId);
        if (!group?.members?.[userId]) return null;
        const archives = await getSeasonArchives(id).catch(() => [] as SeasonArchive[]);
        return { group, archives };
      } catch {
        return null;
      }
    })
  );

  const inputs: SeasonInput[] = [];
  const groups: GroupDoc[] = [];
  for (const entry of loaded) {
    if (!entry) continue;
    const { group, archives } = entry;
    groups.push(group);
    for (const a of archives) {
      inputs.push({
        groupId: group.id,
        groupName: a.groupName || group.name,
        season: a.season,
        deadline: a.deadline ?? a.closedAt ?? new Date(`${a.season}-01-01`),
        closedAt: a.closedAt,
        final: a.final !== false,
        open: false,
        winnerIds: a.winnerIds,
        players: a.standings
          .filter((s) => s.bets?.length)
          .map((s) => ({ uid: s.uid, points: s.points, bets: s.bets })),
      });
    }
    if (group.status !== "finalizado" && !archives.some((a) => a.season === group.season)) {
      const open = listsOpen(group);
      inputs.push({
        groupId: group.id,
        groupName: group.name,
        season: group.season,
        deadline: group.deadline,
        closedAt: group.closedAt ?? null,
        final: false,
        open,
        winnerIds: [],
        // Con listas abiertas solo vemos la nuestra (no hay clasificación)
        players: Object.entries(group.members ?? {})
          .filter(([uid, m]) => m.betCount > 0 && (!open || uid === userId))
          .map(([uid, m]) => ({ uid, points: m.points, bets: m.list.bets })),
      });
    }
  }

  return { ...computeCareer(userId, inputs), groups };
}

export type Popularity = { season: number; counts: Record<string, number> };

/** Cuántas listas (ya cerradas) eligieron a cada famoso. Lo calcula el servidor. */
export async function getPopularity(): Promise<Popularity | null> {
  const { doc, getDoc } = await import("firebase/firestore");
  const { db } = await import("../firebase/clientApp");
  const snap = await getDoc(doc(db, "stats", "popularity")).catch(() => null);
  if (!snap?.exists()) return null;
  const d = snap.data();
  return { season: d.season, counts: d.counts ?? {} };
}

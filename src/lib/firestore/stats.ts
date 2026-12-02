import { betScores } from "@/lib/scoring";
import { listsOpen } from "@/lib/season";
import { BetDoc } from "@/models/Bet";
import { GroupDoc, SeasonArchive } from "@/models/Group";
import { getGroupById, getSeasonArchives } from "./groups";

export type CareerSeason = {
  groupId: string;
  groupName: string;
  season: number;
  points: number;
  rank: number;
  players: number;
  won: boolean;
  live: boolean;
};

export type CareerHit = { name: string; season: number; groupName: string; diedAt?: string | null };

export type Career = {
  seasons: CareerSeason[];
  hits: CareerHit[];
  totalPoints: number;
  wins: number;
  groups: GroupDoc[];
};

function rankOf(points: number[], mine: number) {
  return points.filter((p) => p > mine).length + 1;
}

/** Trayectoria completa de un jugador en todos sus grupos y temporadas. */
export async function getCareer(userId: string, groupIds: string[]): Promise<Career> {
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

  const seasons: CareerSeason[] = [];
  const hits: CareerHit[] = [];
  const groups: GroupDoc[] = [];

  for (const entry of loaded) {
    if (!entry) continue;
    const { group, archives } = entry;
    groups.push(group);

    for (const a of archives) {
      const mine = a.standings.find((s) => s.uid === userId);
      if (!mine) continue;
      seasons.push({
        groupId: group.id,
        groupName: a.groupName || group.name,
        season: a.season,
        points: mine.points,
        rank: rankOf(a.standings.map((s) => s.points), mine.points),
        players: a.standings.length,
        won: a.winnerIds.includes(userId),
        live: false,
      });
      const info = { status: "activo" as const, deadline: a.closedAt ?? new Date(0), season: a.season, closedAt: a.closedAt };
      mine.bets
        .filter((b: BetDoc) => betScores(b, info))
        .forEach((b) => hits.push({ name: b.name, season: a.season, groupName: a.groupName, diedAt: b.diedAt }));
    }

    // Temporada en curso (si no está ya archivada)
    const me = group.members![userId];
    const archived = archives.some((a) => a.season === group.season);
    if (!archived && me.betCount > 0) {
      const open = listsOpen(group);
      const players = Object.values(group.members!).filter((m) => m.betCount > 0);
      seasons.push({
        groupId: group.id,
        groupName: group.name,
        season: group.season,
        points: open ? 0 : me.points,
        rank: open ? 0 : rankOf(players.map((p) => p.points), me.points),
        players: players.length,
        won: false,
        live: group.status !== "finalizado",
      });
      if (!open) {
        me.list.bets
          .filter((b) => betScores(b, group))
          .forEach((b) => hits.push({ name: b.name, season: group.season, groupName: group.name, diedAt: b.diedAt }));
      }
    }
  }

  seasons.sort((a, b) => b.season - a.season || b.points - a.points);
  hits.sort((a, b) => new Date(b.diedAt ?? 0).getTime() - new Date(a.diedAt ?? 0).getTime());

  return {
    seasons,
    hits,
    groups,
    totalPoints: seasons.reduce((n, s) => n + s.points, 0),
    wins: seasons.filter((s) => s.won).length,
  };
}

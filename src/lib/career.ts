/**
 * Trayectoria y logros de un jugador. Puro (sin Firebase) para usarlo igual
 * en el navegador (perfil propio, en vivo) y en la tarea diaria del servidor
 * (perfil público).
 */
import type { BetDoc } from "../models/Bet";
import { betScores } from "./scoring.ts";
import { gameStart, type SeasonInfo } from "./season.ts";

/** Una temporada de un grupo, con todos sus jugadores (quien hizo lista). */
export type SeasonInput = {
  groupId: string;
  groupName: string;
  season: number;
  deadline: Date;
  closedAt: Date | null;
  /** temporada cerrada del todo (31/12 pasado y ganador decidido) */
  final: boolean;
  /** listas todavía abiertas: no hay clasificación */
  open: boolean;
  winnerIds: string[];
  players: Array<{ uid: string; points: number; bets: BetDoc[] }>;
};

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

export type CareerHit = {
  name: string;
  season: number;
  groupName: string;
  diedAt?: string | null;
};

export type AchievementId =
  | "primera-sangre"
  | "ojo-de-buitre"
  | "francotirador"
  | "oraculo"
  | "contra-el-reloj"
  | "sin-piedad"
  | "pleno"
  | "campeon"
  | "veterano"
  | "ano-en-blanco"
  | "farolillo-rojo";

export type Achievement = {
  id: AchievementId;
  count: number;
  /** última temporada en la que se consiguió */
  season: number;
};

export type Career = {
  seasons: CareerSeason[];
  hits: CareerHit[];
  totalPoints: number;
  wins: number;
  achievements: Achievement[];
};

/** Catálogo: título, descripción y si es "de humor" (no presume, pica). */
export const ACHIEVEMENTS: Record<
  AchievementId,
  { title: string; description: string; mark: string; tone?: "humor" }
> = {
  "primera-sangre": {
    title: "Primera sangre",
    description: "Tu primer acierto en la necroporra.",
    mark: "I",
  },
  "ojo-de-buitre": {
    title: "Ojo de buitre",
    description: "El primer acierto de la temporada en tu grupo fue tuyo.",
    mark: "◉",
  },
  francotirador: {
    title: "Francotirador",
    description: "Acertaste con alguien que nadie más de tu grupo llevaba.",
    mark: "⌖",
  },
  oraculo: {
    title: "Oráculo",
    description: "Tres o más aciertos en una misma temporada.",
    mark: "☉",
  },
  "contra-el-reloj": {
    title: "Contra el reloj",
    description: "Un acierto en los primeros 30 días tras el cierre de listas.",
    mark: "⧗",
  },
  "sin-piedad": {
    title: "Sin piedad",
    description: "Acertaste con alguien que tenía menos de 70 años.",
    mark: "✕",
  },
  pleno: {
    title: "Pleno",
    description: "Toda tu lista (3 o más) falleció en la misma temporada.",
    mark: "✠",
  },
  campeon: {
    title: "Campeón",
    description: "Ganaste una temporada en tu grupo.",
    mark: "♛",
  },
  veterano: {
    title: "Veterano",
    description: "Tres temporadas completas jugadas.",
    mark: "III",
  },
  "ano-en-blanco": {
    title: "Año en blanco",
    description: "Una temporada entera sin un solo acierto. Ánimo.",
    mark: "∅",
    tone: "humor",
  },
  "farolillo-rojo": {
    title: "Farolillo rojo",
    description: "Último de tu grupo (con 3 o más jugadores). Alguien tenía que serlo.",
    mark: "▼",
    tone: "humor",
  },
};

export const ACHIEVEMENT_ORDER = Object.keys(ACHIEVEMENTS) as AchievementId[];

function info(s: SeasonInput): SeasonInfo {
  return { status: "activo", deadline: s.deadline, season: s.season, closedAt: s.closedAt };
}

function rankOf(points: number[], mine: number) {
  return points.filter((p) => p > mine).length + 1;
}

export function computeCareer(uid: string, inputs: SeasonInput[]): Career {
  const seasons: CareerSeason[] = [];
  const hits: CareerHit[] = [];
  const got = new Map<AchievementId, Achievement>();
  const award = (id: AchievementId, season: number, times = 1) => {
    const a = got.get(id) ?? { id, count: 0, season };
    a.count += times;
    a.season = Math.max(a.season, season);
    got.set(id, a);
  };

  let finishedSeasons = 0;
  const firstHitSeasons: number[] = [];

  for (const s of inputs) {
    const me = s.players.find((p) => p.uid === uid);
    if (!me) continue;

    if (s.open) {
      seasons.push({
        groupId: s.groupId, groupName: s.groupName, season: s.season,
        points: 0, rank: 0, players: s.players.length, won: false, live: true,
      });
      continue;
    }

    const gi = info(s);
    const start = gameStart(gi).getTime();
    const myHits = me.bets.filter((b) => betScores(b, gi));
    const won = s.final && s.winnerIds.includes(uid);
    const rank = rankOf(s.players.map((p) => p.points), me.points);

    seasons.push({
      groupId: s.groupId, groupName: s.groupName, season: s.season,
      points: me.points, rank, players: s.players.length, won, live: !s.final,
    });
    myHits.forEach((b) =>
      hits.push({ name: b.name, season: s.season, groupName: s.groupName, diedAt: b.diedAt })
    );

    // --- logros por acierto (valen también en temporadas en curso) ---
    if (myHits.length) firstHitSeasons.push(s.season);

    // Primer acierto del grupo en la temporada (empates: todos)
    const allHits = s.players.flatMap((p) =>
      p.bets.filter((b) => betScores(b, gi)).map((b) => ({ uid: p.uid, bet: b }))
    );
    const dated = allHits.filter((h) => h.bet.diedAt);
    if (dated.length) {
      const first = Math.min(...dated.map((h) => new Date(h.bet.diedAt!).getTime()));
      if (dated.some((h) => h.uid === uid && new Date(h.bet.diedAt!).getTime() === first)) {
        award("ojo-de-buitre", s.season);
      }
    }

    for (const b of myHits) {
      const others = s.players.filter(
        (p) => p.uid !== uid && p.bets.some((o) => o.wikidataId === b.wikidataId)
      );
      if (others.length === 0 && s.players.length > 1) award("francotirador", s.season);
      if (b.diedAt && new Date(b.diedAt).getTime() - start <= 30 * 86400000) {
        award("contra-el-reloj", s.season);
      }
      if (b.age != null && b.age < 70) award("sin-piedad", s.season);
    }
    if (myHits.length >= 3) award("oraculo", s.season);
    if (me.bets.length >= 3 && myHits.length === me.bets.length) award("pleno", s.season);

    // --- logros de final de temporada ---
    if (s.final) {
      finishedSeasons += 1;
      if (won) award("campeon", s.season);
      if (me.points === 0) award("ano-en-blanco", s.season);
      const worst = Math.min(...s.players.map((p) => p.points));
      const best = Math.max(...s.players.map((p) => p.points));
      if (s.players.length >= 3 && me.points === worst && worst < best) {
        award("farolillo-rojo", s.season);
      }
    }
  }

  if (firstHitSeasons.length) award("primera-sangre", Math.min(...firstHitSeasons), 0);
  const primera = got.get("primera-sangre");
  if (primera) primera.count = 1;
  if (finishedSeasons >= 3) {
    award("veterano", Math.max(...inputs.map((s) => s.season)), 0);
    got.get("veterano")!.count = 1;
  }

  seasons.sort((a, b) => b.season - a.season || b.points - a.points);
  hits.sort((a, b) => new Date(b.diedAt ?? 0).getTime() - new Date(a.diedAt ?? 0).getTime());

  return {
    seasons,
    hits,
    totalPoints: seasons.reduce((n, s) => n + s.points, 0),
    wins: seasons.filter((s) => s.won).length,
    achievements: ACHIEVEMENT_ORDER.filter((id) => got.has(id)).map((id) => got.get(id)!),
  };
}

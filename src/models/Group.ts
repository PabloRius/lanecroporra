import { Timestamp } from "firebase/firestore";
import type { BetDoc } from "./Bet";
import { ListDoc } from "./List";

/** Documento groups/{groupId}/members/{uid} */
export interface StoredMemberDoc {
  role: "admin" | "member";
  joinedAt: Date;
  points: number;
  betCount: number;
  inviteId?: string;
}

/**
 * Miembro tal y como lo usa la interfaz. `list` se monta a partir de
 * groups/{groupId}/lists/{uid}; si la lista está oculta (grupo en draft y no
 * es la tuya) `listHidden` es true y `list.bets` viene vacío.
 */
export interface MemberDoc extends StoredMemberDoc {
  list: ListDoc;
  listHidden?: boolean;
}

export interface Log {
  message: string;
  timestamp: Timestamp;
}

export type MembersMap = Record<string, MemberDoc>;

export type GroupStatus = "draft" | "activo" | "finalizado";

/** groups/{groupId}/seasons/{season}: foto final de una temporada */
export interface SeasonArchive {
  season: number;
  /**
   * false mientras la temporada sigue en juego (del 1 dic al 31 dic, cuando
   * el grupo ya ha pasado a la siguiente). Ausente en archivos antiguos = true.
   */
  final?: boolean;
  deadline?: Date | null;
  groupName: string;
  closedAt: Date | null;
  finishedAt: Date | null;
  maxBets: number;
  winnerIds: string[];
  standings: Array<{
    uid: string;
    displayName: string;
    points: number;
    bets: BetDoc[];
  }>;
}

export type GroupDoc = {
  id: string;
  name: string;
  description: string;
  /** Estado guardado. Usa effectiveStatus() para saber si las listas siguen abiertas */
  status: GroupStatus;
  /** Año de juego (las muertes de ese año puntúan) */
  season: number;
  deadline: Date;
  creatorId: string;
  createdAt: Date;

  settings: {
    maxBets: number;
  };
  inviteLink?: string;
  activityLog: Log[];
  members?: MembersMap;
  /** Momento en que se cerraron las listas (empieza a puntuar) */
  closedAt?: Date | null;
  finishedAt?: Date | null;
  winnerIds?: string[];
  /** última vez que hubo una esquela nueva (para avisar de novedades) */
  lastEventAt?: Date | null;
};

export interface UpdateGroupDoc {
  name: string;
  description: string;
  deadline: Date;
  settings: {
    maxBets: number;
  };
}

/** groups/{groupId}/events/{season_wikidataId}: un fallecimiento confirmado */
export interface GroupEvent {
  id: string;
  type: "death";
  season: number;
  wikidataId: string;
  name: string;
  snippet?: string;
  age?: number | null;
  diedAt?: string | null;
  /** jugadores a los que dio punto */
  owners: string[];
  createdAt: Date;
  /** creado al rellenar el histórico (no se anuncia como novedad) */
  backfilled?: boolean;
  candles: string[];
}

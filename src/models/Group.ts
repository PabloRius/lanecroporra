import { Timestamp } from "firebase/firestore";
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

export type GroupDoc = {
  id: string;
  name: string;
  description: string;
  status: GroupStatus;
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
};

export interface UpdateGroupDoc {
  name: string;
  description: string;
  deadline: Date;
  settings: {
    maxBets: number;
  };
}

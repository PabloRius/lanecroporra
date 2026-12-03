import type { GhostReason } from "../lib/age-rules";
import { BetDoc } from "./Bet";

/** Famoso que se quitó de la lista (por reglas, tamaño o al cerrar). */
export type GhostBet = BetDoc & { reason: GhostReason; removedAt: string };

/** Documento groups/{groupId}/lists/{uid} */
export interface StoredListDoc {
  bets: Array<BetDoc>;
  ghosts?: GhostBet[];
  updatedAt?: Date;
}

/** Vista que usa la interfaz: apuestas + puntos del miembro */
export interface ListDoc {
  bets: Array<BetDoc>;
  ghosts?: GhostBet[];
  points: number;
}

import { BetDoc } from "./Bet";

/** Documento groups/{groupId}/lists/{uid} */
export interface StoredListDoc {
  bets: Array<BetDoc>;
  updatedAt?: Date;
}

/** Vista que usa la interfaz: apuestas + puntos del miembro */
export interface ListDoc {
  bets: Array<BetDoc>;
  points: number;
}

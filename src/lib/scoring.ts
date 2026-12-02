import type { BetDoc } from "../models/Bet";
import { gameStart, groupSeason, seasonEnd, type SeasonInfo } from "./season.ts";

export { gameStart };

/**
 * ¿Esta apuesta puntúa? Solo si murió entre el cierre de listas y el final del
 * año de la temporada. Las marcadas a mano sin fecha cuentan.
 */
export function betScores(bet: BetDoc, group: SeasonInfo): boolean {
  if (bet.status !== "deceased") return false;
  if (!bet.diedAt) return true;
  const died = new Date(bet.diedAt).getTime();
  return (
    died >= gameStart(group).getTime() &&
    died < seasonEnd(groupSeason(group)).getTime()
  );
}

/** 1 punto por cada famoso fallecido durante la temporada. */
export function computePoints(bets: BetDoc[], group: SeasonInfo): number {
  return bets.filter((b) => betScores(b, group)).length;
}

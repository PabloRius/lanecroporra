import { BetDoc } from "@/models/Bet";
import { GroupDoc } from "@/models/Group";

/** Momento a partir del cual las muertes puntúan. */
export function gameStart(group: Pick<GroupDoc, "closedAt" | "deadline">) {
  return group.closedAt ?? group.deadline ?? null;
}

/** ¿Esta apuesta puntúa? Solo si murió con el juego ya empezado. */
export function betScores(bet: BetDoc, start: Date | null): boolean {
  if (bet.status !== "deceased") return false;
  if (!start || !bet.diedAt) return true; // marcado manual sin fecha
  return new Date(bet.diedAt).getTime() >= start.getTime();
}

/** Puntos de una lista: 1 punto por cada famoso fallecido durante el juego. */
export function computePoints(bets: BetDoc[], start: Date | null): number {
  return bets.filter((b) => betScores(b, start)).length;
}

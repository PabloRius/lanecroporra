/**
 * Lógica de temporadas. Sin imports con alias para poder usarla también desde
 * los scripts de Node (scripts/*.mjs).
 *
 * Temporada N:
 *   - Listas abiertas hasta el 1 de febrero de N (inclusive, hora de Madrid).
 *   - Puntúan las muertes desde el cierre de listas hasta el 31/12/N.
 */

// En enero/febrero España está en CET (UTC+1)
const MADRID_WINTER = "+01:00";

/** Último momento para enviar listas de la temporada: 1 feb, 23:59:59 Madrid. */
export function seasonDeadlineCap(season: number): Date {
  return new Date(`${season}-02-01T23:59:59.999${MADRID_WINTER}`);
}

/** Fin de la temporada: 1 ene del año siguiente, 00:00 Madrid. */
export function seasonEnd(season: number): Date {
  return new Date(`${season + 1}-01-01T00:00:00${MADRID_WINTER}`);
}

/** Temporada para la que se apuntaría un grupo creado ahora. */
export function upcomingSeason(now: Date = new Date()): number {
  const year = now.getFullYear();
  return now.getTime() <= seasonDeadlineCap(year).getTime() ? year : year + 1;
}

/** Temporada de un grupo antiguo sin campo `season`, a partir de su plazo. */
export function seasonFromDeadline(deadline: Date): number {
  // Un plazo en diciembre (p.ej. 31/12/2025) es para jugar el año siguiente.
  // Cualquier otro mes es de ese mismo año: hubo grupos de 2026 con plazos en
  // marzo o agosto, antes de existir el tope del 1 de febrero.
  return deadline.getMonth() === 11 ? deadline.getFullYear() + 1 : deadline.getFullYear();
}

export type GroupStatus = "draft" | "activo" | "finalizado";

export interface SeasonInfo {
  status: GroupStatus;
  deadline: Date;
  season?: number | null;
  closedAt?: Date | null;
}

export function groupSeason(g: SeasonInfo): number {
  return g.season ?? seasonFromDeadline(g.deadline);
}

/**
 * Estado real del grupo: un grupo en "draft" cuyo plazo ya pasó está, a todos
 * los efectos, cerrado (las reglas de Firestore aplican lo mismo).
 */
export function effectiveStatus(g: SeasonInfo, now: Date = new Date()): GroupStatus {
  if (g.status === "draft" && now.getTime() >= g.deadline.getTime()) return "activo";
  return g.status;
}

export function listsOpen(g: SeasonInfo, now: Date = new Date()): boolean {
  return effectiveStatus(g, now) === "draft";
}

/** Momento a partir del cual las muertes puntúan. */
export function gameStart(g: SeasonInfo): Date {
  if (g.closedAt && g.closedAt.getTime() < g.deadline.getTime()) return g.closedAt;
  return g.deadline;
}

/** ¿Ya terminó el año de juego de esta temporada? */
export function seasonOver(g: SeasonInfo, now: Date = new Date()): boolean {
  return now.getTime() >= seasonEnd(groupSeason(g)).getTime();
}

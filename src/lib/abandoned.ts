/**
 * ¿Está un grupo abandonado (candidato a borrarse)?
 *   - Sin miembros: siempre.
 *   - Si alguna vez jugó una temporada (tiene historial) o tiene apuestas: nunca.
 *   - Mientras sus listas estén abiertas (dic–feb) tampoco: es justo cuando se rellenan.
 *   - Si no, cuando lleva más de ABANDON_DAYS días creado sin que nadie haya apostado.
 */
export const ABANDON_DAYS = 30;

export function isAbandoned(
  g: {
    members: number;
    bets: number;
    hasHistory: boolean;
    listsOpen: boolean;
    createdAt: Date | null;
  },
  now: Date = new Date(),
  days: number = ABANDON_DAYS
): boolean {
  if (g.members === 0) return true;
  if (g.hasHistory || g.bets > 0 || g.listsOpen) return false;
  return !g.createdAt || now.getTime() - g.createdAt.getTime() > days * 86400000;
}

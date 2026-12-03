/**
 * Reglas de edad de un grupo ("cajones").
 *
 * La edad se mide SIEMPRE a 1 de enero del año de la temporada.
 *
 * Tipos de regla:
 *   - maxOver(X, K):  como máximo K personas de X años o más.
 *   - minUnder(Y, K): K huecos reservados a menores de Y. Las listas pueden ir
 *                     incompletas: el hueco reservado puede quedarse vacío,
 *                     pero no se puede ocupar con alguien de Y años o más.
 *
 * Por dentro todo se reduce a límites "como mucho C personas de T años o
 * más" (cap). minUnder(Y, K) equivale a cap(Y) = maxBets - K.
 *
 * Edad desconocida (sin fecha de nacimiento en Wikidata): es la más estricta,
 * cuenta como "T años o más" para todos los umbrales. Nunca ocupa un hueco
 * reservado ni un hueco limitado por edad: solo los de "cualquier edad".
 *
 * Sin imports con alias: también se usa desde el servidor con `node`.
 */
import type { BetDoc } from "../models/Bet";

export const MIN_AGE = 16;
export const MAX_AGE = 110;
export const MAX_RULES = 6;
export const MAX_BETS_LIMIT = 100;

export type AgeRule =
  | { kind: "maxOver"; age: number; count: number }
  | { kind: "minUnder"; age: number; count: number };

export type RuleSet = { maxBets: number; rules: AgeRule[] };

type Person = Pick<BetDoc, "wikidataId" | "name"> & { birthDate?: string | null };

// ---------------------------------------------------------------------------
// Edad
// ---------------------------------------------------------------------------

/** Edad a 1 de enero de `season`. null si no se sabe. birthDate = "AAAA-MM-DD". */
export function ageOn(birthDate: string | null | undefined, season: number): number | null {
  if (!birthDate) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(birthDate);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  // El 1 de enero ya ha cumplido solo si nació un 1 de enero
  const age = season - y - (mo === 1 && d === 1 ? 0 : 1);
  return age >= 0 ? age : null;
}

/** ¿Edad dentro del rango que se puede elegir? (desconocida = sí) */
export function ageAllowed(age: number | null): boolean {
  return age === null || (age >= MIN_AGE && age <= MAX_AGE);
}

// ---------------------------------------------------------------------------
// Textos
// ---------------------------------------------------------------------------

const personas = (n: number) => (n === 1 ? "persona" : "personas");

export function describeRule(r: AgeRule): string {
  return r.kind === "maxOver"
    ? `Máximo ${r.count} ${personas(r.count)} de ${r.age} años o más`
    : `Mínimo ${r.count} ${r.count === 1 ? "hueco" : "huecos"} para menores de ${r.age} años`;
}

// ---------------------------------------------------------------------------
// Límites
// ---------------------------------------------------------------------------

type Cap = { age: number; cap: number; rule: AgeRule };

/** Límites ordenados por edad ascendente (sin validar). */
function rawCaps(set: RuleSet): Cap[] {
  return set.rules
    .map((rule) => ({
      age: rule.age,
      cap: rule.kind === "maxOver" ? rule.count : set.maxBets - rule.count,
      rule,
    }))
    .sort((a, b) => a.age - b.age || a.cap - b.cap);
}

/**
 * Límites efectivos: si hubiera reglas redundantes (datos antiguos o
 * manipulados) se queda con el más estricto aplicable a cada umbral.
 */
function effectiveCaps(set: RuleSet): Cap[] {
  const out: Cap[] = [];
  for (const c of rawCaps(set)) {
    const prev = out[out.length - 1];
    // Un límite en una edad más baja también limita a los mayores
    const cap = Math.max(0, Math.min(c.cap, set.maxBets, prev?.cap ?? Infinity));
    if (cap >= set.maxBets || (prev && cap === prev.cap)) continue;
    out.push({ ...c, cap });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Validación de la configuración
// ---------------------------------------------------------------------------

export type RuleError = { index: number | null; message: string };

const isInt = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n);

export function validateRuleSet(set: RuleSet): RuleError[] {
  const errors: RuleError[] = [];
  const N = set.maxBets;
  if (!isInt(N) || N < 1 || N > MAX_BETS_LIMIT) {
    errors.push({ index: null, message: `La lista debe tener entre 1 y ${MAX_BETS_LIMIT} famosos.` });
    return errors;
  }
  if (!Array.isArray(set.rules)) return [{ index: null, message: "Reglas no válidas." }];
  if (set.rules.length > MAX_RULES) {
    errors.push({ index: null, message: `Como mucho ${MAX_RULES} reglas.` });
  }

  set.rules.forEach((r, index) => {
    if (!r || (r.kind !== "maxOver" && r.kind !== "minUnder")) {
      errors.push({ index, message: "Tipo de regla desconocido." });
      return;
    }
    if (!isInt(r.age) || r.age < MIN_AGE || r.age > MAX_AGE) {
      errors.push({ index, message: `La edad tiene que estar entre ${MIN_AGE} y ${MAX_AGE}.` });
    }
    if (!isInt(r.count)) {
      errors.push({ index, message: "El número de personas tiene que ser un número entero." });
    } else if (r.kind === "maxOver") {
      if (r.count < 0) errors.push({ index, message: "El máximo no puede ser negativo." });
      else if (r.count >= N)
        errors.push({
          index,
          message: `Con listas de ${N} esta regla no limita nada: el máximo tiene que ser menor que ${N}.`,
        });
    } else {
      if (r.count < 1) errors.push({ index, message: "El mínimo tiene que ser al menos 1." });
      else if (r.count > N)
        errors.push({ index, message: `No caben ${r.count} huecos reservados en una lista de ${N}.` });
    }
  });
  if (errors.length) return errors;

  // Misma edad dos veces
  const byAge = new Map<number, number>();
  set.rules.forEach((r, i) => {
    if (byAge.has(r.age)) {
      errors.push({
        index: i,
        message: `Ya hay otra regla con ${r.age} años. Junta las dos en una.`,
      });
    } else byAge.set(r.age, i);
  });
  if (errors.length) return errors;

  // Al subir de edad el límite tiene que bajar; si no, la regla de más edad sobra
  const caps = rawCaps(set);
  for (let j = 1; j < caps.length; j++) {
    const lower = caps[j - 1];
    const upper = caps[j];
    if (upper.cap >= lower.cap) {
      const index = set.rules.indexOf(upper.rule);
      const what =
        lower.rule.kind === "maxOver"
          ? `ya hay como mucho ${lower.cap} de ${lower.age} años o más`
          : `con ${lower.rule.count} ${lower.rule.count === 1 ? "hueco reservado" : "huecos reservados"} a menores de ${lower.age} solo quedan ${lower.cap} para gente de ${lower.age} o más`;
      const fix =
        upper.rule.kind === "maxOver"
          ? `pon un máximo menor que ${lower.cap} o quítala`
          : `reserva más de ${set.maxBets - lower.cap} huecos o quítala`;
      errors.push({
        index,
        message: `«${describeRule(upper.rule)}» no cambia nada: ${what}. ${fix[0].toUpperCase()}${fix.slice(1)}.`,
      });
    }
  }
  return errors;
}

/** Normaliza lo que llega de un formulario o de la base de datos. */
export function normalizeRuleSet(raw: { maxBets?: unknown; rules?: unknown } | null | undefined): RuleSet {
  const maxBets = Number(raw?.maxBets);
  const rules = Array.isArray(raw?.rules) ? raw!.rules : [];
  return {
    maxBets: Number.isFinite(maxBets) ? Math.round(maxBets) : 0,
    rules: rules
      .filter((r): r is AgeRule => !!r && typeof r === "object")
      .map((r) => ({ kind: r.kind, age: Math.round(Number(r.age)), count: Math.round(Number(r.count)) }) as AgeRule),
  };
}

export function sameRuleSet(a: RuleSet, b: RuleSet): boolean {
  const key = (s: RuleSet) =>
    `${s.maxBets}|${s.rules
      .map((r) => `${r.kind}:${r.age}:${r.count}`)
      .sort()
      .join(",")}`;
  return key(a) === key(b);
}

// ---------------------------------------------------------------------------
// Cajones
// ---------------------------------------------------------------------------

export type Drawer = {
  /** solo admite menores de esta edad; null = cualquier edad */
  under: number | null;
  slots: number;
  label: string;
};

/** Cajones de la lista, del más restrictivo al de cualquier edad. */
export function drawers(set: RuleSet): Drawer[] {
  const caps = effectiveCaps(set);
  const N = set.maxBets;
  const out: Drawer[] = [];
  if (!caps.length) return [{ under: null, slots: N, label: "Cualquier edad" }];
  out.push({ under: caps[0].age, slots: N - caps[0].cap, label: `Menores de ${caps[0].age}` });
  for (let i = 1; i < caps.length; i++) {
    out.push({
      under: caps[i].age,
      slots: caps[i - 1].cap - caps[i].cap,
      label: `Menores de ${caps[i].age}`,
    });
  }
  out.push({ under: null, slots: caps[caps.length - 1].cap, label: "Cualquier edad" });
  return out.filter((d) => d.slots > 0);
}

export type PlacedDrawer<T> = Drawer & { people: T[] };

/**
 * Coloca a cada persona en un cajón. Primero las de más edad (tienen menos
 * sitios posibles), cada una en el cajón más restrictivo que la admita.
 * `overflow` solo tiene gente si la lista no es válida.
 */
export function placeInDrawers<T extends Person>(
  bets: T[],
  set: RuleSet,
  season: number
): { drawers: PlacedDrawer<T>[]; overflow: T[] } {
  const ds: PlacedDrawer<T>[] = drawers(set).map((d) => ({ ...d, people: [] }));
  const overflow: T[] = [];
  const order = bets
    .map((b, i) => ({ b, i, age: ageOn(b.birthDate, season) }))
    .sort((x, y) => (y.age ?? Infinity) - (x.age ?? Infinity) || x.i - y.i);
  for (const { b, age } of order) {
    const idx = ds.findIndex(
      (d) => d.people.length < d.slots && (d.under === null || (age !== null && age < d.under))
    );
    if (idx === -1 || !ageAllowed(age)) overflow.push(b);
    else ds[idx].people.push(b);
  }
  // Dentro de cada cajón, en el orden en que se añadieron
  ds.forEach((d) => d.people.sort((a, b) => bets.indexOf(a) - bets.indexOf(b)));
  return { drawers: ds, overflow };
}

// ---------------------------------------------------------------------------
// Validación de listas
// ---------------------------------------------------------------------------

/** Motivo por el que `person` no cabe en `bets` (null = cabe). */
export function cannotAdd(
  bets: Person[],
  person: Person,
  set: RuleSet,
  season: number
): string | null {
  if (bets.some((b) => b.wikidataId === person.wikidataId)) return "Ya está en tu lista.";
  if (bets.length >= set.maxBets) return "Tu lista está completa.";
  const age = ageOn(person.birthDate, season);
  if (!ageAllowed(age)) {
    return `Solo se puede elegir a gente de entre ${MIN_AGE} y ${MAX_AGE} años.`;
  }
  const caps = effectiveCaps(set);
  for (const c of caps) {
    if (age !== null && age < c.age) continue;
    const count = bets.filter((b) => {
      const a = ageOn(b.birthDate, season);
      return a === null || a >= c.age;
    }).length;
    if (count + 1 > c.cap) {
      const unknown = age === null ? "No se sabe su edad, así que cuenta como mayor. " : "";
      if (c.cap === 0) return `${unknown}En este grupo no se puede elegir a nadie de ${c.age} años o más.`;
      if (c.rule.kind === "maxOver") {
        return `${unknown}Ya tienes ${c.cap} ${personas(c.cap)} de ${c.age} años o más, el máximo del grupo.`;
      }
      return `${unknown}Los huecos que te quedan son para menores de ${c.age} años.`;
    }
  }
  return null;
}

/**
 * Recorre la lista en el orden en que se añadió y se queda con cada persona
 * mientras quepa. Las que no caben salen (serán fantasmas).
 */
export function trimList<T extends Person>(
  bets: T[],
  set: RuleSet,
  season: number
): { kept: T[]; dropped: T[] } {
  const kept: T[] = [];
  const dropped: T[] = [];
  for (const b of bets) {
    if (cannotAdd(kept, b, set, season) === null) kept.push(b);
    else dropped.push(b);
  }
  return { kept, dropped };
}

export function isListValid(bets: Person[], set: RuleSet, season: number): boolean {
  return trimList(bets, set, season).dropped.length === 0;
}

// ---------------------------------------------------------------------------
// Fantasmas
// ---------------------------------------------------------------------------

export type GhostReason = "size" | "rules" | "close";

export const GHOST_REASON_TEXT: Record<GhostReason, string> = {
  size: "Se quitó al reducirse el tamaño de la lista",
  rules: "Se quitó al cambiar las reglas del grupo",
  close: "No se admitió al cerrar las listas",
};

/** Motivo de un recorte comparando la configuración anterior con la nueva. */
export function trimReason(prev: RuleSet, next: RuleSet): GhostReason {
  return next.maxBets < prev.maxBets && sameRuleSet({ ...prev, maxBets: 0 }, { ...next, maxBets: 0 })
    ? "size"
    : "rules";
}

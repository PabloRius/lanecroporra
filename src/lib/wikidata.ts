// Se puede apuntar a un mock en pruebas (solo desde Node)
const API =
  (typeof process !== "undefined" && process.env?.WIKIDATA_API) ||
  "https://www.wikidata.org/w/api.php";

// Wikimedia pide un User-Agent descriptivo; el navegador no deja cambiarlo
const HEADERS: Record<string, string> =
  typeof window === "undefined"
    ? { "User-Agent": "LaNecroporra/2.0 (https://lanecroporra.com)" }
    : {};

export type WikiPerson = {
  id: string;
  name: string;
  snippet: string;
  wikidataId: string;
  isAlive: boolean;
  age: number | null;
  /** "AAAA-MM-DD" o null si Wikidata no la tiene */
  birthDate: string | null;
  diedAt: string | null;
};

type TimeValue = { time: string; precision?: number };
type Claim = {
  rank?: "preferred" | "normal" | "deprecated";
  mainsnak?: { datavalue?: { value?: unknown } };
};
type Entity = {
  id: string;
  missing?: string;
  labels?: Record<string, { value: string }>;
  descriptions?: Record<string, { value: string }>;
  claims?: Record<string, Claim[]>;
};

/** Claims válidos (sin los "deprecated", que suelen ser errores o vandalismo) */
function validClaims(entity: Entity, prop: string): Claim[] {
  return (entity.claims?.[prop] ?? []).filter((c) => c.rank !== "deprecated");
}

/** "+1952-03-11T00:00:00Z" -> Date. Ignora fechas sin año válido. */
function parseWikidataTime(raw?: string): Date | null {
  if (!raw) return null;
  const match = /^([+-])(\d{1,})-(\d{2})-(\d{2})/.exec(raw);
  if (!match || match[1] === "-") return null;
  const year = Number(match[2]);
  const month = Math.max(1, Number(match[3])); // precisión año => "00"
  const day = Math.max(1, Number(match[4]));
  const d = new Date(Date.UTC(year, month - 1, day));
  return isNaN(d.getTime()) ? null : d;
}

function claimDate(entity: Entity, prop: string): Date | null {
  for (const claim of validClaims(entity, prop)) {
    const value = claim.mainsnak?.datavalue?.value as TimeValue | undefined;
    const date = parseWikidataTime(value?.time);
    if (date) return date;
  }
  return null;
}

function isHuman(entity: Entity): boolean {
  return validClaims(entity, "P31").some(
    (c) => (c.mainsnak?.datavalue?.value as { id?: string })?.id === "Q5"
  );
}

function computeAge(birth: Date, end: Date): number {
  let age = end.getUTCFullYear() - birth.getUTCFullYear();
  const beforeBirthday =
    end.getUTCMonth() < birth.getUTCMonth() ||
    (end.getUTCMonth() === birth.getUTCMonth() &&
      end.getUTCDate() < birth.getUTCDate());
  if (beforeBirthday) age -= 1;
  return age;
}

/** Descarga entidades en lotes de 50 (máximo que permite la API). */
async function getEntities(
  ids: string[],
  props: string,
  signal?: AbortSignal
): Promise<Record<string, Entity>> {
  const result: Record<string, Entity> = {};
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    const url =
      `${API}?action=wbgetentities&ids=${chunk.join("|")}` +
      `&props=${props}&languages=es|en&format=json&origin=*`;
    const res = await fetch(url, { signal, headers: HEADERS });
    if (!res.ok) throw new Error(`Wikidata respondió ${res.status}`);
    const data = await res.json();
    Object.assign(result, data.entities ?? {});
  }
  return result;
}

/**
 * Busca personas en Wikidata. Antes se hacía 1 petición por resultado;
 * ahora son 2 en total (búsqueda + detalles en lote).
 */
export async function searchPeople(
  term: string,
  signal?: AbortSignal
): Promise<WikiPerson[]> {
  const searchUrl =
    `${API}?action=wbsearchentities&search=${encodeURIComponent(term)}` +
    `&language=es&uselang=es&format=json&origin=*&type=item&limit=15`;

  const res = await fetch(searchUrl, { signal });
  if (!res.ok) throw new Error(`Wikidata respondió ${res.status}`);
  const data = await res.json();
  const hits: Array<{ id: string; label?: string; description?: string }> =
    data.search ?? [];
  if (!hits.length) return [];

  const entities = await getEntities(
    hits.map((h) => h.id),
    "labels|descriptions|claims",
    signal
  );

  const people: WikiPerson[] = [];
  for (const hit of hits) {
    const entity = entities[hit.id];
    if (!entity || entity.missing !== undefined || !isHuman(entity)) continue;

    const birth = claimDate(entity, "P569");
    const death = claimDate(entity, "P570");
    const name =
      entity.labels?.es?.value || entity.labels?.en?.value || hit.label || hit.id;
    const snippet =
      entity.descriptions?.es?.value ||
      entity.descriptions?.en?.value ||
      hit.description ||
      "Persona";

    people.push({
      id: hit.id,
      wikidataId: hit.id,
      name,
      snippet,
      isAlive: !death && validClaims(entity, "P570").length === 0,
      age: birth ? computeAge(birth, death ?? new Date()) : null,
      birthDate: birth ? birth.toISOString().slice(0, 10) : null,
      diedAt: death ? death.toISOString() : null,
    });
  }
  return people;
}

/**
 * Fecha de nacimiento ("AAAA-MM-DD" o null) de cada ID. Los que Wikidata no
 * devuelve no aparecen en el resultado.
 */
export async function getBirthDates(ids: string[]): Promise<Record<string, string | null>> {
  if (!ids.length) return {};
  const entities = await getEntities(ids, "claims");
  const result: Record<string, string | null> = {};
  for (const id of ids) {
    const entity = entities[id];
    if (!entity || entity.missing !== undefined) continue;
    const birth = claimDate(entity, "P569");
    result[id] = birth ? birth.toISOString().slice(0, 10) : null;
  }
  return result;
}

export type DeathStatus = { deceased: boolean; diedAt: string | null };

/** Estado vital de una lista de IDs de Wikidata. */
export async function getDeathStatuses(
  ids: string[]
): Promise<Record<string, DeathStatus>> {
  if (!ids.length) return {};
  const entities = await getEntities(ids, "claims");
  const result: Record<string, DeathStatus> = {};
  for (const id of ids) {
    const entity = entities[id];
    if (!entity || entity.missing !== undefined) continue;
    const death = claimDate(entity, "P570");
    // P570 puede existir con valor "desconocido" (sin fecha): cuenta como muerto
    const hasDeathClaim = validClaims(entity, "P570").length > 0;
    result[id] = {
      deceased: hasDeathClaim,
      diedAt: death ? death.toISOString() : null,
    };
  }
  return result;
}

export interface BetDoc {
  type: string;
  name: string;
  status: "deceased" | "alive";
  wikidataId: string;
  snippet?: string;
  age?: number | null;
  /**
   * Fecha de nacimiento "AAAA-MM-DD" (Wikidata). null = desconocida;
   * ausente = apuestas antiguas que aún no la tienen (se rellena sola).
   */
  birthDate?: string | null;
  /** Fecha de fallecimiento (ISO) si se conoce */
  diedAt?: string | null;
}

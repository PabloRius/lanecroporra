import { adminDb, serverConfigured } from "@/server/admin";
import { deathsOfYear, MIN_GROUPS, MIN_LISTS, publicTop, seasonPicks, type SeasonPicks } from "@/server/public-stats";
import { cache } from "react";

/** Una lectura por temporada y render (varias piezas de la misma página la comparten). */
const picksOf = cache(async (season: number): Promise<SeasonPicks | null> => {
  if (!serverConfigured()) return null;
  try {
    return await seasonPicks(adminDb(), season);
  } catch (err) {
    console.error("[blog] datos de temporada", err);
    return null;
  }
});

const deathsOf = cache(async (year: number) => {
  if (!serverConfigured()) return null;
  try {
    return await deathsOfYear(adminDb(), year, (await picksOf(year)) ?? undefined);
  } catch (err) {
    console.error("[blog] fallecimientos", err);
    return null;
  }
});

const fmtDay = (iso: string) =>
  new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(iso));

const updated = () =>
  new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Madrid" }).format(new Date());

function Unavailable() {
  return <p className="text-muted-foreground">Estamos recopilando los datos. Vuelve en unas horas.</p>;
}

const wd = (id: string) => `https://www.wikidata.org/wiki/${id}`;

/** Famosos de las listas que han muerto en el año. */
export async function SeasonDeaths({ season }: { season: number }) {
  const deaths = await deathsOf(season);
  if (!deaths) return <Unavailable />;
  if (!deaths.length) return <p className="text-muted-foreground">Ningún famoso de las listas ha muerto todavía en {season}.</p>;
  return (
    <div className="esquela bg-card p-5 sm:p-6">
      <p className="kicker">
        {deaths.length} {deaths.length === 1 ? "fallecimiento" : "fallecimientos"} en {season} · actualizado el {updated()}
      </p>
      <ol className="mt-3 divide-y divide-border">
        {deaths.map((d) => (
          <li key={d.wikidataId} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2">
            <span className="font-serif text-lg font-bold">
              † <a href={wd(d.wikidataId)} target="_blank" rel="noopener noreferrer" className="hover:underline">{d.name}</a>
              {d.age !== null && <span className="font-sans text-sm font-normal text-muted-foreground"> · {d.age} años</span>}
            </span>
            <span className="text-sm text-muted-foreground">
              {fmtDay(d.diedAt)}
              {d.lists > 0 && ` · en ${d.lists} ${d.lists === 1 ? "lista" : "listas"}`}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Resumen en una frase de la temporada (para el principio del artículo). */
export async function SeasonSummary({ season }: { season: number }) {
  const [sp, deaths] = await Promise.all([picksOf(season), deathsOf(season)]);
  if (!sp || !deaths) return null;
  const top = deaths.slice().sort((a, b) => b.lists - a.lists)[0];
  return (
    <p>
      En {season} se jugaron <strong className="font-semibold text-foreground">{sp.lists} listas</strong> en{" "}
      <strong className="font-semibold text-foreground">{sp.groups} grupos</strong> de La Necroporra, y{" "}
      <strong className="font-semibold text-foreground">
        {deaths.length} {deaths.length === 1 ? "famoso" : "famosos"} de esas listas
      </strong>{" "}
      {deaths.length === 1 ? "ha muerto" : "han muerto"} durante el año
      {top && top.lists > 1 ? `. El que más listas llevaba era ${top.name}, en ${top.lists}` : ""}.
    </p>
  );
}

/** Los más elegidos de una temporada, con los umbrales de anonimato. */
export async function TopPicks({ season, limit = 25 }: { season: number; limit?: number }) {
  const sp = await picksOf(season);
  if (!sp) return <Unavailable />;
  const top = publicTop(sp, limit);
  if (!top.length)
    return (
      <p className="text-muted-foreground">
        Todavía no hay suficientes listas de {season} para publicar el ranking sin desvelar las de nadie. Vuelve en unos
        días.
      </p>
    );
  return (
    <div className="esquela bg-card p-5 sm:p-6">
      <p className="kicker">
        {sp.lists} listas de {sp.groups} grupos · actualizado el {updated()}
      </p>
      <ol className="mt-3 divide-y divide-border">
        {top.map((p, i) => (
          <li key={p.wikidataId} className="flex items-baseline gap-3 py-2">
            <span className="num w-6 shrink-0 text-right text-sm text-muted-foreground">{i + 1}</span>
            <span className={`flex-1 font-serif text-lg font-bold ${p.deceased ? "text-blood" : ""}`}>
              {p.deceased && "† "}
              <a href={wd(p.wikidataId)} target="_blank" rel="noopener noreferrer" className="hover:underline">{p.name}</a>
              {p.age !== null && <span className="font-sans text-sm font-normal text-muted-foreground"> · {p.age} años</span>}
            </span>
            <span className="num shrink-0 text-sm">
              {Math.round((p.lists / sp.lists) * 100)}%
              <span className="text-muted-foreground"> · {p.lists} listas</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-xs text-muted-foreground">
        Solo aparece quien está en al menos {MIN_LISTS} listas de {MIN_GROUPS} grupos distintos, así nadie puede deducir
        la lista de otro. Edad a 1 de enero de {season}.
      </p>
    </div>
  );
}

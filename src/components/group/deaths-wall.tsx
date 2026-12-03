"use client";

import { betScores } from "@/lib/scoring";
import type { SeasonInfo } from "@/lib/season";
import { GroupEvent, MembersMap } from "@/models/Group";
import { EsquelaCard, EsquelaData } from "./esquela-card";

/**
 * Esquelas: las de la temporada en curso (a partir de las listas y de los
 * eventos del grupo) y las de temporadas anteriores (solo eventos).
 */
export function DeathsWall({
  members,
  events,
  names,
  group,
  groupName,
  uid,
  onToggleCandle,
}: {
  members: MembersMap;
  events: GroupEvent[];
  names: Record<string, string>;
  group: SeasonInfo & { season: number };
  groupName: string;
  uid: string;
  onToggleCandle: (eventId: string, on: boolean) => void;
}) {
  const bySeason = new Map<number, Map<string, EsquelaData>>();
  const put = (season: number, d: EsquelaData) => {
    const m = bySeason.get(season) ?? new Map<string, EsquelaData>();
    m.set(d.key, { ...m.get(d.key), ...d });
    bySeason.set(season, m);
  };

  // Temporada actual: lo que dicen las listas (incluye marcados sin evento)
  for (const [owner, m] of Object.entries(members)) {
    for (const b of m.list.bets) {
      if (!betScores(b, group)) continue;
      const key = b.wikidataId;
      const prev = bySeason.get(group.season)?.get(key);
      put(group.season, {
        key,
        name: b.name,
        snippet: b.snippet,
        age: b.age,
        diedAt: b.diedAt,
        owners: [...(prev?.owners ?? []), owner],
        candles: prev?.candles ?? [],
      });
    }
  }
  // Eventos (dan velas y cubren temporadas archivadas)
  for (const e of events) {
    const prev = bySeason.get(e.season)?.get(e.wikidataId);
    put(e.season, {
      key: e.wikidataId,
      name: e.name,
      snippet: e.snippet,
      age: e.age,
      diedAt: e.diedAt,
      owners: prev?.owners?.length ? prev.owners : e.owners,
      eventId: e.id,
      candles: e.candles,
    });
  }

  const seasons = [...bySeason.keys()].sort((a, b) => b - a);
  if (!seasons.length) {
    return (
      <p className="py-8 text-center font-serif text-lg italic text-muted-foreground">
        Sin esquelas por ahora. Todos vuestros famosos siguen dando guerra.
      </p>
    );
  }

  return (
    <div className="space-y-10">
      {seasons.map((season) => {
        const rows = [...bySeason.get(season)!.values()].sort(
          (a, b) => new Date(b.diedAt ?? 0).getTime() - new Date(a.diedAt ?? 0).getTime()
        );
        return (
          <section key={season}>
            {seasons.length > 1 && (
              <h3 className="mb-4 border-b border-ink pb-1 text-xl font-black">Temporada {season}</h3>
            )}
            <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
              {rows.map((d) => (
                <EsquelaCard
                  key={d.key}
                  data={d}
                  ownerNames={d.owners.map((o) => names[o] ?? "…")}
                  groupName={groupName}
                  season={season}
                  uid={uid}
                  onToggleCandle={d.eventId ? (on) => onToggleCandle(d.eventId!, on) : undefined}
                />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

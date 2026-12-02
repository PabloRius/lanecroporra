"use client";

import { formatDate } from "@/lib/dates";
import { betScores } from "@/lib/scoring";
import type { SeasonInfo } from "@/lib/season";
import { MembersMap } from "@/models/Group";

/** Esquelas de la temporada: quién ha muerto y a quién le dio puntos. */
export function DeathsWall({
  members,
  names,
  group,
}: {
  members: MembersMap;
  names: Record<string, string>;
  group: SeasonInfo;
}) {
  const deaths = new Map<
    string,
    { name: string; snippet?: string; age?: number | null; diedAt?: string | null; owners: string[] }
  >();
  for (const [uid, m] of Object.entries(members)) {
    for (const bet of m.list.bets) {
      if (!betScores(bet, group)) continue;
      const row = deaths.get(bet.wikidataId) ?? {
        name: bet.name,
        snippet: bet.snippet,
        age: bet.age,
        diedAt: bet.diedAt,
        owners: [],
      };
      row.owners.push(uid);
      deaths.set(bet.wikidataId, row);
    }
  }
  const rows = [...deaths.values()].sort(
    (a, b) => new Date(b.diedAt ?? 0).getTime() - new Date(a.diedAt ?? 0).getTime()
  );

  if (!rows.length) {
    return (
      <p className="py-8 text-center font-serif text-lg italic text-muted-foreground">
        Sin esquelas por ahora. Todos tus famosos siguen dando guerra.
      </p>
    );
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {rows.map((d) => (
        <article key={d.name} className="esquela bg-card p-5 text-center">
          <p className="text-2xl leading-none">†</p>
          <h3 className="mt-2 text-xl font-black">{d.name}</h3>
          <p className="mt-1 text-xs text-muted-foreground first-letter:uppercase">
            {d.snippet}
            {d.age != null && ` · ${d.age} años`}
          </p>
          {d.diedAt && (
            <p className="kicker mt-2">Falleció el {formatDate(new Date(d.diedAt))}</p>
          )}
          <div className="rule my-3" />
          <p className="text-xs text-muted-foreground">
            +1 para {d.owners.map((u) => names[u] ?? "…").join(", ")}
          </p>
        </article>
      ))}
    </div>
  );
}

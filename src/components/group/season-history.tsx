"use client";

import { getSeasonArchives } from "@/lib/firestore/groups";
import { MembersMap, SeasonArchive } from "@/models/Group";
import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

type AllTime = {
  uid: string;
  name: string;
  points: number;
  seasons: number;
  wins: number;
  best: number;
};

/** Historial del grupo y clasificación de todos los tiempos. */
export function SeasonHistory({
  groupId,
  current,
  currentSeason,
  names,
}: {
  groupId: string;
  /** temporada en curso (si no está archivada todavía) */
  current?: MembersMap;
  currentSeason: number;
  names: Record<string, string>;
}) {
  const [archives, setArchives] = useState<SeasonArchive[] | null>(null);

  useEffect(() => {
    getSeasonArchives(groupId)
      .then(setArchives)
      .catch((err) => {
        console.error(err);
        setArchives([]);
      });
  }, [groupId]);

  if (!archives) {
    return (
      <div className="flex justify-center py-10">
        <Loader2 className="animate-spin" />
      </div>
    );
  }

  // Agregado histórico (+ la temporada en curso si aún no está archivada)
  const table = new Map<string, AllTime>();
  const add = (uid: string, name: string, points: number, won: boolean) => {
    const row = table.get(uid) ?? { uid, name, points: 0, seasons: 0, wins: 0, best: 0 };
    row.points += points;
    row.seasons += 1;
    row.wins += won ? 1 : 0;
    row.best = Math.max(row.best, points);
    row.name = names[uid] ?? name;
    table.set(uid, row);
  };
  for (const a of archives) {
    for (const s of a.standings) add(s.uid, s.displayName, s.points, a.winnerIds.includes(s.uid));
  }
  const live = current && !archives.some((a) => a.season === currentSeason);
  if (live) {
    for (const [uid, m] of Object.entries(current)) {
      if (m.betCount > 0) add(uid, names[uid] ?? "…", m.points, false);
    }
  }
  const allTime = [...table.values()].sort(
    (a, b) => b.points - a.points || b.wins - a.wins
  );
  const record = archives
    .flatMap((a) => a.standings.map((s) => ({ ...s, season: a.season })))
    .sort((a, b) => b.points - a.points)[0];

  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_22rem]">
      <section>
        <h3 className="mb-1 text-2xl font-black">Tabla histórica</h3>
        <p className="mb-4 text-sm text-muted-foreground">
          Puntos sumados en todas las temporadas
          {live && " (incluye la temporada en curso)"}.
        </p>
        {allTime.length === 0 ? (
          <p className="text-sm text-muted-foreground">Todavía no hay datos.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[26rem] text-sm">
              <thead>
                <tr className="kicker border-b-2 border-ink text-left">
                  <th className="py-2 pr-2">#</th>
                  <th className="py-2">Jugador</th>
                  <th className="py-2 text-right">Temp.</th>
                  <th className="py-2 text-right">Títulos</th>
                  <th className="py-2 text-right">Mejor</th>
                  <th className="py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="num">
                {allTime.map((r, i) => (
                  <tr key={r.uid} className="border-b border-border">
                    <td className="py-2 pr-2 text-muted-foreground">{i + 1}</td>
                    <td className="py-2 font-sans font-medium">
                      <Link href={`/u/${r.uid}`} className="hover:underline">
                        {r.name}
                      </Link>
                    </td>
                    <td className="py-2 text-right">{r.seasons}</td>
                    <td className="py-2 text-right">{r.wins ? "🏆".repeat(Math.min(r.wins, 3)) + (r.wins > 3 ? `×${r.wins}` : "") : "—"}</td>
                    <td className="py-2 text-right">{r.best}</td>
                    <td className="py-2 text-right font-serif text-lg font-black">{r.points}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section>
        <h3 className="mb-4 text-2xl font-black">Temporadas</h3>
        {archives.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Cuando termine la primera temporada quedará aquí archivada.
          </p>
        ) : (
          <ul className="space-y-3">
            {archives.map((a) => {
              const winners = a.standings.filter((s) => a.winnerIds.includes(s.uid));
              return (
                <li key={a.season} className="border-2 border-ink bg-card p-4">
                  <div className="flex items-baseline justify-between">
                    <span className="font-serif text-3xl font-black num">{a.season}</span>
                    <span className="kicker">
                      {a.final === false ? "En juego hasta el 31/12" : `${a.standings.length} jugadores`}
                    </span>
                  </div>
                  <p className="mt-2 text-sm">
                    {a.final === false ? (
                      a.standings[0] ? (
                        <>
                          Va primero <strong>{names[a.standings[0].uid] ?? a.standings[0].displayName}</strong>{" "}
                          con {a.standings[0].points} {a.standings[0].points === 1 ? "punto" : "puntos"}
                        </>
                      ) : (
                        <span className="text-muted-foreground">Sin jugadores.</span>
                      )
                    ) : winners.length ? (
                      <>
                        🏆 <strong>{winners.map((w) => names[w.uid] ?? w.displayName).join(", ")}</strong>{" "}
                        con {winners[0].points} {winners[0].points === 1 ? "punto" : "puntos"}
                      </>
                    ) : (
                      <span className="text-muted-foreground">Nadie sumó puntos.</span>
                    )}
                  </p>
                  <Link
                    href={`/dashboard/${groupId}/acta?season=${a.season}`}
                    className="kicker mt-2 inline-block underline underline-offset-4 hover:text-foreground"
                  >
                    Ver acta
                  </Link>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {(() => {
                      const n = a.standings.reduce((t, s) => t + s.points, 0);
                      return `${n} ${n === 1 ? "acierto" : "aciertos"} en total`;
                    })()}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
        {record && record.points > 0 && (
          <p className="mt-4 border-t border-ink pt-3 text-sm">
            <span className="kicker block">Récord del grupo</span>
            {names[record.uid] ?? record.displayName}: {record.points}{" "}
            {record.points === 1 ? "punto" : "puntos"} en {record.season}
          </p>
        )}
      </section>
    </div>
  );
}

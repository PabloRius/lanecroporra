"use client";

import { betScores } from "@/lib/scoring";
import type { SeasonInfo } from "@/lib/season";
import { cn } from "@/lib/utils";
import { MembersMap } from "@/models/Group";
import { Check, ChevronDown, Trophy } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { BetRow } from "./bet-row";

/**
 * Clasificación. Con las listas abiertas solo enseña quién ha enviado la
 * suya; después, el ranking de quienes tienen lista.
 */
export function Leaderboard({
  members,
  names,
  me,
  group,
  open,
  winnerIds = [],
}: {
  members: MembersMap;
  names: Record<string, string>;
  me: string;
  group: SeasonInfo;
  open: boolean;
  winnerIds?: string[];
}) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const entries = Object.entries(members);

  if (open) {
    const sent = entries.filter(([, m]) => m.betCount > 0).length;
    return (
      <div>
        <p className="mb-3 text-sm text-muted-foreground">
          La clasificación aparece cuando se cierran las listas. Por ahora,
          quién ha hecho los deberes ({sent}/{entries.length}):
        </p>
        <ul className="divide-y divide-border border-y border-ink">
          {entries
            .sort(([, a], [, b]) => b.betCount - a.betCount)
            .map(([uid, m]) => (
              <li key={uid} className="flex items-center justify-between gap-3 py-2.5">
                <Link
                  href={`/u/${uid}`}
                  className={cn("truncate hover:underline", uid === me && "font-semibold")}
                >
                  {uid === me ? "Tú" : names[uid] ?? "…"}
                </Link>
                {m.betCount > 0 ? (
                  <span className="flex items-center gap-1 font-mono text-xs uppercase tracking-wider">
                    <Check className="h-3.5 w-3.5" /> Lista enviada
                  </span>
                ) : (
                  <span className="font-mono text-xs uppercase tracking-wider text-muted-foreground">
                    Pendiente
                  </span>
                )}
              </li>
            ))}
        </ul>
      </div>
    );
  }

  const players = entries
    .filter(([, m]) => m.betCount > 0 || m.list.bets.length > 0)
    .sort(([, a], [, b]) => b.points - a.points);
  const without = entries.length - players.length;

  if (!players.length) {
    return <p className="text-sm text-muted-foreground">Nadie envió lista esta temporada.</p>;
  }

  return (
    <div>
      <ol className="border-t-2 border-ink">
        {players.map(([uid, m]) => {
          const rank = players.findIndex(([, p]) => p.points === m.points) + 1;
          const hits = m.list.bets.filter((b) => betScores(b, group));
          const isOpen = expanded === uid;
          return (
            <li key={uid} className="border-b border-ink">
              <button
                type="button"
                onClick={() => setExpanded(isOpen ? null : uid)}
                className="flex w-full items-center gap-3 py-3 text-left hover:bg-accent/60 sm:gap-4"
                aria-expanded={isOpen}
              >
                <span
                  className={cn(
                    "num w-8 shrink-0 text-center font-serif text-2xl font-black",
                    rank === 1 && "text-blood"
                  )}
                >
                  {winnerIds.includes(uid) ? (
                    <Trophy className="mx-auto h-5 w-5 text-blood" />
                  ) : (
                    rank
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cn("block truncate font-medium", uid === me && "font-bold")}>
                    {uid === me ? `${names[uid] ?? "Tú"} (tú)` : names[uid] ?? "…"}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {hits.length
                      ? hits.map((h) => `† ${h.name}`).join("  ")
                      : `${m.betCount} en la lista`}
                  </span>
                </span>
                <span className="num shrink-0 text-right">
                  <span className="font-serif text-2xl font-black">{m.points}</span>
                  <span className="ml-1 text-xs text-muted-foreground">
                    {m.points === 1 ? "pt" : "pts"}
                  </span>
                </span>
                <ChevronDown
                  className={cn(
                    "h-4 w-4 shrink-0 text-muted-foreground transition-transform",
                    isOpen && "rotate-180"
                  )}
                />
              </button>
              {isOpen && (
                <div className="mb-3 ml-11 border-l-2 border-border pl-3 sm:ml-12">
                  <ul>
                    {m.list.bets.map((bet, i) => (
                      <BetRow key={bet.wikidataId} bet={bet} group={group} index={i} open={false} />
                    ))}
                  </ul>
                  <Link
                    href={`/u/${uid}`}
                    className="kicker mt-1 inline-block underline underline-offset-4 hover:text-foreground"
                  >
                    Ficha y logros de {uid === me ? "ti" : names[uid] ?? "…"}
                  </Link>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {without > 0 && (
        <p className="mt-3 text-xs text-muted-foreground">
          {without} {without === 1 ? "miembro no envió" : "miembros no enviaron"} lista y no{" "}
          {without === 1 ? "puntúa" : "puntúan"} esta temporada.
        </p>
      )}
    </div>
  );
}

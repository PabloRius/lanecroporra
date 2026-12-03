"use client";

import { ageOn, describeRule, GHOST_REASON_TEXT, normalizeRuleSet } from "@/lib/age-rules";
import { cn } from "@/lib/utils";
import { GroupDoc } from "@/models/Group";
import { GhostBet } from "@/models/List";
import { Ghost, RotateCcw, X } from "lucide-react";
import { useEffect, useState } from "react";

/** Reglas del grupo en una línea (y las de la temporada siguiente si hay). */
export function RulesSummary({ group, className }: { group: GroupDoc; className?: string }) {
  const current = normalizeRuleSet(group.settings);
  const next = group.nextSettings ? normalizeRuleSet(group.nextSettings) : null;
  if (!current.rules.length && !next) return null;
  return (
    <div className={cn("border-l-4 border-ink pl-3 text-sm", className)}>
      {current.rules.length > 0 && (
        <>
          <p className="kicker">Reglas del grupo</p>
          <ul className="mt-1 space-y-0.5">
            {current.rules.map((r) => (
              <li key={`${r.kind}${r.age}`}>{describeRule(r)}</li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-muted-foreground">
            Edad a 1 de enero de {group.season}. Sin edad conocida, solo cabe en los huecos de cualquier edad.
          </p>
        </>
      )}
      {next && (
        <p className="mt-2 text-xs text-muted-foreground">
          Para {group.season + 1}: listas de {next.maxBets}
          {next.rules.length ? ` · ${next.rules.map(describeRule).join(" · ")}` : " · sin reglas de edad"}.
        </p>
      )}
    </div>
  );
}

const HIDE_KEY = "necroporra:hideGhosts";

/**
 * Famosos que salieron de la lista. Se pueden ocultar (la preferencia se
 * recuerda) y, mientras la lista está abierta, recuperar o descartar.
 */
export function GhostList({
  ghosts,
  season,
  cannotRestore,
  onRestore,
  onDiscard,
}: {
  ghosts: GhostBet[] | undefined;
  season: number;
  /** motivo por el que no se puede recuperar (null = se puede) */
  cannotRestore?: (g: GhostBet) => string | null;
  onRestore?: (g: GhostBet) => void;
  onDiscard?: (g: GhostBet) => void;
}) {
  const [hidden, setHidden] = useState(false);
  useEffect(() => setHidden(localStorage.getItem(HIDE_KEY) === "1"), []);
  if (!ghosts?.length) return null;
  const toggle = () => {
    localStorage.setItem(HIDE_KEY, hidden ? "0" : "1");
    setHidden(!hidden);
  };

  return (
    <section className="mt-6">
      <div className="flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 font-serif text-lg font-black">
          <Ghost className="h-4 w-4" /> Fantasmas
          <span className="num text-sm font-normal text-muted-foreground">({ghosts.length})</span>
        </h3>
        <button
          type="button"
          onClick={toggle}
          role="switch"
          aria-checked={!hidden}
          className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground"
        >
          <span
            className={cn(
              "relative h-4 w-7 rounded-full border border-ink transition-colors",
              hidden ? "bg-card" : "bg-ink"
            )}
          >
            <span
              className={cn(
                "absolute top-0.5 h-2.5 w-2.5 rounded-full transition-all",
                hidden ? "left-0.5 bg-ink" : "left-3.5 bg-card"
              )}
            />
          </span>
          {hidden ? "Mostrar" : "Ocultar"}
        </button>
      </div>
      {!hidden && (
        <>
          <p className="mt-1 text-xs text-muted-foreground">
            Salieron de tu lista. No cuentan para nada
            {onRestore ? ", pero puedes recuperarlos si dejas hueco." : "."}
          </p>
          <ul className="mt-2 border-y border-dashed border-ink/60">
            {ghosts.map((g) => {
              const reason = cannotRestore?.(g) ?? null;
              const age = ageOn(g.birthDate, season);
              return (
                <li
                  key={g.wikidataId}
                  className="flex items-center gap-3 border-b border-dashed border-border px-2 py-2 last:border-b-0"
                >
                  <div className="min-w-0 flex-1 opacity-70">
                    <p className="truncate font-medium italic">{g.name}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {age !== null ? `${age} años · ` : "Edad desconocida · "}
                      {GHOST_REASON_TEXT[g.reason] ?? "Quitado"}
                    </p>
                    {onRestore && reason && <p className="text-xs text-muted-foreground">{reason}</p>}
                  </div>
                  {onRestore && (
                    <button
                      type="button"
                      disabled={!!reason}
                      onClick={() => onRestore(g)}
                      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-sm border border-ink px-2 text-xs hover:bg-accent disabled:opacity-40"
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Recuperar
                    </button>
                  )}
                  {onDiscard && (
                    <button
                      type="button"
                      onClick={() => onDiscard(g)}
                      aria-label={`Olvidar a ${g.name}`}
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-sm text-muted-foreground hover:bg-accent hover:text-blood"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

/** ¿La lista se quedó vacía al cerrar por no cumplir las reglas? */
export function rejectedAtClose(bets: unknown[], ghosts: GhostBet[] | undefined) {
  return bets.length === 0 && !!ghosts?.some((g) => g.reason === "close");
}

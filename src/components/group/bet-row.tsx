import { formatDate } from "@/lib/dates";
import { betScores } from "@/lib/scoring";
import type { SeasonInfo } from "@/lib/season";
import { cn } from "@/lib/utils";
import { BetDoc } from "@/models/Bet";

/** Una línea de lista: nombre, descripción y, si toca, la cruz. */
export function BetRow({
  bet,
  group,
  index,
  open,
}: {
  bet: BetDoc;
  group: SeasonInfo;
  index: number;
  /** listas abiertas: un muerto es un aviso, no un acierto */
  open: boolean;
}) {
  const dead = bet.status === "deceased";
  const scores = !open && betScores(bet, group);

  return (
    <li className="flex items-baseline gap-3 border-b border-border py-2.5 last:border-b-0">
      <span className="num w-6 shrink-0 text-right text-xs text-muted-foreground">
        {index + 1}
      </span>
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            "truncate font-medium",
            dead && !scores && "text-muted-foreground line-through"
          )}
        >
          {bet.name}
        </p>
        <p className="truncate text-xs text-muted-foreground first-letter:uppercase">
          {bet.snippet || "—"}
          {bet.age != null && ` · ${bet.age} años`}
        </p>
      </div>
      {dead && (
        <span
          className={cn(
            "shrink-0 text-right font-mono text-[10px] uppercase tracking-wider",
            scores ? "text-blood" : open ? "text-blood" : "text-muted-foreground"
          )}
          title={bet.diedAt ? `Falleció el ${formatDate(new Date(bet.diedAt))}` : undefined}
        >
          {scores ? "† +1" : open ? "† Cámbialo" : "† No puntúa"}
          {bet.diedAt && (
            <span className="block normal-case tracking-normal">
              {formatDate(new Date(bet.diedAt))}
            </span>
          )}
        </span>
      )}
    </li>
  );
}

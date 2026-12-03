import { ACHIEVEMENT_ORDER, ACHIEVEMENTS, type AchievementId } from "@/lib/career";
import { cn } from "@/lib/utils";

type Earned = { id: string; count: number; season: number };

/**
 * Logros como medallas de imprenta. `showLocked` enseña también los que
 * faltan (en tu propio perfil, para picar), en gris.
 */
export function Achievements({
  earned,
  showLocked = false,
}: {
  earned: Earned[];
  showLocked?: boolean;
}) {
  const got = new Map(earned.map((e) => [e.id, e]));
  const ids = ACHIEVEMENT_ORDER.filter((id) => showLocked || got.has(id));

  if (!ids.length) {
    return (
      <p className="font-serif italic text-muted-foreground">
        Ningún logro todavía. Todo llegará.
      </p>
    );
  }

  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {ids.map((id) => {
        const a = ACHIEVEMENTS[id as AchievementId];
        const e = got.get(id);
        const humor = a.tone === "humor";
        return (
          <li
            key={id}
            title={a.description}
            className={cn(
              "flex flex-col items-center border-2 bg-card px-2 py-4 text-center",
              e ? (humor ? "border-border" : "border-ink") : "border-dashed border-border opacity-45"
            )}
          >
            <span
              className={cn(
                "grid h-14 w-14 place-items-center rounded-full border-2 font-serif text-xl font-black",
                e && !humor ? "border-blood text-blood" : "border-current text-muted-foreground"
              )}
              aria-hidden
            >
              {a.mark}
            </span>
            <span className="mt-2 font-serif text-base font-black leading-tight">{a.title}</span>
            <span className="mt-1 text-[11px] leading-snug text-muted-foreground">{a.description}</span>
            {e && (
              <span className="kicker mt-2">
                {e.count > 1 ? `×${e.count} · ` : ""}
                {e.season}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

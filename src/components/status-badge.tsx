import { cn } from "@/lib/utils";
import { effectiveStatus, type SeasonInfo } from "@/lib/season";

const LABELS = {
  draft: "Listas abiertas",
  activo: "En juego",
  finalizado: "Finalizado",
} as const;

export function StatusBadge({
  group,
  className,
}: {
  group: SeasonInfo;
  className?: string;
}) {
  const status = effectiveStatus(group);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-sm border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider",
        status === "draft" && "border-ink",
        status === "activo" && "border-blood text-blood",
        status === "finalizado" && "border-border text-muted-foreground",
        className
      )}
    >
      {status === "activo" && (
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-blood" />
      )}
      {LABELS[status]}
    </span>
  );
}

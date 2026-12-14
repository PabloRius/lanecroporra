import type { Guide } from "@/lib/install-guide";

/** Pinta los pasos de instalación (lo marcado con ** va en negrita). */
export function InstallSteps({ guide, className }: { guide: Guide; className?: string }) {
  return (
    <div className={className}>
      <ol className="list-decimal space-y-1 pl-5">
        {guide.steps.map((s, i) => (
          <li key={i}>
            {s.split("**").map((part, j) =>
              j % 2 ? (
                <strong key={j} className="text-foreground">
                  {part}
                </strong>
              ) : (
                part
              )
            )}
          </li>
        ))}
      </ol>
      {guide.note && <p className="mt-2 text-xs">{guide.note}</p>}
    </div>
  );
}

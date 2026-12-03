"use client";

import { formatDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { Loader2, Share2 } from "lucide-react";
import { forwardRef, useRef, useState } from "react";
import { toast } from "sonner";

export type EsquelaData = {
  key: string;
  name: string;
  snippet?: string;
  age?: number | null;
  diedAt?: string | null;
  owners: string[];
  eventId?: string;
  candles: string[];
};

/** La esquela en sí, con aspecto de recorte de periódico. */
export const Esquela = forwardRef<
  HTMLDivElement,
  {
    data: EsquelaData;
    ownerNames: string[];
    groupName: string;
    season: number;
    size?: "md" | "lg";
  }
>(function Esquela({ data, ownerNames, groupName, season, size = "md" }, ref) {
  return (
    <div ref={ref} className="esquela bg-card p-5 text-center text-foreground sm:p-6">
      <p className="kicker">La Necroporra · {season}</p>
      <p className={cn("mt-3 leading-none", size === "lg" ? "text-4xl" : "text-2xl")}>†</p>
      <h3 className={cn("mt-2 font-black leading-tight", size === "lg" ? "text-3xl sm:text-4xl" : "text-xl")}>
        {data.name}
      </h3>
      <p className="mt-1 text-xs text-muted-foreground">
        {data.snippet ? data.snippet.charAt(0).toUpperCase() + data.snippet.slice(1) : ""}
        {data.age != null && ` · ${data.age} años`}
      </p>
      {data.diedAt && (
        <p className="kicker mt-2">Falleció el {formatDate(new Date(data.diedAt))}</p>
      )}
      <div className="rule-double my-3" />
      <p className={cn("font-serif italic", size === "lg" ? "text-lg" : "text-sm")}>
        +1 para {ownerNames.join(", ")}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">en «{groupName}»</p>
    </div>
  );
});

/** Exporta un nodo a PNG y lo comparte (móvil) o lo descarga (escritorio). */
export async function shareNodeAsImage(node: HTMLElement, filename: string, text: string) {
  const { toBlob } = await import("html-to-image");
  const bg = getComputedStyle(document.body).backgroundColor;
  const blob = await toBlob(node, { pixelRatio: 2, backgroundColor: bg, cacheBust: true });
  if (!blob) throw new Error("No se pudo generar la imagen");
  const file = new File([blob], filename, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], text });
    return "shared";
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return "downloaded";
}

/** Esquela + vela + botón de compartir. */
export function EsquelaCard({
  data,
  ownerNames,
  groupName,
  season,
  uid,
  onToggleCandle,
  size,
}: {
  data: EsquelaData;
  ownerNames: string[];
  groupName: string;
  season: number;
  uid: string;
  onToggleCandle?: (on: boolean) => void;
  size?: "md" | "lg";
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [sharing, setSharing] = useState(false);
  const lit = data.candles.includes(uid);

  const share = async () => {
    if (!ref.current) return;
    setSharing(true);
    try {
      const r = await shareNodeAsImage(
        ref.current,
        `esquela-${data.name.toLowerCase().replace(/\W+/g, "-")}.png`,
        `† ${data.name}. +1 para ${ownerNames.join(", ")} en «${groupName}»`
      );
      if (r === "downloaded") toast.success("Esquela descargada");
    } catch (err) {
      if ((err as Error)?.name !== "AbortError") {
        console.error(err);
        toast.error("No se pudo generar la esquela");
      }
    } finally {
      setSharing(false);
    }
  };

  return (
    <article>
      <Esquela ref={ref} data={data} ownerNames={ownerNames} groupName={groupName} season={season} size={size} />
      <div className="mt-2 flex items-center justify-between gap-2">
        {onToggleCandle && data.eventId ? (
          <button
            onClick={() => onToggleCandle(!lit)}
            aria-pressed={lit}
            title={lit ? "Apagar tu vela" : "Encender una vela"}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-sm border px-2.5 text-sm",
              lit ? "border-blood text-blood" : "border-ink hover:bg-accent"
            )}
          >
            <span aria-hidden>🕯️</span>
            <span className="num">{data.candles.length}</span>
            <span className="sr-only">velas</span>
          </button>
        ) : (
          <span />
        )}
        <button
          onClick={share}
          disabled={sharing}
          className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-ink px-2.5 text-sm hover:bg-accent disabled:opacity-50"
        >
          {sharing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Share2 className="h-3.5 w-3.5" />}
          Compartir
        </button>
      </div>
    </article>
  );
}

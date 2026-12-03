"use client";

import { shareNodeAsImage } from "@/components/group/esquela-card";
import { useProfiles } from "@/hooks/useProfiles";
import { formatDate } from "@/lib/dates";
import { getGroupById, getSeasonArchives } from "@/lib/firestore/groups";
import { gameStart, listsOpen } from "@/lib/season";
import { BetDoc } from "@/models/Bet";
import { useAuth } from "@/providers/auth-provider";
import { ArrowLeft, Loader2, Printer, Share2 } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, use, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

type Acta = {
  groupName: string;
  season: number;
  closedAt: Date | null;
  players: Array<{ uid: string; name?: string; bets: BetDoc[] }>;
};

export default function ActaPageWrapper(props: { params: Promise<{ groupId: string }> }) {
  return (
    <Suspense fallback={<Loading />}>
      <ActaPage {...props} />
    </Suspense>
  );
}

function Loading() {
  return (
    <div className="flex h-full items-center justify-center">
      <Loader2 className="animate-spin" />
    </div>
  );
}

/**
 * Acta de cierre: todas las listas de una temporada tal y como quedaron
 * selladas, con la fecha y la hora. Imprimible y compartible.
 */
function ActaPage({ params }: { params: Promise<{ groupId: string }> }) {
  const { groupId } = use(params);
  const search = useSearchParams();
  const { currentUser } = useAuth();
  const [acta, setActa] = useState<Acta | null | undefined>(undefined);
  const [sharing, setSharing] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!currentUser) return;
    (async () => {
      const group = await getGroupById(groupId, currentUser.uid);
      if (!group?.members) return setActa(null);
      const wanted = Number(search.get("season")) || group.season;

      if (wanted === group.season && !listsOpen(group)) {
        setActa({
          groupName: group.name,
          season: group.season,
          closedAt: gameStart(group),
          players: Object.entries(group.members)
            .filter(([, m]) => m.list.bets.length)
            .map(([uid, m]) => ({ uid, bets: m.list.bets })),
        });
        return;
      }
      const archive = (await getSeasonArchives(groupId)).find((a) => a.season === wanted);
      if (!archive) return setActa(null);
      setActa({
        groupName: archive.groupName || group.name,
        season: archive.season,
        closedAt: archive.closedAt,
        players: archive.standings.map((s) => ({ uid: s.uid, name: s.displayName, bets: s.bets })),
      });
    })().catch((err) => {
      console.error(err);
      setActa(null);
    });
  }, [groupId, currentUser, search]);

  const names = useProfiles(acta?.players.map((p) => p.uid) ?? []);

  if (acta === undefined) return <Loading />;
  if (acta === null) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
        <h1 className="text-3xl font-black">No hay acta todavía</h1>
        <p className="text-muted-foreground">
          El acta se publica cuando se cierran las listas de la temporada.
        </p>
        <Link href={`/dashboard/${groupId}`} className="underline underline-offset-4">
          Volver al grupo
        </Link>
      </div>
    );
  }

  const players = [...acta.players].sort((a, b) =>
    (names[a.uid] ?? a.name ?? "").localeCompare(names[b.uid] ?? b.name ?? "", "es")
  );
  const tally = new Map<string, { name: string; n: number }>();
  players.forEach((p) =>
    p.bets.forEach((b) => {
      const row = tally.get(b.wikidataId) ?? { name: b.name, n: 0 };
      row.n += 1;
      tally.set(b.wikidataId, row);
    })
  );
  const top = [...tally.values()].sort((a, b) => b.n - a.n).filter((t) => t.n > 1).slice(0, 5);
  const ages = players.flatMap((p) => p.bets.map((b) => b.age)).filter((a): a is number => a != null);
  const avgAge = ages.length ? Math.round(ages.reduce((x, y) => x + y, 0) / ages.length) : null;

  const share = async () => {
    if (!ref.current) return;
    setSharing(true);
    try {
      const r = await shareNodeAsImage(
        ref.current,
        `acta-${acta.season}.png`,
        `Acta de cierre de «${acta.groupName}», temporada ${acta.season}`
      );
      if (r === "downloaded") toast.success("Acta descargada");
    } catch (err) {
      if ((err as Error)?.name !== "AbortError") toast.error("No se pudo generar la imagen");
    } finally {
      setSharing(false);
    }
  };

  return (
    <div className="paper min-h-full px-4 py-6 sm:px-6 lg:px-8 print:bg-white print:p-0">
      <div className="mx-auto mb-4 flex max-w-4xl items-center justify-between gap-2 print:hidden">
        <Link
          href={`/dashboard/${groupId}`}
          className="kicker inline-flex items-center gap-1 hover:text-foreground"
        >
          <ArrowLeft className="h-3 w-3" /> Volver al grupo
        </Link>
        <div className="flex gap-2">
          <button
            onClick={share}
            disabled={sharing}
            className="inline-flex h-9 items-center gap-2 rounded-sm border border-ink px-3 text-sm hover:bg-accent disabled:opacity-50"
          >
            {sharing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Share2 className="h-4 w-4" />}
            Imagen
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex h-9 items-center gap-2 rounded-sm bg-primary px-3 text-sm font-semibold text-primary-foreground hover:opacity-90"
          >
            <Printer className="h-4 w-4" /> Imprimir / PDF
          </button>
        </div>
      </div>

      <article ref={ref} className="mx-auto max-w-4xl border-2 border-ink bg-card p-6 sm:p-10 print:border-0">
        <header className="border-b-[3px] border-double border-ink pb-4 text-center">
          <p className="kicker">La Necroporra · Edición oficial</p>
          <h1 className="mt-2 text-5xl font-black tracking-tight sm:text-6xl">Acta de cierre</h1>
          <p className="mt-2 font-serif text-xl italic">
            «{acta.groupName}» · Temporada {acta.season}
          </p>
        </header>

        <p className="kicker flex flex-wrap justify-between gap-2 border-b border-ink py-2">
          <span>
            Listas selladas el {acta.closedAt ? formatDate(acta.closedAt, true) : "—"}
          </span>
          <span>
            {players.length} jugadores · {tally.size} famosos distintos
            {avgAge != null && ` · edad media ${avgAge}`}
          </span>
        </p>

        <div className="mt-6 gap-8 sm:columns-2 lg:columns-3">
          {players.map((p) => (
            <section key={p.uid} className="mb-6 break-inside-avoid">
              <h2 className="border-b border-ink pb-1 text-xl font-black">
                {names[p.uid] ?? p.name ?? "…"}
              </h2>
              <ol className="mt-2 space-y-1 text-sm">
                {p.bets.map((b, i) => (
                  <li key={b.wikidataId} className="flex gap-2">
                    <span className="num w-5 shrink-0 text-right text-muted-foreground">{i + 1}.</span>
                    <span className="min-w-0">
                      {b.name}
                      {b.age != null && <span className="text-muted-foreground"> ({b.age})</span>}
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>

        {top.length > 0 && (
          <footer className="mt-4 border-t-[3px] border-double border-ink pt-4 text-sm">
            <p className="kicker mb-1">Coincidencias</p>
            <p>
              {top.map((t) => `${t.name} (${t.n} listas)`).join(" · ")}
            </p>
          </footer>
        )}
        <p className="mt-6 text-center font-serif text-sm italic text-muted-foreground">
          Conste que las listas anteriores quedaron cerradas en la fecha indicada y
          no pueden modificarse. Que el destino reparta suerte.
        </p>
      </article>
    </div>
  );
}

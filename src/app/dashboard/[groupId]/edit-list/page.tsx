"use client";

import { BetRow } from "@/components/group/bet-row";
import { GhostList, rejectedAtClose, RulesSummary } from "@/components/group/list-extras";
import { ageAllowed, ageOn, cannotAdd, normalizeRuleSet, placeInDrawers } from "@/lib/age-rules";
import { Input } from "@/components/ui/input";
import { useDebounce } from "@/hooks/useDebounce";
import { formatDate, getTimeLeft } from "@/lib/dates";
import { getGroupById, saveList } from "@/lib/firestore/groups";
import { getPopularity, Popularity } from "@/lib/firestore/stats";
import { listsEditable, listsOpen, seasonListsOpenAt } from "@/lib/season";
import { cn } from "@/lib/utils";
import { getBirthDates, searchPeople, WikiPerson } from "@/lib/wikidata";
import { BetDoc } from "@/models/Bet";
import { GhostBet } from "@/models/List";
import { GroupDoc } from "@/models/Group";
import { useAuth } from "@/providers/auth-provider";
import {
  ArrowLeft,
  Check,
  Loader2,
  Lock,
  Plus,
  Save,
  Search,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

export default function EditListPage({
  params,
}: {
  params: Promise<{ groupId: string }>;
}) {
  const { groupId } = use(params);
  const router = useRouter();
  const { currentUser, loading } = useAuth();

  const [groupData, setGroupData] = useState<GroupDoc | undefined | null>(
    undefined
  );
  const [bets, setBets] = useState<BetDoc[]>([]);
  const [ghosts, setGhosts] = useState<GhostBet[]>([]);
  const [hasChanges, setHasChanges] = useState(false);
  const [saving, setSaving] = useState(false);
  // Solo sirve para re-renderizar el contador cada minuto
  const [, setNow] = useState(() => Date.now());

  const [searchTerm, setSearchTerm] = useState("");
  const debouncedSearch = useDebounce(searchTerm.trim(), 400);
  const [suggestions, setSuggestions] = useState<WikiPerson[]>([]);
  const [searching, setSearching] = useState(false);
  const [popularity, setPopularity] = useState<Popularity | null>(null);

  useEffect(() => {
    getPopularity().then(setPopularity);
  }, []);

  // Carga del grupo y de mi lista
  useEffect(() => {
    if (!currentUser) return;
    let cancelled = false;
    getGroupById(groupId, currentUser.uid)
      .then((data) => {
        if (cancelled) return;
        setGroupData(data);
        const mine = data?.members?.[currentUser.uid];
        if (!mine) return;
        setBets(mine.list.bets);
        setGhosts(mine.list.ghosts ?? []);
        // Apuestas antiguas sin fecha de nacimiento: se completan con Wikidata
        const missing = mine.list.bets.filter((b) => b.birthDate === undefined).map((b) => b.wikidataId);
        if (missing.length) {
          getBirthDates(missing)
            .then((dates) => {
              if (cancelled) return;
              setBets((prev) =>
                prev.map((b) =>
                  b.birthDate === undefined ? { ...b, birthDate: dates[b.wikidataId] ?? null } : b
                )
              );
            })
            .catch((err) => console.warn("No se pudieron completar las edades", err));
        }
      })
      .catch((err) => {
        console.error(err);
        if (!cancelled) setGroupData(null);
      });
    return () => {
      cancelled = true;
    };
  }, [groupId, currentUser]);

  // Reloj para la cuenta atrás (cada minuto)
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  // Aviso al salir con cambios sin guardar
  useEffect(() => {
    if (!hasChanges) return;
    const handler = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [hasChanges]);

  // Búsqueda en Wikidata (cancela la anterior si sigues escribiendo)
  useEffect(() => {
    if (debouncedSearch.length < 2) {
      setSuggestions([]);
      setSearching(false);
      return;
    }
    const controller = new AbortController();
    setSearching(true);
    searchPeople(debouncedSearch, controller.signal)
      .then((people) => setSuggestions(people))
      .catch((err) => {
        if (err?.name !== "AbortError") {
          console.error("Wikidata search error", err);
          toast.error("No se pudo buscar en Wikidata. Inténtalo de nuevo.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setSearching(false);
      });
    return () => controller.abort();
  }, [debouncedSearch]);

  const maxBets = groupData?.settings.maxBets ?? 0;
  const season = groupData?.season ?? new Date().getFullYear();
  const ruleSet = useMemo(() => normalizeRuleSet(groupData?.settings), [groupData]);
  const hasRules = ruleSet.rules.length > 0;
  const whyNot = (p: Pick<BetDoc, "wikidataId" | "name" | "birthDate">) => cannotAdd(bets, p, ruleSet, season);

  const addBet = (person: WikiPerson) => {
    const reason = whyNot(person);
    if (reason) return toast.error(reason);
    setBets((prev) => [
      ...prev,
      {
        type: "person",
        name: person.name,
        wikidataId: person.wikidataId,
        snippet: person.snippet,
        age: person.age,
        birthDate: person.birthDate,
        status: "alive",
        diedAt: null,
      },
    ]);
    setGhosts((prev) => prev.filter((g) => g.wikidataId !== person.wikidataId));
    setHasChanges(true);
  };

  const removeBet = (wikidataId: string) => {
    setBets((prev) => prev.filter((b) => b.wikidataId !== wikidataId));
    setHasChanges(true);
  };

  const restoreGhost = (g: GhostBet) => {
    if (whyNot(g)) return;
    const { reason: _r, removedAt: _t, ...bet } = g;
    void _r;
    void _t;
    setBets((prev) => [...prev, bet]);
    setGhosts((prev) => prev.filter((x) => x.wikidataId !== g.wikidataId));
    setHasChanges(true);
  };

  const discardGhost = (g: GhostBet) => {
    setGhosts((prev) => prev.filter((x) => x.wikidataId !== g.wikidataId));
    setHasChanges(true);
  };

  const placed = useMemo(() => placeInDrawers(bets, ruleSet, season), [bets, ruleSet, season]);
  const invalid = placed.overflow.length > 0 || bets.length > maxBets;

  const handleSave = async () => {
    if (!currentUser) return;
    setSaving(true);
    try {
      await saveList(groupId, currentUser.uid, bets, ghosts);
      setHasChanges(false);
      toast.success("Lista guardada");
      router.push(`/dashboard/${groupId}`);
    } catch (err) {
      console.error(err);
      toast.error(
        err instanceof Error ? err.message : "No se pudo guardar la lista"
      );
    } finally {
      setSaving(false);
    }
  };

  if (groupData === undefined || loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="animate-spin" />
      </div>
    );
  }

  if (!groupData || !currentUser || !groupData.members?.[currentUser.uid]) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
        <h1 className="text-3xl font-black">
          {groupData === null ? "Grupo no encontrado" : "No eres miembro de este grupo"}
        </h1>
        <Link href="/dashboard" className="underline underline-offset-4">
          Volver a mis grupos
        </Link>
      </div>
    );
  }

  const open = listsEditable(groupData);
  const notYet = listsOpen(groupData) && !open;
  const timeLeft = getTimeLeft(groupData.deadline);
  const daysLeft = timeLeft.months * 30 + timeLeft.days;
  const full = bets.length >= maxBets;

  return (
    <div className="paper min-h-full">
      {/* Cabecera fija con el guardado */}
      <div className="sticky top-0 z-10 border-b-2 border-ink bg-background/95 px-4 py-3 backdrop-blur sm:px-6 lg:px-8">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              href={`/dashboard/${groupId}`}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-sm border border-ink hover:bg-accent"
              aria-label="Volver al grupo"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div className="min-w-0">
              <p className="kicker truncate">
                {groupData.name} · Temporada {groupData.season}
              </p>
              <h1 className="truncate text-xl font-black sm:text-2xl">
                {open ? "Tu lista" : notYet ? "Tu lista (aún no)" : "Tu lista (cerrada)"}
              </h1>
            </div>
          </div>
          {open ? (
            <button
              onClick={handleSave}
              disabled={!hasChanges || saving || invalid}
              className="inline-flex h-10 shrink-0 items-center gap-2 rounded-sm bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-40"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              <span className="hidden sm:inline">{saving ? "Guardando..." : "Guardar lista"}</span>
              <span className="sm:hidden">Guardar</span>
            </button>
          ) : (
            <span className="kicker flex shrink-0 items-center gap-1">
              <Lock className="h-3 w-3" /> {notYet ? "Aún cerrada" : "Sellada"}
            </span>
          )}
        </div>
      </div>

      <div className="grid gap-8 px-4 py-6 sm:px-6 lg:grid-cols-2 lg:px-8">
        {/* Mi selección */}
        <section>
          <div className="mb-3 flex items-end justify-between">
            <h2 className="text-2xl font-black">Mi selección</h2>
            <span className={cn("num font-serif text-2xl font-black", full && "text-blood")}>
              {bets.length}/{maxBets}
            </span>
          </div>
          {/* Barra de capacidad */}
          <div className="mb-4 flex gap-1" aria-hidden>
            {Array.from({ length: maxBets }).map((_, i) => (
              <span
                key={i}
                className={cn("h-1.5 flex-1", i < bets.length ? "bg-ink" : "bg-border")}
              />
            ))}
          </div>

          {bets.length === 0 ? (
            <p className="border-y-2 border-ink py-10 text-center font-serif italic text-muted-foreground">
              {open
                ? "Busca a tus candidatos y añádelos aquí."
                : notYet
                ? `Las listas de ${groupData.season} se abren el ${formatDate(seasonListsOpenAt(groupData.season))}.`
                : rejectedAtClose(bets, ghosts)
                ? "Tu lista tenía errores al cerrar y no fue admitida."
                : "No enviaste lista."}
            </p>
          ) : open ? (
            <div className="space-y-4">
              {placed.drawers.map((d) => (
                <div key={d.label}>
                  {hasRules && (
                    <p className="kicker mb-1 flex justify-between">
                      <span>{d.label}</span>
                      <span className="num">
                        {d.people.length}/{d.slots}
                      </span>
                    </p>
                  )}
                  <ul className="border-y-2 border-ink bg-card">
                    {d.people.map((bet) => (
                      <EditableRow
                        key={bet.wikidataId}
                        bet={bet}
                        season={season}
                        onRemove={() => removeBet(bet.wikidataId)}
                      />
                    ))}
                    {hasRules &&
                      Array.from({ length: d.slots - d.people.length }).map((_, i) => (
                        <li
                          key={`empty${i}`}
                          className="border-b border-dashed border-border px-3 py-2.5 text-sm italic text-muted-foreground last:border-b-0"
                        >
                          {d.under === null ? "Hueco libre (cualquier edad)" : `Hueco libre (menores de ${d.under})`}
                        </li>
                      ))}
                  </ul>
                </div>
              ))}
              {placed.overflow.length > 0 && (
                <div className="border-2 border-blood p-3">
                  <p className="text-sm font-semibold text-blood">
                    Estos no caben con las reglas del grupo. Quita a alguien para poder guardar:
                  </p>
                  <ul className="mt-2">
                    {placed.overflow.map((bet) => (
                      <EditableRow
                        key={bet.wikidataId}
                        bet={bet}
                        season={season}
                        onRemove={() => removeBet(bet.wikidataId)}
                      />
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <ul className="border-y-2 border-ink bg-card px-3">
              {bets.map((bet, i) => (
                <BetRow key={bet.wikidataId} bet={bet} group={groupData} index={i} open={false} />
              ))}
            </ul>
          )}

          <GhostList
            ghosts={ghosts}
            season={season}
            cannotRestore={open ? whyNot : undefined}
            onRestore={open ? restoreGhost : undefined}
            onDiscard={open ? discardGhost : undefined}
          />

          <RulesSummary group={groupData} className="mt-6" />

          <p className="mt-4 text-sm text-muted-foreground">
            {open ? (
              <>
                Plazo: <strong className="text-foreground">{formatDate(groupData.deadline, true)}</strong>{" "}
                ({daysLeft > 0 ? `${daysLeft} ${daysLeft === 1 ? "día" : "días"}` : `${timeLeft.hours} h`}). Puedes
                cambiarla las veces que quieras hasta entonces. Nadie la verá antes del cierre.
              </>
            ) : (
              notYet
                ? `Podrás hacer tu lista desde el ${formatDate(seasonListsOpenAt(groupData.season))} hasta el ${formatDate(groupData.deadline)}.`
                : "El plazo terminó. Esta es tu lista oficial de la temporada."
            )}
          </p>
        </section>

        {/* Buscador */}
        {open && (
          <section className="lg:sticky lg:top-20 lg:self-start">
            <h2 className="mb-1 text-2xl font-black">Buscar famosos</h2>
            <p className="mb-3 text-sm text-muted-foreground">
              Resultados de Wikidata. Solo personas vivas de entre 16 y 110 años; la edad cuenta a 1 de
              enero de {season}.
            </p>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Ej: Raphael, Clint Eastwood…"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="h-12 rounded-sm border-2 border-ink bg-card pl-10 text-base"
                aria-label="Buscar famoso"
              />
              {searching && (
                <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />
              )}
            </div>

            <div className="mt-3 max-h-[60vh] overflow-y-auto">
              {suggestions.length > 0 ? (
                <ul className="border-t border-ink">
                  {suggestions
                    .filter((person) => ageAllowed(ageOn(person.birthDate, season)))
                    .map((person) => {
                    const inList = bets.some((b) => b.wikidataId === person.wikidataId);
                    const reason = person.isAlive ? whyNot(person) : "Ya ha fallecido.";
                    const canAdd = !reason;
                    const ageThen = ageOn(person.birthDate, season);
                    return (
                      <li key={person.id} className="border-b border-border">
                        <button
                          type="button"
                          disabled={!canAdd}
                          onClick={() => addBet(person)}
                          className={cn(
                            "flex w-full items-center gap-3 px-2 py-2.5 text-left",
                            canAdd ? "hover:bg-accent" : "cursor-not-allowed opacity-50"
                          )}
                        >
                          <div className="min-w-0 flex-1">
                            <p className={cn("truncate font-medium", !person.isAlive && "line-through")}>
                              {person.name}
                            </p>
                            <p className="truncate text-xs text-muted-foreground first-letter:uppercase">
                              {person.snippet}
                              {person.isAlive
                                ? ageThen !== null
                                  ? ` · ${ageThen} años a 1 ene`
                                  : " · edad desconocida"
                                : " · fallecido/a"}
                            </p>
                            {reason && !inList && person.isAlive && !full && (
                              <p className="mt-0.5 text-xs text-blood">{reason}</p>
                            )}
                            {popularity?.counts[person.wikidataId] ? (
                              <p className="kicker mt-0.5 !text-blood">
                                Elegido en {popularity.counts[person.wikidataId]}{" "}
                                {popularity.counts[person.wikidataId] === 1 ? "lista" : "listas"} en{" "}
                                {popularity.season}
                              </p>
                            ) : null}
                          </div>
                          {inList ? (
                            <Check className="h-4 w-4 shrink-0" />
                          ) : (
                            <Plus className="h-4 w-4 shrink-0 text-muted-foreground" />
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                debouncedSearch.length >= 2 &&
                !searching && (
                  <p className="py-8 text-center text-sm text-muted-foreground">
                    Nadie con ese nombre en Wikidata.
                  </p>
                )
              )}
            </div>
            {full && (
              <p className="mt-3 text-sm text-blood">
                Lista completa. Quita a alguien para añadir a otra persona.
              </p>
            )}
          </section>
        )}
      </div>
    </div>
  );
}

function EditableRow({
  bet,
  season,
  onRemove,
}: {
  bet: BetDoc;
  season: number;
  onRemove: () => void;
}) {
  const age = bet.birthDate === undefined ? bet.age ?? null : ageOn(bet.birthDate, season);
  return (
    <li className="flex items-center gap-3 border-b border-border px-3 py-2.5 last:border-b-0">
      <div className="min-w-0 flex-1">
        <p className={cn("truncate font-medium", bet.status === "deceased" && "text-blood line-through")}>
          {bet.name}
        </p>
        <p className="truncate text-xs text-muted-foreground first-letter:uppercase">
          {bet.snippet}
          {age !== null ? ` · ${age} años` : bet.birthDate === null ? " · edad desconocida" : ""}
          {bet.status === "deceased" && " · ya ha fallecido, cámbialo"}
        </p>
      </div>
      <button
        onClick={onRemove}
        aria-label={`Quitar a ${bet.name}`}
        className="grid h-8 w-8 shrink-0 place-items-center rounded-sm text-muted-foreground hover:bg-accent hover:text-blood"
      >
        <X className="h-4 w-4" />
      </button>
    </li>
  );
}

"use client";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useDebounce } from "@/hooks/useDebounce";
import { getTimeLeft } from "@/lib/dates";
import { getGroupById, saveList } from "@/lib/firestore/groups";
import { searchPeople, WikiPerson } from "@/lib/wikidata";
import { BetDoc } from "@/models/Bet";
import { GroupDoc } from "@/models/Group";
import { useAuth } from "@/providers/auth-provider";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle,
  Clock,
  Info,
  Loader2,
  Lock,
  Plus,
  Save,
  Search,
  Timer,
  Trash2,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useEffect, useState } from "react";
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
  const [hasChanges, setHasChanges] = useState(false);
  const [saving, setSaving] = useState(false);
  // Solo sirve para re-renderizar el contador cada minuto
  const [, setNow] = useState(() => Date.now());

  const [searchTerm, setSearchTerm] = useState("");
  const debouncedSearch = useDebounce(searchTerm.trim(), 400);
  const [suggestions, setSuggestions] = useState<WikiPerson[]>([]);
  const [searching, setSearching] = useState(false);

  // Carga del grupo y de mi lista
  useEffect(() => {
    if (!currentUser) return;
    let cancelled = false;
    getGroupById(groupId, currentUser.uid)
      .then((data) => {
        if (cancelled) return;
        setGroupData(data);
        const mine = data?.members?.[currentUser.uid];
        if (mine) setBets(mine.list.bets);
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

  const addBet = (person: WikiPerson) => {
    if (bets.length >= maxBets) return;
    if (bets.some((b) => b.wikidataId === person.wikidataId)) return;
    setBets((prev) => [
      ...prev,
      {
        type: "person",
        name: person.name,
        wikidataId: person.wikidataId,
        snippet: person.snippet,
        age: person.age,
        status: "alive",
        diedAt: null,
      },
    ]);
    setHasChanges(true);
  };

  const removeBet = (index: number) => {
    setBets((prev) => prev.filter((_, i) => i !== index));
    setHasChanges(true);
  };

  const handleSave = async () => {
    if (!currentUser) return;
    setSaving(true);
    try {
      await saveList(groupId, currentUser.uid, bets);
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
      <div className="flex flex-1 w-full items-center justify-center">
        <Loader2 className="animate-spin" />
      </div>
    );
  }

  if (groupData === null) {
    return (
      <div className="min-h-screen flex flex-1 items-center justify-center">
        <div className="text-center">
          <h1 className="text-2xl font-bold mb-4">Grupo no encontrado</h1>
          <Button asChild>
            <Link href="/dashboard">Volver al Dashboard</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (!currentUser || !groupData.members?.[currentUser.uid]) {
    return (
      <div className="min-h-screen flex flex-1 items-center justify-center">
        <div className="text-center">
          <h1 className="text-2xl font-bold mb-4">Acceso Denegado</h1>
          <p className="text-muted-foreground mb-4">
            No tienes permiso para editar esta lista.
          </p>
          <Button asChild>
            <Link href="/dashboard">Volver al Dashboard</Link>
          </Button>
        </div>
      </div>
    );
  }

  const timeLeft = getTimeLeft(groupData.deadline);
  const isExpired = timeLeft.expired;
  const isGroupActive = groupData.status === "activo";
  const isReadOnly = groupData.status !== "draft";
  const isProrroga = isExpired && !isReadOnly;
  const totalDaysLeft = timeLeft.months * 30 + timeLeft.days;

  return (
    <div className="flex flex-col flex-1 min-h-dvh bg-background">
      {/* Header */}
      <div className="sticky top-0 z-10 bg-card border-b border-border container mx-auto md:px-4 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="sm" asChild>
            <Link href={`/dashboard/${groupId}`}>
              <ArrowLeft className="w-4 h-4 mr-2" />
              Volver
            </Link>
          </Button>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold truncate">
              {groupData.name}
            </h1>
            <p className="text-sm text-muted-foreground">
              {isReadOnly ? "Consultando mi lista" : "Editando mi lista"}
            </p>
          </div>
        </div>

        <div className="flex flex-col px-4 md:px-0 sm:flex-row sm:items-center gap-3 sm:gap-4">
          {!isReadOnly && (
            <Button
              onClick={handleSave}
              disabled={!hasChanges || saving}
              className="flex items-center gap-2 w-full sm:w-auto"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              {saving ? "Guardando..." : "Guardar Lista"}
            </Button>
          )}
          {isReadOnly && (
            <Badge
              variant="outline"
              className="text-green-600 border-green-200 bg-green-50 dark:bg-green-950/20 gap-1 py-1"
            >
              <Lock className="w-3 h-3" /> Lista Validada
            </Badge>
          )}
        </div>
      </div>

      <div className="md:container mx-auto w-full h-auto px-4 py-6">
        <div
          className={`grid grid-cols-1 ${
            isReadOnly ? "max-w-2xl mx-auto" : "lg:grid-cols-2"
          } h-full gap-6`}
        >
          {/* Current List */}
          <div className="space-y-4">
            <Card className={isReadOnly ? "border-green-100 shadow-sm" : ""}>
              <CardHeader>
                <CardTitle className="flex items-center justify-between">
                  <span className="text-lg">Mi Selección</span>
                  <Badge
                    variant={bets.length === maxBets ? "default" : "secondary"}
                  >
                    {bets.length} / {maxBets}
                  </Badge>
                </CardTitle>
                <CardDescription>
                  {isReadOnly
                    ? "El período de edición ha finalizado. Esta es tu lista oficial para el año."
                    : `Añade hasta ${maxBets} famosos.`}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {bets.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground italic">
                    <Users className="w-12 h-12 mx-auto mb-4 opacity-20" />
                    <p>No seleccionaste a nadie.</p>
                  </div>
                ) : (
                  <div className="max-h-[50vh] flex overflow-y-auto">
                    <ul className="space-y-3 w-full">
                      {bets.map((bet, index) => (
                        <li
                          key={bet.wikidataId}
                          className="flex w-full items-center justify-between p-4 rounded-xl border bg-card transition-all"
                        >
                          <div className="flex items-center gap-4 min-w-0">
                            <span className="text-sm font-black text-muted-foreground/50 w-4">
                              {index + 1}
                            </span>
                            <div className="min-w-0">
                              <p
                                className={`font-bold truncate ${
                                  bet.status === "deceased"
                                    ? "line-through text-red-600"
                                    : ""
                                }`}
                              >
                                {bet.name}
                              </p>
                              <p className="text-xs text-muted-foreground truncate capitalize">
                                {bet.snippet} •{" "}
                                {bet.age != null
                                  ? `${bet.age} años`
                                  : "Edad desconocida"}
                                {bet.status === "deceased" && " • Fallecido/a"}
                              </p>
                            </div>
                          </div>
                          {!isReadOnly && (
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => removeBet(index)}
                              aria-label={`Quitar a ${bet.name}`}
                              className="text-red-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/20"
                            >
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Avisos de plazo */}
            {isGroupActive ? (
              <Alert className="border-green-200 bg-green-50 dark:bg-green-950/20">
                <CheckCircle className="h-4 w-4 text-green-600" />
                <AlertDescription className="text-green-800 dark:text-green-300 font-medium">
                  <strong>Juego en curso:</strong> Las listas están selladas y
                  los puntos se están contabilizando. ¡Buena suerte!
                </AlertDescription>
              </Alert>
            ) : groupData.status === "finalizado" ? (
              <Alert>
                <Lock className="h-4 w-4" />
                <AlertDescription>
                  Esta temporada ha terminado.
                </AlertDescription>
              </Alert>
            ) : isProrroga ? (
              <Alert className="border-amber-200 bg-amber-50 dark:bg-amber-950/20">
                <Timer className="h-4 w-4 text-amber-600 animate-pulse" />
                <AlertDescription className="text-amber-800 dark:text-amber-300">
                  <strong>Período de Prórroga:</strong> El tiempo oficial ha
                  terminado, pero el administrador aún no ha cerrado el grupo.
                  ¡Aprovecha para guardar tus cambios ahora!
                </AlertDescription>
              </Alert>
            ) : (
              totalDaysLeft < 7 && (
                <Alert className="border-yellow-200 bg-yellow-50 dark:bg-yellow-950/20">
                  <Clock className="h-4 w-4 text-yellow-600" />
                  <AlertDescription>
                    {totalDaysLeft === 0
                      ? `Quedan ${timeLeft.hours} horas.`
                      : `Quedan ${totalDaysLeft} ${
                          totalDaysLeft === 1 ? "día" : "días"
                        }.`}{" "}
                    Asegúrate de completar tu lista antes del cierre.
                  </AlertDescription>
                </Alert>
              )
            )}

            {!isReadOnly && bets.some((b) => b.status === "deceased") && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>
                  Alguien de tu lista ha fallecido antes de empezar el juego y
                  no puntuará. Cámbialo antes del cierre.
                </AlertDescription>
              </Alert>
            )}
          </div>

          {/* Buscador */}
          {!isReadOnly && (
            <div className="h-full">
              <Card className="h-full flex flex-col">
                <CardHeader>
                  <CardTitle className="text-lg">Buscador de Famosos</CardTitle>
                  <CardDescription>
                    Solo se permiten personas vivas.
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex-1 flex flex-col gap-4 overflow-hidden">
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground w-4 h-4" />
                    <Input
                      placeholder="Ej: Julio Iglesias, Clint Eastwood..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="pl-10 h-11"
                      aria-label="Buscar famoso"
                    />
                    {searching && (
                      <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 animate-spin text-muted-foreground" />
                    )}
                  </div>

                  <div className="flex-1 overflow-y-auto pr-2 custom-scrollbar">
                    {suggestions.length > 0 ? (
                      <ul className="space-y-2">
                        {suggestions.map((person) => {
                          const isInList = bets.some(
                            (b) => b.wikidataId === person.wikidataId
                          );
                          const canAdd =
                            person.isAlive && bets.length < maxBets && !isInList;

                          return (
                            <li key={person.id}>
                              <button
                                type="button"
                                disabled={!canAdd}
                                onClick={() => addBet(person)}
                                className={`w-full text-left flex items-center justify-between p-3 rounded-lg border transition-all ${
                                  isInList
                                    ? "bg-green-50 dark:bg-green-950/20 border-green-200 opacity-60"
                                    : canAdd
                                    ? "hover:border-primary hover:bg-muted/50 cursor-pointer"
                                    : "opacity-40 grayscale cursor-not-allowed"
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <p className="font-semibold text-sm truncate">
                                    {person.name}
                                  </p>
                                  <p className="text-[11px] text-muted-foreground truncate uppercase tracking-wider font-medium">
                                    {person.snippet} •{" "}
                                    {person.age ?? "??"} años
                                    {!person.isAlive && " • Fallecido/a"}
                                  </p>
                                </div>
                                {isInList ? (
                                  <CheckCircle className="w-5 h-5 text-green-500" />
                                ) : (
                                  <Plus className="w-5 h-5 text-muted-foreground" />
                                )}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      debouncedSearch.length >= 2 &&
                      !searching && (
                        <div className="text-center py-10 text-muted-foreground">
                          <Info className="w-8 h-8 mx-auto mb-2 opacity-20" />
                          <p className="text-sm">
                            No se encontraron resultados para &quot;
                            {debouncedSearch}&quot;
                          </p>
                        </div>
                      )
                    )}
                  </div>
                </CardContent>
              </Card>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

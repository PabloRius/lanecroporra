"use client";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { AgeRulesEditor } from "@/components/group/age-rules-editor";
import { normalizeRuleSet, RuleSet, sameRuleSet, validateRuleSet } from "@/lib/age-rules";
import { deadlineFromInput, formatDate, toDateInputValue } from "@/lib/dates";
import { canCloseEarly, listsOpen, seasonDeadlineCap, seasonEarliestClose } from "@/lib/season";
import {
  closeGroupLists,
  deleteGroup,
  finalizeGroup,
  kickMember,
  promoteToAdmin,
  recomputeGroupPoints,
  saveGroupSettings,
  setBetStatusAcrossGroup,
  startNewSeason,
  updateGroup,
} from "@/lib/firestore/groups";
import { GroupDoc } from "@/models/Group";
import { useAuth } from "@/providers/auth-provider";
import { useSidebar } from "@/providers/sidebar-provider";
import {
  Ban,
  Crown,
  Flag,
  Link,
  ListChecks,
  Lock,
  RefreshCw,
  Settings,
  ShieldCheck,
  Trash2,
  User,
  UserMinus,
  Users,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { InvitePanel } from "./group/invite-panel";
import { ResolveUserId } from "./resolve-user-id";

type Tab = "invite" | "settings" | "members" | "game" | "lists" | "danger";

function errorMessage(err: unknown, fallback: string) {
  return err instanceof Error && err.message ? err.message : fallback;
}

export default function GroupManagementModal({
  isOpen,
  onClose,
  group,
  reloadGroupData,
}: {
  isOpen: boolean;
  onClose: () => void;
  group: GroupDoc;
  reloadGroupData: () => void;
}) {
  const { currentUser } = useAuth();
  const { reloadGroups } = useSidebar();
  const router = useRouter();

  const [activeTab, setActiveTab] = useState<Tab>("invite");

  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [memberToKick, setMemberToKick] = useState<string | null>(null);
  const [gameAction, setGameAction] = useState<
    "close" | "finalize" | "season" | null
  >(null);

  const [groupName, setGroupName] = useState(group.name);
  const [groupDescription, setGroupDescription] = useState(group.description);
  // Reglas: hasta 14 días antes del cierre se aplican ya (o si nadie tiene
  // lista todavía); después, a la temporada siguiente. Lo decide el servidor.
  const anyList = Object.values(group.members ?? {}).some((m) => m.betCount > 0);
  const lockAt = new Date(group.deadline.getTime() - 14 * 86400000);
  const rulesNow = listsOpen(group) && (Date.now() < lockAt.getTime() || !anyList);
  const rulesSeason = rulesNow ? group.season : group.season + 1;
  const savedRules = normalizeRuleSet(!rulesNow && group.nextSettings ? group.nextSettings : group.settings);
  const [ruleSet, setRuleSet] = useState<RuleSet>(savedRules);
  const [rulesConfirm, setRulesConfirm] = useState<{ lists: number; removed: number } | null>(null);
  const [deadline, setDeadline] = useState(toDateInputValue(group.deadline));
  const [busy, setBusy] = useState(false);

  const isCreator = currentUser?.uid === group.creatorId;
  const open = listsOpen(group);
  const cap = seasonDeadlineCap(group.season);
  const minClose = seasonEarliestClose(group.season);
  const closable = canCloseEarly(group);

  // Resumen de apuestas por famoso (por wikidataId, no por nombre)
  const betSummary = useMemo(() => {
    const summary = new Map<
      string,
      { name: string; total: number; deceased: number }
    >();
    for (const member of Object.values(group.members ?? {})) {
      for (const bet of member.list.bets) {
        const row = summary.get(bet.wikidataId) ?? {
          name: bet.name,
          total: 0,
          deceased: 0,
        };
        row.total += 1;
        if (bet.status === "deceased") row.deceased += 1;
        summary.set(bet.wikidataId, row);
      }
    }
    return Array.from(summary.entries())
      .map(([wikidataId, row]) => ({ wikidataId, ...row }))
      .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  }, [group.members]);

  if (!currentUser) return null;

  const run = async (
    action: () => Promise<unknown>,
    success: string,
    failure: string
  ) => {
    setBusy(true);
    try {
      await action();
      toast.success(success);
      reloadGroupData();
      return true;
    } catch (err) {
      console.error(err);
      toast.error(errorMessage(err, failure));
      return false;
    } finally {
      setBusy(false);
    }
  };

  // === Actions ===
  const handleConfirmKickMember = async (memberId: string) => {
    setMemberToKick(null);
    await run(
      () => kickMember(group.id, memberId),
      "Miembro expulsado",
      "No se pudo expulsar al miembro"
    );
  };

  const handleConfirmDeleteGroup = async () => {
    setDeleteDialogOpen(false);
    setBusy(true);
    try {
      await deleteGroup(group.id, currentUser.uid);
      toast.success("Grupo eliminado");
      onClose();
      await reloadGroups();
      router.push("/dashboard");
    } catch (err) {
      console.error(err);
      toast.error(errorMessage(err, "No se pudo eliminar el grupo"));
    } finally {
      setBusy(false);
    }
  };

  const applyRules = async () => {
    setRulesConfirm(null);
    const ok = await run(
      async () => {
        const r = await saveGroupSettings(group.id, ruleSet);
        if (r.removed) toast(`${r.removed} ${r.removed === 1 ? "famoso pasa" : "famosos pasan"} a fantasma en ${r.affectedLists} ${r.affectedLists === 1 ? "lista" : "listas"}.`);
        return r;
      },
      rulesNow ? "Reglas guardadas" : `Reglas guardadas para la temporada ${rulesSeason}`,
      "No se pudieron guardar las reglas"
    );
    if (ok) await reloadGroups();
  };

  const handleSaveRules = async () => {
    const errs = validateRuleSet(ruleSet);
    if (errs.length) return toast.error(errs[0].message);
    if (!rulesNow) return applyRules();
    setBusy(true);
    try {
      // Primero se simula: si alguien va a perder famosos, se pide confirmación
      const preview = await saveGroupSettings(group.id, ruleSet, true);
      setBusy(false);
      if (preview.target === "current" && preview.affectedLists > 0) {
        setRulesConfirm({ lists: preview.affectedLists, removed: preview.removed });
      } else {
        await applyRules();
      }
    } catch (err) {
      setBusy(false);
      toast.error(errorMessage(err, "No se pudieron guardar las reglas"));
    }
  };

  const handleSaveChanges = async () => {
    if (!groupName.trim()) return toast.error("El nombre es obligatorio");
    if (!deadline) return toast.error("Elige una fecha límite");
    if (open && deadlineFromInput(deadline, cap) > cap) {
      return toast.error(`La fecha límite no puede pasar del 1 de febrero de ${group.season}`);
    }
    if (open && deadlineFromInput(deadline, cap) < minClose) {
      return toast.error(`La fecha límite no puede ser antes del 1 de enero de ${group.season}`);
    }

    const ok = await run(
      () =>
        updateGroup(group.id, {
          name: groupName,
          description: groupDescription,
          deadline: deadlineFromInput(deadline, cap),
        }),
      "Cambios guardados",
      "No se pudieron guardar los cambios"
    );
    if (ok) await reloadGroups();
  };

  const handleGameAction = async () => {
    const action = gameAction;
    setGameAction(null);
    if (action === "close") {
      await run(
        () => closeGroupLists(group.id),
        "Listas cerradas. ¡Que empiece el juego!",
        "No se pudieron cerrar las listas"
      );
    } else if (action === "finalize") {
      await run(
        () => finalizeGroup(group.id),
        "Temporada finalizada",
        "No se pudo finalizar el grupo"
      );
    } else if (action === "season") {
      await run(
        () => startNewSeason(group.id),
        "¡Nueva temporada en marcha!",
        "No se pudo empezar la temporada"
      );
    }
    await reloadGroups();
  };

  const tabs: Array<{ id: Tab; label: string; icon: typeof Link }> = [
    { id: "invite", label: "Invitaciones", icon: Link },
    { id: "settings", label: "Configuración", icon: Settings },
    { id: "members", label: "Miembros", icon: Users },
    { id: "game", label: "Juego", icon: Flag },
    { id: "lists", label: "Listas", icon: ListChecks },
    ...(isCreator
      ? [{ id: "danger" as Tab, label: "Zona Peligrosa", icon: Trash2 }]
      : []),
  ];

  const membersWithoutList = Object.values(group.members ?? {}).filter(
    (m) => m.betCount === 0
  ).length;

  return (
    <>
      <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="w-[95vw] sm:w-[80vw] lg:w-[60vw] sm:max-w-none h-[80vh] lg:h-[60vh] p-0 overflow-hidden">
          <div className="flex flex-col lg:flex-row h-full min-h-0">
            {/* Sidebar */}
            <div className="lg:w-64 border-b lg:border-b-0 lg:border-r border-border bg-muted/20 shrink-0">
              <DialogHeader className="p-4 lg:p-6 border-b border-border lg:border-b-0">
                <DialogTitle className="text-lg lg:text-xl">
                  Gestión de Grupo
                </DialogTitle>
                <DialogDescription className="text-sm">
                  {group.name}
                </DialogDescription>
              </DialogHeader>

              <nav className="p-2 lg:p-4">
                <div className="flex lg:flex-col gap-1 overflow-x-auto lg:overflow-x-visible">
                  {tabs.map((tab) => {
                    const Icon = tab.icon;
                    return (
                      <Button
                        key={tab.id}
                        variant={activeTab === tab.id ? "default" : "ghost"}
                        className={`lg:justify-start whitespace-nowrap lg:w-full ${
                          activeTab === tab.id ? "" : "bg-transparent"
                        }`}
                        onClick={() => setActiveTab(tab.id)}
                        aria-label={tab.label}
                      >
                        <Icon className="w-4 h-4 lg:mr-2 flex-shrink-0" />
                        <span className="hidden sm:inline">{tab.label}</span>
                      </Button>
                    );
                  })}
                </div>
              </nav>
            </div>

            {/* Content */}
            <div className="flex flex-1 w-full min-h-0 overflow-y-auto p-4 lg:p-6">
              {activeTab === "invite" && (
                <div className="w-full space-y-4">
                  <h3 className="text-lg font-semibold">Enlace de invitación</h3>
                  {open ? (
                    <InvitePanel
                      groupId={group.id}
                      groupName={group.name}
                      code={group.inviteLink}
                      uid={currentUser.uid}
                      isAdmin
                      onChanged={reloadGroupData}
                    />
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      Las listas de esta temporada están cerradas: el enlace no
                      deja entrar a nadie hasta la temporada siguiente.
                    </p>
                  )}
                </div>
              )}

              {activeTab === "settings" && (
                <div className="space-y-6 h-max w-full">
                  <h3 className="text-lg font-semibold">
                    Configuración del Grupo
                  </h3>
                  <div className="space-y-4">
                    <div>
                      <Label htmlFor="group-name">Nombre del Grupo</Label>
                      <Input
                        id="group-name"
                        value={groupName}
                        maxLength={80}
                        onChange={(e) => setGroupName(e.target.value)}
                        className="mt-2"
                      />
                    </div>
                    <div>
                      <Label htmlFor="group-description">Descripción</Label>
                      <Textarea
                        id="group-description"
                        value={groupDescription}
                        maxLength={500}
                        onChange={(e) => setGroupDescription(e.target.value)}
                        className="mt-2 resize-none max-h-[20vh] overflow-auto"
                        rows={3}
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="flex flex-col justify-between">
                        <Label htmlFor="deadline">
                          Fecha límite (máx. 1 feb {group.season})
                        </Label>
                        <Input
                          id="deadline"
                          type="date"
                          value={deadline}
                          max={toDateInputValue(cap)}
                          min={toDateInputValue(
                            new Date(Math.max(minClose.getTime(), Date.now()))
                          )}
                          disabled={!open}
                          onChange={(e) => setDeadline(e.target.value)}
                          className="mt-2"
                        />
                      </div>
                    </div>
                    <Button
                      onClick={handleSaveChanges}
                      disabled={busy}
                      className="w-full sm:w-auto"
                    >
                      {busy ? "Guardando..." : "Guardar Cambios"}
                    </Button>
                  </div>

                  <div className="space-y-4 border-t border-border pt-6">
                    <h3 className="text-lg font-semibold">Lista y reglas de edad</h3>
                    <p className="text-sm text-muted-foreground">
                      {rulesNow ? (
                        <>
                          Los cambios se aplican ya a la temporada {group.season}. Si una lista deja de
                          cumplirlas, pierde a los últimos que sobren (pasan a fantasmas y su dueño recibe un
                          aviso). Se pueden cambiar hasta el {formatDate(lockAt)}.
                        </>
                      ) : (
                        <>
                          Las reglas de {group.season} ya no se pueden tocar
                          {open ? " (faltan menos de dos semanas para el cierre)" : ""}. Lo que guardes aquí
                          se aplicará en la temporada {rulesSeason}.
                        </>
                      )}
                    </p>
                    <AgeRulesEditor value={ruleSet} onChange={setRuleSet} season={rulesSeason} />
                    <Button
                      onClick={handleSaveRules}
                      disabled={busy || sameRuleSet(ruleSet, savedRules) || validateRuleSet(ruleSet).length > 0}
                      className="w-full sm:w-auto"
                    >
                      {busy ? "Guardando..." : rulesNow ? "Guardar reglas" : `Guardar para ${rulesSeason}`}
                    </Button>
                  </div>
                </div>
              )}

              {activeTab === "members" && (
                <div className="space-y-6 h-max w-full">
                  <h3 className="text-lg font-semibold">Miembros del Grupo</h3>
                  <div className="space-y-3">
                    {Object.entries(group.members ?? {}).map(
                      ([memberId, member]) => {
                        const isAdmin = member.role === "admin";
                        const isMemberCreator = memberId === group.creatorId;

                        return (
                          <div
                            key={memberId}
                            className="flex items-center w-full justify-between gap-2 p-3 border border-border rounded-lg"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                                {isMemberCreator ? (
                                  <Crown className="w-4 h-4 text-yellow-500" />
                                ) : isAdmin ? (
                                  <ShieldCheck className="w-4 h-4 text-blue-500" />
                                ) : (
                                  <User className="w-4 h-4 text-gray-500" />
                                )}
                              </div>
                              <ResolveUserId userId={memberId} />
                            </div>

                            <div className="flex gap-2 shrink-0">
                              {!isAdmin && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={busy}
                                  onClick={() =>
                                    run(
                                      () => promoteToAdmin(group.id, memberId),
                                      "Miembro promovido a admin",
                                      "No se pudo promover al miembro"
                                    )
                                  }
                                  aria-label="Promover a admin"
                                >
                                  <span className="hidden sm:block">
                                    Promover a Admin
                                  </span>
                                  <span className="sm:hidden">
                                    <Crown className="w-4 h-4" />
                                  </span>
                                </Button>
                              )}

                              {!isAdmin && !isMemberCreator && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  disabled={busy}
                                  onClick={() => setMemberToKick(memberId)}
                                  aria-label="Expulsar"
                                  className="text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/20"
                                >
                                  <UserMinus className="w-4 h-4" />
                                </Button>
                              )}
                            </div>
                          </div>
                        );
                      }
                    )}
                  </div>
                </div>
              )}

              {activeTab === "game" && (
                <div className="space-y-6 h-max w-full">
                  <h3 className="text-lg font-semibold">Estado del juego</h3>

                  {open && (
                    <Card>
                      <CardHeader>
                        <CardTitle className="flex items-center gap-2 text-base">
                          <Lock className="w-4 h-4" /> Cerrar listas
                        </CardTitle>
                        <CardDescription>
                          A partir del cierre nadie puede cambiar su lista ni
                          unirse, las listas se hacen públicas dentro del grupo
                          y empiezan a contar los puntos.
                          {membersWithoutList > 0 &&
                            ` Ojo: ${membersWithoutList} ${
                              membersWithoutList === 1
                                ? "miembro no ha enviado"
                                : "miembros no han enviado"
                            } lista.`}
                        </CardDescription>
                      </CardHeader>
                      <CardContent>
                        {closable ? (
                          <Button
                            disabled={busy}
                            onClick={() => setGameAction("close")}
                          >
                            Cerrar listas y empezar
                          </Button>
                        ) : (
                          <p className="text-sm text-muted-foreground">
                            Se pueden cerrar a mano a partir del 1 de enero de{" "}
                            {group.season}. Si no, se cerrarán solas el{" "}
                            {formatDate(group.deadline)}.
                          </p>
                        )}
                      </CardContent>
                    </Card>
                  )}

                  {!open && group.status !== "finalizado" && (
                    <>
                      <Card>
                        <CardHeader>
                          <CardTitle className="flex items-center gap-2 text-base">
                            <Flag className="w-4 h-4" /> Finalizar temporada
                          </CardTitle>
                          <CardDescription>
                            Congela la clasificación y declara ganador a quien
                            tenga más puntos. Hazlo cuando termine el año.
                          </CardDescription>
                        </CardHeader>
                        <CardContent>
                          <Button
                            disabled={busy}
                            onClick={() => setGameAction("finalize")}
                          >
                            Finalizar temporada
                          </Button>
                        </CardContent>
                      </Card>
                      <Button
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          run(
                            () => recomputeGroupPoints(group.id),
                            "Puntuaciones recalculadas",
                            "No se pudieron recalcular los puntos"
                          )
                        }
                      >
                        <RefreshCw className="w-4 h-4 mr-2" /> Recalcular
                        puntuaciones
                      </Button>
                    </>
                  )}

                  {group.status === "finalizado" && (
                    <Card>
                      <CardHeader>
                        <CardTitle className="flex items-center gap-2 text-base">
                          <RefreshCw className="w-4 h-4" /> Temporada{" "}
                          {group.season + 1}
                        </CardTitle>
                        <CardDescription>
                          Reutiliza el grupo: mismos miembros, listas en blanco
                          y plazo hasta el 1 de febrero. La temporada{" "}
                          {group.season} queda guardada en el historial.
                        </CardDescription>
                      </CardHeader>
                      <CardContent>
                        <Button
                          disabled={busy}
                          onClick={() => setGameAction("season")}
                        >
                          Empezar temporada {group.season + 1}
                        </Button>
                      </CardContent>
                    </Card>
                  )}
                </div>
              )}

              {activeTab === "lists" && (
                <div className="flex flex-col h-max w-full">
                  <div className="mb-2">
                    <h3 className="text-lg font-semibold">
                      Gestión de Listas (Admin)
                    </h3>
                    <p className="text-sm text-muted-foreground">
                      Las muertes se detectan automáticamente desde Wikidata;
                      usa esto solo para corregir errores.
                    </p>
                  </div>

                  {open ? (
                    <p className="text-sm text-muted-foreground">
                      Las listas son secretas hasta que se cierren, así que
                      todavía no puedes verlas.
                    </p>
                  ) : betSummary.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      No hay apuestas en las listas aún.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {betSummary.map(
                        ({ wikidataId, name, total, deceased }) => {
                          const allDeceased = deceased === total;
                          return (
                            <div
                              key={wikidataId}
                              className="flex flex-col sm:flex-row w-full sm:items-center justify-between gap-2 p-3 border rounded-lg"
                            >
                              <div className="min-w-0">
                                <p
                                  className={`font-medium truncate ${
                                    allDeceased
                                      ? "line-through text-red-600"
                                      : ""
                                  }`}
                                >
                                  {name}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  En {total} {total === 1 ? "lista" : "listas"}{" "}
                                  ·{" "}
                                  <a
                                    href={`https://www.wikidata.org/wiki/${wikidataId}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="underline"
                                  >
                                    {wikidataId}
                                  </a>
                                </p>
                              </div>

                              <div className="flex items-center gap-2">
                                <Button
                                  size="sm"
                                  variant="destructive"
                                  disabled={allDeceased || busy}
                                  onClick={() =>
                                    run(
                                      () =>
                                        setBetStatusAcrossGroup(
                                          group.id,
                                          wikidataId,
                                          "deceased",
                                          new Date().toISOString()
                                        ),
                                      `${name} marcado como fallecido`,
                                      "No se pudo actualizar"
                                    )
                                  }
                                >
                                  <Ban className="w-4 h-4 mr-1" />
                                  Fallecido
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={deceased === 0 || busy}
                                  onClick={() =>
                                    run(
                                      () =>
                                        setBetStatusAcrossGroup(
                                          group.id,
                                          wikidataId,
                                          "alive"
                                        ),
                                      `${name} marcado como vivo`,
                                      "No se pudo actualizar"
                                    )
                                  }
                                >
                                  Vivo
                                </Button>
                              </div>
                            </div>
                          );
                        }
                      )}
                    </div>
                  )}
                </div>
              )}

              {activeTab === "danger" && isCreator && (
                <div className="space-y-6 h-max w-full">
                  <h3 className="text-lg font-semibold text-red-600 dark:text-red-400">
                    Zona Peligrosa
                  </h3>
                  <Card className="border-red-200 dark:border-red-800">
                    <CardHeader>
                      <CardTitle className="text-red-600 dark:text-red-400 flex items-center gap-2">
                        <Trash2 className="w-5 h-5" />
                        Eliminar Grupo
                      </CardTitle>
                      <CardDescription>
                        Esta acción no se puede deshacer. Se eliminarán todos
                        los datos del grupo, incluyendo las listas de todos los
                        miembros.
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <Button
                        variant="destructive"
                        disabled={busy}
                        onClick={() => setDeleteDialogOpen(true)}
                        className="w-full sm:w-auto"
                      >
                        <Trash2 className="w-4 h-4 mr-2" />
                        Eliminar Grupo
                      </Button>
                    </CardContent>
                  </Card>
                </div>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Kick Member Dialog */}
      <AlertDialog open={!!rulesConfirm} onOpenChange={(o) => !o && setRulesConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Cambiar las reglas?</AlertDialogTitle>
            <AlertDialogDescription>
              Con las reglas nuevas {rulesConfirm?.lists === 1 ? "una lista deja" : `${rulesConfirm?.lists} listas dejan`} de
              cumplir. {rulesConfirm?.removed === 1 ? "Se quitará 1 famoso (el último" : `Se quitarán ${rulesConfirm?.removed} famosos (los últimos`} que
              se añadieron de los que sobran). Pasarán a fantasmas: sus dueños verán un aviso y podrán
              recuperarlos si dejan hueco.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={applyRules}>Cambiar reglas</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={!!memberToKick}
        onOpenChange={(open) => !open && setMemberToKick(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Expulsar miembro?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción eliminará al miembro del grupo y perderá acceso a toda
              la información. Su lista también será eliminada.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                memberToKick && handleConfirmKickMember(memberToKick)
              }
              className="bg-red-600 hover:bg-red-700"
            >
              Expulsar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Close / finalize dialog */}
      <AlertDialog
        open={!!gameAction}
        onOpenChange={(open) => !open && setGameAction(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {gameAction === "close"
                ? "¿Cerrar las listas?"
                : gameAction === "season"
                ? `¿Empezar la temporada ${group.season + 1}?`
                : "¿Finalizar la temporada?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {gameAction === "close"
                ? "Nadie podrá modificar su lista ni unirse al grupo."
                : gameAction === "season"
                ? "Se borran las listas actuales (quedan en el historial) y todos empiezan de cero."
                : "La clasificación quedará congelada, se declarará el ganador y se guardará en el historial."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleGameAction}>
              Confirmar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete Group Dialog */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              ¿Eliminar grupo permanentemente?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. Se eliminarán todos los datos
              del grupo, incluyendo las listas de todos los miembros y el
              historial completo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDeleteGroup}
              className="bg-red-600 hover:bg-red-700"
            >
              Eliminar Permanentemente
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

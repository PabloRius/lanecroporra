"use client";

import { GhostList, rejectedAtClose, RulesSummary } from "@/components/group/list-extras";
import { BetRow } from "@/components/group/bet-row";
import { DeathsWall } from "@/components/group/deaths-wall";
import { InvitePanel } from "@/components/group/invite-panel";
import { SetupChecklist } from "@/components/group/setup-checklist";
import { NewsDialog } from "@/components/group/news-dialog";
import { GroupEvent } from "@/models/Group";
import { Leaderboard } from "@/components/group/leaderboard";
import { SeasonHistory } from "@/components/group/season-history";
import GroupManagementModal from "@/components/group-management-modal";
import { StatusBadge } from "@/components/status-badge";
import { ModerationBanner } from "@/components/moderation-notices";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { useProfiles } from "@/hooks/useProfiles";
import { formatDate, getTimeLeft, timeAgo, toDate } from "@/lib/dates";
import {
  finalizeGroup,
  getGroupById,
  getGroupEvents,
  toggleCandle,
  leaveGroup,
  startNewSeason,
  subscribeToGroupChanges,
} from "@/lib/firestore/groups";
import { betScores } from "@/lib/scoring";
import { generateInvite } from "@/lib/firestore/invites";
import { gameStart, listsEditable, listsOpen, seasonListsOpenAt, seasonOver } from "@/lib/season";
import { cn } from "@/lib/utils";
import { GroupDoc } from "@/models/Group";
import { useAuth } from "@/providers/auth-provider";
import { useSidebar } from "@/providers/sidebar-provider";
import { FileText, Loader2, LogOut, Menu, Pencil, Settings, UserPlus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

type Tab = "ranking" | "mine" | "deaths" | "history" | "activity";

export default function GroupPage({
  params,
}: {
  params: Promise<{ groupId: string }>;
}) {
  const { groupId } = use(params);
  const router = useRouter();
  const { currentUser, loading } = useAuth();
  const { setOpen, reloadGroups } = useSidebar();

  const [group, setGroup] = useState<GroupDoc | undefined | null>(undefined);
  const [tab, setTab] = useState<Tab | null>(null);
  const [showManage, setShowManage] = useState(false);
  const [showLeave, setShowLeave] = useState(false);
  const [showInvite, setShowInvite] = useState(false);
  const [events, setEvents] = useState<GroupEvent[]>([]);
  const [eventsLoaded, setEventsLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [, setTick] = useState(0);

  const fetchGroupData = useCallback(async () => {
    if (!currentUser) return;
    try {
      const g = await getGroupById(groupId, currentUser.uid);
      setGroup(g);
      if (g?.members) {
        setEvents(await getGroupEvents(groupId).catch(() => []));
        setEventsLoaded(true);
      }
    } catch (err) {
      console.error(err);
      setGroup(null);
    }
  }, [groupId, currentUser]);

  useEffect(() => {
    setGroup(undefined);
    setEventsLoaded(false);
    setEvents([]);
    setTab(null);
    fetchGroupData();
  }, [fetchGroupData]);

  // Tiempo real: si alguien suma puntos o cambia el estado, se recarga solo
  const isMember = !!group?.members;
  useEffect(() => {
    if (!isMember) return;
    return subscribeToGroupChanges(groupId, fetchGroupData);
  }, [groupId, isMember, fetchGroupData]);

  // Cuenta atrás (y cierre automático al vencer el plazo)
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 60_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (group === null || (group && !group.members)) router.push("/dashboard");
  }, [group, router]);

  const names = useProfiles(Object.keys(group?.members ?? {}));

  // Grupos antiguos sin enlace: un admin lo crea en cuanto entra
  const needsInvite =
    !!group?.members &&
    !!currentUser &&
    group.members[currentUser.uid]?.role === "admin" &&
    !group.inviteLink &&
    listsOpen(group);
  useEffect(() => {
    if (!needsInvite || !currentUser) return;
    generateInvite(groupId, currentUser.uid)
      .then(fetchGroupData)
      .catch((err) => console.warn("No se pudo crear el enlace", err));
  }, [needsInvite, groupId, currentUser, fetchGroupData]);

  if (loading || group === undefined) {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="animate-spin" />
      </div>
    );
  }
  if (!currentUser || !group?.members?.[currentUser.uid]) return null;

  const uid = currentUser.uid;
  const me = group.members[uid];
  const isAdmin = me.role === "admin";
  const isCreator = group.creatorId === uid;
  const open = listsOpen(group);
  const editable = listsEditable(group);
  const memberCount = Object.keys(group.members).length;
  // Puesta en marcha guiada para quien administra un grupo recién creado
  const showSetup = isAdmin && open && (memberCount <= 1 || me.betCount === 0);
  const sent = Object.values(group.members).filter((m) => m.betCount > 0).length;
  const timeLeft = getTimeLeft(group.deadline);
  const daysLeft = timeLeft.months * 30 + timeLeft.days;
  const over = group.status !== "finalizado" && !open && seasonOver(group);
  const deathsCount = new Set(
    Object.values(group.members).flatMap((m) =>
      m.list.bets.filter((b) => betScores(b, group)).map((b) => b.wikidataId)
    )
  ).size;
  const activeTab: Tab = tab ?? (open ? "mine" : "ranking");

  const handleCandle = async (eventId: string, on: boolean) => {
    // Optimista: se ve al momento y se deshace si falla
    const flip = (lit: boolean) =>
      setEvents((evs) =>
        evs.map((e) =>
          e.id !== eventId
            ? e
            : { ...e, candles: lit ? [...new Set([...e.candles, uid])] : e.candles.filter((c) => c !== uid) }
        )
      );
    flip(on);
    try {
      await toggleCandle(group.id, eventId, uid, on);
    } catch (err) {
      console.error(err);
      flip(!on);
      toast.error("No se pudo encender la vela");
    }
  };

  const run = async (action: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await action();
      toast.success(ok);
      await fetchGroupData();
      await reloadGroups();
    } catch (err) {
      console.error(err);
      toast.error(err instanceof Error ? err.message : "Algo ha fallado");
    } finally {
      setBusy(false);
    }
  };

  const handleLeave = async () => {
    setBusy(true);
    try {
      await leaveGroup(uid, group.id);
      await reloadGroups();
      router.push("/dashboard");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo abandonar el grupo");
      setBusy(false);
    }
  };

  const tabs: Array<{ id: Tab; label: string }> = [
    { id: "ranking", label: open ? "Inscritos" : "Clasificación" },
    { id: "mine", label: "Mi lista" },
    { id: "deaths", label: `Esquelas${deathsCount ? ` (${deathsCount})` : ""}` },
    { id: "history", label: "Historial" },
    { id: "activity", label: "Actividad" },
  ];

  return (
    <div className="paper min-h-full">
      {/* Cabecera del grupo */}
      <header className="border-b-2 border-ink bg-background/60 px-4 pt-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <button
              onClick={setOpen}
              className="grid h-8 w-8 shrink-0 place-items-center rounded-sm border border-ink lg:hidden"
              aria-label="Abrir lista de grupos"
            >
              <Menu className="h-4 w-4" />
            </button>
            <span className="kicker truncate">Temporada {group.season}</span>
            <StatusBadge group={group} />
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {!open && (
              <Link
                href={`/dashboard/${group.id}/acta`}
                className="flex h-8 items-center gap-1.5 rounded-sm px-2 text-sm hover:bg-accent"
                title="Acta de cierre"
              >
                <FileText className="h-4 w-4" />
                <span className="hidden sm:inline">Acta</span>
              </Link>
            )}
            {open && (
              <button
                onClick={() => setShowInvite(true)}
                className="flex h-8 items-center gap-1.5 rounded-sm bg-primary px-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90"
              >
                <UserPlus className="h-4 w-4" />
                <span className="hidden sm:inline">Invitar</span>
              </button>
            )}
            {!isCreator && (
              <button
                onClick={() => setShowLeave(true)}
                className="flex h-8 items-center gap-1.5 rounded-sm px-2 text-sm text-muted-foreground hover:bg-accent hover:text-blood"
              >
                <LogOut className="h-4 w-4" />
                <span className="hidden sm:inline">Abandonar</span>
              </button>
            )}
            {isAdmin && (
              <button
                onClick={() => setShowManage(true)}
                className="flex h-8 items-center gap-1.5 rounded-sm border border-ink px-2.5 text-sm font-medium hover:bg-accent"
              >
                <Settings className="h-4 w-4" />
                <span className="hidden sm:inline">Gestionar</span>
              </button>
            )}
          </div>
        </div>

        <h1 className="mt-3 break-words text-4xl font-black leading-none tracking-tight sm:text-5xl lg:text-6xl">
          {group.name}
        </h1>
        {isAdmin && group.moderation?.status === "warned" && (
          <ModerationBanner
            moderation={group.moderation}
            currentName={group.name}
            onRename={() => setShowManage(true)}
          />
        )}
        {group.description && (
          <p className="mt-2 max-w-3xl font-serif text-lg italic text-muted-foreground">
            {group.description}
          </p>
        )}

        {/* Franja de datos */}
        <dl className="mt-5 grid grid-cols-2 border-t border-ink sm:grid-cols-4">
          <Stat label="Miembros" value={memberCount} />
          <Stat label="Listas enviadas" value={`${sent}/${memberCount}`} />
          {open ? (
            <Stat
              label={`Cierre · ${formatDate(group.deadline)}`}
              value={daysLeft > 0 ? `${daysLeft}d ${timeLeft.hours}h` : `${timeLeft.hours}h`}
              accent
            />
          ) : (
            <Stat label="En juego desde" value={formatDate(gameStart(group))} small />
          )}
          <Stat label="Fallecidos" value={deathsCount} accent={deathsCount > 0} />
        </dl>

        {/* Pestañas */}
        <nav
          className="-mx-4 mt-1 flex overflow-x-auto px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8"
          role="tablist"
        >
          {tabs.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={activeTab === t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                "-mb-[2px] shrink-0 border-b-[3px] px-3 py-2.5 text-sm font-medium transition-colors",
                activeTab === t.id
                  ? "border-blood text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              )}
            >
              {t.label}
            </button>
          ))}
        </nav>
      </header>

      <div className="space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        {/* Avisos */}
        {showSetup && (
          <SetupChecklist
            groupId={group.id}
            groupName={group.name}
            inviteCode={group.inviteLink}
            uid={uid}
            isAdmin={isAdmin}
            members={memberCount}
            hasList={me.betCount > 0}
            listsEditable={editable}
            opensOn={formatDate(seasonListsOpenAt(group.season))}
            onChanged={fetchGroupData}
          />
        )}
        {open && !editable && !showSetup && (
          <Notice>
            <span>
              <strong>Las listas de {group.season} se abren el{" "}
              {formatDate(seasonListsOpenAt(group.season))}.</strong> Mientras
              tanto ya puedes invitar a la gente.
            </span>
          </Notice>
        )}
        {editable && me.betCount === 0 && !showSetup && (
          <Notice tone="blood">
            <span>
              <strong>Aún no has enviado tu lista.</strong> Tienes hasta el{" "}
              {formatDate(group.deadline, true)}. Después no se admiten listas.
            </span>
            <Link href={`/dashboard/${group.id}/edit-list`} className={noticeBtn}>
              Hacer mi lista
            </Link>
          </Notice>
        )}
        {over && isAdmin && (
          <Notice>
            <span>
              <strong>La temporada {group.season} ha terminado.</strong> Finalízala
              para congelar la clasificación y guardarla en el historial.
            </span>
            <button
              disabled={busy}
              onClick={() => run(() => finalizeGroup(group.id), "Temporada finalizada")}
              className={noticeBtn}
            >
              Finalizar
            </button>
          </Notice>
        )}
        {group.status === "finalizado" && (
          <Notice>
            <span>
              {group.winnerIds?.length ? (
                <>
                  🏆{" "}
                  <strong>
                    {group.winnerIds.map((w) => names[w] ?? "…").join(", ")}
                  </strong>{" "}
                  {group.winnerIds.length > 1 ? "ganaron" : "ganó"} la temporada{" "}
                  {group.season}.
                </>
              ) : (
                <>La temporada {group.season} terminó sin puntos.</>
              )}{" "}
              {isAdmin
                ? "Cuando queráis, arrancad la siguiente con los mismos miembros."
                : "Tu admin puede arrancar la siguiente temporada."}
            </span>
            {isAdmin && (
              <button
                disabled={busy}
                onClick={() => run(() => startNewSeason(group.id), "¡Nueva temporada en marcha!")}
                className={noticeBtn}
              >
                Empezar temporada {group.season + 1}
              </button>
            )}
          </Notice>
        )}

        {activeTab === "ranking" && (
          <Leaderboard
            members={group.members}
            names={names}
            me={uid}
            group={group}
            open={open}
            winnerIds={group.winnerIds}
          />
        )}

        {activeTab === "mine" && (
          <section className="max-w-2xl">
            <div className="mb-3 flex items-end justify-between gap-3">
              <div>
                <h2 className="text-2xl font-black">Mi lista</h2>
                <p className="text-sm text-muted-foreground">
                  {me.list.bets.length} de {group.settings.maxBets} ·{" "}
                  {open
                    ? "secreta hasta el cierre"
                    : `${me.points} ${me.points === 1 ? "punto" : "puntos"}`}
                </p>
              </div>
              {editable && (
                <Link
                  href={`/dashboard/${group.id}/edit-list`}
                  className="inline-flex h-9 items-center gap-2 rounded-sm bg-primary px-3 text-sm font-semibold text-primary-foreground hover:opacity-90"
                >
                  <Pencil className="h-3.5 w-3.5" /> Editar
                </Link>
              )}
            </div>
            <RulesSummary group={group} className="mb-4" />
            {me.list.bets.length ? (
              <ul className="border-y-2 border-ink bg-card px-3">
                {me.list.bets.map((bet, i) => (
                  <BetRow key={bet.wikidataId} bet={bet} group={group} index={i} open={open} />
                ))}
              </ul>
            ) : (
              <p className="border-y-2 border-ink py-8 text-center text-muted-foreground">
                {open
                  ? "Lista vacía. Aún estás a tiempo."
                  : rejectedAtClose(me.list.bets, me.list.ghosts)
                  ? "Tu lista tenía errores al cerrar y no fue admitida: nadie cumplía las reglas del grupo. Esta temporada no puntúas."
                  : "No enviaste lista esta temporada, así que no puntúas."}
              </p>
            )}
            <GhostList ghosts={me.list.ghosts} season={group.season} />
          </section>
        )}

        {activeTab === "deaths" && (
          <>
            {open && (
              <p className="font-serif italic text-muted-foreground">
                Las esquelas de {group.season} empiezan a contar cuando se cierren las listas.
              </p>
            )}
            <DeathsWall
              members={open ? {} : group.members}
              events={events}
              names={names}
              group={group}
              groupName={group.name}
              uid={uid}
              onToggleCandle={handleCandle}
            />
          </>
        )}

        {activeTab === "history" && (
          <SeasonHistory
            groupId={group.id}
            current={open ? undefined : group.members}
            currentSeason={group.season}
            names={names}
          />
        )}

        {activeTab === "activity" && (
          <ul className="max-w-2xl border-t-2 border-ink">
            {group.activityLog
              .slice()
              .reverse()
              .map((log, i) => (
                <li
                  key={i}
                  className="flex flex-col gap-0.5 border-b border-border py-2.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4"
                >
                  <span>{log.message}</span>
                  <span className="kicker shrink-0">
                    {timeAgo(toDate(log.timestamp) ?? new Date())}
                  </span>
                </li>
              ))}
          </ul>
        )}
      </div>

      {isAdmin && (
        <GroupManagementModal
          isOpen={showManage}
          onClose={() => setShowManage(false)}
          group={group}
          reloadGroupData={fetchGroupData}
        />
      )}

      <NewsDialog
        key={group.id}
        ready={eventsLoaded}
        groupId={group.id}
        groupName={group.name}
        events={events}
        names={names}
        uid={uid}
        onToggleCandle={handleCandle}
      />

      <Dialog open={showInvite} onOpenChange={setShowInvite}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-2xl font-black">Invitar a «{group.name}»</DialogTitle>
            <DialogDescription>
              Comparte el enlace. Pueden unirse hasta el {formatDate(group.deadline)}.
            </DialogDescription>
          </DialogHeader>
          <InvitePanel
            groupId={group.id}
            groupName={group.name}
            code={group.inviteLink}
            uid={uid}
            isAdmin={isAdmin}
            onChanged={fetchGroupData}
            variant="plain"
          />
        </DialogContent>
      </Dialog>

      <AlertDialog open={showLeave} onOpenChange={setShowLeave}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Abandonar «{group.name}»?</AlertDialogTitle>
            <AlertDialogDescription>
              Perderás tu lista y tu puesto en la clasificación. Para volver
              necesitarás otra invitación.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                handleLeave();
              }}
              disabled={busy}
              className="bg-blood text-white hover:bg-blood/90"
            >
              {busy ? "Saliendo..." : "Sí, abandonar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

const noticeBtn =
  "inline-flex h-9 shrink-0 items-center justify-center rounded-sm bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-60";

function Stat({
  label,
  value,
  accent,
  small,
}: {
  label: string;
  value: string | number;
  accent?: boolean;
  small?: boolean;
}) {
  return (
    <div className="border-ink px-3 py-3 first:pl-0 odd:border-r max-sm:[&:nth-child(-n+2)]:border-b max-sm:[&:nth-child(3)]:pl-0 sm:border-r sm:last:border-r-0">
      <dt className="kicker truncate">{label}</dt>
      <dd
        className={cn(
          "num mt-0.5 font-serif font-black",
          small ? "text-lg sm:text-xl" : "text-2xl sm:text-3xl",
          accent && "text-blood"
        )}
      >
        {value}
      </dd>
    </div>
  );
}

function Notice({ children, tone }: { children: React.ReactNode; tone?: "blood" }) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3 border-2 bg-card p-4 sm:flex-row sm:items-center sm:justify-between",
        tone === "blood" ? "border-blood" : "border-ink"
      )}
    >
      {children}
    </div>
  );
}

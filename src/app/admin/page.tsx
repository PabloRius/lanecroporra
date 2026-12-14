"use client";

import { EntriesPanel } from "@/components/admin/entries-panel";
import { Input } from "@/components/ui/input";
import { formatDate, timeAgo, toDate } from "@/lib/dates";
import { getAllArchives, updateUserAdminFields } from "@/lib/firestore/admin";
import {
  closeGroupLists,
  deleteGroup,
  finalizeGroup,
  getAllGroups,
} from "@/lib/firestore/groups";
import { auth } from "@/lib/firebase/clientApp";
import { getAllUsers } from "@/lib/firestore/users";
import { betScores } from "@/lib/scoring";
import { effectiveStatus, seasonOver, upcomingSeason } from "@/lib/season";
import { cn } from "@/lib/utils";
import { GroupDoc, SeasonArchive } from "@/models/Group";
import { isGlobalAdmin, UserDoc } from "@/models/User";
import { useAuth } from "@/providers/auth-provider";
import { AlertTriangle, Loader2, RefreshCw, Search, Trash2 } from "lucide-react";
import Link from "next/link";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { ABANDON_DAYS, isAbandoned } from "@/lib/abandoned";
type Tab = "groups" | "users" | "ranking" | "celebs";

export default function AdminPage() {
  const { currentUser, userDoc, loading } = useAuth();
  const isAdmin = isGlobalAdmin(userDoc);

  const [users, setUsers] = useState<UserDoc[] | null>(null);
  const [groups, setGroups] = useState<GroupDoc[] | null>(null);
  const [archives, setArchives] = useState<Array<SeasonArchive & { groupId: string }>>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [jobLog, setJobLog] = useState<string[] | null>(null);
  const [tab, setTab] = useState<Tab>("groups");
  const [query, setQuery] = useState("");

  const fetchAll = useCallback(async () => {
    if (!currentUser || !isAdmin) return;
    const [u, g, a] = await Promise.all([
      getAllUsers(),
      getAllGroups(currentUser.uid),
      getAllArchives().catch(() => []),
    ]);
    setUsers(u ?? []);
    setGroups(g ?? []);
    setArchives(a);
  }, [currentUser, isAdmin]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const names = useMemo(
    () => Object.fromEntries((users ?? []).map((u) => [u.uid, u.displayName])),
    [users]
  );

  // ---- Métricas derivadas ----
  const stats = useMemo(() => {
    if (!groups || !users) return null;
    const now = Date.now();
    const byStatus = { draft: 0, activo: 0, finalizado: 0 };
    let lists = 0;
    let members = 0;
    const deaths = new Set<string>();
    const picks = new Map<string, { name: string; count: number; dead: boolean }>();
    const abandoned: GroupDoc[] = [];
    const expiredDrafts: GroupDoc[] = [];
    const overSeasons: GroupDoc[] = [];
    const withHistory = new Set(archives.map((a) => a.groupId));

    for (const g of groups) {
      const status = effectiveStatus(g);
      byStatus[status] += 1;
      const ms = Object.values(g.members ?? {});
      members += ms.length;
      lists += ms.filter((m) => m.betCount > 0).length;
      const bets = ms.reduce((n, m) => n + m.list.bets.length, 0);
      if (
        isAbandoned(
          {
            members: ms.length,
            bets,
            hasHistory: withHistory.has(g.id),
            listsOpen: status === "draft",
            createdAt: g.createdAt,
          },
          new Date(now)
        )
      )
        abandoned.push(g);
      if (g.status === "draft" && status === "activo") expiredDrafts.push(g);
      if (g.status !== "finalizado" && status !== "draft" && seasonOver(g)) overSeasons.push(g);

      if (status === "finalizado") continue;
      for (const m of ms) {
        for (const b of m.list.bets) {
          if (betScores(b, g)) deaths.add(b.wikidataId);
          const row = picks.get(b.wikidataId) ?? { name: b.name, count: 0, dead: false };
          row.count += 1;
          row.dead ||= b.status === "deceased";
          picks.set(b.wikidataId, row);
        }
      }
    }

    return {
      season: upcomingSeason(),
      byStatus,
      lists,
      members,
      deaths: deaths.size,
      newUsers: users.filter((u) => now - u.createdAt.getTime() < 30 * 86400000).length,
      abandoned,
      expiredDrafts,
      overSeasons,
      topPicks: [...picks.entries()]
        .map(([id, r]) => ({ id, ...r }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 30),
    };
  }, [groups, users, archives]);

  // Ranking global: temporadas archivadas + temporadas en curso
  const ranking = useMemo(() => {
    const table = new Map<string, { uid: string; points: number; wins: number; seasons: number }>();
    const add = (uid: string, points: number, won: boolean) => {
      const r = table.get(uid) ?? { uid, points: 0, wins: 0, seasons: 0 };
      r.points += points;
      r.wins += won ? 1 : 0;
      r.seasons += 1;
      table.set(uid, r);
    };
    const archived = new Set(archives.map((a) => `${a.groupId}:${a.season}`));
    archives.forEach((a) =>
      a.standings.forEach((s) => add(s.uid, s.points, a.winnerIds.includes(s.uid)))
    );
    (groups ?? []).forEach((g) => {
      if (archived.has(`${g.id}:${g.season}`) || effectiveStatus(g) === "draft") return;
      Object.entries(g.members ?? {}).forEach(
        ([uid, m]) => m.betCount > 0 && add(uid, m.points, false)
      );
    });
    return [...table.values()]
      .sort((a, b) => b.points - a.points || b.wins - a.wins)
      .slice(0, 50);
  }, [archives, groups]);

  if (loading) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <Loader2 className="animate-spin" />
      </div>
    );
  }
  if (!isAdmin || !currentUser) {
    return (
      <main className="paper flex flex-1 items-center justify-center p-6 text-center">
        <div>
          <p className="kicker">Acceso restringido</p>
          <h1 className="mt-2 text-4xl font-black">Solo para la redacción</h1>
          <Link href="/dashboard" className="mt-4 inline-block underline underline-offset-4">
            Volver a mis grupos
          </Link>
        </div>
      </main>
    );
  }

  const run = async (key: string, fn: () => Promise<string>) => {
    setBusy(key);
    try {
      toast.success(await fn());
      await fetchAll();
    } catch (err) {
      console.error(err);
      toast.error(err instanceof Error ? err.message : "Algo ha fallado");
    } finally {
      setBusy(null);
    }
  };

  const removeGroups = (list: GroupDoc[]) => {
    if (!confirm(`¿Borrar ${list.length} ${list.length === 1 ? "grupo" : "grupos"}? No se puede deshacer.`))
      return;
    run("delete", async () => {
      for (const g of list) await deleteGroup(g.id, currentUser.uid, { asGlobalAdmin: true });
      return `${list.length} ${list.length === 1 ? "grupo borrado" : "grupos borrados"}`;
    });
  };

  const q = query.trim().toLowerCase();

  // Lanza una tarea del servidor con el token del admin
  const callJob = async (job: "daily" | "monthly", dryRun = false, extra = "") => {
    const token = await auth.currentUser?.getIdToken();
    const qs = [dryRun ? "dryRun=1" : "", extra].filter(Boolean).join("&");
    const res = await fetch(`/api/cron/${job}${qs ? `?${qs}` : ""}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error ?? `Error ${res.status}`);
    return body;
  };

  // Moderación (servidor): avisar, retirar, sancionar, bloquear
  const moderate = (body: Record<string, unknown>, ok: string, confirmText?: string) => {
    if (confirmText && !confirm(confirmText)) return;
    run("moderation", async () => {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch("/api/admin/moderation", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `Error ${res.status}`);
      return ok;
    });
  };
  const warned = groups?.filter((g) => g.moderation?.status === "warned") ?? [];

  return (
    <main className="paper flex-1">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:py-10">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b-2 border-ink pb-4">
          <div>
            <p className="kicker">Redacción · temporada {stats?.season ?? "…"}</p>
            <h1 className="text-4xl font-black sm:text-5xl">Panel de control</h1>
          </div>
          <button
            onClick={() => fetchAll()}
            className="inline-flex h-9 items-center gap-2 rounded-sm border border-ink px-3 text-sm hover:bg-accent"
          >
            <RefreshCw className="h-4 w-4" /> Recargar
          </button>
        </div>

        {!stats || !users || !groups ? (
          <div className="flex justify-center py-20">
            <Loader2 className="animate-spin" />
          </div>
        ) : (
          <>
            {/* KPIs */}
            <dl className="grid grid-cols-2 border-b-2 border-ink md:grid-cols-3 lg:grid-cols-6">
              <Kpi label="Usuarios" value={users.length} sub={`+${stats.newUsers} en 30 días`} />
              <Kpi label="Grupos" value={groups.length} sub={`${stats.members} membresías`} />
              <Kpi label="Listas abiertas" value={stats.byStatus.draft} sub="grupos apuntándose" />
              <Kpi label="En juego" value={stats.byStatus.activo} sub={`${stats.lists} listas enviadas`} />
              <Kpi
                label="Finalizados"
                value={stats.byStatus.finalizado}
                sub={`${archives.length} temporadas archivadas`}
              />
              <Kpi label="Fallecidos" value={stats.deaths} sub="que puntúan ahora" accent />
            </dl>

            {warned.length > 0 && (
              <ModerationPanel
                groups={warned}
                names={names}
                busy={busy === "moderation"}
                moderate={moderate}
              />
            )}

            <EntriesPanel />

            {/* Mantenimiento */}
            <section className="grid gap-4 py-8 md:grid-cols-2 xl:grid-cols-3">
              <Action
                title="Tarea diaria"
                text="Se ejecuta sola cada mañana: muertes (con 48 h de confirmación), puntos, esquelas, cierres y paso de temporada. Puedes lanzarla ya."
                cta="Ejecutar ahora"
                busy={busy === "review"}
                onClick={() =>
                  run("review", async () => {
                    const s = await callJob("daily");
                    setJobLog(s.log);
                    return `${s.checked} revisados · ${s.pending.length} pendientes · ${s.confirmed.length} confirmados · ${s.newEvents} esquelas`;
                  })
                }
                secondary={{
                  label: "Simular",
                  onClick: () =>
                    run("review", async () => {
                      const s = await callJob("daily", true);
                      setJobLog(s.log);
                      return `Simulación: ${s.writes} cambios pendientes`;
                    }),
                }}
              />
              <Action
                title="Email mensual"
                text="Sale solo el día 1 a los grupos donde alguien puntuó el mes anterior. Pruébalo aquí: la prueba te llega solo a ti."
                cta="Enviarme una prueba"
                busy={busy === "mail"}
                onClick={() =>
                  run("mail", async () => {
                    const s = await callJob("monthly", false, "test=1");
                    setJobLog(s.log);
                    if (!s.prepared) return "No hay esquelas todavía para montar el email de prueba";
                    return s.sent
                      ? `Enviado: ${s.sent} ${s.sent === 1 ? "email" : "emails"} de prueba a tu correo`
                      : "Preparado pero no enviado (revisa el registro)";
                  })
                }
                secondary={{
                  label: "¿A quién le llegaría el día 1?",
                  onClick: () =>
                    run("mail", async () => {
                      const s = await callJob("monthly", true, "upcoming=1");
                      setJobLog(s.log);
                      return `El día 1 saldrían ${s.prepared} emails (${s.groups.length} grupos). No se ha enviado nada.`;
                    }),
                }}
              />
              <Action
                title="Resumen de admin"
                text="Altas, grupos nuevos, listas y famosos más elegidos. Te llega cada lunes en diciembre y enero, y el día 1 el resto del año."
                cta="Enviarme el de esta semana"
                busy={busy === "digest"}
                onClick={() =>
                  run("digest", async () => {
                    const token = await auth.currentUser?.getIdToken();
                    const res = await fetch("/api/cron/admin-digest", {
                      method: "POST",
                      headers: { Authorization: `Bearer ${token}` },
                    });
                    const body = await res.json().catch(() => ({}));
                    if (!res.ok) throw new Error(body.error ?? `Error ${res.status}`);
                    setJobLog(body.log);
                    return body.sent ? "Resumen enviado a tu correo" : "Preparado pero no enviado (revisa el registro)";
                  })
                }
              />
              <Action
                title="Cerrar listas vencidas"
                text="Deja constancia del cierre en los grupos cuyo plazo ya pasó (a efectos de juego ya están cerrados)."
                cta={`Cerrar ${stats.expiredDrafts.length}`}
                disabled={!stats.expiredDrafts.length}
                busy={busy === "close"}
                onClick={() =>
                  run("close", async () => {
                    for (const g of stats.expiredDrafts) await closeGroupLists(g.id);
                    return `${stats.expiredDrafts.length} grupos cerrados`;
                  })
                }
              />
              <Action
                title="Archivar temporadas"
                text="Finaliza los grupos cuya temporada terminó el 31 de diciembre y guarda su clasificación."
                cta={`Archivar ${stats.overSeasons.length}`}
                disabled={!stats.overSeasons.length}
                busy={busy === "finalize"}
                onClick={() =>
                  run("finalize", async () => {
                    for (const g of stats.overSeasons) await finalizeGroup(g.id);
                    return `${stats.overSeasons.length} temporadas archivadas`;
                  })
                }
              />
              <Action
                title="Grupos abandonados"
                text={`Sin miembros, o que nunca han jugado una temporada y llevan más de ${ABANDON_DAYS} días sin apuestas (no cuenta mientras las listas están abiertas).`}
                cta={`Borrar ${stats.abandoned.length}`}
                disabled={!stats.abandoned.length}
                busy={busy === "delete"}
                onClick={() => removeGroups(stats.abandoned)}
                danger
              />
            </section>

            {jobLog && (
              <details open className="mb-6 border-2 border-ink bg-card p-3">
                <summary className="kicker cursor-pointer">Registro de la última ejecución</summary>
                <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap font-mono text-xs">
                  {jobLog.join("\n") || "Sin novedades."}
                </pre>
              </details>
            )}

            {/* Pestañas */}
            <div className="flex flex-col gap-3 border-b-2 border-ink sm:flex-row sm:items-end sm:justify-between">
              <nav className="-mb-[2px] flex overflow-x-auto">
                {(
                  [
                    ["groups", `Grupos (${groups.length})`],
                    ["users", `Usuarios (${users.length})`],
                    ["ranking", "Ranking global"],
                    ["celebs", "Famosos"],
                  ] as Array<[Tab, string]>
                ).map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => setTab(id)}
                    className={cn(
                      "shrink-0 border-b-[3px] px-3 py-2.5 text-sm font-medium",
                      tab === id
                        ? "border-blood"
                        : "border-transparent text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {label}
                  </button>
                ))}
              </nav>
              {(tab === "groups" || tab === "users") && (
                <div className="relative mb-2 sm:w-64">
                  <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Buscar…"
                    className="h-9 rounded-sm border-ink bg-card pl-8"
                  />
                </div>
              )}
            </div>

            <div className="py-6">
              {tab === "groups" && (
                <GroupsTable
                  groups={groups.filter(
                    (g) =>
                      !q ||
                      g.name.toLowerCase().includes(q) ||
                      (names[g.creatorId] ?? "").toLowerCase().includes(q)
                  )}
                  names={names}
                  abandoned={new Set(stats.abandoned.map((g) => g.id))}
                  onDelete={(g) => removeGroups([g])}
                  moderate={moderate}
                  busy={busy === "moderation"}
                />
              )}
              {tab === "users" && (
                <UsersTable
                  users={users.filter(
                    (u) =>
                      !q ||
                      u.displayName.toLowerCase().includes(q) ||
                      u.email.toLowerCase().includes(q)
                  )}
                  me={currentUser.uid}
                  moderate={moderate}
                  onChange={(uid, data) =>
                    run("user", async () => {
                      await updateUserAdminFields(uid, data);
                      return "Usuario actualizado";
                    })
                  }
                />
              )}
              {tab === "ranking" &&
                (ranking.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Todavía no hay puntos.</p>
                ) : (
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="kicker border-b-2 border-ink text-left">
                        <th className="py-2">#</th>
                        <th className="py-2">Jugador</th>
                        <th className="py-2 text-right">Temporadas</th>
                        <th className="py-2 text-right">Títulos</th>
                        <th className="py-2 text-right">Puntos</th>
                      </tr>
                    </thead>
                    <tbody className="num">
                      {ranking.map((r, i) => (
                        <tr key={r.uid} className="border-b border-border">
                          <td className="py-2 text-muted-foreground">{i + 1}</td>
                          <td className="py-2 font-sans">{names[r.uid] ?? r.uid.slice(0, 8)}</td>
                          <td className="py-2 text-right">{r.seasons}</td>
                          <td className="py-2 text-right">{r.wins || "—"}</td>
                          <td className="py-2 text-right font-serif text-lg font-black">
                            {r.points}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ))}
              {tab === "celebs" && (
                <div>
                  <p className="mb-4 text-sm text-muted-foreground">
                    Los más elegidos en las temporadas en curso († = ya ha fallecido).
                  </p>
                  <ol className="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
                    {stats.topPicks.map((p, i) => (
                      <li key={p.id} className="flex items-baseline gap-3 border-b border-border py-2">
                        <span className="num w-6 text-right text-xs text-muted-foreground">
                          {i + 1}
                        </span>
                        <a
                          href={`https://www.wikidata.org/wiki/${p.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={cn("flex-1 truncate hover:underline", p.dead && "text-blood")}
                        >
                          {p.dead && "† "}
                          {p.name}
                        </a>
                        <span className="num font-serif font-black">{p.count}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </main>
  );
}

function Kpi({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: number;
  sub: string;
  accent?: boolean;
}) {
  return (
    <div className="border-b border-r border-ink px-3 py-4 lg:border-b-0 lg:last:border-r-0">
      <dt className="kicker truncate">{label}</dt>
      <dd className={cn("num font-serif text-3xl font-black sm:text-4xl", accent && "text-blood")}>
        {value}
      </dd>
      <dd className="truncate text-xs text-muted-foreground">{sub}</dd>
    </div>
  );
}

function Action({
  title,
  text,
  cta,
  onClick,
  busy,
  disabled,
  danger,
  footer,
  secondary,
}: {
  secondary?: { label: string; onClick: () => void };
  title: string;
  text: string;
  cta: string;
  onClick: () => void;
  busy?: boolean;
  disabled?: boolean;
  danger?: boolean;
  footer?: string | null | false;
}) {
  return (
    <div className={cn("flex flex-col border-2 bg-card p-4", danger ? "border-blood" : "border-ink")}>
      <h3 className="text-lg font-black">{title}</h3>
      <p className="mt-1 flex-1 text-sm text-muted-foreground">{text}</p>
      <button
        onClick={onClick}
        disabled={disabled || busy}
        className={cn(
          "mt-4 inline-flex h-9 items-center justify-center gap-2 rounded-sm px-3 text-sm font-semibold disabled:opacity-40",
          danger ? "bg-blood text-white" : "bg-primary text-primary-foreground"
        )}
      >
        {busy && <Loader2 className="h-4 w-4 animate-spin" />}
        {cta}
      </button>
      {secondary && (
        <button
          onClick={secondary.onClick}
          disabled={busy}
          className="mt-2 h-8 rounded-sm border border-ink text-sm hover:bg-accent disabled:opacity-40"
        >
          {secondary.label}
        </button>
      )}
      {footer && <p className="kicker mt-2">{footer}</p>}
    </div>
  );
}

const STATUS_LABEL = {
  draft: "Listas abiertas",
  activo: "En juego",
  finalizado: "Finalizado",
} as const;

type Moderate = (body: Record<string, unknown>, ok: string, confirmText?: string) => void;

function GroupsTable({
  groups,
  names,
  abandoned,
  onDelete,
  moderate,
  busy,
}: {
  groups: GroupDoc[];
  names: Record<string, string>;
  abandoned: Set<string>;
  onDelete: (g: GroupDoc) => void;
  moderate: Moderate;
  busy: boolean;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const sorted = [...groups].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[44rem] text-sm">
        <thead>
          <tr className="kicker border-b-2 border-ink text-left">
            <th className="py-2">Grupo</th>
            <th className="py-2">Creador</th>
            <th className="py-2">Temp.</th>
            <th className="py-2">Estado</th>
            <th className="py-2 text-right">Listas</th>
            <th className="py-2 text-right">Actividad</th>
            <th className="py-2" />
          </tr>
        </thead>
        <tbody>
          {sorted.map((g) => {
            const ms = Object.entries(g.members ?? {});
            const lastLog = g.activityLog[g.activityLog.length - 1];
            const last = lastLog ? toDate(lastLog.timestamp) : null;
            return (
              <Fragment key={g.id}>
                <tr
                  onClick={() => setOpen(open === g.id ? null : g.id)}
                  className="cursor-pointer border-b border-border hover:bg-accent/60"
                >
                  <td className="py-2 pr-2">
                    <span className="font-medium">{g.name}</span>
                    {abandoned.has(g.id) && (
                      <span className="kicker ml-2 !text-blood">abandonado</span>
                    )}
                    {g.moderation?.status === "warned" && (
                      <span className="kicker ml-2 !text-blood">
                        {g.name !== g.moderation.originalName ? "renombrado · revisar" : "avisado"}
                      </span>
                    )}
                    <span className="block text-xs text-muted-foreground">
                      creado {formatDate(g.createdAt)}
                    </span>
                  </td>
                  <td className="py-2 pr-2">{names[g.creatorId] ?? "—"}</td>
                  <td className="num py-2">{g.season}</td>
                  <td className="py-2">{STATUS_LABEL[effectiveStatus(g)]}</td>
                  <td className="num py-2 text-right">
                    {ms.filter(([, m]) => m.betCount > 0).length}/{ms.length}
                  </td>
                  <td className="py-2 text-right text-xs text-muted-foreground">
                    {last ? timeAgo(last) : "—"}
                  </td>
                  <td className="py-2 text-right">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onDelete(g);
                      }}
                      className="grid h-8 w-8 place-items-center rounded-sm text-muted-foreground hover:bg-accent hover:text-blood"
                      aria-label={`Borrar ${g.name}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
                {open === g.id && (
                  <tr className="border-b border-ink bg-card">
                    <td colSpan={7} className="px-3 py-4">
                      <GroupDetail group={g} names={names} moderate={moderate} busy={busy} />
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function UsersTable({
  users,
  me,
  onChange,
  moderate,
}: {
  users: UserDoc[];
  me: string;
  moderate: Moderate;
  onChange: (uid: string, data: Partial<Pick<UserDoc, "role" | "tier">>) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[46rem] text-sm">
        <thead>
          <tr className="kicker border-b-2 border-ink text-left">
            <th className="py-2">Usuario</th>
            <th className="py-2 text-right">Grupos</th>
            <th className="py-2 pl-4">Alta</th>
            <th className="py-2">Plan</th>
            <th className="py-2">Rol</th>
            <th className="py-2">Crear grupos</th>
          </tr>
        </thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.uid} className="border-b border-border">
              <td className="py-2 pr-2">
                <span className="font-medium">{u.displayName}</span>
                {u.groupBan && <span className="kicker ml-2 !text-blood">bloqueado</span>}
                <span className="block text-xs text-muted-foreground">{u.email}</span>
              </td>
              <td className="num py-2 text-right">{u.groups.length}</td>
              <td className="py-2 pl-4 text-xs text-muted-foreground">{formatDate(u.createdAt)}</td>
              <td className="py-2">
                <select
                  value={u.tier ?? "free"}
                  onChange={(e) => onChange(u.uid, { tier: e.target.value as UserDoc["tier"] })}
                  className="rounded-sm border border-ink bg-card px-2 py-1 text-sm"
                  aria-label={`Plan de ${u.displayName}`}
                >
                  <option value="free">free</option>
                  <option value="pro">pro</option>
                </select>
              </td>
              <td className="py-2">
                <select
                  value={u.role ?? "user"}
                  disabled={u.uid === me}
                  onChange={(e) => onChange(u.uid, { role: e.target.value as UserDoc["role"] })}
                  className="rounded-sm border border-ink bg-card px-2 py-1 text-sm disabled:opacity-50"
                  aria-label={`Rol de ${u.displayName}`}
                >
                  <option value="user">user</option>
                  <option value="admin">admin</option>
                  <option value="creator">creator</option>
                </select>
              </td>
              <td className="py-2">
                {u.groupBan ? (
                  <button
                    onClick={() => moderate({ action: "unban", uid: u.uid }, `${u.displayName} ya puede crear grupos`, `¿Desbloquear a ${u.displayName}?`)}
                    className="h-8 rounded-sm border border-ink px-2 text-xs hover:bg-accent"
                    title={u.groupBan.groupName ? `Por «${u.groupBan.groupName}»` : u.groupBan.reason}
                  >
                    Desbloquear
                  </button>
                ) : (
                  u.uid !== me && (
                    <button
                      onClick={() =>
                        moderate({ action: "ban", uid: u.uid }, `${u.displayName} ya no puede crear grupos`, `¿Bloquear a ${u.displayName} para que no pueda crear grupos? Sus grupos no se tocan.`)
                      }
                      className="h-8 rounded-sm px-2 text-xs text-muted-foreground hover:bg-accent hover:text-blood"
                    >
                      Bloquear
                    </button>
                  )
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ModerationPanel({
  groups,
  names,
  busy,
  moderate,
}: {
  groups: GroupDoc[];
  names: Record<string, string>;
  busy: boolean;
  moderate: Moderate;
}) {
  return (
    <section id="moderacion" className="scroll-mt-20 border-b-2 border-ink py-8">
      <h2 className="flex items-center gap-2 text-2xl font-black text-blood">
        <AlertTriangle className="h-5 w-5" /> Moderación ({groups.length})
      </h2>
      <ul className="mt-4 space-y-3">
        {groups.map((g) => {
          const m = g.moderation!;
          const deadline = toDate(m.deadline) ?? new Date();
          const due = deadline.getTime() <= Date.now();
          const renamed = g.name !== m.originalName;
          return (
            <li key={g.id} className={cn("border-2 bg-card p-4", due && !renamed ? "border-blood" : "border-ink")}>
              <p className="font-semibold">
                «{m.originalName}»{renamed && <> → ahora «{g.name}»</>}
              </p>
              <p className="text-xs text-muted-foreground">
                Creador: {names[g.creatorId] ?? g.creatorId} · avisado {timeAgo(toDate(m.warnedAt) ?? new Date())} · plazo{" "}
                {due ? <strong className="text-blood">vencido</strong> : `hasta ${formatDate(deadline)}`}
              </p>
              <p className="mt-1 text-sm">
                {renamed
                  ? "Ha cambiado el nombre: si el nuevo vale, retira el aviso."
                  : due
                  ? "No ha cambiado el nombre y el plazo ha vencido: toca aplicar la sanción."
                  : "Esperando a que cambie el nombre."}
              </p>
              <ModerationButtons group={g} moderate={moderate} busy={busy} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function ModerationButtons({ group: g, moderate, busy }: { group: GroupDoc; moderate: Moderate; busy: boolean }) {
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      <button
        disabled={busy}
        onClick={() => moderate({ action: "resolve", groupId: g.id }, "Aviso retirado")}
        className="h-8 rounded-sm border border-ink px-3 text-sm hover:bg-accent disabled:opacity-40"
      >
        Retirar aviso
      </button>
      <button
        disabled={busy}
        onClick={() =>
          moderate(
            { action: "sanction", groupId: g.id },
            "Grupo borrado y creador bloqueado",
            `¿Borrar «${g.name}» (con todos sus miembros y listas) y bloquear a su creador para crear grupos? No se puede deshacer.`
          )
        }
        className="h-8 rounded-sm bg-blood px-3 text-sm font-semibold text-white disabled:opacity-40"
      >
        Aplicar sanción
      </button>
    </div>
  );
}

const DEFAULT_REASON =
  "El nombre del grupo no está permitido: no aceptamos nombres que hagan apología del nazismo, el fascismo, el odio o la violencia, ni que ofendan a colectivos.";

/** Detalle de un grupo en el panel: listas de cada miembro y moderación. */
function GroupDetail({
  group: g,
  names,
  moderate,
  busy,
}: {
  group: GroupDoc;
  names: Record<string, string>;
  moderate: Moderate;
  busy: boolean;
}) {
  const [warnOpen, setWarnOpen] = useState(false);
  const [reason, setReason] = useState(DEFAULT_REASON);
  const [days, setDays] = useState(3);
  const ms = Object.entries(g.members ?? {}).sort(([, a], [, b]) => b.points - a.points || b.betCount - a.betCount);
  const warned = g.moderation?.status === "warned";

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {ms.map(([uid, m]) => (
          <div key={uid} className="border border-ink/40 bg-background p-3">
            <p className="flex items-baseline justify-between gap-2 text-sm">
              <span className="truncate font-semibold">
                {names[uid] ?? uid.slice(0, 8)}
                {m.role === "admin" && <span className="kicker ml-1">admin</span>}
                {uid === g.creatorId && <span className="kicker ml-1">creador</span>}
              </span>
              <span className="num shrink-0 text-xs text-muted-foreground">
                {m.list.bets.length}/{g.settings?.maxBets} · {m.points} pts
              </span>
            </p>
            {m.list.bets.length === 0 ? (
              <p className="mt-1 text-xs text-muted-foreground">Lista vacía</p>
            ) : (
              <ol className="mt-1 list-decimal pl-5 text-xs">
                {m.list.bets.map((b) => (
                  <li key={b.wikidataId} className={cn(b.status === "deceased" && "text-blood")}>
                    <a
                      href={`https://www.wikidata.org/wiki/${b.wikidataId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:underline"
                    >
                      {b.status === "deceased" && "† "}
                      {b.name}
                    </a>
                    {typeof b.age === "number" && <span className="text-muted-foreground"> · {b.age}</span>}
                  </li>
                ))}
              </ol>
            )}
            {(m.list.ghosts?.length ?? 0) > 0 && (
              <p className="mt-1 text-[11px] text-muted-foreground">
                Quitados por las reglas: {m.list.ghosts!.map((x) => x.name).join(", ")}
              </p>
            )}
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink/30 pt-3">
        <p className="kicker">
          ID {g.id} · máx. {g.settings?.maxBets} por lista · cierre {formatDate(g.deadline)}
          {g.description ? ` · «${g.description}»` : ""}
        </p>
        {warned ? (
          <ModerationButtons group={g} moderate={moderate} busy={busy} />
        ) : (
          <button
            onClick={() => setWarnOpen((o) => !o)}
            className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-blood px-3 text-sm font-medium text-blood hover:bg-blood hover:text-white"
          >
            <AlertTriangle className="h-4 w-4" /> Avisar por el nombre
          </button>
        )}
      </div>

      {warnOpen && !warned && (
        <div className="border-2 border-blood bg-background p-3 text-sm">
          <p className="font-semibold">Aviso al creador ({names[g.creatorId] ?? "—"})</p>
          <p className="text-xs text-muted-foreground">
            Le sale en la app y le llega por email (y push si lo tiene). Si no cambia el nombre en el plazo, te avisamos para
            que apliques la sanción: borrar el grupo y bloquearle para crear grupos.
          </p>
          <label className="kicker mt-3 block" htmlFor={`reason-${g.id}`}>Motivo (lo verá tal cual)</label>
          <textarea
            id={`reason-${g.id}`}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            maxLength={500}
            className="mt-1 w-full rounded-sm border border-ink bg-card p-2"
          />
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2">
              Plazo
              <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="rounded-sm border border-ink bg-card px-2 py-1">
                {[1, 2, 3, 5, 7].map((d) => (
                  <option key={d} value={d}>
                    {d} {d === 1 ? "día" : "días"}
                  </option>
                ))}
              </select>
            </label>
            <button
              disabled={busy || reason.trim().length < 10}
              onClick={() => {
                moderate({ action: "warn", groupId: g.id, reason, days }, "Aviso enviado al creador");
                setWarnOpen(false);
              }}
              className="h-8 rounded-sm bg-blood px-3 font-semibold text-white disabled:opacity-40"
            >
              Enviar aviso
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

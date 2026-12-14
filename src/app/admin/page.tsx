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
import { Loader2, RefreshCw, Search, Trash2 } from "lucide-react";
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

function GroupsTable({
  groups,
  names,
  abandoned,
  onDelete,
}: {
  groups: GroupDoc[];
  names: Record<string, string>;
  abandoned: Set<string>;
  onDelete: (g: GroupDoc) => void;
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
                    <td colSpan={7} className="px-3 py-3">
                      <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
                        {ms
                          .sort(([, a], [, b]) => b.points - a.points)
                          .map(([uid, m]) => (
                            <li key={uid} className="flex justify-between gap-2 text-sm">
                              <span className="truncate">
                                {names[uid] ?? uid.slice(0, 8)}
                                {m.role === "admin" && <span className="kicker ml-1">admin</span>}
                              </span>
                              <span className="num shrink-0 text-muted-foreground">
                                {m.betCount} apuestas · {m.points} pts
                              </span>
                            </li>
                          ))}
                      </ul>
                      <p className="kicker mt-2">
                        ID {g.id} · máx. {g.settings?.maxBets} por lista · cierre{" "}
                        {formatDate(g.deadline)}
                      </p>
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
}: {
  users: UserDoc[];
  me: string;
  onChange: (uid: string, data: Partial<Pick<UserDoc, "role" | "tier">>) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[40rem] text-sm">
        <thead>
          <tr className="kicker border-b-2 border-ink text-left">
            <th className="py-2">Usuario</th>
            <th className="py-2 text-right">Grupos</th>
            <th className="py-2 pl-4">Alta</th>
            <th className="py-2">Plan</th>
            <th className="py-2">Rol</th>
          </tr>
        </thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.uid} className="border-b border-border">
              <td className="py-2 pr-2">
                <span className="font-medium">{u.displayName}</span>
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
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

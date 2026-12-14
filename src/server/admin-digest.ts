/**
 * Resumen para los admins globales: altas, grupos nuevos, listas, famosos más
 * elegidos, fallecimientos y grupos abandonados.
 *
 * Calendario (lo decide `adminDigestPeriod`, lo envía la tarea diaria):
 *   - Diciembre y enero (temporada de listas): cada lunes, la última semana.
 *   - Resto del año: el día 1, el mes anterior.
 */
import type { Firestore } from "firebase-admin/firestore";
import type { EmailMessage } from "./email.ts";
import { isAbandoned } from "../lib/abandoned.ts";
import { entryRows, entryTotals } from "./entries.ts";
import { effectiveStatus, seasonFromDeadline, upcomingSeason } from "../lib/season.ts";

const MONTHS = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

function toDate(v: unknown): Date | null {
  if (!v) return null;
  if (v instanceof Date) return v;
  if (typeof (v as { toDate?: unknown }).toDate === "function") return (v as { toDate: () => Date }).toDate();
  const d = new Date(v as string);
  return isNaN(d.getTime()) ? null : d;
}

/** Fecha en Madrid: día del mes, mes (0-11) y día de la semana (0 = domingo). */
function madridParts(d: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Madrid", day: "numeric", month: "numeric", year: "numeric", weekday: "short",
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return {
    day: Number(get("day")),
    month: Number(get("month")) - 1,
    year: Number(get("year")),
    weekday: weekdays.indexOf(get("weekday")),
  };
}

export type DigestPeriod = { since: Date; until: Date; label: string; kind: "semanal" | "mensual" };

/** ¿Toca resumen hoy? Devuelve el periodo a resumir, o null. */
export function adminDigestPeriod(now: Date): DigestPeriod | null {
  const { day, month, year, weekday } = madridParts(now);
  const busy = (m: number) => m === 11 || m === 0; // diciembre y enero
  const prev = (month + 11) % 12;

  // Día 1: resumen del mes anterior, salvo si ese mes ya tuvo resúmenes semanales
  if (day === 1 && !busy(prev)) {
    const y = prev === 11 ? year - 1 : year;
    const since = new Date(`${y}-${String(prev + 1).padStart(2, "0")}-01T00:00:00+01:00`);
    return { since, until: now, kind: "mensual", label: `${MONTHS[prev]} de ${y}` };
  }
  // Lunes de diciembre y enero: la semana anterior
  if (weekday === 1 && busy(month)) {
    const since = new Date(now.getTime() - 7 * 86400000);
    return { since, until: now, kind: "semanal", label: "los últimos 7 días" };
  }
  return null;
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export type AdminDigest = {
  subject: string;
  html: string;
  text: string;
  stats: Record<string, number>;
};

export async function buildAdminDigest(
  db: Firestore,
  period: DigestPeriod,
  baseUrl = "https://lanecroporra.com"
): Promise<AdminDigest> {
  const { since, until } = period;
  const inPeriod = (d: Date | null) => !!d && d >= since && d < until;
  const season = upcomingSeason(until);

  const [usersSnap, groupsSnap, deathsSnap, profilesSnap] = await Promise.all([
    db.collection("users").get(),
    db.collection("groups").get(),
    db.collection("deaths").get(),
    db.collection("profiles").get(),
  ]);
  const names = new Map(profilesSnap.docs.map((p) => [p.id, (p.data().displayName as string) ?? "?"]));
  const nameOf = (uid: string) => names.get(uid) ?? "?";

  // Usuarios
  const users = usersSnap.docs.map((u) => ({ id: u.id, ...u.data() }));
  const newUsers = users
    .filter((u) => inPeriod(toDate((u as { createdAt?: unknown }).createdAt)))
    .map((u) => ({ name: nameOf(u.id), groups: ((u as { groups?: string[] }).groups ?? []).length }));
  const newWithoutGroup = newUsers.filter((u) => u.groups === 0).length;

  // Grupos, miembros y listas
  const byStatus = { draft: 0, activo: 0, finalizado: 0 };
  const newGroups: Array<{ name: string; creator: string; members: number }> = [];
  const abandoned: string[] = [];
  const picks = new Map<string, { name: string; n: number }>();
  let joins = 0;
  let listsSaved = 0;
  let playersThisSeason = 0;
  let membersThisSeason = 0;

  for (const g of groupsSnap.docs) {
    const d = g.data();
    const deadline = toDate(d.deadline) ?? until;
    const gSeason = typeof d.season === "number" ? d.season : seasonFromDeadline(deadline);
    const status = effectiveStatus({ status: d.status, deadline, season: gSeason }, until);
    byStatus[status] += 1;

    const [members, lists, history] = await Promise.all([
      g.ref.collection("members").get(),
      g.ref.collection("lists").get(),
      g.ref.collection("seasons").limit(1).get(),
    ]);
    joins += members.docs.filter((m) => inPeriod(toDate(m.data().joinedAt)) && m.id !== d.creatorId).length;
    listsSaved += lists.docs.filter((l) => inPeriod(toDate(l.data().updatedAt))).length;

    const createdAt = toDate(d.createdAt);
    if (inPeriod(createdAt)) {
      newGroups.push({ name: d.name ?? "(sin nombre)", creator: nameOf(d.creatorId), members: members.size });
    }
    const bets = lists.docs.reduce((n, l) => n + (l.data().bets?.length ?? 0), 0);
    const isOld = isAbandoned(
      { members: members.size, bets, hasHistory: !history.empty, listsOpen: status === "draft", createdAt: createdAt ?? null },
      until
    );
    if (isOld) abandoned.push(d.name ?? g.id);

    if (gSeason === season) {
      membersThisSeason += members.size;
      playersThisSeason += lists.docs.filter((l) => (l.data().bets?.length ?? 0) > 0).length;
      for (const l of lists.docs) {
        for (const b of l.data().bets ?? []) {
          const row = picks.get(b.wikidataId) ?? { name: b.name, n: 0 };
          row.n += 1;
          picks.set(b.wikidataId, row);
        }
      }
    }
  }
  const top = [...picks.values()].sort((a, b) => b.n - a.n).slice(0, 10);

  // De dónde viene la gente
  const entries = await entryTotals(db, since, until).catch(() => null);
  const sources = entries ? entryRows(entries).slice(0, 12) : [];
  const campaigns = entries
    ? Object.entries(entries.campaign.login ?? {})
        .concat(Object.entries(entries.campaign.signup ?? {}))
        .reduce<Record<string, number>>((acc, [k, v]) => ((acc[k] = (acc[k] ?? 0) + v), acc), {})
    : {};
  const installs = entries ? Object.values(entries.install ?? {}).reduce((a, b) => a + b, 0) : 0;
  const pushDevices = await db
    .collection("pushSubs")
    .count()
    .get()
    .then((c) => c.data().count)
    .catch(() => 0);

  // Fallecimientos
  const deaths = deathsSnap.docs.map((x) => x.data());
  const pending = deaths.filter((x) => x.status === "pending").map((x) => x.name as string);
  const confirmed = deaths
    .filter((x) => x.status === "confirmed" && inPeriod(toDate(x.confirmedAt)))
    .map((x) => x.name as string);

  const stats = {
    usuarios: users.length,
    nuevosUsuarios: newUsers.length,
    nuevosSinGrupo: newWithoutGroup,
    grupos: groupsSnap.size,
    nuevosGrupos: newGroups.length,
    incorporaciones: joins,
    listasGuardadas: listsSaved,
    jugadoresTemporada: playersThisSeason,
    miembrosTemporada: membersThisSeason,
    pendientes: pending.length,
    confirmados: confirmed.length,
    abandonados: abandoned.length,
    instalaciones: installs,
    dispositivosConAvisos: pushDevices,
  };

  const title = `Resumen ${period.kind}: ${period.label}`;
  const subject = `📊 La Necroporra · ${newUsers.length} altas, ${newGroups.length} grupos nuevos, ${listsSaved} listas`;

  const row = (label: string, value: string | number, note = "") =>
    `<tr><td style="padding:6px 0;border-bottom:1px solid #d8d0c0">${esc(label)}</td><td style="padding:6px 0;border-bottom:1px solid #d8d0c0;text-align:right;font-weight:bold;font-family:Georgia,serif;font-size:18px">${value}</td><td style="padding:6px 0 6px 8px;border-bottom:1px solid #d8d0c0;color:#6b6358;font-size:12px">${esc(note)}</td></tr>`;
  const list = (items: string[], empty: string) =>
    items.length
      ? `<ul style="margin:6px 0 0;padding-left:18px">${items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`
      : `<p style="color:#6b6358;margin:6px 0 0">${esc(empty)}</p>`;
  const h2 = (t: string) =>
    `<h2 style="font-family:Georgia,serif;font-size:18px;margin:22px 0 4px;border-top:3px double #1c1a17;padding-top:10px">${esc(t)}</h2>`;

  const html = `<!doctype html><html><body style="margin:0;background:#f4f0e6;padding:24px;font-family:Arial,sans-serif;color:#1c1a17;font-size:14px">
<div style="max-width:560px;margin:0 auto;background:#fbf9f4;border:3px double #1c1a17;padding:28px">
<p style="font:11px/1.4 monospace;letter-spacing:.15em;text-transform:uppercase;color:#6b6358;margin:0">La Necroporra · Redacción</p>
<h1 style="font-family:Georgia,serif;font-size:26px;line-height:1.1;margin:8px 0 16px">${esc(title)}</h1>
<table style="width:100%;border-collapse:collapse">
${row("Altas nuevas", newUsers.length, newWithoutGroup ? `${newWithoutGroup} sin grupo todavía` : "")}
${row("Grupos nuevos", newGroups.length)}
${row("Incorporaciones a grupos", joins)}
${row("Listas guardadas o editadas", listsSaved)}
${row(`Jugadores con lista ${season}`, playersThisSeason, `de ${membersThisSeason} miembros`)}
${row("Muertes confirmadas", confirmed.length, pending.length ? `${pending.length} pendientes de confirmar` : "")}
${row("Usuarios en total", users.length)}
${row("Grupos en total", groupsSnap.size, `${byStatus.draft} con listas abiertas · ${byStatus.activo} en juego · ${byStatus.finalizado} finalizados`)}
</table>
${h2("Grupos nuevos")}
${list(newGroups.map((g) => `${g.name} — de ${g.creator}, ${g.members} ${g.members === 1 ? "miembro" : "miembros"}`), "Ninguno.")}
${h2("Altas nuevas")}
${list(newUsers.slice(0, 30).map((u) => `${u.name}${u.groups ? ` (${u.groups} ${u.groups === 1 ? "grupo" : "grupos"})` : " — sin grupo"}`), "Nadie nuevo.")}
${h2("De dónde viene la gente")}
${
  sources.length
    ? `<table style="width:100%;border-collapse:collapse;font-size:13px"><tr style="color:#6b6358;text-align:right"><td style="text-align:left">Origen</td><td>Visitas</td><td>Altas</td><td>Vueltas</td></tr>${sources
        .map(
          (r) =>
            `<tr style="text-align:right"><td style="text-align:left;padding:3px 0;border-bottom:1px solid #e4ddd0">${esc(r.source)}</td><td style="border-bottom:1px solid #e4ddd0">${r.visits}</td><td style="border-bottom:1px solid #e4ddd0;font-weight:bold">${r.signups}</td><td style="border-bottom:1px solid #e4ddd0">${r.logins}</td></tr>`
        )
        .join("")}</table>${
        Object.keys(campaigns).length
          ? `<p style="margin:8px 0 0;color:#6b6358;font-size:12px">Entradas desde emails y avisos: ${Object.entries(campaigns)
              .sort((a, b) => b[1] - a[1])
              .map(([k, v]) => `${esc(k)} ${v}`)
              .join(" · ")}</p>`
          : ""
      }<p style="margin:8px 0 0;font-size:13px">App instalada: <strong>${installs}</strong> vez/veces en el periodo · Dispositivos con avisos push: <strong>${pushDevices}</strong></p><p style="margin:6px 0 0;color:#6b6358;font-size:11px">Visitas: sesiones anónimas. Altas: cuentas nuevas. Vueltas: usuarios que ya existían y han entrado.</p>`
    : `<p style="color:#6b6358;margin:6px 0 0">Todavía no hay datos de origen.</p>`
}
${h2(`Los más elegidos en ${season}`)}
${list(top.map((t) => `${t.name} — ${t.n} ${t.n === 1 ? "lista" : "listas"}`), "Aún no hay listas.")}
${h2("Fallecimientos")}
${list([...confirmed.map((n) => `† ${n} (confirmado)`), ...pending.map((n) => `⏳ ${n} (pendiente, 48 h)`)], "Ninguno en este periodo.")}
${abandoned.length ? `${h2("Grupos abandonados")}<p style="margin:6px 0 0">${abandoned.length} grupos sin miembros, o que nunca han jugado una temporada y llevan más de 30 días sin apuestas fuera del periodo de listas. Se pueden borrar desde el panel.</p>` : ""}
<p style="margin:24px 0 0"><a href="${baseUrl}/admin" style="display:inline-block;background:#1c1a17;color:#f4f0e6;padding:12px 20px;text-decoration:none;font-weight:bold">Abrir el panel</a></p>
<p style="font-size:11px;color:#6b6358;margin-top:20px">Solo lo reciben los admins de La Necroporra. En diciembre y enero llega cada lunes; el resto del año, el día 1.</p>
</div></body></html>`;

  const text = [
    title,
    "",
    `Altas nuevas: ${newUsers.length}${newWithoutGroup ? ` (${newWithoutGroup} sin grupo)` : ""}`,
    `Grupos nuevos: ${newGroups.length}`,
    `Incorporaciones a grupos: ${joins}`,
    `Listas guardadas o editadas: ${listsSaved}`,
    `Jugadores con lista ${season}: ${playersThisSeason} de ${membersThisSeason}`,
    `Muertes confirmadas: ${confirmed.length} · pendientes: ${pending.length}`,
    `Usuarios: ${users.length} · Grupos: ${groupsSnap.size}`,
    "",
    "Grupos nuevos:",
    ...newGroups.map((g) => `- ${g.name} (de ${g.creator}, ${g.members} miembros)`),
    "",
    "De dónde viene la gente (visitas / altas / vueltas):",
    ...sources.map((r) => `- ${r.source}: ${r.visits} / ${r.signups} / ${r.logins}`),
    `App instalada: ${installs} · Dispositivos con avisos push: ${pushDevices}`,
    "",
    `Más elegidos en ${season}:`,
    ...top.map((t) => `- ${t.name}: ${t.n}`),
    "",
    `Panel: ${baseUrl}/admin`,
  ].join("\n");

  return { subject, html, text, stats };
}

/** Destinatarios: admins globales con email. */
export async function adminRecipients(db: Firestore): Promise<string[]> {
  const snap = await db.collection("users").where("role", "in", ["admin", "creator"]).get();
  return snap.docs.map((d) => d.data().email as string).filter(Boolean);
}

export function digestMessages(digest: AdminDigest, to: string[]): EmailMessage[] {
  return to.map((t) => ({ to: t, subject: digest.subject, html: digest.html, text: digest.text }));
}

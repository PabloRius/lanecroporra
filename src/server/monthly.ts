/**
 * Resumen mensual por email (día 1 de cada mes). Solo se manda a los grupos
 * en los que alguien sumó puntos el mes anterior, que serán pocos.
 */
import type { Firestore } from "firebase-admin/firestore";
import type { EmailMessage } from "./email.ts";
import { wantsEmail } from "../lib/email-prefs.ts";
import { trackedUrl, unsubscribeHeaders, unsubscribeUrl } from "./unsubscribe.ts";

const MONTHS = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

export type MonthlyOptions = {
  now?: Date;
  baseUrl?: string;
  log?: (m: string) => void;
  /**
   * Modo prueba: un email por grupo, solo a esta dirección, con las esquelas
   * más recientes (aunque no sean del mes pasado). Máximo 3 grupos.
   */
  testTo?: string;
  testUid?: string;
};

function toDate(v: unknown): Date | null {
  if (!v) return null;
  if (v instanceof Date) return v;
  if (typeof (v as { toDate?: unknown }).toDate === "function") return (v as { toDate: () => Date }).toDate();
  const d = new Date(v as string);
  return isNaN(d.getTime()) ? null : d;
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function fmt(iso?: string | null) {
  if (!iso) return "";
  return new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "long", timeZone: "Europe/Madrid" }).format(new Date(iso));
}

/** Prepara los emails del mes anterior a `now` (no los envía). */
export async function buildMonthlyDigests(
  db: Firestore,
  opts: MonthlyOptions = {}
): Promise<{ messages: EmailMessage[]; groups: string[] }> {
  const now = opts.now ?? new Date();
  const baseUrl = opts.baseUrl ?? "https://lanecroporra.com";
  const log = opts.log ?? (() => {});
  const test = opts.testTo;
  const start = test
    ? new Date(now.getTime() - 365 * 86400000)
    : new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const end = test ? now : new Date(now.getFullYear(), now.getMonth(), 1);
  const monthName = MONTHS[start.getMonth()];

  const messages: EmailMessage[] = [];
  const groupsWithNews: string[] = [];
  const nameCache = new Map<string, string>();
  const nameOf = async (uid: string) => {
    if (!nameCache.has(uid)) {
      const p = await db.collection("profiles").doc(uid).get();
      nameCache.set(uid, (p.data()?.displayName as string) ?? "Alguien");
    }
    return nameCache.get(uid)!;
  };

  const groups = await db.collection("groups").get();
  for (const g of groups.docs) {
    if (test && groupsWithNews.length >= 3) break;
    const events = (await g.ref.collection("events").get()).docs
      .map((e) => e.data())
      .filter((e) => {
        const at = toDate(e.createdAt);
        return (test || !e.backfilled) && at && at >= start && at < end;
      })
      .slice(-3)
      .sort((a, b) => (toDate(a.createdAt)!.getTime() - toDate(b.createdAt)!.getTime()));
    if (!events.length) continue;

    const group = g.data();
    groupsWithNews.push(group.name);

    // Lo que ha pasado
    const lines: Array<{ name: string; diedAt: string; owners: string[] }> = [];
    for (const e of events) {
      lines.push({
        name: e.name,
        diedAt: fmt(e.diedAt),
        owners: await Promise.all(((e.owners as string[]) ?? []).map(nameOf)),
      });
    }

    // Clasificación de la temporada de esas muertes
    const season = Math.max(...events.map((e) => e.season as number));
    let table: Array<{ uid: string; points: number }> = [];
    const archive = await g.ref.collection("seasons").doc(String(season)).get();
    if (archive.exists) {
      table = (archive.data()!.standings ?? []).map((s: { uid: string; points: number }) => s);
    } else {
      const members = await g.ref.collection("members").get();
      table = members.docs
        .filter((m) => (m.data().betCount ?? 0) > 0)
        .map((m) => ({ uid: m.id, points: m.data().points ?? 0 }));
    }
    table.sort((a, b) => b.points - a.points);
    const top = await Promise.all(
      table.slice(0, 5).map(async (t) => ({ name: await nameOf(t.uid), points: t.points }))
    );

    const url = trackedUrl(baseUrl, `/dashboard/${g.id}`, "monthly");
    const subject =
      (test ? "[Prueba] " : "") +
      `💀 ${lines.length === 1 ? "Novedades" : `${lines.length} novedades`} en «${group.name}»`;
    const html = `<!doctype html><html><body style="margin:0;background:#f4f0e6;padding:24px;font-family:Georgia,'Times New Roman',serif;color:#1c1a17">
<div style="max-width:520px;margin:0 auto;background:#fbf9f4;border:3px double #1c1a17;padding:28px">
<p style="font:11px/1.4 monospace;letter-spacing:.15em;text-transform:uppercase;color:#6b6358;margin:0">La Necroporra · ${monthName}</p>
<h1 style="font-size:28px;line-height:1.1;margin:8px 0 16px">${esc(group.name)}</h1>
${lines
  .map(
    (l) => `<div style="border-top:1px solid #1c1a17;padding:12px 0">
<p style="font-size:20px;font-weight:bold;margin:0">† ${esc(l.name)}</p>
<p style="font-family:Arial,sans-serif;font-size:14px;color:#6b6358;margin:4px 0 0">${l.diedAt ? `Falleció el ${l.diedAt}. ` : ""}+1 para ${esc(l.owners.join(", "))}</p>
</div>`
  )
  .join("")}
<h2 style="font-size:18px;margin:20px 0 8px;border-top:3px double #1c1a17;padding-top:12px">Clasificación ${season}</h2>
<table style="width:100%;font-family:Arial,sans-serif;font-size:14px;border-collapse:collapse">
${top.map((t, i) => `<tr><td style="padding:4px 0;color:#6b6358">${i + 1}</td><td>${esc(t.name)}</td><td style="text-align:right;font-weight:bold">${t.points}</td></tr>`).join("")}
</table>
<p style="margin:24px 0 0"><a href="${url}" style="display:inline-block;background:#1c1a17;color:#f4f0e6;padding:12px 20px;text-decoration:none;font-family:Arial,sans-serif;font-weight:bold">Ver el grupo</a></p>
<p style="font-family:Arial,sans-serif;font-size:11px;color:#6b6358;margin-top:24px">Recibes este resumen porque juegas en este grupo y alguien sumó puntos en ${monthName}. <a href="__BAJA__" style="color:#6b6358">No quiero este resumen</a> · <a href="${baseUrl}/profile" style="color:#6b6358">Elegir qué emails recibir</a> · <a href="${baseUrl}/legal" style="color:#6b6358">Privacidad</a></p>
</div></body></html>`;
    const text =
      `${group.name} — ${monthName}\n\n` +
      lines.map((l) => `† ${l.name}${l.diedAt ? ` (${l.diedAt})` : ""}: +1 para ${l.owners.join(", ")}`).join("\n") +
      `\n\nClasificación ${season}:\n` +
      top.map((t, i) => `${i + 1}. ${t.name} — ${t.points}`).join("\n") +
      `\n\nVer el grupo: ${url}\nNo quiero este resumen: __BAJA__`;

    // Cada destinatario lleva su propio enlace de baja firmado
    const personal = (uid: string, to: string): EmailMessage => ({
      to,
      subject,
      html: html.replace("__BAJA__", unsubscribeUrl(baseUrl, uid, "monthly")),
      text: text.replace("__BAJA__", unsubscribeUrl(baseUrl, uid, "monthly")),
      headers: unsubscribeHeaders(baseUrl, uid, "monthly"),
    });

    if (test) {
      messages.push(personal(opts.testUid ?? "test", test));
      log(`✉️  [prueba] ${group.name}: ${lines.length} esquelas → ${test}`);
      continue;
    }

    const members = await g.ref.collection("members").get();
    for (const m of members.docs) {
      const u = (await db.collection("users").doc(m.id).get()).data();
      if (!wantsEmail(u, "monthly")) continue;
      messages.push(personal(m.id, u!.email));
    }
    log(`✉️  ${group.name}: ${lines.length} novedades → ${members.size} miembros`);
  }

  return { messages, groups: groupsWithNews };
}

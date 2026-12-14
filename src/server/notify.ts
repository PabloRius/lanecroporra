/**
 * Emails que salen del proceso diario:
 *
 * 1. deaths    — al confirmarse un fallecimiento, a los miembros de los grupos
 *                donde alguien lo llevaba en la lista (un email por persona,
 *                aunque haya varios grupos o varias muertes).
 * 2. reminders — 7 días y 1 día antes del cierre, a quien tiene la lista vacía
 *                o a medias. Cada aviso se manda una vez por grupo y temporada
 *                (groups/{id}.remindersSent).
 * 3. season    — mientras las listas están abiertas (1 dic – 20 ene), a quien
 *                no juega todavía esa temporada. Una vez por usuario y temporada
 *                (users/{uid}.seasonInviteSent) y con tope diario.
 *
 * Todos respetan las preferencias (lib/email-prefs) y llevan su enlace de baja.
 * Los tres salen también como aviso push a quien tenga algún dispositivo
 * suscrito y no los haya desactivado (preferencias de push aparte).
 * Sin imports con alias: también se ejecuta con `node` en los tests.
 */
import type { Firestore } from "firebase-admin/firestore";
import { wantsEmail, wantsPush, type EmailKind, type PushKind } from "../lib/email-prefs.ts";
import { effectiveStatus, seasonFromDeadline } from "../lib/season.ts";
import { sendEmails, type EmailMessage } from "./email.ts";
import { emailLayout, esc, fmtDay, unsubscribeFooter } from "./email-layout.ts";
import { sendPushes, subscriptionsByUid, type PushNote, type PushSub } from "./push.ts";
import { pushMuteUrl, trackedUrl, unsubscribeHeaders, unsubscribeUrl } from "./unsubscribe.ts";

const DAY = 86400_000;
/** "Una semana antes": se manda el primer día que falten 8 días o menos */
const WEEK_STAGE_MS = 8 * DAY;
/** "Un día antes": el primer día que falten 36 horas o menos */
const DAY_STAGE_MS = 36 * 3600_000;
export const SEASON_INVITE_DAILY_CAP = Number(process.env.SEASON_EMAIL_DAILY_CAP || 60);

export type DeathNotice = {
  groupId: string;
  groupName: string;
  season: number;
  name: string;
  age?: number | null;
  diedAt?: string | null;
  owners: string[];
};

export type NotifyOptions = {
  now?: Date;
  baseUrl?: string;
  dryRun?: boolean;
  log?: (m: string) => void;
  /** fallecimientos confirmados hoy (de runDaily) */
  deaths?: DeathNotice[];
  /** para tests: sustituye el envío */
  send?: (messages: EmailMessage[]) => Promise<number>;
  /** para tests: dispositivos suscritos y envío de push */
  pushSubs?: Map<string, PushSub[]>;
  sendPush?: (notes: PushNote[]) => Promise<number>;
  seasonCap?: number;
};

export type NotifySummary = {
  deaths: number;
  reminders: number;
  remindedGroups: string[];
  season: number;
  pushes: number;
  messages: EmailMessage[];
  pushNotes: PushNote[];
};

function toDate(v: unknown): Date | null {
  if (!v) return null;
  if (v instanceof Date) return v;
  if (typeof (v as { toDate?: unknown }).toDate === "function") return (v as { toDate: () => Date }).toDate();
  const d = new Date(v as string);
  return isNaN(d.getTime()) ? null : d;
}

type UserRow = { uid: string; data: Record<string, unknown> };

export async function runNotifications(db: Firestore, opts: NotifyOptions = {}): Promise<NotifySummary> {
  const now = opts.now ?? new Date();
  const baseUrl = opts.baseUrl ?? "https://lanecroporra.com";
  const log = opts.log ?? (() => {});
  const dryRun = !!opts.dryRun;
  const send = opts.send ?? ((m: EmailMessage[]) => sendEmails(m, log));
  const summary: NotifySummary = { deaths: 0, reminders: 0, remindedGroups: [], season: 0, pushes: 0, messages: [], pushNotes: [] };
  const subsByUid = opts.pushSubs ?? (await subscriptionsByUid(db));
  const sendPush = opts.sendPush ?? ((n: PushNote[]) => sendPushes(db, n, subsByUid, { log, now }));

  // ---------------------------------------------------------------- carga
  const groupsSnap = await db.collection("groups").get();
  const groups = await Promise.all(
    groupsSnap.docs.map(async (g) => {
      const d = g.data();
      const [members, lists] = await Promise.all([g.ref.collection("members").get(), g.ref.collection("lists").get()]);
      const deadline = toDate(d.deadline) ?? now;
      const season = typeof d.season === "number" ? d.season : seasonFromDeadline(deadline);
      const status = effectiveStatus({ status: d.status, deadline, season, closedAt: toDate(d.closedAt) }, now);
      const bets = new Map(lists.docs.map((l) => [l.id, (l.data().bets as unknown[] | undefined)?.length ?? 0]));
      return {
        id: g.id,
        ref: g.ref,
        name: (d.name as string) ?? "tu grupo",
        season,
        deadline,
        open: status === "draft",
        maxBets: (d.settings?.maxBets as number) ?? 10,
        remindersSent: (d.remindersSent ?? null) as { season: number; stages: string[] } | null,
        members: members.docs.map((m) => m.id),
        bets,
      };
    })
  );
  const userCache = new Map<string, Promise<UserRow | null>>();
  const getUser = (uid: string) => {
    if (!userCache.has(uid)) {
      userCache.set(
        uid,
        db.collection("users").doc(uid).get().then((s) => (s.exists ? { uid, data: s.data()! } : null))
      );
    }
    return userCache.get(uid)!;
  };
  const nameCache = new Map<string, Promise<string>>();
  const nameOf = (uid: string) => {
    if (!nameCache.has(uid)) {
      nameCache.set(uid, db.collection("profiles").doc(uid).get().then((p) => (p.data()?.displayName as string) ?? "Alguien"));
    }
    return nameCache.get(uid)!;
  };
  const personal = (u: UserRow, kind: EmailKind, subject: string, build: (bajaUrl: string) => { html: string; text: string }): EmailMessage => {
    const baja = unsubscribeUrl(baseUrl, u.uid, kind);
    return { to: u.data.email as string, subject, ...build(baja), headers: unsubscribeHeaders(baseUrl, u.uid, kind) };
  };

  const messages: EmailMessage[] = [];
  const pushes: PushNote[] = [];
  const canPush = (u: UserRow | null, kind: PushKind) => !!u && (subsByUid.get(u.uid)?.length ?? 0) > 0 && wantsPush(u.data, kind);
  const pushUrl = (path: string, campaign: string) => trackedUrl(baseUrl, path, campaign, "push");
  const note = (u: UserRow, kind: PushKind, n: Omit<PushNote, "uid" | "kind" | "mute">) =>
    pushes.push({ uid: u.uid, kind, mute: pushMuteUrl(baseUrl, u.uid, kind), ...n });

  // ---------------------------------------------------------- 1. fallecimientos
  const deaths = opts.deaths ?? [];
  if (deaths.length) {
    const byUser = new Map<string, DeathNotice[]>();
    for (const d of deaths) {
      const g = groups.find((x) => x.id === d.groupId);
      for (const uid of g?.members ?? d.owners) {
        if (!byUser.has(uid)) byUser.set(uid, []);
        byUser.get(uid)!.push(d);
      }
    }
    for (const [uid, list] of byUser) {
      const u = await getUser(uid);
      const byEmail = wantsEmail(u?.data, "deaths");
      const byPush = canPush(u, "deaths");
      if (!byEmail && !byPush) continue;
      const items = await Promise.all(
        list.map(async (d) => ({ ...d, ownerNames: await Promise.all(d.owners.map(nameOf)), mine: d.owners.includes(uid) }))
      );
      const distinct = [...new Set(items.map((i) => i.name))];
      const mine = items.filter((i) => i.mine);
      const subject =
        distinct.length === 1
          ? `† ${distinct[0]}${mine.length ? ": +1 para ti" : ` · novedades en «${items[0].groupName}»`}`
          : `† ${distinct.length} fallecimientos en tus grupos${mine.length ? " (y sumas puntos)" : ""}`;
      const groupUrl = (gid: string) => trackedUrl(baseUrl, `/dashboard/${gid}`, "death");
      if (byPush) {
        const first = items[0];
        const only = distinct.length === 1;
        note(u!, "deaths", {
          title: only ? `† ${distinct[0]}` : `† ${distinct.length} fallecimientos en tus grupos`,
          body: only
            ? `${first.mine ? "+1 para ti" : `+1 para ${first.ownerNames.join(", ")}`} en «${first.groupName}»${items.length > 1 ? ` y ${items.length - 1} grupo(s) más` : ""}.`
            : `${distinct.slice(0, 3).join(", ")}${distinct.length > 3 ? "…" : ""}.${mine.length ? " Sumas puntos." : ""}`,
          url: pushUrl(`/dashboard/${(mine[0] ?? first).groupId}`, "death"),
          tag: `death-${(mine[0] ?? first).groupId}`,
        });
      }
      if (byEmail) messages.push(
        personal(u!, "deaths", subject, (baja) => ({
          html: emailLayout({
            kicker: "La Necroporra · Esquela",
            title: mine.length ? "Has sumado puntos" : distinct.length === 1 ? `Ha muerto ${distinct[0]}` : "Ha habido bajas",
            body: items
              .map(
                (i) => `<div style="border-top:1px solid #1c1a17;padding:12px 0">
<p style="font-family:Georgia,serif;font-size:20px;font-weight:bold;margin:0">† ${esc(i.name)}${i.age ? ` <span style="font-weight:normal;font-size:15px;color:#6b6358">(${i.age} años)</span>` : ""}</p>
<p style="margin:4px 0 0;color:#6b6358">${i.diedAt ? `Falleció el ${esc(fmtDay(i.diedAt, true))}. ` : ""}${
                  i.mine ? `<strong style="color:#1c1a17">+1 para ti</strong>${i.ownerNames.length > 1 ? ` y ${esc(i.ownerNames.filter((_, k) => i.owners[k] !== uid).join(", "))}` : ""}` : `+1 para ${esc(i.ownerNames.join(", "))}`
                } en <a href="${groupUrl(i.groupId)}" style="color:#1c1a17">«${esc(i.groupName)}»</a>.</p>
</div>`
              )
              .join(""),
            cta: { label: "Ver la clasificación", url: groupUrl(items[0].groupId) },
            footer: unsubscribeFooter("Te escribimos porque juegas en un grupo donde alguien lo llevaba en la lista.", baja, baseUrl),
          }),
          text:
            items
              .map((i) => `† ${i.name}${i.diedAt ? ` (${fmtDay(i.diedAt, true)})` : ""}: +1 para ${i.mine ? "ti" : i.ownerNames.join(", ")} en «${i.groupName}»`)
              .join("\n") + `\n\nVer la clasificación: ${groupUrl(items[0].groupId)}\n\nNo quiero estos emails: ${baja}`,
        }))
      );
      if (byEmail) summary.deaths += 1;
    }
    log(`✉️  Fallecimientos: ${summary.deaths} email(s)`);
  }

  // ---------------------------------------------------------- 2. recordatorios de cierre
  type Pending = { group: (typeof groups)[number]; stage: "7" | "1"; have: number };
  const reminderByUser = new Map<string, Pending[]>();
  const stagedGroups: Array<{ group: (typeof groups)[number]; stage: "7" | "1" }> = [];
  for (const g of groups) {
    if (!g.open) continue;
    const left = g.deadline.getTime() - now.getTime();
    if (left <= 0 || left > WEEK_STAGE_MS) continue;
    const stage: "7" | "1" = left <= DAY_STAGE_MS ? "1" : "7";
    const sent = g.remindersSent?.season === g.season ? g.remindersSent.stages : [];
    if (sent.includes(stage)) continue;
    stagedGroups.push({ group: g, stage });
    for (const uid of g.members) {
      const have = g.bets.get(uid) ?? 0;
      if (have >= g.maxBets) continue;
      if (!reminderByUser.has(uid)) reminderByUser.set(uid, []);
      reminderByUser.get(uid)!.push({ group: g, stage, have });
    }
  }
  for (const [uid, list] of reminderByUser) {
    const u = await getUser(uid);
    const byEmail = wantsEmail(u?.data, "reminders");
    const byPush = canPush(u, "reminders");
    if (!byEmail && !byPush) continue;
    const soonest = list.reduce((a, b) => (a.group.deadline <= b.group.deadline ? a : b));
    const when = soonest.stage === "1" ? "mañana" : `el ${fmtDay(soonest.group.deadline)}`;
    const subject =
      list.length === 1
        ? `⏳ «${soonest.group.name}» cierra las listas ${when}`
        : `⏳ ${list.length} de tus grupos cierran las listas pronto`;
    const editUrl = (gid: string) => trackedUrl(baseUrl, `/dashboard/${gid}/edit-list`, `reminder-${soonest.stage}`);
    const status = (p: Pending) =>
      p.have === 0 ? "tu lista está vacía" : `llevas ${p.have} de ${p.group.maxBets} famosos`;
    if (byPush) {
      const st = status(soonest);
      note(u!, "reminders", {
        title: list.length === 1 ? `⏳ «${soonest.group.name}» cierra ${when}` : `⏳ ${list.length} grupos cierran pronto`,
        body: `${st.charAt(0).toUpperCase()}${st.slice(1)}. Después del cierre no se puede cambiar.`,
        url: pushUrl(`/dashboard/${soonest.group.id}/edit-list`, `reminder-${soonest.stage}`),
        tag: `reminder-${soonest.group.id}`,
      });
    }
    if (byEmail) messages.push(
      personal(u!, "reminders", subject, (baja) => ({
        html: emailLayout({
          kicker: "La Necroporra · Cierre de listas",
          title: soonest.stage === "1" ? "Último día para tu lista" : "Queda una semana para cerrar las listas",
          body:
            list
              .map(
                (p) => `<div style="border-top:1px solid #1c1a17;padding:12px 0">
<p style="font-family:Georgia,serif;font-size:18px;font-weight:bold;margin:0">${esc(p.group.name)}</p>
<p style="margin:4px 0 0;color:#6b6358">Cierra el ${esc(fmtDay(p.group.deadline))} y ${esc(status(p))}. <a href="${editUrl(p.group.id)}" style="color:#1c1a17">Completar</a></p>
</div>`
              )
              .join("") +
            `<p style="margin:16px 0 0">Después del cierre no se puede entrar ni cambiar nada hasta la próxima temporada. Con la lista a medias también juegas, pero con menos opciones.</p>`,
          cta: { label: "Completar mi lista", url: editUrl(soonest.group.id) },
          footer: unsubscribeFooter("Te avisamos porque tu lista no está completa.", baja, baseUrl),
        }),
        text:
          list.map((p) => `${p.group.name}: cierra el ${fmtDay(p.group.deadline)} y ${status(p)}. ${editUrl(p.group.id)}`).join("\n") +
          `\n\nNo quiero estos recordatorios: ${baja}`,
      }))
    );
    if (byEmail) summary.reminders += 1;
  }
  if (stagedGroups.length) log(`✉️  Recordatorios de cierre: ${summary.reminders} email(s) (${stagedGroups.length} grupo(s))`);

  // ---------------------------------------------------------- 3. nueva temporada
  const madrid = new Date(now.toLocaleString("en-US", { timeZone: "Europe/Madrid" }));
  const inWindow = madrid.getMonth() === 11 || (madrid.getMonth() === 0 && madrid.getDate() <= 20);
  const targetSeason = madrid.getMonth() === 11 ? madrid.getFullYear() + 1 : madrid.getFullYear();
  const seasonSent: string[] = [];
  if (inWindow) {
    const playing = new Set(groups.filter((g) => g.open && g.season === targetSeason).flatMap((g) => g.members));
    const usersSnap = await db.collection("users").get();
    const cap = opts.seasonCap ?? SEASON_INVITE_DAILY_CAP;
    const candidates = usersSnap.docs
      .filter((d) => !playing.has(d.id))
      .filter((d) => d.data().seasonInviteSent !== targetSeason)
      .filter((d) => {
        const created = toDate(d.data().createdAt);
        return !created || now.getTime() - created.getTime() > 2 * DAY; // a los recién llegados no
      })
      .filter((d) => wantsEmail(d.data(), "season") || canPush({ uid: d.id, data: d.data() }, "season"))
      .sort((a, b) => (toDate(b.data().createdAt)?.getTime() ?? 0) - (toDate(a.data().createdAt)?.getTime() ?? 0))
      .slice(0, cap);
    for (const d of candidates) {
      const u = { uid: d.id, data: d.data() };
      const createUrl = trackedUrl(baseUrl, "/dashboard/create-group", "season");
      const homeUrl = trackedUrl(baseUrl, "/dashboard", "season");
      const first = String(u.data.displayName ?? "").split(" ")[0];
      if (canPush(u, "season")) {
        note(u, "season", {
          title: `Temporada ${targetSeason} abierta 💀`,
          body: "Monta tu grupo, elige a tus famosos y pásale el enlace a tus amigos.",
          url: pushUrl("/dashboard/create-group", "season"),
          tag: `season-${targetSeason}`,
        });
      }
      if (wantsEmail(u.data, "season")) messages.push(
        personal(u, "season", `La temporada ${targetSeason} ya está abierta 💀`, (baja) => ({
          html: emailLayout({
            kicker: `La Necroporra · Temporada ${targetSeason}`,
            title: `${first ? `${first}, l` : "L"}as listas de ${targetSeason} están abiertas`,
            body: `<p style="margin:0">Cada grupo elige su fecha de cierre entre el 1 de enero y el 1 de febrero, así que todavía estás a tiempo.</p>
<p>Monta un grupo, elige a tus famosos y manda el enlace a tus amigos. Si alguien ya te ha invitado, abre su enlace y entrarás directamente.</p>
<p style="margin-bottom:0"><a href="${homeUrl}" style="color:#1c1a17">Ver mis grupos</a></p>`,
            cta: { label: "Crear un grupo", url: createUrl },
            footer: unsubscribeFooter("Solo mandamos este aviso una vez al año, cuando abren las listas.", baja, baseUrl),
          }),
          text: `Las listas de ${targetSeason} están abiertas. Crea un grupo: ${createUrl}\nVer mis grupos: ${homeUrl}\n\nNo quiero este aviso: ${baja}`,
        }))
      );
      seasonSent.push(d.id);
    }
    summary.season = seasonSent.length;
    if (seasonSent.length) log(`✉️  Nueva temporada ${targetSeason}: ${seasonSent.length} aviso(s) (tope ${cap}/día)`);
  }

  summary.messages = messages;
  summary.pushNotes = pushes;
  summary.remindedGroups = stagedGroups.map((s) => `${s.group.name} (${s.stage === "1" ? "1 día" : "7 días"})`);
  if (dryRun) return summary;

  const sent = messages.length ? await send(messages) : 0;
  const pushed = pushes.length ? await sendPush(pushes) : 0;
  summary.pushes = pushed;
  if ((messages.length || pushes.length) && sent === 0 && pushed === 0) {
    log("⚠️  No salió ningún email ni aviso; se reintentará mañana");
    return summary;
  }
  // (sin nadie a quien avisar, el aviso de ese grupo también queda "hecho")
  await markReminders();
  const batch = db.batch();
  for (const uid of seasonSent) batch.update(db.collection("users").doc(uid), { seasonInviteSent: targetSeason });
  await batch.commit();
  return summary;

  async function markReminders() {
    for (const { group, stage } of stagedGroups) {
      const prev = group.remindersSent?.season === group.season ? group.remindersSent.stages : [];
      await group.ref.update({ remindersSent: { season: group.season, stages: [...new Set([...prev, stage])] } });
    }
  }
}


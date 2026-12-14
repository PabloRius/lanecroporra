/**
 * Moderación de nombres de grupo.
 *
 * 1. warn: el admin avisa al creador. Se guarda en
 *    - groups/{id}.moderation = { status: "warned", reason, warnedAt, deadline, originalName, ... }
 *    - users/{creador}.moderationNotices.{groupId} = { groupName, reason, deadline } (lo ve en la app)
 *    y le llega un email (y un aviso push si los tiene activados).
 * 2. El proceso diario avisa a los admins cuando el creador cambia el nombre y
 *    cuando vence el plazo, para que no se olvide revisar y aplicar la sanción.
 * 3. resolve: se retira el aviso (nombre corregido o falsa alarma).
 *    sanction: se borra el grupo y el creador no puede crear grupos nuevos
 *    (bans/{email}: así no se lo salta borrando la cuenta y volviendo a entrar).
 *    unban: se levanta el bloqueo.
 *
 * Sin imports con alias: también lo usan los tests con `node`.
 */
import { FieldValue, type DocumentReference, type Firestore } from "firebase-admin/firestore";
import { sendEmails, type EmailMessage } from "./email.ts";
import { emailLayout, esc, fmtDay } from "./email-layout.ts";
import { sendPushes, subscriptionsByUid, type PushNote } from "./push.ts";

const DAY = 86400_000;
export const DEFAULT_WARN_DAYS = 3;
export const DEFAULT_REASON =
  "El nombre del grupo no está permitido: no aceptamos nombres que hagan apología del nazismo, el fascismo, el odio o la violencia, ni que ofendan a colectivos.";

export class ModerationError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export type Moderation = {
  status: "warned" | "resolved";
  reason: string;
  originalName: string;
  warnedAt: Date;
  deadline: Date;
  warnedBy: string;
  /** el proceso diario ya avisó a los admins del cambio de nombre / del vencimiento */
  renameNotified?: boolean;
  dueNotified?: boolean;
  resolvedAt?: Date;
  resolvedBy?: string;
};

type Deps = {
  now?: Date;
  baseUrl?: string;
  send?: (m: EmailMessage[]) => Promise<number>;
  sendPush?: (n: PushNote[]) => Promise<number>;
  log?: (m: string) => void;
};

function toDate(v: unknown): Date | null {
  if (!v) return null;
  if (v instanceof Date) return v;
  if (typeof (v as { toDate?: unknown }).toDate === "function") return (v as { toDate: () => Date }).toDate();
  const d = new Date(v as string);
  return isNaN(d.getTime()) ? null : d;
}

const banId = (email: string) => email.trim().toLowerCase();

async function pushTo(db: Firestore, notes: PushNote[], deps: Deps) {
  if (!notes.length) return 0;
  if (deps.sendPush) return deps.sendPush(notes);
  const subs = await subscriptionsByUid(db);
  return sendPushes(db, notes, subs, { log: deps.log });
}

/** Avisa al creador: tiene `days` días para cambiar el nombre. */
export async function warnGroup(
  db: Firestore,
  input: { groupId: string; reason?: string; days?: number; by: string },
  deps: Deps = {}
) {
  const now = deps.now ?? new Date();
  const baseUrl = deps.baseUrl ?? "https://www.lanecroporra.com";
  const ref = db.collection("groups").doc(input.groupId);
  const snap = await ref.get();
  if (!snap.exists) throw new ModerationError("El grupo no existe.", 404);
  const g = snap.data()!;
  const days = Math.min(14, Math.max(1, Math.round(input.days ?? DEFAULT_WARN_DAYS)));
  const reason = (input.reason ?? "").trim().slice(0, 500) || DEFAULT_REASON;
  const deadline = new Date(now.getTime() + days * DAY);
  const moderation: Moderation = {
    status: "warned",
    reason,
    originalName: g.name,
    warnedAt: now,
    deadline,
    warnedBy: input.by,
  };
  await ref.update({ moderation });

  const creatorRef = db.collection("users").doc(g.creatorId);
  const creator = await creatorRef.get();
  if (creator.exists) {
    await creatorRef.update({
      [`moderationNotices.${input.groupId}`]: { groupName: g.name, reason, deadline, warnedAt: now },
    });
  }

  const editUrl = `${baseUrl}/dashboard/${input.groupId}`;
  const when = `${fmtDay(deadline, true)} a las ${deadline.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Madrid" })}`;
  const email = creator.data()?.email as string | undefined;
  let emailed = 0;
  if (email) {
    const send = deps.send ?? ((m: EmailMessage[]) => sendEmails(m, deps.log));
    emailed = await send([
      {
        to: email,
        subject: `⚠️ Tienes que cambiar el nombre de tu grupo «${g.name}»`,
        html: emailLayout({
          kicker: "La Necroporra · Aviso importante",
          title: "Cambia el nombre de tu grupo",
          body: `<p style="margin:0">Hola. Hemos revisado tu grupo <strong>«${esc(g.name)}»</strong>.</p>
<p>${esc(reason)}</p>
<p>Tienes hasta el <strong>${esc(when)}</strong> para cambiarle el nombre (en el grupo, botón de ajustes). Si no lo cambias, <strong>borraremos el grupo</strong> y tu cuenta <strong>no podrá crear grupos nuevos</strong>.</p>
<p style="margin-bottom:0">Si crees que es un error, contesta a este email.</p>`,
          cta: { label: "Cambiar el nombre", url: editUrl },
          footer: "Este es un aviso sobre tu cuenta: te lo mandamos aunque tengas los emails desactivados.",
        }),
        text: `Tu grupo «${g.name}»: ${reason}\n\nTienes hasta el ${when} para cambiarle el nombre. Si no, borraremos el grupo y tu cuenta no podrá crear grupos nuevos.\n\n${editUrl}\n\nSi crees que es un error, contesta a este email.`,
      },
    ]);
  }
  const pushed = await pushTo(
    db,
    [{ uid: g.creatorId, kind: "reminders", title: `⚠️ Cambia el nombre de «${g.name}»`, body: `Tienes hasta el ${fmtDay(deadline)} o borraremos el grupo.`, url: editUrl, tag: `mod-${input.groupId}` }],
    deps
  ).catch(() => 0);
  return { deadline, emailed, pushed, creatorId: g.creatorId as string };
}

/** Retira el aviso (ya está bien o era una falsa alarma). */
export async function resolveGroup(db: Firestore, input: { groupId: string; by: string }, deps: Deps = {}) {
  const now = deps.now ?? new Date();
  const ref = db.collection("groups").doc(input.groupId);
  const snap = await ref.get();
  if (!snap.exists) throw new ModerationError("El grupo no existe.", 404);
  const g = snap.data()!;
  if (!g.moderation) throw new ModerationError("Este grupo no tiene ningún aviso.");
  await ref.update({ "moderation.status": "resolved", "moderation.resolvedAt": now, "moderation.resolvedBy": input.by });
  await db
    .collection("users")
    .doc(g.creatorId)
    .update({ [`moderationNotices.${input.groupId}`]: FieldValue.delete() })
    .catch(() => {});
}

async function deleteDocs(db: Firestore, refs: DocumentReference[]) {
  for (let i = 0; i < refs.length; i += 400) {
    const b = db.batch();
    refs.slice(i, i + 400).forEach((r) => b.delete(r));
    await b.commit();
  }
}

/** Borra el grupo entero y bloquea al creador para crear grupos. */
export async function sanctionGroup(db: Firestore, input: { groupId: string; by: string }, deps: Deps = {}) {
  const now = deps.now ?? new Date();
  const ref = db.collection("groups").doc(input.groupId);
  const snap = await ref.get();
  if (!snap.exists) throw new ModerationError("El grupo no existe.", 404);
  const g = snap.data()!;
  const reason = (g.moderation?.reason as string | undefined) ?? DEFAULT_REASON;

  const subs = await Promise.all(["members", "lists", "events", "seasons"].map((c) => ref.collection(c).get()));
  const memberIds = subs[0].docs.map((d) => d.id);
  const refs = subs.flatMap((s) => s.docs.map((d) => d.ref));
  if (g.inviteLink) refs.push(db.collection("invites").doc(g.inviteLink));
  refs.push(ref);
  await deleteDocs(db, refs);

  // Que desaparezca de la barra lateral de todos
  for (const uid of memberIds) {
    await db.collection("users").doc(uid).update({ groups: FieldValue.arrayRemove(input.groupId) }).catch(() => {});
  }

  const creatorRef = db.collection("users").doc(g.creatorId);
  const creator = await creatorRef.get();
  const email = creator.data()?.email as string | undefined;
  const ban = { reason, groupName: g.name, at: now, by: input.by };
  if (creator.exists) {
    await creatorRef.update({
      groupBan: ban,
      [`moderationNotices.${input.groupId}`]: FieldValue.delete(),
      createdGroupsCount: Math.max(0, (creator.data()?.createdGroupsCount ?? 1) - 1),
    });
  }
  if (email) {
    await db.collection("bans").doc(banId(email)).set({ ...ban, uid: g.creatorId, email: banId(email) });
    const send = deps.send ?? ((m: EmailMessage[]) => sendEmails(m, deps.log));
    await send([
      {
        to: email,
        subject: `Hemos borrado tu grupo «${g.name}»`,
        html: emailLayout({
          kicker: "La Necroporra · Aviso importante",
          title: "Grupo borrado",
          body: `<p style="margin:0">No cambiaste el nombre de tu grupo <strong>«${esc(g.name)}»</strong> en el plazo que te dimos, así que lo hemos borrado.</p>
<p>${esc(reason)}</p>
<p style="margin-bottom:0">Tu cuenta ya no puede crear grupos nuevos. Si crees que es un error, contesta a este email.</p>`,
          footer: "Este es un aviso sobre tu cuenta: te lo mandamos aunque tengas los emails desactivados.",
        }),
        text: `Hemos borrado tu grupo «${g.name}» porque no cambiaste el nombre a tiempo. ${reason}\n\nTu cuenta ya no puede crear grupos nuevos. Si crees que es un error, contesta a este email.`,
      },
    ]).catch(() => 0);
  }
  return { members: memberIds.length, creatorId: g.creatorId as string, banned: !!email };
}

/** Levanta el bloqueo para crear grupos. */
export async function unbanUser(db: Firestore, uid: string) {
  const ref = db.collection("users").doc(uid);
  const snap = await ref.get();
  if (!snap.exists) throw new ModerationError("El usuario no existe.", 404);
  const email = snap.data()?.email as string | undefined;
  await ref.update({ groupBan: FieldValue.delete() });
  if (email) await db.collection("bans").doc(banId(email)).delete();
}

/** Bloquea a un usuario para crear grupos sin borrar nada (desde la tabla de usuarios). */
export async function banUser(db: Firestore, input: { uid: string; reason?: string; by: string }, deps: Deps = {}) {
  const now = deps.now ?? new Date();
  const ref = db.collection("users").doc(input.uid);
  const snap = await ref.get();
  if (!snap.exists) throw new ModerationError("El usuario no existe.", 404);
  const email = snap.data()?.email as string | undefined;
  const ban = { reason: (input.reason ?? "").trim() || DEFAULT_REASON, groupName: null, at: now, by: input.by };
  await ref.update({ groupBan: ban });
  if (email) await db.collection("bans").doc(banId(email)).set({ ...ban, uid: input.uid, email: banId(email) });
}

/**
 * Proceso diario: avisa a los admins (email y push) cuando un grupo avisado
 * cambia de nombre y cuando le vence el plazo. Cada cosa, una vez.
 */
export async function moderationReminders(db: Firestore, deps: Deps = {}) {
  const now = deps.now ?? new Date();
  const baseUrl = deps.baseUrl ?? "https://www.lanecroporra.com";
  const log = deps.log ?? (() => {});
  const snap = await db.collection("groups").where("moderation.status", "==", "warned").get();
  type Item = { id: string; name: string; original: string; deadline: Date; kind: "renamed" | "due" };
  const items: Item[] = [];
  for (const d of snap.docs) {
    const g = d.data();
    const m = g.moderation;
    const deadline = toDate(m.deadline) ?? now;
    const renamed = g.name !== m.originalName;
    if (renamed && !m.renameNotified) items.push({ id: d.id, name: g.name, original: m.originalName, deadline, kind: "renamed" });
    else if (deadline <= now && !m.dueNotified) items.push({ id: d.id, name: g.name, original: m.originalName, deadline, kind: "due" });
  }
  if (!items.length) return { notified: 0, pending: snap.size };

  const admins = await db.collection("users").where("role", "in", ["admin", "creator"]).get();
  const panel = `${baseUrl}/admin#moderacion`;
  const line = (i: Item) =>
    i.kind === "renamed"
      ? `«${i.original}» ahora se llama «${i.name}»: revisa si vale y retira el aviso.`
      : `Ha vencido el plazo de «${i.original}» y ${i.name === i.original ? "sigue sin cambiar el nombre: toca aplicar la sanción" : `ahora se llama «${i.name}»`}.`;
  const subject = items.some((i) => i.kind === "due")
    ? `🛑 Moderación: ${items.filter((i) => i.kind === "due").length} plazo(s) vencido(s)`
    : `🛑 Moderación: ${items.length} grupo(s) han cambiado el nombre`;
  const messages: EmailMessage[] = admins.docs
    .map((a) => a.data().email as string)
    .filter(Boolean)
    .map((to) => ({
      to,
      subject,
      html: emailLayout({
        kicker: "La Necroporra · Moderación",
        title: "Grupos pendientes de revisar",
        body: items.map((i) => `<p style="margin:0 0 8px">• ${esc(line(i))}</p>`).join(""),
        cta: { label: "Abrir moderación", url: panel },
        footer: "Te llega porque eres admin de La Necroporra.",
      }),
      text: items.map((i) => `- ${line(i)}`).join("\n") + `\n\n${panel}`,
    }));
  const send = deps.send ?? ((m: EmailMessage[]) => sendEmails(m, log));
  const sent = messages.length ? await send(messages) : 0;
  const pushed = await pushTo(
    db,
    admins.docs.map((a) => ({ uid: a.id, kind: "reminders" as const, title: subject, body: items.map(line).join(" "), url: panel, tag: "moderation" })),
    deps
  ).catch(() => 0);
  if (sent || pushed || !messages.length) {
    const b = db.batch();
    for (const i of items) {
      b.update(db.collection("groups").doc(i.id), i.kind === "renamed" ? { "moderation.renameNotified": true } : { "moderation.dueNotified": true });
    }
    await b.commit();
  }
  log(`🛑 Moderación: ${items.length} aviso(s) a admins (${sent} email, ${pushed} push)`);
  return { notified: items.length, pending: snap.size };
}

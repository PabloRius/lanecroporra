import { toDate } from "@/lib/dates";
import { GroupDoc } from "@/models/Group";
import { InviteDoc } from "@/models/Invite";
import { doc, getDoc, writeBatch } from "firebase/firestore";
import { db } from "../firebase/clientApp";
import { getGroupById } from "./groups";
import { resolveUserId } from "./users";

const ALPHABET = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/**
 * Código de invitación corto (14 caracteres sin ambigüedades, ~80 bits de
 * azar). Es el secreto del enlace: más corto que un UUID para que quede bien
 * en WhatsApp, pero imposible de adivinar.
 */
function newInviteCode(length = 14) {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

export function inviteUrl(code: string) {
  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://lanecroporra.com";
  return `${origin}/invite/${code}`;
}

/** Crea un enlace nuevo y revoca el anterior en la misma escritura. */
export async function generateInvite(groupId: string, userId: string) {
  const groupRef = doc(db, "groups", groupId);
  const groupData = (await getDoc(groupRef)).data();
  if (!groupData) throw new Error("Group not found");

  const code = newInviteCode();
  const inviteData: InviteDoc = {
    groupId,
    createdAt: new Date(),
    createdBy: userId,
    createdByName: (await resolveUserId(userId)) ?? "",
    groupName: groupData.name ?? "",
    groupDescription: groupData.description ?? "",
  };

  const batch = writeBatch(db);
  batch.set(doc(db, "invites", code), inviteData);
  if (groupData.inviteLink) batch.delete(doc(db, "invites", groupData.inviteLink));
  batch.update(groupRef, { inviteLink: code });
  await batch.commit();

  return code;
}

/** Lectura pública (no hace falta sesión): sirve para la vista previa. */
export async function resolveInvite(inviteId: string): Promise<InviteDoc | null> {
  const snap = await getDoc(doc(db, "invites", inviteId));
  if (!snap.exists()) return null;
  const data = snap.data();
  return { ...(data as InviteDoc), createdAt: toDate(data.createdAt) ?? new Date() };
}

export async function resolveInviteGroup(
  inviteId: string,
  userId?: string
): Promise<GroupDoc | null> {
  const invite = await resolveInvite(inviteId);
  if (!invite) return null;
  return getGroupById(invite.groupId, userId);
}

/** Para los metadatos del enlace (servidor, sin sesión). */
export async function safeResolveInviteGroup(token: string) {
  try {
    const invite = await resolveInvite(token);
    if (!invite) return null;
    return {
      id: invite.groupId,
      name: invite.groupName || "un grupo",
      description: invite.groupDescription || "",
      invitedBy: invite.createdByName || "",
    };
  } catch (error) {
    console.error("Error en safeResolveInviteGroup:", error);
    return null;
  }
}

import { toDate } from "@/lib/dates";
import { GroupDoc } from "@/models/Group";
import { InviteDoc } from "@/models/Invite";
import { doc, getDoc, writeBatch } from "firebase/firestore";
import { v4 as uuidv4 } from "uuid";
import { db } from "../firebase/clientApp";
import { getGroupById } from "./groups";

/** Crea un enlace nuevo y revoca el anterior en la misma escritura. */
export async function generateInvite(groupId: string, userId: string) {
  const groupRef = doc(db, "groups", groupId);
  const groupData = (await getDoc(groupRef)).data();
  if (!groupData) throw new Error("Group not found");

  const inviteId = uuidv4();
  const inviteData: InviteDoc = {
    groupId,
    createdAt: new Date(),
    createdBy: userId,
    groupName: groupData.name ?? "",
    groupDescription: groupData.description ?? "",
  };

  const batch = writeBatch(db);
  batch.set(doc(db, "invites", inviteId), inviteData);
  if (groupData.inviteLink) {
    batch.delete(doc(db, "invites", groupData.inviteLink));
  }
  batch.update(groupRef, { inviteLink: inviteId });
  await batch.commit();

  return inviteId;
}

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

/**
 * Para los metadatos del enlace (se ejecuta en el servidor sin sesión), así
 * que solo usa la copia pública guardada en la invitación.
 */
export async function safeResolveInviteGroup(token: string) {
  try {
    const invite = await resolveInvite(token);
    if (!invite) return null;
    return {
      id: invite.groupId,
      name: invite.groupName || "un grupo",
      description: invite.groupDescription || "",
    };
  } catch (error) {
    console.error("Error en safeResolveInviteGroup:", error);
    return null;
  }
}

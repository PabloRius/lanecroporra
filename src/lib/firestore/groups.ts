import { toDate } from "@/lib/dates";
import { computePoints, gameStart } from "@/lib/scoring";
import { BetDoc } from "@/models/Bet";
import {
  GroupDoc,
  MemberDoc,
  MembersMap,
  StoredMemberDoc,
  UpdateGroupDoc,
} from "@/models/Group";
import { InviteDoc } from "@/models/Invite";
import { StoredListDoc } from "@/models/List";
import { UserDoc } from "@/models/User";
import {
  arrayRemove,
  arrayUnion,
  collection,
  doc,
  DocumentData,
  DocumentReference,
  getDoc,
  getDocs,
  onSnapshot,
  Timestamp,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { db } from "../firebase/clientApp";
import { removeFromRecord, updateRecord } from "./review-record";
import { resolveUserId } from "./users";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const MAX_BATCH_OPS = 450;

function logEntry(message: string) {
  return { message, timestamp: Timestamp.now() };
}

function mapGroup(id: string, data: DocumentData): GroupDoc {
  return {
    ...(data as GroupDoc),
    id,
    activityLog: data.activityLog ?? [],
    deadline: toDate(data.deadline) ?? new Date(),
    createdAt: toDate(data.createdAt) ?? new Date(0),
    closedAt: toDate(data.closedAt),
    finishedAt: toDate(data.finishedAt),
    winnerIds: data.winnerIds ?? [],
  };
}

/**
 * Monta el miembro que usa la interfaz. Soporta el formato antiguo
 * (members/{uid}.list = { bets, points }) hasta que se ejecute la migración.
 */
function buildMember(
  raw: DocumentData,
  storedList: StoredListDoc | null | undefined,
  hidden: boolean
): MemberDoc {
  const legacyList = raw.list as { bets?: BetDoc[]; points?: number } | undefined;
  const bets = hidden ? [] : storedList?.bets ?? legacyList?.bets ?? [];
  const points =
    typeof raw.points === "number" ? raw.points : legacyList?.points ?? 0;
  const betCount =
    typeof raw.betCount === "number"
      ? raw.betCount
      : storedList?.bets?.length ?? legacyList?.bets?.length ?? 0;

  return {
    role: raw.role,
    joinedAt: toDate(raw.joinedAt) ?? new Date(0),
    inviteId: raw.inviteId,
    points,
    betCount,
    list: { bets, points },
    listHidden: hidden,
  };
}

async function commitInChunks(
  ops: Array<(batch: ReturnType<typeof writeBatch>) => void>
) {
  for (let i = 0; i < ops.length; i += MAX_BATCH_OPS) {
    const batch = writeBatch(db);
    ops.slice(i, i + MAX_BATCH_OPS).forEach((op) => op(batch));
    await batch.commit();
  }
}

async function loadMembers(
  group: GroupDoc,
  viewerId: string,
  viewerIsGlobalAdmin = false
): Promise<MembersMap> {
  const membersSnap = await getDocs(
    collection(db, "groups", group.id, "members")
  );

  const listsVisible = group.status !== "draft" || viewerIsGlobalAdmin;
  const lists: Record<string, StoredListDoc> = {};

  if (listsVisible) {
    const listsSnap = await getDocs(collection(db, "groups", group.id, "lists"));
    listsSnap.forEach((d) => (lists[d.id] = d.data() as StoredListDoc));
  } else {
    const own = await getDoc(doc(db, "groups", group.id, "lists", viewerId));
    if (own.exists()) lists[viewerId] = own.data() as StoredListDoc;
  }

  const members: MembersMap = {};
  membersSnap.forEach((m) => {
    const hidden = !listsVisible && m.id !== viewerId;
    members[m.id] = buildMember(m.data(), lists[m.id], hidden);
  });
  return members;
}

// ---------------------------------------------------------------------------
// Lectura
// ---------------------------------------------------------------------------

/** Solo admins globales. */
export async function getAllGroups(viewerId: string): Promise<GroupDoc[] | null> {
  try {
    const snap = await getDocs(collection(db, "groups"));
    return await Promise.all(
      snap.docs.map(async (d) => {
        const group = mapGroup(d.id, d.data());
        group.members = await loadMembers(group, viewerId, true);
        return group;
      })
    );
  } catch (error) {
    console.error("Error fetching groups: ", error);
    return null;
  }
}

/**
 * Devuelve el grupo. Si `userId` es miembro, incluye `members` (las listas de
 * los demás solo cuando el grupo ya no está en draft).
 */
export async function getGroupById(
  groupId: string,
  userId?: string
): Promise<GroupDoc | null> {
  const groupSnap = await getDoc(doc(db, "groups", groupId));
  if (!groupSnap.exists()) return null;

  const group = mapGroup(groupId, groupSnap.data());

  if (userId) {
    const memberSnap = await getDoc(
      doc(db, "groups", groupId, "members", userId)
    ).catch(() => null);
    if (memberSnap?.exists()) {
      group.members = await loadMembers(group, userId);
    }
  }

  return group;
}

// ---------------------------------------------------------------------------
// Crear / editar / borrar
// ---------------------------------------------------------------------------

export async function createGroup(input: {
  name: string;
  description: string;
  deadline: Date;
  settings: { maxBets: number };
  creatorId: string;
}): Promise<{ groupId: string }> {
  const userRef = doc(db, "users", input.creatorId);
  const userSnap = await getDoc(userRef);
  if (!userSnap.exists()) throw new Error("El usuario no existe");

  const userData = userSnap.data() as UserDoc;
  const isAdmin = userData.role === "admin" || userData.role === "creator";
  const tier = userData.tier || "free";
  const limit = tier === "pro" ? 10 : 1;
  const created = Math.max(0, userData.createdGroupsCount ?? 0);

  if (!isAdmin && created >= limit) {
    throw new Error(
      `Límite alcanzado. Tu plan (${tier}) permite crear un máximo de ${limit} ${
        limit === 1 ? "grupo" : "grupos"
      }.`
    );
  }

  const groupRef = doc(collection(db, "groups"));
  const groupId = groupRef.id;
  const creatorName = (await resolveUserId(input.creatorId)) ?? "Alguien";
  const name = input.name.trim();

  const batch = writeBatch(db);
  batch.set(groupRef, {
    id: groupId,
    creatorId: input.creatorId,
    name,
    description: input.description.trim(),
    status: "draft",
    deadline: input.deadline,
    settings: { maxBets: Math.round(input.settings.maxBets) },
    createdAt: new Date(),
    activityLog: [
      logEntry(`Grupo ${name} creado por ${creatorName}`),
      logEntry(`${creatorName} se unió al grupo`),
    ],
  });
  batch.set(doc(db, "groups", groupId, "members", input.creatorId), {
    role: "admin",
    joinedAt: new Date(),
    points: 0,
    betCount: 0,
  });
  batch.update(userRef, {
    groups: arrayUnion(groupId),
    createdGroupsCount: (userData.createdGroupsCount ?? 0) + 1,
  });
  await batch.commit();

  return { groupId };
}

export async function updateGroup(groupId: string, data: UpdateGroupDoc) {
  const groupRef = doc(db, "groups", groupId);
  const name = data.name.trim();
  const description = data.description.trim();

  await updateDoc(groupRef, {
    name,
    description,
    deadline: data.deadline,
    settings: { maxBets: Math.round(data.settings.maxBets) },
  });

  // Mantener la vista previa pública de la invitación sincronizada
  const groupSnap = await getDoc(groupRef);
  const inviteId = groupSnap.data()?.inviteLink as string | undefined;
  if (inviteId) {
    await updateDoc(doc(db, "invites", inviteId), {
      groupName: name,
      groupDescription: description,
    }).catch((err) => console.warn("No se pudo actualizar la invitación", err));
  }
}

export async function deleteGroup(groupId: string, userId: string) {
  const groupRef = doc(db, "groups", groupId);
  const groupSnap = await getDoc(groupRef);
  if (!groupSnap.exists()) throw new Error("El grupo no existe");

  const group = mapGroup(groupId, groupSnap.data());
  if (group.creatorId !== userId) {
    throw new Error("Solo el creador puede eliminar el grupo.");
  }

  const membersSnap = await getDocs(collection(db, "groups", groupId, "members"));

  // Las listas solo se pueden listar fuera de draft; en draft se borran por id
  const listRefs: DocumentReference[] = membersSnap.docs.map((m) =>
    doc(db, "groups", groupId, "lists", m.id)
  );
  const betsByMember: Record<string, BetDoc[]> = {};
  if (group.status !== "draft") {
    const listsSnap = await getDocs(collection(db, "groups", groupId, "lists"));
    listsSnap.forEach((l) => (betsByMember[l.id] = (l.data() as StoredListDoc).bets ?? []));
  } else {
    const own = await getDoc(doc(db, "groups", groupId, "lists", userId));
    if (own.exists()) betsByMember[userId] = (own.data() as StoredListDoc).bets ?? [];
  }
  membersSnap.forEach((m) => {
    const legacy = m.data().list?.bets as BetDoc[] | undefined;
    if (!betsByMember[m.id] && legacy) betsByMember[m.id] = legacy;
  });

  // 1) Limpieza del índice global (mientras aún somos admin del grupo)
  await Promise.all(
    Object.entries(betsByMember).flatMap(([memberId, bets]) =>
      bets.map((b) =>
        removeFromRecord(b.wikidataId, memberId, groupId).catch(() => undefined)
      )
    )
  );

  // 2) Listas y miembros (menos el creador)
  const ops: Array<(b: ReturnType<typeof writeBatch>) => void> = [];
  listRefs.forEach((ref) => ops.push((b) => b.delete(ref)));
  membersSnap.docs
    .filter((m) => m.id !== userId)
    .forEach((m) => ops.push((b) => b.delete(m.ref)));
  await commitInChunks(ops);

  // 3) Grupo, invitación, miembro creador y contador, todo junto
  const userSnap = await getDoc(doc(db, "users", userId));
  const userData = userSnap.data() as UserDoc | undefined;
  const final = writeBatch(db);
  if (group.inviteLink) final.delete(doc(db, "invites", group.inviteLink));
  final.delete(doc(db, "groups", groupId, "members", userId));
  final.delete(groupRef);
  final.update(doc(db, "users", userId), {
    groups: arrayRemove(groupId),
    createdGroupsCount: Math.max(0, (userData?.createdGroupsCount ?? 1) - 1),
    lastDeletedGroupId: groupId,
  });
  await final.commit();
}

// ---------------------------------------------------------------------------
// Listas
// ---------------------------------------------------------------------------

export async function saveList(
  groupId: string,
  userId: string,
  bets: BetDoc[]
) {
  const groupSnap = await getDoc(doc(db, "groups", groupId));
  if (!groupSnap.exists()) throw new Error("El grupo no existe");
  const group = mapGroup(groupId, groupSnap.data());

  if (group.status !== "draft") {
    throw new Error("Las listas ya están cerradas.");
  }
  if (bets.length > group.settings.maxBets) {
    throw new Error(`Máximo ${group.settings.maxBets} apuestas.`);
  }
  const ids = bets.map((b) => b.wikidataId);
  if (new Set(ids).size !== ids.length) {
    throw new Error("Hay famosos repetidos en la lista.");
  }

  const listRef = doc(db, "groups", groupId, "lists", userId);
  const memberRef = doc(db, "groups", groupId, "members", userId);

  const [listSnap, memberSnap] = await Promise.all([
    getDoc(listRef),
    getDoc(memberRef),
  ]);
  const oldBets: BetDoc[] = listSnap.exists()
    ? (listSnap.data() as StoredListDoc).bets ?? []
    : (memberSnap.data()?.list?.bets as BetDoc[] | undefined) ?? [];

  const oldIds = new Set(oldBets.map((b) => b.wikidataId));
  const newIds = new Set(ids);
  const added = ids.filter((id) => !oldIds.has(id));
  const removed = [...oldIds].filter((id) => !newIds.has(id));

  // Solo guardamos los campos que conocemos (nada de basura del cliente)
  const clean: BetDoc[] = bets.map((b) => ({
    type: b.type || "person",
    name: b.name,
    status: b.status === "deceased" ? "deceased" : "alive",
    wikidataId: b.wikidataId,
    snippet: b.snippet ?? "",
    age: b.age ?? null,
    diedAt: b.diedAt ?? null,
  }));

  const batch = writeBatch(db);
  batch.set(listRef, { bets: clean, updatedAt: new Date() });
  batch.update(memberRef, { betCount: clean.length });
  await batch.commit();

  await Promise.all([
    ...added.map((id) => updateRecord(id, userId, groupId)),
    ...removed.map((id) =>
      removeFromRecord(id, userId, groupId).catch(() => undefined)
    ),
  ]);
}

// ---------------------------------------------------------------------------
// Miembros
// ---------------------------------------------------------------------------

export async function joinGroup(userId: string, inviteId: string) {
  const inviteSnap = await getDoc(doc(db, "invites", inviteId));
  if (!inviteSnap.exists()) throw new Error("La invitación no existe o ha caducado.");
  const invite = inviteSnap.data() as InviteDoc;

  const groupRef = doc(db, "groups", invite.groupId);
  const groupSnap = await getDoc(groupRef);
  if (!groupSnap.exists()) throw new Error("El grupo ya no existe.");
  const group = mapGroup(groupSnap.id, groupSnap.data());

  if (group.inviteLink !== inviteId) {
    throw new Error("Esta invitación ha sido revocada.");
  }
  if (group.status !== "draft") {
    throw new Error("El grupo ya ha empezado, no se admiten nuevos jugadores.");
  }

  const memberRef = doc(db, "groups", invite.groupId, "members", userId);
  const already = await getDoc(memberRef).catch(() => null);
  if (already?.exists()) return { groupId: invite.groupId, alreadyMember: true };

  const name = (await resolveUserId(userId)) ?? "Alguien";

  const batch = writeBatch(db);
  batch.set(memberRef, {
    role: "member",
    joinedAt: new Date(),
    points: 0,
    betCount: 0,
    inviteId,
  });
  batch.update(doc(db, "users", userId), {
    groups: arrayUnion(invite.groupId),
  });
  batch.update(groupRef, {
    activityLog: arrayUnion(logEntry(`${name} se unió al grupo`)),
  });
  await batch.commit();

  return { groupId: invite.groupId, alreadyMember: false };
}

async function removeMemberData(groupId: string, memberId: string, bets: BetDoc[]) {
  await Promise.all(
    bets.map((b) =>
      removeFromRecord(b.wikidataId, memberId, groupId).catch(() => undefined)
    )
  );
}

/** El propio usuario abandona el grupo. */
export async function leaveGroup(userId: string, groupId: string) {
  const groupSnap = await getDoc(doc(db, "groups", groupId));
  if (!groupSnap.exists()) throw new Error("El grupo no existe");
  if (groupSnap.data().creatorId === userId) {
    throw new Error(
      "Como creador, no puedes abandonar el grupo. Debes eliminarlo si quieres salir."
    );
  }

  const listRef = doc(db, "groups", groupId, "lists", userId);
  const listSnap = await getDoc(listRef).catch(() => null);
  const bets = (listSnap?.data() as StoredListDoc | undefined)?.bets ?? [];
  await removeMemberData(groupId, userId, bets);

  const batch = writeBatch(db);
  batch.delete(listRef);
  batch.delete(doc(db, "groups", groupId, "members", userId));
  batch.update(doc(db, "users", userId), { groups: arrayRemove(groupId) });
  await batch.commit();
}

/**
 * Un admin expulsa a un miembro. No podemos tocar el documento privado del
 * expulsado: su barra lateral limpia el grupo sola al no poder leerlo.
 */
export async function kickMember(groupId: string, memberId: string) {
  const groupSnap = await getDoc(doc(db, "groups", groupId));
  if (!groupSnap.exists()) throw new Error("El grupo no existe");
  const group = mapGroup(groupId, groupSnap.data());
  if (group.creatorId === memberId) {
    throw new Error("No se puede expulsar al creador del grupo.");
  }

  const listRef = doc(db, "groups", groupId, "lists", memberId);
  let bets: BetDoc[] = [];
  if (group.status !== "draft") {
    const listSnap = await getDoc(listRef).catch(() => null);
    bets = (listSnap?.data() as StoredListDoc | undefined)?.bets ?? [];
  }
  await removeMemberData(groupId, memberId, bets);

  const name = (await resolveUserId(memberId)) ?? "Un jugador";
  const batch = writeBatch(db);
  batch.delete(listRef);
  batch.delete(doc(db, "groups", groupId, "members", memberId));
  batch.update(doc(db, "groups", groupId), {
    activityLog: arrayUnion(logEntry(`${name} fue expulsado del grupo`)),
  });
  await batch.commit();
}

export async function promoteToAdmin(groupId: string, memberId: string) {
  await updateDoc(doc(db, "groups", groupId, "members", memberId), {
    role: "admin",
  });
}

// ---------------------------------------------------------------------------
// Estado del juego
// ---------------------------------------------------------------------------

/** Recalcula los puntos de todos los miembros a partir de sus listas. */
export async function recomputeGroupPoints(groupId: string) {
  const groupSnap = await getDoc(doc(db, "groups", groupId));
  if (!groupSnap.exists()) return;
  const group = mapGroup(groupId, groupSnap.data());
  if (group.status === "draft") return;

  const [listsSnap, membersSnap] = await Promise.all([
    getDocs(collection(db, "groups", groupId, "lists")),
    getDocs(collection(db, "groups", groupId, "members")),
  ]);
  const start = gameStart(group);
  const lists: Record<string, BetDoc[]> = {};
  listsSnap.forEach((l) => (lists[l.id] = (l.data() as StoredListDoc).bets ?? []));

  const ops: Array<(b: ReturnType<typeof writeBatch>) => void> = [];
  membersSnap.forEach((m) => {
    const data = m.data() as StoredMemberDoc;
    const points = computePoints(lists[m.id] ?? [], start);
    if (data.points !== points) {
      ops.push((b) => b.update(m.ref, { points }));
    }
  });
  await commitInChunks(ops);
}

export async function closeGroupLists(groupId: string) {
  await updateDoc(doc(db, "groups", groupId), {
    status: "activo",
    closedAt: new Date(),
    activityLog: arrayUnion(
      logEntry("Listas cerradas oficialmente. ¡El juego ha comenzado!")
    ),
  });
  await recomputeGroupPoints(groupId);
  return true;
}

/** Cierra la temporada: calcula ganador(es) y marca el grupo como finalizado. */
export async function finalizeGroup(groupId: string) {
  await recomputeGroupPoints(groupId);

  const membersSnap = await getDocs(collection(db, "groups", groupId, "members"));
  let best = 0;
  membersSnap.forEach((m) => (best = Math.max(best, m.data().points ?? 0)));
  const winnerIds =
    best > 0
      ? membersSnap.docs.filter((m) => (m.data().points ?? 0) === best).map((m) => m.id)
      : [];

  const names = await Promise.all(winnerIds.map((id) => resolveUserId(id)));
  const message = winnerIds.length
    ? `🏆 Temporada terminada. ${
        winnerIds.length > 1 ? "Ganadores" : "Ganador"
      }: ${names.map((n) => n ?? "?").join(", ")} con ${best} ${
        best === 1 ? "punto" : "puntos"
      }`
    : "Temporada terminada sin puntos para nadie.";

  await updateDoc(doc(db, "groups", groupId), {
    status: "finalizado",
    finishedAt: new Date(),
    winnerIds,
    activityLog: arrayUnion(logEntry(message)),
  });
}

/**
 * Marca (o desmarca) a un famoso como fallecido en todas las listas del grupo,
 * por wikidataId (antes era por nombre y se mezclaban homónimos).
 */
export async function setBetStatusAcrossGroup(
  groupId: string,
  wikidataId: string,
  status: "alive" | "deceased",
  diedAt: string | null = null
) {
  const groupSnap = await getDoc(doc(db, "groups", groupId));
  if (!groupSnap.exists()) throw new Error("El grupo no existe");
  const group = mapGroup(groupId, groupSnap.data());
  if (group.status === "draft") {
    throw new Error("Las listas son privadas hasta que se cierren.");
  }
  const start = gameStart(group);

  const [listsSnap, membersSnap] = await Promise.all([
    getDocs(collection(db, "groups", groupId, "lists")),
    getDocs(collection(db, "groups", groupId, "members")),
  ]);
  const memberIds = new Set(membersSnap.docs.map((m) => m.id));
  const ops: Array<(b: ReturnType<typeof writeBatch>) => void> = [];
  let name: string | null = null;

  listsSnap.forEach((l) => {
    if (!memberIds.has(l.id)) return; // lista huérfana
    const bets = (l.data() as StoredListDoc).bets ?? [];
    let changed = false;
    const newBets = bets.map((b) => {
      if (b.wikidataId !== wikidataId || b.status === status) return b;
      changed = true;
      name = b.name;
      return {
        ...b,
        status,
        diedAt: status === "deceased" ? diedAt ?? b.diedAt ?? null : null,
      };
    });
    if (!changed) return;
    ops.push((b) => b.update(l.ref, { bets: newBets, updatedAt: new Date() }));
    ops.push((b) =>
      b.update(doc(db, "groups", groupId, "members", l.id), {
        points: computePoints(newBets, start),
      })
    );
  });

  if (!ops.length) return;
  ops.push((b) =>
    b.update(doc(db, "groups", groupId), {
      activityLog: arrayUnion(
        logEntry(
          status === "deceased"
            ? `💀 ${name} ha fallecido`
            : `${name} ha sido marcado de nuevo como vivo`
        )
      ),
    })
  );
  await commitInChunks(ops);
}

export type GroupSummary = GroupDoc & { memberCount: number };

/**
 * Versión ligera para la barra lateral: grupo + nº de miembros, sin listas.
 * Devuelve null si el grupo no existe o ya no eres miembro.
 */
export async function getGroupSummary(
  groupId: string,
  userId: string
): Promise<GroupSummary | null> {
  const groupSnap = await getDoc(doc(db, "groups", groupId));
  if (!groupSnap.exists()) return null;
  const memberSnap = await getDoc(doc(db, "groups", groupId, "members", userId));
  if (!memberSnap.exists()) return null;
  const membersSnap = await getDocs(collection(db, "groups", groupId, "members"));
  return { ...mapGroup(groupId, groupSnap.data()), memberCount: membersSnap.size };
}

/**
 * Avisa (con un pequeño debounce) cuando cambia el grupo o sus miembros, para
 * que la clasificación se actualice sola sin recargar la página.
 */
export function subscribeToGroupChanges(
  groupId: string,
  onChange: () => void
): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let initial = 2; // ignoramos la primera emisión de cada listener
  const fire = () => {
    if (initial > 0) {
      initial -= 1;
      return;
    }
    if (timer) clearTimeout(timer);
    timer = setTimeout(onChange, 300);
  };
  const onError = (err: unknown) =>
    console.warn("Suscripción al grupo cancelada", err);

  const unsubGroup = onSnapshot(doc(db, "groups", groupId), fire, onError);
  const unsubMembers = onSnapshot(
    collection(db, "groups", groupId, "members"),
    fire,
    onError
  );
  return () => {
    if (timer) clearTimeout(timer);
    unsubGroup();
    unsubMembers();
  };
}

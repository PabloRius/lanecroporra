import { toDate } from "@/lib/dates";
import { computePoints } from "@/lib/scoring";
import {
  effectiveStatus,
  gameStart,
  listsOpen,
  seasonDeadlineCap,
  seasonFromDeadline,
  upcomingSeason,
} from "@/lib/season";
import { BetDoc } from "@/models/Bet";
import {
  GroupDoc,
  MemberDoc,
  MembersMap,
  SeasonArchive,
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
  getDoc,
  getDocs,
  onSnapshot,
  Timestamp,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { db } from "../firebase/clientApp";
import { generateInvite } from "./invites";
import { removeFromRecord, updateRecord } from "./review-record";
import { resolveUserId } from "./users";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const MAX_BATCH_OPS = 450;
type Batch = ReturnType<typeof writeBatch>;
type Op = (b: Batch) => void;

function logEntry(message: string) {
  return { message, timestamp: Timestamp.now() };
}

export function mapGroup(id: string, data: DocumentData): GroupDoc {
  const deadline = toDate(data.deadline) ?? new Date();
  return {
    ...(data as GroupDoc),
    id,
    season:
      typeof data.season === "number" ? data.season : seasonFromDeadline(deadline),
    activityLog: data.activityLog ?? [],
    deadline,
    createdAt: toDate(data.createdAt) ?? new Date(0),
    closedAt: toDate(data.closedAt),
    finishedAt: toDate(data.finishedAt),
    winnerIds: data.winnerIds ?? [],
  };
}

function buildMember(
  raw: DocumentData,
  storedList: StoredListDoc | undefined,
  hidden: boolean
): MemberDoc {
  const bets = hidden ? [] : storedList?.bets ?? [];
  const points = typeof raw.points === "number" ? raw.points : 0;
  return {
    role: raw.role,
    joinedAt: toDate(raw.joinedAt) ?? new Date(0),
    inviteId: raw.inviteId,
    points,
    betCount:
      typeof raw.betCount === "number" ? raw.betCount : storedList?.bets?.length ?? 0,
    list: { bets, points },
    listHidden: hidden,
  };
}

async function commitInChunks(ops: Op[]) {
  for (let i = 0; i < ops.length; i += MAX_BATCH_OPS) {
    const batch = writeBatch(db);
    ops.slice(i, i + MAX_BATCH_OPS).forEach((op) => op(batch));
    await batch.commit();
  }
}

async function loadGroupDoc(groupId: string): Promise<GroupDoc> {
  const snap = await getDoc(doc(db, "groups", groupId));
  if (!snap.exists()) throw new Error("El grupo no existe");
  return mapGroup(groupId, snap.data());
}

async function loadMembers(
  group: GroupDoc,
  viewerId: string,
  viewerIsGlobalAdmin = false
): Promise<MembersMap> {
  const membersSnap = await getDocs(collection(db, "groups", group.id, "members"));

  const listsVisible = !listsOpen(group) || viewerIsGlobalAdmin;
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

/** Validación común de la fecha límite (también la comprueban las reglas). */
function assertDeadline(deadline: Date, season: number) {
  if (deadline.getTime() <= Date.now()) {
    throw new Error("La fecha límite tiene que ser futura.");
  }
  if (deadline.getTime() > seasonDeadlineCap(season).getTime()) {
    throw new Error(`La fecha límite no puede pasar del 1 de febrero de ${season}.`);
  }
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
 * Devuelve el grupo. Si `userId` es miembro incluye `members` (las listas de
 * los demás solo cuando las listas ya están cerradas).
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

export type GroupSummary = GroupDoc & { memberCount: number };

/** Versión ligera para la barra lateral. null si ya no eres miembro. */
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

function mapArchive(data: DocumentData): SeasonArchive {
  return {
    ...(data as SeasonArchive),
    closedAt: toDate(data.closedAt),
    finishedAt: toDate(data.finishedAt),
    standings: data.standings ?? [],
    winnerIds: data.winnerIds ?? [],
  };
}

/** Temporadas terminadas del grupo, de la más reciente a la más antigua. */
export async function getSeasonArchives(groupId: string): Promise<SeasonArchive[]> {
  const snap = await getDocs(collection(db, "groups", groupId, "seasons"));
  return snap.docs.map((d) => mapArchive(d.data())).sort((a, b) => b.season - a.season);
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

  const season = upcomingSeason();
  assertDeadline(input.deadline, season);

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
    season,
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

  // El grupo nace con su enlace de invitación listo para compartir
  try {
    await generateInvite(groupId, input.creatorId);
  } catch (err) {
    console.warn("No se pudo crear el enlace de invitación", err);
  }

  return { groupId };
}

export async function updateGroup(groupId: string, data: UpdateGroupDoc) {
  const group = await loadGroupDoc(groupId);
  const name = data.name.trim();
  const description = data.description.trim();
  const open = listsOpen(group);

  const update: Record<string, unknown> = { name, description };
  if (open) {
    if (data.deadline.getTime() !== group.deadline.getTime()) {
      assertDeadline(data.deadline, group.season);
      update.deadline = data.deadline;
      update.season = group.season; // grupos antiguos sin el campo
    }
    update.settings = { maxBets: Math.round(data.settings.maxBets) };
  }
  await updateDoc(doc(db, "groups", groupId), update);

  // Mantener la vista previa pública de la invitación sincronizada
  if (group.inviteLink) {
    await updateDoc(doc(db, "invites", group.inviteLink), {
      groupName: name,
      groupDescription: description,
    }).catch((err) => console.warn("No se pudo actualizar la invitación", err));
  }
}

/** Apuestas de todos los miembros que podemos leer (para limpiar el índice). */
async function readableBets(group: GroupDoc, viewerId: string) {
  const result: Record<string, BetDoc[]> = {};
  if (!listsOpen(group)) {
    const listsSnap = await getDocs(collection(db, "groups", group.id, "lists"));
    listsSnap.forEach((l) => (result[l.id] = (l.data() as StoredListDoc).bets ?? []));
  } else {
    const own = await getDoc(doc(db, "groups", group.id, "lists", viewerId));
    if (own.exists()) result[viewerId] = (own.data() as StoredListDoc).bets ?? [];
  }
  return result;
}

async function cleanRecordIndex(groupId: string, betsByMember: Record<string, BetDoc[]>) {
  await Promise.all(
    Object.entries(betsByMember).flatMap(([memberId, bets]) =>
      bets.map((b) =>
        removeFromRecord(b.wikidataId, memberId, groupId).catch(() => undefined)
      )
    )
  );
}

/**
 * Borra el grupo entero. Lo puede hacer su creador o un admin global
 * (`asGlobalAdmin`), p.ej. para limpiar grupos abandonados.
 */
export async function deleteGroup(
  groupId: string,
  actorId: string,
  { asGlobalAdmin = false } = {}
) {
  const group = await loadGroupDoc(groupId);
  if (group.creatorId !== actorId && !asGlobalAdmin) {
    throw new Error("Solo el creador puede eliminar el grupo.");
  }

  const [membersSnap, seasonsSnap] = await Promise.all([
    getDocs(collection(db, "groups", groupId, "members")),
    getDocs(collection(db, "groups", groupId, "seasons")),
  ]);

  // 1) Índice global (mientras aún tenemos permisos sobre el grupo)
  const bets = asGlobalAdmin
    ? await (async () => {
        const r: Record<string, BetDoc[]> = {};
        const s = await getDocs(collection(db, "groups", groupId, "lists"));
        s.forEach((l) => (r[l.id] = (l.data() as StoredListDoc).bets ?? []));
        return r;
      })()
    : await readableBets(group, actorId);
  await cleanRecordIndex(groupId, bets);

  // 2) Listas y miembros (menos el creador, que va al final)
  const ops: Op[] = [];
  membersSnap.docs.forEach((m) =>
    ops.push((b) => b.delete(doc(db, "groups", groupId, "lists", m.id)))
  );
  membersSnap.docs
    .filter((m) => m.id !== group.creatorId && m.id !== actorId)
    .forEach((m) => ops.push((b) => b.delete(m.ref)));
  await commitInChunks(ops);

  // 3) Grupo, invitación, miembros restantes y contador del creador
  const creatorSnap = await getDoc(doc(db, "users", group.creatorId)).catch(() => null);
  const creatorData = creatorSnap?.data() as UserDoc | undefined;
  const final = writeBatch(db);
  if (group.inviteLink) final.delete(doc(db, "invites", group.inviteLink));
  final.delete(doc(db, "groups", groupId, "members", group.creatorId));
  if (actorId !== group.creatorId) {
    final.delete(doc(db, "groups", groupId, "members", actorId));
  }
  // El historial solo se puede borrar a la vez que el grupo
  seasonsSnap.docs.forEach((s) => final.delete(s.ref));
  final.delete(doc(db, "groups", groupId));
  if (creatorData) {
    final.update(doc(db, "users", group.creatorId), {
      groups: arrayRemove(groupId),
      createdGroupsCount: Math.max(0, (creatorData.createdGroupsCount ?? 1) - 1),
      lastDeletedGroupId: groupId,
    });
  }
  await final.commit();
}

// ---------------------------------------------------------------------------
// Listas
// ---------------------------------------------------------------------------

export async function saveList(groupId: string, userId: string, bets: BetDoc[]) {
  const group = await loadGroupDoc(groupId);

  if (!listsOpen(group)) throw new Error("El plazo para enviar listas ha terminado.");
  if (bets.length > group.settings.maxBets) {
    throw new Error(`Máximo ${group.settings.maxBets} apuestas.`);
  }
  const ids = bets.map((b) => b.wikidataId);
  if (new Set(ids).size !== ids.length) {
    throw new Error("Hay famosos repetidos en la lista.");
  }

  const listRef = doc(db, "groups", groupId, "lists", userId);
  const memberRef = doc(db, "groups", groupId, "members", userId);
  const listSnap = await getDoc(listRef);
  const oldBets: BetDoc[] = listSnap.exists()
    ? (listSnap.data() as StoredListDoc).bets ?? []
    : [];

  const oldIds = new Set(oldBets.map((b) => b.wikidataId));
  const newIds = new Set(ids);
  const added = ids.filter((id) => !oldIds.has(id));
  const removed = [...oldIds].filter((id) => !newIds.has(id));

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
    ...removed.map((id) => removeFromRecord(id, userId, groupId).catch(() => undefined)),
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

  if (group.inviteLink !== inviteId) throw new Error("Esta invitación ha sido revocada.");

  const memberRef = doc(db, "groups", invite.groupId, "members", userId);
  const already = await getDoc(memberRef).catch(() => null);
  if (already?.exists()) return { groupId: invite.groupId, alreadyMember: true };

  if (!listsOpen(group)) {
    throw new Error("El plazo de esta temporada ya ha terminado. Vuelve para la siguiente.");
  }

  const name = (await resolveUserId(userId)) ?? "Alguien";
  const batch = writeBatch(db);
  batch.set(memberRef, {
    role: "member",
    joinedAt: new Date(),
    points: 0,
    betCount: 0,
    inviteId,
  });
  batch.update(doc(db, "users", userId), { groups: arrayUnion(invite.groupId) });
  batch.update(groupRef, {
    activityLog: arrayUnion(logEntry(`${name} se unió al grupo`)),
  });
  await batch.commit();

  return { groupId: invite.groupId, alreadyMember: false };
}

/** El propio usuario abandona el grupo. */
export async function leaveGroup(userId: string, groupId: string) {
  const group = await loadGroupDoc(groupId);
  if (group.creatorId === userId) {
    throw new Error(
      "Como creador, no puedes abandonar el grupo. Debes eliminarlo si quieres salir."
    );
  }

  const listRef = doc(db, "groups", groupId, "lists", userId);
  const listSnap = await getDoc(listRef).catch(() => null);
  await cleanRecordIndex(groupId, {
    [userId]: (listSnap?.data() as StoredListDoc | undefined)?.bets ?? [],
  });

  const batch = writeBatch(db);
  batch.delete(listRef);
  batch.delete(doc(db, "groups", groupId, "members", userId));
  batch.update(doc(db, "users", userId), { groups: arrayRemove(groupId) });
  await batch.commit();
}

/** Un admin expulsa a un miembro (su barra lateral se limpia sola). */
export async function kickMember(groupId: string, memberId: string) {
  const group = await loadGroupDoc(groupId);
  if (group.creatorId === memberId) {
    throw new Error("No se puede expulsar al creador del grupo.");
  }

  const listRef = doc(db, "groups", groupId, "lists", memberId);
  if (!listsOpen(group)) {
    const listSnap = await getDoc(listRef).catch(() => null);
    await cleanRecordIndex(groupId, {
      [memberId]: (listSnap?.data() as StoredListDoc | undefined)?.bets ?? [],
    });
  }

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
  await updateDoc(doc(db, "groups", groupId, "members", memberId), { role: "admin" });
}

// ---------------------------------------------------------------------------
// Estado del juego
// ---------------------------------------------------------------------------

/** Recalcula los puntos de todos los miembros a partir de sus listas. */
export async function recomputeGroupPoints(groupId: string) {
  const group = await loadGroupDoc(groupId);
  if (listsOpen(group)) return;

  const [listsSnap, membersSnap] = await Promise.all([
    getDocs(collection(db, "groups", groupId, "lists")),
    getDocs(collection(db, "groups", groupId, "members")),
  ]);
  const lists: Record<string, BetDoc[]> = {};
  listsSnap.forEach((l) => (lists[l.id] = (l.data() as StoredListDoc).bets ?? []));

  const ops: Op[] = [];
  membersSnap.forEach((m) => {
    const data = m.data() as StoredMemberDoc;
    const points = computePoints(lists[m.id] ?? [], group);
    if (data.points !== points) ops.push((b) => b.update(m.ref, { points }));
  });
  await commitInChunks(ops);
}

/** Cierra las listas antes de la fecha límite (o deja constancia si ya pasó). */
export async function closeGroupLists(groupId: string) {
  const group = await loadGroupDoc(groupId);
  const now = new Date();
  const closedAt = now < group.deadline ? now : group.deadline;
  await updateDoc(doc(db, "groups", groupId), {
    status: "activo",
    closedAt,
    activityLog: arrayUnion(logEntry("Listas cerradas. ¡Empieza la temporada!")),
  });
  await recomputeGroupPoints(groupId);
  return true;
}

/**
 * Cierra la temporada: congela la clasificación en groups/{id}/seasons/{año}
 * y marca el grupo como finalizado. Quien no hizo lista no cuenta.
 */
export async function finalizeGroup(groupId: string) {
  await recomputeGroupPoints(groupId);
  const group = await loadGroupDoc(groupId);

  const [membersSnap, listsSnap] = await Promise.all([
    getDocs(collection(db, "groups", groupId, "members")),
    getDocs(collection(db, "groups", groupId, "lists")),
  ]);
  const lists: Record<string, BetDoc[]> = {};
  listsSnap.forEach((l) => (lists[l.id] = (l.data() as StoredListDoc).bets ?? []));

  const players = membersSnap.docs.filter((m) => (lists[m.id]?.length ?? 0) > 0);
  const names = await Promise.all(players.map((m) => resolveUserId(m.id)));
  const standings = players
    .map((m, i) => ({
      uid: m.id,
      displayName: names[i] ?? "Jugador",
      points: (m.data().points as number) ?? 0,
      bets: lists[m.id],
    }))
    .sort((a, b) => b.points - a.points);

  const best = standings[0]?.points ?? 0;
  const winnerIds = best > 0 ? standings.filter((s) => s.points === best).map((s) => s.uid) : [];
  const winnerNames = standings.filter((s) => winnerIds.includes(s.uid)).map((s) => s.displayName);
  const message = winnerIds.length
    ? `🏆 Temporada ${group.season} terminada. ${
        winnerIds.length > 1 ? "Ganadores" : "Ganador"
      }: ${winnerNames.join(", ")} con ${best} ${best === 1 ? "punto" : "puntos"}`
    : `Temporada ${group.season} terminada sin puntos para nadie.`;

  const finishedAt = new Date();
  const batch = writeBatch(db);
  batch.set(doc(db, "groups", groupId, "seasons", String(group.season)), {
    season: group.season,
    groupName: group.name,
    closedAt: gameStart(group),
    finishedAt,
    maxBets: group.settings.maxBets,
    winnerIds,
    standings,
  });
  batch.update(doc(db, "groups", groupId), {
    status: "finalizado",
    finishedAt,
    winnerIds,
    activityLog: arrayUnion(logEntry(message)),
  });
  await batch.commit();
}

/**
 * Reutiliza el grupo para la temporada siguiente: mismos miembros, listas en
 * blanco y plazo hasta el 1 de febrero. La anterior queda en el historial.
 */
export async function startNewSeason(groupId: string) {
  const group = await loadGroupDoc(groupId);
  if (group.status !== "finalizado") {
    throw new Error("Primero hay que finalizar la temporada actual.");
  }
  const season = Math.max(group.season + 1, upcomingSeason());

  const [membersSnap, listsSnap] = await Promise.all([
    getDocs(collection(db, "groups", groupId, "members")),
    getDocs(collection(db, "groups", groupId, "lists")),
  ]);
  const bets: Record<string, BetDoc[]> = {};
  listsSnap.forEach((l) => (bets[l.id] = (l.data() as StoredListDoc).bets ?? []));
  await cleanRecordIndex(groupId, bets);

  const ops: Op[] = [];
  listsSnap.forEach((l) => ops.push((b) => b.delete(l.ref)));
  membersSnap.forEach((m) => ops.push((b) => b.update(m.ref, { points: 0, betCount: 0 })));
  await commitInChunks(ops);

  await updateDoc(doc(db, "groups", groupId), {
    season,
    status: "draft",
    deadline: seasonDeadlineCap(season),
    closedAt: null,
    finishedAt: null,
    winnerIds: [],
    activityLog: arrayUnion(
      logEntry(`Arranca la temporada ${season}. Listas abiertas hasta el 1 de febrero.`)
    ),
  });
}

/**
 * Marca (o desmarca) a un famoso como fallecido en todas las listas del grupo.
 */
export async function setBetStatusAcrossGroup(
  groupId: string,
  wikidataId: string,
  status: "alive" | "deceased",
  diedAt: string | null = null
) {
  const group = await loadGroupDoc(groupId);
  if (listsOpen(group)) throw new Error("Las listas son privadas hasta que se cierren.");

  const [listsSnap, membersSnap] = await Promise.all([
    getDocs(collection(db, "groups", groupId, "lists")),
    getDocs(collection(db, "groups", groupId, "members")),
  ]);
  const memberIds = new Set(membersSnap.docs.map((m) => m.id));
  const ops: Op[] = [];
  let name: string | null = null;

  listsSnap.forEach((l) => {
    if (!memberIds.has(l.id)) return;
    const bets = (l.data() as StoredListDoc).bets ?? [];
    let changed = false;
    const newBets = bets.map((b) => {
      if (b.wikidataId !== wikidataId || b.status === status) return b;
      changed = true;
      name = b.name;
      return { ...b, status, diedAt: status === "deceased" ? diedAt ?? b.diedAt ?? null : null };
    });
    if (!changed) return;
    ops.push((b) => b.update(l.ref, { bets: newBets, updatedAt: new Date() }));
    ops.push((b) =>
      b.update(doc(db, "groups", groupId, "members", l.id), {
        points: computePoints(newBets, group),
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

/** Avisa (con debounce) cuando cambia el grupo o sus miembros. */
export function subscribeToGroupChanges(groupId: string, onChange: () => void): () => void {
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
  const onError = (err: unknown) => console.warn("Suscripción al grupo cancelada", err);
  const unsubGroup = onSnapshot(doc(db, "groups", groupId), fire, onError);
  const unsubMembers = onSnapshot(collection(db, "groups", groupId, "members"), fire, onError);
  return () => {
    if (timer) clearTimeout(timer);
    unsubGroup();
    unsubMembers();
  };
}

export { effectiveStatus, listsOpen };

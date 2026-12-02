import { toDate } from "@/lib/dates";
import { ProfileDoc, UserDoc, UserStats } from "@/models/User";
import { User } from "firebase/auth";
import {
  arrayRemove,
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { db } from "../firebase/clientApp";
import { getGroupById } from "./groups";

function mapUser(id: string, data: Record<string, unknown>): UserDoc {
  return {
    ...(data as unknown as UserDoc),
    uid: (data.uid as string) || id,
    groups: (data.groups as string[]) ?? [],
    createdAt: toDate(data.createdAt) ?? new Date(0),
  };
}

/** Solo admins globales (las reglas lo impiden al resto). */
export async function getAllUsers(): Promise<UserDoc[] | null> {
  try {
    const q = query(collection(db, "users"), orderBy("createdAt", "desc"));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapUser(d.id, d.data()));
  } catch (error) {
    console.error("Error fetching users: ", error);
    return null;
  }
}

/** Documento privado del usuario. Solo funciona para uno mismo o admins. */
export async function getUserById(uid: string): Promise<UserDoc | null> {
  const snap = await getDoc(doc(db, "users", uid));
  return snap.exists() ? mapUser(snap.id, snap.data()) : null;
}

// Caché en memoria para no pedir el mismo perfil 20 veces por pantalla
const profileCache = new Map<string, Promise<ProfileDoc | null>>();

export function getProfile(uid: string): Promise<ProfileDoc | null> {
  let cached = profileCache.get(uid);
  if (!cached) {
    cached = getDoc(doc(db, "profiles", uid))
      .then((snap) => (snap.exists() ? (snap.data() as ProfileDoc) : null))
      .catch((err) => {
        profileCache.delete(uid);
        console.warn("No se pudo cargar el perfil", uid, err);
        return null;
      });
    profileCache.set(uid, cached);
  }
  return cached;
}

export async function resolveUserId(uid: string): Promise<string | null> {
  const profile = await getProfile(uid);
  return profile?.displayName ?? null;
}

/**
 * Crea el documento privado del usuario (si no existe) y sincroniza su
 * perfil público. Se llama en cada inicio de sesión.
 */
export async function createUser(authUser: User) {
  const userRef = doc(db, "users", authUser.uid);
  const snap = await getDoc(userRef);
  const displayName = (
    authUser.displayName ||
    authUser.email?.split("@")[0] ||
    "Jugador"
  ).slice(0, 60);

  if (!snap.exists()) {
    const newUser: Record<string, unknown> = {
      uid: authUser.uid,
      email: authUser.email ?? "",
      displayName,
      createdAt: new Date(),
      groups: [],
      role: "user",
      status: "active",
      tier: "free",
      createdGroupsCount: 0,
    };
    if (authUser.photoURL) newUser.photoURL = authUser.photoURL;
    await setDoc(userRef, newUser);
  }

  await ensureProfile(authUser.uid, displayName, authUser.photoURL);
}

export async function ensureProfile(
  uid: string,
  displayName: string,
  photoURL?: string | null
) {
  const ref = doc(db, "profiles", uid);
  const snap = await getDoc(ref);
  const current = snap.exists() ? (snap.data() as ProfileDoc) : null;
  if (
    current &&
    current.displayName === displayName &&
    (current.photoURL ?? null) === (photoURL ?? null)
  ) {
    return;
  }
  await setDoc(ref, { displayName, photoURL: photoURL ?? null });
  profileCache.delete(uid);
}

export async function removeGroupFromUser(userId: string, groupId: string) {
  await updateDoc(doc(db, "users", userId), {
    groups: arrayRemove(groupId),
  });
}

export async function getUserStats(userId: string): Promise<UserStats | null> {
  const user = await getUserById(userId);
  if (!user) return null;

  let totalPoints = 0;
  let activeGroups = 0;
  let finishedGroups = 0;
  let victories = 0;

  const groups = await Promise.all(
    user.groups.map((g) => getGroupById(g, userId).catch(() => null))
  );

  for (const group of groups) {
    const me = group?.members?.[userId];
    if (!group || !me) continue;
    totalPoints += me.points || 0;
    if (group.status === "finalizado") {
      finishedGroups += 1;
      if (group.winnerIds?.includes(userId)) victories += 1;
    } else {
      activeGroups += 1;
    }
  }

  return {
    totalPoints,
    victories: Math.max(victories, user.victories || 0),
    games: { active: activeGroups, finished: finishedGroups },
  };
}

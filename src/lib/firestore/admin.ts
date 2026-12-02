import { toDate } from "@/lib/dates";
import { SeasonArchive } from "@/models/Group";
import { UserDoc } from "@/models/User";
import { collectionGroup, doc, getDocs, updateDoc } from "firebase/firestore";
import { db } from "../firebase/clientApp";

/** Todas las temporadas archivadas de todos los grupos (solo admins). */
export async function getAllArchives(): Promise<Array<SeasonArchive & { groupId: string }>> {
  const snap = await getDocs(collectionGroup(db, "seasons"));
  return snap.docs.map((d) => ({
    ...(d.data() as SeasonArchive),
    groupId: d.ref.parent.parent?.id ?? "",
    closedAt: toDate(d.data().closedAt),
    finishedAt: toDate(d.data().finishedAt),
    standings: d.data().standings ?? [],
    winnerIds: d.data().winnerIds ?? [],
  }));
}

export async function updateUserAdminFields(
  uid: string,
  data: Partial<Pick<UserDoc, "role" | "tier" | "status">>
) {
  await updateDoc(doc(db, "users", uid), data);
}

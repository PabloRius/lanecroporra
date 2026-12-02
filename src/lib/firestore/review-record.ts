import { computePoints, gameStart } from "@/lib/scoring";
import { getDeathStatuses } from "@/lib/wikidata";
import { BetDoc } from "@/models/Bet";
import { GroupDoc } from "@/models/Group";
import { StoredListDoc } from "@/models/List";
import { toDate } from "@/lib/dates";
import {
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  Timestamp,
  where,
  writeBatch,
} from "firebase/firestore";
import { db } from "../firebase/clientApp";

/**
 * Índice global: review-record/{wikidataId}/lists/{uid_groupId}.
 * Permite revisar cada famoso una sola vez aunque esté en 200 listas.
 */
export async function updateRecord(
  wikidataId: string,
  userId: string,
  groupId: string
) {
  const recordRef = doc(db, "review-record", wikidataId);
  const recordSnap = await getDoc(recordRef);

  if (!recordSnap.exists()) {
    try {
      await setDoc(recordRef, { createdAt: new Date(), status: "alive" });
    } catch (err) {
      // Otro usuario lo ha creado a la vez: no pasa nada
      console.warn("review-record ya existía", wikidataId, err);
    }
  }

  await setDoc(
    doc(db, "review-record", wikidataId, "lists", `${userId}_${groupId}`),
    { userId, groupId }
  );
}

export async function removeFromRecord(
  wikidataId: string,
  userId: string,
  groupId: string
) {
  await deleteDoc(
    doc(db, "review-record", wikidataId, "lists", `${userId}_${groupId}`)
  );
}

export type ReviewSummary = {
  checked: number;
  deaths: Array<{ wikidataId: string; diedAt: string | null }>;
  updatedLists: number;
  errors: number;
};

/**
 * Revisa en Wikidata a todos los famosos marcados como vivos y actualiza las
 * listas y puntuaciones afectadas. Solo pueden ejecutarlo admins globales.
 *
 * - Las muertes anteriores al cierre de listas no puntúan (pero se marcan).
 * - Los grupos finalizados no se tocan.
 * - Es idempotente: ejecutarlo dos veces no suma puntos dos veces.
 */
export async function reviewAllRecords(): Promise<ReviewSummary> {
  const recordsSnap = await getDocs(
    query(collection(db, "review-record"), where("status", "==", "alive"))
  );
  const summary: ReviewSummary = {
    checked: recordsSnap.size,
    deaths: [],
    updatedLists: 0,
    errors: 0,
  };
  if (recordsSnap.empty) return summary;

  const statuses = await getDeathStatuses(recordsSnap.docs.map((d) => d.id));
  const groupCache = new Map<string, GroupDoc | null>();

  const loadGroup = async (groupId: string) => {
    if (!groupCache.has(groupId)) {
      const snap = await getDoc(doc(db, "groups", groupId));
      groupCache.set(
        groupId,
        snap.exists()
          ? ({
              ...(snap.data() as GroupDoc),
              id: groupId,
              deadline: toDate(snap.data().deadline) ?? new Date(),
              closedAt: toDate(snap.data().closedAt),
            } as GroupDoc)
          : null
      );
    }
    return groupCache.get(groupId) ?? null;
  };

  for (const [wikidataId, status] of Object.entries(statuses)) {
    if (!status.deceased) continue;
    summary.deaths.push({ wikidataId, diedAt: status.diedAt });

    try {
      const entriesSnap = await getDocs(
        collection(db, "review-record", wikidataId, "lists")
      );
      const loggedGroups = new Set<string>();

      for (const entry of entriesSnap.docs) {
        const { userId, groupId } = entry.data() as {
          userId: string;
          groupId: string;
        };
        const group = await loadGroup(groupId);
        if (!group) {
          await deleteDoc(entry.ref); // grupo borrado: limpiamos el índice
          continue;
        }
        if (group.status === "finalizado") continue;

        const listRef = doc(db, "groups", groupId, "lists", userId);
        const memberRef = doc(db, "groups", groupId, "members", userId);
        const [listSnap, memberSnap] = await Promise.all([
          getDoc(listRef),
          getDoc(memberRef),
        ]);
        if (!listSnap.exists() || !memberSnap.exists()) {
          await deleteDoc(entry.ref);
          continue;
        }

        const bets = (listSnap.data() as StoredListDoc).bets ?? [];
        const idx = bets.findIndex((b) => b.wikidataId === wikidataId);
        if (idx === -1) {
          await deleteDoc(entry.ref);
          continue;
        }
        if (bets[idx].status === "deceased") continue;

        const newBets: BetDoc[] = bets.map((b, i) =>
          i === idx ? { ...b, status: "deceased", diedAt: status.diedAt } : b
        );

        const batch = writeBatch(db);
        batch.update(listRef, { bets: newBets, updatedAt: new Date() });
        if (group.status === "activo") {
          batch.update(memberRef, {
            points: computePoints(newBets, gameStart(group)),
          });
          if (!loggedGroups.has(groupId)) {
            loggedGroups.add(groupId);
            batch.update(doc(db, "groups", groupId), {
              activityLog: arrayUnion({
                message: `💀 ${bets[idx].name} ha fallecido`,
                timestamp: Timestamp.now(),
              }),
            });
          }
        }
        await batch.commit();
        summary.updatedLists += 1;
      }

      await setDoc(
        doc(db, "review-record", wikidataId),
        { status: "deceased", diedAt: status.diedAt, updatedAt: new Date() },
        { merge: true }
      );
    } catch (err) {
      summary.errors += 1;
      console.error("Error procesando", wikidataId, err);
    }
  }

  return summary;
}

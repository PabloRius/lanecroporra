"use client";

import { getProfile } from "@/lib/firestore/users";
import { useEffect, useState } from "react";

/** Nombres públicos de varios usuarios (con la caché de getProfile). */
export function useProfiles(uids: string[]) {
  const [names, setNames] = useState<Record<string, string>>({});
  const key = [...new Set(uids)].sort().join(",");

  useEffect(() => {
    let cancelled = false;
    const ids = key ? key.split(",") : [];
    Promise.all(ids.map(async (id) => [id, (await getProfile(id))?.displayName] as const)).then(
      (entries) => {
        if (cancelled) return;
        const map: Record<string, string> = {};
        for (const [id, name] of entries) map[id] = name ?? "Jugador desconocido";
        setNames(map);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [key]);

  return names;
}

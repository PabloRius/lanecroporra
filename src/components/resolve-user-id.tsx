"use client";

import { resolveUserId } from "@/lib/firestore/users";
import { useEffect, useState } from "react";

export function ResolveUserId({ userId, inline }: { userId: string; inline?: boolean }) {
  const [name, setName] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    resolveUserId(userId)
      .then((n) => !cancelled && setName(n))
      .catch(() => !cancelled && setName(null));
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const text = name === undefined ? "…" : name ?? "Usuario desconocido";
  return inline ? (
    <strong className="text-foreground">{text}</strong>
  ) : (
    <div className="truncate">{text}</div>
  );
}

"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatDate } from "@/lib/dates";
import { GroupEvent } from "@/models/Group";
import { useEffect, useState } from "react";
import { EsquelaCard } from "./esquela-card";

const key = (groupId: string) => `necroporra:visto:${groupId}`;

/** Última visita al grupo en este dispositivo (null si nunca). */
export function lastSeen(groupId: string): number | null {
  if (typeof window === "undefined") return null;
  const v = window.localStorage.getItem(key(groupId));
  return v ? Number(v) : null;
}

export function markSeen(groupId: string) {
  window.localStorage.setItem(key(groupId), String(Date.now()));
}

/**
 * "Desde tu última visita": salta al entrar al grupo si hay esquelas nuevas.
 * Si alguna te dio puntos, te enseña tu esquela lista para compartir.
 */
export function NewsDialog({
  ready,
  groupId,
  groupName,
  events,
  names,
  uid,
  onToggleCandle,
}: {
  ready: boolean;
  groupId: string;
  groupName: string;
  events: GroupEvent[];
  names: Record<string, string>;
  uid: string;
  onToggleCandle: (eventId: string, on: boolean) => void;
}) {
  const [fresh, setFresh] = useState<GroupEvent[] | null>(null);

  useEffect(() => {
    if (!ready || fresh !== null) return;
    // Primera vez en este dispositivo: enseñamos lo del último mes
    const since = lastSeen(groupId) ?? Date.now() - 30 * 86400000;
    const news = events
      .filter((e) => !e.backfilled && e.createdAt.getTime() > since)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    setFresh(news);
    if (!news.length) markSeen(groupId);
  }, [ready, events, groupId, fresh]);

  if (!fresh?.length) return null;
  const mine = fresh.filter((e) => e.owners.includes(uid));
  // Mantener las velas al día mientras el diálogo está abierto
  const live = (e: GroupEvent) => events.find((x) => x.id === e.id) ?? e;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          markSeen(groupId);
          setFresh([]);
        }
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <p className="kicker">Desde tu última visita</p>
          <DialogTitle className="text-3xl font-black">
            {mine.length ? "¡Has sumado puntos!" : "Hay novedades"}
          </DialogTitle>
          <DialogDescription>
            {fresh.length === 1
              ? "Un fallecimiento confirmado en el grupo."
              : `${fresh.length} fallecimientos confirmados en el grupo.`}
          </DialogDescription>
        </DialogHeader>

        {mine.length > 0 && (
          <EsquelaCard
            data={{
              key: mine[0].id,
              name: mine[0].name,
              snippet: mine[0].snippet,
              age: mine[0].age,
              diedAt: mine[0].diedAt,
              owners: mine[0].owners,
              eventId: mine[0].id,
              candles: live(mine[0]).candles,
            }}
            ownerNames={mine[0].owners.map((o) => names[o] ?? "…")}
            groupName={groupName}
            season={mine[0].season}
            uid={uid}
            onToggleCandle={(on) => onToggleCandle(mine[0].id, on)}
            size="lg"
          />
        )}

        <ul className="border-t-2 border-ink">
          {fresh.map((e) => (
            <li key={e.id} className="border-b border-border py-2.5">
              <p className="font-medium">† {e.name}</p>
              <p className="text-sm text-muted-foreground">
                {e.diedAt && `${formatDate(new Date(e.diedAt))} · `}+1 para{" "}
                {e.owners.map((o) => (o === uid ? "ti" : names[o] ?? "…")).join(", ")}
              </p>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

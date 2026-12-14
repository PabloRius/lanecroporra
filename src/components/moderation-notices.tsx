"use client";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toDate } from "@/lib/dates";
import { db } from "@/lib/firebase/clientApp";
import { GroupDoc } from "@/models/Group";
import { useAuth } from "@/providers/auth-provider";
import { doc, getDoc } from "firebase/firestore";
import { AlertTriangle } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

function when(d: Date) {
  return d.toLocaleString("es-ES", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Madrid" });
}

function left(d: Date) {
  const ms = d.getTime() - Date.now();
  if (ms <= 0) return "el plazo ya ha vencido";
  const h = Math.ceil(ms / 3600000);
  return h > 48 ? `quedan ${Math.ceil(h / 24)} días` : `quedan ${h} horas`;
}

/** Aviso fijo en la página del grupo, para sus admins. */
export function ModerationBanner({
  moderation,
  currentName,
  onRename,
}: {
  moderation: NonNullable<GroupDoc["moderation"]>;
  currentName: string;
  onRename: () => void;
}) {
  const deadline = toDate(moderation.deadline) ?? new Date();
  const renamed = currentName !== moderation.originalName;
  return (
    <div role="alert" className="mt-4 border-2 border-blood bg-blood/5 p-4 text-sm">
      <p className="flex items-center gap-2 font-semibold text-blood">
        <AlertTriangle className="h-4 w-4 shrink-0" />
        {renamed ? "Nombre cambiado: pendiente de revisión" : "Tienes que cambiar el nombre de este grupo"}
      </p>
      {renamed ? (
        <p className="mt-1">
          Gracias. Revisaremos el nombre nuevo y retiraremos el aviso. Si sigue sin cumplir las normas, el grupo se
          borrará al vencer el plazo ({when(deadline)}).
        </p>
      ) : (
        <>
          <p className="mt-1">{moderation.reason}</p>
          <p className="mt-1">
            Si no lo cambias antes del <strong>{when(deadline)}</strong> ({left(deadline)}), borraremos el grupo y tu
            cuenta no podrá crear grupos nuevos.
          </p>
          <button
            onClick={onRename}
            className="mt-3 inline-flex h-9 items-center rounded-sm bg-blood px-3 font-semibold text-white"
          >
            Cambiar el nombre
          </button>
        </>
      )}
    </div>
  );
}

const SEEN = "necroporra:modSeen";

/**
 * Al entrar en la app: si tienes un aviso de moderación pendiente, sale una
 * ventana (una vez por sesión, hasta que se resuelva).
 */
export function ModerationNotices() {
  const { currentUser, userDoc } = useAuth();
  const notices = Object.entries(userDoc?.moderationNotices ?? {});
  const [names, setNames] = useState<Record<string, string>>({});
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!currentUser || !notices.length) return;
    try {
      if (sessionStorage.getItem(SEEN) === notices.map(([g]) => g).join()) return;
    } catch {}
    setOpen(true);
    Promise.all(
      notices.map(async ([gid]) => [gid, ((await getDoc(doc(db, "groups", gid)).catch(() => null))?.data()?.name as string) ?? ""])
    ).then((r) => setNames(Object.fromEntries(r)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.uid, notices.length]);

  if (!open || !notices.length) return null;
  const close = () => {
    try {
      sessionStorage.setItem(SEEN, notices.map(([g]) => g).join());
    } catch {}
    setOpen(false);
  };

  return (
    <Dialog open onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-w-lg border-2 border-blood">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-serif text-2xl font-black text-blood">
            <AlertTriangle className="h-5 w-5" /> Aviso sobre {notices.length === 1 ? "tu grupo" : "tus grupos"}
          </DialogTitle>
          <DialogDescription asChild>
            <div className="space-y-4 text-sm text-foreground">
              {notices.map(([gid, n]) => {
                const deadline = toDate(n.deadline) ?? new Date();
                const renamed = names[gid] && names[gid] !== n.groupName;
                return (
                  <div key={gid}>
                    <p className="font-semibold">«{n.groupName}»</p>
                    {renamed ? (
                      <p className="mt-1">
                        Ya lo has cambiado a «{names[gid]}». Lo revisaremos y retiraremos el aviso.
                      </p>
                    ) : (
                      <>
                        <p className="mt-1">{n.reason}</p>
                        <p className="mt-1">
                          Cámbialo antes del <strong>{when(deadline)}</strong> ({left(deadline)}). Si no, borraremos el
                          grupo y tu cuenta no podrá crear grupos nuevos.
                        </p>
                        <Link
                          href={`/dashboard/${gid}`}
                          onClick={close}
                          className="mt-2 inline-flex h-9 items-center rounded-sm bg-blood px-3 font-semibold text-white"
                        >
                          Ir al grupo
                        </Link>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </DialogDescription>
        </DialogHeader>
      </DialogContent>
    </Dialog>
  );
}

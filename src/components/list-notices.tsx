"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { db } from "@/lib/firebase/clientApp";
import { useAuth } from "@/providers/auth-provider";
import { doc, updateDoc } from "firebase/firestore";
import { Ghost } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

const WHY = {
  size: "el grupo ha reducido el tamaño de las listas",
  rules: "han cambiado las reglas de edad del grupo",
  close: "al cerrar las listas no cumplían las reglas del grupo",
} as const;

/**
 * Al entrar en la app: si te han quitado famosos de alguna lista (cambio de
 * reglas, de tamaño o revisión al cerrar), te lo cuenta una vez.
 */
export function ListNotices() {
  const { currentUser, userDoc, reloadUserDoc } = useAuth();
  const [closing, setClosing] = useState(false);
  const notices = userDoc?.listNotices ?? [];
  if (!currentUser || !notices.length) return null;

  const dismiss = async () => {
    setClosing(true);
    try {
      await updateDoc(doc(db, "users", currentUser.uid), { listNotices: [] });
    } catch (err) {
      console.error(err);
    }
    await reloadUserDoc();
    setClosing(false);
  };

  return (
    <Dialog open onOpenChange={(o) => !o && dismiss()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-serif text-2xl font-black">
            <Ghost className="h-5 w-5" /> Cambios en tus listas
          </DialogTitle>
          <DialogDescription>
            Algunos famosos han salido de tus listas. Siguen ahí como fantasmas por si quieres recuperarlos.
          </DialogDescription>
        </DialogHeader>
        <ul className="max-h-[50vh] space-y-3 overflow-y-auto">
          {notices.map((n, i) => (
            <li key={i} className="border-l-4 border-blood pl-3 text-sm">
              <p className="font-semibold">
                {n.groupName} · {n.season}
              </p>
              <p className="text-muted-foreground">
                Se {n.names.length === 1 ? "ha quitado a" : "han quitado"}{" "}
                <strong className="text-foreground">{n.names.join(", ")}</strong> porque {WHY[n.reason] ?? "ya no cabían"}.
              </p>
              {n.reason !== "close" && (
                <Link
                  href={`/dashboard/${n.groupId}/edit-list`}
                  onClick={dismiss}
                  className="mt-1 inline-block text-sm underline underline-offset-4"
                >
                  Revisar mi lista
                </Link>
              )}
            </li>
          ))}
        </ul>
        <button
          onClick={dismiss}
          disabled={closing}
          className="mt-2 inline-flex h-10 items-center justify-center rounded-sm bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
        >
          Entendido
        </button>
      </DialogContent>
    </Dialog>
  );
}

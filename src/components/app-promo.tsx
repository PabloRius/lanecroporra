"use client";

import { enablePush, pushState, useInstall, type PushState } from "@/lib/pwa";
import { useAuth } from "@/providers/auth-provider";
import { useSidebar } from "@/providers/sidebar-provider";
import { BellRing, Download, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";

const KEY = "necroporra:appPromo";
const QUIET_DAYS = 21;

/**
 * Tarjeta pequeña abajo: "instala la app" en el móvil o "activa los avisos"
 * donde ya se pueda. Solo a quien juega en algún grupo, y si la cierra no
 * vuelve a salir en 3 semanas.
 */
export function AppPromo() {
  const { currentUser } = useAuth();
  const { groupsCount } = useSidebar();
  const install = useInstall();
  const [state, setState] = useState<PushState | null>(null);
  const [ready, setReady] = useState(false);
  const [hidden, setHidden] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    try {
      const last = Number(localStorage.getItem(KEY) ?? 0);
      setHidden(Date.now() - last < QUIET_DAYS * 86400000);
    } catch {
      setHidden(true);
    }
    pushState().then(setState);
    const t = setTimeout(() => setReady(true), 3000);
    return () => clearTimeout(t);
  }, []);

  if (!currentUser || !ready || hidden || groupsCount === 0 || state === null) return null;

  const mobile = install.platform !== "desktop";
  const mode: "push" | "install" | null =
    state === "off" ? "push" : !install.installed && mobile && (state === "needs-install" || state === "on" || state === "unsupported" || install.canPrompt) ? "install" : null;
  if (!mode) return null;

  const close = () => {
    try {
      localStorage.setItem(KEY, String(Date.now()));
    } catch {}
    setHidden(true);
  };

  const activate = async () => {
    setBusy(true);
    try {
      const st = await enablePush(() => currentUser.getIdToken());
      if (st === "on") {
        toast.success("¡Listo! Te avisaremos al momento.");
        close();
      } else if (st === "denied") {
        toast.error("Has bloqueado las notificaciones. Puedes activarlas en los ajustes del navegador.");
        close();
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudieron activar");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-label={mode === "push" ? "Activar avisos" : "Instalar la app"}
      className="fixed inset-x-3 bottom-3 z-40 mx-auto max-w-md rounded-sm border-2 border-ink bg-card p-4 shadow-[4px_4px_0_0_var(--color-ink,#1c1a17)] sm:left-auto sm:right-4 sm:mx-0"
    >
      <button onClick={close} aria-label="Cerrar" className="absolute right-2 top-2 rounded-sm p-1 hover:bg-accent">
        <X className="h-4 w-4" />
      </button>
      <p className="pr-6 font-serif text-lg font-black">
        {mode === "push" ? "Entérate el primero" : "Llévate la Necroporra en el móvil"}
      </p>
      <p className="mt-1 text-sm text-muted-foreground">
        {mode === "push"
          ? "Te avisamos al momento cuando muera alguien de tus listas, y antes de que cierren. Tú eliges de qué."
          : "Instálala como una app (gratis, sin tienda) y recibe un aviso en cuanto muera alguien de tus listas."}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {mode === "push" ? (
          <button
            onClick={activate}
            disabled={busy}
            className="inline-flex h-9 items-center gap-2 rounded-sm bg-primary px-3 text-sm font-semibold text-primary-foreground disabled:opacity-50"
          >
            <BellRing className="h-4 w-4" /> Activar avisos
          </button>
        ) : install.canPrompt ? (
          <button
            onClick={async () => {
              if (await install.prompt()) close();
            }}
            className="inline-flex h-9 items-center gap-2 rounded-sm bg-primary px-3 text-sm font-semibold text-primary-foreground"
          >
            <Download className="h-4 w-4" /> Instalar la app
          </button>
        ) : (
          <Link
            href="/profile#avisos"
            onClick={close}
            className="inline-flex h-9 items-center gap-2 rounded-sm bg-primary px-3 text-sm font-semibold text-primary-foreground"
          >
            <Download className="h-4 w-4" /> Cómo instalarla
          </Link>
        )}
        <button onClick={close} className="text-sm underline underline-offset-4">
          Ahora no
        </button>
      </div>
    </div>
  );
}

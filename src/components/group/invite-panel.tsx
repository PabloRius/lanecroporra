"use client";

import { generateInvite, inviteUrl } from "@/lib/firestore/invites";
import { cn } from "@/lib/utils";
import { Check, Copy, Loader2, RefreshCw, Share2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

/**
 * Enlace de invitación del grupo con copiar / WhatsApp / compartir.
 * Lo ven todos los miembros; solo los admins pueden crearlo o cambiarlo.
 */
export function InvitePanel({
  groupId,
  groupName,
  code,
  uid,
  isAdmin,
  onChanged,
  variant = "card",
}: {
  groupId: string;
  groupName: string;
  code?: string;
  uid: string;
  isAdmin: boolean;
  onChanged: () => void | Promise<void>;
  variant?: "card" | "plain";
}) {
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [canShare, setCanShare] = useState(false);
  const [confirmRegen, setConfirmRegen] = useState(false);

  useEffect(() => setCanShare(typeof navigator !== "undefined" && !!navigator.share), []);

  const url = code ? inviteUrl(code) : "";
  const message = `Te invito a «${groupName}» en La Necroporra. Haz tu lista antes del cierre: ${url}`;

  const create = async () => {
    setBusy(true);
    try {
      await generateInvite(groupId, uid);
      await onChanged();
      setConfirmRegen(false);
      toast.success(code ? "Enlace nuevo creado. El anterior ya no funciona." : "Enlace creado");
    } catch (err) {
      console.error(err);
      toast.error("No se pudo crear el enlace");
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("No se pudo copiar. Mantén pulsado el enlace para copiarlo.");
    }
  };

  const share = async () => {
    try {
      await navigator.share({ title: groupName, text: message, url });
    } catch {
      /* el usuario canceló */
    }
  };

  if (!code) {
    return (
      <div className={cn(variant === "card" && "border-2 border-ink bg-card p-4")}>
        {isAdmin ? (
          <>
            <p className="text-sm">Este grupo todavía no tiene enlace de invitación.</p>
            <button onClick={create} disabled={busy} className={cn(primary, "mt-3")}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              Crear enlace de invitación
            </button>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            Pide a un admin del grupo que cree el enlace de invitación.
          </p>
        )}
      </div>
    );
  }

  return (
    <div className={cn(variant === "card" && "border-2 border-ink bg-card p-4")}>
      {/* El enlace, seleccionable con un toque */}
      <input
        readOnly
        value={url}
        onFocus={(e) => e.currentTarget.select()}
        aria-label="Enlace de invitación"
        className="w-full rounded-sm border border-ink bg-background px-3 py-2 font-mono text-sm"
      />
      <div className="mt-3 flex flex-wrap gap-2">
        <a
          href={`https://wa.me/?text=${encodeURIComponent(message)}`}
          target="_blank"
          rel="noopener noreferrer"
          className={primary}
        >
          <WhatsAppIcon /> WhatsApp
        </a>
        <button onClick={copy} className={secondary}>
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          {copied ? "Copiado" : "Copiar"}
        </button>
        {canShare && (
          <button onClick={share} className={secondary}>
            <Share2 className="h-4 w-4" /> Compartir
          </button>
        )}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        Cualquiera con el enlace puede unirse mientras las listas estén abiertas.
        {isAdmin && !confirmRegen && (
          <>
            {" "}
            Si se ha compartido donde no debía,{" "}
            <button
              onClick={() => setConfirmRegen(true)}
              className="underline underline-offset-2 hover:text-foreground"
            >
              cámbialo por uno nuevo
            </button>
            .
          </>
        )}
      </p>
      {isAdmin && confirmRegen && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-blood">El enlace actual dejará de funcionar.</span>
          <button onClick={create} disabled={busy} className={cn(secondary, "h-8")}>
            {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
            Cambiar enlace
          </button>
          <button onClick={() => setConfirmRegen(false)} className="underline">
            Cancelar
          </button>
        </div>
      )}
    </div>
  );
}

const primary =
  "inline-flex h-10 items-center gap-2 rounded-sm bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50";
const secondary =
  "inline-flex h-10 items-center gap-2 rounded-sm border border-ink px-3 text-sm hover:bg-accent disabled:opacity-50";

function WhatsAppIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden fill="currentColor">
      <path d="M17.5 14.4c-.3-.1-1.7-.8-2-.9-.3-.1-.5-.1-.7.1-.2.3-.8.9-.9 1.1-.2.2-.3.2-.6.1-.3-.1-1.2-.5-2.3-1.4-.9-.8-1.4-1.7-1.6-2-.2-.3 0-.5.1-.6l.4-.5c.2-.2.2-.3.3-.5.1-.2 0-.4 0-.5l-.9-2.1c-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.4s1 2.8 1.2 3c.1.2 2 3.1 4.9 4.3.7.3 1.2.5 1.6.6.7.2 1.3.2 1.8.1.6-.1 1.7-.7 1.9-1.4.2-.7.2-1.2.2-1.4-.1-.1-.3-.2-.6-.3zM12 21.8c-1.8 0-3.5-.5-5-1.4l-.4-.2-3.7 1 1-3.6-.2-.4c-1-1.6-1.5-3.4-1.5-5.2 0-5.4 4.4-9.8 9.8-9.8 2.6 0 5.1 1 6.9 2.9 1.8 1.8 2.9 4.3 2.9 6.9 0 5.4-4.4 9.8-9.8 9.8zm8.4-18.2C18.2 1.3 15.2 0 12 0 5.4 0 .1 5.3.1 11.9c0 2.1.5 4.1 1.6 5.9L0 24l6.3-1.7c1.7.9 3.7 1.4 5.7 1.4 6.6 0 11.9-5.3 11.9-11.9 0-3.2-1.2-6.2-3.5-8.4z" />
    </svg>
  );
}

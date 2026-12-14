"use client";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { EMAIL_KIND_INFO, EMAIL_KINDS, resolvePrefs, type EmailKind } from "@/lib/email-prefs";
import { auth } from "@/lib/firebase/clientApp";
import { cn } from "@/lib/utils";
import { UserDoc } from "@/models/User";
import { GoogleAuthProvider, reauthenticateWithPopup, signOut, type User } from "firebase/auth";
import { Download, Loader2, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

async function callMe(user: User, method: "GET" | "PATCH" | "DELETE", body?: unknown) {
  const token = await user.getIdToken();
  return fetch("/api/me", {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
}

async function errorOf(res: Response) {
  const data = await res.json().catch(() => ({}));
  return (data.message || data.error || "No se pudo guardar") as string;
}

function Switch({ checked, disabled, onChange, label }: { checked: boolean; disabled?: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-6 w-11 shrink-0 rounded-full border-2 border-ink transition-colors disabled:opacity-40",
        checked ? "bg-ink" : "bg-card"
      )}
    >
      <span
        className={cn(
          "absolute top-0.5 h-4 w-4 rounded-full transition-all",
          checked ? "left-[1.4rem] bg-card" : "left-0.5 bg-ink"
        )}
      />
    </button>
  );
}

/** Ajustes de la cuenta: nombre, emails, descarga de datos y borrado. */
export function AccountSettings({ currentUser, user, reload }: { currentUser: User; user: UserDoc; reload: () => Promise<void> }) {
  const router = useRouter();
  const [name, setName] = useState(user.displayName);
  const [savingName, setSavingName] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [deleting, setDeleting] = useState(false);
  const prefs = resolvePrefs(user);
  const allOff = !!user.emailOptOut;

  const patch = async (key: string, body: unknown, ok: string) => {
    setSaving(key);
    try {
      const res = await callMe(currentUser, "PATCH", body);
      if (!res.ok) throw new Error(await errorOf(res));
      await reload();
      toast.success(ok);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar");
    } finally {
      setSaving(null);
    }
  };

  const saveName = async () => {
    setSavingName(true);
    await patch("name", { displayName: name }, "Nombre cambiado");
    setSavingName(false);
  };

  const download = async () => {
    setExporting(true);
    try {
      const res = await callMe(currentUser, "GET");
      if (!res.ok) throw new Error(await errorOf(res));
      const blob = await res.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "necroporra-mis-datos.json";
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo descargar");
    } finally {
      setExporting(false);
    }
  };

  const destroy = async () => {
    setDeleting(true);
    try {
      let res = await callMe(currentUser, "DELETE", { confirm });
      if (res.status === 403) {
        // Hace falta un inicio de sesión reciente: se pide otra vez a Google
        await reauthenticateWithPopup(currentUser, new GoogleAuthProvider());
        await currentUser.getIdToken(true);
        res = await callMe(currentUser, "DELETE", { confirm });
      }
      if (!res.ok) throw new Error(await errorOf(res));
      try {
        localStorage.clear();
        sessionStorage.clear();
      } catch {}
      await signOut(auth).catch(() => {});
      toast.success("Cuenta borrada. Hasta siempre.");
      router.replace("/");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo borrar la cuenta");
      setDeleting(false);
    }
  };

  const trimmed = name.replace(/\s+/g, " ").trim();
  const nameValid = trimmed.length >= 2 && trimmed.length <= 40;

  return (
    <section id="ajustes" className="scroll-mt-20 border-t-2 border-ink py-8">
      <h2 className="text-2xl font-black">Ajustes de la cuenta</h2>

      {/* Nombre */}
      <div className="mt-6 border-b border-ink pb-6">
        <label htmlFor="displayName" className="kicker !text-foreground">Tu nombre en la app</label>
        <p className="mt-1 text-xs text-muted-foreground">Es lo que ven los demás en las clasificaciones y esquelas.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <input
            id="displayName"
            value={name}
            maxLength={40}
            onChange={(e) => setName(e.target.value)}
            className="h-10 w-full max-w-xs rounded-sm border-2 border-ink bg-card px-3"
          />
          <button
            onClick={saveName}
            disabled={!nameValid || trimmed === user.displayName || savingName}
            className="inline-flex h-10 items-center gap-2 rounded-sm bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-40"
          >
            {savingName && <Loader2 className="h-4 w-4 animate-spin" />} Guardar
          </button>
        </div>
        {!nameValid && <p className="mt-1 text-xs text-blood">Entre 2 y 40 caracteres.</p>}
        <p className="mt-3 text-xs text-muted-foreground">
          Email de la cuenta: <span className="text-foreground">{user.email}</span> (el de tu cuenta de Google; no se muestra a nadie).
        </p>
      </div>

      {/* Emails */}
      <div className="border-b border-ink py-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="kicker !text-foreground">Emails</p>
            <p className="mt-1 text-xs text-muted-foreground">Elige qué te llega a {user.email}. Todos los emails llevan un enlace para darte de baja.</p>
          </div>
          <Switch
            checked={!allOff}
            disabled={saving !== null}
            label="Recibir emails"
            onChange={(on) => patch("all", { emailOptOut: !on }, on ? "Emails activados" : "No te mandaremos ningún email")}
          />
        </div>
        <ul className={cn("mt-4 space-y-3", allOff && "opacity-50")}>
          {EMAIL_KINDS.map((k: EmailKind) => (
            <li key={k} className="flex items-start justify-between gap-4">
              <div className="text-sm">
                <p className="font-medium">{EMAIL_KIND_INFO[k].label}</p>
                <p className="text-xs text-muted-foreground">{EMAIL_KIND_INFO[k].description}</p>
              </div>
              <Switch
                checked={!allOff && prefs[k]}
                disabled={allOff || saving !== null}
                label={EMAIL_KIND_INFO[k].label}
                onChange={(on) => patch(k, { emailPrefs: { [k]: on } }, on ? "Activado" : "Desactivado")}
              />
            </li>
          ))}
        </ul>
        {allOff && <p className="mt-3 text-xs text-muted-foreground">Tienes todos los emails desactivados.</p>}
      </div>

      {/* Datos */}
      <div className="py-6">
        <p className="kicker !text-foreground">Tus datos</p>
        <p className="mt-1 max-w-2xl text-xs text-muted-foreground">
          Puedes descargar todo lo que guardamos sobre ti o borrar tu cuenta. Al borrarla desaparecen tu perfil, tus
          listas y tu cuenta; en los grupos donde jugabas con más gente, tu nombre se cambia por «Jugador eliminado» para
          no romper la partida de los demás. Los grupos donde estabas solo se borran. No se puede deshacer.{" "}
          <a href="/legal#privacidad" className="underline underline-offset-4">Política de privacidad</a>
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <button
            onClick={download}
            disabled={exporting}
            className="inline-flex h-10 items-center gap-2 rounded-sm border-2 border-ink px-4 text-sm font-semibold hover:bg-accent disabled:opacity-50"
          >
            {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Descargar mis datos
          </button>
          <button
            onClick={() => setDeleteOpen(true)}
            className="inline-flex h-10 items-center gap-2 rounded-sm border-2 border-blood px-4 text-sm font-semibold text-blood hover:bg-blood hover:text-white"
          >
            <Trash2 className="h-4 w-4" /> Borrar mi cuenta
          </button>
        </div>
      </div>

      <AlertDialog open={deleteOpen} onOpenChange={(o) => !deleting && setDeleteOpen(o)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Borrar tu cuenta para siempre?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm">
                <p>Se borrarán tu perfil, tus listas, tus logros y tu cuenta. Saldrás de todos tus grupos.</p>
                <p>Si eras el único administrador de un grupo, pasará a serlo quien lleve más tiempo en él.</p>
                <p>Escribe <strong className="text-foreground">BORRAR</strong> para confirmar.</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <input
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            placeholder="BORRAR"
            aria-label="Escribe BORRAR para confirmar"
            className="h-10 w-full rounded-sm border-2 border-ink bg-card px-3"
          />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
            <button
              onClick={destroy}
              disabled={confirm !== "BORRAR" || deleting}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-sm bg-blood px-4 text-sm font-semibold text-white disabled:opacity-40"
            >
              {deleting && <Loader2 className="h-4 w-4 animate-spin" />} Borrar mi cuenta
            </button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

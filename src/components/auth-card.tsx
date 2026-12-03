"use client";

import { auth } from "@/lib/firebase/clientApp";
import { InAppBrowserNotice } from "./in-app-browser-notice";
import { GoogleAuthProvider, signInWithPopup } from "firebase/auth";
import { Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

export function AuthCard() {
  const [busy, setBusy] = useState(false);

  const handleSignIn = async () => {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    setBusy(true);
    try {
      // El AuthProvider crea el usuario y su perfil al detectar la sesión
      await signInWithPopup(auth, provider);
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (code !== "auth/popup-closed-by-user" && code !== "auth/cancelled-popup-request") {
        console.error("Error al iniciar sesión:", error);
        toast.error(
          code === "auth/popup-blocked"
            ? "El navegador ha bloqueado la ventana de Google. Permite las ventanas emergentes."
            : "No se pudo iniciar sesión. Inténtalo de nuevo."
        );
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="esquela bg-card px-6 py-10 text-center sm:px-10">
      <p className="kicker">Acceso de jugadores</p>
      <h1 className="mt-3 text-4xl font-black">Firma aquí</h1>
      <p className="mx-auto mt-3 max-w-xs text-sm text-muted-foreground">
        Entra con tu cuenta de Google para crear un grupo o unirte al de tus
        amigos.
      </p>

      <div className="mt-6">
        <InAppBrowserNotice />
      </div>
      <button
        type="button"
        onClick={handleSignIn}
        disabled={busy}
        className="inline-flex h-12 w-full items-center justify-center gap-3 rounded-sm bg-primary px-6 font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-60"
      >
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden>
            <path
              fill="currentColor"
              d="M21.35 11.1H12v2.98h5.35c-.23 1.4-1.66 4.1-5.35 4.1-3.22 0-5.85-2.67-5.85-5.95S8.78 6.28 12 6.28c1.83 0 3.06.78 3.76 1.45l2.57-2.48C16.68 3.7 14.55 2.8 12 2.8 6.92 2.8 2.8 6.92 2.8 12s4.12 9.2 9.2 9.2c5.31 0 8.83-3.73 8.83-8.99 0-.6-.06-1.06-.13-1.51z"
            />
          </svg>
        )}
        Continuar con Google
      </button>

      <div className="rule-double my-8" />

      <ul className="space-y-2 text-left text-sm text-muted-foreground">
        <li>† Solo guardamos tu nombre, tu foto y tu email.</li>
        <li>† Los demás jugadores solo ven tu nombre.</li>
        <li>† Es un juego. No le deseamos el mal a nadie.</li>
      </ul>
      <p className="mt-6 text-xs text-muted-foreground">
        Al continuar aceptas los{" "}
        <a href="/legal" target="_blank" className="underline underline-offset-4">
          términos de uso y la política de privacidad
        </a>
        .
      </p>
    </div>
  );
}

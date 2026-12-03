"use client";

import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

export default function BajaPageWrapper() {
  return (
    <Suspense fallback={null}>
      <BajaPage />
    </Suspense>
  );
}

/** Darse de baja de los emails desde el enlace del correo, sin iniciar sesión. */
function BajaPage() {
  const params = useSearchParams();
  const u = params.get("u") ?? "";
  const t = params.get("t") ?? "";
  const [state, setState] = useState<"idle" | "busy" | "out" | "in" | "error">("idle");

  const send = async (subscribe: boolean) => {
    setState("busy");
    const res = await fetch("/api/unsubscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ u, t, subscribe }),
    }).catch(() => null);
    setState(res?.ok ? (subscribe ? "in" : "out") : "error");
  };

  return (
    <main className="paper flex flex-1 items-center justify-center px-4 py-12">
      <div className="esquela w-full max-w-md bg-card px-6 py-10 text-center">
        <p className="kicker">Emails de La Necroporra</p>
        {state === "out" ? (
          <>
            <h1 className="mt-3 text-3xl font-black">Hecho. No te escribiremos más.</h1>
            <p className="mt-3 text-sm text-muted-foreground">
              No recibirás ningún email de la app. Puedes volver a activarlos
              cuando quieras desde tu perfil o aquí mismo.
            </p>
            <button onClick={() => send(true)} className="mt-6 underline underline-offset-4">
              Me he equivocado, quiero seguir recibiéndolos
            </button>
          </>
        ) : state === "in" ? (
          <>
            <h1 className="mt-3 text-3xl font-black">Vuelves a estar suscrito</h1>
            <p className="mt-3 text-sm text-muted-foreground">
              Te llegará el resumen los meses en que alguien de tus grupos sume puntos.
            </p>
          </>
        ) : state === "error" || !u || !t ? (
          <>
            <h1 className="mt-3 text-3xl font-black">Enlace no válido</h1>
            <p className="mt-3 text-sm text-muted-foreground">
              Puedes desactivar los emails desde tu{" "}
              <Link href="/profile" className="underline underline-offset-4">perfil</Link>.
            </p>
          </>
        ) : (
          <>
            <h1 className="mt-3 text-3xl font-black">¿Dejar de recibir emails?</h1>
            <p className="mt-3 text-sm text-muted-foreground">
              Solo mandamos un resumen los meses en que alguien de tus grupos suma
              puntos. Si te das de baja no te llegará ningún email de la app.
            </p>
            <button
              onClick={() => send(false)}
              disabled={state === "busy"}
              className="mt-8 inline-flex h-12 w-full items-center justify-center gap-2 rounded-sm bg-primary font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-60"
            >
              {state === "busy" && <Loader2 className="h-4 w-4 animate-spin" />}
              Darme de baja
            </button>
          </>
        )}
      </div>
    </main>
  );
}

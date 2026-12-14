"use client";

import { EMAIL_KIND_INFO, isEmailKind, type EmailKind } from "@/lib/email-prefs";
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

type Done = { kind: EmailKind | null; subscribed: boolean };

/** Darse de baja de los emails desde el enlace del correo, sin iniciar sesión. */
function BajaPage() {
  const params = useSearchParams();
  const u = params.get("u") ?? "";
  const t = params.get("t") ?? "";
  const k = params.get("k");
  const kind: EmailKind | null = isEmailKind(k) ? k : null;
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const [error, setError] = useState(false);

  const send = async (which: EmailKind | null, subscribe: boolean) => {
    setBusy(true);
    const res = await fetch("/api/unsubscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ u, t, kind: which, subscribe }),
    }).catch(() => null);
    setBusy(false);
    if (res?.ok) setDone({ kind: which, subscribed: subscribe });
    else setError(true);
  };

  const btn =
    "inline-flex h-12 w-full items-center justify-center gap-2 rounded-sm font-semibold disabled:opacity-60";

  let body: React.ReactNode;
  if (error || !u || !t) {
    body = (
      <>
        <h1 className="mt-3 text-3xl font-black">Enlace no válido</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          Puedes elegir qué emails recibir desde tu{" "}
          <Link href="/profile" className="underline underline-offset-4">perfil</Link>.
        </p>
      </>
    );
  } else if (done) {
    const what = done.kind ? `los emails de «${EMAIL_KIND_INFO[done.kind].label.toLowerCase()}»` : "ningún email de la app";
    body = done.subscribed ? (
      <>
        <h1 className="mt-3 text-3xl font-black">Vuelves a estar suscrito</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          Te llegarán {done.kind ? what : "los emails de la app"}. Puedes ajustarlo en tu perfil.
        </p>
      </>
    ) : (
      <>
        <h1 className="mt-3 text-3xl font-black">Hecho</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          {done.kind ? `Ya no recibirás ${what}.` : "No recibirás ningún email de la app."} Puedes cambiarlo
          cuando quieras desde tu{" "}
          <Link href="/profile" className="underline underline-offset-4">perfil</Link>.
        </p>
        <div className="mt-6 space-y-3">
          {done.kind && (
            <button onClick={() => send(null, false)} disabled={busy} className={`${btn} border-2 border-ink`}>
              No quiero ningún email
            </button>
          )}
          <button onClick={() => send(done.kind, true)} className="underline underline-offset-4">
            Me he equivocado, deshacer
          </button>
        </div>
      </>
    );
  } else {
    body = (
      <>
        <h1 className="mt-3 text-3xl font-black">¿Dejar de recibir emails?</h1>
        {kind ? (
          <p className="mt-3 text-sm text-muted-foreground">
            <strong className="text-foreground">{EMAIL_KIND_INFO[kind].label}</strong>:{" "}
            {EMAIL_KIND_INFO[kind].description}
          </p>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">
            Si te das de baja no te llegará ningún email de la app.
          </p>
        )}
        <div className="mt-8 space-y-3">
          {kind && (
            <button
              onClick={() => send(kind, false)}
              disabled={busy}
              className={`${btn} bg-primary text-primary-foreground hover:opacity-90`}
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              Solo dejar estos
            </button>
          )}
          <button
            onClick={() => send(null, false)}
            disabled={busy}
            className={`${btn} ${kind ? "border-2 border-ink" : "bg-primary text-primary-foreground hover:opacity-90"}`}
          >
            {busy && !kind && <Loader2 className="h-4 w-4 animate-spin" />}
            No quiero ningún email
          </button>
        </div>
        <p className="mt-6 text-xs text-muted-foreground">
          Para elegir uno a uno, entra en tu{" "}
          <Link href="/profile" className="underline underline-offset-4">perfil</Link>.
        </p>
      </>
    );
  }

  return (
    <main className="paper flex flex-1 items-center justify-center px-4 py-12">
      <div className="esquela w-full max-w-md bg-card px-6 py-10 text-center">
        <p className="kicker">Emails de La Necroporra</p>
        {body}
      </div>
    </main>
  );
}

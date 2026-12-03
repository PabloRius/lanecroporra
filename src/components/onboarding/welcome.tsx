"use client";

import { ArrowRight, Link2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

/** Saca el código de invitación de un enlace pegado (o del código suelto). */
export function inviteCodeFrom(input: string): string | null {
  const text = input.trim();
  if (!text) return null;
  const fromUrl = text.match(/\/invite\/([A-Za-z0-9-]{6,})/);
  if (fromUrl) return fromUrl[1];
  return /^[A-Za-z0-9-]{6,}$/.test(text) ? text : null;
}

/**
 * Bienvenida para quien aún no está en ningún grupo: la app no sirve de nada
 * sin grupo, así que solo hay dos caminos y los dos son obvios.
 */
export function Welcome({ name }: { name?: string }) {
  const router = useRouter();
  const [link, setLink] = useState("");
  const [error, setError] = useState<string | null>(null);

  const join = (e: React.FormEvent) => {
    e.preventDefault();
    const code = inviteCodeFrom(link);
    if (!code) {
      setError("Eso no parece un enlace de invitación. Pega el enlace completo que te pasaron.");
      return;
    }
    router.push(`/invite/${code}`);
  };

  return (
    <div className="paper min-h-full px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <div className="mx-auto max-w-3xl">
        <p className="kicker">Bienvenida</p>
        <h1 className="mt-2 text-4xl font-black leading-none sm:text-6xl">
          {name ? `Hola, ${name.split(" ")[0]}.` : "Hola."}
          <br />
          <span className="font-medium italic">Te falta un grupo.</span>
        </h1>
        <p className="mt-4 max-w-xl text-lg text-muted-foreground">
          La necroporra se juega en grupo: tus amigos, tu familia, los del
          trabajo. Elige cómo empiezas:
        </p>

        <div className="mt-8 grid gap-4 md:grid-cols-[1.3fr_1fr]">
          {/* Camino principal */}
          <section className="esquela flex flex-col bg-card p-6">
            <p className="kicker !text-blood">Recomendado</p>
            <h2 className="mt-1 text-2xl font-black">Crea tu grupo</h2>
            <ol className="mt-3 flex-1 space-y-2 text-sm">
              {[
                "Le pones nombre (y cuántos famosos lleva cada lista).",
                "Te damos un enlace para pasarlo por WhatsApp.",
                "Cada uno hace su lista antes del 1 de febrero.",
              ].map((t, i) => (
                <li key={t} className="flex gap-3">
                  <span className="num font-serif font-black text-blood">{i + 1}</span>
                  <span>{t}</span>
                </li>
              ))}
            </ol>
            <Link
              href="/dashboard/create-group"
              className="group mt-6 inline-flex h-12 items-center justify-center gap-2 rounded-sm bg-primary px-6 font-semibold text-primary-foreground hover:opacity-90"
            >
              Crear mi grupo
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </Link>
            <p className="mt-2 text-center text-xs text-muted-foreground">Un minuto. Gratis.</p>
          </section>

          {/* Camino secundario */}
          <section className="flex flex-col border-2 border-ink bg-card p-6">
            <h2 className="text-2xl font-black">Me han invitado</h2>
            <p className="mt-2 flex-1 text-sm text-muted-foreground">
              Abre el enlace que te pasaron, o pégalo aquí:
            </p>
            <form onSubmit={join} className="mt-4 space-y-2">
              <label className="relative block">
                <Link2 className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={link}
                  onChange={(e) => {
                    setLink(e.target.value);
                    setError(null);
                  }}
                  placeholder="lanecroporra.com/invite/…"
                  aria-label="Enlace de invitación"
                  className="h-11 w-full rounded-sm border-2 border-ink bg-background pl-9 pr-3 text-sm"
                />
              </label>
              {error && <p className="text-xs text-blood">{error}</p>}
              <button
                type="submit"
                className="h-11 w-full rounded-sm border-2 border-ink text-sm font-semibold hover:bg-accent"
              >
                Ir a la invitación
              </button>
            </form>
          </section>
        </div>

        <p className="mt-8 text-sm text-muted-foreground">
          ¿Primera vez?{" "}
          <Link href="/como-jugar" className="underline underline-offset-4 hover:text-foreground">
            Así funciona el juego
          </Link>
          .
        </p>
      </div>
    </div>
  );
}

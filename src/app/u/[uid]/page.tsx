"use client";

import { Achievements } from "@/components/achievements";
import { formatDate, toDate } from "@/lib/dates";
import { getProfile } from "@/lib/firestore/users";
import { cn } from "@/lib/utils";
import { ProfileDoc } from "@/models/User";
import { useAuth } from "@/providers/auth-provider";
import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useEffect, useState } from "react";

/** Perfil público de un jugador: lo que el servidor calcula cada día. */
export default function PublicProfilePage({ params }: { params: Promise<{ uid: string }> }) {
  const { uid } = use(params);
  const router = useRouter();
  const { currentUser, loading } = useAuth();
  const [profile, setProfile] = useState<ProfileDoc | null | undefined>(undefined);

  useEffect(() => {
    if (!loading && !currentUser) router.replace(`/login?returnUrl=/u/${uid}`);
  }, [loading, currentUser, router, uid]);

  useEffect(() => {
    if (!currentUser) return;
    getProfile(uid).then(setProfile);
  }, [uid, currentUser]);

  if (loading || profile === undefined) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <Loader2 className="animate-spin" />
      </div>
    );
  }
  if (!profile) {
    return (
      <main className="paper flex flex-1 items-center justify-center p-6 text-center">
        <h1 className="text-3xl font-black">Jugador no encontrado</h1>
      </main>
    );
  }

  const c = profile.career;
  const isMe = currentUser?.uid === uid;
  const updated = toDate(c?.updatedAt);

  return (
    <main className="paper flex-1">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:py-12">
        <header className="flex items-center gap-5 border-b-2 border-ink pb-8">
          {profile.photoURL ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={profile.photoURL}
              alt=""
              referrerPolicy="no-referrer"
              className="h-20 w-20 shrink-0 border-2 border-ink object-cover grayscale sm:h-24 sm:w-24"
            />
          ) : (
            <div className="grid h-20 w-20 shrink-0 place-items-center border-2 border-ink font-serif text-3xl font-black sm:h-24 sm:w-24">
              {profile.displayName.slice(0, 1).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <p className="kicker">Ficha de jugador</p>
            <h1 className="mt-1 break-words text-4xl font-black leading-none sm:text-5xl">
              {profile.displayName}
            </h1>
            {isMe && (
              <Link href="/profile" className="mt-2 inline-block text-sm underline underline-offset-4">
                Ir a mi perfil
              </Link>
            )}
          </div>
        </header>

        {!c ? (
          <p className="py-10 font-serif italic text-muted-foreground">
            Todavía no hay estadísticas de este jugador. Se calculan una vez al día.
          </p>
        ) : (
          <>
            <dl className="grid grid-cols-3 border-b-2 border-ink">
              {(
                [
                  ["Títulos", c.wins],
                  ["Puntos", c.totalPoints],
                  ["Temporadas", c.seasonsPlayed],
                ] as const
              ).map(([label, value], i) => (
                <div key={label} className={cn("py-5", i > 0 && "border-l border-ink pl-4")}>
                  <dt className="kicker">{label}</dt>
                  <dd className="num mt-1 font-serif text-3xl font-black sm:text-4xl">{value}</dd>
                </div>
              ))}
            </dl>

            <section className="py-8">
              <h2 className="mb-4 text-2xl font-black">Logros</h2>
              <Achievements earned={c.achievements} />
            </section>

            <div className="grid gap-10 border-t-2 border-ink pt-8 lg:grid-cols-[1fr_20rem]">
              <section>
                <h2 className="mb-4 text-2xl font-black">Temporadas</h2>
                <ul className="border-t-2 border-ink">
                  {c.seasons.map((s, i) => (
                    <li key={i} className="flex items-center gap-4 border-b border-ink py-3">
                      <span className="num w-14 font-serif text-xl font-black">{s.season}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{s.groupName}</span>
                        <span className="kicker">
                          {s.live ? (s.rank ? `En juego · ${s.rank}º de ${s.players}` : "Listas abiertas") : `${s.rank}º de ${s.players}`}
                        </span>
                      </span>
                      {s.won && <span title="Campeón">🏆</span>}
                      <span className="num font-serif text-2xl font-black">{s.points}</span>
                    </li>
                  ))}
                </ul>
              </section>
              <section>
                <h2 className="mb-4 text-2xl font-black">Aciertos</h2>
                {c.hits.length ? (
                  <ul className="space-y-2">
                    {c.hits.map((h, i) => (
                      <li key={i} className="border-l-2 border-blood pl-3">
                        <p className="font-medium">† {h.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {h.diedAt ? formatDate(new Date(h.diedAt)) : h.season} · {h.groupName}
                        </p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="font-serif italic text-muted-foreground">Ninguno todavía.</p>
                )}
              </section>
            </div>
            {updated && <p className="kicker mt-8">Actualizado el {formatDate(updated, true)}</p>}
          </>
        )}
      </div>
    </main>
  );
}

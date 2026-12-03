"use client";

import { Achievements } from "@/components/achievements";
import { ACHIEVEMENT_ORDER } from "@/lib/career";
import { formatDate } from "@/lib/dates";
import { auth } from "@/lib/firebase/clientApp";
import { Career, getCareer } from "@/lib/firestore/stats";
import { setEmailOptOut } from "@/lib/firestore/users";
import { cn } from "@/lib/utils";
import { isGlobalAdmin } from "@/models/User";
import { useAuth } from "@/providers/auth-provider";
import { signOut } from "firebase/auth";
import { Loader2, LogOut } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";

export default function ProfilePage() {
  const router = useRouter();
  const { currentUser, userDoc: user, loading, reloadUserDoc } = useAuth();
  const [career, setCareer] = useState<Career | null>(null);

  useEffect(() => {
    if (!loading && !currentUser) router.replace("/login?returnUrl=/profile");
  }, [currentUser, loading, router]);

  useEffect(() => {
    if (!currentUser || !user) return;
    getCareer(currentUser.uid, user.groups).then(setCareer).catch(console.error);
  }, [currentUser, user]);

  if (loading || !currentUser || !user) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <Loader2 className="animate-spin" />
      </div>
    );
  }

  const best = career?.seasons.filter((s) => !s.live).sort((a, b) => b.points - a.points)[0];

  return (
    <main className="paper flex-1">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:py-12">
        {/* Ficha */}
        <header className="flex flex-col gap-6 border-b-2 border-ink pb-8 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex items-center gap-5">
            {user.photoURL ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={user.photoURL}
                alt=""
                referrerPolicy="no-referrer"
                className="h-20 w-20 shrink-0 border-2 border-ink object-cover grayscale sm:h-24 sm:w-24"
              />
            ) : (
              <div className="grid h-20 w-20 shrink-0 place-items-center border-2 border-ink font-serif text-3xl font-black sm:h-24 sm:w-24">
                {user.displayName.slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="kicker">
                Jugador desde {formatDate(user.createdAt)}
                {isGlobalAdmin(user) && " · Admin"}
              </p>
              <h1 className="mt-1 break-words text-4xl font-black leading-none sm:text-5xl">
                {user.displayName}
              </h1>
              <p className="mt-1 truncate text-sm text-muted-foreground">{user.email}</p>
            </div>
          </div>
          <button
            onClick={async () => {
              await signOut(auth);
              router.push("/");
            }}
            className="inline-flex h-9 items-center gap-2 self-start rounded-sm border border-ink px-3 text-sm hover:bg-accent sm:self-auto"
          >
            <LogOut className="h-4 w-4" /> Cerrar sesión
          </button>
        </header>

        <label className="flex cursor-pointer items-start gap-3 border-b border-ink py-4 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 accent-[var(--blood)]"
            checked={!user.emailOptOut}
            onChange={async (e) => {
              // Leer antes de esperar: la casilla es controlada y vuelve a su valor
              const wantsEmails = e.target.checked;
              try {
                await setEmailOptOut(currentUser.uid, !wantsEmails);
                await reloadUserDoc();
                toast.success(wantsEmails ? "Recibirás el resumen mensual" : "No te mandaremos más emails");
              } catch {
                toast.error("No se pudo guardar");
              }
            }}
          />
          <span>
            <strong>Resumen mensual por email.</strong>{" "}
            <span className="text-muted-foreground">
              Un email por grupo, solo los meses en que alguien de ese grupo suma
              puntos, a {user.email}. Desmárcalo para no recibir ningún email de la
              app; puedes volver a activarlo cuando quieras.{" "}
              <a href="/legal" className="underline underline-offset-4">Privacidad</a>
            </span>
          </span>
        </label>

        {!career ? (
          <div className="flex justify-center py-16">
            <Loader2 className="animate-spin" />
          </div>
        ) : (
          <>
            {/* Números */}
            <dl className="grid grid-cols-2 border-b-2 border-ink sm:grid-cols-4">
              {[
                ["Títulos", career.wins],
                ["Puntos totales", career.totalPoints],
                ["Temporadas", career.seasons.length],
                ["Mejor temporada", best ? `${best.points} (${best.season})` : "—"],
              ].map(([label, value], i) => (
                <div
                  key={label}
                  className={cn(
                    "py-5 pr-3",
                    i % 2 === 0 && "border-r border-ink",
                    i < 2 && "border-b border-ink sm:border-b-0",
                    i > 0 && "sm:pl-5",
                    i === 1 && "pl-5 sm:border-r",
                    i === 3 && "pl-5 sm:border-r-0"
                  )}
                >
                  <dt className="kicker">{label}</dt>
                  <dd className="num mt-1 font-serif text-3xl font-black sm:text-4xl">{value}</dd>
                </div>
              ))}
            </dl>

            <section className="border-b-2 border-ink py-8">
              <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
                <h2 className="text-2xl font-black">Logros</h2>
                <span className="kicker">
                  {career.achievements.length} de {ACHIEVEMENT_ORDER.length} ·{" "}
                  <Link href={`/u/${currentUser.uid}`} className="underline underline-offset-4 hover:text-foreground">
                    ver mi perfil público
                  </Link>
                </span>
              </div>
              <Achievements earned={career.achievements} showLocked />
            </section>

            <div className="grid gap-10 py-8 lg:grid-cols-[1fr_20rem]">
              {/* Temporadas */}
              <section>
                <h2 className="mb-4 text-2xl font-black">Temporada a temporada</h2>
                {career.seasons.length === 0 ? (
                  <p className="text-muted-foreground">
                    Aún no has jugado ninguna temporada.{" "}
                    <Link href="/dashboard" className="underline underline-offset-4">
                      Ve a tus grupos
                    </Link>{" "}
                    y haz tu primera lista.
                  </p>
                ) : (
                  <ul className="border-t-2 border-ink">
                    {career.seasons.map((s) => (
                      <li key={`${s.groupId}-${s.season}`} className="border-b border-ink">
                        <Link
                          href={`/dashboard/${s.groupId}`}
                          className="flex items-center gap-4 py-3 hover:bg-accent/60"
                        >
                          <span className="num w-14 shrink-0 font-serif text-xl font-black">
                            {s.season}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium">{s.groupName}</span>
                            <span className="kicker">
                              {s.live
                                ? s.rank
                                  ? `En juego · vas ${s.rank}º de ${s.players}`
                                  : "Listas abiertas"
                                : `${s.rank}º de ${s.players}`}
                            </span>
                          </span>
                          {s.won && <span title="Campeón">🏆</span>}
                          <span className="num font-serif text-2xl font-black">{s.points}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Aciertos */}
              <section>
                <h2 className="mb-4 text-2xl font-black">Mis aciertos</h2>
                {career.hits.length === 0 ? (
                  <p className="font-serif italic text-muted-foreground">
                    Ni uno todavía. La paciencia es una virtud.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {career.hits.map((h, i) => (
                      <li key={i} className="border-l-2 border-blood pl-3">
                        <p className="font-medium">† {h.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {h.diedAt ? formatDate(new Date(h.diedAt)) : h.season} · {h.groupName}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </>
        )}
      </div>
    </main>
  );
}

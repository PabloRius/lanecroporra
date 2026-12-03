import { posts } from "@/content/blog";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Blog de la necroporra: guías, reglas y temporada",
  description:
    "Guías para jugar a la necroporra con tus amigos: qué es, cómo organizarla, reglas y variantes, y las fechas de la temporada.",
  alternates: { canonical: "/blog" },
};

const fmt = (iso: string) =>
  new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));

export default function BlogIndex() {
  const sorted = [...posts].sort((a, b) => b.date.localeCompare(a.date));
  return (
    <main className="paper flex-1">
      <div className="mx-auto max-w-4xl px-4 py-10 sm:py-14">
        <header className="border-b-[3px] border-double border-ink pb-6">
          <p className="kicker">Sección</p>
          <h1 className="mt-2 text-5xl font-black sm:text-6xl">El blog</h1>
          <p className="mt-3 text-lg text-muted-foreground">
            Todo lo que necesitas para montar y ganar tu necroporra.
          </p>
        </header>
        <ul className="grid gap-x-10 sm:grid-cols-2">
          {sorted.map((p) => (
            <li key={p.slug} className="border-b border-ink py-6">
              <p className="kicker !text-blood">{p.kicker}</p>
              <h2 className="mt-1 text-2xl font-black leading-tight">
                <Link href={`/blog/${p.slug}`} className="hover:underline">
                  {p.title}
                </Link>
              </h2>
              <p className="mt-2 text-sm text-muted-foreground">{p.description}</p>
              <p className="kicker mt-3">
                {fmt(p.date)} · {p.minutes} min
              </p>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}

import { seasonDeadlineCap, seasonListsOpenAt, upcomingSeason } from "@/lib/season";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { AUTHOR } from "@/lib/author";
import { posts } from "@/content/blog";

// Regenerar a diario para que la edición y la fecha no se queden viejas
export const revalidate = 86400;

const steps = [
  {
    n: "I",
    title: "Monta tu grupo",
    text: "Crea una porra y pasa el enlace por el grupo de WhatsApp. Cada año se reutiliza con la misma gente.",
  },
  {
    n: "II",
    title: "Haz tu lista",
    text: "Busca famosos en Wikidata y elige a tus candidatos. Nadie ve las listas de los demás hasta el cierre.",
  },
  {
    n: "III",
    title: "Espera",
    text: "El 1 de febrero se cierran todas las listas. A partir de ahí, cada fallecimiento de tu lista suma un punto.",
  },
  {
    n: "IV",
    title: "Gloria (efímera)",
    text: "El 31 de diciembre gana quien más puntos tenga. El historial guarda todas las temporadas.",
  },
];

const rules = [
  "Un punto por cada famoso de tu lista que fallezca entre el cierre de listas y el 31 de diciembre.",
  "Las muertes anteriores al cierre no cuentan, aunque Wikidata tarde en enterarse.",
  "Cada grupo decide cuántos nombres lleva cada lista.",
  "Quien no envía lista sigue en el grupo, pero no entra en la clasificación.",
  "Las listas son secretas hasta el cierre. Después, todo el mundo ve las de todos.",
];

export default function Home() {
  const season = upcomingSeason();
  const deadline = seasonDeadlineCap(season);
  const today = new Intl.DateTimeFormat("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/Madrid",
  }).format(new Date());
  const opensAt = seasonListsOpenAt(season);
  const notOpenYet = Date.now() < opensAt.getTime();
  const target = notOpenYet ? opensAt : deadline;
  const daysLeft = Math.max(0, Math.ceil((target.getTime() - Date.now()) / 86400000));

  return (
    <div className="paper flex-1">
      <main className="mx-auto max-w-6xl px-4 pb-20 pt-6 sm:pt-10">
        {/* Línea de fecha */}
        <div className="kicker flex flex-wrap items-center justify-between gap-2 border-b border-ink pb-2">
          <span className="first-letter:uppercase">{today}</span>
          <span>Edición {season}</span>
          <span className="hidden sm:inline">Precio: tu dignidad</span>
        </div>

        {/* Titular */}
        <section className="grid gap-8 border-b-2 border-ink py-10 lg:grid-cols-[1fr_20rem] lg:gap-12 lg:py-14">
          <div>
            <p className="kicker mb-4 !text-blood">Última hora</p>
            <h1 className="text-5xl font-black leading-[0.95] tracking-tight sm:text-7xl lg:text-8xl">
              Haz tu lista.
              <br />
              <span className="font-medium italic">Que decida el destino.</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted-foreground">
              <strong className="font-semibold text-foreground">La necroporra online</strong>: la
              porra anual de famosos más incómoda de España. Eliges famosos con
              tus amigos, el año hace el resto y nosotros llevamos la cuenta.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link
                href="/dashboard"
                className="group inline-flex h-12 items-center gap-3 rounded-sm bg-primary px-6 text-base font-semibold text-primary-foreground hover:opacity-90"
              >
                Jugar la temporada {season}
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </Link>
              <span className="text-sm text-muted-foreground">
                Gratis. Con tu cuenta de Google.
              </span>
            </div>
          </div>

          {/* Recuadro de plazo */}
          <aside className="esquela self-start bg-card p-6 text-center">
            <p className="kicker">{notOpenYet ? "Apertura de listas" : "Cierre de listas"}</p>
            <p className="num mt-3 font-serif text-6xl font-black">{daysLeft}</p>
            <p className="text-sm text-muted-foreground">
              {daysLeft === 1 ? "día" : "días"} hasta el
            </p>
            <p className="mt-1 font-serif text-xl font-bold">
              {notOpenYet ? `1 de diciembre de ${season - 1}` : `1 de febrero de ${season}`}
            </p>
            <div className="rule-double my-4" />
            <p className="text-sm leading-relaxed text-muted-foreground">
              Las listas se hacen del 1 de diciembre al 1 de febrero. Después no
              se admiten listas nuevas. Sin excepciones, sin prórrogas.
            </p>
          </aside>
        </section>

        {/* Qué es (respuesta directa para buscadores) */}
        <section className="grid gap-6 border-b-2 border-ink py-10 md:grid-cols-[16rem_1fr]">
          <h2 className="text-3xl font-black">¿Qué es la necroporra?</h2>
          <div className="text-[17px] leading-relaxed">
            <p>
              La <strong>necroporra</strong> es la porra anual de famosos: cada jugador hace una lista de personas
              conocidas al empezar el año y suma un punto por cada una que fallezca antes del 31 de diciembre. Gana
              quien más puntos tenga. En inglés se llama <em>dead pool</em>.
            </p>
            <p className="mt-3 text-muted-foreground">
              Aquí la juegas online y gratis con tus amigos: tú haces la lista y nosotros llevamos la cuenta. Más en{" "}
              <Link href="/blog/que-es-una-necroporra" className="underline underline-offset-4 hover:text-foreground">
                qué es una necroporra
              </Link>{" "}
              y en las{" "}
              <Link href="/blog/necroporra-2027-fechas" className="underline underline-offset-4 hover:text-foreground">
                fechas de la necroporra {season}
              </Link>
              .
            </p>
          </div>
        </section>

        {/* Cómo se juega */}
        <section className="py-10">
          <div className="mb-6 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-3xl font-black">Cómo se juega</h2>
            <Link href="/como-jugar" className="text-sm underline underline-offset-4 hover:text-foreground">
              Reglas completas y preguntas frecuentes →
            </Link>
          </div>
          <ol className="grid border-t border-ink sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((step, i) => (
              <li
                key={step.n}
                className={`border-b border-ink py-6 sm:px-5 ${
                  i % 2 === 0 ? "sm:border-r" : ""
                } ${i < 3 ? "lg:border-r" : "lg:border-r-0"}`}
              >
                <span className="font-serif text-4xl font-black text-blood">
                  {step.n}
                </span>
                <h3 className="mt-2 text-xl font-bold">{step.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  {step.text}
                </p>
              </li>
            ))}
          </ol>
        </section>

        {/* Reglas + aviso */}
        <section className="grid gap-10 border-t-2 border-ink pt-10 md:grid-cols-2">
          <div>
            <h2 className="mb-4 text-3xl font-black">El reglamento</h2>
            <ul className="space-y-3 text-[15px] leading-relaxed">
              {rules.map((rule) => (
                <li key={rule} className="flex gap-3">
                  <span className="mt-0.5 text-blood">†</span>
                  <span>{rule}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="md:border-l md:border-ink md:pl-10">
            <h2 className="mb-4 text-3xl font-black">Nota de la redacción</h2>
            <p className="font-serif text-lg italic leading-relaxed">
              «Esto es un juego entre amigos basado en una tradición de
              internet. No deseamos el mal a nadie y tratamos a todo el mundo
              con el respeto que se merece.»
            </p>
            <p className="mt-4 text-sm text-muted-foreground">
              Todos los datos salen de fuentes públicas (Wikidata). El código
              es abierto y está en{" "}
              <a
                href="https://github.com/PabloRius/lanecroporra"
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-4 hover:text-foreground"
              >
                GitHub
              </a>
              .
            </p>
          </div>
        </section>
        {/* Del blog */}
        <section className="mt-12 border-t-2 border-ink pt-10">
          <div className="mb-6 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-3xl font-black">Del blog</h2>
            <Link href="/blog" className="text-sm underline underline-offset-4 hover:text-foreground">
              Todos los artículos →
            </Link>
          </div>
          <ul className="grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
            {[...posts]
              .sort((a, b) => (b.updated ?? b.date).localeCompare(a.updated ?? a.date))
              .map((p) => (
                <li key={p.slug} className="border-t border-ink py-4">
                  <p className="kicker !text-blood">{p.kicker}</p>
                  <Link href={`/blog/${p.slug}`} className="mt-1 block font-serif text-xl font-bold leading-tight hover:underline">
                    {p.title}
                  </Link>
                </li>
              ))}
          </ul>
        </section>
      </main>

      <footer className="border-t-2 border-ink">
        <div className="kicker mx-auto flex max-w-6xl flex-wrap justify-between gap-2 px-4 py-6">
          <span>La Necroporra · {new Date().getFullYear()}</span>
          <Link href="/como-jugar" className="hover:text-foreground">Cómo jugar</Link>
          <Link href="/blog" className="hover:text-foreground">Blog</Link>
          <Link href="/legal" className="hover:text-foreground">Términos y privacidad</Link>
          <a href={AUTHOR.url} className="hover:text-foreground">
            Hecho por {AUTHOR.name}
          </a>
        </div>
      </footer>
    </div>
  );
}

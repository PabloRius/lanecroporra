import type { Metadata } from "next";
import Link from "next/link";
import { AUTHOR } from "@/lib/author";
import { posts } from "@/content/blog";

export const metadata: Metadata = {
  title: "Cómo jugar a la necroporra: reglas, puntos y preguntas frecuentes",
  description:
    "Qué es una necroporra, cómo se juega con amigos, cuándo se hacen las listas, cómo se ganan puntos y cómo montar la tuya online gratis en un minuto.",
  alternates: { canonical: "/como-jugar" },
  openGraph: {
    title: "Cómo jugar a la necroporra",
    description: "Reglas, puntos y preguntas frecuentes de la porra de famosos más incómoda.",
    url: "/como-jugar",
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "La Necroporra" }],
  },
};

const faqs: Array<{ q: string; a: string }> = [
  {
    q: "¿Qué es una necroporra?",
    a: "Es una porra entre amigos en la que cada jugador hace una lista de personas famosas al empezar el año. Cada famoso de tu lista que fallezca durante el año te da un punto, y al final gana quien más puntos tenga. También se la conoce como dead pool.",
  },
  {
    q: "¿Se juega dinero?",
    a: "No. La Necroporra es gratis y no tiene apuestas ni premios. Es un juego de humor negro entre amigos; lo que os juguéis por vuestra cuenta (una cena, una ronda) es cosa del grupo.",
  },
  {
    q: "¿Cuándo hay que hacer la lista?",
    a: "Las listas se abren el 1 de diciembre y se cierran como muy tarde el 1 de febrero. Cada grupo puede adelantar el cierre, pero nunca antes del 1 de enero. Hasta el cierre puedes cambiar tu lista cuantas veces quieras.",
  },
  {
    q: "¿Cómo se cuentan los puntos?",
    a: "Un punto por cada famoso de tu lista que fallezca entre el cierre de listas y el 31 de diciembre. Las muertes anteriores al cierre no cuentan. Los fallecimientos se detectan automáticamente con Wikidata y se confirman a las 48 horas para evitar bulos.",
  },
  {
    q: "¿Cuántos famosos lleva cada lista?",
    a: "Lo decide quien crea el grupo: entre 1 y 100. Lo habitual son entre 5 y 15. Se puede jugar con la lista incompleta.",
  },
  {
    q: "¿Se pueden poner reglas de edad?",
    a: "Sí. Cada grupo puede limitar cuántos famosos de cierta edad o más lleva cada lista (por ejemplo, máximo 2 de 90 años o más) y reservar huecos para los más jóvenes (por ejemplo, 2 huecos para menores de 70). La edad se cuenta a 1 de enero del año de la temporada. Si Wikidata no sabe la edad de alguien, solo cabe en los huecos de cualquier edad. Solo se puede elegir a gente de entre 16 y 110 años.",
  },
  {
    q: "¿Qué pasa si cambian las reglas con mi lista ya hecha?",
    a: "Las reglas se pueden cambiar hasta dos semanas antes del cierre. Si tu lista deja de cumplirlas, salen los últimos famosos que añadiste de los que sobran. Se quedan como fantasmas en tu lista, por si quieres recuperarlos en lugar de otro, y verás un aviso al entrar. Al cerrar las listas se vuelven a comprobar las edades con Wikidata y se quita lo que no cumpla.",
  },
  {
    q: "¿Pueden ver mi lista los demás?",
    a: "No hasta que se cierran las listas. Después, todos los miembros del grupo ven las listas de todos, y queda un acta de cierre con la fecha y la hora como prueba.",
  },
  {
    q: "¿Qué pasa si alguien no hace su lista?",
    a: "Sigue en el grupo pero no entra en la clasificación de esa temporada. Podrá jugar la siguiente.",
  },
  {
    q: "¿Cómo invito a mis amigos?",
    a: "Al crear el grupo recibes un enlace. Pásalo por WhatsApp: quien lo abra entra con su cuenta de Google y se une con un toque.",
  },
  {
    q: "¿El grupo sirve para varios años?",
    a: "Sí. Cada 1 de diciembre el grupo pasa solo a la temporada siguiente con los mismos miembros, y el historial guarda las clasificaciones, títulos y récords de todos los años.",
  },
];

const steps = [
  { title: "Crea el grupo", text: "Ponle nombre y decide cuántos famosos lleva cada lista." },
  { title: "Invita a tu gente", text: "Comparte el enlace por WhatsApp. Se entra con Google." },
  { title: "Haz tu lista", text: "Busca famosos en Wikidata y elige a tus candidatos antes del cierre." },
  { title: "Espera", text: "Cada fallecimiento confirmado suma un punto a quien lo llevaba." },
  { title: "Gloria", text: "El 31 de diciembre se cierra la clasificación y queda en el historial." },
];

export default function ComoJugarPage() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "FAQPage",
        mainEntity: faqs.map((f) => ({
          "@type": "Question",
          name: f.q,
          acceptedAnswer: { "@type": "Answer", text: f.a },
        })),
      },
      {
        "@type": "HowTo",
        name: "Cómo montar una necroporra con tus amigos",
        totalTime: "PT2M",
        step: steps.map((s, i) => ({ "@type": "HowToStep", position: i + 1, name: s.title, text: s.text })),
      },
    ],
  };

  return (
    <main className="paper flex-1">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <article className="mx-auto max-w-3xl px-4 py-10 sm:py-14">
        <header className="border-b-[3px] border-double border-ink pb-6">
          <p className="kicker">Guía</p>
          <h1 className="mt-2 text-4xl font-black leading-tight sm:text-6xl">
            Cómo jugar a la necroporra
          </h1>
          <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
            La necroporra es la porra anual de famosos: cada uno hace su lista al
            empezar el año y suma un punto por cada uno que fallezca. Aquí tienes
            las reglas y cómo montar la tuya online, gratis y sin hojas de cálculo.
          </p>
        </header>

        <section className="border-b border-ink py-8">
          <h2 className="mb-3 text-3xl font-black">¿Qué es la necroporra?</h2>
          <p className="text-lg leading-relaxed">
            La <strong>necroporra</strong> (en inglés, <em>dead pool</em>) es una porra entre amigos: al empezar el año
            cada jugador hace una lista de personas famosas y suma un punto por cada una que fallezca antes del 31 de
            diciembre. Gana quien más puntos tenga. Es humor negro, sin dinero de por medio.
          </p>
          <p className="mt-3 text-muted-foreground">
            Su origen, cómo se juega hoy y por qué engancha:{" "}
            <Link href="/blog/que-es-una-necroporra" className="underline underline-offset-4">qué es una necroporra</Link>.
          </p>
        </section>

        <section className="py-8">
          <h2 className="mb-4 text-3xl font-black">En cinco pasos</h2>
          <ol className="space-y-4">
            {steps.map((s, i) => (
              <li key={s.title} className="flex gap-4">
                <span className="num w-8 shrink-0 font-serif text-3xl font-black text-blood">{i + 1}</span>
                <div>
                  <h3 className="text-xl font-bold">{s.title}</h3>
                  <p className="text-muted-foreground">{s.text}</p>
                </div>
              </li>
            ))}
          </ol>
          <Link
            href="/dashboard"
            className="mt-8 inline-flex h-12 items-center rounded-sm bg-primary px-6 font-semibold text-primary-foreground hover:opacity-90"
          >
            Crear mi necroporra
          </Link>
        </section>

        <section className="border-t-2 border-ink pt-8">
          <h2 className="mb-2 text-3xl font-black">Preguntas frecuentes</h2>
          <div className="divide-y divide-border">
            {faqs.map((f) => (
              <details key={f.q} className="group py-4" open={f.q.startsWith("¿Qué es")}>
                <summary className="cursor-pointer list-none text-lg font-bold marker:hidden">
                  <span className="mr-2 text-blood group-open:hidden">+</span>
                  <span className="mr-2 hidden text-blood group-open:inline">−</span>
                  {f.q}
                </summary>
                <p className="mt-2 leading-relaxed text-muted-foreground">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="mt-10 border-t-2 border-ink pt-8">
          <h2 className="mb-4 text-3xl font-black">Del blog</h2>
          <ul className="space-y-3">
            {[...posts]
              .sort((a, b) => (b.updated ?? b.date).localeCompare(a.updated ?? a.date))
              .map((p) => (
                <li key={p.slug}>
                  <Link href={`/blog/${p.slug}`} className="font-serif text-lg font-bold hover:underline">
                    {p.title}
                  </Link>
                  <p className="text-sm text-muted-foreground">{p.description}</p>
                </li>
              ))}
          </ul>
        </section>

        <p className="mt-10 border-t-[3px] border-double border-ink pt-6 font-serif italic text-muted-foreground">
          ¿Quieres más? Lee el <Link href="/blog" className="underline underline-offset-4">blog</Link>.
          Es un juego entre amigos; no le deseamos el mal a nadie. Más detalles en{" "}
          <Link href="/legal" className="underline underline-offset-4">términos y privacidad</Link>. La
          hace <a href={AUTHOR.projectUrl} className="underline underline-offset-4">{AUTHOR.name}</a>.
        </p>
      </article>
    </main>
  );
}

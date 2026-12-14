import { BlogCta } from "@/components/blog/cta";
import { SeasonDeaths, SeasonSummary, TopPicks } from "@/components/blog/live-data";
import { RichText } from "@/components/blog/rich-text";
import { getPost, posts } from "@/content/blog";
import type { Metadata } from "next";
import Link from "next/link";
import { AUTHOR } from "@/lib/author";
import { notFound } from "next/navigation";

const SITE = "https://www.lanecroporra.com";

// Los artículos con datos en directo se regeneran cada 6 horas
export const revalidate = 21600;

export function generateStaticParams() {
  return posts.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const post = getPost((await params).slug);
  if (!post) return {};
  return {
    title: post.title,
    description: post.description,
    alternates: { canonical: `/blog/${post.slug}` },
    openGraph: {
      type: "article",
      title: post.title,
      description: post.description,
      url: `/blog/${post.slug}`,
      publishedTime: post.date,
      modifiedTime: post.updated ?? post.date,
      images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "La Necroporra" }],
    },
  };
}

const fmt = (iso: string) =>
  new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));

export default async function PostPage({ params }: { params: Promise<{ slug: string }> }) {
  const post = getPost((await params).slug);
  if (!post) notFound();

  // Todos los demás artículos, los más recientes primero (enlazado interno)
  const others = posts
    .filter((p) => p.slug !== post.slug)
    .sort((a, b) => (b.updated ?? b.date).localeCompare(a.updated ?? a.date));
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BlogPosting",
        headline: post.title,
        description: post.description,
        datePublished: post.date,
        dateModified: post.updated ?? post.date,
        inLanguage: "es-ES",
        mainEntityOfPage: `${SITE}/blog/${post.slug}`,
        author: { "@type": "Person", name: AUTHOR.name, url: AUTHOR.url },
        publisher: { "@type": "Organization", name: "La Necroporra", logo: { "@type": "ImageObject", url: `${SITE}/logo.png` } },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Inicio", item: SITE },
          { "@type": "ListItem", position: 2, name: "Blog", item: `${SITE}/blog` },
          { "@type": "ListItem", position: 3, name: post.title, item: `${SITE}/blog/${post.slug}` },
        ],
      },
    ],
  };

  return (
    <main className="paper flex-1">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <article className="mx-auto max-w-2xl px-4 py-10 sm:py-14">
        <nav className="kicker mb-6">
          <Link href="/blog" className="hover:text-foreground">← Blog</Link>
        </nav>
        <header className="border-b-[3px] border-double border-ink pb-6">
          <p className="kicker !text-blood">{post.kicker}</p>
          <h1 className="mt-2 text-4xl font-black leading-tight sm:text-5xl">{post.title}</h1>
          <p className="mt-3 text-lg text-muted-foreground">{post.description}</p>
          <p className="kicker mt-4">
            {fmt(post.date)}
            {post.updated && post.updated !== post.date ? ` · actualizado el ${fmt(post.updated)}` : ""} ·{" "}
            {post.minutes} min de lectura
          </p>
        </header>

        <div className="mt-8 space-y-5 text-[17px] leading-relaxed">
          {post.body.map((b, i) => {
            if (b.type === "h2") return <h2 key={i} className="pt-4 text-2xl font-black">{b.text}</h2>;
            if (b.type === "ul")
              return (
                <ul key={i} className="space-y-2">
                  {b.items.map((it) => (
                    <li key={it} className="flex gap-3">
                      <span className="text-blood">†</span>
                      <span><RichText text={it} /></span>
                    </li>
                  ))}
                </ul>
              );
            if (b.type === "cta") return <BlogCta key={i} text={b.text} />;
            if (b.type === "data") {
              if (b.widget === "season-summary") return <SeasonSummary key={i} season={b.season} />;
              if (b.widget === "season-deaths") return <SeasonDeaths key={i} season={b.season} />;
              return <TopPicks key={i} season={b.season} limit={b.limit} />;
            }
            return <p key={i}><RichText text={b.text} /></p>;
          })}
        </div>

        <footer className="mt-12 border-t-2 border-ink pt-6">
          <p className="kicker mb-3">Sigue leyendo</p>
          <ul className="space-y-3">
            {others.map((o) => (
              <li key={o.slug}>
                <Link href={`/blog/${o.slug}`} className="font-serif text-lg font-bold hover:underline">
                  {o.title}
                </Link>
              </li>
            ))}
            <li>
              <Link href="/como-jugar" className="font-serif text-lg font-bold hover:underline">
                Cómo jugar: reglas y preguntas frecuentes
              </Link>
            </li>
          </ul>
        </footer>
      </article>
    </main>
  );
}

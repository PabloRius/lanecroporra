import Link from "next/link";

/** Llamada a crear una necroporra (lleva al login si no hay sesión). */
export function BlogCta({ text = "Crea tu necroporra gratis" }: { text?: string }) {
  return (
    <aside className="esquela my-10 bg-card p-6 text-center sm:p-8">
      <p className="kicker">La Necroporra</p>
      <p className="mt-2 font-serif text-2xl font-black sm:text-3xl">{text}</p>
      <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
        Crea el grupo, pasa el enlace por WhatsApp y nosotros llevamos la cuenta.
        Sin dinero, sin Excel.
      </p>
      <Link
        href="/login?returnUrl=/dashboard/create-group"
        className="mt-6 inline-flex h-12 items-center rounded-sm bg-primary px-6 font-semibold text-primary-foreground hover:opacity-90"
      >
        Empezar ahora
      </Link>
    </aside>
  );
}

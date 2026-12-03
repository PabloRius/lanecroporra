import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Términos de uso y privacidad · La Necroporra",
};

// Cámbialo en Vercel con NEXT_PUBLIC_CONTACT_EMAIL
const CONTACT = process.env.NEXT_PUBLIC_CONTACT_EMAIL || "contacto@lanecroporra.com";
const UPDATED = "3 de diciembre de 2026";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-ink pt-6">
      <h2 className="mb-3 text-2xl font-black">{title}</h2>
      <div className="space-y-3 leading-relaxed text-[15px]">{children}</div>
    </section>
  );
}

export default function LegalPage() {
  return (
    <main className="paper flex-1">
      <article className="mx-auto max-w-3xl space-y-8 px-4 py-10 sm:py-14">
        <header className="border-b-[3px] border-double border-ink pb-6">
          <p className="kicker">Letra pequeña</p>
          <h1 className="mt-2 text-4xl font-black sm:text-5xl">Términos de uso y privacidad</h1>
          <p className="mt-2 text-sm text-muted-foreground">Última actualización: {UPDATED}</p>
        </header>

        <Section title="1. Qué es esto">
          <p>
            La Necroporra es un juego gratuito entre amigos: cada jugador hace una
            lista de personas famosas y suma un punto por cada una que fallezca
            durante la temporada. Es entretenimiento basado en una tradición
            popular de internet.
          </p>
          <p>
            <strong>No es un juego de apuestas.</strong> No se juega dinero ni hay
            premios de ningún tipo dentro de la app. Si un grupo decide jugarse
            algo por su cuenta, es cosa suya y queda fuera de La Necroporra.
          </p>
        </Section>

        <Section title="2. Normas de uso">
          <p>Al usar la app te comprometes a:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>Tener al menos 14 años.</li>
            <li>
              No usar nombres de grupo, descripciones ni nada que escribas para
              insultar, acosar o señalar a personas concretas, famosas o no.
            </li>
            <li>No intentar acceder a datos de otros jugadores ni alterar las puntuaciones.</li>
            <li>No usar la app para nada ilegal.</li>
          </ul>
          <p>
            Podemos borrar grupos o cuentas que incumplan estas normas. Las
            listas solo pueden incluir personas de Wikidata; no se puede añadir a
            nadie por nombre libre.
          </p>
        </Section>

        <Section title="3. Datos de fallecimientos">
          <p>
            Los fallecimientos se detectan con datos públicos de{" "}
            <a href="https://www.wikidata.org" className="underline underline-offset-4">Wikidata</a>.
            Para evitar errores o bromas, una muerte nueva no se da por buena
            hasta que lleva 48 horas publicada. Aun así puede haber errores: si
            ves alguno, avísanos y lo corregimos.
          </p>
        </Section>

        <Section title="4. Qué datos guardamos y para qué">
          <ul className="list-disc space-y-1 pl-5">
            <li>
              <strong>De tu cuenta de Google:</strong> nombre, foto y email. El
              nombre y la foto los ven los demás jugadores; el email no lo ve
              nadie más.
            </li>
            <li>
              <strong>Del juego:</strong> tus grupos, tus listas, tus puntos y tus
              logros. Tus listas son secretas hasta el cierre; después las ven los
              miembros de tu grupo. Tu ficha (nombre, estadísticas y logros) la
              pueden ver otros jugadores.
            </li>
            <li>
              <strong>De uso:</strong> estadísticas anónimas de visitas (Vercel Analytics).
            </li>
          </ul>
          <p>
            Los usamos solo para que funcione el juego y, si no te has dado de
            baja, para mandarte el resumen mensual. No vendemos ni cedemos datos
            a nadie ni hay publicidad.
          </p>
          <p>
            La base legal es la ejecución del servicio que pides al registrarte y,
            para los emails, tu interés en recibirlos, al que puedes renunciar en
            cualquier momento.
          </p>
        </Section>

        <Section title="5. Quién trata los datos">
          <p>
            Para funcionar usamos servicios de terceros que actúan como
            encargados del tratamiento: Google Firebase (cuentas y base de
            datos, servidores en Europa), Vercel (alojamiento de la web) y Resend
            (envío de emails).
          </p>
        </Section>

        <Section title="6. Emails">
          <p>
            Solo mandamos un resumen el día 1 de cada mes, y únicamente si
            alguien de tus grupos sumó puntos el mes anterior. Cada email trae
            un enlace para darte de baja con un clic, y puedes activarlos o
            desactivarlos cuando quieras desde tu perfil.
          </p>
        </Section>

        <Section title="7. Cuánto tiempo y tus derechos">
          <p>
            Guardamos tus datos mientras tengas cuenta. Puedes pedir acceder a
            ellos, corregirlos, llevártelos o borrar tu cuenta escribiendo a{" "}
            <a href={`mailto:${CONTACT}`} className="underline underline-offset-4">{CONTACT}</a>.
            Si crees que no hemos atendido bien tu petición, puedes reclamar ante
            la Agencia Española de Protección de Datos (aepd.es).
          </p>
        </Section>

        <Section title="8. Responsabilidad">
          <p>
            La app se ofrece tal cual, sin garantías. Hacemos lo posible por que
            funcione bien y los datos sean correctos, pero no respondemos de
            errores en los datos públicos ni de interrupciones del servicio.
          </p>
          <p>
            Podemos cambiar estos términos; si el cambio es importante lo
            avisaremos en la app.
          </p>
        </Section>

        <p className="border-t-[3px] border-double border-ink pt-6 text-sm text-muted-foreground">
          ¿Dudas? Escríbenos a{" "}
          <a href={`mailto:${CONTACT}`} className="underline underline-offset-4">{CONTACT}</a>.
        </p>
      </article>
    </main>
  );
}

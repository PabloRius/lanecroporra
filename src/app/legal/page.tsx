import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Términos de uso y privacidad · La Necroporra",
};

// Cámbialo en Vercel con NEXT_PUBLIC_CONTACT_EMAIL
const CONTACT = process.env.NEXT_PUBLIC_CONTACT_EMAIL || "contacto@lanecroporra.com";
const UPDATED = "15 de diciembre de 2026";

function Section({ title, id, children }: { title: string; id?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20 border-t border-ink pt-6">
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
            <li>
              No usar nombres de grupo ni descripciones despectivos, ni que hagan apología del nazismo, el
              fascismo, el terrorismo, el odio o la violencia, ni que ofendan a colectivos por su origen,
              religión, sexo, orientación u otra condición.
            </li>
            <li>Tratar con respeto a los demás jugadores en todo lo que escribas dentro de la app.</li>
            <li>No intentar acceder a datos de otros jugadores ni alterar las puntuaciones.</li>
            <li>No usar la app para nada ilegal.</li>
          </ul>
          <p>
            El equipo de administración decide, a su criterio, qué nombres, textos o comportamientos incumplen
            estas normas: no hay una lista cerrada de supuestos ni unos límites fijados de antemano. Nos
            reservamos el derecho a bloquear o borrar grupos y usuarios que, en nuestra opinión, las incumplan.
          </p>
          <p>
            Normalmente, si un grupo las incumple, avisaremos a quien lo creó (en la app y por email) para que lo corrija en
            un plazo. Si no lo hace, podemos borrar el grupo y bloquear su cuenta para crear grupos nuevos; en
            casos graves, sin aviso previo. Las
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

        <Section title="4. Privacidad: quién es el responsable" id="privacidad">
          <p>
            El responsable de tus datos es <strong>Pablo García Rius</strong>, que hace y mantiene La
            Necroporra. Para cualquier cosa sobre tus datos escribe a{" "}
            <a href={`mailto:${CONTACT}`} className="underline underline-offset-4">{CONTACT}</a>.
          </p>
        </Section>

        <Section title="5. Qué datos guardamos" id="datos">
          <ul className="list-disc space-y-1 pl-5">
            <li>
              <strong>Cuenta:</strong> nombre, foto y email de tu cuenta de Google, y la fecha de alta. El nombre
              lo puedes cambiar; el nombre y la foto los ven los demás jugadores, el email no lo ve nadie más.
            </li>
            <li>
              <strong>Juego:</strong> tus grupos, listas, puntos, logros y las velas que enciendes. Tus listas son
              secretas hasta el cierre; después las ven los miembros de tu grupo. Tu ficha pública (nombre,
              estadísticas y logros) la pueden ver otros jugadores.
            </li>
            <li>
              <strong>Preferencias:</strong> qué emails y qué avisos quieres recibir.
            </li>
            <li>
              <strong>Avisos push:</strong> si los activas en un dispositivo, guardamos la dirección de entrega que
              genera tu navegador (con sus claves de cifrado) y un nombre genérico del dispositivo, como «Chrome ·
              Android». No guardamos ningún identificador del teléfono.
            </li>
            <li>
              <strong>Origen de tus entradas:</strong> cuando creas la cuenta o vuelves a entrar, anotamos de dónde
              llegas a grandes rasgos (un enlace de invitación, uno de nuestros emails, un buscador, una red
              social o directo) y a qué tipo de página. No guardamos la dirección exacta de la que vienes ni tu IP.
              Las visitas sin sesión solo suman un contador anónimo por día.
            </li>
            <li>
              <strong>Moderación:</strong> si avisamos o bloqueamos una cuenta por incumplir las normas, guardamos
              el motivo, la fecha y, en caso de bloqueo, el email de la cuenta, para que no se pueda saltar
              borrándola y creando otra. Este dato se conserva aunque borres la cuenta, mientras dure el bloqueo.
            </li>
            <li>
              <strong>Técnicos:</strong> registros del servidor y estadísticas anónimas de visitas de Vercel
              Analytics, que no usa cookies.
            </li>
          </ul>
        </Section>

        <Section title="6. Para qué y con qué base legal" id="finalidades">
          <ul className="list-disc space-y-1 pl-5">
            <li>
              <strong>Que funcione el juego</strong> (cuenta, grupos, listas, puntos): es el servicio que pides al
              registrarte (ejecución del contrato).
            </li>
            <li>
              <strong>Emails del juego</strong> (fallecimientos en tus grupos, recordatorios antes del cierre,
              aviso de nueva temporada y resumen mensual): interés legítimo en avisarte de lo que pasa en una
              partida en la que juegas. Puedes desactivar cada tipo o todos desde tu perfil o con el enlace de
              cualquier email.
            </li>
            <li>
              <strong>Avisos push</strong> (los mismos tipos, salvo el resumen mensual): tu consentimiento, que das
              al activarlos en cada dispositivo. Puedes elegir de qué te avisamos, quitar un dispositivo o
              desactivarlos desde tu perfil, desde la propia notificación («No avisar de esto») o en los ajustes del
              navegador.
            </li>
            <li>
              <strong>Moderación</strong> (avisos y bloqueos): interés legítimo en que el juego sea un sitio
              sano y en hacer cumplir las normas de uso.
            </li>
            <li>
              <strong>Saber de dónde llega la gente</strong> para decidir qué mejorar: interés legítimo, con datos
              mínimos y solo de uso interno. Puedes oponerte escribiéndonos.
            </li>
          </ul>
          <p>No hay publicidad, no vendemos ni cedemos datos a nadie y no tomamos decisiones automatizadas sobre ti.</p>
        </Section>

        <Section title="7. Quién más los trata" id="encargados">
          <p>Usamos estos proveedores como encargados del tratamiento, con contrato y solo para prestarnos el servicio:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li><strong>Google Firebase</strong>: cuentas y base de datos, con los datos guardados en Europa (Madrid).</li>
            <li><strong>Vercel</strong>: alojamiento de la web y estadísticas anónimas.</li>
            <li><strong>Resend</strong>: envío de emails.</li>
            <li>
              <strong>El servicio de notificaciones de tu navegador</strong> (Google, Apple, Mozilla o Microsoft, según
              el que uses): entrega los avisos push. El contenido va cifrado y solo tu dispositivo puede leerlo.
            </li>
          </ul>
          <p>
            Vercel y Resend son empresas de Estados Unidos. Las transferencias se amparan en el Marco de Privacidad
            de Datos UE-EE. UU. y en las cláusulas contractuales tipo de la Comisión Europea.
          </p>
        </Section>

        <Section title="8. Cuánto tiempo" id="conservacion">
          <p>
            Guardamos tus datos mientras tengas cuenta. El origen de tus entradas se borra a los 24 meses. Si borras
            la cuenta, se elimina todo lo tuyo (también los dispositivos con avisos); en los grupos donde jugabas con más gente, tu nombre se sustituye
            por «Jugador eliminado» en el historial para no romper la partida de los demás.
          </p>
        </Section>

        <Section title="9. Tus derechos" id="derechos">
          <p>Desde <a href="/profile#ajustes" className="underline underline-offset-4">tu perfil</a> puedes, sin pedírselo a nadie:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>cambiar tu nombre (rectificación),</li>
            <li>elegir qué emails recibir o desactivarlos todos (oposición),</li>
            <li>elegir qué avisos push recibir y en qué dispositivos (retirar el consentimiento),</li>
            <li>descargar todos tus datos en un archivo (acceso y portabilidad),</li>
            <li>borrar tu cuenta y tus datos (supresión).</li>
          </ul>
          <p>
            Para cualquier otro derecho (limitación, oposición al registro de entradas, etc.) escribe a{" "}
            <a href={`mailto:${CONTACT}`} className="underline underline-offset-4">{CONTACT}</a>; contestamos en
            menos de un mes. Si crees que no hemos atendido bien tu petición, puedes reclamar ante la Agencia
            Española de Protección de Datos (aepd.es).
          </p>
        </Section>

        <Section title="10. Almacenamiento en tu navegador" id="cookies">
          <p>
            No usamos cookies de publicidad ni de seguimiento. Firebase guarda en tu navegador lo necesario para
            mantener tu sesión iniciada, y la app guarda algunas preferencias (como el tema claro u oscuro). El
            origen de tu visita se guarda solo mientras tienes la pestaña abierta (sessionStorage). Para poder
            instalarla como app y recibir avisos, la web instala un «service worker» que solo guarda una página de
            «sin conexión» y los iconos.
          </p>
        </Section>

        <Section title="11. Responsabilidad">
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

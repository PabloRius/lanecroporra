/**
 * Artículos del blog. Texto con un mini formato: **negrita** y [enlace](/ruta).
 * Bloques: párrafo, subtítulo, lista, "cta" (llamada a crear una necroporra) y
 * "data" (datos agregados y anónimos de la app, que se refrescan solos).
 */
export type Block =
  | { type: "p"; text: string }
  | { type: "h2"; text: string }
  | { type: "ul"; items: string[] }
  | { type: "cta"; text?: string }
  /** Datos en directo (se actualizan solos, ver components/blog/live-data) */
  | { type: "data"; widget: "season-summary" | "season-deaths" | "top-picks"; season: number; limit?: number };

export type Post = {
  slug: string;
  title: string;
  description: string;
  /** frase corta para la tarjeta del índice */
  kicker: string;
  date: string; // ISO
  updated?: string;
  minutes: number;
  body: Block[];
};

export const posts: Post[] = [
  {
    slug: "que-es-una-necroporra",
    title: "Qué es una necroporra (y por qué todo el mundo acaba jugando)",
    description:
      "La necroporra, o dead pool, es la porra de famosos que se juega entre amigos cada año. Te contamos en qué consiste, de dónde viene y cómo se juega hoy.",
    kicker: "Lo básico",
    date: "2026-12-03",
    minutes: 4,
    body: [
      {
        type: "p",
        text: "Una **necroporra** es una porra entre amigos con una única regla: al empezar el año cada jugador apunta una lista de personas famosas, y cada una de ellas que fallezca durante ese año le da un punto. El 31 de diciembre gana quien más puntos tenga. En inglés se llama **dead pool**.",
      },
      {
        type: "p",
        text: "Es humor negro, sí. Pero en la práctica funciona como cualquier porra: sirve de excusa para hablar en el grupo de WhatsApp durante todo el año, para picarse y para tener un pequeño ritual cada diciembre.",
      },
      { type: "h2", text: "De dónde viene" },
      {
        type: "p",
        text: "La idea lleva décadas circulando entre grupos de amigos, redacciones y oficinas. Se hizo popular con el nombre de dead pool y hasta dio título a una película de Harry el Sucio, «The Dead Pool» (1988). Con internet saltó a foros y, después, a los grupos de WhatsApp, donde casi siempre se ha llevado en una hoja de cálculo compartida.",
      },
      { type: "h2", text: "Cómo se juega" },
      {
        type: "ul",
        items: [
          "**Se monta un grupo**: amigos, familia, compañeros de trabajo.",
          "**Cada uno hace su lista** de famosos antes de una fecha límite. Lo normal es que sea secreta hasta ese día.",
          "**Se cierran las listas** y empieza la temporada.",
          "**Cada fallecimiento** de alguien de tu lista durante el año te suma un punto.",
          "**El 31 de diciembre** se cierra la clasificación y se proclama al ganador.",
        ],
      },
      {
        type: "p",
        text: "Cada grupo tiene sus variantes: listas más largas o más cortas, puntos extra según la edad, comodines… Las contamos en [las reglas de la necroporra](/blog/reglas-de-la-necroporra).",
      },
      { type: "h2", text: "¿Se juega dinero?" },
      {
        type: "p",
        text: "No tiene por qué. La gracia es la competición en sí y presumir de ello. En La Necroporra no hay dinero ni premios: si tu grupo decide jugarse una cena, eso queda entre vosotros.",
      },
      { type: "h2", text: "Sin hojas de cálculo" },
      {
        type: "p",
        text: "El problema de siempre es llevar la cuenta: alguien tiene que estar pendiente de las noticias, actualizar la hoja y no equivocarse. La Necroporra lo hace sola: buscas a los famosos en Wikidata, las listas quedan selladas en la fecha de cierre y los fallecimientos se detectan y puntúan automáticamente.",
      },
      { type: "cta" },
    ],
  },
  {
    slug: "como-organizar-una-necroporra",
    title: "Cómo organizar una necroporra con tus amigos (sin Excel)",
    description:
      "Guía práctica para montar una necroporra en tu grupo de amigos: cuántos famosos por lista, fechas, normas de la casa y cómo evitar discusiones.",
    kicker: "Guía práctica",
    date: "2026-12-03",
    minutes: 5,
    body: [
      {
        type: "p",
        text: "Montar una necroporra es fácil. Que dure todo el año sin discusiones ya es otra cosa. Estas son las decisiones que conviene dejar claras desde el principio.",
      },
      { type: "h2", text: "1. Quién juega" },
      {
        type: "p",
        text: "Funciona mejor en grupos que ya hablan a diario: el grupo de amigos de siempre, la familia o el equipo del trabajo. Con 5 a 15 personas hay suficiente competición sin que nadie se pierda.",
      },
      { type: "h2", text: "2. Cuántos famosos por lista" },
      {
        type: "p",
        text: "Es la decisión más importante. Con listas cortas (5) cada acierto vale mucho y la clasificación se mueve poco. Con listas largas (15-20) hay más movimiento durante el año. Si es vuestra primera vez, **10** es un buen punto de partida.",
      },
      { type: "h2", text: "3. Las fechas" },
      {
        type: "ul",
        items: [
          "**Apertura de listas**: el 1 de diciembre, para tener todo el mes para pensar.",
          "**Cierre**: entre el 1 de enero y el 1 de febrero. A partir de ahí nadie puede tocar su lista.",
          "**Fin de temporada**: el 31 de diciembre.",
        ],
      },
      {
        type: "p",
        text: "Lo importante es que el cierre sea firme. Si se deja «para cuando estemos todos», la porra se alarga y la gente se desengancha.",
      },
      { type: "h2", text: "4. Normas de la casa" },
      {
        type: "ul",
        items: [
          "**Listas secretas hasta el cierre**, para que nadie copie.",
          "**Solo cuentan muertes después del cierre**: si alguien de tu lista ya había fallecido, no puntúa.",
          "**Quien no entrega lista, no puntúa**, pero sigue en el grupo.",
          "**Respeto**: se ríe del juego, no de nadie en concreto.",
        ],
      },
      { type: "h2", text: "5. Quién lleva la cuenta" },
      {
        type: "p",
        text: "Aquí es donde muchas necroporras mueren (perdón). Si lo lleva una persona a mano, acaba olvidándose. En La Necroporra creas el grupo, mandas el enlace por WhatsApp y la app se encarga del resto: listas selladas en la fecha de cierre, detección automática de fallecimientos con Wikidata, clasificación en directo y un resumen por email cuando alguien puntúa.",
      },
      { type: "cta", text: "Monta la de tu grupo en un minuto" },
    ],
  },
  {
    slug: "reglas-de-la-necroporra",
    title: "Reglas de la necroporra: puntuación y variantes más habituales",
    description:
      "Las reglas básicas de la necroporra y las variantes que usan muchos grupos: puntos por edad, aciertos únicos, comodines y desempates.",
    kicker: "Reglamento",
    date: "2026-12-03",
    updated: "2026-12-04",
    minutes: 4,
    body: [
      {
        type: "p",
        text: "La versión clásica de la necroporra tiene una regla sencilla: **un punto por cada famoso de tu lista que fallezca durante la temporada**. Es la que usamos en La Necroporra. A partir de ahí, cada grupo le añade su toque.",
      },
      { type: "h2", text: "Las reglas básicas" },
      {
        type: "ul",
        items: [
          "Cada jugador entrega una lista con un número fijo de famosos.",
          "Las listas se entregan antes de una fecha límite y no se pueden cambiar después.",
          "Solo puntúan los fallecimientos entre el cierre de listas y el 31 de diciembre.",
          "Gana quien más puntos tenga al terminar el año.",
        ],
      },
      { type: "h2", text: "Variantes populares" },
      {
        type: "p",
        text: "Estas son algunas de las variantes que más se ven en los grupos. Son opcionales y cada una cambia bastante la estrategia:",
      },
      {
        type: "ul",
        items: [
          "**Puntos por edad**: el acierto vale más cuanto más joven era la persona, para premiar el riesgo.",
          "**Acierto único**: un punto extra si nadie más del grupo la llevaba.",
          "**Comodín**: un nombre de tu lista vale doble.",
          "**Límite de mayores**: como mucho X personas de cierta edad o más por lista.",
          "**Huecos para jóvenes**: unos cuantos huecos de la lista solo admiten a menores de cierta edad.",
        ],
      },
      { type: "h2", text: "¿Y si hay empate?" },
      {
        type: "p",
        text: "Si dos jugadores terminan con los mismos puntos, lo más sencillo es compartir el título. Algunos grupos desempatan por el acierto más temprano del año o por el de la persona más joven.",
      },
      { type: "h2", text: "Cómo lo hacemos en La Necroporra" },
      {
        type: "p",
        text: "Usamos la regla clásica: un punto por fallecimiento. Las listas se hacen del 1 de diciembre al 1 de febrero (cada grupo puede cerrar antes, a partir del 1 de enero) y cada fallecimiento se confirma tras 48 horas en Wikidata para evitar bulos.",
      },
      { type: "h2", text: "Reglas de edad: los cajones" },
      {
        type: "p",
        text: "Cada grupo puede añadir reglas de edad, y la lista queda dividida en **cajones**. Con una regla de **máximo 2 personas de 90 años o más**, una lista de 10 tiene 8 huecos para menores de 90 y 2 de cualquier edad. Si además se reservan **2 huecos para menores de 70**, quedan tres cajones: 2 para menores de 70, 6 para menores de 90 y 2 de cualquier edad. Los huecos reservados se pueden dejar vacíos, pero no ocupar con otros.",
      },
      {
        type: "ul",
        items: [
          "**La edad se cuenta a 1 de enero** del año de la temporada, igual para todos y durante todo el año. Quien cumple 90 el 1 de enero ya cuenta como de 90.",
          "**Edad desconocida**: si Wikidata no tiene la fecha de nacimiento, solo cabe en los huecos de cualquier edad.",
          "**Solo de 16 a 110 años**: fuera de ese rango no se puede elegir a nadie.",
          "**Cambios de reglas** hasta dos semanas antes del cierre. Si una lista deja de cumplirlas, salen los últimos famosos añadidos que sobran y se quedan como **fantasmas**, por si su dueño quiere recuperarlos en lugar de otro.",
          "**Al cerrar** se comprueban las edades otra vez con Wikidata. Lo que no cumpla queda fuera, y si una lista se queda vacía, ese jugador no participa esa temporada.",
        ],
      },
      {
        type: "p",
        text: "Tienes todos los detalles en [cómo jugar](/como-jugar).",
      },
      { type: "cta" },
    ],
  },
  {
    slug: "necroporra-2027-fechas",
    title: "Necroporra 2027: fechas clave y cómo apuntarte",
    description:
      "Calendario de la necroporra 2027: cuándo se abren y cierran las listas, cuándo empiezan a contar los puntos y cómo crear o unirte a un grupo.",
    kicker: "Temporada 2027",
    date: "2026-12-03",
    updated: "2026-12-14",
    minutes: 3,
    body: [
      {
        type: "p",
        text: "La temporada 2027 de La Necroporra ya está en marcha. Estas son las fechas que tienes que apuntarte.",
      },
      { type: "h2", text: "Calendario" },
      {
        type: "ul",
        items: [
          "**1 de diciembre de 2026**: se abren las listas de 2027.",
          "**A partir del 1 de enero de 2027**: cada grupo puede cerrar sus listas antes de tiempo si quiere.",
          "**1 de febrero de 2027**: cierre obligatorio de todas las listas.",
          "**Del cierre al 31 de diciembre de 2027**: cada fallecimiento suma un punto.",
          "**1 de enero de 2028**: se cierra la clasificación y se proclama al ganador.",
        ],
      },
      { type: "h2", text: "Si ya jugaste en 2026" },
      {
        type: "p",
        text: "Tu grupo pasa solo a 2027 con los mismos miembros. La temporada 2026 sigue sumando puntos hasta el 31 de diciembre y queda guardada en el historial del grupo, con su ganador.",
      },
      { type: "h2", text: "Si es tu primera vez" },
      {
        type: "ul",
        items: [
          "**Te han invitado**: abre el enlace que te pasaron, entra con Google y haz tu lista.",
          "**Quieres montar la tuya**: crea un grupo, elige cuántos famosos lleva cada lista y comparte el enlace por WhatsApp.",
        ],
      },
      {
        type: "p",
        text: "¿Primera necroporra? Lee [cómo organizarla con tus amigos](/blog/como-organizar-una-necroporra) y [las reglas y variantes más habituales](/blog/reglas-de-la-necroporra).",
      },
      { type: "h2", text: "¿No sabes a quién poner?" },
      {
        type: "p",
        text: "Mira [los famosos más elegidos de la necroporra 2027](/blog/famosos-mas-elegidos-necroporra-2027), un ranking que se actualiza cada día con las listas de todos los grupos. Y si quieres ver cómo acabó el año pasado, aquí tienes [el resumen de la necroporra 2026](/blog/necroporra-2026).",
      },
      { type: "cta", text: "Crea tu necroporra 2027" },
    ],
  },
  {
    slug: "necroporra-2026",
    title: "Necroporra 2026: resumen del año y famosos fallecidos",
    description:
      "Resumen de la necroporra 2026: los famosos de las listas que han muerto este año, los más elegidos y cuándo termina la temporada. Actualizado cada día.",
    kicker: "Temporada 2026",
    date: "2026-12-14",
    minutes: 4,
    body: [
      {
        type: "p",
        text: "La temporada 2026 de la necroporra termina el **31 de diciembre**. Este es el resumen del año en La Necroporra, con los famosos de las listas que han muerto. La página se actualiza sola cada día con los datos de todos los grupos.",
      },
      { type: "data", widget: "season-summary", season: 2026 },
      { type: "h2", text: "Los famosos de las listas que han muerto en 2026" },
      { type: "data", widget: "season-deaths", season: 2026 },
      {
        type: "p",
        text: "No es un listado de todas las muertes del año: solo aparecen famosos que alguien llevaba en su lista de La Necroporra. Los fallecimientos salen de Wikidata y se confirman a las 48 horas para evitar bulos.",
      },
      {
        type: "p",
        text: "Ojo: no todos han dado puntos. En cada grupo solo cuentan las muertes posteriores a su cierre de listas (como muy tarde, el 1 de febrero), y cada punto es para quien llevaba a ese famoso. Lo explicamos en [las reglas de la necroporra](/blog/reglas-de-la-necroporra).",
      },
      { type: "h2", text: "Los más elegidos de 2026" },
      { type: "data", widget: "top-picks", season: 2026, limit: 15 },
      { type: "h2", text: "¿Cuándo termina la necroporra 2026?" },
      {
        type: "p",
        text: "El 31 de diciembre a medianoche se cierra la clasificación y cada grupo tiene su ganador, que queda en el historial con todas sus temporadas. Mientras tanto, **la necroporra 2027 ya está abierta**: las listas se pueden hacer hasta el 1 de febrero. Tienes todo el calendario en [Necroporra 2027: fechas clave](/blog/necroporra-2027-fechas).",
      },
      { type: "cta", text: "Apúntate a la necroporra 2027" },
    ],
  },
  {
    slug: "famosos-mas-elegidos-necroporra-2027",
    title: "Los famosos más elegidos de la necroporra 2027",
    description:
      "Ranking en directo de los famosos que más aparecen en las listas de la necroporra 2027, con su edad y el porcentaje de listas que los llevan. Ideas para hacer la tuya.",
    kicker: "Ranking en directo",
    date: "2026-12-14",
    minutes: 3,
    body: [
      {
        type: "p",
        text: "¿No sabes a quién poner en tu lista? Este es el ranking de los famosos que más aparecen en las listas de 2027 de La Necroporra. Se actualiza cada día con los datos de todos los grupos.",
      },
      { type: "data", widget: "top-picks", season: 2027 },
      { type: "h2", text: "Cómo se hace este ranking" },
      {
        type: "ul",
        items: [
          "**Es anónimo**: solo contamos cuántas listas llevan a cada famoso, nunca quién.",
          "**No desvela listas secretas**: solo aparece quien está en varias listas de varios grupos distintos.",
          "**La edad es a 1 de enero de 2027**, la misma que usan las reglas de edad de los grupos.",
          "**Los datos de los famosos salen de Wikidata**, como en la app.",
        ],
      },
      { type: "h2", text: "Consejos para hacer tu lista" },
      {
        type: "ul",
        items: [
          "**Ir a lo seguro no siempre gana**: si todo tu grupo lleva al mismo famoso, ese punto no os separa en la clasificación.",
          "**Mira las reglas de edad de tu grupo**: muchos limitan cuántos mayores de 90 puede llevar cada lista.",
          "**Puedes cambiar tu lista hasta el cierre**, así que no hace falta acertar a la primera.",
          "**Mezcla perfiles**: un par de apuestas seguras y alguna sorpresa que nadie más se atreva a poner.",
        ],
      },
      {
        type: "p",
        text: "Si quieres ver cómo fue el año pasado, lee [el resumen de la necroporra 2026](/blog/necroporra-2026). Y recuerda: es un juego entre amigos y no le deseamos el mal a nadie.",
      },
      { type: "cta", text: "Haz tu lista de 2027" },
    ],
  },
];

export function getPost(slug: string) {
  return posts.find((p) => p.slug === slug) ?? null;
}

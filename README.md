# La Necroporra

Porra anual: cada jugador elige una lista de famosos y gana un punto por cada
uno que fallezca durante la temporada. Next.js 15 + Firebase (Auth + Firestore).
Los famosos se buscan y se vigilan a través de Wikidata.

## Desarrollo

```bash
npm install
npm run dev
```

Variables necesarias en `.env.local` (las de la app web de Firebase):

```
NEXT_PUBLIC_FIREBASE_API_KEY=...
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=...
NEXT_PUBLIC_FIREBASE_PROJECT_ID=...
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=...
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=...
NEXT_PUBLIC_FIREBASE_APP_ID=...
```

### Contra los emuladores (sin tocar producción)

```bash
npx firebase emulators:start --only firestore,auth --project demo-necroporra
NEXT_PUBLIC_USE_FIREBASE_EMULATORS=true NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-necroporra npm run dev
```

Con emuladores existe `window.__devSignIn("alguien@example.com")` para entrar
sin Google (solo en ese modo).

### Tests de las reglas de seguridad

```bash
npm run test:rules
```

Necesita Java (el emulador de Firestore es un `.jar`).

## Cómo funciona una temporada

- Temporada **N**: las listas se hacen del **1 de diciembre de N-1** al **1 de
  febrero de N**. Cada grupo puede fijar un cierre anterior, pero nunca antes
  del 1 de enero. Al llegar la fecha el
  grupo queda cerrado automáticamente: las reglas de Firestore dejan de
  aceptar listas y las listas pasan a ser visibles para el grupo.
- Puntúa cada famoso de tu lista que fallezca **entre el cierre y el 31 de
  diciembre de N** (`src/lib/scoring.ts`, `src/lib/season.ts`).
- Quien no envía lista sigue en el grupo pero no aparece en la clasificación.
- Al acabar el año se **finaliza** la temporada: la clasificación se congela en
  `groups/{id}/seasons/{N}`. Después el admin pulsa **«Empezar temporada N+1»**:
  mismos miembros, listas en blanco, nuevo plazo el 1 de febrero.
- El historial permite tablas de todos los tiempos por grupo, la trayectoria
  de cada jugador en su perfil y el ranking global en `/admin`.

## Modelo de datos

| Ruta | Contenido | Quién lee |
| --- | --- | --- |
| `users/{uid}` | email, rol, tier, grupos | el propio usuario y admins globales |
| `profiles/{uid}` | nombre y foto | cualquier usuario logueado |
| `groups/{id}` | nombre, temporada, estado, plazo, log | cualquier usuario logueado |
| `groups/{id}/members/{uid}` | rol, puntos, nº de apuestas | miembros del grupo |
| `groups/{id}/lists/{uid}` | apuestas de la temporada | el dueño; el resto de miembros cuando cierran las listas |
| `groups/{id}/seasons/{año}` | clasificación final archivada | miembros del grupo |
| `invites/{id}` | grupo + vista previa | cualquiera con el enlace |
| `review-record/{wikidataId}` | famosos vigilados (índice global) | usuarios logueados / admins |

## Tareas automáticas (Vercel Cron)

`vercel.json` programa dos tareas:

- **`/api/cron/daily`** (cada mañana, `src/server/daily.ts`): cierra plazos
  vencidos; busca muertes en Wikidata y las deja **pendientes 48 h** antes de
  confirmarlas (si desaparecen de Wikidata se descartan); reparte puntos y crea
  la esquela del grupo; desde el 1 de diciembre pasa cada grupo a la temporada
  siguiente (la anterior queda archivada y sigue sumando hasta el 31/12); el 1
  de enero la cierra con ganador; calcula la popularidad de cada famoso y el
  perfil público (logros) de cada jugador.
- **Resumen para admins** (lo envía la tarea diaria, `src/server/admin-digest.ts`):
  altas, grupos nuevos, incorporaciones, listas, famosos más elegidos,
  fallecimientos y grupos abandonados. Cada lunes en diciembre y enero; el día
  1 el resto del año. Se puede pedir uno de prueba desde `/admin`.
- **`/api/cron/monthly`** (día 1, `src/server/monthly.ts`): email resumen a los
  grupos en los que alguien sumó puntos el mes anterior. Cada usuario puede
  desactivarlo en su perfil.

Variables de entorno en Vercel (Settings → Environment Variables):

| Variable | Para qué |
| --- | --- |
| `FIREBASE_SERVICE_ACCOUNT` | JSON completo de la cuenta de servicio (una sola línea) |
| `CRON_SECRET` | Cadena aleatoria; Vercel la usa para firmar las llamadas del cron |
| `RESEND_API_KEY` | Clave de [Resend](https://resend.com) para los emails (opcional) |
| `EMAIL_FROM` | Remitente, p. ej. `La Necroporra <avisos@lanecroporra.com>` (dominio verificado en Resend) |
| `PUBLIC_BASE_URL` | `https://lanecroporra.com` (enlaces de los emails) |
| `EMAIL_TEST_TO` | Opcional: desvía todos los emails a esta dirección (para pruebas) |
| `UNSUBSCRIBE_SECRET` | Cadena aleatoria para firmar los enlaces de baja (si falta se usa `CRON_SECRET`) |
| `NEXT_PUBLIC_CONTACT_EMAIL` | Email de contacto que aparece en `/legal` |

Un admin global también puede lanzar la tarea diaria desde `/admin`
(«Ejecutar ahora» o «Simular»).

**Probar los emails sin molestar a nadie:**

- En `/admin` → «Email mensual» → **Enviarme una prueba**: monta el email con
  las esquelas más recientes y lo manda solo al email del admin que lo pulsa.
  «¿A quién le llegaría el día 1?» cuenta los destinatarios sin enviar nada.
- Red de seguridad: con la variable `EMAIL_TEST_TO=tu@email` en Vercel, *todo*
  email (también el del cron) se desvía a esa dirección. Quítala cuando
  quieras que lleguen de verdad.

## Mantenimiento a mano (scripts con firebase-admin)

Necesitan una clave de cuenta de servicio. **No la subas al repo.** Simulan por
defecto y solo escriben con `--apply`.

```bash
export GOOGLE_APPLICATION_CREDENTIALS=./service-account.json
npm run cleanup              # grupos sin miembros o sin apuestas (>30 días)
npm run sync                 # la tarea diaria, en simulación
npm run sync -- --apply      # la tarea diaria, de verdad
npm run monthly              # prepara el email mensual (añade -- --send para enviarlo)
```

## Tests

```bash
npm run test:rules    # reglas de Firestore
npm run test:jobs     # tareas del servidor (calendario simulado)
npm run test:scripts  # limpieza de grupos
```

Necesitan Java (emulador de Firestore).

## Despliegue

1. Reglas: `npx firebase deploy --only firestore:rules`
2. Web: Vercel despliega al hacer push a `main`.

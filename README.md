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

- Temporada **N**: las listas se envían hasta el **1 de febrero de N** (como
  muy tarde; cada grupo puede fijar un cierre anterior). Al llegar la fecha el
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

## Mantenimiento (scripts con firebase-admin)

Necesitan una clave de cuenta de servicio (Firebase Console → Configuración
del proyecto → Cuentas de servicio). **No la subas al repo.** Todos simulan por
defecto y solo escriben con `--apply`.

```bash
export GOOGLE_APPLICATION_CREDENTIALS=./service-account.json
node scripts/cleanup-groups.mjs            # grupos sin miembros o sin apuestas (>30 días)
node scripts/sync.mjs                      # cierra plazos vencidos, revisa Wikidata y recalcula puntos
node scripts/sync.mjs --apply --finalize   # …y archiva las temporadas terminadas
```

`sync.mjs` es lo que en el futuro hará una tarea programada; mientras tanto
el panel `/admin` tiene los mismos botones.

## Despliegue

1. Reglas: `npx firebase deploy --only firestore:rules`
2. Web: Vercel despliega al hacer push a `main`.
